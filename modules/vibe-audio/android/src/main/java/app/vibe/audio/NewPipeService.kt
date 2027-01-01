package app.vibe.audio

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.schabi.newpipe.extractor.MediaFormat
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.services.youtube.YoutubeParsingHelper
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

object NewPipeService {
    private const val TAG = "VibeNewPipe"
    private const val DESKTOP_USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"
    private const val ANDROID_VR_USER_AGENT =
        "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"
    private const val ANDROID_USER_AGENT =
        "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip"
    private const val IOS_USER_AGENT =
        "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"

    @Volatile
    private var lastResolutionError: String? = null

    fun consumeLastResolutionError(): String? {
        val err = lastResolutionError
        lastResolutionError = null
        return err
    }

    private val isInitialized = AtomicBoolean(false)
    private val youtubeIdRegex = Regex("^[a-zA-Z0-9_-]{11}$")

    private val fallbackHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val downloadHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    @Synchronized
    fun ensureInitialized() {
        if (!isInitialized.get()) {
            try {
                NewPipe.init(OkHttpDownloader.getInstance())
                isInitialized.set(true)
            } catch (t: Throwable) {
                Log.e(TAG, "NewPipe init error", t)
            }
        }
    }

    /**
     * Returns HTTP request headers matching the client that generated the stream URL
     * so ExoPlayer and file downloads do not get HTTP 403 from googlevideo.com.
     */
    fun getPlaybackHeaders(url: String): Map<String, String> {
        return try {
            when {
                YoutubeParsingHelper.isVisionOsStreamingUrl(url) ||
                    url.contains("c=VISIONOS") ||
                    url.contains("EgVo2aDSNQ") -> mapOf(
                    "User-Agent" to YoutubeParsingHelper.getVisionOsUserAgent(null)
                )
                url.contains("c=WEB_REMIX") -> mapOf(
                    "User-Agent" to DESKTOP_USER_AGENT,
                    "Origin" to "https://music.youtube.com",
                    "Referer" to "https://music.youtube.com/"
                )
                YoutubeParsingHelper.isWebStreamingUrl(url) -> mapOf(
                    "User-Agent" to DESKTOP_USER_AGENT,
                    "Origin" to "https://www.youtube.com",
                    "Referer" to "https://www.youtube.com/"
                )
                url.contains("c=ANDROID_VR") -> mapOf(
                    "User-Agent" to ANDROID_VR_USER_AGENT
                )
                url.contains("c=IOS") -> mapOf(
                    "User-Agent" to IOS_USER_AGENT
                )
                url.contains("c=ANDROID") -> mapOf(
                    "User-Agent" to ANDROID_USER_AGENT
                )
                else -> mapOf(
                    "User-Agent" to DESKTOP_USER_AGENT
                )
            }
        } catch (_: Exception) {
            mapOf("User-Agent" to DESKTOP_USER_AGENT)
        }
    }

    private fun cleanArtist(rawArtist: String?): String {
        if (rawArtist.isNullOrBlank()) return "Unknown Artist"
        return rawArtist
            .replace(" - Topic", "", ignoreCase = true)
            .replace("Official Artist Channel", "", ignoreCase = true)
            .replace("VEVO", "", ignoreCase = true)
            .trim()
    }

    private fun cleanTitle(rawTitle: String?): String {
        if (rawTitle.isNullOrBlank()) return "Unknown Title"
        return rawTitle
            .replace(Regex("(?i)\\[(official\\s*(video|audio|music video|lyric video))\\]"), "")
            .replace(Regex("(?i)\\((official\\s*(video|audio|music video|lyric video))\\)"), "")
            .replace(Regex("(?i)\\[hd\\]"), "")
            .replace(Regex("(?i)\\(hd\\)"), "")
            .trim()
    }

    private fun normalizeArtwork(rawUrl: String?, videoId: String): String {
        if (rawUrl.isNullOrBlank()) {
            return "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
        }
        return if (rawUrl.startsWith("//")) "https:$rawUrl" else rawUrl
    }

