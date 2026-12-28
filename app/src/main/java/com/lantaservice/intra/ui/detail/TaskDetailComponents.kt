package com.lantaservice.intra.ui.detail

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.FactCheck
import androidx.compose.material.icons.rounded.AddCircleOutline
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.CropFree
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.lantaservice.intra.data.geo.GeoAddressSnapshot
import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.PhotoDocumentTypeLock
import com.lantaservice.intra.data.model.TaskSaveValidator
import com.lantaservice.intra.data.model.TaskTypeComboBoxOption
import com.lantaservice.intra.data.model.TicketDetail
import com.lantaservice.intra.data.model.TicketPartItemRow
import com.lantaservice.intra.data.model.WarehouseSelectionState
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.ui.components.StatusPill
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.util.AvrCounterParser
import com.lantaservice.intra.util.EquipmentScanParser
import com.lantaservice.intra.util.EquipmentScanResult
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

@Composable
fun PhotoTypeCountdownChip(
    createdAtEpochMs: Long,
    isSaving: Boolean,
    onClick: () -> Unit
) {
    var nowEpochMs by remember(createdAtEpochMs) { mutableLongStateOf(System.currentTimeMillis()) }
    val canSwitchType = PhotoDocumentTypeLock.canChangeType(createdAtEpochMs, nowEpochMs)
    LaunchedEffect(createdAtEpochMs, canSwitchType) {
        if (!canSwitchType) return@LaunchedEffect
        while (PhotoDocumentTypeLock.canChangeType(createdAtEpochMs, nowEpochMs)) {
            delay(1000L)
            nowEpochMs = System.currentTimeMillis()
        }
    }
    val remainingLabel = PhotoDocumentTypeLock.formatRemainingMmSs(createdAtEpochMs, nowEpochMs)
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(8.dp))
            .clickable(enabled = canSwitchType && !isSaving) { onClick() },
        shape = RoundedCornerShape(8.dp),
        color = if (canSwitchType) {
            IntraColors.BrandPrimary.copy(alpha = 0.12f)
        } else {
            IntraColors.EmeraldTint
        }
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            Icon(
                imageVector = if (canSwitchType) Icons.Rounded.SwapHoriz else Icons.Rounded.Lock,
                contentDescription = null,
                tint = if (canSwitchType) IntraColors.BrandPrimary else IntraColors.EmeraldDeep,
                modifier = Modifier.size(12.dp)
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text(
                text = if (canSwitchType) {
                    "Сменить ($remainingLabel)"
                } else {
                    "Зафиксировано"
                },
                style = MaterialTheme.typography.labelSmall,
                color = if (canSwitchType) IntraColors.BrandPrimary else IntraColors.EmeraldDeep,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun PhotoTypePickerDialog(
    title: String,
    subtitle: String,
    currentSelection: PhotoDocumentType,
    onDismiss: () -> Unit,
    onSelect: (PhotoDocumentType) -> Unit
) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(24.dp),
            color = IntraColors.SurfaceWhite,
            shadowElevation = 16.dp
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.horizontalGradient(
                                listOf(IntraColors.BrandPrimary, IntraColors.BrandCyan)
                            )
                        )
                        .padding(horizontal = 20.dp, vertical = 16.dp)
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = title,
                            color = Color.White,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = subtitle,
                            color = Color.White.copy(alpha = 0.88f),
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }

                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    PhotoDocumentType.entries.forEach { docType ->
                        val isSelected = docType == currentSelection
                        val accent = when (docType) {
                            PhotoDocumentType.AVR -> IntraColors.BrandPrimary
                            PhotoDocumentType.TEST_LIST -> IntraColors.EmeraldDeep
                            PhotoDocumentType.CONFIG_LIST -> IntraColors.BrandCyan
                        }
                        val icon = when (docType) {
                            PhotoDocumentType.AVR -> Icons.Rounded.Description
                            PhotoDocumentType.TEST_LIST -> Icons.Rounded.Print
                            PhotoDocumentType.CONFIG_LIST -> Icons.Rounded.Settings
                        }

                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .clickable { onSelect(docType) },
                            shape = RoundedCornerShape(16.dp),
                            color = if (isSelected) accent.copy(alpha = 0.08f) else IntraColors.BackgroundIce,
                            border = BorderStroke(
                                width = if (isSelected) 1.5.dp else 1.dp,
                                color = if (isSelected) accent else IntraColors.SubtleBorder
                            )
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = accent.copy(alpha = 0.14f),
                                    modifier = Modifier.size(44.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            imageVector = icon,
                                            contentDescription = null,
                                            tint = accent,
                                            modifier = Modifier.size(24.dp)
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.width(12.dp))
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Text(
                                            text = docType.shortTitle,
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.Bold,
                                            color = IntraColors.TextPrimary
                                        )
                                        Surface(
                                            shape = RoundedCornerShape(50),
                                            color = if (docType.isRequired) {
                                                IntraColors.WarningTint
                                            } else {
                                                IntraColors.SurfaceWhite
                                            }
                                        ) {
                                            Text(
                                                text = if (docType.isRequired) "Обязательно" else "Дополнительно",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (docType.isRequired) {
                                                    IntraColors.WarningAmber
                                                } else {
                                                    IntraColors.TextSecondary
                                                },
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                            )
                                        }
                                    }
                                    Text(
                                        text = docType.description,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = IntraColors.TextSecondary
                                    )
                                }
                            }
                        }
                    }

                    TextButton(
                        onClick = onDismiss,
                        modifier = Modifier.align(Alignment.End)
                    ) {
                        Text("Отмена", color = IntraColors.TextSecondary)
                    }
                }
            }
        }
    }
}

