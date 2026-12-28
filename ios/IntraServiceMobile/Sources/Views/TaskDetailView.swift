import ImageIO
import PhotosUI
import SwiftUI
import UIKit
import VisionKit

struct TaskDetailView: View {
    let taskId: Int
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService
    let onSavedSwitchToCompleted: (Bool) -> Void

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var themeManager = IntraThemeManager.shared

    final class CachedServerOcrEntry: NSObject {
        let snapshots: [DocumentOcrSnapshot]
        let cropImage: UIImage?
        let cropDocType: PhotoDocumentType?

        init(snapshots: [DocumentOcrSnapshot], cropImage: UIImage?, cropDocType: PhotoDocumentType?) {
            self.snapshots = snapshots
            self.cropImage = cropImage
            self.cropDocType = cropDocType
        }
    }

    @MainActor static let serverOcrCache: NSCache<NSString, CachedServerOcrEntry> = {
        let c = NSCache<NSString, CachedServerOcrEntry>()
        c.countLimit = 12
        c.totalCostLimit = 24 * 1024 * 1024
        return c
    }()
    @MainActor static var ocrTemplatesCache: [String: [OcrLayoutTemplate]] = [:]

    @MainActor static func clearStaticCaches() {
        serverOcrCache.removeAllObjects()
        ocrTemplatesCache.removeAll()
        ThumbnailImageCache.shared.clear()
    }

    enum DetailFocusField: Hashable {
        case comment
        case partNumber(String)
        case partUt(String)
        case partQty(String)
    }

    @FocusState var focusedField: DetailFocusField?
    @ScaledMetric(relativeTo: .caption) var kvLabelWidth: CGFloat = 132

    @State var detail: TicketDetail?
    @State var isLoading = true
    @State var loadError: String?

    @State var commentText = ""
    @State var pendingPhotos: [PendingPhoto] = []
    @State var counterValue = ""
    @State var counterSourceLabel = ""
    @State var colorCounterValue = ""
    @State var showColorCounter = false
    @State var detectedCounterRoi: NormalizedCounterRect?
    @State var manualCropRect: NormalizedCounterRect?
    @State var manualCropDocType: PhotoDocumentType?
    @State var serialNumber = ""
    @State var counterEditedByUser = false
    @State var colorCounterEditedByUser = false
    @State var serialEditedByUser = false
    @State var serverOcrSignature = ""
    @State var isServerOcrRunning = false
    @State var serverOcrCropImage: UIImage? = nil
    @State var serverOcrCropDocType: PhotoDocumentType? = nil
    @State var serverOcrTask: Task<Void, Never>? = nil
    @State var ocrSnapshotsByKey: [String: DocumentOcrSnapshot] = [:]
    @State var ocrTemplates: [OcrLayoutTemplate] = []
    @State var ocrAttemptedNoCounter = false
    @State var noAccess = false
    @State var postponeDeadline = false
    @State var geoSnapshot: GeoAddressSnapshot?

    @State var selectedPrinterModel = ""
    @State var printerModelQuery = ""
    @State var isPrinterPickerExpanded = false

    @State var partItems: [TicketPartItemRow] = [TicketPartItemRow()]
    @State var isPartsExpanded = false
    @State var partsEdited = false
    @State var isWarehouseExpanded = true
    @State var otherWarehouse = false
    @State var selectedWarehouseOption: TaskTypeComboBoxOption?
    @State var warehouseSelectionState = WarehouseSelectionState()
    @State var warehouseAutoSelected = false
    @State var warehouseManualOverride = false
    @State var showWarehousePicker = false
    @State var warehouseSearch = ""

    @State var isInfoExpanded = true
    @State var isStatusExpanded = true
    @State var isDocsExpanded = true
    @State var isHistoryExpanded = false
    @State var isGeoExpanded = false
    @State var isTransitioningStatus = false
    @State var pendingTransitionTarget: AvailableStatusTransition?
    enum StatusCheckIconKind: Equatable {
        case avr
        case testList
        case counter
        case parts
    }

    enum StatusIconTone {
        case gray
        case green
        case blue
        case error
    }

    @State var isSaving = false
    @State var actionError: String?
    @State var activeStatusTooltip: StatusCheckIconKind? = nil

