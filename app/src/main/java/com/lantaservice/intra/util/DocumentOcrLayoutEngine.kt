package com.lantaservice.intra.util

import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.TaskSaveValidator
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

data class NormalizedOcrBox(
    val text: String,
    val x: Float,
    val y: Float,
    val w: Float,
    val h: Float
) {
    val right: Float get() = (x + w).coerceAtMost(1f)
    val bottom: Float get() = (y + h).coerceAtMost(1f)
    val centerX: Float get() = x + w * 0.5f
    val centerY: Float get() = y + h * 0.5f

    fun toNormalizedRect(): NormalizedRect = NormalizedRect(x, y, right, bottom)
}

data class OcrLayoutTemplate(
    val id: Long = 0L,
    val modelKey: String = "",
    val brandKey: String = "",
    val docType: String = "",
    val fieldType: String = "",
    val anchorLabel: String = "",
    val labelRel: String = "INLINE",
    val bboxX: Float = 0f,
    val bboxY: Float = 0f,
    val bboxW: Float = 0f,
    val bboxH: Float = 0f,
    val confirmCount: Int = 1,
    val matchKind: String = "global"
) {
    val hasValidBbox: Boolean get() = bboxW > 0.004f && bboxH > 0.004f
}

data class LearnedFieldMatch(
    val value: String,
    val anchorLabel: String = "",
    val labelRel: String = "INLINE",
    val bbox: NormalizedRect? = null,
    val source: String = "auto"
)

data class DocumentOcrSnapshot(
    val key: String,
    val docType: PhotoDocumentType,
    val bwCounter: LearnedFieldMatch? = null,
    val colorCounter: LearnedFieldMatch? = null,
    val serialNumber: LearnedFieldMatch? = null,
    val normalizedBoxes: List<NormalizedOcrBox> = emptyList()
)

data class ResolvedPriorityOcr(
    val bwCounter: Pair<PhotoDocumentType, LearnedFieldMatch>? = null,
    val colorCounter: Pair<PhotoDocumentType, LearnedFieldMatch>? = null,
    val serialNumber: Pair<PhotoDocumentType, LearnedFieldMatch>? = null
)

data class OcrLearningItem(
    val docType: String,
    val fieldType: String,
    val value: String,
    val source: String,
    val anchorLabel: String = "",
    val labelRel: String = "INLINE",
    val bbox: NormalizedRect? = null
)

/**
 * Unified priority resolver (TEST_LIST -> CONFIG_LIST -> AVR -> MANUAL),
 * variable-layout spatial/stacked parser, learned template matcher, and reverse-learning helper.
 */
object DocumentOcrLayoutEngine {

    const val FIELD_COUNTER_BW = "COUNTER_BW"
    const val FIELD_COUNTER_COLOR = "COUNTER_COLOR"
    const val FIELD_SERIAL_NUMBER = "SERIAL_NUMBER"

    private val docPriorityOrder = listOf(
        PhotoDocumentType.TEST_LIST,
        PhotoDocumentType.CONFIG_LIST,
        PhotoDocumentType.AVR
    )

    private val colorKeywordRegexes = listOf(
        Regex("(?:total\\s+color|color\\s+total|full\\s*colou?r|colou?r\\s+impressions?|colou?r\\s+pages?|colou?r\\s+prints?|colou?r\\s+cop(?:y|ies)|colou?r\\s+count(?:er)?)", RegexOption.IGNORE_CASE),
        Regex("(?:цветн(?:ая|ые|ой|ых)\\s*(?:печать|страниц|сч[её]тчик|копи|отпечат)|всего\\s*цвет|полн\\.?\\s*цвет|полноцвет|цв\\.?\\s*(?:печать|копи|отпечат|сч[её]тчик|стр))", RegexOption.IGNORE_CASE)
    )

    private val stackedBwHeaderRegex = Regex(
        "^(?:total|total\\s+impressions?|total\\s+pages?|total\\s+count(?:er)?|total\\s+prints?|page\\s+count|engine\\s+cycles?|impressions?|black\\s*&?\\s*white|mono(?:chrome)?|b\\s*/\\s*w|итого|всего|всего\\s+страниц|общий\\s+сч[её]тчик|сч[её]тчик|ч\\s*/\\s*б|монохром)[:.\\s]*$",
        RegexOption.IGNORE_CASE
    )

