package com.lantaservice.intra.ui.theme

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

enum class HyperionIconType {
    USERS,
    MAP,
    CHART,
    HISTORY,
    LOGS,
    WORK,
    COMPLETED,
    PENDING,
    OBSERVER,
    ARCHIVE,
    OVERDUE,
    SETTINGS,
    REFRESH,
    LOGOUT,
    ROLE_SWITCH,
    CALENDAR
}

enum class StormIconPack(val id: String, val label: String) {
    SCULPTED_TOY_HD("sculpted_toy_hd", "Точеная 3D-Миниатюра HD"),
    ULTRA_GLOSS_3D("ultra_gloss_3d", "Ультра-четкий Нео-3D Глянец"),
    JEWEL_ENAMEL_CHROME("jewel_enamel_chrome", "Ювелирная Эмаль и Хром"),
    HYPER_VECTOR_25D("hyper_vector_25d", "Кристальный Гипер-Вектор 2.5D"),
    STUDIO_CEL_VIVID("studio_cel_vivid", "Нео-Поп Цел-Шейдинг 3D"),
    ANODIZED_NEON_PRECISION("anodized_neon_precision", "Анодированный Титан и Неон"),
    CRISP_OPTICAL_GLASS("crisp_optical_glass", "Оптический Кристалл"),
    VIVID_PORCELAIN_3D("vivid_porcelain_3d", "Глазурованная 3D-Керамика HD"),
    PREMIUM_INK_VIVID("premium_ink_vivid", "Премиум Иллюстрация (Ink & Vivid)"),
    LUXE_ELECTRO_3D("luxe_electro_3d", "Кибер-Золото и Электро");

    val isUnboxed: Boolean get() = true

    companion object {
        val DEFAULT: StormIconPack = SCULPTED_TOY_HD

        fun fromId(raw: String?): StormIconPack {
            val clean = raw?.trim()?.lowercase().orEmpty()
            if (clean.isEmpty()) return DEFAULT
            return entries.firstOrNull { it.id == clean } ?: DEFAULT
        }
    }
}

val LocalStormIconPack = staticCompositionLocalOf { StormIconPack.DEFAULT }

@Immutable
data class HyperionIconPalette(
    val sky: Color,
    val cyan: Color,
    val indigo: Color,
    val emerald: Color,
    val teal: Color,
    val amber: Color,
    val orange: Color,
    val rose: Color,
    val violet: Color,
    val slate: Color,
    val inkOutline: Color
)

object HyperionIconColors {
    val Light = HyperionIconPalette(
        sky = Color(0xFF0284C7),
        cyan = Color(0xFF0891B2),
        indigo = Color(0xFF4F46E5),
        emerald = Color(0xFF059669),
        teal = Color(0xFF0D9488),
        amber = Color(0xFFB45309),
        orange = Color(0xFFEA580C),
        rose = Color(0xFFDC2626),
        violet = Color(0xFF7C3AED),
        slate = Color(0xFF475569),
        inkOutline = Color(0xFF0F172A)
    )

    val Dark = HyperionIconPalette(
        sky = Color(0xFF38BDF8),
        cyan = Color(0xFF22D3EE),
        indigo = Color(0xFF818CF8),
        emerald = Color(0xFF34D399),
        teal = Color(0xFF2DD4BF),
        amber = Color(0xFFFBBF24),
        orange = Color(0xFFFB923C),
        rose = Color(0xFFF87171),
        violet = Color(0xFFA78BFA),
        slate = Color(0xFFCBD5E1),
        inkOutline = Color(0xFFFFFFFF)
    )

    val OnDarkHeader = HyperionIconPalette(
        sky = Color(0xFFE0F2FE),
        cyan = Color(0xFF67E8F9),
        indigo = Color(0xFFFFFFFF),
        emerald = Color(0xFF6EE7B7),
        teal = Color(0xFF5EEAD4),
        amber = Color(0xFFFDE047),
        orange = Color(0xFFFDBA74),
        rose = Color(0xFFFCA5A5),
        violet = Color(0xFFDDD6FE),
        slate = Color(0xFFF8FAFC),
        inkOutline = Color(0xFFFFFFFF)
    )

    fun paletteFor(isDark: Boolean): HyperionIconPalette = if (isDark) Dark else Light

    fun semanticColorsFor(icon: HyperionIconType, isDark: Boolean): Pair<Color, Color> {
        val p = paletteFor(isDark)
        return when (icon) {
            HyperionIconType.USERS -> p.sky to p.indigo
            HyperionIconType.MAP -> p.teal to p.emerald
            HyperionIconType.CHART -> p.sky to p.emerald
            HyperionIconType.HISTORY -> p.violet to p.sky
            HyperionIconType.LOGS -> p.violet to p.emerald
            HyperionIconType.WORK -> p.sky to p.indigo
            HyperionIconType.COMPLETED -> p.emerald to p.teal
            HyperionIconType.PENDING -> p.amber to p.orange
            HyperionIconType.OBSERVER -> p.indigo to p.teal
            HyperionIconType.ARCHIVE -> p.violet to p.teal
            HyperionIconType.OVERDUE -> p.rose to p.amber
            HyperionIconType.SETTINGS -> p.indigo to p.cyan
            HyperionIconType.REFRESH -> p.cyan to p.sky
            HyperionIconType.LOGOUT -> p.rose to p.orange
            HyperionIconType.ROLE_SWITCH -> p.teal to p.sky
            HyperionIconType.CALENDAR -> p.sky to p.emerald
        }
    }

    fun accentTintFor(icon: HyperionIconType, isDark: Boolean): Color =
        semanticColorsFor(icon, isDark).first
}

