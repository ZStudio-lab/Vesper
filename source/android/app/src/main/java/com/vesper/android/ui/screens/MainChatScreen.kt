package com.vesper.android.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Article
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarOutline
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.model.AppSettings
import com.vesper.android.model.ArtifactItem
import com.vesper.android.model.AttachmentItem
import com.vesper.android.model.CloudUserInfo
import com.vesper.android.model.Conversation
import com.vesper.android.model.ModelNaming
import com.vesper.android.model.WritingStyle
import com.vesper.android.network.AppUpdateInfo
import com.vesper.android.ui.components.AttachmentTile
import com.vesper.android.ui.components.ChatMessageRow
import com.vesper.android.ui.components.SectionLabel
import com.vesper.android.ui.components.VesperIconButton
import com.vesper.android.ui.components.VesperMark
import com.vesper.android.ui.theme.LocalVesperPalette
import com.vesper.android.viewmodel.VesperUiState
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private data class QuickPrompt(
    val icon: ImageVector,
    val title: String,
    val subtitle: String,
    val prompt: String
)

private val quickPrompts = listOf(
    QuickPrompt(
        icon = Icons.Rounded.Lightbulb,
        title = "Explain a concept",
        subtitle = "Break down a topic simply",
        prompt = "Explain how something works in simple terms, with a clear analogy."
    ),
    QuickPrompt(
        icon = Icons.Rounded.Edit,
        title = "Draft & refine",
        subtitle = "Write or polish text",
        prompt = "Help me draft a clear, well-structured piece of writing."
    ),
    QuickPrompt(
        icon = Icons.Rounded.Code,
        title = "Debug code",
        subtitle = "Find and fix issues",
        prompt = "Review this code, explain any bugs you find, and suggest a clean fix:\n"
    ),
    QuickPrompt(
        icon = Icons.AutoMirrored.Rounded.Article,
        title = "Summarize",
        subtitle = "Pull out key points",
        prompt = "Summarize the following text into concise key points:\n"
    )
)

