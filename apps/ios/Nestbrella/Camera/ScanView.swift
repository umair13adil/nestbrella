import NestEngine
import NestVault
import SwiftUI

/// Scan things one after another, check the short list, then save.
struct ScanView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    var box: StorageContainer?
    @State private var review = ScanReview()
    @State private var camera: Bool?
    @State private var note = "Point at a barcode"
    @State private var last: (code: String, at: Date)?
    @State private var beeps = 0
    @State private var describing: ScanReview.Row?
    @State private var typing = false
    @State private var confirmClose = false

    var body: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .bottomLeading) {
                Color.night
                if camera == true { ScannerView(mode: .products, onRead: read) } else if camera == false { noCamera }
                if camera == true {
                    Text(note).font(.headline).foregroundStyle(.white).padding(12)
                        .background(Color.night, in: RoundedRectangle(cornerRadius: 12)).padding(20)
                        .accessibilityAddTraits(.updatesFrequently)
                }
            }
            .overlay(alignment: .top) { header }
            .frame(maxHeight: .infinity)
            .clipped()
            list
        }
        .background(Color.mist)
        .task { camera = await ScannerView.allowCamera() && ScannerView.isReady }
        .sensoryFeedback(.success, trigger: beeps)
        .interactiveDismissDisabled(!review.rows.isEmpty)
        .sheet(item: $describing) { row in DescribeForm(row: row) { review.describe(row.id, $0) } }
        .sheet(isPresented: $typing) { ItemForm(item: .blank(.food, box: box?.id)) }
        .confirmationDialog("Leave without saving these items?", isPresented: $confirmClose, titleVisibility: .visible) {
            Button("Leave", role: .destructive) { dismiss() }
        }
    }

    private var header: some View {
        HStack {
            Text(box.map { "Add to \($0.label)" } ?? "Scan to add").font(.heading(26)).foregroundStyle(.white).accessibilityAddTraits(.isHeader)
            Spacer()
            Button { if review.rows.isEmpty { dismiss() } else { confirmClose = true } } label: {
                Image(systemName: "xmark").font(.headline).foregroundStyle(.white).frame(width: 48, height: 48).background(Color.night, in: Circle())
            }
            .accessibilityLabel("Close")
        }
        .padding(20)
    }

    private var noCamera: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("The camera is not available").font(.headline)
            Text("You can allow it in the phone's Settings, or type items instead.")
            #if DEBUG
            // The simulator has no camera, so made-up products stand in for real ones.
            HStack {
                ForEach(model.catalogue.samples, id: \.barcode) { sample in
                    Button(sample.need == .water ? "Bottle" : sample.each > 1000 ? "Powder" : "Tin") {
                        last = nil
                        read(.barcode(sample.barcode)); read(.text("BEST BEFORE \(sample.label)"))
                    }
                    .buttonStyle(FilledButton(fill: .eventTile, text: .white, border: .white))
                }
            }
            #endif
        }
        .foregroundStyle(.white)
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }

    private var list: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("Check before saving")
            ScrollView {
                VStack(spacing: 0) {
                    if review.rows.isEmpty {
                        Text("Scanned items wait here. Then point at the date on the label.").foregroundStyle(Color.slate)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ForEach(review.rows.reversed()) { row in rowView(row) }
                }
            }
            Button(review.rows.isEmpty ? "Save" : "Save \(plural(review.rows.count, "item", "items"))") {
                model.update { review.save(to: &$0, containerId: box?.id) }
                dismiss()
            }
            .buttonStyle(.night).disabled(!review.canSave)
            HStack {
                Button("Type it instead") { typing = true }.foregroundStyle(Color.dusk).frame(minHeight: 44)
                Spacer()
                Text("Photos are not kept").font(.subheadline).foregroundStyle(Color.slate)
            }
        }
        .padding(20)
        .frame(height: 430)
        .background(Color.mist)
    }

    @ViewBuilder private func rowView(_ row: ScanReview.Row) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Rectangle().fill(Color.line).frame(height: 1)
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.product?.name ?? "New barcode").font(.headline)
                    if let q = row.question { Text("Label says \(q.text). Which date is it?").font(.subheadline.bold()) }
                    else { Text(row.expires.map { "Use by \(dateText($0))" } ?? "No date yet").font(.subheadline).foregroundStyle(Color.slate) }
                }
                Spacer()
                Stepper("Number of \(row.product?.name ?? "items")", value: Binding(get: { row.qty }, set: { review.setQty(row.id, $0) }), in: 1...999)
                    .labelsHidden()
                Text("\(row.qty)").font(.headline.monospacedDigit()).frame(minWidth: 24)
                Menu {
                    if row.expires != nil { Button("Remove the date") { review.clearDate(row.id) } }
                    Button("Remove from the list", role: .destructive) { review.remove(row.id) }
                } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44) }
                    .accessibilityLabel("More for \(row.product?.name ?? "this barcode")")
            }
            if let q = row.question {
                HStack(spacing: 10) {
                    ForEach(q.dates, id: \.self) { date in
                        Button(dateText(date)) { review.answer(row.id, date) }.buttonStyle(.outline)
                    }
                }
            }
            if row.product == nil { Button("Say what this is") { describing = row }.buttonStyle(.outline) }
        }
        .padding(.bottom, 10)
    }

    private func read(_ reading: ScannerView.Reading) {
        switch reading {
        case .barcode(let code):
            // The same barcode counts again only after a moment, so one tin is not added twice.
            if let last, last.code == code, Date().timeIntervalSince(last.at) < 2 { return }
            last = (code, Date())
            review.add(barcode: code, known: model.vault.knownBarcodes, samples: model.catalogue.samples)
            beeps += 1
            note = "Added. Point at its date or the next one"
        case .text(let text):
            for line in text.split(separator: "\n") {
                if let date = findLabelDate(in: String(line)), review.add(date: date) {
                    beeps += 1
                    note = date.dates.count > 1 ? "Which date is it? Choose below" : "Date read. Point at the next one"
                    return
                }
            }
        }
    }
}

/// Asked once for each unknown barcode. The answer is remembered on this phone.
private struct DescribeForm: View {
    @Environment(AppModel.self) private var model
    var row: ScanReview.Row
    var done: (KnownProduct) -> Void
    @State private var line = ""
    @State private var product = KnownProduct(name: "", need: .food, unit: .kcal, each: 0)
    var body: some View {
        FormSheet(title: "What is this?", canSave: !product.name.trimmingCharacters(in: .whitespaces).isEmpty && product.each > 0, save: { done(product) }) {
            Section("Type it in one line") {
                TextField("Oats 500 g", text: $line).onSubmit(read)
                Button("Fill in the form", action: read).disabled(line.isEmpty)
            }
            Section {
                TextField("Name", text: $product.name)
                Picker("Used for", selection: $product.need) { ForEach(Need.addable, id: \.self) { Text($0.title) } }
                    .onChange(of: product.need) { _, need in product.unit = need.unit; if need.unit == .count { product.each = 1 } }
                if product.unit != .count {
                    LabeledContent("In each (\(product.unit.rawValue))") {
                        TextField("0", value: $product.each, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    }
                }
            } footer: { Text("Nestbrella remembers this barcode on this phone. It never looks it up online.") }
        }
    }
    private func read() {
        guard let q = readQuickAdd(line, model.catalogue.items)?.item else { return }
        product = KnownProduct(name: q.name, need: q.need, unit: q.unit, each: q.each)
    }
}
