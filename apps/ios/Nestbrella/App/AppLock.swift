import Foundation
import LocalAuthentication
import Observation

/// An optional Face ID, Touch ID or passcode check when the app opens.
@MainActor @Observable
final class AppLock {
    private static let setting = "lockEnabled"
    private(set) var isEnabled = UserDefaults.standard.bool(forKey: setting)
    private(set) var isLocked = UserDefaults.standard.bool(forKey: setting)
    private var asking = false

    func lockIfEnabled() { if isEnabled { isLocked = true } }

    func unlock() async { if isLocked, await check("Open your plan") { isLocked = false } }

    /// Returns false when the phone has no passcode or the check fails.
    func enable() async -> Bool {
        guard await check("Turn on the lock") else { return false }
        isEnabled = true
        UserDefaults.standard.set(true, forKey: Self.setting)
        return true
    }

    func turnOff() async { if await check("Turn off the lock") { disable() } }

    func disable() {
        isEnabled = false
        isLocked = false
        UserDefaults.standard.removeObject(forKey: Self.setting)
    }

    private func check(_ reason: String) async -> Bool {
        guard !asking else { return false }
        asking = true
        defer { asking = false }
        return (try? await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) ?? false
    }
}
