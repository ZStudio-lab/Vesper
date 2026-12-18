package com.vesper.android.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.vesper.android.model.AppSettings
import com.vesper.android.model.CloudSyncSnapshot
import com.vesper.android.model.Conversation
import com.vesper.android.model.Defaults
import com.vesper.android.model.MemoryItem
import com.vesper.android.model.PersistedStoreData
import com.vesper.android.model.Project
import com.vesper.android.model.ProviderConfigState
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File

class VesperStore(private val context: Context) {

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = false
    }

    private val dataFile = File(context.filesDir, "vesper-data.json")
    private val secretPrefs: SharedPreferences = createEncryptedPrefs(context)

    @Volatile
    private var data: PersistedStoreData = loadData()

    private fun createEncryptedPrefs(ctx: Context): SharedPreferences {
        return try {
            val masterKey = MasterKey.Builder(ctx)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                ctx,
                "vesper_secrets_vault",
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (_: Throwable) {
            ctx.getSharedPreferences("vesper_secrets_fallback", Context.MODE_PRIVATE)
        }
    }

    @Synchronized
    private fun loadData(): PersistedStoreData {
        if (!dataFile.exists()) return PersistedStoreData()
        return try {
            val raw = dataFile.readText(Charsets.UTF_8)
            val parsed = json.decodeFromString<PersistedStoreData>(raw)
            val mergedProviders = Defaults.defaultProviders().map { def ->
                val saved = parsed.providers.firstOrNull { it.id == def.id }
                if (saved == null) def
                else def.copy(
                    enabled = saved.enabled,
                    baseUrl = saved.baseUrl.ifBlank { def.baseUrl },
                    models = saved.models.ifEmpty { def.models }
                )
            }
            val extraCustom = parsed.providers
                .filter { p -> Defaults.defaultProviders().none { it.id == p.id } }
                .map { it.copy(isCustom = true) }
            parsed.copy(
                providers = mergedProviders + extraCustom,
                styles = parsed.styles.ifEmpty { Defaults.defaultStyles() }
            )
        } catch (_: Throwable) {
            PersistedStoreData()
        }
    }

    @Synchronized
    private fun persist() {
        val tmp = File(context.filesDir, "vesper-data.json.tmp")
        tmp.writeText(json.encodeToString(data), Charsets.UTF_8)
        tmp.renameTo(dataFile)
    }

    fun getSnapshot(): PersistedStoreData = data.copy(
        providers = data.providers.map { p ->
            val key = getApiKey(p.id)
            p.copy(hasKey = key.isNotBlank(), keyPreview = maskKey(key))
        }
    )

    fun getApiKey(providerId: String): String =
        secretPrefs.getString("key_$providerId", "")?.trim().orEmpty()

    fun setApiKey(providerId: String, apiKey: String) {
        val clean = apiKey.trim()
        secretPrefs.edit().apply {
            if (clean.isEmpty()) remove("key_$providerId")
            else putString("key_$providerId", clean)
        }.apply()
    }

    fun getAllApiKeys(): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        data.providers.forEach { p ->
            val k = getApiKey(p.id)
            if (k.isNotBlank()) out[p.id] = k
        }
        return out
    }

    fun mergeApiKeys(incoming: Map<String, String>) {
        if (incoming.isEmpty()) return
        val editor = secretPrefs.edit()
        var changed = false
        incoming.forEach { (pid, keyVal) ->
            val clean = keyVal.trim()
            if (clean.isNotEmpty() && getApiKey(pid) != clean) {
                editor.putString("key_$pid", clean)
                changed = true
            }
        }
        if (changed) editor.apply()
    }

    fun getGitHubToken(): String? =
        secretPrefs.getString("github_token", null)?.trim()?.takeIf { it.isNotEmpty() }

    fun setGitHubToken(token: String?) {
        secretPrefs.edit().apply {
            if (token.isNullOrBlank()) remove("github_token")
            else putString("github_token", token.trim())
        }.apply()
    }

    @Synchronized
    fun updateSettings(transform: (AppSettings) -> AppSettings): AppSettings {
        val next = transform(data.settings)
        data = data.copy(settings = next)
        persist()
        return next
    }

    @Synchronized
    fun updateProvider(providerId: String, transform: (ProviderConfigState) -> ProviderConfigState) {
        val next = data.providers.map { if (it.id == providerId) transform(it) else it }
        data = data.copy(providers = next)
        persist()
    }

    @Synchronized
    fun addCustomProvider(provider: ProviderConfigState, apiKey: String?) {
        data = data.copy(providers = data.providers + provider.copy(isCustom = true))
        if (!apiKey.isNullOrBlank()) setApiKey(provider.id, apiKey)
        persist()
    }

    @Synchronized
    fun deleteCustomProvider(providerId: String) {
        data = data.copy(providers = data.providers.filterNot { it.id == providerId })
        setApiKey(providerId, "")
        persist()
    }

    @Synchronized
    fun upsertConversation(conv: Conversation) {
        val next = listOf(conv) + data.conversations.filterNot { it.id == conv.id }
        data = data.copy(
            conversations = next.sortedByDescending { it.updatedAt },
            deletedConversationIds = data.deletedConversationIds.filterNot { it == conv.id }
        )
        persist()
    }

    @Synchronized
    fun deleteConversation(id: String) {
        data = data.copy(
            conversations = data.conversations.filterNot { it.id == id },
            deletedConversationIds = (data.deletedConversationIds + id).distinct().takeLast(500)
        )
        persist()
    }

    @Synchronized
    fun upsertProject(project: Project) {
        val next = listOf(project) + data.projects.filterNot { it.id == project.id }
        data = data.copy(projects = next.sortedByDescending { it.updatedAt })
        persist()
    }

    @Synchronized
    fun deleteProject(id: String) {
        data = data.copy(projects = data.projects.filterNot { it.id == id })
        persist()
    }

    @Synchronized
    fun upsertMemory(memory: MemoryItem) {
        val next = listOf(memory) + data.memories.filterNot { it.id == memory.id }
        data = data.copy(memories = next)
        persist()
    }

    @Synchronized
    fun deleteMemory(id: String) {
        data = data.copy(memories = data.memories.filterNot { it.id == id })
        persist()
    }

    @Synchronized
    fun applyCloudMerge(remote: CloudSyncSnapshot): PersistedStoreData {
        val deleted = (data.deletedConversationIds + remote.deletedConversationIds).toSet()
        val convMap = LinkedHashMap<String, Conversation>()
        (data.conversations + remote.conversations).forEach { c ->
            if (c.id in deleted) return@forEach
            val existing = convMap[c.id]
            if (existing == null || c.updatedAt >= existing.updatedAt) {
                convMap[c.id] = c
            }
        }
        val projMap = LinkedHashMap<String, Project>()
        (data.projects + remote.projects).forEach { p ->
            val existing = projMap[p.id]
            if (existing == null || p.updatedAt >= existing.updatedAt) {
                projMap[p.id] = p
            }
        }
        val memMap = LinkedHashMap<String, MemoryItem>()
        (data.memories + remote.memories).forEach { memMap[it.id] = it }

        val mergedProviders = if (remote.providers.isEmpty()) {
            data.providers
        } else {
            val updated = data.providers.map { lp ->
                val rp = remote.providers.firstOrNull { it.id == lp.id }
                if (rp == null) lp
                else lp.copy(
                    enabled = lp.enabled,
                    baseUrl = lp.baseUrl.ifBlank { rp.baseUrl },
                    models = if (rp.models.size > lp.models.size) rp.models else lp.models
                )
            }
            val remoteExtras = remote.providers.filter { rp ->
                (rp.isCustom || rp.id.startsWith("custom-")) && updated.none { it.id == rp.id }
            }.map { it.copy(isCustom = true) }
            updated + remoteExtras
        }

        data = data.copy(
            conversations = convMap.values.sortedByDescending { it.updatedAt },
            projects = projMap.values.sortedByDescending { it.updatedAt },
            memories = memMap.values.toList(),
            providers = mergedProviders,
            deletedConversationIds = deleted.toList().takeLast(500)
        )
        persist()
        return getSnapshot()
    }

    @Synchronized
    fun clearAllLocalData() {
        secretPrefs.edit().clear().apply()
        data = PersistedStoreData()
        if (dataFile.exists()) dataFile.delete()
    }

    private fun maskKey(key: String): String {
        if (key.isBlank()) return ""
        if (key.length <= 10) return "••••••••"
        return "${key.take(6)}••••${key.takeLast(4)}"
    }
}
