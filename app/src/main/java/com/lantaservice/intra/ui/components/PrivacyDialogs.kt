package com.lantaservice.intra.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.ui.theme.HyperionIcon
import com.lantaservice.intra.ui.theme.HyperionIconType
import com.lantaservice.intra.ui.theme.HyperionIconWell
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.ui.theme.LocalStormIconPack
import com.lantaservice.intra.ui.theme.StormAccentSpec
import com.lantaservice.intra.ui.theme.StormIconPack
import com.lantaservice.intra.ui.theme.StormNavigationStructure
import com.lantaservice.intra.ui.theme.StormOpticalDotGridOverlay
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.ui.theme.StormThemeSpec

@Composable
fun PrivacyConsentRow(
    accepted: Boolean,
    enabled: Boolean,
    onAcceptedChange: (Boolean) -> Unit,
    onOpenPolicyDialog: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(8.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(
            1.dp,
            if (accepted) IntraColors.SubtleBorder else IntraColors.WarningAmber.copy(alpha = 0.65f)
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Checkbox(
                checked = accepted,
                onCheckedChange = onAcceptedChange,
                enabled = enabled,
                colors = CheckboxDefaults.colors(
                    checkedColor = IntraColors.BrandPrimary,
                    uncheckedColor = IntraColors.TextSecondary
                )
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .clickable(enabled = enabled) { onOpenPolicyDialog() }
                    .padding(end = 4.dp)
            ) {
                Text(
                    text = "Согласен на обработку персональных данных, геолокации и фото в рамках служебных заявок",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextPrimary
                )
                Text(
                    text = "Политика обработки персональных данных, условия и открытые лицензии",
                    style = MaterialTheme.typography.labelSmall.copy(textDecoration = TextDecoration.Underline),
                    color = IntraColors.SkyText,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
fun PrivacySummaryDialog(
    onDismiss: () -> Unit
) {
    val config = LocalConfiguration.current
    val maxBodyH = (config.screenHeightDp * 0.54f).dp.coerceIn(200.dp, 360.dp)
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(8.dp),
        containerColor = IntraColors.SurfaceWhite,
        titleContentColor = IntraColors.TextPrimary,
        textContentColor = IntraColors.TextPrimary,
        icon = {
            HyperionIconWell(
                icon = HyperionIconType.SETTINGS,
                size = 32.dp,
                glyphSize = 22.dp
            )
        },
        title = {
            Text(
                text = "Политика 152-ФЗ и условия",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = IntraColors.TextPrimary
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = maxBodyH)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "1. Обрабатываемые данные: служебный логин и ФИО, модель устройства, геолокация (координаты и адрес выезда при работе с заявками), фотографии АВР, тест-листов, шильдиков и технические журналы ошибок.\n" +
                        "2. Цели обработки: учёт выполнения выездных заявок, подтверждение факта прибытия и фиксация счётчиков оборудования в IntraService (${BuildConfig.FIXED_BASE_URL}) и корпоративном портале (${BuildConfig.DEFAULT_PORTAL_BASE_URL}).\n" +
                        "3. Защита данных: учётные данные и локальные кэши шифруются аппаратным ключом AndroidKeyStore (AES-256-GCM), передача выполняется строго по HTTPS/TLS.",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )
                HorizontalDivider(color = IntraColors.SubtleBorder)
                Text(
                    text = "Открытые лицензии",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextPrimary
                )
                Text(
                    text = "- AndroidX Core, Lifecycle, Navigation, WorkManager, CameraX (Apache License 2.0)\n" +
                        "- Jetpack Compose, Material 3, Kotlinx, OkHttp, Retrofit, Coil (Apache License 2.0)\n" +
                        "- Google ML Kit (Google APIs Terms of Service), Leaflet JS (BSD 2-Clause)",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text(
                    text = "Понятно",
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.SkyText
                )
            }
        }
    )
}

@Composable
fun AboutAndPrivacyDialog(
    themeMode: String = StormThemeRegistry.DEFAULT_THEME_ID,
    onThemeModeChange: ((String) -> Unit)? = null,
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    onAccentHexChange: ((String) -> Unit)? = null,
    iconPack: String = StormThemeRegistry.DEFAULT_ICON_PACK,
    onIconPackChange: ((String) -> Unit)? = null,
    structureId: String? = null,
    onStructureIdChange: ((String) -> Unit)? = null,
    hasAvailableUpdate: Boolean = false,
    onCheckUpdate: (() -> Unit)? = null,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    var localStructureId by remember(structureId) {
        mutableStateOf(
            structureId?.takeIf { it.isNotBlank() } ?: StormThemeRegistry.loadStructure(context).id
        )
    }
    var showPolicySubDialog by remember { mutableStateOf(false) }

    val activeTheme = StormThemeRegistry.resolveTheme(themeMode)
    val activeAccent = StormThemeRegistry.resolveAccent(accentHex)
    val activePack = StormIconPack.fromId(iconPack.ifBlank { LocalStormIconPack.current.id })
    val activeStructure = StormNavigationStructure.fromId(localStructureId)
    val config = LocalConfiguration.current
    val isNarrow = config.screenWidthDp <= 360
    val maxBodyH = (config.screenHeightDp * 0.58f).dp.coerceIn(220.dp, 480.dp)

    if (showPolicySubDialog) {
        PrivacySummaryDialog(onDismiss = { showPolicySubDialog = false })
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(8.dp),
        containerColor = IntraColors.SurfaceWhite,
        titleContentColor = IntraColors.TextPrimary,
        textContentColor = IntraColors.TextPrimary,
        icon = {
            HyperionIconWell(
                icon = HyperionIconType.SETTINGS,
                pack = activePack,
                size = 32.dp,
                glyphSize = 24.dp
            )
        },
        title = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = "Настройки, 152-ФЗ и о приложении",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextPrimary,
                    textAlign = TextAlign.Center
                )
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = IntraColors.SkyTint,
                    border = BorderStroke(1.dp, activeAccent.color.copy(alpha = 0.55f))
                ) {
                    Text(
                        text = "STORM PRISM ${StormThemeRegistry.PRISM_VERSION}",
                        fontSize = 10.5.sp,
                        lineHeight = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                    )
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = maxBodyH)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                StormLivePreviewCard(
                    theme = activeTheme,
                    accent = activeAccent,
                    pack = activePack,
                    structure = activeStructure
                )

                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = IntraColors.SkyTint,
                    border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Text(
                            text = "IntraService Mobile ${BuildConfig.VERSION_NAME} (сборка ${BuildConfig.VERSION_CODE})",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                        Text(
                            text = "Корпоративное рабочее место инженера выездного сервиса (ООО «Ланта-Сервис»).",
                            style = MaterialTheme.typography.bodySmall,
                            color = IntraColors.TextSecondary
                        )
                    }
                }

                if (onCheckUpdate != null) {
                    OutlinedButton(
                        onClick = {
                            onDismiss()
                            onCheckUpdate()
                        },
                        shape = RoundedCornerShape(6.dp),
                        border = BorderStroke(
                            1.dp,
                            if (hasAvailableUpdate) IntraColors.EmeraldSuccess else IntraColors.BrandPrimary
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.SystemUpdate,
                            contentDescription = null,
                            tint = if (hasAvailableUpdate) IntraColors.EmeraldDeep else IntraColors.SkyText,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (hasAvailableUpdate) "Открыть доступное обновление" else "Проверить обновления",
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                    }
                }

                if (onThemeModeChange != null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.Palette,
                            contentDescription = null,
                            tint = IntraColors.BrandPrimary,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Тема оформления (${activeTheme.displayName})",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                    }
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        StormThemeRegistry.themes.chunked(2).forEach { rowThemes ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                rowThemes.forEach { spec ->
                                    ThemeGridOptionCard(
                                        spec = spec,
                                        selected = activeTheme.id == spec.id,
                                        onClick = { onThemeModeChange(spec.id) },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                if (rowThemes.size < 2) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = IntraColors.SubtleBorder)
                }

                if (onAccentHexChange != null) {
                    Text(
                        text = "Цветовой акцент: ${activeAccent.nameRu}",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        val cols = if (isNarrow) 4 else 5
                        StormThemeRegistry.accents.chunked(cols).forEach { rowAccents ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                rowAccents.forEach { accent ->
                                    AccentSwatchCell(
                                        accent = accent,
                                        selected = activeAccent.hex.equals(accent.hex, ignoreCase = true),
                                        onClick = { onAccentHexChange(accent.hex) },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                repeat(cols - rowAccents.size) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = IntraColors.SubtleBorder)
                }

                Text(
                    text = "Структура навигации: ${activeStructure.label}",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextPrimary
                )
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    StormNavigationStructure.entries.chunked(2).forEach { rowStructures ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            rowStructures.forEach { struct ->
                                NavigationStructureOptionCard(
                                    structure = struct,
                                    selected = activeStructure == struct,
                                    onClick = {
                                        localStructureId = struct.id
                                        StormThemeRegistry.saveStructure(context, struct.id)
                                        onStructureIdChange?.invoke(struct.id)
                                    },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            if (rowStructures.size < 2) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
                HorizontalDivider(color = IntraColors.SubtleBorder)

                if (onIconPackChange != null) {
                    Text(
                        text = "Набор иконок (${StormIconPack.entries.size}): ${activePack.label}",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        StormIconPack.entries.chunked(2).forEach { rowPacks ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                rowPacks.forEach { pack ->
                                    IconPackOptionCard(
                                        pack = pack,
                                        selected = activePack == pack,
                                        isDark = activeTheme.isDark,
                                        onClick = { onIconPackChange(pack.id) },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                if (rowPacks.size < 2) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = IntraColors.SubtleBorder)
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Rounded.PrivacyTip,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Политика обработки персональных данных (152-ФЗ)",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                }
                Text(
                    text = "1. Обрабатываемые данные: служебный логин и ФИО, модель устройства, геолокация (координаты и адрес выезда при работе с заявками), фотографии АВР, тест-листов, шильдиков и технические журналы ошибок.\n" +
                        "2. Цели обработки: учёт выполнения выездных заявок, подтверждение факта прибытия и фиксация счётчиков оборудования в IntraService (${BuildConfig.FIXED_BASE_URL}) и корпоративном портале (${BuildConfig.DEFAULT_PORTAL_BASE_URL}).\n" +
                        "3. Защита данных: учётные данные и локальные кэши шифруются аппаратным ключом AndroidKeyStore (AES-256-GCM), передача выполняется строго по HTTPS/TLS, облачное резервное копирование и перенос данных отключены.",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )

                HorizontalDivider(color = IntraColors.SubtleBorder)

                Text(
                    text = "Открытые лицензии",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextPrimary
                )
                Text(
                    text = "- AndroidX Core, Lifecycle, Navigation, WorkManager, CameraX (Apache License 2.0)\n" +
                        "- Jetpack Compose & Material 3 (Apache License 2.0)\n" +
                        "- Kotlinx Coroutines & Kotlinx Serialization (Apache License 2.0)\n" +
                        "- OkHttp, Retrofit, Coil (Apache License 2.0)\n" +
                        "- Google ML Kit Text Recognition & Barcode Scanning (Google APIs Terms of Service)\n" +
                        "- Leaflet JS Map Library (BSD 2-Clause License)",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )

                HorizontalDivider(color = IntraColors.SubtleBorder)

                // Law 84 mandatory footer
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = "IntraService Mobile ${BuildConfig.VERSION_NAME} | Разработано STORM TEAM | © 2027 STORM TEAM. Все права защищены.",
                        fontSize = 10.5.sp,
                        lineHeight = 14.sp,
                        color = IntraColors.TextSecondary,
                        textAlign = TextAlign.Center
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = "Конфиденциальность",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IntraColors.SkyText,
                            textDecoration = TextDecoration.Underline,
                            modifier = Modifier.clickable { showPolicySubDialog = true }
                        )
                        Text(
                            text = "Условия",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IntraColors.SkyText,
                            textDecoration = TextDecoration.Underline,
                            modifier = Modifier.clickable { showPolicySubDialog = true }
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text(
                    text = "Закрыть",
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.SkyText
                )
            }
        }
    )
}

@Composable
private fun StormLivePreviewCard(
    theme: StormThemeSpec,
    accent: StormAccentSpec,
    pack: StormIconPack,
    structure: StormNavigationStructure
) {
    val previewShape = RoundedCornerShape(8.dp)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(previewShape)
            .background(theme.background)
            .border(1.dp, accent.color.copy(alpha = 0.6f), previewShape)
    ) {
        StormOpticalDotGridOverlay(
            isDark = theme.isDark,
            alpha = if (theme.isDark) 0.18f else 0.12f,
            modifier = Modifier.matchParentSize()
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "IntraService Mobile",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = theme.textPrimary
                    )
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = accent.color.copy(alpha = 0.2f),
                        border = BorderStroke(1.dp, accent.color.copy(alpha = 0.55f))
                    ) {
                        Text(
                            text = BuildConfig.VERSION_NAME,
                            fontSize = 9.5.sp,
                            lineHeight = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = theme.textPrimary,
                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                        )
                    }
                }
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = theme.surfaceMuted,
                    border = BorderStroke(1.dp, theme.border)
                ) {
                    Text(
                        text = structure.label,
                        fontSize = 9.5.sp,
                        lineHeight = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = theme.textSecondary,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    HyperionIcon(
                        icon = HyperionIconType.WORK,
                        size = 20.dp,
                        pack = pack,
                        isDark = theme.isDark
                    )
                    HyperionIcon(
                        icon = HyperionIconType.CHART,
                        size = 20.dp,
                        pack = pack,
                        isDark = theme.isDark
                    )
                    HyperionIcon(
                        icon = HyperionIconType.SETTINGS,
                        size = 20.dp,
                        pack = pack,
                        isDark = theme.isDark
                    )
                }
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = accent.color
                ) {
                    Text(
                        text = "Акцент",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun ThemeGridOptionCard(
    spec: StormThemeSpec,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .heightIn(min = 48.dp)
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(6.dp),
        color = if (selected) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
        border = BorderStroke(
            width = if (selected) 1.5.dp else 1.dp,
            color = if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(14.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(spec.background)
                    .border(1.dp, IntraColors.TextPrimary.copy(alpha = 0.45f), RoundedCornerShape(4.dp))
            )
            Text(
                text = spec.displayName,
                fontSize = 10.5.sp,
                lineHeight = 13.sp,
                color = IntraColors.TextPrimary,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                softWrap = true,
                modifier = Modifier.weight(1f)
            )
        }
    }
}

@Composable
private fun AccentSwatchCell(
    accent: StormAccentSpec,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .height(48.dp)
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(6.dp),
        color = accent.color,
        border = BorderStroke(
            width = if (selected) 2.dp else 1.dp,
            color = if (selected) IntraColors.TextPrimary else IntraColors.SubtleBorder
        )
    ) {
        Box(contentAlignment = Alignment.Center) {
            if (selected) {
                Icon(
                    imageVector = Icons.Rounded.Check,
                    contentDescription = accent.nameRu,
                    tint = Color.White,
                    modifier = Modifier.size(18.dp)
                )
            }
        }
    }
}

@Composable
private fun NavigationStructureOptionCard(
    structure: StormNavigationStructure,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .heightIn(min = 48.dp)
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(6.dp),
        color = if (selected) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
        border = BorderStroke(
            width = if (selected) 1.5.dp else 1.dp,
            color = if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Surface(
                shape = RoundedCornerShape(4.dp),
                color = if (selected) IntraColors.BrandPrimary else IntraColors.SurfaceElevated
            ) {
                Text(
                    text = structure.id.uppercase(),
                    fontSize = 9.5.sp,
                    lineHeight = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (selected) Color.White else IntraColors.TextPrimary,
                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)
                )
            }
            Text(
                text = structure.label,
                fontSize = 10.5.sp,
                lineHeight = 13.sp,
                color = IntraColors.TextPrimary,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                softWrap = true,
                modifier = Modifier.weight(1f)
            )
        }
    }
}

@Composable
private fun IconPackOptionCard(
    pack: StormIconPack,
    selected: Boolean,
    isDark: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .heightIn(min = 52.dp)
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(6.dp),
        color = if (selected) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
        border = BorderStroke(
            width = if (selected) 1.5.dp else 1.dp,
            color = if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            HyperionIcon(
                icon = HyperionIconType.WORK,
                pack = pack,
                isDark = isDark,
                size = 22.dp
            )
            Text(
                text = pack.label,
                fontSize = 10.5.sp,
                lineHeight = 13.sp,
                color = IntraColors.TextPrimary,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                softWrap = true,
                modifier = Modifier.weight(1f)
            )
        }
    }
}
