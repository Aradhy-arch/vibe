package app.vibe.audio

import java.io.Serializable

data class TrackData(
    val videoId: String,
    val title: String,
    val artist: String,
    val artworkUrl: String,
    val durationSec: Long,
    var streamUrl: String? = null
) : Serializable {
    fun toMap(): Map<String, Any?> = mapOf(
        "videoId" to videoId,
        "title" to title,
        "artist" to artist,
        "artworkUrl" to artworkUrl,
        "durationSec" to durationSec,
        "streamUrl" to streamUrl
    )

    companion object {
        fun fromMap(map: Map<String, Any?>): TrackData {
            val videoId = map["videoId"] as? String ?: ""
            val title = map["title"] as? String ?: "Unknown Title"
            val artist = map["artist"] as? String ?: "Unknown Artist"
            val artworkUrl = map["artworkUrl"] as? String ?: ""
            val durationSec = when (val d = map["durationSec"]) {
                is Number -> d.toLong()
                else -> 0L
            }
            val streamUrl = map["streamUrl"] as? String
            return TrackData(videoId, title, artist, artworkUrl, durationSec, streamUrl)
        }
    }
}

data class PlaybackStateData(
    val isPlaying: Boolean,
    val positionMs: Long,
    val durationMs: Long,
    val currentTrack: TrackData?,
    val queueIndex: Int,
    val loopMode: Boolean
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "isPlaying" to isPlaying,
        "positionMs" to positionMs,
        "durationMs" to durationMs,
        "currentTrack" to currentTrack?.toMap(),
        "queueIndex" to queueIndex,
        "loopMode" to loopMode
    )
}
