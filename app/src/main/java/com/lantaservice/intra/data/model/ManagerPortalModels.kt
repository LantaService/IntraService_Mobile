package com.lantaservice.intra.data.model

import androidx.compose.runtime.Immutable
import com.lantaservice.intra.util.UrlNormalizer
import kotlinx.serialization.Serializable

object ManagerPortalHelper {
    const val ROLE_ENGINEER = "engineer"
    const val ROLE_MANAGER = "manager"
    const val ROLE_ADMIN = "admin"
    const val MODE_ENGINEER = "engineer"
    const val MODE_MANAGER = "manager"

    fun normalizePortalBaseUrl(raw: String?): String = UrlNormalizer.normalizeBaseUrl(raw)

    fun isExcludedEngineerIdentity(login: String?, fio: String?, email: String? = null): Boolean {
        val normLogin = login.orEmpty().trim().lowercase().replace('ё', 'е')
        val normEmail = email.orEmpty().trim().lowercase().replace('ё', 'е')
        if (normLogin.contains("stasyuk") || normEmail.contains("stasyuk") ||
            normLogin.contains("стасюк") || normEmail.contains("стасюк")
        ) {
            return true
        }
        val normFio = fio.orEmpty().trim().lowercase().replace('ё', 'е')
        if (normFio.isEmpty()) return false
        val tokens = normFio.split(Regex("[^\\p{L}]+")).filter { it.isNotEmpty() }
        val hasStasyuk = tokens.any { tok ->
            tok == "стасюк" || tok.startsWith("стасюк") ||
                tok == "stasyuk" || tok.startsWith("stasyuk")
        }
        if (!hasStasyuk) return false
        return tokens.any { tok ->
            tok == "павел" || tok.startsWith("павл") || tok == "п" ||
                tok == "pavel" || tok.startsWith("pavl") || tok == "p"
        }
    }

    fun shortSurnameLabel(fio: String?, login: String?): String {
        val clean = fio.orEmpty().trim()
        if (clean.isEmpty()) return login.orEmpty().ifBlank { "Инженер" }.take(14)
        val parts = clean.split(Regex("\\s+")).filter { it.isNotBlank() }
        return if (parts.size >= 2) {
            "${parts[0]} ${parts[1].first().uppercaseChar()}."
        } else {
            parts[0].take(16)
        }
    }
}

@Immutable
@Serializable
data class ManagerEngineerTicket(
    val id: Int = 0,
    val name: String = "",
    val statusName: String = "",
    val bucket: String = "",
    val deadlineText: String = "",
    val isOverdue: Boolean = false,
    val address: String = ""
)

@Immutable
@Serializable
data class MapEngineerMarkerDto(
    val login: String = "",
    val fio: String = "",
    val online: Boolean = false,
    val lastLat: Double = 0.0,
    val lastLon: Double = 0.0,
    val inWorkCount: Int = 0,
    val overdueCount: Int = 0
)

@Immutable
@Serializable
data class ManagerLiveEngineer(
    val login: String = "",
    val fio: String = "",
    val platform: String = "",
    val appVersion: String = "",
    val department: String = "",
    val position: String = "",
    val online: Boolean = false,
    val lastSeenMs: Long = 0L,
    val lastGeoText: String = "",
    val lastLat: Double? = null,
    val lastLon: Double? = null,
    val lastAccuracy: Double? = null,
    val lastAddress: String = "",
    val inWorkCount: Int = 0,
    val overdueCount: Int = 0,
    val completedCount: Int = 0,
    val isSelected: Boolean = false,
    val isHidden: Boolean = false,
    val tickets: List<ManagerEngineerTicket> = emptyList()
)

@Immutable
data class ManagerTeamPrefs(
    val filterConfigured: Boolean = false,
    val selectedLogins: Set<String> = emptySet()
)

@Immutable
data class ManagerLiveResponse(
    val engineers: List<ManagerLiveEngineer> = emptyList(),
    val prefs: ManagerTeamPrefs = ManagerTeamPrefs(),
    val canSyncDirectory: Boolean = false
)

@Immutable
@Serializable
data class ManagerGeoPoint(
    val id: Long = 0L,
    val login: String = "",
    val fio: String = "",
    val lat: Double = 0.0,
    val lon: Double = 0.0,
    val accuracy: Double? = null,
    val address: String = "",
    val eventType: String = "",
    val ticketId: Int? = null,
    val createdText: String = "",
    val createdAtMs: Long = 0L
)

