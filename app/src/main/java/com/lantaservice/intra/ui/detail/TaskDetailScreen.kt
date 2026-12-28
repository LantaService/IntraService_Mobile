package com.lantaservice.intra.ui.detail

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.BitmapFactory
import android.net.Uri
import android.webkit.MimeTypeMap
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.FactCheck
import androidx.compose.material.icons.automirrored.rounded.InsertDriveFile
import androidx.compose.material.icons.rounded.AddCircleOutline
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.CropFree
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Save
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
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import coil.compose.AsyncImage
import com.lantaservice.intra.data.geo.GeoAddressSnapshot
import com.lantaservice.intra.data.model.PendingPhoto
import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.PhotoDocumentTypeLock
import com.lantaservice.intra.data.model.TaskAttachment
import com.lantaservice.intra.data.model.TaskSaveValidator
import com.lantaservice.intra.data.model.TaskTypeComboBoxOption
import com.lantaservice.intra.data.model.TicketDetail
import com.lantaservice.intra.data.model.TicketPartItemRow
import com.lantaservice.intra.data.model.TicketSaveResult
import com.lantaservice.intra.data.model.WarehouseSelectionState
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.ui.camera.EquipmentScannerScreen
import com.lantaservice.intra.ui.camera.SmartCameraScreen
import com.lantaservice.intra.ui.components.FullscreenPhotoViewer
import com.lantaservice.intra.ui.components.IntraHeaderBanner
import com.lantaservice.intra.ui.components.PrinterModelDropdownField
import com.lantaservice.intra.ui.components.StatusPill
import com.lantaservice.intra.ui.components.ViewerPhoto
import com.lantaservice.intra.ui.components.intraHeaderInsetsPadding
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.util.AvrCounterParser
import com.lantaservice.intra.util.AvrCounterRecognizer
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.EquipmentScanParser
import com.lantaservice.intra.util.EquipmentScanResult
import com.lantaservice.intra.util.ImageCompressor
import com.lantaservice.intra.util.NormalizedRect
import com.lantaservice.intra.util.PrinterCatalogEntry
import com.lantaservice.intra.util.PrinterModelCatalog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

private sealed interface PhotoTypePickerMode {
    data object ForCamera : PhotoTypePickerMode
    data object ForGallery : PhotoTypePickerMode
    data class Reclassify(val photoId: String, val currentType: PhotoDocumentType) : PhotoTypePickerMode
}

