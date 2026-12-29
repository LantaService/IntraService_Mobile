package com.lantaservice.intra.ui

import android.widget.Toast
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.LocationOff
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.lantaservice.intra.R
import com.lantaservice.intra.data.repository.AuthState
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.data.storage.SecureSessionStorage
import com.lantaservice.intra.data.update.AppUpdateManager
import com.lantaservice.intra.data.update.UpdateUiState
import com.lantaservice.intra.ui.components.IntraWaveBackground
import com.lantaservice.intra.ui.components.UpdateAvailableDialog
import com.lantaservice.intra.ui.detail.TaskDetailScreen
import com.lantaservice.intra.ui.detail.TaskDetailViewModel
import com.lantaservice.intra.ui.location.LocationGateScreen
import com.lantaservice.intra.ui.login.LoginScreen
import com.lantaservice.intra.ui.login.LoginViewModel
import com.lantaservice.intra.ui.tasks.TaskListScreen
import com.lantaservice.intra.ui.manager.ManagerPortalScreen
import com.lantaservice.intra.ui.tasks.TaskListViewModel
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.ui.theme.LocalStormIconPack
import com.lantaservice.intra.ui.theme.StormIconPack
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.util.LocationAccessStatus
import com.lantaservice.intra.util.LocationPermissionHelper
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class RootGate {
    CHECKING,
    UNAUTHENTICATED,
    LOCATION_REQUIRED,
    MANAGER_PORTAL,
    READY
}

