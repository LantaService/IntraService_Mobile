package com.lantaservice.intra.ui.manager

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.view.View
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
import androidx.compose.material.icons.rounded.Settings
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
import androidx.compose.material3.minimumInteractiveComponentSize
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
import androidx.compose.ui.draw.alpha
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
import androidx.compose.ui.zIndex
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlin.math.roundToInt
import androidx.core.content.FileProvider
import com.lantaservice.intra.data.model.AdminDiagnosticLog
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.MapEngineerMarkerDto
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.model.managerPortalViewModelKey
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.HyperionBadgeChip
import com.lantaservice.intra.ui.components.HyperionFilterChip
import com.lantaservice.intra.ui.components.HyperionHeaderPill
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.IntraJson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import java.io.File
import java.util.Locale

@Composable
fun ManagerPortalScreen(
    session: UserSession,
    repository: IntraRepository,
    themeMode: String = StormThemeRegistry.DEFAULT_THEME_ID,
    onThemeModeChange: (String) -> Unit = {},
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    onAccentHexChange: (String) -> Unit = {},
    hasAvailableUpdate: Boolean = false,
    onOpenUpdateDialog: () -> Unit = {},
    onCheckUpdate: () -> Unit = {},
    onSwitchToEngineerMode: (onComplete: () -> Unit) -> Unit,
    onLogout: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val isAdmin = session.isAdminRole
    val portalBaseUrl = session.portalBaseUrl.orEmpty().ifBlank { repository.getPortalBaseUrl() }
    val portalToken = session.portalToken.orEmpty()

    val portalViewModel: ManagerPortalViewModel = viewModel(
        key = managerPortalViewModelKey(session),
        factory = ManagerPortalViewModel.Factory(
            repository = repository,
            portalBaseUrl = portalBaseUrl,
            portalToken = portalToken,
            isAdmin = isAdmin
        )
    )
    val uiState by portalViewModel.uiState.collectAsStateWithLifecycle()

    val selectedTab = uiState.selectedTab
    val mapStyle = uiState.mapStyle
    val paneMode = uiState.paneMode
    val fitMapTrigger = uiState.fitMapTrigger
    val engineers = uiState.engineers
    val teamPrefs = uiState.teamPrefs
    val canSyncDirectory = uiState.canSyncDirectory
    val teamScope = uiState.teamScope
    val isSelectMode = uiState.isSelectMode
    val draftSelectedLogins = uiState.draftSelectedLogins
    val isSavingPrefs = uiState.isSavingPrefs
    val isSyncingDir = uiState.isSyncingDir
    val isLiveLoading = uiState.isLiveLoading
    val liveError = uiState.liveError
    val liveSearch = uiState.liveSearch
    val liveChip = uiState.liveChip
    val selectedEngineerLogin = uiState.selectedEngineerLogin
    val lastUpdatedText = uiState.lastUpdatedText
    val geoPoints = uiState.geoPoints
    val geoFilterLogin = uiState.geoFilterLogin
    val geoSearchQuery = uiState.geoSearchQuery
    val geoFilterDate = uiState.geoFilterDate
    val geoPlayIndex = uiState.geoPlayIndex
    val isGeoLoading = uiState.isGeoLoading
    val geoMapExpanded = uiState.geoMapExpanded
    val adminLogs = uiState.adminLogs
    val logFilterLogin = uiState.logFilterLogin
    val logFilterLevel = uiState.logFilterLevel
    val logFilterSearch = uiState.logFilterSearch
    val logFilterDate = uiState.logFilterDate
    val isLogsLoading = uiState.isLogsLoading
    val expandedLogId = uiState.expandedLogId

    var showLogoutDialog by remember { mutableStateOf(false) }
    var showSettingsDialog by remember { mutableStateOf(false) }
    var isSwitchingToEngineer by remember { mutableStateOf(false) }

    fun handleUnauthorized(err: Throwable) {
        if (err is PortalAuthRejectedException && err.httpCode == 401) {
            Toast.makeText(context, "Сессия менеджера истекла. Войдите повторно.", Toast.LENGTH_LONG).show()
            repository.forceLogoutToLogin("Сессия менеджера истекла. Войдите повторно.")
        }
    }

    fun loadLive(silent: Boolean = false) {
        portalViewModel.loadLive(silent = silent, onUnauthorized = ::handleUnauthorized)
    }

    fun updateTeamPrefs(
        filterConfigured: Boolean? = null,
        selectedLogins: Set<String>? = null,
        addLogins: List<String>? = null,
        removeLogins: List<String>? = null,
        toastMsg: String = ""
    ) {
        portalViewModel.updateTeamPrefs(
            filterConfigured = filterConfigured,
            selectedLogins = selectedLogins,
            addLogins = addLogins,
            removeLogins = removeLogins,
            onResult = { ok, errMsg ->
                if (ok) {
                    if (toastMsg.isNotBlank()) Toast.makeText(context, toastMsg, Toast.LENGTH_SHORT).show()
                } else {
                    Toast.makeText(context, errMsg ?: "Ошибка сохранения списка", Toast.LENGTH_SHORT).show()
                }
            },
            onUnauthorized = ::handleUnauthorized
        )
    }

    fun syncDirectoryNow() {
        portalViewModel.syncDirectoryNow(
            onResult = { total, errMsg ->
                if (total != null) {
                    Toast.makeText(context, "Синхронизировано инженеров: $total", Toast.LENGTH_SHORT).show()
                } else {
                    Toast.makeText(context, errMsg ?: "Ошибка синхронизации", Toast.LENGTH_SHORT).show()
                }
            },
            onUnauthorized = ::handleUnauthorized
        )
    }

    fun loadGeoHistory(scopeOverride: ManagerTeamScope? = null) {
        portalViewModel.loadGeoHistory(scopeOverride = scopeOverride, onUnauthorized = ::handleUnauthorized)
    }

    fun loadAdminLogs() {
        portalViewModel.loadAdminLogs(onUnauthorized = ::handleUnauthorized)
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

    LaunchedEffect(lifecycleOwner, selectedTab) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            if (selectedTab == ManagerPortalTab.LIVE) {
                loadLive(silent = engineers.isNotEmpty())
                while (true) {
                    delay(15_000L)
                    loadLive(silent = true)
                }
            }
        }
    }

    LaunchedEffect(selectedTab) {
        when (selectedTab) {
            ManagerPortalTab.LIVE -> Unit
            ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
            ManagerPortalTab.ADMIN_LOGS -> if (isAdmin) loadAdminLogs()
        }
    }

    if (showSettingsDialog) {
        AboutAndPrivacyDialog(
            themeMode = themeMode,
            onThemeModeChange = onThemeModeChange,
            accentHex = accentHex,
            onAccentHexChange = onAccentHexChange,
            hasAvailableUpdate = hasAvailableUpdate,
            onCheckUpdate = {
                if (hasAvailableUpdate) onOpenUpdateDialog() else onCheckUpdate()
            },
            onDismiss = { showSettingsDialog = false }
        )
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
                            listOf(IntraColors.BrandBlueDeep, IntraColors.BrandBlueMid)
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
                        HyperionHeaderPill("Онлайн: $onlineCount / ${headerTeam.size}", Color.White.copy(alpha = 0.22f))
                        if (overdueTotal > 0) {
                            HyperionHeaderPill("Просрочено: $overdueTotal", IntraColors.ErrorRed.copy(alpha = 0.92f))
                        }
                        if (lastUpdatedText.isNotEmpty()) {
                            HyperionHeaderPill(lastUpdatedText, Color.White.copy(alpha = 0.18f))
                        }
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        if (session.isManagerRole) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = Color.White.copy(alpha = 0.22f),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.32f)),
                                modifier = Modifier
                                    .height(48.dp)
                                    .clickable(enabled = !isSwitchingToEngineer) {
                                        isSwitchingToEngineer = true
                                        onSwitchToEngineerMode {
                                            isSwitchingToEngineer = false
                                        }
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    if (isSwitchingToEngineer) {
                                        CircularProgressIndicator(
                                            color = Color.White,
                                            strokeWidth = 2.dp,
                                            modifier = Modifier.size(13.dp)
                                        )
                                    } else {
                                        Icon(
                                            imageVector = Icons.Rounded.Build,
                                            contentDescription = null,
                                            tint = Color.White,
                                            modifier = Modifier.size(14.dp)
                                        )
                                    }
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
                            shape = RoundedCornerShape(6.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier
                                .size(48.dp)
                                .clickable { showSettingsDialog = true }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.Rounded.Settings,
                                    contentDescription = "Настройки и 152-ФЗ",
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier
                                .size(48.dp)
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
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier
                                .size(48.dp)
                                .clickable { showLogoutDialog = true }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.ExitToApp,
                                    contentDescription = "Выйти",
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        },
        bottomBar = {
            ManagerPortalBottomBar(
                selectedTab = selectedTab,
                isAdmin = isAdmin,
                onSelectTab = portalViewModel::selectTab
            )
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

            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                if (selectedTab == ManagerPortalTab.LIVE) {
                    val isLiveTab = true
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
                        filterManagerEngineers(
                            engineers = scopedBase,
                            query = liveSearch,
                            chip = liveChip,
                            ignoreStatusFilter = isSelectMode || activeScope == ManagerTeamScope.HIDDEN
                        )
                    }
                    val mapEngineers = remember(mapBase, liveSearch, liveChip, selectedEngineerLogin, engineers) {
                        val res = filterManagerEngineers(
                            engineers = mapBase,
                            query = liveSearch,
                            chip = liveChip,
                            ignoreStatusFilter = false
                        ).toMutableList()
                        val selObj = engineers.firstOrNull { it.login == selectedEngineerLogin }
                        if (selObj != null && res.none { it.login == selObj.login }) {
                            res.add(selObj)
                        }
                        res
                    }
                    val selectedEngineer = if (isSelectMode) null else engineers.firstOrNull { it.login == selectedEngineerLogin }
                    val effectivePane = if (isSelectMode) MobileMapPaneMode.LIST_FULL else paneMode

                    Surface(
                        color = IntraColors.BackgroundIce,
                        modifier = Modifier
                            .fillMaxSize()
                            .zIndex(if (isLiveTab) 1f else 0f)
                            .alpha(if (isLiveTab) 1f else 0f)
                    ) {
                    Column(modifier = Modifier.fillMaxSize()) {
                        // Compact search & quick filter bar
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(IntraColors.SurfaceWhite)
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                CompactSearchInput(
                                    value = liveSearch,
                                    onValueChange = portalViewModel::setLiveSearch,
                                    placeholder = "ФИО, логин, СЦ, адрес...",
                                    modifier = Modifier.weight(1f)
                                )
                                MapStyleToggle(mapStyle = mapStyle, onStyleChange = portalViewModel::setMapStyle)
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
                                    HyperionFilterChip(
                                        label = "${chip.label} ($count)",
                                        selected = liveChip == chip,
                                        onClick = { portalViewModel.setLiveChip(chip) }
                                    )
                                }
                            }
                        }

                        // Map Pane (hidden to a sleek bar in LIST_FULL mode so engineer list gets full height)
                        if (effectivePane == MobileMapPaneMode.LIST_FULL) {
                            Surface(
                                color = IntraColors.SkyTint,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        portalViewModel.setSelectMode(false)
                                        portalViewModel.setPaneMode(MobileMapPaneMode.SPLIT)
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
                                    isVisible = isLiveTab,
                                    onSelectEngineer = { login ->
                                        portalViewModel.setSelectMode(false)
                                        portalViewModel.setSelectedEngineerLogin(login)
                                        if (paneMode == MobileMapPaneMode.MAP_FULL) {
                                            portalViewModel.setPaneMode(MobileMapPaneMode.SPLIT)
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
                                        onClick = { portalViewModel.triggerFitMap() },
                                        shape = RoundedCornerShape(6.dp),
                                        color = IntraColors.SurfaceWhite.copy(alpha = 0.96f),
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        shadowElevation = 3.dp,
                                        modifier = Modifier.minimumInteractiveComponentSize()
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
                                        onClick = {
                                            portalViewModel.setPaneMode(
                                                if (paneMode == MobileMapPaneMode.MAP_FULL) MobileMapPaneMode.SPLIT else MobileMapPaneMode.MAP_FULL
                                            )
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        color = IntraColors.SurfaceWhite.copy(alpha = 0.96f),
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        shadowElevation = 3.dp,
                                        modifier = Modifier.minimumInteractiveComponentSize()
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
                                shape = RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp),
                                color = IntraColors.SurfaceWhite,
                                shadowElevation = 8.dp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { portalViewModel.setPaneMode(MobileMapPaneMode.SPLIT) }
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
                                shape = RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp),
                                color = IntraColors.SurfaceWhite,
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
                                            Box(
                                                modifier = Modifier
                                                    .minimumInteractiveComponentSize()
                                                    .clip(RoundedCornerShape(6.dp))
                                                    .clickable {
                                                        if (!isSelectMode) {
                                                            portalViewModel.setDraftSelectedLogins(selectedSet)
                                                            portalViewModel.setSelectMode(true)
                                                        } else {
                                                            portalViewModel.setSelectMode(false)
                                                        }
                                                    },
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Surface(
                                                    shape = RoundedCornerShape(6.dp),
                                                    color = if (isSelectMode) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                                    border = BorderStroke(
                                                        if (isSelectMode) 1.5.dp else 1.dp,
                                                        if (isSelectMode) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                                    )
                                                ) {
                                                    Text(
                                                        text = if (isSelectMode) "Отмена" else "Отметить своих",
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (isSelectMode) IntraColors.TextPrimary else IntraColors.SkyText,
                                                        maxLines = 1,
                                                        softWrap = false,
                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                                    )
                                                }
                                            }
                                            if (canSyncDirectory && !isSelectMode) {
                                                Box(
                                                    modifier = Modifier
                                                        .minimumInteractiveComponentSize()
                                                        .clip(RoundedCornerShape(6.dp))
                                                        .clickable(enabled = !isSyncingDir) { syncDirectoryNow() },
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    Surface(
                                                        shape = RoundedCornerShape(6.dp),
                                                        color = IntraColors.SurfaceMuted,
                                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                                        modifier = Modifier.size(26.dp)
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
                                        }
                                        if (!isSelectMode) {
                                            Box(
                                                modifier = Modifier
                                                    .minimumInteractiveComponentSize()
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .clickable {
                                                        portalViewModel.setPaneMode(if (effectivePane == MobileMapPaneMode.LIST_FULL) {
                                                            MobileMapPaneMode.SPLIT
                                                        } else {
                                                            MobileMapPaneMode.LIST_FULL
                                                        })
                                                    },
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Surface(
                                                    shape = RoundedCornerShape(6.dp),
                                                    color = IntraColors.SurfaceMuted,
                                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder)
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
                                    }

                                    if (selectedEngineer == null && !isSelectMode) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(start = 10.dp, end = 10.dp, bottom = 6.dp)
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(IntraColors.SurfaceMuted)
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
                                                    onClick = { portalViewModel.setTeamScope(sc) },
                                                    shape = RoundedCornerShape(6.dp),
                                                    color = if (isSel) IntraColors.ActiveSelectionBg else Color.Transparent,
                                                    border = if (isSel) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .minimumInteractiveComponentSize()
                                                ) {
                                                    Text(
                                                        text = title,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (isSel) IntraColors.TextPrimary else IntraColors.TextSecondary,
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
                                            onBack = { portalViewModel.setSelectedEngineerLogin(null) },
                                            onOpenRoute = {
                                                portalViewModel.setGeoFilterLogin(selectedEngineer.login)
                                                portalViewModel.selectTab(ManagerPortalTab.GEO_HISTORY)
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
                                                    shape = RoundedCornerShape(8.dp),
                                                    color = if (checked) IntraColors.ActiveSelectionBg else IntraColors.SurfaceWhite,
                                                    border = BorderStroke(1.dp, if (checked) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable {
                                                            portalViewModel.setDraftSelectedLogins(if (checked) draftSelectedLogins - canon else draftSelectedLogins + canon)
                                                        }
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                        verticalAlignment = Alignment.CenterVertically
                                                    ) {
                                                        Checkbox(
                                                            checked = checked,
                                                            onCheckedChange = { isChk ->
                                                                portalViewModel.setDraftSelectedLogins(if (isChk) draftSelectedLogins + canon else draftSelectedLogins - canon)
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
                                                    onClick = { portalViewModel.setSelectedEngineerLogin(eng.login) },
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
                                                .background(IntraColors.SurfaceWhite)
                                                .padding(horizontal = 12.dp, vertical = 8.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            Button(
                                                onClick = {
                                                    val chosen = draftSelectedLogins
                                                    portalViewModel.setSelectMode(false)
                                                    portalViewModel.setTeamScope(ManagerTeamScope.MINE)
                                                    updateTeamPrefs(
                                                        filterConfigured = true,
                                                        selectedLogins = chosen,
                                                        toastMsg = "Сохранено своих: ${chosen.size}"
                                                    )
                                                },
                                                enabled = !isSavingPrefs && draftSelectedLogins.isNotEmpty(),
                                                modifier = Modifier.weight(1f),
                                                shape = RoundedCornerShape(6.dp)
                                            ) {
                                                Text("Сохранить (${draftSelectedLogins.size}) и скрыть остальных", fontSize = 12.sp)
                                            }
                                            if (teamPrefs.filterConfigured) {
                                                OutlinedButton(
                                                    onClick = {
                                                        portalViewModel.setSelectMode(false)
                                                        portalViewModel.setTeamScope(ManagerTeamScope.ALL)
                                                        updateTeamPrefs(
                                                            filterConfigured = false,
                                                            selectedLogins = draftSelectedLogins,
                                                            toastMsg = "Показаны все инженеры"
                                                        )
                                                    },
                                                    enabled = !isSavingPrefs,
                                                    shape = RoundedCornerShape(6.dp)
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
                }

                if (selectedTab == ManagerPortalTab.GEO_HISTORY) {
                    val isHistoryTab = true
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
                    val (todayStr, yesterdayStr) = remember { DateAndTextFormatter.todayAndYesterdayDateStrings() }
                    var engMenuOpen by remember { mutableStateOf(false) }
                    var geoFiltersOpen by remember { mutableStateOf(false) }

                    Surface(
                        color = IntraColors.BackgroundIce,
                        modifier = Modifier
                            .fillMaxSize()
                            .zIndex(if (isHistoryTab) 1f else 0f)
                            .alpha(if (isHistoryTab) 1f else 0f)
                    ) {
                    LazyColumn(
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        item {
                            val defaultEngLabel = if (isMineScope) "Мои инженеры ($myCount)" else "Все инженеры"
                            val selLabel = scopedGeoEngineers.firstOrNull { it.login == geoFilterLogin }
                                ?.let { it.fio.ifBlank { it.login } } ?: defaultEngLabel
                            val hasActiveFilter = geoFilterLogin.isNotBlank() || geoFilterDate.isNotBlank()
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = IntraColors.SurfaceWhite,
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
                                            shape = RoundedCornerShape(6.dp),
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
                                                        portalViewModel.setTeamScope(ManagerTeamScope.MINE)
                                                        if (geoFilterLogin.isNotBlank() && !teamPrefs.selectedLogins.contains(geoFilterLogin.lowercase())) {
                                                            portalViewModel.setGeoFilterLogin("")
                                                        }
                                                        loadGeoHistory(ManagerTeamScope.MINE)
                                                    }
                                                )
                                                GeoScopeMiniPill(
                                                    label = "Все (${engineers.size})",
                                                    active = !isMineScope,
                                                    onClick = {
                                                        portalViewModel.setTeamScope(ManagerTeamScope.ALL)
                                                        loadGeoHistory(ManagerTeamScope.ALL)
                                                    }
                                                )
                                            }
                                        }
                                        Spacer(modifier = Modifier.weight(1f))
                                        Surface(
                                            shape = RoundedCornerShape(6.dp),
                                            color = if (geoFiltersOpen || hasActiveFilter) IntraColors.ActiveSelectionBg else IntraColors.BackgroundIce,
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
                                                    modifier = Modifier.fillMaxWidth().height(48.dp),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                                                    shape = RoundedCornerShape(6.dp)
                                                ) {
                                                    Text(selLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 11.5.sp)
                                                }
                                                DropdownMenu(expanded = engMenuOpen, onDismissRequest = { engMenuOpen = false }) {
                                                    DropdownMenuItem(
                                                        text = { Text(defaultEngLabel) },
                                                        onClick = {
                                                            engMenuOpen = false
                                                            portalViewModel.setGeoFilterLogin("")
                                                            loadGeoHistory()
                                                        }
                                                    )
                                                    scopedGeoEngineers.forEach { e ->
                                                        DropdownMenuItem(
                                                            text = { Text("${e.fio.ifBlank { e.login }} (${e.login})") },
                                                            onClick = {
                                                                engMenuOpen = false
                                                                portalViewModel.setGeoFilterLogin(e.login)
                                                                loadGeoHistory()
                                                            }
                                                        )
                                                    }
                                                }
                                            }
                                            MapStyleToggle(mapStyle = mapStyle, onStyleChange = portalViewModel::setMapStyle)
                                        }

                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            CompactSearchInput(
                                                value = geoSearchQuery,
                                                onValueChange = portalViewModel::setGeoSearchQuery,
                                                placeholder = "Поиск по адресу, логину, заявке...",
                                                modifier = Modifier.weight(1f)
                                            )
                                            Button(
                                                onClick = { loadGeoHistory() },
                                                shape = RoundedCornerShape(6.dp),
                                                modifier = Modifier.height(48.dp),
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                            ) {
                                                Text("Найти", fontSize = 11.5.sp)
                                            }
                                        }
                                        Row(
                                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            HyperionFilterChip("Сегодня", geoFilterDate == todayStr, {
                                                portalViewModel.setGeoFilterDate(todayStr)
                                                loadGeoHistory()
                                            })
                                            HyperionFilterChip("Вчера", geoFilterDate == yesterdayStr, {
                                                portalViewModel.setGeoFilterDate(yesterdayStr)
                                                loadGeoHistory()
                                            })
                                            HyperionFilterChip("Все даты", geoFilterDate.isBlank(), {
                                                portalViewModel.setGeoFilterDate("")
                                                loadGeoHistory()
                                            })
                                        }
                                    }
                                }
                            }
                        }

                        item {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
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
                                        isVisible = isHistoryTab,
                                        onSelectPoint = portalViewModel::setGeoPlayIndex,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    Surface(
                                        shape = RoundedCornerShape(6.dp),
                                        color = IntraColors.SurfaceWhite.copy(alpha = 0.94f),
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        shadowElevation = 2.dp,
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .padding(7.dp)
                                            .clickable { portalViewModel.toggleGeoMapExpanded() }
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
                                    shape = RoundedCornerShape(8.dp),
                                    color = IntraColors.SurfaceWhite,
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
                                                onIndexChange = portalViewModel::setGeoPlayIndex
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
                                                color = IntraColors.SurfaceMuted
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
                                    shape = RoundedCornerShape(8.dp),
                                    color = IntraColors.SurfaceWhite,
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
                                                onClick = { portalViewModel.selectTab(ManagerPortalTab.LIVE) },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                                shape = RoundedCornerShape(6.dp),
                                                modifier = Modifier.height(48.dp)
                                            ) {
                                                Text("К карте", fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                            }
                                            Button(
                                                onClick = {
                                                    portalViewModel.setTeamScope(ManagerTeamScope.ALL)
                                                    loadGeoHistory(ManagerTeamScope.ALL)
                                                },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                                shape = RoundedCornerShape(6.dp),
                                                colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary),
                                                modifier = Modifier.height(48.dp)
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
                                    shape = RoundedCornerShape(8.dp),
                                    color = IntraColors.SurfaceWhite,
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
                                    shape = RoundedCornerShape(8.dp),
                                    color = if (isActive) IntraColors.ActiveSelectionBg else IntraColors.SurfaceWhite,
                                    border = BorderStroke(if (isActive) 1.5.dp else 1.dp, if (isActive) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { portalViewModel.setGeoPlayIndex(chronoIdx) }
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
                                                    .background(if (isActive) IntraColors.BrandPrimary else IntraColors.SurfaceMuted),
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
                                                color = IntraColors.SurfaceMuted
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
                }

                if (isAdmin && selectedTab == ManagerPortalTab.ADMIN_LOGS) {
                    var userMenuOpen by remember { mutableStateOf(false) }
                    Surface(
                        color = IntraColors.BackgroundIce,
                        modifier = Modifier
                            .fillMaxSize()
                            .zIndex(2f)
                    ) {
                    LazyColumn(
                        contentPadding = PaddingValues(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = IntraColors.SurfaceWhite,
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
                                                shape = RoundedCornerShape(6.dp)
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
                                                        portalViewModel.setLogFilterLogin("")
                                                        loadAdminLogs()
                                                    }
                                                )
                                                engineers.forEach { e ->
                                                    DropdownMenuItem(
                                                        text = { Text("${e.fio.ifBlank { e.login }} (${e.login})") },
                                                        onClick = {
                                                            userMenuOpen = false
                                                            portalViewModel.setLogFilterLogin(e.login)
                                                            loadAdminLogs()
                                                        }
                                                    )
                                                }
                                            }
                                        }
                                        Button(
                                            onClick = { shareAdminCsv() },
                                            shape = RoundedCornerShape(6.dp),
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
                                        listOf("" to "Все", "error" to "Ошибки", "warn" to "Предупреждения", "info" to "Информация").forEach { (lvl, lbl) ->
                                            HyperionFilterChip(lbl, logFilterLevel == lvl, {
                                                portalViewModel.setLogFilterLevel(lvl)
                                                loadAdminLogs()
                                            })
                                        }
                                    }

                                    val (logTodayStr, logYesterdayStr) = remember { DateAndTextFormatter.todayAndYesterdayDateStrings() }
                                    Row(
                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        HyperionFilterChip("Сегодня", logFilterDate == logTodayStr, {
                                            portalViewModel.setLogFilterDate(logTodayStr)
                                            loadAdminLogs()
                                        })
                                        HyperionFilterChip("Вчера", logFilterDate == logYesterdayStr, {
                                            portalViewModel.setLogFilterDate(logYesterdayStr)
                                            loadAdminLogs()
                                        })
                                        HyperionFilterChip("Все даты", logFilterDate.isBlank(), {
                                            portalViewModel.setLogFilterDate("")
                                            loadAdminLogs()
                                        })
                                    }

                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        OutlinedTextField(
                                            value = logFilterSearch,
                                            onValueChange = portalViewModel::setLogFilterSearch,
                                            singleLine = true,
                                            placeholder = { Text("Поиск (ошибка сети, HTTP 400...)", fontSize = 12.sp) },
                                            modifier = Modifier.weight(1f),
                                            shape = RoundedCornerShape(6.dp)
                                        )
                                        Button(onClick = { loadAdminLogs() }, shape = RoundedCornerShape(6.dp)) {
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
                                    shape = RoundedCornerShape(8.dp),
                                    color = IntraColors.SurfaceWhite,
                                    border = BorderStroke(1.dp, accent.copy(alpha = 0.35f)),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { portalViewModel.setExpandedLogId(if (expanded) null else row.id) }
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
                                                val lvlTitle = when (lvl) {
                                                    "error" -> "ОШИБКА"
                                                    "warn" -> "ПРЕДУПРЕЖДЕНИЕ"
                                                    "info" -> "ИНФОРМАЦИЯ"
                                                    else -> lvl.uppercase()
                                                }
                                                HyperionHeaderPill(lvlTitle, accent)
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
                                                color = IntraColors.SurfaceMuted,
                                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                                modifier = Modifier.fillMaxWidth()
                                            ) {
                                                Text(
                                                    text = row.detailsJson,
                                                    color = IntraColors.TextPrimary,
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
}

internal fun filterManagerEngineers(
    engineers: List<ManagerLiveEngineer>,
    query: String,
    chip: LiveFilterChip,
    ignoreStatusFilter: Boolean = false
): List<ManagerLiveEngineer> {
    val q = query.trim().lowercase()
    return engineers.filter { e ->
        val chipOk = ignoreStatusFilter || when (chip) {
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

@Composable
internal fun ManagerPortalBottomBar(
    selectedTab: ManagerPortalTab,
    isAdmin: Boolean,
    onSelectTab: (ManagerPortalTab) -> Unit
) {
    Surface(
        color = IntraColors.SurfaceWhite,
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
                    onClick = { onSelectTab(ManagerPortalTab.LIVE) },
                    modifier = Modifier.weight(1f)
                )
                CompactBottomNavItem(
                    label = "История GPS",
                    icon = Icons.Rounded.History,
                    selected = selectedTab == ManagerPortalTab.GEO_HISTORY,
                    onClick = { onSelectTab(ManagerPortalTab.GEO_HISTORY) },
                    modifier = Modifier.weight(1f)
                )
                if (isAdmin) {
                    CompactBottomNavItem(
                        label = "Логи",
                        icon = Icons.Rounded.Terminal,
                        selected = selectedTab == ManagerPortalTab.ADMIN_LOGS,
                        onClick = { onSelectTab(ManagerPortalTab.ADMIN_LOGS) },
                        modifier = Modifier.weight(1f)
                    )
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
        shape = RoundedCornerShape(6.dp),
        color = if (selected) IntraColors.ActiveSelectionBg else Color.Transparent,
        border = if (selected) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
        modifier = modifier
            .height(48.dp)
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) IntraColors.SkyText else IntraColors.TextSecondary,
                modifier = Modifier.size(18.dp)
            )
            Text(
                text = label,
                fontSize = 12.sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (selected) IntraColors.TextPrimary else IntraColors.TextSecondary,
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
        shape = RoundedCornerShape(6.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        modifier = modifier.height(48.dp)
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
                IconButton(
                    onClick = { onValueChange("") },
                    modifier = Modifier
                        .size(48.dp)
                        .minimumInteractiveComponentSize()
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Очистить",
                        tint = IntraColors.TextSecondary,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun MapStyleToggle(mapStyle: String, onStyleChange: (String) -> Unit) {
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        modifier = Modifier.height(48.dp)
    ) {
        Row(
            modifier = Modifier.padding(3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            listOf("yandex" to "Яндекс", "osm" to "OSM").forEach { (key, label) ->
                val active = mapStyle == key
                Surface(
                    onClick = { onStyleChange(key) },
                    shape = RoundedCornerShape(6.dp),
                    color = if (active) IntraColors.ActiveSelectionBg else Color.Transparent,
                    border = if (active) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
                    modifier = Modifier.height(40.dp)
                ) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.padding(horizontal = 9.dp)
                    ) {
                        Text(
                            text = label,
                            color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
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
        shape = RoundedCornerShape(8.dp),
        color = if (selected) IntraColors.ActiveSelectionBg else IntraColors.SurfaceWhite,
        border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) IntraColors.BrandPrimary else IntraColors.SubtleBorder),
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
                            .background(if (engineer.online) IntraColors.EmeraldSuccess else IntraColors.TextTertiary)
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
                            onClick = onAddMine,
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.EmeraldTint,
                            border = BorderStroke(1.dp, IntraColors.EmeraldSuccess),
                            modifier = Modifier.minimumInteractiveComponentSize()
                        ) {
                            Text(
                                text = "+ Добавить",
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = IntraColors.EmeraldDeep,
                                maxLines = 1,
                                softWrap = false,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            )
                        }
                    } else if (filterConfigured) {
                        Surface(
                            onClick = onHideEng,
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.SurfaceMuted,
                            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                            modifier = Modifier.minimumInteractiveComponentSize()
                        ) {
                            Text(
                                text = "Скрыть",
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = IntraColors.TextSecondary,
                                maxLines = 1,
                                softWrap = false,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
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
                HyperionBadgeChip("В работе: ${engineer.inWorkCount}", IntraColors.SkyTint, IntraColors.SkyText)
                if (engineer.overdueCount > 0) {
                    HyperionBadgeChip("Просрочено: ${engineer.overdueCount}", IntraColors.ErrorTint, IntraColors.ErrorRed)
                }
                HyperionBadgeChip("Выполнено: ${engineer.completedCount}", IntraColors.EmeraldTint, IntraColors.EmeraldDeep)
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
                    shape = RoundedCornerShape(6.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Все инженеры", fontSize = 12.sp, maxLines = 1, softWrap = false)
                }
                Button(
                    onClick = onOpenRoute,
                    shape = RoundedCornerShape(6.dp),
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
                shape = RoundedCornerShape(8.dp),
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
                                    .background(if (engineer.online) IntraColors.EmeraldSuccess else IntraColors.TextTertiary)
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
                    shape = RoundedCornerShape(8.dp),
                    color = if (t.isOverdue) IntraColors.ErrorTint else IntraColors.SurfaceWhite,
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
                            Text("#${t.id}", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = IntraColors.SkyText, maxLines = 1, softWrap = false)
                            HyperionBadgeChip(t.statusName.ifBlank { t.bucket }, IntraColors.SkyTint, IntraColors.SkyText)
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
@Suppress("DEPRECATION")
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
        settings.allowFileAccess = false
        settings.allowFileAccessFromFileURLs = false
        settings.allowUniversalAccessFromFileURLs = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.userAgentString = buildCleanMobileUserAgent(settings.userAgentString)
        addJavascriptInterface(jsBridge, "AndroidMapBridge")
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString().orEmpty()
                return !url.startsWith(MANAGER_MAP_BASE_URL)
            }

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
    isVisible: Boolean,
    onSelectEngineer: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val lifecycleOwner = LocalLifecycleOwner.current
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

    LaunchedEffect(markers, selectedLogin, mapStyle, pageReady.value) {
        val wv = webViewRef.value ?: return@LaunchedEffect
        if (!pageReady.value) return@LaunchedEffect
        val js = withContext(Dispatchers.Default) {
            val payloadJson = escapeForJsEval(IntraJson.lenient.encodeToString(markers))
            val selJson = escapeForJsEval(IntraJson.lenient.encodeToString(selectedLogin.orEmpty()))
            val styleJson = escapeForJsEval(IntraJson.lenient.encodeToString(mapStyle))
            "window.renderLiveMap && window.renderLiveMap($payloadJson, $selJson, $styleJson);"
        }
        wv.evaluateJavascript(js, null)
    }

    LaunchedEffect(layoutKey, isVisible, pageReady.value) {
        if (isVisible && pageReady.value) {
            webViewRef.value?.evaluateJavascript("window.invalidateMapSize && window.invalidateMapSize();", null)
        }
    }

    LaunchedEffect(fitTrigger) {
        if (fitTrigger > 0 && pageReady.value) {
            webViewRef.value?.evaluateJavascript("window.fitLiveBounds && window.fitLiveBounds();", null)
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            val wv = webViewRef.value ?: return@LifecycleEventObserver
            when (event) {
                Lifecycle.Event.ON_PAUSE -> wv.onPause()
                Lifecycle.Event.ON_RESUME -> wv.onResume()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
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
                    webViewRef.value = view
                    pageReady.value = true
                }
            ).also {
                it.visibility = if (isVisible) View.VISIBLE else View.GONE
                webViewRef.value = it
            }
        },
        update = { wv ->
            val desired = if (isVisible) View.VISIBLE else View.GONE
            if (wv.visibility != desired) {
                wv.visibility = desired
            }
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
        onClick = onClick,
        shape = RoundedCornerShape(6.dp),
        color = if (active) IntraColors.ActiveSelectionBg else Color.Transparent,
        border = if (active) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
        modifier = Modifier.minimumInteractiveComponentSize()
    ) {
        Text(
            text = label,
            color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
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
        Box(
            modifier = Modifier
                .minimumInteractiveComponentSize()
                .clip(CircleShape)
                .clickable(enabled = safeIdx > 0) { onIndexChange((safeIdx - 1).coerceAtLeast(0)) },
            contentAlignment = Alignment.Center
        ) {
            Surface(
                shape = CircleShape,
                color = if (safeIdx > 0) IntraColors.SkyTint else IntraColors.SurfaceMuted,
                modifier = Modifier.size(24.dp)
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
                    .background(IntraColors.SubtleBorder)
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
                    .background(IntraColors.SurfaceWhite)
            )
        }
        Box(
            modifier = Modifier
                .minimumInteractiveComponentSize()
                .clip(CircleShape)
                .clickable(enabled = safeIdx < maxIdx) { onIndexChange((safeIdx + 1).coerceAtMost(maxIdx)) },
            contentAlignment = Alignment.Center
        ) {
            Surface(
                shape = CircleShape,
                color = if (safeIdx < maxIdx) IntraColors.SkyTint else IntraColors.SurfaceMuted,
                modifier = Modifier.size(24.dp)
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
}

@Composable
private fun LeafletHistoryMapWebView(
    points: List<ManagerGeoPoint>,
    activeIndex: Int,
    mapStyle: String,
    isVisible: Boolean,
    onSelectPoint: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val pageReady = remember { mutableStateOf(false) }

    LaunchedEffect(points, activeIndex, mapStyle, pageReady.value) {
        val wv = webViewRef.value ?: return@LaunchedEffect
        if (!pageReady.value) return@LaunchedEffect
        val js = withContext(Dispatchers.Default) {
            val payloadJson = escapeForJsEval(IntraJson.lenient.encodeToString(points))
            val styleJson = escapeForJsEval(IntraJson.lenient.encodeToString(mapStyle))
            "window.renderHistoryMap && window.renderHistoryMap($payloadJson, $activeIndex, $styleJson);"
        }
        wv.evaluateJavascript(js, null)
    }

    LaunchedEffect(isVisible, pageReady.value) {
        if (isVisible && pageReady.value) {
            webViewRef.value?.evaluateJavascript("window.invalidateMapSize && window.invalidateMapSize();", null)
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            val wv = webViewRef.value ?: return@LifecycleEventObserver
            when (event) {
                Lifecycle.Event.ON_PAUSE -> wv.onPause()
                Lifecycle.Event.ON_RESUME -> wv.onResume()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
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
                    webViewRef.value = view
                    pageReady.value = true
                }
            ).also {
                it.visibility = if (isVisible) View.VISIBLE else View.GONE
                webViewRef.value = it
            }
        },
        update = { wv ->
            val desired = if (isVisible) View.VISIBLE else View.GONE
            if (wv.visibility != desired) {
                wv.visibility = desired
            }
        }
    )
}
