import Foundation
import CoreGraphics

struct NormalizedOcrBox: Equatable {
    let text: String
    let x: Double
    let y: Double
    let w: Double
    let h: Double

    var right: Double { min(1.0, x + w) }
    var bottom: Double { min(1.0, y + h) }
    var centerX: Double { x + w * 0.5 }
    var centerY: Double { y + h * 0.5 }

    var asRect: NormalizedCounterRect {
        NormalizedCounterRect(left: x, top: y, right: right, bottom: bottom)
    }
}

struct OcrLayoutTemplate: Equatable {
    let id: Int64
    let modelKey: String
    let brandKey: String
    let docType: String
    let fieldType: String
    let anchorLabel: String
    let labelRel: String
    let bboxX: Double
    let bboxY: Double
    let bboxW: Double
    let bboxH: Double
    let confirmCount: Int
    let matchKind: String

    var hasValidBbox: Bool { bboxW > 0.004 && bboxH > 0.004 }
}

struct LearnedFieldMatch: Equatable {
    let value: String
    let anchorLabel: String
    let labelRel: String
    let bbox: NormalizedCounterRect?
    let source: String

    init(
        value: String,
        anchorLabel: String = "",
        labelRel: String = "INLINE",
        bbox: NormalizedCounterRect? = nil,
        source: String = "auto"
    ) {
        self.value = value
        self.anchorLabel = anchorLabel
        self.labelRel = labelRel
        self.bbox = bbox
        self.source = source
    }
}

struct DocumentOcrSnapshot: Equatable {
    let key: String
    let docType: PhotoDocumentType
    let bwCounter: LearnedFieldMatch?
    let colorCounter: LearnedFieldMatch?
    let serialNumber: LearnedFieldMatch?
    let normalizedBoxes: [NormalizedOcrBox]
}

struct ResolvedPriorityOcr {
    let bwCounter: (PhotoDocumentType, LearnedFieldMatch)?
    let colorCounter: (PhotoDocumentType, LearnedFieldMatch)?
    let serialNumber: (PhotoDocumentType, LearnedFieldMatch)?
}

struct OcrLearningItem: Equatable {
    let docType: String
    let fieldType: String
    let value: String
    let source: String
    let anchorLabel: String
    let labelRel: String
    let bbox: NormalizedCounterRect?
}

/// Unified priority resolver (TEST_LIST -> CONFIG_LIST -> AVR -> MANUAL),
/// variable-layout spatial/stacked parser, learned template matcher, and reverse-learning helper.
enum DocumentOcrLayoutEngine {
    static let fieldCounterBw = "COUNTER_BW"
    static let fieldCounterColor = "COUNTER_COLOR"
    static let fieldSerialNumber = "SERIAL_NUMBER"

    private static let priorityOrder: [PhotoDocumentType] = [.testList, .configList, .avr]

    private static let colorKeywordPatterns = [
        "(?:total\\s+color|color\\s+total|full\\s*colou?r|colou?r\\s+impressions?|colou?r\\s+pages?|colou?r\\s+prints?|colou?r\\s+cop(?:y|ies)|colou?r\\s+count(?:er)?)",
        "(?:цветн(?:ая|ые|ой|ых)\\s*(?:печать|страниц|сч[её]тчик|копи|отпечат)|всего\\s*цвет|полн\\.?\\s*цвет|полноцвет|цв\\.?\\s*(?:печать|копи|отпечат|сч[её]тчик|стр))"
    ]

    private static let stackedBwHeaderPattern =
        "^(?:total|total\\s+impressions?|total\\s+pages?|total\\s+count(?:er)?|total\\s+prints?|page\\s+count|engine\\s+cycles?|impressions?|black\\s*&?\\s*white|mono(?:chrome)?|b\\s*/\\s*w|итого|всего|всего\\s+страниц|общий\\s+сч[её]тчик|сч[её]тчик|ч\\s*/\\s*б|монохром)[:.\\s]*$"