@Composable
fun CounterInputDialog(
    initialValue: String,
    reasonMessage: String?,
    hasAvrPhoto: Boolean = false,
    title: String = "Счётчик копий (АВР)",
    inputLabel: String = "Количество копий",
    placeholderText: String = "Например: 145230",
    defaultSubtitle: String = "Укажите или скорректируйте количество копий, вписанное в Акт выполненных работ (обязательно для сохранения).",
    onOpenCropDialog: () -> Unit = {},
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit
) {
    var inputText by remember(initialValue) { mutableStateOf(initialValue) }
    val digitsOnly = TaskSaveValidator.normalizeCounterDigits(inputText)
    val isValid = TaskSaveValidator.isValidCounter(digitsOnly)

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            color = IntraColors.SurfaceWhite,
            shadowElevation = 14.dp
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.FactCheck,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(22.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                }

                Text(
                    text = reasonMessage ?: defaultSubtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (reasonMessage != null) IntraColors.WarningAmber else IntraColors.TextSecondary
                )

                OutlinedTextField(
                    value = inputText,
                    onValueChange = { raw ->
                        inputText = TaskSaveValidator.normalizeCounterDigits(raw)
                    },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text(inputLabel) },
                    placeholder = { Text(placeholderText) },
                    shape = RoundedCornerShape(14.dp),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        imeAction = ImeAction.Done
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = { if (isValid) onConfirm(digitsOnly) }
                    ),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IntraColors.BrandPrimary,
                        unfocusedBorderColor = IntraColors.SubtleBorder
                    )
                )

                if (digitsOnly.isNotEmpty()) {
                    Text(
                        text = "Значение к отправке: ${AvrCounterParser.formatCounterDisplay(digitsOnly)}",
                        style = MaterialTheme.typography.labelMedium,
                        color = IntraColors.EmeraldDeep,
                        fontWeight = FontWeight.SemiBold
                    )
                }

                if (hasAvrPhoto) {
                    OutlinedButton(
                        onClick = onOpenCropDialog,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.45f))
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CropFree,
                            contentDescription = null,
                            tint = IntraColors.BrandPrimary,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Выделить область счётчика на АВР",
                            color = IntraColors.BrandPrimary
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End
                ) {
                    TextButton(onClick = onDismiss) {
                        Text("Отмена", color = IntraColors.TextSecondary)
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Button(
                        onClick = { onConfirm(digitsOnly) },
                        enabled = isValid,
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = IntraColors.BrandPrimary,
                            contentColor = Color.White
                        )
                    ) {
                        Text("Применить")
                    }
                }
            }
        }
    }
}

@Composable
fun TicketInfoCard(
    detail: TicketDetail,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onCallPhone: (String) -> Unit,
    onOpenAddressOnMap: (String) -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onToggleExpand),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Info,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = if (expanded) "Информация о заявке" else detail.name,
                        style = MaterialTheme.typography.titleMedium,
                        color = IntraColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Spacer(modifier = Modifier.width(8.dp))
                Icon(
                    imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = if (expanded) "Свернуть" else "Развернуть",
                    tint = IntraColors.TextSecondary
                )
            }

            AnimatedVisibility(
                visible = expanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut()
            ) {
                val cf = detail.customFieldsMeta
                val resolvedAddress = cf.fullAddress.ifBlank { detail.addressText }
                val resolvedContactPhone = cf.contactPhone
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        StatusPill(
                            text = detail.statusName,
                            isRepaired = detail.isCurrentlyRepaired,
                            isOverdue = detail.isOverdue && !detail.isCurrentlyRepaired
                        )
                    }

                    HorizontalDivider(color = IntraColors.SubtleBorder)

                    DetailMetaRow(
                        label = "Клиент",
                        value = cf.clientName.ifBlank { "Не указан" }
                    )
                    DetailMetaRow(
                        label = "Срок",
                        value = detail.deadlineText.ifBlank { "Не указан" },
                        valueColor = if (detail.isOverdue && !detail.isCurrentlyRepaired) {
                            IntraColors.ErrorRed
                        } else {
                            IntraColors.TextPrimary
                        }
                    )
                    if (resolvedAddress.isNotBlank()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 2.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Text(
                                text = "Адрес",
                                style = MaterialTheme.typography.bodySmall,
                                color = IntraColors.TextPrimary,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .widthIn(min = 104.dp, max = 148.dp)
                                    .weight(0.42f)
                            )
                            Column(
                                modifier = Modifier.weight(0.58f),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = resolvedAddress,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = IntraColors.TextPrimary,
                                    fontWeight = FontWeight.Medium
                                )
                                Box(
                                    modifier = Modifier
                                        .minimumInteractiveComponentSize()
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable { onOpenAddressOnMap(resolvedAddress) },
                                    contentAlignment = Alignment.CenterStart
                                ) {
                                    Surface(
                                        modifier = Modifier.height(34.dp),
                                        shape = RoundedCornerShape(10.dp),
                                        color = Color.Transparent,
                                        border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.45f))
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Map,
                                                contentDescription = null,
                                                tint = IntraColors.BrandPrimary,
                                                modifier = Modifier.size(15.dp)
                                            )
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text(
                                                text = "На карте",
                                                style = MaterialTheme.typography.labelMedium,
                                                color = IntraColors.BrandPrimary,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        DetailMetaRow(label = "Адрес", value = "Не указан")
                    }
                    DetailMetaRow(
                        label = "Модель аппарата",
                        value = cf.deviceModel.ifBlank { "Не указана" }
                    )
                    DetailMetaRow(
                        label = "Серийный номер аппарата",
                        value = cf.deviceSerial.ifBlank { "Не указан" }
                    )
                    DetailMetaRow(
                        label = "Что сделать",
                        value = cf.whatToDo.ifBlank { "Не указано" }
                    )
                    DetailMetaRow(
                        label = "Контактное лицо",
                        value = cf.contactName.ifBlank { "Не указано" }
                    )
                    if (resolvedContactPhone.isNotBlank()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { onCallPhone(resolvedContactPhone) }
                                .padding(vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Телефон контактного лица",
                                style = MaterialTheme.typography.bodySmall,
                                color = IntraColors.TextPrimary,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .widthIn(min = 104.dp, max = 148.dp)
                                    .weight(0.42f)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Row(
                                modifier = Modifier.weight(0.58f),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Phone,
                                    contentDescription = null,
                                    tint = IntraColors.BrandPrimary,
                                    modifier = Modifier.size(15.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = resolvedContactPhone,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = IntraColors.BrandPrimary,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    } else {
                        DetailMetaRow(label = "Телефон контактного лица", value = "Не указан")
                    }
                }
            }
        }
    }
}

