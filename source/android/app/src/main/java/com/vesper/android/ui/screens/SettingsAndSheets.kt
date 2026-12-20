package com.vesper.android.ui.screens

import android.annotation.SuppressLint
import android.webkit.WebView
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BrightnessAuto
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.vesper.android.R
import com.vesper.android.model.AppSettings
import com.vesper.android.model.ArtifactItem
import com.vesper.android.model.CloudUserInfo
import com.vesper.android.model.MemoryItem
import com.vesper.android.model.ModelInfo
import com.vesper.android.model.Project
import com.vesper.android.model.ProviderConfigState
import com.vesper.android.network.AppUpdateInfo
import com.vesper.android.ui.components.DotLoader
import com.vesper.android.ui.components.EmptyState
import com.vesper.android.ui.components.PrimaryButton
import com.vesper.android.ui.components.SecondaryButton
import com.vesper.android.ui.components.SectionLabel
import com.vesper.android.ui.components.VesperCard
import com.vesper.android.ui.components.VesperIconButton
import com.vesper.android.ui.components.VesperMark
import com.vesper.android.ui.components.VesperTextField
import com.vesper.android.ui.theme.LocalVesperPalette
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ModelPickerSheet(
    providers: List<ProviderConfigState>,
    selectedProviderId: String,
    selectedModelId: String,
    refreshingProviderId: String?,
    refreshMessage: String?,
    onRefreshProvider: (String) -> Unit,
    onRefreshAll: () -> Unit,
    onSelect: (providerId: String, modelId: String) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalVesperPalette.current
    var query by remember { mutableStateOf("") }

    val groups = remember(providers, query) {
        val q = query.trim().lowercase()
        providers
            .filter { it.enabled }
            .sortedByDescending { it.hasKey || it.id == "ollama" }
            .mapNotNull { prov ->
                val providerMatches = q.isEmpty() ||
                    prov.name.lowercase().contains(q) ||
                    prov.id.lowercase().contains(q)
                val models = if (q.isEmpty() || providerMatches) prov.models
                else prov.models.filter {
                    it.shortName.lowercase().contains(q) || it.id.lowercase().contains(q)
                }
                if (providerMatches || models.isNotEmpty()) prov to models else null
            }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = palette.bgCanvas,
        contentColor = palette.textPrimary,
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Choose a model",
                        fontFamily = FontFamily.SansSerif,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 21.sp,
                        color = palette.textPrimary
                    )
                    Text(
                        text = "Switch models anytime during a chat",
                        fontSize = 12.sp,
                        color = palette.textMuted
                    )
                }
                RefreshAllButton(
                    refreshing = refreshingProviderId == "all",
                    enabled = refreshingProviderId == null,
                    onClick = onRefreshAll
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            VesperTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = "Search providers or models",
                leadingIcon = Icons.Rounded.Search,
                trailingIcon = if (query.isNotEmpty()) {
                    {
                        Box(
                            modifier = Modifier
                                .padding(end = 10.dp)
                                .size(24.dp)
                                .clip(CircleShape)
                                .clickable { query = "" },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = "Clear search",
                                tint = palette.textMuted,
                                modifier = Modifier.size(15.dp)
                            )
                        }
                    }
                } else null,
                modifier = Modifier.fillMaxWidth()
            )

            if (!refreshMessage.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = refreshMessage,
                    fontSize = 12.sp,
                    color = palette.accent,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.accentSoft)
                        .padding(horizontal = 11.dp, vertical = 8.dp)
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            if (groups.isEmpty()) {
                EmptyState(
                    icon = Icons.Rounded.Search,
                    title = "No models found",
                    subtitle = if (query.isBlank()) {
                        "Enable a provider and add an API key in Settings to get started."
                    } else {
                        "Try a different name, or clear the search."
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 220.dp)
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 470.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(bottom = 6.dp)
                ) {
                    groups.forEach { (prov, models) ->
                        val ready = prov.hasKey || prov.id == "ollama"
                        item(key = "hdr_${prov.id}") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 10.dp, bottom = 2.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = prov.name,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.textPrimary
                                    )
                                    Text(
                                        text = if (ready) "${prov.models.size} models available" else "Add an API key in Settings",
                                        fontSize = 11.sp,
                                        color = if (ready) palette.textMuted else palette.warning
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    StatusDot(color = if (ready) palette.success else palette.warning)
                                    if (ready) {
                                        Box(
                                            modifier = Modifier
                                                .size(28.dp)
                                                .clip(CircleShape)
                                                .clickable(enabled = refreshingProviderId == null) {
                                                    onRefreshProvider(prov.id)
                                                },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            if (refreshingProviderId == prov.id) {
                                                CircularProgressIndicator(
                                                    modifier = Modifier.size(13.dp),
                                                    strokeWidth = 1.8.dp,
                                                    color = palette.accent
                                                )
                                            } else {
                                                Icon(
                                                    Icons.Rounded.Refresh,
                                                    contentDescription = "Refresh ${prov.name}",
                                                    tint = palette.textMuted,
                                                    modifier = Modifier.size(15.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        if (models.isEmpty()) {
                            item(key = "empty_${prov.id}") {
                                Text(
                                    text = "No models loaded yet. Refresh to fetch the latest list.",
                                    fontSize = 12.sp,
                                    color = palette.textMuted,
                                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp)
                                )
                            }
                        }
                        models.forEach { model ->
                            item(key = "${prov.id}_${model.id}") {
                                ModelRow(
                                    model = model,
                                    active = prov.id == selectedProviderId && model.id == selectedModelId,
                                    onClick = {
                                        onSelect(prov.id, model.id)
                                        onDismiss()
                                    }
                                )
                            }
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@Composable
private fun ModelRow(
    model: ModelInfo,
    active: Boolean,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(14.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(if (active) palette.accentSoft else palette.bgSurface)
            .border(
                width = 1.dp,
                color = if (active) palette.accent.copy(alpha = 0.5f) else palette.borderSubtle,
                shape = shape
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 13.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = model.shortName,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = model.id,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
                color = palette.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        if (model.supportsThinking) {
            MiniTag(text = "Reasoning")
        }
        if (active) {
            Box(
                modifier = Modifier
                    .size(22.dp)
                    .clip(CircleShape)
                    .background(palette.accent),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.Check,
                    contentDescription = "Selected",
                    tint = palette.onAccent,
                    modifier = Modifier.size(13.dp)
                )
            }
        }
    }
}

@Composable
private fun MiniTag(text: String) {
    val palette = LocalVesperPalette.current
    Text(
        text = text,
        fontSize = 10.sp,
        fontWeight = FontWeight.Medium,
        color = palette.textSecondary,
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(palette.bgElevated)
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(999.dp))
            .padding(horizontal = 7.dp, vertical = 3.dp)
    )
}

@Composable
private fun StatusDot(color: Color, size: Int = 7) {
    Box(
        modifier = Modifier
            .size(size.dp)
            .clip(CircleShape)
            .background(color)
    )
}

@Composable
private fun RefreshAllButton(
    refreshing: Boolean,
    enabled: Boolean,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = Modifier
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        if (refreshing) {
            CircularProgressIndicator(
                modifier = Modifier.size(13.dp),
                strokeWidth = 1.8.dp,
                color = palette.accent
            )
            Text("Refreshing", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
        } else {
            Icon(
                Icons.Rounded.Refresh,
                contentDescription = null,
                tint = palette.textSecondary,
                modifier = Modifier.size(14.dp)
            )
            Text("Refresh all", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
        }
    }
}

@Composable
private fun VesperSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    enabled: Boolean = true
) {
    val palette = LocalVesperPalette.current
    Switch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        enabled = enabled,
        colors = SwitchDefaults.colors(
            checkedThumbColor = palette.onAccent,
            checkedTrackColor = palette.accent,
            checkedBorderColor = palette.accent,
            uncheckedThumbColor = palette.textSecondary,
            uncheckedTrackColor = palette.bgHover,
            uncheckedBorderColor = palette.borderStrong
        )
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsSheet(
    settings: AppSettings,
    providers: List<ProviderConfigState>,
    cloudUser: CloudUserInfo?,
    syncStatus: String,
    refreshingProviderId: String?,
    refreshMessage: String?,
    projects: List<Project>,
    memories: List<MemoryItem>,
    onThemeChange: (String) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onSaveProvider: (providerId: String, apiKey: String?, baseUrl: String?, enabled: Boolean) -> Unit,
    onAddCustomProvider: (name: String, baseUrl: String, apiFormat: String, apiKey: String?, defaultModelId: String?) -> Unit,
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
    onCheckForUpdate: () -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalVesperPalette.current
    var tab by remember { mutableStateOf("providers") }
    var editingProvider by remember { mutableStateOf<ProviderConfigState?>(null) }
    var addingCustom by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = palette.bgCanvas,
        contentColor = palette.textPrimary,
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.92f)
                .padding(horizontal = 18.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Settings",
                        fontFamily = FontFamily.SansSerif,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 22.sp,
                        color = palette.textPrimary
                    )
                    Text(
                        text = "Providers, preferences, and sync",
                        fontSize = 12.sp,
                        color = palette.textMuted
                    )
                }
                VesperIconButton(
                    icon = Icons.Rounded.Close,
                    contentDescription = "Close settings",
                    onClick = onDismiss,
                    size = 36.dp,
                    background = palette.bgSurface,
                    borderColor = palette.borderSubtle
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                listOf(
                    Triple("providers", "Providers", Icons.Rounded.Key),
                    Triple("general", "General", Icons.Rounded.Settings),
                    Triple("memory", "Memory & projects", Icons.Rounded.Psychology),
                    Triple("account", "Account", Icons.Rounded.Cloud),
                    Triple("about", "About", Icons.Rounded.Info)
                ).forEach { (id, label, icon) ->
                    SettingsTabPill(
                        label = label,
                        icon = icon,
                        selected = tab == id,
                        onClick = {
                            tab = id
                            editingProvider = null
                            addingCustom = false
                        }
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(bottom = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                when (tab) {
                    "providers" -> ProvidersTab(
                        providers = providers,
                        editingProvider = editingProvider,
                        addingCustom = addingCustom,
                        refreshingProviderId = refreshingProviderId,
                        refreshMessage = refreshMessage,
                        onEditProvider = {
                            addingCustom = false
                            editingProvider = it
                        },
                        onCloseEditor = { editingProvider = null },
                        onSaveProvider = onSaveProvider,
                        onRefreshProvider = onRefreshProvider,
                        onRefreshAllProviders = onRefreshAllProviders,
                        onToggleAddingCustom = { addingCustom = !addingCustom },
                        onAddCustomProvider = { name, url, format, key, model ->
                            onAddCustomProvider(name, url, format, key, model)
                            addingCustom = false
                        },
                        onDeleteCustomProvider = onDeleteCustomProvider
                    )

                    "general" -> GeneralTab(
                        settings = settings,
                        onThemeChange = onThemeChange,
                        onUpdateSettings = onUpdateSettings,
                        currentAppVersion = currentAppVersion,
                        appUpdateStatus = appUpdateStatus,
                        appUpdateInfo = appUpdateInfo,
                        appUpdateError = appUpdateError,
                        onCheckForUpdate = onCheckForUpdate
                    )

                    "memory" -> MemoryTab(
                        memories = memories,
                        projects = projects,
                        onAddMemory = onAddMemory,
                        onDeleteMemory = onDeleteMemory,
                        onCreateProject = onCreateProject,
                        onDeleteProject = onDeleteProject
                    )

                    "account" -> AccountTab(
                        settings = settings,
                        cloudUser = cloudUser,
                        syncStatus = syncStatus,
                        onUpdateSettings = onUpdateSettings,
                        onSyncNow = onSyncNow,
                        onOpenAuthGate = onOpenAuthGate,
                        onSignOut = onSignOut,
                        onRequestClearAll = { confirmClear = true }
                    )

                    "about" -> AboutTab(currentAppVersion = currentAppVersion)
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
        }
    }

    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            containerColor = palette.bgElevated,
            titleContentColor = palette.textPrimary,
            textContentColor = palette.textSecondary,
            shape = RoundedCornerShape(14.dp),
            title = {
                Text("Delete all local data?", fontWeight = FontWeight.SemiBold, fontSize = 17.sp)
            },
            text = {
                Text(
                    "This removes every conversation, project, memory, and saved API key from this device. This can't be undone.",
                    fontSize = 13.5.sp,
                    lineHeight = 20.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        confirmClear = false
                        onClearAll()
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.danger,
                        contentColor = Color.White
                    ),
                    elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp, pressedElevation = 0.dp)
                ) {
                    Text("Delete everything", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmClear = false }) {
                    Text("Cancel", fontSize = 13.sp, color = palette.textSecondary)
                }
            }
        )
    }
}

@Composable
private fun SettingsTabPill(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = Modifier
            .clip(shape)
            .background(if (selected) palette.textPrimary else palette.bgSurface)
            .border(
                width = 1.dp,
                color = if (selected) Color.Transparent else palette.borderSubtle,
                shape = shape
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) palette.bgCanvas else palette.textSecondary,
            modifier = Modifier.size(15.dp)
        )
        Text(
            text = label,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (selected) palette.bgCanvas else palette.textSecondary
        )
    }
}

@Composable
private fun AboutTab(currentAppVersion: String) {
    val palette = LocalVesperPalette.current
    val uriHandler = LocalUriHandler.current

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 6.dp, bottom = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "Version $currentAppVersion",
            fontFamily = FontFamily.Monospace,
            fontSize = 12.sp,
            color = palette.textMuted
        )
        Spacer(modifier = Modifier.height(3.dp))
        Text(
            text = "Released under the GNU GPL v3.0 or later",
            fontSize = 12.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center,
            modifier = Modifier.clickable {
                uriHandler.openUri("https://github.com/ZStudio-lab/Vesper/blob/main/LICENSE")
            }
        )

        Spacer(modifier = Modifier.height(18.dp))
        VesperMark(size = 44.dp, boxed = false)
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "Vesper",
            fontFamily = FontFamily.SansSerif,
            fontWeight = FontWeight.SemiBold,
            fontSize = 28.sp,
            lineHeight = 34.sp,
            color = palette.textPrimary
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = "OPEN-SOURCE AI WORKSPACE",
            fontFamily = FontFamily.Monospace,
            fontSize = 9.5.sp,
            letterSpacing = 1.8.sp,
            color = palette.textMuted
        )

        Spacer(modifier = Modifier.height(18.dp))
        Text(
            text = "Written by Zerith and the Vesper contributors.",
            fontSize = 13.sp,
            lineHeight = 19.sp,
            color = palette.textPrimary,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "Inspired by the open-source community and the tools that came before it.",
            fontSize = 12.5.sp,
            lineHeight = 19.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "First published in 2026",
            fontSize = 12.5.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = "zstudio-lab.github.io/Vesper",
            fontFamily = FontFamily.Monospace,
            fontSize = 12.sp,
            color = palette.accent,
            modifier = Modifier.clickable {
                uriHandler.openUri("https://zstudio-lab.github.io/Vesper/")
            }
        )

        Spacer(modifier = Modifier.height(14.dp))
        Text(
            text = "Vesper, the open-source AI workspace for Windows, Android, and the terminal.",
            fontSize = 12.sp,
            lineHeight = 18.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(5.dp))
        Text(
            text = "Free software under the GNU General Public License v3.0 or later. Free as in freedom.",
            fontSize = 12.sp,
            lineHeight = 18.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "Typeset in system sans-serif and monospace.",
            fontSize = 11.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(5.dp))
        Text(
            text = "Third-party notices & build documentation",
            fontSize = 11.5.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center,
            modifier = Modifier.clickable {
                uriHandler.openUri("https://github.com/ZStudio-lab/Vesper/blob/main/source/README.md")
            }
        )

        Spacer(modifier = Modifier.height(20.dp))
        Text(
            text = "BUILT WITH & INSPIRED BY",
            fontFamily = FontFamily.Monospace,
            fontSize = 9.5.sp,
            letterSpacing = 1.6.sp,
            color = palette.textMuted
        )
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            AboutCreditCard(
                modifier = Modifier.weight(1f),
                name = "OpenCode",
                role = "Coding agent & design inspiration",
                logoRes = R.drawable.ic_logo_opencode,
                onClick = { uriHandler.openUri("https://opencode.ai") }
            )
            AboutCreditCard(
                modifier = Modifier.weight(1f),
                name = "DeepSeek",
                role = "Reasoning models",
                logoRes = R.drawable.ic_logo_deepseek,
                onClick = { uriHandler.openUri("https://www.deepseek.com") }
            )
            AboutCreditCard(
                modifier = Modifier.weight(1f),
                name = "NVIDIA",
                role = "NIM inference & accelerated models",
                logoRes = R.drawable.ic_logo_nvidia,
                onClick = { uriHandler.openUri("https://www.nvidia.com") }
            )
        }

        Spacer(modifier = Modifier.height(18.dp))
        Text(
            text = "Software is better when it's built in the open.",
            fontFamily = FontFamily.SansSerif,
            fontSize = 13.5.sp,
            lineHeight = 20.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center
        )

        Spacer(modifier = Modifier.height(12.dp))
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            AboutPill(label = "GPL-3.0-or-later")
            AboutPill(label = "GitHub") {
                uriHandler.openUri("https://github.com/ZStudio-lab/Vesper")
            }
            AboutPill(label = "Source") {
                uriHandler.openUri("https://github.com/ZStudio-lab/Vesper/tree/main/source")
            }
        }

        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = "\u00A9 2026 Zerith \u00B7 Vesper contributors",
            fontSize = 11.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(4.dp))
        Image(
            painter = painterResource(id = R.drawable.ic_zerith_signature),
            contentDescription = "Zerith signature",
            colorFilter = ColorFilter.tint(palette.textSecondary),
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .width(132.dp)
                .height(89.dp)
        )
    }
}

