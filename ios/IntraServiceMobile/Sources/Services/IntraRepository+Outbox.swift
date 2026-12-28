import Foundation

extension IntraRepository {
    func saveTicketChanges(
        detail: TicketDetail,
        newStatusId: Int?,
        userComment: String,
        counterValue: String,
        colorCounterValue: String = "",
        serialNumber: String,
        pendingPhotos: [PendingPhoto],
        geoSnapshot: GeoAddressSnapshot?,
        noAccess: Bool = false,
        customFields: [String: String] = [:],
        customFieldFallbackNames: [String: String] = [:],
        numericCustomFieldKeys: [String] = [],
        extraCustomFieldsCommentLines: [String] = []
    ) async throws -> TicketSaveResult {
        guard let session = currentSession else {
            throw IntraApiError.unauthorized("Требуется авторизация")
        }
        savingTicketIds.insert(detail.id)
        defer { savingTicketIds.remove(detail.id) }

        let counts: [PhotoDocumentType: Int] = [
            .avr: pendingPhotos.filter { $0.documentType == .avr }.count,
            .testList: pendingPhotos.filter { $0.documentType == .testList }.count,
            .configList: pendingPhotos.filter { $0.documentType == .configList }.count
        ]

        let comment = IntraDomainLogic.buildSubmissionComment(
            userComment: userComment,
            counterValue: counterValue,
            colorCounterValue: colorCounterValue,
            serialNumber: serialNumber,
            photoCounts: counts,
            geo: geoSnapshot,
            noAccess: noAccess
        )

        var uploadPayloads: [(data: Data, nameWithoutExt: String)] = []
        for (idx, p) in pendingPhotos.enumerated() {
            if let d = try? Data(contentsOf: p.fileURL) {
                let name = IntraDomainLogic.buildPhotoNameWithoutExt(docType: p.documentType, taskId: detail.id, index: idx)
                uploadPayloads.append((d, name))
            }
        }

        do {
            let tokens = try await api.uploadTaskFiles(photos: uploadPayloads)
            try await putTaskWithResilience(
                taskId: detail.id,
                newStatusId: newStatusId,
                fileTokens: tokens,
                comment: comment,
                availableTransitions: detail.availableTransitions,
                currentStatusId: detail.statusId,
                currentStatusName: detail.statusName,
                photosCount: uploadPayloads.count,
                noAccess: noAccess,
                customFields: customFields,
                customFieldFallbackNames: customFieldFallbackNames,
                numericFieldKeys: numericCustomFieldKeys,
                extraCustomFieldsCommentLines: extraCustomFieldsCommentLines
            )
            OfflineStore.shared.removeOutboxEntry(userId: session.userId, taskId: detail.id)
            for p in pendingPhotos {
                OfflineStore.shared.removeTempUploadFile(at: p.fileURL)
            }
            detailCache.removeValue(forKey: detail.id)
            detailFreshAtMs.removeValue(forKey: detail.id)
            OfflineStore.shared.saveDetailCache(userId: session.userId, details: Array(detailCache.values))
            let moved = recordCompletedLocallyIfRepaired(detail: detail, newStatusId: newStatusId, userId: session.userId)
            tickets = mergedCachedTickets(userId: session.userId)
            refreshOutboxState()
            return TicketSaveResult(movedToRepairedTab: moved, attachedCount: uploadPayloads.count, statusChanged: newStatusId != nil, deferred: false)
        } catch let err as IntraApiError where err.isRecoverableOffline {
            let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
            let nowText = IntraDomainLogic.formatLocalDateTime()
            let refs = pendingPhotos.enumerated().map { idx, p in
                let name = IntraDomainLogic.buildPhotoNameWithoutExt(docType: p.documentType, taskId: detail.id, index: idx + 1)
                return PendingOutboxPhotoRef(id: p.id, fileName: "\(name).jpg", nameWithoutExt: name, documentType: p.documentType)
            }
            let hasAvr = refs.contains { $0.documentType == .avr } ||
                detail.attachments.contains { PhotoDocumentTypeLock.detectTypeFromFileName($0.name) == .avr }
            let targetStatusNameRaw = newStatusId.flatMap { statusesById[$0]?.Name.trimmingCharacters(in: .whitespacesAndNewlines) }
            let isRepairedTarget = IntraDomainLogic.isRepairedStatusTarget(
                newStatusId: newStatusId,
                repairedStatusId: detail.repairedStatusId,
                targetStatusName: targetStatusNameRaw
            )
            let resolvedTargetStatusName = (targetStatusNameRaw?.isEmpty == false ? targetStatusNameRaw! : nil)
                ?? (isRepairedTarget ? detail.repairedStatusName : detail.statusName)
            let itemSnapshot = TicketItem(
                id: detail.id, name: detail.name, descriptionPreview: String(detail.description.prefix(140)),
                statusId: newStatusId ?? detail.statusId, statusName: resolvedTargetStatusName,
                priorityId: nil, priorityName: detail.priorityName, serviceName: detail.serviceName,
                creatorName: detail.creatorName, createdText: detail.createdText, changedText: nowText,
                changedRaw: ISO8601DateFormatter().string(from: Date()), deadlineText: detail.deadlineText,
                deadlineRaw: "",
                isOverdue: detail.isOverdue, attachmentCount: detail.attachments.count + refs.count,
                hasHadRepairedStatus: isRepairedTarget, isLifetimeChecked: true,
                executors: detail.executors, descriptionFull: detail.description, creatorPhone: detail.creatorPhone,
                categories: detail.categories, typeName: detail.typeName,
                isClosed: false, isRejected: false, hasAvrAttached: hasAvr, isObserverTicket: false,
                typeId: detail.typeId, serviceId: detail.serviceId
            )
            let entry = PendingOutboxEntry(
                taskId: detail.id,
                userId: session.userId,
                taskTitle: detail.name,
                newStatusId: newStatusId,
                repairedStatusName: detail.repairedStatusName,
                ticketSnapshot: itemSnapshot,
                userComment: userComment,
                counterValue: counterValue,
                serialNumber: serialNumber,
                photoCounts: Dictionary(uniqueKeysWithValues: counts.map { ($0.key.rawValue, $0.value) }),
                geoSnapshot: geoSnapshot,
                recordedAtEpochMs: nowMs,
                recordedAtText: nowText,
                attemptCount: 1,
                lastError: err.localizedDescription,
                nextRetryAtMs: nowMs + IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 1),
                photos: refs,
                noAccess: noAccess,
                customFields: customFields,
                customFieldFallbackNames: customFieldFallbackNames,
                colorCounterValue: colorCounterValue,
                numericCustomFieldKeys: numericCustomFieldKeys,
                extraCustomFieldsCommentLines: extraCustomFieldsCommentLines
            )
            _ = OfflineStore.shared.stageAndSaveOutboxEntry(entry, sourcePhotoURLs: pendingPhotos.map(\.fileURL))
            for p in pendingPhotos {
                OfflineStore.shared.removeTempUploadFile(at: p.fileURL)
            }
            let moved = recordCompletedLocallyIfRepaired(detail: detail, newStatusId: newStatusId, userId: session.userId)
            tickets = mergedCachedTickets(userId: session.userId)
            refreshOutboxState()
            return TicketSaveResult(movedToRepairedTab: moved, attachedCount: refs.count, statusChanged: newStatusId != nil, deferred: true)
        } catch {
            if let apiErr = error as? IntraApiError, case .partialAttachmentSave = apiErr {
                OfflineStore.shared.clearOutboxPhotos(userId: session.userId, taskId: detail.id)
                throw apiErr
            }
            sendSaveErrorTelemetry(
                session: session,
                taskId: detail.id,
                currentStatus: "\(detail.statusName) (\(detail.statusId.map { "\($0)" } ?? "?"))",
                targetStatus: newStatusId.map { "\($0)" } ?? "",
                toStatuses: detail.availableTransitions.map { "\($0.name)(\($0.id))" }.joined(separator: ", "),
                httpCode: nil,
                photosCount: uploadPayloads.count,
                attachedSaved: false,
                noAccess: noAccess,
                customFieldKeys: Array(customFields.keys).sorted(),
                stagesTrace: ["save_outer_catch"],
                stage1Error: "",
                errorMessage: error.localizedDescription
            )
            throw error
        }
    }

    @discardableResult
    func recordCompletedLocallyIfRepaired(detail: TicketDetail, newStatusId: Int?, userId: Int) -> Bool {
        guard let newStatusId else { return false }
        let targetName = statusesById[newStatusId]?.Name
        let isRep = IntraDomainLogic.isRepairedStatusTarget(
            newStatusId: newStatusId,
            repairedStatusId: detail.repairedStatusId,
            targetStatusName: targetName
        )
        guard isRep else { return false }
        let hasAvr = detail.attachments.contains { PhotoDocumentTypeLock.detectTypeFromFileName($0.name) == .avr }
        let item = TicketItem(
            id: detail.id, name: detail.name, descriptionPreview: String(detail.description.prefix(140)),
            statusId: newStatusId, statusName: detail.repairedStatusName, priorityId: nil,
            priorityName: detail.priorityName, serviceName: detail.serviceName, creatorName: detail.creatorName,
            createdText: detail.createdText, changedText: IntraDomainLogic.formatLocalDateTime(),
            changedRaw: ISO8601DateFormatter().string(from: Date()), deadlineText: detail.deadlineText,
            deadlineRaw: "",
            isOverdue: detail.isOverdue, attachmentCount: detail.attachments.count,
            hasHadRepairedStatus: true, isLifetimeChecked: true,
            executors: detail.executors, descriptionFull: detail.description, creatorPhone: detail.creatorPhone,
            categories: detail.categories, typeName: detail.typeName,
            isClosed: false, isRejected: false, hasAvrAttached: hasAvr, isObserverTicket: false,
            typeId: detail.typeId, serviceId: detail.serviceId
        )
        OfflineStore.shared.recordAppCompletedRepaired(userId: userId, ticket: item)
        return true
    }

    static func isPermanentHttp4xxMessage(_ msg: String?) -> Bool {
        guard let msg, !msg.isEmpty,
              let rx = permanent4xxRegex,
              let m = rx.firstMatch(in: msg, range: NSRange(msg.startIndex..., in: msg)),
              let r = Range(m.range(at: 1), in: msg),
              let code = Int(msg[r]) else {
            return false
        }
        return (400...499).contains(code) && code != 408 && code != 429
    }

    func isRecoverableOutboxFailure(_ err: Error) -> Bool {
        if let apiErr = err as? IntraApiError {
            return apiErr.isRecoverableOffline
        }
        if err is URLError { return true }
        return false
    }

    @discardableResult
    func syncPendingOutboxNow(includePermanentFailures: Bool = false) async -> Int {
        guard let session = currentSession, !isSyncingOutbox, isNetworkAvailable else { return 0 }
        isSyncingOutbox = true
        defer { isSyncingOutbox = false }

        var synced = 0
        let queue = OfflineStore.shared.loadOutbox(userId: session.userId)
        for var entry in queue {
            guard currentSession?.userId == session.userId else { break }
            if savingTicketIds.contains(entry.taskId) {
                continue
            }
            let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
            if !includePermanentFailures && entry.attemptCount >= 1 && Self.isPermanentHttp4xxMessage(entry.lastError) {
                continue
            }
            if !includePermanentFailures && entry.nextRetryAtMs > nowMs {
                continue
            }

            var photos: [(data: Data, nameWithoutExt: String)] = []
            var missingPhotoNames: [String] = []
            for ref in entry.photos {
                let url = OfflineStore.shared.outboxPhotoURL(userId: session.userId, taskId: entry.taskId, fileName: ref.fileName)
                if let d = try? Data(contentsOf: url) {
                    photos.append((d, ref.nameWithoutExt))
                } else {
                    missingPhotoNames.append(ref.fileName)
                }
            }
            if !missingPhotoNames.isEmpty {
                entry.attemptCount += 1
                entry.lastError = "Не найдены сохранённые фото (\(missingPhotoNames.joined(separator: ", "))). Прикрепите фото заново или отмените отправку."
                entry.nextRetryAtMs = nowMs + IntraDomainLogic.computeOutboxBackoffMs(attemptCount: entry.attemptCount)
                OfflineStore.shared.updateOutboxEntry(entry)
                continue
            }

            var resolvedGeo = entry.geoSnapshot
            if let g = resolvedGeo, !g.addressResolved {
                let updatedGeo = await LocationService.reverseGeocodeIfNeeded(g)
                guard currentSession?.userId == session.userId else { return synced }
                resolvedGeo = updatedGeo
                if updatedGeo != g {
                    entry = PendingOutboxEntry(
                        taskId: entry.taskId,
                        userId: entry.userId,
                        taskTitle: entry.taskTitle,
                        newStatusId: entry.newStatusId,
                        repairedStatusName: entry.repairedStatusName,
                        ticketSnapshot: entry.ticketSnapshot,
                        userComment: entry.userComment,
                        counterValue: entry.counterValue,
                        serialNumber: entry.serialNumber,
                        photoCounts: entry.photoCounts,
                        geoSnapshot: updatedGeo,
                        recordedAtEpochMs: entry.recordedAtEpochMs,
                        recordedAtText: entry.recordedAtText,
                        attemptCount: entry.attemptCount,
                        lastError: entry.lastError,
                        nextRetryAtMs: entry.nextRetryAtMs,
                        photos: entry.photos,
                        noAccess: entry.noAccess,
                        customFields: entry.customFields,
                        customFieldFallbackNames: entry.customFieldFallbackNames,
                        colorCounterValue: entry.colorCounterValue,
                        numericCustomFieldKeys: entry.numericCustomFieldKeys,
                        extraCustomFieldsCommentLines: entry.extraCustomFieldsCommentLines
                    )
                    OfflineStore.shared.updateOutboxEntry(entry)
                }
            }

            var counts: [PhotoDocumentType: Int] = [:]
            for (k, v) in entry.photoCounts {
                if let docType = PhotoDocumentType(rawValue: k) { counts[docType] = v }
            }
            let comment = IntraDomainLogic.buildSubmissionComment(
                userComment: entry.userComment,
                counterValue: entry.counterValue,
                colorCounterValue: entry.colorCounterValue,
                serialNumber: entry.serialNumber,
                photoCounts: counts,
                geo: resolvedGeo,
                deferredRecordedAtText: entry.recordedAtText,
                noAccess: entry.noAccess
            )
            do {
                let tokens = try await api.uploadTaskFiles(photos: photos)
                guard currentSession?.userId == session.userId else { return synced }
                try await putTaskWithResilience(
                    taskId: entry.taskId,
                    newStatusId: entry.newStatusId,
                    fileTokens: tokens,
                    comment: comment,
                    availableTransitions: [],
                    currentStatusId: nil,
                    currentStatusName: entry.ticketSnapshot?.statusName ?? "",
                    photosCount: photos.count,
                    noAccess: entry.noAccess,
                    customFields: entry.customFields,
                    customFieldFallbackNames: entry.customFieldFallbackNames,
                    numericFieldKeys: entry.numericCustomFieldKeys,
                    extraCustomFieldsCommentLines: entry.extraCustomFieldsCommentLines
                )
                guard currentSession?.userId == session.userId else { return synced }
                OfflineStore.shared.removeOutboxEntry(userId: session.userId, taskId: entry.taskId)
                if let snap = entry.ticketSnapshot, snap.hasHadRepairedStatus {
                    OfflineStore.shared.recordAppCompletedRepaired(userId: session.userId, ticket: snap)
                }
                synced += 1
            } catch let err as IntraApiError {
                guard currentSession?.userId == session.userId else { return synced }
                let failNowMs = Int64(Date().timeIntervalSince1970 * 1000)
                if case .partialAttachmentSave = err {
                    OfflineStore.shared.clearOutboxPhotos(userId: session.userId, taskId: entry.taskId)
                    let hasRemainingFields = !entry.customFields.isEmpty || entry.newStatusId != nil
                    if hasRemainingFields {
                        let nextAttempt = entry.attemptCount + 1
                        let strippedEntry = PendingOutboxEntry(
                            taskId: entry.taskId,
                            userId: entry.userId,
                            taskTitle: entry.taskTitle,
                            newStatusId: entry.newStatusId,
                            repairedStatusName: entry.repairedStatusName,
                            ticketSnapshot: entry.ticketSnapshot,
                            userComment: entry.userComment,
                            counterValue: entry.counterValue,
                            serialNumber: entry.serialNumber,
                            photoCounts: [:],
                            geoSnapshot: resolvedGeo,
                            recordedAtEpochMs: entry.recordedAtEpochMs,
                            recordedAtText: entry.recordedAtText,
                            attemptCount: nextAttempt,
                            lastError: err.localizedDescription,
                            nextRetryAtMs: failNowMs + IntraDomainLogic.computeOutboxBackoffMs(attemptCount: nextAttempt),
                            photos: [],
                            noAccess: entry.noAccess,
                            customFields: entry.customFields,
                            customFieldFallbackNames: entry.customFieldFallbackNames,
                            colorCounterValue: entry.colorCounterValue,
                            numericCustomFieldKeys: entry.numericCustomFieldKeys,
                            extraCustomFieldsCommentLines: entry.extraCustomFieldsCommentLines
                        )
                        OfflineStore.shared.updateOutboxEntry(strippedEntry)
                    } else {
                        OfflineStore.shared.removeOutboxEntry(userId: session.userId, taskId: entry.taskId)
                    }
                } else {
                    entry.attemptCount += 1
                    entry.lastError = err.localizedDescription
                    entry.nextRetryAtMs = failNowMs + IntraDomainLogic.computeOutboxBackoffMs(attemptCount: entry.attemptCount)
                    OfflineStore.shared.updateOutboxEntry(entry)
                }
                if isRecoverableOutboxFailure(err) { break }
            } catch {
                guard currentSession?.userId == session.userId else { return synced }
                let failNowMs = Int64(Date().timeIntervalSince1970 * 1000)
                entry.attemptCount += 1
                entry.lastError = error.localizedDescription
                entry.nextRetryAtMs = failNowMs + IntraDomainLogic.computeOutboxBackoffMs(attemptCount: entry.attemptCount)
                OfflineStore.shared.updateOutboxEntry(entry)
                if isRecoverableOutboxFailure(error) { break }
            }
        }
        guard currentSession?.userId == session.userId else { return synced }
        tickets = mergedCachedTickets(userId: session.userId)
        refreshOutboxState()
        return synced
    }
}
