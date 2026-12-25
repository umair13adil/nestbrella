import NestEngine
import NestVault
import SwiftUI

struct PlanView: View {
    @Environment(AppModel.self) private var model
    @State private var sheet: AddSheet?

    var body: some View {
        let v = model.vault
        NavigationStack {
            Page(title: "Your plan", subtitle: "Only on this phone") {
                section("Emergency number") {
                    open(.number) {
                        Row(title: v.emergencyNumber.isEmpty ? "Not saved yet" : v.emergencyNumber, detail: "Typed by you. Check it again when you travel.") { edit }
                    }
                }
                section("Home") {
                    open(.household) {
                        Row(title: plural(v.household.people.count, "person", "people"), detail: "\(v.household.dwelling.title), planning for \(plural(v.household.targetDays, "day", "days"))") { edit }
                    }
                }
                section("People to call") {
                    ForEach(v.contacts) { c in
                        open(.contact(c)) { Row(title: c.name, detail: c.phone + (c.outOfArea ? ", out of town" : "")) { edit } }
                    }
                    add("Add a contact", .contact(Contact()))
                }
                section("Where to meet") {
                    ForEach(v.rallyPoints) { r in
                        open(.rally(r)) { Row(title: r.label, detail: r.directions.isEmpty ? nil : r.directions) { edit } }
                    }
                    add("Add a place", .rally(PrivateRallyPoint()))
                }
                section("Where to turn things off") {
                    ForEach(v.shutoffs, id: \.kind) { Row(title: $0.kind.title, detail: $0.where) }
                    add(v.shutoffs.isEmpty ? "Write it down" : "Change", .shutoffs)
                }
                section("Short guides") {
                    ForEach(Guide.all) { guide in
                        NavigationLink { GuideView(guide: guide) } label: {
                            Row(title: guide.title, detail: guide.summary) { Image(systemName: "chevron.forward") }
                        }
                        .buttonStyle(.plain)
                    }
                }
                Card {
                    SectionTitle("On paper")
                    Text(v.printedOn.map { "Last made on \(dateText($0))." } ?? "One page with your numbers, places and shut-offs.")
                    Button("Make the page") { sheet = .print }.buttonStyle(.night)
                }
            }
        }
        .sheet(item: $sheet) { $0.view }
    }

    private var edit: some View { Image(systemName: "pencil").foregroundStyle(Color.dusk) }
    private func section<C: View>(_ title: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) { SectionTitle(title); VStack(alignment: .leading, spacing: 0) { content() } }
    }
    private func open<C: View>(_ target: AddSheet, @ViewBuilder _ label: () -> C) -> some View {
        Button { sheet = target } label: { label().contentShape(Rectangle()) }.buttonStyle(.plain)
    }
    private func add(_ title: String, _ target: AddSheet) -> some View {
        Button { sheet = target } label: { Label(title, systemImage: "plus") }.foregroundStyle(Color.dusk).font(.headline).frame(minHeight: 48)
    }
}

/// A form in a sheet with Cancel and Save.
struct FormSheet<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    var title: String
    var canSave = true
    var save: () -> Void
    @ViewBuilder var content: Content
    var body: some View {
        NavigationStack {
            Form { content }
                .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) { Button("Save") { save(); dismiss() }.disabled(!canSave) }
                }
        }
    }
}

private func trimmed(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

struct NumberForm: View {
    @Environment(AppModel.self) private var model
    @State private var number = ""
    var body: some View {
        FormSheet(title: "Emergency number", save: { model.update { $0.emergencyNumber = trimmed(number) } }) {
            Section { TextField("Number", text: $number).keyboardType(.phonePad) } footer: {
                Text("Nestbrella never guesses this number, because a wrong one could cost time. Check it on an official local source.")
            }
        }
        .onAppear { number = model.vault.emergencyNumber }
    }
}

struct ContactForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var contact: Contact
    var body: some View {
        FormSheet(title: "Contact", canSave: !trimmed(contact.name).isEmpty, save: save) {
            TextField("Name", text: $contact.name)
            TextField("Phone", text: $contact.phone).keyboardType(.phonePad)
            Toggle("Lives out of town", isOn: $contact.outOfArea)
            if model.vault.contacts.contains(where: { $0.id == contact.id }) {
                Button("Delete", role: .destructive) { model.update { v in v.contacts.removeAll { $0.id == contact.id } }; dismiss() }
            }
        }
    }
    private func save() {
        let c = contact
        model.update { v in if let i = v.contacts.firstIndex(where: { $0.id == c.id }) { v.contacts[i] = c } else { v.contacts.append(c) } }
    }
}

