import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MOBILE_SESSION_TTL_MS,
  SESSION_COOKIE_NAME,
  authenticatePortalUser,
  buildAuthConfig,
  canonicalizeLogin,
  extractBearerToken,
  findConfiguredRoleEntry,
  getExcludedManagerLogins,
  hashSessionToken,
  isExcludedEngineerIdentity,
  parseCookies,
  signSessionCookie,
  timingSafeStrEqual,
  verifyIntraServiceCredentials,
  verifySessionToken
} from './auth.js';
import { PortalDb, computeDayBoundsUtcMs, formatLogsCsv, formatRuDateIso, formatRuDateTime, resolveStatsPeriod } from './db.js';
import { isTestOrDummyAccount, parseExtraSystemLogins, syncIntraServiceDirectory } from './intraSync.js';
import { XLSX_STYLE, buildXlsxWorkbook, colLetter } from './xlsxBuilder.js';

const MAX_BODY_BYTES = 256 * 1024;
const SERVER_VERSION = '2.20.0';
const DIRECTORY_SCHEMA_VERSION = 'contractors-sc-v1';
const BASE_TEST_DUMMY_LOGINS = ['testsc'];
const DEFAULT_ALLOWED_ORIGINS = [
  'https://intraservice-mobile.lantaservice.ru',
  'https://lantaservice.github.io'
];

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const ICON_FALLBACK_ROUTES = new Set([
  '/favicon.ico',
  '/AppIcon.ico',
  '/portal/favicon.ico',
  '/portal/AppIcon.ico'
]);

function isRequestHttps(req) {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return xfProto.split(',')[0].trim() === 'https' || Boolean(req.socket?.encrypted);
}