@Composable
fun MainChatScreen(
    ui: VesperUiState,
    draftPrompt: String,
    draftAttachments: List<AttachmentItem>,
    isListeningMic: Boolean,
    onDraftChange: (String) -> Unit,
    onRemoveAttachment: (String) -> Unit,
    onPickFile: () -> Unit,
    onCapturePhoto: () -> Unit,
    onToggleMic: () -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit,
    onSpeakText: (String) -> Unit,
    onNewChat: (incognito: Boolean) -> Unit,
    onOpenConversation: (String) -> Unit,
    onDeleteConversation: (String) -> Unit,
    onToggleStar: (String) -> Unit,
    onSearchQueryChange: (String) -> Unit,
    onToggleWebSearch: () -> Unit,
    onSelectModel: (String, String) -> Unit,
    onSelectStyle: (String) -> Unit,
    onRegenerate: (String) -> Unit,
    onOpenArtifact: (ArtifactItem?) -> Unit,
    onThemeChange: (String) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onSaveProvider: (String, String?, String?, Boolean) -> Unit,
    onAddCustomProvider: (String, String, String, String?, String?) -> Unit,
    onDeleteCustomProvider: (String) -> Unit,
    onRefreshProvider: (String) -> Unit,
    onRefreshAllProviders: () -> Unit,
    onSyncNow: () -> Unit,
    onOpenAuthGate: () -> Unit,
    onSignOut: () -> Unit,
    onCreateProject: (String, String, String) -> Unit,
    onDeleteProject: (String) -> Unit,
    onAddMemory: (String) -> Unit,
    onDeleteMemory: (String) -> Unit,
    onClearAll: () -> Unit,
    currentAppVersion: String,
    appUpdateStatus: String,
    appUpdateInfo: AppUpdateInfo?,
    appUpdateError: String?,
    onCheckForUpdate: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val drawerState = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    var showModelSheet by remember { mutableStateOf(false) }
    var showSettingsSheet by remember { mutableStateOf(false) }
    var showPlusMenu by remember { mutableStateOf(false) }

    val activeMessages = ui.activeConversation?.messages.orEmpty()
    val lastMessage = activeMessages.lastOrNull()
    val lastContentLength = lastMessage?.content?.length ?: 0
    val lastThinkingLength = lastMessage?.thinking?.length ?: 0

    LaunchedEffect(activeMessages.size, ui.activeConversationId, ui.incognitoMode) {
        if (activeMessages.isNotEmpty()) {
            listState.scrollToItem(activeMessages.lastIndex)
        }
    }

    LaunchedEffect(lastContentLength, lastThinkingLength) {
        if (activeMessages.isNotEmpty()) {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            if (lastVisible >= activeMessages.lastIndex - 1) {
                listState.scrollToItem(activeMessages.lastIndex)
            }
        }
    }

    val currentModelInfo = remember(ui.selectedProviderId, ui.selectedModel, ui.snapshot.providers) {
        val prov = ui.snapshot.providers.firstOrNull { it.id == ui.selectedProviderId }
        prov?.models?.firstOrNull { it.id == ui.selectedModel }
            ?: ModelNaming.normalize(ui.selectedModel, ui.selectedProviderId)
    }

    val lastAssistantId = remember(activeMessages) {
        activeMessages.lastOrNull { it.role == "assistant" }?.id
    }

    val closeDrawer: () -> Unit = { scope.launch { drawerState.close() } }

    val composerBar: @Composable (Boolean) -> Unit = { embedded ->
        ComposerBar(
            prompt = draftPrompt,
            attachments = draftAttachments,
            webSearchEnabled = ui.webSearchEnabled,
            isStreaming = ui.isStreaming,
            isListening = isListeningMic,
            showPlusMenu = showPlusMenu,
            styles = ui.snapshot.styles,
            selectedStyleId = ui.selectedStyleId,
            embedded = embedded,
            placeholder = if (embedded) "How can I help you with today?" else "Reply to Vesper…",
            onPromptChange = onDraftChange,
            onRemoveAttachment = onRemoveAttachment,
            onTogglePlusMenu = { showPlusMenu = !showPlusMenu },
            onPickFile = {
                showPlusMenu = false
                onPickFile()
            },
            onCapturePhoto = {
                showPlusMenu = false
                onCapturePhoto()
            },
            onSelectStyle = { onSelectStyle(it) },
            onToggleWeb = onToggleWebSearch,
            onToggleMic = onToggleMic,
            onSend = onSend,
            onStop = onStop
        )
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = palette.bgSidebar,
                drawerContentColor = palette.textPrimary,
                drawerShape = RoundedCornerShape(topEnd = 16.dp, bottomEnd = 16.dp),
                windowInsets = WindowInsets(0, 0, 0, 0),
                modifier = Modifier.width(312.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxHeight()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                        .padding(horizontal = 14.dp)
                        .padding(top = 10.dp, bottom = 12.dp)
                ) {
                    // Brand header
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(9.dp)
                        ) {
                            VesperMark(size = 28.dp, boxed = false)
                            Text(
                                text = "Vesper",
                                fontFamily = FontFamily.SansSerif,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textPrimary
                            )
                        }
                        VesperIconButton(
                            icon = Icons.Rounded.Settings,
                            contentDescription = "Settings",
                            onClick = { showSettingsSheet = true },
                            size = 36.dp,
                            background = Color.Transparent,
                            borderColor = Color.Transparent
                        )
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    // New chat + temporary chat
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(42.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.accent)
                                .clickable(role = Role.Button) {
                                    onNewChat(false)
                                    closeDrawer()
                                }
                                .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                Icons.Rounded.Add,
                                contentDescription = null,
                                tint = palette.onAccent,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "New chat",
                                color = palette.onAccent,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp
                            )
                        }
                        VesperIconButton(
                            icon = Icons.Rounded.VisibilityOff,
                            contentDescription = "New temporary chat",
                            onClick = {
                                onNewChat(true)
                                closeDrawer()
                            },
                            size = 42.dp,
                            active = ui.incognitoMode,
                            background = if (ui.incognitoMode) palette.accentSoft else palette.bgSurface,
                            borderColor = if (ui.incognitoMode) palette.accent.copy(alpha = 0.4f) else palette.borderSubtle
                        )
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    // Search
                    DrawerSearchField(
                        value = ui.searchQuery,
                        onValueChange = onSearchQueryChange
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    val filtered = remember(ui.snapshot.conversations, ui.searchQuery) {
                        val q = ui.searchQuery.trim().lowercase()
                        if (q.isEmpty()) ui.snapshot.conversations
                        else ui.snapshot.conversations.filter {
                            it.title.lowercase().contains(q) ||
                                it.messages.any { m -> m.content.lowercase().contains(q) }
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp, vertical = 2.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        SectionLabel("Chats")
                        Text(
                            text = if (filtered.isEmpty()) "" else "${filtered.size}",
                            fontSize = 11.sp,
                            color = palette.textMuted
                        )
                    }

                    Spacer(modifier = Modifier.height(4.dp))

                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        if (filtered.isEmpty()) {
                            item(key = "empty_chats") {
                                DrawerEmptyChats(hasQuery = ui.searchQuery.isNotBlank())
                            }
                        }
                        items(filtered, key = { it.id }) { conv ->
                            ConversationRow(
                                conversation = conv,
                                selected = conv.id == ui.activeConversationId && !ui.incognitoMode,
                                onClick = {
                                    onOpenConversation(conv.id)
                                    closeDrawer()
                                },
                                onToggleStar = { onToggleStar(conv.id) },
                                onDelete = { onDeleteConversation(conv.id) }
                            )
                        }
                    }

                    HorizontalDivider(
                        color = palette.borderSubtle,
                        modifier = Modifier.padding(vertical = 8.dp)
                    )

                    AccountFooter(
                        cloudUser = ui.cloudUser,
                        syncStatus = ui.syncStatus,
                        fallbackName = ui.snapshot.settings.userName,
                        onClick = { showSettingsSheet = true }
                    )
                }
            }
        }
    ) {
        Scaffold(
            containerColor = palette.bgCanvas,
            topBar = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.bgCanvas)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .statusBarsPadding()
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        VesperIconButton(
                            icon = Icons.Rounded.Menu,
                            contentDescription = "Open chats",
                            onClick = { scope.launch { drawerState.open() } },
                            size = 40.dp,
                            background = Color.Transparent,
                            tint = palette.textPrimary,
                            borderColor = Color.Transparent
                        )

                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(horizontal = 6.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable(role = Role.Button) { showModelSheet = true }
                                .padding(vertical = 3.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            val headerTitle = when {
                                ui.incognitoMode -> "Temporary chat"
                                else -> ui.activeConversation?.title ?: "Vesper"
                            }
                            Text(
                                text = headerTitle,
                                fontSize = 15.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = TextAlign.Center
                            )
                            Spacer(modifier = Modifier.height(3.dp))
                            Row(
                                modifier = Modifier
                                    .widthIn(max = 210.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(palette.bgSurface)
                                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(999.dp))
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                Text(
                                    text = currentModelInfo.shortName,
                                    fontSize = 10.5.sp,
                                    color = palette.textSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false)
                                )
                                Icon(
                                    Icons.Rounded.ExpandMore,
                                    contentDescription = "Change model",
                                    tint = palette.textSecondary,
                                    modifier = Modifier.size(13.dp)
                                )
                            }
                        }

                        VesperIconButton(
                            icon = Icons.Rounded.Edit,
                            contentDescription = "New chat",
                            onClick = { onNewChat(false) },
                            size = 40.dp,
                            background = Color.Transparent,
                            tint = palette.textPrimary,
                            borderColor = Color.Transparent
                        )
                    }
                    HorizontalDivider(color = palette.borderSubtle)
                    AnimatedVisibility(visible = ui.incognitoMode) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 2.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.accentSoft)
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp)
                        ) {
                            Icon(
                                Icons.Rounded.VisibilityOff,
                                contentDescription = null,
                                tint = palette.accent,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = "Temporary chat — messages won't be saved",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.accent
                            )
                        }
                    }
                }
            },
            bottomBar = {
                if (activeMessages.isNotEmpty()) {
                    composerBar(false)
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (activeMessages.isEmpty()) {
                    VesperHomeView(
                        userName = ui.cloudUser?.displayName?.substringBefore(' ')
                            ?: ui.snapshot.settings.userName,
                        composer = { composerBar(true) },
                        onQuickSuggestion = onDraftChange
                    )
                } else {
                    LazyColumn(
                        state = listState,
                        contentPadding = PaddingValues(horizontal = 15.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(activeMessages, key = { it.id }) { msg ->
                            ChatMessageRow(
                                message = msg,
                                isStreaming = ui.isStreaming && ui.streamingMessageId == msg.id,
                                streamError = ui.streamError.takeIf { msg.id == lastAssistantId && ui.streamingMessageId == null },
                                onSpeak = { onSpeakText(msg.content) },
                                onRegenerate = { onRegenerate(msg.id) },
                                onOpenArtifact = onOpenArtifact
                            )
                        }
                    }
                }
            }
        }
    }

    if (showModelSheet) {
        ModelPickerSheet(
            providers = ui.snapshot.providers,
            selectedProviderId = ui.selectedProviderId,
            selectedModelId = ui.selectedModel,
            refreshingProviderId = ui.refreshingProviderId,
            refreshMessage = ui.providerRefreshMessage,
            onRefreshProvider = onRefreshProvider,
            onRefreshAll = onRefreshAllProviders,
            onSelect = onSelectModel,
            onDismiss = { showModelSheet = false }
        )
    }

    if (showSettingsSheet) {
        SettingsSheet(
            settings = ui.snapshot.settings,
            providers = ui.snapshot.providers,
            cloudUser = ui.cloudUser,
            syncStatus = ui.syncStatus,
            refreshingProviderId = ui.refreshingProviderId,
            refreshMessage = ui.providerRefreshMessage,
            projects = ui.snapshot.projects,
            memories = ui.snapshot.memories,
            onThemeChange = onThemeChange,
            onUpdateSettings = onUpdateSettings,
            onSaveProvider = onSaveProvider,
            onAddCustomProvider = onAddCustomProvider,
            onDeleteCustomProvider = onDeleteCustomProvider,
            onRefreshProvider = onRefreshProvider,
            onRefreshAllProviders = onRefreshAllProviders,
            onSyncNow = onSyncNow,
            onOpenAuthGate = {
                showSettingsSheet = false
                onOpenAuthGate()
            },
            onSignOut = {
                showSettingsSheet = false
                onSignOut()
            },
            onCreateProject = onCreateProject,
            onDeleteProject = onDeleteProject,
            onAddMemory = onAddMemory,
            onDeleteMemory = onDeleteMemory,
            onClearAll = {
                showSettingsSheet = false
                onClearAll()
            },
            currentAppVersion = currentAppVersion,
            appUpdateStatus = appUpdateStatus,
            appUpdateInfo = appUpdateInfo,
            appUpdateError = appUpdateError,
            onCheckForUpdate = onCheckForUpdate,
            onDismiss = { showSettingsSheet = false }
        )
    }

    if (ui.activeArtifact != null) {
        ArtifactViewerSheet(
            artifact = ui.activeArtifact,
            onDismiss = { onOpenArtifact(null) }
        )
    }
}

