import SwiftUI
import UIKit
import WebKit

private enum IosManagerTab: Int {
    case live = 0
    case geoHistory = 1
    case adminLogs = 2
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

private enum IosMapPaneMode: String {
    case split
    case mapFull
    case listFull
}

struct ManagerPortalView: View {
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService
    @ObservedObject private var themeManager = IntraThemeManager.shared
    @Environment(\.scenePhase) private var scenePhase

    @State private var selectedTab: IosManagerTab = .live
    @State private var mapStyle: String = "yandex"
    @State private var paneMode: IosMapPaneMode = .split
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
    @State private var selectedEngineerLogin: String?
    @State private var lastUpdatedText: String = ""

    @State private var geoPoints: [ManagerGeoPoint] = []
    @State private var geoFilterLogin: String = ""
    @State private var geoFilterDate: String = ""
    @State private var geoSearchQuery: String = ""
    @State private var geoSearchTask: Task<Void, Never>? = nil
    @State private var geoPlayIndex: Int = 0
    @State private var isGeoFiltersExpanded: Bool = false
    @State private var isGeoMapExpanded: Bool = false
    @State private var isGeoLoading: Bool = false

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
        if let sel = selectedEngineerLogin, !res.contains(where: { $0.login == sel }),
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
                .padding(.vertical, 8)
                .background(IntraColors.errorTint)
            }

