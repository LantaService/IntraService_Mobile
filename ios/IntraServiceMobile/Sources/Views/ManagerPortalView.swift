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

struct ManagerPortalView: View {
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService

    @State private var selectedTab: IosManagerTab = .live
    @State private var mapStyle: String = "yandex"
    @State private var isSheetExpanded: Bool = false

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
    @State private var geoPlayIndex: Int = 0
    @State private var isGeoFiltersExpanded: Bool = false
    @State private var isGeoLoading: Bool = false

    @State private var adminLogs: [AdminDiagnosticLog] = []
    @State private var logFilterLogin: String = ""
    @State private var logFilterLevel: String = ""
    @State private var logFilterSearch: String = ""
    @State private var isLogsLoading: Bool = false
    @State private var expandedLogId: Int64?
    @State private var csvShareURL: URL?
    @State private var showCsvShareSheet: Bool = false

    @State private var showLogoutConfirm: Bool = false
    @State private var switchErrorText: String?

    private let pollTimer = Timer.publish(every: 15, on: .main, in: .common).autoconnect()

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
        if teamPrefs.filterConfigured && activeScope != .all {
            return engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
        }
        return engineers
    }

    private var filteredEngineers: [ManagerLiveEngineer] {
        let q = liveSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let base: [ManagerLiveEngineer]
        if isSelectMode || activeScope == .all {
            base = engineers
        } else if activeScope == .mine {
            if !teamPrefs.filterConfigured && teamPrefs.selectedLogins.isEmpty {
                base = engineers
            } else {
                base = engineers.filter { teamPrefs.selectedLogins.contains($0.login.lowercased()) }
            }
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
        .onReceive(pollTimer) { _ in
            if selectedTab == .live {
                Task { await loadLive(silent: true) }
            }
        }
        .onChange(of: selectedTab) { _ in
            Task { await refreshActiveTab() }
        }
        .alert("Выйти из аккаунта?", isPresented: $showLogoutConfirm) {
            Button("Выйти", role: .destructive) { repository.logoutImmediate() }
            Button("Отмена", role: .cancel) {}
        }
        .sheet(isPresented: $showCsvShareSheet) {
            if let url = csvShareURL {
                ManagerActivityShareSheet(items: [url])
            }
        }
    }

    private var headerBar: some View {
        let onlineCount = engineers.filter(\.online).count
        let overdueTotal = engineers.reduce(0) { $0 + $1.overdueCount }
        return HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Отдел менеджера")
                    .font(.headline)
                    .foregroundColor(.white)
                Text(session?.displayName ?? session?.login ?? "Менеджер")
                    .font(.caption)
                    .foregroundColor(.white.opacity(0.9))
                    .lineLimit(1)
                HStack(spacing: 6) {
                    miniHeaderPill("Онлайн: \(onlineCount) / \(engineers.count)", bg: Color.white.opacity(0.2))
                    if overdueTotal > 0 {
                        miniHeaderPill("Просрочено: \(overdueTotal)", bg: IntraColors.errorRed.opacity(0.88))
                    }
                    if !lastUpdatedText.isEmpty {
                        miniHeaderPill(lastUpdatedText, bg: Color.white.opacity(0.16))
                    }
                }
            }
            Spacer()
            if repository.currentSession?.isManagerRole == true {
                Button {
                    Task { await handleSwitchToEngineer() }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "wrench.and.screwdriver.fill").font(.caption2)
                        Text("Режим инженера").font(.caption2.bold()).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 6)
                    .background(Color.white.opacity(0.22))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            }
            Button {
                Task { await refreshActiveTab() }
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.body.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(width: 34, height: 34)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
            Button {
                showLogoutConfirm = true
            } label: {
                Image(systemName: "rectangle.portrait.and.arrow.right")
                    .font(.body.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(width: 34, height: 34)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(IntraColors.headerGradient.ignoresSafeArea(edges: .top))
    }

    private var bottomTabBar: some View {
        HStack(spacing: 4) {
            navTabButton(tab: .live, icon: "map.fill", label: "Карта")
            navTabButton(tab: .geoHistory, icon: "clock.arrow.circlepath", label: "История GPS")
            if isAdmin {
                navTabButton(tab: .adminLogs, icon: "terminal.fill", label: "Логи")
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .background(Color.white)
        .overlay(Divider(), alignment: .top)
    }

    private func navTabButton(tab: IosManagerTab, icon: String, label: String) -> some View {
        let active = selectedTab == tab
        return Button {
            selectedTab = tab
        } label: {
            VStack(spacing: 3) {
                Image(systemName: icon).font(.system(size: 18, weight: .semibold))
                Text(label).font(.caption2.weight(.semibold))
            }
            .foregroundColor(active ? IntraColors.brandPrimary : IntraColors.textSecondary)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background(active ? IntraColors.skyTint : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }

    private var liveTabBody: some View {
        let list = filteredEngineers
        let selectedEng: ManagerLiveEngineer? = isSelectMode ? nil : selectedEngineerLogin.flatMap { sel in engineers.first(where: { $0.login == sel }) }
        let statusBase = mapBaseEngineers
        return GeometryReader { geo in
            VStack(spacing: 0) {
                VStack(spacing: 6) {
                    HStack(spacing: 8) {
                        HStack(spacing: 6) {
                            Image(systemName: "magnifyingglass").foregroundColor(IntraColors.textTertiary)
                            TextField("ФИО, логин, отдел, адрес...", text: $liveSearch)
                                .textInputAutocapitalization(.never)
                                .font(.subheadline)
                            if !liveSearch.isEmpty {
                                Button { liveSearch = "" } label: {
                                    Image(systemName: "xmark.circle.fill").foregroundColor(IntraColors.textTertiary)
                                }
                            }
                        }
                        .padding(.horizontal, 10)
                        .frame(height: 36)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 10))

                        mapStyleToggle
                    }
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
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
                .padding(.vertical, 8)
                .background(Color.white)

                IosLeafletLiveMapView(
                    engineers: mapEngineers,
                    selectedLogin: selectedEngineerLogin ?? "",
                    mapStyle: mapStyle,
                    onSelectEngineer: { login in
                        isSelectMode = false
                        selectedEngineerLogin = login
                    }
                )
                .frame(height: max(130, geo.size.height * ((isSheetExpanded || isSelectMode) ? 0.22 : 0.38)))

                VStack(spacing: 0) {
                    Button {
                        withAnimation(.easeInOut(duration: 0.2)) { isSheetExpanded.toggle() }
                    } label: {
                        VStack(spacing: 5) {
                            Capsule()
                                .fill(Color.gray.opacity(0.35))
                                .frame(width: 38, height: 4)
                            HStack {
                                Text(selectedEng.map { $0.fio.isEmpty ? $0.login : $0.fio } ?? (isSelectMode ? "Выбор своих (\(draftSelectedLogins.count))" : "Инженеры (\(list.count))"))
                                    .font(.subheadline.bold())
                                    .foregroundColor(IntraColors.textPrimary)
                                Spacer()
                                Text(isSheetExpanded ? "Свернуть" : "Развернуть")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(IntraColors.brandPrimary)
                            }
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                    }
                    .buttonStyle(.plain)

                    if selectedEng == nil {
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
                            .padding(20)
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
                            .padding(10)
                        }
                        if isSelectMode {
                            teamSelectFooter
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color.white)
            }
        }
    }

    private var teamFilterToolbar: some View {
        VStack(spacing: 6) {
            HStack(spacing: 6) {
                scopeTabButton(.mine, title: "Мои (\(myEngineersCount))")
                scopeTabButton(.hidden, title: "Скрытые (\(hiddenEngineersCount))")
                scopeTabButton(.all, title: "Все (\(engineers.count))")
            }
            HStack(spacing: 8) {
                Button {
                    if !isSelectMode {
                        draftSelectedLogins = teamPrefs.selectedLogins
                        isSelectMode = true
                        isSheetExpanded = true
                    } else {
                        isSelectMode = false
                    }
                } label: {
                    Text(isSelectMode ? "Отмена выбора" : "Отметить своих")
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                        .background(isSelectMode ? IntraColors.brandPrimary : IntraColors.skyTint)
                        .foregroundColor(isSelectMode ? .white : IntraColors.brandPrimary)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)

                if canSyncDirectory {
                    Button {
                        Task { await syncDirectoryNow() }
                    } label: {
                        Text(isSyncingDir ? "Синхр..." : "Из Интры")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(Color.white)
                            .foregroundColor(IntraColors.textSecondary)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(IntraColors.subtleBorder))
                    }
                    .buttonStyle(.plain)
                    .disabled(isSyncingDir)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.bottom, 8)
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
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
                .background(active ? IntraColors.brandPrimary : IntraColors.surfaceMuted)
                .foregroundColor(active ? .white : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 8))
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
                        .font(.subheadline.bold())
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(1)
                    Text("\(eng.login)\(eng.department.isEmpty ? "" : " - \(eng.department)")")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                        .lineLimit(1)
                }
                Spacer()
            }
            .padding(10)
            .background(checked ? IntraColors.skyTint : Color.white)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(checked ? IntraColors.brandPrimary : IntraColors.subtleBorder))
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
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 9)
                    .background(draftSelectedLogins.isEmpty ? Color.gray.opacity(0.4) : IntraColors.brandPrimary)
                    .foregroundColor(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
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
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .background(IntraColors.surfaceMuted)
                .foregroundColor(IntraColors.textPrimary)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .disabled(isSavingPrefs)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(Color.white)
        .overlay(Divider(), alignment: .top)
    }

    private func engineerCard(_ eng: ManagerLiveEngineer) -> some View {
        let canon = eng.login.lowercased()
        let isMine = teamPrefs.selectedLogins.contains(canon)
        return VStack(alignment: .leading, spacing: 5) {
            HStack(alignment: .top) {
                Circle()
                    .fill(eng.online ? Color.green : Color.gray.opacity(0.6))
                    .frame(width: 9, height: 9)
                    .padding(.top, 5)
                VStack(alignment: .leading, spacing: 1) {
                    Text(eng.fio.isEmpty ? eng.login : eng.fio)
                        .font(.subheadline.bold())
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(1)
                    Text("\(eng.login)\(!eng.department.isEmpty ? " - \(eng.department)" : (eng.platform.isEmpty ? "" : " - \(eng.platform)"))")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                        .lineLimit(1)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 3) {
                    if !isMine {
                        Button {
                            Task { await saveTeamPrefs(filterConfigured: true, addLogins: [canon]) }
                        } label: {
                            Text("+ Добавить")
                                .font(.caption2.bold())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(IntraColors.emeraldTint)
                                .foregroundColor(IntraColors.emeraldDeep)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    } else if teamPrefs.filterConfigured {
                        Button {
                            Task { await saveTeamPrefs(filterConfigured: true, removeLogins: [canon]) }
                        } label: {
                            Text("Скрыть")
                                .font(.caption2.bold())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(IntraColors.surfaceMuted)
                                .foregroundColor(IntraColors.textSecondary)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                    Text(eng.lastGeoText.isEmpty ? "Нет GPS" : eng.lastGeoText)
                        .font(.caption2.weight(.semibold))
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            Text(eng.lastAddress.isEmpty ? "GPS ещё не передавался" : eng.lastAddress)
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)
                .lineLimit(2)
            HStack(spacing: 6) {
                IntraPill(text: "В работе: \(eng.inWorkCount)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                if eng.overdueCount > 0 {
                    IntraPill(text: "Просрочено: \(eng.overdueCount)", fg: IntraColors.errorRed, bg: IntraColors.errorTint)
                }
                IntraPill(text: "Выполнено: \(eng.completedCount)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntraColors.subtleBorder))
        .contentShape(Rectangle())
        .onTapGesture {
            selectedEngineerLogin = eng.login
        }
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
                .clipShape(RoundedRectangle(cornerRadius: 12))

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
                        .background(t.isOverdue ? IntraColors.errorTint.opacity(0.45) : Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(t.isOverdue ? IntraColors.errorRed.opacity(0.45) : IntraColors.subtleBorder))
                    }
                }
            }
            .padding(12)
        }
    }

    private var geoHistoryTabBody: some View {
        let chronological = Array(geoPoints.reversed())
        let safeIdx = chronological.isEmpty ? 0 : min(max(0, geoPlayIndex), chronological.count - 1)
        let activePt = chronological.isEmpty ? nil : chronological[safeIdx]
        let todayStr = Self.formatRuDate(Date())
        let yestStr = Self.formatRuDate(Date(timeIntervalSinceNow: -86400))

        let selLabel: String = {
            if let e = engineers.first(where: { $0.login == geoFilterLogin }) {
                return e.fio.isEmpty ? e.login : e.fio
            }
            return "Все инженеры"
        }()
        let dateLabel = geoFilterDate.isEmpty ? "Все даты" : geoFilterDate

        return ScrollView {
            VStack(spacing: 10) {
                VStack(spacing: 8) {
                    Button {
                        withAnimation(.easeInOut(duration: 0.18)) {
                            isGeoFiltersExpanded.toggle()
                        }
                    } label: {
                        HStack {
                            Text("Фильтр: \(selLabel) - \(dateLabel)")
                                .font(.caption.weight(.semibold))
                                .foregroundColor(IntraColors.textPrimary)
                                .lineLimit(1)
                            Spacer()
                            Text(isGeoFiltersExpanded ? "Скрыть" : "Изменить")
                                .font(.caption.bold())
                                .foregroundColor(IntraColors.brandPrimary)
                        }
                    }
                    if isGeoFiltersExpanded {
                        HStack {
                            Picker("Инженер", selection: $geoFilterLogin) {
                                Text("Все инженеры").tag("")
                                ForEach(engineers) { e in
                                    Text("\(e.fio.isEmpty ? e.login : e.fio) (\(e.login))").tag(e.login)
                                }
                            }
                            .pickerStyle(.menu)
                            .onChange(of: geoFilterLogin) { _ in Task { await loadGeoHistory() } }
                            Spacer()
                            mapStyleToggle
                        }
                        HStack(spacing: 6) {
                            chipPill("Сегодня", active: geoFilterDate == todayStr) {
                                geoFilterDate = todayStr
                                Task { await loadGeoHistory() }
                            }
                            chipPill("Вчера", active: geoFilterDate == yestStr) {
                                geoFilterDate = yestStr
                                Task { await loadGeoHistory() }
                            }
                            chipPill("Все даты", active: geoFilterDate.isEmpty) {
                                geoFilterDate = ""
                                Task { await loadGeoHistory() }
                            }
                            Spacer()
                        }
                    }
                }
                .padding(10)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 14))

                IosLeafletHistoryMapView(
                    points: chronological,
                    activeIndex: safeIdx,
                    mapStyle: mapStyle,
                    onSelectPoint: { idx in geoPlayIndex = idx }
                )
                .frame(height: 320)
                .clipShape(RoundedRectangle(cornerRadius: 14))

                if !chronological.isEmpty {
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Text("Точка \(safeIdx + 1) из \(chronological.count)").font(.caption.bold())
                            Spacer()
                            Text(activePt?.createdText ?? "").font(.caption.bold()).foregroundColor(IntraColors.brandPrimary)
                        }
                        if chronological.count > 1 {
                            Slider(
                                value: Binding(
                                    get: { Double(safeIdx) },
                                    set: { geoPlayIndex = Int($0.rounded()) }
                                ),
                                in: 0...Double(chronological.count - 1),
                                step: 1
                            )
                        }
                        if let pt = activePt {
                            Text("\(pt.fio.isEmpty ? pt.login : pt.fio) - \(pt.eventType.isEmpty ? "GPS" : pt.eventType)")
                                .font(.caption.weight(.semibold))
                            Text(pt.address.isEmpty ? String(format: "%.5f, %.5f", pt.lat, pt.lon) : pt.address)
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                    }
                    .padding(10)
                    .background(Color.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                }

                if isGeoLoading && geoPoints.isEmpty {
                    ProgressView("Загрузка маршрута...").padding(20)
                } else if geoPoints.isEmpty {
                    Text("Точек геолокации за выбранный период не найдено.")
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                        .padding(16)
                } else {
                    LazyVStack(spacing: 8) {
                        ForEach(Array(geoPoints.enumerated()), id: \.offset) { idx, pt in
                            let chronoIdx = chronological.count - 1 - idx
                            let isCur = chronoIdx == safeIdx
                            Button {
                                geoPlayIndex = chronoIdx
                            } label: {
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack {
                                        Text(pt.createdText).font(.caption.bold()).foregroundColor(IntraColors.brandPrimary)
                                        Spacer()
                                        Text(pt.eventType.isEmpty ? "GPS" : pt.eventType).font(.caption2).foregroundColor(IntraColors.textSecondary)
                                    }
                                    Text(pt.fio.isEmpty ? pt.login : pt.fio).font(.caption.weight(.semibold)).foregroundColor(IntraColors.textPrimary)
                                    Text(pt.address.isEmpty ? String(format: "%.5f, %.5f", pt.lat, pt.lon) : pt.address)
                                        .font(.caption)
                                        .foregroundColor(IntraColors.textSecondary)
                                }
                                .padding(10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(isCur ? IntraColors.skyTint : Color.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                                .overlay(RoundedRectangle(cornerRadius: 12).stroke(isCur ? IntraColors.brandPrimary : IntraColors.subtleBorder))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(12)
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
                        chipPill("ERROR", active: logFilterLevel == "error") { logFilterLevel = "error"; Task { await loadAdminLogs() } }
                        chipPill("WARN", active: logFilterLevel == "warn") { logFilterLevel = "warn"; Task { await loadAdminLogs() } }
                        chipPill("INFO", active: logFilterLevel == "info") { logFilterLevel = "info"; Task { await loadAdminLogs() } }
                        Spacer()
                    }
                    HStack(spacing: 8) {
                        TextField("Поиск (TIMEOUT, HTTP 400...)", text: $logFilterSearch)
                            .textFieldStyle(.roundedBorder)
                            .textInputAutocapitalization(.never)
                        Button("Найти") { Task { await loadAdminLogs() } }
                            .buttonStyle(.bordered)
                    }
                }
                .padding(10)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 14))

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
                                        miniHeaderPill(lvl.uppercased(), bg: accent)
                                        Text(row.eventType).font(.caption.bold()).foregroundColor(IntraColors.textPrimary)
                                        Spacer()
                                        Text(row.createdText).font(.caption2).foregroundColor(IntraColors.textTertiary)
                                    }
                                    Text("\(row.fio.isEmpty ? row.login : row.fio) (\(row.login)) - \(row.platform) \(row.appVersion)")
                                        .font(.caption2)
                                        .foregroundColor(IntraColors.textSecondary)
                                    Text(row.message)
                                        .font(.caption)
                                        .foregroundColor(IntraColors.textPrimary)
                                    if expanded {
                                        Text(row.detailsJson)
                                            .font(.system(size: 10, design: .monospaced))
                                            .foregroundColor(.white)
                                            .padding(8)
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                            .background(Color(red: 0.06, green: 0.09, blue: 0.16))
                                            .clipShape(RoundedRectangle(cornerRadius: 8))
                                    }
                                }
                                .padding(10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                                .overlay(RoundedRectangle(cornerRadius: 12).stroke(accent.opacity(0.35)))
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
                .background(mapStyle == "yandex" ? IntraColors.brandPrimary : Color.clear)
                .foregroundColor(mapStyle == "yandex" ? .white : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 7))
            Button("OSM") { mapStyle = "osm" }
                .font(.caption2.bold())
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(mapStyle == "osm" ? IntraColors.brandPrimary : Color.clear)
                .foregroundColor(mapStyle == "osm" ? .white : IntraColors.textSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 7))
        }
        .padding(2)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 9))
    }

    private func miniHeaderPill(_ text: String, bg: Color) -> some View {
        Text(text)
            .font(.system(size: 10, weight: .semibold))
            .foregroundColor(.white)
            .padding(.horizontal, 7)
            .padding(.vertical, 2)
            .background(bg)
            .clipShape(Capsule())
    }

    private func chipPill(_ label: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.caption2.weight(.semibold))
                .foregroundColor(active ? .white : IntraColors.textSecondary)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(active ? IntraColors.brandPrimary : IntraColors.surfaceMuted)
                .clipShape(Capsule())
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
            if !silent { errorMessage = error.localizedDescription }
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
            errorMessage = error.localizedDescription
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
            errorMessage = error.localizedDescription
        }
    }

    private func loadGeoHistory() async {
        guard !portalBaseUrl.isEmpty, !portalToken.isEmpty else { return }
        isGeoLoading = true
        errorMessage = nil
        do {
            let list = try await repository.portalClient.fetchGeoHistory(
                baseUrl: portalBaseUrl,
                token: portalToken,
                login: geoFilterLogin,
                date: geoFilterDate
            )
            geoPoints = list
            geoPlayIndex = list.isEmpty ? 0 : list.count - 1
            isGeoLoading = false
        } catch ManagerPortalError.unauthorized {
            isGeoLoading = false
            repository.forceLogout(reason: "Сессия менеджера истекла. Войдите повторно.")
        } catch {
            isGeoLoading = false
            errorMessage = error.localizedDescription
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
                level: logFilterLevel
            )
            adminLogs = list
            isLogsLoading = false
        } catch ManagerPortalError.unauthorized {
            isLogsLoading = false
            repository.forceLogout(reason: "Сессия истекла. Войдите повторно.")
        } catch {
            isLogsLoading = false
            errorMessage = error.localizedDescription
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
                level: logFilterLevel
            )
            csvShareURL = url
            showCsvShareSheet = true
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func handleSwitchToEngineer() async {
        if locationService.accessStatus == .notDetermined {
            locationService.requestAuthorization()
        }
        do {
            try await repository.switchAdminWorkspaceMode(toEngineer: true)
        } catch {
            switchErrorText = error.localizedDescription
        }
    }

    private static func formatRuDate(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "dd.MM.yyyy"
        return f.string(from: date)
    }

    private static func formatTimeHms(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return f.string(from: date)
    }
}

