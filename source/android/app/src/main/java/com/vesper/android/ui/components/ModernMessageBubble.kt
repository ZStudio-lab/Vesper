package com.vesper.android.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.model.ChatMessage
import com.vesper.android.ui.theme.LocalVesperPalette

@Composable
fun ModernMessageBubble(
    message: ChatMessage,
    isStreaming: Boolean = false,
    onCopy: () -> Unit,
    onSpeak: () -> Unit,
    onRegenerate: () -> Unit,
    onOpenArtifact: (com.vesper.android.model.ArtifactItem) -> Unit
) {
    val palette = LocalVesperPalette.current
    val isUser = message.role == "user"

    AnimatedMessageEntry(delayMillis = 50) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top
        ) {
            // Role gutter: YOU tag for the user, boxed mark + label for Vesper
            Column(
                modifier = Modifier.width(34.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                if (isUser) {
                    Text(
                        text = "YOU",
                        fontFamily = FontFamily.Monospace,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Medium,
                        letterSpacing = 0.9.sp,
                        color = palette.textMuted,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .padding(top = 1.dp)
                            .size(26.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(palette.bgElevated)
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp)),
                        contentAlignment = Alignment.Center
                    ) {
                        VesperMark(
                            size = 14.dp,
                            thinking = isStreaming && message.content.isEmpty()
                        )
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
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .widthIn(max = 560.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (isUser) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.bgUserBubble)
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(12.dp))
                            .padding(horizontal = 14.dp, vertical = 12.dp)
                    ) {
                        Text(
                            text = message.content,
                            fontSize = 15.sp,
                            lineHeight = 22.sp,
                            color = palette.textPrimary
                        )
                    }
                } else if (message.content.isNotBlank()) {
                    MarkdownView(markdown = message.content)
                } else if (isStreaming) {
                    Text(
                        "Thinking…",
                        fontSize = 14.sp,
                        color = palette.textMuted
                    )
                }

                // Thinking block
                if (!message.thinking.isNullOrBlank()) {
                    ThinkingBlock(
                        thinking = message.thinking,
                        durationMs = message.thinkingDurationMs ?: 1000L
                    )
                }

                // Web citations
                if (message.citations.isNotEmpty()) {
                    WebCitationsBlock(citations = message.citations)
                }

                // Artifacts
                message.artifacts.forEach { artifact ->
                    ArtifactCard(
                        artifact = artifact,
                        onClick = { onOpenArtifact(artifact) }
                    )
                }

                // Action buttons for assistant messages
                if (!isUser && !isStreaming && message.content.isNotBlank()) {
                    ScaleInAnimation {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                            modifier = Modifier.padding(start = 0.dp)
                        ) {
                            ActionIconButton(
                                icon = Icons.Rounded.ContentCopy,
                                contentDescription = "Copy",
                                onClick = onCopy
                            )
                            ActionIconButton(
                                icon = Icons.Rounded.VolumeUp,
                                contentDescription = "Speak",
                                onClick = onSpeak
                            )
                            ActionIconButton(
                                icon = Icons.Rounded.Refresh,
                                contentDescription = "Regenerate",
                                onClick = onRegenerate
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ActionIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .size(30.dp)
            .clip(RoundedCornerShape(8.dp))
    ) {
        Icon(
            icon,
            contentDescription = contentDescription,
            tint = palette.textMuted,
            modifier = Modifier.size(15.dp)
        )
    }
}

@Composable
private fun ThinkingBlock(thinking: String, durationMs: Long) {
    val palette = LocalVesperPalette.current
    var expanded by remember { mutableStateOf(false) }
    val secs = (durationMs / 1000L).coerceAtLeast(1L)
    
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(1.dp, RoundedCornerShape(10.dp))
            .clip(RoundedCornerShape(10.dp))
            .background(palette.bgSurface.copy(alpha = 0.5f))
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(10.dp))
            .clickable { expanded = !expanded }
            .padding(14.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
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
                    "Thought for ${secs}s",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textSecondary
                )
            }
            Icon(
                if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = palette.textMuted,
                modifier = Modifier.size(18.dp)
            )
        }
        
        ExpandableContent(expanded = expanded) {
            Text(
                text = thinking,
                fontSize = 13.sp,
                lineHeight = 19.sp,
                color = palette.textMuted,
                modifier = Modifier.padding(top = 10.dp)
            )
        }
    }
}

@Composable
private fun WebCitationsBlock(citations: List<com.vesper.android.model.WebCitation>) {
    val palette = LocalVesperPalette.current
    var expanded by remember { mutableStateOf(false) }
    
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(1.dp, RoundedCornerShape(10.dp))
            .clip(RoundedCornerShape(10.dp))
            .background(palette.bgSurface.copy(alpha = 0.5f))
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(10.dp))
            .padding(14.dp)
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
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    Icons.Rounded.Language,
                    contentDescription = null,
                    tint = palette.accent,
                    modifier = Modifier.size(16.dp)
                )
                Text(
                    "Searched the web (${citations.size} sources)",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textSecondary
                )
            }
            Icon(
                if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = palette.textMuted,
                modifier = Modifier.size(18.dp)
            )
        }
        
        ExpandableContent(expanded = expanded) {
            Column(
                modifier = Modifier.padding(top = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                citations.forEach { cite ->
                    CitationItem(citation = cite)
                }
            }
        }
    }
}

@Composable
private fun CitationItem(citation: com.vesper.android.model.WebCitation) {
    val palette = LocalVesperPalette.current
    
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(palette.bgElevated)
            .padding(12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = citation.title,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                color = palette.textPrimary
            )
            Text(
                citation.domain,
                fontSize = 11.sp,
                color = palette.accent
            )
        }
        Icon(
            Icons.Rounded.OpenInNew,
            contentDescription = null,
            tint = palette.textMuted,
            modifier = Modifier.size(14.dp)
        )
    }
}

@Composable
private fun ArtifactCard(
    artifact: com.vesper.android.model.ArtifactItem,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(2.dp, RoundedCornerShape(10.dp))
            .clip(RoundedCornerShape(10.dp))
            .background(palette.bgElevated)
            .border(1.5.dp, palette.accent.copy(alpha = 0.3f), RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.accentSoft),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Rounded.Code,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(20.dp)
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                artifact.title,
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
                color = palette.textPrimary
            )
            Text(
                "Tap to view • ${artifact.type.uppercase()}",
                fontSize = 12.sp,
                color = palette.textMuted
            )
        }
        Icon(
            Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = palette.textMuted,
            modifier = Modifier.size(20.dp)
        )
    }
}