@Composable
private fun DrawerSearchField(
    value: String,
    onValueChange: (String) -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .padding(start = 11.dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            Icons.Rounded.Search,
            contentDescription = null,
            tint = palette.textMuted,
            modifier = Modifier.size(16.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Box(
            modifier = Modifier
                .weight(1f)
                .padding(vertical = 9.dp)
        ) {
            if (value.isEmpty()) {
                Text(
                    text = "Search chats",
                    fontSize = 13.sp,
                    color = palette.textMuted
                )
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = TextStyle(
                    color = palette.textPrimary,
                    fontSize = 13.sp,
                    lineHeight = 18.sp
                ),
                cursorBrush = SolidColor(palette.accent),
                modifier = Modifier.fillMaxWidth()
            )
        }
        if (value.isNotEmpty()) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .clickable { onValueChange("") },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.Close,
                    contentDescription = "Clear search",
                    tint = palette.textMuted,
                    modifier = Modifier.size(14.dp)
                )
            }
        }
    }
}

@Composable
private fun DrawerEmptyChats(hasQuery: Boolean) {
    val palette = LocalVesperPalette.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 34.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Box(
            modifier = Modifier
                .size(42.dp)
                .clip(CircleShape)
                .background(palette.bgSurface),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = if (hasQuery) Icons.Rounded.Search else Icons.Rounded.ChatBubbleOutline,
                contentDescription = null,
                tint = palette.textMuted,
                modifier = Modifier.size(19.dp)
            )
        }
        Text(
            text = if (hasQuery) "No matches" else "No chats yet",
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.textSecondary
        )
        Text(
            text = if (hasQuery) "Try a different search term." else "Start a conversation and it will show up here.",
            fontSize = 11.5.sp,
            lineHeight = 16.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center
        )
    }
}