    private val stackedColorHeaderRegex = Regex(
        "^(?:colou?r|full\\s*colou?r|total\\s+colou?r|colou?r\\s+pages?|colou?r\\s+impressions?|цвет|цветная|цветной|полн\\.?\\s*цвет|цв\\.?|цветн\\.?)[:.\\s]*$",
        RegexOption.IGNORE_CASE
    )

    private val stackedSerialHeaderRegex = Regex(
        "^(?:serial\\s*(?:number|no\\.?|num\\.?|#)?|machine\\s+serial(?:\\s*(?:number|no\\.?|num\\.?|#))?|device\\s+serial(?:\\s*(?:number|no\\.?))?|product\\s+serial(?:\\s*(?:number|no\\.?))?|s\\s*/\\s*n|серийный\\s+номер|сер\\.?\\s*номер|заводской\\s+номер|номер\\s+изделия|номер\\s+устройства)[:.\\s]*$",
        RegexOption.IGNORE_CASE
    )

    private val excludedColorMarkers = listOf(
        "toner", "тонер", "cyan", "magenta", "yellow", "black", "картридж", "cartridge",
        "drum", "барабан", "fuser", "печк", "%", "dpi", "ip ", "ipv4", "mac ", "port"
    )

    private val dateRegex = Regex("\\b\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}\\b|\\b\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}\\b")
    private val timeRegex = Regex("\\b\\d{1,2}:\\d{2}(?::\\d{2})?\\b")
    private val ipRegex = Regex("\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b")
    private val pureDigitsRegex = Regex("^\\d{1,3}(?:[\\s.,]\\d{3})*$|^\\d{1,9}$")
    private val serialTokenRegex = Regex("\\b[A-Z0-9][A-Z0-9-]{5,19}\\b")

    fun docTypeCode(docType: PhotoDocumentType): String = when (docType) {
        PhotoDocumentType.TEST_LIST -> "TEST_LIST"
        PhotoDocumentType.CONFIG_LIST -> "CONFIG_LIST"
        PhotoDocumentType.AVR -> "AVR"
    }

    fun sourceDisplayLabel(docType: PhotoDocumentType): String = when (docType) {
        PhotoDocumentType.TEST_LIST -> "Распознан по тест-листу"
        PhotoDocumentType.CONFIG_LIST -> "Распознан по листу конфигурации"
        PhotoDocumentType.AVR -> "Распознан по АВР"
    }

    fun shortSourceName(docType: PhotoDocumentType): String = when (docType) {
        PhotoDocumentType.TEST_LIST -> "Тест-лист"
        PhotoDocumentType.CONFIG_LIST -> "Лист конфигурации"
        PhotoDocumentType.AVR -> "АВР"
    }

    fun priorityOf(docType: PhotoDocumentType): Int = docPriorityOrder.indexOf(docType).let {
        if (it >= 0) it else docPriorityOrder.size
    }

    /**
     * Resolves B/W counter, Color counter, and Serial Number strictly in order:
     * TEST_LIST (1) -> CONFIG_LIST (2) -> AVR (3).
     * Each field resolves independently so partial hits across documents combine cleanly.
     */
    fun resolvePriorityFields(snapshots: List<DocumentOcrSnapshot>): ResolvedPriorityOcr {
        if (snapshots.isEmpty()) return ResolvedPriorityOcr()
        val ordered = snapshots.sortedBy { priorityOf(it.docType) }
        val bw = ordered.firstNotNullOfOrNull { s ->
            s.bwCounter?.takeIf { TaskSaveValidator.isValidCounter(it.value) }?.let { s.docType to it }
        }
        val color = ordered.firstNotNullOfOrNull { s ->
            s.colorCounter?.takeIf { TaskSaveValidator.isValidCounter(it.value) }?.let { s.docType to it }
        }
        val serial = ordered.firstNotNullOfOrNull { s ->
            s.serialNumber?.takeIf { it.value.isNotBlank() }?.let { s.docType to it }
        }
        return ResolvedPriorityOcr(bwCounter = bw, colorCounter = color, serialNumber = serial)
    }

