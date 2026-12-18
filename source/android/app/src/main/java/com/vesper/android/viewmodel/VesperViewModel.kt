package com.vesper.android.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.vesper.android.VesperApplication
import com.vesper.android.model.AppSettings
import com.vesper.android.model.ArtifactItem
import com.vesper.android.model.AttachmentItem
import com.vesper.android.model.ChatMessage
import com.vesper.android.model.CloudUserInfo
import com.vesper.android.model.Conversation
import com.vesper.android.model.MemoryItem
import com.vesper.android.model.PersistedStoreData
import com.vesper.android.model.Project
import com.vesper.android.model.ProviderConfigState
import com.vesper.android.model.WebCitation
import com.vesper.android.network.AppUpdateInfo
import com.vesper.android.network.DeviceCodePrompt
import com.vesper.android.network.UpdateChecker
import com.vesper.android.network.GitHubSyncManager
import com.vesper.android.network.ProviderStreamingClient
import com.vesper.android.network.StreamChunk
import com.vesper.android.network.WebSearchClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

data class VesperUiState(
    val snapshot: PersistedStoreData = PersistedStoreData(),
    val activeConversationId: String? = null,
    val incognitoMode: Boolean = false,
    val incognitoConversation: Conversation? = null,
    val webSearchEnabled: Boolean = false,
    val selectedStyleId: String = "normal",
    val selectedProviderId: String = "anthropic",
    val selectedModel: String = "claude-sonnet-4-5-20250929",
    val cloudUser: CloudUserInfo? = null,
    val authResolved: Boolean = false,
    val showAuthGate: Boolean = false,
    val devicePrompt: DeviceCodePrompt? = null,
    val authBusy: Boolean = false,
    val authError: String? = null,
    val syncStatus: String = "idle", // "idle" | "syncing" | "synced" | "error"
    val isStreaming: Boolean = false,
    val streamingMessageId: String? = null,
    val streamError: String? = null,
    val activeArtifact: ArtifactItem? = null,
    val searchQuery: String = "",
    val refreshingProviderId: String? = null,
    val providerRefreshMessage: String? = null,
    val currentAppVersion: String = "0.0.0",
    val appUpdateStatus: String = "idle", // "idle" | "checking" | "uptodate" | "available" | "error"
    val appUpdateInfo: AppUpdateInfo? = null,
    val appUpdateError: String? = null
) {
    val activeConversation: Conversation?
        get() = if (incognitoMode) incognitoConversation
        else snapshot.conversations.firstOrNull { it.id == activeConversationId }
}

class VesperViewModel(app: Application) : AndroidViewModel(app) {

    private val vesperApp = app as VesperApplication
    private val store = vesperApp.store
    private val syncManager = GitHubSyncManager(vesperApp.httpClient, store)
    private val webClient = WebSearchClient(vesperApp.httpClient)
    private val streamClient = ProviderStreamingClient(vesperApp.httpClient)
    private val currentAppVersion: String = runCatching {
        val info = app.packageManager.getPackageInfo(app.packageName, 0)
        info.versionName ?: "0.0.0"
    }.getOrDefault("0.0.0")

    private val _ui = MutableStateFlow(
        VesperUiState(
            snapshot = store.getSnapshot(),
            selectedProviderId = store.getSnapshot().settings.defaultProviderId,
            selectedModel = store.getSnapshot().settings.defaultModel,
            currentAppVersion = currentAppVersion
        )
    )
    val ui: StateFlow<VesperUiState> = _ui.asStateFlow()

    private var streamJob: Job? = null
    private var authPollJob: Job? = null

    init {
        viewModelScope.launch {
            val token = store.getGitHubToken()
            if (!token.isNullOrBlank()) {
                val user = runCatching { syncManager.fetchUser(token) }.getOrNull()
                if (user != null) {
                    _ui.update { it.copy(cloudUser = user, authResolved = true, showAuthGate = false) }
                    if (_ui.value.snapshot.settings.cloudSyncEnabled) {
                        syncNow()
                    }
                    return@launch
                }
            }
            _ui.update { it.copy(authResolved = true) }
        }
        viewModelScope.launch {
            delay(2500)
            while (isActive) {
                checkForAppUpdate()
                delay(30 * 60 * 1000L)
            }
        }
    }

