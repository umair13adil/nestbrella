import NestEngine
import NestVault
import SwiftUI

struct TodayView: View {
    @Environment(AppModel.self) private var model
    @State private var why: ReadyTask?
    @State private var adding: AddSheet?
    @State private var showEvent = false
    @State private var showSettings = false
    @State private var showAnyway = false

    var body: some View {
        let week = model.week
        NavigationStack {
            Page(title: title(week)) {
                if model.vault.sample { sampleNote }
                if let first = week.tasks.first ?? (showAnyway ? week.next : nil) {
                    jobCard(first)
                    ForEach(week.tasks.dropFirst()) { task in otherJob(task) }
                } else { doneCard(week) }
                Button { showEvent = true } label: { Label("Something is happening now", systemImage: "bolt.slash") }
                    .buttonStyle(.outline)
                section("Your days of cover") {
                    ForEach(model.covers, id: \.need) { cover in
                        Row(title: cover.need.title, detail: "\(daysText(cover.days)) of \(cover.targetDays) days") {
                            LitWindows(levels: windows(cover.days, cover.targetDays))
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                if !model.expiring.isEmpty {
                    section("Use or refill soon") {
                        ForEach(model.expiring.prefix(4)) { Row(title: $0.item.name, detail: dateNote($0.item, model.today)) }
                    }
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }.accessibilityLabel("Settings")
                }
            }
        }
        .sheet(item: $why) { WhyView(task: $0) }
        .sheet(item: $adding) { $0.view }
        .sheet(isPresented: $showSettings) { SettingsView() }
        .fullScreenCover(isPresented: $showEvent) { EventView() }
    }

    private func title(_ week: AppModel.Week) -> String {
        switch week.tasks.count {
        case 0: return week.next == nil ? "Nothing to do" : "Done for this week"
        case 1: return "One job this week"
        default: return "\(week.tasks.count) small jobs this week"
        }
    }

    private func section<C: View>(_ title: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) { SectionTitle(title); VStack(spacing: 0) { content() } }
    }

    private var sampleNote: some View {
        Card {
            Text("This is a made-up home. Look around, then start with yours.").font(.headline)
            Button("Start with my home") { model.eraseEverything() }.buttonStyle(.night)
        }
    }

    private func jobCard(_ task: ReadyTask) -> some View {
        let words = TaskWords(task, people: model.vault.household.people.count)
        return Card(fill: .night) {
            HStack(alignment: .top, spacing: 12) {
                Text(words.title).font(.heading(25)).foregroundStyle(.white).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                BrandMark().frame(width: 52, height: 52)
            }
            Text(words.detail).foregroundStyle(Color.onNight)
            Button(words.button) { act(on: task) }.buttonStyle(.lamp)
            Button("Why this one?") { why = task }
                .foregroundStyle(.white).underline().frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private func otherJob(_ task: ReadyTask) -> some View {
        let words = TaskWords(task, people: model.vault.household.people.count)
        return Card {
            Text(words.title).font(.headline)
            Text(words.detail).font(.subheadline).foregroundStyle(Color.slate)
            Button(words.button) { act(on: task) }.buttonStyle(.outline)
            Button("Why this one?") { why = task }.foregroundStyle(Color.dusk).frame(minHeight: 44)
        }
    }

    private func doneCard(_ week: AppModel.Week) -> some View {
        Card(fill: .night) {
            HStack(alignment: .top) {
                Text(week.doneCount > 0 ? "\(plural(week.doneCount, "job", "jobs")) finished this week" : "No gaps found by the rules")
                    .font(.heading(25)).foregroundStyle(.white)
                Spacer(minLength: 0)
                BrandMark().frame(width: 52, height: 52)
            }
            Text(week.next == nil ? "Check your dates now and then." : "The next one can wait until next week.").foregroundStyle(Color.onNight)
            if week.next != nil { Button("Do one more now") { showAnyway = true }.buttonStyle(.lamp) }
        }
    }

    private func act(on task: ReadyTask) {
        showAnyway = false
        switch task.id {
        case "water":
            guard let s = task.supply else { return }
            let refill = addMonths(model.today, model.pack.refillWaterAfterMonths)
            model.update {
                $0.inventory.append(InventoryItem(need: .water, name: "Filled water bottles", qty: Double(s.steps), each: s.stepAmount,
                                                  unit: .L, expires: refill, refill: true, enteredBy: .manual))
            }
        case "power":
            guard let s = task.supply else { return }
            model.update {
                $0.inventory.append(InventoryItem(need: .power, name: "Power bank, 10,000 mAh", qty: Double(s.steps),
                                                  each: s.stepAmount, unit: .Wh, enteredBy: .manual))
            }
        case "food": adding = .choose
        case "light": adding = .item(InventoryItem(need: .comms, name: "Torch", qty: 1, each: 1, unit: .count, light: true, enteredBy: .manual))
        case "emergency-number": adding = .number
        case "contact": adding = .contact(Contact(outOfArea: true))
        case "meeting-point": adding = .rally(PrivateRallyPoint())
        case "shutoffs": adding = .shutoffs
        case "print-pack": adding = .print
        default: model.tab = .plan
        }
    }
}

/// Every form that can open as a sheet from more than one screen.
enum AddSheet: Identifiable {
    case choose, scan(StorageContainer?), item(InventoryItem), number, contact(Contact), rally(PrivateRallyPoint), shutoffs, household, print
    var id: String {
        switch self {
        case .choose: return "choose"
        case .scan: return "scan"
        case .item(let i): return i.id
        case .number: return "number"
        case .contact(let c): return c.id
        case .rally(let r): return r.id
        case .shutoffs: return "shutoffs"
        case .household: return "household"
        case .print: return "print"
        }
    }
    @MainActor @ViewBuilder var view: some View {
        switch self {
        case .choose: ChooseAddView()
        case .scan(let box): ScanView(box: box)
        case .item(let item): ItemForm(item: item)
        case .number: NumberForm()
        case .contact(let c): ContactForm(contact: c)
        case .rally(let r): RallyForm(point: r)
        case .shutoffs: ShutoffForm()
        case .household: HouseholdForm()
        case .print: PrintView()
        }
    }
}

private struct ChooseAddView: View {
    @State private var typing = false
    @State private var scanning = false
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Add food").font(.heading(25))
            Button("Scan to add") { scanning = true }.buttonStyle(.night)
            Button("Type it") { typing = true }.buttonStyle(.outline)
        }
        .padding(20)
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Color.mist)
        .presentationDetents([.height(260), .large])
        .sheet(isPresented: $scanning, onDismiss: { dismiss() }) { ScanView(box: nil) }
        .sheet(isPresented: $typing, onDismiss: { dismiss() }) { ItemForm(item: .blank(.food)) }
    }
}