@Composable
private fun AboutCreditCard(
    modifier: Modifier = Modifier,
    name: String,
    role: String,
    logoRes: Int,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier = modifier
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Image(
            painter = painterResource(id = logoRes),
            contentDescription = "$name logo",
            colorFilter = ColorFilter.tint(palette.textPrimary),
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .width(26.dp)
                .height(22.dp)
        )
        Text(
            text = name,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.textPrimary,
            maxLines = 1
        )
        Text(
            text = role,
            fontSize = 9.5.sp,
            lineHeight = 11.5.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center
        )
    }
}

@Composable
private fun AboutPill(
    label: String,
    onClick: (() -> Unit)? = null
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(999.dp)
    Box(
        modifier = Modifier
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Text(
            text = label,
            fontFamily = FontFamily.Monospace,
            fontSize = 10.sp,
            color = palette.textSecondary
        )
    }
}

@Composable
private fun ProvidersTab(
    providers: List<ProviderConfigState>,
    editingProvider: ProviderConfigState?,
    addingCustom: Boolean,
    refreshingProviderId: String?,
    refreshMessage: String?,
    onEditProvider: (ProviderConfigState) -> Unit,
    onCloseEditor: () -> Unit,
    onSaveProvider: (String, String?, String?, Boolean) -> Unit,
    onRefreshProvider: (String) -> Unit,
    onRefreshAllProviders: () -> Unit,
    onToggleAddingCustom: () -> Unit,
    onAddCustomProvider: (String, String, String, String?, String?) -> Unit,
    onDeleteCustomProvider: (String) -> Unit
) {
    val palette = LocalVesperPalette.current

    if (editingProvider != null) {
        val prov = editingProvider
        var keyDraft by remember(prov.id) { mutableStateOf("") }
        var urlDraft by remember(prov.id) { mutableStateOf(prov.baseUrl) }
        var enabledDraft by remember(prov.id) { mutableStateOf(prov.enabled) }

        VesperCard(
            modifier = Modifier.fillMaxWidth(),
            background = palette.bgSurface,
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(palette.accentSoft),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = prov.name.take(1).uppercase(),
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        color = palette.accent
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = prov.name,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 16.sp,
                        color = palette.textPrimary
                    )
                    Text(
                        text = if (prov.hasKey) "Key saved · ${prov.keyPreview}" else "No API key saved",
                        fontSize = 11.5.sp,
                        color = if (prov.hasKey) palette.success else palette.warning
                    )
                }
            }

            if (prov.id != "ollama") {
                VesperTextField(
                    value = keyDraft,
                    onValueChange = { keyDraft = it },
                    label = if (prov.hasKey) "Replace API key" else "API key",
                    placeholder = "Paste your key",
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth()
                )
            }
            VesperTextField(
                value = urlDraft,
                onValueChange = { urlDraft = it },
                label = "Base URL",
                placeholder = "https://…",
                modifier = Modifier.fillMaxWidth()
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.bgElevated)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Enable provider",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = palette.textPrimary
                    )
                    Text(
                        text = "Show this provider's models when picking a model",
                        fontSize = 11.5.sp,
                        color = palette.textMuted
                    )
                }
                Spacer(modifier = Modifier.width(10.dp))
                VesperSwitch(checked = enabledDraft, onCheckedChange = { enabledDraft = it })
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(
                    Icons.Rounded.Shield,
                    contentDescription = null,
                    tint = palette.textMuted,
                    modifier = Modifier.size(13.dp)
                )
                Text(
                    text = "Keys are encrypted on-device with Android Keystore",
                    fontSize = 11.sp,
                    color = palette.textMuted
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(
                    text = "Cancel",
                    onClick = onCloseEditor,
                    modifier = Modifier.weight(1f),
                    minHeight = 44.dp
                )
                PrimaryButton(
                    text = "Save & refresh",
                    onClick = {
                        onSaveProvider(
                            prov.id,
                            keyDraft.takeIf { it.isNotBlank() },
                            urlDraft,
                            enabledDraft
                        )
                        onRefreshProvider(prov.id)
                        onCloseEditor()
                    },
                    modifier = Modifier.weight(1f),
                    minHeight = 44.dp
                )
            }
        }
        return
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = refreshMessage ?: "Tap a provider to manage its key and connection",
            fontSize = 12.sp,
            color = if (refreshMessage != null) palette.accent else palette.textMuted,
            modifier = Modifier
                .weight(1f)
                .padding(end = 8.dp)
        )
        RefreshAllButton(
            refreshing = refreshingProviderId == "all",
            enabled = refreshingProviderId == null,
            onClick = onRefreshAllProviders
        )
    }

    val namedProviders = remember(providers) {
        providers
            .filterNot { it.isCustom || it.id == "custom-openai" || it.id == "custom-anthropic" }
            .sortedByDescending { it.hasKey || it.id == "ollama" }
    }
    val customProviders = remember(providers) {
        providers.filter { it.isCustom || it.id == "custom-openai" || it.id == "custom-anthropic" }
    }

    SectionLabel("Built-in providers", modifier = Modifier.padding(start = 2.dp, top = 2.dp))
    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
        namedProviders.forEach { prov ->
            ProviderRow(
                provider = prov,
                onClick = { onEditProvider(prov) }
            )
        }
    }

    Spacer(modifier = Modifier.height(4.dp))

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        SectionLabel("Custom providers", modifier = Modifier.padding(start = 2.dp))
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(999.dp))
                .background(palette.bgSurface)
                .border(1.dp, palette.borderSubtle, RoundedCornerShape(999.dp))
                .clickable(onClick = onToggleAddingCustom)
                .padding(horizontal = 11.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Icon(
                imageVector = if (addingCustom) Icons.Rounded.Close else Icons.Rounded.Add,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(14.dp)
            )
            Text(
                text = if (addingCustom) "Cancel" else "Add custom",
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = palette.textPrimary
            )
        }
    }

    if (addingCustom) {
        var cName by remember { mutableStateOf("") }
        var cUrl by remember { mutableStateOf("http://127.0.0.1:1234/v1") }
        var cFormat by remember { mutableStateOf("openai") }
        var cKey by remember { mutableStateOf("") }
        var cModel by remember { mutableStateOf("") }

        VesperCard(
            modifier = Modifier.fillMaxWidth(),
            background = palette.bgSurface,
            borderColor = palette.accent.copy(alpha = 0.4f),
            contentPadding = PaddingValues(15.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "New custom provider",
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.5.sp,
                color = palette.textPrimary
            )
            VesperTextField(
                value = cName,
                onValueChange = { cName = it },
                label = "Name",
                placeholder = "e.g. LM Studio, Proxy",
                modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FormatPill(
                    text = "OpenAI format",
                    selected = cFormat == "openai",
                    onClick = { cFormat = "openai" },
                    modifier = Modifier.weight(1f)
                )
                FormatPill(
                    text = "Anthropic format",
                    selected = cFormat == "anthropic",
                    onClick = { cFormat = "anthropic" },
                    modifier = Modifier.weight(1f)
                )
            }
            VesperTextField(
                value = cUrl,
                onValueChange = { cUrl = it },
                label = "Base URL",
                modifier = Modifier.fillMaxWidth()
            )
            VesperTextField(
                value = cKey,
                onValueChange = { cKey = it },
                label = "API key (optional)",
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth()
            )
            VesperTextField(
                value = cModel,
                onValueChange = { cModel = it },
                label = "Default model ID (optional)",
                modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(
                    text = "Cancel",
                    onClick = onToggleAddingCustom,
                    modifier = Modifier.weight(1f),
                    minHeight = 44.dp
                )
                PrimaryButton(
                    text = "Add provider",
                    onClick = {
                        onAddCustomProvider(
                            cName,
                            cUrl,
                            cFormat,
                            cKey.ifBlank { null },
                            cModel.ifBlank { null }
                        )
                    },
                    enabled = cName.isNotBlank() && cUrl.isNotBlank(),
                    modifier = Modifier.weight(1f),
                    minHeight = 44.dp
                )
            }
        }
    }

    if (customProviders.isEmpty() && !addingCustom) {
        VesperCard(
            modifier = Modifier.fillMaxWidth(),
            background = palette.bgSurface,
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text(
                text = "No custom providers yet",
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium,
                color = palette.textPrimary
            )
            Text(
                text = "Connect a local model server or any OpenAI / Anthropic compatible endpoint.",
                fontSize = 12.sp,
                lineHeight = 17.sp,
                color = palette.textMuted
            )
        }
    } else if (customProviders.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            customProviders.forEach { prov ->
                ProviderRow(
                    provider = prov,
                    onClick = { onEditProvider(prov) },
                    trailingDelete = if (prov.isCustom) {
                        { onDeleteCustomProvider(prov.id) }
                    } else null
                )
            }
        }
    }
}

