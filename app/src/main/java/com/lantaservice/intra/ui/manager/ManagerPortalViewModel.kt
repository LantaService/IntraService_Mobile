package com.lantaservice.intra.ui.manager

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.ManagerStatsCounts
import com.lantaservice.intra.data.model.ManagerStatsEngineerRow
import com.lantaservice.intra.data.model.ManagerStatsPeriod
import com.lantaservice.intra.data.model.ManagerStatsResponse
import com.lantaservice.intra.data.model.ManagerStatsSummary
import com.lantaservice.intra.data.model.ManagerStatsTicketRow
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.PortalEndpointNotFoundException
import com.lantaservice.intra.data.repository.IntraRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale

internal enum class ManagerPortalTab {
    ENGINEERS,
    MAP,
    STATS,
    GEO_HISTORY,
    ADMIN_LOGS
}

internal enum class StatsPeriodPreset(val apiKey: String, val label: String) {
    TODAY("today", "Сегодня"),
    YESTERDAY("yesterday", "Вчера"),
    YESTERDAY_TODAY("yesterday_today", "Вчера и Сегодня"),
    DAYS_7("7d", "7 дней"),
    DAYS_30("30d", "30 дней"),
    CUSTOM("custom", "Свой период")
}

internal data class StatsQueryArgs(
    val preset: String,
    val day: String,
    val from: String,
    val to: String,
    val useDay: Boolean
)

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

