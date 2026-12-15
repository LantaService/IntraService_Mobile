import XCTest
@testable import IntraServiceMobile

final class ManagerPortalLogicTests: XCTestCase {
    func testNormalizePortalBaseUrl() {
        XCTAssertEqual(ManagerPortalHelper.normalizePortalBaseUrl("app.lantaservice.com/"), "https://app.lantaservice.com")
        XCTAssertEqual(ManagerPortalHelper.normalizePortalBaseUrl("http://127.0.0.1:8080///"), "http://127.0.0.1:8080")
        XCTAssertEqual(ManagerPortalHelper.normalizePortalBaseUrl("   "), "")
    }

    func testShortSurnameLabel() {
        XCTAssertEqual(ManagerPortalHelper.shortSurnameLabel(fio: "Петухов Максим Андреевич", login: "m.petukhov"), "Петухов М.")
        XCTAssertEqual(ManagerPortalHelper.shortSurnameLabel(fio: "", login: "m.petukhov"), "m.petukhov")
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
}
