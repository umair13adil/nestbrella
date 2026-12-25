import Foundation
import NestVault

/// The short list that scans land in. Nothing here is saved until the user says so.
public struct ScanReview: Equatable, Sendable {
    public struct Row: Identifiable, Equatable, Sendable {
        public var id = newId()
        public var barcode: String
        /// Nil until the user says what an unknown barcode is.
        public var product: KnownProduct?
        public var learned = false
        public var qty = 1
        public var expires: IsoDate?
        /// A label that could mean two dates. The user picks one.
        public var question: LabelDate?
        public var isSettled: Bool { product != nil && question == nil }
    }
    public private(set) var rows: [Row] = []
    /// The row the next date belongs to.
    public private(set) var current: String?
    public init() {}

    public var canSave: Bool { !rows.isEmpty && rows.allSatisfy(\.isSettled) }

    public mutating func add(barcode: String, known: [String: KnownProduct], samples: [SampleProduct]) {
        if let i = rows.firstIndex(where: { $0.barcode == barcode }) {
            rows[i].qty += 1
            current = rows[i].id
            return
        }
        let sample = samples.first { $0.barcode == barcode }
            .map { KnownProduct(name: $0.name, need: $0.need, unit: $0.unit, each: $0.each) }
        let row = Row(barcode: barcode, product: known[barcode] ?? sample)
        rows.append(row)
        current = row.id
    }

    /// Gives a date to the item scanned last, unless it already has one. Returns true when it was used.
    @discardableResult
    public mutating func add(date: LabelDate) -> Bool {
        guard let i = rows.firstIndex(where: { $0.id == current }), rows[i].expires == nil, rows[i].question == nil,
              !date.dates.isEmpty else { return false }
        if date.dates.count == 1 { rows[i].expires = date.dates[0] } else { rows[i].question = date }
        return true
    }

    public mutating func answer(_ id: String, _ date: IsoDate) { edit(id) { $0.expires = date; $0.question = nil } }
    public mutating func describe(_ id: String, _ product: KnownProduct) { edit(id) { $0.product = product; $0.learned = true } }
    public mutating func setQty(_ id: String, _ qty: Int) { edit(id) { $0.qty = max(1, qty) } }
    public mutating func clearDate(_ id: String) { edit(id) { $0.expires = nil; $0.question = nil } }
    public mutating func remove(_ id: String) {
        rows.removeAll { $0.id == id }
        if current == id { current = rows.last?.id }
    }
    private mutating func edit(_ id: String, _ change: (inout Row) -> Void) {
        if let i = rows.firstIndex(where: { $0.id == id }) { change(&rows[i]) }
    }

    /// Adds every row to the vault and remembers the answers for unknown barcodes.
    public func save(to vault: inout PersonalVault, containerId: ID? = nil) {
        guard canSave else { return }
        for row in rows {
            guard let p = row.product else { continue }
            if row.learned { vault.knownBarcodes[row.barcode] = p }
            vault.inventory.append(InventoryItem(need: p.need, name: p.name, qty: Double(row.qty), each: p.each,
                                                 unit: p.unit, expires: row.expires, containerId: containerId,
                                                 barcode: row.barcode, enteredBy: .scan))
        }
    }
}
