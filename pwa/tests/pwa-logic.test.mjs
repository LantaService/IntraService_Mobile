import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DeadlineUrgencyDetector,
  VISIBLE_ENGINEER_TABS,
  visibleTabsForUser,
  formatCountSpaced,
  PhotoDocumentTypeLock,
  TaskSaveValidator,
  WarehouseSelectorLogic,
  buildCustomFieldsUpdatePayload,
  buildSubmissionComment,
  compareSerialWithTicket,
  encodeBasicAuth,
  enrichToStatuses,
  extractCustomFieldDisplayOverrides,
  extractCustomFieldValues,
  extractFileTokensFromRaw,
  extractTicketAddress,
  findBestRepairedTarget,
  findBestSpvTarget,
  isSpvStatusName,
  findClosedStatusIds,
  findDocumentRequiredStatusIds,
  findRejectedStatusIds,
  formatDetailedApiError,
  hasIncompletePartRows,
  isAllowedListStatusName,
  isDirectRepairedEligibleStatus,
  isSafeIntermediateHopStatus,
  isPartRowBlank,
  isPartRowComplete,
  isPartRowIncomplete,
  isRejectedStatusName,
  isVpnBlockedHttpStatus,
  isWithinLast30Days,
  computeUnifiedTicketBucketsAndSearch,
  mergeActiveWithAppCompletedRepaired,
  mergeStatusMaps,
  mergeTaskTypeFields,
  needsTaskTypeOptionsFetch,
  parsePaginator,
  parsePartRowsFromFields,
  parseTaskStatusesFlexible,
  parseTaskTypeFields,
  prioritizeStatusTransitions,
  resolveCustomFieldsMeta,
  resolveTabForFilter,
  statusPillVariant,
  thirtyDaysAgoIsoDate
} from '../js/formatters.js';
import {
  buildOcrLearningItemsOnSave,
  clusterBoxesIntoRows,
  extractCounterFromLines,
  extractEnhancedOcrFields,
  extractSerialFromLines,
  isNonSerialLabelCode,
  normalizePrinterSerial,
  resolvePriorityOcrFields
} from '../js/ocrParsers.js';
import { IntraRepository } from '../js/api.js';
import {
  resolveIntraBaseUrl,
  resolveTelemetryBaseUrl
} from '../js/constants.js';
import {
  TelemetryClient,
  formatDateTimeDdMmYyyyHhMm,
  sanitizeTelemetryDetails
} from '../js/telemetry.js';

test('UTF-8 Basic Auth encodes Cyrillic passwords safely', () => {
  const hdr = encodeBasicAuth('инженер', 'Пароль123');
  assert.ok(hdr.startsWith('Basic '));
  const decoded = Buffer.from(hdr.slice(6), 'base64').toString('utf8');
  assert.equal(decoded, 'инженер:Пароль123');
});

test('Status whitelist keeps 4 allowed statuses including В работе', () => {
  assert.equal(isAllowedListStatusName('Доведена до СП'), true);
  assert.equal(isAllowedListStatusName('Направлен СИ'), true);
  assert.equal(isAllowedListStatusName('В работе'), true);
  assert.equal(isAllowedListStatusName('Эскалация Исполнителю'), true);
  assert.equal(isAllowedListStatusName('Починил'), false);
  assert.equal(isAllowedListStatusName('Закрыта'), false);
});

test('findBestRepairedTarget prefers exact Починил', () => {
  const target = findBestRepairedTarget([
    { Id: 10, Name: 'Закрыта' },
    { Id: 22, Name: 'Починил (тест)' },
    { Id: 21, Name: 'Починил' }
  ]);
  assert.equal(target?.Id, 21);
});

test('TaskSaveValidator requires AVR, TestList, and valid 1-9 digit counter', () => {
  const missingAll = TaskSaveValidator.evaluate({
    pendingPhotos: [],
    existingAttachments: [],
    counterValue: '',
    hasChanges: true
  });
  assert.equal(missingAll.isReadyToSave, false);
  assert.deepEqual(missingAll.missingItems(), ['АВР', 'Тест-лист', 'Счётчик копий']);

  const ready = TaskSaveValidator.evaluate({
    pendingPhotos: [
      { documentType: 'AVR' },
      { documentType: 'TEST_LIST' }
    ],
    existingAttachments: [],
    counterValue: '2320',
    hasChanges: true
  });
  assert.equal(ready.isReadyToSave, true);
  assert.equal(TaskSaveValidator.normalizeCounterDigits('2 320 стр'), '2320');
});

test('PhotoDocumentTypeLock enforces 5-minute countdown and prefix rename', () => {
  const t0 = 1_000_000;
  assert.equal(PhotoDocumentTypeLock.canChangeType(t0, t0 + 299_000), true);
  assert.equal(PhotoDocumentTypeLock.canChangeType(t0, t0 + 300_000), false);
  assert.equal(PhotoDocumentTypeLock.renamePrefix('AVR_task1_01', 'TEST_LIST'), 'TestList_task1_01');
});

test('AvrCounterParser resolves HP M1212nf shifted 2320 over 12 and enforces monotonicity', () => {
  // Simulate bowed column where '= 2320' and '= 12' are shifted down by 14px
  const boxes = [
    { text: 'Отпечатано ч/б стр. с копии', left: 20, right: 240, top: 100, bottom: 114 },
    { text: '= 155', left: 320, right: 370, top: 114, bottom: 128 },
    { text: 'Всего напечатано страниц', left: 20, right: 240, top: 122, bottom: 136 },
    { text: '= 2320', left: 320, right: 378, top: 136, bottom: 150 },
    { text: 'Отсканир. стр. АПД на хост', left: 20, right: 240, top: 144, bottom: 158 },
    { text: '= 12', left: 320, right: 365, top: 158, bottom: 172 }
  ];
  const lines = clusterBoxesIntoRows(boxes);
  const res = extractCounterFromLines(lines);
  assert.equal(res?.value, '2320');
});

test('AvrCounterParser rejects total < adjacent sub-counter in Pass 1 & Pass 2', () => {
  const lines = [
    'Отпечатано ч/б стр. с копии = 155',
    'Всего напечатано страниц = 12',
    'Количество копий = 12'
  ];
  const res = extractCounterFromLines(lines);
  assert.equal(res, null);
});

test('EquipmentScanner normalizes O to 0 and skips non-serial label codes', () => {
  assert.equal(normalizePrinterSerial('cng9d4vOg3'), 'CNG9D4V0G3');
  assert.equal(isNonSerialLabelCode('36S2890-004', 'P/N 36S2890-004'), true);
  assert.equal(isNonSerialLabelCode('220-240V', '220-240V 50/60Hz'), true);

  const res = extractSerialFromLines([
    'Сведения о продукте',
    'Серийный номер продукта: CNG9D4VOG3'
  ]);
  assert.equal(res?.serialNumber, 'CNG9D4V0G3');
});

test('extractFileTokensFromRaw handles JSON object, array, and XML', () => {
  assert.equal(extractFileTokensFromRaw('{"FileTokens":"tok1,tok2"}'), 'tok1,tok2');
  assert.equal(extractFileTokensFromRaw('["a","b"]'), 'a,b');
  assert.equal(extractFileTokensFromRaw('<Root><FileTokens>xmlTok</FileTokens></Root>'), 'xmlTok');
  assert.equal(parsePaginator([{ PageCount: 3 }])?.PageCount, 3);
  assert.equal(parsePaginator({ PageCount: 2 })?.PageCount, 2);
});

test('buildSubmissionComment formats Android-compatible sections and merges repaired tab', () => {
  const comment = buildSubmissionComment({
    userComment: 'Заменил термоплёнку',
    counterValue: '2320',
    serialNumber: 'CNG9D4V0G3',
    photoCounts: { AVR: 1, TEST_LIST: 1, CONFIG_LIST: 0 },
    geo: {
      fullAddress: 'г. Химки, 2-й Дачный пер., д. 5',
      entrance: '2',
      latitude: 55.946363,
      longitude: 37.289728,
      accuracyMeters: 25,
      sourceLabel: 'GPS / Комплексная геолокация',
      capturedAtText: '02.12.2026 10:00'
    },
    deferredRecordedAtText: '02.12.2026 10:01'
  });
  assert.ok(comment.includes('Заменил термоплёнку'));
  assert.ok(comment.includes('Счётчик копий (АВР): 2 320'));
  assert.ok(comment.includes('Серийный номер (АВР): CNG9D4V0G3'));
  assert.ok(comment.includes('Документы: АВР (1), Тест-лист (1)'));
  assert.ok(comment.includes('подъезд 2'));
  assert.ok(comment.includes('[Отложенная отправка: попытка от 02.12.2026 10:01]'));

  const merged = mergeActiveWithAppCompletedRepaired(
    [{ id: 100, hasHadRepairedStatus: false }],
    [{ id: 200, hasHadRepairedStatus: true }]
  );
  assert.deepEqual(merged.map((t) => t.id), [100, 200]);

  assert.equal(
    extractTicketAddress('', 'Адрес объекта: г. Москва, ул. Тверская, д. 1', ''),
    'г. Москва, ул. Тверская, д. 1'
  );
});

