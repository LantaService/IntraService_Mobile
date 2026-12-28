import Foundation

extension IntraRepository {
    func mergeFallbackLinesIntoComment(_ base: String?, extraLines: [String]) -> String? {
        let trimmedBase = (base ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let additions = extraLines
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && !trimmedBase.contains($0) }
        if additions.isEmpty {
            return trimmedBase.isEmpty ? nil : trimmedBase
        }
        let merged = ([trimmedBase] + additions).filter { !$0.isEmpty }.joined(separator: "\n\n")
        return merged.isEmpty ? nil : merged
    }

    func tryPutCustomFieldsBestEffort(
        taskId: Int,
        customFields: [String: String],
        customFieldFallbackNames: [String: String],
        numericFieldKeys: [String]
    ) async {
        let nonEmpty = customFields.filter { !$0.key.isEmpty && !$0.value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        guard !nonEmpty.isEmpty else { return }
        _ = try? await api.updateTask(
            taskId: taskId,
            statusId: nil,
            fileTokens: nil,
            comment: nil,
            customFields: nonEmpty,
            customFieldFallbackNames: customFieldFallbackNames,
            numericFieldKeys: numericFieldKeys,
            stageLabel: "доп. поля отдельно"
        )
    }

    func verifyAndEnsureTargetStatus(
        taskId: Int,
        targetStatusId: Int,
        attachedPhotosCount: Int = 0,
        customFieldKeys: [String] = []
    ) async throws {
        let targetNameRaw = (statusesById[targetStatusId]?.Name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let targetLabel = targetNameRaw.isEmpty ? IntraConfig.repairedStatusName : targetNameRaw

        func isAtTarget(_ detail: TicketDetail) -> Bool {
            IntraDomainLogic.isDetailAtTargetStatus(
                detailStatusId: detail.statusId,
                detailStatusName: detail.statusName,
                targetStatusId: targetStatusId,
                targetStatusName: targetNameRaw
            )
        }

        guard let initialDetail = try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true) else { return }
        if isAtTarget(initialDetail) { return }

        let statusComment = "Статус обновлён на «\(targetLabel)»"
        _ = try? await api.updateTask(
            taskId: taskId,
            statusId: targetStatusId,
            fileTokens: nil,
            comment: statusComment,
            stageLabel: "проверка смены статуса"
        )
        var currentDetail = (try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true)) ?? initialDetail
        if isAtTarget(currentDetail) { return }

        var curId = currentDetail.statusId
        var transitions = currentDetail.availableTransitions
        var triedIds = Set<Int>()
        for _ in 0..<2 {
            let prioritized = IntraDomainLogic.prioritizeTransitions(transitions)
            guard let step = prioritized.first(where: {
                $0.id != curId && !triedIds.contains($0.id) && IntraDomainLogic.isSafeIntermediateHopStatus($0.name)
            }) else { break }
            triedIds.insert(step.id)
            do {
                try await transitionTicketStatus(taskId: taskId, targetStatusId: step.id)
                _ = try? await api.updateTask(
                    taskId: taskId,
                    statusId: targetStatusId,
                    fileTokens: nil,
                    comment: statusComment,
                    stageLabel: "смена статуса после \(step.name)"
                )
                currentDetail = (try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true)) ?? currentDetail
                if isAtTarget(currentDetail) { return }
                curId = currentDetail.statusId
                transitions = currentDetail.availableTransitions
            } catch {
                break
            }
        }

