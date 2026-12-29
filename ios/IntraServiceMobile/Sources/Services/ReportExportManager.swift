import Foundation
import SwiftUI
import UIKit

enum ReportExportError: LocalizedError, Sendable {
    case invalidData
    case renderFailed

    var errorDescription: String? {
        switch self {
        case .invalidData:
            return "Нет данных для формирования отчета"
        case .renderFailed:
            return "Не удалось сформировать PNG-изображение карты"
        }
    }
}

struct ExportShareSheet: UIViewControllerRepresentable {
    let fileURL: URL
    let onComplete: @MainActor @Sendable () -> Void

    func makeUIViewController(context: Context) -> UIActivityViewController {
        let vc = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
        if let pop = vc.popoverPresentationController {
            pop.permittedArrowDirections = []
            if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
               let rootView = windowScene.windows.first?.rootViewController?.view {
                pop.sourceView = rootView
                pop.sourceRect = CGRect(x: rootView.bounds.midX, y: rootView.bounds.midY, width: 1, height: 1)
            }
        }
        let completion = onComplete
        vc.completionWithItemsHandler = { _, _, _, _ in
            Task { @MainActor in
                completion()
            }
        }
        return vc
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

enum ReportExportManager {
    private static let canvasWidth: CGFloat = 1440
    private static let headerHeight: CGFloat = 110
    private static let mapHeight: CGFloat = 790
    private static let totalMapBlockHeight: CGFloat = 900

    private static let routePaletteHex: [UInt32] = [
        0x1D4ED8,
        0x059669,
        0xDC2626,
        0x7C3AED,
        0xD97706,
        0x0891B2,
        0xBE185D,
        0x4F46E5,
        0x15803D,
        0xB45309
    ]

    static var exportsDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("exports", isDirectory: true)
    }

    static func cleanupStaleExports(maxAgeSeconds: TimeInterval = 21_600) {
        let fm = FileManager.default
        let dir = exportsDirectory
        guard let items = try? fm.contentsOfDirectory(
            at: dir,
            includingPropertiesForKeys: [.contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else {
            return
        }
        let cutoff = Date().addingTimeInterval(-maxAgeSeconds)
        for item in items {
            let values = try? item.resourceValues(forKeys: [.contentModificationDateKey])
            if let modified = values?.contentModificationDate, modified < cutoff {
                try? fm.removeItem(at: item)
            }
        }
    }

    static func sanitizeExportFileName(_ rawName: String, defaultName: String) -> String {
        let leaf = URL(fileURLWithPath: rawName).lastPathComponent
        let clean = leaf
            .replacingOccurrences(of: "..", with: "_")
            .map { ($0.isLetter || $0.isNumber || $0 == "." || $0 == "-" || $0 == "_") ? String($0) : "_" }
            .joined()
        return clean.isEmpty ? defaultName : clean
    }

    static func renderRoutesMapPNG(data: ManagerRoutesExportResponse, fileName: String) async throws -> URL {
        let cleanEngineers = data.engineers.filter {
            !ManagerPortalHelper.isExcludedEngineerIdentity(login: $0.login, fio: $0.fio)
        }
        let cleanSummary = ManagerRoutesExportSummary(
            engineerCount: cleanEngineers.count,
            totalPoints: cleanEngineers.reduce(0) { $0 + $1.pointCount },
            totalDistanceKm: cleanEngineers.reduce(0.0) { $0 + $1.distanceKm },
            totalTickets: cleanEngineers.reduce(0) { $0 + $1.totalCount },
            inWorkCount: cleanEngineers.reduce(0) { $0 + $1.inWorkCount },
            completedCount: cleanEngineers.reduce(0) { $0 + $1.completedCount },
            overdueCount: cleanEngineers.reduce(0) { $0 + $1.overdueCount }
        )
        let cleanData = ManagerRoutesExportResponse(
            ok: data.ok,
            generatedAt: data.generatedAt,
            period: data.period,
            scope: data.scope,
            selectedLogins: data.selectedLogins.filter { !ManagerPortalHelper.isExcludedEngineerIdentity(login: $0) },
            summary: cleanSummary,
            engineers: cleanEngineers
        )

        return try await Task.detached(priority: .userInitiated) {
            cleanupStaleExports()
            try FileManager.default.createDirectory(at: exportsDirectory, withIntermediateDirectories: true)

            let viewport = computeViewport(for: cleanData.engineers)
            let tileImages = await fetchOsmTiles(viewport: viewport, maxTiles: 21)

            let rowHeight: CGFloat = 44
            let headerRowHeight: CGFloat = 44
            let tableTitleHeight: CGFloat = 48
            let tableTopPad: CGFloat = 24
            let tableBottomPad: CGFloat = 34
            let dataRowCount = max(1, cleanData.engineers.count)
            let tableHeight = tableTopPad + tableTitleHeight + headerRowHeight + CGFloat(dataRowCount + 1) * rowHeight + tableBottomPad
            let totalHeight = totalMapBlockHeight + tableHeight

            let format = UIGraphicsImageRendererFormat()
            format.scale = 1.0
            format.opaque = true
            let renderer = UIGraphicsImageRenderer(size: CGSize(width: canvasWidth, height: totalHeight), format: format)

            let pngData = renderer.pngData { context in
                let cg = context.cgContext
                drawReportCanvas(
                    cg: cg,
                    size: CGSize(width: canvasWidth, height: totalHeight),
                    data: cleanData,
                    viewport: viewport,
                    tileImages: tileImages,
                    tableTopPad: tableTopPad,
                    tableTitleHeight: tableTitleHeight,
                    headerRowHeight: headerRowHeight,
                    rowHeight: rowHeight
                )
            }

            guard !pngData.isEmpty else {
                throw ReportExportError.renderFailed
            }

            let safeName = sanitizeExportFileName(fileName, defaultName: "routes-map-report.png")
            let fileURL = exportsDirectory.appendingPathComponent(safeName)
            try pngData.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return fileURL
        }.value
    }

    // MARK: - Mercator & Tile Fetching (Max 21 Tiles, 2.5s Timeout)

    private struct MapTileKey: Hashable, Sendable {
        let z: Int
        let x: Int
        let y: Int
    }

    private struct MapViewport: Sendable {
        let zoom: Int
        let centerLat: Double
        let centerLon: Double
        let centerWorldX: Double
        let centerWorldY: Double
        let mapRect: CGRect
        let tileKeys: [MapTileKey]
    }

    private static func clampLat(_ lat: Double) -> Double {
        min(85.0511, max(-85.0511, lat))
    }

    private static func worldPixel(lat: Double, lon: Double, zoom: Int) -> (x: Double, y: Double) {
        let clamped = clampLat(lat)
        let scale = 256.0 * pow(2.0, Double(zoom))
        let x = (lon + 180.0) / 360.0 * scale
        let rad = clamped * .pi / 180.0
        let y = (1.0 - log(tan(rad) + 1.0 / cos(rad)) / .pi) / 2.0 * scale
        return (x, y)
    }

    private static func validPoints(for engineers: [ManagerRoutesExportEngineer]) -> [ManagerRoutesExportPoint] {
        var pts: [ManagerRoutesExportPoint] = []
        for eng in engineers {
            for pt in eng.points where pt.lat.isFinite && pt.lon.isFinite {
                if abs(pt.lat) > 0.0001 || abs(pt.lon) > 0.0001 {
                    pts.append(pt)
                }
            }
        }
        return pts
    }

    private static func computeViewport(for engineers: [ManagerRoutesExportEngineer]) -> MapViewport {
        let mapRect = CGRect(x: 0, y: headerHeight, width: canvasWidth, height: mapHeight)
        let pts = validPoints(for: engineers)

        let minLat: Double
        let maxLat: Double
        let minLon: Double
        let maxLon: Double
        if pts.isEmpty {
            minLat = 55.68
            maxLat = 55.82
            minLon = 37.48
            maxLon = 37.76
        } else {
            let lats = pts.map(\.lat)
            let lons = pts.map(\.lon)
            minLat = lats.min() ?? 55.75
            maxLat = lats.max() ?? 55.75
            minLon = lons.min() ?? 37.61
            maxLon = lons.max() ?? 37.61
        }

        let centerLat = (minLat + maxLat) / 2.0
        let centerLon = (minLon + maxLon) / 2.0

        var chosenZoom = 12
        if pts.count <= 1 {
            chosenZoom = 13
        } else {
            let usableW = Double(mapRect.width) * 0.72
            let usableH = Double(mapRect.height) * 0.72
            for z in stride(from: 16, through: 4, by: -1) {
                let topLeft = worldPixel(lat: maxLat, lon: minLon, zoom: z)
                let bottomRight = worldPixel(lat: minLat, lon: maxLon, zoom: z)
                let spanX = abs(bottomRight.x - topLeft.x)
                let spanY = abs(bottomRight.y - topLeft.y)
                if spanX <= usableW && spanY <= usableH {
                    chosenZoom = z
                    break
                }
                chosenZoom = z
            }
        }

        let centerWorld = worldPixel(lat: centerLat, lon: centerLon, zoom: chosenZoom)
        let nTiles = 1 << chosenZoom
        let centerTileX = Int(floor(centerWorld.x / 256.0))
        let centerTileY = Int(floor(centerWorld.y / 256.0))

        var candidates: [(key: MapTileKey, overlapArea: CGFloat, distSq: Int)] = []
        for dy in -2...2 {
            for dx in -3...3 {
                let ty = centerTileY + dy
                guard ty >= 0 && ty < nTiles else { continue }
                let tileWorldX = Double(centerTileX + dx) * 256.0
                let tileWorldY = Double(ty) * 256.0
                let sx = mapRect.midX + CGFloat(tileWorldX - centerWorld.x)
                let sy = mapRect.midY + CGFloat(tileWorldY - centerWorld.y)
                let tileRect = CGRect(x: sx, y: sy, width: 256, height: 256)
                let visible = tileRect.intersection(mapRect)
                guard !visible.isNull && visible.width > 0 && visible.height > 0 else { continue }
                let wrappedX = ((centerTileX + dx) % nTiles + nTiles) % nTiles
                let key = MapTileKey(z: chosenZoom, x: wrappedX, y: ty)
                candidates.append((key: key, overlapArea: visible.width * visible.height, distSq: dx * dx + dy * dy))
            }
        }
        candidates.sort { lhs, rhs in
            if lhs.overlapArea != rhs.overlapArea {
                return lhs.overlapArea > rhs.overlapArea
            }
            return lhs.distSq < rhs.distSq
        }
        var seenKeys = Set<MapTileKey>()
        let keys = candidates.compactMap { item -> MapTileKey? in
            seenKeys.insert(item.key).inserted ? item.key : nil
        }

        return MapViewport(
            zoom: chosenZoom,
            centerLat: centerLat,
            centerLon: centerLon,
            centerWorldX: centerWorld.x,
            centerWorldY: centerWorld.y,
            mapRect: mapRect,
            tileKeys: keys
        )
    }

    private static func screenPoint(lat: Double, lon: Double, viewport: MapViewport) -> CGPoint {
        let wp = worldPixel(lat: lat, lon: lon, zoom: viewport.zoom)
        let dx = wp.x - viewport.centerWorldX
        let dy = wp.y - viewport.centerWorldY
        return CGPoint(
            x: viewport.mapRect.midX + CGFloat(dx),
            y: viewport.mapRect.midY + CGFloat(dy)
        )
    }

    private static func fetchOsmTiles(viewport: MapViewport, maxTiles: Int) async -> [MapTileKey: UIImage] {
        let limitedKeys = Array(viewport.tileKeys.prefix(maxTiles))
        guard !limitedKeys.isEmpty else { return [:] }

        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 2.5
        cfg.timeoutIntervalForResource = 2.5
        cfg.waitsForConnectivity = false
        let tileSession = URLSession(configuration: cfg)
        defer { tileSession.invalidateAndCancel() }

        return await withTaskGroup(of: (MapTileKey, UIImage?).self) { group in
            for key in limitedKeys {
                group.addTask {
                    guard let url = URL(string: "https://tile.openstreetmap.org/\(key.z)/\(key.x)/\(key.y).png") else {
                        return (key, nil)
                    }
                    var req = URLRequest(url: url, timeoutInterval: 2.5)
                    req.setValue("IntraServiceMobile/\(IntraConfig.appVersion)", forHTTPHeaderField: "User-Agent")
                    guard let (data, resp) = try? await tileSession.data(for: req),
                          let http = resp as? HTTPURLResponse,
                          (200...299).contains(http.statusCode),
                          let img = UIImage(data: data) else {
                        return (key, nil)
                    }
                    return (key, img)
                }
            }
            var result: [MapTileKey: UIImage] = [:]
            for await (key, image) in group {
                if let image {
                    result[key] = image
                }
            }
            return result
        }
    }

    // MARK: - Drawing

    private static func drawReportCanvas(
        cg: CGContext,
        size: CGSize,
        data: ManagerRoutesExportResponse,
        viewport: MapViewport,
        tileImages: [MapTileKey: UIImage],
        tableTopPad: CGFloat,
        tableTitleHeight: CGFloat,
        headerRowHeight: CGFloat,
        rowHeight: CGFloat
    ) {
        UIColor(red: 0.97, green: 0.98, blue: 0.99, alpha: 1.0).setFill()
        cg.fill(CGRect(origin: .zero, size: size))

        drawHeaderBanner(cg: cg, data: data)
        drawMapSection(cg: cg, data: data, viewport: viewport, tileImages: tileImages)
        drawStatisticsTable(
            cg: cg,
            data: data,
            startY: totalMapBlockHeight + tableTopPad,
            tableTitleHeight: tableTitleHeight,
            headerRowHeight: headerRowHeight,
            rowHeight: rowHeight
        )
    }

    private static func drawHeaderBanner(cg: CGContext, data: ManagerRoutesExportResponse) {
        let bannerRect = CGRect(x: 0, y: 0, width: canvasWidth, height: headerHeight)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        let colors = [
            UIColor(red: 0.11, green: 0.23, blue: 0.54, alpha: 1.0).cgColor,
            UIColor(red: 0.11, green: 0.31, blue: 0.85, alpha: 1.0).cgColor
        ] as CFArray
        if let grad = CGGradient(colorsSpace: colorSpace, colors: colors, locations: [0, 1]) {
            cg.saveGState()
            cg.clip(to: bannerRect)
            cg.drawLinearGradient(
                grad,
                start: CGPoint(x: 0, y: 0),
                end: CGPoint(x: canvasWidth, y: headerHeight),
                options: []
            )
            cg.restoreGState()
        } else {
            UIColor(red: 0.11, green: 0.31, blue: 0.85, alpha: 1.0).setFill()
            cg.fill(bannerRect)
        }

        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 28, weight: .bold),
            .foregroundColor: UIColor.white
        ]
        ("IntraService Mobile - Карта маршрутов и статистика" as NSString).draw(
            in: CGRect(x: 32, y: 18, width: 960, height: 36),
            withAttributes: titleAttrs
        )

        let periodLabel = data.period.label.isEmpty ? "Выбранный период" : data.period.label
        let dateRange: String
        if !data.period.fromDate.isEmpty && !data.period.toDate.isEmpty {
            dateRange = " (\(data.period.fromDate) - \(data.period.toDate))"
        } else {
            dateRange = ""
        }
        let subtitle = "Период: \(periodLabel)\(dateRange) | Инженеров: \(data.summary.engineerCount) | Точек: \(data.summary.totalPoints) | Пробег: \(String(format: "%.1f", data.summary.totalDistanceKm)) км | Заявок: \(data.summary.totalTickets)"
        let subAttrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 16, weight: .medium),
            .foregroundColor: UIColor.white.withAlphaComponent(0.92)
        ]
        (subtitle as NSString).draw(
            in: CGRect(x: 32, y: 62, width: canvasWidth - 64, height: 28),
            withAttributes: subAttrs
        )

