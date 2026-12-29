import { APP_VERSION, resolveTelemetryBaseUrl, resolveTelemetryKey } from './constants.js';

const SECRET_KEY_RE = /(pass|auth|token|cookie|secret)/i;

function isManagerTelemetryRole(roleOrSession) {
  const role = typeof roleOrSession === 'string' ? roleOrSession : roleOrSession?.role;
  const norm = String(role || '').trim().toLowerCase();
  return norm === 'manager' || norm === 'admin';
}

export function formatDateTimeDdMmYyyyHhMm(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const pad2 = (n) => String(n).padStart(2, '0');
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function sanitizeTelemetryDetails(value, depth = 0) {
  if (value == null || depth > 4) return undefined;
  if (typeof value === 'string') return value.slice(0, 800);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 30).map((item) => sanitizeTelemetryDetails(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(k)) continue;
      const sanitized = sanitizeTelemetryDetails(v, depth + 1);
      if (sanitized !== undefined) out[k] = sanitized;
    }
    return out;
  }
  return String(value).slice(0, 400);
}

function detectClientPlatform() {
  if (typeof navigator === 'undefined') return 'node';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'pwa-ios';
  if (/Android/i.test(ua)) return 'pwa-android';
  return 'pwa-desktop';
}

class TelemetryClientImpl {
  async _postJson(endpointPath, payload, { keepalive = false, timeoutMs = 12000 } = {}) {
    const baseUrl = resolveTelemetryBaseUrl();
    if (!baseUrl || typeof fetch !== 'function') return false;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const headers = { 'Content-Type': 'application/json' };
      const tk = resolveTelemetryKey();
      if (tk) headers['X-Telemetry-Key'] = tk;
      const resp = await fetch(`${baseUrl}${endpointPath}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        keepalive: Boolean(keepalive),
        signal: controller ? controller.signal : undefined
      });
      return Boolean(resp && resp.ok);
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async logEvent({
    eventType = 'EVENT',
    level = 'info',
    login = '',
    fio = '',
    message = '',
    details = null
  } = {}) {
    const baseUrl = resolveTelemetryBaseUrl();
    if (!baseUrl) return false;
    const now = new Date();
    return this._postJson('/api/telemetry/log', {
      eventType: String(eventType || 'EVENT').slice(0, 64),
      level: String(level || 'info').slice(0, 24),
      login: String(login || '').trim().slice(0, 120),
      fio: String(fio || '').trim().slice(0, 160),
      platform: detectClientPlatform(),
      appVersion: APP_VERSION,
      clientTime: formatDateTimeDdMmYyyyHhMm(now),
      timestampMs: now.getTime(),
      userAgent: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 220) : '',
      message: String(message || '').slice(0, 1000),
      details: sanitizeTelemetryDetails(details) || null
    });
  }

  async recordGeo({
    login = '',
    fio = '',
    role = '',
    session = null,
    lat = null,
    lon = null,
    accuracy = null,
    address = '',
    eventType = 'GEO',
    ticketId = null
  } = {}) {
    if (isManagerTelemetryRole(role) || isManagerTelemetryRole(session)) return false;
    const baseUrl = resolveTelemetryBaseUrl();
    if (!baseUrl) return false;
    const latNum = Number(lat);
    const lonNum = Number(lon);
    if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) return false;
    const now = new Date();
    return this._postJson('/api/telemetry/geo', {
      login: String(login || '').trim().slice(0, 120),
      fio: String(fio || '').trim().slice(0, 160),
      lat: latNum,
      lon: lonNum,
      accuracy: Number.isFinite(Number(accuracy)) ? Number(accuracy) : null,
      address: String(address || '').trim().slice(0, 260),
      eventType: String(eventType || 'GEO').slice(0, 64),
      ticketId: ticketId != null ? Number(ticketId) : null,
      platform: detectClientPlatform(),
      appVersion: APP_VERSION,
      clientTime: formatDateTimeDdMmYyyyHhMm(now),
      timestampMs: now.getTime()
    });
  }

  async syncTicketsSnapshot({ login = '', fio = '', role = '', session = null, buckets = null } = {}) {
    if (isManagerTelemetryRole(role) || isManagerTelemetryRole(session)) return false;
    const baseUrl = resolveTelemetryBaseUrl();
    if (!baseUrl || !login || !buckets) return false;
    const compact = [];
    const pickStr = (val, maxLen) => (val == null ? '' : String(val).trim().slice(0, maxLen));
    const collect = (arr, bucketKey) => {
      if (!Array.isArray(arr)) return;
      for (const t of arr.slice(0, 250)) {
        if (!t || !t.id) continue;
        const statusIdNum = Number(t.statusId);
        compact.push({
          id: Number(t.id),
          name: pickStr(t.name, 160),
          statusName: pickStr(t.statusName, 80),
          statusId: t.statusId != null && Number.isFinite(statusIdNum) ? statusIdNum : null,
          bucket: bucketKey,
          deadlineText: pickStr(t.deadlineText, 40),
          deadlineAt: pickStr(t.deadlineAt || t.deadlineRaw || t.Deadline || t.deadlineText, 48),
          createdAt: pickStr(t.createdAt || t.createdRaw || t.Created || t.createdText, 48),
          changedAt: pickStr(t.changedAt || t.changedRaw || t.Changed || t.changedText, 48),
          closedAt: pickStr(t.closedAt || t.closedRaw || t.Closed || t.closedText, 48),
          isOverdue: Boolean(t.isOverdue),
          isCompleted: Boolean(t.isCompleted ?? (bucketKey === 'COMPLETED' || t.hasHadRepairedStatus)),
          isClosed: Boolean(t.isClosed ?? (bucketKey === 'CLOSED')),
          isRejected: Boolean(t.isRejected ?? (bucketKey === 'REJECTED')),
          serviceName: pickStr(t.serviceName, 100),
          customerName: pickStr(t.customerName || t.clientName || t.creatorName, 160),
          address: pickStr(t.address, 200)
        });
      }
    };
    collect(buckets.IN_WORK, 'IN_WORK');
    collect(buckets.COMPLETED, 'COMPLETED');
    collect(buckets.REQUIRES_DOCUMENT, 'REQUIRES_DOCUMENT');
    collect(buckets.CLOSED, 'CLOSED');
    collect(buckets.REJECTED, 'REJECTED');
    return this._postJson('/api/telemetry/tickets', {
      login: String(login || '').trim().slice(0, 120),
      fio: String(fio || '').trim().slice(0, 160),
      platform: detectClientPlatform(),
      appVersion: APP_VERSION,
      timestampMs: Date.now(),
      tickets: compact
    }, { keepalive: false });
  }

  async fetchOcrTemplates({ printerModel = '', docType = '' } = {}) {
    const baseUrl = resolveTelemetryBaseUrl();
    if (!baseUrl || typeof fetch !== 'function') return [];
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
    try {
      const qs = new URLSearchParams();
      if (printerModel) qs.set('model', String(printerModel).trim().slice(0, 160));
      if (docType) qs.set('docType', String(docType).trim().toUpperCase());
      qs.set('limit', '60');
      const headers = {};
      const tk = resolveTelemetryKey();
      if (tk) headers['X-Telemetry-Key'] = tk;
      const resp = await fetch(`${baseUrl}/api/ocr/templates?${qs.toString()}`, {
        method: 'GET',
        headers,
        signal: controller ? controller.signal : undefined
      });
      if (!resp || !resp.ok) return [];
      const data = await resp.json();
      return Array.isArray(data?.templates) ? data.templates : [];
    } catch {
      return [];
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async learnOcrLayouts({ login = '', ticketId = null, printerModel = '', items = [] } = {}) {
    const baseUrl = resolveTelemetryBaseUrl();
    if (!baseUrl || !Array.isArray(items) || items.length === 0) return false;
    return this._postJson('/api/ocr/learn', {
      login: String(login || '').trim().slice(0, 120),
      ticketId: ticketId != null ? Number(ticketId) : null,
      printerModel: String(printerModel || '').trim().slice(0, 160),
      platform: detectClientPlatform(),
      appVersion: APP_VERSION,
      items: items.slice(0, 24)
    });
  }
}

export const TelemetryClient = new TelemetryClientImpl();
