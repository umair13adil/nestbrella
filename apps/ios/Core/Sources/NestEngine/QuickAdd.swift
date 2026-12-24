import Foundation
import NestVault

public struct QuickAdd: Equatable, Sendable {
    public enum Field: Equatable, Sendable { case qty, each, need }
    public var item: InventoryItem
    /// Fields the text did not settle. The form highlights them.
    public var unsure: [Field]
}

private let number = #"([0-9]+(?:[.,][0-9]+)?)"#
private func num(_ s: String) -> Double { Double(s.replacingOccurrences(of: ",", with: ".")) ?? 0 }

/// Reads one line such as "2 x 5 L water" or "6 tins beans 400 g". Rules only, no AI.
public func readQuickAdd(_ line: String, _ catalogue: [CatalogueItem]) -> QuickAdd? {
    let text = line.trimmingCharacters(in: .whitespacesAndNewlines)
    if text.isEmpty { return nil }
    let lower = " " + text.lowercased()
        .replacingOccurrences(of: #"[^\p{L}\p{N}.,]+"#, with: " ", options: .regularExpression) + " "

    var found: CatalogueItem?
    var longest = 0
    for c in catalogue {
        for w in c.words where w.count > longest && lower.contains(" \(w) ") { found = c; longest = w.count }
    }

    let size = firstMatch(number + #"\s*(kg|g|ml|litres?|liters?|l)(?![a-z])"#, text)
    var rest = text
    if let whole = size?[0], let range = rest.range(of: whole) { rest.replaceSubrange(range, with: " ") }
    // A battery rating is part of the name, never a count.
    rest = rest.replacingOccurrences(of: #"[0-9][0-9.,]*\s*mah"#, with: " ", options: [.regularExpression, .caseInsensitive])
    let count = firstMatch(#"(?:^|\s)"# + number + #"(?=\s|x|$)"#, rest)?[1]
    let qty = count.map(num) ?? 1
    var unsure: [QuickAdd.Field] = []
    if count == nil && size == nil { unsure.append(.qty) }

    guard let found else {
        return QuickAdd(item: InventoryItem(need: .food, name: text, qty: qty, each: 0, unit: .kcal, enteredBy: .manual),
                        unsure: unsure + [.need, .each])
    }

    var each = found.each
    var name = found.name
    if let size {
        let amount = num(size[1]!), u = size[2]!.lowercased()
        let kg: Double? = u == "kg" ? amount : u == "g" ? amount / 1000 : nil
        let litres: Double? = u == "ml" ? amount / 1000 : u.hasPrefix("l") ? amount : nil
        if let kg, let perKg = found.perKg { each = kg * perKg }
        else if let litres, let perLitre = found.perLitre { each = litres * perLitre }
        else { unsure.append(.each) }
        name = "\(found.name), \(size[1]!) \(size[2]!)"
    } else if found.unit != .count {
        unsure.append(.each)
    }
    return QuickAdd(item: InventoryItem(need: found.need, name: name, qty: qty, each: each, unit: found.unit,
                                        light: found.tag == "light" ? true : nil, enteredBy: .manual),
                    unsure: unsure)
}
