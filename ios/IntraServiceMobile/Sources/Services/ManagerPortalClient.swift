import Foundation
import UIKit

enum ManagerPortalHelper {
    static func normalizePortalBaseUrl(_ raw: String) -> String {
        var clean = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while clean.hasSuffix("/") {
            clean.removeLast()
        }
        if clean.isEmpty { return "" }
        let lower = clean.lowercased()
        if lower.hasPrefix("http://") || lower.hasPrefix("https://") {
            return clean
        }
        return "https://\(clean)"
    }

    static func buildStatsURL(
        baseUrl: String,
        preset: String = "today",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "mine",
        login: String = "",
        includeTickets: Bool = false,
        tzOffsetMinutes: Int = TimeZone.current.secondsFromGMT() / 60
    ) -> URL? {
        let base = normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, var comps = URLComponents(string: "\(base)/api/manager/stats") else {
            return nil
        }
        var query: [URLQueryItem] = []
        let cleanDay = day.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanFrom = from.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanTo = to.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPreset = preset.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleanDay.isEmpty {
            query.append(URLQueryItem(name: "day", value: cleanDay))
        } else if !cleanFrom.isEmpty || !cleanTo.isEmpty {
            if !cleanFrom.isEmpty { query.append(URLQueryItem(name: "from", value: cleanFrom)) }
            if !cleanTo.isEmpty { query.append(URLQueryItem(name: "to", value: cleanTo)) }
        } else if !cleanPreset.isEmpty {
            query.append(URLQueryItem(name: "preset", value: cleanPreset))
        }
        let cleanScope = scope.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !cleanScope.isEmpty {
            query.append(URLQueryItem(name: "scope", value: cleanScope))
        }
        let cleanLogin = login.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleanLogin.isEmpty {
            query.append(URLQueryItem(name: "login", value: cleanLogin))
        }
        if includeTickets {
            query.append(URLQueryItem(name: "includeTickets", value: "1"))
        }
        query.append(URLQueryItem(name: "tzOffsetMinutes", value: String(tzOffsetMinutes)))
        comps.queryItems = query
        return comps.url
    }
}

struct ManagerEngineerTicket: Codable, Identifiable, Equatable {
    let id: Int
    let name: String
    let statusName: String
    let bucket: String
    let deadlineText: String
    let isOverdue: Bool
    let address: String

    init(
        id: Int = 0,
        name: String = "",
        statusName: String = "",
        bucket: String = "",
        deadlineText: String = "",
        isOverdue: Bool = false,
        address: String = ""
    ) {
        self.id = id
        self.name = name
        self.statusName = statusName
        self.bucket = bucket
        self.deadlineText = deadlineText
        self.isOverdue = isOverdue
        self.address = address
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(Int.self, forKey: .id) ?? 0
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        statusName = try c.decodeIfPresent(String.self, forKey: .statusName) ?? ""
        bucket = try c.decodeIfPresent(String.self, forKey: .bucket) ?? ""
        deadlineText = try c.decodeIfPresent(String.self, forKey: .deadlineText) ?? ""
        isOverdue = try c.decodeIfPresent(Bool.self, forKey: .isOverdue) ?? false
        address = try c.decodeIfPresent(String.self, forKey: .address) ?? ""
    }
}

struct ManagerLiveEngineer: Codable, Identifiable, Equatable {
    var id: String { login }
    let login: String
    let fio: String
    let platform: String
    let appVersion: String
    let department: String
    let position: String
    let online: Bool
    let lastSeenMs: Int64
    let lastGeoText: String
    let lastLat: Double?
    let lastLon: Double?
    let lastAccuracy: Double?
    let lastAddress: String
    let inWorkCount: Int
    let overdueCount: Int
    let completedCount: Int
    let isSelected: Bool
    let isHidden: Bool
    let tickets: [ManagerEngineerTicket]

    enum CodingKeys: String, CodingKey {
        case login, fio, platform, appVersion, department, position, online, isOnline, lastSeenMs, lastGeoText
        case lastLat, lastLon, lastAccuracy, lastAddress
        case inWorkCount, overdueCount, completedCount, isSelected, isHidden, tickets
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        login = try c.decodeIfPresent(String.self, forKey: .login) ?? ""
        fio = try c.decodeIfPresent(String.self, forKey: .fio) ?? ""
        platform = try c.decodeIfPresent(String.self, forKey: .platform) ?? ""
        appVersion = try c.decodeIfPresent(String.self, forKey: .appVersion) ?? ""
        department = try c.decodeIfPresent(String.self, forKey: .department) ?? ""
        position = try c.decodeIfPresent(String.self, forKey: .position) ?? ""
        let onlineVal = try c.decodeIfPresent(Bool.self, forKey: .online)
        let isOnlineVal = try c.decodeIfPresent(Bool.self, forKey: .isOnline)
        online = onlineVal ?? isOnlineVal ?? false
        lastSeenMs = try c.decodeIfPresent(Int64.self, forKey: .lastSeenMs) ?? 0
        lastGeoText = try c.decodeIfPresent(String.self, forKey: .lastGeoText) ?? ""
        lastLat = try c.decodeIfPresent(Double.self, forKey: .lastLat)
        lastLon = try c.decodeIfPresent(Double.self, forKey: .lastLon)
        lastAccuracy = try c.decodeIfPresent(Double.self, forKey: .lastAccuracy)
        lastAddress = try c.decodeIfPresent(String.self, forKey: .lastAddress) ?? ""
        inWorkCount = try c.decodeIfPresent(Int.self, forKey: .inWorkCount) ?? 0
        overdueCount = try c.decodeIfPresent(Int.self, forKey: .overdueCount) ?? 0
        completedCount = try c.decodeIfPresent(Int.self, forKey: .completedCount) ?? 0
        isSelected = try c.decodeIfPresent(Bool.self, forKey: .isSelected) ?? false
        isHidden = try c.decodeIfPresent(Bool.self, forKey: .isHidden) ?? false
        tickets = try c.decodeIfPresent([ManagerEngineerTicket].self, forKey: .tickets) ?? []
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(login, forKey: .login)
        try c.encode(fio, forKey: .fio)
        try c.encode(platform, forKey: .platform)
        try c.encode(appVersion, forKey: .appVersion)
        try c.encode(department, forKey: .department)
        try c.encode(position, forKey: .position)
        try c.encode(online, forKey: .online)
        try c.encode(lastSeenMs, forKey: .lastSeenMs)
        try c.encode(lastGeoText, forKey: .lastGeoText)
        try c.encodeIfPresent(lastLat, forKey: .lastLat)
        try c.encodeIfPresent(lastLon, forKey: .lastLon)
        try c.encodeIfPresent(lastAccuracy, forKey: .lastAccuracy)
        try c.encode(lastAddress, forKey: .lastAddress)
        try c.encode(inWorkCount, forKey: .inWorkCount)
        try c.encode(overdueCount, forKey: .overdueCount)
        try c.encode(completedCount, forKey: .completedCount)
        try c.encode(isSelected, forKey: .isSelected)
        try c.encode(isHidden, forKey: .isHidden)
        try c.encode(tickets, forKey: .tickets)
    }
}

