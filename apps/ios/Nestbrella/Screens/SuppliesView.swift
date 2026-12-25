import NestEngine
import NestVault
import SwiftUI

struct SuppliesView: View {
    @Environment(AppModel.self) private var model
    @State private var sheet: AddSheet?
    @State private var looking = false

    var body: some View {
        NavigationStack {
            Page(title: "Supplies") {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) { scanButton; typeButton.frame(width: 110) }
                    VStack(spacing: 12) { scanButton; typeButton }
                }
                Button { looking = true } label: { Label("Look around", systemImage: "viewfinder") }.buttonStyle(.outline)
                ForEach(model.covers, id: \.need) { coverCard($0) }
                NavigationLink { BoxesView() } label: {
                    Row(title: "Storage boxes", detail: model.vault.containers.isEmpty ? "Label a box, then point the camera at it" : plural(model.vault.containers.count, "box", "boxes")) {
                        Image(systemName: "chevron.forward")
                    }
                }
                .buttonStyle(.plain)
                shelf
            }
        }
        .sheet(item: $sheet) { $0.view }
        .fullScreenCover(isPresented: $looking) { LookAroundView() }
    }

    private var scanButton: some View { Button("Scan to add") { sheet = .scan(nil) }.buttonStyle(.night) }
    private var typeButton: some View { Button("Type") { sheet = .item(.blank(.water)) }.buttonStyle(.outline) }

    private func coverCard(_ cover: Cover) -> some View {
        Card {
            ViewThatFits(in: .horizontal) {
                HStack { heading(cover); Spacer(minLength: 8); LitWindows(levels: windows(cover.days, cover.targetDays), width: 32) }
                VStack(alignment: .leading) { heading(cover); LitWindows(levels: windows(cover.days, cover.targetDays), width: 32) }
            }
            DisclosureGroup("How we worked it out") {
                VStack(alignment: .leading, spacing: 10) {
                    CoverSum(cover: cover, people: model.vault.household.people.count)
                    SourceNote(rate: cover.rate)
                }
                .padding(.top, 8)
            }
            .foregroundStyle(Color.dusk)
        }
    }
    private func heading(_ cover: Cover) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(cover.need.title).foregroundStyle(Color.slate)
            Text("\(daysText(cover.days)) of \(cover.targetDays) days").font(.title2.bold())
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var shelf: some View {
        VStack(alignment: .leading, spacing: 8) {
            SectionTitle("On the shelf")
            if model.vault.inventory.isEmpty {
                Text("Nothing here yet. Scan a tin or type one line, such as “2 x 5 L water”.").foregroundStyle(Color.slate)
            }
            VStack(spacing: 0) {
                ForEach(model.vault.inventory.sorted { ($0.need.order, $0.name) < ($1.need.order, $1.name) }) { item in
                    Button { sheet = .item(item) } label: { ItemRow(item: item) }.buttonStyle(.plain)
                }
            }
        }
    }
}

extension Need { var order: Int { Need.allCases.firstIndex(of: self)! } }

struct ItemRow: View {
    @Environment(AppModel.self) private var model
    var item: InventoryItem
    var body: some View {
        let soon = item.expires.map { daysBetween(model.today, $0) <= model.pack.expiringWithinDays } ?? false
        Row(title: item.name, detail: dateNote(item, model.today) ?? "No date", strongDetail: soon) {
            Text(item.need == .water ? amount(item.qty * item.each, .L) : plain(item.qty)).font(.headline)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Opens this item")
    }
}

extension InventoryItem {
    static func blank(_ need: Need, box: ID? = nil) -> InventoryItem {
        InventoryItem(need: need, name: "", qty: 1, each: 0, unit: need.unit, containerId: box, enteredBy: .manual)
    }
}

/// Adds or changes one item. The first field reads a whole line, so most people need no other.
struct ItemForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var item: InventoryItem
    @State private var line = ""
    @State private var unsure: [QuickAdd.Field] = []
    @State private var confirmDelete = false

    private var isNew: Bool { !model.vault.inventory.contains { $0.id == item.id } }
    private var canSave: Bool {
        !item.name.trimmingCharacters(in: .whitespaces).isEmpty && item.qty > 0 && item.each > 0
            && item.qty.isFinite && item.each.isFinite
    }

