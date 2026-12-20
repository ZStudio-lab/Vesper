package com.vesper.android.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.model.ArtifactItem
import com.vesper.android.model.ChatMessage
import com.vesper.android.model.WebCitation
import com.vesper.android.ui.theme.LocalVesperPalette
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ChatMessageRow(
    message: ChatMessage,
    isStreaming: Boolean,
    streamError: String? = null,
    onSpeak: () -> Unit,
    onRegenerate: () -> Unit,
    onOpenArtifact: (ArtifactItem) -> Unit
) {
    if (message.role == "user") {
        UserMessageRow(message)
    } else {
        AssistantMessageRow(
            message = message,
            isStreaming = isStreaming,
            streamError = streamError,
            onSpeak = onSpeak,
            onRegenerate = onRegenerate,
            onOpenArtifact = onOpenArtifact
        )
    }
}

@Composable
private fun UserMessageRow(message: ChatMessage) {
    val palette = LocalVesperPalette.current
    val cardShape = RoundedCornerShape(12.dp)
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top
    ) {
        Text(
            text = "YOU",
            fontFamily = FontFamily.Monospace,
            fontSize = 9.sp,
            fontWeight = FontWeight.Medium,
            letterSpacing = 0.9.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .width(34.dp)
                .padding(top = 15.dp)
        )
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            if (message.attachments.isNotEmpty()) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .horizontalScroll(rememberScrollState())
                        .padding(bottom = 2.dp)
                ) {
                    message.attachments.forEach { att ->
                        AttachmentTile(att = att, onRemove = null, size = 78.dp)
                    }
                }
            }
            if (message.content.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(cardShape)
                        .background(palette.bgUserBubble)
                        .border(1.dp, palette.borderSubtle, cardShape)
                        .padding(horizontal = 14.dp, vertical = 11.dp)
                ) {
                    SelectionContainer {
                        Text(
                            text = message.content,
                            fontSize = 15.sp,
                            lineHeight = 22.sp,
                            color = palette.textPrimary
                        )
                    }
                }
            }
            Text(
                text = formatMessageTime(message.createdAt),
                fontFamily = FontFamily.Monospace,
                fontSize = 10.sp,
                color = palette.textMuted,
                modifier = Modifier.padding(start = 2.dp)
            )
        }
    }
}

@Composable
private fun AssistantMessageRow(
    message: ChatMessage,
    isStreaming: Boolean,
    streamError: String?,
    onSpeak: () -> Unit,
    onRegenerate: () -> Unit,
    onOpenArtifact: (ArtifactItem) -> Unit
) {
    val palette = LocalVesperPalette.current
    val content = message.content
    val isErrorContent = content.trimStart().startsWith("Error:")

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top
    ) {
        // Role gutter: boxed Vesper mark + label
        Column(
            modifier = Modifier.width(34.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Box(
                modifier = Modifier
                    .padding(top = 1.dp)
                    .size(26.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(palette.bgElevated)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp)),
                contentAlignment = Alignment.Center
            ) {
                if (isStreaming && content.isBlank()) {
                    DotLoader(dots = 3, size = 20.dp)
                } else {
                    VesperMark(size = 14.dp)
                }
            }
            Text(
                text = "VESPER",
                fontFamily = FontFamily.Monospace,
                fontSize = 8.sp,
                fontWeight = FontWeight.Medium,
                letterSpacing = 0.8.sp,
                color = palette.textMuted
            )
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (!message.thinking.isNullOrBlank()) {
                ThinkingCard(
                    thinking = message.thinking,
                    durationMs = message.thinkingDurationMs,
                    live = isStreaming && content.isBlank()
                )
            }

            if (message.citations.isNotEmpty()) {
                CitationsCard(citations = message.citations)
            }

            when {
                content.isNotBlank() && isErrorContent -> {
                    ErrorCard(
                        detail = content.trimStart().removePrefix("Error:").trim()
                            .ifBlank { "The request could not be completed." },
                        onRetry = onRegenerate
                    )
                }
                content.isNotBlank() -> {
                    MarkdownView(markdown = content)
                }
                isStreaming -> {
                    ThinkingStatusRow(
                        text = if (!message.thinking.isNullOrBlank()) "Writing response…" else "Thinking…"
                    )
                }
            }

            if (!isStreaming && !isErrorContent && !streamError.isNullOrBlank()) {
                ErrorBanner(detail = streamError, onRetry = onRegenerate)
            }

            message.artifacts.forEach { artifact ->
                ArtifactCard(artifact = artifact, onClick = { onOpenArtifact(artifact) })
            }

            if (!isStreaming && content.isNotBlank() && !isErrorContent) {
                MessageActionRow(
                    content = content,
                    createdAt = message.createdAt,
                    onSpeak = onSpeak,
                    onRegenerate = onRegenerate
                )
            }
        }
    }
}