/// The rule, the sum and the source behind a task.
struct WhyView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    var task: ReadyTask
    var body: some View {
        NavigationStack {
            Page(title: "Why this one?") {
                Card {
                    if let supply = task.supply, let cover = model.cover(supply.need) {
                        CoverSum(cover: cover, people: model.vault.household.people.count)
                        Text("Your target of \(plural(cover.targetDays, "day", "days")) needs \(amount(cover.perDay * Double(cover.targetDays), cover.unit)). You are \(amount(cover.gap, cover.unit)) short.")
                        SourceNote(rate: cover.rate)
                    } else {
                        Text("Your plan does not have this yet.").font(.headline)
                    }
                }
                Card {
                    SectionTitle("How jobs are ordered")
                    Text("1. What matters most for staying safe\n2. The biggest gap\n3. The quickest\n4. The cheapest")
                    Text("A week holds about \(model.pack.weekMinutes) minutes. There is no hidden score and no AI.").foregroundStyle(Color.slate)
                    if !model.pack.reviewed {
                        Text("These rules are a draft that no expert has reviewed yet. Checked against their sources on \(dateText(model.pack.checkedOn)).")
                            .foregroundStyle(Color.slate)
                    }
                }
            }
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}

struct CoverSum: View {
    var cover: Cover
    var people: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("How we worked it out").font(.headline)
            Text(cover.rate.per == .person
                ? "\(amount(cover.have, cover.unit)) ÷ (\(plural(people, "person", "people")) × \(amount(cover.rate.amount, cover.unit)) a day)"
                : "\(amount(cover.have, cover.unit)) ÷ \(amount(cover.rate.amount, cover.unit)) a day for the home")
            Text("= \(daysText(cover.days)) days")
            if cover.expired > 0 { Text("\(amount(cover.expired, cover.unit)) past its date is not counted.").font(.subheadline) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color.mist, in: RoundedRectangle(cornerRadius: 12))
        .accessibilityElement(children: .combine)
    }
}

struct SourceNote: View {
    var rate: Rate
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(rate.source.says).font(.subheadline)
            if let url = rate.source.url.flatMap(URL.init(string:)) {
                Link(rate.source.title, destination: url).font(.subheadline).foregroundStyle(Color.dusk).frame(minHeight: 44)
            } else {
                Text(rate.source.title).font(.subheadline).foregroundStyle(Color.slate)
            }
        }
    }
}