    fun normalizeBoxes(items: List<OcrBoxLine>, imageWidth: Int, imageHeight: Int): List<NormalizedOcrBox> {
        if (items.isEmpty() || imageWidth <= 0 || imageHeight <= 0) return emptyList()
        val wf = imageWidth.toFloat()
        val hf = imageHeight.toFloat()
        return items.mapNotNull { b ->
            val t = b.text.trim()
            if (t.isEmpty()) return@mapNotNull null
            val x = (b.left / wf).coerceIn(0f, 1f)
            val y = (b.top / hf).coerceIn(0f, 1f)
            val r = (b.right / wf).coerceIn(x, 1f)
            val bt = (b.bottom / hf).coerceIn(y, 1f)
            NormalizedOcrBox(text = t, x = x, y = y, w = (r - x).coerceAtLeast(0.002f), h = (bt - y).coerceAtLeast(0.002f))
        }.take(260)
    }

    fun extractColorCounterFromLines(lines: List<String>, bwTotalHint: Long? = null): LearnedFieldMatch? {
        for (i in lines.indices) {
            val line = lines[i].trim()
            if (line.isEmpty()) continue
            val low = line.lowercase()
            if (excludedColorMarkers.any { low.contains(it) }) continue
            val matchedRegex = colorKeywordRegexes.firstOrNull { it.containsMatchIn(line) } ?: continue
            val m = matchedRegex.find(line) ?: continue
            val tail = line.substring(m.range.last + 1)
            val fromTail = extractCounterCandidateFromText(tail)
            val candidate = fromTail ?: lines.getOrNull(i + 1)?.trim()?.takeIf { isPureCounterText(it) }?.let(::extractCounterCandidateFromText)
            if (candidate != null) {
                val num = candidate.toLongOrNull() ?: continue
                if (bwTotalHint != null && bwTotalHint > 0 && num > bwTotalHint) continue
                return LearnedFieldMatch(
                    value = candidate,
                    anchorLabel = m.value.trim().take(80),
                    labelRel = if (fromTail != null) "INLINE" else "ABOVE",
                    source = "auto"
                )
            }
        }
        return null
    }

