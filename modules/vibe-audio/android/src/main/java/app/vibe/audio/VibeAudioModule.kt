package app.vibe.audio

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Log
import androidx.core.content.FileProvider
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
import org.json.JSONArray
import org.json.JSONObject

class VibeAudioModule : Module(), VibePlaybackService.PlaybackListener, VibeDownloadService.DownloadListener {

    private val moduleExceptionHandler = CoroutineExceptionHandler { _, throwable ->
        Log.e("VibeAudioModule", "Unhandled coroutine error", throwable)
    }
    private val moduleScope = CoroutineScope(SupervisorJob() + Dispatchers.Main + moduleExceptionHandler)
    private var service: VibePlaybackService? = null
    private var isBound = false
    private val pendingActions = mutableListOf<(VibePlaybackService) -> Unit>()
    private var downloadService: VibeDownloadService? = null
    private var isDownloadBound = false
    private val pendingDownloadActions = mutableListOf<(VibeDownloadService) -> Unit>()

    private val downloadServiceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            if (binder is VibeDownloadService.LocalBinder) {
                val s = binder.getService()
                downloadService = s
                s.setDownloadListener(this@VibeAudioModule)
                isDownloadBound = true
                val queued = pendingDownloadActions.toList()
                pendingDownloadActions.clear()
                queued.forEach { it(s) }
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            downloadService?.setDownloadListener(null)
            downloadService = null
            isDownloadBound = false
        }
    }

    private fun withDownloadService(action: (VibeDownloadService) -> Unit) {
        val context = appContext.reactContext?.applicationContext ?: return
        val existing = downloadService ?: VibeDownloadService.instance
        if (existing != null) {
            downloadService = existing
            existing.setDownloadListener(this@VibeAudioModule)
            action(existing)
            return
        }
        pendingDownloadActions.add(action)
        val intent = Intent(context, VibeDownloadService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "startForegroundService failed", t)
        }
        if (!isDownloadBound) {
            context.bindService(intent, downloadServiceConnection, Context.BIND_AUTO_CREATE)
        }
    }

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

        Events(
            "onPlaybackStateChanged",
            "onTrackEnded",
            "onTrackTransition",
            "onIncomingVibeShare",
            "onDownloadProgress",
            "onError",
            "onPlaybackError"
        )

        OnCreate {
            ensureServiceBound()
        }

        OnNewIntent { intent: Intent ->
            if (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_VIEW) {
                moduleScope.launch(Dispatchers.IO) {
                    val payload = resolveIncomingIntentPayload(intent)
                    if (payload != null) {
                        withContext(Dispatchers.Main) {
                            try {
                                sendEvent("onIncomingVibeShare", payload)
                            } catch (t: Throwable) {
                                Log.w("VibeAudioModule", "sendEvent onIncomingVibeShare failed", t)
                            }
                        }
                    }
                }
            }
        }

        OnDestroy {
            pendingActions.clear()
            pendingDownloadActions.clear()
            service?.setPlaybackListener(null)
            downloadService?.setDownloadListener(null)
            val context = appContext.reactContext?.applicationContext
            if (isBound && context != null) {
                try {
                    context.unbindService(serviceConnection)
                } catch (e: Exception) {
                    e.printStackTrace()
                }
                isBound = false
            }
            if (isDownloadBound && context != null) {
                try {
                    context.unbindService(downloadServiceConnection)
                } catch (e: Exception) {
                    e.printStackTrace()
                }
                isDownloadBound = false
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

        Function("enqueueBackgroundDownload") { videoId: String, query: String, destPath: String ->
            moduleScope.launch(Dispatchers.Main) {
                withDownloadService { it.enqueueDownload(videoId, query, destPath) }
            }
        }

        Function("cancelBackgroundDownload") { videoId: String ->
            moduleScope.launch(Dispatchers.Main) {
                (downloadService ?: VibeDownloadService.instance)?.cancelDownload(videoId)
            }
        }

        Function("cancelAllBackgroundDownloads") {
            moduleScope.launch(Dispatchers.Main) {
                (downloadService ?: VibeDownloadService.instance)?.cancelAllDownloads()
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

        Function("setNextTrack") { trackMap: Map<String, Any?> ->
            val track = TrackData.fromMap(trackMap)
            moduleScope.launch(Dispatchers.Main) {
                withService { it.setNextTrack(track) }
            }
        }

        Function("updateUpcomingQueue") { tracksList: List<Map<String, Any?>> ->
            val tracks = tracksList.map { TrackData.fromMap(it) }
            moduleScope.launch(Dispatchers.Main) {
                withService { it.updateUpcomingQueue(tracks) }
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

        AsyncFunction("resolveIncomingUri") Coroutine { uriString: String ->
            withContext(Dispatchers.IO) {
                resolveUriPayload(uriString)
            }
        }

        AsyncFunction("consumePendingShareIntent") {
            extractPendingSendIntentFromActivity()
        }

        AsyncFunction("getPendingSharedVibeContent") {
            extractSharedVibeContentFromActivity()
        }

        Function("getAppVersion") {
            try {
                val context = appContext.reactContext
                if (context != null) {
                    val info = context.packageManager.getPackageInfo(context.packageName, 0)
                    info.versionName ?: ""
                } else {
                    ""
                }
            } catch (_: Throwable) {
                ""
            }
        }

        AsyncFunction("installApk") { filePath: String ->
            launchApkInstaller(filePath)
        }
    }

    private fun launchApkInstaller(rawPath: String): String {
        val context = appContext.reactContext ?: return "failed"
        return try {
            val cleanPath = rawPath.removePrefix("file://").trim()
            if (cleanPath.isEmpty()) return "failed"
            val apkFile = java.io.File(cleanPath)
            if (!apkFile.exists() || apkFile.length() < 100_000L) {
                return "failed"
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !context.packageManager.canRequestPackageInstalls()
            ) {
                val permIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${context.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                (appContext.currentActivity ?: context).startActivity(permIntent)
                return "permission_required"
            }

            val authority = "${context.packageName}.FileSystemFileProvider"
            val contentUri = FileProvider.getUriForFile(context, authority, apkFile)
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(contentUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            (appContext.currentActivity ?: context).startActivity(installIntent)
            "launched"
        } catch (t: Throwable) {
            Log.e("VibeAudioModule", "launchApkInstaller failed for $rawPath", t)
            "failed"
        }
    }

    private fun queryDisplayName(uri: Uri): String {
        val context = appContext.reactContext ?: return uri.lastPathSegment ?: ""
        return try {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) cursor.getString(idx) else null
                } else {
                    null
                }
            } ?: uri.lastPathSegment ?: ""
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "queryDisplayName failed for $uri", t)
            uri.lastPathSegment ?: ""
        }
    }

    private fun isValidVibePayload(fileName: String, content: String?): Boolean {
        if (fileName.trim().endsWith(".vibe", ignoreCase = true)) {
            return true
        }
        val trimmed = content?.trim() ?: return false
        if (trimmed.isEmpty()) return false
        if (trimmed.startsWith("#VIBE", ignoreCase = true)) {
            return true
        }
        if (trimmed.startsWith("{")) {
            return try {
                val obj = JSONObject(trimmed)
                obj.has("tracks") && obj.get("tracks") is JSONArray
            } catch (_: Throwable) {
                false
            }
        }
        if (trimmed.startsWith("[")) {
            return try {
                val arr = JSONArray(trimmed)
                arr.length() > 0
            } catch (_: Throwable) {
                false
            }
        }
        return false
    }

    private fun resolveUriPayload(uriString: String): Map<String, Any?> {
        val uri = try {
            Uri.parse(uriString)
        } catch (_: Throwable) {
            return mapOf(
                "fileName" to "",
                "content" to null,
                "isValidVibeFile" to false,
                "uri" to uriString
            )
        }
        val fileName = queryDisplayName(uri)
        val content = readTextFromUri(uriString)
        val isValid = isValidVibePayload(fileName, content)
        return mapOf(
            "fileName" to fileName,
            "content" to content,
            "isValidVibeFile" to isValid,
            "uri" to uriString
        )
    }

    private fun resolveIncomingIntentPayload(intent: Intent): Map<String, Any?>? {
        if (intent.action == Intent.ACTION_VIEW) {
            val viewUri = intent.data ?: return null
            val scheme = viewUri.scheme?.lowercase() ?: ""
            if (scheme != "content" && scheme != "file") {
                return null
            }
            val payload = resolveUriPayload(viewUri.toString())
            intent.action = null
            intent.data = null
            return payload
        }
        return resolveSendIntentPayload(intent)
    }

    private fun resolveSendIntentPayload(intent: Intent): Map<String, Any?>? {
        if (intent.action != Intent.ACTION_SEND) return null
        val streamUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }

        if (streamUri != null) {
            val payload = resolveUriPayload(streamUri.toString())
            intent.action = null
            return payload
        }

        val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return null
        val isValid = isValidVibePayload("", text)
        intent.action = null
        return mapOf(
            "fileName" to "shared.vibe",
            "content" to text,
            "isValidVibeFile" to isValid,
            "uri" to ""
        )
    }

    private fun extractPendingSendIntentFromActivity(): Map<String, Any?>? {
        return try {
            val activity = appContext.activityProvider?.currentActivity ?: return null
            val intent = activity.intent ?: return null
            resolveIncomingIntentPayload(intent)
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "extractPendingSendIntentFromActivity failed", t)
            null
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

    override fun onTrackTransition(track: TrackData, queueIndex: Int) {
        try {
            sendEvent(
                "onTrackTransition",
                mapOf(
                    "track" to track.toMap(),
                    "queueIndex" to queueIndex
                )
            )
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "sendEvent onTrackTransition failed", t)
        }
    }

    override fun onDownloadProgress(videoId: String, status: String, error: String?) {
        try {
            sendEvent(
                "onDownloadProgress",
                mapOf(
                    "videoId" to videoId,
                    "status" to status,
                    "error" to error
                )
            )
        } catch (t: Throwable) {
            Log.w("VibeAudioModule", "sendEvent onDownloadProgress failed", t)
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
