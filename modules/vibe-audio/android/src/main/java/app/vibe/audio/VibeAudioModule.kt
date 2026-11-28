package app.vibe.audio

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class VibeAudioModule : Module(), VibePlaybackService.PlaybackListener {

    private val moduleScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var service: VibePlaybackService? = null
    private var isBound = false
    private val pendingActions = mutableListOf<(VibePlaybackService) -> Unit>()

    private fun getPlaybackService(): VibePlaybackService? {
        return service ?: VibePlaybackService.instance
    }

    private fun withService(action: (VibePlaybackService) -> Unit) {
        val s = getPlaybackService()
        if (s != null) {
            action(s)
        } else {
            pendingActions.add(action)
            ensureServiceBound()
        }
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            if (binder is VibePlaybackService.LocalBinder) {
                val s = binder.getService()
                service = s
                s.setPlaybackListener(this@VibeAudioModule)
                isBound = true

                val queued = pendingActions.toList()
                pendingActions.clear()
                queued.forEach { it(s) }
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            service?.setPlaybackListener(null)
            service = null
            isBound = false
        }
    }

    private fun ensureServiceBound() {
        val context = appContext.reactContext?.applicationContext ?: return
        val existing = VibePlaybackService.instance
        if (existing != null) {
            service = existing
            existing.setPlaybackListener(this@VibeAudioModule)
            if (!isBound) {
                val intent = Intent(context, VibePlaybackService::class.java)
                context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
            }
            return
        }
        if (service == null && !isBound) {
            val intent = Intent(context, VibePlaybackService::class.java)
            context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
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

        Function("getStreamHeaders") { url: String ->
            NewPipeService.getPlaybackHeaders(url)
        }

        Function("playTrack") { trackMap: Map<String, Any?> ->
            val track = TrackData.fromMap(trackMap)
            moduleScope.launch(Dispatchers.Main) {
                withService { it.playTrack(track) }
            }
        }

        Function("setQueue") { tracksList: List<Map<String, Any?>>, startIndex: Int ->
            val tracks = tracksList.map { TrackData.fromMap(it) }
            moduleScope.launch(Dispatchers.Main) {
                withService { it.setQueue(tracks, startIndex) }
            }
        }

        Function("play") {
            moduleScope.launch(Dispatchers.Main) {
                withService { it.play() }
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
    }

    override fun onStateChanged(state: PlaybackStateData) {
        sendEvent("onPlaybackStateChanged", state.toMap())
    }

    override fun onTrackEnded(videoId: String) {
        sendEvent("onTrackEnded", mapOf("videoId" to videoId))
    }

    override fun onError(message: String) {
        sendEvent("onError", mapOf("message" to message))
        sendEvent("onPlaybackError", mapOf("message" to message))
    }
}
