import BackgroundTasks
import SwiftUI
import UIKit

@main
struct IntraServiceMobileApp: App {
    @StateObject private var repository = IntraRepository()
    @StateObject private var locationService = LocationService()
    @StateObject private var notificationManager = NotificationManager.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var showGpsRecoveryOverlay = false

    static let bgRefreshTaskId = "com.lantaservice.intra.refresh"

    init() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.bgRefreshTaskId, using: nil) { task in
            guard let refreshTask = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            Self.scheduleBackgroundRefresh()
            let work = Task {
                let ok = await IntraRepository.activeShared?.refreshForBackgroundAppRefresh() ?? false
                refreshTask.setTaskCompleted(success: ok)
            }
            refreshTask.expirationHandler = {
                work.cancel()
                Task { @MainActor in
                    IntraRepository.activeShared?.cancelBackgroundWork()
                }
            }
        }
    }

    var body: some Scene {
        WindowGroup {
            ZStack {
                Group {
                    if let session = repository.currentSession, session.shouldOpenManagerPortal {
                        ManagerPortalView(repository: repository, locationService: locationService)
                    } else if let session = repository.currentSession,
                              (session.isManagerRole || locationService.accessStatus == .ready || (showGpsRecoveryOverlay && repository.hasActiveDetailDraft)) {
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
                            .font(.system(size: 32))
                            .foregroundColor(IntraColors.warningAmber)
                        Text(locationService.accessStatus == .serviceDisabled
                             ? "Геолокация отключена"
                             : "Требуется доступ к GPS")
                            .font(.headline)
                            .foregroundColor(IntraColors.textPrimary)
                        Text("Черновик заявки и снятые фото сохранены. Включите геолокацию, чтобы продолжить работу без потери данных.")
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
                    }
                    .padding(20)
                    .background(IntraColors.surfaceWhite)
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .shadow(radius: 16)
                    .padding(24)
                }
            }
            .task {
                await notificationManager.requestAuthorizationOnFirstLaunch()
            }
            .onChange(of: locationService.accessStatus) { status in
                if status == .ready {
                    showGpsRecoveryOverlay = false
                } else if status != .notDetermined,
                          let session = repository.currentSession,
                          !session.isManagerRole && !session.shouldOpenManagerPortal {
                    if repository.hasActiveDetailDraft {
                        showGpsRecoveryOverlay = true
                    } else {
                        showGpsRecoveryOverlay = false
                        repository.forceLogout(reason: "Геолокация отключена - работа заблокирована до включения GPS.")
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

    private static func scheduleBackgroundRefresh() {
        let req = BGAppRefreshTaskRequest(identifier: bgRefreshTaskId)
        req.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(req)
    }
}
