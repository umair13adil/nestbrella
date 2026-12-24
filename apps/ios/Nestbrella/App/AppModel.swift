import CryptoKit
import Foundation
import NestEngine
import NestVault
import Observation

/// Holds the private vault. This is the only place that reads or writes it.
@MainActor @Observable
final class AppModel {
    enum Phase { case loading, setup, ready, unreadable }
    enum Tab { case today, supplies, plan, circle }

    private(set) var phase = Phase.loading
    private(set) var vault: PersonalVault
    private(set) var today = localDate(Date())
    var tab = Tab.today
    var saveFailed = false
    let pack: RulePack
    let catalogue: Catalogue
    let circle = CircleStore()
    let lock = AppLock()
    private let file = SealedFile(url: Storage.folder.appendingPathComponent("vault"))

    init() {
        pack = Self.content("generic-metric")
        catalogue = Self.content("common")
        vault = PersonalVault(rulePackId: pack.id, targetDays: pack.targetDays)
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-reset") { eraseEverything() }
        #endif
    }

    /// Rule packs and products come from the repository's shared content folder at build time.
    private static func content<T: Decodable>(_ name: String) -> T {
        guard let url = Bundle.main.url(forResource: name, withExtension: "json"),
              let value = try? JSONDecoder().decode(T.self, from: Data(contentsOf: url)) else {
            fatalError("Missing or invalid \(name).json in the app")
        }
        return value
    }

    func start() {
        guard phase == .loading || phase == .unreadable else { return }
        guard file.exists else { phase = .setup; return }
        do {
            guard let key = try KeyStore.read("vault") else { phase = .unreadable; return }
            vault = try file.load(PersonalVault.self, key: key)
            phase = .ready
            circle.load()
            Reminders.refresh(vault, today)
        } catch { phase = .unreadable }
    }

    func refresh() {
        today = localDate(Date())
        circle.refresh()
    }

    // MARK: Changes

    /// Every change to the vault goes through here, so finished tasks are always logged and saved.
    func update(_ change: (inout PersonalVault) -> Void) {
        let before = vault
        change(&vault)
        guard vault != before else { return }
        for id in finishedTasks(before: before, after: vault, pack, today) {
            vault.taskLog.append(TaskLogEntry(taskId: id, doneOn: today))
        }
        save()
    }

    func save() {
        do {
            try file.save(vault, key: KeyStore.readOrCreate("vault"))
            saveFailed = false
        } catch { saveFailed = true }
        Reminders.refresh(vault, today)
    }

    func finishSetup(_ new: PersonalVault) {
        vault = new
        save()
        tab = .today
        phase = .ready
    }

    func restore(_ data: Data) throws {
        vault = try Backup.read(data)
        save()
        phase = .ready
    }

    func eraseEverything() {
        circle.leave()
        try? file.delete()
        KeyStore.delete("vault")
        vault = PersonalVault(rulePackId: pack.id, targetDays: pack.targetDays)
        Reminders.refresh(vault, today)
        lock.disable()
        phase = .setup
    }

    // MARK: Answers

    var covers: [Cover] { allCover(vault, pack, today) }
    var expiring: [DatedItem] { expiringItems(vault.inventory, pack, today) }
    func cover(_ need: Need) -> Cover? { coverFor(vault.household, vault.inventory, need, pack, today) }

    struct Week { var tasks: [ReadyTask]; var doneCount: Int; var next: ReadyTask? }
    /// Jobs left this week. Finished ones use up the week's minutes, so closing one gap
    /// does not immediately bring another.
    var week: Week {
        let since = addDays(today, -6)
        let done = Set(vault.taskLog.filter { $0.doneOn >= since }.map(\.taskId))
        let used = pack.tasks.filter { done.contains($0.id) }.map(\.minutes).reduce(0, +)
        let open = openTasks(vault, pack, today).filter { !done.contains($0.id) }
        var left = pack
        left.weekMinutes = pack.weekMinutes - used
        left.maxTasksPerWeek = pack.maxTasksPerWeek - done.count
        let tasks = left.weekMinutes > 0 && left.maxTasksPerWeek > 0 ? weekTasks(open, left) : []
        return Week(tasks: tasks, doneCount: done.count, next: tasks.isEmpty ? open.first : nil)
    }

    func items(in box: StorageContainer) -> [InventoryItem] { vault.inventory.filter { $0.containerId == box.id } }
}

enum Storage {
    static var folder: URL {
        let url = URL.applicationSupportDirectory
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
}