struct ManagerTeamPrefs: Equatable {
    let filterConfigured: Bool
    let selectedLogins: Set<String>
}

struct ManagerLivePayload {
    let engineers: [ManagerLiveEngineer]
    let prefs: ManagerTeamPrefs
    let canSyncDirectory: Bool
}

struct ManagerGeoPoint: Codable, Identifiable, Equatable {
    let id: Int64
    let login: String
    let fio: String
    let lat: Double
    let lon: Double
    let accuracy: Double?
    let address: String
    let eventType: String
    let ticketId: Int?
    let createdText: String
    let createdAtMs: Int64

    private enum LegacyCodingKeys: String, CodingKey {
        case createdMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let legacy = try decoder.container(keyedBy: LegacyCodingKeys.self)
        id = try c.decodeIfPresent(Int64.self, forKey: .id) ?? 0
        login = try c.decodeIfPresent(String.self, forKey: .login) ?? ""
        fio = try c.decodeIfPresent(String.self, forKey: .fio) ?? ""
        lat = try c.decodeIfPresent(Double.self, forKey: .lat) ?? 0
        lon = try c.decodeIfPresent(Double.self, forKey: .lon) ?? 0
        accuracy = try c.decodeIfPresent(Double.self, forKey: .accuracy)
        address = try c.decodeIfPresent(String.self, forKey: .address) ?? ""
        eventType = try c.decodeIfPresent(String.self, forKey: .eventType) ?? ""
        ticketId = try c.decodeIfPresent(Int.self, forKey: .ticketId)
        createdText = try c.decodeIfPresent(String.self, forKey: .createdText) ?? ""
        createdAtMs = try c.decodeIfPresent(Int64.self, forKey: .createdAtMs)
            ?? (try legacy.decodeIfPresent(Int64.self, forKey: .createdMs))
            ?? 0
    }
}

struct AdminDiagnosticLog: Codable, Identifiable, Equatable {
    let id: Int64
    let createdAtMs: Int64
    let createdText: String
    let login: String
    let fio: String
    let level: String
    let eventType: String
    let platform: String
    let appVersion: String
    let message: String
    let detailsJson: String

    private enum LegacyCodingKeys: String, CodingKey {
        case createdMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let legacy = try decoder.container(keyedBy: LegacyCodingKeys.self)
        id = try c.decodeIfPresent(Int64.self, forKey: .id) ?? 0
        createdAtMs = try c.decodeIfPresent(Int64.self, forKey: .createdAtMs)
            ?? (try legacy.decodeIfPresent(Int64.self, forKey: .createdMs))
            ?? 0
        createdText = try c.decodeIfPresent(String.self, forKey: .createdText) ?? ""
        login = try c.decodeIfPresent(String.self, forKey: .login) ?? ""
        fio = try c.decodeIfPresent(String.self, forKey: .fio) ?? ""
        level = try c.decodeIfPresent(String.self, forKey: .level) ?? "info"
        eventType = try c.decodeIfPresent(String.self, forKey: .eventType) ?? ""
        platform = try c.decodeIfPresent(String.self, forKey: .platform) ?? ""
        appVersion = try c.decodeIfPresent(String.self, forKey: .appVersion) ?? ""
        message = try c.decodeIfPresent(String.self, forKey: .message) ?? ""
        detailsJson = try c.decodeIfPresent(String.self, forKey: .detailsJson) ?? "{}"
    }
}

struct PortalAppAuthResult {
    let role: String
    let authMode: String
    let token: String?
    let username: String
    let displayName: String
    let canSwitchToEngineer: Bool
    let hasIntraSession: Bool
    let intraUserId: Int
}

enum ManagerPortalError: LocalizedError {
    case authRejected(Int, String)
    case unauthorized
    case forbidden(String)
    case notFound(String)
    case server(String)

    var errorDescription: String? {
        switch self {
        case .authRejected(_, let msg): return msg
        case .unauthorized: return "Сессия менеджера истекла. Войдите повторно."
        case .forbidden(let msg): return msg
        case .notFound(let msg): return msg
        case .server(let msg): return msg
        }
    }
}

struct ManagerStatsPeriod: Codable, Equatable, Sendable {
    let preset: String
    let label: String
    let fromDate: String
    let toDate: String
    let fromMs: Int64
    let toMs: Int64

    init(
        preset: String = "today",
        label: String = "Сегодня",
        fromDate: String = "",
        toDate: String = "",
        fromMs: Int64 = 0,
        toMs: Int64 = 0
    ) {
        self.preset = preset
        self.label = label
        self.fromDate = fromDate
        self.toDate = toDate
        self.fromMs = fromMs
        self.toMs = toMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        preset = try c.decodeIfPresent(String.self, forKey: .preset) ?? ""
        label = try c.decodeIfPresent(String.self, forKey: .label) ?? ""
        fromDate = try c.decodeIfPresent(String.self, forKey: .fromDate) ?? ""
        toDate = try c.decodeIfPresent(String.self, forKey: .toDate) ?? ""
        fromMs = try c.decodeIfPresent(Int64.self, forKey: .fromMs) ?? 0
        toMs = try c.decodeIfPresent(Int64.self, forKey: .toMs) ?? 0
    }
}

