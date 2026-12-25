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

    static func saveSession(_ session: UserSession) {
        saveCodable(session, account: sessionKey)
    }

    static func loadSession() -> UserSession? {
        loadCodable(UserSession.self, account: sessionKey)
    }

    static func clearSession() {
        deleteItem(account: sessionKey)
    }

    static func savePortalBaseUrl(_ url: String) {
        let clean = ManagerPortalHelper.normalizePortalBaseUrl(url)
        UserDefaults.standard.set(clean, forKey: portalUrlKey)
    }

    static func loadPortalBaseUrl() -> String {
        let saved = ManagerPortalHelper.normalizePortalBaseUrl(UserDefaults.standard.string(forKey: portalUrlKey) ?? "")
        return saved.isEmpty ? IntraConfig.defaultPortalBaseURL : saved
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

    private static func deleteItem(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }

    private static func saveString(_ value: String, account: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
        var attrs = query
        attrs[kSecValueData as String] = data
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(attrs as CFDictionary, nil)
    }

    private static func loadString(account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var ref: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &ref)
        guard status == errSecSuccess, let data = ref as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func saveCodable<T: Encodable>(_ value: T, account: String) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
        var attrs = query
        attrs[kSecValueData as String] = data
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(attrs as CFDictionary, nil)
    }

    private static func loadCodable<T: Decodable>(_ type: T.Type, account: String) -> T? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var ref: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &ref)
        guard status == errSecSuccess, let data = ref as? Data else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }
}
