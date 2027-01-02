package com.lantaservice.intra.ui.tasks

import android.content.res.Configuration
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.lantaservice.intra.data.model.TicketItem
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.network.IntraConnectionManager
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.data.update.UpdateUiState
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.IntraHeaderBanner
import com.lantaservice.intra.ui.components.intraHeaderInsetsPadding
import com.lantaservice.intra.ui.components.PriorityDotAndLabel
import com.lantaservice.intra.ui.components.ShimmerTicketCard
import com.lantaservice.intra.ui.components.StatusPill
import com.lantaservice.intra.ui.theme.HyperionIcon
import com.lantaservice.intra.ui.theme.HyperionIconType
import com.lantaservice.intra.ui.theme.HyperionIconWell
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.ui.theme.LocalIntraDarkTheme
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.ui.theme.stormOpticalDotGrid
import com.lantaservice.intra.util.DateAndTextFormatter
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskListScreen(
    session: UserSession,
    viewModel: TaskListViewModel,
    hasAvailableUpdate: Boolean = false,
    updateState: UpdateUiState = UpdateUiState.Idle,
    notificationsEnabled: Boolean = true,
    themeMode: String = StormThemeRegistry.DEFAULT_THEME_ID,
    onThemeModeChange: (String) -> Unit = {},
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    onAccentHexChange: (String) -> Unit = {},
    iconPack: String = StormThemeRegistry.DEFAULT_ICON_PACK,
    onIconPackChange: (String) -> Unit = {},
    onEnableNotifications: () -> Unit = {},
    onOpenUpdateDialog: () -> Unit = {},
    onCheckUpdate: () -> Unit = {},
    onOpenTicket: (Int) -> Unit,
    canSwitchToManager: Boolean = false,
    canReturnToManagerOnBack: Boolean = false,
    onSwitchToManager: () -> Unit = {},
    onExitApp: () -> Unit = {}
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val isLandscape = configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    val isNarrowPhone = configuration.screenWidthDp <= 360
    var showLogoutConfirm by remember { mutableStateOf(false) }
    var showAboutDialog by remember { mutableStateOf(false) }
    val listStatesByTab = remember { mutableMapOf<TicketTab, LazyListState>() }
    val tabBackStack = remember { mutableStateListOf<TicketTab>() }
    var lastBackToastMs by remember { mutableLongStateOf(0L) }

    fun selectTabWithHistory(nextTab: TicketTab) {
        if (nextTab == state.selectedTab) return
        if (tabBackStack.lastOrNull() != state.selectedTab) {
            tabBackStack.add(state.selectedTab)
            if (tabBackStack.size > 20) {
                tabBackStack.removeAt(0)
            }
        }
        viewModel.selectTab(nextTab)
    }

    BackHandler(enabled = true) {
        when {
            showAboutDialog -> showAboutDialog = false
            showLogoutConfirm -> showLogoutConfirm = false
            tabBackStack.isNotEmpty() -> {
                val prevTab = tabBackStack.removeAt(tabBackStack.lastIndex)
                viewModel.selectTab(prevTab)
            }
            canReturnToManagerOnBack && canSwitchToManager -> {
                onSwitchToManager()
            }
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

    if (showAboutDialog) {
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
            onDismiss = { showAboutDialog = false }
        )
    }

    // Automatic 1-minute refresh while app is in foreground
    LaunchedEffect(lifecycleOwner) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                delay(60_000L)
                viewModel.silentAutoRefresh()
            }
        }
    }

    if (showLogoutConfirm) {
        AlertDialog(
            onDismissRequest = { showLogoutConfirm = false },
            title = { Text("Выйти из приложения?") },
            text = { Text("Текущая сессия будет завершена, а приложение полностью закрыто.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLogoutConfirm = false
                        onExitApp()
                    }
                ) {
                    Text("Выйти", color = IntraColors.ErrorRed)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutConfirm = false }) {
                    Text("Отмена")
                }
            }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(IntraColors.BackgroundIce)
            .stormOpticalDotGrid(isDark = LocalIntraDarkTheme.current)
            .navigationBarsPadding()
    ) {
        IntraHeaderBanner(modifier = Modifier.fillMaxWidth()) {
            val roleLabel = when {
                session.isAdminRole -> "Администратор"
                session.isManagerRole -> "Менеджер"
                else -> session.position?.takeIf { it.isNotBlank() } ?: "Инженер"
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .intraHeaderInsetsPadding()
                    .padding(
                        horizontal = when {
                            isLandscape -> 14.dp
                            isNarrowPhone -> 8.dp
                            else -> 12.dp
                        },
                        vertical = if (isLandscape) 4.dp else 6.dp
                    ),
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Box(contentAlignment = Alignment.BottomEnd) {
                        Surface(
                            modifier = Modifier.size(28.dp),
                            shape = RoundedCornerShape(6.dp),
                            color = Color.White.copy(alpha = 0.22f),
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.34f))
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = DateAndTextFormatter.initialsOf(session.displayName),
                                    color = Color.White,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(IntraColors.EmeraldSuccess)
                        )
                    }
                    Text(
                        text = session.displayName.ifBlank { session.login },
                        color = Color.White,
                        fontSize = 14.sp,
                        lineHeight = 16.5.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = if (isLandscape) 1 else 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = roleLabel,
                            color = Color.White.copy(alpha = 0.90f),
                            fontSize = 11.5.sp,
                            lineHeight = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (shouldShowEngineerGpsBadge(canSwitchToManager)) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = Color.White.copy(alpha = 0.18f),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.30f))
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(6.dp)
                                            .clip(CircleShape)
                                            .background(IntraColors.EmeraldSuccess)
                                    )
                                    Text(
                                        text = "Геолокация",
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        }
                    }

                    TaskListHeaderBadges(
                        canSwitchToManager = canSwitchToManager,
                        hasAvailableUpdate = hasAvailableUpdate,
                        compact = isNarrowPhone,
                        onSwitchToManager = onSwitchToManager,
                        onOpenUpdateDialog = onOpenUpdateDialog,
                        onOpenSettings = { showAboutDialog = true },
                        onRefresh = {
                            viewModel.loadTickets(isPullToRefresh = true)
                            onCheckUpdate()
                        },
                        onLogout = { showLogoutConfirm = true }
                    )
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(IntraColors.SurfaceWhite)
                .padding(
                    horizontal = if (isLandscape) 14.dp else 10.dp,
                    vertical = if (isLandscape) 4.dp else 6.dp
                ),
            verticalArrangement = Arrangement.spacedBy(if (isLandscape) 4.dp else 5.dp)
        ) {
            val updatedStatusText = when {
                state.isAutoRefreshing -> "Синхронизация..."
                state.lastUpdatedTime.isNotBlank() -> "Обновлено: ${state.lastUpdatedTime}"
                else -> ""
            }
            CompactSearchField(
                query = state.searchQuery,
                onQueryChange = viewModel::onSearchQueryChange,
                statusBadgeText = updatedStatusText,
                isSyncing = state.isAutoRefreshing,
                compact = isLandscape,
                modifier = Modifier.fillMaxWidth()
            )

            TicketTabSwitcher(
                selectedTab = state.selectedTab,
                countOf = state::countOf,
                showAllManagerTabs = canSwitchToManager,
                compact = isLandscape,
                narrow = isNarrowPhone,
                onSelectTab = ::selectTabWithHistory,
                modifier = Modifier.fillMaxWidth()
            )

            if (state.searchQuery.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = IntraColors.SkyTint,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (state.searchScopedToTab) {
                                "Раздел «${state.selectedTab.label}»: найдено ${state.selectedTabMatchCount}"
                            } else {
                                "Поиск по всем разделам: найдено ${state.totalSearchMatches}"
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = IntraColors.BrandBlueDeep,
                            modifier = Modifier.weight(1f)
                        )
                        if (state.searchScopedToTab && state.totalSearchMatches > state.selectedTabMatchCount) {
                            TextButton(
                                onClick = viewModel::showAllSearchMatches,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                            ) {
                                Text(
                                    text = "Показать все (${state.totalSearchMatches})",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = IntraColors.BrandPrimary
                                )
                            }
                        }
                    }
                }
            }
        }

        AnimatedVisibility(visible = !notificationsEnabled) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 5.dp),
                shape = RoundedCornerShape(8.dp),
                color = IntraColors.WarningTint,
                border = BorderStroke(1.dp, IntraColors.WarningAmber.copy(alpha = 0.45f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.NotificationsOff,
                            contentDescription = null,
                            tint = IntraColors.WarningAmber,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Уведомления о новых заявках и сроках отключены",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            color = IntraColors.TextPrimary
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    TextButton(
                        onClick = onEnableNotifications,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = "Включить",
                            color = IntraColors.BrandPrimary,
                            fontWeight = FontWeight.Bold,
                            style = MaterialTheme.typography.labelMedium
                        )
                    }
                }
            }
        }

        AnimatedVisibility(visible = updateState !is UpdateUiState.Idle) {
            UpdateAvailableBanner(
                state = updateState,
                onClick = onOpenUpdateDialog
            )
        }

        AnimatedVisibility(visible = state.outboxCount > 0) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                shape = RoundedCornerShape(8.dp),
                color = IntraColors.WarningTint,
                border = BorderStroke(1.dp, IntraColors.WarningAmber.copy(alpha = 0.45f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (state.isSyncingOutbox) {
                            CircularProgressIndicator(
                                color = IntraColors.WarningAmber,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.CloudUpload,
                                contentDescription = null,
                                tint = IntraColors.WarningAmber,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (state.isSyncingOutbox) {
                                "Отправка отложенных заявок (${state.outboxCount})..."
                            } else {
                                "Ожидают отправки в Интру: ${state.outboxCount}"
                            },
                            color = IntraColors.TextPrimary,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium
                        )
                    }
                    if (!state.isSyncingOutbox) {
                        TextButton(onClick = viewModel::syncOutboxNow) {
                            Text("Отправить", color = IntraColors.WarningAmber, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        AnimatedVisibility(visible = state.isResolvingHistory || state.isAutoRefreshing) {
            LinearProgressIndicator(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(2.dp),
                color = IntraColors.BrandCyan,
                trackColor = IntraColors.SubtleBorder
            )
        }

        AnimatedVisibility(visible = state.errorMessage != null) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                shape = RoundedCornerShape(8.dp),
                color = IntraColors.ErrorTint
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ErrorOutline,
                                contentDescription = null,
                                tint = IntraColors.ErrorRed,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = state.errorMessage.orEmpty(),
                                color = IntraColors.ErrorRed,
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        TextButton(onClick = { viewModel.loadTickets(isPullToRefresh = false) }) {
                            Text("Повторить")
                        }
                    }
                    if (state.showVpnSettingsHint) {
                        TextButton(onClick = { IntraConnectionManager.openVpnSettings(context) }) {
                            Text("Открыть настройки VPN", color = IntraColors.ErrorRed)
                        }
                    }
                }
            }
        }

        PullToRefreshBox(
            isRefreshing = state.isRefreshing,
            onRefresh = {
                viewModel.loadTickets(isPullToRefresh = true)
                onCheckUpdate()
            },
            modifier = Modifier.fillMaxSize()
        ) {
            when {
                state.isLoading -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(
                            count = 5,
                            key = { idx -> "shimmer_$idx" },
                            contentType = { "shimmer_card" }
                        ) { ShimmerTicketCard() }
                    }
                }
                state.visibleTickets.isEmpty() -> {
                    EmptyTicketsState(
                        selectedTab = state.selectedTab,
                        hasSearchQuery = state.searchQuery.isNotBlank(),
                        onRefresh = { viewModel.loadTickets(isPullToRefresh = false) }
                    )
                }
                else -> {
                    AnimatedContent(
                        targetState = Pair(state.selectedTab, state.searchScopedToTab),
                        transitionSpec = {
                            fadeIn(tween(110)) togetherWith fadeOut(tween(80))
                        },
                        label = "tab_list_transition"
                    ) { (tabForPane, _) ->
                        val itemsForTab = state.visibleTickets
                        if (itemsForTab.isEmpty()) {
                            EmptyTicketsState(
                                selectedTab = tabForPane,
                                hasSearchQuery = state.searchQuery.isNotBlank(),
                                onRefresh = { viewModel.loadTickets(isPullToRefresh = false) }
                            )
                        } else {
                            val tabListState = remember(tabForPane) {
                                listStatesByTab.getOrPut(tabForPane) { LazyListState() }
                            }
                            LazyColumn(
                                state = tabListState,
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                items(
                                    items = itemsForTab,
                                    key = { it.id },
                                    contentType = { "ticket_card" }
                                ) { ticket ->
                                    TicketCard(
                                        ticket = ticket,
                                        queuedEntry = state.outboxByTaskId[ticket.id],
                                        onClick = { onOpenTicket(ticket.id) },
                                        modifier = Modifier.animateItem()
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
private fun UpdateAvailableBanner(
    state: UpdateUiState,
    onClick: () -> Unit
) {
    val isError = state is UpdateUiState.Error
    val titleText = when (state) {
        is UpdateUiState.Available -> "Доступно обновление ${state.info.versionName}"
        is UpdateUiState.Downloading -> {
            val pct = if (state.progress >= 0f) " (${(state.progress * 100f).toInt()}%)" else ""
            "Загрузка обновления ${state.info.versionName}$pct"
        }
        is UpdateUiState.ReadyToInstall -> "Обновление ${state.info.versionName} готово"
        is UpdateUiState.Error -> "Ошибка загрузки ${state.info.versionName}"
        UpdateUiState.Idle -> return
    }
    val subtitleText = when (state) {
        is UpdateUiState.Available -> "Нажмите, чтобы посмотреть изменения и установить"
        is UpdateUiState.Downloading -> "Нажмите, чтобы открыть ход загрузки"
        is UpdateUiState.ReadyToInstall -> "Нажмите для запуска установки"
        is UpdateUiState.Error -> "Нажмите, чтобы повторить загрузку"
        UpdateUiState.Idle -> ""
    }
    val actionLabel = when (state) {
        is UpdateUiState.ReadyToInstall -> "Установить"
        is UpdateUiState.Downloading -> "Открыть"
        is UpdateUiState.Error -> "Повтор"
        else -> "Обновить"
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(8.dp),
        color = if (isError) IntraColors.ErrorTint else IntraColors.EmeraldTint,
        border = BorderStroke(
            1.dp,
            if (isError) IntraColors.ErrorRed.copy(alpha = 0.45f) else IntraColors.EmeraldSuccess.copy(alpha = 0.45f)
        )
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = if (isError) Icons.Rounded.ErrorOutline else Icons.Rounded.SystemUpdate,
                        contentDescription = null,
                        tint = if (isError) IntraColors.ErrorRed else IntraColors.EmeraldDeep,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Column {
                        Text(
                            text = titleText,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                        Text(
                            text = subtitleText,
                            style = MaterialTheme.typography.bodySmall,
                            color = IntraColors.TextSecondary
                        )
                    }
                }
                Spacer(modifier = Modifier.width(8.dp))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = if (isError) IntraColors.ErrorRed else IntraColors.EmeraldSuccess
                ) {
                    Text(
                        text = actionLabel,
                        color = Color.White,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }
            }
            if (state is UpdateUiState.Downloading && state.progress >= 0f) {
                Spacer(modifier = Modifier.height(6.dp))
                LinearProgressIndicator(
                    progress = { state.progress.coerceIn(0f, 1f) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(RoundedCornerShape(4.dp)),
                    color = IntraColors.EmeraldSuccess,
                    trackColor = Color.White.copy(alpha = 0.6f)
                )
            }
        }
    }
}

@Composable
private fun CompactSearchField(
    query: String,
    onQueryChange: (String) -> Unit,
    statusBadgeText: String = "",
    isSyncing: Boolean = false,
    compact: Boolean,
    modifier: Modifier = Modifier
) {
    var focused by remember { mutableStateOf(false) }
    val height = if (compact) 36.dp else 40.dp

    Surface(
        modifier = modifier.height(height),
        shape = RoundedCornerShape(6.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(
            width = 1.dp,
            color = if (focused) IntraColors.BrandPrimary else IntraColors.SubtleBorder
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Rounded.Search,
                contentDescription = null,
                tint = IntraColors.BrandPrimary,
                modifier = Modifier.size(17.dp)
            )
            Spacer(modifier = Modifier.width(7.dp))
            Box(
                modifier = Modifier.weight(1f),
                contentAlignment = Alignment.CenterStart
            ) {
                if (query.isEmpty()) {
                    Text(
                        text = "Поиск по номеру, названию, сервису...",
                        style = MaterialTheme.typography.bodySmall,
                        color = IntraColors.TextTertiary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(
                        color = IntraColors.TextPrimary
                    ),
                    cursorBrush = SolidColor(IntraColors.BrandPrimary),
                    modifier = Modifier
                        .fillMaxWidth()
                        .onFocusChanged { focused = it.isFocused }
                )
            }
            if (query.isNotEmpty()) {
                Spacer(modifier = Modifier.width(6.dp))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = IntraColors.SurfaceWhite,
                    border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                    modifier = Modifier
                        .size(28.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { onQueryChange("") }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Очистить",
                            tint = IntraColors.TextSecondary,
                            modifier = Modifier.size(15.dp)
                        )
                    }
                }
            } else if (statusBadgeText.isNotBlank()) {
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = statusBadgeText,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (isSyncing) IntraColors.BrandPrimary else IntraColors.TextTertiary,
                    maxLines = 1,
                    softWrap = false
                )
            }
        }
    }
}

internal fun shouldShowEngineerGpsBadge(canSwitchToManager: Boolean): Boolean = !canSwitchToManager

private val UUID_NOISE_REGEX = Regex(
    "(?im)^\\s*(?:UUID\\s+заявки\\s+заказчика|UUID\\s+заявки|Customer\\s+UUID)\\s*[:=-]?\\s*[0-9a-fA-F\\-]{8,}.*$"
)

internal fun cleanTicketDescriptionPreview(raw: String): String {
    if (raw.isBlank()) return ""
    return raw.lineSequence()
        .map { it.trim() }
        .filter { line -> line.isNotEmpty() && !UUID_NOISE_REGEX.matches(line) }
        .joinToString("\n")
        .trim()
}

internal fun fullTabLabelForGrid(tab: TicketTab): String = when (tab) {
    TicketTab.IN_WORK -> "В работе"
    TicketTab.COMPLETED -> "Выполнено"
    TicketTab.REQUIRES_DOCUMENT -> "Документы"
    TicketTab.OBSERVER -> "Наблюдатель"
    TicketTab.CLOSED -> "Закрытые"
    TicketTab.REJECTED -> "Отклонена"
}

private val VISIBLE_ENGINEER_TABS = listOf(
    TicketTab.IN_WORK,
    TicketTab.COMPLETED,
    TicketTab.REQUIRES_DOCUMENT
)

private val ALL_MANAGER_TABS = listOf(
    TicketTab.IN_WORK,
    TicketTab.COMPLETED,
    TicketTab.REQUIRES_DOCUMENT,
    TicketTab.OBSERVER,
    TicketTab.CLOSED,
    TicketTab.REJECTED
)

internal fun formatCountSpaced(count: Int): String {
    val safe = count.coerceAtLeast(0).toString()
    if (safe.length <= 3) return safe
    val sb = StringBuilder(safe.length + 2)
    val rem = safe.length % 3
    for (i in safe.indices) {
        if (i > 0 && (i - rem) % 3 == 0) sb.append('\u00A0')
        sb.append(safe[i])
    }
    return sb.toString()
}

@Composable
private fun TicketTabSwitcher(
    selectedTab: TicketTab,
    countOf: (TicketTab) -> Int,
    showAllManagerTabs: Boolean = false,
    compact: Boolean = false,
    narrow: Boolean = false,
    onSelectTab: (TicketTab) -> Unit,
    modifier: Modifier = Modifier
) {
    val visibleTabs = if (showAllManagerTabs) ALL_MANAGER_TABS else VISIBLE_ENGINEER_TABS
    val activeTab = if (selectedTab in visibleTabs) selectedTab else TicketTab.IN_WORK
    val gap = if (compact || narrow) 4.dp else 5.dp
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(8.dp),
        color = IntraColors.BackgroundIce,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(4.dp),
            verticalArrangement = Arrangement.spacedBy(gap)
        ) {
            visibleTabs.chunked(3).forEach { rowTabs ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(gap)
                ) {
                    rowTabs.forEach { tab ->
                        val (iconType, activeColor) = when (tab) {
                            TicketTab.IN_WORK -> HyperionIconType.WORK to IntraColors.BrandPrimary
                            TicketTab.COMPLETED -> HyperionIconType.COMPLETED to Color(0xFF059669)
                            TicketTab.REQUIRES_DOCUMENT -> HyperionIconType.PENDING to Color(0xFFB45309)
                            TicketTab.OBSERVER -> HyperionIconType.OBSERVER to Color(0xFF4F46E5)
                            TicketTab.CLOSED -> HyperionIconType.ARCHIVE to Color(0xFF475569)
                            TicketTab.REJECTED -> HyperionIconType.OVERDUE to IntraColors.ErrorRed
                        }
                        TabSegmentItem(
                            label = fullTabLabelForGrid(tab),
                            iconType = iconType,
                            count = countOf(tab),
                            selected = activeTab == tab,
                            activeColor = activeColor,
                            compact = compact,
                            narrow = narrow,
                            onClick = { onSelectTab(tab) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TabSegmentItem(
    label: String,
    iconType: HyperionIconType,
    count: Int,
    selected: Boolean,
    activeColor: Color,
    compact: Boolean = false,
    narrow: Boolean = false,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val bgColor by animateColorAsState(
        targetValue = if (selected) activeColor.copy(alpha = 0.12f) else IntraColors.SurfaceWhite,
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "tab_bg"
    )
    val borderColor by animateColorAsState(
        targetValue = if (selected) activeColor else IntraColors.SubtleBorder,
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "tab_border"
    )

    Surface(
        modifier = modifier
            .height(if (compact) 38.dp else 42.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = "$label: $count"
            }
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(6.dp),
        color = bgColor,
        border = BorderStroke(if (selected) 1.5.dp else 1.dp, borderColor)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 3.dp, vertical = 3.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                HyperionIcon(
                    icon = iconType,
                    size = 13.dp
                )
                Text(
                    text = formatCountSpaced(count),
                    color = IntraColors.TextPrimary,
                    fontSize = 12.5.sp,
                    lineHeight = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                    maxLines = 1,
                    softWrap = false,
                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum")
                )
            }
            Text(
                text = label,
                color = if (selected) IntraColors.TextPrimary else IntraColors.TextSecondary,
                fontSize = if (compact || narrow) 9.sp else 10.sp,
                lineHeight = 12.sp,
                letterSpacing = if (narrow) (-0.35).sp else (-0.2).sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun TicketCard(
    ticket: TicketItem,
    queuedEntry: PendingOutboxEntry? = null,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val isCurrentlyRepaired = ticket.statusName.contains("починил", ignoreCase = true)
    val preview = remember(ticket.descriptionPreview) {
        cleanTicketDescriptionPreview(ticket.descriptionPreview)
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(8.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (ticket.isOverdue) IntraColors.ErrorRed.copy(alpha = 0.35f) else IntraColors.SubtleBorder
        ),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "#${ticket.id}",
                        style = MaterialTheme.typography.titleSmall,
                        color = IntraColors.BrandPrimary,
                        fontWeight = FontWeight.Bold
                    )
                    PriorityDotAndLabel(ticket.priorityName)
                }
                Spacer(modifier = Modifier.width(8.dp))
                StatusPill(
                    text = ticket.statusName,
                    isRepaired = isCurrentlyRepaired,
                    isOverdue = ticket.isOverdue && !isCurrentlyRepaired
                )
            }

            Text(
                text = ticket.name,
                style = MaterialTheme.typography.titleMedium,
                color = IntraColors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            if (preview.isNotBlank()) {
                Text(
                    text = preview,
                    style = MaterialTheme.typography.bodySmall,
                    color = IntraColors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    if (ticket.serviceName.isNotBlank()) {
                        Text(
                            text = ticket.serviceName,
                            style = MaterialTheme.typography.labelMedium,
                            color = IntraColors.BrandSteelBorder,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (ticket.creatorName.isNotBlank()) {
                        Text(
                            text = "Заявитель: ${ticket.creatorName}",
                            style = MaterialTheme.typography.bodySmall,
                            color = IntraColors.TextTertiary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (ticket.attachmentCount > 0) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.BackgroundIce
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.AttachFile,
                                    contentDescription = null,
                                    tint = IntraColors.TextSecondary,
                                    modifier = Modifier.size(13.dp)
                                )
                                Text(
                                    text = ticket.attachmentCount.toString(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = IntraColors.TextSecondary
                                )
                            }
                        }
                    }

                    if (queuedEntry != null) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.WarningTint
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CloudUpload,
                                    contentDescription = null,
                                    tint = IntraColors.WarningAmber,
                                    modifier = Modifier.size(13.dp)
                                )
                                Spacer(modifier = Modifier.width(3.dp))
                                Text(
                                    text = "В очереди: ${queuedEntry.recordedAtText}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = IntraColors.WarningAmber
                                )
                            }
                        }
                    }

                    if (ticket.hasHadRepairedStatus && !isCurrentlyRepaired) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = IntraColors.EmeraldTint
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = IntraColors.EmeraldDeep,
                                    modifier = Modifier.size(13.dp)
                                )
                                Spacer(modifier = Modifier.width(3.dp))
                                Text(
                                    text = "Починил",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = IntraColors.EmeraldDeep
                                )
                            }
                        }
                    }
                }
            }

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Rounded.Schedule,
                        contentDescription = null,
                        tint = if (ticket.isOverdue) IntraColors.ErrorRed else IntraColors.TextTertiary,
                        modifier = Modifier.size(14.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = if (ticket.isOverdue) {
                            "Просрочено (${ticket.deadlineText})"
                        } else {
                            "Срок: ${ticket.deadlineText}"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = if (ticket.isOverdue) IntraColors.ErrorRed else IntraColors.TextTertiary
                    )
                }
                if (ticket.changedText.isNotBlank()) {
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = ticket.changedText,
                        style = MaterialTheme.typography.labelSmall,
                        color = IntraColors.TextTertiary
                    )
                }
            }
        }
    }
}

