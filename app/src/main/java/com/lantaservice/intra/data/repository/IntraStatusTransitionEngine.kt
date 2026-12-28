package com.lantaservice.intra.data.repository

import android.util.Log
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.model.TaskFormDto
import com.lantaservice.intra.data.model.TaskPriorityDto
import com.lantaservice.intra.data.model.TaskStatusDto
import com.lantaservice.intra.data.model.TaskStatusSimpleViewDto
import com.lantaservice.intra.data.model.TaskSummaryDto
import com.lantaservice.intra.data.model.TicketDetail
import com.lantaservice.intra.data.model.TicketItem
import com.lantaservice.intra.data.model.TicketLifetimeEvent
import com.lantaservice.intra.data.network.IntraApiService
import com.lantaservice.intra.data.network.SessionCredentialsProvider
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.IntraJson
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import retrofit2.Response
import java.util.concurrent.ConcurrentHashMap

/**
 * Coordinates IntraService task status discovery, workflow intermediate hops,
 * resilient PUT fallback stages, and server verification of final status.
 */
internal class IntraStatusTransitionEngine(
    private val api: IntraApiService,
    private val json: Json,
    private val credentialsProvider: SessionCredentialsProvider,
    private val diskCacheStore: IntraDiskCacheStore,
    private val statusesById: ConcurrentHashMap<Int, TaskStatusDto>,
    private val ticketItemCache: ConcurrentHashMap<Int, TicketItem>,
    private val detailCache: ConcurrentHashMap<Int, TicketDetail>,
    private val detailFreshAtMs: ConcurrentHashMap<Int, Long>,
    private val locallyRepairedTaskIds: MutableSet<Int>,
    private val appCompletedRepairedTickets: ConcurrentHashMap<Int, TicketItem>,
    private val toIntraException: (Throwable) -> IntraNetworkException
) {

    @Volatile
    var statusesLastLoadedAtMs: Long = 0L

    @Volatile
    var hasFullStatusCatalog: Boolean = false

    fun seedPersistedRepairedHintIntoCatalog(): TaskStatusDto? {
        findCatalogRepairedStatus(statusesById.values)?.let { return it }
        val hint = diskCacheStore.loadPersistedRepairedHint() ?: return null
        statusesById.putIfAbsent(hint.id, hint)
        return statusesById[hint.id] ?: hint
    }

    suspend fun refreshStatusCatalog(forceRefresh: Boolean = false): List<TaskStatusDto> {
        val now = System.currentTimeMillis()
        if (statusesById.isEmpty()) {
            diskCacheStore.loadStatusCatalog().forEach { statusesById[it.id] = it }
            seedPersistedRepairedHintIntoCatalog()
        }
        if (hasFullStatusCatalog && !forceRefresh && (now - statusesLastLoadedAtMs) < STATUS_CACHE_TTL_MS) {
            return statusesById.values.toList()
        }
        val resp = runCatching { api.getStatusesRaw(isFixed = null) }.getOrElse { err ->
            if (statusesById.isNotEmpty()) return statusesById.values.toList()
            throw err
        }
        if (!resp.isSuccessful) {
            if (statusesById.isNotEmpty()) return statusesById.values.toList()
            throw IllegalStateException(parseErrorMessage(resp))
        }
        val parsed = resp.body()?.let { parseTaskStatusesFlexible(it, json) }.orEmpty()
        if (parsed.isNotEmpty()) {
            statusesById.putAll(mergeStatusCatalog(statusesById, parsed))
            hasFullStatusCatalog = true
            statusesLastLoadedAtMs = now
            diskCacheStore.persistRepairedHintIfPresent(statusesById.values)
            diskCacheStore.saveStatusCatalog(statusesById.values.toList())
        }
        return statusesById.values.toList()
    }

    /**
     * Multi-source discovery for "Починил" when partial caches or restricted roles omit it.
     */
    suspend fun ensureRepairedStatusDiscovered(userId: Int): TaskStatusDto? {
        findCatalogRepairedStatus(statusesById.values)?.let {
            diskCacheStore.persistRepairedHintIfPresent(listOf(it))
            return it
        }
        seedPersistedRepairedHintIntoCatalog()?.let { return it }

        runCatching { refreshStatusCatalog(forceRefresh = true) }
        findCatalogRepairedStatus(statusesById.values)?.let { return it }

        runCatching {
            val fixedResp = api.getStatusesRaw(isFixed = true)
            if (fixedResp.isSuccessful) {
                fixedResp.body()?.let { raw ->
                    val list = parseTaskStatusesFlexible(raw, json)
                    if (list.isNotEmpty()) {
                        statusesById.putAll(mergeStatusCatalog(statusesById, list))
                        diskCacheStore.persistRepairedHintIfPresent(statusesById.values)
                        diskCacheStore.saveStatusCatalog(statusesById.values.toList())
                    }
                }
            }
        }
        findCatalogRepairedStatus(statusesById.values)?.let { return it }

        suspend fun harvestFromTasksQuery(execFilter: String?, size: Int) {
            runCatching {
                val resp = api.getTasks(
                    executorIds = execFilter,
                    statusIds = null,
                    pageSize = size,
                    page = 1
                )
                if (resp.isSuccessful) {
                    val body = resp.body()
                    if (body != null) {
                        val combined = mutableListOf<TaskStatusDto>()
                        combined += body.statuses
                        body.tasks.forEach { t ->
                            val stId = t.statusId
                            val stName = t.statusName?.trim().orEmpty()
                            if (stId != null && stName.isNotEmpty()) {
                                combined += TaskStatusDto(
                                    id = stId,
                                    name = stName,
                                    isFixed = t.statusIsFixed == true ||
                                        stName.contains(REPAIRED_STATUS_KEYWORD, ignoreCase = true),
                                    isFinal = t.statusIsFinal == true
                                )
                            }
                        }
                        if (combined.isNotEmpty()) {
                            statusesById.putAll(mergeStatusCatalog(statusesById, combined))
                            diskCacheStore.persistRepairedHintIfPresent(statusesById.values)
                            diskCacheStore.saveStatusCatalog(statusesById.values.toList())
                        }
                    }
                }
            }
        }

        harvestFromTasksQuery(userId.toString(), 100)
        findCatalogRepairedStatus(statusesById.values)?.let { return it }

        harvestFromTasksQuery(null, 50)
        findCatalogRepairedStatus(statusesById.values)?.let { return it }

        val probeTargets = ticketItemCache.values
            .sortedBy {
                if (isDirectRepairedEligibleStatus(it.statusName) &&
                    !it.statusName.equals("Доведена до СП", ignoreCase = true)
                ) 0 else 1
            }
            .take(2)
        for (candidate in probeTargets) {
            runCatching {
                val dResp = api.getTaskDetail(candidate.id)
                if (dResp.isSuccessful) {
                    dResp.body()?.let { raw ->
                        val form = parseTaskForm(raw, json)
                        statusesById.putAll(mergeStatusCatalog(statusesById, form.statuses))
                        form.userTaskRights?.toStatuses?.let { toList ->
                            val harvested = toList.filter { it.name.isNotBlank() }.map {
                                TaskStatusDto(
                                    id = it.id,
                                    name = it.name,
                                    isExternal = it.isExternal,
                                    isConcurrence = it.isConcurrence
                                )
                            }
                            statusesById.putAll(mergeStatusCatalog(statusesById, harvested))
                        }
                        diskCacheStore.persistRepairedHintIfPresent(statusesById.values)
                        diskCacheStore.saveStatusCatalog(statusesById.values.toList())
                    }
                }
            }
            findCatalogRepairedStatus(statusesById.values)?.let { return it }
        }
        return diskCacheStore.loadPersistedRepairedHint()
    }

    suspend fun checkTaskHadRepairedInLifetime(
        taskId: Int,
        repairedIds: Set<Int>
    ): Boolean? {
        return runCatching {
            var page = 1
            var pageCount = 1
            while (page <= pageCount && page <= 5) {
                val resp = api.getTaskLifetime(
                    taskId = taskId,
                    include = if (repairedIds.isEmpty()) "status" else null,
                    pageSize = 200,
                    page = page
                )
                if (!resp.isSuccessful) return null
                val body = resp.body() ?: return false
                body.statuses.forEach { statusesById[it.id] = it }
                val updatedRepairedIds = repairedIds + findRepairedStatusIds(body.statuses)
                val hit = body.taskLifetimes.any { ev ->
                    val evStatusId = extractLifetimeStatusId(ev)
                    val stName = evStatusId?.let { statusesById[it]?.name }
                    isRepairedStatus(evStatusId, stName, updatedRepairedIds)
                }
                if (hit) return true
                pageCount = body.paginator?.pageCount?.coerceAtLeast(1) ?: 1
                if (body.taskLifetimes.isEmpty()) break
                page++
            }
            false
        }.getOrNull()
    }

    suspend fun transitionTicketStatus(
        taskId: Int,
        targetStatusId: Int,
        comment: String? = null
    ): Result<Unit> {
        return try {
            credentialsProvider.currentSession()
                ?: return Result.failure(IllegalStateException("Требуется авторизация"))
            val needComment = statusesById[targetStatusId]?.isCommentRequired == true
            val effectiveComment = comment?.trim()?.takeIf { it.isNotEmpty() }
                ?: if (needComment) "Перевод статуса инженером" else null
            val putResp = api.updateTask(
                taskId = taskId,
                body = buildTaskUpdateJsonObject(
                    statusId = targetStatusId,
                    fileTokens = null,
                    comment = effectiveComment
                ).toJsonRequestBody()
            )
            if (!putResp.isSuccessful) {
                throw IntraHttpException(putResp.code(), parseErrorMessage(putResp))
            }
            putResp.body()?.close()
            detailCache.remove(taskId)
            detailFreshAtMs.remove(taskId)
            Result.success(Unit)
        } catch (t: Throwable) {
            Result.failure(toIntraException(t))
        }
    }

    suspend fun executeResilientTaskUpdate(
        taskId: Int,
        newStatusId: Int?,
        fileTokens: String?,
        trimmedComment: String?,
        photosCount: Int,
        customFields: Map<String, String>,
        customFieldFallbackNames: Map<String, String>,
        numericCustomFieldKeys: Set<String>,
        extraCustomFieldsCommentLines: List<String>,
        onStageChange: (String) -> Unit
    ) {
        val retryableServerCodes = setOf(400, 403, 500)
        val fallbackCommentWithCf = buildList {
            if (!trimmedComment.isNullOrBlank()) add(trimmedComment)
            extraCustomFieldsCommentLines.forEach { line ->
                val clean = line.trim()
                if (clean.isNotEmpty() && (trimmedComment == null || !trimmedComment.contains(clean))) {
                    add(clean)
                }
            }
        }.joinToString("\n\n").takeIf { it.isNotEmpty() }

        suspend fun bestEffortPutCustomFieldsOnly() {
            if (customFields.isEmpty()) return
            val cfBodyTyped = buildTaskUpdateJsonObject(
                statusId = null,
                fileTokens = null,
                comment = null,
                customFields = customFields,
                numericFieldKeys = numericCustomFieldKeys
            )
            val r1 = runCatching { api.updateTask(taskId = taskId, body = cfBodyTyped.toJsonRequestBody()) }.getOrNull()
            if (r1?.isSuccessful == true) {
                r1.body()?.close()
                return
            }
            r1?.body()?.close()
            if (customFieldFallbackNames.isNotEmpty()) {
                val swapped = LinkedHashMap(customFields).apply {
                    customFieldFallbackNames.forEach { (k, nameVal) ->
                        if (containsKey(k) && nameVal.isNotBlank()) put(k, nameVal)
                    }
                }
                val cfBodyNames = buildTaskUpdateJsonObject(
                    statusId = null,
                    fileTokens = null,
                    comment = null,
                    customFields = swapped
                )
                runCatching {
                    api.updateTask(taskId = taskId, body = cfBodyNames.toJsonRequestBody())
                }.getOrNull()?.body()?.close()
            }
        }

        suspend fun fetchFreshTransitions(excludeStatusId: Int?): List<TaskStatusSimpleViewDto> {
            return runCatching {
                val freshResp = api.getTaskDetail(taskId)
                val body = if (freshResp.isSuccessful) freshResp.body() else null
                if (body != null) {
                    val form = parseTaskForm(body, json)
                    statusesById.putAll(mergeStatusCatalog(statusesById, form.statuses))
                    prioritizeTransitions(
                        enrichToStatuses(form.userTaskRights?.toStatuses.orEmpty(), statusesById)
                            .filter { it.id != excludeStatusId && it.name.isNotBlank() }
                    )
                } else emptyList()
            }.getOrDefault(emptyList())
        }

        suspend fun tryWithWorkflowHops(
            payload: JsonObject,
            stageLabel: String
        ): Triple<Boolean, Int?, String?> {
            if (!shouldAttemptWorkflowHops(newStatusId)) return Triple(false, null, null)
            val targetLabel = newStatusId?.let { statusesById[it]?.name }?.takeIf { it.isNotBlank() }
                ?: "ID $newStatusId"

            val triedTransitionIds = mutableSetOf<Int>()
            var currentStatusId = detailCache[taskId]?.statusId
            var transitions = detailCache[taskId]?.availableTransitions.orEmpty()
            if (transitions.isEmpty()) {
                transitions = fetchFreshTransitions(currentStatusId)
            }
            var lastErrCode: Int? = null
            var lastErrMsg: String? = null
            for (hop in 0 until 2) {
                val intermediate = transitions.firstOrNull {
                    it.id != currentStatusId && it.id !in triedTransitionIds && isSafeIntermediateHopStatus(it.name)
                } ?: break
                triedTransitionIds += intermediate.id
                onStageChange("Перевод в «${intermediate.name}»...")
                val stepRes = transitionTicketStatus(taskId = taskId, targetStatusId = intermediate.id)
                if (stepRes.isFailure) break

                onStageChange("Перевод в «$targetLabel»...")
                val retryResp = api.updateTask(taskId = taskId, body = payload.toJsonRequestBody())
                if (retryResp.isSuccessful) {
                    retryResp.body()?.close()
                    return Triple(true, null, null)
                }
                val retryCode = retryResp.code()
                val retryMsg = parseErrorMessage(retryResp, stage = stageLabel, sentKeys = payload.keys)
                logWarn("IntraSave", "Hop retry failed task=$taskId stage=$stageLabel code=$retryCode msg=$retryMsg")
                lastErrCode = retryCode
                lastErrMsg = retryMsg
                if (retryCode !in retryableServerCodes || hop == 1) {
                    return Triple(false, lastErrCode, lastErrMsg)
                }
                currentStatusId = intermediate.id
                transitions = fetchFreshTransitions(intermediate.id)
            }
            return Triple(false, lastErrCode, lastErrMsg)
        }

        suspend fun verifyAndEnsureTargetStatus(targetStatusId: Int, attachedPhotosCount: Int = 0) {
            suspend fun fetchActualState(): Triple<Int?, String, List<TaskStatusSimpleViewDto>>? {
                val freshResp = runCatching { api.getTaskDetail(taskId) }.getOrNull() ?: return null
                val body = if (freshResp.isSuccessful) freshResp.body() else null
                if (body == null) return null
                val form = runCatching { parseTaskForm(body, json) }.getOrNull() ?: return null
                statusesById.putAll(mergeStatusCatalog(statusesById, form.statuses))
                val actualId = form.task?.statusId
                val actualName = form.task?.statusName?.takeIf { it.isNotBlank() }
                    ?: actualId?.let { statusesById[it]?.name }
                    ?: ""
                val transitions = prioritizeTransitions(
                    enrichToStatuses(form.userTaskRights?.toStatuses.orEmpty(), statusesById)
                        .filter { it.id != actualId && it.name.isNotBlank() }
                )
                return Triple(actualId, actualName, transitions)
            }

            val repairedIds = findRepairedStatusIds(statusesById.values)
            val targetLabel = statusesById[targetStatusId]?.name?.takeIf { it.isNotBlank() } ?: "ID $targetStatusId"

            fun isAtTarget(actualId: Int?, actualName: String): Boolean {
                return isTargetStatusSatisfied(
                    actualStatusId = actualId,
                    actualStatusName = actualName,
                    targetStatusId = targetStatusId,
                    targetStatusName = targetLabel,
                    repairedStatusIds = repairedIds
                )
            }

            val initialCheck = fetchActualState() ?: return
            if (isAtTarget(initialCheck.first, initialCheck.second)) {
                logDebug("IntraSave", "Verified task=$taskId status=${initialCheck.second} (${initialCheck.first})")
                return
            }

            logWarn(
                "IntraSave",
                "Server kept task=$taskId at status=${initialCheck.second} (${initialCheck.first}) instead of $targetStatusId; retrying status-only PUT"
            )
            val statusOnlyPayload = buildTaskUpdateJsonObject(
                statusId = targetStatusId,
                fileTokens = null,
                comment = "Статус обновлён на «$targetLabel»"
            )
            onStageChange("Проверка статуса на сервере...")
            val retryStatusResp = runCatching {
                api.updateTask(taskId = taskId, body = statusOnlyPayload.toJsonRequestBody())
            }.getOrNull()
            retryStatusResp?.body()?.close()
            if (retryStatusResp?.isSuccessful == true) {
                val afterStatusRetry = fetchActualState()
                if (afterStatusRetry != null && isAtTarget(afterStatusRetry.first, afterStatusRetry.second)) {
                    logDebug("IntraSave", "Verified task=$taskId after status-only retry")
                    return
                }
            }

            var currentState = fetchActualState() ?: initialCheck
            var transitions = currentState.third
            var curId = currentState.first
            val triedIds = mutableSetOf<Int>()
            for (hop in 0 until 2) {
                if (isAtTarget(currentState.first, currentState.second)) return
                val intermediate = transitions.firstOrNull {
                    it.id != curId && it.id !in triedIds && isSafeIntermediateHopStatus(it.name)
                } ?: break
                triedIds += intermediate.id
                onStageChange("Перевод в «${intermediate.name}»...")
                val hopStepRes = transitionTicketStatus(taskId = taskId, targetStatusId = intermediate.id)
                if (hopStepRes.isFailure) break
                onStageChange("Перевод в «$targetLabel»...")
                val hopPutResp = runCatching {
                    api.updateTask(taskId = taskId, body = statusOnlyPayload.toJsonRequestBody())
                }.getOrNull()
                hopPutResp?.body()?.close()
                currentState = fetchActualState() ?: currentState
                if (isAtTarget(currentState.first, currentState.second)) {
                    logDebug("IntraSave", "Verified task=$taskId after hop ${intermediate.name}")
                    return
                }
                curId = currentState.first
                transitions = currentState.third
            }

            val session = credentialsProvider.currentSession()
            locallyRepairedTaskIds.remove(taskId)
            appCompletedRepairedTickets.remove(taskId)
            if (session != null) {
                diskCacheStore.saveAppCompletedRepaired(session.userId, appCompletedRepairedTickets.values)
            }
            val finalState = fetchActualState() ?: currentState
            if (isAtTarget(finalState.first, finalState.second)) return
            val actualStatusLabel = finalState.second.ifBlank { "ID ${finalState.first ?: "?"}" }
            val availNames = finalState.third.joinToString(", ") { it.name }
            val msg = if (attachedPhotosCount > 0) {
                "Документы прикреплены ($attachedPhotosCount), но сервер оставил заявку в статусе «$actualStatusLabel» вместо «$targetLabel»" +
                    if (availNames.isNotEmpty()) ". Доступные переходы в Интре: $availNames" else ""
            } else {
                "Данные сохранены, но сервер оставил заявку в статусе «$actualStatusLabel» вместо «$targetLabel»" +
                    if (availNames.isNotEmpty()) ". Доступные переходы: $availNames" else ""
            }
            val diagMap = LinkedHashMap<String, String>().apply {
                put("taskId", taskId.toString())
                put("currentStatus", "$actualStatusLabel (${finalState.first ?: "?"})")
                put("targetStatus", "$targetLabel ($targetStatusId)")
                put("toStatuses", finalState.third.joinToString(", ") { "${it.name}(${it.id})" }.take(450))
                put("photosCount", attachedPhotosCount.toString())
                put("attachedSaved", (attachedPhotosCount > 0).toString())
                put("customFieldKeys", customFields.keys.joinToString(",").take(250))
                put("stagesTrace", "verify_status_unchanged")
            }
            if (attachedPhotosCount > 0) {
                throw PartialAttachmentSaveException(
                    attachedCount = attachedPhotosCount,
                    httpCode = null,
                    message = msg,
                    diagnostics = diagMap
                )
            }
            throw IntraHttpException(409, msg, diagnostics = diagMap)
        }

        var attachedFilesSaved = false
        suspend fun runResilientPut() {
            val stagesTrace = mutableListOf<String>()
            var stage1ErrorMsg: String? = null
            var stage1RawBody: String? = null
            var lastRawBody = ""

            fun captureError(resp: Response<*>, stage: String, sentKeys: Collection<String>): Triple<Int, String, String> {
                val code = resp.code()
                val raw = runCatching { resp.errorBody()?.string() }.getOrNull().orEmpty()
                val msg = formatDetailedApiError(
                    code = code,
                    rawBody = raw,
                    stage = stage,
                    sentKeys = sentKeys,
                    json = json
                )
                lastRawBody = raw
                return Triple(code, msg, raw)
            }

            onStageChange("Сохранение заявки...")
            val stage1Payload = buildTaskUpdateJsonObject(
                statusId = newStatusId,
                fileTokens = fileTokens,
                comment = trimmedComment,
                customFields = customFields,
                numericFieldKeys = numericCustomFieldKeys
            )
            logDebug("IntraSave", "Stage1 PUT task=$taskId keys=${stage1Payload.keys}")
            var putResp = api.updateTask(taskId = taskId, body = stage1Payload.toJsonRequestBody())
            if (putResp.isSuccessful) {
                putResp.body()?.close()
                logDebug("IntraSave", "Stage1 PUT succeeded task=$taskId")
                return
            }
            var (lastCode, lastMsg, raw1) = captureError(putResp, "PUT api/task/$taskId", stage1Payload.keys)
            stage1ErrorMsg = lastMsg
            stage1RawBody = raw1
            stagesTrace += "S1:$lastCode"
            logWarn("IntraSave", "Stage1 PUT failed task=$taskId code=$lastCode msg=$lastMsg")

            if (lastCode in retryableServerCodes && customFields.isNotEmpty()) {
                val fallbackFields = LinkedHashMap(customFields).apply {
                    customFieldFallbackNames.forEach { (k, nameVal) ->
                        if (containsKey(k) && nameVal.isNotBlank()) put(k, nameVal)
                    }
                }
                val stage2Payload = buildTaskUpdateJsonObject(
                    statusId = newStatusId,
                    fileTokens = fileTokens,
                    comment = trimmedComment,
                    customFields = fallbackFields
                )
                if (stage2Payload != stage1Payload) {
                    putResp = api.updateTask(taskId = taskId, body = stage2Payload.toJsonRequestBody())
                    if (putResp.isSuccessful) {
                        putResp.body()?.close()
                        logDebug("IntraSave", "Stage2 PUT succeeded task=$taskId")
                        return
                    }
                    val e2 = captureError(putResp, "PUT api/task/$taskId (имена полей)", stage2Payload.keys)
                    lastCode = e2.first
                    lastMsg = e2.second
                    stagesTrace += "S2:$lastCode"
                    logWarn("IntraSave", "Stage2 PUT failed task=$taskId code=$lastCode msg=$lastMsg")
                }
            }

            val corePayload = buildTaskUpdateJsonObject(
                statusId = newStatusId,
                fileTokens = fileTokens,
                comment = fallbackCommentWithCf
            )
            if (lastCode in retryableServerCodes && customFields.isNotEmpty() && corePayload.isNotEmpty()) {
                onStageChange("Сохранение основных данных...")
                val coreResp = api.updateTask(taskId = taskId, body = corePayload.toJsonRequestBody())
                if (coreResp.isSuccessful) {
                    coreResp.body()?.close()
                    logDebug("IntraSave", "Stage3 core PUT succeeded task=$taskId; sending CF best-effort")
                    bestEffortPutCustomFieldsOnly()
                    return
                }
                val e3 = captureError(coreResp, "PUT api/task/$taskId (без доп. полей)", corePayload.keys)
                lastCode = e3.first
                lastMsg = e3.second
                stagesTrace += "S3:$lastCode"
                logWarn("IntraSave", "Stage3 core PUT failed task=$taskId code=$lastCode msg=$lastMsg")
            }

            if (lastCode in retryableServerCodes && newStatusId != null && corePayload.isNotEmpty()) {
                val (hopOk, hopCode, hopMsg) = tryWithWorkflowHops(corePayload, "PUT api/task/$taskId (переход статуса)")
                if (hopOk) {
                    logDebug("IntraSave", "Stage4 workflow hop succeeded task=$taskId")
                    bestEffortPutCustomFieldsOnly()
                    return
                }
                if (hopCode != null && hopMsg != null) {
                    lastCode = hopCode
                    lastMsg = hopMsg
                    stagesTrace += "S4:$hopCode"
                }
            }

            if (lastCode in retryableServerCodes && fileTokens != null && newStatusId != null) {
                onStageChange("Прикрепление документов...")
                val attachPayload = buildTaskUpdateJsonObject(
                    statusId = null,
                    fileTokens = fileTokens,
                    comment = fallbackCommentWithCf
                )
                val attachResp = api.updateTask(taskId = taskId, body = attachPayload.toJsonRequestBody())
                if (attachResp.isSuccessful) {
                    attachResp.body()?.close()
                    attachedFilesSaved = true
                    stagesTrace += "S5a:200"
                    onStageChange("Обновление статуса...")
                    val statusFallbackComment = "Статус обновлён после прикрепления документов"
                    var statusApplied = false
                    if (customFields.isNotEmpty()) {
                        val statusWithCfPayload = buildTaskUpdateJsonObject(
                            statusId = newStatusId,
                            fileTokens = null,
                            comment = statusFallbackComment,
                            customFields = customFields,
                            numericFieldKeys = numericCustomFieldKeys
                        )
                        val statusWithCfResp = api.updateTask(taskId = taskId, body = statusWithCfPayload.toJsonRequestBody())
                        if (statusWithCfResp.isSuccessful) {
                            statusWithCfResp.body()?.close()
                            logDebug("IntraSave", "Stage5b status+CF PUT succeeded task=$taskId")
                            statusApplied = true
                        } else {
                            val e5bCf = captureError(statusWithCfResp, "PUT api/task/$taskId (смена статуса + поля)", statusWithCfPayload.keys)
                            lastCode = e5bCf.first
                            lastMsg = e5bCf.second
                            stagesTrace += "S5bCf:$lastCode"
                            logWarn("IntraSave", "Stage5b status+CF PUT failed task=$taskId code=$lastCode msg=$lastMsg")
                        }
                    }
                    if (!statusApplied) {
                        val statusPayload = buildTaskUpdateJsonObject(
                            statusId = newStatusId,
                            fileTokens = null,
                            comment = statusFallbackComment
                        )
                        val statusResp = api.updateTask(taskId = taskId, body = statusPayload.toJsonRequestBody())
                        if (statusResp.isSuccessful) {
                            statusResp.body()?.close()
                            logDebug("IntraSave", "Stage5b split PUT succeeded task=$taskId")
                            bestEffortPutCustomFieldsOnly()
                            return
                        }
                        val e5b = captureError(statusResp, "PUT api/task/$taskId (смена статуса)", statusPayload.keys)
                        lastCode = e5b.first
                        lastMsg = e5b.second
                        stagesTrace += "S5b:$lastCode"
                        logWarn("IntraSave", "Stage5b status PUT failed task=$taskId code=$lastCode msg=$lastMsg")
                        if (lastCode in retryableServerCodes) {
                            val (hopOk2, hopCode2, hopMsg2) = tryWithWorkflowHops(statusPayload, "PUT api/task/$taskId (переход + статус)")
                            if (hopOk2) {
                                bestEffortPutCustomFieldsOnly()
                                return
                            }
                            if (hopCode2 != null && hopMsg2 != null) {
                                lastCode = hopCode2
                                lastMsg = hopMsg2
                                stagesTrace += "S5h:$hopCode2"
                            }
                        }
                    } else {
                        return
                    }
                } else {
                    val e5a = captureError(attachResp, "PUT api/task/$taskId (вложения)", attachPayload.keys)
                    lastCode = e5a.first
                    lastMsg = e5a.second
                    stagesTrace += "S5a:$lastCode"
                    logWarn("IntraSave", "Stage5a attach PUT failed task=$taskId code=$lastCode msg=$lastMsg")
                }
            }

            val cachedDetail = detailCache[taskId]
            val currentStatusId = cachedDetail?.statusId
            val currentStatusLabel = cachedDetail?.statusName?.ifBlank { "ID ${currentStatusId ?: "?"}" }
                ?: "ID ${currentStatusId ?: "?"}"
            val freshTransitions = fetchFreshTransitions(currentStatusId).ifEmpty {
                cachedDetail?.availableTransitions.orEmpty()
            }
            val allowedTransitionsSummary = freshTransitions.joinToString(", ") { "${it.name}(${it.id})" }
            val allowedNames = freshTransitions.joinToString(", ") { it.name }
            val targetName = newStatusId?.let { statusesById[it]?.name }?.takeIf { it.isNotBlank() } ?: ""
            val targetInAllowed = newStatusId != null && freshTransitions.any { it.id == newStatusId }

            val combinedMsg = buildString {
                if (attachedFilesSaved) {
                    append("Документы прикреплены ($photosCount), но сервер не сменил статус: ")
                }
                append(lastMsg)
                if (!stage1ErrorMsg.isNullOrBlank() && stage1ErrorMsg != lastMsg) {
                    val shortS1 = stage1ErrorMsg.take(260)
                    append(" | Первый ответ: ")
                    append(shortS1)
                }
                if (newStatusId != null && !targetInAllowed && allowedNames.isNotEmpty()) {
                    append(". Доступные переходы в Интре: ")
                    append(allowedNames)
                }
            }

            val diagMap = LinkedHashMap<String, String>().apply {
                put("taskId", taskId.toString())
                put("currentStatus", "$currentStatusLabel (${currentStatusId ?: "?"})")
                put("targetStatus", "${targetName.ifBlank { "?" }} (${newStatusId ?: "?"})")
                put("toStatuses", allowedTransitionsSummary.take(450))
                put("httpCode", lastCode.toString())
                put("photosCount", photosCount.toString())
                put("attachedSaved", attachedFilesSaved.toString())
                put("customFieldKeys", customFields.keys.joinToString(",").take(250))
                put("stagesTrace", stagesTrace.joinToString("->").take(250))
                put("stage1Error", stage1ErrorMsg.orEmpty().take(450))
                put("rawBody", (lastRawBody.ifBlank { stage1RawBody.orEmpty() }).take(450))
            }

            if (attachedFilesSaved) {
                throw PartialAttachmentSaveException(
                    attachedCount = photosCount,
                    httpCode = lastCode,
                    message = combinedMsg,
                    diagnostics = diagMap
                )
            }
            throw IntraHttpException(lastCode, combinedMsg, diagnostics = diagMap)
        }

        runResilientPut()
        if (newStatusId != null) {
            verifyAndEnsureTargetStatus(newStatusId, attachedPhotosCount = if (attachedFilesSaved) photosCount else 0)
        }
    }

    fun parseErrorMessage(
        response: Response<*>,
        stage: String? = null,
        sentKeys: Collection<String> = emptyList()
    ): String {
        val code = response.code()
        val errorText = runCatching { response.errorBody()?.string() }.getOrNull().orEmpty()
        return formatDetailedApiError(
            code = code,
            rawBody = errorText,
            stage = stage,
            sentKeys = sentKeys,
            json = json
        )
    }

    private fun JsonObject.toJsonRequestBody(): RequestBody =
        encodeTaskUpdateJson(this, json).toRequestBody("application/json; charset=utf-8".toMediaType())

    companion object {
        const val REPAIRED_STATUS_NAME = "Починил"
        const val REPAIRED_STATUS_KEYWORD = "починил"
        const val SPV_STATUS_NAME = "Сервис печати восстановлен"
        const val STATUS_CACHE_TTL_MS = 15L * 60L * 1000L

        val ALLOWED_LIST_STATUS_NAMES = setOf(
            "доведена до сп",
            "направлен си",
            "в работе",
            "эскалация исполнителю"
        )

        val DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES = setOf(
            "доведена до сп",
            "направлен си",
            "в работе",
            "эскалация исполнителю",
            "требуется документ",
            "требуются документы"
        )

        val SAFE_INTERMEDIATE_HOP_STATUS_NAMES = setOf(
            "в работе",
            "направлен си",
            "доведена до сп"
        )

        private val FORBIDDEN_HOP_STATUS_SUBSTRINGS = listOf(
            "отклонен",
            "закрыт",
            "ожидан",
            "подмен",
            "эскал",
            "отмен",
            "доработк",
            "сервис печати",
            "спв"
        )

        private val whitespaceRegex = Regex("\\s+")

        private val skippedLifetimeKeys = setOf(
            "id", "taskid", "editorid", "date", "ispublic", "issystem", "sendnotification",
            "mailid", "workflowid", "tasktypeid", "parentid", "fileids", "filenames",
            "addedfileids", "removedfileids", "addedfiles", "removedfiles", "files",
            "editor", "editorname", "statusid", "status", "statusname", "comments", "comment"
        )

        fun findCatalogRepairedStatus(statuses: Iterable<TaskStatusDto>): TaskStatusDto? {
            val all = statuses.toList()
            return all.firstOrNull {
                it.name.trim().equals(REPAIRED_STATUS_NAME, ignoreCase = true)
            } ?: all.firstOrNull {
                it.name.contains(REPAIRED_STATUS_KEYWORD, ignoreCase = true)
            }
        }

        fun mergeStatusCatalog(
            existing: Map<Int, TaskStatusDto>,
            incoming: Iterable<TaskStatusDto>
        ): Map<Int, TaskStatusDto> {
            val merged = LinkedHashMap<Int, TaskStatusDto>(existing)
            for (st in incoming) {
                val prev = merged[st.id]
                if (prev == null) {
                    merged[st.id] = st
                } else {
                    merged[st.id] = prev.copy(
                        name = st.name.takeIf { it.isNotBlank() } ?: prev.name,
                        description = st.description ?: prev.description,
                        image16Url = st.image16Url ?: prev.image16Url,
                        image24Url = st.image24Url ?: prev.image24Url,
                        isInitial = prev.isInitial || st.isInitial,
                        isCommentRequired = prev.isCommentRequired || st.isCommentRequired,
                        isFinal = prev.isFinal || st.isFinal,
                        isFixed = prev.isFixed || st.isFixed,
                        isDeadlineAccountingPaused = prev.isDeadlineAccountingPaused || st.isDeadlineAccountingPaused,
                        isConcurrence = prev.isConcurrence || st.isConcurrence,
                        isExternal = prev.isExternal || st.isExternal
                    )
                }
            }
            return merged
        }

        fun parseTaskStatusesFlexible(raw: JsonElement, json: Json): List<TaskStatusDto> {
            val arrayEl = when (raw) {
                is JsonArray -> raw
                is JsonObject -> {
                    listOf("TaskStatuses", "Statuses", "Items", "Data")
                        .firstNotNullOfOrNull { target ->
                            raw.entries.firstOrNull { it.key.equals(target, ignoreCase = true) }?.value as? JsonArray
                        }
                }
                else -> null
            } ?: return emptyList()

            return arrayEl.mapNotNull { item ->
                runCatching { json.decodeFromJsonElement(TaskStatusDto.serializer(), item) }.getOrNull()
            }
        }

        fun normalizeStatusKey(statusName: String?): String {
            return statusName
                ?.trim()
                ?.replace(whitespaceRegex, " ")
                ?.lowercase()
                .orEmpty()
        }

        fun isAllowedListStatusName(statusName: String?): Boolean {
            return normalizeStatusKey(statusName) in ALLOWED_LIST_STATUS_NAMES
        }

        fun isDirectRepairedEligibleStatus(statusName: String?): Boolean {
            return normalizeStatusKey(statusName) in DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES
        }

        fun isSafeIntermediateHopStatus(statusName: String?): Boolean {
            val key = normalizeStatusKey(statusName)
            if (key.isEmpty()) return false
            if (FORBIDDEN_HOP_STATUS_SUBSTRINGS.any { key.contains(it) }) return false
            return key in SAFE_INTERMEDIATE_HOP_STATUS_NAMES
        }

        fun prioritizeTransitions(
            transitions: List<TaskStatusSimpleViewDto>
        ): List<TaskStatusSimpleViewDto> {
            return transitions.sortedBy { st ->
                when (normalizeStatusKey(st.name)) {
                    "в работе" -> 0
                    "направлен си" -> 1
                    else -> 2
                }
            }
        }

        fun findAllowedListStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> {
            return statuses
                .filter { isAllowedListStatusName(it.name) }
                .map { it.id }
                .toSet()
        }

        fun isRejectedStatusName(statusName: String?): Boolean {
            val key = normalizeStatusKey(statusName)
            return key.contains("отклон") || key.contains("отмен")
        }

        fun findDocumentRequiredStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> {
            return statuses
                .filter { st -> normalizeStatusKey(st.name).contains("документ") }
                .map { it.id }
                .toSet()
        }

        fun findClosedStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> {
            return statuses
                .filter { st ->
                    val key = normalizeStatusKey(st.name)
                    (st.isFinal || key.contains("закрыт")) && !isRejectedStatusName(st.name)
                }
                .map { it.id }
                .toSet()
        }

        fun findRejectedStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> {
            return statuses
                .filter { isRejectedStatusName(it.name) }
                .map { it.id }
                .toSet()
        }

        fun mergeActiveWithAppCompletedRepaired(
            activeItems: List<TicketItem>,
            appCompletedItems: Collection<TicketItem>
        ): List<TicketItem> {
            val completedById = appCompletedItems.associateBy { it.id }
            val merged = LinkedHashMap<Int, TicketItem>(activeItems.size + appCompletedItems.size)
            for (item in activeItems) {
                val upgraded = if (completedById.containsKey(item.id)) {
                    item.copy(hasHadRepairedStatus = true, isLifetimeChecked = true)
                } else {
                    item
                }
                merged[item.id] = upgraded
            }
            for (completed in appCompletedItems.sortedByDescending { it.id }) {
                if (!merged.containsKey(completed.id)) {
                    merged[completed.id] = completed.copy(
                        hasHadRepairedStatus = true,
                        isLifetimeChecked = true
                    )
                }
            }
            return merged.values.toList()
        }

        fun buildTaskUpdateJsonObject(
            statusId: Int?,
            fileTokens: String?,
            comment: String?,
            customFields: Map<String, String> = emptyMap(),
            numericFieldKeys: Set<String> = emptySet()
        ): JsonObject = buildJsonObject {
            if (statusId != null) put("StatusId", statusId)
            if (!fileTokens.isNullOrBlank()) put("FileTokens", fileTokens)
            if (!comment.isNullOrBlank()) put("Comment", comment)
            customFields.forEach { (k, v) ->
                if (k.isNotBlank() && v.isNotBlank()) {
                    val asLong = if (k in numericFieldKeys) v.trim().toLongOrNull() else null
                    if (asLong != null) {
                        put(k, asLong)
                    } else {
                        put(k, v)
                    }
                }
            }
        }

        private fun logDebug(tag: String, msg: String) {
            if (BuildConfig.DEBUG) Log.d(tag, msg)
        }

        private fun logWarn(tag: String, msg: String) {
            if (BuildConfig.DEBUG) Log.w(tag, msg)
        }

        fun encodeTaskUpdateJson(
            payload: JsonObject,
            json: Json = IntraJson.lenient
        ): String = json.encodeToString(JsonObject.serializer(), payload)

        fun formatDetailedApiError(
            code: Int,
            rawBody: String?,
            stage: String? = null,
            sentKeys: Collection<String> = emptyList(),
            json: Json = IntraJson.lenient
        ): String {
            val genericBoilerplate = setOf(
                "произошла одна или несколько ошибок.",
                "произошла одна или несколько ошибок",
                "не удалось обновить заявку. причина: произошла одна или несколько ошибок.",
                "не удалось обновить заявку. причина: произошла одна или несколько ошибок"
            )
            val skippedSensitiveKeys = Regex("(stack|trace|pass|auth|token|secret|cookie)", RegexOption.IGNORE_CASE)
            val specificParts = LinkedHashSet<String>()
            val genericParts = LinkedHashSet<String>()
            val bodyTrimmed = rawBody?.trim().orEmpty()

            fun addPart(raw: String?) {
                val s = raw?.trim().orEmpty()
                if (s.isEmpty() || s.equals("null", ignoreCase = true)) return
                if (s.lowercase() in genericBoilerplate) {
                    genericParts += s
                } else {
                    specificParts += s
                }
            }

            fun collectFromJson(el: JsonElement?, depth: Int) {
                if (el == null || depth > 5) return
                when (el) {
                    is JsonPrimitive -> {
                        if (el !is JsonNull) addPart(el.content)
                    }
                    is JsonArray -> {
                        el.forEach { collectFromJson(it, depth + 1) }
                    }
                    is JsonObject -> {
                        val priorityKeys = listOf(
                            "Message", "message",
                            "MessageDetail", "messageDetail",
                            "ExceptionMessage", "exceptionMessage",
                            "Detail", "detail",
                            "Title", "title",
                            "Error", "error",
                            "ErrorDescription", "error_description"
                        )
                        for (k in priorityKeys) {
                            val v = el[k]
                            if (v is JsonPrimitive && v !is JsonNull) {
                                addPart(v.content)
                            }
                        }
                        val msObj = (el["ModelState"] ?: el["modelState"]) as? JsonObject
                        msObj?.entries?.forEach { (field, fieldVal) ->
                            val fieldMsgs = mutableListOf<String>()
                            when (fieldVal) {
                                is JsonArray -> fieldVal.forEach { item ->
                                    (item as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.trim()
                                        ?.takeIf { it.isNotEmpty() }?.let { fieldMsgs += it }
                                }
                                is JsonPrimitive -> if (fieldVal !is JsonNull) {
                                    fieldVal.content.trim().takeIf { it.isNotEmpty() }?.let { fieldMsgs += it }
                                }
                                else -> {}
                            }
                            if (fieldMsgs.isNotEmpty()) {
                                val cleanField = field.removePrefix("model.").trim()
                                addPart(
                                    if (cleanField.isNotEmpty()) {
                                        "$cleanField: ${fieldMsgs.joinToString("; ")}"
                                    } else {
                                        fieldMsgs.joinToString("; ")
                                    }
                                )
                            }
                        }
                        val errsEl = el["Errors"] ?: el["errors"]
                        if (errsEl != null) collectFromJson(errsEl, depth + 1)

                        val valErrsEl = el["ValidationErrors"] ?: el["validationErrors"]
                        if (valErrsEl != null) collectFromJson(valErrsEl, depth + 1)

                        val dataEl = el["Data"] ?: el["data"]
                        if (dataEl is JsonObject) {
                            dataEl.entries.forEach { (dk, dv) ->
                                if (skippedSensitiveKeys.containsMatchIn(dk)) return@forEach
                                when (dv) {
                                    is JsonPrimitive -> if (dv !is JsonNull) {
                                        val s = dv.content.trim()
                                        if (s.isNotEmpty()) addPart("$dk: $s")
                                    }
                                    is JsonArray, is JsonObject -> collectFromJson(dv, depth + 1)
                                }
                            }
                        } else if (dataEl is JsonArray || dataEl is JsonPrimitive) {
                            collectFromJson(dataEl, depth + 1)
                        }

                        val innerArr = (el["InnerExceptions"] ?: el["innerExceptions"]) as? JsonArray
                        innerArr?.forEach { collectFromJson(it, depth + 1) }

                        val innerObj = el["InnerException"] ?: el["innerException"]
                        if (innerObj != null) collectFromJson(innerObj, depth + 1)
                    }
                }
            }

            if (bodyTrimmed.isNotEmpty()) {
                val parsed = runCatching { json.parseToJsonElement(bodyTrimmed) }.getOrNull()
                if (parsed != null) {
                    collectFromJson(parsed, 0)
                } else {
                    val plain = DateAndTextFormatter.cleanHtmlText(bodyTrimmed).take(280).trim()
                    if (plain.isNotEmpty()) addPart(plain)
                }
            }

            val baseFallback = when (code) {
                401 -> "Сессия истекла. Выполните вход повторно"
                403 -> "Недостаточно прав для выполнения операции"
                404 -> "Объект не найден на сервере"
                409 -> "Заявка была изменена другим пользователем"
                else -> "Ошибка сервера"
            }

            val effectiveParts = if (specificParts.isNotEmpty()) specificParts else genericParts
            val bodySummary = if (effectiveParts.isNotEmpty()) {
                effectiveParts.joinToString(" | ")
            } else {
                baseFallback
            }

            val contextBits = buildList {
                if (!stage.isNullOrBlank()) add(stage.trim())
                if (sentKeys.isNotEmpty()) add("поля: ${sentKeys.joinToString(", ")}")
            }
            val ctxSuffix = if (contextBits.isNotEmpty()) " [${contextBits.joinToString(" | ")}]" else ""
            return "HTTP $code: $bodySummary$ctxSuffix"
        }

        fun isTargetStatusSatisfied(
            actualStatusId: Int?,
            actualStatusName: String?,
            targetStatusId: Int,
            targetStatusName: String?,
            repairedStatusIds: Set<Int>
        ): Boolean {
            if (actualStatusId == targetStatusId) return true
            val targetIsRepaired = isRepairedStatus(targetStatusId, targetStatusName, repairedStatusIds)
            if (!targetIsRepaired) return false
            return isRepairedStatus(actualStatusId, actualStatusName, repairedStatusIds + targetStatusId)
        }

        fun shouldAttemptWorkflowHops(targetStatusId: Int?): Boolean {
            return targetStatusId != null && targetStatusId > 0
        }

        fun findRepairedStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> {
            val all = statuses.toList()
            val exact = all.filter { it.name.trim().equals(REPAIRED_STATUS_NAME, ignoreCase = true) }
            if (exact.isNotEmpty()) return exact.map { it.id }.toSet()
            return all.filter { it.name.contains(REPAIRED_STATUS_KEYWORD, ignoreCase = true) }
                .map { it.id }
                .toSet()
        }

        fun enrichToStatuses(
            toStatuses: List<TaskStatusSimpleViewDto>,
            statusesById: Map<Int, TaskStatusDto>
        ): List<TaskStatusSimpleViewDto> {
            return toStatuses.map { item ->
                if (item.name.isNotBlank()) {
                    item
                } else {
                    val resolvedName = statusesById[item.id]?.name?.trim().orEmpty()
                    if (resolvedName.isNotEmpty()) item.copy(name = resolvedName) else item
                }
            }
        }

        fun findBestRepairedTarget(toStatuses: List<TaskStatusSimpleViewDto>): TaskStatusSimpleViewDto? {
            return toStatuses.firstOrNull {
                it.name.trim().equals(REPAIRED_STATUS_NAME, ignoreCase = true)
            } ?: toStatuses.firstOrNull {
                it.name.contains(REPAIRED_STATUS_KEYWORD, ignoreCase = true)
            }
        }

        fun isSpvStatusName(statusName: String?): Boolean {
            val norm = statusName?.trim()?.lowercase().orEmpty()
            if (norm.isEmpty()) return false
            if (norm == SPV_STATUS_NAME.lowercase()) return true
            if (norm.contains("сервис печати восстановлен")) return true
            if (norm.contains("сервис печати") && norm.contains("восстанов")) return true
            return norm == "спв"
        }

        fun findBestSpvTarget(toStatuses: List<TaskStatusSimpleViewDto>): TaskStatusSimpleViewDto? {
            return toStatuses.firstOrNull {
                it.name.trim().equals(SPV_STATUS_NAME, ignoreCase = true)
            } ?: toStatuses.firstOrNull {
                isSpvStatusName(it.name)
            }
        }

        fun isRepairedStatus(
            statusId: Int?,
            statusName: String?,
            repairedIds: Set<Int>
        ): Boolean {
            if (statusId != null && statusId in repairedIds) return true
            val normalized = statusName?.trim().orEmpty()
            return normalized.equals(REPAIRED_STATUS_NAME, ignoreCase = true) ||
                normalized.contains(REPAIRED_STATUS_KEYWORD, ignoreCase = true)
        }

        fun parseTaskForm(raw: JsonElement, json: Json): TaskFormDto {
            return if (raw is JsonObject && raw.containsKey("Task")) {
                json.decodeFromJsonElement(TaskFormDto.serializer(), raw)
            } else {
                val singleTask = json.decodeFromJsonElement(TaskSummaryDto.serializer(), raw)
                TaskFormDto(task = singleTask)
            }
        }

        fun extractRawTaskAddress(raw: JsonElement): String? {
            val taskObj = (raw as? JsonObject)?.let { root ->
                (root["Task"] as? JsonObject) ?: root
            } ?: return null

            val directKeys = setOf(
                "address", "objectaddress", "clientaddress", "siteaddress",
                "workplaceaddress", "deliveryaddress", "location", "адрес"
            )
            for ((key, value) in taskObj.entries) {
                if (key.lowercase() in directKeys) {
                    val text = (value as? JsonPrimitive)?.takeIf { it.isString }?.content?.trim()
                    if (!text.isNullOrBlank() && !text.equals("null", ignoreCase = true)) {
                        return DateAndTextFormatter.cleanHtmlText(text)
                    }
                }
            }
            val arrayKeys = setOf("fieldvalues", "customfields", "attributes", "fields")
            for ((key, value) in taskObj.entries) {
                if (key.lowercase() !in arrayKeys) continue
                val arr = value as? JsonArray ?: continue
                for (el in arr) {
                    val obj = el as? JsonObject ?: continue
                    val fieldName = (
                        obj.stringField("FieldName")
                            ?: obj.stringField("Name")
                            ?: obj.stringField("Title")
                            ?: obj.stringField("Caption")
                        ).orEmpty().lowercase()
                    if (fieldName.contains("адрес") || fieldName.contains("address")) {
                        val fieldVal = (
                            obj.stringField("Value")
                                ?: obj.stringField("StringValue")
                                ?: obj.stringField("Text")
                                ?: obj.stringField("DisplayValue")
                            )?.trim()
                        if (!fieldVal.isNullOrBlank()) {
                            return DateAndTextFormatter.cleanHtmlText(fieldVal)
                        }
                    }
                }
            }
            return null
        }

        fun extractLifetimeStatusId(obj: JsonObject): Int? {
            return obj.intField("StatusId")
        }

        fun parseLifetimeEvent(
            obj: JsonObject,
            statusesById: Map<Int, TaskStatusDto> = emptyMap(),
            prioritiesById: Map<Int, TaskPriorityDto> = emptyMap(),
            servicesById: Map<Int, String> = emptyMap()
        ): TicketLifetimeEvent {
            val statusId = obj.intField("StatusId")
            val explicitStatus = obj.stringField("StatusName") ?: obj.stringField("Status")
            val statusName = explicitStatus?.takeIf { it.isNotBlank() }
                ?: statusId?.let { statusesById[it]?.name }
                ?: statusId?.let { "ID $it" }
                ?: ""

            val dateText = DateAndTextFormatter.formatIntraDate(obj.stringField("Date"))
            val editorName = obj.stringField("Editor")
                ?: obj.stringField("EditorName")
                ?: "Система"
            val comment = DateAndTextFormatter.cleanHtmlText(
                obj.stringField("Comments") ?: obj.stringField("Comment")
            )
            val isPublic = obj.boolField("IsPublic")

            val addedFiles = DateAndTextFormatter.parseLifetimeFileNames(obj.stringField("AddedFiles"))
            val removedFiles = DateAndTextFormatter.parseLifetimeFileNames(obj.stringField("RemovedFiles"))
            val allFiles = DateAndTextFormatter.parseLifetimeFileNames(obj.stringField("Files"))

            val changes = mutableListOf<String>()
            val executors = obj.stringField("Executors")
            if (!executors.isNullOrBlank()) {
                changes += "Исполнители: $executors"
            }
            val execGroup = obj.stringField("ExecutorsGroup") ?: obj.stringField("ExecutorGroup")
            if (!execGroup.isNullOrBlank()) {
                changes += "Группа исполнителей: $execGroup"
            }
            val creator = obj.stringField("Creator")
            if (!creator.isNullOrBlank()) {
                changes += "Заявитель: $creator"
            }
            val participants = obj.stringField("Participants") ?: obj.stringField("Observers")
            if (!participants.isNullOrBlank()) {
                changes += "Наблюдатели: $participants"
            }
            val priorityId = obj.intField("PriorityId")
            val priorityText = obj.stringField("Priority")
                ?: priorityId?.let { prioritiesById[it]?.name ?: "ID $it" }
            if (!priorityText.isNullOrBlank()) {
                changes += "Приоритет: $priorityText"
            }
            val serviceId = obj.intField("ServiceId")
            val serviceText = obj.stringField("Service")
                ?: serviceId?.let { servicesById[it] ?: "ID $it" }
            if (!serviceText.isNullOrBlank()) {
                changes += "Сервис: $serviceText"
            }
            val stage = obj.stringField("ServiceStage")
            if (!stage.isNullOrBlank()) {
                changes += "Этап сервиса: $stage"
            }
            val categories = obj.stringField("Categories")
            if (!categories.isNullOrBlank()) {
                changes += "Категории: $categories"
            }
            val assets = obj.stringField("Assets")
            if (!assets.isNullOrBlank()) {
                changes += "Активы: $assets"
            }
            val coordinators = obj.stringField("Coordinators")
            if (!coordinators.isNullOrBlank()) {
                changes += "Согласующие: $coordinators"
            }
            val title = obj.stringField("Name")
            if (!title.isNullOrBlank()) {
                changes += "Название: $title"
            }
            val desc = DateAndTextFormatter.cleanHtmlText(obj.stringField("Description"))
            if (desc.isNotBlank()) {
                changes += "Описание: $desc"
            }
            val deadlineRaw = obj.stringField("Deadline")
            if (!deadlineRaw.isNullOrBlank()) {
                changes += "Срок: ${DateAndTextFormatter.formatIntraDate(deadlineRaw)}"
            }
            val reactionRaw = obj.stringField("ReactionDate") ?: obj.stringField("ReactionDateFact")
            if (!reactionRaw.isNullOrBlank()) {
                changes += "Срок реакции: ${DateAndTextFormatter.formatIntraDate(reactionRaw)}"
            }
            val resolutionRaw = obj.stringField("ResolutionDateFact")
            if (!resolutionRaw.isNullOrBlank()) {
                changes += "Факт. выполнение: ${DateAndTextFormatter.formatIntraDate(resolutionRaw)}"
            }
            val completion = obj.stringField("CompletionStatus")
            if (!completion.isNullOrBlank()) {
                changes += "Итог выполнения: $completion"
            }
            val eval = obj.stringField("Evaluation") ?: obj.intField("EvaluationId")?.let { "ID $it" }
            if (!eval.isNullOrBlank()) {
                changes += "Оценка: $eval"
            }

            if (addedFiles.isEmpty() && removedFiles.isEmpty() && allFiles.isNotEmpty()) {
                changes += "Файлы в заявке: ${allFiles.joinToString(", ")}"
            }

            val handledKeys = setOf(
                "executors", "executorsgroup", "executorgroup", "creator", "participants", "observers",
                "priorityid", "priority", "serviceid", "service", "servicestage", "categories",
                "assets", "coordinators", "name", "description", "deadline", "reactiondate",
                "reactiondatefact", "resolutiondatefact", "completionstatus", "evaluation", "evaluationid"
            )
            obj.entries.forEach { (key, value) ->
                val lowerKey = key.lowercase()
                if (lowerKey in skippedLifetimeKeys || lowerKey in handledKeys) return@forEach
                val prim = value as? JsonPrimitive ?: return@forEach
                if (prim is JsonNull) return@forEach
                val text = DateAndTextFormatter.cleanHtmlText(prim.content)
                if (text.isNotBlank()) {
                    changes += "$key: $text"
                }
            }

            if (statusName.isBlank() && comment.isBlank() && addedFiles.isEmpty() && removedFiles.isEmpty() && changes.isEmpty()) {
                changes += "Обновление заявки"
            }

            return TicketLifetimeEvent(
                dateText = dateText,
                editorName = editorName,
                statusId = statusId,
                statusName = statusName,
                comment = comment,
                isPublic = isPublic,
                addedFiles = addedFiles,
                removedFiles = removedFiles,
                changes = changes
            )
        }
    }
}

internal fun JsonObject.stringField(key: String): String? {
    val el = this[key] ?: entries.firstOrNull { it.key.equals(key, ignoreCase = true) }?.value
    val prim = el as? JsonPrimitive ?: return null
    if (prim is JsonNull) return null
    return prim.content.trim().takeIf { it.isNotEmpty() }
}

internal fun JsonObject.intField(key: String): Int? {
    val el = this[key] ?: entries.firstOrNull { it.key.equals(key, ignoreCase = true) }?.value
    val prim = el as? JsonPrimitive ?: return null
    if (prim is JsonNull) return null
    return prim.intOrNull ?: prim.content.trim().toIntOrNull()
}

internal fun JsonObject.boolField(key: String): Boolean? {
    val el = this[key] ?: entries.firstOrNull { it.key.equals(key, ignoreCase = true) }?.value
    val prim = el as? JsonPrimitive ?: return null
    if (prim is JsonNull) return null
    return prim.booleanOrNull
}
