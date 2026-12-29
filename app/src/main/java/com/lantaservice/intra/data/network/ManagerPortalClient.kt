package com.lantaservice.intra.data.network

import android.os.Build
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerEngineerTicket
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerLiveResponse
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.ManagerRoutesExportEngineer
import com.lantaservice.intra.data.model.ManagerRoutesExportPoint
import com.lantaservice.intra.data.model.ManagerRoutesExportResponse
import com.lantaservice.intra.data.model.ManagerStatsCounts
import com.lantaservice.intra.data.model.ManagerStatsEngineerRow
import com.lantaservice.intra.data.model.ManagerStatsPeriod
import com.lantaservice.intra.data.model.ManagerStatsResponse
import com.lantaservice.intra.data.model.ManagerStatsSummary
import com.lantaservice.intra.data.model.ManagerStatsTicketRow
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.PortalAppAuthResult
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.PortalEndpointNotFoundException
import com.lantaservice.intra.data.model.TicketItem
import java.util.TimeZone
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.OcrLayoutTemplate
import com.lantaservice.intra.util.OcrLearningItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import okhttp3.ConnectionSpec
import okhttp3.Dns
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

class ManagerPortalClient(
    private val json: Json,
    resilientDns: Dns? = null,
    baseOkHttpClient: OkHttpClient? = null
) {
    private val httpClient: OkHttpClient = (baseOkHttpClient?.newBuilder() ?: OkHttpClient.Builder())
        .apply {
            if (resilientDns != null) {
                dns(resilientDns)
            }
        }
        .connectionSpecs(
            listOf(
                IntraConnectionManager.COMPACT_IIS_TLS_1_2,
                ConnectionSpec.MODERN_TLS,
                ConnectionSpec.COMPATIBLE_TLS
            )
        )
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(12, TimeUnit.SECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun checkConfig(baseUrl: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
            require(base.isNotEmpty()) { "Укажите адрес сервера VPS" }
            val req = Request.Builder()
                .url("$base/api/app-config")
                .get()
                .build()
            httpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Сервер ответил HTTP ${resp.code}")
                }
                val root = json.parseToJsonElement(raw).jsonObject
                if (root["ok"]?.let { (it as? JsonPrimitive)?.booleanOrNull } != true) {
                    throw IllegalStateException("Некорректный ответ сервера")
                }
                root.str("version").ifBlank { "ok" }
            }
        }
    }

    suspend fun appAuth(
        baseUrl: String,
        login: String,
        password: String
    ): PortalAppAuthResult = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        require(base.isNotEmpty()) { "Не указан адрес сервера VPS" }
        val payload = buildJsonObject {
            put("login", login.trim())
            put("password", password)
        }.toString()
        val req = Request.Builder()
            .url("$base/api/app-auth")
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
            if (resp.code == 401 || resp.code == 403) {
                throw PortalAuthRejectedException(
                    resp.code,
                    obj?.str("error")?.ifBlank { "Неверный логин или пароль" } ?: "Неверный логин или пароль"
                )
            }
            if (!resp.isSuccessful || obj == null) {
                throw IllegalStateException(
                    obj?.str("error")?.ifBlank { "Ошибка сервера (HTTP ${resp.code})" } ?: "Ошибка сервера (HTTP ${resp.code})"
                )
            }
            val userObj = obj["user"] as? JsonObject
            val role = obj.str("role").ifBlank { userObj?.str("role").orEmpty() }.ifBlank { ManagerPortalHelper.ROLE_ENGINEER }
            PortalAppAuthResult(
                ok = (obj["ok"] as? JsonPrimitive)?.booleanOrNull ?: true,
                role = role,
                authMode = obj.str("authMode").ifBlank { "intraservice" },
                token = obj.str("token").takeIf { it.isNotBlank() },
                username = userObj?.str("username").orEmpty().ifBlank { login.trim() },
                displayName = userObj?.str("displayName").orEmpty().ifBlank { userObj?.str("username").orEmpty().ifBlank { login.trim() } },
                canSwitchToEngineer = (userObj?.get("canSwitchToEngineer") as? JsonPrimitive)?.booleanOrNull
                    ?: (role == ManagerPortalHelper.ROLE_ADMIN || role == ManagerPortalHelper.ROLE_MANAGER),
                hasIntraSession = (userObj?.get("hasIntraSession") as? JsonPrimitive)?.booleanOrNull
                    ?: (obj.str("authMode") == "intraservice"),
                intraUserId = (obj["intraUserId"] as? JsonPrimitive)?.intOrNull ?: 0
            )
        }
    }

    suspend fun fetchLive(baseUrl: String, token: String): ManagerLiveResponse = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val req = Request.Builder()
            .url("$base/api/manager/live")
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            val root = json.parseToJsonElement(raw).jsonObject
            val arr = root["engineers"] as? JsonArray ?: JsonArray(emptyList())
            val engineers = arr.mapNotNull { el ->
                val o = el as? JsonObject ?: return@mapNotNull null
                val ticketsArr = (o["tickets"] as? JsonArray).orEmpty().mapNotNull { tEl ->
                    val t = tEl as? JsonObject ?: return@mapNotNull null
                    ManagerEngineerTicket(
                        id = t.intVal("id"),
                        name = t.str("name"),
                        statusName = t.str("statusName"),
                        bucket = t.str("bucket"),
                        deadlineText = t.str("deadlineText"),
                        isOverdue = t.boolVal("isOverdue"),
                        address = t.str("address")
                    )
                }
                val isOnlineVal = o.boolVal("online") || o.boolVal("isOnline")
                ManagerLiveEngineer(
                    login = o.str("login"),
                    fio = o.str("fio"),
                    platform = o.str("platform"),
                    appVersion = o.str("appVersion"),
                    department = o.str("department"),
                    position = o.str("position"),
                    online = isOnlineVal,
                    lastSeenMs = o.longVal("lastSeenMs"),
                    lastGeoText = o.str("lastGeoText"),
                    lastLat = o.doubleValOrNull("lastLat"),
                    lastLon = o.doubleValOrNull("lastLon"),
                    lastAccuracy = o.doubleValOrNull("lastAccuracy"),
                    lastAddress = o.str("lastAddress"),
                    inWorkCount = o.intVal("inWorkCount"),
                    overdueCount = o.intVal("overdueCount"),
                    completedCount = o.intVal("completedCount"),
                    isSelected = o.boolVal("isSelected"),
                    isHidden = o.boolVal("isHidden"),
                    tickets = ticketsArr
                )
            }
            val prefsObj = root["managerPrefs"] as? JsonObject
            val prefs = ManagerTeamPrefs(
                filterConfigured = prefsObj?.boolVal("filterConfigured") ?: false,
                selectedLogins = (prefsObj?.get("selectedLogins") as? JsonArray).orEmpty()
                    .mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim()?.lowercase() }
                    .filter { it.isNotEmpty() && !ManagerPortalHelper.isExcludedEngineerIdentity(it, "") }
                    .toSet()
            )
            val metaObj = root["directoryMeta"] as? JsonObject
            val canSync = metaObj?.boolVal("canSyncDirectory") ?: false
            val filteredEngineers = engineers.filterNot {
                ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
            }
            ManagerLiveResponse(engineers = filteredEngineers, prefs = prefs, canSyncDirectory = canSync)
        }
    }

    suspend fun savePreferences(
        baseUrl: String,
        token: String,
        filterConfigured: Boolean? = null,
        selectedLogins: Set<String>? = null,
        addLogins: List<String>? = null,
        removeLogins: List<String>? = null
    ): ManagerTeamPrefs = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val payload = buildJsonObject {
            if (filterConfigured != null) put("filterConfigured", filterConfigured)
            if (selectedLogins != null) {
                put("selectedLogins", buildJsonArray { selectedLogins.forEach { add(JsonPrimitive(it)) } })
            }
            if (addLogins != null) {
                put("addLogins", buildJsonArray { addLogins.forEach { add(JsonPrimitive(it)) } })
            }
            if (removeLogins != null) {
                put("removeLogins", buildJsonArray { removeLogins.forEach { add(JsonPrimitive(it)) } })
            }
        }
        val req = Request.Builder()
            .url("$base/api/manager/preferences")
            .header("Authorization", "Bearer $token")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            val root = json.parseToJsonElement(raw).jsonObject
            val prefsObj = root["managerPrefs"] as? JsonObject
            ManagerTeamPrefs(
                filterConfigured = prefsObj?.boolVal("filterConfigured") ?: false,
                selectedLogins = (prefsObj?.get("selectedLogins") as? JsonArray).orEmpty()
                    .mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim()?.lowercase() }
                    .filter { it.isNotEmpty() }
                    .toSet()
            )
        }
    }

    suspend fun syncDirectory(baseUrl: String, token: String): Int = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val req = Request.Builder()
            .url("$base/api/manager/sync-directory")
            .header("Authorization", "Bearer $token")
            .post("{}".toRequestBody(jsonMediaType))
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            val root = json.parseToJsonElement(raw).jsonObject
            root.intVal("totalCount")
        }
    }

    suspend fun fetchGeoHistory(
        baseUrl: String,
        token: String,
        login: String = "",
        search: String = "",
        date: String = "",
        scope: String = "",
        limit: Int = 500
    ): List<ManagerGeoPoint> = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val urlBuilder = "$base/api/manager/geo-history".toHttpUrlOrNull()?.newBuilder()
            ?: throw IllegalStateException("Некорректный адрес сервера VPS")
        if (login.isNotBlank()) urlBuilder.addQueryParameter("login", login.trim())
        if (search.isNotBlank()) urlBuilder.addQueryParameter("search", search.trim())
        if (date.isNotBlank()) urlBuilder.addQueryParameter("date", date.trim())
        if (scope.isNotBlank()) urlBuilder.addQueryParameter("scope", scope.trim().lowercase())
        urlBuilder.addQueryParameter("limit", limit.toString())

        val req = Request.Builder()
            .url(urlBuilder.build())
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            val root = json.parseToJsonElement(raw).jsonObject
            val arr = root["items"] as? JsonArray ?: return@use emptyList()
            arr.mapNotNull { el ->
                val o = el as? JsonObject ?: return@mapNotNull null
                ManagerGeoPoint(
                    id = o.longVal("id"),
                    login = o.str("login"),
                    fio = o.str("fio"),
                    lat = o.doubleValOrNull("lat") ?: 0.0,
                    lon = o.doubleValOrNull("lon") ?: 0.0,
                    accuracy = o.doubleValOrNull("accuracy"),
                    address = o.str("address"),
                    eventType = o.str("eventType"),
                    ticketId = o.intValOrNull("ticketId"),
                    createdText = o.str("createdText"),
                    createdAtMs = parseTimestampMs(o)
                )
            }.filterNot { ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio) }
        }
    }

    suspend fun fetchAdminLogs(
        baseUrl: String,
        token: String,
        login: String = "",
        search: String = "",
        level: String = "",
        date: String = "",
        limit: Int = 500
    ): List<AdminDiagnosticLog> = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val urlBuilder = "$base/api/admin/logs".toHttpUrlOrNull()?.newBuilder()
            ?: throw IllegalStateException("Некорректный адрес сервера VPS")
        if (login.isNotBlank()) urlBuilder.addQueryParameter("login", login.trim())
        if (search.isNotBlank()) urlBuilder.addQueryParameter("search", search.trim())
        if (level.isNotBlank()) urlBuilder.addQueryParameter("level", level.trim())
        if (date.isNotBlank()) urlBuilder.addQueryParameter("date", date.trim())
        urlBuilder.addQueryParameter("limit", limit.toString())

        val req = Request.Builder()
            .url(urlBuilder.build())
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия истекла")
            if (resp.code == 403) throw IllegalStateException("Доступ к скрытым логам разрешён только администратору")
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            val root = json.parseToJsonElement(raw).jsonObject
            val arr = root["items"] as? JsonArray ?: return@use emptyList()
            arr.mapNotNull { el ->
                val o = el as? JsonObject ?: return@mapNotNull null
                AdminDiagnosticLog(
                    id = o.longVal("id"),
                    createdAtMs = parseTimestampMs(o),
                    createdText = o.str("createdText"),
                    login = o.str("login"),
                    fio = o.str("fio"),
                    level = o.str("level").ifBlank { "info" },
                    eventType = o.str("eventType"),
                    platform = o.str("platform"),
                    appVersion = o.str("appVersion"),
                    message = o.str("message"),
                    detailsJson = o.str("detailsJson").ifBlank { "{}" }
                )
            }
        }
    }

    suspend fun downloadAdminLogsCsv(
        baseUrl: String,
        token: String,
        login: String = "",
        search: String = "",
        level: String = "",
        date: String = "",
        limit: Int = 500
    ): String = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val urlBuilder = "$base/api/admin/logs.csv".toHttpUrlOrNull()?.newBuilder()
            ?: throw IllegalStateException("Некорректный адрес сервера VPS")
        if (login.isNotBlank()) urlBuilder.addQueryParameter("login", login.trim())
        if (search.isNotBlank()) urlBuilder.addQueryParameter("search", search.trim())
        if (level.isNotBlank()) urlBuilder.addQueryParameter("level", level.trim())
        if (date.isNotBlank()) urlBuilder.addQueryParameter("date", date.trim())
        urlBuilder.addQueryParameter("limit", limit.toString())

        val req = Request.Builder()
            .url(urlBuilder.build())
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IllegalStateException("Не удалось скачать CSV (HTTP ${resp.code})")
            raw
        }
    }

    // Silent background telemetry (fire-and-forget; never throws)
    suspend fun sendTelemetryLog(
        baseUrl: String,
        telemetryKey: String,
        eventType: String,
        level: String = "info",
        login: String = "",
        fio: String = "",
        message: String = "",
        details: Map<String, String> = emptyMap()
    ) = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        if (base.isEmpty()) return@withContext
        runCatching {
            val nowMs = System.currentTimeMillis()
            val body = buildJsonObject {
                put("eventType", eventType.take(64))
                put("level", level.take(24))
                put("login", login.trim().take(120))
                put("fio", fio.trim().take(160))
                put("platform", "android")
                put("appVersion", BuildConfig.VERSION_NAME)
                put("clientTime", formatRuDateTime(nowMs))
                put("timestampMs", nowMs)
                put("userAgent", "Android ${Build.VERSION.RELEASE} (${Build.MODEL})".take(220))
                put("message", message.take(1000))
                if (details.isNotEmpty()) {
                    put("details", buildJsonObject {
                        details.forEach { (k, v) ->
                            if (!SECRET_KEY_REGEX.containsMatchIn(k)) {
                                put(k, v.take(500))
                            }
                        }
                    })
                }
            }.toString()
            postTelemetry(base, telemetryKey, "/api/telemetry/log", body)
        }
    }

    suspend fun sendTelemetryGeo(
        baseUrl: String,
        telemetryKey: String,
        login: String,
        fio: String,
        lat: Double,
        lon: Double,
        accuracy: Double?,
        address: String,
        eventType: String = "GEO",
        ticketId: Int? = null
    ) = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        if (base.isEmpty() || login.isBlank()) return@withContext
        runCatching {
            val nowMs = System.currentTimeMillis()
            val body = buildJsonObject {
                put("login", login.trim().take(120))
                put("fio", fio.trim().take(160))
                put("lat", lat)
                put("lon", lon)
                if (accuracy != null && accuracy.isFinite()) put("accuracy", accuracy)
                put("address", address.trim().take(260))
                put("eventType", eventType.take(64))
                if (ticketId != null && ticketId > 0) put("ticketId", ticketId)
                put("platform", "android")
                put("appVersion", BuildConfig.VERSION_NAME)
                put("clientTime", formatRuDateTime(nowMs))
                put("timestampMs", nowMs)
            }.toString()
            postTelemetry(base, telemetryKey, "/api/telemetry/geo", body)
        }
    }

    suspend fun fetchStats(
        baseUrl: String,
        token: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "",
        login: String = "",
        engineerId: Int? = null,
        includeTickets: Boolean = false,
        tzOffsetMinutes: Int = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60_000
    ): ManagerStatsResponse = withContext(Dispatchers.IO) {
        val url = buildStatsUrl(
            baseUrl = baseUrl,
            preset = preset,
            day = day,
            from = from,
            to = to,
            scope = scope,
            login = login,
            engineerId = engineerId,
            includeTickets = includeTickets,
            tzOffsetMinutes = tzOffsetMinutes
        )
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
            if (resp.code == 404 || resp.code == 405) {
                throw PortalEndpointNotFoundException(resp.code, "Статистика периода не поддерживается сервером")
            }
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            parseStatsResponse(raw)
        }
    }

    internal fun buildStatsUrl(
        baseUrl: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "",
        login: String = "",
        engineerId: Int? = null,
        includeTickets: Boolean = false,
        tzOffsetMinutes: Int = 180
    ): String {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val urlBuilder = "$base/api/manager/stats".toHttpUrlOrNull()?.newBuilder()
            ?: throw IllegalStateException("Некорректный адрес сервера VPS")
        if (day.isNotBlank()) {
            urlBuilder.addQueryParameter("day", day.trim())
        } else if (from.isNotBlank() && to.isNotBlank()) {
            urlBuilder.addQueryParameter("from", from.trim())
            urlBuilder.addQueryParameter("to", to.trim())
        } else if (preset.isNotBlank()) {
            urlBuilder.addQueryParameter("preset", preset.trim().lowercase())
        }
        if (scope.isNotBlank()) urlBuilder.addQueryParameter("scope", scope.trim().lowercase())
        if (login.isNotBlank()) urlBuilder.addQueryParameter("login", login.trim())
        if (engineerId != null && engineerId > 0) urlBuilder.addQueryParameter("engineerId", engineerId.toString())
        if (includeTickets) urlBuilder.addQueryParameter("includeTickets", "1")
        urlBuilder.addQueryParameter("tzOffsetMinutes", tzOffsetMinutes.toString())
        return urlBuilder.build().toString()
    }

    internal fun parseStatsResponse(raw: String): ManagerStatsResponse {
        val root = json.parseToJsonElement(raw).jsonObject
        val periodObj = root["period"] as? JsonObject
        val countsObj = root["counts"] as? JsonObject
        val summaryObj = root["summary"] as? JsonObject
        val selectedLogins = (root["selectedLogins"] as? JsonArray).orEmpty()
            .mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim()?.lowercase() }
            .filter { it.isNotEmpty() && !ManagerPortalHelper.isExcludedEngineerIdentity(it, "") }
            .toSet()

        val rawEngineers = (root["engineers"] as? JsonArray).orEmpty().mapNotNull { el ->
            val o = el as? JsonObject ?: return@mapNotNull null
            val inProg = o.intValOrNull("inProgressCount") ?: o.intVal("inWorkCount")
            val comp = o.intVal("completedCount")
            val over = o.intVal("overdueCount")
            val total = o.intValOrNull("totalCount") ?: (inProg + comp)
            ManagerStatsEngineerRow(
                login = o.str("login"),
                fio = o.str("fio"),
                department = o.str("department"),
                position = o.str("position"),
                online = o.boolVal("online") || o.boolVal("isOnline"),
                isSelected = o.boolVal("isSelected"),
                isHidden = o.boolVal("isHidden"),
                totalCount = total,
                inProgressCount = inProg,
                completedCount = comp,
                overdueCount = over
            )
        }
        val engineers = rawEngineers.filterNot {
            ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
        }
        val hadExcludedEngineers = rawEngineers.size != engineers.size

        val tickets = (root["tickets"] as? JsonArray).orEmpty().mapNotNull { el ->
            val t = el as? JsonObject ?: return@mapNotNull null
            ManagerStatsTicketRow(
                id = t.intVal("id"),
                login = t.str("login"),
                name = t.str("name"),
                statusName = t.str("statusName"),
                serviceName = t.str("serviceName"),
                bucket = t.str("bucket"),
                deadlineText = t.str("deadlineText"),
                createdText = t.str("createdText"),
                closedText = t.str("closedText"),
                isOverdue = t.boolVal("isOverdue"),
                isCompleted = t.boolVal("isCompleted"),
                isClosed = t.boolVal("isClosed"),
                address = t.str("address")
            )
        }.filterNot { ManagerPortalHelper.isExcludedEngineerIdentity(it.login, "") }

        val period = ManagerStatsPeriod(
            preset = periodObj?.str("preset").orEmpty(),
            day = periodObj?.str("day").orEmpty(),
            from = periodObj?.str("from").orEmpty(),
            to = periodObj?.str("to").orEmpty(),
            label = periodObj?.str("label").orEmpty()
        )
        val mineFilteredCount = engineers.count { it.isSelected }
        val hiddenFilteredCount = (engineers.size - mineFilteredCount).coerceAtLeast(0)
        val counts = if (hadExcludedEngineers) {
            ManagerStatsCounts(
                mine = mineFilteredCount,
                hidden = hiddenFilteredCount,
                all = engineers.size
            )
        } else {
            ManagerStatsCounts(
                mine = countsObj?.intVal("mine") ?: mineFilteredCount,
                hidden = countsObj?.intVal("hidden") ?: hiddenFilteredCount,
                all = countsObj?.intVal("all") ?: engineers.size
            )
        }
        val summary = if (hadExcludedEngineers) {
            ManagerStatsSummary(
                engineerCount = engineers.size,
                totalCount = engineers.sumOf { it.totalCount },
                inProgressCount = engineers.sumOf { it.inProgressCount },
                completedCount = engineers.sumOf { it.completedCount },
                overdueCount = engineers.sumOf { it.overdueCount }
            )
        } else {
            ManagerStatsSummary(
                engineerCount = summaryObj?.intValOrNull("engineerCount") ?: engineers.size,
                totalCount = summaryObj?.intValOrNull("totalCount") ?: engineers.sumOf { it.totalCount },
                inProgressCount = summaryObj?.intValOrNull("inProgressCount") ?: engineers.sumOf { it.inProgressCount },
                completedCount = summaryObj?.intValOrNull("completedCount") ?: engineers.sumOf { it.completedCount },
                overdueCount = summaryObj?.intValOrNull("overdueCount") ?: engineers.sumOf { it.overdueCount }
            )
        }

        return ManagerStatsResponse(
            generatedAt = root.str("generatedAt"),
            period = period,
            scope = root.str("scope").ifBlank { "all" },
            filterConfigured = root.boolVal("filterConfigured"),
            selectedLogins = selectedLogins,
            counts = counts,
            summary = summary,
            engineers = engineers,
            tickets = tickets
        )
    }

    internal fun buildExportStatsXlsxUrl(
        baseUrl: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "all",
        logins: Collection<String> = emptyList(),
        tzOffsetMinutes: Int = 180
    ): String = buildExportEndpointUrl(
        baseUrl = baseUrl,
        path = "/api/manager/export/stats.xlsx",
        preset = preset,
        day = day,
        from = from,
        to = to,
        scope = scope,
        logins = logins,
        groupBy = "",
        tzOffsetMinutes = tzOffsetMinutes
    )

    internal fun buildExportPivotXlsxUrl(
        baseUrl: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "all",
        logins: Collection<String> = emptyList(),
        groupBy: String = "department",
        tzOffsetMinutes: Int = 180
    ): String = buildExportEndpointUrl(
        baseUrl = baseUrl,
        path = "/api/manager/export/pivot.xlsx",
        preset = preset,
        day = day,
        from = from,
        to = to,
        scope = scope,
        logins = logins,
        groupBy = groupBy.ifBlank { "department" },
        tzOffsetMinutes = tzOffsetMinutes
    )

    internal fun buildExportRoutesDataUrl(
        baseUrl: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "all",
        logins: Collection<String> = emptyList(),
        tzOffsetMinutes: Int = 180
    ): String = buildExportEndpointUrl(
        baseUrl = baseUrl,
        path = "/api/manager/export/routes-data",
        preset = preset,
        day = day,
        from = from,
        to = to,
        scope = scope,
        logins = logins,
        groupBy = "",
        tzOffsetMinutes = tzOffsetMinutes
    )

    internal fun buildExportMapReportHtmlUrl(
        baseUrl: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "all",
        logins: Collection<String> = emptyList(),
        tzOffsetMinutes: Int = 180
    ): String = buildExportEndpointUrl(
        baseUrl = baseUrl,
        path = "/api/manager/export/map-report.html",
        preset = preset,
        day = day,
        from = from,
        to = to,
        scope = scope,
        logins = logins,
        groupBy = "",
        tzOffsetMinutes = tzOffsetMinutes
    )

    private fun buildExportEndpointUrl(
        baseUrl: String,
        path: String,
        preset: String,
        day: String,
        from: String,
        to: String,
        scope: String,
        logins: Collection<String>,
        groupBy: String,
        tzOffsetMinutes: Int
    ): String {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        val urlBuilder = "$base$path".toHttpUrlOrNull()?.newBuilder()
            ?: throw IllegalStateException("Некорректный адрес сервера VPS")
        if (day.isNotBlank()) {
            urlBuilder.addQueryParameter("day", day.trim())
        } else if (from.isNotBlank() && to.isNotBlank()) {
            urlBuilder.addQueryParameter("from", from.trim())
            urlBuilder.addQueryParameter("to", to.trim())
        } else if (preset.isNotBlank()) {
            urlBuilder.addQueryParameter("preset", preset.trim().lowercase())
        }
        val cleanLogins = logins
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() && !ManagerPortalHelper.isExcludedEngineerIdentity(it, "") }
            .distinct()
        // Explicit logins must always query scope=all so server never intersects active scope AND logins
        val effectiveScope = if (cleanLogins.isNotEmpty()) "all" else scope.trim().lowercase()
        if (effectiveScope.isNotBlank()) {
            urlBuilder.addQueryParameter("scope", effectiveScope)
        }
        if (cleanLogins.isNotEmpty()) {
            urlBuilder.addQueryParameter("logins", cleanLogins.joinToString(","))
        }
        if (groupBy.isNotBlank()) {
            urlBuilder.addQueryParameter("groupBy", groupBy.trim().lowercase())
        }
        urlBuilder.addQueryParameter("tzOffsetMinutes", tzOffsetMinutes.toString())
        return urlBuilder.build().toString()
    }

    suspend fun downloadBinaryExport(
        url: String,
        token: String,
        fileName: String,
        cacheDir: File
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            require(url.isNotBlank()) { "Пустой адрес выгрузки" }
            require(token.isNotBlank()) { "Отсутствует токен авторизации менеджера" }
            val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "report.bin" }
            val exportDir = File(cacheDir, "exports").apply { mkdirs() }
            val outFile = File(exportDir, safeName)
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $token")
                .get()
                .build()
            httpClient.newCall(req).execute().use { resp ->
                if (resp.code == 401) {
                    throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
                }
                if (!resp.isSuccessful) {
                    val errRaw = runCatching { resp.body?.string().orEmpty() }.getOrDefault("")
                    throw IllegalStateException(
                        if (errRaw.isNotBlank()) extractError(errRaw, resp.code) else "Ошибка выгрузки (HTTP ${resp.code})"
                    )
                }
                val body = resp.body ?: throw IllegalStateException("Пустой ответ сервера")
                BufferedInputStream(body.byteStream()).use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                        }
                        output.flush()
                    }
                }
            }
            if (!outFile.exists() || outFile.length() <= 100L) {
                runCatching { outFile.delete() }
                throw IllegalStateException("Сервер вернул пустой файл отчёта")
            }
            outFile
        }
    }

    suspend fun fetchExportRoutesData(
        baseUrl: String,
        token: String,
        preset: String = "",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "all",
        logins: Collection<String> = emptyList(),
        tzOffsetMinutes: Int = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60_000
    ): ManagerRoutesExportResponse = withContext(Dispatchers.IO) {
        val url = buildExportRoutesDataUrl(
            baseUrl = baseUrl,
            preset = preset,
            day = day,
            from = from,
            to = to,
            scope = scope,
            logins = logins,
            tzOffsetMinutes = tzOffsetMinutes
        )
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (resp.code == 401) throw PortalAuthRejectedException(401, "Сессия менеджера истекла")
            if (!resp.isSuccessful) throw IllegalStateException(extractError(raw, resp.code))
            parseExportRoutesDataResponse(raw)
        }
    }

    private fun formatIsoDateToRu(iso: String): String {
        val clean = iso.trim()
        val match = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(clean) ?: return clean
        val (y, m, d) = match.destructured
        return "$d.$m.$y"
    }

    private fun resolveRoutesPeriodLabel(root: JsonObject, periodObj: JsonObject?): String {
        val explicit = root.str("periodLabel").ifBlank { periodObj?.str("label").orEmpty() }
        if (explicit.isNotBlank()) return explicit
        val fromRaw = periodObj?.str("from").orEmpty().trim()
        val toRaw = periodObj?.str("to").orEmpty().trim()
        val fromRu = formatIsoDateToRu(fromRaw)
        val toRu = formatIsoDateToRu(toRaw)
        return when {
            fromRu.isNotBlank() && toRu.isNotBlank() ->
                if (fromRaw == toRaw || fromRu == toRu) fromRu else "$fromRu - $toRu"
            fromRu.isNotBlank() -> fromRu
            toRu.isNotBlank() -> toRu
            else -> ""
        }
    }

    internal fun parseExportRoutesDataResponse(raw: String): ManagerRoutesExportResponse {
        val root = json.parseToJsonElement(raw).jsonObject
        val periodObj = root["period"] as? JsonObject
        val periodLabel = resolveRoutesPeriodLabel(root, periodObj)
        val rawEngineers = (root["engineers"] as? JsonArray).orEmpty()
        var excludedAny = false
        val engineers = rawEngineers.mapNotNull { el ->
            val o = el as? JsonObject ?: return@mapNotNull null
            val login = o.str("login")
            val fio = o.str("fio")
            if (ManagerPortalHelper.isExcludedEngineerIdentity(login, fio)) {
                excludedAny = true
                return@mapNotNull null
            }
            val pts = (o["points"] as? JsonArray).orEmpty().mapNotNull { pEl ->
                val p = pEl as? JsonObject ?: return@mapNotNull null
                val lat = p.doubleValOrNull("lat") ?: return@mapNotNull null
                val lon = p.doubleValOrNull("lon") ?: return@mapNotNull null
                if (!lat.isFinite() || !lon.isFinite()) return@mapNotNull null
                ManagerRoutesExportPoint(
                    lat = lat,
                    lon = lon,
                    address = p.str("address"),
                    eventType = p.str("eventType"),
                    ticketId = p.intValOrNull("ticketId"),
                    createdText = p.str("createdText"),
                    createdAtMs = parseTimestampMs(p)
                )
            }
            val inProg = o.intValOrNull("inProgressCount") ?: o.intVal("inWorkCount")
            val comp = o.intVal("completedCount")
            val over = o.intVal("overdueCount")
            val total = o.intValOrNull("totalCount") ?: (inProg + comp)
            val dist = o.doubleValOrNull("distanceKm") ?: computeHaversineKm(pts)
            ManagerRoutesExportEngineer(
                login = login,
                fio = fio,
                department = o.str("department"),
                totalCount = total,
                inProgressCount = inProg,
                completedCount = comp,
                overdueCount = over,
                pointCount = o.intValOrNull("pointCount") ?: pts.size,
                distanceKm = dist,
                colorHex = o.str("colorHex").ifBlank { o.str("color") },
                points = pts
            )
        }
        val summaryObj = root["summary"] as? JsonObject
        val sumTickets = engineers.sumOf { it.totalCount }
        val sumInProgress = engineers.sumOf { it.inProgressCount }
        val sumCompleted = engineers.sumOf { it.completedCount }
        val sumOverdue = engineers.sumOf { it.overdueCount }
        val sumPoints = engineers.sumOf { it.pointCount }
        val sumDistanceKm = engineers.sumOf { it.distanceKm }
        val useSummaryFallback = !excludedAny && summaryObj != null
        return ManagerRoutesExportResponse(
            periodLabel = periodLabel,
            generatedAt = root.str("generatedAt"),
            engineers = engineers,
            totalTickets = if (useSummaryFallback && sumTickets == 0) (summaryObj.intValOrNull("totalCount") ?: 0) else sumTickets,
            totalInProgress = if (useSummaryFallback && sumInProgress == 0) (summaryObj.intValOrNull("inProgressCount") ?: 0) else sumInProgress,
            totalCompleted = if (useSummaryFallback && sumCompleted == 0) (summaryObj.intValOrNull("completedCount") ?: 0) else sumCompleted,
            totalOverdue = if (useSummaryFallback && sumOverdue == 0) (summaryObj.intValOrNull("overdueCount") ?: 0) else sumOverdue,
            totalPoints = if (useSummaryFallback && sumPoints == 0) (summaryObj.intValOrNull("totalPoints") ?: 0) else sumPoints,
            totalDistanceKm = if (useSummaryFallback && sumDistanceKm == 0.0) (summaryObj.doubleValOrNull("totalDistanceKm") ?: 0.0) else sumDistanceKm
        )
    }

    private fun computeHaversineKm(points: List<ManagerRoutesExportPoint>): Double {
        if (points.size < 2) return 0.0
        var sum = 0.0
        for (i in 1 until points.size) {
            val a = points[i - 1]
            val b = points[i]
            val dLat = Math.toRadians(b.lat - a.lat)
            val dLon = Math.toRadians(b.lon - a.lon)
            val sinLat = sin(dLat / 2.0).pow(2.0)
            val sinLon = sin(dLon / 2.0).pow(2.0)
            val h = sinLat + cos(Math.toRadians(a.lat)) * cos(Math.toRadians(b.lat)) * sinLon
            val c = 2.0 * atan2(sqrt(h), sqrt((1.0 - h).coerceAtLeast(0.0)))
            sum += 6371.0 * c
        }
        return sum
    }

    suspend fun sendTicketsSnapshot(
        baseUrl: String,
        telemetryKey: String,
        login: String,
        fio: String,
        buckets: Map<String, List<TicketItem>>
    ) = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        if (base.isEmpty() || login.isBlank()) return@withContext
        runCatching {
            val body = buildTicketsTelemetryPayload(
                login = login,
                fio = fio,
                buckets = buckets,
                nowMs = System.currentTimeMillis()
            )
            postTelemetry(base, telemetryKey, "/api/telemetry/tickets", body)
        }
    }

    internal fun buildTicketsTelemetryPayload(
        login: String,
        fio: String,
        buckets: Map<String, List<TicketItem>>,
        nowMs: Long = System.currentTimeMillis()
    ): String {
        return buildJsonObject {
            put("login", login.trim().take(120))
            put("fio", fio.trim().take(160))
            put("platform", "android")
            put("appVersion", BuildConfig.VERSION_NAME)
            put("timestampMs", nowMs)
            put("tickets", buildJsonArray {
                buckets.forEach { (key, list) ->
                    list.take(200).forEach { t ->
                        add(buildJsonObject {
                            put("id", t.id)
                            put("name", t.name.take(180))
                            put("statusName", t.statusName.take(80))
                            put("serviceName", t.serviceName.take(100))
                            put("bucket", key)
                            put("deadlineText", t.deadlineText.take(40))
                            put("isOverdue", t.isOverdue)
                            put("address", DateAndTextFormatter.extractTicketAddress(t.name, t.descriptionPreview).take(200))
                            t.createdRaw.ifBlank { t.createdText }.takeIf { it.isNotBlank() }?.let {
                                put("createdAt", it.take(40))
                            }
                            t.changedRaw.ifBlank { t.changedText }.takeIf { it.isNotBlank() }?.let {
                                put("changedAt", it.take(40))
                            }
                            t.closedRaw.takeIf { it.isNotBlank() }?.let {
                                put("closedAt", it.take(40))
                            }
                            t.deadlineRaw.orEmpty().ifBlank { t.deadlineText }.takeIf { it.isNotBlank() && it != "Без срока" }?.let {
                                put("deadlineAt", it.take(40))
                            }
                            t.statusId?.let { put("statusId", it) }
                            put("isCompleted", key == "COMPLETED" || t.hasHadRepairedStatus)
                            put("isClosed", key == "CLOSED" || t.isClosed)
                        })
                    }
                }
            })
        }.toString()
    }

    suspend fun fetchOcrTemplates(
        baseUrl: String,
        telemetryKey: String,
        printerModel: String,
        docType: String = ""
    ): List<OcrLayoutTemplate> = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        if (base.isEmpty()) return@withContext emptyList()
        runCatching {
            val urlBuilder = "$base/api/ocr/templates".toHttpUrlOrNull()?.newBuilder()
                ?: return@withContext emptyList()
            if (printerModel.isNotBlank()) urlBuilder.addQueryParameter("model", printerModel.trim().take(160))
            if (docType.isNotBlank()) urlBuilder.addQueryParameter("docType", docType.trim().uppercase())
            urlBuilder.addQueryParameter("limit", "60")
            val reqBuilder = Request.Builder().url(urlBuilder.build()).get()
            if (telemetryKey.isNotBlank()) {
                reqBuilder.header("X-Telemetry-Key", telemetryKey.trim())
            }
            httpClient.newCall(reqBuilder.build()).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                val raw = resp.body?.string().orEmpty()
                val root = json.parseToJsonElement(raw).jsonObject
                val arr = root["templates"] as? JsonArray ?: return@use emptyList()
                arr.mapNotNull { el ->
                    val o = el as? JsonObject ?: return@mapNotNull null
                    val box = o["bbox"] as? JsonObject
                    OcrLayoutTemplate(
                        id = o.longVal("id"),
                        modelKey = o.str("modelKey"),
                        brandKey = o.str("brandKey"),
                        docType = o.str("docType"),
                        fieldType = o.str("fieldType"),
                        anchorLabel = o.str("anchorLabel"),
                        labelRel = o.str("labelRel").ifBlank { "INLINE" },
                        bboxX = (box?.doubleValOrNull("x") ?: 0.0).toFloat(),
                        bboxY = (box?.doubleValOrNull("y") ?: 0.0).toFloat(),
                        bboxW = (box?.doubleValOrNull("w") ?: 0.0).toFloat(),
                        bboxH = (box?.doubleValOrNull("h") ?: 0.0).toFloat(),
                        confirmCount = o.intVal("confirmCount").coerceAtLeast(1),
                        matchKind = o.str("matchKind").ifBlank { "global" }
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    suspend fun sendOcrLearningBatch(
        baseUrl: String,
        telemetryKey: String,
        login: String,
        ticketId: Int,
        printerModel: String,
        items: List<OcrLearningItem>
    ) = withContext(Dispatchers.IO) {
        val base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        if (base.isEmpty() || items.isEmpty()) return@withContext
        runCatching {
            val body = buildJsonObject {
                put("login", login.trim().take(120))
                put("ticketId", ticketId)
                put("printerModel", printerModel.trim().take(160))
                put("platform", "android")
                put("appVersion", BuildConfig.VERSION_NAME)
                put("items", buildJsonArray {
                    items.take(24).forEach { it ->
                        add(buildJsonObject {
                            put("docType", it.docType)
                            put("fieldType", it.fieldType)
                            put("value", it.value.take(64))
                            put("source", it.source.take(32))
                            put("anchorLabel", it.anchorLabel.take(120))
                            put("labelRel", it.labelRel.take(24))
                            it.bbox?.let { b ->
                                put("bbox", buildJsonObject {
                                    put("x", b.left.toDouble())
                                    put("y", b.top.toDouble())
                                    put("w", (b.right - b.left).coerceAtLeast(0f).toDouble())
                                    put("h", (b.bottom - b.top).coerceAtLeast(0f).toDouble())
                                })
                            }
                        })
                    }
                })
            }.toString()
            postTelemetry(base, telemetryKey, "/api/ocr/learn", body)
        }
    }

    private fun postTelemetry(base: String, telemetryKey: String, path: String, jsonBody: String) {
        val builder = Request.Builder()
            .url("$base$path")
            .post(jsonBody.toRequestBody(jsonMediaType))
        if (telemetryKey.isNotBlank()) {
            builder.header("X-Telemetry-Key", telemetryKey.trim())
        }
        httpClient.newCall(builder.build()).execute().use { /* fire-and-forget */ }
    }

    private fun extractError(raw: String, code: Int): String {
        val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
        return obj?.str("error")?.ifBlank { "HTTP $code" } ?: "HTTP $code"
    }

    private fun formatRuDateTime(epochMs: Long): String {
        return SimpleDateFormat("dd.MM.yyyy HH:mm", Locale.US).format(Date(epochMs))
    }

    private fun JsonObject.str(key: String): String {
        val el = this[key] ?: return ""
        return (el as? JsonPrimitive)?.takeIf { !it.isString || it.content != "null" }?.content.orEmpty()
    }

    private fun JsonObject.intVal(key: String): Int = (this[key] as? JsonPrimitive)?.intOrNull ?: 0
    private fun JsonObject.intValOrNull(key: String): Int? = (this[key] as? JsonPrimitive)?.intOrNull
    private fun JsonObject.longVal(key: String): Long = (this[key] as? JsonPrimitive)?.longOrNull ?: 0L
    private fun JsonObject.doubleValOrNull(key: String): Double? = (this[key] as? JsonPrimitive)?.doubleOrNull
    private fun JsonObject.boolVal(key: String): Boolean = (this[key] as? JsonPrimitive)?.booleanOrNull ?: false

    companion object {
        private val SECRET_KEY_REGEX = Regex("(pass|auth|token|cookie|secret)", RegexOption.IGNORE_CASE)

        internal fun parseTimestampMs(obj: JsonObject): Long {
            val primary = (obj["createdAtMs"] as? JsonPrimitive)?.longOrNull ?: 0L
            if (primary > 0L) return primary
            return (obj["createdMs"] as? JsonPrimitive)?.longOrNull ?: 0L
        }
    }
}