test('enrichToStatuses resolves blank names and isVpnBlockedHttpStatus detects WAF HTML blocks', () => {
  const catalog = new Map([
    [21, { Id: 21, Name: 'Починил' }],
    [22, { Id: 22, Name: 'В работе' }]
  ]);
  const enriched = enrichToStatuses([{ Id: 22, Name: '' }, { Id: 21, Name: '' }], catalog);
  assert.equal(enriched[0].Name, 'В работе');
  assert.equal(enriched[1].Name, 'Починил');
  assert.equal(findBestRepairedTarget(enriched)?.Id, 21);

  assert.equal(isVpnBlockedHttpStatus(403, 'text/html; charset=utf-8'), true);
  assert.equal(isVpnBlockedHttpStatus(503, 'text/html'), true);
  assert.equal(isVpnBlockedHttpStatus(403, 'application/json; charset=utf-8'), false);
  assert.equal(isVpnBlockedHttpStatus(401, 'application/json'), false);
});

test('2.4.1 workflow eligibility for all 4 statuses, status map merging, and SW cache busting', () => {
  assert.equal(isDirectRepairedEligibleStatus('Доведена до СП'), true);
  assert.equal(isDirectRepairedEligibleStatus('Направлен СИ'), true);
  assert.equal(isDirectRepairedEligibleStatus('В работе'), true);
  assert.equal(isDirectRepairedEligibleStatus('Эскалация Исполнителю'), true);
  assert.equal(isDirectRepairedEligibleStatus('Закрыта'), false);

  const parsedWrapped = parseTaskStatusesFlexible({ TaskStatuses: [{ Id: 11, Name: 'Доведена до СП' }, { Id: 25, Name: 'Починил' }] });
  assert.equal(parsedWrapped.length, 2);
  let statusMap = mergeStatusMaps(new Map(), parsedWrapped);
  // Single-element TaskForm.Statuses must NEVER erase Починил
  statusMap = mergeStatusMaps(statusMap, [{ Id: 11, Name: 'Доведена до СП' }]);
  assert.equal(findBestRepairedTarget(Array.from(statusMap.values()))?.Id, 25);

  const ordered = prioritizeStatusTransitions([
    { Id: 30, Name: 'Приостановлена' },
    { Id: 12, Name: 'Направлен СИ' },
    { Id: 22, Name: 'В работе' }
  ]);
  assert.deepEqual(ordered.map((x) => x.Name), ['В работе', 'Направлен СИ', 'Приостановлена']);

  assert.equal(statusPillVariant('Починил', true), 'emerald');
  assert.equal(statusPillVariant('В работе', true), 'red');
  assert.equal(statusPillVariant('Ожидание запчасти', false), 'amber');
  assert.equal(statusPillVariant('Направлен СИ', false), 'sky');

  const snMatch = compareSerialWithTicket('E75411G1N65997O', 'МФУ Brother', 'S/N: E75411G1N659970');
  assert.equal(snMatch.matchesTicket, true);
  const snMismatch = compareSerialWithTicket('CNG9D4V0G3', 'МФУ Brother', 'S/N: E75411G1N659970');
  assert.equal(snMismatch.matchesTicket, false);
  assert.equal(snMismatch.expectedSerial, 'E75411G1N659970');

  const pwaDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const indexHtml = fs.readFileSync(path.join(pwaDir, 'index.html'), 'utf8');
  const swJs = fs.readFileSync(path.join(pwaDir, 'sw.js'), 'utf8');
  assert.ok(indexHtml.includes('content="light only"'));
  assert.ok(indexHtml.includes('?v=2.14.0'));
  assert.ok(indexHtml.includes('./vendor/leaflet/leaflet.js'));
  assert.ok(swJs.includes("'intra-pwa-2.14.0"));
  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');
  assert.ok(appCss.includes('::-ms-reveal'));
  assert.ok(appCss.includes('width: 210px'));
  assert.ok(appCss.includes('font-weight: 700'));
  assert.ok(swJs.includes("url.pathname.startsWith('/api/')"));
  assert.ok(swJs.includes("url.pathname.startsWith('/intra-api/')"));
  assert.ok(swJs.includes("url.pathname.startsWith('/portal/')"));
  assert.ok(swJs.includes('./js/telemetry.js'));
  assert.ok(swJs.includes('./js/manager-portal.js'));
  assert.ok(swJs.includes("cache: 'no-cache'"));
  assert.ok(swJs.includes('notificationclick'));
});

test('2.8.0 default required test-list/counter for cartridges and noAccess override', () => {
  assert.equal(TaskSaveValidator.isCartridgeCategory('Картриджи'), true);
  assert.equal(TaskSaveValidator.isCartridgeCategory('Замена картриджей', 'ТО', ''), true);
  assert.equal(TaskSaveValidator.isCartridgeCategory('Ремонт МФУ', 'Печать', 'Инцидент'), false);

  const avrOnly = [{ documentType: 'AVR' }];
  // Default behavior (even for Картриджи when noAccess is false): test-list + counter required
  const blocked = TaskSaveValidator.evaluate({
    pendingPhotos: avrOnly,
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: false
  });
  assert.equal(blocked.isReadyToSave, false);
  assert.deepEqual(blocked.missingItems(), ['Тест-лист', 'Счётчик копий']);

  // Only "Нет доступа" (skipTestListAndCounter: true) skips test-list + counter
  const skippedOk = TaskSaveValidator.evaluate({
    pendingPhotos: avrOnly,
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true
  });
  assert.equal(skippedOk.isReadyToSave, true);
  assert.deepEqual(skippedOk.missingItems(), []);

  // Mandatory Repaired selection blocks Save until selected
  const missingRepaired = TaskSaveValidator.evaluate({
    pendingPhotos: avrOnly,
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true,
    requireRepaired: true,
    isRepairedSelected: false
  });
  assert.equal(missingRepaired.isReadyToSave, false);
  assert.deepEqual(missingRepaired.missingItems(), ['Починил']);

  const withRepaired = TaskSaveValidator.evaluate({
    pendingPhotos: avrOnly,
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true,
    requireRepaired: true,
    isRepairedSelected: true
  });
  assert.equal(withRepaired.isReadyToSave, true);
  assert.deepEqual(withRepaired.missingItems(), []);

  const skippedMissingAvr = TaskSaveValidator.evaluate({
    pendingPhotos: [],
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true
  });
  assert.equal(skippedMissingAvr.isReadyToSave, false);
  assert.deepEqual(skippedMissingAvr.missingItems(), ['АВР']);

  const noAccessComment = buildSubmissionComment({
    userComment: 'Нет ключей у охраны',
    noAccess: true
  });
  assert.ok(noAccessComment.includes('Примечание: Нет доступа к оборудованию (тест-лист и счётчик не приложены)'));

  const nowMs = new Date(2026, 11, 3, 15, 0, 0).getTime();
  const tickets = [
    { id: 10, name: 'T10', deadlineRaw: '2026-12-03T15:40:00', deadlineText: '03.12.2026 15:40' },
    { id: 11, name: 'T11', deadlineRaw: '2026-12-03T15:00:30', deadlineText: '03.12.2026 15:00' },
    { id: 12, name: 'T12', deadlineRaw: '2026-12-03T16:45:00', deadlineText: '03.12.2026 16:45' },
    { id: 13, name: 'T13', deadlineRaw: '2026-12-03T15:25:00', deadlineText: '03.12.2026 15:25', isClosed: true },
    { id: 14, name: 'T14', deadlineRaw: '2026-12-03T15:25:00', deadlineText: '03.12.2026 15:25', isObserverTicket: true }
  ];
  const urgent = DeadlineUrgencyDetector.findUrgentDeadlines(tickets, nowMs, new Set(), 60);
  assert.deepEqual(urgent.map((u) => u.ticket.id), [10, 11]);
  const added = DeadlineUrgencyDetector.findNewTickets(new Set([10, 11]), tickets);
  assert.deepEqual(added.map((t) => t.id), [12]);

  const statuses = [
    { Id: 11, Name: 'Доведена до СП' },
    { Id: 18, Name: 'Требуется документ' },
    { Id: 40, Name: 'Закрыта', IsFinal: true }
  ];
  assert.deepEqual(findDocumentRequiredStatusIds(statuses), [18]);
  assert.deepEqual(findClosedStatusIds(statuses), [40]);
  assert.equal(isDirectRepairedEligibleStatus('Требуется документ'), true);
});

