import Foundation
import NestVault

public struct Source: Codable, Equatable, Sendable { public var title: String; public var url: String?; public var says: String }
public struct Rate: Codable, Equatable, Sendable {
    public enum Per: String, Codable, Sendable { case person, household }
    public var need: Need
    public var unit: SupplyUnit
    public var amount: Double
    public var per: Per
    public var source: Source
}
public enum PlanCheck: String, Codable, Sendable {
    case emergencyNumber, light, outOfAreaContact, rallyPoint, shutoffs, printedPack
}
public struct TaskRule: Codable, Equatable, Sendable {
    public enum Kind: String, Codable, Sendable { case supply, plan }
    public struct Step: Codable, Equatable, Sendable { public var amount: Double; public var max: Int }
    public var id: String
    public var kind: Kind
    public var tier: Int
    public var minutes: Int
    public var cost: Int
    public var need: Need?
    public var step: Step?
    public var check: PlanCheck?
}
public struct RulePack: Codable, Equatable, Sendable {
    public var id: String
    public var name: String
    public var reviewed: Bool
    public var checkedOn: IsoDate
    public var targetDays: Int
    public var weekMinutes: Int
    public var maxTasksPerWeek: Int
    public var expiringWithinDays: Int
    public var refillWaterAfterMonths: Int
    public var rates: [Rate]
    public var tasks: [TaskRule]
}

public struct Cover: Equatable, Sendable {
    public var need: Need
    public var unit: SupplyUnit
    /// Usable stock, expired items excluded.
    public var have: Double
    public var expired: Double
    public var perDay: Double
    /// Exact days. Use `shownDays` for display.
    public var days: Double
    public var targetDays: Int
    /// Amount still missing to reach the target, never negative.
    public var gap: Double
    public var rate: Rate
}

public struct ReadyTask: Identifiable, Equatable, Sendable {
    public struct Supply: Equatable, Sendable {
        public var need: Need
        public var steps: Int
        public var stepAmount: Double
        public var daysBefore: Double
        public var daysAfter: Double
        public var amount: Double { Double(steps) * stepAmount }
    }
    public var rule: TaskRule
    /// Cover divided by target, 0 for a missing plan item.
    public var progress: Double
    public var supply: Supply?
    public var id: String { rule.id }
}

public struct CatalogueItem: Codable, Equatable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var words: [String]
    public var need: Need
    public var unit: SupplyUnit
    public var each: Double
    public var perKg: Double?
    public var perLitre: Double?
    public var tag: String?
}
public struct SampleProduct: Codable, Equatable, Sendable {
    public var barcode: String
    public var name: String
    public var need: Need
    public var unit: SupplyUnit
    public var each: Double
    public var label: String
}
public struct Catalogue: Codable, Equatable, Sendable {
    public var items: [CatalogueItem]
    public var samples: [SampleProduct]
}
