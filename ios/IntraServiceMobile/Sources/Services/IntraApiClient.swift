import CFNetwork
import Darwin
import Foundation
import os
import UIKit

enum IntraApiError: LocalizedError {
    case unauthorized(String)
    case vpnBlocked(String)
    case http(Int, String)
    case partialAttachmentSave(attachedCount: Int, httpCode: Int?, message: String)
    case network(String)
    case invalidPayload(String)

    var errorDescription: String? {
        switch self {
        case .unauthorized(let msg),
             .vpnBlocked(let msg),
             .http(_, let msg),
             .partialAttachmentSave(_, _, let msg),
             .network(let msg),
             .invalidPayload(let msg):
            return msg
        }
    }

    var isVpnBlocked: Bool {
        if case .vpnBlocked = self { return true }
        return false
    }

    var isRecoverableOffline: Bool {
        switch self {
        case .network, .vpnBlocked: return true
        case .http(let code, _): return code == 408 || code == 429 || code == 502 || code == 503 || code == 504
        case .partialAttachmentSave: return false
        default: return false
        }
    }
}

enum VpnNetworkDetector {
    static func isVpnActive() -> Bool {
        if let settings = CFNetworkCopySystemProxySettings()?.takeRetainedValue() as? [String: Any],
           let scoped = settings["__SCOPED__"] as? [String: Any] {
            for key in scoped.keys {
                let low = key.lowercased()
                if low.hasPrefix("utun") || low.hasPrefix("ipsec") || low.hasPrefix("ppp") || low.hasPrefix("tun") || low.hasPrefix("tap") {
                    return true
                }
            }
        }
        var ifaddrPtr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddrPtr) == 0, let first = ifaddrPtr else { return false }
        defer { freeifaddrs(ifaddrPtr) }

        var ptr: UnsafeMutablePointer<ifaddrs>? = first
        while let current = ptr {
            let flags = Int32(current.pointee.ifa_flags)
            let isUpAndRunning = (flags & (IFF_UP | IFF_RUNNING)) == (IFF_UP | IFF_RUNNING)
            if isUpAndRunning, let cName = current.pointee.ifa_name {
                let name = String(cString: cName).lowercased()
                if name.hasPrefix("utun") || name.hasPrefix("ipsec") || name.hasPrefix("ppp") || name.hasPrefix("tun") || name.hasPrefix("tap") {
                    return true
                }
            }
            ptr = current.pointee.ifa_next
        }
        return false
    }
}

private final class NoRedirectDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

final class IntraApiClient: @unchecked Sendable {
    private struct ClientState: @unchecked Sendable {
        var preferredVpnSessionIdx: Int?
        var currentCredentials: UserSession?
        var didNotifyUnauthorized: Bool = false
        var onUnauthorized: (@Sendable () -> Void)?
        var onSessionRefreshed: (@Sendable (UserSession) -> Void)?
        var authLoginHints: [String: String] = [:]
    }

    private let session: URLSession
    private let directSession: URLSession
    private let tls12DirectSession: URLSession
    private let tls12SystemSession: URLSession
    private let noRedirectSystemSession: URLSession
    private let noRedirectDirectSession: URLSession
    private let baseURL = URL(string: IntraConfig.fixedBaseURL)!
    private let decoder = JSONDecoder()
    private let stateLock = OSAllocatedUnfairLock(initialState: ClientState())
    private static let rfc3986Unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

    var currentCredentials: UserSession? {
        get { stateLock.withLock { $0.currentCredentials } }
        set {
            stateLock.withLock { state in
                state.currentCredentials = newValue
                if newValue != nil {
                    state.didNotifyUnauthorized = false
                }
            }
        }
    }

    var onUnauthorized: (@Sendable () -> Void)? {
        get { stateLock.withLock { $0.onUnauthorized } }
        set { stateLock.withLock { $0.onUnauthorized = newValue } }
    }

    var onSessionRefreshed: (@Sendable (UserSession) -> Void)? {
        get { stateLock.withLock { $0.onSessionRefreshed } }
        set { stateLock.withLock { $0.onSessionRefreshed = newValue } }
    }

