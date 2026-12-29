import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { canonicalizeLogin, isExcludedEngineerIdentity } from './auth.js';

const ROUTE_PALETTE = [
  '#2563eb', '#059669', '#7c3aed', '#ea580c',
  '#dc2626', '#0891b2', '#db2777', '#4f46e5',
  '#0d9488', '#b45309', '#1d4ed8', '#15803d'
];

export function haversineKm(lat1, lon1, lat2, lon2) {
  const a1 = Number(lat1);
  const o1 = Number(lon1);
  const a2 = Number(lat2);
  const o2 = Number(lon2);
  if (![a1, o1, a2, o2].every(Number.isFinite)) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(a2 - a1);
  const dLon = toRad(o2 - o1);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * sinLon * sinLon;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const SECRET_KEY_RE = /(pass|secret|token|cookie|auth|basic|session|api[_-]?key|telemetry[_-]?key|private[_-]?key|access[_-]?key|(?:^|[_-])(?:pwd|sid|key)(?:$|[_-])|(?:Pwd|Sid)$)/i;

function parseRetentionEnv(val, fallback) {
  if (val === undefined || val === null || String(val).trim() === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function formatRuDateTime(epochMs, tzOffsetMinutes = 180) {
  const num = Number(epochMs);
  if (!Number.isFinite(num) || num <= 0) return '';
  const shifted = new Date(num + tzOffsetMinutes * 60_000);
  const pad2 = (v) => String(v).padStart(2, '0');
  return `${pad2(shifted.getUTCDate())}.${pad2(shifted.getUTCMonth() + 1)}.${shifted.getUTCFullYear()} ${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

export function formatRuDateIso(epochMs, tzOffsetMinutes = 180) {
  const num = Number(epochMs);
  if (!Number.isFinite(num) || num <= 0) return '';
  const shifted = new Date(num + tzOffsetMinutes * 60_000);
  const pad2 = (v) => String(v).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

export function computeDayBoundsUtcMs(dateStr, tzOffsetMinutes = 180) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const offsetMs = Number(tzOffsetMinutes || 0) * 60_000;
  const startUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - offsetMs;
  const check = new Date(startUtc + offsetMs);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return { startMs: startUtc, endMs: startUtc + 24 * 60 * 60_000 };
}

export function parseTimestampMs(raw, tzOffsetMinutes = 180) {
  if (raw == null || raw === '') return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return raw < 1e11 ? Math.trunc(raw * 1000) : Math.trunc(raw);
  }
  const s = String(raw).trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) {
    const num = Number(s);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num < 1e11 ? Math.trunc(num * 1000) : Math.trunc(num);
  }
  const msWrap = /\/Date\((-?\d+)(?:[+-]\d{4})?\)\//i.exec(s);
  if (msWrap) {
    const num = Number(msWrap[1]);
    return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
  }
  const ruMatch = /^(\d{2})\.(\d{2})\.(\d{4})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (ruMatch) {
    const dd = Number(ruMatch[1]);
    const mm = Number(ruMatch[2]);
    const yyyy = Number(ruMatch[3]);
    const hh = Number(ruMatch[4] || 0);
    const mi = Number(ruMatch[5] || 0);
    const ss = Number(ruMatch[6] || 0);
    const utc = Date.UTC(yyyy, mm - 1, dd, hh, mi, ss, 0) - Number(tzOffsetMinutes || 0) * 60_000;
    return Number.isFinite(utc) && utc > 0 ? utc : 0;
  }
  const isoNaive = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(s);
  if (isoNaive) {
    const yyyy = Number(isoNaive[1]);
    const mm = Number(isoNaive[2]);
    const dd = Number(isoNaive[3]);
    const hh = Number(isoNaive[4] || 0);
    const mi = Number(isoNaive[5] || 0);
    const ss = Number(isoNaive[6] || 0);
    const ms = Number((isoNaive[7] || '0').padEnd(3, '0'));
    const utc = Date.UTC(yyyy, mm - 1, dd, hh, mi, ss, ms) - Number(tzOffsetMinutes || 0) * 60_000;
    return Number.isFinite(utc) && utc > 0 ? utc : 0;
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}

const REJECTED_STATUS_RE = /(отклон|отмен|отказ|reject|cancel|дубл|спам)/i;
const COMPLETED_STATUS_RE = /(выполнен|закрыт|решен|решён|завершен|завершён|готов|done|complet|closed|resolv)/i;
const CLOSED_STATUS_RE = /(закрыт|closed)/i;

export function classifyTicketStatus(row = {}) {
  const statusName = String(row.statusName ?? row.status_name ?? '').trim();
  const rawBucket = String(row.bucket ?? '').trim().toUpperCase();
  const isReqDoc = rawBucket === 'REQUIRES_DOCUMENT' || /требуетс.*документ/i.test(statusName);
  const explicitRejected = Boolean(Number(row.isRejected ?? row.is_rejected ?? 0));
  const explicitClosed = Boolean(Number(row.isClosed ?? row.is_closed ?? 0));
  const explicitCompleted = Boolean(Number(row.isCompleted ?? row.is_completed ?? 0));
  const explicitFinal = Boolean(Number(row.isFinal ?? row.is_final ?? 0));
  const closedMs = Number(row.closedMs ?? row.closed_ms ?? 0) || 0;

  const isRejected = !isReqDoc && (explicitRejected || REJECTED_STATUS_RE.test(statusName));
  const isClosed = !isReqDoc && !isRejected && (explicitClosed || closedMs > 0 || CLOSED_STATUS_RE.test(statusName));
  const isCompleted = !isReqDoc && !isRejected && (
    explicitCompleted ||
    isClosed ||
    rawBucket === 'COMPLETED' ||
    COMPLETED_STATUS_RE.test(statusName)
  );
  const isFinal = !isReqDoc && (explicitFinal || isCompleted || isClosed || isRejected);
  const bucket = isReqDoc
    ? 'REQUIRES_DOCUMENT'
    : (rawBucket || (isFinal ? 'COMPLETED' : 'IN_WORK'));

  return {
    isReqDoc,
    isRejected,
    isClosed,
    isCompleted,
    isFinal,
    bucket,
    isInProgress: !isRejected && !isCompleted && !isClosed && !isFinal
  };
}

export function resolveStatsPeriod({
  preset = '',
  day = '',
  fromDate = '',
  toDate = '',
  tzOffsetMinutes = 180,
  nowMs = Date.now()
} = {}) {
  const tz = Number(tzOffsetMinutes);
  if (!Number.isFinite(tz) || tz < -720 || tz > 840) {
    return { ok: false, error: 'Некорректное смещение часового пояса' };
  }
  const dayMs = 24 * 60 * 60_000;
  const todayIso = formatRuDateIso(nowMs, tz);
  const todayBounds = computeDayBoundsUtcMs(todayIso, tz);

  const cleanDay = String(day || '').trim();
  const cleanFrom = String(fromDate || '').trim();
  const cleanTo = String(toDate || '').trim();
  const cleanPreset = String(preset || '').trim().toLowerCase();

  if (cleanDay) {
    if (cleanFrom || cleanTo) {
      return { ok: false, error: 'Нельзя одновременно указывать день и диапазон дат' };
    }
    const b = computeDayBoundsUtcMs(cleanDay, tz);
    if (!b) {
      return { ok: false, error: 'Некорректная дата (ожидается ГГГГ-ММ-ДД)' };
    }
    return {
      ok: true,
      preset: 'day',
      from: cleanDay,
      to: cleanDay,
      startMs: b.startMs,
      endMs: b.endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }

  if (cleanFrom || cleanTo) {
    if (!cleanFrom || !cleanTo) {
      return { ok: false, error: 'Укажите обе даты периода: С и По' };
    }
    const fromB = computeDayBoundsUtcMs(cleanFrom, tz);
    const toB = computeDayBoundsUtcMs(cleanTo, tz);
    if (!fromB || !toB) {
      return { ok: false, error: 'Некорректный формат даты периода (ожидается ГГГГ-ММ-ДД)' };
    }
    if (fromB.startMs > toB.startMs) {
      return { ok: false, error: 'Дата начала периода не может быть позже даты окончания' };
    }
    const spanDays = Math.round((toB.endMs - fromB.startMs) / dayMs);
    if (spanDays > 366) {
      return { ok: false, error: 'Максимальный период статистики - 366 дней' };
    }
    return {
      ok: true,
      preset: 'custom',
      from: cleanFrom,
      to: cleanTo,
      startMs: fromB.startMs,
      endMs: toB.endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }

  const effPreset = cleanPreset || 'today';
  if (effPreset === 'today') {
    return {
      ok: true,
      preset: 'today',
      from: todayIso,
      to: todayIso,
      startMs: todayBounds.startMs,
      endMs: todayBounds.endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }
  if (effPreset === 'yesterday') {
    const startMs = todayBounds.startMs - dayMs;
    const endMs = todayBounds.startMs;
    const yestIso = formatRuDateIso(startMs, tz);
    return {
      ok: true,
      preset: 'yesterday',
      from: yestIso,
      to: yestIso,
      startMs,
      endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }
  if (effPreset === '7d') {
    const startMs = todayBounds.startMs - 6 * dayMs;
    return {
      ok: true,
      preset: '7d',
      from: formatRuDateIso(startMs, tz),
      to: todayIso,
      startMs,
      endMs: todayBounds.endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }
  if (effPreset === '30d') {
    const startMs = todayBounds.startMs - 29 * dayMs;
    return {
      ok: true,
      preset: '30d',
      from: formatRuDateIso(startMs, tz),
      to: todayIso,
      startMs,
      endMs: todayBounds.endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }
  if (effPreset === 'month') {
    const shifted = new Date(nowMs + tz * 60_000);
    const monthStartIso = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-01`;
    const mBounds = computeDayBoundsUtcMs(monthStartIso, tz);
    return {
      ok: true,
      preset: 'month',
      from: monthStartIso,
      to: todayIso,
      startMs: mBounds.startMs,
      endMs: todayBounds.endMs,
      tzOffsetMinutes: tz,
      todayStartMs: todayBounds.startMs,
      todayEndMs: todayBounds.endMs
    };
  }
  return { ok: false, error: 'Некорректный пресет периода статистики' };
}

export function sanitizeDetails(value, depth = 0) {
  if (value == null || depth > 5) return null;
  if (typeof value === 'string') return value.slice(0, 1200);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 40).map((item) => sanitizeDetails(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(k)) continue;
      const clean = sanitizeDetails(v, depth + 1);
      if (clean !== undefined) out[k] = clean;
    }
    return out;
  }
  return String(value).slice(0, 500);
}

function csvCell(val) {
  let s = val == null ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replaceAll('"', '""')}"`;
}