@Composable
private fun ConversationRow(
    conversation: Conversation,
    selected: Boolean,
    onClick: () -> Unit,
    onToggleStar: () -> Unit,
    onDelete: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(10.dp)
    val preview = remember(conversation.messages) {
        conversation.messages.lastOrNull { it.content.isNotBlank() }?.content
            ?.replace('\n', ' ')
            ?.trim()
            ?.take(90)
            .orEmpty()
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(if (selected) palette.bgHover else Color.Transparent)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(start = 12.dp, end = 4.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(3.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Text(
                    text = conversation.title,
                    fontSize = 14.sp,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = palette.textPrimary,
                    modifier = Modifier.weight(1f, fill = false)
                )
                if (conversation.starred) {
                    Icon(
                        Icons.Rounded.Star,
                        contentDescription = "Starred",
                        tint = palette.accent,
                        modifier = Modifier.size(11.dp)
                    )
                }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = preview.ifBlank { "No messages yet" },
                    fontSize = 11.5.sp,
                    color = palette.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    text = formatRelativeTime(conversation.updatedAt),
                    fontSize = 10.5.sp,
                    color = palette.textMuted
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            RowActionButton(
                icon = if (conversation.starred) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                contentDescription = if (conversation.starred) "Unstar chat" else "Star chat",
                tint = if (conversation.starred) palette.accent else palette.textMuted,
                onClick = onToggleStar
            )
            RowActionButton(
                icon = Icons.Rounded.DeleteOutline,
                contentDescription = "Delete chat",
                tint = palette.textMuted,
                onClick = onDelete
            )
        }
    }
}

@Composable
private fun RowActionButton(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(28.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = tint,
            modifier = Modifier.size(15.dp)
        )
    }
}