    /**
     * Applies learned server templates first (anchor labels + spatial zones for exact/similar printer models),
     * then enhances standard parser results with vertical stacked table/column extraction so variable
     * positions on Test-Lists and Configuration Pages are handled reliably.
     */
    fun extractEnhancedFields(
        normalizedBoxes: List<NormalizedOcrBox>,
        clusteredLines: List<String>,
        baseCounter: CounterParseResult,
        baseCounterBox: NormalizedRect?,
        baseSerial: String?,
        docType: PhotoDocumentType,
        templates: List<OcrLayoutTemplate>
    ): DocumentOcrSnapshot {
        val docCode = docTypeCode(docType)
        val docTemplates = templates.filter { it.docType.equals(docCode, ignoreCase = true) }

        // 1. B/W Counter: learned template -> base parser (HIGH/MEDIUM) -> vertical stacked column
        val tplBw = matchByTemplates(normalizedBoxes, docTemplates.filter { it.fieldType == FIELD_COUNTER_BW }, isSerial = false)
        val baseBwDigits = if (baseCounter.confidence != CounterConfidence.NONE) {
            baseCounter.value?.let(TaskSaveValidator::normalizeCounterDigits)?.takeIf(TaskSaveValidator::isValidCounter)
        } else null
        val baseBwMatch = baseBwDigits?.let { digits ->
            locateValueInBoxes(normalizedBoxes, digits, isSerial = false, fallbackAnchor = extractLabelPart(baseCounter.matchedLine.orEmpty()))
                ?: LearnedFieldMatch(value = digits, anchorLabel = extractLabelPart(baseCounter.matchedLine.orEmpty()), labelRel = "INLINE", bbox = baseCounterBox, source = "auto")
        }
        val stackedBw = if (tplBw == null && baseBwMatch == null) {
            extractStackedCounter(normalizedBoxes, stackedBwHeaderRegex)
        } else null
        val finalBw = when {
            baseCounter.confidence == CounterConfidence.HIGH && baseBwMatch != null -> baseBwMatch
            tplBw != null -> tplBw
            baseBwMatch != null -> baseBwMatch
            else -> stackedBw
        }

        // 2. Color Counter: learned template -> keyword parser -> vertical stacked column
        val bwTotalNum = finalBw?.value?.toLongOrNull()
        val tplColor = matchByTemplates(normalizedBoxes, docTemplates.filter { it.fieldType == FIELD_COUNTER_COLOR }, isSerial = false)
            ?.takeIf { bwTotalNum == null || (it.value.toLongOrNull() ?: 0L) <= bwTotalNum }
        val lineColor = extractColorCounterFromLines(clusteredLines, bwTotalNum)?.let { m ->
            locateValueInBoxes(normalizedBoxes, m.value, isSerial = false, fallbackAnchor = m.anchorLabel) ?: m
        }
        val stackedColor = if (tplColor == null && lineColor == null) {
            extractStackedCounter(normalizedBoxes, stackedColorHeaderRegex)
                ?.takeIf { bwTotalNum == null || (it.value.toLongOrNull() ?: 0L) <= bwTotalNum }
        } else null
        val finalColor = tplColor ?: lineColor ?: stackedColor

        // 3. Serial Number: learned template -> base parser -> vertical stacked header-above-value
        val tplSerial = matchByTemplates(normalizedBoxes, docTemplates.filter { it.fieldType == FIELD_SERIAL_NUMBER }, isSerial = true)
        val baseSerialClean = baseSerial?.trim()?.takeIf { it.isNotBlank() }?.let(EquipmentScanParser::normalizePrinterSerial)
        val baseSerialMatch = baseSerialClean?.let { sn ->
            locateValueInBoxes(normalizedBoxes, sn, isSerial = true)
                ?: LearnedFieldMatch(value = sn, source = "auto")
        }
        val stackedSerial = if (tplSerial == null && baseSerialMatch == null) {
            extractStackedSerial(normalizedBoxes)
        } else null
        val finalSerial = tplSerial ?: baseSerialMatch ?: stackedSerial

        return DocumentOcrSnapshot(
            key = "",
            docType = docType,
            bwCounter = finalBw,
            colorCounter = finalColor,
            serialNumber = finalSerial,
            normalizedBoxes = normalizedBoxes
        )
    }