@Composable
private fun EmptyTicketsState(
    selectedTab: TicketTab,
    hasSearchQuery: Boolean,
    onRefresh: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(28.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(72.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(IntraColors.SkyTint),
                contentAlignment = Alignment.Center
            ) {
                HyperionIcon(
                    icon = HyperionIconType.COMPLETED,
                    size = 34.dp
                )
            }
            Text(
                text = when {
                    hasSearchQuery -> "Ничего не найдено"
                    selectedTab == TicketTab.IN_WORK -> "Нет заявок в работе"
                    selectedTab == TicketTab.COMPLETED -> "Нет выполненных заявок за последний месяц"
                    selectedTab == TicketTab.REQUIRES_DOCUMENT -> "Нет заявок, требующих документ"
                    selectedTab == TicketTab.OBSERVER -> "Нет заявок в наблюдателях"
                    selectedTab == TicketTab.CLOSED -> "Нет закрытых заявок за последний месяц"
                    selectedTab == TicketTab.REJECTED -> "Нет отклонённых заявок"
                    else -> "Заявок не найдено"
                },
                style = MaterialTheme.typography.titleMedium,
                color = IntraColors.TextPrimary
            )
            Text(
                text = if (hasSearchQuery) {
                    "Попробуйте изменить поисковый запрос."
                } else {
                    "Потяните список вниз или нажмите «Обновить» для проверки новых заявок."
                },
                style = MaterialTheme.typography.bodySmall,
                color = IntraColors.TextSecondary
            )
            Button(
                onClick = onRefresh,
                shape = RoundedCornerShape(6.dp),
                colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
            ) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Обновить")
            }
        }
    }
}

