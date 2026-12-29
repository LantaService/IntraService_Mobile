import SwiftUI
import UIKit
import WebKit

private enum IosManagerTab: Int, CaseIterable, Identifiable {
    case engineers = 0
    case map = 1
    case stats = 2
    case routes = 3

    var id: Int { rawValue }

    var title: String {
        switch self {
        case .engineers: return "Инженеры"
        case .map: return "Карта"
        case .stats: return "Статистика"
        case .routes: return "Маршруты"
        }
    }

    var icon: HyperionIconKind {
        switch self {
        case .engineers: return .users
        case .map: return .map
        case .stats: return .chart
        case .routes: return .history
        }
    }
}

private enum IosLiveChip: String, CaseIterable {
    case all = "Все"
    case online = "Онлайн"
    case overdue = "Просрочка"
    case offline = "Офлайн"
}

private enum IosTeamScope: String, CaseIterable {
    case mine = "Мои"
    case hidden = "Скрытые"
    case all = "Все"
}

struct ManagerPortalView: View {
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService
    @ObservedObject private var themeManager = IntraThemeManager.shared
    @Environment(\.scenePhase) private var scenePhase

    @State private var selectedTab: IosManagerTab = .engineers
    @State private var mapStyle: String = "yandex"
    @State private var fitMapTrigger: Int = 0

    @State private var engineers: [ManagerLiveEngineer] = []
    @State private var teamPrefs: ManagerTeamPrefs = ManagerTeamPrefs(filterConfigured: false, selectedLogins: [])
    @State private var canSyncDirectory: Bool = false
    @State private var teamScope: IosTeamScope? = nil
    @State private var isSelectMode: Bool = false
    @State private var draftSelectedLogins: Set<String> = []
    @State private var isSavingPrefs: Bool = false
    @State private var isSyncingDir: Bool = false
    @State private var isLiveLoading: Bool = false
    @State private var errorMessage: String?
    @State private var liveSearch: String = ""
    @State private var liveChip: IosLiveChip = .all
    @State private var showLiveStatusFilters: Bool = false
    @State private var selectedEngineerForSheet: ManagerLiveEngineer?
    @State private var mapSelectedEngineerLogin: String?
    @State private var lastUpdatedText: String = ""

    // Period Statistics tab state
    @State private var statsPreset: ManagerStatsPreset = .today
    @State private var statsSingleDay: Date = Date()
    @State private var statsUseSingleDay: Bool = false
    @State private var statsCustomFrom: Date = Calendar.current.date(byAdding: .day, value: -6, to: Date()) ?? Date()
    @State private var statsCustomTo: Date = Date()
    @State private var showStatsFilters: Bool = true
    @State private var statsResponse: ManagerStatsResponse?
    @State private var isStatsLoading: Bool = false
    @State private var statsFallbackNotice: String?
    @State private var drilldownEngineer: ManagerStatsEngineer?
    @State private var drilldownTickets: [ManagerStatsTicket] = []
    @State private var isDrilldownLoading: Bool = false

    // Routes (GPS History) tab state
    @State private var geoPoints: [ManagerGeoPoint] = []
    @State private var geoFilterLogin: String = ""
    @State private var geoFilterDate: String = ""
    @State private var geoSearchQuery: String = ""
    @State private var geoSearchTask: Task<Void, Never>? = nil
    @State private var geoPlayIndex: Int = 0
    @State private var isGeoFiltersExpanded: Bool = false
    @State private var isGeoMapExpanded: Bool = false
    @State private var isGeoLoading: Bool = false

    // Admin Logs Sheet state
    @State private var showAdminLogsSheet: Bool = false
    @State private var adminLogs: [AdminDiagnosticLog] = []
    @State private var logFilterLogin: String = ""
    @State private var logFilterLevel: String = ""
    @State private var logFilterDate: String = ""
    @State private var logFilterSearch: String = ""
    @State private var isLogsLoading: Bool = false
    @State private var expandedLogId: Int64?
    @State private var csvShareURL: URL?
    @State private var showCsvShareSheet: Bool = false

    @State private var showLogoutConfirm: Bool = false
    @State private var showPrivacySheet: Bool = false
    @State private var switchErrorText: String?

    private var session: UserSession? { repository.currentSession }
    private var isAdmin: Bool { session?.isAdminRole == true }
    private var portalBaseUrl: String {
        let fromSession = session?.portalBaseUrl ?? ""
        return fromSession.isEmpty ? repository.getPortalBaseUrl() : fromSession
    }
    private var portalToken: String { session?.portalToken ?? "" }

    private var activeScope: IosTeamScope {
        if let sc = teamScope { return sc }
        return teamPrefs.filterConfigured ? .mine : .all
    }