    var body: some View {
        NavigationStack {
            Form {
                if isNew && item.name.isEmpty || !line.isEmpty {
                    Section("Type it in one line") {
                        TextField("6 tins beans 400 g", text: $line).onSubmit(read)
                        Button("Fill in the form", action: read).disabled(line.isEmpty)
                    }
                }
                Section {
                    TextField("Name", text: $item.name)
                    Picker("Used for", selection: $item.need) { ForEach(Need.addable, id: \.self) { Text($0.title) } }
                        .onChange(of: item.need) { _, need in
                            item.unit = need.unit
                            if need.unit == .count, item.each == 0 { item.each = 1 }
                        }
                    LabeledContent("How many") { number($item.qty, unsure.contains(.qty)) }
                    if item.unit != .count {
                        LabeledContent("In each (\(item.unit.rawValue))") { number($item.each, unsure.contains(.each) || item.each == 0) }
                    }
                    if item.need == .comms {
                        Toggle("Gives light", isOn: Binding(get: { item.light == true }, set: { item.light = $0 ? true : nil }))
                    }
                } footer: {
                    if !unsure.isEmpty { Text("Check the highlighted fields. The line did not settle them.") }
                    else if item.need == .food { Text("The label shows kcal for 100 g. Multiply by the weight. 1 kg of dry rice is about 3,500 kcal.") }
                    else if item.need == .power { Text("A 10,000 mAh power bank gives about 22.5 Wh after losses.") }
                }
                Section {
                    Toggle("Has a date", isOn: Binding(
                        get: { item.expires != nil },
                        set: { item.expires = $0 ? addMonths(model.today, item.need == .water ? model.pack.refillWaterAfterMonths : 12) : nil
                            item.refill = $0 && item.need == .water ? true : nil }))
                    if let expires = item.expires {
                        DatePicker(item.refill == true ? "Refill on" : "Use by", selection: Binding(
                            get: { asDate(expires) }, set: { item.expires = localDate($0, timeZone: TimeZone(identifier: "UTC")!) }),
                            displayedComponents: .date)
                            .environment(\.timeZone, TimeZone(identifier: "UTC")!)
                        if item.need == .water {
                            Toggle("I filled this myself", isOn: Binding(get: { item.refill == true }, set: { item.refill = $0 ? true : nil }))
                        }
                    }
                    if !model.vault.containers.isEmpty {
                        Picker("Box", selection: $item.containerId) {
                            Text("Not in a box").tag(ID?.none)
                            ForEach(model.vault.containers.filter { $0.locked != true }) { Text($0.label).tag(ID?.some($0.id)) }
                        }
                    }
                }
                if !isNew { Section { Button("Delete this item", role: .destructive) { confirmDelete = true } } }
            }
            .navigationTitle(isNew ? "Add an item" : "Change item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save", action: save).disabled(!canSave) }
            }
            .confirmationDialog("Delete \(item.name)?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Delete", role: .destructive) {
                    model.update { v in v.inventory.removeAll { $0.id == item.id } }
                    dismiss()
                }
            }
        }
        .onAppear { if item.unit == .count, item.each == 0 { item.each = 1 } }
    }

    private func number(_ value: Binding<Double>, _ check: Bool) -> some View {
        TextField("0", value: value, format: .number)
            .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
            .padding(6).background(check ? Color.lamp.opacity(0.45) : .clear, in: RoundedRectangle(cornerRadius: 6))
    }

    private func read() {
        guard var quick = readQuickAdd(line, model.catalogue.items) else { return }
        quick.item.id = item.id
        quick.item.containerId = item.containerId
        quick.item.expires = item.expires
        item = quick.item
        unsure = quick.unsure
    }

    private func save() {
        let saved = item
        model.update { v in
            if let i = v.inventory.firstIndex(where: { $0.id == saved.id }) { v.inventory[i] = saved } else { v.inventory.append(saved) }
        }
        dismiss()
    }
}

// MARK: Boxes

struct BoxesView: View {
    @Environment(AppModel.self) private var model
    @State private var naming = false
    @State private var name = ""
    @State private var labels: PrintedFile?

