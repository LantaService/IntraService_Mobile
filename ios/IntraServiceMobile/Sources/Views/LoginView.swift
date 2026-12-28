import SwiftUI
import UIKit

struct LoginView: View {
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService
    @ObservedObject private var themeManager = IntraThemeManager.shared

    @State private var login: String = ""
    @State private var password: String = ""
    @State private var rememberMe: Bool = true
    @State private var showPassword: Bool = false
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var showVpnHint: Bool = false
    @State private var portalBaseUrl: String = ""
    @State private var telemetryKey: String = ""
    @State private var versionTapCount: Int = 0
    @State private var lastVersionTapTime: Date = .distantPast
    @State private var showVpsSheet: Bool = false
    @State private var vpsStatusMsg: String?
    @State private var showPrivacySheet: Bool = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                VStack(spacing: 8) {
                    Image("ic_app_logo_mark")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 68, height: 68)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .shadow(color: IntraColors.brandBlueDeep.opacity(0.22), radius: 10, y: 4)

                    Text("IntraService Mobile")
                        .font(.title.bold())
                        .foregroundColor(IntraColors.textPrimary)

                    IntraPill(
                        text: "Мобильное рабочее место инженера",
                        fg: IntraColors.textPrimary,
                        bg: IntraColors.skyTint,
                        borderColor: IntraColors.brandPrimary.opacity(0.45)
                    )
                }
                .padding(.top, 14)

                if let update = repository.availableUpdate, update.hasUpdate {
                    AppUpdateNoticeBanner(update: update) {
                        showPrivacySheet = true
                    }
                }

                if let notice = repository.forcedLogoutNotice {
                    Text(notice)
                        .font(.footnote.weight(.medium))
                        .foregroundColor(IntraColors.errorRed)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntraColors.errorTint)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                .stroke(IntraColors.errorRed.opacity(0.4), lineWidth: 1)
                        )
                }

                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 10) {
                        Image("ic_app_logo_mark")
                            .resizable()
                            .frame(width: 28, height: 28)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        Text("Авторизация")
                            .font(.headline.bold())
                            .foregroundColor(IntraColors.textPrimary)
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Логин или электронная почта")
                            .font(.caption.bold())
                            .foregroundColor(IntraColors.textPrimary)
                        HStack {
                            Image(systemName: "person.fill")
                                .foregroundColor(IntraColors.textTertiary)
                            TextField("ivanov или ivanov@lantaservice.com", text: $login)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .foregroundColor(IntraColors.textPrimary)
                                .accessibilityIdentifier("login_username_field")
                        }
                        .padding(.horizontal, 12)
                        .frame(minHeight: 46)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(IntraColors.subtleBorder, lineWidth: 1)
                        )
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Пароль")
                            .font(.caption.bold())
                            .foregroundColor(IntraColors.textPrimary)
                        HStack {
                            Image(systemName: "lock.fill")
                                .foregroundColor(IntraColors.textTertiary)
                            if showPassword {
                                TextField("Введите пароль", text: $password)
                                    .foregroundColor(IntraColors.textPrimary)
                                    .accessibilityIdentifier("login_password_field")
                            } else {
                                SecureField("Введите пароль", text: $password)
                                    .foregroundColor(IntraColors.textPrimary)
                                    .accessibilityIdentifier("login_password_field")
                            }
                            Button {
                                showPassword.toggle()
                            } label: {
                                Image(systemName: showPassword ? "eye.slash" : "eye")
                                    .foregroundColor(IntraColors.textSecondary)
                                    .frame(minWidth: 44, minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(showPassword ? "Скрыть пароль" : "Показать пароль")
                        }
                        .padding(.leading, 12)
                        .padding(.trailing, 4)
                        .frame(minHeight: 46)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(IntraColors.subtleBorder, lineWidth: 1)
                        )
                    }

                    Toggle(isOn: $rememberMe) {
                        Text("Запомнить меня")
                            .font(.subheadline.bold())
                            .foregroundColor(IntraColors.textPrimary)
                    }
                    .tint(IntraColors.brandPrimary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .stroke(IntraColors.subtleBorder, lineWidth: 1)
                    )

                    if locationService.accessStatus != .ready {
                        GeoStatusWarningBanner(locationService: locationService, presentation: .inlineBanner)
                    }

                    if let errorMessage {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(errorMessage)
                                .font(.footnote.weight(.medium))
                                .foregroundColor(IntraColors.errorRed)
                            if showVpnHint {
                                HStack(spacing: 8) {
                                    Button("Скопировать домен") {
                                        UIPasteboard.general.string = IntraConfig.serverDisplayHost
                                    }
                                    .font(.caption.bold())
                                    .buttonStyle(.bordered)
                                    .frame(minHeight: 44)
                                    Button("Настройки iPhone") {
                                        if let url = URL(string: UIApplication.openSettingsURLString) {
                                            UIApplication.shared.open(url)
                                        }
                                    }
                                    .font(.caption.bold())
                                    .buttonStyle(.bordered)
                                    .frame(minHeight: 44)
                                }
                            }
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntraColors.errorTint)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                .stroke(IntraColors.errorRed.opacity(0.4), lineWidth: 1)
                        )
                    }

                    Button {
                        submitLogin()
                    } label: {
                        HStack {
                            if isLoading {
                                ProgressView().tint(.white)
                            }
                            Text(isLoading ? "Подключение..." : "Войти")
                                .font(.headline.bold())
                        }
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 50)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(IntraColors.brandPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .disabled(isLoading)
                    .accessibilityIdentifier("login_submit_button")

                    VStack(alignment: .leading, spacing: 4) {
                        Text("Входя в систему, вы подтверждаете ознакомление с условиями обработки корпоративных данных, геолокации и фотодокументов (152-ФЗ).")
                            .font(.caption2)
                            .foregroundColor(IntraColors.textSecondary)
                        Button {
                            showPrivacySheet = true
                        } label: {
                            Label("Настройки, тема и политика 152-ФЗ", systemImage: "gearshape.fill")
                                .font(.caption.bold())
                                .frame(minHeight: 44, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .foregroundColor(IntraColors.brandPrimary)
                        .accessibilityIdentifier("login_privacy_button")
                    }
                }
                .intraCard(cornerRadius: 8)

                HStack(spacing: 8) {
                    IntraPill(text: IntraConfig.serverDisplayHost, fg: IntraColors.textSecondary, bg: IntraColors.surfaceWhite)
                    IntraPill(text: "Версия \(IntraConfig.appVersion)", fg: IntraColors.textSecondary, bg: IntraColors.surfaceWhite)
                        .onTapGesture {
                            let now = Date()
                            if now.timeIntervalSince(lastVersionTapTime) <= 3 {
                                versionTapCount += 1
                            } else {
                                versionTapCount = 1
                            }
                            lastVersionTapTime = now
                            if versionTapCount >= 5 {
                                versionTapCount = 0
                                vpsStatusMsg = nil
                                showVpsSheet = true
                            }
                        }
                }
            }
            .padding(16)
        }
        .background(IntraColors.backgroundIce.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
        .sheet(isPresented: $showVpsSheet) {
            NavigationStack {
                Form {
                    Section("Сервер Отдела менеджера (VPS)") {
                        TextField("https://intraservice-mobile.lantaservice.ru", text: $portalBaseUrl)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                        TextField("Ключ X-Telemetry-Key (необязательно)", text: $telemetryKey)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        if let vpsStatusMsg {
                            Text(vpsStatusMsg)
                                .font(.caption)
                                .foregroundColor(IntraColors.brandPrimary)
                        }
                    }
                    Section {
                        Button("Проверить и сохранить") {
                            vpsStatusMsg = "Проверка подключения..."
                            repository.savePortalConfig(baseUrl: portalBaseUrl, telemetryKey: telemetryKey)
                            portalBaseUrl = repository.getPortalBaseUrl()
                            telemetryKey = repository.getTelemetryKey()
                            if portalBaseUrl.isEmpty {
                                showVpsSheet = false
                                return
                            }
                            Task {
                                do {
                                    _ = try await repository.checkPortalConfig(baseUrl: portalBaseUrl)
                                    await MainActor.run {
                                        vpsStatusMsg = "Сервер VPS подключён и сохранён"
                                        showVpsSheet = false
                                    }
                                } catch {
                                    await MainActor.run {
                                        vpsStatusMsg = "Адрес сохранён, но сервер пока недоступен: \(IntraDomainLogic.localizeNetworkError(error))"
                                    }
                                }
                            }
                        }
                        Button("По умолчанию", role: .destructive) {
                            telemetryKey = ""
                            repository.savePortalConfig(baseUrl: "", telemetryKey: "")
                            portalBaseUrl = repository.getPortalBaseUrl()
                            showVpsSheet = false
                        }
                    }
                }
                .navigationTitle("Подключение к VPS")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Закрыть") { showVpsSheet = false }
                    }
                }
            }
        }
        .sheet(isPresented: $showPrivacySheet) {
            PrivacyAndAboutSheet(repository: repository)
        }
        .onChange(of: locationService.accessStatus) { status in
            if status == .ready {
                errorMessage = nil
            }
        }
        .task {
            await locationService.refreshAccessStatusAsync()
        }
        .onAppear {
            portalBaseUrl = repository.getPortalBaseUrl()
            telemetryKey = repository.getTelemetryKey()
            if let creds = KeychainStorage.loadRememberedCreds(), creds.rememberMe {
                login = creds.login
                password = creds.password
                rememberMe = true
            }
        }
    }

    private func submitLogin() {
        isLoading = true
        errorMessage = nil
        showVpnHint = false
        let gpsReady = locationService.accessStatus == .ready
        Task {
            do {
                _ = try await repository.login(
                    rawLogin: login,
                    password: password,
                    rememberMe: rememberMe,
                    isGpsReady: gpsReady
                )
                await MainActor.run { isLoading = false }
            } catch {
                await MainActor.run {
                    isLoading = false
                    errorMessage = IntraDomainLogic.localizeNetworkError(error)
                    showVpnHint = (error as? IntraApiError)?.isVpnBlocked == true
                }
            }
        }
    }
}