export function formatLogsCsv(rows) {
  const header = ['Дата и время', 'Уровень', 'Событие', 'Логин', 'ФИО', 'Платформа', 'Версия', 'Сообщение', 'Детали'];
  const lines = [header.map(csvCell).join(';')];
  for (const r of rows) {
    lines.push([
      r.createdText || '',
      r.level || '',
      r.eventType || '',
      r.login || '',
      r.fio || '',
      r.platform || '',
      r.appVersion || '',
      r.message || '',
      r.detailsJson || ''
    ].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n');
}

export class PortalDb {
  constructor(dbPath = ':memory:', { tzOffsetMinutes = 180 } = {}) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.dbPath = dbPath;
    this.tzOffsetMinutes = tzOffsetMinutes;
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
    this.db.exec('PRAGMA journal_size_limit = 67108864;');
    this._initSchema();
    this._initStatements();
    this.purgeExcludedEngineers();
  }

  _initStatements() {
    this.stmts = {
      selectEngineerByLogin: this.db.prepare('SELECT * FROM engineers WHERE login = ?'),
      selectAllEngineers: this.db.prepare(`
        SELECT login, fio, platform, app_version, last_seen_ms, last_lat, last_lon, last_accuracy, last_address, last_geo_ms,
               intra_user_id, email, department, position, source
        FROM engineers
        ORDER BY CASE WHEN fio <> '' THEN fio ELSE login END COLLATE NOCASE ASC
      `),
      upsertEngineer: this.db.prepare(`
        INSERT INTO engineers (
          login, fio, platform, app_version, last_seen_ms,
          last_lat, last_lon, last_accuracy, last_address, last_geo_ms,
          intra_user_id, email, department, position, source
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(login) DO UPDATE SET
          fio = excluded.fio,
          platform = excluded.platform,
          app_version = excluded.app_version,
          last_seen_ms = excluded.last_seen_ms,
          last_lat = excluded.last_lat,
          last_lon = excluded.last_lon,
          last_accuracy = excluded.last_accuracy,
          last_address = excluded.last_address,
          last_geo_ms = excluded.last_geo_ms,
          intra_user_id = excluded.intra_user_id,
          email = excluded.email,
          department = excluded.department,
          position = excluded.position,
          source = excluded.source
      `),
      deleteEngineer: this.db.prepare('DELETE FROM engineers WHERE login = ?'),
      getMeta: this.db.prepare('SELECT value FROM sync_meta WHERE key = ?'),
      setMeta: this.db.prepare(`
        INSERT INTO sync_meta (key, value, updated_ms)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_ms = excluded.updated_ms
      `),
      selectMaxTicketMs: this.db.prepare('SELECT MAX(updated_ms) AS max_ms FROM engineer_tickets WHERE login = ?'),
      deleteEngineerTickets: this.db.prepare('DELETE FROM engineer_tickets WHERE login = ?'),
      deleteVanishedActiveTickets: this.db.prepare(`
        DELETE FROM engineer_tickets
        WHERE login = ?
          AND is_completed = 0
          AND is_closed = 0
          AND is_rejected = 0
          AND is_final = 0
      `),
      upsertEngineerTicket: this.db.prepare(`
        INSERT INTO engineer_tickets (
          login, ticket_id, name, status_id, status_name, bucket,
          is_completed, is_closed, is_rejected, is_final,
          deadline_text, is_overdue, service_name, customer_name, address,
          created_ms, changed_ms, closed_ms, deadline_ms, updated_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(login, ticket_id) DO UPDATE SET
          name = excluded.name,
          status_id = CASE WHEN excluded.status_id > 0 THEN excluded.status_id ELSE engineer_tickets.status_id END,
          status_name = excluded.status_name,
          bucket = excluded.bucket,
          is_completed = excluded.is_completed,
          is_closed = excluded.is_closed,
          is_rejected = excluded.is_rejected,
          is_final = excluded.is_final,
          deadline_text = CASE WHEN excluded.deadline_text <> '' THEN excluded.deadline_text ELSE engineer_tickets.deadline_text END,
          is_overdue = excluded.is_overdue,
          service_name = CASE WHEN excluded.service_name <> '' THEN excluded.service_name ELSE engineer_tickets.service_name END,
          customer_name = CASE WHEN excluded.customer_name <> '' THEN excluded.customer_name ELSE engineer_tickets.customer_name END,
          address = CASE WHEN excluded.address <> '' THEN excluded.address ELSE engineer_tickets.address END,
          created_ms = CASE WHEN excluded.created_ms > 0 THEN excluded.created_ms ELSE engineer_tickets.created_ms END,
          changed_ms = CASE WHEN excluded.changed_ms > 0 THEN excluded.changed_ms ELSE engineer_tickets.changed_ms END,
          closed_ms = CASE
            WHEN excluded.is_final = 0 AND excluded.is_closed = 0 AND excluded.is_completed = 0 THEN 0
            WHEN excluded.closed_ms > 0 THEN excluded.closed_ms
            ELSE engineer_tickets.closed_ms
          END,
          deadline_ms = CASE WHEN excluded.deadline_ms > 0 THEN excluded.deadline_ms ELSE engineer_tickets.deadline_ms END,
          updated_ms = excluded.updated_ms
      `),
      pruneTickets: this.db.prepare(`
        DELETE FROM engineer_tickets
        WHERE (is_completed = 1 OR is_closed = 1 OR is_rejected = 1 OR is_final = 1)
          AND COALESCE(NULLIF(closed_ms, 0), NULLIF(changed_ms, 0), NULLIF(created_ms, 0), updated_ms) < ?
      `),
      selectManagerSetting: this.db.prepare('SELECT filter_configured FROM manager_settings WHERE manager_login = ?'),
      selectManagerPrefs: this.db.prepare('SELECT engineer_login FROM manager_engineer_prefs WHERE manager_login = ? ORDER BY engineer_login ASC'),
      deleteManagerPrefs: this.db.prepare('DELETE FROM manager_engineer_prefs WHERE manager_login = ?'),
      insertManagerPref: this.db.prepare(`
        INSERT INTO manager_engineer_prefs (manager_login, engineer_login, updated_ms)
        VALUES (?, ?, ?)
      `),
      upsertManagerSetting: this.db.prepare(`
        INSERT INTO manager_settings (manager_login, filter_configured, updated_ms)
        VALUES (?, ?, ?)
        ON CONFLICT(manager_login) DO UPDATE SET
          filter_configured = excluded.filter_configured,
          updated_ms = excluded.updated_ms
      `),
      deletePrefByEngineer: this.db.prepare('DELETE FROM manager_engineer_prefs WHERE engineer_login = ?'),
      insertLog: this.db.prepare(`
        INSERT INTO diagnostic_logs (
          login, fio, event_type, level, platform, app_version,
          client_time, created_ms, created_text, user_agent, message, details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      insertGeo: this.db.prepare(`
        INSERT INTO geo_history (
          login, fio, lat, lon, accuracy, address, event_type, ticket_id,
          platform, app_version, client_time, created_ms, created_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      insertOcrExtraction: this.db.prepare(`
        INSERT INTO ocr_extractions (
          ticket_id, login, printer_model, model_key, doc_type, field_type, value, source,
          anchor_label, label_rel, bbox_x, bbox_y, bbox_w, bbox_h, platform, app_version, created_ms, created_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      selectOcrTemplate: this.db.prepare(`
        SELECT id, bbox_x, bbox_y, bbox_w, bbox_h, confirm_count, label_rel
        FROM ocr_field_templates
        WHERE model_key = ? AND doc_type = ? AND field_type = ? AND anchor_label = ?
      `),
      insertOcrTemplate: this.db.prepare(`
        INSERT INTO ocr_field_templates (
          model_key, brand_key, doc_type, field_type, anchor_label, label_rel,
          bbox_x, bbox_y, bbox_w, bbox_h, value_pattern, sample_value, confirm_count, last_source, updated_ms, updated_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `),
      updateOcrTemplate: this.db.prepare(`
        UPDATE ocr_field_templates
        SET brand_key = ?, label_rel = ?, bbox_x = ?, bbox_y = ?, bbox_w = ?, bbox_h = ?,
            value_pattern = ?, sample_value = ?, confirm_count = ?, last_source = ?, updated_ms = ?, updated_text = ?
        WHERE id = ?
      `),
      countOcrTemplates: this.db.prepare('SELECT COUNT(*) AS cnt FROM ocr_field_templates'),
      pruneLogs: this.db.prepare('DELETE FROM diagnostic_logs WHERE created_ms < ?'),
      pruneOcrExtractions: this.db.prepare('DELETE FROM ocr_extractions WHERE created_ms < ?'),
      pruneGeo: this.db.prepare('DELETE FROM geo_history WHERE created_ms < ?')
    };
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS engineers (
        login TEXT PRIMARY KEY,
        fio TEXT NOT NULL DEFAULT '',
        platform TEXT NOT NULL DEFAULT '',
        app_version TEXT NOT NULL DEFAULT '',
        last_seen_ms INTEGER NOT NULL DEFAULT 0,
        last_lat REAL,
        last_lon REAL,
        last_accuracy REAL,
        last_address TEXT NOT NULL DEFAULT '',
        last_geo_ms INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS diagnostic_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        login TEXT NOT NULL DEFAULT '',
        fio TEXT NOT NULL DEFAULT '',
        event_type TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'info',
        platform TEXT NOT NULL DEFAULT '',
        app_version TEXT NOT NULL DEFAULT '',
        client_time TEXT NOT NULL DEFAULT '',
        created_ms INTEGER NOT NULL,
        created_text TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL DEFAULT '',
        details_json TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_logs_login_ms ON diagnostic_logs(login, created_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_logs_ms ON diagnostic_logs(created_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_logs_level_ms ON diagnostic_logs(LOWER(level), created_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_logs_event_ms ON diagnostic_logs(LOWER(event_type), created_ms DESC);

      CREATE TABLE IF NOT EXISTS geo_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        login TEXT NOT NULL DEFAULT '',
        fio TEXT NOT NULL DEFAULT '',
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        accuracy REAL,
        address TEXT NOT NULL DEFAULT '',
        event_type TEXT NOT NULL DEFAULT 'GEO',
        ticket_id INTEGER,
        platform TEXT NOT NULL DEFAULT '',
        app_version TEXT NOT NULL DEFAULT '',
        client_time TEXT NOT NULL DEFAULT '',
        created_ms INTEGER NOT NULL,
        created_text TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_geo_login_ms ON geo_history(login, created_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_geo_ms ON geo_history(created_ms DESC);

      CREATE TABLE IF NOT EXISTS engineer_tickets (
        login TEXT NOT NULL,
        ticket_id INTEGER NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        status_name TEXT NOT NULL DEFAULT '',
        bucket TEXT NOT NULL DEFAULT '',
        deadline_text TEXT NOT NULL DEFAULT '',
        is_overdue INTEGER NOT NULL DEFAULT 0,
        service_name TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        updated_ms INTEGER NOT NULL,
        PRIMARY KEY (login, ticket_id)
      );

      CREATE INDEX IF NOT EXISTS idx_tickets_login ON engineer_tickets(login);

      CREATE TABLE IF NOT EXISTS manager_engineer_prefs (
        manager_login TEXT NOT NULL,
        engineer_login TEXT NOT NULL,
        updated_ms INTEGER NOT NULL,
        PRIMARY KEY (manager_login, engineer_login)
      );

      CREATE TABLE IF NOT EXISTS manager_settings (
        manager_login TEXT PRIMARY KEY,
        filter_configured INTEGER NOT NULL DEFAULT 0,
        updated_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT '',
        updated_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ocr_field_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        model_key TEXT NOT NULL,
        brand_key TEXT NOT NULL DEFAULT '',
        doc_type TEXT NOT NULL,
        field_type TEXT NOT NULL,
        anchor_label TEXT NOT NULL DEFAULT '',
        label_rel TEXT NOT NULL DEFAULT 'INLINE',
        bbox_x REAL NOT NULL DEFAULT 0,
        bbox_y REAL NOT NULL DEFAULT 0,
        bbox_w REAL NOT NULL DEFAULT 0,
        bbox_h REAL NOT NULL DEFAULT 0,
        value_pattern TEXT NOT NULL DEFAULT '',
        sample_value TEXT NOT NULL DEFAULT '',
        confirm_count INTEGER NOT NULL DEFAULT 1,
        last_source TEXT NOT NULL DEFAULT 'auto',
        updated_ms INTEGER NOT NULL DEFAULT 0,
        updated_text TEXT NOT NULL DEFAULT '',
        UNIQUE(model_key, doc_type, field_type, anchor_label)
      );
      CREATE INDEX IF NOT EXISTS idx_ocr_tpl_model ON ocr_field_templates(model_key, doc_type);
      CREATE INDEX IF NOT EXISTS idx_ocr_tpl_brand ON ocr_field_templates(brand_key, doc_type);

      CREATE TABLE IF NOT EXISTS ocr_extractions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_id INTEGER,
        login TEXT NOT NULL DEFAULT '',
        printer_model TEXT NOT NULL DEFAULT '',
        model_key TEXT NOT NULL DEFAULT '',
        doc_type TEXT NOT NULL,
        field_type TEXT NOT NULL,
        value TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'auto',
        anchor_label TEXT NOT NULL DEFAULT '',
        label_rel TEXT NOT NULL DEFAULT 'INLINE',
        bbox_x REAL NOT NULL DEFAULT 0,
        bbox_y REAL NOT NULL DEFAULT 0,
        bbox_w REAL NOT NULL DEFAULT 0,
        bbox_h REAL NOT NULL DEFAULT 0,
        platform TEXT NOT NULL DEFAULT '',
        app_version TEXT NOT NULL DEFAULT '',
        created_ms INTEGER NOT NULL,
        created_text TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ocr_ext_model_time ON ocr_extractions(model_key, created_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_ocr_ext_ticket ON ocr_extractions(ticket_id);
    `);

    // Safe idempotent migrations for existing databases
    const engCols = new Set(this.db.prepare('PRAGMA table_info(engineers)').all().map((c) => c.name));
    const alterEngCols = [
      ['intra_user_id', "ALTER TABLE engineers ADD COLUMN intra_user_id INTEGER NOT NULL DEFAULT 0"],
      ['email', "ALTER TABLE engineers ADD COLUMN email TEXT NOT NULL DEFAULT ''"],
      ['department', "ALTER TABLE engineers ADD COLUMN department TEXT NOT NULL DEFAULT ''"],
      ['position', "ALTER TABLE engineers ADD COLUMN position TEXT NOT NULL DEFAULT ''"],
      ['source', "ALTER TABLE engineers ADD COLUMN source TEXT NOT NULL DEFAULT 'telemetry'"]
    ];
    for (const [col, sql] of alterEngCols) {
      if (!engCols.has(col)) {
        this.db.exec(sql);
      }
    }

    const tixCols = new Set(this.db.prepare('PRAGMA table_info(engineer_tickets)').all().map((c) => c.name));
    const alterTicketCols = [
      ['status_id', 'ALTER TABLE engineer_tickets ADD COLUMN status_id INTEGER NOT NULL DEFAULT 0'],
      ['is_completed', 'ALTER TABLE engineer_tickets ADD COLUMN is_completed INTEGER NOT NULL DEFAULT 0'],
      ['is_closed', 'ALTER TABLE engineer_tickets ADD COLUMN is_closed INTEGER NOT NULL DEFAULT 0'],
      ['is_rejected', 'ALTER TABLE engineer_tickets ADD COLUMN is_rejected INTEGER NOT NULL DEFAULT 0'],
      ['is_final', 'ALTER TABLE engineer_tickets ADD COLUMN is_final INTEGER NOT NULL DEFAULT 0'],
      ['created_ms', 'ALTER TABLE engineer_tickets ADD COLUMN created_ms INTEGER NOT NULL DEFAULT 0'],
      ['changed_ms', 'ALTER TABLE engineer_tickets ADD COLUMN changed_ms INTEGER NOT NULL DEFAULT 0'],
      ['closed_ms', 'ALTER TABLE engineer_tickets ADD COLUMN closed_ms INTEGER NOT NULL DEFAULT 0'],
      ['deadline_ms', 'ALTER TABLE engineer_tickets ADD COLUMN deadline_ms INTEGER NOT NULL DEFAULT 0'],
      ['service_name', "ALTER TABLE engineer_tickets ADD COLUMN service_name TEXT NOT NULL DEFAULT ''"],
      ['customer_name', "ALTER TABLE engineer_tickets ADD COLUMN customer_name TEXT NOT NULL DEFAULT ''"]
    ];
    for (const [col, sql] of alterTicketCols) {
      if (!tixCols.has(col)) {
        this.db.exec(sql);
      }
    }

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_tickets_login_created ON engineer_tickets(login, created_ms);
      CREATE INDEX IF NOT EXISTS idx_tickets_login_closed ON engineer_tickets(login, closed_ms);
      CREATE INDEX IF NOT EXISTS idx_tickets_login_changed ON engineer_tickets(login, changed_ms);
      CREATE INDEX IF NOT EXISTS idx_tickets_login_bucket_over ON engineer_tickets(login, bucket, is_overdue);
    `);

    // Backfill status classification flags on legacy rows lacking is_final/is_completed
    const legacyRows = this.db.prepare(`
      SELECT login, ticket_id, status_name, bucket, is_completed, is_closed, is_rejected, is_final, closed_ms
      FROM engineer_tickets
      WHERE is_final = 0 AND (bucket = 'COMPLETED' OR closed_ms > 0)
    `).all();
    if (legacyRows.length > 0) {
      const upd = this.db.prepare(`
        UPDATE engineer_tickets
        SET bucket = ?, is_completed = ?, is_closed = ?, is_rejected = ?, is_final = ?
        WHERE login = ? AND ticket_id = ?
      `);
      for (const r of legacyRows) {
        const cls = classifyTicketStatus(r);
        upd.run(
          cls.bucket,
          cls.isCompleted ? 1 : 0,
          cls.isClosed ? 1 : 0,
          cls.isRejected ? 1 : 0,
          cls.isFinal ? 1 : 0,
          r.login,
          r.ticket_id
        );
      }
    }
    this._deduplicateEngineerLogins();
    try {
      this.db.exec('UPDATE geo_history SET login = LOWER(TRIM(login)) WHERE login != LOWER(TRIM(login));');
    } catch {
      // Ignore if table unavailable
    }
    try {
      this.db.exec('UPDATE diagnostic_logs SET login = LOWER(TRIM(login)) WHERE login != LOWER(TRIM(login));');
    } catch {
      // Ignore if table unavailable
    }
  }

  _deduplicateEngineerLogins() {
    const rows = this.db.prepare('SELECT * FROM engineers').all();
    for (const r of rows) {
      const canon = canonicalizeLogin(r.login);
      if (!canon || canon === r.login) continue;
      const existing = this.db.prepare('SELECT * FROM engineers WHERE login = ?').get(canon);
      if (existing) {
        const mergedFio = existing.fio || r.fio || '';
        const mergedLat = existing.last_geo_ms >= r.last_geo_ms ? existing.last_lat : r.last_lat;
        const mergedLon = existing.last_geo_ms >= r.last_geo_ms ? existing.last_lon : r.last_lon;
        const mergedAcc = existing.last_geo_ms >= r.last_geo_ms ? existing.last_accuracy : r.last_accuracy;
        const mergedAddr = existing.last_geo_ms >= r.last_geo_ms ? (existing.last_address || r.last_address) : (r.last_address || existing.last_address);
        const mergedGeoMs = Math.max(Number(existing.last_geo_ms || 0), Number(r.last_geo_ms || 0));
        const mergedSeenMs = Math.max(Number(existing.last_seen_ms || 0), Number(r.last_seen_ms || 0));
        this.db.prepare(`
          UPDATE engineers SET
            fio = ?, platform = ?, app_version = ?, last_seen_ms = ?,
            last_lat = ?, last_lon = ?, last_accuracy = ?, last_address = ?, last_geo_ms = ?,
            intra_user_id = ?, email = ?, department = ?, position = ?
          WHERE login = ?
        `).run(
          mergedFio,
          existing.platform || r.platform || '',
          existing.app_version || r.app_version || '',
          mergedSeenMs,
          mergedLat,
          mergedLon,
          mergedAcc,
          mergedAddr || '',
          mergedGeoMs,
          Number(existing.intra_user_id || r.intra_user_id || 0),
          existing.email || r.email || '',
          existing.department || r.department || '',
          existing.position || r.position || '',
          canon
        );
        this.db.prepare('DELETE FROM engineers WHERE login = ?').run(r.login);
      } else {
        this.db.prepare('UPDATE engineers SET login = ? WHERE login = ?').run(canon, r.login);
      }
      this.db.prepare(`
        INSERT OR IGNORE INTO engineer_tickets (
          login, ticket_id, name, status_id, status_name, bucket,
          is_completed, is_closed, is_rejected, is_final,
          deadline_text, is_overdue, service_name, customer_name, address,
          created_ms, changed_ms, closed_ms, deadline_ms, updated_ms
        )
        SELECT ?, ticket_id, name, status_id, status_name, bucket,
               is_completed, is_closed, is_rejected, is_final,
               deadline_text, is_overdue, service_name, customer_name, address,
               created_ms, changed_ms, closed_ms, deadline_ms, updated_ms
        FROM engineer_tickets
        WHERE login = ?
      `).run(canon, r.login);
      this.db.prepare('DELETE FROM engineer_tickets WHERE login = ?').run(r.login);
      this.db.prepare(`
        INSERT OR IGNORE INTO manager_engineer_prefs (manager_login, engineer_login, updated_ms)
        SELECT manager_login, ?, updated_ms
        FROM manager_engineer_prefs
        WHERE engineer_login = ?
      `).run(canon, r.login);
      this.db.prepare('DELETE FROM manager_engineer_prefs WHERE engineer_login = ?').run(r.login);
    }
  }

  purgeExcludedEngineers(extraCfg = null) {
    const excludedLogins = new Set();
    const rawEngRows = this.db.prepare('SELECT login, fio, email FROM engineers').all();
    for (const r of rawEngRows) {
      if (isExcludedEngineerIdentity({ login: r.login, fio: r.fio, email: r.email }, extraCfg)) {
        excludedLogins.add(r.login);
        const canon = canonicalizeLogin(r.login);
        if (canon) excludedLogins.add(canon);
      }
    }
    const geoIdentRows = this.db.prepare('SELECT DISTINCT login, fio FROM geo_history').all();
    const excludedGeoLogins = new Set();
    for (const r of geoIdentRows) {
      if (
        excludedLogins.has(r.login) ||
        excludedLogins.has(canonicalizeLogin(r.login)) ||
        isExcludedEngineerIdentity({ login: r.login, fio: r.fio }, extraCfg)
      ) {
        if (r.login) excludedGeoLogins.add(r.login);
      }
    }
    const ticketLoginRows = this.db.prepare('SELECT DISTINCT login FROM engineer_tickets').all();
    const excludedTicketLogins = new Set();
    for (const r of ticketLoginRows) {
      if (
        excludedLogins.has(r.login) ||
        excludedLogins.has(canonicalizeLogin(r.login)) ||
        isExcludedEngineerIdentity({ login: r.login }, extraCfg)
      ) {
        if (r.login) excludedTicketLogins.add(r.login);
      }
    }
    const prefRows = this.db.prepare('SELECT DISTINCT engineer_login FROM manager_engineer_prefs').all();
    const excludedPrefLogins = new Set();
    for (const r of prefRows) {
      if (
        excludedLogins.has(r.engineer_login) ||
        excludedLogins.has(canonicalizeLogin(r.engineer_login)) ||
        isExcludedEngineerIdentity({ login: r.engineer_login }, extraCfg)
      ) {
        if (r.engineer_login) excludedPrefLogins.add(r.engineer_login);
      }
    }

    const delEng = this.stmts.deleteEngineer;
    const delTix = this.stmts.deleteEngineerTickets;
    const delPref = this.stmts.deletePrefByEngineer;
    const delGeoByLogin = this.db.prepare('DELETE FROM geo_history WHERE login = ?');
    const delGeoRowIds = [];
    for (const r of geoIdentRows) {
      if (isExcludedEngineerIdentity({ login: r.login, fio: r.fio }, extraCfg) && r.fio) {
        delGeoRowIds.push({ login: r.login, fio: r.fio });
      }
    }

    const hasGpsLocations = Boolean(
      this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gps_locations'").get()
    );

    let removed = 0;
    this.db.exec('BEGIN');
    try {
      for (const l of excludedLogins) {
        removed += Number(delEng.run(l).changes || 0);
        delTix.run(l);
        delPref.run(canonicalizeLogin(l));
      }
      for (const l of excludedTicketLogins) {
        removed += Number(delTix.run(l).changes || 0);
      }
      for (const l of excludedGeoLogins) {
        removed += Number(delGeoByLogin.run(l).changes || 0);
      }
      for (const pair of delGeoRowIds) {
        removed += Number(this.db.prepare('DELETE FROM geo_history WHERE login = ? AND fio = ?').run(pair.login, pair.fio).changes || 0);
      }
      for (const l of excludedPrefLogins) {
        delPref.run(l);
      }
      if (hasGpsLocations) {
        const gpsRows = this.db.prepare('SELECT DISTINCT login, fio FROM gps_locations').all();
        for (const r of gpsRows) {
          if (excludedLogins.has(r.login) || isExcludedEngineerIdentity({ login: r.login, fio: r.fio }, extraCfg)) {
            removed += Number(this.db.prepare('DELETE FROM gps_locations WHERE login = ?').run(r.login).changes || 0);
          }
        }
      }
      this.db.exec('COMMIT');
      return removed;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  removeEngineersByLogins(loginsIterable) {
    const logins = Array.from(loginsIterable || []).map((x) => canonicalizeLogin(x)).filter(Boolean);
    if (!logins.length) return 0;
    const allRows = this.db.prepare('SELECT login FROM engineers').all();
    const toDelete = allRows
      .map((r) => r.login)
      .filter((l) => logins.includes(canonicalizeLogin(l)));
    if (!toDelete.length) return 0;
    const delEng = this.stmts.deleteEngineer;
    const delTix = this.stmts.deleteEngineerTickets;
    const delPref = this.stmts.deletePrefByEngineer;
    this.db.exec('BEGIN');
    try {
      for (const l of toDelete) {
        delEng.run(l);
        delTix.run(l);
        delPref.run(canonicalizeLogin(l));
      }
      this.db.exec('COMMIT');
      return toDelete.length;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  ping() {
    return this.db.prepare('SELECT 1 AS ok').get();
  }

  close() {
    this.db.close();
  }

  pruneOldRecords({
    logRetentionDays = parseRetentionEnv(process.env.LOG_RETENTION_DAYS, 90),
    ocrRetentionDays = parseRetentionEnv(process.env.OCR_RETENTION_DAYS ?? process.env.LOG_RETENTION_DAYS, 90),
    geoRetentionDays = parseRetentionEnv(process.env.GEO_RETENTION_DAYS, 180),
    ticketRetentionDays = parseRetentionEnv(process.env.TICKET_RETENTION_DAYS, 180),
    nowMs = Date.now()
  } = {}) {
    const dayMs = 24 * 60 * 60_000;
    const refMs = Number(nowMs) || Date.now();
    const logCutoffMs = refMs - parseRetentionEnv(logRetentionDays, 90) * dayMs;
    const ocrCutoffMs = refMs - parseRetentionEnv(ocrRetentionDays, 90) * dayMs;
    const geoCutoffMs = refMs - parseRetentionEnv(geoRetentionDays, 180) * dayMs;
    const ticketCutoffMs = refMs - parseRetentionEnv(ticketRetentionDays, 180) * dayMs;
    const logsDeleted = Number(this.stmts.pruneLogs.run(logCutoffMs).changes || 0);
    const ocrDeleted = Number(this.stmts.pruneOcrExtractions.run(ocrCutoffMs).changes || 0);
    const geoDeleted = Number(this.stmts.pruneGeo.run(geoCutoffMs).changes || 0);
    const ticketsDeleted = Number(this.stmts.pruneTickets.run(ticketCutoffMs).changes || 0);
    if (this.dbPath !== ':memory:') {
      try {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // Best-effort WAL checkpoint
      }
    }
    return { logsDeleted, ocrDeleted, geoDeleted, ticketsDeleted };
  }

  _upsertEngineer({
    login,
    fio = '',
    platform = '',
    appVersion = '',
    nowMs = 0,
    geo = null,
    intraUserId = 0,
    email = '',
    department = '',
    position = '',
    source = ''
  }) {
    const cleanLogin = canonicalizeLogin(login);
    if (!cleanLogin) return;
    if (isExcludedEngineerIdentity({ login: cleanLogin, fio, email })) return;
    const existing = this.stmts.selectEngineerByLogin.get(cleanLogin);
    if (existing && isExcludedEngineerIdentity({ login: existing.login, fio: existing.fio, email: existing.email })) return;
    const cleanFio = String(fio || '').trim() || (existing ? existing.fio : '');
    const cleanPlat = String(platform || '').trim() || (existing ? existing.platform : '');
    const cleanVer = String(appVersion || '').trim() || (existing ? existing.app_version : '');
    const lastSeenMs = Math.max(Number(nowMs || 0), existing ? Number(existing.last_seen_ms || 0) : 0);

    const lastLat = geo ? geo.lat : (existing ? existing.last_lat : null);
    const lastLon = geo ? geo.lon : (existing ? existing.last_lon : null);
    const lastAccuracy = geo ? geo.accuracy : (existing ? existing.last_accuracy : null);
    const lastAddress = geo ? String(geo.address || '').trim() : (existing ? existing.last_address : '');
    const lastGeoMs = geo ? Number(geo.createdMs || nowMs) : (existing ? Number(existing.last_geo_ms || 0) : 0);

    const cleanIntraId = Number(intraUserId || 0) || (existing ? Number(existing.intra_user_id || 0) : 0);
    const cleanEmail = String(email || '').trim() || (existing ? existing.email : '');
    const cleanDept = String(department || '').trim() || (existing ? existing.department : '');
    const cleanPos = String(position || '').trim() || (existing ? existing.position : '');
    const cleanSource = (existing && existing.source === 'telemetry')
      ? 'telemetry'
      : (String(source || '').trim() || (existing ? existing.source : 'telemetry'));

    this.stmts.upsertEngineer.run(
      cleanLogin,
      cleanFio,
      cleanPlat,
      cleanVer,
      lastSeenMs,
      lastLat,
      lastLon,
      lastAccuracy,
      lastAddress,
      lastGeoMs,
      cleanIntraId,
      cleanEmail,
      cleanDept,
      cleanPos,
      cleanSource
    );
  }

  getMeta(key) {
    const row = this.stmts.getMeta.get(String(key || ''));
    return row ? String(row.value || '') : '';
  }

  setMeta(key, value, nowMs = Date.now()) {
    this.stmts.setMeta.run(String(key || ''), String(value ?? ''), Number(nowMs) || Date.now());
  }

  purgeDirectoryOnlyEngineers() {
    const rows = this.db.prepare("SELECT login FROM engineers WHERE source = 'intraservice' AND COALESCE(last_geo_ms, 0) = 0").all();
    if (!rows.length) return 0;
    const delEng = this.stmts.deleteEngineer;
    const delTix = this.stmts.deleteEngineerTickets;
    const delPref = this.stmts.deletePrefByEngineer;
    this.db.exec('BEGIN');
    try {
      for (const r of rows) {
        delEng.run(r.login);
        delTix.run(r.login);
        delPref.run(canonicalizeLogin(r.login));
      }
      this.db.exec('COMMIT');
      return rows.length;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  upsertDirectoryEngineers(engineersList, nowMs = Date.now(), { pruneStale = true, syncStartedMs = 0 } = {}) {
    if (!Array.isArray(engineersList) || engineersList.length === 0) return 0;
    let count = 0;
    const syncedLogins = new Set();
    const recentTicketCheck = this.stmts.selectMaxTicketMs;
    this.db.exec('BEGIN');
    try {
      for (const eng of engineersList) {
        const cleanLogin = canonicalizeLogin(eng?.login);
        if (!cleanLogin || isExcludedEngineerIdentity(eng)) continue;
        syncedLogins.add(cleanLogin);
        this._upsertEngineer({
          login: cleanLogin,
          fio: eng.fio || '',
          intraUserId: eng.intraUserId || 0,
          email: eng.email || '',
          department: eng.department || '',
          position: eng.position || '',
          source: 'intraservice',
          nowMs: 0
        });
        count += 1;

        if (Array.isArray(eng.tickets)) {
          const engRow = this.stmts.selectEngineerByLogin.get(cleanLogin);
          const rec = recentTicketCheck.get(cleanLogin);
          const latestTicketMs = Number(rec?.max_ms || 0);
          const hasRecentMobileTelemetry = Boolean(
            engRow &&
            engRow.source === 'telemetry' &&
            Number(engRow.last_seen_ms || 0) > 0 &&
            (nowMs - Number(engRow.last_seen_ms)) <= 10 * 60_000 &&
            latestTicketMs > 0 &&
            (nowMs - latestTicketMs) <= 10 * 60_000
          );
          // Only overwrite tickets from IntraService if mobile telemetry hasn't updated them in last 10 min
          if (!hasRecentMobileTelemetry) {
            this.replaceEngineerTickets({
              login: cleanLogin,
              fio: eng.fio || '',
              tickets: eng.tickets,
              timestampMs: nowMs,
              skipSeenBump: true
            }, { inTransaction: true });
          }
        }
      }

      if (pruneStale && syncedLogins.size > 0) {
        const existingRows = this.db.prepare('SELECT login, source, last_geo_ms, last_seen_ms FROM engineers').all();
        const delEng = this.stmts.deleteEngineer;
        const delTix = this.stmts.deleteEngineerTickets;
        const delPref = this.stmts.deletePrefByEngineer;
        const recentTelemetryCutoffMs = nowMs - 24 * 60 * 60_000;
        for (const row of existingRows) {
          const canon = canonicalizeLogin(row.login);
          if (syncedLogins.has(canon)) continue;
          const lastSeenMs = Number(row.last_seen_ms || 0);
          const isRecentTelemetry = row.source === 'telemetry' && lastSeenMs >= recentTelemetryCutoffMs;
          const seenDuringSync = syncStartedMs > 0 && lastSeenMs >= syncStartedMs;
          if (isRecentTelemetry || seenDuringSync) continue;
          if (row.source === 'intraservice' || Number(row.last_geo_ms || 0) === 0) {
            delEng.run(row.login);
            delTix.run(row.login);
            delPref.run(canon);
          }
        }
      }
      this.db.exec('COMMIT');
      return count;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  insertLog(entry, { skipEngineerUpsert = false } = {}) {
    const nowMs = Number(entry.timestampMs) || Date.now();
    const createdText = formatRuDateTime(nowMs, this.tzOffsetMinutes);
    const cleanLogin = canonicalizeLogin(entry.login).slice(0, 120) || String(entry.login || '').trim().toLowerCase().slice(0, 120);
    const cleanFio = String(entry.fio || '').trim().slice(0, 160);
    const cleanDetails = sanitizeDetails(entry.details);
    const detailsJson = cleanDetails != null ? JSON.stringify(cleanDetails) : '';
    const isExcluded = isExcludedEngineerIdentity({ login: cleanLogin, fio: cleanFio });

    if (!skipEngineerUpsert && !isExcluded && cleanLogin) {
      this._upsertEngineer({
        login: cleanLogin,
        fio: cleanFio,
        platform: entry.platform,
        appVersion: entry.appVersion,
        source: 'telemetry',
        nowMs
      });
    }

    const info = this.stmts.insertLog.run(
      cleanLogin,
      cleanFio,
      String(entry.eventType || 'EVENT').slice(0, 64),
      String(entry.level || 'info').slice(0, 24),
      String(entry.platform || '').slice(0, 40),
      String(entry.appVersion || '').slice(0, 32),
      String(entry.clientTime || createdText).slice(0, 32),
      nowMs,
      createdText,
      String(entry.userAgent || '').slice(0, 240),
      String(entry.message || '').slice(0, 1000),
      detailsJson
    );
    return { id: Number(info.lastInsertRowid), createdText };
  }

  insertGeo(entry, { skipEngineerUpsert = false } = {}) {
    const rawLat = entry?.lat;
    const rawLon = entry?.lon;
    if (rawLat === null || rawLat === undefined || rawLat === '' || rawLon === null || rawLon === undefined || rawLon === '') {
      const err = new Error('Некорректные координаты геолокации');
      err.statusCode = 400;
      throw err;
    }
    const lat = Number(rawLat);
    const lon = Number(rawLon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 || lat > 90 ||
      lon < -180 || lon > 180 ||
      (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001)
    ) {
      const err = new Error('Некорректные координаты геолокации');
      err.statusCode = 400;
      throw err;
    }
    const nowMs = Number(entry.timestampMs) || Date.now();
    const createdText = formatRuDateTime(nowMs, this.tzOffsetMinutes);
    const cleanLogin = canonicalizeLogin(entry.login).slice(0, 120);
    const cleanFio = String(entry.fio || '').trim().slice(0, 160);
    if (isExcludedEngineerIdentity({ login: cleanLogin, fio: cleanFio })) {
      return { id: 0, createdText, skipped: true };
    }
    const accuracy = Number.isFinite(Number(entry.accuracy)) ? Number(entry.accuracy) : null;
    const address = String(entry.address || '').trim().slice(0, 260);
    const ticketId = entry.ticketId != null && Number.isFinite(Number(entry.ticketId)) ? Number(entry.ticketId) : null;

    if (!skipEngineerUpsert && cleanLogin) {
      this._upsertEngineer({
        login: cleanLogin,
        fio: cleanFio,
        platform: entry.platform,
        appVersion: entry.appVersion,
        source: 'telemetry',
        nowMs,
        geo: { lat, lon, accuracy, address, createdMs: nowMs }
      });
    }

    const info = this.stmts.insertGeo.run(
      cleanLogin,
      cleanFio,
      lat,
      lon,
      accuracy,
      address,
      String(entry.eventType || 'GEO').slice(0, 64),
      ticketId,
      String(entry.platform || '').slice(0, 40),
      String(entry.appVersion || '').slice(0, 32),
      String(entry.clientTime || createdText).slice(0, 32),
      nowMs,
      createdText
    );
    return { id: Number(info.lastInsertRowid), createdText };
  }

  replaceEngineerTickets(
    {
      login,
      fio = '',
      platform = '',
      appVersion = '',
      tickets = [],
      timestampMs = Date.now(),
      skipSeenBump = false,
      isPartialBatch = false
    },
    { inTransaction = false } = {}
  ) {
    const cleanLogin = canonicalizeLogin(login).slice(0, 120);
    if (!cleanLogin || isExcludedEngineerIdentity({ login: cleanLogin, fio })) return 0;
    const nowMs = Number(timestampMs) || Date.now();
    this._upsertEngineer({
      login: cleanLogin,
      fio,
      platform,
      appVersion,
      source: skipSeenBump ? 'intraservice' : 'telemetry',
      nowMs: skipSeenBump ? 0 : nowMs
    });

    const insStmt = this.stmts.upsertEngineerTicket;
    const delActiveStmt = this.stmts.deleteVanishedActiveTickets;
    if (!inTransaction) {
      this.db.exec('BEGIN');
    }
    try {
      const incomingIds = [];
      let count = 0;
      for (const t of Array.isArray(tickets) ? tickets.slice(0, 2000) : []) {
        const tid = Number(t?.id ?? t?.ticketId ?? t?.Id);
        if (!Number.isFinite(tid) || tid <= 0) continue;
        const cleanTid = Math.trunc(tid);
        const cls = classifyTicketStatus(t);
        const createdMs = parseTimestampMs(t.createdMs ?? t.createdAt ?? t.Created, this.tzOffsetMinutes);
        const changedMs = parseTimestampMs(t.changedMs ?? t.changedAt ?? t.Changed, this.tzOffsetMinutes);
        const closedMs = parseTimestampMs(t.closedMs ?? t.closedAt ?? t.Closed, this.tzOffsetMinutes);
        const deadlineText = String(t.deadlineText || t.deadlineAt || t.Deadline || '').slice(0, 40);
        const deadlineMs = parseTimestampMs(t.deadlineMs ?? t.deadlineAt ?? t.Deadline ?? t.deadlineText, this.tzOffsetMinutes);
        const statusId = Number(t.statusId ?? t.StatusId ?? 0) || 0;

        insStmt.run(
          cleanLogin,
          cleanTid,
          String(t.name || '').slice(0, 200),
          statusId,
          String(t.statusName || '').slice(0, 80),
          String(cls.bucket || 'IN_WORK').slice(0, 40),
          cls.isCompleted ? 1 : 0,
          cls.isClosed ? 1 : 0,
          cls.isRejected ? 1 : 0,
          cls.isFinal ? 1 : 0,
          deadlineText,
          t.isOverdue ? 1 : 0,
          String(t.serviceName || '').slice(0, 100),
          String(t.customerName || '').slice(0, 160),
          String(t.address || '').slice(0, 200),
          createdMs,
          changedMs,
          closedMs,
          deadlineMs,
          nowMs
        );
        incomingIds.push(cleanTid);
        count += 1;
      }

      // Non-destructive reconciliation: remove vanished active open rows ONLY, NEVER erase historical completed/closed rows
      if (!isPartialBatch) {
        if (incomingIds.length === 0) {
          delActiveStmt.run(cleanLogin);
        } else {
          this.db.prepare(`
            DELETE FROM engineer_tickets
            WHERE login = ?
              AND is_completed = 0
              AND is_closed = 0
              AND is_rejected = 0
              AND is_final = 0
              AND ticket_id NOT IN (SELECT CAST(value AS INTEGER) FROM json_each(?))
          `).run(cleanLogin, JSON.stringify(incomingIds));
        }
      }

      if (!inTransaction) {
        this.db.exec('COMMIT');
      }
      return count;
    } catch (err) {
      if (!inTransaction) {
        this.db.exec('ROLLBACK');
      }
      throw err;
    }
  }

  listEngineers({ excludedLogins = null } = {}) {
    const rows = this.stmts.selectAllEngineers.all();
    const mapped = rows.map((r) => ({
      login: r.login,
      fio: r.fio,
      platform: r.platform,
      appVersion: r.app_version,
      lastSeenMs: r.last_seen_ms,
      lastSeenText: formatRuDateTime(r.last_seen_ms, this.tzOffsetMinutes),
      lastLat: r.last_lat,
      lastLon: r.last_lon,
      lastAccuracy: r.last_accuracy,
      lastAddress: r.last_address,
      lastGeoMs: r.last_geo_ms,
      lastGeoText: formatRuDateTime(r.last_geo_ms, this.tzOffsetMinutes),
      intraUserId: Number(r.intra_user_id || 0),
      email: r.email || '',
      department: r.department || '',
      position: r.position || '',
      source: r.source || 'telemetry'
    }));
    const baseFiltered = mapped.filter((e) => !isExcludedEngineerIdentity(e));
    if (excludedLogins && excludedLogins.size > 0) {
      return baseFiltered.filter((e) => !excludedLogins.has(canonicalizeLogin(e.login)));
    }
    return baseFiltered;
  }

  getManagerPrefs(managerLogin) {
    const cleanMgr = canonicalizeLogin(managerLogin);
    if (!cleanMgr) return { filterConfigured: false, selectedLogins: [] };
    const setting = this.stmts.selectManagerSetting.get(cleanMgr);
    const rows = this.stmts.selectManagerPrefs.all(cleanMgr);
    return {
      filterConfigured: Boolean(setting?.filter_configured),
      selectedLogins: rows.map((r) => canonicalizeLogin(r.engineer_login)).filter(Boolean)
    };
  }

  saveManagerPrefs(managerLogin, { filterConfigured, selectedLogins, addLogins, removeLogins } = {}, nowMs = Date.now()) {
    const cleanMgr = canonicalizeLogin(managerLogin);
    if (!cleanMgr) return { filterConfigured: false, selectedLogins: [] };

    const current = this.getManagerPrefs(cleanMgr);
    const nextSet = new Set(Array.isArray(selectedLogins)
      ? selectedLogins.map((l) => canonicalizeLogin(l)).filter(Boolean)
      : current.selectedLogins);

    if (Array.isArray(addLogins)) {
      for (const l of addLogins) {
        const c = canonicalizeLogin(l);
        if (c) nextSet.add(c);
      }
    }
    if (Array.isArray(removeLogins)) {
      for (const l of removeLogins) {
        const c = canonicalizeLogin(l);
        if (c) nextSet.delete(c);
      }
    }
    const nextConfigured = typeof filterConfigured === 'boolean' ? filterConfigured : current.filterConfigured;

    const delStmt = this.stmts.deleteManagerPrefs;
    const insStmt = this.stmts.insertManagerPref;
    const upsertSetting = this.stmts.upsertManagerSetting;

    this.db.exec('BEGIN');
    try {
      delStmt.run(cleanMgr);
      for (const engLogin of nextSet) {
        insStmt.run(cleanMgr, engLogin, nowMs);
      }
      upsertSetting.run(cleanMgr, nextConfigured ? 1 : 0, nowMs);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.getManagerPrefs(cleanMgr);
  }

  getLiveSnapshot(nowMs = Date.now(), { excludedLogins = null, managerLogin = '', stripHiddenTickets = true } = {}) {
    const engineers = this.listEngineers({ excludedLogins });
    const prefs = managerLogin ? this.getManagerPrefs(managerLogin) : { filterConfigured: false, selectedLogins: [] };
    const selectedSet = new Set(prefs.selectedLogins);

    const engLogins = [];
    const hiddenSet = new Set();
    for (const eng of engineers) {
      const cLogin = canonicalizeLogin(eng.login);
      engLogins.push(cLogin);
      const isSelected = selectedSet.has(cLogin);
      const isHidden = prefs.filterConfigured && !isSelected;
      if (stripHiddenTickets && isHidden) {
        hiddenSet.add(cLogin);
      }
    }

    const todayIso = formatRuDateIso(nowMs, this.tzOffsetMinutes);
    const todayBounds = computeDayBoundsUtcMs(todayIso, this.tzOffsetMinutes);
    const todayStartMs = todayBounds ? todayBounds.startMs : 0;

    // Single SQL scan (no double json_each) fetching active open tickets + today's completed tickets
    const ticketsByLogin = new Map();
    const countsByLogin = new Map();
    if (engLogins.length > 0) {
      const rows = this.db.prepare(`
        SELECT login, ticket_id, name, status_id, status_name, bucket,
               is_completed, is_closed, is_rejected, is_final,
               deadline_text, is_overdue, service_name, customer_name, address,
               created_ms, changed_ms, closed_ms, deadline_ms, updated_ms
        FROM engineer_tickets
        WHERE login IN (SELECT value FROM json_each(?))
          AND (
            (is_completed = 0 AND is_closed = 0 AND is_rejected = 0 AND is_final = 0)
            OR closed_ms >= ?
            OR (closed_ms = 0 AND updated_ms >= ?)
          )
        ORDER BY is_final ASC, is_overdue DESC, ticket_id DESC
      `).all(JSON.stringify(engLogins), todayStartMs, todayStartMs);

      for (const row of rows) {
        const cLogin = canonicalizeLogin(row.login);
        const cls = classifyTicketStatus(row);
        let acc = countsByLogin.get(cLogin);
        if (!acc) {
          acc = { inWorkCount: 0, completedCount: 0, overdueCount: 0 };
          countsByLogin.set(cLogin, acc);
        }
        if (cls.isInProgress) acc.inWorkCount += 1;
        else if (cls.isCompleted || cls.isClosed) acc.completedCount += 1;
        if (row.is_overdue && !cls.isRejected) acc.overdueCount += 1;

        if (!hiddenSet.has(cLogin)) {
          let list = ticketsByLogin.get(cLogin);
          if (!list) {
            list = [];
            ticketsByLogin.set(cLogin, list);
          }
          if (list.length < 150) {
            list.push({
              id: row.ticket_id,
              name: row.name,
              statusId: Number(row.status_id || 0),
              statusName: row.status_name,
              bucket: cls.bucket,
              isCompleted: cls.isCompleted,
              isClosed: cls.isClosed,
              isRejected: cls.isRejected,
              isFinal: cls.isFinal,
              deadlineText: row.deadline_text,
              isOverdue: Boolean(row.is_overdue),
              serviceName: row.service_name,
              customerName: row.customer_name || '',
              address: row.address
            });
          }
        }
      }
    }

    return engineers.map((eng) => {
      const cLogin = canonicalizeLogin(eng.login);
      const isSelected = selectedSet.has(cLogin);
      const isHidden = prefs.filterConfigured && !isSelected;
      const shouldStrip = Boolean(stripHiddenTickets && isHidden);
      const tickets = shouldStrip ? [] : (ticketsByLogin.get(cLogin) || []);
      const counts = countsByLogin.get(cLogin) || { inWorkCount: 0, completedCount: 0, overdueCount: 0 };
      const inWorkCount = counts.inWorkCount;
      const completedCount = counts.completedCount;
      const overdueCount = counts.overdueCount;
      const ageMs = eng.lastSeenMs ? (nowMs - eng.lastSeenMs) : Number.POSITIVE_INFINITY;
      const isOnline = ageMs <= 15 * 60_000;
      return {
        ...eng,
        isOnline,
        online: isOnline,
        inWorkCount,
        completedCount,
        overdueCount,
        totalCount: inWorkCount + completedCount,
        isSelected,
        isHidden,
        ticketsStripped: shouldStrip,
        tickets
      };
    });
  }

  queryManagerStats({
    excludedLogins = null,
    selectedLogins = null,
    filterConfigured = null,
    managerLogin = '',
    scope = 'all',
    day = '',
    fromDate = '',
    toDate = '',
    preset = 'today',
    tzOffsetMinutes = this.tzOffsetMinutes,
    login = '',
    engineerId = 0,
    includeTickets = false,
    nowMs = Date.now()
  } = {}) {
    const periodRes = resolveStatsPeriod({
      preset,
      day,
      fromDate,
      toDate,
      tzOffsetMinutes,
      nowMs
    });
    if (!periodRes.ok) {
      const err = new Error(periodRes.error || 'Некорректный период статистики');
      err.statusCode = 400;
      throw err;
    }

    const cleanScope = String(scope || 'all').trim().toLowerCase() || 'all';
    if (!['mine', 'hidden', 'all'].includes(cleanScope)) {
      const err = new Error('Некорректный фильтр области инженеров');
      err.statusCode = 400;
      throw err;
    }

    const prefs = (Array.isArray(selectedLogins) && typeof filterConfigured === 'boolean')
      ? { filterConfigured, selectedLogins: selectedLogins.map((l) => canonicalizeLogin(l)).filter(Boolean) }
      : (managerLogin ? this.getManagerPrefs(managerLogin) : { filterConfigured: false, selectedLogins: [] });
    const selectedSet = new Set(prefs.selectedLogins);

    const allEngineers = this.listEngineers({ excludedLogins });
    let mineCount = 0;
    let hiddenCount = 0;
    for (const eng of allEngineers) {
      const cLogin = canonicalizeLogin(eng.login);
      if (selectedSet.has(cLogin)) mineCount += 1;
      else hiddenCount += 1;
    }

    const filterLogin = canonicalizeLogin(login);
    const filterEngId = Number(engineerId || 0) || 0;

    const scopedEngineers = allEngineers.filter((eng) => {
      const cLogin = canonicalizeLogin(eng.login);
      const isSelected = selectedSet.has(cLogin);
      if (cleanScope === 'mine' && !isSelected) return false;
      if (cleanScope === 'hidden' && isSelected) return false;
      if (filterLogin && cLogin !== filterLogin) return false;
      if (filterEngId > 0 && Number(eng.intraUserId || 0) !== filterEngId) return false;
      return true;
    });

    const targetLogins = scopedEngineers.map((e) => canonicalizeLogin(e.login));
    const includesToday = periodRes.startMs <= periodRes.todayEndMs && periodRes.endMs > periodRes.todayStartMs ? 1 : 0;

    const statsByLogin = new Map();
    if (targetLogins.length > 0) {
      const aggRows = this.db.prepare(`
        SELECT
          login,
          SUM(CASE WHEN is_rejected = 0 THEN 1 ELSE 0 END) AS total_count,
          SUM(CASE WHEN is_rejected = 0 AND is_completed = 0 AND is_closed = 0 AND is_final = 0 THEN 1 ELSE 0 END) AS in_progress_count,
          SUM(CASE WHEN is_rejected = 0 AND (is_completed = 1 OR is_closed = 1) THEN 1 ELSE 0 END) AS completed_count,
          SUM(CASE WHEN is_rejected = 0 AND is_overdue = 1 THEN 1 ELSE 0 END) AS overdue_count
        FROM engineer_tickets
        WHERE login IN (SELECT value FROM json_each(?))
          AND (
            (created_ms >= ? AND created_ms < ?)
            OR (closed_ms >= ? AND closed_ms < ?)
            OR (changed_ms >= ? AND changed_ms < ?)
            OR (created_ms = 0 AND closed_ms = 0 AND changed_ms = 0 AND updated_ms >= ? AND updated_ms < ?)
            OR (? = 1 AND is_completed = 0 AND is_closed = 0 AND is_rejected = 0 AND is_final = 0)
          )
        GROUP BY login
      `).all(
        JSON.stringify(targetLogins),
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        includesToday
      );
      for (const r of aggRows) {
        statsByLogin.set(canonicalizeLogin(r.login), {
          totalCount: Number(r.total_count || 0),
          inProgressCount: Number(r.in_progress_count || 0),
          completedCount: Number(r.completed_count || 0),
          overdueCount: Number(r.overdue_count || 0)
        });
      }
    }

    let summaryTotal = 0;
    let summaryInProgress = 0;
    let summaryCompleted = 0;
    let summaryOverdue = 0;

    const engineerItems = scopedEngineers.map((eng) => {
      const cLogin = canonicalizeLogin(eng.login);
      const isSelected = selectedSet.has(cLogin);
      const isHidden = prefs.filterConfigured && !isSelected;
      const ageMs = eng.lastSeenMs ? (nowMs - eng.lastSeenMs) : Number.POSITIVE_INFINITY;
      const online = ageMs <= 15 * 60_000;
      const st = statsByLogin.get(cLogin) || {
        totalCount: 0,
        inProgressCount: 0,
        completedCount: 0,
        overdueCount: 0
      };
      summaryTotal += st.totalCount;
      summaryInProgress += st.inProgressCount;
      summaryCompleted += st.completedCount;
      summaryOverdue += st.overdueCount;
      return {
        login: eng.login,
        fio: eng.fio,
        intraUserId: Number(eng.intraUserId || 0),
        department: eng.department || '',
        isSelected,
        isHidden,
        online,
        totalCount: st.totalCount,
        inProgressCount: st.inProgressCount,
        completedCount: st.completedCount,
        overdueCount: st.overdueCount
      };
    });

    engineerItems.sort((a, b) => (
      (b.totalCount - a.totalCount) ||
      (b.overdueCount - a.overdueCount) ||
      String(a.fio || a.login).localeCompare(String(b.fio || b.login), 'ru')
    ));

    let tickets = [];
    if (includeTickets && (filterLogin || filterEngId > 0) && scopedEngineers.length === 1) {
      const targetLogin = canonicalizeLogin(scopedEngineers[0].login);
      const ticketRows = this.db.prepare(`
        SELECT ticket_id, name, status_id, status_name, bucket,
               is_completed, is_closed, is_rejected, is_final,
               deadline_text, is_overdue, service_name, customer_name, address,
               created_ms, changed_ms, closed_ms, deadline_ms, updated_ms
        FROM engineer_tickets
        WHERE login = ?
          AND (
            (created_ms >= ? AND created_ms < ?)
            OR (closed_ms >= ? AND closed_ms < ?)
            OR (changed_ms >= ? AND changed_ms < ?)
            OR (created_ms = 0 AND closed_ms = 0 AND changed_ms = 0 AND updated_ms >= ? AND updated_ms < ?)
            OR (? = 1 AND is_completed = 0 AND is_closed = 0 AND is_rejected = 0 AND is_final = 0)
          )
        ORDER BY is_overdue DESC, changed_ms DESC, updated_ms DESC, ticket_id DESC
        LIMIT 200
      `).all(
        targetLogin,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        includesToday
      );
      tickets = ticketRows.map((row) => {
        const cls = classifyTicketStatus(row);
        return {
          id: row.ticket_id,
          name: row.name,
          statusId: Number(row.status_id || 0),
          statusName: row.status_name,
          bucket: cls.bucket,
          isCompleted: cls.isCompleted,
          isClosed: cls.isClosed,
          isRejected: cls.isRejected,
          isFinal: cls.isFinal,
          isOverdue: Boolean(row.is_overdue),
          createdMs: Number(row.created_ms || 0),
          createdText: formatRuDateTime(row.created_ms, periodRes.tzOffsetMinutes),
          changedMs: Number(row.changed_ms || 0),
          changedText: formatRuDateTime(row.changed_ms, periodRes.tzOffsetMinutes),
          closedMs: Number(row.closed_ms || 0),
          closedText: formatRuDateTime(row.closed_ms, periodRes.tzOffsetMinutes),
          deadlineMs: Number(row.deadline_ms || 0),
          deadlineText: row.deadline_text || formatRuDateTime(row.deadline_ms, periodRes.tzOffsetMinutes),
          serviceName: row.service_name || '',
          customerName: row.customer_name || '',
          address: row.address || ''
        };
      });
    }

    return {
      ok: true,
      generatedAt: new Date(nowMs).toISOString(),
      period: {
        preset: periodRes.preset,
        from: periodRes.from,
        to: periodRes.to,
        startMs: periodRes.startMs,
        endMs: periodRes.endMs,
        tzOffsetMinutes: periodRes.tzOffsetMinutes
      },
      scope: cleanScope,
      filterConfigured: prefs.filterConfigured,
      selectedLogins: prefs.selectedLogins,
      counts: {
        mine: mineCount,
        hidden: hiddenCount,
        all: allEngineers.length
      },
      summary: {
        engineerCount: engineerItems.length,
        totalCount: summaryTotal,
        inProgressCount: summaryInProgress,
        completedCount: summaryCompleted,
        overdueCount: summaryOverdue
      },
      engineers: engineerItems,
      tickets
    };
  }

  _resolveScopedEngineers({
    excludedLogins = null,
    selectedLogins = null,
    filterConfigured = null,
    managerLogin = '',
    scope = 'all',
    logins = null
  } = {}) {
    const cleanScope = String(scope || 'all').trim().toLowerCase() || 'all';
    if (!['mine', 'hidden', 'all'].includes(cleanScope)) {
      const err = new Error('Некорректный фильтр области инженеров');
      err.statusCode = 400;
      throw err;
    }

    const prefs = (Array.isArray(selectedLogins) && typeof filterConfigured === 'boolean')
      ? { filterConfigured, selectedLogins: selectedLogins.map((l) => canonicalizeLogin(l)).filter(Boolean) }
      : (managerLogin ? this.getManagerPrefs(managerLogin) : { filterConfigured: false, selectedLogins: [] });
    const selectedSet = new Set(prefs.selectedLogins);

    const loginFilterSet = Array.isArray(logins) && logins.length > 0
      ? new Set(logins.map((l) => canonicalizeLogin(l)).filter(Boolean))
      : null;

    const allEngineers = this.listEngineers({ excludedLogins });
    const scoped = allEngineers.filter((eng) => {
      const cLogin = canonicalizeLogin(eng.login);
      const isSelected = selectedSet.has(cLogin);
      if (cleanScope === 'mine' && !isSelected) return false;
      if (cleanScope === 'hidden' && isSelected) return false;
      if (loginFilterSet && !loginFilterSet.has(cLogin)) return false;
      return true;
    });

    return { cleanScope, prefs, selectedSet, scopedEngineers: scoped };
  }

  queryPeriodTicketsForExport({
    excludedLogins = null,
    selectedLogins = null,
    filterConfigured = null,
    managerLogin = '',
    scope = 'all',
    logins = null,
    day = '',
    fromDate = '',
    toDate = '',
    preset = 'today',
    tzOffsetMinutes = this.tzOffsetMinutes,
    nowMs = Date.now()
  } = {}) {
    const periodRes = resolveStatsPeriod({
      preset,
      day,
      fromDate,
      toDate,
      tzOffsetMinutes,
      nowMs
    });
    if (!periodRes.ok) {
      const err = new Error(periodRes.error || 'Некорректный период статистики');
      err.statusCode = 400;
      throw err;
    }

    const { cleanScope, scopedEngineers } = this._resolveScopedEngineers({
      excludedLogins,
      selectedLogins,
      filterConfigured,
      managerLogin,
      scope,
      logins
    });

    const engByLogin = new Map();
    const targetLogins = [];
    for (const eng of scopedEngineers) {
      const cLogin = canonicalizeLogin(eng.login);
      if (!cLogin || isExcludedEngineerIdentity(eng)) continue;
      targetLogins.push(cLogin);
      engByLogin.set(cLogin, eng);
    }

    const includesToday = periodRes.startMs <= periodRes.todayEndMs && periodRes.endMs > periodRes.todayStartMs ? 1 : 0;
    const todayIso = formatRuDateIso(nowMs, periodRes.tzOffsetMinutes);

    const statsByLogin = new Map();
    const ticketItems = [];

    if (targetLogins.length > 0) {
      const rows = this.db.prepare(`
        SELECT login, ticket_id, name, status_id, status_name, bucket,
               is_completed, is_closed, is_rejected, is_final,
               deadline_text, is_overdue, service_name, customer_name, address,
               created_ms, changed_ms, closed_ms, deadline_ms, updated_ms
        FROM engineer_tickets
        WHERE login IN (SELECT value FROM json_each(?))
          AND (
            (created_ms >= ? AND created_ms < ?)
            OR (closed_ms >= ? AND closed_ms < ?)
            OR (changed_ms >= ? AND changed_ms < ?)
            OR (created_ms = 0 AND closed_ms = 0 AND changed_ms = 0 AND updated_ms >= ? AND updated_ms < ?)
            OR (? = 1 AND is_completed = 0 AND is_closed = 0 AND is_rejected = 0 AND is_final = 0)
          )
        ORDER BY login ASC, is_overdue DESC, changed_ms DESC, updated_ms DESC, ticket_id DESC
      `).all(
        JSON.stringify(targetLogins),
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        includesToday
      );

      for (const row of rows) {
        const cLogin = canonicalizeLogin(row.login);
        const eng = engByLogin.get(cLogin);
        if (!eng || isExcludedEngineerIdentity({ login: cLogin, fio: eng.fio, email: eng.email })) continue;
        const cls = classifyTicketStatus(row);

        let st = statsByLogin.get(cLogin);
        if (!st) {
          st = {
            totalCount: 0,
            inProgressCount: 0,
            completedCount: 0,
            overdueCount: 0,
            reqDocCount: 0
          };
          statsByLogin.set(cLogin, st);
        }

        if (!cls.isRejected) {
          st.totalCount += 1;
          if (cls.isInProgress) st.inProgressCount += 1;
          else if (cls.isCompleted || cls.isClosed) st.completedCount += 1;
          if (row.is_overdue) st.overdueCount += 1;
          if (cls.isReqDoc) st.reqDocCount += 1;
        }

        const candIsos = [
          row.closed_ms ? formatRuDateIso(row.closed_ms, periodRes.tzOffsetMinutes) : '',
          row.created_ms ? formatRuDateIso(row.created_ms, periodRes.tzOffsetMinutes) : '',
          row.changed_ms ? formatRuDateIso(row.changed_ms, periodRes.tzOffsetMinutes) : '',
          row.updated_ms ? formatRuDateIso(row.updated_ms, periodRes.tzOffsetMinutes) : ''
        ];
        const inRangeIso = candIsos.find((d) => d && d >= periodRes.from && d <= periodRes.to)
          || (includesToday ? todayIso : periodRes.to);

        ticketItems.push({
          login: eng.login,
          fio: eng.fio || eng.login,
          department: eng.department || '',
          id: row.ticket_id,
          name: row.name || '',
          customerName: row.customer_name || '',
          serviceName: row.service_name || '',
          statusName: row.status_name || (cls.isFinal ? 'Выполнена' : 'В работе'),
          bucket: cls.bucket,
          isCompleted: cls.isCompleted,
          isClosed: cls.isClosed,
          isRejected: cls.isRejected,
          isFinal: cls.isFinal,
          isReqDoc: cls.isReqDoc,
          isOverdue: Boolean(row.is_overdue) && !cls.isRejected,
          deadlineText: row.deadline_text || formatRuDateTime(row.deadline_ms, periodRes.tzOffsetMinutes),
          createdMs: Number(row.created_ms || 0),
          createdText: formatRuDateTime(row.created_ms, periodRes.tzOffsetMinutes),
          closedMs: Number(row.closed_ms || 0),
          closedText: formatRuDateTime(row.closed_ms, periodRes.tzOffsetMinutes),
          changedMs: Number(row.changed_ms || 0),
          changedText: formatRuDateTime(row.changed_ms, periodRes.tzOffsetMinutes),
          eventIsoDate: inRangeIso
        });
      }
    }

    let summaryTotal = 0;
    let summaryInProgress = 0;
    let summaryCompleted = 0;
    let summaryOverdue = 0;
    let summaryReqDoc = 0;

    const engineerItems = scopedEngineers.map((eng) => {
      const cLogin = canonicalizeLogin(eng.login);
      const ageMs = eng.lastSeenMs ? (nowMs - eng.lastSeenMs) : Number.POSITIVE_INFINITY;
      const online = ageMs <= 15 * 60_000;
      const st = statsByLogin.get(cLogin) || {
        totalCount: 0,
        inProgressCount: 0,
        completedCount: 0,
        overdueCount: 0,
        reqDocCount: 0
      };
      summaryTotal += st.totalCount;
      summaryInProgress += st.inProgressCount;
      summaryCompleted += st.completedCount;
      summaryOverdue += st.overdueCount;
      summaryReqDoc += st.reqDocCount;
      const completionRate = st.totalCount > 0 ? st.completedCount / st.totalCount : 0;
      return {
        login: eng.login,
        fio: eng.fio || eng.login,
        intraUserId: Number(eng.intraUserId || 0),
        department: eng.department || '',
        online,
        totalCount: st.totalCount,
        inProgressCount: st.inProgressCount,
        completedCount: st.completedCount,
        overdueCount: st.overdueCount,
        reqDocCount: st.reqDocCount,
        completionRate
      };
    });

    engineerItems.sort((a, b) => (
      (b.totalCount - a.totalCount) ||
      (b.overdueCount - a.overdueCount) ||
      String(a.fio || a.login).localeCompare(String(b.fio || b.login), 'ru')
    ));

    return {
      ok: true,
      generatedAt: new Date(nowMs).toISOString(),
      period: {
        preset: periodRes.preset,
        from: periodRes.from,
        to: periodRes.to,
        startMs: periodRes.startMs,
        endMs: periodRes.endMs,
        tzOffsetMinutes: periodRes.tzOffsetMinutes
      },
      scope: cleanScope,
      summary: {
        engineerCount: engineerItems.length,
        totalCount: summaryTotal,
        inProgressCount: summaryInProgress,
        completedCount: summaryCompleted,
        overdueCount: summaryOverdue,
        reqDocCount: summaryReqDoc
      },
      engineers: engineerItems,
      tickets: ticketItems
    };
  }

  queryRoutesData({
    excludedLogins = null,
    selectedLogins = null,
    filterConfigured = null,
    managerLogin = '',
    scope = 'all',
    logins = null,
    day = '',
    fromDate = '',
    toDate = '',
    preset = 'today',
    tzOffsetMinutes = this.tzOffsetMinutes,
    nowMs = Date.now()
  } = {}) {
    const periodRes = resolveStatsPeriod({
      preset,
      day,
      fromDate,
      toDate,
      tzOffsetMinutes,
      nowMs
    });
    if (!periodRes.ok) {
      const err = new Error(periodRes.error || 'Некорректный период статистики');
      err.statusCode = 400;
      throw err;
    }

    const { cleanScope, scopedEngineers } = this._resolveScopedEngineers({
      excludedLogins,
      selectedLogins,
      filterConfigured,
      managerLogin,
      scope,
      logins
    });

    const targetLogins = scopedEngineers
      .filter((e) => !isExcludedEngineerIdentity(e))
      .map((e) => canonicalizeLogin(e.login))
      .filter(Boolean);

    const includesToday = periodRes.startMs <= periodRes.todayEndMs && periodRes.endMs > periodRes.todayStartMs ? 1 : 0;
    const statsByLogin = new Map();
    const pointsByLogin = new Map();

    if (targetLogins.length > 0) {
      const targetJson = JSON.stringify(targetLogins);

      const aggRows = this.db.prepare(`
        SELECT
          login,
          SUM(CASE WHEN is_rejected = 0 THEN 1 ELSE 0 END) AS total_count,
          SUM(CASE WHEN is_rejected = 0 AND is_completed = 0 AND is_closed = 0 AND is_final = 0 THEN 1 ELSE 0 END) AS in_progress_count,
          SUM(CASE WHEN is_rejected = 0 AND (is_completed = 1 OR is_closed = 1) THEN 1 ELSE 0 END) AS completed_count,
          SUM(CASE WHEN is_rejected = 0 AND is_overdue = 1 THEN 1 ELSE 0 END) AS overdue_count
        FROM engineer_tickets
        WHERE login IN (SELECT value FROM json_each(?))
          AND (
            (created_ms >= ? AND created_ms < ?)
            OR (closed_ms >= ? AND closed_ms < ?)
            OR (changed_ms >= ? AND changed_ms < ?)
            OR (created_ms = 0 AND closed_ms = 0 AND changed_ms = 0 AND updated_ms >= ? AND updated_ms < ?)
            OR (? = 1 AND is_completed = 0 AND is_closed = 0 AND is_rejected = 0 AND is_final = 0)
          )
        GROUP BY login
      `).all(
        targetJson,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        periodRes.startMs, periodRes.endMs,
        includesToday
      );
      for (const r of aggRows) {
        statsByLogin.set(canonicalizeLogin(r.login), {
          totalCount: Number(r.total_count || 0),
          inProgressCount: Number(r.in_progress_count || 0),
          completedCount: Number(r.completed_count || 0),
          overdueCount: Number(r.overdue_count || 0)
        });
      }

      const geoRows = this.db.prepare(`
        SELECT id, login, fio, lat, lon, accuracy, address, event_type, created_ms, created_text
        FROM geo_history
        WHERE login IN (SELECT value FROM json_each(?))
          AND created_ms >= ? AND created_ms < ?
        ORDER BY login ASC, created_ms ASC, id ASC
        LIMIT 8000
      `).all(targetJson, periodRes.startMs, periodRes.endMs);

      for (const g of geoRows) {
        const cLogin = canonicalizeLogin(g.login);
        if (isExcludedEngineerIdentity({ login: cLogin, fio: g.fio })) continue;
        const lat = Number(g.lat);
        const lon = Number(g.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
        if (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001) continue;
        let list = pointsByLogin.get(cLogin);
        if (!list) {
          list = [];
          pointsByLogin.set(cLogin, list);
        }
        list.push({
          lat,
          lon,
          accuracy: g.accuracy != null && Number.isFinite(Number(g.accuracy)) ? Number(g.accuracy) : null,
          address: g.address || '',
          eventType: g.event_type || 'GEO',
          createdMs: Number(g.created_ms || 0),
          createdText: g.created_text || formatRuDateTime(g.created_ms, periodRes.tzOffsetMinutes)
        });
      }
    }

    let summaryTotal = 0;
    let summaryInProgress = 0;
    let summaryCompleted = 0;
    let summaryOverdue = 0;
    let totalPoints = 0;
    let totalDistanceKm = 0;

    const engineers = scopedEngineers
      .filter((e) => !isExcludedEngineerIdentity(e))
      .map((eng, idx) => {
        const cLogin = canonicalizeLogin(eng.login);
        const ageMs = eng.lastSeenMs ? (nowMs - eng.lastSeenMs) : Number.POSITIVE_INFINITY;
        const online = ageMs <= 15 * 60_000;
        const st = statsByLogin.get(cLogin) || {
          totalCount: 0,
          inProgressCount: 0,
          completedCount: 0,
          overdueCount: 0
        };
        const points = pointsByLogin.get(cLogin) || [];
        let distKm = 0;
        for (let i = 1; i < points.length; i++) {
          const seg = haversineKm(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
          if (Number.isFinite(seg) && seg >= 0.001) distKm += seg;
        }
        const roundedKm = Math.round(distKm * 100) / 100;

        summaryTotal += st.totalCount;
        summaryInProgress += st.inProgressCount;
        summaryCompleted += st.completedCount;
        summaryOverdue += st.overdueCount;
        totalPoints += points.length;
        totalDistanceKm += roundedKm;

        return {
          login: eng.login,
          fio: eng.fio || eng.login,
          department: eng.department || '',
          color: ROUTE_PALETTE[idx % ROUTE_PALETTE.length],
          online,
          totalCount: st.totalCount,
          inProgressCount: st.inProgressCount,
          completedCount: st.completedCount,
          overdueCount: st.overdueCount,
          pointCount: points.length,
          distanceKm: roundedKm,
          firstPointAt: points.length > 0 ? points[0].createdText : '',
          lastPointAt: points.length > 0 ? points[points.length - 1].createdText : '',
          points
        };
      });

    return {
      ok: true,
      generatedAt: new Date(nowMs).toISOString(),
      period: {
        preset: periodRes.preset,
        from: periodRes.from,
        to: periodRes.to,
        startMs: periodRes.startMs,
        endMs: periodRes.endMs,
        tzOffsetMinutes: periodRes.tzOffsetMinutes
      },
      scope: cleanScope,
      summary: {
        engineerCount: engineers.length,
        totalCount: summaryTotal,
        inProgressCount: summaryInProgress,
        completedCount: summaryCompleted,
        overdueCount: summaryOverdue,
        totalPoints,
        totalDistanceKm: Math.round(totalDistanceKm * 100) / 100
      },
      engineers
    };
  }

  queryGeoHistory({ login = '', search = '', date = '', limit = 500, excludedLogins = null, allowedLogins = null } = {}) {
    const clauses = [];
    const params = [];
    let allowedSet = null;
    if (allowedLogins != null) {
      const normalized = Array.from(allowedLogins)
        .map((x) => canonicalizeLogin(x))
        .filter(Boolean);
      allowedSet = new Set(normalized);
      if (allowedSet.size === 0) {
        return [];
      }
      const uniqueList = Array.from(allowedSet);
      if (uniqueList.length <= 500) {
        const placeholders = uniqueList.map(() => '?').join(', ');
        clauses.push(`login IN (${placeholders})`);
        params.push(...uniqueList);
      } else {
        clauses.push('login IN (SELECT value FROM json_each(?))');
        params.push(JSON.stringify(uniqueList));
      }
    }
    if (login) {
      const canon = canonicalizeLogin(login);
      if (allowedSet && !allowedSet.has(canon)) {
        return [];
      }
      clauses.push('login = ?');
      params.push(canon);
    }
    if (search) {
      const q = `%${search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(login) LIKE ? OR LOWER(fio) LIKE ? OR LOWER(address) LIKE ?)');
      params.push(q, q, q);
    }
    if (date) {
      const bounds = computeDayBoundsUtcMs(date, this.tzOffsetMinutes);
      if (!bounds) return [];
      clauses.push('created_ms >= ? AND created_ms < ?');
      params.push(bounds.startMs, bounds.endMs);
    }
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const maxRows = Math.min(2000, Math.max(1, Number(limit) || 500));
    const rows = this.db.prepare(`
      SELECT id, login, fio, lat, lon, accuracy, address, event_type, ticket_id, platform, app_version, created_ms, created_text
      FROM geo_history
      ${whereSql}
      ORDER BY created_ms DESC
      LIMIT ?
    `).all(...params, maxRows);

    const mapped = rows.map((r) => ({
      id: r.id,
      login: r.login,
      fio: r.fio,
      lat: r.lat,
      lon: r.lon,
      accuracy: r.accuracy,
      address: r.address,
      eventType: r.event_type,
      ticketId: r.ticket_id,
      platform: r.platform,
      appVersion: r.app_version,
      createdMs: r.created_ms,
      createdText: r.created_text,
      isoDate: formatRuDateIso(r.created_ms, this.tzOffsetMinutes)
    }));
    let filtered = mapped.filter((r) => !isExcludedEngineerIdentity(r));
    if (excludedLogins && excludedLogins.size > 0) {
      filtered = filtered.filter((r) => !excludedLogins.has(canonicalizeLogin(r.login)));
    }
    if (allowedSet) {
      filtered = filtered.filter((r) => allowedSet.has(canonicalizeLogin(r.login)));
    }
    return filtered;
  }

  queryLogs({ login = '', search = '', level = '', eventType = '', date = '', limit = 500 } = {}) {
    const clauses = [];
    const params = [];
    if (login) {
      const canon = canonicalizeLogin(login) || String(login || '').trim().toLowerCase();
      clauses.push('login = ?');
      params.push(canon);
    }
    if (level) {
      clauses.push('LOWER(level) = LOWER(?)');
      params.push(level.trim());
    }
    if (eventType) {
      clauses.push('LOWER(event_type) = LOWER(?)');
      params.push(eventType.trim());
    }
    if (search) {
      const q = `%${search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(login) LIKE ? OR LOWER(fio) LIKE ? OR LOWER(message) LIKE ? OR LOWER(details_json) LIKE ?)');
      params.push(q, q, q, q);
    }
    if (date) {
      const bounds = computeDayBoundsUtcMs(date, this.tzOffsetMinutes);
      if (!bounds) return [];
      clauses.push('created_ms >= ? AND created_ms < ?');
      params.push(bounds.startMs, bounds.endMs);
    }
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const maxRows = Math.min(2000, Math.max(1, Number(limit) || 500));
    const rows = this.db.prepare(`
      SELECT id, login, fio, event_type, level, platform, app_version, client_time, created_ms, created_text, user_agent, message, details_json
      FROM diagnostic_logs
      ${whereSql}
      ORDER BY created_ms DESC
      LIMIT ?
    `).all(...params, maxRows);

    return rows.map((r) => ({
      id: r.id,
      login: r.login,
      fio: r.fio,
      eventType: r.event_type,
      level: r.level,
      platform: r.platform,
      appVersion: r.app_version,
      clientTime: r.client_time,
      createdMs: r.created_ms,
      createdText: r.created_text,
      userAgent: r.user_agent,
      message: r.message,
      detailsJson: r.details_json,
      isoDate: formatRuDateIso(r.created_ms, this.tzOffsetMinutes)
    }));
  }

  saveOcrLearningBatch({ login = '', ticketId = null, printerModel = '', platform = '', appVersion = '', items = [] } = {}) {
    const cleanItems = Array.isArray(items) ? items : [];
    const { modelKey, brandKey } = normalizePrinterModelKey(printerModel);
    const cleanLogin = canonicalizeLogin(login);
    const cleanModel = String(printerModel || '').trim().slice(0, 160);
    const cleanPlatform = String(platform || '').trim().slice(0, 32);
    const cleanVer = String(appVersion || '').trim().slice(0, 32);
    const tid = (ticketId != null && Number.isFinite(Number(ticketId)) && Number(ticketId) > 0) ? Math.trunc(Number(ticketId)) : null;
    const nowMs = Date.now();
    const nowText = formatRuDateTime(nowMs, this.tzOffsetMinutes);

    const allowedDocs = new Set(['TEST_LIST', 'CONFIG_LIST', 'AVR']);
    const allowedFields = new Set(['COUNTER_BW', 'COUNTER_COLOR', 'SERIAL_NUMBER']);
    const allowedRels = new Set(['INLINE', 'LEFT', 'ABOVE', 'ZONE_ONLY']);
    const clamp01 = (v) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return 0;
      return Math.max(0, Math.min(1, n));
    };

    const insertExt = this.stmts.insertOcrExtraction;
    const selectTpl = this.stmts.selectOcrTemplate;
    const insertTpl = this.stmts.insertOcrTemplate;
    const updateTpl = this.stmts.updateOcrTemplate;

    let saved = 0;
    this.db.exec('BEGIN');
    try {
      for (const raw of cleanItems.slice(0, 24)) {
        const docType = String(raw?.docType || '').trim().toUpperCase();
        const fieldType = String(raw?.fieldType || '').trim().toUpperCase();
        if (!allowedDocs.has(docType) || !allowedFields.has(fieldType)) continue;

        const value = String(raw?.value || '').trim().slice(0, 64);
        if (!value) continue;

        const source = String(raw?.source || 'auto').trim().toLowerCase().slice(0, 32) || 'auto';
        const anchorLabel = String(raw?.anchorLabel || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const rawRel = String(raw?.labelRel || 'INLINE').trim().toUpperCase();
        const labelRel = allowedRels.has(rawRel) ? rawRel : 'INLINE';

        const box = raw?.bbox && typeof raw.bbox === 'object' ? raw.bbox : {};
        const bx = clamp01(box.x ?? raw?.bboxX ?? 0);
        const by = clamp01(box.y ?? raw?.bboxY ?? 0);
        const bw = clamp01(box.w ?? raw?.bboxW ?? 0);
        const bh = clamp01(box.h ?? raw?.bboxH ?? 0);
        const hasBbox = bw > 0.002 && bh > 0.002;
        const valuePattern = fieldType === 'SERIAL_NUMBER'
          ? `serial:${value.length}`
          : `digits:${value.replace(/\D+/g, '').length}`;

        insertExt.run(
          tid, cleanLogin, cleanModel, modelKey, docType, fieldType, value, source,
          anchorLabel, labelRel, bx, by, bw, bh, cleanPlatform, cleanVer, nowMs, nowText
        );

        // Save reusable template whenever we know either the anchor label OR spatial coordinates
        if (anchorLabel || hasBbox) {
          const tplModelKey = modelKey || 'generic';
          const existing = selectTpl.get(tplModelKey, docType, fieldType, anchorLabel);
          if (existing) {
            const cnt = Number(existing.confirm_count || 1);
            const nextCnt = cnt + 1;
            const prevHasBbox = Number(existing.bbox_w) > 0.002 && Number(existing.bbox_h) > 0.002;
            const avgX = hasBbox ? (prevHasBbox ? (existing.bbox_x * cnt + bx) / nextCnt : bx) : existing.bbox_x;
            const avgY = hasBbox ? (prevHasBbox ? (existing.bbox_y * cnt + by) / nextCnt : by) : existing.bbox_y;
            const avgW = hasBbox ? (prevHasBbox ? (existing.bbox_w * cnt + bw) / nextCnt : bw) : existing.bbox_w;
            const avgH = hasBbox ? (prevHasBbox ? (existing.bbox_h * cnt + bh) / nextCnt : bh) : existing.bbox_h;
            updateTpl.run(
              brandKey || '',
              hasBbox ? labelRel : (existing.label_rel || labelRel),
              Number(avgX.toFixed(4)),
              Number(avgY.toFixed(4)),
              Number(avgW.toFixed(4)),
              Number(avgH.toFixed(4)),
              valuePattern,
              value,
              nextCnt,
              source,
              nowMs,
              nowText,
              existing.id
            );
          } else {
            insertTpl.run(
              tplModelKey,
              brandKey || '',
              docType,
              fieldType,
              anchorLabel,
              labelRel,
              Number(bx.toFixed(4)),
              Number(by.toFixed(4)),
              Number(bw.toFixed(4)),
              Number(bh.toFixed(4)),
              valuePattern,
              value,
              source,
              nowMs,
              nowText
            );
          }
        }
        saved += 1;
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const totalTemplates = this.stmts.countOcrTemplates.get()?.cnt || 0;
    return { saved, modelKey, brandKey, totalTemplates };
  }

  queryOcrTemplates({ model = '', docType = '', limit = 60 } = {}) {
    const { modelKey, brandKey } = normalizePrinterModelKey(model);
    const cleanDoc = String(docType || '').trim().toUpperCase();
    const maxRows = Math.min(150, Math.max(1, Number(limit) || 60));

    const clauses = [];
    const params = [];
    if (cleanDoc && ['TEST_LIST', 'CONFIG_LIST', 'AVR'].includes(cleanDoc)) {
      clauses.push('doc_type = ?');
      params.push(cleanDoc);
    }
    if (modelKey) {
      if (brandKey) {
        clauses.push("(model_key = ? OR brand_key = ? OR model_key = '' OR brand_key = '')");
        params.push(modelKey, brandKey);
      } else {
        clauses.push("(model_key = ? OR model_key = '' OR brand_key = '')");
        params.push(modelKey);
      }
    }
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const orderParts = [];
    const orderParams = [];
    if (modelKey) {
      orderParts.push('CASE WHEN model_key = ? THEN 0 ELSE 1 END ASC');
      orderParams.push(modelKey);
    }
    if (brandKey) {
      orderParts.push('CASE WHEN brand_key = ? THEN 0 ELSE 1 END ASC');
      orderParams.push(brandKey);
    }
    orderParts.push("CASE WHEN anchor_label <> '' THEN 0 ELSE 1 END ASC");
    orderParts.push('confirm_count DESC, updated_ms DESC');

    const rows = this.db.prepare(`
      SELECT id, model_key, brand_key, doc_type, field_type, anchor_label, label_rel,
             bbox_x, bbox_y, bbox_w, bbox_h, value_pattern, sample_value, confirm_count, last_source, updated_ms
      FROM ocr_field_templates
      ${whereSql}
      ORDER BY ${orderParts.join(', ')}
      LIMIT 400
    `).all(...params, ...orderParams);

    const modelTokens = modelKey ? modelKey.split(/\s+/).filter((t) => t.length >= 2) : [];
    const scored = [];
    for (const r of rows) {
      let matchRank = 4;
      let matchKind = 'global';
      if (modelKey && r.model_key === modelKey) {
        matchRank = 1;
        matchKind = 'exact_model';
      } else if (modelKey && r.model_key && r.model_key !== 'generic' && (
        r.model_key.includes(modelKey) ||
        modelKey.includes(r.model_key) ||
        (modelTokens.length >= 2 && modelTokens.filter((t) => r.model_key.includes(t)).length >= 2)
      )) {
        matchRank = 2;
        matchKind = 'similar_model';
      } else if (brandKey && r.brand_key === brandKey) {
        matchRank = 3;
        matchKind = 'brand';
      } else if (!r.anchor_label && Number(r.confirm_count || 0) < 2) {
        // Pure coordinate-only templates from unrelated printer models should NOT leak globally
        continue;
      }
      scored.push({
        id: r.id,
        modelKey: r.model_key,
        brandKey: r.brand_key,
        docType: r.doc_type,
        fieldType: r.field_type,
        anchorLabel: r.anchor_label,
        labelRel: r.label_rel,
        bbox: { x: r.bbox_x, y: r.bbox_y, w: r.bbox_w, h: r.bbox_h },
        valuePattern: r.value_pattern,
        confirmCount: r.confirm_count,
        matchKind,
        matchRank,
        updatedMs: r.updated_ms
      });
    }

    scored.sort((a, b) => (
      a.matchRank - b.matchRank ||
      (a.anchorLabel ? 0 : 1) - (b.anchorLabel ? 0 : 1) ||
      b.confirmCount - a.confirmCount ||
      b.updatedMs - a.updatedMs
    ));

    return {
      modelKey,
      brandKey,
      templates: scored.slice(0, maxRows).map(({ matchRank, updatedMs, ...rest }) => rest)
    };
  }

  exportUserData(login) {
    const cleanLogin = canonicalizeLogin(login);
    if (!cleanLogin) {
      return {
        login: '',
        exportedAt: new Date().toISOString(),
        profile: null,
        geoHistory: [],
        tickets: [],
        logs: []
      };
    }
    const profileRow = this.stmts.selectEngineerByLogin.get(cleanLogin);
    const profile = profileRow ? {
      login: profileRow.login,
      fio: profileRow.fio,
      platform: profileRow.platform,
      appVersion: profileRow.app_version,
      lastSeenMs: profileRow.last_seen_ms,
      lastSeenText: formatRuDateTime(profileRow.last_seen_ms, this.tzOffsetMinutes),
      lastLat: profileRow.last_lat,
      lastLon: profileRow.last_lon,
      lastAccuracy: profileRow.last_accuracy,
      lastAddress: profileRow.last_address,
      lastGeoMs: profileRow.last_geo_ms,
      lastGeoText: formatRuDateTime(profileRow.last_geo_ms, this.tzOffsetMinutes),
      email: profileRow.email,
      department: profileRow.department,
      position: profileRow.position,
      source: profileRow.source
    } : null;

    const geoHistory = this.queryGeoHistory({ login: cleanLogin, limit: 2000 });
    const ticketRows = this.db.prepare(`
      SELECT ticket_id, name, status_name, bucket, deadline_text, is_overdue, service_name, address, updated_ms
      FROM engineer_tickets
      WHERE login = ?
      ORDER BY ticket_id DESC
    `).all(cleanLogin);
    const tickets = ticketRows.map((t) => ({
      ticketId: t.ticket_id,
      name: t.name,
      statusName: t.status_name,
      bucket: t.bucket,
      deadlineText: t.deadline_text,
      isOverdue: Boolean(t.is_overdue),
      serviceName: t.service_name,
      address: t.address,
      updatedMs: t.updated_ms
    }));
    const logs = this.queryLogs({ login: cleanLogin, limit: 2000 });

    return {
      login: cleanLogin,
      exportedAt: new Date().toISOString(),
      profile,
      geoHistory,
      tickets,
      logs
    };
  }

  deleteUserData(login, { scrubProfile = false } = {}) {
    const cleanLogin = canonicalizeLogin(login);
    if (!cleanLogin) {
      return {
        login: '',
        geoDeleted: 0,
        logsDeleted: 0,
        ticketsDeleted: 0,
        ocrExtractionsDeleted: 0,
        profileScrubbed: false
      };
    }
    let geoDeleted = 0;
    let logsDeleted = 0;
    let ticketsDeleted = 0;
    let ocrExtractionsDeleted = 0;
    let profileScrubbed = false;
    this.db.exec('BEGIN');
    try {
      geoDeleted = Number(this.db.prepare('DELETE FROM geo_history WHERE login = ?').run(cleanLogin).changes || 0);
      logsDeleted = Number(this.db.prepare('DELETE FROM diagnostic_logs WHERE login = ?').run(cleanLogin).changes || 0);
      ticketsDeleted = Number(this.stmts.deleteEngineerTickets.run(cleanLogin).changes || 0);
      ocrExtractionsDeleted = Number(this.db.prepare('DELETE FROM ocr_extractions WHERE login = ?').run(cleanLogin).changes || 0);
      if (scrubProfile) {
        const res = this.db.prepare(`
          UPDATE engineers
          SET fio = '', platform = '', app_version = '', last_seen_ms = 0,
              last_lat = NULL, last_lon = NULL, last_accuracy = NULL, last_address = '', last_geo_ms = 0, email = ''
          WHERE login = ?
        `).run(cleanLogin);
        profileScrubbed = Number(res.changes || 0) > 0;
      } else {
        this.db.prepare(`
          UPDATE engineers
          SET last_lat = NULL, last_lon = NULL, last_accuracy = NULL, last_address = '', last_geo_ms = 0
          WHERE login = ?
        `).run(cleanLogin);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return {
      login: cleanLogin,
      geoDeleted,
      logsDeleted,
      ticketsDeleted,
      ocrExtractionsDeleted,
      profileScrubbed
    };
  }
}

const KNOWN_PRINTER_BRANDS = [
  'kyocera', 'hp', 'canon', 'xerox', 'ricoh', 'brother', 'konica', 'minolta',
  'lexmark', 'pantum', 'epson', 'samsung', 'sharp', 'toshiba', 'oki', 'sindoh',
  'katyusha', 'катюша', 'avision', 'develop', 'utax', 'triumph'
];

export function normalizePrinterModelKey(rawModel) {
  const cleaned = String(rawModel || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-z0-9а-я]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  if (!cleaned) return { modelKey: '', brandKey: '' };
  let brandKey = '';
  for (const b of KNOWN_PRINTER_BRANDS) {
    if (cleaned === b || cleaned.startsWith(`${b} `) || cleaned.includes(` ${b} `)) {
      brandKey = b === 'minolta' ? 'konica' : (b === 'катюша' ? 'katyusha' : b);
      break;
    }
  }
  return { modelKey: cleaned, brandKey };
}
