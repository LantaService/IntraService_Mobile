import Foundation
import Security

enum KeychainStorage {
    private static let service = "com.lantaservice.intra.auth"
    private static let credsKey = "remembered_credentials"
    private static let sessionKey = "active_session"
    private static let portalUrlKey = "portal_base_url"
    private static let telemetryKeyKey = "portal_telemetry_key"

    struct RememberedCreds: Codable {
        let login: String
        let password: String
        let rememberMe: Bool
    }

    static func saveRememberedCreds(_ creds: RememberedCreds) {
        if !creds.rememberMe {
            deleteItem(account: credsKey)
            return
        }
        saveCodable(creds, account: credsKey)
    }

    static func clearRememberedCreds() {
        deleteItem(account: credsKey)
    }

    static func loadRememberedCreds() -> RememberedCreds? {
        loadCodable(RememberedCreds.self, account: credsKey)
    }

    static func saveSession(_ session: UserSession, persistPassword: Bool = true) {
        if !persistPassword {
            deleteItem(account: sessionKey)
            return
        }
        saveCodable(session, account: sessionKey)
    }

    static func sanitizedSessionForDisk(_ session: UserSession, persistPassword: Bool) -> UserSession? {
        persistPassword ? session : nil
    }

    static func loadSession() -> UserSession? {
        loadCodable(UserSession.self, account: sessionKey)
    }

    static func clearSession() {
        deleteItem(account: sessionKey)
    }

    static func savePortalBaseUrl(_ url: String) {
        let clean = ManagerPortalHelper.normalizePortalBaseUrl(url)
        UserDefaults.standard.removeObject(forKey: portalUrlKey)
        if clean.isEmpty {
            deleteItem(account: portalUrlKey)
        } else {
            saveString(clean, account: portalUrlKey)
        }
    }

    static func loadPortalBaseUrl() -> String {
        if let saved = loadString(account: portalUrlKey) {
            let clean = ManagerPortalHelper.normalizePortalBaseUrl(saved)
            if !clean.isEmpty {
                return clean
            }
        }
        let legacy = ManagerPortalHelper.normalizePortalBaseUrl(UserDefaults.standard.string(forKey: portalUrlKey) ?? "")
        if !legacy.isEmpty {
            saveString(legacy, account: portalUrlKey)
            UserDefaults.standard.removeObject(forKey: portalUrlKey)
            return legacy
        }
        return IntraConfig.defaultPortalBaseURL
    }

    static func saveTelemetryKey(_ key: String) {
        let clean = key.trimmingCharacters(in: .whitespacesAndNewlines)
        UserDefaults.standard.removeObject(forKey: telemetryKeyKey)
        if clean.isEmpty {
            deleteItem(account: telemetryKeyKey)
        } else {
            saveString(clean, account: telemetryKeyKey)
        }
    }

    static func loadTelemetryKey() -> String {
        if let saved = loadString(account: telemetryKeyKey) {
            return saved.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let legacy = (UserDefaults.standard.string(forKey: telemetryKeyKey) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !legacy.isEmpty {
            saveString(legacy, account: telemetryKeyKey)
            UserDefaults.standard.removeObject(forKey: telemetryKeyKey)
        }
        return legacy
    }

    static func baseQuery(account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    static func buildSaveAttributes(data: Data, account: String) -> [String: Any] {
        var attrs = baseQuery(account: account)
        attrs[kSecValueData as String] = data
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return attrs
    }

    private static func deleteItem(account: String) {
        SecItemDelete(baseQuery(account: account) as CFDictionary)
    }

    private static func saveRawData(_ data: Data, account: String) {
        let query = baseQuery(account: account)
        // Delete existing item (including legacy non-ThisDeviceOnly entries) before adding ThisDeviceOnly
        SecItemDelete(query as CFDictionary)
        let attrs = buildSaveAttributes(data: data, account: account)
        let status = SecItemAdd(attrs as CFDictionary, nil)
        if status == errSecDuplicateItem {
            SecItemDelete(query as CFDictionary)
            SecItemAdd(attrs as CFDictionary, nil)
        }
    }

    private static func loadRawData(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var ref: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &ref)
        guard status == errSecSuccess,
              let dict = ref as? [String: Any],
              let data = dict[kSecValueData as String] as? Data else {
            return nil
        }
        // Migrate legacy non-ThisDeviceOnly item in-place to ThisDeviceOnly
        if let accessible = dict[kSecAttrAccessible as String] as? String,
           accessible != (kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String) {
            saveRawData(data, account: account)
        }
        return data
    }

    private static func saveString(_ value: String, account: String) {
        saveRawData(Data(value.utf8), account: account)
    }

    private static func loadString(account: String) -> String? {
        guard let data = loadRawData(account: account) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func saveCodable<T: Encodable>(_ value: T, account: String) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        saveRawData(data, account: account)
    }

    private static func loadCodable<T: Decodable>(_ type: T.Type, account: String) -> T? {
        guard let data = loadRawData(account: account) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }
}
