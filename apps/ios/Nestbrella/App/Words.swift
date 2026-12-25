import Foundation
import NestCircle
import NestEngine
import NestVault

func plain(_ n: Double, _ digits: Int = 2) -> String { n.formatted(.number.precision(.fractionLength(0...digits))) }
func daysText(_ days: Double) -> String { plain(shownDays(days)) }
func amount(_ n: Double, _ unit: SupplyUnit) -> String { unit == .count ? plain(n) : "\(plain(n, 1)) \(unit.rawValue)" }
func plural(_ n: Int, _ one: String, _ many: String) -> String { "\(n) \(n == 1 ? one : many)" }

func dateText(_ date: IsoDate, _ style: Date.FormatStyle = .dateTime.day().month(.wide).year()) -> String {
    var s = style
    s.timeZone = TimeZone(identifier: "UTC")!
    return asDate(date).formatted(s)
}
func asDate(_ date: IsoDate) -> Date {
    let p = date.split(separator: "-").compactMap { Int($0) }
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "UTC")!
    return p.count == 3 ? c.date(from: DateComponents(year: p[0], month: p[1], day: p[2])) ?? Date() : Date()
}

func ago(_ at: Millis, now: Millis) -> String {
    let minutes = Int(max(0, now - at) / 60_000)
    if minutes < 1 { return "Just now" }
    if minutes < 60 { return plural(minutes, "minute ago", "minutes ago") }
    if minutes < 48 * 60 { return plural(minutes / 60, "hour ago", "hours ago") }
    return plural(minutes / 1440, "day ago", "days ago")
}
func clock(_ at: Millis) -> String { Date(millis: at).formatted(date: .omitted, time: .shortened) }

extension Need {
    var title: String {
        switch self {
        case .water: return "Water"
        case .food: return "Food"
        case .power: return "Phone power"
        case .medical: return "First aid"
        case .documents: return "Documents"
        case .cash: return "Cash"
        case .comms: return "Light and radio"
        case .sanitation: return "Cleaning"
        case .evacuation: return "Going out"
        }
    }
    var symbol: String {
        switch self {
        case .water: return "drop"
        case .food: return "fork.knife"
        case .power: return "battery.75percent"
        case .medical: return "cross.case"
        case .comms: return "flashlight.on.fill"
        case .sanitation: return "bubbles.and.sparkles"
        default: return "bag"
        }
    }
    var unit: SupplyUnit { self == .water ? .L : self == .food ? .kcal : self == .power ? .Wh : .count }
    /// IDs, medicines and cash wait until the vault has a passphrase of its own.
    static let addable: [Need] = [.water, .food, .power, .comms, .medical, .sanitation, .evacuation]
}
extension AgeBand {
    var title: String {
        switch self {
        case .infant: return "Babies"
        case .child: return "Children"
        case .adult: return "Adults"
        case .older: return "Older adults"
        }
    }
}
extension Dwelling {
    var title: String { self == .apartment ? "Flat" : self == .house ? "House" : "Shared home" }
}
extension Hazard {
    var title: String {
        switch self {
        case .outage: return "Power cuts"
        case .water_cut: return "Water cuts"
        case .telecom: return "Phones down"
        case .heat: return "Extreme heat"
        case .cold: return "Extreme cold"
        case .flood: return "Floods"
        case .storm: return "Storms"
        case .quake: return "Earthquakes"
        case .supply_delay: return "Empty shops"
        case .evacuation: return "Leaving home"
        }
    }
}
extension Shutoff.Kind { var title: String { rawValue.capitalized } }

/// What a dated item says under its name.
func dateNote(_ item: InventoryItem, _ today: IsoDate) -> String? {
    guard let expires = item.expires else { return nil }
    let left = daysBetween(today, expires)
    let refill = item.refill == true
    if left < 0 { return refill ? "Refill now. Not counted" : "Past its date. Not counted" }
    if left == 0 { return refill ? "Refill today" : "Use by today" }
    if left < 60 { return (refill ? "Refill in " : "Use within ") + plural(left, "day", "days") }
    if left < 730 { return (refill ? "Refill in " : "Use within ") + "\(left / 30) months" }
    return (refill ? "Refill by " : "Use by ") + dateText(expires, .dateTime.month(.wide).year())
}

/// Each rule's words. The rule pack decides when a task appears, never its wording.
struct TaskWords {
    var title: String
    var detail: String
    var button: String

    init(_ task: ReadyTask, people: Int) {
        let time = "About \(task.rule.minutes) minutes."
        func gain(_ what: String) -> String {
            guard let s = task.supply else { return time }
            return "\(time) Takes you from \(daysText(s.daysBefore)) to \(daysText(s.daysAfter)) days of \(what)"
                + (what == "phone power" ? "." : " for \(plural(people, "person", "people")).")
        }
        switch task.id {
        case "emergency-number":
            title = "Save your emergency number"; button = "Add the number"
            detail = "\(time) It appears on every help screen. Nestbrella never guesses it."
        case "water":
            let steps = task.supply?.steps ?? 1, size = plain(task.supply?.stepAmount ?? 5)
            title = steps == 1 ? "Fill one clean \(size) L bottle with water" : "Fill \(steps == 2 ? "two" : "\(steps)") clean \(size) L bottles with water"
            button = "Mark as done"; detail = gain("water")
        case "food":
            title = "Put aside \(plain(task.supply?.amount ?? 0, 0)) kcal of food you already eat"
            button = "Add food"; detail = gain("food") + " Dry rice has about 3,500 kcal in 1 kg."
        case "power":
            title = "Charge a 10,000 mAh power bank"; button = "Mark as done"; detail = gain("phone power")
        case "light":
            title = "Put a torch where you can find it in the dark"; button = "Add the torch"
            detail = "\(time) Note where it is, so the plan can tell you."
        case "contact":
            title = "Choose someone out of town to call"; button = "Add a contact"
            detail = "\(time) Local lines can be busy when a call further away gets through."
        case "meeting-point":
            title = "Agree a place to meet outside"; button = "Add the place"
            detail = "\(time) Pick somewhere everyone at home can walk to."
        case "shutoffs":
            title = "Find where to turn off water and power"; button = "Write it down"; detail = "\(time) It stays on this phone."
        case "print-pack":
            title = "Print your home plan"; button = "Make the page"; detail = "\(time) Paper works when phones do not."
        default:
            title = task.id.replacingOccurrences(of: "-", with: " ").capitalized; button = "Open the plan"; detail = time
        }
    }
}
