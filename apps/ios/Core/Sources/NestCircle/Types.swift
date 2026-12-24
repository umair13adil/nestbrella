import Foundation

// What neighbours can see. Every value here was typed or chosen for sharing.
// This module has no dependencies, so it cannot read private data. See packages/circle/src/types.ts.

public enum Role: String, Codable, Sendable { case lead, responder, member }
public enum Status: String, Codable, CaseIterable, Sendable {
    case ok = "OK", needWater = "NEED_WATER", needPower = "NEED_POWER", needMedical = "NEED_MEDICAL", canHelp = "CAN_HELP"
    public var isNeed: Bool { self == .needWater || self == .needPower || self == .needMedical }
}

/// Always typed or tapped by the person sharing it. The app never tracks anyone.
public enum Place: Codable, Equatable, Sendable {
    case marker(id: String)
    case point(lat: Double, lon: Double, accuracyM: Double)

    private enum Key: String, CodingKey { case by, markerId, lat, lon, accuracyM }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        if try c.decode(String.self, forKey: .by) == "marker" {
            self = .marker(id: try c.decode(String.self, forKey: .markerId))
        } else {
            self = .point(lat: try c.decode(Double.self, forKey: .lat), lon: try c.decode(Double.self, forKey: .lon),
                          accuracyM: try c.decode(Double.self, forKey: .accuracyM))
        }
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        switch self {
        case .marker(let id): try c.encode("marker", forKey: .by); try c.encode(id, forKey: .markerId)
        case .point(let lat, let lon, let accuracy):
            try c.encode("point", forKey: .by)
            try c.encode(lat, forKey: .lat); try c.encode(lon, forKey: .lon); try c.encode(accuracy, forKey: .accuracyM)
        }
    }
}

public enum OfferKind: String, Codable, CaseIterable, Sendable {
    case first_aid, nurse, electrical_solar, mechanic, charging, water, fridge, transport, other
}
public enum Severity: String, Codable, Sendable { case info, act, urgent }
public enum BroadcastSource: String, Codable, Sendable { case official, seen_by_lead, unconfirmed }

/// Milliseconds since 1970, as in the web app.
public typealias Millis = Double
public extension Date {
    var millis: Millis { (timeIntervalSince1970 * 1000).rounded() }
    init(millis: Millis) { self.init(timeIntervalSince1970: millis / 1000) }
}

public struct ProfileBody: Codable, Equatable, Sendable {
    public var displayName: String
    public var unitLabel: String?
    public init(displayName: String, unitLabel: String? = nil) { self.displayName = displayName; self.unitLabel = unitLabel }
}
public struct OfferBody: Codable, Equatable, Sendable {
    public var offerId: String
    public var active: Bool
    public var kind: OfferKind
    public var note: String?
    public var place: Place?
    public init(offerId: String, active: Bool = true, kind: OfferKind, note: String? = nil, place: Place? = nil) {
        self.offerId = offerId; self.active = active; self.kind = kind; self.note = note; self.place = place
    }
}
public struct StatusBody: Codable, Equatable, Sendable {
    public var status: Status
    public var at: Millis
    public var note: String?
    public var place: Place?
    public var placeExpiresAt: Millis?
    public init(status: Status, at: Millis, note: String? = nil, place: Place? = nil, placeExpiresAt: Millis? = nil) {
        self.status = status; self.at = at; self.note = note; self.place = place; self.placeExpiresAt = placeExpiresAt
    }
}
public struct BroadcastBody: Codable, Equatable, Sendable {
    public var broadcastId: String
    public var severity: Severity
    public var text: String
    public var source: BroadcastSource
    public var sourceUrl: String?
    public var at: Millis
    public var expiresAt: Millis
    public var replaces: String?
    public init(broadcastId: String, severity: Severity, text: String, source: BroadcastSource, sourceUrl: String? = nil,
                at: Millis, expiresAt: Millis, replaces: String? = nil) {
        self.broadcastId = broadcastId; self.severity = severity; self.text = text; self.source = source
        self.sourceUrl = sourceUrl; self.at = at; self.expiresAt = expiresAt; self.replaces = replaces
    }
}
public struct RallyBody: Codable, Equatable, Sendable {
    public var rallyId: String
    public var label: String
    public var active: Bool
    public var place: Place?
    public init(rallyId: String, label: String, active: Bool = true, place: Place? = nil) {
        self.rallyId = rallyId; self.label = label; self.active = active; self.place = place
    }
}
public struct ClaimBody: Codable, Equatable, Sendable {
    public var requestId: String
    public var active: Bool
    public init(requestId: String, active: Bool) { self.requestId = requestId; self.active = active }
}
public struct MemberBody: Codable, Equatable, Sendable {
    public enum Op: String, Codable, Sendable { case add, remove, role }
    public var op: Op
    public var deviceId: String
    public var householdId: String
    public var role: Role?
    public init(op: Op, deviceId: String, householdId: String, role: Role? = nil) {
        self.op = op; self.deviceId = deviceId; self.householdId = householdId; self.role = role
    }
}

public enum CircleBody: Codable, Equatable, Sendable {
    case profile(ProfileBody), offer(OfferBody), status(StatusBody), broadcast(BroadcastBody)
    case rally(RallyBody), claim(ClaimBody), member(MemberBody)

    private enum Key: String, CodingKey { case t }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        switch try c.decode(String.self, forKey: .t) {
        case "profile": self = .profile(try ProfileBody(from: decoder))
        case "offer": self = .offer(try OfferBody(from: decoder))
        case "status": self = .status(try StatusBody(from: decoder))
        case "broadcast": self = .broadcast(try BroadcastBody(from: decoder))
        case "rally": self = .rally(try RallyBody(from: decoder))
        case "claim": self = .claim(try ClaimBody(from: decoder))
        case "member": self = .member(try MemberBody(from: decoder))
        default: throw DecodingError.dataCorruptedError(forKey: .t, in: c, debugDescription: "Unknown event")
        }
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        switch self {
        case .profile(let b): try c.encode("profile", forKey: .t); try b.encode(to: encoder)
        case .offer(let b): try c.encode("offer", forKey: .t); try b.encode(to: encoder)
        case .status(let b): try c.encode("status", forKey: .t); try b.encode(to: encoder)
        case .broadcast(let b): try c.encode("broadcast", forKey: .t); try b.encode(to: encoder)
        case .rally(let b): try c.encode("rally", forKey: .t); try b.encode(to: encoder)
        case .claim(let b): try c.encode("claim", forKey: .t); try b.encode(to: encoder)
        case .member(let b): try c.encode("member", forKey: .t); try b.encode(to: encoder)
        }
    }
}

public struct OpenedEvent: Codable, Equatable, Sendable {
    public var v = 1
    public var circleId: String
    /// Device id of the author.
    public var author: String
    /// Per author, no gaps.
    public var seq: Int
    /// Merge order. Ties are broken by author id.
    public var lamport: Int
    /// Empty until events are signed.
    public var prev = ""
    public var body: CircleBody
    public var sig = ""
    /// Marks an event that only leads and responders could open.
    public var sealed: Bool?
    public init(circleId: String, author: String, seq: Int, lamport: Int, body: CircleBody, sealed: Bool = false) {
        self.circleId = circleId; self.author = author; self.seq = seq; self.lamport = lamport
        self.body = body; self.sealed = sealed ? true : nil
    }
}

public enum Limits {
    public static let noteChars = 140
    public static let statusPerHour = 10
    public static let okFresh: Millis = 12 * 3_600_000
    public static let place: Millis = 12 * 3_600_000
    public static let broadcastMax: Millis = 72 * 3_600_000
}
