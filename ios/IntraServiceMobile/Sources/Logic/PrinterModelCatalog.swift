import Foundation

struct PrinterCatalogEntry: Codable, Hashable, Identifiable {
    let brand: String
    let model: String
    let category: String

    var id: String { "\(brand)|\(model)" }

    var fullName: String {
        let b = brand.trimmingCharacters(in: .whitespacesAndNewlines)
        let m = model.trimmingCharacters(in: .whitespacesAndNewlines)
        if b.isEmpty { return m }
        if m.isEmpty { return b }
        if m.lowercased().hasPrefix(b.lowercased()) {
            return m
        }
        return "\(b) \(m)"
    }
}

/// Brand, model catalog lookup, and normalization helper matching Android/PWA
/// `PrinterModelCatalog` conventions for OCR template lookup and learning.
enum PrinterModelCatalog {
    private final class BundleToken {}

    private static let vendorRegex = try? NSRegularExpression(
        pattern: "\\b(Hewlett[\\s-]?Packard|HP|Kyocera|Lexmark|Xerox|Canon|Ricoh|Konica\\s+Minolta|Pantum|Katyusha|Катюша|Brother|Epson|Samsung|Sharp|OKI|Toshiba|Sindoh|Avision|Bulat|Develop|Zebra|Honeywell|Godex|Bixolon|Citizen|Dymo|Xprinter|Rongta|RISO|F\\+\\s*imaging|Triumph[\\s-]?Adler|UTAX|TSC|АТОЛ)\\b",
        options: [.caseInsensitive]
    )

    private static let noiseTailRegex = try? NSRegularExpression(
        pattern: "\\s+(?:s/n|sn|сер\\.?|инв\\.?|rev|mac|ip|rmn)\\b.*$",
        options: [.caseInsensitive]
    )

    private static let cachedCatalog: [PrinterCatalogEntry] = loadCatalogFromBundle()

    private static func loadCatalogFromBundle() -> [PrinterCatalogEntry] {
        let candidateBundles = [Bundle.main, Bundle(for: BundleToken.self)] + Bundle.allBundles
        for bundle in candidateBundles {
            if let url = bundle.url(forResource: "printer_models_catalog", withExtension: "json"),
               let data = try? Data(contentsOf: url) {
                let parsed = loadCatalog(from: data)
                if !parsed.isEmpty {
                    return parsed
                }
            }
        }
        return []
    }

    static func loadCatalog(from data: Data) -> [PrinterCatalogEntry] {
        guard let decoded = try? JSONDecoder().decode([PrinterCatalogEntry].self, from: data) else {
            return []
        }
        var seen = Set<String>()
        var result: [PrinterCatalogEntry] = []
        result.reserveCapacity(decoded.count)
        for item in decoded {
            let brand = item.brand.trimmingCharacters(in: .whitespacesAndNewlines)
            let model = item.model.trimmingCharacters(in: .whitespacesAndNewlines)
            let category = item.category.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !model.isEmpty else { continue }
            let key = "\(brand.lowercased())|\(model.lowercased())"
            if seen.insert(key).inserted {
                result.append(PrinterCatalogEntry(brand: brand, model: model, category: category))
            }
        }
        return result
    }

    static func allModels() -> [PrinterCatalogEntry] {
        cachedCatalog
    }

