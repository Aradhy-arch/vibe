package app.vibe.audio

import okhttp3.Headers
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request
import org.schabi.newpipe.extractor.downloader.Response
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException
import java.io.IOException
import java.util.concurrent.TimeUnit

class OkHttpDownloader private constructor(private val client: OkHttpClient) : Downloader() {

    companion object {
        private const val DEFAULT_USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

        @Volatile
        private var instance: OkHttpDownloader? = null

        fun getInstance(): OkHttpDownloader {
            return instance ?: synchronized(this) {
                instance ?: OkHttpDownloader(
                    OkHttpClient.Builder()
                        .connectTimeout(30, TimeUnit.SECONDS)
                        .readTimeout(30, TimeUnit.SECONDS)
                        .followRedirects(true)
                        .followSslRedirects(true)
                        .build()
                ).also { instance = it }
            }
        }
    }

    @Throws(IOException::class, ReCaptchaException::class)
    override fun execute(request: Request): Response {
        val httpMethod = request.httpMethod()
        val url = request.url()
        val headers = request.headers()
        val dataToSend = request.dataToSend()

        val requestHeaders = Headers.Builder()
        requestHeaders.set("User-Agent", DEFAULT_USER_AGENT)

        for ((key, values) in headers) {
            requestHeaders.removeAll(key)
            for (value in values) {
                requestHeaders.add(key, value)
            }
        }

        val requestBody = when {
            dataToSend != null -> dataToSend.toRequestBody(null)
            httpMethod.equals("POST", ignoreCase = true) -> ByteArray(0).toRequestBody(null)
            else -> null
        }

        val okHttpRequest = okhttp3.Request.Builder()
            .url(url)
            .method(httpMethod, requestBody)
            .headers(requestHeaders.build())
            .build()

        client.newCall(okHttpRequest).execute().use { okHttpResponse ->
            if (okHttpResponse.code == 429) {
                throw ReCaptchaException("reCaptcha Challenge requested", url)
            }

            val responseBody = okHttpResponse.body?.string() ?: ""
            val responseHeaders = okHttpResponse.headers.toMultimap()
            val latestUrl = okHttpResponse.request.url.toString()

            return Response(
                okHttpResponse.code,
                okHttpResponse.message,
                responseHeaders,
                responseBody,
                latestUrl
            )
        }
    }
}
