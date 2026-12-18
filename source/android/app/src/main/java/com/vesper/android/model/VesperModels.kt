package com.vesper.android.model

import kotlinx.serialization.Serializable

@Serializable
enum class ProviderId(val wire: String, val label: String) {
    ANTHROPIC("anthropic", "Anthropic"),
    OPENAI("openai", "OpenAI"),
    GEMINI("gemini", "Google Gemini"),
    XAI("xai", "xAI (Grok)"),
    DEEPSEEK("deepseek", "DeepSeek"),
    GROQ("groq", "Groq"),
    MISTRAL("mistral", "Mistral AI"),
    PERPLEXITY("perplexity", "Perplexity"),
    OPENROUTER("openrouter", "OpenRouter"),
    TOGETHER("together", "Together AI"),
    FIREWORKS("fireworks", "Fireworks AI"),
    CEREBRAS("cerebras", "Cerebras"),
    NVIDIA("nvidia", "NVIDIA NIM"),
    OLLAMA("ollama", "Ollama (Local/LAN)"),
    CUSTOM_OPENAI("custom-openai", "Custom (OpenAI-Compatible)"),
    CUSTOM_ANTHROPIC("custom-anthropic", "Custom (Anthropic-Compatible)");

    companion object {
        fun fromWire(value: String): ProviderId =
            entries.firstOrNull { it.wire == value } ?: ANTHROPIC
    }
}

@Serializable
data class ModelInfo(
    val id: String,
    val name: String,
    val shortName: String = name,
    val family: String = "",
    val tier: String = "",
    val contextWindow: Int = 128_000,
    val supportsVision: Boolean = true,
    val supportsThinking: Boolean = false
)

@Serializable
data class ProviderConfigState(
    val id: String,
    val name: String,
    val enabled: Boolean,
    val baseUrl: String,
    val models: List<ModelInfo> = emptyList(),
    val hasKey: Boolean = false,
    val keyPreview: String = "",
    val apiFormat: String = "openai",
    val isCustom: Boolean = false
)

@Serializable
data class AttachmentItem(
    val id: String,
    val name: String,
    val mimeType: String,
    val size: Long = 0L,
    val kind: String = "image", // "image" | "video" | "text"
    val dataUrl: String? = null,
    val textContent: String? = null,
    val frames: List<String> = emptyList(),
    val durationSec: Int = 0,
    val processingStatus: String? = null
)

@Serializable
data class ArtifactItem(
    val id: String,
    val title: String,
    val type: String = "html", // "html" | "svg" | "mermaid" | "code" | "markdown"
    val language: String? = null,
    val content: String
)

@Serializable
data class WebCitation(
    val title: String,
    val url: String,
    val domain: String,
    val snippet: String = ""
)

@Serializable
data class ChatMessage(
    val id: String,
    val role: String, // "user" | "assistant"
    val content: String,
    val thinking: String? = null,
    val thinkingDurationMs: Long? = null,
    val searchQueries: List<String> = emptyList(),
    val citations: List<WebCitation> = emptyList(),
    val attachments: List<AttachmentItem> = emptyList(),
    val artifacts: List<ArtifactItem> = emptyList(),
    val model: String? = null,
    val providerId: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)

