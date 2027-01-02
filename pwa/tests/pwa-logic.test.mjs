import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
  isOverdueDate,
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
  normalizeOcrBoxes,
  normalizePrinterSerial,
  resolvePriorityOcrFields
} from '../js/ocrParsers.js';
import { IntraRepository } from '../js/api.js';
import {
  APP_BUILD,
  APP_VERSION,
  bootstrapPortalUrlFromQuery,
  isTrustedPortalUrl,
  normalizePortalBaseUrl,
  resolveIntraBaseUrl,
  resolvePortalBaseUrl,
  resolveTelemetryBaseUrl,
  resolveTelemetryKey
} from '../js/constants.js';
import { StorageService, hasUserId, scrubLegacySecrets } from '../js/storage.js';
import {
  loadPrinterCatalog,
  getPrinterCatalogCount,
  findCatalogPrinterModel,
  normalizePrinterModel,
  detectPrinterBrand
} from '../js/printerCatalog.js';
import { detectGeoTeleportation, selectSafeOverpassAddress } from '../js/geo.js';
import { OCR_OFFLINE_FALLBACK_MESSAGE, extractFallbackCropCounter } from '../js/cameraAndScan.js';
import {
  STORM_ACCENTS,
  STORM_ICON_PACKS,
  STORM_THEMES,
  renderUnifiedSettingsModalHtml
} from '../js/privacyAndTheme.js';
import { getActiveIconPack, setActiveIconPack, svgIcon } from '../js/icons.js';
import {
  TelemetryClient,
  formatDateTimeDdMmYyyyHhMm,
  sanitizeTelemetryDetails
} from '../js/telemetry.js';

const __testsDir = path.dirname(fileURLToPath(import.meta.url));
const pwaDir = path.resolve(__testsDir, '..');
const repoRoot = path.resolve(pwaDir, '..');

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
  assert.ok(indexHtml.includes('content="only dark"'));
  assert.ok(indexHtml.includes('?v=2.20.0'));
  assert.ok(indexHtml.includes('./vendor/leaflet/leaflet.js'));
  assert.ok(swJs.includes("'intra-pwa-2.20.0"));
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

test('2.12.4 mobile layout uses full FIO, 4-tab manager layout, full-bleed map.html and ProGuard JS bridge', () => {
  const css = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');
  const mapHtml = fs.readFileSync(path.join(repoRoot, 'app', 'src', 'main', 'assets', 'manager_map', 'map.html'), 'utf8');
  const proguard = fs.readFileSync(path.join(repoRoot, 'app', 'proguard-rules.pro'), 'utf8');
  assert.ok(css.includes('.mgr-header-fio'));
  assert.ok(css.includes('.mgr-map-full-page'));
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
  const mpJs = fs.readFileSync(path.join(pwaDir, 'js', 'manager-portal.js'), 'utf8');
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
  const mpJs = fs.readFileSync(path.join(pwaDir, 'js', 'manager-portal.js'), 'utf8');
  assert.ok(!mpJs.includes('!this.managerPrefs?.filterConfigured && selSet.size === 0'));
});

test('2.13.1 strict MINE(0) GPS history scoping, full mobile FIO header, and compact phone filters', () => {
  const mpJs = fs.readFileSync(path.join(pwaDir, 'js', 'manager-portal.js'), 'utf8');
  const viewsJs = fs.readFileSync(path.join(pwaDir, 'js', 'listAndDetailViews.js'), 'utf8');
  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');

  // Strict MINE scope enforcement in GPS History (both request & visibility helpers)
  assert.ok(mpJs.includes('getVisibleGeoHistory()'));
  assert.ok(mpJs.includes('getScopedHistoryEngineers()'));
  assert.ok(mpJs.includes("scope: isMineOnly ? 'mine' : 'all'"));
  assert.ok(mpJs.includes('В списке «Мои» пока нет инженеров'));

  // Full non-truncated FIO header & compact full-width filter grid
  assert.ok(viewsJs.includes('list-fio-full'));
  assert.ok(viewsJs.includes('tabs-grid-full'));
  assert.ok(appCss.includes('white-space: normal;'));
  assert.ok(appCss.includes('.tabs-grid-3.tabs-grid-full'));
  assert.ok(appCss.includes('min-height: 36px;'));
});

