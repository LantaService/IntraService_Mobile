package com.lantaservice.intra.data.repository

import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.core.content.FileProvider
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.geo.GeoAddressSnapshot
import com.lantaservice.intra.data.geo.GeoLocationEngine
import com.lantaservice.intra.data.geo.ReverseGeocoderService
import com.lantaservice.intra.data.model.CurrentUserDto
import com.lantaservice.intra.data.model.IntraCustomFieldsLogic
import com.lantaservice.intra.data.model.IntraErrorDto
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.PendingPhoto
import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.PhotoDocumentTypeLock
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.TaskAttachment
import com.lantaservice.intra.data.model.TaskFormDto
import com.lantaservice.intra.data.model.TaskPriorityDto
import com.lantaservice.intra.data.model.TaskSaveValidator
import com.lantaservice.intra.data.model.TaskStatusDto
import com.lantaservice.intra.data.model.TaskStatusSimpleViewDto
import com.lantaservice.intra.data.model.TaskSummaryDto
import com.lantaservice.intra.data.model.TaskTypeFieldDef
import com.lantaservice.intra.data.model.TicketBucketsSnapshot
import com.lantaservice.intra.data.model.TicketCustomFieldsMeta
import com.lantaservice.intra.data.model.TicketDetail
import com.lantaservice.intra.data.model.TicketFilter
import com.lantaservice.intra.data.model.TicketItem
import com.lantaservice.intra.data.model.TicketLifetimeEvent
import com.lantaservice.intra.data.model.TicketSaveResult
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.model.extractFileTokensFromRaw
import com.lantaservice.intra.data.network.IntraApiService
import com.lantaservice.intra.util.IntraJson
import com.lantaservice.intra.data.network.IntraConnectionManager
import com.lantaservice.intra.data.network.ManagerPortalClient
import com.lantaservice.intra.data.network.SessionCredentialsProvider
import com.lantaservice.intra.data.network.VpnBlockedConnectionException
import com.lantaservice.intra.data.storage.OutboxSyncHelper
import com.lantaservice.intra.data.storage.OutboxSyncNotice
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.data.storage.PendingOutboxLogic
import com.lantaservice.intra.data.storage.PendingOutboxStorage
import com.lantaservice.intra.data.storage.SavedCredentials
import com.lantaservice.intra.data.storage.SecureSessionStorage
import com.lantaservice.intra.data.worker.TicketNotificationHelper
import com.lantaservice.intra.ui.detail.TaskDetailViewModel
import com.lantaservice.intra.util.AvrCounterParser
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.EquipmentScanParser
import com.lantaservice.intra.util.EquipmentScanResult
import com.lantaservice.intra.util.ImageCompressor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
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
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import retrofit2.Response
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.security.cert.CertPathValidatorException
import java.security.cert.CertificateExpiredException
import java.security.cert.CertificateNotYetValidException
import java.time.LocalDateTime
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.SSLException
import javax.net.ssl.SSLPeerUnverifiedException

class IntraHttpException(
    val httpCode: Int,
    message: String,
    val diagnostics: Map<String, String> = emptyMap()
) : IllegalStateException(message)

class PartialAttachmentSaveException(
    val attachedCount: Int,
    val httpCode: Int?,
    message: String,
    val diagnostics: Map<String, String> = emptyMap(),
    cause: Throwable? = null
) : IllegalStateException(message, cause)

class IntraNetworkException(
    message: String,
    val isVpnBlocked: Boolean = false,
    cause: Throwable? = null
) : IllegalStateException(message, cause)

sealed interface AuthState {
    data object Checking : AuthState
    data object Unauthenticated : AuthState
    data class Authenticated(val session: UserSession) : AuthState
}

data class TicketListSnapshot(
    val tickets: List<TicketItem>,
    val isResolvingHistory: Boolean
)

/**
 * Central repository enforcing authenticated-user-only API calls against the locked
 * IntraService server, email + login authentication, and ticket status classification.
 */
