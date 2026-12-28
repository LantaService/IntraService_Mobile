import XCTest

final class IntraServiceMobileUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testLaunchDisplaysLoginScreenWithEnabledSubmitButton() throws {
        let app = XCUIApplication()
        app.launch()

        let title = app.staticTexts["IntraService Mobile"]
        XCTAssertTrue(title.waitForExistence(timeout: 5), "Login screen title should be visible")

        let usernameField = app.textFields["login_username_field"]
        XCTAssertTrue(usernameField.waitForExistence(timeout: 3), "Login username field should exist")

        let passwordSecure = app.secureTextFields["login_password_field"]
        let passwordPlain = app.textFields["login_password_field"]
        XCTAssertTrue(
            passwordSecure.waitForExistence(timeout: 3) || passwordPlain.exists,
            "Login password field should exist"
        )

        let submitButton = app.buttons["login_submit_button"]
        XCTAssertTrue(submitButton.waitForExistence(timeout: 3), "Login submit button should exist")
        XCTAssertTrue(submitButton.isEnabled, "Login button must remain enabled even without GPS")
    }

    @MainActor
    func testPrivacyAndOssSheetAccessibility() throws {
        let app = XCUIApplication()
        app.launch()

        let privacyButton = app.buttons["login_privacy_button"]
        XCTAssertTrue(privacyButton.waitForExistence(timeout: 5), "Privacy & About button should exist on Login screen")
        privacyButton.tap()

        let navBar = app.navigationBars["Настройки и сведения"]
        XCTAssertTrue(navBar.waitForExistence(timeout: 3), "Privacy sheet navigation bar should appear")

        let policyHeader = app.staticTexts.matching(
            NSPredicate(format: "label CONTAINS[c] %@", "152-ФЗ")
        ).firstMatch
        let operatorTitle = app.staticTexts["privacy_policy_section"]
        XCTAssertTrue(
            operatorTitle.waitForExistence(timeout: 5) || policyHeader.waitForExistence(timeout: 2),
            "152-FZ section should be visible"
        )

        let doneButton = app.buttons["privacy_done_button"]
        XCTAssertTrue(doneButton.waitForExistence(timeout: 3), "Done button should exist in Privacy sheet")
        doneButton.tap()

        let dismissExpectation = expectation(
            for: NSPredicate(format: "exists == false"),
            evaluatedWith: navBar
        )
        wait(for: [dismissExpectation], timeout: 5)
    }
}
