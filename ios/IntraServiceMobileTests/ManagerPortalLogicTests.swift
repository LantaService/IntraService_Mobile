import XCTest
@testable import IntraServiceMobile

final class ManagerPortalLogicTests: XCTestCase {
    func testNormalizePortalBaseUrl() {
        XCTAssertEqual(ManagerPortalHelper.normalizePortalBaseUrl("app.lantaservice.com/"), "https://app.lantaservice.com")
        XCTAssertEqual(ManagerPortalHelper.normalizePortalBaseUrl("http://127.0.0.1:8080///"), "http://127.0.0.1:8080")
        XCTAssertEqual(ManagerPortalHelper.normalizePortalBaseUrl("   "), "")
    }

    func testUserSessionRoleRouting() {
        let eng = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "m.petukhov",
            password: "p",
            authCookieHeader: nil,
            userId: 10,
            displayName: "Петухов М.",
            email: nil,
            phone: nil,
            position: nil,
            roleType: nil,
            role: "engineer",
            workspaceMode: "engineer"
        )
        XCTAssertFalse(eng.isManagerRole)
        XCTAssertFalse(eng.isAdminRole)
        XCTAssertFalse(eng.shouldOpenManagerPortal)
        XCTAssertFalse(eng.canSwitchToEngineer)