@Composable
fun GeoCaptureStatusPill(
    geoSnapshot: GeoAddressSnapshot?,
    isLoadingGeo: Boolean,
    onRefreshGeo: () -> Unit
) {
    val accMeters = geoSnapshot?.accuracyMeters?.roundToInt()
    val statusText = when {
        isLoadingGeo && geoSnapshot == null -> "Определение геопозиции..."
        geoSnapshot != null && accMeters != null && accMeters > 0 ->
            "Геопозиция активна - точность $accMeters м"
        geoSnapshot != null -> "Геопозиция активна"
        else -> "Геопозиция не определена"
    }
    val tintColor = when {
        geoSnapshot == null -> IntraColors.WarningAmber
        geoSnapshot.jammerSuspected -> IntraColors.WarningAmber
        else -> IntraColors.EmeraldDeep
    }
    val bgColor = when {
        geoSnapshot == null || geoSnapshot.jammerSuspected -> IntraColors.WarningTint
        else -> IntraColors.EmeraldTint
    }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = bgColor,
        border = BorderStroke(1.dp, tintColor.copy(alpha = 0.35f))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Rounded.LocationOn,
                    contentDescription = null,
                    tint = tintColor,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = statusText,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = IntraColors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            IconButton(
                onClick = onRefreshGeo,
                enabled = !isLoadingGeo,
                modifier = Modifier.size(48.dp)
            ) {
                if (isLoadingGeo) {
                    CircularProgressIndicator(
                        color = tintColor,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(16.dp)
                    )
                } else {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Обновить геопозицию",
                        tint = tintColor,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun DetailMetaRow(
    label: String,
    value: String,
    valueColor: Color = IntraColors.TextPrimary
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 3.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                color = IntraColors.TextPrimary,
                fontWeight = FontWeight.Bold,
                modifier = Modifier
                    .widthIn(min = 104.dp, max = 148.dp)
                    .weight(0.42f)
            )
            Text(
                text = value,
                style = MaterialTheme.typography.bodySmall,
                color = valueColor,
                fontWeight = FontWeight.Normal,
                modifier = Modifier.weight(0.58f)
            )
        }
        HorizontalDivider(
            modifier = Modifier.padding(top = 6.dp),
            color = IntraColors.SubtleBorder.copy(alpha = 0.55f)
        )
    }
}

