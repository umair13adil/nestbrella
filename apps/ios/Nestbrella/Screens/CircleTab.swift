import NestCircle
import NestShare
import SwiftUI

struct CircleTab: View {
    @Environment(AppModel.self) private var model
    @State private var updating = false
    var body: some View {
        NavigationStack {
            if model.circle.joined { joined } else { JoinView() }
        }
        .sheet(isPresented: $updating) { StatusView() }
    }

    private var joined: some View {
        let c = model.circle.state
        return Page(title: model.circle.name, subtitle: "\(c.households.count) homes in this circle") {
            Label("A made-up circle on this phone. Nothing is sent to anyone.", systemImage: "info.circle").font(.callout)
            ForEach(c.broadcasts) { b in
                Card(fill: .dusk) {
                    Text(b.body.text).font(.heading(22))
                    Text("From \(b.from). \(b.body.source.words)")
                    Text("Notice ends \(clock(b.body.expiresAt))").bold()
                }
                .foregroundStyle(.white)
            }
            StatusCounts(state: c)
            RequestList()
            Button("Update my status") { updating = true }.buttonStyle(.night)
            OfferList()
            NavigationLink { SharingView() } label: { Text("What your circle sees") }.buttonStyle(.outline)
        }
    }
}

private extension BroadcastSource {
    var words: String { self == .official ? "Official notice." : self == .seen_by_lead ? "Seen in person." : "Not confirmed." }
}

private struct JoinView: View {
    @Environment(AppModel.self) private var model
    @State private var name = ""
    @State private var unit = ""
    @State private var failed = false
    var body: some View {
        Page(title: "Your circle", subtitle: "Neighbours, if you want") {
            Card {
                Text("See who is OK, who needs water and who can help.").font(.headline)
                Text("A circle never sees your supplies, contacts, meeting places or who lives with you.")
                Text("Real circles are not ready yet. This is a made-up building to try, and nothing leaves the phone.").foregroundStyle(Color.slate)
            }
            Card {
                SectionTitle("What neighbours would call you")
                TextField("A nickname is fine", text: $name).textFieldStyle(.roundedBorder).textContentType(.none).autocorrectionDisabled()
                TextField("Flat or house, if you want", text: $unit).textFieldStyle(.roundedBorder)
                Text("You do not need your real name.").font(.subheadline).foregroundStyle(Color.slate)
            }
            Button("Try the sample circle") {
                do { try model.circle.join(profile: profileDraft(displayName: name, unitLabel: unit).confirm()) } catch { failed = true }
            }
            .buttonStyle(.night)
        }
        .alert("The circle could not be opened", isPresented: $failed) { Button("OK") {} }
    }
}

struct StatusCounts: View {
    var state: CircleState
    var body: some View {
        let quiet = state.count(.noReply) + state.count(.notConfirmed)
        let all: [(Int, String)] = [(state.count(.said(.ok)), "OK"), (state.count(.said(.needWater)), "Water"), (state.count(.said(.needPower)), "Power"),
                                    (state.count(.said(.needMedical)), "Medical"), (state.count(.said(.canHelp)), "Can help"), (quiet, "No reply")]
        Card {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 66), alignment: .topLeading)], alignment: .leading, spacing: 14) {
                ForEach(all.filter { $0.0 > 0 }, id: \.1) { count, label in
                    VStack(alignment: .leading, spacing: 0) {
                        Text("\(count)").font(.largeTitle.bold())
                        Text(label).font(.subheadline).foregroundStyle(Color.slate)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}

struct RequestList: View {
    @Environment(AppModel.self) private var model
    @State private var failed = false
    var body: some View {
        let requests = model.circle.state.requests
        VStack(alignment: .leading, spacing: 8) {
            SectionTitle("Who needs a hand")
            if requests.isEmpty { Text("Nobody has asked for help.").foregroundStyle(Color.slate) }
            VStack(spacing: 0) {
                ForEach(requests) { r in
                    let mine = model.circle.myHousehold
                    let helping = mine.map(r.helpers.contains) ?? false
                    Row(title: "\(r.who) \(r.status.words.lowercased())", detail: detail(r, helping)) {
                        if r.householdId != mine {
                            Button(helping ? "Step back" : r.helpers.isEmpty ? "I can help" : "Join in") { claim(r, !helping) }.buttonStyle(.help)
                        }
                    }
                }
            }
        }
        .alert("That did not save", isPresented: $failed) { Button("OK") {} }
    }
    private func detail(_ r: HelpRequest, _ helping: Bool) -> String {
        let who = helping ? (r.helpers.count == 1 ? "You are on this" : "You and \(r.helpers.count - 1) more are on this")
            : r.helpers.isEmpty ? nil : "\(plural(r.helpers.count, "person is", "people are")) on this"
        return [who ?? ago(r.at, now: model.circle.now), r.note].compactMap { $0 }.joined(separator: ". ")
    }
    private func claim(_ r: HelpRequest, _ active: Bool) {
        do { try model.circle.send([claimDraft(requestId: r.requestId, active: active).confirm()]) } catch { failed = true }
    }
}

struct OfferList: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SectionTitle("What neighbours offer")
            VStack(spacing: 0) {
                ForEach(model.circle.state.offers) { o in Row(title: o.body.kind.words, detail: [o.body.note, o.who].compactMap { $0 }.joined(separator: ". ")) }
            }
            Text("Skills are self-reported. Nobody has checked them.").font(.subheadline).foregroundStyle(Color.slate)
        }
    }
}

