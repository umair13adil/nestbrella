import Foundation
import NestCircle

// The only bridge from the private vault to the circle. Everything that leaves the device is
// built here, previewed, and confirmed by the user. Mirrors packages/share/src/index.ts.

public enum ShareError: Error, Equatable { case notConfirmed, previewDoesNotMatch, mustBeSealed }

public struct ShareDraft: Equatable, Sendable {
    public enum Audience: Sendable { case circle, responders }
    public struct Line: Equatable, Sendable { public var label: String; public var value: String }
    public internal(set) var body: CircleBody
    /// `responders` means the event is sealed to leads and responders.
    public internal(set) var audience: Audience
    /// Every value that will leave the device.
    public internal(set) var preview: [Line]
    public internal(set) var confirmed = false

    init(_ body: CircleBody, _ audience: Audience) {
        self.body = body; self.audience = audience; preview = ShareDraft.preview(of: body)
    }

    public func confirm() -> ShareDraft { var d = self; d.confirmed = true; return d }

    /// Last check before anything is sent. Throws rather than sending something unexpected.
    public func release() throws -> (body: CircleBody, sealed: Bool) {
        guard confirmed else { throw ShareError.notConfirmed }
        guard preview == ShareDraft.preview(of: body) else { throw ShareError.previewDoesNotMatch }
        if audience == .circle, case .status(let s) = body, s.status == .needMedical || s.place != nil {
            throw ShareError.mustBeSealed
        }
        return (body, audience == .responders)
    }

    /// Written out by hand for each kind, so a new field cannot travel without appearing here.
    static func preview(of body: CircleBody) -> [Line] {
        func line(_ label: String, _ value: String?) -> Line? { value.map { Line(label: label, value: $0) } }
        func describe(_ place: Place?) -> String? {
            switch place {
            case .marker: return "Beside a printed label"
            case .point(let lat, let lon, _): return String(format: "One point: %.5f, %.5f", lat, lon)
            case nil: return nil
            }
        }
        switch body {
        case .profile(let b): return [line("Name", b.displayName), line("Home", b.unitLabel)].compactMap { $0 }
        case .offer(let b):
            return [line("Offer", b.kind.words), line("Note", b.note), line("Place", describe(b.place)),
                    b.active ? nil : line("Change", "Offer withdrawn")].compactMap { $0 }
        case .status(let b):
            return [line("Status", b.status.words), line("Note", b.note), line("Place", describe(b.place)),
                    b.place == nil ? nil : line("Place removed", "After 12 hours")].compactMap { $0 }
        case .claim(let b): return [Line(label: "Help", value: b.active ? "You are on it" : "You stepped back")]
        case .broadcast(let b): return [Line(label: "Notice", value: b.text)]
        case .rally(let b): return [line("Meeting point", b.label), line("Place", describe(b.place))].compactMap { $0 }
        case .member(let b): return [Line(label: "Membership", value: b.op.rawValue)]
        }
    }
}

private func clean(_ text: String?, _ max: Int) -> String? {
    let t = String((text ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(max))
    return t.isEmpty ? nil : t
}

public func profileDraft(displayName: String, unitLabel: String? = nil) -> ShareDraft {
    ShareDraft(.profile(.init(displayName: clean(displayName, 40) ?? "Unnamed home", unitLabel: clean(unitLabel, 20))), .circle)
}
public func offerDraft(id: String, kind: OfferKind, note: String? = nil, active: Bool = true) -> ShareDraft {
    ShareDraft(.offer(.init(offerId: id, active: active, kind: kind, note: clean(note, Limits.noteChars))), .circle)
}
public func claimDraft(requestId: String, active: Bool) -> ShareDraft {
    ShareDraft(.claim(.init(requestId: requestId, active: active)), .circle)
}

/// A medical request goes only to leads and responders. A place on any other request is
/// sent as a second, sealed copy, so the whole circle sees the need but not where.
public func statusDrafts(_ status: Status, at: Millis, note: String? = nil, place: Place? = nil) -> [ShareDraft] {
    let base = StatusBody(status: status, at: at, note: clean(note, Limits.noteChars))
    var located = base
    located.place = place
    located.placeExpiresAt = place == nil ? nil : at + Limits.place
    if status == .needMedical { return [ShareDraft(.status(located), .responders)] }
    if place != nil && status.isNeed { return [ShareDraft(.status(base), .circle), ShareDraft(.status(located), .responders)] }
    return [ShareDraft(.status(base), .circle)]
}

public extension Status {
    var words: String {
        switch self {
        case .ok: return "OK"
        case .needWater: return "Needs water"
        case .needPower: return "Needs power"
        case .needMedical: return "Needs medical help"
        case .canHelp: return "Can help"
        }
    }
}
public extension OfferKind {
    var words: String {
        switch self {
        case .first_aid: return "First aid"
        case .nurse: return "Nursing"
        case .electrical_solar: return "Electrical or solar"
        case .mechanic: return "Repairs"
        case .charging: return "Phone charging"
        case .water: return "Water"
        case .fridge: return "Fridge space"
        case .transport: return "Transport"
        case .other: return "Something else"
        }
    }
}
