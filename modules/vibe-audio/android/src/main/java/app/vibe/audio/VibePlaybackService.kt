package app.vibe.audio

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Binder
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import android.util.LruCache
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

@OptIn(UnstableApi::class)
class VibePlaybackService : MediaSessionService() {

    companion object {
        private const val TAG = "VibePlaybackService"

        @Volatile
        var instance: VibePlaybackService? = null
    }

    private var player: ExoPlayer? = null
    private var mediaSession: MediaSession? = null
    private val serviceJob = Job()
    private val serviceExceptionHandler = CoroutineExceptionHandler { _, throwable ->
        Log.e(TAG, "Unhandled coroutine error in VibePlaybackService", throwable)
    }
    private val serviceScope = CoroutineScope(Dispatchers.Main + serviceJob + serviceExceptionHandler)
    private var progressTickerJob: Job? = null
    private var loadTrackJob: Job? = null
    private var preloadNextJob: Job? = null
    private var loadingTrackVideoId: String? = null
    private var preloadingNextVideoId: String? = null
    private var cpuWakeLock: PowerManager.WakeLock? = null
    private val artworkBytesCache = LruCache<String, ByteArray>(24)

    private val queue = mutableListOf<TrackData>()
    private var currentIndex = 0
    private var isLooping = false
    private var keepPlayingOnClose = false

    private val artworkOkHttpClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(4, TimeUnit.SECONDS)
        .build()

    // Injects matching VisionOS / Web / Android_VR headers per request so googlevideo.com never 403s
    private val streamOkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .addInterceptor { chain ->
            val original = chain.request()
            val url = original.url.toString()
            val reqBuilder = original.newBuilder()
            val dynamicHeaders = NewPipeService.getPlaybackHeaders(url)
            for ((k, v) in dynamicHeaders) {
                reqBuilder.header(k, v)
            }
            chain.proceed(reqBuilder.build())
        }
        .build()

    // Listener for state updates dispatched to VibeAudioModule
    interface PlaybackListener {
        fun onStateChanged(state: PlaybackStateData)
        fun onTrackEnded(videoId: String)
        fun onTrackTransition(track: TrackData, queueIndex: Int)
        fun onError(message: String)
    }

    private var listener: PlaybackListener? = null

    inner class LocalBinder : Binder() {
        fun getService(): VibePlaybackService = this@VibePlaybackService
    }

    private val binder = LocalBinder()

    override fun onBind(intent: Intent?): IBinder? {
        if (intent?.action == SERVICE_INTERFACE) {
            return super.onBind(intent)
        }
        return binder
    }

    override fun onCreate() {
        super.onCreate()
        instance = this

        val prefs = getSharedPreferences("vibe_prefs", Context.MODE_PRIVATE)
        keepPlayingOnClose = prefs.getBoolean("keep_playing_on_close", false)

        val okHttpDataSourceFactory = OkHttpDataSource.Factory(streamOkHttpClient)
        val dataSourceFactory = DefaultDataSource.Factory(this, okHttpDataSourceFactory)
        val extractorsFactory = DefaultExtractorsFactory()
            .setConstantBitrateSeekingEnabled(true)
        val mediaSourceFactory = DefaultMediaSourceFactory(dataSourceFactory, extractorsFactory)

        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(15_000, 50_000, 1_500, 2_500)
            .build()

        val audioAttributes = AudioAttributes.Builder()
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .setUsage(C.USAGE_MEDIA)
            .build()

        val exoPlayer = ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setLoadControl(loadControl)
            .setAudioAttributes(audioAttributes, true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .setHandleAudioBecomingNoisy(true)
            .build()

        // Keep software AudioTrack path so DSP audio offload never stalls or drops background/local playback
        val offloadPreferences = TrackSelectionParameters.AudioOffloadPreferences.Builder()
            .setAudioOffloadMode(TrackSelectionParameters.AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_DISABLED)
            .build()
        exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
            .buildUpon()
            .setAudioOffloadPreferences(offloadPreferences)
            .build()

        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        cpuWakeLock = powerManager?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Vibe::PlaybackWakeLock")?.apply {
            setReferenceCounted(false)
        }

        // ForwardingPlayer routes lock screen Play (when idle/resumed) & Next/Prev to VibePlaybackService
        val sessionPlayer = object : ForwardingPlayer(exoPlayer) {
            override fun getAvailableCommands(): Player.Commands {
                return super.getAvailableCommands().buildUpon()
                    .addAll(
                        Player.COMMAND_PLAY_PAUSE,
                        Player.COMMAND_PREPARE,
                        Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
                        Player.COMMAND_SEEK_TO_NEXT,
                        Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
                        Player.COMMAND_SEEK_TO_PREVIOUS,
                        Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM
                    )
                    .build()
            }

            override fun isCommandAvailable(command: Int): Boolean {
                return when (command) {
                    Player.COMMAND_PLAY_PAUSE,
                    Player.COMMAND_PREPARE,
                    Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
                    Player.COMMAND_SEEK_TO_NEXT,
                    Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
                    Player.COMMAND_SEEK_TO_PREVIOUS,
                    Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM -> true
                    else -> super.isCommandAvailable(command)
                }
            }

            override fun prepare() {
                val item = currentMediaItem
                if (item == null || item.localConfiguration?.uri == null) {
                    return
                }
                super.prepare()
            }

            override fun play() {
                val item = currentMediaItem
                if (item == null || item.localConfiguration?.uri == null) {
                    this@VibePlaybackService.play()
                    return
                }
                super.play()
            }

            override fun seekToNext() {
                this@VibePlaybackService.skipNext()
            }

            override fun seekToNextMediaItem() {
                this@VibePlaybackService.skipNext()
            }

            override fun seekToPrevious() {
                this@VibePlaybackService.skipPrevious()
            }

            override fun seekToPreviousMediaItem() {
                this@VibePlaybackService.skipPrevious()
            }
        }

        val sessionActivityIntent = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
        }

