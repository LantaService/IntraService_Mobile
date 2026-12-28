package com.lantaservice.intra.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val isDarkPaletteState = mutableStateOf(false)
val LocalIntraDarkTheme = staticCompositionLocalOf { false }

object IntraColors {
    val BrandBlueDeep = Color(0xFF1A6FB5)
    val BrandBlueMid = Color(0xFF2894D1)
    val BrandCyan = Color(0xFF38B3DF)
    val BrandPrimary = Color(0xFF1E7EC8)
    val BrandSteelBorder = Color(0xFF6186A8)

    val SubtleBorder: Color
        get() = if (isDarkPaletteState.value) Color(0xFF2B3A4C) else Color(0xFFDCE7F2)

    val EmeraldSuccess = Color(0xFF1FA866)
    val EmeraldDeep: Color
        get() = if (isDarkPaletteState.value) Color(0xFF5DE29E) else Color(0xFF137C49)
    val EmeraldTint: Color
        get() = if (isDarkPaletteState.value) Color(0xFF123426) else Color(0xFFE7F8EF)

    val SkyTint: Color
        get() = if (isDarkPaletteState.value) Color(0xFF17314A) else Color(0xFFE7F3FD)
    val SkyText: Color
        get() = if (isDarkPaletteState.value) Color(0xFF7CC4FA) else Color(0xFF16619C)

    val WarningAmber = Color(0xFFD97706)
    val WarningTint: Color
        get() = if (isDarkPaletteState.value) Color(0xFF3A2B12) else Color(0xFFFEF3C7)

    val ErrorRed = Color(0xFFE5484D)
    val ErrorTint: Color
        get() = if (isDarkPaletteState.value) Color(0xFF3D1A1E) else Color(0xFFFDECEC)

    val BackgroundIce: Color
        get() = if (isDarkPaletteState.value) Color(0xFF0E1620) else Color(0xFFF3F7FB)
    val SurfaceWhite: Color
        get() = if (isDarkPaletteState.value) Color(0xFF16202C) else Color(0xFFFFFFFF)
    val SurfaceMuted: Color
        get() = if (isDarkPaletteState.value) Color(0xFF1D2938) else Color(0xFFF8FBFE)

    val TextPrimary: Color
        get() = if (isDarkPaletteState.value) Color(0xFFEAF1F8) else Color(0xFF152536)
    val TextSecondary: Color
        get() = if (isDarkPaletteState.value) Color(0xFFA7B9CC) else Color(0xFF52687D)
    val TextTertiary: Color
        get() = if (isDarkPaletteState.value) Color(0xFF7E93A8) else Color(0xFF7D92A6)
}

private val IntraLightColorScheme = lightColorScheme(
    primary = Color(0xFF1E7EC8),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE7F3FD),
    onPrimaryContainer = Color(0xFF16619C),
    secondary = Color(0xFF1FA866),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE7F8EF),
    onSecondaryContainer = Color(0xFF137C49),
    background = Color(0xFFF3F7FB),
    onBackground = Color(0xFF152536),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF152536),
    surfaceVariant = Color(0xFFF8FBFE),
    onSurfaceVariant = Color(0xFF52687D),
    outline = Color(0xFFDCE7F2),
    error = Color(0xFFE5484D),
    onError = Color.White,
    errorContainer = Color(0xFFFDECEC),
    onErrorContainer = Color(0xFFE5484D)
)

private val IntraDarkColorScheme = darkColorScheme(
    primary = Color(0xFF38B3DF),
    onPrimary = Color(0xFF0A1929),
    primaryContainer = Color(0xFF17314A),
    onPrimaryContainer = Color(0xFF7CC4FA),
    secondary = Color(0xFF34D07E),
    onSecondary = Color(0xFF072617),
    secondaryContainer = Color(0xFF123426),
    onSecondaryContainer = Color(0xFF5DE29E),
    background = Color(0xFF0E1620),
    onBackground = Color(0xFFEAF1F8),
    surface = Color(0xFF16202C),
    onSurface = Color(0xFFEAF1F8),
    surfaceVariant = Color(0xFF1D2938),
    onSurfaceVariant = Color(0xFFA7B9CC),
    outline = Color(0xFF2B3A4C),
    error = Color(0xFFFF6B6B),
    onError = Color(0xFF2B0A0D),
    errorContainer = Color(0xFF3D1A1E),
    onErrorContainer = Color(0xFFFFB4AB)
)

private val IntraTypography = Typography(
    headlineMedium = TextStyle(
        fontSize = 26.sp,
        lineHeight = 32.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.4).sp
    ),
    titleLarge = TextStyle(
        fontSize = 20.sp,
        lineHeight = 26.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.SemiBold
    ),
    titleSmall = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.SemiBold
    ),
    bodyLarge = TextStyle(
        fontSize = 15.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.Normal
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Normal
    ),
    bodySmall = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Normal
    ),
    labelLarge = TextStyle(
        fontSize = 14.sp,
        lineHeight = 18.sp,
        fontWeight = FontWeight.SemiBold
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Medium
    ),
    labelSmall = TextStyle(
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontWeight = FontWeight.SemiBold
    )
)

private val IntraShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(26.dp)
)

@Composable
fun IntraTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    if (isDarkPaletteState.value != darkTheme) {
        isDarkPaletteState.value = darkTheme
    }
    CompositionLocalProvider(LocalIntraDarkTheme provides darkTheme) {
        MaterialTheme(
            colorScheme = if (darkTheme) IntraDarkColorScheme else IntraLightColorScheme,
            typography = IntraTypography,
            shapes = IntraShapes,
            content = content
        )
    }
}
