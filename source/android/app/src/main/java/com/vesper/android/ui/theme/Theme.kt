package com.vesper.android.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

@Immutable
data class VesperPalette(
    val isDark: Boolean,
    val bgCanvas: Color,
    val bgSidebar: Color,
    val bgElevated: Color,
    val bgSurface: Color,
    val bgHover: Color,
    val bgUserBubble: Color,
    val borderSubtle: Color,
    val borderStrong: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val accent: Color,
    val accentHover: Color,
    val accentSoft: Color,
    val onAccent: Color,
    val success: Color,
    val warning: Color,
    val danger: Color,
    val dangerSoft: Color,
    val codeBg: Color,
    val codeHeader: Color
)

val LightVesperPalette = VesperPalette(
    isDark = false,
    bgCanvas = Color(0xFFFAF9F5),
    bgSidebar = Color(0xFFF5F4EE),
    bgElevated = Color(0xFFFFFFFF),
    bgSurface = Color(0xFFF0EEE6),
    bgHover = Color(0xFFE8E5DB),
    bgUserBubble = Color(0xFFEFECE3),
    borderSubtle = Color(0xFFE5E2D9),
    borderStrong = Color(0xFFCECABF),
    textPrimary = Color(0xFF1F1E1D),
    textSecondary = Color(0xFF5E5B55),
    textMuted = Color(0xFF8B8880),
    accent = Color(0xFFC96442),
    accentHover = Color(0xFFB4553A),
    accentSoft = Color(0x22C96442),
    onAccent = Color(0xFFFFFCF8),
    success = Color(0xFF1F8F63),
    warning = Color(0xFFB2761B),
    danger = Color(0xFFD1453B),
    dangerSoft = Color(0x1FD1453B),
    codeBg = Color(0xFFF5F3ED),
    codeHeader = Color(0xFFEAE7DE)
)

val DarkVesperPalette = VesperPalette(
    isDark = true,
    bgCanvas = Color(0xFF262624),
    bgSidebar = Color(0xFF1F1E1D),
    bgElevated = Color(0xFF30302E),
    bgSurface = Color(0xFF2B2A28),
    bgHover = Color(0xFF3A3936),
    bgUserBubble = Color(0xFF343330),
    borderSubtle = Color(0xFF3F3E3B),
    borderStrong = Color(0xFF57544F),
    textPrimary = Color(0xFFF5F4EE),
    textSecondary = Color(0xFFB8B5AD),
    textMuted = Color(0xFF85827A),
    accent = Color(0xFFD97757),
    accentHover = Color(0xFFE68A6C),
    accentSoft = Color(0x29D97757),
    onAccent = Color(0xFF21120C),
    success = Color(0xFF45D69A),
    warning = Color(0xFFF0B45C),
    danger = Color(0xFFF07C72),
    dangerSoft = Color(0x24F07C72),
    codeBg = Color(0xFF1E1D1B),
    codeHeader = Color(0xFF2A2927)
)

val LocalVesperPalette = staticCompositionLocalOf { DarkVesperPalette }

private val VesperTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Normal,
        fontSize = 32.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.4).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Normal,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.3).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Normal,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 21.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.5.sp,
        lineHeight = 24.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 21.sp
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 12.5.sp,
        lineHeight = 18.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp
    )
)

@Composable
fun VesperTheme(
    themeMode: String = "system",
    content: @Composable () -> Unit
) {
    val isDark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val palette = if (isDark) DarkVesperPalette else LightVesperPalette
    val m3Scheme = if (isDark) {
        darkColorScheme(
            primary = palette.accent,
            onPrimary = palette.onAccent,
            primaryContainer = Color(0xFF3D261D),
            onPrimaryContainer = Color(0xFFF7D8CC),
            secondary = palette.textSecondary,
            onSecondary = palette.bgCanvas,
            secondaryContainer = palette.bgHover,
            onSecondaryContainer = palette.textPrimary,
            tertiary = palette.accent,
            onTertiary = palette.onAccent,
            tertiaryContainer = Color(0xFF3D261D),
            onTertiaryContainer = Color(0xFFF7D8CC),
            error = palette.danger,
            onError = Color(0xFF2A0B08),
            errorContainer = palette.dangerSoft,
            onErrorContainer = palette.danger,
            background = palette.bgCanvas,
            onBackground = palette.textPrimary,
            surface = palette.bgElevated,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.bgSurface,
            onSurfaceVariant = palette.textSecondary,
            surfaceTint = palette.accent,
            outline = palette.borderStrong,
            outlineVariant = palette.borderSubtle,
            scrim = Color.Black,
            inverseSurface = palette.textPrimary,
            inverseOnSurface = palette.bgCanvas,
            inversePrimary = palette.accentHover,
            surfaceDim = palette.bgCanvas,
            surfaceBright = palette.bgElevated,
            surfaceContainerLowest = palette.bgSidebar,
            surfaceContainerLow = palette.bgCanvas,
            surfaceContainer = palette.bgElevated,
            surfaceContainerHigh = palette.bgSurface,
            surfaceContainerHighest = palette.bgHover
        )
    } else {
        lightColorScheme(
            primary = palette.accent,
            onPrimary = palette.onAccent,
            primaryContainer = Color(0xFFFBE4DA),
            onPrimaryContainer = Color(0xFF4A1D0F),
            secondary = palette.textSecondary,
            onSecondary = palette.bgElevated,
            secondaryContainer = palette.bgSurface,
            onSecondaryContainer = palette.textPrimary,
            tertiary = palette.accent,
            onTertiary = palette.onAccent,
            tertiaryContainer = Color(0xFFFBE4DA),
            onTertiaryContainer = Color(0xFF4A1D0F),
            error = palette.danger,
            onError = Color.White,
            errorContainer = palette.dangerSoft,
            onErrorContainer = palette.danger,
            background = palette.bgCanvas,
            onBackground = palette.textPrimary,
            surface = palette.bgElevated,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.bgSurface,
            onSurfaceVariant = palette.textSecondary,
            surfaceTint = palette.accent,
            outline = palette.borderStrong,
            outlineVariant = palette.borderSubtle,
            scrim = Color.Black,
            inverseSurface = palette.textPrimary,
            inverseOnSurface = palette.bgCanvas,
            inversePrimary = palette.accentHover,
            surfaceDim = palette.bgSurface,
            surfaceBright = palette.bgElevated,
            surfaceContainerLowest = palette.bgElevated,
            surfaceContainerLow = palette.bgElevated,
            surfaceContainer = palette.bgElevated,
            surfaceContainerHigh = palette.bgSurface,
            surfaceContainerHighest = palette.bgHover
        )
    }

    CompositionLocalProvider(LocalVesperPalette provides palette) {
        MaterialTheme(
            colorScheme = m3Scheme,
            typography = VesperTypography,
            content = content
        )
    }
}