    private static let stackedColorHeaderPattern =
        "^(?:colou?r|full\\s*colou?r|total\\s+colou?r|colou?r\\s+pages?|colou?r\\s+impressions?|цвет|цветная|цветной|полн\\.?\\s*цвет|цв\\.?|цветн\\.?)[:.\\s]*$"

    private static let stackedSerialHeaderPattern =
        "^(?:serial\\s*(?:number|no\\.?|num\\.?|#)?|machine\\s+serial(?:\\s*(?:number|no\\.?|num\\.?|#))?|device\\s+serial(?:\\s*(?:number|no\\.?))?|product\\s+serial(?:\\s*(?:number|no\\.?))?|s\\s*/\\s*n|серийный\\s+номер|сер\\.?\\s*номер|заводской\\s+номер|номер\\s+изделия|номер\\s+устройства)[:.\\s]*$"

    private static let excludedColorMarkers = [
        "toner", "тонер", "cyan", "magenta", "yellow", "black", "картридж", "cartridge",
        "drum", "барабан", "fuser", "печк", "%", "dpi", "ip ", "ipv4", "mac ", "port"
    ]

    private static let colorKeywordRegexes: [NSRegularExpression] = colorKeywordPatterns.compactMap {
        try? NSRegularExpression(pattern: $0, options: [.caseInsensitive])
    }
    private static let stackedBwHeaderRegex = try? NSRegularExpression(pattern: stackedBwHeaderPattern, options: [.caseInsensitive])
    private static let stackedColorHeaderRegex = try? NSRegularExpression(pattern: stackedColorHeaderPattern, options: [.caseInsensitive])
    private static let stackedSerialHeaderRegex = try? NSRegularExpression(pattern: stackedSerialHeaderPattern, options: [.caseInsensitive])
    private static let stripNoiseRegexes: [NSRegularExpression] = [
        "\\b\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}\\b",
        "\\b\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}\\b",
        "\\b\\d{1,2}:\\d{2}(?::\\d{2})?\\b",
        "\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b"
    ].compactMap { try? NSRegularExpression(pattern: $0) }
    private static let allCounterNumbersRegex = try? NSRegularExpression(pattern: "\\d(?:[\\s.,]?\\d){0,8}")
    private static let serialCandidateRegex = try? NSRegularExpression(pattern: "\\b[A-Z0-9][A-Z0-9-]{5,19}\\b")
    private static let pureCounterTextRegex = try? NSRegularExpression(pattern: "^\\d{1,3}(?:[\\s.,]\\d{3})*$|^\\d{1,9}$")

    static func docTypeCode(_ docType: PhotoDocumentType) -> String {
        switch docType {
        case .testList: return "TEST_LIST"
        case .configList: return "CONFIG_LIST"
        case .avr: return "AVR"
        }
    }

    static func sourceLabelKey(_ docType: PhotoDocumentType) -> String {
        switch docType {
        case .testList: return "AUTO_TEST_LIST"
        case .configList: return "AUTO_CONFIG_LIST"
        case .avr: return "AUTO_AVR"
        }
    }

    static func priorityOf(_ docType: PhotoDocumentType) -> Int {
        priorityOrder.firstIndex(of: docType) ?? priorityOrder.count
    }

    static func resolvePriorityFields(_ snapshots: [DocumentOcrSnapshot]) -> ResolvedPriorityOcr {
        guard !snapshots.isEmpty else {
            return ResolvedPriorityOcr(bwCounter: nil, colorCounter: nil, serialNumber: nil)
        }
        let ordered = snapshots.sorted { priorityOf($0.docType) < priorityOf($1.docType) }
        var bw: (PhotoDocumentType, LearnedFieldMatch)?
        var color: (PhotoDocumentType, LearnedFieldMatch)?
        var serial: (PhotoDocumentType, LearnedFieldMatch)?
        for snap in ordered {
            if bw == nil, let m = snap.bwCounter, TaskSaveValidator.isValidCounter(m.value) {
                bw = (snap.docType, m)
            }
            if color == nil, let m = snap.colorCounter, TaskSaveValidator.isValidCounter(m.value) {
                color = (snap.docType, m)
            }
            if serial == nil, let m = snap.serialNumber, !m.value.isEmpty {
                serial = (snap.docType, m)
            }
        }
        return ResolvedPriorityOcr(bwCounter: bw, colorCounter: color, serialNumber: serial)
    }

