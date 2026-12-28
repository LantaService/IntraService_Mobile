import BackgroundTasks
import SwiftUI
import UIKit

final class IntraAppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        OfflineStore.shared.sweepStaleTempExports()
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
    @ObservedObject private var themeManager = IntraThemeManager.shared
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var systemColorScheme
    @AppStorage(IntraThemeStorage.themeKey) private var storedThemeId: String = ""
    @AppStorage(IntraThemeStorage.accentKey) private var storedAccentId: String = StormHyperionAccent.electricBlue.rawValue
    @AppStorage(IntraThemeStorage.legacySchemeKey) private var legacyColorSchemePref: String = ""
    @State private var showGpsRecoveryOverlay = false
    @State private var allowReadOnlyWithoutGps = false

    static let bgRefreshTaskId = "com.lantaservice.intra.refresh"

    var body: some Scene {
        WindowGroup {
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
                    GeoStatusWarningBanner(
                        locationService: locationService,
                        presentation: .recoveryOverlay,
                        onContinueReadOnly: {
                            allowReadOnlyWithoutGps = true
                            showGpsRecoveryOverlay = false
                        }
                    )
                }
            }
            .preferredColorScheme(themeManager.activeTheme.colorScheme)
            .tint(IntraColors.brandPrimary)
            .task {
                syncThemePreferences()
                await notificationManager.requestAuthorizationOnFirstLaunch()
                await locationService.refreshAccessStatusAsync()
                if locationService.accessStatus != .ready && locationService.accessStatus != .notDetermined,
                   let session = repository.currentSession,
                   !session.isManagerRole && !session.shouldOpenManagerPortal && !allowReadOnlyWithoutGps {
                    showGpsRecoveryOverlay = true
                }
                await repository.checkForUpdates()
            }
            .onChange(of: storedThemeId) { _ in syncThemePreferences() }
            .onChange(of: storedAccentId) { _ in syncThemePreferences() }
            .onChange(of: legacyColorSchemePref) { _ in syncThemePreferences() }
            .onChange(of: systemColorScheme) { _ in syncThemePreferences() }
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

    private func syncThemePreferences() {
        themeManager.syncFromPreferences(
            storedTheme: storedThemeId,
            storedAccent: storedAccentId,
            legacyColorScheme: legacyColorSchemePref,
            systemIsDark: systemColorScheme == .dark
        )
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
