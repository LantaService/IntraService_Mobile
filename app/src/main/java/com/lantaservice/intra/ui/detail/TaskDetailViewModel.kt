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
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.ui.components.ViewerPhoto
import com.lantaservice.intra.util.AvrCounterRecognizer
import com.lantaservice.intra.util.EnhanceMode
import com.lantaservice.intra.util.EquipmentScanParser
import com.lantaservice.intra.util.EquipmentScanResult
import com.lantaservice.intra.util.ImageCompressor
import com.lantaservice.intra.util.NormalizedRect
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
    val detectedCounterRoi: NormalizedRect? = null,
    val serverOcrPhoto: PendingPhoto? = null,
    val isRecognizingCounter: Boolean = false,
    val isRecognizingRoiCrop: Boolean = false,
    val showManualCounterPrompt: Boolean = false,
    val counterPromptReason: String? = null,
    val showManualColorCounterPrompt: Boolean = false,
    val colorCounterPromptReason: String? = null,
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
                equipmentScan = initialOutbox?.equipmentScan,
                noAccess = initialOutbox?.noAccess ?: false
            )
            if (initialDetail != null) applyCustomFieldsToState(base, initialDetail) else base
        }
    )
    val uiState: StateFlow<TaskDetailUiState> = _uiState.asStateFlow()

    init {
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

    fun toggleHistoryExpanded() {
        _uiState.update { it.copy(isHistoryExpanded = !it.isHistoryExpanded) }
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
            showColorCounter = hydratedShowColor
        )
    }

    /**
     * Automatically downloads and runs OCR on existing server document images
     * (priority: TEST_LIST -> CONFIG_LIST -> AVR) when counter or serial is still empty.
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

        serverOcrCache[sig]?.let { cached ->
            val cachedCrop = serverCropPhotoCache[sig]
            _uiState.update { st ->
                val nextSerial = if (!cached.second.isNullOrBlank() && st.equipmentScan?.serialNumber.isNullOrBlank() && !serialEditedByUser) {
                    EquipmentScanParser.buildManualResult(
                        modelName = "",
                        serialNumber = cached.second!!,
                        inventoryNumber = "",
                        ticketText = st.detail?.serialSearchText().orEmpty(),
                        rawSource = "Документ с сервера (OCR)"
                    ) ?: st.equipmentScan
                } else {
                    st.equipmentScan
                }
                val didFillCounter = !cached.first.isNullOrBlank() && st.counterValue.isBlank() && !counterEditedByUser
                st.copy(
                    counterValue = if (didFillCounter) cached.first!! else st.counterValue,
                    counterAutoDetected = if (didFillCounter) true else st.counterAutoDetected,
                    counterFromServerField = if (didFillCounter) false else st.counterFromServerField,
                    equipmentScan = nextSerial,
                    serverOcrPhoto = cachedCrop?.takeIf { it.file.exists() } ?: st.serverOcrPhoto
                )
            }
            return
        }

        isServerOcrRunning = true

        viewModelScope.launch {
            _uiState.update { it.copy(isRecognizingCounter = true) }
            try {
                var firstCropCandidate: PendingPhoto? = null
                var bestCounter: String? = null
                var bestSerial: String? = null
                for ((docType, att) in orderedDocs) {
                    val cur = _uiState.value
                    val stillNeedCounter = cur.counterValue.isBlank() && !counterEditedByUser
                    val stillNeedSerial = cur.equipmentScan?.serialNumber.isNullOrBlank() && !serialEditedByUser
                    if (!stillNeedCounter && !stillNeedSerial) break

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

                    val recognizedDigits = if (docResult.counter.confidence == com.lantaservice.intra.util.CounterConfidence.HIGH) {
                        docResult.counter.value
                            ?.let { TaskSaveValidator.normalizeCounterDigits(it) }
                            ?.takeIf { TaskSaveValidator.isValidCounter(it) }
                    } else {
                        null
                    }
                    val detectedSerial = docResult.serialNumber?.takeIf { it.isNotBlank() }
                    if (bestCounter == null && recognizedDigits != null) bestCounter = recognizedDigits
                    if (bestSerial == null && detectedSerial != null) bestSerial = detectedSerial

                    _uiState.update { st ->
                        val nextSerial = if (detectedSerial != null && st.equipmentScan?.serialNumber.isNullOrBlank() && !serialEditedByUser) {
                            val ticketText = st.detail?.serialSearchText().orEmpty()
                            EquipmentScanParser.buildManualResult(
                                modelName = "",
                                serialNumber = detectedSerial,
                                inventoryNumber = "",
                                ticketText = ticketText,
                                rawSource = "${docType.shortTitle} с сервера (OCR)"
                            ) ?: st.equipmentScan
                        } else {
                            st.equipmentScan
                        }
                        val nextCounter = if (recognizedDigits != null && st.counterValue.isBlank() && !counterEditedByUser) {
                            recognizedDigits
                        } else {
                            st.counterValue
                        }
                        val didFillCounter = recognizedDigits != null && st.counterValue.isBlank() && !counterEditedByUser
                        st.copy(
                            counterValue = nextCounter,
                            counterAutoDetected = if (didFillCounter) true else st.counterAutoDetected,
                            counterFromServerField = if (didFillCounter) false else st.counterFromServerField,
                            detectedCounterRoi = if (didFillCounter) (docResult.counterBoxNormalized ?: st.detectedCounterRoi) else st.detectedCounterRoi,
                            equipmentScan = nextSerial,
                            serverOcrPhoto = firstCropCandidate
                        )
                    }
                }
                if (firstCropCandidate != null) {
                    serverCropPhotoCache[sig] = firstCropCandidate
                    _uiState.update { st ->
                        st.copy(serverOcrPhoto = st.serverOcrPhoto ?: firstCropCandidate)
                    }
                }
                if (bestCounter != null || bestSerial != null) {
                    serverOcrCache[sig] = bestCounter to bestSerial
                }
            } finally {
                isServerOcrRunning = false
                _uiState.update { it.copy(isRecognizingCounter = false) }
            }
        }
    }

    fun toggleGeoExpanded() {
        _uiState.update { it.copy(isGeoExpanded = !it.isGeoExpanded) }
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
                showColorCounter = true,
                showManualColorCounterPrompt = false,
                colorCounterPromptReason = null,
                actionMessage = null
            )
        }
    }

    fun onEquipmentScanned(result: EquipmentScanResult) {
        val detail = _uiState.value.detail
        val ticketText = detail?.serialSearchText().orEmpty()
        val serialOnly = EquipmentScanParser.buildManualResult(
            modelName = "",
            serialNumber = result.serialNumber,
            inventoryNumber = "",
            ticketText = ticketText,
            rawSource = result.rawSource.ifBlank { "Штрихкод / шильдик" }
        )
        serialEditedByUser = true
        _uiState.update {
            it.copy(
                equipmentScan = serialOnly,
                actionMessage = null
            )
        }
    }

    fun updateSerialNumberManual(serialNumber: String) {
        updateEquipmentManual(
            modelName = "",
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
                _uiState.update {
                    it.copy(
                        isRecognizingRoiCrop = false,
                        counterValue = normalized,
                        counterAutoDetected = true,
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
        if (stampedPhoto.documentType == PhotoDocumentType.AVR) {
            recognizeDocumentFields(context, stampedPhoto.file, promptManualCounterIfMissing = true, sourceLabel = "АВР (OCR)")
        } else if (_uiState.value.counterValue.isBlank() || _uiState.value.equipmentScan?.serialNumber.isNullOrBlank()) {
            recognizeDocumentFields(
                context,
                stampedPhoto.file,
                promptManualCounterIfMissing = false,
                sourceLabel = "${stampedPhoto.documentType.shortTitle} (OCR)"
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

            if (added.isNotEmpty()) {
                val isAvr = documentType == PhotoDocumentType.AVR
                if (isAvr || _uiState.value.counterValue.isBlank() || _uiState.value.equipmentScan?.serialNumber.isNullOrBlank()) {
                    recognizeDocumentFields(
                        context,
                        added.last().file,
                        promptManualCounterIfMissing = isAvr,
                        sourceLabel = "${documentType.shortTitle} (OCR)"
                    )
                }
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
        if (newType == PhotoDocumentType.AVR) {
            recognizeDocumentFields(context, updatedPhoto.file, promptManualCounterIfMissing = true)
        } else if (_uiState.value.counterValue.isBlank() || _uiState.value.equipmentScan?.serialNumber.isNullOrBlank()) {
            recognizeDocumentFields(context, updatedPhoto.file, promptManualCounterIfMissing = false)
        }
    }

    private fun recognizeDocumentFields(
        context: Context,
        imageFile: File,
        promptManualCounterIfMissing: Boolean,
        sourceLabel: String = "Фото документа (OCR)"
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isRecognizingCounter = true) }
            val docResult = runCatching {
                AvrCounterRecognizer.recognizeDocumentFieldsFromFile(context, imageFile)
            }.getOrNull()

            val counterRes = docResult?.counter
            val recognizedDigits = if (counterRes?.confidence == com.lantaservice.intra.util.CounterConfidence.HIGH) {
                counterRes.value
                    ?.let { TaskSaveValidator.normalizeCounterDigits(it) }
                    ?.takeIf { TaskSaveValidator.isValidCounter(it) }
            } else {
                null
            }
            val detectedSerial = docResult?.serialNumber?.takeIf { it.isNotBlank() }

            _uiState.update { state ->
                val updatedSerialScan = if (detectedSerial != null && state.equipmentScan?.serialNumber.isNullOrBlank()) {
                    val ticketText = state.detail?.serialSearchText().orEmpty()
                    EquipmentScanParser.buildManualResult(
                        modelName = "",
                        serialNumber = detectedSerial,
                        inventoryNumber = "",
                        ticketText = ticketText,
                        rawSource = sourceLabel
                    ) ?: state.equipmentScan
                } else {
                    state.equipmentScan
                }

                if (recognizedDigits != null && state.counterValue.isBlank()) {
                    state.copy(
                        isRecognizingCounter = false,
                        counterValue = recognizedDigits,
                        counterAutoDetected = true,
                        detectedCounterRoi = docResult?.counterBoxNormalized ?: state.detectedCounterRoi,
                        showManualCounterPrompt = false,
                        counterPromptReason = null,
                        equipmentScan = updatedSerialScan,
                        actionMessage = null
                    )
                } else {
                    val shouldPrompt = promptManualCounterIfMissing &&
                        state.counterValue.isBlank() &&
                        !state.skipTestListAndCounter
                    state.copy(
                        isRecognizingCounter = false,
                        equipmentScan = updatedSerialScan,
                        showManualCounterPrompt = shouldPrompt,
                        counterPromptReason = if (shouldPrompt) {
                            "Не удалось автоматически распознать счётчик копий на фото АВР (плохое качество или почерк). Пожалуйста, введите счётчик вручную."
                        } else {
                            state.counterPromptReason
                        }
                    )
                }
            }
        }
    }

    fun removePendingPhoto(photoId: String) {
        val current = _uiState.value.pendingPhotos
        val target = current.firstOrNull { it.id == photoId }
        if (target != null && repository.isTemporaryPhotoFile(target.file)) {
            runCatching { target.file.delete() }
        }
        _uiState.update { state ->
            state.copy(pendingPhotos = state.pendingPhotos.filterNot { it.id == photoId })
        }
    }

    fun cancelDeferredSend() {
        repository.cancelOutboxEntry(taskId)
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

    override fun onCleared() {
        super.onCleared()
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
        private val serverOcrCache = ConcurrentHashMap<String, Pair<String?, String?>>()
        private val serverCropPhotoCache = ConcurrentHashMap<String, PendingPhoto>()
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
