import SwiftUI
import UIKit

// Colours and type from the brand document. Lamp is never text on a light background,
// and Signal is only for the emergency number and medical requests.
extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
    static let night = Color(hex: 0x14233A)
    static let mist = Color(hex: 0xEDF2F4)
    static let lamp = Color(hex: 0xFFC23D)
    static let dusk = Color(hex: 0x1D5F8A)
    static let slate = Color(hex: 0x4A5B70)
    static let signal = Color(hex: 0xA32A1C)
    static let line = Color(hex: 0xC5D0DA)
    static let onNight = Color(hex: 0xC9D6E4)
    static let eventBack = Color(hex: 0x0B1422)
    static let eventTile = Color(hex: 0x1B2C45)
}

extension Font {
    static func heading(_ size: CGFloat) -> Font { .custom("BricolageGrotesque-Bold", size: size, relativeTo: size > 26 ? .largeTitle : .title2) }
}

struct FilledButton: ButtonStyle {
    var fill: Color
    var text: Color
    var border: Color?
    var wide = true
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(text)
            .padding(.horizontal, 16).padding(.vertical, 10)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: 52)
            .background(fill, in: RoundedRectangle(cornerRadius: 12))
            .overlay { if let border { RoundedRectangle(cornerRadius: 12).strokeBorder(border, lineWidth: 2) } }
            .opacity(enabled ? configuration.isPressed ? 0.75 : 1 : 0.4)
            .contentShape(Rectangle())
    }
}
extension ButtonStyle where Self == FilledButton {
    static var lamp: FilledButton { .init(fill: .lamp, text: .night) }
    static var night: FilledButton { .init(fill: .night, text: .white) }
    static var outline: FilledButton { .init(fill: .white, text: .night, border: .night) }
    static var help: FilledButton { .init(fill: .white, text: .dusk, border: .dusk, wide: false) }
}

private struct WindowShape: Shape {
    func path(in r: CGRect) -> Path {
        let radius = r.width / 2
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX, y: r.minY + radius))
        p.addArc(center: CGPoint(x: r.midX, y: r.minY + radius), radius: radius, startAngle: .degrees(180), endAngle: .degrees(0), clockwise: false)
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

/// One window per target day, lit by the days covered. The words always sit beside it.
struct LitWindows: View {
    var levels: [Double]
    var width: CGFloat = 26
    var body: some View {
        // Long targets would not fit, so only the first seven windows are drawn.
        HStack(spacing: 5) {
            ForEach(Array(levels.prefix(7).enumerated()), id: \.offset) { _, level in
                WindowShape().fill(Color.line)
                    .overlay(alignment: .bottom) { Color.lamp.frame(height: width * 1.3 * level) }
                    .clipShape(WindowShape())
                    .overlay { if level > 0 { WindowShape().stroke(Color.night, lineWidth: 1.5) } }
                    .frame(width: width, height: width * 1.3)
            }
        }
        .animation(.easeOut(duration: 0.6), value: levels)
        .accessibilityHidden(true)
    }
}

/// The lit window under an umbrella, drawn on a 100-point grid.
struct BrandMark: View {
    var body: some View {
        Canvas { context, size in
            context.scaleBy(x: size.width / 100, y: size.height / 100)
            var top = Path()
            top.addRoundedRect(in: CGRect(x: 47, y: 9, width: 6, height: 12), cornerSize: CGSize(width: 3, height: 3))
            top.move(to: CGPoint(x: 10, y: 54))
            top.addCurve(to: CGPoint(x: 50, y: 16), control1: CGPoint(x: 10, y: 33), control2: CGPoint(x: 28, y: 16))
            top.addCurve(to: CGPoint(x: 90, y: 54), control1: CGPoint(x: 72, y: 16), control2: CGPoint(x: 90, y: 33))
            top.addQuadCurve(to: CGPoint(x: 63.3, y: 54), control: CGPoint(x: 76.7, y: 43))
            top.addQuadCurve(to: CGPoint(x: 36.7, y: 54), control: CGPoint(x: 50, y: 43))
            top.addQuadCurve(to: CGPoint(x: 10, y: 54), control: CGPoint(x: 23.3, y: 43))
            context.fill(top, with: .color(.mist))
            context.fill(WindowShape().path(in: CGRect(x: 37, y: 58, width: 26, height: 34)), with: .color(.lamp))
        }
        .accessibilityHidden(true)
    }
}

// MARK: Shared layout

struct Page<Content: View>: View {
    var title: String
    var subtitle: String?
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.heading(32)).accessibilityAddTraits(.isHeader)
                    if let subtitle { Text(subtitle).foregroundStyle(Color.slate) }
                }
                content
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 28)
        }
        .background(Color.mist)
    }
}

struct Card<Content: View>: View {
    var fill: Color = .white
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(20)
            .background(fill, in: RoundedRectangle(cornerRadius: 20))
    }
}

struct SectionTitle: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.heading(20)).accessibilityAddTraits(.isHeader) }
}

/// A row with a title, a line below it, and something at the end. Stacks when text is large.
struct Row<Trailing: View>: View {
    var title: String
    var detail: String?
    var strongDetail = false
    @ViewBuilder var trailing: Trailing
    @Environment(\.dynamicTypeSize) private var size
    var body: some View {
        VStack(spacing: 0) {
            Rectangle().fill(Color.line).frame(height: 1)
            Group {
                if size.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: 8) { words; trailing }.frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    HStack(spacing: 12) { words; Spacer(minLength: 8); trailing.layoutPriority(1) }
                }
            }
            .padding(.vertical, 13)
            .frame(minHeight: 48)
        }
    }
    private var words: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.headline)
            if let detail {
                Text(detail).font(.subheadline.weight(strongDetail ? .semibold : .regular))
                    .foregroundStyle(strongDetail ? Color.night : .slate)
            }
        }
        .multilineTextAlignment(.leading)
    }
}
extension Row where Trailing == EmptyView {
    init(title: String, detail: String? = nil) { self.init(title: title, detail: detail) { EmptyView() } }
}

struct ShareSheet: UIViewControllerRepresentable {
    var items: [Any]
    var done: (Bool) -> Void = { _ in }
    func makeUIViewController(context: Context) -> UIActivityViewController {
        let c = UIActivityViewController(activityItems: items, applicationActivities: nil)
        c.completionWithItemsHandler = { _, completed, _, _ in done(completed) }
        return c
    }
    func updateUIViewController(_ c: UIActivityViewController, context: Context) {}
}
