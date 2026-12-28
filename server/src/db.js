import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { canonicalizeLogin } from './auth.js';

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

function computeDayBoundsUtcMs(dateStr, tzOffsetMinutes = 180) {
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
      upsertEngineerTicket: this.db.prepare(`
        INSERT INTO engineer_tickets (
          login, ticket_id, name, status_name, bucket, deadline_text, is_overdue, service_name, address, updated_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(login, ticket_id) DO UPDATE SET
          name = excluded.name,
          status_name = excluded.status_name,
          bucket = excluded.bucket,
          deadline_text = excluded.deadline_text,
          is_overdue = excluded.is_overdue,
          service_name = excluded.service_name,
          address = excluded.address,
          updated_ms = excluded.updated_ms
      `),
      selectAllTickets: this.db.prepare(`
        SELECT login, ticket_id, name, status_name, bucket, deadline_text, is_overdue, service_name, address
        FROM engineer_tickets
        ORDER BY is_overdue DESC, ticket_id DESC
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
    const alterCols = [
      "ALTER TABLE engineers ADD COLUMN intra_user_id INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE engineers ADD COLUMN email TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE engineers ADD COLUMN department TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE engineers ADD COLUMN position TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE engineers ADD COLUMN source TEXT NOT NULL DEFAULT 'telemetry'"
    ];
    for (const sql of alterCols) {
      try {
        this.db.exec(sql);
      } catch {
        // Column already exists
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
          login, ticket_id, name, status_name, bucket, deadline_text, is_overdue, service_name, address, updated_ms
        )
        SELECT ?, ticket_id, name, status_name, bucket, deadline_text, is_overdue, service_name, address, updated_ms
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
    nowMs = Date.now()
  } = {}) {
    const dayMs = 24 * 60 * 60_000;
    const refMs = Number(nowMs) || Date.now();
    const logCutoffMs = refMs - parseRetentionEnv(logRetentionDays, 90) * dayMs;
    const ocrCutoffMs = refMs - parseRetentionEnv(ocrRetentionDays, 90) * dayMs;
    const geoCutoffMs = refMs - parseRetentionEnv(geoRetentionDays, 180) * dayMs;
    const logsDeleted = Number(this.stmts.pruneLogs.run(logCutoffMs).changes || 0);
    const ocrDeleted = Number(this.stmts.pruneOcrExtractions.run(ocrCutoffMs).changes || 0);
    const geoDeleted = Number(this.stmts.pruneGeo.run(geoCutoffMs).changes || 0);
    if (this.dbPath !== ':memory:') {
      try {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // Best-effort WAL checkpoint
      }
    }
    return { logsDeleted, ocrDeleted, geoDeleted };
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
    const existing = this.stmts.selectEngineerByLogin.get(cleanLogin);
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
        if (!cleanLogin) continue;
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

    if (!skipEngineerUpsert && cleanLogin) {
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
    { login, fio = '', platform = '', appVersion = '', tickets = [], timestampMs = Date.now(), skipSeenBump = false },
    { inTransaction = false } = {}
  ) {
    const cleanLogin = canonicalizeLogin(login).slice(0, 120);
    if (!cleanLogin) return 0;
    const nowMs = Number(timestampMs) || Date.now();
    this._upsertEngineer({
      login: cleanLogin,
      fio,
      platform,
      appVersion,
      source: skipSeenBump ? 'intraservice' : 'telemetry',
      nowMs: skipSeenBump ? 0 : nowMs
    });

    const delStmt = this.stmts.deleteEngineerTickets;
    const insStmt = this.stmts.upsertEngineerTicket;
    if (!inTransaction) {
      this.db.exec('BEGIN');
    }
    try {
      delStmt.run(cleanLogin);
      let count = 0;
      for (const t of Array.isArray(tickets) ? tickets.slice(0, 150) : []) {
        const tid = Number(t?.id);
        if (!Number.isFinite(tid) || tid <= 0) continue;
        insStmt.run(
          cleanLogin,
          tid,
          String(t.name || '').slice(0, 200),
          String(t.statusName || '').slice(0, 80),
          String(t.bucket || 'IN_WORK').slice(0, 40),
          String(t.deadlineText || '').slice(0, 40),
          t.isOverdue ? 1 : 0,
          String(t.serviceName || '').slice(0, 100),
          String(t.address || '').slice(0, 200),
          nowMs
        );
        count += 1;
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
    if (excludedLogins && excludedLogins.size > 0) {
      return mapped.filter((e) => !excludedLogins.has(canonicalizeLogin(e.login)));
    }
    return mapped;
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

    const visibleLogins = [];
    const hiddenLogins = [];
    for (const eng of engineers) {
      const cLogin = canonicalizeLogin(eng.login);
      const isSelected = selectedSet.has(cLogin);
      const isHidden = prefs.filterConfigured && !isSelected;
      if (stripHiddenTickets && isHidden) {
        hiddenLogins.push(cLogin);
      } else {
        visibleLogins.push(cLogin);
      }
    }

    const ticketsByLogin = new Map();
    if (visibleLogins.length > 0) {
      const ticketRows = this.db.prepare(`
        SELECT login, ticket_id, name, status_name, bucket, deadline_text, is_overdue, service_name, address
        FROM engineer_tickets
        WHERE login IN (SELECT value FROM json_each(?))
        ORDER BY is_overdue DESC, ticket_id DESC
      `).all(JSON.stringify(visibleLogins));
      for (const row of ticketRows) {
        const cLogin = canonicalizeLogin(row.login);
        if (!ticketsByLogin.has(cLogin)) ticketsByLogin.set(cLogin, []);
        ticketsByLogin.get(cLogin).push({
          id: row.ticket_id,
          name: row.name,
          statusName: row.status_name,
          bucket: row.bucket,
          deadlineText: row.deadline_text,
          isOverdue: Boolean(row.is_overdue),
          serviceName: row.service_name,
          address: row.address
        });
      }
    }

    const countsByLogin = new Map();
    if (hiddenLogins.length > 0) {
      const hiddenRows = this.db.prepare(`
        SELECT login, status_name, bucket, is_overdue
        FROM engineer_tickets
        WHERE login IN (SELECT value FROM json_each(?))
      `).all(JSON.stringify(hiddenLogins));
      const isReqDoc = (bucket, statusName) =>
        bucket === 'REQUIRES_DOCUMENT' || /требуетс.*документ/i.test(String(statusName || ''));
      for (const row of hiddenRows) {
        const cLogin = canonicalizeLogin(row.login);
        let acc = countsByLogin.get(cLogin);
        if (!acc) {
          acc = { inWorkCount: 0, completedCount: 0, overdueCount: 0 };
          countsByLogin.set(cLogin, acc);
        }
        const reqDoc = isReqDoc(row.bucket, row.status_name);
        if (row.bucket === 'IN_WORK' || reqDoc) acc.inWorkCount += 1;
        else if (row.bucket === 'COMPLETED' && !reqDoc) acc.completedCount += 1;
        if (row.is_overdue) acc.overdueCount += 1;
      }
    }

    return engineers.map((eng) => {
      const cLogin = canonicalizeLogin(eng.login);
      const isSelected = selectedSet.has(cLogin);
      const isHidden = prefs.filterConfigured && !isSelected;
      const shouldStrip = Boolean(stripHiddenTickets && isHidden);
      const tickets = shouldStrip ? [] : (ticketsByLogin.get(cLogin) || []);
      let inWorkCount = 0;
      let completedCount = 0;
      let overdueCount = 0;
      if (shouldStrip) {
        const counts = countsByLogin.get(cLogin);
        if (counts) {
          inWorkCount = counts.inWorkCount;
          completedCount = counts.completedCount;
          overdueCount = counts.overdueCount;
        }
      } else {
        const isReqDoc = (t) => t.bucket === 'REQUIRES_DOCUMENT' || /требуетс.*документ/i.test(String(t.statusName || ''));
        inWorkCount = tickets.filter((t) => t.bucket === 'IN_WORK' || isReqDoc(t)).length;
        completedCount = tickets.filter((t) => t.bucket === 'COMPLETED' && !isReqDoc(t)).length;
        overdueCount = tickets.filter((t) => t.isOverdue).length;
      }
      const ageMs = eng.lastSeenMs ? (nowMs - eng.lastSeenMs) : Number.POSITIVE_INFINITY;
      const isOnline = ageMs <= 15 * 60_000;
      return {
        ...eng,
        isOnline,
        online: isOnline,
        inWorkCount,
        completedCount,
        overdueCount,
        isSelected,
        isHidden,
        ticketsStripped: shouldStrip,
        tickets
      };
    });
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
    let filtered = (excludedLogins && excludedLogins.size > 0)
      ? mapped.filter((r) => !excludedLogins.has(canonicalizeLogin(r.login)))
      : mapped;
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
