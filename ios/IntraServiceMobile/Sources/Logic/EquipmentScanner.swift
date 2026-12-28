import CoreGraphics
import Foundation
import UIKit
import Vision

struct SerialScanResult: Equatable {
    let serialNumber: String
    let source: String
}

enum EquipmentScanParser {
    private static let serialLabelPattern =
        "(?:serial\\s*(?:no\\.?|number|#)?|engine\\s*serial|machine\\s*serial|device\\s*serial|printer\\s*serial|product\\s*serial|ser\\.?\\s*no\\.?|\\bs/n\\b|\\bsn\\b|серийн[а-яa-z]*\\s*номер(?:\\s*(?:продукта|изделия|аппарата|принтера|устройства|мфу|машины))?|сер\\.?\\s*№|заводск[а-яa-z]*\\s*номер|зав\\.?\\s*№|номер\\s*(?:аппарата|устройства))\\s*[:=#-]?\\s*([A-Z0-9-]{5,24})"
    private static let cyrSerialLabelPattern =
        "се[рг][а-яa-z0-9]{2,9}\\s*н[а-яa-z]{2,5}(?:\\s+[а-яa-z]{4,10})?\\s*[:=#-]?\\s*([a-z0-9-]{5,24})"
    private static let knownPrinterSerialPattern =
        "^(?:CN|JP|VN|PH|MX|BR|US|SG|TH|MY|CZ|HU|TW|VR|L5|Q7|Z9|E7)[A-Z0-9]{8,13}$"
    private static let standaloneSerialPattern =
        "^(?:(?=.*[A-Z])(?=.*\\d)[A-Z0-9-]{8,24}|\\d{10,18})$"

    private static let labelRegex = try? NSRegularExpression(pattern: serialLabelPattern, options: .caseInsensitive)
    private static let cyrRegex = try? NSRegularExpression(pattern: cyrSerialLabelPattern, options: .caseInsensitive)
    private static let nextLineCueRegex = try? NSRegularExpression(pattern: "(?:s/n|серийн[а-яa-z]*\\s*номер(?:\\s*продукта)?|serial\\s*number)\\s*[:=#-]?\\s*$", options: .caseInsensitive)
    private static let knownPrinterSerialRegex = try? NSRegularExpression(pattern: knownPrinterSerialPattern, options: [])
    private static let standaloneSerialRegex = try? NSRegularExpression(pattern: standaloneSerialPattern, options: [])
    private static let urlLikeRegex = try? NSRegularExpression(pattern: "^HTTP|^WWW\\.|\\.COM$|\\.RU$", options: [])
    private static let ipv4Regex = try? NSRegularExpression(pattern: "^\\d{1,3}(?:\\.\\d{1,3}){3}$", options: [])
    private static let partDash1Regex = try? NSRegularExpression(pattern: "^\\d{2}[A-Z]\\d{4}-\\d{3}$", options: [])
    private static let partDash2Regex = try? NSRegularExpression(pattern: "^[A-Z0-9]+-0\\d{2}$", options: [])
    private static let nonSerialPrefixRegex = try? NSRegularExpression(pattern: "^(?:DA|BOISB|RMN|REV|FRU|PN)\\d*", options: [])
    private static let voltageTokenRegex = try? NSRegularExpression(pattern: "^\\d{3}-\\d{3}V$", options: [])
    private static let voltageLineRegex = try? NSRegularExpression(pattern: "220-240v|100-127v|50/60hz", options: [])
    private static let nonSerialLineRegex = try? NSRegularExpression(pattern: "\\bp/n\\b|\\bfru\\b|\\brev\\b|\\brmn\\b|imda|regulatory|voltage|rating|артикул|версия|микропрог", options: [])
    private static let eightDigitsRegex = try? NSRegularExpression(pattern: "^\\d{8}$", options: [])
    private static let configDocCueRegex = try? NSRegularExpression(pattern: "конфигурац|самопроверк|configuration|status\\s+page|серийный\\s+номер", options: [])
    private static let configSkipLineRegex = try? NSRegularExpression(pattern: "форматер|formatter|версия|firmware|дата|date|ip|mac", options: [])

    static func normalizePrinterSerial(_ raw: String) -> String {
        raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\\s+", with: "", options: .regularExpression)
            .uppercased()
            .replacingOccurrences(of: "O", with: "0")
            .replacingOccurrences(of: "О", with: "0")
    }

    static func toCyrillicLookalike(_ raw: String) -> String {
        let map: [Character: Character] = [
            "a": "а", "b": "в", "c": "с", "e": "е", "h": "н", "k": "к", "m": "м", "o": "о", "p": "р",
            "t": "т", "x": "х", "y": "у", "n": "п", "r": "г", "u": "и", "l": "л", "0": "о"
        ]
        return String(raw.lowercased().replacingOccurrences(of: "ё", with: "е").map { map[$0] ?? $0 })
    }

