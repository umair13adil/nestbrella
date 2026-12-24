import CoreLocation
import XCTest

/// Walks through the main screens the way a new user would, and keeps a picture of each.
final class WalkthroughTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-reset"]
        addUIInterruptionMonitor(withDescription: "permissions") { alert in
            for name in ["Allow While Using App", "Allow", "OK"] where alert.buttons[name].exists { alert.buttons[name].tap(); return true }
            return false
        }
    }

    private func picture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
    private func tap(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        let button = app.buttons[name].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), "No button “\(name)”", file: file, line: line)
        for _ in 0..<6 where !button.isHittable { app.swipeUp() }
        button.tap()
    }
    private func sees(_ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let match = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
        XCTAssertTrue(match.waitForExistence(timeout: 10), "“\(text)” is not on screen", file: file, line: line)
    }

    func testOwnHomeFromSetupToSavedPlan() {
        app.launch()
        picture("01 Welcome")
        tap("Start with my home")
        tap("More Children")
        picture("02 People")
        tap("Next"); tap("Next")
        for _ in 0..<2 { tap("More 5 L bottles of water") }
        picture("03 Rough supplies")
        tap("Show my first job")
        sees("Save your emergency number")
        picture("04 Today")

        tap("Add the number")
        let number = app.textFields["Number"]
        XCTAssertTrue(number.waitForExistence(timeout: 10))
        number.tap(); number.typeText("5550199")
        tap("Save")
        sees("bottles with water")
        tap("Mark as done")
        sees("Done for this week")
        picture("05 Done")

        app.tabBars.buttons["Supplies"].tap()
        tap("Scan to add")
        sees("Check before saving")
        tap("Powder")
        sees("Which date is it?")
        XCTAssertFalse(app.buttons["Save 1 item"].isEnabled)
        picture("06 Scan")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'April'")).firstMatch.tap()
        tap("Save 1 item")
        sees("Milk powder, 1 kg")
        picture("07 Supplies")

        // The plan must come back from encrypted storage.
        app.terminate()
        app.launchArguments = []
        app.launch()
        app.tabBars.buttons["Plan"].tap()
        sees("5550199")
        picture("08 Plan after restart")
        tap("Food in a power cut, What is safe in the fridge and freezer, and for how long.")
        sees("Keep the doors closed")
        picture("09 Guide")
    }

    func testSampleHomeCircleAndCamera() {
        app.launch()
        tap("Look at a sample home first")
        sees("1.25 of 3 days")
        sees("2.5 of 3 days")
        picture("10 Sample today")

        app.tabBars.buttons["Circle"].tap()
        tap("Try the sample circle")
        sees("14 homes in this circle")
        picture("11 Circle")
        tap("Update my status")
        sees("Your whole circle sees")
        picture("12 Status")
        tap("Share this")
        tap("What your circle sees")
        sees("Never sent")
        picture("13 Sharing")

        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 10, longitude: 10))
        app.tabBars.buttons["Supplies"].tap()
        tap("Look around")
        app.tap() // lets the permission monitor answer
        sees("Water")
        picture("14 Look around")
        tap("Outside")
        app.tap()
        sees("Stand still while you look")
        sees(", about ")
        picture("15 Outside")
        tap("Close")

        app.tabBars.buttons["Today"].tap()
        tap("Something is happening now")
        sees("Call emergency number")
        picture("16 Event")
    }

    /// Two screens that a sheet or long text could break.
    func testPlanListAndLargeText() {
        app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        app.launch()
        tap("Look at a sample home first")
        picture("17 Large text today")
        app.tabBars.buttons["Plan"].tap()
        sees("Emergency number")
        picture("18 Large text plan")
        // Home and back with a sheet open: the shield must go away again.
        tap("Add a contact")
        XCUIDevice.shared.press(.home)
        app.activate()
        sees("Lives out of town")
        app.buttons["Cancel"].firstMatch.tap()
    }
}