function buildSessionCookieHeader(token, maxAgeSec, req) {
  const securePart = isRequestHttps(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${securePart}`;
}

function escHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatRuDateShort(isoStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '').trim());
  if (!m) return String(isoStr || '');
  return `${m[3]}.${m[2]}`;
}

function formatRuDateFull(isoStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '').trim());
  if (!m) return String(isoStr || '');
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function scopeLabelRu(scope) {
  if (scope === 'mine') return 'Мои инженеры';
  if (scope === 'hidden') return 'Скрытые инженеры';
  return 'Все инженеры';
}

function parseManagerExportQuery(parsedUrl, db, user, defaultTzOffset) {
  const rawTz = parsedUrl.searchParams.get('tzOffsetMinutes');
  let reqTz = defaultTzOffset;
  if (rawTz !== null && rawTz !== '') {
    const nTz = Number(rawTz);
    if (!Number.isInteger(nTz) || nTz < -720 || nTz > 840) {
      return { ok: false, status: 400, error: 'Некорректное смещение часового пояса' };
    }
    reqTz = nTz;
  }

  const day = parsedUrl.searchParams.get('day') || '';
  const fromDate = parsedUrl.searchParams.get('from') || '';
  const toDate = parsedUrl.searchParams.get('to') || '';
  const preset = parsedUrl.searchParams.get('preset') || 'today';
  const periodCheck = resolveStatsPeriod({
    preset,
    day,
    fromDate,
    toDate,
    tzOffsetMinutes: reqTz
  });
  if (!periodCheck.ok) {
    return { ok: false, status: 400, error: periodCheck.error };
  }

  let rawLoginsParams = parsedUrl.searchParams.getAll('logins').filter((v) => String(v || '').trim() !== '');
  if (rawLoginsParams.length === 0) {
    rawLoginsParams = parsedUrl.searchParams.getAll('login').filter((v) => String(v || '').trim() !== '');
  }
  let logins = null;
  if (rawLoginsParams.length > 0) {
    const combined = rawLoginsParams
      .flatMap((v) => String(v || '').split(','))
      .map((s) => s.trim())
      .filter(Boolean);
    if (combined.length > 500) {
      return { ok: false, status: 400, error: 'Слишком много логинов в фильтре (максимум 500)' };
    }
    if (combined.some((l) => l.length > 120 || /[\r\n\0]/.test(l))) {
      return { ok: false, status: 400, error: 'Некорректный формат параметра logins' };
    }
    const canonList = combined.map((l) => canonicalizeLogin(l)).filter(Boolean);
    if (canonList.length > 0) logins = canonList;
  }

  const scopeParam = String(parsedUrl.searchParams.get('scope') || '').trim().toLowerCase();
  const prefs = db.getManagerPrefs(user.username);
  const effScope = scopeParam || (logins ? 'all' : (prefs.filterConfigured ? 'mine' : 'all'));
  if (!['mine', 'hidden', 'all'].includes(effScope)) {
    return { ok: false, status: 400, error: 'Некорректный фильтр области инженеров' };
  }

  const groupByRaw = String(parsedUrl.searchParams.get('groupBy') || 'department').trim().toLowerCase();
  if (!['department', 'partner'].includes(groupByRaw)) {
    return { ok: false, status: 400, error: 'Некорректная группировка (ожидается department или partner)' };
  }

  return {
    ok: true,
    tzOffsetMinutes: reqTz,
    day,
    fromDate,
    toDate,
    preset,
    scope: effScope,
    logins,
    groupBy: groupByRaw,
    period: periodCheck
  };
}

function buildStatsXlsxBuffer(exportData, tzOffsetMinutes, { explicitLogins = false } = {}) {
  const fromRu = formatRuDateFull(exportData.period.from);
  const toRu = formatRuDateFull(exportData.period.to);
  const genRu = formatRuDateTime(Date.now(), tzOffsetMinutes);
  const scopeRu = scopeLabelRu(exportData.scope);
  const filterNote = explicitLogins
    ? `Выбрано подрядчиков: ${exportData.engineers.length}`
    : `Область: ${scopeRu} | Инженеров: ${exportData.engineers.length}`;

  // Sheet 1: Сводка по инженерам
  const s1Header = [
    { v: '№', s: XLSX_STYLE.HEADER },
    { v: 'Инженер (ФИО)', s: XLSX_STYLE.HEADER },
    { v: 'Логин', s: XLSX_STYLE.HEADER },
    { v: 'Подразделение', s: XLSX_STYLE.HEADER },
    { v: 'Статус', s: XLSX_STYLE.HEADER },
    { v: 'Всего заявок', s: XLSX_STYLE.HEADER },
    { v: 'В работе', s: XLSX_STYLE.HEADER },
    { v: 'Выполнено', s: XLSX_STYLE.HEADER },
    { v: 'Просрочено', s: XLSX_STYLE.HEADER },
    { v: '% выполнения', s: XLSX_STYLE.HEADER }
  ];
  const s1Rows = [
    {
      height: 26,
      cells: [
        { v: 'IntraService - Сводка по инженерам', s: XLSX_STYLE.TITLE, skipSanitize: true },
        ...new Array(9).fill({ v: '', s: XLSX_STYLE.TITLE })
      ]
    },
    {
      height: 20,
      cells: [
        { v: `Период: ${fromRu} - ${toRu} | По дате регистрации | ${filterNote} | Сформирован: ${genRu}`, s: XLSX_STYLE.SUBTITLE, skipSanitize: true },
        ...new Array(9).fill({ v: '', s: XLSX_STYLE.SUBTITLE })
      ]
    },
    { height: 8, cells: [] },
    { height: 28, cells: s1Header }
  ];

  exportData.engineers.forEach((eng, idx) => {
    s1Rows.push({
      height: 21,
      cells: [
        { v: idx + 1, t: 'n', s: XLSX_STYLE.DATA_CENTER },
        { v: eng.fio || eng.login, s: XLSX_STYLE.DATA_TEXT },
        { v: eng.login, s: XLSX_STYLE.DATA_TEXT },
        { v: eng.department || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: eng.department === '' },
        { v: eng.online ? 'Онлайн' : 'Офлайн', s: eng.online ? XLSX_STYLE.OK_CENTER : XLSX_STYLE.DATA_CENTER },
        { v: eng.totalCount, t: 'n', s: XLSX_STYLE.DATA_INT },
        { v: eng.inProgressCount, t: 'n', s: XLSX_STYLE.DATA_INT },
        { v: eng.completedCount, t: 'n', s: XLSX_STYLE.DATA_INT },
        { v: eng.overdueCount, t: 'n', s: eng.overdueCount > 0 ? XLSX_STYLE.ALERT_INT : XLSX_STYLE.DATA_INT },
        { v: eng.completionRate, t: 'n', s: XLSX_STYLE.DATA_PCT }
      ]
    });
  });

  const s1Sum = exportData.summary;
  const s1Pct = s1Sum.totalCount > 0 ? s1Sum.completedCount / s1Sum.totalCount : 0;
  s1Rows.push({
    height: 23,
    cells: [
      { v: '', s: XLSX_STYLE.TOTAL_CENTER },
      { v: `ИТОГО (${exportData.engineers.length})`, s: XLSX_STYLE.TOTAL_TEXT },
      { v: '', s: XLSX_STYLE.TOTAL_TEXT },
      { v: '', s: XLSX_STYLE.TOTAL_TEXT },
      { v: '', s: XLSX_STYLE.TOTAL_CENTER },
      { v: s1Sum.totalCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: s1Sum.inProgressCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: s1Sum.completedCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: s1Sum.overdueCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: s1Pct, t: 'n', s: XLSX_STYLE.TOTAL_PCT }
    ]
  });

  const s1LastDataRow = 4 + exportData.engineers.length;

  // Sheet 2: Детализация заявок
  const s2Header = [
    { v: '№', s: XLSX_STYLE.HEADER },
    { v: 'Инженер (ФИО)', s: XLSX_STYLE.HEADER },
    { v: 'Подразделение', s: XLSX_STYLE.HEADER },
    { v: '№ заявки', s: XLSX_STYLE.HEADER },
    { v: 'Название', s: XLSX_STYLE.HEADER },
    { v: 'Заказчик', s: XLSX_STYLE.HEADER },
    { v: 'Сервис', s: XLSX_STYLE.HEADER },
    { v: 'Статус', s: XLSX_STYLE.HEADER },
    { v: 'Срок', s: XLSX_STYLE.HEADER },
    { v: 'Просрочена', s: XLSX_STYLE.HEADER },
    { v: 'Создана', s: XLSX_STYLE.HEADER },
    { v: 'Закрыта', s: XLSX_STYLE.HEADER }
  ];
  const s2Rows = [
    {
      height: 26,
      cells: [
        { v: 'IntraService - Детализация заявок', s: XLSX_STYLE.TITLE, skipSanitize: true },
        ...new Array(11).fill({ v: '', s: XLSX_STYLE.TITLE })
      ]
    },
    {
      height: 20,
      cells: [
        { v: `Период: ${fromRu} - ${toRu} | По дате регистрации | Заявок: ${exportData.tickets.length} | Сформирован: ${genRu}`, s: XLSX_STYLE.SUBTITLE, skipSanitize: true },
        ...new Array(11).fill({ v: '', s: XLSX_STYLE.SUBTITLE })
      ]
    },
    { height: 28, cells: s2Header }
  ];

  if (exportData.tickets.length === 0) {
    s2Rows.push({
      height: 21,
      cells: [
        { v: 0, t: 'n', s: XLSX_STYLE.DATA_CENTER },
        { v: 'Нет заявок за выбранный период', s: XLSX_STYLE.DATA_TEXT },
        ...new Array(10).fill({ v: '', s: XLSX_STYLE.DATA_TEXT })
      ]
    });
  } else {
    exportData.tickets.forEach((t, idx) => {
      s2Rows.push({
        height: 21,
        cells: [
          { v: idx + 1, t: 'n', s: XLSX_STYLE.DATA_CENTER },
          { v: t.fio, s: XLSX_STYLE.DATA_TEXT },
          { v: t.department || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: t.department === '' },
          { v: t.id, t: 'n', s: XLSX_STYLE.DATA_INT },
          { v: t.name, s: XLSX_STYLE.DATA_TEXT },
          { v: t.customerName || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: t.customerName === '' },
          { v: t.serviceName || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: t.serviceName === '' },
          { v: t.statusName, s: XLSX_STYLE.DATA_CENTER },
          { v: t.deadlineText || '-', s: XLSX_STYLE.DATA_CENTER, skipSanitize: t.deadlineText === '' },
          { v: t.isOverdue ? 'Да' : 'Нет', s: t.isOverdue ? XLSX_STYLE.ALERT_CENTER : XLSX_STYLE.DATA_CENTER },
          { v: t.createdText || '-', s: XLSX_STYLE.DATA_CENTER, skipSanitize: t.createdText === '' },
          { v: t.closedText || '-', s: XLSX_STYLE.DATA_CENTER, skipSanitize: t.closedText === '' }
        ]
      });
    });
  }

  const s2LastDataRow = 3 + Math.max(1, exportData.tickets.length);

  return buildXlsxWorkbook([
    {
      name: 'Сводка по инженерам',
      freezeRows: 4,
      autoFilterRef: `A4:J${Math.max(4, s1LastDataRow)}`,
      merges: ['A1:J1', 'A2:J2'],
      colWidths: [6, 30, 18, 24, 12, 14, 12, 13, 13, 15],
      rows: s1Rows
    },
    {
      name: 'Детализация заявок',
      freezeRows: 3,
      autoFilterRef: `A3:L${Math.max(3, s2LastDataRow)}`,
      merges: ['A1:L1', 'A2:L2'],
      colWidths: [6, 26, 22, 12, 38, 24, 22, 18, 18, 12, 18, 18],
      rows: s2Rows
    }
  ]);
}

function buildPivotDateBuckets(fromIso, toIso, tzOffsetMinutes) {
  const fromB = computeDayBoundsUtcMs(fromIso, tzOffsetMinutes);
  const toB = computeDayBoundsUtcMs(toIso, tzOffsetMinutes);
  if (!fromB || !toB) return [{ from: fromIso, to: toIso, label: formatRuDateShort(fromIso) }];
  const dayMs = 24 * 60 * 60_000;
  const spanDays = Math.max(1, Math.round((toB.endMs - fromB.startMs) / dayMs));
  const buckets = [];
  if (spanDays <= 31) {
    for (let i = 0; i < spanDays; i++) {
      const iso = formatRuDateIso(fromB.startMs + i * dayMs + 12 * 3600_000, tzOffsetMinutes);
      buckets.push({ from: iso, to: iso, label: formatRuDateShort(iso) });
    }
  } else {
    for (let i = 0; i < spanDays; i += 7) {
      const startIso = formatRuDateIso(fromB.startMs + i * dayMs + 12 * 3600_000, tzOffsetMinutes);
      const endOffset = Math.min(spanDays - 1, i + 6);
      const endIso = formatRuDateIso(fromB.startMs + endOffset * dayMs + 12 * 3600_000, tzOffsetMinutes);
      buckets.push({
        from: startIso,
        to: endIso,
        label: startIso === endIso ? formatRuDateShort(startIso) : `${formatRuDateShort(startIso)}-${formatRuDateShort(endIso)}`
      });
    }
  }
  return buckets;
}

function buildPivotXlsxBuffer(exportData, groupBy, tzOffsetMinutes, { explicitLogins = false } = {}) {
  const fromRu = formatRuDateFull(exportData.period.from);
  const toRu = formatRuDateFull(exportData.period.to);
  const genRu = formatRuDateTime(Date.now(), tzOffsetMinutes);
  const pivotFilterNote = explicitLogins
    ? `Выбрано подрядчиков: ${exportData.engineers.length}`
    : `Область: ${scopeLabelRu(exportData.scope)} | Партнеров: ${exportData.engineers.length}`;
  const ticketsByLogin = new Map();
  for (const t of exportData.tickets) {
    const key = canonicalizeLogin(t.login);
    if (!ticketsByLogin.has(key)) ticketsByLogin.set(key, []);
    ticketsByLogin.get(key).push(t);
  }

  // Group engineers for Pivot Sheet 1 & Sheet 2
  const groups = [];
  if (groupBy === 'partner') {
    for (const eng of exportData.engineers) {
      const engTickets = ticketsByLogin.get(canonicalizeLogin(eng.login)) || [];
      const svcMap = new Map();
      for (const t of engTickets) {
        if (t.isRejected) continue;
        const svc = t.serviceName || 'Прочие услуги';
        let st = svcMap.get(svc);
        if (!st) {
          st = { label: svc, totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0, reqDocCount: 0 };
          svcMap.set(svc, st);
        }
        st.totalCount += 1;
        if (t.isCompleted || t.isClosed) st.completedCount += 1;
        else st.inProgressCount += 1;
        if (t.isOverdue) st.overdueCount += 1;
        if (t.isReqDoc) st.reqDocCount += 1;
      }
      groups.push({
        name: eng.fio || eng.login,
        engineers: [eng],
        serviceChildren: Array.from(svcMap.values()).sort((a, b) => b.totalCount - a.totalCount),
        totalCount: eng.totalCount,
        inProgressCount: eng.inProgressCount,
        completedCount: eng.completedCount,
        overdueCount: eng.overdueCount,
        reqDocCount: eng.reqDocCount
      });
    }
  } else {
    const deptMap = new Map();
    for (const eng of exportData.engineers) {
      const dept = eng.department || 'Без подразделения';
      let g = deptMap.get(dept);
      if (!g) {
        g = { name: dept, engineers: [], serviceChildren: [], totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0, reqDocCount: 0 };
        deptMap.set(dept, g);
      }
      g.engineers.push(eng);
      g.totalCount += eng.totalCount;
      g.inProgressCount += eng.inProgressCount;
      g.completedCount += eng.completedCount;
      g.overdueCount += eng.overdueCount;
      g.reqDocCount += eng.reqDocCount;
    }
    groups.push(...Array.from(deptMap.values()).sort((a, b) => (
      (b.totalCount - a.totalCount) || a.name.localeCompare(b.name, 'ru')
    )));
  }

  // Sheet 1: Сводная по группам
  const p1Headers = [
    { v: 'Группа / Партнер', s: XLSX_STYLE.HEADER },
    { v: 'Логин', s: XLSX_STYLE.HEADER },
    { v: 'Статус', s: XLSX_STYLE.HEADER },
    { v: 'Всего заявок', s: XLSX_STYLE.HEADER },
    { v: 'В работе', s: XLSX_STYLE.HEADER },
    { v: 'Выполнено', s: XLSX_STYLE.HEADER },
    { v: 'Просрочено', s: XLSX_STYLE.HEADER },
    { v: 'Требует ДОК', s: XLSX_STYLE.HEADER },
    { v: '% выполнения', s: XLSX_STYLE.HEADER }
  ];
  const p1Rows = [
    {
      height: 26,
      cells: [
        { v: 'IntraService - Сводная таблица (Pivot)', s: XLSX_STYLE.TITLE, skipSanitize: true },
        ...new Array(8).fill({ v: '', s: XLSX_STYLE.TITLE })
      ]
    },
    {
      height: 20,
      cells: [
        { v: `Период: ${fromRu} - ${toRu} | По дате регистрации | Группировка: ${groupBy === 'partner' ? 'По партнерам' : 'По подразделениям'} | ${pivotFilterNote} | Сформирован: ${genRu}`, s: XLSX_STYLE.SUBTITLE, skipSanitize: true },
        ...new Array(8).fill({ v: '', s: XLSX_STYLE.SUBTITLE })
      ]
    },
    { height: 8, cells: [] },
    { height: 28, cells: p1Headers }
  ];

  for (const g of groups) {
    const gRate = g.totalCount > 0 ? g.completedCount / g.totalCount : 0;
    const grpTitle = groupBy === 'department' ? `${g.name} (${g.engineers.length})` : g.name;
    const grpLogin = groupBy === 'partner' ? (g.engineers[0]?.login || '') : '';
    const grpOnline = groupBy === 'partner' ? (g.engineers[0]?.online ? 'Онлайн' : 'Офлайн') : '';
    p1Rows.push({
      height: 22,
      outlineLevel: 0,
      cells: [
        { v: grpTitle, s: XLSX_STYLE.GROUP_TEXT },
        { v: grpLogin, s: XLSX_STYLE.GROUP_TEXT },
        { v: grpOnline, s: XLSX_STYLE.GROUP_CENTER },
        { v: g.totalCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: g.inProgressCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: g.completedCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: g.overdueCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: g.reqDocCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: gRate, t: 'n', s: XLSX_STYLE.GROUP_PCT }
      ]
    });

    if (groupBy === 'partner') {
      for (const sc of g.serviceChildren) {
        const sRate = sc.totalCount > 0 ? sc.completedCount / sc.totalCount : 0;
        p1Rows.push({
          height: 20,
          outlineLevel: 1,
          cells: [
            { v: `  ${sc.label}`, s: XLSX_STYLE.DATA_TEXT },
            { v: '', s: XLSX_STYLE.DATA_TEXT },
            { v: 'Услуга', s: XLSX_STYLE.DATA_CENTER },
            { v: sc.totalCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: sc.inProgressCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: sc.completedCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: sc.overdueCount, t: 'n', s: sc.overdueCount > 0 ? XLSX_STYLE.ALERT_INT : XLSX_STYLE.DATA_INT },
            { v: sc.reqDocCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: sRate, t: 'n', s: XLSX_STYLE.DATA_PCT }
          ]
        });
      }
    } else {
      for (const eng of g.engineers) {
        p1Rows.push({
          height: 20,
          outlineLevel: 1,
          cells: [
            { v: `  ${eng.fio || eng.login}`, s: XLSX_STYLE.DATA_TEXT },
            { v: eng.login, s: XLSX_STYLE.DATA_TEXT },
            { v: eng.online ? 'Онлайн' : 'Офлайн', s: eng.online ? XLSX_STYLE.OK_CENTER : XLSX_STYLE.DATA_CENTER },
            { v: eng.totalCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: eng.inProgressCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: eng.completedCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: eng.overdueCount, t: 'n', s: eng.overdueCount > 0 ? XLSX_STYLE.ALERT_INT : XLSX_STYLE.DATA_INT },
            { v: eng.reqDocCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: eng.completionRate, t: 'n', s: XLSX_STYLE.DATA_PCT }
          ]
        });
      }
    }
  }

  const tot = exportData.summary;
  const totRate = tot.totalCount > 0 ? tot.completedCount / tot.totalCount : 0;
  p1Rows.push({
    height: 23,
    cells: [
      { v: `ИТОГО (${exportData.engineers.length})`, s: XLSX_STYLE.TOTAL_TEXT },
      { v: '', s: XLSX_STYLE.TOTAL_TEXT },
      { v: '', s: XLSX_STYLE.TOTAL_CENTER },
      { v: tot.totalCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: tot.inProgressCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: tot.completedCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: tot.overdueCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: tot.reqDocCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: totRate, t: 'n', s: XLSX_STYLE.TOTAL_PCT }
    ]
  });

  // Sheet 2: Матрица по дням
  const buckets = buildPivotDateBuckets(exportData.period.from, exportData.period.to, tzOffsetMinutes);
  const p2ColCount = 1 + buckets.length + 3;
  const p2LastCol = colLetter(p2ColCount);
  const p2Headers = [
    { v: 'Группа / Партнер', s: XLSX_STYLE.HEADER },
    ...buckets.map((b) => ({ v: b.label, s: XLSX_STYLE.HEADER })),
    { v: 'Всего', s: XLSX_STYLE.HEADER },
    { v: 'Выполнено', s: XLSX_STYLE.HEADER },
    { v: 'Просрочено', s: XLSX_STYLE.HEADER }
  ];
  const p2Rows = [
    {
      height: 26,
      cells: [
        { v: 'IntraService - Матрица заявок по дням', s: XLSX_STYLE.TITLE, skipSanitize: true },
        ...new Array(p2ColCount - 1).fill({ v: '', s: XLSX_STYLE.TITLE })
      ]
    },
    {
      height: 20,
      cells: [
        { v: `Период: ${fromRu} - ${toRu} | По дате регистрации | Партнеров: ${exportData.engineers.length}`, s: XLSX_STYLE.SUBTITLE, skipSanitize: true },
        ...new Array(p2ColCount - 1).fill({ v: '', s: XLSX_STYLE.SUBTITLE })
      ]
    },
    { height: 8, cells: [] },
    { height: 28, cells: p2Headers }
  ];

  const countBucketsForTickets = (tList) => {
    const counts = new Array(buckets.length).fill(0);
    for (const t of tList) {
      if (t.isRejected) continue;
      const iso = t.eventIsoDate;
      const bIdx = buckets.findIndex((b) => iso >= b.from && iso <= b.to);
      if (bIdx >= 0) counts[bIdx] += 1;
    }
    return counts;
  };

  const grandBuckets = new Array(buckets.length).fill(0);
  for (const g of groups) {
    const groupTicketList = g.engineers.flatMap((eng) => ticketsByLogin.get(canonicalizeLogin(eng.login)) || []);
    const gBuckets = countBucketsForTickets(groupTicketList);
    p2Rows.push({
      height: 22,
      outlineLevel: 0,
      cells: [
        { v: g.name, s: XLSX_STYLE.GROUP_TEXT },
        ...gBuckets.map((c) => ({ v: c, t: 'n', s: XLSX_STYLE.GROUP_INT })),
        { v: g.totalCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: g.completedCount, t: 'n', s: XLSX_STYLE.GROUP_INT },
        { v: g.overdueCount, t: 'n', s: XLSX_STYLE.GROUP_INT }
      ]
    });
    if (groupBy === 'department') {
      for (const eng of g.engineers) {
        const eTix = ticketsByLogin.get(canonicalizeLogin(eng.login)) || [];
        const eBuckets = countBucketsForTickets(eTix);
        eBuckets.forEach((c, idx) => { grandBuckets[idx] += c; });
        p2Rows.push({
          height: 20,
          outlineLevel: 1,
          cells: [
            { v: `  ${eng.fio || eng.login}`, s: XLSX_STYLE.DATA_TEXT },
            ...eBuckets.map((c) => ({ v: c, t: 'n', s: XLSX_STYLE.DATA_INT })),
            { v: eng.totalCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: eng.completedCount, t: 'n', s: XLSX_STYLE.DATA_INT },
            { v: eng.overdueCount, t: 'n', s: eng.overdueCount > 0 ? XLSX_STYLE.ALERT_INT : XLSX_STYLE.DATA_INT }
          ]
        });
      }
    } else {
      gBuckets.forEach((c, idx) => { grandBuckets[idx] += c; });
    }
  }

  p2Rows.push({
    height: 23,
    cells: [
      { v: 'ИТОГО', s: XLSX_STYLE.TOTAL_TEXT },
      ...grandBuckets.map((c) => ({ v: c, t: 'n', s: XLSX_STYLE.TOTAL_INT })),
      { v: tot.totalCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: tot.completedCount, t: 'n', s: XLSX_STYLE.TOTAL_INT },
      { v: tot.overdueCount, t: 'n', s: XLSX_STYLE.TOTAL_INT }
    ]
  });

  // Sheet 3: Заявки по партнерам
  const p3Headers = [
    { v: 'Партнер / № заявки', s: XLSX_STYLE.HEADER },
    { v: 'Подразделение', s: XLSX_STYLE.HEADER },
    { v: 'Название', s: XLSX_STYLE.HEADER },
    { v: 'Заказчик', s: XLSX_STYLE.HEADER },
    { v: 'Сервис', s: XLSX_STYLE.HEADER },
    { v: 'Статус', s: XLSX_STYLE.HEADER },
    { v: 'Срок', s: XLSX_STYLE.HEADER },
    { v: 'Просрочена', s: XLSX_STYLE.HEADER },
    { v: 'Создана', s: XLSX_STYLE.HEADER },
    { v: 'Закрыта', s: XLSX_STYLE.HEADER }
  ];
  const p3Rows = [
    {
      height: 26,
      cells: [
        { v: 'IntraService - Заявки по партнерам', s: XLSX_STYLE.TITLE, skipSanitize: true },
        ...new Array(9).fill({ v: '', s: XLSX_STYLE.TITLE })
      ]
    },
    {
      height: 20,
      cells: [
        { v: `Период: ${fromRu} - ${toRu} | По дате регистрации | Заявок: ${exportData.tickets.length}`, s: XLSX_STYLE.SUBTITLE, skipSanitize: true },
        ...new Array(9).fill({ v: '', s: XLSX_STYLE.SUBTITLE })
      ]
    },
    { height: 28, cells: p3Headers }
  ];

  for (const eng of exportData.engineers) {
    const eTix = ticketsByLogin.get(canonicalizeLogin(eng.login)) || [];
    p3Rows.push({
      height: 22,
      outlineLevel: 0,
      cells: [
        { v: `${eng.fio || eng.login} (${eTix.length})`, s: XLSX_STYLE.GROUP_TEXT },
        { v: eng.department || '-', s: XLSX_STYLE.GROUP_TEXT, skipSanitize: eng.department === '' },
        { v: `Всего: ${eng.totalCount}, В работе: ${eng.inProgressCount}, Выполнено: ${eng.completedCount}, Просрочено: ${eng.overdueCount}`, s: XLSX_STYLE.GROUP_TEXT },
        ...new Array(7).fill({ v: '', s: XLSX_STYLE.GROUP_TEXT })
      ]
    });
    for (const t of eTix) {
      p3Rows.push({
        height: 20,
        outlineLevel: 1,
        cells: [
          { v: `  #${t.id}`, s: XLSX_STYLE.DATA_TEXT },
          { v: t.department || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: t.department === '' },
          { v: t.name, s: XLSX_STYLE.DATA_TEXT },
          { v: t.customerName || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: t.customerName === '' },
          { v: t.serviceName || '-', s: XLSX_STYLE.DATA_TEXT, skipSanitize: t.serviceName === '' },
          { v: t.statusName, s: XLSX_STYLE.DATA_CENTER },
          { v: t.deadlineText || '-', s: XLSX_STYLE.DATA_CENTER, skipSanitize: t.deadlineText === '' },
          { v: t.isOverdue ? 'Да' : 'Нет', s: t.isOverdue ? XLSX_STYLE.ALERT_CENTER : XLSX_STYLE.DATA_CENTER },
          { v: t.createdText || '-', s: XLSX_STYLE.DATA_CENTER, skipSanitize: t.createdText === '' },
          { v: t.closedText || '-', s: XLSX_STYLE.DATA_CENTER, skipSanitize: t.closedText === '' }
        ]
      });
    }
  }

  return buildXlsxWorkbook([
    {
      name: 'Сводная по группам',
      hasOutline: true,
      summaryBelow: false,
      freezeRows: 4,
      autoFilterRef: `A4:I${Math.max(4, p1Rows.length - 1)}`,
      merges: ['A1:I1', 'A2:I2'],
      colWidths: [34, 18, 13, 14, 12, 13, 13, 14, 15],
      rows: p1Rows
    },
    {
      name: 'Матрица по дням',
      hasOutline: true,
      summaryBelow: false,
      freezeRows: 4,
      freezeCols: 1,
      autoFilterRef: `A4:${p2LastCol}${Math.max(4, p2Rows.length - 1)}`,
      merges: [`A1:${p2LastCol}1`, `A2:${p2LastCol}2`],
      colWidths: [34, ...buckets.map(() => 10), 11, 12, 12],
      rows: p2Rows
    },
    {
      name: 'Заявки по партнерам',
      hasOutline: true,
      summaryBelow: false,
      freezeRows: 3,
      merges: ['A1:J1', 'A2:J2'],
      colWidths: [28, 22, 36, 22, 20, 18, 18, 12, 18, 18],
      rows: p3Rows
    }
  ]);
}