    static func normalizeBoxes(_ items: [OcrBoxLine], imageWidth: CGFloat, imageHeight: CGFloat) -> [NormalizedOcrBox] {
        guard !items.isEmpty, imageWidth > 0, imageHeight > 0 else { return [] }
        let wf = Double(imageWidth)
        let hf = Double(imageHeight)
        var out: [NormalizedOcrBox] = []
        for b in items {
            let t = b.text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !t.isEmpty else { continue }
            let x = min(1.0, max(0.0, Double(b.left) / wf))
            let y = min(1.0, max(0.0, Double(b.top) / hf))
            let r = min(1.0, max(x, Double(b.right) / wf))
            let bt = min(1.0, max(y, Double(b.bottom) / hf))
            out.append(NormalizedOcrBox(text: t, x: x, y: y, w: max(0.002, r - x), h: max(0.002, bt - y)))
            if out.count >= 260 { break }
        }
        return out
    }

    static func extractColorCounterFromLines(_ lines: [String], bwTotalHint: Int64? = nil) -> LearnedFieldMatch? {
        for i in lines.indices {
            let line = lines[i].trimmingCharacters(in: .whitespacesAndNewlines)
            guard !line.isEmpty else { continue }
            let low = line.lowercased()
            if excludedColorMarkers.contains(where: { low.contains($0) }) { continue }
            guard let mRange = firstRegexMatchRange(in: line, regexes: colorKeywordRegexes) else { continue }
            let tail = String(line[mRange.upperBound...])
            let fromTail = extractCounterCandidate(from: tail)
            let nextCand: String? = (i + 1 < lines.count && isPureCounterText(lines[i + 1]))
                ? extractCounterCandidate(from: lines[i + 1])
                : nil
            guard let cand = fromTail ?? nextCand, let num = Int64(cand) else { continue }
            if let bw = bwTotalHint, bw > 0, num > bw { continue }
            let anchor = String(line[mRange]).trimmingCharacters(in: .whitespacesAndNewlines)
            return LearnedFieldMatch(
                value: cand,
                anchorLabel: String(anchor.prefix(80)),
                labelRel: fromTail != nil ? "INLINE" : "ABOVE",
                bbox: nil,
                source: "auto"
            )
        }
        return nil
    }