        val sessionCallback = object : MediaSession.Callback {
            override fun onConnect(
                session: MediaSession,
                controller: MediaSession.ControllerInfo
            ): MediaSession.ConnectionResult {
                val playerCommands = MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()
                    .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                    .add(Player.COMMAND_SEEK_TO_NEXT)
                    .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                    .add(Player.COMMAND_PLAY_PAUSE)
                    .build()
                return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                    .setAvailablePlayerCommands(playerCommands)
                    .build()
            }

            override fun onAddMediaItems(
                mediaSession: MediaSession,
                controller: MediaSession.ControllerInfo,
                mediaItems: MutableList<MediaItem>
            ): ListenableFuture<MutableList<MediaItem>> {
                val updatedMediaItems = mediaItems.map { item ->
                    val uri = item.requestMetadata.mediaUri
                    if (uri != null && item.localConfiguration?.uri == null) {
                        item.buildUpon().setUri(uri).build()
                    } else {
                        item
                    }
                }.toMutableList()
                return Futures.immediateFuture(updatedMediaItems)
            }

            override fun onPlaybackResumption(
                mediaSession: MediaSession,
                controller: MediaSession.ControllerInfo,
                isForPlayback: Boolean
            ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
                val track = getRecommendedTrack() ?: currentTrack() ?: TrackData(
                    videoId = "OZRYzH0Q0pU",
                    title = "Show Me How",
                    artist = "Men I Trust",
                    artworkUrl = "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/cf/57/39/cf5739e6-332a-e64c-bed0-b763893c0517/artwork.jpg/600x600bb.jpg",
                    durationSec = 215L
                )
                val metadata = buildMediaMetadata(track, isRecommendationBadge = true)
                val builder = MediaItem.Builder()
                    .setMediaId(track.videoId)
                    .setMediaMetadata(metadata)
                if (!track.streamUrl.isNullOrBlank()) {
                    builder.setUri(Uri.parse(track.streamUrl))
                }
                if (isForPlayback && track.streamUrl.isNullOrBlank()) {
                    serviceScope.launch(Dispatchers.Main) {
                        playTrack(track)
                    }
                }
                val itemsWithPosition = MediaSession.MediaItemsWithStartPosition(
                    listOf(builder.build()),
                    0,
                    0L
                )
                return Futures.immediateFuture(itemsWithPosition)
            }
        }

        val sessionBuilder = MediaSession.Builder(this, sessionPlayer)
            .setCallback(sessionCallback)

