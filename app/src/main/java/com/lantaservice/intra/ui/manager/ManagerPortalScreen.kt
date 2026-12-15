package com.lantaservice.intra.ui.manager

import android.annotation.SuppressLint
import android.content.Intent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ExitToApp
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerTeamPrefs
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
    var isSheetExpanded by remember { mutableStateOf(false) }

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

    fun loadGeoHistory() {
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) return
        scope.launch {
            isGeoLoading = true
            liveError = null
            runCatching {
                repository.portalClient.fetchGeoHistory(
                    baseUrl = portalBaseUrl,
                    token = portalToken,
                    login = geoFilterLogin,
                    date = geoFilterDate,
                    limit = 500
                )
            }.onSuccess { list ->
                geoPoints = list
                geoPlayIndex = if (list.isNotEmpty()) list.size - 1 else 0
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

    val onlineCount = engineers.count { it.online }
    val overdueTotal = engineers.sumOf { it.overdueCount }

    Scaffold(
        containerColor = IntraColors.BackgroundIce,
        topBar = {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.horizontalGradient(
                            listOf(IntraColors.BrandPrimary, Color(0xFF1584C8))
                        )
                    )
                    .statusBarsPadding()
                    .padding(horizontal = 14.dp, vertical = 10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Отдел менеджера",
                            color = Color.White,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = session.displayName.ifBlank { session.login },
                            color = Color.White.copy(alpha = 0.88f),
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            HeaderMiniPill("Онлайн: $onlineCount / ${engineers.size}", Color.White.copy(alpha = 0.2f))
                            if (overdueTotal > 0) {
                                HeaderMiniPill("Просрочено: $overdueTotal", IntraColors.ErrorRed.copy(alpha = 0.88f))
                            }
                            if (lastUpdatedText.isNotEmpty()) {
                                HeaderMiniPill(lastUpdatedText, Color.White.copy(alpha = 0.16f))
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        if (session.isManagerRole) {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = Color.White.copy(alpha = 0.22f),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.3f)),
                                modifier = Modifier.clickable(enabled = !isSwitchingToEngineer) {
                                    isSwitchingToEngineer = true
                                    onSwitchToEngineerMode()
                                    isSwitchingToEngineer = false
                                }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Build,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Text(
                                        text = "Режим инженера",
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                        IconButton(onClick = {
                            when (selectedTab) {
                                ManagerPortalTab.LIVE -> loadLive(silent = false)
                                ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
                                ManagerPortalTab.ADMIN_LOGS -> loadAdminLogs()
                            }
                        }) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Обновить", tint = Color.White)
                        }
                        IconButton(onClick = { showLogoutDialog = true }) {
                            Icon(Icons.AutoMirrored.Rounded.ExitToApp, contentDescription = "Выйти", tint = Color.White)
                        }
                    }
                }
            }
        },
        bottomBar = {
            NavigationBar(
                containerColor = Color.White,
                modifier = Modifier.navigationBarsPadding()
            ) {
                NavigationBarItem(
                    selected = selectedTab == ManagerPortalTab.LIVE,
                    onClick = { selectedTab = ManagerPortalTab.LIVE },
                    icon = { Icon(Icons.Rounded.Map, contentDescription = null) },
                    label = { Text("Карта", fontSize = 11.sp) }
                )
                NavigationBarItem(
                    selected = selectedTab == ManagerPortalTab.GEO_HISTORY,
                    onClick = { selectedTab = ManagerPortalTab.GEO_HISTORY },
                    icon = { Icon(Icons.Rounded.History, contentDescription = null) },
                    label = { Text("История GPS", fontSize = 11.sp) }
                )
                if (isAdmin) {
                    NavigationBarItem(
                        selected = selectedTab == ManagerPortalTab.ADMIN_LOGS,
                        onClick = { selectedTab = ManagerPortalTab.ADMIN_LOGS },
                        icon = { Icon(Icons.Rounded.Terminal, contentDescription = null) },
                        label = { Text("Логи", fontSize = 11.sp) }
                    )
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
                            .padding(horizontal = 12.dp, vertical = 8.dp),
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
                            Text("Повторить", color = IntraColors.ErrorRed, fontSize = 12.sp)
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
                    val scopedBase = remember(engineers, activeScope, selectedSet, teamPrefs.filterConfigured, isSelectMode) {
                        when {
                            isSelectMode || activeScope == ManagerTeamScope.ALL -> engineers
                            activeScope == ManagerTeamScope.MINE -> {
                                if (!teamPrefs.filterConfigured && selectedSet.isEmpty()) engineers
                                else engineers.filter { selectedSet.contains(it.login.lowercase()) }
                            }
                            else -> engineers.filter { !selectedSet.contains(it.login.lowercase()) }
                        }
                    }
                    val mapBase = remember(engineers, activeScope, selectedSet, teamPrefs.filterConfigured) {
                        if (teamPrefs.filterConfigured && activeScope != ManagerTeamScope.ALL) {
                            engineers.filter { selectedSet.contains(it.login.lowercase()) }
                        } else {
                            engineers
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

                    Column(modifier = Modifier.fillMaxSize()) {
                        // Top search & chips bar
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color.White)
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedTextField(
                                    value = liveSearch,
                                    onValueChange = { liveSearch = it },
                                    singleLine = true,
                                    placeholder = { Text("ФИО, логин, отдел, адрес...", fontSize = 13.sp) },
                                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                                    trailingIcon = if (liveSearch.isNotEmpty()) {
                                        {
                                            IconButton(onClick = { liveSearch = "" }) {
                                                Icon(Icons.Rounded.Close, contentDescription = "Очистить", modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    } else null,
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(12.dp)
                                )
                                MapStyleToggle(mapStyle = mapStyle, onStyleChange = { mapStyle = it })
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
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

                        // Map Pane
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(if (isSheetExpanded || isSelectMode) 0.25f else 0.44f)
                        ) {
                            LeafletLiveMapWebView(
                                engineers = mapEngineers,
                                selectedLogin = selectedEngineerLogin,
                                mapStyle = mapStyle,
                                onSelectEngineer = { login ->
                                    isSelectMode = false
                                    selectedEngineerLogin = login
                                },
                                modifier = Modifier.fillMaxSize()
                            )
                        }

                        // Bottom Sheet Panel
                        Surface(
                            shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                            color = Color.White,
                            shadowElevation = 8.dp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(if (isSheetExpanded || isSelectMode) 0.75f else 0.56f)
                        ) {
                            Column(modifier = Modifier.fillMaxSize()) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { isSheetExpanded = !isSheetExpanded }
                                        .padding(horizontal = 14.dp, vertical = 8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .width(38.dp)
                                            .height(4.dp)
                                            .clip(CircleShape)
                                            .background(Color(0xFFCBD5E1))
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = selectedEngineer?.let { it.fio.ifBlank { it.login } }
                                                ?: if (isSelectMode) "Выбор своих (${draftSelectedLogins.size})" else "Инженеры (${filtered.size})",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            color = IntraColors.TextPrimary
                                        )
                                        Text(
                                            text = if (isSheetExpanded) "Свернуть" else "Развернуть",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = IntraColors.BrandPrimary
                                        )
                                    }
                                }

                                if (selectedEngineer == null) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .background(Color(0xFFF8FAFC))
                                            .padding(horizontal = 12.dp, vertical = 6.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            listOf(
                                                ManagerTeamScope.MINE to "Мои ($myCount)",
                                                ManagerTeamScope.HIDDEN to "Скрытые ($hiddenCount)",
                                                ManagerTeamScope.ALL to "Все (${engineers.size})"
                                            ).forEach { (sc, title) ->
                                                val isSel = !isSelectMode && activeScope == sc
                                                Surface(
                                                    shape = RoundedCornerShape(10.dp),
                                                    color = if (isSel) IntraColors.BrandPrimary else Color.White,
                                                    border = BorderStroke(1.dp, if (isSel) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .clickable {
                                                            isSelectMode = false
                                                            teamScope = sc
                                                        }
                                                ) {
                                                    Text(
                                                        text = title,
                                                        fontSize = 11.5.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (isSel) Color.White else IntraColors.TextSecondary,
                                                        maxLines = 1,
                                                        modifier = Modifier.padding(vertical = 6.dp, horizontal = 6.dp)
                                                    )
                                                }
                                            }
                                        }
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            OutlinedButton(
                                                onClick = {
                                                    if (!isSelectMode) {
                                                        draftSelectedLogins = selectedSet
                                                        isSelectMode = true
                                                        isSheetExpanded = true
                                                    } else {
                                                        isSelectMode = false
                                                    }
                                                },
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .height(34.dp),
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                shape = RoundedCornerShape(10.dp)
                                            ) {
                                                Text(
                                                    text = if (isSelectMode) "Отмена выбора" else "Отметить своих",
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }
                                            if (canSyncDirectory) {
                                                OutlinedButton(
                                                    onClick = { syncDirectoryNow() },
                                                    enabled = !isSyncingDir,
                                                    modifier = Modifier.height(34.dp),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                    shape = RoundedCornerShape(10.dp)
                                                ) {
                                                    Text(
                                                        text = if (isSyncingDir) "Синхр..." else "Из Интры",
                                                        fontSize = 12.sp
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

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
                                            .padding(20.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = if (activeScope == ManagerTeamScope.MINE && engineers.isNotEmpty()) {
                                                "Отметьте своих инженеров кнопкой «Отметить своих» или добавьте из вкладки «Скрытые»."
                                            } else {
                                                "Инженеры по выбранному фильтру не найдены."
                                            },
                                            fontSize = 13.sp,
                                            color = IntraColors.TextSecondary
                                        )
                                    }
                                } else {
                                    LazyColumn(
                                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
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
                                                            Text(eng.fio.ifBlank { eng.login }, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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

                ManagerPortalTab.GEO_HISTORY -> {
                    val chronological = remember(geoPoints) { geoPoints.reversed() }
                    val safeIdx = if (chronological.isNotEmpty()) geoPlayIndex.coerceIn(0, chronological.lastIndex) else 0
                    val activePoint = chronological.getOrNull(safeIdx)
                    val todayStr = remember { SimpleDateFormat("dd.MM.yyyy", Locale.US).format(Date()) }
                    val yesterdayStr = remember {
                        SimpleDateFormat("dd.MM.yyyy", Locale.US).format(Date(System.currentTimeMillis() - 86_400_000L))
                    }
                    var engMenuOpen by remember { mutableStateOf(false) }
                    var geoFiltersOpen by remember { mutableStateOf(false) }

                    LazyColumn(
                        contentPadding = PaddingValues(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        item {
                            val selLabel = engineers.firstOrNull { it.login == geoFilterLogin }
                                ?.let { it.fio.ifBlank { it.login } } ?: "Все инженеры"
                            val dateLabel = geoFilterDate.ifBlank { "Все даты" }
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { geoFiltersOpen = !geoFiltersOpen },
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(
                                            text = "Фильтр: $selLabel - $dateLabel",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = IntraColors.TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Text(
                                            text = if (geoFiltersOpen) "Скрыть" else "Изменить",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IntraColors.BrandPrimary
                                        )
                                    }
                                    if (geoFiltersOpen) {
                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Box(modifier = Modifier.weight(1f)) {
                                                OutlinedButton(
                                                    onClick = { engMenuOpen = true },
                                                    modifier = Modifier.fillMaxWidth(),
                                                    shape = RoundedCornerShape(10.dp)
                                                ) {
                                                    Text(selLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 12.sp)
                                                }
                                                DropdownMenu(expanded = engMenuOpen, onDismissRequest = { engMenuOpen = false }) {
                                                    DropdownMenuItem(
                                                        text = { Text("Все инженеры") },
                                                        onClick = {
                                                            engMenuOpen = false
                                                            geoFilterLogin = ""
                                                            loadGeoHistory()
                                                        }
                                                    )
                                                    engineers.forEach { e ->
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
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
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
                                        }
                                    }
                                }
                            }
                        }

                        item {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(330.dp)
                            ) {
                                LeafletHistoryMapWebView(
                                    points = chronological,
                                    activeIndex = safeIdx,
                                    mapStyle = mapStyle,
                                    onSelectPoint = { idx -> geoPlayIndex = idx },
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                        }

                        if (chronological.isNotEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder)
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text("Точка ${safeIdx + 1} из ${chronological.size}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                            Text(activePoint?.createdText.orEmpty(), fontWeight = FontWeight.Bold, fontSize = 13.sp, color = IntraColors.BrandPrimary)
                                        }
                                        if (chronological.size > 1) {
                                            Slider(
                                                value = safeIdx.toFloat(),
                                                onValueChange = { geoPlayIndex = it.toInt() },
                                                valueRange = 0f..chronological.lastIndex.toFloat()
                                            )
                                        }
                                        Text(
                                            text = "${activePoint?.fio.orEmpty().ifBlank { activePoint?.login.orEmpty() }} - ${activePoint?.eventType.orEmpty().ifBlank { "GPS" }}",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                        Text(
                                            text = activePoint?.address.orEmpty().ifBlank {
                                                "${"%.5f".format(Locale.US, activePoint?.lat ?: 0.0)}, ${"%.5f".format(Locale.US, activePoint?.lon ?: 0.0)}"
                                            },
                                            fontSize = 12.sp,
                                            color = IntraColors.TextSecondary
                                        )
                                    }
                                }
                            }
                        }

                        if (isGeoLoading && geoPoints.isEmpty()) {
                            item {
                                Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator()
                                }
                            }
                        } else if (geoPoints.isEmpty()) {
                            item {
                                Text(
                                    text = "Точек геолокации за выбранный период не найдено.",
                                    color = IntraColors.TextSecondary,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(16.dp)
                                )
                            }
                        } else {
                            itemsIndexed(geoPoints, key = { idx, p -> "${p.id}_$idx" }) { idx, pt ->
                                val chronoIdx = chronological.size - 1 - idx
                                val isActive = chronoIdx == safeIdx
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = if (isActive) Color(0xFFEFF6FF) else Color.White,
                                    border = BorderStroke(1.dp, if (isActive) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { geoPlayIndex = chronoIdx }
                                ) {
                                    Column(
                                        modifier = Modifier.padding(10.dp),
                                        verticalArrangement = Arrangement.spacedBy(3.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text(pt.createdText, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = IntraColors.BrandPrimary)
                                            Text(pt.eventType.ifBlank { "GPS" }, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = IntraColors.TextSecondary)
                                        }
                                        Text(
                                            text = pt.fio.ifBlank { pt.login },
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                        Text(
                                            text = pt.address.ifBlank { "${"%.5f".format(Locale.US, pt.lat)}, ${"%.5f".format(Locale.US, pt.lon)}" },
                                            fontSize = 12.sp,
                                            color = IntraColors.TextSecondary
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            Text("${"%.5f".format(Locale.US, pt.lat)}, ${"%.5f".format(Locale.US, pt.lon)}", fontSize = 11.sp, color = IntraColors.TextTertiary)
                                            pt.accuracy?.let { Text("±${it.toInt()} м", fontSize = 11.sp, color = IntraColors.TextTertiary) }
                                            pt.ticketId?.let { Text("Заявка #$it", fontSize = 11.sp, color = IntraColors.BrandPrimary) }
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
private fun HeaderMiniPill(text: String, bg: Color) {
    Surface(shape = RoundedCornerShape(50), color = bg) {
        Text(
            text = text,
            color = Color.White,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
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
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
        )
    }
}

@Composable
private fun MapStyleToggle(mapStyle: String, onStyleChange: (String) -> Unit) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = Color(0xFFF1F5F9),
        border = BorderStroke(1.dp, IntraColors.SubtleBorder)
    ) {
        Row(modifier = Modifier.padding(2.dp)) {
            listOf("yandex" to "Яндекс", "osm" to "OSM").forEach { (key, label) ->
                val active = mapStyle == key
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (active) IntraColors.BrandPrimary else Color.Transparent,
                    modifier = Modifier.clickable { onStyleChange(key) }
                ) {
                    Text(
                        text = label,
                        color = if (active) Color.White else IntraColors.TextSecondary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
                    )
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
        shape = RoundedCornerShape(14.dp),
        color = if (selected) Color(0xFFF0F7FF) else Color.White,
        border = BorderStroke(1.dp, if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(11.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(if (engineer.online) Color(0xFF16A34A) else Color(0xFF94A3B8))
                    )
                    Column {
                        Text(
                            text = engineer.fio.ifBlank { engineer.login },
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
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
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                            )
                        }
                    }
                    Text(
                        text = engineer.lastGeoText.ifBlank { "Нет GPS" },
                        fontSize = 10.5.sp,
                        color = IntraColors.TextSecondary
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
                fontSize = 12.sp,
                color = IntraColors.TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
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
                OutlinedButton(onClick = onBack, shape = RoundedCornerShape(10.dp)) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Все инженеры", fontSize = 12.sp)
                }
                Button(
                    onClick = onOpenRoute,
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
                ) {
                    Icon(Icons.Rounded.History, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Маршрут за день", fontSize = 12.sp)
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
                            Text(if (engineer.online) "Онлайн на линии" else "Офлайн", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                        Text(engineer.lastGeoText.ifBlank { "Нет GPS" }, fontSize = 11.sp, color = IntraColors.TextSecondary)
                    }
                    Text(engineer.lastAddress.ifBlank { "Адрес не определён" }, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (engineer.lastLat != null && engineer.lastLon != null) {
                            Text(
                                "GPS: ${"%.5f".format(Locale.US, engineer.lastLat)}, ${"%.5f".format(Locale.US, engineer.lastLon)}",
                                fontSize = 11.sp,
                                color = IntraColors.TextSecondary
                            )
                        }
                        engineer.lastAccuracy?.let {
                            Text("Точность: ±${it.toInt()} м", fontSize = 11.sp, color = IntraColors.TextSecondary)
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
                Text("Заявки инженера (${engineer.tickets.size})", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text("Только просмотр", fontSize = 11.sp, color = IntraColors.TextTertiary)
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
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("#${t.id}", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = IntraColors.BrandPrimary)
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
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun LeafletLiveMapWebView(
    engineers: List<ManagerLiveEngineer>,
    selectedLogin: String?,
    mapStyle: String,
    onSelectEngineer: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val pageReady = remember { mutableStateOf(false) }

    fun pushData(wv: WebView?) {
        if (wv == null || !pageReady.value) return
        val payloadJson = mapBridgeJson.encodeToString(engineers)
        val selJson = mapBridgeJson.encodeToString(selectedLogin.orEmpty())
        val styleJson = mapBridgeJson.encodeToString(mapStyle)
        wv.evaluateJavascript("window.renderLiveMap($payloadJson, $selJson, $styleJson);", null)
    }

    LaunchedEffect(engineers, selectedLogin, mapStyle, pageReady.value) {
        pushData(webViewRef.value)
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = true
                addJavascriptInterface(
                    object {
                        @JavascriptInterface
                        fun onEngineerSelected(login: String) {
                            post { onSelectEngineer(login) }
                        }
                    },
                    "AndroidMapBridge"
                )
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView?, url: String?) {
                        pageReady.value = true
                        pushData(view)
                    }
                }
                loadUrl("file:///android_asset/manager_map/map.html")
                webViewRef.value = this
            }
        }
    )
}

@SuppressLint("SetJavaScriptEnabled")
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
        val payloadJson = mapBridgeJson.encodeToString(points)
        val styleJson = mapBridgeJson.encodeToString(mapStyle)
        wv.evaluateJavascript("window.renderHistoryMap($payloadJson, $activeIndex, $styleJson);", null)
    }

    LaunchedEffect(points, activeIndex, mapStyle, pageReady.value) {
        pushData(webViewRef.value)
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = true
                addJavascriptInterface(
                    object {
                        @JavascriptInterface
                        fun onHistoryPointSelected(index: Int) {
                            post { onSelectPoint(index) }
                        }
                    },
                    "AndroidMapBridge"
                )
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView?, url: String?) {
                        pageReady.value = true
                        pushData(view)
                    }
                }
                loadUrl("file:///android_asset/manager_map/map.html")
                webViewRef.value = this
            }
        }
    )
}
