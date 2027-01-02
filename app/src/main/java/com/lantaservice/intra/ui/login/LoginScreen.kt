package com.lantaservice.intra.ui.login

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Https
import androidx.compose.material.icons.rounded.LocationOff
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.VpnKey
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.R
import com.lantaservice.intra.data.network.IntraConnectionManager
import com.lantaservice.intra.data.storage.SecureSessionStorage
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.IntraWaveBackground
import com.lantaservice.intra.ui.components.PrivacyConsentRow
import com.lantaservice.intra.ui.components.PrivacySummaryDialog
import com.lantaservice.intra.ui.theme.HyperionActionIcon
import com.lantaservice.intra.ui.theme.HyperionActionIconType
import com.lantaservice.intra.ui.theme.HyperionIcon
import com.lantaservice.intra.ui.theme.HyperionIconType
import com.lantaservice.intra.ui.theme.IntraColors
import com.lantaservice.intra.ui.theme.LocalStormTheme
import com.lantaservice.intra.ui.theme.StormOpticalDotGridOverlay
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.util.LocationAccessStatus

@Composable
fun LoginScreen(
    viewModel: LoginViewModel,
    sessionStorage: SecureSessionStorage? = null,
    themeMode: String = StormThemeRegistry.DEFAULT_THEME_ID,
    onThemeModeChange: (String) -> Unit = {},
    accentHex: String = StormThemeRegistry.DEFAULT_ACCENT_HEX,
    onAccentHexChange: (String) -> Unit = {},
    iconPack: String = StormThemeRegistry.DEFAULT_ICON_PACK,
    onIconPackChange: (String) -> Unit = {},
    locationStatus: LocationAccessStatus,
    forcedLogoutNotice: String? = null,
    onDismissForcedLogoutNotice: () -> Unit = {},
    onRequestLocationAgain: () -> Unit,
    onOpenLocationSettings: () -> Unit
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val isNarrowPhone = configuration.screenWidthDp <= 360
    val isShortPhone = configuration.screenHeightDp <= 640
    val lifecycleOwner = LocalLifecycleOwner.current
    var passwordVisible by remember { mutableStateOf(false) }
    var privacyAccepted by remember {
        mutableStateOf(sessionStorage?.isPrivacyPolicyAccepted() ?: false)
    }
    var showPrivacySummaryDialog by remember { mutableStateOf(false) }
    var showSettingsDialog by remember { mutableStateOf(false) }

    if (showPrivacySummaryDialog) {
        PrivacySummaryDialog(
            onDismiss = { showPrivacySummaryDialog = false }
        )
    }

    if (showSettingsDialog) {
        AboutAndPrivacyDialog(
            themeMode = themeMode,
            onThemeModeChange = onThemeModeChange,
            accentHex = accentHex,
            onAccentHexChange = onAccentHexChange,
            iconPack = iconPack,
            onIconPackChange = onIconPackChange,
            onDismiss = { showSettingsDialog = false }
        )
    }

    LaunchedEffect(Unit) {
        viewModel.syncSavedCredentialsIfNeeded()
    }

    LaunchedEffect(locationStatus) {
        viewModel.clearLocationBlockErrorIfNeeded(locationStatus)
        if (locationStatus == LocationAccessStatus.READY && forcedLogoutNotice != null) {
            onDismissForcedLogoutNotice()
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) {
                viewModel.flushRememberedCredentials()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            viewModel.flushRememberedCredentials()
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    val stormTheme = LocalStormTheme.current
    val isDarkLogin = stormTheme.isDark
    val headerInk = stormTheme.textPrimary
    val pillBg = if (isDarkLogin) Color.White.copy(alpha = 0.16f) else stormTheme.surface.copy(alpha = 0.90f)
    val pillBorder = if (isDarkLogin) Color.White.copy(alpha = 0.30f) else stormTheme.border
    val pillInk = stormTheme.textPrimary
    val footerMutedInk = if (isDarkLogin) Color.White.copy(alpha = 0.84f) else stormTheme.textSecondary
    val footerLinkInk = if (isDarkLogin) Color.White.copy(alpha = 0.96f) else IntraColors.SkyText

    val loginContent: @Composable () -> Unit = {
        StormOpticalDotGridOverlay(
            isDark = isDarkLogin,
            alpha = if (isDarkLogin) 0.14f else 0.10f,
            modifier = Modifier.fillMaxSize()
        )
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.systemBars.union(WindowInsets.ime))
                .verticalScroll(rememberScrollState())
                .padding(
                    horizontal = if (isNarrowPhone) 12.dp else 22.dp,
                    vertical = if (isShortPhone) 14.dp else 24.dp
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Image(
                    painter = painterResource(id = R.drawable.ic_app_logo_mark),
                    contentDescription = "IntraService Mobile",
                    modifier = Modifier
                        .size(if (isShortPhone) 54.dp else 64.dp)
                        .clip(RoundedCornerShape(8.dp))
                )
                Spacer(modifier = Modifier.height(if (isShortPhone) 8.dp else 10.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)
                ) {
                    Text(
                        text = "IntraService Mobile",
                        color = headerInk,
                        fontSize = if (isNarrowPhone) 21.sp else 28.sp,
                        fontWeight = FontWeight.Light,
                        letterSpacing = (-0.4).sp,
                        maxLines = 1,
                        softWrap = false,
                        textAlign = TextAlign.Center
                    )
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = pillBg,
                        border = BorderStroke(1.dp, pillBorder)
                    ) {
                        Text(
                            text = BuildConfig.VERSION_NAME,
                            color = pillInk,
                            fontSize = if (isNarrowPhone) 10.sp else 11.sp,
                            lineHeight = 13.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            softWrap = false,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.height(6.dp))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = pillBg,
                    border = if (isDarkLogin) null else BorderStroke(1.dp, pillBorder)
                ) {
                    Text(
                        text = "Мобильное рабочее место инженера",
                        color = pillInk,
                        style = MaterialTheme.typography.labelMedium,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(if (isShortPhone) 14.dp else 22.dp))

            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(8.dp),
                color = IntraColors.SurfaceWhite,
                border = BorderStroke(1.dp, IntraColors.BrandSteelBorder),
                shadowElevation = 14.dp
            ) {
                Column(
                    modifier = Modifier.padding(if (isNarrowPhone) 14.dp else 22.dp),
                    verticalArrangement = Arrangement.spacedBy(if (isNarrowPhone) 10.dp else 14.dp)
                ) {
                    Text(
                        text = "Авторизация",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = IntraColors.TextPrimary
                    )

                    OutlinedTextField(
                        value = state.login,
                        onValueChange = viewModel::onLoginChange,
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Логин или E-mail", fontWeight = FontWeight.Bold) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Person,
                                contentDescription = null,
                                tint = IntraColors.BrandPrimary
                            )
                        },
                        singleLine = true,
                        enabled = !state.isLoading,
                        shape = RoundedCornerShape(6.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = IntraColors.BrandPrimary,
                            unfocusedBorderColor = IntraColors.SubtleBorder
                        ),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email,
                            imeAction = ImeAction.Next
                        ),
                        keyboardActions = KeyboardActions(
                            onNext = { focusManager.moveFocus(FocusDirection.Down) }
                        )
                    )

                    OutlinedTextField(
                        value = state.password,
                        onValueChange = viewModel::onPasswordChange,
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Пароль", fontWeight = FontWeight.Bold) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Lock,
                                contentDescription = null,
                                tint = IntraColors.BrandPrimary
                            )
                        },
                        trailingIcon = {
                            IconButton(onClick = { passwordVisible = !passwordVisible }) {
                                Icon(
                                    imageVector = if (passwordVisible) {
                                        Icons.Rounded.VisibilityOff
                                    } else {
                                        Icons.Rounded.Visibility
                                    },
                                    contentDescription = if (passwordVisible) "Скрыть пароль" else "Показать пароль"
                                )
                            }
                        },
                        singleLine = true,
                        enabled = !state.isLoading,
                        shape = RoundedCornerShape(6.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = IntraColors.BrandPrimary,
                            unfocusedBorderColor = IntraColors.SubtleBorder
                        ),
                        visualTransformation = if (passwordVisible) {
                            VisualTransformation.None
                        } else {
                            PasswordVisualTransformation()
                        },
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Done
                        ),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                focusManager.clearFocus()
                                if (privacyAccepted) {
                                    viewModel.submit(locationStatus)
                                }
                            }
                        )
                    )

                    PrivacyConsentRow(
                        accepted = privacyAccepted,
                        enabled = !state.isLoading,
                        onAcceptedChange = { accepted ->
                            privacyAccepted = accepted
                            sessionStorage?.setPrivacyPolicyAccepted(accepted)
                        },
                        onOpenPolicyDialog = { showPrivacySummaryDialog = true }
                    )

                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = IntraColors.SurfaceMuted,
                        border = BorderStroke(1.dp, IntraColors.SubtleBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Запомнить меня",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Bold,
                                color = IntraColors.TextPrimary
                            )
                            Switch(
                                checked = state.rememberMe,
                                onCheckedChange = viewModel::onRememberMeChange,
                                enabled = !state.isLoading,
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = IntraColors.BrandPrimary
                                )
                            )
                        }
                    }

                    val hasLocationBlock = locationStatus != LocationAccessStatus.READY
                    val hasForcedNotice = !forcedLogoutNotice.isNullOrBlank()
                    AnimatedVisibility(
                        visible = hasLocationBlock || hasForcedNotice,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically()
                    ) {
                        val isServiceDisabled = locationStatus == LocationAccessStatus.SERVICE_DISABLED
                        val isErrorBanner = hasForcedNotice && !hasLocationBlock
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (isErrorBanner) IntraColors.ErrorTint else IntraColors.WarningTint,
                            border = BorderStroke(
                                1.dp,
                                (if (isErrorBanner) IntraColors.ErrorRed else IntraColors.WarningAmber).copy(alpha = 0.55f)
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        imageVector = if (hasLocationBlock) Icons.Rounded.LocationOff else Icons.Rounded.ErrorOutline,
                                        contentDescription = null,
                                        tint = if (isErrorBanner) IntraColors.ErrorRed else IntraColors.WarningAmber,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = when {
                                            isServiceDisabled -> "Геолокация на телефоне отключена"
                                            hasLocationBlock -> "Требуется доступ к геолокации"
                                            else -> "Сеанс завершён"
                                        },
                                        color = if (isErrorBanner) IntraColors.ErrorRed else IntraColors.TextPrimary,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                                Text(
                                    text = when {
                                        hasForcedNotice -> forcedLogoutNotice.orEmpty()
                                        state.portalBaseUrl.isNotBlank() ->
                                            "Для выездных инженеров требуется включённая геолокация. Менеджеры могут войти без GPS."
                                        isServiceDisabled ->
                                            "Авторизация заблокирована до включения геолокации на устройстве. Включите местоположение в настройках телефона."
                                        else ->
                                            "Авторизация заблокирована до подтверждения геолокации. Предоставьте доступ к местоположению."
                                    },
                                    color = if (isErrorBanner) IntraColors.ErrorRed else IntraColors.TextSecondary,
                                    style = MaterialTheme.typography.bodySmall
                                )
                                if (hasLocationBlock) {
                                    OutlinedButton(
                                        onClick = if (isServiceDisabled) onOpenLocationSettings else onRequestLocationAgain,
                                        modifier = Modifier.fillMaxWidth(),
                                        shape = RoundedCornerShape(6.dp),
                                        border = BorderStroke(1.dp, IntraColors.WarningAmber)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.MyLocation,
                                            contentDescription = null,
                                            tint = IntraColors.WarningAmber,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = if (isServiceDisabled) "Включить геолокацию" else "Разрешить геолокацию",
                                            color = IntraColors.WarningAmber,
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                            }
                        }
                    }

                    AnimatedVisibility(
                        visible = state.errorMessage != null,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically()
                    ) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = IntraColors.ErrorTint,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        imageVector = Icons.Rounded.ErrorOutline,
                                        contentDescription = null,
                                        tint = IntraColors.ErrorRed,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = state.errorMessage.orEmpty(),
                                        color = IntraColors.ErrorRed,
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.Medium
                                    )
                                }
                                if (state.showVpnSettingsHint) {
                                    OutlinedButton(
                                        onClick = { IntraConnectionManager.openVpnSettings(context) },
                                        modifier = Modifier.fillMaxWidth(),
                                        shape = RoundedCornerShape(6.dp),
                                        border = BorderStroke(1.dp, IntraColors.ErrorRed)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.VpnKey,
                                            contentDescription = null,
                                            tint = IntraColors.ErrorRed,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = "Открыть настройки VPN",
                                            color = IntraColors.ErrorRed,
                                            style = MaterialTheme.typography.labelMedium
                                        )
                                    }
                                    OutlinedButton(
                                        onClick = {
                                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                            cm?.setPrimaryClip(ClipData.newPlainText("IntraService host", state.serverHost))
                                            Toast.makeText(
                                                context,
                                                "Домен ${state.serverHost} скопирован для исключений VPN",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                        shape = RoundedCornerShape(6.dp),
                                        border = BorderStroke(1.dp, IntraColors.BrandPrimary)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.ContentCopy,
                                            contentDescription = null,
                                            tint = IntraColors.BrandPrimary,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = "Скопировать ${state.serverHost}",
                                            color = IntraColors.BrandPrimary,
                                            style = MaterialTheme.typography.labelMedium
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Button(
                        onClick = {
                            focusManager.clearFocus()
                            sessionStorage?.setPrivacyPolicyAccepted(true)
                            viewModel.submit(locationStatus)
                        },
                        enabled = !state.isLoading && privacyAccepted && (locationStatus == LocationAccessStatus.READY || state.portalBaseUrl.isNotBlank()),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = IntraColors.BrandPrimary,
                            contentColor = Color.White
                        )
                    ) {
                        if (state.isLoading) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 2.5.dp,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Подключение...")
                        } else {
                            Text(
                                text = "Войти",
                                style = MaterialTheme.typography.titleMedium
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = pillBg,
                    border = BorderStroke(1.dp, pillBorder),
                    modifier = Modifier.height(32.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxHeight()
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Https,
                            contentDescription = null,
                            tint = pillInk,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = state.serverHost,
                            color = pillInk,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }

                var versionTapCount by remember { mutableStateOf(0) }
                var lastTapMs by remember { mutableStateOf(0L) }
                var showVpsDialog by remember { mutableStateOf(false) }
                var draftVpsUrl by remember(state.portalBaseUrl) { mutableStateOf(state.portalBaseUrl) }
                var draftTelemetryKey by remember(state.telemetryKey) { mutableStateOf(state.telemetryKey) }
                var vpsStatusNote by remember { mutableStateOf<String?>(null) }

                if (showVpsDialog) {
                    val maxBodyHeight = (configuration.screenHeightDp * 0.52f).dp.coerceIn(200.dp, 360.dp)
                    AlertDialog(
                        onDismissRequest = { showVpsDialog = false },
                        shape = RoundedCornerShape(8.dp),
                        title = { Text("Сервер Отдела менеджера (VPS)") },
                        text = {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = maxBodyHeight)
                                    .verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    text = "Адрес сервера Отдела менеджера, карты GPS и скрытых логов (по умолчанию https://intraservice-mobile.lantaservice.ru).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = IntraColors.TextSecondary
                                )
                                OutlinedTextField(
                                    value = draftVpsUrl,
                                    onValueChange = { draftVpsUrl = it },
                                    singleLine = true,
                                    label = { Text("Адрес сервера (URL)") },
                                    placeholder = { Text("https://intraservice-mobile.lantaservice.ru") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = draftTelemetryKey,
                                    onValueChange = { draftTelemetryKey = it },
                                    singleLine = true,
                                    label = { Text("Ключ X-Telemetry-Key (опционально)") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                if (!vpsStatusNote.isNullOrBlank()) {
                                    Text(
                                        text = vpsStatusNote.orEmpty(),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = IntraColors.BrandPrimary
                                    )
                                }
                            }
                        },
                        confirmButton = {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.End),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                TextButton(onClick = {
                                    draftVpsUrl = BuildConfig.DEFAULT_PORTAL_BASE_URL
                                    draftTelemetryKey = ""
                                    viewModel.savePortalConfig("", "") { _, msg ->
                                        Toast.makeText(context, msg, Toast.LENGTH_SHORT).show()
                                        showVpsDialog = false
                                    }
                                }) {
                                    Text("По умолчанию")
                                }
                                TextButton(onClick = { showVpsDialog = false }) {
                                    Text("Закрыть")
                                }
                                TextButton(onClick = {
                                    vpsStatusNote = "Проверка подключения..."
                                    viewModel.savePortalConfig(draftVpsUrl, draftTelemetryKey) { ok, msg ->
                                        vpsStatusNote = msg
                                        Toast.makeText(context, msg, Toast.LENGTH_SHORT).show()
                                        if (ok) showVpsDialog = false
                                    }
                                }) {
                                    Text("Сохранить", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    )
                }

                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = pillBg,
                    border = BorderStroke(1.dp, pillBorder),
                    modifier = Modifier
                        .height(32.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { showSettingsDialog = true }
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxHeight()
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        HyperionIcon(
                            icon = HyperionIconType.SETTINGS,
                            size = 14.dp,
                            isDark = isDarkLogin,
                            onDarkHeader = isDarkLogin
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Настройки",
                            color = pillInk,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = pillBg,
                    border = BorderStroke(1.dp, pillBorder),
                    modifier = Modifier
                        .height(32.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .clickable {
                            val now = System.currentTimeMillis()
                            versionTapCount = if (now - lastTapMs <= 3000L) versionTapCount + 1 else 1
                            lastTapMs = now
                            if (versionTapCount >= 5) {
                                versionTapCount = 0
                                vpsStatusNote = null
                                showVpsDialog = true
                            }
                        }
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxHeight()
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        HyperionActionIcon(
                            icon = HyperionActionIconType.VERSION_TAG,
                            size = 14.dp,
                            isDark = isDarkLogin,
                            onDarkHeader = isDarkLogin
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Версия ${BuildConfig.VERSION_NAME}",
                            color = pillInk,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                Text(
                    text = "IntraService Mobile ${BuildConfig.VERSION_NAME} | Разработано STORM TEAM | © 2027 STORM TEAM. Все права защищены.",
                    color = footerMutedInk,
                    fontSize = 10.sp,
                    lineHeight = 13.sp,
                    fontWeight = FontWeight.Medium,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Text(
                        text = "Конфиденциальность",
                        color = footerLinkInk,
                        fontSize = 10.sp,
                        lineHeight = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        textDecoration = TextDecoration.Underline,
                        modifier = Modifier.clickable { showPrivacySummaryDialog = true }
                    )
                    Text(
                        text = "Условия",
                        color = footerLinkInk,
                        fontSize = 10.sp,
                        lineHeight = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        textDecoration = TextDecoration.Underline,
                        modifier = Modifier.clickable { showPrivacySummaryDialog = true }
                    )
                }
            }
        }
    }

    if (isDarkLogin) {
        IntraWaveBackground(modifier = Modifier.fillMaxSize()) {
            loginContent()
        }
    } else {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            stormTheme.background,
                            stormTheme.backgroundSecondary
                        )
                    )
                )
        ) {
            loginContent()
        }
    }
}