@Composable
fun StatusTransitionNoticeCard(
    detail: TicketDetail,
    isSaving: Boolean,
    isTransitioningStatus: Boolean,
    onTransitionStatus: (com.lantaservice.intra.data.model.TaskStatusSimpleViewDto) -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (detail.isCurrentlyRepaired) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    color = IntraColors.EmeraldTint
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = IntraColors.EmeraldDeep
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = "Статус «${detail.statusName}» уже установлен",
                            style = MaterialTheme.typography.titleSmall,
                            color = IntraColors.EmeraldDeep
                        )
                    }
                }
            } else {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    color = IntraColors.WarningTint
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (!detail.repairedUnavailableReason.isNullOrBlank()) {
                            Text(
                                text = detail.repairedUnavailableReason,
                                color = IntraColors.WarningAmber,
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        if (detail.availableTransitions.isNotEmpty()) {
                            Text(
                                text = "Переведите заявку в «В работе» или «Направлен СИ», чтобы открыть статус «Починил»:",
                                color = IntraColors.TextSecondary,
                                style = MaterialTheme.typography.bodySmall
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                detail.availableTransitions.forEach { st ->
                                    val isPreferred = com.lantaservice.intra.data.repository.IntraRepository
                                        .isDirectRepairedEligibleStatus(st.name)
                                    OutlinedButton(
                                        onClick = { onTransitionStatus(st) },
                                        enabled = !isTransitioningStatus && !isSaving,
                                        shape = RoundedCornerShape(10.dp),
                                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                        colors = ButtonDefaults.outlinedButtonColors(
                                            containerColor = if (isPreferred) IntraColors.BrandPrimary.copy(alpha = 0.10f) else Color.Transparent
                                        ),
                                        border = BorderStroke(
                                            if (isPreferred) 1.5.dp else 1.dp,
                                            IntraColors.BrandPrimary
                                        )
                                    ) {
                                        Text(
                                            text = if (isTransitioningStatus) "Перевод..." else "Перевести в «${st.name}»",
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = if (isPreferred) FontWeight.Bold else FontWeight.Medium,
                                            color = IntraColors.BrandPrimary
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun TicketCommentCard(
    commentText: String,
    isRequired: Boolean,
    isSaving: Boolean,
    onCommentChange: (String) -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Rounded.ChatBubbleOutline,
                    contentDescription = null,
                    tint = IntraColors.BrandPrimary,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = if (isRequired) "Комментарий к заявке (обязательно)" else "Комментарий к заявке (необязательно)",
                    style = MaterialTheme.typography.titleMedium,
                    color = IntraColors.TextPrimary
                )
            }
            OutlinedTextField(
                value = commentText,
                onValueChange = onCommentChange,
                modifier = Modifier.fillMaxWidth(),
                enabled = !isSaving,
                minLines = 2,
                maxLines = 4,
                placeholder = { Text("Введите комментарий при необходимости...") },
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = IntraColors.BrandPrimary,
                    unfocusedBorderColor = IntraColors.SubtleBorder
                )
            )
        }
    }
}


@Composable
fun AvrCounterBanner(
    counterValue: String,
    counterAutoDetected: Boolean,
    counterFromServerField: Boolean = false,
    counterSourceLabel: String = "",
    ocrAttemptedNoCounter: Boolean = false,
    isRecognizing: Boolean,
    isSaving: Boolean,
    hasAvrPhoto: Boolean = false,
    titleLabel: String = "Счётчик копий",
    onEditCounter: () -> Unit,
    onSelectRegion: () -> Unit = {}
) {
    val hasCounter = TaskSaveValidator.isValidCounter(counterValue)
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = !isSaving && !isRecognizing, onClick = onEditCounter),
        shape = RoundedCornerShape(12.dp),
        color = when {
            isRecognizing -> IntraColors.SurfaceWhite
            hasCounter -> IntraColors.EmeraldTint
            else -> IntraColors.WarningTint
        },
        border = BorderStroke(
            1.dp,
            when {
                isRecognizing -> IntraColors.BrandPrimary.copy(alpha = 0.35f)
                hasCounter -> IntraColors.EmeraldSuccess.copy(alpha = 0.45f)
                else -> IntraColors.WarningAmber.copy(alpha = 0.55f)
            }
        )
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            if (isRecognizing) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CircularProgressIndicator(
                        color = IntraColors.BrandPrimary,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Распознаём счётчик и S/N по документам...",
                        style = MaterialTheme.typography.bodySmall,
                        color = IntraColors.TextPrimary,
                        fontWeight = FontWeight.Medium
                    )
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = titleLabel,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = if (hasCounter) IntraColors.EmeraldDeep.copy(alpha = 0.9f) else IntraColors.WarningAmber
                        )
                        if (hasCounter) {
                            Text(
                                text = AvrCounterParser.formatCounterDisplay(counterValue),
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis,
                                color = IntraColors.EmeraldDeep
                            )
                            Text(
                                text = when {
                                    counterSourceLabel.isNotBlank() -> counterSourceLabel
                                    counterAutoDetected -> "Автоматически распознан по документам"
                                    counterFromServerField -> "Загружен из заявки"
                                    else -> "Указано инженером вручную"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = IntraColors.EmeraldDeep.copy(alpha = 0.85f)
                            )
                        } else {
                            Text(
                                text = "Не указан",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = IntraColors.WarningAmber
                            )
                            Text(
                                text = if (ocrAttemptedNoCounter) {
                                    "Не распознан по тест-листу, ЛК и АВР - введите вручную"
                                } else {
                                    "Проверка: Тест-лист -> Лист конфигурации -> АВР (или вручную)"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = IntraColors.TextSecondary
                            )
                        }
                    }
                    Column(
                        horizontalAlignment = Alignment.End,
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = IntraColors.SurfaceWhite
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Edit,
                                    contentDescription = null,
                                    tint = if (hasCounter) IntraColors.EmeraldDeep else IntraColors.WarningAmber,
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = if (hasCounter) "Изменить" else "Ввести",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (hasCounter) IntraColors.EmeraldDeep else IntraColors.WarningAmber,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        }
                        if (hasAvrPhoto) {
                            Surface(
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable(enabled = !isSaving, onClick = onSelectRegion),
                                shape = RoundedCornerShape(10.dp),
                                color = IntraColors.BrandPrimary.copy(alpha = 0.12f)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.CropFree,
                                        contentDescription = null,
                                        tint = IntraColors.BrandPrimary,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(
                                        text = "Область",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = IntraColors.BrandPrimary,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AvrColorCounterBanner(
    colorCounterValue: String,
    isSaving: Boolean,
    onEditColorCounter: () -> Unit,
    onRemoveColorCounter: () -> Unit
) {
    val hasCounter = TaskSaveValidator.isValidCounter(colorCounterValue)
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = !isSaving, onClick = onEditColorCounter),
        shape = RoundedCornerShape(12.dp),
        color = if (hasCounter) IntraColors.EmeraldTint else IntraColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (hasCounter) IntraColors.EmeraldSuccess.copy(alpha = 0.45f) else IntraColors.BrandPrimary.copy(alpha = 0.35f)
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(end = 8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = "Цветной счётчик",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = if (hasCounter) IntraColors.EmeraldDeep.copy(alpha = 0.9f) else IntraColors.BrandPrimary
                )
                if (hasCounter) {
                    Text(
                        text = AvrCounterParser.formatCounterDisplay(colorCounterValue),
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                        color = IntraColors.EmeraldDeep
                    )
                    Text(
                        text = "Для цветного аппарата",
                        style = MaterialTheme.typography.labelSmall,
                        color = IntraColors.EmeraldDeep.copy(alpha = 0.85f)
                    )
                } else {
                    Text(
                        text = "Не указан",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.BrandPrimary
                    )
                    Text(
                        text = "Нажмите для ввода цветного счётчика",
                        style = MaterialTheme.typography.labelSmall,
                        color = IntraColors.TextSecondary
                    )
                }
            }
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = IntraColors.SurfaceWhite,
                    border = if (hasCounter) null else BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.25f))
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Edit,
                            contentDescription = null,
                            tint = if (hasCounter) IntraColors.EmeraldDeep else IntraColors.BrandPrimary,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (hasCounter) "Изменить" else "Ввести",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (hasCounter) IntraColors.EmeraldDeep else IntraColors.BrandPrimary,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
                Surface(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .clip(RoundedCornerShape(10.dp))
                        .clickable(enabled = !isSaving, onClick = onRemoveColorCounter),
                    shape = RoundedCornerShape(10.dp),
                    color = IntraColors.ErrorTint
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = null,
                            tint = IntraColors.ErrorRed,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "Убрать",
                            style = MaterialTheme.typography.labelMedium,
                            color = IntraColors.ErrorRed,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun AvrSerialBanner(
    equipmentScan: EquipmentScanResult?,
    expectedSerial: String,
    isSaving: Boolean,
    onEditSerial: () -> Unit
) {
    val serial = equipmentScan?.serialNumber.orEmpty()
    val hasSerial = serial.isNotBlank()
    val isMismatch = hasSerial && equipmentScan?.matchesTicket == false

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = !isSaving, onClick = onEditSerial),
        shape = RoundedCornerShape(12.dp),
        color = when {
            isMismatch -> IntraColors.ErrorTint
            hasSerial -> IntraColors.EmeraldTint
            else -> IntraColors.WarningTint
        },
        border = BorderStroke(
            1.dp,
            when {
                isMismatch -> IntraColors.ErrorRed.copy(alpha = 0.55f)
                hasSerial -> IntraColors.EmeraldSuccess.copy(alpha = 0.45f)
                else -> IntraColors.WarningAmber.copy(alpha = 0.55f)
            }
        )
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Серийный номер (S/N)",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = when {
                        isMismatch -> IntraColors.ErrorRed
                        hasSerial -> IntraColors.EmeraldDeep.copy(alpha = 0.9f)
                        else -> IntraColors.WarningAmber
                    }
                )
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = IntraColors.SurfaceWhite
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Edit,
                            contentDescription = null,
                            tint = when {
                                isMismatch -> IntraColors.ErrorRed
                                hasSerial -> IntraColors.EmeraldDeep
                                else -> IntraColors.WarningAmber
                            },
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (hasSerial) "Изменить" else "Ввести",
                            style = MaterialTheme.typography.labelMedium,
                            color = when {
                                isMismatch -> IntraColors.ErrorRed
                                hasSerial -> IntraColors.EmeraldDeep
                                else -> IntraColors.WarningAmber
                            },
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            if (hasSerial) {
                Text(
                    text = serial,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                    color = if (isMismatch) IntraColors.ErrorRed else IntraColors.EmeraldDeep
                )
                val subtitle = when {
                    equipmentScan?.matchesTicket == true -> "Совпадает с заявкой"
                    equipmentScan?.matchesTicket == false ->
                        equipmentScan.matchNote.ifBlank { "Не совпадает с заявкой" }
                    equipmentScan?.rawSource == "Ручной ввод" -> "Указано инженером вручную"
                    equipmentScan?.rawSource == "Фото документа (OCR)" -> "Автоматически распознан на фото документа"
                    else -> "Считан с шильдика / штрихкода"
                }
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isMismatch) {
                        IntraColors.ErrorRed.copy(alpha = 0.9f)
                    } else {
                        IntraColors.EmeraldDeep.copy(alpha = 0.85f)
                    }
                )
            } else {
                Text(
                    text = "Не указан",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.WarningAmber
                )
                Text(
                    text = if (expectedSerial.isNotBlank()) {
                        "По заявке: $expectedSerial - нажмите для ввода"
                    } else {
                        "Нажмите для ввода или сканирования"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = IntraColors.TextSecondary
                )
            }
        }
    }
}