test('2.13.2 managers see all 6 tabs while engineers see 3, and Перенос срока sits between Ticket Info and Documents', () => {
  assert.deepEqual(visibleTabsForUser(false).map((t) => t.key), ['IN_WORK', 'COMPLETED', 'REQUIRES_DOCUMENT']);
  assert.deepEqual(visibleTabsForUser(true).map((t) => t.key), [
    'IN_WORK', 'COMPLETED', 'REQUIRES_DOCUMENT', 'OBSERVER', 'CLOSED', 'REJECTED'
  ]);
  const viewsJs = fs.readFileSync(path.join(pwaDir, 'js', 'listAndDetailViews.js'), 'utf8');
  const infoIdx = viewsJs.indexOf('Телефон контактного лица');
  const spvIdx = viewsJs.indexOf('id="spv-postpone-cb"');
  const docsIdx = viewsJs.indexOf('<!-- 2. AttachmentsCard');
  const stickyIdx = viewsJs.indexOf('class="sticky-save-bar"');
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
  const viewsJs = fs.readFileSync(path.join(pwaDir, 'js', 'listAndDetailViews.js'), 'utf8');
  const modalsJs = fs.readFileSync(path.join(pwaDir, 'js', 'modals.js'), 'utf8');

  assert.ok(swJs.includes("new Request(u, { cache: 'reload' })"));
  assert.ok(swJs.includes("if (!self.registration.active)"));
  assert.ok(swJs.includes("event.data.type === 'SKIP_WAITING'"));
  assert.ok(!swJs.includes("resp || caches.match('./index.html'"));
  assert.ok(swJs.includes("req.mode === 'navigate'"));

  assert.equal(/geoSnapshot\??\.addressText\b/.test(appJs), false);
  assert.equal(/geoSnapshot\??\.addressText\b/.test(viewsJs), false);
  assert.equal(/geoSnapshot\??\.addressText\b/.test(modalsJs), false);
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

test('2.15.0 P0-014 & P2-014 bootstrapPortalUrlFromQuery rejects untrusted ?vps=, strips ?tk=, and rejects http:// non-localhost', () => {
  assert.equal(normalizePortalBaseUrl('http://evil.example.com'), '');
  assert.equal(normalizePortalBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizePortalBaseUrl('http://localhost:8080'), 'http://localhost:8080');
  assert.equal(normalizePortalBaseUrl('https://intraservice-mobile.lantaservice.ru/'), 'https://intraservice-mobile.lantaservice.ru');
  assert.equal(isTrustedPortalUrl('https://evil.com'), false);
  assert.equal(isTrustedPortalUrl('https://sub.lantaservice.ru'), true);
  assert.equal(isTrustedPortalUrl('https://sub.lantaservice.com'), true);

  const prevWindow = globalThis.window;
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  let replacedUrl = null;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  globalThis.window = {
    location: {
      search: '?vps=https://evil.example.com&tk=secret_tk_value&openTask=42',
      pathname: '/pwa/',
      hash: ''
    },
    history: {
      replaceState: (_s, _t, nextUrl) => { replacedUrl = nextUrl; }
    }
  };
  try {
    bootstrapPortalUrlFromQuery();
    assert.equal(store.has('intra_pwa_portal_base_url'), false);
    assert.equal(resolveTelemetryKey(), '');
    assert.equal(replacedUrl, '/pwa/?openTask=42');

    globalThis.window.location.search = '?vps=https://intraservice-mobile.lantaservice.ru';
    bootstrapPortalUrlFromQuery();
    assert.equal(resolvePortalBaseUrl(), 'https://intraservice-mobile.lantaservice.ru');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('2.15.0 P0-015 & P1-037 StorageService never stores plaintext password in localStorage and handles QuotaExceededError', () => {
  const prevLS = globalThis.localStorage;
  const prevSS = globalThis.sessionStorage;
  const lsMap = new Map();
  const ssMap = new Map();
  let simulateQuotaOnce = false;
  globalThis.localStorage = {
    get length() { return lsMap.size; },
    key: (idx) => Array.from(lsMap.keys())[idx] ?? null,
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => {
      if (simulateQuotaOnce) {
        simulateQuotaOnce = false;
        const e = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      }
      lsMap.set(k, String(v));
    },
    removeItem: (k) => { lsMap.delete(k); }
  };
  globalThis.sessionStorage = {
    getItem: (k) => (ssMap.has(k) ? ssMap.get(k) : null),
    setItem: (k, v) => { ssMap.set(k, String(v)); },
    removeItem: (k) => { ssMap.delete(k); }
  };

  try {
    StorageService.saveRememberedCredentials('eng1', 'TopSecret123', true);
    const rawCreds = JSON.parse(lsMap.get('intra_pwa_remembered_creds'));
    assert.equal('password' in rawCreds, false);
    assert.equal(rawCreds.login, 'eng1');

    // Legacy password in localStorage gets scrubbed automatically
    lsMap.set('intra_pwa_remembered_creds', JSON.stringify({ login: 'eng2', password: 'LegacyPassword', rememberMe: true }));
    lsMap.set('intra_pwa_session', JSON.stringify({ userId: 7, login: 'eng2', password: 'LegacySessionPassword' }));
    scrubLegacySecrets();
    assert.equal('password' in JSON.parse(lsMap.get('intra_pwa_remembered_creds')), false);
    assert.equal('password' in JSON.parse(lsMap.get('intra_pwa_session')), false);

    // saveSession keeps password out of localStorage and clearSession wipes both
    StorageService.saveSession({ userId: 7, login: 'eng2', password: 'RamPassword' });
    assert.equal('password' in JSON.parse(lsMap.get('intra_pwa_session')), false);
    assert.equal(StorageService.loadSession().password, 'RamPassword');
    StorageService.clearSession();
    assert.equal(lsMap.has('intra_pwa_session'), false);
    assert.equal(ssMap.size, 0);

    // QuotaExceededError prunes oldest caches and retries cleanly
    lsMap.set('intra_pwa_details_user_7', '[{"id":1}]');
    simulateQuotaOnce = true;
    StorageService.saveTicketCache(7, [{ id: 101, name: 'Printer', descriptionPreview: 'desc' }]);
    assert.equal(lsMap.has('intra_pwa_details_user_7'), false);
    assert.ok(lsMap.has('intra_pwa_tickets_user_7'));
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
    if (prevSS === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = prevSS;
  }
});

test('2.15.0 P0-017 & P1-062 syncPendingOutboxNow clears photos on attachedFilesSaved, caps 4xx retries, and applies backoff', async () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  const savedEntries = [];
  const origListOutbox = StorageService.listOutbox;
  const origSaveOutbox = StorageService.saveOutboxEntry;
  const origRemoveOutbox = StorageService.removeOutboxEntry;
  try {
    const entry = {
      userId: 5,
      taskId: 801,
      newStatusId: 21,
      newStatusName: 'Починил',
      postponeDeadline: false,
      userComment: 'test',
      counterValue: '1000',
      photoCounts: { AVR: 1, TEST_LIST: 0, CONFIG_LIST: 0 },
      photos: [{ nameWithoutExt: 'AVR_801', blob: new Blob(['x'], { type: 'image/jpeg' }) }],
      attemptCount: 1,
      permanentRetryCount: 0,
      permanentFailure: false,
      filesUploaded: false
    };
    StorageService.listOutbox = async () => [{ ...entry }];
    StorageService.saveOutboxEntry = async (rec) => { savedEntries.push(rec); return rec; };
    StorageService.removeOutboxEntry = async () => true;

    const repo = new IntraRepository();
    repo.session = { userId: 5, login: 'eng', password: 'pw' };
    // Simulate Stage 1 upload succeeded (attachedFilesSaved=true) then HTTP 400 status error
    repo._uploadFilesAndPutTask = async () => {
      const err = new Error('HTTP 400');
      err.status = 400;
      err.attachedFilesSaved = true;
      throw err;
    };

    await repo.syncPendingOutboxNow();
    assert.equal(savedEntries.length, 1);
    assert.equal(savedEntries[0].filesUploaded, true);
    assert.equal(savedEntries[0].photos.length, 0);
    assert.equal(savedEntries[0].permanentRetryCount, 1);
    assert.equal(savedEntries[0].permanentFailure, false);
    assert.ok(savedEntries[0].nextRetryAtMs >= Date.now() + 15000);

    // Second 4xx error hits MAX_PERMANENT_AUTO_RETRIES=1 -> marks permanentFailure=true
    StorageService.listOutbox = async () => [{ ...savedEntries[0], nextRetryAtMs: 0 }];
    await repo.syncPendingOutboxNow();
    assert.equal(savedEntries[1].permanentFailure, true);

    // Subsequent auto sync skips permanentFailure entries
    let uploadCalls = 0;
    repo._uploadFilesAndPutTask = async () => { uploadCalls += 1; };
    StorageService.listOutbox = async () => [{ ...savedEntries[1], nextRetryAtMs: 0 }];
    await repo.syncPendingOutboxNow();
    assert.equal(uploadCalls, 0);
  } finally {
    StorageService.listOutbox = origListOutbox;
    StorageService.saveOutboxEntry = origSaveOutbox;
    StorageService.removeOutboxEntry = origRemoveOutbox;
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('2.15.0 P0-018, P1-063 & P0-027 SPV outbox roundtrip, _recordCompletedLocallyIfRepaired, and _verifyAndEnsureTargetStatus', async () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  const origRecordCompleted = StorageService.recordAppCompletedRepaired;
  let recordedCompleted = 0;
  StorageService.recordAppCompletedRepaired = () => { recordedCompleted += 1; return []; };

  try {
    const repo = new IntraRepository();
    repo.session = { userId: 10, login: 'eng', password: 'pw' };
    repo.statusesById.set(21, { Id: 21, Name: 'Починил' });
    repo.statusesById.set(22, { Id: 22, Name: 'Сервис печати восстановлен' });

    const detail = {
      id: 901,
      name: 'Printer fault',
      description: 'desc',
      repairedStatusId: 21,
      repairedStatusName: 'Починил',
      spvStatusId: 22,
      spvStatusName: 'Сервис печати восстановлен',
      isCurrentlyRepaired: true,
      isCurrentlySpv: false,
      statusId: 21,
      statusName: 'Починил'
    };

    // _recordCompletedLocallyIfRepaired must NOT record SPV as repaired
    assert.equal(repo._recordCompletedLocallyIfRepaired(detail, 22, { postponeDeadline: true }), false);
    assert.equal(repo._recordCompletedLocallyIfRepaired(detail, 22, { postponeDeadline: false }), false);
    assert.equal(recordedCompleted, 0);
    assert.equal(repo._recordCompletedLocallyIfRepaired(detail, 21, { postponeDeadline: false }), true);
    assert.equal(recordedCompleted, 1);

    // _verifyAndEnsureTargetStatus must NOT treat isCurrentlyRepaired as already at SPV target, and must send dynamic SPV comment
    const sentBodies = [];
    let fetchCount = 0;
    repo.loadTicketDetailFast = async () => {
      fetchCount += 1;
      if (fetchCount === 1) {
        return { ...detail, statusId: 21, statusName: 'Починил', isCurrentlyRepaired: true, isCurrentlySpv: false };
      }
      return { ...detail, statusId: 22, statusName: 'Сервис печати восстановлен', isCurrentlyRepaired: false, isCurrentlySpv: true };
    };
    repo._sendTaskPutStage = async (_id, _stage, body) => {
      sentBodies.push(body);
      return { ok: true, status: 200 };
    };
    await repo._verifyAndEnsureTargetStatus(901, 22, { targetStatusName: 'Сервис печати восстановлен' });
    assert.equal(sentBodies.length, 1);
    assert.ok(sentBodies[0].Comment.includes('Сервис печати восстановлен'));
    assert.ok(!sentBodies[0].Comment.includes('«Починил»'));
  } finally {
    StorageService.recordAppCompletedRepaired = origRecordCompleted;
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('2.15.0 P1-049 & P2-025 isOverdueDate Safari formats and engineer search hiding manager tabs', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0); // 28 Dec 2026 12:00 local
  assert.equal(isOverdueDate('2026-12-28 11:00:00', now), true);
  assert.equal(isOverdueDate('2026-12-28 13:00:00', now), false);
  assert.equal(isOverdueDate('2026-12-28', now), false); // Same day is end-of-day, not 03:00 MSK
  assert.equal(isOverdueDate('2026-12-27', now), true);
  assert.equal(isOverdueDate(`/Date(${new Date(2026, 11, 28, 10, 0, 0).getTime()})/`, now), true);

  const buckets = {
    IN_WORK: [{ id: 1, name: 'HP LaserJet' }],
    COMPLETED: [{ id: 2, name: 'HP M404' }],
    REQUIRES_DOCUMENT: [],
    OBSERVER: [{ id: 3, name: 'HP Secret Observer' }],
    CLOSED: [{ id: 4, name: 'HP Secret Closed' }],
    REJECTED: [{ id: 5, name: 'HP Secret Rejected' }]
  };
  const engRes = computeUnifiedTicketBucketsAndSearch({
    buckets,
    selectedTab: 'IN_WORK',
    searchQuery: 'HP',
    isManager: false
  });
  assert.deepEqual(engRes.visibleTickets.map((t) => t.id), [1, 2]);
  assert.equal(engRes.totalSearchMatches, 2);

  const mgrRes = computeUnifiedTicketBucketsAndSearch({
    buckets,
    selectedTab: 'IN_WORK',
    searchQuery: 'HP',
    isManager: true
  });
  assert.equal(mgrRes.totalSearchMatches, 5);
});

test('2.15.0 P1-043, P1-064, P1-065, P1-044 OCR 1200-box cap, printerCatalog, year filter, and geo safety', () => {
  const many = Array.from({ length: 450 }, (_, i) => ({
    text: `Box${i}`,
    left: 10,
    top: i * 2,
    right: 50,
    bottom: i * 2 + 1
  }));
  const normalized = normalizeOcrBoxes(many, 1000, 1000);
  assert.equal(normalized.length, 450);

  // Explicit S/N label overrides regulatory line marker filter
  assert.equal(isNonSerialLabelCode('ABC12345', 'S/N: ABC12345 regulatory 220-240V', true), false);
  const snRes = extractSerialFromLines(['S/N:', 'CNG9D4V0G3']);
  assert.equal(snRes?.serialNumber, 'CNG9D4V0G3');

  // Crop counter fallback ignores calendar years 1990..2035 and dates
  assert.equal(extractFallbackCropCounter('28.12.2026 2026 14:35'), null);
  assert.equal(extractFallbackCropCounter('2026 42510'), '42510');

  // Printer model normalization
  assert.equal(detectPrinterBrand('Киосера ecosys m2040dn'), 'Kyocera');
  assert.equal(normalizePrinterModel('Hewlett-Packard laser jet Pro M404dn'), 'HP LaserJet Pro M404dn');

  // Geo teleportation check ignores accuracy, Overpass requires <=25m or street match
  const prevGeo = { latitude: 55.7558, longitude: 37.6173, capturedAtEpochMs: 1000000 };
  assert.equal(detectGeoTeleportation(prevGeo, 55.90, 37.6173, 1000000 + 30000), true);
  assert.equal(selectSafeOverpassAddress([
    { center: { lat: 55.7563, lon: 37.6173 }, tags: { 'addr:housenumber': '99', 'addr:street': 'Другая улица' } }
  ], 55.7558, 37.6173, 'Тверская улица'), null);
  assert.equal(selectSafeOverpassAddress([
    { center: { lat: 55.75585, lon: 37.6173 }, tags: { 'addr:housenumber': '12', 'addr:street': 'Тверская улица' } }
  ], 55.7558, 37.6173, 'Тверская улица')?.houseNumber, '12');
});

test('2.15.0 P0-012, P1-036, P1-070 Service Worker 502/503 cache fallback, SWR, and version sync', () => {
  const swJs = fs.readFileSync(path.join(pwaDir, 'sw.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(pwaDir, 'index.html'), 'utf8');
  const sideStore = JSON.parse(fs.readFileSync(path.join(pwaDir, 'sidestore-source.json'), 'utf8'));

  assert.equal(APP_VERSION, '2.20.0');
  assert.equal(APP_BUILD, 61);
  assert.ok(swJs.includes("const CACHE_NAME = 'intra-pwa-2.20.0';"));
  assert.ok(swJs.includes("const OCR_CACHE_NAME = 'intra-pwa-ocr-cache-1';"));
  assert.ok(swJs.includes('./js/modals.js'));
  assert.ok(swJs.includes('./js/listAndDetailViews.js'));
  assert.ok(swJs.includes('if (resp && resp.ok)'));
  assert.ok(swJs.includes('staleWhileRevalidate'));
  assert.ok(swJs.includes('cacheFirstOcr'));
  assert.ok(indexHtml.includes('Content-Security-Policy'));
  assert.ok(!indexHtml.includes('user-scalable=no'));
  assert.ok(indexHtml.includes('app.js?v=2.20.0'));
  assert.equal(sideStore.apps[0].versions[0].version, '2.20.0');
  assert.equal(sideStore.apps[0].versions[0].buildVersion, '61');
  assert.equal(
    sideStore.apps[0].versions[0].downloadURL,
    'https://github.com/LantaService/IntraService_Mobile/releases/download/2.20.0/IntraService-Mobile-iOS-2.20.0.ipa'
  );
  for (const v of sideStore.apps[0].versions) {
    assert.match(v.date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  }
});

test('2.15.0 P2-016 hasUserId(0) and IndexedDB outbox + detail_cache + bucket_cache roundtrip', async () => {
  assert.equal(hasUserId(0), true);
  assert.equal(hasUserId('0'), true);
  assert.equal(hasUserId(42), true);
  assert.equal(hasUserId(null), false);
  assert.equal(hasUserId(undefined), false);
  assert.equal(hasUserId(''), false);
  assert.equal(hasUserId('   '), false);

  const prevLS = globalThis.localStorage;
  const prevIDB = globalThis.indexedDB;
  const lsMap = new Map();
  globalThis.localStorage = {
    get length() { return lsMap.size; },
    key: (idx) => Array.from(lsMap.keys())[idx] ?? null,
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); }
  };

  // Lightweight in-memory fake IndexedDB supporting objectStores, keyPath, indexes, getAll, getAllKeys, put, delete, clear
  const storesData = new Map();
  const storesMeta = new Map();
  function makeReq(executor) {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.error = err;
        req.onerror?.({ target: req });
      }
    });
    return req;
  }
  function makeStoreProxy(name) {
    const map = storesData.get(name);
    const meta = storesMeta.get(name);
    const keyOf = (val) => val?.[meta.keyPath];
    return {
      keyPath: meta.keyPath,
      createIndex(idxName, idxKeyPath) {
        meta.indexes.set(idxName, idxKeyPath);
      },
      index(idxName) {
        const idxKeyPath = meta.indexes.get(idxName);
        return {
          getAll(filterVal) {
            return makeReq(() => Array.from(map.values()).filter((row) => row?.[idxKeyPath] === filterVal));
          },
          getAllKeys(filterVal) {
            return makeReq(() =>
              Array.from(map.entries())
                .filter(([, row]) => row?.[idxKeyPath] === filterVal)
                .map(([k]) => k)
            );
          }
        };
      },
      put(val) {
        return makeReq(() => {
          const k = keyOf(val);
          map.set(k, structuredClone(val));
          return k;
        });
      },
      get(key) {
        return makeReq(() => (map.has(key) ? structuredClone(map.get(key)) : undefined));
      },
      getAll() {
        return makeReq(() => Array.from(map.values()).map((v) => structuredClone(v)));
      },
      delete(key) {
        return makeReq(() => {
          map.delete(key);
          return undefined;
        });
      },
      clear() {
        return makeReq(() => {
          map.clear();
          return undefined;
        });
      }
    };
  }
  const fakeDb = {
    objectStoreNames: {
      contains: (name) => storesMeta.has(name)
    },
    createObjectStore(name, opts = {}) {
      storesMeta.set(name, { keyPath: opts.keyPath, indexes: new Map() });
      storesData.set(name, new Map());
      return makeStoreProxy(name);
    },
    deleteObjectStore(name) {
      storesMeta.delete(name);
      storesData.delete(name);
    },
    transaction(storeNames) {
      const names = Array.isArray(storeNames) ? storeNames : [storeNames];
      const tx = {
        oncomplete: null,
        onerror: null,
        error: null,
        objectStore(name) {
          if (names.length > 0 && !names.includes(name)) throw new Error(`Unknown store in tx: ${name}`);
          return makeStoreProxy(name);
        }
      };
      setTimeout(() => {
        tx.oncomplete?.({ target: tx });
      }, 0);
      return tx;
    },
    close() {}
  };
  let upgraded = false;
  globalThis.indexedDB = {
    open() {
      const req = { result: fakeDb, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        try {
          if (!upgraded) {
            upgraded = true;
            req.onupgradeneeded?.({ target: req, currentTarget: { transaction: fakeDb.transaction([]) } });
          }
          req.onsuccess?.({ target: req });
        } catch (err) {
          req.error = err;
          req.onerror?.({ target: req });
        }
      });
      return req;
    }
  };

  try {
    StorageService.resetDbConnection();

    // 1. localStorage operations with userId === 0
    StorageService.saveTicketCache(0, [{ id: 10, name: 'ZeroUserTicket', descriptionPreview: 'desc' }]);
    assert.equal(StorageService.loadTicketCache(0).length, 1);
    StorageService.saveBucketCache(0, { IN_WORK: [{ id: 10, name: 'ZeroUserTicket' }], COMPLETED: [] });
    assert.equal(StorageService.loadBucketCache(0).IN_WORK[0].id, 10);
    StorageService.recordAppCompletedRepaired(0, { id: 11, name: 'RepairedZero' });
    assert.equal(StorageService.loadAppCompletedRepaired(0)[0].id, 11);
    StorageService.saveRepairedHistoryMap(0, { '11|2026': true });
    assert.equal(StorageService.loadRepairedHistoryMap(0)['11|2026'], true);
    StorageService.saveNotifSeenIds(0, [10, 12], true);
    assert.deepEqual(StorageService.loadNotifSeenIds(0), { seeded: true, ids: [10, 12] });
    StorageService.saveAlertedDeadlines(0, ['10:dl1']);
    assert.deepEqual(StorageService.loadAlertedDeadlines(0), ['10:dl1']);

    // 2. IndexedDB bucket_cache roundtrip for userId === 0
    await new Promise((r) => setTimeout(r, 20));
    const asyncBuckets = await StorageService.loadBucketCacheAsync(0);
    assert.equal(asyncBuckets?.IN_WORK?.[0]?.id, 10);

    // 3. IndexedDB outbox roundtrip for userId === 0 (and isolation from userId === 1)
    await StorageService.saveOutboxEntry({ userId: 0, taskId: 501, userComment: 'zero-user', recordedAtEpochMs: 100 });
    await StorageService.saveOutboxEntry({ userId: 1, taskId: 502, userComment: 'one-user', recordedAtEpochMs: 200 });
    const zeroOutbox = await StorageService.listOutbox(0);
    assert.equal(zeroOutbox.length, 1);
    assert.equal(zeroOutbox[0].taskId, 501);
    assert.equal(zeroOutbox[0].storageKey, '0:501');
    const allOutbox = await StorageService.listOutbox(null);
    assert.equal(allOutbox.length, 2);
    assert.equal(await StorageService.removeOutboxEntry(0, 501), true);
    assert.equal((await StorageService.listOutbox(0)).length, 0);
    assert.equal((await StorageService.listOutbox(1)).length, 1);

    // 4. IndexedDB detail_cache roundtrip for userId === 0
    StorageService.saveDetailEntry(0, { id: 701, name: 'DetailZero', history: ['drop-me'] }, 1000);
    StorageService.saveDetailEntry(1, { id: 702, name: 'DetailOne', history: ['drop-me'] }, 2000);
    await new Promise((r) => setTimeout(r, 20));
    // Clear in-memory mirror to force real IndexedDB read
    StorageService.resetDbConnection();
    const zeroDetails = await StorageService.loadDetailCacheAsync(0);
    assert.equal(zeroDetails.length, 1);
    assert.equal(zeroDetails[0].id, 701);
    assert.deepEqual(zeroDetails[0].history, []);

    assert.equal(await StorageService.clearDetailCache(0), true);
    StorageService.resetDbConnection();
    assert.equal((await StorageService.loadDetailCacheAsync(0)).length, 0);
    assert.equal((await StorageService.loadDetailCacheAsync(1)).length, 1);
  } finally {
    StorageService.resetDbConnection();
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
    if (prevIDB === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = prevIDB;
  }
});

test('2.15.0 P2-026, P2-015 & P0-015 app.js decomposition < 3000 lines, dead listeners removed, and passwordInput cleared on logout', () => {
  const appJs = fs.readFileSync(path.join(pwaDir, 'js', 'app.js'), 'utf8');
  const modalsJs = fs.readFileSync(path.join(pwaDir, 'js', 'modals.js'), 'utf8');
  const viewsJs = fs.readFileSync(path.join(pwaDir, 'js', 'listAndDetailViews.js'), 'utf8');

  const appLineCount = appJs.split(/\r?\n/).length;
  assert.ok(appLineCount < 3000, `app.js must be < 3000 lines (including STORM PRISM 5.0.0 hooks), got ${appLineCount}`);

  assert.ok(modalsJs.includes('export function renderModalView('));
  assert.ok(viewsJs.includes('export function renderListHtml('));
  assert.ok(viewsJs.includes('export function renderDetailHtml('));
  assert.ok(viewsJs.includes('export function renderDetailBodyHtml('));

  const deadIds = [
    'toggle-status-btn',
    'toggle-repaired-btn',
    'toggle-history-btn',
    'toggle-geo-btn',
    'show-all-history-btn',
    'copy-geo-addr-btn'
  ];
  for (const id of deadIds) {
    assert.equal(appJs.includes(id), false, `dead listener ${id} must be removed from app.js`);
  }

  assert.ok(appJs.includes("state.passwordInput = ''"), 'app.js must clear state.passwordInput on logout/cleanup');
  assert.ok(modalsJs.includes("state.passwordInput = ''"), 'modals.js LOGOUT_CONFIRM must clear state.passwordInput');
});

test('2.15.1 PWA RBAC guards, ManagerPortalController.destroy() full state cleanup, and manager telemetry suppression', async () => {
  const {
    ManagerPortalController,
    isAdminRole,
    isManagerRole,
    shouldOpenManagerPortal
  } = await import('../js/manager-portal.js');

  const engSession = { role: 'engineer', workspaceMode: 'engineer' };
  assert.equal(isManagerRole(engSession), false);
  assert.equal(shouldOpenManagerPortal(engSession), false);
  assert.equal(isAdminRole(engSession), false);

  const mgrEngMode = { role: 'manager', workspaceMode: 'engineer' };
  assert.equal(isManagerRole(mgrEngMode), true);
  assert.equal(shouldOpenManagerPortal(mgrEngMode), false);
  assert.equal(isAdminRole(mgrEngMode), false);

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onToast: () => {}
  });
  ctrl.session = { role: 'admin', login: 'adm', portalToken: 'tok', portalBaseUrl: 'https://example.test' };
  ctrl.engineers = [{ login: 'eng1' }];
  ctrl.geoHistory = [{ id: 1, lat: 55.75, lon: 37.61 }];
  ctrl.logs = [{ id: 10, message: 'log' }];
  ctrl.managerPrefs = { filterConfigured: true, selectedLogins: ['eng1'] };
  ctrl.directoryMeta = { totalCount: 1 };
  ctrl.teamScope = 'MINE';
  ctrl.selectMode = true;
  ctrl.draftSelectedSet = new Set(['eng1']);
  ctrl.selectedEngineerLogin = 'eng1';
  ctrl.liveSearch = 'test';
  ctrl.geoFilterLogin = 'eng1';
  ctrl.geoFilterDate = '2026-12-28';
  ctrl.geoFilterSearch = 'Moscow';
  ctrl.error = 'err';
  ctrl.tab = 'ADMIN_LOGS';
  ctrl.savingPrefs = true;
  ctrl.syncingDirectory = true;
  ctrl.loading = true;
  ctrl.lastUpdated = '12:00';

  ctrl.destroy();

  assert.equal(ctrl.session, null);
  assert.deepEqual(ctrl.engineers, []);
  assert.deepEqual(ctrl.geoHistory, []);
  assert.deepEqual(ctrl.logs, []);
  assert.deepEqual(ctrl.managerPrefs, { filterConfigured: false, selectedLogins: [] });
  assert.equal(ctrl.directoryMeta, null);
  assert.equal(ctrl.teamScope, 'AUTO');
  assert.equal(ctrl.selectMode, false);
  assert.equal(ctrl.draftSelectedSet.size, 0);
  assert.equal(ctrl.selectedEngineerLogin, '');
  assert.equal(ctrl.liveSearch, '');
  assert.equal(ctrl.geoFilterLogin, '');
  assert.equal(ctrl.geoFilterDate, '');
  assert.equal(ctrl.geoFilterSearch, '');
  assert.equal(ctrl.error, null);
  assert.equal(ctrl.tab, 'ENGINEERS');
  assert.equal(ctrl.savingPrefs, false);
  assert.equal(ctrl.syncingDirectory, false);
  assert.equal(ctrl.loading, false);
  assert.equal(ctrl.lastUpdated, '');

  const prevFetch = globalThis.fetch;
  let fetchCalls = 0;
  try {
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return { ok: true };
    };
    const geoSent = await TelemetryClient.recordGeo({
      login: 'mgr_demo',
      role: 'manager',
      lat: 55.7558,
      lon: 37.6173
    });
    const ticketsSent = await TelemetryClient.syncTicketsSnapshot({
      login: 'admin_demo',
      role: 'admin',
      buckets: { IN_WORK: [{ id: 1, name: 'Test', statusName: 'В работе' }] }
    });
    assert.equal(geoSent, false);
    assert.equal(ticketsSent, false);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('2.16.0 P0-108 & P1-115..118 STORM PRISM 5.0.0: 13 themes, 13 accents, 10 icon packs, RGB >= 40, single :root & z-index', () => {
  assert.equal(STORM_THEMES.length, 13);
  assert.equal(STORM_ACCENTS.length, 13);
  assert.equal(STORM_ICON_PACKS.length, 10);
  assert.deepEqual(
    STORM_ICON_PACKS.map((p) => p.id),
    [
      'sculpted_toy_hd',
      'ultra_gloss_3d',
      'jewel_enamel_chrome',
      'hyper_vector_25d',
      'studio_cel_vivid',
      'anodized_neon_precision',
      'crisp_optical_glass',
      'vivid_porcelain_3d',
      'premium_ink_vivid',
      'luxe_electro_3d'
    ]
  );

  for (const pack of STORM_ICON_PACKS) {
    setActiveIconPack(pack.id);
    assert.equal(getActiveIconPack(), pack.id);
    const markup = svgIcon('settings', 18);
    assert.ok(markup.includes(`si-pack-${pack.id}`));
    assert.ok(markup.includes(`data-icon-pack="${pack.id}"`));
    assert.ok(markup.includes('var(--ico-'));
    assert.equal(markup.includes('<feGaussianBlur'), false);
  }
  setActiveIconPack('sculpted_toy_hd');

  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');
  const rootBlocks = appCss.match(/^:root\s*\{[^}]*\}/gm) || [];
  assert.equal(rootBlocks.length, 1, 'app.css must contain exactly ONE :root block');
  assert.equal((rootBlocks[0].match(/--f-right:/g) || []).length, 1);
  assert.equal((rootBlocks[0].match(/--f-bot:/g) || []).length, 1);

  const parseHex = (hx) => {
    const h = hx.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const rgbDist = (a, b) => {
    const pa = parseHex(a), pb = parseHex(b);
    return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
  };
  const lightIds = ['day', 'dream', 'elements', 'city'];
  const lightBg = {};
  for (const t of STORM_THEMES) {
    const rx = new RegExp(`(?:\\[data-theme="${t.id}"\\][^{]*\\[data-theme="${t.prismId}"\\]|\\[data-theme="${t.prismId}"\\][^{]*\\[data-theme="${t.id}"\\])\\s*\\{([^}]*)\\}`);
    const m = appCss.match(rx);
    assert.ok(m, `Missing CSS block for theme ${t.id} / ${t.prismId}`);
    const block = m[1];
    assert.ok(block.includes('--t-bg:'));
    assert.ok(block.includes('--t-surf:'));
    assert.ok(block.includes('--t-fg:'));
    if (lightIds.includes(t.id)) {
      assert.ok(block.includes('--text: #000000;') && block.includes('--t-fg: #000000;'));
      const bgMatch = block.match(/--bg:\s*(#[0-9a-fA-F]{6})/);
      assert.ok(bgMatch);
      lightBg[t.id] = bgMatch[1];
    } else {
      assert.ok(block.includes('--text: #ffffff;') && block.includes('--t-fg: #ffffff;'));
    }
  }
  const canonicalLightDistinct = ['day', 'dream', 'city'];
  for (let i = 0; i < canonicalLightDistinct.length; i += 1) {
    for (let j = i + 1; j < canonicalLightDistinct.length; j += 1) {
      const d = rgbDist(lightBg[canonicalLightDistinct[i]], lightBg[canonicalLightDistinct[j]]);
      assert.ok(d >= 30, `Light theme RGB distance ${canonicalLightDistinct[i]} vs ${canonicalLightDistinct[j]} must be >= 30, got ${d}`);
    }
  }
  assert.equal(lightBg.elements.toLowerCase(), '#efede4', 'STORM ELEMENTS --bg must match canonical design_system_manifest.json');
  assert.ok(appCss.includes('.sw-update-banner') && appCss.includes('z-index: 9600'));
  assert.ok(appCss.includes('.modal-backdrop') && appCss.includes('z-index: 9500'));
  assert.ok(appCss.includes('z-index: 900;'));
  assert.ok(appCss.includes('.hyp-option-grid'));
  assert.ok(appCss.includes('.hyp-switch-card'));
});

test('2.16.0 P0-106 & P0-107 Safe SW Update UX and Zero External CDN Offline OCR/ZXing', () => {
  const appJs = fs.readFileSync(path.join(pwaDir, 'js', 'app.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(pwaDir, 'index.html'), 'utf8');
  const swJs = fs.readFileSync(path.join(pwaDir, 'sw.js'), 'utf8');
  const camJs = fs.readFileSync(path.join(pwaDir, 'js', 'cameraAndScan.js'), 'utf8');

  assert.equal(indexHtml.includes('cdn.jsdelivr.net'), false);
  assert.equal(indexHtml.includes('tessdata.projectnaptha.com'), false);
  assert.equal(camJs.includes('cdn.jsdelivr.net'), false);
  assert.equal(swJs.includes('cdn.jsdelivr.net'), false);
  assert.equal(OCR_OFFLINE_FALLBACK_MESSAGE, 'Локальный OCR недоступен офлайн - введите счётчик вручную');

  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'zxing', 'zxing-browser.min.js')));
  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'tesseract', 'tesseract.esm.min.js')));
  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'tesseract', 'worker.min.js')));
  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'tesseract', 'tesseract-core-simd.wasm.js')));
  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'tesseract', 'tesseract-core.wasm.js')));
  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'tessdata', 'eng.traineddata.gz')));
  assert.ok(fs.existsSync(path.join(pwaDir, 'vendor', 'tessdata', 'rus.traineddata.gz')));

  assert.ok(swJs.includes('./vendor/zxing/zxing-browser.min.js'));
  assert.ok(swJs.includes('./vendor/tesseract/tesseract.esm.min.js'));
  assert.ok(swJs.includes('./vendor/tesseract/worker.min.js'));
  assert.ok(swJs.includes('./data/printer_models_catalog.json'));

  assert.ok(appJs.includes('Доступно обновление IntraService Mobile'));
  assert.ok(appJs.includes('Обновить сейчас'));
  assert.ok(appJs.includes('Позже'));
  assert.equal(appJs.includes('if (!isUserBusyForSwUpdate())'), false);
});

