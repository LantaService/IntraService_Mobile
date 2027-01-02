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
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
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
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.lantaservice.intra.data.model.ManagerGeoPoint
import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.ManagerStatsEngineerRow
import com.lantaservice.intra.data.model.ManagerStatsResponse
import com.lantaservice.intra.data.model.ManagerStatsTicketRow
import com.lantaservice.intra.data.model.MapEngineerMarkerDto
import com.lantaservice.intra.data.model.PortalAuthRejectedException
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.model.managerPortalViewModelKey
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.HyperionBadgeChip
import com.lantaservice.intra.ui.components.HyperionHeaderPill
import com.lantaservice.intra.ui.theme.HyperionActionIcon
import com.lantaservice.intra.ui.theme.HyperionActionIconType
import com.lantaservice.intra.ui.theme.HyperionIcon
import com.lantaservice.intra.ui.theme.HyperionIconType
import com.lantaservice.intra.ui.theme.HyperionIconWell
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.ui.theme.LocalIntraDarkTheme
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.ui.theme.stormOpticalDotGrid
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.IntraJson
import com.lantaservice.intra.util.ReportExportHelper
import com.lantaservice.intra.util.ShareTarget
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToInt

private enum class StatsDatePickerTarget {
    SINGLE_DAY,
    RANGE_FROM,
    RANGE_TO,
    GEO_DAY
}

private enum class ExportReportMode(val label: String) {
    REPORT_XLSX("Отчет XLSX"),
    PIVOT_XLSX("Сводная"),
    MAP_ROUTES("Карта")
}

private enum class ExportMapFormat(val label: String) {
    PNG("PNG-карта + статистика"),
    HTML("HTML-отчет")
}