    static func formUrlEncode(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: rfc3986Unreserved) ?? value
    }

    static func clearAuthHintDefaults() {
        let defaults = UserDefaults.standard
        for key in defaults.dictionaryRepresentation().keys where key.hasPrefix("intra_auth_hint_") {
            defaults.removeObject(forKey: key)
        }
    }

    init(protocolClasses: [AnyClass]? = nil) {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 14
        cfg.timeoutIntervalForResource = 45
        cfg.httpShouldSetCookies = false
        if let protocolClasses { cfg.protocolClasses = protocolClasses }
        self.session = URLSession(configuration: cfg)

        // Direct no-proxy session bypasses HTTP/SOCKS VPN proxy apps on iOS automatically
        let directCfg = URLSessionConfiguration.ephemeral
        directCfg.timeoutIntervalForRequest = 10
        directCfg.timeoutIntervalForResource = 40
        directCfg.httpShouldSetCookies = false
        directCfg.waitsForConnectivity = false
        directCfg.connectionProxyDictionary = [:]
        if let protocolClasses { directCfg.protocolClasses = protocolClasses }
        self.directSession = URLSession(configuration: directCfg)

        // Compact TLSv1.2-only sessions prevent >1400B PQ TLS 1.3 ClientHello MTU blackholes over VPN to IIS 8.5
        let tls12DirectCfg = URLSessionConfiguration.ephemeral
        tls12DirectCfg.timeoutIntervalForRequest = 10
        tls12DirectCfg.timeoutIntervalForResource = 40
        tls12DirectCfg.httpShouldSetCookies = false
        tls12DirectCfg.waitsForConnectivity = false
        tls12DirectCfg.connectionProxyDictionary = [:]
        tls12DirectCfg.tlsMinimumSupportedProtocolVersion = .TLSv12
        tls12DirectCfg.tlsMaximumSupportedProtocolVersion = .TLSv12
        if let protocolClasses { tls12DirectCfg.protocolClasses = protocolClasses }
        self.tls12DirectSession = URLSession(configuration: tls12DirectCfg)

        let tls12SysCfg = URLSessionConfiguration.ephemeral
        tls12SysCfg.timeoutIntervalForRequest = 10
        tls12SysCfg.timeoutIntervalForResource = 40
        tls12SysCfg.httpShouldSetCookies = false
        tls12SysCfg.waitsForConnectivity = false
        tls12SysCfg.tlsMinimumSupportedProtocolVersion = .TLSv12
        tls12SysCfg.tlsMaximumSupportedProtocolVersion = .TLSv12
        if let protocolClasses { tls12SysCfg.protocolClasses = protocolClasses }
        self.tls12SystemSession = URLSession(configuration: tls12SysCfg)

        let nrSysCfg = URLSessionConfiguration.ephemeral
        nrSysCfg.timeoutIntervalForRequest = 12
        nrSysCfg.httpShouldSetCookies = false
        nrSysCfg.waitsForConnectivity = false
        nrSysCfg.tlsMinimumSupportedProtocolVersion = .TLSv12
        nrSysCfg.tlsMaximumSupportedProtocolVersion = .TLSv12
        if let protocolClasses { nrSysCfg.protocolClasses = protocolClasses }
        self.noRedirectSystemSession = URLSession(configuration: nrSysCfg, delegate: NoRedirectDelegate(), delegateQueue: nil)

        let nrDirectCfg = URLSessionConfiguration.ephemeral
        nrDirectCfg.timeoutIntervalForRequest = 12
        nrDirectCfg.httpShouldSetCookies = false
        nrDirectCfg.waitsForConnectivity = false
        nrDirectCfg.connectionProxyDictionary = [:]
        nrDirectCfg.tlsMinimumSupportedProtocolVersion = .TLSv12
        nrDirectCfg.tlsMaximumSupportedProtocolVersion = .TLSv12
        if let protocolClasses { nrDirectCfg.protocolClasses = protocolClasses }
        self.noRedirectDirectSession = URLSession(configuration: nrDirectCfg, delegate: NoRedirectDelegate(), delegateQueue: nil)
    }

    deinit {
        session.invalidateAndCancel()
        directSession.invalidateAndCancel()
        tls12DirectSession.invalidateAndCancel()
        tls12SystemSession.invalidateAndCancel()
        noRedirectSystemSession.invalidateAndCancel()
        noRedirectDirectSession.invalidateAndCancel()
    }

    private func buildRequest(
        path: String,
        method: String = "GET",
        explicitAuth: String? = nil,
        explicitCookie: String? = nil,
        accept: String = "application/json",
        contentType: String? = nil,
        body: Data? = nil,
        timeout: TimeInterval = 30
    ) throws -> URLRequest {
        guard let url = URL(string: path.trimmingCharacters(in: CharacterSet(charactersIn: "/")), relativeTo: baseURL) else {
            throw IntraApiError.invalidPayload("Некорректный URL запроса")
        }
        var req = URLRequest(url: url, timeoutInterval: timeout)
        req.httpMethod = method
        req.setValue("iOS \(UIDevice.current.model)", forHTTPHeaderField: "Device-Name")
        req.setValue(IntraConfig.appVersion, forHTTPHeaderField: "Device-Version")
        req.setValue(accept, forHTTPHeaderField: "Accept")

        if let explicitAuth, !explicitAuth.isEmpty {
            req.setValue(explicitAuth, forHTTPHeaderField: "Authorization")
        } else if let explicitCookie, !explicitCookie.isEmpty {
            req.setValue(explicitCookie, forHTTPHeaderField: "Cookie")
            req.setValue("XMLHttpRequest", forHTTPHeaderField: "X-Requested-With")
        } else if let cred = currentCredentials {
            if let cookie = cred.authCookieHeader, !cookie.isEmpty {
                req.setValue(cookie, forHTTPHeaderField: "Cookie")
            } else {
                req.setValue(IntraDomainLogic.buildBasicAuthHeader(login: cred.login, password: cred.password), forHTTPHeaderField: "Authorization")
            }
        } else {
            throw IntraApiError.unauthorized("Требуется авторизация")
        }

        if let contentType {
            req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        req.httpBody = body
        return req
    }

    private func perform(_ req: URLRequest, allowUnauthorizedCallback: Bool = true, allowSilentReauth: Bool = true) async throws -> (Data, HTTPURLResponse) {
        let vpnActive = VpnNetworkDetector.isVpnActive()
        let baseVpnOrder: [(idx: Int, sess: URLSession)] = [
            (0, tls12SystemSession),
            (1, tls12DirectSession),
            (2, directSession),
            (3, session)
        ]
        let prefIdx = stateLock.withLock { $0.preferredVpnSessionIdx }
        let sessionsToTry: [(idx: Int, sess: URLSession)] = if vpnActive {
            if let pref = prefIdx,
               let first = baseVpnOrder.first(where: { $0.idx == pref }) {
                [first] + baseVpnOrder.filter { $0.idx != pref }
            } else {
                baseVpnOrder
            }
        } else {
            [(3, session), (0, tls12SystemSession)]
        }
        var lastError: Error?
        var blockedHttpCode: Int?

        for (idx, activeSession) in sessionsToTry {
            do {
                let (data, response) = try await activeSession.data(for: req)
                guard let http = response as? HTTPURLResponse else {
                    lastError = IntraApiError.network("Некорректный ответ сервера")
                    continue
                }
                if http.statusCode == 401 && allowUnauthorizedCallback {
                    let curCred = stateLock.withLock { $0.currentCredentials }
                    if allowSilentReauth,
                       let cred = curCred,
                       cred.authCookieHeader != nil,
                       !cred.login.isEmpty,
                       !cred.password.isEmpty,
                       let refreshed = try? await silentReauthenticateCookieSession(cred) {
                        var retryReq = req
                        retryReq.setValue(nil, forHTTPHeaderField: "Cookie")
                        retryReq.setValue(nil, forHTTPHeaderField: "Authorization")
                        if let cookie = refreshed.authCookieHeader, !cookie.isEmpty {
                            retryReq.setValue(cookie, forHTTPHeaderField: "Cookie")
                        } else {
                            retryReq.setValue(IntraDomainLogic.buildBasicAuthHeader(login: refreshed.login, password: refreshed.password), forHTTPHeaderField: "Authorization")
                        }
                        return try await perform(retryReq, allowUnauthorizedCallback: true, allowSilentReauth: false)
                    }
                    let callback: (@Sendable () -> Void)? = stateLock.withLock { state in
                        guard state.currentCredentials != nil, !state.didNotifyUnauthorized else { return nil }
                        state.didNotifyUnauthorized = true
                        return state.onUnauthorized
                    }
                    if let callback {
                        DispatchQueue.main.async {
                            callback()
                        }
                    }
                    throw IntraApiError.unauthorized("Сессия истекла (401). Войдите заново.")
                }
                let ct = http.value(forHTTPHeaderField: "Content-Type")
                if IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: http.statusCode, contentType: ct, vpnActive: vpnActive) {
                    blockedHttpCode = http.statusCode
                    continue
                }
                if vpnActive {
                    stateLock.withLock { $0.preferredVpnSessionIdx = idx }
                }
                return (data, http)
            } catch is CancellationError {
                throw CancellationError()
            } catch let urlErr as URLError where urlErr.code == .cancelled {
                throw urlErr
            } catch let urlErr as URLError where urlErr.code == .notConnectedToInternet {
                throw IntraApiError.network(IntraDomainLogic.localizeNetworkError(urlErr))
            } catch let apiErr as IntraApiError {
                throw apiErr
            } catch {
                lastError = error
                if vpnActive {
                    stateLock.withLock { state in
                        if state.preferredVpnSessionIdx == idx {
                            state.preferredVpnSessionIdx = nil
                        }
                    }
                }
            }
        }

        if vpnActive {
            let codeSuffix = blockedHttpCode.map { " (HTTP \($0))" } ?? ""
            throw IntraApiError.vpnBlocked(
                "Сервер intra.lantaservice.com не отвечает через активный VPN\(codeSuffix). Добавьте домен intra.lantaservice.com в исключения VPN или отключите VPN."
            )
        }
        throw IntraApiError.network(lastError.map { IntraDomainLogic.localizeNetworkError($0) } ?? "Некорректный ответ сервера")
    }

    private func silentReauthenticateCookieSession(_ existing: UserSession) async throws -> UserSession? {
        var refreshed: UserSession?
        if let webUser = try? await authenticateViaWebForm(login: existing.login, password: existing.password) {
            refreshed = UserSession(
                baseUrl: existing.baseUrl,
                login: webUser.login,
                password: existing.password,
                authCookieHeader: webUser.authCookieHeader,
                userId: existing.userId > 0 ? existing.userId : webUser.userId,
                displayName: existing.displayName,
                email: existing.email ?? webUser.email,
                phone: existing.phone ?? webUser.phone,
                position: existing.position ?? webUser.position,
                roleType: existing.roleType ?? webUser.roleType,
                role: existing.role,
                portalToken: existing.portalToken,
                portalBaseUrl: existing.portalBaseUrl,
                canSwitchToEngineer: existing.canSwitchToEngineer,
                hasIntraSession: true,
                workspaceMode: existing.workspaceMode
            )
        } else {
            let auth = IntraDomainLogic.buildBasicAuthHeader(login: existing.login, password: existing.password)
            if let req = try? buildRequest(path: "api/user?getcurrentuserinfo=true", explicitAuth: auth),
               let (data, http) = try? await perform(req, allowUnauthorizedCallback: false, allowSilentReauth: false),
               (200..<300).contains(http.statusCode),
               let user = try? decoder.decode(CurrentUserDto.self, from: data),
               user.IsArchive != true {
                refreshed = UserSession(
                    baseUrl: existing.baseUrl,
                    login: existing.login,
                    password: existing.password,
                    authCookieHeader: nil,
                    userId: existing.userId > 0 ? existing.userId : user.Id,
                    displayName: existing.displayName,
                    email: existing.email ?? user.Email,
                    phone: existing.phone ?? user.MobilePhone ?? user.Phone,
                    position: existing.position ?? user.Position,
                    roleType: existing.roleType ?? user.RoleType,
                    role: existing.role,
                    portalToken: existing.portalToken,
                    portalBaseUrl: existing.portalBaseUrl,
                    canSwitchToEngineer: existing.canSwitchToEngineer,
                    hasIntraSession: true,
                    workspaceMode: existing.workspaceMode
                )
            }
        }
        guard let updated = refreshed else { return nil }
        let cb = stateLock.withLock { state -> (@Sendable (UserSession) -> Void)? in
            state.currentCredentials = updated
            state.didNotifyUnauthorized = false
            return state.onSessionRefreshed
        }
        if let cb {
            DispatchQueue.main.async { cb(updated) }
        }
        return updated
    }

    func login(rawLogin: String, password: String) async throws -> UserSession {
        let cleanLogin = rawLogin.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanLogin.isEmpty, !password.isEmpty else {
            throw IntraApiError.unauthorized("Укажите логин или E-mail и пароль")
        }

        Self.clearAuthHintDefaults()
        let hintKey = cleanLogin.lowercased()
        var candidates: [(login: String, isEmailFallback: Bool)] = []
        if let hinted = stateLock.withLock({ $0.authLoginHints[hintKey] })?.trimmingCharacters(in: .whitespacesAndNewlines),
           !hinted.isEmpty, hinted.caseInsensitiveCompare(cleanLogin) != .orderedSame {
            candidates.append((hinted, false))
        }
        candidates.append((cleanLogin, false))
        if cleanLogin.contains("@"),
           let local = cleanLogin.split(separator: "@").first.map({ String($0).trimmingCharacters(in: .whitespaces) }),
           !local.isEmpty,
           !candidates.contains(where: { $0.login == local }) {
            candidates.append((local, true))
        }

        var lastCode = 0
        for item in candidates {
            let candidate = item.login
            let auth = IntraDomainLogic.buildBasicAuthHeader(login: candidate, password: password)
            let req = try buildRequest(path: "api/user?getcurrentuserinfo=true", explicitAuth: auth)
            let (data, http) = try await perform(req, allowUnauthorizedCallback: false)
            lastCode = http.statusCode
            if (200..<300).contains(http.statusCode), let user = try? decoder.decode(CurrentUserDto.self, from: data) {
                if user.IsArchive == true {
                    throw IntraApiError.unauthorized("Учётная запись заблокирована (архивная)")
                }
                if item.isEmailFallback, let mail = user.Email, !mail.isEmpty, mail.caseInsensitiveCompare(cleanLogin) != .orderedSame {
                    throw IntraApiError.unauthorized("Неверный логин или пароль")
                }
                let effectiveLogin = (user.Login?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false)
                    ? user.Login!.trimmingCharacters(in: .whitespacesAndNewlines)
                    : candidate
                if effectiveLogin.caseInsensitiveCompare(cleanLogin) != .orderedSame {
                    stateLock.withLock { $0.authLoginHints[hintKey] = effectiveLogin }
                }
                return UserSession(
                    baseUrl: IntraConfig.fixedBaseURL,
                    login: effectiveLogin,
                    password: password,
                    authCookieHeader: nil,
                    userId: user.Id,
                    displayName: user.Name ?? effectiveLogin,
                    email: user.Email,
                    phone: user.MobilePhone ?? user.Phone,
                    position: user.Position,
                    roleType: user.RoleType
                )
            }
            if http.statusCode != 401 && http.statusCode != 403 {
                throw IntraApiError.http(http.statusCode, "Ошибка сервера авторизации (HTTP \(http.statusCode))")
            }
        }

        // Stage 3: Web Cookie fallback
        if let cookieSession = try await authenticateViaWebForm(login: cleanLogin, password: password) {
            return cookieSession
        }

        throw IntraApiError.unauthorized("Неверный логин или пароль (HTTP \(lastCode))")
    }

    private func authenticateViaWebForm(login: String, password: String) async throws -> UserSession? {
        let endpoints: [(path: String, fields: [(String, String)])] = [
            ("/", [("login", login), ("password", password), ("rememberme", "true")]),
            ("/Login?ReturnUrl=%2F", [("Login", login), ("Password", password), ("RememberMe", "true")])
        ]
        let noRedirectOrder = VpnNetworkDetector.isVpnActive()
            ? [noRedirectSystemSession, noRedirectDirectSession]
            : [noRedirectSystemSession, noRedirectDirectSession]
        for ep in endpoints {
            guard let url = URL(string: IntraConfig.fixedBaseURL + ep.path) else { continue }
            var req = URLRequest(url: url, timeoutInterval: 15)
            req.httpMethod = "POST"
            req.setValue("application/x-www-form-urlencoded; charset=utf-8", forHTTPHeaderField: "Content-Type")
            let bodyStr = ep.fields.map {
                "\(Self.formUrlEncode($0.0))=\(Self.formUrlEncode($0.1))"
            }.joined(separator: "&")
            req.httpBody = Data(bodyStr.utf8)

            var httpResp: HTTPURLResponse?
            for nrSession in noRedirectOrder {
                if let (_, resp) = try? await nrSession.data(for: req),
                   let http = resp as? HTTPURLResponse {
                    httpResp = http
                    break
                }
            }
            guard let http = httpResp else { continue }

            let headerFields = http.allHeaderFields.reduce(into: [String: String]()) { acc, pair in
                if let k = pair.key as? String, let v = pair.value as? String {
                    acc[k] = v
                }
            }
            let parsedCookies = HTTPCookie.cookies(withResponseHeaderFields: headerFields, for: url)
            let cookieHeader = parsedCookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
            let hasAuthCookie = cookieHeader.uppercased().contains("AUTH") || ((300..<400).contains(http.statusCode) && !cookieHeader.isEmpty)
            guard hasAuthCookie else { continue }

            let userReq = try buildRequest(path: "api/user?getcurrentuserinfo=true", explicitCookie: cookieHeader)
            let (uData, uHttp) = try await perform(userReq, allowUnauthorizedCallback: false, allowSilentReauth: false)
            if (200..<300).contains(uHttp.statusCode), let user = try? decoder.decode(CurrentUserDto.self, from: uData) {
                if user.IsArchive == true {
                    throw IntraApiError.unauthorized("Учётная запись заблокирована (архивная)")
                }
                return UserSession(
                    baseUrl: IntraConfig.fixedBaseURL,
                    login: user.Login ?? login,
                    password: password,
                    authCookieHeader: cookieHeader,
                    userId: user.Id,
                    displayName: user.Name ?? login,
                    email: user.Email,
                    phone: user.MobilePhone ?? user.Phone,
                    position: user.Position,
                    roleType: user.RoleType
                )
            }
        }
        return nil
    }

    func fetchStatuses(isFixed: Bool? = nil) async throws -> [TaskStatusDto] {
        let path = if let isFixed {
            "api/taskstatus?IsFixed=\(isFixed ? "true" : "false")"
        } else {
            "api/taskstatus"
        }
        let req = try buildRequest(path: path)
        let (data, http) = try await perform(req)
        guard (200..<300).contains(http.statusCode) else {
            throw IntraApiError.http(http.statusCode, "Ошибка загрузки статусов (HTTP \(http.statusCode))")
        }
        return IntraDomainLogic.decodeStatusesFlexible(data: data, decoder: decoder)
    }

    func fetchTasksPage(
        executorId: Int? = nil,
        observerId: Int? = nil,
        statusIds: [Int] = [],
        archive: Bool? = nil,
        changedMoreThan: String? = nil,
        pageSize: Int = 200,
        page: Int = 1
    ) async throws -> TaskListResponseDto {
        var comps = URLComponents(string: "\(IntraConfig.fixedBaseURL)/api/task")!
        var items = [
            URLQueryItem(name: "include", value: "status,priority,service"),
            URLQueryItem(name: "sort", value: "Changed desc"),
            URLQueryItem(name: "pagesize", value: String(pageSize)),
            URLQueryItem(name: "page", value: String(page))
        ]
        if let observerId {
            items.insert(URLQueryItem(name: "ObserverIds", value: String(observerId)), at: 0)
        }
        if let executorId {
            items.insert(URLQueryItem(name: "ExecutorIds", value: String(executorId)), at: 0)
        }
        if !statusIds.isEmpty {
            items.append(URLQueryItem(name: "StatusIds", value: statusIds.map(String.init).joined(separator: ",")))
        }
        if let archive {
            items.append(URLQueryItem(name: "archive", value: archive ? "true" : "false"))
        }
        if let changedMoreThan, !changedMoreThan.isEmpty {
            items.append(URLQueryItem(name: "ChangedMoreThan", value: changedMoreThan))
        }
        comps.queryItems = items
        var req = try buildRequest(path: "api/task")
        req.url = comps.url
        let (data, http) = try await perform(req)
        guard (200..<300).contains(http.statusCode) else {
            throw IntraApiError.http(http.statusCode, "Ошибка загрузки заявок (HTTP \(http.statusCode))")
        }
        return try decoder.decode(TaskListResponseDto.self, from: data)
    }

    func fetchTaskDetailRaw(taskId: Int, includeTaskType: Bool = true) async throws -> (form: TaskFormDto, rawJson: [String: Any], rootJson: [String: Any]) {
        let include = includeTaskType
            ? "status,priority,service,usertaskrights,tasktype,user"
            : "status,priority,service,usertaskrights,user"
        let req = try buildRequest(path: "api/task/\(taskId)?include=\(include)")
        let (data, http) = try await perform(req)
        guard (200..<300).contains(http.statusCode) else {
            throw IntraApiError.http(http.statusCode, "Ошибка загрузки заявки #\(taskId) (HTTP \(http.statusCode))")
        }
        let rawObj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        if let form = try? decoder.decode(TaskFormDto.self, from: data), form.Task != nil {
            return (form, rawObj["Task"] as? [String: Any] ?? rawObj, rawObj)
        }
        let single = try decoder.decode(TaskSummaryDto.self, from: data)
        return (TaskFormDto(Task: single, Statuses: nil, UserTaskRights: nil), rawObj, rawObj)
    }

    func fetchTaskTypeRaw(typeId: Int, serviceId: Int) async -> [String: Any]? {
        guard let req = try? buildRequest(path: "api/tasktype/\(typeId)?serviceid=\(serviceId)") else { return nil }
        guard let (data, http) = try? await perform(req), (200..<300).contains(http.statusCode) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    func fetchTaskLifetime(taskId: Int) async throws -> TaskLifetimeResponseDto {
        let req = try buildRequest(path: "api/tasklifetime?taskid=\(taskId)&include=status,priority,service&lastcommentsontop=true&pagesize=100&page=1")
        let (data, http) = try await perform(req)
        guard (200..<300).contains(http.statusCode) else {
            throw IntraApiError.http(http.statusCode, "Ошибка загрузки истории (HTTP \(http.statusCode))")
        }
        return try decoder.decode(TaskLifetimeResponseDto.self, from: data)
    }

    func downloadTaskFile(fileId: String) async throws -> Data {
        let req = try buildRequest(path: "api/taskfile/\(fileId)", accept: "*/*")
        let (data, http) = try await perform(req)
        guard (200..<300).contains(http.statusCode) else {
            throw IntraApiError.http(http.statusCode, "Ошибка загрузки файла (HTTP \(http.statusCode))")
        }
        return data
    }

    func uploadTaskFiles(photos: [(data: Data, nameWithoutExt: String)]) async throws -> String? {
        guard !photos.isEmpty else { return nil }
        let boundary = "IntraBoundary-\(UUID().uuidString)"
        var body = Data()

        for (idx, item) in photos.enumerated() {
            body.append(Data("--\(boundary)\r\n".utf8))
            body.append(Data("Content-Disposition: form-data; name=\"file\(idx)Name\"\r\n\r\n".utf8))
            body.append(Data("\(item.nameWithoutExt)\r\n".utf8))

            body.append(Data("--\(boundary)\r\n".utf8))
            body.append(Data("Content-Disposition: form-data; name=\"file\(idx)\"; filename=\"\(item.nameWithoutExt).jpg\"\r\n".utf8))
            body.append(Data("Content-Type: image/jpeg\r\n\r\n".utf8))
            body.append(item.data)
            body.append(Data("\r\n".utf8))
        }
        body.append(Data("--\(boundary)--\r\n".utf8))

        let req = try buildRequest(
            path: "api/TaskFile",
            method: "POST",
            contentType: "multipart/form-data; boundary=\(boundary)",
            body: body,
            timeout: 45
        )
        let (respData, http) = try await perform(req)
        guard (200..<300).contains(http.statusCode) else {
            let errRaw = String(data: respData, encoding: .utf8) ?? ""
            throw IntraApiError.http(
                http.statusCode,
                IntraDomainLogic.formatDetailedApiError(status: http.statusCode, rawBody: errRaw, stage: "загрузка фото")
            )
        }
        let rawText = String(data: respData, encoding: .utf8) ?? ""
        let tokens = IntraDomainLogic.extractFileTokensFromRaw(rawText)
        guard !tokens.isEmpty else {
            throw IntraApiError.invalidPayload("Сервер не вернул FileTokens")
        }
        return tokens
    }

    func updateTask(
        taskId: Int,
        statusId: Int?,
        fileTokens: String?,
        comment: String?,
        customFields: [String: String] = [:],
        customFieldFallbackNames: [String: String] = [:],
        numericFieldKeys: [String] = [],
        stageLabel: String = "основное сохранение"
    ) async throws {
        let numericSet = Set(numericFieldKeys)
        func serializeBody(_ fields: [String: String]) throws -> (Data, [String]) {
            var dict: [String: Any] = [:]
            if let statusId { dict["StatusId"] = statusId }
            if let fileTokens, !fileTokens.isEmpty { dict["FileTokens"] = fileTokens }
            if let cmt = comment?.trimmingCharacters(in: .whitespacesAndNewlines), !cmt.isEmpty {
                dict["Comment"] = cmt
            }
            for (k, v) in fields {
                let trimmed = v.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !k.isEmpty, !trimmed.isEmpty else { continue }
                if numericSet.contains(k), let intVal = Int(trimmed) {
                    dict[k] = intVal
                } else {
                    dict[k] = trimmed
                }
            }
            let sentKeys = Array(dict.keys).sorted()
            return (try JSONSerialization.data(withJSONObject: dict), sentKeys)
        }

        let (body, firstSentKeys) = try serializeBody(customFields)
        let req = try buildRequest(
            path: "api/task/\(taskId)",
            method: "PUT",
            contentType: "application/json",
            body: body,
            timeout: 30
        )
        var (data, http) = try await perform(req)
        var usedKeys = firstSentKeys
        var effectiveStage = stageLabel
        if http.statusCode == 400 && !customFieldFallbackNames.isEmpty {
            var swapped = customFields
            var changed = false
            for (k, nameVal) in customFieldFallbackNames where swapped[k] != nil && !nameVal.isEmpty && swapped[k] != nameVal {
                swapped[k] = nameVal
                changed = true
            }
            if changed {
                let (fbBody, fbKeys) = try serializeBody(swapped)
                let fbReq = try buildRequest(
                    path: "api/task/\(taskId)",
                    method: "PUT",
                    contentType: "application/json",
                    body: fbBody,
                    timeout: 30
                )
                (data, http) = try await perform(fbReq)
                usedKeys = fbKeys
                effectiveStage = "замена ID склада на название"
            }
        }
        guard (200..<300).contains(http.statusCode) else {
            let errRaw = String(data: data, encoding: .utf8) ?? ""
            throw IntraApiError.http(
                http.statusCode,
                IntraDomainLogic.formatDetailedApiError(
                    status: http.statusCode,
                    rawBody: errRaw,
                    stage: effectiveStage,
                    sentKeys: usedKeys
                )
            )
        }
    }
}
