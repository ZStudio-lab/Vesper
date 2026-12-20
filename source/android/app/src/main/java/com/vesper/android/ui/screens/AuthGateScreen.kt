package com.vesper.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vesper.android.R
import com.vesper.android.network.DeviceCodePrompt
import com.vesper.android.ui.components.PrimaryButton
import com.vesper.android.ui.components.SecondaryButton
import com.vesper.android.ui.components.VesperIconButton
import com.vesper.android.ui.components.VesperMark
import com.vesper.android.ui.components.VesperTextField
import com.vesper.android.ui.theme.LocalVesperPalette
import kotlinx.coroutines.delay

@Composable
fun AuthGateScreen(
    busy: Boolean,
    error: String?,
    devicePrompt: DeviceCodePrompt?,
    onStartGitHubSignIn: () -> Unit,
    onTokenSignIn: (String) -> Unit,
    onContinueOffline: () -> Unit
) {
    val palette = LocalVesperPalette.current
    var step by remember { mutableStateOf("welcome") }
    var showTokenBox by remember { mutableStateOf(false) }
    var patInput by remember { mutableStateOf("") }
    var codeCopied by remember { mutableStateOf(false) }
    val clipboard = LocalClipboardManager.current

    LaunchedEffect(devicePrompt?.userCode) {
        codeCopied = false
    }
    LaunchedEffect(codeCopied) {
        if (codeCopied) {
            delay(1800)
            codeCopied = false
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.bgCanvas)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 22.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (step != "welcome") {
                    VesperIconButton(
                        icon = Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = "Back",
                        onClick = { step = "welcome" },
                        size = 38.dp,
                        background = palette.bgSurface,
                        borderColor = palette.borderSubtle
                    )
                }
            }

            if (step == "welcome") {
                WelcomeStep(
                    modifier = Modifier.weight(1f),
                    onGetStarted = { step = "signin" },
                    onContinueOffline = onContinueOffline
                )
            } else {
                SignInStep(
                    modifier = Modifier.weight(1f),
                    busy = busy,
                    error = error,
                    devicePrompt = devicePrompt,
                    showTokenBox = showTokenBox,
                    patInput = patInput,
                    codeCopied = codeCopied,
                    onToggleTokenBox = { showTokenBox = !showTokenBox },
                    onPatChange = { patInput = it },
                    onCopyCode = {
                        val code = devicePrompt?.userCode
                        if (!code.isNullOrBlank()) {
                            clipboard.setText(AnnotatedString(code))
                            codeCopied = true
                        }
                    },
                    onStartGitHubSignIn = onStartGitHubSignIn,
                    onTokenSignIn = { onTokenSignIn(patInput) },
                    onContinueOffline = onContinueOffline
                )
            }
        }
    }
}