@Composable
private fun AccountFooter(
    cloudUser: CloudUserInfo?,
    syncStatus: String,
    fallbackName: String,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val displayName = cloudUser?.displayName?.takeIf { it.isNotBlank() } ?: fallbackName
    val statusText: String
    val statusColor: Color
    when {
        cloudUser == null -> {
            statusText = "Local vault · BYOK"
            statusColor = palette.textMuted
        }
        syncStatus == "syncing" -> {
            statusText = "Syncing with Gist…"
            statusColor = palette.warning
        }
        syncStatus == "error" -> {
            statusText = "Sync needs attention"
            statusColor = palette.danger
        }
        syncStatus == "synced" -> {
            statusText = "Synced via GitHub Gist"
            statusColor = palette.success
        }
        else -> {
            statusText = "GitHub connected"
            statusColor = palette.success
        }
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(14.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(CircleShape)
                .background(palette.accentSoft),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = displayName.trim().take(1).uppercase().ifBlank { "V" },
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.accent
            )
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = displayName,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(statusColor)
                )
                Text(
                    text = statusText,
                    fontSize = 11.sp,
                    color = palette.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        Icon(
            Icons.Rounded.Settings,
            contentDescription = null,
            tint = palette.textMuted,
            modifier = Modifier.size(17.dp)
        )
    }
}