    /**
     * Reverse-locates a confirmed final value (auto-detected OR manually typed by engineer) inside a sheet's
     * normalized OCR boxes, extracts its normalized coordinates and closest anchor label (LEFT / ABOVE / INLINE),
     * so we can persist the learned layout to the corporate database.
     */
    fun locateValueInBoxes(
        boxes: List<NormalizedOcrBox>,
        targetValue: String,
        isSerial: Boolean,
        fallbackAnchor: String = ""
    ): LearnedFieldMatch? {
        if (boxes.isEmpty()) return null
        val cleanTarget = if (isSerial) {
            EquipmentScanParser.normalizePrinterSerial(targetValue)
        } else {
            TaskSaveValidator.normalizeCounterDigits(targetValue)
        }
        if (cleanTarget.isBlank()) return null

        val matchedBox = boxes.firstOrNull { box ->
            if (isSerial) {
                val normBox = box.text.uppercase().replace('О', '0').replace('O', '0').replace("[^A-Z0-9]".toRegex(), "")
                val normTgt = cleanTarget.uppercase().replace('О', '0').replace('O', '0').replace("[^A-Z0-9]".toRegex(), "")
                normTgt.length >= 6 && normBox.contains(normTgt)
            } else {
                val digitsOnly = box.text.replace(dateRegex, " ").replace(ipRegex, " ")
                val tokens = Regex("\\d(?:[\\s.,]?\\d){0,8}").findAll(digitsOnly)
                    .map { it.value.replace("\\D+".toRegex(), "") }
                    .toList()
                tokens.any { it == cleanTarget }
            }
        } ?: return null

        // Determine inline prefix label inside the same box first
        val inlinePrefix = extractInlinePrefixBeforeValue(matchedBox.text, cleanTarget, isSerial)
        if (inlinePrefix.length >= 2) {
            return LearnedFieldMatch(
                value = cleanTarget,
                anchorLabel = inlinePrefix.take(90),
                labelRel = "INLINE",
                bbox = matchedBox.toNormalizedRect(),
                source = "auto"
            )
        }

        // Look for nearest label box immediately to the LEFT on the same horizontal band
        val leftNeighbor = boxes
            .filter { it !== matchedBox && isUsableLabelText(it.text) }
            .filter { b ->
                val sameBand = abs(b.centerY - matchedBox.centerY) <= max(matchedBox.h, b.h) * 0.9f
                val isLeft = b.right <= matchedBox.x + 0.03f && (matchedBox.x - b.right) <= 0.42f
                sameBand && isLeft
            }
            .minByOrNull { matchedBox.x - it.right }
        if (leftNeighbor != null) {
            return LearnedFieldMatch(
                value = cleanTarget,
                anchorLabel = cleanAnchorLabel(leftNeighbor.text),
                labelRel = "LEFT",
                bbox = matchedBox.toNormalizedRect(),
                source = "auto"
            )
        }

        // Look for nearest header box directly ABOVE in the same X-column
        val aboveNeighbor = boxes
            .filter { it !== matchedBox && isUsableLabelText(it.text) }
            .filter { b ->
                val gapY = matchedBox.y - b.bottom
                val isAbove = gapY >= -0.01f && gapY <= 0.085f
                val alignedX = abs(b.centerX - matchedBox.centerX) <= max(max(b.w, matchedBox.w), 0.14f)
                isAbove && alignedX
            }
            .minByOrNull { abs(matchedBox.y - it.bottom) + abs(matchedBox.centerX - it.centerX) * 0.5f }
        if (aboveNeighbor != null) {
            return LearnedFieldMatch(
                value = cleanTarget,
                anchorLabel = cleanAnchorLabel(aboveNeighbor.text),
                labelRel = "ABOVE",
                bbox = matchedBox.toNormalizedRect(),
                source = "auto"
            )
        }

        return LearnedFieldMatch(
            value = cleanTarget,
            anchorLabel = cleanAnchorLabel(fallbackAnchor),
            labelRel = if (fallbackAnchor.isNotBlank()) "INLINE" else "ZONE_ONLY",
            bbox = matchedBox.toNormalizedRect(),
            source = "auto"
        )
    }

    /**
     * Builds the list of confirmed OCR layout items to persist in the corporate DB on ticket save.
     * Supports both auto-recognized fields and manually entered/corrected fields matched against OCR boxes.
     */
    fun buildLearningItemsOnSave(
        snapshots: List<DocumentOcrSnapshot>,
        finalBwCounter: String,
        finalColorCounter: String,
        finalSerial: String,
        manualCropRect: NormalizedRect? = null,
        manualCropDocType: PhotoDocumentType? = null
    ): List<OcrLearningItem> {
        val ordered = snapshots.sortedBy { priorityOf(it.docType) }
        val out = mutableListOf<OcrLearningItem>()

        fun processField(fieldType: String, finalVal: String, isSerial: Boolean) {
            val clean = if (isSerial) {
                finalVal.trim().takeIf { it.length >= 6 }?.let(EquipmentScanParser::normalizePrinterSerial)
            } else {
                TaskSaveValidator.normalizeCounterDigits(finalVal).takeIf(TaskSaveValidator::isValidCounter)
            } ?: return

            for (snap in ordered) {
                val existing = when (fieldType) {
                    FIELD_COUNTER_BW -> snap.bwCounter
                    FIELD_COUNTER_COLOR -> snap.colorCounter
                    else -> snap.serialNumber
                }
                if (existing != null && valuesMatch(existing.value, clean, isSerial)) {
                    out += OcrLearningItem(
                        docType = docTypeCode(snap.docType),
                        fieldType = fieldType,
                        value = clean,
                        source = "auto",
                        anchorLabel = existing.anchorLabel,
                        labelRel = existing.labelRel,
                        bbox = existing.bbox
                    )
                    return
                }
                val located = locateValueInBoxes(snap.normalizedBoxes, clean, isSerial = isSerial)
                if (located != null) {
                    out += OcrLearningItem(
                        docType = docTypeCode(snap.docType),
                        fieldType = fieldType,
                        value = clean,
                        source = "manual_matched",
                        anchorLabel = located.anchorLabel,
                        labelRel = located.labelRel,
                        bbox = located.bbox
                    )
                    return
                }
            }

            if (fieldType == FIELD_COUNTER_BW && manualCropRect != null && manualCropDocType != null) {
                out += OcrLearningItem(
                    docType = docTypeCode(manualCropDocType),
                    fieldType = FIELD_COUNTER_BW,
                    value = clean,
                    source = "crop",
                    anchorLabel = "",
                    labelRel = "ZONE_ONLY",
                    bbox = manualCropRect
                )
            }
        }

        processField(FIELD_COUNTER_BW, finalBwCounter, isSerial = false)
        processField(FIELD_COUNTER_COLOR, finalColorCounter, isSerial = false)
        processField(FIELD_SERIAL_NUMBER, finalSerial, isSerial = true)
        return out
    }