        let mgr = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "k.vorobeva",
            password: "p",
            authCookieHeader: nil,
            userId: 0,
            displayName: "Воробьева К.",
            email: nil,
            phone: nil,
            position: "Менеджер",
            roleType: nil,
            role: "manager",
            portalToken: "tok",
            portalBaseUrl: "https://app.lantaservice.com",
            canSwitchToEngineer: false,
            hasIntraSession: false,
            workspaceMode: "manager"
        )
        XCTAssertTrue(mgr.isManagerRole)
        XCTAssertFalse(mgr.isAdminRole)
        XCTAssertTrue(mgr.shouldOpenManagerPortal)

        let mgrEng = UserSession(
            baseUrl: mgr.baseUrl,
            login: mgr.login,
            password: mgr.password,
            authCookieHeader: nil,
            userId: 77,
            displayName: mgr.displayName,
            email: nil,
            phone: nil,
            position: mgr.position,
            roleType: nil,
            role: "manager",
            portalToken: "tok",
            portalBaseUrl: mgr.portalBaseUrl,
            canSwitchToEngineer: true,
            hasIntraSession: true,
            workspaceMode: "engineer"
        )
        XCTAssertTrue(mgrEng.isManagerRole)
        XCTAssertFalse(mgrEng.isAdminRole)
        XCTAssertFalse(mgrEng.shouldOpenManagerPortal)

        let admMgr = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "admin",
            password: "p",
            authCookieHeader: nil,
            userId: 1,
            displayName: "Админ",
            email: nil,
            phone: nil,
            position: "Администратор",
            roleType: nil,
            role: "admin",
            portalToken: "tok",
            portalBaseUrl: "https://app.lantaservice.com",
            canSwitchToEngineer: true,
            hasIntraSession: true,
            workspaceMode: "manager"
        )
        XCTAssertTrue(admMgr.isAdminRole)
        XCTAssertTrue(admMgr.shouldOpenManagerPortal)

        let admEng = UserSession(
            baseUrl: admMgr.baseUrl,
            login: admMgr.login,
            password: admMgr.password,
            authCookieHeader: nil,
            userId: 1,
            displayName: admMgr.displayName,
            email: nil,
            phone: nil,
            position: admMgr.position,
            roleType: nil,
            role: "admin",
            portalToken: "tok",
            portalBaseUrl: "https://app.lantaservice.com",
            canSwitchToEngineer: true,
            hasIntraSession: true,
            workspaceMode: "engineer"
        )
        XCTAssertTrue(admEng.isAdminRole)
        XCTAssertFalse(admEng.shouldOpenManagerPortal)
    }

    func testManagerGeoPointAndAdminDiagnosticLogDecodeCreatedMsAndCreatedAtMs() throws {
        let dec = JSONDecoder()

        let geoPrimary = Data(#"{"id":1,"login":"eng","createdAtMs":1700000001000}"#.utf8)
        let geoLegacy = Data(#"{"id":2,"login":"eng","createdMs":1700000002000}"#.utf8)
        let geoMissing = Data(#"{"id":3,"login":"eng"}"#.utf8)
        XCTAssertEqual(try dec.decode(ManagerGeoPoint.self, from: geoPrimary).createdAtMs, 1_700_000_001_000)
        XCTAssertEqual(try dec.decode(ManagerGeoPoint.self, from: geoLegacy).createdAtMs, 1_700_000_002_000)
        XCTAssertEqual(try dec.decode(ManagerGeoPoint.self, from: geoMissing).createdAtMs, 0)

        let logPrimary = Data(#"{"id":10,"login":"eng","createdAtMs":1700000003000}"#.utf8)
        let logLegacy = Data(#"{"id":11,"login":"eng","createdMs":1700000004000}"#.utf8)
        let logMissing = Data(#"{"id":12,"login":"eng"}"#.utf8)
        XCTAssertEqual(try dec.decode(AdminDiagnosticLog.self, from: logPrimary).createdAtMs, 1_700_000_003_000)
        XCTAssertEqual(try dec.decode(AdminDiagnosticLog.self, from: logLegacy).createdAtMs, 1_700_000_004_000)
        XCTAssertEqual(try dec.decode(AdminDiagnosticLog.self, from: logMissing).createdAtMs, 0)
    }

    func testPendingOutboxEntryBackwardCompatibleNextRetryAtMsDecode() throws {
        let legacyJson = Data("""
        {"taskId":42,"userId":7,"taskTitle":"T","newStatusId":null,"repairedStatusName":"Починил","userComment":"c","counterValue":"100","serialNumber":"","photoCounts":{},"recordedAtEpochMs":1000,"recordedAtText":"01.01.2026 10:00","attemptCount":1,"photos":[]}
        """.utf8)
        let decoded = try JSONDecoder().decode(PendingOutboxEntry.self, from: legacyJson)
        XCTAssertEqual(decoded.taskId, 42)
        XCTAssertEqual(decoded.nextRetryAtMs, 0)
    }

    func testStandaloneVpsManagerPortalIdentityIsDistinct() {
        let mgr1 = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "k.vorobeva",
            password: "p",
            authCookieHeader: nil,
            userId: 0,
            displayName: "Воробьева К.",
            email: nil,
            phone: nil,
            position: "Менеджер",
            roleType: nil,
            role: "manager",
            portalToken: "tok-1",
            portalBaseUrl: "https://app.lantaservice.com",
            canSwitchToEngineer: false,
            hasIntraSession: false,
            workspaceMode: "manager"
        )
        let mgr2DifferentLogin = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "a.ivanova",
            password: "p",
            authCookieHeader: nil,
            userId: 0,
            displayName: "Иванова А.",
            email: nil,
            phone: nil,
            position: "Менеджер",
            roleType: nil,
            role: "manager",
            portalToken: "tok-1",
            portalBaseUrl: "https://app.lantaservice.com",
            canSwitchToEngineer: false,
            hasIntraSession: false,
            workspaceMode: "manager"
        )
        let mgr3DifferentToken = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "k.vorobeva",
            password: "p",
            authCookieHeader: nil,
            userId: 0,
            displayName: "Воробьева К.",
            email: nil,
            phone: nil,
            position: "Менеджер",
            roleType: nil,
            role: "manager",
            portalToken: "tok-2",
            portalBaseUrl: "https://app.lantaservice.com",
            canSwitchToEngineer: false,
            hasIntraSession: false,
            workspaceMode: "manager"
        )

        XCTAssertNotEqual(mgr1.managerPortalIdentity, mgr2DifferentLogin.managerPortalIdentity)
        XCTAssertNotEqual(mgr1.managerPortalIdentity, mgr3DifferentToken.managerPortalIdentity)
    }

    func testManagerPortalClientCheckLatestReleaseParsesAndSanitizesWithoutCredentials() async throws {
        final class UpdateStubProtocol: URLProtocol {
            override class func canInit(with request: URLRequest) -> Bool { true }
            override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
            override func startLoading() {
                XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
                XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
                let url = request.url ?? URL(string: "https://api.github.com/repos/LantaService/IntraService_Mobile/releases/latest")!
                let json = """
                {
                  "tag_name": "v2.17.0",
                  "html_url": "https://github.com/LantaService/IntraService_Mobile/releases/tag/v2.17.0",
                  "body": "### IntraService Mobile 2.17.0\\n- Улучшен экран заявок\\n- SHA-256: abcdef0123456789abcdef0123456789abcdef01",
                  "assets": [
                    {"name": "IntraServiceMobile-2.17.0.ipa", "browser_download_url": "https://github.com/LantaService/IntraService_Mobile/releases/download/v2.17.0/IntraServiceMobile.ipa"}
                  ]
                }
                """
                let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "application/json"])!
                client?.urlProtocol(self, didReceive: resp, cacheStoragePolicy: .notAllowed)
                client?.urlProtocol(self, didLoad: Data(json.utf8))
                client?.urlProtocolDidFinishLoading(self)
            }
            override func stopLoading() {}
        }

        let client = ManagerPortalClient(protocolClasses: [UpdateStubProtocol.self])
        let info = try await client.checkLatestRelease(currentVersion: "2.16.0")
        XCTAssertEqual(info.latestVersion, "2.17.0")
        XCTAssertTrue(info.hasUpdate)
        XCTAssertEqual(info.changelog, "- Улучшен экран заявок")
        XCTAssertEqual(info.downloadUrl, "https://github.com/LantaService/IntraService_Mobile/releases/download/v2.17.0/IntraServiceMobile.ipa")
    }
}
