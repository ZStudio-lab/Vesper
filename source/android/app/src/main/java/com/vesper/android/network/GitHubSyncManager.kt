package com.vesper.android.network

import android.util.Base64
import com.vesper.android.data.VesperStore
import com.vesper.android.model.CloudSyncSnapshot
import com.vesper.android.model.CloudUserInfo
import com.vesper.android.model.PersistedStoreData
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.FormBody
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

data class DeviceCodePrompt(
    val deviceCode: String,
    val userCode: String,
    val verificationUri: String,
    val expiresInSec: Int,
    val intervalSec: Int
)

class GitHubSyncManager(
    private val http: OkHttpClient,
    private val store: VesperStore
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    companion object {
        const val CLIENT_ID = "Ov23ligdwy4TA0H5X1q9"
        private const val GIST_FILENAME = "vesper-cloud-sync.json"
        private const val GIST_DESCRIPTION = "Vesper Cloud Sync (conversations, projects, settings, memory)"
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    }

    suspend fun startDeviceFlow(): DeviceCodePrompt = withContext(Dispatchers.IO) {
        val body = FormBody.Builder()
            .add("client_id", CLIENT_ID)
            .add("scope", "read:user user:email gist")
            .build()
        val req = Request.Builder()
            .url("https://github.com/login/device/code")
            .header("Accept", "application/json")
            .post(body)
            .build()
        http.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (!res.isSuccessful) error("GitHub device auth failed (${res.code})")
            val obj = json.parseToJsonElement(raw).jsonObject
            val err = obj["error_description"]?.jsonPrimitive?.content ?: obj["error"]?.jsonPrimitive?.content
            if (!err.isNullOrBlank()) error(err)
            DeviceCodePrompt(
                deviceCode = obj["device_code"]?.jsonPrimitive?.content.orEmpty(),
                userCode = obj["user_code"]?.jsonPrimitive?.content.orEmpty(),
                verificationUri = obj["verification_uri"]?.jsonPrimitive?.content
                    ?: "https://github.com/login/device",
                expiresInSec = obj["expires_in"]?.jsonPrimitive?.content?.toIntOrNull() ?: 900,
                intervalSec = obj["interval"]?.jsonPrimitive?.content?.toIntOrNull() ?: 5
            )
        }
    }

    suspend fun pollForAccessToken(prompt: DeviceCodePrompt): Pair<String, CloudUserInfo> =
        withContext(Dispatchers.IO) {
            var waitMs = (prompt.intervalSec.coerceAtLeast(5)) * 1000L
            val deadline = System.currentTimeMillis() + prompt.expiresInSec * 1000L
            while (System.currentTimeMillis() < deadline) {
                delay(waitMs)
                val body = FormBody.Builder()
                    .add("client_id", CLIENT_ID)
                    .add("device_code", prompt.deviceCode)
                    .add("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
                    .build()
                val req = Request.Builder()
                    .url("https://github.com/login/oauth/access_token")
                    .header("Accept", "application/json")
                    .post(body)
                    .build()
                http.newCall(req).execute().use { res ->
                    val raw = res.body?.string().orEmpty()
                    val obj = json.parseToJsonElement(raw).jsonObject
                    val token = obj["access_token"]?.jsonPrimitive?.content
                    if (!token.isNullOrBlank()) {
                        store.setGitHubToken(token)
                        val user = fetchUser(token)
                        return@withContext token to user
                    }
                    when (obj["error"]?.jsonPrimitive?.content) {
                        "authorization_pending" -> Unit
                        "slow_down" -> waitMs += 5000L
                        "expired_token" -> error("GitHub sign-in code expired. Please try again.")
                        "access_denied" -> error("GitHub authorization was cancelled.")
                        else -> {
                            val desc = obj["error_description"]?.jsonPrimitive?.content
                            if (!desc.isNullOrBlank()) error(desc)
                        }
                    }
                }
            }
            error("GitHub sign-in timed out.")
        }

    suspend fun fetchUser(accessToken: String): CloudUserInfo = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("https://api.github.com/user")
            .header("Authorization", "Bearer $accessToken")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "Vesper-Android")
            .get()
            .build()
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) error("GitHub session invalid (${res.code})")
            val obj = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
            val id = obj["id"]?.jsonPrimitive?.content ?: "0"
            val login = obj["login"]?.jsonPrimitive?.content ?: "user"
            val name = (obj["name"] as? JsonPrimitive)?.content ?: login
            val avatar = (obj["avatar_url"] as? JsonPrimitive)?.content
            val email = (obj["email"] as? JsonPrimitive)?.content
                ?: "$login@users.noreply.github.com"
            CloudUserInfo(
                uid = "github:$id",
                email = email,
                displayName = name,
                photoURL = avatar,
                providerId = "github.com"
            )
        }
    }

    suspend fun syncWithGist(): PersistedStoreData = withContext(Dispatchers.IO) {
        val token = store.getGitHubToken() ?: error("Not signed in with GitHub.")
        val ghUser = fetchUser(token)
        val listReq = Request.Builder()
            .url("https://api.github.com/gists?per_page=100")
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "Vesper-Android")
            .get()
            .build()

        var existingGistId: String? = null
        var remoteSnapshot: CloudSyncSnapshot? = null

        http.newCall(listReq).execute().use { res ->
            if (!res.isSuccessful) error("Failed to list GitHub Gists (${res.code})")
            val arr = json.parseToJsonElement(res.body?.string().orEmpty()).jsonArray
            val match = arr.firstOrNull { item ->
                val obj = item.jsonObject
                val files = obj["files"] as? JsonObject
                val desc = (obj["description"] as? JsonPrimitive)?.content
                files?.containsKey(GIST_FILENAME) == true || desc == GIST_DESCRIPTION
            }?.jsonObject
            existingGistId = match?.get("id")?.jsonPrimitive?.content
        }

        if (!existingGistId.isNullOrBlank()) {
            val detailReq = Request.Builder()
                .url("https://api.github.com/gists/$existingGistId")
                .header("Authorization", "Bearer $token")
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "Vesper-Android")
                .get()
                .build()
            http.newCall(detailReq).execute().use { res ->
                if (res.isSuccessful) {
                    val detail = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
                    val content = detail["files"]?.jsonObject
                        ?.get(GIST_FILENAME)?.jsonObject
                        ?.get("content")?.jsonPrimitive?.content
                    if (!content.isNullOrBlank()) {
                        remoteSnapshot = runCatching {
                            json.decodeFromString<CloudSyncSnapshot>(content)
                        }.getOrNull()
                    }
                }
            }
        }

        val shouldSyncKeys = store.getSnapshot().settings.syncApiKeys
        val remoteKeys = if (shouldSyncKeys) decryptApiKeys(remoteSnapshot?.encryptedApiKeys, ghUser.uid) else emptyMap()
        val mergedKeys = LinkedHashMap<String, String>()
        if (shouldSyncKeys) {
            mergedKeys.putAll(remoteKeys)
            store.getAllApiKeys().forEach { (k, v) ->
                if (v.isNotBlank()) mergedKeys[k] = v
            }
            store.mergeApiKeys(mergedKeys)
        }

        val merged = if (remoteSnapshot != null) {
            if (shouldSyncKeys) {
                store.applyCloudMerge(remoteSnapshot!!)
            } else {
                store.applyCloudMerge(remoteSnapshot!!.copy(providers = emptyList(), encryptedApiKeys = null))
            }
        } else {
            store.getSnapshot()
        }

        val cleanProviders = merged.providers.map { it.copy(hasKey = false, keyPreview = "") }

        val outPayload = CloudSyncSnapshot(
            version = 1,
            updatedAt = System.currentTimeMillis(),
            conversations = merged.conversations,
            projects = merged.projects,
            styles = merged.styles,
            memories = merged.memories,
            providers = cleanProviders,
            encryptedApiKeys = if (shouldSyncKeys) encryptApiKeys(mergedKeys, ghUser.uid) else remoteSnapshot?.encryptedApiKeys,
            settings = merged.settings,
            deletedConversationIds = merged.deletedConversationIds
        )

        val gistBody = buildJsonObject {
            put("description", GIST_DESCRIPTION)
            if (existingGistId == null) put("public", false)
            put("files", buildJsonObject {
                put(GIST_FILENAME, buildJsonObject {
                    put("content", json.encodeToString(outPayload))
                })
            })
        }.toString().toRequestBody(JSON_MEDIA)

        val pushReq = Request.Builder()
            .url(
                if (existingGistId == null) "https://api.github.com/gists"
                else "https://api.github.com/gists/$existingGistId"
            )
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "Vesper-Android")
            .let { if (existingGistId == null) it.post(gistBody) else it.patch(gistBody) }
            .build()

        http.newCall(pushReq).execute().use { res ->
            if (!res.isSuccessful) error("Failed to update GitHub Gist (${res.code})")
        }
        store.getSnapshot()
    }

    private fun deriveVaultKey(uid: String): ByteArray {
        val digest = MessageDigest.getInstance("SHA-256")
        return digest.digest("vesper-vault-v1:$uid".toByteArray(Charsets.UTF_8))
    }

    private fun encryptApiKeys(keys: Map<String, String>, uid: String): String? {
        val clean = keys.filterValues { it.isNotBlank() }
        if (clean.isEmpty()) return null
        return runCatching {
            val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(deriveVaultKey(uid), "AES"), GCMParameterSpec(128, iv))
            val rawJson = json.encodeToString(clean).toByteArray(Charsets.UTF_8)
            val encrypted = cipher.doFinal(rawJson)
            "${Base64.encodeToString(iv, Base64.NO_WRAP)}.${Base64.encodeToString(encrypted, Base64.NO_WRAP)}"
        }.getOrNull()
    }

    private fun decryptApiKeys(blob: String?, uid: String): Map<String, String> {
        if (blob.isNullOrBlank() || '.' !in blob) return emptyMap()
        return runCatching {
            val parts = blob.split('.', limit = 2)
            val iv = Base64.decode(parts[0], Base64.DEFAULT)
            val combined = Base64.decode(parts[1], Base64.DEFAULT)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(deriveVaultKey(uid), "AES"), GCMParameterSpec(128, iv))
            val plain = cipher.doFinal(combined).toString(Charsets.UTF_8)
            json.decodeFromString<Map<String, String>>(plain)
        }.getOrDefault(emptyMap())
    }
}