@Composable
fun HyperionIcon(
    icon: HyperionIconType,
    modifier: Modifier = Modifier,
    size: Dp = 18.dp,
    pack: StormIconPack = LocalStormIconPack.current,
    isDark: Boolean = LocalIntraDarkTheme.current,
    onDarkHeader: Boolean = false,
    contentDescription: String? = null
) {
    val palette = if (onDarkHeader) {
        HyperionIconColors.OnDarkHeader
    } else {
        HyperionIconColors.paletteFor(isDark)
    }
    val semanticsModifier = if (!contentDescription.isNullOrBlank()) {
        modifier.semantics { this.contentDescription = contentDescription }
    } else {
        modifier
    }

    Canvas(modifier = semanticsModifier.size(size)) {
        drawHyperionIcon(
            icon = icon,
            palette = palette,
            pack = pack,
            onDarkHeader = onDarkHeader
        )
    }
}

@Composable
fun HyperionIconWell(
    icon: HyperionIconType,
    modifier: Modifier = Modifier,
    pack: StormIconPack = LocalStormIconPack.current,
    isDark: Boolean = LocalIntraDarkTheme.current,
    size: Dp = 28.dp,
    glyphSize: Dp = 18.dp,
    @Suppress("UNUSED_PARAMETER") accentTint: Color = HyperionIconColors.accentTintFor(icon, isDark),
    onDarkHeader: Boolean = false,
    onClick: (() -> Unit)? = null,
    contentDescription: String? = null
) {
    val shape = RoundedCornerShape(6.dp)
    val baseModifier = if (onClick != null) {
        modifier
            .size(size)
            .clip(shape)
            .clickable(role = Role.Button, onClick = onClick)
    } else {
        modifier.size(size)
    }

    // STORM PRISM 5.0.0: unboxed icons (zero square backing plate, zero blur).
    Box(
        modifier = baseModifier,
        contentAlignment = Alignment.Center
    ) {
        HyperionIcon(
            icon = icon,
            size = glyphSize,
            pack = pack,
            isDark = isDark,
            onDarkHeader = onDarkHeader,
            contentDescription = contentDescription
        )
    }
}

private enum class IconRenderPass {
    DEPTH_3D,
    DEPTH_FAR,
    BEVEL_ACCENT,
    INK_UNDER,
    MAIN,
    ENAMEL_GLOSS,
    SPECULAR_RIM,
    INK_OVER
}

