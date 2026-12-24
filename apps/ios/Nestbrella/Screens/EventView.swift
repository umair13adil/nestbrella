import NestCircle
import NestEngine
import NestShare
import NestVault
import SwiftUI

struct EmergencyCallButton: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    @State private var adding = false
    var body: some View {
        let number = model.vault.emergencyNumber
        Button {
            let digits = number.filter { $0.isNumber || "+*#".contains($0) }
            if let url = URL(string: "tel:\(digits.replacingOccurrences(of: "#", with: "%23"))"), !digits.isEmpty { openURL(url) } else { adding = true }
        } label: {
            HStack(spacing: 16) {
                Image(systemName: "phone").font(.title)
                VStack(alignment: .leading) {
                    Text("Call emergency number").font(.title3.bold())
                    Text(number.isEmpty ? "Not saved yet. Tap to add it" : "\(number), the number you saved")
                }
                Spacer(minLength: 0)
            }
            .multilineTextAlignment(.leading)
            .foregroundStyle(.white).padding(20).frame(maxWidth: .infinity, minHeight: 84)
            .background(Color.signal, in: RoundedRectangle(cornerRadius: 16))
        }
        .sheet(isPresented: $adding) { NumberForm() }
    }
}

/// Dark, large and still, for the worst evening.
struct EventView: View {
    enum Kind: String, CaseIterable { case power = "Power is out", water = "Water is off", phones = "Phones are down", leave = "Time to leave" }
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var kind = Kind.power
    @State private var telling: Telling?
    struct Telling: Identifiable { var status: Status; var id: String { status.rawValue } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                HStack {
                    Menu {
                        Picker("What is happening", selection: $kind) { ForEach(Kind.allCases, id: \.self) { Text($0.rawValue) } }
                    } label: {
                        HStack { Text(kind.rawValue).font(.heading(34)).multilineTextAlignment(.leading); Image(systemName: "chevron.down") }
                    }
                    .accessibilityHint("Changes what is happening")
                    Spacer()
                    Button { dismiss() } label: { Image(systemName: "xmark").font(.title3.bold()).frame(width: 48, height: 48) }.accessibilityLabel("Close")
                }
                EmergencyCallButton()
                if model.circle.joined { circle } else { text }
                plan
                Text("This screen works without a signal.").foregroundStyle(Color.onNight)
            }
            .padding(20)
        }
        .foregroundStyle(.white).tint(.white)
        .background(Color.eventBack)
        .environment(\.colorScheme, .dark)
        .transaction { $0.animation = nil }
        .sheet(item: $telling) { StatusView(status: $0.status).environment(\.colorScheme, .light).foregroundStyle(Color.night).tint(.night) }
    }

    private var circle: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("Tell your circle")
            ForEach(model.circle.state.broadcasts.prefix(1)) { Text("\($0.body.text). From \($0.from).").font(.headline) }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                tile("We're OK", "checkmark", .ok)
                tile("Can help", "circle.hexagongrid", .canHelp)
                tile("Need water", "drop", .needWater)
                tile("Need power", "powerplug", .needPower)
            }
            tile("Need medical help", "cross", .needMedical)
            Text("Made-up circle. Nothing is sent.").font(.subheadline).foregroundStyle(Color.onNight)
        }
    }
    private func tile(_ title: String, _ symbol: String, _ status: Status) -> some View {
        let mine = model.circle.me?.shown == .said(status)
        return Button { telling = Telling(status: status) } label: {
            Label(title, systemImage: symbol).font(.headline).foregroundStyle(mine ? Color.night : .white)
                .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading).padding(.horizontal, 12)
                .background(mine ? Color.lamp : .eventTile, in: RoundedRectangle(cornerRadius: 14))
                .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(mine ? Color.lamp : Color(hex: 0x5B7090), lineWidth: 2) }
        }
        .accessibilityAddTraits(mine ? .isSelected : [])
    }

    /// Without a circle, the same words go out by SMS or any app the user picks. No names, no medical detail.
    private var text: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("Text someone")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                ForEach([("We're OK", Status.ok), ("Need water", .needWater), ("Need power", .needPower), ("Can help", .canHelp)], id: \.0) { title, status in
                    ShareLink(item: message(status)) {
                        Text(title).font(.headline).frame(maxWidth: .infinity, minHeight: 64)
                            .background(Color.eventTile, in: RoundedRectangle(cornerRadius: 14))
                            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(Color(hex: 0x5B7090), lineWidth: 2) }
                    }
                }
            }
            Text("You choose who gets it. Texts are not private, so it carries no names.").font(.subheadline).foregroundStyle(Color.onNight)
        }
    }
    private func message(_ status: Status) -> String {
        let p = Calendar.current.dateComponents([.hour, .minute], from: Date())
        return statusSms(unit: "", status: status, people: model.vault.household.people.count, time: String(format: "%02d:%02d", p.hour ?? 0, p.minute ?? 0))
    }

    private struct Step: Identifiable { var text: String; var phone: String?; var id: String { text } }
    private var steps: [Step] {
        let v = model.vault
        var out: [Step] = []
        if let light = v.inventory.first(where: { $0.light == true && $0.qty > 0 }) {
            let place = v.containers.first { $0.id == light.containerId }?.label
            out.append(Step(text: place.map { "\(light.name) is in \($0)" } ?? "\(light.name) is in your supplies"))
        }
        switch kind {
        case .power: out.append(Step(text: "Keep the fridge and freezer closed")); out.append(Step(text: "Unplug things that heat up"))
        case .water: out.append(Step(text: "Use your stored water for drinking first")); out.append(Step(text: "Turn taps off so nothing floods later"))
        case .phones: out.append(Step(text: "Save battery: turn on low power")); out.append(Step(text: "Listen to a battery radio for news"))
        case .leave: out.append(Step(text: "Take the go bag, medicines and papers")); out.append(Step(text: "Lock up, and tell a neighbour you have left"))
        }
        if kind == .water, let c = model.cover(.water) { out.append(Step(text: "You have \(daysText(c.days)) days of stored water")) }
        for s in v.shutoffs { out.append(Step(text: "\(s.kind.title) turns off here: \(s.where)")) }
        if let r = v.rallyPoints.first { out.append(Step(text: "Meet at: \(r.label)")) }
        for c in v.contacts.sorted(by: { $0.outOfArea && !$1.outOfArea }).prefix(3) {
            out.append(Step(text: "Call \(c.name)\(c.outOfArea ? ", out of town" : "")", phone: c.phone))
        }
        return out
    }
    private var plan: some View {
        VStack(alignment: .leading, spacing: 4) {
            SectionTitle("Your plan")
            if steps.isEmpty { Text("Nothing saved yet. Add contacts and a meeting place in Plan.") }
            ForEach(Array(steps.enumerated()), id: \.element.id) { i, step in
                HStack(spacing: 12) {
                    Text("\(i + 1)").bold().foregroundStyle(Color.lamp).frame(minWidth: 20)
                    if let phone = step.phone?.filter({ $0.isNumber || $0 == "+" }), let url = URL(string: "tel:\(phone)"), !phone.isEmpty {
                        Link(destination: url) { Label(step.text, systemImage: "phone") }
                    } else { Text(step.text) }
                }
                .font(.title3).frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                .overlay(alignment: .top) { Rectangle().fill(Color(hex: 0x33475F)).frame(height: 1) }
            }
        }
    }
}