@Composable
private fun TaskListHeaderBadges(
    canSwitchToManager: Boolean,
    hasAvailableUpdate: Boolean,
    compact: Boolean = false,
    onSwitchToManager: () -> Unit,
    onOpenUpdateDialog: () -> Unit,
    onOpenSettings: () -> Unit,
    onRefresh: () -> Unit,
    onLogout: () -> Unit
) {
    val wellSize = if (compact) 28.dp else 32.dp
    val glyphSize = if (compact) 14.dp else 16.dp
    Row(
        horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (canSwitchToManager) {
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = Color.White.copy(alpha = 0.22f),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.34f)),
                modifier = Modifier
                    .height(wellSize)
                    .clip(RoundedCornerShape(6.dp))
                    .clickable(onClick = onSwitchToManager)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = if (compact) 6.dp else 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    HyperionIcon(
                        icon = HyperionIconType.ROLE_SWITCH,
                        size = if (compact) 13.dp else 15.dp,
                        onDarkHeader = true
                    )
                    Text(
                        text = "Менеджер",
                        color = Color.White,
                        fontSize = if (compact) 10.5.sp else 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false
                    )
                }
            }
        }
        if (hasAvailableUpdate) {
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = Color.White.copy(alpha = 0.20f),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.34f)),
                modifier = Modifier
                    .size(wellSize)
                    .clip(RoundedCornerShape(6.dp))
                    .clickable(onClick = onOpenUpdateDialog)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        Icons.Rounded.SystemUpdate,
                        contentDescription = "Обновление",
                        tint = Color(0xFF9AF5C6),
                        modifier = Modifier.size(glyphSize)
                    )
                }
            }
        }
        HyperionIconWell(
            icon = HyperionIconType.SETTINGS,
            size = wellSize,
            glyphSize = glyphSize,
            onDarkHeader = true,
            onClick = onOpenSettings,
            contentDescription = "Настройки"
        )
        HyperionIconWell(
            icon = HyperionIconType.REFRESH,
            size = wellSize,
            glyphSize = glyphSize,
            onDarkHeader = true,
            onClick = onRefresh,
            contentDescription = "Обновить"
        )
        HyperionIconWell(
            icon = HyperionIconType.LOGOUT,
            size = wellSize,
            glyphSize = glyphSize,
            onDarkHeader = true,
            onClick = onLogout,
            contentDescription = "Выйти"
        )
    }
}
