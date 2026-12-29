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

    func testManagerStatsResponseDecodingAndFallbacks() throws {
        let json = """
        {
          "ok": true,
          "generatedAt": "2026-12-29T10:00:00Z",
          "period": {
            "preset": "7d",
            "label": "Последние 7 дней",
            "fromDate": "2026-12-23",
            "toDate": "2026-12-29",
            "fromMs": 1700000000000,
            "toMs": 1700604800000
          },
          "scope": "mine",
          "filterConfigured": true,
          "selectedLogins": ["i.ivanov"],
          "summary": {
            "engineerCount": 2,
            "totalCount": 14,
            "inProgressCount": 5,
            "completedCount": 8,
            "overdueCount": 1
          },
          "engineers": [
            {
              "login": "i.ivanov",
              "fio": "Иванов Иван Иванович",
              "department": "ОТС",
              "online": true,
              "totalCount": 10,
              "inProgressCount": 3,
              "completedCount": 6,
              "overdueCount": 1,
              "isSelected": true
            },
            {
              "login": "p.petrov",
              "fio": "Петров Пётр",
              "isOnline": false,
              "totalCount": 4,
              "inWorkCount": 2,
              "completedCount": 2
            }
          ],
          "tickets": [
            {
              "id": 101,
              "login": "i.ivanov",
              "fio": "Иванов Иван Иванович",
              "name": "Ремонт МФУ",
              "statusName": "В работе",
              "bucket": "IN_WORK",
              "isOverdue": true
            }
          ]
        }
        """
        let decoded = try JSONDecoder().decode(ManagerStatsResponse.self, from: Data(json.utf8))
        XCTAssertTrue(decoded.ok)
        XCTAssertEqual(decoded.period.preset, "7d")
        XCTAssertEqual(decoded.summary.totalCount, 14)
        XCTAssertEqual(decoded.summary.completedCount, 8)
        XCTAssertEqual(decoded.engineers.count, 2)
        XCTAssertEqual(decoded.engineers[0].inProgressCount, 3)
        XCTAssertTrue(decoded.engineers[0].online)
        XCTAssertEqual(decoded.engineers[1].inProgressCount, 2)
        XCTAssertFalse(decoded.engineers[1].online)
        XCTAssertEqual(decoded.tickets.first?.id, 101)
        XCTAssertEqual(decoded.tickets.first?.isOverdue, true)
    }

    func testManagerPortalHelperBuildStatsURL() throws {
        let presetUrl = try XCTUnwrap(ManagerPortalHelper.buildStatsURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: "30d",
            scope: "mine",
            tzOffsetMinutes: 180
        ))
        let presetComps = try XCTUnwrap(URLComponents(url: presetUrl, resolvingAgainstBaseURL: false))
        let presetMap = Dictionary(uniqueKeysWithValues: (presetComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(presetComps.path, "/api/manager/stats")
        XCTAssertEqual(presetMap["preset"], "30d")
        XCTAssertEqual(presetMap["scope"], "mine")
        XCTAssertEqual(presetMap["tzOffsetMinutes"], "180")
        XCTAssertNil(presetMap["includeTickets"])

        let dayUrl = try XCTUnwrap(ManagerPortalHelper.buildStatsURL(
            baseUrl: "intraservice-mobile.lantaservice.ru",
            day: "2026-12-29",
            scope: "all",
            login: "i.ivanov",
            includeTickets: true,
            tzOffsetMinutes: 180
        ))
        let dayComps = try XCTUnwrap(URLComponents(url: dayUrl, resolvingAgainstBaseURL: false))
        let dayMap = Dictionary(uniqueKeysWithValues: (dayComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(dayMap["day"], "2026-12-29")
        XCTAssertNil(dayMap["preset"])
        XCTAssertEqual(dayMap["login"], "i.ivanov")
        XCTAssertEqual(dayMap["includeTickets"], "1")
    }

    func testHyperionIconsAndPacksAndWcagContrast() {
        XCTAssertEqual(HyperionIconKind.allCases.count, 16)
        XCTAssertEqual(StormIconPack.allCases.count, 5)
        XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: nil), .studio3d)
        XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: "vector_ink"), .vectorInk)

        for kind in HyperionIconKind.allCases {
            let lightPal = HyperionIconColors.palette(for: kind, isDark: false)
            let darkPal = HyperionIconColors.palette(for: kind, isDark: true)
            XCTAssertNotEqual(lightPal.primaryHex, 0)
            XCTAssertNotEqual(darkPal.primaryHex, 0)
        }

        for accent in StormHyperionAccent.allCases {
            XCTAssertGreaterThanOrEqual(StormHyperionAccent.wcagContrastAgainstWhite(hex: accent.deepHex), 4.5)
            XCTAssertGreaterThanOrEqual(StormHyperionAccent.wcagContrastAgainstWhite(hex: accent.hex), 4.5)
            XCTAssertGreaterThanOrEqual(StormHyperionAccent.wcagContrastAgainstWhite(hex: accent.lightHex), 4.5)
        }
    }

    func testTaskListHeaderPolicySuppressesGpsForManagersAndUsesFullLabels() {
        let engineer = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "eng1",
            password: "p",
            authCookieHeader: nil,
            userId: 1,
            displayName: "Петухов Михаил Сергеевич",
            email: nil,
            phone: nil,
            position: "Выездной инженер",
            roleType: nil,
            role: "engineer",
            workspaceMode: "engineer"
        )
        let manager = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "mgr1",
            password: "p",
            authCookieHeader: nil,
            userId: 2,
            displayName: "Воробьева Ксения Константиновна",
            email: nil,
            phone: nil,
            position: "Менеджер",
            roleType: nil,
            role: "manager",
            workspaceMode: "engineer"
        )
        let admin = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "adm1",
            password: "p",
            authCookieHeader: nil,
            userId: 3,
            displayName: "Администратор Системы",
            email: nil,
            phone: nil,
            position: nil,
            roleType: nil,
            role: "admin",
            workspaceMode: "engineer"
        )

        XCTAssertTrue(TaskListHeaderPolicy.shouldShowGpsBadge(for: engineer))
        XCTAssertFalse(TaskListHeaderPolicy.shouldShowGpsBadge(for: manager))
        XCTAssertFalse(TaskListHeaderPolicy.shouldShowGpsBadge(for: admin))
        XCTAssertEqual(TaskListHeaderPolicy.resolvedRoleLabel(for: manager), "Менеджер")
        XCTAssertEqual(TaskListHeaderPolicy.resolvedRoleLabel(for: admin), "Администратор")
        XCTAssertEqual(TaskListHeaderPolicy.resolvedRoleLabel(for: engineer), "Выездной инженер")

        for tab in TicketTab.allCases {
            let lbl = TaskListHeaderPolicy.tabDisplayLabel(for: tab)
            XCTAssertFalse(lbl.contains("."))
            XCTAssertFalse(lbl.isEmpty)
        }
    }

    func testRussianPartsCountPluralization() {
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(0), "Нет позиций")
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(1), "1 позиция")
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(2), "2 позиции")
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(4), "4 позиции")
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(5), "5 позиций")
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(11), "11 позиций")
        XCTAssertEqual(IntraPartsFormatter.formatPartsCount(21), "21 позиция")
    }
}
