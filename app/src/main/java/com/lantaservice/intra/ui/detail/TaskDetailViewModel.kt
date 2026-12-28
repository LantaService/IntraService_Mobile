package com.lantaservice.intra.ui.detail

import android.content.Context
import android.net.Uri
import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.lantaservice.intra.data.geo.GeoAddressSnapshot
import com.lantaservice.intra.data.model.IntraCustomFieldsLogic
import com.lantaservice.intra.data.model.PendingPhoto
import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.PhotoDocumentTypeLock
import com.lantaservice.intra.data.model.SaveReadiness
import com.lantaservice.intra.data.model.TaskAttachment
import com.lantaservice.intra.data.model.TaskSaveValidator
import com.lantaservice.intra.data.model.TaskTypeComboBoxOption
import com.lantaservice.intra.data.model.TicketDetail
import com.lantaservice.intra.data.model.TicketPartItemRow
import com.lantaservice.intra.data.model.TicketSaveResult
import com.lantaservice.intra.data.model.WarehouseSelectionState
import com.lantaservice.intra.data.repository.AuthState
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.data.repository.PartialAttachmentSaveException
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.ui.components.ViewerPhoto
import com.lantaservice.intra.util.AvrCounterRecognizer
import com.lantaservice.intra.util.DocumentOcrLayoutEngine
import com.lantaservice.intra.util.DocumentOcrSnapshot
import com.lantaservice.intra.util.EnhanceMode
import com.lantaservice.intra.util.EquipmentScanParser
import com.lantaservice.intra.util.EquipmentScanResult
import com.lantaservice.intra.util.ImageCompressor
import com.lantaservice.intra.util.NormalizedRect
import com.lantaservice.intra.util.OcrLayoutTemplate
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File
import java.util.concurrent.ConcurrentHashMap

@Immutable
data class TaskDetailUiState(
    val taskId: Int,
    val isLoading: Boolean = true,
    val detail: TicketDetail? = null,
    val loadError: String? = null,
    val markAsRepaired: Boolean = false,
    val commentText: String = "",
    val pendingPhotos: List<PendingPhoto> = emptyList(),
    val queuedOutbox: PendingOutboxEntry? = null,
    val geoSnapshot: GeoAddressSnapshot? = null,
    val isLoadingGeo: Boolean = false,
    val counterValue: String = "",
    val colorCounterValue: String = "",
    val showColorCounter: Boolean = false,
    val counterAutoDetected: Boolean = false,
    val counterFromServerField: Boolean = false,
    val counterSourceLabel: String = "",
    val colorCounterSourceLabel: String = "",
    val ocrAttemptedNoCounter: Boolean = false,
    val detectedCounterRoi: NormalizedRect? = null,
    val serverOcrPhoto: PendingPhoto? = null,
    val isRecognizingCounter: Boolean = false,
    val isRecognizingRoiCrop: Boolean = false,
    val showManualCounterPrompt: Boolean = false,
    val counterPromptReason: String? = null,
    val showManualColorCounterPrompt: Boolean = false,
    val colorCounterPromptReason: String? = null,
    val printerModelInput: String = "",
    val equipmentScan: EquipmentScanResult? = null,
    val noAccess: Boolean = false,
    val postponeDeadline: Boolean = false,
    val isProcessingPhoto: Boolean = false,
    val isTransitioningStatus: Boolean = false,
    val isSaving: Boolean = false,
    val savingStage: String = "",
    val actionMessage: String? = null,
    val isInfoExpanded: Boolean = true,
    val isStatusExpanded: Boolean = true,
    val isDocsExpanded: Boolean = true,
    val isHistoryExpanded: Boolean = false,
    val isGeoExpanded: Boolean = false,
    val partItems: List<TicketPartItemRow> = listOf(TicketPartItemRow()),
    val isPartsExpanded: Boolean = false,
    val partsEdited: Boolean = false,
    val isWarehouseExpanded: Boolean = true,
    val otherWarehouse: Boolean = false,
    val selectedWarehouseOption: TaskTypeComboBoxOption? = null,
    val warehouseSelectionState: WarehouseSelectionState = WarehouseSelectionState(),
    val warehouseAutoSelected: Boolean = false,
    val warehouseManualOverride: Boolean = false,
    val viewerPhoto: ViewerPhoto? = null
) {
    val isCartridgeCategory: Boolean
        get() = detail?.isCartridgeCategory == true

    val skipTestListAndCounter: Boolean
        get() = noAccess || postponeDeadline

    val hasPartsOrWarehouseChanges: Boolean
        get() = partsEdited || warehouseManualOverride || selectedWarehouseOption != null || partItems.any { !it.isBlankRow }

    val hasIncompletePartRows: Boolean
        get() = partItems.any { it.isIncompleteRow }

    val hasChangesToSave: Boolean
        get() = markAsRepaired ||
            pendingPhotos.isNotEmpty() ||
            commentText.isNotBlank() ||
            counterValue.isNotBlank() ||
            colorCounterValue.isNotBlank() ||
            equipmentScan != null ||
            noAccess ||
            postponeDeadline ||
            partsEdited ||
            warehouseManualOverride ||
            selectedWarehouseOption != null

    val saveReadiness: SaveReadiness
        get() = TaskSaveValidator.evaluate(
            pendingPhotos = pendingPhotos,
            existingAttachments = detail?.attachments.orEmpty(),
            counterValue = counterValue,
            hasChanges = hasChangesToSave,
            skipTestListAndCounter = skipTestListAndCounter,
            requireRepaired = false,
            isRepairedSelected = true,
            hasIncompletePartRows = hasIncompletePartRows
        )

    val completePartRowsCount: Int
        get() = partItems.count { it.isCompleteRow }

    val canSave: Boolean
        get() = saveReadiness.isReadyToSave &&
            !isSaving &&
            !isProcessingPhoto &&
            !isRecognizingCounter &&
            !isRecognizingRoiCrop
}