    fun checkForAppUpdate() {
        if (_ui.value.appUpdateStatus == "checking") return
        _ui.update { it.copy(appUpdateStatus = "checking", appUpdateError = null) }
        viewModelScope.launch {
            val result = withContext(Dispatchers.IO) {
                UpdateChecker.check(vesperApp.httpClient, currentAppVersion)
            }
            _ui.update { state ->
                when {
                    result.error != null -> state.copy(
                        appUpdateStatus = "error",
                        appUpdateError = result.error,
                        appUpdateInfo = null
                    )
                    result.hasUpdate && result.updateInfo != null -> state.copy(
                        appUpdateStatus = "available",
                        appUpdateInfo = result.updateInfo,
                        appUpdateError = null
                    )
                    else -> state.copy(
                        appUpdateStatus = "uptodate",
                        appUpdateInfo = null,
                        appUpdateError = null
                    )
                }
            }
        }
    }

    fun startGitHubDeviceSignIn(onReadyToOpenBrowser: (DeviceCodePrompt) -> Unit) {
        authPollJob?.cancel()
        _ui.update { it.copy(authBusy = true, authError = null, devicePrompt = null) }
        authPollJob = viewModelScope.launch {
            try {
                val prompt = syncManager.startDeviceFlow()
                _ui.update { it.copy(devicePrompt = prompt) }
                onReadyToOpenBrowser(prompt)
                val (_, user) = syncManager.pollForAccessToken(prompt)
                _ui.update {
                    it.copy(
                        cloudUser = user,
                        authBusy = false,
                        devicePrompt = null,
                        showAuthGate = false
                    )
                }
                syncNow()
            } catch (t: Throwable) {
                _ui.update {
                    it.copy(
                        authBusy = false,
                        authError = t.message ?: "GitHub sign-in failed."
                    )
                }
            }
        }
    }

    fun signInWithPersonalToken(token: String) {
        val clean = token.trim()
        if (clean.isEmpty()) return
        _ui.update { it.copy(authBusy = true, authError = null) }
        viewModelScope.launch {
            try {
                val user = syncManager.fetchUser(clean)
                store.setGitHubToken(clean)
                _ui.update {
                    it.copy(
                        cloudUser = user,
                        authBusy = false,
                        devicePrompt = null,
                        showAuthGate = false
                    )
                }
                syncNow()
            } catch (t: Throwable) {
                _ui.update {
                    it.copy(
                        authBusy = false,
                        authError = t.message ?: "Invalid GitHub token."
                    )
                }
            }
        }
    }

    fun continueOfflineByok() {
        authPollJob?.cancel()
        store.updateSettings { it.copy(offlineBypassed = true) }
        _ui.update {
            it.copy(
                snapshot = store.getSnapshot(),
                showAuthGate = false,
                authBusy = false,
                devicePrompt = null,
                authError = null
            )
        }
    }

    fun openAuthGate() {
        _ui.update { it.copy(showAuthGate = true, authError = null) }
    }

    fun signOutGitHub() {
        store.setGitHubToken(null)
        store.updateSettings { it.copy(offlineBypassed = false) }
        _ui.update {
            it.copy(
                snapshot = store.getSnapshot(),
                cloudUser = null,
                showAuthGate = true,
                syncStatus = "idle"
            )
        }
    }

    fun syncNow() {
        if (_ui.value.cloudUser == null) return
        _ui.update { it.copy(syncStatus = "syncing") }
        viewModelScope.launch {
            try {
                val merged = syncManager.syncWithGist()
                _ui.update { it.copy(snapshot = merged, syncStatus = "synced") }
            } catch (_: Throwable) {
                _ui.update { it.copy(syncStatus = "error") }
            }
        }
    }