    private fun matchByTemplates(
        boxes: List<NormalizedOcrBox>,
        templates: List<OcrLayoutTemplate>,
        isSerial: Boolean
    ): LearnedFieldMatch? {
        if (boxes.isEmpty() || templates.isEmpty()) return null

        // Pass 1: Anchor-label matching across any position on the page (supports Latin-OCR Cyrillic confusables)
        for (tpl in templates) {
            val anchor = tpl.anchorLabel.trim().lowercase()
            if (anchor.length < 2) continue
            val anchorSkel = AvrCounterParser.normalizeCyrillicHeaderSkeleton(anchor)
            val anchorBox = boxes.firstOrNull { box ->
                val low = box.text.lowercase()
                low.contains(anchor) ||
                    AvrCounterParser.normalizeCyrillicHeaderSkeleton(low).contains(anchorSkel)
            } ?: continue

            // Check inline tail inside anchor box
            val boxLow = anchorBox.text.lowercase()
            val idx = boxLow.indexOf(anchor).takeIf { it >= 0 }
                ?: AvrCounterParser.normalizeCyrillicHeaderSkeleton(boxLow).indexOf(anchorSkel)
            val matchLen = if (boxLow.indexOf(anchor) >= 0) anchor.length else anchorSkel.length
            val tail = if (idx >= 0) {
                anchorBox.text.substring((idx + matchLen).coerceAtMost(anchorBox.text.length))
            } else ""
            val inlineVal = if (isSerial) extractSerialCandidateFromText(tail) else extractCounterCandidateFromText(tail)
            if (inlineVal != null) {
                return LearnedFieldMatch(
                    value = inlineVal,
                    anchorLabel = tpl.anchorLabel,
                    labelRel = "INLINE",
                    bbox = anchorBox.toNormalizedRect(),
                    source = "template_anchor"
                )
            }

            // Check right neighbor (preferred when labelRel == LEFT or INLINE)
            val rightCandidate = findRightNeighborValue(boxes, anchorBox, isSerial)
            if (rightCandidate != null && tpl.labelRel != "ABOVE") {
                return LearnedFieldMatch(
                    value = rightCandidate.first,
                    anchorLabel = tpl.anchorLabel,
                    labelRel = "LEFT",
                    bbox = rightCandidate.second.toNormalizedRect(),
                    source = "template_anchor"
                )
            }

            // Check directly below (preferred when labelRel == ABOVE)
            val belowCandidate = findBelowNeighborValue(boxes, anchorBox, isSerial)
            if (belowCandidate != null) {
                return LearnedFieldMatch(
                    value = belowCandidate.first,
                    anchorLabel = tpl.anchorLabel,
                    labelRel = "ABOVE",
                    bbox = belowCandidate.second.toNormalizedRect(),
                    source = "template_anchor"
                )
            }
            if (rightCandidate != null) {
                return LearnedFieldMatch(
                    value = rightCandidate.first,
                    anchorLabel = tpl.anchorLabel,
                    labelRel = "LEFT",
                    bbox = rightCandidate.second.toNormalizedRect(),
                    source = "template_anchor"
                )
            }
        }

        // Pass 2: Spatial zone matching ONLY for exact/similar printer models with saved bbox
        for (tpl in templates) {
            if (!tpl.hasValidBbox) continue
            if (tpl.matchKind != "exact_model" && tpl.matchKind != "similar_model") continue
            val padX = 0.09f
            val padY = 0.06f
            val x1 = (tpl.bboxX - padX).coerceAtLeast(0f)
            val y1 = (tpl.bboxY - padY).coerceAtLeast(0f)
            val x2 = (tpl.bboxX + tpl.bboxW + padX).coerceAtMost(1f)
            val y2 = (tpl.bboxY + tpl.bboxH + padY).coerceAtMost(1f)
            val targetCx = tpl.bboxX + tpl.bboxW * 0.5f
            val targetCy = tpl.bboxY + tpl.bboxH * 0.5f

            val zoneBoxes = boxes
                .filter { it.centerX in x1..x2 && it.centerY in y1..y2 }
                .sortedBy { abs(it.centerX - targetCx) + abs(it.centerY - targetCy) }

            for (zb in zoneBoxes) {
                val cand = if (isSerial) extractSerialCandidateFromText(zb.text) else extractCounterCandidateFromText(zb.text)
                if (cand != null) {
                    return LearnedFieldMatch(
                        value = cand,
                        anchorLabel = tpl.anchorLabel,
                        labelRel = tpl.labelRel,
                        bbox = zb.toNormalizedRect(),
                        source = "template_zone"
                    )
                }
            }
        }
        return null
    }