@Composable
private fun ProviderRow(
    provider: ProviderConfigState,
    onClick: () -> Unit,
    trailingDelete: (() -> Unit)? = null
) {
    val palette = LocalVesperPalette.current
    val ready = provider.hasKey || provider.id == "ollama"
    val shape = RoundedCornerShape(14.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable(onClick = onClick)
            .padding(start = 12.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (ready) palette.accentSoft else palette.bgElevated)
                .border(1.dp, palette.borderSubtle, RoundedCornerShape(10.dp)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = provider.name.take(1).uppercase(),
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                color = if (ready) palette.accent else palette.textSecondary
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = provider.name,
                fontWeight = FontWeight.Medium,
                fontSize = 13.5.sp,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                StatusDot(color = if (ready) palette.success else palette.textMuted.copy(alpha = 0.5f), size = 6)
                Text(
                    text = when {
                        ready && provider.isCustom -> "${if (provider.apiFormat == "anthropic") "Anthropic" else "OpenAI"} · ${provider.models.size} models"
                        ready -> "Ready · ${provider.models.size} models"
                        provider.isCustom -> "Tap to configure"
                        else -> "Tap to add API key"
                    },
                    fontSize = 11.5.sp,
                    color = if (ready) palette.textMuted else palette.warning,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        if (trailingDelete != null) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .clip(CircleShape)
                    .clickable(onClick = trailingDelete),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.DeleteOutline,
                    contentDescription = "Delete ${provider.name}",
                    tint = palette.textMuted,
                    modifier = Modifier.size(17.dp)
                )
            }
        }
        Icon(
            Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = palette.textMuted,
            modifier = Modifier
                .padding(end = 2.dp)
                .size(18.dp)
        )
    }
}