    fun setTheme(theme: String) {
        store.updateSettings { it.copy(theme = theme) }
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        store.updateSettings(transform)
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun saveProviderConfig(providerId: String, apiKey: String?, baseUrl: String?, enabled: Boolean) {
        if (apiKey != null) store.setApiKey(providerId, apiKey)
        store.updateProvider(providerId) { cur ->
            cur.copy(
                enabled = enabled,
                baseUrl = baseUrl?.trim().takeUnless { it.isNullOrBlank() } ?: cur.baseUrl
            )
        }
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
        if (_ui.value.cloudUser != null && _ui.value.snapshot.settings.cloudSyncEnabled && _ui.value.snapshot.settings.syncApiKeys) {
            syncNow()
        }
    }

    fun addCustomProvider(
        name: String,
        baseUrl: String,
        apiFormat: String,
        apiKey: String?,
        defaultModelId: String?
    ) {
        val cleanName = name.trim()
        val cleanUrl = baseUrl.trim()
        if (cleanName.isEmpty() || cleanUrl.isEmpty()) return
        val id = "custom-${UUID.randomUUID().toString().take(8)}"
        val modelId = defaultModelId?.trim().takeUnless { it.isNullOrEmpty() }
            ?: if (apiFormat == "anthropic") "claude-sonnet-4-5-20250929" else "gpt-4o-mini"
        store.addCustomProvider(
            ProviderConfigState(
                id = id,
                name = cleanName,
                enabled = true,
                baseUrl = cleanUrl,
                apiFormat = apiFormat,
                isCustom = true,
                models = listOf(com.vesper.android.model.ModelNaming.normalize(modelId, id, modelId))
            ),
            apiKey
        )
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
        if (_ui.value.cloudUser != null && _ui.value.snapshot.settings.cloudSyncEnabled && _ui.value.snapshot.settings.syncApiKeys) {
            syncNow()
        }
    }

    fun deleteCustomProvider(providerId: String) {
        store.deleteCustomProvider(providerId)
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
        if (_ui.value.cloudUser != null && _ui.value.snapshot.settings.cloudSyncEnabled && _ui.value.snapshot.settings.syncApiKeys) {
            syncNow()
        }
    }

    fun refreshProviderModels(providerId: String) {
        if (_ui.value.refreshingProviderId != null) return
        val provider = _ui.value.snapshot.providers.firstOrNull { it.id == providerId } ?: return
        _ui.update { it.copy(refreshingProviderId = providerId, providerRefreshMessage = null) }
        viewModelScope.launch {
            try {
                val apiKey = store.getApiKey(providerId)
                val fetched = streamClient.fetchModels(provider, apiKey)
                store.updateProvider(providerId) { it.copy(models = fetched) }
                _ui.update {
                    it.copy(
                        snapshot = store.getSnapshot(),
                        refreshingProviderId = null,
                        providerRefreshMessage = "Updated ${provider.name}: ${fetched.size} models"
                    )
                }
                if (_ui.value.cloudUser != null && _ui.value.snapshot.settings.cloudSyncEnabled) {
                    syncNow()
                }
            } catch (t: Throwable) {
                _ui.update {
                    it.copy(
                        refreshingProviderId = null,
                        providerRefreshMessage = t.message ?: "Failed to refresh ${provider.name}"
                    )
                }
            }
        }
    }

    fun refreshAllProviders() {
        if (_ui.value.refreshingProviderId != null) return
        val targets = _ui.value.snapshot.providers.filter {
            it.enabled && (it.id == "ollama" || store.getApiKey(it.id).isNotBlank())
        }
        if (targets.isEmpty()) {
            _ui.update { it.copy(providerRefreshMessage = "Add an API key or enable Ollama first.") }
            return
        }
        _ui.update { it.copy(refreshingProviderId = "all", providerRefreshMessage = null) }
        viewModelScope.launch {
            var updatedCount = 0
            var lastError: String? = null
            targets.forEach { prov ->
                runCatching {
                    val fetched = streamClient.fetchModels(prov, store.getApiKey(prov.id))
                    store.updateProvider(prov.id) { it.copy(models = fetched) }
                    updatedCount++
                }.onFailure { lastError = it.message }
            }
            _ui.update {
                it.copy(
                    snapshot = store.getSnapshot(),
                    refreshingProviderId = null,
                    providerRefreshMessage = if (updatedCount > 0) {
                        "Refreshed $updatedCount provider(s)"
                    } else {
                        lastError ?: "Could not refresh providers"
                    }
                )
            }
            if (updatedCount > 0 && _ui.value.cloudUser != null && _ui.value.snapshot.settings.cloudSyncEnabled) {
                syncNow()
            }
        }
    }

    fun selectModel(providerId: String, modelId: String) {
        store.updateSettings { it.copy(defaultProviderId = providerId, defaultModel = modelId) }
        val active = _ui.value.activeConversation
        if (active != null && !_ui.value.incognitoMode) {
            store.upsertConversation(
                active.copy(providerId = providerId, model = modelId, updatedAt = System.currentTimeMillis())
            )
        }
        _ui.update {
            it.copy(
                snapshot = store.getSnapshot(),
                selectedProviderId = providerId,
                selectedModel = modelId
            )
        }
    }

    fun newChat(incognito: Boolean = false) {
        streamJob?.cancel()
        _ui.update {
            it.copy(
                activeConversationId = null,
                incognitoMode = incognito,
                incognitoConversation = null,
                isStreaming = false,
                streamingMessageId = null,
                streamError = null
            )
        }
    }

    fun openConversation(id: String) {
        val conv = _ui.value.snapshot.conversations.firstOrNull { it.id == id } ?: return
        _ui.update {
            it.copy(
                activeConversationId = id,
                incognitoMode = false,
                selectedProviderId = conv.providerId,
                selectedModel = conv.model,
                selectedStyleId = conv.styleId,
                streamError = null
            )
        }
    }

    fun deleteConversation(id: String) {
        store.deleteConversation(id)
        _ui.update {
            it.copy(
                snapshot = store.getSnapshot(),
                activeConversationId = if (it.activeConversationId == id) null else it.activeConversationId
            )
        }
    }

    fun toggleStarConversation(id: String) {
        val conv = _ui.value.snapshot.conversations.firstOrNull { it.id == id } ?: return
        store.upsertConversation(conv.copy(starred = !conv.starred))
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun setSearchQuery(q: String) {
        _ui.update { it.copy(searchQuery = q) }
    }

    fun toggleWebSearch() {
        _ui.update { it.copy(webSearchEnabled = !it.webSearchEnabled) }
    }

    fun setStyleId(styleId: String) {
        _ui.update { it.copy(selectedStyleId = styleId) }
    }

    fun openArtifact(artifact: ArtifactItem?) {
        _ui.update { it.copy(activeArtifact = artifact) }
    }

    fun createProject(name: String, description: String, systemPrompt: String) {
        if (name.isBlank()) return
        store.upsertProject(
            Project(
                id = UUID.randomUUID().toString(),
                name = name.trim(),
                description = description.trim(),
                systemPrompt = systemPrompt.trim()
            )
        )
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun deleteProject(id: String) {
        store.deleteProject(id)
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun addMemory(content: String) {
        if (content.isBlank()) return
        store.upsertMemory(MemoryItem(id = UUID.randomUUID().toString(), content = content.trim()))
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun deleteMemory(id: String) {
        store.deleteMemory(id)
        _ui.update { it.copy(snapshot = store.getSnapshot()) }
    }

    fun clearAllLocalData() {
        store.clearAllLocalData()
        _ui.update {
            VesperUiState(
                snapshot = store.getSnapshot(),
                authResolved = true,
                showAuthGate = true
            )
        }
    }

    fun stopStreaming() {
        streamJob?.cancel()
        _ui.update { it.copy(isStreaming = false, streamingMessageId = null) }
    }

    fun sendPrompt(
        text: String,
        attachments: List<AttachmentItem> = emptyList(),
        forceNewChat: Boolean = false,
        overrideWebSearch: Boolean? = null
    ) {
        val trimmed = text.trim()
        if (trimmed.isEmpty() && attachments.isEmpty()) return
        if (_ui.value.isStreaming) return

        val state = _ui.value
        val useWeb = overrideWebSearch ?: state.webSearchEnabled
        val existing = if (forceNewChat) null else state.activeConversation

        val userMsg = ChatMessage(
            id = UUID.randomUUID().toString(),
            role = "user",
            content = trimmed,
            attachments = attachments
        )

        val assistantId = UUID.randomUUID().toString()
        val assistantMsg = ChatMessage(
            id = assistantId,
            role = "assistant",
            content = "",
            model = state.selectedModel,
            providerId = state.selectedProviderId
        )

        val baseConv = existing ?: Conversation(
            id = UUID.randomUUID().toString(),
            title = trimmed.ifBlank { "New conversation" }.take(52),
            providerId = state.selectedProviderId,
            model = state.selectedModel,
            styleId = state.selectedStyleId
        )

        val updatedConv = baseConv.copy(
            messages = baseConv.messages + userMsg + assistantMsg,
            updatedAt = System.currentTimeMillis()
        )

        if (state.incognitoMode && !forceNewChat) {
            _ui.update {
                it.copy(
                    incognitoConversation = updatedConv,
                    isStreaming = true,
                    streamingMessageId = assistantId,
                    streamError = null
                )
            }
        } else {
            store.upsertConversation(updatedConv)
            _ui.update {
                it.copy(
                    snapshot = store.getSnapshot(),
                    activeConversationId = updatedConv.id,
                    incognitoMode = false,
                    isStreaming = true,
                    streamingMessageId = assistantId,
                    streamError = null
                )
            }
        }

        launchStream(updatedConv, assistantId, useWeb)
    }

    fun regenerateLast(assistantMessageId: String) {
        val conv = _ui.value.activeConversation ?: return
        val idx = conv.messages.indexOfFirst { it.id == assistantMessageId }
        if (idx <= 0 || _ui.value.isStreaming) return
        val prefix = conv.messages.take(idx)
        val freshAssistantId = UUID.randomUUID().toString()
        val freshAssistant = ChatMessage(
            id = freshAssistantId,
            role = "assistant",
            content = "",
            model = _ui.value.selectedModel,
            providerId = _ui.value.selectedProviderId
        )
        val nextConv = conv.copy(
            messages = prefix + freshAssistant,
            updatedAt = System.currentTimeMillis()
        )
        if (_ui.value.incognitoMode) {
            _ui.update {
                it.copy(
                    incognitoConversation = nextConv,
                    isStreaming = true,
                    streamingMessageId = freshAssistantId,
                    streamError = null
                )
            }
        } else {
            store.upsertConversation(nextConv)
            _ui.update {
                it.copy(
                    snapshot = store.getSnapshot(),
                    isStreaming = true,
                    streamingMessageId = freshAssistantId,
                    streamError = null
                )
            }
        }
        launchStream(nextConv, freshAssistantId, _ui.value.webSearchEnabled)
    }

    private fun launchStream(conv: Conversation, assistantId: String, useWeb: Boolean) {
        streamJob?.cancel()
        streamJob = viewModelScope.launch {
            val startMs = System.currentTimeMillis()
            var thinkingStartMs: Long? = null
            var thinkingEndMs: Long? = null

            try {
                val state = _ui.value
                val provider = state.snapshot.providers.firstOrNull { it.id == state.selectedProviderId }
                    ?: state.snapshot.providers.first()
                val apiKey = store.getApiKey(provider.id)
                val historyWithoutPlaceholder = conv.messages.filterNot { it.id == assistantId }
                val latestPrompt = historyWithoutPlaceholder.lastOrNull { it.role == "user" }?.content.orEmpty()

                var citations: List<WebCitation> = emptyList()
                val queries = mutableListOf<String>()
                if (useWeb && latestPrompt.isNotBlank()) {
                    queries += latestPrompt.take(120)
                    citations = webClient.search(latestPrompt, maxResults = 5)
                    updateAssistantMessage(conv.id, assistantId) { msg ->
                        msg.copy(searchQueries = queries, citations = citations)
                    }
                }

                val sysPrompt = buildSystemPrompt(conv, citations)
                val textBuf = StringBuilder()
                val thinkBuf = StringBuilder()

                streamClient.streamChat(
                    provider = provider,
                    apiKey = apiKey,
                    modelId = state.selectedModel,
                    systemPrompt = sysPrompt,
                    history = historyWithoutPlaceholder
                ).collect { chunk ->
                    when (chunk) {
                        is StreamChunk.ThinkingDelta -> {
                            if (thinkingStartMs == null) thinkingStartMs = System.currentTimeMillis()
                            thinkBuf.append(chunk.text)
                            updateAssistantMessage(conv.id, assistantId) { msg ->
                                msg.copy(thinking = thinkBuf.toString())
                            }
                        }
                        is StreamChunk.TextDelta -> {
                            if (thinkingStartMs != null && thinkingEndMs == null) {
                                thinkingEndMs = System.currentTimeMillis()
                            }
                            textBuf.append(chunk.text)
                            val dur = thinkingStartMs?.let { (thinkingEndMs ?: System.currentTimeMillis()) - it }
                            updateAssistantMessage(conv.id, assistantId) { msg ->
                                msg.copy(
                                    content = textBuf.toString(),
                                    thinkingDurationMs = dur
                                )
                            }
                        }
                    }
                }

                val (cleanedText, extractedArtifacts) = ProviderStreamingClient.extractArtifacts(textBuf.toString())
                val finalDur = thinkingStartMs?.let { (thinkingEndMs ?: System.currentTimeMillis()) - it }
                updateAssistantMessage(conv.id, assistantId) { msg ->
                    msg.copy(
                        content = cleanedText,
                        artifacts = extractedArtifacts,
                        thinkingDurationMs = finalDur
                    )
                }
                if (extractedArtifacts.isNotEmpty()) {
                    _ui.update { it.copy(activeArtifact = extractedArtifacts.last()) }
                }
                _ui.update { it.copy(isStreaming = false, streamingMessageId = null) }

                if (_ui.value.cloudUser != null && _ui.value.snapshot.settings.cloudSyncEnabled && !_ui.value.incognitoMode) {
                    syncNow()
                }
            } catch (t: Throwable) {
                val msg = t.message ?: "Streaming request failed."
                updateAssistantMessage(conv.id, assistantId) { cur ->
                    if (cur.content.isBlank()) cur.copy(content = "Error: $msg") else cur
                }
                _ui.update {
                    it.copy(
                        isStreaming = false,
                        streamingMessageId = null,
                        streamError = msg
                    )
                }
            }
        }
    }

    private fun updateAssistantMessage(
        convId: String,
        assistantId: String,
        transform: (ChatMessage) -> ChatMessage
    ) {
        val state = _ui.value
        val target = if (state.incognitoMode) state.incognitoConversation
        else store.getSnapshot().conversations.firstOrNull { it.id == convId }
        if (target == null) return

        val nextConv = target.copy(
            messages = target.messages.map { if (it.id == assistantId) transform(it) else it },
            updatedAt = System.currentTimeMillis()
        )
        if (state.incognitoMode) {
            _ui.update { it.copy(incognitoConversation = nextConv) }
        } else {
            store.upsertConversation(nextConv)
            _ui.update { it.copy(snapshot = store.getSnapshot()) }
        }
    }

    private fun buildSystemPrompt(conv: Conversation, citations: List<WebCitation>): String {
        val settings = _ui.value.snapshot.settings
        val style = _ui.value.snapshot.styles.firstOrNull { it.id == conv.styleId }
        val project = conv.projectId?.let { pid -> _ui.value.snapshot.projects.firstOrNull { it.id == pid } }
        val memories = _ui.value.snapshot.memories

        return buildString {
            appendLine("Respond naturally, clearly, and proportionally to the user's message.")
            appendLine("For simple greetings or short questions, respond briefly and warmly without listing capabilities.")
            appendLine("When generating standalone interactive HTML, SVG, diagrams, or full documents, wrap them in <artifact title=\"Title\" type=\"html\">...</artifact>.")
            if (!style?.instructions.isNullOrBlank()) {
                appendLine("\nWriting style: ${style?.instructions}")
            }
            if (!project?.systemPrompt.isNullOrBlank()) {
                appendLine("\nProject context (${project?.name}): ${project?.systemPrompt}")
            }
            if (settings.customInstructions.isNotBlank()) {
                appendLine("\nUser instructions: ${settings.customInstructions}")
            }
            if (settings.language.isNotBlank() && settings.language != "English") {
                appendLine("\nRespond in ${settings.language}.")
            }
            if (memories.isNotEmpty()) {
                appendLine("\nUser memories:")
                memories.take(12).forEach { appendLine("- ${it.content}") }
            }
            if (citations.isNotEmpty()) {
                appendLine("\nLive web search results (cite naturally by domain/source name):")
                citations.forEachIndexed { idx, c ->
                    appendLine("[${idx + 1}] ${c.title} (${c.domain}) - ${c.url}\n${c.snippet}")
                }
            }
        }.trim()
    }
}