    private fun extractStackedCounter(boxes: List<NormalizedOcrBox>, headerRegex: Regex): LearnedFieldMatch? {
        for (hdr in boxes) {
            val raw = hdr.text.trim()
            val norm = AvrCounterParser.normalizeCyrillicOcrConfusables(raw)
            val headerNorm = AvrCounterParser.normalizeCyrillicHeaderSkeleton(raw)
            if (!headerRegex.containsMatchIn(raw) &&
                !headerRegex.containsMatchIn(norm) &&
                !headerRegex.containsMatchIn(headerNorm)
            ) continue
            val below = findBelowNeighborValue(boxes, hdr, isSerial = false)
            if (below != null) {
                return LearnedFieldMatch(
                    value = below.first,
                    anchorLabel = cleanAnchorLabel(hdr.text),
                    labelRel = "ABOVE",
                    bbox = below.second.toNormalizedRect(),
                    source = "auto"
                )
            }
        }
        return null
    }

    private fun extractStackedSerial(boxes: List<NormalizedOcrBox>): LearnedFieldMatch? {
        for (hdr in boxes) {
            val raw = hdr.text.trim()
            val norm = AvrCounterParser.normalizeCyrillicOcrConfusables(raw)
            val headerNorm = AvrCounterParser.normalizeCyrillicHeaderSkeleton(raw)
            if (!stackedSerialHeaderRegex.containsMatchIn(raw) &&
                !stackedSerialHeaderRegex.containsMatchIn(norm) &&
                !stackedSerialHeaderRegex.containsMatchIn(headerNorm)
            ) continue
            val right = findRightNeighborValue(boxes, hdr, isSerial = true)
            if (right != null) {
                return LearnedFieldMatch(
                    value = right.first,
                    anchorLabel = cleanAnchorLabel(hdr.text),
                    labelRel = "LEFT",
                    bbox = right.second.toNormalizedRect(),
                    source = "auto"
                )
            }
            val below = findBelowNeighborValue(boxes, hdr, isSerial = true)
            if (below != null) {
                return LearnedFieldMatch(
                    value = below.first,
                    anchorLabel = cleanAnchorLabel(hdr.text),
                    labelRel = "ABOVE",
                    bbox = below.second.toNormalizedRect(),
                    source = "auto"
                )
            }
        }
        return null
    }