@Composable
private fun VesperHomeView(
    userName: String,
    composer: @Composable () -> Unit,
    onQuickSuggestion: (String) -> Unit
) {
    val palette = LocalVesperPalette.current
    val hour = remember { Calendar.getInstance().get(Calendar.HOUR_OF_DAY) }
    val greeting = when {
        hour < 12 -> "Good morning"
        hour < 17 -> "Good afternoon"
        else -> "Good evening"
    }
    val name = userName.trim().takeIf { it.isNotBlank() }
    val writingPrompt = "Help me draft a clear, well-structured piece of writing."
    val learningPrompt = "Explain how something works in simple terms, with a clear analogy."
    val codePrompt = "Review this code, explain any bugs you find, and suggest a clean fix:\n"
    val lifePrompt = "Help me plan and organize something in my day-to-day life."

    Column(
        modifier = Modifier
            .fillMaxSize()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
    ) {
        Spacer(modifier = Modifier.height(22.dp))
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            VesperMark(size = 42.dp, boxed = true)
            Spacer(modifier = Modifier.height(14.dp))
            Text(
                text = "VESPER CONSOLE",
                fontFamily = FontFamily.Monospace,
                fontSize = 10.sp,
                letterSpacing = 1.8.sp,
                fontWeight = FontWeight.Medium,
                color = palette.textMuted
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = if (name != null) "$greeting, $name" else greeting,
                fontFamily = FontFamily.SansSerif,
                fontSize = 26.sp,
                lineHeight = 32.sp,
                letterSpacing = (-0.5).sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "What can I help you with today?",
                fontSize = 14.sp,
                lineHeight = 20.sp,
                color = palette.textSecondary,
                textAlign = TextAlign.Center
            )
        }
        Spacer(modifier = Modifier.height(22.dp))

        composer()

        Spacer(modifier = Modifier.height(24.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "QUICK START",
                fontFamily = FontFamily.Monospace,
                fontSize = 10.5.sp,
                letterSpacing = 1.4.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textMuted
            )
            Text(
                text = "Tap to fill",
                fontSize = 11.sp,
                color = palette.textMuted
            )
        }
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            HomeActionCard(
                modifier = Modifier.weight(1f),
                icon = Icons.Rounded.Edit,
                label = "Write",
                hint = "Draft & polish",
                onClick = { onQuickSuggestion(writingPrompt) }
            )
            HomeActionCard(
                modifier = Modifier.weight(1f),
                icon = Icons.Rounded.Lightbulb,
                label = "Learn",
                hint = "Explain simply",
                onClick = { onQuickSuggestion(learningPrompt) }
            )
        }
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            HomeActionCard(
                modifier = Modifier.weight(1f),
                icon = Icons.Rounded.Code,
                label = "Code",
                hint = "Review & fix",
                onClick = { onQuickSuggestion(codePrompt) }
            )
            HomeActionCard(
                modifier = Modifier.weight(1f),
                icon = Icons.Rounded.Tune,
                label = "Life stuff",
                hint = "Plan & organize",
                onClick = { onQuickSuggestion(lifePrompt) }
            )
        }
        Spacer(modifier = Modifier.height(10.dp))
        HomeChoiceCard(onClick = { onQuickSuggestion(quickPrompts.random().prompt) })
        Spacer(modifier = Modifier.height(28.dp))
    }
}

@Composable
private fun HomeActionCard(
    modifier: Modifier = Modifier,
    icon: ImageVector,
    label: String,
    hint: String,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier = modifier
            .clip(shape)
            .background(palette.bgElevated)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .size(32.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(palette.accentSoft),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(18.dp)
            )
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                text = label,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = hint,
                fontSize = 10.5.sp,
                color = palette.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun HomeChoiceCard(onClick: () -> Unit) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.accentSoft)
            .border(1.dp, palette.accent.copy(alpha = 0.28f), shape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.accent.copy(alpha = 0.18f)),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.Star,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(18.dp)
            )
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = "Vesper's choice",
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                maxLines = 1
            )
            Text(
                text = "Let Vesper pick a prompt to get you started",
                fontSize = 11.5.sp,
                color = palette.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Icon(
            imageVector = Icons.Rounded.ArrowUpward,
            contentDescription = null,
            tint = palette.accent,
            modifier = Modifier
                .size(18.dp)
                .rotate(45f)
        )
    }
}

