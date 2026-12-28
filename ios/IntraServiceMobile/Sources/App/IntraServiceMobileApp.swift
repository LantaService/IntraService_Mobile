import BackgroundTasks
import SwiftUI
import UIKit

final class IntraAppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: IntraServiceMobileApp.bgRefreshTaskId, using: nil) { task in
            IntraServiceMobileApp.handleAppRefresh(task)
        }
        return true
    }
}

@main
struct IntraServiceMobileApp: App {
    @UIApplicationDelegateAdaptor(IntraAppDelegate.self) private var appDelegate
    @StateObject private var repository = IntraRepository()
    @StateObject private var locationService = LocationService()
    @StateObject private var notificationManager = NotificationManager.shared
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("intra_color_scheme") private var colorSchemePref: String = IntraThemePreference.system.rawValue
    @State private var showGpsRecoveryOverlay = false
    @State private var allowReadOnlyWithoutGps = false

    static let bgRefreshTaskId = "com.lantaservice.intra.refresh"

    var body: some Scene {
        WindowGroup {
            let resolvedScheme = IntraThemePreference(rawValue: colorSchemePref)?.colorScheme
            ZStack {
                Group {
                    if let session = repository.currentSession, session.shouldOpenManagerPortal {
                        ManagerPortalView(repository: repository, locationService: locationService)
                            .id(session.managerPortalIdentity)
                    } else if repository.currentSession != nil {
                        TaskListView(repository: repository, locationService: locationService)
                    } else {
                        LoginView(repository: repository, locationService: locationService)
                    }
                }

                if showGpsRecoveryOverlay,
                   locationService.accessStatus != .ready,
                   let session = repository.currentSession,
                   !session.isManagerRole && !session.shouldOpenManagerPortal {
                    Color.black.opacity(0.42).ignoresSafeArea()
                    VStack(spacing: 12) {
                        Image(systemName: "location.slash.fill")
                            .font(.largeTitle)
                            .foregroundColor(IntraColors.warningAmber)
                        Text(locationService.accessStatus == .serviceDisabled
                             ? "Геолокация отключена"
                             : "Требуется доступ к GPS")
                            .font(.headline)
                            .foregroundColor(IntraColors.textPrimary)
                        Text("Черновик заявки и снятые фото сохранены. Включите геолокацию, чтобы продолжить отправку, или откройте заявки только для просмотра.")
                            .font(.subheadline)
                            .foregroundColor(IntraColors.textSecondary)
                            .multilineTextAlignment(.center)
                        HStack(spacing: 10) {
                            Button("Проверить") {
                                locationService.refreshAccessStatus()
                            }
                            .buttonStyle(.bordered)
                            Button("Настройки") {
                                if let url = URL(string: UIApplication.openSettingsURLString) {
                                    UIApplication.shared.open(url)
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(IntraColors.brandPrimary)
                        }
                        Button("Продолжить в режиме просмотра") {
                            allowReadOnlyWithoutGps = true
                            showGpsRecoveryOverlay = false
                        }
                        .font(.caption.weight(.semibold))
                        .foregroundColor(IntraColors.textSecondary)
                    }
                    .padding(20)
                    .background(IntraColors.surfaceWhite)
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .shadow(radius: 16)
                    .padding(24)
                }
            }
            .preferredColorScheme(resolvedScheme)
            .task {
                await notificationManager.requestAuthorizationOnFirstLaunch()
                await locationService.refreshAccessStatusAsync()
                if locationService.accessStatus != .ready && locationService.accessStatus != .notDetermined,
                   let session = repository.currentSession,
                   !session.isManagerRole && !session.shouldOpenManagerPortal && !allowReadOnlyWithoutGps {
                    showGpsRecoveryOverlay = true
                }
            }
            .onChange(of: repository.currentSession) { newSession in
                guard let session = newSession else {
                    showGpsRecoveryOverlay = false
                    allowReadOnlyWithoutGps = false
                    return
                }
                if locationService.accessStatus != .ready && locationService.accessStatus != .notDetermined,
                   !session.isManagerRole && !session.shouldOpenManagerPortal && !allowReadOnlyWithoutGps {
                    showGpsRecoveryOverlay = true
                }
            }
            .onChange(of: locationService.accessStatus) { status in
                if status == .ready {
                    showGpsRecoveryOverlay = false
                    allowReadOnlyWithoutGps = false
                } else if status != .notDetermined,
                          let session = repository.currentSession,
                          !session.isManagerRole && !session.shouldOpenManagerPortal {
                    if !allowReadOnlyWithoutGps {
                        showGpsRecoveryOverlay = true
                    }
                }
            }
            .onChange(of: scenePhase) { phase in
                if phase == .active {
                    locationService.refreshAccessStatus()
                    Task {
                        await notificationManager.refreshAuthorizationStatus()
                        if let uid = repository.currentSession?.userId,
                           notificationManager.isAuthorized,
                           !repository.tickets.isEmpty {
                            await notificationManager.processTicketsAndSchedule(userId: uid, tickets: repository.tickets)
                        }
                    }
                } else if phase == .background {
                    Self.scheduleBackgroundRefresh()
                }
            }
        }
    }

    static func handleAppRefresh(_ task: BGTask) {
        guard let refreshTask = task as? BGAppRefreshTask else {
            task.setTaskCompleted(success: false)
            return
        }
        scheduleBackgroundRefresh()
        let work = Task {
            guard let repo = await MainActor.run(body: { IntraRepository.activeShared }) else {
                refreshTask.setTaskCompleted(success: false)
                return
            }
            _ = await repo.syncPendingOutboxNow()
            let ok = await repo.refreshForBackgroundAppRefresh()
            refreshTask.setTaskCompleted(success: ok)
        }
        refreshTask.expirationHandler = {
            work.cancel()
            Task { @MainActor in
                IntraRepository.activeShared?.cancelBackgroundWork()
            }
        }
    }

    private static func scheduleBackgroundRefresh() {
        let req = BGAppRefreshTaskRequest(identifier: bgRefreshTaskId)
        req.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(req)
    }
}