test('2.6.0 warehouse auto-filtering, parts rows, 30-day retention, and smart filter tabs', () => {
  const names = [
    'Даулеткалиев Ерлан Сагидулаевич (Оренбург) УТ0000114',
    'Самара СЦ оборудование для сдачи в аренду УТ0000151',
    'Согаз (СЦ МСК, Москва, Академика Сахарова, д. 10) УТ0000086',
    'Склад УСИ РусГидро Власова 51 УТ0000250',
    'Согаз Мед (СЦ МСК, Москва, 2й Южнопортовый проезд УТ0000087',
    'Промсвязьбанк (Москва ,Балчуг 3/2 /Садовническая) УТ0000228',
    'Согаз (г.Москва,Доброслободская 19) УТ0000243',
    'Промсвязьбанк (Москва, Нижегородская, д. 70) УТ0000326',
    'Р-Климат (СЦ МСК, Киржач, ул. Первомайская, д.1) УТ0000092',
    'Промсвязьбанк (СЦ МСК, Славянская пл 2/5) УТ0000213',
    'Коденко Сергей Евгеньевич - Ростов-на-Дону (УСИ) УТ0000321',
    'Шарапов Павел Алексеевич (УСИ) УТ0000288',
    'Качалов Иван (ОТС Сыктывкар) УТ0000245',
    'Хакасия ОТС УТ0000170',
    'Аврамович Эдуард Валерьевич (ОТС) УТ0000229',
    'Заблоцкий Андрей Николаевич (УСИ) УТ0000301',
    'Белоусов Анатолий Алексеевич (ОТС) УТ0000227',
    'Мельников Анатолий Викторович (Екатеринбург) УТ0000100',
    'Краснодар оборудование для сдачи в аренду УТ0000056',
    'Низамутдинов Ренат Сагетдинович (СЦ Краснодар ) УТ0000255',
    'Максименко Владислав Иванович (УСИ) УТ0000265',
    'Р-Климат (СЦ МСК, Москва, ул.Нарвская, д.21) УТ0000091'
  ];
  const wField = {
    id: 105,
    name: 'Инженер ОТС',
    fieldTypeId: 5,
    options: names.map((n, idx) => ({ id: 100 + idx, name: n }))
  };

  const single = WarehouseSelectorLogic.resolveSelection({
    warehouseField: wField,
    engineerDisplayName: 'Даулеткалиев Ерлан',
    otherWarehouse: false
  });
  assert.equal(single.autoSelected, true);
  assert.equal(single.visibleOptions.length, 1);
  assert.ok(single.selectedOption.name.startsWith('Даулеткалиев'));

  const multiField = {
    ...wField,
    options: [...wField.options, { id: 999, name: 'Даулеткалиев Ерлан (Резерв) УТ0000999' }]
  };
  const multi = WarehouseSelectorLogic.resolveSelection({
    warehouseField: multiField,
    engineerDisplayName: 'Даулеткалиев Ерлан Сагидулаевич',
    otherWarehouse: false
  });
  assert.equal(multi.autoSelected, false);
  assert.equal(multi.selectedOption, null);
  assert.equal(multi.visibleOptions.length, 2);

  const generalOnly = WarehouseSelectorLogic.resolveSelection({
    warehouseField: wField,
    engineerDisplayName: 'Воробьёва Ксения',
    otherWarehouse: false
  });
  assert.equal(generalOnly.usingGeneralFallback, true);
  assert.equal(generalOnly.visibleOptions.length, 12);

  const unlocked = WarehouseSelectorLogic.resolveSelection({
    warehouseField: wField,
    engineerDisplayName: 'Воробьёва Ксения',
    otherWarehouse: true
  });
  assert.equal(unlocked.visibleOptions.length, 22);

  const rawJson = {
    Task: {
      Id: 723028,
      Field101: 'CF217A; RM1-0001',
      Field102: 'УТ01; УТ02',
      Field103: '2; 1',
      Data: '<Data><field id="105">100</field></Data>'
    },
    TaskType: {
      Id: 12,
      TaskTypeFields: [
        { Id: 100, Name: 'ОТС', FieldTypeId: 5, TaskTypeComboBoxes: [] },
        { Id: 101, Name: 'Парт-номер (артикул)', FieldTypeId: 1 },
        { Id: 102, Name: 'УТ', FieldTypeId: 1 },
        { Id: 103, Name: 'Количество', FieldTypeId: 7 },
        { Id: 105, Name: 'Инженер ОТС', FieldTypeId: 5, TaskTypeComboBoxes: wField.options.map((o) => ({ Id: o.id, Name: o.name })) }
      ]
    }
  };
  const meta = resolveCustomFieldsMeta({
    typeId: 12,
    serviceId: 3,
    fieldDefs: parseTaskTypeFields(rawJson),
    fieldValues: extractCustomFieldValues(rawJson)
  });
  assert.equal(meta.warehouseField.id, 105);
  const parsedRows = parsePartRowsFromFields(meta);
  assert.equal(parsedRows.length, 2);
  assert.equal(parsedRows[1].partNumber, 'RM1-0001');

  const payload = buildCustomFieldsUpdatePayload({
    meta,
    partRows: parsedRows,
    warehouseOption: wField.options[0],
    includeWarehouse: true
  });
  assert.equal(payload.fieldValues.Field101, 'CF217A; RM1-0001');
  assert.equal(payload.fieldValues.Field103, '2\n1');
  assert.equal(payload.fieldValues.Field105, '100');

  const nowMs = new Date(2026, 11, 3, 12, 0, 0).getTime();
  assert.equal(isWithinLast30Days('2026-11-25T10:00:00', '', nowMs), true);
  assert.equal(isWithinLast30Days('2026-10-01T10:00:00', '', nowMs), false);
  assert.equal(thirtyDaysAgoIsoDate(nowMs).split('-').length, 3);

  assert.equal(resolveTabForFilter('CLOSED', 'WITHOUT_REPAIRED'), 'HAD_REPAIRED');
  assert.equal(resolveTabForFilter('REQUIRES_DOCUMENT', 'HAD_REPAIRED'), 'WITHOUT_REPAIRED');
  assert.equal(resolveTabForFilter('OBSERVER', 'WITHOUT_REPAIRED', 0, 3), 'HAD_REPAIRED');
});

