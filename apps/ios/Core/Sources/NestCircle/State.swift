import Foundation

public enum ShownStatus: Equatable, Hashable, Sendable {
    case said(Status)
    /// An OK older than 12 hours.
    case notConfirmed
    case noReply
}

public struct HouseholdView: Equatable, Identifiable, Sendable {
    public var householdId: String
    public var displayName: String
    public var unitLabel: String?
    public var shown: ShownStatus
    public var at: Millis?
    public var note: String?
    public var place: Place?
    public var id: String { householdId }
}
public struct HelpRequest: Equatable, Identifiable, Sendable {
    public var requestId: String
    public var householdId: String
    public var who: String
    public var status: Status
    public var at: Millis
    public var note: String?
    public var place: Place?
    public var placeExpiresAt: Millis?
    /// Household ids of the people who said they are on it.
    public var helpers: [String]
    public var id: String { requestId }
}
public struct ShownBroadcast: Equatable, Identifiable, Sendable {
    public var body: BroadcastBody
    public var from: String
    public var id: String { body.broadcastId }
}
public struct ShownOffer: Equatable, Identifiable, Sendable {
    public var body: OfferBody
    public var householdId: String
    public var who: String
    public var id: String { body.offerId }
}
public struct CircleState: Equatable, Sendable {
    public struct Member: Equatable, Sendable { public var householdId: String; public var role: Role }
    public var roles: [String: Member] = [:]
    public var households: [HouseholdView] = []
    public var requests: [HelpRequest] = []
    public var broadcasts: [ShownBroadcast] = []
    public var offers: [ShownOffer] = []
    public var rallies: [RallyBody] = []

    public func count(_ shown: ShownStatus) -> Int { households.filter { $0.shown == shown }.count }
}

/// Sealed events are readable by leads, responders and their own author.
public func readable(_ events: [OpenedEvent], by device: String, role: Role) -> [OpenedEvent] {
    role == .member ? events.filter { $0.sealed != true || $0.author == device } : events
}

