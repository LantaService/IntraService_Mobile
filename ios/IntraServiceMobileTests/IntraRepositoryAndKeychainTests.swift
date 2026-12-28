import Foundation
import Security
import XCTest
@testable import IntraServiceMobile

private final class StubURLProtocol: URLProtocol {
    typealias Handler = @Sendable (URLRequest) throws -> (HTTPURLResponse, Data)

    private static let lock = NSLock()
    private static var handler: Handler?

    static func setHandler(_ newHandler: Handler?) {
        lock.lock()
        handler = newHandler
        lock.unlock()
    }

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        Self.lock.lock()
        let currentHandler = Self.handler
        Self.lock.unlock()

        guard let currentHandler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }

        do {
            let (response, data) = try currentHandler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

final class IntraRepositoryAndKeychainTests: XCTestCase {
    private var testUserIds: [Int] = []

    override func tearDown() {
        StubURLProtocol.setHandler(nil)
        for uid in testUserIds {
            cleanupOfflineArtifacts(for: uid)
        }
        testUserIds.removeAll()
        super.tearDown()
    }

    private func cleanupOfflineArtifacts(for userId: Int) {
        let store = OfflineStore.shared
        for entry in store.loadOutbox(userId: userId) {
            store.removeOutboxEntry(userId: userId, taskId: entry.taskId)
        }
        let fm = FileManager.default
        let files = [
            "cache_tickets_\(userId).json",
            "cache_buckets_\(userId).json",
            "cache_app_completed_repaired_\(userId).json",
            "cache_detail_\(userId).json",
            "outbox_\(userId).json"
        ]
        for f in files {
            try? fm.removeItem(at: store.baseDir.appendingPathComponent(f))
        }
        try? fm.removeItem(at: store.baseDir.appendingPathComponent("outbox_photos_\(userId)", isDirectory: true))
    }

    private func makeSession(userId: Int, login: String = "eng.test") -> UserSession {
        UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: login,
            password: "secret",
            authCookieHeader: nil,
            userId: userId,
            displayName: "Тестов И.И.",
            email: "eng.test@lantaservice.com",
            phone: nil,
            position: "Инженер",
            roleType: 1,
            role: "engineer",
            portalToken: "portal-tok",
            portalBaseUrl: IntraConfig.defaultPortalBaseURL,
            canSwitchToEngineer: false,
            hasIntraSession: true,
            workspaceMode: "engineer"
        )
    }

    @MainActor
    private func makeTestRepository() -> IntraRepository {
        let api = IntraApiClient(protocolClasses: [StubURLProtocol.self])
        let portal = ManagerPortalClient(protocolClasses: [StubURLProtocol.self])
        return IntraRepository(
            api: api,
            portalClient: portal,
            startNetworkMonitor: false,
            loadSavedSession: false
        )
    }

    private static func httpResponse(url: URL, status: Int, headers: [String: String]? = nil) -> HTTPURLResponse {
        HTTPURLResponse(
            url: url,
            statusCode: status,
            httpVersion: "HTTP/1.1",
            headerFields: headers ?? ["Content-Type": "application/json; charset=utf-8"]
        )!
    }

    @MainActor
    func testOutboxExponentialBackoffAndPermanent4xxClassification() {
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 0), 20_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 1), 20_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 2), 40_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 3), 80_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 10), 300_000)

        XCTAssertTrue(IntraRepository.isPermanentHttp4xxMessage("Ошибка сохранения (HTTP 400)"))
        XCTAssertTrue(IntraRepository.isPermanentHttp4xxMessage("HTTP 403 Forbidden"))
        XCTAssertTrue(IntraRepository.isPermanentHttp4xxMessage("HTTP 422 Unprocessable"))
        XCTAssertFalse(IntraRepository.isPermanentHttp4xxMessage("HTTP 408 Request Timeout"))
        XCTAssertFalse(IntraRepository.isPermanentHttp4xxMessage("HTTP 429 Too Many Requests"))
        XCTAssertFalse(IntraRepository.isPermanentHttp4xxMessage("HTTP 503 Service Unavailable"))
        XCTAssertFalse(IntraRepository.isPermanentHttp4xxMessage(nil))
    }

    @MainActor
    func testOutboxSyncViaStubbedUrlProtocolUpdatesBackoffAndClearsOnSuccess() async throws {
        let uid = 990_101
        testUserIds.append(uid)
        cleanupOfflineArtifacts(for: uid)

        let repo = makeTestRepository()
        let session = makeSession(userId: uid)
        repo.currentSession = session
        repo.api.currentCredentials = session

        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        let entry = PendingOutboxEntry(
            taskId: 9001,
            userId: uid,
            taskTitle: "Заявка #9001",
            newStatusId: nil,
            repairedStatusName: "Починил",
            ticketSnapshot: nil,
            userComment: "Проверка outbox",
            counterValue: "1500",
            serialNumber: "",
            photoCounts: [:],
            geoSnapshot: nil,
            recordedAtEpochMs: nowMs - 60_000,
            recordedAtText: "28.12.2026 10:00",
            attemptCount: 1,
            lastError: nil,
            nextRetryAtMs: 0,
            photos: []
        )
        _ = OfflineStore.shared.stageAndSaveOutboxEntry(entry, sourcePhotoURLs: [])
        repo.refreshOutboxState()
        XCTAssertEqual(repo.outboxEntries.count, 1)

        // 1. Recoverable 503 -> increments attemptCount, sets nextRetryAtMs in future, keeps entry
        StubURLProtocol.setHandler { req in
            let url = req.url ?? URL(string: IntraConfig.fixedBaseURL)!
            return (Self.httpResponse(url: url, status: 503), Data("{\"error\":\"unavailable\"}".utf8))
        }
        let syncedOn503 = await repo.syncPendingOutboxNow()
        XCTAssertEqual(syncedOn503, 0)
        let after503 = OfflineStore.shared.loadOutbox(userId: uid)
        XCTAssertEqual(after503.count, 1)
        XCTAssertEqual(after503.first?.attemptCount, 2)
        XCTAssertGreaterThan(after503.first?.nextRetryAtMs ?? 0, nowMs)

        // Force retry window ready and return HTTP 200 on PUT /api/task/9001
        if var updated = after503.first {
            updated.nextRetryAtMs = 0
            OfflineStore.shared.updateOutboxEntry(updated)
        }
        StubURLProtocol.setHandler { req in
            let url = req.url ?? URL(string: IntraConfig.fixedBaseURL)!
            let payload = Data("{\"Task\":{\"Id\":9001,\"StatusId\":21,\"StatusName\":\"Починил\"}}".utf8)
            return (Self.httpResponse(url: url, status: 200), payload)
        }
        let syncedOn200 = await repo.syncPendingOutboxNow()
        XCTAssertEqual(syncedOn200, 1)
        XCTAssertTrue(OfflineStore.shared.loadOutbox(userId: uid).isEmpty)
        XCTAssertTrue(repo.outboxEntries.isEmpty)
    }

    @MainActor
    func testResolveSpvStatusIdForSaveFromCatalogAndDetailCache() async {
        let uid = 990_102
        testUserIds.append(uid)
        cleanupOfflineArtifacts(for: uid)

        let repo = makeTestRepository()
        repo.currentSession = makeSession(userId: uid)
        repo.mergeStatuses([
            TaskStatusDto(Id: 21, Name: "Починил", IsCommentRequired: false),
            TaskStatusDto(Id: 55, Name: "Сервис печати восстановлен", IsCommentRequired: true)
        ], persist: false)

        let spvId = await repo.resolveSpvStatusIdForSave(taskId: 5001)
        XCTAssertEqual(spvId, 55)
        XCTAssertTrue(repo.isCommentRequired(forStatusId: 55))
        XCTAssertFalse(repo.isCommentRequired(forStatusId: 21))
    }

    @MainActor
    func testLoadTicketDetailFastSessionRaceThrowsCancellationAndDoesNotPolluteCache() async {
        let uidA = 990_103
        let uidB = 990_104
        testUserIds.append(contentsOf: [uidA, uidB])
        cleanupOfflineArtifacts(for: uidA)
        cleanupOfflineArtifacts(for: uidB)

        let repo = makeTestRepository()
        let sessionA = makeSession(userId: uidA, login: "user.a")
        let sessionB = makeSession(userId: uidB, login: "user.b")
        repo.currentSession = sessionA
        repo.api.currentCredentials = sessionA

        let jsonStr = """
        {"Task":{"Id":777,"Name":"Принтер #777","StatusId":10,"StatusName":"В работе"},"Statuses":[{"Id":10,"Name":"В работе"}]}
        """
        StubURLProtocol.setHandler { req in
            let sem = DispatchSemaphore(value: 0)
            Task { @MainActor in
                repo.currentSession = sessionB
                repo.api.currentCredentials = sessionB
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 5)
            let url = req.url ?? URL(string: IntraConfig.fixedBaseURL)!
            return (Self.httpResponse(url: url, status: 200), Data(jsonStr.utf8))
        }

        do {
            _ = try await repo.loadTicketDetailFast(taskId: 777, forceRefresh: true)
            XCTFail("Expected CancellationError when session changes mid-request")
        } catch is CancellationError {
            XCTAssertNil(repo.detailCache[777], "detailCache must not be written after session switch")
        } catch {
            XCTFail("Unexpected error instead of CancellationError: \(error)")
        }
    }

    @MainActor
    func testLoginAllowsDisabledGpsWithoutThrowingGpsBlock() async throws {
        let uid = 990_105
        testUserIds.append(uid)
        cleanupOfflineArtifacts(for: uid)

        let repo = makeTestRepository()
        StubURLProtocol.setHandler { req in
            let url = req.url ?? URL(string: IntraConfig.fixedBaseURL)!
            let path = url.path.lowercased()
            if path.contains("/api/app-auth") {
                return (Self.httpResponse(url: url, status: 200), Data("{\"ok\":true,\"role\":\"engineer\",\"user\":{\"username\":\"eng.gpsoff\"}}".utf8))
            }
            let userJson = """
            {"Id":\(uid),"Login":"eng.gpsoff","Name":"Инженер Без GPS","Email":"eng@lantaservice.com","IsArchive":false}
            """
            return (Self.httpResponse(url: url, status: 200), Data(userJson.utf8))
        }

        let session = try await repo.login(
            rawLogin: "eng.gpsoff",
            password: "pass",
            rememberMe: false,
            isGpsReady: false
        )
        XCTAssertEqual(session.userId, uid)
        XCTAssertEqual(session.login, "eng.gpsoff")
        XCTAssertEqual(repo.currentSession?.userId, uid)
    }

    func testManagerPortalClientExportAndDeletePrivacyDataViaStubbedUrlProtocol() async throws {
        let client = ManagerPortalClient(protocolClasses: [StubURLProtocol.self])
        StubURLProtocol.setHandler { req in
            let url = req.url ?? URL(string: IntraConfig.defaultPortalBaseURL)!
            let auth = req.value(forHTTPHeaderField: "Authorization")
            XCTAssertEqual(auth, "Bearer test-bearer-token")

            if req.httpMethod == "GET" && url.path == "/api/privacy/export" {
                let body = Data("{\"ok\":true,\"login\":\"eng.test\",\"geoCount\":2}".utf8)
                return (Self.httpResponse(url: url, status: 200), body)
            }
            if req.httpMethod == "DELETE" && url.path == "/api/privacy/data" {
                let body = Data("{\"ok\":true,\"geoDeleted\":4,\"logsDeleted\":7,\"ticketsDeleted\":2,\"profileScrubbed\":false}".utf8)
                return (Self.httpResponse(url: url, status: 200), body)
            }
            return (Self.httpResponse(url: url, status: 404), Data("{}".utf8))
        }

        let exported = try await client.exportPrivacyData(
            baseUrl: IntraConfig.defaultPortalBaseURL,
            token: "test-bearer-token"
        )
        let exportedJson = try JSONSerialization.jsonObject(with: exported) as? [String: Any]
        XCTAssertEqual(exportedJson?["login"] as? String, "eng.test")

        let deleted = try await client.deletePrivacyData(
            baseUrl: IntraConfig.defaultPortalBaseURL,
            token: "test-bearer-token",
            scrubProfile: false
        )
        XCTAssertTrue(deleted.ok)
        XCTAssertEqual(deleted.geoDeleted, 4)
        XCTAssertEqual(deleted.logsDeleted, 7)
        XCTAssertEqual(deleted.ticketsDeleted, 2)
        XCTAssertFalse(deleted.profileScrubbed)
    }

    func testKeychainAttributesAndSanitizedSessionForDiskRoundtrip() throws {
        let payload = Data("session-secret".utf8)
        let attrs = KeychainStorage.buildSaveAttributes(data: payload, account: "unit_test_account")
        XCTAssertEqual(attrs[kSecClass as String] as? String, kSecClassGenericPassword as String)
        XCTAssertEqual(attrs[kSecAttrService as String] as? String, "com.lantaservice.intra.auth")
        XCTAssertEqual(attrs[kSecAttrAccount as String] as? String, "unit_test_account")
        XCTAssertEqual(
            attrs[kSecAttrAccessible as String] as? String,
            kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String
        )

        let session = makeSession(userId: 4242, login: "keychain.tester")
        XCTAssertNil(KeychainStorage.sanitizedSessionForDisk(session, persistPassword: false))

        let kept = KeychainStorage.sanitizedSessionForDisk(session, persistPassword: true)
        XCTAssertEqual(kept, session)
        let encoded = try JSONEncoder().encode(kept)
        let decoded = try JSONDecoder().decode(UserSession.self, from: encoded)
        XCTAssertEqual(decoded, session)
    }

    func testPrinterModelCatalogLoadsJsonAndSearchesWithBrandHint() {
        let sampleJson = """
        [
          {"brand":"Kyocera","model":"ECOSYS M2040dn","category":"МФУ"},
          {"brand":"HP","model":"LaserJet Pro M404dn","category":"Принтер"},
          {"brand":"Катюша","model":"M247","category":"МФУ"},
          {"brand":"Kyocera","model":"ECOSYS M2040dn","category":"МФУ"}
        ]
        """
        let parsed = PrinterModelCatalog.loadCatalog(from: Data(sampleJson.utf8))
        XCTAssertEqual(parsed.count, 3)

        let m2040 = PrinterModelCatalog.searchModels(
            query: "m2040dn",
            brandHint: "Kyocera",
            limit: 5,
            catalog: parsed
        )
        XCTAssertEqual(m2040.first?.fullName, "Kyocera ECOSYS M2040dn")

        let hintedOnly = PrinterModelCatalog.searchModels(
            query: "",
            brandHint: "Катюша",
            limit: 5,
            catalog: parsed
        )
        XCTAssertEqual(hintedOnly.first?.brand, "Катюша")

        let bundleCatalog = PrinterModelCatalog.allModels()
        if !bundleCatalog.isEmpty {
            XCTAssertGreaterThan(bundleCatalog.count, 100)
            let hits = PrinterModelCatalog.searchModels(query: "M2040dn", brandHint: "Kyocera", limit: 10)
            XCTAssertFalse(hits.isEmpty)
        }
        XCTAssertEqual(PrinterModelCatalog.normalizePrinterModel("hewlett-packard LaserJet M404dn s/n 12345"), "HP LaserJet M404dn")
    }
}