@Composable
private fun WelcomeStep(
    modifier: Modifier = Modifier,
    onGetStarted: () -> Unit,
    onContinueOffline: () -> Unit
) {
    val palette = LocalVesperPalette.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        VesperMark(size = 62.dp, boxed = true)
        Spacer(modifier = Modifier.height(20.dp))
        Text(
            text = "OPEN-SOURCE AI WORKSPACE",
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Medium,
            fontSize = 10.sp,
            letterSpacing = 1.6.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "Vesper for Android",
            fontFamily = FontFamily.SansSerif,
            fontWeight = FontWeight.SemiBold,
            fontSize = 30.sp,
            letterSpacing = (-0.6).sp,
            color = palette.textPrimary,
            textAlign = TextAlign.Center
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "Chat, code, and build artifacts with your own model providers. Local-first and private by design.",
            fontSize = 14.sp,
            lineHeight = 21.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 8.dp)
        )
        Spacer(modifier = Modifier.height(28.dp))

        Column(
            modifier = Modifier
                .widthIn(max = 380.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(palette.bgSurface)
                .border(1.dp, palette.borderSubtle, RoundedCornerShape(14.dp))
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            FeatureRow(
                text = "Bring your own API keys — stored on-device",
                icon = Icons.Rounded.Shield
            )
            FeatureRow(
                text = "Optional encrypted sync through a private GitHub Gist",
                icon = Icons.Rounded.CheckCircle
            )
            FeatureRow(
                text = "Chat, search, reason, and build with leading models",
                icon = Icons.Rounded.CheckCircle
            )
        }

        Spacer(modifier = Modifier.height(26.dp))

        Column(
            modifier = Modifier
                .widthIn(max = 380.dp)
                .fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            PrimaryButton(
                text = "Get started",
                onClick = onGetStarted,
                icon = Icons.AutoMirrored.Rounded.ArrowForward,
                modifier = Modifier.fillMaxWidth(),
                minHeight = 48.dp
            )
            SecondaryButton(
                text = "Continue without an account",
                onClick = onContinueOffline,
                modifier = Modifier.fillMaxWidth(),
                minHeight = 46.dp
            )
        }

        Spacer(modifier = Modifier.height(16.dp))
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            listOf("BYOK", "GPL-3.0", "LOCAL-FIRST").forEachIndexed { index, label ->
                if (index > 0) {
                    Box(
                        modifier = Modifier
                            .size(3.dp)
                            .clip(CircleShape)
                            .background(palette.textMuted.copy(alpha = 0.5f))
                    )
                }
                Text(
                    text = label,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 9.5.sp,
                    letterSpacing = 1.2.sp,
                    color = palette.textMuted
                )
            }
        }
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "Private by design · API keys never leave this device unless you enable sync",
            fontSize = 11.sp,
            lineHeight = 16.sp,
            color = palette.textMuted,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 12.dp)
        )
    }
}

@Composable
private fun FeatureRow(
    text: String,
    icon: ImageVector
) {
    val palette = LocalVesperPalette.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(palette.accentSoft),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(15.dp)
            )
        }
        Text(
            text = text,
            fontSize = 13.sp,
            lineHeight = 18.sp,
            color = palette.textSecondary,
            modifier = Modifier.weight(1f)
        )
    }
}

