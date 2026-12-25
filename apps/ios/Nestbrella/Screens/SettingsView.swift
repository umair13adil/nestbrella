import NestVault
import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var reminders = Reminders.isOn
    @State private var warnExport = false
    @State private var backup: PrintedFile?
    @State private var importing = false
    @State private var incoming: Data?
    @State private var confirmErase = false
    @State private var message: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("Ask for Face ID or passcode", isOn: Binding(get: { model.lock.isEnabled }, set: { on in
                        Task {
                            if on { if !(await model.lock.enable()) { message = "The lock was not turned on. The phone needs a passcode first." } }
                            else { await model.lock.turnOff() }
                        }
                    }))
                    Toggle("Remind me about dates", isOn: Binding(get: { reminders }, set: { on in
                        reminders = on
                        Task {
                            if on {
                                reminders = await Reminders.turnOn()
                                if !reminders { message = "Allow notifications for Nestbrella in the phone's Settings first." }
                                Reminders.refresh(model.vault, model.today)
                            } else { Reminders.turnOff() }
                        }
                    }))
                } footer: { Text("Reminders never say what the item is.") }

                Section {
                    Button("Save a copy") { warnExport = true }
                    Button("Open a copy") { importing = true }
                } header: { Text("Backup") } footer: {
                    Text("Your plan is encrypted with a key that stays on this phone, and it is left out of phone backups. If you lose the phone, only a saved copy can bring it back. Copies also open in the web app.")
                }

                Section("Privacy") {
                    Text("No account, no analytics and no connection to any server. The app sends nothing unless you share it yourself.")
                    Text("IDs, medicines and cash are not accepted yet, because they need a separate passphrase that is still to be built.")
                }
                Section("About") {
                    Text("Nestbrella is a planning aid, not an emergency service. In an emergency, call your local emergency number.")
                    Text("Rules: \(model.pack.name), checked \(dateText(model.pack.checkedOn)).\(model.pack.reviewed ? "" : " Not reviewed by an expert yet.")")
                    Link("Source code", destination: URL(string: "https://github.com/umair13adil/nestbrella")!)
                }
                Section { Button("Delete everything on this phone", role: .destructive) { confirmErase = true } }
            }
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .confirmationDialog("This copy is not encrypted. Anyone who opens the file can read your whole plan. Keep it somewhere private.", isPresented: $warnExport, titleVisibility: .visible) {
                Button("Save it anyway", action: export)
            }
            .confirmationDialog("Replace everything on this phone with this copy?", isPresented: Binding(get: { incoming != nil }, set: { if !$0 { incoming = nil } }), titleVisibility: .visible) {
                Button("Replace", role: .destructive) {
                    guard let data = incoming else { return }
                    do { try model.restore(data); message = "Your plan is back." } catch { message = "That file is not a Nestbrella copy, so nothing was changed." }
                }
            }
            .confirmationDialog("Delete your plan, supplies and circle from this phone? This cannot be undone.", isPresented: $confirmErase, titleVisibility: .visible) {
                Button("Delete everything", role: .destructive) { dismiss(); model.eraseEverything() }
            }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
                guard case .success(let url) = result else { return }
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                incoming = try? Data(contentsOf: url)
                if incoming == nil { message = "That file could not be read." }
            }
            .alert(message ?? "", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) { Button("OK") {} }
            .sheet(item: $backup) { file in ShareSheet(items: [file.url]) { _ in file.delete() }.onDisappear { file.delete() } }
        }
    }

    private func export() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("nestbrella-\(model.today).json")
        do {
            try Backup.write(model.vault).write(to: url, options: [.atomic, .completeFileProtection])
            backup = PrintedFile(url: url)
        } catch { message = "The copy could not be made." }
    }
}
