package com.vesper.android.ui.components

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.*
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.model.AttachmentItem
import com.vesper.android.ui.theme.LocalVesperPalette

@Composable
fun ModernComposerBar(
    prompt: String,
    attachments: List<AttachmentItem>,
    webSearchEnabled: Boolean,
    isStreaming: Boolean,
    isListening: Boolean,
    showPlusMenu: Boolean,
    styles: List<com.vesper.android.model.WritingStyle>,
    selectedStyleId: String,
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
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.bgCanvas)
            .navigationBarsPadding()
            .imePadding()
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
      Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(6.dp, cardShape, clip = false)
            .clip(cardShape)
            .background(palette.bgElevated)
            .border(1.dp, palette.borderSubtle, cardShape)
            .padding(horizontal = 12.dp, vertical = 10.dp)
      ) {
        // Attachments row with improved preview
        AnimatedVisibility(
            visible = attachments.isNotEmpty(),
            enter = fadeIn(tween(200)) + expandVertically(tween(250, easing = FastOutSlowInEasing)),
            exit = fadeOut(tween(150)) + shrinkVertically(tween(200, easing = LinearOutSlowInEasing))
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                attachments.forEach { att ->
                    ModernAttachmentTile(
                        attachment = att,
                        onRemove = { onRemoveAttachment(att.id) }
                    )
                }
            }
        }
        
        // Main input field
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .padding(vertical = 4.dp)
            ) {
                if (prompt.isEmpty()) {
                    Text(
                        text = when {
                            isStreaming -> "Generating..."
                            webSearchEnabled -> "Ask anything with web search..."
                            else -> "Chat with Vesper..."
                        },
                        color = palette.textMuted,
                        fontSize = 15.sp
                    )
                }
                BasicTextField(
                    value = prompt,
                    onValueChange = onPromptChange,
                    textStyle = TextStyle(
                        color = palette.textPrimary,
                        fontSize = 15.sp,
                        lineHeight = 22.sp
                    ),
                    cursorBrush = SolidColor(palette.accent),
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !isStreaming
                )
            }
        }
        
        Spacer(modifier = Modifier.height(8.dp))

        // Control buttons row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Left side controls
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Plus menu
                Box {
                    ModernIconButton(
                        icon = Icons.Rounded.Add,
                        contentDescription = "Attach",
                        onClick = onTogglePlusMenu,
                        isActive = showPlusMenu
                    )
                    
                    DropdownMenu(
                        expanded = showPlusMenu,
                        onDismissRequest = onTogglePlusMenu,
                        modifier = Modifier.background(palette.bgElevated)
                    ) {
                        DropdownMenuItem(
                            text = { Text("Attach file", fontSize = 14.sp) },
                            leadingIcon = {
                                Icon(
                                    Icons.Rounded.AttachFile,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp)
                                )
                            },
                            onClick = {
                                onPickFile()
                                onTogglePlusMenu()
                            }
                        )
                        DropdownMenuItem(
                            text = { Text("Take photo", fontSize = 14.sp) },
                            leadingIcon = {
                                Icon(
                                    Icons.Rounded.CameraAlt,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp)
                                )
                            },
                            onClick = {
                                onCapturePhoto()
                                onTogglePlusMenu()
                            }
                        )
                        HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                        Text(
                            "Writing Style",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = palette.textMuted,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                        )
                        styles.forEach { style ->
                            DropdownMenuItem(
                                text = {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (style.id == selectedStyleId) {
                                            Icon(
                                                Icons.Rounded.Check,
                                                contentDescription = null,
                                                tint = palette.accent,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        } else {
                                            Spacer(modifier = Modifier.size(16.dp))
                                        }
                                        Text(style.name, fontSize = 14.sp)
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
                
                // Web search toggle
                ModernIconButton(
                    icon = if (webSearchEnabled) Icons.Rounded.Language else Icons.Rounded.Tune,
                    contentDescription = "Web Search",
                    onClick = onToggleWeb,
                    isActive = webSearchEnabled,
                    tint = if (webSearchEnabled) palette.accent else palette.textSecondary
                )
            }
            
            // Right side controls
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Microphone
                MicButton(
                    isListening = isListening,
                    isEnabled = !isStreaming,
                    onClick = onToggleMic
                )
                
                // Send/Stop button
                AnimatedVisibility(
                    visible = isStreaming || canSend,
                    enter = fadeIn(tween(200)) + scaleIn(tween(200, easing = FastOutSlowInEasing)),
                    exit = fadeOut(tween(150)) + scaleOut(tween(150, easing = LinearOutSlowInEasing))
                ) {
                    SendButton(
                        isStreaming = isStreaming,
                        isEnabled = canSend || isStreaming,
                        onSend = onSend,
                        onStop = onStop
                    )
                }
            }
        }
      }
    }
}

@Composable
private fun ModernIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    isActive: Boolean = false,
    tint: androidx.compose.ui.graphics.Color? = null
) {
    val palette = LocalVesperPalette.current
    
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(
                if (isActive) palette.accentSoft
                else palette.bgSurface
            )
            .border(
                width = 1.dp,
                color = if (isActive) palette.accent.copy(alpha = 0.3f) else palette.borderSubtle,
                shape = RoundedCornerShape(10.dp)
            )
            .clickable(
                onClick = onClick,
                indication = ripple(bounded = true),
                interactionSource = remember { MutableInteractionSource() }
            ),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            icon,
            contentDescription = contentDescription,
            tint = tint ?: if (isActive) palette.accent else palette.textSecondary,
            modifier = Modifier.size(19.dp)
        )
    }
}