    static func extractEnhancedFields(
        key: String,
        normalizedBoxes: [NormalizedOcrBox],
        clusteredLines: [String],
        baseCounter: CounterParseResult,
        baseCounterBox: NormalizedCounterRect?,
        baseSerial: String?,
        docType: PhotoDocumentType,
        templates: [OcrLayoutTemplate]
    ) -> DocumentOcrSnapshot {
        let code = docTypeCode(docType)
        let docTemplates = templates.filter { $0.docType.caseInsensitiveCompare(code) == .orderedSame }

        // 1. B/W Counter
        let tplBw = matchByTemplates(boxes: normalizedBoxes, templates: docTemplates.filter { $0.fieldType == fieldCounterBw }, isSerial: false)
        let baseBwDigits: String? = {
            guard baseCounter.confidence != .none, let raw = baseCounter.value else { return nil }
            let norm = TaskSaveValidator.normalizeCounterDigits(raw)
            return TaskSaveValidator.isValidCounter(norm) ? norm : nil
        }()
        let baseBwMatch: LearnedFieldMatch? = baseBwDigits.map { digits in
            let fallbackAnchor = extractLabelPart(baseCounter.matchedLine ?? "")
            return locateValueInBoxes(boxes: normalizedBoxes, targetValue: digits, isSerial: false, fallbackAnchor: fallbackAnchor)
                ?? LearnedFieldMatch(value: digits, anchorLabel: fallbackAnchor, labelRel: "INLINE", bbox: baseCounterBox, source: "auto")
        }
        let stackedBw: LearnedFieldMatch? = (tplBw == nil && baseBwMatch == nil)
            ? extractStackedCounter(boxes: normalizedBoxes, headerRegex: stackedBwHeaderRegex)
            : nil
        let finalBw: LearnedFieldMatch? = {
            if baseCounter.confidence == .high, let m = baseBwMatch { return m }
            return tplBw ?? baseBwMatch ?? stackedBw
        }()

        // 2. Color Counter
        let bwTotal = finalBw.flatMap { Int64($0.value) }
        let tplColor: LearnedFieldMatch? = matchByTemplates(boxes: normalizedBoxes, templates: docTemplates.filter { $0.fieldType == fieldCounterColor }, isSerial: false)
            .flatMap { (m: LearnedFieldMatch) -> LearnedFieldMatch? in
                if let bw = bwTotal, let cv = Int64(m.value), cv > bw { return nil }
                return m
            }
        let lineColor = extractColorCounterFromLines(clusteredLines, bwTotalHint: bwTotal).map { m in
            locateValueInBoxes(boxes: normalizedBoxes, targetValue: m.value, isSerial: false, fallbackAnchor: m.anchorLabel) ?? m
        }
        let stackedColor: LearnedFieldMatch? = (tplColor == nil && lineColor == nil)
            ? extractStackedCounter(boxes: normalizedBoxes, headerRegex: stackedColorHeaderRegex).flatMap { (m: LearnedFieldMatch) -> LearnedFieldMatch? in
                if let bw = bwTotal, let cv = Int64(m.value), cv > bw { return nil }
                return m
            }
            : nil
        let finalColor = tplColor ?? lineColor ?? stackedColor

        // 3. Serial Number
        let tplSerial = matchByTemplates(boxes: normalizedBoxes, templates: docTemplates.filter { $0.fieldType == fieldSerialNumber }, isSerial: true)
        let baseSerialClean = baseSerial?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .nilIfEmpty
            .map { EquipmentScanParser.normalizePrinterSerial($0) }
        let baseSerialMatch: LearnedFieldMatch? = baseSerialClean.map { sn in
            locateValueInBoxes(boxes: normalizedBoxes, targetValue: sn, isSerial: true)
                ?? LearnedFieldMatch(value: sn, source: "auto")
        }
        let stackedSerial: LearnedFieldMatch? = (tplSerial == nil && baseSerialMatch == nil)
            ? extractStackedSerial(boxes: normalizedBoxes)
            : nil
        let finalSerial = tplSerial ?? baseSerialMatch ?? stackedSerial

        return DocumentOcrSnapshot(
            key: key,
            docType: docType,
            bwCounter: finalBw,
            colorCounter: finalColor,
            serialNumber: finalSerial,
            normalizedBoxes: normalizedBoxes
        )
    }