    static func isNonSerialLabelCode(_ rawToken: String, fullLine: String = "", previousLine: String = "") -> Bool {
        let token = normalizePrinterSerial(rawToken)
        let contextText = "\(previousLine) \(fullLine)"
        let lineLower = contextText.lowercased()
        if token.count < 5 { return true }
        if matches(token, urlLikeRegex) { return true }
        if matches(rawToken.trimmingCharacters(in: .whitespacesAndNewlines), ipv4Regex) { return true }
        if matches(token, partDash1Regex) { return true }
        if matches(token, partDash2Regex) { return true }
        if matches(token, nonSerialPrefixRegex) && token.count <= 12 { return true }
        if matches(token, voltageTokenRegex) { return true }

        let hasExplicitSerialLabel = matches(contextText, labelRegex) || matches(toCyrillicLookalike(contextText), cyrRegex)
        if !hasExplicitSerialLabel {
            if matches(lineLower, voltageLineRegex) { return true }
            if matches(lineLower, nonSerialLineRegex) { return true }
        }
        return false
    }

    static func extractLabeledSerialFromOcrLines(_ lines: [String], barcodes: [String] = []) -> SerialScanResult? {
        func isReasonableSerial(_ s: String) -> Bool {
            guard s.count >= 6, s.count <= 24 else { return false }
            if matches(s, eightDigitsRegex), let num = Int(s), num >= 19900101, num <= 20991231 { return false }
            return (s.contains(where: { $0.isASCII && $0.isLetter }) && s.contains(where: { $0.isASCII && $0.isNumber })) || s.count >= 10
        }

        let labelRx = Self.labelRegex
        let cyrRx = Self.cyrRegex
        let nextLineCueRx = Self.nextLineCueRegex

        let trimmedLines = lines.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        var combinedCandidates: [(line: String, previousLine: String)] = trimmedLines.enumerated().map { idx, cur in
            (cur, idx > 0 ? trimmedLines[idx - 1] : "")
        }
        if trimmedLines.count >= 2 {
            for idx in 0..<(trimmedLines.count - 1) {
                let paired = "\(trimmedLines[idx]) \(trimmedLines[idx + 1])"
                combinedCandidates.append((paired, idx > 0 ? trimmedLines[idx - 1] : ""))
            }
        }

        for item in combinedCandidates {
            let line = item.line
            var extracted: String?
            if let rx = labelRx, let m = rx.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
               let r = Range(m.range(at: 1), in: line) {
                extracted = String(line[r])
            } else if let rx = cyrRx {
                let cyr = toCyrillicLookalike(line)
                if let m = rx.firstMatch(in: cyr, range: NSRange(cyr.startIndex..., in: cyr)),
                   let r = Range(m.range(at: 1), in: cyr) {
                    extracted = String(cyr[r])
                }
            }

            if let token = extracted {
                let norm = normalizePrinterSerial(token)
                if isReasonableSerial(norm) && !isNonSerialLabelCode(norm, fullLine: line, previousLine: item.previousLine) {
                    return SerialScanResult(serialNumber: norm, source: "OCR_LABELED")
                }
            }
        }

        for (idx, line) in trimmedLines.enumerated() {
            let prev = idx > 0 ? trimmedLines[idx - 1] : ""
            if let cueRx = nextLineCueRx,
               cueRx.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)) != nil,
               idx + 1 < trimmedLines.count {
                let nextToken = normalizePrinterSerial(trimmedLines[idx + 1])
                if isReasonableSerial(nextToken) && !isNonSerialLabelCode(nextToken, fullLine: trimmedLines[idx + 1], previousLine: prev) {
                    return SerialScanResult(serialNumber: nextToken, source: "OCR_NEXT_LINE")
                }
            }
        }

        for bc in barcodes {
            let norm = normalizePrinterSerial(bc)
            if matches(norm, standaloneSerialRegex) && !isNonSerialLabelCode(norm, fullLine: bc) {
                return SerialScanResult(serialNumber: norm, source: "BARCODE")
            }
        }

        let isConfigDoc = lines.contains { matches($0.lowercased(), configDocCueRegex) }
        if isConfigDoc {
            for line in lines {
                if matches(line.lowercased(), configSkipLineRegex) { continue }
                let tokens = line.components(separatedBy: CharacterSet(charactersIn: " ,;=()"))
                for t in tokens {
                    let norm = normalizePrinterSerial(t)
                    let letters = norm.filter { $0.isASCII && $0.isLetter }.count
                    let digits = norm.filter { $0.isASCII && $0.isNumber }.count
                    if matches(norm, knownPrinterSerialRegex) && letters >= 3 && digits >= 3 {
                        return SerialScanResult(serialNumber: norm, source: "CONFIG_PREFIX")
                    }
                }
            }
        }
        return nil
    }

    private static func matches(_ text: String, _ regex: NSRegularExpression?) -> Bool {
        guard let regex else { return false }
        return regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
    }

    static func scanBarcodesAndOcr(cgImage: CGImage, orientation: CGImagePropertyOrientation = .up) async -> SerialScanResult? {
        let barcodes: [String] = await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                var found: [String] = []
                let req = VNDetectBarcodesRequest { r, _ in
                    guard let results = r.results as? [VNBarcodeObservation] else { return }
                    found = results.compactMap(\.payloadStringValue)
                }
                let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation)
                try? handler.perform([req])
                continuation.resume(returning: found)
            }
        }
        let boxes = await AvrVisionRecognizer.runVisionTextRecognition(cgImage: cgImage, orientation: orientation)
        let lines = AvrCounterParser.clusterBoxesIntoRows(boxes).map(\.text)
        return extractLabeledSerialFromOcrLines(lines, barcodes: barcodes)
    }
}
