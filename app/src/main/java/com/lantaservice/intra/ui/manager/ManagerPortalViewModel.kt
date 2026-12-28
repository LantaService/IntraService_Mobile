package com.lantaservice.intra.ui.manager

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.repository.IntraRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

internal enum class ManagerPortalTab {
    LIVE,
    GEO_HISTORY,
    ADMIN_LOGS
}

internal enum class LiveFilterChip(val label: String) {
    ALL("Все"),
    ONLINE("Онлайн"),
    OVERDUE("Просрочка"),
    OFFLINE("Офлайн")
}

internal enum class ManagerTeamScope(val label: String) {
    MINE("Мои"),
    HIDDEN("Скрытые"),
    ALL("Все")
}

internal enum class MobileMapPaneMode {
    SPLIT,
    MAP_FULL,
    LIST_FULL
}

internal data class ManagerPortalUiState(
    val selectedTab: ManagerPortalTab = ManagerPortalTab.LIVE,
    val mapStyle: String = "yandex",
    val paneMode: MobileMapPaneMode = MobileMapPaneMode.SPLIT,
    val fitMapTrigger: Int = 0,
    val engineers: List<ManagerLiveEngineer> = emptyList(),
    val teamPrefs: ManagerTeamPrefs = ManagerTeamPrefs(),
    val canSyncDirectory: Boolean = false,
    val teamScope: ManagerTeamScope? = null,
    val isSelectMode: Boolean = false,
    val draftSelectedLogins: Set<String> = emptySet(),
    val isSavingPrefs: Boolean = false,
    val isSyncingDir: Boolean = false,
    val isLiveLoading: Boolean = false,
    val liveError: String? = null,
    val liveSearch: String = "",
    val liveChip: LiveFilterChip = LiveFilterChip.ALL,
    val selectedEngineerLogin: String? = null,
    val lastUpdatedText: String = "",
    val geoPoints: List<ManagerGeoPoint> = emptyList(),
    val geoFilterLogin: String = "",
    val geoSearchQuery: String = "",
    val geoFilterDate: String = "",
    val geoPlayIndex: Int = 0,
    val isGeoLoading: Boolean = false,
    val geoMapExpanded: Boolean = false,
    val adminLogs: List<AdminDiagnosticLog> = emptyList(),
    val logFilterLogin: String = "",
    val logFilterLevel: String = "",
    val logFilterSearch: String = "",
    val logFilterDate: String = "",
    val isLogsLoading: Boolean = false,
    val expandedLogId: Long? = null
)