struct ManagerStatsSummary: Codable, Equatable, Sendable {
    let engineerCount: Int
    let totalCount: Int
    let inProgressCount: Int
    let completedCount: Int
    let overdueCount: Int

    init(
        engineerCount: Int = 0,
        totalCount: Int = 0,
        inProgressCount: Int = 0,
        completedCount: Int = 0,
        overdueCount: Int = 0
    ) {
        self.engineerCount = engineerCount
        self.totalCount = totalCount
        self.inProgressCount = inProgressCount
        self.completedCount = completedCount
        self.overdueCount = overdueCount
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        engineerCount = try c.decodeIfPresent(Int.self, forKey: .engineerCount) ?? 0
        totalCount = try c.decodeIfPresent(Int.self, forKey: .totalCount) ?? 0
        inProgressCount = try c.decodeIfPresent(Int.self, forKey: .inProgressCount) ?? 0
        completedCount = try c.decodeIfPresent(Int.self, forKey: .completedCount) ?? 0
        overdueCount = try c.decodeIfPresent(Int.self, forKey: .overdueCount) ?? 0
    }
}

struct ManagerStatsEngineer: Codable, Identifiable, Equatable, Sendable {
    var id: String { login }
    let login: String
    let fio: String
    let department: String
    let position: String
    let platform: String
    let online: Bool
    let lastGeoText: String
    let lastAddress: String
    let totalCount: Int
    let inProgressCount: Int
    let completedCount: Int
    let overdueCount: Int
    let isSelected: Bool

    enum CodingKeys: String, CodingKey {
        case login, fio, department, position, platform, online, isOnline
        case lastGeoText, lastAddress, totalCount, inProgressCount, inWorkCount
        case completedCount, overdueCount, isSelected
    }

    init(
        login: String = "",
        fio: String = "",
        department: String = "",
        position: String = "",
        platform: String = "",
        online: Bool = false,
        lastGeoText: String = "",
        lastAddress: String = "",
        totalCount: Int = 0,
        inProgressCount: Int = 0,
        completedCount: Int = 0,
        overdueCount: Int = 0,
        isSelected: Bool = false
    ) {
        self.login = login
        self.fio = fio
        self.department = department
        self.position = position
        self.platform = platform
        self.online = online
        self.lastGeoText = lastGeoText
        self.lastAddress = lastAddress
        self.totalCount = totalCount
        self.inProgressCount = inProgressCount
        self.completedCount = completedCount
        self.overdueCount = overdueCount
        self.isSelected = isSelected
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        login = try c.decodeIfPresent(String.self, forKey: .login) ?? ""
        fio = try c.decodeIfPresent(String.self, forKey: .fio) ?? ""
        department = try c.decodeIfPresent(String.self, forKey: .department) ?? ""
        position = try c.decodeIfPresent(String.self, forKey: .position) ?? ""
        platform = try c.decodeIfPresent(String.self, forKey: .platform) ?? ""
        let onl = try c.decodeIfPresent(Bool.self, forKey: .online)
        let isOnl = try c.decodeIfPresent(Bool.self, forKey: .isOnline)
        online = onl ?? isOnl ?? false
        lastGeoText = try c.decodeIfPresent(String.self, forKey: .lastGeoText) ?? ""
        lastAddress = try c.decodeIfPresent(String.self, forKey: .lastAddress) ?? ""
        totalCount = try c.decodeIfPresent(Int.self, forKey: .totalCount) ?? 0
        let inProg = try c.decodeIfPresent(Int.self, forKey: .inProgressCount)
        let inWork = try c.decodeIfPresent(Int.self, forKey: .inWorkCount)
        inProgressCount = inProg ?? inWork ?? 0
        completedCount = try c.decodeIfPresent(Int.self, forKey: .completedCount) ?? 0
        overdueCount = try c.decodeIfPresent(Int.self, forKey: .overdueCount) ?? 0
        isSelected = try c.decodeIfPresent(Bool.self, forKey: .isSelected) ?? false
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(login, forKey: .login)
        try c.encode(fio, forKey: .fio)
        try c.encode(department, forKey: .department)
        try c.encode(position, forKey: .position)
        try c.encode(platform, forKey: .platform)
        try c.encode(online, forKey: .online)
        try c.encode(lastGeoText, forKey: .lastGeoText)
        try c.encode(lastAddress, forKey: .lastAddress)
        try c.encode(totalCount, forKey: .totalCount)
        try c.encode(inProgressCount, forKey: .inProgressCount)
        try c.encode(completedCount, forKey: .completedCount)
        try c.encode(overdueCount, forKey: .overdueCount)
        try c.encode(isSelected, forKey: .isSelected)
    }
}

struct ManagerStatsTicket: Codable, Identifiable, Equatable, Sendable {
    let id: Int
    let login: String
    let fio: String
    let name: String
    let statusName: String
    let bucket: String
    let deadlineText: String
    let createdText: String
    let changedText: String
    let closedText: String
    let isOverdue: Bool
    let isCompleted: Bool
    let isClosed: Bool
    let address: String

    init(
        id: Int = 0,
        login: String = "",
        fio: String = "",
        name: String = "",
        statusName: String = "",
        bucket: String = "",
        deadlineText: String = "",
        createdText: String = "",
        changedText: String = "",
        closedText: String = "",
        isOverdue: Bool = false,
        isCompleted: Bool = false,
        isClosed: Bool = false,
        address: String = ""
    ) {
        self.id = id
        self.login = login
        self.fio = fio
        self.name = name
        self.statusName = statusName
        self.bucket = bucket
        self.deadlineText = deadlineText
        self.createdText = createdText
        self.changedText = changedText
        self.closedText = closedText
        self.isOverdue = isOverdue
        self.isCompleted = isCompleted
        self.isClosed = isClosed
        self.address = address
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(Int.self, forKey: .id) ?? 0
        login = try c.decodeIfPresent(String.self, forKey: .login) ?? ""
        fio = try c.decodeIfPresent(String.self, forKey: .fio) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        statusName = try c.decodeIfPresent(String.self, forKey: .statusName) ?? ""
        bucket = try c.decodeIfPresent(String.self, forKey: .bucket) ?? ""
        deadlineText = try c.decodeIfPresent(String.self, forKey: .deadlineText) ?? ""
        createdText = try c.decodeIfPresent(String.self, forKey: .createdText) ?? ""
        changedText = try c.decodeIfPresent(String.self, forKey: .changedText) ?? ""
        closedText = try c.decodeIfPresent(String.self, forKey: .closedText) ?? ""
        isOverdue = try c.decodeIfPresent(Bool.self, forKey: .isOverdue) ?? false
        isCompleted = try c.decodeIfPresent(Bool.self, forKey: .isCompleted) ?? false
        isClosed = try c.decodeIfPresent(Bool.self, forKey: .isClosed) ?? false
        address = try c.decodeIfPresent(String.self, forKey: .address) ?? ""
    }
}