private fun DrawScope.drawHyperionIcon(
    icon: HyperionIconType,
    palette: HyperionIconPalette,
    pack: StormIconPack,
    onDarkHeader: Boolean
) {
    val unit = size.minDimension / 24f
    val secondaryAlpha = when (pack) {
        StormIconPack.SCULPTED_TOY_HD -> 0.96f
        StormIconPack.ULTRA_GLOSS_3D -> 0.98f
        StormIconPack.JEWEL_ENAMEL_CHROME -> 0.95f
        StormIconPack.HYPER_VECTOR_25D -> 0.90f
        StormIconPack.STUDIO_CEL_VIVID -> 1.00f
        StormIconPack.ANODIZED_NEON_PRECISION -> 0.92f
        StormIconPack.CRISP_OPTICAL_GLASS -> 0.78f
        StormIconPack.VIVID_PORCELAIN_3D -> 0.96f
        StormIconPack.PREMIUM_INK_VIVID -> 0.92f
        StormIconPack.LUXE_ELECTRO_3D -> 0.96f
    }
    val strokeW = (1.8f * unit).coerceAtLeast(1.2f)
    val inkContour = when (pack) {
        StormIconPack.JEWEL_ENAMEL_CHROME -> if (onDarkHeader) Color(0xFFF8FAFC) else Color(0xFFCBD5E1)
        StormIconPack.ANODIZED_NEON_PRECISION -> if (onDarkHeader) Color(0xFF67E8F9) else palette.cyan
        StormIconPack.LUXE_ELECTRO_3D -> Color(0xFFFBBF24)
        StormIconPack.CRISP_OPTICAL_GLASS -> Color.White.copy(alpha = if (onDarkHeader) 0.94f else 0.88f)
        StormIconPack.STUDIO_CEL_VIVID -> if (onDarkHeader) Color(0xFF0F172A) else Color(0xFF0B1120)
        else -> if (onDarkHeader) Color.White.copy(alpha = 0.90f) else palette.inkOutline.copy(alpha = 0.84f)
    }
    val inkWidth = when (pack) {
        StormIconPack.STUDIO_CEL_VIVID -> 1.25f
        StormIconPack.PREMIUM_INK_VIVID -> 1.05f
        StormIconPack.JEWEL_ENAMEL_CHROME -> 1.0f
        StormIconPack.LUXE_ELECTRO_3D -> 0.95f
        StormIconPack.ANODIZED_NEON_PRECISION -> 0.85f
        else -> 0.75f
    }
    val depthColor = when (pack) {
        StormIconPack.ANODIZED_NEON_PRECISION -> palette.slate.copy(alpha = if (onDarkHeader) 0.42f else 0.30f)
        StormIconPack.LUXE_ELECTRO_3D -> Color(0xFF0EA5E9).copy(alpha = 0.50f)
        StormIconPack.HYPER_VECTOR_25D -> palette.cyan.copy(alpha = if (onDarkHeader) 0.44f else 0.36f)
        StormIconPack.CRISP_OPTICAL_GLASS -> palette.sky.copy(alpha = 0.32f)
        else -> if (onDarkHeader) Color.Black.copy(alpha = 0.38f) else palette.inkOutline.copy(alpha = 0.24f)
    }
    val bevelColor = when (pack) {
        StormIconPack.HYPER_VECTOR_25D -> palette.indigo.copy(alpha = 0.52f)
        StormIconPack.LUXE_ELECTRO_3D -> Color(0xFF22D3EE).copy(alpha = 0.65f)
        StormIconPack.JEWEL_ENAMEL_CHROME -> Color(0xFFE2E8F0).copy(alpha = 0.86f)
        StormIconPack.ANODIZED_NEON_PRECISION -> Color(0xFF22D3EE).copy(alpha = 0.78f)
        else -> palette.sky.copy(alpha = 0.34f)
    }
    val enamelGloss = when (pack) {
        StormIconPack.ULTRA_GLOSS_3D -> Color.White.copy(alpha = if (onDarkHeader) 0.70f else 0.82f)
        StormIconPack.VIVID_PORCELAIN_3D -> Color.White.copy(alpha = if (onDarkHeader) 0.68f else 0.78f)
        StormIconPack.CRISP_OPTICAL_GLASS -> Color.White.copy(alpha = 0.76f)
        StormIconPack.LUXE_ELECTRO_3D -> Color(0xFFFDE047).copy(alpha = 0.78f)
        StormIconPack.JEWEL_ENAMEL_CHROME -> Color(0xFFF8FAFC).copy(alpha = 0.80f)
        else -> Color.White.copy(alpha = if (onDarkHeader) 0.50f else 0.62f)
    }
    val specularColor = when (pack) {
        StormIconPack.LUXE_ELECTRO_3D -> Color(0xFFFEF08A).copy(alpha = 0.86f)
        StormIconPack.ANODIZED_NEON_PRECISION -> Color(0xFF67E8F9).copy(alpha = 0.82f)
        else -> Color.White.copy(alpha = if (onDarkHeader) 0.62f else 0.72f)
    }

    fun px(v: Float): Float = v * unit
    fun pt(x: Float, y: Float): Offset = Offset(px(x), px(y))

    fun fillPath(pass: IconRenderPass, path: Path, color: Color, structural: Boolean = true) {
        when (pass) {
            IconRenderPass.DEPTH_3D, IconRenderPass.DEPTH_FAR -> if (structural) drawPath(path, color = depthColor)
            IconRenderPass.BEVEL_ACCENT -> if (structural) drawPath(path, color = bevelColor)
            IconRenderPass.INK_UNDER -> Unit
            IconRenderPass.MAIN -> drawPath(path, color = color)
            IconRenderPass.ENAMEL_GLOSS -> if (structural) {
                drawPath(
                    path,
                    color = enamelGloss,
                    style = Stroke(width = px(0.75f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
            IconRenderPass.SPECULAR_RIM -> if (structural) {
                drawPath(
                    path,
                    color = specularColor,
                    style = Stroke(width = px(0.55f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
            IconRenderPass.INK_OVER -> if (structural) {
                drawPath(
                    path,
                    color = inkContour,
                    style = Stroke(width = px(inkWidth), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
        }
    }

    fun fillCircle(pass: IconRenderPass, center: Offset, radius: Float, color: Color, structural: Boolean = true) {
        when (pass) {
            IconRenderPass.DEPTH_3D, IconRenderPass.DEPTH_FAR -> if (structural) drawCircle(color = depthColor, radius = radius, center = center)
            IconRenderPass.BEVEL_ACCENT -> if (structural) drawCircle(color = bevelColor, radius = radius, center = center)
            IconRenderPass.INK_UNDER -> Unit
            IconRenderPass.MAIN -> drawCircle(color = color, radius = radius, center = center)
            IconRenderPass.ENAMEL_GLOSS -> if (structural) {
                drawCircle(
                    color = enamelGloss,
                    radius = radius,
                    center = center,
                    style = Stroke(width = px(0.75f))
                )
            }
            IconRenderPass.SPECULAR_RIM -> if (structural) {
                drawCircle(
                    color = specularColor,
                    radius = radius,
                    center = center,
                    style = Stroke(width = px(0.55f))
                )
            }
            IconRenderPass.INK_OVER -> if (structural) {
                drawCircle(
                    color = inkContour,
                    radius = radius,
                    center = center,
                    style = Stroke(width = px(inkWidth))
                )
            }
        }
    }

    fun fillRoundRect(
        pass: IconRenderPass,
        topLeft: Offset,
        rectSize: Size,
        cornerRadius: CornerRadius,
        color: Color,
        structural: Boolean = true
    ) {
        when (pass) {
            IconRenderPass.DEPTH_3D, IconRenderPass.DEPTH_FAR -> if (structural) {
                drawRoundRect(color = depthColor, topLeft = topLeft, size = rectSize, cornerRadius = cornerRadius)
            }
            IconRenderPass.BEVEL_ACCENT -> if (structural) {
                drawRoundRect(color = bevelColor, topLeft = topLeft, size = rectSize, cornerRadius = cornerRadius)
            }
            IconRenderPass.INK_UNDER -> Unit
            IconRenderPass.MAIN -> drawRoundRect(
                color = color,
                topLeft = topLeft,
                size = rectSize,
                cornerRadius = cornerRadius
            )
            IconRenderPass.ENAMEL_GLOSS -> if (structural) {
                drawRoundRect(
                    color = enamelGloss,
                    topLeft = topLeft,
                    size = rectSize,
                    cornerRadius = cornerRadius,
                    style = Stroke(width = px(0.75f), join = StrokeJoin.Round)
                )
            }
            IconRenderPass.SPECULAR_RIM -> if (structural) {
                drawRoundRect(
                    color = specularColor,
                    topLeft = topLeft,
                    size = rectSize,
                    cornerRadius = cornerRadius,
                    style = Stroke(width = px(0.55f), join = StrokeJoin.Round)
                )
            }
            IconRenderPass.INK_OVER -> if (structural) {
                drawRoundRect(
                    color = inkContour,
                    topLeft = topLeft,
                    size = rectSize,
                    cornerRadius = cornerRadius,
                    style = Stroke(width = px(inkWidth), join = StrokeJoin.Round)
                )
            }
        }
    }

    fun strokePath(
        pass: IconRenderPass,
        path: Path,
        color: Color,
        width: Float,
        structural: Boolean = true
    ) {
        when (pass) {
            IconRenderPass.DEPTH_3D, IconRenderPass.DEPTH_FAR -> if (structural) {
                drawPath(
                    path,
                    color = depthColor,
                    style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
            IconRenderPass.BEVEL_ACCENT -> if (structural) {
                drawPath(
                    path,
                    color = bevelColor,
                    style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
            IconRenderPass.INK_UNDER -> if (structural) {
                drawPath(
                    path,
                    color = inkContour,
                    style = Stroke(width = width + px(inkWidth * 1.45f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
            IconRenderPass.MAIN -> drawPath(
                path,
                color = color,
                style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round)
            )
            IconRenderPass.ENAMEL_GLOSS -> if (structural) {
                drawPath(
                    path,
                    color = enamelGloss,
                    style = Stroke(
                        width = (width * 0.36f).coerceAtLeast(0.8f),
                        cap = StrokeCap.Round,
                        join = StrokeJoin.Round
                    )
                )
            }
            IconRenderPass.SPECULAR_RIM -> if (structural) {
                drawPath(
                    path,
                    color = specularColor,
                    style = Stroke(
                        width = (width * 0.28f).coerceAtLeast(0.65f),
                        cap = StrokeCap.Round,
                        join = StrokeJoin.Round
                    )
                )
            }
            IconRenderPass.INK_OVER -> Unit
        }
    }

    fun strokeLine(
        pass: IconRenderPass,
        start: Offset,
        end: Offset,
        color: Color,
        width: Float,
        structural: Boolean = true
    ) {
        when (pass) {
            IconRenderPass.DEPTH_3D, IconRenderPass.DEPTH_FAR -> if (structural) {
                drawLine(color = depthColor, start = start, end = end, strokeWidth = width, cap = StrokeCap.Round)
            }
            IconRenderPass.BEVEL_ACCENT -> if (structural) {
                drawLine(color = bevelColor, start = start, end = end, strokeWidth = width, cap = StrokeCap.Round)
            }
            IconRenderPass.INK_UNDER -> if (structural) {
                drawLine(
                    color = inkContour,
                    start = start,
                    end = end,
                    strokeWidth = width + px(inkWidth * 1.45f),
                    cap = StrokeCap.Round
                )
            }
            IconRenderPass.MAIN -> drawLine(
                color = color,
                start = start,
                end = end,
                strokeWidth = width,
                cap = StrokeCap.Round
            )
            IconRenderPass.ENAMEL_GLOSS -> if (structural) {
                drawLine(
                    color = enamelGloss,
                    start = start,
                    end = end,
                    strokeWidth = (width * 0.36f).coerceAtLeast(0.8f),
                    cap = StrokeCap.Round
                )
            }
            IconRenderPass.SPECULAR_RIM -> if (structural) {
                drawLine(
                    color = specularColor,
                    start = start,
                    end = end,
                    strokeWidth = (width * 0.28f).coerceAtLeast(0.65f),
                    cap = StrokeCap.Round
                )
            }
            IconRenderPass.INK_OVER -> Unit
        }
    }

    fun strokeArc(
        pass: IconRenderPass,
        startAngle: Float,
        sweepAngle: Float,
        topLeft: Offset,
        arcSize: Size,
        color: Color,
        width: Float,
        structural: Boolean = true
    ) {
        when (pass) {
            IconRenderPass.DEPTH_3D, IconRenderPass.DEPTH_FAR -> if (structural) {
                drawArc(
                    color = depthColor,
                    startAngle = startAngle,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = width, cap = StrokeCap.Round)
                )
            }
            IconRenderPass.BEVEL_ACCENT -> if (structural) {
                drawArc(
                    color = bevelColor,
                    startAngle = startAngle,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = width, cap = StrokeCap.Round)
                )
            }
            IconRenderPass.INK_UNDER -> if (structural) {
                drawArc(
                    color = inkContour,
                    startAngle = startAngle,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = width + px(inkWidth * 1.45f), cap = StrokeCap.Round)
                )
            }
            IconRenderPass.MAIN -> drawArc(
                color = color,
                startAngle = startAngle,
                sweepAngle = sweepAngle,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = width, cap = StrokeCap.Round)
            )
            IconRenderPass.ENAMEL_GLOSS -> if (structural) {
                drawArc(
                    color = enamelGloss,
                    startAngle = startAngle,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = (width * 0.36f).coerceAtLeast(0.8f), cap = StrokeCap.Round)
                )
            }
            IconRenderPass.SPECULAR_RIM -> if (structural) {
                drawArc(
                    color = specularColor,
                    startAngle = startAngle,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = (width * 0.28f).coerceAtLeast(0.65f), cap = StrokeCap.Round)
                )
            }
            IconRenderPass.INK_OVER -> Unit
        }
    }

    fun renderIcon(pass: IconRenderPass) {
        when (icon) {
            HyperionIconType.USERS -> {
                val rearHeadCenter = pt(16.6f, 7.6f)
                val rearBody = Path().apply {
                    moveTo(px(14.5f), px(18.5f))
                    cubicTo(px(14.8f), px(14.6f), px(16.2f), px(13.2f), px(18.4f), px(13.2f))
                    cubicTo(px(20.6f), px(13.2f), px(22.0f), px(14.8f), px(22.2f), px(18.5f))
                    close()
                }
                val mainHeadCenter = pt(9.2f, 7.0f)
                val mainBody = Path().apply {
                    moveTo(px(2.4f), px(19.6f))
                    cubicTo(px(2.6f), px(14.6f), px(5.4f), px(12.8f), px(9.2f), px(12.8f))
                    cubicTo(px(13.0f), px(12.8f), px(15.8f), px(14.6f), px(16.0f), px(19.6f))
                    close()
                }
                fillCircle(pass, rearHeadCenter, px(3.1f), palette.indigo.copy(alpha = secondaryAlpha))
                fillPath(pass, rearBody, palette.indigo.copy(alpha = secondaryAlpha))
                fillCircle(pass, mainHeadCenter, px(3.8f), palette.sky)
                fillPath(pass, mainBody, palette.sky)
                fillCircle(pass, pt(19.6f, 18.6f), px(1.6f), palette.emerald)
            }

            HyperionIconType.MAP -> {
                val leftPanel = Path().apply {
                    moveTo(px(2.5f), px(5.2f))
                    lineTo(px(8.8f), px(3.0f))
                    lineTo(px(8.8f), px(18.6f))
                    lineTo(px(2.5f), px(20.8f))
                    close()
                }
                val midPanel = Path().apply {
                    moveTo(px(8.8f), px(3.0f))
                    lineTo(px(15.2f), px(5.4f))
                    lineTo(px(15.2f), px(21.0f))
                    lineTo(px(8.8f), px(18.6f))
                    close()
                }
                val rightPanel = Path().apply {
                    moveTo(px(15.2f), px(5.4f))
                    lineTo(px(21.5f), px(3.2f))
                    lineTo(px(21.5f), px(18.8f))
                    lineTo(px(15.2f), px(21.0f))
                    close()
                }
                fillPath(pass, leftPanel, palette.teal)
                fillPath(pass, midPanel, palette.emerald.copy(alpha = secondaryAlpha))
                fillPath(pass, rightPanel, palette.teal)
                fillCircle(pass, pt(12.0f, 11.2f), px(2.2f), palette.sky)
                fillCircle(pass, pt(12.0f, 11.2f), px(0.9f), Color.White, structural = false)
            }

            HyperionIconType.CHART -> {
                val corner = CornerRadius(px(1.2f), px(1.2f))
                fillRoundRect(pass, pt(3.0f, 12.2f), Size(px(4.2f), px(8.8f)), corner, palette.sky)
                fillRoundRect(
                    pass,
                    pt(9.9f, 7.6f),
                    Size(px(4.2f), px(13.4f)),
                    corner,
                    palette.indigo.copy(alpha = secondaryAlpha)
                )
                fillRoundRect(pass, pt(16.8f, 3.6f), Size(px(4.2f), px(17.4f)), corner, palette.emerald)
                val trend = Path().apply {
                    moveTo(px(4.2f), px(9.2f))
                    lineTo(px(11.6f), px(5.0f))
                    lineTo(px(18.9f), px(2.4f))
                }
                strokePath(pass, trend, palette.amber, px(1.7f))
            }

            HyperionIconType.HISTORY -> {
                strokeArc(
                    pass = pass,
                    startAngle = -50f,
                    sweepAngle = 290f,
                    topLeft = pt(4.0f, 4.0f),
                    arcSize = Size(px(16.0f), px(16.0f)),
                    color = palette.sky,
                    width = px(2.3f)
                )
                val arrow = Path().apply {
                    moveTo(px(2.4f), px(7.6f))
                    lineTo(px(5.2f), px(11.0f))
                    lineTo(px(8.2f), px(7.8f))
                    close()
                }
                fillPath(pass, arrow, palette.sky)
                strokeLine(
                    pass,
                    pt(12.2f, 7.8f),
                    pt(12.2f, 12.6f),
                    palette.violet.copy(alpha = secondaryAlpha),
                    px(2.1f)
                )
                strokeLine(pass, pt(12.2f, 12.6f), pt(15.8f, 14.8f), palette.emerald, px(2.1f))
            }

            HyperionIconType.LOGS -> {
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(2.5f, 4.0f),
                    rectSize = Size(px(19.0f), px(16.0f)),
                    cornerRadius = CornerRadius(px(2.5f), px(2.5f)),
                    color = palette.violet
                )
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(4.2f, 7.4f),
                    rectSize = Size(px(15.6f), px(10.8f)),
                    cornerRadius = CornerRadius(px(1.4f), px(1.4f)),
                    color = palette.indigo.copy(alpha = if (pack == StormIconPack.CRISP_OPTICAL_GLASS) 0.44f else 0.25f),
                    structural = false
                )
                val prompt = Path().apply {
                    moveTo(px(6.5f), px(10.0f))
                    lineTo(px(10.0f), px(12.8f))
                    lineTo(px(6.5f), px(15.6f))
                }
                strokePath(pass, prompt, palette.emerald, px(2.0f))
                strokeLine(pass, pt(12.0f, 15.6f), pt(17.2f, 15.6f), palette.cyan, px(2.0f))
            }

            HyperionIconType.WORK -> {
                val wrench = Path().apply {
                    moveTo(px(21.4f), px(18.6f))
                    lineTo(px(13.2f), px(10.4f))
                    cubicTo(px(14.0f), px(8.1f), px(13.5f), px(5.4f), px(11.6f), px(3.5f))
                    cubicTo(px(9.7f), px(1.6f), px(6.9f), px(1.2f), px(4.6f), px(2.3f))
                    lineTo(px(8.6f), px(6.3f))
                    lineTo(px(6.3f), px(8.6f))
                    lineTo(px(2.3f), px(4.6f))
                    cubicTo(px(1.2f), px(6.9f), px(1.6f), px(9.7f), px(3.5f), px(11.6f))
                    cubicTo(px(5.4f), px(13.5f), px(8.1f), px(14.0f), px(10.4f), px(13.2f))
                    lineTo(px(18.6f), px(21.4f))
                    cubicTo(px(19.2f), px(22.0f), px(20.2f), px(22.0f), px(20.8f), px(21.4f))
                    lineTo(px(21.4f), px(20.8f))
                    cubicTo(px(22.0f), px(20.2f), px(22.0f), px(19.2f), px(21.4f), px(18.6f))
                    close()
                }
                fillPath(pass, wrench, palette.sky)
                fillCircle(pass, pt(18.9f, 18.9f), px(1.8f), palette.indigo.copy(alpha = secondaryAlpha))
            }

            HyperionIconType.COMPLETED -> {
                val shield = Path().apply {
                    moveTo(px(12.0f), px(2.4f))
                    lineTo(px(20.0f), px(5.8f))
                    lineTo(px(20.0f), px(11.6f))
                    cubicTo(px(20.0f), px(16.4f), px(16.6f), px(20.2f), px(12.0f), px(21.8f))
                    cubicTo(px(7.4f), px(20.2f), px(4.0f), px(16.4f), px(4.0f), px(11.6f))
                    lineTo(px(4.0f), px(5.8f))
                    close()
                }
                val shieldInnerHighlight = Path().apply {
                    moveTo(px(12.0f), px(4.6f))
                    lineTo(px(18.0f), px(7.2f))
                    lineTo(px(18.0f), px(11.4f))
                    cubicTo(px(18.0f), px(14.8f), px(15.6f), px(17.8f), px(12.0f), px(19.2f))
                    lineTo(px(12.0f), px(4.6f))
                    close()
                }
                fillPath(pass, shield, palette.emerald)
                fillPath(pass, shieldInnerHighlight, palette.teal.copy(alpha = secondaryAlpha * 0.45f), structural = false)
                val check = Path().apply {
                    moveTo(px(8.0f), px(12.4f))
                    lineTo(px(10.8f), px(15.2f))
                    lineTo(px(16.4f), px(9.2f))
                }
                strokePath(pass, check, Color.White, px(2.4f), structural = false)
            }

            HyperionIconType.PENDING -> {
                val doc = Path().apply {
                    moveTo(px(5.0f), px(2.8f))
                    lineTo(px(14.5f), px(2.8f))
                    lineTo(px(19.0f), px(7.3f))
                    lineTo(px(19.0f), px(21.2f))
                    lineTo(px(5.0f), px(21.2f))
                    close()
                }
                val fold = Path().apply {
                    moveTo(px(14.5f), px(2.8f))
                    lineTo(px(19.0f), px(7.3f))
                    lineTo(px(14.5f), px(7.3f))
                    close()
                }
                fillPath(pass, doc, palette.amber)
                fillPath(pass, fold, palette.orange.copy(alpha = secondaryAlpha))
                strokeLine(pass, pt(12.0f, 9.6f), pt(12.0f, 14.6f), Color.White, px(2.2f), structural = false)
                fillCircle(pass, pt(12.0f, 17.6f), px(1.25f), Color.White, structural = false)
            }

            HyperionIconType.OBSERVER -> {
                val eye = Path().apply {
                    moveTo(px(2.0f), px(12.0f))
                    cubicTo(px(5.0f), px(6.4f), px(8.8f), px(4.6f), px(12.0f), px(4.6f))
                    cubicTo(px(15.2f), px(4.6f), px(19.0f), px(6.4f), px(22.0f), px(12.0f))
                    cubicTo(px(19.0f), px(17.6f), px(15.2f), px(19.4f), px(12.0f), px(19.4f))
                    cubicTo(px(8.8f), px(19.4f), px(5.0f), px(17.6f), px(2.0f), px(12.0f))
                    close()
                }
                fillPath(pass, eye, palette.indigo.copy(alpha = secondaryAlpha))
                fillCircle(pass, pt(12.0f, 12.0f), px(4.2f), Color.White, structural = false)
                fillCircle(pass, pt(12.0f, 12.0f), px(2.7f), palette.teal)
                fillCircle(pass, pt(12.8f, 11.2f), px(1.1f), palette.sky, structural = false)
            }

            HyperionIconType.ARCHIVE -> {
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(2.6f, 3.6f),
                    rectSize = Size(px(18.8f), px(4.2f)),
                    cornerRadius = CornerRadius(px(1.4f), px(1.4f)),
                    color = palette.teal
                )
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(3.8f, 8.6f),
                    rectSize = Size(px(16.4f), px(11.8f)),
                    cornerRadius = CornerRadius(px(1.8f), px(1.8f)),
                    color = palette.violet.copy(alpha = secondaryAlpha)
                )
                val downArrow = Path().apply {
                    moveTo(px(12.0f), px(11.0f))
                    lineTo(px(12.0f), px(17.2f))
                    moveTo(px(9.0f), px(14.6f))
                    lineTo(px(12.0f), px(17.6f))
                    lineTo(px(15.0f), px(14.6f))
                }
                strokePath(pass, downArrow, Color.White, px(2.0f), structural = false)
            }

            HyperionIconType.OVERDUE -> {
                val tri = Path().apply {
                    moveTo(px(12.0f), px(3.0f))
                    lineTo(px(21.4f), px(19.8f))
                    lineTo(px(2.6f), px(19.8f))
                    close()
                }
                fillPath(pass, tri, palette.rose)
                strokeLine(pass, pt(12.0f, 8.8f), pt(12.0f, 14.2f), Color.White, px(2.2f), structural = false)
                fillCircle(pass, pt(12.0f, 17.1f), px(1.35f), palette.amber.copy(alpha = secondaryAlpha))
            }

            HyperionIconType.SETTINGS -> {
                val toothColor = if (onDarkHeader) palette.cyan else palette.indigo
                val ringColor = if (onDarkHeader) Color.White else palette.indigo
                val coreColor = if (onDarkHeader) palette.sky else palette.cyan.copy(alpha = secondaryAlpha)
                val centerDot = if (onDarkHeader) Color(0xFF0B4F9A) else Color.White
                for (step in 0 until 6) {
                    val angle = (step * 60.0) * PI / 180.0
                    val cx = 12f + (cos(angle) * 7.8).toFloat()
                    val cy = 12f + (sin(angle) * 7.8).toFloat()
                    fillCircle(pass, pt(cx, cy), px(2.2f), toothColor)
                }
                fillCircle(pass, pt(12.0f, 12.0f), px(6.8f), ringColor)
                fillCircle(pass, pt(12.0f, 12.0f), px(3.8f), coreColor)
                fillCircle(pass, pt(12.0f, 12.0f), px(1.6f), centerDot, structural = false)
            }

            HyperionIconType.REFRESH -> {
                strokeArc(
                    pass = pass,
                    startAngle = -35f,
                    sweepAngle = 250f,
                    topLeft = pt(4.0f, 4.0f),
                    arcSize = Size(px(16.0f), px(16.0f)),
                    color = palette.cyan,
                    width = px(2.5f)
                )
                val head = Path().apply {
                    moveTo(px(16.5f), px(3.4f))
                    lineTo(px(20.6f), px(7.6f))
                    lineTo(px(14.8f), px(8.8f))
                    close()
                }
                fillPath(pass, head, palette.sky.copy(alpha = secondaryAlpha))
                fillCircle(pass, pt(12.0f, 12.0f), px(2.0f), palette.sky)
            }

            HyperionIconType.LOGOUT -> {
                val frame = Path().apply {
                    moveTo(px(12.0f), px(4.0f))
                    lineTo(px(4.8f), px(4.0f))
                    lineTo(px(4.8f), px(20.0f))
                    lineTo(px(12.0f), px(20.0f))
                }
                strokePath(pass, frame, palette.rose, px(2.4f))
                strokeLine(
                    pass,
                    pt(9.5f, 12.0f),
                    pt(19.2f, 12.0f),
                    palette.orange.copy(alpha = secondaryAlpha),
                    px(2.3f)
                )
                val arrow = Path().apply {
                    moveTo(px(15.6f), px(8.2f))
                    lineTo(px(19.8f), px(12.0f))
                    lineTo(px(15.6f), px(15.8f))
                }
                strokePath(pass, arrow, palette.orange.copy(alpha = secondaryAlpha), px(2.3f))
            }

            HyperionIconType.ROLE_SWITCH -> {
                strokeLine(pass, pt(4.8f, 8.2f), pt(18.6f, 8.2f), palette.sky, strokeW)
                val topHead = Path().apply {
                    moveTo(px(15.2f), px(4.8f))
                    lineTo(px(19.4f), px(8.2f))
                    lineTo(px(15.2f), px(11.6f))
                }
                strokePath(pass, topHead, palette.sky, strokeW)

                strokeLine(
                    pass,
                    pt(19.2f, 15.8f),
                    pt(5.4f, 15.8f),
                    palette.teal.copy(alpha = secondaryAlpha),
                    strokeW
                )
                val botHead = Path().apply {
                    moveTo(px(8.8f), px(12.4f))
                    lineTo(px(4.6f), px(15.8f))
                    lineTo(px(8.8f), px(19.2f))
                }
                strokePath(pass, botHead, palette.teal.copy(alpha = secondaryAlpha), strokeW)
            }

            HyperionIconType.CALENDAR -> {
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(3.2f, 5.2f),
                    rectSize = Size(px(17.6f), px(15.6f)),
                    cornerRadius = CornerRadius(px(2.2f), px(2.2f)),
                    color = palette.sky.copy(alpha = secondaryAlpha)
                )
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(3.2f, 5.2f),
                    rectSize = Size(px(17.6f), px(4.8f)),
                    cornerRadius = CornerRadius(px(2.2f), px(2.2f)),
                    color = palette.indigo
                )
                strokeLine(pass, pt(7.8f, 2.8f), pt(7.8f, 6.2f), palette.indigo, px(2.0f))
                strokeLine(pass, pt(16.2f, 2.8f), pt(16.2f, 6.2f), palette.indigo, px(2.0f))
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(6.2f, 12.2f),
                    rectSize = Size(px(4.2f), px(3.2f)),
                    cornerRadius = CornerRadius(px(0.8f), px(0.8f)),
                    color = Color.White,
                    structural = false
                )
                fillRoundRect(
                    pass = pass,
                    topLeft = pt(12.8f, 12.2f),
                    rectSize = Size(px(4.8f), px(5.6f)),
                    cornerRadius = CornerRadius(px(1.0f), px(1.0f)),
                    color = palette.emerald
                )
            }
        }
    }

    when (pack) {
        StormIconPack.SCULPTED_TOY_HD -> {
            withTransform({ translate(left = px(0.85f), top = px(1.05f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.MAIN)
            withTransform({ translate(left = -px(0.30f), top = -px(0.30f)) }) {
                renderIcon(IconRenderPass.SPECULAR_RIM)
            }
        }
        StormIconPack.ULTRA_GLOSS_3D -> {
            withTransform({ translate(left = px(1.15f), top = px(1.40f)) }) {
                renderIcon(IconRenderPass.DEPTH_FAR)
            }
            withTransform({ translate(left = px(0.55f), top = px(0.75f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.MAIN)
            withTransform({ translate(left = -px(0.35f), top = -px(0.35f)) }) {
                renderIcon(IconRenderPass.ENAMEL_GLOSS)
            }
        }
        StormIconPack.JEWEL_ENAMEL_CHROME -> {
            withTransform({ translate(left = px(0.65f), top = px(0.85f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.INK_OVER)
            withTransform({ translate(left = -px(0.25f), top = -px(0.25f)) }) {
                renderIcon(IconRenderPass.ENAMEL_GLOSS)
            }
        }
        StormIconPack.HYPER_VECTOR_25D -> {
            withTransform({ translate(left = px(1.10f), top = -px(0.65f)) }) {
                renderIcon(IconRenderPass.BEVEL_ACCENT)
            }
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.SPECULAR_RIM)
        }
        StormIconPack.STUDIO_CEL_VIVID -> {
            withTransform({ translate(left = px(1.05f), top = px(1.15f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.INK_UNDER)
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.INK_OVER)
            withTransform({ translate(left = -px(0.25f), top = -px(0.25f)) }) {
                renderIcon(IconRenderPass.SPECULAR_RIM)
            }
        }
        StormIconPack.ANODIZED_NEON_PRECISION -> {
            withTransform({ translate(left = px(0.80f), top = px(0.95f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.INK_UNDER)
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.INK_OVER)
        }
        StormIconPack.CRISP_OPTICAL_GLASS -> {
            withTransform({ translate(left = -px(0.45f), top = px(0.55f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.ENAMEL_GLOSS)
            renderIcon(IconRenderPass.INK_OVER)
        }
        StormIconPack.VIVID_PORCELAIN_3D -> {
            withTransform({ translate(left = px(0.90f), top = px(1.20f)) }) {
                renderIcon(IconRenderPass.DEPTH_3D)
            }
            renderIcon(IconRenderPass.MAIN)
            withTransform({ translate(left = -px(0.35f), top = -px(0.35f)) }) {
                renderIcon(IconRenderPass.ENAMEL_GLOSS)
            }
        }
        StormIconPack.PREMIUM_INK_VIVID -> {
            renderIcon(IconRenderPass.INK_UNDER)
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.INK_OVER)
        }
        StormIconPack.LUXE_ELECTRO_3D -> {
            withTransform({ translate(left = px(0.95f), top = px(0.95f)) }) {
                renderIcon(IconRenderPass.BEVEL_ACCENT)
            }
            renderIcon(IconRenderPass.MAIN)
            renderIcon(IconRenderPass.INK_OVER)
            withTransform({ translate(left = -px(0.25f), top = -px(0.25f)) }) {
                renderIcon(IconRenderPass.SPECULAR_RIM)
            }
        }
    }
}

enum class HyperionActionIconType {
    EXPORT,
    SHARE,
    TELEGRAM,
    MAX,
    VERSION_TAG
}

@Composable
fun HyperionActionIcon(
    icon: HyperionActionIconType,
    modifier: Modifier = Modifier,
    size: Dp = 16.dp,
    isDark: Boolean = LocalIntraDarkTheme.current,
    onDarkHeader: Boolean = false,
    contentDescription: String? = null
) {
    val palette = if (onDarkHeader) {
        HyperionIconColors.OnDarkHeader
    } else {
        HyperionIconColors.paletteFor(isDark)
    }
    val semanticsModifier = if (!contentDescription.isNullOrBlank()) {
        modifier.semantics { this.contentDescription = contentDescription }
    } else {
        modifier
    }

    Canvas(modifier = semanticsModifier.size(size)) {
        val unit = this.size.minDimension / 24f
        fun px(v: Float): Float = v * unit
        fun pt(x: Float, y: Float): Offset = Offset(px(x), px(y))

        when (icon) {
            HyperionActionIconType.EXPORT -> {
                val tray = Path().apply {
                    moveTo(px(4.0f), px(14.5f))
                    lineTo(px(4.0f), px(19.5f))
                    lineTo(px(20.0f), px(19.5f))
                    lineTo(px(20.0f), px(14.5f))
                }
                drawPath(
                    tray,
                    color = palette.sky,
                    style = Stroke(width = px(2.3f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
                drawLine(
                    color = palette.emerald,
                    start = pt(12.0f, 15.0f),
                    end = pt(12.0f, 4.2f),
                    strokeWidth = px(2.4f),
                    cap = StrokeCap.Round
                )
                val arrow = Path().apply {
                    moveTo(px(7.6f), px(8.4f))
                    lineTo(px(12.0f), px(4.0f))
                    lineTo(px(16.4f), px(8.4f))
                }
                drawPath(
                    arrow,
                    color = palette.emerald,
                    style = Stroke(width = px(2.4f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }

            HyperionActionIconType.SHARE -> {
                val cTop = pt(17.5f, 5.5f)
                val cLeft = pt(6.0f, 12.0f)
                val cBot = pt(17.5f, 18.5f)
                drawLine(color = palette.cyan, start = cLeft, end = cTop, strokeWidth = px(2.1f), cap = StrokeCap.Round)
                drawLine(color = palette.cyan, start = cLeft, end = cBot, strokeWidth = px(2.1f), cap = StrokeCap.Round)
                drawCircle(color = palette.emerald, radius = px(3.0f), center = cTop)
                drawCircle(color = palette.sky, radius = px(3.0f), center = cLeft)
                drawCircle(color = palette.indigo, radius = px(3.0f), center = cBot)
            }

            HyperionActionIconType.TELEGRAM -> {
                val plane = Path().apply {
                    moveTo(px(21.2f), px(4.2f))
                    lineTo(px(2.8f), px(11.4f))
                    lineTo(px(9.4f), px(13.8f))
                    lineTo(px(17.8f), px(7.6f))
                    lineTo(px(11.6f), px(15.2f))
                    lineTo(px(17.2f), px(19.6f))
                    close()
                }
                drawPath(plane, color = if (onDarkHeader) Color.White else palette.sky)
                drawLine(
                    color = if (onDarkHeader) Color(0xFFBAE6FD) else Color.White,
                    start = pt(9.4f, 13.8f),
                    end = pt(11.6f, 19.2f),
                    strokeWidth = px(1.9f),
                    cap = StrokeCap.Round
                )
            }

            HyperionActionIconType.MAX -> {
                val bubble = Path().apply {
                    moveTo(px(12.0f), px(3.2f))
                    cubicTo(px(17.4f), px(3.2f), px(21.2f), px(6.8f), px(21.2f), px(11.6f))
                    cubicTo(px(21.2f), px(16.4f), px(17.4f), px(19.8f), px(12.0f), px(19.8f))
                    cubicTo(px(10.2f), px(19.8f), px(8.5f), px(19.3f), px(7.0f), px(18.5f))
                    lineTo(px(3.4f), px(20.6f))
                    lineTo(px(4.7f), px(16.6f))
                    cubicTo(px(3.5f), px(15.2f), px(2.8f), px(13.5f), px(2.8f), px(11.6f))
                    cubicTo(px(2.8f), px(6.8f), px(6.6f), px(3.2f), px(12.0f), px(3.2f))
                    close()
                }
                drawPath(bubble, color = if (onDarkHeader) Color.White else palette.violet)
                val wave = Path().apply {
                    moveTo(px(7.4f), px(14.5f))
                    lineTo(px(9.4f), px(8.8f))
                    lineTo(px(12.0f), px(13.0f))
                    lineTo(px(14.6f), px(8.8f))
                    lineTo(px(16.6f), px(14.5f))
                }
                drawPath(
                    wave,
                    color = if (onDarkHeader) Color(0xFF4F46E5) else Color.White,
                    style = Stroke(width = px(2.1f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }

            HyperionActionIconType.VERSION_TAG -> {
                val tag = Path().apply {
                    moveTo(px(11.6f), px(3.4f))
                    lineTo(px(19.8f), px(3.4f))
                    lineTo(px(19.8f), px(11.6f))
                    lineTo(px(11.0f), px(20.4f))
                    lineTo(px(3.6f), px(13.0f))
                    close()
                }
                drawPath(
                    tag,
                    color = if (onDarkHeader) Color.White.copy(alpha = 0.94f) else palette.sky,
                    style = Stroke(width = px(2.0f), cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
                drawCircle(
                    color = if (onDarkHeader) Color(0xFF67E8F9) else palette.emerald,
                    radius = px(1.8f),
                    center = pt(15.6f, 7.6f)
                )
            }
        }
    }
}