internal class ManagerPortalViewModel(
    private val repository: IntraRepository,
    private val portalBaseUrl: String,
    private val portalToken: String,
    private val isAdmin: Boolean
) : ViewModel() {

    private val _uiState = MutableStateFlow(ManagerPortalUiState())
    val uiState: StateFlow<ManagerPortalUiState> = _uiState.asStateFlow()

    fun updateState(transform: (ManagerPortalUiState) -> ManagerPortalUiState) {
        _uiState.update(transform)
    }

    fun selectTab(tab: ManagerPortalTab) {
        _uiState.update { it.copy(selectedTab = tab) }
    }

    fun setMapStyle(style: String) {
        _uiState.update { it.copy(mapStyle = style) }
    }

    fun setPaneMode(mode: MobileMapPaneMode) {
        _uiState.update { it.copy(paneMode = mode) }
    }

    fun triggerFitMap() {
        _uiState.update { it.copy(fitMapTrigger = it.fitMapTrigger + 1) }
    }

    fun setTeamScope(scope: ManagerTeamScope) {
        _uiState.update { it.copy(teamScope = scope) }
    }

    fun setSelectMode(enabled: Boolean) {
        _uiState.update { it.copy(isSelectMode = enabled) }
    }

    fun setDraftSelectedLogins(logins: Set<String>) {
        _uiState.update { it.copy(draftSelectedLogins = logins) }
    }

    fun setLiveSearch(query: String) {
        _uiState.update { it.copy(liveSearch = query) }
    }

    fun setLiveChip(chip: LiveFilterChip) {
        _uiState.update { it.copy(liveChip = chip) }
    }

    fun setSelectedEngineerLogin(login: String?) {
        _uiState.update { it.copy(selectedEngineerLogin = login) }
    }

    fun setGeoFilterLogin(login: String) {
        _uiState.update { it.copy(geoFilterLogin = login) }
    }

    fun setGeoSearchQuery(query: String) {
        _uiState.update { it.copy(geoSearchQuery = query) }
    }

    fun setGeoFilterDate(date: String) {
        _uiState.update { it.copy(geoFilterDate = date) }
    }

    fun setGeoPlayIndex(idx: Int) {
        _uiState.update { it.copy(geoPlayIndex = idx) }
    }

    fun toggleGeoMapExpanded() {
        _uiState.update { it.copy(geoMapExpanded = !it.geoMapExpanded) }
    }

    fun setLogFilterLogin(login: String) {
        _uiState.update { it.copy(logFilterLogin = login) }
    }

    fun setLogFilterLevel(level: String) {
        _uiState.update { it.copy(logFilterLevel = level) }
    }

    fun setLogFilterSearch(search: String) {
        _uiState.update { it.copy(logFilterSearch = search) }
    }

    fun setLogFilterDate(date: String) {
        _uiState.update { it.copy(logFilterDate = date) }
    }

    fun setExpandedLogId(id: Long?) {
        _uiState.update { it.copy(expandedLogId = id) }
    }

    fun loadLive(silent: Boolean = false, onUnauthorized: (Throwable) -> Unit) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) {
            _uiState.update { it.copy(liveError = "Не настроен адрес сервера VPS") }
            return
        }
        viewModelScope.launch {
            if (!silent) {
                _uiState.update { it.copy(isLiveLoading = true, liveError = null) }
            }
            runCatching {
                repository.portalClient.fetchLive(portalBaseUrl, portalToken)
            }.onSuccess { live ->
                val stamp = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                _uiState.update { cur ->
                    cur.copy(
                        engineers = live.engineers,
                        teamPrefs = live.prefs,
                        canSyncDirectory = live.canSyncDirectory,
                        teamScope = cur.teamScope
                            ?: if (live.prefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL,
                        lastUpdatedText = stamp,
                        isLiveLoading = false,
                        liveError = null
                    )
                }
            }.onFailure { err ->
                _uiState.update { cur ->
                    cur.copy(
                        isLiveLoading = false,
                        liveError = if (!silent) (err.message ?: "Ошибка загрузки данных") else cur.liveError
                    )
                }
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    onUnauthorized(err)
                }
            }
        }
    }

    fun updateTeamPrefs(
        filterConfigured: Boolean? = null,
        selectedLogins: Set<String>? = null,
        addLogins: List<String>? = null,
        removeLogins: List<String>? = null,
        onResult: (Boolean, String?) -> Unit,
        onUnauthorized: (Throwable) -> Unit
    ) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank() || _uiState.value.isSavingPrefs) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSavingPrefs = true) }
            runCatching {
                repository.portalClient.savePreferences(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    filterConfigured = filterConfigured,
                    selectedLogins = selectedLogins,
                    addLogins = addLogins,
                    removeLogins = removeLogins
                )
            }.onSuccess { updated ->
                _uiState.update { it.copy(teamPrefs = updated, isSavingPrefs = false) }
                onResult(true, null)
            }.onFailure { err ->
                _uiState.update { it.copy(isSavingPrefs = false) }
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    onUnauthorized(err)
                }
                onResult(false, err.message ?: "Ошибка сохранения списка")
            }
        }
    }

    fun syncDirectoryNow(
        onResult: (Int?, String?) -> Unit,
        onUnauthorized: (Throwable) -> Unit
    ) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank() || _uiState.value.isSyncingDir) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSyncingDir = true) }
            runCatching {
                repository.portalClient.syncDirectory(portalBaseUrl, portalToken)
            }.onSuccess { total ->
                _uiState.update { it.copy(isSyncingDir = false) }
                onResult(total, null)
                loadLive(silent = true, onUnauthorized = onUnauthorized)
            }.onFailure { err ->
                _uiState.update { it.copy(isSyncingDir = false) }
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    onUnauthorized(err)
                }
                onResult(null, err.message ?: "Ошибка синхронизации")
            }
        }
    }

    fun loadGeoHistory(scopeOverride: ManagerTeamScope? = null, onUnauthorized: (Throwable) -> Unit) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) return
        val st = _uiState.value
        val effScope = scopeOverride ?: (st.teamScope ?: if (st.teamPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL)
        val isMineOnly = effScope != ManagerTeamScope.ALL
        if (isMineOnly && st.teamPrefs.selectedLogins.isEmpty()) {
            _uiState.update { it.copy(geoPoints = emptyList(), geoPlayIndex = 0, isGeoLoading = false) }
            return
        }
        val queryLogin = if (isMineOnly && st.geoFilterLogin.isNotBlank() &&
            !st.teamPrefs.selectedLogins.contains(st.geoFilterLogin.lowercase())
        ) {
            _uiState.update { it.copy(geoFilterLogin = "") }
            ""
        } else {
            st.geoFilterLogin
        }
        val queryDate = st.geoFilterDate
        val queryScope = if (isMineOnly) "mine" else "all"
        val allowedLogins = st.teamPrefs.selectedLogins
        viewModelScope.launch {
            _uiState.update { it.copy(isGeoLoading = true, liveError = null) }
            runCatching {
                repository.portalClient.fetchGeoHistory(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    login = queryLogin,
                    search = st.geoSearchQuery,
                    date = queryDate,
                    scope = queryScope,
                    limit = 500
                )
            }.onSuccess { list ->
                val scopedList = if (isMineOnly) {
                    if (allowedLogins.isEmpty()) emptyList()
                    else list.filter { allowedLogins.contains(it.login.lowercase()) }
                } else {
                    list
                }
                _uiState.update {
                    it.copy(
                        geoPoints = scopedList,
                        geoPlayIndex = if (scopedList.isNotEmpty()) scopedList.size - 1 else 0,
                        isGeoLoading = false
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isGeoLoading = false,
                        liveError = err.message ?: "Ошибка загрузки истории GPS"
                    )
                }
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    onUnauthorized(err)
                }
            }
        }
    }

    fun loadAdminLogs(onUnauthorized: (Throwable) -> Unit) {
        if (!isAdmin || portalBaseUrl.isBlank() || portalToken.isBlank()) return
        val st = _uiState.value
        viewModelScope.launch {
            _uiState.update { it.copy(isLogsLoading = true, liveError = null) }
            runCatching {
                repository.portalClient.fetchAdminLogs(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    login = st.logFilterLogin,
                    search = st.logFilterSearch,
                    level = st.logFilterLevel,
                    date = st.logFilterDate,
                    limit = 500
                )
            }.onSuccess { list ->
                _uiState.update { it.copy(adminLogs = list, isLogsLoading = false) }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLogsLoading = false,
                        liveError = err.message ?: "Ошибка загрузки скрытых логов"
                    )
                }
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    onUnauthorized(err)
                }
            }
        }
    }

    class Factory(
        private val repository: IntraRepository,
        private val portalBaseUrl: String,
        private val portalToken: String,
        private val isAdmin: Boolean
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return ManagerPortalViewModel(repository, portalBaseUrl, portalToken, isAdmin) as T
        }
    }
}