test('2.7.0 rejected status separation, 6 switcher counts, and global search across all tabs', () => {
  assert.equal(isRejectedStatusName('Отклонена'), true);
  assert.equal(isRejectedStatusName('Отменена'), true);
  assert.equal(isRejectedStatusName('Закрыта'), false);

  const catalog = [
    { Id: 1, Name: 'В работе', IsFinal: false },
    { Id: 2, Name: 'Закрыта', IsFinal: true },
    { Id: 3, Name: 'Отклонена', IsFinal: true },
    { Id: 4, Name: 'Отменена', IsFinal: false }
  ];
  assert.deepEqual(findClosedStatusIds(catalog), [2]);
  assert.deepEqual(findRejectedStatusIds(catalog), [3, 4]);

  const buckets = {
    IN_WORK: [{ id: 10, name: 'Замена термопленки', statusName: 'В работе', serviceName: 'Ремонт', categories: '', creatorName: 'Иванов', descriptionPreview: '' }],
    COMPLETED: [{ id: 20, name: 'Принтер HP', statusName: 'Починил', serviceName: 'ТО', categories: '', creatorName: 'Петров', descriptionPreview: '' }],
    REQUIRES_DOCUMENT: [{ id: 30, name: 'Заявка Русклимат #511', statusName: 'Требуется документ', serviceName: 'МФУ', categories: '', creatorName: 'Сидоров', descriptionPreview: '' }],
    OBSERVER: [{ id: 40, name: 'Наблюдение МФУ', statusName: 'Доведена до СП', serviceName: 'МФУ', categories: '', creatorName: 'Козлов', descriptionPreview: '' }],
    CLOSED: [{ id: 50, name: 'Закрытый инцидент', statusName: 'Закрыта', serviceName: 'ТО', categories: '', creatorName: 'Орлов', descriptionPreview: '' }],
    REJECTED: [{ id: 60, name: 'Отклонённая заявка Русклимат', statusName: 'Отклонена', serviceName: 'МФУ', categories: '', creatorName: 'Никитин', descriptionPreview: '' }]
  };

  const idleRes = computeUnifiedTicketBucketsAndSearch({ buckets, selectedTab: 'IN_WORK', searchQuery: '' });
  assert.equal(idleRes.tabCounts.IN_WORK, 1);
  assert.equal(idleRes.tabCounts.REQUIRES_DOCUMENT, 1);
  assert.equal(idleRes.tabCounts.REJECTED, 1);
  assert.deepEqual(idleRes.visibleTickets.map((t) => t.id), [10]);

  const globalSearch = computeUnifiedTicketBucketsAndSearch({
    buckets,
    selectedTab: 'IN_WORK',
    searchQuery: 'русклимат',
    searchScopedToTab: false
  });
  assert.equal(globalSearch.totalSearchMatches, 2);
  assert.equal(globalSearch.tabCounts.REQUIRES_DOCUMENT, 1);
  assert.equal(globalSearch.tabCounts.REJECTED, 1);
  assert.equal(globalSearch.tabCounts.IN_WORK, 0);
  assert.deepEqual(globalSearch.visibleTickets.map((t) => t.id), [30, 60]);

  const scopedSearch = computeUnifiedTicketBucketsAndSearch({
    buckets,
    selectedTab: 'REJECTED',
    searchQuery: 'русклимат',
    searchScopedToTab: true
  });
  assert.deepEqual(scopedSearch.visibleTickets.map((t) => t.id), [60]);
});

test('2.9.0 detailed API error formatting and dual B/W + color counters', () => {
  const errText = formatDetailedApiError(
    500,
    JSON.stringify({
      Message: 'Произошла одна или несколько ошибок.',
      InnerException: { ExceptionMessage: 'Не заполнен обязательный параметр Инженер ОТС' },
      ModelState: { Field105: ['Ожидалось целое число'] }
    }),
    { stage: 'основное сохранение', sentKeys: ['StatusId', 'Field105'] }
  );
  assert.ok(errText.includes('HTTP 500'));
  assert.ok(errText.includes('Не заполнен обязательный параметр Инженер ОТС'));
  assert.ok(errText.includes('Field105: Ожидалось целое число'));
  assert.ok(!errText.includes('Произошла одна или несколько ошибок.'));

  const singleComment = buildSubmissionComment({ userComment: 'Готово', counterValue: '358' });
  assert.ok(singleComment.includes('Счётчик копий (АВР): 358'));

  const dualComment = buildSubmissionComment({
    userComment: 'Цветное МФУ',
    counterValue: '14250',
    colorCounterValue: '6300'
  });
  assert.ok(dualComment.includes('Счётчик копий (чёрно-белый): 14 250'));
  assert.ok(dualComment.includes('Счётчик копий (цветной): 6 300'));

  const meta = resolveCustomFieldsMeta({
    typeId: 12,
    serviceId: 3,
    fieldDefs: parseTaskTypeFields({
      TaskType: {
        TaskTypeFields: [
          { Id: 201, Name: 'Счётчик ч/б', FieldTypeId: 2 },
          { Id: 202, Name: 'Цветной счётчик', FieldTypeId: 2 },
          { Id: 105, Name: 'Инженер ОТС', FieldTypeId: 5, TaskTypeComboBoxes: [{ Id: 100, Name: 'Склад 1' }] }
        ]
      }
    }),
    fieldValues: {}
  });
  assert.equal(meta.bwCounterField?.id, 201);
  assert.equal(meta.colorCounterField?.id, 202);

  const payload = buildCustomFieldsUpdatePayload({
    meta,
    warehouseOption: { id: 100, name: 'Склад 1' },
    includeWarehouse: true,
    counterValue: '14 250',
    colorCounterValue: '6300'
  });
  assert.equal(payload.fieldValues.Field201, '14250');
  assert.equal(payload.fieldValues.Field202, '6300');
  assert.ok(payload.numericFieldKeys.includes('Field201'));
  assert.ok(payload.numericFieldKeys.includes('Field202'));
  assert.ok(payload.numericFieldKeys.includes('Field105'));
  assert.ok(payload.humanFallbackLines.some((l) => l.includes('Склад (Инженер ОТС): Склад 1')));
});

test('2.9.2 incomplete part rows require all 3 fields and block save', () => {
  const complete = { partNumber: 'Тестовый товар 1', ut: 'УТ111111', quantity: '17' };
  const missingQty = { partNumber: 'Тестовый товар 2', ut: 'УТ222222', quantity: '' };
  const zeroQty = { partNumber: 'Тестовый товар 3', ut: 'УТ333333', quantity: '0' };
  const blank = { partNumber: '', ut: '', quantity: '' };

  assert.equal(isPartRowComplete(complete), true);
  assert.equal(isPartRowIncomplete(complete), false);
  assert.equal(isPartRowComplete(missingQty), false);
  assert.equal(isPartRowIncomplete(missingQty), true);
  assert.equal(isPartRowComplete(zeroQty), false);
  assert.equal(isPartRowIncomplete(zeroQty), true);
  assert.equal(isPartRowBlank(blank), true);
  assert.equal(isPartRowIncomplete(blank), false);
  assert.equal(hasIncompletePartRows([complete, missingQty]), true);
  assert.equal(hasIncompletePartRows([complete, blank]), false);

  const blocked = TaskSaveValidator.evaluate({
    pendingPhotos: [{ documentType: 'AVR' }],
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true,
    requireRepaired: true,
    isRepairedSelected: true,
    hasIncompletePartRows: true
  });
  assert.equal(blocked.isReadyToSave, false);
  assert.deepEqual(blocked.missingItems(), ['Товары (Парт-номер, УТ, Количество)']);

  const meta = resolveCustomFieldsMeta({
    typeId: 12,
    serviceId: 3,
    fieldDefs: parseTaskTypeFields({
      TaskType: {
        TaskTypeFields: [
          { Id: 101, Name: 'Парт-номер (артикул)', FieldTypeId: 1 },
          { Id: 102, Name: 'УТ', FieldTypeId: 1 },
          { Id: 103, Name: 'Количество', FieldTypeId: 7 }
        ]
      }
    }),
    fieldValues: {}
  });
  const payload = buildCustomFieldsUpdatePayload({
    meta,
    partRows: [complete, missingQty, zeroQty, blank],
    warehouseOption: null,
    includeWarehouse: false
  });
  assert.equal(payload.fieldValues.Field101, 'Тестовый товар 1');
  assert.equal(payload.fieldValues.Field102, 'УТ111111');
  assert.equal(payload.fieldValues.Field103, '17');
});

test('2.9.3 _buildItemsFromTasks handles active status without opts/statusName ReferenceError', () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map([
    [
      'intra_pwa_repaired_history_user_42',
      JSON.stringify({ '664289|2026-12-04T10:00:00': true })
    ]
  ]);
  globalThis.localStorage = {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    }
  };
  try {
    const repo = new IntraRepository();
    repo.session = { userId: 42 };
    repo.statusesById = new Map([
      [26, { Id: 26, Name: 'Доведена до СП' }],
      [17, { Id: 17, Name: 'Починил' }]
    ]);
    const items = repo._buildItemsFromTasks(
      [
        {
          Id: 664289,
          Name: 'Test',
          StatusId: 26,
          StatusName: 'Доведена до СП',
          Changed: '2026-12-04T10:00:00'
        }
      ],
      { applyAllowedStatusFilter: true, includeClosed: false }
    );
    assert.equal(items.length, 1);
    assert.equal(items[0].id, 664289);
    assert.equal(items[0].statusName, 'Доведена до СП');
    assert.equal(items[0].hasHadRepairedStatus, false);
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevStorage;
    }
  }
});

