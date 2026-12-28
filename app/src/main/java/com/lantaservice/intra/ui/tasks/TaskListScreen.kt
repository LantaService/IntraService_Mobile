package com.lantaservice.intra.ui.tasks

import android.content.res.Configuration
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AssignmentLate
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.TaskAlt
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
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
import com.lantaservice.intra.data.storage.SecureSessionStorage
import com.lantaservice.intra.data.update.UpdateUiState
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.IntraHeaderBanner
import com.lantaservice.intra.ui.components.intraHeaderInsetsPadding
import com.lantaservice.intra.ui.components.PriorityDotAndLabel
import com.lantaservice.intra.ui.components.ShimmerTicketCard
import com.lantaservice.intra.ui.components.StatusPill
import com.lantaservice.intra.ui.theme.IntraColors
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
    themeMode: String = SecureSessionStorage.THEME_MODE_LIGHT,
    onThemeModeChange: (String) -> Unit = {},
    onEnableNotifications: () -> Unit = {},
    onOpenUpdateDialog: () -> Unit = {},
    onCheckUpdate: () -> Unit = {},
    onOpenTicket: (Int) -> Unit,
    canSwitchToManager: Boolean = false,
    onSwitchToManager: () -> Unit = {},
    onExitApp: () -> Unit = {}
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current
    val context = LocalContext.current
    val isLandscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    var showLogoutConfirm by remember { mutableStateOf(false) }
    var showAboutDialog by remember { mutableStateOf(false) }
    val listStatesByTab = remember { mutableMapOf<TicketTab, LazyListState>() }

    if (showAboutDialog) {
        AboutAndPrivacyDialog(
            themeMode = themeMode,
            onThemeModeChange = onThemeModeChange,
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
            .navigationBarsPadding()
    ) {
        IntraHeaderBanner(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .intraHeaderInsetsPadding()
                    .padding(
                        horizontal = if (isLandscape) 14.dp else 12.dp,
                        vertical = if (isLandscape) 5.dp else 8.dp
                    )
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(if (isLandscape) 8.dp else 6.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f)
                    ) {
                        val avatarSize = if (isLandscape) 32.dp else 36.dp
                        Box(contentAlignment = Alignment.BottomEnd) {
                            Box(
                                modifier = Modifier
                                    .size(avatarSize)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.24f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = DateAndTextFormatter.initialsOf(session.displayName),
                                    color = Color.White,
                                    style = if (isLandscape) {
                                        MaterialTheme.typography.labelLarge
                                    } else {
                                        MaterialTheme.typography.titleSmall
                                    },
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .size(if (isLandscape) 9.dp else 10.dp)
                                    .clip(CircleShape)
                                    .background(IntraColors.EmeraldSuccess)
                                    .padding(2.dp)
                            )
                        }
                        Spacer(modifier = Modifier.width(if (isLandscape) 10.dp else 8.dp))
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(1.dp)
                        ) {
                            Text(
                                text = session.displayName,
                                color = Color.White,
                                fontSize = if (isLandscape) 14.sp else 14.sp,
                                lineHeight = if (isLandscape) 17.sp else 16.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = if (isLandscape) 1 else 3,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = session.position?.takeIf { it.isNotBlank() } ?: session.login,
                                color = Color.White.copy(alpha = 0.88f),
                                fontSize = 11.sp,
                                lineHeight = 13.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }

                    val btnSize = 48.dp
                    val iconSize = 19.dp
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (canSwitchToManager && !isLandscape) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(50),
                                    color = Color.White.copy(alpha = 0.2f),
                                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.28f))
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.LocationOn,
                                            contentDescription = null,
                                            tint = Color(0xFF9AF5C6),
                                            modifier = Modifier.size(11.dp)
                                        )
                                        Spacer(modifier = Modifier.width(3.dp))
                                        Text(
                                            text = "GPS",
                                            color = Color.White,
                                            fontSize = 10.sp,
                                            lineHeight = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .minimumInteractiveComponentSize()
                                        .clip(RoundedCornerShape(9.dp))
                                        .clickable(onClick = onSwitchToManager),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(9.dp),
                                        color = Color.White.copy(alpha = 0.22f),
                                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.3f))
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Map,
                                                contentDescription = null,
                                                tint = Color.White,
                                                modifier = Modifier.size(13.dp)
                                            )
                                            Text(
                                                text = "Менеджер",
                                                color = Color.White,
                                                fontSize = 10.5.sp,
                                                lineHeight = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                }
                            }
                        } else {
                            Surface(
                                shape = RoundedCornerShape(50),
                                color = Color.White.copy(alpha = 0.2f),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.28f))
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.LocationOn,
                                        contentDescription = null,
                                        tint = Color(0xFF9AF5C6),
                                        modifier = Modifier.size(12.dp)
                                    )
                                    Spacer(modifier = Modifier.width(3.dp))
                                    Text(
                                        text = "GPS",
                                        color = Color.White,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                            if (canSwitchToManager) {
                                Box(
                                    modifier = Modifier
                                        .minimumInteractiveComponentSize()
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable(onClick = onSwitchToManager),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = Color.White.copy(alpha = 0.22f),
                                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.3f))
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Map,
                                                contentDescription = null,
                                                tint = Color.White,
                                                modifier = Modifier.size(15.dp)
                                            )
                                            Text(
                                                text = "Менеджер",
                                                color = Color.White,
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                }
                            }
                        }
                        if (hasAvailableUpdate) {
                            IconButton(
                                onClick = onOpenUpdateDialog,
                                modifier = Modifier.size(btnSize),
                                colors = IconButtonDefaults.iconButtonColors(
                                    containerColor = Color.White.copy(alpha = 0.16f),
                                    contentColor = Color(0xFF9AF5C6)
                                )
                            ) {
                                Icon(
                                    Icons.Rounded.SystemUpdate,
                                    contentDescription = "Обновление",
                                    modifier = Modifier.size(iconSize)
                                )
                            }
                        }
                        IconButton(
                            onClick = { showAboutDialog = true },
                            modifier = Modifier.size(btnSize),
                            colors = IconButtonDefaults.iconButtonColors(
                                containerColor = Color.White.copy(alpha = 0.16f),
                                contentColor = Color.White
                            )
                        ) {
                            Icon(
                                Icons.Rounded.Info,
                                contentDescription = "О приложении, ПДн и тема",
                                modifier = Modifier.size(iconSize)
                            )
                        }
                        IconButton(
                            onClick = {
                                viewModel.loadTickets(isPullToRefresh = true)
                                onCheckUpdate()
                            },
                            modifier = Modifier.size(btnSize),
                            colors = IconButtonDefaults.iconButtonColors(
                                containerColor = Color.White.copy(alpha = 0.16f),
                                contentColor = Color.White
                            )
                        ) {
                            Icon(
                                Icons.Rounded.Refresh,
                                contentDescription = "Обновить",
                                modifier = Modifier.size(iconSize)
                            )
                        }
                        IconButton(
                            onClick = { showLogoutConfirm = true },
                            modifier = Modifier.size(btnSize),
                            colors = IconButtonDefaults.iconButtonColors(
                                containerColor = Color.White.copy(alpha = 0.16f),
                                contentColor = Color.White
                            )
                        ) {
                            Icon(
                                Icons.AutoMirrored.Rounded.Logout,
                                contentDescription = "Выйти",
                                modifier = Modifier.size(iconSize)
                            )
                        }
                    }
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(IntraColors.SurfaceWhite)
                .padding(
                    horizontal = if (isLandscape) 14.dp else 12.dp,
                    vertical = if (isLandscape) 5.dp else 7.dp
                ),
            verticalArrangement = Arrangement.spacedBy(if (isLandscape) 4.dp else 6.dp)
        ) {
            CompactSearchField(
                query = state.searchQuery,
                onQueryChange = viewModel::onSearchQueryChange,
                compact = isLandscape,
                modifier = Modifier.fillMaxWidth()
            )

            val updatedStatusText = when {
                state.isAutoRefreshing -> "Синхронизация..."
                state.lastUpdatedTime.isNotBlank() -> "Обновлено: ${state.lastUpdatedTime}"
                else -> ""
            }
            if (isLandscape) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(IntraColors.EmeraldSuccess)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = state.selectedTab.label,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                    TicketTabSwitcher(
                        selectedTab = state.selectedTab,
                        countOf = state::countOf,
                        showAllManagerTabs = canSwitchToManager,
                        compact = true,
                        onSelectTab = viewModel::selectTab,
                        modifier = Modifier.widthIn(max = 268.dp)
                    )
                    Box(
                        modifier = Modifier.weight(1f),
                        contentAlignment = Alignment.CenterEnd
                    ) {
                        Text(
                            text = updatedStatusText,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (state.isAutoRefreshing) IntraColors.BrandPrimary else IntraColors.TextTertiary,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            } else {
                Box(
                    modifier = Modifier.fillMaxWidth(),
                    contentAlignment = Alignment.Center
                ) {
                    TicketTabSwitcher(
                        selectedTab = state.selectedTab,
                        countOf = state::countOf,
                        showAllManagerTabs = canSwitchToManager,
                        compact = true,
                        onSelectTab = viewModel::selectTab,
                        modifier = Modifier
                            .widthIn(max = 268.dp)
                            .fillMaxWidth()
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(IntraColors.EmeraldSuccess)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = state.selectedTab.label,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                    Text(
                        text = updatedStatusText,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (state.isAutoRefreshing) IntraColors.BrandPrimary else IntraColors.TextTertiary,
                        maxLines = 1,
                        softWrap = false
                    )
                }
            }

            if (state.searchQuery.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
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
                shape = RoundedCornerShape(12.dp),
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
                shape = RoundedCornerShape(14.dp),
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
                shape = RoundedCornerShape(14.dp),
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
                                contentPadding = PaddingValues(16.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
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
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(14.dp),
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
                    shape = RoundedCornerShape(50),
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
    compact: Boolean,
    modifier: Modifier = Modifier
) {
    var focused by remember { mutableStateOf(false) }
    val height = 48.dp

    Surface(
        modifier = modifier.height(height),
        shape = RoundedCornerShape(11.dp),
        color = IntraColors.SurfaceMuted,
        border = BorderStroke(
            width = 1.dp,
            color = if (focused) IntraColors.BrandPrimary else IntraColors.SubtleBorder
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = if (compact) 10.dp else 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Rounded.Search,
                contentDescription = null,
                tint = IntraColors.BrandPrimary,
                modifier = Modifier.size(if (compact) 18.dp else 20.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Box(
                modifier = Modifier.weight(1f),
                contentAlignment = Alignment.CenterStart
            ) {
                if (query.isEmpty()) {
                    Text(
                        text = "Поиск по номеру, названию, сервису...",
                        style = MaterialTheme.typography.bodyMedium,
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
                IconButton(
                    onClick = { onQueryChange("") },
                    modifier = Modifier
                        .size(48.dp)
                        .minimumInteractiveComponentSize()
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Очистить",
                        tint = IntraColors.TextSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
    }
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
    onSelectTab: (TicketTab) -> Unit,
    modifier: Modifier = Modifier
) {
    val visibleTabs = if (showAllManagerTabs) ALL_MANAGER_TABS else VISIBLE_ENGINEER_TABS
    val activeTab = if (selectedTab in visibleTabs) selectedTab else TicketTab.IN_WORK
    val gap = if (compact) 4.dp else 6.dp
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(if (compact) 11.dp else 14.dp),
        color = IntraColors.BackgroundIce,
        border = BorderStroke(1.dp, IntraColors.SubtleBorder)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(if (compact) 3.dp else 4.dp),
            verticalArrangement = Arrangement.spacedBy(gap)
        ) {
            visibleTabs.chunked(3).forEach { rowTabs ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(gap)
                ) {
                    rowTabs.forEach { tab ->
                        val (icon, activeColor, inactiveIconTint) = when (tab) {
                            TicketTab.IN_WORK -> Triple(Icons.Rounded.Build, IntraColors.BrandPrimary, IntraColors.BrandPrimary)
                            TicketTab.COMPLETED -> Triple(Icons.Rounded.CheckCircle, Color(0xFF15803D), Color(0xFF16A34A))
                            TicketTab.REQUIRES_DOCUMENT -> Triple(Icons.Rounded.AssignmentLate, Color(0xFFB45309), Color(0xFFD97706))
                            TicketTab.OBSERVER -> Triple(Icons.Rounded.Visibility, Color(0xFF4F46E5), Color(0xFF6366F1))
                            TicketTab.CLOSED -> Triple(Icons.Rounded.Inventory2, Color(0xFF475569), Color(0xFF64748B))
                            TicketTab.REJECTED -> Triple(Icons.Rounded.ErrorOutline, IntraColors.ErrorRed, Color(0xFFEF4444))
                        }
                        TabSegmentItem(
                            label = tab.label,
                            icon = icon,
                            count = countOf(tab),
                            selected = activeTab == tab,
                            activeColor = activeColor,
                            inactiveIconTint = inactiveIconTint,
                            compact = compact,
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
    icon: ImageVector,
    count: Int,
    selected: Boolean,
    activeColor: Color,
    inactiveIconTint: Color,
    compact: Boolean = false,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val bgColor by animateColorAsState(
        targetValue = if (selected) activeColor else IntraColors.SurfaceWhite,
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "tab_bg"
    )
    val borderColor by animateColorAsState(
        targetValue = if (selected) activeColor else IntraColors.SubtleBorder,
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "tab_border"
    )
    val contentColor by animateColorAsState(
        targetValue = if (selected) Color.White else IntraColors.TextPrimary,
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "tab_fg"
    )
    val iconColor by animateColorAsState(
        targetValue = if (selected) Color.White else inactiveIconTint,
        animationSpec = spring(stiffness = Spring.StiffnessMedium),
        label = "tab_ico"
    )

    Surface(
        modifier = modifier
            .heightIn(min = 48.dp)
            .minimumInteractiveComponentSize()
            .semantics(mergeDescendants = true) {
                contentDescription = "$label: $count"
            }
            .clip(RoundedCornerShape(if (compact) 8.dp else 10.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(if (compact) 8.dp else 10.dp),
        color = bgColor,
        border = BorderStroke(1.dp, borderColor)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = if (compact) 4.dp else 6.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 6.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = iconColor,
                modifier = Modifier.size(if (compact) 16.dp else 18.dp)
            )
            Text(
                text = formatCountSpaced(count),
                color = contentColor,
                fontSize = if (compact) 13.5.sp else 14.5.sp,
                fontWeight = FontWeight.ExtraBold,
                maxLines = 1,
                softWrap = false,
                style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum")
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

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        color = IntraColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (ticket.isOverdue) IntraColors.ErrorRed.copy(alpha = 0.35f) else IntraColors.SubtleBorder
        ),
        shadowElevation = 2.dp
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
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

            if (ticket.descriptionPreview.isNotBlank()) {
                Text(
                    text = ticket.descriptionPreview,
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
                            shape = RoundedCornerShape(8.dp),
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
                            shape = RoundedCornerShape(8.dp),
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
                            shape = RoundedCornerShape(8.dp),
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
                    .clip(CircleShape)
                    .background(IntraColors.SkyTint),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.TaskAlt,
                    contentDescription = null,
                    tint = IntraColors.BrandPrimary,
                    modifier = Modifier.size(34.dp)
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
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = IntraColors.BrandPrimary)
            ) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Обновить")
            }
        }
    }
}
