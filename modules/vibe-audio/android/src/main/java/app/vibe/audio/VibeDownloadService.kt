package app.vibe.audio

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.io.File
import java.util.concurrent.ConcurrentHashMap

class VibeDownloadService : Service() {

    companion object {
        private const val TAG = "VibeDownloadService"
        private const val CHANNEL_ID = "vibe_downloads"
        private const val NOTIFICATION_ID = 4201
        private const val MAX_CONCURRENT = 2
        private const val MAX_RETRIES = 3

        @Volatile
        var instance: VibeDownloadService? = null
    }

    interface DownloadListener {
        fun onDownloadProgress(videoId: String, status: String, error: String?)
    }

    inner class LocalBinder : Binder() {
        fun getService(): VibeDownloadService = this@VibeDownloadService
    }

    private val binder = LocalBinder()
    private val serviceJob = SupervisorJob()
    private val exceptionHandler = CoroutineExceptionHandler { _, t ->
        Log.e(TAG, "Unhandled download coroutine error", t)
    }
    private val scope = CoroutineScope(Dispatchers.IO + serviceJob + exceptionHandler)
    private val semaphore = Semaphore(MAX_CONCURRENT)
    private val activeJobs = ConcurrentHashMap<String, Job>()

    @Volatile
    private var listener: DownloadListener? = null
    private var totalQueued = 0
    private var completedCount = 0

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onCreate() {
        super.onCreate()
        instance = this
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureForeground("Preparing offline downloads...", 0, 0, true)
        return START_NOT_STICKY
    }

    fun setDownloadListener(listener: DownloadListener?) {
        this.listener = listener
    }

    fun enqueueDownload(videoId: String, query: String, destPath: String) {
        if (videoId.isBlank() || destPath.isBlank()) return
        if (activeJobs[videoId]?.isActive == true) return

        totalQueued++
        ensureForeground("Downloading $completedCount / $totalQueued", completedCount, totalQueued, totalQueued == 0)
        listener?.onDownloadProgress(videoId, "queued", null)

        val job = scope.launch {
            try {
                semaphore.withPermit {
                    listener?.onDownloadProgress(videoId, "downloading", null)
                    var success = false
                    var lastError: String? = null

                    for (attempt in 1..MAX_RETRIES) {
                        try {
                            success = NewPipeService.downloadAudioToFile(
                                videoId,
                                query.ifBlank { null },
                                destPath
                            )
                            if (success) break
                            lastError = "Download failed (attempt $attempt)"
                        } catch (ce: CancellationException) {
                            throw ce
                        } catch (t: Throwable) {
                            lastError = t.message ?: "Download error"
                        }
                        if (attempt < MAX_RETRIES) {
                            delay(attempt * 1500L)
                        }
                    }

                    if (success) {
                        completedCount++
                        listener?.onDownloadProgress(videoId, "done", null)
                    } else {
                        cleanupPartial(destPath)
                        listener?.onDownloadProgress(videoId, "failed", lastError ?: "Download failed")
                    }
                }
            } catch (ce: CancellationException) {
                cleanupPartial(destPath)
                listener?.onDownloadProgress(videoId, "failed", "Cancelled")
            } finally {
                activeJobs.remove(videoId)
                updateNotificationOrStop()
            }
        }
        activeJobs[videoId] = job
    }

    fun cancelDownload(videoId: String) {
        activeJobs.remove(videoId)?.cancel()
        updateNotificationOrStop()
    }

    fun cancelAllDownloads() {
        val jobs = activeJobs.values.toList()
        activeJobs.clear()
        jobs.forEach { it.cancel() }
        totalQueued = 0
        completedCount = 0
        stopForegroundCompat()
        stopSelf()
    }

    private fun cleanupPartial(destPath: String) {
        try {
            val clean = destPath.removePrefix("file://")
            File("$clean.tmp").delete()
        } catch (_: Throwable) {}
    }

    private fun updateNotificationOrStop() {
        if (activeJobs.isEmpty()) {
            totalQueued = 0
            completedCount = 0
            stopForegroundCompat()
            stopSelf()
        } else {
            ensureForeground("Downloading $completedCount / $totalQueued", completedCount, totalQueued, false)
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Offline Downloads",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Background progress for offline audio downloads"
                }
                nm.createNotificationChannel(channel)
            }
        }
    }

    private fun ensureForeground(text: String, progress: Int, max: Int, indeterminate: Boolean) {
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_vibe_notification)
            .setContentTitle("vibe Offline Downloads")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(max, progress, indeterminate)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    override fun onDestroy() {
        activeJobs.clear()
        serviceJob.cancel()
        scope.cancel()
        instance = null
        super.onDestroy()
    }
}
