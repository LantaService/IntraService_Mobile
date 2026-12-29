package com.lantaservice.intra.ui.theme

import android.graphics.Typeface
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Immutable
data class StormThemeSpec(
    val id: String,
    val displayName: String,
    val isDark: Boolean,
    val backgroundHex: Long,
    val backgroundSecondaryHex: Long,
    val surfaceHex: Long,
    val surfaceMutedHex: Long,
    val elevatedHex: Long,
    val borderHex: Long
) {
    val background: Color get() = Color(backgroundHex)
    val backgroundSecondary: Color get() = Color(backgroundSecondaryHex)
    val surface: Color get() = Color(surfaceHex)
    val surfaceMuted: Color get() = Color(surfaceMutedHex)
    val elevated: Color get() = Color(elevatedHex)
    val border: Color get() = Color(borderHex)
    val textPrimary: Color get() = if (isDark) Color(0xFFFFFFFF) else Color(0xFF000000)
    val textSecondary: Color get() = if (isDark) Color(0xFFE2E8F0) else Color(0xFF1E293B)
    val textTertiary: Color get() = if (isDark) Color(0xFFCBD5E1) else Color(0xFF334155)
}

@Immutable
data class StormAccentSpec(
    val hex: String,
    val nameRu: String,
    val colorLong: Long
) {
    val color: Color get() = Color(colorLong)
    val deep: Color get() = lerp(color, Color.Black, 0.22f)
    val lightReadable: Color get() = lerp(color, Color.White, 0.42f)
    val cyanHighlight: Color get() = lerp(color, Color.White, 0.24f)
}

object StormThemeRegistry {
    const val DEFAULT_THEME_ID = "t01"
    const val DEFAULT_ACCENT_HEX = "#2563EB"
    const val DEFAULT_ICON_PACK = "studio_3d"
    const val PRIMARY_FONT_NAME = "Century Gothic"

