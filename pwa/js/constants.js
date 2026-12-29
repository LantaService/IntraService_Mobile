export const FIXED_BASE_URL = 'https://intra.lantaservice.com';
export const SERVER_HOST_DISPLAY = 'intra.lantaservice.com';
export const SERVER_GATEWAY_BASE_URL = 'https://intraservice-mobile.lantaservice.ru';
export const APP_VERSION = '2.17.0';
export const APP_BUILD = 58;

export function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, status: resp.status, data };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const LS_PORTAL_BASE_URL = 'intra_pwa_portal_base_url';
const LS_TELEMETRY_KEY = 'intra_pwa_telemetry_key';

function isLocalDevHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

export function isTrustedPortalHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  if (!h) return false;
  if (isLocalDevHostname(h)) return true;
  if (h === 'intraservice-mobile.lantaservice.ru') return true;
  if (h === 'lantaservice.ru' || h.endsWith('.lantaservice.ru')) return true;
  if (h === 'lantaservice.com' || h.endsWith('.lantaservice.com')) return true;
  return false;
}

export function isTrustedPortalUrl(rawUrl) {
  const normalized = normalizePortalBaseUrl(rawUrl);
  if (!normalized) return false;
  try {
    const u = new URL(normalized);
    if (u.protocol !== 'https:') return false;
    return isTrustedPortalHostname(u.hostname);
  } catch {
    return false;
  }
}

export function normalizePortalBaseUrl(rawUrl) {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean) && !/^https?:\/\//i.test(clean)) {
    return '';
  }
  const candidate = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  try {
    const u = new URL(candidate);
    if (u.protocol === 'http:' && !isLocalDevHostname(u.hostname)) {
      return '';
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return '';
    }
    if (!u.hostname) return '';
    return candidate.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function bootstrapPortalUrlFromQuery() {
  if (typeof window === 'undefined' || !window.location) return;
  try {
    const params = new URLSearchParams(window.location.search || '');
    const vps = params.get('vps');
    const hasTk = params.has('tk');
    let changed = false;
    if (vps != null) {
      if (isTrustedPortalUrl(vps)) {
        savePortalBaseUrl(normalizePortalBaseUrl(vps));
      }
      params.delete('vps');
      changed = true;
    }
    if (hasTk) {
      // Security (P0-014): never read or persist ?tk= from URL query string
      params.delete('tk');
      changed = true;
    }
    if (changed && window.history?.replaceState) {
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {
    // Ignore storage/history errors
  }
}

export function savePortalBaseUrl(rawUrl) {
  const normalized = normalizePortalBaseUrl(rawUrl);
  try {
    if (typeof localStorage !== 'undefined') {
      if (normalized) {
        localStorage.setItem(LS_PORTAL_BASE_URL, normalized);
      } else {
        localStorage.removeItem(LS_PORTAL_BASE_URL);
      }
    }
  } catch {
    // Ignore
  }
  return normalized;
}

export function saveTelemetryKey(key) {
  const clean = String(key || '').trim();
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean) {
        localStorage.setItem(LS_TELEMETRY_KEY, clean);
      } else {
        localStorage.removeItem(LS_TELEMETRY_KEY);
      }
    }
  } catch {
    // Ignore
  }
  return clean;
}

export function resolveTelemetryKey() {
  try {
    if (typeof localStorage !== 'undefined') {
      return String(localStorage.getItem(LS_TELEMETRY_KEY) || '').trim();
    }
  } catch {
    // Ignore
  }
  return '';
}

function resolveSameOriginGateway() {
  if (typeof window !== 'undefined' && window.location) {
    const host = String(window.location.hostname || '').toLowerCase();
    if (host && host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.github.io')) {
      return String(window.location.origin || '').replace(/\/+$/, '');
    }
  }
  return '';
}

export function resolvePortalBaseUrl() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = normalizePortalBaseUrl(localStorage.getItem(LS_PORTAL_BASE_URL));
      if (saved) return saved;
    }
  } catch {
    // Ignore
  }
  const sameOrigin = resolveSameOriginGateway();
  if (sameOrigin) return sameOrigin;
  const configured = normalizePortalBaseUrl(SERVER_GATEWAY_BASE_URL);
  if (configured) return configured;
  return '';
}

export function resolveIntraBaseUrl() {
  const sameOrigin = resolveSameOriginGateway();
  if (sameOrigin) return `${sameOrigin}/intra-api`;
  const configured = normalizePortalBaseUrl(SERVER_GATEWAY_BASE_URL);
  if (configured) return `${configured}/intra-api`;
  return FIXED_BASE_URL;
}

export function resolveTelemetryBaseUrl() {
  return resolvePortalBaseUrl();
}

export const ALLOWED_LIST_STATUS_NAMES = [
  'доведена до сп',
  'направлен си',
  'в работе',
  'эскалация исполнителю'
];

export const DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES = [
  'доведена до сп',
  'направлен си',
  'в работе',
  'эскалация исполнителю',
  'требуется документ',
  'требуются документы'
];

export const REPAIRED_STATUS_NAME = 'Починил';
export const REPAIRED_STATUS_KEYWORD = 'починил';
export const SPV_STATUS_NAME = 'Сервис печати восстановлен';
export const SPV_STATUS_SHORT = 'СПВ';
export const LOCK_DURATION_MS = 5 * 60 * 1000;
export const AUTO_REFRESH_INTERVAL_MS = 60 * 1000;
export const MAX_APP_COMPLETED_REPAIRED = 300;
export const MAX_GEO_CACHE_ENTRIES = 80;

export const PHOTO_DOC_TYPES = {
  AVR: {
    key: 'AVR',
    shortTitle: 'АВР',
    fullTitle: 'Акт выполненных работ',
    description: 'Обязательно. Счётчик копий на бланке определяется автоматически',
    filePrefix: 'AVR',
    isRequired: true,
    captureButtonLabel: 'Снять АВР'
  },
  TEST_LIST: {
    key: 'TEST_LIST',
    shortTitle: 'Тест-лист',
    fullTitle: 'Тест-лист печати',
    description: 'Обязательно. Подтверждение качества печати после работ',
    filePrefix: 'TestList',
    isRequired: true,
    captureButtonLabel: 'Снять ТЛ'
  },
  CONFIG_LIST: {
    key: 'CONFIG_LIST',
    shortTitle: 'Лист конфигурации',
    fullTitle: 'Лист конфигурации',
    description: 'При необходимости. Сетевые и системные параметры устройства',
    filePrefix: 'ConfigList',
    isRequired: false,
    captureButtonLabel: 'Снять ЛК'
  }
};