    static func locateValueInBoxes(
        boxes: [NormalizedOcrBox],
        targetValue: String,
        isSerial: BooleanLike = false,
        fallbackAnchor: String = ""
    ) -> LearnedFieldMatch? {
        guard !boxes.isEmpty else { return nil }
        let cleanTarget = isSerial
            ? EquipmentScanParser.normalizePrinterSerial(targetValue)
            : TaskSaveValidator.normalizeCounterDigits(targetValue)
        guard !cleanTarget.isEmpty else { return nil }

        guard let matched = boxes.first(where: { box in
            if isSerial {
                let nb = normalizeSerialCompare(box.text)
                let nt = normalizeSerialCompare(cleanTarget)
                return nt.count >= 6 && nb.contains(nt)
            } else {
                let cleaned = stripDatesAndIps(box.text)
                return extractAllCounterNumbers(from: cleaned).contains(cleanTarget)
            }
        }) else {
            return nil
        }

        let inlinePrefix = extractInlinePrefix(text: matched.text, target: cleanTarget, isSerial: isSerial)
        if inlinePrefix.count >= 2 {
            return LearnedFieldMatch(
                value: cleanTarget,
                anchorLabel: String(inlinePrefix.prefix(90)),
                labelRel: "INLINE",
                bbox: matched.asRect,
                source: "auto"
            )
        }

        let leftNeighbor = boxes
            .filter { $0 != matched && isUsableLabelText($0.text) }
            .filter { b in
                let sameBand = abs(b.centerY - matched.centerY) <= max(matched.h, b.h) * 0.9
                let isLeft = b.right <= matched.x + 0.03 && (matched.x - b.right) <= 0.42
                return sameBand && isLeft
            }
            .min { (matched.x - $0.right) < (matched.x - $1.right) }
        if let ln = leftNeighbor {
            return LearnedFieldMatch(
                value: cleanTarget,
                anchorLabel: cleanAnchorLabel(ln.text),
                labelRel: "LEFT",
                bbox: matched.asRect,
                source: "auto"
            )
        }

        let aboveNeighbor = boxes
            .filter { $0 != matched && isUsableLabelText($0.text) }
            .filter { b in
                let gapY = matched.y - b.bottom
                let isAbove = gapY >= -0.01 && gapY <= 0.085
                let alignedX = abs(b.centerX - matched.centerX) <= max(max(b.w, matched.w), 0.14)
                return isAbove && alignedX
            }
            .min {
                (abs(matched.y - $0.bottom) + abs(matched.centerX - $0.centerX) * 0.5) <
                (abs(matched.y - $1.bottom) + abs(matched.centerX - $1.centerX) * 0.5)
            }
        if let an = aboveNeighbor {
            return LearnedFieldMatch(
                value: cleanTarget,
                anchorLabel: cleanAnchorLabel(an.text),
                labelRel: "ABOVE",
                bbox: matched.asRect,
                source: "auto"
            )
        }

        return LearnedFieldMatch(
            value: cleanTarget,
            anchorLabel: cleanAnchorLabel(fallbackAnchor),
            labelRel: fallbackAnchor.isEmpty ? "ZONE_ONLY" : "INLINE",
            bbox: matched.asRect,
            source: "auto"
        )
    }

    static func buildLearningItemsOnSave(
        snapshots: [DocumentOcrSnapshot],
        finalBwCounter: String,
        finalColorCounter: String,
        finalSerial: String,
        manualCropRect: NormalizedCounterRect? = nil,
        manualCropDocType: PhotoDocumentType? = nil
    ) -> [OcrLearningItem] {
        let ordered = snapshots.sorted { priorityOf($0.docType) < priorityOf($1.docType) }
        var out: [OcrLearningItem] = []

        func process(fieldType: String, finalVal: String, isSerial: Bool) {
            let clean: String? = isSerial
                ? (finalVal.trimmingCharacters(in: .whitespacesAndNewlines).count >= 6
                    ? EquipmentScanParser.normalizePrinterSerial(finalVal) : nil)
                : {
                    let d = TaskSaveValidator.normalizeCounterDigits(finalVal)
                    return TaskSaveValidator.isValidCounter(d) ? d : nil
                }()
            guard let target = clean else { return }

            for snap in ordered {
                let existing: LearnedFieldMatch? = {
                    switch fieldType {
                    case fieldCounterBw: return snap.bwCounter
                    case fieldCounterColor: return snap.colorCounter
                    default: return snap.serialNumber
                    }
                }()
                if let ex = existing, valuesMatch(ex.value, target, isSerial: isSerial) {
                    out.append(OcrLearningItem(
                        docType: docTypeCode(snap.docType),
                        fieldType: fieldType,
                        value: target,
                        source: "auto",
                        anchorLabel: ex.anchorLabel,
                        labelRel: ex.labelRel,
                        bbox: ex.bbox
                    ))
                    return
                }
                if let loc = locateValueInBoxes(boxes: snap.normalizedBoxes, targetValue: target, isSerial: isSerial) {
                    out.append(OcrLearningItem(
                        docType: docTypeCode(snap.docType),
                        fieldType: fieldType,
                        value: target,
                        source: "manual_matched",
                        anchorLabel: loc.anchorLabel,
                        labelRel: loc.labelRel,
                        bbox: loc.bbox
                    ))
                    return
                }
            }

            if fieldType == fieldCounterBw, let crop = manualCropRect, let cdt = manualCropDocType {
                out.append(OcrLearningItem(
                    docType: docTypeCode(cdt),
                    fieldType: fieldCounterBw,
                    value: target,
                    source: "crop",
                    anchorLabel: "",
                    labelRel: "ZONE_ONLY",
                    bbox: crop
                ))
            }
        }

        process(fieldType: fieldCounterBw, finalVal: finalBwCounter, isSerial: false)
        process(fieldType: fieldCounterColor, finalVal: finalColorCounter, isSerial: false)
        process(fieldType: fieldSerialNumber, finalVal: finalSerial, isSerial: true)
        return out
    }