    val themes: List<StormThemeSpec> = listOf(
        StormThemeSpec(
            id = "t01",
            displayName = "STORM DAY",
            isDark = false,
            backgroundHex = 0xFFF8FAFD,
            backgroundSecondaryHex = 0xFFEDF2F8,
            surfaceHex = 0xFFFFFFFF,
            surfaceMutedHex = 0xFFF1F5FB,
            elevatedHex = 0xFFE6EDF7,
            borderHex = 0x330F172A
        ),
        StormThemeSpec(
            id = "t02",
            displayName = "STORM NIGHT",
            isDark = true,
            backgroundHex = 0xFF06070A,
            backgroundSecondaryHex = 0xFF0D1016,
            surfaceHex = 0xFF12161F,
            surfaceMutedHex = 0xFF1B212E,
            elevatedHex = 0xFF242C3D,
            borderHex = 0x38FFFFFF
        ),
        StormThemeSpec(
            id = "t03",
            displayName = "STORM MIDNIGHT",
            isDark = true,
            backgroundHex = 0xFF0A091C,
            backgroundSecondaryHex = 0xFF121030,
            surfaceHex = 0xFF18163E,
            surfaceMutedHex = 0xFF221F54,
            elevatedHex = 0xFF2D296B,
            borderHex = 0x42BAC6FF
        ),
        StormThemeSpec(
            id = "t04",
            displayName = "STORM DREAM",
            isDark = false,
            backgroundHex = 0xFFE4D2FC,
            backgroundSecondaryHex = 0xFFD6BCF9,
            surfaceHex = 0xFFF7EEFF,
            surfaceMutedHex = 0xFFECDCFB,
            elevatedHex = 0xFFE0C8F8,
            borderHex = 0x576D28D9
        ),
        StormThemeSpec(
            id = "t05",
            displayName = "STORM ELEMENTS",
            isDark = false,
            backgroundHex = 0xFFEFEDE4,
            backgroundSecondaryHex = 0xFFE4E1D5,
            surfaceHex = 0xFFFCFBF7,
            surfaceMutedHex = 0xFFEDEAE0,
            elevatedHex = 0xFFE3DFD2,
            borderHex = 0x3D2D3E30
        ),
        StormThemeSpec(
            id = "t06",
            displayName = "STORM GOTHIC",
            isDark = true,
            backgroundHex = 0xFF100B14,
            backgroundSecondaryHex = 0xFF1A1221,
            surfaceHex = 0xFF21172B,
            surfaceMutedHex = 0xFF2D1F3A,
            elevatedHex = 0xFF39284A,
            borderHex = 0x42D8B4FE
        ),
        StormThemeSpec(
            id = "t07",
            displayName = "STORM ENERGY",
            isDark = true,
            backgroundHex = 0xFF09121E,
            backgroundSecondaryHex = 0xFF101E30,
            surfaceHex = 0xFF15273E,
            surfaceMutedHex = 0xFF1D3554,
            elevatedHex = 0xFF26456C,
            borderHex = 0x4D38BDF8
        ),
        StormThemeSpec(
            id = "t08",
            displayName = "STORM BLADE",
            isDark = true,
            backgroundHex = 0xFF0F1216,
            backgroundSecondaryHex = 0xFF181C22,
            surfaceHex = 0xFF1F252D,
            surfaceMutedHex = 0xFF29313B,
            elevatedHex = 0xFF343E4B,
            borderHex = 0x3DCBD5E1
        ),
        StormThemeSpec(
            id = "t09",
            displayName = "STORM ELECTRO",
            isDark = true,
            backgroundHex = 0xFF061522,
            backgroundSecondaryHex = 0xFF0B2236,
            surfaceHex = 0xFF102D47,
            surfaceMutedHex = 0xFF173D5E,
            elevatedHex = 0xFF1F4F78,
            borderHex = 0x5222D3EE
        ),
        StormThemeSpec(
            id = "t10",
            displayName = "STORM FANTASY",
            isDark = true,
            backgroundHex = 0xFF130E24,
            backgroundSecondaryHex = 0xFF1D1636,
            surfaceHex = 0xFF251C45,
            surfaceMutedHex = 0xFF31255A,
            elevatedHex = 0xFF3E3070,
            borderHex = 0x57EAC572
        ),
        StormThemeSpec(
            id = "t11",
            displayName = "STORM CYBERPUNK 2077",
            isDark = true,
            backgroundHex = 0xFF08070C,
            backgroundSecondaryHex = 0xFF14080E,
            surfaceHex = 0xFF1D0C14,
            surfaceMutedHex = 0xFF28101B,
            elevatedHex = 0xFF361524,
            borderHex = 0x7AFCEE0A
        ),
        StormThemeSpec(
            id = "t12",
            displayName = "STORM WARHAMMER 40K",
            isDark = true,
            backgroundHex = 0xFF0B0908,
            backgroundSecondaryHex = 0xFF16100E,
            surfaceHex = 0xFF1F1613,
            surfaceMutedHex = 0xFF2B1D19,
            elevatedHex = 0xFF382520,
            borderHex = 0x85D4AF37
        ),
        StormThemeSpec(
            id = "t13",
            displayName = "STORM CITY",
            isDark = false,
            backgroundHex = 0xFFB9C3D1,
            backgroundSecondaryHex = 0xFFA8B4C5,
            surfaceHex = 0xFFD3DCE7,
            surfaceMutedHex = 0xFFC6D1DF,
            elevatedHex = 0xFFB8C5D6,
            borderHex = 0x660F172A
        )
    )

    val accents: List<StormAccentSpec> = listOf(
        StormAccentSpec("#2563EB", "Электрик Синий", 0xFF2563EB),
        StormAccentSpec("#7C3AED", "Фиолетовый", 0xFF7C3AED),
        StormAccentSpec("#059669", "Изумрудный", 0xFF059669),
        StormAccentSpec("#0891B2", "Лазурный", 0xFF0891B2),
        StormAccentSpec("#B45309", "Янтарный", 0xFFB45309),
        StormAccentSpec("#EA580C", "Оранжевый", 0xFFEA580C),
        StormAccentSpec("#DC2626", "Рубиновый", 0xFFDC2626),
        StormAccentSpec("#DB2777", "Малиновый", 0xFFDB2777),
        StormAccentSpec("#4F46E5", "Индиго", 0xFF4F46E5),
        StormAccentSpec("#0F766E", "Бирюзовый", 0xFF0F766E),
        StormAccentSpec("#4D7C0F", "Оливковый", 0xFF4D7C0F),
        StormAccentSpec("#92400E", "Бронзовый", 0xFF92400E),
        StormAccentSpec("#475569", "Графитовый", 0xFF475569)
    )