test('2.9.4 _headers omits extra CORS headers and _request distinguishes timeout / CORS / TLS diagnostics', async () => {
  const repo = new IntraRepository();
  const hdrs = repo._headers('Basic dGVzdDp0ZXN0');
  assert.equal('Device-Name' in hdrs, false);
  assert.equal('Device-Version' in hdrs, false);
  assert.equal(hdrs.Accept, 'application/json');
  assert.equal(hdrs.Authorization, 'Basic dGVzdDp0ZXN0');

  assert.equal(resolveIntraBaseUrl(), 'https://intraservice-mobile.lantaservice.ru/intra-api');
  assert.equal(resolveTelemetryBaseUrl(), 'https://intraservice-mobile.lantaservice.ru');

  const prevFetch = globalThis.fetch;
  try {
    // 1. Timeout -> TIMEOUT_..., isVpnSuspected === false
    globalThis.fetch = async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'AbortError';
      throw err;
    };
    await assert.rejects(
      () => repo._request('api/user?getcurrentuserinfo=true', { explicitAuth: 'Basic dGVzdDp0ZXN0', timeoutMs: 2000 }),
      (err) => {
        assert.match(err.diagnostic, /^TIMEOUT_26s \| api\/user/);
        assert.equal(err.isVpnSuspected, false);
        return true;
      }
    );

    // 2. Network TypeError on CORS API + no-cors probe succeeds -> CORS_BLOCKED, isVpnSuspected === false
    globalThis.fetch = async (url, opts) => {
      if (opts && opts.mode === 'no-cors') return { type: 'opaque', ok: false, status: 0 };
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(
      () => repo._request('api/user?getcurrentuserinfo=true', { explicitAuth: 'Basic dGVzdDp0ZXN0', timeoutMs: 1000 }),
      (err) => {
        assert.match(err.diagnostic, /^CORS_BLOCKED \|/);
        assert.equal(err.isVpnSuspected, false);
        return true;
      }
    );

    // 3. Network TypeError on CORS API + no-cors probe fails -> TLS_OR_NETWORK_BLOCKED, isVpnSuspected === true
    globalThis.fetch = async () => {
      throw new TypeError('Load failed');
    };
    await assert.rejects(
      () => repo._request('api/user?getcurrentuserinfo=true', { explicitAuth: 'Basic dGVzdDp0ZXN0', timeoutMs: 1000 }),
      (err) => {
        assert.match(err.diagnostic, /^TLS_OR_NETWORK_BLOCKED \|/);
        assert.equal(err.isVpnSuspected, true);
        return true;
      }
    );

    // 4. TelemetryClient uses default https://intraservice-mobile.lantaservice.ru and strips secrets
    let telemetryFetchCalls = 0;
    let lastTelemetryUrl = '';
    let lastTelemetryBody = '';
    globalThis.fetch = async (url, init) => {
      telemetryFetchCalls += 1;
      lastTelemetryUrl = String(url || '');
      lastTelemetryBody = String(init?.body || '');
      return { ok: true };
    };
    const sent = await TelemetryClient.logEvent({
      eventType: 'LOGIN_ERROR',
      login: 'm.petukhov',
      message: 'test',
      details: { password: 'secret', authorization: 'Basic xxx', reason: 'timeout' }
    });
    assert.equal(sent, true);
    assert.equal(telemetryFetchCalls, 1);
    assert.equal(lastTelemetryUrl, 'https://intraservice-mobile.lantaservice.ru/api/telemetry/log');
    assert.equal(lastTelemetryBody.includes('secret'), false);
    assert.equal(lastTelemetryBody.includes('Basic xxx'), false);
    assert.equal(lastTelemetryBody.includes('timeout'), true);
  } finally {
    globalThis.fetch = prevFetch;
  }

  assert.equal(formatDateTimeDdMmYyyyHhMm(new Date(2026, 11, 8, 9, 5)), '08.12.2026 09:05');
  const sanitized = sanitizeTelemetryDetails({ password: '123', token: 'abc', authorization: 'Basic x', okField: 'ok' });
  assert.deepEqual(sanitized, { okField: 'ok' });
});

test('2.10.0 structured ticket info fields resolve combo/text and bottom Починил button needs no checkbox', () => {
  const raw = {
    Task: {
      Id: 750001,
      Field301: 501,
      Field302: '300000, Россия, Тульская обл, г Тула, ул Тургеневская, д 5A',
      Field303: 'Lexmark CS943de',
      Field304: '50800HP705647',
      Field305: '<p>Заменить фьюзер<br/>Проверить печать</p>',
      Field306: 'Мальцев Иван Алексеевич',
      Field307: '+79809387061'
    },
    TaskType: {
      TaskTypeFields: [
        { Id: 301, Name: 'Юридические лица', FieldTypeId: 5, TaskTypeComboBoxes: [{ Id: 501, Name: 'ПАО Промсвязьбанк' }] },
        { Id: 302, Name: 'Полный адрес', FieldTypeId: 1 },
        { Id: 303, Name: 'Модель аппарата', FieldTypeId: 1 },
        { Id: 304, Name: 'Серийный номер (важно)', FieldTypeId: 1 },
        { Id: 305, Name: 'Итог исследования проблемы', FieldTypeId: 1 },
        { Id: 306, Name: 'ФИО', FieldTypeId: 1 },
        { Id: 307, Name: 'Номер телефона', FieldTypeId: 1 }
      ]
    }
  };
  const fieldDefs = parseTaskTypeFields(raw);
  const fieldValues = extractCustomFieldValues(raw);
  const displayOverrides = extractCustomFieldDisplayOverrides(raw);
  const meta = resolveCustomFieldsMeta({ typeId: 12, serviceId: 3, fieldDefs, fieldValues, displayOverrides });

  assert.equal(meta.clientName, 'ПАО Промсвязьбанк');
  assert.equal(meta.fullAddress, '300000, Россия, Тульская обл, г Тула, ул Тургеневская, д 5A');
  assert.equal(meta.deviceModel, 'Lexmark CS943de');
  assert.equal(meta.deviceSerial, '50800HP705647');
  assert.equal(meta.whatToDo, 'Заменить фьюзер\nПроверить печать');
  assert.equal(meta.contactName, 'Мальцев Иван Алексеевич');
  assert.equal(meta.contactPhone, '+79809387061');

  const ready = TaskSaveValidator.evaluate({
    pendingPhotos: [{ documentType: 'TEST_LIST' }, { documentType: 'AVR' }],
    existingAttachments: [],
    counterValue: '12500',
    hasChanges: true,
    skipTestListAndCounter: false,
    requireRepaired: false,
    isRepairedSelected: true,
    hasIncompletePartRows: false
  });
  assert.equal(ready.isReadyToSave, true);
  assert.deepEqual(ready.missingItems(), []);
});

test('2.10.1 flexible XML attributes, CDATA, FieldValues array, TaskTypes plural and counter hydration', () => {
  const raw = {
    Task: {
      Id: 664289,
      Data: '<Data><field id="1226" /><field id="1227" /><field id="302" name="Полный адрес" type="1"><![CDATA[Москва, ул. Ленина, 10]]></field><field id="303" value="Kyocera M2040dn" /><field id="1307" /><Field4024>2920</Field4024></Data>',
      Field4025: 145,
      FieldValues: [
        { FieldId: 304, Value: 'VNC3B65037' },
        { FieldId: 301, Value: '501', DisplayValue: 'ООО ЛантаСервис' }
      ]
    },
    TaskTypes: [
      {
        Id: 12,
        TaskTypeFields: [
          { Id: 301, Name: 'Юридические лица', FieldTypeId: 5, TaskTypeComboBoxes: [] },
          { Id: 302, Name: 'Полный адрес', FieldTypeId: 1 },
          { Id: 303, Name: 'Модель аппарата', FieldTypeId: 1 },
          { Id: 304, Name: 'Серийный номер (важно)', FieldTypeId: 1 },
          { Id: 4024, Name: 'Счётчик ч/б', FieldTypeId: 2 },
          { Id: 4025, Name: 'Цветной счётчик', FieldTypeId: 2 }
        ]
      }
    ]
  };
  const defs = parseTaskTypeFields(raw, 12);
  assert.equal(defs.length, 6);
  assert.equal(needsTaskTypeOptionsFetch(defs), true);

  const merged = mergeTaskTypeFields(defs, [
    { id: 301, name: 'Юридические лица', fieldTypeId: 5, options: [{ id: 501, name: 'ООО ЛантаСервис' }] }
  ]);
  assert.equal(needsTaskTypeOptionsFetch(merged), false);

  const vals = extractCustomFieldValues(raw);
  assert.equal(vals[1226], undefined);
  assert.equal(vals[1227], undefined);
  assert.equal(vals[1307], undefined);
  const overrides = extractCustomFieldDisplayOverrides(raw);
  const meta = resolveCustomFieldsMeta({
    typeId: 12,
    serviceId: 3,
    fieldDefs: merged,
    fieldValues: vals,
    displayOverrides: overrides,
    fallbackWhatToDo: 'Замена термоблока',
    fallbackContactName: 'Иванов Иван',
    fallbackContactPhone: '+79001112233'
  });
  assert.equal(meta.clientName, 'ООО ЛантаСервис');
  assert.equal(meta.fullAddress, 'Москва, ул. Ленина, 10');
  assert.equal(meta.deviceModel, 'Kyocera M2040dn');
  assert.equal(meta.deviceSerial, 'VNC3B65037');
  assert.equal(meta.whatToDo, 'Замена термоблока');
  assert.equal(meta.contactName, 'Иванов Иван');
  assert.equal(meta.contactPhone, '+79001112233');
  assert.equal(meta.initialBwCounter, '2920');
  assert.equal(meta.initialColorCounter, '145');
});

