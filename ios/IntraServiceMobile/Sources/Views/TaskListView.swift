import SwiftUI

struct TaskListView: View {
    @ObservedObject var repository: IntraRepository
    @ObservedObject var locationService: LocationService
    @ObservedObject private var notificationManager = NotificationManager.shared
    @Environment(\.scenePhase) private var scenePhase

    @State private var selectedTab: TicketTab = .inWork
    @State private var searchQuery: String = ""
    @State private var searchScopedToTab: Bool = false
    @State private var isLoading: Bool = false
    @State private var errorMessage: String?
    @State private var showVpnHint: Bool = false
    @State private var showLogoutConfirm = false
    @State private var showPrivacySheet = false
    @State private var selectedTaskId: Int?

    private let autoRefreshTimer = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    private var filteredTickets: (counts: [TicketTab: Int], selectedTabMatchCount: Int, totalSearchMatches: Int, visible: [TicketItem]) {
        let allowed = repository.currentSession?.isManagerRole == true ? TicketTab.allCases : Self.visibleEngineerTabs
        return IntraCustomFieldsLogic.computeUnifiedBucketsAndSearch(
            buckets: repository.bucketTickets,
            selectedTab: selectedTab,
            searchQuery: searchQuery,
            searchScopedToTab: searchScopedToTab,
            allowedTabs: allowed
        )
    }

    var body: some View {
        let stats = filteredTickets
        return NavigationStack {
            VStack(spacing: 0) {
                headerBanner
                controlsSection(stats: stats)
                listBody(stats: stats)
            }
            .background(IntraColors.backgroundIce.ignoresSafeArea())
            .navigationDestination(isPresented: Binding(
                get: { selectedTaskId != nil },
                set: { presented in if !presented { selectedTaskId = nil } }
            )) {
                if let taskId = selectedTaskId {
                    TaskDetailView(
                        taskId: taskId,
                        repository: repository,
                        locationService: locationService,
                        onSavedSwitchToCompleted: { movedToRepaired in
                            if movedToRepaired {
                                selectedTab = .completed
                            }
                            refresh()
                        }
                    )
                }
            }
            .alert("Выйти из аккаунта?", isPresented: $showLogoutConfirm) {
                Button("Выйти", role: .destructive) { repository.logoutImmediate() }
                Button("Отмена", role: .cancel) {}
            }
            .task {
                if let deepLinkId = notificationManager.pendingOpenTaskId {
                    selectedTaskId = deepLinkId
                    notificationManager.pendingOpenTaskId = nil
                }
                if repository.tickets.isEmpty || repository.lastUpdatedTime.isEmpty {
                    await reloadAsync()
                }
            }
            .sheet(isPresented: $showPrivacySheet) {
                PrivacyAndAboutSheet(repository: repository)
            }
            .onChange(of: notificationManager.pendingOpenTaskId) { newId in
                if let newId {
                    selectedTaskId = newId
                    notificationManager.pendingOpenTaskId = nil
                }
            }
            .onReceive(autoRefreshTimer) { _ in
                if !isLoading && scenePhase == .active && selectedTaskId == nil {
                    Task { await reloadAsync() }
                }
            }
        }
    }