    /**
     * Search for songs using NewPipe YouTube extractor, falling back to unfiltered search if music filter returns empty.
     */
    suspend fun searchTracks(query: String, smartAudioMatch: Boolean = true): List<TrackData> = withContext(Dispatchers.IO) {
        ensureInitialized()
        val searchQuery = if (smartAudioMatch && !query.contains("full song", ignoreCase = true)) {
            "$query Full Song"
        } else {
            query
        }

        val primaryFilter = if (smartAudioMatch) listOf("music_songs") else emptyList()
        val primaryResults = runSearch(searchQuery, primaryFilter)
        if (primaryResults.isNotEmpty()) {
            return@withContext primaryResults
        }

        // Retry without content filter or modifier if strict music filter returned empty
        if (smartAudioMatch) {
            return@withContext runSearch(query, emptyList())
        }
        emptyList()
    }

    private fun runSearch(searchQuery: String, contentFilter: List<String>): List<TrackData> {
        return try {
            val service = ServiceList.YouTube
            val searchExtractor = service.getSearchExtractor(searchQuery, contentFilter, "")
            searchExtractor.fetchPage()

            val items = searchExtractor.initialPage.items
            val tracks = mutableListOf<TrackData>()

            for (item in items) {
                if (item is StreamInfoItem) {
                    val rawUrl = item.url ?: ""
                    val videoId = extractVideoId(rawUrl)
                    if (videoId.isNotBlank() && item.duration in 60L..600L) {
                        val bestThumb = item.thumbnails.maxByOrNull { it.width }?.url
                        val artworkUrl = normalizeArtwork(bestThumb, videoId)
                        val duration = if (item.duration > 0) item.duration else 180L

                        tracks.add(
                            TrackData(
                                videoId = videoId,
                                title = cleanTitle(item.name),
                                artist = cleanArtist(item.uploaderName),
                                artworkUrl = artworkUrl,
                                durationSec = duration
                            )
                        )
                    }
                }
            }
            tracks
        } catch (t: Throwable) {
            Log.w(TAG, "Search error for '$searchQuery': ${t.message}")
            emptyList()
        }
    }

    /**
     * Resolves the highest-bitrate M4A or WebM direct HTTP audio stream URL for a videoId.
     * Uses fallbackQuery if videoId is an iTunes ID or slug.
     */
    suspend fun resolveAudioStream(videoId: String, fallbackQuery: String? = null): String? = withContext(Dispatchers.IO) {
        ensureInitialized()
        var targetId = videoId.trim()

        if (!youtubeIdRegex.matches(targetId)) {
            val cleanQuery = if (!fallbackQuery.isNullOrBlank()) {
                fallbackQuery.trim()
            } else {
                targetId.removePrefix("itunes_").replace("_", " ").trim()
            }
            if (cleanQuery.isNotBlank()) {
                val searchResults = searchTracks(cleanQuery, smartAudioMatch = false)
                if (searchResults.isNotEmpty()) {
                    targetId = searchResults[0].videoId
                } else {
                    Log.w(TAG, "No YouTube search result for query '$cleanQuery'")
                    return@withContext null
                }
            } else {
                return@withContext null
            }
        }

        lastResolutionError = null
        // Primary: NewPipeExtractor
        try {
            val watchUrl = "https://www.youtube.com/watch?v=$targetId"
            val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, watchUrl)

            // Only keep actual HTTP URLs (ignore DASH XML manifest strings where isUrl == false)
            val audioStreams = streamInfo.audioStreams.filter {
                it.isUrl && !it.content.isNullOrBlank() && it.content.startsWith("http")
            }
            val sortedStreams = audioStreams.sortedWith(
                compareByDescending<AudioStream> { it.format == MediaFormat.M4A }
                    .thenByDescending { if (it.averageBitrate > 0) it.averageBitrate else it.bitrate }
            )

            for (stream in sortedStreams) {
                val candidateUrl = stream.content
                if (!candidateUrl.isNullOrBlank() && isStreamReachable(candidateUrl)) {
                    return@withContext candidateUrl
                }
            }
            if (sortedStreams.isNotEmpty()) {
                lastResolutionError = "HTTP 403 from audio stream CDN"
            }
        } catch (t: Throwable) {
            lastResolutionError = t.message ?: t.javaClass.simpleName
            Log.w(TAG, "NewPipe extraction failed for $targetId: ${t.message}", t)
        }