    typealias BooleanLike = Bool

    private static func matchByTemplates(
        boxes: [NormalizedOcrBox],
        templates: [OcrLayoutTemplate],
        isSerial: Bool
    ) -> LearnedFieldMatch? {
        guard !boxes.isEmpty, !templates.isEmpty else { return nil }

        for tpl in templates {
            let anchor = tpl.anchorLabel.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard anchor.count >= 2 else { continue }
            guard let anchorBox = boxes.first(where: { $0.text.lowercased().contains(anchor) }) else { continue }

            if let range = anchorBox.text.lowercased().range(of: anchor) {
                let offset = anchorBox.text.lowercased().distance(from: anchorBox.text.lowercased().startIndex, to: range.upperBound)
                if offset < anchorBox.text.count {
                    let tailIdx = anchorBox.text.index(anchorBox.text.startIndex, offsetBy: offset)
                    let tail = String(anchorBox.text[tailIdx...])
                    let inlineVal = isSerial ? extractSerialCandidate(from: tail) : extractCounterCandidate(from: tail)
                    if let v = inlineVal {
                        return LearnedFieldMatch(value: v, anchorLabel: tpl.anchorLabel, labelRel: "INLINE", bbox: anchorBox.asRect, source: "template_anchor")
                    }
                }
            }

            let rightCand = findRightNeighborValue(boxes: boxes, anchor: anchorBox, isSerial: isSerial)
            if let rc = rightCand, tpl.labelRel != "ABOVE" {
                return LearnedFieldMatch(value: rc.0, anchorLabel: tpl.anchorLabel, labelRel: "LEFT", bbox: rc.1.asRect, source: "template_anchor")
            }
            if let bc = findBelowNeighborValue(boxes: boxes, anchor: anchorBox, isSerial: isSerial) {
                return LearnedFieldMatch(value: bc.0, anchorLabel: tpl.anchorLabel, labelRel: "ABOVE", bbox: bc.1.asRect, source: "template_anchor")
            }
            if let rc = rightCand {
                return LearnedFieldMatch(value: rc.0, anchorLabel: tpl.anchorLabel, labelRel: "LEFT", bbox: rc.1.asRect, source: "template_anchor")
            }
        }

        for tpl in templates {
            guard tpl.hasValidBbox, tpl.matchKind == "exact_model" || tpl.matchKind == "similar_model" else { continue }
            let x1 = max(0.0, tpl.bboxX - 0.09)
            let y1 = max(0.0, tpl.bboxY - 0.06)
            let x2 = min(1.0, tpl.bboxX + tpl.bboxW + 0.09)
            let y2 = min(1.0, tpl.bboxY + tpl.bboxH + 0.06)
            let cx = tpl.bboxX + tpl.bboxW * 0.5
            let cy = tpl.bboxY + tpl.bboxH * 0.5
            let zone = boxes
                .filter { $0.centerX >= x1 && $0.centerX <= x2 && $0.centerY >= y1 && $0.centerY <= y2 }
                .sorted { (abs($0.centerX - cx) + abs($0.centerY - cy)) < (abs($1.centerX - cx) + abs($1.centerY - cy)) }
            for zb in zone {
                let cand = isSerial ? extractSerialCandidate(from: zb.text) : extractCounterCandidate(from: zb.text)
                if let v = cand {
                    return LearnedFieldMatch(value: v, anchorLabel: tpl.anchorLabel, labelRel: tpl.labelRel, bbox: zb.asRect, source: "template_zone")
                }
            }
        }
        return nil
    }

