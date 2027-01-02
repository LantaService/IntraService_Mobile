import XCTest
@testable import IntraServiceMobile

final class IntraLogicTests: XCTestCase {

    func testStatusWhitelistAllowsOnlyThreeTargetStatuses() {
        XCTAssertTrue(IntraDomainLogic.isAllowedListStatusName("Доведена до СП"))
        XCTAssertTrue(IntraDomainLogic.isAllowedListStatusName("Направлен СИ"))
        XCTAssertTrue(IntraDomainLogic.isAllowedListStatusName("Эскалация Исполнителю"))
        XCTAssertFalse(IntraDomainLogic.isAllowedListStatusName("Починил"))
        XCTAssertFalse(IntraDomainLogic.isAllowedListStatusName("Закрыта"))
    }

    func testFindBestRepairedTargetPrefersExactMatch() {
        let target = IntraDomainLogic.findBestRepairedTarget(in: [
            (id: 10, name: "Закрыта"),
            (id: 22, name: "Починил (тест)"),
            (id: 21, name: "Починил")
        ])
        XCTAssertEqual(target?.id, 21)
    }

    func testPaginatorDecodesSingleObjectAndArray() throws {
        let objData = Data("{\"PageCount\":3,\"Page\":1}".utf8)
        let arrData = Data("[{\"PageCount\":4,\"Page\":2}]".utf8)
        let p1 = try JSONDecoder().decode(PaginatorContainer.self, from: objData)
        let p2 = try JSONDecoder().decode(PaginatorContainer.self, from: arrData)
        XCTAssertEqual(p1.value?.PageCount, 3)
        XCTAssertEqual(p2.value?.PageCount, 4)
    }

    func testTaskSaveValidatorRequiresAvrTestListAndCounter() {
        let missing = TaskSaveValidator.evaluate(pendingPhotos: [], existingAttachments: [], counterValue: "", hasChanges: true)
        XCTAssertFalse(missing.isReadyToSave)
        XCTAssertEqual(missing.missingItems(), ["АВР", "Тест-лист", "Счётчик копий"])

        let ok = TaskSaveValidator.evaluate(
            pendingPhotos: [
                PendingPhoto(id: "1", fileURL: URL(fileURLWithPath: "/tmp/a.jpg"), nameWithoutExt: "AVR_1", sizeBytes: 100, documentType: .avr, createdAtEpochMs: 1),
                PendingPhoto(id: "2", fileURL: URL(fileURLWithPath: "/tmp/b.jpg"), nameWithoutExt: "TestList_1", sizeBytes: 100, documentType: .testList, createdAtEpochMs: 1)
            ],
            existingAttachments: [],
            counterValue: "2320",
            hasChanges: true
        )
        XCTAssertTrue(ok.isReadyToSave)
    }

    func testFiveMinuteLockAndPrefixRename() {
        let t0: Int64 = 1_000_000
        XCTAssertTrue(PhotoDocumentTypeLock.canChangeType(createdAtEpochMs: t0, nowEpochMs: t0 + 299_000))
        XCTAssertFalse(PhotoDocumentTypeLock.canChangeType(createdAtEpochMs: t0, nowEpochMs: t0 + 300_000))
        XCTAssertEqual(PhotoDocumentTypeLock.renamePrefix("AVR_task1_1", to: .testList), "TestList_task1_1")
    }

    func testAvrCounterParserTabularShift2320Over12() {
        let boxes = [
            OcrBoxLine(text: "Отпечатано ч/б стр. с копии", left: 20, top: 100, right: 240, bottom: 114),
            OcrBoxLine(text: "= 155", left: 320, top: 114, right: 370, bottom: 128),
            OcrBoxLine(text: "Всего напечатано страниц", left: 20, top: 122, right: 240, bottom: 136),
            OcrBoxLine(text: "= 2320", left: 320, top: 136, right: 378, bottom: 150),
            OcrBoxLine(text: "Отсканир. стр. АПД на хост", left: 20, top: 144, right: 240, bottom: 158),
            OcrBoxLine(text: "= 12", left: 320, top: 158, right: 365, bottom: 172)
        ]
        let (counter, _, _) = AvrCounterParser.evaluateBoxSets(boxes, imageWidth: 500, imageHeight: 500)
        XCTAssertEqual(counter.value, "2320")
        XCTAssertEqual(counter.confidence, .high)
    }

    func testAvrCounterParserMonotonicityRejectsSmallerTotal() {
        let lines = [
            "Отпечатано ч/б стр. с копии = 155",
            "Всего напечатано страниц = 12",
            "Количество копий = 12"
        ]
        let res = AvrCounterParser.extractCounterFromLines(lines)
        XCTAssertNil(res.value)
    }

    func testEquipmentScannerNormalizesOToZeroAndFiltersNonSerials() {
        XCTAssertEqual(EquipmentScanParser.normalizePrinterSerial("cng9d4vOg3"), "CNG9D4V0G3")
        XCTAssertTrue(EquipmentScanParser.isNonSerialLabelCode("36S2890-004", fullLine: "P/N 36S2890-004"))
        let res = EquipmentScanParser.extractLabeledSerialFromOcrLines([
            "Сведения о продукте",
            "Серийный номер продукта: CNG9D4VOG3"
        ])
        XCTAssertEqual(res?.serialNumber, "CNG9D4V0G3")
    }

    func testFileTokensAndCommentAndMergedRepairedTab() {
        XCTAssertEqual(IntraDomainLogic.extractFileTokensFromRaw("{\"FileTokens\":\"t1,t2\"}"), "t1,t2")
        XCTAssertEqual(IntraDomainLogic.extractFileTokensFromRaw("<R><FileTokens>xml1</FileTokens></R>"), "xml1")

        let geo = GeoAddressSnapshot(
            latitude: 55.946363, longitude: 37.289728, accuracyMeters: 25,
            capturedAtEpochMs: 1, capturedAtText: "02.12.2026 10:00",
            sourceLabel: "GPS", postalCode: "", region: "", district: "", suburb: "",
            locality: "Химки", street: "2-й Дачный пер.", houseNumber: "5",
            fullAddress: "г. Химки, 2-й Дачный пер., д. 5", addressResolved: true,
            jammerSuspected: false, warningNote: nil, placeName: "", altitudeMeters: nil,
            providerCount: 2, geocoderProvider: "CLGeocoder", entrance: "2"
        )
        let comment = IntraDomainLogic.buildSubmissionComment(
            userComment: "Готово",
            counterValue: "2320",
            serialNumber: "CNG9D4V0G3",
            photoCounts: [.avr: 1, .testList: 1],
            geo: geo,
            deferredRecordedAtText: "02.12.2026 10:05"
        ) ?? ""
        XCTAssertTrue(comment.contains("Счётчик копий (АВР): 2 320"))
        XCTAssertTrue(comment.contains("Серийный номер (АВР): CNG9D4V0G3"))
        XCTAssertTrue(comment.contains("Документы: АВР (1), Тест-лист (1)"))
        XCTAssertTrue(comment.contains("подъезд 2"))
        XCTAssertTrue(comment.contains("[Отложенная отправка: попытка от 02.12.2026 10:05]"))
    }

