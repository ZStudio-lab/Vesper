package com.vesper.android.ui.screens

// THIS IS AN INTEGRATION EXAMPLE - Shows how to use the new modern components in MainChatScreen.kt

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import com.vesper.android.model.ChatMessage
import com.vesper.android.ui.components.ModernComposerBar
import com.vesper.android.ui.components.ModernMessageBubble
import com.vesper.android.ui.components.StreamingIndicator
import com.vesper.android.viewmodel.VesperUiState

/**
 * INTEGRATION GUIDE: How to update your existing MainChatScreen.kt
 * 
 * Step 1: Import the new components (add these imports)
 * import com.vesper.android.ui.components.ModernMessageBubble
 * import com.vesper.android.ui.components.ModernComposerBar
 * import com.vesper.android.ui.components.StreamingIndicator
 * 
 * Step 2: Replace the message rendering section
 * Step 3: Replace the ComposerBar component
 * Step 4: Add StreamingIndicator above the composer
 */

@Composable
fun ExampleModernChatIntegration(
    ui: VesperUiState,
    draftPrompt: String,
    draftAttachments: List<com.vesper.android.model.AttachmentItem>,
    isListeningMic: Boolean,
    onDraftChange: (String) -> Unit,
    onRemoveAttachment: (String) -> Unit,
    onPickFile: () -> Unit,
    onCapturePhoto: () -> Unit,
    onToggleMic: () -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit,
    onSpeakText: (String) -> Unit,
    onRegenerate: (String) -> Unit,
    onOpenArtifact: (com.vesper.android.model.ArtifactItem?) -> Unit,
    onToggleWebSearch: () -> Unit,
    onSelectStyle: (String) -> Unit
) {
    val clipboard = LocalClipboardManager.current
    val listState = rememberLazyListState()
    val activeMessages = ui.activeConversation?.messages.orEmpty()
    var showPlusMenu by remember { mutableStateOf(false) }

    // Auto-scroll to latest message
    LaunchedEffect(activeMessages.size) {
        if (activeMessages.isNotEmpty()) {
            listState.animateScrollToItem(activeMessages.lastIndex)
        }
    }

    Scaffold(
        bottomBar = {
            Column(modifier = Modifier.fillMaxWidth()) {
                // NEW: Streaming indicator appears above composer
                androidx.compose.animation.AnimatedVisibility(
                    visible = ui.isStreaming,
                    enter = androidx.compose.animation.fadeIn() + androidx.compose.animation.expandVertically(),
                    exit = androidx.compose.animation.fadeOut() + androidx.compose.animation.shrinkVertically()
                ) {
                    StreamingIndicator(
                        text = "Generating response...",
                        modifier = Modifier.padding(16.dp)
                    )
                }

                // NEW: Modern composer bar with animations
                ModernComposerBar(
                    prompt = draftPrompt,
                    attachments = draftAttachments,
                    webSearchEnabled = ui.webSearchEnabled,
                    isStreaming = ui.isStreaming,
                    isListening = isListeningMic,
                    showPlusMenu = showPlusMenu,
                    styles = ui.snapshot.styles,
                    selectedStyleId = ui.selectedStyleId,
                    onPromptChange = onDraftChange,
                    onRemoveAttachment = onRemoveAttachment,
                    onTogglePlusMenu = { showPlusMenu = !showPlusMenu },
                    onPickFile = onPickFile,
                    onCapturePhoto = onCapturePhoto,
                    onSelectStyle = onSelectStyle,
                    onToggleWeb = onToggleWebSearch,
                    onToggleMic = onToggleMic,
                    onSend = onSend,
                    onStop = onStop
                )
            }
        }
    ) { paddingValues ->
        // NEW: Message list with modern bubbles
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues),
            contentPadding = PaddingValues(vertical = 16.dp)
        ) {
            items(activeMessages, key = { it.id }) { message ->
                ModernMessageBubble(
                    message = message,
                    isStreaming = ui.isStreaming && ui.streamingMessageId == message.id,
                    onCopy = {
                        clipboard.setText(AnnotatedString(message.content))
                    },
                    onSpeak = {
                        onSpeakText(message.content)
                    },
                    onRegenerate = {
                        onRegenerate(message.id)
                    },
                    onOpenArtifact = onOpenArtifact
                )
            }
        }
    }
}

/**
 * STEP-BY-STEP INTEGRATION INTO YOUR EXISTING MainChatScreen.kt
 * 
 * 1. LOCATE the message rendering section (around line 400-760):
 *    Find the LazyColumn with items(activeMessages)
 * 
 * 2. REPLACE the entire message item composable with:
 * 
 *    items(activeMessages, key = { it.id }) { message ->
 *        ModernMessageBubble(
 *            message = message,
 *            isStreaming = ui.isStreaming && ui.streamingMessageId == message.id,
 *            onCopy = { clipboard.setText(AnnotatedString(message.content)) },
 *            onSpeak = { onSpeakText(message.content) },
 *            onRegenerate = { onRegenerate(message.id) },
 *            onOpenArtifact = onOpenArtifact
 *        )
 *    }
 * 
 * 3. LOCATE the ComposerBar section (around line 764-949):
 *    Find: ComposerBar(prompt = draftPrompt, ...)
 * 
 * 4. REPLACE with:
 * 
 *    ModernComposerBar(
 *        prompt = draftPrompt,
 *        attachments = draftAttachments,
 *        webSearchEnabled = ui.webSearchEnabled,
 *        isStreaming = ui.isStreaming,
 *        isListening = isListeningMic,
 *        showPlusMenu = showPlusMenu,
 *        styles = ui.snapshot.styles,
 *        selectedStyleId = ui.selectedStyleId,
 *        onPromptChange = onDraftChange,
 *        onRemoveAttachment = onRemoveAttachment,
 *        onTogglePlusMenu = { showPlusMenu = !showPlusMenu },
 *        onPickFile = onPickFile,
 *        onCapturePhoto = onCapturePhoto,
 *        onSelectStyle = onSelectStyle,
 *        onToggleWeb = onToggleWebSearch,
 *        onToggleMic = onToggleMic,
 *        onSend = onSend,
 *        onStop = onStop
 *    )
 * 
 * 5. ADD the streaming indicator above ComposerBar:
 * 
 *    Column(modifier = Modifier.fillMaxWidth()) {
 *        AnimatedVisibility(visible = ui.isStreaming) {
 *            StreamingIndicator(
 *                text = "Generating response...",
 *                modifier = Modifier.padding(16.dp)
 *            )
 *        }
 *        ModernComposerBar(...)
 *    }
 * 
 * 6. REMOVE old helper composables (they're now in separate files):
 *    - Old MessageBubble composable
 *    - Old ComposerBar composable
 *    - Old AttachmentThumbnailTile composable
 * 
 * 7. VERIFY imports at the top:
 *    import com.vesper.android.ui.components.ModernMessageBubble
 *    import com.vesper.android.ui.components.ModernComposerBar
 *    import com.vesper.android.ui.components.StreamingIndicator
 * 
 * 8. TEST on emulator or device:
 *    - Send a message → should slide in with animation
 *    - Add attachment → should scale in
 *    - Toggle web search → should show accent glow
 *    - Start streaming → should show indicator above composer
 * 
 * That's it! Your UI is now modern and polished. 🎉
 */