@Composable
private fun FormatPill(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(11.dp)
    Box(
        modifier = modifier
            .clip(shape)
            .background(if (selected) palette.accentSoft else palette.bgElevated)
            .border(
                1.dp,
                if (selected) palette.accent.copy(alpha = 0.5f) else palette.borderSubtle,
                shape
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 9.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = text,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.textSecondary,
            maxLines = 1
        )
    }
}

@Composable
private fun GeneralTab(
    settings: AppSettings,
    onThemeChange: (String) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    currentAppVersion: String,
    appUpdateStatus: String,
    appUpdateInfo: AppUpdateInfo?,
    appUpdateError: String?,
    onCheckForUpdate: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val uriHandler = LocalUriHandler.current
    var nameDraft by remember(settings.userName) { mutableStateOf(settings.userName) }
    var instDraft by remember(settings.customInstructions) { mutableStateOf(settings.customInstructions) }
    var langDraft by remember(settings.language) { mutableStateOf(settings.language) }
    var savedNotice by remember { mutableStateOf(false) }

    LaunchedEffect(savedNotice) {
        if (savedNotice) {
            delay(1600)
            savedNotice = false
        }
    }

    SectionLabel("Appearance", modifier = Modifier.padding(start = 2.dp, top = 2.dp))
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        listOf(
            Triple("system", "System", Icons.Rounded.BrightnessAuto),
            Triple("light", "Light", Icons.Rounded.LightMode),
            Triple("dark", "Dark", Icons.Rounded.DarkMode)
        ).forEach { (id, label, icon) ->
            ThemeOption(
                label = label,
                icon = icon,
                selected = settings.theme == id,
                onClick = { onThemeChange(id) },
                modifier = Modifier.weight(1f)
            )
        }
    }

    Spacer(modifier = Modifier.height(4.dp))
    SectionLabel("Profile & behavior", modifier = Modifier.padding(start = 2.dp))
    VesperCard(
        modifier = Modifier.fillMaxWidth(),
        background = palette.bgSurface,
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        VesperTextField(
            value = nameDraft,
            onValueChange = { nameDraft = it },
            label = "Your name",
            placeholder = "How Vesper addresses you",
            modifier = Modifier.fillMaxWidth()
        )
        VesperTextField(
            value = langDraft,
            onValueChange = { langDraft = it },
            label = "Response language",
            placeholder = "e.g. English",
            modifier = Modifier.fillMaxWidth()
        )
        VesperTextField(
            value = instDraft,
            onValueChange = { instDraft = it },
            label = "Custom instructions",
            placeholder = "Tone, formatting, or context Vesper should always keep in mind",
            singleLine = false,
            minLines = 3,
            maxLines = 6,
            modifier = Modifier.fillMaxWidth()
        )
        PrimaryButton(
            text = if (savedNotice) "Saved" else "Save preferences",
            icon = if (savedNotice) Icons.Rounded.Check else null,
            onClick = {
                onUpdateSettings {
                    it.copy(
                        userName = nameDraft.ifBlank { "Creator" },
                        language = langDraft.ifBlank { "English" },
                        customInstructions = instDraft
                    )
                }
                savedNotice = true
            },
            modifier = Modifier.fillMaxWidth(),
            minHeight = 44.dp
        )
    }

    Spacer(modifier = Modifier.height(4.dp))
    SectionLabel("Updates", modifier = Modifier.padding(start = 2.dp))
    VesperCard(
        modifier = Modifier.fillMaxWidth(),
        background = palette.bgSurface,
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Vesper for Android",
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary
                )
                Text(
                    text = "Version $currentAppVersion",
                    fontSize = 12.sp,
                    color = palette.textMuted
                )
            }
            val checking = appUpdateStatus == "checking"
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.bgElevated)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(12.dp))
                    .clickable(enabled = !checking) { onCheckForUpdate() }
                    .padding(horizontal = 13.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                if (checking) {
                    DotLoader(dots = 3, size = 15.dp)
                }
                Text(
                    text = if (checking) "Checking" else "Check for update",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = if (checking) palette.textMuted else palette.textPrimary
                )
            }
        }

        when (appUpdateStatus) {
            "checking" -> Text(
                text = "Checking GitHub for the latest Android release…",
                fontSize = 12.sp,
                color = palette.textSecondary
            )
            "uptodate" -> Text(
                text = "You're up to date.",
                fontSize = 12.sp,
                color = palette.textSecondary
            )
            "available" -> {
                val version = appUpdateInfo?.version
                val url = appUpdateInfo?.downloadUrl ?: appUpdateInfo?.releaseUrl
                Text(
                    text = if (version != null) "Vesper $version is available." else "A new release is available.",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent
                )
                if (url != null) {
                    PrimaryButton(
                        text = if (appUpdateInfo?.downloadUrl != null) "Download latest release" else "Open release page",
                        onClick = { runCatching { uriHandler.openUri(url) } },
                        modifier = Modifier.fillMaxWidth(),
                        minHeight = 42.dp
                    )
                }
            }
            "error" -> Text(
                text = appUpdateError ?: "Could not check for updates.",
                fontSize = 12.sp,
                color = palette.danger
            )
            else -> Text(
                text = "Check GitHub for the latest release.",
                fontSize = 12.sp,
                color = palette.textMuted
            )
        }
    }
}