internal data class ManagerPortalUiState(
    val selectedTab: ManagerPortalTab = ManagerPortalTab.ENGINEERS,
    val tabBackStack: List<ManagerPortalTab> = emptyList(),
    val mapStyle: String = "yandex",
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
    val liveFiltersExpanded: Boolean = false,
    val selectedEngineerLogin: String? = null,
    val lastUpdatedText: String = "",
    val statsPreset: StatsPeriodPreset = StatsPeriodPreset.TODAY,
    val statsDay: String = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE),
    val statsFrom: String = LocalDate.now().minusDays(6).format(DateTimeFormatter.ISO_LOCAL_DATE),
    val statsTo: String = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE),
    val statsSearch: String = "",
    val statsFiltersExpanded: Boolean = false,
    val statsSummaryExpanded: Boolean = false,
    val statsData: ManagerStatsResponse? = null,
    val isStatsLoading: Boolean = false,
    val statsError: String? = null,
    val statsDetailLogin: String? = null,
    val statsDetailData: ManagerStatsResponse? = null,
    val isStatsDetailLoading: Boolean = false,
    val geoPoints: List<ManagerGeoPoint> = emptyList(),
    val geoFilterLogin: String = "",
    val geoSearchQuery: String = "",
    val geoFilterDate: String = "",
    val geoPlayIndex: Int = 0,
    val isGeoLoading: Boolean = false,
    val geoMapVisible: Boolean = false,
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

    fun selectTab(tab: ManagerPortalTab) {
        _uiState.update { cur -> pushTabTransition(cur, tab) }
    }

    fun popBackTab(): Boolean {
        var popped = false
        _uiState.update { cur ->
            val (nextState, didPop) = popTabTransition(cur)
            popped = didPop
            nextState
        }
        return popped
    }

    fun setMapStyle(style: String) {
        _uiState.update { it.copy(mapStyle = style) }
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

    fun toggleLiveFiltersExpanded() {
        _uiState.update { it.copy(liveFiltersExpanded = !it.liveFiltersExpanded) }
    }

    fun setSelectedEngineerLogin(login: String?) {
        _uiState.update { it.copy(selectedEngineerLogin = login) }
    }

    fun setStatsSearch(query: String) {
        _uiState.update { it.copy(statsSearch = query) }
    }

    fun toggleStatsFiltersExpanded() {
        _uiState.update { toggleStatsFilters(it) }
    }

    fun toggleStatsSummaryExpanded() {
        _uiState.update { toggleStatsSummary(it) }
    }

    fun selectStatsPreset(preset: StatsPeriodPreset) {
        _uiState.update { st -> applyStatsPreset(st, preset) }
    }

    fun setStatsDay(isoDate: String) {
        val today = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)
        val yesterday = LocalDate.now().minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE)
        val nextPreset = when (isoDate) {
            today -> StatsPeriodPreset.TODAY
            yesterday -> StatsPeriodPreset.YESTERDAY
            else -> StatsPeriodPreset.CUSTOM
        }
        _uiState.update {
            it.copy(
                statsPreset = nextPreset,
                statsDay = isoDate,
                statsFrom = isoDate,
                statsTo = isoDate
            )
        }
    }

    fun stepStatsDay(deltaDays: Long) {
        val cur = runCatching { LocalDate.parse(_uiState.value.statsDay, DateTimeFormatter.ISO_LOCAL_DATE) }
            .getOrElse { LocalDate.now() }
        val today = LocalDate.now()
        val target = cur.plusDays(deltaDays).let { if (it.isAfter(today)) today else it }
        setStatsDay(target.format(DateTimeFormatter.ISO_LOCAL_DATE))
    }

    fun setStatsCustomRange(fromIso: String, toIso: String) {
        val f = runCatching { LocalDate.parse(fromIso, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        val t = runCatching { LocalDate.parse(toIso, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        val (safeFrom, safeTo) = if (f != null && t != null && f.isAfter(t)) {
            toIso to fromIso
        } else {
            fromIso to toIso
        }
        _uiState.update {
            it.copy(
                statsPreset = StatsPeriodPreset.CUSTOM,
                statsDay = "",
                statsFrom = safeFrom,
                statsTo = safeTo
            )
        }
    }

    fun closeStatsDetail() {
        _uiState.update {
            it.copy(
                statsDetailLogin = null,
                statsDetailData = null,
                isStatsDetailLoading = false
            )
        }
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

    fun toggleGeoMapVisible() {
        _uiState.update { it.copy(geoMapVisible = !it.geoMapVisible) }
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
                val cleanEngineers = live.engineers.filterNot {
                    ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
                }
                val cleanPrefs = live.prefs.copy(
                    selectedLogins = live.prefs.selectedLogins.filterNot {
                        ManagerPortalHelper.isExcludedEngineerIdentity(it, "")
                    }.toSet()
                )
                _uiState.update { cur ->
                    cur.copy(
                        engineers = cleanEngineers,
                        teamPrefs = cleanPrefs,
                        canSyncDirectory = live.canSyncDirectory,
                        teamScope = cur.teamScope
                            ?: if (cleanPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL,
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

    fun loadStats(
        scopeOverride: ManagerTeamScope? = null,
        onUnauthorized: (Throwable) -> Unit
    ) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) {
            _uiState.update { it.copy(statsError = "Не настроен адрес сервера VPS") }
            return
        }
        val st = _uiState.value
        val effScope = resolveStatsScope(scopeOverride, st)
        val scopeParam = if (effScope == ManagerTeamScope.ALL) "all" else "mine"
        val queryArgs = resolveStatsQueryArgs(st)

        viewModelScope.launch {
            _uiState.update { it.copy(isStatsLoading = true, statsError = null) }
            runCatching {
                repository.portalClient.fetchStats(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    preset = queryArgs.preset,
                    day = queryArgs.day,
                    from = queryArgs.from,
                    to = queryArgs.to,
                    scope = scopeParam,
                    includeTickets = false
                )
            }.onSuccess { res ->
                val cleanRows = res.engineers.filterNot {
                    ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
                }
                val cleanTickets = res.tickets.filterNot {
                    ManagerPortalHelper.isExcludedEngineerIdentity(it.login, "")
                }
                val cleanStats = res.copy(
                    engineers = cleanRows,
                    tickets = cleanTickets,
                    summary = ManagerStatsSummary(
                        engineerCount = cleanRows.size,
                        totalCount = cleanRows.sumOf { it.totalCount },
                        inProgressCount = cleanRows.sumOf { it.inProgressCount },
                        completedCount = cleanRows.sumOf { it.completedCount },
                        overdueCount = cleanRows.sumOf { it.overdueCount }
                    )
                )
                _uiState.update {
                    it.copy(
                        statsData = cleanStats,
                        isStatsLoading = false,
                        statsError = null
                    )
                }
            }.onFailure { err ->
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    _uiState.update { it.copy(isStatsLoading = false) }
                    onUnauthorized(err)
                    return@onFailure
                }
                if (err is PortalEndpointNotFoundException) {
                    val fallback = buildFallbackStatsFromLive(
                        engineers = st.engineers,
                        prefs = st.teamPrefs,
                        scope = effScope,
                        periodLabel = st.statsPreset.label
                    )
                    _uiState.update {
                        it.copy(
                            statsData = fallback,
                            isStatsLoading = false,
                            statsError = null
                        )
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            isStatsLoading = false,
                            statsError = err.message ?: "Ошибка загрузки статистики"
                        )
                    }
                }
            }
        }
    }

    fun openEngineerStatsDetail(
        login: String,
        onUnauthorized: (Throwable) -> Unit
    ) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) return
        val st = _uiState.value
        val queryArgs = resolveStatsQueryArgs(st)

        _uiState.update {
            it.copy(
                statsDetailLogin = login,
                statsDetailData = null,
                isStatsDetailLoading = true
            )
        }
        viewModelScope.launch {
            runCatching {
                repository.portalClient.fetchStats(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    preset = queryArgs.preset,
                    day = queryArgs.day,
                    from = queryArgs.from,
                    to = queryArgs.to,
                    scope = "all",
                    login = login,
                    includeTickets = true
                )
            }.onSuccess { res ->
                _uiState.update {
                    it.copy(
                        statsDetailData = res,
                        isStatsDetailLoading = false
                    )
                }
            }.onFailure { err ->
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    _uiState.update { it.copy(isStatsDetailLoading = false) }
                    onUnauthorized(err)
                    return@onFailure
                }
                val fallback = buildFallbackStatsFromLive(
                    engineers = st.engineers.filter { it.login.equals(login, ignoreCase = true) },
                    prefs = st.teamPrefs,
                    scope = ManagerTeamScope.ALL,
                    periodLabel = st.statsPreset.label,
                    includeTickets = true
                )
                _uiState.update {
                    it.copy(
                        statsDetailData = fallback,
                        isStatsDetailLoading = false
                    )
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
                val cleanList = list.filterNot {
                    ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
                }
                val scopedList = if (isMineOnly) {
                    if (allowedLogins.isEmpty()) emptyList()
                    else cleanList.filter { allowedLogins.contains(it.login.lowercase()) }
                } else {
                    cleanList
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

    companion object {
        internal fun toggleStatsFilters(cur: ManagerPortalUiState): ManagerPortalUiState {
            return cur.copy(statsFiltersExpanded = !cur.statsFiltersExpanded)
        }

        internal fun toggleStatsSummary(cur: ManagerPortalUiState): ManagerPortalUiState {
            return cur.copy(statsSummaryExpanded = !cur.statsSummaryExpanded)
        }

        internal fun applyStatsPreset(
            st: ManagerPortalUiState,
            preset: StatsPeriodPreset,
            today: LocalDate = LocalDate.now()
        ): ManagerPortalUiState {
            val iso = DateTimeFormatter.ISO_LOCAL_DATE
            return when (preset) {
                StatsPeriodPreset.TODAY -> st.copy(
                    statsPreset = preset,
                    statsDay = today.format(iso)
                )
                StatsPeriodPreset.YESTERDAY -> st.copy(
                    statsPreset = preset,
                    statsDay = today.minusDays(1).format(iso)
                )
                StatsPeriodPreset.YESTERDAY_TODAY -> st.copy(
                    statsPreset = preset,
                    statsFrom = today.minusDays(1).format(iso),
                    statsTo = today.format(iso)
                )
                StatsPeriodPreset.DAYS_7 -> st.copy(
                    statsPreset = preset,
                    statsFrom = today.minusDays(6).format(iso),
                    statsTo = today.format(iso)
                )
                StatsPeriodPreset.DAYS_30 -> st.copy(
                    statsPreset = preset,
                    statsFrom = today.minusDays(29).format(iso),
                    statsTo = today.format(iso)
                )
                StatsPeriodPreset.CUSTOM -> st.copy(
                    statsPreset = preset,
                    statsDay = ""
                )
            }
        }

        internal fun resolveStatsScope(
            scopeOverride: ManagerTeamScope?,
            st: ManagerPortalUiState
        ): ManagerTeamScope {
            val raw = scopeOverride
                ?: st.teamScope
                ?: if (st.teamPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL
            return if (raw == ManagerTeamScope.ALL) ManagerTeamScope.ALL else ManagerTeamScope.MINE
        }

        internal fun resolveStatsQueryArgs(st: ManagerPortalUiState): StatsQueryArgs {
            val useDay = (st.statsPreset == StatsPeriodPreset.TODAY ||
                st.statsPreset == StatsPeriodPreset.YESTERDAY ||
                (st.statsPreset == StatsPeriodPreset.CUSTOM && st.statsDay.isNotBlank() && st.statsFrom == st.statsTo))
            val dayArg = if (useDay) st.statsDay else ""
            val fromArg = if (!useDay && st.statsPreset == StatsPeriodPreset.CUSTOM) st.statsFrom else ""
            val toArg = if (!useDay && st.statsPreset == StatsPeriodPreset.CUSTOM) st.statsTo else ""
            val presetArg = if (st.statsPreset != StatsPeriodPreset.CUSTOM) st.statsPreset.apiKey else ""
            return StatsQueryArgs(
                preset = presetArg,
                day = dayArg,
                from = fromArg,
                to = toArg,
                useDay = useDay
            )
        }

        internal fun pushTabTransition(
            cur: ManagerPortalUiState,
            tab: ManagerPortalTab
        ): ManagerPortalUiState {
            if (cur.selectedTab == tab) return cur
            val nextStack = if (cur.tabBackStack.lastOrNull() == cur.selectedTab) {
                cur.tabBackStack
            } else {
                (cur.tabBackStack + cur.selectedTab).takeLast(20)
            }
            return cur.copy(selectedTab = tab, tabBackStack = nextStack)
        }

        internal fun popTabTransition(
            cur: ManagerPortalUiState
        ): Pair<ManagerPortalUiState, Boolean> {
            val prev = cur.tabBackStack.lastOrNull() ?: return cur to false
            return cur.copy(
                selectedTab = prev,
                tabBackStack = cur.tabBackStack.dropLast(1)
            ) to true
        }

        internal fun buildFallbackStatsFromLive(
            engineers: List<ManagerLiveEngineer>,
            prefs: ManagerTeamPrefs,
            scope: ManagerTeamScope,
            periodLabel: String,
            includeTickets: Boolean = false
        ): ManagerStatsResponse {
            val cleanEngineers = engineers.filterNot {
                ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
            }
            val selected = prefs.selectedLogins
            val mineCount = cleanEngineers.count { selected.contains(it.login.lowercase()) }
            val hiddenCount = (cleanEngineers.size - mineCount).coerceAtLeast(0)
            val scoped = when (scope) {
                ManagerTeamScope.MINE -> cleanEngineers.filter { selected.contains(it.login.lowercase()) }
                ManagerTeamScope.HIDDEN -> cleanEngineers.filter { !selected.contains(it.login.lowercase()) }
                ManagerTeamScope.ALL -> cleanEngineers
            }
            val rows = scoped.map { e ->
                val total = e.inWorkCount + e.completedCount
                ManagerStatsEngineerRow(
                    login = e.login,
                    fio = e.fio,
                    department = e.department,
                    position = e.position,
                    online = e.online,
                    isSelected = selected.contains(e.login.lowercase()),
                    isHidden = !selected.contains(e.login.lowercase()),
                    totalCount = total,
                    inProgressCount = e.inWorkCount,
                    completedCount = e.completedCount,
                    overdueCount = e.overdueCount
                )
            }
            val tickets = if (includeTickets) {
                scoped.flatMap { e ->
                    e.tickets.map { t ->
                        ManagerStatsTicketRow(
                            id = t.id,
                            login = e.login,
                            name = t.name,
                            statusName = t.statusName,
                            bucket = t.bucket,
                            deadlineText = t.deadlineText,
                            isOverdue = t.isOverdue,
                            isCompleted = t.bucket.equals("COMPLETED", ignoreCase = true),
                            isClosed = t.bucket.equals("CLOSED", ignoreCase = true),
                            address = t.address
                        )
                    }
                }
            } else {
                emptyList()
            }
            return ManagerStatsResponse(
                period = ManagerStatsPeriod(label = periodLabel),
                scope = scope.name.lowercase(),
                filterConfigured = prefs.filterConfigured,
                selectedLogins = selected,
                counts = ManagerStatsCounts(mine = mineCount, hidden = hiddenCount, all = cleanEngineers.size),
                summary = ManagerStatsSummary(
                    engineerCount = rows.size,
                    totalCount = rows.sumOf { it.totalCount },
                    inProgressCount = rows.sumOf { it.inProgressCount },
                    completedCount = rows.sumOf { it.completedCount },
                    overdueCount = rows.sumOf { it.overdueCount }
                ),
                engineers = rows,
                tickets = tickets,
                isFallbackFromLive = true
            )
        }
    }
}
