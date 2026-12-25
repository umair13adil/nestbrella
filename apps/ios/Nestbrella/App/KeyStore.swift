import CryptoKit
import Foundation
import Security

/// Random keys in the Keychain. They never leave this device and need the phone to be unlocked.
enum KeyStore {
    struct Failure: Error { let status: OSStatus }

    private static func query(_ name: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "nestbrella.keys", kSecAttrAccount: name]
    }

    static func read(_ name: String) throws -> SymmetricKey? {
        var q = query(name)
        q[kSecReturnData] = true
        var out: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &out)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = out as? Data else { throw Failure(status: status) }
        return SymmetricKey(data: data)
    }

    static func readOrCreate(_ name: String) throws -> SymmetricKey {
        if let key = try read(name) { return key }
        let key = SymmetricKey(size: .bits256)
        var q = query(name)
        q[kSecValueData] = key.withUnsafeBytes { Data($0) }
        q[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        guard status == errSecSuccess else { throw Failure(status: status) }
        return key
    }

    static func delete(_ name: String) { SecItemDelete(query(name) as CFDictionary) }
}