    private static func extractStackedCounter(boxes: [NormalizedOcrBox], headerRegex: NSRegularExpression?) -> LearnedFieldMatch? {
        guard let rx = headerRegex else { return nil }
        for hdr in boxes {
            let trimmed = hdr.text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard rx.firstMatch(in: trimmed, range: NSRange(trimmed.startIndex..., in: trimmed)) != nil else { continue }
            if let below = findBelowNeighborValue(boxes: boxes, anchor: hdr, isSerial: false) {
                return LearnedFieldMatch(value: below.0, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: "ABOVE", bbox: below.1.asRect, source: "auto")
            }
        }
        return nil
    }

    private static func extractStackedSerial(boxes: [NormalizedOcrBox]) -> LearnedFieldMatch? {
        guard let rx = stackedSerialHeaderRegex else { return nil }
        for hdr in boxes {
            let trimmed = hdr.text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard rx.firstMatch(in: trimmed, range: NSRange(trimmed.startIndex..., in: trimmed)) != nil else { continue }
            if let right = findRightNeighborValue(boxes: boxes, anchor: hdr, isSerial: true) {
                return LearnedFieldMatch(value: right.0, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: "LEFT", bbox: right.1.asRect, source: "auto")
            }
            if let below = findBelowNeighborValue(boxes: boxes, anchor: hdr, isSerial: true) {
                return LearnedFieldMatch(value: below.0, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: "ABOVE", bbox: below.1.asRect, source: "auto")
            }
        }
        return nil
    }

    private static func findRightNeighborValue(boxes: [NormalizedOcrBox], anchor: NormalizedOcrBox, isSerial: Bool) -> (String, NormalizedOcrBox)? {
        let cands = boxes
            .filter { $0 != anchor }
            .filter { b in
                let sameBand = abs(b.centerY - anchor.centerY) <= max(anchor.h, b.h) * 0.9
                let isRight = b.x >= anchor.right - 0.02 && (b.x - anchor.right) <= 0.45
                return sameBand && isRight
            }
            .sorted { ($0.x - anchor.right) < ($1.x - anchor.right) }
        for b in cands {
            if let v = isSerial ? extractSerialCandidate(from: b.text) : extractCounterCandidate(from: b.text) {
                return (v, b)
            }
        }
        return nil
    }

    private static func findBelowNeighborValue(boxes: [NormalizedOcrBox], anchor: NormalizedOcrBox, isSerial: Bool) -> (String, NormalizedOcrBox)? {
        let cands = boxes
            .filter { $0 != anchor }
            .filter { b in
                let gapY = b.y - anchor.bottom
                let isBelow = gapY >= -0.01 && gapY <= 0.085
                let alignedX = abs(b.centerX - anchor.centerX) <= max(max(anchor.w, b.w), 0.14)
                return isBelow && alignedX
            }
            .sorted {
                (abs($0.y - anchor.bottom) + abs($0.centerX - anchor.centerX) * 0.6) <
                (abs($1.y - anchor.bottom) + abs($1.centerX - anchor.centerX) * 0.6)
            }
        for b in cands {
            if let v = isSerial ? extractSerialCandidate(from: b.text) : extractCounterCandidate(from: b.text) {
                return (v, b)
            }
        }
        return nil
    }

    private static func stripDatesAndIps(_ raw: String) -> String {
        var s = raw
        for rx in stripNoiseRegexes {
            s = rx.stringByReplacingMatches(in: s, range: NSRange(s.startIndex..., in: s), withTemplate: " ")
        }
        return s.replacingOccurrences(of: "%", with: " ")
    }