/// Choose a status, see exactly what will be shared and with whom, then confirm.
struct StatusView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var status: Status = .ok
    @State private var note = ""
    @State private var addPlace = false
    @State private var compass = Compass()
    @State private var failed = false

    private var place: Place? {
        guard addPlace, status.isNeed, let s = compass.spot else { return nil }
        return .point(lat: s.lat, lon: s.lon, accuracyM: compass.accuracy.rounded())
    }

    var body: some View {
        let drafts = statusDrafts(status, at: Date().millis, note: note, place: place)
        let tooMany = model.circle.statusesThisHour >= Limits.statusPerHour
        NavigationStack {
            Page(title: "Update my status") {
                if status == .needMedical {
                    EmergencyCallButton()
                    Text("Call first. The circle does not replace emergency services.").font(.headline)
                }
                Picker("Status", selection: $status) { ForEach(Status.allCases, id: \.self) { Text($0.words) } }
                    .pickerStyle(.menu).font(.headline)
                TextField("Add a note, if you want", text: $note, axis: .vertical).textFieldStyle(.roundedBorder)
                    .onChange(of: note) { _, new in if new.count > Limits.noteChars { note = String(new.prefix(Limits.noteChars)) } }
                if status.isNeed {
                    Toggle("Add where I am now", isOn: $addPlace)
                        .onChange(of: addPlace) { _, on in if on { compass.start() } else { compass.stop() } }
                    if addPlace && compass.spot == nil {
                        Text(compass.denied ? "Location is off for Nestbrella in the phone's Settings." : "Finding where you are").foregroundStyle(Color.slate)
                    }
                }
                ForEach(Array(drafts.enumerated()), id: \.offset) { _, draft in
                    Card {
                        SectionTitle(draft.audience == .responders ? "Leads and responders see" : "Your whole circle sees")
                        ForEach(draft.preview, id: \.label) { line in
                            VStack(alignment: .leading) { Text(line.label).font(.subheadline).foregroundStyle(Color.slate); Text(line.value).font(.headline) }
                        }
                    }
                }
                if tooMany { Text("You have changed your status \(Limits.statusPerHour) times this hour. Try again a little later.").font(.headline) }
                Button("Share this") {
                    do { try model.circle.send(drafts.map { $0.confirm() }); dismiss() } catch { failed = true }
                }
                .buttonStyle(.night)
                .disabled(tooMany || (addPlace && status.isNeed && compass.spot == nil))
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .onDisappear { compass.stop() }
        .alert("That was not shared", isPresented: $failed) { Button("OK") {} }
    }
}

struct SharingView: View {
    @Environment(AppModel.self) private var model
    @State private var offering = false
    @State private var confirmLeave = false
    var body: some View {
        Page(title: "What your circle sees") {
            Card {
                SectionTitle("Shared, because you chose to")
                if let me = model.circle.me {
                    line("checkmark", "Your name", [me.displayName, me.unitLabel].compactMap { $0 }.joined(separator: ", "))
                    line("checkmark", "Your status", statusText(me))
                }
                ForEach(model.circle.myOffers) { o in
                    line("checkmark", "An offer", o.body.note ?? o.body.kind.words)
                    Button("Withdraw this offer") {
                        try? model.circle.send([offerDraft(id: o.id, kind: o.body.kind, note: o.body.note, active: false).confirm()])
                    }
                    .foregroundStyle(Color.dusk).frame(minHeight: 44)
                }
            }
            Card(fill: .night) {
                SectionTitle("Stays on this phone")
                ForEach(["Supplies and amounts", "Contacts", "Meeting places", "Who lives with you"], id: \.self) { line("lock", $0, "Never sent") }
            }
            .foregroundStyle(.white)
            Button("Offer something") { offering = true }.buttonStyle(.night)
            Button("Leave this circle") { confirmLeave = true }.buttonStyle(.outline)
        }
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $offering) { OfferForm() }
        .confirmationDialog("Leave the circle? Its data and key are deleted from this phone. Your own plan stays.", isPresented: $confirmLeave, titleVisibility: .visible) {
            Button("Leave", role: .destructive) { model.circle.leave() }
        }
    }
    private func statusText(_ me: HouseholdView) -> String {
        switch me.shown {
        case .noReply: return "Nothing yet"
        case .notConfirmed: return "OK, but older than 12 hours"
        case .said(let s): return "\(s.words), \(ago(me.at ?? 0, now: model.circle.now).lowercased())"
        }
    }
    private func line(_ symbol: String, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: symbol).frame(width: 24).foregroundStyle(symbol == "lock" ? Color.lamp : .night).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) { Text(title).font(.headline); Text(detail).font(.subheadline).opacity(0.85) }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct OfferForm: View {
    @Environment(AppModel.self) private var model
    @State private var kind = OfferKind.charging
    @State private var note = ""
    @State private var id = UUID().uuidString
    var body: some View {
        FormSheet(title: "Offer something", save: { try? model.circle.send([offerDraft(id: id, kind: kind, note: note).confirm()]) }) {
            Section {
                Picker("Offer", selection: $kind) { ForEach(OfferKind.allCases, id: \.self) { Text($0.words) } }
                TextField("Until 9 pm, for example", text: $note, axis: .vertical)
            } footer: { Text("Your whole circle sees the offer, this note and your name. Do not write how much you have stored.") }
        }
    }
}