    private val themesById = themes.associateBy { it.id.lowercase() }
    private val accentsByHex = accents.associateBy { it.hex.uppercase() }

    fun normalizeThemeId(rawPreference: String?, systemInDarkTheme: Boolean = false): String {
        val clean = rawPreference?.trim()?.lowercase().orEmpty()
        return when (clean) {
            "", "light" -> "t01"
            "dark" -> "t02"
            "system" -> if (systemInDarkTheme) "t02" else "t01"
            else -> themesById[clean]?.id ?: DEFAULT_THEME_ID
        }
    }

    fun resolveTheme(rawPreference: String?, systemInDarkTheme: Boolean = false): StormThemeSpec {
        val id = normalizeThemeId(rawPreference, systemInDarkTheme)
        return themesById[id] ?: themes.first()
    }

    fun resolveAccent(rawHex: String?): StormAccentSpec {
        val clean = rawHex?.trim()?.uppercase().orEmpty()
        val normalized = if (clean.startsWith("#")) clean else if (clean.isNotEmpty()) "#$clean" else ""
        return accentsByHex[normalized] ?: accents.first()
    }
}

private val activeThemeState = mutableStateOf(StormThemeRegistry.themes.first())
private val activeAccentState = mutableStateOf(StormThemeRegistry.accents.first())

val LocalIntraDarkTheme = staticCompositionLocalOf { false }
val LocalStormTheme = staticCompositionLocalOf { StormThemeRegistry.themes.first() }
val LocalStormAccent = staticCompositionLocalOf { StormThemeRegistry.accents.first() }

object IntraColors {
    val BrandBlueDeep: Color
        get() = activeAccentState.value.deep
    val BrandBlueMid: Color
        get() = activeAccentState.value.color
    val BrandCyan: Color
        get() = activeAccentState.value.cyanHighlight
    val BrandPrimary: Color
        get() = activeAccentState.value.color
    val BrandSteelBorder: Color
        get() = activeThemeState.value.border

    val SubtleBorder: Color
        get() = activeThemeState.value.border

    val EmeraldSuccess = Color(0xFF059669)
    val EmeraldDeep: Color
        get() = if (activeThemeState.value.isDark) Color(0xFF34D399) else Color(0xFF047857)
    val EmeraldTint: Color
        get() = if (activeThemeState.value.isDark) Color(0xFF0E2F23) else Color(0xFFE7F8EF)

    val SkyTint: Color
        get() = activeAccentState.value.color.copy(alpha = if (activeThemeState.value.isDark) 0.22f else 0.14f)
    val SkyText: Color
        get() = if (activeThemeState.value.isDark) activeAccentState.value.lightReadable else activeAccentState.value.deep

    val WarningAmber: Color
        get() = if (activeThemeState.value.isDark) Color(0xFFFBBF24) else Color(0xFFB45309)
    val WarningTint: Color
        get() = if (activeThemeState.value.isDark) Color(0xFF3A2B12) else Color(0xFFFEF3C7)

    val ErrorRed: Color
        get() = if (activeThemeState.value.isDark) Color(0xFFFF6B6B) else Color(0xFFDC2626)
    val ErrorTint: Color
        get() = if (activeThemeState.value.isDark) Color(0xFF3D1A1E) else Color(0xFFFDECEC)

    val BackgroundIce: Color
        get() = activeThemeState.value.background
    val SurfaceWhite: Color
        get() = activeThemeState.value.surface
    val SurfaceMuted: Color
        get() = activeThemeState.value.surfaceMuted
    val SurfaceElevated: Color
        get() = activeThemeState.value.elevated

    val TextPrimary: Color
        get() = activeThemeState.value.textPrimary
    val TextSecondary: Color
        get() = activeThemeState.value.textSecondary
    val TextTertiary: Color
        get() = activeThemeState.value.textTertiary

    val ActiveSelectionBg: Color
        get() = activeAccentState.value.color.copy(alpha = 0.14f)
}