        if let userId = currentSession?.userId {
            let cleaned = OfflineStore.shared.loadAppCompletedRepaired(userId: userId).filter { $0.id != taskId }
            OfflineStore.shared.saveAppCompletedRepaired(userId: userId, tickets: cleaned)
        }
        let finalDetail = (try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true)) ?? currentDetail
        if isAtTarget(finalDetail) { return }
        let avail = finalDetail.availableTransitions.map(\.name).filter { !$0.isEmpty }.joined(separator: ", ")
        let targetName = statusesById[targetStatusId]?.Name ?? "Починил"
        if attachedPhotosCount > 0 {
            let msg = "Документы прикреплены (\(attachedPhotosCount)), но сервер оставил заявку в статусе «\(finalDetail.statusName)» вместо «\(targetName)»" +
                (avail.isEmpty ? "" : ". Доступные переходы в Интре: \(avail)")
            throw IntraApiError.partialAttachmentSave(attachedCount: attachedPhotosCount, httpCode: nil, message: msg)
        }
        throw IntraApiError.invalidPayload(
            "Данные сохранены, но сервер оставил заявку в статусе «\(finalDetail.statusName)» вместо «\(targetName)»" +
            (avail.isEmpty ? "" : ". Доступные переходы: \(avail)")
        )
    }

    func sendSaveErrorTelemetry(
        session: UserSession,
        taskId: Int,
        currentStatus: String,
        targetStatus: String,
        toStatuses: String,
        httpCode: Int?,
        photosCount: Int,
        attachedSaved: Bool,
        noAccess: Bool,
        customFieldKeys: [String],
        stagesTrace: [String],
        stage1Error: String,
        errorMessage: String
    ) {
        let portalUrl = getPortalBaseUrl()
        guard !portalUrl.isEmpty else { return }
        let telKey = getTelemetryKey()
        let details: [String: String] = [
            "taskId": "\(taskId)",
            "currentStatus": currentStatus,
            "targetStatus": targetStatus,
            "toStatuses": toStatuses,
            "httpCode": httpCode.map { "\($0)" } ?? "",
            "photosCount": "\(photosCount)",
            "attachedSaved": attachedSaved ? "true" : "false",
            "noAccess": noAccess ? "true" : "false",
            "customFieldKeys": customFieldKeys.joined(separator: ","),
            "stagesTrace": stagesTrace.joined(separator: "->"),
            "stage1Error": stage1Error
        ]
        Task.detached(priority: .utility) { [portalClient] in
            await portalClient.sendTelemetryLog(
                baseUrl: portalUrl,
                telemetryKey: telKey,
                eventType: "TICKET_SAVE_ERROR",
                level: "error",
                login: session.login,
                fio: session.displayName,
                message: String(errorMessage.prefix(900)),
                details: details
            )
        }
    }

    func putTaskWithResilience(
        taskId: Int,
        newStatusId: Int?,
        fileTokens: String?,
        comment: String?,
        availableTransitions: [AvailableStatusTransition],
        currentStatusId: Int?,
        currentStatusName: String,
        photosCount: Int,
        noAccess: Bool,
        customFields: [String: String],
        customFieldFallbackNames: [String: String],
        numericFieldKeys: [String],
        extraCustomFieldsCommentLines: [String]
    ) async throws {
        let hasCustomFields = customFields.contains { !$0.key.isEmpty && !$0.value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        func isRetryableHttpError(_ err: IntraApiError) -> Bool {
            if case .http(let code, _) = err {
                return code == 400 || code == 403 || code == 500
            }
            return false
        }
        func httpCodeOf(_ err: Error) -> Int? {
            if case IntraApiError.http(let code, _) = err { return code }
            if case IntraApiError.partialAttachmentSave(_, let code, _) = err { return code }
            return nil
        }

        var attachedFilesSaved = false
        var stagesTrace: [String] = []
        var stage1ErrorMessage = ""

        func buildEnrichedFailure(
            latestError: Error,
            attachedSaved: Bool
        ) async -> IntraApiError {
            var transitions = availableTransitions
            if let fresh = try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true) {
                if !fresh.availableTransitions.isEmpty {
                    transitions = fresh.availableTransitions
                }
            }
            let allowedSummary = transitions.map { "\($0.name)(\($0.id))" }.joined(separator: ", ")
            let allowedNames = transitions.map(\.name).filter { !$0.isEmpty }.joined(separator: ", ")
            let targetName = newStatusId.flatMap { statusesById[$0]?.Name } ?? ""
            let targetInAllowed = newStatusId.map { tid in transitions.contains { $0.id == tid } } ?? true
            let latestMsg = latestError.localizedDescription
            var combinedMsg = attachedSaved
                ? "Документы прикреплены (\(photosCount)), но сервер не сменил статус: \(latestMsg)"
                : latestMsg
            if !stage1ErrorMessage.isEmpty && stage1ErrorMessage != latestMsg {
                combinedMsg += " | Первый ответ: \(String(stage1ErrorMessage.prefix(260)))"
            }
            if newStatusId != nil && !targetInAllowed && !allowedNames.isEmpty {
                combinedMsg += ". Доступные переходы в Интре: \(allowedNames)"
            }
            let code = httpCodeOf(latestError)
            if let session = currentSession {
                sendSaveErrorTelemetry(
                    session: session,
                    taskId: taskId,
                    currentStatus: "\(currentStatusName) (\(currentStatusId.map { "\($0)" } ?? "?"))",
                    targetStatus: "\(targetName.isEmpty ? "?" : targetName) (\(newStatusId.map { "\($0)" } ?? "?"))",
                    toStatuses: allowedSummary,
                    httpCode: code,
                    photosCount: photosCount,
                    attachedSaved: attachedSaved,
                    noAccess: noAccess,
                    customFieldKeys: Array(customFields.keys).sorted(),
                    stagesTrace: stagesTrace,
                    stage1Error: stage1ErrorMessage,
                    errorMessage: combinedMsg
                )
            }
            if attachedSaved {
                detailCache.removeValue(forKey: taskId)
                detailFreshAtMs.removeValue(forKey: taskId)
                return .partialAttachmentSave(attachedCount: photosCount, httpCode: code, message: combinedMsg)
            }
            if let code {
                return .http(code, combinedMsg)
            }
            return .invalidPayload(combinedMsg)
        }

        func trySafeWorkflowHops(
            statusOnlyComment: String?,
            tryFullAndCore: Bool,
            stagePrefix: String
        ) async throws -> (succeeded: Bool, latestErr: Error?) {
            guard newStatusId != nil else { return (false, nil) }
            let coreComment = mergeFallbackLinesIntoComment(comment, extraLines: extraCustomFieldsCommentLines)
            var curStatusId = currentStatusId
            var transitions = availableTransitions
            if transitions.isEmpty {
                let fresh = try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true)
                transitions = fresh?.availableTransitions ?? []
                if curStatusId == nil { curStatusId = fresh?.statusId }
            }
            var triedIds = Set<Int>()
            var lastErr: Error?
            for hop in 0..<2 {
                let prioritized = IntraDomainLogic.prioritizeTransitions(transitions)
                guard let step = prioritized.first(where: {
                    $0.id != curStatusId && !triedIds.contains($0.id) && IntraDomainLogic.isSafeIntermediateHopStatus($0.name)
                }) else { break }
                triedIds.insert(step.id)
                do {
                    try await transitionTicketStatus(taskId: taskId, targetStatusId: step.id)
                } catch {
                    lastErr = error
                    break
                }
                if tryFullAndCore {
                    do {
                        try await api.updateTask(
                            taskId: taskId,
                            statusId: newStatusId,
                            fileTokens: fileTokens,
                            comment: comment,
                            customFields: customFields,
                            customFieldFallbackNames: customFieldFallbackNames,
                            numericFieldKeys: numericFieldKeys,
                            stageLabel: "\(stagePrefix) (\(step.name))"
                        )
                        return (true, nil)
                    } catch let hopErr as IntraApiError {
                        guard isRetryableHttpError(hopErr) else { throw hopErr }
                        lastErr = hopErr
                        stagesTrace.append("H\(hop):\(httpCodeOf(hopErr).map { "\($0)" } ?? "err")")
                        if hasCustomFields {
                            do {
                                try await api.updateTask(
                                    taskId: taskId,
                                    statusId: newStatusId,
                                    fileTokens: fileTokens,
                                    comment: coreComment,
                                    stageLabel: "без доп. полей после статуса (\(step.name))"
                                )
                                await tryPutCustomFieldsBestEffort(
                                    taskId: taskId,
                                    customFields: customFields,
                                    customFieldFallbackNames: customFieldFallbackNames,
                                    numericFieldKeys: numericFieldKeys
                                )
                                return (true, nil)
                            } catch let hopCoreErr as IntraApiError {
                                guard isRetryableHttpError(hopCoreErr) else { throw hopCoreErr }
                                lastErr = hopCoreErr
                            }
                        }
                    }
                } else {
                    do {
                        try await api.updateTask(
                            taskId: taskId,
                            statusId: newStatusId,
                            fileTokens: nil,
                            comment: statusOnlyComment,
                            stageLabel: "\(stagePrefix) (\(step.name))"
                        )
                        return (true, nil)
                    } catch let hopStatusErr as IntraApiError {
                        guard isRetryableHttpError(hopStatusErr) else { throw hopStatusErr }
                        lastErr = hopStatusErr
                        stagesTrace.append("HS\(hop):\(httpCodeOf(hopStatusErr).map { "\($0)" } ?? "err")")
                    }
                }
                if hop == 1 { break }
                curStatusId = step.id
                let fresh = try? await loadTicketDetailFast(taskId: taskId, forceRefresh: true)
                transitions = fresh?.availableTransitions ?? []
            }
            return (false, lastErr)
        }

        func runResilientPut() async throws {
            // Stage 0 + 1: full PUT with typed numeric JSON & combo display-name fallback
            var latestError: Error
            do {
                try await api.updateTask(
                    taskId: taskId,
                    statusId: newStatusId,
                    fileTokens: fileTokens,
                    comment: comment,
                    customFields: customFields,
                    customFieldFallbackNames: customFieldFallbackNames,
                    numericFieldKeys: numericFieldKeys,
                    stageLabel: "основное сохранение"
                )
                return
            } catch let err as IntraApiError {
                guard isRetryableHttpError(err) else { throw err }
                latestError = err
                stage1ErrorMessage = err.localizedDescription
                stagesTrace.append("S1:\(httpCodeOf(err).map { "\($0)" } ?? "err")")
            }

            // Stage 2: decouple custom fields from core task PUT
            let coreComment = mergeFallbackLinesIntoComment(comment, extraLines: extraCustomFieldsCommentLines)
            if hasCustomFields {
                do {
                    try await api.updateTask(
                        taskId: taskId,
                        statusId: newStatusId,
                        fileTokens: fileTokens,
                        comment: coreComment,
                        stageLabel: "сохранение без доп. полей"
                    )
                    await tryPutCustomFieldsBestEffort(
                        taskId: taskId,
                        customFields: customFields,
                        customFieldFallbackNames: customFieldFallbackNames,
                        numericFieldKeys: numericFieldKeys
                    )
                    return
                } catch let err as IntraApiError {
                    guard isRetryableHttpError(err) else { throw err }
                    latestError = err
                    stagesTrace.append("S2:\(httpCodeOf(err).map { "\($0)" } ?? "err")")
                }
            }

            // Stage 3: safe intermediate workflow transitions (В работе / Направлен СИ / Доведена до СП only)
            if newStatusId != nil {
                let hopRes = try await trySafeWorkflowHops(
                    statusOnlyComment: nil,
                    tryFullAndCore: true,
                    stagePrefix: "после промежуточного статуса"
                )
                if hopRes.succeeded { return }
                if let hopErr = hopRes.latestErr { latestError = hopErr }
            }

            // Stage 4: split FileTokens + Comment PUT from StatusId PUT
            if let tokens = fileTokens, !tokens.isEmpty,
               let splitComment = coreComment ?? comment, !splitComment.isEmpty,
               newStatusId != nil {
                do {
                    try await api.updateTask(
                        taskId: taskId,
                        statusId: nil,
                        fileTokens: tokens,
                        comment: splitComment,
                        stageLabel: "отдельная отправка файлов и комментария"
                    )
                    attachedFilesSaved = true
                    stagesTrace.append("S4a:200")
                } catch let attachErr {
                    stagesTrace.append("S4a:\(httpCodeOf(attachErr).map { "\($0)" } ?? "err")")
                    throw await buildEnrichedFailure(latestError: attachErr, attachedSaved: false)
                }

                let statusFallbackComment = "Статус обновлён после прикрепления документов"
                var statusApplied = false
                if hasCustomFields {
                    do {
                        try await api.updateTask(
                            taskId: taskId,
                            statusId: newStatusId,
                            fileTokens: nil,
                            comment: statusFallbackComment,
                            customFields: customFields,
                            customFieldFallbackNames: customFieldFallbackNames,
                            numericFieldKeys: numericFieldKeys,
                            stageLabel: "отдельная смена статуса + поля"
                        )
                        statusApplied = true
                    } catch let stCfErr as IntraApiError {
                        stagesTrace.append("S4bCf:\(httpCodeOf(stCfErr).map { "\($0)" } ?? "err")")
                        latestError = stCfErr
                        if !isRetryableHttpError(stCfErr) {
                            throw await buildEnrichedFailure(latestError: stCfErr, attachedSaved: true)
                        }
                    }
                }
                if !statusApplied {
                    do {
                        try await api.updateTask(
                            taskId: taskId,
                            statusId: newStatusId,
                            fileTokens: nil,
                            comment: statusFallbackComment,
                            stageLabel: "отдельная смена статуса"
                        )
                        if hasCustomFields {
                            await tryPutCustomFieldsBestEffort(
                                taskId: taskId,
                                customFields: customFields,
                                customFieldFallbackNames: customFieldFallbackNames,
                                numericFieldKeys: numericFieldKeys
                            )
                        }
                        return
                    } catch let stErr as IntraApiError {
                        stagesTrace.append("S4b:\(httpCodeOf(stErr).map { "\($0)" } ?? "err")")
                        latestError = stErr
                        if isRetryableHttpError(stErr) {
                            let hopRes2 = try await trySafeWorkflowHops(
                                statusOnlyComment: statusFallbackComment,
                                tryFullAndCore: false,
                                stagePrefix: "переход + отдельная смена статуса"
                            )
                            if hopRes2.succeeded {
                                if hasCustomFields {
                                    await tryPutCustomFieldsBestEffort(
                                        taskId: taskId,
                                        customFields: customFields,
                                        customFieldFallbackNames: customFieldFallbackNames,
                                        numericFieldKeys: numericFieldKeys
                                    )
                                }
                                return
                            }
                            if let hErr2 = hopRes2.latestErr { latestError = hErr2 }
                        }
                        throw await buildEnrichedFailure(latestError: latestError, attachedSaved: true)
                    }
                }
                return
            }

            throw await buildEnrichedFailure(latestError: latestError, attachedSaved: false)
        }

        try await runResilientPut()
        if let targetId = newStatusId {
            do {
                try await verifyAndEnsureTargetStatus(
                    taskId: taskId,
                    targetStatusId: targetId,
                    attachedPhotosCount: attachedFilesSaved ? photosCount : 0,
                    customFieldKeys: Array(customFields.keys).sorted()
                )
            } catch let vErr as IntraApiError {
                if case .partialAttachmentSave(_, let code, let msg) = vErr {
                    detailCache.removeValue(forKey: taskId)
                    detailFreshAtMs.removeValue(forKey: taskId)
                    if let session = currentSession {
                        sendSaveErrorTelemetry(
                            session: session,
                            taskId: taskId,
                            currentStatus: "\(currentStatusName) (\(currentStatusId.map { "\($0)" } ?? "?"))",
                            targetStatus: "\(targetId)",
                            toStatuses: availableTransitions.map { "\($0.name)(\($0.id))" }.joined(separator: ", "),
                            httpCode: code,
                            photosCount: photosCount,
                            attachedSaved: true,
                            noAccess: noAccess,
                            customFieldKeys: Array(customFields.keys).sorted(),
                            stagesTrace: ["verify_status_unchanged"],
                            stage1Error: stage1ErrorMessage,
                            errorMessage: msg
                        )
                    }
                }
                throw vErr
            }
        }
    }
}