@Composable
private fun ThemeOption(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(13.dp)
    Column(
        modifier = modifier
            .clip(shape)
            .background(if (selected) palette.accentSoft else palette.bgSurface)
            .border(
                1.dp,
                if (selected) palette.accent.copy(alpha = 0.5f) else palette.borderSubtle,
                shape
            )
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) palette.accent else palette.textSecondary,
            modifier = Modifier.size(19.dp)
        )
        Text(
            text = label,
            fontSize = 12.5.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.textSecondary
        )
    }
}

@Composable
private fun MemoryTab(
    memories: List<MemoryItem>,
    projects: List<Project>,
    onAddMemory: (String) -> Unit,
    onDeleteMemory: (String) -> Unit,
    onCreateProject: (String, String, String) -> Unit,
    onDeleteProject: (String) -> Unit
) {
    val palette = LocalVesperPalette.current
    var memDraft by remember { mutableStateOf("") }
    var projName by remember { mutableStateOf("") }
    var projPrompt by remember { mutableStateOf("") }

    SectionLabel("Memory", modifier = Modifier.padding(start = 2.dp, top = 2.dp))
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        VesperTextField(
            value = memDraft,
            onValueChange = { memDraft = it },
            placeholder = "Add a memory note…",
            modifier = Modifier.weight(1f)
        )
        VesperIconButton(
            icon = Icons.Rounded.Add,
            contentDescription = "Add memory",
            onClick = {
                if (memDraft.isNotBlank()) {
                    onAddMemory(memDraft)
                    memDraft = ""
                }
            },
            size = 42.dp,
            active = memDraft.isNotBlank(),
            background = if (memDraft.isNotBlank()) palette.accent else palette.bgSurface,
            tint = if (memDraft.isNotBlank()) palette.onAccent else palette.textMuted,
            borderColor = if (memDraft.isNotBlank()) palette.accent else palette.borderSubtle
        )
    }

    if (memories.isEmpty()) {
        Text(
            text = "No memories yet. Save facts, preferences, or context you want Vesper to remember.",
            fontSize = 12.sp,
            lineHeight = 17.sp,
            color = palette.textMuted,
            modifier = Modifier.padding(horizontal = 2.dp, vertical = 4.dp)
        )
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            memories.forEach { memory ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(13.dp))
                        .background(palette.bgSurface)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(13.dp))
                        .padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        Icons.Rounded.Psychology,
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = memory.content,
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .clickable { onDeleteMemory(memory.id) },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Rounded.DeleteOutline,
                            contentDescription = "Delete memory",
                            tint = palette.textMuted,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
            }
        }
    }

    Spacer(modifier = Modifier.height(6.dp))
    SectionLabel("Projects", modifier = Modifier.padding(start = 2.dp))
    VesperCard(
        modifier = Modifier.fillMaxWidth(),
        background = palette.bgSurface,
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        VesperTextField(
            value = projName,
            onValueChange = { projName = it },
            label = "Project name",
            placeholder = "e.g. Mobile redesign",
            modifier = Modifier.fillMaxWidth()
        )
        VesperTextField(
            value = projPrompt,
            onValueChange = { projPrompt = it },
            label = "Project instructions",
            placeholder = "Shared context and rules for every chat in this project",
            singleLine = false,
            minLines = 2,
            maxLines = 5,
            modifier = Modifier.fillMaxWidth()
        )
        SecondaryButton(
            text = "Create project",
            icon = Icons.Rounded.Add,
            onClick = {
                if (projName.isNotBlank()) {
                    onCreateProject(projName, "", projPrompt)
                    projName = ""
                    projPrompt = ""
                }
            },
            enabled = projName.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
            minHeight = 44.dp
        )
    }

    if (projects.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            projects.forEach { project ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(13.dp))
                        .background(palette.bgSurface)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(13.dp))
                        .padding(start = 10.dp, end = 4.dp, top = 10.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.bgElevated),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Rounded.Folder,
                            contentDescription = null,
                            tint = palette.accent,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = project.name,
                            fontWeight = FontWeight.Medium,
                            fontSize = 13.5.sp,
                            color = palette.textPrimary
                        )
                        if (project.systemPrompt.isNotBlank()) {
                            Text(
                                text = project.systemPrompt,
                                fontSize = 11.5.sp,
                                color = palette.textMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .clickable { onDeleteProject(project.id) },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Rounded.DeleteOutline,
                            contentDescription = "Delete project",
                            tint = palette.textMuted,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AccountTab(
    settings: AppSettings,
    cloudUser: CloudUserInfo?,
    syncStatus: String,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onSyncNow: () -> Unit,
    onOpenAuthGate: () -> Unit,
    onSignOut: () -> Unit,
    onRequestClearAll: () -> Unit
) {
    val palette = LocalVesperPalette.current

    if (cloudUser != null) {
        val displayName = cloudUser.displayName?.takeIf { it.isNotBlank() } ?: "GitHub user"
        val statusLabel = when (syncStatus) {
            "syncing" -> "Syncing with your private Gist…"
            "synced" -> "Synced with your private Gist"
            "error" -> "Last sync failed — check your connection"
            else -> "Connected · sync is idle"
        }
        val statusColor = when (syncStatus) {
            "syncing" -> palette.warning
            "error" -> palette.danger
            "synced" -> palette.success
            else -> palette.textMuted
        }

        VesperCard(
            modifier = Modifier.fillMaxWidth(),
            background = palette.bgSurface,
            contentPadding = PaddingValues(15.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(11.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(palette.accentSoft),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = displayName.trim().take(1).uppercase().ifBlank { "V" },
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = displayName,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (!cloudUser.email.isNullOrBlank()) {
                        Text(
                            text = cloudUser.email,
                            fontSize = 12.sp,
                            color = palette.textMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(11.dp))
                    .background(palette.bgElevated)
                    .padding(horizontal = 11.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                StatusDot(color = statusColor)
                Text(
                    text = statusLabel,
                    fontSize = 12.sp,
                    color = palette.textSecondary,
                    modifier = Modifier.weight(1f)
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton(
                    text = "Sync now",
                    icon = Icons.Rounded.Sync,
                    onClick = onSyncNow,
                    enabled = syncStatus != "syncing",
                    modifier = Modifier.weight(1f),
                    minHeight = 44.dp
                )
                SecondaryButton(
                    text = "Sign out",
                    onClick = onSignOut,
                    modifier = Modifier.weight(1f),
                    minHeight = 44.dp
                )
            }

            HorizontalDivider(color = palette.borderSubtle)

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                    Text(
                        text = "Sync API keys & providers",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = palette.textPrimary
                    )
                    Text(
                        text = "AES-256-GCM encrypted inside your private GitHub Gist",
                        fontSize = 11.5.sp,
                        lineHeight = 16.sp,
                        color = palette.textMuted
                    )
                }
                VesperSwitch(
                    checked = settings.syncApiKeys,
                    onCheckedChange = { checked ->
                        onUpdateSettings { it.copy(syncApiKeys = checked) }
                    }
                )
            }
        }
    } else {
        VesperCard(
            modifier = Modifier.fillMaxWidth(),
            background = palette.bgSurface,
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(11.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.accentSoft),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Rounded.Cloud,
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(20.dp)
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Local BYOK mode",
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp,
                        color = palette.textPrimary
                    )
                    Text(
                        text = "Your keys and chats stay on this device.",
                        fontSize = 12.sp,
                        color = palette.textMuted
                    )
                }
            }
            Text(
                text = "Sign in with GitHub to sync conversations, projects, memories, and encrypted API keys privately through a GitHub Gist.",
                fontSize = 12.5.sp,
                lineHeight = 19.sp,
                color = palette.textSecondary
            )
            PrimaryButton(
                text = "Sign in with GitHub",
                onClick = onOpenAuthGate,
                modifier = Modifier.fillMaxWidth(),
                minHeight = 44.dp
            )
        }
    }

    Spacer(modifier = Modifier.height(6.dp))
    SectionLabel("Danger zone", modifier = Modifier.padding(start = 2.dp))
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(palette.bgSurface)
            .border(1.dp, palette.danger.copy(alpha = 0.28f), RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text(
            text = "Delete all local conversations and API keys",
            fontSize = 13.5.sp,
            fontWeight = FontWeight.Medium,
            color = palette.textPrimary
        )
        Text(
            text = "Removes chats, projects, memories, and saved keys from this device only.",
            fontSize = 12.sp,
            lineHeight = 17.sp,
            color = palette.textMuted
        )
        SecondaryButton(
            text = "Delete local data",
            onClick = onRequestClearAll,
            contentColor = palette.danger,
            borderColor = palette.danger.copy(alpha = 0.4f),
            modifier = Modifier.fillMaxWidth(),
            minHeight = 42.dp
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArtifactViewerSheet(
    artifact: ArtifactItem,
    onDismiss: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val clipboard = LocalClipboardManager.current
    val previewable = artifact.type == "html" || artifact.type == "svg"
    var showCode by remember(artifact.id) { mutableStateOf(!previewable) }
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1600)
            copied = false
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = palette.bgCanvas,
        contentColor = palette.textPrimary,
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.88f)
                .padding(horizontal = 16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = artifact.title,
                        fontFamily = FontFamily.SansSerif,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 17.sp,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = artifact.type.uppercase(),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.8.sp,
                        color = palette.textMuted
                    )
                }
                VesperIconButton(
                    icon = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                    contentDescription = if (copied) "Copied" else "Copy artifact",
                    onClick = {
                        clipboard.setText(AnnotatedString(artifact.content))
                        copied = true
                    },
                    size = 36.dp,
                    background = palette.bgSurface,
                    tint = if (copied) palette.success else palette.textSecondary,
                    borderColor = palette.borderSubtle
                )
                VesperIconButton(
                    icon = Icons.Rounded.Close,
                    contentDescription = "Close artifact",
                    onClick = onDismiss,
                    size = 36.dp,
                    background = palette.bgSurface,
                    borderColor = palette.borderSubtle
                )
            }

            if (previewable) {
                Spacer(modifier = Modifier.height(10.dp))
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.bgSurface)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(999.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    ArtifactTogglePill(
                        label = "Preview",
                        icon = Icons.Rounded.Search,
                        selected = !showCode,
                        onClick = { showCode = false }
                    )
                    ArtifactTogglePill(
                        label = "Code",
                        icon = Icons.Rounded.Code,
                        selected = showCode,
                        onClick = { showCode = true }
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(16.dp))
                    .background(palette.codeBg)
            ) {
                if (showCode) {
                    SelectionContainer {
                        Text(
                            text = artifact.content,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 12.5.sp,
                            lineHeight = 19.sp,
                            color = palette.textPrimary,
                            modifier = Modifier
                                .fillMaxSize()
                                .verticalScroll(rememberScrollState())
                                .padding(14.dp)
                        )
                    }
                } else {
                    key(artifact.id, artifact.content) {
                        AndroidView(
                            factory = { ctx ->
                                WebView(ctx).apply {
                                    setBackgroundColor(android.graphics.Color.WHITE)
                                    settings.javaScriptEnabled = true
                                    settings.allowFileAccess = false
                                    settings.allowContentAccess = false
                                    loadDataWithBaseURL(null, artifact.content, "text/html", "utf-8", null)
                                }
                            },
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@Composable
private fun ArtifactTogglePill(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = Modifier
            .clip(shape)
            .background(if (selected) palette.textPrimary else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) palette.bgCanvas else palette.textSecondary,
            modifier = Modifier.size(14.dp)
        )
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (selected) palette.bgCanvas else palette.textSecondary
        )
    }
}
