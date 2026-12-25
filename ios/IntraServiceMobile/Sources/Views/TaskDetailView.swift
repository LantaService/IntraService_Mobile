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

    private struct CachedServerOcrResult {
        let snapshots: [DocumentOcrSnapshot]
        let cropImage: UIImage?
    }

    @MainActor private static var serverOcrCache: [String: CachedServerOcrResult] = [:]
    @MainActor private static var ocrTemplatesCache: [String: [OcrLayoutTemplate]] = [:]

    @MainActor static func clearStaticCaches() {
        serverOcrCache.removeAll()
        ocrTemplatesCache.removeAll()
        ThumbnailImageCache.shared.clear()
    }

    private enum DetailFocusField: Hashable {
        case comment
        case partNumber(String)
        case partUt(String)
        case partQty(String)
    }

    @FocusState private var focusedField: DetailFocusField?

    @State private var detail: TicketDetail?
    @State private var isLoading = true
    @State private var loadError: String?

    @State private var markAsRepaired = false
    @State private var commentText = ""
    @State private var pendingPhotos: [PendingPhoto] = []
    @State private var counterValue = ""
    @State private var counterSourceLabel = ""
    @State private var colorCounterValue = ""
    @State private var showColorCounter = false
    @State private var detectedCounterRoi: NormalizedCounterRect?
    @State private var serialNumber = ""
    @State private var counterEditedByUser = false
    @State private var colorCounterEditedByUser = false
    @State private var serialEditedByUser = false
    @State private var serverOcrSignature = ""
    @State private var isServerOcrRunning = false
    @State private var serverOcrCropImage: UIImage? = nil
    @State private var ocrSnapshotsByKey: [String: DocumentOcrSnapshot] = [:]
    @State private var ocrTemplates: [OcrLayoutTemplate] = []
    @State private var ocrAttemptedNoCounter = false
    @State private var noAccess = false
    @State private var postponeDeadline = false
    @State private var geoSnapshot: GeoAddressSnapshot?

    @State private var partItems: [TicketPartItemRow] = [TicketPartItemRow()]
    @State private var isPartsExpanded = false
    @State private var partsEdited = false
    @State private var isWarehouseExpanded = true
    @State private var otherWarehouse = false
    @State private var selectedWarehouseOption: TaskTypeComboBoxOption?
    @State private var warehouseSelectionState = WarehouseSelectionState()
    @State private var warehouseAutoSelected = false
    @State private var warehouseManualOverride = false
    @State private var showWarehousePicker = false
    @State private var warehouseSearch = ""

    @State private var isInfoExpanded = true
    @State private var isStatusExpanded = true
    @State private var isDocsExpanded = true
    @State private var isHistoryExpanded = false
    @State private var isGeoExpanded = false
    @State private var isTransitioningStatus = false
    @State private var pendingTransitionTarget: AvailableStatusTransition?
    private enum StatusCheckIconKind: Equatable {
        case avr
        case testList
        case counter
        case parts
    }

    private enum StatusIconTone {
        case gray
        case green
        case blue
        case error
    }

    @State private var isSaving = false
    @State private var actionError: String?
    @State private var activeStatusTooltip: StatusCheckIconKind? = nil

    // Modals & pickers
    @State private var showDocScanner = false
    @State private var showFallbackCamera = false
    @State private var showPhotoPicker = false
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var preselectedDocType: PhotoDocumentType?
    @State private var capturedRawImage: UIImage?
    @State private var showReviewSheet = false

    @State private var showManualCounterAlert = false
    @State private var manualCounterDraft = ""
    @State private var showManualColorCounterAlert = false
    @State private var manualColorCounterDraft = ""
    @State private var showCropSheet = false
    @State private var showSerialScanner = false
    @State private var showManualSerialAlert = false
    @State private var manualSerialDraft = ""
    @State private var previewImage: UIImage?
    @State private var showPreviewSheet = false



    private var hasChanges: Bool {
        let initialWh = detail?.customFieldsMeta.warehouseField.flatMap {
            detail?.customFieldsMeta.initialFieldValues[$0.id]
        } ?? ""
        let whChanged = warehouseManualOverride ||
            (warehouseAutoSelected && selectedWarehouseOption != nil && initialWh.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        return !pendingPhotos.isEmpty ||
            !commentText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
            markAsRepaired ||
            noAccess ||
            postponeDeadline ||
            partsEdited ||
            whChanged ||
            TaskSaveValidator.isValidCounter(counterValue) ||
            TaskSaveValidator.isValidCounter(colorCounterValue) ||
            !serialNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func isSkipTestListAndCounter(_ d: TicketDetail?) -> Bool {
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
        .navigationBarHidden(true)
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
            let avrPath = pendingPhotos.first(where: { $0.documentType == .avr })?.fileURL.path
            let docPath = pendingPhotos.first(where: { $0.documentType == .testList || $0.documentType == .configList })?.fileURL.path
            CropSheetLoaderView(
                avrPath: avrPath,
                docPath: docPath,
                fallbackImage: serverOcrCropImage,
                initialNormalizedRect: detectedCounterRoi,
                onRecognized: { digits in
                    counterEditedByUser = true
                    counterValue = digits
                    counterSourceLabel = "CROP"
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
                    .frame(width: 36, height: 36)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
            VStack(alignment: .leading, spacing: 2) {
                Text("Заявка #\(taskId)").font(.headline).foregroundColor(.white)
                Text(detail?.statusName ?? "Загрузка...").font(.caption).foregroundColor(.white.opacity(0.9))
            }
            Spacer()
            Button {
                Task { await loadDetailAsync(forceRefresh: true) }
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.body.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(width: 36, height: 36)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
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
                        Text("Попыток: \(q.attemptCount). \(q.lastError ?? "")")
                            .font(.caption)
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
                                if let uid = repository.currentSession?.userId {
                                    OfflineStore.shared.removeOutboxEntry(userId: uid, taskId: taskId)
                                    repository.refreshOutboxState()
                                    markAsRepaired = false
                                    noAccess = false
                                }
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.warningTint)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                }

                ticketInfoCard(d)
                postponeDeadlineCard()
                attachmentsCard(d)
                partsItemsCard()
                warehouseSelectorCard(d)
                if d.canComment {
                    commentCard(d)
                }
            }
            .padding(14)
            .padding(.bottom, 130)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func postponeDeadlineCard() -> some View {
        Button {
            guard !isSaving else { return }
            postponeDeadline.toggle()
            actionError = nil
        } label: {
            HStack(spacing: 10) {
                Image(systemName: postponeDeadline ? "checkmark.square.fill" : "square")
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundColor(Color(hex: 0xD97706))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Перенос срока")
                        .font(.subheadline.bold())
                        .foregroundColor(Color(hex: 0x78350F))
                    Text("Статус СПВ (требуется АВР)")
                        .font(.caption.weight(.semibold))
                        .foregroundColor(Color(hex: 0xB45309))
                }
                Spacer()
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(postponeDeadline ? Color(hex: 0xFEF3C7) : Color(hex: 0xFFFBEB))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(
                RoundedRectangle(cornerRadius: 14)
                    .stroke(postponeDeadline ? Color(hex: 0xD97706) : Color(hex: 0xF59E0B), lineWidth: postponeDeadline ? 1.5 : 1)
            )
        }
        .buttonStyle(.plain)
        .disabled(isSaving)
    }

    private func ticketInfoCard(_ d: TicketDetail) -> some View {
        let cf = d.customFieldsMeta
        let resolvedAddress = cf.fullAddress.isEmpty ? d.addressText : cf.fullAddress
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                isInfoExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "info.circle.fill").foregroundColor(IntraColors.brandPrimary)
                    Text(isInfoExpanded ? "Информация о заявке" : (cf.clientName.isEmpty ? d.name : cf.clientName))
                        .font(.headline)
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(1)
                    Spacer()
                    Image(systemName: isInfoExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isInfoExpanded {
                HStack {
                    IntraPill(text: d.statusName)
                }
                Divider()
                kvRowAlways("Клиент", cf.clientName.isEmpty ? "Не указан" : cf.clientName)
                kvRowAlways(
                    "Срок",
                    d.deadlineText.isEmpty ? "Не указан" : d.deadlineText,
                    highlightRed: d.isOverdue && !d.isCurrentlyRepaired
                )
                if !resolvedAddress.isEmpty {
                    VStack(spacing: 6) {
                        HStack(alignment: .top, spacing: 10) {
                            Text("Адрес")
                                .font(.caption.weight(.bold))
                                .foregroundColor(IntraColors.textPrimary)
                                .frame(width: 148, alignment: .leading)
                            VStack(alignment: .leading, spacing: 6) {
                                Text(resolvedAddress)
                                    .font(.caption)
                                    .foregroundColor(IntraColors.textPrimary)
                                    .multilineTextAlignment(.leading)
                                Button("На карте") {
                                    let enc = resolvedAddress.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
                                    if let url = URL(string: "http://maps.apple.com/?q=\(enc)") {
                                        UIApplication.shared.open(url)
                                    }
                                }
                                .font(.caption.bold())
                                .buttonStyle(.bordered)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        Divider().opacity(0.45)
                    }
                } else {
                    kvRowAlways("Адрес", "Не указан")
                }
                kvRowAlways("Модель аппарата", cf.deviceModel.isEmpty ? "Не указана" : cf.deviceModel)
                kvRowAlways("Серийный номер аппарата", cf.deviceSerial.isEmpty ? "Не указан" : cf.deviceSerial)
                kvRowAlways("Что сделать", cf.whatToDo.isEmpty ? "Не указано" : cf.whatToDo)
                kvRowAlways("Контактное лицо", cf.contactName.isEmpty ? "Не указано" : cf.contactName)
                if !cf.contactPhone.isEmpty {
                    HStack(alignment: .center, spacing: 10) {
                        Text("Телефон контактного лица")
                            .font(.caption.weight(.bold))
                            .foregroundColor(IntraColors.textPrimary)
                            .frame(width: 148, alignment: .leading)
                        Button {
                            let clean = cf.contactPhone.filter { $0.isNumber || $0 == "+" }
                            if let url = URL(string: "tel:\(clean)") {
                                UIApplication.shared.open(url)
                            }
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "phone.fill").font(.caption)
                                Text(cf.contactPhone).font(.caption.weight(.semibold))
                            }
                            .foregroundColor(IntraColors.brandPrimary)
                        }
                        .buttonStyle(.plain)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                } else {
                    kvRowAlways("Телефон контактного лица", "Не указан")
                }
            }
        }
        .intraCard(borderColor: (d.isOverdue && !d.isCurrentlyRepaired) ? IntraColors.errorRed.opacity(0.6) : IntraColors.subtleBorder)
    }

    private func kvRowAlways(_ key: String, _ value: String, highlightRed: Bool = false) -> some View {
        VStack(spacing: 6) {
            HStack(alignment: .top, spacing: 10) {
                Text(key)
                    .font(.caption.weight(.bold))
                    .foregroundColor(IntraColors.textPrimary)
                    .frame(width: 148, alignment: .leading)
                Text(value)
                    .font(.caption.weight(highlightRed ? .bold : .regular))
                    .foregroundColor(highlightRed ? IntraColors.errorRed : IntraColors.textPrimary)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Divider().opacity(0.45)
        }
    }

    private func statusTransitionNoticeCard(_ d: TicketDetail) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if d.isCurrentlyRepaired {
                Text("Статус «\(d.statusName)» уже установлен")
                    .font(.subheadline.weight(.medium))
                    .foregroundColor(IntraColors.emeraldDeep)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.emeraldTint)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    if let reason = d.repairedUnavailableReason, !reason.isEmpty {
                        Text(reason).font(.caption.bold())
                    }
                    if !d.availableTransitions.isEmpty {
                        Text("Переведите заявку в «В работе» или «Направлен СИ», чтобы открыть статус «Починил»:")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                        ForEach(d.availableTransitions) { st in
                            Button {
                                pendingTransitionTarget = st
                            } label: {
                                Text(isTransitioningStatus ? "Перевод..." : "Перевести в «\(st.name)»")
                                    .font(.caption.bold())
                            }
                            .buttonStyle(.bordered)
                            .disabled(isTransitioningStatus || isSaving)
                        }
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IntraColors.warningTint)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
        }
        .intraCard()
    }

    private func commentCard(_ d: TicketDetail) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "text.bubble.fill").foregroundColor(IntraColors.brandPrimary)
                Text(!d.isCurrentlyRepaired && d.isCommentRequiredForRepaired ? "Комментарий к заявке (обязательно)" : "Комментарий к заявке (необязательно)")
                    .font(.headline)
                    .foregroundColor(IntraColors.textPrimary)
            }
            TextEditor(text: $commentText)
                .focused($focusedField, equals: .comment)
                .frame(minHeight: 74)
                .padding(6)
                .background(IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntraColors.subtleBorder))
        }
        .intraCard()
    }

    private func warehouseSelectorCard(_ d: TicketDetail) -> some View {
        let meta = d.customFieldsMeta
        let wf = meta.warehouseField
        let badgeText: String = {
            if let sel = selectedWarehouseOption {
                return warehouseAutoSelected && !warehouseManualOverride ? "Автоподбор" : sel.name
            }
            return "Не выбран"
        }()
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                isWarehouseExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "shippingbox").foregroundColor(IntraColors.brandPrimary)
                    Text("Склад (Инженер ОТС)").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    IntraPill(
                        text: badgeText.count > 22 ? String(badgeText.prefix(20)) + "..." : badgeText,
                        fg: selectedWarehouseOption != nil ? IntraColors.emeraldDeep : IntraColors.textSecondary,
                        bg: selectedWarehouseOption != nil ? IntraColors.emeraldTint : IntraColors.backgroundIce
                    )
                    Image(systemName: isWarehouseExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isWarehouseExpanded {
                Button {
                    applyWarehouseFilterChange(!otherWarehouse, meta: meta)
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: otherWarehouse ? "checkmark.square.fill" : "square")
                            .font(.title3)
                            .foregroundColor(otherWarehouse ? IntraColors.brandPrimary : IntraColors.textSecondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Другой склад")
                                .font(.subheadline.weight(.semibold))
                                .foregroundColor(IntraColors.textPrimary)
                            Text("Разблокировать выбор из всех складов в Интре")
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        Spacer()
                    }
                    .padding(10)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntraColors.subtleBorder))
                }
                .buttonStyle(.plain)

                if wf != nil && !warehouseSelectionState.visibleOptions.isEmpty {
                    Button {
                        warehouseSearch = ""
                        showWarehousePicker = true
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Выбранный склад")
                                    .font(.caption2)
                                    .foregroundColor(IntraColors.textTertiary)
                                Text(selectedWarehouseOption?.name ?? "Выберите склад из списка...")
                                    .font(.subheadline)
                                    .foregroundColor(selectedWarehouseOption != nil ? IntraColors.textPrimary : IntraColors.textSecondary)
                                    .multilineTextAlignment(.leading)
                            }
                            Spacer()
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        .padding(12)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntraColors.subtleBorder))
                    }
                    .buttonStyle(.plain)

                    let hint: String = {
                        if otherWarehouse {
                            return "Показаны все доступные склады в Интре (\(warehouseSelectionState.visibleOptions.count))."
                        }
                        if warehouseAutoSelected && !warehouseManualOverride {
                            return "Склад определён автоматически по ФИО инженера."
                        }
                        if warehouseSelectionState.usingGeneralFallback {
                            return "Именной склад не найден - показаны общие склады без привязки к ФИО."
                        }
                        if warehouseSelectionState.visibleOptions.count > 1 {
                            return "Найдено несколько складов по вашему ФИО - выберите нужный из списка."
                        }
                        return "Доступно складов: \(warehouseSelectionState.visibleOptions.count)."
                    }()
                    Text(hint)
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                } else {
                    Text(wf == nil
                        ? "Поле «Инженер ОТС» не передано сервером для этого типа заявки."
                        : "Список складов для поля «Инженер ОТС» пуст.")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
        }
        .intraCard()
    }

    private func partsItemsCard() -> some View {
        let filledCount = partItems.filter { !$0.isBlankRow }.count
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                isPartsExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "wrench.and.screwdriver").foregroundColor(IntraColors.brandPrimary)
                    Text("Товары заявки").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    IntraPill(
                        text: filledCount > 0 ? "\(filledCount) шт." : "1 стр.",
                        fg: filledCount > 0 ? IntraColors.brandPrimary : IntraColors.textSecondary,
                        bg: filledCount > 0 ? IntraColors.skyTint : IntraColors.backgroundIce
                    )
                    Image(systemName: isPartsExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isPartsExpanded {
                VStack(spacing: 10) {
                    ForEach(Array(partItems.enumerated()), id: \.element.id) { idx, row in
                        let incompleteRow = row.isIncompleteRow
                        let missingPartNumber = incompleteRow && row.partNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        let missingUt = incompleteRow && row.ut.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        let missingQty = incompleteRow && !row.isQuantityPositive
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("Строка \(idx + 1)")
                                    .font(.caption.bold())
                                    .foregroundColor(incompleteRow ? IntraColors.errorRed : IntraColors.textSecondary)
                                Spacer()
                                Button {
                                    partsEdited = true
                                    if partItems.count > 1 {
                                        partItems.remove(at: idx)
                                    } else {
                                        partItems[0] = TicketPartItemRow()
                                    }
                                } label: {
                                    Text("Удалить")
                                        .font(.caption.weight(.semibold))
                                        .foregroundColor(IntraColors.errorRed)
                                }
                                .buttonStyle(.plain)
                            }

                            VStack(alignment: .leading, spacing: 4) {
                                Text("Парт-номер (артикул) *")
                                    .font(.caption2)
                                    .foregroundColor(missingPartNumber ? IntraColors.errorRed : IntraColors.textSecondary)
                                TextField("Например: TK-1170 / 106R02773", text: Binding(
                                    get: { partItems.indices.contains(idx) ? partItems[idx].partNumber : "" },
                                    set: { val in
                                        guard partItems.indices.contains(idx) else { return }
                                        partItems[idx].partNumber = val
                                        partsEdited = true
                                    }
                                ))
                                .focused($focusedField, equals: .partNumber(row.id))
                                .textFieldStyle(.roundedBorder)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(missingPartNumber ? IntraColors.errorRed : Color.clear, lineWidth: 1)
                                )
                            }

                            HStack(spacing: 8) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("УТ *")
                                        .font(.caption2)
                                        .foregroundColor(missingUt ? IntraColors.errorRed : IntraColors.textSecondary)
                                    TextField("УТ", text: Binding(
                                        get: { partItems.indices.contains(idx) ? partItems[idx].ut : "" },
                                        set: { val in
                                            guard partItems.indices.contains(idx) else { return }
                                            partItems[idx].ut = val
                                            partsEdited = true
                                        }
                                    ))
                                    .focused($focusedField, equals: .partUt(row.id))
                                    .textFieldStyle(.roundedBorder)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 6)
                                            .stroke(missingUt ? IntraColors.errorRed : Color.clear, lineWidth: 1)
                                    )
                                }

                                VStack(alignment: .leading, spacing: 4) {
                                    Text("Количество *")
                                        .font(.caption2)
                                        .foregroundColor(missingQty ? IntraColors.errorRed : IntraColors.textSecondary)
                                    TextField("1", text: Binding(
                                        get: { partItems.indices.contains(idx) ? partItems[idx].quantity : "" },
                                        set: { val in
                                            guard partItems.indices.contains(idx) else { return }
                                            partItems[idx].quantity = val
                                            partsEdited = true
                                        }
                                    ))
                                    .focused($focusedField, equals: .partQty(row.id))
                                    .keyboardType(.numbersAndPunctuation)
                                    .textFieldStyle(.roundedBorder)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 6)
                                            .stroke(missingQty ? IntraColors.errorRed : Color.clear, lineWidth: 1)
                                    )
                                }
                                .frame(width: 110)
                            }

                            if incompleteRow {
                                Text("Заполните все 3 поля: Парт-номер (артикул), УТ и Количество (> 0)")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundColor(IntraColors.errorRed)
                            }
                        }
                        .padding(10)
                        .background(incompleteRow ? IntraColors.errorRed.opacity(0.06) : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(incompleteRow ? IntraColors.errorRed : IntraColors.subtleBorder)
                        )
                    }

                    Button {
                        partItems.append(TicketPartItemRow())
                        partsEdited = true
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "plus.circle.fill")
                            Text("Добавить строку")
                        }
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                    }
                    .buttonStyle(.bordered)

                    Text("Чтобы записать товары и склад, нажмите «Починил» внизу карточки заявки.")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
        }
        .intraCard()
    }

    private var warehousePickerSheet: some View {
        let q = warehouseSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let filtered = warehouseSelectionState.visibleOptions.filter {
            q.isEmpty || $0.name.lowercased().contains(q)
        }
        return NavigationStack {
            VStack(spacing: 0) {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundColor(IntraColors.textTertiary)
                    TextField("Поиск склада...", text: $warehouseSearch)
                        .textInputAutocapitalization(.never)
                }
                .padding(10)
                .background(IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .padding(12)

                List {
                    Button {
                        selectedWarehouseOption = nil
                        warehouseManualOverride = true
                        warehouseAutoSelected = false
                        showWarehousePicker = false
                    } label: {
                        HStack {
                            Text("Не выбрано")
                                .foregroundColor(IntraColors.textSecondary)
                            Spacer()
                            if selectedWarehouseOption == nil {
                                Image(systemName: "checkmark").foregroundColor(IntraColors.brandPrimary)
                            }
                        }
                    }

                    ForEach(filtered) { opt in
                        Button {
                            selectedWarehouseOption = opt
                            warehouseManualOverride = true
                            warehouseAutoSelected = false
                            showWarehousePicker = false
                        } label: {
                            HStack {
                                Text(opt.name)
                                    .foregroundColor(IntraColors.textPrimary)
                                    .multilineTextAlignment(.leading)
                                Spacer()
                                if selectedWarehouseOption?.id == opt.id {
                                    Image(systemName: "checkmark").foregroundColor(IntraColors.brandPrimary)
                                }
                            }
                        }
                    }
                }
                .listStyle(.plain)
            }
            .navigationTitle("Выбор склада (Инженер ОТС)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Закрыть") { showWarehousePicker = false }
                }
            }
        }
    }

    private func attachmentsCard(_ d: TicketDetail) -> some View {
        let otherAtts = d.attachments.filter { PhotoDocumentTypeLock.detectTypeFromFileName($0.name) == nil }
        return VStack(alignment: .leading, spacing: 12) {
            Button {
                isDocsExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "paperclip").foregroundColor(IntraColors.brandPrimary)
                    Text("Документы и фотоотчёт").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    IntraPill(text: "\(pendingPhotos.count + d.attachments.count)", fg: IntraColors.textSecondary, bg: IntraColors.backgroundIce)
                    Image(systemName: isDocsExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isDocsExpanded {
                let skipTestListAndCounter = isSkipTestListAndCounter(d)

                Button {
                    noAccess.toggle()
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: noAccess ? "checkmark.square.fill" : "square")
                            .font(.title3)
                            .foregroundColor(noAccess ? IntraColors.brandPrimary : IntraColors.textSecondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Нет доступа")
                                .font(.subheadline.weight(.semibold))
                                .foregroundColor(IntraColors.textPrimary)
                            Text("Тест-лист и счётчик не обязательны (АВР остаётся)")
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        Spacer()
                    }
                    .padding(10)
                    .background(noAccess ? IntraColors.skyTint : IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(noAccess ? IntraColors.brandPrimary.opacity(0.45) : IntraColors.subtleBorder, lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)

                if d.canAttachFiles {
                    HStack(spacing: 8) {
                        Button {
                            openCapture(for: nil)
                        } label: {
                            Label("Сделать фото", systemImage: "camera.fill").frame(maxWidth: .infinity).frame(height: 44)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(IntraColors.brandPrimary)

                        Button {
                            preselectedDocType = nil
                            showPhotoPicker = true
                        } label: {
                            Label("Галерея", systemImage: "photo").frame(maxWidth: .infinity).frame(height: 44)
                        }
                        .buttonStyle(.bordered)
                    }
                }

                ForEach([PhotoDocumentType.testList, PhotoDocumentType.configList, PhotoDocumentType.avr]) { dt in
                    photoCategoryBox(dt, detail: d, skipTestListAndCounter: skipTestListAndCounter)
                }

                if !otherAtts.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Прочие вложения в заявке (\(otherAtts.count))").font(.caption.bold())
                        ForEach(otherAtts) { att in
                            Button {
                                openServerAttachment(att)
                            } label: {
                                Label(att.name, systemImage: "paperclip").font(.caption)
                            }
                        }
                    }
                }
            }
        }
        .intraCard()
    }

    private func photoCategoryBox(_ dt: PhotoDocumentType, detail: TicketDetail, skipTestListAndCounter: Bool) -> some View {
        let ofType = pendingPhotos.filter { $0.documentType == dt }
        let serverOfType = detail.attachments.filter { PhotoDocumentTypeLock.detectTypeFromFileName($0.name) == dt }
        let hasAny = !ofType.isEmpty || !serverOfType.isEmpty
        let dtRequired = dt.isRequired && !(dt == .testList && skipTestListAndCounter)

        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(dt.shortTitle).font(.subheadline.bold())
                        if hasAny {
                            IntraPill(text: "Приложено: \(ofType.count + serverOfType.count)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                        } else if dtRequired {
                            IntraPill(text: "Обязательно", fg: IntraColors.warningAmber, bg: IntraColors.warningTint)
                        } else {
                            IntraPill(text: "Необязательно", fg: IntraColors.textSecondary, bg: IntraColors.backgroundIce)
                        }
                    }
                    Text(dt == .testList && skipTestListAndCounter ? "Необязательно для этой заявки" : dt.descriptionText)
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                }
                Spacer()
                if detail.canAttachFiles {
                    Button {
                        openCapture(for: dt)
                    } label: {
                        Text(dt.captureButtonLabel).font(.caption.bold())
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(dtRequired ? IntraColors.emeraldSuccess : IntraColors.brandPrimary)
                }
            }

            if !ofType.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(ofType) { p in
                            VStack(spacing: 6) {
                                ZStack(alignment: .topTrailing) {
                                    LocalPhotoThumbnailView(path: p.fileURL.path, width: 112, height: 104) {
                                        Task.detached(priority: .userInitiated) {
                                            let full = UIImage(contentsOfFile: p.fileURL.path)
                                            if let full {
                                                await MainActor.run {
                                                    previewImage = full
                                                    showPreviewSheet = true
                                                }
                                            }
                                        }
                                    }
                                    Button {
                                        OfflineStore.shared.removeTempUploadFile(at: p.fileURL)
                                        pendingPhotos.removeAll { $0.id == p.id }
                                        ocrSnapshotsByKey.removeValue(forKey: p.id)
                                        reconcileDocumentOcrFields()
                                    } label: {
                                        Image(systemName: "xmark.circle.fill")
                                            .foregroundColor(IntraColors.errorRed)
                                            .background(Color.white.clipShape(Circle()))
                                    }
                                    .padding(4)
                                }
                                PhotoTypeCountdownButton(createdAtEpochMs: p.createdAtEpochMs) {
                                    cyclePhotoType(photoId: p.id)
                                }
                            }
                            .padding(6)
                            .background(Color.white)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntraColors.subtleBorder))
                        }
                    }
                }
            }

            ForEach(serverOfType) { att in
                Button {
                    openServerAttachment(att)
                } label: {
                    IntraPill(text: "На сервере: \(att.name)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                }
            }

            if dt == .avr {
                let hasAnyCropPhoto = !ofType.isEmpty ||
                    pendingPhotos.contains(where: { $0.documentType == .testList || $0.documentType == .configList }) ||
                    serverOcrCropImage != nil
                avrCounterBanner(hasAvrPhoto: hasAnyCropPhoto, isOptional: skipTestListAndCounter)
                if showColorCounter {
                    avrColorCounterBanner()
                } else {
                    Button {
                        showColorCounter = true
                        manualColorCounterDraft = ""
                        showManualColorCounterAlert = true
                    } label: {
                        Label("Добавить цветной счётчик", systemImage: "plus.circle")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                    }
                    .buttonStyle(.bordered)
                    .tint(IntraColors.brandPrimary)
                    .disabled(isSaving)
                }
                avrSerialBanner(expectedSerial: detail.customFieldsMeta.deviceSerial)
            }
        }
        .padding(12)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(IntraColors.subtleBorder))
    }

    private func avrCounterBanner(hasAvrPhoto: Bool, isOptional: Bool) -> some View {
        let valid = TaskSaveValidator.isValidCounter(counterValue)
        let neutralBg = valid ? IntraColors.emeraldTint : (isOptional ? Color.white : IntraColors.warningTint)
        let subtitle: String = {
            if isServerOcrRunning && !valid {
                return "Распознаём счётчик и S/N по документам..."
            }
            if valid {
                switch counterSourceLabel {
                case "SERVER_FIELD": return "Загружен из заявки"
                case "AUTO_TEST_LIST": return "Распознан по тест-листу"
                case "AUTO_CONFIG_LIST": return "Распознан по листу конфигурации"
                case "AUTO_AVR", "AUTO": return "Распознан по АВР"
                case "CROP": return "Распознан по выделенной области"
                default: return "Указано инженером"
                }
            }
            if isOptional { return "Необязательно (нет доступа)" }
            return ocrAttemptedNoCounter
                ? "Не распознан по тест-листу, ЛК и АВР - введите вручную"
                : "Проверка: Тест-лист -> Лист конфигурации -> АВР (или вручную)"
        }()
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(showColorCounter ? "Чёрно-белый счётчик" : "Счётчик копий")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textSecondary)
                Text(valid ? IntraDomainLogic.groupThousands(counterValue) : (isOptional ? "Не требуется" : "Не распознан"))
                    .font(.title3.bold())
                    .lineLimit(1)
                    .foregroundColor(IntraColors.textPrimary)
                Text(subtitle)
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 6) {
                Button(valid ? "Изменить" : "Ввести") {
                    manualCounterDraft = counterValue
                    showManualCounterAlert = true
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
                .fixedSize(horizontal: true, vertical: false)

                if hasAvrPhoto {
                    Button("Область") { showCropSheet = true }
                        .font(.caption.bold())
                        .buttonStyle(.bordered)
                        .fixedSize(horizontal: true, vertical: false)
                }
            }
        }
        .padding(10)
        .background(neutralBg)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func avrColorCounterBanner() -> some View {
        let valid = TaskSaveValidator.isValidCounter(colorCounterValue)
        let neutralBg = valid ? IntraColors.emeraldTint : Color.white
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Цветной счётчик")
                    .font(.caption.bold())
                    .foregroundColor(valid ? IntraColors.emeraldDeep : IntraColors.brandPrimary)
                Text(valid ? IntraDomainLogic.groupThousands(colorCounterValue) : "Не указан")
                    .font(.title3.bold())
                    .lineLimit(1)
                    .foregroundColor(valid ? IntraColors.textPrimary : IntraColors.brandPrimary)
                Text(valid ? "Для цветного аппарата" : "Нажмите «Ввести» для указания")
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 6) {
                Button(valid ? "Изменить" : "Ввести") {
                    manualColorCounterDraft = colorCounterValue
                    showManualColorCounterAlert = true
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
                .fixedSize(horizontal: true, vertical: false)

                Button("Убрать", role: .destructive) {
                    showColorCounter = false
                    colorCounterValue = ""
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
                .fixedSize(horizontal: true, vertical: false)
            }
        }
        .padding(10)
        .background(neutralBg)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(valid ? IntraColors.emeraldSuccess.opacity(0.45) : IntraColors.brandPrimary.opacity(0.35), lineWidth: 1)
        )
    }

    private func avrSerialBanner(expectedSerial: String) -> some View {
        let hasSn = !serialNumber.trimmingCharacters(in: .whitespaces).isEmpty
        let expectedTrimmed = expectedSerial.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasExpected = !expectedTrimmed.isEmpty
        let isMatch = hasSn && hasExpected && IntraDomainLogic.serialMatchesTicket(scanned: serialNumber, expected: expectedTrimmed)
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Серийный номер (S/N)").font(.caption.bold()).foregroundColor(IntraColors.textSecondary)
                Spacer()
                Button("Сканировать") { showSerialScanner = true }.font(.caption.bold()).buttonStyle(.bordered)
                Button(hasSn ? "Изменить" : "Ввести") {
                    manualSerialDraft = serialNumber
                    showManualSerialAlert = true
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
            }
            Text(hasSn ? serialNumber : "Не указан")
                .font(.title3.bold())
                .lineLimit(1)
                .foregroundColor(IntraColors.textPrimary)
            if hasSn && hasExpected {
                IntraPill(
                    text: isMatch ? "Совпадает с заявкой" : "Не совпадает с заявкой (\(EquipmentScanParser.normalizePrinterSerial(expectedTrimmed)))",
                    fg: isMatch ? IntraColors.emeraldDeep : IntraColors.errorRed,
                    bg: isMatch ? IntraColors.emeraldTint : IntraColors.errorTint
                )
            }
            Text(hasSn ? "Считан с АВР / шильдика (O -> 0)" : "При необходимости отсканируйте шильдик или S/N")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)
        }
        .padding(10)
        .background(hasSn ? IntraColors.emeraldTint : Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntraColors.subtleBorder))
    }

    private func historyCard(_ d: TicketDetail) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                isHistoryExpanded.toggle()
            } label: {
                HStack {
                    Text("История (\(d.history.count))").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    Image(systemName: isHistoryExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isHistoryExpanded {
                ForEach(d.history) { h in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(h.editorName).font(.caption.bold())
                            Spacer()
                            Text(h.dateText).font(.caption2).foregroundColor(IntraColors.textTertiary)
                        }
                        if !h.statusName.isEmpty { IntraPill(text: h.statusName) }
                        if !h.comment.isEmpty { Text(h.comment).font(.caption) }
                        if !h.addedFiles.isEmpty {
                            Text("+ " + h.addedFiles.joined(separator: ", "))
                                .font(.caption2)
                                .foregroundColor(IntraColors.brandPrimary)
                        }
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
            }
        }
        .intraCard()
    }

    private func geolocationCard() -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Button {
                    isGeoExpanded.toggle()
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Геолокация на объекте").font(.headline).foregroundColor(IntraColors.textPrimary)
                            Text(locationService.isUpdating ? "Определение координат..." : (geoSnapshot?.fullAddress ?? "Нажмите для просмотра адреса"))
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                                .lineLimit(1)
                        }
                        Spacer()
                        Image(systemName: isGeoExpanded ? "chevron.up" : "chevron.down")
                            .foregroundColor(IntraColors.textSecondary)
                    }
                }
                .buttonStyle(.plain)

                Button {
                    Task { geoSnapshot = await locationService.captureFreshSnapshot() }
                } label: {
                    Image(systemName: "arrow.clockwise").font(.subheadline.bold())
                }
                .buttonStyle(.bordered)
            }

            if isGeoExpanded {
                if let g = geoSnapshot {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(g.placeName.isEmpty ? "Адрес объекта" : g.placeName).font(.caption.bold())
                        Text(g.fullAddress.isEmpty ? "Адрес не определён (координаты сохранены)" : g.fullAddress).font(.caption)
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.skyTint)
                    .clipShape(RoundedRectangle(cornerRadius: 12))

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        geoTile("Координаты", g.formatCoordinates())
                        geoTile("Точность", "±\(Int(g.accuracyMeters.rounded())) м - \(g.accuracyQualityLabel())")
                        geoTile("Время фиксации", g.capturedAtText)
                        geoTile("Подъезд / дом", [g.houseNumber, g.entrance.isEmpty ? "" : "подъезд \(g.entrance)"].filter { !$0.isEmpty }.joined(separator: ", "))
                    }
                    geoTile("Источник сигнала", g.sourceLabel + (g.geocoderProvider.isEmpty ? "" : " (\(g.geocoderProvider))"))
                } else {
                    Text("Геолокация ещё не получена").font(.caption).foregroundColor(IntraColors.textSecondary)
                }
            }
        }
        .intraCard()
    }

    private func geoTile(_ k: String, _ v: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(k).font(.caption2).foregroundColor(IntraColors.textTertiary)
            Text(v.isEmpty ? "Уточняется" : v).font(.caption.bold())
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IntraColors.backgroundIce)
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func bottomStickyBar(_ d: TicketDetail) -> some View {
        let skipTestListAndCounter = isSkipTestListAndCounter(d)
        let hasIncompleteParts = partItems.contains(where: \.isIncompleteRow)
        let readiness = TaskSaveValidator.evaluate(
            pendingPhotos: pendingPhotos,
            existingAttachments: d.attachments,
            counterValue: counterValue,
            hasChanges: hasChanges,
            skipTestListAndCounter: skipTestListAndCounter,
            requireRepaired: false,
            isRepairedSelected: true,
            hasIncompletePartRows: hasIncompleteParts
        )
        let avrTone: StatusIconTone = readiness.hasAvr ? .green : .gray
        let testTone: StatusIconTone = readiness.hasTestList ? .green : (readiness.skipTestListAndCounter ? .blue : .gray)
        let counterTone: StatusIconTone = readiness.hasValidCounter ? .green : (readiness.skipTestListAndCounter ? .blue : .gray)

        let tooltipInfo: (title: String, desc: String, tone: StatusIconTone)? = {
            switch activeStatusTooltip {
            case .avr:
                return ("АВР", readiness.hasAvr ? "Документ приложен" : "Не приложен (обязательно)", avrTone)
            case .testList:
                let desc = readiness.hasTestList
                    ? "Документ приложен"
                    : (readiness.skipTestListAndCounter
                        ? (postponeDeadline ? "Не требуется для СПВ (Перенос срока)" : "Не требуется (отмечено «Нет доступа»)")
                        : "Не приложен (обязательно)")
                return ("Тест-лист", desc, testTone)
            case .counter:
                let desc: String
                if readiness.hasValidCounter {
                    if TaskSaveValidator.isValidCounter(colorCounterValue) {
                        desc = "Указан: \(IntraDomainLogic.groupThousands(counterValue)) / \(IntraDomainLogic.groupThousands(colorCounterValue))"
                    } else {
                        desc = "Указан: \(IntraDomainLogic.groupThousands(counterValue))"
                    }
                } else if readiness.skipTestListAndCounter {
                    desc = postponeDeadline ? "Не требуется для СПВ (Перенос срока)" : "Не требуется (отмечено «Нет доступа»)"
                } else {
                    desc = "Не указан (обязательно)"
                }
                return ("Счётчик", desc, counterTone)
            case .parts:
                guard hasIncompleteParts else { return nil }
                return ("Товары", "Заполните все 3 поля: Парт-номер, УТ и Количество (> 0)", .error)
            case nil:
                return nil
            }
        }()

        let ctaTitle = postponeDeadline ? "СПВ" : "Починил"
        return VStack(spacing: 6) {
            if let actionError {
                let errContent = Text(actionError)
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.errorRed)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                ViewThatFits(in: .vertical) {
                    errContent
                    ScrollView(.vertical) {
                        errContent
                    }
                    .frame(maxHeight: 120)
                }
                .padding(8)
                .background(IntraColors.errorTint)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }

            if !isSaving, let tip = tooltipInfo {
                let dotColor = statusIconForeground(tip.tone)
                Button {
                    activeStatusTooltip = nil
                } label: {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(dotColor)
                            .frame(width: 9, height: 9)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(tip.title)
                                .font(.caption.bold())
                                .foregroundColor(IntraColors.textPrimary)
                            Text(tip.desc)
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                                .multilineTextAlignment(.leading)
                        }
                        Spacer()
                        Image(systemName: "xmark")
                            .font(.caption)
                            .foregroundColor(IntraColors.textTertiary)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(IntraColors.backgroundIce)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(dotColor.opacity(0.45), lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
            }

            if !isSaving {
                HStack(spacing: 8) {
                    statusCheckIconButton(systemName: "doc.text.fill", tone: avrTone, kind: .avr)
                    statusCheckIconButton(systemName: "checklist", tone: testTone, kind: .testList)
                    statusCheckIconButton(systemName: "gauge.medium", tone: counterTone, kind: .counter)
                    if hasIncompleteParts {
                        statusCheckIconButton(systemName: "shippingbox.fill", tone: .error, kind: .parts)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .center)
            }

            Button {
                saveTicket(d)
            } label: {
                HStack(spacing: 6) {
                    if !isSaving {
                        Image(systemName: postponeDeadline ? "clock.fill" : "checkmark.circle.fill")
                    }
                    Text(isSaving ? (postponeDeadline ? "Перевод в СПВ..." : "Сохранение...") : ctaTitle)
                        .font(.subheadline.bold())
                }
                .frame(maxWidth: .infinity)
                .frame(height: 40)
            }
            .buttonStyle(.borderedProminent)
            .tint(postponeDeadline ? Color(hex: 0xD97706) : IntraColors.emeraldSuccess)
            .disabled(!readiness.isReadyToSave || isSaving)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(.ultraThinMaterial)
        .overlay(Divider(), alignment: .top)
    }

    private func statusIconBackground(_ tone: StatusIconTone) -> Color {
        switch tone {
        case .green: return IntraColors.emeraldTint
        case .blue: return IntraColors.brandPrimary.opacity(0.14)
        case .error: return IntraColors.errorTint
        case .gray: return IntraColors.backgroundIce
        }
    }

    private func statusIconForeground(_ tone: StatusIconTone) -> Color {
        switch tone {
        case .green: return IntraColors.emeraldDeep
        case .blue: return IntraColors.brandPrimary
        case .error: return IntraColors.errorRed
        case .gray: return IntraColors.textTertiary
        }
    }

    private func statusCheckIconButton(systemName: String, tone: StatusIconTone, kind: StatusCheckIconKind) -> some View {
        let fg = statusIconForeground(tone)
        let bg = statusIconBackground(tone)
        let selected = activeStatusTooltip == kind
        return Button {
            activeStatusTooltip = selected ? nil : kind
        } label: {
            ZStack(alignment: .topTrailing) {
                Image(systemName: systemName)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundColor(fg)
                    .frame(width: 34, height: 34)
                    .background(bg)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(selected ? fg : (tone == .gray ? IntraColors.subtleBorder : fg.opacity(0.45)), lineWidth: selected ? 1.5 : 1)
                    )
                if tone != .gray {
                    Circle()
                        .fill(fg)
                        .frame(width: 5, height: 5)
                        .padding(3)
                }
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Actions

    private func loadDetailAsync(forceRefresh: Bool = false) async {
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
                markAsRepaired = queued.newStatusId != nil
                noAccess = queued.noAccess
                pendingPhotos = queued.photos.map { ref in
                    let url = OfflineStore.shared.outboxPhotoURL(taskId: taskId, fileName: ref.fileName)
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
            Task { await prefetchOcrTemplates(for: loaded.customFieldsMeta.deviceModel) }
            runServerAttachmentsOcrIfNeeded(for: loaded)
        } catch {
            loadError = error.localizedDescription
            isLoading = false
        }
    }

    private func openCapture(for docType: PhotoDocumentType?) {
        preselectedDocType = docType
        if VNDocumentCameraViewController.isSupported {
            showDocScanner = true
        } else {
            showFallbackCamera = true
        }
    }

    private func attachProcessedPhoto(_ image: UIImage, docType: PhotoDocumentType) {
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

    private func prefetchOcrTemplates(for rawModel: String) async {
        let model = rawModel.trimmingCharacters(in: .whitespacesAndNewlines)
        let cacheKey = model.lowercased().isEmpty ? "_generic_" : model.lowercased()
        let cached: [OcrLayoutTemplate]? = await MainActor.run { Self.ocrTemplatesCache[cacheKey] }
        if let cached, !cached.isEmpty {
            await MainActor.run { ocrTemplates = cached }
            return
        }
        let portalUrl = repository.getPortalBaseUrl()
        guard !portalUrl.isEmpty else { return }
        let loaded = await repository.portalClient.fetchOcrTemplates(
            baseUrl: portalUrl,
            telemetryKey: repository.getTelemetryKey(),
            printerModel: model
        )
        if !loaded.isEmpty {
            await MainActor.run {
                Self.ocrTemplatesCache[cacheKey] = loaded
                ocrTemplates = loaded
            }
        }
    }

    private func ensureOcrTemplatesLoaded() async -> [OcrLayoutTemplate] {
        let existing = await MainActor.run { ocrTemplates }
        if !existing.isEmpty { return existing }
        let model = await MainActor.run { detail?.customFieldsMeta.deviceModel ?? "" }
        await prefetchOcrTemplates(for: model)
        return await MainActor.run { ocrTemplates }
    }

    private func shouldScanDocumentForPriority(_ docType: PhotoDocumentType) -> Bool {
        if docType == .testList { return true }
        let resolved = DocumentOcrLayoutEngine.resolvePriorityFields(Array(ocrSnapshotsByKey.values))
        let myPrio = DocumentOcrLayoutEngine.priorityOf(docType)
        let bwNeed = !counterEditedByUser && (resolved.bwCounter == nil || DocumentOcrLayoutEngine.priorityOf(resolved.bwCounter!.0) > myPrio)
        let colorNeed = !colorCounterEditedByUser && (resolved.colorCounter == nil || DocumentOcrLayoutEngine.priorityOf(resolved.colorCounter!.0) > myPrio)
        let serialNeed = !serialEditedByUser && (resolved.serialNumber == nil || DocumentOcrLayoutEngine.priorityOf(resolved.serialNumber!.0) > myPrio)
        return bwNeed || colorNeed || serialNeed || docType == .avr
    }

    @MainActor
    private func reconcileDocumentOcrFields() {
        let resolved = DocumentOcrLayoutEngine.resolvePriorityFields(Array(ocrSnapshotsByKey.values))
        let anyScanned = !ocrSnapshotsByKey.isEmpty

        if !counterEditedByUser {
            if let bw = resolved.bwCounter {
                counterValue = bw.1.value
                counterSourceLabel = DocumentOcrLayoutEngine.sourceLabelKey(bw.0)
                if let box = bw.1.bbox { detectedCounterRoi = box }
            } else if let initBw = detail?.customFieldsMeta.initialBwCounter,
                      TaskSaveValidator.isValidCounter(TaskSaveValidator.normalizeCounterDigits(initBw)) {
                counterValue = TaskSaveValidator.normalizeCounterDigits(initBw)
                counterSourceLabel = "SERVER_FIELD"
            } else {
                counterValue = ""
                counterSourceLabel = ""
            }
        }
        ocrAttemptedNoCounter = anyScanned && counterValue.isEmpty

        if !colorCounterEditedByUser {
            if let col = resolved.colorCounter {
                colorCounterValue = col.1.value
                showColorCounter = true
            } else if let initCol = detail?.customFieldsMeta.initialColorCounter,
                      TaskSaveValidator.isValidCounter(TaskSaveValidator.normalizeCounterDigits(initCol)) {
                colorCounterValue = TaskSaveValidator.normalizeCounterDigits(initCol)
                showColorCounter = true
            } else {
                colorCounterValue = ""
            }
        }

        if !serialEditedByUser {
            if let sn = resolved.serialNumber {
                serialNumber = sn.1.value
            } else {
                serialNumber = ""
            }
        }
    }

    private func runDocumentOcr(on image: UIImage, photoKey: String, docType: PhotoDocumentType, promptManualIfMissing: Bool) {
        Task {
            let templates = await ensureOcrTemplatesLoaded()
            let res = await AvrVisionRecognizer.recognizeDocumentFull(image: image)
            let snap = DocumentOcrLayoutEngine.extractEnhancedFields(
                key: photoKey,
                normalizedBoxes: res.normalizedBoxes,
                clusteredLines: res.clusteredLines,
                baseCounter: res.counter,
                baseCounterBox: res.roi,
                baseSerial: res.serial?.serialNumber,
                docType: docType,
                templates: templates
            )
            await MainActor.run {
                if docType == .avr, let roi = res.roi {
                    detectedCounterRoi = roi
                }
                ocrSnapshotsByKey[photoKey] = snap
                reconcileDocumentOcrFields()
                if promptManualIfMissing && counterValue.isEmpty && !isSkipTestListAndCounter(detail) {
                    manualCounterDraft = ""
                    showManualCounterAlert = true
                }
            }
        }
    }

    private func cyclePhotoType(photoId: String) {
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

    private func openServerAttachment(_ att: TaskAttachment) {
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

    private func saveTicket(_ d: TicketDetail) {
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
                let learnedSnaps = await MainActor.run { Array(ocrSnapshotsByKey.values) }
                let learnedBw = await MainActor.run { counterValue }
                let learnedColor = await MainActor.run { colorCounterValue }
                let learnedSn = await MainActor.run { serialNumber }
                let learningItems = DocumentOcrLayoutEngine.buildLearningItemsOnSave(
                    snapshots: learnedSnaps,
                    finalBwCounter: learnedBw,
                    finalColorCounter: learnedColor,
                    finalSerial: learnedSn
                )
                if !learningItems.isEmpty {
                    let portalUrl = repository.getPortalBaseUrl()
                    let telKey = repository.getTelemetryKey()
                    let login = repository.currentSession?.login ?? ""
                    let model = d.customFieldsMeta.deviceModel
                    let tid = taskId
                    Task.detached(priority: .utility) {
                        await repository.portalClient.sendOcrLearningBatch(
                            baseUrl: portalUrl,
                            telemetryKey: telKey,
                            login: login,
                            ticketId: tid,
                            printerModel: model,
                            items: learningItems
                        )
                    }
                    let ck = model.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                    await MainActor.run {
                        Self.ocrTemplatesCache.removeValue(forKey: ck.isEmpty ? "_generic_" : ck)
                    }
                }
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
                        actionError = error.localizedDescription
                    }
                }
            }
        }
    }

    private func applyLoadedCustomFields(_ loaded: TicketDetail) {
        let meta = loaded.customFieldsMeta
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

    private func runServerAttachmentsOcrIfNeeded(for loaded: TicketDetail) {
        let needCounter = counterValue.isEmpty && !counterEditedByUser
        let needSerial = serialNumber.isEmpty && !serialEditedByUser
        guard needCounter || needSerial else { return }

        let priorityOrder: [PhotoDocumentType] = [.testList, .configList, .avr]
        var orderedDocs: [(PhotoDocumentType, TaskAttachment)] = []
        for dt in priorityOrder {
            for att in loaded.attachments where att.isImage && PhotoDocumentTypeLock.detectTypeFromFileName(att.name) == dt {
                orderedDocs.append((dt, att))
            }
        }
        guard !orderedDocs.isEmpty else { return }

        let sig = "\(loaded.id)|\(orderedDocs.map { $0.1.id }.joined(separator: ","))"
        if let cached = Self.serverOcrCache[sig] {
            serverOcrSignature = sig
            for snap in cached.snapshots {
                ocrSnapshotsByKey[snap.key] = snap
            }
            reconcileDocumentOcrFields()
            if serverOcrCropImage == nil, let crop = cached.cropImage {
                serverOcrCropImage = crop
            }
            return
        }
        guard serverOcrSignature != sig && !isServerOcrRunning else { return }
        serverOcrSignature = sig
        isServerOcrRunning = true

        Task {
            let templates = await ensureOcrTemplatesLoaded()
            var collectedSnaps: [DocumentOcrSnapshot] = []
            var foundCrop: UIImage? = nil
            defer {
                Task { @MainActor in
                    isServerOcrRunning = false
                }
            }
            for (dt, att) in orderedDocs {
                let shouldScan = await MainActor.run { shouldScanDocumentForPriority(dt) }
                if !shouldScan && foundCrop != nil { continue }

                guard let data = try? await repository.api.downloadTaskFile(fileId: att.id),
                      let img = UIImage(data: data) else { continue }

                if foundCrop == nil || dt == .avr {
                    foundCrop = img
                }
                await MainActor.run {
                    if serverOcrCropImage == nil || dt == .avr {
                        serverOcrCropImage = img
                    }
                }

                let res = await AvrVisionRecognizer.recognizeDocumentFull(image: img)
                let snap = DocumentOcrLayoutEngine.extractEnhancedFields(
                    key: "srv_\(att.id)",
                    normalizedBoxes: res.normalizedBoxes,
                    clusteredLines: res.clusteredLines,
                    baseCounter: res.counter,
                    baseCounterBox: res.roi,
                    baseSerial: res.serial?.serialNumber,
                    docType: dt,
                    templates: templates
                )
                collectedSnaps.append(snap)
                await MainActor.run {
                    ocrSnapshotsByKey[snap.key] = snap
                    reconcileDocumentOcrFields()
                }
            }
            if !collectedSnaps.isEmpty || foundCrop != nil {
                let cachedEntry = CachedServerOcrResult(
                    snapshots: collectedSnaps,
                    cropImage: foundCrop
                )
                await MainActor.run {
                    if Self.serverOcrCache.count >= 30, let firstKey = Self.serverOcrCache.keys.first {
                        Self.serverOcrCache.removeValue(forKey: firstKey)
                    }
                    Self.serverOcrCache[sig] = cachedEntry
                }
            }
        }
    }

    private func applyWarehouseFilterChange(_ newOther: Bool, meta: TicketCustomFieldsMeta) {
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

    private func transitionToStatus(_ target: AvailableStatusTransition) {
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
                    actionError = error.localizedDescription
                }
            }
        }
    }
}

private final class ThumbnailImageCache: @unchecked Sendable {
    static let shared = ThumbnailImageCache()
    private let cache = NSCache<NSString, UIImage>()

    private init() {
        cache.countLimit = 80
        cache.totalCostLimit = 24 * 1024 * 1024
    }

    func image(for path: String) -> UIImage? {
        cache.object(forKey: path as NSString)
    }

    func setImage(_ img: UIImage, for path: String) {
        let cost = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
        cache.setObject(img, forKey: path as NSString, cost: max(1, cost))
    }

    func clear() {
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

private struct LocalPhotoThumbnailView: View {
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

private struct CropSheetLoaderView: View {
    let avrPath: String?
    let docPath: String?
    let fallbackImage: UIImage?
    let initialNormalizedRect: NormalizedCounterRect?
    let onRecognized: (String) -> Void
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

private struct PhotoTypeCountdownButton: View {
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