@Composable
private fun ComposerBar(
    prompt: String,
    attachments: List<AttachmentItem>,
    webSearchEnabled: Boolean,
    isStreaming: Boolean,
    isListening: Boolean,
    showPlusMenu: Boolean,
    styles: List<WritingStyle>,
    selectedStyleId: String,
    embedded: Boolean = false,
    placeholder: String = "Reply to Vesper…",
    onPromptChange: (String) -> Unit,
    onRemoveAttachment: (String) -> Unit,
    onTogglePlusMenu: () -> Unit,
    onPickFile: () -> Unit,
    onCapturePhoto: () -> Unit,
    onSelectStyle: (String) -> Unit,
    onToggleWeb: () -> Unit,
    onToggleMic: () -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val hasProcessing = attachments.any { it.processingStatus != null }
    val canSend = (prompt.isNotBlank() || attachments.isNotEmpty()) && !hasProcessing
    val cardShape = RoundedCornerShape(14.dp)
    val cardElevation = if (embedded) 3.dp else 0.dp

    Column(
        modifier = if (embedded) {
            Modifier.fillMaxWidth()
        } else {
            Modifier
                .fillMaxWidth()
                .background(palette.bgCanvas)
                .navigationBarsPadding()
                .imePadding()
        }
    ) {
        if (!embedded) {
            HorizontalDivider(color = palette.borderSubtle)
        }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = if (embedded) 0.dp else 12.dp)
                .padding(top = if (embedded) 0.dp else 10.dp, bottom = if (embedded) 0.dp else 8.dp)
        ) {
            val slashQuery = if (
                prompt.startsWith("/") && !prompt.contains(' ') && !prompt.contains('\n')
            ) prompt.drop(1).lowercase() else null
            if (slashQuery != null) {
                val slashCommands = listOf(
                    "new" to "Start a new chat",
                    "clear" to "Clear the composer and start fresh",
                    "incognito" to "Start a temporary chat"
                )
                val matches = slashCommands.filter { it.first.contains(slashQuery) }
                if (matches.isNotEmpty()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 8.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.bgElevated)
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(12.dp))
                            .padding(vertical = 6.dp)
                    ) {
                        Text(
                            text = "Commands",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textMuted,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp)
                        )
                        matches.forEach { (name, description) ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(role = Role.Button) { onPromptChange("/$name ") }
                                    .padding(horizontal = 14.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text(
                                    text = "/$name",
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.textPrimary
                                )
                                Text(
                                    text = description,
                                    fontSize = 12.sp,
                                    color = palette.textMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .shadow(cardElevation, cardShape, clip = false)
                    .clip(cardShape)
                    .background(palette.bgElevated)
                    .border(
                        width = 1.dp,
                        color = if (prompt.isNotBlank() || attachments.isNotEmpty()) {
                            palette.borderStrong
                        } else {
                            palette.borderSubtle
                        },
                        shape = cardShape
                    )
                    .padding(start = 14.dp, end = 12.dp, top = 13.dp, bottom = 10.dp)
            ) {
                if (attachments.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(bottom = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        attachments.forEach { att ->
                            AttachmentTile(
                                att = att,
                                onRemove = { onRemoveAttachment(att.id) },
                                size = 72.dp
                            )
                        }
                    }
                }

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 2.dp, vertical = 3.dp)
                ) {
                    if (prompt.isEmpty()) {
                        Text(
                            text = if (isStreaming) "Vesper is replying…" else placeholder,
                            color = palette.textMuted,
                            fontSize = 16.sp,
                            lineHeight = 23.sp
                        )
                    }
                    BasicTextField(
                        value = prompt,
                        onValueChange = onPromptChange,
                        textStyle = TextStyle(
                            color = palette.textPrimary,
                            fontSize = 16.sp,
                            lineHeight = 23.sp
                        ),
                        cursorBrush = SolidColor(palette.accent),
                        maxLines = 6,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box {
                        VesperIconButton(
                            icon = Icons.Rounded.Add,
                            contentDescription = "Attachments and tools",
                            onClick = onTogglePlusMenu,
                            size = 38.dp,
                            active = showPlusMenu,
                            background = if (showPlusMenu) palette.bgHover else palette.bgSurface,
                            tint = palette.textPrimary,
                            borderColor = if (showPlusMenu) palette.borderStrong else palette.borderSubtle
                        )
                        DropdownMenu(
                            expanded = showPlusMenu,
                            onDismissRequest = onTogglePlusMenu,
                            modifier = Modifier.background(palette.bgElevated)
                        ) {
                            DropdownMenuItem(
                                text = { Text("Photo or file", fontSize = 14.sp) },
                                leadingIcon = {
                                    Icon(
                                        Icons.Rounded.AttachFile,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                onClick = onPickFile
                            )
                            DropdownMenuItem(
                                text = { Text("Take a photo", fontSize = 14.sp) },
                                leadingIcon = {
                                    Icon(
                                        Icons.Rounded.CameraAlt,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                onClick = onCapturePhoto
                            )
                            HorizontalDivider(
                                color = palette.borderSubtle,
                                modifier = Modifier.padding(vertical = 4.dp)
                            )
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        text = if (webSearchEnabled) "Web search · On" else "Web search",
                                        fontSize = 14.sp
                                    )
                                },
                                leadingIcon = {
                                    Icon(
                                        Icons.Rounded.Language,
                                        contentDescription = null,
                                        tint = if (webSearchEnabled) palette.accent else palette.textSecondary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                trailingIcon = {
                                    if (webSearchEnabled) {
                                        Icon(
                                            Icons.Rounded.Check,
                                            contentDescription = null,
                                            tint = palette.accent,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                },
                                onClick = {
                                    onToggleWeb()
                                    onTogglePlusMenu()
                                }
                            )
                            HorizontalDivider(
                                color = palette.borderSubtle,
                                modifier = Modifier.padding(vertical = 4.dp)
                            )
                            Text(
                                text = "Writing style",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textMuted,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp)
                            )
                            styles.forEach { style ->
                                val isSelected = style.id == selectedStyleId
                                DropdownMenuItem(
                                    text = {
                                        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                            Text(
                                                text = style.name,
                                                fontSize = 14.sp,
                                                fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                                                color = if (isSelected) palette.accent else palette.textPrimary
                                            )
                                            if (style.description.isNotBlank()) {
                                                Text(
                                                    text = style.description,
                                                    fontSize = 11.5.sp,
                                                    color = palette.textMuted,
                                                    maxLines = 2,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }
                                    },
                                    leadingIcon = {
                                        if (isSelected) {
                                            Icon(
                                                Icons.Rounded.Check,
                                                contentDescription = null,
                                                tint = palette.accent,
                                                modifier = Modifier.size(17.dp)
                                            )
                                        }
                                    },
                                    onClick = {
                                        onSelectStyle(style.id)
                                        onTogglePlusMenu()
                                    }
                                )
                            }
                        }
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        VesperIconButton(
                            icon = if (isListening) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                            contentDescription = if (isListening) "Stop dictation" else "Voice dictation",
                            onClick = onToggleMic,
                            size = 38.dp,
                            background = Color.Transparent,
                            borderColor = Color.Transparent,
                            tint = if (isListening) palette.danger else palette.textSecondary
                        )

                        val sendShape = CircleShape
                        val sendBg = when {
                            isStreaming -> palette.textPrimary
                            canSend -> palette.accent
                            else -> palette.bgSurface
                        }
                        val sendBorder = if (isStreaming || canSend) Color.Transparent else palette.borderSubtle
                        val sendTint = when {
                            isStreaming -> palette.bgCanvas
                            canSend -> palette.onAccent
                            else -> palette.textMuted
                        }
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(sendShape)
                                .background(sendBg)
                                .border(
                                    width = 1.dp,
                                    color = sendBorder,
                                    shape = sendShape
                                )
                                .clickable(
                                    enabled = isStreaming || canSend,
                                    role = Role.Button
                                ) {
                                    if (isStreaming) onStop() else onSend()
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = if (isStreaming) Icons.Rounded.Stop else Icons.Rounded.ArrowUpward,
                                contentDescription = if (isStreaming) "Stop generating" else "Send message",
                                tint = sendTint,
                                modifier = Modifier.size(if (isStreaming) 17.dp else 19.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ComposerPill(
    icon: ImageVector,
    label: String,
    active: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    trailingChevron: Boolean = false
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = modifier
            .height(34.dp)
            .clip(shape)
            .background(if (active) palette.accentSoft else palette.bgSurface)
            .border(
                width = 1.dp,
                color = if (active) palette.accent.copy(alpha = 0.4f) else palette.borderSubtle,
                shape = shape
            )
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (active) palette.accent else palette.textSecondary,
            modifier = Modifier.size(15.dp)
        )
        Text(
            text = label,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.Medium,
            color = if (active) palette.accent else palette.textSecondary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false)
        )
        if (trailingChevron) {
            Icon(
                imageVector = Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = palette.textMuted,
                modifier = Modifier.size(14.dp)
            )
        }
    }
}

private fun formatRelativeTime(timestamp: Long): String {
    if (timestamp <= 0L) return ""
    val now = System.currentTimeMillis()
    val diff = now - timestamp
    return try {
        when {
            diff < 60_000L -> "now"
            diff < 3_600_000L -> "${diff / 60_000L}m"
            diff < 86_400_000L -> "${diff / 3_600_000L}h"
            diff < 7 * 86_400_000L -> "${diff / 86_400_000L}d"
            else -> SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(timestamp))
        }
    } catch (_: Throwable) {
        ""
    }
}