test('2.10.2 detail cache skips heavy tasktype on cached schema and deduplicates concurrent loads', async () => {
  const { IntraRepository } = await import('../js/api.js');
  const repo = new IntraRepository();
  repo.session = { userId: 7, login: 'eng', password: 'pw', displayName: 'Инженер Тест' };
  const calls = [];
  repo._request = async (path) => {
    calls.push(path);
    await new Promise((r) => setTimeout(r, 20));
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          Task: {
            Id: 9001,
            Name: 'Тест ускорения',
            ServiceId: 88,
            TypeId: 1039,
            StatusId: 1,
            StatusName: 'В работе',
            Field302: 'Москва, ул. Тверская, 1'
          },
          Statuses: [{ Id: 1, Name: 'В работе' }, { Id: 17, Name: 'Починил' }],
          TaskType: path.includes('tasktype')
            ? {
                Id: 1039,
                TaskTypeFields: [
                  { Id: 302, Name: 'Полный адрес', FieldTypeId: 1 },
                  { Id: 999, Name: 'Пустой комбо', FieldTypeId: 5, TaskTypeComboBoxes: [] }
                ]
              }
            : undefined
        };
      }
    };
  };

  // Concurrent calls to same task deduplicate into a single api/task request (+ at most 1 api/tasktype call)
  const [d1, d2] = await Promise.all([
    repo.loadTicketDetailFast(9001),
    repo.loadTicketDetailFast(9001)
  ]);
  assert.equal(d1.customFieldsMeta.fullAddress, 'Москва, ул. Тверская, 1');
  assert.equal(d2.id, 9001);
  const taskCallsFirst = calls.filter((c) => c.startsWith('api/task/9001'));
  const ttCallsFirst = calls.filter((c) => c.startsWith('api/tasktype/'));
  assert.equal(taskCallsFirst.length, 1);
  assert.equal(ttCallsFirst.length, 1);

  // Forced refresh on already-cached schema skips heavy `tasktype` include AND never refetches api/tasktype
  const d3 = await repo.loadTicketDetailFast(9001, { forceRefresh: true });
  assert.equal(d3.customFieldsMeta.fullAddress, 'Москва, ул. Тверская, 1');
  const taskCallsAfter = calls.filter((c) => c.startsWith('api/task/9001'));
  const ttCallsAfter = calls.filter((c) => c.startsWith('api/tasktype/'));
  assert.equal(taskCallsAfter.length, 2);
  assert.equal(taskCallsAfter[1].includes('tasktype'), false);
  assert.equal(ttCallsAfter.length, 1);
});

test('2.11.0 in-app Manager Portal role routing, portal URL normalization, and surname pills', async () => {
  const {
    isAdminRole,
    isManagerRole,
    shouldOpenManagerPortal,
    shortSurnameLabel
  } = await import('../js/manager-portal.js');
  const { normalizePortalBaseUrl } = await import('../js/constants.js');

  assert.equal(normalizePortalBaseUrl('app.lantaservice.com/'), 'https://app.lantaservice.com');
  assert.equal(normalizePortalBaseUrl('http://127.0.0.1:8080///'), 'http://127.0.0.1:8080');
  assert.equal(normalizePortalBaseUrl(''), '');

  const eng = { role: 'engineer', workspaceMode: 'engineer' };
  const mgr = { role: 'manager', workspaceMode: 'manager' };
  const mgrSwitched = { role: 'manager', workspaceMode: 'engineer' };
  const admDefault = { role: 'admin', workspaceMode: 'manager' };
  const admSwitched = { role: 'admin', workspaceMode: 'engineer' };

  assert.equal(isManagerRole(eng), false);
  assert.equal(shouldOpenManagerPortal(eng), false);

  assert.equal(isManagerRole(mgr), true);
  assert.equal(isAdminRole(mgr), false);
  assert.equal(shouldOpenManagerPortal(mgr), true);
  assert.equal(shouldOpenManagerPortal(mgrSwitched), false);

  assert.equal(isManagerRole(admDefault), true);
  assert.equal(isAdminRole(admDefault), true);
  assert.equal(shouldOpenManagerPortal(admDefault), true);
  assert.equal(shouldOpenManagerPortal(admSwitched), false);

  assert.equal(shortSurnameLabel('Петухов Максим Андреевич', 'm.petukhov'), 'Петухов М.');
  assert.equal(shortSurnameLabel('', 'm.petukhov'), 'm.petukhov');

  const { hasValidCoords } = await import('../js/manager-portal.js');
  assert.equal(hasValidCoords(null, null), false);
  assert.equal(hasValidCoords(undefined, undefined), false);
  assert.equal(hasValidCoords('', ''), false);
  assert.equal(hasValidCoords(0, 0), false);
  assert.equal(hasValidCoords(55.7558, 37.6173), true);
  assert.equal(hasValidCoords(56.0153, 92.8932), true);
  assert.equal(hasValidCoords(95, 37), false);
});

test('all PWA JS modules and service worker pass node --check syntax validation', () => {
  const pwaDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const jsFiles = fs.readdirSync(path.join(pwaDir, 'js'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join(pwaDir, 'js', f));
  jsFiles.push(path.join(pwaDir, 'sw.js'));
  for (const file of jsFiles) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
  assert.ok(jsFiles.length >= 10);
});

test('2.12.4 mobile layout uses full FIO, single-line pills, full-bleed map.html and ProGuard JS bridge', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'pwa/css/app.css'), 'utf8');
  const mapHtml = fs.readFileSync(path.resolve(process.cwd(), 'app/src/main/assets/manager_map/map.html'), 'utf8');
  const proguard = fs.readFileSync(path.resolve(process.cwd(), 'app/proguard-rules.pro'), 'utf8');
  assert.ok(css.includes('.mgr-header-fio'));
  assert.ok(css.includes('.mgr-live-layout.sheet-full .mgr-map-pane { flex: 0 0 46px; min-height: 0; overflow: hidden; }'));
  assert.ok(mapHtml.includes('position: fixed;'));
  assert.ok(mapHtml.includes('ResizeObserver'));
  assert.ok(mapHtml.includes('tileerror'));
  assert.ok(mapHtml.includes('window.fitLiveBounds'));
  assert.ok(proguard.includes('@android.webkit.JavascriptInterface'));
});

test('2.12.4 engineer mode shows 3 icon filters with thousands-spaced counts and manager header omits title', () => {
  assert.deepEqual(VISIBLE_ENGINEER_TABS.map((t) => t.key), ['IN_WORK', 'COMPLETED', 'REQUIRES_DOCUMENT']);
  assert.equal(formatCountSpaced(0), '0');
  assert.equal(formatCountSpaced(4), '4');
  assert.equal(formatCountSpaced(999), '999');
  assert.equal(formatCountSpaced(1234), '1\u00A0234');
  assert.equal(formatCountSpaced(12345), '12\u00A0345');
  assert.equal(formatCountSpaced(99999), '99\u00A0999');
  const mpJs = fs.readFileSync(path.resolve(process.cwd(), 'pwa/js/manager-portal.js'), 'utf8');
  assert.ok(!mpJs.includes('<div class="header-title">Отдел менеджера</div>'));
  assert.ok(mpJs.includes('setSession(session)'));
});

