import CoreLocation
import Foundation
import os

enum LocationAccessStatus: Equatable {
    case ready
    case permissionDenied
    case serviceDisabled
    case notDetermined
}

enum GeoFixRejectionReason: Equatable {
    case invalidAccuracy
    case invalidCoordinate
    case staleLocation
    case simulatedLocation
}

enum GeoLocationValidator {
    static let maxLocationAgeSeconds: TimeInterval = 120
    static let teleportMinDistanceMeters: Double = 2000.0
    static let teleportMaxSpeedKmh: Double = 300.0

    static func validateFix(
        latitude: Double,
        longitude: Double,
        horizontalAccuracy: Double,
        timestamp: Date,
        now: Date = Date(),
        isSimulated: Bool
    ) -> GeoFixRejectionReason? {
        if horizontalAccuracy < 0 || !horizontalAccuracy.isFinite {
            return .invalidAccuracy
        }
        if !latitude.isFinite || !longitude.isFinite ||
            latitude < -90.0 || latitude > 90.0 ||
            longitude < -180.0 || longitude > 180.0 ||
            (abs(latitude) < 1e-6 && abs(longitude) < 1e-6) {
            return .invalidCoordinate
        }
        if abs(timestamp.timeIntervalSince(now)) > maxLocationAgeSeconds {
            return .staleLocation
        }
        if isSimulated {
            return .simulatedLocation
        }
        return nil
    }

    static func isTeleportation(
        from prevLat: Double,
        prevLon: Double,
        prevTimestampMs: Int64,
        toLat: Double,
        toLon: Double,
        nowMs: Int64
    ) -> Bool {
        guard nowMs > prevTimestampMs else { return false }
        let dtHours = Double(nowMs - prevTimestampMs) / 3_600_000.0
        guard dtHours > 0.0005 && dtHours < 0.25 else { return false }
        let prevLoc = CLLocation(latitude: prevLat, longitude: prevLon)
        let curLoc = CLLocation(latitude: toLat, longitude: toLon)
        let distMeters = curLoc.distance(from: prevLoc)
        guard distMeters >= teleportMinDistanceMeters else { return false }
        return (distMeters / 1000.0) / dtHours > teleportMaxSpeedKmh
    }
}