@Composable
fun DeferredOutboxCard(
    entry: PendingOutboxEntry,
    isSaving: Boolean,
    onRetryNow: () -> Unit,
    onCancelDeferred: () -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        color = IntraColors.WarningTint,
        border = BorderStroke(1.dp, IntraColors.WarningAmber.copy(alpha = 0.55f))
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Rounded.CloudUpload,
                    contentDescription = null,
                    tint = IntraColors.WarningAmber,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "В очереди отложенной отправки",
                    style = MaterialTheme.typography.titleSmall,
                    color = IntraColors.TextPrimary,
                    fontWeight = FontWeight.Bold
                )
            }
            Text(
                text = "Зафиксировано: ${entry.recordedAtText}",
                style = MaterialTheme.typography.labelMedium,
                color = IntraColors.WarningAmber,
                fontWeight = FontWeight.SemiBold
            )
            entry.lastError?.takeIf { it.isNotBlank() }?.let { err ->
                Text(
                    text = "Причина задержки: $err",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )
            }
            Text(
                text = "Как только Интра станет доступна, данные и фото отправятся с зафиксированным временем. Если измените статус или файлы и нажмёте «Обновить очередь», данные перезапишутся на новые.",
                style = MaterialTheme.typography.bodySmall,
                color = IntraColors.TextSecondary
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onRetryNow,
                    enabled = !isSaving,
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = IntraColors.WarningAmber,
                        contentColor = Color.White
                    )
                ) {
                    Text("Отправить сейчас", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                TextButton(
                    onClick = onCancelDeferred,
                    enabled = !isSaving
                ) {
                    Text("Отменить", color = IntraColors.ErrorRed)
                }
            }
        }
    }
}

enum class StatusCheckIconKind {
    AVR, TEST_LIST, COUNTER, PARTS
}

enum class StatusIconTone {
    GRAY, GREEN, BLUE, ERROR
}

@Composable
fun PostponeDeadlineCard(
    checked: Boolean,
    enabled: Boolean,
    onToggle: (Boolean) -> Unit
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (checked) Color(0xFFFEF3C7) else Color(0xFFFFFBEB),
        border = BorderStroke(
            width = if (checked) 1.5.dp else 1.dp,
            color = if (checked) Color(0xFFD97706) else Color(0xFFF59E0B)
        ),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(enabled = enabled) { onToggle(!checked) }
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Checkbox(
                checked = checked,
                enabled = enabled,
                onCheckedChange = onToggle,
                colors = CheckboxDefaults.colors(
                    checkedColor = Color(0xFFD97706),
                    uncheckedColor = Color(0xFFB45309)
                )
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Перенос срока",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF78350F)
                )
                Text(
                    text = "Статус СПВ (требуется АВР)",
                    style = MaterialTheme.typography.labelSmall,
                    color = Color(0xFFB45309)
                )
            }
        }
    }
}