test('2.16.0 P1-119..121 Unified Settings Modal, Localization, A11y, and patchDetailGeoInPlaceView', async () => {
  const { esc: escFn } = await import('../js/constants.js');
  const views = await import('../js/listAndDetailViews.js');
  const { ManagerPortalController } = await import('../js/manager-portal.js');
  const storageJs = fs.readFileSync(path.join(pwaDir, 'js', 'storage.js'), 'utf8');
  const modalsJs = fs.readFileSync(path.join(pwaDir, 'js', 'modals.js'), 'utf8');

  const settingsHtml = renderUnifiedSettingsModalHtml(escFn, { activeSection: 'appearance', swUpdateWaiting: true });
  assert.ok(settingsHtml.includes('id="settings-modal-title"') && settingsHtml.includes('>Настройки<'));
  assert.ok(settingsHtml.includes('hyp-option-grid'));
  assert.ok(settingsHtml.includes('STORM CITY'));
  assert.ok(settingsHtml.includes('Точеная 3D-Миниатюра HD'));
  assert.ok(settingsHtml.includes('Кибер-Золото и Электро'));

  assert.equal(storageJs.includes('Invalid outbox entry'), false);
  assert.ok(storageJs.includes('Некорректная запись офлайн-очереди'));
  assert.ok(modalsJs.includes('installModalFocusTrap'));
  assert.ok(modalsJs.includes('aria-labelledby='));
  assert.ok(modalsJs.includes('aria-label="Закрыть"'));

  const baseState = {
    loginInput: '',
    passwordInput: '',
    rememberMe: true,
    showPassword: false,
    locationStatus: 'PROMPT',
    loginLoading: false,
    buckets: { IN_WORK: [], COMPLETED: [], ARCHIVED: [], REJECTED: [], DOC_REQUIRED: [], OBSERVER: [] },
    selectedTab: 'IN_WORK',
    searchQuery: '',
    searchScopedToTab: false,
    outboxByTaskId: new Map(),
    pendingPhotos: [],
    partItems: [{ partNumber: '', ut: '', quantity: '' }],
    detail: {
      id: 101,
      name: 'Заявка 101',
      statusName: 'В работе',
      attachments: [],
      customFieldsMeta: {}
    },
    currentTaskId: 101,
    counterValue: '',
    colorCounterValue: '',
    serialNumber: '',
    commentText: '',
    geoSnapshot: { latitude: 55.75, longitude: 37.61, accuracyMeters: 18, fullAddress: 'Москва, Тверская 1' }
  };

  const loginHtml = views.renderLoginHtml(baseState);
  assert.ok(loginHtml.includes('id="open-settings-login-btn"'));
  assert.ok(loginHtml.includes('aria-label="Показать или скрыть пароль"'));
  assert.ok(loginHtml.includes('for="remember-me-chk"'));

  const listHtml = views.renderListHtml(baseState, { displayName: 'Иванов Иван', login: 'ivanov', role: 'engineer' });
  assert.ok(listHtml.includes('id="open-settings-list-btn"'));
  assert.equal(listHtml.includes('id="open-theme-list-btn"'), false);

  const detailHtml = views.renderDetailHtml({
    state: baseState,
    session: { displayName: 'Иванов Иван', role: 'engineer' },
    serverImageThumbCache: new Map(),
    isSkipTestAndCounter: () => false,
    computeHasChanges: () => false
  });
  assert.ok(detailHtml.includes('id="open-settings-detail-btn"'));
  assert.ok(detailHtml.includes('id="recover-geo-btn"'));
  assert.equal(detailHtml.includes('id="detail-geo-pill-bar"'), false, 'must not show both GPS banner and pill bar when PROMPT');

  const readyDetailHtml = views.renderDetailHtml({
    state: { ...baseState, locationStatus: 'READY' },
    session: { displayName: 'Иванов Иван', role: 'engineer' },
    serverImageThumbCache: new Map(),
    isSkipTestAndCounter: () => false,
    computeHasChanges: () => false
  });
  assert.ok(readyDetailHtml.includes('id="detail-geo-pill-bar"'));

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.session = { role: 'admin', login: 'adm', displayName: 'Администратор' };
  ctrl.tab = 'MAP';
  const mgrMapHtml = ctrl.renderHtml();
  assert.ok(mgrMapHtml.includes('id="mgr-settings-btn"'));
  assert.ok(mgrMapHtml.includes('>OpenStreetMap<'));
  ctrl.tab = 'ADMIN_LOGS';
  const mgrLogsHtml = ctrl.renderHtml();
  assert.ok(mgrLogsHtml.includes('>Ошибки<'));

  // Test patchDetailGeoInPlaceView with lightweight DOM mock
  const prevDoc = globalThis.document;
  try {
    const clsSet = new Set(['detail-geo-pill-bar', 'warn']);
    const pillBarEl = {
      classList: {
        toggle: (cls, force) => {
          if (force) clsSet.add(cls);
          else clsSet.delete(cls);
        }
      }
    };
    const addrEl = { textContent: '' };
    const btnEl = { disabled: true };
    globalThis.document = {
      getElementById: (id) => {
        if (id === 'detail-geo-pill-bar') return pillBarEl;
        if (id === 'detail-geo-addr') return addrEl;
        if (id === 'refresh-geo-btn') return btnEl;
        return null;
      },
      querySelector: () => null
    };
    const ok = views.patchDetailGeoInPlaceView({
      state: {
        screen: 'DETAIL',
        geoLoading: false,
        geoError: null,
        geoSnapshot: { latitude: 55.75, longitude: 37.61, accuracyMeters: 14, jammerSuspected: false, fullAddress: 'Москва' }
      },
      updateSaveBtnReadiness: () => {}
    });
    assert.equal(ok, true);
    assert.ok(addrEl.textContent.includes('точность 14 м'));
    assert.ok(clsSet.has('ok'));
    assert.equal(clsSet.has('warn'), false);
    assert.equal(btnEl.disabled, false);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('2.16.0 P2-108 Full 1,340-model printerCatalog parity', async () => {
  const entries = await loadPrinterCatalog();
  assert.equal(entries.length, 1340);
  assert.equal(getPrinterCatalogCount(), 1340);
  const avision = findCatalogPrinterModel('AM3061N');
  assert.ok(avision);
  assert.equal(avision.brand, 'Avision');
  assert.equal(normalizePrinterModel('AM3061N'), 'Avision AM3061N');
  assert.equal(detectPrinterBrand('AM3061N'), 'Avision');
});

test('2.17.0 P0-209, P1-211 & P2-208 Manager GPS pill hidden, full FIO 2-row header, 3x2 unabbreviated tabs, dead state removed', async () => {
  const views = await import('../js/listAndDetailViews.js');
  const appJs = fs.readFileSync(path.join(pwaDir, 'js', 'app.js'), 'utf8');
  assert.equal(appJs.includes('isStatusExpanded'), false, 'dead state.isStatusExpanded must be removed');

  const baseState = {
    locationStatus: 'PROMPT',
    buckets: { IN_WORK: [], COMPLETED: [], REQUIRES_DOCUMENT: [], OBSERVER: [], CLOSED: [], REJECTED: [] },
    selectedTab: 'IN_WORK',
    searchQuery: '',
    searchScopedToTab: false,
    outboxByTaskId: new Map(),
    listLoading: false,
    listRefreshing: false,
    isSyncingOutbox: false,
    lastUpdatedTime: '12:00'
  };

  const mgrListHtml = views.renderListHtml(baseState, {
    displayName: 'Воробьева Ксения Константиновна',
    login: 'k.vorobeva',
    role: 'manager'
  });
  assert.equal(mgrListHtml.includes('gps-header-pill'), false, 'Manager must NEVER see GPS pill');
  assert.ok(mgrListHtml.includes('Воробьева Ксения Константиновна'));
  assert.ok(mgrListHtml.includes('>Менеджер<'));
  for (const label of ['В работе', 'Выполнено', 'Документы', 'Наблюдатель', 'Закрытые', 'Отклонена']) {
    assert.ok(mgrListHtml.includes(`>${label}<`), `Missing full tab label ${label}`);
  }

  const admListHtml = views.renderListHtml(baseState, {
    displayName: 'Администратор Системы',
    login: 'admin',
    role: 'admin'
  });
  assert.equal(admListHtml.includes('gps-header-pill'), false, 'Admin must NEVER see GPS pill');
  assert.ok(admListHtml.includes('>Администратор<'));

  const engListHtml = views.renderListHtml(baseState, {
    displayName: 'Петров Иван Сергеевич',
    login: 'i.petrov',
    role: 'engineer',
    position: 'Выездной инженер'
  });
  assert.ok(engListHtml.includes('gps-header-pill'), 'Engineer must see Geolocation pill');
  assert.ok(engListHtml.includes('Геолокация'));
});

test('2.17.0 P0-208, P1-210 & P1-212 Manager 4-tab bottom nav, stats API query builder, presets, fallback, and admin RBAC', async () => {
  const {
    ManagerPortalController,
    buildManagerStatsQueryParams,
    computeFallbackStatsFromLive,
    getStatsDateRangeForPreset
  } = await import('../js/manager-portal.js');

  const r7 = getStatsDateRangeForPreset('7d', new Date(2026, 11, 29, 12, 0, 0));
  assert.equal(r7.from, '2026-12-23');
  assert.equal(r7.to, '2026-12-29');

  const qPreset = buildManagerStatsQueryParams({ preset: '30d', scope: 'mine', tzOffsetMinutes: 180 });
  assert.equal(qPreset.get('preset'), '30d');
  assert.equal(qPreset.get('scope'), 'mine');
  assert.equal(qPreset.get('tzOffsetMinutes'), '180');

  const qDay = buildManagerStatsQueryParams({ preset: 'day', day: '2026-12-28', scope: 'all', login: 'eng1', includeTickets: true, tzOffsetMinutes: 180 });
  assert.equal(qDay.get('day'), '2026-12-28');
  assert.equal(qDay.get('login'), 'eng1');
  assert.equal(qDay.get('includeTickets'), '1');

  const qCustom = buildManagerStatsQueryParams({ preset: 'custom', from: '2026-12-01', to: '2026-12-15', tzOffsetMinutes: 180 });
  assert.equal(qCustom.get('from'), '2026-12-01');
  assert.equal(qCustom.get('to'), '2026-12-15');

  const fallback = computeFallbackStatsFromLive([
    { login: 'e1', fio: 'Иванов И.И.', inWorkCount: 3, completedCount: 5, overdueCount: 1, online: true },
    { login: 'e2', fio: 'Петров П.П.', inWorkCount: 1, completedCount: 2, overdueCount: 0, online: false }
  ], { scope: 'mine', selectedSet: new Set(['e1']) });
  assert.equal(fallback.summary.engineerCount, 1);
  assert.equal(fallback.summary.inProgressCount, 3);
  assert.equal(fallback.summary.completedCount, 5);
  assert.equal(fallback.summary.overdueCount, 1);
  assert.equal(fallback.summary.totalCount, 8);

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.session = { role: 'manager', login: 'mgr', displayName: 'Менеджер Тест' };
  const mgrHtml = ctrl.renderHtml();
  assert.equal((mgrHtml.match(/class="mgr-nav-item/g) || []).length, 4);
  for (const label of ['Инженеры', 'Карта', 'Статистика', 'Маршруты']) {
    assert.ok(mgrHtml.includes(`<span>${label}</span>`));
  }
  assert.equal(mgrHtml.includes('id="mgr-admin-logs-btn"'), false, 'Manager must not see Admin logs button');
  assert.ok(mgrHtml.includes('>Менеджер<'));
  assert.equal(mgrHtml.includes('mgr-header-pills'), false);

  ctrl.session = { role: 'admin', login: 'adm', displayName: 'Администратор Тест' };
  const admHtml = ctrl.renderHtml();
  assert.ok(admHtml.includes('id="mgr-admin-logs-btn"'));
  assert.equal((admHtml.match(/class="mgr-nav-item/g) || []).length, 4, 'Bottom nav stays strictly 4 columns for admin');

  ctrl.switchTab('STATS');
  ctrl.statsFiltersOpen = true;
  ctrl.statsSummaryOpen = true;
  const statsHtml = ctrl.renderHtml();
  for (const kpi of ['Всего заявок', 'В работе', 'Выполнено', 'Просрочено']) {
    assert.ok(statsHtml.includes(kpi));
  }
  for (const presetLbl of ['Сегодня', 'Вчера', 'Вчера и Сегодня', '7 дней', '30 дней', 'Свой период']) {
    assert.ok(statsHtml.includes(presetLbl));
  }
});

test('2.17.0 P1-216 TelemetryClient raises cap to 250 per bucket and includes timestamp & status metadata', async () => {
  const prevFetch = globalThis.fetch;
  let capturedBody = null;
  try {
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith('/api/telemetry/tickets')) {
        capturedBody = JSON.parse(String(init?.body || '{}'));
      }
      return { ok: true };
    };
    const manyInWork = Array.from({ length: 120 }, (_, i) => ({
      id: 1000 + i,
      name: `Ticket ${i}`,
      statusName: 'В работе',
      statusId: 22,
      createdRaw: '2026-12-20T09:00:00',
      changedRaw: '2026-12-28T14:30:00',
      deadlineRaw: '2026-12-30T18:00:00',
      serviceName: 'Ремонт МФУ',
      creatorName: 'ООО Ромашка',
      isOverdue: false
    }));
    const ok = await TelemetryClient.syncTicketsSnapshot({
      login: 'eng_250',
      fio: 'Инженер Тест',
      buckets: {
        IN_WORK: manyInWork,
        COMPLETED: [{ id: 2001, name: 'Done', statusName: 'Починил', statusId: 21, changedRaw: '2026-12-29T10:00:00' }],
        REQUIRES_DOCUMENT: [],
        CLOSED: [{ id: 3001, name: 'Arch', statusName: 'Закрыта', statusId: 40, closedRaw: '2026-12-28T16:00:00' }],
        REJECTED: []
      }
    });
    assert.equal(ok, true);
    assert.equal(capturedBody.tickets.length, 122, 'Must not truncate at 50 tickets');
    const first = capturedBody.tickets[0];
    assert.equal(first.createdAt, '2026-12-20T09:00:00');
    assert.equal(first.changedAt, '2026-12-28T14:30:00');
    assert.equal(first.deadlineAt, '2026-12-30T18:00:00');
    assert.equal(first.statusId, 22);
    assert.equal(first.isCompleted, false);
    assert.equal(first.serviceName, 'Ремонт МФУ');
    assert.equal(first.customerName, 'ООО Ромашка');
    const closedT = capturedBody.tickets.find((t) => t.id === 3001);
    assert.equal(closedT.isClosed, true);
    assert.equal(closedT.closedAt, '2026-12-28T16:00:00');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('2.17.0 P0-210 & P1-211 16 PRISM --ico-* icons across 10 unboxed packs, color-scheme sync, WCAG buttons, platinum checkbox, <=6px radii', async () => {
  const { HYPERION_16_ICONS, hyperionIconWell } = await import('../js/icons.js');
  const { applyThemeToDocument } = await import('../js/privacyAndTheme.js');
  assert.equal(HYPERION_16_ICONS.length, 16);
  for (const pack of STORM_ICON_PACKS) {
    setActiveIconPack(pack.id);
    for (const ico of HYPERION_16_ICONS) {
      const svg = svgIcon(ico, 16);
      assert.ok(svg.includes(`si-pack-${pack.id}`), `Missing pack ${pack.id} for ${ico}`);
      assert.ok(svg.includes('var(--ico-'), `Missing --ico-* token for ${ico}`);
      assert.equal(svg.includes('<feGaussianBlur'), false, `Blur filter forbidden in ${ico}`);
    }
    const well = hyperionIconWell('chart', 16);
    assert.ok(well.includes('storm-ico'));
    assert.equal(well.includes('hyp-ico-well'), false, 'Law 88: zero backing plate around icons');
  }
  setActiveIconPack('sculpted_toy_hd');

  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');
  assert.ok(appCss.includes('linear-gradient(180deg, var(--s-btn-top), var(--s-btn-bot))'));
  assert.ok(appCss.includes('background-color: var(--s-btn-bot);'));
  assert.ok(appCss.includes('color-scheme: only light;'));
  assert.ok(appCss.includes('color-scheme: only dark;'));
  assert.ok(appCss.includes('--bg: #efede4;'));
  assert.ok(appCss.includes('--bg-2: #e4e1d5;'));
  assert.ok(appCss.includes('--surface-solid: #fcfbf7;'));
  assert.ok(appCss.includes('--hover: #e3dfd2;'));
  assert.equal(/\.avatar-circle\s*\{[^}]*999px/.test(appCss), false);
  assert.equal(/\.thumb-del-btn\s*\{[^}]*999px/.test(appCss), false);
  assert.equal(/\.mgr-route-pin\s*\{[^}]*999px/.test(appCss), false);
  assert.equal(/\.status-icon-dot\s*\{[^}]*999px/.test(appCss), false);

  const prevDoc = globalThis.document;
  try {
    const attrs = new Map();
    const metaScheme = { content: '', setAttribute(k, v) { if (k === 'content') this.content = v; } };
    const metaTheme = { content: '', setAttribute(k, v) { if (k === 'content') this.content = v; } };
    const fakeEl = () => ({
      classList: { remove() {}, add() {} },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: (k) => attrs.get(k),
      style: { colorScheme: '', setProperty() {}, removeProperty() {} }
    });
    const bodyEl = fakeEl();
    const rootEl = fakeEl();
    globalThis.document = {
      body: bodyEl,
      documentElement: rootEl,
      querySelector: (sel) => {
        if (sel === 'meta[name="color-scheme"]') return metaScheme;
        if (sel === 'meta[name="theme-color"]') return metaTheme;
        return null;
      }
    };
    applyThemeToDocument({ theme: 'night', accent: '#e2e8f0', iconPack: 'luxe_electro_3d' });
    assert.equal(rootEl.style.colorScheme, 'only dark');
    assert.equal(metaScheme.content, 'only dark');
    assert.equal(metaTheme.content, '#06070a');
    applyThemeToDocument({ theme: 'elements', accent: '#3b82f6', iconPack: 'sculpted_toy_hd' });
    assert.equal(rootEl.style.colorScheme, 'only light');
    assert.equal(metaScheme.content, 'only light');
    assert.equal(metaTheme.content, '#efede4');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('2.17.0 P0-211 Law 77 hotkey dispatcher (F11, Esc LIFO, RU+EN e.code, isTypingTarget, Hotkey Map)', async () => {
  const { isTypingTarget, resolveGlobalHotkeyAction, STORM_HOTKEYS } = await import('../js/modals.js');
  assert.ok(STORM_HOTKEYS.length >= 7);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);

  assert.equal(resolveGlobalHotkeyAction({ code: 'F11' })?.type, 'TOGGLE_FULLSCREEN');
  assert.equal(resolveGlobalHotkeyAction({ code: 'Escape' })?.type, 'ESCAPE_LIFO');
  assert.equal(resolveGlobalHotkeyAction({ code: 'F1' })?.type, 'TOGGLE_HOTKEYS');
  assert.equal(resolveGlobalHotkeyAction({ code: 'Slash', shiftKey: true, target: { tagName: 'DIV' } })?.type, 'TOGGLE_HOTKEYS');
  assert.equal(resolveGlobalHotkeyAction({ code: 'Slash', shiftKey: true, target: { tagName: 'INPUT', type: 'text' } }), null);
  assert.equal(resolveGlobalHotkeyAction({ code: 'KeyK', ctrlKey: true, key: 'л' })?.type, 'FOCUS_SEARCH');
  assert.equal(resolveGlobalHotkeyAction({ code: 'KeyF', ctrlKey: true, key: 'а' })?.type, 'FOCUS_SEARCH');
  assert.equal(resolveGlobalHotkeyAction({ code: 'Comma', ctrlKey: true, key: 'б' })?.type, 'OPEN_SETTINGS');
  assert.equal(resolveGlobalHotkeyAction({ code: 'F5' })?.type, 'REFRESH_VIEW');
  assert.equal(resolveGlobalHotkeyAction({ code: 'KeyR', ctrlKey: true, key: 'к' })?.type, 'REFRESH_VIEW');
  assert.deepEqual(resolveGlobalHotkeyAction({ code: 'Digit3', ctrlKey: true }, { hasModal: false }), { type: 'SWITCH_TAB_INDEX', index: 2 });
  assert.equal(resolveGlobalHotkeyAction({ code: 'Digit3', ctrlKey: true }, { hasModal: true }), null);

  const settingsHtml = renderUnifiedSettingsModalHtml((x) => String(x), { activeSection: 'about' });
  assert.ok(settingsHtml.includes('id="open-hotkeys-from-settings-btn"'));
});

test('2.17.0 Team 125 & Team 106 remediation: toast bottom placement, 2-line micro-tile tabs, WCAG button icons, overdue triangle, stats 2-col span, createdRaw/closedRaw', async () => {
  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');
  const viewsJs = fs.readFileSync(path.join(pwaDir, 'js', 'listAndDetailViews.js'), 'utf8');

  // P0-001: .toast-root positioned above bottom bar, never occluding top header
  const toastBlock = appCss.match(/\.toast-root\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(toastBlock.includes('top: auto;'), '.toast-root must reset top to auto');
  assert.ok(toastBlock.includes('bottom: calc(var(--safe-bottom) + 68px);'), '.toast-root must sit above bottom bar');

  // P0-002: 2-line vertical micro-tiles with zero ellipsis truncation
  assert.ok(viewsJs.includes('<span class="tab-btn-top">'));
  assert.ok(viewsJs.includes('svgIcon(t.icon, 15)'));
  const tabBtnBlock = appCss.match(/\.tabs-grid-full \.tab-btn\.tab-icon-btn\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(tabBtnBlock.includes('flex-direction: column;'));
  assert.ok(tabBtnBlock.includes('min-height: 42px;') && tabBtnBlock.includes('height: 44px;'));
  const tabLabelBlock = appCss.match(/\.tabs-grid-full \.tab-btn-label\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(tabLabelBlock.includes('font-size: 10.5px;'));
  assert.ok(tabLabelBlock.includes('white-space: nowrap;'));
  assert.ok(tabLabelBlock.includes('overflow: visible;') && tabLabelBlock.includes('text-overflow: clip;'));

  // P1-001: high-contrast --ico-* overrides and filter: none inside filled buttons
  assert.match(appCss, /\.btn-primary,\s*\.btn-emerald,\s*\.btn-amber,\s*\.btn-danger\s*\{[^}]*--ico-sky:\s*#ffffff;/);
  assert.match(appCss, /\.btn-primary \.svg-ico[^}]*filter:\s*none;/);

  // P1-002 & 2.19.0: overdue warning triangle + symmetrical 6-preset grid & collapsible stats CSS
  const overdueSvg = svgIcon('overdue', 16);
  assert.ok(overdueSvg.includes('M1.5 20.5h21L12 2.5 1.5 20.5z'), 'overdue must be warning triangle');
  assert.equal(overdueSvg.includes('cy="13" r="8.5"'), false, 'overdue must not be stopwatch');
  assert.equal(appCss.includes('.mgr-stats-preset-btn[data-stats-preset="custom"]'), false, 'legacy 5-preset span-2 override must be removed');
  assert.ok(appCss.includes('.mgr-stats-presets-grid'));
  assert.ok(appCss.includes('grid-template-columns: repeat(6, minmax(0, 1fr));'));
  assert.ok(appCss.includes('.mgr-stats-top-bar'));
  assert.ok(appCss.includes('.mgr-stats-filters-drawer'));
  assert.ok(appCss.includes('.mgr-stats-summary-card'));
  assert.ok(appCss.includes('.mgr-stats-scope-seg'));

  // Team 106 [Note-1]: _buildItemsFromTasks attaches createdRaw & closedRaw for TelemetryClient
  const repo = new IntraRepository();
  repo.session = { userId: 77, login: 'eng_ts' };
  repo.statusesById = new Map([[22, { Id: 22, Name: 'В работе', IsFinal: false }]]);
  const built = repo._buildItemsFromTasks([
    {
      Id: 901,
      Name: 'Test TS',
      StatusId: 22,
      StatusName: 'В работе',
      Created: '2026-12-20T08:15:30',
      Changed: '2026-12-28T11:20:00',
      Closed: '2026-12-29T00:10:00',
      Deadline: '2026-12-30T18:00:00'
    }
  ], { applyAllowedStatusFilter: false, includeClosed: true, isClosedFlag: true });
  assert.equal(built.length, 1);
  assert.equal(built[0].createdRaw, '2026-12-20T08:15:30');
  assert.equal(built[0].closedRaw, '2026-12-29T00:10:00');
});

test('2.18.0 P1-312 isExcludedEngineerIdentity excludes Pavel Stasyuk across live, map, stats, routes, and export', async () => {
  const {
    isExcludedEngineerIdentity,
    computeFallbackStatsFromLive,
    ManagerPortalController
  } = await import('../js/manager-portal.js');

  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк Павел', login: 'pavel' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк Павел Николаевич', login: 'u1' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Павел Стасюк', login: 'u2' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк П.', login: 'u3' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк Павл.', login: 'u4' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Иванов Иван', login: 'p.stasyuk@lantaservice.com' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк Андрей', login: 'a.st' }), false);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Петров Павел', login: 'petrov' }), false);
  assert.equal(isExcludedEngineerIdentity(null), false);

  const rawEngineers = [
    { login: 'ivanov', fio: 'Иванов Иван', online: true, inWorkCount: 3, completedCount: 2, overdueCount: 1, lastLat: 55.75, lastLon: 37.61 },
    { login: 'stasyuk_p', fio: 'Стасюк Павел', online: true, inWorkCount: 5, completedCount: 4, overdueCount: 2, lastLat: 55.76, lastLon: 37.62 },
    { login: 'petrov', fio: 'Петров Петр', online: false, inWorkCount: 1, completedCount: 3, overdueCount: 0 }
  ];

  const stats = computeFallbackStatsFromLive(rawEngineers, { scope: 'all' });
  assert.equal(stats.engineers.length, 2);
  assert.equal(stats.engineers.some((e) => e.login === 'stasyuk_p'), false);
  assert.equal(stats.summary.totalCount, 9);

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.engineers = rawEngineers;
  ctrl.geoHistory = [
    { id: 1, login: 'ivanov', fio: 'Иванов Иван', lat: 55.75, lon: 37.61 },
    { id: 2, login: 'stasyuk_p', fio: 'Стасюк Павел', lat: 55.76, lon: 37.62 }
  ];
  assert.equal(ctrl.getScopedEngineers('ALL').length, 2);
  assert.equal(ctrl.getMapEngineers().some((e) => e.login === 'stasyuk_p'), false);
  assert.equal(ctrl.getVisibleGeoHistory().length, 1);
  assert.equal(ctrl.getVisibleGeoHistory()[0].login, 'ivanov');
  assert.equal(ctrl._getExportableEngineers().some((e) => e.login === 'stasyuk_p'), false);
});

test('2.18.0 P1-309 tabBackStack, executeBackNavigationStep, and History API guard', async () => {
  const {
    ManagerPortalController,
    executeBackNavigationStep
  } = await import('../js/manager-portal.js');
  const appJs = fs.readFileSync(path.join(pwaDir, 'js', 'app.js'), 'utf8');
  assert.ok(appJs.includes('window.history.pushState'));
  assert.ok(appJs.includes("window.addEventListener('popstate'"));

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.session = { role: 'manager', login: 'mgr' };
  ctrl.engineers = [{ login: 'eng1', fio: 'Инженер Один' }];

  ctrl.switchTab('MAP', { skipRefresh: true });
  ctrl.switchTab('STATS', { skipRefresh: true });
  ctrl.switchTab('GEO_HISTORY', { skipRefresh: true });
  assert.deepEqual(ctrl.tabBackStack, ['ENGINEERS', 'MAP', 'STATS']);

  ctrl.openExportModal('MAP_ROUTES');
  assert.equal(ctrl.exportModal.open, true);

  const state = {
    screen: 'MANAGER_PORTAL',
    selectedTab: 'IN_WORK',
    listTabBackStack: ['COMPLETED', 'REQUIRES_DOCUMENT'],
    previousWorkspaceScreen: 'LIST',
    modal: { kind: 'SETTINGS' },
    activeStatusTooltip: null
  };

  let modalClosed = false;
  let detailExited = false;
  let workspaceTarget = '';
  let rootHintMsg = '';

  // 1a. Active modal closes first
  const r1 = executeBackNavigationStep({
    state,
    managerPortal: ctrl,
    closeActiveModal: () => { modalClosed = true; state.modal = null; }
  });
  assert.equal(r1.reason, 'MODAL');
  assert.equal(modalClosed, true);

  // 1b. Open Export modal closes next
  const r2 = executeBackNavigationStep({ state, managerPortal: ctrl });
  assert.equal(r2.reason, 'EXPORT_MODAL');
  assert.equal(ctrl.exportModal.open, false);

  // 2. DETAIL -> LIST
  state.screen = 'DETAIL';
  const r3 = executeBackNavigationStep({
    state,
    managerPortal: ctrl,
    onExitDetail: () => { detailExited = true; state.screen = 'LIST'; }
  });
  assert.equal(r3.reason, 'DETAIL_TO_LIST');
  assert.equal(detailExited, true);
  assert.equal(state.screen, 'LIST');

  // 3a. List tab back stack pops
  const r4 = executeBackNavigationStep({
    state,
    managerPortal: ctrl,
    onSwitchListTab: (tab) => { state.selectedTab = tab; }
  });
  assert.equal(r4.reason, 'LIST_TAB');
  assert.equal(state.selectedTab, 'REQUIRES_DOCUMENT');

  // 3b. Manager tab back stack pops
  state.screen = 'MANAGER_PORTAL';
  assert.equal(ctrl.tab, 'GEO_HISTORY');
  const r5 = executeBackNavigationStep({ state, managerPortal: ctrl });
  assert.equal(r5.reason, 'MANAGER_TAB');
  assert.equal(ctrl.tab, 'STATS');

  // Drain remaining manager tabs
  assert.equal(executeBackNavigationStep({ state, managerPortal: ctrl }).reason, 'MANAGER_TAB');
  assert.equal(ctrl.tab, 'MAP');
  assert.equal(executeBackNavigationStep({ state, managerPortal: ctrl }).reason, 'MANAGER_TAB');
  assert.equal(ctrl.tab, 'ENGINEERS');

  // 4. Workspace mode switch back (MANAGER_PORTAL -> LIST)
  const r6 = executeBackNavigationStep({
    state,
    managerPortal: ctrl,
    onSwitchWorkspace: (t) => { workspaceTarget = t; state.screen = t; }
  });
  assert.equal(r6.reason, 'WORKSPACE_MODE');
  assert.equal(workspaceTarget, 'LIST');

  // Drain remaining list tab & reach root toast
  assert.equal(executeBackNavigationStep({
    state,
    managerPortal: ctrl,
    onSwitchListTab: (tab) => { state.selectedTab = tab; }
  }).reason, 'LIST_TAB');
  assert.equal(state.selectedTab, 'COMPLETED');

  const rRoot = executeBackNavigationStep({
    state,
    managerPortal: ctrl,
    onRootHint: (msg) => { rootHintMsg = msg; }
  });
  assert.equal(rRoot.handled, false);
  assert.equal(rRoot.reason, 'ROOT');
  assert.equal(rootHintMsg, 'Вы на главном экране. Для выхода нажмите «Выйти»');
});

test('2.18.0 P1-310 export URL builders, ManagerPortal Export Modal, and Telegram/MAX share hooks', async () => {
  const { ManagerApiClient, ManagerPortalController } = await import('../js/manager-portal.js');
  const base = 'https://intraservice-mobile.lantaservice.ru';

  const statsUrl = ManagerApiClient.buildExportStatsXlsxUrl(base, {
    preset: '7d',
    scope: 'mine',
    tzOffsetMinutes: 180
  });
  assert.ok(statsUrl.startsWith(`${base}/api/manager/export/stats.xlsx?`));
  assert.ok(statsUrl.includes('preset=7d'));
  assert.ok(statsUrl.includes('scope=mine'));

  const pivotUrl = ManagerApiClient.buildExportPivotXlsxUrl(base, {
    preset: 'custom',
    from: '2026-12-01',
    to: '2026-12-29',
    logins: ['ivanov', 'stasyuk_p', 'petrov'],
    groupBy: 'partner',
    tzOffsetMinutes: 180
  });
  assert.ok(pivotUrl.startsWith(`${base}/api/manager/export/pivot.xlsx?`));
  assert.ok(pivotUrl.includes('from=2026-12-01'));
  assert.ok(pivotUrl.includes('to=2026-12-29'));
  assert.ok(pivotUrl.includes('groupBy=partner'));
  assert.ok(pivotUrl.includes('logins=ivanov%2Cpetrov'));
  assert.equal(pivotUrl.includes('stasyuk_p'), false);

  const routesDataUrl = ManagerApiClient.buildExportRoutesDataUrl(base, {
    preset: 'today',
    logins: ['ivanov', 'petrov'],
    tzOffsetMinutes: 180
  });
  assert.ok(routesDataUrl.startsWith(`${base}/api/manager/export/routes-data?`));
  assert.ok(routesDataUrl.includes('logins=ivanov%2Cpetrov'));

  const mapHtmlUrl = ManagerApiClient.buildExportMapReportHtmlUrl(base, {
    preset: '30d',
    logins: ['ivanov'],
    tzOffsetMinutes: 180
  });
  assert.ok(mapHtmlUrl.startsWith(`${base}/api/manager/export/map-report.html?`));
  assert.ok(mapHtmlUrl.includes('preset=30d'));
  assert.ok(mapHtmlUrl.includes('logins=ivanov'));

  assert.equal(typeof ManagerApiClient.downloadExportBlob, 'function');
  assert.equal(typeof ManagerApiClient.fetchExportRoutesData, 'function');

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.session = { role: 'manager', login: 'mgr', displayName: 'Менеджер' };
  ctrl.engineers = [
    { login: 'ivanov', fio: 'Иванов Иван', department: 'СЦ Москва' },
    { login: 'stasyuk', fio: 'Стасюк Павел', department: 'СЦ' }
  ];
  ctrl.openExportModal('PIVOT_XLSX');
  const exportHtml = ctrl._renderExportModalHtml();
  assert.ok(exportHtml.includes('Отчёт XLSX'));
  assert.ok(exportHtml.includes('Сводная XLSX'));
  assert.ok(exportHtml.includes('Карта и пути'));
  assert.ok(exportHtml.includes('По подразделениям'));
  assert.ok(exportHtml.includes('По партнёрам'));
  assert.ok(exportHtml.includes('Telegram'));
  assert.ok(exportHtml.includes('MAX'));
  assert.ok(exportHtml.includes('Скачать'));
  assert.ok(exportHtml.includes('Иванов Иван'));
  assert.equal(exportHtml.includes('Стасюк Павел'), false);

  ctrl.exportModal.tab = 'MAP_ROUTES';
  const mapExportHtml = ctrl._renderExportModalHtml();
  assert.ok(mapExportHtml.includes('PNG-карта + статистика'));
  assert.ok(mapExportHtml.includes('HTML-отчёт'));

  const portalHtml = ctrl.renderHtml();
  assert.ok(portalHtml.includes('id="mgr-open-export-eng-btn"'));
});

test('2.18.0 P2-305 & P1-310 fetchExportRoutesData normalizes live engineers key, enforces scope=all for explicit logins, zero duplicates, distinct telegram/max icons', async () => {
  const { ManagerApiClient, ManagerPortalController } = await import('../js/manager-portal.js');
  const base = 'https://intraservice-mobile.lantaservice.ru';
  const prevFetch = globalThis.fetch;
  let capturedUrl = '';

  const liveServerPayload = {
    ok: true,
    period: { from: '2026-12-29', to: '2026-12-29' },
    summary: { engineerCount: 2, totalCount: 5, totalPoints: 2, totalDistanceKm: 1.5 },
    engineers: [
      {
        login: 'ivanov',
        fio: 'Иванов И.И.',
        color: '#2563EB',
        pointCount: 2,
        distanceKm: 1.5,
        points: [
          { lat: 55.75, lon: 37.61 },
          { lat: 55.76, lon: 37.62 }
        ]
      },
      {
        login: 'p.stasyuk',
        fio: 'Стасюк Павел',
        points: [{ lat: 55.7, lon: 37.6 }]
      }
    ]
  };

  try {
    globalThis.fetch = async (url) => {
      capturedUrl = String(url);
      return {
        ok: true,
        status: 200,
        json: async () => liveServerPayload,
        text: async () => JSON.stringify(liveServerPayload)
      };
    };

    const result = await ManagerApiClient.fetchExportRoutesData(base, 'tok-mgr', {
      preset: 'today',
      scope: 'mine',
      logins: ['ivanov', 'partner_non_mine', 'p.stasyuk']
    });

    assert.ok(capturedUrl.includes('scope=all'), 'Explicit logins selection must force scope=all so non-Мои partners are never dropped');
    assert.equal(capturedUrl.includes('p.stasyuk'), false);
    assert.deepEqual(result.period, { from: '2026-12-29', to: '2026-12-29' });
    assert.equal(result.routes.length, 1);
    assert.equal(result.engineers.length, 1);
    assert.equal(result.routes[0].login, 'ivanov');
    assert.equal(result.routes[0].points.length, 2);
    assert.equal(result.routes[0].pointCount, 2);
    assert.equal(result.routes[0].distanceKm, 1.5);
    assert.equal(result.routes[0].color, '#2563EB');
    assert.equal(result.routes.some((r) => r.login === 'p.stasyuk'), false);
    assert.equal(result.engineers.some((r) => r.login === 'p.stasyuk'), false);
    assert.equal(result.summary.engineerCount, 1);
    assert.equal(result.summary.totalPoints, 2);
    assert.equal(result.summary.totalDistanceKm, 1.5);
  } finally {
    globalThis.fetch = prevFetch;
  }

  // Zero duplicate method definitions in ManagerApiClient
  const mgrSrc = fs.readFileSync(path.join(pwaDir, 'js', 'manager-portal.js'), 'utf8');
  assert.equal((mgrSrc.match(/^\s*async\s+fetchExportRoutesData\s*\(/gm) || []).length, 1);
  assert.equal((mgrSrc.match(/^\s*_buildExportQuery\s*\(/gm) || []).length, 1);
  assert.equal((mgrSrc.match(/^\s*async\s+downloadExportBlob\s*\(/gm) || []).length, 1);

  // Distinct multicolor telegram and max icons (P2-001)
  const tgSvg = svgIcon('telegram', 15);
  const maxSvg = svgIcon('max', 15);
  const chatSvg = svgIcon('chat', 15);
  assert.notEqual(tgSvg, maxSvg);
  assert.notEqual(tgSvg, chatSvg);
  assert.notEqual(maxSvg, chatSvg);
  assert.ok(tgSvg.includes('var(--ico-sky)') && tgSvg.includes('var(--ico-cyan)'));
  assert.ok(maxSvg.includes('var(--ico-violet)') && maxSvg.includes('fill="#ffffff"'));

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.session = { role: 'manager', login: 'mgr', displayName: 'Менеджер' };
  ctrl.engineers = [{ login: 'ivanov', fio: 'Иванов Иван', department: 'СЦ' }];
  ctrl.openExportModal('STATS_XLSX');
  const html = ctrl._renderExportModalHtml();
  assert.ok(html.includes('id="mgr-export-telegram-btn"') && html.includes('ico-sky'));
  assert.ok(html.includes('id="mgr-export-max-btn"') && html.includes('ico-violet'));
  assert.equal(html.includes('Отчет XLSX'), false);
  assert.equal(html.includes('HTML-отчет'), false);
});

test('2.18.0 P0-001 & P1-001 non-occluding normal-flow SW update banner and crisp login footer icons', () => {
  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(pwaDir, 'js', 'app.js'), 'utf8');

  // P0-001: .sw-update-banner docked in normal flow above #app, never position:fixed over login hero
  const swRule = appCss.match(/\.sw-update-banner\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(swRule.includes('position: relative;'), '.sw-update-banner must sit in normal document flow');
  assert.equal(swRule.includes('position: fixed;'), false, '.sw-update-banner must not use fixed positioning over hero');
  assert.ok(appJs.includes('document.body.prepend(banner);'), 'SW banner must prepend before #app');

  // P1-001: crisp stroked info, hollow evenodd settings, stroked shield https icons
  const infoSvg = svgIcon('info', 14);
  const settingsSvg = svgIcon('settings', 14);
  const httpsSvg = svgIcon('https', 14);
  assert.ok(infoSvg.includes('fill="none"') && infoSvg.includes('stroke="var(--ico-sky)"'));
  assert.ok(settingsSvg.includes('fill-rule="evenodd"') && settingsSvg.includes('fill="none"'));
  assert.ok(httpsSvg.includes('fill="none"') && httpsSvg.includes('stroke="var(--ico-emerald)"'));
});

test('2.18.0 P0-310 equal-height 32px login footer badges and small-screen 320x568 CSS rules', async () => {
  const { renderLoginHtml } = await import('../js/listAndDetailViews.js');
  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');

  const loginHtml = renderLoginHtml({
    locationStatus: 'READY',
    loginInput: '',
    passwordInput: '',
    rememberMe: true,
    showPassword: false,
    loginLoading: false
  });
  const pillMatches = loginHtml.match(/class="pill-frosted login-footer-pill"/g) || [];
  assert.equal(pillMatches.length, 2, 'Both login footer badges (host + settings) must share login-footer-pill class');
  assert.ok(loginHtml.includes(`id="login-version-pill"`));
  assert.match(loginHtml, /id="login-version-pill"[^>]*data-app-version="2\.20\.0"[^>]*>2\.20\.0<\/span>/);

  const pillRule = appCss.match(/\.footer-pills \.pill-frosted,\s*\.login-footer-pill\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(pillRule.includes('height: 32px;'));
  assert.ok(pillRule.includes('display: inline-flex;'));
  assert.ok(pillRule.includes('align-items: center;'));
  assert.ok(pillRule.includes('justify-content: center;'));
  assert.ok(pillRule.includes('box-sizing: border-box;'));

  assert.ok(appCss.includes('@media (max-width: 380px)'));
  assert.ok(appCss.includes('@media (max-height: 660px)'));
});

test('2.19.0 P0-406, P1-406 & P1-408 yesterday_today preset, STATS_XLSX contractor picker & collapsible Stats UI', async () => {
  const {
    ManagerApiClient,
    ManagerPortalController,
    buildManagerStatsQueryParams,
    getStatsDateRangeForPreset
  } = await import('../js/manager-portal.js');

  const now = new Date(2026, 11, 29, 12, 0, 0);
  const rangeYt = getStatsDateRangeForPreset('yesterday_today', now);
  assert.deepEqual(rangeYt, {
    from: '2026-12-28',
    to: '2026-12-29',
    label: 'Вчера и Сегодня'
  });
  const range2d = getStatsDateRangeForPreset('2d', now);
  assert.deepEqual(range2d, rangeYt);

  const qYt = buildManagerStatsQueryParams({
    preset: 'yesterday_today',
    scope: 'mine',
    tzOffsetMinutes: 180
  });
  assert.equal(qYt.get('preset'), 'yesterday_today');
  assert.equal(qYt.get('scope'), 'mine');
  assert.equal(qYt.get('tzOffsetMinutes'), '180');

  const base = 'https://intraservice-mobile.lantaservice.ru';
  const statsXlsxUrl = ManagerApiClient.buildExportStatsXlsxUrl(base, {
    preset: 'yesterday_today',
    scope: 'mine',
    logins: ['ivanov', 'petrov', 'p.stasyuk'],
    tzOffsetMinutes: 180
  });
  assert.ok(statsXlsxUrl.startsWith(`${base}/api/manager/export/stats.xlsx?`));
  assert.ok(statsXlsxUrl.includes('preset=yesterday_today'));
  assert.ok(statsXlsxUrl.includes('scope=all'));
  assert.ok(statsXlsxUrl.includes('logins=ivanov%2Cpetrov'));
  assert.equal(statsXlsxUrl.includes('p.stasyuk'), false);

  const ctrl = new ManagerPortalController({
    onRequestRender: () => {},
    onLogout: () => {},
    onUnauthorized: () => {},
    onSwitchToEngineer: () => {},
    onOpenSettings: () => {},
    onToast: () => {}
  });
  ctrl.session = {
    role: 'manager',
    login: 'mgr',
    displayName: 'Менеджер Тест',
    portalBaseUrl: base,
    portalToken: 'tok-test'
  };
  ctrl.engineers = [
    { login: 'ivanov', fio: 'Иванов Иван', department: 'СЦ Москва', online: true, inWorkCount: 3, completedCount: 4, overdueCount: 1 },
    { login: 'petrov', fio: 'Петров Петр', department: 'СЦ Казань', online: false, inWorkCount: 2, completedCount: 5, overdueCount: 0 },
    { login: 'p.stasyuk', fio: 'Стасюк Павел', department: 'СЦ', online: true, inWorkCount: 1, completedCount: 1, overdueCount: 0 }
  ];
  ctrl.managerPrefs = { filterConfigured: true, selectedLogins: ['ivanov'] };
  ctrl.teamScope = 'MINE';

  ctrl.switchTab('STATS', { skipRefresh: true });
  assert.equal(ctrl.statsFiltersOpen, false, 'STATS filters must start collapsed by default');
  assert.equal(ctrl.statsSummaryOpen, false, 'STATS summary must start collapsed by default');

  const collapsedHtml = ctrl.renderHtml();
  assert.ok(collapsedHtml.includes('id="mgr-stats-period-bar-btn"'));
  assert.ok(collapsedHtml.includes('Сегодня - Мои'));
  assert.ok(collapsedHtml.includes('id="mgr-stats-toggle-filters-btn"'));
  assert.ok(collapsedHtml.includes('id="mgr-stats-toggle-summary-btn"'));
  assert.ok(collapsedHtml.includes('class="mgr-stats-summary-pills"'));
  assert.ok(collapsedHtml.includes('title="Всего заявок"'));
  assert.ok(collapsedHtml.includes('title="Просрочено"'));
  assert.ok(collapsedHtml.includes('mgr-summary-chevron'));
  assert.equal(collapsedHtml.includes('id="mgr-stats-filters-drawer"'), false, 'Filters drawer must not render while collapsed');
  assert.equal(collapsedHtml.includes('id="mgr-stats-kpi-slot"'), false, 'Expanded 2x2 KPI grid must not render while summary is collapsed');

  ctrl.statsFiltersOpen = true;
  ctrl.statsSummaryOpen = true;
  const expandedHtml = ctrl.renderHtml();
  assert.ok(expandedHtml.includes('id="mgr-stats-filters-drawer"'));
  assert.ok(expandedHtml.includes('class="mgr-stats-scope-seg"'));
  assert.ok(expandedHtml.includes('Мои (1)'));
  assert.ok(expandedHtml.includes('Все (2)'));
  assert.ok(expandedHtml.includes('data-stats-preset="yesterday_today"'));
  for (const label of ['Сегодня', 'Вчера', 'Вчера и Сегодня', '7 дней', '30 дней', 'Свой период']) {
    assert.ok(expandedHtml.includes(`<span>${label}</span>`), `Missing stats preset ${label}`);
  }
  assert.ok(expandedHtml.includes('id="mgr-stats-kpi-slot"'));
  for (const kpi of ['Всего заявок', 'В работе', 'Выполнено', 'Просрочено']) {
    assert.ok(expandedHtml.includes(kpi));
  }
  assert.equal(expandedHtml.includes('Вып.'), false);
  assert.equal(expandedHtml.includes('Проср.'), false);

  ctrl.openExportModal('STATS_XLSX');
  const statsExportHtml = ctrl._renderExportModalHtml();
  assert.ok(statsExportHtml.includes('Отчёт XLSX'));
  assert.ok(statsExportHtml.includes('Подрядчики и инженеры'));
  assert.ok(statsExportHtml.includes('data-export-eng-chk="ivanov"'));
  assert.ok(statsExportHtml.includes('data-export-eng-chk="petrov"'));
  assert.equal(statsExportHtml.includes('p.stasyuk'), false);
  assert.equal(statsExportHtml.includes('Стасюк Павел'), false);
  assert.ok(statsExportHtml.includes('data-export-preset="yesterday_today"'));
  assert.ok(statsExportHtml.includes('Вчера и Сегодня'));

  // Empty selection blocks STATS_XLSX export
  ctrl.exportModal.selectedLogins = new Set();
  await ctrl._runExportAction('download');
  assert.ok(ctrl.exportModal.errorText.includes('Выберите хотя бы одного'));

  // Non-empty selection sends logins + scope=all + preset=yesterday_today to stats.xlsx
  ctrl.exportModal.selectedLogins = new Set(['ivanov', 'petrov', 'p.stasyuk']);
  ctrl.exportModal.preset = 'yesterday_today';
  const prevFetch = globalThis.fetch;
  let capturedExportUrl = '';
  const origDeliver = ctrl._deliverExportFile.bind(ctrl);
  ctrl._deliverExportFile = async () => ({ downloaded: true });
  try {
    globalThis.fetch = async (url) => {
      capturedExportUrl = String(url);
      return {
        ok: true,
        status: 200,
        headers: { get: () => '' },
        blob: async () => new Blob(['xlsx'])
      };
    };
    await ctrl._runExportAction('download');
    assert.ok(capturedExportUrl.includes('/api/manager/export/stats.xlsx?'));
    assert.ok(capturedExportUrl.includes('preset=yesterday_today'));
    assert.ok(capturedExportUrl.includes('scope=all'));
    assert.ok(capturedExportUrl.includes('logins=ivanov%2Cpetrov'));
    assert.equal(capturedExportUrl.includes('p.stasyuk'), false);
  } finally {
    globalThis.fetch = prevFetch;
    ctrl._deliverExportFile = origDeliver;
  }
});

test('2.19.0 P0-406 & P1-407 Web Portal version bump, yesterday_today, STATS_XLSX contractor picker, and collapsible controls', () => {
  const portalIndex = fs.readFileSync(path.join(repoRoot, 'server', 'public', 'index.html'), 'utf8');
  const portalJsPath = path.join(repoRoot, 'server', 'public', 'portal.js');
  const portalJs = fs.readFileSync(portalJsPath, 'utf8');
  const portalCss = fs.readFileSync(path.join(repoRoot, 'server', 'public', 'portal.css'), 'utf8');

  execFileSync(process.execPath, ['--check', portalJsPath], { stdio: 'pipe' });

  assert.ok(portalIndex.includes('./portal.css?v=2.20.0'));
  assert.ok(portalIndex.includes('./portal.js?v=2.20.0'));
  assert.ok(portalJs.includes("const APP_VERSION = '2.20.0';"));
  assert.ok(portalJs.includes('renderVersionBadgeHtml(APP_VERSION'));
  assert.ok(portalJs.includes('Версия ${esc(APP_VERSION)}'));

  assert.ok(portalJs.includes("data-stats-preset=\"yesterday_today\""));
  assert.ok(portalJs.includes("data-exp-preset=\"yesterday_today\""));
  assert.ok(portalJs.includes('Вчера и Сегодня'));
  assert.ok(portalJs.includes('const isCompactViewport = typeof window !== \'undefined\' && window.innerWidth <= 768;'));
  assert.ok(portalJs.includes('statsFiltersCollapsed: false'));
  assert.ok(portalJs.includes('statsSummaryCollapsed: isCompactViewport'));
  assert.ok(portalJs.includes('liveSummaryCollapsed: isCompactViewport'));
  assert.ok(portalJs.includes('id="stats-collapse-filters-btn"'));
  assert.ok(portalJs.includes('id="toggle-stats-summary-btn"'));
  assert.ok(portalJs.includes('id="toggle-live-summary-btn"'));
  assert.ok(portalJs.includes('kpi-collapsible-panel'));

  // STATS_XLSX tab renders contractor picker and requires >=1 selected contractor with includeLogins: true
  const statsTabBlock = portalJs.match(/if \(tab === 'STATS_XLSX'\) \{[\s\S]*?\} else if \(tab === 'PIVOT_XLSX'\)/)?.[0] || '';
  assert.ok(statsTabBlock.includes('renderExportPartnerSelectorHtml()'));
  assert.equal(portalJs.includes('includeLogins: false'), false, 'STATS_XLSX must pass includeLogins: true');

  // CSS symmetrical 6/3 preset grid without legacy 5-preset custom span hack or 2-col 360px fallback
  assert.ok(portalCss.includes('grid-template-columns: repeat(6, minmax(0, 1fr));'));
  assert.ok(portalCss.includes('@media (max-width: 900px)'));
  assert.ok(portalCss.includes('@media (max-width: 360px)'));
  assert.equal(portalCss.includes('[data-stats-preset="custom"]'), false);
  assert.ok(portalCss.includes('.kpi-collapsible-panel'));
  assert.ok(portalCss.includes('.stats-scope-seg'));

  // Formatting hygiene: zero Unicode dashes U+2012..U+2015, U+00B7, U+2026 across modified files
  const ownedToCheck = [
    path.join(pwaDir, 'js', 'manager-portal.js'),
    path.join(pwaDir, 'css', 'app.css'),
    path.join(pwaDir, 'js', 'constants.js'),
    path.join(pwaDir, 'sw.js'),
    path.join(pwaDir, 'index.html'),
    path.join(pwaDir, 'sidestore-source.json'),
    path.join(repoRoot, 'server', 'public', 'index.html'),
    portalJsPath,
    path.join(repoRoot, 'server', 'public', 'portal.css')
  ];
  for (const filePath of ownedToCheck) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(/[\u2012-\u2015\u00B7\u2026]/.test(content), false, `Forbidden Unicode dash/dot/ellipsis found in ${path.basename(filePath)}`);
  }
});

test('2.19.0 Pass 2 remediation: Web Portal state, export query/reset, esc, period label, day sync, and Leaflet guards', () => {
  const portalJsPath = path.join(repoRoot, 'server', 'public', 'portal.js');
  const portalJs = fs.readFileSync(portalJsPath, 'utf8');
  const portalCss = fs.readFileSync(path.join(repoRoot, 'server', 'public', 'portal.css'), 'utf8');

  function loadPortalSandbox(innerWidth) {
    const noop = () => {};
    const fakeEl = () => ({
      innerHTML: '',
      textContent: '',
      value: '',
      style: { setProperty: noop },
      dataset: {},
      classList: { toggle: noop, add: noop, remove: noop },
      setAttribute: noop,
      addEventListener: noop,
      querySelectorAll: () => [],
      querySelector: () => null
    });
    const fakeDoc = {
      documentElement: { setAttribute: noop, getAttribute: () => null, style: { setProperty: noop } },
      body: {
        className: '',
        setAttribute: noop,
        getAttribute: () => null,
        classList: { toggle: noop, add: noop, remove: noop },
        appendChild: noop
      },
      createElement: fakeEl,
      fullscreenElement: null,
      addEventListener: noop,
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    };
    const fakeWin = {
      innerWidth,
      location: { origin: 'https://intra.test' },
      history: { pushState: noop, replaceState: noop },
      addEventListener: noop,
      scrollX: 0,
      scrollY: 0,
      scrollTo: noop
    };
    const ctx = vm.createContext({
      window: fakeWin,
      document: fakeDoc,
      localStorage: { getItem: () => null, setItem: noop },
      URLSearchParams,
      Date,
      Math,
      Number,
      String,
      Boolean,
      Array,
      Set,
      Map,
      RegExp,
      Object,
      JSON,
      setTimeout: () => 0,
      clearTimeout: noop,
      setInterval: () => 0,
      clearInterval: noop,
      console
    });
    const instrumented = portalJs.replace(
      /\bbootstrap\(\);\s*$/,
      'globalThis.__portalApi = { state, esc, buildExportApiQuery, openExportModal, getExportAllEngineersPool, getStatsActivePeriodLabel, getTodayIsoLocal, shiftIsoDate };'
    );
    vm.runInContext(instrumented, ctx);
    return ctx.__portalApi;
  }

  // P0-410 & P1-413: compact viewports (<= 768px) start with Summary collapsed; desktop keeps expanded
  const mobilePortal = loadPortalSandbox(390);
  assert.equal(mobilePortal.state.statsSummaryCollapsed, true);
  assert.equal(mobilePortal.state.liveSummaryCollapsed, true);

  const desktopPortal = loadPortalSandbox(1280);
  assert.equal(desktopPortal.state.statsSummaryCollapsed, false);
  assert.equal(desktopPortal.state.liveSummaryCollapsed, false);

  // P2-407: esc() escapes single quotes to &#39;
  assert.equal(desktopPortal.esc(`O'Brien "test" <a&b>`), 'O&#39;Brien &quot;test&quot; &lt;a&amp;b&gt;');

  // P1-409: buildExportApiQuery ALWAYS includes logins= and scope=all even when exportSelectionTouched === false
  desktopPortal.state.liveSnapshot = [
    { login: 'ivanov', fio: 'Иванов Иван' },
    { login: 'petrov', fio: 'Петров Петр' },
    { login: 'sidorov', fio: 'Сидоров Сергей' }
  ];
  desktopPortal.state.managerPrefs = { filterConfigured: true, selectedLogins: ['ivanov', 'petrov'] };
  desktopPortal.state.teamScope = 'MINE';
  desktopPortal.state.exportScope = 'MINE';
  desktopPortal.state.exportSelectionTouched = false;
  desktopPortal.state.exportPreset = 'yesterday_today';
  const qsUntouched = new URLSearchParams(desktopPortal.buildExportApiQuery({ includeLogins: true }));
  assert.equal(qsUntouched.get('logins'), 'ivanov,petrov');
  assert.equal(qsUntouched.get('scope'), 'all');
  assert.equal(qsUntouched.get('preset'), 'yesterday_today');

  // When > 500 contractors selected, logins is omitted
  desktopPortal.state.liveSnapshot = Array.from({ length: 505 }, (_, i) => ({ login: `eng_${i}`, fio: `Eng ${i}` }));
  desktopPortal.state.exportScope = 'ALL';
  desktopPortal.state.exportSelectionTouched = false;
  const qsOver500 = new URLSearchParams(desktopPortal.buildExportApiQuery({ includeLogins: true }));
  assert.equal(qsOver500.has('logins'), false);
  assert.equal(qsOver500.get('scope'), 'all');

  // P2-407: MINE(0) returns 0 engineers when !filterConfigured and selectedLogins is empty
  desktopPortal.state.liveSnapshot = [
    { login: 'ivanov', fio: 'Иванов Иван' },
    { login: 'petrov', fio: 'Петров Петр' }
  ];
  desktopPortal.state.managerPrefs = { filterConfigured: false, selectedLogins: [] };
  desktopPortal.state.exportScope = 'MINE';
  assert.equal(desktopPortal.getExportAllEngineersPool().length, 0);

  // P1-410 & P2-406: openExportModal resets selection/search state and converts statsPreset='day' to 'custom'
  desktopPortal.state.managerPrefs = { filterConfigured: true, selectedLogins: ['ivanov'] };
  desktopPortal.state.teamScope = 'MINE';
  desktopPortal.state.exportSelectionTouched = true;
  desktopPortal.state.exportSelectedLogins = ['petrov'];
  desktopPortal.state.exportPartnerSearch = 'Петр';
  desktopPortal.state.statsPreset = 'day';
  desktopPortal.state.statsDay = '2026-04-12';
  desktopPortal.openExportModal('STATS_XLSX');
  assert.equal(desktopPortal.state.exportSelectionTouched, false);
  assert.deepEqual(Array.from(desktopPortal.state.exportSelectedLogins), []);
  assert.equal(desktopPortal.state.exportPartnerSearch, '');
  assert.equal(desktopPortal.state.exportScope, 'MINE');
  assert.equal(desktopPortal.state.exportPreset, 'custom');
  assert.equal(desktopPortal.state.exportFrom, '2026-04-12');
  assert.equal(desktopPortal.state.exportTo, '2026-04-12');

  // P2-420 & P1-426: getStatsActivePeriodLabel({ compact }) works at any mobile width (320..768px) and keeps full form for desktop
  const narrowPortal = loadPortalSandbox(320);
  narrowPortal.state.teamScope = 'MINE';
  narrowPortal.state.statsPreset = 'yesterday_today';
  assert.equal(narrowPortal.getStatsActivePeriodLabel(), 'Вчера и Сегодня - Мои');
  narrowPortal.state.teamScope = 'HIDDEN';
  assert.equal(narrowPortal.getStatsActivePeriodLabel(), 'Вчера и Сегодня - Скрытые');
  const mobile390Portal = loadPortalSandbox(390);
  mobile390Portal.state.teamScope = 'MINE';
  mobile390Portal.state.statsPreset = 'today';
  assert.equal(mobile390Portal.getStatsActivePeriodLabel({ compact: true }), 'Сегодня - Мои');
  mobile390Portal.state.statsPreset = 'yesterday_today';
  assert.equal(mobile390Portal.getStatsActivePeriodLabel({ compact: true }), 'Вчера и Сегодня - Мои');
  desktopPortal.state.teamScope = 'ALL';
  desktopPortal.state.statsPreset = 'yesterday_today';
  assert.ok(desktopPortal.getStatsActivePeriodLabel({ compact: false }).startsWith('Вчера и Сегодня ('));
  assert.ok(desktopPortal.getStatsActivePeriodLabel({ compact: false }).endsWith(' - Все'));
  assert.ok(portalJs.includes('getStatsActivePeriodLabel({ compact: true })'));
  assert.ok(portalJs.includes('getStatsActivePeriodLabel({ compact: false })'));

  // P1-427: concise partner search placeholder and compact 3-col action bar at <= 380px
  assert.ok(portalJs.includes('placeholder="Поиск по ФИО, логину, СЦ..."'));
  const m380Block = portalCss.match(/@media \(max-width: 380px\) \{[\s\S]*?\n\}\r?\n\r?\n@media \(max-width: 360px\)/)?.[0] || '';
  assert.ok(m380Block.includes('.export-partner-actions'));
  assert.ok(m380Block.includes('grid-template-columns: repeat(3, minmax(0, 1fr));'));
  assert.ok(m380Block.includes('font-size: 9px;'));

  // P2-425: guarded initHistoryMap on mobile toggle and idempotent slider.oninput handler
  assert.ok(portalJs.includes('if (!historyMapState.map) initHistoryMap();'));
  assert.ok(portalJs.includes('slider.oninput = () => updatePlayback(Number(slider.value));'));

  // P2-405: preset click handler syncs state.statsDay on today / yesterday_today / yesterday
  assert.ok(portalJs.includes("if (preset === 'today' || preset === 'yesterday_today')"));
  assert.ok(portalJs.includes('state.statsDay = getTodayIsoLocal();'));
  assert.ok(portalJs.includes("} else if (preset === 'yesterday')"));
  assert.ok(portalJs.includes('state.statsDay = shiftIsoDate(getTodayIsoLocal(), -1);'));

  // P1-415: export-summary-strip placed AFTER renderExportPartnerSelectorHtml() in STATS_XLSX
  const statsTabSrc = portalJs.match(/if \(tab === 'STATS_XLSX'\) \{[\s\S]*?\} else if \(tab === 'PIVOT_XLSX'\)/)?.[0] || '';
  assert.ok(
    statsTabSrc.indexOf('renderExportPartnerSelectorHtml()') < statsTabSrc.indexOf('export-summary-strip'),
    'Contractor picker must appear above export-summary-strip'
  );

  // P1-416: engineer cell wrapped in .stats-eng-cell-val
  assert.ok(portalJs.includes('<div class="stats-eng-cell-val">'));
  assert.ok(portalCss.includes('.stats-eng-cell-val'));

  // P1-414 & P2-419: 3-column preset grid preserved down to 320px and crisp 4-sided borders on light inputs
  const m360Block = portalCss.match(/@media \(max-width: 360px\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.equal(m360Block.includes('repeat(2,'), false, '360px media query must NOT fall back to 2 columns');
  assert.ok(m360Block.includes('font-size: 9.2px;'));
  assert.ok(portalCss.includes('--f-top: #ffffff;'));
  assert.ok(portalCss.includes('--border: rgba(15, 23, 42, 0.22);'));

  // Leaflet _leaflet_pos safety guards
  assert.ok(portalJs.includes('typeof map.stop === \'function\''));
  assert.ok(portalJs.includes('el.offsetWidth > 0 && el.offsetHeight > 0'));
});

test('2.19.0 Pass 2 remediation: PWA ManagerPortal _patchStatsTabInPlace meta slot, non-stacking export listener, and day-to-custom export', async () => {
  const { ManagerPortalController } = await import('../js/manager-portal.js');
  const mgrSrc = fs.readFileSync(path.join(pwaDir, 'js', 'manager-portal.js'), 'utf8');
  const appCss = fs.readFileSync(path.join(pwaDir, 'css', 'app.css'), 'utf8');

  // P1-412 (Team 106): #mgr-open-export-eng-btn must NOT be bound inside _bindLiveDynamicEvents()
  const dynBindMatch = mgrSrc.match(/_bindLiveDynamicEvents\(\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(dynBindMatch, '_bindLiveDynamicEvents method must exist');
  assert.equal(
    dynBindMatch[0].includes('mgr-open-export-eng-btn'),
    false,
    '#mgr-open-export-eng-btn must be bound statically in bindEvents(), not _bindLiveDynamicEvents()'
  );

  // P1-411 (Team 106): _patchStatsTabInPlace patches #mgr-stats-meta-slot for statsError and statsIsFallback
  const ctrl = new ManagerPortalController({
    session: { role: 'manager', portalBaseUrl: 'https://portal.test', portalToken: 'tok' },
    onRequestRender: () => {}
  });
  ctrl.tab = 'STATS';
  ctrl.engineers = [{ login: 'ivanov', fio: 'Иванов Иван', online: true, inWorkCount: 2, completedCount: 1, overdueCount: 0 }];
  ctrl.statsData = {
    summary: { engineerCount: 1, totalCount: 3, inProgressCount: 2, completedCount: 1, overdueCount: 0 },
    engineers: [{ login: 'ivanov', fio: 'Иванов Иван', online: true, totalCount: 3, inProgressCount: 2, completedCount: 1, overdueCount: 0 }]
  };

  const initialHtml = ctrl._renderStatsTab();
  assert.ok(initialHtml.includes('id="mgr-stats-meta-slot"'));

  const mockEls = {
    'mgr-stats-meta-slot': { innerHTML: '' },
    'mgr-stats-summary-slot': { innerHTML: '' },
    'mgr-stats-list-slot': { innerHTML: '', scrollTop: 0 },
    'mgr-stats-period-lbl': { textContent: '' },
    'mgr-refresh-btn': { innerHTML: '' }
  };
  const prevDoc = globalThis.document;
  globalThis.document = {
    getElementById: (id) => mockEls[id] || null,
    querySelectorAll: () => []
  };
  try {
    ctrl.statsError = 'Некорректный диапазон дат';
    ctrl.statsIsFallback = false;
    ctrl._patchStatsTabInPlace();
    assert.ok(mockEls['mgr-stats-meta-slot'].innerHTML.includes('Некорректный диапазон дат'));
    assert.equal(mockEls['mgr-stats-meta-slot'].innerHTML.includes('оперативные данные'), false);

    ctrl.statsError = null;
    ctrl.statsIsFallback = true;
    ctrl._patchStatsTabInPlace();
    assert.equal(mockEls['mgr-stats-meta-slot'].innerHTML.includes('Некорректный диапазон дат'), false);
    assert.ok(mockEls['mgr-stats-meta-slot'].innerHTML.includes('оперативные данные'));

    ctrl.statsIsFallback = false;
    ctrl._patchStatsTabInPlace();
    assert.equal(mockEls['mgr-stats-meta-slot'].innerHTML, '');
  } finally {
    globalThis.document = prevDoc;
  }

  // P2-406 (PWA): openExportModal converts statsPreset='day' -> preset='custom' with from=to=statsDay
  ctrl.statsPreset = 'day';
  ctrl.statsDay = '2026-04-10';
  ctrl.openExportModal('STATS_XLSX');
  assert.equal(ctrl.exportModal.preset, 'custom');
  assert.equal(ctrl.exportModal.from, '2026-04-10');
  assert.equal(ctrl.exportModal.to, '2026-04-10');

  // P1-412 (Team 125): .mgr-export-info-card sits BELOW contractor picker and omits duplicate count row
  const modalHtml = ctrl._renderExportModalHtml();
  assert.ok(
    modalHtml.indexOf('mgr-export-checklist') < modalHtml.indexOf('mgr-export-info-card'),
    'Contractor picker must appear above .mgr-export-info-card'
  );
  assert.equal(modalHtml.includes('Выбрано подрядчиков'), false);

  // P1-413 & P1-411 (Team 125): 340px icon-only export trigger with aria-label and equal-row preset grid
  assert.ok(initialHtml.includes('id="mgr-open-export-stats-btn" title="Выгрузка" aria-label="Выгрузка"'));
  assert.ok(appCss.includes('@media (max-width: 340px)'));
  assert.ok(appCss.includes('#mgr-open-export-stats-btn.mgr-export-trigger-btn'));
  assert.ok(appCss.includes('grid-auto-rows: 1fr;'));
});

test('2.20.0 STORM PRISM 5.0.0: HTML entrypoints, 10 unboxed icon packs, defaults, Settings-only badge, Portal APIs, and ASCII hygiene', async () => {
  const iconsMod = await import('../js/icons.js');
  const themeMod = await import('../js/privacyAndTheme.js');
  const { esc: escFn } = await import('../js/constants.js');

  const expectedPackIds = [
    'sculpted_toy_hd',
    'ultra_gloss_3d',
    'jewel_enamel_chrome',
    'hyper_vector_25d',
    'studio_cel_vivid',
    'anodized_neon_precision',
    'crisp_optical_glass',
    'vivid_porcelain_3d',
    'premium_ink_vivid',
    'luxe_electro_3d'
  ];

  // 1. pwa/index.html & server/public/index.html STORM PRISM 5.0.0 wiring
  const pwaIndex = fs.readFileSync(path.join(pwaDir, 'index.html'), 'utf8');
  const portalIndex = fs.readFileSync(path.join(repoRoot, 'server', 'public', 'index.html'), 'utf8');
  for (const [name, html] of [['pwa/index.html', pwaIndex], ['server/public/index.html', portalIndex]]) {
    assert.ok(html.includes('storm_prism.css?v=2.20.0'), `${name} must load storm_prism.css?v=2.20.0`);
    assert.ok(html.includes('storm_prism.js?v=2.20.0'), `${name} must load storm_prism.js?v=2.20.0`);
    assert.ok(html.includes('data-theme="t03"'), `${name} must default to data-theme="t03"`);
    assert.ok(html.includes('data-icon-pack="sculpted_toy_hd"'), `${name} must default to data-icon-pack="sculpted_toy_hd"`);
    assert.ok(html.includes('data-struct="s1"'), `${name} must default to data-struct="s1"`);
    assert.ok(html.includes('class="storm-skip-link"'), `${name} must include .storm-skip-link`);
    assert.match(
      html,
      /<div id="storm-settings-badge-anchor"[^>]*hidden[^>]*>.*STORM PRISM 5\.0\.0.*<\/div>/s,
      `${name} must keep #storm-settings-badge-anchor hidden`
    );
  }

  // 2. pwa/js/icons.js 10 crisp unboxed icon packs, default sculpted_toy_hd, legacy normalization
  assert.equal(iconsMod.DEFAULT_ICON_PACK, 'sculpted_toy_hd');
  assert.deepEqual(iconsMod.STORM_ICON_PACKS.map((p) => p.id), expectedPackIds);
  for (const legacy of ['minimal', 'studio_3d', 'neo_enamel', 'vector_ink', 'duotone_pro', 'sovereign_3d', 'prism_glass', 'prism_neo', 'unknown_pack', '']) {
    assert.equal(iconsMod.normalizeIconPack(legacy), 'sculpted_toy_hd', `Legacy pack "${legacy}" must normalize to sculpted_toy_hd`);
  }
  for (const packId of expectedPackIds) {
    assert.equal(iconsMod.normalizeIconPack(packId), packId);
    iconsMod.setActiveIconPack(packId);
    const svg = iconsMod.svgIcon('settings', 20);
    assert.ok(svg.includes('class="storm-ico '), `svgIcon must output svg.storm-ico for ${packId}`);
    assert.ok(svg.includes('viewBox="0 0 32 32"'), `svgIcon must use viewBox="0 0 32 32" for ${packId}`);
    assert.equal(svg.includes('<feGaussianBlur'), false, `svgIcon must contain zero <feGaussianBlur> for ${packId}`);
  }
  iconsMod.setActiveIconPack('sculpted_toy_hd');

  // 3. pwa/js/privacyAndTheme.js defaults, option catalogs, and Settings-only STORM PRISM badge
  assert.equal(themeMod.DEFAULT_THEME_ID, 'midnight');
  assert.equal(themeMod.DEFAULT_PRISM_THEME_ID, 't03');
  assert.equal(themeMod.DEFAULT_ICON_PACK, 'sculpted_toy_hd');
  assert.equal(themeMod.DEFAULT_STRUCT_ID, 's1');
  assert.equal(themeMod.DEFAULT_FONT_NAME, 'Century Gothic');
  assert.equal(themeMod.STORM_THEMES.length, 13);
  assert.equal(themeMod.STORM_ACCENTS.length, 13);
  assert.equal(themeMod.STORM_STRUCTS.length, 5);
  assert.equal(themeMod.STORM_ICON_PACKS.length, 10);
  assert.equal(themeMod.STORM_FONTS.length, 11);
  assert.equal(themeMod.STORM_LANGUAGES.length, 17);
  assert.equal(themeMod.STORM_LANGUAGES[0].code, 'auto');

  const settingsAppearanceHtml = themeMod.renderUnifiedSettingsModalHtml(escFn, { activeSection: 'appearance' });
  assert.ok(settingsAppearanceHtml.includes('pwa-live-preview-stage'));
  assert.ok(settingsAppearanceHtml.includes('data-design-system="STORM PRISM"'));
  assert.ok(settingsAppearanceHtml.includes('STORM PRISM 5.0.0'));
  for (const t of themeMod.STORM_THEMES) {
    assert.ok(settingsAppearanceHtml.includes(`data-pick-theme="${t.id}"`));
  }
  for (const a of themeMod.STORM_ACCENTS) {
    assert.ok(settingsAppearanceHtml.includes(`data-pick-accent="${a.hex}"`));
  }
  for (const st of themeMod.STORM_STRUCTS) {
    assert.ok(settingsAppearanceHtml.includes(`data-pick-struct="${st.id}"`));
  }
  for (const p of themeMod.STORM_ICON_PACKS) {
    assert.ok(settingsAppearanceHtml.includes(`data-pick-icon-pack="${p.id}"`));
  }
  for (const f of themeMod.STORM_FONTS) {
    assert.ok(settingsAppearanceHtml.includes(`data-pick-font="${f.id}"`));
  }
  for (const lg of themeMod.STORM_LANGUAGES) {
    assert.ok(settingsAppearanceHtml.includes(`data-pick-lang="${lg.code}"`));
  }

  // Ensure STORM PRISM badge is NOT rendered outside Settings in list/detail/login views
  const viewsMod = await import('../js/listAndDetailViews.js');
  const loginHtml = viewsMod.renderLoginHtml({
    locationStatus: 'READY', loginInput: '', passwordInput: '',
    rememberMe: true, showPassword: false, loginLoading: false
  });
  assert.equal(loginHtml.includes('STORM PRISM'), false);
  assert.equal(loginHtml.includes('data-design-system='), false);

  // 4. server/public/portal.js 2.20.0 defaults, 10 icon packs, normalization, and PRISM 5.0.0 APIs
  const portalJs = fs.readFileSync(path.join(repoRoot, 'server', 'public', 'portal.js'), 'utf8');
  assert.ok(portalJs.includes("const APP_VERSION = '2.20.0';"));
  assert.ok(portalJs.includes("const APP_BUILD = '61';"));
  assert.ok(portalJs.includes("return 't03';"));
  assert.ok(portalJs.includes("const DEFAULT_ICON_PACK = 'sculpted_toy_hd';"));
  for (const packId of expectedPackIds) {
    assert.ok(portalJs.includes(`id: '${packId}'`), `portal.js must include icon pack ${packId}`);
  }
  for (const legacy of ['minimal', 'studio_3d', 'neo_enamel', 'vector_ink', 'duotone_pro', 'sovereign_3d', "val.startsWith('prism_')"]) {
    assert.ok(portalJs.includes(legacy), `portal.js must normalize legacy pack ${legacy}`);
  }
  for (const api of ['StormModalStack', 'StormLivePreview', 'StormCookieConsent', 'StormLegalFooter', 'StormSiteShield']) {
    assert.ok(portalJs.includes(api), `portal.js must integrate ${api}`);
  }

  // 5. storm_prism.js ecosystem checks: CookieConsent dual persistence, LegalFooter plain copyright, LIFO ModalStack
  const prismJs = fs.readFileSync(path.join(pwaDir, 'vendor', 'storm_prism', 'storm_prism.js'), 'utf8');
  assert.ok(prismJs.includes('const StormModalStack ='));
  assert.ok(prismJs.includes('const StormLivePreview ='));
  assert.ok(prismJs.includes('const StormCookieConsent ='));
  assert.ok(prismJs.includes('const StormLegalFooter ='));
  assert.ok(prismJs.includes('const StormSiteShield ='));
  assert.ok(prismJs.includes('doc.cookie = STORAGE_KEY +'));
  assert.ok(prismJs.includes('globalScope.localStorage.setItem(STORAGE_KEY'));
  assert.ok(prismJs.includes("setAttribute('data-no-emoji-replace', '1')"));
  assert.ok(prismJs.includes('StormModalStack.popTop()'));

  // 6. Zero forbidden Unicode chars (U+2012..U+2015, U+00B7, U+2026)
  const prismFilesToCheck = [
    path.join(pwaDir, 'index.html'),
    path.join(pwaDir, 'js', 'icons.js'),
    path.join(pwaDir, 'js', 'privacyAndTheme.js'),
    path.join(pwaDir, 'js', 'listAndDetailViews.js'),
    path.join(repoRoot, 'server', 'public', 'index.html'),
    path.join(repoRoot, 'server', 'public', 'portal.js'),
    path.join(pwaDir, 'tests', 'pwa-logic.test.mjs')
  ];
  for (const fp of prismFilesToCheck) {
    const content = fs.readFileSync(fp, 'utf8');
    assert.equal(
      /[\u2012-\u2015\u00B7\u2026]/.test(content),
      false,
      `Forbidden Unicode dash/dot/ellipsis found in ${path.basename(fp)}`
    );
  }
});
