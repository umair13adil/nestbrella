import NestCircle
import NestEngine
import NestShare
import NestVault
import SwiftUI

/// Point the camera at a labelled box, or outside at places people chose to share.
struct LookAroundView: View {
    enum Side { case boxes, outside }
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var side = Side.boxes
    @State private var camera: Bool?
    @State private var showList = false
    @State private var opened: Opened?

    enum Opened: Identifiable {
        case box(StorageContainer), lobby
        var id: String { if case .box(let b) = self { return b.id } else { return "lobby" } }
    }

    var body: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                switch side {
                case .boxes: BoxFinder(camera: camera) { opened = $0 }
                case .outside: OutsideFinder(camera: camera == true)
                }
                HStack {
                    Text("Look around").font(.heading(30)).foregroundStyle(.white).shadow(radius: 4).accessibilityAddTraits(.isHeader)
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").font(.headline).foregroundStyle(.white).frame(width: 48, height: 48).background(Color.night, in: Circle())
                    }
                    .accessibilityLabel("Close")
                }
                .padding(20)
            }
            .frame(maxHeight: .infinity)
            .clipped()
            panel
        }
        .background(Color.mist)
        .task { camera = await ScannerView.allowCamera() }
        .onDisappear { Torch.set(false); model.circle.forgetPlace() }
        .sheet(item: $opened) { target in
            NavigationStack {
                Group {
                    switch target {
                    case .box(let box): BoxView(box: box)
                    case .lobby: LobbyView()
                    }
                }
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Back to the camera") { opened = nil } } }
            }
        }
        .sheet(isPresented: $showList) {
            NavigationStack {
                Group { if side == .boxes { BoxesView() } else { PlacesList() } }
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Back to the camera") { showList = false } } }
            }
        }
    }

    private var panel: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) { choice("My boxes", .boxes); choice("Outside", .outside) }
            Label(note, systemImage: side == .boxes ? "lock" : "circle.hexagongrid").font(.callout)
            Button("Show as a list") { showList = true }.buttonStyle(.outline)
        }
        .padding(20)
    }
    private var note: String {
        if side == .outside { return "People choose to add a place each time. Nobody is tracked." }
        return model.vault.containers.isEmpty ? "No labels yet? Add a box, print its label and stick it on."
            : "Only this phone can see what is in your boxes."
    }
    private func choice(_ title: String, _ value: Side) -> some View {
        Button(title) { side = value }
            .buttonStyle(FilledButton(fill: side == value ? .night : .white, text: side == value ? .white : .night, border: .night))
            .accessibilityAddTraits(side == value ? .isSelected : [])
    }
}

// MARK: Boxes

/// The middle of the screen is the pointer. One yellow card opens on the box it points at,
/// and other labels show only a name.
private struct BoxFinder: View {
    @Environment(AppModel.self) private var model
    var camera: Bool?
    var open: (LookAroundView.Opened) -> Void
    @State private var seen: [Pointer.Seen] = []
    @State private var pointer = Pointer()
    @State private var places: [String: CGPoint] = [:]
    @State private var dark = false
    @State private var torch = false