private struct ManagerActivityShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

private struct IosLeafletLiveMapView: UIViewRepresentable {
    let engineers: [ManagerLiveEngineer]
    let selectedLogin: String
    let mapStyle: String
    let onSelectEngineer: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onSelectEngineer: onSelectEngineer) }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(context.coordinator, name: "mapBridge")
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.navigationDelegate = context.coordinator
        wv.isOpaque = false
        wv.backgroundColor = .clear
        if let mapUrl = Bundle.main.url(forResource: "map", withExtension: "html", subdirectory: "manager_map") {
            wv.loadFileURL(mapUrl, allowingReadAccessTo: mapUrl.deletingLastPathComponent())
        }
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        context.coordinator.onSelectEngineer = onSelectEngineer
        let encoder = JSONEncoder()
        let engJson = (try? encoder.encode(engineers)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
        let selJson = (try? encoder.encode(selectedLogin)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"\""
        let styleJson = (try? encoder.encode(mapStyle)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"yandex\""
        let js = "window.renderLiveMap && window.renderLiveMap(\(engJson), \(selJson), \(styleJson));"
        context.coordinator.pendingJs = js
        if context.coordinator.pageLoaded {
            uiView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var onSelectEngineer: (String) -> Void
        var pageLoaded = false
        var pendingJs: String?

        init(onSelectEngineer: @escaping (String) -> Void) {
            self.onSelectEngineer = onSelectEngineer
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            pageLoaded = true
            if let js = pendingJs {
                webView.evaluateJavaScript(js, completionHandler: nil)
            }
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
        cfg.userContentController.add(context.coordinator, name: "mapBridge")
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.navigationDelegate = context.coordinator
        wv.isOpaque = false
        wv.backgroundColor = .clear
        if let mapUrl = Bundle.main.url(forResource: "map", withExtension: "html", subdirectory: "manager_map") {
            wv.loadFileURL(mapUrl, allowingReadAccessTo: mapUrl.deletingLastPathComponent())
        }
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        context.coordinator.onSelectPoint = onSelectPoint
        let encoder = JSONEncoder()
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

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if let dict = message.body as? [String: Any],
               (dict["type"] as? String) == "selectPoint",
               let idx = dict["index"] as? Int {
                DispatchQueue.main.async { self.onSelectPoint(idx) }
            }
        }
    }
}
