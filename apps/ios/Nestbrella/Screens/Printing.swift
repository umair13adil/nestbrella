import CoreImage.CIFilterBuiltins
import NestVault
import SwiftUI

/// A PDF that exists only while it is being shared.
struct PrintedFile: Identifiable {
    let url: URL
    var id: URL { url }
    func delete() { try? FileManager.default.removeItem(at: url) }
}

enum Printer {
    private static let page = CGRect(x: 0, y: 0, width: 595, height: 842) // A4

    @MainActor static func plan(_ vault: PersonalVault, today: IsoDate) -> PrintedFile? {
        write("Home plan", [AnyView(PlanPage(vault: vault, today: today))])
    }

    @MainActor static func labels(_ boxes: [StorageContainer]) -> PrintedFile? {
        let pages = stride(from: 0, to: boxes.count, by: 6).map { start in AnyView(LabelPage(boxes: Array(boxes[start..<min(start + 6, boxes.count)]))) }
        return write("Box labels", pages)
    }

    @MainActor private static func write(_ name: String, _ pages: [AnyView]) -> PrintedFile? {
        let data = UIGraphicsPDFRenderer(bounds: page).pdfData { context in
            for view in pages {
                context.beginPage()
                let renderer = ImageRenderer(content: view.frame(width: page.width, height: page.height, alignment: .topLeading)
                    .foregroundStyle(.black).environment(\.dynamicTypeSize, .large))
                renderer.render { _, draw in
                    // SwiftUI draws from the bottom left, UIKit pages start at the top left.
                    context.cgContext.translateBy(x: 0, y: page.height)
                    context.cgContext.scaleBy(x: 1, y: -1)
                    draw(context.cgContext)
                }
            }
        }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(name).pdf")
        guard (try? data.write(to: url, options: [.atomic, .completeFileProtection])) != nil else { return nil }
        return PrintedFile(url: url)
    }

    static func qr(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let small = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 12, y: 12)),
              let image = CIContext().createCGImage(small, from: small.extent) else { return nil }
        return UIImage(cgImage: image)
    }
}

private struct LabelPage: View {
    var boxes: [StorageContainer]
    var body: some View {
        LazyVGrid(columns: [GridItem(.fixed(250)), GridItem(.fixed(250))], spacing: 20) {
            ForEach(boxes) { box in
                VStack(spacing: 6) {
                    if let image = Printer.qr(box.markerId) { Image(uiImage: image).interpolation(.none).resizable().frame(width: 170, height: 170) }
                    Text(box.label).font(.heading(20)).lineLimit(1)
                }
                .frame(width: 250, height: 235)
                .overlay { RoundedRectangle(cornerRadius: 8).stroke(.gray, style: StrokeStyle(lineWidth: 0.5, dash: [4])) }
            }
        }
        .padding(32)
    }
}

private struct PlanPage: View {
    var vault: PersonalVault
    var today: IsoDate
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Our home plan").font(.heading(28))
            Text("Made on \(dateText(today)). Keep it where everyone can find it.").font(.system(size: 12))
            part("Emergency number", [vault.emergencyNumber.isEmpty ? "Write it here: ____________________" : vault.emergencyNumber])
            part("People to call", vault.contacts.map { "\($0.name)   \($0.phone)\($0.outOfArea ? "   (out of town)" : "")" })
            part("Where to meet", vault.rallyPoints.map { $0.label + ($0.directions.isEmpty ? "" : ": \($0.directions)") })
            part("Where to turn things off", vault.shutoffs.map { "\($0.kind.title): \($0.where)" })
            part("Where our light is", vault.inventory.filter { $0.light == true }.map { item in
                item.name + (vault.containers.first { $0.id == item.containerId }.map { ", in \($0.label)" } ?? "")
            })
            Spacer()
            Text("Nestbrella is a planning aid, not an emergency service.").font(.system(size: 10))
        }
        .padding(44)
    }
    private func part(_ title: String, _ lines: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.heading(16))
            ForEach(lines.isEmpty ? ["________________________________"] : Array(lines.prefix(8)), id: \.self) { Text($0).font(.system(size: 15)).lineLimit(2) }
        }
    }
}

struct PrintView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var file: PrintedFile?
    var body: some View {
        NavigationStack {
            Page(title: "Print your home plan") {
                Card {
                    Text("One page with your emergency number, contacts, meeting places, shut-offs and where the light is.")
                    Text("It does not list your supplies. The page is private, so choose who gets a copy.").foregroundStyle(Color.slate)
                }
                Button("Print or save") { file = Printer.plan(model.vault, today: model.today) }.buttonStyle(.night)
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
        .sheet(item: $file) { file in
            ShareSheet(items: [file.url]) { completed in
                if completed { model.update { $0.printedOn = model.today } }
                file.delete()
            }
            .onDisappear { file.delete() }
        }
    }
}
