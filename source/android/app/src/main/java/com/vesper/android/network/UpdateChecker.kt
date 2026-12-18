package com.vesper.android.network

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request

data class AppUpdateInfo(
    val version: String,
    val downloadUrl: String? = null,
    val releaseUrl: String? = null
)

data class AppUpdateResult(
    val currentVersion: String,
    val latestVersion: String? = null,
    val hasUpdate: Boolean = false,
    val updateInfo: AppUpdateInfo? = null,
    val error: String? = null
)

object UpdateChecker {
    private data class Candidate(
        val version: String,
        val releaseUrl: String?,
        val assets: JsonArray
    )

    private data class Asset(val name: String, val url: String)

    private const val RELEASES_URL =
        "https://api.github.com/repos/ZStudio-lab/Vesper/releases?per_page=100"

    fun parseStrictSemver(value: String): Triple<Int, Int, Int>? {
        val match = Regex("^v?(\\d+)\\.(\\d+)\\.(\\d+)$", RegexOption.IGNORE_CASE)
            .matchEntire(value.trim()) ?: return null
        return Triple(
            match.groupValues[1].toIntOrNull() ?: return null,
            match.groupValues[2].toIntOrNull() ?: return null,
            match.groupValues[3].toIntOrNull() ?: return null
        )
    }

    fun compareSemver(a: String, b: String): Int {
        val pa = parseStrictSemver(a) ?: return 0
        val pb = parseStrictSemver(b) ?: return 0
        if (pa.first != pb.first) return if (pa.first > pb.first) 1 else -1
        if (pa.second != pb.second) return if (pa.second > pb.second) 1 else -1
        if (pa.third != pb.third) return if (pa.third > pb.third) 1 else -1
        return 0
    }

    fun check(client: OkHttpClient, currentVersion: String): AppUpdateResult {
        return try {
            val request = Request.Builder()
                .url(RELEASES_URL)
                .header("User-Agent", "Vesper-Android")
                .header("Accept", "application/vnd.github+json")
                .build()
            val body = client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return AppUpdateResult(
                        currentVersion = currentVersion,
                        error = "Update check failed (${response.code})."
                    )
                }
                response.body?.string().orEmpty()
            }
            val releases = Json.parseToJsonElement(body).jsonArray
            val candidates = releases.mapNotNull { element ->
                val obj = element.jsonObject
                if (obj["draft"]?.jsonPrimitive?.booleanOrNull == true) return@mapNotNull null
                if (obj["prerelease"]?.jsonPrimitive?.booleanOrNull == true) return@mapNotNull null
                val tag = obj["tag_name"]?.jsonPrimitive?.contentOrNull.orEmpty()
                if (tag.startsWith("cli-", ignoreCase = true)) return@mapNotNull null
                if (parseStrictSemver(tag) == null) return@mapNotNull null
                Candidate(
                    version = tag.replaceFirst(Regex("^v", RegexOption.IGNORE_CASE), ""),
                    releaseUrl = obj["html_url"]?.jsonPrimitive?.contentOrNull,
                    assets = obj["assets"]?.jsonArray ?: JsonArray(emptyList())
                )
            }.sortedWith { a, b -> compareSemver(b.version, a.version) }

            val latest = candidates.firstOrNull()
                ?: return AppUpdateResult(
                    currentVersion = currentVersion,
                    error = "No Android release found."
                )

            if (compareSemver(latest.version, currentVersion) <= 0) {
                return AppUpdateResult(
                    currentVersion = currentVersion,
                    latestVersion = latest.version,
                    hasUpdate = false
                )
            }

            val apkAssets = latest.assets.mapNotNull { el ->
                val obj = el.jsonObject
                val name = obj["name"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val url = obj["browser_download_url"]?.jsonPrimitive?.contentOrNull.orEmpty()
                if (!name.endsWith(".apk", ignoreCase = true) || url.isBlank()) null
                else Asset(name, url)
            }
            val asset = apkAssets.firstOrNull {
                it.name.contains("Vesper-", ignoreCase = true) &&
                    it.name.contains("android", ignoreCase = true)
            } ?: apkAssets.firstOrNull()

            AppUpdateResult(
                currentVersion = currentVersion,
                latestVersion = latest.version,
                hasUpdate = true,
                updateInfo = AppUpdateInfo(
                    version = latest.version,
                    downloadUrl = asset?.url,
                    releaseUrl = latest.releaseUrl
                )
            )
        } catch (t: Throwable) {
            AppUpdateResult(
                currentVersion = currentVersion,
                error = t.message ?: "Update check failed."
            )
        }
    }
}