    // Modals & pickers
    @State var showDocScanner = false
    @State var showFallbackCamera = false
    @State var showPhotoPicker = false
    @State var selectedPhotoItem: PhotosPickerItem?
    @State var preselectedDocType: PhotoDocumentType?
    @State var capturedRawImage: UIImage?
    @State var showReviewSheet = false

    @State var showManualCounterAlert = false
    @State var manualCounterDraft = ""
    @State var showManualColorCounterAlert = false
    @State var manualColorCounterDraft = ""
    @State var showCropSheet = false
    @State var showSerialScanner = false
    @State var showManualSerialAlert = false
    @State var manualSerialDraft = ""
    @State var previewImage: UIImage?
    @State var showPreviewSheet = false

    var hasChanges: Bool {
        let initialWh = detail?.customFieldsMeta.warehouseField.flatMap {
            detail?.customFieldsMeta.initialFieldValues[$0.id]
        } ?? ""
        let whChanged = warehouseManualOverride ||
            (warehouseAutoSelected && selectedWarehouseOption != nil && initialWh.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        return !pendingPhotos.isEmpty ||
            !commentText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
            noAccess ||
            postponeDeadline ||
            partsEdited ||
            whChanged ||
            TaskSaveValidator.isValidCounter(counterValue) ||
            TaskSaveValidator.isValidCounter(colorCounterValue) ||
            !serialNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    func isSkipTestListAndCounter(_ d: TicketDetail?) -> Bool {
        noAccess || postponeDeadline
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            VStack(spacing: 0) {
                topBar
                if isLoading {
                    ProgressView("Загрузка заявки #\(taskId)...")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if let loadError {
                    VStack(spacing: 12) {
                        Text(loadError).foregroundColor(IntraColors.errorRed)
                        Button("Повторить") { Task { await loadDetailAsync(forceRefresh: true) } }
                            .buttonStyle(.borderedProminent)
                    }
                    .padding(24)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if let d = detail {
                    detailScroll(d)
                }
            }
            .background(IntraColors.backgroundIce.ignoresSafeArea())

            if let d = detail {
                bottomStickyBar(d)
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .background(InteractivePopEnabler())
        .task {
            await loadDetailAsync()
        }
        .onAppear {
            repository.hasActiveDetailDraft = hasChanges
        }
        .onChange(of: hasChanges) { val in
            repository.hasActiveDetailDraft = val
        }
        .onDisappear {
            serverOcrTask?.cancel()
            serverOcrTask = nil
            isServerOcrRunning = false
            repository.hasActiveDetailDraft = false
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didReceiveMemoryWarningNotification)) { _ in
            Self.clearStaticCaches()
        }
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Готово") {
                    focusedField = nil
                }
            }
        }
        .sheet(isPresented: $showDocScanner) {
            VisionDocumentScannerView { img in
                if let img {
                    capturedRawImage = img
                    showReviewSheet = true
                }
            }
        }
        .sheet(isPresented: $showFallbackCamera) {
            SystemCameraPickerView(sourceType: .camera) { img in
                if let img {
                    capturedRawImage = img
                    showReviewSheet = true
                }
            }
        }
        .photosPicker(isPresented: $showPhotoPicker, selection: $selectedPhotoItem, matching: .images)
        .onChange(of: selectedPhotoItem) { item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self),
                   let img = UIImage(data: data) {
                    await MainActor.run {
                        capturedRawImage = img
                        selectedPhotoItem = nil
                        showReviewSheet = true
                    }
                }
            }
        }
        .sheet(isPresented: $showReviewSheet) {
            if let img = capturedRawImage {
                PhotoReviewSheet(
                    rawImage: img,
                    preselectedDocType: preselectedDocType,
                    onAttach: { processedImg, _, docType in
                        showReviewSheet = false
                        attachProcessedPhoto(processedImg, docType: docType)
                    },
                    onCancel: {
                        showReviewSheet = false
                    }
                )
            }
        }
        .sheet(isPresented: $showCropSheet) {
            let avrPhoto = pendingPhotos.first(where: { $0.documentType == .avr })
            let docPhoto = pendingPhotos.first(where: { $0.documentType == .testList || $0.documentType == .configList })
            let cropDocType: PhotoDocumentType = avrPhoto?.documentType ?? docPhoto?.documentType ?? serverOcrCropDocType ?? .avr
            CropSheetLoaderView(
                avrPath: avrPhoto?.fileURL.path,
                docPath: docPhoto?.fileURL.path,
                fallbackImage: serverOcrCropImage,
                initialNormalizedRect: detectedCounterRoi,
                onRecognized: { digits, normRect in
                    counterEditedByUser = true
                    counterValue = digits
                    counterSourceLabel = "CROP"
                    manualCropRect = normRect
                    manualCropDocType = cropDocType
                    detectedCounterRoi = normRect
                    showCropSheet = false
                },
                onCancel: { showCropSheet = false }
            )
        }
        .sheet(isPresented: $showSerialScanner) {
            SerialScannerView(
                initialSerial: serialNumber,
                onConfirm: { norm in
                    serialEditedByUser = true
                    serialNumber = norm
                    showSerialScanner = false
                },
                onCancel: { showSerialScanner = false }
            )
        }
        .sheet(isPresented: $showPreviewSheet) {
            if let img = previewImage {
                NavigationStack {
                    Image(uiImage: img)
                        .resizable()
                        .scaledToFit()
                        .background(Color.black)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Закрыть") { showPreviewSheet = false }
                            }
                        }
                }
            }
        }
        .alert("Счётчик копий (АВР)", isPresented: $showManualCounterAlert) {
            TextField("Например: 2320", text: $manualCounterDraft)
                .keyboardType(.numberPad)
            Button("Сохранить") {
                counterEditedByUser = true
                counterValue = TaskSaveValidator.normalizeCounterDigits(manualCounterDraft)
                counterSourceLabel = counterValue.isEmpty ? "" : "MANUAL"
            }
            Button("Отмена", role: .cancel) {}
        }
        .alert("Цветной счётчик копий", isPresented: $showManualColorCounterAlert) {
            TextField("Например: 42150", text: $manualColorCounterDraft)
                .keyboardType(.numberPad)
            Button("Сохранить") {
                colorCounterEditedByUser = true
                colorCounterValue = TaskSaveValidator.normalizeCounterDigits(manualColorCounterDraft)
                if !colorCounterValue.isEmpty { showColorCounter = true }
            }
            Button("Отмена", role: .cancel) {}
        }
        .alert("Серийный номер (S/N)", isPresented: $showManualSerialAlert) {
            TextField("Например: CNG9D4V0G3", text: $manualSerialDraft)
                .textInputAutocapitalization(.characters)
            Button("Сохранить") {
                serialEditedByUser = true
                serialNumber = EquipmentScanParser.normalizePrinterSerial(manualSerialDraft)
            }
            Button("Отмена", role: .cancel) {}
        }
        .alert(
            "Перевести статус?",
            isPresented: Binding(
                get: { pendingTransitionTarget != nil },
                set: { presented in if !presented { pendingTransitionTarget = nil } }
            ),
            presenting: pendingTransitionTarget
        ) { target in
            Button("Перевести в «\(target.name)»") {
                pendingTransitionTarget = nil
                transitionToStatus(target)
            }
            Button("Отмена", role: .cancel) {
                pendingTransitionTarget = nil
            }
        } message: { target in
            Text("Заявка будет переведена в статус «\(target.name)», после чего станет доступен статус «Починил».")
        }
        .sheet(isPresented: $showWarehousePicker) {
            warehousePickerSheet
        }
    }

    private var topBar: some View {
        HStack(spacing: 10) {
            Button { dismiss() } label: {
                Image(systemName: "chevron.left")
                    .font(.headline)
                    .foregroundColor(.white)
                    .frame(minWidth: 44, minHeight: 44)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Назад к списку заявок")
            VStack(alignment: .leading, spacing: 2) {
                Text("Заявка #\(taskId)").font(.headline.bold()).foregroundColor(.white)
                Text(detail?.statusName ?? "Загрузка...").font(.caption).foregroundColor(.white.opacity(0.92))
            }
            Spacer()
            Button {
                Task { await loadDetailAsync(forceRefresh: true) }
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.body.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(minWidth: 44, minHeight: 44)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Обновить заявку")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(IntraColors.headerGradient.ignoresSafeArea(edges: .top))
    }

    private func detailScroll(_ d: TicketDetail) -> some View {
        let queued = repository.outboxEntries.first { $0.taskId == taskId }
        return ScrollView {
            VStack(spacing: 12) {
                if let q = queued {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("В очереди отложенной отправки (\(q.recordedAtText))")
                            .font(.subheadline.bold())
                            .foregroundColor(IntraColors.textPrimary)
                        Text("Попыток: \(q.attemptCount). \(q.lastError ?? "")")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                        HStack {
                            Button("Отправить сейчас") {
                                Task {
                                    await repository.syncPendingOutboxNow(includePermanentFailures: true)
                                    await loadDetailAsync(forceRefresh: true)
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(IntraColors.warningAmber)

                            Button("Отменить") {
                                cancelDeferredSend(detail: d)
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.warningTint)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                }

                ticketInfoCard(d)
                if d.isCurrentlyRepaired || !d.canSetRepaired {
                    statusTransitionNoticeCard(d)
                }
                postponeDeadlineCard()
                attachmentsCard(d)
                partsItemsCard()
                warehouseSelectorCard(d)
                if d.canComment {
                    commentCard(d)
                }
                geolocationCard()
                historyCard(d)
            }
            .padding(14)
            .padding(.bottom, 130)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func cancelDeferredSend(detail d: TicketDetail) {
        if let uid = repository.currentSession?.userId {
            OfflineStore.shared.removeOutboxEntry(userId: uid, taskId: taskId)
            repository.refreshOutboxState()
        }
        for p in pendingPhotos {
            OfflineStore.shared.removeTempUploadFile(at: p.fileURL)
        }
        commentText = ""
        counterValue = ""
        counterSourceLabel = ""
        colorCounterValue = ""
        showColorCounter = false
        pendingPhotos = []
        serialNumber = ""
        postponeDeadline = false
        noAccess = false
        partItems = [TicketPartItemRow()]
        partsEdited = false
        selectedWarehouseOption = nil
        warehouseManualOverride = false
        warehouseAutoSelected = false
        counterEditedByUser = false
        colorCounterEditedByUser = false
        serialEditedByUser = false
        ocrSnapshotsByKey = [:]
        manualCropRect = nil
        manualCropDocType = nil
        detectedCounterRoi = nil
        actionError = nil
    }

    // MARK: - Actions

    func loadDetailAsync(forceRefresh: Bool = false) async {
        if detail == nil, let preview = repository.getCachedDetailPreview(taskId: taskId) {
            detail = preview
            applyLoadedCustomFields(preview)
            if !preview.attachments.isEmpty {
                runServerAttachmentsOcrIfNeeded(for: preview)
            }
        }
        isLoading = (detail == nil)
        loadError = nil
        Task {
            let snap = await locationService.captureFreshSnapshot()
            geoSnapshot = snap
            repository.reportEngineerGeoIfConfigured(snap, eventType: "DETAIL_OPEN", ticketId: taskId)
        }
        do {
            let loaded = try await repository.loadTicketDetailFast(taskId: taskId, forceRefresh: forceRefresh)
            detail = loaded
            applyLoadedCustomFields(loaded)
            if let queued = repository.outboxEntries.first(where: { $0.taskId == taskId }),
               pendingPhotos.isEmpty {
                commentText = queued.userComment
                counterValue = queued.counterValue
                counterSourceLabel = queued.counterValue.isEmpty ? "" : "MANUAL"
                colorCounterValue = queued.colorCounterValue
                showColorCounter = !queued.colorCounterValue.isEmpty
                serialNumber = queued.serialNumber
                counterEditedByUser = !queued.counterValue.isEmpty
                colorCounterEditedByUser = !queued.colorCounterValue.isEmpty
                serialEditedByUser = !queued.serialNumber.isEmpty
                noAccess = queued.noAccess
                pendingPhotos = queued.photos.map { ref in
                    let uid = repository.currentSession?.userId ?? queued.userId
                    let url = OfflineStore.shared.outboxPhotoURL(userId: uid, taskId: taskId, fileName: ref.fileName)
                    let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int64) ?? 0
                    return PendingPhoto(
                        id: ref.id,
                        fileURL: url,
                        nameWithoutExt: ref.nameWithoutExt,
                        sizeBytes: size,
                        documentType: ref.documentType,
                        createdAtEpochMs: queued.recordedAtEpochMs
                    )
                }
            }
            isLoading = false
            let modelForOcr = effectivePrinterModel(for: loaded)
            Task { await prefetchOcrTemplates(for: modelForOcr) }
            runServerAttachmentsOcrIfNeeded(for: loaded)
        } catch {
            loadError = IntraDomainLogic.localizeNetworkError(error)
            isLoading = false
        }
    }

    func openCapture(for docType: PhotoDocumentType?) {
        preselectedDocType = docType
        if VNDocumentCameraViewController.isSupported {
            showDocScanner = true
        } else {
            showFallbackCamera = true
        }
    }

    func attachProcessedPhoto(_ image: UIImage, docType: PhotoDocumentType) {
        let name = IntraDomainLogic.buildPhotoNameWithoutExt(docType: docType, taskId: taskId, index: pendingPhotos.count)
        guard let saved = ImageProcessor.saveJpegTemp(image: image, nameWithoutExt: name) else { return }
        let entry = PendingPhoto(
            id: UUID().uuidString,
            fileURL: saved.url,
            nameWithoutExt: name,
            sizeBytes: saved.sizeBytes,
            documentType: docType,
            createdAtEpochMs: Int64(Date().timeIntervalSince1970 * 1000)
        )
        pendingPhotos.append(entry)
        if shouldScanDocumentForPriority(docType) {
            runDocumentOcr(on: image, photoKey: entry.id, docType: docType, promptManualIfMissing: docType == .avr)
        }
    }

    func cyclePhotoType(photoId: String) {
        guard let idx = pendingPhotos.firstIndex(where: { $0.id == photoId }) else { return }
        let all: [PhotoDocumentType] = [.testList, .configList, .avr]
        guard let curIdx = all.firstIndex(of: pendingPhotos[idx].documentType) else { return }
        let nextType = all[(curIdx + 1) % all.count]
        pendingPhotos[idx].documentType = nextType
        pendingPhotos[idx].nameWithoutExt = PhotoDocumentTypeLock.renamePrefix(pendingPhotos[idx].nameWithoutExt, to: nextType)
        if let existing = ocrSnapshotsByKey[photoId] {
            ocrSnapshotsByKey[photoId] = DocumentOcrSnapshot(
                key: existing.key,
                docType: nextType,
                bwCounter: existing.bwCounter,
                colorCounter: existing.colorCounter,
                serialNumber: existing.serialNumber,
                normalizedBoxes: existing.normalizedBoxes
            )
            reconcileDocumentOcrFields()
        }
        if shouldScanDocumentForPriority(nextType) {
            let path = pendingPhotos[idx].fileURL.path
            Task.detached(priority: .userInitiated) {
                guard let img = UIImage(contentsOfFile: path) else { return }
                await MainActor.run {
                    runDocumentOcr(on: img, photoKey: photoId, docType: nextType, promptManualIfMissing: nextType == .avr)
                }
            }
        }
    }

    func openServerAttachment(_ att: TaskAttachment) {
        guard att.isImage else { return }
        Task {
            if let data = try? await repository.api.downloadTaskFile(fileId: att.id),
               let img = UIImage(data: data) {
                await MainActor.run {
                    previewImage = img
                    showPreviewSheet = true
                }
            }
        }
    }

    func saveTicket(_ d: TicketDetail) {
        guard locationService.accessStatus == .ready else {
            actionError = "Для отправки ремонта или перевода в СПВ включите геолокацию (GPS) в настройках."
            return
        }
        let isSpv = postponeDeadline
        let shouldApplyRepaired = !isSpv && !d.isCurrentlyRepaired
        if shouldApplyRepaired && d.isCommentRequiredForRepaired && commentText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            actionError = "Для статуса «\(d.repairedStatusName)» обязателен комментарий"
            return
        }
        isSaving = true
        actionError = nil
        Task {
            do {
                var targetId: Int? = nil
                if isSpv {
                    targetId = await repository.resolveSpvStatusIdForSave(taskId: d.id)
                    if targetId == nil {
                        await MainActor.run {
                            isSaving = false
                            actionError = "В системе не найден статус «Сервис печати восстановлен» (СПВ)"
                        }
                        return
                    }
                    if repository.isCommentRequired(forStatusId: targetId) && commentText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        await MainActor.run {
                            isSaving = false
                            actionError = "Для статуса «Сервис печати восстановлен» (СПВ) обязателен комментарий"
                        }
                        return
                    }
                } else if shouldApplyRepaired {
                    targetId = d.repairedStatusId
                    if targetId == nil {
                        targetId = await repository.resolveRepairedStatusIdForSave(taskId: d.id)
                    }
                    if targetId == nil {
                        await MainActor.run {
                            isSaving = false
                            actionError = "В системе не найден статус «Починил»"
                        }
                        return
                    }
                }
                let initialWh = d.customFieldsMeta.warehouseField.flatMap {
                    d.customFieldsMeta.initialFieldValues[$0.id]
                } ?? ""
                let includeWarehouse = selectedWarehouseOption != nil && (
                    warehouseManualOverride ||
                    warehouseAutoSelected ||
                    initialWh.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                )
                let cfPayload = IntraCustomFieldsLogic.buildCustomFieldsUpdatePayload(
                    meta: d.customFieldsMeta,
                    partRows: partItems,
                    warehouseOption: selectedWarehouseOption,
                    includeWarehouse: includeWarehouse,
                    counterValue: counterValue,
                    colorCounterValue: colorCounterValue
                )
                let baseComment = commentText.trimmingCharacters(in: .whitespacesAndNewlines)
                let extraFallback = cfPayload.fallbackCommentLines.joined(separator: "\n\n")
                let effectiveComment: String = {
                    if extraFallback.isEmpty { return commentText }
                    if baseComment.isEmpty { return extraFallback }
                    return "\(baseComment)\n\n\(extraFallback)"
                }()
                let res = try await repository.saveTicketChanges(
                    detail: d,
                    newStatusId: targetId,
                    userComment: effectiveComment,
                    counterValue: counterValue,
                    colorCounterValue: colorCounterValue,
                    serialNumber: serialNumber,
                    pendingPhotos: pendingPhotos,
                    geoSnapshot: geoSnapshot,
                    noAccess: noAccess,
                    customFields: cfPayload.fieldValues,
                    customFieldFallbackNames: cfPayload.comboNameFallbacks,
                    numericCustomFieldKeys: cfPayload.numericFieldKeys,
                    extraCustomFieldsCommentLines: cfPayload.humanFallbackLines
                )
                await sendOcrLearningBatchIfNeeded(for: d)
                await MainActor.run {
                    repository.hasActiveDetailDraft = false
                    isSaving = false
                    onSavedSwitchToCompleted(res.movedToRepairedTab)
                    dismiss()
                }
            } catch {
                if let apiErr = error as? IntraApiError,
                   case .partialAttachmentSave = apiErr {
                    let urlsToClean = await MainActor.run { pendingPhotos.map(\.fileURL) }
                    for u in urlsToClean {
                        OfflineStore.shared.removeTempUploadFile(at: u)
                    }
                    await MainActor.run {
                        pendingPhotos = []
                        isSaving = false
                        actionError = apiErr.localizedDescription
                    }
                    await loadDetailAsync(forceRefresh: true)
                } else {
                    await MainActor.run {
                        isSaving = false
                        actionError = IntraDomainLogic.localizeNetworkError(error)
                    }
                }
            }
        }
    }

    func applyLoadedCustomFields(_ loaded: TicketDetail) {
        let meta = loaded.customFieldsMeta
        if selectedPrinterModel.isEmpty && !meta.deviceModel.isEmpty {
            let normModel = PrinterModelCatalog.normalizePrinterModel(meta.deviceModel)
            selectedPrinterModel = normModel
            printerModelQuery = normModel
        }
        if !partsEdited {
            let rows = IntraCustomFieldsLogic.parsePartRowsFromFields(meta: meta)
            partItems = rows.isEmpty ? [TicketPartItemRow()] : rows
            if rows.contains(where: \.isIncompleteRow) {
                isPartsExpanded = true
            }
        }
        let wf = meta.warehouseField
        let currentRaw = wf.flatMap { meta.initialFieldValues[$0.id] }
        let ws = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: wf,
            currentRawValue: currentRaw,
            engineerDisplayName: repository.currentSession?.displayName,
            otherWarehouse: otherWarehouse,
            previousSelection: selectedWarehouseOption,
            manualOverride: warehouseManualOverride
        )
        warehouseSelectionState = ws
        if ws.shouldEnableOtherWarehouse && !otherWarehouse {
            otherWarehouse = true
            let unlocked = IntraCustomFieldsLogic.resolveWarehouseSelection(
                warehouseField: wf,
                currentRawValue: currentRaw,
                engineerDisplayName: repository.currentSession?.displayName,
                otherWarehouse: true,
                previousSelection: selectedWarehouseOption,
                manualOverride: warehouseManualOverride
            )
            warehouseSelectionState = unlocked
        }
        if !warehouseManualOverride {
            selectedWarehouseOption = warehouseSelectionState.selectedOption
            warehouseAutoSelected = warehouseSelectionState.autoSelected
        }
        if !counterEditedByUser && counterValue.isEmpty && !meta.initialBwCounter.isEmpty {
            counterValue = meta.initialBwCounter
            counterSourceLabel = "SERVER_FIELD"
        }
        if !colorCounterEditedByUser && colorCounterValue.isEmpty && !meta.initialColorCounter.isEmpty {
            colorCounterValue = meta.initialColorCounter
            showColorCounter = true
        }
    }

    func applyWarehouseFilterChange(_ newOther: Bool, meta: TicketCustomFieldsMeta) {
        otherWarehouse = newOther
        let wf = meta.warehouseField
        let currentRaw = wf.flatMap { meta.initialFieldValues[$0.id] }
        let ws = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: wf,
            currentRawValue: currentRaw,
            engineerDisplayName: repository.currentSession?.displayName,
            otherWarehouse: newOther,
            previousSelection: selectedWarehouseOption,
            manualOverride: warehouseManualOverride
        )
        warehouseSelectionState = ws
        if !newOther,
           let cur = selectedWarehouseOption,
           !ws.visibleOptions.contains(where: { $0.id == cur.id }) {
            selectedWarehouseOption = ws.selectedOption
            warehouseAutoSelected = ws.autoSelected
            warehouseManualOverride = false
        } else if !warehouseManualOverride {
            selectedWarehouseOption = ws.selectedOption
            warehouseAutoSelected = ws.autoSelected
        }
    }

    func transitionToStatus(_ target: AvailableStatusTransition) {
        isTransitioningStatus = true
        actionError = nil
        Task {
            do {
                try await repository.transitionTicketStatus(taskId: taskId, targetStatusId: target.id)
                await loadDetailAsync(forceRefresh: true)
                await MainActor.run { isTransitioningStatus = false }
            } catch {
                await MainActor.run {
                    isTransitioningStatus = false
                    actionError = IntraDomainLogic.localizeNetworkError(error)
                }
            }
        }
    }
}

final class ThumbnailImageCache: @unchecked Sendable {
    static let shared = ThumbnailImageCache()
    private let cache = NSCache<NSString, UIImage>()
    private let lock = NSLock()

    private init() {
        cache.countLimit = 80
        cache.totalCostLimit = 24 * 1024 * 1024
    }

    func image(for path: String) -> UIImage? {
        lock.lock()
        defer { lock.unlock() }
        return cache.object(forKey: path as NSString)
    }

    func setImage(_ img: UIImage, for path: String) {
        let cost = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
        lock.lock()
        defer { lock.unlock() }
        cache.setObject(img, forKey: path as NSString, cost: max(1, cost))
    }

    func clear() {
        lock.lock()
        defer { lock.unlock() }
        cache.removeAllObjects()
    }

    static func decodeThumbnail(atPath path: String, maxPixelSize: CGFloat = 320) -> UIImage? {
        let url = URL(fileURLWithPath: path) as CFURL
        guard let source = CGImageSourceCreateWithURL(url, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: cg)
    }
}

struct LocalPhotoThumbnailView: View {
    let path: String
    let width: CGFloat
    let height: CGFloat
    let onTap: () -> Void

    @State private var thumbnail: UIImage?

    var body: some View {
        Group {
            if let thumbnail {
                Image(uiImage: thumbnail)
                    .resizable()
                    .scaledToFill()
                    .frame(width: width, height: height)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .onTapGesture(perform: onTap)
            } else {
                RoundedRectangle(cornerRadius: 8)
                    .fill(IntraColors.surfaceMuted)
                    .frame(width: width, height: height)
                    .overlay(ProgressView().scaleEffect(0.8))
            }
        }
        .task(id: path) {
            if let cached = ThumbnailImageCache.shared.image(for: path) {
                thumbnail = cached
                return
            }
            let targetPath = path
            let maxPx = max(width, height) * 2.5
            let decoded = await Task.detached(priority: .userInitiated) {
                ThumbnailImageCache.decodeThumbnail(atPath: targetPath, maxPixelSize: maxPx)
            }.value
            if let decoded {
                ThumbnailImageCache.shared.setImage(decoded, for: targetPath)
                thumbnail = decoded
            }
        }
    }
}

private struct InteractivePopEnabler: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> PopEnablerController {
        PopEnablerController()
    }

    func updateUIViewController(_ uiViewController: PopEnablerController, context: Context) {}

    final class PopEnablerController: UIViewController {
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            navigationController?.interactivePopGestureRecognizer?.isEnabled = true
            navigationController?.interactivePopGestureRecognizer?.delegate = nil
        }
    }
}