struct ManagerStatsResponse: Codable, Equatable, Sendable {
    let ok: Bool
    let generatedAt: String
    let period: ManagerStatsPeriod
    let scope: String
    let filterConfigured: Bool
    let selectedLogins: [String]
    let summary: ManagerStatsSummary
    let engineers: [ManagerStatsEngineer]
    let tickets: [ManagerStatsTicket]

    init(
        ok: Bool = true,
        generatedAt: String = "",
        period: ManagerStatsPeriod = ManagerStatsPeriod(),
        scope: String = "mine",
        filterConfigured: Bool = false,
        selectedLogins: [String] = [],
        summary: ManagerStatsSummary = ManagerStatsSummary(),
        engineers: [ManagerStatsEngineer] = [],
        tickets: [ManagerStatsTicket] = []
    ) {
        self.ok = ok
        self.generatedAt = generatedAt
        self.period = period
        self.scope = scope
        self.filterConfigured = filterConfigured
        self.selectedLogins = selectedLogins
        self.summary = summary
        self.engineers = engineers
        self.tickets = tickets
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        generatedAt = try c.decodeIfPresent(String.self, forKey: .generatedAt) ?? ""
        period = try c.decodeIfPresent(ManagerStatsPeriod.self, forKey: .period) ?? ManagerStatsPeriod()
        scope = try c.decodeIfPresent(String.self, forKey: .scope) ?? "mine"
        filterConfigured = try c.decodeIfPresent(Bool.self, forKey: .filterConfigured) ?? false
        selectedLogins = try c.decodeIfPresent([String].self, forKey: .selectedLogins) ?? []
        summary = try c.decodeIfPresent(ManagerStatsSummary.self, forKey: .summary) ?? ManagerStatsSummary()
        engineers = try c.decodeIfPresent([ManagerStatsEngineer].self, forKey: .engineers) ?? []
        tickets = try c.decodeIfPresent([ManagerStatsTicket].self, forKey: .tickets) ?? []
    }
}

struct PrivacyDeleteResult: Decodable, Equatable {
    let ok: Bool
    let geoDeleted: Int
    let logsDeleted: Int
    let ticketsDeleted: Int
    let profileScrubbed: Bool

    enum CodingKeys: String, CodingKey {
        case ok, geoDeleted, logsDeleted, ticketsDeleted, profileScrubbed
    }

    init(
        ok: Bool = true,
        geoDeleted: Int = 0,
        logsDeleted: Int = 0,
        ticketsDeleted: Int = 0,
        profileScrubbed: Bool = false
    ) {
        self.ok = ok
        self.geoDeleted = geoDeleted
        self.logsDeleted = logsDeleted
        self.ticketsDeleted = ticketsDeleted
        self.profileScrubbed = profileScrubbed
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        geoDeleted = try c.decodeIfPresent(Int.self, forKey: .geoDeleted) ?? 0
        logsDeleted = try c.decodeIfPresent(Int.self, forKey: .logsDeleted) ?? 0
        ticketsDeleted = try c.decodeIfPresent(Int.self, forKey: .ticketsDeleted) ?? 0
        profileScrubbed = try c.decodeIfPresent(Bool.self, forKey: .profileScrubbed) ?? false
    }
}

final class ManagerPortalClient: @unchecked Sendable {
    private let session: URLSession
    private let directSession: URLSession
    private let tls12DirectSession: URLSession
    private let tls12SystemSession: URLSession

    init(protocolClasses: [AnyClass]? = nil) {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 12
        cfg.timeoutIntervalForResource = 20
        if let protocolClasses { cfg.protocolClasses = protocolClasses }
        self.session = URLSession(configuration: cfg)

        let directCfg = URLSessionConfiguration.ephemeral
        directCfg.timeoutIntervalForRequest = 10
        directCfg.timeoutIntervalForResource = 20
        directCfg.waitsForConnectivity = false
        directCfg.connectionProxyDictionary = [:]
        if let protocolClasses { directCfg.protocolClasses = protocolClasses }
        self.directSession = URLSession(configuration: directCfg)

        let tls12DirectCfg = URLSessionConfiguration.ephemeral
        tls12DirectCfg.timeoutIntervalForRequest = 10
        tls12DirectCfg.timeoutIntervalForResource = 20
        tls12DirectCfg.waitsForConnectivity = false
        tls12DirectCfg.connectionProxyDictionary = [:]
        tls12DirectCfg.tlsMinimumSupportedProtocolVersion = .TLSv12
        tls12DirectCfg.tlsMaximumSupportedProtocolVersion = .TLSv12
        if let protocolClasses { tls12DirectCfg.protocolClasses = protocolClasses }
        self.tls12DirectSession = URLSession(configuration: tls12DirectCfg)

        let tls12SysCfg = URLSessionConfiguration.ephemeral
        tls12SysCfg.timeoutIntervalForRequest = 10
        tls12SysCfg.timeoutIntervalForResource = 20
        tls12SysCfg.waitsForConnectivity = false
        tls12SysCfg.tlsMinimumSupportedProtocolVersion = .TLSv12
        tls12SysCfg.tlsMaximumSupportedProtocolVersion = .TLSv12
        if let protocolClasses { tls12SysCfg.protocolClasses = protocolClasses }
        self.tls12SystemSession = URLSession(configuration: tls12SysCfg)
    }

