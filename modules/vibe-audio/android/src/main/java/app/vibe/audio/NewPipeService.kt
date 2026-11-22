package app.vibe.audio

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.schabi.newpipe.extractor.MediaFormat
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.services.youtube.YouTubeService
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import java.util.concurrent.atomic.AtomicBoolean

object NewPipeService {
    private val isInitialized = AtomicBoolean(false)

    fun ensureInitialized() {
        if (isInitialized.compareAndSet(false, true)) {
            try {
                NewPipe.init(OkHttpDownloader.getInstance())
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    /**
     * Cleans artist names by removing YouTube topic suffixes and common noise.
     */
    private fun cleanArtist(rawArtist: String?): String {
        if (rawArtist.isNullOrBlank()) return "Unknown Artist"
        return rawArtist
            .replace(" - Topic", "", ignoreCase = true)
            .replace("Official Artist Channel", "", ignoreCase = true)
            .replace("VEVO", "", ignoreCase = true)
            .trim()
    }

    /**
     * Cleans song titles by stripping extraneous video tags like (Official Music Video).
     */
    private fun cleanTitle(rawTitle: String?): String {
        if (rawTitle.isNullOrBlank()) return "Unknown Title"
        return rawTitle
            .replace(Regex("(?i)\\[(official\\s*(video|audio|music video|lyric video))\\]"), "")
            .replace(Regex("(?i)\\((official\\s*(video|audio|music video|lyric video))\\)"), "")
            .replace(Regex("(?i)\\[hd\\]"), "")
            .replace(Regex("(?i)\\(hd\\)"), "")
            .trim()
    }

    /**
     * Search for songs using NewPipe YouTube extractor filtered to music songs.
     */
    suspend fun searchTracks(query: String, smartAudioMatch: Boolean = true): List<TrackData> = withContext(Dispatchers.IO) {
        ensureInitialized()
        try {
            val service = ServiceList.YouTube as YouTubeService
            // Refine search query with "Full Song" when smartAudioMatch is active
            val searchQuery = if (smartAudioMatch && !query.contains("full song", ignoreCase = true)) {
                "$query Full Song"
            } else {
                query
            }
            val contentFilter = if (smartAudioMatch) listOf("music_songs") else emptyList()
            val searchExtractor = service.getSearchExtractor(searchQuery, contentFilter, null)
            searchExtractor.fetchPage()

            val items = searchExtractor.initialPage.items
            val tracks = mutableListOf<TrackData>()

            for (item in items) {
                if (item is StreamInfoItem) {
                    val rawUrl = item.url ?: ""
                    val videoId = extractVideoId(rawUrl)
                    // Strict 10-minute maximum limit (600s) and 60-second minimum limit
                    if (videoId.isNotBlank() && item.duration in 60L..600L) {
                        val highestResArtwork = item.thumbnails.maxByOrNull { it.width }?.url
                            ?: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80"
                        
                        val duration = if (item.duration > 0) item.duration else 180L

                        tracks.add(
                            TrackData(
                                videoId = videoId,
                                title = cleanTitle(item.name),
                                artist = cleanArtist(item.uploaderName),
                                artworkUrl = highestResArtwork,
                                durationSec = duration
                            )
                        )
                    }
                }
            }
            tracks
        } catch (e: Exception) {
            e.printStackTrace()
            emptyList()
        }
    }

    /**
     * Resolves the highest-bitrate M4A or WebM audio-only stream URL for a videoId.
     */
    suspend fun resolveAudioStream(videoId: String): String? = withContext(Dispatchers.IO) {
        ensureInitialized()
        try {
            var targetId = videoId
            // If videoId is not a valid 11-character YouTube ID, resolve it via search
            if (targetId.length != 11 || targetId.contains("_") || targetId.startsWith("itunes_")) {
                val cleanQuery = targetId
                    .removePrefix("itunes_")
                    .replace("_", " ")
                val searchResults = searchTracks(cleanQuery, smartAudioMatch = true)
                if (searchResults.isNotEmpty()) {
                    targetId = searchResults[0].videoId
                } else {
                    return@withContext null
                }
            }

            val watchUrl = "https://www.youtube.com/watch?v=$targetId"
            val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, watchUrl)

            // Prefer MediaFormat.M4A audio streams first, fallback to highest bitrate available
            val audioStreams = streamInfo.audioStreams
            val m4aStreams = audioStreams.filter { it.format == MediaFormat.M4A }
            val candidateStreams = if (m4aStreams.isNotEmpty()) m4aStreams else audioStreams

            val bestStream: AudioStream? = candidateStreams.maxByOrNull { it.averageBitrate }
                ?: candidateStreams.maxByOrNull { it.bitrate }

            bestStream?.content ?: resolveFallback(targetId)
        } catch (e: Exception) {
            e.printStackTrace()
            resolveFallback(videoId)
        }
    }

    private fun resolveFallback(targetId: String): String? {
        val instances = listOf(
            "https://pipedapi.kavin.rocks/streams/",
            "https://api.piped.privacy.com.de/streams/",
            "https://pipedapi.tokhmi.xyz/streams/"
        )
        val okClient = okhttp3.OkHttpClient.Builder()
            .connectTimeout(5, java.util.concurrent.TimeUnit.SECONDS)
            .readTimeout(5, java.util.concurrent.TimeUnit.SECONDS)
            .build()

        for (base in instances) {
            try {
                val req = okhttp3.Request.Builder()
                    .url(base + targetId)
                    .header("User-Agent", "Mozilla/5.0")
                    .build()
                val res = okClient.newCall(req).execute()
                if (res.isSuccessful) {
                    val body = res.body?.string() ?: continue
                    val json = org.json.JSONObject(body)
                    val audioStreams = json.optJSONArray("audioStreams")
                    if (audioStreams != null && audioStreams.length() > 0) {
                        for (i in 0 until audioStreams.length()) {
                            val stream = audioStreams.getJSONObject(i)
                            val url = stream.optString("url")
                            if (url.isNotBlank()) return url
                        }
                    }
                }
            } catch (e: Exception) {
                // Try next instance
            }
        }
        return null
    }

    /**
     * Fetches related recommendation tracks seeded by a videoId.
     */
    suspend fun getRelatedTracks(videoId: String): List<TrackData> = withContext(Dispatchers.IO) {
        ensureInitialized()
        try {
            val watchUrl = "https://www.youtube.com/watch?v=$videoId"
            val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, watchUrl)
            val relatedItems = streamInfo.relatedItems ?: emptyList()

            val tracks = mutableListOf<TrackData>()
            for (item in relatedItems) {
                if (item is StreamInfoItem) {
                    val id = extractVideoId(item.url ?: "")
                    // Strict 10-minute maximum limit (600s) and 60-second minimum limit
                    if (id.isNotBlank() && item.duration in 60L..600L) {
                        val highestResArtwork = item.thumbnails.maxByOrNull { it.width }?.url
                            ?: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80"
                        val duration = if (item.duration > 0) item.duration else 180L

                        tracks.add(
                            TrackData(
                                videoId = id,
                                title = cleanTitle(item.name),
                                artist = cleanArtist(item.uploaderName),
                                artworkUrl = highestResArtwork,
                                durationSec = duration
                            )
                        )
                    }
                }
            }
            tracks
        } catch (e: Exception) {
            e.printStackTrace()
            emptyList()
        }
    }

    private fun extractVideoId(url: String): String {
        return if (url.contains("v=")) {
            url.substringAfter("v=").substringBefore("&")
        } else if (url.contains("youtu.be/")) {
            url.substringAfter("youtu.be/").substringBefore("?")
        } else {
            url.substringAfterLast("/")
        }
    }
}