@Composable
fun BottomStickyBar(
    state: TaskDetailUiState,
    onSaveClick: () -> Unit
) {
    val readiness = state.saveReadiness
    var activeTooltip by remember { mutableStateOf<StatusCheckIconKind?>(null) }

    LaunchedEffect(readiness.hasIncompletePartRows) {
        if (!readiness.hasIncompletePartRows && activeTooltip == StatusCheckIconKind.PARTS) {
            activeTooltip = null
        }
    }

    val avrTone = if (readiness.hasAvr) StatusIconTone.GREEN else StatusIconTone.GRAY
    val testTone = when {
        readiness.hasTestList -> StatusIconTone.GREEN
        readiness.skipTestListAndCounter -> StatusIconTone.BLUE
        else -> StatusIconTone.GRAY
    }
    val counterTone = when {
        readiness.hasValidCounter -> StatusIconTone.GREEN
        readiness.skipTestListAndCounter -> StatusIconTone.BLUE
        else -> StatusIconTone.GRAY
    }
    val partsTone = when {
        readiness.hasIncompletePartRows -> StatusIconTone.ERROR
        state.completePartRowsCount > 0 -> StatusIconTone.GREEN
        else -> StatusIconTone.GRAY
    }

    val tooltipContent: Pair<String, String>? = when (activeTooltip) {
        StatusCheckIconKind.AVR -> "АВР" to if (readiness.hasAvr) {
            "Документ приложен"
        } else {
            "Не приложен (обязательно)"
        }
        StatusCheckIconKind.TEST_LIST -> "Тест-лист" to when {
            readiness.hasTestList -> "Документ приложен"
            readiness.skipTestListAndCounter ->
                if (state.postponeDeadline) "Не требуется для СПВ (Перенос срока)" else "Не требуется (отмечено «Нет доступа»)"
            else -> "Не приложен (обязательно)"
        }
        StatusCheckIconKind.COUNTER -> "Счётчик" to when {
            readiness.hasValidCounter && TaskSaveValidator.isValidCounter(state.colorCounterValue) ->
                "Указан: ${AvrCounterParser.formatCounterDisplay(state.counterValue)} / ${AvrCounterParser.formatCounterDisplay(state.colorCounterValue)}"
            readiness.hasValidCounter ->
                "Указан: ${AvrCounterParser.formatCounterDisplay(state.counterValue)}"
            readiness.skipTestListAndCounter ->
                if (state.postponeDeadline) "Не требуется для СПВ (Перенос срока)" else "Не требуется (отмечено «Нет доступа»)"
            else ->
                "Не указан (обязательно)"
        }
        StatusCheckIconKind.PARTS -> "Товары (необязательно)" to when {
            readiness.hasIncompletePartRows ->
                "Заполните все 3 поля: Парт-номер, УТ и Количество (> 0)"
            state.completePartRowsCount > 0 ->
                "Добавлено позиций: ${state.completePartRowsCount}"
            else ->
                "Не добавлены (поле необязательно)"
        }
        null -> null
    }

    val isSpvMode = state.postponeDeadline
    val ctaLabel = if (state.queuedOutbox != null) "Обновить очередь" else if (isSpvMode) "СПВ" else "Починил"

    Surface(
        color = IntraColors.SurfaceWhite,
        shadowElevation = 10.dp,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            AnimatedVisibility(visible = state.actionMessage != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = IntraColors.ErrorTint,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 150.dp)
                ) {
                    Text(
                        text = state.actionMessage.orEmpty(),
                        color = IntraColors.ErrorRed,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }
            }

            AnimatedVisibility(
                visible = !state.isSaving && tooltipContent != null,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut()
            ) {
                tooltipContent?.let { (title, desc) ->
                    val tipTone = when (activeTooltip) {
                        StatusCheckIconKind.AVR -> avrTone
                        StatusCheckIconKind.TEST_LIST -> testTone
                        StatusCheckIconKind.COUNTER -> counterTone
                        StatusCheckIconKind.PARTS -> partsTone
                        null -> StatusIconTone.GRAY
                    }
                    val dotColor = when (tipTone) {
                        StatusIconTone.GREEN -> IntraColors.EmeraldSuccess
                        StatusIconTone.BLUE -> IntraColors.BrandPrimary
                        StatusIconTone.ERROR -> IntraColors.ErrorRed
                        StatusIconTone.GRAY -> IntraColors.TextTertiary
                    }
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { activeTooltip = null },
                        shape = RoundedCornerShape(12.dp),
                        color = IntraColors.BackgroundIce,
                        border = BorderStroke(1.dp, dotColor.copy(alpha = 0.4f)),
                        shadowElevation = 2.dp
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(9.dp)
                                    .background(dotColor, RoundedCornerShape(50))
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = title,
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = IntraColors.TextPrimary
                                )
                                Text(
                                    text = desc,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = IntraColors.TextSecondary
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Закрыть подсказку",
                                tint = IntraColors.TextTertiary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }

            if (!state.isSaving) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    StatusCheckIconBadge(
                        icon = Icons.Rounded.Description,
                        contentDescription = "АВР",
                        tone = avrTone,
                        selected = activeTooltip == StatusCheckIconKind.AVR,
                        onClick = {
                            activeTooltip = if (activeTooltip == StatusCheckIconKind.AVR) null else StatusCheckIconKind.AVR
                        }
                    )
                    StatusCheckIconBadge(
                        icon = Icons.AutoMirrored.Rounded.FactCheck,
                        contentDescription = "Тест-лист",
                        tone = testTone,
                        selected = activeTooltip == StatusCheckIconKind.TEST_LIST,
                        onClick = {
                            activeTooltip = if (activeTooltip == StatusCheckIconKind.TEST_LIST) null else StatusCheckIconKind.TEST_LIST
                        }
                    )
                    StatusCheckIconBadge(
                        icon = Icons.Rounded.Speed,
                        contentDescription = "Счётчик",
                        tone = counterTone,
                        selected = activeTooltip == StatusCheckIconKind.COUNTER,
                        onClick = {
                            activeTooltip = if (activeTooltip == StatusCheckIconKind.COUNTER) null else StatusCheckIconKind.COUNTER
                        }
                    )
                    if (readiness.hasIncompletePartRows) {
                        StatusCheckIconBadge(
                            icon = Icons.Rounded.Inventory2,
                            contentDescription = "Товары",
                            tone = partsTone,
                            selected = activeTooltip == StatusCheckIconKind.PARTS,
                            onClick = {
                                activeTooltip = if (activeTooltip == StatusCheckIconKind.PARTS) null else StatusCheckIconKind.PARTS
                            }
                        )
                    }
                }
            }

            Button(
                onClick = onSaveClick,
                enabled = state.canSave,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isSpvMode) Color(0xFFD97706) else IntraColors.EmeraldSuccess,
                    contentColor = Color.White,
                    disabledContainerColor = IntraColors.SubtleBorder,
                    disabledContentColor = IntraColors.TextTertiary
                )
            ) {
                if (state.isSaving) {
                    CircularProgressIndicator(
                        color = Color.White,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = state.savingStage.ifBlank { "Сохранение..." },
                        style = MaterialTheme.typography.titleSmall
                    )
                } else {
                    Icon(
                        imageVector = if (isSpvMode) Icons.Rounded.Schedule else Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = ctaLabel,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}

@Composable
fun StatusCheckIconBadge(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    tone: StatusIconTone,
    selected: Boolean,
    onClick: () -> Unit
) {
    val bgColor by animateColorAsState(
        targetValue = when (tone) {
            StatusIconTone.GREEN -> IntraColors.EmeraldTint
            StatusIconTone.BLUE -> IntraColors.BrandPrimary.copy(alpha = 0.14f)
            StatusIconTone.ERROR -> IntraColors.ErrorTint
            StatusIconTone.GRAY -> IntraColors.BackgroundIce
        },
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "status_icon_bg"
    )
    val iconColor by animateColorAsState(
        targetValue = when (tone) {
            StatusIconTone.GREEN -> IntraColors.EmeraldDeep
            StatusIconTone.BLUE -> IntraColors.BrandPrimary
            StatusIconTone.ERROR -> IntraColors.ErrorRed
            StatusIconTone.GRAY -> IntraColors.TextTertiary
        },
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "status_icon_fg"
    )
    val borderColor = when {
        selected -> iconColor
        tone == StatusIconTone.GRAY -> IntraColors.SubtleBorder
        else -> iconColor.copy(alpha = 0.45f)
    }

    Box(
        modifier = Modifier
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Surface(
            modifier = Modifier.size(34.dp),
            shape = RoundedCornerShape(10.dp),
            color = bgColor,
            border = BorderStroke(if (selected) 1.5.dp else 1.dp, borderColor),
            shadowElevation = if (selected) 2.dp else 0.5.dp
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = contentDescription,
                    tint = iconColor,
                    modifier = Modifier.size(17.dp)
                )
                if (tone != StatusIconTone.GRAY) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(3.dp)
                            .size(5.dp)
                            .background(iconColor, RoundedCornerShape(50))
                    )
                }
            }
        }
    }
}