test('2.13.0 SPV (Сервис печати восстановлен) target matching, AVR-only readiness, and strict MINE(0) map scope', () => {
  const statuses = [
    { Id: 10, Name: 'Закрыта' },
    { Id: 22, Name: 'Сервис печати восстановлен' },
    { Id: 30, Name: 'Требуется подмена' }
  ];
  const hit = findBestSpvTarget(statuses);
  assert.equal(hit?.Id, 22);
  assert.equal(isSpvStatusName('Сервис печати восстановлен'), true);
  assert.equal(isSpvStatusName('Починил'), false);

  // SPV requires AVR only (skipTestListAndCounter = true)
  const spvNoAvr = TaskSaveValidator.evaluate({
    pendingPhotos: [],
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true,
    requireRepaired: false,
    isRepairedSelected: true
  });
  assert.equal(spvNoAvr.isReadyToSave, false);

  const spvWithAvr = TaskSaveValidator.evaluate({
    pendingPhotos: [{ documentType: 'AVR' }],
    existingAttachments: [],
    counterValue: '',
    hasChanges: true,
    skipTestListAndCounter: true,
    requireRepaired: false,
    isRepairedSelected: true
  });
  assert.equal(spvWithAvr.isReadyToSave, true);

  // Manager portal MINE scope never falls back to all engineers when empty
  const mpJs = fs.readFileSync(path.resolve(process.cwd(), 'pwa/js/manager-portal.js'), 'utf8');
  assert.ok(!mpJs.includes('!this.managerPrefs?.filterConfigured && selSet.size === 0'));
});

test('2.13.1 strict MINE(0) GPS history scoping, full mobile FIO header, and compact phone filters', () => {
  const mpJs = fs.readFileSync(path.resolve(process.cwd(), 'pwa/js/manager-portal.js'), 'utf8');
  const appJs = fs.readFileSync(path.resolve(process.cwd(), 'pwa/js/app.js'), 'utf8');
  const appCss = fs.readFileSync(path.resolve(process.cwd(), 'pwa/css/app.css'), 'utf8');

  // Strict MINE scope enforcement in GPS History (both request & visibility helpers)
  assert.ok(mpJs.includes('getVisibleGeoHistory()'));
  assert.ok(mpJs.includes('getScopedHistoryEngineers()'));
  assert.ok(mpJs.includes("scope: isMineOnly ? 'mine' : 'all'"));
  assert.ok(mpJs.includes('В списке «Мои» пока нет инженеров'));

  // Mobile header stacks GPS above Manager button and prevents FIO truncation
  assert.ok(appJs.includes('header-mode-stack'));
  assert.ok(appCss.includes('.header-mode-stack.has-mgr-btn'));
  assert.ok(appCss.includes('white-space: normal;'));
  assert.ok(appCss.includes('max-width: 268px;'));
  assert.ok(appCss.includes('min-height: 34px;'));
});

test('2.13.2 managers see all 6 tabs while engineers see 3, and Перенос срока sits between Ticket Info and Documents', () => {
  assert.deepEqual(visibleTabsForUser(false).map((t) => t.key), ['IN_WORK', 'COMPLETED', 'REQUIRES_DOCUMENT']);
  assert.deepEqual(visibleTabsForUser(true).map((t) => t.key), [
    'IN_WORK', 'COMPLETED', 'REQUIRES_DOCUMENT', 'OBSERVER', 'CLOSED', 'REJECTED'
  ]);
  const appJs = fs.readFileSync(path.resolve(process.cwd(), 'pwa/js/app.js'), 'utf8');
  const infoIdx = appJs.indexOf('Телефон контактного лица');
  const spvIdx = appJs.indexOf('id="spv-postpone-cb"');
  const docsIdx = appJs.indexOf('<!-- 2. AttachmentsCard');
  const stickyIdx = appJs.indexOf('class="sticky-save-bar"');
  assert.ok(infoIdx > 0 && spvIdx > infoIdx && docsIdx > spvIdx && stickyIdx > docsIdx,
    'spv-postpone-cb must sit between Ticket Info and AttachmentsCard, NOT inside sticky-save-bar');
});

test('2.13.3 strict OCR fallback priority TEST_LIST -> CONFIG_LIST -> AVR, variable stacked layouts, and DB learning', () => {
  // 1. Strict priority TEST_LIST -> CONFIG_LIST -> AVR with independent per-field fallback
  const avrSnap = {
    key: 'p_avr',
    docType: 'AVR',
    bwCounter: { value: '11111', anchorLabel: 'Счетчик', labelRel: 'INLINE', bbox: null },
    colorCounter: null,
    serialNumber: { value: 'AVR000001', anchorLabel: 'S/N', labelRel: 'INLINE', bbox: null },
    normalizedBoxes: []
  };
  const cfgSnap = {
    key: 'p_cfg',
    docType: 'CONFIG_LIST',
    bwCounter: { value: '22222', anchorLabel: 'Total', labelRel: 'LEFT', bbox: null },
    colorCounter: null,
    serialNumber: { value: 'CFG9X88776', anchorLabel: 'Serial Number', labelRel: 'ABOVE', bbox: null },
    normalizedBoxes: []
  };
  const testSnap = {
    key: 'p_test',
    docType: 'TEST_LIST',
    bwCounter: { value: '33333', anchorLabel: 'Total Impressions', labelRel: 'ABOVE', bbox: null },
    colorCounter: { value: '4500', anchorLabel: 'Full Color', labelRel: 'ABOVE', bbox: null },
    serialNumber: null,
    normalizedBoxes: []
  };
  const resolved = resolvePriorityOcrFields([avrSnap, cfgSnap, testSnap]);
  assert.equal(resolved.bwCounter.docType, 'TEST_LIST');
  assert.equal(resolved.bwCounter.match.value, '33333');
  assert.equal(resolved.colorCounter.docType, 'TEST_LIST');
  assert.equal(resolved.colorCounter.match.value, '4500');
  assert.equal(resolved.serialNumber.docType, 'CONFIG_LIST');
  assert.equal(resolved.serialNumber.match.value, 'CFG9X88776');

  // 2. Variable stacked header-above-value positions across Test-List / Config-List
  const boxes = [
    { text: 'Machine Serial Number', x: 0.08, y: 0.72, w: 0.28, h: 0.03 },
    { text: 'VCS8X54321', x: 0.09, y: 0.76, w: 0.20, h: 0.03 },
    { text: 'Total Impressions', x: 0.60, y: 0.20, w: 0.22, h: 0.03 },
    { text: '48215', x: 0.62, y: 0.24, w: 0.12, h: 0.03 },
    { text: 'Full Color', x: 0.78, y: 0.20, w: 0.16, h: 0.03 },
    { text: '12340', x: 0.79, y: 0.24, w: 0.12, h: 0.03 }
  ];
  const enhanced = extractEnhancedOcrFields({
    key: 'k1',
    normalizedBoxes: boxes,
    clusteredLines: [],
    baseCounter: null,
    baseSerial: null,
    docType: 'CONFIG_LIST',
    templates: []
  });
  assert.equal(enhanced.bwCounter?.value, '48215');
  assert.equal(enhanced.colorCounter?.value, '12340');
  assert.equal(enhanced.serialNumber?.value, 'VCS8X54321');

  // 3. Learned DB template matches non-standard label & spatial bbox on future scans
  const customBoxes = [
    { text: 'Код счетчика:', x: 0.10, y: 0.85, w: 0.18, h: 0.03 },
    { text: '77412', x: 0.30, y: 0.85, w: 0.10, h: 0.03 }
  ];
  const learned = buildOcrLearningItemsOnSave({
    snapshots: [{ key: 'p_raw', docType: 'TEST_LIST', bwCounter: null, colorCounter: null, serialNumber: null, normalizedBoxes: customBoxes }],
    finalBwCounter: '77412',
    finalColorCounter: '',
    finalSerial: ''
  });
  assert.equal(learned.length, 1);
  assert.equal(learned[0].docType, 'TEST_LIST');
  assert.equal(learned[0].fieldType, 'COUNTER_BW');
  assert.equal(learned[0].source, 'manual_matched');
  assert.equal(learned[0].anchorLabel, 'Код счетчика');
  assert.equal(learned[0].labelRel, 'LEFT');

  const reused = extractEnhancedOcrFields({
    key: 'k2',
    normalizedBoxes: [
      { text: 'Код счетчика:', x: 0.10, y: 0.85, w: 0.18, h: 0.03 },
      { text: '81905', x: 0.30, y: 0.85, w: 0.10, h: 0.03 }
    ],
    clusteredLines: [],
    baseCounter: null,
    baseSerial: null,
    docType: 'TEST_LIST',
    templates: [{
      docType: 'TEST_LIST',
      fieldType: 'COUNTER_BW',
      anchorLabel: learned[0].anchorLabel,
      labelRel: learned[0].labelRel,
      bbox: learned[0].bbox,
      matchKind: 'exact_model'
    }]
  });
  assert.equal(reused.bwCounter?.value, '81905');
  assert.equal(reused.bwCounter?.source, 'template_anchor');
});