    var body: some View {
        Page(title: "Storage boxes", subtitle: "Print a label for each box. It holds a random code, so a stranger who scans it learns nothing.") {
            VStack(spacing: 0) {
                ForEach(model.vault.containers) { box in
                    NavigationLink { BoxView(box: box) } label: {
                        Row(title: box.label, detail: BoxSummary(box, model).contents) { Image(systemName: "chevron.forward") }
                    }
                    .buttonStyle(.plain)
                }
            }
            Button("Add a box") { name = ""; naming = true }.buttonStyle(.night)
            if !model.vault.containers.isEmpty {
                Button("Print the labels") { labels = Printer.labels(model.vault.containers) }.buttonStyle(.outline)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .alert("Name this box", isPresented: $naming) {
            TextField("Kitchen box", text: $name)
            Button("Add") {
                let label = name.trimmingCharacters(in: .whitespaces)
                if !label.isEmpty { model.update { $0.containers.append(StorageContainer(label: label)) } }
            }
            Button("Cancel", role: .cancel) {}
        }
        .sheet(item: $labels) { file in ShareSheet(items: [file.url]) { _ in file.delete() }.onDisappear { file.delete() } }
    }
}

/// The few words that fit on a camera card.
struct BoxSummary {
    var contents: String
    var key: String
    @MainActor init(_ box: StorageContainer, _ model: AppModel) {
        if box.locked == true { contents = "Locked"; key = "Opens when the locked vault is ready"; return }
        let items = model.items(in: box)
        contents = items.isEmpty ? "Empty" : Array(NSOrderedSet(array: items.map(\.name))).prefix(3).map { "\($0)" }.joined(separator: ", ")
        let covers = model.pack.rates.compactMap { coverFor(model.vault.household, items, $0.need, model.pack, model.today) }.filter { $0.have > 0 }
        if let due = expiringItems(items, model.pack, model.today).first { key = "\(due.item.name): \((dateNote(due.item, model.today) ?? "").lowercased())" }
        else if let c = covers.first { key = "\(daysText(c.days)) days of \(c.need.title.lowercased())" }
        else { key = plural(items.count, "item", "items") }
    }
}

struct BoxView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    var box: StorageContainer
    @State private var sheet: AddSheet?
    @State private var takingOut = false
    @State private var confirmDelete = false

    var body: some View {
        let locked = box.locked == true
        let items = locked ? [] : model.items(in: box)
        Page(title: box.label, subtitle: locked ? "Medicines need a locked vault. That is not built yet, so nothing is stored here." : nil) {
            ForEach(model.pack.rates, id: \.need) { rate in
                if let c = coverFor(model.vault.household, items, rate.need, model.pack, model.today), c.have > 0 {
                    Card {
                        Text("\(rate.need.title) in this box").foregroundStyle(Color.slate)
                        HStack {
                            Text("\(daysText(c.days)) of \(c.targetDays) days").font(.title2.bold())
                            Spacer(minLength: 8)
                            LitWindows(levels: windows(c.days, c.targetDays))
                        }
                    }
                }
            }
            VStack(spacing: 0) {
                if items.isEmpty && !locked { Text("Nothing in this box yet.").foregroundStyle(Color.slate) }
                ForEach(items) { item in
                    if takingOut {
                        Row(title: item.name, detail: "\(plain(item.qty)) left") {
                            Button("Take one") { takeOne(item) }.buttonStyle(.help)
                        }
                    } else {
                        Button { sheet = .item(item) } label: { ItemRow(item: item) }.buttonStyle(.plain)
                    }
                }
            }
            if !locked { HStack(spacing: 12) {
                Button(takingOut ? "Finished" : "Take out") { takingOut.toggle() }.buttonStyle(.outline).disabled(items.isEmpty)
                Button("Add") { sheet = .scan(box) }.buttonStyle(.night)
            } }
            Button("Delete this box") { confirmDelete = true }.foregroundStyle(Color.dusk).frame(minHeight: 48)
        }
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $sheet) { $0.view }
        .confirmationDialog("Delete \(box.label)? Its items stay in your supplies.", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete the box", role: .destructive) {
                model.update { v in
                    v.containers.removeAll { $0.id == box.id }
                    for i in v.inventory.indices where v.inventory[i].containerId == box.id { v.inventory[i].containerId = nil }
                }
                dismiss()
            }
        }
    }

    private func takeOne(_ item: InventoryItem) {
        model.update { v in
            guard let i = v.inventory.firstIndex(where: { $0.id == item.id }) else { return }
            v.inventory[i].qty = max(0, v.inventory[i].qty - 1)
            if v.inventory[i].qty == 0 { v.inventory.remove(at: i) }
        }
    }
}