@Composable
fun SerialNumberInputDialog(
    initialValue: String,
    expectedSerial: String,
    ticketText: String,
    onOpenScanner: () -> Unit,
    onClear: () -> Unit,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit
) {
    var inputText by remember(initialValue) {
        mutableStateOf(EquipmentScanParser.normalizePrinterSerial(initialValue))
    }
    val normalized = EquipmentScanParser.normalizePrinterSerial(inputText)
    val liveMatch = remember(normalized, ticketText) {
        EquipmentScanParser.buildManualResult(
            modelName = "",
            serialNumber = normalized,
            inventoryNumber = "",
            ticketText = ticketText,
            rawSource = "Ручной ввод"
        )
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            color = IntraColors.SurfaceWhite,
            shadowElevation = 14.dp
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Rounded.QrCodeScanner,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(22.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Серийный номер (АВР)",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                }

                Text(
                    text = "Укажите или отсканируйте серийный номер аппарата. Буквы O автоматически заменяются на 0.",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )

                if (expectedSerial.isNotBlank() && !normalized.equals(expectedSerial, ignoreCase = true)) {
                    OutlinedButton(
                        onClick = { inputText = EquipmentScanParser.normalizePrinterSerial(expectedSerial) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.45f))
                    ) {
                        Text(
                            text = "Подставить из заявки: $expectedSerial",
                            style = MaterialTheme.typography.labelMedium,
                            color = IntraColors.BrandPrimary
                        )
                    }
                }

                OutlinedTextField(
                    value = inputText,
                    onValueChange = { raw ->
                        inputText = EquipmentScanParser.normalizePrinterSerial(raw)
                    },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Серийный номер (S/N)") },
                    placeholder = { Text("Например: CNG9D4V0G3") },
                    shape = RoundedCornerShape(14.dp),
                    keyboardOptions = KeyboardOptions(
                        imeAction = ImeAction.Done
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = { if (normalized.isNotBlank()) onConfirm(normalized) }
                    ),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IntraColors.BrandPrimary,
                        unfocusedBorderColor = IntraColors.SubtleBorder
                    )
                )

                if (normalized.isNotEmpty()) {
                    val previewText = when (liveMatch?.matchesTicket) {
                        true -> "Значение к отправке: $normalized (${liveMatch.matchNote})"
                        false -> liveMatch.matchNote
                        null -> "Значение к отправке: $normalized"
                    }
                    Text(
                        text = previewText,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (liveMatch?.matchesTicket == false) {
                            IntraColors.ErrorRed
                        } else {
                            IntraColors.EmeraldDeep
                        },
                        fontWeight = FontWeight.SemiBold
                    )
                }

                OutlinedButton(
                    onClick = onOpenScanner,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.45f))
                ) {
                    Icon(
                        imageVector = Icons.Rounded.QrCodeScanner,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Сканировать серийный номер",
                        color = IntraColors.BrandPrimary
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End
                ) {
                    if (initialValue.isNotBlank()) {
                        TextButton(onClick = onClear) {
                            Text("Очистить", color = IntraColors.ErrorRed)
                        }
                        Spacer(modifier = Modifier.weight(1f))
                    }
                    TextButton(onClick = onDismiss) {
                        Text("Отмена", color = IntraColors.TextSecondary)
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Button(
                        onClick = { onConfirm(normalized) },
                        enabled = normalized.isNotBlank(),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = IntraColors.BrandPrimary,
                            contentColor = Color.White
                        )
                    ) {
                        Text("Применить")
                    }
                }
            }
        }
    }
}


