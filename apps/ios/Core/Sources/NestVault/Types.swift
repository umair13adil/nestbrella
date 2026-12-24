import Foundation

// Private household data. It stays on this device. The JSON matches packages/vault/src/types.ts,
// so a backup made in the web app opens here and the other way round.

public typealias ID = String
/// Calendar date without a time, "2027-03-01". Compares correctly as text.
public typealias IsoDate = String

public enum Need: String, Codable, CaseIterable, Sendable {
    case water, food, power, medical, documents, cash, comms, sanitation, evacuation
}
public enum SupplyUnit: String, Codable, Sendable { case L, kcal, Wh, count }
public enum AgeBand: String, Codable, CaseIterable, Sendable { case infant, child, adult, older }
public enum Dwelling: String, Codable, CaseIterable, Sendable { case apartment, house, shared }
public enum Hazard: String, Codable, CaseIterable, Sendable {
    case outage, water_cut, telecom, heat, cold, flood, storm, quake, supply_delay, evacuation
}

public struct Person: Codable, Identifiable, Equatable, Sendable {
    public var id: ID
    public var label: String
    public var band: AgeBand
    public init(id: ID = newId(), label: String = "", band: AgeBand) {
        self.id = id; self.label = label; self.band = band
    }
}

public struct Household: Codable, Equatable, Sendable {
    public var people: [Person]
    public var pets: Int
    public var dwelling: Dwelling
    public var hazards: [Hazard]
    public var targetDays: Int
    public var rulePackId: String
    public init(people: [Person] = [], pets: Int = 0, dwelling: Dwelling = .apartment,
                hazards: [Hazard] = [], targetDays: Int, rulePackId: String) {
        self.people = people; self.pets = pets; self.dwelling = dwelling
        self.hazards = hazards; self.targetDays = targetDays; self.rulePackId = rulePackId
    }
}

public struct InventoryItem: Codable, Identifiable, Equatable, Sendable {
    public enum Entry: String, Codable, Sendable { case rough, manual, scan }
    public var id: ID
    public var need: Need
    public var name: String
    /// Number of packs, bottles or tins.
    public var qty: Double
    /// Usable amount in one pack, in `unit`.
    public var each: Double
    public var unit: SupplyUnit
    public var expires: IsoDate?
    /// Set when the date is a refill date (home-filled water), not a printed one.
    public var refill: Bool?
    /// Counts as a light source for the plan check.
    public var light: Bool?
    public var containerId: ID?
    public var barcode: String?
    public var enteredBy: Entry
    public init(id: ID = newId(), need: Need, name: String, qty: Double, each: Double, unit: SupplyUnit,
                expires: IsoDate? = nil, refill: Bool? = nil, light: Bool? = nil,
                containerId: ID? = nil, barcode: String? = nil, enteredBy: Entry) {
        self.id = id; self.need = need; self.name = name; self.qty = qty; self.each = each
        self.unit = unit; self.expires = expires; self.refill = refill; self.light = light
        self.containerId = containerId; self.barcode = barcode; self.enteredBy = enteredBy
    }
}

/// A box with a printed QR label. The label holds only the random markerId.
public struct StorageContainer: Codable, Identifiable, Equatable, Sendable {
    public var id: ID
    public var label: String
    public var markerId: ID
    /// Contents stay hidden until the locked vault for medicines, IDs and cash is built.
    public var locked: Bool?
    public init(id: ID = newId(), label: String, markerId: ID = newId()) {
        self.id = id; self.label = label; self.markerId = markerId
    }
}
public struct Contact: Codable, Identifiable, Equatable, Sendable {
    public var id: ID
    public var name: String
    public var phone: String
    public var outOfArea: Bool
    public init(id: ID = newId(), name: String = "", phone: String = "", outOfArea: Bool = false) {
        self.id = id; self.name = name; self.phone = phone; self.outOfArea = outOfArea
    }
}
public struct PrivateRallyPoint: Codable, Identifiable, Equatable, Sendable {
    public var id: ID
    public var label: String
    public var directions: String
    public init(id: ID = newId(), label: String = "", directions: String = "") {
        self.id = id; self.label = label; self.directions = directions
    }
}
public struct Shutoff: Codable, Equatable, Sendable {
    public enum Kind: String, Codable, CaseIterable, Sendable { case water, power, gas }
    public var kind: Kind
    public var `where`: String
    public init(kind: Kind, where place: String) { self.kind = kind; self.where = place }
}
public struct TaskLogEntry: Codable, Equatable, Sendable {
    public var taskId: String
    public var doneOn: IsoDate
    public var itemId: ID?
    public init(taskId: String, doneOn: IsoDate, itemId: ID? = nil) {
        self.taskId = taskId; self.doneOn = doneOn; self.itemId = itemId
    }
}
public struct KnownProduct: Codable, Equatable, Sendable {
    public var name: String
    public var need: Need
    public var unit: SupplyUnit
    public var each: Double
    public init(name: String, need: Need, unit: SupplyUnit, each: Double) {
        self.name = name; self.need = need; self.unit = unit; self.each = each
    }
}

public struct PersonalVault: Codable, Equatable, Sendable {
    public var schema: Int = 1
    /// True while the vault holds the built-in sample household.
    public var sample: Bool = false
    public var household: Household
    public var inventory: [InventoryItem] = []
    public var containers: [StorageContainer] = []
    public var contacts: [Contact] = []
    public var rallyPoints: [PrivateRallyPoint] = []
    public var shutoffs: [Shutoff] = []
    /// Typed or confirmed by the user. The app never guesses it.
    public var emergencyNumber: String = ""
    public var printedOn: IsoDate?
    public var taskLog: [TaskLogEntry] = []
    /// Answers remembered for barcodes the app did not know.
    public var knownBarcodes: [String: KnownProduct] = [:]

    public init(rulePackId: String, targetDays: Int) {
        household = Household(targetDays: targetDays, rulePackId: rulePackId)
    }
}

public func newId() -> ID {
    var generator = SystemRandomNumberGenerator()
    return (0..<16).map { _ in String(format: "%02x", UInt8.random(in: .min ... .max, using: &generator)) }.joined()
}