function buildMapReportHtml(routesData, tzOffsetMinutes) {
  const fromRu = formatRuDateFull(routesData.period.from);
  const toRu = formatRuDateFull(routesData.period.to);
  const genRu = formatRuDateTime(Date.now(), tzOffsetMinutes);
  const sum = routesData.summary;

  const allPts = [];
  for (const eng of routesData.engineers) {
    for (const pt of eng.points || []) allPts.push(pt);
  }

  let svgMapContent = '';
  if (allPts.length === 0) {
    svgMapContent = `
      <rect x="0" y="0" width="960" height="480" fill="#f1f5f9"/>
      <text x="480" y="240" text-anchor="middle" font-size="16" font-weight="700" fill="#334155">Нет GPS-точек маршрута за выбранный период</text>
    `;
  } else {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of allPts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }
    const padLat = Math.max(0.01, (maxLat - minLat) * 0.14);
    const padLon = Math.max(0.015, (maxLon - minLon) * 0.14);
    minLat -= padLat;
    maxLat += padLat;
    minLon -= padLon;
    maxLon += padLon;

    const W = 960;
    const H = 480;
    const pad = 36;
    const project = (lat, lon) => {
      const x = pad + ((lon - minLon) / Math.max(1e-6, maxLon - minLon)) * (W - pad * 2);
      const y = H - pad - ((lat - minLat) / Math.max(1e-6, maxLat - minLat)) * (H - pad * 2);
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    const gridLines = [];
    for (let i = 0; i <= 6; i++) {
      const gx = pad + (i / 6) * (W - pad * 2);
      gridLines.push(`<line x1="${gx}" y1="${pad}" x2="${gx}" y2="${H - pad}" stroke="#cbd5e1" stroke-dasharray="4 4" stroke-width="1"/>`);
    }
    for (let j = 0; j <= 4; j++) {
      const gy = pad + (j / 4) * (H - pad * 2);
      gridLines.push(`<line x1="${pad}" y1="${gy}" x2="${W - pad}" y2="${gy}" stroke="#cbd5e1" stroke-dasharray="4 4" stroke-width="1"/>`);
    }

    const trackSvg = [];
    for (const eng of routesData.engineers) {
      const pts = eng.points || [];
      if (pts.length === 0) continue;
      const xy = pts.map((p) => project(p.lat, p.lon));
      if (xy.length > 1) {
        const poly = xy.map(([x, y]) => `${x},${y}`).join(' ');
        trackSvg.push(`<polyline fill="none" stroke="${escHtml(eng.color)}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.9" points="${poly}"/>`);
      }
      for (let i = 1; i < xy.length - 1; i++) {
        const [x, y] = xy[i];
        trackSvg.push(`<circle cx="${x}" cy="${y}" r="3" fill="${escHtml(eng.color)}" stroke="#ffffff" stroke-width="1"/>`);
      }
      const [sx, sy] = xy[0];
      const [ex, ey] = xy[xy.length - 1];
      const initials = String(eng.fio || eng.login).trim().split(/\s+/).map((p) => p[0] || '').join('').slice(0, 2).toUpperCase() || 'И';
      trackSvg.push(`<rect x="${sx - 8}" y="${sy - 8}" width="16" height="16" rx="3" fill="#ffffff" stroke="${escHtml(eng.color)}" stroke-width="2.5"/>`);
      trackSvg.push(`<text x="${sx}" y="${sy + 3.5}" text-anchor="middle" font-size="9" font-weight="800" fill="#0f172a">S</text>`);
      trackSvg.push(`<rect x="${ex - 11}" y="${ey - 11}" width="22" height="22" rx="5" fill="${escHtml(eng.color)}" stroke="#ffffff" stroke-width="2"/>`);
      trackSvg.push(`<text x="${ex}" y="${ey + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${escHtml(initials)}</text>`);
    }

    svgMapContent = `
      <rect x="0" y="0" width="${W}" height="${H}" fill="#f8fafc"/>
      ${gridLines.join('')}
      <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
      ${trackSvg.join('')}
      <text x="${pad}" y="22" font-size="11" font-weight="700" fill="#334155">Широта: ${minLat.toFixed(4)}..${maxLat.toFixed(4)} | Долгота: ${minLon.toFixed(4)}..${maxLon.toFixed(4)}</text>
      <text x="${W - pad}" y="22" text-anchor="end" font-size="11" font-weight="700" fill="#334155">S - старт, маркер - финиш</text>
    `;
  }

  const legendHtml = routesData.engineers.map((eng) => `
    <span class="legend-item">
      <span class="legend-swatch" style="background:${escHtml(eng.color)}"></span>
      <span>${escHtml(eng.fio)} (${eng.pointCount} тчк, ${eng.distanceKm.toFixed(2)} км)</span>
    </span>
  `).join('');

  const rowsHtml = routesData.engineers.map((eng, idx) => {
    const pct = eng.totalCount > 0 ? ((eng.completedCount / eng.totalCount) * 100).toFixed(1) : '0.0';
    return `
      <tr>
        <td class="c">${idx + 1}</td>
        <td><span class="color-chip" style="background:${escHtml(eng.color)}"></span> ${escHtml(eng.fio)}</td>
        <td>${escHtml(eng.login)}</td>
        <td>${escHtml(eng.department || '-')}</td>
        <td class="n">${eng.pointCount}</td>
        <td class="n">${eng.distanceKm.toFixed(2)}</td>
        <td class="n">${eng.totalCount}</td>
        <td class="n">${eng.inProgressCount}</td>
        <td class="n">${eng.completedCount}</td>
        <td class="n ${eng.overdueCount > 0 ? 'alert' : ''}">${eng.overdueCount}</td>
        <td class="n">${pct}%</td>
      </tr>
    `;
  }).join('');

  const totalPct = sum.totalCount > 0 ? ((sum.completedCount / sum.totalCount) * 100).toFixed(1) : '0.0';

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>IntraService - Карта маршрутов и статистика (${escHtml(fromRu)} - ${escHtml(toRu)})</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; font-family: "Century Gothic", "Segoe UI", Arial, sans-serif; color: #000000; background: #f8fafd; font-size: 13px; }
    .wrap { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    .sub { color: #334155; font-size: 12.5px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
    .kpi-l { font-size: 11.5px; font-weight: 700; color: #334155; }
    .kpi-v { font-size: 20px; font-weight: 800; margin-top: 2px; }
    .map-svg { width: 100%; height: auto; border: 1px solid #94a3b8; border-radius: 6px; display: block; }
    .legend { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 10px; }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; }
    .legend-swatch, .color-chip { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: middle; border: 1px solid rgba(0,0,0,0.25); }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #94a3b8; padding: 7px 9px; font-size: 12.5px; }
    th { background: #dcebff; text-align: center; font-weight: 700; }
    td.n { text-align: right; font-variant-numeric: tabular-nums; }
    td.c { text-align: center; }
    td.alert { background: #fee2e2; color: #991b1b; font-weight: 700; }
    tr.total td { background: #e2e8f0; font-weight: 800; }
    @media print { body { background: #ffffff; padding: 8px; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>IntraService - Карта маршрутов и статистика инженеров</h1>
      <div class="sub">Период: ${escHtml(fromRu)} - ${escHtml(toRu)} | Область: ${escHtml(scopeLabelRu(routesData.scope))} | Сформирован: ${escHtml(genRu)}</div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="kpi-l">Инженеров</div><div class="kpi-v">${sum.engineerCount}</div></div>
      <div class="kpi"><div class="kpi-l">GPS точек</div><div class="kpi-v">${sum.totalPoints}</div></div>
      <div class="kpi"><div class="kpi-l">Дистанция (км)</div><div class="kpi-v">${sum.totalDistanceKm.toFixed(2)}</div></div>
      <div class="kpi"><div class="kpi-l">Всего заявок</div><div class="kpi-v">${sum.totalCount}</div></div>
      <div class="kpi"><div class="kpi-l">Выполнено</div><div class="kpi-v">${sum.completedCount}</div></div>
      <div class="kpi"><div class="kpi-l">Просрочено</div><div class="kpi-v">${sum.overdueCount}</div></div>
    </div>
    <div class="card">
      <svg class="map-svg" viewBox="0 0 960 480" xmlns="http://www.w3.org/2000/svg">${svgMapContent}</svg>
      <div class="legend">${legendHtml}</div>
    </div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead>
          <tr>
            <th>№</th>
            <th>Инженер (ФИО)</th>
            <th>Логин</th>
            <th>Подразделение</th>
            <th>Точек GPS</th>
            <th>Дистанция (км)</th>
            <th>Всего заявок</th>
            <th>В работе</th>
            <th>Выполнено</th>
            <th>Просрочено</th>
            <th>% выполнения</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="total">
            <td class="c"></td>
            <td>ИТОГО (${sum.engineerCount})</td>
            <td></td>
            <td></td>
            <td class="n">${sum.totalPoints}</td>
            <td class="n">${sum.totalDistanceKm.toFixed(2)}</td>
            <td class="n">${sum.totalCount}</td>
            <td class="n">${sum.inProgressCount}</td>
            <td class="n">${sum.completedCount}</td>
            <td class="n">${sum.overdueCount}</td>
            <td class="n">${totalPct}%</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</body>
</html>`;
}

function isPrivateOrLoopbackIp(rawIp) {
  let ip = String(rawIp || '').trim();
  if (!ip) return false;
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('127.')) return true;
  if (ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;
  const m172 = /^172\.(\d+)\./.exec(ip);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
  return false;
}

function parseAllowedOrigins(extraOrigins = null) {
  const list = [...DEFAULT_ALLOWED_ORIGINS];
  const raw = extraOrigins ?? process.env.ALLOWED_ORIGINS ?? '';
  const items = Array.isArray(raw) ? raw : String(raw).split(/[,;\s]+/);
  for (const item of items) {
    const clean = String(item || '').trim().replace(/\/+$/, '');
    if (clean && !list.includes(clean)) list.push(clean);
  }
  return new Set(list.map((o) => o.toLowerCase()));
}

function isAllowedCorsOrigin(origin, allowedOriginSet) {
  const clean = String(origin || '').trim().replace(/\/+$/, '');
  if (!clean) return false;
  if (allowedOriginSet.has(clean.toLowerCase())) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean);
}

function buildDirectCorsHeaders(req, allowedOriginSet) {
  const origin = String(req.headers.origin || '').trim();
  const remoteIp = String(req.socket?.remoteAddress || '').trim();
  const behindNginx = String(req.headers['x-forwarded-by'] || '').toLowerCase() === 'nginx' && isPrivateOrLoopbackIp(remoteIp);
  if (!origin || behindNginx) return {};
  if (!isAllowedCorsOrigin(origin, allowedOriginSet)) {
    return { Vary: 'Origin' };
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Telemetry-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function sendJson(req, res, status, obj, extraHeaders = {}, allowedOriginSet = null) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(allowedOriginSet ? buildDirectCorsHeaders(req, allowedOriginSet) : {}),
    ...extraHeaders
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error('Размер тела запроса превышает 256 КБ');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Некорректный формат JSON');
    err.statusCode = 400;
    throw err;
  }
}

function createRateLimiter({ maxRequests, windowMs = 60_000, maxKeys = 10_000 } = {}) {
  const buckets = new Map();
  return function allow(key) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const id = String(key || 'unknown');
    let list = buckets.get(id);
    if (list) {
      let drop = 0;
      while (drop < list.length && list[drop] <= cutoff) drop += 1;
      if (drop > 0) list.splice(0, drop);
    } else {
      list = [];
      buckets.set(id, list);
    }
    if (list.length >= maxRequests) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000)) };
    }
    list.push(now);
    if (buckets.size > maxKeys) {
      for (const [k, ts] of buckets.entries()) {
        if (ts.length === 0 || ts[ts.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }
    return { ok: true, retryAfterSec: 0 };
  };
}

function getClientIp(req, { trustProxy = false } = {}) {
  const remoteIp = String(req.socket?.remoteAddress || '').trim();
  const behindNginx = String(req.headers['x-forwarded-by'] || '').toLowerCase() === 'nginx';
  if ((behindNginx || trustProxy) && isPrivateOrLoopbackIp(remoteIp)) {
    const realIp = String(req.headers['x-real-ip'] || '').trim();
    if (realIp) return realIp;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return remoteIp || 'unknown';
}

export function createPortalServer(options = {}) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const defaultPublicDir = path.resolve(__dirname, '..', 'public');
  const publicDir = options.publicDir || defaultPublicDir;
  const publicRoot = path.resolve(publicDir);
  const vendorRoots = {
    '/vendor/leaflet/': path.resolve(__dirname, '..', '..', 'pwa', 'vendor', 'leaflet'),
    '/vendor/storm_prism/': path.resolve(__dirname, '..', '..', 'pwa', 'vendor', 'storm_prism')
  };
  const pwaIconsRoot = path.resolve(__dirname, '..', '..', 'pwa', 'icons');
  const dbPath = options.dbPath || process.env.DB_PATH || ':memory:';
  const tzOffsetMinutes = Number(options.tzOffsetMinutes ?? process.env.TZ_OFFSET_MINUTES ?? 180);
  const telemetryKey = String(options.telemetryKey ?? process.env.TELEMETRY_KEY ?? '').trim();
  const allowAnonymousTelemetry = Boolean(
    options.allowAnonymousTelemetry ??
    (String(process.env.ALLOW_ANONYMOUS_TELEMETRY || '').trim().toLowerCase() === 'true')
  );
  const trustProxy = Boolean(
    options.trustProxy ??
    (String(process.env.TRUST_PROXY || '').trim().toLowerCase() === 'true')
  );
  const allowedOriginSet = parseAllowedOrigins(options.allowedOrigins);
  const extraSystemLoginSet = parseExtraSystemLogins(options.extraSystemLogins ?? process.env.EXTRA_SYSTEM_LOGINS);
  const disableRateLimit = Boolean(options.disableRateLimit);
  const authLimiter = createRateLimiter({ maxRequests: Number(options.authRateLimitMax) || 30, windowMs: 60_000 });
  const syncLimiter = createRateLimiter({ maxRequests: Number(options.syncRateLimitMax) || 12, windowMs: 60_000 });
  const telemetryLimiter = createRateLimiter({ maxRequests: Number(options.telemetryRateLimitMax) || 180, windowMs: 60_000 });
  const ocrLimiter = createRateLimiter({ maxRequests: Number(options.ocrRateLimitMax) || 90, windowMs: 60_000 });
  const managerLimiter = createRateLimiter({ maxRequests: Number(options.managerRateLimitMax) || 120, windowMs: 60_000 });
  const adminLimiter = createRateLimiter({ maxRequests: Number(options.adminRateLimitMax) || 120, windowMs: 60_000 });
  const privacyLimiter = createRateLimiter({ maxRequests: Number(options.privacyRateLimitMax) || 20, windowMs: 15 * 60_000 });

  const replyJson = (req, res, status, obj, extraHeaders = {}) =>
    sendJson(req, res, status, obj, extraHeaders, allowedOriginSet);

  function enforceRateLimit(limiter, req, res) {
    if (disableRateLimit) return true;
    const result = limiter(getClientIp(req, { trustProxy }));
    if (!result.ok) {
      replyJson(req, res, 429, { error: 'Слишком много запросов, попробуйте позже' }, {
        'Retry-After': String(result.retryAfterSec)
      });
      return false;
    }
    return true;
  }

  const authCfg = buildAuthConfig(options);
  const verifyIntra = typeof options.verifyIntraCredentials === 'function'
    ? options.verifyIntraCredentials
    : (login, password) => verifyIntraServiceCredentials(login, password, authCfg.intraUpstreamUrl);
  const syncIntraDirFn = typeof options.syncIntraDirectory === 'function'
    ? options.syncIntraDirectory
    : (params) => syncIntraServiceDirectory(params);
  const db = new PortalDb(dbPath, { tzOffsetMinutes });

  // Restore previously auto-discovered manager logins from SQLite metadata
  try {
    const savedDiscovered = db.getMeta('discovered_manager_logins');
    if (savedDiscovered) {
      const parsed = JSON.parse(savedDiscovered);
      if (Array.isArray(parsed)) authCfg.discoveredManagers = parsed;
    }
  } catch {
    authCfg.discoveredManagers = [];
  }

  // Remove any previously recorded manager/admin, excluded identities, and known test/dummy accounts
  const baseExcludedLogins = getExcludedManagerLogins(authCfg);
  const configuredDummyLogins = [...BASE_TEST_DUMMY_LOGINS, ...extraSystemLoginSet];
  db.removeEngineersByLogins([...baseExcludedLogins, ...configuredDummyLogins]);
  db.purgeExcludedEngineers();

  // One-time cleanup of unfiltered pre-2.12.1 directory rows (office staff / service accounts)
  if (db.getMeta('directory_schema_version') !== DIRECTORY_SCHEMA_VERSION) {
    const purged = db.purgeDirectoryOnlyEngineers();
    db.setMeta('directory_schema_version', DIRECTORY_SCHEMA_VERSION);
    if (purged > 0) {
      console.log(`Directory schema upgraded to ${DIRECTORY_SCHEMA_VERSION}: purged ${purged} unfiltered rows`);
    }
  }

  let pruneTimer = null;
  if (dbPath !== ':memory:') {
    try {
      const pruned = db.pruneOldRecords();
      if (pruned.logsDeleted || pruned.ocrDeleted || pruned.geoDeleted) {
        console.log(`Startup retention prune: logs=${pruned.logsDeleted} ocr=${pruned.ocrDeleted} geo=${pruned.geoDeleted}`);
      }
    } catch (err) {
      console.error('Startup retention prune failed:', err?.message || err);
    }
    pruneTimer = setInterval(() => {
      try {
        const pruned = db.pruneOldRecords();
        if (pruned.logsDeleted || pruned.ocrDeleted || pruned.geoDeleted) {
          console.log(`Scheduled retention prune: logs=${pruned.logsDeleted} ocr=${pruned.ocrDeleted} geo=${pruned.geoDeleted}`);
        }
      } catch (err) {
        console.error('Scheduled retention prune failed:', err?.message || err);
      }
    }, 24 * 60 * 60_000);
    pruneTimer.unref?.();
  }

  // In-memory-only IntraService Basic Auth cache per active manager session (never written to disk/DB)
  const intraSessionCreds = new Map();
  const revokedTokens = new Map();
  const envSyncUser = String(options.intraSyncUser ?? process.env.INTRA_SYNC_USERNAME ?? '').trim();
  const envSyncPass = String(options.intraSyncPassword ?? process.env.INTRA_SYNC_PASSWORD ?? '').trim();
  const envSyncBasicAuth = envSyncUser && envSyncPass
    ? Buffer.from(`${envSyncUser}:${envSyncPass}`, 'utf8').toString('base64')
    : '';

  const evictionTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of intraSessionCreds.entries()) {
      if (!v || v.expiresMs <= now) intraSessionCreds.delete(k);
    }
    for (const [tokHash, expMs] of revokedTokens.entries()) {
      if (!expMs || expMs <= now) revokedTokens.delete(tokHash);
    }
  }, 15 * 60_000);
  evictionTimer.unref?.();

  const directoryState = {
    syncing: false,
    lastSyncMs: 0,
    lastSyncedCount: 0,
    lastRawUserCount: 0,
    lastSyncError: '',
    diagnostics: null
  };
  let activeSyncPromise = null;

  function rememberIntraSessionCreds(username, basicAuth, companyId = 0) {
    const key = canonicalizeLogin(username);
    if (!key || !basicAuth) return;
    intraSessionCreds.set(key, {
      basicAuth,
      companyId: Number(companyId || 0) || 0,
      expiresMs: Date.now() + MOBILE_SESSION_TTL_MS
    });
  }

  function resolveSyncCreds(user = null) {
    const now = Date.now();
    const userKey = canonicalizeLogin(user?.username);
    if (userKey) {
      const own = intraSessionCreds.get(userKey);
      if (own) {
        if (own.expiresMs > now) return own;
        intraSessionCreds.delete(userKey);
      }
    }
    if (envSyncBasicAuth) {
      return { basicAuth: envSyncBasicAuth, companyId: 0, expiresMs: now + 60_000 };
    }
    return null;
  }

  async function triggerDirectorySync({ basicAuth, companyId = 0, force = false } = {}) {
    if (!basicAuth) return { ok: false, skipped: true, reason: 'NO_CREDENTIALS' };
    const now = Date.now();
    if (!force && directoryState.lastSyncMs > 0 && (now - directoryState.lastSyncMs) < 5 * 60_000) {
      return { ok: true, cached: true, syncedCount: directoryState.lastSyncedCount };
    }
    if (activeSyncPromise) return activeSyncPromise;
    directoryState.syncing = true;
    const syncStartedMs = Date.now();
    activeSyncPromise = (async () => {
      try {
        const excluded = getExcludedManagerLogins(authCfg);
        const res = await syncIntraDirFn({
          basicAuth,
          upstreamUrl: authCfg.intraUpstreamUrl,
          currentCompanyId: companyId,
          excludedLogins: excluded,
          extraSystemLogins: extraSystemLoginSet,
          configuredManagers: authCfg.managers
        });
        if (res && Array.isArray(res.discoveredManagers) && res.discoveredManagers.length > 0) {
          authCfg.discoveredManagers = res.discoveredManagers;
          db.setMeta('discovered_manager_logins', JSON.stringify(res.discoveredManagers));
          console.log(
            `Auto-discovered manager logins (${res.discoveredManagers.length}): ` +
            res.discoveredManagers.map((m) => `${m.username}(${m.displayName})`).join(', ')
          );
        }
        const effectiveExcluded = getExcludedManagerLogins(authCfg);
        const pruneStale = res?.isComplete !== undefined
          ? Boolean(res.isComplete)
          : Boolean(res?.ok && !res?.partialFailure);
        if (res && res.ok && Array.isArray(res.engineers) && res.engineers.length > 0) {
          const upserted = db.upsertDirectoryEngineers(res.engineers, Date.now(), {
            pruneStale,
            syncStartedMs
          });
          db.removeEngineersByLogins([...effectiveExcluded, ...configuredDummyLogins]);
          directoryState.lastSyncedCount = upserted;
          directoryState.lastSyncMs = Date.now();
        }
        directoryState.lastRawUserCount = Number(res?.rawUserCount || 0);
        directoryState.lastSyncError = String(res?.error || '');
        directoryState.diagnostics = res?.diagnostics || null;
        if (res?.diagnostics) {
          console.log(
            `IntraService sync complete: synced=${directoryState.lastSyncedCount} raw=${directoryState.lastRawUserCount} ` +
            `complete=${pruneStale} groups=${res.diagnostics.userGroupsTotal}(matched:${res.diagnostics.matchedGroups?.length || 0}) ` +
            `companies=${res.diagnostics.companiesTotal}(matched:${res.diagnostics.matchedCompanies?.length || 0}) ` +
            `depts=${res.diagnostics.departmentsTotal}(matched:${res.diagnostics.matchedDepartments?.length || 0}) ` +
            `bindings=${res.diagnostics.groupBindingsCount}`
          );
        }
        return {
          ok: Boolean(res?.ok),
          isComplete: pruneStale,
          syncedCount: directoryState.lastSyncedCount,
          rawUserCount: directoryState.lastRawUserCount,
          diagnostics: directoryState.diagnostics,
          error: directoryState.lastSyncError
        };
      } catch (err) {
        directoryState.lastSyncError = err?.message || 'SYNC_ERROR';
        return { ok: false, syncedCount: 0, error: directoryState.lastSyncError };
      } finally {
        directoryState.syncing = false;
        activeSyncPromise = null;
      }
    })();
    return activeSyncPromise;
  }

  async function syncOnLoginIfPossible(username, intraRes) {
    if (!intraRes?.basicAuth) return;
    rememberIntraSessionCreds(username, intraRes.basicAuth, intraRes.companyId);
    const existingCount = db.listEngineers({ excludedLogins: getExcludedManagerLogins(authCfg) }).length;
    const mustWait = existingCount === 0 || directoryState.lastSyncMs === 0;
    const syncPromise = triggerDirectorySync({
      basicAuth: intraRes.basicAuth,
      companyId: intraRes.companyId,
      force: true
    });
    if (mustWait) {
      // Wait up to 2s on initial/fresh directory sync so login returns quickly while sync completes in background
      let waitTimer = null;
      try {
        await Promise.race([
          syncPromise.catch(() => null),
          new Promise((resolve) => {
            waitTimer = setTimeout(resolve, 2000);
            waitTimer.unref?.();
          })
        ]);
      } finally {
        if (waitTimer) clearTimeout(waitTimer);
      }
    } else {
      syncPromise.catch(() => {});
    }
  }

  function extractRequestTokens(req) {
    const tokens = [];
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) tokens.push(bearer);
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) tokens.push(cookies[SESSION_COOKIE_NAME]);
    return tokens;
  }

  function authenticateRequest(req) {
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const fromBearer = verifySessionToken(bearer, authCfg.secret, revokedTokens);
      if (fromBearer) return fromBearer;
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      return verifySessionToken(cookies[SESSION_COOKIE_NAME], authCfg.secret, revokedTokens);
    }
    return null;
  }

  function getTelemetryAuthContext(req) {
    const provided = String(req.headers['x-telemetry-key'] || '').trim();
    const hasValidKey = Boolean(telemetryKey && provided && timingSafeStrEqual(provided, telemetryKey));
    const authUser = authenticateRequest(req);
    const trusted = hasValidKey || Boolean(authUser);
    const allowed = trusted || (!telemetryKey && allowAnonymousTelemetry);
    return { allowed, trusted, hasValidKey, authUser };
  }

  function checkTelemetryKey(req) {
    return getTelemetryAuthContext(req).allowed;
  }

  function isManagerTelemetryRequest(req, body) {
    const authUser = authenticateRequest(req);
    const excluded = getExcludedManagerLogins(authCfg, authUser);
    const isAuthManager = Boolean(authUser && (authUser.role === 'manager' || authUser.role === 'admin'));
    return isAuthManager || excluded.has(canonicalizeLogin(body?.login));
  }

  function isExcludedTelemetryIdentity(body) {
    return isExcludedEngineerIdentity({
      login: body?.login,
      fio: body?.fio,
      email: body?.email
    });
  }

  function requireManagerOrAdmin(req, res) {
    if (!enforceRateLimit(managerLimiter, req, res)) return null;
    const user = authenticateRequest(req);
    if (!user) {
      replyJson(req, res, 401, { error: 'Требуется авторизация' });
      return null;
    }
    if (user.role !== 'manager' && user.role !== 'admin') {
      replyJson(req, res, 403, { error: 'Недостаточно прав' });
      return null;
    }
    return user;
  }

  function streamStaticFile(req, res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const stream = fs.createReadStream(filePath);
    stream.on('open', () => {
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'strict-origin-when-cross-origin'
        });
      }
    });
    stream.on('error', (err) => {
      if (!res.headersSent) {
        const status = err?.code === 'ENOENT' ? 404 : 500;
        replyJson(req, res, status, { error: status === 404 ? 'Ресурс не найден' : 'Внутренняя ошибка сервера' });
      } else {
        res.destroy(err);
      }
    });
    stream.pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      let parsedUrl;
      try {
        parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      } catch {
        replyJson(req, res, 400, { error: 'Некорректный запрос' });
        return;
      }
      const pathname = parsedUrl.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
        res.writeHead(204, buildDirectCorsHeaders(req, allowedOriginSet));
        res.end();
        return;
      }

      if (method === 'GET' && (pathname === '/api/health' || pathname === '/api/app-config')) {
        try {
          db.ping();
        } catch (dbErr) {
          console.error('Healthcheck DB ping failed:', dbErr?.message || dbErr);
          replyJson(req, res, 503, {
            ok: false,
            error: 'База данных временно недоступна',
            version: SERVER_VERSION
          });
          return;
        }
        replyJson(req, res, 200, {
          ok: true,
          portalEnabled: true,
          supportsUnifiedAuth: true,
          version: SERVER_VERSION,
          time: new Date().toISOString()
        });
        return;
      }

      // Unified app login endpoint for Android / iOS / PWA
      if (method === 'POST' && pathname === '/api/app-auth') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const body = await readJsonBody(req);
        const rawLogin = String(body.login || body.username || '').trim();
        const rawPassword = String(body.password || '');
        if (!rawLogin || !rawPassword) {
          replyJson(req, res, 400, { error: 'Укажите логин и пароль' });
          return;
        }

        // 1. Standalone VPS admin/manager account check
        const standaloneUser = await authenticatePortalUser(rawLogin, rawPassword, authCfg);
        if (standaloneUser) {
          const token = signSessionCookie(standaloneUser, authCfg.secret, MOBILE_SESSION_TTL_MS);
          replyJson(req, res, 200, {
            ok: true,
            role: standaloneUser.role,
            authMode: 'vps',
            token,
            user: standaloneUser
          }, {
            'Set-Cookie': buildSessionCookieHeader(token, 604800, req)
          });
          return;
        }

        // 2. IntraService-backed admin/manager login check
        const configured = findConfiguredRoleEntry(rawLogin, authCfg);
        if (configured?.hasLocalPassword) {
          // Local VPS account exists -> NEVER fall through to IntraService!
          replyJson(req, res, 401, { error: 'Неверный логин или пароль' });
          return;
        }
        if (configured) {
          const intraRes = await verifyIntra(configured.username || rawLogin, rawPassword);
          if (intraRes?.ok) {
            const resolvedUser = {
              username: intraRes.login || configured.username,
              displayName: intraRes.displayName || configured.displayName,
              role: configured.role,
              canSwitchToEngineer: configured.role === 'admin' || configured.role === 'manager',
              hasIntraSession: true
            };
            const token = signSessionCookie(resolvedUser, authCfg.secret, MOBILE_SESSION_TTL_MS);
            await syncOnLoginIfPossible(resolvedUser.username, intraRes);
            replyJson(req, res, 200, {
              ok: true,
              role: resolvedUser.role,
              authMode: 'intraservice',
              token,
              user: resolvedUser,
              intraUserId: Number(intraRes.userId || 0) || 0
            }, {
              'Set-Cookie': buildSessionCookieHeader(token, 604800, req)
            });
            return;
          }
          if (intraRes?.status === 401 || intraRes?.status === 403) {
            replyJson(req, res, 401, { error: intraRes?.error || 'Неверный логин или пароль' });
            return;
          }
          replyJson(req, res, 502, { error: `Не удалось проверить учётную запись в IntraService: ${intraRes?.error || intraRes?.status || 'ошибка сети'}` });
          return;
        }

        // 3. Regular engineer -> app continues with standard IntraService login + GPS gate
        replyJson(req, res, 200, {
          ok: true,
          role: 'engineer',
          authMode: 'intraservice',
          token: null,
          user: {
            username: rawLogin,
            displayName: rawLogin,
            role: 'engineer',
            canSwitchToEngineer: false,
            hasIntraSession: true
          }
        });
        return;
      }

      // Auth routes
      if (method === 'POST' && pathname === '/api/auth/login') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const body = await readJsonBody(req);
        const rawLogin = String(body.username || body.login || '').trim();
        const rawPassword = String(body.password || '');
        let user = await authenticatePortalUser(rawLogin, rawPassword, authCfg);
        if (!user) {
          const configured = findConfiguredRoleEntry(rawLogin, authCfg);
          if (configured?.hasLocalPassword) {
            replyJson(req, res, 401, { error: 'Неверный логин или пароль' });
            return;
          }
          if (configured) {
            const intraRes = await verifyIntra(configured.username || rawLogin, rawPassword);
            if (intraRes?.ok) {
              user = {
                username: intraRes.login || configured.username,
                displayName: intraRes.displayName || configured.displayName,
                role: configured.role,
                canSwitchToEngineer: configured.role === 'admin' || configured.role === 'manager',
                hasIntraSession: true
              };
              await syncOnLoginIfPossible(user.username, intraRes);
            } else if (intraRes && intraRes.status !== 400 && intraRes.status !== 401 && intraRes.status !== 403) {
              replyJson(req, res, 502, {
                error: `Не удалось проверить учетную запись в IntraService: ${intraRes.error || intraRes.status || 'ошибка сети'}`
              });
              return;
            }
          }
        }
        if (!user) {
          replyJson(req, res, 401, { error: 'Неверный логин или пароль' });
          return;
        }
        const token = signSessionCookie(user, authCfg.secret);
        replyJson(req, res, 200, { user, token }, {
          'Set-Cookie': buildSessionCookieHeader(token, 86400, req)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const user = authenticateRequest(req);
        if (user?.username) {
          intraSessionCreds.delete(canonicalizeLogin(user.username));
        }
        for (const tok of extractRequestTokens(req)) {
          const parsed = verifySessionToken(tok, authCfg.secret);
          const expMs = parsed?.exp || (Date.now() + MOBILE_SESSION_TTL_MS);
          revokedTokens.set(hashSessionToken(tok), expMs);
        }
        replyJson(req, res, 200, { ok: true }, {
          'Set-Cookie': buildSessionCookieHeader('', 0, req)
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        replyJson(req, res, 200, { user });
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/session') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const user = authenticateRequest(req);
        replyJson(req, res, 200, { authenticated: Boolean(user), user: user || null });
        return;
      }

      // Self-service privacy API (authenticated user exports or deletes own data)
      if (method === 'GET' && pathname === '/api/privacy/export') {
        if (!enforceRateLimit(privacyLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const exported = db.exportUserData(user.username);
        replyJson(req, res, 200, { ok: true, ...exported });
        return;
      }

      if (method === 'DELETE' && pathname === '/api/privacy/data') {
        if (!enforceRateLimit(privacyLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const body = await readJsonBody(req);
        const scrubProfile = Boolean(
          body?.scrubProfile ||
          parsedUrl.searchParams.get('scrubProfile') === 'true'
        );
        const deleted = db.deleteUserData(user.username, { scrubProfile });
        replyJson(req, res, 200, { ok: true, ...deleted });
        return;
      }

      // Telemetry ingest routes (called silently by Android / iOS / PWA clients)
      if (method === 'POST' && pathname === '/api/telemetry/log') {
        if (!enforceRateLimit(telemetryLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        const isManagerAccount = isManagerTelemetryRequest(req, body);
        const isExcluded = isExcludedTelemetryIdentity(body);
        const saved = db.insertLog(body || {}, { skipEngineerUpsert: isManagerAccount || isExcluded });
        replyJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      if (method === 'POST' && pathname === '/api/telemetry/geo') {
        if (!enforceRateLimit(telemetryLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        if (isExcludedTelemetryIdentity(body)) {
          replyJson(req, res, 200, { ok: true, skipped: true });
          return;
        }
        if (isManagerTelemetryRequest(req, body)) {
          replyJson(req, res, 200, { ok: true, skippedManager: true });
          return;
        }
        const saved = db.insertGeo(body || {});
        replyJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      if (method === 'POST' && pathname === '/api/telemetry/tickets') {
        if (!enforceRateLimit(telemetryLimiter, req, res)) return;
        const telAuth = getTelemetryAuthContext(req);
        if (!telAuth.allowed) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          replyJson(req, res, 400, { error: 'Некорректное тело запроса заявок' });
          return;
        }
        if (isExcludedTelemetryIdentity(body)) {
          replyJson(req, res, 200, { ok: true, count: 0, skipped: true });
          return;
        }
        if (isManagerTelemetryRequest(req, body)) {
          replyJson(req, res, 200, { ok: true, count: 0, skippedManager: true });
          return;
        }
        const targetLogin = canonicalizeLogin(body.login);
        if (!targetLogin) {
          replyJson(req, res, 400, { error: 'Укажите логин инженера' });
          return;
        }
        if (telAuth.authUser && telAuth.authUser.role === 'engineer' && !telAuth.hasValidKey) {
          if (targetLogin !== canonicalizeLogin(telAuth.authUser.username)) {
            replyJson(req, res, 403, { error: 'Нельзя изменять заявки другого инженера' });
            return;
          }
        }
        if (!Array.isArray(body.tickets) || body.tickets.length > 2000) {
          replyJson(req, res, 400, { error: 'Поле tickets должно быть массивом (не более 2000 записей)' });
          return;
        }
        if (!telAuth.trusted) {
          if (isTestOrDummyAccount(targetLogin, body.fio || '', { extraSystemLogins: extraSystemLoginSet })) {
            replyJson(req, res, 403, { error: 'Системный или тестовый логин отклонен' });
            return;
          }
          if (body.tickets.length === 0) {
            replyJson(req, res, 401, { error: 'Для очистки списка заявок требуется авторизация или ключ телеметрии' });
            return;
          }
        }
        const count = db.replaceEngineerTickets({
          ...body,
          isPartialBatch: !telAuth.trusted
        });
        replyJson(req, res, 200, { ok: true, count });
        return;
      }

      // Self-learning OCR layout templates & extraction persistence (Test-List / Config-List / AVR)
      if (method === 'GET' && pathname === '/api/ocr/templates') {
        if (!enforceRateLimit(ocrLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const result = db.queryOcrTemplates({
          model: parsedUrl.searchParams.get('model') || '',
          docType: parsedUrl.searchParams.get('docType') || '',
          limit: parsedUrl.searchParams.get('limit') || '60'
        });
        replyJson(req, res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/ocr/learn') {
        if (!enforceRateLimit(ocrLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        const saved = db.saveOcrLearningBatch(body || {});
        replyJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      // Manager + Admin routes
      if (method === 'GET' && pathname === '/api/manager/engineers') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);
        replyJson(req, res, 200, { engineers: db.listEngineers({ excludedLogins: excluded }) });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/live') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);
        const syncCreds = resolveSyncCreds(user);
        let engineers = db.getLiveSnapshot(Date.now(), { excludedLogins: excluded, managerLogin: user.username });
        if (engineers.length === 0 && syncCreds && !directoryState.syncing && (Date.now() - directoryState.lastSyncMs) > 60_000) {
          let waitTimer = null;
          try {
            await Promise.race([
              triggerDirectorySync({ basicAuth: syncCreds.basicAuth, companyId: syncCreds.companyId, force: true }).catch(() => null),
              new Promise((resolve) => {
                waitTimer = setTimeout(resolve, 2500);
                waitTimer.unref?.();
              })
            ]);
          } finally {
            if (waitTimer) clearTimeout(waitTimer);
          }
          engineers = db.getLiveSnapshot(Date.now(), { excludedLogins: excluded, managerLogin: user.username });
        }
        const managerPrefs = db.getManagerPrefs(user.username);
        const selectedCount = engineers.filter((e) => e.isSelected).length;
        const hiddenCount = engineers.filter((e) => e.isHidden).length;
        const summary = {
          engineerCount: engineers.length,
          onlineCount: engineers.filter((e) => Boolean(e.online ?? e.isOnline)).length,
          inWorkCount: engineers.reduce((acc, e) => acc + Number(e.inWorkCount || 0), 0),
          completedCount: engineers.reduce((acc, e) => acc + Number(e.completedCount || 0), 0),
          overdueCount: engineers.reduce((acc, e) => acc + Number(e.overdueCount || 0), 0),
          totalCount: engineers.reduce((acc, e) => acc + Number(e.totalCount ?? (Number(e.inWorkCount || 0) + Number(e.completedCount || 0))), 0)
        };
        replyJson(req, res, 200, {
          engineers,
          managerPrefs,
          summary,
          directoryMeta: {
            totalCount: engineers.length,
            selectedCount,
            hiddenCount,
            lastSyncMs: directoryState.lastSyncMs,
            lastSyncText: formatRuDateTime(directoryState.lastSyncMs, tzOffsetMinutes),
            canSyncDirectory: Boolean(syncCreds),
            syncing: directoryState.syncing,
            lastSyncError: directoryState.lastSyncError,
            diagnostics: directoryState.diagnostics
          }
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/stats') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);

        const rawTz = parsedUrl.searchParams.get('tzOffsetMinutes');
        let reqTz = tzOffsetMinutes;
        if (rawTz !== null && rawTz !== '') {
          const nTz = Number(rawTz);
          if (!Number.isInteger(nTz) || nTz < -720 || nTz > 840) {
            replyJson(req, res, 400, { error: 'Некорректное смещение часового пояса' });
            return;
          }
          reqTz = nTz;
        }

        const rawEngId = parsedUrl.searchParams.get('engineerId');
        let engineerId = 0;
        if (rawEngId !== null && rawEngId !== '') {
          const nId = Number(rawEngId);
          if (!Number.isInteger(nId) || nId <= 0) {
            replyJson(req, res, 400, { error: 'Некорректный идентификатор инженера' });
            return;
          }
          engineerId = nId;
        }

        const day = parsedUrl.searchParams.get('day') || '';
        const fromDate = parsedUrl.searchParams.get('from') || '';
        const toDate = parsedUrl.searchParams.get('to') || '';
        const preset = parsedUrl.searchParams.get('preset') || 'today';
        const periodCheck = resolveStatsPeriod({
          preset,
          day,
          fromDate,
          toDate,
          tzOffsetMinutes: reqTz
        });
        if (!periodCheck.ok) {
          replyJson(req, res, 400, { error: periodCheck.error });
          return;
        }

        const scopeParam = String(parsedUrl.searchParams.get('scope') || '').trim().toLowerCase();
        const prefs = db.getManagerPrefs(user.username);
        const effScope = scopeParam || (prefs.filterConfigured ? 'mine' : 'all');
        if (!['mine', 'hidden', 'all'].includes(effScope)) {
          replyJson(req, res, 400, { error: 'Некорректный фильтр области инженеров' });
          return;
        }

        const rawInc = String(parsedUrl.searchParams.get('includeTickets') || '').trim().toLowerCase();
        const includeTickets = rawInc === '1' || rawInc === 'true';

        const stats = db.queryManagerStats({
          excludedLogins: excluded,
          managerLogin: user.username,
          scope: effScope,
          day,
          fromDate,
          toDate,
          preset,
          tzOffsetMinutes: reqTz,
          login: parsedUrl.searchParams.get('login') || '',
          engineerId,
          includeTickets
        });
        replyJson(req, res, 200, stats);
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/preferences') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        replyJson(req, res, 200, { managerPrefs: db.getManagerPrefs(user.username) });
        return;
      }

      if (method === 'POST' && pathname === '/api/manager/preferences') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          replyJson(req, res, 400, { error: 'Некорректное тело настроек' });
          return;
        }
        if (body.filterConfigured !== undefined && typeof body.filterConfigured !== 'boolean') {
          replyJson(req, res, 400, { error: 'Поле filterConfigured должно быть логическим значением' });
          return;
        }
        for (const key of ['selectedLogins', 'addLogins', 'removeLogins']) {
          const val = body[key];
          if (val === undefined) continue;
          if (!Array.isArray(val) || val.length > 2000 || val.some((x) => typeof x !== 'string' || x.length > 120)) {
            replyJson(req, res, 400, { error: `Поле ${key} должно быть массивом строк (не более 2000)` });
            return;
          }
        }
        const managerPrefs = db.saveManagerPrefs(user.username, body);
        replyJson(req, res, 200, { ok: true, managerPrefs });
        return;
      }

      if (method === 'POST' && pathname === '/api/manager/sync-directory') {
        if (!enforceRateLimit(syncLimiter, req, res)) return;
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const syncCreds = resolveSyncCreds(user);
        if (!syncCreds) {
          replyJson(req, res, 200, {
            ok: false,
            error: 'Для обновления списка Подрядчиков и СЦ выполните повторный вход (нажмите «Выйти» и войдите снова)'
          });
          return;
        }
        const result = await triggerDirectorySync({
          basicAuth: syncCreds.basicAuth,
          companyId: syncCreds.companyId,
          force: true
        });
        const excluded = getExcludedManagerLogins(authCfg, user);
        const totalCount = db.listEngineers({ excludedLogins: excluded }).length;
        replyJson(req, res, 200, {
          ok: result.ok,
          syncedCount: result.syncedCount || 0,
          totalCount,
          lastSyncText: formatRuDateTime(directoryState.lastSyncMs, tzOffsetMinutes),
          error: result.error || ''
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/geo-history') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);
        const dateParam = String(parsedUrl.searchParams.get('date') || '').trim();
        if (dateParam && !computeDayBoundsUtcMs(dateParam, tzOffsetMinutes)) {
          replyJson(req, res, 400, { error: 'Некорректная дата фильтра (ожидается ГГГГ-ММ-ДД)' });
          return;
        }
        const scope = String(parsedUrl.searchParams.get('scope') || '').trim().toLowerCase();
        let allowedLogins = null;
        if (scope === 'mine') {
          const prefs = db.getManagerPrefs(user.username);
          allowedLogins = Array.isArray(prefs?.selectedLogins) ? prefs.selectedLogins : [];
          if (allowedLogins.length === 0) {
            replyJson(req, res, 200, { items: [], scope: 'mine', teamCount: 0 });
            return;
          }
        }
        const rows = db.queryGeoHistory({
          login: parsedUrl.searchParams.get('login') || '',
          search: parsedUrl.searchParams.get('search') || '',
          date: dateParam,
          limit: parsedUrl.searchParams.get('limit') || '500',
          excludedLogins: excluded,
          allowedLogins
        });
        replyJson(req, res, 200, { items: rows });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/export/stats.xlsx') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const q = parseManagerExportQuery(parsedUrl, db, user, tzOffsetMinutes);
        if (!q.ok) {
          replyJson(req, res, q.status || 400, { error: q.error });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        const exportData = db.queryPeriodTicketsForExport({
          excludedLogins: excluded,
          managerLogin: user.username,
          scope: q.scope,
          logins: q.logins,
          day: q.day,
          fromDate: q.fromDate,
          toDate: q.toDate,
          preset: q.preset,
          tzOffsetMinutes: q.tzOffsetMinutes
        });
        const buf = buildStatsXlsxBuffer(exportData, q.tzOffsetMinutes, {
          explicitLogins: Boolean(q.logins && q.logins.length > 0)
        });
        const safeFrom = exportData.period.from.replace(/[^0-9-]/g, '');
        const safeTo = exportData.period.to.replace(/[^0-9-]/g, '');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="IntraService_Statistika_${safeFrom}_${safeTo}.xlsx"`,
          'Content-Length': String(buf.length),
          'Cache-Control': 'no-store',
          ...buildDirectCorsHeaders(req, allowedOriginSet)
        });
        res.end(buf);
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/export/pivot.xlsx') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const q = parseManagerExportQuery(parsedUrl, db, user, tzOffsetMinutes);
        if (!q.ok) {
          replyJson(req, res, q.status || 400, { error: q.error });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        const exportData = db.queryPeriodTicketsForExport({
          excludedLogins: excluded,
          managerLogin: user.username,
          scope: q.scope,
          logins: q.logins,
          day: q.day,
          fromDate: q.fromDate,
          toDate: q.toDate,
          preset: q.preset,
          tzOffsetMinutes: q.tzOffsetMinutes
        });
        const buf = buildPivotXlsxBuffer(exportData, q.groupBy, q.tzOffsetMinutes, {
          explicitLogins: Boolean(q.logins && q.logins.length > 0)
        });
        const safeFrom = exportData.period.from.replace(/[^0-9-]/g, '');
        const safeTo = exportData.period.to.replace(/[^0-9-]/g, '');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="IntraService_Svodnaya_${safeFrom}_${safeTo}.xlsx"`,
          'Content-Length': String(buf.length),
          'Cache-Control': 'no-store',
          ...buildDirectCorsHeaders(req, allowedOriginSet)
        });
        res.end(buf);
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/export/routes-data') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const q = parseManagerExportQuery(parsedUrl, db, user, tzOffsetMinutes);
        if (!q.ok) {
          replyJson(req, res, q.status || 400, { error: q.error });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        const routesData = db.queryRoutesData({
          excludedLogins: excluded,
          managerLogin: user.username,
          scope: q.scope,
          logins: q.logins,
          day: q.day,
          fromDate: q.fromDate,
          toDate: q.toDate,
          preset: q.preset,
          tzOffsetMinutes: q.tzOffsetMinutes
        });
        replyJson(req, res, 200, routesData);
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/export/map-report.html') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const q = parseManagerExportQuery(parsedUrl, db, user, tzOffsetMinutes);
        if (!q.ok) {
          replyJson(req, res, q.status || 400, { error: q.error });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        const routesData = db.queryRoutesData({
          excludedLogins: excluded,
          managerLogin: user.username,
          scope: q.scope,
          logins: q.logins,
          day: q.day,
          fromDate: q.fromDate,
          toDate: q.toDate,
          preset: q.preset,
          tzOffsetMinutes: q.tzOffsetMinutes
        });
        const html = buildMapReportHtml(routesData, q.tzOffsetMinutes);
        const htmlBuf = Buffer.from(html, 'utf8');
        const safeFrom = routesData.period.from.replace(/[^0-9-]/g, '');
        const safeTo = routesData.period.to.replace(/[^0-9-]/g, '');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="IntraService_Karta_${safeFrom}_${safeTo}.html"`,
          'Content-Length': String(htmlBuf.length),
          'Cache-Control': 'no-store',
          ...buildDirectCorsHeaders(req, allowedOriginSet)
        });
        res.end(htmlBuf);
        return;
      }

      // Admin-only routes (strictly forbidden for manager role)
      if (method === 'GET' && (pathname === '/api/admin/logs' || pathname === '/api/admin/logs.csv')) {
        if (!enforceRateLimit(adminLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        if (user.role !== 'admin') {
          replyJson(req, res, 403, { error: 'Доступ к скрытым логам разрешён только администратору' });
          return;
        }
        const dateParam = String(parsedUrl.searchParams.get('date') || '').trim();
        if (dateParam && !computeDayBoundsUtcMs(dateParam, tzOffsetMinutes)) {
          replyJson(req, res, 400, { error: 'Некорректная дата фильтра (ожидается ГГГГ-ММ-ДД)' });
          return;
        }
        const rows = db.queryLogs({
          login: parsedUrl.searchParams.get('login') || '',
          search: parsedUrl.searchParams.get('search') || '',
          level: parsedUrl.searchParams.get('level') || '',
          eventType: parsedUrl.searchParams.get('eventType') || '',
          date: dateParam,
          limit: parsedUrl.searchParams.get('limit') || '500'
        });
        if (pathname === '/api/admin/logs.csv') {
          const csv = formatLogsCsv(rows);
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="intraservice-logs.csv"',
            'Cache-Control': 'no-store',
            ...buildDirectCorsHeaders(req, allowedOriginSet)
          });
          res.end(csv);
          return;
        }
        replyJson(req, res, 200, { items: rows });
        return;
      }

      // Local vendor fallback (Leaflet, STORM PRISM) when running Node directly without Nginx
      if (method === 'GET' && pathname.startsWith('/vendor/')) {
        for (const [prefix, baseDir] of Object.entries(vendorRoots)) {
          if (!pathname.startsWith(prefix)) continue;
          let decodedRel = '';
          try {
            decodedRel = decodeURIComponent(pathname.slice(prefix.length)).replace(/^\/+/, '');
          } catch {
            replyJson(req, res, 400, { error: 'Некорректный запрос' });
            return;
          }
          if (!decodedRel || decodedRel.includes('\0')) {
            replyJson(req, res, decodedRel.includes('\0') ? 400 : 404, {
              error: decodedRel.includes('\0') ? 'Некорректный запрос' : 'Ресурс не найден'
            });
            return;
          }
          const resolvedVendor = path.resolve(baseDir, decodedRel);
          if (
            resolvedVendor.startsWith(baseDir + path.sep) &&
            fs.existsSync(resolvedVendor) &&
            fs.statSync(resolvedVendor).isFile()
          ) {
            streamStaticFile(req, res, resolvedVendor);
            return;
          }
          replyJson(req, res, 404, { error: 'Ресурс не найден' });
          return;
        }
      }

      // Safe favicon / AppIcon fallback from server/public or pwa/icons
      if (method === 'GET' && ICON_FALLBACK_ROUTES.has(pathname)) {
        const iconFileName = path.basename(pathname);
        for (const dir of [publicRoot, pwaIconsRoot]) {
          const resolvedIcon = path.resolve(dir, iconFileName);
          if (
            resolvedIcon.startsWith(dir + path.sep) &&
            fs.existsSync(resolvedIcon) &&
            fs.statSync(resolvedIcon).isFile()
          ) {
            streamStaticFile(req, res, resolvedIcon);
            return;
          }
        }
        replyJson(req, res, 404, { error: 'Ресурс не найден' });
        return;
      }

      // Static portal fallback
      if (method === 'GET') {
        let decodedPath = pathname;
        try {
          decodedPath = decodeURIComponent(pathname);
        } catch {
          replyJson(req, res, 400, { error: 'Некорректный запрос' });
          return;
        }
        if (decodedPath.includes('\0')) {
          replyJson(req, res, 400, { error: 'Некорректный запрос' });
          return;
        }
        const relPath = decodedPath.startsWith('/portal/')
          ? decodedPath.slice('/portal/'.length)
          : (decodedPath === '/' || decodedPath === '/portal' ? 'index.html' : decodedPath.replace(/^\/+/, ''));
        const safeRel = relPath || 'index.html';
        const resolved = path.resolve(publicRoot, safeRel);
        if (
          (resolved === publicRoot || resolved.startsWith(publicRoot + path.sep)) &&
          fs.existsSync(resolved) &&
          fs.statSync(resolved).isFile()
        ) {
          streamStaticFile(req, res, resolved);
          return;
        }
      }

      replyJson(req, res, 404, { error: 'Ресурс не найден' });
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      if (status >= 500) {
        console.error('Unhandled request error:', err);
        replyJson(req, res, status, { error: 'Внутренняя ошибка сервера' });
      } else {
        replyJson(req, res, status, { error: err?.message || 'Некорректный запрос' });
      }
    }
  });

  server.db = db;
  server.on('close', () => {
    if (pruneTimer) {
      clearInterval(pruneTimer);
      pruneTimer = null;
    }
    clearInterval(evictionTimer);
    try {
      db.close();
    } catch (closeErr) {
      console.warn('Database close warning:', closeErr?.message || closeErr);
    }
  });
  return server;
}

function resolveCanonicalPath(filePath) {
  const resolved = path.resolve(filePath);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

export function isServerEntrypoint(argvPath, moduleUrl) {
  if (typeof argvPath !== 'string' || !argvPath.trim() || !moduleUrl) return false;
  let modulePath;
  try {
    modulePath = (moduleUrl instanceof URL || (typeof moduleUrl === 'string' && moduleUrl.startsWith('file:')))
      ? fileURLToPath(moduleUrl)
      : String(moduleUrl);
  } catch {
    return false;
  }
  const left = resolveCanonicalPath(argvPath);
  const right = resolveCanonicalPath(modulePath);
  if (process.platform === 'win32') {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}

const isEntrypoint = isServerEntrypoint(process.argv[1], import.meta.url);
if (isEntrypoint) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '0.0.0.0';
  const server = createPortalServer();
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      try { server.closeAllConnections?.(); } catch {}
      try { server.db?.close(); } catch {}
      process.exit(0);
    }, 5000);
    forceTimer.unref?.();
    server.close(() => {
      clearTimeout(forceTimer);
      try { server.db?.close(); } catch {}
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  server.listen(port, host, () => {
    console.log(`IntraService Portal API listening on http://${host}:${port}`);
  });
}
