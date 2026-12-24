import CryptoKit
import XCTest
@testable import NestCircle
@testable import NestEngine
@testable import NestShare
@testable import NestVault

private let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    .appendingPathComponent("../../../../..").standardizedFileURL
private func fixture<T: Decodable>(_ type: T.Type, _ path: String) throws -> T {
    try JSONDecoder().decode(type, from: Data(contentsOf: repo.appendingPathComponent(path)))
}
private let today = "2026-12-24"

final class EngineTests: XCTestCase {
    var pack: RulePack!
    var catalogue: Catalogue!
    override func setUpWithError() throws {
        pack = try fixture(RulePack.self, "content/rule-packs/generic-metric.json")
        catalogue = try fixture(Catalogue.self, "content/products/common.json")
    }
    func vault(people: Int = 4) -> PersonalVault {
        var v = PersonalVault(rulePackId: pack.id, targetDays: 3)
        v.household.people = (0..<people).map { _ in Person(band: .adult) }
        return v
    }

    /// The same file the web engine is tested with.
    func testSharedVectors() throws {
        struct Vectors: Decodable {
            struct Item: Decodable { var qty: Double; var each: Double; var expires: String? }
            struct CoverCase: Decodable {
                var name: String; var need: Need; var people: Int; var targetDays: Int; var today: String
                var items: [Item]; var days: Double; var shown: Double; var gap: Double
            }
            struct DateCase: Decodable { var text: String; var dates: [String] }
            var cover: [CoverCase]
            var labelDates: [DateCase]
        }
        let vectors = try fixture(Vectors.self, "packages/engine/vectors.json")
        XCTAssertFalse(vectors.cover.isEmpty)
        for c in vectors.cover {
            var home = vault(people: c.people).household
            home.targetDays = c.targetDays
            let unit = pack.rates.first { $0.need == c.need }!.unit
            let items = c.items.map { InventoryItem(need: c.need, name: "x", qty: $0.qty, each: $0.each, unit: unit, expires: $0.expires, enteredBy: .manual) }
            let cover = coverFor(home, items, c.need, pack, c.today)!
            XCTAssertEqual(cover.days, c.days, accuracy: 1e-6, c.name)
            XCTAssertEqual(shownDays(cover.days), c.shown, accuracy: 1e-9, c.name)
            XCTAssertEqual(cover.gap, c.gap, accuracy: 1e-6, c.name)
        }
        for d in vectors.labelDates { XCTAssertEqual(readLabelDate(d.text), d.dates, d.text) }
    }

    func testFirstTasksAndWorkedExample() {
        var v = vault()
        XCTAssertEqual(weekTasks(openTasks(v, pack, today), pack).map(\.id), ["emergency-number", "water"])
        v.emergencyNumber = "123"
        v.inventory = [InventoryItem(need: .water, name: "Water", qty: 1, each: 19, unit: .L, enteredBy: .manual)]
        let first = openTasks(v, pack, today)[0]
        XCTAssertEqual(first.id, "water")
        XCTAssertEqual(first.supply?.steps, 2)
        XCTAssertEqual(shownDays(first.supply!.daysBefore), 1.25)
        XCTAssertEqual(shownDays(first.supply!.daysAfter), 1.9, accuracy: 1e-9)
        XCTAssertEqual(weekTasks(openTasks(v, pack, today), pack).count, 1)
    }

    func testFinishedTasks() {
        let before = vault()
        var after = before
        after.emergencyNumber = "123"
        after.inventory = [InventoryItem(need: .water, name: "Bottles", qty: 2, each: 5, unit: .L, enteredBy: .manual)]
        XCTAssertEqual(Set(finishedTasks(before: before, after: after, pack, today)), ["emergency-number", "water"])
        after.inventory[0].qty = 1
        XCTAssertEqual(finishedTasks(before: before, after: after, pack, today), ["emergency-number"])
    }

    func testDates() {
        XCTAssertEqual(addMonths("2026-08-31", 6), "2027-02-28")
        XCTAssertEqual(addDays("2026-12-31", 1), "2027-01-01")
        XCTAssertEqual(daysBetween("2026-12-24", "2027-01-01"), 8)
        XCTAssertEqual(windows(1.25, 3), [1, 0.25, 0])
    }

    func testDatesInsideLabels() {
        XCTAssertEqual(findLabelDate(in: "BEST BEFORE 03/04/27 L1182")?.dates.count, 2)
        XCTAssertEqual(findLabelDate(in: "Best before end: JUN 2028")?.dates, ["2028-06-30"])
        XCTAssertEqual(findLabelDate(in: "EXP 2028-01-31")?.dates, ["2028-01-31"])
        XCTAssertEqual(findLabelDate(in: "use by 12 February 2028")?.dates, ["2028-02-12"])
        XCTAssertNil(findLabelDate(in: "MFG 03/04/25"))
        XCTAssertNil(findLabelDate(in: "Call 0800 123 456"))
        XCTAssertNil(findLabelDate(in: "Net weight 400 g"))
    }

