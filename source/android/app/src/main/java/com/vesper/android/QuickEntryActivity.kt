package com.vesper.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.ui.components.VesperMark
import com.vesper.android.ui.theme.LocalVesperPalette
import com.vesper.android.ui.theme.VesperTheme
import kotlinx.coroutines.delay

class QuickEntryActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val themeMode = VesperApplication.instance.store.getSnapshot().settings.theme

        setContent {
            VesperTheme(themeMode = themeMode) {
                val palette = LocalVesperPalette.current
                var prompt by remember { mutableStateOf("") }
                var useWeb by remember { mutableStateOf(false) }
                val focusRequester = remember { FocusRequester() }

                LaunchedEffect(Unit) {
                    delay(140)
                    runCatching { focusRequester.requestFocus() }
                }

                fun submit() {
                    val text = prompt.trim()
                    if (text.isEmpty()) return
                    val launch = Intent(this@QuickEntryActivity, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        putExtra(EXTRA_QUICK_PROMPT, text)
                        putExtra(EXTRA_QUICK_WEB, useWeb)
                    }
                    startActivity(launch)
                    finish()
                }

                val canSend = prompt.isNotBlank()

                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null
                        ) { finish() }
                        .imePadding()
                        .padding(horizontal = 14.dp, vertical = 24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(26.dp))
                            .background(palette.bgElevated)
                            .border(1.dp, palette.borderStrong, RoundedCornerShape(26.dp))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null
                            ) {}
                            .padding(horizontal = 14.dp, vertical = 13.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            VesperMark(size = 20.dp, boxed = true)
                            Text(
                                text = "Ask Vesper",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                letterSpacing = 0.4.sp,
                                color = palette.textMuted
                            )
                            Spacer(modifier = Modifier.weight(1f))
                            val webShape = RoundedCornerShape(999.dp)
                            Row(
                                modifier = Modifier
                                    .clip(webShape)
                                    .background(if (useWeb) palette.accentSoft else palette.bgSurface)
                                    .border(
                                        1.dp,
                                        if (useWeb) palette.accent.copy(alpha = 0.4f) else palette.borderSubtle,
                                        webShape
                                    )
                                    .clickable { useWeb = !useWeb }
                                    .padding(horizontal = 9.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Icon(
                                    Icons.Rounded.Language,
                                    contentDescription = "Toggle web search",
                                    tint = if (useWeb) palette.accent else palette.textSecondary,
                                    modifier = Modifier.size(13.dp)
                                )
                                Text(
                                    text = "Web",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = if (useWeb) palette.accent else palette.textSecondary
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.Bottom,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(vertical = 6.dp)
                            ) {
                                if (prompt.isEmpty()) {
                                    Text(
                                        text = "What would you like to know?",
                                        color = palette.textMuted,
                                        fontSize = 15.5.sp,
                                        lineHeight = 22.sp
                                    )
                                }
                                BasicTextField(
                                    value = prompt,
                                    onValueChange = { prompt = it },
                                    textStyle = TextStyle(
                                        color = palette.textPrimary,
                                        fontSize = 15.5.sp,
                                        lineHeight = 22.sp
                                    ),
                                    cursorBrush = SolidColor(palette.accent),
                                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                                    keyboardActions = KeyboardActions(onSend = { submit() }),
                                    maxLines = 4,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .focusRequester(focusRequester)
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(CircleShape)
                                    .background(if (canSend) palette.accent else palette.bgSurface)
                                    .border(
                                        1.dp,
                                        if (canSend) Color.Transparent else palette.borderSubtle,
                                        CircleShape
                                    )
                                    .clickable(enabled = canSend) { submit() },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Rounded.ArrowUpward,
                                    contentDescription = "Send",
                                    tint = if (canSend) palette.onAccent else palette.textMuted,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    companion object {
        const val EXTRA_QUICK_PROMPT = "vesper_quick_prompt"
        const val EXTRA_QUICK_WEB = "vesper_quick_web"
    }
}
