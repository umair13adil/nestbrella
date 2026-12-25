import Foundation
import NestVault

private let utc: Calendar = {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "UTC")!
    return c
}()
private func iso(_ y: Int, _ m: Int, _ d: Int) -> IsoDate { String(format: "%04d-%02d-%02d", y, m, d) }
private func parts(_ date: IsoDate) -> (y: Int, m: Int, d: Int) {
    let p = date.split(separator: "-").map { Int($0) ?? 0 }
    return p.count == 3 ? (p[0], p[1], p[2]) : (0, 0, 0)
}
private func utcDate(_ date: IsoDate) -> Date {
    let p = parts(date)
    return utc.date(from: DateComponents(year: p.y, month: p.m, day: p.d)) ?? .distantPast
}
private func lastDay(_ y: Int, _ m: Int) -> Int {
    m == 2 ? ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0 ? 29 : 28) : [4, 6, 9, 11].contains(m) ? 30 : 31
}

/// The calendar date on the user's own clock, always in the Gregorian calendar.
public func localDate(_ now: Date, timeZone: TimeZone = .current) -> IsoDate {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = timeZone
    let p = c.dateComponents([.year, .month, .day], from: now)
    return iso(p.year!, p.month!, p.day!)
}

public func daysBetween(_ from: IsoDate, _ to: IsoDate) -> Int {
    utc.dateComponents([.day], from: utcDate(from), to: utcDate(to)).day ?? 0
}

public func addDays(_ date: IsoDate, _ days: Int) -> IsoDate {
    localDate(utc.date(byAdding: .day, value: days, to: utcDate(date))!, timeZone: utc.timeZone)
}

/// Adds months and stays inside the target month: 31 Aug + 6 months = 28 Feb.
public func addMonths(_ date: IsoDate, _ months: Int) -> IsoDate {
    let p = parts(date)
    let total = p.y * 12 + (p.m - 1) + months
    let y = total / 12, m = total % 12 + 1
    return iso(y, m, min(p.d, lastDay(y, m)))
}

private let monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
private func valid(_ y: Int, _ m: Int, _ d: Int) -> Bool {
    (2000...2099).contains(y) && (1...12).contains(m) && d >= 1 && d <= lastDay(y, m)
}

/// Reads the date printed on a label. Returns every date it could mean:
/// none when it is not a date, two when day and month could be swapped.
/// A month without a day means the end of that month.
public func readLabelDate(_ text: String) -> [IsoDate] {
    let s = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    func year(_ t: String) -> Int { t.count == 2 ? 2000 + Int(t)! : Int(t)! }

    if let m = firstMatch(#"^([0-9]{4})[-/. ]([0-9]{1,2})[-/. ]([0-9]{1,2})$"#, s) {
        let y = Int(m[1]!)!, mo = Int(m[2]!)!, d = Int(m[3]!)!
        return valid(y, mo, d) ? [iso(y, mo, d)] : []
    }
    if let m = firstMatch(#"^([0-9]{1,2})[-/. ]([0-9]{1,2})[-/. ]([0-9]{4}|[0-9]{2})$"#, s) {
        let y = year(m[3]!), a = Int(m[1]!)!, b = Int(m[2]!)!
        var out: [IsoDate] = []
        if valid(y, b, a) { out.append(iso(y, b, a)) }
        if valid(y, a, b), a != b { out.append(iso(y, a, b)) }
        return out
    }
    if let m = firstMatch(#"^([0-9]{4})[-/. ]([0-9]{1,2})$"#, s) {
        let y = Int(m[1]!)!, mo = Int(m[2]!)!
        return valid(y, mo, 1) ? [iso(y, mo, lastDay(y, mo))] : []
    }
    if let m = firstMatch(#"^([0-9]{1,2})[-/. ]([0-9]{4})$"#, s) {
        let y = Int(m[2]!)!, mo = Int(m[1]!)!
        return valid(y, mo, 1) ? [iso(y, mo, lastDay(y, mo))] : []
    }
    if let m = firstMatch(#"^(?:([0-9]{1,2})[-/. ]*)?([a-z]{3,9})\.?[-/., ]*([0-9]{4}|[0-9]{2})$"#, s) {
        guard let index = monthNames.firstIndex(of: String(m[2]!.prefix(3))) else { return [] }
        let y = year(m[3]!), mo = index + 1
        let d = m[1].flatMap { Int($0) } ?? lastDay(y, mo)
        return valid(y, mo, d) ? [iso(y, mo, d)] : []
    }
    return []
}

public struct LabelDate: Equatable, Sendable {
    /// The part of the label that was read, shown to the user when it is unclear.
    public var text: String
    public var dates: [IsoDate]
    public init(text: String, dates: [IsoDate]) { self.text = text; self.dates = dates }
}

private let printedDate: String = {
    let month = "(?:" + monthNames.joined(separator: "|") + ")[a-z]*"
    return #"(?<![0-9a-z])(?:"#
        + #"[0-9]{4}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|[0-9]{1,2}[-/. ][0-9]{1,2}[-/. ](?:[0-9]{4}|[0-9]{2})|"#
        + #"(?:[0-9]{1,2}[-/. ]*)?"# + month + #"\.?[-/., ]*(?:[0-9]{4}|[0-9]{2})|"#
        + #"[0-9]{4}[-/.][0-9]{1,2}|[0-9]{1,2}[-/.][0-9]{4}"#
        + #")(?![0-9])"#
}()

/// Finds a use-by date inside a longer line from the camera, such as "BEST BEFORE 03/04/27 L1182".
/// Lines about when the food was made are ignored, because reading those as use-by dates is unsafe.
public func findLabelDate(in line: String) -> LabelDate? {
    let lower = line.lowercased()
    if firstMatch(#"\b(mfg|mfd|manufactured|produced|production|packed|pkd|prod)\b"#, lower) != nil { return nil }
    guard let hit = firstMatch(printedDate, lower)?[0] else { return nil }
    let dates = readLabelDate(hit)
    return dates.isEmpty ? nil : LabelDate(text: hit.uppercased(), dates: dates)
}

/// Groups of the first match, or nil. Patterns are fixed in code and ignore case.
func firstMatch(_ pattern: String, _ text: String) -> [String?]? {
    let regex = try! NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
    guard let m = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) else { return nil }
    return (0..<m.numberOfRanges).map { i in Range(m.range(at: i), in: text).map { String(text[$0]) } }
}