class TaskDetailViewModel(
    private val taskId: Int,
    private val repository: IntraRepository
) : ViewModel() {

    private val initialDetail = repository.getCachedDetailPreview(taskId)
    private val initialOutbox = repository.getOutboxEntry(taskId)
    private val initialQueuedPhotos = initialOutbox?.let(::outboxEntryToPendingPhotos).orEmpty()

    private var photoCounter = initialQueuedPhotos.size
    private var counterEditedByUser = !initialOutbox?.counterValue.isNullOrBlank()
    private var colorCounterEditedByUser = !initialOutbox?.colorCounterValue.isNullOrBlank()
    private var serialEditedByUser = initialOutbox?.equipmentScan != null
    private var scannedServerAttachmentsKey: String? = null
    private var isServerOcrRunning = false
    private val ocrSnapshotsByKey = LinkedHashMap<String, DocumentOcrSnapshot>()
    @Volatile
    private var ocrTemplates: List<OcrLayoutTemplate> = emptyList()
    private var lastTemplatesModelKey: String = ""
    private var lastManualCropInfo: Pair<PhotoDocumentType, NormalizedRect>? = null

    private val _uiState = MutableStateFlow(
        run {
            val base = TaskDetailUiState(
                taskId = taskId,
                isLoading = initialDetail == null,
                detail = initialDetail,
                markAsRepaired = initialOutbox?.newStatusId != null,
                commentText = initialOutbox?.comment.orEmpty(),
                pendingPhotos = initialQueuedPhotos,
                queuedOutbox = initialOutbox,
                geoSnapshot = initialOutbox?.geoSnapshot ?: repository.getCachedGeoSnapshot(),
                counterValue = initialOutbox?.counterValue.orEmpty(),
                colorCounterValue = initialOutbox?.colorCounterValue.orEmpty(),
                showColorCounter = !initialOutbox?.colorCounterValue.isNullOrBlank(),
                counterAutoDetected = false,
                printerModelInput = initialOutbox?.equipmentScan?.modelName.orEmpty()
                    .ifBlank { initialDetail?.customFieldsMeta?.deviceModel.orEmpty() },
                equipmentScan = initialOutbox?.equipmentScan,
                noAccess = initialOutbox?.noAccess ?: false
            )
            if (initialDetail != null) applyCustomFieldsToState(base, initialDetail) else base
        }
    )
    val uiState: StateFlow<TaskDetailUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            _uiState.collect { st ->
                repository.setHasActiveDetailDraft(st.hasChangesToSave || st.pendingPhotos.isNotEmpty())
            }
        }
        viewModelScope.launch {
            repository.outboxEntries.collect { entries ->
                val currentOutbox = entries.firstOrNull { it.taskId == taskId }
                val prevOutbox = _uiState.value.queuedOutbox
                if (prevOutbox != null && currentOutbox == null) {
                    // Background outbox sync succeeded while detail screen was open
                    _uiState.update { state ->
                        state.copy(
                            queuedOutbox = null,
                            markAsRepaired = false,
                            commentText = "",
                            counterValue = "",
                            colorCounterValue = "",
                            showColorCounter = false,
                            counterAutoDetected = false,
                            detectedCounterRoi = null,
                            equipmentScan = null,
                            pendingPhotos = emptyList(),
                            actionMessage = null
                        )
                    }
                    loadDetail()
                } else if (currentOutbox != prevOutbox) {
                    _uiState.update { it.copy(queuedOutbox = currentOutbox) }
                }
            }
        }
        loadDetail()
        refreshGeolocation(autoRetry = true)
    }

    fun nextPhotoIndex(): Int = ++photoCounter

    fun refreshGeolocation(
        exifHint: Pair<Double, Double>? = null,
        autoRetry: Boolean = false
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingGeo = true) }
            val onPrelim: suspend (GeoAddressSnapshot) -> Unit = { prelim ->
                _uiState.update { state ->
                    state.copy(geoSnapshot = prelim)
                }
            }
            var captured = repository.captureCurrentGeoProgressive(
                exifHint = exifHint,
                onPreliminary = onPrelim
            )
            if (captured == null && autoRetry) {
                val backoffMs = listOf(1200L)
                for (waitMs in backoffMs) {
                    delay(waitMs)
                    captured = repository.captureCurrentGeoProgressive(
                        exifHint = exifHint,
                        onPreliminary = onPrelim
                    )
                    if (captured != null) break
                }
            }
            _uiState.update { state ->
                state.copy(
                    geoSnapshot = captured ?: state.geoSnapshot,
                    isLoadingGeo = false
                )
            }
        }
    }

    fun loadDetail(forceRefresh: Boolean = false) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.detail == null, loadError = null) }
            val fastRes = repository.loadTicketDetailFast(taskId, forceRefresh = forceRefresh)
            fastRes.onSuccess { detail ->
                _uiState.update { cur ->
                    applyCustomFieldsToState(
                        state = cur.copy(
                            isLoading = false,
                            detail = detail,
                            loadError = null
                        ),
                        detail = detail
                    )
                }
                prefetchOcrTemplatesForModel(detail.customFieldsMeta.deviceModel)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        loadError = err.message ?: "Не удалось загрузить заявку"
                    )
                }
            }
        }
    }

    /**
     * Silent 1-minute refresh while preserving engineer's unsaved photos and comment.
     */
    fun silentAutoRefresh() {
        val state = _uiState.value
        if (state.isLoading || state.isSaving || state.isProcessingPhoto || state.detail == null) return
        viewModelScope.launch {
            repository.loadTicketDetailFast(taskId).onSuccess { fresh ->
                _uiState.update { cur ->
                    cur.copy(detail = fresh)
                }
            }
        }
    }

    fun toggleMarkAsRepaired() {
        val detail = _uiState.value.detail ?: return
        if (!detail.canSetRepaired) return
        _uiState.update {
            it.copy(
                markAsRepaired = !it.markAsRepaired,
                actionMessage = null
            )
        }
    }

    fun onCommentChange(value: String) {
        _uiState.update { it.copy(commentText = value, actionMessage = null) }
    }

    fun setNoAccess(enabled: Boolean) {
        _uiState.update { it.copy(noAccess = enabled, actionMessage = null) }
    }

    fun toggleInfoExpanded() {
        _uiState.update { it.copy(isInfoExpanded = !it.isInfoExpanded) }
    }

    fun toggleStatusExpanded() {
        _uiState.update { it.copy(isStatusExpanded = !it.isStatusExpanded) }
    }

    fun toggleDocsExpanded() {
        _uiState.update { it.copy(isDocsExpanded = !it.isDocsExpanded) }
    }

    fun togglePartsExpanded() {
        _uiState.update { it.copy(isPartsExpanded = !it.isPartsExpanded) }
    }

    fun toggleWarehouseExpanded() {
        _uiState.update { it.copy(isWarehouseExpanded = !it.isWarehouseExpanded) }
    }

    fun addPartRow() {
        _uiState.update { state ->
            state.copy(
                partItems = state.partItems + TicketPartItemRow(),
                isPartsExpanded = true,
                partsEdited = true,
                actionMessage = null
            )
        }
    }

    fun removePartRow(rowId: String) {
        _uiState.update { state ->
            val next = if (state.partItems.size <= 1) {
                listOf(TicketPartItemRow())
            } else {
                state.partItems.filterNot { it.id == rowId }.ifEmpty { listOf(TicketPartItemRow()) }
            }
            state.copy(partItems = next, partsEdited = true, actionMessage = null)
        }
    }

    fun updatePartRow(
        rowId: String,
        partNumber: String? = null,
        ut: String? = null,
        quantity: String? = null
    ) {
        _uiState.update { state ->
            val next = state.partItems.map { row ->
                if (row.id != rowId) row
                else row.copy(
                    partNumber = partNumber ?: row.partNumber,
                    ut = ut ?: row.ut,
                    quantity = quantity?.filter { it.isDigit() }?.take(6) ?: row.quantity
                )
            }
            state.copy(partItems = next, partsEdited = true, actionMessage = null)
        }
    }

    fun setOtherWarehouse(enabled: Boolean) {
        _uiState.update { state ->
            val meta = state.detail?.customFieldsMeta ?: return@update state.copy(otherWarehouse = enabled)
            val rawSaved = meta.warehouseField?.let { meta.initialFieldValues[it.id] }
            val resolved = IntraCustomFieldsLogic.resolveWarehouseSelection(
                warehouseField = meta.warehouseField,
                currentRawValue = rawSaved,
                engineerDisplayName = repository.currentUserDisplayName(),
                otherWarehouse = enabled,
                previousSelection = state.selectedWarehouseOption,
                manualOverride = state.warehouseManualOverride
            )
            state.copy(
                otherWarehouse = enabled,
                warehouseSelectionState = resolved,
                selectedWarehouseOption = resolved.selectedOption,
                warehouseAutoSelected = resolved.autoSelected,
                actionMessage = null
            )
        }
    }

    fun selectWarehouseOption(option: TaskTypeComboBoxOption) {
        _uiState.update { state ->
            val meta = state.detail?.customFieldsMeta
            val rawSaved = meta?.warehouseField?.let { meta.initialFieldValues[it.id] }
            val resolved = IntraCustomFieldsLogic.resolveWarehouseSelection(
                warehouseField = meta?.warehouseField,
                currentRawValue = rawSaved,
                engineerDisplayName = repository.currentUserDisplayName(),
                otherWarehouse = state.otherWarehouse,
                previousSelection = option,
                manualOverride = true
            )
            state.copy(
                selectedWarehouseOption = option,
                warehouseSelectionState = resolved,
                warehouseAutoSelected = false,
                warehouseManualOverride = true,
                actionMessage = null
            )
        }
    }

    private fun applyCustomFieldsToState(
        state: TaskDetailUiState,
        detail: TicketDetail
    ): TaskDetailUiState {
        val meta = detail.customFieldsMeta
        val parsedRows = if (state.partsEdited) {
            state.partItems
        } else {
            IntraCustomFieldsLogic.parsePartRowsFromFields(meta)
        }
        val expandParts = state.isPartsExpanded || parsedRows.any { !it.isBlankRow } || parsedRows.any { it.isIncompleteRow }
        val rawSaved = meta.warehouseField?.let { meta.initialFieldValues[it.id] }
        val wState = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField = meta.warehouseField,
            currentRawValue = rawSaved,
            engineerDisplayName = repository.currentUserDisplayName(),
            otherWarehouse = state.otherWarehouse,
            previousSelection = state.selectedWarehouseOption,
            manualOverride = state.warehouseManualOverride
        )
        val hydratedCounter = if (!counterEditedByUser && state.counterValue.isBlank() && meta.initialBwCounter.isNotBlank()) {
            meta.initialBwCounter
        } else {
            state.counterValue
        }
        val hydratedCounterFromServer = if (!counterEditedByUser && state.counterValue.isBlank() && meta.initialBwCounter.isNotBlank()) {
            true
        } else {
            state.counterFromServerField
        }
        val hydratedColorCounter = if (!colorCounterEditedByUser && state.colorCounterValue.isBlank() && meta.initialColorCounter.isNotBlank()) {
            meta.initialColorCounter
        } else {
            state.colorCounterValue
        }
        val hydratedShowColor = state.showColorCounter || hydratedColorCounter.isNotBlank()
        val hydratedModel = state.printerModelInput.ifBlank {
            state.equipmentScan?.modelName.orEmpty().ifBlank { meta.deviceModel }
        }
        return state.copy(
            partItems = parsedRows,
            isPartsExpanded = expandParts,
            otherWarehouse = state.otherWarehouse || wState.shouldEnableOtherWarehouse,
            warehouseSelectionState = wState,
            selectedWarehouseOption = wState.selectedOption,
            warehouseAutoSelected = wState.autoSelected,
            counterValue = hydratedCounter,
            counterFromServerField = hydratedCounterFromServer,
            colorCounterValue = hydratedColorCounter,
            showColorCounter = hydratedShowColor,
            printerModelInput = hydratedModel
        )
    }

    private fun prefetchOcrTemplatesForModel(rawModel: String) {
        val model = rawModel.trim()
        val cacheKey = model.lowercase().ifBlank { "_generic_" }
        ocrTemplatesCache[cacheKey]?.let {
            ocrTemplates = it
            lastTemplatesModelKey = cacheKey
            return
        }
        if (lastTemplatesModelKey == cacheKey && ocrTemplates.isNotEmpty()) return
        lastTemplatesModelKey = cacheKey
        val portalUrl = repository.getPortalBaseUrl()
        if (portalUrl.isBlank()) return
        viewModelScope.launch {
            val loaded = repository.portalClient.fetchOcrTemplates(
                baseUrl = portalUrl,
                telemetryKey = repository.getTelemetryKey(),
                printerModel = model
            )
            if (loaded.isNotEmpty()) {
                ocrTemplatesCache[cacheKey] = loaded
                ocrTemplates = loaded
            }
        }
    }

    private suspend fun ensureOcrTemplatesLoaded(): List<OcrLayoutTemplate> {
        if (ocrTemplates.isNotEmpty()) return ocrTemplates
        val model = _uiState.value.printerModelInput
            .ifBlank { _uiState.value.detail?.customFieldsMeta?.deviceModel.orEmpty() }
            .trim()
        val cacheKey = model.lowercase().ifBlank { "_generic_" }
        ocrTemplatesCache[cacheKey]?.let {
            ocrTemplates = it
            return it
        }
        val portalUrl = repository.getPortalBaseUrl()
        if (portalUrl.isBlank()) return emptyList()
        val loaded = repository.portalClient.fetchOcrTemplates(
            baseUrl = portalUrl,
            telemetryKey = repository.getTelemetryKey(),
            printerModel = model
        )
        if (loaded.isNotEmpty()) {
            ocrTemplatesCache[cacheKey] = loaded
            ocrTemplates = loaded
        }
        return loaded
    }

    private fun reconcileDocumentOcrFields() {
        val resolved = DocumentOcrLayoutEngine.resolvePriorityFields(ocrSnapshotsByKey.values.toList())
        val anyDocScanned = ocrSnapshotsByKey.isNotEmpty()
        _uiState.update { st ->
            val bwPair = resolved.bwCounter
            val nextCounterValue: String
            val nextCounterAuto: Boolean
            val nextCounterFromServer: Boolean
            val nextCounterSource: String
            val nextCounterRoi: NormalizedRect?
            if (counterEditedByUser) {
                nextCounterValue = st.counterValue
                nextCounterAuto = st.counterAutoDetected
                nextCounterFromServer = st.counterFromServerField
                nextCounterSource = st.counterSourceLabel
                nextCounterRoi = st.detectedCounterRoi
            } else if (bwPair != null) {
                nextCounterValue = bwPair.second.value
                nextCounterAuto = true
                nextCounterFromServer = false
                nextCounterSource = DocumentOcrLayoutEngine.sourceDisplayLabel(bwPair.first)
                nextCounterRoi = bwPair.second.bbox ?: st.detectedCounterRoi
            } else {
                val initBw = st.detail?.customFieldsMeta?.initialBwCounter.orEmpty()
                    .let(TaskSaveValidator::normalizeCounterDigits)
                    .takeIf(TaskSaveValidator::isValidCounter)
                if (initBw != null) {
                    nextCounterValue = initBw
                    nextCounterAuto = false
                    nextCounterFromServer = true
                    nextCounterSource = "Загружен из заявки"
                    nextCounterRoi = st.detectedCounterRoi
                } else {
                    nextCounterValue = ""
                    nextCounterAuto = false
                    nextCounterFromServer = false
                    nextCounterSource = ""
                    nextCounterRoi = null
                }
            }

            val colorPair = resolved.colorCounter
            val nextColorValue: String
            val nextShowColor: Boolean
            val nextColorSource: String
            if (colorCounterEditedByUser) {
                nextColorValue = st.colorCounterValue
                nextShowColor = st.showColorCounter
                nextColorSource = st.colorCounterSourceLabel
            } else if (colorPair != null) {
                nextColorValue = colorPair.second.value
                nextShowColor = true
                nextColorSource = DocumentOcrLayoutEngine.sourceDisplayLabel(colorPair.first)
            } else {
                val initColor = st.detail?.customFieldsMeta?.initialColorCounter.orEmpty()
                    .let(TaskSaveValidator::normalizeCounterDigits)
                    .takeIf(TaskSaveValidator::isValidCounter)
                nextColorValue = initColor.orEmpty()
                nextShowColor = st.showColorCounter || !initColor.isNullOrBlank()
                nextColorSource = if (!initColor.isNullOrBlank()) "Загружен из заявки" else ""
            }

            val serialPair = resolved.serialNumber
            val nextSerial = if (serialEditedByUser) {
                st.equipmentScan
            } else if (serialPair != null) {
                EquipmentScanParser.buildManualResult(
                    modelName = "",
                    serialNumber = serialPair.second.value,
                    inventoryNumber = "",
                    ticketText = st.detail?.serialSearchText().orEmpty(),
                    rawSource = "${DocumentOcrLayoutEngine.shortSourceName(serialPair.first)} (OCR)"
                ) ?: st.equipmentScan
            } else {
                null
            }

            st.copy(
                counterValue = nextCounterValue,
                counterAutoDetected = nextCounterAuto,
                counterFromServerField = nextCounterFromServer,
                counterSourceLabel = nextCounterSource,
                ocrAttemptedNoCounter = anyDocScanned && nextCounterValue.isBlank(),
                detectedCounterRoi = nextCounterRoi,
                colorCounterValue = nextColorValue,
                showColorCounter = nextShowColor,
                colorCounterSourceLabel = nextColorSource,
                equipmentScan = nextSerial
            )
        }
    }

    private fun shouldScanDocumentForPriority(docType: PhotoDocumentType): Boolean {
        if (docType == PhotoDocumentType.TEST_LIST) return true
        val resolved = DocumentOcrLayoutEngine.resolvePriorityFields(ocrSnapshotsByKey.values.toList())
        val myPrio = DocumentOcrLayoutEngine.priorityOf(docType)
        val bwNeed = !counterEditedByUser && (resolved.bwCounter == null || DocumentOcrLayoutEngine.priorityOf(resolved.bwCounter.first) > myPrio)
        val colorNeed = !colorCounterEditedByUser && (resolved.colorCounter == null || DocumentOcrLayoutEngine.priorityOf(resolved.colorCounter.first) > myPrio)
        val serialNeed = !serialEditedByUser && (resolved.serialNumber == null || DocumentOcrLayoutEngine.priorityOf(resolved.serialNumber.first) > myPrio)
        return bwNeed || colorNeed || serialNeed || docType == PhotoDocumentType.AVR
    }

    /**
     * Automatically downloads and runs OCR on existing server document images
     * in strict priority: TEST_LIST -> CONFIG_LIST -> AVR.
     */
    fun runServerAttachmentsOcrIfNeeded(context: Context) {
        val state = _uiState.value
        val detail = state.detail ?: return
        val needCounter = state.counterValue.isBlank() && !counterEditedByUser
        val needSerial = state.equipmentScan?.serialNumber.isNullOrBlank() && !serialEditedByUser
        if (!needCounter && !needSerial) return

        val orderedDocs = buildList {
            listOf(
                PhotoDocumentType.TEST_LIST,
                PhotoDocumentType.CONFIG_LIST,
                PhotoDocumentType.AVR
            ).forEach { docType ->
                detail.attachments.filter { att ->
                    att.isImage && PhotoDocumentTypeLock.detectTypeFromFileName(att.name) == docType
                }.forEach { att -> add(docType to att) }
            }
        }
        if (orderedDocs.isEmpty()) return

        val sig = "${detail.id}|${orderedDocs.joinToString(",") { it.second.id }}"
        if (scannedServerAttachmentsKey == sig || isServerOcrRunning) return
        scannedServerAttachmentsKey = sig

        serverOcrSnapshotsCache[sig]?.let { cachedSnaps ->
            cachedSnaps.forEach { ocrSnapshotsByKey[it.key] = it }
            val cachedCrop = serverCropPhotoCache[sig]
            reconcileDocumentOcrFields()
            if (cachedCrop != null && cachedCrop.file.exists()) {
                _uiState.update { st -> st.copy(serverOcrPhoto = st.serverOcrPhoto ?: cachedCrop) }
            }
            return
        }

        isServerOcrRunning = true

        viewModelScope.launch {
            _uiState.update { it.copy(isRecognizingCounter = true) }
            try {
                val templates = ensureOcrTemplatesLoaded()
                var firstCropCandidate: PendingPhoto? = null
                val collectedSnaps = mutableListOf<DocumentOcrSnapshot>()
                for ((docType, att) in orderedDocs) {
                    if (!shouldScanDocumentForPriority(docType) && firstCropCandidate != null) continue

                    val file = repository.downloadAttachmentToCacheFile(att).getOrNull() ?: continue
                    if (firstCropCandidate == null || docType == PhotoDocumentType.AVR) {
                        firstCropCandidate = PendingPhoto(
                            id = "server_${att.id}",
                            file = file,
                            nameWithoutExt = att.name.substringBeforeLast('.'),
                            sizeBytes = file.length(),
                            documentType = docType
                        )
                    }

                    val docResult = runCatching {
                        AvrCounterRecognizer.recognizeDocumentFieldsFromFile(context, file)
                    }.getOrNull() ?: continue

                    val snap = DocumentOcrLayoutEngine.extractEnhancedFields(
                        normalizedBoxes = docResult.normalizedBoxes,
                        clusteredLines = docResult.clusteredLines,
                        baseCounter = docResult.counter,
                        baseCounterBox = docResult.counterBoxNormalized,
                        baseSerial = docResult.serialNumber,
                        docType = docType,
                        templates = templates
                    ).copy(key = "srv_${att.id}")

                    ocrSnapshotsByKey[snap.key] = snap
                    collectedSnaps += snap
                    reconcileDocumentOcrFields()
                    _uiState.update { st -> st.copy(serverOcrPhoto = firstCropCandidate ?: st.serverOcrPhoto) }
                }
                if (firstCropCandidate != null) {
                    serverCropPhotoCache[sig] = firstCropCandidate
                    _uiState.update { st -> st.copy(serverOcrPhoto = st.serverOcrPhoto ?: firstCropCandidate) }
                }
                if (collectedSnaps.isNotEmpty()) {
                    serverOcrSnapshotsCache[sig] = collectedSnaps
                }
            } finally {
                isServerOcrRunning = false
                _uiState.update { it.copy(isRecognizingCounter = false) }
            }
        }
    }

    fun transitionToIntermediateStatus(status: com.lantaservice.intra.data.model.TaskStatusSimpleViewDto) {
        val state = _uiState.value
        if (state.isTransitioningStatus || state.isSaving) return
        viewModelScope.launch {
            _uiState.update { it.copy(isTransitioningStatus = true, actionMessage = null) }
            val result = repository.transitionTicketStatus(taskId = taskId, targetStatusId = status.id)
            result.onSuccess {
                _uiState.update { it.copy(isTransitioningStatus = false) }
                loadDetail()
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isTransitioningStatus = false,
                        actionMessage = err.message ?: "Не удалось перевести заявку в статус «${status.name}»"
                    )
                }
            }
        }
    }

    fun openPhotoViewer(photo: ViewerPhoto) {
        _uiState.update { it.copy(viewerPhoto = photo) }
    }

    fun closePhotoViewer() {
        _uiState.update { it.copy(viewerPhoto = null) }
    }

    fun openManualCounterDialog() {
        _uiState.update {
            it.copy(
                showManualCounterPrompt = true,
                counterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun dismissManualCounterDialog() {
        _uiState.update {
            it.copy(
                showManualCounterPrompt = false,
                counterPromptReason = null
            )
        }
    }

    fun submitManualCounter(rawInput: String) {
        val normalized = TaskSaveValidator.normalizeCounterDigits(rawInput)
        if (!TaskSaveValidator.isValidCounter(normalized)) {
            _uiState.update {
                it.copy(
                    counterPromptReason = "Введите корректное целое число счётчика копий (от 1 до 9 цифр)"
                )
            }
            return
        }
        counterEditedByUser = true
        _uiState.update {
            it.copy(
                counterValue = normalized,
                counterAutoDetected = false,
                counterFromServerField = false,
                counterSourceLabel = "Указано инженером вручную",
                ocrAttemptedNoCounter = false,
                showManualCounterPrompt = false,
                counterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun enableColorCounterAndOpenDialog() {
        _uiState.update {
            it.copy(
                showColorCounter = true,
                showManualColorCounterPrompt = true,
                colorCounterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun openManualColorCounterDialog() {
        _uiState.update {
            it.copy(
                showColorCounter = true,
                showManualColorCounterPrompt = true,
                colorCounterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun dismissManualColorCounterDialog() {
        _uiState.update { state ->
            state.copy(
                showManualColorCounterPrompt = false,
                colorCounterPromptReason = null,
                showColorCounter = state.colorCounterValue.isNotBlank()
            )
        }
    }

    fun removeColorCounter() {
        colorCounterEditedByUser = true
        _uiState.update {
            it.copy(
                colorCounterValue = "",
                showColorCounter = false,
                showManualColorCounterPrompt = false,
                colorCounterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun submitManualColorCounter(rawInput: String) {
        val normalized = TaskSaveValidator.normalizeCounterDigits(rawInput)
        if (!TaskSaveValidator.isValidCounter(normalized)) {
            _uiState.update {
                it.copy(
                    colorCounterPromptReason = "Введите корректное целое число цветного счётчика (от 1 до 9 цифр)"
                )
            }
            return
        }
        colorCounterEditedByUser = true
        _uiState.update {
            it.copy(
                colorCounterValue = normalized,
                colorCounterSourceLabel = "Указано инженером вручную",
                showColorCounter = true,
                showManualColorCounterPrompt = false,
                colorCounterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun updatePrinterModel(model: String) {
        val clean = model.take(160)
        val cur = _uiState.value
        val curScan = cur.equipmentScan
        val nextScan = if (clean.isBlank() && curScan == null) {
            null
        } else {
            EquipmentScanParser.buildManualResult(
                modelName = clean,
                serialNumber = curScan?.serialNumber.orEmpty(),
                inventoryNumber = curScan?.inventoryNumber.orEmpty(),
                ticketText = cur.detail?.serialSearchText().orEmpty(),
                rawSource = curScan?.rawSource?.ifBlank { "Справочник моделей" } ?: "Справочник моделей"
            )
        }
        _uiState.update {
            it.copy(
                printerModelInput = clean,
                equipmentScan = nextScan,
                actionMessage = null
            )
        }
        if (clean.trim().length >= 3) {
            prefetchOcrTemplatesForModel(clean.trim())
        }
    }

    fun onEquipmentScanned(result: EquipmentScanResult) {
        val detail = _uiState.value.detail
        val ticketText = detail?.serialSearchText().orEmpty()
        val resolvedModel = result.modelName.ifBlank { _uiState.value.printerModelInput }
        val serialOnly = EquipmentScanParser.buildManualResult(
            modelName = resolvedModel,
            serialNumber = result.serialNumber,
            inventoryNumber = "",
            ticketText = ticketText,
            rawSource = result.rawSource.ifBlank { "Штрихкод / шильдик" }
        )
        serialEditedByUser = true
        _uiState.update {
            it.copy(
                printerModelInput = resolvedModel,
                equipmentScan = serialOnly,
                actionMessage = null
            )
        }
    }

    fun updateSerialNumberManual(serialNumber: String) {
        updateEquipmentManual(
            modelName = _uiState.value.printerModelInput,
            serialNumber = serialNumber,
            inventoryNumber = "",
            rawSource = "Ручной ввод"
        )
    }

    fun updateEquipmentManual(
        modelName: String,
        serialNumber: String,
        inventoryNumber: String,
        rawSource: String = "Ручной ввод"
    ) {
        val detail = _uiState.value.detail
        val ticketText = detail?.serialSearchText().orEmpty()
        val built = EquipmentScanParser.buildManualResult(
            modelName = modelName,
            serialNumber = serialNumber,
            inventoryNumber = inventoryNumber,
            ticketText = ticketText,
            rawSource = rawSource
        )
        serialEditedByUser = true
        _uiState.update {
            it.copy(
                equipmentScan = built,
                actionMessage = null
            )
        }
    }

    fun clearEquipmentScan() {
        serialEditedByUser = true
        _uiState.update { it.copy(equipmentScan = null) }
    }

    fun recognizeCounterFromCrop(
        context: Context,
        photoFile: File,
        roi: NormalizedRect,
        saveTemplate: Boolean,
        onDone: (Boolean) -> Unit
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isRecognizingRoiCrop = true, actionMessage = null) }
            if (saveTemplate) {
                AvrCounterRecognizer.saveAvrTemplateRoi(context, roi)
            }
            val rawDigits = runCatching {
                AvrCounterRecognizer.recognizeDigitsInCropRegion(context, photoFile, roi)
            }.getOrNull()

            val normalized = rawDigits
                ?.let { TaskSaveValidator.normalizeCounterDigits(it) }
                ?.takeIf { TaskSaveValidator.isValidCounter(it) }

            if (normalized != null) {
                val cropDocType = _uiState.value.pendingPhotos.firstOrNull { it.file == photoFile }?.documentType
                    ?: _uiState.value.serverOcrPhoto?.documentType
                    ?: PhotoDocumentType.AVR
                lastManualCropInfo = cropDocType to roi
                counterEditedByUser = true
                _uiState.update {
                    it.copy(
                        isRecognizingRoiCrop = false,
                        counterValue = normalized,
                        counterAutoDetected = true,
                        counterSourceLabel = "Распознан по выделенной области",
                        ocrAttemptedNoCounter = false,
                        detectedCounterRoi = roi,
                        showManualCounterPrompt = false,
                        counterPromptReason = null
                    )
                }
                onDone(true)
            } else {
                _uiState.update {
                    it.copy(
                        isRecognizingRoiCrop = false,
                        showManualCounterPrompt = true,
                        counterPromptReason = "В выделенной области не удалось прочитать цифры - введите вручную"
                    )
                }
                onDone(false)
            }
        }
    }

    fun addPreparedPhoto(context: Context, photo: PendingPhoto) {
        val stampedPhoto = photo.copy(createdAtEpochMs = System.currentTimeMillis())
        _uiState.update { state ->
            state.copy(
                pendingPhotos = state.pendingPhotos + stampedPhoto,
                actionMessage = null
            )
        }
        if (_uiState.value.geoSnapshot == null) {
            refreshGeolocation()
        }
        if (shouldScanDocumentForPriority(stampedPhoto.documentType)) {
            recognizeDocumentFields(
                context = context,
                photoKey = stampedPhoto.id,
                imageFile = stampedPhoto.file,
                docType = stampedPhoto.documentType,
                promptManualCounterIfMissing = stampedPhoto.documentType == PhotoDocumentType.AVR
            )
        }
    }

    fun addCapturedPhoto(
        context: Context,
        sourceUri: Uri,
        documentType: PhotoDocumentType,
        tempFileToDelete: Boolean = false
    ) {
        addPhotoUris(
            context = context,
            uris = listOf(sourceUri),
            documentType = documentType,
            deleteSourceFiles = tempFileToDelete
        )
    }

    fun addPhotoUris(
        context: Context,
        uris: List<Uri>,
        documentType: PhotoDocumentType,
        deleteSourceFiles: Boolean = false
    ) {
        if (uris.isEmpty()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingPhoto = true, actionMessage = null) }
            val added = mutableListOf<PendingPhoto>()
            var lastError: String? = null
            var exifHint: Pair<Double, Double>? = null

            for (uri in uris) {
                if (exifHint == null) {
                    exifHint = ImageCompressor.readExifLatLong(context, uri)
                }
                val idx = ++photoCounter
                runCatching {
                    ImageCompressor.compressPhoto(
                        context = context,
                        sourceUri = uri,
                        taskId = taskId,
                        index = idx,
                        enhanceMode = EnhanceMode.TEXT_CLARITY,
                        documentType = documentType
                    )
                }.onSuccess { compressed ->
                    added += compressed
                }.onFailure { err ->
                    lastError = err.message ?: "Не удалось обработать фото"
                }

                if (deleteSourceFiles) {
                    runCatching { context.contentResolver.delete(uri, null, null) }
                }
            }

            _uiState.update { state ->
                state.copy(
                    isProcessingPhoto = false,
                    pendingPhotos = state.pendingPhotos + added,
                    actionMessage = lastError
                )
            }

            val currentGeo = _uiState.value.geoSnapshot
            if (currentGeo == null || (exifHint != null && currentGeo.jammerSuspected)) {
                refreshGeolocation(exifHint = exifHint)
            }

            if (added.isNotEmpty() && shouldScanDocumentForPriority(documentType)) {
                val target = added.last()
                recognizeDocumentFields(
                    context = context,
                    photoKey = target.id,
                    imageFile = target.file,
                    docType = documentType,
                    promptManualCounterIfMissing = documentType == PhotoDocumentType.AVR
                )
            }
        }
    }

    fun changePhotoDocumentType(
        context: Context,
        photoId: String,
        newType: PhotoDocumentType
    ) {
        val current = _uiState.value.pendingPhotos
        val target = current.firstOrNull { it.id == photoId } ?: return
        if (!PhotoDocumentTypeLock.canChangeType(target.createdAtEpochMs, System.currentTimeMillis())) {
            _uiState.update {
                it.copy(actionMessage = "Формат фото уже зафиксирован (прошло более 5 минут после создания)")
            }
            return
        }
        if (target.documentType == newType) return

        val updatedPhoto = target.copy(
            documentType = newType,
            nameWithoutExt = PhotoDocumentTypeLock.renamePrefix(target.nameWithoutExt, newType)
        )
        _uiState.update { state ->
            state.copy(
                pendingPhotos = state.pendingPhotos.map { if (it.id == photoId) updatedPhoto else it },
                actionMessage = null
            )
        }
        ocrSnapshotsByKey[photoId]?.let { existingSnap ->
            ocrSnapshotsByKey[photoId] = existingSnap.copy(docType = newType)
            reconcileDocumentOcrFields()
        }
        if (shouldScanDocumentForPriority(newType)) {
            recognizeDocumentFields(
                context = context,
                photoKey = photoId,
                imageFile = updatedPhoto.file,
                docType = newType,
                promptManualCounterIfMissing = newType == PhotoDocumentType.AVR
            )
        }
    }

    private fun recognizeDocumentFields(
        context: Context,
        photoKey: String,
        imageFile: File,
        docType: PhotoDocumentType,
        promptManualCounterIfMissing: Boolean
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isRecognizingCounter = true) }
            val templates = ensureOcrTemplatesLoaded()
            val docResult = runCatching {
                AvrCounterRecognizer.recognizeDocumentFieldsFromFile(context, imageFile)
            }.getOrNull()

            if (docResult != null) {
                val snap = DocumentOcrLayoutEngine.extractEnhancedFields(
                    normalizedBoxes = docResult.normalizedBoxes,
                    clusteredLines = docResult.clusteredLines,
                    baseCounter = docResult.counter,
                    baseCounterBox = docResult.counterBoxNormalized,
                    baseSerial = docResult.serialNumber,
                    docType = docType,
                    templates = templates
                ).copy(key = photoKey)
                ocrSnapshotsByKey[photoKey] = snap
                reconcileDocumentOcrFields()
            }

            _uiState.update { state ->
                val shouldPrompt = promptManualCounterIfMissing &&
                    state.counterValue.isBlank() &&
                    !state.skipTestListAndCounter
                state.copy(
                    isRecognizingCounter = false,
                    showManualCounterPrompt = shouldPrompt,
                    counterPromptReason = if (shouldPrompt) {
                        "Не удалось автоматически распознать счётчик по тест-листу, листу конфигурации и АВР. Пожалуйста, введите счётчик вручную."
                    } else {
                        state.counterPromptReason
                    }
                )
            }
        }
    }

    fun removePendingPhoto(photoId: String) {
        val current = _uiState.value.pendingPhotos
        val target = current.firstOrNull { it.id == photoId }
        if (target != null && repository.isTemporaryPhotoFile(target.file)) {
            runCatching { target.file.delete() }
        }
        ocrSnapshotsByKey.remove(photoId)
        _uiState.update { state ->
            state.copy(pendingPhotos = state.pendingPhotos.filterNot { it.id == photoId })
        }
        reconcileDocumentOcrFields()
    }

    fun cancelDeferredSend() {
        viewModelScope.launch {
            repository.cancelOutboxEntry(taskId)
        }
        repository.cleanupTemporaryPhotos(_uiState.value.pendingPhotos)
        _uiState.update {
            it.copy(
                queuedOutbox = null,
                markAsRepaired = false,
                commentText = "",
                counterValue = "",
                colorCounterValue = "",
                showColorCounter = false,
                counterAutoDetected = false,
                detectedCounterRoi = null,
                equipmentScan = null,
                pendingPhotos = emptyList(),
                actionMessage = null
            )
        }
    }

    fun retryDeferredSendNow(onSuccess: (TicketSaveResult) -> Unit) {
        val entry = _uiState.value.queuedOutbox ?: return
        submitInternal(
            forcedRecordedAtText = entry.recordedAtText,
            onSuccess = onSuccess
        )
    }

    fun downloadAndOpenAttachment(
        attachment: TaskAttachment,
        onUriReady: (Uri, String) -> Unit
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(actionMessage = null) }
            val result = repository.downloadAttachmentForViewing(attachment)
            result.onSuccess { uri ->
                onUriReady(uri, attachment.name)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(actionMessage = err.message ?: "Не удалось открыть файл")
                }
            }
        }
    }

    fun togglePostponeDeadline(checked: Boolean) {
        _uiState.update { it.copy(postponeDeadline = checked, actionMessage = null) }
    }

    fun saveChanges(onSuccess: (TicketSaveResult) -> Unit) {
        submitInternal(forcedRecordedAtText = null, onSuccess = onSuccess)
    }

    private fun submitInternal(
        forcedRecordedAtText: String?,
        onSuccess: (TicketSaveResult) -> Unit
    ) {
        val state = _uiState.value
        val detail = state.detail ?: return
        if (state.isSaving) return

        val readiness = state.saveReadiness
        if (!readiness.isReadyToSave) {
            val missing = readiness.missingItems()
            val msg = if (missing.isNotEmpty()) {
                "Для сохранения необходимо: ${missing.joinToString(", ")}"
            } else {
                "Нет изменений для сохранения"
            }
            _uiState.update { it.copy(actionMessage = msg) }
            return
        }

        val isSpv = state.postponeDeadline
        val shouldApplyRepaired = !isSpv && !detail.isCurrentlyRepaired
        val targetStatusId = if (shouldApplyRepaired) {
            detail.repairedStatusId ?: state.queuedOutbox?.newStatusId
        } else {
            null
        }
        if (shouldApplyRepaired && detail.isCommentRequiredForRepaired && state.commentText.isBlank()) {
            _uiState.update {
                it.copy(actionMessage = "Для перевода в статус «Починил» необходимо заполнить комментарий")
            }
            return
        }

        viewModelScope.launch {
            val resolvedStatusId = if (isSpv) {
                repository.resolveSpvStatusIdForSave(taskId)
            } else if (shouldApplyRepaired && targetStatusId == null) {
                repository.resolveRepairedStatusIdForSave(taskId)
            } else {
                targetStatusId
            }
            if (isSpv && resolvedStatusId == null) {
                _uiState.update {
                    it.copy(actionMessage = "В системе не найден статус «Сервис печати восстановлен» (СПВ)")
                }
                return@launch
            }
            if (isSpv && repository.isCommentRequiredForStatus(resolvedStatusId) && state.commentText.isBlank()) {
                _uiState.update {
                    it.copy(actionMessage = "Для перевода в статус «Сервис печати восстановлен» (СПВ) необходимо заполнить комментарий")
                }
                return@launch
            }
            if (shouldApplyRepaired && resolvedStatusId == null) {
                _uiState.update { it.copy(actionMessage = "В системе не найден статус «Починил»") }
                return@launch
            }
            _uiState.update {
                it.copy(
                    isSaving = true,
                    savingStage = if (isSpv) "Перевод в статус СПВ..." else "Подготовка...",
                    actionMessage = null
                )
            }
            val cfPayload = IntraCustomFieldsLogic.buildCustomFieldsUpdatePayload(
                meta = detail.customFieldsMeta,
                partRows = state.partItems,
                warehouseOption = state.selectedWarehouseOption,
                includeWarehouse = state.selectedWarehouseOption != null,
                counterValue = state.counterValue,
                colorCounterValue = state.colorCounterValue
            )
            val combinedComment = buildList {
                if (state.commentText.isNotBlank()) add(state.commentText.trim())
                addAll(cfPayload.fallbackCommentLines)
            }.joinToString("\n\n")

            val result = repository.saveTicketChanges(
                taskId = taskId,
                taskName = detail.name,
                newStatusId = resolvedStatusId,
                newStatusName = if (shouldApplyRepaired) detail.repairedStatusName else null,
                pendingPhotos = state.pendingPhotos,
                comment = combinedComment,
                counterValue = state.counterValue,
                colorCounterValue = state.colorCounterValue,
                geoSnapshot = state.geoSnapshot,
                equipmentScan = state.equipmentScan,
                noAccess = state.noAccess,
                customFields = cfPayload.fieldValues,
                customFieldFallbackNames = cfPayload.comboNameFallbacks,
                numericCustomFieldKeys = cfPayload.numericFieldKeys,
                extraCustomFieldsCommentLines = cfPayload.humanFallbackLines,
                allowOfflineQueue = true,
                forcedRecordedAtText = forcedRecordedAtText,
                onStageChange = { stage ->
                    _uiState.update { it.copy(savingStage = stage) }
                }
            )
            result.onSuccess { saveResult ->
                persistConfirmedOcrLayouts(
                    state = state,
                    detail = detail
                )
                if (saveResult.deferred) {
                    val freshOutbox = repository.getOutboxEntry(taskId)
                    val refreshedPhotos = freshOutbox?.let(::outboxEntryToPendingPhotos).orEmpty()
                    _uiState.update {
                        val queuedColor = freshOutbox?.colorCounterValue ?: it.colorCounterValue
                        it.copy(
                            isSaving = false,
                            savingStage = "",
                            queuedOutbox = freshOutbox,
                            pendingPhotos = refreshedPhotos,
                            counterValue = freshOutbox?.counterValue ?: it.counterValue,
                            colorCounterValue = queuedColor,
                            showColorCounter = queuedColor.isNotBlank(),
                            geoSnapshot = freshOutbox?.geoSnapshot ?: it.geoSnapshot,
                            equipmentScan = freshOutbox?.equipmentScan ?: it.equipmentScan
                        )
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            savingStage = "",
                            queuedOutbox = null,
                            pendingPhotos = emptyList(),
                            markAsRepaired = false,
                            commentText = "",
                            counterValue = "",
                            colorCounterValue = "",
                            showColorCounter = false,
                            counterAutoDetected = false,
                            detectedCounterRoi = null,
                            equipmentScan = null,
                            noAccess = false
                        )
                    }
                }
                onSuccess(saveResult)
            }.onFailure { err ->
                if (err is PartialAttachmentSaveException) {
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            savingStage = "",
                            queuedOutbox = null,
                            pendingPhotos = emptyList(),
                            actionMessage = err.message ?: "Документы прикреплены, но статус не обновлён"
                        )
                    }
                    loadDetail(forceRefresh = true)
                } else {
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            savingStage = "",
                            actionMessage = err.message ?: "Ошибка при сохранении заявки"
                        )
                    }
                }
            }
        }
    }

    private fun persistConfirmedOcrLayouts(state: TaskDetailUiState, detail: TicketDetail) {
        val portalUrl = repository.getPortalBaseUrl()
        if (portalUrl.isBlank()) return
        val learningItems = DocumentOcrLayoutEngine.buildLearningItemsOnSave(
            snapshots = ocrSnapshotsByKey.values.toList(),
            finalBwCounter = state.counterValue,
            finalColorCounter = state.colorCounterValue,
            finalSerial = state.equipmentScan?.serialNumber.orEmpty(),
            manualCropRect = lastManualCropInfo?.second,
            manualCropDocType = lastManualCropInfo?.first
        )
        if (learningItems.isEmpty()) return
        val model = state.printerModelInput.ifBlank { detail.customFieldsMeta.deviceModel }
        val login = (repository.authState.value as? AuthState.Authenticated)?.session?.login.orEmpty()
        viewModelScope.launch {
            repository.portalClient.sendOcrLearningBatch(
                baseUrl = portalUrl,
                telemetryKey = repository.getTelemetryKey(),
                login = login,
                ticketId = taskId,
                printerModel = model,
                items = learningItems
            )
            // Refresh model cache on next ticket open
            ocrTemplatesCache.remove(model.trim().lowercase().ifBlank { "_generic_" })
        }
    }

    override fun onCleared() {
        super.onCleared()
        repository.setHasActiveDetailDraft(false)
        repository.cleanupTemporaryPhotos(_uiState.value.pendingPhotos)
    }

    private fun outboxEntryToPendingPhotos(entry: PendingOutboxEntry): List<PendingPhoto> {
        val fallbackEpoch = entry.recordedAtEpochMs.takeIf { it > 0L } ?: System.currentTimeMillis()
        return entry.photos.mapNotNull { staged ->
            val file = File(staged.filePath)
            if (!file.exists()) null
            else PendingPhoto(
                id = staged.id,
                file = file,
                nameWithoutExt = staged.nameWithoutExt,
                sizeBytes = file.length(),
                isEnhanced = staged.isEnhanced,
                isBlurryWarning = staged.isBlurryWarning,
                sharpnessScore = staged.sharpnessScore,
                documentType = staged.documentType,
                createdAtEpochMs = staged.createdAtEpochMs.takeIf { it > 0L } ?: fallbackEpoch
            )
        }
    }

    class Factory(
        private val taskId: Int,
        private val repository: IntraRepository
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return TaskDetailViewModel(taskId, repository) as T
        }
    }

    companion object {
        private val serverOcrSnapshotsCache = ConcurrentHashMap<String, List<DocumentOcrSnapshot>>()
        private val serverCropPhotoCache = ConcurrentHashMap<String, PendingPhoto>()
        private val ocrTemplatesCache = ConcurrentHashMap<String, List<OcrLayoutTemplate>>()

        fun clearStaticCaches() {
            serverOcrSnapshotsCache.clear()
            serverCropPhotoCache.clear()
            ocrTemplatesCache.clear()
        }
    }
}

internal fun TicketDetail.serialSearchText(): String = buildString {
    if (customFieldsMeta.deviceSerial.isNotBlank()) {
        append("S/N: ")
        append(customFieldsMeta.deviceSerial)
        append('\n')
    }
    append(name)
    if (description.isNotBlank()) {
        append('\n')
        append(description)
    }
}
