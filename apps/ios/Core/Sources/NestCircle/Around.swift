import Foundation

public struct Spot: Equatable, Sendable {
    public var lat: Double
    public var lon: Double
    public init(lat: Double, lon: Double) { self.lat = lat; self.lon = lon }

    private static let earth = 6_371_000.0
    public func distance(to other: Spot) -> Double {
        let a = lat * .pi / 180, b = other.lat * .pi / 180
        let dLat = b - a, dLon = (other.lon - lon) * .pi / 180
        let h = pow(sin(dLat / 2), 2) + cos(a) * cos(b) * pow(sin(dLon / 2), 2)
        return 2 * Spot.earth * asin(min(1, sqrt(h)))
    }
    /// Degrees clockwise from north, 0 to 360.
    public func bearing(to other: Spot) -> Double {
        let a = lat * .pi / 180, b = other.lat * .pi / 180, dLon = (other.lon - lon) * .pi / 180
        let angle = atan2(sin(dLon) * cos(b), cos(a) * sin(b) - sin(a) * cos(b) * cos(dLon)) * 180 / .pi
        return angle < 0 ? angle + 360 : angle
    }
    public func moved(metres: Double, bearing: Double) -> Spot {
        let r = bearing * .pi / 180
        return Spot(lat: lat + metres * cos(r) / Spot.earth * 180 / .pi,
                    lon: lon + metres * sin(r) / (Spot.earth * cos(lat * .pi / 180)) * 180 / .pi)
    }
}

/// How to point someone at a place without claiming more precision than a phone has.
public struct Direction: Equatable, Sendable {
    public enum Turn: Equatable, Sendable { case ahead, left, right, behind }
    /// Phone location cannot pick out one door, so arrows stop here.
    public static let closeMetres = 20.0

    public var isClose: Bool
    /// Rounded to 10 m, or to 100 m from 1 km.
    public var metres: Int
    public var bearing: Double
    /// -180 to 180 from where the phone points, or nil without a compass.
    public var relative: Double?
    public var turn: Turn?

    public init(from here: Spot, accuracy: Double, heading: Double?, to there: Spot) {
        let distance = here.distance(to: there)
        isClose = distance <= max(Direction.closeMetres, min(accuracy, 50))
        let step = distance >= 1000 ? 100.0 : 10.0
        metres = Int(max(step, (distance / step).rounded() * step))
        let b = here.bearing(to: there)
        bearing = b
        let r = heading.map { ((b - $0 + 540).truncatingRemainder(dividingBy: 360)) - 180 }
        relative = r
        turn = r.map { abs($0) <= 20 ? .ahead : abs($0) >= 135 ? .behind : $0 < 0 ? .left : .right }
    }
}

/// Decides which label the middle of the screen points at. The card stays for one second
/// after its label leaves the frame, so shaky hands do not make it flicker.
public struct Pointer: Equatable, Sendable {
    public struct Seen: Equatable, Sendable {
        public var payload: String
        public var x: Double
        public var y: Double
        public init(payload: String, x: Double, y: Double) { self.payload = payload; self.x = x; self.y = y }
    }
    public static let hold: TimeInterval = 1
    public private(set) var target: String?
    private var lastSeen: Date = .distantPast
    public init() {}

    /// `reach` is how far from the middle a label may be and still count as pointed at.
    public mutating func update(_ seen: [Seen], centre: (x: Double, y: Double), reach: Double, now: Date) {
        func distance(_ s: Seen) -> Double { hypot(s.x - centre.x, s.y - centre.y) }
        if let nearest = seen.filter({ distance($0) <= reach }).min(by: { distance($0) < distance($1) }) {
            target = nearest.payload
            lastSeen = now
        } else if now.timeIntervalSince(lastSeen) > Pointer.hold {
            target = nil
        }
    }
}