    deinit {
        session.invalidateAndCancel()
        directSession.invalidateAndCancel()
        tls12DirectSession.invalidateAndCancel()
        tls12SystemSession.invalidateAndCancel()
    }

    private func perform(_ req: URLRequest) async throws -> (Data, URLResponse) {
        let sessionsToTry: [URLSession] = VpnNetworkDetector.isVpnActive()
            ? [tls12SystemSession, tls12DirectSession, directSession, session]
            : [session, tls12SystemSession]
        var lastError: Error?
        for activeSession in sessionsToTry {
            do {
                return try await activeSession.data(for: req)
            } catch is CancellationError {
                throw CancellationError()
            } catch let urlErr as URLError where urlErr.code == .cancelled {
                throw urlErr
            } catch let urlErr as URLError where urlErr.code == .notConnectedToInternet {
                throw urlErr
            } catch {
                lastError = error
            }
        }
        throw lastError ?? ManagerPortalError.server("Ошибка сети")
    }

    func checkConfig(baseUrl: String) async throws -> String {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, let url = URL(string: "\(base)/api/app-config") else {
            throw ManagerPortalError.server("Некорректный адрес сервера VPS")
        }
        var req = URLRequest(url: url)
        req.httpMethod = "GET"
        let (data, resp) = try await perform(req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200...299).contains(code) else {
            throw ManagerPortalError.server("Сервер ответил HTTP \(code)")
        }
        if let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           dict["ok"] as? Bool == true {
            return (dict["version"] as? String) ?? "ok"
        }
        throw ManagerPortalError.server("Некорректный ответ сервера")
    }