/// Rebuilds the circle from its events. Every device runs this and checks roles for itself,
/// so a modified client cannot broadcast to anyone else. Events can arrive in any order,
/// by any route, more than once. Mirrors packages/circle/src/state.ts.
public func buildCircle(_ events: [OpenedEvent], now: Millis) -> CircleState {
    struct EventKey: Hashable { let author: String; let seq: Int }
    var seen = Set<EventKey>()
    let ordered = events
        .sorted { ($0.lamport, $0.author, $0.seq) < ($1.lamport, $1.author, $1.seq) }
        .filter { seen.insert(EventKey(author: $0.author, seq: $0.seq)).inserted }

    var roles: [String: CircleState.Member] = [:]
    var joinOrder: [String] = []
    var removed = Set<String>()
    var profile: [String: ProfileBody] = [:]
    var status: [String: StatusBody] = [:]
    var statusTimes: [String: [Millis]] = [:]
    var offers: [(household: String, body: OfferBody)] = []
    var broadcasts: [(household: String, body: BroadcastBody)] = []
    var rallies: [RallyBody] = []
    var claims: [String: [(household: String, active: Bool)]] = [:]

    for event in ordered {
        let author = event.author
        if case .member(let body) = event.body {
            let founding = roles.isEmpty && removed.isEmpty && body.op == .add && body.deviceId == author
            guard founding || roles[author]?.role == .lead else { continue }
            switch body.op {
            case .remove:
                roles[body.deviceId] = nil
                joinOrder.removeAll { $0 == body.deviceId }
                removed.insert(body.deviceId)
            case .add where !removed.contains(body.deviceId):
                if roles[body.deviceId] == nil { joinOrder.append(body.deviceId) }
                roles[body.deviceId] = .init(householdId: body.householdId, role: founding ? .lead : body.role ?? .member)
            case .role:
                if let role = body.role { roles[body.deviceId]?.role = role }
            default: break
            }
            continue
        }
        guard let member = roles[author] else { continue }
        let home = member.householdId
        switch event.body {
        case .profile(let body): profile[home] = body
        case .status(let body):
            var times = (statusTimes[author] ?? []).filter { $0 > body.at - 3_600_000 }
            // A sealed copy of the same status shares its time and is not a second change.
            if !times.contains(body.at) {
                if times.count >= Limits.statusPerHour { break }
                times.append(body.at)
            }
            statusTimes[author] = times
            status[home] = body
        case .offer(let body):
            if let i = offers.firstIndex(where: { $0.body.offerId == body.offerId }) {
                if offers[i].household == home { offers[i].body = body }
            } else { offers.append((home, body)) }
        case .claim(let body):
            var list = claims[body.requestId] ?? []
            if let i = list.firstIndex(where: { $0.household == home }) { list[i].active = body.active }
            else { list.append((home, body.active)) }
            claims[body.requestId] = list
        case .broadcast(var body):
            guard member.role == .lead else { break }
            broadcasts.removeAll { $0.body.broadcastId == body.replaces || $0.body.broadcastId == body.broadcastId }
            body.expiresAt = min(body.expiresAt, body.at + Limits.broadcastMax)
            broadcasts.append((home, body))
        case .rally(let body):
            guard member.role == .lead else { break }
            rallies.removeAll { $0.rallyId == body.rallyId }
            rallies.append(body)
        case .member: break
        }
    }

    var ids: [String] = []
    for device in joinOrder { if let id = roles[device]?.householdId, !ids.contains(id) { ids.append(id) } }
    func name(_ id: String) -> String {
        if let unit = profile[id]?.unitLabel, !unit.isEmpty { return unit }
        return profile[id]?.displayName ?? "Unnamed home"
    }

    var state = CircleState(roles: roles)
    state.households = ids.map { id in
        var view = HouseholdView(householdId: id, displayName: profile[id]?.displayName ?? "Unnamed home",
                                 unitLabel: profile[id]?.unitLabel, shown: .noReply)
        guard let s = status[id] else { return view }
        // An OK goes stale. A need never disappears on its own.
        view.shown = s.status == .ok && now - s.at > Limits.okFresh ? .notConfirmed : .said(s.status)
        view.at = s.at
        view.note = s.note
        if let place = s.place, let until = s.placeExpiresAt, until > now { view.place = place }
        return view
    }
    state.requests = state.households.compactMap { h in
        guard case .said(let s) = h.shown, s.isNeed, let at = h.at else { return nil }
        let requestId = "\(h.householdId):\(Int64(at))"
        let helpers = (claims[requestId] ?? [])
            .filter { $0.active && ids.contains($0.household) && $0.household != h.householdId }.map(\.household)
        return HelpRequest(requestId: requestId, householdId: h.householdId, who: name(h.householdId), status: s, at: at,
                           note: h.note, place: h.place, placeExpiresAt: h.place == nil ? nil : status[h.householdId]?.placeExpiresAt,
                           helpers: helpers)
    }
    // Medical first, then requests nobody has picked up, then the oldest.
    .sorted {
        ($0.status == .needMedical ? 0 : 1, $0.helpers.count, $0.at) < ($1.status == .needMedical ? 0 : 1, $1.helpers.count, $1.at)
    }
    state.broadcasts = broadcasts.filter { $0.body.expiresAt > now }.sorted { $0.body.at > $1.body.at }
        .map { ShownBroadcast(body: $0.body, from: profile[$0.household]?.displayName ?? "A lead") }
    state.offers = offers.filter { $0.body.active && ids.contains($0.household) }
        .map { ShownOffer(body: $0.body, householdId: $0.household, who: name($0.household)) }
    state.rallies = rallies.filter(\.active)
    return state
}

/// SMS is not private, so the template carries no names and no medical detail.
public func statusSms(unit: String, status: Status, people: Int, time: String) -> String {
    let u = String(unit.uppercased().unicodeScalars.filter { ("A"..."Z").contains($0) || ("0"..."9").contains($0) }.prefix(8).map(Character.init))
    return "PREP \(u.isEmpty ? "X" : u) \(status.rawValue.replacingOccurrences(of: "_", with: " ")) \(people)P \(time)"
}
