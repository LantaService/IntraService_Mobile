import SwiftUI
import UIKit

extension TaskDetailView {
    func effectivePrinterModel(for d: TicketDetail?) -> String {
        let chosen = selectedPrinterModel.trimmingCharacters(in: .whitespacesAndNewlines)
        if !chosen.isEmpty {
            return chosen
        }
        return (d?.customFieldsMeta.deviceModel ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func applySelectedPrinterModel(_ modelName: String) {
        let normalized = PrinterModelCatalog.normalizePrinterModel(modelName)
        selectedPrinterModel = normalized
        printerModelQuery = normalized
        isPrinterPickerExpanded = false
        guard !normalized.isEmpty else { return }
        Task {
            await prefetchOcrTemplates(for: normalized)
            let hasLocalPhotos = await MainActor.run { !pendingPhotos.isEmpty }
            if hasLocalPhotos {
                let snapshots = await MainActor.run { pendingPhotos }
                for p in snapshots where shouldScanDocumentForPriority(p.documentType) {
                    let path = p.fileURL.path
                    if let img = await Task.detached(priority: .userInitiated, operation: {
                        UIImage(contentsOfFile: path)
                    }).value {
                        await MainActor.run {
                            runDocumentOcr(
                                on: img,
                                photoKey: p.id,
                                docType: p.documentType,
                                promptManualIfMissing: false
                            )
                        }
                    }
                }
            } else if let cur = await MainActor.run(body: { detail }) {
                await MainActor.run {
                    serverOcrSignature = ""
                    runServerAttachmentsOcrIfNeeded(for: cur)
                }
            }
        }
    }

    func prefetchOcrTemplates(for rawModel: String) async {
        let model = PrinterModelCatalog.normalizePrinterModel(rawModel)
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

    func ensureOcrTemplatesLoaded() async -> [OcrLayoutTemplate] {
        let existing = await MainActor.run { ocrTemplates }
        if !existing.isEmpty { return existing }
        let model = await MainActor.run { effectivePrinterModel(for: detail) }
        await prefetchOcrTemplates(for: model)
        return await MainActor.run { ocrTemplates }
    }

    func shouldScanDocumentForPriority(_ docType: PhotoDocumentType) -> Bool {
        if docType == .testList { return true }
        let resolved = DocumentOcrLayoutEngine.resolvePriorityFields(Array(ocrSnapshotsByKey.values))
        let myPrio = DocumentOcrLayoutEngine.priorityOf(docType)
        let bwNeed = !counterEditedByUser && (resolved.bwCounter == nil || DocumentOcrLayoutEngine.priorityOf(resolved.bwCounter!.0) > myPrio)
        let colorNeed = !colorCounterEditedByUser && (resolved.colorCounter == nil || DocumentOcrLayoutEngine.priorityOf(resolved.colorCounter!.0) > myPrio)
        let serialNeed = !serialEditedByUser && (resolved.serialNumber == nil || DocumentOcrLayoutEngine.priorityOf(resolved.serialNumber!.0) > myPrio)
        return bwNeed || colorNeed || serialNeed || docType == .avr
    }

    @MainActor
    func reconcileDocumentOcrFields() {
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

    func runDocumentOcr(on image: UIImage, photoKey: String, docType: PhotoDocumentType, promptManualIfMissing: Bool) {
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

    func runServerAttachmentsOcrIfNeeded(for loaded: TicketDetail) {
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

        let modelKey = effectivePrinterModel(for: loaded).lowercased()
        let sig = "\(loaded.id)|\(modelKey)|\(orderedDocs.map { $0.1.id }.joined(separator: ","))"
        if let cached = Self.serverOcrCache.object(forKey: sig as NSString) {
            serverOcrSignature = sig
            for snap in cached.snapshots {
                ocrSnapshotsByKey[snap.key] = snap
            }
            reconcileDocumentOcrFields()
            if serverOcrCropImage == nil, let crop = cached.cropImage {
                serverOcrCropImage = crop
                serverOcrCropDocType = cached.cropDocType
            }
            return
        }
        guard serverOcrSignature != sig && !isServerOcrRunning else { return }
        serverOcrSignature = sig
        isServerOcrRunning = true

        serverOcrTask?.cancel()
        serverOcrTask = Task {
            let templates = await ensureOcrTemplatesLoaded()
            var collectedSnaps: [DocumentOcrSnapshot] = []
            var foundCrop: UIImage? = nil
            var foundCropDocType: PhotoDocumentType? = nil
            defer {
                Task { @MainActor in
                    isServerOcrRunning = false
                }
            }
            for (dt, att) in orderedDocs {
                if Task.isCancelled { return }
                let shouldScan = await MainActor.run { shouldScanDocumentForPriority(dt) }
                if !shouldScan && foundCrop != nil { continue }

                guard let data = try? await repository.api.downloadTaskFile(fileId: att.id),
                      !Task.isCancelled,
                      let rawImg = UIImage(data: data) else { continue }

                let img = ImageProcessor.normalizedUpOrientation(rawImg, maxDimension: 1400)
                if foundCrop == nil || dt == .avr {
                    foundCrop = img
                    foundCropDocType = dt
                }
                await MainActor.run {
                    if serverOcrCropImage == nil || dt == .avr {
                        serverOcrCropImage = img
                        serverOcrCropDocType = dt
                    }
                }

                let res = await AvrVisionRecognizer.recognizeDocumentFull(image: rawImg)
                if Task.isCancelled { return }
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
            if !Task.isCancelled && (!collectedSnaps.isEmpty || foundCrop != nil) {
                let cachedEntry = CachedServerOcrEntry(
                    snapshots: collectedSnaps,
                    cropImage: foundCrop,
                    cropDocType: foundCropDocType
                )
                let costBytes: Int = {
                    guard let crop = foundCrop else { return 1024 }
                    return max(1024, Int(crop.size.width * crop.size.height * crop.scale * crop.scale * 4))
                }()
                await MainActor.run {
                    Self.serverOcrCache.setObject(cachedEntry, forKey: sig as NSString, cost: costBytes)
                }
            }
        }
    }

    func sendOcrLearningBatchIfNeeded(for d: TicketDetail) async {
        let learnedSnaps = await MainActor.run { Array(ocrSnapshotsByKey.values) }
        let learnedBw = await MainActor.run { counterValue }
        let learnedColor = await MainActor.run { colorCounterValue }
        let learnedSn = await MainActor.run { serialNumber }
        let learnedCropRect = await MainActor.run { manualCropRect }
        let learnedCropDocType = await MainActor.run { manualCropDocType }
        let learningItems = DocumentOcrLayoutEngine.buildLearningItemsOnSave(
            snapshots: learnedSnaps,
            finalBwCounter: learnedBw,
            finalColorCounter: learnedColor,
            finalSerial: learnedSn,
            manualCropRect: learnedCropRect,
            manualCropDocType: learnedCropDocType
        )
        guard !learningItems.isEmpty else { return }
        let portalUrl = repository.getPortalBaseUrl()
        let telKey = repository.getTelemetryKey()
        let login = repository.currentSession?.login ?? ""
        let model = await MainActor.run { effectivePrinterModel(for: d) }
        let tid = taskId
        let portalClient = repository.portalClient
        Task.detached(priority: .utility) {
            await portalClient.sendOcrLearningBatch(
                baseUrl: portalUrl,
                telemetryKey: telKey,
                login: login,
                ticketId: tid,
                printerModel: model,
                items: learningItems
            )
        }
        let ck = PrinterModelCatalog.normalizePrinterModel(model).lowercased()
        await MainActor.run {
            Self.ocrTemplatesCache.removeValue(forKey: ck.isEmpty ? "_generic_" : ck)
        }
    }
}