    var body: some View {
        GeometryReader { geo in
            let centre = CGPoint(x: geo.size.width / 2, y: geo.size.height * 0.58)
            ZStack {
                if camera == true && ScannerView.isReady { ScannerView(mode: .labels, onLabels: { seen = $0 }) }
                else if camera == false { PracticeShelf(codes: practiceCodes, onLabels: { seen = $0 }) }
                else { Color.night }

                ForEach(seen.filter { $0.payload != pointer.target }, id: \.payload) { s in
                    if let name = name(of: s.payload) { chip(name).position(x: s.x, y: s.y - 70) }
                }
                if let target = pointer.target, let at = places[target] {
                    Corners().stroke(Color.lamp, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                        .frame(width: 96, height: 96).position(at)
                    card(target).frame(width: 240)
                        .position(x: min(max(at.x, 140), geo.size.width - 140), y: max(at.y - 130, 150))
                } else {
                    Corners().stroke(Color.lamp, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                        .frame(width: 170, height: 170).position(centre)
                    hint(dark ? "Too dark to read a label" : "Point at a label").position(x: centre.x, y: centre.y + 118)
                }
                if camera == true {
                    Button(torch ? "Turn off the light" : dark ? "Turn on the light" : "Light") { torch.toggle(); Torch.set(torch) }
                        .buttonStyle(FilledButton(fill: dark ? .lamp : .night, text: dark ? .night : .white, wide: false))
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing).padding(16)
                }
            }
            .task(id: geo.size) {
                // A steady tick, so a card can close even when nothing new is seen.
                while !Task.isCancelled {
                    pointer.update(seen, centre: (centre.x, centre.y), reach: 150, now: Date())
                    for s in seen { places[s.payload] = CGPoint(x: s.x, y: s.y) }
                    dark = seen.isEmpty && camera == true && Torch.tooDark
                    try? await Task.sleep(for: .milliseconds(100))
                }
            }
        }
        .background(Color.night)
        .clipped()
    }

    private var practiceCodes: [(String, String)] {
        model.vault.containers.map { ($0.markerId, $0.label) } + (model.circle.joined ? [(SampleCircle.lobbyMarker, "Lobby board")] : [])
    }
    private func box(_ code: String) -> StorageContainer? { model.vault.containers.first { $0.markerId == code } }
    private func isLobby(_ code: String) -> Bool { model.circle.joined && code == SampleCircle.lobbyMarker }
    private func name(of code: String) -> String? { box(code)?.label ?? (isLobby(code) ? "Lobby board" : nil) }

    @ViewBuilder private func card(_ code: String) -> some View {
        if let box = box(code) {
            let s = BoxSummary(box, model)
            yellow(box.label, s.contents, s.key) { open(.box(box)) }
        } else if isLobby(code) {
            let c = model.circle.state
            yellow("Lobby board", "\(model.circle.name), \(c.count(.said(.ok))) homes OK", plural(c.requests.count, "home needs a hand", "homes need a hand")) { open(.lobby) }
        } else {
            hint("Not one of your labels")
        }
    }
    private func yellow(_ title: String, _ line: String, _ key: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(line).lineLimit(2)
                Text(key).bold().lineLimit(2)
            }
            .font(.callout).multilineTextAlignment(.leading).foregroundStyle(Color.night)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14).background(Color.lamp, in: RoundedRectangle(cornerRadius: 14))
        }
        .accessibilityHint("Opens everything inside")
    }
    private func chip(_ text: String) -> some View {
        Text(text).font(.subheadline.bold()).padding(.horizontal, 10).padding(.vertical, 6).background(.white, in: RoundedRectangle(cornerRadius: 10))
    }
    private func hint(_ text: String) -> some View {
        Text(text).font(.headline).foregroundStyle(.white).padding(12).background(Color.night, in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct Corners: Shape {
    func path(in r: CGRect) -> Path {
        let n = r.width * 0.28
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY + n)); p.addLine(to: CGPoint(x: r.minX, y: r.minY)); p.addLine(to: CGPoint(x: r.minX + n, y: r.minY))
        p.move(to: CGPoint(x: r.maxX - n, y: r.minY)); p.addLine(to: CGPoint(x: r.maxX, y: r.minY)); p.addLine(to: CGPoint(x: r.maxX, y: r.minY + n))
        p.move(to: CGPoint(x: r.maxX, y: r.maxY - n)); p.addLine(to: CGPoint(x: r.maxX, y: r.maxY)); p.addLine(to: CGPoint(x: r.maxX - n, y: r.maxY))
        p.move(to: CGPoint(x: r.minX + n, y: r.maxY)); p.addLine(to: CGPoint(x: r.minX, y: r.maxY)); p.addLine(to: CGPoint(x: r.minX, y: r.maxY - n))
        return p
    }
}

/// A drawn shelf to drag when there is no camera. It feeds the same pointer as the real one.
private struct PracticeShelf: View {
    var codes: [(code: String, name: String)]
    var onLabels: ([Pointer.Seen]) -> Void
    @State private var offset = 0.0
    @GestureState private var drag = 0.0
    private let gap = 220.0

    var body: some View {
        GeometryReader { geo in
            let y = geo.size.height * 0.62
            ZStack {
                Color(hex: 0x2A3B50)
                Color(hex: 0x8A6B4C).frame(height: 14).position(x: geo.size.width / 2, y: y + 79)
                ForEach(Array(codes.enumerated()), id: \.element.code) { i, item in
                    RoundedRectangle(cornerRadius: 4).fill(Color(hex: i % 2 == 0 ? 0xA37B50 : 0x6F8296)).frame(width: 164, height: 150)
                        .overlay { if let image = Printer.qr(item.code) { Image(uiImage: image).interpolation(.none).resizable().frame(width: 64, height: 64) } }
                        .position(x: x(i, geo.size.width), y: y)
                }
                Text(codes.isEmpty ? "No camera here, and no boxes yet" : "No camera here. Drag the shelf to try it")
                    .font(.subheadline).foregroundStyle(.white).position(x: geo.size.width / 2, y: 92)
            }
            .contentShape(Rectangle())
            .gesture(DragGesture().updating($drag) { v, s, _ in s = v.translation.width }
                .onEnded { offset = min(0, max(offset + $0.translation.width, -gap * Double(max(0, codes.count - 1)))) })
            .onChange(of: offset + drag, initial: true) { report(geo.size.width, y) }
        }
        .accessibilityElement().accessibilityLabel("Practice shelf. The list has the same boxes.")
    }
    private func x(_ i: Int, _ width: Double) -> Double { width / 2 + Double(i) * gap + offset + drag }
    private func report(_ width: Double, _ y: Double) {
        onLabels(codes.enumerated().compactMap { i, item in
            let at = x(i, width)
            return (0...width).contains(at) ? Pointer.Seen(payload: item.code, x: at, y: y) : nil
        })
    }
}

/// What the lobby board's code opens. A phone outside the circle only sees "Not one of your labels".
struct LobbyView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        Page(title: "Lobby board", subtitle: "Only circle members see this. A stranger gets nothing.") {
            StatusCounts(state: model.circle.state)
            RequestList()
            OfferList()
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
