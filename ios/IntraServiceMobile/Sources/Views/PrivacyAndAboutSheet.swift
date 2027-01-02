import SwiftUI
import UIKit

private struct PrivacyActivityShareSheet: UIViewControllerRepresentable {
    let fileURL: URL
    let onComplete: () -> Void

    func makeUIViewController(context: Context) -> UIActivityViewController {
        let vc = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
        vc.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: fileURL)
            DispatchQueue.main.async {
                onComplete()
            }
        }
        return vc
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

struct PrivacyAndAboutSheet: View {
    var repository: IntraRepository? = nil

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var themeManager = IntraThemeManager.shared

    @State private var isExporting = false
    @State private var isDeleting = false
    @State private var showDeleteConfirm = false
    @State private var statusMessage: String?
    @State private var statusIsError = false
    @State private var exportShareURL: URL?
    @State private var showExportShareSheet = false

    @State private var localUpdateInfo: AppUpdateInfo?
    @State private var isCheckingLocalUpdate = false
    @State private var localUpdateError: String?

    @State private var portalBaseUrlDraft: String = ""
    @State private var telemetryKeyDraft: String = ""
    @State private var vpsTestStatus: String?
    @State private var vpsTestIsError: Bool = false
    @State private var isTestingVps: Bool = false

    private var isAuthenticated: Bool {
        repository?.currentSession != nil
    }

    private var displayedUpdate: AppUpdateInfo? {
        repository?.availableUpdate ?? localUpdateInfo
    }

    private var isCheckingUpdates: Bool {
        (repository?.isCheckingUpdates ?? false) || isCheckingLocalUpdate
    }

