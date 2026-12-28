import SwiftUI
import UIKit

struct LoginView: View {
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService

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
            VStack(spacing: 16) {
                VStack(spacing: 8) {
                    Image("ic_app_logo_mark")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 68, height: 68)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .shadow(color: IntraColors.brandBlueDeep.opacity(0.22), radius: 12, y: 6)

                    Text("IntraService Mobile")
                        .font(.title.bold())
                        .foregroundColor(IntraColors.textPrimary)

                    IntraPill(text: "Мобильное рабочее место инженера", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                }
                .padding(.top, 16)

                if let notice = repository.forcedLogoutNotice {
                    Text(notice)
                        .font(.footnote.weight(.medium))
                        .foregroundColor(IntraColors.errorRed)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntraColors.errorTint)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                }

                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 10) {
                        Image("ic_app_logo_mark")
                            .resizable()
                            .frame(width: 28, height: 28)
                            .clipShape(RoundedRectangle(cornerRadius: 7))
                        Text("Авторизация")
                            .font(.headline)
                            .foregroundColor(IntraColors.textPrimary)
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Логин или E-mail")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(IntraColors.textSecondary)
                        HStack {
                            Image(systemName: "person.fill")
                                .foregroundColor(IntraColors.textTertiary)
                            TextField("ivanov или ivanov@lantaservice.com", text: $login)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .accessibilityIdentifier("login_username_field")
                        }
                        .padding(.horizontal, 12)
                        .frame(minHeight: 46)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(IntraColors.subtleBorder))
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Пароль")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(IntraColors.textSecondary)
                        HStack {
                            Image(systemName: "lock.fill")
                                .foregroundColor(IntraColors.textTertiary)
                            if showPassword {
                                TextField("Введите пароль", text: $password)
                                    .accessibilityIdentifier("login_password_field")
                            } else {
                                SecureField("Введите пароль", text: $password)
                                    .accessibilityIdentifier("login_password_field")
                            }
                            Button {
                                showPassword.toggle()
                            } label: {
                                Image(systemName: showPassword ? "eye.slash" : "eye")
                                    .foregroundColor(IntraColors.textSecondary)
                            }
                            .accessibilityLabel(showPassword ? "Скрыть пароль" : "Показать пароль")
                        }
                        .padding(.horizontal, 12)
                        .frame(minHeight: 46)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(IntraColors.subtleBorder))
                    }

                    Toggle("Запомнить меня", isOn: $rememberMe)
                        .tint(IntraColors.brandPrimary)
                        .font(.subheadline.weight(.medium))

                    if locationService.accessStatus != .ready {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(locationService.accessStatus == .serviceDisabled
                                 ? "Геолокация на телефоне отключена"
                                 : "Требуется доступ к геолокации")
                                .font(.subheadline.weight(.bold))
                            Text("Без геолокации вход выполняется в режиме просмотра заявок. Для отправки ремонта или перевода в СПВ потребуется включить GPS.")
                                .font(.caption)
                            Button {
                                if locationService.accessStatus == .notDetermined {
                                    locationService.requestAuthorization()
                                } else if let url = URL(string: UIApplication.openSettingsURLString) {
                                    UIApplication.shared.open(url)
                                }
                            } label: {
                                Text(locationService.accessStatus == .notDetermined ? "Разрешить геолокацию" : "Открыть настройки")
                                    .font(.caption.weight(.semibold))
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(IntraColors.warningAmber)
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntraColors.warningTint)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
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
                                    Button("Настройки iPhone") {
                                        if let url = URL(string: UIApplication.openSettingsURLString) {
                                            UIApplication.shared.open(url)
                                        }
                                    }
                                    .font(.caption.bold())
                                    .buttonStyle(.bordered)
                                }
                            }
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntraColors.errorTint)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    Button {
                        submitLogin()
                    } label: {
                        HStack {
                            if isLoading {
                                ProgressView().tint(.white)
                            }
                            Text(isLoading ? "Подключение..." : "Войти")
                                .font(.headline)
                        }
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 50)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(IntraColors.brandPrimary)
                    .disabled(isLoading)
                    .accessibilityIdentifier("login_submit_button")

                    VStack(alignment: .leading, spacing: 4) {
                        Text("Входя в систему, вы подтверждаете ознакомление с условиями обработки корпоративных данных, геолокации и фотодокументов (152-ФЗ).")
                            .font(.caption2)
                            .foregroundColor(IntraColors.textSecondary)
                        Button {
                            showPrivacySheet = true
                        } label: {
                            Label("Политика конфиденциальности и сведения", systemImage: "hand.raised.fill")
                                .font(.caption.weight(.semibold))
                        }
                        .buttonStyle(.plain)
                        .foregroundColor(IntraColors.brandPrimary)
                        .accessibilityIdentifier("login_privacy_button")
                    }
                }
                .intraCard(cornerRadius: 24)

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
                                        vpsStatusMsg = "Адрес сохранён, но сервер пока недоступен: \(error.localizedDescription)"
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
                    errorMessage = error.localizedDescription
                    showVpnHint = (error as? IntraApiError)?.isVpnBlocked == true
                }
            }
        }
    }
}