struct RallyForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var point: PrivateRallyPoint
    var body: some View {
        FormSheet(title: "Where to meet", canSave: !trimmed(point.label).isEmpty, save: save) {
            Section {
                TextField("Front gate", text: $point.label)
                TextField("How to get there", text: $point.directions, axis: .vertical)
            } footer: { Text("This never enters a circle.") }
            if model.vault.rallyPoints.contains(where: { $0.id == point.id }) {
                Button("Delete", role: .destructive) { model.update { v in v.rallyPoints.removeAll { $0.id == point.id } }; dismiss() }
            }
        }
    }
    private func save() {
        let p = point
        model.update { v in if let i = v.rallyPoints.firstIndex(where: { $0.id == p.id }) { v.rallyPoints[i] = p } else { v.rallyPoints.append(p) } }
    }
}

struct ShutoffForm: View {
    @Environment(AppModel.self) private var model
    @State private var places: [Shutoff.Kind: String] = [:]
    var body: some View {
        FormSheet(title: "Turning things off", save: {
            let list = Shutoff.Kind.allCases.compactMap { kind -> Shutoff? in
                let place = trimmed(places[kind] ?? "")
                return place.isEmpty ? nil : Shutoff(kind: kind, where: place)
            }
            model.update { $0.shutoffs = list }
        }) {
            Section {
                ForEach(Shutoff.Kind.allCases, id: \.self) { kind in
                    TextField("\(kind.title): under the sink, by the door", text: Binding(get: { places[kind] ?? "" }, set: { places[kind] = $0 }), axis: .vertical)
                        .accessibilityLabel("Where to turn off \(kind.title.lowercased())")
                }
            } footer: { Text("Write where each one is. If you turn gas off, only a qualified person should turn it back on.") }
        }
        .onAppear { for s in model.vault.shutoffs { places[s.kind] = s.where } }
    }
}

struct HouseholdForm: View {
    @Environment(AppModel.self) private var model
    @State private var counts: [AgeBand: Int] = [:]
    @State private var dwelling = Dwelling.apartment
    @State private var target = 3
    @State private var hazards: Set<Hazard> = []
    var body: some View {
        FormSheet(title: "Home", canSave: counts.values.reduce(0, +) > 0, save: save) {
            Section("Who lives here") {
                ForEach(AgeBand.allCases, id: \.self) { band in
                    Counter(title: band.title, count: Binding(get: { counts[band] ?? 0 }, set: { counts[band] = $0 }), max: 20)
                }
            }
            Section {
                Picker("Home", selection: $dwelling) { ForEach(Dwelling.allCases, id: \.self) { Text($0.title) } }
                Stepper("Plan for \(plural(target, "day", "days"))", value: $target, in: 1...14)
            }
            Section("What could happen") { HazardGrid(selected: $hazards) }
        }
        .onAppear {
            let h = model.vault.household
            for p in h.people { counts[p.band, default: 0] += 1 }
            dwelling = h.dwelling; target = h.targetDays; hazards = Set(h.hazards)
        }
    }
    private func save() {
        model.update { v in
            v.household.people = AgeBand.allCases.flatMap { band -> [Person] in
                let have = v.household.people.filter { $0.band == band }, n = counts[band] ?? 0
                return Array(have.prefix(n)) + (have.count..<max(have.count, n)).map { _ in Person(band: band) }
            }
            v.household.dwelling = dwelling
            v.household.targetDays = target
            v.household.hazards = Hazard.allCases.filter(hazards.contains)
        }
    }
}