test('2.13.4 save diagnostics, ValidationErrors/Data parsing, and safe intermediate workflow hops', () => {
  const rich = formatDetailedApiError(
    400,
    JSON.stringify({
      Message: 'Не удалось обновить заявку. Причина: Произошла одна или несколько ошибок.',
      ValidationErrors: ['Не заполнено поле Счётчик'],
      Data: { Field4024: 'Пустое значение', AuthToken: 'secret-skip', StackTrace: 'trace-skip' }
    }),
    { stage: 'основное сохранение', sentKeys: ['StatusId', 'Comment'] }
  );
  assert.ok(rich.includes('HTTP 400'));
  assert.ok(rich.includes('Не заполнено поле Счётчик'));
  assert.ok(rich.includes('Field4024: Пустое значение'));
  assert.ok(!rich.includes('secret-skip'));
  assert.ok(!rich.includes('trace-skip'));
  assert.ok(!rich.includes('Произошла одна или несколько ошибок.'));

  const genericOnly = formatDetailedApiError(
    400,
    JSON.stringify({ Message: 'Произошла одна или несколько ошибок.' }),
    { stage: 'отдельная смена статуса', sentKeys: ['StatusId'] }
  );
  assert.ok(genericOnly.includes('Произошла одна или несколько ошибок.'));

  assert.equal(isSafeIntermediateHopStatus('В работе'), true);
  assert.equal(isSafeIntermediateHopStatus(' направлен си '), true);
  assert.equal(isSafeIntermediateHopStatus('Доведена до СП'), true);

  assert.equal(isSafeIntermediateHopStatus('Отклонена'), false);
  assert.equal(isSafeIntermediateHopStatus('Закрыта'), false);
  assert.equal(isSafeIntermediateHopStatus('Требуется подмена'), false);
  assert.equal(isSafeIntermediateHopStatus('Ожидание Согаз'), false);
  assert.equal(isSafeIntermediateHopStatus('Эскалировано УСП'), false);
  assert.equal(isSafeIntermediateHopStatus('Сервис печати восстановлен'), false);
  assert.equal(isSafeIntermediateHopStatus('Доработка ОК'), false);
  assert.equal(isSafeIntermediateHopStatus('СПВ'), false);
  assert.equal(isSafeIntermediateHopStatus(''), false);
});

test('2.14.0 SW reload precache, non-navigation error fallback, and zero geoSnapshot.addressText', () => {
  const pwaDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const swJs = fs.readFileSync(path.join(pwaDir, 'sw.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(pwaDir, 'js', 'app.js'), 'utf8');

  assert.ok(swJs.includes("new Request(u, { cache: 'reload' })"));
  assert.ok(swJs.includes("if (!self.registration.active)"));
  assert.ok(swJs.includes("event.data.type === 'SKIP_WAITING'"));
  assert.ok(!swJs.includes("resp || caches.match('./index.html'"));
  assert.ok(swJs.includes("req.mode === 'navigate'"));

  assert.equal(/geoSnapshot\??\.addressText\b/.test(appJs), false);
});

test('2.14.0 syncTicketsSnapshot includes COMPLETED and uses keepalive: false', async () => {
  const prevFetch = globalThis.fetch;
  let capturedInit = null;
  let capturedBody = null;
  try {
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith('/api/telemetry/tickets')) {
        capturedInit = init;
        capturedBody = JSON.parse(String(init?.body || '{}'));
      }
      return { ok: true };
    };
    const ok = await TelemetryClient.syncTicketsSnapshot({
      login: 'eng1',
      fio: 'Иванов Иван',
      buckets: {
        IN_WORK: [{ id: 1, name: 'Work 1', statusName: 'В работе' }],
        COMPLETED: [{ id: 2, name: 'Done 2', statusName: 'Починил' }],
        REQUIRES_DOCUMENT: [],
        REJECTED: []
      }
    });
    assert.equal(ok, true);
    assert.equal(capturedInit?.keepalive, false);
    const doneEntry = (capturedBody?.tickets || []).find((t) => t.id === 2);
    assert.ok(doneEntry, 'COMPLETED ticket must be included in snapshot');
    assert.equal(doneEntry.bucket, 'COMPLETED');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('2.14.0 attachedFilesSaved is true on Stage 1-3 PUT success before status verify failure', async () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };

  try {
    const scenarios = [
      { name: 'Stage 1', putStatuses: [200] },
      { name: 'Stage 1b', putStatuses: [400, 200], fallbackNames: { Field105: 'Склад 1' } },
      { name: 'Stage 2', putStatuses: [500, 200], fallbackNames: {} },
      {
        name: 'Stage 3',
        putStatuses: [500, 500, 200],
        fallbackNames: {},
        transitions: [{ Id: 12, Name: 'В работе' }]
      }
    ];

    for (const sc of scenarios) {
      const repo = new IntraRepository();
      repo.session = { userId: 7, login: 'eng', password: 'pw' };
      repo.statusesById = new Map([
        [11, { Id: 11, Name: 'Доведена до СП' }],
        [12, { Id: 12, Name: 'В работе' }],
        [21, { Id: 21, Name: 'Починил' }]
      ]);
      const detailResp = {
        Task: { Id: 500, StatusId: 11, StatusName: 'Доведена до СП', Name: 'Printer' },
        Statuses: Array.from(repo.statusesById.values()),
        ToStatuses: sc.transitions || []
      };
      let putIdx = 0;
      repo._request = async (reqPath, opts = {}) => {
        if (reqPath === 'api/TaskFile' && opts.method === 'POST') {
          return { ok: true, status: 200, text: async () => '{"FileTokens":"tok1"}' };
        }
        if (reqPath.startsWith('api/task/500') && opts.method === 'PUT') {
          const st = putIdx < sc.putStatuses.length ? sc.putStatuses[putIdx] : 500;
          putIdx += 1;
          return { ok: st >= 200 && st < 300, status: st, text: async () => (st >= 400 ? '{"Message":"err"}' : '{}') };
        }
        if (reqPath.startsWith('api/task/500')) {
          return { ok: true, status: 200, json: async () => detailResp, text: async () => JSON.stringify(detailResp) };
        }
        return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' };
      };
      repo.transitionTicketStatus = async () => ({});

      await assert.rejects(
        () => repo._uploadFilesAndPutTask({
          taskId: 500,
          newStatusId: 21,
          commentText: 'ok',
          photos: [{ nameWithoutExt: 'AVR_500_01', blob: new Blob(['x'], { type: 'image/jpeg' }) }],
          availableTransitions: sc.transitions || [],
          currentStatusId: 11,
          currentStatusName: 'Доведена до СП',
          customFields: { Field105: '100' },
          customFieldFallbackNames: sc.fallbackNames || {}
        }),
        (err) => {
          assert.equal(err.attachedFilesSaved, true, `${sc.name}: attachedFilesSaved must be true`);
          assert.equal(err.attachedCount, 1, `${sc.name}: attachedCount must be 1`);
          return true;
        }
      );
    }
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('2.14.0 logoutImmediate clears all caches, flags, and calls onLogoutCleanup', () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  try {
    const repo = new IntraRepository();
    repo.session = { userId: 99, login: 'u', password: 'p' };
    repo.lastBuckets = { IN_WORK: [{ id: 1 }] };
    repo.statusesById.set(1, { Id: 1, Name: 'В работе' });
    repo.hasFullStatusCatalog = true;
    repo._bgStatusRefreshStarted = true;
    repo.taskTypeFieldsCache.set('1:1', [{ Id: 10 }]);
    repo.taskTypeFetchedKeys.add('1:1');
    repo._ticketCacheRam = { userId: 99, items: [{ id: 1 }] };
    repo.detailCache.set(1, { id: 1 });
    let cleanupCalled = 0;
    repo.onLogoutCleanup = () => { cleanupCalled += 1; };

    repo.logoutImmediate();

    assert.equal(repo.session, null);
    assert.equal(repo.lastBuckets, null);
    assert.equal(repo.statusesById.size, 0);
    assert.equal(repo.hasFullStatusCatalog, false);
    assert.equal(repo._bgStatusRefreshStarted, false);
    assert.equal(repo.taskTypeFieldsCache.size, 0);
    assert.equal(repo.taskTypeFetchedKeys.size, 0);
    assert.equal(repo._ticketCacheRam, null);
    assert.equal(repo.detailCache.size, 0);
    assert.equal(cleanupCalled, 1);
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});