@Composable
fun TaskDetailScreen(
    viewModel: TaskDetailViewModel,
    onBack: () -> Unit,
    onSavedSuccess: (TicketSaveResult) -> Unit
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val isLandscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val lifecycleOwner = LocalLifecycleOwner.current
    val haptics = LocalHapticFeedback.current

    var showSmartCamera by remember { mutableStateOf(false) }
    var showEquipmentScanner by remember { mutableStateOf(false) }
    var showSerialInputDialog by remember { mutableStateOf(false) }
    var pendingCameraPurpose by remember { mutableStateOf("photo") }
    var smartCameraPhotoIndex by remember { mutableIntStateOf(1) }
    var activePhotoTypeForCapture by rememberSaveable { mutableStateOf(PhotoDocumentType.AVR) }
    var pendingCameraUriString by rememberSaveable { mutableStateOf<String?>(null) }
    var photoTypePickerMode by remember { mutableStateOf<PhotoTypePickerMode?>(null) }
    var avrCropTargetPhoto by remember { mutableStateOf<PendingPhoto?>(null) }
    val printerCatalogEntries by PrinterModelCatalog.entries.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) {
        PrinterModelCatalog.ensureLoaded(context)
    }

    val latestPendingAvr = remember(state.pendingPhotos, state.serverOcrPhoto) {
        state.pendingPhotos.lastOrNull { it.documentType == PhotoDocumentType.AVR }
            ?: state.pendingPhotos.lastOrNull {
                it.documentType == PhotoDocumentType.TEST_LIST || it.documentType == PhotoDocumentType.CONFIG_LIST
            }
            ?: state.serverOcrPhoto
    }
    val expectedEquipment = remember(state.detail?.name, state.detail?.description, state.detail?.customFieldsMeta?.deviceSerial) {
        state.detail?.let { EquipmentScanParser.extractExpectedFromTicket(it.serialSearchText()) }
    }

    LaunchedEffect(state.detail?.id, state.detail?.attachments) {
        if (state.detail != null) {
            viewModel.runServerAttachmentsOcrIfNeeded(context)
        }
    }

    // Automatic 1-minute silent refresh while ticket detail is active
    LaunchedEffect(lifecycleOwner) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                delay(60_000L)
                viewModel.silentAutoRefresh()
            }
        }
    }

    val takePictureFallbackLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { success ->
        val uriStr = pendingCameraUriString
        pendingCameraUriString = null
        if (success && uriStr != null) {
            viewModel.addCapturedPhoto(
                context = context,
                sourceUri = Uri.parse(uriStr),
                documentType = activePhotoTypeForCapture,
                tempFileToDelete = true
            )
        }
    }

    fun launchSystemCameraFallback() {
        val (_, uri) = ImageCompressor.createTempCameraFile(context, state.taskId)
        pendingCameraUriString = uri.toString()
        takePictureFallbackLauncher.launch(uri)
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            if (pendingCameraPurpose == "equipment") {
                showEquipmentScanner = true
            } else {
                smartCameraPhotoIndex = viewModel.nextPhotoIndex()
                showSmartCamera = true
            }
        }
        pendingCameraPurpose = "photo"
    }

    fun startCameraWithType(docType: PhotoDocumentType) {
        activePhotoTypeForCapture = docType
        pendingCameraPurpose = "photo"
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            smartCameraPhotoIndex = viewModel.nextPhotoIndex()
            showSmartCamera = true
        } else {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    fun startEquipmentScanner() {
        pendingCameraPurpose = "equipment"
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            showEquipmentScanner = true
        } else {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    val pickGalleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickMultipleVisualMedia(maxItems = 5)
    ) { uris ->
        if (uris.isNotEmpty()) {
            viewModel.addPhotoUris(
                context = context,
                uris = uris,
                documentType = activePhotoTypeForCapture
            )
        }
    }

    photoTypePickerMode?.let { mode ->
        val preselected = when (mode) {
            is PhotoTypePickerMode.Reclassify -> mode.currentType
            else -> activePhotoTypeForCapture
        }
        PhotoTypePickerDialog(
            title = if (mode is PhotoTypePickerMode.Reclassify) {
                "Изменить тип документа"
            } else {
                "Выберите формат фото"
            },
            subtitle = if (mode is PhotoTypePickerMode.Reclassify) {
                "Тип можно сменить в течение 5 минут после съёмки, затем он фиксируется"
            } else {
                "Сразу укажите назначение снимка (формат можно поменять в течение 5 минут)"
            },
            currentSelection = preselected,
            onDismiss = { photoTypePickerMode = null },
            onSelect = { chosenType ->
                photoTypePickerMode = null
                when (mode) {
                    is PhotoTypePickerMode.ForCamera -> startCameraWithType(chosenType)
                    is PhotoTypePickerMode.ForGallery -> {
                        activePhotoTypeForCapture = chosenType
                        pickGalleryLauncher.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                        )
                    }
                    is PhotoTypePickerMode.Reclassify -> {
                        viewModel.changePhotoDocumentType(context, mode.photoId, chosenType)
                    }
                }
            }
        )
    }

    if (state.showManualCounterPrompt) {
        CounterInputDialog(
            initialValue = state.counterValue,
            reasonMessage = state.counterPromptReason,
            hasAvrPhoto = latestPendingAvr != null,
            onOpenCropDialog = {
                latestPendingAvr?.let { avr ->
                    viewModel.dismissManualCounterDialog()
                    avrCropTargetPhoto = avr
                }
            },
            onDismiss = viewModel::dismissManualCounterDialog,
            onConfirm = viewModel::submitManualCounter
        )
    }

    if (state.showManualColorCounterPrompt) {
        CounterInputDialog(
            initialValue = state.colorCounterValue,
            reasonMessage = state.colorCounterPromptReason,
            hasAvrPhoto = false,
            title = "Цветной счётчик копий",
            inputLabel = "Цветной счётчик",
            placeholderText = "Например: 42150",
            defaultSubtitle = "Укажите значение цветного счётчика аппарата для цветных МФУ (будет передано в заявку).",
            onDismiss = viewModel::dismissManualColorCounterDialog,
            onConfirm = viewModel::submitManualColorCounter
        )
    }

    avrCropTargetPhoto?.let { targetPhoto ->
        val savedTemplate = remember(targetPhoto.id) {
            AvrCounterRecognizer.loadAvrTemplateRoi(context)
        }
        AvrCounterCropDialog(
            photo = targetPhoto,
            initialRoi = state.detectedCounterRoi ?: savedTemplate,
            isRecognizing = state.isRecognizingRoiCrop,
            onDismiss = {
                if (!state.isRecognizingRoiCrop) {
                    avrCropTargetPhoto = null
                }
            },
            onRecognizeRegion = { roi, saveTemplate ->
                viewModel.recognizeCounterFromCrop(
                    context = context,
                    photoFile = targetPhoto.file,
                    roi = roi,
                    saveTemplate = saveTemplate
                ) {
                    avrCropTargetPhoto = null
                }
            }
        )
    }

    if (showEquipmentScanner) {
        val ticketTextForScanner = state.detail?.serialSearchText().orEmpty()
        EquipmentScannerScreen(
            taskId = state.taskId,
            ticketText = ticketTextForScanner,
            onDismiss = { showEquipmentScanner = false },
            onResultConfirmed = { scanResult ->
                showEquipmentScanner = false
                viewModel.onEquipmentScanned(scanResult)
            }
        )
    }

    if (showSerialInputDialog) {
        SerialNumberInputDialog(
            initialValue = state.equipmentScan?.serialNumber.orEmpty(),
            expectedSerial = expectedEquipment?.serialNumber.orEmpty(),
            ticketText = state.detail?.serialSearchText().orEmpty(),
            onOpenScanner = {
                showSerialInputDialog = false
                startEquipmentScanner()
            },
            onClear = {
                showSerialInputDialog = false
                viewModel.clearEquipmentScan()
            },
            onDismiss = { showSerialInputDialog = false },
            onConfirm = { serialNumber ->
                showSerialInputDialog = false
                viewModel.updateSerialNumberManual(serialNumber)
            }
        )
    }

    if (showSmartCamera) {
        SmartCameraScreen(
            taskId = state.taskId,
            photoIndex = smartCameraPhotoIndex,
            documentType = activePhotoTypeForCapture,
            onDismiss = { showSmartCamera = false },
            onPhotoAccepted = { photo ->
                showSmartCamera = false
                viewModel.addPreparedPhoto(context, photo)
            },
            onCameraFallbackRequested = {
                showSmartCamera = false
                launchSystemCameraFallback()
            }
        )
    }

    state.viewerPhoto?.let { photo ->
        FullscreenPhotoViewer(
            photo = photo,
            onDismiss = viewModel::closePhotoViewer
        )
    }

    val density = LocalDensity.current
    val imeBottomDp = with(density) { WindowInsets.ime.getBottom(this).toDp() }
    val navBarBottomDp = with(density) { WindowInsets.navigationBars.getBottom(this).toDp() }
    val isImeVisible = imeBottomDp > 0.dp

    Scaffold(
        containerColor = IntraColors.BackgroundIce,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            IntraHeaderBanner(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .intraHeaderInsetsPadding()
                        .padding(horizontal = 10.dp, vertical = if (isLandscape) 4.dp else 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(
                            onClick = onBack,
                            colors = IconButtonDefaults.iconButtonColors(contentColor = Color.White)
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Назад"
                            )
                        }
                        Spacer(modifier = Modifier.width(4.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Заявка #${state.taskId}",
                                color = Color.White,
                                style = MaterialTheme.typography.titleLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            state.detail?.let { d ->
                                Text(
                                    text = d.statusName,
                                    color = Color.White.copy(alpha = 0.88f),
                                    style = MaterialTheme.typography.bodySmall,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.width(8.dp))
                    IconButton(
                        onClick = {
                            viewModel.loadDetail(forceRefresh = true)
                            viewModel.refreshGeolocation()
                        },
                        colors = IconButtonDefaults.iconButtonColors(contentColor = Color.White)
                    ) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Обновить")
                    }
                }
            }
        },
        bottomBar = {
            if (state.detail != null && !isImeVisible) {
                BottomStickyBar(
                    state = state,
                    onSaveClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        viewModel.saveChanges(onSavedSuccess)
                    }
                )
            }
        }
    ) { innerPadding ->
        val contentBottomPadding = maxOf(
            innerPadding.calculateBottomPadding(),
            imeBottomDp,
            if (state.detail == null) navBarBottomDp else 0.dp
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(
                    top = innerPadding.calculateTopPadding(),
                    bottom = contentBottomPadding
                )
        ) {
            when {
                state.isLoading -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = IntraColors.BrandPrimary)
                    }
                }
                state.loadError != null && state.detail == null -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.ErrorOutline,
                            contentDescription = null,
                            tint = IntraColors.ErrorRed,
                            modifier = Modifier.size(44.dp)
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = state.loadError.orEmpty(),
                            color = IntraColors.TextPrimary,
                            style = MaterialTheme.typography.titleMedium
                        )
                        Spacer(modifier = Modifier.height(14.dp))
                        Button(
                            onClick = { viewModel.loadDetail(forceRefresh = true) },
                            colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
                        ) {
                            Text("Повторить")
                        }
                    }
                }
                state.detail != null -> {
                    val detail = state.detail!!
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        state.queuedOutbox?.let { outboxEntry ->
                            item(key = "outbox_banner", contentType = "outbox_banner") {
                                DeferredOutboxCard(
                                    entry = outboxEntry,
                                    isSaving = state.isSaving,
                                    onRetryNow = {
                                        viewModel.retryDeferredSendNow(onSavedSuccess)
                                    },
                                    onCancelDeferred = viewModel::cancelDeferredSend
                                )
                            }
                        }

                        item(key = "geo_status_pill", contentType = "geo_status_pill") {
                            GeoCaptureStatusPill(
                                geoSnapshot = state.geoSnapshot,
                                isLoadingGeo = state.isLoadingGeo,
                                onRefreshGeo = { viewModel.refreshGeolocation() }
                            )
                        }

                        item(key = "ticket_info", contentType = "ticket_info") {
                            TicketInfoCard(
                                detail = detail,
                                expanded = state.isInfoExpanded,
                                onToggleExpand = viewModel::toggleInfoExpanded,
                                onCallPhone = { phone ->
                                    val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))
                                    runCatching { context.startActivity(dialIntent) }
                                },
                                onOpenAddressOnMap = { address ->
                                    val encoded = Uri.encode(address)
                                    val geoUri = Uri.parse("geo:0,0?q=$encoded")
                                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, geoUri)) }
                                        .onFailure {
                                            val webUri = Uri.parse("https://maps.google.com/?q=$encoded")
                                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, webUri)) }
                                                .onFailure {
                                                    Toast.makeText(
                                                        context,
                                                        "На устройстве не найдено приложение карт",
                                                        Toast.LENGTH_SHORT
                                                    ).show()
                                                }
                                        }
                                }
                            )
                        }

                        item(key = "postpone_deadline", contentType = "postpone_deadline") {
                            PostponeDeadlineCard(
                                checked = state.postponeDeadline,
                                enabled = !state.isSaving,
                                onToggle = viewModel::togglePostponeDeadline
                            )
                        }

                        item(key = "attachments", contentType = "attachments") {
                            AttachmentsCard(
                                detail = detail,
                                expanded = state.isDocsExpanded,
                                onToggleExpand = viewModel::toggleDocsExpanded,
                                pendingPhotos = state.pendingPhotos,
                                counterValue = state.counterValue,
                                counterAutoDetected = state.counterAutoDetected,
                                counterFromServerField = state.counterFromServerField,
                                counterSourceLabel = state.counterSourceLabel,
                                ocrAttemptedNoCounter = state.ocrAttemptedNoCounter,
                                hasCropSource = latestPendingAvr != null,
                                isRecognizingCounter = state.isRecognizingCounter,
                                colorCounterValue = state.colorCounterValue,
                                showColorCounter = state.showColorCounter,
                                equipmentScan = state.equipmentScan,
                                expectedSerial = expectedEquipment?.serialNumber.orEmpty(),
                                printerModelInput = state.printerModelInput,
                                printerCatalogEntries = printerCatalogEntries,
                                onPrinterModelChange = viewModel::updatePrinterModel,
                                noAccess = state.noAccess,
                                onToggleNoAccess = { viewModel.setNoAccess(!state.noAccess) },
                                isProcessingPhoto = state.isProcessingPhoto,
                                isSaving = state.isSaving,
                                onTakePhoto = {
                                    photoTypePickerMode = PhotoTypePickerMode.ForCamera
                                },
                                onPickFromGallery = {
                                    photoTypePickerMode = PhotoTypePickerMode.ForGallery
                                },
                                onAddForCategory = { docType ->
                                    activePhotoTypeForCapture = docType
                                    startCameraWithType(docType)
                                },
                                onChangePhotoType = { pending ->
                                    photoTypePickerMode = PhotoTypePickerMode.Reclassify(
                                        photoId = pending.id,
                                        currentType = pending.documentType
                                    )
                                },
                                onEditCounter = viewModel::openManualCounterDialog,
                                onSelectCounterRegion = {
                                    latestPendingAvr?.let { avrCropTargetPhoto = it }
                                },
                                onAddColorCounter = viewModel::enableColorCounterAndOpenDialog,
                                onEditColorCounter = viewModel::openManualColorCounterDialog,
                                onRemoveColorCounter = viewModel::removeColorCounter,
                                onEditSerial = { showSerialInputDialog = true },
                                onRemovePending = viewModel::removePendingPhoto,
                                onPreviewPending = { pending ->
                                    viewModel.openPhotoViewer(
                                        ViewerPhoto(
                                            title = "${pending.documentType.shortTitle} - ${pending.nameWithoutExt}.jpg",
                                            model = pending.file
                                        )
                                    )
                                },
                                onClickExistingAttachment = { att ->
                                    if (att.isImage) {
                                        viewModel.openPhotoViewer(
                                            ViewerPhoto(title = att.name, model = att.url)
                                        )
                                    } else {
                                        viewModel.downloadAndOpenAttachment(att) { uri, name ->
                                            val ext = name.substringAfterLast('.', "").lowercase()
                                            val mime = MimeTypeMap.getSingleton()
                                                .getMimeTypeFromExtension(ext) ?: "*/*"
                                            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                                                setDataAndType(uri, mime)
                                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                            }
                                            runCatching { context.startActivity(viewIntent) }
                                        }
                                    }
                                }
                            )
                        }

                        item(key = "parts_items", contentType = "parts_items") {
                            PartsItemsCard(
                                rows = state.partItems,
                                expanded = state.isPartsExpanded,
                                enabled = !state.isSaving,
                                onToggleExpand = viewModel::togglePartsExpanded,
                                onAddRow = viewModel::addPartRow,
                                onRemoveRow = viewModel::removePartRow,
                                onUpdateRow = viewModel::updatePartRow
                            )
                        }

                        if (detail.customFieldsMeta.warehouseField != null) {
                            item(key = "warehouse_selector", contentType = "warehouse_selector") {
                                WarehouseSelectorCard(
                                    fieldName = detail.customFieldsMeta.warehouseField.name.ifBlank { "Инженер ОТС" },
                                    expanded = state.isWarehouseExpanded,
                                    onToggleExpand = viewModel::toggleWarehouseExpanded,
                                    selectionState = state.warehouseSelectionState,
                                    selectedOption = state.selectedWarehouseOption,
                                    otherWarehouse = state.otherWarehouse,
                                    autoSelected = state.warehouseAutoSelected,
                                    enabled = !state.isSaving,
                                    onToggleOtherWarehouse = viewModel::setOtherWarehouse,
                                    onSelectOption = viewModel::selectWarehouseOption
                                )
                            }
                        }

                        if (detail.canComment) {
                            item(key = "ticket_comment", contentType = "ticket_comment") {
                                TicketCommentCard(
                                    commentText = state.commentText,
                                    isRequired = !detail.isCurrentlyRepaired && detail.isCommentRequiredForRepaired,
                                    isSaving = state.isSaving,
                                    onCommentChange = viewModel::onCommentChange
                                )
                            }
                        }

                        item(key = "bottom_spacer", contentType = "spacer") {
                            Spacer(modifier = Modifier.height(12.dp))
                        }
                    }
                }
            }
        }
    }
}