    private static func extractAllCounterNumbers(from raw: String) -> [String] {
        guard let rx = allCounterNumbersRegex else { return [] }
        let matches = rx.matches(in: raw, range: NSRange(raw.startIndex..., in: raw))
        return matches.compactMap { m in
            guard let r = Range(m.range, in: raw) else { return nil }
            let digits = TaskSaveValidator.normalizeCounterDigits(String(raw[r]))
            return TaskSaveValidator.isValidCounter(digits) ? digits : nil
        }
    }

    private static func extractCounterCandidate(from raw: String) -> String? {
        extractAllCounterNumbers(from: stripDatesAndIps(raw)).first
    }

    private static func extractSerialCandidate(from raw: String) -> String? {
        let up = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .uppercased()
            .replacingOccurrences(of: "О", with: "0")
        guard up.count >= 6, let rx = serialCandidateRegex else { return nil }
        for m in rx.matches(in: up, range: NSRange(up.startIndex..., in: up)) {
            guard let r = Range(m.range, in: up) else { continue }
            let sn = EquipmentScanParser.normalizePrinterSerial(String(up[r]))
            let hasDigit = sn.contains(where: { $0.isASCII && $0.isNumber })
            let hasLetter = sn.contains(where: { $0.isASCII && $0.isLetter })
            if sn.count >= 7 && sn.count <= 20 && hasDigit && hasLetter && !EquipmentScanParser.isNonSerialLabelCode(sn, fullLine: raw) {
                return sn
            }
        }
        return nil
    }

    private static func isPureCounterText(_ raw: String) -> Bool {
        let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let rx = pureCounterTextRegex else { return false }
        return rx.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)) != nil
    }

    private static func firstRegexMatchRange(in text: String, regexes: [NSRegularExpression]) -> Range<String.Index>? {
        for rx in regexes {
            if let m = rx.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
               let r = Range(m.range, in: text) {
                return r
            }
        }
        return nil
    }

    private static func normalizeSerialCompare(_ raw: String) -> String {
        raw.uppercased()
            .replacingOccurrences(of: "О", with: "0")
            .replacingOccurrences(of: "O", with: "0")
            .filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    private static func valuesMatch(_ a: String, _ b: String, isSerial: Bool) -> Bool {
        if isSerial {
            return EquipmentScanParser.normalizePrinterSerial(a).caseInsensitiveCompare(EquipmentScanParser.normalizePrinterSerial(b)) == .orderedSame
        }
        return TaskSaveValidator.normalizeCounterDigits(a) == TaskSaveValidator.normalizeCounterDigits(b)
    }

    private static func extractInlinePrefix(text: String, target: String, isSerial: Bool) -> String {
        let nt = isSerial ? text.uppercased().replacingOccurrences(of: "О", with: "0").replacingOccurrences(of: "O", with: "0") : text
        let tg = isSerial ? target.uppercased().replacingOccurrences(of: "О", with: "0").replacingOccurrences(of: "O", with: "0") : target
        guard let r = nt.range(of: tg) else { return "" }
        let dist = nt.distance(from: nt.startIndex, to: r.lowerBound)
        guard dist > 1, dist <= text.count else { return "" }
        let cut = text.index(text.startIndex, offsetBy: dist)
        return cleanAnchorLabel(String(text[..<cut]))
    }

    private static func extractLabelPart(_ line: String) -> String {
        if let idx = line.firstIndex(where: { $0 == ":" || $0 == "=" }) {
            return cleanAnchorLabel(String(line[..<idx]))
        }
        return cleanAnchorLabel(line)
    }

    private static func cleanAnchorLabel(_ raw: String) -> String {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while let last = s.last, last == ":" || last == "=" || last == "-" {
            s.removeLast()
        }
        let collapsed = s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        return String(collapsed.prefix(90))
    }

    private static func isUsableLabelText(_ text: String) -> Bool {
        let clean = cleanAnchorLabel(text)
        return clean.count >= 2 && clean.count <= 90 && clean.contains(where: { $0.isLetter })
    }
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