    private fun findRightNeighborValue(
        boxes: List<NormalizedOcrBox>,
        anchor: NormalizedOcrBox,
        isSerial: Boolean
    ): Pair<String, NormalizedOcrBox>? {
        val candidates = boxes
            .filter { it !== anchor }
            .filter { b ->
                val sameBand = abs(b.centerY - anchor.centerY) <= max(anchor.h, b.h) * 0.9f
                val isRight = b.x >= anchor.right - 0.02f && (b.x - anchor.right) <= 0.45f
                sameBand && isRight
            }
            .sortedBy { it.x - anchor.right }
        for (b in candidates) {
            val v = if (isSerial) extractSerialCandidateFromText(b.text) else extractCounterCandidateFromText(b.text)
            if (v != null) return v to b
        }
        return null
    }

    private fun findBelowNeighborValue(
        boxes: List<NormalizedOcrBox>,
        anchor: NormalizedOcrBox,
        isSerial: Boolean
    ): Pair<String, NormalizedOcrBox>? {
        val candidates = boxes
            .filter { it !== anchor }
            .filter { b ->
                val gapY = b.y - anchor.bottom
                val isBelow = gapY >= -0.01f && gapY <= 0.085f
                val alignedX = abs(b.centerX - anchor.centerX) <= max(max(anchor.w, b.w), 0.14f)
                isBelow && alignedX
            }
            .sortedBy { abs(it.y - anchor.bottom) + abs(it.centerX - anchor.centerX) * 0.6f }
        for (b in candidates) {
            val v = if (isSerial) extractSerialCandidateFromText(b.text) else extractCounterCandidateFromText(b.text)
            if (v != null) return v to b
        }
        return null
    }

    private fun extractCounterCandidateFromText(raw: String): String? {
        val cleaned = raw
            .replace(dateRegex, " ")
            .replace(timeRegex, " ")
            .replace(ipRegex, " ")
            .replace("%", " ")
            .trim()
        if (cleaned.isEmpty()) return null
        val nums = Regex("\\d(?:[\\s.,]?\\d){0,8}").findAll(cleaned)
            .map { it.value.replace("\\D+".toRegex(), "") }
            .filter { TaskSaveValidator.isValidCounter(it) }
            .toList()
        return nums.firstOrNull()
    }

    private fun extractSerialCandidateFromText(raw: String): String? {
        val cleaned = raw.trim()
        if (cleaned.length < 6) return null
        val upper = cleaned.uppercase().replace('О', '0')
        val hits = serialTokenRegex.findAll(upper)
            .map { EquipmentScanParser.normalizePrinterSerial(it.value) }
            .filter { sn ->
                sn.length in 7..20 &&
                    sn.any { it.isDigit() } &&
                    sn.any { it.isLetter() } &&
                    !EquipmentScanParser.isNonSerialLabelCode(sn)
            }
            .toList()
        return hits.firstOrNull()
    }

    private fun isPureCounterText(raw: String): Boolean = pureDigitsRegex.matches(raw.trim())

    private fun valuesMatch(a: String, b: String, isSerial: Boolean): Boolean {
        return if (isSerial) {
            EquipmentScanParser.normalizePrinterSerial(a).equals(EquipmentScanParser.normalizePrinterSerial(b), ignoreCase = true)
        } else {
            TaskSaveValidator.normalizeCounterDigits(a) == TaskSaveValidator.normalizeCounterDigits(b)
        }
    }

    private fun extractInlinePrefixBeforeValue(text: String, cleanTarget: String, isSerial: Boolean): String {
        val normText = if (isSerial) text.uppercase().replace('О', '0').replace('O', '0') else text
        val normTarget = if (isSerial) cleanTarget.uppercase().replace('О', '0').replace('O', '0') else cleanTarget
        val idx = normText.indexOf(normTarget)
        if (idx <= 1) return ""
        return cleanAnchorLabel(text.substring(0, idx))
    }

    private fun extractLabelPart(line: String): String {
        val cut = line.indexOfAny(charArrayOf(':', '='))
        val raw = if (cut > 1) line.substring(0, cut) else line.replace(Regex("\\d[\\d\\s.,]*$"), "")
        return cleanAnchorLabel(raw)
    }

    private fun cleanAnchorLabel(raw: String): String {
        return raw.replace(Regex("[:=\\-]+$"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(90)
    }

    private fun isUsableLabelText(text: String): Boolean {
        val clean = cleanAnchorLabel(text)
        return clean.length in 2..90 && clean.any { it.isLetter() }
    }
}