        // Secondary fallback: Direct InnerTube (VISIONOS + ANDROID_VR with visitorData) & Piped
        return@withContext try {
            resolveFallback(targetId)
        } catch (t: Throwable) {
            if (lastResolutionError.isNullOrBlank()) {
                lastResolutionError = t.message ?: t.javaClass.simpleName
            }
            Log.w(TAG, "Fallback resolution error for $targetId: ${t.message}")
            null
        }
    }

    private fun isStreamReachable(url: String): Boolean {
        return try {
            val reqBuilder = Request.Builder()
                .url(url)
                .header("Range", "bytes=0-0")
            for ((k, v) in getPlaybackHeaders(url)) {
                reqBuilder.header(k, v)
            }
            fallbackHttpClient.newCall(reqBuilder.build()).execute().use { res ->
                if (!res.isSuccessful && res.code != 206) {
                    lastResolutionError = "HTTP ${res.code} ${res.message}"
                    false
                } else {
                    true
                }
            }
        } catch (e: Exception) {
            lastResolutionError = e.message ?: e.javaClass.simpleName
            false
        }
    }

    private fun fetchVisitorData(clientJson: JSONObject, headers: Map<String, String>): String? {
        return try {
            val payload = JSONObject().apply {
                put("context", JSONObject().apply { put("client", clientJson) })
            }.toString()
            val reqBuilder = Request.Builder()
                .url("https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            for ((k, v) in headers) {
                reqBuilder.header(k, v)
            }
            fallbackHttpClient.newCall(reqBuilder.build()).execute().use { res ->
                if (!res.isSuccessful) return null
                val body = res.body?.string() ?: return null
                JSONObject(body).optJSONObject("responseContext")?.optString("visitorData")
                    ?.takeIf { it.isNotBlank() }
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun parseDirectAudioUrlFromPlayerResponse(json: JSONObject): String? {
        val playability = json.optJSONObject("playabilityStatus")
        val status = playability?.optString("status") ?: ""
        if (status.isNotEmpty() && !status.equals("OK", ignoreCase = true)) {
            val reason = playability?.optString("reason")
            if (!reason.isNullOrBlank()) {
                lastResolutionError = "$status: $reason"
            }
            return null
        }
        val formats = json.optJSONObject("streamingData")?.optJSONArray("adaptiveFormats") ?: return null
        val candidates = mutableListOf<Pair<Int, String>>()
        for (i in 0 until formats.length()) {
            val fmt = formats.getJSONObject(i)
            val mime = fmt.optString("mimeType")
            val directUrl = fmt.optString("url")
            if (mime.startsWith("audio/") && directUrl.startsWith("http")) {
                val bitrate = fmt.optInt("bitrate", 0)
                val score = if (mime.contains("mp4")) bitrate + 1_000_000 else bitrate
                candidates.add(score to directUrl)
            }
        }
        candidates.sortByDescending { it.first }
        for ((_, url) in candidates) {
            if (isStreamReachable(url)) {
                return url
            }
        }
        return null
    }

    private fun resolveFallback(targetId: String): String? {
        // 1. Try YouTube InnerTube VISIONOS with fresh visitorData
        try {
            val visionUa = YoutubeParsingHelper.getVisionOsUserAgent(null)
            val clientObj = JSONObject().apply {
                put("clientName", "VISIONOS")
                put("clientVersion", "1.04")
                put("deviceMake", "Apple")
                put("deviceModel", "RealityDevice17,1")
                put("osName", "visionOS")
                put("osVersion", "26.6.0.23O770")
                put("hl", "en")
                put("gl", "US")
                put("utcOffsetMinutes", 0)
            }
            val headers = mapOf(
                "User-Agent" to visionUa,
                "X-Goog-Api-Format-Version" to "2"
            )
            fetchVisitorData(clientObj, headers)?.let { clientObj.put("visitorData", it) }

            val payload = JSONObject().apply {
                put("context", JSONObject().apply { put("client", clientObj) })
                put("videoId", targetId)
                put("contentCheckOk", true)
                put("racyCheckOk", true)
            }.toString()

            val req = Request.Builder()
                .url("https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false&id=$targetId")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .header("User-Agent", visionUa)
                .header("X-Goog-Api-Format-Version", "2")
                .build()

            fallbackHttpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    res.body?.string()?.takeIf { it.isNotBlank() }?.let { body ->
                        parseDirectAudioUrlFromPlayerResponse(JSONObject(body))?.let { return it }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "VISIONOS fallback failed for $targetId: ${e.message}")
        }

        // 2. Try YouTube InnerTube ANDROID_VR player with complete device metadata & visitorData
        try {
            val clientObj = JSONObject().apply {
                put("hl", "en")
                put("gl", "US")
                put("clientName", "ANDROID_VR")
                put("clientVersion", "1.60.19")
                put("deviceMake", "Oculus")
                put("deviceModel", "Quest 3")
                put("osName", "Android")
                put("osVersion", "12L")
                put("androidSdkVersion", 32)
            }
            val headers = mapOf(
                "User-Agent" to ANDROID_VR_USER_AGENT,
                "X-Goog-Api-Format-Version" to "2"
            )
            fetchVisitorData(clientObj, headers)?.let { clientObj.put("visitorData", it) }

            val payload = JSONObject().apply {
                put("context", JSONObject().apply { put("client", clientObj) })
                put("videoId", targetId)
                put("contentCheckOk", true)
                put("racyCheckOk", true)
            }.toString()

            val req = Request.Builder()
                .url("https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .header("User-Agent", ANDROID_VR_USER_AGENT)
                .header("X-Goog-Api-Format-Version", "2")
                .build()

            fallbackHttpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    res.body?.string()?.takeIf { it.isNotBlank() }?.let { body ->
                        parseDirectAudioUrlFromPlayerResponse(JSONObject(body))?.let { return it }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "ANDROID_VR fallback failed for $targetId: ${e.message}")
        }

        // 3. Last-resort Piped instances
        val instances = listOf(
            "https://pipedapi.kavin.rocks/streams/",
            "https://api.piped.private.coffee/streams/",
            "https://pipedapi.tokhmi.xyz/streams/"
        )
        for (base in instances) {
            try {
                val req = Request.Builder()
                    .url(base + targetId)
                    .header("User-Agent", DESKTOP_USER_AGENT)
                    .build()
                fallbackHttpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val body = res.body?.string() ?: return@use
                        val json = JSONObject(body)
                        val audioStreams: JSONArray = json.optJSONArray("audioStreams") ?: return@use
                        var bestUrl: String? = null
                        var bestScore = -1
                        for (i in 0 until audioStreams.length()) {
                            val stream = audioStreams.getJSONObject(i)
                            val url = stream.optString("url")
                            val mimeType = stream.optString("mimeType")
                            val bitrate = stream.optInt("bitrate", 0)
                            if (url.startsWith("http")) {
                                val score = if (mimeType.contains("mp4")) bitrate + 1_000_000 else bitrate
                                if (score > bestScore) {
                                    bestScore = score
                                    bestUrl = url
                                }
                            }
                        }
                        if (!bestUrl.isNullOrBlank()) return bestUrl
                    }
                }
            } catch (_: Exception) {
                // try next instance
            }
        }
        return null
    }

    /**
     * Fetches related recommendation tracks seeded by a videoId.
     */
    suspend fun getRelatedTracks(videoId: String): List<TrackData> = withContext(Dispatchers.IO) {
        ensureInitialized()
        if (!youtubeIdRegex.matches(videoId.trim())) {
            return@withContext emptyList()
        }
        try {
            val watchUrl = "https://www.youtube.com/watch?v=${videoId.trim()}"
            val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, watchUrl)
            val relatedItems = streamInfo.relatedItems ?: emptyList()

            val tracks = mutableListOf<TrackData>()
            for (item in relatedItems) {
                if (item is StreamInfoItem) {
                    val id = extractVideoId(item.url ?: "")
                    if (id.isNotBlank() && item.duration in 60L..600L) {
                        val bestThumb = item.thumbnails.maxByOrNull { it.width }?.url
                        val artworkUrl = normalizeArtwork(bestThumb, id)
                        val duration = if (item.duration > 0) item.duration else 180L

                        tracks.add(
                            TrackData(
                                videoId = id,
                                title = cleanTitle(item.name),
                                artist = cleanArtist(item.uploaderName),
                                artworkUrl = artworkUrl,
                                durationSec = duration
                            )
                        )
                    }
                }
            }
            tracks
        } catch (t: Throwable) {
            Log.w(TAG, "getRelatedTracks failed for $videoId: ${t.message}")
            emptyList()
        }
    }

    /**
     * Downloads the resolved audio stream directly via OkHttp with client-matched headers
     * and automatic fallback retry, writing atomically to destFilePath.
     */
    suspend fun downloadAudioToFile(
        videoId: String,
        fallbackQuery: String? = null,
        destFilePath: String
    ): Boolean = withContext(Dispatchers.IO) {
        ensureInitialized()
        val cleanPath = destFilePath.removePrefix("file://")
        val destFile = File(cleanPath)
        destFile.parentFile?.mkdirs()
        val tempFile = File("$cleanPath.tmp")

        try {
            var targetId = videoId.trim()
            if (!youtubeIdRegex.matches(targetId)) {
                val cleanQuery = if (!fallbackQuery.isNullOrBlank()) {
                    fallbackQuery.trim()
                } else {
                    targetId.removePrefix("itunes_").removePrefix("apple_").replace("_", " ").trim()
                }
                if (cleanQuery.isNotBlank()) {
                    val searchResults = searchTracks(cleanQuery, smartAudioMatch = false)
                    if (searchResults.isNotEmpty()) {
                        targetId = searchResults[0].videoId
                    } else {
                        return@withContext false
                    }
                } else {
                    return@withContext false
                }
            }

            val candidateUrls = mutableListOf<String>()
            resolveAudioStream(targetId, fallbackQuery)?.let { candidateUrls.add(it) }
            resolveFallback(targetId)?.let { fb ->
                if (!candidateUrls.contains(fb)) candidateUrls.add(fb)
            }

            for (url in candidateUrls) {
                try {
                    if (tempFile.exists()) tempFile.delete()
                    val headers = getPlaybackHeaders(url)
                    val reqBuilder = Request.Builder().url(url)
                    for ((k, v) in headers) {
                        reqBuilder.header(k, v)
                    }
                    downloadHttpClient.newCall(reqBuilder.build()).execute().use { res ->
                        if (res.isSuccessful) {
                            val body = res.body ?: return@use
                            val expectedLength = body.contentLength()
                            var totalWritten = 0L
                            body.byteStream().use { input ->
                                FileOutputStream(tempFile).use { output ->
                                    val buffer = ByteArray(16 * 1024)
                                    while (true) {
                                        val read = input.read(buffer)
                                        if (read == -1) break
                                        output.write(buffer, 0, read)
                                        totalWritten += read
                                    }
                                    output.flush()
                                }
                            }
                            val isComplete = expectedLength <= 0L || totalWritten >= expectedLength
                            if (isComplete && tempFile.exists() && tempFile.length() >= 16 * 1024) {
                                if (destFile.exists()) destFile.delete()
                                if (tempFile.renameTo(destFile)) {
                                    return@withContext true
                                }
                            } else {
                                Log.w(
                                    TAG,
                                    "Discarding incomplete download for $targetId (written=$totalWritten, expected=$expectedLength)"
                                )
                            }
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "Download attempt failed for $targetId: ${t.message}")
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "downloadAudioToFile failed for $videoId: ${t.message}")
        } finally {
            if (tempFile.exists()) {
                try {
                    tempFile.delete()
                } catch (_: Throwable) {}
            }
        }
        false
    }

    private fun extractVideoId(url: String): String {
        return when {
            url.contains("v=") -> url.substringAfter("v=").substringBefore("&")
            url.contains("youtu.be/") -> url.substringAfter("youtu.be/").substringBefore("?")
            else -> url.substringAfterLast("/")
        }
    }
}
