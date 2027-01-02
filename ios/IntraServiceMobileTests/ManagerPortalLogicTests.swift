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
        XCTAssertEqual(StormIconPack.allCases.count, 10)
        XCTAssertEqual(StormIconPack.allCases.map(\.rawValue), [
            "sculpted_toy_hd",
            "ultra_gloss_3d",
            "jewel_enamel_chrome",
            "hyper_vector_25d",
            "studio_cel_vivid",
            "anodized_neon_precision",
            "crisp_optical_glass",
            "vivid_porcelain_3d",
            "premium_ink_vivid",
            "luxe_electro_3d"
        ])
        XCTAssertEqual(StormIconPack.defaultPack, .sculptedToyHd)
        XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: nil), .sculptedToyHd)
        XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: ""), .sculptedToyHd)
        XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: "luxe_electro_3d"), .luxeElectro3d)
        XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: "ultra_gloss_3d"), .ultraGloss3d)

        let legacyIds = [
            "minimal",
            "studio_3d",
            "neo_enamel",
            "vector_ink",
            "duotone_pro",
            "prism_neon",
            "prism_glass",
            "sovereign_3d",
            "unknown_pack"
        ]
        for legacy in legacyIds {
            XCTAssertEqual(StormIconPack.from(rawValue: legacy), .sculptedToyHd, "\(legacy) must normalize to sculpted_toy_hd")
            XCTAssertEqual(IntraThemeStorage.resolveIconPack(storedPack: legacy), .sculptedToyHd)
        }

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

    func testExcludedEngineerIdentityPavelStasyukVariants() {
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "p.stasyuk", fio: "Стасюк Павел"))
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "user1", fio: "Стасюк Павел Сергеевич"))
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "user2", fio: "Стасюк П.С."))
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "user3", fio: "Стасюк Павл"))
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "STASYUK", fio: ""))
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "other", fio: "", email: "p.stasyuk@lantaservice.com"))

        XCTAssertFalse(ManagerPortalHelper.isExcludedEngineerIdentity(login: "i.ivanov", fio: "Иванов Иван Иванович", email: "i.ivanov@lantaservice.com"))
        XCTAssertFalse(ManagerPortalHelper.isExcludedEngineerIdentity(login: "i.ivanov", fio: "Стасюк Иван"))
        XCTAssertFalse(ManagerPortalHelper.isExcludedEngineerIdentity(login: "p.petrov", fio: "Петров Павел"))
        XCTAssertTrue(ManagerPortalHelper.isExcludedEngineerIdentity(login: "i.stasyuk", fio: "Стасюк Иван"))
    }

    func testTabNavigationHistoryPushPopAndDedup() {
        var history = TabNavigationHistory<TicketTab>()
        XCTAssertFalse(history.canGoBack)
        XCTAssertNil(history.pop(current: .inWork))

        history.push(from: .inWork, to: .inWork)
        XCTAssertFalse(history.canGoBack)

        history.push(from: .inWork, to: .completed)
        history.push(from: .completed, to: .requiresDocument)
        XCTAssertTrue(history.canGoBack)
        XCTAssertEqual(history.count, 2)
        XCTAssertEqual(history.previousTab, .completed)

        let prev1 = history.pop(current: .requiresDocument)
        XCTAssertEqual(prev1, .completed)
        let prev2 = history.pop(current: .completed)
        XCTAssertEqual(prev2, .inWork)
        XCTAssertFalse(history.canGoBack)
        XCTAssertNil(history.pop(current: .inWork))
    }

    func testManagerPortalHelperExportURLBuilders() throws {
        let statsUrl = try XCTUnwrap(ManagerPortalHelper.buildExportStatsXlsxURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: "7d",
            scope: "mine",
            login: "i.ivanov",
            tzOffsetMinutes: 180
        ))
        let statsComps = try XCTUnwrap(URLComponents(url: statsUrl, resolvingAgainstBaseURL: false))
        let statsMap = Dictionary(uniqueKeysWithValues: (statsComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(statsComps.path, "/api/manager/export/stats.xlsx")
        XCTAssertEqual(statsMap["preset"], "7d")
        XCTAssertEqual(statsMap["scope"], "all")
        XCTAssertEqual(statsMap["logins"], "i.ivanov")
        XCTAssertNil(statsMap["login"])
        XCTAssertEqual(statsMap["tzOffsetMinutes"], "180")

        let statsMultiUrl = try XCTUnwrap(ManagerPortalHelper.buildExportStatsXlsxURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: "today",
            scope: "mine",
            logins: ["i.ivanov", "p.stasyuk", "p.petrov", "i.ivanov"],
            tzOffsetMinutes: 180
        ))
        let statsMultiComps = try XCTUnwrap(URLComponents(url: statsMultiUrl, resolvingAgainstBaseURL: false))
        let statsMultiMap = Dictionary(uniqueKeysWithValues: (statsMultiComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(statsMultiComps.path, "/api/manager/export/stats.xlsx")
        XCTAssertEqual(statsMultiMap["scope"], "all")
        XCTAssertEqual(statsMultiMap["logins"], "i.ivanov,p.petrov")
        XCTAssertNil(statsMultiMap["login"])

        let statsMineUrl = try XCTUnwrap(ManagerPortalHelper.buildExportStatsXlsxURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: "today",
            scope: "mine",
            tzOffsetMinutes: 180
        ))
        let statsMineComps = try XCTUnwrap(URLComponents(url: statsMineUrl, resolvingAgainstBaseURL: false))
        let statsMineMap = Dictionary(uniqueKeysWithValues: (statsMineComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(statsMineMap["scope"], "mine")
        XCTAssertNil(statsMineMap["logins"])

        let pivotUrl = try XCTUnwrap(ManagerPortalHelper.buildExportPivotXlsxURL(
            baseUrl: "intraservice-mobile.lantaservice.ru",
            from: "2026-12-01",
            to: "2026-12-29",
            scope: "mine",
            logins: ["i.ivanov", "p.stasyuk", "p.petrov", "i.ivanov"],
            groupBy: "partner",
            tzOffsetMinutes: 180
        ))
        let pivotComps = try XCTUnwrap(URLComponents(url: pivotUrl, resolvingAgainstBaseURL: false))
        let pivotMap = Dictionary(uniqueKeysWithValues: (pivotComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(pivotComps.path, "/api/manager/export/pivot.xlsx")
        XCTAssertEqual(pivotMap["from"], "2026-12-01")
        XCTAssertEqual(pivotMap["to"], "2026-12-29")
        XCTAssertEqual(pivotMap["scope"], "all")
        XCTAssertEqual(pivotMap["logins"], "i.ivanov,p.petrov")
        XCTAssertEqual(pivotMap["groupBy"], "partner")

        let routesDataUrl = try XCTUnwrap(ManagerPortalHelper.buildExportRoutesDataURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru",
            day: "2026-12-29",
            scope: "mine",
            logins: ["i.ivanov", "p.stasyuk"],
            tzOffsetMinutes: 180
        ))
        let routesComps = try XCTUnwrap(URLComponents(url: routesDataUrl, resolvingAgainstBaseURL: false))
        let routesMap = Dictionary(uniqueKeysWithValues: (routesComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(routesComps.path, "/api/manager/export/routes-data")
        XCTAssertEqual(routesMap["day"], "2026-12-29")
        XCTAssertEqual(routesMap["scope"], "all")
        XCTAssertEqual(routesMap["logins"], "i.ivanov")

        let mapHtmlUrl = try XCTUnwrap(ManagerPortalHelper.buildExportMapReportHtmlURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru",
            preset: "30d",
            scope: "mine",
            logins: ["p.petrov"],
            tzOffsetMinutes: 180
        ))
        let mapHtmlComps = try XCTUnwrap(URLComponents(url: mapHtmlUrl, resolvingAgainstBaseURL: false))
        let mapHtmlMap = Dictionary(uniqueKeysWithValues: (mapHtmlComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(mapHtmlComps.path, "/api/manager/export/map-report.html")
        XCTAssertEqual(mapHtmlMap["preset"], "30d")
        XCTAssertEqual(mapHtmlMap["scope"], "all")
        XCTAssertEqual(mapHtmlMap["logins"], "p.petrov")
    }

    func testManagerRoutesExportResponseLiveServerJsonDecoding() throws {
        let serverJson = """
        {
          "ok": true,
          "generatedAt": "2026-12-29T10:15:00.000Z",
          "period": {
            "preset": "7d",
            "from": "2026-12-23",
            "to": "2026-12-29",
            "startMs": 1703278800000,
            "endMs": 1703883600000,
            "tzOffsetMinutes": 180
          },
          "scope": "all",
          "summary": {
            "engineerCount": 1,
            "totalCount": 12,
            "inProgressCount": 3,
            "completedCount": 8,
            "overdueCount": 1,
            "totalPoints": 2,
            "totalDistanceKm": 1.45
          },
          "engineers": [
            {
              "login": "i.ivanov",
              "fio": "Иванов Иван Иванович",
              "department": "ОТС",
              "color": "#1D4ED8",
              "online": true,
              "totalCount": 12,
              "inProgressCount": 3,
              "completedCount": 8,
              "overdueCount": 1,
              "pointCount": 2,
              "distanceKm": 1.45,
              "firstPointAt": "29.12.2026 09:00",
              "lastPointAt": "29.12.2026 10:15",
              "points": [
                {
                  "lat": 55.751244,
                  "lon": 37.618423,
                  "accuracy": 12.5,
                  "address": "Москва, Кремль",
                  "eventType": "GEO",
                  "createdMs": 1703830800000,
                  "createdText": "29.12.2026 09:00"
                },
                {
                  "lat": 55.760186,
                  "lon": 37.618711,
                  "accuracy": 10.0,
                  "address": "Москва, Театральная площадь",
                  "eventType": "TICKET_UPDATE",
                  "createdMs": 1703835300000,
                  "createdText": "29.12.2026 10:15"
                }
              ]
            }
          ]
        }
        """
        let decoded = try JSONDecoder().decode(ManagerRoutesExportResponse.self, from: Data(serverJson.utf8))
        XCTAssertTrue(decoded.ok)
        XCTAssertEqual(decoded.scope, "all")
        XCTAssertEqual(decoded.period.preset, "7d")
        XCTAssertEqual(decoded.period.fromDate, "2026-12-23")
        XCTAssertEqual(decoded.period.toDate, "2026-12-29")
        XCTAssertEqual(decoded.period.label, "23.12.2026 - 29.12.2026")
        XCTAssertEqual(decoded.period.fromMs, 1_703_278_800_000)
        XCTAssertEqual(decoded.period.toMs, 1_703_883_600_000)
        XCTAssertEqual(decoded.summary.engineerCount, 1)
        XCTAssertEqual(decoded.summary.totalTickets, 12)
        XCTAssertEqual(decoded.summary.inWorkCount, 3)
        XCTAssertEqual(decoded.summary.completedCount, 8)
        XCTAssertEqual(decoded.summary.overdueCount, 1)
        XCTAssertEqual(decoded.summary.totalPoints, 2)
        XCTAssertEqual(decoded.summary.totalDistanceKm, 1.45, accuracy: 0.001)
        XCTAssertEqual(decoded.engineers.count, 1)
        XCTAssertEqual(decoded.engineers[0].colorHex, "#1D4ED8")
        XCTAssertEqual(decoded.engineers[0].inWorkCount, 3)
        XCTAssertEqual(decoded.engineers[0].totalCount, 12)
        XCTAssertEqual(decoded.engineers[0].points.count, 2)
        XCTAssertEqual(decoded.engineers[0].points[0].createdAtMs, 1_703_830_800_000)
        XCTAssertEqual(decoded.engineers[0].points[0].address, "Москва, Кремль")

        let singleDayJson = """
        {
          "preset": "today",
          "from": "2026-12-29",
          "to": "2026-12-29"
        }
        """
        let singleDay = try JSONDecoder().decode(ManagerStatsPeriod.self, from: Data(singleDayJson.utf8))
        XCTAssertEqual(singleDay.fromDate, "2026-12-29")
        XCTAssertEqual(singleDay.toDate, "2026-12-29")
        XCTAssertEqual(singleDay.label, "29.12.2026")
    }

    func testManagerStatsPresetYesterdayTodayAndMultiContractorStatsXlsxURL() throws {
        XCTAssertEqual(ManagerStatsPreset.allCases.count, 6)
        XCTAssertEqual(
            ManagerStatsPreset.allCases,
            [.today, .yesterday, .yesterdayToday, .sevenDays, .thirtyDays, .custom]
        )
        XCTAssertEqual(ManagerStatsPreset.yesterdayToday.rawValue, "yesterday_today")
        XCTAssertEqual(ManagerStatsPreset.yesterdayToday.id, "yesterday_today")
        XCTAssertEqual(ManagerStatsPreset.yesterdayToday.label, "Вчера и Сегодня")

        for item in ManagerStatsPreset.allCases {
            XCTAssertFalse(item.label.isEmpty)
            XCTAssertFalse(item.label.contains("."))
        }

        let statsUrl = try XCTUnwrap(ManagerPortalHelper.buildStatsURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: ManagerStatsPreset.yesterdayToday.rawValue,
            scope: "all",
            tzOffsetMinutes: 180
        ))
        let statsComps = try XCTUnwrap(URLComponents(url: statsUrl, resolvingAgainstBaseURL: false))
        let statsMap = Dictionary(uniqueKeysWithValues: (statsComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(statsComps.path, "/api/manager/stats")
        XCTAssertEqual(statsMap["preset"], "yesterday_today")
        XCTAssertEqual(statsMap["scope"], "all")
        XCTAssertNil(statsMap["day"])

        let statsMineUrl = try XCTUnwrap(ManagerPortalHelper.buildStatsURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: ManagerStatsPreset.yesterdayToday.rawValue,
            scope: "mine",
            tzOffsetMinutes: 180
        ))
        let statsMineComps = try XCTUnwrap(URLComponents(url: statsMineUrl, resolvingAgainstBaseURL: false))
        let statsMineMap = Dictionary(uniqueKeysWithValues: (statsMineComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(statsMineMap["preset"], "yesterday_today")
        XCTAssertEqual(statsMineMap["scope"], "mine")
        XCTAssertNil(statsMineMap["day"])

        let exportUrl = try XCTUnwrap(ManagerPortalHelper.buildExportStatsXlsxURL(
            baseUrl: "https://intraservice-mobile.lantaservice.ru/",
            preset: "yesterday_today",
            scope: "mine",
            logins: ["i.ivanov", "p.petrov", "p.stasyuk"],
            tzOffsetMinutes: 180
        ))
        let exportComps = try XCTUnwrap(URLComponents(url: exportUrl, resolvingAgainstBaseURL: false))
        let exportMap = Dictionary(uniqueKeysWithValues: (exportComps.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(exportComps.path, "/api/manager/export/stats.xlsx")
        XCTAssertEqual(exportMap["scope"], "all")
        XCTAssertEqual(exportMap["preset"], "yesterday_today")
        XCTAssertEqual(exportMap["logins"], "i.ivanov,p.petrov")
        XCTAssertNil(exportMap["day"])
        XCTAssertNil(exportMap["login"])
        XCTAssertEqual(exportMap["tzOffsetMinutes"], "180")
        XCTAssertEqual(IntraConfig.fallbackAppVersion, "2.20.0")
        XCTAssertFalse(IntraConfig.fallbackAppVersion.lowercased().hasPrefix("v"))
    }
}