private fun copyToClipboard(
    context: Context,
    label: String,
    text: String,
    toastMessage: String
) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText(label, text))
    Toast.makeText(context, toastMessage, Toast.LENGTH_SHORT).show()
}

@Composable
private fun AttachmentsCard(
    detail: TicketDetail,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    pendingPhotos: List<PendingPhoto>,
    counterValue: String,
    counterAutoDetected: Boolean,
    counterFromServerField: Boolean = false,
    counterSourceLabel: String = "",
    ocrAttemptedNoCounter: Boolean = false,
    hasCropSource: Boolean = false,
    isRecognizingCounter: Boolean,
    colorCounterValue: String = "",
    showColorCounter: Boolean = false,
    equipmentScan: EquipmentScanResult? = null,
    expectedSerial: String = "",
    printerModelInput: String = "",
    printerCatalogEntries: List<PrinterCatalogEntry> = emptyList(),
    onPrinterModelChange: (String) -> Unit = {},
    noAccess: Boolean = false,
    onToggleNoAccess: () -> Unit = {},
    isProcessingPhoto: Boolean,
    isSaving: Boolean,
    onTakePhoto: () -> Unit,
    onPickFromGallery: () -> Unit,
    onAddForCategory: (PhotoDocumentType) -> Unit,
    onChangePhotoType: (PendingPhoto) -> Unit,
    onEditCounter: () -> Unit,
    onSelectCounterRegion: () -> Unit = {},
    onAddColorCounter: () -> Unit = {},
    onEditColorCounter: () -> Unit = {},
    onRemoveColorCounter: () -> Unit = {},
    onEditSerial: () -> Unit = {},
    onRemovePending: (String) -> Unit,
    onPreviewPending: (PendingPhoto) -> Unit,
    onClickExistingAttachment: (TaskAttachment) -> Unit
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
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onToggleExpand),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    Icon(
                        imageVector = Icons.Rounded.AttachFile,
                        contentDescription = null,
                        tint = IntraColors.BrandPrimary,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Документы и фотоотчёт",
                        style = MaterialTheme.typography.titleMedium,
                        color = IntraColors.TextPrimary
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "${detail.attachments.size + pendingPhotos.size}",
                        style = MaterialTheme.typography.labelMedium,
                        color = IntraColors.TextSecondary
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
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {

            val skipTestListAndCounter = noAccess

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(enabled = !isSaving) { onToggleNoAccess() },
                shape = RoundedCornerShape(12.dp),
                color = if (noAccess) IntraColors.WarningTint else IntraColors.BackgroundIce,
                border = BorderStroke(
                    width = 1.dp,
                    color = if (noAccess) IntraColors.WarningAmber.copy(alpha = 0.6f) else IntraColors.SubtleBorder
                )
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Checkbox(
                        checked = noAccess,
                        onCheckedChange = if (isSaving) null else { _ -> onToggleNoAccess() }
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Нет доступа",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = IntraColors.TextPrimary
                        )
                        Text(
                            text = "Тест-лист и счётчик не обязательны (остаётся только АВР)",
                            style = MaterialTheme.typography.labelSmall,
                            color = IntraColors.TextSecondary
                        )
                    }
                }
            }

            if (detail.canAttachFiles) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = onTakePhoto,
                        enabled = !isSaving && !isProcessingPhoto,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = IntraColors.BrandPrimary,
                            contentColor = Color.White
                        )
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CameraAlt,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Сделать фото", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }

                    OutlinedButton(
                        onClick = onPickFromGallery,
                        enabled = !isSaving && !isProcessingPhoto,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, IntraColors.BrandPrimary)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.PhotoLibrary,
                            contentDescription = null,
                            tint = IntraColors.BrandPrimary,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Галерея", color = IntraColors.BrandPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            } else {
                Text(
                    text = "Прикрепление файлов ограничено правами доступа",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextTertiary
                )
            }

            AnimatedVisibility(visible = isProcessingPhoto) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(
                        color = IntraColors.BrandPrimary,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Повышение чёткости и сжатие фото...",
                        style = MaterialTheme.typography.bodySmall,
                        color = IntraColors.TextSecondary
                    )
                }
            }

            // 3 Structured Photo Document Blocks: Test-List -> Config-List -> AVR (below)
            listOf(
                PhotoDocumentType.TEST_LIST,
                PhotoDocumentType.CONFIG_LIST,
                PhotoDocumentType.AVR
            ).forEach { docType ->
                val catPending = pendingPhotos.filter { it.documentType == docType }
                val catExisting = detail.attachments.filter {
                    PhotoDocumentTypeLock.detectTypeFromFileName(it.name) == docType
                }
                PhotoCategoryBlock(
                    docType = docType,
                    pendingPhotos = catPending,
                    existingAttachments = catExisting,
                    canAttachFiles = detail.canAttachFiles,
                    isRequiredOverride = if (docType == PhotoDocumentType.TEST_LIST && skipTestListAndCounter) false else docType.isRequired,
                    isSaving = isSaving,
                    onQuickCapture = { onAddForCategory(docType) },
                    onChangePhotoType = onChangePhotoType,
                    onRemovePending = onRemovePending,
                    onPreviewPending = onPreviewPending,
                    onClickExistingAttachment = onClickExistingAttachment
                ) {
                    if (docType == PhotoDocumentType.AVR) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            AvrCounterBanner(
                                counterValue = counterValue,
                                counterAutoDetected = counterAutoDetected,
                                counterFromServerField = counterFromServerField,
                                counterSourceLabel = counterSourceLabel,
                                ocrAttemptedNoCounter = ocrAttemptedNoCounter,
                                isRecognizing = isRecognizingCounter,
                                isSaving = isSaving,
                                hasAvrPhoto = hasCropSource || catPending.isNotEmpty(),
                                titleLabel = if (showColorCounter) "Чёрно-белый счётчик" else "Счётчик копий",
                                onEditCounter = onEditCounter,
                                onSelectRegion = onSelectCounterRegion
                            )
                            if (showColorCounter) {
                                AvrColorCounterBanner(
                                    colorCounterValue = colorCounterValue,
                                    isSaving = isSaving,
                                    onEditColorCounter = onEditColorCounter,
                                    onRemoveColorCounter = onRemoveColorCounter
                                )
                            } else {
                                OutlinedButton(
                                    onClick = onAddColorCounter,
                                    enabled = !isSaving,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(12.dp),
                                    border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.35f)),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.AddCircleOutline,
                                        contentDescription = null,
                                        tint = IntraColors.BrandPrimary,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(
                                        text = "Добавить цветной счётчик",
                                        style = MaterialTheme.typography.labelLarge,
                                        color = IntraColors.BrandPrimary,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                            AvrSerialBanner(
                                equipmentScan = equipmentScan,
                                expectedSerial = expectedSerial,
                                isSaving = isSaving,
                                onEditSerial = onEditSerial
                            )
                            if (printerCatalogEntries.isNotEmpty()) {
                                var modelPickerExpanded by remember { mutableStateOf(printerModelInput.isNotBlank()) }
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(12.dp),
                                    color = IntraColors.SurfaceWhite,
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                                ) {
                                    Column(
                                        modifier = Modifier.padding(10.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable(enabled = !isSaving) {
                                                    modelPickerExpanded = !modelPickerExpanded
                                                },
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                text = if (printerModelInput.isNotBlank()) {
                                                    "Модель (OCR): $printerModelInput"
                                                } else {
                                                    "Уточнить модель аппарата (для OCR)"
                                                },
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.SemiBold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                            Icon(
                                                imageVector = if (modelPickerExpanded) {
                                                    Icons.Rounded.ExpandLess
                                                } else {
                                                    Icons.Rounded.ExpandMore
                                                },
                                                contentDescription = if (modelPickerExpanded) "Свернуть" else "Развернуть",
                                                tint = IntraColors.TextSecondary,
                                                modifier = Modifier.size(18.dp)
                                            )
                                        }
                                        AnimatedVisibility(visible = modelPickerExpanded) {
                                            PrinterModelDropdownField(
                                                value = printerModelInput,
                                                onValueChange = onPrinterModelChange,
                                                catalogEntries = printerCatalogEntries,
                                                enabled = !isSaving
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Unclassified existing server files (from web portal or previous versions)
            val otherAttachments = detail.attachments.filter {
                PhotoDocumentTypeLock.detectTypeFromFileName(it.name) == null
            }
            if (otherAttachments.isNotEmpty()) {
                Text(
                    text = "Прочие вложения в заявке (${otherAttachments.size})",
                    style = MaterialTheme.typography.labelMedium,
                    color = IntraColors.TextSecondary
                )
                val otherImages = otherAttachments.filter { it.isImage }
                val otherFiles = otherAttachments.filter { !it.isImage }

                if (otherImages.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(otherImages, key = { it.id }, contentType = { "other_image" }) { img ->
                            Box(
                                modifier = Modifier
                                    .size(90.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(IntraColors.BackgroundIce)
                                    .clickable { onClickExistingAttachment(img) }
                            ) {
                                AsyncImage(
                                    model = img.url,
                                    contentDescription = img.name,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                        }
                    }
                }

                otherFiles.forEach { fileAtt ->
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { onClickExistingAttachment(fileAtt) },
                        shape = RoundedCornerShape(12.dp),
                        color = IntraColors.BackgroundIce
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.InsertDriveFile,
                                    contentDescription = null,
                                    tint = IntraColors.BrandPrimary,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = fileAtt.name,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = IntraColors.TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.Download,
                                contentDescription = "Открыть",
                                tint = IntraColors.BrandPrimary,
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

@Composable
private fun PhotoCategoryBlock(
    docType: PhotoDocumentType,
    pendingPhotos: List<PendingPhoto>,
    existingAttachments: List<TaskAttachment>,
    canAttachFiles: Boolean,
    isRequiredOverride: Boolean = docType.isRequired,
    isSaving: Boolean,
    onQuickCapture: () -> Unit,
    onChangePhotoType: (PendingPhoto) -> Unit,
    onRemovePending: (String) -> Unit,
    onPreviewPending: (PendingPhoto) -> Unit,
    onClickExistingAttachment: (TaskAttachment) -> Unit,
    extraContent: @Composable () -> Unit = {}
) {
    val totalCount = pendingPhotos.size + existingAttachments.size
    val hasAny = totalCount > 0
    val borderColor = when {
        hasAny -> IntraColors.EmeraldSuccess.copy(alpha = 0.45f)
        isRequiredOverride -> IntraColors.WarningAmber.copy(alpha = 0.50f)
        else -> IntraColors.SubtleBorder
    }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = IntraColors.BackgroundIce,
        border = BorderStroke(1.dp, borderColor)
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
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
                            color = when {
                                hasAny -> IntraColors.EmeraldTint
                                isRequiredOverride -> IntraColors.WarningTint
                                else -> IntraColors.SurfaceWhite
                            }
                        ) {
                            Text(
                                text = when {
                                    hasAny -> "Приложено: $totalCount"
                                    isRequiredOverride -> "Обязательно"
                                    else -> "Необязательно"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = when {
                                    hasAny -> IntraColors.EmeraldDeep
                                    isRequiredOverride -> IntraColors.WarningAmber
                                    else -> IntraColors.TextSecondary
                                },
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                            )
                        }
                    }
                    if (docType.fullTitle != docType.shortTitle) {
                        Text(
                            text = docType.fullTitle,
                            style = MaterialTheme.typography.labelSmall,
                            color = IntraColors.TextTertiary
                        )
                    }
                }

                if (canAttachFiles) {
                    Spacer(modifier = Modifier.width(10.dp))
                    val btnColor = when (docType) {
                        PhotoDocumentType.AVR -> IntraColors.BrandPrimary
                        PhotoDocumentType.TEST_LIST -> IntraColors.EmeraldSuccess
                        PhotoDocumentType.CONFIG_LIST -> IntraColors.BrandCyan
                    }
                    Button(
                        onClick = onQuickCapture,
                        enabled = !isSaving,
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 9.dp),
                        elevation = ButtonDefaults.buttonElevation(defaultElevation = 2.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = btnColor,
                            contentColor = Color.White
                        ),
                        modifier = Modifier.heightIn(min = 42.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CameraAlt,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = docType.captureButtonLabel,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            if (pendingPhotos.isNotEmpty() || existingAttachments.isNotEmpty()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(pendingPhotos, key = { it.id }, contentType = { "pending_photo" }) { pending ->
                        Column(
                            modifier = Modifier.width(126.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(126.dp, 108.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(IntraColors.SurfaceWhite)
                                    .clickable { onPreviewPending(pending) }
                            ) {
                                AsyncImage(
                                    model = pending.file,
                                    contentDescription = pending.nameWithoutExt,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize()
                                )
                                Surface(
                                    shape = RoundedCornerShape(bottomEnd = 8.dp),
                                    color = if (pending.isBlurryWarning) {
                                        IntraColors.WarningAmber
                                    } else {
                                        IntraColors.EmeraldSuccess
                                    },
                                    modifier = Modifier.align(Alignment.TopStart)
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            imageVector = if (pending.isBlurryWarning) {
                                                Icons.Rounded.WarningAmber
                                            } else {
                                                Icons.Rounded.AutoFixHigh
                                            },
                                            contentDescription = null,
                                            tint = Color.White,
                                            modifier = Modifier.size(11.dp)
                                        )
                                        Spacer(modifier = Modifier.width(3.dp))
                                        Text(
                                            text = DateAndTextFormatter.formatBytes(pending.sizeBytes),
                                            color = Color.White,
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                    }
                                }
                                if (!isSaving) {
                                    IconButton(
                                        onClick = { onRemovePending(pending.id) },
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .size(48.dp)
                                            .minimumInteractiveComponentSize()
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .padding(4.dp),
                                            contentAlignment = Alignment.TopEnd
                                        ) {
                                            Surface(
                                                modifier = Modifier.size(24.dp),
                                                shape = RoundedCornerShape(50),
                                                color = Color.Black.copy(alpha = 0.6f)
                                            ) {
                                                Box(contentAlignment = Alignment.Center) {
                                                    Icon(
                                                        imageVector = Icons.Rounded.Close,
                                                        contentDescription = "Удалить",
                                                        tint = Color.White,
                                                        modifier = Modifier.size(14.dp)
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            PhotoTypeCountdownChip(
                                createdAtEpochMs = pending.createdAtEpochMs,
                                isSaving = isSaving,
                                onClick = { onChangePhotoType(pending) }
                            )
                        }
                    }

                    items(existingAttachments, key = { it.id }, contentType = { "existing_attachment" }) { att ->
                        Box(
                            modifier = Modifier
                                .size(100.dp, 108.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(IntraColors.SurfaceWhite)
                                .clickable { onClickExistingAttachment(att) }
                        ) {
                            if (att.isImage) {
                                AsyncImage(
                                    model = att.url,
                                    contentDescription = att.name,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize()
                                )
                            } else {
                                Column(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(8.dp),
                                    verticalArrangement = Arrangement.Center,
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.InsertDriveFile,
                                        contentDescription = null,
                                        tint = IntraColors.BrandPrimary
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = att.name,
                                        style = MaterialTheme.typography.labelSmall,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            Surface(
                                shape = RoundedCornerShape(topStart = 8.dp),
                                color = Color.Black.copy(alpha = 0.6f),
                                modifier = Modifier.align(Alignment.BottomEnd)
                            ) {
                                Text(
                                    text = "На сервере",
                                    color = Color.White,
                                    style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }
                }
            } else {
                Text(
                    text = if (docType.isRequired) {
                        "Пока нет фото. Необходимо приложить для сохранения заявки."
                    } else {
                        "Пока нет фото (прикладывается при необходимости)."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextTertiary
                )
            }

            extraContent()
        }
    }
}

@Composable
private fun AvrCounterCropDialog(
    photo: PendingPhoto,
    initialRoi: NormalizedRect?,
    isRecognizing: Boolean,
    onDismiss: () -> Unit,
    onRecognizeRegion: (NormalizedRect, Boolean) -> Unit
) {
    var imageAspectRatio by remember(photo.file.absolutePath) { mutableFloatStateOf(0.71f) }
    LaunchedEffect(photo.file.absolutePath) {
        imageAspectRatio = withContext(Dispatchers.IO) {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(photo.file.absolutePath, opts)
            if (opts.outWidth > 0 && opts.outHeight > 0) {
                (opts.outWidth.toFloat() / opts.outHeight.toFloat()).coerceIn(0.45f, 1.8f)
            } else {
                0.71f
            }
        }
    }

    var roi by remember(photo.id, initialRoi) {
        mutableStateOf(
            initialRoi ?: NormalizedRect(
                left = 0.35f,
                top = 0.45f,
                right = 0.90f,
                bottom = 0.65f
            )
        )
    }
    var saveAsTemplate by remember { mutableStateOf(false) }
    var dragAnchor by remember { mutableStateOf<Offset?>(null) }
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            shape = RoundedCornerShape(22.dp),
            color = IntraColors.SurfaceWhite,
            shadowElevation = 16.dp
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.CropFree,
                            contentDescription = null,
                            tint = IntraColors.BrandPrimary,
                            modifier = Modifier.size(22.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Область счётчика на АВР",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                    }
                    if (!isRecognizing) {
                        IconButton(
                            onClick = onDismiss,
                            modifier = Modifier
                                .size(48.dp)
                                .minimumInteractiveComponentSize()
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Закрыть",
                                tint = IntraColors.TextSecondary
                            )
                        }
                    }
                }

                Text(
                    text = "Проведите пальцем по фото АВР, чтобы выделить рамкой поле со счётчиком копий.",
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary
                )

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Box(
                        modifier = Modifier
                            .aspectRatio(imageAspectRatio)
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color.Black)
                            .onSizeChanged { canvasSize = it }
                            .pointerInput(photo.id, canvasSize) {
                                detectDragGestures(
                                    onDragStart = { start ->
                                        if (canvasSize.width > 0 && canvasSize.height > 0) {
                                            dragAnchor = Offset(
                                                (start.x / canvasSize.width).coerceIn(0f, 1f),
                                                (start.y / canvasSize.height).coerceIn(0f, 1f)
                                            )
                                        }
                                    },
                                    onDrag = { change, _ ->
                                        val anchor = dragAnchor ?: return@detectDragGestures
                                        if (canvasSize.width <= 0 || canvasSize.height <= 0) return@detectDragGestures
                                        change.consume()
                                        val curX = (change.position.x / canvasSize.width).coerceIn(0f, 1f)
                                        val curY = (change.position.y / canvasSize.height).coerceIn(0f, 1f)
                                        val l = minOf(anchor.x, curX)
                                        val r = maxOf(anchor.x, curX)
                                        val t = minOf(anchor.y, curY)
                                        val b = maxOf(anchor.y, curY)
                                        if (r - l >= 0.04f && b - t >= 0.03f) {
                                            roi = NormalizedRect(l, t, r, b)
                                        }
                                    },
                                    onDragEnd = { dragAnchor = null },
                                    onDragCancel = { dragAnchor = null }
                                )
                            }
                    ) {
                        AsyncImage(
                            model = photo.file,
                            contentDescription = "Фото АВР",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxSize()
                        )
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            val leftPx = roi.left * size.width
                            val topPx = roi.top * size.height
                            val rightPx = roi.right * size.width
                            val bottomPx = roi.bottom * size.height
                            val boxW = (rightPx - leftPx).coerceAtLeast(4f)
                            val boxH = (bottomPx - topPx).coerceAtLeast(4f)

                            // Dim outside ROI
                            val shade = Color.Black.copy(alpha = 0.45f)
                            drawRect(shade, Offset.Zero, Size(size.width, topPx))
                            drawRect(shade, Offset(0f, bottomPx), Size(size.width, size.height - bottomPx))
                            drawRect(shade, Offset(0f, topPx), Size(leftPx, boxH))
                            drawRect(shade, Offset(rightPx, topPx), Size(size.width - rightPx, boxH))

                            // Selection border
                            drawRect(
                                color = Color(0xFF22C55E),
                                topLeft = Offset(leftPx, topPx),
                                size = Size(boxW, boxH),
                                style = Stroke(width = 3.dp.toPx())
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = !isRecognizing) { saveAsTemplate = !saveAsTemplate },
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Checkbox(
                        checked = saveAsTemplate,
                        onCheckedChange = { if (!isRecognizing) saveAsTemplate = it }
                    )
                    Text(
                        text = "Запомнить шаблон АВР для следующих заявок",
                        style = MaterialTheme.typography.bodySmall,
                        color = IntraColors.TextPrimary
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(
                        onClick = onDismiss,
                        enabled = !isRecognizing
                    ) {
                        Text("Отмена", color = IntraColors.TextSecondary)
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Button(
                        onClick = { onRecognizeRegion(roi, saveAsTemplate) },
                        enabled = !isRecognizing,
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = IntraColors.BrandPrimary,
                            contentColor = Color.White
                        )
                    ) {
                        if (isRecognizing) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Распознавание...")
                        } else {
                            Text("Распознать цифры")
                        }
                    }
                }
            }
        }
    }
}

