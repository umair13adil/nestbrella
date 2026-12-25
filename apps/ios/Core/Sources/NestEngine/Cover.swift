import Foundation
import NestVault

public func isExpired(_ item: InventoryItem, _ today: IsoDate) -> Bool {
    item.expires.map { $0 < today } ?? false
}

/// Days of cover = usable quantity / (people x daily rate). Expired items count as zero.
public func coverFor(_ household: Household, _ inventory: [InventoryItem], _ need: Need,
                     _ pack: RulePack, _ today: IsoDate) -> Cover? {
    guard let rate = pack.rates.first(where: { $0.need == need }) else { return nil }
    var have = 0.0, expired = 0.0
    for item in inventory where item.need == need && item.unit == rate.unit {
        if isExpired(item, today) { expired += item.qty * item.each } else { have += item.qty * item.each }
    }
    let perDay = rate.amount * (rate.per == .person ? Double(household.people.count) : 1)
    return Cover(need: need, unit: rate.unit, have: have, expired: expired, perDay: perDay,
                 days: perDay > 0 ? have / perDay : 0, targetDays: household.targetDays,
                 gap: max(0, perDay * Double(household.targetDays) - have), rate: rate)
}

public func allCover(_ vault: PersonalVault, _ pack: RulePack, _ today: IsoDate) -> [Cover] {
    pack.rates.compactMap { coverFor(vault.household, vault.inventory, $0.need, pack, today) }
}

/// Days for display: rounded down to 0.05, so the app never overstates cover.
public func shownDays(_ days: Double) -> Double { floor(days * 20 + 1e-9) / 20 }

/// Fill of each window, one per target day: 1.25 of 3 gives [1, 0.25, 0].
public func windows(_ days: Double, _ targetDays: Int) -> [Double] {
    (0..<max(0, targetDays)).map { min(1, max(0, shownDays(days) - Double($0))) }
}

public struct DatedItem: Equatable, Identifiable, Sendable {
    public var item: InventoryItem
    public var daysLeft: Int
    public var id: String { item.id }
}

/// Items past their date or close to it, soonest first.
public func expiringItems(_ inventory: [InventoryItem], _ pack: RulePack, _ today: IsoDate) -> [DatedItem] {
    inventory.filter { $0.expires != nil && $0.qty > 0 }
        .map { DatedItem(item: $0, daysLeft: daysBetween(today, $0.expires!)) }
        .filter { $0.daysLeft <= pack.expiringWithinDays }
        .sorted { $0.daysLeft < $1.daysLeft }
}
