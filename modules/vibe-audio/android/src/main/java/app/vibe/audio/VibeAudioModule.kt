package app.vibe.audio

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.util.Log
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class VibeAudioModule : Module(), VibePlaybackService.PlaybackListener {

    private val moduleExceptionHandler = CoroutineExceptionHandler { _, throwable ->
        Log.e("VibeAudioModule", "Unhandled coroutine error", throwable)
    }
    private val moduleScope = CoroutineScope(SupervisorJob() + Dispatchers.Main + moduleExceptionHandler)
    private var service: VibePlaybackService? = null
    private var isBound = false
    private val pendingActions = mutableListOf<(VibePlaybackService) -> Unit>()

    private fun getPlaybackService(): VibePlaybackService? {
        return service ?: VibePlaybackService.instance
    }

    private fun withService(startForPlayback: Boolean = false, action: (VibePlaybackService) -> Unit) {
        try {
            if (startForPlayback) {
                ensureServiceBound(startService = true)
            }
            val s = getPlaybackService()
            if (s != null) {
                action(s)
            } else {
                pendingActions.add(action)
                ensureServiceBound(startService = startForPlayback)
            }
        } catch (t: Throwable) {
            Log.e("VibeAudioModule", "withService failed", t)
        }
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            try {
                if (binder is VibePlaybackService.LocalBinder) {
                    val s = binder.getService()
                    service = s
                    s.setPlaybackListener(this@VibeAudioModule)
                    isBound = true

                    val queued = pendingActions.toList()
                    pendingActions.clear()
                    queued.forEach {
                        try {
                            it(s)
                        } catch (t: Throwable) {
                            Log.e("VibeAudioModule", "Pending action failed", t)
                        }
                    }
                }
            } catch (t: Throwable) {
                Log.e("VibeAudioModule", "onServiceConnected error", t)
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            service?.setPlaybackListener(null)
            service = null
            isBound = false
        }
    }

    private fun ensureServiceBound(startService: Boolean = false) {
        try {
            val context = appContext.reactContext?.applicationContext ?: return
            val intent = Intent(context, VibePlaybackService::class.java)
            if (startService) {
                try {
                    context.startService(intent)
                } catch (t: Throwable) {
                    Log.w("VibeAudioModule", "startService skipped", t)
                }
            }
            val existing = VibePlaybackService.instance
            if (existing != null) {
                service = existing
                existing.setPlaybackListener(this@VibeAudioModule)
                if (!isBound) {
                    context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
                }
                return
            }
            if (service == null && !isBound) {
                context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
            }
        } catch (t: Throwable) {
            Log.e("VibeAudioModule", "ensureServiceBound failed", t)
        }
    }

    override fun definition() = ModuleDefinition {
        Name("VibeAudio")

        Events("onPlaybackStateChanged", "onTrackEnded", "onError", "onPlaybackError")

        OnCreate {
            ensureServiceBound()
        }

        OnDestroy {
            pendingActions.clear()
            service?.setPlaybackListener(null)
            val context = appContext.reactContext?.applicationContext
            if (isBound && context != null) {
                try {
                    context.unbindService(serviceConnection)
                } catch (e: Exception) {
                    e.printStackTrace()
                }
                isBound = false
            }
            moduleScope.cancel()
        }

        AsyncFunction("searchTracks") Coroutine { query: String, smartAudioMatch: Boolean ->
            withContext(Dispatchers.IO) {
                val results = NewPipeService.searchTracks(query, smartAudioMatch)
                results.map { it.toMap() }
            }
        }

        AsyncFunction("resolveAudioStream") Coroutine { videoId: String, query: String ->
            withContext(Dispatchers.IO) {
                NewPipeService.resolveAudioStream(videoId, query.ifBlank { null })
            }
        }

        AsyncFunction("getRelatedTracks") Coroutine { videoId: String ->
            withContext(Dispatchers.IO) {
                val results = NewPipeService.getRelatedTracks(videoId)
                results.map { it.toMap() }
            }
        }

        AsyncFunction("downloadAudio") Coroutine { videoId: String, query: String, destPath: String ->
            withContext(Dispatchers.IO) {
                NewPipeService.downloadAudioToFile(videoId, query.ifBlank { null }, destPath)
            }
        }

        Function("getStreamHeaders") { url: String ->
            NewPipeService.getPlaybackHeaders(url)
        }

        Function("playTrack") { trackMap: Map<String, Any?> ->
            val track = TrackData.fromMap(trackMap)
            moduleScope.launch(Dispatchers.Main) {
                withService(startForPlayback = true) { it.playTrack(track) }
            }
        }

        Function("setQueue") { tracksList: List<Map<String, Any?>>, startIndex: Int ->
            val tracks = tracksList.map { TrackData.fromMap(it) }
            moduleScope.launch(Dispatchers.Main) {
                withService(startForPlayback = true) { it.setQueue(tracks, startIndex) }
            }
        }

        Function("play") {
            moduleScope.launch(Dispatchers.Main) {
                withService(startForPlayback = true) { it.play() }
            }
        }

        Function("pause") {
            moduleScope.launch(Dispatchers.Main) {
                withService { it.pause() }
            }
        }

        Function("seekTo") { positionMs: Double ->
            moduleScope.launch(Dispatchers.Main) {
                withService { it.seekTo(positionMs.toLong()) }
            }
        }

        Function("skipNext") {
            moduleScope.launch(Dispatchers.Main) {
                withService { it.skipNext() }
            }
        }

        Function("skipPrevious") {
            moduleScope.launch(Dispatchers.Main) {
                withService { it.skipPrevious() }
            }
        }

        Function("setLoopMode") { enabled: Boolean ->
            moduleScope.launch(Dispatchers.Main) {
                withService { it.setLoopMode(enabled) }
            }
        }

        Function("setKeepPlayingOnClose") { enabled: Boolean ->
            moduleScope.launch(Dispatchers.Main) {
                withService { it.setKeepPlayingPreference(enabled) }
            }
        }

        Function("setRecommendedTrack") { trackMap: Map<String, Any?> ->
            val track = TrackData.fromMap(trackMap)
            moduleScope.launch(Dispatchers.Main) {
                withService { it.setRecommendedTrack(track) }
            }
        }

        Function("getPlaybackState") {
            val state = getPlaybackService()?.getCurrentState()
                ?: PlaybackStateData(
                    isPlaying = false,
                    positionMs = 0L,
                    durationMs = 0L,
                    currentTrack = null,
                    queueIndex = 0,
                    loopMode = false
                )
            state.toMap()
        }

        AsyncFunction("readContentUriText") Coroutine { uriString: String ->
            withContext(Dispatchers.IO) {
                readTextFromUri(uriString)
            }
        }

        AsyncFunction("getPendingSharedVibeContent") {
            extractSharedVibeContentFromActivity()
        }
    }

    private fun readTextFromUri(uriString: String): String? {
        return try {
            val context = appContext.reactContext ?: return null
            val uri = Uri.parse(uriString)
            context.contentResolver.openInputStream(uri)?.use { stream ->
                stream.bufferedReader(Charsets.UTF_8).readText()
            }
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "readTextFromUri failed for $uriString", t)
            null
        }
    }

    private fun extractSharedVibeContentFromActivity(): String? {
        return try {
            val activity = appContext.activityProvider?.currentActivity ?: return null
            val intent = activity.intent ?: return null
            if (intent.action != Intent.ACTION_SEND) return null

            val streamUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }

            val text = when {
                streamUri != null -> readTextFromUri(streamUri.toString())
                else -> intent.getStringExtra(Intent.EXTRA_TEXT)
            }
            // Clear action so we don't re-import on subsequent resume
            intent.action = null
            text
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "extractSharedVibeContentFromActivity failed", t)
            null
        }
    }

    override fun onStateChanged(state: PlaybackStateData) {
        try {
            sendEvent("onPlaybackStateChanged", state.toMap())
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "sendEvent onPlaybackStateChanged failed", t)
        }
    }

    override fun onTrackEnded(videoId: String) {
        try {
            sendEvent("onTrackEnded", mapOf("videoId" to videoId))
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "sendEvent onTrackEnded failed", t)
        }
    }

    override fun onError(message: String) {
        try {
            sendEvent("onError", mapOf("message" to message))
            sendEvent("onPlaybackError", mapOf("message" to message))
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "sendEvent onError failed", t)
        }
    }
}
