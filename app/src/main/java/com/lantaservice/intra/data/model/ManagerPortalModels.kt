package com.lantaservice.intra.data.model

import androidx.compose.runtime.Immutable
import kotlinx.serialization.Serializable

object ManagerPortalHelper {
    const val ROLE_ENGINEER = "engineer"
    const val ROLE_MANAGER = "manager"
    const val ROLE_ADMIN = "admin"
    const val MODE_ENGINEER = "engineer"
    const val MODE_MANAGER = "manager"

    fun normalizePortalBaseUrl(raw: String?): String {
        val clean = raw.orEmpty().trim().trimEnd('/')
        if (clean.isEmpty()) return ""
        return if (clean.startsWith("http://", ignoreCase = true) ||
            clean.startsWith("https://", ignoreCase = true)
        ) {
            clean
        } else {
            "https://$clean"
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