class IntraRepository(
    private val context: Context,
    private val api: IntraApiService,
    private val json: Json,
    private val credentialsProvider: SessionCredentialsProvider,
    private val connectionManager: IntraConnectionManager,
    private val sessionStorage: SecureSessionStorage,
    private val outboxStorage: PendingOutboxStorage,
    private val geoLocationEngine: GeoLocationEngine? = null,
    private val reverseGeocoderService: ReverseGeocoderService? = null
) {

    // Always require explicit login screen when app process starts cleanly
    private val _authState = MutableStateFlow<AuthState>(AuthState.Unauthenticated)
    val authState: StateFlow<AuthState> = _authState.asStateFlow()

    val unauthorizedEvents: Flow<Unit> = credentialsProvider.unauthorizedEvents

    private val _outboxEntries = MutableStateFlow<List<PendingOutboxEntry>>(emptyList())
    val outboxEntries: StateFlow<List<PendingOutboxEntry>> = _outboxEntries.asStateFlow()

    private val _isSyncingOutbox = MutableStateFlow(false)
    val isSyncingOutbox: StateFlow<Boolean> = _isSyncingOutbox.asStateFlow()

    private val _outboxSyncedEvents = MutableSharedFlow<OutboxSyncNotice>(extraBufferCapacity = 16)
    val outboxSyncedEvents: SharedFlow<OutboxSyncNotice> = _outboxSyncedEvents.asSharedFlow()

    private val _forcedLogoutNotice = MutableStateFlow<String?>(null)
    val forcedLogoutNotice: StateFlow<String?> = _forcedLogoutNotice.asStateFlow()

    private val _hasActiveDetailDraft = MutableStateFlow(false)
    val hasActiveDetailDraft: StateFlow<Boolean> = _hasActiveDetailDraft.asStateFlow()

    fun setHasActiveDetailDraft(active: Boolean) {
        _hasActiveDetailDraft.value = active
    }

    private class LivePrefetch(
        val userId: Int,
        val latestSnapshot: MutableStateFlow<TicketListSnapshot?>,
        val completion: Deferred<Result<TicketListSnapshot>>
    )

    private class LiveBucketsPrefetch(
        val userId: Int,
        val latestSnapshot: MutableStateFlow<TicketBucketsSnapshot?>,
        val completion: Deferred<Result<TicketBucketsSnapshot>>
    )

    val portalClient: ManagerPortalClient = ManagerPortalClient(
        json = json,
        resilientDns = connectionManager.resilientDns,
        baseOkHttpClient = connectionManager.sharedBaseClient()
    )

    private val repoScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val outboxSyncMutex = Mutex()
    private val statusesById = ConcurrentHashMap<Int, TaskStatusDto>()
    private val prioritiesById = ConcurrentHashMap<Int, TaskPriorityDto>()
    private val servicesById = ConcurrentHashMap<Int, String>()
    private val statusesLastLoadedAtMs: Long get() = statusTransitionEngine.statusesLastLoadedAtMs
    private val hasFullStatusCatalog: Boolean get() = statusTransitionEngine.hasFullStatusCatalog
    @Volatile
    private var prewarmedUserId: Int = -1
    @Volatile
    private var activePrefetchJob: LivePrefetch? = null
    @Volatile
    private var activeBucketsPrefetchJob: LiveBucketsPrefetch? = null
    private val cachedBucketsByUser = ConcurrentHashMap<Int, TicketBucketsSnapshot>()
    private val repairedHistoryCache = ConcurrentHashMap<String, Boolean>()
    private val locallyRepairedTaskIds = ConcurrentHashMap.newKeySet<Int>()
    private val appCompletedRepairedTickets = ConcurrentHashMap<Int, TicketItem>()
    private val ticketItemCache = ConcurrentHashMap<Int, TicketItem>()
    private val detailCache = ConcurrentHashMap<Int, TicketDetail>()
    private val detailFreshAtMs = ConcurrentHashMap<Int, Long>()
    private val inFlightDetailFetches = ConcurrentHashMap<Int, Deferred<Result<TicketDetail>>>()
    private val taskTypeFieldsCache = ConcurrentHashMap<String, List<TaskTypeFieldDef>>()
    private val taskTypeFetchedKeys = ConcurrentHashMap.newKeySet<String>()
    @Volatile
    private var activeDetailPrefetchJob: kotlinx.coroutines.Job? = null

    private val diskCacheStore = IntraDiskCacheStore(
        context = context,
        json = json,
        sessionStorage = sessionStorage,
        repoScope = repoScope
    )

    private val statusTransitionEngine = IntraStatusTransitionEngine(
        api = api,
        json = json,
        credentialsProvider = credentialsProvider,
        diskCacheStore = diskCacheStore,
        statusesById = statusesById,
        ticketItemCache = ticketItemCache,
        detailCache = detailCache,
        detailFreshAtMs = detailFreshAtMs,
        locallyRepairedTaskIds = locallyRepairedTaskIds,
        appCompletedRepairedTickets = appCompletedRepairedTickets,
        toIntraException = ::toIntraException
    )

    fun prewarmDiskCachesAsync() {
        repoScope.launch {
            runCatching {
                if (statusesById.isEmpty()) {
                    loadDiskStatusCatalog().forEach { statusesById[it.id] = it }
                }
                seedPersistedRepairedHintIntoCatalog()
                val lastUserId = diskCacheStore.getLastUserId()
                if (lastUserId > 0) {
                    warmCachesFromDisk(lastUserId)
                }
            }
        }
    }

    fun serverDisplayHost(): String = SessionCredentialsProvider.FIXED_BASE_URL
        .removePrefix("https://")
        .removePrefix("http://")

    fun currentUserDisplayName(): String =
        (authState.value as? AuthState.Authenticated)?.session?.displayName
            ?: credentialsProvider.currentSession()?.displayName.orEmpty()

    fun loadPrefilledCredentials(): SavedCredentials? = sessionStorage.load()

    fun saveRememberedCredentials(
        login: String,
        password: String,
        rememberMe: Boolean
    ) {
        sessionStorage.save(
            SavedCredentials(
                baseUrl = SessionCredentialsProvider.FIXED_BASE_URL,
                login = login,
                password = password,
                rememberMe = rememberMe
            )
        )
    }

    private fun resetInMemoryCaches() {
        repoScope.coroutineContext.cancelChildren()
        activePrefetchJob?.completion?.cancel()
        activePrefetchJob = null
        activeBucketsPrefetchJob?.completion?.cancel()
        activeBucketsPrefetchJob = null
        activeDetailPrefetchJob?.cancel()
        activeDetailPrefetchJob = null
        inFlightDetailFetches.values.forEach { it.cancel() }
        inFlightDetailFetches.clear()
        cachedBucketsByUser.clear()
        statusesById.clear()
        prioritiesById.clear()
        servicesById.clear()
        taskTypeFieldsCache.clear()
        taskTypeFetchedKeys.clear()
        statusTransitionEngine.statusesLastLoadedAtMs = 0L
        statusTransitionEngine.hasFullStatusCatalog = false
        prewarmedUserId = -1
        repairedHistoryCache.clear()
        locallyRepairedTaskIds.clear()
        appCompletedRepairedTickets.clear()
        ticketItemCache.clear()
        detailCache.clear()
        detailFreshAtMs.clear()
        _outboxEntries.value = emptyList()
        TaskDetailViewModel.clearStaticCaches()
    }

    fun clearInMemorySession() {
        credentialsProvider.clearSession()
        resetInMemoryCaches()
        _authState.value = AuthState.Unauthenticated
    }

    /**
     * Clears active in-memory session immediately before Activity finishes and closes app,
     * while preserving encrypted login fields and durable offline outbox files on disk.
     */
    fun logoutImmediate() {
        credentialsProvider.clearSession()
        resetInMemoryCaches()
        repoScope.launch {
            ImageCompressor.cleanupCacheDirs(context)
        }
    }

    fun clearForcedLogoutNotice() {
        _forcedLogoutNotice.value = null
    }

    fun forceLogoutToLogin(reason: String) {
        credentialsProvider.clearSession()
        resetInMemoryCaches()
        _forcedLogoutNotice.value = reason
        _authState.value = AuthState.Unauthenticated
    }

    fun handleUnauthorized() {
        credentialsProvider.clearSession()
        resetInMemoryCaches()
        _authState.value = AuthState.Unauthenticated
    }

    fun getCachedTicketsForUser(userId: Int): List<TicketItem> {
        if (prewarmedUserId == userId &&
            (ticketItemCache.isNotEmpty() || appCompletedRepairedTickets.isNotEmpty())
        ) {
            val activeCached = ticketItemCache.values
                .filter { isAllowedListStatusName(it.statusName) }
                .sortedByDescending { it.id }
            return mergeActiveWithAppCompletedRepaired(activeCached, appCompletedRepairedTickets.values)
        }
        warmCachesFromDisk(userId)
        if (ticketItemCache.isNotEmpty() || appCompletedRepairedTickets.isNotEmpty()) {
            val activeCached = ticketItemCache.values
                .filter { isAllowedListStatusName(it.statusName) }
                .sortedByDescending { it.id }
            return mergeActiveWithAppCompletedRepaired(activeCached, appCompletedRepairedTickets.values)
        }
        return emptyList()
    }

    fun getCachedTicketsForCurrentUser(): List<TicketItem> {
        val session = credentialsProvider.currentSession() ?: return emptyList()
        return getCachedTicketsForUser(session.userId)
    }

    fun getCachedBucketsForCurrentUser(): TicketBucketsSnapshot? {
        val session = credentialsProvider.currentSession() ?: return null
        warmCachesFromDisk(session.userId)
        return cachedBucketsByUser[session.userId]
    }

    fun notifyForCurrentUserTicketsAsync() {
        val session = credentialsProvider.currentSession() ?: return
        val items = getCachedTicketsForUser(session.userId)
        if (items.isNotEmpty()) {
            repoScope.launch {
                runCatching {
                    TicketNotificationHelper.processTicketsAndNotify(context, session.userId, items)
                }
            }
        }
    }

    fun getCachedDetailPreview(taskId: Int): TicketDetail? {
        detailCache[taskId]?.let { return it }
        val item = ticketItemCache[taskId] ?: return null
        val statuses = statusesById.values.toList()
        val repairedStatus = findCatalogRepairedStatus(statuses) ?: loadPersistedRepairedHint()
        val repairedIds = findRepairedStatusIds(statuses) + listOfNotNull(repairedStatus?.id)
        val isCurrRepaired = isRepairedStatus(item.statusId, item.statusName, repairedIds)
        val isEligible = isDirectRepairedEligibleStatus(item.statusName)
        return TicketDetail(
            id = item.id,
            name = item.name,
            description = item.descriptionPreview.ifBlank { "Загрузка подробного описания..." },
            statusId = item.statusId,
            statusName = item.statusName,
            priorityName = item.priorityName,
            serviceName = item.serviceName,
            creatorName = item.creatorName.ifBlank { "Не указан" },
            creatorPhone = item.creatorPhone,
            executors = item.executors.ifBlank {
                credentialsProvider.currentSession()?.displayName.orEmpty().ifBlank { "Текущий исполнитель" }
            },
            createdText = item.createdText,
            changedText = item.changedText,
            deadlineText = item.deadlineText,
            isOverdue = item.isOverdue,
            isCurrentlyRepaired = isCurrRepaired,
            hasHadRepairedStatus = item.hasHadRepairedStatus,
            canSetRepaired = !isCurrRepaired && (repairedStatus != null || isEligible),
            repairedStatusId = repairedStatus?.id,
            repairedStatusName = repairedStatus?.name ?: REPAIRED_STATUS_NAME,
            isCommentRequiredForRepaired = repairedStatus?.isCommentRequired ?: false,
            repairedUnavailableReason = null,
            canAttachFiles = true,
            canComment = true,
            attachments = emptyList(),
            history = emptyList(),
            addressText = DateAndTextFormatter.extractTicketAddress(
                title = item.name,
                description = item.descriptionPreview,
                explicitAddress = null
            ),
            categories = item.categories,
            typeName = item.typeName,
            isCartridgeCategory = TaskSaveValidator.isCartridgeCategory(
                categories = item.categories,
                serviceName = item.serviceName,
                typeName = item.typeName
            )
        )
    }

    fun getOutboxEntry(taskId: Int): PendingOutboxEntry? {
        val userId = credentialsProvider.currentSession()?.userId ?: return null
        return _outboxEntries.value.firstOrNull { it.taskId == taskId && it.userId == userId }
    }

    fun isTemporaryPhotoFile(file: File): Boolean = ImageCompressor.isInCacheUploads(context, file)

    fun cleanupTemporaryPhotos(photos: List<PendingPhoto>) =
        ImageCompressor.cleanupTemporaryUploadFiles(context, photos)

    suspend fun cancelOutboxEntry(taskId: Int) = withContext(Dispatchers.IO) {
        val userId = credentialsProvider.currentSession()?.userId ?: return@withContext
        outboxSyncMutex.withLock {
            val updated = PendingOutboxLogic.remove(outboxStorage.loadAll(), taskId, userId)
            outboxStorage.saveAll(updated)
            outboxStorage.deleteTaskPhotos(taskId)
            refreshOutboxFlowForUser(userId)
        }
    }

    fun triggerOutboxSyncAsync() {
        val session = credentialsProvider.currentSession() ?: return
        if (_outboxEntries.value.isEmpty()) {
            refreshOutboxFlowForUser(session.userId)
            if (_outboxEntries.value.isEmpty()) return
        }
        repoScope.launch {
            syncPendingOutboxNow()
        }
    }

    private fun refreshOutboxFlowForUser(userId: Int) {
        _outboxEntries.value = PendingOutboxLogic.filterForUser(outboxStorage.loadAll(), userId)
    }

    fun getPortalBaseUrl(): String = ManagerPortalHelper.normalizePortalBaseUrl(sessionStorage.loadPortalBaseUrl())

    fun getTelemetryKey(): String = sessionStorage.loadTelemetryKey()

    fun savePortalConfig(baseUrl: String, telemetryKey: String) {
        sessionStorage.savePortalBaseUrl(ManagerPortalHelper.normalizePortalBaseUrl(baseUrl))
        sessionStorage.saveTelemetryKey(telemetryKey.trim())
    }

    suspend fun checkPortalConfig(baseUrl: String): Result<String> {
        return portalClient.checkConfig(baseUrl)
    }

    suspend fun switchAdminWorkspaceMode(toEngineer: Boolean): Result<UserSession> = withContext(Dispatchers.IO) {
        val cur = credentialsProvider.currentSession()
            ?: (_authState.value as? AuthState.Authenticated)?.session
            ?: return@withContext Result.failure(IllegalStateException("Требуется авторизация"))
        if (!cur.isManagerRole) {
            return@withContext Result.failure(IllegalStateException("Доступно только менеджеру или администратору"))
        }
        if (!toEngineer) {
            val updated = cur.copy(workspaceMode = ManagerPortalHelper.MODE_MANAGER)
            credentialsProvider.setSession(updated)
            _authState.value = AuthState.Authenticated(updated)
            return@withContext Result.success(updated)
        }
        if (cur.userId > 0 && cur.hasIntraSession) {
            val updated = cur.copy(workspaceMode = ManagerPortalHelper.MODE_ENGINEER)
            credentialsProvider.setSession(updated)
            warmCachesFromDisk(updated.userId)
            refreshOutboxFlowForUser(updated.userId)
            startPrefetchBuckets(updated.userId)
            _authState.value = AuthState.Authenticated(updated)
            return@withContext Result.success(updated)
        }
        if (cur.login.isBlank() || cur.password.isEmpty()) {
            return@withContext Result.failure(
                IllegalStateException("Для режима инженера требуется вход по корпоративному логину IntraService")
            )
        }
        loginIntraOnly(
            cleanInput = cur.login,
            password = cur.password,
            rememberMe = true,
            portalRoleOverride = cur.role,
            portalTokenOverride = cur.portalToken,
            portalBaseUrlOverride = cur.portalBaseUrl,
            canSwitchToEngineerOverride = true,
            workspaceModeOverride = ManagerPortalHelper.MODE_ENGINEER
        )
    }

    suspend fun login(
        login: String,
        password: String,
        rememberMe: Boolean,
        isGpsReady: Boolean = true,
        gpsRequiredMessage: String = "Для входа инженера требуется включённая геолокация."
    ): Result<UserSession> = withContext(Dispatchers.IO) {
        try {
            _forcedLogoutNotice.value = null
            val cleanInput = login.trim()
            if (cleanInput.isEmpty() || password.isEmpty()) {
                return@withContext Result.failure(IllegalArgumentException("Введите логин или E-mail и пароль"))
            }

            val portalUrl = getPortalBaseUrl()
            if (portalUrl.isNotEmpty()) {
                val portalAuth = try {
                    portalClient.appAuth(portalUrl, cleanInput, password)
                } catch (rejected: PortalAuthRejectedException) {
                    return@withContext Result.failure(IllegalStateException(rejected.message ?: "Неверный логин или пароль"))
                } catch (_: Throwable) {
                    null
                }

                if (portalAuth != null &&
                    (portalAuth.role == ManagerPortalHelper.ROLE_MANAGER || portalAuth.role == ManagerPortalHelper.ROLE_ADMIN) &&
                    !portalAuth.token.isNullOrBlank()
                ) {
                    val fixedUrl = SessionCredentialsProvider.FIXED_BASE_URL
                    val session = UserSession(
                        baseUrl = fixedUrl,
                        login = portalAuth.username,
                        password = password,
                        authCookieHeader = null,
                        userId = portalAuth.intraUserId,
                        displayName = portalAuth.displayName,
                        email = null,
                        phone = null,
                        position = if (portalAuth.role == ManagerPortalHelper.ROLE_ADMIN) "Администратор" else "Менеджер",
                        roleType = null,
                        role = portalAuth.role,
                        portalToken = portalAuth.token,
                        portalBaseUrl = portalUrl,
                        canSwitchToEngineer = portalAuth.canSwitchToEngineer,
                        hasIntraSession = portalAuth.hasIntraSession,
                        workspaceMode = ManagerPortalHelper.MODE_MANAGER
                    )
                    credentialsProvider.setSession(session)
                    _authState.value = AuthState.Authenticated(session)
                    repoScope.launch {
                        runCatching {
                            sessionStorage.save(
                                SavedCredentials(
                                    baseUrl = fixedUrl,
                                    login = cleanInput,
                                    password = password,
                                    rememberMe = rememberMe
                                )
                            )
                        }
                        portalClient.sendTelemetryLog(
                            baseUrl = portalUrl,
                            telemetryKey = getTelemetryKey(),
                            eventType = "MANAGER_LOGIN_SUCCESS",
                            login = session.login,
                            fio = session.displayName,
                            message = "Вход в Отдел менеджера (${session.role})"
                        )
                    }
                    return@withContext Result.success(session)
                }
            }

            if (!isGpsReady) {
                return@withContext Result.failure(IllegalStateException(gpsRequiredMessage))
            }

            loginIntraOnly(
                cleanInput = cleanInput,
                password = password,
                rememberMe = rememberMe
            )
        } catch (t: Throwable) {
            Result.failure(toIntraException(t))
        }
    }

    private suspend fun loginIntraOnly(
        cleanInput: String,
        password: String,
        rememberMe: Boolean,
        portalRoleOverride: String = ManagerPortalHelper.ROLE_ENGINEER,
        portalTokenOverride: String? = null,
        portalBaseUrlOverride: String? = null,
        canSwitchToEngineerOverride: Boolean = false,
        workspaceModeOverride: String = ManagerPortalHelper.MODE_ENGINEER
    ): Result<UserSession> {
        try {
            val fixedUrl = SessionCredentialsProvider.FIXED_BASE_URL
            val hintedLogin = diskCacheStore.getAuthLoginHint(cleanInput)

            // Fast path: if we already resolved the server login for this input/email before, try it in 1 round-trip
            if (!hintedLogin.isNullOrBlank() && !hintedLogin.equals(cleanInput, ignoreCase = true)) {
                val hintedHeader = SessionCredentialsProvider.buildBasicAuthHeader(hintedLogin, password)
                val hintedResp = api.getCurrentUserInfo(
                    getCurrentUserInfo = true,
                    explicitAuthHeader = hintedHeader
                )
                if (hintedResp.isSuccessful) {
                    val user = hintedResp.body()
                    if (user != null) {
                        return completeLoginSession(
                            user = user,
                            authLogin = user.login?.takeIf { it.isNotBlank() } ?: hintedLogin,
                            storedLoginInput = cleanInput,
                            password = password,
                            cookieHeader = null,
                            fixedUrl = fixedUrl,
                            rememberMe = rememberMe,
                            portalRoleOverride = portalRoleOverride,
                            portalTokenOverride = portalTokenOverride,
                            portalBaseUrlOverride = portalBaseUrlOverride,
                            canSwitchToEngineerOverride = canSwitchToEngineerOverride,
                            workspaceModeOverride = workspaceModeOverride
                        )
                    }
                }
            }

            // Stage 1: Direct Basic Auth with user input
            val directHeader = SessionCredentialsProvider.buildBasicAuthHeader(cleanInput, password)
            val directResp = api.getCurrentUserInfo(
                getCurrentUserInfo = true,
                explicitAuthHeader = directHeader
            )
            if (directResp.isSuccessful) {
                val user = directResp.body()
                    ?: return Result.failure(
                        IllegalStateException("Сервер вернул пустой профиль пользователя")
                    )
                return completeLoginSession(
                    user = user,
                    authLogin = user.login?.takeIf { it.isNotBlank() } ?: cleanInput,
                    storedLoginInput = cleanInput,
                    password = password,
                    cookieHeader = null,
                    fixedUrl = fixedUrl,
                    rememberMe = rememberMe,
                    portalRoleOverride = portalRoleOverride,
                    portalTokenOverride = portalTokenOverride,
                    portalBaseUrlOverride = portalBaseUrlOverride,
                    canSwitchToEngineerOverride = canSwitchToEngineerOverride,
                    workspaceModeOverride = workspaceModeOverride
                )
            }

            if (directResp.code() !in setOf(401, 403)) {
                return Result.failure(IllegalStateException(parseErrorMessage(directResp)))
            }

            // Stage 2: If email entered (e.g. engineer@lantaservice.com), try Basic Auth with local-part
            val localPart = extractEmailLocalPart(cleanInput)
            if (!localPart.isNullOrBlank()) {
                val localHeader = SessionCredentialsProvider.buildBasicAuthHeader(localPart, password)
                val localResp = api.getCurrentUserInfo(
                    getCurrentUserInfo = true,
                    explicitAuthHeader = localHeader
                )
                if (localResp.isSuccessful) {
                    val user = localResp.body()
                    val emailMatches = user != null && (
                        user.email.isNullOrBlank() ||
                            user.email.trim().equals(cleanInput, ignoreCase = true)
                        )
                    if (user != null && emailMatches) {
                        return completeLoginSession(
                            user = user,
                            authLogin = user.login?.takeIf { it.isNotBlank() } ?: localPart,
                            storedLoginInput = cleanInput,
                            password = password,
                            cookieHeader = null,
                            fixedUrl = fixedUrl,
                            rememberMe = rememberMe,
                            portalRoleOverride = portalRoleOverride,
                            portalTokenOverride = portalTokenOverride,
                            portalBaseUrlOverride = portalBaseUrlOverride,
                            canSwitchToEngineerOverride = canSwitchToEngineerOverride,
                            workspaceModeOverride = workspaceModeOverride
                        )
                    }
                }
            }

            // Stage 3: Web-form login resolving any email / domain login on server -> fetch user profile
            val cookieHeader = connectionManager.authenticateViaWebForm(cleanInput, password)
            if (!cookieHeader.isNullOrBlank()) {
                connectionManager.fetchCurrentUserWithCookie(cookieHeader).use { userResp ->
                    if (userResp.isSuccessful) {
                        val bodyText = userResp.body?.string().orEmpty()
                        val user = runCatching {
                            json.decodeFromString(CurrentUserDto.serializer(), bodyText)
                        }.getOrNull()
                        if (user != null) {
                            val resolvedLogin = user.login?.trim().orEmpty()
                            if (resolvedLogin.isNotEmpty()) {
                                val verifyBasic = api.getCurrentUserInfo(
                                    getCurrentUserInfo = true,
                                    explicitAuthHeader = SessionCredentialsProvider.buildBasicAuthHeader(
                                        resolvedLogin,
                                        password
                                    )
                                )
                                if (verifyBasic.isSuccessful) {
                                    return completeLoginSession(
                                        user = user,
                                        authLogin = resolvedLogin,
                                        storedLoginInput = cleanInput,
                                        password = password,
                                        cookieHeader = null,
                                        fixedUrl = fixedUrl,
                                        rememberMe = rememberMe,
                                        portalRoleOverride = portalRoleOverride,
                                        portalTokenOverride = portalTokenOverride,
                                        portalBaseUrlOverride = portalBaseUrlOverride,
                                        canSwitchToEngineerOverride = canSwitchToEngineerOverride,
                                        workspaceModeOverride = workspaceModeOverride
                                    )
                                }
                            }
                            return completeLoginSession(
                                user = user,
                                authLogin = resolvedLogin.ifBlank { cleanInput },
                                storedLoginInput = cleanInput,
                                password = password,
                                cookieHeader = cookieHeader,
                                fixedUrl = fixedUrl,
                                rememberMe = rememberMe,
                                portalRoleOverride = portalRoleOverride,
                                portalTokenOverride = portalTokenOverride,
                                portalBaseUrlOverride = portalBaseUrlOverride,
                                canSwitchToEngineerOverride = canSwitchToEngineerOverride,
                                workspaceModeOverride = workspaceModeOverride
                            )
                        }
                    }
                }
            }

            return Result.failure(IllegalStateException("Неверный логин, E-mail или пароль"))
        } catch (t: Throwable) {
            return Result.failure(toIntraException(t))
        }
    }

    private fun completeLoginSession(
        user: CurrentUserDto,
        authLogin: String,
        storedLoginInput: String,
        password: String,
        cookieHeader: String?,
        fixedUrl: String,
        rememberMe: Boolean,
        portalRoleOverride: String = ManagerPortalHelper.ROLE_ENGINEER,
        portalTokenOverride: String? = null,
        portalBaseUrlOverride: String? = null,
        canSwitchToEngineerOverride: Boolean = false,
        workspaceModeOverride: String = ManagerPortalHelper.MODE_ENGINEER
    ): Result<UserSession> {
        if (user.isArchive == true) {
            return Result.failure(IllegalStateException("Учетная запись находится в архиве"))
        }

        val session = UserSession(
            baseUrl = fixedUrl,
            login = authLogin,
            password = password,
            authCookieHeader = cookieHeader,
            userId = user.id,
            displayName = user.name?.takeIf { it.isNotBlank() } ?: authLogin,
            email = user.email,
            phone = user.mobilePhone?.takeIf { it.isNotBlank() } ?: user.phone,
            position = user.position,
            roleType = user.roleType,
            role = portalRoleOverride,
            portalToken = portalTokenOverride,
            portalBaseUrl = portalBaseUrlOverride ?: getPortalBaseUrl().takeIf { it.isNotEmpty() },
            canSwitchToEngineer = canSwitchToEngineerOverride,
            hasIntraSession = true,
            workspaceMode = workspaceModeOverride
        )

        credentialsProvider.setSession(session)
        warmCachesFromDisk(session.userId)
        refreshOutboxFlowForUser(session.userId)
        // Start two-wave 6-bucket prefetch immediately BEFORE switching Compose navigation gate
        startPrefetchBuckets(session.userId)
        _authState.value = AuthState.Authenticated(session)

        repoScope.launch {
            runCatching {
                sessionStorage.save(
                    SavedCredentials(
                        baseUrl = fixedUrl,
                        login = storedLoginInput,
                        password = password,
                        rememberMe = rememberMe
                    )
                )
            }
            runCatching {
                diskCacheStore.saveLastUserAndAuthHint(session.userId, storedLoginInput, authLogin)
            }
            val pUrl = getPortalBaseUrl()
            if (pUrl.isNotEmpty()) {
                val tk = getTelemetryKey()
                portalClient.sendTelemetryLog(
                    baseUrl = pUrl,
                    telemetryKey = tk,
                    eventType = "LOGIN_SUCCESS",
                    login = session.login,
                    fio = session.displayName,
                    message = "Успешная авторизация Android"
                )
                val cachedGeo = geoLocationEngine?.getCachedSnapshot()
                if (cachedGeo != null && !session.isManagerRole) {
                    portalClient.sendTelemetryGeo(
                        baseUrl = pUrl,
                        telemetryKey = tk,
                        login = session.login,
                        fio = session.displayName,
                        lat = cachedGeo.latitude,
                        lon = cachedGeo.longitude,
                        accuracy = cachedGeo.accuracyMeters.toDouble(),
                        address = cachedGeo.fullAddress,
                        eventType = "LOGIN"
                    )
                }
            }
            if (_outboxEntries.value.isNotEmpty()) {
                syncPendingOutboxNow()
            }
        }
        return Result.success(session)
    }

    private fun warmCachesFromDisk(userId: Int) {
        if (statusesById.isEmpty()) {
            loadDiskStatusCatalog().forEach { statusesById[it.id] = it }
        }
        seedPersistedRepairedHintIntoCatalog()
        if (prewarmedUserId != userId) {
            repairedHistoryCache.clear()
            appCompletedRepairedTickets.clear()
            ticketItemCache.clear()
            detailCache.clear()
            detailFreshAtMs.clear()
            prewarmedUserId = userId
        }
        if (taskTypeFieldsCache.isEmpty()) {
            loadTaskTypeFieldsDiskCache().forEach { (k, v) ->
                if (v.isNotEmpty()) {
                    taskTypeFieldsCache[k] = v
                    taskTypeFetchedKeys.add(k)
                }
            }
        }
        if (detailCache.isEmpty()) {
            loadDetailDiskCache(userId).forEach { d ->
                detailCache.putIfAbsent(d.id, d)
            }
        }
        if (repairedHistoryCache.isEmpty()) {
            loadRepairedHistoryDiskCache(userId).forEach { (k, v) -> repairedHistoryCache[k] = v }
        }
        if (appCompletedRepairedTickets.isEmpty()) {
            loadAppCompletedRepairedDiskCache(userId).forEach { item ->
                if (IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)) {
                    appCompletedRepairedTickets[item.id] = item
                    locallyRepairedTaskIds.add(item.id)
                }
            }
        }
        if (ticketItemCache.isEmpty()) {
            loadTicketListCacheFromDisk(userId)
                .filter { isAllowedListStatusName(it.statusName) }
                .forEach { ticketItemCache[it.id] = it }
            appCompletedRepairedTickets.values.forEach { completed ->
                ticketItemCache.putIfAbsent(completed.id, completed)
            }
        }
        if (!cachedBucketsByUser.containsKey(userId)) {
            loadBucketCacheFromDisk(userId)?.let { snap ->
                cachedBucketsByUser[userId] = snap
                (snap.inWork + snap.completed + snap.requiresDocument + snap.observer + snap.closed + snap.rejected)
                    .forEach { ticketItemCache.putIfAbsent(it.id, it) }
            }
        }
    }

    /**
     * Authenticates without mutating _authState; shared by background sync worker and alert polling.
     */
    suspend fun refreshTicketsForBackgroundAlerts(): Result<Unit> = withContext(Dispatchers.IO) {
        try {
            val currentSession = credentialsProvider.currentSession()
            if (currentSession != null) {
                if (currentSession.shouldOpenManagerPortal) {
                    return@withContext Result.success(Unit)
                }
                val res = executeOpenTicketsFetch(skipLifetimeCheck = true) { }
                return@withContext res.map { }
            }

            val saved = sessionStorage.load() ?: return@withContext Result.success(Unit)
            if (!saved.rememberMe || saved.login.isBlank() || saved.password.isEmpty()) {
                return@withContext Result.success(Unit)
            }
            val resolved = authenticateTemporarySession(saved.login.trim(), saved.password)
                ?: return@withContext Result.success(Unit)
            if (resolved.isArchive == true) return@withContext Result.success(Unit)

            val tempSession = UserSession(
                baseUrl = SessionCredentialsProvider.FIXED_BASE_URL,
                login = resolved.resolvedLogin,
                password = saved.password,
                authCookieHeader = resolved.cookieHeader,
                userId = resolved.user.id,
                displayName = resolved.user.name?.takeIf { it.isNotBlank() } ?: resolved.resolvedLogin,
                email = resolved.user.email,
                phone = resolved.user.mobilePhone?.takeIf { it.isNotBlank() } ?: resolved.user.phone,
                position = resolved.user.position,
                roleType = resolved.user.roleType
            )

            credentialsProvider.setSession(tempSession)
            try {
                val res = executeOpenTicketsFetch(skipLifetimeCheck = true) { }
                res.map { }
            } finally {
                if (_authState.value !is AuthState.Authenticated) {
                    credentialsProvider.clearSession()
                }
            }
        } catch (t: Throwable) {
            Result.failure(t)
        }
    }

    private data class BackgroundAuthResult(
        val user: CurrentUserDto,
        val resolvedLogin: String,
        val cookieHeader: String?,
        val isArchive: Boolean?
    )

    private suspend fun authenticateTemporarySession(
        cleanInput: String,
        password: String
    ): BackgroundAuthResult? {
        val hintedLogin = diskCacheStore.getAuthLoginHint(cleanInput)
        if (!hintedLogin.isNullOrBlank() && !hintedLogin.equals(cleanInput, ignoreCase = true)) {
            val resp = api.getCurrentUserInfo(
                getCurrentUserInfo = true,
                explicitAuthHeader = SessionCredentialsProvider.buildBasicAuthHeader(hintedLogin, password)
            )
            if (resp.isSuccessful && resp.body() != null) {
                val u = resp.body()!!
                return BackgroundAuthResult(u, u.login?.takeIf { it.isNotBlank() } ?: hintedLogin, null, u.isArchive)
            }
        }

        val directResp = api.getCurrentUserInfo(
            getCurrentUserInfo = true,
            explicitAuthHeader = SessionCredentialsProvider.buildBasicAuthHeader(cleanInput, password)
        )
        if (directResp.isSuccessful && directResp.body() != null) {
            val u = directResp.body()!!
            return BackgroundAuthResult(u, u.login?.takeIf { it.isNotBlank() } ?: cleanInput, null, u.isArchive)
        }

        val localPart = extractEmailLocalPart(cleanInput)
        if (!localPart.isNullOrBlank()) {
            val localResp = api.getCurrentUserInfo(
                getCurrentUserInfo = true,
                explicitAuthHeader = SessionCredentialsProvider.buildBasicAuthHeader(localPart, password)
            )
            val u = localResp.body()
            if (localResp.isSuccessful && u != null &&
                (u.email.isNullOrBlank() || u.email.trim().equals(cleanInput, ignoreCase = true))
            ) {
                return BackgroundAuthResult(u, u.login?.takeIf { it.isNotBlank() } ?: localPart, null, u.isArchive)
            }
        }

        val cookieHeader = connectionManager.authenticateViaWebForm(cleanInput, password)
        if (!cookieHeader.isNullOrBlank()) {
            connectionManager.fetchCurrentUserWithCookie(cookieHeader).use { userResp ->
                if (userResp.isSuccessful) {
                    val user = runCatching {
                        json.decodeFromString(CurrentUserDto.serializer(), userResp.body?.string().orEmpty())
                    }.getOrNull()
                    if (user != null) {
                        val resolvedLogin = user.login?.trim().orEmpty().ifBlank { cleanInput }
                        return BackgroundAuthResult(user, resolvedLogin, cookieHeader, user.isArchive)
                    }
                }
            }
        }
        return null
    }

    private fun startPrefetchBuckets(userId: Int) {
        val current = activeBucketsPrefetchJob
        if (current != null && current.userId == userId && current.completion.isActive) return
        val latestSnap = MutableStateFlow<TicketBucketsSnapshot?>(null)
        val deferred = repoScope.async {
            executeAllTicketBucketsProgressive { snap ->
                latestSnap.value = snap
            }
        }
        activeBucketsPrefetchJob = LiveBucketsPrefetch(userId, latestSnap, deferred)
    }

    private fun startPrefetchOpenTickets(userId: Int) {
        val current = activePrefetchJob
        if (current != null && current.userId == userId && current.completion.isActive) return
        val latestSnap = MutableStateFlow<TicketListSnapshot?>(null)
        val deferred = repoScope.async {
            executeOpenTicketsFetch { snap ->
                latestSnap.value = snap
            }
        }
        activePrefetchJob = LivePrefetch(userId, latestSnap, deferred)
    }

    suspend fun loadOpenTicketsProgressive(
        onProgress: suspend (TicketListSnapshot) -> Unit
    ): Result<TicketListSnapshot> = withContext(Dispatchers.IO) {
        val session = try {
            requireAuthenticatedSession()
        } catch (t: Throwable) {
            return@withContext Result.failure(toIntraException(t))
        }
        val inFlight = activePrefetchJob
        if (inFlight != null && inFlight.userId == session.userId) {
            activePrefetchJob = null
            val prefetched = coroutineScope {
                val forwarder = launch {
                    inFlight.latestSnapshot.filterNotNull().collect { snap ->
                        onProgress(snap)
                    }
                }
                val res = inFlight.completion.await()
                forwarder.cancel()
                res
            }
            if (prefetched.isSuccess) {
                prefetched.getOrNull()?.let { onProgress(it) }
                return@withContext prefetched
            }
        }
        executeOpenTicketsFetch(onProgress = onProgress)
    }

    private suspend fun executeOpenTicketsFetch(
        skipLifetimeCheck: Boolean = false,
        onProgress: suspend (TicketListSnapshot) -> Unit
    ): Result<TicketListSnapshot> = withContext(Dispatchers.IO) {
        try {
            val session = requireAuthenticatedSession()
            warmCachesFromDisk(session.userId)

            val haveUsableStatusFilter = statusesById.isNotEmpty() && findAllowedListStatusIds(statusesById.values).isNotEmpty()
            val cachedStatuses = statusesById.values.toList()
            if (!hasFullStatusCatalog || (System.currentTimeMillis() - statusesLastLoadedAtMs) >= STATUS_CACHE_TTL_MS) {
                repoScope.launch { runCatching { refreshStatusCatalog(forceRefresh = true) } }
            }

            val allowedStatusIdsCsv = if (haveUsableStatusFilter) {
                findAllowedListStatusIds(cachedStatuses)
                    .takeIf { it.isNotEmpty() }
                    ?.joinToString(",")
            } else {
                null
            }

            val statuses: List<TaskStatusDto>
            val page1Resp: Response<com.lantaservice.intra.data.model.TaskListResponseDto>
            if (haveUsableStatusFilter && !allowedStatusIdsCsv.isNullOrBlank()) {
                statuses = cachedStatuses
                page1Resp = api.getTasks(
                    executorIds = session.userId.toString(),
                    statusIds = allowedStatusIdsCsv,
                    pageSize = 200,
                    page = 1
                )
            } else {
                val pair = coroutineScope {
                    val catDeferred = async { runCatching { refreshStatusCatalog(forceRefresh = true) }.getOrDefault(emptyList()) }
                    val tasksDeferred = async {
                        api.getTasks(
                            executorIds = session.userId.toString(),
                            statusIds = null,
                            pageSize = 200,
                            page = 1
                        )
                    }
                    catDeferred.await() to tasksDeferred.await()
                }
                statuses = pair.first
                page1Resp = pair.second
            }

            val repairedIds = findRepairedStatusIds(statuses)
            val effectiveStatusFilterCsv = allowedStatusIdsCsv
                ?: findAllowedListStatusIds(statuses).takeIf { it.isNotEmpty() }?.joinToString(",")

            val collectedTasks = mutableListOf<TaskSummaryDto>()
            val mergedStatuses = LinkedHashMap<Int, TaskStatusDto>(statusesById).apply {
                statuses.forEach { put(it.id, it) }
            }
            val mergedPriorities = LinkedHashMap<Int, TaskPriorityDto>(prioritiesById)
            val mergedServices = LinkedHashMap<Int, String>(servicesById)

            if (!page1Resp.isSuccessful) {
                throw IllegalStateException(parseErrorMessage(page1Resp))
            }
            val page1Body = page1Resp.body()
            if (page1Body != null) {
                collectedTasks += page1Body.tasks
                page1Body.statuses.forEach { mergedStatuses[it.id] = it }
                page1Body.priorities.forEach { mergedPriorities[it.id] = it }
                page1Body.services.forEach { mergedServices[it.id] = it.name }

                val totalPages = (page1Body.paginator?.pageCount ?: 1).coerceIn(1, 10)
                if (totalPages > 1 && page1Body.tasks.isNotEmpty()) {
                    val page1Preview = buildTicketItems(
                        collectedTasks = collectedTasks,
                        mergedStatuses = mergedStatuses,
                        mergedPriorities = mergedPriorities,
                        mergedServices = mergedServices,
                        allRepairedIds = findRepairedStatusIds(mergedStatuses.values) + repairedIds
                    )
                    if (page1Preview.isNotEmpty()) {
                        onProgress(TicketListSnapshot(page1Preview, isResolvingHistory = true))
                    }

                    val extraResponses = coroutineScope {
                        (2..totalPages).map { p ->
                            async {
                                api.getTasks(
                                    executorIds = session.userId.toString(),
                                    statusIds = effectiveStatusFilterCsv,
                                    pageSize = 200,
                                    page = p
                                )
                            }
                        }.awaitAll()
                    }
                    extraResponses.forEach { resp ->
                        if (resp.isSuccessful) {
                            val b = resp.body()
                            if (b != null) {
                                collectedTasks += b.tasks
                                b.statuses.forEach { mergedStatuses[it.id] = it }
                                b.priorities.forEach { mergedPriorities[it.id] = it }
                                b.services.forEach { mergedServices[it.id] = it.name }
                            }
                        }
                    }
                }
            }

            statusesById.putAll(mergeStatusCatalog(statusesById, mergedStatuses.values))
            persistRepairedHintIfPresent(statusesById.values)
            prioritiesById.putAll(mergedPriorities)
            servicesById.putAll(mergedServices)
            val allRepairedIds = findRepairedStatusIds(statusesById.values) + repairedIds
            val since30Iso = IntraCustomFieldsLogic.thirtyDaysAgoIsoDate()
            val serverCompletedIds = (allRepairedIds + findClosedStatusIds(statusesById.values))
                .takeIf { it.isNotEmpty() }
                ?.joinToString(",")
            val serverCompletedTasks = if (!serverCompletedIds.isNullOrBlank()) {
                coroutineScope {
                    val liveD = async {
                        runCatching {
                            fetchPagedFilteredTasks(
                                executorIds = session.userId.toString(),
                                observerIds = null,
                                statusIds = serverCompletedIds,
                                archive = false,
                                changedMoreThan = since30Iso,
                                maxPages = 3,
                                mergedStatuses = mergedStatuses,
                                mergedPriorities = mergedPriorities,
                                mergedServices = mergedServices
                            )
                        }.getOrDefault(emptyList())
                    }
                    val archD = async {
                        runCatching {
                            fetchPagedFilteredTasks(
                                executorIds = session.userId.toString(),
                                observerIds = null,
                                statusIds = serverCompletedIds,
                                archive = true,
                                changedMoreThan = since30Iso,
                                maxPages = 3,
                                mergedStatuses = mergedStatuses,
                                mergedPriorities = mergedPriorities,
                                mergedServices = mergedServices
                            )
                        }.getOrDefault(emptyList())
                    }
                    liveD.await() + archD.await()
                }
            } else {
                emptyList()
            }

            val serverCompletedItems = buildTicketItems(
                collectedTasks = serverCompletedTasks,
                mergedStatuses = mergedStatuses,
                mergedPriorities = mergedPriorities,
                mergedServices = mergedServices,
                allRepairedIds = allRepairedIds,
                applyAllowedStatusFilter = false,
                includeClosed = true,
                mergeAppCompleted = false
            ).filter { item ->
                IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)
            }.map { item ->
                item.copy(hasHadRepairedStatus = true, isLifetimeChecked = true)
            }

            val activeItems = buildTicketItems(
                collectedTasks = collectedTasks,
                mergedStatuses = mergedStatuses,
                mergedPriorities = mergedPriorities,
                mergedServices = mergedServices,
                allRepairedIds = allRepairedIds,
                mergeAppCompleted = false
            )
            val initialItems = mergeActiveWithAppCompletedRepaired(
                activeItems = activeItems,
                appCompletedItems = serverCompletedItems + appCompletedRepairedTickets.values
                    .filter { IntraCustomFieldsLogic.isWithinLast30Days(it.changedRaw, it.changedText) }
            )
            saveTicketListCache(session.userId, initialItems)

            val needHistoryCheck = initialItems.filter { !it.isLifetimeChecked }
            if (skipLifetimeCheck || needHistoryCheck.isEmpty()) {
                val finalSnap = TicketListSnapshot(initialItems, isResolvingHistory = false)
                onProgress(finalSnap)
                repoScope.launch {
                    runCatching {
                        TicketNotificationHelper.processTicketsAndNotify(context, session.userId, initialItems)
                    }
                }
                return@withContext Result.success(finalSnap)
            }

            onProgress(TicketListSnapshot(initialItems, isResolvingHistory = true))

            val semaphore = Semaphore(12)
            val resolvedMap = ConcurrentHashMap<Int, Boolean>()

            coroutineScope {
                needHistoryCheck.map { item ->
                    async {
                        semaphore.withPermit {
                            val hadRepaired = checkTaskHadRepairedInLifetime(item.id, allRepairedIds)
                            if (hadRepaired != null) {
                                repairedHistoryCache[lifetimeCacheKey(item.id, item.changedRaw)] = hadRepaired
                                resolvedMap[item.id] = hadRepaired
                            }
                        }
                    }
                }.awaitAll()
            }

            val updatedItems = initialItems.map { item ->
                val resolved = resolvedMap[item.id]
                if (resolved == null) {
                    item.copy(isLifetimeChecked = true)
                } else {
                    item.copy(
                        hasHadRepairedStatus = item.hasHadRepairedStatus || resolved,
                        isLifetimeChecked = true
                    )
                }
            }
            val finalSnap = TicketListSnapshot(updatedItems, isResolvingHistory = false)
            onProgress(finalSnap)
            saveTicketListCache(session.userId, updatedItems)
            if (resolvedMap.isNotEmpty()) {
                repoScope.launch { saveRepairedHistoryDiskCache(session.userId) }
            }
            repoScope.launch {
                runCatching {
                    TicketNotificationHelper.processTicketsAndNotify(context, session.userId, updatedItems)
                }
            }
            Result.success(finalSnap)
        } catch (t: Throwable) {
            Result.failure(toIntraException(t))
        }
    }

    suspend fun loadFilteredTickets(filter: TicketFilter): Result<TicketListSnapshot> = withContext(Dispatchers.IO) {
        if (filter == TicketFilter.ALL) {
            return@withContext executeOpenTicketsFetch { }
        }
        try {
            val session = requireAuthenticatedSession()
            warmCachesFromDisk(session.userId)
            if (statusesById.isEmpty() || !hasFullStatusCatalog) {
                runCatching { refreshStatusCatalog(forceRefresh = false) }
            }
            val mergedStatuses = LinkedHashMap<Int, TaskStatusDto>(statusesById)
            val mergedPriorities = LinkedHashMap<Int, TaskPriorityDto>(prioritiesById)
            val mergedServices = LinkedHashMap<Int, String>(servicesById)
            val catalogValues = mergedStatuses.values

            when (filter) {
                TicketFilter.REQUIRES_DOCUMENT -> {
                    val docStatusIds = findDocumentRequiredStatusIds(catalogValues)
                    if (docStatusIds.isNotEmpty()) {
                        val collected = fetchPagedFilteredTasks(
                            executorIds = session.userId.toString(),
                            observerIds = null,
                            statusIds = docStatusIds.joinToString(","),
                            archive = null,
                            maxPages = 5,
                            mergedStatuses = mergedStatuses,
                            mergedPriorities = mergedPriorities,
                            mergedServices = mergedServices
                        )
                        val items = buildTicketItems(
                            collectedTasks = collected,
                            mergedStatuses = mergedStatuses,
                            mergedPriorities = mergedPriorities,
                            mergedServices = mergedServices,
                            allRepairedIds = findRepairedStatusIds(mergedStatuses.values),
                            applyAllowedStatusFilter = false,
                            includeClosed = false,
                            mergeAppCompleted = false
                        )
                        return@withContext Result.success(TicketListSnapshot(items, isResolvingHistory = false))
                    }
                    val openRes = executeOpenTicketsFetch { }
                    return@withContext openRes.map { snap ->
                        TicketListSnapshot(
                            tickets = snap.tickets.filter { !it.hasAvrAttached && !it.hasHadRepairedStatus && !it.isClosed },
                            isResolvingHistory = false
                        )
                    }
                }

                TicketFilter.OBSERVER -> {
                    val collected = fetchPagedFilteredTasks(
                        executorIds = null,
                        observerIds = session.userId.toString(),
                        statusIds = null,
                        archive = null,
                        changedMoreThan = null,
                        maxPages = 5,
                        mergedStatuses = mergedStatuses,
                        mergedPriorities = mergedPriorities,
                        mergedServices = mergedServices
                    )
                    val items = buildTicketItems(
                        collectedTasks = collected,
                        mergedStatuses = mergedStatuses,
                        mergedPriorities = mergedPriorities,
                        mergedServices = mergedServices,
                        allRepairedIds = findRepairedStatusIds(mergedStatuses.values),
                        applyAllowedStatusFilter = false,
                        includeClosed = true,
                        isObserverFlag = true,
                        mergeAppCompleted = false
                    ).mapNotNull { item ->
                        if (item.isRejected || isRejectedStatusName(item.statusName)) return@mapNotNull null
                        val stKey = normalizeStatusKey(item.statusName)
                        val isDone = item.hasHadRepairedStatus || item.isClosed || stKey.contains("закрыт")
                        if (isDone) {
                            if (IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)) {
                                item.copy(hasHadRepairedStatus = true, isLifetimeChecked = true)
                            } else {
                                null
                            }
                        } else {
                            item
                        }
                    }
                    return@withContext Result.success(TicketListSnapshot(items, isResolvingHistory = false))
                }

                TicketFilter.CLOSED -> {
                    val closedIdsCsv = findClosedStatusIds(catalogValues)
                        .takeIf { it.isNotEmpty() }
                        ?.joinToString(",")
                    val since30Iso = IntraCustomFieldsLogic.thirtyDaysAgoIsoDate()
                    val pair = coroutineScope {
                        val archDeferred = async {
                            runCatching {
                                fetchPagedFilteredTasks(
                                    executorIds = session.userId.toString(),
                                    observerIds = null,
                                    statusIds = closedIdsCsv,
                                    archive = true,
                                    changedMoreThan = since30Iso,
                                    maxPages = 3,
                                    mergedStatuses = mergedStatuses,
                                    mergedPriorities = mergedPriorities,
                                    mergedServices = mergedServices
                                )
                            }.getOrDefault(emptyList())
                        }
                        val liveDeferred = async {
                            runCatching {
                                fetchPagedFilteredTasks(
                                    executorIds = session.userId.toString(),
                                    observerIds = null,
                                    statusIds = closedIdsCsv,
                                    archive = false,
                                    changedMoreThan = since30Iso,
                                    maxPages = 3,
                                    mergedStatuses = mergedStatuses,
                                    mergedPriorities = mergedPriorities,
                                    mergedServices = mergedServices
                                )
                            }.getOrDefault(emptyList())
                        }
                        archDeferred.await() + liveDeferred.await()
                    }
                    val allItems = buildTicketItems(
                        collectedTasks = pair,
                        mergedStatuses = mergedStatuses,
                        mergedPriorities = mergedPriorities,
                        mergedServices = mergedServices,
                        allRepairedIds = findRepairedStatusIds(mergedStatuses.values),
                        applyAllowedStatusFilter = false,
                        includeClosed = true,
                        isClosedFlag = true,
                        mergeAppCompleted = false
                    ).filter { t ->
                        val stKey = normalizeStatusKey(t.statusName)
                        !t.isRejected &&
                            !isRejectedStatusName(t.statusName) &&
                            (t.isClosed || stKey.contains("закрыт")) &&
                            IntraCustomFieldsLogic.isWithinLast30Days(t.changedRaw, t.changedText)
                    }.map { t ->
                        t.copy(hasHadRepairedStatus = true, isClosed = true, isRejected = false, isLifetimeChecked = true)
                    }
                    return@withContext Result.success(TicketListSnapshot(allItems, isResolvingHistory = false))
                }

                TicketFilter.ALL -> return@withContext executeOpenTicketsFetch { }
            }
        } catch (t: Throwable) {
            Result.failure(toIntraException(t))
        }
    }

    /**
     * Two-Wave Progressive consolidated fetch for all 6 unified peer switchers:
     * Wave 1: 3 fast live (archive=false) queries -> emits immediately (~250ms).
     * Wave 2: 2 background archive (archive=true) queries -> merges & persists 6-bucket cache.
     */
    suspend fun loadAllTicketBucketsProgressive(
        onProgress: suspend (TicketBucketsSnapshot) -> Unit
    ): Result<TicketBucketsSnapshot> = withContext(Dispatchers.IO) {
        val session = try {
            requireAuthenticatedSession()
        } catch (t: Throwable) {
            return@withContext Result.failure(toIntraException(t))
        }
        val inFlight = activeBucketsPrefetchJob
        if (inFlight != null && inFlight.userId == session.userId) {
            activeBucketsPrefetchJob = null
            val prefetched = coroutineScope {
                val forwarder = launch {
                    inFlight.latestSnapshot.filterNotNull().collect { snap ->
                        onProgress(snap)
                    }
                }
                val res = inFlight.completion.await()
                forwarder.cancel()
                res
            }
            if (prefetched.isSuccess) {
                prefetched.getOrNull()?.let { onProgress(it) }
                return@withContext prefetched
            }
        }
        executeAllTicketBucketsProgressive(onProgress)
    }

    private suspend fun executeAllTicketBucketsProgressive(
        onProgress: suspend (TicketBucketsSnapshot) -> Unit
    ): Result<TicketBucketsSnapshot> = withContext(Dispatchers.IO) {
        try {
            val session = requireAuthenticatedSession()
            warmCachesFromDisk(session.userId)
            val isStaleCatalog = statusesById.isEmpty() || !hasFullStatusCatalog ||
                (System.currentTimeMillis() - statusesLastLoadedAtMs) >= STATUS_CACHE_TTL_MS
            if (statusesById.isEmpty()) {
                runCatching { refreshStatusCatalog(forceRefresh = true) }
            } else if (isStaleCatalog) {
                repoScope.launch { runCatching { refreshStatusCatalog(forceRefresh = true) } }
            }

            val mergedStatuses = LinkedHashMap<Int, TaskStatusDto>(statusesById)
            val mergedPriorities = LinkedHashMap<Int, TaskPriorityDto>(prioritiesById)
            val mergedServices = LinkedHashMap<Int, String>(servicesById)
            val catalog = mergedStatuses.values.toList()

            val targetIds = findAllowedListStatusIds(catalog)
            val docIds = findDocumentRequiredStatusIds(catalog)
            val repairedIds = findRepairedStatusIds(catalog)
            val closedIds = findClosedStatusIds(catalog)
            val rejectedIds = findRejectedStatusIds(catalog)

            val activeDocIdsCsv = (targetIds + docIds).takeIf { it.isNotEmpty() }?.joinToString(",")
            val doneRejIdsCsv = (repairedIds + closedIds + rejectedIds).takeIf { it.isNotEmpty() }?.joinToString(",")
            val since30Iso = IntraCustomFieldsLogic.thirtyDaysAgoIsoDate()

            // Wave 1: 3 fast non-archive queries (critical path)
            val (activeDocTasks, doneRejLiveTasks, obsLiveTasks) = coroutineScope {
                val activeDocD = async {
                    fetchPagedFilteredTasks(
                        executorIds = session.userId.toString(),
                        observerIds = null,
                        statusIds = activeDocIdsCsv,
                        archive = false,
                        changedMoreThan = null,
                        maxPages = 6,
                        mergedStatuses = mergedStatuses,
                        mergedPriorities = mergedPriorities,
                        mergedServices = mergedServices
                    )
                }
                val doneRejLiveD = async {
                    if (doneRejIdsCsv.isNullOrBlank()) emptyList() else runCatching {
                        fetchPagedFilteredTasks(
                            executorIds = session.userId.toString(),
                            observerIds = null,
                            statusIds = doneRejIdsCsv,
                            archive = false,
                            changedMoreThan = since30Iso,
                            maxPages = 3,
                            mergedStatuses = mergedStatuses,
                            mergedPriorities = mergedPriorities,
                            mergedServices = mergedServices
                        )
                    }.getOrDefault(emptyList())
                }
                val obsLiveD = async {
                    runCatching {
                        fetchPagedFilteredTasks(
                            executorIds = null,
                            observerIds = session.userId.toString(),
                            statusIds = null,
                            archive = false,
                            changedMoreThan = null,
                            maxPages = 5,
                            mergedStatuses = mergedStatuses,
                            mergedPriorities = mergedPriorities,
                            mergedServices = mergedServices
                        )
                    }.getOrDefault(emptyList())
                }
                Triple(activeDocD.await(), doneRejLiveD.await(), obsLiveD.await())
            }

            fun assembleBuckets(
                doneRejTasks: List<TaskSummaryDto>,
                obsTasks: List<TaskSummaryDto>,
                prevCached: TicketBucketsSnapshot?,
                isPartial: Boolean
            ): TicketBucketsSnapshot {
                val allRepairedIds = findRepairedStatusIds(mergedStatuses.values) + repairedIds
                val docIdSet = findDocumentRequiredStatusIds(mergedStatuses.values) + docIds
                val rejIdSet = findRejectedStatusIds(mergedStatuses.values) + rejectedIds

                val rawActive = buildTicketItems(
                    collectedTasks = activeDocTasks,
                    mergedStatuses = mergedStatuses,
                    mergedPriorities = mergedPriorities,
                    mergedServices = mergedServices,
                    allRepairedIds = allRepairedIds,
                    applyAllowedStatusFilter = true,
                    includeClosed = false,
                    mergeAppCompleted = false
                ).filter { !it.isRejected && !it.isClosed }
                val activeInWorkIds = rawActive.map { it.id }.toSet()
                if (!isPartial && activeInWorkIds.isNotEmpty()) {
                    locallyRepairedTaskIds.removeAll(activeInWorkIds)
                    activeInWorkIds.forEach { appCompletedRepairedTickets.remove(it) }
                }
                val inWorkList = rawActive.map { it.copy(hasHadRepairedStatus = false) }

                val builtDoneRej = buildTicketItems(
                    collectedTasks = doneRejTasks,
                    mergedStatuses = mergedStatuses,
                    mergedPriorities = mergedPriorities,
                    mergedServices = mergedServices,
                    allRepairedIds = allRepairedIds,
                    applyAllowedStatusFilter = false,
                    includeClosed = true,
                    mergeAppCompleted = false
                )
                val execRejected = builtDoneRej
                    .filter { item ->
                        (item.isRejected || isRejectedStatusName(item.statusName) || (item.statusId != null && item.statusId in rejIdSet)) &&
                            IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)
                    }
                    .map { it.copy(isRejected = true) }

                val serverCompletedItems = builtDoneRej
                    .filter { item ->
                        item.id !in activeInWorkIds &&
                            !item.isRejected &&
                            !isRejectedStatusName(item.statusName) &&
                            (item.statusId == null || item.statusId !in rejIdSet) &&
                            IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)
                    }
                    .map { it.copy(hasHadRepairedStatus = true, isLifetimeChecked = true) }

                val localCompleted30 = appCompletedRepairedTickets.values
                    .filter {
                        it.id !in activeInWorkIds &&
                            !isRejectedStatusName(it.statusName) &&
                            IntraCustomFieldsLogic.isWithinLast30Days(it.changedRaw, it.changedText)
                    }
                val cachedDone30 = prevCached?.completed.orEmpty()
                    .filter {
                        it.id !in activeInWorkIds &&
                            !isRejectedStatusName(it.statusName) &&
                            IntraCustomFieldsLogic.isWithinLast30Days(it.changedRaw, it.changedText)
                    }

                val completedMap = LinkedHashMap<Int, TicketItem>()
                for (c in (serverCompletedItems + localCompleted30 + cachedDone30)) {
                    if (c.id !in activeInWorkIds && !completedMap.containsKey(c.id)) completedMap[c.id] = c
                }
                if (!isPartial) {
                    appCompletedRepairedTickets.clear()
                    (serverCompletedItems + localCompleted30).distinctBy { it.id }.forEach {
                        appCompletedRepairedTickets[it.id] = it
                    }
                    saveAppCompletedRepairedDiskCache(session.userId)
                }
                val completedList = completedMap.values.sortedByDescending { it.id }

                val docsList = if (docIdSet.isNotEmpty()) {
                    val docTaskCandidates = activeDocTasks.filter { t -> t.statusId != null && t.statusId in docIdSet }
                    buildTicketItems(
                        collectedTasks = docTaskCandidates,
                        mergedStatuses = mergedStatuses,
                        mergedPriorities = mergedPriorities,
                        mergedServices = mergedServices,
                        allRepairedIds = allRepairedIds,
                        applyAllowedStatusFilter = false,
                        includeClosed = false,
                        mergeAppCompleted = false
                    ).filter { !it.isRejected && !it.isClosed }
                } else {
                    inWorkList.filter { !it.hasAvrAttached }
                }

                val obsBuilt = buildTicketItems(
                    collectedTasks = obsTasks,
                    mergedStatuses = mergedStatuses,
                    mergedPriorities = mergedPriorities,
                    mergedServices = mergedServices,
                    allRepairedIds = allRepairedIds,
                    applyAllowedStatusFilter = false,
                    includeClosed = true,
                    isObserverFlag = true,
                    mergeAppCompleted = false
                )
                val obsMap = LinkedHashMap<Int, TicketItem>()
                val obsRejectedList = mutableListOf<TicketItem>()
                for (item in obsBuilt) {
                    if (item.isRejected || isRejectedStatusName(item.statusName)) {
                        if (IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)) {
                            obsRejectedList += item.copy(isRejected = true)
                        }
                        continue
                    }
                    val isDone = item.hasHadRepairedStatus || item.isClosed || normalizeStatusKey(item.statusName).contains("закрыт")
                    if (isDone) {
                        if (IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)) {
                            obsMap.putIfAbsent(item.id, item.copy(hasHadRepairedStatus = true, isLifetimeChecked = true))
                        }
                    } else {
                        obsMap.putIfAbsent(item.id, item)
                    }
                }
                prevCached?.observer.orEmpty().forEach { item ->
                    if (!item.isRejected && !obsMap.containsKey(item.id)) {
                        val isDone = item.hasHadRepairedStatus || item.isClosed
                        if (!isDone || IntraCustomFieldsLogic.isWithinLast30Days(item.changedRaw, item.changedText)) {
                            obsMap[item.id] = item
                        }
                    }
                }
                val observerList = obsMap.values.sortedByDescending { it.id }

                val closedMap = LinkedHashMap<Int, TicketItem>()
                serverCompletedItems
                    .filter { t ->
                        t.isClosed || normalizeStatusKey(t.statusName).contains("закрыт")
                    }
                    .forEach { t ->
                        closedMap.putIfAbsent(t.id, t.copy(hasHadRepairedStatus = true, isClosed = true, isRejected = false, isLifetimeChecked = true))
                    }
                prevCached?.closed.orEmpty()
                    .filter { IntraCustomFieldsLogic.isWithinLast30Days(it.changedRaw, it.changedText) }
                    .forEach { closedMap.putIfAbsent(it.id, it) }
                val closedList = closedMap.values.sortedByDescending { it.id }

                val rejectedMap = LinkedHashMap<Int, TicketItem>()
                for (r in (execRejected + obsRejectedList + prevCached?.rejected.orEmpty().filter {
                    IntraCustomFieldsLogic.isWithinLast30Days(it.changedRaw, it.changedText)
                })) {
                    if (!rejectedMap.containsKey(r.id)) rejectedMap[r.id] = r.copy(isRejected = true)
                }
                val rejectedList = rejectedMap.values.sortedByDescending { it.id }

                return TicketBucketsSnapshot(
                    inWork = inWorkList,
                    completed = completedList,
                    requiresDocument = docsList,
                    observer = observerList,
                    closed = closedList,
                    rejected = rejectedList,
                    isResolvingHistory = isPartial
                )
            }

            // Emit Wave 1 immediately (all active + live completed/observer/rejected)
            val prevCached = cachedBucketsByUser[session.userId]
            val wave1Snap = assembleBuckets(doneRejLiveTasks, obsLiveTasks, prevCached, isPartial = true)
            (wave1Snap.inWork + wave1Snap.completed + wave1Snap.requiresDocument + wave1Snap.observer + wave1Snap.closed + wave1Snap.rejected)
                .forEach { ticketItemCache[it.id] = it }
            onProgress(wave1Snap)
            prefetchTopTicketDetailsAsync(session.userId, wave1Snap)

            // Wave 2: 2 background archive queries (last 30 days)
            val (doneRejArchTasks, obsArchTasks) = coroutineScope {
                val doneRejArchD = async {
                    if (doneRejIdsCsv.isNullOrBlank()) emptyList() else runCatching {
                        fetchPagedFilteredTasks(
                            executorIds = session.userId.toString(),
                            observerIds = null,
                            statusIds = doneRejIdsCsv,
                            archive = true,
                            changedMoreThan = since30Iso,
                            maxPages = 3,
                            mergedStatuses = mergedStatuses,
                            mergedPriorities = mergedPriorities,
                            mergedServices = mergedServices
                        )
                    }.getOrDefault(emptyList())
                }
                val obsArchD = async {
                    runCatching {
                        fetchPagedFilteredTasks(
                            executorIds = null,
                            observerIds = session.userId.toString(),
                            statusIds = null,
                            archive = true,
                            changedMoreThan = since30Iso,
                            maxPages = 3,
                            mergedStatuses = mergedStatuses,
                            mergedPriorities = mergedPriorities,
                            mergedServices = mergedServices
                        )
                    }.getOrDefault(emptyList())
                }
                Pair(doneRejArchD.await(), obsArchD.await())
            }

            statusesById.putAll(mergeStatusCatalog(statusesById, mergedStatuses.values))
            persistRepairedHintIfPresent(statusesById.values)
            prioritiesById.putAll(mergedPriorities)
            servicesById.putAll(mergedServices)

            val finalSnap = assembleBuckets(
                doneRejTasks = doneRejLiveTasks + doneRejArchTasks,
                obsTasks = obsLiveTasks + obsArchTasks,
                prevCached = null,
                isPartial = false
            )

            val allCached = finalSnap.inWork + finalSnap.completed + finalSnap.requiresDocument +
                finalSnap.observer + finalSnap.closed + finalSnap.rejected
            allCached.forEach { ticketItemCache[it.id] = it }
            cachedBucketsByUser[session.userId] = finalSnap
            saveBucketCacheToDisk(session.userId, finalSnap)
            saveTicketListCache(session.userId, finalSnap.inWork + finalSnap.completed)

            onProgress(finalSnap)
            prefetchTopTicketDetailsAsync(session.userId, finalSnap)
            repoScope.launch {
                runCatching {
                    TicketNotificationHelper.processTicketsAndNotify(context, session.userId, finalSnap.inWork)
                }
                val pUrl = getPortalBaseUrl()
                if (pUrl.isNotEmpty() && !session.isManagerRole) {
                    portalClient.sendTicketsSnapshot(
                        baseUrl = pUrl,
                        telemetryKey = getTelemetryKey(),
                        login = session.login,
                        fio = session.displayName,
                        buckets = mapOf(
                            "IN_WORK" to finalSnap.inWork,
                            "REQUIRES_DOCUMENT" to finalSnap.requiresDocument,
                            "COMPLETED" to finalSnap.completed,
                            "CLOSED" to finalSnap.closed,
                            "REJECTED" to finalSnap.rejected
                        )
                    )
                }
            }
            Result.success(finalSnap)
        } catch (t: Throwable) {
            Result.failure(toIntraException(t))
        }
    }

    private suspend fun fetchPagedFilteredTasks(
        executorIds: String?,
        observerIds: String?,
        statusIds: String?,
        archive: Boolean?,
        changedMoreThan: String? = null,
        maxPages: Int,
        mergedStatuses: LinkedHashMap<Int, TaskStatusDto>,
        mergedPriorities: LinkedHashMap<Int, TaskPriorityDto>,
        mergedServices: LinkedHashMap<Int, String>
    ): List<TaskSummaryDto> = coroutineScope {
        val resp1 = api.getTasks(
            executorIds = executorIds,
            observerIds = observerIds,
            statusIds = statusIds,
            archive = archive,
            changedMoreThan = changedMoreThan,
            pageSize = 200,
            page = 1
        )
        if (!resp1.isSuccessful) {
            throw IllegalStateException(parseErrorMessage(resp1))
        }
        val body1 = resp1.body() ?: return@coroutineScope emptyList()
        body1.statuses.forEach { mergedStatuses[it.id] = it }
        body1.priorities.forEach { mergedPriorities[it.id] = it }
        body1.services.forEach { mergedServices[it.id] = it.name }

        val collected = body1.tasks.toMutableList()
        val totalPages = (body1.paginator?.pageCount ?: 1).coerceIn(1, maxPages)
        if (totalPages > 1 && body1.tasks.isNotEmpty()) {
            val extra = (2..totalPages).map { p ->
                async {
                    api.getTasks(
                        executorIds = executorIds,
                        observerIds = observerIds,
                        statusIds = statusIds,
                        archive = archive,
                        changedMoreThan = changedMoreThan,
                        pageSize = 200,
                        page = p
                    )
                }
            }.awaitAll()
            extra.forEach { r ->
                if (r.isSuccessful) {
                    r.body()?.let { b ->
                        collected += b.tasks
                        b.statuses.forEach { mergedStatuses[it.id] = it }
                        b.priorities.forEach { mergedPriorities[it.id] = it }
                        b.services.forEach { mergedServices[it.id] = it.name }
                    }
                }
            }
        }
        collected
    }

    private fun buildTicketItems(
        collectedTasks: List<TaskSummaryDto>,
        mergedStatuses: Map<Int, TaskStatusDto>,
        mergedPriorities: Map<Int, TaskPriorityDto>,
        mergedServices: Map<Int, String>,
        allRepairedIds: Set<Int>,
        applyAllowedStatusFilter: Boolean = true,
        includeClosed: Boolean = false,
        isClosedFlag: Boolean = false,
        isObserverFlag: Boolean = false,
        mergeAppCompleted: Boolean = true
    ): List<TicketItem> {
        val filteredTasks = collectedTasks.distinctBy { it.id }.filter { task ->
            val status = task.statusId?.let { mergedStatuses[it] }
            val resolvedStatusName = task.statusName?.takeIf { it.isNotBlank() } ?: status?.name
            val isFinal = (status?.isFinal == true) || (task.statusIsFinal == true)
            val hasClosedDate = !task.closed.isNullOrBlank()
            val passOpen = includeClosed || (!isFinal && !hasClosedDate)
            val passStatus = !applyAllowedStatusFilter || isAllowedListStatusName(resolvedStatusName)
            passOpen && passStatus
        }

        val sessionBaseUrl = credentialsProvider.currentSession()?.baseUrl ?: SessionCredentialsProvider.FIXED_BASE_URL
        val activeItems = filteredTasks.map { task ->
            val status = task.statusId?.let { mergedStatuses[it] }
            val statusName = task.statusName?.takeIf { it.isNotBlank() }
                ?: status?.name
                ?: "Без статуса"
            val currentlyRepaired = isRepairedStatus(task.statusId, statusName, allRepairedIds)
            val cacheKey = lifetimeCacheKey(task.id, task.changed)
            val cachedHadRepaired = repairedHistoryCache[cacheKey]
            val hadRepaired = if (applyAllowedStatusFilter && isAllowedListStatusName(statusName)) {
                currentlyRepaired
            } else {
                currentlyRepaired ||
                    (cachedHadRepaired == true) ||
                    locallyRepairedTaskIds.contains(task.id) ||
                    appCompletedRepairedTickets.containsKey(task.id)
            }

            val parsedAtts = DateAndTextFormatter.parseAttachments(
                fileIdsRaw = task.fileIds,
                fileNamesRaw = task.fileNames,
                legacyFilesRaw = task.files,
                baseUrl = sessionBaseUrl
            )
            val hasAvr = parsedAtts.any {
                PhotoDocumentTypeLock.detectTypeFromFileName(it.name) == PhotoDocumentType.AVR
            }
            val fileCount = maxOf(DateAndTextFormatter.splitIds(task.fileIds).size, parsedAtts.size)
            val isFinal = (status?.isFinal == true) || (task.statusIsFinal == true)
            val hasClosedDate = !task.closed.isNullOrBlank()
            val isRejected = isRejectedStatusName(statusName)
            val isClosedResolved = !isRejected && (isClosedFlag || isFinal || hasClosedDate || normalizeStatusKey(statusName).contains("закрыт"))

            TicketItem(
                id = task.id,
                name = task.name?.takeIf { it.isNotBlank() } ?: "Заявка #${task.id}",
                descriptionPreview = DateAndTextFormatter.cleanHtmlText(task.description),
                statusId = task.statusId,
                statusName = statusName,
                priorityId = task.priorityId,
                priorityName = task.priorityName?.takeIf { it.isNotBlank() }
                    ?: task.priorityId?.let { mergedPriorities[it]?.name }
                    ?: "",
                serviceName = task.serviceName?.takeIf { it.isNotBlank() }
                    ?: task.serviceId?.let { mergedServices[it] }
                    ?: "",
                creatorName = task.creator?.takeIf { it.isNotBlank() } ?: "",
                createdText = DateAndTextFormatter.formatIntraDate(task.created),
                changedText = DateAndTextFormatter.formatIntraDate(task.changed),
                changedRaw = task.changed.orEmpty(),
                deadlineText = DateAndTextFormatter.formatDeadline(task.deadline),
                isOverdue = (task.resolutionOverdue == true),
                attachmentCount = fileCount,
                hasHadRepairedStatus = hadRepaired && !isRejected,
                isLifetimeChecked = currentlyRepaired || cachedHadRepaired != null,
                executors = task.executors?.trim().orEmpty(),
                creatorPhone = task.creatorMobilePhone?.takeIf { it.isNotBlank() }
                    ?: task.creatorPhone?.takeIf { it.isNotBlank() },
                deadlineRaw = task.deadline?.trim().orEmpty(),
                categories = task.categories?.trim().orEmpty(),
                typeName = task.typeName?.trim().orEmpty(),
                isClosed = isClosedResolved,
                isRejected = isRejected,
                hasAvrAttached = hasAvr,
                isObserverTicket = isObserverFlag,
                typeId = task.typeId ?: task.taskTypeId,
                serviceId = task.serviceId,
                createdRaw = task.created?.trim().orEmpty(),
                closedRaw = task.closed?.trim().orEmpty()
            )
        }
        return if (mergeAppCompleted) {
            mergeActiveWithAppCompletedRepaired(activeItems, appCompletedRepairedTickets.values)
        } else {
            activeItems
        }
    }

    /**
     * Prefetches full details for the top visible tickets right after list load so opening any
     * ticket displays all 8 info fields, attachments, counter, parts, and warehouse in 0 ms.
     */
    fun prefetchTopTicketDetailsAsync(userId: Int, snapshot: TicketBucketsSnapshot) {
        val now = System.currentTimeMillis()
        val orderedIds = LinkedHashSet<Int>()
        (snapshot.inWork + snapshot.requiresDocument + snapshot.completed + snapshot.observer + snapshot.closed)
            .forEach { item ->
                if (orderedIds.size < 10) {
                    val freshAt = detailFreshAtMs[item.id] ?: 0L
                    if (now - freshAt > 120_000L) {
                        orderedIds.add(item.id)
                    }
                }
            }
        if (orderedIds.isEmpty()) return
        if (activeDetailPrefetchJob?.isActive == true) return

        activeDetailPrefetchJob = repoScope.launch {
            runCatching {
                val idsList = orderedIds.toList()
                // Warm the first ticket alone to populate taskTypeFieldsCache for subsequent lightweight fetches
                if (idsList.isNotEmpty() && credentialsProvider.currentSession()?.userId == userId) {
                    runCatching { loadTicketDetailFast(idsList.first(), forceRefresh = false) }
                }
                // Fetch remaining tickets in low-concurrency pairs (2 at a time)
                idsList.drop(1).chunked(2).forEach { batch ->
                    if (credentialsProvider.currentSession()?.userId != userId) return@launch
                    coroutineScope {
                        batch.map { tid ->
                            async { runCatching { loadTicketDetailFast(tid, forceRefresh = false) } }
                        }.awaitAll()
                    }
                }
            }
        }
    }

    /**
     * Loads ticket detail cleanly without blocking on slow TaskLifetime queries,
     * deduplicating concurrent requests and skipping heavy `tasktype` payload when already cached.
     */
    suspend fun loadTicketDetailFast(
        taskId: Int,
        forceRefresh: Boolean = false
    ): Result<TicketDetail> = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        if (!forceRefresh) {
            val freshAt = detailFreshAtMs[taskId] ?: 0L
            val existing = detailCache[taskId]
            if (existing != null && (now - freshAt) < 15_000L) {
                return@withContext Result.success(existing)
            }
        }
        val existingInFlight = inFlightDetailFetches[taskId]
        if (existingInFlight != null && existingInFlight.isActive) {
            return@withContext existingInFlight.await()
        }
        val created = repoScope.async {
            loadTicketDetailFastInternal(taskId)
        }
        inFlightDetailFetches[taskId] = created
        try {
            created.await()
        } finally {
            inFlightDetailFetches.remove(taskId, created)
        }
    }

    private suspend fun loadTicketDetailFastInternal(taskId: Int): Result<TicketDetail> = withContext(Dispatchers.IO) {
        try {
            val session = requireAuthenticatedSession()
            if (statusesById.isEmpty()) {
                loadDiskStatusCatalog().forEach { statusesById[it.id] = it }
                seedPersistedRepairedHintIntoCatalog()
            }
            if (taskTypeFieldsCache.isEmpty()) {
                loadTaskTypeFieldsDiskCache().forEach { (k, v) ->
                    if (v.isNotEmpty()) {
                        taskTypeFieldsCache[k] = v
                        taskTypeFetchedKeys.add(k)
                    }
                }
            }

            val knownItem = ticketItemCache[taskId]
            val knownPrev = detailCache[taskId]
            val knownSvcId = knownPrev?.serviceId ?: knownItem?.serviceId
            val knownTypeId = knownPrev?.typeId ?: knownItem?.typeId
            val knownTtKey = if (knownSvcId != null && knownTypeId != null) "$knownSvcId:$knownTypeId" else null
            val hasCachedTaskType = knownTtKey != null && !taskTypeFieldsCache[knownTtKey].isNullOrEmpty()

            // Skip heavy `tasktype` (201+ fields + combo boxes) when schema is already cached!
            val includeParam = if (hasCachedTaskType) {
                "status,priority,service,usertaskrights,user"
            } else {
                "status,priority,service,usertaskrights,tasktype,user"
            }
            val detailResp = api.getTaskDetail(taskId, include = includeParam)
            if (!detailResp.isSuccessful) {
                throw IllegalStateException(parseErrorMessage(detailResp))
            }
            val rawJson = detailResp.body()
                ?: throw IllegalStateException("Сервер не вернул данные заявки")

            val form = parseTaskForm(rawJson, json)
            val task = form.task
                ?: throw IllegalStateException("Заявка #$taskId не найдена")

            // Never overwrite full catalog with 1-element TaskForm.Statuses; always merge!
            statusesById.putAll(mergeStatusCatalog(statusesById, form.statuses))
            form.userTaskRights?.toStatuses?.let { rawTo ->
                val harvested = rawTo.filter { it.name.isNotBlank() }.map {
                    TaskStatusDto(id = it.id, name = it.name, isExternal = it.isExternal, isConcurrence = it.isConcurrence)
                }
                statusesById.putAll(mergeStatusCatalog(statusesById, harvested))
            }
            form.priorities.forEach { prioritiesById[it.id] = it }
            form.services.forEach { servicesById[it.id] = it.name }
            persistRepairedHintIfPresent(statusesById.values)

            // Do not block detail load with sequential status discovery if we already have a hint
            if (findCatalogRepairedStatus(statusesById.values) == null) {
                if (loadPersistedRepairedHint() == null) {
                    runCatching { ensureRepairedStatusDiscovered(session.userId) }
                } else {
                    repoScope.launch { runCatching { ensureRepairedStatusDiscovered(session.userId) } }
                }
            }

            val allStatuses = statusesById.values.toList()
            val allRepairedIds = findRepairedStatusIds(allStatuses)

            val currentStatusObj = task.statusId?.let { statusesById[it] }
                ?: form.statuses.firstOrNull { it.id == task.statusId }
            val currentStatusName = task.statusName?.takeIf { it.isNotBlank() }
                ?: currentStatusObj?.name
                ?: "Без статуса"

            val isCurrentlyRepaired = isRepairedStatus(task.statusId, currentStatusName, allRepairedIds)

            val prevDetail = detailCache[taskId]
            val cachedHistory = prevDetail?.history.orEmpty()
            val cachedHistKey = lifetimeCacheKey(task.id, task.changed.orEmpty())
            val hasHadRepaired = isCurrentlyRepaired ||
                locallyRepairedTaskIds.contains(taskId) ||
                repairedHistoryCache[cachedHistKey] == true ||
                (prevDetail?.hasHadRepairedStatus == true)

            if (isCurrentlyRepaired) {
                repairedHistoryCache[cachedHistKey] = true
            }

            val rights = form.userTaskRights
            val toStatuses = enrichToStatuses(rights?.toStatuses.orEmpty(), statusesById)
            val targetFromRights = findBestRepairedTarget(toStatuses)
            val targetFromCatalog = findCatalogRepairedStatus(allStatuses) ?: loadPersistedRepairedHint()

            val repairedTargetId = targetFromRights?.id ?: targetFromCatalog?.id
            val repairedTargetName = targetFromRights?.name?.takeIf { it.isNotBlank() }
                ?: targetFromCatalog?.name?.takeIf { it.isNotBlank() }
                ?: REPAIRED_STATUS_NAME

            val statusEditable = rights == null || (rights.status and 1) != 0
            val isEligibleForDirectRepaired = isDirectRepairedEligibleStatus(currentStatusName)
            val (canSetRepaired, unavailableReason) = when {
                isCurrentlyRepaired -> false to null
                repairedTargetId == null -> false to "В системе не найден статус «Починил»"
                !statusEditable -> false to "У текущего пользователя нет прав на смену статуса"
                rights != null && toStatuses.isNotEmpty() && targetFromRights == null && !isEligibleForDirectRepaired ->
                    false to "Перевод в статус «Починил» недоступен из текущего статуса «$currentStatusName»"
                else -> true to null
            }
            val availableTransitions = prioritizeTransitions(
                toStatuses.filter { st ->
                    st.id != task.statusId &&
                        !isRepairedStatus(st.id, st.name, allRepairedIds) &&
                        st.name.isNotBlank()
                }
            )

            val isCommentRequired = repairedTargetId?.let { statusesById[it]?.isCommentRequired } ?: false
            val canAttachFiles = rights == null || (rights.files and 1) != 0
            val canComment = rights == null || (rights.comment and 1) != 0 || rights.comment == 0

            val attachments = DateAndTextFormatter.parseAttachments(
                fileIdsRaw = task.fileIds,
                fileNamesRaw = task.fileNames,
                legacyFilesRaw = task.files,
                baseUrl = session.baseUrl
            )

            val priorityName = task.priorityName?.takeIf { it.isNotBlank() }
                ?: form.priorities.firstOrNull { it.id == task.priorityId }?.name
                ?: ""
            val serviceName = task.serviceName?.takeIf { it.isNotBlank() }
                ?: form.services.firstOrNull { it.id == task.serviceId }?.name
                ?: ""

            val cleanDescription = DateAndTextFormatter.cleanHtmlText(task.description)
                .ifBlank { "Описание не указано" }
            val explicitAddress = extractRawTaskAddress(rawJson)
            val resolvedTicketAddress = DateAndTextFormatter.extractTicketAddress(
                title = task.name,
                description = cleanDescription,
                explicitAddress = explicitAddress
            )
            val resolvedExecutors = task.executors?.takeIf { it.isNotBlank() }
                ?: ticketItemCache[taskId]?.executors?.takeIf { it.isNotBlank() }
                ?: session.displayName
            val resolvedCreatorPhone = task.creatorMobilePhone?.takeIf { it.isNotBlank() }
                ?: task.creatorPhone?.takeIf { it.isNotBlank() }
                ?: ticketItemCache[taskId]?.creatorPhone
            val resolvedCategories = task.categories?.trim().orEmpty()
                .ifBlank { ticketItemCache[taskId]?.categories.orEmpty() }
            val resolvedTypeName = task.typeName?.trim().orEmpty()
                .ifBlank { ticketItemCache[taskId]?.typeName.orEmpty() }
            val isCartridgeCat = TaskSaveValidator.isCartridgeCategory(
                categories = resolvedCategories,
                serviceName = serviceName,
                typeName = resolvedTypeName
            )
            val resolvedTypeId = task.typeId
                ?: task.taskTypeId
                ?: (rawJson as? JsonObject)?.let { root ->
                    val tObj = (root["Task"] as? JsonObject) ?: root
                    val ttObj = root["TaskType"] as? JsonObject
                    val ttFirst = (root["TaskTypes"] as? kotlinx.serialization.json.JsonArray)
                        ?.firstOrNull() as? JsonObject
                    tObj.intField("TypeId")
                        ?: tObj.intField("TaskTypeId")
                        ?: ttObj?.intField("Id")
                        ?: ttFirst?.intField("Id")
                }
            val resolvedServiceId = task.serviceId
            val ttKey = if (resolvedTypeId != null && resolvedServiceId != null) "$resolvedServiceId:$resolvedTypeId" else null
            var resolvedFieldDefs = IntraCustomFieldsLogic.parseTaskTypeFields(rawJson, resolvedTypeId)
            if (resolvedFieldDefs.isEmpty() && ttKey != null) {
                resolvedFieldDefs = taskTypeFieldsCache[ttKey].orEmpty()
            }
            if (resolvedFieldDefs.isNotEmpty() && ttKey != null && !taskTypeFieldsCache.containsKey(ttKey)) {
                taskTypeFieldsCache[ttKey] = resolvedFieldDefs
                saveTaskTypeFieldsDiskCache()
            }
            if (ttKey != null &&
                resolvedTypeId != null &&
                resolvedServiceId != null &&
                !taskTypeFetchedKeys.contains(ttKey) &&
                IntraCustomFieldsLogic.needsTaskTypeOptionsFetch(resolvedFieldDefs)
            ) {
                taskTypeFetchedKeys.add(ttKey)
                val freshDefs = runCatching {
                    val ttResp = api.getTaskType(taskTypeId = resolvedTypeId, serviceId = resolvedServiceId)
                    if (ttResp.isSuccessful) {
                        ttResp.body()?.let { IntraCustomFieldsLogic.parseTaskTypeFields(it, resolvedTypeId) }.orEmpty()
                    } else emptyList()
                }.getOrDefault(emptyList())
                if (freshDefs.isNotEmpty()) {
                    resolvedFieldDefs = IntraCustomFieldsLogic.mergeTaskTypeFields(resolvedFieldDefs, freshDefs)
                    taskTypeFieldsCache[ttKey] = resolvedFieldDefs
                    saveTaskTypeFieldsDiskCache()
                }
            }
            val customFieldValues = IntraCustomFieldsLogic.extractCustomFieldValues(rawJson)
            val customFieldDisplayOverrides = IntraCustomFieldsLogic.extractCustomFieldDisplayOverrides(rawJson)
            val creatorUserObj = (rawJson as? JsonObject)?.let { root ->
                val usersArr = (root["Users"] as? kotlinx.serialization.json.JsonArray)
                    ?: (root["users"] as? kotlinx.serialization.json.JsonArray)
                usersArr?.mapNotNull { it as? JsonObject }?.firstOrNull { u ->
                    task.creatorId != null && u.intField("Id") == task.creatorId
                }
            }
            val fallbackCompanyName = (rawJson as? JsonObject)?.let { root ->
                val tObj = (root["Task"] as? JsonObject) ?: root
                listOf("CompanyName", "CreatorCompany", "Company", "CustomerCompany")
                    .firstNotNullOfOrNull { key ->
                        when (val el = tObj[key]) {
                            is JsonPrimitive -> el.takeIf { it !is JsonNull }?.content?.trim()?.takeIf { it.isNotEmpty() }
                            is JsonObject -> el.stringField("Name") ?: el.stringField("Text")
                            else -> null
                        }
                    }
            }.orEmpty()
                .ifBlank { creatorUserObj?.stringField("CompanyName").orEmpty() }
                .ifBlank {
                    Regex("(?im)(?:название\\s+организации|организация|клиент|юридическое\\s+лицо)\\s*[:\\-]\\s*([^\\n\\r;]{2,120})")
                        .find(cleanDescription)?.groupValues?.getOrNull(1)?.trim().orEmpty()
                }
            val fallbackContactName = task.creator?.takeIf { it.isNotBlank() }
                ?: creatorUserObj?.stringField("Name").orEmpty()
            val fallbackContactPhone = resolvedCreatorPhone.orEmpty()
                .ifBlank { creatorUserObj?.stringField("MobilePhone").orEmpty() }
                .ifBlank { creatorUserObj?.stringField("Phone").orEmpty() }
            val expectedFromText = EquipmentScanParser.extractExpectedFromTicket(
                listOfNotNull(task.assets, task.name, cleanDescription).joinToString("\n")
            )
            val fallbackDeviceModel = expectedFromText?.modelName.orEmpty()
                .ifBlank { task.assets?.trim().orEmpty() }
            val fallbackDeviceSerial = expectedFromText?.serialNumber.orEmpty()
            val fallbackWhatToDo = cleanDescription.takeIf { it.isNotBlank() && it != "Описание не указано" }.orEmpty()

            val customFieldsMeta = IntraCustomFieldsLogic.resolveCustomFieldsMeta(
                typeId = resolvedTypeId,
                serviceId = resolvedServiceId,
                typeName = resolvedTypeName,
                fieldDefs = resolvedFieldDefs,
                fieldValues = customFieldValues,
                displayOverrides = customFieldDisplayOverrides,
                fallbackCompanyName = fallbackCompanyName,
                fallbackAddress = resolvedTicketAddress,
                fallbackDeviceModel = fallbackDeviceModel,
                fallbackDeviceSerial = fallbackDeviceSerial,
                fallbackWhatToDo = fallbackWhatToDo,
                fallbackContactName = fallbackContactName,
                fallbackContactPhone = fallbackContactPhone
            )
            if (BuildConfig.DEBUG) runCatching {
                Log.d(
                    "IntraFields",
                    "task=$taskId type=$resolvedTypeId svc=$resolvedServiceId defs=${resolvedFieldDefs.size} vals=${customFieldValues.size} " +
                        "bw=${customFieldsMeta.bwCounterField?.id}:${customFieldsMeta.initialBwCounter.isNotEmpty()} " +
                        "color=${customFieldsMeta.colorCounterField?.id}:${customFieldsMeta.initialColorCounter.isNotEmpty()}"
                )
            }

            val detail = TicketDetail(
                id = task.id,
                name = task.name?.takeIf { it.isNotBlank() } ?: "Заявка #${task.id}",
                description = cleanDescription,
                statusId = task.statusId,
                statusName = currentStatusName,
                priorityName = priorityName,
                serviceName = serviceName,
                creatorName = task.creator?.takeIf { it.isNotBlank() } ?: "Не указан",
                creatorPhone = resolvedCreatorPhone,
                executors = resolvedExecutors,
                createdText = DateAndTextFormatter.formatIntraDate(task.created),
                changedText = DateAndTextFormatter.formatIntraDate(task.changed),
                deadlineText = DateAndTextFormatter.formatDeadline(task.deadline),
                isOverdue = (task.resolutionOverdue == true),
                isCurrentlyRepaired = isCurrentlyRepaired,
                hasHadRepairedStatus = hasHadRepaired,
                canSetRepaired = canSetRepaired,
                repairedStatusId = repairedTargetId,
                repairedStatusName = repairedTargetName,
                isCommentRequiredForRepaired = isCommentRequired,
                repairedUnavailableReason = unavailableReason,
                canAttachFiles = canAttachFiles,
                canComment = canComment,
                attachments = attachments,
                history = cachedHistory,
                addressText = resolvedTicketAddress,
                availableTransitions = availableTransitions,
                categories = resolvedCategories,
                typeName = resolvedTypeName,
                isCartridgeCategory = isCartridgeCat,
                typeId = resolvedTypeId,
                serviceId = resolvedServiceId,
                customFieldsMeta = customFieldsMeta
            )
            detailCache[task.id] = detail
            detailFreshAtMs[task.id] = System.currentTimeMillis()
            saveDetailDiskCache(session.userId)
            ticketItemCache[task.id]?.let { existingItem ->
                ticketItemCache[task.id] = existingItem.copy(
                    executors = resolvedExecutors,
                    creatorPhone = resolvedCreatorPhone ?: existingItem.creatorPhone,
                    typeId = resolvedTypeId ?: existingItem.typeId,
                    serviceId = resolvedServiceId ?: existingItem.serviceId
                )
            }
            appCompletedRepairedTickets[task.id]?.let { existingCompleted ->
                val refreshedCompleted = existingCompleted.copy(
                    name = detail.name,
                    descriptionPreview = cleanDescription,
                    statusId = task.statusId,
                    statusName = currentStatusName,
                    priorityId = task.priorityId,
                    priorityName = priorityName,
                    serviceName = serviceName,
                    creatorName = task.creator?.takeIf { it.isNotBlank() } ?: existingCompleted.creatorName,
                    createdText = detail.createdText.ifBlank { existingCompleted.createdText },
                    changedText = detail.changedText.ifBlank { existingCompleted.changedText },
                    changedRaw = task.changed.orEmpty(),
                    deadlineText = detail.deadlineText,
                    isOverdue = detail.isOverdue,
                    attachmentCount = attachments.size,
                    hasHadRepairedStatus = true,
                    isLifetimeChecked = true,
                    executors = resolvedExecutors,
                    creatorPhone = resolvedCreatorPhone ?: existingCompleted.creatorPhone
                )
                appCompletedRepairedTickets[task.id] = refreshedCompleted
                ticketItemCache[task.id] = refreshedCompleted
                saveAppCompletedRepairedDiskCache(session.userId)
            }
            Result.success(detail)
        } catch (t: Throwable) {
            if (isRecoverableOutboxFailure(t)) {
                val cached = getCachedDetailPreview(taskId)
                if (cached != null) {
                    return@withContext Result.success(cached)
                }
            }
            Result.failure(toIntraException(t))
        }
    }

    /**
     * Fetches ticket lifetime history asynchronously so it never blocks detail screen rendering.
     */
    suspend fun loadTicketHistory(taskId: Int): Result<List<TicketLifetimeEvent>> = withContext(Dispatchers.IO) {
        runCatching {
            requireAuthenticatedSession()
            val resp = api.getTaskLifetime(
                taskId = taskId,
                include = "status,priority,service",
                lastCommentsOnTop = true,
                pageSize = 100,
                page = 1
            )
            if (!resp.isSuccessful) {
                throw IllegalStateException(parseErrorMessage(resp))
            }
            val body = resp.body()
            body?.statuses?.let {
                statusesById.putAll(mergeStatusCatalog(statusesById, it))
                persistRepairedHintIfPresent(statusesById.values)
            }
            body?.priorities?.forEach { prioritiesById[it.id] = it }
            body?.services?.forEach { servicesById[it.id] = it.name }

            val allStatusesSnapshot = statusesById.toMap()
            val allRepairedIds = findRepairedStatusIds(allStatusesSnapshot.values)
            val lifetimes = body?.taskLifetimes.orEmpty()
            val historyEvents = lifetimes.map { ev ->
                parseLifetimeEvent(
                    obj = ev,
                    statusesById = allStatusesSnapshot,
                    prioritiesById = prioritiesById,
                    servicesById = servicesById
                )
            }
            val hadRepaired = historyEvents.any { ev ->
                isRepairedStatus(ev.statusId, ev.statusName, allRepairedIds)
            }
            if (hadRepaired) {
                ticketItemCache[taskId]?.let { item ->
                    repairedHistoryCache[lifetimeCacheKey(item.id, item.changedRaw)] = true
                }
            }
            detailCache[taskId]?.let { cached ->
                detailCache[taskId] = mergeHistoryIntoDetail(cached, historyEvents)
            }
            historyEvents
        }
    }

    fun mergeHistoryIntoDetail(
        detail: TicketDetail,
        historyEvents: List<TicketLifetimeEvent>
    ): TicketDetail {
        val allStatuses = statusesById.values.toList()
        val allRepairedIds = findRepairedStatusIds(allStatuses)
        val hadRepairedInHistory = historyEvents.any { ev ->
            isRepairedStatus(ev.statusId, ev.statusName, allRepairedIds)
        }
        val discoveredRepaired = detail.repairedStatusId?.let { id ->
            statusesById[id] ?: TaskStatusDto(id = id, name = detail.repairedStatusName)
        } ?: findCatalogRepairedStatus(allStatuses)
        ?: loadPersistedRepairedHint()

        val effectiveRepairedId = detail.repairedStatusId ?: discoveredRepaired?.id
        val effectiveRepairedName = if (detail.repairedStatusId != null) {
            detail.repairedStatusName
        } else {
            discoveredRepaired?.name?.takeIf { it.isNotBlank() } ?: detail.repairedStatusName
        }
        val canNowSet = if (detail.isCurrentlyRepaired) {
            false
        } else if (detail.canSetRepaired) {
            true
        } else {
            effectiveRepairedId != null &&
                isDirectRepairedEligibleStatus(detail.statusName) &&
                detail.repairedUnavailableReason?.contains("не найден", ignoreCase = true) == true
        }
        val nextReason = if (canNowSet) null else detail.repairedUnavailableReason
        return detail.copy(
            history = historyEvents,
            hasHadRepairedStatus = detail.hasHadRepairedStatus || hadRepairedInHistory,
            repairedStatusId = effectiveRepairedId,
            repairedStatusName = effectiveRepairedName,
            isCommentRequiredForRepaired = effectiveRepairedId?.let { statusesById[it]?.isCommentRequired }
                ?: detail.isCommentRequiredForRepaired,
            canSetRepaired = canNowSet,
            repairedUnavailableReason = nextReason
        )
    }

    suspend fun resolveRepairedStatusIdForSave(taskId: Int): Int? = withContext(Dispatchers.IO) {
        val session = credentialsProvider.currentSession() ?: return@withContext null
        val fromCache = findCatalogRepairedStatus(statusesById.values)?.id ?: loadPersistedRepairedHint()?.id
        if (fromCache != null) return@withContext fromCache
        val discovered = runCatching { ensureRepairedStatusDiscovered(session.userId) }.getOrNull()
        if (discovered != null) return@withContext discovered.id
        detailCache[taskId]?.repairedStatusId
    }

    fun isCommentRequiredForStatus(statusId: Int?): Boolean {
        if (statusId == null) return false
        return statusesById[statusId]?.isCommentRequired == true
    }

    suspend fun resolveSpvStatusIdForSave(taskId: Int): Int? = withContext(Dispatchers.IO) {
        val cached = detailCache[taskId]
        val fromTrans = cached?.availableTransitions?.let { findBestSpvTarget(it) }?.id
        if (fromTrans != null) return@withContext fromTrans
        val fromCat = statusesById.values.firstOrNull { isSpvStatusName(it.name) }?.id
        if (fromCat != null) return@withContext fromCat
        runCatching { refreshStatusCatalog(forceRefresh = true) }
        val afterCat = statusesById.values.firstOrNull { isSpvStatusName(it.name) }?.id
        if (afterCat != null) return@withContext afterCat
        val fresh = loadTicketDetailFast(taskId, forceRefresh = true).getOrNull()
        fresh?.availableTransitions?.let { findBestSpvTarget(it) }?.id
    }

    suspend fun loadTicketDetail(taskId: Int): Result<TicketDetail> = withContext(Dispatchers.IO) {
        val fastRes = loadTicketDetailFast(taskId)
        val fastDetail = fastRes.getOrElse { return@withContext fastRes }
        val histRes = loadTicketHistory(taskId)
        val merged = histRes.getOrNull()?.let { hist ->
            mergeHistoryIntoDetail(fastDetail, hist)
        } ?: fastDetail
        detailCache[taskId] = merged
        Result.success(merged)
    }

    /**
     * Performs an immediate status transition (used to advance workflow into a state
     * from which "Починил" becomes allowed, e.g. В работе / Направлен СИ).
     */
    suspend fun transitionTicketStatus(
        taskId: Int,
        targetStatusId: Int,
        comment: String? = null
    ): Result<Unit> = withContext(Dispatchers.IO) {
        statusTransitionEngine.transitionTicketStatus(taskId, targetStatusId, comment)
    }

    fun getCachedGeoSnapshot(): GeoAddressSnapshot? = geoLocationEngine?.getCachedSnapshot()

    suspend fun captureCurrentGeo(exifHint: Pair<Double, Double>? = null): GeoAddressSnapshot? {
        val snap = runCatching { geoLocationEngine?.captureCurrentLocation(exifHint = exifHint) }.getOrNull()
        val pUrl = getPortalBaseUrl()
        val session = credentialsProvider.currentSession()
        if (snap != null && pUrl.isNotEmpty() && session != null && !session.isManagerRole) {
            repoScope.launch {
                portalClient.sendTelemetryGeo(
                    baseUrl = pUrl,
                    telemetryKey = getTelemetryKey(),
                    login = session.login,
                    fio = session.displayName,
                    lat = snap.latitude,
                    lon = snap.longitude,
                    accuracy = snap.accuracyMeters.toDouble(),
                    address = snap.fullAddress,
                    eventType = "GEO_CAPTURE"
                )
            }
        }
        return snap
    }

    suspend fun captureCurrentGeoProgressive(
        exifHint: Pair<Double, Double>? = null,
        onPreliminary: suspend (GeoAddressSnapshot) -> Unit = {}
    ): GeoAddressSnapshot? {
        return runCatching {
            geoLocationEngine?.captureCurrentLocationProgressive(
                exifHint = exifHint,
                onPreliminary = onPreliminary
            )
        }.getOrNull()
    }

    suspend fun saveTicketChanges(
        taskId: Int,
        taskName: String = "",
        newStatusId: Int?,
        newStatusName: String? = null,
        pendingPhotos: List<PendingPhoto>,
        comment: String,
        counterValue: String = "",
        colorCounterValue: String = "",
        geoSnapshot: GeoAddressSnapshot? = null,
        equipmentScan: EquipmentScanResult? = null,
        noAccess: Boolean = false,
        customFields: Map<String, String> = emptyMap(),
        customFieldFallbackNames: Map<String, String> = emptyMap(),
        numericCustomFieldKeys: Set<String> = emptySet(),
        extraCustomFieldsCommentLines: List<String> = emptyList(),
        allowOfflineQueue: Boolean = true,
        forcedRecordedAtText: String? = null,
        onStageChange: (String) -> Unit
    ): Result<TicketSaveResult> = withContext(Dispatchers.IO) {
        val session = try {
            requireAuthenticatedSession()
        } catch (t: Throwable) {
            return@withContext Result.failure(toIntraException(t))
        }

        val nowEpochMs = System.currentTimeMillis()
        val recordedAtText = DateAndTextFormatter.formatLocalDateTime(LocalDateTime.now())
        val trimmedComment = comment.trim()
        val cleanCounter = counterValue.trim()
        val cleanColorCounter = colorCounterValue.trim()
        if (newStatusId == null && pendingPhotos.isEmpty() && trimmedComment.isEmpty() && cleanCounter.isEmpty() && cleanColorCounter.isEmpty() && equipmentScan == null && !noAccess && customFields.isEmpty()) {
            return@withContext Result.failure(IllegalArgumentException("Нет изменений для сохранения"))
        }

        val effectiveGeo = geoSnapshot ?: run {
            if (geoLocationEngine != null) {
                onStageChange("Определение геолокации...")
                runCatching { geoLocationEngine.captureCurrentLocation(timeoutMs = 3500L) }.getOrNull()
            } else {
                null
            }
        }

        val effectivePhotos = if (!forcedRecordedAtText.isNullOrBlank()) {
            pendingPhotos.mapIndexed { idx, p ->
                p.copy(
                    nameWithoutExt = buildDeferredPhotoName(
                        taskId = taskId,
                        recordedAtText = forcedRecordedAtText,
                        index = idx,
                        documentType = p.documentType
                    )
                )
            }
        } else {
            pendingPhotos
        }
        val effectiveComment = buildSubmissionComment(
            userComment = trimmedComment,
            counterValue = cleanCounter,
            colorCounterValue = cleanColorCounter,
            photos = effectivePhotos,
            geoSnapshot = effectiveGeo,
            equipmentScan = equipmentScan,
            noAccess = noAccess,
            deferredRecordedAtText = forcedRecordedAtText
        )

        try {
            uploadPhotosAndPutTask(
                taskId = taskId,
                newStatusId = newStatusId,
                photos = effectivePhotos,
                comment = effectiveComment,
                customFields = customFields,
                customFieldFallbackNames = customFieldFallbackNames,
                numericCustomFieldKeys = numericCustomFieldKeys,
                extraCustomFieldsCommentLines = extraCustomFieldsCommentLines,
                onStageChange = onStageChange
            )

            // Clean up temporary uploads & remove any superseded outbox item
            cancelOutboxEntry(taskId)
            ImageCompressor.cleanupTemporaryUploadFiles(context, pendingPhotos)
            val cachedDetailBeforeClear = detailCache.remove(taskId)
            detailFreshAtMs.remove(taskId)

            val statusChangedToRepaired = markLocalRepairedIfNeeded(
                userId = session.userId,
                taskId = taskId,
                newStatusId = newStatusId,
                newStatusName = newStatusName,
                fallbackTaskName = taskName,
                attachedPhotosCount = pendingPhotos.size,
                recordedAtText = recordedAtText,
                cachedDetail = cachedDetailBeforeClear
            )

            Result.success(
                TicketSaveResult(
                    movedToRepairedTab = statusChangedToRepaired,
                    attachedCount = pendingPhotos.size,
                    statusChanged = newStatusId != null,
                    deferred = false
                )
            )
        } catch (t: Throwable) {
            if (BuildConfig.DEBUG) Log.e(
                "IntraSave",
                "saveTicketChanges failed task=$taskId statusId=$newStatusId type=${t.javaClass.simpleName}: ${t.message}",
                t
            )
            val httpCode = (t as? PartialAttachmentSaveException)?.httpCode ?: (t as? IntraHttpException)?.httpCode
            val diagFromErr = (t as? PartialAttachmentSaveException)?.diagnostics
                ?: (t as? IntraHttpException)?.diagnostics
                ?: emptyMap()
            val pUrl = getPortalBaseUrl()
            if (pUrl.isNotEmpty()) {
                val mergedDiag = LinkedHashMap<String, String>(diagFromErr).apply {
                    putIfAbsent("taskId", taskId.toString())
                    putIfAbsent("targetStatus", newStatusName ?: newStatusId?.toString().orEmpty())
                    putIfAbsent("httpCode", httpCode?.toString().orEmpty())
                    putIfAbsent("photosCount", pendingPhotos.size.toString())
                    putIfAbsent("noAccess", noAccess.toString())
                    putIfAbsent("customFieldKeys", customFields.keys.joinToString(","))
                    putIfAbsent("errorType", t.javaClass.simpleName)
                }
                val errMsg = (t.message ?: t.javaClass.simpleName).take(900)
                val tk = getTelemetryKey()
                repoScope.launch {
                    portalClient.sendTelemetryLog(
                        baseUrl = pUrl,
                        telemetryKey = tk,
                        eventType = "TICKET_SAVE_ERROR",
                        level = "error",
                        login = session.login,
                        fio = session.displayName,
                        message = errMsg,
                        details = mergedDiag
                    )
                }
            }
            if (t is PartialAttachmentSaveException) {
                cancelOutboxEntry(taskId)
                ImageCompressor.cleanupTemporaryUploadFiles(context, pendingPhotos)
                detailCache.remove(taskId)
                detailFreshAtMs.remove(taskId)
                return@withContext Result.failure(t)
            }
            if (allowOfflineQueue && isRecoverableOutboxFailure(t, httpCode)) {
                val stagedPhotos = outboxStorage.stagePhotosForTask(taskId, pendingPhotos)
                ImageCompressor.cleanupTemporaryUploadFiles(context, pendingPhotos)

                val entry = PendingOutboxEntry(
                    taskId = taskId,
                    userId = session.userId,
                    taskName = taskName.ifBlank { ticketItemCache[taskId]?.name ?: "Заявка #$taskId" },
                    newStatusId = newStatusId,
                    newStatusName = newStatusName ?: newStatusId?.let { statusesById[it]?.name },
                    comment = trimmedComment,
                    counterValue = cleanCounter,
                    colorCounterValue = cleanColorCounter,
                    geoSnapshot = effectiveGeo,
                    equipmentScan = equipmentScan,
                    photos = stagedPhotos,
                    recordedAtEpochMs = nowEpochMs,
                    recordedAtText = recordedAtText,
                    lastError = toIntraException(t).message,
                    attemptCount = (getOutboxEntry(taskId)?.attemptCount ?: 0) + 1,
                    lastAttemptAtEpochMs = nowEpochMs,
                    noAccess = noAccess,
                    customFields = customFields,
                    customFieldFallbackNames = customFieldFallbackNames,
                    numericCustomFieldKeys = numericCustomFieldKeys,
                    extraCustomFieldsCommentLines = extraCustomFieldsCommentLines
                )
                outboxSyncMutex.withLock {
                    val allUpdated = PendingOutboxLogic.upsert(outboxStorage.loadAll(), entry)
                    outboxStorage.saveAll(allUpdated)
                    refreshOutboxFlowForUser(session.userId)
                }

                return@withContext Result.success(
                    TicketSaveResult(
                        movedToRepairedTab = false,
                        attachedCount = stagedPhotos.size,
                        statusChanged = newStatusId != null,
                        deferred = true,
                        deferredRecordedAt = recordedAtText
                    )
                )
            }
            Result.failure(toIntraException(t))
        }
    }

    suspend fun syncPendingOutboxNow(force: Boolean = false): Int = withContext(Dispatchers.IO) {
        var tempAuthCreated = false
        val session = credentialsProvider.currentSession() ?: run {
            val saved = sessionStorage.load() ?: return@withContext 0
            if (!saved.rememberMe || saved.login.isBlank() || saved.password.isEmpty()) {
                return@withContext 0
            }
            val resolved = authenticateTemporarySession(saved.login.trim(), saved.password)
                ?: return@withContext 0
            if (resolved.isArchive == true) return@withContext 0
            val tempSession = UserSession(
                baseUrl = SessionCredentialsProvider.FIXED_BASE_URL,
                login = resolved.resolvedLogin,
                password = saved.password,
                authCookieHeader = resolved.cookieHeader,
                userId = resolved.user.id,
                displayName = resolved.user.name?.takeIf { it.isNotBlank() } ?: resolved.resolvedLogin,
                email = resolved.user.email,
                phone = resolved.user.mobilePhone?.takeIf { it.isNotBlank() } ?: resolved.user.phone,
                position = resolved.user.position,
                roleType = resolved.user.roleType
            )
            credentialsProvider.setSession(tempSession)
            tempAuthCreated = true
            tempSession
        }
        try {
            outboxSyncMutex.withLock {
                val userEntries = PendingOutboxLogic.filterForUser(outboxStorage.loadAll(), session.userId)
                if (userEntries.isEmpty()) {
                    refreshOutboxFlowForUser(session.userId)
                    return@withLock 0
                }

                _isSyncingOutbox.value = true
                var syncedCount = 0
                try {
                    val nowEpochMs = System.currentTimeMillis()
                    for (entry in userEntries) {
                        if (!force) {
                            if (isPermanentOutboxError(entry.lastError) &&
                                entry.attemptCount >= MAX_PERMANENT_AUTO_RETRIES
                            ) {
                                continue
                            }
                            if (!isOutboxEntryBackoffReady(entry, nowEpochMs)) {
                                continue
                            }
                        }
                        val livePhotos = entry.photos.mapIndexedNotNull { idx, p ->
                            val f = File(p.filePath)
                            if (!f.exists()) null
                            else PendingPhoto(
                                id = p.id,
                                file = f,
                                nameWithoutExt = buildDeferredPhotoName(
                                    taskId = entry.taskId,
                                    recordedAtText = entry.recordedAtText,
                                    index = idx,
                                    documentType = p.documentType
                                ),
                                sizeBytes = f.length(),
                                isEnhanced = p.isEnhanced,
                                isBlurryWarning = p.isBlurryWarning,
                                sharpnessScore = p.sharpnessScore,
                                documentType = p.documentType,
                                createdAtEpochMs = p.createdAtEpochMs
                            )
                        }

                        // If geo address failed to resolve while offline, resolve it now that network is back
                        val resolvedGeo = entry.geoSnapshot?.let { snap ->
                            if (snap.addressResolved) {
                                snap
                            } else {
                                val parsed = runCatching {
                                    reverseGeocoderService?.resolveAddress(snap.latitude, snap.longitude)
                                }.getOrNull()
                                if (parsed != null && parsed.fullAddress.isNotBlank()) {
                                    snap.copy(
                                        postalCode = parsed.postalCode,
                                        country = parsed.country,
                                        region = parsed.region,
                                        district = parsed.district,
                                        locality = parsed.locality,
                                        street = parsed.street,
                                        houseNumber = parsed.houseNumber,
                                        fullAddress = parsed.fullAddress,
                                        suburb = parsed.suburb,
                                        placeName = parsed.placeName,
                                        geocoderProvider = parsed.providerName,
                                        entrance = parsed.entrance,
                                        addressResolved = true
                                    )
                                } else {
                                    snap
                                }
                            }
                        }

                        val deferredComment = buildSubmissionComment(
                            userComment = entry.comment,
                            counterValue = entry.counterValue,
                            colorCounterValue = entry.colorCounterValue,
                            photos = livePhotos,
                            geoSnapshot = resolvedGeo,
                            equipmentScan = entry.equipmentScan,
                            noAccess = entry.noAccess,
                            deferredRecordedAtText = entry.recordedAtText
                        )

                        try {
                            uploadPhotosAndPutTask(
                                taskId = entry.taskId,
                                newStatusId = entry.newStatusId,
                                photos = livePhotos,
                                comment = deferredComment,
                                customFields = entry.customFields,
                                customFieldFallbackNames = entry.customFieldFallbackNames,
                                numericCustomFieldKeys = entry.numericCustomFieldKeys,
                                extraCustomFieldsCommentLines = entry.extraCustomFieldsCommentLines,
                                onStageChange = {}
                            )

                            val remaining = PendingOutboxLogic.remove(outboxStorage.loadAll(), entry.taskId, session.userId)
                            outboxStorage.saveAll(remaining)
                            outboxStorage.deleteTaskPhotos(entry.taskId)
                            refreshOutboxFlowForUser(session.userId)
                            val cachedDetailBeforeClear = detailCache.remove(entry.taskId)
                            detailFreshAtMs.remove(entry.taskId)

                            val movedToRepaired = markLocalRepairedIfNeeded(
                                userId = session.userId,
                                taskId = entry.taskId,
                                newStatusId = entry.newStatusId,
                                newStatusName = entry.newStatusName,
                                fallbackTaskName = entry.taskName,
                                attachedPhotosCount = livePhotos.size,
                                recordedAtText = entry.recordedAtText,
                                cachedDetail = cachedDetailBeforeClear
                            )
                            syncedCount++
                            _outboxSyncedEvents.tryEmit(
                                OutboxSyncNotice(
                                    taskId = entry.taskId,
                                    movedToRepairedTab = movedToRepaired,
                                    recordedAtText = entry.recordedAtText,
                                    attachedCount = livePhotos.size
                                )
                            )
                        } catch (partial: PartialAttachmentSaveException) {
                            // Photos were already uploaded on the server -> strip them immediately to prevent duplicates
                            val errMsg = partial.message ?: "Документы прикреплены, но статус не обновлён"
                            val strippedEntry = OutboxSyncHelper.stripUploadedPhotosAfterPartialSave(
                                entry = entry,
                                errorMessage = errMsg
                            )
                            val updatedAll = PendingOutboxLogic.upsert(outboxStorage.loadAll(), strippedEntry)
                            outboxStorage.saveAll(updatedAll)
                            outboxStorage.deleteTaskPhotos(entry.taskId)
                            refreshOutboxFlowForUser(session.userId)
                        } catch (t: Throwable) {
                            val httpCode = (t as? IntraHttpException)?.httpCode
                            val errMsg = toIntraException(t).message ?: "Ошибка синхронизации"
                            val updatedEntry = entry.copy(
                                lastError = errMsg,
                                attemptCount = entry.attemptCount + 1,
                                lastAttemptAtEpochMs = System.currentTimeMillis()
                            )
                            val updatedAll = PendingOutboxLogic.upsert(outboxStorage.loadAll(), updatedEntry)
                            outboxStorage.saveAll(updatedAll)
                            refreshOutboxFlowForUser(session.userId)

                            if (isRecoverableOutboxFailure(t, httpCode)) {
                                // Intra is still unreachable, stop remaining queue items until recovery
                                break
                            }
                        }
                    }
                } finally {
                    _isSyncingOutbox.value = false
                }
                syncedCount
            }
        } finally {
            if (tempAuthCreated && _authState.value !is AuthState.Authenticated) {
                credentialsProvider.clearSession()
            }
        }
    }

    private suspend fun uploadPhotosAndPutTask(
        taskId: Int,
        newStatusId: Int?,
        photos: List<PendingPhoto>,
        comment: String,
        customFields: Map<String, String> = emptyMap(),
        customFieldFallbackNames: Map<String, String> = emptyMap(),
        numericCustomFieldKeys: Set<String> = emptySet(),
        extraCustomFieldsCommentLines: List<String> = emptyList(),
        onStageChange: (String) -> Unit
    ) {
        var fileTokens: String? = null
        if (photos.isNotEmpty()) {
            onStageChange("Загрузка фото (${photos.size})...")
            val parts = mutableListOf<MultipartBody.Part>()
            val jpegMediaType = "image/jpeg".toMediaType()

            photos.forEachIndexed { index, photo ->
                val fieldKey = "file$index"
                val requestBody = photo.file.asRequestBody(jpegMediaType)
                parts += MultipartBody.Part.createFormData(
                    fieldKey,
                    "${photo.nameWithoutExt}.jpg",
                    requestBody
                )
                parts += MultipartBody.Part.createFormData(
                    "${fieldKey}Name",
                    photo.nameWithoutExt
                )
            }

            val uploadResp = api.uploadTaskFiles(parts)
            if (!uploadResp.isSuccessful) {
                throw IntraHttpException(
                    uploadResp.code(),
                    "Ошибка загрузки фото: ${parseErrorMessage(uploadResp, stage = "POST api/TaskFile")}"
                )
            }
            val rawUpload = uploadResp.body()?.string().orEmpty()
            val tokens = extractFileTokensFromRaw(rawUpload, json)
            if (tokens.isBlank()) {
                throw IllegalStateException("Сервер не вернул токены загруженных файлов (POST api/TaskFile)")
            }
            fileTokens = tokens
        }

        val trimmedComment = comment.trim().takeIf { it.isNotEmpty() }
        if (newStatusId == null && fileTokens == null && trimmedComment == null && customFields.isEmpty()) {
            throw IllegalArgumentException("Нет изменений для сохранения")
        }

        statusTransitionEngine.executeResilientTaskUpdate(
            taskId = taskId,
            newStatusId = newStatusId,
            fileTokens = fileTokens,
            trimmedComment = trimmedComment,
            photosCount = photos.size,
            customFields = customFields,
            customFieldFallbackNames = customFieldFallbackNames,
            numericCustomFieldKeys = numericCustomFieldKeys,
            extraCustomFieldsCommentLines = extraCustomFieldsCommentLines,
            onStageChange = onStageChange
        )
    }

    private fun markLocalRepairedIfNeeded(
        userId: Int,
        taskId: Int,
        newStatusId: Int?,
        newStatusName: String? = null,
        fallbackTaskName: String = "",
        attachedPhotosCount: Int = 0,
        recordedAtText: String = "",
        cachedDetail: TicketDetail? = null
    ): Boolean {
        val resolvedName = newStatusId?.let { id ->
            statusesById[id]?.name?.takeIf { it.isNotBlank() }
        } ?: newStatusName
        val statusChangedToRepaired = newStatusId != null &&
            isRepairedStatus(
                statusId = newStatusId,
                statusName = resolvedName,
                repairedIds = findRepairedStatusIds(statusesById.values)
            )
        if (statusChangedToRepaired) {
            locallyRepairedTaskIds.add(taskId)
            repairedHistoryCache.keys
                .filter { it.startsWith("$taskId|") }
                .forEach { repairedHistoryCache[it] = true }

            val effectiveStatusName = resolvedName?.takeIf { it.isNotBlank() } ?: REPAIRED_STATUS_NAME
            val changeDisplay = recordedAtText.ifBlank {
                DateAndTextFormatter.formatLocalDateTime(LocalDateTime.now())
            }
            val baseItem = ticketItemCache[taskId] ?: appCompletedRepairedTickets[taskId]
            val updatedItem = if (baseItem != null) {
                baseItem.copy(
                    statusId = newStatusId,
                    statusName = effectiveStatusName,
                    changedText = changeDisplay,
                    changedRaw = changeDisplay,
                    attachmentCount = baseItem.attachmentCount + attachedPhotosCount,
                    hasHadRepairedStatus = true,
                    isLifetimeChecked = true
                )
            } else if (cachedDetail != null) {
                TicketItem(
                    id = taskId,
                    name = cachedDetail.name,
                    descriptionPreview = cachedDetail.description,
                    statusId = newStatusId,
                    statusName = effectiveStatusName,
                    priorityId = null,
                    priorityName = cachedDetail.priorityName,
                    serviceName = cachedDetail.serviceName,
                    creatorName = cachedDetail.creatorName,
                    createdText = cachedDetail.createdText,
                    changedText = changeDisplay,
                    changedRaw = changeDisplay,
                    deadlineText = cachedDetail.deadlineText,
                    isOverdue = cachedDetail.isOverdue,
                    attachmentCount = cachedDetail.attachments.size + attachedPhotosCount,
                    hasHadRepairedStatus = true,
                    isLifetimeChecked = true,
                    executors = cachedDetail.executors,
                    creatorPhone = cachedDetail.creatorPhone
                )
            } else {
                TicketItem(
                    id = taskId,
                    name = fallbackTaskName.ifBlank { "Заявка #$taskId" },
                    descriptionPreview = "",
                    statusId = newStatusId,
                    statusName = effectiveStatusName,
                    priorityId = null,
                    priorityName = "",
                    serviceName = "",
                    creatorName = "",
                    createdText = changeDisplay,
                    changedText = changeDisplay,
                    changedRaw = changeDisplay,
                    deadlineText = "Без срока",
                    isOverdue = false,
                    attachmentCount = attachedPhotosCount,
                    hasHadRepairedStatus = true,
                    isLifetimeChecked = true
                )
            }
            appCompletedRepairedTickets[taskId] = updatedItem
            ticketItemCache[taskId] = updatedItem
            saveAppCompletedRepairedDiskCache(userId)
        }
        return statusChangedToRepaired
    }

    private fun loadAppCompletedRepairedDiskCache(userId: Int): List<TicketItem> =
        diskCacheStore.loadAppCompletedRepaired(userId)

    private fun saveAppCompletedRepairedDiskCache(userId: Int) =
        diskCacheStore.saveAppCompletedRepaired(userId, appCompletedRepairedTickets.values)

    private fun loadBucketCacheFromDisk(userId: Int): TicketBucketsSnapshot? =
        diskCacheStore.loadBuckets(userId)

    private fun saveBucketCacheToDisk(userId: Int, snapshot: TicketBucketsSnapshot) =
        diskCacheStore.saveBuckets(userId, snapshot)

    private fun loadTicketListCacheFromDisk(userId: Int): List<TicketItem> =
        diskCacheStore.loadTicketList(userId)

    private fun saveTicketListCache(userId: Int, items: List<TicketItem>) {
        items.forEach { ticketItemCache[it.id] = it }
        diskCacheStore.saveTicketList(userId, items)
    }

    private fun loadTaskTypeFieldsDiskCache(): Map<String, List<TaskTypeFieldDef>> =
        diskCacheStore.loadTaskTypeFields()

    private fun saveTaskTypeFieldsDiskCache() =
        diskCacheStore.saveTaskTypeFields(taskTypeFieldsCache)

    private fun loadDetailDiskCache(userId: Int): List<TicketDetail> =
        diskCacheStore.loadDetails(userId)

    private fun saveDetailDiskCache(userId: Int) =
        diskCacheStore.saveDetails(userId, detailCache.values, detailFreshAtMs)

    private fun loadRepairedHistoryDiskCache(userId: Int): Map<String, Boolean> =
        diskCacheStore.loadRepairedHistory(userId)

    private fun saveRepairedHistoryDiskCache(userId: Int) =
        diskCacheStore.saveRepairedHistory(userId, repairedHistoryCache)

    suspend fun downloadAttachmentToCacheFile(attachment: TaskAttachment): Result<File> =
        withContext(Dispatchers.IO) {
            try {
                requireAuthenticatedSession()
                val dir = File(context.cacheDir, "downloads").apply { mkdirs() }
                val safeName = attachment.name.replace(Regex("[^A-Za-zА-Яа-я0-9._-]"), "_")
                    .ifBlank { "file_${attachment.id}" }
                val outFile = File(dir, "${attachment.id}_$safeName")
                if (outFile.exists() && outFile.length() > 128L) {
                    return@withContext Result.success(outFile)
                }
                val resp = api.downloadTaskFile(attachment.id)
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Не удалось скачать файл: ${parseErrorMessage(resp)}")
                }
                val body = resp.body() ?: throw IllegalStateException("Пустой файл")
                body.byteStream().use { input ->
                    OutboxSyncHelper.writeStreamAtomicallyToFile(input, outFile, minBytes = 128L)
                }
                Result.success(outFile)
            } catch (t: Throwable) {
                Result.failure(toIntraException(t))
            }
        }

    suspend fun downloadAttachmentForViewing(attachment: TaskAttachment): Result<Uri> =
        downloadAttachmentToCacheFile(attachment).map { outFile ->
            FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                outFile
            )
        }

    private fun requireAuthenticatedSession(): UserSession {
        return credentialsProvider.currentSession()
            ?: throw IllegalStateException("Требуется авторизация")
    }

    private suspend fun refreshStatusCatalog(forceRefresh: Boolean = false): List<TaskStatusDto> =
        statusTransitionEngine.refreshStatusCatalog(forceRefresh)

    private suspend fun ensureRepairedStatusDiscovered(userId: Int): TaskStatusDto? =
        statusTransitionEngine.ensureRepairedStatusDiscovered(userId)

    private fun persistRepairedHintIfPresent(statuses: Iterable<TaskStatusDto>) =
        diskCacheStore.persistRepairedHintIfPresent(statuses)

    private fun loadPersistedRepairedHint(): TaskStatusDto? =
        diskCacheStore.loadPersistedRepairedHint()

    private fun seedPersistedRepairedHintIntoCatalog(): TaskStatusDto? =
        statusTransitionEngine.seedPersistedRepairedHintIntoCatalog()

    private fun loadDiskStatusCatalog(): List<TaskStatusDto> =
        diskCacheStore.loadStatusCatalog()

    private fun saveDiskStatusCatalog(list: List<TaskStatusDto>) =
        diskCacheStore.saveStatusCatalog(list)

    private suspend fun checkTaskHadRepairedInLifetime(
        taskId: Int,
        repairedIds: Set<Int>
    ): Boolean? = statusTransitionEngine.checkTaskHadRepairedInLifetime(taskId, repairedIds)

    private fun toIntraException(t: Throwable): IntraNetworkException {
        if (t is VpnBlockedConnectionException) {
            return IntraNetworkException(
                message = t.message ?: "Сервер недоступен через активный VPN",
                isVpnBlocked = true,
                cause = t
            )
        }
        val msg = when (t) {
            is UnknownHostException ->
                "Не удалось подключиться к серверу intra.lantaservice.com. Проверьте интернет-соединение"
            is SocketTimeoutException ->
                "Превышено время ожидания ответа от сервера intra.lantaservice.com"
            is ConnectException ->
                "Сервер intra.lantaservice.com временно недоступен"
            is SSLException ->
                formatSslExceptionMessage(t)
            else -> t.message?.takeIf { it.isNotBlank() } ?: "Ошибка сети"
        }
        return IntraNetworkException(message = msg, isVpnBlocked = false, cause = t)
    }

    private fun parseErrorMessage(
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

    companion object {
        const val REPAIRED_STATUS_NAME = IntraStatusTransitionEngine.REPAIRED_STATUS_NAME
        const val REPAIRED_STATUS_KEYWORD = IntraStatusTransitionEngine.REPAIRED_STATUS_KEYWORD
        const val SPV_STATUS_NAME = IntraStatusTransitionEngine.SPV_STATUS_NAME
        private const val STATUS_CACHE_TTL_MS = IntraStatusTransitionEngine.STATUS_CACHE_TTL_MS

        val ALLOWED_LIST_STATUS_NAMES = IntraStatusTransitionEngine.ALLOWED_LIST_STATUS_NAMES
        val DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES = IntraStatusTransitionEngine.DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES
        val SAFE_INTERMEDIATE_HOP_STATUS_NAMES = IntraStatusTransitionEngine.SAFE_INTERMEDIATE_HOP_STATUS_NAMES

        fun findCatalogRepairedStatus(statuses: Iterable<TaskStatusDto>): TaskStatusDto? =
            IntraStatusTransitionEngine.findCatalogRepairedStatus(statuses)

        fun mergeStatusCatalog(
            existing: Map<Int, TaskStatusDto>,
            incoming: Iterable<TaskStatusDto>
        ): Map<Int, TaskStatusDto> =
            IntraStatusTransitionEngine.mergeStatusCatalog(existing, incoming)

        fun parseTaskStatusesFlexible(raw: JsonElement, json: Json): List<TaskStatusDto> =
            IntraStatusTransitionEngine.parseTaskStatusesFlexible(raw, json)

        fun normalizeStatusKey(statusName: String?): String =
            IntraStatusTransitionEngine.normalizeStatusKey(statusName)

        fun isAllowedListStatusName(statusName: String?): Boolean =
            IntraStatusTransitionEngine.isAllowedListStatusName(statusName)

        fun isDirectRepairedEligibleStatus(statusName: String?): Boolean =
            IntraStatusTransitionEngine.isDirectRepairedEligibleStatus(statusName)

        fun isSafeIntermediateHopStatus(statusName: String?): Boolean =
            IntraStatusTransitionEngine.isSafeIntermediateHopStatus(statusName)

        fun prioritizeTransitions(
            transitions: List<TaskStatusSimpleViewDto>
        ): List<TaskStatusSimpleViewDto> =
            IntraStatusTransitionEngine.prioritizeTransitions(transitions)

        fun findAllowedListStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> =
            IntraStatusTransitionEngine.findAllowedListStatusIds(statuses)

        fun isRejectedStatusName(statusName: String?): Boolean =
            IntraStatusTransitionEngine.isRejectedStatusName(statusName)

        fun findDocumentRequiredStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> =
            IntraStatusTransitionEngine.findDocumentRequiredStatusIds(statuses)

        fun findClosedStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> =
            IntraStatusTransitionEngine.findClosedStatusIds(statuses)

        fun findRejectedStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> =
            IntraStatusTransitionEngine.findRejectedStatusIds(statuses)

        fun mergeActiveWithAppCompletedRepaired(
            activeItems: List<TicketItem>,
            appCompletedItems: Collection<TicketItem>
        ): List<TicketItem> =
            IntraStatusTransitionEngine.mergeActiveWithAppCompletedRepaired(activeItems, appCompletedItems)

        fun buildTaskUpdateJsonObject(
            statusId: Int?,
            fileTokens: String?,
            comment: String?,
            customFields: Map<String, String> = emptyMap(),
            numericFieldKeys: Set<String> = emptySet()
        ): JsonObject =
            IntraStatusTransitionEngine.buildTaskUpdateJsonObject(
                statusId = statusId,
                fileTokens = fileTokens,
                comment = comment,
                customFields = customFields,
                numericFieldKeys = numericFieldKeys
            )

        fun encodeTaskUpdateJson(
            payload: JsonObject,
            json: Json = IntraJson.lenient
        ): String =
            IntraStatusTransitionEngine.encodeTaskUpdateJson(payload, json)

        fun formatDetailedApiError(
            code: Int,
            rawBody: String?,
            stage: String? = null,
            sentKeys: Collection<String> = emptyList(),
            json: Json = IntraJson.lenient
        ): String =
            IntraStatusTransitionEngine.formatDetailedApiError(code, rawBody, stage, sentKeys, json)

        const val MAX_PERMANENT_AUTO_RETRIES = 1
        private const val OUTBOX_BACKOFF_BASE_MS = 20_000L
        private const val OUTBOX_BACKOFF_MAX_MS = 5 * 60_000L
        private val PERMANENT_HTTP_REGEX = Regex("\\bHTTP\\s+4\\d{2}\\b")
        private val RECOVERABLE_HTTP_REGEX = Regex("\\bHTTP\\s+(?:408|429|502|503|504)\\b")

        fun isTargetStatusSatisfied(
            actualStatusId: Int?,
            actualStatusName: String?,
            targetStatusId: Int,
            targetStatusName: String?,
            repairedStatusIds: Set<Int>
        ): Boolean =
            IntraStatusTransitionEngine.isTargetStatusSatisfied(
                actualStatusId = actualStatusId,
                actualStatusName = actualStatusName,
                targetStatusId = targetStatusId,
                targetStatusName = targetStatusName,
                repairedStatusIds = repairedStatusIds
            )

        fun shouldAttemptWorkflowHops(targetStatusId: Int?): Boolean =
            IntraStatusTransitionEngine.shouldAttemptWorkflowHops(targetStatusId)

        fun isPermanentOutboxError(lastError: String?): Boolean {
            val msg = lastError.orEmpty()
            if (msg.isBlank()) return false
            if (RECOVERABLE_HTTP_REGEX.containsMatchIn(msg)) return false
            return PERMANENT_HTTP_REGEX.containsMatchIn(msg) ||
                msg.contains("Документы прикреплены", ignoreCase = true)
        }

        fun hasAutoRetryableOutboxEntries(entries: List<PendingOutboxEntry>): Boolean {
            return entries.any { entry ->
                !(isPermanentOutboxError(entry.lastError) && entry.attemptCount >= MAX_PERMANENT_AUTO_RETRIES)
            }
        }

        fun isOutboxEntryBackoffReady(entry: PendingOutboxEntry, nowEpochMs: Long): Boolean {
            if (entry.lastAttemptAtEpochMs <= 0L) return true
            val shift = (entry.attemptCount - 1).coerceIn(0, 5)
            val delayMs = minOf(OUTBOX_BACKOFF_BASE_MS * (1L shl shift), OUTBOX_BACKOFF_MAX_MS)
            return (nowEpochMs - entry.lastAttemptAtEpochMs) >= delayMs
        }

        fun isRecoverableOutboxFailure(t: Throwable, httpCode: Int? = (t as? IntraHttpException)?.httpCode): Boolean {
            if (t is PartialAttachmentSaveException) return false
            if (httpCode != null) {
                return httpCode in setOf(408, 429, 502, 503, 504)
            }
            return t is IOException ||
                t is IntraNetworkException ||
                t.cause is IOException
        }

        fun buildDeferredComment(userComment: String, recordedAtText: String): String {
            val clean = userComment.trim()
            val marker = "[Отложенная отправка: попытка от $recordedAtText]"
            if (clean.contains(marker)) return clean
            return if (clean.isEmpty()) marker else "$clean\n\n$marker"
        }

        fun buildSubmissionComment(
            userComment: String,
            counterValue: String = "",
            colorCounterValue: String = "",
            photos: List<PendingPhoto> = emptyList(),
            geoSnapshot: GeoAddressSnapshot? = null,
            equipmentScan: EquipmentScanResult? = null,
            noAccess: Boolean = false,
            deferredRecordedAtText: String? = null
        ): String {
            val sections = mutableListOf<String>()
            val cleanUser = userComment.trim()
            if (cleanUser.isNotEmpty()) {
                sections += cleanUser
            }

            if (noAccess && !cleanUser.contains("нет доступа", ignoreCase = true)) {
                sections += "Примечание: Нет доступа к оборудованию (тест-лист и счётчик не приложены)"
            }

            val cleanCounter = TaskSaveValidator.normalizeCounterDigits(counterValue)
            val cleanColorCounter = TaskSaveValidator.normalizeCounterDigits(colorCounterValue)
            if (cleanCounter.isNotEmpty() && cleanColorCounter.isNotEmpty()) {
                val lines = buildList {
                    if (!cleanUser.contains("Счётчик копий (чёрно-белый):") && !cleanUser.contains("Счётчик копий (АВР):")) {
                        add("Счётчик копий (чёрно-белый): ${AvrCounterParser.formatCounterDisplay(cleanCounter)}")
                    }
                    if (!cleanUser.contains("Счётчик копий (цветной):")) {
                        add("Счётчик копий (цветной): ${AvrCounterParser.formatCounterDisplay(cleanColorCounter)}")
                    }
                }
                if (lines.isNotEmpty()) sections += lines.joinToString("\n")
            } else if (cleanCounter.isNotEmpty() && !cleanUser.contains("Счётчик копий (АВР):")) {
                sections += "Счётчик копий (АВР): ${AvrCounterParser.formatCounterDisplay(cleanCounter)}"
            } else if (cleanColorCounter.isNotEmpty() && !cleanUser.contains("Счётчик копий (цветной):")) {
                sections += "Счётчик копий (цветной): ${AvrCounterParser.formatCounterDisplay(cleanColorCounter)}"
            }

            if (equipmentScan != null &&
                equipmentScan.modelName.isBlank() &&
                equipmentScan.inventoryNumber.isBlank() &&
                equipmentScan.serialNumber.isNotBlank() &&
                !cleanUser.contains("Серийный номер (АВР):")
            ) {
                val notePart = if (equipmentScan.matchNote.isNotBlank() && equipmentScan.matchesTicket != null) {
                    " (${equipmentScan.matchNote})"
                } else {
                    ""
                }
                sections += "Серийный номер (АВР): ${equipmentScan.serialNumber}$notePart"
            }

            if (photos.isNotEmpty() && !cleanUser.contains("Документы:")) {
                val avrCount = photos.count { it.documentType == PhotoDocumentType.AVR }
                val testCount = photos.count { it.documentType == PhotoDocumentType.TEST_LIST }
                val cfgCount = photos.count { it.documentType == PhotoDocumentType.CONFIG_LIST }
                val parts = buildList {
                    if (avrCount > 0) add("АВР ($avrCount)")
                    if (testCount > 0) add("Тест-лист ($testCount)")
                    if (cfgCount > 0) add("Лист конфигурации ($cfgCount)")
                }
                if (parts.isNotEmpty()) {
                    sections += "Документы: ${parts.joinToString(", ")}"
                }
            }

            if (equipmentScan != null &&
                (equipmentScan.modelName.isNotBlank() || equipmentScan.inventoryNumber.isNotBlank()) &&
                !cleanUser.contains("Оборудование:")
            ) {
                val equipSummary = equipmentScan.formatSummaryForComment()
                if (equipSummary.isNotBlank()) {
                    sections += "Оборудование: $equipSummary"
                }
            }

            if (geoSnapshot != null && !cleanUser.contains("Геолокация:")) {
                sections += geoSnapshot.formatSummaryForComment()
            }

            val baseText = sections.joinToString("\n\n")
            return if (!deferredRecordedAtText.isNullOrBlank()) {
                buildDeferredComment(baseText, deferredRecordedAtText)
            } else {
                baseText
            }
        }

        fun buildDeferredPhotoName(
            taskId: Int,
            recordedAtText: String,
            index: Int,
            documentType: PhotoDocumentType? = null
        ): String {
            val compactStamp = recordedAtText
                .replace(".", "")
                .replace(":", "")
                .replace(" ", "_")
                .replace(Regex("[^A-Za-z0-9_-]"), "")
                .ifBlank { "queued" }
            val prefix = if (documentType != null) "${documentType.filePrefix}_" else ""
            return "${prefix}task${taskId}_${compactStamp}_${index + 1}"
        }

        fun extractEmailLocalPart(input: String): String? {
            val atIdx = input.indexOf('@')
            if (atIdx <= 0) return null
            return input.substring(0, atIdx).trim().takeIf { it.isNotEmpty() }
        }

        fun findRepairedStatusIds(statuses: Iterable<TaskStatusDto>): Set<Int> =
            IntraStatusTransitionEngine.findRepairedStatusIds(statuses)

        fun enrichToStatuses(
            toStatuses: List<TaskStatusSimpleViewDto>,
            statusesById: Map<Int, TaskStatusDto>
        ): List<TaskStatusSimpleViewDto> =
            IntraStatusTransitionEngine.enrichToStatuses(toStatuses, statusesById)

        fun findBestRepairedTarget(toStatuses: List<TaskStatusSimpleViewDto>): TaskStatusSimpleViewDto? =
            IntraStatusTransitionEngine.findBestRepairedTarget(toStatuses)

        fun isSpvStatusName(statusName: String?): Boolean =
            IntraStatusTransitionEngine.isSpvStatusName(statusName)

        fun findBestSpvTarget(toStatuses: List<TaskStatusSimpleViewDto>): TaskStatusSimpleViewDto? =
            IntraStatusTransitionEngine.findBestSpvTarget(toStatuses)

        fun isRepairedStatus(
            statusId: Int?,
            statusName: String?,
            repairedIds: Set<Int>
        ): Boolean =
            IntraStatusTransitionEngine.isRepairedStatus(statusId, statusName, repairedIds)

        fun parseTaskForm(raw: JsonElement, json: Json): TaskFormDto =
            IntraStatusTransitionEngine.parseTaskForm(raw, json)

        fun extractRawTaskAddress(raw: JsonElement): String? =
            IntraStatusTransitionEngine.extractRawTaskAddress(raw)

        fun extractLifetimeStatusId(obj: JsonObject): Int? =
            IntraStatusTransitionEngine.extractLifetimeStatusId(obj)

        fun parseLifetimeEvent(
            obj: JsonObject,
            statusesById: Map<Int, TaskStatusDto> = emptyMap(),
            prioritiesById: Map<Int, TaskPriorityDto> = emptyMap(),
            servicesById: Map<Int, String> = emptyMap()
        ): TicketLifetimeEvent =
            IntraStatusTransitionEngine.parseLifetimeEvent(obj, statusesById, prioritiesById, servicesById)

        private fun lifetimeCacheKey(taskId: Int, changed: String?): String {
            return "$taskId|${changed.orEmpty()}"
        }

        /**
         * Maps an SSL/TLS exception and its cause chain to an actionable Russian message
         * (date validity, untrusted CA root, hostname mismatch, or mid-handshake reset).
         */
        fun formatSslExceptionMessage(t: Throwable): String {
            val chain = mutableListOf<Throwable>()
            var cur: Throwable? = t
            while (cur != null && chain.size < 10) {
                chain += cur
                cur = cur.cause
            }
            val joinedMsg = chain.mapNotNull { it.message }.joinToString(" | ").lowercase()

            if (chain.any { it is CertificateExpiredException || it is CertificateNotYetValidException } ||
                joinedMsg.contains("not yet valid") ||
                joinedMsg.contains("expired") ||
                joinedMsg.contains("validity")
            ) {
                return "Ошибка сертификата сервера (проверьте дату и время на телефоне)"
            }
            if (chain.any { it is CertPathValidatorException } ||
                joinedMsg.contains("trust anchor") ||
                joinedMsg.contains("certpath") ||
                joinedMsg.contains("certificate_verify_failed") ||
                joinedMsg.contains("untrusted") ||
                joinedMsg.contains("unknown ca")
            ) {
                return "Ошибка проверки сертификата сервера (убедитесь, что дата на телефоне верна и нет HTTPS-фильтрации)"
            }
            if (chain.any { it is SSLPeerUnverifiedException } || joinedMsg.contains("hostname")) {
                return "Имя сервера intra.lantaservice.com не совпадает с сертификатом (проверьте VPN или прокси)"
            }
            if (joinedMsg.contains("reset") ||
                joinedMsg.contains("abort") ||
                joinedMsg.contains("eof") ||
                joinedMsg.contains("closed") ||
                joinedMsg.contains("broken pipe") ||
                joinedMsg.contains("protocol") ||
                joinedMsg.contains("handshake")
            ) {
                return "Сбой защищенного соединения (TLS) с сервером. Проверьте сеть, VPN или попробуйте ещё раз"
            }
            return "Ошибка защищенного соединения (TLS/SSL) с сервером"
        }
    }
}