            Group {
                switch selectedTab {
                case .live:
                    liveTabBody
                case .geoHistory:
                    geoHistoryTabBody
                case .adminLogs:
                    if isAdmin {
                        adminLogsTabBody
                    } else {
                        liveTabBody
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            bottomTabBar
        }
        .background(IntraColors.backgroundIce.ignoresSafeArea())
        .task {
            await loadLive(silent: false)
        }
        .task(id: "\(scenePhase == .active)|\(selectedTab == .live)") {
            guard scenePhase == .active, selectedTab == .live else { return }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard !Task.isCancelled, scenePhase == .active, selectedTab == .live else { break }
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
        .sheet(isPresented: $showCsvShareSheet) {
            if let url = csvShareURL {
                ManagerActivityShareSheet(fileURL: url) {
                    csvShareURL = nil
                }
            }
        }
    }

    private var headerTeamEngineers: [ManagerLiveEngineer] {
        if activeScope == .all {
            return engineers
        }
        return engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
    }

    private var headerBar: some View {
        let team = headerTeamEngineers
        let onlineCount = team.filter(\.online).count
        let overdueTotal = team.reduce(0) { $0 + $1.overdueCount }
        return VStack(alignment: .leading, spacing: 5) {
            Text(session?.displayName ?? session?.login ?? "")
                .font(.subheadline.weight(.bold))
                .foregroundColor(.white)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)

            HStack(spacing: 6) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 5) {
                        miniHeaderPill("Онлайн: \(onlineCount) / \(team.count)", bg: Color.white.opacity(0.22))
                        if overdueTotal > 0 {
                            miniHeaderPill("Просрочено: \(overdueTotal)", bg: IntraColors.errorRed.opacity(0.92))
                        }
                        if !lastUpdatedText.isEmpty {
                            miniHeaderPill(lastUpdatedText, bg: Color.white.opacity(0.18))
                        }
                    }
                }
                .frame(maxWidth: .infinity)

                if repository.currentSession?.isManagerRole == true {
                    Button {
                        Task { await handleSwitchToEngineer() }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "wrench.and.screwdriver.fill").font(.caption2)
                            Text("Инженер")
                                .font(.caption2.weight(.semibold))
                                .lineLimit(1)
                                .fixedSize(horizontal: true, vertical: false)
                        }
                        .foregroundColor(.white)
                        .padding(.horizontal, 8)
                        .frame(minHeight: 44)
                        .background(Color.white.opacity(0.22))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(Color.white.opacity(0.3), lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Переключиться в режим инженера")
                }
                Button {
                    showPrivacySheet = true
                } label: {
                    Image(systemName: "gearshape.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(Color.white.opacity(0.18))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Настройки, тема, обновления и политика 152-ФЗ")
                Button {
                    Task { await refreshActiveTab() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(Color.white.opacity(0.18))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Обновить данные")
                Button {
                    showLogoutConfirm = true
                } label: {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(.white)
                        .frame(minWidth: 44, minHeight: 44)
                        .background(Color.white.opacity(0.18))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Выйти из аккаунта")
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
        .padding(.vertical, 7)
        .background(IntraColors.headerGradient.ignoresSafeArea(edges: .top))
    }

    private var bottomTabBar: some View {
        HStack(spacing: 6) {
            navTabButton(tab: .live, icon: "map.fill", label: "Карта")
            navTabButton(tab: .geoHistory, icon: "clock.arrow.circlepath", label: "История GPS")
            if isAdmin {
                navTabButton(tab: .adminLogs, icon: "terminal.fill", label: "Логи")
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(IntraColors.surfaceWhite)
        .overlay(Divider(), alignment: .top)
    }

    private func navTabButton(tab: IosManagerTab, icon: String, label: String) -> some View {
        let active = selectedTab == tab
        return Button {
            selectedTab = tab
        } label: {
            HStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(active ? IntraColors.brandPrimary : IntraColors.textSecondary)
                Text(label)
                    .font(.caption.bold())
                    .lineLimit(1)
                    .fixedSize(horizontal: true, vertical: false)
                    .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(active ? IntraColors.brandPrimary.opacity(0.14) : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .stroke(active ? IntraColors.brandPrimary : Color.clear, lineWidth: active ? 1.5 : 0)
            )
        }
        .buttonStyle(.plain)
    }

    private var liveTabBody: some View {
        let list = filteredEngineers
        let selectedEng: ManagerLiveEngineer? = isSelectMode ? nil : selectedEngineerLogin.flatMap { sel in engineers.first(where: { $0.login == sel }) }
        let statusBase = mapBaseEngineers
        let effectivePane: IosMapPaneMode = isSelectMode ? .listFull : paneMode
        return GeometryReader { geo in
            VStack(spacing: 0) {
                VStack(spacing: 5) {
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
                                        .frame(minWidth: 44, minHeight: 44)
                                        .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Очистить поиск")
                            }
                        }
                        .padding(.leading, 9)
                        .padding(.trailing, liveSearch.isEmpty ? 9 : 2)
                        .frame(minHeight: 44)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))

                        mapStyleToggle
                    }
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 5) {
                            ForEach(IosLiveChip.allCases, id: \.self) { chip in
                                let cnt: Int = {
                                    switch chip {
                                    case .all: return statusBase.count
                                    case .online: return statusBase.filter(\.online).count
                                    case .overdue: return statusBase.filter { $0.overdueCount > 0 }.count
                                    case .offline: return statusBase.filter { !$0.online }.count
                                    }
                                }()
                                chipPill("\(chip.rawValue) (\(cnt))", active: liveChip == chip) {
                                    liveChip = chip
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(IntraColors.surfaceWhite)

                if effectivePane == .listFull {
                    Button {
                        withAnimation(.easeInOut(duration: 0.2)) {
                            isSelectMode = false
                            paneMode = .split
                        }
                    } label: {
                        HStack {
                            Label("Показать карту", systemImage: "map.fill")
                                .font(.caption.bold())
                                .foregroundColor(IntraColors.brandPrimary)
                            Spacer()
                            Text("Нажмите, чтобы вернуть карту")
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(IntraColors.skyTint)
                    }
                    .buttonStyle(.plain)
                } else {
                    ZStack(alignment: .bottomTrailing) {
                        IosLeafletLiveMapView(
                            engineers: mapEngineers,
                            selectedLogin: selectedEngineerLogin ?? "",
                            mapStyle: mapStyle,
                            fitTrigger: fitMapTrigger,
                            layoutKey: effectivePane.rawValue,
                            onSelectEngineer: { login in
                                isSelectMode = false
                                selectedEngineerLogin = login
                                if paneMode == .mapFull { paneMode = .split }
                            }
                        )
                        HStack(spacing: 6) {
                            Button {
                                fitMapTrigger += 1
                            } label: {
                                Label("Все", systemImage: "location.fill")
                                    .font(.caption2.bold())
                                    .lineLimit(1)
                                    .fixedSize(horizontal: true, vertical: false)
                                    .foregroundColor(IntraColors.brandPrimary)
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 5)
                                    .background(IntraColors.surfaceWhite.opacity(0.96))
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                                    .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
                            }
                            .buttonStyle(.plain)

                            Button {
                                withAnimation(.easeInOut(duration: 0.2)) {
                                    paneMode = (paneMode == .mapFull) ? .split : .mapFull
                                }
                            } label: {
                                Label(paneMode == .mapFull ? "Список" : "Вся карта", systemImage: paneMode == .mapFull ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right")
                                    .font(.caption2.bold())
                                    .lineLimit(1)
                                    .fixedSize(horizontal: true, vertical: false)
                                    .foregroundColor(IntraColors.brandPrimary)
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 5)
                                    .background(IntraColors.surfaceWhite.opacity(0.96))
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                                    .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(8)
                    }
                    .frame(height: effectivePane == .mapFull ? max(260, geo.size.height - 122) : max(150, geo.size.height * 0.38))
                }

                if effectivePane == .mapFull {
                    Button {
                        withAnimation(.easeInOut(duration: 0.2)) { paneMode = .split }
                    } label: {
                        HStack {
                            Text("Инженеры (\(list.count)) - Мои: \(myEngineersCount)")
                                .font(.footnote.weight(.bold))
                                .foregroundColor(IntraColors.textPrimary)
                                .lineLimit(1)
                            Spacer()
                            Text("Открыть список")
                                .font(.caption.weight(.semibold))
                                .foregroundColor(IntraColors.brandPrimary)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .frame(maxWidth: .infinity)
                        .background(IntraColors.surfaceWhite)
                        .overlay(Divider(), alignment: .top)
                    }
                    .buttonStyle(.plain)
                } else {
                    VStack(spacing: 0) {
                        HStack(spacing: 6) {
                            Text(selectedEng.map { $0.fio.isEmpty ? $0.login : $0.fio } ?? (isSelectMode ? "Выбор своих (\(draftSelectedLogins.count))" : "Инженеры (\(list.count))"))
                                .font(.footnote.weight(.bold))
                                .foregroundColor(IntraColors.textPrimary)
                                .lineLimit(1)
                            Spacer(minLength: 4)
                            if selectedEng == nil {
                                Button {
                                    if !isSelectMode {
                                        draftSelectedLogins = teamPrefs.selectedLogins
                                        isSelectMode = true
                                    } else {
                                        isSelectMode = false
                                    }
                                } label: {
                                    Text(isSelectMode ? "Отмена" : "Отметить своих")
                                        .font(.caption2.bold())
                                        .lineLimit(1)
                                        .fixedSize(horizontal: true, vertical: false)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 4)
                                        .background(isSelectMode ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.skyTint)
                                        .foregroundColor(isSelectMode ? IntraColors.textPrimary : IntraColors.brandPrimary)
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
                                        Image(systemName: "arrow.triangle.2.circlepath")
                                            .font(.caption.weight(.semibold))
                                            .foregroundColor(IntraColors.textSecondary)
                                            .frame(minWidth: 44, minHeight: 44)
                                            .background(IntraColors.surfaceMuted)
                                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                            .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                                            .contentShape(Rectangle())
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(isSyncingDir)
                                    .accessibilityLabel("Синхронизировать справочник инженеров")
                                }
                            }
                            if !isSelectMode {
                                Button {
                                    withAnimation(.easeInOut(duration: 0.2)) {
                                        paneMode = (effectivePane == .listFull) ? .split : .listFull
                                    }
                                } label: {
                                    Text(effectivePane == .listFull ? "Карта" : "Развернуть")
                                        .font(.caption2.weight(.semibold))
                                        .lineLimit(1)
                                        .fixedSize(horizontal: true, vertical: false)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 4)
                                        .background(IntraColors.surfaceMuted)
                                        .foregroundColor(IntraColors.brandPrimary)
                                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)

                        if selectedEng == nil && !isSelectMode {
                            teamFilterToolbar
                        }
                        Divider()

                        if let eng = selectedEng {
                            selectedEngineerView(eng)
                        } else if isLiveLoading && engineers.isEmpty {
                            ProgressView("Загрузка списка инженеров...")
                                .frame(maxWidth: .infinity, maxHeight: .infinity)
                        } else if list.isEmpty {
                            Text(activeScope == .mine && !engineers.isEmpty
                                 ? "Нажмите «Отметить своих» или перейдите во вкладку «Скрытые», чтобы добавить инженеров."
                                 : "Инженеры по выбранному фильтру не найдены.")
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                                .multilineTextAlignment(.center)
                                .padding(16)
                                .frame(maxWidth: .infinity, maxHeight: .infinity)
                        } else {
                            ScrollView {
                                LazyVStack(spacing: 7) {
                                    ForEach(list) { eng in
                                        if isSelectMode {
                                            engineerSelectRow(eng)
                                        } else {
                                            engineerCard(eng)
                                        }
                                    }
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                            }
                            if isSelectMode {
                                teamSelectFooter
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(IntraColors.surfaceWhite)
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
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .padding(.horizontal, 10)
        .padding(.bottom, 6)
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
                .minimumScaleFactor(0.85)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(active ? IntraColors.brandPrimary.opacity(0.14) : Color.clear)
                .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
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
                    .foregroundColor(checked ? IntraColors.brandPrimary : IntraColors.textTertiary)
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
            .background(checked ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.surfaceWhite)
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
                paneMode = .split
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
                    paneMode = .split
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
                selectedEngineerLogin = eng.login
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .top, spacing: 8) {
                        Circle()
                            .fill(eng.online ? Color.green : Color.gray.opacity(0.6))
                            .frame(width: 9, height: 9)
                            .padding(.top, 5)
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
                    Text(eng.lastAddress.isEmpty ? "GPS ещё не передавался" : eng.lastAddress)
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                        .lineLimit(2)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 5) {
                            IntraPill(text: "В работе: \(eng.inWorkCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                            if eng.overdueCount > 0 {
                                IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                            }
                            IntraPill(text: "Выполнено: \(eng.completedCount)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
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
                            .padding(.vertical, 3)
                            .background(IntraColors.emeraldTint)
                            .foregroundColor(IntraColors.emeraldDeep)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .frame(minHeight: 44)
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
                            .padding(.vertical, 3)
                            .background(IntraColors.surfaceMuted)
                            .foregroundColor(IntraColors.textSecondary)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Скрыть \(displayName)")
                }
                Text(eng.lastGeoText.isEmpty ? "Нет GPS" : eng.lastGeoText)
                    .font(.caption2.weight(.semibold))
                    .lineLimit(1)
                    .fixedSize(horizontal: true, vertical: false)
                    .foregroundColor(IntraColors.textSecondary)
            }
        }
        .padding(9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IntraColors.surfaceWhite)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    private func selectedEngineerView(_ eng: ManagerLiveEngineer) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Button {
                        selectedEngineerLogin = nil
                    } label: {
                        Label("Все инженеры", systemImage: "chevron.left").font(.caption.bold())
                    }
                    .buttonStyle(.bordered)
                    Spacer()
                    Button {
                        geoFilterLogin = eng.login
                        selectedTab = .geoHistory
                    } label: {
                        Label("Маршрут за день", systemImage: "clock.arrow.circlepath").font(.caption.bold())
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(IntraColors.brandPrimary)
                }

                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Circle().fill(eng.online ? Color.green : Color.gray).frame(width: 8, height: 8)
                        Text(eng.online ? "Онлайн на линии" : "Офлайн").font(.caption.bold())
                        Spacer()
                        Text(eng.lastGeoText.isEmpty ? "Нет GPS" : eng.lastGeoText).font(.caption2).foregroundColor(IntraColors.textSecondary)
                    }
                    Text(eng.lastAddress.isEmpty ? "Адрес не определён" : eng.lastAddress).font(.caption.weight(.medium))
                    if let lat = eng.lastLat, let lon = eng.lastLon {
                        Text(String(format: "GPS: %.5f, %.5f", lat, lon) + (eng.lastAccuracy.map { " (±\(Int($0)) м)" } ?? ""))
                            .font(.caption2)
                            .foregroundColor(IntraColors.textSecondary)
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IntraColors.backgroundIce)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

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
                                Text("#\(t.id)").font(.caption.bold()).foregroundColor(IntraColors.brandPrimary)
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
    }

    private var geoHistoryTabBody: some View {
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

        return ScrollView {
            VStack(spacing: 7) {
                VStack(spacing: 7) {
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
                                    .padding(.vertical, 4)
                                    .background(isMineScope ? IntraColors.brandPrimary.opacity(0.14) : Color.clear)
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
                                    .padding(.vertical, 4)
                                    .background(!isMineScope ? IntraColors.brandPrimary.opacity(0.14) : Color.clear)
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
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))

                        Spacer()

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
                            .padding(.vertical, 5)
                            .background((isGeoFiltersExpanded || hasActiveFilter) ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.backgroundIce)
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
                                    .frame(minWidth: 44, minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Очистить поиск по истории GPS")
                        }
                    }
                    .padding(.leading, 8)
                    .padding(.trailing, geoSearchQuery.isEmpty ? 8 : 2)
                    .frame(minHeight: 44)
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
                            mapStyleToggle
                        }
                        DateQuickFilterBar(selectedDate: $geoFilterDate) {
                            Task { await loadGeoHistory() }
                        }
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
                .background(IntraColors.surfaceWhite)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))

                ZStack(alignment: .bottomTrailing) {
                    IosLeafletHistoryMapView(
                        points: chronological,
                        activeIndex: safeIdx,
                        mapStyle: mapStyle,
                        onSelectPoint: { idx in geoPlayIndex = idx }
                    )
                    .frame(height: isGeoMapExpanded ? 370 : 205)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))

                    Button {
                        withAnimation(.easeInOut(duration: 0.18)) {
                            isGeoMapExpanded.toggle()
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: isGeoMapExpanded ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right")
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.brandPrimary)
                            Text(isGeoMapExpanded ? "Свернуть" : "Вся карта")
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textPrimary)
                        }
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .background(IntraColors.surfaceWhite.opacity(0.94))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                        .shadow(color: .black.opacity(0.08), radius: 3, y: 1)
                    }
                    .buttonStyle(.plain)
                    .padding(7)
                }

                if !chronological.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text("\(safeIdx + 1)/\(chronological.count)")
                                .font(.caption2.weight(.bold))
                                .foregroundColor(.white)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 1.5)
                                .background(IntraColors.brandPrimary)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            if let pt = activePt {
                                Text(pt.fio.isEmpty ? pt.login : pt.fio)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(IntraColors.textPrimary)
                                    .lineLimit(1)
                            }
                            Spacer()
                            Text(activePt?.createdText ?? "")
                                .font(.caption2.weight(.bold))
                                .foregroundColor(IntraColors.brandPrimary)
                                .lineLimit(1)
                        }
                        if chronological.count > 1 {
                            HStack(spacing: 6) {
                                Button {
                                    geoPlayIndex = max(0, safeIdx - 1)
                                } label: {
                                    Image(systemName: "chevron.left")
                                        .font(.caption2.weight(.bold))
                                        .foregroundColor(safeIdx > 0 ? IntraColors.brandPrimary : IntraColors.textTertiary)
                                        .frame(minWidth: 44, minHeight: 44)
                                        .background(safeIdx > 0 ? IntraColors.skyTint : IntraColors.backgroundIce)
                                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                        .contentShape(Rectangle())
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
                                        .foregroundColor(safeIdx < chronological.count - 1 ? IntraColors.brandPrimary : IntraColors.textTertiary)
                                        .frame(minWidth: 44, minHeight: 44)
                                        .background(safeIdx < chronological.count - 1 ? IntraColors.skyTint : IntraColors.backgroundIce)
                                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                        .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .disabled(safeIdx >= chronological.count - 1)
                            }
                        }
                        if let pt = activePt {
                            HStack(spacing: 6) {
                                Text(pt.address.isEmpty ? String(format: "%.5f, %.5f", pt.lat, pt.lon) : pt.address)
                                    .font(.caption2)
                                    .foregroundColor(IntraColors.textSecondary)
                                    .lineLimit(1)
                                Spacer()
                                Text(Self.localizedEventType(pt.eventType))
                                    .font(.caption2.weight(.bold))
                                    .foregroundColor(IntraColors.textSecondary)
                                    .padding(.horizontal, 5)
                                    .padding(.vertical, 1.5)
                                    .background(IntraColors.backgroundIce)
                                    .clipShape(RoundedRectangle(cornerRadius: 4))
                            }
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 7)
                    .background(IntraColors.surfaceWhite)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
                }

                if isMineScope && teamPrefs.selectedLogins.isEmpty {
                    VStack(spacing: 8) {
                        Text("В списке «Мои» пока нет инженеров")
                            .font(.footnote.weight(.bold))
                            .foregroundColor(IntraColors.textPrimary)
                            .multilineTextAlignment(.center)
                        Text("Добавьте инженеров в «Мои» на вкладке «Карта» или выберите «Все», чтобы просматривать историю GPS.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                            .multilineTextAlignment(.center)
                        HStack(spacing: 8) {
                            Button("К карте") {
                                selectedTab = .live
                            }
                            .font(.caption.weight(.bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(IntraColors.backgroundIce)
                            .foregroundColor(IntraColors.brandPrimary)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.brandPrimary))

                            Button("Показать всех (\(engineers.count))") {
                                teamScope = .all
                                Task { await loadGeoHistory(scopeOverride: .all) }
                            }
                            .font(.caption.weight(.bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(IntraColors.brandPrimary)
                            .foregroundColor(.white)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(14)
                    .background(IntraColors.surfaceWhite)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
                } else if isGeoLoading && visibleGeoPoints.isEmpty {
                    ProgressView("Загрузка маршрута...").padding(16)
                } else if visibleGeoPoints.isEmpty {
                    Text("Точек геолокации за выбранный период не найдено.")
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                        .frame(maxWidth: .infinity)
                        .padding(14)
                        .background(IntraColors.surfaceWhite)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
                } else {
                    LazyVStack(spacing: 6) {
                        ForEach(Array(visibleGeoPoints.enumerated()), id: \.offset) { idx, pt in
                            let chronoIdx = chronological.count - 1 - idx
                            let isCur = chronoIdx == safeIdx
                            Button {
                                geoPlayIndex = chronoIdx
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(spacing: 6) {
                                        Text("\(chronoIdx + 1)")
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(isCur ? .white : IntraColors.textPrimary)
                                            .frame(minWidth: 20, minHeight: 20)
                                            .background(isCur ? IntraColors.brandPrimary : IntraColors.backgroundIce)
                                            .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                                        Text(pt.fio.isEmpty ? pt.login : pt.fio)
                                            .font(.caption.weight(.semibold))
                                            .foregroundColor(IntraColors.textPrimary)
                                            .lineLimit(1)
                                        Spacer()
                                        Text(pt.createdText)
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(IntraColors.brandPrimary)
                                            .lineLimit(1)
                                    }
                                    HStack(spacing: 6) {
                                        Text(pt.address.isEmpty ? String(format: "%.5f, %.5f", pt.lat, pt.lon) : pt.address)
                                            .font(.caption2)
                                            .foregroundColor(IntraColors.textSecondary)
                                            .lineLimit(1)
                                        Spacer()
                                        if let tid = pt.ticketId {
                                            Text("#\(tid)")
                                                .font(.caption2.weight(.bold))
                                                .foregroundColor(IntraColors.brandPrimary)
                                        }
                                        Text(Self.localizedEventType(pt.eventType))
                                            .font(.caption2.weight(.semibold))
                                            .foregroundColor(IntraColors.textSecondary)
                                            .padding(.horizontal, 4)
                                            .padding(.vertical, 1)
                                            .background(IntraColors.backgroundIce)
                                            .clipShape(RoundedRectangle(cornerRadius: 4))
                                    }
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(isCur ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.surfaceWhite)
                                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(isCur ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: isCur ? 1.5 : 1))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
        }
    }

    private var adminLogsTabBody: some View {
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
                            Label("CSV", systemImage: "square.and.arrow.up").font(.caption.bold())
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(IntraColors.brandPrimary)
                    }
                    HStack(spacing: 6) {
                        chipPill("Все", active: logFilterLevel.isEmpty) { logFilterLevel = ""; Task { await loadAdminLogs() } }
                        chipPill("Ошибки", active: logFilterLevel == "error") { logFilterLevel = "error"; Task { await loadAdminLogs() } }
                        chipPill("Предупреждения", active: logFilterLevel == "warn") { logFilterLevel = "warn"; Task { await loadAdminLogs() } }
                        chipPill("Информация", active: logFilterLevel == "info") { logFilterLevel = "info"; Task { await loadAdminLogs() } }
                        Spacer()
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
                                    .frame(minWidth: 44, minHeight: 44)
                                    .contentShape(Rectangle())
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
                    ProgressView("Загрузка скрытых логов...").padding(20)
                } else if adminLogs.isEmpty {
                    Text("Записей логов не найдено.")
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
    }

    private var mapStyleToggle: some View {
        HStack(spacing: 2) {
            Button("Яндекс") { mapStyle = "yandex" }
                .font(.caption2.bold())
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(mapStyle == "yandex" ? IntraColors.brandPrimary.opacity(0.14) : Color.clear)
                .foregroundColor(mapStyle == "yandex" ? IntraColors.textPrimary : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(mapStyle == "yandex" ? IntraColors.brandPrimary : Color.clear, lineWidth: mapStyle == "yandex" ? 1.5 : 0)
                )
            Button("Открытая карта") { mapStyle = "osm" }
                .font(.caption2.bold())
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(mapStyle == "osm" ? IntraColors.brandPrimary.opacity(0.14) : Color.clear)
                .foregroundColor(mapStyle == "osm" ? IntraColors.textPrimary : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(mapStyle == "osm" ? IntraColors.brandPrimary : Color.clear, lineWidth: mapStyle == "osm" ? 1.5 : 0)
                )
        }
        .padding(2)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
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

    private func chipPill(_ label: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.caption2.bold())
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
                .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(active ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(active ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: active ? 1.5 : 1)
                )
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Actions

    private func refreshActiveTab() async {
        switch selectedTab {
        case .live: await loadLive(silent: false)
        case .geoHistory: await loadGeoHistory()
        case .adminLogs: if isAdmin { await loadAdminLogs() }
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
