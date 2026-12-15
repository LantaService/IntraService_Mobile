package com.lantaservice.intra.ui.manager

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ExitToApp
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.math.roundToInt
import androidx.core.content.FileProvider
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.MapEngineerMarkerDto
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.ui.theme.IntraColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private enum class ManagerPortalTab {
    LIVE,
    GEO_HISTORY,
    ADMIN_LOGS
}

private enum class LiveFilterChip(val label: String) {
    ALL("Все"),
    ONLINE("Онлайн"),
    OVERDUE("Просрочка"),
    OFFLINE("Офлайн")
}

private enum class ManagerTeamScope(val label: String) {
    MINE("Мои"),
    HIDDEN("Скрытые"),
    ALL("Все")
}

private enum class MobileMapPaneMode {
    SPLIT,
    MAP_FULL,
    LIST_FULL
}

private val mapBridgeJson = Json { ignoreUnknownKeys = true; encodeDefaults = true }

@Composable
fun ManagerPortalScreen(
    session: UserSession,
    repository: IntraRepository,
    onSwitchToEngineerMode: () -> Unit,
    onLogout: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isAdmin = session.isAdminRole
    val portalBaseUrl = session.portalBaseUrl.orEmpty().ifBlank { repository.getPortalBaseUrl() }
    val portalToken = session.portalToken.orEmpty()

    var selectedTab by remember { mutableStateOf(ManagerPortalTab.LIVE) }
    var mapStyle by remember { mutableStateOf("yandex") }
    var paneMode by remember { mutableStateOf(MobileMapPaneMode.SPLIT) }
    var fitMapTrigger by remember { mutableIntStateOf(0) }

    var engineers by remember { mutableStateOf<List<ManagerLiveEngineer>>(emptyList()) }
    var teamPrefs by remember { mutableStateOf(ManagerTeamPrefs()) }
    var canSyncDirectory by remember { mutableStateOf(false) }
    var teamScope by remember { mutableStateOf<ManagerTeamScope?>(null) }
    var isSelectMode by remember { mutableStateOf(false) }
    var draftSelectedLogins by remember { mutableStateOf<Set<String>>(emptySet()) }
    var isSavingPrefs by remember { mutableStateOf(false) }
    var isSyncingDir by remember { mutableStateOf(false) }
    var isLiveLoading by remember { mutableStateOf(false) }
    var liveError by remember { mutableStateOf<String?>(null) }
    var liveSearch by remember { mutableStateOf("") }
    var liveChip by remember { mutableStateOf(LiveFilterChip.ALL) }
    var selectedEngineerLogin by remember { mutableStateOf<String?>(null) }
    var lastUpdatedText by remember { mutableStateOf("") }

    var geoPoints by remember { mutableStateOf<List<ManagerGeoPoint>>(emptyList()) }
    var geoFilterLogin by remember { mutableStateOf("") }
    var geoFilterDate by remember { mutableStateOf("") }
    var geoPlayIndex by remember { mutableIntStateOf(0) }
    var isGeoLoading by remember { mutableStateOf(false) }

    var adminLogs by remember { mutableStateOf<List<AdminDiagnosticLog>>(emptyList()) }
    var logFilterLogin by remember { mutableStateOf("") }
    var logFilterLevel by remember { mutableStateOf("") }
    var logFilterSearch by remember { mutableStateOf("") }
    var logFilterDate by remember { mutableStateOf("") }
    var isLogsLoading by remember { mutableStateOf(false) }
    var expandedLogId by remember { mutableStateOf<Long?>(null) }

    var showLogoutDialog by remember { mutableStateOf(false) }
    var isSwitchingToEngineer by remember { mutableStateOf(false) }

    fun handleUnauthorized(err: Throwable) {
        if (err is PortalAuthRejectedException && err.httpCode == 401) {
            Toast.makeText(context, "Сессия менеджера истекла. Войдите повторно.", Toast.LENGTH_LONG).show()
            repository.forceLogoutToLogin("Сессия менеджера истекла. Войдите повторно.")
        }
    }

    fun loadLive(silent: Boolean = false) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) {
            liveError = "Не настроен адрес сервера VPS"
            return
        }
        scope.launch {
            if (!silent) {
                isLiveLoading = true
                liveError = null
            }
            runCatching {
                repository.portalClient.fetchLive(portalBaseUrl, portalToken)
            }.onSuccess { live ->
                engineers = live.engineers
                teamPrefs = live.prefs
                canSyncDirectory = live.canSyncDirectory
                if (teamScope == null) {
                    teamScope = if (live.prefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL
                }
                lastUpdatedText = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                isLiveLoading = false
                liveError = null
            }.onFailure { err ->
                isLiveLoading = false
                handleUnauthorized(err)
                if (!silent) liveError = err.message ?: "Ошибка загрузки данных"
            }
        }
    }

    fun updateTeamPrefs(
        filterConfigured: Boolean? = null,
        selectedLogins: Set<String>? = null,
        addLogins: List<String>? = null,
        removeLogins: List<String>? = null,
        toastMsg: String = ""
    ) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank() || isSavingPrefs) return
        scope.launch {
            isSavingPrefs = true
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
                teamPrefs = updated
                isSavingPrefs = false
                if (toastMsg.isNotBlank()) Toast.makeText(context, toastMsg, Toast.LENGTH_SHORT).show()
            }.onFailure { err ->
                isSavingPrefs = false
                handleUnauthorized(err)
                Toast.makeText(context, err.message ?: "Ошибка сохранения списка", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun syncDirectoryNow() {
        if (portalBaseUrl.isBlank() || portalToken.isBlank() || isSyncingDir) return
        scope.launch {
            isSyncingDir = true
            runCatching {
                repository.portalClient.syncDirectory(portalBaseUrl, portalToken)
            }.onSuccess { total ->
                isSyncingDir = false
                Toast.makeText(context, "Синхронизировано инженеров: $total", Toast.LENGTH_SHORT).show()
                loadLive(silent = true)
            }.onFailure { err ->
                isSyncingDir = false
                handleUnauthorized(err)
                Toast.makeText(context, err.message ?: "Ошибка синхронизации", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun loadGeoHistory(scopeOverride: ManagerTeamScope? = null) {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) return
        val effScope = scopeOverride ?: (teamScope ?: if (teamPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL)
        val isMineOnly = effScope != ManagerTeamScope.ALL
        if (isMineOnly && teamPrefs.selectedLogins.isEmpty()) {
            geoPoints = emptyList()
            geoPlayIndex = 0
            isGeoLoading = false
            return
        }
        if (isMineOnly && geoFilterLogin.isNotBlank() && !teamPrefs.selectedLogins.contains(geoFilterLogin.lowercase())) {
            geoFilterLogin = ""
        }
        val queryLogin = geoFilterLogin
        val queryDate = geoFilterDate
        val queryScope = if (isMineOnly) "mine" else "all"
        scope.launch {
            isGeoLoading = true
            liveError = null
            runCatching {
                repository.portalClient.fetchGeoHistory(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    login = queryLogin,
                    date = queryDate,
                    scope = queryScope,
                    limit = 500
                )
            }.onSuccess { list ->
                val scopedList = if (isMineOnly) {
                    if (teamPrefs.selectedLogins.isEmpty()) emptyList()
                    else list.filter { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
                } else {
                    list
                }
                geoPoints = scopedList
                geoPlayIndex = if (scopedList.isNotEmpty()) scopedList.size - 1 else 0
                isGeoLoading = false
            }.onFailure { err ->
                isGeoLoading = false
                handleUnauthorized(err)
                liveError = err.message ?: "Ошибка загрузки истории GPS"
            }
        }
    }

    fun loadAdminLogs() {
        if (!isAdmin || portalBaseUrl.isBlank() || portalToken.isBlank()) return
        scope.launch {
            isLogsLoading = true
            liveError = null
            runCatching {
                repository.portalClient.fetchAdminLogs(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    login = logFilterLogin,
                    search = logFilterSearch,
                    level = logFilterLevel,
                    date = logFilterDate,
                    limit = 500
                )
            }.onSuccess { list ->
                adminLogs = list
                isLogsLoading = false
            }.onFailure { err ->
                isLogsLoading = false
                handleUnauthorized(err)
                liveError = err.message ?: "Ошибка загрузки скрытых логов"
            }
        }
    }

    fun shareAdminCsv() {
        if (!isAdmin || portalBaseUrl.isBlank() || portalToken.isBlank()) return
        scope.launch {
            runCatching {
                val csv = repository.portalClient.downloadAdminLogsCsv(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    login = logFilterLogin,
                    search = logFilterSearch,
                    level = logFilterLevel,
                    date = logFilterDate
                )
                val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
                val csvFile = File(exportDir, "intraservice-logs.csv")
                csvFile.writeText(csv, Charsets.UTF_8)
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", csvFile)
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/csv"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(Intent.createChooser(intent, "Экспорт логов CSV (Excel)"))
            }.onFailure { err ->
                Toast.makeText(context, err.message ?: "Ошибка экспорта CSV", Toast.LENGTH_LONG).show()
            }
        }
    }

    LaunchedEffect(Unit) {
        loadLive(silent = false)
        while (true) {
            delay(15_000L)
            if (selectedTab == ManagerPortalTab.LIVE) {
                loadLive(silent = true)
            }
        }
    }

    LaunchedEffect(selectedTab) {
        when (selectedTab) {
            ManagerPortalTab.LIVE -> loadLive(silent = engineers.isNotEmpty())
            ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
            ManagerPortalTab.ADMIN_LOGS -> if (isAdmin) loadAdminLogs()
        }
    }

    if (showLogoutDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutDialog = false },
            title = { Text("Выйти из аккаунта?") },
            text = { Text("Текущая сессия Отдела менеджера будет завершена.") },
            confirmButton = {
                TextButton(onClick = {
                    showLogoutDialog = false
                    onLogout()
                }) {
                    Text("Выйти", color = IntraColors.ErrorRed)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutDialog = false }) { Text("Отмена") }
            }
        )
    }

    val resolvedTeamScope = teamScope ?: if (teamPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL
    val headerTeam = remember(engineers, teamPrefs, resolvedTeamScope) {
        if (resolvedTeamScope == ManagerTeamScope.ALL) {
            engineers
        } else {
            engineers.filter { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
        }
    }
    val onlineCount = headerTeam.count { it.online }
    val overdueTotal = headerTeam.sumOf { it.overdueCount }

    Scaffold(
        containerColor = IntraColors.BackgroundIce,
        topBar = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.horizontalGradient(
                            listOf(IntraColors.BrandPrimary, Color(0xFF1584C8))
                        )
                    )
                    .statusBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Text(
                    text = session.displayName.ifBlank { session.login },
                    color = Color.White,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    lineHeight = 18.sp,
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        HeaderMiniPill("Онлайн: $onlineCount / ${headerTeam.size}", Color.White.copy(alpha = 0.22f))
                        if (overdueTotal > 0) {
                            HeaderMiniPill("Просрочено: $overdueTotal", IntraColors.ErrorRed.copy(alpha = 0.92f))
                        }
                        if (lastUpdatedText.isNotEmpty()) {
                            HeaderMiniPill(lastUpdatedText, Color.White.copy(alpha = 0.18f))
                        }
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        if (session.isManagerRole) {
                            Surface(
                                shape = RoundedCornerShape(9.dp),
                                color = Color.White.copy(alpha = 0.22f),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.32f)),
                                modifier = Modifier
                                    .height(30.dp)
                                    .clickable(enabled = !isSwitchingToEngineer) {
                                        isSwitchingToEngineer = true
                                        onSwitchToEngineerMode()
                                        isSwitchingToEngineer = false
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Build,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(13.dp)
                                    )
                                    Text(
                                        text = "Инженер",
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(9.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier
                                .size(30.dp)
                                .clickable {
                                    when (selectedTab) {
                                        ManagerPortalTab.LIVE -> loadLive(silent = false)
                                        ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
                                        ManagerPortalTab.ADMIN_LOGS -> loadAdminLogs()
                                    }
                                }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.Rounded.Refresh,
                                    contentDescription = "Обновить",
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(9.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier
                                .size(30.dp)
                                .clickable { showLogoutDialog = true }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.ExitToApp,
                                    contentDescription = "Выйти",
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                        }
                    }
                }
            }
        },
        bottomBar = {
            Surface(
                color = Color.White,
                shadowElevation = 6.dp
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .padding(horizontal = 8.dp, vertical = 5.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        CompactBottomNavItem(
                            label = "Карта",
                            icon = Icons.Rounded.Map,
                            selected = selectedTab == ManagerPortalTab.LIVE,
                            onClick = { selectedTab = ManagerPortalTab.LIVE },
                            modifier = Modifier.weight(1f)
                        )
                        CompactBottomNavItem(
                            label = "История GPS",
                            icon = Icons.Rounded.History,
                            selected = selectedTab == ManagerPortalTab.GEO_HISTORY,
                            onClick = { selectedTab = ManagerPortalTab.GEO_HISTORY },
                            modifier = Modifier.weight(1f)
                        )
                        if (isAdmin) {
                            CompactBottomNavItem(
                                label = "Логи",
                                icon = Icons.Rounded.Terminal,
                                selected = selectedTab == ManagerPortalTab.ADMIN_LOGS,
                                onClick = { selectedTab = ManagerPortalTab.ADMIN_LOGS },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (liveError != null) {
                Surface(
                    color = IntraColors.ErrorTint,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = liveError.orEmpty(),
                            color = IntraColors.ErrorRed,
                            fontSize = 12.sp,
                            modifier = Modifier.weight(1f)
                        )
                        TextButton(onClick = {
                            when (selectedTab) {
                                ManagerPortalTab.LIVE -> loadLive(false)
                                ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
                                ManagerPortalTab.ADMIN_LOGS -> loadAdminLogs()
                            }
                        }) {
                            Text("Повторить", color = IntraColors.ErrorRed, fontSize = 12.sp, maxLines = 1, softWrap = false)
                        }
                    }
                }
            }

            when (selectedTab) {
                ManagerPortalTab.LIVE -> {
                    val activeScope = teamScope ?: if (teamPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL
                    val selectedSet = teamPrefs.selectedLogins
                    val myCount = remember(engineers, selectedSet) {
                        engineers.count { selectedSet.contains(it.login.lowercase()) }
                    }
                    val hiddenCount = (engineers.size - myCount).coerceAtLeast(0)
                    val scopedBase = remember(engineers, activeScope, selectedSet, isSelectMode) {
                        when {
                            isSelectMode || activeScope == ManagerTeamScope.ALL -> engineers
                            activeScope == ManagerTeamScope.MINE ->
                                engineers.filter { selectedSet.contains(it.login.lowercase()) }
                            else -> engineers.filter { !selectedSet.contains(it.login.lowercase()) }
                        }
                    }
                    val mapBase = remember(engineers, activeScope, selectedSet) {
                        if (activeScope == ManagerTeamScope.ALL) {
                            engineers
                        } else {
                            engineers.filter { selectedSet.contains(it.login.lowercase()) }
                        }
                    }
                    val filtered = remember(scopedBase, liveSearch, liveChip, isSelectMode, activeScope) {
                        val q = liveSearch.trim().lowercase()
                        val ignoreStatus = isSelectMode || activeScope == ManagerTeamScope.HIDDEN
                        scopedBase.filter { e ->
                            val chipOk = ignoreStatus || when (liveChip) {
                                LiveFilterChip.ALL -> true
                                LiveFilterChip.ONLINE -> e.online
                                LiveFilterChip.OVERDUE -> e.overdueCount > 0
                                LiveFilterChip.OFFLINE -> !e.online
                            }
                            if (!chipOk) return@filter false
                            if (q.isEmpty()) return@filter true
                            val hay = buildString {
                                append(e.fio).append(' ').append(e.login).append(' ')
                                append(e.department).append(' ').append(e.position).append(' ').append(e.lastAddress)
                                e.tickets.forEach { t -> append(" #").append(t.id).append(' ').append(t.name) }
                            }.lowercase()
                            hay.contains(q)
                        }
                    }
                    val mapEngineers = remember(mapBase, liveSearch, liveChip, selectedEngineerLogin, engineers) {
                        val q = liveSearch.trim().lowercase()
                        val res = mapBase.filter { e ->
                            val chipOk = when (liveChip) {
                                LiveFilterChip.ALL -> true
                                LiveFilterChip.ONLINE -> e.online
                                LiveFilterChip.OVERDUE -> e.overdueCount > 0
                                LiveFilterChip.OFFLINE -> !e.online
                            }
                            if (!chipOk) return@filter false
                            if (q.isEmpty()) return@filter true
                            "${e.fio} ${e.login} ${e.department} ${e.lastAddress}".lowercase().contains(q)
                        }.toMutableList()
                        val selObj = engineers.firstOrNull { it.login == selectedEngineerLogin }
                        if (selObj != null && res.none { it.login == selObj.login }) {
                            res.add(selObj)
                        }
                        res
                    }
                    val selectedEngineer = if (isSelectMode) null else engineers.firstOrNull { it.login == selectedEngineerLogin }
                    val effectivePane = if (isSelectMode) MobileMapPaneMode.LIST_FULL else paneMode

                    Column(modifier = Modifier.fillMaxSize()) {
                        // Compact search & quick filter bar
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color.White)
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                CompactSearchInput(
                                    value = liveSearch,
                                    onValueChange = { liveSearch = it },
                                    placeholder = "ФИО, логин, СЦ, адрес...",
                                    modifier = Modifier.weight(1f)
                                )
                                MapStyleToggle(mapStyle = mapStyle, onStyleChange = { mapStyle = it })
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                LiveFilterChip.entries.forEach { chip ->
                                    val count = when (chip) {
                                        LiveFilterChip.ALL -> mapBase.size
                                        LiveFilterChip.ONLINE -> mapBase.count { it.online }
                                        LiveFilterChip.OVERDUE -> mapBase.count { it.overdueCount > 0 }
                                        LiveFilterChip.OFFLINE -> mapBase.count { !it.online }
                                    }
                                    FilterChipPill(
                                        label = "${chip.label} ($count)",
                                        selected = liveChip == chip,
                                        onClick = { liveChip = chip }
                                    )
                                }
                            }
                        }

                        // Map Pane (hidden to a sleek bar in LIST_FULL mode so engineer list gets full height)
                        if (effectivePane == MobileMapPaneMode.LIST_FULL) {
                            Surface(
                                color = Color(0xFFEFF6FF),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        isSelectMode = false
                                        paneMode = MobileMapPaneMode.SPLIT
                                    }
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 7.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.Map,
                                            contentDescription = null,
                                            tint = IntraColors.BrandPrimary,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Text(
                                            text = "Показать карту",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = IntraColors.BrandPrimary,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                    }
                                    Text(
                                        text = "Нажмите, чтобы вернуть карту",
                                        fontSize = 11.sp,
                                        color = IntraColors.TextSecondary,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        } else {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(if (effectivePane == MobileMapPaneMode.MAP_FULL) 1f else 0.42f)
                            ) {
                                LeafletLiveMapWebView(
                                    engineers = mapEngineers,
                                    selectedLogin = selectedEngineerLogin,
                                    mapStyle = mapStyle,
                                    fitTrigger = fitMapTrigger,
                                    layoutKey = effectivePane.name,
                                    onSelectEngineer = { login ->
                                        isSelectMode = false
                                        selectedEngineerLogin = login
                                        if (paneMode == MobileMapPaneMode.MAP_FULL) {
                                            paneMode = MobileMapPaneMode.SPLIT
                                        }
                                    },
                                    modifier = Modifier.fillMaxSize()
                                )
                                Row(
                                    modifier = Modifier
                                        .align(Alignment.BottomEnd)
                                        .padding(8.dp),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(50),
                                        color = Color.White.copy(alpha = 0.96f),
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        shadowElevation = 3.dp,
                                        modifier = Modifier.clickable { fitMapTrigger += 1 }
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                Icons.Rounded.MyLocation,
                                                contentDescription = null,
                                                tint = IntraColors.BrandPrimary,
                                                modifier = Modifier.size(14.dp)
                                            )
                                            Text(
                                                text = "Все",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IntraColors.BrandPrimary,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(50),
                                        color = Color.White.copy(alpha = 0.96f),
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        shadowElevation = 3.dp,
                                        modifier = Modifier.clickable {
                                            paneMode = if (paneMode == MobileMapPaneMode.MAP_FULL) {
                                                MobileMapPaneMode.SPLIT
                                            } else {
                                                MobileMapPaneMode.MAP_FULL
                                            }
                                        }
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (effectivePane == MobileMapPaneMode.MAP_FULL) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                                                contentDescription = null,
                                                tint = IntraColors.BrandPrimary,
                                                modifier = Modifier.size(14.dp)
                                            )
                                            Text(
                                                text = if (effectivePane == MobileMapPaneMode.MAP_FULL) "Список" else "Вся карта",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IntraColors.BrandPrimary,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Bottom Sheet Panel (collapses to a sleek strip in MAP_FULL mode)
                        if (effectivePane == MobileMapPaneMode.MAP_FULL) {
                            Surface(
                                shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
                                color = Color.White,
                                shadowElevation = 8.dp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { paneMode = MobileMapPaneMode.SPLIT }
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Инженеры (${filtered.size}) - Мои: $myCount",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.5.sp,
                                        color = IntraColors.TextPrimary,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                    Text(
                                        text = "Открыть список",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = IntraColors.BrandPrimary,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        } else {
                            Surface(
                                shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
                                color = Color.White,
                                shadowElevation = 8.dp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(if (effectivePane == MobileMapPaneMode.LIST_FULL) 1f else 0.58f)
                            ) {
                                Column(modifier = Modifier.fillMaxSize()) {
                                    // Compact single-row sheet header with integrated "Отметить своих" + Expand toggle
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 7.dp),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = selectedEngineer?.let { it.fio.ifBlank { it.login } }
                                                ?: if (isSelectMode) "Выбор своих (${draftSelectedLogins.size})" else "Инженеры (${filtered.size})",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.5.sp,
                                            color = IntraColors.TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f)
                                        )
                                        if (selectedEngineer == null) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = if (isSelectMode) IntraColors.BrandPrimary else Color(0xFFEFF6FF),
                                                border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.5f)),
                                                modifier = Modifier.clickable {
                                                    if (!isSelectMode) {
                                                        draftSelectedLogins = selectedSet
                                                        isSelectMode = true
                                                    } else {
                                                        isSelectMode = false
                                                    }
                                                }
                                            ) {
                                                Text(
                                                    text = if (isSelectMode) "Отмена" else "Отметить своих",
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = if (isSelectMode) Color.White else IntraColors.BrandPrimary,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                                )
                                            }
                                            if (canSyncDirectory && !isSelectMode) {
                                                Surface(
                                                    shape = RoundedCornerShape(8.dp),
                                                    color = Color(0xFFF1F5F9),
                                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                                    modifier = Modifier
                                                        .size(26.dp)
                                                        .clickable(enabled = !isSyncingDir) { syncDirectoryNow() }
                                                ) {
                                                    Box(contentAlignment = Alignment.Center) {
                                                        Icon(
                                                            Icons.Rounded.Sync,
                                                            contentDescription = "Синхронизировать из Интры",
                                                            tint = IntraColors.TextSecondary,
                                                            modifier = Modifier.size(15.dp)
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                        if (!isSelectMode) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = Color(0xFFF1F5F9),
                                                modifier = Modifier.clickable {
                                                    paneMode = if (effectivePane == MobileMapPaneMode.LIST_FULL) {
                                                        MobileMapPaneMode.SPLIT
                                                    } else {
                                                        MobileMapPaneMode.LIST_FULL
                                                    }
                                                }
                                            ) {
                                                Text(
                                                    text = if (effectivePane == MobileMapPaneMode.LIST_FULL) "Карта" else "Развернуть",
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IntraColors.BrandPrimary,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                                )
                                            }
                                        }
                                    }

                                    if (selectedEngineer == null && !isSelectMode) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(start = 10.dp, end = 10.dp, bottom = 6.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(Color(0xFFF1F5F9))
                                                .padding(2.dp),
                                            horizontalArrangement = Arrangement.spacedBy(3.dp)
                                        ) {
                                            listOf(
                                                ManagerTeamScope.MINE to "Мои ($myCount)",
                                                ManagerTeamScope.HIDDEN to "Скрытые ($hiddenCount)",
                                                ManagerTeamScope.ALL to "Все (${engineers.size})"
                                            ).forEach { (sc, title) ->
                                                val isSel = activeScope == sc
                                                Surface(
                                                    shape = RoundedCornerShape(8.dp),
                                                    color = if (isSel) IntraColors.BrandPrimary else Color.Transparent,
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .clickable { teamScope = sc }
                                                ) {
                                                    Text(
                                                        text = title,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (isSel) Color.White else IntraColors.TextSecondary,
                                                        textAlign = TextAlign.Center,
                                                        maxLines = 1,
                                                        softWrap = false,
                                                        modifier = Modifier
                                                            .fillMaxWidth()
                                                            .padding(vertical = 5.dp, horizontal = 4.dp)
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

                                    if (selectedEngineer != null) {
                                        SelectedEngineerSheetBody(
                                            engineer = selectedEngineer,
                                            onBack = { selectedEngineerLogin = null },
                                            onOpenRoute = {
                                                geoFilterLogin = selectedEngineer.login
                                                selectedTab = ManagerPortalTab.GEO_HISTORY
                                            }
                                        )
                                    } else if (isLiveLoading && engineers.isEmpty()) {
                                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                            CircularProgressIndicator()
                                        }
                                    } else if (filtered.isEmpty()) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .padding(16.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                text = if (activeScope == ManagerTeamScope.MINE && engineers.isNotEmpty()) {
                                                    "Отметьте своих инженеров кнопкой «Отметить своих» или добавьте из вкладки «Скрытые»."
                                                } else {
                                                    "Инженеры по выбранному фильтру не найдены."
                                                },
                                                fontSize = 12.5.sp,
                                                color = IntraColors.TextSecondary,
                                                textAlign = TextAlign.Center
                                            )
                                        }
                                    } else {
                                        LazyColumn(
                                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                            verticalArrangement = Arrangement.spacedBy(7.dp),
                                            modifier = Modifier.weight(1f)
                                        ) {
                                        items(filtered, key = { it.login }) { eng ->
                                            val canon = eng.login.lowercase()
                                            val isMine = selectedSet.contains(canon)
                                            if (isSelectMode) {
                                                val checked = draftSelectedLogins.contains(canon)
                                                Surface(
                                                    shape = RoundedCornerShape(12.dp),
                                                    color = if (checked) Color(0xFFEFF6FF) else Color.White,
                                                    border = BorderStroke(1.dp, if (checked) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable {
                                                            draftSelectedLogins = if (checked) draftSelectedLogins - canon else draftSelectedLogins + canon
                                                        }
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                        verticalAlignment = Alignment.CenterVertically
                                                    ) {
                                                        Checkbox(
                                                            checked = checked,
                                                            onCheckedChange = { isChk ->
                                                                draftSelectedLogins = if (isChk) draftSelectedLogins + canon else draftSelectedLogins - canon
                                                            }
                                                        )
                                                        Column(modifier = Modifier.weight(1f)) {
                                                            Text(eng.fio.ifBlank { eng.login }, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, lineHeight = 17.sp, maxLines = 2)
                                                            Text(
                                                                text = "${eng.login}${if (eng.department.isNotBlank()) " - ${eng.department}" else ""}",
                                                                fontSize = 11.sp,
                                                                color = IntraColors.TextSecondary
                                                            )
                                                        }
                                                    }
                                                }
                                            } else {
                                                EngineerListCard(
                                                    engineer = eng,
                                                    selected = eng.login == selectedEngineerLogin,
                                                    isMine = isMine,
                                                    filterConfigured = teamPrefs.filterConfigured,
                                                    onClick = { selectedEngineerLogin = eng.login },
                                                    onAddMine = {
                                                        updateTeamPrefs(
                                                            filterConfigured = true,
                                                            addLogins = listOf(canon),
                                                            toastMsg = "Инженер добавлен в «Мои»"
                                                        )
                                                    },
                                                    onHideEng = {
                                                        updateTeamPrefs(
                                                            filterConfigured = true,
                                                            removeLogins = listOf(canon),
                                                            toastMsg = "Инженер перемещён в «Скрытые»"
                                                        )
                                                    }
                                                )
                                            }
                                        }
                                    }
                                    if (isSelectMode) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .background(Color.White)
                                                .padding(horizontal = 12.dp, vertical = 8.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            Button(
                                                onClick = {
                                                    val chosen = draftSelectedLogins
                                                    isSelectMode = false
                                                    teamScope = ManagerTeamScope.MINE
                                                    updateTeamPrefs(
                                                        filterConfigured = true,
                                                        selectedLogins = chosen,
                                                        toastMsg = "Сохранено своих: ${chosen.size}"
                                                    )
                                                },
                                                enabled = !isSavingPrefs && draftSelectedLogins.isNotEmpty(),
                                                modifier = Modifier.weight(1f),
                                                shape = RoundedCornerShape(12.dp)
                                            ) {
                                                Text("Сохранить (${draftSelectedLogins.size}) и скрыть остальных", fontSize = 12.sp)
                                            }
                                            if (teamPrefs.filterConfigured) {
                                                OutlinedButton(
                                                    onClick = {
                                                        isSelectMode = false
                                                        teamScope = ManagerTeamScope.ALL
                                                        updateTeamPrefs(
                                                            filterConfigured = false,
                                                            selectedLogins = draftSelectedLogins,
                                                            toastMsg = "Показаны все инженеры"
                                                        )
                                                    },
                                                    enabled = !isSavingPrefs,
                                                    shape = RoundedCornerShape(12.dp)
                                                ) {
                                                    Text("Всех", fontSize = 12.sp)
                                                }
                                            }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                ManagerPortalTab.GEO_HISTORY -> {
                    val isMineScope = resolvedTeamScope != ManagerTeamScope.ALL
                    val myCount = remember(engineers, teamPrefs) {
                        engineers.count { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
                    }
                    val scopedGeoEngineers = remember(engineers, teamPrefs, isMineScope) {
                        if (!isMineScope) engineers
                        else engineers.filter { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
                    }
                    val visibleGeoPoints = remember(geoPoints, teamPrefs, isMineScope) {
                        if (!isMineScope) geoPoints
                        else if (teamPrefs.selectedLogins.isEmpty()) emptyList()
                        else geoPoints.filter { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
                    }
                    val chronological = remember(visibleGeoPoints) { visibleGeoPoints.reversed() }
                    val safeIdx = if (chronological.isNotEmpty()) geoPlayIndex.coerceIn(0, chronological.lastIndex) else 0
                    val activePoint = chronological.getOrNull(safeIdx)
                    val todayStr = remember { SimpleDateFormat("dd.MM.yyyy", Locale.US).format(Date()) }
                    val yesterdayStr = remember {
                        SimpleDateFormat("dd.MM.yyyy", Locale.US).format(Date(System.currentTimeMillis() - 86_400_000L))
                    }
                    var engMenuOpen by remember { mutableStateOf(false) }
                    var geoFiltersOpen by remember { mutableStateOf(false) }
                    var geoMapExpanded by remember { mutableStateOf(false) }

                    LazyColumn(
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        item {
                            val defaultEngLabel = if (isMineScope) "Мои инженеры ($myCount)" else "Все инженеры"
                            val selLabel = scopedGeoEngineers.firstOrNull { it.login == geoFilterLogin }
                                ?.let { it.fio.ifBlank { it.login } } ?: defaultEngLabel
                            val dateLabel = geoFilterDate.ifBlank { "Все даты" }
                            val hasActiveFilter = geoFilterLogin.isNotBlank() || geoFilterDate.isNotBlank()
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                            ) {
                                Column(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                    verticalArrangement = Arrangement.spacedBy(7.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Surface(
                                            shape = RoundedCornerShape(9.dp),
                                            color = IntraColors.BackgroundIce,
                                            border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(2.dp),
                                                horizontalArrangement = Arrangement.spacedBy(2.dp)
                                            ) {
                                                GeoScopeMiniPill(
                                                    label = "Мои ($myCount)",
                                                    active = isMineScope,
                                                    onClick = {
                                                        teamScope = ManagerTeamScope.MINE
                                                        if (geoFilterLogin.isNotBlank() && !teamPrefs.selectedLogins.contains(geoFilterLogin.lowercase())) {
                                                            geoFilterLogin = ""
                                                        }
                                                        loadGeoHistory(ManagerTeamScope.MINE)
                                                    }
                                                )
                                                GeoScopeMiniPill(
                                                    label = "Все (${engineers.size})",
                                                    active = !isMineScope,
                                                    onClick = {
                                                        teamScope = ManagerTeamScope.ALL
                                                        loadGeoHistory(ManagerTeamScope.ALL)
                                                    }
                                                )
                                            }
                                        }
                                        Spacer(modifier = Modifier.weight(1f))
                                        Surface(
                                            shape = RoundedCornerShape(9.dp),
                                            color = if (geoFiltersOpen || hasActiveFilter) Color(0xFFEFF6FF) else IntraColors.BackgroundIce,
                                            border = BorderStroke(
                                                1.dp,
                                                if (geoFiltersOpen || hasActiveFilter) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                            ),
                                            modifier = Modifier.clickable { geoFiltersOpen = !geoFiltersOpen }
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Tune,
                                                    contentDescription = null,
                                                    tint = IntraColors.BrandPrimary,
                                                    modifier = Modifier.size(13.dp)
                                                )
                                                Text(
                                                    text = if (geoFiltersOpen) "Скрыть" else (if (geoFilterDate.isNotBlank()) geoFilterDate else "Фильтр"),
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IntraColors.BrandPrimary,
                                                    maxLines = 1,
                                                    softWrap = false
                                                )
                                            }
                                        }
                                    }
                                    if (geoFiltersOpen) {
                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Box(modifier = Modifier.weight(1f)) {
                                                OutlinedButton(
                                                    onClick = { engMenuOpen = true },
                                                    modifier = Modifier.fillMaxWidth().height(34.dp),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                                                    shape = RoundedCornerShape(9.dp)
                                                ) {
                                                    Text(selLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 11.5.sp)
                                                }
                                                DropdownMenu(expanded = engMenuOpen, onDismissRequest = { engMenuOpen = false }) {
                                                    DropdownMenuItem(
                                                        text = { Text(defaultEngLabel) },
                                                        onClick = {
                                                            engMenuOpen = false
                                                            geoFilterLogin = ""
                                                            loadGeoHistory()
                                                        }
                                                    )
                                                    scopedGeoEngineers.forEach { e ->
                                                        DropdownMenuItem(
                                                            text = { Text("${e.fio.ifBlank { e.login }} (${e.login})") },
                                                            onClick = {
                                                                engMenuOpen = false
                                                                geoFilterLogin = e.login
                                                                loadGeoHistory()
                                                            }
                                                        )
                                                    }
                                                }
                                            }
                                            MapStyleToggle(mapStyle = mapStyle, onStyleChange = { mapStyle = it })
                                        }

                                        Row(
                                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            FilterChipPill("Сегодня", geoFilterDate == todayStr) {
                                                geoFilterDate = todayStr
                                                loadGeoHistory()
                                            }
                                            FilterChipPill("Вчера", geoFilterDate == yesterdayStr) {
                                                geoFilterDate = yesterdayStr
                                                loadGeoHistory()
                                            }
                                            FilterChipPill("Все даты", geoFilterDate.isBlank()) {
                                                geoFilterDate = ""
                                                loadGeoHistory()
                                            }
                                            if (hasActiveFilter) {
                                                Text(
                                                    text = "($dateLabel)",
                                                    fontSize = 10.5.sp,
                                                    color = IntraColors.TextTertiary
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        item {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(if (geoMapExpanded) 380.dp else 205.dp)
                            ) {
                                Box(modifier = Modifier.fillMaxSize()) {
                                    LeafletHistoryMapWebView(
                                        points = chronological,
                                        activeIndex = safeIdx,
                                        mapStyle = mapStyle,
                                        onSelectPoint = { idx -> geoPlayIndex = idx },
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    Surface(
                                        shape = RoundedCornerShape(50),
                                        color = Color.White.copy(alpha = 0.94f),
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        shadowElevation = 2.dp,
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .padding(7.dp)
                                            .clickable { geoMapExpanded = !geoMapExpanded }
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (geoMapExpanded) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                                                contentDescription = null,
                                                tint = IntraColors.BrandPrimary,
                                                modifier = Modifier.size(13.dp)
                                            )
                                            Text(
                                                text = if (geoMapExpanded) "Свернуть" else "Вся карта",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (chronological.isNotEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                        verticalArrangement = Arrangement.spacedBy(3.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Surface(
                                                shape = RoundedCornerShape(6.dp),
                                                color = IntraColors.BrandPrimary
                                            ) {
                                                Text(
                                                    text = "${safeIdx + 1}/${chronological.size}",
                                                    color = Color.White,
                                                    fontSize = 10.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                                                )
                                            }
                                            Text(
                                                text = activePoint?.fio.orEmpty().ifBlank { activePoint?.login.orEmpty() },
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                            Text(
                                                text = activePoint?.createdText.orEmpty(),
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 11.sp,
                                                color = IntraColors.BrandPrimary,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                        if (chronological.size > 1) {
                                            CompactRouteScrubber(
                                                currentIndex = safeIdx,
                                                totalCount = chronological.size,
                                                onIndexChange = { geoPlayIndex = it }
                                            )
                                        }
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Text(
                                                text = activePoint?.address.orEmpty().ifBlank {
                                                    "${"%.5f".format(Locale.US, activePoint?.lat ?: 0.0)}, ${"%.5f".format(Locale.US, activePoint?.lon ?: 0.0)}"
                                                },
                                                fontSize = 11.sp,
                                                color = IntraColors.TextSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                            Surface(
                                                shape = RoundedCornerShape(5.dp),
                                                color = Color(0xFFF1F5F9)
                                            ) {
                                                Text(
                                                    text = activePoint?.eventType.orEmpty().ifBlank { "GPS" },
                                                    fontSize = 9.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IntraColors.TextSecondary,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (isMineScope && teamPrefs.selectedLogins.isEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(
                                        modifier = Modifier.padding(14.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally
                                    ) {
                                        Text(
                                            text = "В списке «Мои» пока нет инженеров",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IntraColors.TextPrimary,
                                            textAlign = TextAlign.Center
                                        )
                                        Text(
                                            text = "Добавьте инженеров в «Мои» на вкладке «Карта» или выберите «Все», чтобы просматривать историю GPS.",
                                            fontSize = 11.5.sp,
                                            color = IntraColors.TextSecondary,
                                            textAlign = TextAlign.Center
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(
                                                onClick = { selectedTab = ManagerPortalTab.LIVE },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                                shape = RoundedCornerShape(9.dp),
                                                modifier = Modifier.height(34.dp)
                                            ) {
                                                Text("К карте", fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                            }
                                            Button(
                                                onClick = {
                                                    teamScope = ManagerTeamScope.ALL
                                                    loadGeoHistory(ManagerTeamScope.ALL)
                                                },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                                shape = RoundedCornerShape(9.dp),
                                                colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary),
                                                modifier = Modifier.height(34.dp)
                                            ) {
                                                Text("Показать всех (${engineers.size})", fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                            }
                                        }
                                    }
                                }
                            }
                        } else if (isGeoLoading && visibleGeoPoints.isEmpty()) {
                            item {
                                Box(modifier = Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                                }
                            }
                        } else if (visibleGeoPoints.isEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        text = "Точек геолокации за выбранный период не найдено.",
                                        color = IntraColors.TextSecondary,
                                        fontSize = 12.sp,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.fillMaxWidth().padding(14.dp)
                                    )
                                }
                            }
                        } else {
                            itemsIndexed(visibleGeoPoints, key = { idx, p -> "${p.id}_$idx" }) { idx, pt ->
                                val chronoIdx = chronological.size - 1 - idx
                                val isActive = chronoIdx == safeIdx
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (isActive) Color(0xFFEFF6FF) else Color.White,
                                    border = BorderStroke(1.dp, if (isActive) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { geoPlayIndex = chronoIdx }
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                        verticalArrangement = Arrangement.spacedBy(2.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(18.dp)
                                                    .clip(CircleShape)
                                                    .background(if (isActive) IntraColors.BrandPrimary else Color(0xFFE2E8F0)),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(
                                                    text = "${chronoIdx + 1}",
                                                    fontSize = 9.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = if (isActive) Color.White else IntraColors.TextPrimary
                                                )
                                            }
                                            Text(
                                                text = pt.fio.ifBlank { pt.login },
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                            Text(
                                                text = pt.createdText,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 11.sp,
                                                color = IntraColors.BrandPrimary,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Text(
                                                text = pt.address.ifBlank { "${"%.5f".format(Locale.US, pt.lat)}, ${"%.5f".format(Locale.US, pt.lon)}" },
                                                fontSize = 11.sp,
                                                color = IntraColors.TextSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                            pt.ticketId?.let {
                                                Text(
                                                    text = "#$it",
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IntraColors.BrandPrimary,
                                                    maxLines = 1,
                                                    softWrap = false
                                                )
                                            }
                                            Surface(
                                                shape = RoundedCornerShape(4.dp),
                                                color = Color(0xFFF1F5F9)
                                            ) {
                                                Text(
                                                    text = pt.eventType.ifBlank { "GPS" },
                                                    fontSize = 9.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IntraColors.TextSecondary,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                ManagerPortalTab.ADMIN_LOGS -> {
                    if (!isAdmin) return@Column
                    var userMenuOpen by remember { mutableStateOf(false) }

                    LazyColumn(
                        contentPadding = PaddingValues(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Box(modifier = Modifier.weight(1f)) {
                                            OutlinedButton(
                                                onClick = { userMenuOpen = true },
                                                modifier = Modifier.fillMaxWidth(),
                                                shape = RoundedCornerShape(10.dp)
                                            ) {
                                                val uLabel = engineers.firstOrNull { it.login == logFilterLogin }
                                                    ?.let { it.fio.ifBlank { it.login } } ?: "Все пользователи"
                                                Text(uLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 12.sp)
                                            }
                                            DropdownMenu(expanded = userMenuOpen, onDismissRequest = { userMenuOpen = false }) {
                                                DropdownMenuItem(
                                                    text = { Text("Все пользователи") },
                                                    onClick = {
                                                        userMenuOpen = false
                                                        logFilterLogin = ""
                                                        loadAdminLogs()
                                                    }
                                                )
                                                engineers.forEach { e ->
                                                    DropdownMenuItem(
                                                        text = { Text("${e.fio.ifBlank { e.login }} (${e.login})") },
                                                        onClick = {
                                                            userMenuOpen = false
                                                            logFilterLogin = e.login
                                                            loadAdminLogs()
                                                        }
                                                    )
                                                }
                                            }
                                        }
                                        Button(
                                            onClick = { shareAdminCsv() },
                                            shape = RoundedCornerShape(10.dp),
                                            colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
                                        ) {
                                            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text("CSV", fontSize = 12.sp)
                                        }
                                    }

                                    Row(
                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        listOf("" to "Все", "error" to "ERROR", "warn" to "WARN", "info" to "INFO").forEach { (lvl, lbl) ->
                                            FilterChipPill(lbl, logFilterLevel == lvl) {
                                                logFilterLevel = lvl
                                                loadAdminLogs()
                                            }
                                        }
                                    }

                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        OutlinedTextField(
                                            value = logFilterSearch,
                                            onValueChange = { logFilterSearch = it },
                                            singleLine = true,
                                            placeholder = { Text("Поиск (TIMEOUT, HTTP 400...)", fontSize = 12.sp) },
                                            modifier = Modifier.weight(1f),
                                            shape = RoundedCornerShape(10.dp)
                                        )
                                        Button(onClick = { loadAdminLogs() }, shape = RoundedCornerShape(10.dp)) {
                                            Text("Найти", fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }

                        if (isLogsLoading && adminLogs.isEmpty()) {
                            item {
                                Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator()
                                }
                            }
                        } else if (adminLogs.isEmpty()) {
                            item {
                                Text("Записей логов не найдено.", color = IntraColors.TextSecondary, fontSize = 13.sp, modifier = Modifier.padding(16.dp))
                            }
                        } else {
                            items(adminLogs, key = { it.id }) { row ->
                                val lvl = row.level.lowercase()
                                val accent = when (lvl) {
                                    "error" -> IntraColors.ErrorRed
                                    "warn" -> IntraColors.WarningAmber
                                    else -> IntraColors.BrandPrimary
                                }
                                val expanded = expandedLogId == row.id
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, accent.copy(alpha = 0.35f)),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { expandedLogId = if (expanded) null else row.id }
                                ) {
                                    Column(
                                        modifier = Modifier.padding(10.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                                HeaderMiniPill(lvl.uppercase(), accent)
                                                Text(row.eventType, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                            }
                                            Text(row.createdText, fontSize = 11.sp, color = IntraColors.TextTertiary)
                                        }
                                        Text(
                                            text = "${row.fio.ifBlank { row.login.ifBlank { "Аноним" } }} (${row.login}) - ${row.platform} ${row.appVersion}".trim(),
                                            fontSize = 11.sp,
                                            color = IntraColors.TextSecondary
                                        )
                                        Text(row.message, fontSize = 12.sp, color = IntraColors.TextPrimary)
                                        if (expanded) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = Color(0xFF0F172A),
                                                modifier = Modifier.fillMaxWidth()
                                            ) {
                                                Text(
                                                    text = row.detailsJson,
                                                    color = Color(0xFFE2E8F0),
                                                    fontSize = 11.sp,
                                                    fontFamily = FontFamily.Monospace,
                                                    modifier = Modifier.padding(8.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CompactBottomNavItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(11.dp),
        color = if (selected) Color(0xFFE7F3FD) else Color.Transparent,
        modifier = modifier
            .height(40.dp)
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) IntraColors.BrandPrimary else IntraColors.TextSecondary,
                modifier = Modifier.size(18.dp)
            )
            Text(
                text = label,
                fontSize = 12.sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                color = if (selected) IntraColors.BrandPrimary else IntraColors.TextSecondary,
                maxLines = 1,
                softWrap = false
            )
        }
    }
}

@Composable
private fun CompactSearchInput(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = Color(0xFFF1F5F9),
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        modifier = modifier.height(36.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                imageVector = Icons.Rounded.Search,
                contentDescription = null,
                tint = IntraColors.TextTertiary,
                modifier = Modifier.size(16.dp)
            )
            Box(
                modifier = Modifier.weight(1f),
                contentAlignment = Alignment.CenterStart
            ) {
                if (value.isEmpty()) {
                    Text(
                        text = placeholder,
                        fontSize = 12.5.sp,
                        color = IntraColors.TextTertiary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                BasicTextField(
                    value = value,
                    onValueChange = onValueChange,
                    singleLine = true,
                    textStyle = TextStyle(
                        color = IntraColors.TextPrimary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Normal
                    ),
                    cursorBrush = SolidColor(IntraColors.BrandPrimary),
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (value.isNotEmpty()) {
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = "Очистить",
                    tint = IntraColors.TextSecondary,
                    modifier = Modifier
                        .size(16.dp)
                        .clickable { onValueChange("") }
                )
            }
        }
    }
}

@Composable
private fun HeaderMiniPill(text: String, bg: Color) {
    Surface(shape = RoundedCornerShape(50), color = bg) {
        Text(
            text = text,
            color = Color.White,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

@Composable
private fun FilterChipPill(label: String, selected: Boolean, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(50),
        color = if (selected) IntraColors.BrandPrimary else Color(0xFFF1F5F9),
        border = BorderStroke(1.dp, if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
        modifier = Modifier.clickable(onClick = onClick)
    ) {
        Text(
            text = label,
            color = if (selected) Color.White else IntraColors.TextSecondary,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
        )
    }
}

@Composable
private fun MapStyleToggle(mapStyle: String, onStyleChange: (String) -> Unit) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = Color(0xFFF1F5F9),
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        modifier = Modifier.height(36.dp)
    ) {
        Row(
            modifier = Modifier.padding(2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            listOf("yandex" to "Яндекс", "osm" to "OSM").forEach { (key, label) ->
                val active = mapStyle == key
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (active) IntraColors.BrandPrimary else Color.Transparent,
                    modifier = Modifier
                        .height(30.dp)
                        .clickable { onStyleChange(key) }
                ) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.padding(horizontal = 8.dp)
                    ) {
                        Text(
                            text = label,
                            color = if (active) Color.White else IntraColors.TextSecondary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EngineerListCard(
    engineer: ManagerLiveEngineer,
    selected: Boolean,
    isMine: Boolean,
    filterConfigured: Boolean,
    onClick: () -> Unit,
    onAddMine: () -> Unit,
    onHideEng: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(13.dp),
        color = if (selected) Color(0xFFF0F7FF) else Color.White,
        border = BorderStroke(1.dp, if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.Top
            ) {
                Row(
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Box(
                        modifier = Modifier
                            .padding(top = 5.dp)
                            .size(9.dp)
                            .clip(CircleShape)
                            .background(if (engineer.online) Color(0xFF16A34A) else Color(0xFF94A3B8))
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(
                            text = engineer.fio.ifBlank { engineer.login },
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.5.sp,
                            lineHeight = 17.sp,
                            color = IntraColors.TextPrimary,
                            maxLines = 2
                        )
                        Text(
                            text = "${engineer.login}${if (engineer.department.isNotBlank()) " - ${engineer.department}" else if (engineer.platform.isNotBlank()) " - ${engineer.platform}" else ""}",
                            fontSize = 11.sp,
                            color = IntraColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    if (!isMine) {
                        Surface(
                            shape = RoundedCornerShape(50),
                            color = Color(0xFFDCFCE7),
                            border = BorderStroke(1.dp, Color(0xFF16A34A)),
                            modifier = Modifier.clickable(onClick = onAddMine)
                        ) {
                            Text(
                                text = "+ Добавить",
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF15803D),
                                maxLines = 1,
                                softWrap = false,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                            )
                        }
                    } else if (filterConfigured) {
                        Surface(
                            shape = RoundedCornerShape(50),
                            color = Color(0xFFF1F5F9),
                            border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                            modifier = Modifier.clickable(onClick = onHideEng)
                        ) {
                            Text(
                                text = "Скрыть",
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF475569),
                                maxLines = 1,
                                softWrap = false,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                            )
                        }
                    }
                    Text(
                        text = engineer.lastGeoText.ifBlank { "Нет GPS" },
                        fontSize = 10.sp,
                        color = IntraColors.TextSecondary,
                        maxLines = 1,
                        softWrap = false
                    )
                }
            }
            Text(
                text = engineer.lastAddress.ifBlank {
                    if (engineer.lastLat != null && engineer.lastLon != null) {
                        "${"%.5f".format(Locale.US, engineer.lastLat)}, ${"%.5f".format(Locale.US, engineer.lastLon)}"
                    } else {
                        "Координаты ещё не переданы"
                    }
                },
                fontSize = 11.5.sp,
                color = IntraColors.TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                BadgeChip("В работе: ${engineer.inWorkCount}", Color(0xFFE0F2FE), Color(0xFF0369A1))
                if (engineer.overdueCount > 0) {
                    BadgeChip("Просрочено: ${engineer.overdueCount}", Color(0xFFFEE2E2), Color(0xFFB91C1C))
                }
                BadgeChip("Выполнено: ${engineer.completedCount}", Color(0xFFDCFCE7), Color(0xFF15803D))
            }
        }
    }
}

@Composable
private fun SelectedEngineerSheetBody(
    engineer: ManagerLiveEngineer,
    onBack: () -> Unit,
    onOpenRoute: () -> Unit
) {
    LazyColumn(
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                OutlinedButton(
                    onClick = onBack,
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Все инженеры", fontSize = 12.sp, maxLines = 1, softWrap = false)
                }
                Button(
                    onClick = onOpenRoute,
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
                ) {
                    Icon(Icons.Rounded.History, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Маршрут за день", fontSize = 12.sp, maxLines = 1, softWrap = false)
                }
            }
        }
        item {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = IntraColors.BackgroundIce,
                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(9.dp)
                                    .clip(CircleShape)
                                    .background(if (engineer.online) Color(0xFF16A34A) else Color(0xFF94A3B8))
                            )
                            Text(
                                if (engineer.online) "Онлайн на линии" else "Офлайн",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                        Text(
                            engineer.lastGeoText.ifBlank { "Нет GPS" },
                            fontSize = 11.sp,
                            color = IntraColors.TextSecondary,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                    Text(engineer.lastAddress.ifBlank { "Адрес не определён" }, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (engineer.lastLat != null && engineer.lastLon != null) {
                            Text(
                                "GPS: ${"%.5f".format(Locale.US, engineer.lastLat)}, ${"%.5f".format(Locale.US, engineer.lastLon)}",
                                fontSize = 11.sp,
                                color = IntraColors.TextSecondary,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                        engineer.lastAccuracy?.let {
                            Text(
                                "Точность: ±${it.toInt()} м",
                                fontSize = 11.sp,
                                color = IntraColors.TextSecondary,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                }
            }
        }
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Заявки инженера (${engineer.tickets.size})", fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, softWrap = false)
                Text("Только просмотр", fontSize = 11.sp, color = IntraColors.TextTertiary, maxLines = 1, softWrap = false)
            }
        }
        if (engineer.tickets.isEmpty()) {
            item {
                Text("Активных заявок в снимке нет.", fontSize = 12.sp, color = IntraColors.TextSecondary)
            }
        } else {
            items(engineer.tickets, key = { it.id }) { t ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (t.isOverdue) Color(0xFFFEF2F2) else Color.White,
                    border = BorderStroke(1.dp, if (t.isOverdue) IntraColors.ErrorRed.copy(alpha = 0.45f) else IntraColors.SubtleBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("#${t.id}", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = IntraColors.BrandPrimary, maxLines = 1, softWrap = false)
                            BadgeChip(t.statusName.ifBlank { t.bucket }, Color(0xFFEFF6FF), Color(0xFF1D4ED8))
                        }
                        Text(t.name.ifBlank { "Без названия" }, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        if (t.deadlineText.isNotBlank()) {
                            Text(
                                text = "Срок: ${t.deadlineText}",
                                fontSize = 11.sp,
                                fontWeight = if (t.isOverdue) FontWeight.Bold else FontWeight.Normal,
                                color = if (t.isOverdue) IntraColors.ErrorRed else IntraColors.TextSecondary
                            )
                        }
                        if (t.address.isNotBlank()) {
                            Text(t.address, fontSize = 11.sp, color = IntraColors.TextSecondary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BadgeChip(text: String, bg: Color, fg: Color) {
    Surface(shape = RoundedCornerShape(50), color = bg) {
        Text(
            text = text,
            color = fg,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
        )
    }
}

private const val MANAGER_MAP_BASE_URL = "https://intraservice-mobile.lantaservice.ru/manager_map/"

private fun buildCleanMobileUserAgent(rawUa: String?): String {
    val cleaned = rawUa.orEmpty()
        .replace("; wv)", ")")
        .replace("Version/4.0 ", "")
        .trim()
    return cleaned.ifBlank {
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    }
}

private fun escapeForJsEval(json: String): String {
    return json
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
}

@SuppressLint("SetJavaScriptEnabled")
private fun createConfiguredMapWebView(
    ctx: Context,
    jsBridge: Any,
    onPageReady: (WebView?) -> Unit
): WebView {
    return WebView(ctx).apply {
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        setBackgroundColor(0xFFDCE8F5.toInt())
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.userAgentString = buildCleanMobileUserAgent(settings.userAgentString)
        addJavascriptInterface(jsBridge, "AndroidMapBridge")
        webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url?.toString().orEmpty()
                if (url.startsWith(MANAGER_MAP_BASE_URL)) {
                    val fileName = url.removePrefix(MANAGER_MAP_BASE_URL).substringBefore('?').substringBefore('#')
                    if (fileName == "leaflet.css" || fileName == "leaflet.js") {
                        val mime = if (fileName.endsWith(".css")) "text/css" else "application/javascript"
                        return runCatching {
                            WebResourceResponse(mime, "UTF-8", ctx.assets.open("manager_map/$fileName"))
                        }.getOrNull()
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                onPageReady(view)
            }
        }
        val html = runCatching {
            ctx.assets.open("manager_map/map.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        if (html.isNotBlank()) {
            loadDataWithBaseURL(MANAGER_MAP_BASE_URL, html, "text/html", "UTF-8", null)
        } else {
            loadUrl("file:///android_asset/manager_map/map.html")
        }
    }
}

@Composable
private fun LeafletLiveMapWebView(
    engineers: List<ManagerLiveEngineer>,
    selectedLogin: String?,
    mapStyle: String,
    fitTrigger: Int,
    layoutKey: String,
    onSelectEngineer: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val pageReady = remember { mutableStateOf(false) }

    val markers = remember(engineers) {
        engineers.mapNotNull { e ->
            val lat = e.lastLat ?: return@mapNotNull null
            val lon = e.lastLon ?: return@mapNotNull null
            if (!lat.isFinite() || !lon.isFinite()) return@mapNotNull null
            if (kotlin.math.abs(lat) < 0.0001 && kotlin.math.abs(lon) < 0.0001) return@mapNotNull null
            MapEngineerMarkerDto(
                login = e.login,
                fio = e.fio,
                online = e.online,
                lastLat = lat,
                lastLon = lon,
                inWorkCount = e.inWorkCount,
                overdueCount = e.overdueCount
            )
        }
    }

    fun pushData(wv: WebView?) {
        if (wv == null || !pageReady.value) return
        val payloadJson = escapeForJsEval(mapBridgeJson.encodeToString(markers))
        val selJson = escapeForJsEval(mapBridgeJson.encodeToString(selectedLogin.orEmpty()))
        val styleJson = escapeForJsEval(mapBridgeJson.encodeToString(mapStyle))
        wv.evaluateJavascript("window.renderLiveMap && window.renderLiveMap($payloadJson, $selJson, $styleJson);", null)
    }

    LaunchedEffect(markers, selectedLogin, mapStyle, pageReady.value) {
        pushData(webViewRef.value)
    }

    LaunchedEffect(layoutKey, pageReady.value) {
        if (pageReady.value) {
            webViewRef.value?.evaluateJavascript("window.invalidateMapSize && window.invalidateMapSize();", null)
        }
    }

    LaunchedEffect(fitTrigger) {
        if (fitTrigger > 0 && pageReady.value) {
            webViewRef.value?.evaluateJavascript("window.fitLiveBounds && window.fitLiveBounds();", null)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewRef.value?.let { wv ->
                wv.onPause()
                wv.destroy()
            }
            webViewRef.value = null
        }
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            createConfiguredMapWebView(
                ctx = ctx,
                jsBridge = object {
                    @JavascriptInterface
                    fun onEngineerSelected(login: String) {
                        webViewRef.value?.post { onSelectEngineer(login) }
                    }
                },
                onPageReady = { view ->
                    pageReady.value = true
                    pushData(view)
                }
            ).also { webViewRef.value = it }
        }
    )
}

@Composable
private fun GeoScopeMiniPill(
    label: String,
    active: Boolean,
    onClick: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(7.dp),
        color = if (active) IntraColors.BrandPrimary else Color.Transparent,
        modifier = Modifier.clickable(onClick = onClick)
    ) {
        Text(
            text = label,
            color = if (active) Color.White else IntraColors.TextSecondary,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}

@Composable
private fun CompactRouteScrubber(
    currentIndex: Int,
    totalCount: Int,
    onIndexChange: (Int) -> Unit
) {
    val maxIdx = (totalCount - 1).coerceAtLeast(1)
    val safeIdx = currentIndex.coerceIn(0, maxIdx)
    val fraction = safeIdx.toFloat() / maxIdx.toFloat()
    var trackWidthPx by remember { mutableIntStateOf(1) }
    val density = LocalDensity.current
    val thumbPx = with(density) { 14.dp.toPx() }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Surface(
            shape = CircleShape,
            color = if (safeIdx > 0) Color(0xFFEFF6FF) else Color(0xFFF1F5F9),
            modifier = Modifier
                .size(24.dp)
                .clip(CircleShape)
                .clickable(enabled = safeIdx > 0) { onIndexChange((safeIdx - 1).coerceAtLeast(0)) }
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = Icons.Rounded.ChevronLeft,
                    contentDescription = "Назад",
                    tint = if (safeIdx > 0) IntraColors.BrandPrimary else IntraColors.TextTertiary,
                    modifier = Modifier.size(16.dp)
                )
            }
        }
        Box(
            modifier = Modifier
                .weight(1f)
                .height(26.dp)
                .onSizeChanged { sz -> trackWidthPx = sz.width.coerceAtLeast(1) }
                .pointerInput(maxIdx, trackWidthPx) {
                    detectTapGestures { pos ->
                        val ratio = (pos.x / trackWidthPx.toFloat()).coerceIn(0f, 1f)
                        onIndexChange((ratio * maxIdx).roundToInt().coerceIn(0, maxIdx))
                    }
                }
                .pointerInput(maxIdx, trackWidthPx) {
                    detectHorizontalDragGestures { change, _ ->
                        change.consume()
                        val ratio = (change.position.x / trackWidthPx.toFloat()).coerceIn(0f, 1f)
                        onIndexChange((ratio * maxIdx).roundToInt().coerceIn(0, maxIdx))
                    }
                },
            contentAlignment = Alignment.CenterStart
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(Color(0xFFDDE7F3))
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction.coerceIn(0.02f, 1f))
                    .height(4.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(IntraColors.BrandPrimary)
            )
            val usablePx = (trackWidthPx - thumbPx).coerceAtLeast(0f)
            Box(
                modifier = Modifier
                    .offset { IntOffset((usablePx * fraction).roundToInt(), 0) }
                    .size(14.dp)
                    .clip(CircleShape)
                    .background(IntraColors.BrandPrimary)
                    .padding(2.dp)
                    .clip(CircleShape)
                    .background(Color.White)
            )
        }
        Surface(
            shape = CircleShape,
            color = if (safeIdx < maxIdx) Color(0xFFEFF6FF) else Color(0xFFF1F5F9),
            modifier = Modifier
                .size(24.dp)
                .clip(CircleShape)
                .clickable(enabled = safeIdx < maxIdx) { onIndexChange((safeIdx + 1).coerceAtMost(maxIdx)) }
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = "Вперёд",
                    tint = if (safeIdx < maxIdx) IntraColors.BrandPrimary else IntraColors.TextTertiary,
                    modifier = Modifier.size(16.dp)
                )
            }
        }
    }
}

@Composable
private fun LeafletHistoryMapWebView(
    points: List<ManagerGeoPoint>,
    activeIndex: Int,
    mapStyle: String,
    onSelectPoint: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val pageReady = remember { mutableStateOf(false) }

    fun pushData(wv: WebView?) {
        if (wv == null || !pageReady.value) return
        val payloadJson = escapeForJsEval(mapBridgeJson.encodeToString(points))
        val styleJson = escapeForJsEval(mapBridgeJson.encodeToString(mapStyle))
        wv.evaluateJavascript("window.renderHistoryMap && window.renderHistoryMap($payloadJson, $activeIndex, $styleJson);", null)
    }

    LaunchedEffect(points, activeIndex, mapStyle, pageReady.value) {
        pushData(webViewRef.value)
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewRef.value?.let { wv ->
                wv.onPause()
                wv.destroy()
            }
            webViewRef.value = null
        }
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            createConfiguredMapWebView(
                ctx = ctx,
                jsBridge = object {
                    @JavascriptInterface
                    fun onHistoryPointSelected(index: Int) {
                        webViewRef.value?.post { onSelectPoint(index) }
                    }
                },
                onPageReady = { view ->
                    pageReady.value = true
                    pushData(view)
                }
            ).also { webViewRef.value = it }
        }
    )
}