    private var myEngineersCount: Int {
        engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }.count
    }

    private var hiddenEngineersCount: Int {
        max(0, engineers.count - myEngineersCount)
    }

    private var mapBaseEngineers: [ManagerLiveEngineer] {
        if activeScope == .all {
            return engineers
        }
        return engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
    }

    private var filteredEngineers: [ManagerLiveEngineer] {
        let q = liveSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let base: [ManagerLiveEngineer]
        if isSelectMode || activeScope == .all {
            base = engineers
        } else if activeScope == .mine {
            base = engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
        } else {
            base = engineers.filter { !teamPrefs.selectedLogins.contains($0.login.lowercased()) }
        }
        let ignoreStatus = isSelectMode || activeScope == .hidden
        return base.filter { e in
            let chipOk: Bool
            if ignoreStatus {
                chipOk = true
            } else {
                switch liveChip {
                case .all: chipOk = true
                case .online: chipOk = e.online
                case .overdue: chipOk = e.overdueCount > 0
                case .offline: chipOk = !e.online
                }
            }
            if !chipOk { return false }
            if q.isEmpty { return true }
            var hay = "\(e.fio) \(e.login) \(e.department) \(e.position) \(e.lastAddress)".lowercased()
            for t in e.tickets {
                hay += " #\(t.id) \(t.name.lowercased())"
            }
            return hay.contains(q)
        }
    }

    private var mapEngineers: [ManagerLiveEngineer] {
        let q = liveSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        var res = mapBaseEngineers.filter { e in
            let chipOk: Bool
            switch liveChip {
            case .all: chipOk = true
            case .online: chipOk = e.online
            case .overdue: chipOk = e.overdueCount > 0
            case .offline: chipOk = !e.online
            }
            if !chipOk { return false }
            if q.isEmpty { return true }
            return "\(e.fio) \(e.login) \(e.department) \(e.lastAddress)".lowercased().contains(q)
        }
        if let sel = mapSelectedEngineerLogin, !res.contains(where: { $0.login == sel }),
           let found = engineers.first(where: { $0.login == sel }) {
            res.append(found)
        }
        return res
    }

    var body: some View {
        VStack(spacing: 0) {
            headerBar

            if let err = errorMessage ?? switchErrorText {
                HStack {
                    Text(err)
                        .font(.caption.weight(.medium))
                        .foregroundColor(IntraColors.errorRed)
                    Spacer()
                    Button("Повторить") {
                        switchErrorText = nil
                        Task { await refreshActiveTab() }
                    }
                    .font(.caption.bold())
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(IntraColors.errorTint)
            }

            Group {
                switch selectedTab {
                case .engineers:
                    engineersTabBody
                case .map:
                    mapTabBody
                case .stats:
                    statsTabBody
                case .routes:
                    routesTabBody
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            bottomTabBar
        }
        .background(IntraColors.backgroundIce.ignoresSafeArea())
        .task {
            await loadLive(silent: false)
        }
        .task(id: "\(scenePhase == .active)|\(selectedTab == .engineers || selectedTab == .map)") {
            guard scenePhase == .active, (selectedTab == .engineers || selectedTab == .map) else { return }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard !Task.isCancelled, scenePhase == .active, (selectedTab == .engineers || selectedTab == .map) else { break }
                await loadLive(silent: true)
            }
        }
        .onChange(of: selectedTab) { _ in
            Task { await refreshActiveTab() }
        }
        .alert("Выйти из аккаунта?", isPresented: $showLogoutConfirm) {
            Button("Выйти", role: .destructive) { repository.logoutImmediate() }
            Button("Отмена", role: .cancel) {}
        }
        .sheet(isPresented: $showPrivacySheet) {
            PrivacyAndAboutSheet(repository: repository)
        }
        .sheet(item: $selectedEngineerForSheet) { eng in
            engineerLiveDetailSheet(eng)
        }
        .sheet(item: $drilldownEngineer) { eng in
            statsEngineerDrilldownSheet(eng)
        }
        .sheet(isPresented: $showAdminLogsSheet) {
            adminLogsModalSheet
        }
        .sheet(isPresented: $showCsvShareSheet) {
            if let url = csvShareURL {
                ManagerActivityShareSheet(fileURL: url) {
                    csvShareURL = nil
                }
            }
        }
    }

    // MARK: - Compact 2-Row Manager Header

    private var headerBar: some View {
        let roleLabel = isAdmin ? "Администратор" : "Менеджер"
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(session?.displayName ?? session?.login ?? "")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 6) {
                        Text(roleLabel)
                            .font(.caption.weight(.semibold))
                            .foregroundColor(.white.opacity(0.95))
                        if !lastUpdatedText.isEmpty {
                            Text("Обновлено \(lastUpdatedText)")
                                .font(.caption2)
                                .foregroundColor(.white.opacity(0.84))
                                .lineLimit(1)
                        }
                    }
                }
            }

            HStack(spacing: 6) {
                if repository.currentSession?.isManagerRole == true {
                    Button {
                        Task { await handleSwitchToEngineer() }
                    } label: {
                        HStack(spacing: 4) {
                            HyperionIcon(icon: .roleSwitch, size: 14, onHeader: true)
                            Text("Инженер")
                                .font(.caption2.weight(.bold))
                                .lineLimit(1)
                                .fixedSize(horizontal: true, vertical: false)
                        }
                        .foregroundColor(.white)
                        .padding(.horizontal, 9)
                        .frame(height: 32)
                        .background(Color.white.opacity(0.20))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(Color.white.opacity(0.34), lineWidth: 1)
                        )
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Переключиться в режим инженера")
                }

                if isAdmin {
                    Button {
                        showAdminLogsSheet = true
                        Task { await loadAdminLogs() }
                    } label: {
                        HStack(spacing: 4) {
                            HyperionIcon(icon: .logs, size: 14, onHeader: true)
                            Text("Журнал")
                                .font(.caption2.weight(.bold))
                                .lineLimit(1)
                                .fixedSize(horizontal: true, vertical: false)
                        }
                        .foregroundColor(.white)
                        .padding(.horizontal, 9)
                        .frame(height: 32)
                        .background(Color.white.opacity(0.20))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(Color.white.opacity(0.34), lineWidth: 1)
                        )
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Открыть журнал диагностики администратора")
                }

                Spacer(minLength: 4)

                headerIconButton(icon: .settings, label: "Настройки, тема, сервер и политика 152-ФЗ") {
                    showPrivacySheet = true
                }
                headerIconButton(icon: .refresh, label: "Обновить данные") {
                    Task { await refreshActiveTab() }
                }
                headerIconButton(icon: .logout, label: "Выйти из аккаунта") {
                    showLogoutConfirm = true
                }
            }

            if let update = repository.availableUpdate, update.hasUpdate {
                AppUpdateNoticeBanner(update: update) {
                    showPrivacySheet = true
                }
                .background(IntraColors.surfaceWhite)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(IntraColors.headerGradient.ignoresSafeArea(edges: .top))
    }

    private func headerIconButton(icon: HyperionIconKind, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HyperionIcon(icon: icon, size: 16, onHeader: true)
                .frame(width: 34, height: 32)
                .background(Color.white.opacity(0.18))
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(Color.white.opacity(0.32), lineWidth: 1)
                )
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    // MARK: - Fixed 4-Tab Non-Scrolling Bottom Bar (<= 50pt)

    private var bottomTabBar: some View {
        HStack(spacing: 4) {
            ForEach(IosManagerTab.allCases) { tab in
                navTabButton(tab: tab)
            }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 3)
        .frame(height: 50)
        .background(IntraColors.surfaceWhite)
        .overlay(Divider(), alignment: .top)
    }

    private func navTabButton(tab: IosManagerTab) -> some View {
        let active = selectedTab == tab
        return Button {
            selectedTab = tab
        } label: {
            VStack(spacing: 2) {
                HyperionIcon(icon: tab.icon, size: 18)
                Text(tab.title)
                    .font(.system(size: 10.5, weight: active ? .bold : .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                    .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(active ? IntraColors.activeSelectionFill : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .stroke(active ? IntraColors.brandPrimary : Color.clear, lineWidth: active ? 1.5 : 0)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tab.title)
    }

    // MARK: - Tab 1: Engineers (>65% scrollable list)

    private var engineersTabBody: some View {
        let list = filteredEngineers
        let statusBase = mapBaseEngineers

        return VStack(spacing: 0) {
            VStack(spacing: 6) {
                HStack(spacing: 6) {
                    HStack(spacing: 6) {
                        Image(systemName: "magnifyingglass")
                            .font(.footnote)
                            .foregroundColor(IntraColors.textTertiary)
                        TextField("ФИО, логин, сервисный центр, адрес...", text: $liveSearch)
                            .textInputAutocapitalization(.never)
                            .font(.footnote)
                        if !liveSearch.isEmpty {
                            Button { liveSearch = "" } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .font(.footnote)
                                    .foregroundColor(IntraColors.textTertiary)
                                    .frame(width: 30, height: 30)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Очистить поиск")
                        }
                    }
                    .padding(.leading, 9)
                    .padding(.trailing, liveSearch.isEmpty ? 9 : 4)
                    .frame(height: 38)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))

                    Button {
                        withAnimation(.easeInOut(duration: 0.16)) {
                            showLiveStatusFilters.toggle()
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "line.3.horizontal.decrease.circle")
                                .font(.caption.bold())
                            Text(liveChip == .all ? "Статус" : liveChip.rawValue)
                                .font(.caption2.bold())
                                .lineLimit(1)
                        }
                        .foregroundColor((showLiveStatusFilters || liveChip != .all) ? IntraColors.textPrimary : IntraColors.textSecondary)
                        .padding(.horizontal, 9)
                        .frame(height: 38)
                        .background((showLiveStatusFilters || liveChip != .all) ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke((showLiveStatusFilters || liveChip != .all) ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: (showLiveStatusFilters || liveChip != .all) ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }

                if showLiveStatusFilters {
                    let chipCols = [
                        GridItem(.flexible(), spacing: 5),
                        GridItem(.flexible(), spacing: 5),
                        GridItem(.flexible(), spacing: 5),
                        GridItem(.flexible(), spacing: 5)
                    ]
                    LazyVGrid(columns: chipCols, spacing: 5) {
                        ForEach(IosLiveChip.allCases, id: \.self) { chip in
                            let cnt: Int = {
                                switch chip {
                                case .all: return statusBase.count
                                case .online: return statusBase.filter(\.online).count
                                case .overdue: return statusBase.filter { $0.overdueCount > 0 }.count
                                case .offline: return statusBase.filter { !$0.online }.count
                                }
                            }()
                            chipGridButton("\(chip.rawValue) (\(cnt))", active: liveChip == chip) {
                                liveChip = chip
                            }
                        }
                    }
                }

                HStack(spacing: 6) {
                    if !isSelectMode {
                        teamFilterToolbar
                    } else {
                        Text("Выбрано своих: \(draftSelectedLogins.count)")
                            .font(.caption.bold())
                            .foregroundColor(IntraColors.textPrimary)
                        Spacer()
                    }

                    Button {
                        if !isSelectMode {
                            draftSelectedLogins = teamPrefs.selectedLogins
                            isSelectMode = true
                        } else {
                            isSelectMode = false
                        }
                    } label: {
                        Text(isSelectMode ? "Отмена" : "Свои")
                            .font(.caption2.bold())
                            .lineLimit(1)
                            .padding(.horizontal, 10)
                            .frame(height: 32)
                            .background(isSelectMode ? IntraColors.activeSelectionFill : IntraColors.skyTint)
                            .foregroundColor(IntraColors.textPrimary)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 6, style: .continuous)
                                    .stroke(isSelectMode ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: isSelectMode ? 1.5 : 1)
                            )
                    }
                    .buttonStyle(.plain)

                    if canSyncDirectory && !isSelectMode {
                        Button {
                            Task { await syncDirectoryNow() }
                        } label: {
                            HyperionIcon(icon: .refresh, size: 15)
                                .frame(width: 32, height: 32)
                                .background(IntraColors.surfaceMuted)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                        }
                        .buttonStyle(.plain)
                        .disabled(isSyncingDir)
                        .accessibilityLabel("Синхронизировать справочник инженеров")
                    }
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .background(IntraColors.surfaceWhite)
            .overlay(Divider(), alignment: .bottom)

            if isLiveLoading && engineers.isEmpty {
                ProgressView("Загрузка списка инженеров...")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if list.isEmpty {
                Text(activeScope == .mine && !engineers.isEmpty
                     ? "Нажмите «Свои» или перейдите во вкладку «Скрытые», чтобы добавить инженеров."
                     : "Инженеры по выбранному фильтру не найдены.")
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(16)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(list) { eng in
                            if isSelectMode {
                                engineerSelectRow(eng)
                            } else {
                                engineerCard(eng)
                            }
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                }
                .refreshable {
                    await loadLive(silent: false)
                }
                if isSelectMode {
                    teamSelectFooter
                }
            }
        }
    }

    private var teamFilterToolbar: some View {
        HStack(spacing: 4) {
            scopeTabButton(.mine, title: "Мои (\(myEngineersCount))")
            scopeTabButton(.hidden, title: "Скрытые (\(hiddenEngineersCount))")
            scopeTabButton(.all, title: "Все (\(engineers.count))")
        }
        .padding(3)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .frame(maxWidth: .infinity)
    }

    private func scopeTabButton(_ scope: IosTeamScope, title: String) -> some View {
        let active = !isSelectMode && activeScope == scope
        return Button {
            isSelectMode = false
            teamScope = scope
        } label: {
            Text(title)
                .font(.caption2.bold())
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity, minHeight: 28)
                .background(active ? IntraColors.activeSelectionFill : Color.clear)
                .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .stroke(active ? IntraColors.brandPrimary : Color.clear, lineWidth: active ? 1.5 : 0)
                )
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func engineerSelectRow(_ eng: ManagerLiveEngineer) -> some View {
        let canon = eng.login.lowercased()
        let checked = draftSelectedLogins.contains(canon)
        return Button {
            if checked { draftSelectedLogins.remove(canon) } else { draftSelectedLogins.insert(canon) }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: checked ? "checkmark.square.fill" : "square")
                    .foregroundColor(checked ? IntraColors.brandText : IntraColors.textTertiary)
                    .font(.body)
                VStack(alignment: .leading, spacing: 2) {
                    Text(eng.fio.isEmpty ? eng.login : eng.fio)
                        .font(.footnote.bold())
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                    Text("\(eng.login)\(eng.department.isEmpty ? "" : " - \(eng.department)")")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                        .lineLimit(1)
                }
                Spacer()
            }
            .padding(9)
            .background(checked ? IntraColors.activeSelectionFill : IntraColors.surfaceWhite)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(checked ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: checked ? 1.5 : 1))
        }
        .buttonStyle(.plain)
    }

    private var teamSelectFooter: some View {
        HStack(spacing: 8) {
            Button {
                let chosen = Array(draftSelectedLogins)
                isSelectMode = false
                teamScope = .mine
                Task { await saveTeamPrefs(filterConfigured: true, selectedLogins: chosen) }
            } label: {
                Text("Сохранить (\(draftSelectedLogins.count)) и скрыть остальных")
                    .font(.caption.bold())
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                    .frame(maxWidth: .infinity, minHeight: 40)
                    .background(draftSelectedLogins.isEmpty ? Color.gray.opacity(0.4) : IntraColors.brandPrimary)
                    .foregroundColor(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(isSavingPrefs || draftSelectedLogins.isEmpty)

            if teamPrefs.filterConfigured {
                Button("Всех") {
                    let chosen = Array(draftSelectedLogins)
                    isSelectMode = false
                    teamScope = .all
                    Task { await saveTeamPrefs(filterConfigured: false, selectedLogins: chosen) }
                }
                .font(.caption.bold())
                .lineLimit(1)
                .padding(.horizontal, 12)
                .frame(minHeight: 40)
                .background(IntraColors.surfaceMuted)
                .foregroundColor(IntraColors.textPrimary)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .disabled(isSavingPrefs)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(IntraColors.surfaceWhite)
        .overlay(Divider(), alignment: .top)
    }

    private func engineerCard(_ eng: ManagerLiveEngineer) -> some View {
        let canon = eng.login.lowercased()
        let isMine = teamPrefs.selectedLogins.contains(canon)
        let displayName = eng.fio.isEmpty ? eng.login : eng.fio
        return HStack(alignment: .top, spacing: 8) {
            Button {
                selectedEngineerForSheet = eng
            } label: {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .top, spacing: 8) {
                        ZStack(alignment: .bottomTrailing) {
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .fill(IntraColors.skyTint)
                                .frame(width: 30, height: 30)
                                .overlay(
                                    Text(engineerInitials(displayName))
                                        .font(.caption2.bold())
                                        .foregroundColor(IntraColors.textPrimary)
                                )
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                                        .stroke(IntraColors.subtleBorder, lineWidth: 1)
                                )
                            Circle()
                                .fill(eng.online ? Color(hex: 0x10B981) : Color.gray.opacity(0.65))
                                .frame(width: 7, height: 7)
                                .overlay(Circle().stroke(IntraColors.surfaceWhite, lineWidth: 1))
                                .offset(x: 2, y: 2)
                        }

                        VStack(alignment: .leading, spacing: 1) {
                            Text(displayName)
                                .font(.footnote.weight(.bold))
                                .foregroundColor(IntraColors.textPrimary)
                                .lineLimit(2)
                                .fixedSize(horizontal: false, vertical: true)
                            Text("\(eng.login)\(!eng.department.isEmpty ? " - \(eng.department)" : (eng.platform.isEmpty ? "" : " - \(Self.localizedPlatform(eng.platform))"))")
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 4)
                    }

                    Text(eng.lastAddress.isEmpty ? "Геолокация ещё не передавалась" : eng.lastAddress)
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                        .lineLimit(2)

                    IntraFlowLayout(spacing: 5, lineSpacing: 5) {
                        IntraPill(text: "В работе: \(eng.inWorkCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                        IntraPill(text: "Выполнено: \(eng.completedCount)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                        if eng.overdueCount > 0 {
                            IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Инженер \(displayName), \(eng.online ? "онлайн" : "офлайн"), в работе \(eng.inWorkCount)")

            VStack(alignment: .trailing, spacing: 4) {
                if !isMine {
                    Button {
                        Task { await saveTeamPrefs(filterConfigured: true, addLogins: [canon]) }
                    } label: {
                        Text("+ Добавить")
                            .font(.caption2.bold())
                            .lineLimit(1)
                            .fixedSize(horizontal: true, vertical: false)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(IntraColors.emeraldTint)
                            .foregroundColor(IntraColors.emeraldDeep)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .frame(minHeight: 36)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Добавить \(displayName) в Мои")
                } else if teamPrefs.filterConfigured {
                    Button {
                        Task { await saveTeamPrefs(filterConfigured: true, removeLogins: [canon]) }
                    } label: {
                        Text("Скрыть")
                            .font(.caption2.bold())
                            .lineLimit(1)
                            .fixedSize(horizontal: true, vertical: false)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(IntraColors.surfaceMuted)
                            .foregroundColor(IntraColors.textSecondary)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .frame(minHeight: 36)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Скрыть \(displayName)")
                }
                Text(eng.lastGeoText.isEmpty ? "Нет данных" : eng.lastGeoText)
                    .font(.caption2.weight(.semibold))
                    .lineLimit(1)
                    .fixedSize(horizontal: true, vertical: false)
                    .foregroundColor(IntraColors.textSecondary)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IntraColors.surfaceWhite)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    // MARK: - Tab 2: Map (Full Spacious Map + Single Provider Toggle + Floating Summary)

    private var mapTabBody: some View {
        let selectedEng = mapSelectedEngineerLogin.flatMap { sel in engineers.first(where: { $0.login == sel }) }

        return VStack(spacing: 0) {
            HStack(spacing: 8) {
                mapStyleToggle
                Spacer()
                Button {
                    fitMapTrigger += 1
                } label: {
                    HStack(spacing: 4) {
                        HyperionIcon(icon: .map, size: 14)
                        Text("Показать всех (\(mapEngineers.count))")
                            .font(.caption2.bold())
                            .foregroundColor(IntraColors.textPrimary)
                    }
                    .padding(.horizontal, 9)
                    .frame(height: 32)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(IntraColors.surfaceWhite)
            .overlay(Divider(), alignment: .bottom)

            ZStack(alignment: .bottom) {
                IosLeafletLiveMapView(
                    engineers: mapEngineers,
                    selectedLogin: mapSelectedEngineerLogin ?? "",
                    mapStyle: mapStyle,
                    fitTrigger: fitMapTrigger,
                    layoutKey: "map_full_\(mapStyle)",
                    onSelectEngineer: { login in
                        mapSelectedEngineerLogin = login
                    }
                )
                .frame(maxWidth: .infinity, maxHeight: .infinity)

                if let eng = selectedEng {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 8) {
                            Circle()
                                .fill(eng.online ? Color(hex: 0x10B981) : Color.gray)
                                .frame(width: 8, height: 8)
                            Text(eng.fio.isEmpty ? eng.login : eng.fio)
                                .font(.footnote.bold())
                                .foregroundColor(IntraColors.textPrimary)
                                .lineLimit(1)
                            Spacer()
                            Button {
                                mapSelectedEngineerLogin = nil
                            } label: {
                                Image(systemName: "xmark")
                                    .font(.caption.bold())
                                    .foregroundColor(IntraColors.textSecondary)
                                    .frame(width: 28, height: 28)
                                    .background(IntraColors.surfaceMuted)
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            }
                            .buttonStyle(.plain)
                        }

                        Text(eng.lastAddress.isEmpty ? "Адрес не определён" : eng.lastAddress)
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                            .lineLimit(2)

                        HStack(spacing: 6) {
                            IntraPill(text: "В работе: \(eng.inWorkCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                            if eng.overdueCount > 0 {
                                IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                            }
                            Spacer()
                            Button {
                                selectedEngineerForSheet = eng
                            } label: {
                                Text("Подробнее")
                                    .font(.caption2.bold())
                                    .foregroundColor(IntraColors.textPrimary)
                                    .padding(.horizontal, 9)
                                    .frame(height: 30)
                                    .background(IntraColors.surfaceMuted)
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                            }
                            .buttonStyle(.plain)

                            Button {
                                geoFilterLogin = eng.login
                                selectedTab = .routes
                            } label: {
                                Text("Маршрут")
                                    .font(.caption2.bold())
                                    .foregroundColor(.white)
                                    .padding(.horizontal, 9)
                                    .frame(height: 30)
                                    .background(IntraColors.buttonGradient)
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(10)
                    .background(IntraColors.surfaceWhite.opacity(0.97))
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
                    .shadow(color: Color.black.opacity(0.16), radius: 8, y: 3)
                    .padding(10)
                }
            }
        }
    }

    // MARK: - Tab 3: Period Statistics (>55% scrollable list)

    private var statsTabBody: some View {
        let summary = statsResponse?.summary ?? ManagerStatsSummary(
            engineerCount: mapBaseEngineers.count,
            totalCount: mapBaseEngineers.reduce(0) { $0 + $1.inWorkCount + $1.completedCount },
            inProgressCount: mapBaseEngineers.reduce(0) { $0 + $1.inWorkCount },
            completedCount: mapBaseEngineers.reduce(0) { $0 + $1.completedCount },
            overdueCount: mapBaseEngineers.reduce(0) { $0 + $1.overdueCount }
        )
        let statEngineers = statsResponse?.engineers ?? buildFallbackStatsEngineers()
        let kpiCols = [GridItem(.flexible(), spacing: 7), GridItem(.flexible(), spacing: 7)]

        return VStack(spacing: 0) {
            VStack(spacing: 6) {
                HStack(spacing: 8) {
                    HStack(spacing: 4) {
                        HyperionIcon(icon: .calendar, size: 15)
                        Text(statsResponse?.period.label.isEmpty == false ? (statsResponse?.period.label ?? "") : (statsUseSingleDay ? ManagerPeriodFilterBar.formatRuDay(statsSingleDay) : statsPreset.label))
                            .font(.caption.bold())
                            .foregroundColor(IntraColors.textPrimary)
                            .lineLimit(1)
                    }
                    Spacer()
                    Button {
                        withAnimation(.easeInOut(duration: 0.16)) {
                            showStatsFilters.toggle()
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(showStatsFilters ? "Скрыть период" : "Выбрать период")
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                            Image(systemName: showStatsFilters ? "chevron.up" : "chevron.down")
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        .padding(.horizontal, 9)
                        .frame(height: 30)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                    }
                    .buttonStyle(.plain)
                }

                if showStatsFilters {
                    ManagerPeriodFilterBar(
                        preset: $statsPreset,
                        singleDay: $statsSingleDay,
                        useSingleDayStepper: $statsUseSingleDay,
                        customFrom: $statsCustomFrom,
                        customTo: $statsCustomTo,
                        onApply: { Task { await loadStats() } }
                    )
                }

                LazyVGrid(columns: kpiCols, spacing: 6) {
                    statsKpiCard(title: "Всего заявок", value: summary.totalCount, icon: .work, tint: IntraColors.brandPrimary)
                    statsKpiCard(title: "В работе", value: summary.inProgressCount, icon: .pending, tint: IntraColors.warningAmber)
                    statsKpiCard(title: "Выполнено", value: summary.completedCount, icon: .completed, tint: IntraColors.emeraldSuccess)
                    statsKpiCard(title: "Просрочено", value: summary.overdueCount, icon: .overdue, tint: IntraColors.errorRed)
                }

                if let statsFallbackNotice {
                    Text(statsFallbackNotice)
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(IntraColors.surfaceWhite)
            .overlay(Divider(), alignment: .bottom)

            if isStatsLoading && statsResponse == nil {
                ProgressView("Загрузка статистики за период...")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if statEngineers.isEmpty {
                Text("Нет данных по инженерам за выбранный период.")
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
                    .padding(16)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(statEngineers) { eng in
                            Button {
                                drilldownEngineer = eng
                                Task { await loadDrilldownTickets(for: eng) }
                            } label: {
                                statsEngineerRow(eng)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                }
                .refreshable {
                    await loadStats()
                }
            }
        }
    }

    private func statsKpiCard(title: String, value: Int, icon: HyperionIconKind, tint: Color) -> some View {
        HStack(spacing: 8) {
            HyperionIconWell(icon: icon, size: 28, glyphSize: 16, accentColor: tint)
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(.caption2.weight(.semibold))
                    .foregroundColor(IntraColors.textSecondary)
                    .lineLimit(1)
                Text("\(value)")
                    .font(.subheadline.bold().monospacedDigit())
                    .foregroundColor(IntraColors.textPrimary)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 6)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    private func statsEngineerRow(_ eng: ManagerStatsEngineer) -> some View {
        let name = eng.fio.isEmpty ? eng.login : eng.fio
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                ZStack(alignment: .bottomTrailing) {
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(IntraColors.skyTint)
                        .frame(width: 28, height: 28)
                        .overlay(
                            Text(engineerInitials(name))
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                        )
                    Circle()
                        .fill(eng.online ? Color(hex: 0x10B981) : Color.gray.opacity(0.6))
                        .frame(width: 7, height: 7)
                        .overlay(Circle().stroke(IntraColors.surfaceWhite, lineWidth: 1))
                        .offset(x: 2, y: 2)
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(name)
                        .font(.footnote.bold())
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(eng.department.isEmpty ? eng.login : "\(eng.login) - \(eng.department)")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                        .lineLimit(1)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption2.bold())
                    .foregroundColor(IntraColors.textTertiary)
            }

            IntraFlowLayout(spacing: 5, lineSpacing: 5) {
                IntraPill(text: "Всего: \(eng.totalCount)", fg: IntraColors.textPrimary, bg: IntraColors.surfaceMuted)
                IntraPill(text: "В работе: \(eng.inProgressCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                IntraPill(text: "Выполнено: \(eng.completedCount)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                if eng.overdueCount > 0 {
                    IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                }
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IntraColors.surfaceWhite)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    // MARK: - Tab 4: Routes (GPS History with Collapsible Map Outside ScrollView, >55% List Height)

    private var routesTabBody: some View {
        let isMineScope = activeScope != .all
        let scopedGeoEngineers: [ManagerLiveEngineer] = isMineScope
            ? engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
            : engineers
        let geoQuery = geoSearchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let visibleGeoPoints: [ManagerGeoPoint] = {
            let scoped: [ManagerGeoPoint]
            if !isMineScope {
                scoped = geoPoints
            } else if teamPrefs.selectedLogins.isEmpty {
                scoped = []
            } else {
                scoped = geoPoints.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
            }
            guard !geoQuery.isEmpty else { return scoped }
            return scoped.filter { pt in
                pt.address.lowercased().contains(geoQuery) ||
                    pt.fio.lowercased().contains(geoQuery) ||
                    pt.login.lowercased().contains(geoQuery) ||
                    pt.eventType.lowercased().contains(geoQuery) ||
                    (pt.ticketId.map(String.init) ?? "").contains(geoQuery)
            }
        }()
        let chronological = Array(visibleGeoPoints.reversed())
        let safeIdx = chronological.isEmpty ? 0 : min(max(0, geoPlayIndex), chronological.count - 1)
        let activePt = chronological.isEmpty ? nil : chronological[safeIdx]

        let defaultEngLabel = isMineScope ? "Мои инженеры (\(myEngineersCount))" : "Все инженеры"
        let selLabel: String = {
            if let e = scopedGeoEngineers.first(where: { $0.login == geoFilterLogin }) {
                return e.fio.isEmpty ? e.login : e.fio
            }
            return defaultEngLabel
        }()
        let hasActiveFilter = !geoFilterLogin.isEmpty || !geoFilterDate.isEmpty || !geoSearchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty

        return VStack(spacing: 0) {
            VStack(spacing: 6) {
                HStack(spacing: 6) {
                    HStack(spacing: 2) {
                        Button {
                            teamScope = .mine
                            if !geoFilterLogin.isEmpty && !teamPrefs.selectedLogins.contains(geoFilterLogin.lowercased()) {
                                geoFilterLogin = ""
                            }
                            Task { await loadGeoHistory(scopeOverride: .mine) }
                        } label: {
                            Text("Мои (\(myEngineersCount))")
                                .font(.caption2.bold())
                                .foregroundColor(isMineScope ? IntraColors.textPrimary : IntraColors.textSecondary)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 5)
                                .background(isMineScope ? IntraColors.activeSelectionFill : Color.clear)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                                        .stroke(isMineScope ? IntraColors.brandPrimary : Color.clear, lineWidth: isMineScope ? 1.5 : 0)
                                )
                        }
                        .buttonStyle(.plain)

                        Button {
                            teamScope = .all
                            Task { await loadGeoHistory(scopeOverride: .all) }
                        } label: {
                            Text("Все (\(engineers.count))")
                                .font(.caption2.bold())
                                .foregroundColor(!isMineScope ? IntraColors.textPrimary : IntraColors.textSecondary)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 5)
                                .background(!isMineScope ? IntraColors.activeSelectionFill : Color.clear)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                                        .stroke(!isMineScope ? IntraColors.brandPrimary : Color.clear, lineWidth: !isMineScope ? 1.5 : 0)
                                )
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(2)
                    .background(IntraColors.backgroundIce)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))

                    Spacer()

                    Button {
                        withAnimation(.easeInOut(duration: 0.16)) {
                            isGeoMapExpanded.toggle()
                        }
                    } label: {
                        HStack(spacing: 4) {
                            HyperionIcon(icon: .map, size: 13)
                            Text(isGeoMapExpanded ? "Скрыть карту" : "Карта")
                                .font(.caption2.bold())
                                .lineLimit(1)
                        }
                        .foregroundColor(IntraColors.textPrimary)
                        .padding(.horizontal, 8)
                        .frame(height: 30)
                        .background(isGeoMapExpanded ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke(isGeoMapExpanded ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: isGeoMapExpanded ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)

                    Button {
                        withAnimation(.easeInOut(duration: 0.16)) {
                            isGeoFiltersExpanded.toggle()
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "slider.horizontal.3").font(.caption2.weight(.bold))
                            Text(isGeoFiltersExpanded ? "Скрыть" : (geoFilterDate.isEmpty ? "Фильтр" : geoFilterDate))
                                .font(.caption2.weight(.bold))
                                .lineLimit(1)
                        }
                        .foregroundColor(IntraColors.textPrimary)
                        .padding(.horizontal, 8)
                        .frame(height: 30)
                        .background((isGeoFiltersExpanded || hasActiveFilter) ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6, style: .continuous)
                                .stroke((isGeoFiltersExpanded || hasActiveFilter) ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: (isGeoFiltersExpanded || hasActiveFilter) ? 1.5 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                }

                HStack(spacing: 6) {
                    Image(systemName: "magnifyingglass")
                        .font(.caption)
                        .foregroundColor(IntraColors.textTertiary)
                    TextField("Поиск по адресу, ФИО, логину, #заявки...", text: $geoSearchQuery)
                        .font(.caption)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                        .onSubmit {
                            geoSearchTask?.cancel()
                            Task { await loadGeoHistory() }
                        }
                        .onChange(of: geoSearchQuery) { newVal in
                            geoSearchTask?.cancel()
                            geoSearchTask = Task {
                                try? await Task.sleep(nanoseconds: 350_000_000)
                                guard !Task.isCancelled else { return }
                                _ = newVal
                                await loadGeoHistory()
                            }
                        }
                    if !geoSearchQuery.isEmpty {
                        Button {
                            geoSearchQuery = ""
                            geoSearchTask?.cancel()
                            Task { await loadGeoHistory() }
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.caption)
                                .foregroundColor(IntraColors.textTertiary)
                                .frame(width: 30, height: 30)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Очистить поиск по маршрутам")
                    }
                }
                .padding(.leading, 8)
                .padding(.trailing, geoSearchQuery.isEmpty ? 8 : 4)
                .frame(height: 36)
                .background(IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))

                if isGeoFiltersExpanded {
                    HStack(spacing: 6) {
                        Picker(selLabel, selection: $geoFilterLogin) {
                            Text(defaultEngLabel).tag("")
                            ForEach(scopedGeoEngineers) { e in
                                Text("\(e.fio.isEmpty ? e.login : e.fio) (\(e.login))").tag(e.login)
                            }
                        }
                        .pickerStyle(.menu)
                        .onChange(of: geoFilterLogin) { _ in Task { await loadGeoHistory() } }
                        Spacer()
                    }
                    DateQuickFilterBar(selectedDate: $geoFilterDate) {
                        Task { await loadGeoHistory() }
                    }
                }

                if isGeoMapExpanded {
                    IosLeafletHistoryMapView(
                        points: chronological,
                        activeIndex: safeIdx,
                        mapStyle: mapStyle,
                        onSelectPoint: { idx in geoPlayIndex = idx }
                    )
                    .frame(height: 185)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))

                    if !chronological.isEmpty {
                        routeScrubberCompactCard(chronological: chronological, safeIdx: safeIdx, activePt: activePt)
                    }
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .background(IntraColors.surfaceWhite)
            .overlay(Divider(), alignment: .bottom)

            if isMineScope && teamPrefs.selectedLogins.isEmpty {
                VStack(spacing: 8) {
                    Text("В списке «Мои» пока нет инженеров")
                        .font(.footnote.weight(.bold))
                        .foregroundColor(IntraColors.textPrimary)
                        .multilineTextAlignment(.center)
                    Text("Добавьте инженеров во вкладке «Инженеры» или выберите «Все», чтобы просматривать маршруты.")
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                        .multilineTextAlignment(.center)
                    HStack(spacing: 8) {
                        Button("К инженерам") {
                            selectedTab = .engineers
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(IntraColors.backgroundIce)
                        .foregroundColor(IntraColors.textPrimary)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.brandPrimary))

                        Button("Показать всех (\(engineers.count))") {
                            teamScope = .all
                            Task { await loadGeoHistory(scopeOverride: .all) }
                        }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(IntraColors.buttonGradient)
                        .foregroundColor(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(16)
            } else if isGeoLoading && visibleGeoPoints.isEmpty {
                ProgressView("Загрузка маршрута...")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if visibleGeoPoints.isEmpty {
                Text("Точек геолокации за выбранный период не найдено.")
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .padding(16)
            } else {
                ScrollView {
                    LazyVStack(spacing: 6) {
                        ForEach(Array(visibleGeoPoints.enumerated()), id: \.offset) { idx, pt in
                            let chronoIdx = chronological.count - 1 - idx
                            let isCur = chronoIdx == safeIdx
                            Button {
                                geoPlayIndex = chronoIdx
                                if !isGeoMapExpanded {
                                    isGeoMapExpanded = true
                                }
                            } label: {
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 6) {
                                        Text("\(chronoIdx + 1)")
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(isCur ? .white : IntraColors.textPrimary)
                                            .frame(minWidth: 22, minHeight: 20)
                                            .background(isCur ? IntraColors.brandPrimary : IntraColors.backgroundIce)
                                            .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                                        Text(pt.fio.isEmpty ? pt.login : pt.fio)
                                            .font(.caption.weight(.semibold))
                                            .foregroundColor(IntraColors.textPrimary)
                                            .lineLimit(1)
                                        Spacer()
                                        Text(pt.createdText)
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(IntraColors.brandText)
                                            .lineLimit(1)
                                    }
                                    HStack(spacing: 6) {
                                        Text(pt.address.isEmpty ? String(format: "%.5f, %.5f", pt.lat, pt.lon) : pt.address)
                                            .font(.caption2)
                                            .foregroundColor(IntraColors.textSecondary)
                                            .lineLimit(2)
                                        Spacer()
                                        if let tid = pt.ticketId {
                                            Text("#\(tid)")
                                                .font(.caption2.weight(.bold))
                                                .foregroundColor(IntraColors.brandText)
                                        }
                                        Text(Self.localizedEventType(pt.eventType))
                                            .font(.caption2.weight(.semibold))
                                            .foregroundColor(IntraColors.textSecondary)
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 2)
                                            .background(IntraColors.backgroundIce)
                                            .clipShape(RoundedRectangle(cornerRadius: 4))
                                    }
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(isCur ? IntraColors.activeSelectionFill : IntraColors.surfaceWhite)
                                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(isCur ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: isCur ? 1.5 : 1))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                }
                .refreshable {
                    await loadGeoHistory()
                }
            }
        }
    }

    private func routeScrubberCompactCard(chronological: [ManagerGeoPoint], safeIdx: Int, activePt: ManagerGeoPoint?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text("\(safeIdx + 1)/\(chronological.count)")
                    .font(.caption2.weight(.bold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(IntraColors.brandPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                if let pt = activePt {
                    Text(pt.fio.isEmpty ? pt.login : pt.fio)
                        .font(.caption.weight(.semibold))
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(1)
                }
                Spacer()
                Text(activePt?.createdText ?? "")
                    .font(.caption2.weight(.bold))
                    .foregroundColor(IntraColors.brandText)
                    .lineLimit(1)
            }
            if chronological.count > 1 {
                HStack(spacing: 6) {
                    Button {
                        geoPlayIndex = max(0, safeIdx - 1)
                    } label: {
                        Image(systemName: "chevron.left")
                            .font(.caption2.weight(.bold))
                            .foregroundColor(safeIdx > 0 ? IntraColors.brandText : IntraColors.textTertiary)
                            .frame(width: 30, height: 28)
                            .background(safeIdx > 0 ? IntraColors.skyTint : IntraColors.backgroundIce)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(safeIdx <= 0)

                    Slider(
                        value: Binding(
                            get: { Double(safeIdx) },
                            set: { geoPlayIndex = Int($0.rounded()) }
                        ),
                        in: 0...Double(chronological.count - 1),
                        step: 1
                    )
                    .controlSize(.mini)

                    Button {
                        geoPlayIndex = min(chronological.count - 1, safeIdx + 1)
                    } label: {
                        Image(systemName: "chevron.right")
                            .font(.caption2.weight(.bold))
                            .foregroundColor(safeIdx < chronological.count - 1 ? IntraColors.brandText : IntraColors.textTertiary)
                            .frame(width: 30, height: 28)
                            .background(safeIdx < chronological.count - 1 ? IntraColors.skyTint : IntraColors.backgroundIce)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(safeIdx >= chronological.count - 1)
                }
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    // MARK: - Sheets: Engineer Detail, Stats Drill-down, Admin Logs

    private func engineerLiveDetailSheet(_ eng: ManagerLiveEngineer) -> some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Circle().fill(eng.online ? Color(hex: 0x10B981) : Color.gray).frame(width: 8, height: 8)
                            Text(eng.online ? "Онлайн на линии" : "Офлайн").font(.caption.bold())
                            Spacer()
                            Text(eng.lastGeoText.isEmpty ? "Нет данных" : eng.lastGeoText)
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        Text(eng.lastAddress.isEmpty ? "Адрес не определён" : eng.lastAddress)
                            .font(.caption.weight(.medium))
                            .foregroundColor(IntraColors.textPrimary)
                        if let lat = eng.lastLat, let lon = eng.lastLon {
                            Text(String(format: "Координаты: %.5f, %.5f", lat, lon) + (eng.lastAccuracy.map { " (±\(Int($0)) м)" } ?? ""))
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                    }
                    .intraCard(cornerRadius: 8)

                    IntraFlowLayout(spacing: 6, lineSpacing: 6) {
                        IntraPill(text: "В работе: \(eng.inWorkCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                        IntraPill(text: "Выполнено: \(eng.completedCount)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                        if eng.overdueCount > 0 {
                            IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                        }
                    }

                    HStack(spacing: 8) {
                        Button {
                            selectedEngineerForSheet = nil
                            geoFilterLogin = eng.login
                            selectedTab = .routes
                        } label: {
                            HStack(spacing: 6) {
                                HyperionIcon(icon: .history, size: 15, onHeader: true)
                                Text("Маршрут за день")
                                    .font(.caption.bold())
                                    .foregroundColor(.white)
                            }
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .background(IntraColors.buttonGradient)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                        .buttonStyle(.plain)

                        Button {
                            selectedEngineerForSheet = nil
                            selectedTab = .stats
                            let statEng = ManagerStatsEngineer(
                                login: eng.login,
                                fio: eng.fio,
                                department: eng.department,
                                position: eng.position,
                                platform: eng.platform,
                                online: eng.online,
                                lastGeoText: eng.lastGeoText,
                                lastAddress: eng.lastAddress,
                                totalCount: eng.inWorkCount + eng.completedCount,
                                inProgressCount: eng.inWorkCount,
                                completedCount: eng.completedCount,
                                overdueCount: eng.overdueCount
                            )
                            drilldownEngineer = statEng
                            Task { await loadDrilldownTickets(for: statEng) }
                        } label: {
                            HStack(spacing: 6) {
                                HyperionIcon(icon: .chart, size: 15)
                                Text("Статистика")
                                    .font(.caption.bold())
                                    .foregroundColor(IntraColors.textPrimary)
                            }
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .background(IntraColors.surfaceMuted)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                        }
                        .buttonStyle(.plain)
                    }

                    HStack {
                        Text("Заявки инженера (\(eng.tickets.count))").font(.caption.bold())
                        Spacer()
                        Text("Только просмотр").font(.caption2).foregroundColor(IntraColors.textTertiary)
                    }

                    if eng.tickets.isEmpty {
                        Text("Активных заявок в снимке нет.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                    } else {
                        ForEach(eng.tickets) { t in
                            VStack(alignment: .leading, spacing: 3) {
                                HStack {
                                    Text("#\(t.id)").font(.caption.bold()).foregroundColor(IntraColors.brandText)
                                    Spacer()
                                    IntraPill(text: t.statusName.isEmpty ? t.bucket : t.statusName)
                                }
                                Text(t.name.isEmpty ? "Без названия" : t.name).font(.caption.weight(.semibold))
                                if !t.deadlineText.isEmpty {
                                    Text("Срок: \(t.deadlineText)")
                                        .font(.caption2.weight(t.isOverdue ? .bold : .regular))
                                        .foregroundColor(t.isOverdue ? IntraColors.errorRed : IntraColors.textSecondary)
                                }
                            }
                            .padding(9)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(t.isOverdue ? IntraColors.errorTint.opacity(0.45) : IntraColors.surfaceWhite)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(t.isOverdue ? IntraColors.errorRed.opacity(0.45) : IntraColors.subtleBorder))
                        }
                    }
                }
                .padding(12)
            }
            .background(IntraColors.backgroundIce.ignoresSafeArea())
            .navigationTitle(eng.fio.isEmpty ? eng.login : eng.fio)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Закрыть") { selectedEngineerForSheet = nil }
                }
            }
        }
    }

    private func statsEngineerDrilldownSheet(_ eng: ManagerStatsEngineer) -> some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    IntraFlowLayout(spacing: 6, lineSpacing: 6) {
                        IntraPill(text: "Всего: \(eng.totalCount)", fg: IntraColors.textPrimary, bg: IntraColors.surfaceMuted)
                        IntraPill(text: "В работе: \(eng.inProgressCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                        IntraPill(text: "Выполнено: \(eng.completedCount)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                        if eng.overdueCount > 0 {
                            IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                        }
                    }

                    if isDrilldownLoading {
                        ProgressView("Загрузка заявок за период...")
                            .frame(maxWidth: .infinity)
                            .padding(24)
                    } else if drilldownTickets.isEmpty {
                        Text("Заявки инженера за выбранный период не найдены.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                            .padding(16)
                    } else {
                        ForEach(drilldownTickets) { t in
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text("#\(t.id)")
                                        .font(.caption.bold())
                                        .foregroundColor(IntraColors.brandText)
                                    Spacer()
                                    IntraPill(text: t.statusName.isEmpty ? t.bucket : t.statusName)
                                }
                                Text(t.name.isEmpty ? "Без названия" : t.name)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(IntraColors.textPrimary)
                                if !t.address.isEmpty {
                                    Text(t.address)
                                        .font(.caption2)
                                        .foregroundColor(IntraColors.textSecondary)
                                }
                                HStack {
                                    if !t.deadlineText.isEmpty {
                                        Text("Срок: \(t.deadlineText)")
                                            .foregroundColor(t.isOverdue ? IntraColors.errorRed : IntraColors.textSecondary)
                                    }
                                    Spacer()
                                    if !t.changedText.isEmpty {
                                        Text(t.changedText)
                                            .foregroundColor(IntraColors.textTertiary)
                                    }
                                }
                                .font(.caption2)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(t.isOverdue ? IntraColors.errorTint.opacity(0.4) : IntraColors.surfaceWhite)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(t.isOverdue ? IntraColors.errorRed.opacity(0.45) : IntraColors.subtleBorder))
                        }
                    }
                }
                .padding(12)
            }
            .background(IntraColors.backgroundIce.ignoresSafeArea())
            .navigationTitle(eng.fio.isEmpty ? eng.login : eng.fio)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Закрыть") { drilldownEngineer = nil }
                }
            }
        }
    }

    private var adminLogsModalSheet: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 10) {
                    VStack(spacing: 8) {
                        HStack {
                            Picker("Пользователь", selection: $logFilterLogin) {
                                Text("Все пользователи").tag("")
                                ForEach(engineers) { e in
                                    Text("\(e.fio.isEmpty ? e.login : e.fio) (\(e.login))").tag(e.login)
                                }
                            }
                            .pickerStyle(.menu)
                            .onChange(of: logFilterLogin) { _ in Task { await loadAdminLogs() } }
                            Spacer()
                            Button {
                                Task { await exportCsv() }
                            } label: {
                                HStack(spacing: 4) {
                                    HyperionIcon(icon: .archive, size: 14, onHeader: true)
                                    Text("Экспорт таблицы")
                                        .font(.caption.bold())
                                        .foregroundColor(.white)
                                }
                                .padding(.horizontal, 10)
                                .frame(height: 36)
                                .background(IntraColors.buttonGradient)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            }
                            .buttonStyle(.plain)
                        }
                        IntraFlowLayout(spacing: 6, lineSpacing: 6) {
                            chipGridButton("Все", active: logFilterLevel.isEmpty) { logFilterLevel = ""; Task { await loadAdminLogs() } }
                            chipGridButton("Ошибки", active: logFilterLevel == "error") { logFilterLevel = "error"; Task { await loadAdminLogs() } }
                            chipGridButton("Предупреждения", active: logFilterLevel == "warn") { logFilterLevel = "warn"; Task { await loadAdminLogs() } }
                            chipGridButton("Информация", active: logFilterLevel == "info") { logFilterLevel = "info"; Task { await loadAdminLogs() } }
                        }
                        DateQuickFilterBar(selectedDate: $logFilterDate) {
                            Task { await loadAdminLogs() }
                        }
                        HStack(spacing: 8) {
                            TextField("Дата (ДД.ММ.ГГГГ)", text: $logFilterDate)
                                .textFieldStyle(.roundedBorder)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                            if !logFilterDate.isEmpty {
                                Button {
                                    logFilterDate = ""
                                    Task { await loadAdminLogs() }
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .foregroundColor(IntraColors.textTertiary)
                                        .frame(width: 34, height: 34)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        HStack(spacing: 8) {
                            TextField("Поиск (таймаут, ошибка сети, HTTP 400...)", text: $logFilterSearch)
                                .textFieldStyle(.roundedBorder)
                                .textInputAutocapitalization(.never)
                            Button("Найти") { Task { await loadAdminLogs() } }
                                .buttonStyle(.bordered)
                        }
                    }
                    .padding(10)
                    .background(IntraColors.surfaceWhite)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))

                    if isLogsLoading && adminLogs.isEmpty {
                        ProgressView("Загрузка журнала...").padding(20)
                    } else if adminLogs.isEmpty {
                        Text("Записей журнала не найдено.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                            .padding(16)
                    } else {
                        LazyVStack(spacing: 8) {
                            ForEach(adminLogs) { row in
                                let expanded = expandedLogId == row.id
                                let lvl = row.level.lowercased()
                                let accent = lvl == "error" ? IntraColors.errorRed : (lvl == "warn" ? IntraColors.warningAmber : IntraColors.brandPrimary)
                                Button {
                                    expandedLogId = expanded ? nil : row.id
                                } label: {
                                    VStack(alignment: .leading, spacing: 4) {
                                        HStack {
                                            miniHeaderPill(Self.localizedLogLevel(lvl), bg: accent)
                                            Text(Self.localizedEventType(row.eventType)).font(.caption.bold()).foregroundColor(IntraColors.textPrimary)
                                            Spacer()
                                            Text(row.createdText).font(.caption2).foregroundColor(IntraColors.textTertiary)
                                        }
                                        Text("\(row.fio.isEmpty ? row.login : row.fio) (\(row.login)) - \(Self.localizedPlatform(row.platform)) \(row.appVersion)")
                                            .font(.caption2)
                                            .foregroundColor(IntraColors.textSecondary)
                                        Text(row.message)
                                            .font(.caption)
                                            .foregroundColor(IntraColors.textPrimary)
                                        if expanded {
                                            Text(row.detailsJson)
                                                .font(.caption2.monospaced())
                                                .foregroundColor(.white)
                                                .padding(8)
                                                .frame(maxWidth: .infinity, alignment: .leading)
                                                .background(Color(red: 0.06, green: 0.09, blue: 0.16))
                                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                        }
                                    }
                                    .padding(10)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(IntraColors.surfaceWhite)
                                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(accent.opacity(0.45)))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                .padding(12)
            }
            .background(IntraColors.backgroundIce.ignoresSafeArea())
            .navigationTitle("Журнал диагностики")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Закрыть") { showAdminLogsSheet = false }
                }
            }
        }
    }

    // MARK: - Shared Helpers

    private var mapStyleToggle: some View {
        HStack(spacing: 2) {
            Button("Яндекс") { mapStyle = "yandex" }
                .font(.caption2.bold())
                .padding(.horizontal, 9)
                .frame(height: 28)
                .background(mapStyle == "yandex" ? IntraColors.activeSelectionFill : Color.clear)
                .foregroundColor(mapStyle == "yandex" ? IntraColors.textPrimary : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .stroke(mapStyle == "yandex" ? IntraColors.brandPrimary : Color.clear, lineWidth: mapStyle == "yandex" ? 1.5 : 0)
                )
            Button("Открытая карта") { mapStyle = "osm" }
                .font(.caption2.bold())
                .padding(.horizontal, 9)
                .frame(height: 28)
                .background(mapStyle == "osm" ? IntraColors.activeSelectionFill : Color.clear)
                .foregroundColor(mapStyle == "osm" ? IntraColors.textPrimary : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .stroke(mapStyle == "osm" ? IntraColors.brandPrimary : Color.clear, lineWidth: mapStyle == "osm" ? 1.5 : 0)
                )
        }
        .padding(2)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
    }

    private func miniHeaderPill(_ text: String, bg: Color) -> some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .lineLimit(1)
            .fixedSize(horizontal: true, vertical: false)
            .foregroundColor(.white)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(bg)
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
    }

    private func chipGridButton(_ label: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.caption2.bold())
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
                .padding(.horizontal, 8)
                .frame(minHeight: 32)
                .background(active ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(active ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: active ? 1.5 : 1)
                )
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func engineerInitials(_ name: String) -> String {
        let parts = name.split(separator: " ").filter { !$0.isEmpty }
        if parts.count >= 2 {
            return String(parts[0].prefix(1) + parts[1].prefix(1)).uppercased()
        }
        return String((parts.first ?? "И").prefix(1)).uppercased()
    }

    // MARK: - Actions & API Calls

    private func refreshActiveTab() async {
        switch selectedTab {
        case .engineers, .map:
            await loadLive(silent: false)
        case .stats:
            await loadStats()
        case .routes:
            await loadGeoHistory()
        }
    }

    private func loadLive(silent: Bool) async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty else {
            errorMessage = "Не настроен адрес сервера VPS"
            return
        }
        if !silent {
            isLiveLoading = true
            errorMessage = nil
        }
        do {
            let live = try await repository.portalClient.fetchLive(baseUrl: portalBaseUrl, token: portalToken)
            engineers = live.engineers
            teamPrefs = live.prefs
            canSyncDirectory = live.canSyncDirectory
            if teamScope == nil {
                teamScope = live.prefs.filterConfigured ? .mine : .all
            }
            lastUpdatedText = Self.formatTimeHms(Date())
            isLiveLoading = false
            errorMessage = nil
        } catch ManagerPortalError.unauthorized {
            isLiveLoading = false
            repository.forceLogout(reason: "Сессия менеджера истекла. Войдите повторно.")
        } catch {
            isLiveLoading = false
            if !silent { errorMessage = IntraDomainLogic.localizeNetworkError(error) }
        }
    }

    private func loadStats() async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty else {
            errorMessage = "Не настроен адрес сервера VPS"
            return
        }
        isStatsLoading = true
        statsFallbackNotice = nil
        errorMessage = nil

        let scopeStr = activeScope == .all ? "all" : "mine"
        let dayParam = statsUseSingleDay ? ManagerPeriodFilterBar.formatIsoDay(statsSingleDay) : ""
        let fromParam = statsPreset == .custom ? ManagerPeriodFilterBar.formatIsoDay(statsCustomFrom) : ""
        let toParam = statsPreset == .custom ? ManagerPeriodFilterBar.formatIsoDay(statsCustomTo) : ""

        do {
            let resp = try await repository.portalClient.fetchStats(
                baseUrl: portalBaseUrl,
                token: portalToken,
                preset: statsPreset.rawValue,
                day: dayParam,
                from: fromParam,
                to: toParam,
                scope: scopeStr,
                includeTickets: false
            )
            statsResponse = resp
            isStatsLoading = false
        } catch ManagerPortalError.unauthorized {
            isStatsLoading = false
            repository.forceLogout(reason: "Сессия менеджера истекла. Войдите повторно.")
        } catch ManagerPortalError.notFound {
            isStatsLoading = false
            let fallbackList = buildFallbackStatsEngineers()
            statsResponse = ManagerStatsResponse(
                ok: true,
                generatedAt: "",
                period: ManagerStatsPeriod(preset: statsPreset.rawValue, label: statsPreset.label),
                scope: scopeStr,
                filterConfigured: teamPrefs.filterConfigured,
                selectedLogins: Array(teamPrefs.selectedLogins),
                summary: ManagerStatsSummary(
                    engineerCount: fallbackList.count,
                    totalCount: fallbackList.reduce(0) { $0 + $1.totalCount },
                    inProgressCount: fallbackList.reduce(0) { $0 + $1.inProgressCount },
                    completedCount: fallbackList.reduce(0) { $0 + $1.completedCount },
                    overdueCount: fallbackList.reduce(0) { $0 + $1.overdueCount }
                ),
                engineers: fallbackList,
                tickets: []
            )
            statsFallbackNotice = "Показана сводка по текущему снимку (сервер статистики ещё не обновлён)."
        } catch {
            isStatsLoading = false
            errorMessage = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private func loadDrilldownTickets(for eng: ManagerStatsEngineer) async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty else { return }
        isDrilldownLoading = true
        drilldownTickets = []

        let scopeStr = activeScope == .all ? "all" : "mine"
        let dayParam = statsUseSingleDay ? ManagerPeriodFilterBar.formatIsoDay(statsSingleDay) : ""
        let fromParam = statsPreset == .custom ? ManagerPeriodFilterBar.formatIsoDay(statsCustomFrom) : ""
        let toParam = statsPreset == .custom ? ManagerPeriodFilterBar.formatIsoDay(statsCustomTo) : ""

        do {
            let resp = try await repository.portalClient.fetchStats(
                baseUrl: portalBaseUrl,
                token: portalToken,
                preset: statsPreset.rawValue,
                day: dayParam,
                from: fromParam,
                to: toParam,
                scope: scopeStr,
                login: eng.login,
                includeTickets: true
            )
            drilldownTickets = resp.tickets
            isDrilldownLoading = false
        } catch ManagerPortalError.notFound {
            if let liveEng = engineers.first(where: { $0.login.caseInsensitiveCompare(eng.login) == .orderedSame }) {
                drilldownTickets = liveEng.tickets.map { t in
                    ManagerStatsTicket(
                        id: t.id,
                        login: liveEng.login,
                        fio: liveEng.fio,
                        name: t.name,
                        statusName: t.statusName,
                        bucket: t.bucket,
                        deadlineText: t.deadlineText,
                        isOverdue: t.isOverdue,
                        isCompleted: t.bucket.uppercased() == "COMPLETED",
                        isClosed: t.bucket.uppercased() == "CLOSED",
                        address: t.address
                    )
                }
            }
            isDrilldownLoading = false
        } catch {
            isDrilldownLoading = false
        }
    }

    private func buildFallbackStatsEngineers() -> [ManagerStatsEngineer] {
        mapBaseEngineers.map { e in
            ManagerStatsEngineer(
                login: e.login,
                fio: e.fio,
                department: e.department,
                position: e.position,
                platform: e.platform,
                online: e.online,
                lastGeoText: e.lastGeoText,
                lastAddress: e.lastAddress,
                totalCount: e.inWorkCount + e.completedCount,
                inProgressCount: e.inWorkCount,
                completedCount: e.completedCount,
                overdueCount: e.overdueCount,
                isSelected: e.isSelected
            )
        }
    }

    private func saveTeamPrefs(
        filterConfigured: Bool? = nil,
        selectedLogins: [String]? = nil,
        addLogins: [String]? = nil,
        removeLogins: [String]? = nil
    ) async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty, !isSavingPrefs else { return }
        isSavingPrefs = true
        do {
            let updated = try await repository.portalClient.savePreferences(
                baseUrl: portalBaseUrl,
                token: portalToken,
                filterConfigured: filterConfigured,
                selectedLogins: selectedLogins,
                addLogins: addLogins,
                removeLogins: removeLogins
            )
            teamPrefs = updated
            isSavingPrefs = false
        } catch ManagerPortalError.unauthorized {
            isSavingPrefs = false
            repository.forceLogout(reason: "Сессия менеджера истекла. Войдите повторно.")
        } catch {
            isSavingPrefs = false
            errorMessage = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private func syncDirectoryNow() async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty, !isSyncingDir else { return }
        isSyncingDir = true
        do {
            _ = try await repository.portalClient.syncDirectory(baseUrl: portalBaseUrl, token: portalToken)
            isSyncingDir = false
            await loadLive(silent: true)
        } catch ManagerPortalError.unauthorized {
            isSyncingDir = false
            repository.forceLogout(reason: "Сессия менеджера истекла. Войдите повторно.")
        } catch {
            isSyncingDir = false
            errorMessage = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private func loadGeoHistory(scopeOverride: IosTeamScope? = nil) async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty else { return }
        let effScope = scopeOverride ?? activeScope
        let isMineOnly = effScope != .all
        if isMineOnly && teamPrefs.selectedLogins.isEmpty {
            geoPoints = []
            geoPlayIndex = 0
            isGeoLoading = false
            return
        }
        if isMineOnly && !geoFilterLogin.isEmpty && !teamPrefs.selectedLogins.contains(geoFilterLogin.lowercased()) {
            geoFilterLogin = ""
        }
        isGeoLoading = true
        errorMessage = nil
        do {
            let list = try await repository.portalClient.fetchGeoHistory(
                baseUrl: portalBaseUrl,
                token: portalToken,
                login: geoFilterLogin,
                search: geoSearchQuery,
                date: geoFilterDate,
                scope: isMineOnly ? "mine" : "all"
            )
            let scopedList: [ManagerGeoPoint] = isMineOnly
                ? (teamPrefs.selectedLogins.isEmpty ? [] : list.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) })
                : list
            geoPoints = scopedList
            geoPlayIndex = scopedList.isEmpty ? 0 : scopedList.count - 1
            isGeoLoading = false
        } catch ManagerPortalError.unauthorized {
            isGeoLoading = false
            repository.forceLogout(reason: "Сессия менеджера истекла. Войдите повторно.")
        } catch {
            isGeoLoading = false
            errorMessage = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private func loadAdminLogs() async {
        guard isAdmin, !portalBaseUrl.isEmpty, !portalToken.isEmpty else { return }
        isLogsLoading = true
        errorMessage = nil
        do {
            let list = try await repository.portalClient.fetchAdminLogs(
                baseUrl: portalBaseUrl,
                token: portalToken,
                login: logFilterLogin,
                search: logFilterSearch,
                level: logFilterLevel,
                date: logFilterDate.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            adminLogs = list
            isLogsLoading = false
        } catch ManagerPortalError.unauthorized {
            isLogsLoading = false
            repository.forceLogout(reason: "Сессия истекла. Войдите повторно.")
        } catch {
            isLogsLoading = false
            errorMessage = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private func exportCsv() async {
        guard isAdmin, !portalBaseUrl.isEmpty, !portalToken.isEmpty else { return }
        do {
            let url = try await repository.portalClient.downloadAdminLogsCsvToTempFile(
                baseUrl: portalBaseUrl,
                token: portalToken,
                login: logFilterLogin,
                search: logFilterSearch,
                level: logFilterLevel,
                date: logFilterDate.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            csvShareURL = url
            showCsvShareSheet = true
        } catch {
            errorMessage = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private func handleSwitchToEngineer() async {
        if locationService.accessStatus == .notDetermined {
            locationService.requestAuthorization()
        }
        do {
            try await repository.switchAdminWorkspaceMode(toEngineer: true)
        } catch {
            switchErrorText = IntraDomainLogic.localizeNetworkError(error)
        }
    }

    private static func localizedLogLevel(_ raw: String) -> String {
        switch raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "error": return "ОШИБКА"
        case "warn", "warning": return "ПРЕДУПРЕЖДЕНИЕ"
        case "info": return "ИНФОРМАЦИЯ"
        default: return raw.uppercased()
        }
    }

    private static func localizedPlatform(_ raw: String) -> String {
        switch raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "ios": return "iOS"
        case "android": return "Android"
        case "web": return "Веб-портал"
        case "desktop": return "ПК"
        default: return raw
        }
    }

    private static func localizedEventType(_ raw: String) -> String {
        let key = raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        switch key {
        case "", "GEO", "GEO_CAPTURE", "GPS": return "Геолокация"
        case "DETAIL_OPEN": return "Открытие заявки"
        case "TICKET_SAVE", "TASK_SAVE": return "Сохранение заявки"
        case "TICKET_SAVE_ERROR": return "Ошибка сохранения"
        case "LOGIN_SUCCESS": return "Вход инженера"
        case "MANAGER_LOGIN_SUCCESS": return "Вход менеджера"
        case "TICKET_TRANSITION": return "Смена статуса"
        case "OUTBOX_SYNC": return "Очередь отправки"
        case "APP_ERROR": return "Ошибка приложения"
        default: return raw
        }
    }

    private static func formatTimeHms(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return f.string(from: date)
    }
}

private struct ManagerActivityShareSheet: UIViewControllerRepresentable {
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

private struct IosMapMarkerPayload: Encodable {
    let login: String
    let fio: String
    let online: Bool
    let lastLat: Double
    let lastLon: Double
    let inWorkCount: Int
    let overdueCount: Int
}

private enum IosMapHtmlLoader {
    static let jsonEncoder = JSONEncoder()
    static let baseURL = URL(string: "https://intraservice-mobile.lantaservice.ru/manager_map/")!
    static let safariMobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

    static func isAllowedNavigationURL(_ url: URL?) -> Bool {
        guard let url else { return false }
        let abs = url.absoluteString
        let scheme = (url.scheme ?? "").lowercased()
        if abs == "about:blank" || scheme == "about" {
            return true
        }
        return abs.hasPrefix(baseURL.absoluteString)
    }

    static func loadBundledMap(into webView: WKWebView) {
        webView.customUserAgent = safariMobileUA
        guard let mapUrl = Bundle.main.url(forResource: "map", withExtension: "html", subdirectory: "manager_map"),
              var html = try? String(contentsOf: mapUrl, encoding: .utf8) else {
            return
        }
        if let cssUrl = Bundle.main.url(forResource: "leaflet", withExtension: "css", subdirectory: "manager_map"),
           let css = try? String(contentsOf: cssUrl, encoding: .utf8) {
            html = html.replacingOccurrences(
                of: "<link rel=\"stylesheet\" href=\"./leaflet.css\">",
                with: "<style>\(css)</style>"
            )
        }
        if let jsUrl = Bundle.main.url(forResource: "leaflet", withExtension: "js", subdirectory: "manager_map"),
           let js = try? String(contentsOf: jsUrl, encoding: .utf8) {
            html = html.replacingOccurrences(
                of: "<script src=\"./leaflet.js\"></script>",
                with: "<script>\(js)</script>"
            )
        }
        webView.loadHTMLString(html, baseURL: baseURL)
    }
}

private struct IosLeafletLiveMapView: UIViewRepresentable {
    let engineers: [ManagerLiveEngineer]
    let selectedLogin: String
    let mapStyle: String
    let fitTrigger: Int
    let layoutKey: String
    let onSelectEngineer: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onSelectEngineer: onSelectEngineer) }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.userContentController.add(context.coordinator, name: "mapBridge")
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.navigationDelegate = context.coordinator
        wv.isOpaque = false
        wv.backgroundColor = UIColor(red: 0.86, green: 0.91, blue: 0.96, alpha: 1.0)
        wv.scrollView.isScrollEnabled = false
        IosMapHtmlLoader.loadBundledMap(into: wv)
        return wv
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "mapBridge")
        uiView.navigationDelegate = nil
        uiView.stopLoading()
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        context.coordinator.onSelectEngineer = onSelectEngineer
        let compactMarkers: [IosMapMarkerPayload] = engineers.compactMap { e in
            guard let lat = e.lastLat, let lon = e.lastLon, lat.isFinite, lon.isFinite else { return nil }
            if abs(lat) < 0.0001 && abs(lon) < 0.0001 { return nil }
            return IosMapMarkerPayload(
                login: e.login,
                fio: e.fio,
                online: e.online,
                lastLat: lat,
                lastLon: lon,
                inWorkCount: e.inWorkCount,
                overdueCount: e.overdueCount
            )
        }
        let encoder = IosMapHtmlLoader.jsonEncoder
        let engJson = (try? encoder.encode(compactMarkers)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
        let selJson = (try? encoder.encode(selectedLogin)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"\""
        let styleJson = (try? encoder.encode(mapStyle)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"yandex\""
        let js = "window.renderLiveMap && window.renderLiveMap(\(engJson), \(selJson), \(styleJson));"
        context.coordinator.pendingJs = js
        if context.coordinator.pageLoaded {
            uiView.evaluateJavaScript(js, completionHandler: nil)
            if context.coordinator.lastLayoutKey != layoutKey {
                context.coordinator.lastLayoutKey = layoutKey
                uiView.evaluateJavaScript("window.invalidateMapSize && window.invalidateMapSize();", completionHandler: nil)
            }
            if context.coordinator.lastFitTrigger != fitTrigger {
                context.coordinator.lastFitTrigger = fitTrigger
                if fitTrigger > 0 {
                    uiView.evaluateJavaScript("window.fitLiveBounds && window.fitLiveBounds();", completionHandler: nil)
                }
            }
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var onSelectEngineer: (String) -> Void
        var pageLoaded = false
        var pendingJs: String?
        var lastLayoutKey: String = ""
        var lastFitTrigger: Int = 0

        init(onSelectEngineer: @escaping (String) -> Void) {
            self.onSelectEngineer = onSelectEngineer
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            pageLoaded = true
            if let js = pendingJs {
                webView.evaluateJavaScript(js, completionHandler: nil)
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            decisionHandler(IosMapHtmlLoader.isAllowedNavigationURL(navigationAction.request.url) ? .allow : .cancel)
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if let dict = message.body as? [String: Any],
               (dict["type"] as? String) == "selectEngineer",
               let login = dict["login"] as? String {
                DispatchQueue.main.async { self.onSelectEngineer(login) }
            }
        }
    }
}

private struct IosLeafletHistoryMapView: UIViewRepresentable {
    let points: [ManagerGeoPoint]
    let activeIndex: Int
    let mapStyle: String
    let onSelectPoint: (Int) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onSelectPoint: onSelectPoint) }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.userContentController.add(context.coordinator, name: "mapBridge")
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.navigationDelegate = context.coordinator
        wv.isOpaque = false
        wv.backgroundColor = UIColor(red: 0.86, green: 0.91, blue: 0.96, alpha: 1.0)
        wv.scrollView.isScrollEnabled = false
        IosMapHtmlLoader.loadBundledMap(into: wv)
        return wv
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "mapBridge")
        uiView.navigationDelegate = nil
        uiView.stopLoading()
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        context.coordinator.onSelectPoint = onSelectPoint
        let encoder = IosMapHtmlLoader.jsonEncoder
        let ptsJson = (try? encoder.encode(points)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
        let styleJson = (try? encoder.encode(mapStyle)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"yandex\""
        let js = "window.renderHistoryMap && window.renderHistoryMap(\(ptsJson), \(activeIndex), \(styleJson));"
        context.coordinator.pendingJs = js
        if context.coordinator.pageLoaded {
            uiView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var onSelectPoint: (Int) -> Void
        var pageLoaded = false
        var pendingJs: String?

        init(onSelectPoint: @escaping (Int) -> Void) {
            self.onSelectPoint = onSelectPoint
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            pageLoaded = true
            if let js = pendingJs {
                webView.evaluateJavaScript(js, completionHandler: nil)
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            decisionHandler(IosMapHtmlLoader.isAllowedNavigationURL(navigationAction.request.url) ? .allow : .cancel)
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if let dict = message.body as? [String: Any],
               (dict["type"] as? String) == "selectPoint",
               let idx = dict["index"] as? Int {
                DispatchQueue.main.async { self.onSelectPoint(idx) }
            }
        }
    }
}