private fun buildColorScheme(theme: StormThemeSpec, accent: StormAccentSpec) = if (theme.isDark) {
    darkColorScheme(
        primary = accent.color,
        onPrimary = Color.White,
        primaryContainer = accent.color.copy(alpha = 0.22f),
        onPrimaryContainer = Color.White,
        secondary = Color(0xFF059669),
        onSecondary = Color.White,
        secondaryContainer = Color(0xFF0E2F23),
        onSecondaryContainer = Color(0xFF34D399),
        background = theme.background,
        onBackground = theme.textPrimary,
        surface = theme.surface,
        onSurface = theme.textPrimary,
        surfaceVariant = theme.surfaceMuted,
        onSurfaceVariant = theme.textSecondary,
        outline = theme.border,
        error = Color(0xFFFF6B6B),
        onError = Color(0xFF2B0A0D),
        errorContainer = Color(0xFF3D1A1E),
        onErrorContainer = Color(0xFFFFB4AB)
    )
} else {
    lightColorScheme(
        primary = accent.color,
        onPrimary = Color.White,
        primaryContainer = accent.color.copy(alpha = 0.14f),
        onPrimaryContainer = theme.textPrimary,
        secondary = Color(0xFF059669),
        onSecondary = Color.White,
        secondaryContainer = Color(0xFFE7F8EF),
        onSecondaryContainer = Color(0xFF047857),
        background = theme.background,
        onBackground = theme.textPrimary,
        surface = theme.surface,
        onSurface = theme.textPrimary,
        surfaceVariant = theme.surfaceMuted,
        onSurfaceVariant = theme.textSecondary,
        outline = theme.border,
        error = Color(0xFFDC2626),
        onError = Color.White,
        errorContainer = Color(0xFFFDECEC),
        onErrorContainer = Color(0xFFDC2626)
    )
}

private val StormGeometricFontFamily: FontFamily by lazy {
    runCatching {
        val tf = Typeface.create(StormThemeRegistry.PRIMARY_FONT_NAME, Typeface.NORMAL)
        if (tf != null) FontFamily(tf) else FontFamily.SansSerif
    }.getOrDefault(FontFamily.SansSerif)
}

private val IntraTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.4).sp
    ),
    titleLarge = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.Bold
    ),
    titleSmall = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Bold
    ),
    bodyLarge = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 15.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.Normal
    ),
    bodyMedium = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Normal
    ),
    bodySmall = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Normal
    ),
    labelLarge = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 14.sp,
        lineHeight = 18.sp,
        fontWeight = FontWeight.Bold
    ),
    labelMedium = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.SemiBold
    ),
    labelSmall = TextStyle(
        fontFamily = StormGeometricFontFamily,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontWeight = FontWeight.Bold
    )
)

val HyperionControlShape = RoundedCornerShape(6.dp)
val HyperionPanelShape = RoundedCornerShape(8.dp)

private val IntraShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(8.dp),
    extraLarge = RoundedCornerShape(8.dp)
)

@Composable
fun IntraTheme(
    darkTheme: Boolean? = null,
    themeId: String = StormThemeRegistry.DEFAULT_THEME_ID,
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    iconPack: String = StormThemeRegistry.DEFAULT_ICON_PACK,
    content: @Composable () -> Unit
) {
    val systemDark = isSystemInDarkTheme()
    val effectivePref = when {
        darkTheme == true && themeId == StormThemeRegistry.DEFAULT_THEME_ID -> "t02"
        darkTheme == false && themeId == StormThemeRegistry.DEFAULT_THEME_ID -> "t01"
        else -> themeId
    }
    val resolvedTheme = StormThemeRegistry.resolveTheme(effectivePref, systemDark)
    val resolvedAccent = StormThemeRegistry.resolveAccent(accentHex)
    val resolvedPack = StormIconPack.fromId(iconPack)

    if (activeThemeState.value != resolvedTheme) {
        activeThemeState.value = resolvedTheme
    }
    if (activeAccentState.value != resolvedAccent) {
        activeAccentState.value = resolvedAccent
    }

    CompositionLocalProvider(
        LocalIntraDarkTheme provides resolvedTheme.isDark,
        LocalStormTheme provides resolvedTheme,
        LocalStormAccent provides resolvedAccent,
        LocalStormIconPack provides resolvedPack
    ) {
        MaterialTheme(
            colorScheme = buildColorScheme(resolvedTheme, resolvedAccent),
            typography = IntraTypography,
            shapes = IntraShapes,
            content = content
        )
    }
}