private enum class ExportDatePickerTarget {
    FROM,
    TO
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ManagerPortalScreen(
    session: UserSession,
    repository: IntraRepository,
    themeMode: String = StormThemeRegistry.DEFAULT_THEME_ID,
    onThemeModeChange: (String) -> Unit = {},
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    onAccentHexChange: (String) -> Unit = {},
    iconPack: String = StormThemeRegistry.DEFAULT_ICON_PACK,
    onIconPackChange: (String) -> Unit = {},
    hasAvailableUpdate: Boolean = false,
    onOpenUpdateDialog: () -> Unit = {},
    onCheckUpdate: () -> Unit = {},
    onSwitchToEngineerMode: (onComplete: () -> Unit) -> Unit,
    canReturnToPreviousMode: Boolean = false,
    onReturnToPreviousMode: () -> Unit = {},
    onLogout: () -> Unit
) {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val isNarrowPhone = configuration.screenWidthDp <= 360
    val maxDialogBodyH = (configuration.screenHeightDp * 0.54f).dp.coerceIn(220.dp, 420.dp)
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
    val liveFiltersExpanded = uiState.liveFiltersExpanded
    val selectedEngineerLogin = uiState.selectedEngineerLogin
    val lastUpdatedText = uiState.lastUpdatedText
    val geoPoints = uiState.geoPoints
    val geoFilterLogin = uiState.geoFilterLogin
    val geoSearchQuery = uiState.geoSearchQuery
    val geoFilterDate = uiState.geoFilterDate
    val geoPlayIndex = uiState.geoPlayIndex
    val isGeoLoading = uiState.isGeoLoading
    val geoMapVisible = uiState.geoMapVisible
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
    var showExportDialog by remember { mutableStateOf(false) }
    var exportInitialMode by remember { mutableStateOf(ExportReportMode.REPORT_XLSX) }
    var isSwitchingToEngineer by remember { mutableStateOf(false) }
    var detailSheetEngineerLogin by remember { mutableStateOf<String?>(null) }
    var activeDatePicker by remember { mutableStateOf<StatsDatePickerTarget?>(null) }
    var lastBackToastMs by remember { mutableLongStateOf(0L) }

    BackHandler(enabled = true) {
        when {
            activeDatePicker != null -> activeDatePicker = null
            showExportDialog -> showExportDialog = false
            showSettingsDialog -> showSettingsDialog = false
            showLogoutDialog -> showLogoutDialog = false
            uiState.statsDetailLogin != null -> portalViewModel.closeStatsDetail()
            detailSheetEngineerLogin != null -> detailSheetEngineerLogin = null
            isSelectMode -> portalViewModel.setSelectMode(false)
            selectedTab == ManagerPortalTab.MAP && selectedEngineerLogin != null ->
                portalViewModel.setSelectedEngineerLogin(null)
            portalViewModel.popBackTab() -> Unit
            canReturnToPreviousMode -> onReturnToPreviousMode()
            else -> {
                val now = System.currentTimeMillis()
                if (now - lastBackToastMs >= 2000L) {
                    lastBackToastMs = now
                    Toast.makeText(
                        context,
                        "Вы на главном экране. Для выхода нажмите кнопку «Выйти»",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }

    fun handleUnauthorized(err: Throwable) {
        if (err is PortalAuthRejectedException && err.httpCode == 401) {
            Toast.makeText(context, "Сессия менеджера истекла. Войдите повторно.", Toast.LENGTH_LONG).show()
            repository.forceLogoutToLogin("Сессия менеджера истекла. Войдите повторно.")
        }
    }

    fun loadLive(silent: Boolean = false) {
        portalViewModel.loadLive(silent = silent, onUnauthorized = ::handleUnauthorized)
    }

    fun loadStats(scopeOverride: ManagerTeamScope? = null) {
        portalViewModel.loadStats(scopeOverride = scopeOverride, onUnauthorized = ::handleUnauthorized)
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
            if (selectedTab == ManagerPortalTab.ENGINEERS || selectedTab == ManagerPortalTab.MAP) {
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
            ManagerPortalTab.ENGINEERS, ManagerPortalTab.MAP -> Unit
            ManagerPortalTab.STATS -> loadStats()
            ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
            ManagerPortalTab.ADMIN_LOGS -> if (isAdmin) loadAdminLogs()
        }
    }

    activeDatePicker?.let { target ->
        val initialIso = when (target) {
            StatsDatePickerTarget.SINGLE_DAY -> uiState.statsDay
            StatsDatePickerTarget.RANGE_FROM -> uiState.statsFrom
            StatsDatePickerTarget.RANGE_TO -> uiState.statsTo
            StatsDatePickerTarget.GEO_DAY -> DateAndTextFormatter.parseDateOnly(geoFilterDate)
                ?.format(DateTimeFormatter.ISO_LOCAL_DATE).orEmpty()
        }
        val initialMillis = runCatching {
            LocalDate.parse(initialIso, DateTimeFormatter.ISO_LOCAL_DATE)
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant()
                .toEpochMilli()
        }.getOrElse { System.currentTimeMillis() }

        val pickerState = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
        DatePickerDialog(
            onDismissRequest = { activeDatePicker = null },
            confirmButton = {
                TextButton(
                    onClick = {
                        val ms = pickerState.selectedDateMillis
                        if (ms != null) {
                            val picked = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate()
                            val isoStr = picked.format(DateTimeFormatter.ISO_LOCAL_DATE)
                            when (target) {
                                StatsDatePickerTarget.SINGLE_DAY -> {
                                    portalViewModel.setStatsDay(isoStr)
                                    loadStats()
                                }
                                StatsDatePickerTarget.RANGE_FROM -> {
                                    portalViewModel.setStatsCustomRange(isoStr, uiState.statsTo)
                                    loadStats()
                                }
                                StatsDatePickerTarget.RANGE_TO -> {
                                    portalViewModel.setStatsCustomRange(uiState.statsFrom, isoStr)
                                    loadStats()
                                }
                                StatsDatePickerTarget.GEO_DAY -> {
                                    portalViewModel.setGeoFilterDate(DateAndTextFormatter.formatLocalDate(picked))
                                    loadGeoHistory()
                                }
                            }
                        }
                        activeDatePicker = null
                    }
                ) {
                    Text("Выбрать", fontWeight = FontWeight.Bold, color = IntraColors.BrandPrimary)
                }
            },
            dismissButton = {
                TextButton(onClick = { activeDatePicker = null }) {
                    Text("Отмена")
                }
            }
        ) {
            DatePicker(state = pickerState)
        }
    }

    if (showSettingsDialog) {
        AboutAndPrivacyDialog(
            themeMode = themeMode,
            onThemeModeChange = onThemeModeChange,
            accentHex = accentHex,
            onAccentHexChange = onAccentHexChange,
            iconPack = iconPack,
            onIconPackChange = onIconPackChange,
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
            shape = RoundedCornerShape(8.dp),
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

    val sheetEngineer = detailSheetEngineerLogin?.let { login ->
        engineers.firstOrNull { it.login.equals(login, ignoreCase = true) }
    }
    if (sheetEngineer != null) {
        EngineerLiveDetailDialog(
            engineer = sheetEngineer,
            maxBodyHeight = maxDialogBodyH,
            onDismiss = { detailSheetEngineerLogin = null },
            onOpenRoute = {
                detailSheetEngineerLogin = null
                portalViewModel.setGeoFilterLogin(sheetEngineer.login)
                portalViewModel.selectTab(ManagerPortalTab.GEO_HISTORY)
            },
            onOpenPeriodStats = {
                detailSheetEngineerLogin = null
                portalViewModel.openEngineerStatsDetail(sheetEngineer.login, ::handleUnauthorized)
            }
        )
    }

    val statsDetailLogin = uiState.statsDetailLogin
    if (statsDetailLogin != null) {
        EngineerPeriodStatsDialog(
            login = statsDetailLogin,
            liveEngineer = engineers.firstOrNull { it.login.equals(statsDetailLogin, ignoreCase = true) },
            statsData = uiState.statsDetailData,
            isLoading = uiState.isStatsDetailLoading,
            maxBodyHeight = maxDialogBodyH,
            onDismiss = portalViewModel::closeStatsDetail,
            onOpenRoute = {
                portalViewModel.closeStatsDetail()
                portalViewModel.setGeoFilterLogin(statsDetailLogin)
                portalViewModel.selectTab(ManagerPortalTab.GEO_HISTORY)
            }
        )
    }

    val resolvedTeamScope = teamScope ?: if (teamPrefs.filterConfigured) ManagerTeamScope.MINE else ManagerTeamScope.ALL

    if (showExportDialog) {
        ManagerExportDialog(
            uiState = uiState,
            engineers = engineers,
            teamPrefs = teamPrefs,
            resolvedTeamScope = resolvedTeamScope,
            initialMode = exportInitialMode,
            repository = repository,
            portalBaseUrl = portalBaseUrl,
            portalToken = portalToken,
            onUnauthorized = ::handleUnauthorized,
            onDismiss = { showExportDialog = false }
        )
    }

    val roleLabel = if (isAdmin) "Администратор" else "Менеджер"

    Scaffold(
        containerColor = IntraColors.BackgroundIce,
        topBar = {
            val topWellSize = if (isNarrowPhone) 28.dp else 32.dp
            val topGlyphSize = if (isNarrowPhone) 14.dp else 16.dp
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.horizontalGradient(
                            listOf(IntraColors.BrandBlueDeep, IntraColors.BrandBlueMid)
                        )
                    )
                    .statusBarsPadding()
                    .padding(horizontal = if (isNarrowPhone) 8.dp else 12.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = session.displayName.ifBlank { session.login },
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        lineHeight = 17.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = Color.White.copy(alpha = 0.16f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.28f))
                    ) {
                        Text(
                            text = roleLabel,
                            color = Color.White,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            softWrap = false,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = if (lastUpdatedText.isNotEmpty()) "Обновлено: $lastUpdatedText" else "Портал руководителя",
                        color = Color.White.copy(alpha = 0.88f),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(if (isNarrowPhone) 4.dp else 5.dp)
                    ) {
                        if (session.isManagerRole) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = Color.White.copy(alpha = 0.20f),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.34f)),
                                modifier = Modifier
                                    .height(topWellSize)
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable(enabled = !isSwitchingToEngineer) {
                                        isSwitchingToEngineer = true
                                        onSwitchToEngineerMode {
                                            isSwitchingToEngineer = false
                                        }
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = if (isNarrowPhone) 6.dp else 8.dp),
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
                                        HyperionIcon(
                                            icon = HyperionIconType.ROLE_SWITCH,
                                            size = 13.dp,
                                            onDarkHeader = true
                                        )
                                    }
                                    Text(
                                        text = "Инженер",
                                        color = Color.White,
                                        fontSize = if (isNarrowPhone) 10.sp else 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        }
                        if (isAdmin) {
                            val logsActive = selectedTab == ManagerPortalTab.ADMIN_LOGS
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = if (logsActive) Color.White.copy(alpha = 0.34f) else Color.White.copy(alpha = 0.18f),
                                border = BorderStroke(
                                    if (logsActive) 1.5.dp else 1.dp,
                                    if (logsActive) Color.White else Color.White.copy(alpha = 0.34f)
                                ),
                                modifier = Modifier
                                    .height(topWellSize)
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable {
                                        portalViewModel.selectTab(
                                            if (logsActive) ManagerPortalTab.ENGINEERS else ManagerPortalTab.ADMIN_LOGS
                                        )
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = if (isNarrowPhone) 5.dp else 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    HyperionIcon(
                                        icon = HyperionIconType.LOGS,
                                        size = 13.dp,
                                        onDarkHeader = true
                                    )
                                    Text(
                                        text = "Журнал",
                                        color = Color.White,
                                        fontSize = if (isNarrowPhone) 10.sp else 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        }
                        HyperionIconWell(
                            icon = HyperionIconType.SETTINGS,
                            size = topWellSize,
                            glyphSize = topGlyphSize,
                            onDarkHeader = true,
                            onClick = { showSettingsDialog = true },
                            contentDescription = "Настройки"
                        )
                        HyperionIconWell(
                            icon = HyperionIconType.REFRESH,
                            size = topWellSize,
                            glyphSize = topGlyphSize,
                            onDarkHeader = true,
                            onClick = {
                                when (selectedTab) {
                                    ManagerPortalTab.ENGINEERS, ManagerPortalTab.MAP -> loadLive(silent = false)
                                    ManagerPortalTab.STATS -> loadStats()
                                    ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
                                    ManagerPortalTab.ADMIN_LOGS -> loadAdminLogs()
                                }
                            },
                            contentDescription = "Обновить"
                        )
                        HyperionIconWell(
                            icon = HyperionIconType.LOGOUT,
                            size = topWellSize,
                            glyphSize = topGlyphSize,
                            onDarkHeader = true,
                            onClick = { showLogoutDialog = true },
                            contentDescription = "Выйти"
                        )
                    }
                }
            }
        },
        bottomBar = {
            ManagerPortalBottomBar(
                selectedTab = selectedTab,
                onSelectTab = portalViewModel::selectTab
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (liveError != null && selectedTab != ManagerPortalTab.STATS) {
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
                                ManagerPortalTab.ENGINEERS, ManagerPortalTab.MAP -> loadLive(false)
                                ManagerPortalTab.STATS -> loadStats()
                                ManagerPortalTab.GEO_HISTORY -> loadGeoHistory()
                                ManagerPortalTab.ADMIN_LOGS -> loadAdminLogs()
                            }
                        }) {
                            Text("Повторить", color = IntraColors.ErrorRed, fontSize = 12.sp, maxLines = 1, softWrap = false)
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .stormOpticalDotGrid(isDark = LocalIntraDarkTheme.current)
            ) {
                val activeScope = resolvedTeamScope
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

                when (selectedTab) {
                    ManagerPortalTab.ENGINEERS -> {
                        Column(modifier = Modifier.fillMaxSize()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(IntraColors.SurfaceWhite)
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    CompactSearchInput(
                                        value = liveSearch,
                                        onValueChange = portalViewModel::setLiveSearch,
                                        placeholder = "Поиск: ФИО, логин, адрес...",
                                        modifier = Modifier.weight(1f)
                                    )
                                    Surface(
                                        onClick = portalViewModel::toggleLiveFiltersExpanded,
                                        shape = RoundedCornerShape(6.dp),
                                        color = if (liveFiltersExpanded || liveChip != LiveFilterChip.ALL) {
                                            IntraColors.ActiveSelectionBg
                                        } else {
                                            IntraColors.SurfaceMuted
                                        },
                                        border = BorderStroke(
                                            if (liveFiltersExpanded || liveChip != LiveFilterChip.ALL) 1.5.dp else 1.dp,
                                            if (liveFiltersExpanded || liveChip != LiveFilterChip.ALL) {
                                                IntraColors.BrandPrimary
                                            } else {
                                                IntraColors.SubtleBorder
                                            }
                                        ),
                                        modifier = Modifier.height(38.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Tune,
                                                contentDescription = null,
                                                tint = IntraColors.BrandPrimary,
                                                modifier = Modifier.size(15.dp)
                                            )
                                            Text(
                                                text = if (liveChip == LiveFilterChip.ALL) "Фильтры" else liveChip.label,
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                }

                                AnimatedVisibility(visible = liveFiltersExpanded) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        LiveFilterChip.entries.forEach { chip ->
                                            val sel = liveChip == chip
                                            Surface(
                                                onClick = { portalViewModel.setLiveChip(chip) },
                                                shape = RoundedCornerShape(6.dp),
                                                color = if (sel) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                                border = BorderStroke(
                                                    if (sel) 1.5.dp else 1.dp,
                                                    if (sel) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                                ),
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .height(32.dp)
                                            ) {
                                                Box(contentAlignment = Alignment.Center) {
                                                    Text(
                                                        text = chip.label,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (sel) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                        maxLines = 1,
                                                        softWrap = false
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

                                val renderScopeTabs: @Composable (Modifier) -> Unit = { tabsModifier ->
                                    Row(
                                        modifier = tabsModifier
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
                                                    .height(30.dp)
                                            ) {
                                                Box(
                                                    contentAlignment = Alignment.Center,
                                                    modifier = Modifier.padding(horizontal = 4.dp)
                                                ) {
                                                    Text(
                                                        text = title,
                                                        fontSize = 10.5.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (isSel) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                        maxLines = 1,
                                                        softWrap = false,
                                                        overflow = TextOverflow.Ellipsis
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

                                val renderSelectBtn: @Composable (Modifier) -> Unit = { btnModifier ->
                                    Surface(
                                        onClick = {
                                            if (!isSelectMode) {
                                                portalViewModel.setDraftSelectedLogins(selectedSet)
                                                portalViewModel.setSelectMode(true)
                                            } else {
                                                portalViewModel.setSelectMode(false)
                                            }
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        color = if (isSelectMode) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                        border = BorderStroke(
                                            if (isSelectMode) 1.5.dp else 1.dp,
                                            if (isSelectMode) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                        ),
                                        modifier = btnModifier.height(34.dp)
                                    ) {
                                        Box(
                                            contentAlignment = Alignment.Center,
                                            modifier = Modifier.padding(horizontal = 9.dp)
                                        ) {
                                            Text(
                                                text = if (isSelectMode) "Отмена" else "Отметить своих",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (isSelectMode) IntraColors.TextPrimary else IntraColors.SkyText,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }

                                val renderExportBtn: @Composable () -> Unit = {
                                    Surface(
                                        onClick = {
                                            exportInitialMode = ExportReportMode.REPORT_XLSX
                                            showExportDialog = true
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        color = IntraColors.SkyTint,
                                        border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.55f)),
                                        modifier = Modifier.height(34.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            HyperionActionIcon(
                                                icon = HyperionActionIconType.EXPORT,
                                                size = 14.dp,
                                                contentDescription = "Выгрузка"
                                            )
                                            Text(
                                                text = "Выгрузка",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IntraColors.SkyText,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }

                                val renderSyncBtn: @Composable () -> Unit = {
                                    Surface(
                                        onClick = { if (!isSyncingDir) syncDirectoryNow() },
                                        shape = RoundedCornerShape(6.dp),
                                        color = IntraColors.SurfaceMuted,
                                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                        modifier = Modifier.size(34.dp)
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            if (isSyncingDir) {
                                                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
                                            } else {
                                                Icon(
                                                    Icons.Rounded.Sync,
                                                    contentDescription = "Синхронизировать справочник",
                                                    tint = IntraColors.BrandPrimary,
                                                    modifier = Modifier.size(16.dp)
                                                )
                                            }
                                        }
                                    }
                                }

                                if (isNarrowPhone && !isSelectMode) {
                                    Column(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        renderScopeTabs(Modifier.fillMaxWidth())
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            renderSelectBtn(Modifier.weight(1f))
                                            renderExportBtn()
                                            if (canSyncDirectory) {
                                                renderSyncBtn()
                                            }
                                        }
                                    }
                                } else {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        if (!isSelectMode) {
                                            renderScopeTabs(Modifier.weight(1f))
                                        } else {
                                            Text(
                                                text = "Выбор своих (${draftSelectedLogins.size})",
                                                fontSize = 12.5.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                        }
                                        renderSelectBtn(Modifier)
                                        if (!isSelectMode) {
                                            renderExportBtn()
                                        }
                                        if (canSyncDirectory && !isSelectMode) {
                                            renderSyncBtn()
                                        }
                                    }
                                }
                            }
                            HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

                            if (isLiveLoading && engineers.isEmpty()) {
                                Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator()
                                }
                            } else if (filtered.isEmpty()) {
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .fillMaxWidth()
                                        .padding(16.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = if (activeScope == ManagerTeamScope.MINE && engineers.isNotEmpty()) {
                                            "Отметьте своих инженеров кнопкой «Отметить своих» или добавьте из вкладки «Скрытые»."
                                        } else {
                                            "Инженеры по выбранному фильтру не найдены."
                                        },
                                        fontSize = 13.sp,
                                        color = IntraColors.TextSecondary,
                                        textAlign = TextAlign.Center
                                    )
                                }
                            } else {
                                LazyColumn(
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier
                                        .weight(1f)
                                        .fillMaxWidth()
                                ) {
                                    items(filtered, key = { it.login }) { eng ->
                                        val canon = eng.login.lowercase()
                                        val isMine = selectedSet.contains(canon)
                                        if (isSelectMode) {
                                            val checked = draftSelectedLogins.contains(canon)
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = if (checked) IntraColors.ActiveSelectionBg else IntraColors.SurfaceWhite,
                                                border = BorderStroke(
                                                    if (checked) 1.5.dp else 1.dp,
                                                    if (checked) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                                ),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable {
                                                        portalViewModel.setDraftSelectedLogins(
                                                            if (checked) draftSelectedLogins - canon else draftSelectedLogins + canon
                                                        )
                                                    }
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Checkbox(
                                                        checked = checked,
                                                        onCheckedChange = { isChk ->
                                                            portalViewModel.setDraftSelectedLogins(
                                                                if (isChk) draftSelectedLogins + canon else draftSelectedLogins - canon
                                                            )
                                                        }
                                                    )
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(
                                                            text = eng.fio.ifBlank { eng.login },
                                                            fontWeight = FontWeight.Bold,
                                                            fontSize = 13.5.sp,
                                                            lineHeight = 17.sp,
                                                            color = IntraColors.TextPrimary,
                                                            maxLines = 2
                                                        )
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
                                                isMine = isMine,
                                                filterConfigured = teamPrefs.filterConfigured,
                                                onClick = { detailSheetEngineerLogin = eng.login },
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
                                        Text("Сохранить (${draftSelectedLogins.size})", fontSize = 12.sp)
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
                                            Text("Показать всех", fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    ManagerPortalTab.MAP -> {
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
                        val mappedCount = remember(mapEngineers) {
                            mapEngineers.count { e ->
                                val la = e.lastLat
                                val lo = e.lastLon
                                la != null && lo != null && la.isFinite() && lo.isFinite() &&
                                    (kotlin.math.abs(la) >= 0.0001 || kotlin.math.abs(lo) >= 0.0001)
                            }
                        }
                        val selectedMapEngineer = engineers.firstOrNull { it.login == selectedEngineerLogin }

                        Column(modifier = Modifier.fillMaxSize()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(IntraColors.SurfaceWhite)
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    HyperionIcon(icon = HyperionIconType.MAP, size = 16.dp)
                                    Text(
                                        text = "На карте: $mappedCount из ${mapEngineers.size}",
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IntraColors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                MapStyleToggle(
                                    mapStyle = mapStyle,
                                    onStyleChange = portalViewModel::setMapStyle
                                )
                            }
                            HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxWidth()
                            ) {
                                LeafletLiveMapWebView(
                                    engineers = mapEngineers,
                                    selectedLogin = selectedEngineerLogin,
                                    mapStyle = mapStyle,
                                    fitTrigger = fitMapTrigger,
                                    layoutKey = "MAP_FULL",
                                    isVisible = true,
                                    onSelectEngineer = { login ->
                                        portalViewModel.setSelectedEngineerLogin(login)
                                    },
                                    modifier = Modifier.fillMaxSize()
                                )

                                Surface(
                                    onClick = { portalViewModel.triggerFitMap() },
                                    shape = RoundedCornerShape(6.dp),
                                    color = IntraColors.SurfaceWhite.copy(alpha = 0.96f),
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                    shadowElevation = 3.dp,
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(10.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.MyLocation,
                                            contentDescription = null,
                                            tint = IntraColors.BrandPrimary,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = "Показать всех",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IntraColors.BrandPrimary,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                    }
                                }

                                if (selectedMapEngineer != null) {
                                    Surface(
                                        shape = RoundedCornerShape(8.dp),
                                        color = IntraColors.SurfaceWhite,
                                        border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.55f)),
                                        shadowElevation = 6.dp,
                                        modifier = Modifier
                                            .align(Alignment.BottomCenter)
                                            .fillMaxWidth()
                                            .padding(10.dp)
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(10.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(8.dp)
                                                        .clip(CircleShape)
                                                        .background(
                                                            if (selectedMapEngineer.online) IntraColors.EmeraldSuccess else IntraColors.TextTertiary
                                                        )
                                                )
                                                Text(
                                                    text = selectedMapEngineer.fio.ifBlank { selectedMapEngineer.login },
                                                    fontSize = 13.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IntraColors.TextPrimary,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f)
                                                )
                                                Surface(
                                                    shape = RoundedCornerShape(6.dp),
                                                    color = IntraColors.SurfaceMuted,
                                                    modifier = Modifier
                                                        .size(26.dp)
                                                        .clip(RoundedCornerShape(6.dp))
                                                        .clickable { portalViewModel.setSelectedEngineerLogin(null) }
                                                ) {
                                                    Box(contentAlignment = Alignment.Center) {
                                                        Icon(
                                                            Icons.Rounded.Close,
                                                            contentDescription = "Закрыть",
                                                            tint = IntraColors.TextSecondary,
                                                            modifier = Modifier.size(14.dp)
                                                        )
                                                    }
                                                }
                                            }
                                            Text(
                                                text = selectedMapEngineer.lastAddress.ifBlank {
                                                    selectedMapEngineer.lastGeoText.ifBlank { "Адрес не определён" }
                                                },
                                                fontSize = 11.5.sp,
                                                color = IntraColors.TextSecondary,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                OutlinedButton(
                                                    onClick = {
                                                        portalViewModel.openEngineerStatsDetail(
                                                            selectedMapEngineer.login,
                                                            ::handleUnauthorized
                                                        )
                                                    },
                                                    shape = RoundedCornerShape(6.dp),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .height(34.dp)
                                                ) {
                                                    HyperionIcon(icon = HyperionIconType.CHART, size = 14.dp)
                                                    Spacer(modifier = Modifier.width(5.dp))
                                                    Text("Статистика", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                                }
                                                Button(
                                                    onClick = {
                                                        portalViewModel.setGeoFilterLogin(selectedMapEngineer.login)
                                                        portalViewModel.selectTab(ManagerPortalTab.GEO_HISTORY)
                                                    },
                                                    shape = RoundedCornerShape(6.dp),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                    colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary),
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .height(34.dp)
                                                ) {
                                                    HyperionIcon(icon = HyperionIconType.HISTORY, size = 14.dp, onDarkHeader = true)
                                                    Spacer(modifier = Modifier.width(5.dp))
                                                    Text("Маршрут", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    ManagerPortalTab.STATS -> {
                        ManagerStatsTabContent(
                            uiState = uiState,
                            resolvedTeamScope = activeScope,
                            mineCount = myCount,
                            allCount = engineers.size,
                            onSelectScope = { sc ->
                                portalViewModel.setTeamScope(sc)
                                loadStats(sc)
                            },
                            onToggleFilters = portalViewModel::toggleStatsFiltersExpanded,
                            onToggleSummary = portalViewModel::toggleStatsSummaryExpanded,
                            onSearchChange = portalViewModel::setStatsSearch,
                            onSelectPreset = { preset ->
                                portalViewModel.selectStatsPreset(preset)
                                if (preset != StatsPeriodPreset.CUSTOM) {
                                    loadStats()
                                }
                            },
                            onStepDay = { delta ->
                                portalViewModel.stepStatsDay(delta)
                                loadStats()
                            },
                            onPickSingleDay = { activeDatePicker = StatsDatePickerTarget.SINGLE_DAY },
                            onPickRangeFrom = { activeDatePicker = StatsDatePickerTarget.RANGE_FROM },
                            onPickRangeTo = { activeDatePicker = StatsDatePickerTarget.RANGE_TO },
                            onRetry = { loadStats() },
                            onOpenExport = {
                                exportInitialMode = ExportReportMode.REPORT_XLSX
                                showExportDialog = true
                            },
                            onSelectEngineer = { row ->
                                portalViewModel.openEngineerStatsDetail(row.login, ::handleUnauthorized)
                            }
                        )
                    }

                    ManagerPortalTab.GEO_HISTORY -> {
                        val isMineScope = resolvedTeamScope != ManagerTeamScope.ALL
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

                        Column(modifier = Modifier.fillMaxSize()) {
                            Surface(
                                color = IntraColors.SurfaceWhite,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    val defaultEngLabel = if (isMineScope) "Мои ($myCount)" else "Все (${engineers.size})"
                                    val selLabel = scopedGeoEngineers.firstOrNull { it.login == geoFilterLogin }
                                        ?.let { ManagerPortalHelperShortLabel(it) } ?: defaultEngLabel
                                    val hasActiveFilter = geoFilterLogin.isNotBlank() || geoFilterDate.isNotBlank()

                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        Box(modifier = Modifier.weight(1f)) {
                                            Surface(
                                                onClick = { engMenuOpen = true },
                                                shape = RoundedCornerShape(6.dp),
                                                color = IntraColors.SurfaceMuted,
                                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(34.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxSize()
                                                        .padding(horizontal = 8.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween
                                                ) {
                                                    Text(
                                                        text = selLabel,
                                                        fontSize = 11.5.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = IntraColors.TextPrimary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                        modifier = Modifier.weight(1f)
                                                    )
                                                    HyperionIcon(icon = HyperionIconType.USERS, size = 14.dp)
                                                }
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

                                        Surface(
                                            onClick = portalViewModel::toggleGeoMapVisible,
                                            shape = RoundedCornerShape(6.dp),
                                            color = if (geoMapVisible) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                            border = BorderStroke(
                                                if (geoMapVisible) 1.5.dp else 1.dp,
                                                if (geoMapVisible) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                            ),
                                            modifier = Modifier.height(34.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                                            ) {
                                                HyperionIcon(icon = HyperionIconType.MAP, size = 14.dp)
                                                Text(
                                                    text = if (geoMapVisible) "Скрыть" else "Карта",
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IntraColors.TextPrimary,
                                                    maxLines = 1,
                                                    softWrap = false
                                                )
                                            }
                                        }

                                        Surface(
                                            onClick = {
                                                exportInitialMode = ExportReportMode.MAP_ROUTES
                                                showExportDialog = true
                                            },
                                            shape = RoundedCornerShape(6.dp),
                                            color = IntraColors.SkyTint,
                                            border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.55f)),
                                            modifier = Modifier.height(34.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = if (isNarrowPhone) 6.dp else 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                                            ) {
                                                HyperionActionIcon(icon = HyperionActionIconType.EXPORT, size = 14.dp)
                                                if (!isNarrowPhone) {
                                                    Text(
                                                        text = "Выгрузка",
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = IntraColors.SkyText,
                                                        maxLines = 1,
                                                        softWrap = false
                                                    )
                                                }
                                            }
                                        }

                                        Surface(
                                            onClick = { geoFiltersOpen = !geoFiltersOpen },
                                            shape = RoundedCornerShape(6.dp),
                                            color = if (geoFiltersOpen || hasActiveFilter) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                            border = BorderStroke(
                                                if (geoFiltersOpen || hasActiveFilter) 1.5.dp else 1.dp,
                                                if (geoFiltersOpen || hasActiveFilter) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                            ),
                                            modifier = Modifier.height(34.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Tune,
                                                    contentDescription = null,
                                                    tint = IntraColors.BrandPrimary,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                                Text(
                                                    text = if (geoFilterDate.isNotBlank()) geoFilterDate else "Фильтры",
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IntraColors.TextPrimary,
                                                    maxLines = 1,
                                                    softWrap = false
                                                )
                                            }
                                        }
                                    }

                                    AnimatedVisibility(visible = geoFiltersOpen) {
                                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(5.dp)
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
                                                    },
                                                    modifier = Modifier.weight(1f)
                                                )
                                                GeoScopeMiniPill(
                                                    label = "Все (${engineers.size})",
                                                    active = !isMineScope,
                                                    onClick = {
                                                        portalViewModel.setTeamScope(ManagerTeamScope.ALL)
                                                        loadGeoHistory(ManagerTeamScope.ALL)
                                                    },
                                                    modifier = Modifier.weight(1f)
                                                )
                                            }
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                                            ) {
                                                listOf(
                                                    todayStr to "Сегодня",
                                                    yesterdayStr to "Вчера",
                                                    "" to "Все даты"
                                                ).forEach { (dVal, dLbl) ->
                                                    val active = geoFilterDate == dVal
                                                    Surface(
                                                        onClick = {
                                                            portalViewModel.setGeoFilterDate(dVal)
                                                            loadGeoHistory()
                                                        },
                                                        shape = RoundedCornerShape(6.dp),
                                                        color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                                        border = BorderStroke(
                                                            if (active) 1.5.dp else 1.dp,
                                                            if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                                        ),
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .height(32.dp)
                                                    ) {
                                                        Box(contentAlignment = Alignment.Center) {
                                                            Text(
                                                                text = dLbl,
                                                                fontSize = 11.sp,
                                                                fontWeight = FontWeight.Bold,
                                                                color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                                maxLines = 1,
                                                                softWrap = false
                                                            )
                                                        }
                                                    }
                                                }
                                                Surface(
                                                    onClick = { activeDatePicker = StatsDatePickerTarget.GEO_DAY },
                                                    shape = RoundedCornerShape(6.dp),
                                                    color = IntraColors.SurfaceMuted,
                                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                                    modifier = Modifier.height(32.dp)
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = 8.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                                    ) {
                                                        HyperionIcon(icon = HyperionIconType.CALENDAR, size = 14.dp)
                                                        Text("Дата", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = IntraColors.TextPrimary)
                                                    }
                                                }
                                            }
                                            Row(
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                CompactSearchInput(
                                                    value = geoSearchQuery,
                                                    onValueChange = portalViewModel::setGeoSearchQuery,
                                                    placeholder = "Адрес, логин, заявка...",
                                                    modifier = Modifier.weight(1f)
                                                )
                                                Button(
                                                    onClick = { loadGeoHistory() },
                                                    shape = RoundedCornerShape(6.dp),
                                                    modifier = Modifier.height(38.dp),
                                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp)
                                                ) {
                                                    Text("Найти", fontSize = 11.5.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

                            if (geoMapVisible) {
                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 10.dp, vertical = 6.dp)
                                        .height(if (geoMapExpanded) 280.dp else 175.dp)
                                ) {
                                    Box(modifier = Modifier.fillMaxSize()) {
                                        LeafletHistoryMapWebView(
                                            points = chronological,
                                            activeIndex = safeIdx,
                                            mapStyle = mapStyle,
                                            isVisible = true,
                                            onSelectPoint = portalViewModel::setGeoPlayIndex,
                                            modifier = Modifier.fillMaxSize()
                                        )
                                        Surface(
                                            onClick = portalViewModel::toggleGeoMapExpanded,
                                            shape = RoundedCornerShape(6.dp),
                                            color = IntraColors.SurfaceWhite.copy(alpha = 0.94f),
                                            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                            shadowElevation = 2.dp,
                                            modifier = Modifier
                                                .align(Alignment.BottomEnd)
                                                .padding(7.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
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
                                                    text = if (geoMapExpanded) "Свернуть" else "Больше",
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
                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    color = IntraColors.SurfaceWhite,
                                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 10.dp, vertical = 4.dp)
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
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
                                    }
                                }
                            }

                            LazyColumn(
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxWidth()
                            ) {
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
                                                Button(
                                                    onClick = {
                                                        portalViewModel.setTeamScope(ManagerTeamScope.ALL)
                                                        loadGeoHistory(ManagerTeamScope.ALL)
                                                    },
                                                    shape = RoundedCornerShape(6.dp),
                                                    colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
                                                ) {
                                                    Text("Показать всех (${engineers.size})", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                        }
                                    }
                                } else if (isGeoLoading && visibleGeoPoints.isEmpty()) {
                                    item {
                                        Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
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
                                            border = BorderStroke(
                                                if (isActive) 1.5.dp else 1.dp,
                                                if (isActive) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                            ),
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
                                                            .size(20.dp)
                                                            .clip(RoundedCornerShape(6.dp))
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
                                                        text = pt.address.ifBlank {
                                                            "${"%.5f".format(Locale.US, pt.lat)}, ${"%.5f".format(Locale.US, pt.lon)}"
                                                        },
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

                    ManagerPortalTab.ADMIN_LOGS -> {
                        if (isAdmin) {
                            var userMenuOpen by remember { mutableStateOf(false) }
                            LazyColumn(
                                contentPadding = PaddingValues(10.dp),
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
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    HyperionIcon(icon = HyperionIconType.LOGS, size = 16.dp)
                                                    Text(
                                                        text = "Журнал диагностики",
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 13.5.sp,
                                                        color = IntraColors.TextPrimary
                                                    )
                                                }
                                                OutlinedButton(
                                                    onClick = { portalViewModel.selectTab(ManagerPortalTab.ENGINEERS) },
                                                    shape = RoundedCornerShape(6.dp),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                    modifier = Modifier.height(32.dp)
                                                ) {
                                                    Text("К инженерам", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                Box(modifier = Modifier.weight(1f)) {
                                                    OutlinedButton(
                                                        onClick = { userMenuOpen = true },
                                                        modifier = Modifier.fillMaxWidth().height(40.dp),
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
                                                    modifier = Modifier.height(40.dp),
                                                    colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
                                                ) {
                                                    Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                                                    Spacer(modifier = Modifier.width(4.dp))
                                                    Text("CSV", fontSize = 12.sp)
                                                }
                                            }

                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                                            ) {
                                                listOf(
                                                    "" to "Все",
                                                    "error" to "Ошибки",
                                                    "warn" to "Важно",
                                                    "info" to "Инфо"
                                                ).forEach { (lvl, lbl) ->
                                                    val active = logFilterLevel == lvl
                                                    Surface(
                                                        onClick = {
                                                            portalViewModel.setLogFilterLevel(lvl)
                                                            loadAdminLogs()
                                                        },
                                                        shape = RoundedCornerShape(6.dp),
                                                        color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                                        border = BorderStroke(
                                                            if (active) 1.5.dp else 1.dp,
                                                            if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                                        ),
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .height(32.dp)
                                                    ) {
                                                        Box(contentAlignment = Alignment.Center) {
                                                            Text(
                                                                text = lbl,
                                                                fontSize = 11.sp,
                                                                fontWeight = FontWeight.Bold,
                                                                color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                                maxLines = 1,
                                                                softWrap = false
                                                            )
                                                        }
                                                    }
                                                }
                                            }

                                            val (logTodayStr, logYesterdayStr) = remember { DateAndTextFormatter.todayAndYesterdayDateStrings() }
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                                            ) {
                                                listOf(
                                                    logTodayStr to "Сегодня",
                                                    logYesterdayStr to "Вчера",
                                                    "" to "Все даты"
                                                ).forEach { (dVal, dLbl) ->
                                                    val active = logFilterDate == dVal
                                                    Surface(
                                                        onClick = {
                                                            portalViewModel.setLogFilterDate(dVal)
                                                            loadAdminLogs()
                                                        },
                                                        shape = RoundedCornerShape(6.dp),
                                                        color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                                        border = BorderStroke(
                                                            if (active) 1.5.dp else 1.dp,
                                                            if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                                        ),
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .height(32.dp)
                                                    ) {
                                                        Box(contentAlignment = Alignment.Center) {
                                                            Text(
                                                                text = dLbl,
                                                                fontSize = 11.sp,
                                                                fontWeight = FontWeight.Bold,
                                                                color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                                maxLines = 1,
                                                                softWrap = false
                                                            )
                                                        }
                                                    }
                                                }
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
}

private fun ManagerPortalHelperShortLabel(eng: ManagerLiveEngineer): String {
    return com.lantaservice.intra.data.model.ManagerPortalHelper.shortSurnameLabel(eng.fio, eng.login)
}

private fun formatIsoToRu(iso: String): String {
    val parsed = runCatching { LocalDate.parse(iso.trim(), DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        ?: return iso
    return parsed.format(DateTimeFormatter.ofPattern("dd.MM.yyyy", Locale.forLanguageTag("ru-RU")))
}

private fun formatIsoToRuShort(iso: String): String {
    val parsed = runCatching { LocalDate.parse(iso.trim(), DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        ?: return iso
    return parsed.format(DateTimeFormatter.ofPattern("dd.MM", Locale.forLanguageTag("ru-RU")))
}

@Composable
private fun ManagerStatsTabContent(
    uiState: ManagerPortalUiState,
    resolvedTeamScope: ManagerTeamScope,
    mineCount: Int,
    allCount: Int,
    onSelectScope: (ManagerTeamScope) -> Unit,
    onToggleFilters: () -> Unit,
    onToggleSummary: () -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectPreset: (StatsPeriodPreset) -> Unit,
    onStepDay: (Long) -> Unit,
    onPickSingleDay: () -> Unit,
    onPickRangeFrom: () -> Unit,
    onPickRangeTo: () -> Unit,
    onRetry: () -> Unit,
    onOpenExport: () -> Unit,
    onSelectEngineer: (ManagerStatsEngineerRow) -> Unit
) {
    val stats = uiState.statsData
    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val isNarrowPhone = screenWidthDp <= 360
    val isVeryNarrowPhone = screenWidthDp <= 340
    val query = uiState.statsSearch.trim().lowercase()
    val filteredEngineers = remember(stats, query) {
        val list = stats?.engineers.orEmpty()
        if (query.isEmpty()) list
        else list.filter { row ->
            row.fio.lowercase().contains(query) ||
                row.login.lowercase().contains(query) ||
                row.department.lowercase().contains(query)
        }
    }

    val queryArgs = ManagerPortalViewModel.resolveStatsQueryArgs(uiState)
    val isSingleDayMode = queryArgs.useDay
    val displayMineCount = if (allCount > 0) mineCount else (stats?.counts?.mine ?: 0)
    val displayAllCount = if (allCount > 0) allCount else (stats?.counts?.all ?: 0)
    val scopeSummaryLabel = if (resolvedTeamScope == ManagerTeamScope.ALL) "Все" else "Мои"
    val periodSummaryLabel = when {
        uiState.statsPreset == StatsPeriodPreset.TODAY -> "Сегодня"
        uiState.statsPreset == StatsPeriodPreset.YESTERDAY -> "Вчера"
        uiState.statsPreset == StatsPeriodPreset.YESTERDAY_TODAY -> "Вчера и Сегодня"
        uiState.statsPreset == StatsPeriodPreset.DAYS_7 -> "7 дней"
        uiState.statsPreset == StatsPeriodPreset.DAYS_30 -> "30 дней"
        isSingleDayMode -> formatIsoToRu(uiState.statsDay)
        else -> "${formatIsoToRuShort(uiState.statsFrom)} - ${formatIsoToRuShort(uiState.statsTo)}"
    }
    val filtersHighlighted = uiState.statsFiltersExpanded || uiState.statsSearch.isNotBlank()

    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(IntraColors.SurfaceWhite)
                .padding(horizontal = 10.dp, vertical = 5.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(34.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .clickable(onClick = onToggleFilters)
                        .padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    HyperionIcon(icon = HyperionIconType.CALENDAR, size = 14.dp)
                    Text(
                        text = "$periodSummaryLabel - $scopeSummaryLabel",
                        fontSize = if (isNarrowPhone) 11.5.sp else 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                }

                Surface(
                    onClick = onToggleFilters,
                    shape = RoundedCornerShape(6.dp),
                    color = if (filtersHighlighted) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                    border = BorderStroke(
                        if (filtersHighlighted) 1.5.dp else 1.dp,
                        if (filtersHighlighted) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                    ),
                    modifier = Modifier.height(34.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = if (isVeryNarrowPhone) 6.dp else 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Tune,
                            contentDescription = null,
                            tint = IntraColors.BrandPrimary,
                            modifier = Modifier.size(14.dp)
                        )
                        Text(
                            text = "Фильтры",
                            fontSize = if (isNarrowPhone) 10.5.sp else 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary,
                            maxLines = 1,
                            softWrap = false
                        )
                        Icon(
                            imageVector = if (uiState.statsFiltersExpanded) {
                                Icons.Rounded.KeyboardArrowUp
                            } else {
                                Icons.Rounded.KeyboardArrowDown
                            },
                            contentDescription = if (uiState.statsFiltersExpanded) {
                                "Свернуть фильтры"
                            } else {
                                "Развернуть фильтры"
                            },
                            tint = IntraColors.TextSecondary,
                            modifier = Modifier.size(15.dp)
                        )
                    }
                }

                Surface(
                    onClick = onOpenExport,
                    shape = RoundedCornerShape(6.dp),
                    color = IntraColors.SkyTint,
                    border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.55f)),
                    modifier = if (isVeryNarrowPhone) Modifier.size(34.dp) else Modifier.height(34.dp)
                ) {
                    if (isVeryNarrowPhone) {
                        Box(contentAlignment = Alignment.Center) {
                            HyperionActionIcon(
                                icon = HyperionActionIconType.EXPORT,
                                size = 15.dp,
                                contentDescription = "Выгрузка"
                            )
                        }
                    } else {
                        Row(
                            modifier = Modifier.padding(horizontal = if (isNarrowPhone) 6.dp else 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            HyperionActionIcon(icon = HyperionActionIconType.EXPORT, size = 14.dp)
                            Text(
                                text = "Выгрузка",
                                fontSize = if (isNarrowPhone) 10.5.sp else 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = IntraColors.SkyText,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }

            AnimatedVisibility(visible = uiState.statsFiltersExpanded) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(6.dp))
                            .background(IntraColors.SurfaceMuted)
                            .padding(2.dp),
                        horizontalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        listOf(
                            ManagerTeamScope.MINE to "Мои ($displayMineCount)",
                            ManagerTeamScope.ALL to "Все ($displayAllCount)"
                        ).forEach { (sc, title) ->
                            val isSel = if (sc == ManagerTeamScope.ALL) {
                                resolvedTeamScope == ManagerTeamScope.ALL
                            } else {
                                resolvedTeamScope != ManagerTeamScope.ALL
                            }
                            Surface(
                                onClick = { onSelectScope(sc) },
                                shape = RoundedCornerShape(6.dp),
                                color = if (isSel) IntraColors.ActiveSelectionBg else Color.Transparent,
                                border = if (isSel) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(32.dp)
                            ) {
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier.padding(horizontal = 6.dp)
                                ) {
                                    Text(
                                        text = title,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSel) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf(
                            listOf(
                                StatsPeriodPreset.TODAY,
                                StatsPeriodPreset.YESTERDAY,
                                StatsPeriodPreset.YESTERDAY_TODAY
                            ),
                            listOf(
                                StatsPeriodPreset.DAYS_7,
                                StatsPeriodPreset.DAYS_30,
                                StatsPeriodPreset.CUSTOM
                            )
                        ).forEach { rowPresets ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                rowPresets.forEach { preset ->
                                    val active = uiState.statsPreset == preset
                                    Surface(
                                        onClick = { onSelectPreset(preset) },
                                        shape = RoundedCornerShape(6.dp),
                                        color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                        border = BorderStroke(
                                            if (active) 1.5.dp else 1.dp,
                                            if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                        ),
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(32.dp)
                                    ) {
                                        Box(
                                            contentAlignment = Alignment.Center,
                                            modifier = Modifier.padding(horizontal = 2.dp)
                                        ) {
                                            Text(
                                                text = preset.label,
                                                fontSize = if (screenWidthDp <= 340) 9.sp else if (isNarrowPhone) 9.5.sp else 10.5.sp,
                                                letterSpacing = (-0.2).sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (isSingleDayMode) {
                        val todayIso = remember { LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE) }
                        val canGoNext = uiState.statsDay < todayIso
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Surface(
                                onClick = { onStepDay(-1L) },
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier.size(32.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        Icons.Rounded.ChevronLeft,
                                        contentDescription = "Предыдущий день",
                                        tint = IntraColors.BrandPrimary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                            Surface(
                                onClick = onPickSingleDay,
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(32.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxSize(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)
                                ) {
                                    HyperionIcon(icon = HyperionIconType.CALENDAR, size = 14.dp)
                                    Text(
                                        text = formatIsoToRu(uiState.statsDay),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IntraColors.TextPrimary,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                            Surface(
                                onClick = { if (canGoNext) onStepDay(1L) },
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier.size(32.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        Icons.Rounded.ChevronRight,
                                        contentDescription = "Следующий день",
                                        tint = if (canGoNext) IntraColors.BrandPrimary else IntraColors.TextTertiary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    } else if (uiState.statsPreset == StatsPeriodPreset.CUSTOM) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Surface(
                                onClick = onPickRangeFrom,
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(32.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)
                                ) {
                                    HyperionIcon(icon = HyperionIconType.CALENDAR, size = 13.dp)
                                    Text(
                                        text = "С: ${formatIsoToRu(uiState.statsFrom)}",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IntraColors.TextPrimary,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                            Surface(
                                onClick = onPickRangeTo,
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(32.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)
                                ) {
                                    HyperionIcon(icon = HyperionIconType.CALENDAR, size = 13.dp)
                                    Text(
                                        text = "По: ${formatIsoToRu(uiState.statsTo)}",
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

                    CompactSearchInput(
                        value = uiState.statsSearch,
                        onValueChange = onSearchChange,
                        placeholder = "Поиск: инженер, отдел...",
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
        HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

        if (uiState.statsError != null && stats == null) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(16.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(uiState.statsError, color = IntraColors.ErrorRed, fontSize = 13.sp, textAlign = TextAlign.Center)
                    Button(onClick = onRetry, shape = RoundedCornerShape(6.dp)) {
                        Text("Повторить")
                    }
                }
            }
        } else if (uiState.isStatsLoading && stats == null) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
        } else {
            val summary = stats?.summary
            val totalCount = summary?.totalCount ?: 0
            val inProgressCount = summary?.inProgressCount ?: 0
            val completedCount = summary?.completedCount ?: 0
            val overdueCount = summary?.overdueCount ?: 0

            Surface(
                shape = RoundedCornerShape(8.dp),
                color = IntraColors.SurfaceWhite,
                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 10.dp, end = 10.dp, top = 7.dp, bottom = 3.dp)
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(34.dp)
                            .clickable(onClick = onToggleSummary)
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        HyperionIcon(icon = HyperionIconType.CHART, size = 14.dp)
                        Text(
                            text = "Сводка",
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary,
                            maxLines = 1,
                            softWrap = false
                        )
                        Spacer(modifier = Modifier.weight(1f))
                        if (!uiState.statsSummaryExpanded) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                StatsSummaryCompactBadge(
                                    count = totalCount,
                                    description = "Всего заявок",
                                    bgColor = IntraColors.SurfaceMuted,
                                    textColor = IntraColors.TextPrimary,
                                    borderColor = IntraColors.SubtleBorder
                                )
                                StatsSummaryCompactBadge(
                                    count = inProgressCount,
                                    description = "В работе",
                                    bgColor = IntraColors.SkyTint,
                                    textColor = IntraColors.SkyText,
                                    borderColor = IntraColors.BrandPrimary.copy(alpha = 0.35f)
                                )
                                StatsSummaryCompactBadge(
                                    count = completedCount,
                                    description = "Выполнено",
                                    bgColor = IntraColors.EmeraldTint,
                                    textColor = IntraColors.EmeraldDeep,
                                    borderColor = IntraColors.EmeraldSuccess.copy(alpha = 0.40f)
                                )
                                StatsSummaryCompactBadge(
                                    count = overdueCount,
                                    description = "Просрочено",
                                    bgColor = IntraColors.ErrorTint,
                                    textColor = IntraColors.ErrorRed,
                                    borderColor = IntraColors.ErrorRed.copy(alpha = if (overdueCount > 0) 0.50f else 0.28f)
                                )
                            }
                        }
                        Icon(
                            imageVector = if (uiState.statsSummaryExpanded) {
                                Icons.Rounded.KeyboardArrowUp
                            } else {
                                Icons.Rounded.KeyboardArrowDown
                            },
                            contentDescription = if (uiState.statsSummaryExpanded) {
                                "Свернуть сводку"
                            } else {
                                "Развернуть сводку"
                            },
                            tint = IntraColors.TextSecondary,
                            modifier = Modifier.size(16.dp)
                        )
                    }

                    AnimatedVisibility(visible = uiState.statsSummaryExpanded) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    StatsKpiTile(
                                        title = "Всего заявок",
                                        count = totalCount,
                                        icon = HyperionIconType.CALENDAR,
                                        modifier = Modifier.weight(1f)
                                    )
                                    StatsKpiTile(
                                        title = "В работе",
                                        count = inProgressCount,
                                        icon = HyperionIconType.WORK,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    StatsKpiTile(
                                        title = "Выполнено",
                                        count = completedCount,
                                        icon = HyperionIconType.COMPLETED,
                                        modifier = Modifier.weight(1f)
                                    )
                                    StatsKpiTile(
                                        title = "Просрочено",
                                        count = overdueCount,
                                        icon = HyperionIconType.OVERDUE,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            LazyColumn(
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {
                if (stats?.isFallbackFromLive == true) {
                    item(key = "stats_fallback_note") {
                        Text(
                            text = "Показаны текущие данные снимка (сервер не обновил статистику периода).",
                            fontSize = 10.5.sp,
                            color = IntraColors.TextTertiary
                        )
                    }
                }

                if (filteredEngineers.isEmpty()) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = IntraColors.SurfaceWhite,
                            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "Нет данных по инженерам за выбранный период.",
                                color = IntraColors.TextSecondary,
                                fontSize = 12.5.sp,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(16.dp)
                            )
                        }
                    }
                } else {
                    items(filteredEngineers, key = { it.login }) { row ->
                        Surface(
                            onClick = { onSelectEngineer(row) },
                            shape = RoundedCornerShape(8.dp),
                            color = IntraColors.SurfaceWhite,
                            border = BorderStroke(
                                1.dp,
                                if (row.overdueCount > 0) IntraColors.ErrorRed.copy(alpha = 0.40f) else IntraColors.SubtleBorder
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(if (row.online) IntraColors.EmeraldSuccess else IntraColors.TextTertiary)
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = row.fio.ifBlank { row.login },
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IntraColors.TextPrimary,
                                            maxLines = 2
                                        )
                                        if (row.department.isNotBlank()) {
                                            Text(
                                                text = row.department,
                                                fontSize = 11.sp,
                                                color = IntraColors.TextSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                    Icon(
                                        Icons.Rounded.ChevronRight,
                                        contentDescription = null,
                                        tint = IntraColors.TextTertiary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    StatsMiniCell("Всего", row.totalCount, IntraColors.TextPrimary, Modifier.weight(1f))
                                    StatsMiniCell("В работе", row.inProgressCount, IntraColors.SkyText, Modifier.weight(1f))
                                    StatsMiniCell("Выполнено", row.completedCount, IntraColors.EmeraldDeep, Modifier.weight(1f))
                                    StatsMiniCell(
                                        "Просрочено",
                                        row.overdueCount,
                                        if (row.overdueCount > 0) IntraColors.ErrorRed else IntraColors.TextSecondary,
                                        Modifier.weight(1f)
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

@Composable
private fun StatsSummaryCompactBadge(
    count: Int,
    description: String,
    bgColor: Color,
    textColor: Color,
    borderColor: Color
) {
    Surface(
        shape = RoundedCornerShape(5.dp),
        color = bgColor,
        border = BorderStroke(1.dp, borderColor),
        modifier = Modifier.semantics { contentDescription = "$description: $count" }
    ) {
        Text(
            text = count.toString(),
            fontSize = 11.sp,
            fontWeight = FontWeight.ExtraBold,
            color = textColor,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
        )
    }
}

@Composable
private fun StatsKpiTile(
    title: String,
    count: Int,
    icon: HyperionIconType,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        modifier = modifier
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            HyperionIconWell(
                icon = icon,
                size = 28.dp,
                glyphSize = 16.dp
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = count.toString(),
                    fontSize = 17.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IntraColors.TextPrimary,
                    maxLines = 1
                )
            }
        }
    }
}

@Composable
private fun StatsMiniCell(
    label: String,
    count: Int,
    valueColor: Color,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = count.toString(),
                fontSize = 13.sp,
                fontWeight = FontWeight.ExtraBold,
                color = valueColor,
                maxLines = 1
            )
            Text(
                text = label,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Bold,
                color = IntraColors.TextSecondary,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun EngineerLiveDetailDialog(
    engineer: ManagerLiveEngineer,
    maxBodyHeight: Dp = 420.dp,
    onDismiss: () -> Unit,
    onOpenRoute: () -> Unit,
    onOpenPeriodStats: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(8.dp),
        containerColor = IntraColors.SurfaceWhite,
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(if (engineer.online) IntraColors.EmeraldSuccess else IntraColors.TextTertiary)
                )
                Text(
                    text = engineer.fio.ifBlank { engineer.login },
                    fontSize = 15.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextPrimary,
                    maxLines = 2
                )
            }
        },
        text = {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = maxBodyHeight),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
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
                            Text(
                                text = if (engineer.online) "Онлайн на линии" else "Офлайн",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                color = if (engineer.online) IntraColors.EmeraldDeep else IntraColors.TextSecondary
                            )
                            Text(
                                text = engineer.lastAddress.ifBlank { "Адрес не определён" },
                                fontSize = 12.sp,
                                color = IntraColors.TextPrimary
                            )
                            if (engineer.lastLat != null && engineer.lastLon != null) {
                                Text(
                                    text = "GPS: ${"%.5f".format(Locale.US, engineer.lastLat)}, ${"%.5f".format(Locale.US, engineer.lastLon)} (${engineer.lastGeoText.ifBlank { "без времени" }})",
                                    fontSize = 11.sp,
                                    color = IntraColors.TextSecondary
                                )
                            }
                        }
                    }
                }
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        OutlinedButton(
                            onClick = onOpenPeriodStats,
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            HyperionIcon(icon = HyperionIconType.CHART, size = 14.dp)
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("За период", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                        }
                        Button(
                            onClick = onOpenRoute,
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary),
                            modifier = Modifier.weight(1f)
                        ) {
                            HyperionIcon(icon = HyperionIconType.HISTORY, size = 14.dp, onDarkHeader = true)
                            Spacer(modifier = Modifier.width(5.dp))
                            Text("Маршрут", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                        }
                    }
                }
                item {
                    Text(
                        text = "Текущие заявки (${engineer.tickets.size})",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        color = IntraColors.TextPrimary
                    )
                }
                if (engineer.tickets.isEmpty()) {
                    item {
                        Text("Активных заявок в снимке нет.", fontSize = 12.sp, color = IntraColors.TextSecondary)
                    }
                } else {
                    items(engineer.tickets, key = { it.id }) { t ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (t.isOverdue) IntraColors.ErrorTint else IntraColors.SurfaceMuted,
                            border = BorderStroke(
                                1.dp,
                                if (t.isOverdue) IntraColors.ErrorRed.copy(alpha = 0.45f) else IntraColors.SubtleBorder
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(9.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("#${t.id}", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = IntraColors.SkyText)
                                    HyperionBadgeChip(t.statusName.ifBlank { t.bucket }, IntraColors.SkyTint, IntraColors.SkyText)
                                }
                                Text(t.name.ifBlank { "Без названия" }, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = IntraColors.TextPrimary)
                                if (t.deadlineText.isNotBlank()) {
                                    Text(
                                        text = "Срок: ${t.deadlineText}",
                                        fontSize = 11.sp,
                                        color = if (t.isOverdue) IntraColors.ErrorRed else IntraColors.TextSecondary
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Закрыть", fontWeight = FontWeight.Bold, color = IntraColors.BrandPrimary)
            }
        }
    )
}

@Composable
private fun EngineerPeriodStatsDialog(
    login: String,
    liveEngineer: ManagerLiveEngineer?,
    statsData: ManagerStatsResponse?,
    isLoading: Boolean,
    maxBodyHeight: Dp = 420.dp,
    onDismiss: () -> Unit,
    onOpenRoute: () -> Unit
) {
    val engRow = statsData?.engineers?.firstOrNull { it.login.equals(login, ignoreCase = true) }
    val displayTitle = engRow?.fio?.ifBlank { engRow.login }
        ?: liveEngineer?.fio?.ifBlank { liveEngineer.login }
        ?: login
    val tickets: List<ManagerStatsTicketRow> = statsData?.tickets.orEmpty()

    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(8.dp),
        containerColor = IntraColors.SurfaceWhite,
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = displayTitle,
                    fontSize = 15.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IntraColors.TextPrimary,
                    maxLines = 2
                )
                statsData?.period?.label?.takeIf { it.isNotBlank() }?.let { lbl ->
                    Text(
                        text = "Период: $lbl",
                        fontSize = 11.5.sp,
                        color = IntraColors.TextSecondary
                    )
                }
            }
        },
        text = {
            if (isLoading && statsData == null) {
                Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = maxBodyHeight),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            StatsMiniCell("Всего", engRow?.totalCount ?: 0, IntraColors.TextPrimary, Modifier.weight(1f))
                            StatsMiniCell("В работе", engRow?.inProgressCount ?: 0, IntraColors.SkyText, Modifier.weight(1f))
                            StatsMiniCell("Выполнено", engRow?.completedCount ?: 0, IntraColors.EmeraldDeep, Modifier.weight(1f))
                            StatsMiniCell(
                                "Просрочено",
                                engRow?.overdueCount ?: 0,
                                if ((engRow?.overdueCount ?: 0) > 0) IntraColors.ErrorRed else IntraColors.TextSecondary,
                                Modifier.weight(1f)
                            )
                        }
                    }
                    item {
                        Button(
                            onClick = onOpenRoute,
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            HyperionIcon(icon = HyperionIconType.HISTORY, size = 15.dp, onDarkHeader = true)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Открыть маршруты инженера", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    item {
                        Text(
                            text = "Заявки за период (${tickets.size})",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = IntraColors.TextPrimary
                        )
                    }
                    if (tickets.isEmpty()) {
                        item {
                            Text("Заявок за выбранный период не найдено.", fontSize = 12.sp, color = IntraColors.TextSecondary)
                        }
                    } else {
                        items(tickets, key = { "${it.id}_${it.bucket}" }) { t ->
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (t.isOverdue) IntraColors.ErrorTint else IntraColors.SurfaceMuted,
                                border = BorderStroke(
                                    1.dp,
                                    if (t.isOverdue) IntraColors.ErrorRed.copy(alpha = 0.45f) else IntraColors.SubtleBorder
                                ),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(9.dp),
                                    verticalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text("#${t.id}", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = IntraColors.SkyText)
                                        HyperionBadgeChip(t.statusName.ifBlank { t.bucket }, IntraColors.SkyTint, IntraColors.SkyText)
                                    }
                                    Text(t.name.ifBlank { "Без названия" }, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = IntraColors.TextPrimary)
                                    if (t.deadlineText.isNotBlank()) {
                                        Text(
                                            text = "Срок: ${t.deadlineText}",
                                            fontSize = 11.sp,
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
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Закрыть", fontWeight = FontWeight.Bold, color = IntraColors.BrandPrimary)
            }
        }
    )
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
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                CompactBottomNavItem(
                    label = "Инженеры",
                    icon = HyperionIconType.USERS,
                    selected = selectedTab == ManagerPortalTab.ENGINEERS,
                    onClick = { onSelectTab(ManagerPortalTab.ENGINEERS) },
                    modifier = Modifier.weight(1f)
                )
                CompactBottomNavItem(
                    label = "Карта",
                    icon = HyperionIconType.MAP,
                    selected = selectedTab == ManagerPortalTab.MAP,
                    onClick = { onSelectTab(ManagerPortalTab.MAP) },
                    modifier = Modifier.weight(1f)
                )
                CompactBottomNavItem(
                    label = "Статистика",
                    icon = HyperionIconType.CHART,
                    selected = selectedTab == ManagerPortalTab.STATS,
                    onClick = { onSelectTab(ManagerPortalTab.STATS) },
                    modifier = Modifier.weight(1f)
                )
                CompactBottomNavItem(
                    label = "Маршруты",
                    icon = HyperionIconType.HISTORY,
                    selected = selectedTab == ManagerPortalTab.GEO_HISTORY,
                    onClick = { onSelectTab(ManagerPortalTab.GEO_HISTORY) },
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

@Composable
private fun CompactBottomNavItem(
    label: String,
    icon: HyperionIconType,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = if (selected) IntraColors.BrandPrimary.copy(alpha = 0.12f) else Color.Transparent,
        border = if (selected) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
        modifier = modifier
            .height(48.dp)
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 3.dp, vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically)
        ) {
            HyperionIcon(
                icon = icon,
                size = 18.dp
            )
            Text(
                text = label,
                fontSize = 10.5.sp,
                lineHeight = 12.sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (selected) IntraColors.TextPrimary else IntraColors.TextSecondary,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis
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
        modifier = modifier.height(38.dp)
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
                        fontSize = 12.sp,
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
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Normal
                    ),
                    cursorBrush = SolidColor(IntraColors.BrandPrimary),
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (value.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = IntraColors.SurfaceWhite,
                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                    modifier = Modifier
                        .size(26.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { onValueChange("") }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Очистить",
                            tint = IntraColors.TextSecondary,
                            modifier = Modifier.size(14.dp)
                        )
                    }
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
        modifier = Modifier.height(34.dp)
    ) {
        Row(
            modifier = Modifier.padding(2.dp),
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
                    modifier = Modifier.height(28.dp)
                ) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.padding(horizontal = 8.dp)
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
    isMine: Boolean,
    filterConfigured: Boolean,
    onClick: () -> Unit,
    onAddMine: () -> Unit,
    onHideEng: () -> Unit
) {
    val totalCount = engineer.inWorkCount + engineer.completedCount
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (engineer.overdueCount > 0) IntraColors.ErrorRed.copy(alpha = 0.40f) else IntraColors.SubtleBorder
        ),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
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
                            .size(8.dp)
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
                            border = BorderStroke(1.dp, IntraColors.EmeraldSuccess)
                        ) {
                            Text(
                                text = "+ Мои",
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
                            border = BorderStroke(1.dp, IntraColors.SubtleBorder)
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

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                HyperionBadgeChip("Всего: $totalCount", IntraColors.SurfaceMuted, IntraColors.TextPrimary, IntraColors.SubtleBorder)
                HyperionBadgeChip("В работе: ${engineer.inWorkCount}", IntraColors.SkyTint, IntraColors.SkyText)
                HyperionBadgeChip("Выполнено: ${engineer.completedCount}", IntraColors.EmeraldTint, IntraColors.EmeraldDeep)
                if (engineer.overdueCount > 0) {
                    HyperionBadgeChip("Просрочено: ${engineer.overdueCount}", IntraColors.ErrorTint, IntraColors.ErrorRed)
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
                    if (fileName == "leaflet.css" || fileName == "leaflet.min.js" || fileName == "leaflet.js") {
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
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(6.dp),
        color = if (active) IntraColors.ActiveSelectionBg else Color.Transparent,
        border = if (active) BorderStroke(1.5.dp, IntraColors.BrandPrimary) else null,
        modifier = modifier.height(30.dp)
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.padding(horizontal = 8.dp)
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
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Surface(
            onClick = { if (safeIdx > 0) onIndexChange((safeIdx - 1).coerceAtLeast(0)) },
            shape = RoundedCornerShape(6.dp),
            color = if (safeIdx > 0) IntraColors.SkyTint else IntraColors.SurfaceMuted,
            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
            modifier = Modifier.size(28.dp)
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
                    .clip(RoundedCornerShape(4.dp))
                    .background(IntraColors.BrandPrimary)
                    .padding(2.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(IntraColors.SurfaceWhite)
            )
        }
        Surface(
            onClick = { if (safeIdx < maxIdx) onIndexChange((safeIdx + 1).coerceAtMost(maxIdx)) },
            shape = RoundedCornerShape(6.dp),
            color = if (safeIdx < maxIdx) IntraColors.SkyTint else IntraColors.SurfaceMuted,
            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
            modifier = Modifier.size(28.dp)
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ManagerExportDialog(
    uiState: ManagerPortalUiState,
    engineers: List<ManagerLiveEngineer>,
    teamPrefs: com.lantaservice.intra.data.model.ManagerTeamPrefs,
    resolvedTeamScope: ManagerTeamScope,
    initialMode: ExportReportMode,
    repository: IntraRepository,
    portalBaseUrl: String,
    portalToken: String,
    onUnauthorized: (Throwable) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val screenWidthDp = configuration.screenWidthDp
    val isNarrow = screenWidthDp <= 360
    val maxDialogHeight = (configuration.screenHeightDp * 0.88f).dp.coerceIn(360.dp, 620.dp)
    val scope = rememberCoroutineScope()

    val cleanEngineers = remember(engineers) {
        engineers.filterNot {
            ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
        }
    }

    val initialCustomSingleDay =
        uiState.statsPreset == StatsPeriodPreset.CUSTOM && uiState.statsDay.isNotBlank()
    var exportPreset by remember { mutableStateOf(uiState.statsPreset) }
    var exportDay by remember {
        mutableStateOf(if (initialCustomSingleDay) "" else uiState.statsDay)
    }
    var exportFrom by remember {
        mutableStateOf(if (initialCustomSingleDay) uiState.statsDay else uiState.statsFrom)
    }
    var exportTo by remember {
        mutableStateOf(if (initialCustomSingleDay) uiState.statsDay else uiState.statsTo)
    }
    var exportDatePickerTarget by remember { mutableStateOf<ExportDatePickerTarget?>(null) }

    fun selectExportPreset(preset: StatsPeriodPreset) {
        val next = ManagerPortalViewModel.applyStatsPreset(
            st = ManagerPortalUiState(
                statsPreset = exportPreset,
                statsDay = exportDay,
                statsFrom = exportFrom,
                statsTo = exportTo
            ),
            preset = preset
        )
        exportPreset = next.statsPreset
        exportDay = next.statsDay
        exportFrom = next.statsFrom
        exportTo = next.statsTo
    }

    fun applyExportCustomRange(fromIso: String, toIso: String) {
        val f = runCatching { LocalDate.parse(fromIso, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        val t = runCatching { LocalDate.parse(toIso, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        val (safeFrom, safeTo) = if (f != null && t != null && f.isAfter(t)) {
            toIso to fromIso
        } else {
            fromIso to toIso
        }
        exportPreset = StatsPeriodPreset.CUSTOM
        exportDay = ""
        exportFrom = safeFrom
        exportTo = safeTo
    }

    var mode by remember { mutableStateOf(initialMode) }
    var partnerSearch by remember { mutableStateOf("") }
    var pivotGroupBy by remember { mutableStateOf("department") }
    var mapFormat by remember { mutableStateOf(ExportMapFormat.PNG) }
    var isExporting by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf<String?>(null) }

    val defaultLogins = remember(cleanEngineers, teamPrefs, resolvedTeamScope) {
        val mine = cleanEngineers
            .filter { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
            .map { it.login.lowercase() }
            .toSet()
        if (resolvedTeamScope != ManagerTeamScope.ALL && mine.isNotEmpty()) {
            mine
        } else {
            cleanEngineers.map { it.login.lowercase() }.toSet()
        }
    }
    // Initialize selection once when dialog opens; never wipe user checkboxes on 15s live polls
    var selectedLogins by remember { mutableStateOf(defaultLogins) }
    var hasInitializedSelection by remember { mutableStateOf(cleanEngineers.isNotEmpty()) }
    LaunchedEffect(cleanEngineers) {
        val validLogins = cleanEngineers.map { it.login.lowercase() }.toSet()
        if (!hasInitializedSelection && validLogins.isNotEmpty()) {
            selectedLogins = defaultLogins
            hasInitializedSelection = true
        } else if (validLogins.isNotEmpty()) {
            val pruned = selectedLogins.intersect(validLogins)
            if (pruned.size != selectedLogins.size) {
                selectedLogins = pruned
            }
        }
    }

    val filteredPartners = remember(cleanEngineers, partnerSearch) {
        val q = partnerSearch.trim().lowercase()
        if (q.isEmpty()) cleanEngineers
        else cleanEngineers.filter { e ->
            e.fio.lowercase().contains(q) ||
                e.login.lowercase().contains(q) ||
                e.department.lowercase().contains(q)
        }
    }

    val exportPeriodState = ManagerPortalUiState(
        statsPreset = exportPreset,
        statsDay = exportDay,
        statsFrom = exportFrom,
        statsTo = exportTo
    )
    val queryArgs = ManagerPortalViewModel.resolveStatsQueryArgs(exportPeriodState)
    val useDay = queryArgs.useDay
    val dayArg = queryArgs.day
    val fromArg = queryArgs.from
    val toArg = queryArgs.to
    val presetArg = queryArgs.preset
    val periodDisplay = when {
        useDay -> formatIsoToRu(exportDay)
        exportPreset == StatsPeriodPreset.YESTERDAY_TODAY -> {
            val yStart = exportFrom.ifBlank {
                LocalDate.now().minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE)
            }
            val yEnd = exportTo.ifBlank {
                LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)
            }
            "${StatsPeriodPreset.YESTERDAY_TODAY.label} (${formatIsoToRuShort(yStart)} - ${formatIsoToRuShort(yEnd)})"
        }
        exportPreset == StatsPeriodPreset.CUSTOM -> {
            if (exportFrom == exportTo && exportFrom.isNotBlank()) {
                formatIsoToRu(exportFrom)
            } else {
                "${formatIsoToRu(exportFrom)} - ${formatIsoToRu(exportTo)}"
            }
        }
        else -> exportPreset.label
    }

    fun startExport(target: ShareTarget) {
        if (isExporting) return
        if (portalBaseUrl.isBlank() || portalToken.isBlank()) {
            errorText = "Не настроен адрес сервера VPS или отсутствует токен"
            return
        }
        val activeLogins = selectedLogins
            .filterNot { ManagerPortalHelper.isExcludedEngineerIdentity(it, "") }
            .toSet()
        if (activeLogins.isEmpty()) {
            errorText = "Выберите хотя бы одного подрядчика / инженера из списка"
            return
        }
        errorText = null
        isExporting = true
        val tzOffset = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60_000
        val stamp = LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE)

        scope.launch {
            try {
                when (mode) {
                    ExportReportMode.REPORT_XLSX -> {
                        statusText = "Загрузка отчёта XLSX..."
                        val url = repository.portalClient.buildExportStatsXlsxUrl(
                            baseUrl = portalBaseUrl,
                            preset = presetArg,
                            day = dayArg,
                            from = fromArg,
                            to = toArg,
                            scope = "all",
                            logins = activeLogins,
                            tzOffsetMinutes = tzOffset
                        )
                        val file = repository.portalClient.downloadBinaryExport(
                            url = url,
                            token = portalToken,
                            fileName = "intraservice_report_$stamp.xlsx",
                            cacheDir = context.cacheDir
                        ).getOrThrow()
                        statusText = "Готово к отправке"
                        ReportExportHelper.shareExportFile(
                            context = context,
                            file = file,
                            mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            caption = "Отчет IntraService ($periodDisplay)",
                            target = target
                        )
                    }

                    ExportReportMode.PIVOT_XLSX -> {
                        statusText = "Формирование сводной таблицы XLSX..."
                        val url = repository.portalClient.buildExportPivotXlsxUrl(
                            baseUrl = portalBaseUrl,
                            preset = presetArg,
                            day = dayArg,
                            from = fromArg,
                            to = toArg,
                            scope = "all",
                            logins = activeLogins,
                            groupBy = pivotGroupBy,
                            tzOffsetMinutes = tzOffset
                        )
                        val file = repository.portalClient.downloadBinaryExport(
                            url = url,
                            token = portalToken,
                            fileName = "intraservice_pivot_$stamp.xlsx",
                            cacheDir = context.cacheDir
                        ).getOrThrow()
                        statusText = "Готово к отправке"
                        ReportExportHelper.shareExportFile(
                            context = context,
                            file = file,
                            mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            caption = "Сводная таблица IntraService ($periodDisplay)",
                            target = target
                        )
                    }

                    ExportReportMode.MAP_ROUTES -> {
                        if (mapFormat == ExportMapFormat.PNG) {
                            statusText = "Загрузка маршрутов и отрисовка PNG-карты..."
                            val routesData = repository.portalClient.fetchExportRoutesData(
                                baseUrl = portalBaseUrl,
                                token = portalToken,
                                preset = presetArg,
                                day = dayArg,
                                from = fromArg,
                                to = toArg,
                                scope = "all",
                                logins = activeLogins,
                                tzOffsetMinutes = tzOffset
                            )
                            val pngFile = ReportExportHelper.renderRoutesMapPng(
                                context = context,
                                data = routesData,
                                fileName = "intraservice_routes_$stamp.png"
                            )
                            statusText = "PNG-карта сформирована"
                            ReportExportHelper.shareExportFile(
                                context = context,
                                file = pngFile,
                                mimeType = "image/png",
                                caption = "Карта маршрутов и статистика ($periodDisplay)",
                                target = target
                            )
                        } else {
                            statusText = "Загрузка HTML-отчёта карты..."
                            val url = repository.portalClient.buildExportMapReportHtmlUrl(
                                baseUrl = portalBaseUrl,
                                preset = presetArg,
                                day = dayArg,
                                from = fromArg,
                                to = toArg,
                                scope = "all",
                                logins = activeLogins,
                                tzOffsetMinutes = tzOffset
                            )
                            val htmlFile = repository.portalClient.downloadBinaryExport(
                                url = url,
                                token = portalToken,
                                fileName = "intraservice_map_report_$stamp.html",
                                cacheDir = context.cacheDir
                            ).getOrThrow()
                            statusText = "HTML-отчёт готов"
                            ReportExportHelper.shareExportFile(
                                context = context,
                                file = htmlFile,
                                mimeType = "text/html",
                                caption = "Карта маршрутов HTML ($periodDisplay)",
                                target = target
                            )
                        }
                    }
                }
            } catch (err: Throwable) {
                if (err is PortalAuthRejectedException && err.httpCode == 401) {
                    onDismiss()
                    onUnauthorized(err)
                } else {
                    val msg = err.message ?: "Не удалось сформировать отчёт"
                    errorText = msg
                    statusText = ""
                    Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
                }
            } finally {
                isExporting = false
            }
        }
    }

    Dialog(
        onDismissRequest = { if (!isExporting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            shape = RoundedCornerShape(8.dp),
            color = IntraColors.SurfaceWhite,
            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
            shadowElevation = 10.dp,
            modifier = Modifier
                .fillMaxWidth(0.95f)
                .heightIn(max = maxDialogHeight)
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Pinned top title bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(IntraColors.BackgroundIce)
                        .padding(horizontal = if (isNarrow) 10.dp else 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    HyperionActionIcon(icon = HyperionActionIconType.EXPORT, size = 18.dp)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Выгрузка и отправка отчётов",
                            fontSize = if (isNarrow) 13.5.sp else 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Период: $periodDisplay",
                            fontSize = 11.sp,
                            color = IntraColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = IntraColors.SurfaceWhite,
                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                        modifier = Modifier
                            .size(30.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .clickable(enabled = !isExporting) { onDismiss() }
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Закрыть",
                                tint = IntraColors.TextSecondary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
                HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

                // Pinned 3 mode tabs
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    ExportReportMode.entries.forEach { tabMode ->
                        val active = mode == tabMode
                        Surface(
                            onClick = { if (!isExporting) mode = tabMode },
                            shape = RoundedCornerShape(6.dp),
                            color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                            border = BorderStroke(
                                if (active) 1.5.dp else 1.dp,
                                if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .height(34.dp)
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.padding(horizontal = 4.dp)
                            ) {
                                Text(
                                    text = tabMode.label,
                                    fontSize = if (isNarrow) 10.5.sp else 11.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }

                // Scrollable middle body
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "Период выгрузки",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf(
                            listOf(
                                StatsPeriodPreset.TODAY,
                                StatsPeriodPreset.YESTERDAY,
                                StatsPeriodPreset.YESTERDAY_TODAY
                            ),
                            listOf(
                                StatsPeriodPreset.DAYS_7,
                                StatsPeriodPreset.DAYS_30,
                                StatsPeriodPreset.CUSTOM
                            )
                        ).forEach { rowPresets ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                rowPresets.forEach { preset ->
                                    val active = exportPreset == preset
                                    Surface(
                                        onClick = { if (!isExporting) selectExportPreset(preset) },
                                        shape = RoundedCornerShape(6.dp),
                                        color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                        border = BorderStroke(
                                            if (active) 1.5.dp else 1.dp,
                                            if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                        ),
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(32.dp)
                                    ) {
                                        Box(
                                            contentAlignment = Alignment.Center,
                                            modifier = Modifier.padding(horizontal = 2.dp)
                                        ) {
                                            Text(
                                                text = preset.label,
                                                fontSize = if (screenWidthDp <= 340) 9.sp else if (isNarrow) 9.5.sp else 10.5.sp,
                                                letterSpacing = (-0.2).sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (exportPreset == StatsPeriodPreset.CUSTOM) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Surface(
                                onClick = { if (!isExporting) exportDatePickerTarget = ExportDatePickerTarget.FROM },
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(32.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxSize().padding(horizontal = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)
                                ) {
                                    HyperionIcon(icon = HyperionIconType.CALENDAR, size = 13.dp)
                                    Text(
                                        text = "С: ${formatIsoToRu(exportFrom)}",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IntraColors.TextPrimary,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                            Surface(
                                onClick = { if (!isExporting) exportDatePickerTarget = ExportDatePickerTarget.TO },
                                shape = RoundedCornerShape(6.dp),
                                color = IntraColors.SurfaceMuted,
                                border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(32.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxSize().padding(horizontal = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)
                                ) {
                                    HyperionIcon(icon = HyperionIconType.CALENDAR, size = 13.dp)
                                    Text(
                                        text = "По: ${formatIsoToRu(exportTo)}",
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

                    if (mode == ExportReportMode.REPORT_XLSX) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.SkyTint,
                            border = BorderStroke(1.dp, IntraColors.BrandPrimary.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "XLSX: сводка и детализация заявок по выбранным подрядчикам.",
                                fontSize = 11.sp,
                                color = IntraColors.TextPrimary,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
                            )
                        }
                    }

                    if (mode == ExportReportMode.PIVOT_XLSX) {
                        Text(
                            text = "Группировка сводной таблицы",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            listOf(
                                "department" to "По подразделениям",
                                "partner" to "По партнерам"
                            ).forEach { (key, label) ->
                                val active = pivotGroupBy == key
                                Surface(
                                    onClick = { if (!isExporting) pivotGroupBy = key },
                                    shape = RoundedCornerShape(6.dp),
                                    color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                    border = BorderStroke(
                                        if (active) 1.5.dp else 1.dp,
                                        if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                    ),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(34.dp)
                                ) {
                                    Box(
                                        contentAlignment = Alignment.Center,
                                        modifier = Modifier.padding(horizontal = 4.dp)
                                    ) {
                                        Text(
                                            text = label,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                            maxLines = 1,
                                            softWrap = false,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (mode == ExportReportMode.MAP_ROUTES) {
                        Text(
                            text = "Формат выгрузки карты",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            ExportMapFormat.entries.forEach { fmt ->
                                val active = mapFormat == fmt
                                Surface(
                                    onClick = { if (!isExporting) mapFormat = fmt },
                                    shape = RoundedCornerShape(6.dp),
                                    color = if (active) IntraColors.ActiveSelectionBg else IntraColors.SurfaceMuted,
                                    border = BorderStroke(
                                        if (active) 1.5.dp else 1.dp,
                                        if (active) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                    ),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(34.dp)
                                ) {
                                    Box(
                                        contentAlignment = Alignment.Center,
                                        modifier = Modifier.padding(horizontal = 4.dp)
                                    ) {
                                        Text(
                                            text = fmt.label,
                                            fontSize = if (isNarrow) 10.sp else 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (active) IntraColors.TextPrimary else IntraColors.TextSecondary,
                                            maxLines = 1,
                                            softWrap = false,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Подрядчики / инженеры (${selectedLogins.size} из ${cleanEngineers.size})",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                    }
                    CompactSearchInput(
                        value = partnerSearch,
                        onValueChange = { partnerSearch = it },
                        placeholder = "Поиск подрядчика, отдела...",
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Surface(
                            onClick = {
                                if (!isExporting) {
                                    selectedLogins = cleanEngineers.map { it.login.lowercase() }.toSet()
                                }
                            },
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.SurfaceMuted,
                            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                            modifier = Modifier.weight(1f).height(30.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text("Все", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = IntraColors.TextPrimary)
                            }
                        }
                        Surface(
                            onClick = {
                                if (!isExporting) {
                                    selectedLogins = cleanEngineers
                                        .filter { teamPrefs.selectedLogins.contains(it.login.lowercase()) }
                                        .map { it.login.lowercase() }
                                        .toSet()
                                }
                            },
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.SurfaceMuted,
                            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                            modifier = Modifier.weight(1f).height(30.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text("Мои", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = IntraColors.SkyText)
                            }
                        }
                        Surface(
                            onClick = { if (!isExporting) selectedLogins = emptySet() },
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.SurfaceMuted,
                            border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                            modifier = Modifier.weight(1f).height(30.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text("Сбросить", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = IntraColors.ErrorRed)
                            }
                        }
                    }

                    if (filteredPartners.isEmpty()) {
                        Text(
                            text = "Подрядчики не найдены",
                            fontSize = 11.5.sp,
                            color = IntraColors.TextSecondary,
                            modifier = Modifier.padding(vertical = 4.dp)
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            filteredPartners.forEach { eng ->
                                val canon = eng.login.lowercase()
                                val checked = selectedLogins.contains(canon)
                                val subtitle = if (eng.department.isNotBlank()) {
                                    "${eng.login} - ${eng.department}"
                                } else {
                                    eng.login
                                }
                                Surface(
                                    onClick = {
                                        if (!isExporting) {
                                            selectedLogins = if (checked) selectedLogins - canon else selectedLogins + canon
                                        }
                                    },
                                    shape = RoundedCornerShape(6.dp),
                                    color = if (checked) IntraColors.ActiveSelectionBg else IntraColors.SurfaceWhite,
                                    border = BorderStroke(
                                        if (checked) 1.5.dp else 1.dp,
                                        if (checked) IntraColors.BrandPrimary else IntraColors.SubtleBorder
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 44.dp)
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 8.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Checkbox(
                                            checked = checked,
                                            onCheckedChange = { isChk ->
                                                if (!isExporting) {
                                                    selectedLogins = if (isChk) selectedLogins + canon else selectedLogins - canon
                                                }
                                            },
                                            modifier = Modifier.size(24.dp)
                                        )
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(1.dp)
                                        ) {
                                            Text(
                                                text = eng.fio.ifBlank { eng.login },
                                                fontSize = 12.sp,
                                                lineHeight = 15.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = IntraColors.TextPrimary,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = subtitle,
                                                fontSize = 10.sp,
                                                lineHeight = 13.sp,
                                                color = IntraColors.TextSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (isExporting) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            LinearProgressIndicator(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(4.dp)),
                                color = IntraColors.BrandPrimary,
                                trackColor = IntraColors.SubtleBorder
                            )
                            if (statusText.isNotBlank()) {
                                Text(
                                    text = statusText,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = IntraColors.SkyText
                                )
                            }
                        }
                    }

                    if (!errorText.isNullOrBlank()) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.ErrorTint,
                            border = BorderStroke(1.dp, IntraColors.ErrorRed.copy(alpha = 0.45f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = errorText.orEmpty(),
                                fontSize = 11.5.sp,
                                color = IntraColors.ErrorRed,
                                modifier = Modifier.padding(8.dp)
                            )
                        }
                    }
                }

                HorizontalDivider(color = IntraColors.SubtleBorder, thickness = 1.dp)

                // Pinned bottom share action bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(IntraColors.BackgroundIce)
                        .padding(horizontal = 10.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Button(
                        onClick = { startExport(ShareTarget.TELEGRAM) },
                        enabled = !isExporting,
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF0284C7),
                            contentColor = Color.White
                        ),
                        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp),
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                    ) {
                        HyperionActionIcon(
                            icon = HyperionActionIconType.TELEGRAM,
                            size = 15.dp,
                            onDarkHeader = true
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "Telegram",
                            fontSize = if (isNarrow) 10.5.sp else 11.5.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Button(
                        onClick = { startExport(ShareTarget.MAX) },
                        enabled = !isExporting,
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF4F46E5),
                            contentColor = Color.White
                        ),
                        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp),
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                    ) {
                        HyperionActionIcon(
                            icon = HyperionActionIconType.MAX,
                            size = 15.dp,
                            onDarkHeader = true
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "MAX",
                            fontSize = if (isNarrow) 10.5.sp else 11.5.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Button(
                        onClick = { startExport(ShareTarget.SYSTEM) },
                        enabled = !isExporting,
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF059669),
                            contentColor = Color.White
                        ),
                        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp),
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                    ) {
                        HyperionActionIcon(
                            icon = HyperionActionIconType.SHARE,
                            size = 15.dp,
                            onDarkHeader = true
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "Поделиться",
                            fontSize = if (isNarrow) 10.sp else 11.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }
    }

    exportDatePickerTarget?.let { target ->
        val initialIso = when (target) {
            ExportDatePickerTarget.FROM -> exportFrom
            ExportDatePickerTarget.TO -> exportTo
        }
        val initialMillis = runCatching {
            LocalDate.parse(initialIso, DateTimeFormatter.ISO_LOCAL_DATE)
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant()
                .toEpochMilli()
        }.getOrElse { System.currentTimeMillis() }

        val pickerState = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
        DatePickerDialog(
            onDismissRequest = { exportDatePickerTarget = null },
            confirmButton = {
                TextButton(
                    onClick = {
                        val ms = pickerState.selectedDateMillis
                        if (ms != null) {
                            val picked = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate()
                            val isoStr = picked.format(DateTimeFormatter.ISO_LOCAL_DATE)
                            when (target) {
                                ExportDatePickerTarget.FROM -> applyExportCustomRange(isoStr, exportTo)
                                ExportDatePickerTarget.TO -> applyExportCustomRange(exportFrom, isoStr)
                            }
                        }
                        exportDatePickerTarget = null
                    }
                ) {
                    Text("Выбрать", fontWeight = FontWeight.Bold, color = IntraColors.BrandPrimary)
                }
            },
            dismissButton = {
                TextButton(onClick = { exportDatePickerTarget = null }) {
                    Text("Отмена")
                }
            }
        ) {
            DatePicker(state = pickerState)
        }
    }
}
