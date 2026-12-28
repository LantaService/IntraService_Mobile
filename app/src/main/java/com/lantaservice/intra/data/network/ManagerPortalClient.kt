package com.lantaservice.intra.data.network

import android.os.Build
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerEngineerTicket
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerLiveResponse
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.PortalAppAuthResult
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.TicketItem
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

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
                    .filter { it.isNotEmpty() }
                    .toSet()
            )
            val metaObj = root["directoryMeta"] as? JsonObject
            val canSync = metaObj?.boolVal("canSyncDirectory") ?: false
            ManagerLiveResponse(engineers = engineers, prefs = prefs, canSyncDirectory = canSync)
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
            }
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
            val nowMs = System.currentTimeMillis()
            val body = buildJsonObject {
                put("login", login.trim().take(120))
                put("fio", fio.trim().take(160))
                put("platform", "android")
                put("appVersion", BuildConfig.VERSION_NAME)
                put("timestampMs", nowMs)
                put("tickets", buildJsonArray {
                    buckets.forEach { (key, list) ->
                        list.take(50).forEach { t ->
                            add(buildJsonObject {
                                put("id", t.id)
                                put("name", t.name.take(180))
                                put("statusName", t.statusName.take(80))
                                put("serviceName", t.serviceName.take(100))
                                put("bucket", key)
                                put("deadlineText", t.deadlineText.take(40))
                                put("isOverdue", t.isOverdue)
                                put("address", DateAndTextFormatter.extractTicketAddress(t.name, t.descriptionPreview).take(200))
                            })
                        }
                    }
                })
            }.toString()
            postTelemetry(base, telemetryKey, "/api/telemetry/tickets", body)
        }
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
