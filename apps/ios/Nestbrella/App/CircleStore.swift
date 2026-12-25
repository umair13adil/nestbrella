import Foundation
import NestCircle
import NestShare
import NestVault
import Observation

/// The circle on this phone. Until syncing exists it is a made-up building, and nothing is sent.
/// It has its own file and key, so leaving deletes both and never touches the vault.
@MainActor @Observable
final class CircleStore {
    private struct Saved: Codable {
        var me = newId()
        var household = newId()
        var base: Millis
        var mine: [OpenedEvent] = []
    }
    private var saved: Saved?
    private(set) var now = Date().millis
    /// Where the phone is while the outdoor view is open. Only in memory, only to place the samples.
    private(set) var here: Spot?
    private let file = SealedFile(url: Storage.folder.appendingPathComponent("circle"))

    var joined: Bool { saved != nil }
    let name = SampleCircle.name

    var state: CircleState {
        guard let saved else { return buildCircle([], now: now) }
        let others = SampleCircle.events(me: saved.me, myHousehold: saved.household, now: saved.base, near: here)
        return buildCircle(others + saved.mine, now: now)
    }
    var myHousehold: String? { saved?.household }
    var me: HouseholdView? { state.households.first { $0.householdId == saved?.household } }
    var myOffers: [ShownOffer] { state.offers.filter { $0.householdId == saved?.household } }
    var statusesThisHour: Int {
        Set((saved?.mine ?? []).compactMap { event -> Millis? in
            if case .status(let s) = event.body, s.at > now - 3_600_000 { return s.at }
            return nil
        }).count
    }

    func load() {
        guard file.exists, let key = try? KeyStore.read("circle") else { return }
        saved = try? file.load(Saved.self, key: key)
        refresh()
    }

    func refresh() {
        now = Date().millis
        // Keeps the sample recent, so it does not look like everyone went quiet overnight.
        if let base = saved?.base, now - base > 3 * 3_600_000 { saved?.base = now; save() }
    }

    func join(profile: ShareDraft) throws {
        now = Date().millis
        saved = Saved(base: now)
        do { try send([profile]) } catch { leave(); throw error }
    }

    func leave() {
        saved = nil
        here = nil
        try? file.delete()
        KeyStore.delete("circle")
    }

    /// Only confirmed drafts from the share gate get in here.
    func send(_ drafts: [ShareDraft]) throws {
        guard var s = saved else { return }
        for draft in drafts {
            let (body, sealed) = try draft.release()
            let seq = s.mine.count + 1
            s.mine.append(OpenedEvent(circleId: SampleCircle.id, author: s.me, seq: seq, lamport: 10_000 + seq, body: body, sealed: sealed))
        }
        saved = s
        now = Date().millis
        save()
    }

    func placeSamples(near spot: Spot) { if here == nil { here = spot } }
    func forgetPlace() { here = nil }

    private func save() {
        guard let saved, let key = try? KeyStore.readOrCreate("circle") else { return }
        try? file.save(saved, key: key)
    }
}