        if (sessionActivityIntent != null) {
            sessionBuilder.setSessionActivity(sessionActivityIntent)
        }
        val builtSession = sessionBuilder.build()
        mediaSession = builtSession
        addSession(builtSession)
        val notificationProvider = DefaultMediaNotificationProvider(this).apply {
            setSmallIcon(R.drawable.ic_vibe_notification)
        }
        setMediaNotificationProvider(notificationProvider)

        exoPlayer.addListener(object : Player.Listener {
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && mediaItem != null) {
                    val transitionedId = mediaItem.mediaId
                    val nextMatchIdx = queue.indexOfFirstIndexedOrAfter(transitionedId, currentIndex + 1)
                    if (nextMatchIdx in queue.indices) {
                        currentIndex = nextMatchIdx
                        val activeTrack = queue[currentIndex]
                        listener?.onTrackTransition(activeTrack, currentIndex)
                        emitState()
                        preloadNextMediaItem()
                        return
                    }
                }
                emitState()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                when (playbackState) {
                    Player.STATE_READY -> {
                        val p = player
                        val nextIdx = currentIndex + 1
                        val nextId = if (nextIdx in queue.indices) queue[nextIdx].videoId else null
                        val curMediaIdx = p?.currentMediaItemIndex ?: -1
                        val alreadyQueuedNext =
                            p != null &&
                            curMediaIdx >= 0 &&
                            curMediaIdx + 1 < p.mediaItemCount &&
                            nextId != null &&
                            p.getMediaItemAt(curMediaIdx + 1).mediaId == nextId
                        if (nextId != null && !alreadyQueuedNext && preloadingNextVideoId != nextId) {
                            preloadNextMediaItem()
                        }
                        emitState()
                    }
                    Player.STATE_ENDED -> {
                        stopProgressTicker()
                        releaseCpuWakeLock()
                        val finishedTrack = currentTrack()
                        if (finishedTrack != null) {
                            listener?.onTrackEnded(finishedTrack.videoId)
                        }
                        if (isLooping) {
                            exoPlayer.seekTo(0)
                            exoPlayer.play()
                        } else if (listener == null) {
                            // Only self-advance in native when UI listener is detached (backgrounded)
                            if (currentIndex + 1 < queue.size) {
                                skipNext()
                            } else {
                                preparePersistentRecommendation()
                            }
                        }
                    }
                    Player.STATE_BUFFERING, Player.STATE_IDLE -> emitState()
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) {
                    acquireCpuWakeLock()
                    startProgressTicker()
                } else {
                    releaseCpuWakeLock()
                    stopProgressTicker()
                }
                emitState()
            }

            override fun onPositionDiscontinuity(
                oldPosition: Player.PositionInfo,
                newPosition: Player.PositionInfo,
                reason: Int
            ) {
                emitState()
            }