@Serializable
data class Conversation(
    val id: String,
    val title: String,
    val providerId: String = "anthropic",
    val model: String = "claude-sonnet-4-5-20250929",
    val projectId: String? = null,
    val styleId: String = "normal",
    val pinned: Boolean = false,
    val starred: Boolean = false,
    val messages: List<ChatMessage> = emptyList(),
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class Project(
    val id: String,
    val name: String,
    val description: String = "",
    val systemPrompt: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class WritingStyle(
    val id: String,
    val name: String,
    val description: String,
    val instructions: String,
    val isBuiltIn: Boolean = true
)

@Serializable
data class MemoryItem(
    val id: String,
    val content: String,
    val createdAt: Long = System.currentTimeMillis()
)

@Serializable
data class CloudUserInfo(
    val uid: String,
    val email: String? = null,
    val displayName: String? = null,
    val photoURL: String? = null,
    val providerId: String = "github.com"
)

@Serializable
data class AppSettings(
    val theme: String = "system", // "system" | "dark" | "light"
    val defaultProviderId: String = "anthropic",
    val defaultModel: String = "claude-sonnet-4-5-20250929",
    val userName: String = "Creator",
    val customInstructions: String = "",
    val language: String = "English",
    val languageMode: String = "ui_and_ai",
    val effortLevel: String = "medium",
    val cloudSyncEnabled: Boolean = true,
    val syncApiKeys: Boolean = true,
    val offlineBypassed: Boolean = false
)

@Serializable
data class PersistedStoreData(
    val settings: AppSettings = AppSettings(),
    val providers: List<ProviderConfigState> = Defaults.defaultProviders(),
    val conversations: List<Conversation> = emptyList(),
    val projects: List<Project> = emptyList(),
    val styles: List<WritingStyle> = Defaults.defaultStyles(),
    val memories: List<MemoryItem> = emptyList(),
    val deletedConversationIds: List<String> = emptyList()
)

@Serializable
data class CloudSyncSnapshot(
    val version: Int = 1,
    val updatedAt: Long = System.currentTimeMillis(),
    val conversations: List<Conversation> = emptyList(),
    val projects: List<Project> = emptyList(),
    val styles: List<WritingStyle> = emptyList(),
    val memories: List<MemoryItem> = emptyList(),
    val providers: List<ProviderConfigState> = emptyList(),
    val encryptedApiKeys: String? = null,
    val settings: AppSettings? = null,
    val deletedConversationIds: List<String> = emptyList()
)

object ModelNaming {
    fun normalize(id: String, providerWire: String, fallbackName: String? = null): ModelInfo {
        val lower = id.lowercase()
        val shortName = when {
            "opus-4-5" in lower || "opus-4.5" in lower -> "Opus 4.5"
            "opus-4-1" in lower || "opus-4.1" in lower -> "Opus 4.1"
            "opus" in lower -> "Opus"
            "sonnet-4-5" in lower || "sonnet-4.5" in lower -> "Sonnet 4.5"
            "sonnet-4" in lower -> "Sonnet 4"
            "sonnet" in lower -> "Sonnet"
            "haiku-4-5" in lower || "haiku-4.5" in lower -> "Haiku 4.5"
            "haiku" in lower -> "Haiku"
            "gpt-4.1" in lower -> "GPT-4.1"
            "gpt-4o-mini" in lower -> "GPT-4o mini"
            "gpt-4o" in lower -> "GPT-4o"
            "o4-mini" in lower -> "o4-mini"
            lower == "o3" || lower.startsWith("o3-") -> "o3"
            "gemini-2.5-pro" in lower -> "Gemini 2.5 Pro"
            "gemini-2.5-flash" in lower -> "Gemini 2.5 Flash"
            "gemini-2.0-flash" in lower -> "Gemini 2.0 Flash"
            "deepseek-reasoner" in lower -> "DeepSeek Reasoner"
            "deepseek-chat" in lower -> "DeepSeek Chat"
            else -> (fallbackName ?: id).substringAfterLast('/').take(28)
        }
        val supportsThinking = listOf("opus", "sonnet", "o3", "o4", "reasoner", "r1", "2.5-pro", "thinking")
            .any { it in lower }
        val supportsVision = providerWire in setOf("anthropic", "openai", "gemini", "openrouter")
        return ModelInfo(
            id = id,
            name = fallbackName ?: shortName,
            shortName = shortName,
            supportsVision = supportsVision,
            supportsThinking = supportsThinking
        )
    }
}

object Defaults {
    fun defaultProviders(): List<ProviderConfigState> = listOf(
        ProviderConfigState(
            id = "anthropic",
            name = "Anthropic",
            enabled = true,
            baseUrl = "https://api.anthropic.com",
            models = listOf(
                ModelNaming.normalize("claude-sonnet-4-5-20250929", "anthropic", "Sonnet 4.5"),
                ModelNaming.normalize("claude-opus-4-1-20250805", "anthropic", "Opus 4.1"),
                ModelNaming.normalize("claude-3-5-haiku-20241022", "anthropic", "Haiku 3.5")
            )
        ),
        ProviderConfigState(
            id = "openai",
            name = "OpenAI",
            enabled = true,
            baseUrl = "https://api.openai.com/v1",
            models = listOf(
                ModelNaming.normalize("gpt-4.1", "openai", "GPT-4.1"),
                ModelNaming.normalize("gpt-4o", "openai", "GPT-4o"),
                ModelNaming.normalize("o4-mini", "openai", "o4-mini")
            )
        ),
        ProviderConfigState(
            id = "gemini",
            name = "Google Gemini",
            enabled = true,
            baseUrl = "https://generativelanguage.googleapis.com",
            models = listOf(
                ModelNaming.normalize("gemini-2.5-flash", "gemini", "Gemini 2.5 Flash"),
                ModelNaming.normalize("gemini-2.5-pro", "gemini", "Gemini 2.5 Pro")
            )
        ),
        ProviderConfigState(
            id = "xai",
            name = "xAI (Grok)",
            enabled = true,
            baseUrl = "https://api.x.ai/v1",
            models = listOf(
                ModelNaming.normalize("grok-3", "xai", "Grok 3"),
                ModelNaming.normalize("grok-3-mini", "xai", "Grok 3 Mini")
            )
        ),
        ProviderConfigState(
            id = "deepseek",
            name = "DeepSeek",
            enabled = true,
            baseUrl = "https://api.deepseek.com/v1",
            models = listOf(
                ModelNaming.normalize("deepseek-chat", "deepseek", "DeepSeek Chat"),
                ModelNaming.normalize("deepseek-reasoner", "deepseek", "DeepSeek Reasoner")
            )
        ),
        ProviderConfigState(
            id = "groq",
            name = "Groq",
            enabled = true,
            baseUrl = "https://api.groq.com/openai/v1",
            models = listOf(
                ModelNaming.normalize("llama-3.3-70b-versatile", "groq", "Llama 3.3 70B"),
                ModelNaming.normalize("qwen-qwq-32b", "groq", "Qwen QwQ 32B")
            )
        ),
        ProviderConfigState(
            id = "mistral",
            name = "Mistral AI",
            enabled = true,
            baseUrl = "https://api.mistral.ai/v1",
            models = listOf(
                ModelNaming.normalize("mistral-large-latest", "mistral", "Mistral Large"),
                ModelNaming.normalize("codestral-latest", "mistral", "Codestral")
            )
        ),
        ProviderConfigState(
            id = "perplexity",
            name = "Perplexity",
            enabled = true,
            baseUrl = "https://api.perplexity.ai",
            models = listOf(
                ModelNaming.normalize("sonar-pro", "perplexity", "Sonar Pro"),
                ModelNaming.normalize("sonar", "perplexity", "Sonar"),
                ModelNaming.normalize("sonar-reasoning-pro", "perplexity", "Sonar Reasoning Pro")
            )
        ),
        ProviderConfigState(
            id = "openrouter",
            name = "OpenRouter",
            enabled = true,
            baseUrl = "https://openrouter.ai/api/v1",
            models = listOf(
                ModelNaming.normalize("anthropic/claude-sonnet-4", "openrouter", "Sonnet 4 (OR)"),
                ModelNaming.normalize("deepseek/deepseek-r1", "openrouter", "DeepSeek R1")
            )
        ),
        ProviderConfigState(
            id = "together",
            name = "Together AI",
            enabled = true,
            baseUrl = "https://api.together.xyz/v1",
            models = listOf(
                ModelNaming.normalize("meta-llama/Llama-3.3-70B-Instruct-Turbo", "together", "Llama 3.3 70B Turbo"),
                ModelNaming.normalize("deepseek-ai/DeepSeek-R1", "together", "DeepSeek R1")
            )
        ),
        ProviderConfigState(
            id = "fireworks",
            name = "Fireworks AI",
            enabled = true,
            baseUrl = "https://api.fireworks.ai/inference/v1",
            models = listOf(
                ModelNaming.normalize("accounts/fireworks/models/deepseek-r1", "fireworks", "DeepSeek R1"),
                ModelNaming.normalize("accounts/fireworks/models/llama-v3p3-70b-instruct", "fireworks", "Llama 3.3 70B")
            )
        ),
        ProviderConfigState(
            id = "cerebras",
            name = "Cerebras",
            enabled = true,
            baseUrl = "https://api.cerebras.ai/v1",
            models = listOf(
                ModelNaming.normalize("llama-3.3-70b", "cerebras", "Llama 3.3 70B"),
                ModelNaming.normalize("qwen-3-32b", "cerebras", "Qwen 3 32B")
            )
        ),
        ProviderConfigState(
            id = "nvidia",
            name = "NVIDIA NIM",
            enabled = true,
            baseUrl = "https://integrate.api.nvidia.com/v1",
            models = listOf(
                ModelNaming.normalize("nvidia/llama-3.1-nemotron-70b-instruct", "nvidia", "Nemotron 70B"),
                ModelNaming.normalize("meta/llama-3.3-70b-instruct", "nvidia", "Llama 3.3 70B"),
                ModelNaming.normalize("deepseek-ai/deepseek-r1", "nvidia", "DeepSeek R1")
            )
        ),
        ProviderConfigState(
            id = "ollama",
            name = "Ollama (Local/LAN)",
            enabled = true,
            baseUrl = "http://127.0.0.1:11434",
            models = listOf(
                ModelNaming.normalize("qwen2.5:7b", "ollama", "Qwen 2.5 7B"),
                ModelNaming.normalize("llama3.2", "ollama", "Llama 3.2")
            )
        ),
        ProviderConfigState(
            id = "custom-openai",
            name = "Custom (OpenAI-Compatible)",
            enabled = false,
            baseUrl = "http://127.0.0.1:1234/v1",
            models = listOf(
                ModelNaming.normalize("local-model", "custom-openai", "Local OpenAI Model")
            )
        ),
        ProviderConfigState(
            id = "custom-anthropic",
            name = "Custom (Anthropic-Compatible)",
            enabled = false,
            baseUrl = "https://api.anthropic.com",
            models = listOf(
                ModelNaming.normalize("claude-sonnet-4-5-20250929", "custom-anthropic", "Claude Sonnet 4.5")
            )
        )
    )

    fun defaultStyles(): List<WritingStyle> = listOf(
        WritingStyle("normal", "Normal", "Balanced, natural Claude-style voice", "", true),
        WritingStyle(
            "concise",
            "Concise",
            "Short, direct answers without filler",
            "Keep every answer tightly concise, clear, and scannable.",
            true
        ),
        WritingStyle(
            "formal",
            "Formal",
            "Structured, polished executive tone",
            "Write in a crisp, formal, professional tone suitable for documentation or executive briefs.",
            true
        ),
        WritingStyle(
            "explanatory",
            "Explanatory",
            "Patient step-by-step teaching style",
            "Explain concepts patiently from first principles with clear examples.",
            true
        )
    )
}