@MainActor
final class LocationService: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var accessStatus: LocationAccessStatus = .notDetermined
    @Published private(set) var latestSnapshot: GeoAddressSnapshot?
    @Published private(set) var isUpdating: Bool = false
    @Published private(set) var lastError: String?

    private enum LocationServiceError: LocalizedError {
        case timeout
        case invalidFix(GeoFixRejectionReason)
        var errorDescription: String? {
            switch self {
            case .timeout:
                return "Время ожидания GPS истекло (6 с)"
            case .invalidFix(.invalidAccuracy):
                return "Получена некорректная точность GPS (< 0)"
            case .invalidFix(.invalidCoordinate):
                return "Получены некорректные координаты"
            case .invalidFix(.staleLocation):
                return "Устаревшие координаты GPS (> 120 с)"
            case .invalidFix(.simulatedLocation):
                return "Обнаружена программная имитация координат (GPS-спуфинг)"
            }
        }
    }

    private final class SingleLocationWaiter: Identifiable, @unchecked Sendable {
        private struct WaiterState: @unchecked Sendable {
            var hasResumed = false
            var timeoutTask: Task<Void, Never>?
        }

        let id = UUID()
        private let stateLock = OSAllocatedUnfairLock(initialState: WaiterState())
        private let continuation: CheckedContinuation<CLLocation, Error>

        init(continuation: CheckedContinuation<CLLocation, Error>) {
            self.continuation = continuation
        }

        func startTimeout(seconds: Double, onTimeout: @escaping @Sendable () -> Void) {
            let task = Task { [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
                guard !Task.isCancelled, let self else { return }
                if self.resumeOnce(throwing: LocationServiceError.timeout) {
                    onTimeout()
                }
            }
            let cancelImmediately: Task<Void, Never>? = stateLock.withLock { state in
                if state.hasResumed {
                    return task
                }
                state.timeoutTask = task
                return nil
            }
            cancelImmediately?.cancel()
        }

        @discardableResult
        func resumeOnce(returning location: CLLocation) -> Bool {
            let outcome: (shouldResume: Bool, taskToCancel: Task<Void, Never>?) = stateLock.withLock { state in
                if state.hasResumed { return (false, nil) }
                state.hasResumed = true
                let t = state.timeoutTask
                state.timeoutTask = nil
                return (true, t)
            }
            guard outcome.shouldResume else { return false }
            outcome.taskToCancel?.cancel()
            continuation.resume(returning: location)
            return true
        }

        @discardableResult
        func resumeOnce(throwing error: Error) -> Bool {
            let outcome: (shouldResume: Bool, taskToCancel: Task<Void, Never>?) = stateLock.withLock { state in
                if state.hasResumed { return (false, nil) }
                state.hasResumed = true
                let t = state.timeoutTask
                state.timeoutTask = nil
                return (true, t)
            }
            guard outcome.shouldResume else { return false }
            outcome.taskToCancel?.cancel()
            continuation.resume(throwing: error)
            return true
        }
    }

    private struct CachedGeocodeAddress {
        let postalCode: String
        let region: String
        let district: String
        let suburb: String
        let locality: String
        let street: String
        let houseNumber: String
        let placeName: String
        let fullAddress: String
        let geocoderProvider: String
        let entrance: String
    }

    private let manager = CLLocationManager()
    private var locationWaiters: [SingleLocationWaiter] = []
    private let geocoder = CLGeocoder()
    private var geocodeCache: [String: CachedGeocodeAddress] = [:]

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        latestSnapshot = OfflineStore.shared.loadLastGoodGeo()
        applyAuthorizationStatus(manager.authorizationStatus, servicesEnabled: true)
        refreshAccessStatus()
    }

    func refreshAccessStatus() {
        let authStatus = manager.authorizationStatus
        Task { [weak self] in
            let servicesOn = await Task.detached(priority: .userInitiated) {
                CLLocationManager.locationServicesEnabled()
            }.value
            await MainActor.run {
                self?.applyAuthorizationStatus(authStatus, servicesEnabled: servicesOn)
            }
        }
    }

    func refreshAccessStatusAsync() async {
        let authStatus = manager.authorizationStatus
        let servicesOn = await Task.detached(priority: .userInitiated) {
            CLLocationManager.locationServicesEnabled()
        }.value
        applyAuthorizationStatus(authStatus, servicesEnabled: servicesOn)
    }

    private func applyAuthorizationStatus(_ authStatus: CLAuthorizationStatus, servicesEnabled: Bool) {
        if !servicesEnabled {
            accessStatus = .serviceDisabled
            return
        }
        switch authStatus {
        case .authorizedAlways, .authorizedWhenInUse:
            accessStatus = .ready
        case .denied, .restricted:
            accessStatus = .permissionDenied
        case .notDetermined:
            accessStatus = .notDetermined
        @unknown default:
            accessStatus = .notDetermined
        }
    }

    func requestAuthorization() {
        manager.requestWhenInUseAuthorization()
    }

    func captureFreshSnapshot() async -> GeoAddressSnapshot? {
        await refreshAccessStatusAsync()
        if accessStatus == .notDetermined {
            requestAuthorization()
            return latestSnapshot
        }
        guard accessStatus == .ready else {
            lastError = accessStatus == .serviceDisabled
                ? "Геолокация на телефоне отключена"
                : "Доступ к геолокации запрещён"
            return latestSnapshot
        }

        isUpdating = true
        lastError = nil
        defer { isUpdating = false }

        do {
            let loc = try await requestSingleLocation()
            let isSimulated = (loc.sourceInformation?.isSimulatedBySoftware == true) ||
                (loc.sourceInformation?.isProducedByAccessory == true)
            if let rejection = GeoLocationValidator.validateFix(
                latitude: loc.coordinate.latitude,
                longitude: loc.coordinate.longitude,
                horizontalAccuracy: loc.horizontalAccuracy,
                timestamp: loc.timestamp,
                now: Date(),
                isSimulated: isSimulated
            ) {
                throw LocationServiceError.invalidFix(rejection)
            }

            let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
            var jammerSuspected = false
            var warningNote: String? = nil

            if let prev = OfflineStore.shared.loadLastGoodGeo(),
               GeoLocationValidator.isTeleportation(
                   from: prev.latitude,
                   prevLon: prev.longitude,
                   prevTimestampMs: prev.capturedAtEpochMs,
                   toLat: loc.coordinate.latitude,
                   toLon: loc.coordinate.longitude,
                   nowMs: nowMs
               ) {
                jammerSuspected = true
                warningNote = "Зафиксирован резкий скачок координат (возможны помехи GPS)"
            }

            let sourceLabel = loc.horizontalAccuracy <= 35
                ? "GPS / Комплексная геолокация"
                : "Wi-Fi / сотовая триангуляция"

            var snapshot = GeoAddressSnapshot(
                latitude: loc.coordinate.latitude,
                longitude: loc.coordinate.longitude,
                accuracyMeters: loc.horizontalAccuracy,
                capturedAtEpochMs: nowMs,
                capturedAtText: IntraDomainLogic.formatLocalDateTime(Date()),
                sourceLabel: sourceLabel,
                postalCode: "",
                region: "",
                district: "",
                suburb: "",
                locality: "",
                street: "",
                houseNumber: "",
                fullAddress: "",
                addressResolved: false,
                jammerSuspected: jammerSuspected,
                warningNote: warningNote,
                placeName: "",
                altitudeMeters: loc.verticalAccuracy >= 0 ? loc.altitude : nil,
                providerCount: loc.horizontalAccuracy <= 35 ? 2 : 1,
                geocoderProvider: "",
                entrance: ""
            )

            snapshot = await reverseGeocode(snapshot)
            if !jammerSuspected {
                OfflineStore.shared.saveLastGoodGeo(snapshot)
            }
            latestSnapshot = snapshot
            return snapshot
        } catch {
            if let cached = OfflineStore.shared.loadLastGoodGeo() {
                var fallback = cached
                fallback.sourceLabel = "Последняя точка до входа на объект"
                fallback.jammerSuspected = true
                if case LocationServiceError.invalidFix(.simulatedLocation) = error {
                    fallback.warningNote = "Обнаружена имитация координат - использована последняя подтверждённая точка"
                } else {
                    fallback.warningNote = "Свежие координаты недоступны - использована сохранённая точка"
                }
                latestSnapshot = fallback
                return fallback
            }
            lastError = error.localizedDescription
            return nil
        }
    }

    private func requestSingleLocation() async throws -> CLLocation {
        try await withCheckedThrowingContinuation { cont in
            let waiter = SingleLocationWaiter(continuation: cont)
            locationWaiters.append(waiter)
            waiter.startTimeout(seconds: 6.0) { [weak self, id = waiter.id] in
                Task { @MainActor [weak self] in
                    self?.locationWaiters.removeAll { $0.id == id }
                }
            }
            manager.requestLocation()
        }
    }

    private static func geocodeGridKey(lat: Double, lon: Double) -> String {
        // ~33m latitude grid cell (0.0003 deg)
        let latBucket = Int((lat / 0.0003).rounded())
        let lonBucket = Int((lon / 0.0003).rounded())
        return "\(latBucket)_\(lonBucket)"
    }

    func reverseGeocode(_ input: GeoAddressSnapshot) async -> GeoAddressSnapshot {
        var snap = input
        let cacheKey = Self.geocodeGridKey(lat: snap.latitude, lon: snap.longitude)
        if let cached = geocodeCache[cacheKey] {
            snap.postalCode = cached.postalCode
            snap.region = cached.region
            snap.district = cached.district
            snap.suburb = cached.suburb
            snap.locality = cached.locality
            snap.street = cached.street
            snap.houseNumber = cached.houseNumber
            snap.placeName = cached.placeName
            snap.fullAddress = cached.fullAddress
            snap.addressResolved = !cached.fullAddress.isEmpty
            snap.geocoderProvider = cached.geocoderProvider
            snap.entrance = cached.entrance
            return snap
        }

        let clLoc = CLLocation(latitude: snap.latitude, longitude: snap.longitude)
        let placemarks = try? await geocoder.reverseGeocodeLocation(clLoc, preferredLocale: Locale(identifier: "ru_RU"))
        if let pm = placemarks?.first {
            snap.postalCode = pm.postalCode ?? ""
            snap.region = pm.administrativeArea ?? ""
            snap.district = pm.subAdministrativeArea ?? ""
            snap.locality = pm.locality ?? ""
            snap.suburb = pm.subLocality ?? ""
            snap.street = pm.thoroughfare ?? ""
            snap.houseNumber = pm.subThoroughfare ?? ""
            snap.placeName = pm.name ?? ""
            let parts = [snap.postalCode, snap.region, snap.district, snap.locality, snap.street, snap.houseNumber]
                .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            if !parts.isEmpty {
                snap.fullAddress = parts.joined(separator: ", ")
                snap.addressResolved = true
                snap.geocoderProvider = "Геокодер Apple"
            }
        }

        // Skip Overpass when CLGeocoder already resolved both street and house number
        if snap.street.isEmpty || snap.houseNumber.isEmpty {
            if let osm = await Self.queryOverpassBuilding(lat: snap.latitude, lon: snap.longitude) {
                if snap.houseNumber.isEmpty, let h = osm.houseNumber { snap.houseNumber = h }
                if snap.street.isEmpty, let s = osm.street { snap.street = s }
                if let ent = osm.entrance, !ent.isEmpty { snap.entrance = ent }
                let rebuilt = [snap.postalCode, snap.region, snap.district, snap.locality, snap.street, snap.houseNumber]
                    .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
                    .joined(separator: ", ")
                if !rebuilt.isEmpty {
                    snap.fullAddress = rebuilt
                    snap.addressResolved = true
                }
                if !snap.geocoderProvider.isEmpty {
                    snap.geocoderProvider += " + Открытая карта"
                } else {
                    snap.geocoderProvider = "Открытая карта"
                }
            }
        }

        if snap.addressResolved {
            if geocodeCache.count >= 100, let firstKey = geocodeCache.keys.first {
                geocodeCache.removeValue(forKey: firstKey)
            }
            geocodeCache[cacheKey] = CachedGeocodeAddress(
                postalCode: snap.postalCode,
                region: snap.region,
                district: snap.district,
                suburb: snap.suburb,
                locality: snap.locality,
                street: snap.street,
                houseNumber: snap.houseNumber,
                placeName: snap.placeName,
                fullAddress: snap.fullAddress,
                geocoderProvider: snap.geocoderProvider,
                entrance: snap.entrance
            )
        }
        return snap
    }

    nonisolated static func reverseGeocodeIfNeeded(_ input: GeoAddressSnapshot) async -> GeoAddressSnapshot {
        if input.addressResolved && !input.fullAddress.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return input
        }
        var snap = input
        let geocoder = CLGeocoder()
        let clLoc = CLLocation(latitude: snap.latitude, longitude: snap.longitude)
        if let pm = (try? await geocoder.reverseGeocodeLocation(clLoc, preferredLocale: Locale(identifier: "ru_RU")))?.first {
            snap.postalCode = pm.postalCode ?? ""
            snap.region = pm.administrativeArea ?? ""
            snap.district = pm.subAdministrativeArea ?? ""
            snap.locality = pm.locality ?? ""
            snap.suburb = pm.subLocality ?? ""
            snap.street = pm.thoroughfare ?? ""
            snap.houseNumber = pm.subThoroughfare ?? ""
            snap.placeName = pm.name ?? ""
            let parts = [snap.postalCode, snap.region, snap.district, snap.locality, snap.street, snap.houseNumber]
                .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            if !parts.isEmpty {
                snap.fullAddress = parts.joined(separator: ", ")
                snap.addressResolved = true
                snap.geocoderProvider = "Геокодер Apple"
            }
        }
        if snap.street.isEmpty || snap.houseNumber.isEmpty {
            if let osm = await queryOverpassBuilding(lat: snap.latitude, lon: snap.longitude) {
                if snap.houseNumber.isEmpty, let h = osm.houseNumber { snap.houseNumber = h }
                if snap.street.isEmpty, let s = osm.street { snap.street = s }
                if let ent = osm.entrance, !ent.isEmpty { snap.entrance = ent }
                let rebuilt = [snap.postalCode, snap.region, snap.district, snap.locality, snap.street, snap.houseNumber]
                    .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
                    .joined(separator: ", ")
                if !rebuilt.isEmpty {
                    snap.fullAddress = rebuilt
                    snap.addressResolved = true
                }
                if !snap.geocoderProvider.isEmpty {
                    snap.geocoderProvider += " + Открытая карта"
                } else {
                    snap.geocoderProvider = "Открытая карта"
                }
            }
        }
        return snap
    }

    private nonisolated static func queryOverpassBuilding(lat: Double, lon: Double) async -> (houseNumber: String?, street: String?, entrance: String?)? {
        guard let url = URL(string: "https://overpass-api.de/api/interpreter") else { return nil }
        let query = "[out:json][timeout:4];(way[\"addr:housenumber\"](around:75,\(lat),\(lon));node[\"entrance\"](around:55,\(lat),\(lon)););out tags center 5;"
        var req = URLRequest(url: url, timeoutInterval: 4.5)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded;charset=UTF-8", forHTTPHeaderField: "Content-Type")
        req.setValue("IntraServiceMobile/\(IntraConfig.appVersion)", forHTTPHeaderField: "User-Agent")
        let body = "data=" + (query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")
        req.httpBody = Data(body.utf8)
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let elements = json["elements"] as? [[String: Any]] else {
            return nil
        }
        var house: String?
        var street: String?
        var entrance: String?
        for el in elements {
            let tags = el["tags"] as? [String: Any] ?? [:]
            if house == nil, let h = tags["addr:housenumber"] as? String { house = h }
            if street == nil, let s = tags["addr:street"] as? String { street = s }
            if entrance == nil {
                if let ref = tags["ref"] as? String { entrance = ref }
                else if let ent = tags["entrance"] as? String, ent != "yes" { entrance = ent }
            }
        }
        return (house, street, entrance)
    }

    // MARK: - CLLocationManagerDelegate

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in
            refreshAccessStatus()
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last(where: { $0.horizontalAccuracy >= 0 }) ?? locations.last else { return }
        Task { @MainActor in
            let pending = locationWaiters
            locationWaiters.removeAll()
            pending.forEach { $0.resumeOnce(returning: latest) }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in
            let pending = locationWaiters
            locationWaiters.removeAll()
            pending.forEach { $0.resumeOnce(throwing: error) }
        }
    }
}
