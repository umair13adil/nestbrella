import Foundation
import NestVault

private func planDone(_ vault: PersonalVault, _ check: PlanCheck, _ today: IsoDate) -> Bool {
    func filled(_ s: String) -> Bool { !s.trimmingCharacters(in: .whitespaces).isEmpty }
    switch check {
    case .emergencyNumber: return filled(vault.emergencyNumber)
    case .light: return vault.inventory.contains { $0.light == true && $0.qty > 0 && !isExpired($0, today) }
    case .outOfAreaContact: return vault.contacts.contains { $0.outOfArea && filled($0.phone) }
    case .rallyPoint: return !vault.rallyPoints.isEmpty
    case .shutoffs: return vault.shutoffs.contains { filled($0.where) }
    case .printedPack: return vault.printedOn != nil
    }
}

/// Every open gap in a fixed order: life-safety tier, then lowest cover against target,
/// then fewest minutes, then lowest cost, then rule id. There are no hidden weights.
public func openTasks(_ vault: PersonalVault, _ pack: RulePack, _ today: IsoDate) -> [ReadyTask] {
    var tasks: [ReadyTask] = []
    for rule in pack.tasks {
        if let check = rule.check {
            if !planDone(vault, check, today) { tasks.append(ReadyTask(rule: rule, progress: 0)) }
        } else if let need = rule.need, let step = rule.step,
                  let cover = coverFor(vault.household, vault.inventory, need, pack, today), cover.gap > 1e-9 {
            let steps = min(step.max, Int(ceil(cover.gap / step.amount - 1e-9)))
            let after = (cover.have + Double(steps) * step.amount) / cover.perDay
            tasks.append(ReadyTask(rule: rule, progress: cover.days / Double(cover.targetDays),
                                   supply: .init(need: need, steps: steps, stepAmount: step.amount,
                                                 daysBefore: cover.days, daysAfter: after)))
        }
    }
    return tasks.sorted {
        ($0.rule.tier, $0.progress, $0.rule.minutes, $0.rule.cost, $0.id)
            < ($1.rule.tier, $1.progress, $1.rule.minutes, $1.rule.cost, $1.id)
    }
}

/// Takes tasks from the top until the week's minutes are used, up to the pack's maximum.
public func weekTasks(_ open: [ReadyTask], _ pack: RulePack) -> [ReadyTask] {
    var week: [ReadyTask] = [], used = 0
    for task in open {
        if used >= pack.weekMinutes || week.count >= pack.maxTasksPerWeek { break }
        week.append(task)
        used += task.rule.minutes
    }
    return week
}

/// Ids of the tasks that a change to the vault finished: a plan gap that closed,
/// or a supply that grew by at least the amount the task asked for.
public func finishedTasks(before: PersonalVault, after: PersonalVault, _ pack: RulePack, _ today: IsoDate) -> [String] {
    let still = Set(openTasks(after, pack, today).map(\.id))
    return openTasks(before, pack, today).filter { task in
        guard let supply = task.supply else { return !still.contains(task.id) }
        let old = coverFor(before.household, before.inventory, supply.need, pack, today)?.have ?? 0
        let new = coverFor(after.household, after.inventory, supply.need, pack, today)?.have ?? 0
        return new - old >= supply.amount - 1e-9 || (new > old && !still.contains(task.id))
    }.map(\.id)
}