    func testQuickAdd() {
        let water = readQuickAdd("2 x 5 L water", catalogue.items)!
        XCTAssertEqual([water.item.qty, water.item.each], [2, 5])
        XCTAssertTrue(water.unsure.isEmpty)
        let beans = readQuickAdd("6 tins beans 400 g", catalogue.items)!
        XCTAssertEqual(beans.item.qty, 6)
        XCTAssertEqual(beans.item.each, 340, accuracy: 1e-9)
        XCTAssertEqual(readQuickAdd("power bank 10,000 mAh", catalogue.items)?.item.qty, 1)
        XCTAssertEqual(readQuickAdd("torch", catalogue.items)?.item.light, true)
        XCTAssertEqual(readQuickAdd("3 mystery", catalogue.items)?.unsure, [.need, .each])
        XCTAssertNil(readQuickAdd("  ", catalogue.items))
    }

    func testScanReview() {
        var v = vault()
        var review = ScanReview()
        review.add(barcode: "2000000000015", known: [:], samples: catalogue.samples)
        review.add(barcode: "2000000000015", known: [:], samples: catalogue.samples)
        XCTAssertEqual(review.rows[0].qty, 2)
        review.add(date: LabelDate(text: "03/04/27", dates: readLabelDate("03/04/27")))
        XCTAssertFalse(review.canSave, "an unclear date must be answered first")
        review.save(to: &v)
        XCTAssertTrue(v.inventory.isEmpty)
        review.answer(review.rows[0].id, "2027-04-03")
        XCTAssertTrue(review.canSave)
        review.add(barcode: "999", known: [:], samples: catalogue.samples)
        XCTAssertFalse(review.canSave, "an unknown barcode must be described first")
        review.describe(review.rows[1].id, KnownProduct(name: "Oats", need: .food, unit: .kcal, each: 1850))
        review.save(to: &v)
        XCTAssertEqual(v.inventory.map(\.name), ["Tinned beans, 400 g", "Oats"])
        XCTAssertEqual(v.inventory[0].expires, "2027-04-03")
        XCTAssertEqual(v.knownBarcodes.keys.sorted(), ["999"])
    }
}

final class VaultTests: XCTestCase {
    func testBackupRoundTripAndRejects() throws {
        var v = PersonalVault(rulePackId: "p", targetDays: 3)
        v.shutoffs = [Shutoff(kind: .gas, where: "By the door")]
        XCTAssertEqual(try Backup.read(Backup.write(v)), v)
        XCTAssertThrowsError(try Backup.read(Data("{}".utf8)))
        v.inventory = [InventoryItem(need: .water, name: "x", qty: -1, each: 1, unit: .L, enteredBy: .manual)]
        XCTAssertThrowsError(try Backup.read(Backup.write(v))) { XCTAssertEqual($0 as? BackupError, .badAmount) }
    }

    func testFileHoldsNoPlainText() throws {
        let file = SealedFile(url: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
        defer { try? file.delete() }
        let key = SymmetricKey(size: .bits256)
        var v = PersonalVault(rulePackId: "p", targetDays: 3)
        v.contacts = [Contact(name: "Sana", phone: "555 0100", outOfArea: true)]
        try file.save(v, key: key)
        let raw = try Data(contentsOf: file.url)
        XCTAssertNil(raw.range(of: Data("Sana".utf8)))
        XCTAssertNil(raw.range(of: Data("schema".utf8)))
        XCTAssertEqual(try file.load(PersonalVault.self, key: key), v)
        XCTAssertThrowsError(try file.load(PersonalVault.self, key: SymmetricKey(size: .bits256)))
    }
}

final class CircleTests: XCTestCase {
    let now: Millis = 1_800_000_000_000
    lazy var events = SampleCircle.events(me: "me", myHousehold: "home", now: now, near: Spot(lat: 10, lon: 20))

    func testSampleMatchesTheDesign() {
        let c = buildCircle(events, now: now)
        XCTAssertEqual(c.households.count, 14)
        XCTAssertEqual(c.count(.said(.ok)), 9)
        XCTAssertEqual(c.count(.said(.needWater)), 2)
        XCTAssertEqual(c.count(.said(.needPower)), 1)
        XCTAssertEqual(c.count(.noReply), 2)
        XCTAssertEqual(c.requests.map(\.who), ["Flat 7", "Flat 4", "Flat 9"])
        XCTAssertEqual(c.requests.last?.helpers.count, 1)
        XCTAssertEqual(c.broadcasts.count, 1)
    }