@Composable
private fun ThinkingCard(
    thinking: String,
    durationMs: Long?,
    live: Boolean
) {
    val palette = LocalVesperPalette.current
    var expanded by remember { mutableStateOf(false) }
    val label = if (live || durationMs == null) {
        "Thinking…"
    } else {
        val secs = (durationMs / 1000L).coerceAtLeast(1L)
        "Thought for ${secs}s"
    }
    val shape = RoundedCornerShape(12.dp)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable { expanded = !expanded }
            .padding(horizontal = 12.dp, vertical = 9.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                Icon(
                    Icons.Rounded.Psychology,
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(15.dp)
                )
                Text(
                    text = label,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textSecondary
                )
            }
            Icon(
                if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = if (expanded) "Collapse thinking" else "Expand thinking",
                tint = palette.textMuted,
                modifier = Modifier.size(17.dp)
            )
        }
        AnimatedVisibility(visible = expanded) {
            Text(
                text = thinking,
                fontSize = 12.5.sp,
                lineHeight = 19.sp,
                color = palette.textSecondary,
                modifier = Modifier.padding(top = 8.dp)
            )
        }
    }
}

@Composable
private fun CitationsCard(citations: List<WebCitation>) {
    val palette = LocalVesperPalette.current
    val uriHandler = LocalUriHandler.current
    var expanded by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(12.dp)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .padding(horizontal = 12.dp, vertical = 9.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { expanded = !expanded },
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                Icon(
                    Icons.Rounded.Language,
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(15.dp)
                )
                Text(
                    text = "Sources · ${citations.size}",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textSecondary
                )
            }
            Icon(
                if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = if (expanded) "Hide sources" else "Show sources",
                tint = palette.textMuted,
                modifier = Modifier.size(17.dp)
            )
        }
        AnimatedVisibility(visible = expanded) {
            Column(
                modifier = Modifier.padding(top = 9.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                citations.forEach { cite ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.bgElevated)
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(10.dp))
                            .clickable {
                                runCatching { uriHandler.openUri(cite.url) }
                            }
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = cite.title,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.textPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = cite.domain,
                                fontSize = 11.sp,
                                color = palette.accent,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Icon(
                            Icons.AutoMirrored.Rounded.OpenInNew,
                            contentDescription = null,
                            tint = palette.textMuted,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ArtifactCard(
    artifact: ArtifactItem,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(10.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgElevated)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp)
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.accentSoft),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Rounded.Code,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(18.dp)
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = artifact.title,
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.5.sp,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = "${artifact.type.uppercase()} · Tap to open",
                fontSize = 11.5.sp,
                color = palette.textMuted
            )
        }
        Icon(
            Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = palette.textMuted,
            modifier = Modifier.size(18.dp)
        )
    }
}

@Composable
private fun ErrorCard(detail: String, onRetry: () -> Unit) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(10.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.dangerSoft)
            .border(1.dp, palette.danger.copy(alpha = 0.3f), shape)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp)
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            Icon(
                Icons.Rounded.ErrorOutline,
                contentDescription = null,
                tint = palette.danger,
                modifier = Modifier.size(18.dp)
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Couldn't complete response",
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary
                )
                Text(
                    text = detail,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                    color = palette.textSecondary,
                    modifier = Modifier.padding(top = 2.dp)
                )
            }
        }
        RetryPill(onRetry = onRetry)
    }
}

@Composable
private fun ErrorBanner(detail: String, onRetry: () -> Unit) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.dangerSoft)
            .border(1.dp, palette.danger.copy(alpha = 0.3f), shape)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = detail,
            fontSize = 12.5.sp,
            lineHeight = 18.sp,
            color = palette.textSecondary
        )
        RetryPill(onRetry = onRetry)
    }
}

@Composable
private fun RetryPill(onRetry: () -> Unit) {
    val palette = LocalVesperPalette.current
    val shape = RoundedCornerShape(10.dp)
    Row(
        modifier = Modifier
            .clip(shape)
            .background(palette.bgElevated)
            .border(1.dp, palette.borderSubtle, shape)
            .clickable(role = Role.Button, onClick = onRetry)
            .padding(horizontal = 12.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Icon(
            Icons.Rounded.Refresh,
            contentDescription = null,
            tint = palette.accent,
            modifier = Modifier.size(14.dp)
        )
        Text(
            text = "Try again",
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.textPrimary
        )
    }
}

@Composable
private fun MessageActionRow(
    content: String,
    createdAt: Long,
    onSpeak: () -> Unit,
    onRegenerate: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val clipboard = LocalClipboardManager.current
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1500)
            copied = false
        }
    }

    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        MessageActionButton(
            icon = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
            contentDescription = if (copied) "Copied" else "Copy response",
            tint = if (copied) palette.success else palette.textMuted,
            onClick = {
                clipboard.setText(AnnotatedString(content))
                copied = true
            }
        )
        MessageActionButton(
            icon = Icons.AutoMirrored.Rounded.VolumeUp,
            contentDescription = "Read aloud",
            tint = palette.textMuted,
            onClick = onSpeak
        )
        MessageActionButton(
            icon = Icons.Rounded.Refresh,
            contentDescription = "Regenerate response",
            tint = palette.textMuted,
            onClick = onRegenerate
        )
        Spacer(modifier = Modifier.weight(1f))
        Text(
            text = formatMessageTime(createdAt),
            fontSize = 10.5.sp,
            color = palette.textMuted,
            modifier = Modifier.padding(end = 4.dp)
        )
    }
}

@Composable
private fun MessageActionButton(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = tint,
            modifier = Modifier.size(16.dp)
        )
    }
}

private fun formatMessageTime(timestamp: Long): String {
    return try {
        SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(timestamp))
    } catch (_: Throwable) {
        ""
    }
}
