import Foundation

enum IntraCustomFieldsLogic {
    private static let nonPersonWords: Set<String> = [
        "склад", "мед", "банк", "промсвязьбанк", "согаз", "русгидро",
        "оборудование", "аренда", "аренду", "для", "сдачи", "офис",
        "центр", "центральный", "филиал", "отдел", "сервис", "климат",
        "москва", "самара", "краснодар", "хакасия", "екатеринбург",
        "оренбург", "сыктывкар", "ростов", "казань", "новосибирск",
        "пермь", "уфа", "воронеж", "волгоград", "тюмень", "омск",
        "челябинск", "красноярск", "иркутск", "сочи", "тула", "рязань",
        "тверь", "ярославль", "киржач", "нижний", "новгород",
        "петербург", "санкт", "спб", "мск", "рф", "россия",
        "регион", "город", "область", "край", "республика",
        "резерв", "общий", "основной", "транзит", "возврат",
        "брак", "зип", "картридж", "картриджи", "ремонт",
        "подмена", "подменный", "тест", "тестовый", "тестовая"
    ]

    static func normalizeName(_ raw: String?) -> String {
        (raw ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "ё", with: "е")
            .replacingOccurrences(of: "Ё", with: "Е")
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
            .lowercased()
    }

    static func matchesTicketSearch(_ t: TicketItem, query: String) -> Bool {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return true }
        return String(t.id).contains(q) ||
            t.name.lowercased().contains(q) ||
            t.serviceName.lowercased().contains(q) ||
            t.categories.lowercased().contains(q) ||
            t.creatorName.lowercased().contains(q) ||
            t.statusName.lowercased().contains(q) ||
            t.descriptionPreview.lowercased().contains(q) ||
            t.executors.lowercased().contains(q)
    }

    static func computeUnifiedBucketsAndSearch(
        buckets: [TicketTab: [TicketItem]],
        selectedTab: TicketTab,
        searchQuery: String,
        searchScopedToTab: Bool,
        allowedTabs: [TicketTab] = TicketTab.allCases
    ) -> (counts: [TicketTab: Int], selectedTabMatchCount: Int, totalSearchMatches: Int, visible: [TicketItem]) {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let allowedSet = Set(allowedTabs)
        var counts: [TicketTab: Int] = [:]
        var matchedByTab: [TicketTab: [TicketItem]] = [:]

        for tab in TicketTab.allCases {
            guard allowedSet.contains(tab) else {
                matchedByTab[tab] = []
                counts[tab] = 0
                continue
            }
            let list = buckets[tab] ?? []
            let matched = q.isEmpty ? list : list.filter { matchesTicketSearch($0, query: q) }
            matchedByTab[tab] = matched
            counts[tab] = q.isEmpty ? list.count : matched.count
        }

        let effectiveSelectedTab = allowedSet.contains(selectedTab) ? selectedTab : (allowedTabs.first ?? selectedTab)
        let selectedList = matchedByTab[effectiveSelectedTab] ?? []
        if q.isEmpty {
            return (counts, selectedList.count, selectedList.count, selectedList)
        }

        var seen = Set<Int>()
        var allMatched: [TicketItem] = []
        for item in selectedList where seen.insert(item.id).inserted {
            allMatched.append(item)
        }
        for tab in allowedTabs where tab != effectiveSelectedTab {
            for item in (matchedByTab[tab] ?? []) where seen.insert(item.id).inserted {
                allMatched.append(item)
            }
        }
        return (counts, selectedList.count, allMatched.count, searchScopedToTab ? selectedList : allMatched)
    }

    static func resolveTabForFilter(
        filter: TicketFilter,
        currentTabIsDone: Bool,
        observerOpenCount: Int? = nil,
        observerDoneCount: Int? = nil
    ) -> Bool {
        switch filter {
        case .closed:
            return true
        case .requiresDocument:
            return false
        case .all:
            return currentTabIsDone
        case .observer:
            if let open = observerOpenCount, let done = observerDoneCount {
                if currentTabIsDone && done == 0 && open > 0 { return false }
                if !currentTabIsDone && open == 0 && done > 0 { return true }
            }
            return currentTabIsDone
        }
    }

    static func isWithinLast30Days(
        rawDate: String?,
        formattedDate: String? = nil,
        now: Date = Date()
    ) -> Bool {
        let r = (rawDate ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let f = (formattedDate ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if r.isEmpty && f.isEmpty { return true }
        guard let d = IntraDomainLogic.parseApiDate(r) ?? IntraDomainLogic.parseApiDate(f) else {
            return true
        }
        let minDate = now.addingTimeInterval(-30 * 24 * 3600)
        let maxDate = now.addingTimeInterval(24 * 3600)
        return d >= minDate && d <= maxDate
    }

    static func thirtyDaysAgoIsoDate(now: Date = Date()) -> String {
        let target = now.addingTimeInterval(-30 * 24 * 3600)
        let fmt = DateFormatter()
        fmt.locale = Locale(identifier: "en_US_POSIX")
        fmt.dateFormat = "yyyy-MM-dd"
        return fmt.string(from: target)
    }

    static func parseTaskTypeFields(rootJson: [String: Any], preferredTypeId: Int? = nil) -> [TaskTypeFieldDef] {
        let taskTypesArr = (rootJson["TaskTypes"] as? [[String: Any]]) ?? (rootJson["taskTypes"] as? [[String: Any]])
        let taskTypeFromArr: [String: Any]? = {
            guard let arr = taskTypesArr, !arr.isEmpty else { return nil }
            if let pid = preferredTypeId {
                return arr.first(where: { anyToInt($0["Id"]) == pid }) ?? arr.first
            }
            return arr.first
        }()
        let taskType = (rootJson["TaskType"] as? [String: Any])
            ?? (rootJson["taskType"] as? [String: Any])
            ?? taskTypeFromArr
            ?? rootJson
        let rawFields = (taskType["TaskTypeFields"] as? [[String: Any]])
            ?? (taskType["Fields"] as? [[String: Any]])
            ?? (rootJson["TaskTypeFields"] as? [[String: Any]])
            ?? (rootJson["Fields"] as? [[String: Any]])
            ?? (rootJson["Data"] as? [[String: Any]])
            ?? []
        return rawFields.compactMap { obj -> TaskTypeFieldDef? in
            guard let id = anyToInt(obj["Id"]) ?? anyToInt(obj["FieldId"]) ?? anyToInt(obj["TaskTypeFieldId"]) else { return nil }
            let name = (obj["Name"] as? String) ?? (obj["Title"] as? String) ?? (obj["Caption"] as? String) ?? ""
            let fieldTypeId = anyToInt(obj["FieldTypeId"]) ?? 1
            let isRequired = (obj["IsRequired"] as? Bool) ?? false
            let defaultVal = (obj["DefaultValue"] as? String) ?? ""
            let rights = anyToInt(obj["Rights"]) ?? 0
            let rawCombo = (obj["TaskTypeComboBoxes"] as? [[String: Any]])
                ?? (obj["ComboBoxes"] as? [[String: Any]])
                ?? (obj["Options"] as? [[String: Any]])
                ?? []
            let opts = rawCombo.compactMap { c -> TaskTypeComboBoxOption? in
                guard let oid = anyToInt(c["Id"]) else { return nil }
                let rawName = (c["Name"] as? String) ?? (c["Text"] as? String) ?? (c["Title"] as? String) ?? ""
                let oName = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !oName.isEmpty else { return nil }
                return TaskTypeComboBoxOption(
                    id: oid,
                    name: oName,
                    parentId: anyToInt(c["ParentId"]),
                    path: (c["Path"] as? String) ?? ""
                )
            }
            return TaskTypeFieldDef(
                id: id,
                name: name,
                fieldTypeId: fieldTypeId,
                isRequired: isRequired,
                defaultValue: defaultVal,
                rights: rights,
                options: opts
            )
        }
    }

    static func needsTaskTypeOptionsFetch(_ defs: [TaskTypeFieldDef]) -> Bool {
        if defs.isEmpty { return true }
        return defs.contains { def in
            let n = normalizeName(def.name)
            return def.options.isEmpty && (
                def.fieldTypeId == 5 ||
                n.contains("инженер отс") ||
                n.contains("юридическ")
            )
        }
    }

    static func mergeTaskTypeFields(primary: [TaskTypeFieldDef], secondary: [TaskTypeFieldDef]) -> [TaskTypeFieldDef] {
        if primary.isEmpty { return secondary }
        if secondary.isEmpty { return primary }
        var order: [Int] = []
        var byId: [Int: TaskTypeFieldDef] = [:]
        for p in primary {
            order.append(p.id)
            byId[p.id] = p
        }
        for s in secondary {
            if let prev = byId[s.id] {
                byId[s.id] = TaskTypeFieldDef(
                    id: prev.id,
                    name: prev.name.isEmpty ? s.name : prev.name,
                    fieldTypeId: prev.fieldTypeId,
                    isRequired: prev.isRequired,
                    defaultValue: prev.defaultValue.isEmpty ? s.defaultValue : prev.defaultValue,
                    rights: prev.rights,
                    options: prev.options.isEmpty ? s.options : prev.options
                )
            } else {
                order.append(s.id)
                byId[s.id] = s
            }
        }
        return order.compactMap { byId[$0] }
    }

    private static func stripCdata(_ raw: String) -> String {
        if let rx = try? NSRegularExpression(pattern: "^\\s*<!\\[CDATA\\[([\\s\\S]*?)]]>", options: []),
           let m = rx.firstMatch(in: raw, range: NSRange(raw.startIndex..., in: raw)) {
            return (raw as NSString).substring(with: m.range(at: 1))
        }
        return raw
    }

    private static func extractValueTextFromAny(_ v: Any?) -> String? {
        guard let v, !(v is NSNull) else { return nil }
        if let dict = v as? [String: Any] {
            for key in ["DisplayValue", "Name", "Text", "Title", "Caption", "StringValue", "Value"] {
                if let s = dict[key] as? String {
                    let clean = s.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !clean.isEmpty && clean.lowercased() != "null" { return clean }
                } else if let n = dict[key] as? NSNumber {
                    return n.stringValue
                }
            }
            if let oid = anyToInt(dict["Id"]) { return String(oid) }
            return nil
        }
        if let arr = v as? [Any] {
            let parts = arr.compactMap { extractValueTextFromAny($0) }
            return parts.isEmpty ? nil : parts.joined(separator: ", ")
        }
        let s = String(describing: v).trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty || s.lowercased() == "<null>" || s.lowercased() == "null" { return nil }
        return s
    }

    static func extractCustomFieldValues(rootJson: [String: Any]) -> [Int: String] {
        let taskObj = (rootJson["Task"] as? [String: Any]) ?? rootJson
        var result: [Int: String] = [:]

        if let dataXml = taskObj["Data"] as? String, !dataXml.isEmpty {
            let nsXml = dataXml as NSString
            let fullRange = NSRange(dataXml.startIndex..., in: dataXml)
            if let tokenRx = try? NSRegularExpression(pattern: "<field\\b([^>]*)/>|<field\\b([^>]*)>([\\s\\S]*?)</field>", options: .caseInsensitive),
               let idRx = try? NSRegularExpression(pattern: "\\bid=[\"'](\\d+)[\"']", options: .caseInsensitive),
               let attrRx = try? NSRegularExpression(pattern: "\\b(?:displayvalue|value|text|name)=[\"']([^\"']+)[\"']", options: .caseInsensitive) {
                for m in tokenRx.matches(in: dataXml, range: fullRange) {
                    if m.range(at: 1).location != NSNotFound {
                        let attrs = nsXml.substring(with: m.range(at: 1))
                        let attrNS = attrs as NSString
                        let attrRange = NSRange(attrs.startIndex..., in: attrs)
                        if let im = idRx.firstMatch(in: attrs, range: attrRange),
                           let fid = Int(attrNS.substring(with: im.range(at: 1))),
                           let vm = attrRx.firstMatch(in: attrs, range: attrRange) {
                            let clean = decodeBasicXml(attrNS.substring(with: vm.range(at: 1))).trimmingCharacters(in: .whitespacesAndNewlines)
                            if !clean.isEmpty { result[fid] = clean }
                        }
                    } else if m.range(at: 2).location != NSNotFound && m.range(at: 3).location != NSNotFound {
                        let attrs = nsXml.substring(with: m.range(at: 2))
                        let attrNS = attrs as NSString
                        let attrRange = NSRange(attrs.startIndex..., in: attrs)
                        if let im = idRx.firstMatch(in: attrs, range: attrRange),
                           let fid = Int(attrNS.substring(with: im.range(at: 1))) {
                            let body = nsXml.substring(with: m.range(at: 3))
                            let clean = decodeBasicXml(stripCdata(body)).trimmingCharacters(in: .whitespacesAndNewlines)
                            if !clean.isEmpty { result[fid] = clean }
                        }
                    }
                }
            }
            if let directRx = try? NSRegularExpression(pattern: "<Field(\\d+)\\b[^>/]*>([\\s\\S]*?)</Field\\1>", options: .caseInsensitive) {
                for m in directRx.matches(in: dataXml, range: fullRange) {
                    if let fid = Int(nsXml.substring(with: m.range(at: 1))), result[fid] == nil {
                        let clean = decodeBasicXml(stripCdata(nsXml.substring(with: m.range(at: 2)))).trimmingCharacters(in: .whitespacesAndNewlines)
                        if !clean.isEmpty { result[fid] = clean }
                    }
                }
            }
        }

        if let rx = try? NSRegularExpression(pattern: "^Field(\\d+)$", options: .caseInsensitive) {
            for (k, v) in taskObj {
                if let m = rx.firstMatch(in: k, range: NSRange(k.startIndex..., in: k)),
                   let fid = Int((k as NSString).substring(with: m.range(at: 1))),
                   let text = extractValueTextFromAny(v) {
                    result[fid] = text
                }
            }
        }

        for arrKey in ["FieldValues", "CustomFields", "Attributes", "Fields", "TaskTypeFieldsData"] {
            guard let arr = taskObj[arrKey] as? [[String: Any]] else { continue }
            for item in arr {
                guard let fid = anyToInt(item["Id"]) ?? anyToInt(item["FieldId"]) ?? anyToInt(item["TaskTypeFieldId"]),
                      result[fid] == nil else { continue }
                let candidate = item["Value"] ?? item["StringValue"] ?? item["DisplayValue"] ?? item["Text"] ?? item["Name"]
                if let text = extractValueTextFromAny(candidate) {
                    result[fid] = text
                }
            }
        }
        return result
    }

    static func extractCustomFieldDisplayOverrides(rootJson: [String: Any]) -> [Int: String] {
        let taskObj = (rootJson["Task"] as? [String: Any]) ?? rootJson
        var result: [Int: String] = [:]
        let dispRx = try? NSRegularExpression(pattern: "^Field(\\d+)(?:Name|Text|Display|DisplayValue|Title)$", options: .caseInsensitive)
        let baseRx = try? NSRegularExpression(pattern: "^Field(\\d+)$", options: .caseInsensitive)

        for (k, v) in taskObj {
            if v is NSNull { continue }
            if let dispRx,
               let m = dispRx.firstMatch(in: k, range: NSRange(k.startIndex..., in: k)),
               let fid = Int((k as NSString).substring(with: m.range(at: 1))),
               let text = extractValueTextFromAny(v) {
                result[fid] = text
                continue
            }
            if let baseRx,
               let m = baseRx.firstMatch(in: k, range: NSRange(k.startIndex..., in: k)),
               let fid = Int((k as NSString).substring(with: m.range(at: 1))),
               (v is [String: Any] || v is [Any]),
               let text = extractValueTextFromAny(v) {
                result[fid] = text
            }
        }

        for arrKey in ["FieldValues", "CustomFields", "Attributes", "Fields", "TaskTypeFieldsData"] {
            guard let arr = taskObj[arrKey] as? [[String: Any]] else { continue }
            for item in arr {
                guard let fid = anyToInt(item["Id"]) ?? anyToInt(item["FieldId"]) ?? anyToInt(item["TaskTypeFieldId"]),
                      result[fid] == nil else { continue }
                for dk in ["DisplayValue", "Name", "Text", "Title"] {
                    if let s = item[dk] as? String {
                        let clean = s.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !clean.isEmpty {
                            result[fid] = clean
                            break
                        }
                    }
                }
            }
        }
        return result
    }

    private static func cleanDisplayHtml(_ raw: String) -> String {
        var text = decodeBasicXml(raw)
            .replacingOccurrences(of: "&nbsp;", with: " ", options: .caseInsensitive)
            .replacingOccurrences(of: "\u{00A0}", with: " ")
        let breakPatterns = ["<br\\s*/?>", "</p>", "</div>", "</li>"]
        for pat in breakPatterns {
            if let rx = try? NSRegularExpression(pattern: pat, options: .caseInsensitive) {
                text = rx.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: "\n")
            }
        }
        if let tagRx = try? NSRegularExpression(pattern: "<[^>]+>", options: []) {
            text = tagRx.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: "")
        }
        if let spRx = try? NSRegularExpression(pattern: "[ \\t]+", options: []) {
            text = spRx.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: " ")
        }
        if let nlRx = try? NSRegularExpression(pattern: "\\n{3,}", options: []) {
            text = nlRx.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: "\n\n")
        }
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func resolveInfoDisplayText(
        fieldDef: TaskTypeFieldDef?,
        fieldValues: [Int: String],
        displayOverrides: [Int: String]
    ) -> String {
        guard let def = fieldDef else { return "" }
        if let ov = displayOverrides[def.id]?.trimmingCharacters(in: .whitespacesAndNewlines), !ov.isEmpty {
            return cleanDisplayHtml(ov)
        }
        let rawVal = (fieldValues[def.id] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let effective = rawVal.isEmpty ? def.defaultValue.trimmingCharacters(in: .whitespacesAndNewlines) : rawVal
        if effective.isEmpty { return "" }

        if !def.options.isEmpty {
            let tokens = effective
                .components(separatedBy: CharacterSet(charactersIn: ",;"))
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
            if !tokens.isEmpty && tokens.allSatisfy({ Int($0) != nil }) {
                let resolved = tokens.compactMap { tok -> String? in
                    guard let oid = Int(tok) else { return nil }
                    return def.options.first(where: { $0.id == oid })?.name
                }
                if !resolved.isEmpty {
                    return resolved.joined(separator: ", ")
                }
            }
        }
        return cleanDisplayHtml(effective)
    }

    static func resolveCustomFieldsMeta(
        typeId: Int?,
        serviceId: Int?,
        typeName: String?,
        fieldDefs: [TaskTypeFieldDef],
        fieldValues: [Int: String],
        displayOverrides: [Int: String] = [:],
        fallbackCompanyName: String = "",
        fallbackAddress: String = "",
        fallbackDeviceModel: String = "",
        fallbackDeviceSerial: String = "",
        fallbackWhatToDo: String = "",
        fallbackContactName: String = "",
        fallbackContactPhone: String = ""
    ) -> TicketCustomFieldsMeta {
        let warehouseField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "инженер отс" || n.contains("инженер отс")
        } ?? fieldDefs.first {
            $0.fieldTypeId == 5 && normalizeName($0.name).contains("склад")
        }

        let partField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n.contains("парт-номер") || n.contains("партномер") || n.contains("артикул")
        }

        let utField = fieldDefs.first { f in
            if f.id == warehouseField?.id { return false }
            let n = normalizeName(f.name)
            if n.contains("статус") { return false }
            return n == "ут" || n.hasPrefix("ут ") || n.hasSuffix(" ут") ||
                n.contains("код ут") || n.contains("номер ут") || n.contains("(ут)")
        }

        let qtyField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n.contains("количество") || n.contains("кол-во") || n.contains("кол.")
        }

        let combinedField = fieldDefs.first {
            normalizeName($0.name).contains("товары")
        }

        func isCounterCandidate(_ f: TaskTypeFieldDef) -> Bool {
            let n = normalizeName(f.name)
            if n.contains("дата") || n.contains("время") || n.contains("фото") || n.contains("комментар") {
                return false
            }
            return n.contains("счётчик") || n.contains("счетчик") || n.contains("counter") ||
                n.contains("пробег") || n.contains("отпечат") || n.contains("копий")
        }
        let colorCounterField = fieldDefs.first { f in
            guard isCounterCandidate(f) else { return false }
            let n = normalizeName(f.name)
            return n.contains("цвет") || n.contains("color")
        }
        let bwCounterField = fieldDefs.first { f in
            guard isCounterCandidate(f) else { return false }
            if let cc = colorCounterField, f.id == cc.id { return false }
            let n = normalizeName(f.name)
            return n.contains("ч/б") || n.contains("чб") || n.contains("черно") || n.contains("чёрно") || n.contains("моно")
        } ?? fieldDefs.first { f in
            isCounterCandidate(f) && f.id != colorCounterField?.id
        }

        let clientField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "юридические лица" || n.contains("юридические лица") || n.contains("юридическое лицо") || n.contains("юр. лицо") || n.contains("юр лицо")
        } ?? fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "клиент" || n == "контрагент" || n == "организация" || n == "заказчик" || n.contains("наименование организации") || n.contains("название организации")
        }
        let addressField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "полный адрес" || n.contains("полный адрес")
        } ?? fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "адрес" || n.contains("адрес объекта") || n.contains("адрес клиента") || n.contains("адрес установки") || n.contains("фактический адрес")
        }
        let modelField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "модель аппарата" || n.contains("модель аппарата")
        } ?? fieldDefs.first {
            let n = normalizeName($0.name)
            return n.contains("модель оборудования") || n.contains("модель устройства") || n == "модель" || n == "оборудование" || n == "аппарат"
        }
        let serialField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "серийный номер (важно)" || n.contains("серийный номер (важно)")
        } ?? fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "серийный номер" || n.contains("серийный номер") || n.contains("серийный №") || n == "s/n" || n == "с/н" || n.contains("серийник")
        }
        let whatToDoField = fieldDefs.first {
            let n = normalizeName($0.name)
            return n == "итог исследования проблемы" || n.contains("итог исследования проблемы")
        } ?? fieldDefs.first {
            let n = normalizeName($0.name)
            return n.contains("итог исследования") || n.contains("суть проблемы") || n == "что сделать"
        }
        let contactNameField = fieldDefs.first {
            let n = normalizeName($0.name)
            return !n.contains("инженер") && !n.contains("исполнитель") &&
                (n == "фио" || n.contains("фио контакт") || n.contains("фио заявит") || n.contains("фио клиент") || n == "контактное лицо" || n.contains("контактное лицо"))
        }
        let contactPhoneField = fieldDefs.first {
            let n = normalizeName($0.name)
            return !n.contains("инженер") && !n.contains("исполнитель") &&
                (n == "номер телефона" || n.contains("номер телефона") || n.contains("телефон контакт") || n.contains("контактный телефон") || n.contains("телефон заявит") || n == "телефон")
        }

        func pickWithFallback(_ primary: String, _ fallback: String) -> String {
            let p = primary.trimmingCharacters(in: .whitespacesAndNewlines)
            return p.isEmpty ? fallback.trimmingCharacters(in: .whitespacesAndNewlines) : p
        }

        let initialBw: String = {
            guard let f = bwCounterField, let raw = fieldValues[f.id] else { return "" }
            let norm = TaskSaveValidator.normalizeCounterDigits(raw)
            return TaskSaveValidator.isValidCounter(norm) ? norm : ""
        }()
        let initialColor: String = {
            guard let f = colorCounterField, let raw = fieldValues[f.id] else { return "" }
            let norm = TaskSaveValidator.normalizeCounterDigits(raw)
            return TaskSaveValidator.isValidCounter(norm) ? norm : ""
        }()

        return TicketCustomFieldsMeta(
            typeId: typeId,
            serviceId: serviceId,
            typeName: typeName ?? "",
            partNumberField: partField,
            utField: utField,
            quantityField: qtyField,
            combinedItemsField: combinedField,
            warehouseField: warehouseField,
            bwCounterField: bwCounterField,
            colorCounterField: colorCounterField,
            initialFieldValues: fieldValues,
            initialBwCounter: initialBw,
            initialColorCounter: initialColor,
            clientName: pickWithFallback(resolveInfoDisplayText(fieldDef: clientField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackCompanyName),
            fullAddress: pickWithFallback(resolveInfoDisplayText(fieldDef: addressField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackAddress),
            deviceModel: pickWithFallback(resolveInfoDisplayText(fieldDef: modelField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackDeviceModel),
            deviceSerial: pickWithFallback(resolveInfoDisplayText(fieldDef: serialField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackDeviceSerial),
            whatToDo: pickWithFallback(resolveInfoDisplayText(fieldDef: whatToDoField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackWhatToDo),
            contactName: pickWithFallback(resolveInfoDisplayText(fieldDef: contactNameField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackContactName),
            contactPhone: pickWithFallback(resolveInfoDisplayText(fieldDef: contactPhoneField, fieldValues: fieldValues, displayOverrides: displayOverrides), fallbackContactPhone)
        )
    }

    static func parsePartRowsFromFields(meta: TicketCustomFieldsMeta) -> [TicketPartItemRow] {
        func splitRaw(_ raw: String?) -> [String] {
            let t = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if t.isEmpty { return [] }
            let sep: Character = t.contains("\n") ? "\n" : ";"
            return t.split(separator: sep, omittingEmptySubsequences: false)
                .map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }
        }
        let pList = meta.partNumberField.map { splitRaw(meta.initialFieldValues[$0.id]) } ?? []
        let uList = meta.utField.map { splitRaw(meta.initialFieldValues[$0.id]) } ?? []
        let qList = meta.quantityField.map { splitRaw(meta.initialFieldValues[$0.id]) } ?? []
        let count = max(pList.count, max(uList.count, qList.count))
        if count == 0 {
            return [TicketPartItemRow()]
        }
        return (0..<count).map { idx in
            TicketPartItemRow(
                partNumber: idx < pList.count ? pList[idx] : "",
                ut: idx < uList.count ? uList[idx] : "",
                quantity: idx < qList.count ? qList[idx] : ""
            )
        }
    }

    static func extractEngineerNameParts(_ displayName: String?) -> (String, String)? {
        let cleaned = (displayName ?? "")
            .replacingOccurrences(of: "ё", with: "е")
            .replacingOccurrences(of: "Ё", with: "Е")
            .replacingOccurrences(of: "[^А-Яа-яA-Za-z\\s-]", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let tokens = cleaned.components(separatedBy: .whitespacesAndNewlines).filter { $0.count >= 2 }
        guard tokens.count >= 2 else { return nil }
        return (tokens[0].lowercased(), tokens[1].lowercased())
    }

    static func matchesEngineerWarehouse(_ warehouseName: String, engineerDisplayName: String?) -> Bool {
        guard let parts = extractEngineerNameParts(engineerDisplayName) else { return false }
        let norm = warehouseName
            .replacingOccurrences(of: "ё", with: "е")
            .replacingOccurrences(of: "Ё", with: "Е")
            .lowercased()
        let tokens = Set(norm.components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty })
        return tokens.contains(parts.0) && tokens.contains(parts.1)
    }

    static func hasPersonFullNamePrefix(_ warehouseName: String) -> Bool {
        var prefix = warehouseName.trimmingCharacters(in: .whitespacesAndNewlines)
        if let idx = prefix.firstIndex(of: "(") {
            prefix = String(prefix[..<idx])
        }
        if let range = prefix.range(of: " - ") {
            prefix = String(prefix[..<range.lowerBound])
        }
        if let idx = prefix.firstIndex(of: ",") {
            prefix = String(prefix[..<idx])
        }
        prefix = prefix.replacingOccurrences(of: "\\s+УТ\\d+.*$", with: "", options: [.regularExpression, .caseInsensitive])
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if prefix.isEmpty || prefix.contains("-") { return false }
        let tokens = prefix.components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }
        guard (2...3).contains(tokens.count) else { return false }
        guard let titleRx = try? NSRegularExpression(pattern: "^[А-ЯЁ][а-яё]{1,}$") else { return false }
        for tok in tokens {
            let range = NSRange(tok.startIndex..., in: tok)
            if titleRx.firstMatch(in: tok, range: range) == nil {
                return false
            }
            let normTok = tok.replacingOccurrences(of: "ё", with: "е").replacingOccurrences(of: "Ё", with: "Е").lowercased()
            if nonPersonWords.contains(normTok) {
                return false
            }
        }
        return true
    }

    static func resolveWarehouseSelection(
        warehouseField: TaskTypeFieldDef?,
        currentRawValue: String?,
        engineerDisplayName: String?,
        otherWarehouse: Bool,
        previousSelection: TaskTypeComboBoxOption? = nil,
        manualOverride: Bool = false
    ) -> WarehouseSelectionState {
        let allOptions = warehouseField?.options ?? []
        if allOptions.isEmpty { return WarehouseSelectionState() }

        let personalMatches = allOptions.filter { matchesEngineerWarehouse($0.name, engineerDisplayName: engineerDisplayName) }
        let generalOptions = allOptions.filter { !hasPersonFullNamePrefix($0.name) }

        let effectiveRaw = (currentRawValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let savedMatch: TaskTypeComboBoxOption? = effectiveRaw.isEmpty ? nil : allOptions.first {
            String($0.id) == effectiveRaw || $0.name.caseInsensitiveCompare(effectiveRaw) == .orderedSame
        }

        let baseFiltered = !personalMatches.isEmpty ? personalMatches : (generalOptions.isEmpty ? allOptions : generalOptions)
        let needUnlock = otherWarehouse || (savedMatch != nil && !baseFiltered.contains(where: { $0.id == savedMatch?.id }))
        let visibleOptions = needUnlock ? allOptions : baseFiltered

        let selected: TaskTypeComboBoxOption?
        var autoSelected = false
        if manualOverride, let prev = previousSelection {
            selected = allOptions.first { $0.id == prev.id } ?? prev
        } else if manualOverride {
            selected = nil
        } else if let saved = savedMatch {
            selected = saved
        } else if !needUnlock && personalMatches.count == 1 {
            selected = personalMatches[0]
            autoSelected = true
        } else {
            selected = nil
        }

        return WarehouseSelectionState(
            visibleOptions: visibleOptions,
            selectedOption: selected,
            autoSelected: autoSelected,
            usingGeneralFallback: personalMatches.isEmpty && !needUnlock,
            shouldEnableOtherWarehouse: needUnlock
        )
    }

    static func buildCustomFieldsUpdatePayload(
        meta: TicketCustomFieldsMeta,
        partRows: [TicketPartItemRow],
        warehouseOption: TaskTypeComboBoxOption?,
        includeWarehouse: Bool,
        counterValue: String = "",
        colorCounterValue: String = ""
    ) -> CustomFieldsPayloadResult {
        var fieldMap: [String: String] = [:]
        var nameFallbacks: [String: String] = [:]
        var numericKeys: Set<String> = []
        var commentLines: [String] = []
        var humanLines: [String] = []

        let nonEmptyRows = partRows.filter { $0.isCompleteRow }
        if !nonEmptyRows.isEmpty {
            let pVals = nonEmptyRows.map { $0.partNumber.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            let uVals = nonEmptyRows.map { $0.ut.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            let qVals = nonEmptyRows.map { $0.quantity.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }

            func join(_ field: TaskTypeFieldDef, _ values: [String], sumIfNum: Bool = false) -> String {
                if sumIfNum && field.fieldTypeId == 2 {
                    let s = values.compactMap(Int.init).reduce(0, +)
                    return s > 0 ? String(s) : (values.first ?? "")
                }
                return values.joined(separator: field.fieldTypeId == 7 ? "\n" : "; ")
            }

            if !pVals.isEmpty, let pf = meta.partNumberField {
                fieldMap["Field\(pf.id)"] = join(pf, pVals)
            }
            if !uVals.isEmpty, let uf = meta.utField {
                fieldMap["Field\(uf.id)"] = join(uf, uVals)
            }
            if !qVals.isEmpty, let qf = meta.quantityField {
                let qKey = "Field\(qf.id)"
                fieldMap[qKey] = join(qf, qVals, sumIfNum: true)
                if qf.fieldTypeId == 2 { numericKeys.insert(qKey) }
            }
            if let cf = meta.combinedItemsField {
                let text = nonEmptyRows.compactMap { row -> String? in
                    var segs: [String] = []
                    let p = row.partNumber.trimmingCharacters(in: .whitespacesAndNewlines)
                    let u = row.ut.trimmingCharacters(in: .whitespacesAndNewlines)
                    let q = row.quantity.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !p.isEmpty { segs.append("Артикул: \(p)") }
                    if !u.isEmpty { segs.append("УТ: \(u)") }
                    if !q.isEmpty { segs.append("Кол-во: \(q)") }
                    return segs.isEmpty ? nil : segs.joined(separator: " | ")
                }.joined(separator: "\n")
                if !text.isEmpty { fieldMap["Field\(cf.id)"] = text }
            }

            let lines = nonEmptyRows.enumerated().map { idx, row in
                var segs: [String] = []
                let p = row.partNumber.trimmingCharacters(in: .whitespacesAndNewlines)
                let u = row.ut.trimmingCharacters(in: .whitespacesAndNewlines)
                let q = row.quantity.trimmingCharacters(in: .whitespacesAndNewlines)
                if !p.isEmpty { segs.append("Парт-номер: \(p)") }
                if !u.isEmpty { segs.append("УТ: \(u)") }
                if !q.isEmpty { segs.append("Кол-во: \(q)") }
                return "\(idx + 1). \(segs.joined(separator: ", "))"
            }
            let itemsBlock = "Товары заявки:\n\(lines.joined(separator: "\n"))"
            humanLines.append(itemsBlock)
            if meta.partNumberField == nil || meta.utField == nil || meta.quantityField == nil {
                commentLines.append(itemsBlock)
            }
        }

        let cleanBw = TaskSaveValidator.normalizeCounterDigits(counterValue)
        let cleanColor = TaskSaveValidator.normalizeCounterDigits(colorCounterValue)
        if !cleanBw.isEmpty, let bf = meta.bwCounterField {
            let key = "Field\(bf.id)"
            fieldMap[key] = cleanBw
            if bf.fieldTypeId == 2 { numericKeys.insert(key) }
        }
        if !cleanColor.isEmpty, let cf = meta.colorCounterField {
            let key = "Field\(cf.id)"
            fieldMap[key] = cleanColor
            if cf.fieldTypeId == 2 { numericKeys.insert(key) }
        }

        if includeWarehouse, let opt = warehouseOption {
            let whLine = "Склад (Инженер ОТС): \(opt.name)"
            humanLines.append(whLine)
            if let wf = meta.warehouseField {
                let key = "Field\(wf.id)"
                fieldMap[key] = opt.id > 0 ? String(opt.id) : opt.name
                if opt.id > 0 { numericKeys.insert(key) }
                nameFallbacks[key] = opt.name
            } else {
                commentLines.append(whLine)
            }
        }

        return CustomFieldsPayloadResult(
            fieldValues: fieldMap,
            comboNameFallbacks: nameFallbacks,
            numericFieldKeys: Array(numericKeys).sorted(),
            fallbackCommentLines: commentLines,
            humanFallbackLines: humanLines
        )
    }

    private static func anyToInt(_ raw: Any?) -> Int? {
        if let i = raw as? Int { return i }
        if let n = raw as? NSNumber { return n.intValue }
        if let s = raw as? String { return Int(s.trimmingCharacters(in: .whitespacesAndNewlines)) }
        return nil
    }

    private static func decodeBasicXml(_ raw: String) -> String {
        raw.replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&quot;", with: "\"")
            .replacingOccurrences(of: "&apos;", with: "'")
    }
}