    func testEnrichToStatusesAndVpnBlockedHttpDetection() {
        let catalog: [Int: TaskStatusDto] = [
            21: TaskStatusDto(Id: 21, Name: "Починил", IsInitial: false, IsCommentRequired: false, IsFinal: false),
            22: TaskStatusDto(Id: 22, Name: "В работе", IsInitial: false, IsCommentRequired: false, IsFinal: false)
        ]
        let enriched = IntraDomainLogic.enrichToStatuses([
            TaskStatusSimpleViewDto(Id: 22, Name: ""),
            TaskStatusSimpleViewDto(Id: 21, Name: nil)
        ], statusById: catalog)
        XCTAssertEqual(enriched.first?.name, "В работе")
        XCTAssertEqual(enriched.last?.name, "Починил")
        XCTAssertEqual(IntraDomainLogic.findBestRepairedTarget(in: enriched)?.id, 21)

        XCTAssertTrue(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 403, contentType: "text/html", vpnActive: true))
        XCTAssertTrue(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 451, contentType: nil, vpnActive: true))
        XCTAssertTrue(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 522, contentType: nil, vpnActive: true))
        XCTAssertFalse(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 502, contentType: nil, vpnActive: true))
        XCTAssertFalse(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 503, contentType: nil, vpnActive: true))
        XCTAssertFalse(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 504, contentType: nil, vpnActive: true))
        XCTAssertFalse(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 403, contentType: "application/json", vpnActive: true))
        XCTAssertFalse(IntraDomainLogic.isVpnBlockedHttpResponse(statusCode: 502, contentType: nil, vpnActive: false))
    }

    func testWorkflowAllowsInProgressAndPrioritizesTransitions() {
        XCTAssertTrue(IntraDomainLogic.isAllowedListStatusName("В работе"))
        XCTAssertTrue(IntraDomainLogic.isAllowedListStatusName("Направлен СИ"))
        XCTAssertTrue(IntraDomainLogic.isDirectRepairedEligibleStatus("Доведена до СП"))
        XCTAssertTrue(IntraDomainLogic.isDirectRepairedEligibleStatus("Направлен СИ"))
        XCTAssertTrue(IntraDomainLogic.isDirectRepairedEligibleStatus("В работе"))
        XCTAssertTrue(IntraDomainLogic.isDirectRepairedEligibleStatus("Эскалация Исполнителю"))
        XCTAssertFalse(IntraDomainLogic.isDirectRepairedEligibleStatus("Закрыта"))

        let ordered = IntraDomainLogic.prioritizeTransitions([
            AvailableStatusTransition(id: 30, name: "Приостановлена"),
            AvailableStatusTransition(id: 12, name: "Направлен СИ"),
            AvailableStatusTransition(id: 22, name: "В работе")
        ])
        XCTAssertEqual(ordered.map(\.name), ["В работе", "Направлен СИ", "Приостановлена"])
    }

    func testStatusCatalogMergeAndBackwardCompatibleTicketDecode() throws {
        let initial: [Int: TaskStatusDto] = [
            11: TaskStatusDto(Id: 11, Name: "Доведена до СП"),
            25: TaskStatusDto(Id: 25, Name: "Починил", IsFixed: true)
        ]
        let merged = IntraDomainLogic.mergeStatusCatalog(
            existing: initial,
            incoming: [TaskStatusDto(Id: 11, Name: "Доведена до СП")]
        )
        XCTAssertEqual(merged.count, 2)
        XCTAssertNotNil(IntraDomainLogic.findBestRepairedTarget(in: merged.values.map { ($0.Id, $0.Name) }))

        let legacyJson = Data("""
        {"id":77,"name":"Тест","descriptionPreview":"d","statusName":"В работе","priorityName":"Норм","serviceName":"ТО","creatorName":"Иванов","createdText":"02.12.2026","changedText":"02.12.2026","changedRaw":"2026-12-02","deadlineText":"03.12.2026","isOverdue":false,"attachmentCount":0,"hasHadRepairedStatus":false,"isLifetimeChecked":true}
        """.utf8)
        let decoded = try JSONDecoder().decode(TicketItem.self, from: legacyJson)
        XCTAssertEqual(decoded.executors, "")
        XCTAssertNil(decoded.creatorPhone)
    }

    func testCartridgeCategoryRequiresTestListByDefaultAndOnlyNoAccessSkipsIt() {
        XCTAssertTrue(TaskSaveValidator.isCartridgeCategory(categories: "Замена картриджа", serviceName: "ТО"))
        XCTAssertTrue(TaskSaveValidator.isCartridgeCategory(categories: nil, serviceName: "Картриджи для МФУ"))
        XCTAssertFalse(TaskSaveValidator.isCartridgeCategory(categories: "Ремонт принтера", serviceName: "Выездной сервис"))

        let avrOnly = [
            PendingPhoto(id: "1", fileURL: URL(fileURLWithPath: "/tmp/a.jpg"), nameWithoutExt: "AVR_1", sizeBytes: 100, documentType: .avr, createdAtEpochMs: 1)
        ]
        // By default (even for cartridges without "Нет доступа"), Test-List and Counter are required
        let blocked = TaskSaveValidator.evaluate(
            pendingPhotos: avrOnly,
            existingAttachments: [],
            counterValue: "",
            hasChanges: true,
            skipTestListAndCounter: false
        )
        XCTAssertFalse(blocked.isReadyToSave)
        XCTAssertEqual(blocked.missingItems(), ["Тест-лист", "Счётчик копий"])

        // Only checking "Нет доступа" (skipTestListAndCounter: true) allows AVR-only
        let allowed = TaskSaveValidator.evaluate(
            pendingPhotos: avrOnly,
            existingAttachments: [],
            counterValue: "",
            hasChanges: true,
            skipTestListAndCounter: true
        )
        XCTAssertTrue(allowed.isReadyToSave)
        XCTAssertTrue(allowed.missingItems().isEmpty)

        let missingAvr = TaskSaveValidator.evaluate(
            pendingPhotos: [],
            existingAttachments: [],
            counterValue: "",
            hasChanges: true,
            skipTestListAndCounter: true
        )
        XCTAssertFalse(missingAvr.isReadyToSave)
        XCTAssertEqual(missingAvr.missingItems(), ["АВР"])

        let noAccessComment = IntraDomainLogic.buildSubmissionComment(
            userComment: "",
            counterValue: "",
            serialNumber: "",
            photoCounts: [.avr: 1],
            geo: nil,
            noAccess: true
        ) ?? ""
        XCTAssertTrue(noAccessComment.contains("Нет доступа к оборудованию"))
    }

    func testDeadlineUrgencyDetectorAndFilterHelpers() {
        let docIds = IntraDomainLogic.findDocumentRequiredStatusIds([
            TaskStatusDto(Id: 1, Name: "В работе"),
            TaskStatusDto(Id: 9, Name: "Требуется документ"),
            TaskStatusDto(Id: 10, Name: "Закрыта", IsFinal: true)
        ])
        XCTAssertEqual(docIds, [9])

        let closedIds = IntraDomainLogic.findClosedStatusIds([
            TaskStatusDto(Id: 1, Name: "В работе"),
            TaskStatusDto(Id: 10, Name: "Закрыта", IsFinal: false),
            TaskStatusDto(Id: 11, Name: "Отменена", IsFinal: true)
        ])
        XCTAssertEqual(Set(closedIds), Set([10]))

        let now = Date(timeIntervalSince1970: 1_765_000_000)
        let iso = ISO8601DateFormatter()
        let in45Min = iso.string(from: now.addingTimeInterval(45 * 60))
        let in120Min = iso.string(from: now.addingTimeInterval(120 * 60))

        let makeItem: (Int, String, Bool, Bool) -> TicketItem = { id, dl, rep, obs in
            TicketItem(
                id: id, name: "Заявка #\(id)", descriptionPreview: "", statusId: 2, statusName: "В работе",
                priorityId: nil, priorityName: "", serviceName: "", creatorName: "",
                createdText: "", changedText: "", changedRaw: "", deadlineText: dl, deadlineRaw: dl,
                isOverdue: false, attachmentCount: 0, hasHadRepairedStatus: rep, isLifetimeChecked: true,
                isObserverTicket: obs
            )
        }

        let tickets = [
            makeItem(101, in45Min, false, false),
            makeItem(102, in120Min, false, false),
            makeItem(103, in45Min, true, false),
            makeItem(104, in45Min, false, true)
        ]

        let newOnes = DeadlineUrgencyDetector.findNewTickets(previousSeenIds: [101], currentTickets: tickets)
        XCTAssertEqual(newOnes.map(\.id), [102])

        let urgent = DeadlineUrgencyDetector.findUrgentDeadlines(
            tickets: tickets,
            now: now,
            alreadyAlertedKeys: []
        )
        XCTAssertEqual(urgent.map(\.ticket.id), [101])
        XCTAssertEqual(urgent.first?.minutesLeft, 45)
    }

    func testWarehouseFilteringAll22OptionsAndCustomFields() {
        let realWarehouses: [TaskTypeComboBoxOption] = [
            "Даулеткалиев Ерлан Сагидулаевич (Оренбург) УТ0000114",
            "Самара СЦ оборудование для сдачи в аренду УТ0000151",
            "Согаз (СЦ МСК, Москва, Академика Сахарова, д. 10) УТ0000086",
            "Склад УСИ РусГидро Власова 51 УТ0000250",
            "Согаз Мед (СЦ МСК, Москва, 2й Южнопортовый проезд УТ0000087",
            "Промсвязьбанк (Москва ,Балчуг 3/2 /Садовническая) УТ0000228",
            "Согаз (г.Москва,Доброслободская 19) УТ0000243",
            "Промсвязьбанк (Москва, Нижегородская, д. 70) УТ0000326",
            "Р-Климат (СЦ МСК, Киржач, ул. Первомайская, д.1) УТ0000092",
            "Промсвязьбанк (СЦ МСК, Славянская пл 2/5) УТ0000213",
            "Коденко Сергей Евгеньевич - Ростов-на-Дону (УСИ) УТ0000321",
            "Шарапов Павел Алексеевич (УСИ) УТ0000288",
            "Качалов Иван (ОТC Сыктывкар) УТ0000245",
            "Хакасия ОТС УТ0000170",
            "Аврамович Эдуард Валерьевич (ОТС) УТ0000229",
            "Заблоцкий Андрей Николаевич (УСИ) УТ0000301",
            "Белоусов Анатолий Алексеевич (ОТС) УТ0000227",
            "Мельников Анатолий Викторович (Екатеринбург) УТ0000100",
            "Краснодар оборудование для сдачи в аренду УТ0000056",
            "Низамутдинов Ренат Сагетдинович (СЦ Краснодар ) УТ0000255",
            "Максименко Владислав Иванович (УСИ) УТ0000265",
            "Р-Климат (СЦ МСК, Москва, ул.Нарвская, д.21) УТ0000091"
        ].enumerated().map { idx, name in
            TaskTypeComboBoxOption(id: 1000 + idx, name: name)
        }
        let multiField = TaskTypeFieldDef(
            id: 42,
            name: "Инженер ОТС",
            fieldTypeId: 5,
            options: realWarehouses + [TaskTypeComboBoxOption(id: 2001, name: "Иванов Иван Петрович (ОТС 2) УТ0000999")]
        )
        let exactField = TaskTypeFieldDef(id: 42, name: "Инженер ОТС", fieldTypeId: 5, options: realWarehouses)

        // 1 personal match -> auto-selected
        let singleState = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: exactField,
            currentRawValue: nil,
            engineerDisplayName: "Шарапов Павел Алексеевич",
            otherWarehouse: false
        )
        XCTAssertTrue(singleState.autoSelected)
        XCTAssertEqual(singleState.selectedOption?.name, "Шарапов Павел Алексеевич (УСИ) УТ0000288")
        XCTAssertEqual(singleState.visibleOptions.count, 1)

        // Multiple personal matches -> no auto-select, list limited to personal matches
        let multiWithSameName = realWarehouses + [
            TaskTypeComboBoxOption(id: 3001, name: "Аврамович Эдуард Резерв (ОТС) УТ0000888")
        ]
        let multiFieldSame = TaskTypeFieldDef(id: 42, name: "Инженер ОТС", fieldTypeId: 5, options: multiWithSameName)
        let multiState = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: multiFieldSame,
            currentRawValue: nil,
            engineerDisplayName: "Аврамович Эдуард Валерьевич",
            otherWarehouse: false
        )
        XCTAssertFalse(multiState.autoSelected)
        XCTAssertNil(multiState.selectedOption)
        XCTAssertEqual(multiState.visibleOptions.count, 2)

        // 0 personal matches -> general warehouses only (no personal engineer warehouses)
        let generalState = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: multiField,
            currentRawValue: nil,
            engineerDisplayName: "Петров Алексей",
            otherWarehouse: false
        )
        XCTAssertTrue(generalState.usingGeneralFallback)
        XCTAssertNil(generalState.selectedOption)
        XCTAssertTrue(generalState.visibleOptions.contains { $0.name.contains("Хакасия ОТС") })
        XCTAssertTrue(generalState.visibleOptions.contains { $0.name.contains("Самара СЦ") })
        XCTAssertTrue(generalState.visibleOptions.contains { $0.name.contains("Промсвязьбанк") })
        XCTAssertFalse(generalState.visibleOptions.contains { $0.name.contains("Даулеткалиев Ерлан") })
        XCTAssertFalse(generalState.visibleOptions.contains { $0.name.contains("Иванов Иван") })

        // "Другой склад" unlocks all options
        let unlockedState = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: exactField,
            currentRawValue: nil,
            engineerDisplayName: "Петров Алексей",
            otherWarehouse: true
        )
        XCTAssertFalse(unlockedState.usingGeneralFallback)
        XCTAssertEqual(unlockedState.visibleOptions.count, 22)

        // Saved warehouse outside filtered list enables shouldEnableOtherWarehouse
        let savedOther = IntraCustomFieldsLogic.resolveWarehouseSelection(
            warehouseField: exactField,
            currentRawValue: String(realWarehouses[0].id),
            engineerDisplayName: "Шарапов Павел Алексеевич",
            otherWarehouse: false
        )
        XCTAssertTrue(savedOther.shouldEnableOtherWarehouse)
        XCTAssertEqual(savedOther.selectedOption?.id, realWarehouses[0].id)
    }

    func testCustomFieldsParsingPayload30DaysAndFilterTabSwitching() {
        let rootJson: [String: Any] = [
            "Task": [
                "Id": 555,
                "Data": "<Data><field id=\"10\">TK-1170; 106R02773</field><field id=\"11\">УТ001; УТ002</field><field id=\"12\">2; 1</field><field id=\"42\">1001</field></Data>"
            ],
            "TaskType": [
                "TaskTypeFields": [
                    ["Id": 9, "Name": "ОТС", "FieldTypeId": 5, "TaskTypeComboBoxes": [["Id": 999, "Name": "Чужой ОТС"]]],
                    ["Id": 10, "Name": "Парт-номер (артикул)", "FieldTypeId": 1],
                    ["Id": 11, "Name": "УТ", "FieldTypeId": 1],
                    ["Id": 12, "Name": "Количество", "FieldTypeId": 1],
                    ["Id": 42, "Name": "Инженер ОТС", "FieldTypeId": 5, "TaskTypeComboBoxes": [["Id": 1001, "Name": "Хакасия ОТС УТ0000170"]]]
                ]
            ]
        ]
        let defs = IntraCustomFieldsLogic.parseTaskTypeFields(rootJson: rootJson)
        let vals = IntraCustomFieldsLogic.extractCustomFieldValues(rootJson: rootJson)
        let meta = IntraCustomFieldsLogic.resolveCustomFieldsMeta(
            typeId: 7,
            serviceId: 3,
            typeName: "Выезд",
            fieldDefs: defs,
            fieldValues: vals
        )
        XCTAssertEqual(meta.warehouseField?.id, 42)
        XCTAssertEqual(meta.partNumberField?.id, 10)
        XCTAssertEqual(meta.utField?.id, 11)
        XCTAssertEqual(meta.quantityField?.id, 12)

        let parsedRows = IntraCustomFieldsLogic.parsePartRowsFromFields(meta: meta)
        XCTAssertEqual(parsedRows.count, 2)
        XCTAssertEqual(parsedRows[0].partNumber, "TK-1170")
        XCTAssertEqual(parsedRows[1].ut, "УТ002")

        let payload = IntraCustomFieldsLogic.buildCustomFieldsUpdatePayload(
            meta: meta,
            partRows: parsedRows,
            warehouseOption: meta.warehouseField?.options.first,
            includeWarehouse: true
        )
        XCTAssertEqual(payload.fieldValues["Field10"], "TK-1170; 106R02773")
        XCTAssertEqual(payload.fieldValues["Field11"], "УТ001; УТ002")
        XCTAssertEqual(payload.fieldValues["Field12"], "2; 1")
        XCTAssertEqual(payload.fieldValues["Field42"], "1001")
        XCTAssertEqual(payload.comboNameFallbacks["Field42"], "Хакасия ОТС УТ0000170")

        // 30-day retention checks
        let now = Date(timeIntervalSince1970: 1_765_000_000)
        let iso = ISO8601DateFormatter()
        let recent = iso.string(from: now.addingTimeInterval(-10 * 24 * 3600))
        let stale = iso.string(from: now.addingTimeInterval(-45 * 24 * 3600))
        XCTAssertTrue(IntraCustomFieldsLogic.isWithinLast30Days(rawDate: recent, now: now))
        XCTAssertFalse(IntraCustomFieldsLogic.isWithinLast30Days(rawDate: stale, now: now))
        XCTAssertEqual(IntraCustomFieldsLogic.thirtyDaysAgoIsoDate(now: now).count, 10)
    }

    func testRejectedStatusSeparationAndGlobalSearchAcrossSixTabs() {
        XCTAssertTrue(IntraDomainLogic.isRejectedStatusName("Отклонена"))
        XCTAssertTrue(IntraDomainLogic.isRejectedStatusName("Отменена"))
        XCTAssertFalse(IntraDomainLogic.isRejectedStatusName("Закрыта"))

        let catalog = [
            TaskStatusDto(Id: 1, Name: "В работе", IsInitial: nil, IsCommentRequired: nil, IsFinal: false),
            TaskStatusDto(Id: 2, Name: "Закрыта", IsInitial: nil, IsCommentRequired: nil, IsFinal: true),
            TaskStatusDto(Id: 3, Name: "Отклонена", IsInitial: nil, IsCommentRequired: nil, IsFinal: true),
            TaskStatusDto(Id: 4, Name: "Отменена", IsInitial: nil, IsCommentRequired: nil, IsFinal: false)
        ]
        XCTAssertEqual(IntraDomainLogic.findClosedStatusIds(catalog), [2])
        XCTAssertEqual(Set(IntraDomainLogic.findRejectedStatusIds(catalog)), Set([3, 4]))

        func mkItem(_ id: Int, _ name: String, _ st: String, isRejected: Bool = false) -> TicketItem {
            TicketItem(
                id: id, name: name, descriptionPreview: "", statusId: 1, statusName: st,
                priorityId: nil, priorityName: "", serviceName: "МФУ", creatorName: "Клиент",
                createdText: "", changedText: "", changedRaw: "", deadlineText: "",
                isOverdue: false, attachmentCount: 0, hasHadRepairedStatus: false, isLifetimeChecked: true,
                isRejected: isRejected
            )
        }

        let buckets: [TicketTab: [TicketItem]] = [
            .inWork: [mkItem(10, "Термопленка", "В работе")],
            .completed: [mkItem(20, "Картридж", "Починил")],
            .requiresDocument: [mkItem(30, "Русклимат АВР", "Требуется документ")],
            .observer: [mkItem(40, "Контроль МФУ", "Направлен СИ")],
            .closed: [mkItem(50, "Архивное ТО", "Закрыта")],
            .rejected: [mkItem(60, "Русклимат отказ", "Отклонена", isRejected: true)]
        ]
        let global = IntraCustomFieldsLogic.computeUnifiedBucketsAndSearch(
            buckets: buckets,
            selectedTab: .inWork,
            searchQuery: "русклимат",
            searchScopedToTab: false
        )
        XCTAssertEqual(global.counts[.inWork], 0)
        XCTAssertEqual(global.counts[.requiresDocument], 1)
        XCTAssertEqual(global.counts[.rejected], 1)
        XCTAssertEqual(global.totalSearchMatches, 2)
        XCTAssertEqual(global.visible.map(\.id), [30, 60])

        let scoped = IntraCustomFieldsLogic.computeUnifiedBucketsAndSearch(
            buckets: buckets,
            selectedTab: .rejected,
            searchQuery: "русклимат",
            searchScopedToTab: true
        )
        XCTAssertEqual(scoped.visible.map(\.id), [60])
    }

    func testDetailedApiErrorAndDualCounters() {
        let rawErr = """
        {
          "Message": "Произошла одна или несколько ошибок.",
          "InnerException": {
            "ExceptionMessage": "Не указан Инженер ОТС"
          },
          "ModelState": {
            "Field105": ["Неверный формат числа"]
          }
        }
        """
        let formatted = IntraDomainLogic.formatDetailedApiError(
            status: 500,
            rawBody: rawErr,
            stage: "основное сохранение",
            sentKeys: ["StatusId", "Field105"]
        )
        XCTAssertTrue(formatted.contains("HTTP 500"))
        XCTAssertTrue(formatted.contains("Не указан Инженер ОТС"))
        XCTAssertTrue(formatted.contains("Field105: Неверный формат числа"))
        XCTAssertFalse(formatted.contains("Произошла одна или несколько ошибок."))

        let single = IntraDomainLogic.buildSubmissionComment(
            userComment: "Готово",
            counterValue: "358",
            serialNumber: "",
            photoCounts: [:],
            geo: nil
        ) ?? ""
        XCTAssertTrue(single.contains("Счётчик копий (АВР): 358"))

        let dual = IntraDomainLogic.buildSubmissionComment(
            userComment: "Цветное МФУ",
            counterValue: "14250",
            colorCounterValue: "6300",
            serialNumber: "",
            photoCounts: [:],
            geo: nil
        ) ?? ""
        XCTAssertTrue(dual.contains("Счётчик копий (чёрно-белый): 14 250"))
        XCTAssertTrue(dual.contains("Счётчик копий (цветной): 6 300"))

        let defs = [
            TaskTypeFieldDef(id: 201, name: "Счётчик ч/б", fieldTypeId: 2, options: []),
            TaskTypeFieldDef(id: 202, name: "Цветной счётчик", fieldTypeId: 2, options: []),
            TaskTypeFieldDef(
                id: 105,
                name: "Инженер ОТС",
                fieldTypeId: 5,
                options: [TaskTypeComboBoxOption(id: 100, name: "Склад 1")]
            )
        ]
        let meta = IntraCustomFieldsLogic.resolveCustomFieldsMeta(
            typeId: 1,
            serviceId: 2,
            typeName: "МФУ",
            fieldDefs: defs,
            fieldValues: [:]
        )
        XCTAssertEqual(meta.bwCounterField?.id, 201)
        XCTAssertEqual(meta.colorCounterField?.id, 202)

        let payload = IntraCustomFieldsLogic.buildCustomFieldsUpdatePayload(
            meta: meta,
            partRows: [],
            warehouseOption: TaskTypeComboBoxOption(id: 100, name: "Склад 1"),
            includeWarehouse: true,
            counterValue: "14 250",
            colorCounterValue: "6300"
        )
        XCTAssertEqual(payload.fieldValues["Field201"], "14250")
        XCTAssertEqual(payload.fieldValues["Field202"], "6300")
        XCTAssertTrue(payload.numericFieldKeys.contains("Field201"))
        XCTAssertTrue(payload.numericFieldKeys.contains("Field202"))
        XCTAssertTrue(payload.numericFieldKeys.contains("Field105"))
        XCTAssertTrue(payload.humanFallbackLines.contains(where: { $0.contains("Склад (Инженер ОТС): Склад 1") }))

        let avrPhoto = PendingPhoto(
            id: "1",
            fileURL: URL(fileURLWithPath: "/tmp/avr.jpg"),
            nameWithoutExt: "AVR_test",
            sizeBytes: 100,
            documentType: .avr,
            createdAtEpochMs: 1
        )
        let blockedNoRepaired = TaskSaveValidator.evaluate(
            pendingPhotos: [avrPhoto],
            existingAttachments: [],
            counterValue: "",
            hasChanges: true,
            skipTestListAndCounter: true,
            requireRepaired: true,
            isRepairedSelected: false
        )
        XCTAssertFalse(blockedNoRepaired.isReadyToSave)
        XCTAssertEqual(blockedNoRepaired.missingItems(), ["Починил"])

        let readyRepaired = TaskSaveValidator.evaluate(
            pendingPhotos: [avrPhoto],
            existingAttachments: [],
            counterValue: "",
            hasChanges: true,
            skipTestListAndCounter: true,
            requireRepaired: true,
            isRepairedSelected: true
        )
        XCTAssertTrue(readyRepaired.isReadyToSave)
        XCTAssertTrue(readyRepaired.missingItems().isEmpty)
    }

    func testIncompletePartRowsRequireAllThreeFieldsAndBlockSave() {
        let complete = TicketPartItemRow(partNumber: "Тестовый товар 1", ut: "УТ111111", quantity: "17")
        let missingQty = TicketPartItemRow(partNumber: "Тестовый товар 2", ut: "УТ222222", quantity: "")
        let zeroQty = TicketPartItemRow(partNumber: "Тестовый товар 3", ut: "УТ333333", quantity: "0")
        let blank = TicketPartItemRow()

        XCTAssertTrue(complete.isCompleteRow)
        XCTAssertFalse(complete.isIncompleteRow)
        XCTAssertFalse(missingQty.isCompleteRow)
        XCTAssertTrue(missingQty.isIncompleteRow)
        XCTAssertFalse(zeroQty.isCompleteRow)
        XCTAssertTrue(zeroQty.isIncompleteRow)
        XCTAssertTrue(blank.isBlankRow)
        XCTAssertFalse(blank.isIncompleteRow)

        let avrPhoto = PendingPhoto(
            id: "1",
            fileURL: URL(fileURLWithPath: "/tmp/avr.jpg"),
            nameWithoutExt: "AVR_test",
            sizeBytes: 100,
            documentType: .avr,
            createdAtEpochMs: 1
        )
        let blocked = TaskSaveValidator.evaluate(
            pendingPhotos: [avrPhoto],
            existingAttachments: [],
            counterValue: "",
            hasChanges: true,
            skipTestListAndCounter: true,
            requireRepaired: true,
            isRepairedSelected: true,
            hasIncompletePartRows: true
        )
        XCTAssertFalse(blocked.isReadyToSave)
        XCTAssertEqual(blocked.missingItems(), ["Товары (Парт-номер, УТ, Количество)"])

        let rootJson: [String: Any] = [
            "TaskType": [
                "TaskTypeFields": [
                    ["Id": 10, "Name": "Парт-номер (артикул)", "FieldTypeId": 1],
                    ["Id": 11, "Name": "УТ", "FieldTypeId": 1],
                    ["Id": 12, "Name": "Количество", "FieldTypeId": 1]
                ]
            ]
        ]
        let defs = IntraCustomFieldsLogic.parseTaskTypeFields(rootJson: rootJson)
        let meta = IntraCustomFieldsLogic.resolveCustomFieldsMeta(
            typeId: 7,
            serviceId: 3,
            typeName: "Выезд",
            fieldDefs: defs,
            fieldValues: [:]
        )
        let payload = IntraCustomFieldsLogic.buildCustomFieldsUpdatePayload(
            meta: meta,
            partRows: [complete, missingQty, zeroQty, blank],
            warehouseOption: nil,
            includeWarehouse: false
        )
        XCTAssertEqual(payload.fieldValues["Field10"], "Тестовый товар 1")
        XCTAssertEqual(payload.fieldValues["Field11"], "УТ111111")
        XCTAssertEqual(payload.fieldValues["Field12"], "17")
        let humanSummary = payload.humanFallbackLines.joined(separator: "\n")
        XCTAssertTrue(humanSummary.contains("Количество: 17"))
    }

    func testStructuredInfoFieldsResolveComboAndTextAndRepairedButtonNeedsNoCheckbox() {
        let rootJson: [String: Any] = [
            "Task": [
                "Id": 750001,
                "Field301": 501,
                "Field302": "300000, Россия, Тульская обл, г Тула, ул Тургеневская, д 5A",
                "Field303": "Lexmark CS943de",
                "Field304": "50800HP705647",
                "Field305": "<p>Заменить фьюзер<br/>Проверить печать</p>",
                "Field306": "Мальцев Иван Алексеевич",
                "Field307": "+79809387061"
            ],
            "TaskType": [
                "TaskTypeFields": [
                    ["Id": 301, "Name": "Юридические лица", "FieldTypeId": 5, "TaskTypeComboBoxes": [["Id": 501, "Name": "ПАО Промсвязьбанк"]]],
                    ["Id": 302, "Name": "Полный адрес", "FieldTypeId": 1],
                    ["Id": 303, "Name": "Модель аппарата", "FieldTypeId": 1],
                    ["Id": 304, "Name": "Серийный номер (важно)", "FieldTypeId": 1],
                    ["Id": 305, "Name": "Итог исследования проблемы", "FieldTypeId": 1],
                    ["Id": 306, "Name": "ФИО", "FieldTypeId": 1],
                    ["Id": 307, "Name": "Номер телефона", "FieldTypeId": 1]
                ]
            ]
        ]
        let defs = IntraCustomFieldsLogic.parseTaskTypeFields(rootJson: rootJson)
        let vals = IntraCustomFieldsLogic.extractCustomFieldValues(rootJson: rootJson)
        XCTAssertNil(vals[1226])
        XCTAssertNil(vals[1227])
        XCTAssertNil(vals[1307])
        let overrides = IntraCustomFieldsLogic.extractCustomFieldDisplayOverrides(rootJson: rootJson)
        let meta = IntraCustomFieldsLogic.resolveCustomFieldsMeta(
            typeId: 12,
            serviceId: 3,
            typeName: "Выездной",
            fieldDefs: defs,
            fieldValues: vals,
            displayOverrides: overrides
        )
        XCTAssertEqual(meta.clientName, "ПАО Промсвязьбанк")
        XCTAssertEqual(meta.fullAddress, "300000, Россия, Тульская обл, г Тула, ул Тургеневская, д 5A")
        XCTAssertEqual(meta.deviceModel, "Lexmark CS943de")
        XCTAssertEqual(meta.deviceSerial, "50800HP705647")
        XCTAssertEqual(meta.whatToDo, "Заменить фьюзер\nПроверить печать")
        XCTAssertEqual(meta.contactName, "Мальцев Иван Алексеевич")
        XCTAssertEqual(meta.contactPhone, "+79809387061")

        let avr = PendingPhoto(id: "1", fileURL: URL(fileURLWithPath: "/tmp/a.jpg"), nameWithoutExt: "AVR_1", sizeBytes: 10, documentType: .avr, createdAtEpochMs: 1)
        let tl = PendingPhoto(id: "2", fileURL: URL(fileURLWithPath: "/tmp/t.jpg"), nameWithoutExt: "TestList_1", sizeBytes: 10, documentType: .testList, createdAtEpochMs: 1)
        let ready = TaskSaveValidator.evaluate(
            pendingPhotos: [tl, avr],
            existingAttachments: [],
            counterValue: "12500",
            hasChanges: true,
            skipTestListAndCounter: false,
            requireRepaired: false,
            isRepairedSelected: true,
            hasIncompletePartRows: false
        )
        XCTAssertTrue(ready.isReadyToSave)
        XCTAssertTrue(ready.missingItems().isEmpty)
    }

    func testFlexibleXmlCdataFieldValuesAndCounterHydration() {
        let rootJson: [String: Any] = [
            "Task": [
                "Id": 664289,
                "Data": "<Data><field id=\"1226\" /><field id=\"1227\" /><field id=\"302\" name=\"Полный адрес\" type=\"1\"><![CDATA[Москва, ул. Ленина, 10]]></field><field id=\"303\" value=\"Kyocera M2040dn\" /><field id=\"1307\" /><Field4024>2920</Field4024></Data>",
                "Field4025": 145,
                "FieldValues": [
                    ["FieldId": 304, "Value": "VNC3B65037"],
                    ["FieldId": 301, "Value": "501", "DisplayValue": "ООО ЛантаСервис"]
                ]
            ],
            "TaskTypes": [
                [
                    "Id": 12,
                    "TaskTypeFields": [
                        ["Id": 301, "Name": "Юридические лица", "FieldTypeId": 5, "TaskTypeComboBoxes": []],
                        ["Id": 302, "Name": "Полный адрес", "FieldTypeId": 1],
                        ["Id": 303, "Name": "Модель аппарата", "FieldTypeId": 1],
                        ["Id": 304, "Name": "Серийный номер (важно)", "FieldTypeId": 1],
                        ["Id": 4024, "Name": "Счётчик ч/б", "FieldTypeId": 2],
                        ["Id": 4025, "Name": "Цветной счётчик", "FieldTypeId": 2]
                    ]
                ]
            ]
        ]
        let defs = IntraCustomFieldsLogic.parseTaskTypeFields(rootJson: rootJson, preferredTypeId: 12)
        XCTAssertEqual(defs.count, 6)
        XCTAssertTrue(IntraCustomFieldsLogic.needsTaskTypeOptionsFetch(defs))

        let merged = IntraCustomFieldsLogic.mergeTaskTypeFields(
            primary: defs,
            secondary: [
                TaskTypeFieldDef(
                    id: 301,
                    name: "Юридические лица",
                    fieldTypeId: 5,
                    options: [TaskTypeComboBoxOption(id: 501, name: "ООО ЛантаСервис")]
                )
            ]
        )
        XCTAssertFalse(IntraCustomFieldsLogic.needsTaskTypeOptionsFetch(merged))

        let vals = IntraCustomFieldsLogic.extractCustomFieldValues(rootJson: rootJson)
        XCTAssertNil(vals[1226])
        XCTAssertNil(vals[1227])
        XCTAssertNil(vals[1307])
        let overrides = IntraCustomFieldsLogic.extractCustomFieldDisplayOverrides(rootJson: rootJson)
        let meta = IntraCustomFieldsLogic.resolveCustomFieldsMeta(
            typeId: 12,
            serviceId: 3,
            typeName: "Выездной",
            fieldDefs: merged,
            fieldValues: vals,
            displayOverrides: overrides,
            fallbackWhatToDo: "Замена термоблока",
            fallbackContactName: "Иванов Иван",
            fallbackContactPhone: "+79001112233"
        )
        XCTAssertEqual(meta.clientName, "ООО ЛантаСервис")
        XCTAssertEqual(meta.fullAddress, "Москва, ул. Ленина, 10")
        XCTAssertEqual(meta.deviceModel, "Kyocera M2040dn")
        XCTAssertEqual(meta.deviceSerial, "VNC3B65037")
        XCTAssertEqual(meta.whatToDo, "Замена термоблока")
        XCTAssertEqual(meta.contactName, "Иванов Иван")
        XCTAssertEqual(meta.contactPhone, "+79001112233")
        XCTAssertEqual(meta.initialBwCounter, "2920")
        XCTAssertEqual(meta.initialColorCounter, "145")
    }

    func testDocumentOcrPriorityChainSpatialStackedAndDbLearning() {
        // 1. Strict priority TEST_LIST -> CONFIG_LIST -> AVR with independent per-field fallback
        let avrSnap = DocumentOcrSnapshot(
            key: "p_avr",
            docType: .avr,
            bwCounter: LearnedFieldMatch(value: "11111"),
            colorCounter: nil,
            serialNumber: LearnedFieldMatch(value: "AVR000001"),
            normalizedBoxes: []
        )
        let cfgSnap = DocumentOcrSnapshot(
            key: "p_cfg",
            docType: .configList,
            bwCounter: LearnedFieldMatch(value: "22222"),
            colorCounter: nil,
            serialNumber: LearnedFieldMatch(value: "CFG9X88776"),
            normalizedBoxes: []
        )
        let testSnap = DocumentOcrSnapshot(
            key: "p_test",
            docType: .testList,
            bwCounter: LearnedFieldMatch(value: "33333"),
            colorCounter: LearnedFieldMatch(value: "4500"),
            serialNumber: nil,
            normalizedBoxes: []
        )
        let resolved = DocumentOcrLayoutEngine.resolvePriorityFields([avrSnap, cfgSnap, testSnap])
        XCTAssertEqual(resolved.bwCounter?.0, .testList)
        XCTAssertEqual(resolved.bwCounter?.1.value, "33333")
        XCTAssertEqual(resolved.colorCounter?.0, .testList)
        XCTAssertEqual(resolved.colorCounter?.1.value, "4500")
        XCTAssertEqual(resolved.serialNumber?.0, .configList)
        XCTAssertEqual(resolved.serialNumber?.1.value, "CFG9X88776")

        // 2. Variable stacked header-above-value positions
        let boxes = [
            NormalizedOcrBox(text: "Machine Serial Number", x: 0.08, y: 0.72, w: 0.28, h: 0.03),
            NormalizedOcrBox(text: "VCS8X54321", x: 0.09, y: 0.76, w: 0.20, h: 0.03),
            NormalizedOcrBox(text: "Total Impressions", x: 0.60, y: 0.20, w: 0.22, h: 0.03),
            NormalizedOcrBox(text: "48215", x: 0.62, y: 0.24, w: 0.12, h: 0.03),
            NormalizedOcrBox(text: "Full Color", x: 0.78, y: 0.20, w: 0.16, h: 0.03),
            NormalizedOcrBox(text: "12340", x: 0.79, y: 0.24, w: 0.12, h: 0.03)
        ]
        let enhanced = DocumentOcrLayoutEngine.extractEnhancedFields(
            key: "k1",
            normalizedBoxes: boxes,
            clusteredLines: [],
            baseCounter: CounterParseResult(value: nil, confidence: .none, matchedLine: nil, matchedRowIndex: nil),
            baseCounterBox: nil,
            baseSerial: nil,
            docType: .configList,
            templates: []
        )
        XCTAssertEqual(enhanced.bwCounter?.value, "48215")
        XCTAssertEqual(enhanced.colorCounter?.value, "12340")
        XCTAssertEqual(enhanced.serialNumber?.value, "VCS8X54321")

        // 3. Reverse learning locates manually typed value on sheet for DB persistence
        let rawSnap = DocumentOcrSnapshot(
            key: "p_raw",
            docType: .testList,
            bwCounter: nil,
            colorCounter: nil,
            serialNumber: nil,
            normalizedBoxes: [
                NormalizedOcrBox(text: "Код счетчика:", x: 0.10, y: 0.85, w: 0.18, h: 0.03),
                NormalizedOcrBox(text: "77412", x: 0.30, y: 0.85, w: 0.10, h: 0.03)
            ]
        )
        let learned = DocumentOcrLayoutEngine.buildLearningItemsOnSave(
            snapshots: [rawSnap],
            finalBwCounter: "77412",
            finalColorCounter: "",
            finalSerial: ""
        )
        XCTAssertEqual(learned.count, 1)
        XCTAssertEqual(learned[0].docType, "TEST_LIST")
        XCTAssertEqual(learned[0].fieldType, "COUNTER_BW")
        XCTAssertEqual(learned[0].source, "manual_matched")
        XCTAssertEqual(learned[0].anchorLabel, "Код счетчика")
        XCTAssertEqual(learned[0].labelRel, "LEFT")
    }

    func testFormatDetailedApiErrorValidationErrorsDataAndSafeHops() {
        let richBody = """
        {
          "Message": "Не удалось обновить заявку. Причина: Произошла одна или несколько ошибок.",
          "ValidationErrors": ["Не заполнено обязательное поле Счётчик"],
          "Data": {"Field4024": "Ожидалось число", "AuthToken": "hidden-token", "StackTrace": "skip-me"}
        }
        """
        let formatted = IntraDomainLogic.formatDetailedApiError(
            status: 400,
            rawBody: richBody,
            stage: "основное сохранение",
            sentKeys: ["StatusId", "Comment"]
        )
        XCTAssertTrue(formatted.contains("HTTP 400"))
        XCTAssertTrue(formatted.contains("Не заполнено обязательное поле Счётчик"))
        XCTAssertTrue(formatted.contains("Field4024: Ожидалось число"))
        XCTAssertFalse(formatted.contains("hidden-token"))
        XCTAssertFalse(formatted.contains("skip-me"))
        XCTAssertFalse(formatted.contains("Произошла одна или несколько ошибок."))

        let genericOnly = IntraDomainLogic.formatDetailedApiError(
            status: 400,
            rawBody: "{\"Message\":\"Произошла одна или несколько ошибок.\"}",
            stage: "отдельная смена статуса",
            sentKeys: ["StatusId"]
        )
        XCTAssertTrue(genericOnly.contains("Произошла одна или несколько ошибок."))

        XCTAssertTrue(IntraDomainLogic.isSafeIntermediateHopStatus("В работе"))
        XCTAssertTrue(IntraDomainLogic.isSafeIntermediateHopStatus(" направлен си "))
        XCTAssertTrue(IntraDomainLogic.isSafeIntermediateHopStatus("Доведена до СП"))

        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Отклонена"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Закрыта"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Требуется подмена"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Ожидание Согаз"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Эскалировано УСП"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Сервис печати восстановлен"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("Доработка ОК"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus("СПВ"))
        XCTAssertFalse(IntraDomainLogic.isSafeIntermediateHopStatus(""))
    }

    func testMergeActiveWithAppCompletedRepairedPreservesMetadata() {
        let active = TicketItem(
            id: 501, name: "Замена узла", descriptionPreview: "p",
            statusId: 2, statusName: "В работе", priorityId: 1, priorityName: "Норм",
            serviceName: "ТО", creatorName: "Иванов", createdText: "01.12.2026",
            changedText: "02.12.2026", changedRaw: "2026-12-02T10:00:00",
            deadlineText: "05.12.2026", deadlineRaw: "2026-12-05T18:00:00",
            isOverdue: false, attachmentCount: 1, hasHadRepairedStatus: false, isLifetimeChecked: true,
            categories: "Ремонт", typeName: "Выезд", isClosed: false, isRejected: false,
            hasAvrAttached: true, isObserverTicket: false, typeId: 44, serviceId: 9
        )
        let localDoneOnly = TicketItem(
            id: 502, name: "Проверка", descriptionPreview: "p2",
            statusId: 21, statusName: "Починил", priorityId: 2, priorityName: "Высокий",
            serviceName: "Выездной сервис", creatorName: "Петров", createdText: "01.12.2026",
            changedText: "02.12.2026", changedRaw: "2026-12-02T12:00:00",
            deadlineText: "04.12.2026", deadlineRaw: "2026-12-04T18:00:00",
            isOverdue: false, attachmentCount: 2, hasHadRepairedStatus: true, isLifetimeChecked: true,
            categories: "Картридж", typeName: "Доставка", isClosed: true, isRejected: false,
            hasAvrAttached: true, isObserverTicket: false, typeId: 77, serviceId: 12
        )
        let merged = IntraDomainLogic.mergeActiveWithAppCompletedRepaired(
            activeTickets: [active],
            appCompletedRepaired: [active, localDoneOnly]
        )
        XCTAssertEqual(merged.count, 2)

        let m1 = merged.first { $0.id == 501 }
        XCTAssertEqual(m1?.typeId, 44)
        XCTAssertEqual(m1?.serviceId, 9)
        XCTAssertEqual(m1?.categories, "Ремонт")
        XCTAssertEqual(m1?.typeName, "Выезд")
        XCTAssertEqual(m1?.deadlineRaw, "2026-12-05T18:00:00")
        XCTAssertEqual(m1?.hasAvrAttached, true)
        XCTAssertEqual(m1?.hasHadRepairedStatus, true)

        let m2 = merged.first { $0.id == 502 }
        XCTAssertEqual(m2?.typeId, 77)
        XCTAssertEqual(m2?.serviceId, 12)
        XCTAssertEqual(m2?.categories, "Картридж")
        XCTAssertEqual(m2?.typeName, "Доставка")
        XCTAssertEqual(m2?.isClosed, true)
        XCTAssertEqual(m2?.hasAvrAttached, true)
        XCTAssertEqual(m2?.deadlineRaw, "2026-12-04T18:00:00")
    }

    func testSerialMatchesTicketNormalizationAndMismatch() {
        XCTAssertTrue(IntraDomainLogic.serialMatchesTicket(scanned: "cng9d4vOg3", expected: "CNG9D4V0G3"))
        XCTAssertTrue(IntraDomainLogic.serialMatchesTicket(scanned: "  CNG9D4VОG3  ", expected: "CNG9D4V0G3"))
        XCTAssertFalse(IntraDomainLogic.serialMatchesTicket(scanned: "CNG9D4V0G3", expected: "CNG9D4V0G4"))
        XCTAssertFalse(IntraDomainLogic.serialMatchesTicket(scanned: "", expected: "CNG9D4V0G3"))
        XCTAssertFalse(IntraDomainLogic.serialMatchesTicket(scanned: "CNG9D4V0G3", expected: ""))
    }

    func testIntraConfigAppVersionFallback() {
        XCTAssertEqual(IntraConfig.fallbackAppVersion, "2.20.0")
        XCTAssertFalse(IntraConfig.fallbackAppVersion.lowercased().hasPrefix("v"))
        XCTAssertFalse(IntraConfig.appVersion.isEmpty)
    }

    func testStormPrism500ThemesAccentsStructuresContrastAndLegacyMigration() {
        XCTAssertEqual(StormHyperionTheme.allCases.count, 13)
        XCTAssertEqual(StormHyperionAccent.allCases.count, 13)
        XCTAssertEqual(StormNavigationStructure.allCases.count, 5)
        XCTAssertEqual(StormNavigationStructure.allCases.map(\.rawValue), ["s1", "s2", "s3", "s4", "s5"])
        XCTAssertEqual(StormNavigationStructure.from(rawValue: nil), .s1)
        XCTAssertEqual(StormNavigationStructure.from(rawValue: "s3"), .s3)
        XCTAssertEqual(StormNavigationStructure.from(rawValue: "unknown"), .s1)
        XCTAssertEqual(IntraThemeStorage.resolveStructure(storedStructure: nil), .s1)
        XCTAssertEqual(IntraThemeStorage.resolveStructure(storedStructure: "s5"), .s5)
        XCTAssertEqual(IntraTypography.familyName, "Century Gothic")

        XCTAssertEqual(StormHyperionTheme.t03.displayName, "STORM MIDNIGHT")
        XCTAssertTrue(StormHyperionTheme.t03.isDark)
        XCTAssertEqual(StormHyperionTheme.t01.displayName, "STORM DAY")
        XCTAssertEqual(StormHyperionTheme.t05.displayName, "STORM ELEMENTS")
        XCTAssertEqual(StormHyperionTheme.t05.bgHex, 0xEFEDE4)
        XCTAssertEqual(StormHyperionTheme.t05.bg2Hex, 0xE4E1D5)
        XCTAssertEqual(StormHyperionTheme.t13.displayName, "STORM CITY")
        XCTAssertEqual(StormHyperionAccent.violet.hex, 0x7C3AED)
        XCTAssertEqual(StormHyperionAccent.violet.vividDarkSurfaceHex, 0x8B5CF6)
        XCTAssertEqual(StormHyperionAccent.violet.displayName, "Фиолетовый")
        XCTAssertEqual(StormHyperionAccent.electricBlue.hex, 0x1D4ED8)
        XCTAssertEqual(StormHyperionAccent.electricBlue.displayName, "Синий")
        XCTAssertEqual(StormHyperionAccent.slate.displayName, "Платиновый")
        XCTAssertEqual(StormHyperionAccent.ochre.displayName, "Малиновый")

        for theme in StormHyperionTheme.allCases {
            if theme.isDark {
                XCTAssertEqual(theme.textPrimaryHex, 0xFFFFFF, "\(theme.rawValue) must use pure #FFFFFF text")
            } else {
                XCTAssertEqual(theme.textPrimaryHex, 0x000000, "\(theme.rawValue) must use pure #000000 text")
            }
        }

        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: nil, legacyColorScheme: nil, systemIsDark: false), .t03)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: nil, legacyColorScheme: nil, systemIsDark: true), .t03)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: "invalid", legacyColorScheme: nil, systemIsDark: false), .t03)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: nil, legacyColorScheme: "light", systemIsDark: true), .t01)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: nil, legacyColorScheme: "dark", systemIsDark: false), .t02)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: nil, legacyColorScheme: "system", systemIsDark: false), .t01)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: nil, legacyColorScheme: "system", systemIsDark: true), .t02)
        XCTAssertEqual(IntraThemeStorage.resolveTheme(storedTheme: "t11", legacyColorScheme: "light", systemIsDark: false), .t11)
        XCTAssertEqual(IntraThemeStorage.resolveAccent(storedAccent: nil), .violet)
        XCTAssertEqual(IntraThemeStorage.resolveAccent(storedAccent: "crimson").hex, 0xB91C1C)
    }

    func testRussianNetworkErrorLocalizationAndChangelogSanitization() {
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.timedOut)), "Превышено время ожидания ответа от сервера")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.notConnectedToInternet)), "Нет подключения к интернету")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.networkConnectionLost)), "Соединение с сетью было прервано")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.cannotFindHost)), "Не удалось найти адрес сервера")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.cannotConnectToHost)), "Не удалось подключиться к серверу")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.secureConnectionFailed)), "Не удалось установить защищённое соединение")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.serverCertificateUntrusted)), "Ошибка проверки сертификата безопасности сервера")
        XCTAssertEqual(IntraDomainLogic.localizeNetworkError(URLError(.cancelled)), "Запрос отменён")

        let mixedBody = """
        ### IntraService Mobile 2.16.0
        - Добавлены 13 тем [STORM HYPERION](https://example.com/theme)
        - SHA-256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
        **Full Changelog**: https://github.com/LantaService/IntraService_Mobile/compare/v2.15.0...v2.16.0
        """
        let cleanRu = IntraDomainLogic.sanitizeAndLocalizeChangelog(raw: mixedBody, versionName: "v2.16.0")
        XCTAssertTrue(cleanRu.contains("Добавлены 13 тем STORM HYPERION"))
        XCTAssertFalse(cleanRu.contains("SHA-256"))
        XCTAssertFalse(cleanRu.contains("https://"))
        XCTAssertFalse(cleanRu.contains("IntraService Mobile 2.16.0"))

        let englishOnly = """
        ## What's Changed
        - Fixed background crash on iOS 18
        - SHA256: deadbeef
        """
        let fallbackRu = IntraDomainLogic.sanitizeAndLocalizeChangelog(raw: englishOnly, versionName: "2.16.0")
        XCTAssertTrue(fallbackRu.contains("Обновление до версии 2.16.0"))
        XCTAssertTrue(IntraDomainLogic.isVersion("v2.17.0", newerThan: "2.16.0"))
        XCTAssertFalse(IntraDomainLogic.isVersion("2.16.0", newerThan: "2.16.0"))
    }

    func testFormUrlEncodeEncodesAllReservedCharacters() {
        let raw = "a+b&c=d/e?f#g%h i"
        let encoded = IntraApiClient.formUrlEncode(raw)
        XCTAssertEqual(encoded, "a%2Bb%26c%3Dd%2Fe%3Ff%23g%25h%20i")
        let pass = "P@ss+w0rd&1=2/3"
        let passEnc = IntraApiClient.formUrlEncode(pass)
        XCTAssertFalse(passEnc.contains("+"))
        XCTAssertFalse(passEnc.contains("&"))
        XCTAssertFalse(passEnc.contains("="))
        XCTAssertFalse(passEnc.contains("/"))
    }

    func testGeoLocationValidatorRejectsNegativeAccuracySimulatedAndStaleFixes() {
        let now = Date(timeIntervalSince1970: 1_765_000_000)
        XCTAssertEqual(
            GeoLocationValidator.validateFix(
                latitude: 55.75, longitude: 37.61, horizontalAccuracy: -1,
                timestamp: now, now: now, isSimulated: false
            ),
            .invalidAccuracy
        )
        XCTAssertEqual(
            GeoLocationValidator.validateFix(
                latitude: 55.75, longitude: 37.61, horizontalAccuracy: 12,
                timestamp: now, now: now, isSimulated: true
            ),
            .simulatedLocation
        )
        XCTAssertEqual(
            GeoLocationValidator.validateFix(
                latitude: 55.75, longitude: 37.61, horizontalAccuracy: 12,
                timestamp: now.addingTimeInterval(-125), now: now, isSimulated: false
            ),
            .staleLocation
        )
        XCTAssertNil(
            GeoLocationValidator.validateFix(
                latitude: 55.75, longitude: 37.61, horizontalAccuracy: 15,
                timestamp: now.addingTimeInterval(-10), now: now, isSimulated: false
            )
        )
        let prevMs = Int64(now.timeIntervalSince1970 * 1000) - 60_000
        let nowMs = Int64(now.timeIntervalSince1970 * 1000)
        XCTAssertTrue(
            GeoLocationValidator.isTeleportation(
                from: 55.7558, prevLon: 37.6173, prevTimestampMs: prevMs,
                toLat: 55.8200, toLon: 37.6173, nowMs: nowMs
            )
        )
    }

    func testAvrCounterParserHandlesNfdCyrillicSlicing() {
        // Decomposed NFD characters: е + U+0308 (ё) and и + U+0306 (й)
        let nfdLine = "Всего напечатано е\u{0308}кранов и\u{0306} счетчик = 45678"
        let res = AvrCounterParser.extractCounterFromLines([nfdLine])
        XCTAssertEqual(res.value, "45678")
    }

    func testSpvVsRepairedIsAtTargetAndOfflineTracking() {
        XCTAssertFalse(
            IntraDomainLogic.isDetailAtTargetStatus(
                detailStatusId: 21,
                detailStatusName: "Починил",
                targetStatusId: 99,
                targetStatusName: "Сервис печати восстановлен"
            )
        )
        XCTAssertTrue(
            IntraDomainLogic.isDetailAtTargetStatus(
                detailStatusId: 99,
                detailStatusName: "Сервис печати восстановлен",
                targetStatusId: 99,
                targetStatusName: "Сервис печати восстановлен"
            )
        )
        XCTAssertFalse(
            IntraDomainLogic.isRepairedStatusTarget(
                newStatusId: 99,
                repairedStatusId: 21,
                targetStatusName: "Сервис печати восстановлен"
            )
        )
        XCTAssertTrue(
            IntraDomainLogic.isRepairedStatusTarget(
                newStatusId: 21,
                repairedStatusId: 21,
                targetStatusName: "Починил"
            )
        )
    }

    func testOfflineStorePerUserIdScopingAndOrphanedPhotoCleanup() throws {
        XCTAssertEqual(OfflineStore.outboxFolderName(userId: 10, taskId: 500), "u_10_task_500")
        XCTAssertEqual(OfflineStore.outboxFolderName(userId: 20, taskId: 500), "u_20_task_500")

        let u1Url = OfflineStore.shared.outboxPhotoURL(userId: 10, taskId: 500, fileName: "a.jpg")
        let u2Url = OfflineStore.shared.outboxPhotoURL(userId: 20, taskId: 500, fileName: "a.jpg")
        XCTAssertNotEqual(u1Url, u2Url)
        XCTAssertTrue(u1Url.path.contains("u_10_task_500"))
        XCTAssertTrue(u2Url.path.contains("u_20_task_500"))

        let tmp1 = OfflineStore.shared.tempUploadsDir.appendingPathComponent("test_orphan_1.jpg")
        let tmp2 = OfflineStore.shared.tempUploadsDir.appendingPathComponent("test_orphan_2.jpg")
        try Data([1, 2, 3]).write(to: tmp1)
        try Data([4, 5, 6]).write(to: tmp2)
        defer {
            OfflineStore.shared.removeOutboxEntry(userId: 9991, taskId: 8881)
            OfflineStore.shared.removeTempUploadFile(at: tmp1)
            OfflineStore.shared.removeTempUploadFile(at: tmp2)
        }

        let entry1 = PendingOutboxEntry(
            taskId: 8881, userId: 9991, taskTitle: "T", newStatusId: nil, repairedStatusName: "Починил",
            ticketSnapshot: nil, userComment: "", counterValue: "", serialNumber: "", photoCounts: [:],
            geoSnapshot: nil, recordedAtEpochMs: 1, recordedAtText: "01.01.2026 10:00",
            attemptCount: 1, lastError: nil,
            photos: [PendingOutboxPhotoRef(id: "1", fileName: "p1.jpg", nameWithoutExt: "p1", documentType: .avr)]
        )
        _ = OfflineStore.shared.stageAndSaveOutboxEntry(entry1, sourcePhotoURLs: [tmp1])
        let staged1 = OfflineStore.shared.outboxPhotoURL(userId: 9991, taskId: 8881, fileName: "p1.jpg")
        XCTAssertTrue(FileManager.default.fileExists(atPath: staged1.path))

        let entry2 = PendingOutboxEntry(
            taskId: 8881, userId: 9991, taskTitle: "T", newStatusId: nil, repairedStatusName: "Починил",
            ticketSnapshot: nil, userComment: "", counterValue: "", serialNumber: "", photoCounts: [:],
            geoSnapshot: nil, recordedAtEpochMs: 2, recordedAtText: "01.01.2026 10:01",
            attemptCount: 1, lastError: nil,
            photos: [PendingOutboxPhotoRef(id: "2", fileName: "p2.jpg", nameWithoutExt: "p2", documentType: .avr)]
        )
        _ = OfflineStore.shared.stageAndSaveOutboxEntry(entry2, sourcePhotoURLs: [tmp2])
        let staged2 = OfflineStore.shared.outboxPhotoURL(userId: 9991, taskId: 8881, fileName: "p2.jpg")
        XCTAssertFalse(FileManager.default.fileExists(atPath: staged1.path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: staged2.path))
    }

    func testEquipmentScannerExplicitSerialWithRegulatoryAndAdjacentLines() {
        let regulatoryRes = EquipmentScanParser.extractLabeledSerialFromOcrLines([
            "Regulatory Model Number: BOISB-1801-00",
            "IMDA Standards DB104921 S/N: CNG9D4V0G3"
        ])
        XCTAssertEqual(regulatoryRes?.serialNumber, "CNG9D4V0G3")

        let pairedRes = EquipmentScanParser.extractLabeledSerialFromOcrLines([
            "Серийный номер продукта",
            "VNC3B65037"
        ])
        XCTAssertEqual(pairedRes?.serialNumber, "VNC3B65037")
    }

    func testPrinterModelCatalogNormalization() {
        XCTAssertEqual(
            PrinterModelCatalog.normalizePrinterModel("hewlett-packard  LaserJet M404dn s/n CNG9D4V0G3"),
            "HP LaserJet M404dn"
        )
        XCTAssertEqual(
            PrinterModelCatalog.normalizePrinterModel("katyusha M247"),
            "Катюша M247"
        )
        let keys = PrinterModelCatalog.extractBrandAndModelKey("Konica Minolta bizhub C250i")
        XCTAssertEqual(keys.brandKey, "konica minolta")
        XCTAssertTrue(keys.modelKey.contains("bizhubc250i"))
    }

    func testEngineerGlobalSearchExcludesManagerTabs() {
        func mkItem(_ id: Int, _ name: String) -> TicketItem {
            TicketItem(
                id: id, name: name, descriptionPreview: "", statusId: 1, statusName: "В работе",
                priorityId: nil, priorityName: "", serviceName: "", creatorName: "",
                createdText: "", changedText: "", changedRaw: "", deadlineText: "",
                isOverdue: false, attachmentCount: 0, hasHadRepairedStatus: false, isLifetimeChecked: true
            )
        }
        let buckets: [TicketTab: [TicketItem]] = [
            .inWork: [mkItem(1, "Alpha принтер")],
            .completed: [mkItem(2, "Alpha МФУ")],
            .requiresDocument: [],
            .observer: [mkItem(3, "Alpha наблюдатель")],
            .closed: [mkItem(4, "Alpha закрытая")],
            .rejected: [mkItem(5, "Alpha отклонена")]
        ]
        let engSearch = IntraCustomFieldsLogic.computeUnifiedBucketsAndSearch(
            buckets: buckets,
            selectedTab: .inWork,
            searchQuery: "alpha",
            searchScopedToTab: false,
            allowedTabs: [.inWork, .completed, .requiresDocument]
        )
        XCTAssertEqual(engSearch.totalSearchMatches, 2)
        XCTAssertEqual(engSearch.visible.map(\.id), [1, 2])
        XCTAssertEqual(engSearch.counts[.observer], 0)
        XCTAssertEqual(engSearch.counts[.closed], 0)
        XCTAssertEqual(engSearch.counts[.rejected], 0)
    }

    func testManualCropLearningBackoffAndSanitizedSession() {
        let crop = NormalizedCounterRect(left: 0.2, top: 0.3, right: 0.5, bottom: 0.4)
        let learned = DocumentOcrLayoutEngine.buildLearningItemsOnSave(
            snapshots: [],
            finalBwCounter: "98765",
            finalColorCounter: "",
            finalSerial: "",
            manualCropRect: crop,
            manualCropDocType: .avr
        )
        XCTAssertEqual(learned.count, 1)
        XCTAssertEqual(learned[0].source, "crop")
        XCTAssertEqual(learned[0].docType, "AVR")
        XCTAssertEqual(learned[0].bbox, crop)

        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 1), 20_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 2), 40_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 5), 300_000)
        XCTAssertEqual(IntraDomainLogic.computeOutboxBackoffMs(attemptCount: 8), 300_000)

        let session = UserSession(
            baseUrl: IntraConfig.fixedBaseURL,
            login: "eng",
            password: "secret",
            authCookieHeader: nil,
            userId: 1,
            displayName: "Engineer",
            email: nil,
            phone: nil,
            position: nil,
            roleType: nil
        )
        XCTAssertNil(KeychainStorage.sanitizedSessionForDisk(session, persistPassword: false))
        XCTAssertNotNil(KeychainStorage.sanitizedSessionForDisk(session, persistPassword: true))
    }
}