    private var updateErrorText: String? {
        repository?.updateCheckError ?? localUpdateError
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        appearanceSection
                        if repository != nil {
                            vpsServerSection
                        }
                        updatesSection
                        privacySection
                            .id("storm_privacy_section")
                        licensesSection
                            .id("storm_terms_section")
                        versionFooterSection(scrollProxy: proxy)
                    }
                    .padding(12)
                }
                .background(
                    ZStack {
                        IntraColors.backgroundIce.ignoresSafeArea()
                        StormOpticalDotGridView()
                    }
                )
            }
            .navigationTitle("Настройки и сведения")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { dismiss() }
                        .accessibilityIdentifier("privacy_done_button")
                }
            }
            .alert("Удалить данные на портале?", isPresented: $showDeleteConfirm) {
                Button("Удалить", role: .destructive) {
                    deleteMyData()
                }
                Button("Отмена", role: .cancel) {}
            } message: {
                Text("Будут удалены ваша история координат, диагностические логи и кэш заявок на сервере портала.")
            }
            .sheet(isPresented: $showExportShareSheet) {
                if let url = exportShareURL {
                    PrivacyActivityShareSheet(fileURL: url) {
                        exportShareURL = nil
                    }
                }
            }
            .onAppear {
                if let repository {
                    portalBaseUrlDraft = repository.getPortalBaseUrl()
                    telemetryKeyDraft = repository.getTelemetryKey()
                }
            }
            .task {
                if displayedUpdate == nil && !isCheckingUpdates {
                    await triggerUpdateCheck(force: false)
                }
            }
        }
    }

    private var liveAppearancePreviewCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Text("Предпросмотр")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textPrimary)
                Spacer(minLength: 4)
                IntraPill(
                    text: themeManager.activeStructure.displayName,
                    fg: IntraColors.textPrimary,
                    bg: IntraColors.brandPrimary.opacity(0.14),
                    borderColor: IntraColors.brandPrimary
                )
            }

            HStack(alignment: .center, spacing: 8) {
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .fill(themeManager.activeAccent.color)
                    .frame(width: 14, height: 14)
                    .overlay(
                        RoundedRectangle(cornerRadius: 4, style: .continuous)
                            .stroke(IntraColors.textPrimary.opacity(0.3), lineWidth: 1)
                    )
                Text("IntraService Mobile")
                    .font(IntraTypography.font(size: 13, weight: .bold))
                    .foregroundColor(IntraColors.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(IntraConfig.appVersion)
                    .font(.caption2.bold())
                    .foregroundColor(IntraColors.textPrimary)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(IntraColors.brandPrimary.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .stroke(IntraColors.brandPrimary, lineWidth: 1)
                    )
                Spacer(minLength: 0)
            }

            HStack(spacing: 12) {
                HyperionIcon(icon: .work, pack: themeManager.activeIconPack, isDark: themeManager.activeTheme.isDark, size: 22)
                HyperionIcon(icon: .map, pack: themeManager.activeIconPack, isDark: themeManager.activeTheme.isDark, size: 22)
                HyperionIcon(icon: .chart, pack: themeManager.activeIconPack, isDark: themeManager.activeTheme.isDark, size: 22)
                HyperionIcon(icon: .users, pack: themeManager.activeIconPack, isDark: themeManager.activeTheme.isDark, size: 22)
                Spacer(minLength: 4)
                Text(themeManager.activeTheme.displayName)
                    .font(.caption2.bold())
                    .foregroundColor(IntraColors.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }

            Text("\(themeManager.activeAccent.displayName) | \(themeManager.activeIconPack.displayName)")
                .font(.caption2)
                .foregroundColor(IntraColors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            ZStack {
                IntraColors.backgroundElevated
                StormOpticalDotGridView(isDark: themeManager.activeTheme.isDark)
            }
        )
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(IntraColors.brandPrimary, lineWidth: 1.5)
        )
    }

    private var appearanceSection: some View {
        let themeCols = [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)]
        let accentCols = [
            GridItem(.flexible(), spacing: 8),
            GridItem(.flexible(), spacing: 8),
            GridItem(.flexible(), spacing: 8)
        ]
        let structureCols = [
            GridItem(.flexible(), spacing: 8),
            GridItem(.flexible(), spacing: 8)
        ]
        let iconPackCols = [
            GridItem(.flexible(), spacing: 8),
            GridItem(.flexible(), spacing: 8)
        ]

        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                HyperionIconWell(icon: .settings, size: 28, glyphSize: 18, accentColor: IntraColors.brandPrimary)
                Text("Оформление")
                    .font(.headline.bold())
                    .foregroundColor(IntraColors.textPrimary)
                Spacer(minLength: 4)
                IntraPill(
                    text: "STORM PRISM 5.0.0",
                    fg: IntraColors.textPrimary,
                    bg: IntraColors.brandPrimary.opacity(0.14),
                    borderColor: IntraColors.brandPrimary
                )
            }

            liveAppearancePreviewCard

            Text("Тема интерфейса")
                .font(.caption.bold())
                .foregroundColor(IntraColors.textSecondary)

            LazyVGrid(columns: themeCols, spacing: 8) {
                ForEach(StormHyperionTheme.allCases) { theme in
                    let selected = themeManager.activeTheme == theme
                    Button {
                        themeManager.setTheme(theme)
                    } label: {
                        HStack(spacing: 8) {
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .fill(Color(hex: theme.swatchHex))
                                .frame(width: 18, height: 18)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                                        .stroke(IntraColors.textPrimary.opacity(0.35), lineWidth: 1)
                                )
                            Text(theme.displayName)
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 2)
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 7)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .background(selected ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(selected ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: selected ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }

            Text("Цветовой акцент")
                .font(.caption.bold())
                .foregroundColor(IntraColors.textSecondary)
                .padding(.top, 4)

            LazyVGrid(columns: accentCols, spacing: 8) {
                ForEach(StormHyperionAccent.allCases) { accent in
                    let selected = themeManager.activeAccent == accent
                    Button {
                        themeManager.setAccent(accent)
                    } label: {
                        HStack(spacing: 6) {
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .fill(accent.color)
                                .frame(width: 14, height: 14)
                            Text(accent.displayName)
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 7)
                        .padding(.vertical, 6)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .background(selected ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(selected ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: selected ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }

            Text("Структура навигации")
                .font(.caption.bold())
                .foregroundColor(IntraColors.textSecondary)
                .padding(.top, 4)

            LazyVGrid(columns: structureCols, spacing: 8) {
                ForEach(StormNavigationStructure.allCases) { structure in
                    let selected = themeManager.activeStructure == structure
                    Button {
                        themeManager.setStructure(structure)
                    } label: {
                        HStack(spacing: 6) {
                            Text(structure.rawValue.uppercased())
                                .font(.caption2.bold())
                                .foregroundColor(selected ? IntraColors.textPrimary : IntraColors.textSecondary)
                                .padding(.horizontal, 5)
                                .padding(.vertical, 2)
                                .background(selected ? IntraColors.brandPrimary.opacity(0.22) : IntraColors.surfaceWhite)
                                .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                            Text(structure.displayName)
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 7)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .background(selected ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(selected ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: selected ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }

            Text("Стиль иконок (STORM PRISM 5.0.0)")
                .font(.caption.bold())
                .foregroundColor(IntraColors.textSecondary)
                .padding(.top, 4)

            LazyVGrid(columns: iconPackCols, spacing: 8) {
                ForEach(StormIconPack.allCases) { pack in
                    let selected = themeManager.activeIconPack == pack
                    Button {
                        themeManager.setIconPack(pack)
                    } label: {
                        HStack(alignment: .center, spacing: 8) {
                            HyperionIcon(
                                icon: .chart,
                                pack: pack,
                                isDark: themeManager.activeTheme.isDark,
                                size: 22,
                                onHeader: false
                            )
                            Text(pack.displayName)
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 7)
                        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                        .background(selected ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(selected ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: selected ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .intraCard(cornerRadius: 8)
    }

    private var vpsServerSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                HyperionIconWell(icon: .logs, size: 28, glyphSize: 16, accentColor: IntraColors.brandPrimary)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Сервер портала и диагностика")
                        .font(.headline.bold())
                        .foregroundColor(IntraColors.textPrimary)
                    Text("Текущий хост: \(IntraConfig.serverDisplayHost)")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                }
            }

            VStack(alignment: .leading, spacing: 4) {
                Text("Адрес сервера Отдела менеджера (VPS)")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textSecondary)
                TextField("https://intraservice-mobile.lantaservice.ru", text: $portalBaseUrlDraft)
                    .font(.caption)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .padding(.horizontal, 10)
                    .frame(minHeight: 42)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
            }

            VStack(alignment: .leading, spacing: 4) {
                Text("Ключ телеметрии (необязательно)")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textSecondary)
                TextField("X-Telemetry-Key", text: $telemetryKeyDraft)
                    .font(.caption)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .padding(.horizontal, 10)
                    .frame(minHeight: 42)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
            }

            HStack(spacing: 8) {
                Button {
                    saveAndCheckVpsConfig()
                } label: {
                    HStack(spacing: 6) {
                        if isTestingVps {
                            ProgressView().controlSize(.small).tint(.white)
                        } else {
                            HyperionIcon(icon: .refresh, size: 15, onHeader: true)
                        }
                        Text(isTestingVps ? "Проверка..." : "Проверить и сохранить")
                            .font(.caption.bold())
                            .foregroundColor(.white)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(IntraColors.buttonGradient)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(isTestingVps)

                Button {
                    telemetryKeyDraft = ""
                    repository?.savePortalConfig(baseUrl: "", telemetryKey: "")
                    portalBaseUrlDraft = repository?.getPortalBaseUrl() ?? IntraConfig.defaultPortalBaseURL
                    vpsTestIsError = false
                    vpsTestStatus = "Восстановлен адрес по умолчанию: \(portalBaseUrlDraft)"
                } label: {
                    Text("Сбросить")
                        .font(.caption.bold())
                        .foregroundColor(IntraColors.textPrimary)
                        .padding(.horizontal, 12)
                        .frame(minHeight: 44)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                }
                .buttonStyle(.plain)
                .disabled(isTestingVps)
            }

            if let vpsTestStatus, !vpsTestStatus.isEmpty {
                Text(vpsTestStatus)
                    .font(.caption.weight(.medium))
                    .foregroundColor(vpsTestIsError ? IntraColors.errorRed : IntraColors.emeraldDeep)
                    .padding(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(vpsTestIsError ? IntraColors.errorTint : IntraColors.emeraldTint)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            }
        }
        .intraCard(cornerRadius: 8)
    }

    private func saveAndCheckVpsConfig() {
        guard let repository else { return }
        isTestingVps = true
        vpsTestIsError = false
        vpsTestStatus = "Проверка подключения к серверу..."
        repository.savePortalConfig(baseUrl: portalBaseUrlDraft, telemetryKey: telemetryKeyDraft)
        portalBaseUrlDraft = repository.getPortalBaseUrl()
        telemetryKeyDraft = repository.getTelemetryKey()
        guard !portalBaseUrlDraft.isEmpty else {
            isTestingVps = false
            vpsTestStatus = "Адрес очищен"
            return
        }
        Task {
            do {
                let ver = try await repository.checkPortalConfig(baseUrl: portalBaseUrlDraft)
                await MainActor.run {
                    isTestingVps = false
                    vpsTestIsError = false
                    vpsTestStatus = "Сервер подключён (ответ: \(ver))"
                }
            } catch {
                await MainActor.run {
                    isTestingVps = false
                    vpsTestIsError = true
                    vpsTestStatus = "Адрес сохранён, но сервер недоступен: \(IntraDomainLogic.localizeNetworkError(error))"
                }
            }
        }
    }

    private var updatesSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Обновления приложения")
                    .font(.headline.bold())
                    .foregroundColor(IntraColors.textPrimary)
                Spacer()
                IntraPill(
                    text: IntraConfig.appVersion,
                    fg: IntraColors.textPrimary,
                    bg: IntraColors.brandPrimary.opacity(0.14),
                    borderColor: IntraColors.brandPrimary
                )
            }

            Button {
                Task { await triggerUpdateCheck(force: true) }
            } label: {
                HStack(spacing: 8) {
                    if isCheckingUpdates {
                        ProgressView().controlSize(.small).tint(.white)
                    } else {
                        Image(systemName: "arrow.triangle.2.circlepath")
                    }
                    Text(isCheckingUpdates ? "Проверка обновлений..." : "Проверить обновления")
                        .font(.caption.bold())
                        .lineLimit(1)
                        .minimumScaleFactor(0.82)
                }
                .frame(maxWidth: .infinity, minHeight: 42)
            }
            .buttonStyle(.borderedProminent)
            .tint(IntraColors.brandPrimary)
            .disabled(isCheckingUpdates)

            if let err = updateErrorText, !err.isEmpty {
                Text("Ошибка проверки обновлений: \(err)")
                    .font(.caption)
                    .foregroundColor(IntraColors.errorRed)
                    .padding(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.errorTint)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            } else if let info = displayedUpdate {
                VStack(alignment: .leading, spacing: 6) {
                    Text(info.hasUpdate
                         ? "Доступна новая версия \(info.latestVersion) (установлена \(info.currentVersion))"
                         : "Установлена актуальная версия \(info.currentVersion)")
                        .font(.caption.bold())
                        .foregroundColor(info.hasUpdate ? IntraColors.brandPrimary : IntraColors.emeraldDeep)

                    if !info.changelog.isEmpty {
                        Text("Список изменений:")
                            .font(.caption2.bold())
                            .foregroundColor(IntraColors.textSecondary)
                        Text(info.changelog)
                            .font(.caption)
                            .foregroundColor(IntraColors.textPrimary)
                    }

                    if info.hasUpdate, let url = URL(string: info.downloadUrl) ?? URL(string: info.htmlUrl) {
                        Button {
                            UIApplication.shared.open(url)
                        } label: {
                            Label("Скачать обновление (GitHub / SideStore)", systemImage: "arrow.down.circle.fill")
                                .font(.caption.bold())
                                .frame(maxWidth: .infinity, minHeight: 44)
                        }
                        .buttonStyle(.bordered)
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(IntraColors.subtleBorder, lineWidth: 1)
                )
            }
        }
        .intraCard(cornerRadius: 8)
    }

    private var privacySection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Политика конфиденциальности (152-ФЗ)")
                .font(.headline.bold())
                .foregroundColor(IntraColors.textPrimary)

            Text("Оператор и назначение")
                .font(.subheadline.bold())
                .foregroundColor(IntraColors.textPrimary)
                .accessibilityIdentifier("privacy_policy_section")
            Text("Приложение IntraService Mobile предназначено для корпоративного сопровождения выездных сервисных заявок ООО «ЛантаСервис» в системе IntraService (\(IntraConfig.serverDisplayHost)).")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)

            Text("Состав обрабатываемых данных")
                .font(.subheadline.bold())
                .foregroundColor(IntraColors.textPrimary)
                .padding(.top, 4)
            Text("1. Учётные данные и токены сессии хранятся в защищённом хранилище устройства (Keychain) без облачного резервного копирования только при включённой опции «Запомнить меня».\n2. Координаты геолокации и адрес объекта при открытии и закрытии заявки фиксируются для подтверждения прибытия инженера и отображения маршрута в Отделе менеджера.\n3. Фотографии документов (АВР, тест-лист, лист конфигурации) и распознанные счётчики или серийные номера передаются в карточку заявки.\n4. Техническая диагностика ошибок используется для расследования сбоев синхронизации.")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)

            Text("Сроки хранения, экспорт и удаление (ст. 14, 21 152-ФЗ)")
                .font(.subheadline.bold())
                .foregroundColor(IntraColors.textPrimary)
                .padding(.top, 4)
            Text("Локальные кэши заявок и завершённых работ хранятся 30 дней с автоматической очисткой и исключены из резервных копий iCloud. Временные фото вложений удаляются сразу после отправки или через 7 дней. При выходе из аккаунта очищаются сессия, ключи уведомлений и кэши. Самостоятельный экспорт и удаление ваших данных на портале \(IntraConfig.defaultPortalBaseURL) доступны прямо из этого раздела в авторизованной сессии.")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)

            if isAuthenticated {
                VStack(alignment: .leading, spacing: 8) {
                    Divider().padding(.vertical, 2)
                    Button {
                        exportMyData()
                    } label: {
                        HStack(spacing: 8) {
                            if isExporting {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "square.and.arrow.up")
                            }
                            Text(isExporting ? "Выгрузка данных..." : "Выгрузить мои данные (JSON)")
                                .font(.caption.bold())
                        }
                        .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(IntraColors.brandPrimary)
                    .disabled(isExporting || isDeleting)
                    .accessibilityIdentifier("privacy_export_button")

                    Button(role: .destructive) {
                        showDeleteConfirm = true
                    } label: {
                        HStack(spacing: 8) {
                            if isDeleting {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "trash")
                            }
                            Text(isDeleting ? "Удаление данных..." : "Удалить мои данные на портале")
                                .font(.caption.bold())
                        }
                        .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.bordered)
                    .disabled(isExporting || isDeleting)
                    .accessibilityIdentifier("privacy_delete_button")
                }
            }

            if let statusMessage {
                Text(statusMessage)
                    .font(.caption.weight(.medium))
                    .foregroundColor(statusIsError ? IntraColors.errorRed : IntraColors.emeraldDeep)
                    .padding(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(statusIsError ? IntraColors.errorTint : IntraColors.emeraldTint)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            }
        }
        .intraCard(cornerRadius: 8)
    }

    private var licensesSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Сторонние компоненты и картографические лицензии")
                .font(.headline.bold())
                .foregroundColor(IntraColors.textPrimary)

            Text("Leaflet (лицензия BSD-2-Clause)")
                .font(.subheadline.bold())
                .foregroundColor(IntraColors.textPrimary)
            Text("Copyright (c) 2010-2024 Vladimir Agafonkin, CloudMade. Используется для интерактивной карты инженеров и маршрутов.")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)

            Divider()

            Text("Картографические данные и геокодирование")
                .font(.subheadline.bold())
                .foregroundColor(IntraColors.textPrimary)
            Text("- Данные OpenStreetMap (ODbL)\n- Подложка карт CARTO\n- Яндекс Карты\n- Системные службы Apple (геолокация, геокодирование и распознавание текста)")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)
        }
        .intraCard(cornerRadius: 8)
    }

    private func versionFooterSection(scrollProxy: ScrollViewProxy) -> some View {
        let buildNumber = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "61"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text("IntraService Mobile \(IntraConfig.appVersion)")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Spacer(minLength: 4)
                Text("Сборка \(buildNumber)")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }

            Divider()

            Text("IntraService Mobile \(IntraConfig.appVersion) | Разработано STORM TEAM | © 2027 STORM TEAM. Все права защищены.")
                .font(.caption2)
                .foregroundColor(IntraColors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 12) {
                Button {
                    withAnimation(.easeInOut(duration: 0.25)) {
                        scrollProxy.scrollTo("storm_privacy_section", anchor: .top)
                    }
                } label: {
                    Text("Конфиденциальность")
                        .font(.caption2.bold())
                        .foregroundColor(IntraColors.brandText)
                        .frame(minHeight: 36)
                }
                .buttonStyle(.plain)

                Button {
                    withAnimation(.easeInOut(duration: 0.25)) {
                        scrollProxy.scrollTo("storm_terms_section", anchor: .top)
                    }
                } label: {
                    Text("Условия")
                        .font(.caption2.bold())
                        .foregroundColor(IntraColors.brandText)
                        .frame(minHeight: 36)
                }
                .buttonStyle(.plain)

                Spacer(minLength: 0)
            }
        }
        .intraCard(cornerRadius: 8)
    }

    private func triggerUpdateCheck(force: Bool) async {
        if let repository {
            await repository.checkForUpdates(force: force)
            return
        }
        if isCheckingLocalUpdate { return }
        isCheckingLocalUpdate = true
        localUpdateError = nil
        do {
            let client = ManagerPortalClient()
            let info = try await client.checkLatestRelease(currentVersion: IntraConfig.appVersion)
            await MainActor.run {
                localUpdateInfo = info
                isCheckingLocalUpdate = false
            }
        } catch {
            await MainActor.run {
                localUpdateError = IntraDomainLogic.localizeNetworkError(error)
                isCheckingLocalUpdate = false
            }
        }
    }

    private func exportMyData() {
        guard let repository else { return }
        isExporting = true
        statusMessage = nil
        statusIsError = false
        Task {
            do {
                let auth = try await repository.ensurePortalSessionToken()
                let data = try await repository.portalClient.exportPrivacyData(baseUrl: auth.baseUrl, token: auth.token)
                let rawLogin = repository.currentSession?.login ?? "user"
                let safeLogin = rawLogin
                    .map { ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") ? String($0) : "_" }
                    .joined()
                let fileName = "intraservice-privacy-\(safeLogin.isEmpty ? "user" : safeLogin).json"
                let fileUrl = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
                try data.write(to: fileUrl, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                await MainActor.run {
                    isExporting = false
                    exportShareURL = fileUrl
                    showExportShareSheet = true
                    statusIsError = false
                    statusMessage = "Выгрузка сформирована (\(fileName))."
                }
            } catch {
                await MainActor.run {
                    isExporting = false
                    statusIsError = true
                    statusMessage = "Ошибка экспорта: \(IntraDomainLogic.localizeNetworkError(error))"
                }
            }
        }
    }

    private func deleteMyData() {
        guard let repository else { return }
        isDeleting = true
        statusMessage = nil
        statusIsError = false
        Task {
            do {
                let auth = try await repository.ensurePortalSessionToken()
                let res = try await repository.portalClient.deletePrivacyData(
                    baseUrl: auth.baseUrl,
                    token: auth.token,
                    scrubProfile: false
                )
                await MainActor.run {
                    isDeleting = false
                    statusIsError = false
                    statusMessage = "Удалено записей: гео=\(res.geoDeleted), логи=\(res.logsDeleted), заявки=\(res.ticketsDeleted)."
                }
            } catch {
                await MainActor.run {
                    isDeleting = false
                    statusIsError = true
                    statusMessage = "Ошибка удаления: \(IntraDomainLogic.localizeNetworkError(error))"
                }
            }
        }
    }
}
