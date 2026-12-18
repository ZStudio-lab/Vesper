package com.vesper.android.network

import com.vesper.android.model.WebCitation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.FormBody
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URI
import java.net.URLDecoder

class WebSearchClient(private val http: OkHttpClient) {

    suspend fun search(query: String, maxResults: Int = 5): List<WebCitation> =
        withContext(Dispatchers.IO) {
            val trimmed = query.trim()
            if (trimmed.isEmpty()) return@withContext emptyList()

            val body = FormBody.Builder()
                .add("q", trimmed)
                .build()
            val req = Request.Builder()
                .url("https://html.duckduckgo.com/html/")
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
                )
                .post(body)
                .build()

            val html = runCatching {
                http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) "" else res.body?.string().orEmpty()
                }
            }.getOrDefault("")

            if (html.isBlank()) return@withContext emptyList()

            val linkRegex = Regex(
                """<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>""",
                setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
            )
            val snippetRegex = Regex(
                """<a[^>]*class="result__snippet"[^>]*>(.*?)</a>|<div[^>]*class="result__snippet"[^>]*>(.*?)</div>""",
                setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
            )

            val links = linkRegex.findAll(html).toList()
            val snippets = snippetRegex.findAll(html).toList()

            val out = mutableListOf<WebCitation>()
            for ((idx, match) in links.withIndex()) {
                if (out.size >= maxResults) break
                val rawHref = decodeHtml(match.groupValues[1])
                val resolvedUrl = resolveDdgRedirect(rawHref)
                if (!resolvedUrl.startsWith("http")) continue
                val title = stripTags(match.groupValues[2]).ifBlank { resolvedUrl }
                val rawSnippet = snippets.getOrNull(idx)?.let { m ->
                    m.groupValues[1].ifBlank { m.groupValues[2] }
                }.orEmpty()
                val snippet = stripTags(rawSnippet)
                val domain = runCatching { URI(resolvedUrl).host.removePrefix("www.") }
                    .getOrDefault("web")
                out += WebCitation(
                    title = title,
                    url = resolvedUrl,
                    domain = domain,
                    snippet = snippet
                )
            }
            out
        }

    private fun resolveDdgRedirect(url: String): String {
        val full = if (url.startsWith("//")) "https:$url" else url
        val idx = full.indexOf("uddg=")
        if (idx == -1) return full
        val tail = full.substring(idx + 5).substringBefore('&')
        return runCatching { URLDecoder.decode(tail, "UTF-8") }.getOrDefault(full)
    }

    private fun stripTags(input: String): String =
        decodeHtml(input.replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim())

    private fun decodeHtml(s: String): String = s
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}