    static func searchModels(
        query: String,
        brandHint: String = "",
        limit: Int = 20,
        catalog: [PrinterCatalogEntry]? = nil
    ) -> [PrinterCatalogEntry] {
        let items = catalog ?? cachedCatalog
        let maxCount = max(1, limit)
        let cleanQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanHint = brandHint.trimmingCharacters(in: .whitespacesAndNewlines)
        let hintBrandKey = extractBrandAndModelKey(cleanHint).brandKey
        let normalizedHint = hintBrandKey.isEmpty
            ? normalizeVendorName(cleanHint).lowercased()
            : hintBrandKey

        if cleanQuery.isEmpty {
            if !normalizedHint.isEmpty {
                let hinted = items.filter { entry in
                    let b = entry.brand.lowercased()
                    return b == normalizedHint || b.contains(normalizedHint) || normalizedHint.contains(b)
                }
                if !hinted.isEmpty {
                    return Array(hinted.prefix(maxCount))
                }
            }
            return Array(items.prefix(maxCount))
        }

        let queryLower = cleanQuery.lowercased()
        let compactQuery = queryLower.filter { $0.isLetter || $0.isNumber }
        let tokens = queryLower
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .filter { !$0.isEmpty }

        var scored: [(score: Int, entry: PrinterCatalogEntry)] = []
        for entry in items {
            let full = entry.fullName.lowercased()
            let modelLower = entry.model.lowercased()
            let brandLower = entry.brand.lowercased()
            let combined = "\(brandLower) \(modelLower) \(entry.category.lowercased())"
            let compactFull = full.filter { $0.isLetter || $0.isNumber }
            let compactModel = modelLower.filter { $0.isLetter || $0.isNumber }

            var score = 0
            if modelLower == queryLower || full == queryLower {
                score = 1000
            } else if modelLower.hasPrefix(queryLower) || full.hasPrefix(queryLower) {
                score = 700
            } else if !compactQuery.isEmpty && (compactModel == compactQuery || compactFull == compactQuery) {
                score = 650
            } else if !compactQuery.isEmpty && (compactModel.hasPrefix(compactQuery) || compactFull.hasPrefix(compactQuery)) {
                score = 500
            } else if !tokens.isEmpty && tokens.allSatisfy({ combined.contains($0) }) {
                score = 350
            } else if !compactQuery.isEmpty && (compactModel.contains(compactQuery) || compactFull.contains(compactQuery)) {
                score = 220
            } else if full.contains(queryLower) {
                score = 180
            }

            guard score > 0 else { continue }
            if !normalizedHint.isEmpty && (brandLower == normalizedHint || brandLower.contains(normalizedHint)) {
                score += 120
            }
            scored.append((score, entry))
        }

        scored.sort { lhs, rhs in
            if lhs.score != rhs.score { return lhs.score > rhs.score }
            return lhs.entry.fullName.localizedCaseInsensitiveCompare(rhs.entry.fullName) == .orderedAscending
        }
        return Array(scored.prefix(maxCount).map(\.entry))
    }

    static func normalizeVendorName(_ raw: String) -> String {
        let up = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "-", with: " ")
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .uppercased()
        switch up {
        case "HEWLETT PACKARD", "HP":
            return "HP"
        case "KATYUSHA", "КАТЮША":
            return "Катюша"
        case "KONICA MINOLTA":
            return "Konica Minolta"
        case "OKI":
            return "OKI"
        case "TSC":
            return "TSC"
        case "RISO":
            return "RISO"
        case "F+ IMAGING":
            return "F+ imaging"
        case "TRIUMPH ADLER":
            return "Triumph-Adler"
        case "UTAX":
            return "UTAX"
        case "АТОЛ":
            return "АТОЛ"
        default:
            guard !up.isEmpty else { return "" }
            return up.lowercased()
                .split(separator: " ")
                .map { word in
                    guard let first = word.first else { return "" }
                    return String(first).uppercased() + word.dropFirst()
                }
                .joined(separator: " ")
        }
    }

    static func normalizePrinterModel(_ raw: String) -> String {
        var clean = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        guard !clean.isEmpty else { return "" }

        if let tailRx = noiseTailRegex {
            clean = tailRx.stringByReplacingMatches(
                in: clean,
                range: NSRange(clean.startIndex..., in: clean),
                withTemplate: ""
            ).trimmingCharacters(in: .whitespacesAndNewlines)
        }

        guard let rx = vendorRegex,
              let match = rx.firstMatch(in: clean, range: NSRange(clean.startIndex..., in: clean)),
              let range = Range(match.range(at: 1), in: clean) else {
            return clean
        }

        let canonicalVendor = normalizeVendorName(String(clean[range]))
        let before = clean[..<range.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines)
        let after = clean[range.upperBound...].trimmingCharacters(in: .whitespacesAndNewlines)
        let rest = [before, after].filter { !$0.isEmpty }.joined(separator: " ")
        if rest.isEmpty {
            return canonicalVendor
        }
        return "\(canonicalVendor) \(rest)"
    }

    static func extractBrandAndModelKey(_ raw: String) -> (brandKey: String, modelKey: String) {
        let normalized = normalizePrinterModel(raw)
        guard !normalized.isEmpty else { return ("", "") }
        if let rx = vendorRegex,
           let match = rx.firstMatch(in: normalized, range: NSRange(normalized.startIndex..., in: normalized)),
           let range = Range(match.range(at: 1), in: normalized) {
            let brand = normalizeVendorName(String(normalized[range])).lowercased()
            let compactModel = normalized.lowercased().filter { $0.isLetter || $0.isNumber }
            return (brand, compactModel)
        }
        return ("", normalized.lowercased().filter { $0.isLetter || $0.isNumber })
    }
}