@Composable
private fun SignInStep(
    modifier: Modifier = Modifier,
    busy: Boolean,
    error: String?,
    devicePrompt: DeviceCodePrompt?,
    showTokenBox: Boolean,
    patInput: String,
    codeCopied: Boolean,
    onToggleTokenBox: () -> Unit,
    onPatChange: (String) -> Unit,
    onCopyCode: () -> Unit,
    onStartGitHubSignIn: () -> Unit,
    onTokenSignIn: () -> Unit,
    onContinueOffline: () -> Unit
) {
    val palette = LocalVesperPalette.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 380.dp)
                .fillMaxWidth()
        ) {
            Text(
                text = "ACCOUNT",
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Medium,
                fontSize = 10.sp,
                letterSpacing = 1.6.sp,
                color = palette.textMuted
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Sign in to Vesper",
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.SemiBold,
                fontSize = 24.sp,
                letterSpacing = (-0.4).sp,
                color = palette.textPrimary
            )
            Spacer(modifier = Modifier.height(7.dp))
            Text(
                text = "Connect GitHub to sync chats, projects, memories, and encrypted keys across your devices.",
                fontSize = 13.5.sp,
                lineHeight = 20.sp,
                color = palette.textSecondary
            )
            Spacer(modifier = Modifier.height(20.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(palette.bgElevated)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(14.dp))
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // GitHub sign-in
                Button(
                    onClick = onStartGitHubSignIn,
                    enabled = !busy,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, palette.borderSubtle),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.bgSurface,
                        contentColor = palette.textPrimary,
                        disabledContainerColor = palette.bgHover,
                        disabledContentColor = palette.textMuted
                    ),
                    elevation = ButtonDefaults.buttonElevation(
                        defaultElevation = 0.dp,
                        pressedElevation = 0.dp,
                        disabledElevation = 0.dp
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 46.dp)
                ) {
                    if (busy) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp,
                            color = palette.textMuted
                        )
                        Spacer(modifier = Modifier.width(9.dp))
                        Text("Waiting for GitHub…", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    } else {
                        Icon(
                            painter = painterResource(id = R.drawable.ic_github),
                            contentDescription = null,
                            tint = palette.textPrimary,
                            modifier = Modifier.size(17.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Continue with GitHub", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }

                if (devicePrompt != null) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(palette.bgElevated)
                            .border(1.dp, palette.accent.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                            .padding(14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "FINISH SIGN-IN IN YOUR BROWSER",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = 0.8.sp,
                            color = palette.accent
                        )
                        Text(
                            text = "Enter this one-time code on GitHub:",
                            fontSize = 12.5.sp,
                            color = palette.textSecondary,
                            textAlign = TextAlign.Center
                        )
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.bgSurface)
                                .border(1.dp, palette.borderSubtle, RoundedCornerShape(12.dp))
                                .clickable(onClick = onCopyCode)
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = devicePrompt.userCode,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 22.sp,
                                letterSpacing = 2.5.sp,
                                color = palette.textPrimary
                            )
                            Icon(
                                imageVector = if (codeCopied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                contentDescription = if (codeCopied) "Code copied" else "Copy code",
                                tint = if (codeCopied) palette.success else palette.textMuted,
                                modifier = Modifier.size(17.dp)
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                Icons.AutoMirrored.Rounded.OpenInNew,
                                contentDescription = null,
                                tint = palette.textMuted,
                                modifier = Modifier.size(13.dp)
                            )
                            Text(
                                text = devicePrompt.verificationUri,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                color = palette.textMuted
                            )
                        }
                        if (codeCopied) {
                            Text(
                                text = "Copied to clipboard",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.success
                            )
                        }
                    }
                }

                if (!error.isNullOrBlank()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.dangerSoft)
                            .border(1.dp, palette.danger.copy(alpha = 0.3f), RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Icon(
                            Icons.Rounded.ErrorOutline,
                            contentDescription = null,
                            tint = palette.danger,
                            modifier = Modifier
                                .padding(top = 1.dp)
                                .size(16.dp)
                        )
                        Text(
                            text = error,
                            fontSize = 12.5.sp,
                            lineHeight = 18.sp,
                            color = palette.textPrimary,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    HorizontalDivider(modifier = Modifier.weight(1f), color = palette.borderSubtle)
                    Text(
                        text = "  OR  ",
                        fontSize = 10.5.sp,
                        letterSpacing = 0.6.sp,
                        color = palette.textMuted
                    )
                    HorizontalDivider(modifier = Modifier.weight(1f), color = palette.borderSubtle)
                }

                SecondaryButton(
                    text = "Continue with local BYOK",
                    onClick = onContinueOffline,
                    enabled = !busy,
                    icon = Icons.Rounded.Shield,
                    modifier = Modifier.fillMaxWidth(),
                    minHeight = 44.dp
                )

                if (showTokenBox) {
                    VesperTextField(
                        value = patInput,
                        onValueChange = onPatChange,
                        label = "GitHub personal access token",
                        placeholder = "ghp_… (read:user, gist)",
                        visualTransformation = PasswordVisualTransformation(),
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = onTokenSignIn,
                        enabled = !busy && patInput.isNotBlank(),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = palette.accent,
                            contentColor = palette.onAccent,
                            disabledContainerColor = palette.bgHover,
                            disabledContentColor = palette.textMuted
                        ),
                        elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp, pressedElevation = 0.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp)
                    ) {
                        Text("Connect with token", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                } else {
                    TextButton(
                        onClick = onToggleTokenBox,
                        enabled = !busy,
                        modifier = Modifier.align(Alignment.CenterHorizontally)
                    ) {
                        Text(
                            text = "Use a personal access token instead",
                            fontSize = 12.5.sp,
                            color = palette.textSecondary
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Rounded.Shield,
                    contentDescription = null,
                    tint = palette.textMuted,
                    modifier = Modifier.size(13.dp)
                )
                Spacer(modifier = Modifier.width(5.dp))
                Text(
                    text = "Sync data is end-to-end encrypted in your private Gist",
                    fontSize = 11.sp,
                    color = palette.textMuted
                )
            }
        }
    }
}