    private var headerBanner: some View {
        let user = repository.currentSession
        return HStack(alignment: .center, spacing: 7) {
            Circle()
                .fill(Color.white.opacity(0.22))
                .frame(width: 36, height: 36)
                .overlay(Text(initials(user?.displayName)).font(.caption.bold()).foregroundColor(.white))
                .overlay(
                    Circle()
                        .fill(Color.green)
                        .frame(width: 9, height: 9)
                        .overlay(Circle().stroke(IntraColors.brandBlueDeep, lineWidth: 1.5)),
                    alignment: .bottomTrailing
                )

            VStack(alignment: .leading, spacing: 1) {
                Text(user?.displayName ?? "Инженер")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.white)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
                Text(user?.position ?? user?.login ?? "")
                    .font(.caption2)
                    .foregroundColor(.white.opacity(0.9))
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            if user?.isManagerRole == true {
                VStack(spacing: 3) {
                    HStack(spacing: 3) {
                        Image(systemName: "location.fill").font(.caption2)
                        Text("GPS").font(.caption2.bold())
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2.5)
                    .background(locationService.accessStatus == .ready ? Color.green.opacity(0.35) : IntraColors.warningAmber.opacity(0.6))
                    .clipShape(Capsule())
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("Статус геолокации")
                    .accessibilityValue(locationService.accessStatus == .ready ? "Включена" : "Отключена")

                    Button {
                        Task {
                            try? await repository.switchAdminWorkspaceMode(toEngineer: false)
                        }
                    } label: {
                        HStack(spacing: 3) {
                            Image(systemName: "map.fill").font(.caption2)
                            Text("Менеджер").font(.caption2.bold())
                        }
                        .foregroundColor(.white)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 4)
                        .background(Color.white.opacity(0.22))
                        .clipShape(RoundedRectangle(cornerRadius: 9))
                    }
                    .accessibilityLabel("Перейти в Отдел менеджера")
                }
            } else {
                HStack(spacing: 3) {
                    Image(systemName: "location.fill").font(.caption2)
                    Text("GPS").font(.caption2.bold())
                }
                .foregroundColor(.white)
                .padding(.horizontal, 7)
                .padding(.vertical, 4)
                .background(locationService.accessStatus == .ready ? Color.green.opacity(0.35) : IntraColors.warningAmber.opacity(0.6))
                .clipShape(Capsule())
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Статус геолокации")
                .accessibilityValue(locationService.accessStatus == .ready ? "Включена" : "Отключена")
            }

            Button {
                showPrivacySheet = true
            } label: {
                Image(systemName: "info.circle")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(minWidth: 32, minHeight: 32)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 9))
            }
            .accessibilityLabel("Сведения о приложении, тема и политика 152-ФЗ")

            Button {
                refresh()
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(minWidth: 32, minHeight: 32)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 9))
            }
            .accessibilityLabel("Обновить список заявок")

            Button {
                showLogoutConfirm = true
            } label: {
                Image(systemName: "rectangle.portrait.and.arrow.right")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.white)
                    .frame(minWidth: 32, minHeight: 32)
                    .background(Color.white.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 9))
            }
            .accessibilityLabel("Выйти из аккаунта")
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(IntraColors.headerGradient.ignoresSafeArea(edges: .top))
    }

    private func controlsSection(stats: (counts: [TicketTab: Int], selectedTabMatchCount: Int, totalSearchMatches: Int, visible: [TicketItem])) -> some View {
        let hasSearch = !searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let showAllManagerTabs = repository.currentSession?.isManagerRole == true
        return VStack(spacing: 7) {
            HStack {
                Image(systemName: "magnifyingglass").foregroundColor(IntraColors.textTertiary)
                TextField("Поиск по заявкам...", text: $searchQuery)
                    .textInputAutocapitalization(.never)
                if !searchQuery.isEmpty {
                    Button {
                        searchQuery = ""
                        searchScopedToTab = false
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(IntraColors.textTertiary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Очистить поиск")
                }
            }
            .onChange(of: searchQuery) { _ in
                searchScopedToTab = false
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .frame(minHeight: 38)
            .background(IntraColors.surfaceMuted)
            .clipShape(RoundedRectangle(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).stroke(IntraColors.subtleBorder))

            VStack(spacing: 4) {
                HStack(spacing: 4) {
                    ForEach(Self.visibleEngineerTabs) { tab in
                        tabButton(tab: tab, count: stats.counts[tab] ?? 0)
                    }
                }
                if showAllManagerTabs {
                    HStack(spacing: 4) {
                        ForEach(Self.managerExtraTabs) { tab in
                            tabButton(tab: tab, count: stats.counts[tab] ?? 0)
                        }
                    }
                }
            }
            .padding(3)
            .background(IntraColors.backgroundIce)
            .clipShape(RoundedRectangle(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).stroke(IntraColors.subtleBorder))
            .frame(maxWidth: 420)
            .frame(maxWidth: .infinity, alignment: .center)

            if hasSearch {
                HStack(spacing: 8) {
                    Text(searchScopedToTab
                        ? "Раздел «\(selectedTab.label)»: найдено \(stats.selectedTabMatchCount)"
                        : "Поиск по всем разделам: найдено \(stats.totalSearchMatches)")
                        .font(.caption.weight(.semibold))
                        .foregroundColor(IntraColors.brandBlueDeep)
                    Spacer()
                    if searchScopedToTab && stats.totalSearchMatches > stats.selectedTabMatchCount {
                        Button("Показать все (\(stats.totalSearchMatches))") {
                            searchScopedToTab = false
                        }
                        .font(.caption.bold())
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(IntraColors.skyTint)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }

            HStack {
                Text(selectedTab.label).fontWeight(.bold).foregroundColor(IntraColors.textPrimary)
                Spacer()
                Text(isLoading ? "Синхронизация..." : (repository.lastUpdatedTime.isEmpty ? "Ожидание..." : "Обновлено: \(repository.lastUpdatedTime)"))
            }
            .font(.caption2)
            .foregroundColor(IntraColors.textTertiary)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(IntraColors.surfaceWhite)
        .overlay(Divider(), alignment: .bottom)
    }

    private static let visibleEngineerTabs: [TicketTab] = [.inWork, .completed, .requiresDocument]
    private static let managerExtraTabs: [TicketTab] = [.observer, .closed, .rejected]

    private static func formatCountSpaced(_ value: Int) -> String {
        let s = String(max(0, value))
        guard s.count > 3 else { return s }
        var out = ""
        let chars = Array(s)
        for (idx, ch) in chars.enumerated() {
            if idx > 0 && (chars.count - idx) % 3 == 0 {
                out.append("\u{00A0}")
            }
            out.append(ch)
        }
        return out
    }

    private func tabAccentColor(_ tab: TicketTab) -> Color {
        switch tab {
        case .inWork: return IntraColors.brandPrimary
        case .completed: return Color(hex: 0x15803D)
        case .requiresDocument: return Color(hex: 0xB45309)
        case .observer: return Color(hex: 0x4F46E5)
        case .closed: return Color(red: 0.28, green: 0.33, blue: 0.41)
        case .rejected: return IntraColors.errorRed
        }
    }

    private func tabInactiveIconColor(_ tab: TicketTab) -> Color {
        switch tab {
        case .inWork: return IntraColors.brandPrimary
        case .completed: return Color(hex: 0x16A34A)
        case .requiresDocument: return Color(hex: 0xD97706)
        case .observer: return Color(hex: 0x6366F1)
        case .closed: return Color(red: 0.39, green: 0.45, blue: 0.55)
        case .rejected: return Color(hex: 0xEF4444)
        }
    }

    private func tabIconName(_ tab: TicketTab) -> String {
        switch tab {
        case .inWork: return "wrench.and.screwdriver.fill"
        case .completed: return "checkmark.circle.fill"
        case .requiresDocument: return "doc.badge.ellipsis"
        case .observer: return "eye.fill"
        case .closed: return "archivebox.fill"
        case .rejected: return "xmark.circle.fill"
        }
    }

    private func tabButton(tab: TicketTab, count: Int) -> some View {
        let active = selectedTab == tab
        let accent = tabAccentColor(tab)
        let formatted = Self.formatCountSpaced(count)
        return Button {
            selectedTab = tab
            if !searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                searchScopedToTab = true
            }
        } label: {
            HStack(spacing: 4) {
                Image(systemName: tabIconName(tab))
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(active ? .white : tabInactiveIconColor(tab))
                Text(formatted)
                    .font(.footnote.weight(.bold).monospacedDigit())
                    .foregroundColor(active ? .white : IntraColors.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .padding(.horizontal, 4)
            .padding(.vertical, 5)
            .frame(maxWidth: .infinity, minHeight: 34)
            .background(active ? accent : IntraColors.surfaceWhite)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(active ? accent : IntraColors.subtleBorder, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(tab.label): \(formatted)")
    }

    private func listBody(stats: (counts: [TicketTab: Int], selectedTabMatchCount: Int, totalSearchMatches: Int, visible: [TicketItem])) -> some View {
        let outboxMap = Dictionary(uniqueKeysWithValues: repository.outboxEntries.map { ($0.taskId, $0) })

        return ScrollView {
            LazyVStack(spacing: 10) {
                if repository.currentSession?.isManagerRole != true &&
                    locationService.accessStatus != .ready &&
                    locationService.accessStatus != .notDetermined {
                    HStack(spacing: 8) {
                        Image(systemName: "location.slash.fill")
                            .font(.subheadline)
                            .foregroundColor(IntraColors.warningAmber)
                        Text("Геолокация отключена - режим просмотра. Для отправки ремонта или СПВ включите GPS.")
                            .font(.caption.weight(.medium))
                            .foregroundColor(IntraColors.textPrimary)
                        Spacer()
                        Button("Настройки") {
                            if let url = URL(string: UIApplication.openSettingsURLString) {
                                UIApplication.shared.open(url)
                            }
                        }
                        .font(.caption.bold())
                        .buttonStyle(.borderedProminent)
                        .tint(IntraColors.warningAmber)
                    }
                    .padding(10)
                    .background(IntraColors.warningTint)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                if !notificationManager.isAuthorized {
                    HStack(spacing: 8) {
                        Image(systemName: "bell.slash.fill")
                            .font(.subheadline)
                            .foregroundColor(IntraColors.warningAmber)
                        Text("Уведомления о заявках и сроках отключены")
                            .font(.caption.weight(.medium))
                            .foregroundColor(IntraColors.textPrimary)
                        Spacer()
                        Button("Включить") {
                            Task {
                                await notificationManager.requestOrOpenSettings()
                                if let uid = repository.currentSession?.userId, notificationManager.isAuthorized {
                                    await notificationManager.processTicketsAndSchedule(userId: uid, tickets: repository.tickets)
                                }
                            }
                        }
                        .font(.caption.bold())
                        .buttonStyle(.borderedProminent)
                        .tint(IntraColors.warningAmber)
                    }
                    .padding(10)
                    .background(IntraColors.warningTint)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                if !repository.outboxEntries.isEmpty {
                    HStack {
                        Text("Ожидают отправки в Интру: \(repository.outboxEntries.count)")
                            .font(.footnote.bold())
                        Spacer()
                        Button(repository.isSyncingOutbox ? "Отправка..." : "Отправить") {
                            Task { await repository.syncPendingOutboxNow(includePermanentFailures: true) }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(IntraColors.warningAmber)
                        .disabled(repository.isSyncingOutbox)
                    }
                    .padding(12)
                    .background(IntraColors.warningTint)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                }

                if let errorMessage {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(errorMessage).font(.footnote).foregroundColor(IntraColors.errorRed)
                            Spacer()
                            Button("Повторить") { refresh() }.font(.footnote.bold())
                        }
                        if showVpnHint {
                            Button("Скопировать \(IntraConfig.serverDisplayHost) для исключений VPN") {
                                UIPasteboard.general.string = IntraConfig.serverDisplayHost
                            }
                            .font(.caption.bold())
                            .buttonStyle(.bordered)
                        }
                    }
                    .padding(12)
                    .background(IntraColors.errorTint)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                }

                if stats.visible.isEmpty {
                    Text(isLoading ? "Загрузка списка заявок..." : "Нет заявок в выбранной вкладке")
                        .font(.subheadline)
                        .foregroundColor(IntraColors.textSecondary)
                        .frame(maxWidth: .infinity)
                        .padding(32)
                        .intraCard()
                } else {
                    ForEach(stats.visible) { t in
                        let queued = outboxMap[t.id]
                        Button {
                            selectedTaskId = t.id
                        } label: {
                            ticketRow(t, queued: queued)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(14)
        }
        .refreshable {
            await reloadAsync()
        }
    }

    private func ticketRow(_ t: TicketItem, queued: PendingOutboxEntry?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("#\(t.id)")
                    .font(.subheadline.bold())
                    .foregroundColor(IntraColors.brandBlueDeep)
                if !t.priorityName.isEmpty {
                    IntraPill(text: t.priorityName, fg: IntraColors.textSecondary, bg: IntraColors.backgroundIce)
                }
                Spacer()
                IntraPill(text: t.statusName)
            }

            Text(t.name)
                .font(.subheadline.weight(.semibold))
                .foregroundColor(IntraColors.textPrimary)
                .multilineTextAlignment(.leading)

            if !t.descriptionPreview.isEmpty {
                Text(t.descriptionPreview)
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }

            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 2) {
                    if !t.serviceName.isEmpty { Text(t.serviceName) }
                    if !t.creatorName.isEmpty { Text("Заявитель: \(t.creatorName)") }
                }
                .font(.caption2)
                .foregroundColor(IntraColors.textSecondary)

                Spacer()

                HStack(spacing: 6) {
                    if t.attachmentCount > 0 {
                        IntraPill(text: "📎 \(t.attachmentCount)", fg: IntraColors.textSecondary, bg: IntraColors.backgroundIce)
                    }
                    if let q = queued {
                        IntraPill(text: "Очередь: \(q.recordedAtText)", fg: IntraColors.warningAmber, bg: IntraColors.warningTint)
                    }
                    if t.hasHadRepairedStatus {
                        IntraPill(text: IntraConfig.repairedStatusName, fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                    }
                }
            }

            Divider()

            HStack {
                Text(t.deadlineText.isEmpty ? "Без срока" : (t.isOverdue ? "Просрочено (\(t.deadlineText))" : "Срок: \(t.deadlineText)"))
                    .font(.caption2.weight(t.isOverdue ? .bold : .regular))
                    .foregroundColor(t.isOverdue ? IntraColors.errorRed : IntraColors.textTertiary)
                Spacer()
                Text(t.changedText)
                    .font(.caption2)
                    .foregroundColor(IntraColors.textTertiary)
            }
        }
        .intraCard(borderColor: t.isOverdue ? IntraColors.errorRed.opacity(0.6) : IntraColors.subtleBorder, cornerRadius: 18)
    }

    private func refresh() {
        Task { await reloadAsync() }
    }

    private func reloadAsync() async {
        let hasCachedAny = repository.bucketTickets.values.contains { !$0.isEmpty }
        isLoading = !hasCachedAny
        errorMessage = nil
        showVpnHint = false
        if !repository.outboxEntries.isEmpty {
            await repository.syncPendingOutboxNow()
        }
        do {
            try await repository.loadAllTicketBuckets()
        } catch {
            if !hasCachedAny {
                errorMessage = error.localizedDescription
                showVpnHint = (error as? IntraApiError)?.isVpnBlocked == true
            }
        }
        isLoading = false
    }

    private func initials(_ name: String?) -> String {
        let parts = (name ?? "И").split(separator: " ").filter { !$0.isEmpty }
        if parts.count >= 2 {
            return String(parts[0].prefix(1) + parts[1].prefix(1)).uppercased()
        }
        return String((parts.first ?? "И").prefix(1)).uppercased()
    }
}
