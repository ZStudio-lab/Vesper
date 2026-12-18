package com.vesper.android

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.view.Window
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.vesper.android.model.AttachmentItem
import com.vesper.android.ui.components.DotLoader
import com.vesper.android.ui.components.VesperMark
import com.vesper.android.ui.screens.AuthGateScreen
import com.vesper.android.ui.screens.MainChatScreen
import com.vesper.android.ui.theme.LocalVesperPalette
import com.vesper.android.ui.theme.VesperTheme
import com.vesper.android.viewmodel.VesperViewModel
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.UUID

class MainActivity : ComponentActivity(), TextToSpeech.OnInitListener {

    private val viewModel: VesperViewModel by viewModels()
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        hideNavigationBarIfSoftware()
        tts = TextToSpeech(this, this)
        handleIncomingIntent(intent)

        setContent {
            val ui by viewModel.ui.collectAsState()
            var draftPrompt by remember { mutableStateOf("") }
            val draftAttachments = remember { mutableStateListOf<AttachmentItem>() }
            var isListeningMic by remember { mutableStateOf(false) }

            val filePicker = rememberLauncherForActivityResult(
                ActivityResultContracts.GetMultipleContents()
            ) { uris ->
                uris.forEach { uri ->
                    val mime = contentResolver.getType(uri) ?: "application/octet-stream"
                    var displayName = "attachment"
                    contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0 && cursor.moveToFirst()) {
                            displayName = cursor.getString(idx) ?: displayName
                        }
                    }
                    val lower = displayName.lowercase()
                    val isVideo = mime.startsWith("video/") ||
                        lower.endsWith(".mp4") || lower.endsWith(".mov") ||
                        lower.endsWith(".webm") || lower.endsWith(".mkv") || lower.endsWith(".3gp")
                    if (isVideo) {
                        val tempId = UUID.randomUUID().toString()
                        draftAttachments.add(
                            AttachmentItem(
                                id = tempId,
                                name = displayName,
                                mimeType = mime,
                                kind = "video",
                                processingStatus = "Processing…"
                            )
                        )
                        lifecycleScope.launch {
                            val resolved = withContext(Dispatchers.IO) { readAttachmentFromUri(uri) }
                            val idx = draftAttachments.indexOfFirst { it.id == tempId }
                            if (idx >= 0) {
                                if (resolved != null) {
                                    draftAttachments[idx] = resolved.copy(id = tempId, processingStatus = null)
                                } else {
                                    draftAttachments.removeAt(idx)
                                }
                            }
                        }
                    } else {
                        readAttachmentFromUri(uri)?.let { draftAttachments.add(it) }
                    }
                }
            }

            val cameraLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.TakePicturePreview()
            ) { bmp: Bitmap? ->
                if (bmp != null) {
                    val out = ByteArrayOutputStream()
                    bmp.compress(Bitmap.CompressFormat.JPEG, 88, out)
                    val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                    draftAttachments.add(
                        AttachmentItem(
                            id = UUID.randomUUID().toString(),
                            name = "camera-${System.currentTimeMillis()}.jpg",
                            mimeType = "image/jpeg",
                            size = out.size().toLong(),
                            kind = "image",
                            dataUrl = "data:image/jpeg;base64,$b64"
                        )
                    )
                }
            }

            val speechLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.StartActivityForResult()
            ) { result ->
                isListeningMic = false
                if (result.resultCode == Activity.RESULT_OK) {
                    val spoken = result.data
                        ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                        ?.firstOrNull()
                        ?.trim()
                    if (!spoken.isNullOrEmpty()) {
                        draftPrompt = if (draftPrompt.isBlank()) spoken else "${draftPrompt.trim()} $spoken"
                    }
                }
            }

            val themeMode = ui.snapshot.settings.theme
            val darkTheme = when (themeMode) {
                "dark" -> true
                "light" -> false
                else -> isSystemInDarkTheme()
            }
            SystemBarsEffect(darkTheme = darkTheme, window = window)
            VesperTheme(themeMode = themeMode) {
                val palette = LocalVesperPalette.current
                when {
                    !ui.authResolved -> {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(palette.bgCanvas),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                VesperMark(size = 50.dp, boxed = true)
                                Spacer(modifier = Modifier.height(20.dp))
                                DotLoader(dots = 3, size = 26.dp)
                            }
                        }
                    }

                    ui.showAuthGate || (ui.cloudUser == null && !ui.snapshot.settings.offlineBypassed) -> {
                        AuthGateScreen(
                            busy = ui.authBusy,
                            error = ui.authError,
                            devicePrompt = ui.devicePrompt,
                            onStartGitHubSignIn = {
                                viewModel.startGitHubDeviceSignIn { prompt ->
                                    val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                                    cm.setPrimaryClip(ClipData.newPlainText("GitHub Code", prompt.userCode))
                                    openInBrowser(prompt.verificationUri)
                                }
                            },
                            onTokenSignIn = { token -> viewModel.signInWithPersonalToken(token) },
                            onContinueOffline = { viewModel.continueOfflineByok() }
                        )
                    }

                    else -> {
                        MainChatScreen(
                            ui = ui,
                            draftPrompt = draftPrompt,
                            draftAttachments = draftAttachments,
                            isListeningMic = isListeningMic,
                            onDraftChange = { draftPrompt = it },
                            onRemoveAttachment = { id -> draftAttachments.removeAll { it.id == id } },
                            onPickFile = { filePicker.launch("*/*") },
                            onCapturePhoto = { cameraLauncher.launch(null) },
                            onToggleMic = {
                                val recIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(
                                        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                                    )
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
                                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to Vesper")
                                }
                                runCatching {
                                    isListeningMic = true
                                    speechLauncher.launch(recIntent)
                                }.onFailure {
                                    isListeningMic = false
                                }
                            },
                            onSend = {
                                val text = draftPrompt
                                val atts = draftAttachments.toList()
                                draftPrompt = ""
                                draftAttachments.clear()
                                val command = text.trim().substringBefore(' ').lowercase()
                                when (command) {
                                    "/new", "/clear" -> viewModel.newChat(false)
                                    "/incognito", "/temporary" -> viewModel.newChat(true)
                                    else -> viewModel.sendPrompt(text, atts)
                                }
                            },
                            onStop = { viewModel.stopStreaming() },
                            onSpeakText = { speakText(it) },
                            onNewChat = { inc -> viewModel.newChat(inc) },
                            onOpenConversation = { id -> viewModel.openConversation(id) },
                            onDeleteConversation = { id -> viewModel.deleteConversation(id) },
                            onToggleStar = { id -> viewModel.toggleStarConversation(id) },
                            onSearchQueryChange = { q -> viewModel.setSearchQuery(q) },
                            onToggleWebSearch = { viewModel.toggleWebSearch() },
                            onSelectModel = { pid, mid -> viewModel.selectModel(pid, mid) },
                            onSelectStyle = { sid -> viewModel.setStyleId(sid) },
                            onRegenerate = { mid -> viewModel.regenerateLast(mid) },
                            onOpenArtifact = { art -> viewModel.openArtifact(art) },
                            onThemeChange = { t -> viewModel.setTheme(t) },
                            onUpdateSettings = { fn -> viewModel.updateSettings(fn) },
                            onSaveProvider = { id, key, url, en ->
                                viewModel.saveProviderConfig(id, key, url, en)
                            },
                            onAddCustomProvider = { name, url, fmt, key, model ->
                                viewModel.addCustomProvider(name, url, fmt, key, model)
                            },
                            onDeleteCustomProvider = { id -> viewModel.deleteCustomProvider(id) },
                            onRefreshProvider = { id -> viewModel.refreshProviderModels(id) },
                            onRefreshAllProviders = { viewModel.refreshAllProviders() },
                            onSyncNow = { viewModel.syncNow() },
                            onOpenAuthGate = { viewModel.openAuthGate() },
                            onSignOut = { viewModel.signOutGitHub() },
                            onCreateProject = { n, d, p -> viewModel.createProject(n, d, p) },
                            onDeleteProject = { id -> viewModel.deleteProject(id) },
                            onAddMemory = { c -> viewModel.addMemory(c) },
                            onDeleteMemory = { id -> viewModel.deleteMemory(id) },
                            onClearAll = { viewModel.clearAllLocalData() },
                            currentAppVersion = ui.currentAppVersion,
                            appUpdateStatus = ui.appUpdateStatus,
                            appUpdateInfo = ui.appUpdateInfo,
                            appUpdateError = ui.appUpdateError,
                            onCheckForUpdate = { viewModel.checkForAppUpdate() }
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val quickPrompt = intent.getStringExtra(QuickEntryActivity.EXTRA_QUICK_PROMPT)
        if (!quickPrompt.isNullOrBlank()) {
            val useWeb = intent.getBooleanExtra(QuickEntryActivity.EXTRA_QUICK_WEB, false)
            viewModel.sendPrompt(
                text = quickPrompt,
                forceNewChat = true,
                overrideWebSearch = useWeb
            )
            intent.removeExtra(QuickEntryActivity.EXTRA_QUICK_PROMPT)
            return
        }

        if (intent.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)
            if (!shared.isNullOrBlank()) {
                viewModel.sendPrompt(text = shared, forceNewChat = true)
            }
        }
    }

    private fun openInBrowser(url: String) {
        runCatching {
            CustomTabsIntent.Builder().build().launchUrl(this, Uri.parse(url))
        }.onFailure {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }

    private fun readAttachmentFromUri(uri: Uri): AttachmentItem? {
        return runCatching {
            val mime = contentResolver.getType(uri) ?: "application/octet-stream"
            var name = "attachment"
            var reportedSize = 0L
            contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (cursor.moveToFirst()) {
                    if (idx >= 0) name = cursor.getString(idx) ?: name
                    if (sizeIdx >= 0) reportedSize = cursor.getLong(sizeIdx)
                }
            }
            val lower = name.lowercase()
            val isVideo = mime.startsWith("video/") ||
                lower.endsWith(".mp4") || lower.endsWith(".mov") ||
                lower.endsWith(".webm") || lower.endsWith(".mkv") || lower.endsWith(".3gp")
            if (isVideo) {
                val retriever = MediaMetadataRetriever()
                val frames = mutableListOf<String>()
                var durationSec = 0
                runCatching {
                    retriever.setDataSource(this, uri)
                    val durMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                    durationSec = (durMs / 1000L).toInt()
                    val ratios = listOf(0.0, 0.25, 0.5, 0.75)
                    for (ratio in ratios) {
                        val timeUs = (durMs * 1000L * ratio).toLong()
                        val bmp = retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                            ?: retriever.getFrameAtTime(timeUs)
                        if (bmp != null) {
                            val maxW = 640
                            val scaled = if (bmp.width > maxW) {
                                val h = (bmp.height * maxW) / bmp.width.coerceAtLeast(1)
                                Bitmap.createScaledBitmap(bmp, maxW, h.coerceAtLeast(1), true)
                            } else bmp
                            val out = ByteArrayOutputStream()
                            scaled.compress(Bitmap.CompressFormat.JPEG, 78, out)
                            val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                            frames.add("data:image/jpeg;base64,$b64")
                            if (scaled !== bmp) scaled.recycle()
                            bmp.recycle()
                        }
                    }
                }
                runCatching { retriever.release() }
                val videoDataUrl = if (reportedSize in 1..(14 * 1024 * 1024)) {
                    val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    if (bytes != null) {
                        val vMime = if (mime.startsWith("video/")) mime else "video/mp4"
                        "data:$vMime;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}"
                    } else frames.firstOrNull()
                } else {
                    frames.firstOrNull()
                }
                return@runCatching AttachmentItem(
                    id = UUID.randomUUID().toString(),
                    name = name,
                    mimeType = if (mime.startsWith("video/")) mime else "video/mp4",
                    size = reportedSize,
                    kind = "video",
                    dataUrl = videoDataUrl,
                    frames = frames,
                    durationSec = durationSec
                )
            }
            val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
            if (mime.startsWith("image/")) {
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                AttachmentItem(
                    id = UUID.randomUUID().toString(),
                    name = name,
                    mimeType = mime,
                    size = bytes.size.toLong(),
                    kind = "image",
                    dataUrl = "data:$mime;base64,$b64"
                )
            } else {
                val text = bytes.toString(Charsets.UTF_8).take(120_000)
                AttachmentItem(
                    id = UUID.randomUUID().toString(),
                    name = name,
                    mimeType = mime,
                    size = bytes.size.toLong(),
                    kind = "text",
                    textContent = text
                )
            }
        }.getOrNull()
    }

    @Composable
    private fun SystemBarsEffect(darkTheme: Boolean, window: Window) {
        val view = LocalView.current
        SideEffect {
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = !darkTheme
            controller.isAppearanceLightNavigationBars = !darkTheme
            hideNavigationBarIfSoftware()
        }
    }

    private fun hasSoftwareNavigationBar(): Boolean {
        val resId = resources.getIdentifier("config_showNavigationBar", "bool", "android")
        if (resId == 0) return true
        return runCatching { resources.getBoolean(resId) }.getOrDefault(true)
    }

    private fun hideNavigationBarIfSoftware() {
        // Devices with physical/capacitive nav keys don't have a software bar to hide.
        if (!hasSoftwareNavigationBar()) return
        runCatching {
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.navigationBars())
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideNavigationBarIfSoftware()
    }

    override fun onInit(status: Int) {
        ttsReady = status == TextToSpeech.SUCCESS
        if (ttsReady) {
            tts?.language = Locale.getDefault()
        }
    }

    private fun speakText(text: String) {
        if (!ttsReady || text.isBlank()) return
        tts?.speak(text.take(3800), TextToSpeech.QUEUE_FLUSH, null, "vesper_tts")
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        super.onDestroy()
    }
}
