package com.vesper.android.network

import com.vesper.android.model.ArtifactItem
import com.vesper.android.model.ChatMessage
import com.vesper.android.model.ModelInfo
import com.vesper.android.model.ModelNaming
import com.vesper.android.model.ProviderConfigState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.UUID

sealed class StreamChunk {
    data class ThinkingDelta(val text: String) : StreamChunk()
    data class TextDelta(val text: String) : StreamChunk()
}

class ProviderStreamingClient(private val http: OkHttpClient) {

    private val json = Json { ignoreUnknownKeys = true }
    private val mediaJson = "application/json; charset=utf-8".toMediaType()

    suspend fun fetchModels(provider: ProviderConfigState, apiKey: String): List<ModelInfo> =
        withContext(Dispatchers.IO) {
            val base = provider.baseUrl.trim().trimEnd('/')
            if (provider.apiFormat == "anthropic" || provider.id == "anthropic" || provider.id == "custom-anthropic") {
                if (apiKey.isBlank()) error("Missing ${provider.name} API key.")
                val endpoint = if (base.endsWith("/v1")) "$base/models" else "$base/v1/models"
                val req = Request.Builder()
                    .url(endpoint)
                    .header("x-api-key", apiKey)
                    .header("anthropic-version", "2023-06-01")
                    .get()
                    .build()
                return@withContext http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("${provider.name} models failed (${res.code})")
                    val obj = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
                    val list = (obj["data"] as? JsonArray).orEmpty().mapNotNull { item ->
                        val m = item.jsonObject
                        val id = m["id"]?.jsonPrimitive?.content?.trim().orEmpty()
                        if (id.isBlank()) null
                        else ModelNaming.normalize(id, provider.id, (m["display_name"] as? JsonPrimitive)?.content)
                    }
                    list.ifEmpty { provider.models }
                }
            }
            when (provider.id) {
                "ollama" -> {
                    val root = base.removeSuffix("/v1").trimEnd('/')
                    val req = Request.Builder().url("$root/api/tags").get().build()
                    http.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) error("Ollama unreachable (${res.code})")
                        val obj = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
                        val models = (obj["models"] as? JsonArray).orEmpty().mapNotNull { item ->
                            val name = item.jsonObject["name"]?.jsonPrimitive?.content?.trim()
                            if (name.isNullOrBlank()) null
                            else ModelNaming.normalize(name, "ollama", name)
                        }
                        models.ifEmpty { provider.models }
                    }
                }

                "gemini" -> {
                    if (apiKey.isBlank()) error("Missing Gemini API key.")
                    val vBase = if (base.endsWith("/v1beta") || base.endsWith("/v1")) base else "$base/v1beta"
                    val req = Request.Builder().url("$vBase/models?key=$apiKey").get().build()
                    http.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) error("Gemini models failed (${res.code})")
                        val obj = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
                        val list = (obj["models"] as? JsonArray).orEmpty().mapNotNull { item ->
                            val m = item.jsonObject
                            val methods = (m["supportedGenerationMethods"] as? JsonArray)
                                ?.mapNotNull { it.jsonPrimitive.content }
                                .orEmpty()
                            if (methods.isNotEmpty() && "generateContent" !in methods) return@mapNotNull null
                            val rawName = m["name"]?.jsonPrimitive?.content.orEmpty().removePrefix("models/")
                            if (rawName.isBlank()) return@mapNotNull null
                            val display = (m["displayName"] as? JsonPrimitive)?.content
                            ModelNaming.normalize(rawName, "gemini", display)
                        }
                        list.ifEmpty { provider.models }
                    }
                }

                "anthropic", "custom-anthropic" -> {
                    if (apiKey.isBlank()) error("Missing ${provider.name} API key.")
                    val endpoint = if (base.endsWith("/v1")) "$base/models" else "$base/v1/models"
                    val req = Request.Builder()
                        .url(endpoint)
                        .header("x-api-key", apiKey)
                        .header("anthropic-version", "2023-06-01")
                        .get()
                        .build()
                    http.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) error("${provider.name} models failed (${res.code})")
                        val obj = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
                        val list = (obj["data"] as? JsonArray).orEmpty().mapNotNull { item ->
                            val m = item.jsonObject
                            val id = m["id"]?.jsonPrimitive?.content?.trim().orEmpty()
                            if (id.isBlank()) null
                            else ModelNaming.normalize(id, provider.id, (m["display_name"] as? JsonPrimitive)?.content)
                        }
                        list.ifEmpty { provider.models }
                    }
                }

                "perplexity" -> provider.models

                else -> {
                    if (apiKey.isBlank()) error("Missing ${provider.name} API key.")
                    val endpoint = if (base.endsWith("/v1") || base.endsWith("/api/v1") || base.endsWith("/inference/v1") || base.endsWith("/openai/v1")) {
                        "$base/models"
                    } else {
                        "$base/v1/models"
                    }
                    val req = Request.Builder()
                        .url(endpoint)
                        .header("Authorization", "Bearer $apiKey")
                        .get()
                        .build()
                    http.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) error("${provider.name} models failed (${res.code})")
                        val obj = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject
                        val list = (obj["data"] as? JsonArray).orEmpty().take(120).mapNotNull { item ->
                            val m = item.jsonObject
                            val id = m["id"]?.jsonPrimitive?.content?.trim().orEmpty()
                            if (id.isBlank()) null
                            else ModelNaming.normalize(id, provider.id, (m["name"] as? JsonPrimitive)?.content)
                        }
                        list.ifEmpty { provider.models }
                    }
                }
            }
        }

    fun streamChat(
        provider: ProviderConfigState,
        apiKey: String,
        modelId: String,
        systemPrompt: String,
        history: List<ChatMessage>
    ): Flow<StreamChunk> = flow {
        when {
            provider.apiFormat == "anthropic" || provider.id == "anthropic" || provider.id == "custom-anthropic" ->
                streamAnthropic(provider, apiKey, modelId, systemPrompt, history) { emit(it) }
            provider.id == "gemini" ->
                streamGemini(provider, apiKey, modelId, systemPrompt, history) { emit(it) }
            else ->
                streamOpenAiCompatible(provider, apiKey, modelId, systemPrompt, history) { emit(it) }
        }
    }.flowOn(Dispatchers.IO)

    private suspend fun streamAnthropic(
        provider: ProviderConfigState,
        apiKey: String,
        modelId: String,
        systemPrompt: String,
        history: List<ChatMessage>,
        onChunk: suspend (StreamChunk) -> Unit
    ) {
        if (apiKey.isBlank()) error("Missing Anthropic API key. Add it in Settings -> Providers.")
        val base = provider.baseUrl.trimEnd('/')
        val bodyObj = buildJsonObject {
            put("model", modelId)
            put("max_tokens", 8192)
            put("stream", true)
            if (systemPrompt.isNotBlank()) put("system", systemPrompt)
            put("messages", buildJsonArray {
                history.forEach { msg ->
                    add(buildJsonObject {
                        put("role", if (msg.role == "assistant") "assistant" else "user")
                        val imageAtts = msg.attachments.filter { it.kind == "image" && !it.dataUrl.isNullOrBlank() }
                        val videoAtts = msg.attachments.filter { it.kind == "video" }
                        val textAtts = msg.attachments.filter { it.kind == "text" && !it.textContent.isNullOrBlank() }
                        val fullText = buildString {
                            append(msg.content)
                            videoAtts.forEach { vid ->
                                val dur = if (vid.durationSec > 0) " (${vid.durationSec}s)" else ""
                                append("\n\n[Attached video: ${vid.name}$dur — ${vid.frames.size} sampled frames]")
                            }
                            textAtts.forEach { att ->
                                append("\n\n[Attached file: ${att.name}]\n${att.textContent}")
                            }
                        }
                        val allImageDataUrls = buildList {
                            imageAtts.forEach { add(it.mimeType.ifBlank { "image/png" } to it.dataUrl.orEmpty()) }
                            videoAtts.forEach { vid -> vid.frames.forEach { frame -> add("image/jpeg" to frame) } }
                        }
                        if (allImageDataUrls.isEmpty()) {
                            put("content", fullText.ifBlank { " " })
                        } else {
                            put("content", buildJsonArray {
                                allImageDataUrls.forEach { (mimeType, dataUrl) ->
                                    val b64 = dataUrl.substringAfter("base64,", "")
                                    if (b64.isNotBlank()) {
                                        add(buildJsonObject {
                                            put("type", "image")
                                            put("source", buildJsonObject {
                                                put("type", "base64")
                                                put("media_type", mimeType)
                                                put("data", b64)
                                            })
                                        })
                                    }
                                }
                                add(buildJsonObject {
                                    put("type", "text")
                                    put("text", fullText.ifBlank { "Analyze the attached media." })
                                })
                            })
                        }
                    })
                }
            })
        }

        val req = Request.Builder()
            .url("$base/v1/messages")
            .header("x-api-key", apiKey)
            .header("anthropic-version", "2023-06-01")
            .header("Content-Type", "application/json")
            .post(bodyObj.toString().toRequestBody(mediaJson))
            .build()

        executeSse(req) { data ->
            val obj = json.parseToJsonElement(data).jsonObject
            val type = obj["type"]?.jsonPrimitive?.content
            if (type == "content_block_delta") {
                val delta = obj["delta"]?.jsonObject ?: return@executeSse
                when (delta["type"]?.jsonPrimitive?.content) {
                    "thinking_delta" -> {
                        val t = delta["thinking"]?.jsonPrimitive?.content
                        if (!t.isNullOrEmpty()) onChunk(StreamChunk.ThinkingDelta(t))
                    }
                    "text_delta" -> {
                        val t = delta["text"]?.jsonPrimitive?.content
                        if (!t.isNullOrEmpty()) onChunk(StreamChunk.TextDelta(t))
                    }
                }
            } else if (type == "error") {
                val msg = obj["error"]?.jsonObject?.get("message")?.jsonPrimitive?.content
                error(msg ?: "Anthropic stream error")
            }
        }
    }

    private suspend fun streamGemini(
        provider: ProviderConfigState,
        apiKey: String,
        modelId: String,
        systemPrompt: String,
        history: List<ChatMessage>,
        onChunk: suspend (StreamChunk) -> Unit
    ) {
        if (apiKey.isBlank()) error("Missing Gemini API key. Add it in Settings -> Providers.")
        val base = provider.baseUrl.trimEnd('/')
        val bodyObj = buildJsonObject {
            if (systemPrompt.isNotBlank()) {
                put("systemInstruction", buildJsonObject {
                    put("parts", buildJsonArray {
                        add(buildJsonObject { put("text", systemPrompt) })
                    })
                })
            }
            put("contents", buildJsonArray {
                history.forEach { msg ->
                    add(buildJsonObject {
                        put("role", if (msg.role == "assistant") "model" else "user")
                        put("parts", buildJsonArray {
                            val videoAtts = msg.attachments.filter { it.kind == "video" }
                            val textAtts = msg.attachments.filter { it.kind == "text" && !it.textContent.isNullOrBlank() }
                            val fullText = buildString {
                                append(msg.content)
                                videoAtts.forEach { vid ->
                                    val dur = if (vid.durationSec > 0) " (${vid.durationSec}s)" else ""
                                    append("\n\n[Attached video: ${vid.name}$dur]")
                                }
                                textAtts.forEach { att ->
                                    append("\n\n[Attached file: ${att.name}]\n${att.textContent}")
                                }
                            }
                            msg.attachments.filter { it.kind == "image" && !it.dataUrl.isNullOrBlank() }.forEach { img ->
                                val b64 = img.dataUrl.orEmpty().substringAfter("base64,", "")
                                if (b64.isNotBlank()) {
                                    add(buildJsonObject {
                                        put("inlineData", buildJsonObject {
                                            put("mimeType", img.mimeType.ifBlank { "image/png" })
                                            put("data", b64)
                                        })
                                    })
                                }
                            }
                            videoAtts.forEach { vid ->
                                val dataUrl = vid.dataUrl.orEmpty()
                                val isNativeVideo = dataUrl.startsWith("data:video/")
                                val b64 = if (isNativeVideo) dataUrl.substringAfter("base64,", "") else ""
                                if (b64.isNotBlank()) {
                                    add(buildJsonObject {
                                        put("inlineData", buildJsonObject {
                                            put("mimeType", vid.mimeType.ifBlank { "video/mp4" })
                                            put("data", b64)
                                        })
                                    })
                                } else {
                                    vid.frames.forEach { frame ->
                                        val fb64 = frame.substringAfter("base64,", "")
                                        if (fb64.isNotBlank()) {
                                            add(buildJsonObject {
                                                put("inlineData", buildJsonObject {
                                                    put("mimeType", "image/jpeg")
                                                    put("data", fb64)
                                                })
                                            })
                                        }
                                    }
                                }
                            }
                            add(buildJsonObject { put("text", fullText.ifBlank { " " }) })
                        })
                    })
                }
            })
        }

        val cleanModel = modelId.removePrefix("models/")
        val url = "$base/v1beta/models/$cleanModel:streamGenerateContent?alt=sse&key=$apiKey"
        val req = Request.Builder()
            .url(url)
            .header("Content-Type", "application/json")
            .post(bodyObj.toString().toRequestBody(mediaJson))
            .build()

        executeSse(req) { data ->
            val obj = json.parseToJsonElement(data).jsonObject
            val candidates = obj["candidates"] as? JsonArray ?: return@executeSse
            val parts = candidates.firstOrNull()?.jsonObject
                ?.get("content")?.jsonObject
                ?.get("parts") as? JsonArray ?: return@executeSse
            parts.forEach { part ->
                val pObj = part.jsonObject
                val isThought = pObj["thought"]?.jsonPrimitive?.content == "true"
                val text = pObj["text"]?.jsonPrimitive?.content.orEmpty()
                if (text.isNotEmpty()) {
                    if (isThought) onChunk(StreamChunk.ThinkingDelta(text))
                    else onChunk(StreamChunk.TextDelta(text))
                }
            }
        }
    }

    private suspend fun streamOpenAiCompatible(
        provider: ProviderConfigState,
        apiKey: String,
        modelId: String,
        systemPrompt: String,
        history: List<ChatMessage>,
        onChunk: suspend (StreamChunk) -> Unit
    ) {
        if (provider.id != "ollama" && apiKey.isBlank()) {
            error("Missing ${provider.name} API key. Add it in Settings -> Providers.")
        }
        val base = provider.baseUrl.trimEnd('/')
        val endpoint = when {
            provider.id == "ollama" && !base.endsWith("/v1") -> "$base/v1/chat/completions"
            base.endsWith("/chat/completions") -> base
            base.endsWith("/v1") || base.endsWith("/openai/v1") || base.endsWith("/inference/v1") || provider.id == "perplexity" ->
                "$base/chat/completions"
            else -> "$base/v1/chat/completions"
        }

        val bodyObj = buildJsonObject {
            put("model", modelId)
            put("stream", true)
            put("messages", buildJsonArray {
                if (systemPrompt.isNotBlank()) {
                    add(buildJsonObject {
                        put("role", "system")
                        put("content", systemPrompt)
                    })
                }
                history.forEach { msg ->
                    add(buildJsonObject {
                        put("role", if (msg.role == "assistant") "assistant" else "user")
                        val imageAtts = msg.attachments.filter { it.kind == "image" && !it.dataUrl.isNullOrBlank() }
                        val videoAtts = msg.attachments.filter { it.kind == "video" }
                        val textAtts = msg.attachments.filter { it.kind == "text" && !it.textContent.isNullOrBlank() }
                        val fullText = buildString {
                            append(msg.content)
                            videoAtts.forEach { vid ->
                                val dur = if (vid.durationSec > 0) " (${vid.durationSec}s)" else ""
                                append("\n\n[Attached video: ${vid.name}$dur — ${vid.frames.size} sampled frames]")
                            }
                            textAtts.forEach { att ->
                                append("\n\n[Attached file: ${att.name}]\n${att.textContent}")
                            }
                        }
                        val allImageUrls = buildList {
                            imageAtts.forEach { add(it.dataUrl.orEmpty()) }
                            videoAtts.forEach { vid -> addAll(vid.frames) }
                        }
                        if (allImageUrls.isEmpty()) {
                            put("content", fullText.ifBlank { " " })
                        } else {
                            put("content", buildJsonArray {
                                add(buildJsonObject {
                                    put("type", "text")
                                    put("text", fullText.ifBlank { "Analyze the attached media." })
                                })
                                allImageUrls.forEach { url ->
                                    add(buildJsonObject {
                                        put("type", "image_url")
                                        put("image_url", buildJsonObject {
                                            put("url", url)
                                        })
                                    })
                                }
                            })
                        }
                    })
                }
            })
        }

        val reqBuilder = Request.Builder()
            .url(endpoint)
            .header("Content-Type", "application/json")
            .post(bodyObj.toString().toRequestBody(mediaJson))
        if (apiKey.isNotBlank()) {
            reqBuilder.header("Authorization", "Bearer $apiKey")
        }

        var insideThinkTag = false
        executeSse(reqBuilder.build()) { data ->
            if (data == "[DONE]") return@executeSse
            val obj = json.parseToJsonElement(data).jsonObject
            val errMsg = (obj["error"] as? JsonObject)?.get("message")?.jsonPrimitive?.content
            if (!errMsg.isNullOrBlank()) error(errMsg)
            val choice = (obj["choices"] as? JsonArray)?.firstOrNull()?.jsonObject ?: return@executeSse
            val delta = choice["delta"] as? JsonObject ?: return@executeSse

            val reasoning = (delta["reasoning_content"] as? JsonPrimitive)?.content
                ?: (delta["reasoning"] as? JsonPrimitive)?.content
            if (!reasoning.isNullOrEmpty()) {
                onChunk(StreamChunk.ThinkingDelta(reasoning))
            }

            val content = (delta["content"] as? JsonPrimitive)?.content.orEmpty()
            if (content.isNotEmpty()) {
                var remaining = content
                while (remaining.isNotEmpty()) {
                    if (!insideThinkTag) {
                        val openIdx = remaining.indexOf("<think>")
                        if (openIdx == -1) {
                            onChunk(StreamChunk.TextDelta(remaining))
                            remaining = ""
                        } else {
                            if (openIdx > 0) onChunk(StreamChunk.TextDelta(remaining.substring(0, openIdx)))
                            insideThinkTag = true
                            remaining = remaining.substring(openIdx + 7)
                        }
                    } else {
                        val closeIdx = remaining.indexOf("</think>")
                        if (closeIdx == -1) {
                            onChunk(StreamChunk.ThinkingDelta(remaining))
                            remaining = ""
                        } else {
                            if (closeIdx > 0) onChunk(StreamChunk.ThinkingDelta(remaining.substring(0, closeIdx)))
                            insideThinkTag = false
                            remaining = remaining.substring(closeIdx + 8)
                        }
                    }
                }
            }
        }
    }

    private suspend fun executeSse(req: Request, onData: suspend (String) -> Unit) {
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) {
                val errBody = res.body?.string().orEmpty().take(360)
                error("HTTP ${res.code}: $errBody")
            }
            val body = res.body ?: return
            BufferedReader(InputStreamReader(body.byteStream(), Charsets.UTF_8)).use { reader ->
                val dataBuf = StringBuilder()
                while (true) {
                    val line = reader.readLine() ?: break
                    if (line.isEmpty()) {
                        if (dataBuf.isNotEmpty()) {
                            onData(dataBuf.toString().trim())
                            dataBuf.setLength(0)
                        }
                    } else if (line.startsWith("data:")) {
                        val part = line.removePrefix("data:").trimStart()
                        if (dataBuf.isNotEmpty()) dataBuf.append('\n')
                        dataBuf.append(part)
                    }
                }
                if (dataBuf.isNotEmpty()) {
                    onData(dataBuf.toString().trim())
                }
            }
        }
    }

    companion object {
        private val ARTIFACT_REGEX = Regex(
            """<artifact\s+([^>]*)>([\s\S]*?)</artifact>""",
            RegexOption.IGNORE_CASE
        )

        fun extractArtifacts(text: String): Pair<String, List<ArtifactItem>> {
            val found = mutableListOf<ArtifactItem>()
            val cleaned = ARTIFACT_REGEX.replace(text) { m ->
                val attrs = m.groupValues[1]
                val body = m.groupValues[2].trim()
                val title = Regex("""title="([^"]+)"""").find(attrs)?.groupValues?.get(1) ?: "Artifact"
                val type = Regex("""type="([^"]+)"""").find(attrs)?.groupValues?.get(1) ?: "html"
                val lang = Regex("""language="([^"]+)"""").find(attrs)?.groupValues?.get(1)
                found += ArtifactItem(
                    id = UUID.randomUUID().toString(),
                    title = title,
                    type = type,
                    language = lang,
                    content = body
                )
                "\n\n[Opened Artifact: $title]\n\n"
            }.trim()
            return cleaned to found
        }
    }
}