@Composable
fun IntraAppRoot(
    repository: IntraRepository,
    appUpdateManager: AppUpdateManager,
    sessionStorage: SecureSessionStorage,
    themeMode: String = StormThemeRegistry.DEFAULT_THEME_ID,
    onThemeModeChange: (String) -> Unit = {},
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    onAccentHexChange: (String) -> Unit = {},
    locationPermissionGranted: Boolean,
    locationServiceEnabled: Boolean,
    notificationsEnabled: Boolean = true,
    pendingOpenTaskId: Int? = null,
    onConsumePendingOpenTaskId: () -> Unit = {},
    onEnableNotifications: () -> Unit = {},
    onRequestLocationAgain: () -> Unit,
    onOpenLocationSettings: () -> Unit,
    onExitApp: () -> Unit
) {
    val authState by repository.authState.collectAsStateWithLifecycle()
    val updateState by appUpdateManager.state.collectAsStateWithLifecycle()
    val isUpdateDialogDismissed by appUpdateManager.isDialogDismissed.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val rootContext = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val outboxEntries by repository.outboxEntries.collectAsStateWithLifecycle()
    val forcedLogoutNotice by repository.forcedLogoutNotice.collectAsStateWithLifecycle()
    val hasActiveDetailDraft by repository.hasActiveDetailDraft.collectAsStateWithLifecycle()
    var iconPack by remember { mutableStateOf(StormIconPack.fromId(sessionStorage.loadIconPack()).id) }
    var lastWorkspaceBeforeSwitch by remember { mutableStateOf<String?>(null) }
    val onIconPackChange: (String) -> Unit = { next ->
        val norm = StormIconPack.fromId(next).id
        iconPack = norm
        sessionStorage.saveIconPack(norm)
    }

    val locationStatus = LocationPermissionHelper.evaluateLocationAccess(
        permissionGranted = locationPermissionGranted,
        serviceEnabled = locationServiceEnabled
    )

    LaunchedEffect(authState, locationStatus, hasActiveDetailDraft) {
        val currentSession = (authState as? AuthState.Authenticated)?.session
        if (currentSession != null && !currentSession.isManagerRole && !currentSession.shouldOpenManagerPortal && locationStatus != LocationAccessStatus.READY) {
            if (hasActiveDetailDraft) {
                // Non-destructive GPS recovery banner preserves the active draft and photos
                return@LaunchedEffect
            }
            val reason = when (locationStatus) {
                LocationAccessStatus.SERVICE_DISABLED ->
                    "Сеанс завершён: геолокация на телефоне отключена. Включите геолокацию на устройстве и выполните вход повторно."
                LocationAccessStatus.PERMISSION_DENIED ->
                    "Сеанс завершён: отключён доступ приложения к геолокации. Предоставьте разрешение и выполните вход повторно."
                LocationAccessStatus.READY -> ""
            }
            if (reason.isNotEmpty()) {
                Toast.makeText(rootContext, reason, Toast.LENGTH_LONG).show()
                repository.forceLogoutToLogin(reason)
            }
        }
    }

    LaunchedEffect(Unit) {
        repository.outboxSyncedEvents.collect { notice ->
            Toast.makeText(
                rootContext,
                "Заявка #${notice.taskId} отправлена в Интру (${notice.recordedAtText})",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    LaunchedEffect(lifecycleOwner, authState, outboxEntries) {
        if (authState is AuthState.Authenticated &&
            IntraRepository.hasAutoRetryableOutboxEntries(outboxEntries)
        ) {
            lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    delay(20_000L)
                    repository.syncPendingOutboxNow()
                }
            }
        }
    }

    LaunchedEffect(lifecycleOwner, authState) {
        if (authState is AuthState.Authenticated) {
            lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                appUpdateManager.checkForUpdateInBackground(
                    force = false,
                    reopenIfAvailable = true
                )
                while (true) {
                    delay(5L * 60L * 1000L)
                    appUpdateManager.checkForUpdateInBackground(force = false)
                }
            }
        }
    }

    val gate = when (val st = authState) {
        is AuthState.Checking -> RootGate.CHECKING
        is AuthState.Unauthenticated -> RootGate.UNAUTHENTICATED
        is AuthState.Authenticated -> {
            when {
                st.session.shouldOpenManagerPortal -> RootGate.MANAGER_PORTAL
                st.session.isManagerRole || locationStatus == LocationAccessStatus.READY || hasActiveDetailDraft -> RootGate.READY
                else -> RootGate.UNAUTHENTICATED
            }
        }
    }

    LaunchedEffect(gate) {
        if (gate == RootGate.UNAUTHENTICATED) {
            lastWorkspaceBeforeSwitch = null
        }
    }

    CompositionLocalProvider(LocalStormIconPack provides StormIconPack.fromId(iconPack)) {
    Box(modifier = Modifier.fillMaxSize()) {
        AnimatedContent(
            targetState = gate,
            transitionSpec = {
                fadeIn(tween(140)) togetherWith fadeOut(tween(110))
            },
            label = "root_gate_transition"
        ) { currentGate ->
            when (currentGate) {
                RootGate.CHECKING -> {
                    IntraWaveBackground(modifier = Modifier.fillMaxSize()) {
                        Column(
                            modifier = Modifier.fillMaxSize(),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.ic_app_logo_mark),
                                contentDescription = "IntraService Mobile",
                                modifier = Modifier
                                    .size(72.dp)
                                    .clip(RoundedCornerShape(8.dp))
                            )
                            Spacer(modifier = Modifier.height(14.dp))
                            Text(
                                text = "IntraService Mobile",
                                color = Color.White,
                                fontSize = 29.sp,
                                fontWeight = FontWeight.Light
                            )
                            Spacer(modifier = Modifier.height(22.dp))
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 3.dp,
                                modifier = Modifier.size(30.dp)
                            )
                        }
                    }
                }

                // Strictly show ONLY LoginScreen when unauthenticated or when geolocation is disabled
                RootGate.UNAUTHENTICATED -> {
                    val loginVm: LoginViewModel = viewModel(
                        factory = LoginViewModel.Factory(repository)
                    )
                    LoginScreen(
                        viewModel = loginVm,
                        sessionStorage = sessionStorage,
                        themeMode = themeMode,
                        onThemeModeChange = onThemeModeChange,
                        accentHex = accentHex,
                        onAccentHexChange = onAccentHexChange,
                        iconPack = iconPack,
                        onIconPackChange = onIconPackChange,
                        locationStatus = locationStatus,
                        forcedLogoutNotice = forcedLogoutNotice,
                        onDismissForcedLogoutNotice = repository::clearForcedLogoutNotice,
                        onRequestLocationAgain = onRequestLocationAgain,
                        onOpenLocationSettings = onOpenLocationSettings
                    )
                }

                RootGate.LOCATION_REQUIRED -> {
                    val session = (authState as AuthState.Authenticated).session
                    LocationGateScreen(
                        session = session,
                        onRequestPermissionAgain = onRequestLocationAgain,
                        onLogout = onExitApp
                    )
                }

                RootGate.MANAGER_PORTAL -> {
                    val session = (authState as AuthState.Authenticated).session
                    ManagerPortalScreen(
                        session = session,
                        repository = repository,
                        themeMode = themeMode,
                        onThemeModeChange = onThemeModeChange,
                        accentHex = accentHex,
                        onAccentHexChange = onAccentHexChange,
                        iconPack = iconPack,
                        onIconPackChange = onIconPackChange,
                        hasAvailableUpdate = updateState !is UpdateUiState.Idle,
                        onOpenUpdateDialog = appUpdateManager::reopenDialog,
                        onCheckUpdate = {
                            appUpdateManager.triggerCheckForUpdateAsync(
                                force = true,
                                reopenIfAvailable = true
                            )
                        },
                        onSwitchToEngineerMode = { onComplete ->
                            if (locationStatus != LocationAccessStatus.READY && locationStatus != LocationAccessStatus.SERVICE_DISABLED) {
                                onRequestLocationAgain()
                            }
                            lastWorkspaceBeforeSwitch = "MANAGER_PORTAL"
                            scope.launch {
                                try {
                                    repository.switchAdminWorkspaceMode(toEngineer = true).onFailure { err ->
                                        lastWorkspaceBeforeSwitch = null
                                        Toast.makeText(
                                            rootContext,
                                            err.message ?: "Не удалось перейти в режим инженера",
                                            Toast.LENGTH_LONG
                                        ).show()
                                    }
                                } finally {
                                    onComplete()
                                }
                            }
                        },
                        canReturnToPreviousMode = lastWorkspaceBeforeSwitch == "READY",
                        onReturnToPreviousMode = {
                            lastWorkspaceBeforeSwitch = null
                            scope.launch {
                                repository.switchAdminWorkspaceMode(toEngineer = true)
                            }
                        },
                        onLogout = {
                            lastWorkspaceBeforeSwitch = null
                            repository.clearInMemorySession()
                        }
                    )
                }

                RootGate.READY -> {
                    val session = (authState as AuthState.Authenticated).session
                    val context = LocalContext.current
                    val navController = rememberNavController()
                    val taskListViewModel: TaskListViewModel = viewModel(
                        key = "tasks_${session.userId}",
                        factory = TaskListViewModel.Factory(repository)
                    )

                    LaunchedEffect(pendingOpenTaskId) {
                        val deepLinkId = pendingOpenTaskId
                        if (deepLinkId != null && deepLinkId > 0) {
                            navController.navigate("task/$deepLinkId") {
                                launchSingleTop = true
                            }
                            onConsumePendingOpenTaskId()
                        }
                    }

                    NavHost(
                        navController = navController,
                        startDestination = "tasks",
                        enterTransition = {
                            slideInHorizontally(tween(280)) { it / 4 } + fadeIn(tween(240))
                        },
                        exitTransition = {
                            slideOutHorizontally(tween(240)) { -it / 6 } + fadeOut(tween(200))
                        },
                        popEnterTransition = {
                            slideInHorizontally(tween(260)) { -it / 6 } + fadeIn(tween(240))
                        },
                        popExitTransition = {
                            slideOutHorizontally(tween(260)) { it / 4 } + fadeOut(tween(220))
                        }
                    ) {
                        composable("tasks") {
                            TaskListScreen(
                                session = session,
                                viewModel = taskListViewModel,
                                hasAvailableUpdate = updateState !is UpdateUiState.Idle,
                                updateState = updateState,
                                notificationsEnabled = notificationsEnabled,
                                themeMode = themeMode,
                                onThemeModeChange = onThemeModeChange,
                                accentHex = accentHex,
                                onAccentHexChange = onAccentHexChange,
                                iconPack = iconPack,
                                onIconPackChange = onIconPackChange,
                                onEnableNotifications = onEnableNotifications,
                                onOpenUpdateDialog = appUpdateManager::reopenDialog,
                                onCheckUpdate = {
                                    appUpdateManager.triggerCheckForUpdateAsync(
                                        force = true,
                                        reopenIfAvailable = true
                                    )
                                },
                                onOpenTicket = { taskId ->
                                    navController.navigate("task/$taskId")
                                },
                                canSwitchToManager = session.isManagerRole,
                                canReturnToManagerOnBack = lastWorkspaceBeforeSwitch == "MANAGER_PORTAL" && session.isManagerRole,
                                onSwitchToManager = {
                                    val returningToManager = lastWorkspaceBeforeSwitch == "MANAGER_PORTAL"
                                    lastWorkspaceBeforeSwitch = if (returningToManager) null else "READY"
                                    scope.launch {
                                        repository.switchAdminWorkspaceMode(toEngineer = false)
                                    }
                                },
                                onExitApp = onExitApp
                            )
                        }

                        composable(
                            route = "task/{taskId}",
                            arguments = listOf(navArgument("taskId") { type = NavType.IntType })
                        ) { backStackEntry ->
                            val taskId = backStackEntry.arguments?.getInt("taskId") ?: return@composable
                            val detailViewModel: TaskDetailViewModel = viewModel(
                                key = "detail_${session.userId}_$taskId",
                                factory = TaskDetailViewModel.Factory(taskId, repository)
                            )
                            TaskDetailScreen(
                                viewModel = detailViewModel,
                                onBack = { navController.popBackStack() },
                                onSavedSuccess = { saveResult ->
                                    taskListViewModel.onTicketSaved(saveResult.movedToRepairedTab)
                                    val toastText = when {
                                        saveResult.deferred ->
                                            "Интра недоступна. Сохранено в очередь (${saveResult.deferredRecordedAt})"
                                        saveResult.movedToRepairedTab && saveResult.attachedCount > 0 ->
                                            "Статус «Починил» и фото (${saveResult.attachedCount}) сохранены"
                                        saveResult.movedToRepairedTab ->
                                            "Статус изменён на «Починил»"
                                        saveResult.attachedCount > 0 ->
                                            "Прикреплено фото: ${saveResult.attachedCount}"
                                        else -> "Изменения сохранены"
                                    }
                                    Toast.makeText(context, toastText, Toast.LENGTH_LONG).show()
                                    navController.popBackStack()
                                }
                            )
                        }
                    }
                }
            }
        }

        if (gate == RootGate.READY && hasActiveDetailDraft && locationStatus != LocationAccessStatus.READY) {
            val isServiceDisabled = locationStatus == LocationAccessStatus.SERVICE_DISABLED
            Surface(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 8.dp)
                    .fillMaxWidth(),
                shape = RoundedCornerShape(8.dp),
                color = IntraColors.WarningTint,
                border = BorderStroke(1.dp, IntraColors.WarningAmber),
                shadowElevation = 6.dp
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.LocationOff,
                        contentDescription = null,
                        tint = IntraColors.WarningAmber,
                        modifier = Modifier.size(20.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isServiceDisabled) "Геолокация отключена" else "Нет разрешения геолокации",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = IntraColors.TextPrimary
                        )
                        Text(
                            text = "Черновик заявки и фото сохранены. Включите GPS перед отправкой.",
                            style = MaterialTheme.typography.bodySmall,
                            color = IntraColors.TextSecondary
                        )
                    }
                    TextButton(
                        onClick = if (isServiceDisabled) onOpenLocationSettings else onRequestLocationAgain,
                        colors = ButtonDefaults.textButtonColors(contentColor = IntraColors.BrandPrimary)
                    ) {
                        Text("Восстановить", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        if (updateState !is UpdateUiState.Idle && !isUpdateDialogDismissed) {
            UpdateAvailableDialog(
                state = updateState,
                onStartDownload = {
                    val info = when (val st = updateState) {
                        is UpdateUiState.Available -> st.info
                        is UpdateUiState.Error -> st.info
                        else -> null
                    }
                    if (info != null) {
                        appUpdateManager.startDownloadInBackground(info)
                    }
                },
                onInstallNow = {
                    val ready = updateState as? UpdateUiState.ReadyToInstall
                    if (ready != null) {
                        appUpdateManager.launchInstaller(ready.apkFile)
                    }
                },
                onRemindLater = appUpdateManager::dismissDialog,
                onSkipVersion = appUpdateManager::skipVersion,
                onMoveToBackground = appUpdateManager::dismissDialog
            )
        }
    }
    }
}