        let verAttrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 14, weight: .semibold),
            .foregroundColor: UIColor.white.withAlphaComponent(0.86)
        ]
        let verStr = "Версия \(IntraConfig.appVersion)" as NSString
        let verSize = verStr.size(withAttributes: verAttrs)
        verStr.draw(at: CGPoint(x: canvasWidth - 32 - verSize.width, y: 26), withAttributes: verAttrs)
    }

    private static func drawMapSection(
        cg: CGContext,
        data: ManagerRoutesExportResponse,
        viewport: MapViewport,
        tileImages: [MapTileKey: UIImage]
    ) {
        let mapRect = viewport.mapRect
        cg.saveGState()
        cg.clip(to: mapRect)

        // Base map canvas + offline grid
        UIColor(red: 0.91, green: 0.94, blue: 0.97, alpha: 1.0).setFill()
        cg.fill(mapRect)

        cg.setStrokeColor(UIColor(red: 0.80, green: 0.85, blue: 0.92, alpha: 1.0).cgColor)
        cg.setLineWidth(1.0)
        var gx = mapRect.minX + 72
        while gx < mapRect.maxX {
            cg.move(to: CGPoint(x: gx, y: mapRect.minY))
            cg.addLine(to: CGPoint(x: gx, y: mapRect.maxY))
            gx += 72
        }
        var gy = mapRect.minY + 72
        while gy < mapRect.maxY {
            cg.move(to: CGPoint(x: mapRect.minX, y: gy))
            cg.addLine(to: CGPoint(x: mapRect.maxX, y: gy))
            gy += 72
        }
        cg.strokePath()

        // Draw fetched OSM tiles aligned to Mercator center
        let nTiles = 1 << viewport.zoom
        let centerTileX = Int(floor(viewport.centerWorldX / 256.0))
        let centerTileY = Int(floor(viewport.centerWorldY / 256.0))
        for dy in -2...2 {
            for dx in -3...3 {
                let ty = centerTileY + dy
                guard ty >= 0 && ty < nTiles else { continue }
                let wrappedX = ((centerTileX + dx) % nTiles + nTiles) % nTiles
                let key = MapTileKey(z: viewport.zoom, x: wrappedX, y: ty)
                guard let img = tileImages[key] else { continue }
                let tileWorldX = Double(centerTileX + dx) * 256.0
                let tileWorldY = Double(ty) * 256.0
                let sx = mapRect.midX + CGFloat(tileWorldX - viewport.centerWorldX)
                let sy = mapRect.midY + CGFloat(tileWorldY - viewport.centerWorldY)
                img.draw(in: CGRect(x: sx, y: sy, width: 256, height: 256))
            }
        }

        // Draw routes per engineer
        for (idx, eng) in data.engineers.enumerated() {
            let color = colorForEngineer(eng, index: idx)
            let valid = eng.points.filter {
                $0.lat.isFinite && $0.lon.isFinite && (abs($0.lat) > 0.0001 || abs($0.lon) > 0.0001)
            }
            guard !valid.isEmpty else { continue }

            let screenPts = valid.map { screenPoint(lat: $0.lat, lon: $0.lon, viewport: viewport) }
            if screenPts.count >= 2 {
                // White contrast casing under route polyline
                cg.setStrokeColor(UIColor.white.withAlphaComponent(0.92).cgColor)
                cg.setLineWidth(7.5)
                cg.setLineCap(.round)
                cg.setLineJoin(.round)
                cg.move(to: screenPts[0])
                for pt in screenPts.dropFirst() {
                    cg.addLine(to: pt)
                }
                cg.strokePath()

                // Colored polyline
                cg.setStrokeColor(color.cgColor)
                cg.setLineWidth(4.5)
                cg.setLineCap(.round)
                cg.setLineJoin(.round)
                cg.move(to: screenPts[0])
                for pt in screenPts.dropFirst() {
                    cg.addLine(to: pt)
                }
                cg.strokePath()
            }

            // Intermediate dots
            for pt in screenPts.dropFirst().dropLast() {
                let dotRect = CGRect(x: pt.x - 4, y: pt.y - 4, width: 8, height: 8)
                UIColor.white.setFill()
                cg.fillEllipse(in: dotRect)
                color.setFill()
                cg.fillEllipse(in: dotRect.insetBy(dx: 1.5, dy: 1.5))
            }

            // Start marker (S) & Finish marker (F) with crisp 6px radius badge
            if let first = screenPts.first {
                drawRoutePinBadge(cg: cg, center: first, letter: "S", fill: UIColor(red: 0.02, green: 0.59, blue: 0.41, alpha: 1.0))
            }
            if let last = screenPts.last, screenPts.count > 1 {
                drawRoutePinBadge(cg: cg, center: last, letter: "F", fill: color)
            }
        }

        if tileImages.isEmpty {
            let noteRect = CGRect(x: mapRect.minX + 20, y: mapRect.maxY - 46, width: 250, height: 28)
            let path = UIBezierPath(roundedRect: noteRect, cornerRadius: 6)
            UIColor.white.withAlphaComponent(0.92).setFill()
            path.fill()
            UIColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1.0).setStroke()
            path.lineWidth = 1
            path.stroke()
            ("Офлайн-сетка координат (OSM)" as NSString).draw(
                in: noteRect.insetBy(dx: 10, dy: 5),
                withAttributes: [
                    .font: UIFont.systemFont(ofSize: 13, weight: .semibold),
                    .foregroundColor: UIColor.black
                ]
            )
        }

        drawLegendOverlay(cg: cg, mapRect: mapRect, engineers: data.engineers)

        cg.restoreGState()

        // Bottom border of map section
        cg.setStrokeColor(UIColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1.0).cgColor)
        cg.setLineWidth(1.5)
        cg.move(to: CGPoint(x: 0, y: totalMapBlockHeight))
        cg.addLine(to: CGPoint(x: canvasWidth, y: totalMapBlockHeight))
        cg.strokePath()
    }

    private static func drawRoutePinBadge(cg: CGContext, center: CGPoint, letter: String, fill: UIColor) {
        let rect = CGRect(x: center.x - 13, y: center.y - 13, width: 26, height: 26)
        let path = UIBezierPath(roundedRect: rect, cornerRadius: 6)
        fill.setFill()
        path.fill()
        UIColor.white.setStroke()
        path.lineWidth = 2
        path.stroke()

        let attrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 13, weight: .bold),
            .foregroundColor: UIColor.white
        ]
        let ns = letter as NSString
        let sz = ns.size(withAttributes: attrs)
        ns.draw(
            at: CGPoint(x: center.x - sz.width / 2, y: center.y - sz.height / 2),
            withAttributes: attrs
        )
    }

    private static func drawLegendOverlay(cg: CGContext, mapRect: CGRect, engineers: [ManagerRoutesExportEngineer]) {
        guard !engineers.isEmpty else { return }
        let shown = Array(engineers.prefix(10))
        let hasMore = engineers.count > shown.count
        let lineH: CGFloat = 24
        let cardW: CGFloat = 370
        let cardH: CGFloat = 38 + CGFloat(shown.count + (hasMore ? 1 : 0)) * lineH + 10
        let cardRect = CGRect(x: mapRect.maxX - cardW - 20, y: mapRect.minY + 18, width: cardW, height: cardH)

        let bgPath = UIBezierPath(roundedRect: cardRect, cornerRadius: 8)
        UIColor.white.withAlphaComponent(0.95).setFill()
        bgPath.fill()
        UIColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1.0).setStroke()
        bgPath.lineWidth = 1.2
        bgPath.stroke()

        ("Легенда маршрутов" as NSString).draw(
            in: CGRect(x: cardRect.minX + 12, y: cardRect.minY + 10, width: cardW - 24, height: 22),
            withAttributes: [
                .font: UIFont.systemFont(ofSize: 14, weight: .bold),
                .foregroundColor: UIColor.black
            ]
        )

        for (idx, eng) in shown.enumerated() {
            let y = cardRect.minY + 38 + CGFloat(idx) * lineH
            let color = colorForEngineer(eng, index: idx)
            let swatch = UIBezierPath(roundedRect: CGRect(x: cardRect.minX + 12, y: y + 4, width: 14, height: 14), cornerRadius: 4)
            color.setFill()
            swatch.fill()

            let name = eng.fio.isEmpty ? eng.login : eng.fio
            let label = "\(name) - \(eng.pointCount) т., \(String(format: "%.1f", eng.distanceKm)) км"
            (label as NSString).draw(
                in: CGRect(x: cardRect.minX + 34, y: y + 2, width: cardW - 46, height: 20),
                withAttributes: [
                    .font: UIFont.systemFont(ofSize: 12.5, weight: .medium),
                    .foregroundColor: UIColor.black
                ]
            )
        }

        if hasMore {
            let y = cardRect.minY + 38 + CGFloat(shown.count) * lineH
            ("И еще \(engineers.count - shown.count) инженеров (см. таблицу ниже)" as NSString).draw(
                in: CGRect(x: cardRect.minX + 12, y: y + 2, width: cardW - 24, height: 20),
                withAttributes: [
                    .font: UIFont.systemFont(ofSize: 12, weight: .semibold),
                    .foregroundColor: UIColor.darkGray
                ]
            )
        }
    }

    private static func drawStatisticsTable(
        cg: CGContext,
        data: ManagerRoutesExportResponse,
        startY: CGFloat,
        tableTitleHeight: CGFloat,
        headerRowHeight: CGFloat,
        rowHeight: CGFloat
    ) {
        let marginX: CGFloat = 32
        let tableWidth = canvasWidth - marginX * 2
        let colWidths: [CGFloat] = [446, 130, 160, 140, 160, 170, 170]
        let headers = [
            "Инженер",
            "Точки",
            "Пробег (км)",
            "Всего заявок",
            "В работе",
            "Выполнено",
            "Просрочено"
        ]

        ("Сводная статистика по инженерам" as NSString).draw(
            in: CGRect(x: marginX, y: startY, width: tableWidth, height: tableTitleHeight - 8),
            withAttributes: [
                .font: UIFont.systemFont(ofSize: 22, weight: .bold),
                .foregroundColor: UIColor.black
            ]
        )

        var currentY = startY + tableTitleHeight
        let headerBg = UIColor(red: 0.12, green: 0.23, blue: 0.54, alpha: 1.0)
        let borderColor = UIColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1.0)

        drawTableRow(
            cg: cg,
            origin: CGPoint(x: marginX, y: currentY),
            colWidths: colWidths,
            rowHeight: headerRowHeight,
            values: headers,
            bgColor: headerBg,
            textColor: UIColor.white,
            font: UIFont.systemFont(ofSize: 15, weight: .bold),
            centerAll: true,
            borderColor: borderColor
        )
        currentY += headerRowHeight

        if data.engineers.isEmpty {
            drawTableRow(
                cg: cg,
                origin: CGPoint(x: marginX, y: currentY),
                colWidths: [tableWidth],
                rowHeight: rowHeight,
                values: ["Нет данных по инженерам за выбранный период"],
                bgColor: UIColor.white,
                textColor: UIColor.darkGray,
                font: UIFont.systemFont(ofSize: 15, weight: .medium),
                centerAll: true,
                borderColor: borderColor
            )
            currentY += rowHeight
        } else {
            for (idx, eng) in data.engineers.enumerated() {
                let rowBg = idx % 2 == 0
                    ? UIColor.white
                    : UIColor(red: 0.96, green: 0.97, blue: 0.99, alpha: 1.0)
                let title = eng.fio.isEmpty ? eng.login : eng.fio
                let fullLabel = eng.department.isEmpty ? title : "\(title) (\(eng.department))"
                let vals = [
                    fullLabel,
                    "\(eng.pointCount)",
                    String(format: "%.2f", eng.distanceKm),
                    "\(eng.totalCount)",
                    "\(eng.inWorkCount)",
                    "\(eng.completedCount)",
                    "\(eng.overdueCount)"
                ]
                drawTableRow(
                    cg: cg,
                    origin: CGPoint(x: marginX, y: currentY),
                    colWidths: colWidths,
                    rowHeight: rowHeight,
                    values: vals,
                    bgColor: rowBg,
                    textColor: UIColor.black,
                    font: UIFont.systemFont(ofSize: 14.5, weight: .medium),
                    centerAll: false,
                    borderColor: borderColor
                )
                currentY += rowHeight
            }
        }

        let totalVals = [
            "ИТОГО (\(data.summary.engineerCount))",
            "\(data.summary.totalPoints)",
            String(format: "%.2f", data.summary.totalDistanceKm),
            "\(data.summary.totalTickets)",
            "\(data.summary.inWorkCount)",
            "\(data.summary.completedCount)",
            "\(data.summary.overdueCount)"
        ]
        drawTableRow(
            cg: cg,
            origin: CGPoint(x: marginX, y: currentY),
            colWidths: colWidths,
            rowHeight: rowHeight,
            values: totalVals,
            bgColor: UIColor(red: 0.86, green: 0.92, blue: 0.99, alpha: 1.0),
            textColor: UIColor.black,
            font: UIFont.systemFont(ofSize: 15, weight: .bold),
            centerAll: false,
            borderColor: borderColor
        )
    }

    private static func drawTableRow(
        cg: CGContext,
        origin: CGPoint,
        colWidths: [CGFloat],
        rowHeight: CGFloat,
        values: [String],
        bgColor: UIColor,
        textColor: UIColor,
        font: UIFont,
        centerAll: Bool,
        borderColor: UIColor
    ) {
        var x = origin.x
        for (idx, w) in colWidths.enumerated() {
            let cellRect = CGRect(x: x, y: origin.y, width: w, height: rowHeight)
            bgColor.setFill()
            cg.fill(cellRect)

            borderColor.setStroke()
            cg.setLineWidth(1.0)
            cg.stroke(cellRect)

            let text = idx < values.count ? values[idx] : ""
            let para = NSMutableParagraphStyle()
            para.alignment = (centerAll || idx > 0) ? .center : .left
            para.lineBreakMode = .byTruncatingTail

            let attrs: [NSAttributedString.Key: Any] = [
                .font: font,
                .foregroundColor: textColor,
                .paragraphStyle: para
            ]
            let textInset = cellRect.insetBy(dx: 10, dy: 11)
            (text as NSString).draw(in: textInset, withAttributes: attrs)
            x += w
        }
    }

    private static func colorForEngineer(_ eng: ManagerRoutesExportEngineer, index: Int) -> UIColor {
        let trimmed = eng.colorHex.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
        if trimmed.count == 6, let val = UInt32(trimmed, radix: 16) {
            return UIColor(
                red: CGFloat((val >> 16) & 0xFF) / 255.0,
                green: CGFloat((val >> 8) & 0xFF) / 255.0,
                blue: CGFloat(val & 0xFF) / 255.0,
                alpha: 1.0
            )
        }
        let hex = routePaletteHex[index % routePaletteHex.count]
        return UIColor(
            red: CGFloat((hex >> 16) & 0xFF) / 255.0,
            green: CGFloat((hex >> 8) & 0xFF) / 255.0,
            blue: CGFloat(hex & 0xFF) / 255.0,
            alpha: 1.0
        )
    }
}
