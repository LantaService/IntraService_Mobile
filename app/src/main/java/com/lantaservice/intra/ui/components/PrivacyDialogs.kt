package com.lantaservice.intra.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.SettingsBrightness
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.storage.SecureSessionStorage
import com.lantaservice.intra.ui.theme.IntraColors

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
        shape = RoundedCornerShape(12.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(
            1.dp,
            if (accepted) IntraColors.SubtleBorder else IntraColors.WarningAmber.copy(alpha = 0.55f)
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
                    text = "Согласен на обработку ПДн, геолокации и фото в рамках служебных заявок",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextPrimary
                )
                Text(
                    text = "Политика ПДн, условия и лицензии OSS",
                    style = MaterialTheme.typography.labelSmall.copy(textDecoration = TextDecoration.Underline),
                    color = IntraColors.BrandPrimary,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
fun AboutAndPrivacyDialog(
    themeMode: String = SecureSessionStorage.THEME_MODE_LIGHT,
    onThemeModeChange: ((String) -> Unit)? = null,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                imageVector = Icons.Rounded.Info,
                contentDescription = null,
                tint = IntraColors.BrandPrimary
            )
        },
        title = {
            Text(
                text = "О приложении, ПДн и лицензии OSS",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 420.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = IntraColors.SkyTint,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Text(
                            text = "IntraService Mobile ${BuildConfig.VERSION_NAME} (сборка ${BuildConfig.VERSION_CODE})",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.SkyText
                        )
                        Text(
                            text = "Корпоративное рабочее место инженера выездного сервиса (ООО «Ланта-Сервис»).",
                            style = MaterialTheme.typography.bodySmall,
                            color = IntraColors.TextSecondary
                        )
                    }
                }

                if (onThemeModeChange != null) {
                    Text(
                        text = "Тема оформления",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        ThemeOptionChip(
                            label = "Светлая",
                            icon = Icons.Rounded.LightMode,
                            selected = themeMode == SecureSessionStorage.THEME_MODE_LIGHT,
                            onClick = { onThemeModeChange(SecureSessionStorage.THEME_MODE_LIGHT) },
                            modifier = Modifier.weight(1f)
                        )
                        ThemeOptionChip(
                            label = "Тёмная",
                            icon = Icons.Rounded.DarkMode,
                            selected = themeMode == SecureSessionStorage.THEME_MODE_DARK,
                            onClick = { onThemeModeChange(SecureSessionStorage.THEME_MODE_DARK) },
                            modifier = Modifier.weight(1f)
                        )
                        ThemeOptionChip(
                            label = "Авто",
                            icon = Icons.Rounded.SettingsBrightness,
                            selected = themeMode == SecureSessionStorage.THEME_MODE_SYSTEM,
                            onClick = { onThemeModeChange(SecureSessionStorage.THEME_MODE_SYSTEM) },
                            modifier = Modifier.weight(1f)
                        )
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
                    text = "1. Обрабатываемые данные: служебный логин/ФИО, модель устройства, геолокация (координаты и адрес выезда при работе с заявками), фотографии АВР/тест-листов/шильдиков и технические журналы ошибок.\n" +
                        "2. Цели обработки: учёт выполнения выездных заявок, подтверждение факта прибытия и фиксация счётчиков оборудования в IntraService (${BuildConfig.FIXED_BASE_URL}) и корпоративном портале (${BuildConfig.DEFAULT_PORTAL_BASE_URL}).\n" +
                        "3. Защита данных: учётные данные и локальные кэши шифруются аппаратным ключом AndroidKeyStore (AES-256-GCM), передача выполняется строго по HTTPS/TLS, облачное резервное копирование и перенос данных отключены.",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )

                HorizontalDivider(color = IntraColors.SubtleBorder)

                Text(
                    text = "Открытые лицензии (OSS)",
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
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Закрыть")
            }
        }
    )
}

@Composable
private fun ThemeOptionChip(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(10.dp),
        color = if (selected) IntraColors.BrandPrimary else IntraColors.BackgroundIce,
        border = BorderStroke(1.dp, if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) Color.White else IntraColors.TextSecondary,
                modifier = Modifier.size(14.dp)
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = if (selected) Color.White else IntraColors.TextPrimary,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                maxLines = 1
            )
        }
    }
}