    func testAnyOrderAndRepeatsGiveTheSameCircle() {
        XCTAssertEqual(buildCircle((events + events).shuffled(), now: now), buildCircle(events, now: now))
    }

    func testOkGoesStaleNeedsStayAndPlacesExpire() {
        let later = buildCircle(events, now: now + 13 * 3_600_000)
        XCTAssertEqual(later.count(.notConfirmed), 9)
        XCTAssertEqual(later.requests.count, 3)
        XCTAssertTrue(later.requests.allSatisfy { $0.place == nil })
        XCTAssertTrue(later.broadcasts.isEmpty)
    }

    func testMembersCannotSeePlacesOrBroadcast() {
        let c = buildCircle(readable(events, by: "me", role: .member), now: now)
        XCTAssertTrue(c.requests.allSatisfy { $0.place == nil })
        let fake = OpenedEvent(circleId: SampleCircle.id, author: "me", seq: 1, lamport: 999,
                               body: .broadcast(.init(broadcastId: "x", severity: .urgent, text: "x", source: .official, at: now, expiresAt: now + 1e6)))
        XCTAssertEqual(buildCircle(events + [fake], now: now).broadcasts.count, 1)
    }

    func testEventJsonIsFlatLikeTheWebApp() throws {
        for e in events { XCTAssertEqual(try JSONDecoder().decode(OpenedEvent.self, from: JSONEncoder().encode(e)), e) }
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(CircleBody.claim(.init(requestId: "a", active: true)))) as? [String: Any]
        XCTAssertEqual(json?["t"] as? String, "claim")
        XCTAssertEqual(json?["requestId"] as? String, "a")
    }

    func testShareGate() throws {
        let place = Place.point(lat: 1, lon: 2, accuracyM: 5)
        let medical = statusDrafts(.needMedical, at: now, place: place)
        XCTAssertEqual(medical.map(\.audience), [.responders])
        XCTAssertThrowsError(try medical[0].release()) { XCTAssertEqual($0 as? ShareError, .notConfirmed) }
        XCTAssertTrue(try medical[0].confirm().release().sealed)

        let water = statusDrafts(.needWater, at: now, place: place)
        XCTAssertEqual(water.map(\.audience), [.circle, .responders])
        if case .status(let s) = water[0].body { XCTAssertNil(s.place) } else { XCTFail() }
        var wrong = water[1].confirm()
        wrong.audience = .circle
        XCTAssertThrowsError(try wrong.release()) { XCTAssertEqual($0 as? ShareError, .mustBeSealed) }
        var changed = water[0].confirm()
        changed.body = .status(.init(status: .ok, at: now))
        XCTAssertThrowsError(try changed.release()) { XCTAssertEqual($0 as? ShareError, .previewDoesNotMatch) }
        XCTAssertNil(statusDrafts(.ok, at: now, place: place).first { $0.preview.contains { $0.label == "Place" } })
    }

    func testSmsHasNoNames() {
        XCTAssertEqual(statusSms(unit: "U-12", status: .needWater, people: 2, time: "14:30"), "PREP U12 NEED WATER 2P 14:30")
        XCTAssertEqual(statusSms(unit: "", status: .ok, people: 1, time: "09:00"), "PREP X OK 1P 09:00")
    }

    func testDirections() {
        let here = Spot(lat: 10, lon: 20)
        let left = Direction(from: here, accuracy: 5, heading: 0, to: here.moved(metres: 60, bearing: 270))
        XCTAssertEqual(left.metres, 60)
        XCTAssertEqual(left.turn, .left)
        XCTAssertFalse(left.isClose)
        XCTAssertEqual(Direction(from: here, accuracy: 5, heading: 350, to: here.moved(metres: 120, bearing: 0)).turn, .ahead)
        XCTAssertTrue(Direction(from: here, accuracy: 5, heading: 0, to: here.moved(metres: 15, bearing: 90)).isClose)
        XCTAssertTrue(Direction(from: here, accuracy: 40, heading: 0, to: here.moved(metres: 35, bearing: 90)).isClose)
        XCTAssertNil(Direction(from: here, accuracy: 5, heading: nil, to: here.moved(metres: 60, bearing: 90)).turn)
    }

    func testPointerHoldsForOneSecond() {
        var p = Pointer()
        let t = Date()
        let seen = [Pointer.Seen(payload: "a", x: 100, y: 100), .init(payload: "b", x: 190, y: 200)]
        p.update(seen, centre: (200, 200), reach: 150, now: t)
        XCTAssertEqual(p.target, "b")
        p.update([], centre: (200, 200), reach: 150, now: t.addingTimeInterval(0.8))
        XCTAssertEqual(p.target, "b")
        p.update([], centre: (200, 200), reach: 150, now: t.addingTimeInterval(1.2))
        XCTAssertNil(p.target)
    }
}
