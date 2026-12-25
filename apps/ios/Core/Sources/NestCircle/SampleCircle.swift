import Foundation

/// A made-up building, so the circle can be tried before syncing exists.
/// Nothing here came from a real place and nothing is sent.
public enum SampleCircle {
    public static let id = "sample-willow-court"
    public static let name = "Willow Court"
    /// The code printed on the sample lobby board.
    public static let lobbyMarker = "5a3b1e9c7d2f48a6b0c4e8f1a7d39265"

    public static func events(me: String, myHousehold: String, now: Millis, near here: Spot? = nil) -> [OpenedEvent] {
        var out: [OpenedEvent] = []
        var seqs: [String: Int] = [:]
        let minute = 60_000.0
        func post(_ flat: Int, _ body: CircleBody, sealed: Bool = false) {
            let author = device(flat)
            seqs[author, default: 0] += 1
            out.append(OpenedEvent(circleId: id, author: author, seq: seqs[author]!, lamport: out.count + 1, body: body, sealed: sealed))
        }
        func point(_ metres: Double, _ bearing: Double) -> Place? {
            here.map { let s = $0.moved(metres: metres, bearing: bearing); return .point(lat: s.lat, lon: s.lon, accuracyM: 10) }
        }

        let flats = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14]
        for flat in flats { post(1, .member(.init(op: .add, deviceId: device(flat), householdId: "flat-\(flat)"))) }
        post(1, .member(.init(op: .add, deviceId: me, householdId: myHousehold, role: .responder)))
        for flat in flats {
            post(flat, .profile(.init(displayName: flat == 1 ? "Bilal, building lead" : "Flat \(flat)", unitLabel: "Flat \(flat)")))
        }
        for (i, flat) in [1, 2, 3, 5, 6, 8, 10, 11, 14].enumerated() {
            post(flat, .status(.init(status: .ok, at: now - Double(10 + i * 7) * minute)))
        }
        for (flat, status, age, place) in [(4, Status.needWater, 25.0, point(60, 270)), (9, .needWater, 55, point(140, 40)),
                                           (7, .needPower, 40, nil)] {
            let at = now - age * minute
            post(flat, .status(.init(status: status, at: at)))
            if let place {
                post(flat, .status(.init(status: status, at: at, place: place, placeExpiresAt: at + Limits.place)), sealed: true)
            }
        }
        post(3, .claim(.init(requestId: "flat-9:\(Int64(now - 55 * minute))", active: true)))
        post(1, .broadcast(.init(broadcastId: "tanker", severity: .act, text: "Water tanker at Gate 2, 5 pm", source: .seen_by_lead,
                                 at: now - 30 * minute, expiresAt: now + 180 * minute)))
        post(3, .offer(.init(offerId: "charging", kind: .charging, note: "Phone charging until 9 pm")))
        post(8, .offer(.init(offerId: "tap", kind: .water, note: "Shared water tap", place: point(120, 0))))
        post(10, .offer(.init(offerId: "aid", kind: .first_aid, note: "Trained in first aid")))
        post(1, .rally(.init(rallyId: "garden", label: "Front garden", place: point(90, 130))))
        return out
    }

    private static func device(_ flat: Int) -> String { "device-\(flat)" }
}