            override fun onPlayerError(error: PlaybackException) {
                stopProgressTicker()
                releaseCpuWakeLock()
                val causeChain = generateSequence<Throwable>(error) { it.cause }
                    .mapNotNull { t ->
                        val name = t.javaClass.simpleName
                        val detail = t.message?.takeIf { it.isNotBlank() }
                        if (detail != null) "$name: $detail" else name
                    }
                    .distinct()
                    .take(4)
                    .joinToString(" | ")
                val msg = if (causeChain.isNotBlank()) {
                    "${error.errorCodeName}: $causeChain"
                } else {
                    error.message ?: "Playback error: ${error.errorCodeName}"
                }
                Log.e(TAG, "ExoPlayer error: $msg", error)
                listener?.onError(msg)
                emitState()
            }
        })

        player = exoPlayer
    }

    private fun acquireCpuWakeLock() {
        try {
            val wl = cpuWakeLock ?: return
            if (!wl.isHeld) {
                wl.acquire(4 * 60 * 60 * 1000L)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "acquireCpuWakeLock warning", t)
        }
    }

    private fun releaseCpuWakeLock() {
        try {
            val wl = cpuWakeLock ?: return
            if (wl.isHeld) {
                wl.release()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "releaseCpuWakeLock warning", t)
        }
    }

    private fun isLocalPathOrUri(uriString: String?): Boolean {
        if (uriString.isNullOrBlank()) return false
        val trimmed = uriString.trim()
        return trimmed.startsWith("file://", ignoreCase = true) || trimmed.startsWith("/")
    }

    private fun resolveVerifiedLocalAudioUri(uriString: String?): Uri? {
        if (!isLocalPathOrUri(uriString)) return null
        val rawPath = uriString!!.trim().removePrefix("file://").removePrefix("FILE://")
        val file = File(rawPath)
        if (!file.exists() || !file.isFile || !file.canRead() || file.length() < 16_384L) {
            return null
        }
        return Uri.fromFile(file)
    }

    private fun startProgressTicker() {
        if (progressTickerJob?.isActive == true) return
        progressTickerJob = serviceScope.launch {
            while (isActive && player?.isPlaying == true) {
                emitState()
                delay(500L)
            }
        }
    }

    private fun stopProgressTicker() {
        progressTickerJob?.cancel()
        progressTickerJob = null
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        return START_STICKY
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val prefs = getSharedPreferences("vibe_prefs", Context.MODE_PRIVATE)
        val keepPlaying = prefs.getBoolean("keep_playing_on_close", false)

        if (player?.isPlaying == true && keepPlaying) {
            // Keep foreground playback & media notification alive
            return
        }

        player?.pause()
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    fun setPlaybackListener(listener: PlaybackListener?) {
        this.listener = listener
    }

    fun setKeepPlayingPreference(enabled: Boolean) {
        keepPlayingOnClose = enabled
        getSharedPreferences("vibe_prefs", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("keep_playing_on_close", enabled)
            .apply()
    }

    fun setLoopMode(enabled: Boolean) {
        isLooping = enabled
        player?.repeatMode = if (enabled) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        emitState()
    }

    fun currentTrack(): TrackData? {
        if (currentIndex in queue.indices) {
            return queue[currentIndex]
        }
        return null
    }

    fun playTrack(track: TrackData) {
        queue.clear()
        queue.add(track)
        currentIndex = 0
        loadAndPlayCurrentTrack()
    }

    fun setQueue(tracks: List<TrackData>, startIndex: Int = 0) {
        queue.clear()
        queue.addAll(tracks)
        currentIndex = if (startIndex in tracks.indices) startIndex else 0
        if (queue.isNotEmpty()) {
            loadAndPlayCurrentTrack()
        }
    }

    /**
     * Downloads or reads raw image bytes so Android SystemUI notification and lock screen
     * display the full, crisp album cover.
     */
    private fun fetchArtworkBytes(url: String?): ByteArray? {
        if (url.isNullOrBlank()) return null
        val key = url.trim()
        artworkBytesCache.get(key)?.let { return it }
        return try {
            val bytes = if (key.startsWith("file://") || key.startsWith("/")) {
                val path = key.removePrefix("file://")
                val f = File(path)
                if (f.exists() && f.canRead() && f.length() > 0L) f.readBytes() else null
            } else if (key.startsWith("http://") || key.startsWith("https://")) {
                val req = Request.Builder().url(key).header("User-Agent", "Mozilla/5.0").build()
                artworkOkHttpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) res.body?.bytes() else null
                }
            } else {
                null
            }
            if (bytes != null && bytes.isNotEmpty()) {
                artworkBytesCache.put(key, bytes)
            }
            bytes
        } catch (_: Exception) {
            null
        }
    }

    private fun buildMediaMetadata(
        track: TrackData,
        isRecommendationBadge: Boolean = false,
        artworkBytes: ByteArray? = null
    ): MediaMetadata {
        val metaBuilder = MediaMetadata.Builder()
            .setTitle(track.title)
            .setArtist(if (isRecommendationBadge) "Recommended • ${track.artist}" else track.artist)
            .setDisplayTitle(track.title)
            .setIsPlayable(true)
            .setIsBrowsable(false)

        if (track.artworkUrl.isNotBlank()) {
            metaBuilder.setArtworkUri(Uri.parse(track.artworkUrl))
        }
        if (artworkBytes != null && artworkBytes.isNotEmpty()) {
            metaBuilder.setArtworkData(artworkBytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
        }
        return metaBuilder.build()
    }

    fun setNextTrack(track: TrackData) {
        val nextPos = (currentIndex + 1).coerceAtMost(queue.size)
        if (nextPos < queue.size) {
            queue.subList(nextPos, queue.size).clear()
        }
        queue.add(track)
        trimPlayerUpcomingItems()
        preloadNextMediaItem()
    }

    fun updateUpcomingQueue(upcomingTracks: List<TrackData>) {
        val nextPos = (currentIndex + 1).coerceAtMost(queue.size)
        if (nextPos < queue.size) {
            queue.subList(nextPos, queue.size).clear()
        }
        queue.addAll(upcomingTracks)
        trimPlayerUpcomingItems()
        preloadNextMediaItem()
    }

    private fun trimPlayerUpcomingItems() {
        player?.let { p ->
            val curMediaIdx = p.currentMediaItemIndex
            if (curMediaIdx >= 0 && curMediaIdx + 1 < p.mediaItemCount) {
                p.removeMediaItems(curMediaIdx + 1, p.mediaItemCount)
            }
        }
    }

    private fun MutableList<TrackData>.indexOfFirstIndexedOrAfter(videoId: String, minIndex: Int): Int {
        for (i in minIndex.coerceAtLeast(0) until size) {
            if (this[i].videoId == videoId) return i
        }
        return indexOfFirst { it.videoId == videoId }
    }

    private fun preloadNextMediaItem() {
        val p = player ?: return
        if (isLooping) return
        val nextIndex = currentIndex + 1
        if (nextIndex !in queue.indices) return
        val nextTrack = queue[nextIndex]

        val curMediaIdx = p.currentMediaItemIndex
        if (curMediaIdx >= 0 && curMediaIdx + 1 < p.mediaItemCount) {
            val queuedNextId = p.getMediaItemAt(curMediaIdx + 1).mediaId
            if (queuedNextId == nextTrack.videoId) return
            p.removeMediaItems(curMediaIdx + 1, p.mediaItemCount)
        }

        if (preloadNextJob?.isActive == true && preloadingNextVideoId == nextTrack.videoId) {
            return
        }

        preloadNextJob?.cancel()
        preloadingNextVideoId = nextTrack.videoId
        preloadNextJob = serviceScope.launch {
            try {
                val rawUrl = nextTrack.streamUrl
                val localUri = if (isLocalPathOrUri(rawUrl)) {
                    resolveVerifiedLocalAudioUri(rawUrl)
                } else {
                    null
                }

                if (isLocalPathOrUri(rawUrl) && localUri == null) {
                    Log.w(TAG, "Skipping corrupt/missing local preload for ${nextTrack.title}")
                    return@launch
                }

                val mediaUri: Uri = if (localUri != null) {
                    localUri
                } else {
                    val resolved = withContext(Dispatchers.IO) {
                        var url = rawUrl
                        if (url.isNullOrBlank() || url.contains("localhost") || url.contains("127.0.0.1")) {
                            val fallbackQuery = "${nextTrack.artist} - ${nextTrack.title}"
                            url = NewPipeService.resolveAudioStream(nextTrack.videoId, fallbackQuery)
                            nextTrack.streamUrl = url
                        }
                        url
                    }
                    if (resolved.isNullOrBlank()) return@launch
                    Uri.parse(resolved)
                }

                val artworkBytes = if (isLocalPathOrUri(nextTrack.artworkUrl)) {
                    withContext(Dispatchers.IO) { fetchArtworkBytes(nextTrack.artworkUrl) }
                } else {
                    withTimeoutOrNull(900L) {
                        withContext(Dispatchers.IO) { fetchArtworkBytes(nextTrack.artworkUrl) }
                    }
                }

                val activePlayer = player ?: return@launch
                if (currentIndex + 1 != nextIndex) return@launch
                val activeCurIdx = activePlayer.currentMediaItemIndex
                if (activeCurIdx >= 0 && activeCurIdx + 1 < activePlayer.mediaItemCount) {
                    if (activePlayer.getMediaItemAt(activeCurIdx + 1).mediaId == nextTrack.videoId) {
                        return@launch
                    }
                    activePlayer.removeMediaItems(activeCurIdx + 1, activePlayer.mediaItemCount)
                }

                val metadata = buildMediaMetadata(nextTrack, isRecommendationBadge = false, artworkBytes = artworkBytes)
                val nextMediaItem = MediaItem.Builder()
                    .setUri(mediaUri)
                    .setMediaId(nextTrack.videoId)
                    .setMediaMetadata(metadata)
                    .build()

                activePlayer.addMediaItem(nextMediaItem)
            } finally {
                if (preloadingNextVideoId == nextTrack.videoId) {
                    preloadingNextVideoId = null
                }
            }
        }
    }

    private fun loadAndPlayCurrentTrack() {
        val track = currentTrack() ?: return

        loadTrackJob?.cancel()
        preloadNextJob?.cancel()
        preloadingNextVideoId = null
        loadingTrackVideoId = track.videoId

        loadTrackJob = serviceScope.launch {
            try {
                val rawUrl = track.streamUrl
                if (isLocalPathOrUri(rawUrl)) {
                    val localUri = withContext(Dispatchers.IO) { resolveVerifiedLocalAudioUri(rawUrl) }
                    if (localUri == null) {
                        Log.e(TAG, "Local offline audio file missing or incomplete for ${track.title} ($rawUrl)")
                        listener?.onError("Offline audio file is incomplete or missing for: ${track.title}")
                        emitState()
                        return@launch
                    }

                    // Local artwork reads are instant; never stall local audio playback on remote artwork
                    val artworkBytes = if (isLocalPathOrUri(track.artworkUrl)) {
                        withContext(Dispatchers.IO) { fetchArtworkBytes(track.artworkUrl) }
                    } else {
                        artworkBytesCache.get(track.artworkUrl.trim())
                    }

                    val metadata = buildMediaMetadata(track, isRecommendationBadge = false, artworkBytes = artworkBytes)
                    val mediaItem = MediaItem.Builder()
                        .setUri(localUri)
                        .setMediaId(track.videoId)
                        .setMediaMetadata(metadata)
                        .build()

                    player?.setMediaItem(mediaItem)
                    player?.prepare()
                    player?.play()
                    emitState()
                    preloadNextMediaItem()
                    return@launch
                }

                val streamDeferred = async(Dispatchers.IO) {
                    var resolved = rawUrl
                    if (resolved.isNullOrBlank() || resolved.contains("localhost") || resolved.contains("127.0.0.1")) {
                        val fallbackQuery = "${track.artist} - ${track.title}"
                        resolved = NewPipeService.resolveAudioStream(track.videoId, fallbackQuery)
                        track.streamUrl = resolved
                    }
                    resolved
                }
                val artworkDeferred = async(Dispatchers.IO) {
                    withTimeoutOrNull(1200L) { fetchArtworkBytes(track.artworkUrl) }
                }

                val streamUrl = streamDeferred.await()
                val artworkBytes = artworkDeferred.await()

                if (!streamUrl.isNullOrBlank()) {
                    val metadata = buildMediaMetadata(track, isRecommendationBadge = false, artworkBytes = artworkBytes)
                    val mediaItem = MediaItem.Builder()
                        .setUri(Uri.parse(streamUrl))
                        .setMediaId(track.videoId)
                        .setMediaMetadata(metadata)
                        .build()

                    player?.setMediaItem(mediaItem)
                    player?.prepare()
                    player?.play()
                    emitState()

                    preloadNextMediaItem()
                } else {
                    val detail = NewPipeService.consumeLastResolutionError()
                    val errMsg = if (!detail.isNullOrBlank()) {
                        "Stream resolution failed: $detail"
                    } else {
                        "Failed to resolve audio stream for: ${track.title}"
                    }
                    Log.e(TAG, "Failed to resolve audio stream for ${track.title} (${track.videoId}): $errMsg")
                    listener?.onError(errMsg)
                    emitState()
                }
            } finally {
                if (loadingTrackVideoId == track.videoId) {
                    loadingTrackVideoId = null
                }
            }
        }
    }

    fun play() {
        val cur = currentTrack()
        if (cur != null && loadTrackJob?.isActive == true && loadingTrackVideoId == cur.videoId) {
            return
        }
        val currentItem = player?.currentMediaItem
        if (cur != null && currentItem?.mediaId == cur.videoId && currentItem.localConfiguration?.uri != null) {
            player?.play()
            emitState()
            return
        }

        if (cur != null) {
            loadAndPlayCurrentTrack()
            return
        }

        // User tapped Play from persistent recommendation MPRIS
        val rec = getRecommendedTrack()
        if (rec != null) {
            playTrack(rec)
            return
        }

        player?.play()
        emitState()
    }

    fun pause() {
        player?.pause()
        emitState()
    }

    fun seekTo(positionMs: Long) {
        player?.seekTo(positionMs.coerceAtLeast(0L))
        emitState()
    }

    fun skipNext() {
        if (currentIndex + 1 < queue.size) {
            currentIndex++
            loadAndPlayCurrentTrack()
        } else if (isLooping && queue.isNotEmpty()) {
            currentIndex = 0
            loadAndPlayCurrentTrack()
        } else {
            preparePersistentRecommendation()
        }
    }

    fun skipPrevious() {
        val currentPos = player?.currentPosition ?: 0L
        if (currentPos > 3000L) {
            seekTo(0)
            return
        }

        if (currentIndex > 0) {
            currentIndex--
            loadAndPlayCurrentTrack()
        } else {
            seekTo(0)
        }
    }

    fun getCurrentState(): PlaybackStateData {
        val p = player
        val isPlaying = p?.isPlaying ?: false
        val pos = p?.currentPosition ?: 0L
        val dur = p?.duration.takeIf { it != null && it > 0 } ?: ((currentTrack()?.durationSec ?: 0L) * 1000L)
        return PlaybackStateData(
            isPlaying = isPlaying,
            positionMs = pos,
            durationMs = dur,
            currentTrack = currentTrack(),
            queueIndex = currentIndex,
            loopMode = isLooping
        )
    }

    private fun emitState() {
        val state = getCurrentState()
        listener?.onStateChanged(state)
    }

    // ==========================================
    // Persistent Recommendation MPRIS
    // ==========================================

    fun setRecommendedTrack(track: TrackData) {
        try {
            val prefs = getSharedPreferences("vibe_prefs", Context.MODE_PRIVATE)
            prefs.edit()
                .putString("rec_video_id", track.videoId)
                .putString("rec_title", track.title)
                .putString("rec_artist", track.artist)
                .putString("rec_artwork_url", track.artworkUrl)
                .putLong("rec_duration_sec", track.durationSec)
                .putString("rec_stream_url", track.streamUrl ?: "")
                .apply()
        } catch (t: Throwable) {
            Log.w(TAG, "Failed to persist recommended track", t)
        }
    }

    fun getRecommendedTrack(): TrackData? {
        val prefs = getSharedPreferences("vibe_prefs", Context.MODE_PRIVATE)
        val videoId = prefs.getString("rec_video_id", null) ?: return null
        val title = prefs.getString("rec_title", "Show Me How") ?: "Show Me How"
        val artist = prefs.getString("rec_artist", "Men I Trust") ?: "Men I Trust"
        val artworkUrl = prefs.getString("rec_artwork_url", "") ?: ""
        val durationSec = prefs.getLong("rec_duration_sec", 215L)
        val streamUrl = prefs.getString("rec_stream_url", null)?.takeIf { it.isNotBlank() }
        return TrackData(videoId, title, artist, artworkUrl, durationSec, streamUrl)
    }

    fun preparePersistentRecommendation() {
        val track = getRecommendedTrack() ?: TrackData(
            videoId = "OZRYzH0Q0pU",
            title = "Show Me How",
            artist = "Men I Trust",
            artworkUrl = "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/cf/57/39/cf5739e6-332a-e64c-bed0-b763893c0517/artwork.jpg/600x600bb.jpg",
            durationSec = 215L
        )

        serviceScope.launch {
            try {
                val artworkBytes = withContext(Dispatchers.IO) {
                    fetchArtworkBytes(track.artworkUrl)
                }
                val metadata = buildMediaMetadata(track, isRecommendationBadge = true, artworkBytes = artworkBytes)
                val mediaItem = MediaItem.Builder()
                    .setMediaId(track.videoId)
                    .setMediaMetadata(metadata)
                    .build()

                player?.setMediaItem(mediaItem)
                player?.pause()
            } catch (t: Throwable) {
                Log.w(TAG, "preparePersistentRecommendation error", t)
            }
        }
    }

    override fun onDestroy() {
        stopProgressTicker()
        releaseCpuWakeLock()
        loadTrackJob?.cancel()
        preloadNextJob?.cancel()
        serviceJob.cancel()
        mediaSession?.run {
            player.release()
            release()
            mediaSession = null
        }
        player = null
        instance = null
        super.onDestroy()
    }
}
