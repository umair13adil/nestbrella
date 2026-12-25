import NestEngine
import NestVault
import SwiftUI

/// Three short questions, no typing and no account.
struct SetupView: View {
    @Environment(AppModel.self) private var model
    @State private var step = 0
    @State private var people: [AgeBand: Int] = [.adult: 2]
    @State private var dwelling = Dwelling.apartment
    @State private var hazards: Set<Hazard> = [.outage, .water_cut]
    @State private var rough: [String: Int] = [:]

    private static let roughItems: [(id: String, title: String, symbol: String)] = [
        ("water", "5 L bottles of water", "waterbottle"), ("rice", "1 kg bags of rice or flour", "bag"),
        ("beans", "Tins of food", "cylinder"), ("power-bank", "Power banks", "battery.75percent"),
        ("torch", "Torches", "flashlight.on.fill"),
    ]

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    switch step {
                    case 0: welcome
                    case 1: home
                    case 2: risks
                    default: supplies
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(20)
            }
            VStack(spacing: 10) {
                Button(step == 0 ? "Start with my home" : step == 3 ? "Show my first job" : "Next") { next() }
                    .buttonStyle(.night)
                    .disabled(step == 1 && people.values.reduce(0, +) == 0)
                if step == 0 {
                    Button("Look at a sample home first") {
                        model.finishSetup(.sampleHome(model.pack, today: model.today))
                    }
                    .buttonStyle(.outline)
                } else {
                    Button("Back") { step -= 1 }.frame(minHeight: 48)
                }
            }
            .padding(20)
        }
        .background(Color.mist)
    }

    private var welcome: some View {
        Group {
            BrandMark().padding(10).frame(width: 88, height: 88).background(Color.night, in: RoundedRectangle(cornerRadius: 20))
            Text("Ready at home.\nReady together.").font(.heading(34)).accessibilityAddTraits(.isHeader)
            Text("Three quick questions, then one small job for this week.").font(.title3)
            Label("No account. Your lists stay on this phone, encrypted.", systemImage: "lock")
            Label("A planning aid, not an emergency service.", systemImage: "info.circle")
        }
    }

    private var home: some View {
        Group {
            Text("Who lives at home?").font(.heading(30)).accessibilityAddTraits(.isHeader)
            Text("This sets how much water and food you need. Names are not asked.").foregroundStyle(Color.slate)
            Card {
                ForEach(AgeBand.allCases, id: \.self) { band in
                    Counter(title: band.title, count: Binding(get: { people[band] ?? 0 }, set: { people[band] = $0 }), max: 20)
                }
            }
            SectionTitle("What kind of home?")
            Picker("Home", selection: $dwelling) { ForEach(Dwelling.allCases, id: \.self) { Text($0.title) } }
                .pickerStyle(.segmented)
        }
    }

    private var risks: some View {
        Group {
            Text("What could happen where you live?").font(.heading(30)).accessibilityAddTraits(.isHeader)
            Text("Pick any. You can change this later.").foregroundStyle(Color.slate)
            HazardGrid(selected: $hazards)
        }
    }

    private var supplies: some View {
        Group {
            Text("What do you have now?").font(.heading(30)).accessibilityAddTraits(.isHeader)
            Text("A rough answer is fine. You can scan things in later.").foregroundStyle(Color.slate)
            Card {
                ForEach(Self.roughItems, id: \.id) { item in
                    Counter(title: item.title, symbol: item.symbol,
                            count: Binding(get: { rough[item.id] ?? 0 }, set: { rough[item.id] = $0 }), max: 99)
                }
            }
        }
    }

    private func next() {
        if step < 3 { step += 1; return }
        var v = PersonalVault(rulePackId: model.pack.id, targetDays: model.pack.targetDays)
        v.household.people = AgeBand.allCases.flatMap { band in (0..<(people[band] ?? 0)).map { _ in Person(band: band) } }
        v.household.dwelling = dwelling
        v.household.hazards = Hazard.allCases.filter(hazards.contains)
        for item in model.catalogue.items {
            guard let n = rough[item.id], n > 0 else { continue }
            v.inventory.append(InventoryItem(need: item.need, name: item.name, qty: Double(n), each: item.each, unit: item.unit,
                                             light: item.tag == "light" ? true : nil, enteredBy: .rough))
        }
        model.finishSetup(v)
    }
}

struct HazardGrid: View {
    @Binding var selected: Set<Hazard>
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 10)], spacing: 10) {
            ForEach(Hazard.allCases, id: \.self) { hazard in
                let on = selected.contains(hazard)
                Button { if on { selected.remove(hazard) } else { selected.insert(hazard) } } label: {
                    Label(hazard.title, systemImage: on ? "checkmark" : "plus")
                }
                .buttonStyle(FilledButton(fill: on ? .night : .white, text: on ? .white : .night, border: .night))
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

struct Counter: View {
    var title: String
    var symbol: String?
    @Binding var count: Int
    var max: Int
    var body: some View {
        HStack(spacing: 10) {
            if let symbol { Image(systemName: symbol).frame(width: 28).accessibilityHidden(true) }
            Text(title).font(.headline)
            Spacer(minLength: 4)
            step("minus", "Fewer \(title)", count > 0) { count -= 1 }
            Text("\(count)").font(.title3.bold().monospacedDigit()).frame(minWidth: 30)
            step("plus", "More \(title)", count < max) { count += 1 }
        }
        .accessibilityElement(children: .contain)
    }
    private func step(_ symbol: String, _ label: String, _ enabled: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.headline).frame(width: 48, height: 48)
                .background(Color.mist, in: Circle())
        }
        .buttonStyle(.plain).disabled(!enabled).opacity(enabled ? 1 : 0.35).accessibilityLabel(label)
    }
}
