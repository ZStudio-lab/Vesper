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
    bgCanvas = Color(0xFFF6F7F9),
    bgSidebar = Color(0xFFF1F3F6),
    bgElevated = Color(0xFFFFFFFF),
    bgSurface = Color(0xFFEEF0F4),
    bgHover = Color(0xFFE3E7EE),
    bgUserBubble = Color(0xFFFFFFFF),
    borderSubtle = Color(0xFFE2E6EE),
    borderStrong = Color(0xFFB4BDD0),
    textPrimary = Color(0xFF0E1116),
    textSecondary = Color(0xFF454C5C),
    textMuted = Color(0xFF5F6A80),
    accent = Color(0xFF3B5CF6),
    accentHover = Color(0xFF2E4DE0),
    accentSoft = Color(0x1A3B5CF6),
    onAccent = Color(0xFFFFFFFF),
    success = Color(0xFF0B7A55),
    warning = Color(0xFFA15C07),
    danger = Color(0xFFD1242F),
    dangerSoft = Color(0x17D1242F),
    codeBg = Color(0xFF0F1115),
    codeHeader = Color(0xFF171A20)
)

val DarkVesperPalette = VesperPalette(
    isDark = true,
    bgCanvas = Color(0xFF0C0C0C),
    bgSidebar = Color(0xFF141414),
    bgElevated = Color(0xFF1A1A1A),
    bgSurface = Color(0xFF161616),
    bgHover = Color(0xFF242424),
    bgUserBubble = Color(0xFF181818),
    borderSubtle = Color(0xFF242424),
    borderStrong = Color(0xFF4B4B4B),
    textPrimary = Color(0xFFFAFAFA),
    textSecondary = Color(0xFFAEAEAE),
    textMuted = Color(0xFF8F8F8F),
    accent = Color(0xFF6B8FFF),
    accentHover = Color(0xFF85A3FF),
    accentSoft = Color(0x246B8FFF),
    onAccent = Color(0xFF0A0F1F),
    success = Color(0xFF34D399),
    warning = Color(0xFFFBBF24),
    danger = Color(0xFFF87171),
    dangerSoft = Color(0x1FF87171),
    codeBg = Color(0xFF0F1013),
    codeHeader = Color(0xFF17191E)
)

val LocalVesperPalette = staticCompositionLocalOf { DarkVesperPalette }

private val VesperTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 30.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.5).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.4).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.3).sp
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
        fontSize = 15.sp,
        lineHeight = 23.sp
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
            primaryContainer = Color(0xFF1E2B57),
            onPrimaryContainer = Color(0xFFDBE3FF),
            secondary = palette.textSecondary,
            onSecondary = palette.bgCanvas,
            secondaryContainer = palette.bgHover,
            onSecondaryContainer = palette.textPrimary,
            tertiary = palette.accent,
            onTertiary = palette.onAccent,
            tertiaryContainer = Color(0xFF1E2B57),
            onTertiaryContainer = Color(0xFFDBE3FF),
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
            primaryContainer = Color(0xFFE4E9FF),
            onPrimaryContainer = Color(0xFF1E2A63),
            secondary = palette.textSecondary,
            onSecondary = palette.bgElevated,
            secondaryContainer = palette.bgSurface,
            onSecondaryContainer = palette.textPrimary,
            tertiary = palette.accent,
            onTertiary = palette.onAccent,
            tertiaryContainer = Color(0xFFE4E9FF),
            onTertiaryContainer = Color(0xFF1E2A63),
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
