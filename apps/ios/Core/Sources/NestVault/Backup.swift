import CryptoKit
import Foundation

public enum BackupError: Error, Equatable { case notABackup, badAmount }

public enum Backup {
    /// Plain JSON, readable by the web app. The caller warns the user before it is made.
    public static func write(_ vault: PersonalVault) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(vault)
    }

    public static func read(_ data: Data) throws -> PersonalVault {
        guard let vault = try? JSONDecoder().decode(PersonalVault.self, from: data), vault.schema == 1,
              (1...60).contains(vault.household.targetDays) else {
            throw BackupError.notABackup
        }
        let bad = vault.inventory.contains { !$0.qty.isFinite || !$0.each.isFinite || $0.qty < 0 || $0.each < 0 }
        if bad { throw BackupError.badAmount }
        return vault
    }
}

/// One encrypted file. The purpose is authenticated, so files cannot be swapped for each other.
public struct SealedFile: Sendable {
    public let url: URL
    private let purpose: Data
    public init(url: URL) {
        self.url = url
        purpose = Data("nestbrella/\(url.lastPathComponent)/v1".utf8)
    }

    public var exists: Bool { FileManager.default.fileExists(atPath: url.path) }

    public func save<T: Encodable>(_ value: T, key: SymmetricKey) throws {
        let sealed = try AES.GCM.seal(JSONEncoder().encode(value), using: key, authenticating: purpose)
        var options: Data.WritingOptions = [.atomic]
        #if os(iOS)
        options.insert(.completeFileProtection)
        #endif
        try sealed.combined!.write(to: url, options: options)
        // Private data stays on this device, so it is left out of iCloud and computer backups.
        var file = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try file.setResourceValues(values)
    }

    public func load<T: Decodable>(_ type: T.Type, key: SymmetricKey) throws -> T {
        let box = try AES.GCM.SealedBox(combined: Data(contentsOf: url))
        return try JSONDecoder().decode(type, from: AES.GCM.open(box, using: key, authenticating: purpose))
    }

    public func delete() throws { if exists { try FileManager.default.removeItem(at: url) } }
}
