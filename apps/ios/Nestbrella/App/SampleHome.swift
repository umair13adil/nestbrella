import NestEngine
import NestVault

extension PersonalVault {
    /// The made-up household from the design board, for looking around before setting up.
    static func sampleHome(_ pack: RulePack, today: IsoDate) -> PersonalVault {
        var v = PersonalVault(rulePackId: pack.id, targetDays: pack.targetDays)
        v.sample = true
        v.household.people = [Person(band: .adult), Person(band: .adult), Person(band: .child), Person(band: .older)]
        v.household.hazards = [.outage, .water_cut]
        let kitchen = StorageContainer(label: "Kitchen box"), water = StorageContainer(label: "Water"), power = StorageContainer(label: "Power box")
        v.containers = [water, kitchen, power]
        func add(_ need: Need, _ name: String, _ qty: Double, _ each: Double, _ box: StorageContainer, months: Int? = nil, refill: Bool? = nil, light: Bool? = nil) {
            v.inventory.append(InventoryItem(need: need, name: name, qty: qty, each: each, unit: need.unit,
                                             expires: months.map { addMonths(today, $0) }, refill: refill, light: light,
                                             containerId: box.id, enteredBy: .manual))
        }
        add(.water, "Drinking water", 1, 19, water, months: 4, refill: true)
        add(.food, "Rice, 1 kg", 3, 3500, kitchen, months: 8)
        add(.food, "Lentils, 1 kg", 2, 3500, kitchen, months: 8)
        add(.food, "Tinned beans", 6, 340, kitchen, months: 18)
        add(.food, "Tinned beans", 4, 340, kitchen, months: 1)
        add(.food, "Tinned tuna", 2, 170, kitchen, months: 15)
        add(.power, "Power bank, 10,000 mAh", 2, 22.5, power)
        add(.comms, "Torch", 1, 1, power, light: true)
        v.contacts = [Contact(name: "Sana", phone: "555 0100", outOfArea: true)]
        v.rallyPoints = [PrivateRallyPoint(label: "Front gate", directions: "By the bus stop")]
        return v
    }
}