@Composable
private fun MicButton(
    isListening: Boolean,
    isEnabled: Boolean,
    onClick: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val infiniteTransition = rememberInfiniteTransition(label = "mic")
    val scale by infiniteTransition.animateFloat(
        initialValue = 1f,
        targetValue = 1.1f,
        animationSpec = infiniteRepeatable(
            animation = tween(800, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "micScale"
    )
    
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .graphicsLayer {
                if (isListening) {
                    scaleX = scale
                    scaleY = scale
                }
            }
            .background(
                when {
                    isListening -> palette.dangerSoft
                    !isEnabled -> palette.bgSurface.copy(alpha = 0.5f)
                    else -> palette.bgSurface
                }
            )
            .clickable(
                onClick = onClick,
                enabled = isEnabled,
                indication = ripple(bounded = true),
                interactionSource = remember { MutableInteractionSource() }
            ),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            if (isListening) Icons.Rounded.MicOff else Icons.Rounded.Mic,
            contentDescription = "Voice dictation",
            tint = if (isListening) palette.danger else palette.textSecondary,
            modifier = Modifier.size(20.dp)
        )
    }
}

@Composable
private fun SendButton(
    isStreaming: Boolean,
    isEnabled: Boolean,
    onSend: () -> Unit,
    onStop: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val infiniteTransition = rememberInfiniteTransition(label = "send")
    val rotation by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(2000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "spinRotation"
    )
    
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .background(
                if (isStreaming) palette.textPrimary
                else if (isEnabled) palette.accent
                else palette.bgSurface
            )
            .border(
                1.dp,
                if (isStreaming || isEnabled) Color.Transparent else palette.borderSubtle,
                CircleShape
            )
            .clickable(
                onClick = { if (isStreaming) onStop() else onSend() },
                enabled = isEnabled || isStreaming,
                indication = ripple(bounded = true),
                interactionSource = remember { MutableInteractionSource() }
            ),
        contentAlignment = Alignment.Center
    ) {
        if (isStreaming) {
            Icon(
                Icons.Rounded.Stop,
                contentDescription = "Stop",
                tint = palette.bgCanvas,
                modifier = Modifier.size(20.dp)
            )
        } else {
            Icon(
                Icons.Rounded.ArrowUpward,
                contentDescription = "Send",
                tint = if (isEnabled) palette.onAccent else palette.textMuted,
                modifier = Modifier.size(19.dp)
            )
        }
    }
}

@Composable
private fun ModernAttachmentTile(
    attachment: AttachmentItem,
    onRemove: () -> Unit
) {
    val palette = LocalVesperPalette.current
    val previewUrl = when {
        attachment.kind == "image" -> attachment.dataUrl
        attachment.kind == "video" -> attachment.frames.firstOrNull()
        else -> null
    }
    val bitmap = remember(previewUrl) {
        if (previewUrl.isNullOrBlank() || !previewUrl.contains("base64,")) return@remember null
        runCatching {
            val b64 = previewUrl.substringAfter("base64,")
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        }.getOrNull()
    }
    
    Box(
        modifier = Modifier
            .size(90.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(
                if (attachment.kind == "video") Color.Black.copy(alpha = 0.9f)
                else palette.bgSurface
            )
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(10.dp))
    ) {
        // Preview image
        if (bitmap != null) {
            Image(
                bitmap = bitmap,
                contentDescription = attachment.name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            // Fallback icon for non-image files
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    when (attachment.kind) {
                        "video" -> Icons.Rounded.PlayArrow
                        "text" -> Icons.Rounded.Description
                        else -> Icons.Rounded.AttachFile
                    },
                    contentDescription = null,
                    tint = palette.textMuted,
                    modifier = Modifier.size(32.dp)
                )
            }
        }
        
        // Processing overlay
        if (attachment.processingStatus != null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.6f)),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(24.dp),
                        color = Color.White,
                        strokeWidth = 2.dp
                    )
                    Text(
                        attachment.processingStatus,
                        fontSize = 10.sp,
                        color = Color.White,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        } else {
            // Remove button
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(6.dp)
                    .size(24.dp)
                    .shadow(2.dp, CircleShape)
                    .clip(CircleShape)
                    .background(palette.bgCanvas.copy(alpha = 0.95f))
                    .clickable(onClick = onRemove),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.Close,
                    contentDescription = "Remove",
                    tint = palette.textPrimary,
                    modifier = Modifier.size(14.dp)
                )
            }
        }
        
        // Video duration badge
        if (attachment.kind == "video" && attachment.durationSec > 0 && attachment.processingStatus == null) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(8.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color.Black.copy(alpha = 0.75f))
                    .padding(horizontal = 6.dp, vertical = 3.dp)
            ) {
                Text(
                    "${attachment.durationSec}s",
                    fontSize = 10.sp,
                    color = Color.White,
                    fontWeight = FontWeight.Medium
                )
            }
        }
    }
}