    func appAuth(baseUrl: String, login: String, password: String) async throws -> PortalAppAuthResult {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, let url = URL(string: "\(base)/api/app-auth") else {
            throw ManagerPortalError.server("Не указан адрес сервера VPS")
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "login": login.trimmingCharacters(in: .whitespacesAndNewlines),
            "password": password
        ])
        let (data, resp) = try await perform(req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let dict = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        if code == 401 || code == 403 {
            let msg = (dict["error"] as? String) ?? "Неверный логин или пароль"
            throw ManagerPortalError.authRejected(code, msg)
        }
        guard (200...299).contains(code) else {
            let msg = (dict["error"] as? String) ?? "Ошибка сервера (HTTP \(code))"
            throw ManagerPortalError.server(msg)
        }
        let userDict = dict["user"] as? [String: Any]
        let role = (dict["role"] as? String) ?? (userDict?["role"] as? String) ?? "engineer"
        let authMode = (dict["authMode"] as? String) ?? "intraservice"
        let token = (dict["token"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let username = ((userDict?["username"] as? String) ?? login).trimmingCharacters(in: .whitespacesAndNewlines)
        let displayName = ((userDict?["displayName"] as? String) ?? username).trimmingCharacters(in: .whitespacesAndNewlines)
        let canSwitch = (userDict?["canSwitchToEngineer"] as? Bool) ?? (role == "admin" || role == "manager")
        let hasIntra = (userDict?["hasIntraSession"] as? Bool) ?? (authMode == "intraservice")
        let intraUserId = (dict["intraUserId"] as? Int) ?? 0
        return PortalAppAuthResult(
            role: role,
            authMode: authMode,
            token: (token?.isEmpty == false) ? token : nil,
            username: username,
            displayName: displayName,
            canSwitchToEngineer: canSwitch,
            hasIntraSession: hasIntra,
            intraUserId: intraUserId
        )
    }

    private struct PrefsDto: Decodable {
        let filterConfigured: Bool?
        let selectedLogins: [String]?
    }
    private struct DirMetaDto: Decodable {
        let canSyncDirectory: Bool?
    }
    private struct LiveResp: Decodable {
        let engineers: [ManagerLiveEngineer]?
        let managerPrefs: PrefsDto?
        let directoryMeta: DirMetaDto?
    }
    private struct PrefsResp: Decodable {
        let managerPrefs: PrefsDto?
    }
    private struct SyncDirResp: Decodable {
        let totalCount: Int?
    }
    private struct GeoHistResp: Decodable { let items: [ManagerGeoPoint]? }
    private struct LogsResp: Decodable { let items: [AdminDiagnosticLog]? }

    func fetchLive(baseUrl: String, token: String) async throws -> ManagerLivePayload {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard let url = URL(string: "\(base)/api/manager/live") else {
            throw ManagerPortalError.server("Некорректный URL")
        }
        var req = URLRequest(url: url)
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        let decoded = try JSONDecoder().decode(LiveResp.self, from: data)
        let sel = Set((decoded.managerPrefs?.selectedLogins ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }.filter { !$0.isEmpty })
        let prefs = ManagerTeamPrefs(
            filterConfigured: decoded.managerPrefs?.filterConfigured ?? false,
            selectedLogins: sel
        )
        return ManagerLivePayload(
            engineers: decoded.engineers ?? [],
            prefs: prefs,
            canSyncDirectory: decoded.directoryMeta?.canSyncDirectory ?? false
        )
    }

    func savePreferences(
        baseUrl: String,
        token: String,
        filterConfigured: Bool? = nil,
        selectedLogins: [String]? = nil,
        addLogins: [String]? = nil,
        removeLogins: [String]? = nil
    ) async throws -> ManagerTeamPrefs {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard let url = URL(string: "\(base)/api/manager/preferences") else {
            throw ManagerPortalError.server("Некорректный URL")
        }
        var body: [String: Any] = [:]
        if let fc = filterConfigured { body["filterConfigured"] = fc }
        if let sl = selectedLogins { body["selectedLogins"] = sl }
        if let al = addLogins { body["addLogins"] = al }
        if let rl = removeLogins { body["removeLogins"] = rl }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        let decoded = try JSONDecoder().decode(PrefsResp.self, from: data)
        let sel = Set((decoded.managerPrefs?.selectedLogins ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }.filter { !$0.isEmpty })
        return ManagerTeamPrefs(
            filterConfigured: decoded.managerPrefs?.filterConfigured ?? false,
            selectedLogins: sel
        )
    }

    func syncDirectory(baseUrl: String, token: String) async throws -> Int {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard let url = URL(string: "\(base)/api/manager/sync-directory") else {
            throw ManagerPortalError.server("Некорректный URL")
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.httpBody = "{}".data(using: .utf8)
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        let decoded = try JSONDecoder().decode(SyncDirResp.self, from: data)
        return decoded.totalCount ?? 0
    }

    func fetchStats(
        baseUrl: String,
        token: String,
        preset: String = "today",
        day: String = "",
        from: String = "",
        to: String = "",
        scope: String = "mine",
        login: String = "",
        includeTickets: Bool = false,
        tzOffsetMinutes: Int = TimeZone.current.secondsFromGMT() / 60
    ) async throws -> ManagerStatsResponse {
        guard let url = ManagerPortalHelper.buildStatsURL(
            baseUrl: baseUrl,
            preset: preset,
            day: day,
            from: from,
            to: to,
            scope: scope,
            login: login,
            includeTickets: includeTickets,
            tzOffsetMinutes: tzOffsetMinutes
        ) else {
            throw ManagerPortalError.server("Некорректный URL статистики")
        }
        var req = URLRequest(url: url)
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        return try JSONDecoder().decode(ManagerStatsResponse.self, from: data)
    }

    func fetchGeoHistory(baseUrl: String, token: String, login: String = "", search: String = "", date: String = "", scope: String = "", limit: Int = 500) async throws -> [ManagerGeoPoint] {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard var comps = URLComponents(string: "\(base)/api/manager/geo-history") else {
            throw ManagerPortalError.server("Некорректный URL")
        }
        var query: [URLQueryItem] = [URLQueryItem(name: "limit", value: String(limit))]
        if !login.trimmingCharacters(in: .whitespaces).isEmpty {
            query.append(URLQueryItem(name: "login", value: login.trimmingCharacters(in: .whitespaces)))
        }
        let cleanSearch = search.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleanSearch.isEmpty {
            query.append(URLQueryItem(name: "search", value: cleanSearch))
        }
        if !date.trimmingCharacters(in: .whitespaces).isEmpty {
            query.append(URLQueryItem(name: "date", value: date.trimmingCharacters(in: .whitespaces)))
        }
        if !scope.trimmingCharacters(in: .whitespaces).isEmpty {
            query.append(URLQueryItem(name: "scope", value: scope.trimmingCharacters(in: .whitespaces).lowercased()))
        }
        comps.queryItems = query
        guard let url = comps.url else { throw ManagerPortalError.server("Некорректный URL") }
        var req = URLRequest(url: url)
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        let decoded = try JSONDecoder().decode(GeoHistResp.self, from: data)
        return decoded.items ?? []
    }

    func fetchAdminLogs(baseUrl: String, token: String, login: String = "", search: String = "", level: String = "", date: String = "", limit: Int = 500) async throws -> [AdminDiagnosticLog] {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard var comps = URLComponents(string: "\(base)/api/admin/logs") else {
            throw ManagerPortalError.server("Некорректный URL")
        }
        var query: [URLQueryItem] = [URLQueryItem(name: "limit", value: String(limit))]
        if !login.isEmpty { query.append(URLQueryItem(name: "login", value: login)) }
        if !search.isEmpty { query.append(URLQueryItem(name: "search", value: search)) }
        if !level.isEmpty { query.append(URLQueryItem(name: "level", value: level)) }
        if !date.isEmpty { query.append(URLQueryItem(name: "date", value: date)) }
        comps.queryItems = query
        guard let url = comps.url else { throw ManagerPortalError.server("Некорректный URL") }
        var req = URLRequest(url: url)
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        let decoded = try JSONDecoder().decode(LogsResp.self, from: data)
        return decoded.items ?? []
    }

    func downloadAdminLogsCsvToTempFile(baseUrl: String, token: String, login: String = "", search: String = "", level: String = "", date: String = "") async throws -> URL {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard var comps = URLComponents(string: "\(base)/api/admin/logs.csv") else {
            throw ManagerPortalError.server("Некорректный URL")
        }
        var query: [URLQueryItem] = [URLQueryItem(name: "limit", value: "500")]
        if !login.isEmpty { query.append(URLQueryItem(name: "login", value: login)) }
        if !search.isEmpty { query.append(URLQueryItem(name: "search", value: search)) }
        if !level.isEmpty { query.append(URLQueryItem(name: "level", value: level)) }
        if !date.isEmpty { query.append(URLQueryItem(name: "date", value: date)) }
        comps.queryItems = query
        guard let url = comps.url else { throw ManagerPortalError.server("Некорректный URL") }
        var req = URLRequest(url: url)
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        let fileUrl = FileManager.default.temporaryDirectory.appendingPathComponent("intraservice-logs.csv")
        try data.write(to: fileUrl, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return fileUrl
    }

    func exportPrivacyData(baseUrl: String, token: String) async throws -> Data {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, let url = URL(string: "\(base)/api/privacy/export") else {
            throw ManagerPortalError.server("Некорректный адрес портала")
        }
        var req = URLRequest(url: url)
        req.httpMethod = "GET"
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        return data
    }

    func deletePrivacyData(baseUrl: String, token: String, scrubProfile: Bool = false) async throws -> PrivacyDeleteResult {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, let url = URL(string: "\(base)/api/privacy/data") else {
            throw ManagerPortalError.server("Некорректный адрес портала")
        }
        var req = URLRequest(url: url)
        req.httpMethod = "DELETE"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["scrubProfile": scrubProfile])
        let (data, resp) = try await perform(req)
        try validatePortalResponse(data: data, resp: resp)
        return try JSONDecoder().decode(PrivacyDeleteResult.self, from: data)
    }

    // Silent fire-and-forget telemetry for engineers
    func sendTelemetryLog(
        baseUrl: String,
        telemetryKey: String,
        eventType: String,
        level: String = "info",
        login: String,
        fio: String,
        message: String,
        details: [String: String] = [:]
    ) async {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, let url = URL(string: "\(base)/api/telemetry/log") else { return }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        var payload: [String: Any] = [
            "eventType": String(eventType.prefix(64)),
            "level": String(level.prefix(24)),
            "login": String(login.prefix(120)),
            "fio": String(fio.prefix(160)),
            "platform": "ios",
            "appVersion": IntraConfig.appVersion,
            "clientTime": IntraDomainLogic.formatLocalDateTime(),
            "timestampMs": nowMs,
            "userAgent": "iOS \(UIDevice.current.systemVersion) (\(UIDevice.current.model))",
            "message": String(message.prefix(1000))
        ]
        if !details.isEmpty {
            let secretPattern = try? NSRegularExpression(pattern: "(pass|auth|token|cookie|secret)", options: [.caseInsensitive])
            var cleanDetails: [String: String] = [:]
            for (k, v) in details {
                let nsKey = k as NSString
                let range = NSRange(location: 0, length: nsKey.length)
                if let re = secretPattern, re.firstMatch(in: k, options: [], range: range) != nil {
                    continue
                }
                cleanDetails[k] = String(v.prefix(500))
            }
            if !cleanDetails.isEmpty {
                payload["details"] = cleanDetails
            }
        }
        await postTelemetry(url: url, telemetryKey: telemetryKey, payload: payload)
    }

    func sendTelemetryGeo(baseUrl: String, telemetryKey: String, login: String, fio: String, lat: Double, lon: Double, accuracy: Double?, address: String, eventType: String = "GEO", ticketId: Int? = nil) async {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, !login.isEmpty, let url = URL(string: "\(base)/api/telemetry/geo") else { return }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        var payload: [String: Any] = [
            "login": String(login.prefix(120)),
            "fio": String(fio.prefix(160)),
            "lat": lat,
            "lon": lon,
            "address": String(address.prefix(260)),
            "eventType": String(eventType.prefix(64)),
            "platform": "ios",
            "appVersion": IntraConfig.appVersion,
            "clientTime": IntraDomainLogic.formatLocalDateTime(),
            "timestampMs": nowMs
        ]
        if let acc = accuracy, acc.isFinite { payload["accuracy"] = acc }
        if let tid = ticketId, tid > 0 { payload["ticketId"] = tid }
        await postTelemetry(url: url, telemetryKey: telemetryKey, payload: payload)
    }

    func sendTicketsSnapshot(baseUrl: String, telemetryKey: String, login: String, fio: String, buckets: [TicketTab: [TicketItem]]) async {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, !login.isEmpty, let url = URL(string: "\(base)/api/telemetry/tickets") else { return }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        let isoFormatter = ISO8601DateFormatter()
        isoFormatter.formatOptions = [.withInternetDateTime]
        func normalizedTimestamp(_ raw: String, fallback: String = "") -> String? {
            let candidate = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            let chosen = candidate.isEmpty ? fallback.trimmingCharacters(in: .whitespacesAndNewlines) : candidate
            guard !chosen.isEmpty else { return nil }
            if let parsed = IntraDomainLogic.parseApiDate(chosen) {
                return isoFormatter.string(from: parsed)
            }
            return chosen
        }

        var ticketDicts: [[String: Any]] = []
        let pairs: [(TicketTab, String)] = [
            (.inWork, "IN_WORK"),
            (.requiresDocument, "REQUIRES_DOCUMENT"),
            (.completed, "COMPLETED"),
            (.rejected, "REJECTED"),
            (.closed, "CLOSED")
        ]
        for (tab, key) in pairs {
            for t in (buckets[tab] ?? []).prefix(50) {
                let extractedAddress = IntraDomainLogic.extractTicketAddress(
                    description: t.descriptionFull.isEmpty ? t.descriptionPreview : t.descriptionFull,
                    title: t.name
                )
                let isCompleted = (tab == .completed) || t.hasHadRepairedStatus
                let isClosed = t.isClosed || (tab == .closed)
                var itemDict: [String: Any] = [
                    "id": t.id,
                    "name": String(t.name.prefix(180)),
                    "statusName": String(t.statusName.prefix(80)),
                    "bucket": key,
                    "deadlineText": String(t.deadlineText.prefix(40)),
                    "isOverdue": t.isOverdue,
                    "isCompleted": isCompleted,
                    "isClosed": isClosed,
                    "serviceName": String(t.serviceName.prefix(100)),
                    "address": String(extractedAddress.prefix(200))
                ]
                if let sid = t.statusId {
                    itemDict["statusId"] = sid
                }
                if let createdIso = normalizedTimestamp(t.createdText) {
                    itemDict["createdAt"] = createdIso
                }
                if let changedIso = normalizedTimestamp(t.changedRaw, fallback: t.changedText) {
                    itemDict["changedAt"] = changedIso
                    if isClosed {
                        itemDict["closedAt"] = changedIso
                    }
                }
                if let deadlineIso = normalizedTimestamp(t.deadlineRaw, fallback: t.deadlineText) {
                    itemDict["deadlineAt"] = deadlineIso
                }
                ticketDicts.append(itemDict)
            }
        }
        let payload: [String: Any] = [
            "login": String(login.prefix(120)),
            "fio": String(fio.prefix(160)),
            "platform": "ios",
            "appVersion": IntraConfig.appVersion,
            "timestampMs": nowMs,
            "tickets": ticketDicts
        ]
        await postTelemetry(url: url, telemetryKey: telemetryKey, payload: payload)
    }

    func fetchOcrTemplates(baseUrl: String, telemetryKey: String, printerModel: String, docType: String = "") async -> [OcrLayoutTemplate] {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, var comps = URLComponents(string: "\(base)/api/ocr/templates") else { return [] }
        var query: [URLQueryItem] = [URLQueryItem(name: "limit", value: "60")]
        let cleanModel = PrinterModelCatalog.normalizePrinterModel(printerModel)
        if !cleanModel.isEmpty {
            query.append(URLQueryItem(name: "model", value: String(cleanModel.prefix(160))))
        }
        let cleanDoc = docType.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if !cleanDoc.isEmpty {
            query.append(URLQueryItem(name: "docType", value: cleanDoc))
        }
        comps.queryItems = query
        guard let url = comps.url else { return [] }
        var req = URLRequest(url: url)
        req.httpMethod = "GET"
        if !telemetryKey.isEmpty {
            req.setValue(telemetryKey, forHTTPHeaderField: "X-Telemetry-Key")
        }
        guard let (data, resp) = try? await perform(req),
              let http = resp as? HTTPURLResponse,
              (200...299).contains(http.statusCode),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let arr = root["templates"] as? [[String: Any]] else {
            return []
        }
        return arr.map { o in
            let box = o["bbox"] as? [String: Any]
            return OcrLayoutTemplate(
                id: (o["id"] as? NSNumber)?.int64Value ?? 0,
                modelKey: (o["modelKey"] as? String) ?? "",
                brandKey: (o["brandKey"] as? String) ?? "",
                docType: (o["docType"] as? String) ?? "",
                fieldType: (o["fieldType"] as? String) ?? "",
                anchorLabel: (o["anchorLabel"] as? String) ?? "",
                labelRel: (o["labelRel"] as? String) ?? "INLINE",
                bboxX: (box?["x"] as? NSNumber)?.doubleValue ?? 0,
                bboxY: (box?["y"] as? NSNumber)?.doubleValue ?? 0,
                bboxW: (box?["w"] as? NSNumber)?.doubleValue ?? 0,
                bboxH: (box?["h"] as? NSNumber)?.doubleValue ?? 0,
                confirmCount: max(1, (o["confirmCount"] as? NSNumber)?.intValue ?? 1),
                matchKind: (o["matchKind"] as? String) ?? "global"
            )
        }
    }

    func sendOcrLearningBatch(
        baseUrl: String,
        telemetryKey: String,
        login: String,
        ticketId: Int,
        printerModel: String,
        items: [OcrLearningItem]
    ) async {
        let base = ManagerPortalHelper.normalizePortalBaseUrl(baseUrl)
        guard !base.isEmpty, !items.isEmpty, let url = URL(string: "\(base)/api/ocr/learn") else { return }
        let encodedItems: [[String: Any]] = items.prefix(24).map { it in
            var dict: [String: Any] = [
                "docType": it.docType,
                "fieldType": it.fieldType,
                "value": String(it.value.prefix(64)),
                "source": String(it.source.prefix(32)),
                "anchorLabel": String(it.anchorLabel.prefix(120)),
                "labelRel": String(it.labelRel.prefix(24))
            ]
            if let b = it.bbox {
                dict["bbox"] = [
                    "x": b.left,
                    "y": b.top,
                    "w": max(0, b.right - b.left),
                    "h": max(0, b.bottom - b.top)
                ]
            }
            return dict
        }
        let normalizedModel = PrinterModelCatalog.normalizePrinterModel(printerModel)
        let payload: [String: Any] = [
            "login": String(login.prefix(120)),
            "ticketId": ticketId,
            "printerModel": String(normalizedModel.prefix(160)),
            "platform": "ios",
            "appVersion": IntraConfig.appVersion,
            "items": encodedItems
        ]
        await postTelemetry(url: url, telemetryKey: telemetryKey, payload: payload)
    }

    private func postTelemetry(url: URL, telemetryKey: String, payload: [String: Any]) async {
        guard let body = try? JSONSerialization.data(withJSONObject: payload) else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        if !telemetryKey.isEmpty {
            req.setValue(telemetryKey, forHTTPHeaderField: "X-Telemetry-Key")
        }
        req.httpBody = body
        _ = try? await perform(req)
    }

    func checkLatestRelease(currentVersion: String = IntraConfig.appVersion) async throws -> AppUpdateInfo {
        guard let url = URL(string: "https://api.github.com/repos/LantaService/IntraService_Mobile/releases/latest") else {
            throw ManagerPortalError.server("Некорректный адрес обновлений")
        }
        var req = URLRequest(url: url, timeoutInterval: 12)
        req.httpMethod = "GET"
        req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        req.setValue("IntraServiceMobile/\(IntraDomainLogic.stripVersionPrefix(currentVersion))", forHTTPHeaderField: "User-Agent")

        let (data, resp) = try await perform(req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200...299).contains(code) else {
            throw ManagerPortalError.server("Не удалось проверить обновления (HTTP \(code))")
        }
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw ManagerPortalError.server("Некорректный ответ сервера обновлений")
        }
        let rawTag = (root["tag_name"] as? String) ?? (root["name"] as? String) ?? ""
        let latestVersion = IntraDomainLogic.stripVersionPrefix(rawTag)
        let cleanCurrent = IntraDomainLogic.stripVersionPrefix(currentVersion)
        let rawBody = (root["body"] as? String) ?? ""
        let defaultUrl = "https://github.com/LantaService/IntraService_Mobile/releases/latest"
        let htmlUrl = ((root["html_url"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? defaultUrl
        var downloadUrl = htmlUrl
        if let assets = root["assets"] as? [[String: Any]] {
            if let ipaAsset = assets.first(where: { (($0["name"] as? String) ?? "").lowercased().hasSuffix(".ipa") }),
               let ipaUrl = (ipaAsset["browser_download_url"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
               !ipaUrl.isEmpty {
                downloadUrl = ipaUrl
            }
        }
        let hasUpdate = !latestVersion.isEmpty && IntraDomainLogic.isVersion(latestVersion, newerThan: cleanCurrent)
        let changelog = IntraDomainLogic.sanitizeAndLocalizeChangelog(raw: rawBody, versionName: latestVersion)
        return AppUpdateInfo(
            latestVersion: latestVersion.isEmpty ? cleanCurrent : latestVersion,
            currentVersion: cleanCurrent,
            hasUpdate: hasUpdate,
            changelog: changelog,
            htmlUrl: htmlUrl,
            downloadUrl: downloadUrl
        )
    }

    private func validatePortalResponse(data: Data, resp: URLResponse) throws {
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code == 401 { throw ManagerPortalError.unauthorized }
        if code == 403 {
            let dict = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            throw ManagerPortalError.forbidden((dict["error"] as? String) ?? "Доступ запрещён")
        }
        if code == 404 {
            let dict = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            throw ManagerPortalError.notFound((dict["error"] as? String) ?? "Ресурс не найден")
        }
        guard (200...299).contains(code) else {
            let dict = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            throw ManagerPortalError.server((dict["error"] as? String) ?? "HTTP \(code)")
        }
    }
}