private struct CropSheetLoaderView: View {
    let avrPath: String?
    let docPath: String?
    let fallbackImage: UIImage?
    let initialNormalizedRect: NormalizedCounterRect?
    let onRecognized: (String, NormalizedCounterRect) -> Void
    let onCancel: () -> Void

    @State private var loadedImage: UIImage?
    @State private var didAttemptLoad = false

    var body: some View {
        Group {
            if let img = loadedImage {
                CounterCropSheet(
                    image: img,
                    initialNormalizedRect: initialNormalizedRect,
                    onRecognized: onRecognized,
                    onCancel: onCancel
                )
            } else if didAttemptLoad {
                VStack(spacing: 12) {
                    Text("Не удалось загрузить изображение для выделения области")
                        .font(.subheadline)
                        .foregroundColor(IntraColors.textSecondary)
                        .multilineTextAlignment(.center)
                    Button("Закрыть", action: onCancel)
                        .buttonStyle(.borderedProminent)
                }
                .padding(24)
            } else {
                ProgressView("Загрузка изображения...")
                    .padding(24)
            }
        }
        .task(id: "\(avrPath ?? "")|\(docPath ?? "")") {
            let candidatePath = avrPath ?? docPath
            if let path = candidatePath {
                let ui = await Task.detached(priority: .userInitiated) {
                    UIImage(contentsOfFile: path)
                }.value
                loadedImage = ui ?? fallbackImage
            } else {
                loadedImage = fallbackImage
            }
            didAttemptLoad = true
        }
    }
}

struct PhotoTypeCountdownButton: View {
    let createdAtEpochMs: Int64
    let onTap: () -> Void

    @State private var nowEpochMs: Int64 = Int64(Date().timeIntervalSince1970 * 1000)

    var body: some View {
        let canChange = PhotoDocumentTypeLock.canChangeType(createdAtEpochMs: createdAtEpochMs, nowEpochMs: nowEpochMs)
        Group {
            if canChange {
                Button(action: onTap) {
                    Text("Сменить (\(PhotoDocumentTypeLock.formatRemainingMmSs(createdAtEpochMs: createdAtEpochMs, nowEpochMs: nowEpochMs)))")
                        .font(.caption2.bold())
                }
                .buttonStyle(.bordered)
            } else {
                Text("Зафиксировано")
                    .font(.caption2)
                    .foregroundColor(IntraColors.textTertiary)
            }
        }
        .task(id: createdAtEpochMs) {
            while !Task.isCancelled && PhotoDocumentTypeLock.canChangeType(createdAtEpochMs: createdAtEpochMs, nowEpochMs: nowEpochMs) {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if Task.isCancelled { break }
                nowEpochMs = Int64(Date().timeIntervalSince1970 * 1000)
            }
        }
    }
}
