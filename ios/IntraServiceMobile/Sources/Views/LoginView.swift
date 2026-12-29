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
                        HStack(spacing: 8) {
                            if isLoading {
                                ProgressView().tint(.white)
                            }
                            Text(isLoading ? "Подключение..." : "Войти")
                                .font(.headline.bold())
                                .foregroundColor(.white)
                        }
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 50)
                        .background(IntraColors.buttonGradient)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(isLoading)
                    .accessibilityIdentifier("login_submit_button")

                    VStack(alignment: .leading, spacing: 4) {
                        Text("Входя в систему, вы подтверждаете ознакомление с условиями обработки корпоративных данных, геолокации и фотодокументов (152-ФЗ).")
                            .font(.caption2)
                            .foregroundColor(IntraColors.textSecondary)
                        Button {
                            showPrivacySheet = true
                        } label: {
                            HStack(spacing: 8) {
                                HyperionIconWell(icon: .settings, size: 26, glyphSize: 15, accentColor: IntraColors.brandPrimary)
                                Text("Настройки, тема, сервер и политика 152-ФЗ")
                                    .font(.caption.bold())
                                    .foregroundColor(IntraColors.brandText)
                            }
                            .frame(minHeight: 44, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("login_privacy_button")
                    }
                }
                .intraCard(cornerRadius: 8)

                HStack(spacing: 8) {
                    IntraPill(text: IntraConfig.serverDisplayHost, fg: IntraColors.textSecondary, bg: IntraColors.surfaceWhite)
                    IntraPill(text: "Версия \(IntraConfig.appVersion)", fg: IntraColors.textSecondary, bg: IntraColors.surfaceWhite)
                }
            }
            .padding(16)
        }
        .background(IntraColors.backgroundIce.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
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