@Composable
fun PartsItemsCard(
    rows: List<TicketPartItemRow>,
    expanded: Boolean,
    enabled: Boolean,
    onToggleExpand: () -> Unit,
    onAddRow: () -> Unit,
    onRemoveRow: (String) -> Unit,
    onUpdateRow: (String, String?, String?, String?) -> Unit
) {
    val filledCount = rows.count { !it.isBlankRow }
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onToggleExpand)
                    .padding(vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.FactCheck,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(19.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Товары заявки",
                        style = MaterialTheme.typography.titleMedium,
                        color = IntraColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    StatusPill(
                        text = if (filledCount > 0) "Строк: $filledCount" else "Добавить",
                        isRepaired = filledCount > 0
                    )
                    Icon(
                        imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = if (expanded) "Свернуть" else "Развернуть",
                        tint = IntraColors.TextSecondary
                    )
                }
            }

            AnimatedVisibility(
                visible = expanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut()
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    rows.forEachIndexed { idx, row ->
                        val isRowIncomplete = row.isIncompleteRow
                        val partErr = isRowIncomplete && row.partNumber.isBlank()
                        val utErr = isRowIncomplete && row.ut.isBlank()
                        val qtyErr = isRowIncomplete && !row.isQuantityPositive
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            color = IntraColors.SurfaceMuted,
                            border = BorderStroke(
                                1.dp,
                                if (isRowIncomplete) IntraColors.ErrorRed.copy(alpha = 0.65f) else IntraColors.SubtleBorder
                            )
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Позиция ${idx + 1}",
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (isRowIncomplete) IntraColors.ErrorRed else IntraColors.TextSecondary
                                    )
                                    TextButton(
                                        onClick = { onRemoveRow(row.id) },
                                        enabled = enabled,
                                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.DeleteOutline,
                                            contentDescription = null,
                                            tint = IntraColors.ErrorRed,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "Удалить",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = IntraColors.ErrorRed
                                        )
                                    }
                                }

                                OutlinedTextField(
                                    value = row.partNumber,
                                    onValueChange = { onUpdateRow(row.id, it, null, null) },
                                    label = { Text("Парт-номер (артикул)") },
                                    singleLine = true,
                                    isError = partErr,
                                    enabled = enabled,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(12.dp),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = IntraColors.BrandPrimary,
                                        unfocusedBorderColor = IntraColors.SubtleBorder,
                                        errorBorderColor = IntraColors.ErrorRed,
                                        focusedContainerColor = IntraColors.SurfaceWhite,
                                        unfocusedContainerColor = IntraColors.SurfaceWhite,
                                        errorContainerColor = IntraColors.SurfaceWhite
                                    )
                                )

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    OutlinedTextField(
                                        value = row.ut,
                                        onValueChange = { onUpdateRow(row.id, null, it, null) },
                                        label = { Text("УТ") },
                                        singleLine = true,
                                        isError = utErr,
                                        enabled = enabled,
                                        modifier = Modifier.weight(1.25f),
                                        shape = RoundedCornerShape(12.dp),
                                        colors = OutlinedTextFieldDefaults.colors(
                                            focusedBorderColor = IntraColors.BrandPrimary,
                                            unfocusedBorderColor = IntraColors.SubtleBorder,
                                            errorBorderColor = IntraColors.ErrorRed,
                                            focusedContainerColor = IntraColors.SurfaceWhite,
                                            unfocusedContainerColor = IntraColors.SurfaceWhite,
                                            errorContainerColor = IntraColors.SurfaceWhite
                                        )
                                    )
                                    OutlinedTextField(
                                        value = row.quantity,
                                        onValueChange = { onUpdateRow(row.id, null, null, it) },
                                        label = { Text("Количество") },
                                        singleLine = true,
                                        isError = qtyErr,
                                        enabled = enabled,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        modifier = Modifier.weight(1f),
                                        shape = RoundedCornerShape(12.dp),
                                        colors = OutlinedTextFieldDefaults.colors(
                                            focusedBorderColor = IntraColors.BrandPrimary,
                                            unfocusedBorderColor = IntraColors.SubtleBorder,
                                            errorBorderColor = IntraColors.ErrorRed,
                                            focusedContainerColor = IntraColors.SurfaceWhite,
                                            unfocusedContainerColor = IntraColors.SurfaceWhite,
                                            errorContainerColor = IntraColors.SurfaceWhite
                                        )
                                    )
                                }
                                if (isRowIncomplete) {
                                    Text(
                                        text = "Заполните все 3 поля: Парт-номер (артикул), УТ и Количество (> 0)",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = IntraColors.ErrorRed
                                    )
                                }
                            }
                        }
                    }

                    OutlinedButton(
                        onClick = onAddRow,
                        enabled = enabled,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.55f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.AddCircleOutline,
                            contentDescription = null,
                            tint = IntraColors.BrandPrimary,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Добавить строку",
                            color = IntraColors.BrandPrimary,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WarehouseSelectorCard(
    fieldName: String,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    selectionState: WarehouseSelectionState,
    selectedOption: TaskTypeComboBoxOption?,
    otherWarehouse: Boolean,
    autoSelected: Boolean,
    enabled: Boolean,
    onToggleOtherWarehouse: (Boolean) -> Unit,
    onSelectOption: (TaskTypeComboBoxOption) -> Unit
) {
    var showPickerDialog by remember { mutableStateOf(false) }

    if (showPickerDialog) {
        WarehousePickerDialog(
            title = "Выбор склада ($fieldName)",
            options = selectionState.visibleOptions,
            selectedId = selectedOption?.id,
            onDismiss = { showPickerDialog = false },
            onSelect = { opt ->
                showPickerDialog = false
                onSelectOption(opt)
            }
        )
    }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onToggleExpand)
                    .padding(vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SwapHoriz,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(19.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Склад ($fieldName)",
                        style = MaterialTheme.typography.titleMedium,
                        color = IntraColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    if (selectedOption != null) {
                        StatusPill(
                            text = if (autoSelected) "Авто" else "Выбран",
                            isRepaired = true
                        )
                    } else {
                        StatusPill(
                            text = "Не выбран",
                            isRepaired = false
                        )
                    }
                    Icon(
                        imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = if (expanded) "Свернуть" else "Развернуть",
                        tint = IntraColors.TextSecondary
                    )
                }
            }

            AnimatedVisibility(
                visible = expanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut()
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .clickable(enabled = enabled && selectionState.visibleOptions.isNotEmpty()) {
                                showPickerDialog = true
                            },
                        shape = RoundedCornerShape(14.dp),
                        color = IntraColors.SurfaceMuted,
                        border = BorderStroke(
                            1.dp,
                            if (selectedOption != null) IntraColors.EmeraldSuccess.copy(alpha = 0.55f) else IntraColors.SubtleBorder
                        )
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                Text(
                                    text = selectedOption?.name ?: "Выберите склад из списка...",
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = if (selectedOption != null) FontWeight.SemiBold else FontWeight.Normal,
                                    color = if (selectedOption != null) IntraColors.TextPrimary else IntraColors.TextTertiary
                                )
                                val hint = when {
                                    otherWarehouse -> "Показаны все склады в Интре (${selectionState.visibleOptions.size})"
                                    autoSelected -> "Подобран автоматически для инженера"
                                    selectionState.usingGeneralFallback -> "Общие склады без привязки к ФИО (${selectionState.visibleOptions.size})"
                                    else -> "Доступно складов: ${selectionState.visibleOptions.size}"
                                }
                                Text(
                                    text = hint,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = IntraColors.TextSecondary
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.ExpandMore,
                                contentDescription = "Открыть список",
                                tint = IntraColors.TextSecondary
                            )
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (otherWarehouse) IntraColors.BrandPrimary.copy(alpha = 0.08f) else IntraColors.SurfaceMuted)
                            .clickable(enabled = enabled) { onToggleOtherWarehouse(!otherWarehouse) }
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = otherWarehouse,
                            onCheckedChange = { if (enabled) onToggleOtherWarehouse(it) }
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Другой склад",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = IntraColors.TextPrimary
                            )
                            Text(
                                text = "Разблокировать выбор из всех складов IntraService",
                                style = MaterialTheme.typography.labelSmall,
                                color = IntraColors.TextSecondary
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun WarehousePickerDialog(
    title: String,
    options: List<TaskTypeComboBoxOption>,
    selectedId: Int?,
    onDismiss: () -> Unit,
    onSelect: (TaskTypeComboBoxOption) -> Unit
) {
    var search by remember { mutableStateOf("") }
    val filtered = remember(options, search) {
        val q = search.trim().lowercase()
        if (q.isEmpty()) options else options.filter { it.name.lowercase().contains(q) }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth(0.94f)
                .heightIn(max = 560.dp),
            shape = RoundedCornerShape(22.dp),
            color = IntraColors.SurfaceWhite,
            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
            shadowElevation = 8.dp
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Закрыть")
                    }
                }

                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = { Text("Поиск склада...") },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IntraColors.BrandPrimary,
                        unfocusedBorderColor = IntraColors.SubtleBorder,
                        focusedContainerColor = IntraColors.SurfaceMuted,
                        unfocusedContainerColor = IntraColors.SurfaceMuted
                    )
                )

                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(filtered, key = { it.id }, contentType = { "warehouse_option" }) { opt ->
                        val isSel = opt.id == selectedId
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { onSelect(opt) },
                            shape = RoundedCornerShape(12.dp),
                            color = if (isSel) IntraColors.EmeraldTint else IntraColors.SurfaceMuted,
                            border = BorderStroke(
                                1.dp,
                                if (isSel) IntraColors.EmeraldSuccess else IntraColors.SubtleBorder
                            )
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = opt.name,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = if (isSel) FontWeight.Bold else FontWeight.Medium,
                                    color = IntraColors.TextPrimary,
                                    modifier = Modifier.weight(1f)
                                )
                                if (isSel) {
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Icon(
                                        imageVector = Icons.Rounded.CheckCircle,
                                        contentDescription = null,
                                        tint = IntraColors.EmeraldDeep,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
