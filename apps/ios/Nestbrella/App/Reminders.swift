import Foundation
import NestEngine
import NestVault
import UserNotifications

/// Reminders on this phone only. The text never says what the item is, because others may see the screen.
enum Reminders {
    private static let setting = "remindersOn"
    static var isOn: Bool { UserDefaults.standard.bool(forKey: setting) }

    static func turnOn() async -> Bool {
        let ok = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
        UserDefaults.standard.set(ok, forKey: setting)
        return ok
    }

    static func turnOff() {
        UserDefaults.standard.set(false, forKey: setting)
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
    }

    static func refresh(_ vault: PersonalVault, _ today: IsoDate) {
        guard isOn else { return }
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        // iOS keeps at most 64 pending notifications.
        for day in days(vault.inventory, today).prefix(30) {
            let content = UNMutableNotificationContent()
            content.title = "Nestbrella"
            content.body = "Something at home is due for a check this week."
            let p = day.split(separator: "-").compactMap { Int($0) }
            let when = DateComponents(calendar: Calendar(identifier: .gregorian), year: p[0], month: p[1], day: p[2], hour: 10)
            center.add(UNNotificationRequest(identifier: day, content: content,
                                             trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)))
        }
    }

    /// One week before each date, once per day, soonest first.
    static func days(_ items: [InventoryItem], _ today: IsoDate) -> [IsoDate] {
        Set(items.filter { $0.qty > 0 }.compactMap(\.expires).map { addDays($0, -7) }.filter { $0 > today }).sorted()
    }
}