@Immutable
@Serializable
data class AdminDiagnosticLog(
    val id: Long = 0L,
    val createdAtMs: Long = 0L,
    val createdText: String = "",
    val login: String = "",
    val fio: String = "",
    val level: String = "info",
    val eventType: String = "",
    val platform: String = "",
    val appVersion: String = "",
    val message: String = "",
    val detailsJson: String = "{}"
)

data class PortalAppAuthResult(
    val ok: Boolean,
    val role: String,
    val authMode: String,
    val token: String?,
    val username: String,
    val displayName: String,
    val canSwitchToEngineer: Boolean,
    val hasIntraSession: Boolean,
    val intraUserId: Int
)

class PortalAuthRejectedException(
    val httpCode: Int,
    message: String
) : IllegalStateException(message)

class PortalEndpointNotFoundException(
    val httpCode: Int,
    message: String
) : IllegalStateException(message)

@Immutable
data class ManagerStatsPeriod(
    val preset: String = "",
    val day: String = "",
    val from: String = "",
    val to: String = "",
    val label: String = ""
)

@Immutable
data class ManagerStatsCounts(
    val mine: Int = 0,
    val hidden: Int = 0,
    val all: Int = 0
)

@Immutable
data class ManagerStatsSummary(
    val engineerCount: Int = 0,
    val totalCount: Int = 0,
    val inProgressCount: Int = 0,
    val completedCount: Int = 0,
    val overdueCount: Int = 0
)

@Immutable
@Serializable
data class ManagerStatsEngineerRow(
    val login: String = "",
    val fio: String = "",
    val department: String = "",
    val position: String = "",
    val online: Boolean = false,
    val isSelected: Boolean = false,
    val isHidden: Boolean = false,
    val totalCount: Int = 0,
    val inProgressCount: Int = 0,
    val completedCount: Int = 0,
    val overdueCount: Int = 0
)

@Immutable
@Serializable
data class ManagerStatsTicketRow(
    val id: Int = 0,
    val login: String = "",
    val name: String = "",
    val statusName: String = "",
    val serviceName: String = "",
    val bucket: String = "",
    val deadlineText: String = "",
    val createdText: String = "",
    val closedText: String = "",
    val isOverdue: Boolean = false,
    val isCompleted: Boolean = false,
    val isClosed: Boolean = false,
    val address: String = ""
)

@Immutable
data class ManagerStatsResponse(
    val generatedAt: String = "",
    val period: ManagerStatsPeriod = ManagerStatsPeriod(),
    val scope: String = "all",
    val filterConfigured: Boolean = false,
    val selectedLogins: Set<String> = emptySet(),
    val counts: ManagerStatsCounts = ManagerStatsCounts(),
    val summary: ManagerStatsSummary = ManagerStatsSummary(),
    val engineers: List<ManagerStatsEngineerRow> = emptyList(),
    val tickets: List<ManagerStatsTicketRow> = emptyList(),
    val isFallbackFromLive: Boolean = false
)

@Immutable
@Serializable
data class ManagerRoutesExportPoint(
    val lat: Double = 0.0,
    val lon: Double = 0.0,
    val address: String = "",
    val eventType: String = "",
    val ticketId: Int? = null,
    val createdText: String = "",
    val createdAtMs: Long = 0L
)

@Immutable
@Serializable
data class ManagerRoutesExportEngineer(
    val login: String = "",
    val fio: String = "",
    val department: String = "",
    val totalCount: Int = 0,
    val inProgressCount: Int = 0,
    val completedCount: Int = 0,
    val overdueCount: Int = 0,
    val pointCount: Int = 0,
    val distanceKm: Double = 0.0,
    val colorHex: String = "",
    val points: List<ManagerRoutesExportPoint> = emptyList()
)

@Immutable
data class ManagerRoutesExportResponse(
    val periodLabel: String = "",
    val generatedAt: String = "",
    val engineers: List<ManagerRoutesExportEngineer> = emptyList(),
    val totalTickets: Int = 0,
    val totalInProgress: Int = 0,
    val totalCompleted: Int = 0,
    val totalOverdue: Int = 0,
    val totalPoints: Int = 0,
    val totalDistanceKm: Double = 0.0
)
