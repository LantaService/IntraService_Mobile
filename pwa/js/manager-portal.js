import { APP_VERSION, esc, fetchJsonWithTimeout, normalizePortalBaseUrl } from './constants.js';
import { headerWaveRibbonSvg, svgIcon } from './icons.js';

export function isManagerRole(session) {
  const role = String(session?.role || '').toLowerCase();
  return role === 'manager' || role === 'admin';
}

export function isAdminRole(session) {
  return String(session?.role || '').toLowerCase() === 'admin';
}

export function shouldOpenManagerPortal(session) {
  if (!session) return false;
  const role = String(session.role || '').toLowerCase();
  if (role === 'manager' || role === 'admin') {
    return session.workspaceMode !== 'engineer';
  }
  return false;
}

export function hasValidCoords(lat, lon) {
  if (lat == null || lon == null || lat === '' || lon === '') return false;
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
  if (Math.abs(la) < 0.0001 && Math.abs(lo) < 0.0001) return false;
  return la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

export function shortSurnameLabel(fio, login) {
  const clean = String(fio || '').trim();
  if (!clean) return String(login || 'Инженер').slice(0, 14);
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
  }
  return parts[0].slice(0, 16);
}

export function isExcludedEngineerIdentity(item) {
  if (!item) return false;
  const rawLogin = typeof item === 'string'
    ? item
    : [item.login, item.username, item.engineerLogin, item.email].filter(Boolean).join(' ');
  const normLogin = String(rawLogin || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
  if (normLogin && normLogin.includes('stasyuk')) return true;

  const rawFio = typeof item === 'string'
    ? item
    : [item.fio, item.displayName, item.name, item.engineerFio].filter(Boolean).join(' ');
  const normFio = String(rawFio || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[.,;:!?()[\]{}"'`_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normFio) return false;
  if (normFio.includes('stasyuk')) return true;
  if (!normFio.includes('стасюк')) return false;
  const words = normFio.split(' ').filter(Boolean);
  return words.some((w) => w === 'павел' || w.startsWith('павл') || w === 'п');
}

function filterExcludedEngineers(list = []) {
  return (Array.isArray(list) ? list : []).filter((item) => item && !isExcludedEngineerIdentity(item));
}

function sanitizeStatsPayload(data) {
  if (!data || typeof data !== 'object') return data;
  const rawEngineers = Array.isArray(data.engineers) ? data.engineers : [];
  const cleanEngineers = filterExcludedEngineers(rawEngineers);
  const rawTickets = Array.isArray(data.tickets) ? data.tickets : [];
  const cleanTickets = rawTickets.filter((t) => t && !isExcludedEngineerIdentity({
    fio: t.engineerFio || '',
    login: t.engineerLogin || ''
  }));
  const changed = cleanEngineers.length !== rawEngineers.length || cleanTickets.length !== rawTickets.length;
  if (!changed) return data;
  const summary = cleanEngineers.reduce((acc, row) => ({
    engineerCount: acc.engineerCount + 1,
    totalCount: acc.totalCount + (Number(row.totalCount) || 0),
    inProgressCount: acc.inProgressCount + (Number(row.inProgressCount) || 0),
    completedCount: acc.completedCount + (Number(row.completedCount) || 0),
    overdueCount: acc.overdueCount + (Number(row.overdueCount) || 0)
  }), {
    engineerCount: 0,
    totalCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    overdueCount: 0
  });
  return {
    ...data,
    engineers: cleanEngineers,
    tickets: cleanTickets,
    summary
  };
}

function sanitizeExportLogins(logins = []) {
  const seen = new Set();
  const out = [];
  for (const raw of (Array.isArray(logins) ? logins : [])) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    if (isExcludedEngineerIdentity({ login: clean })) continue;
    const canon = clean.toLowerCase();
    if (seen.has(canon)) continue;
    seen.add(canon);
    out.push(clean);
  }
  return out;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function toLocalIsoDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatIsoToRuDate(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate || '');
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export function shiftIsoDateDays(isoDate, deltaDays) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0)
    : new Date();
  base.setDate(base.getDate() + (Number(deltaDays) || 0));
  return toLocalIsoDate(base);
}

export function getStatsDateRangeForPreset(preset, now = new Date()) {
  const today = toLocalIsoDate(now);
  switch (String(preset || 'today').toLowerCase()) {
    case 'yesterday': {
      const y = shiftIsoDateDays(today, -1);
      return { from: y, to: y, label: 'Вчера' };
    }
    case 'yesterday_today':
    case '2d':
      return { from: shiftIsoDateDays(today, -1), to: today, label: 'Вчера и Сегодня' };
    case '7d':
      return { from: shiftIsoDateDays(today, -6), to: today, label: '7 дней' };
    case '30d':
      return { from: shiftIsoDateDays(today, -29), to: today, label: '30 дней' };
    case 'month': {
      const d = now instanceof Date ? now : new Date(now);
      const pad = (n) => String(n).padStart(2, '0');
      const monthStart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
      return { from: monthStart, to: today, label: 'Текущий месяц' };
    }
    case 'today':
    default:
      return { from: today, to: today, label: 'Сегодня' };
  }
}

export function buildManagerStatsQueryParams({
  preset = 'today',
  day = '',
  from = '',
  to = '',
  scope = 'all',
  login = '',
  engineerId = '',
  includeTickets = false,
  tzOffsetMinutes = null
} = {}) {
  const qs = new URLSearchParams();
  const normPreset = String(preset || '').trim().toLowerCase();
  if (normPreset === 'day' && day) {
    qs.set('day', String(day).trim());
  } else if (normPreset === 'custom' && from && to) {
    qs.set('from', String(from).trim());
    qs.set('to', String(to).trim());
  } else if (normPreset && normPreset !== 'day' && normPreset !== 'custom') {
    qs.set('preset', normPreset);
  } else if (day) {
    qs.set('day', String(day).trim());
  } else if (from && to) {
    qs.set('from', String(from).trim());
    qs.set('to', String(to).trim());
  } else {
    qs.set('preset', 'today');
  }

  const normScope = String(scope || '').trim().toLowerCase();
  if (normScope === 'mine' || normScope === 'all' || normScope === 'hidden') {
    qs.set('scope', normScope);
  }
  if (login) qs.set('login', String(login).trim());
  if (engineerId != null && String(engineerId).trim() !== '') {
    qs.set('engineerId', String(engineerId).trim());
  }
  if (includeTickets) qs.set('includeTickets', '1');
  const tz = tzOffsetMinutes != null && Number.isFinite(Number(tzOffsetMinutes))
    ? Number(tzOffsetMinutes)
    : -new Date().getTimezoneOffset();
  qs.set('tzOffsetMinutes', String(tz));
  return qs;
}

export function computeFallbackStatsFromLive(engineers = [], {
  scope = 'all',
  selectedSet = new Set(),
  login = '',
  period = {}
} = {}) {
  const normScope = String(scope || 'all').toLowerCase();
  const normLogin = String(login || '').trim().toLowerCase();
  const scoped = filterExcludedEngineers(engineers).filter((e) => {
    const canon = String(e?.login || '').toLowerCase();
    if (normLogin) return canon === normLogin;
    if (normScope === 'mine') return selectedSet.has(canon);
    if (normScope === 'hidden') return !selectedSet.has(canon);
    return true;
  });

  const mappedEngineers = scoped.map((e) => {
    const inProgress = Number(e.inWorkCount) || 0;
    const completed = Number(e.completedCount) || 0;
    const overdue = Number(e.overdueCount) || 0;
    const total = Number(e.totalCount ?? (inProgress + completed)) || 0;
    return {
      login: e.login,
      fio: e.fio || e.login,
      department: e.department || '',
      position: e.position || '',
      online: Boolean(e.online ?? e.isOnline),
      totalCount: total,
      inProgressCount: inProgress,
      completedCount: completed,
      overdueCount: overdue
    };
  }).sort((a, b) => (b.overdueCount - a.overdueCount) || (b.inProgressCount - a.inProgressCount) || String(a.fio).localeCompare(String(b.fio), 'ru'));

  const summary = mappedEngineers.reduce((acc, row) => ({
    engineerCount: acc.engineerCount + 1,
    totalCount: acc.totalCount + row.totalCount,
    inProgressCount: acc.inProgressCount + row.inProgressCount,
    completedCount: acc.completedCount + row.completedCount,
    overdueCount: acc.overdueCount + row.overdueCount
  }), {
    engineerCount: 0,
    totalCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    overdueCount: 0
  });

  const tickets = [];
  if (normLogin) {
    for (const e of scoped) {
      for (const t of (Array.isArray(e.tickets) ? e.tickets : [])) {
        tickets.push({
          ...t,
          engineerLogin: e.login,
          engineerFio: e.fio || e.login
        });
      }
    }
  }

  return {
    ok: true,
    isFallback: true,
    period,
    scope: normScope,
    summary,
    engineers: mappedEngineers,
    tickets
  };
}

export const ManagerApiClient = {
  async checkConfig(baseUrl) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) throw new Error('Укажите адрес сервера VPS');
    const res = await fetchJsonWithTimeout(`${base}/api/app-config`, { method: 'GET' }, 7000);
    if (!res.ok || !res.data?.ok) {
      throw new Error(res.data?.error || `Сервер ответил кодом ${res.status}`);
    }
    return res.data;
  },

  async appAuth(baseUrl, login, password) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) return null;
    const res = await fetchJsonWithTimeout(
      `${base}/api/app-auth`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: String(login || '').trim(), password: String(password || '') })
      },
      9000
    );
    if (res.status === 401 || res.status === 403) {
      const err = new Error(res.data?.error || 'Неверный логин или пароль');
      err.status = res.status;
      err.isAuthRejected = true;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
      err.status = res.status;
      throw err;
    }
    return res.data;
  },

  async fetchLive(baseUrl, token) {
    const base = normalizePortalBaseUrl(baseUrl);
    const res = await fetchJsonWithTimeout(
      `${base}/api/manager/live`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` }
      },
      15000
    );
    if (res.status === 401) {
      const err = new Error('Сессия менеджера истекла');
      err.status = 401;
      throw err;
    }
    if (!res.ok) throw new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
    return {
      engineers: filterExcludedEngineers(res.data?.engineers),
      managerPrefs: res.data?.managerPrefs || { filterConfigured: false, selectedLogins: [] },
      directoryMeta: res.data?.directoryMeta || null
    };
  },

  async fetchStats(baseUrl, token, params = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    const qs = buildManagerStatsQueryParams(params);
    const res = await fetchJsonWithTimeout(
      `${base}/api/manager/stats?${qs.toString()}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` }
      },
      15000
    );
    if (res.status === 401) {
      const err = new Error('Сессия менеджера истекла');
      err.status = 401;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
      err.status = res.status;
      throw err;
    }
    return sanitizeStatsPayload(res.data);
  },

  async savePreferences(baseUrl, token, payload) {
    const base = normalizePortalBaseUrl(baseUrl);
    const res = await fetchJsonWithTimeout(
      `${base}/api/manager/preferences`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload || {})
      },
      12000
    );
    if (res.status === 401) {
      const err = new Error('Сессия менеджера истекла');
      err.status = 401;
      throw err;
    }
    if (!res.ok) throw new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
    return res.data?.managerPrefs || { filterConfigured: false, selectedLogins: [] };
  },

  async syncDirectory(baseUrl, token) {
    const base = normalizePortalBaseUrl(baseUrl);
    const res = await fetchJsonWithTimeout(
      `${base}/api/manager/sync-directory`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: '{}'
      },
      25000
    );
    if (res.status === 401) {
      const err = new Error('Сессия менеджера истекла');
      err.status = 401;
      throw err;
    }
    if (!res.ok) throw new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
    return res.data || { ok: false };
  },

  async fetchGeoHistory(baseUrl, token, { login = '', search = '', date = '', scope = '', limit = 500 } = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    const qs = new URLSearchParams();
    if (login) qs.set('login', login);
    if (search) qs.set('search', search);
    if (date) qs.set('date', date);
    if (scope) qs.set('scope', String(scope).toLowerCase());
    qs.set('limit', String(limit));
    const res = await fetchJsonWithTimeout(
      `${base}/api/manager/geo-history?${qs.toString()}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` }
      },
      14000
    );
    if (res.status === 401) {
      const err = new Error('Сессия менеджера истекла');
      err.status = 401;
      throw err;
    }
    if (!res.ok) throw new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
    return filterExcludedEngineers(res.data.items || []);
  },

  _buildExportQuery(params = {}) {
    const {
      preset = 'today',
      day = '',
      from = '',
      to = '',
      scope = 'all',
      login = '',
      logins = [],
      groupBy = '',
      tzOffsetMinutes = null
    } = params || {};
    const safeLogin = isExcludedEngineerIdentity({ login }) ? '' : String(login || '').trim();
    const cleanLogins = sanitizeExportLogins(logins);
    const effectiveScope = cleanLogins.length > 0 ? 'all' : scope;
    const qs = buildManagerStatsQueryParams({
      preset,
      day,
      from,
      to,
      scope: effectiveScope,
      login: safeLogin,
      tzOffsetMinutes
    });
    if (cleanLogins.length > 0) {
      qs.set('logins', cleanLogins.join(','));
    }
    if (groupBy) {
      const normGroup = String(groupBy).trim().toLowerCase();
      qs.set('groupBy', normGroup === 'partner' ? 'partner' : 'department');
    }
    return qs;
  },

  buildExportStatsXlsxUrl(baseUrl, params = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) return '';
    const qs = this._buildExportQuery(params);
    return `${base}/api/manager/export/stats.xlsx?${qs.toString()}`;
  },

  buildExportPivotXlsxUrl(baseUrl, params = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) return '';
    const qs = this._buildExportQuery({
      ...params,
      groupBy: params?.groupBy || 'department'
    });
    return `${base}/api/manager/export/pivot.xlsx?${qs.toString()}`;
  },

  buildExportRoutesDataUrl(baseUrl, params = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) return '';
    const qs = this._buildExportQuery(params);
    return `${base}/api/manager/export/routes-data?${qs.toString()}`;
  },

  buildExportMapReportHtmlUrl(baseUrl, params = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) return '';
    const qs = this._buildExportQuery(params);
    return `${base}/api/manager/export/map-report.html?${qs.toString()}`;
  },

  async downloadExportBlob(url, token, { timeoutMs = 25000 } = {}) {
    if (!url) throw new Error('Не настроен адрес сервера для выгрузки');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: controller ? controller.signal : undefined
      });
      if (resp.status === 401) {
        const err = new Error('Сессия менеджера истекла');
        err.status = 401;
        throw err;
      }
      if (!resp.ok) {
        let msg = `Не удалось выполнить выгрузку (код ${resp.status})`;
        try {
          const errJson = await resp.json();
          if (errJson?.error) msg = errJson.error;
        } catch {}
        const err = new Error(msg);
        err.status = resp.status;
        throw err;
      }
      const disp = String(resp.headers?.get?.('content-disposition') || '');
      let filename = '';
      const utfMatch = disp.match(/filename\*=UTF-8''([^;]+)/i);
      if (utfMatch) {
        try { filename = decodeURIComponent(utfMatch[1].trim()); } catch {}
      }
      if (!filename) {
        const basicMatch = disp.match(/filename="?([^";]+)"?/i);
        if (basicMatch) filename = basicMatch[1].trim();
      }
      const blob = await resp.blob();
      return {
        blob,
        filename,
        contentType: resp.headers?.get?.('content-type') || ''
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  async fetchExportRoutesData(baseUrl, token, params = {}) {
    const url = this.buildExportRoutesDataUrl(baseUrl, params);
    if (!url) throw new Error('Не настроен адрес сервера VPS');
    const res = await fetchJsonWithTimeout(
      url,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` }
      },
      25000
    );
    if (res.status === 401) {
      const err = new Error('Сессия менеджера истекла');
      err.status = 401;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
      err.status = res.status;
      throw err;
    }
    const raw = res.data || {};
    const sourceRoutes = Array.isArray(raw.routes) && raw.routes.length > 0
      ? raw.routes
      : (Array.isArray(raw.engineers) ? raw.engineers : []);
    const routes = filterExcludedEngineers(sourceRoutes);
    const stats = sanitizeStatsPayload(raw.stats || { engineers: routes, summary: raw.summary });
    const summary = raw.summary ? {
      ...raw.summary,
      ...(stats?.summary || {}),
      engineerCount: routes.length,
      totalPoints: routes.reduce((acc, r) => acc + (Number(r.pointCount ?? (Array.isArray(r.points) ? r.points.length : 0)) || 0), 0),
      totalDistanceKm: Number(routes.reduce((acc, r) => acc + (Number(r.distanceKm) || 0), 0).toFixed(2))
    } : (stats?.summary || null);
    return {
      ...raw,
      period: raw.period || null,
      summary,
      routes,
      engineers: routes,
      stats
    };
  },

  async fetchAdminLogs(baseUrl, token, { login = '', search = '', level = '', date = '', limit = 500 } = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    const qs = new URLSearchParams();
    if (login) qs.set('login', login);
    if (search) qs.set('search', search);
    if (level) qs.set('level', level);
    if (date) qs.set('date', date);
    qs.set('limit', String(limit));
    const res = await fetchJsonWithTimeout(
      `${base}/api/admin/logs?${qs.toString()}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` }
      },
      14000
    );
    if (res.status === 401) {
      const err = new Error('Сессия истекла');
      err.status = 401;
      throw err;
    }
    if (res.status === 403) {
      throw new Error('Доступ к скрытым логам разрешён только администратору');
    }
    if (!res.ok) throw new Error(res.data?.error || `Ошибка сервера (код ${res.status})`);
    return filterExcludedEngineers(res.data.items || []);
  },

  async downloadAdminLogsCsv(baseUrl, token, { login = '', search = '', level = '', date = '', limit = 500 } = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    const qs = new URLSearchParams();
    if (login) qs.set('login', login);
    if (search) qs.set('search', search);
    if (level) qs.set('level', level);
    if (date) qs.set('date', date);
    qs.set('limit', String(limit));
    const resp = await fetch(`${base}/api/admin/logs.csv?${qs.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!resp.ok) throw new Error(`Не удалось скачать CSV-файл (код ${resp.status})`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'intraservice-logs.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
};

function todayRuDate() {
  return formatIsoToRuDate(toLocalIsoDate(new Date()));
}

function yesterdayRuDate() {
  return formatIsoToRuDate(shiftIsoDateDays(toLocalIsoDate(new Date()), -1));
}

function getLeafletTileConfig(mapStyle) {
  if (mapStyle === 'yandex') {
    return {
      crs: window.L?.CRS?.EPSG3395,
      url: 'https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=2&lang=ru_RU',
      attribution: '&copy; Яндекс Карты'
    };
  }
  if (mapStyle === 'carto') {
    return {
      crs: window.L?.CRS?.EPSG3857,
      url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    };
  }
  return {
    crs: window.L?.CRS?.EPSG3857,
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors'
  };
}

function mountTileLayerWithCartoFallback(L, map, cfg) {
  const opts = { maxZoom: 19, attribution: cfg.attribution };
  if (cfg.subdomains) opts.subdomains = cfg.subdomains;
  const layer = L.tileLayer(cfg.url, opts).addTo(map);
  let errCount = 0;
  let switched = false;
  layer.on('tileerror', () => {
    errCount += 1;
    if (!switched && errCount >= 4) {
      switched = true;
      try { map.removeLayer(layer); } catch {}
      if (map.options.crs !== L.CRS.EPSG3857) {
        map.options.crs = L.CRS.EPSG3857;
      }
      const cartoCfg = getLeafletTileConfig('carto');
      L.tileLayer(cartoCfg.url, {
        maxZoom: 19,
        subdomains: cartoCfg.subdomains,
        attribution: cartoCfg.attribution
      }).addTo(map);
      try { map.invalidateSize(); } catch {}
    }
  });
  return layer;
}

export class ManagerPortalController {
  constructor({ onRequestRender, onLogout, onUnauthorized, onSwitchToEngineer, onOpenSettings, onToast, onNavigationStep }) {
    this.onRequestRender = onRequestRender;
    this.onLogout = onLogout;
    this.onUnauthorized = onUnauthorized;
    this.onSwitchToEngineer = onSwitchToEngineer;
    this.onOpenSettings = onOpenSettings;
    this.onToast = onToast;
    this.onNavigationStep = onNavigationStep;

    this.mapStyle = 'yandex'; // yandex | osm
    this._resetPortalState();

    this._liveMap = null;
    this._liveMapStyle = null;
    this._liveLayerGroup = null;
    this._liveMarkersByLogin = new Map();
    this._hasInitialLiveFit = false;
    this._lastSelectedMapLogin = '';

    this._historyMap = null;
    this._historyMapStyle = null;
    this._historyLayerGroup = null;
    this._historyMarkers = [];
    this._lastHistoryDataSig = '';

    this._pollTimer = null;
    this._sliderRafId = null;
    this._mounted = false;
  }

  _resetPortalState() {
    const todayIso = toLocalIsoDate(new Date());
    this.session = null;
    this.tab = 'ENGINEERS'; // ENGINEERS | MAP | STATS | GEO_HISTORY | ADMIN_LOGS
    this.tabBackStack = [];
    this.engineersFiltersOpen = false;
    this.historyMapCollapsed = false;
    this.historyFiltersOpen = false;
    this.filterChip = 'ALL'; // ALL | ONLINE | OVERDUE | OFFLINE
    this.liveSearch = '';
    this.selectedEngineerLogin = '';
    this.mapSelectedLogin = '';
    this.engDrawerPeriod = 'today'; // today | 7d | 30d
    this.engDrawerStats = null;
    this.engDrawerStatsLoading = false;

    this.engineers = [];
    this.managerPrefs = { filterConfigured: false, selectedLogins: [] };
    this.directoryMeta = null;
    this.teamScope = 'AUTO'; // AUTO | MINE | HIDDEN | ALL
    this.selectMode = false;
    this.draftSelectedSet = new Set();
    this.savingPrefs = false;
    this.syncingDirectory = false;
    this.loading = false;
    this.error = null;
    this.lastUpdated = '';

    this.statsPreset = 'today'; // today | yesterday | yesterday_today | 7d | 30d | day | custom
    this.statsDay = todayIso;
    this.statsFrom = shiftIsoDateDays(todayIso, -6);
    this.statsTo = todayIso;
    this.statsSearch = '';
    this.statsFiltersOpen = false;
    this.statsSummaryOpen = false;
    this.statsData = null;
    this.statsLoading = false;
    this.statsError = null;
    this.statsIsFallback = false;
    this.selectedStatsEngineerLogin = '';
    this.statsEngineerDetail = null;
    this.statsEngineerLoading = false;

    this.geoHistory = [];
    this.geoFilterLogin = '';
    this.geoFilterDate = '';
    this.geoFilterSearch = '';
    this.geoPlayIndex = 0;
    this.geoLoading = false;

    this.logs = [];
    this.logFilterLogin = '';
    this.logFilterLevel = '';
    this.logFilterDate = '';
    this.logFilterSearch = '';
    this.logsLoading = false;
    this.expandedLogId = null;

    this.exportModal = {
      open: false,
      tab: 'STATS_XLSX', // STATS_XLSX | PIVOT_XLSX | MAP_ROUTES
      search: '',
      selectedLogins: new Set(),
      groupBy: 'department', // department | partner
      mapFormat: 'png', // png | html
      preset: 'today',
      day: todayIso,
      from: shiftIsoDateDays(todayIso, -6),
      to: todayIso,
      busy: false,
      busyAction: '',
      statusText: '',
      errorText: '',
      desktopShareUrl: '',
      desktopShareLabel: ''
    };
  }

  setSession(session) {
    this.session = session || null;
  }

  activate(session) {
    this.session = session;
    if (!isAdminRole(session) && this.tab === 'ADMIN_LOGS') {
      this.tab = 'ENGINEERS';
    }
    this._mounted = true;
    const fioEl = document.getElementById('mgr-header-fio-slot');
    const needSwitchBtn = isManagerRole(session) && !document.getElementById('mgr-switch-eng-btn');
    const needAdminBtn = isAdminRole(session) && !document.getElementById('mgr-admin-logs-btn');
    if (fioEl && (needSwitchBtn || needAdminBtn)) {
      this._destroyMaps();
      this.onRequestRender?.();
    } else if (fioEl) {
      fioEl.textContent = session?.displayName || session?.login || '';
    }
    this.startPolling();
    this.refreshCurrentTab();
  }

  destroy() {
    this._mounted = false;
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    if (this._sliderRafId != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._sliderRafId);
      this._sliderRafId = null;
    }
    this._destroyMaps();
    this._resetPortalState();
  }

  switchTab(nextTab, { recordHistory = true, skipRefresh = false } = {}) {
    if (!nextTab) return false;
    if (nextTab === 'ADMIN_LOGS' && !isAdminRole(this.session)) return false;
    if (this.tab === nextTab) return false;
    if (recordHistory && this.tab) {
      if (this.tabBackStack[this.tabBackStack.length - 1] !== this.tab) {
        this.tabBackStack.push(this.tab);
        if (this.tabBackStack.length > 20) this.tabBackStack.shift();
      }
    }
    this._destroyMaps();
    this.tab = nextTab;
    this.onNavigationStep?.();
    this.onRequestRender?.();
    if (!skipRefresh) {
      this.refreshCurrentTab();
    }
    return true;
  }

  popBackStep() {
    if (this.exportModal?.open) {
      this.closeExportModal();
      return true;
    }
    if (this.selectMode) {
      this.selectMode = false;
      this._notifyUiUpdate();
      return true;
    }
    if (this.tab === 'STATS' && this.selectedStatsEngineerLogin) {
      this.selectedStatsEngineerLogin = '';
      this.statsEngineerDetail = null;
      this.onRequestRender?.();
      return true;
    }
    if (this.tab === 'ENGINEERS' && this.selectedEngineerLogin) {
      this.selectedEngineerLogin = '';
      this.engDrawerStats = null;
      this.onRequestRender?.();
      return true;
    }
    if (this.tab === 'MAP' && this.mapSelectedLogin) {
      this.mapSelectedLogin = '';
      this._notifyUiUpdate();
      return true;
    }
    while (this.tabBackStack.length > 0) {
      const prevTab = this.tabBackStack.pop();
      if (!prevTab || prevTab === this.tab) continue;
      if (prevTab === 'ADMIN_LOGS' && !isAdminRole(this.session)) continue;
      this.switchTab(prevTab, { recordHistory: false });
      return true;
    }
    return false;
  }

  focusActiveSearch() {
    if (this.tab === 'ENGINEERS' || this.tab === 'MAP') {
      const inp = document.getElementById('mgr-live-search');
      if (inp) { inp.focus(); return true; }
    } else if (this.tab === 'STATS') {
      if (!this.statsFiltersOpen) {
        this.statsFiltersOpen = true;
        this.onRequestRender?.();
      }
      const inp = document.getElementById('mgr-stats-search-inp');
      if (inp) { inp.focus(); return true; }
    } else if (this.tab === 'GEO_HISTORY') {
      if (!this.historyFiltersOpen) {
        this.historyFiltersOpen = true;
        this._notifyUiUpdate();
      }
      const inp = document.getElementById('mgr-geo-search-inp');
      if (inp) { inp.focus(); return true; }
    } else if (this.tab === 'ADMIN_LOGS') {
      const inp = document.getElementById('mgr-log-search-inp');
      if (inp) { inp.focus(); return true; }
    }
    return false;
  }

  _destroyMaps() {
    if (this._liveMap) {
      try { this._liveMap.remove(); } catch {}
      this._liveMap = null;
      this._liveLayerGroup = null;
      this._liveMapStyle = null;
      this._liveMarkersByLogin.clear();
      this._hasInitialLiveFit = false;
      this._lastSelectedMapLogin = '';
    }
    if (this._historyMap) {
      try { this._historyMap.remove(); } catch {}
      this._historyMap = null;
      this._historyLayerGroup = null;
      this._historyMapStyle = null;
      this._historyMarkers = [];
      this._lastHistoryDataSig = '';
    }
  }

  startPolling() {
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!this._mounted || !this.session || (this.tab !== 'ENGINEERS' && this.tab !== 'MAP')) return;
      this.loadLive({ silent: true });
    }, 15000);
  }

  _formatNowHm() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  _notifyUiUpdate({ forceFullRender = false, recenterMap = false } = {}) {
    if (!forceFullRender && typeof document !== 'undefined') {
      if (this.tab === 'MAP' && this._canPatchLiveInPlace()) {
        this._patchMapTabInPlace({ recenterMap });
        return;
      }
      if (this.tab === 'ENGINEERS' && document.getElementById('mgr-eng-list-slot')) {
        this._patchEngineersTabInPlace();
        return;
      }
      if (this.tab === 'STATS' && document.getElementById('mgr-stats-list-slot')) {
        this._patchStatsTabInPlace();
        return;
      }
      if (this.tab === 'GEO_HISTORY' && this._canPatchHistoryInPlace()) {
        this._patchHistoryInPlace();
        return;
      }
    }
    this.onRequestRender();
  }

  _canPatchLiveInPlace() {
    const mapEl = document.getElementById('mgr-live-map');
    return Boolean(mapEl && this._liveMap && this._liveMap._container === mapEl && this._liveMapStyle === this.mapStyle);
  }

  _canPatchHistoryInPlace() {
    const mapEl = document.getElementById('mgr-history-map');
    if (this.historyMapCollapsed) {
      return Boolean(document.getElementById('mgr-history-points-slot'));
    }
    return Boolean(mapEl && this._historyMap && this._historyMap._container === mapEl && this._historyMapStyle === this.mapStyle);
  }

  async refreshCurrentTab() {
    if (this.tab === 'ENGINEERS' || this.tab === 'MAP') {
      await this.loadLive({ silent: false });
      if (this.tab === 'ENGINEERS' && this.selectedEngineerLogin) {
        await this.loadEngineerDrawerStats(this.selectedEngineerLogin, this.engDrawerPeriod);
      }
    } else if (this.tab === 'STATS') {
      await this.loadStats();
    } else if (this.tab === 'GEO_HISTORY') {
      await this.loadGeoHistory();
    } else if (this.tab === 'ADMIN_LOGS' && isAdminRole(this.session)) {
      await this.loadAdminLogs();
    }
  }

  async loadLive({ silent = false } = {}) {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken) {
      this.error = 'Не настроен адрес сервера VPS';
      this._notifyUiUpdate();
      return;
    }
    if (!silent) {
      this.loading = true;
      this.error = null;
      this._notifyUiUpdate();
    }
    try {
      const live = await ManagerApiClient.fetchLive(this.session.portalBaseUrl, this.session.portalToken);
      this.engineers = filterExcludedEngineers(live.engineers || []);
      this.managerPrefs = live.managerPrefs || { filterConfigured: false, selectedLogins: [] };
      this.directoryMeta = live.directoryMeta || null;
      if (this.teamScope === 'AUTO') {
        this.teamScope = this.managerPrefs.filterConfigured ? 'MINE' : 'ALL';
      }
      this.lastUpdated = this._formatNowHm();
      this.loading = false;
      this.error = null;
      this._notifyUiUpdate();
    } catch (err) {
      this.loading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      if (!silent) {
        this.error = err?.message || 'Не удалось загрузить список инженеров';
        this._notifyUiUpdate();
      }
    }
  }

  async loadEngineerDrawerStats(login, preset = 'today') {
    if (!login) return;
    this.engDrawerPeriod = preset;
    this.engDrawerStatsLoading = true;
    this._notifyUiUpdate();
    const fallback = () => computeFallbackStatsFromLive(this.engineers, {
      scope: 'all',
      selectedSet: this.getSelectedSet(),
      login,
      period: getStatsDateRangeForPreset(preset)
    });
    if (!this.session?.portalBaseUrl || !this.session?.portalToken) {
      this.engDrawerStats = fallback();
      this.engDrawerStatsLoading = false;
      this._notifyUiUpdate();
      return;
    }
    try {
      const data = await ManagerApiClient.fetchStats(this.session.portalBaseUrl, this.session.portalToken, {
        preset,
        scope: 'all',
        login,
        includeTickets: true
      });
      this.engDrawerStats = data;
      this.engDrawerStatsLoading = false;
      this._notifyUiUpdate();
    } catch (err) {
      this.engDrawerStatsLoading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      this.engDrawerStats = fallback();
      this._notifyUiUpdate();
    }
  }

  async loadStats() {
    const scope = this.getActiveScope() === 'ALL' ? 'all' : 'mine';
    if (this.engineers.length === 0 && this.session?.portalBaseUrl && this.session?.portalToken) {
      await this.loadLive({ silent: true });
    }
    const queryParams = {
      preset: this.statsPreset,
      day: this.statsDay,
      from: this.statsFrom,
      to: this.statsTo,
      scope
    };
    const buildFallback = () => computeFallbackStatsFromLive(this.engineers, {
      scope,
      selectedSet: this.getSelectedSet(),
      period: this.statsPreset === 'day'
        ? { from: this.statsDay, to: this.statsDay }
        : (this.statsPreset === 'custom'
          ? { from: this.statsFrom, to: this.statsTo }
          : getStatsDateRangeForPreset(this.statsPreset))
    });

    if (!this.session?.portalBaseUrl || !this.session?.portalToken) {
      this.statsData = buildFallback();
      this.statsIsFallback = true;
      this.statsLoading = false;
      this._notifyUiUpdate();
      return;
    }
    this.statsLoading = true;
    this.statsError = null;
    this._notifyUiUpdate();
    try {
      const data = await ManagerApiClient.fetchStats(this.session.portalBaseUrl, this.session.portalToken, queryParams);
      this.statsData = sanitizeStatsPayload(data);
      this.statsIsFallback = false;
      this.statsLoading = false;
      this.lastUpdated = this._formatNowHm();
      if (this.selectedStatsEngineerLogin) {
        await this.loadStatsEngineerDrilldown(this.selectedStatsEngineerLogin);
      } else {
        this._notifyUiUpdate();
      }
    } catch (err) {
      this.statsLoading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      if (err?.status === 400) {
        this.statsError = err.message || 'Некорректный диапазон дат';
        this._notifyUiUpdate();
        return;
      }
      this.statsData = buildFallback();
      this.statsIsFallback = true;
      this._notifyUiUpdate();
    }
  }

  async loadStatsEngineerDrilldown(login) {
    if (!login) return;
    this.selectedStatsEngineerLogin = login;
    const scope = this.getActiveScope() === 'ALL' ? 'all' : 'mine';
    const fallback = () => computeFallbackStatsFromLive(this.engineers, {
      scope: 'all',
      selectedSet: this.getSelectedSet(),
      login
    });
    if (!this.session?.portalBaseUrl || !this.session?.portalToken || this.statsIsFallback) {
      this.statsEngineerDetail = fallback();
      this.statsEngineerLoading = false;
      this._notifyUiUpdate();
      return;
    }
    this.statsEngineerLoading = true;
    this._notifyUiUpdate();
    try {
      const data = await ManagerApiClient.fetchStats(this.session.portalBaseUrl, this.session.portalToken, {
        preset: this.statsPreset,
        day: this.statsDay,
        from: this.statsFrom,
        to: this.statsTo,
        scope,
        login,
        includeTickets: true
      });
      this.statsEngineerDetail = data;
      this.statsEngineerLoading = false;
      this._notifyUiUpdate();
    } catch (err) {
      this.statsEngineerLoading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      this.statsEngineerDetail = fallback();
      this._notifyUiUpdate();
    }
  }

  async loadGeoHistory() {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken) return;
    const isMineOnly = this.getActiveScope() !== 'ALL';
    const selSet = this.getSelectedSet();
    if (isMineOnly && selSet.size === 0) {
      this.geoHistory = [];
      this.geoPlayIndex = 0;
      this.geoLoading = false;
      this.error = null;
      this._notifyUiUpdate();
      return;
    }
    if (isMineOnly && this.geoFilterLogin && !selSet.has(String(this.geoFilterLogin).toLowerCase())) {
      this.geoFilterLogin = '';
    }
    this.geoLoading = true;
    this.error = null;
    this._notifyUiUpdate();
    try {
      const items = await ManagerApiClient.fetchGeoHistory(
        this.session.portalBaseUrl,
        this.session.portalToken,
        {
          login: this.geoFilterLogin,
          date: this.geoFilterDate,
          search: this.geoFilterSearch,
          scope: isMineOnly ? 'mine' : 'all',
          limit: 500
        }
      );
      const cleanItems = filterExcludedEngineers(items);
      const scoped = isMineOnly
        ? cleanItems.filter((pt) => selSet.has(String(pt.login || '').toLowerCase()))
        : cleanItems;
      this.geoHistory = scoped;
      this.geoPlayIndex = scoped.length > 0 ? scoped.length - 1 : 0;
      this.geoLoading = false;
      this._notifyUiUpdate();
    } catch (err) {
      this.geoLoading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      this.error = err?.message || 'Не удалось загрузить историю геолокации';
      this._notifyUiUpdate();
    }
  }

  async loadAdminLogs() {
    if (!isAdminRole(this.session) || !this.session?.portalBaseUrl || !this.session?.portalToken) return;
    this.logsLoading = true;
    this.error = null;
    this.onRequestRender();
    try {
      const items = await ManagerApiClient.fetchAdminLogs(
        this.session.portalBaseUrl,
        this.session.portalToken,
        {
          login: this.logFilterLogin,
          level: this.logFilterLevel,
          date: this.logFilterDate,
          search: this.logFilterSearch,
          limit: 500
        }
      );
      this.logs = items;
      this.logsLoading = false;
      this.onRequestRender();
    } catch (err) {
      this.logsLoading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      this.error = err?.message || 'Не удалось загрузить логи';
      this.onRequestRender();
    }
  }

  getSelectedSet() {
    return new Set((this.managerPrefs?.selectedLogins || []).map((x) => String(x || '').toLowerCase()));
  }

  getActiveScope() {
    if (this.teamScope === 'MINE' || this.teamScope === 'HIDDEN' || this.teamScope === 'ALL') {
      return this.teamScope;
    }
    return this.managerPrefs?.filterConfigured ? 'MINE' : 'ALL';
  }

  _matchesSearchAndStatus(e, { ignoreStatus = false } = {}) {
    const isOnline = Boolean(e.online ?? e.isOnline);
    if (!ignoreStatus) {
      if (this.filterChip === 'ONLINE' && !isOnline) return false;
      if (this.filterChip === 'OFFLINE' && isOnline) return false;
      if (this.filterChip === 'OVERDUE' && !(Number(e.overdueCount) > 0)) return false;
    }
    const q = String(this.liveSearch || '').trim().toLowerCase();
    if (!q) return true;
    const hay = [
      e.fio,
      e.login,
      e.department,
      e.position,
      e.lastAddress,
      ...(Array.isArray(e.tickets) ? e.tickets.map((t) => `#${t.id} ${t.name} ${t.statusName}`) : [])
    ].join(' ').toLowerCase();
    return hay.includes(q);
  }

  getScopedEngineers(scopeOverride = null) {
    const scope = scopeOverride || this.getActiveScope();
    const selSet = this.getSelectedSet();
    const all = filterExcludedEngineers(this.engineers || []);
    if (this.selectMode || scope === 'ALL') return all;
    if (scope === 'MINE') {
      return all.filter((e) => selSet.has(String(e.login || '').toLowerCase()));
    }
    if (scope === 'HIDDEN') {
      return all.filter((e) => !selSet.has(String(e.login || '').toLowerCase()));
    }
    return all;
  }

  getFilteredEngineers() {
    const base = this.getScopedEngineers();
    return base.filter((e) => this._matchesSearchAndStatus(e, { ignoreStatus: this.selectMode || this.getActiveScope() === 'HIDDEN' }));
  }

  getMapEngineers() {
    const scope = this.getActiveScope();
    const mapBase = scope === 'ALL'
      ? filterExcludedEngineers(this.engineers || [])
      : this.getScopedEngineers('MINE');
    const list = mapBase.filter((e) => this._matchesSearchAndStatus(e));
    if (this.mapSelectedLogin && !list.some((e) => e.login === this.mapSelectedLogin)) {
      const sel = filterExcludedEngineers(this.engineers || []).find((e) => e.login === this.mapSelectedLogin);
      if (sel) list.push(sel);
    }
    return list;
  }

  getScopedHistoryEngineers() {
    const cleanAll = filterExcludedEngineers(this.engineers || []);
    if (this.getActiveScope() === 'ALL') return cleanAll;
    const selSet = this.getSelectedSet();
    return cleanAll.filter((e) => selSet.has(String(e.login || '').toLowerCase()));
  }

  getVisibleGeoHistory() {
    const raw = filterExcludedEngineers(this.geoHistory || []);
    if (this.getActiveScope() === 'ALL') return raw;
    const selSet = this.getSelectedSet();
    if (selSet.size === 0) return [];
    return raw.filter((pt) => selSet.has(String(pt.login || '').toLowerCase()));
  }

  async _updateManagerPrefs(payload, successToast = '') {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken || this.savingPrefs) return;
    this.savingPrefs = true;
    this._notifyUiUpdate();
    try {
      const nextPrefs = await ManagerApiClient.savePreferences(this.session.portalBaseUrl, this.session.portalToken, payload);
      this.managerPrefs = nextPrefs;
      const selSet = this.getSelectedSet();
      this.engineers = (this.engineers || []).map((e) => {
        const isSel = selSet.has(String(e.login || '').toLowerCase());
        return { ...e, isSelected: isSel, isHidden: Boolean(nextPrefs.filterConfigured) && !isSel };
      });
      this.savingPrefs = false;
      if (successToast) this.onToast?.(successToast);
      this._notifyUiUpdate();
    } catch (err) {
      this.savingPrefs = false;
      this.onToast?.(err?.message || 'Не удалось сохранить список инженеров', true);
      this._notifyUiUpdate();
    }
  }

  async _syncDirectoryNow() {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken || this.syncingDirectory) return;
    this.syncingDirectory = true;
    this._notifyUiUpdate();
    try {
      const res = await ManagerApiClient.syncDirectory(this.session.portalBaseUrl, this.session.portalToken);
      this.syncingDirectory = false;
      if (res?.ok) {
        this.onToast?.(`Синхронизировано инженеров из IntraService: ${res.totalCount ?? res.syncedCount ?? 0}`);
        await this.loadLive({ silent: true });
      } else {
        this.onToast?.(res?.error || 'Не удалось обновить список инженеров', true);
        this._notifyUiUpdate();
      }
    } catch (err) {
      this.syncingDirectory = false;
      this.onToast?.(err?.message || 'Ошибка синхронизации с IntraService', true);
      this._notifyUiUpdate();
    }
  }

  _renderErrorStripInner() {
    if (!this.error) return '';
    return `
      <div class="mgr-error-strip">
        <span>${esc(this.error)}</span>
        <button type="button" id="mgr-retry-btn" class="btn btn-sm btn-outline-red">Повторить</button>
      </div>
    `;
  }

  _renderMapStyleToggleHtml() {
    return `
      <div class="mgr-layer-toggle">
        <button type="button" class="${this.mapStyle === 'yandex' ? 'active' : ''}" data-map-style="yandex">Яндекс</button>
        <button type="button" class="${this.mapStyle === 'osm' ? 'active' : ''}" data-map-style="osm">OpenStreetMap</button>
      </div>
    `;
  }

  renderHtml() {
    const s = this.session || {};
    const isAdmin = isAdminRole(s);
    const roleLabel = isAdmin ? 'Администратор' : 'Менеджер';
    const busy = this.loading || this.geoLoading || this.logsLoading || this.statsLoading;

    return `
      <div class="mgr-shell">
        <header class="intra-header mgr-header">
          ${headerWaveRibbonSvg()}
          <div class="header-row mgr-header-row">
            <div class="storm-brand-row storm-header-brand">
              <span class="storm-brand-title">IntraService Mobile</span>
              <span class="storm-version-badge" data-app-version="${esc(APP_VERSION)}" title="Версия ${esc(APP_VERSION)}">${esc(APP_VERSION)}</span>
            </div>
            <div class="mgr-header-top">
              <div class="mgr-header-fio" id="mgr-header-fio-slot">${esc(s.displayName || s.login || '')}</div>
            </div>
            <div class="mgr-header-bottom">
              <span class="mgr-role-badge" id="mgr-header-role-slot">${esc(roleLabel)}</span>
              <div class="header-actions mgr-header-actions">
                ${isManagerRole(s) ? `
                  <button type="button" class="hyp-hdr-btn hyp-hdr-switch" id="mgr-switch-eng-btn" title="Переключиться в режим инженера (свои заявки)">
                    ${svgIcon('roleSwitch', 15)}
                    <span>Инженер</span>
                  </button>
                ` : ''}
                ${isAdmin ? `
                  <button type="button" class="hyp-hdr-btn hyp-hdr-switch ${this.tab === 'ADMIN_LOGS' ? 'active' : ''}" id="mgr-admin-logs-btn" data-mgr-tab="ADMIN_LOGS" title="Журнал событий администратора">
                    ${svgIcon('logs', 15)}
                    <span>Журнал</span>
                  </button>
                ` : ''}
                <button type="button" class="hyp-hdr-btn icon-only" id="mgr-settings-btn" title="Настройки" aria-label="Настройки">
                  ${svgIcon('settings', 16)}
                </button>
                <button type="button" class="hyp-hdr-btn icon-only" id="mgr-refresh-btn" title="Обновить" aria-label="Обновить">
                  ${svgIcon('refresh', 16, busy ? 'spin-ico' : '')}
                </button>
                <button type="button" class="hyp-hdr-btn icon-only" id="mgr-logout-btn" title="Выйти" aria-label="Выйти">
                  ${svgIcon('logout', 16)}
                </button>
              </div>
            </div>
          </div>
        </header>

        <div id="mgr-error-slot">${this._renderErrorStripInner()}</div>

        <main class="mgr-main">
          ${this.tab === 'ENGINEERS' ? this._renderEngineersTab() : ''}
          ${this.tab === 'MAP' ? this._renderMapTab() : ''}
          ${this.tab === 'STATS' ? this._renderStatsTab() : ''}
          ${this.tab === 'GEO_HISTORY' ? this._renderGeoHistoryTab() : ''}
          ${this.tab === 'ADMIN_LOGS' && isAdmin ? this._renderAdminLogsTab() : ''}
        </main>

        <nav class="mgr-bottom-nav" role="tablist" aria-label="Навигация Отдела менеджера">
          <button type="button" role="tab" aria-selected="${this.tab === 'ENGINEERS' ? 'true' : 'false'}" class="mgr-nav-item ${this.tab === 'ENGINEERS' ? 'active' : ''}" data-mgr-tab="ENGINEERS">
            ${svgIcon('users', 18)}
            <span>Инженеры</span>
          </button>
          <button type="button" role="tab" aria-selected="${this.tab === 'MAP' ? 'true' : 'false'}" class="mgr-nav-item ${this.tab === 'MAP' ? 'active' : ''}" data-mgr-tab="MAP">
            ${svgIcon('map', 18)}
            <span>Карта</span>
          </button>
          <button type="button" role="tab" aria-selected="${this.tab === 'STATS' ? 'true' : 'false'}" class="mgr-nav-item ${this.tab === 'STATS' ? 'active' : ''}" data-mgr-tab="STATS">
            ${svgIcon('chart', 18)}
            <span>Статистика</span>
          </button>
          <button type="button" role="tab" aria-selected="${this.tab === 'GEO_HISTORY' ? 'true' : 'false'}" class="mgr-nav-item ${this.tab === 'GEO_HISTORY' ? 'active' : ''}" data-mgr-tab="GEO_HISTORY">
            ${svgIcon('history', 18)}
            <span>Маршруты</span>
          </button>
        </nav>
        <div id="mgr-export-modal-slot">${this._renderExportModalHtml()}</div>
      </div>
    `;
  }

  _renderLiveChipsInner() {
    const activeScope = this.getActiveScope();
    const statusBase = activeScope === 'ALL'
      ? (this.engineers || [])
      : this.getScopedEngineers('MINE');

    const chips = [
      { key: 'ALL', label: `Все (${statusBase.length})` },
      { key: 'ONLINE', label: `Онлайн (${statusBase.filter((e) => Boolean(e.online ?? e.isOnline)).length})` },
      { key: 'OVERDUE', label: `Просрочено (${statusBase.filter((e) => Number(e.overdueCount) > 0).length})` },
      { key: 'OFFLINE', label: `Офлайн (${statusBase.filter((e) => !Boolean(e.online ?? e.isOnline)).length})` }
    ];
    return chips.map((c) => `
      <button type="button" class="mgr-chip ${this.filterChip === c.key ? 'active' : ''}" data-mgr-chip="${c.key}">${esc(c.label)}</button>
    `).join('');
  }

  _renderLiveTeamToolbarHtml(selectedEng) {
    if (selectedEng) return '';
    const selSet = this.getSelectedSet();
    const allCount = this.engineers.length;
    const myCount = this.engineers.filter((e) => selSet.has(String(e.login || '').toLowerCase())).length;
    const hiddenCount = Math.max(0, allCount - myCount);
    const activeScope = this.getActiveScope();

    return `
      <div class="mgr-team-toolbar">
        <div class="mgr-team-scope-tabs">
          <button type="button" class="mgr-scope-tab ${!this.selectMode && activeScope === 'MINE' ? 'active' : ''}" data-mgr-scope="MINE">Мои (${myCount})</button>
          <button type="button" class="mgr-scope-tab ${!this.selectMode && activeScope === 'HIDDEN' ? 'active' : ''}" data-mgr-scope="HIDDEN">Скрытые (${hiddenCount})</button>
          <button type="button" class="mgr-scope-tab ${!this.selectMode && activeScope === 'ALL' ? 'active' : ''}" data-mgr-scope="ALL">Все (${allCount})</button>
        </div>
        ${this.engineersFiltersOpen || this.selectMode ? `
          <div class="mgr-eng-filter-drawer">
            <div class="mgr-chips-grid" id="mgr-chips-slot">${this._renderLiveChipsInner()}</div>
            <div class="mgr-team-actions-row">
              <button type="button" class="mgr-team-btn ${this.selectMode ? 'active' : ''}" id="mgr-toggle-select-mode-btn">
                ${this.selectMode ? 'Отмена выбора' : 'Отметить своих'}
              </button>
              ${this.directoryMeta?.canSyncDirectory ? `
                <button type="button" class="mgr-team-btn subtle" id="mgr-sync-dir-btn" ${this.syncingDirectory ? 'disabled' : ''}>
                  ${this.syncingDirectory ? 'Синхронизация...' : 'Обновить из Интры'}
                </button>
              ` : ''}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  _renderLiveSelectFooterHtml(filtered) {
    if (!this.selectMode) return '';
    return `
      <div class="mgr-select-footer">
        <button type="button" class="btn btn-outline-neutral btn-sm" id="mgr-select-visible-btn" ${this.savingPrefs || filtered.length === 0 ? 'disabled' : ''}>Выбрать видимых (${filtered.length})</button>
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;" id="mgr-save-team-btn" ${this.savingPrefs || this.draftSelectedSet.size === 0 ? 'disabled' : ''}>
          ${this.savingPrefs ? 'Сохранение...' : `Сохранить (${this.draftSelectedSet.size}) и скрыть остальных`}
        </button>
        ${this.managerPrefs?.filterConfigured ? `
          <button type="button" class="btn btn-outline-neutral btn-sm" id="mgr-show-all-team-btn" ${this.savingPrefs ? 'disabled' : ''}>Всех</button>
        ` : ''}
      </div>
    `;
  }

  _renderEngineersTab() {
    const filtered = this.getFilteredEngineers();
    const selectedEng = (!this.selectMode && this.selectedEngineerLogin)
      ? this.engineers.find((e) => e.login === this.selectedEngineerLogin) || null
      : null;

    if (selectedEng) {
      return `
        <div class="mgr-eng-page">
          <div class="mgr-eng-list-scroll">
            ${this._renderSelectedEngineerDetail(selectedEng)}
          </div>
        </div>
      `;
    }

    const activeFilterTag = this.filterChip !== 'ALL' ? ` (${this.filterChip === 'ONLINE' ? 'Онлайн' : (this.filterChip === 'OVERDUE' ? 'Просрочено' : 'Офлайн')})` : '';
    return `
      <div class="mgr-eng-page">
        <div class="mgr-eng-controls">
          <div class="mgr-eng-search-row">
            <div class="input-box" style="flex:1;min-width:0;">
              <span class="input-ico">${svgIcon('search', 16)}</span>
              <input id="mgr-live-search" type="text" placeholder="ФИО, логин, СЦ, адрес..." value="${esc(this.liveSearch)}">
              <span id="mgr-live-clear-slot">${this.liveSearch ? `<button type="button" id="mgr-clear-live-search" class="mgr-clear-btn">${svgIcon('close', 14)}</button>` : ''}</span>
            </div>
            <button type="button" class="mgr-filter-toggle-btn ${this.engineersFiltersOpen || this.filterChip !== 'ALL' ? 'active' : ''}" id="mgr-toggle-eng-filters-btn">
              <span>${this.engineersFiltersOpen ? 'Скрыть' : `Фильтры${activeFilterTag}`}</span>
            </button>
            <button type="button" class="mgr-export-trigger-btn" id="mgr-open-export-eng-btn" title="Выгрузка" aria-label="Выгрузка">
              ${svgIcon('download', 14)}
              <span>Выгрузка</span>
            </button>
          </div>
          <div id="mgr-team-toolbar-slot">${this._renderLiveTeamToolbarHtml(null)}</div>
        </div>

        <div class="mgr-eng-list-scroll" id="mgr-eng-list-slot">
          ${this._renderEngineersList(filtered)}
        </div>

        <div id="mgr-select-footer-slot">${this._renderLiveSelectFooterHtml(filtered)}</div>
      </div>
    `;
  }

  _patchEngineersTabInPlace() {
    const filtered = this.getFilteredEngineers();
    const selectedEng = (!this.selectMode && this.selectedEngineerLogin)
      ? this.engineers.find((e) => e.login === this.selectedEngineerLogin) || null
      : null;
    if (selectedEng) {
      this.onRequestRender();
      return;
    }
    const refreshBtn = document.getElementById('mgr-refresh-btn');
    if (refreshBtn) {
      refreshBtn.innerHTML = svgIcon('refresh', 16, this.loading ? 'spin-ico' : '');
    }
    const errSlot = document.getElementById('mgr-error-slot');
    if (errSlot) {
      errSlot.innerHTML = this._renderErrorStripInner();
      document.getElementById('mgr-retry-btn')?.addEventListener('click', () => this.refreshCurrentTab());
    }
    const clearSlot = document.getElementById('mgr-live-clear-slot');
    if (clearSlot) {
      clearSlot.innerHTML = this.liveSearch ? `<button type="button" id="mgr-clear-live-search" class="mgr-clear-btn">${svgIcon('close', 14)}</button>` : '';
      document.getElementById('mgr-clear-live-search')?.addEventListener('click', () => {
        this.liveSearch = '';
        const inp = document.getElementById('mgr-live-search');
        if (inp) inp.value = '';
        this._notifyUiUpdate();
      });
    }
    const filterBtn = document.getElementById('mgr-toggle-eng-filters-btn');
    if (filterBtn) {
      const activeFilterTag = this.filterChip !== 'ALL' ? ` (${this.filterChip === 'ONLINE' ? 'Онлайн' : (this.filterChip === 'OVERDUE' ? 'Просрочено' : 'Офлайн')})` : '';
      filterBtn.className = `mgr-filter-toggle-btn ${this.engineersFiltersOpen || this.filterChip !== 'ALL' ? 'active' : ''}`;
      filterBtn.innerHTML = `<span>${this.engineersFiltersOpen ? 'Скрыть' : `Фильтры${activeFilterTag}`}</span>`;
    }
    const toolbarSlot = document.getElementById('mgr-team-toolbar-slot');
    if (toolbarSlot) toolbarSlot.innerHTML = this._renderLiveTeamToolbarHtml(null);

    const listSlot = document.getElementById('mgr-eng-list-slot');
    if (listSlot) {
      const prevScroll = listSlot.scrollTop;
      listSlot.innerHTML = this._renderEngineersList(filtered);
      listSlot.scrollTop = prevScroll;
    }
    const footerSlot = document.getElementById('mgr-select-footer-slot');
    if (footerSlot) footerSlot.innerHTML = this._renderLiveSelectFooterHtml(filtered);

    this._bindLiveDynamicEvents();
  }

  _renderMapFloatingCardHtml() {
    if (!this.mapSelectedLogin) return '';
    const e = (this.engineers || []).find((x) => x.login === this.mapSelectedLogin);
    if (!e) return '';
    const isOnline = Boolean(e.online ?? e.isOnline);
    const addr = e.lastAddress || (hasValidCoords(e.lastLat, e.lastLon)
      ? `${Number(e.lastLat).toFixed(5)}, ${Number(e.lastLon).toFixed(5)}`
      : 'Координаты не переданы');
    return `
      <div class="mgr-map-floating-card" id="mgr-map-floating-card">
        <div class="mgr-map-fc-head">
          <span class="mgr-status-dot ${isOnline ? 'online' : 'offline'}"></span>
          <strong class="mgr-map-fc-name">${esc(e.fio || e.login)}</strong>
          <span class="mgr-eng-time">${esc(e.lastGeoText || (isOnline ? 'Онлайн' : 'Офлайн'))}</span>
          <button type="button" class="icon-btn-close" id="mgr-map-fc-close" aria-label="Скрыть карточку">${svgIcon('close', 14)}</button>
        </div>
        <div class="mgr-map-fc-addr">${esc(addr)}</div>
        <div class="mgr-map-fc-bottom">
          <div class="mgr-eng-badges">
            <span class="mgr-badge blue">В работе: ${Number(e.inWorkCount) || 0}</span>
            ${Number(e.overdueCount) > 0 ? `<span class="mgr-badge red">Просрочено: ${Number(e.overdueCount)}</span>` : ''}
            <span class="mgr-badge green">Выполнено: ${Number(e.completedCount) || 0}</span>
          </div>
          <div class="mgr-map-fc-actions">
            <button type="button" class="btn btn-sm btn-outline-neutral" id="mgr-map-fc-stats" data-map-stats-login="${esc(e.login)}">Статистика</button>
            <button type="button" class="btn btn-sm btn-primary" id="mgr-map-fc-route" data-route-login="${esc(e.login)}">Маршрут</button>
          </div>
        </div>
      </div>
    `;
  }

  _renderMapTab() {
    return `
      <div class="mgr-map-full-page">
        <div class="mgr-map-overlay-top">
          <div class="mgr-map-search-box">
            <span class="input-ico">${svgIcon('search', 16)}</span>
            <input id="mgr-live-search" type="text" placeholder="Поиск инженера на карте..." value="${esc(this.liveSearch)}">
            <span id="mgr-live-clear-slot">${this.liveSearch ? `<button type="button" id="mgr-clear-live-search" class="mgr-clear-btn">${svgIcon('close', 14)}</button>` : ''}</span>
          </div>
          ${this._renderMapStyleToggleHtml()}
        </div>
        <div class="mgr-map-fab-row ${this.mapSelectedLogin ? 'above-card' : ''}" id="mgr-map-fab-row">
          <button type="button" class="mgr-map-fab" id="mgr-fit-all-btn" title="Показать всех инженеров на карте">
            ${svgIcon('location', 15)} <span>Показать всех</span>
          </button>
        </div>
        <div id="mgr-live-map" class="mgr-leaflet-canvas"></div>
        <div id="mgr-map-floating-slot">${this._renderMapFloatingCardHtml()}</div>
      </div>
    `;
  }

  _patchMapTabInPlace({ recenterMap = false } = {}) {
    const refreshBtn = document.getElementById('mgr-refresh-btn');
    if (refreshBtn) {
      refreshBtn.innerHTML = svgIcon('refresh', 16, this.loading ? 'spin-ico' : '');
    }
    const errSlot = document.getElementById('mgr-error-slot');
    if (errSlot) {
      errSlot.innerHTML = this._renderErrorStripInner();
      document.getElementById('mgr-retry-btn')?.addEventListener('click', () => this.refreshCurrentTab());
    }
    const clearSlot = document.getElementById('mgr-live-clear-slot');
    if (clearSlot) {
      clearSlot.innerHTML = this.liveSearch ? `<button type="button" id="mgr-clear-live-search" class="mgr-clear-btn">${svgIcon('close', 14)}</button>` : '';
      document.getElementById('mgr-clear-live-search')?.addEventListener('click', () => {
        this.liveSearch = '';
        const inp = document.getElementById('mgr-live-search');
        if (inp) inp.value = '';
        this._notifyUiUpdate();
      });
    }
    const fabRow = document.getElementById('mgr-map-fab-row');
    if (fabRow) {
      fabRow.classList.toggle('above-card', Boolean(this.mapSelectedLogin));
    }
    const floatingSlot = document.getElementById('mgr-map-floating-slot');
    if (floatingSlot) {
      floatingSlot.innerHTML = this._renderMapFloatingCardHtml();
      this._bindMapFloatingCardEvents();
    }
    this._mountOrUpdateLiveMap({ recenterMap });
  }

  _renderEngineersList(list) {
    if (this.loading && this.engineers.length === 0) {
      return '<div class="mgr-empty-state">Загрузка списка инженеров из IntraService...</div>';
    }
    const activeScope = this.getActiveScope();
    if (list.length === 0) {
      if (!this.selectMode && activeScope === 'MINE' && this.engineers.length > 0) {
        return `
          <div class="mgr-empty-state">
            <div>Вы ещё не отметили своих инженеров.</div>
            <div class="mgr-empty-sub">Откройте «Фильтры» -> «Отметить своих» или перейдите во вкладку «Скрытые» / «Все».</div>
          </div>
        `;
      }
      if (!this.selectMode && activeScope === 'HIDDEN' && this.engineers.length > 0) {
        return '<div class="mgr-empty-state">Скрытых инженеров нет - все добавлены в «Мои».</div>';
      }
      return `
        <div class="mgr-empty-state">
          <div>Инженеры (Подрядчики и СЦ) по выбранному фильтру не найдены.</div>
          <div class="mgr-empty-sub">${this.engineers.length === 0
            ? (this.directoryMeta?.canSyncDirectory
              ? 'Откройте «Фильтры» -> «Обновить из Интры», чтобы загрузить список Подрядчиков и СЦ.'
              : 'Для загрузки обновлённого списка Подрядчиков и СЦ нажмите «Выйти» и войдите снова.')
            : 'Попробуйте очистить строку поиска или переключить вкладку.'}</div>
        </div>
      `;
    }
    const selSet = this.getSelectedSet();
    return `
      <div class="mgr-eng-list">
        ${list.map((e) => {
          const canon = String(e.login || '').toLowerCase();
          const isOnline = Boolean(e.online ?? e.isOnline);
          const isMine = selSet.has(canon);
          if (this.selectMode) {
            const checked = this.draftSelectedSet.has(canon);
            return `
              <label class="mgr-eng-select-row ${checked ? 'checked' : ''}" data-draft-eng="${esc(canon)}">
                <input type="checkbox" ${checked ? 'checked' : ''} data-draft-check="${esc(canon)}">
                <div class="mgr-eng-select-info">
                  <div class="mgr-eng-name">${esc(e.fio || e.login)}</div>
                  <div class="mgr-eng-login">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : ''}${e.position ? ` (${esc(e.position)})` : ''}</div>
                </div>
                <span class="mgr-status-dot ${isOnline ? 'online' : 'offline'}"></span>
              </label>
            `;
          }
          const actionBtnHtml = (!isMine)
            ? `<button type="button" class="mgr-card-action add" data-team-add="${esc(canon)}" title="Добавить в «Мои»">+ Добавить</button>`
            : (this.managerPrefs?.filterConfigured
              ? `<button type="button" class="mgr-card-action hide" data-team-hide="${esc(canon)}" title="Скрыть инженера">Скрыть</button>`
              : `<span class="mgr-card-mine-tag">Мой</span>`);
          return `
            <div class="mgr-eng-card ${e.login === this.selectedEngineerLogin ? 'selected' : ''}">
              <div class="mgr-eng-card-top">
                <button type="button" class="mgr-eng-card-select" data-select-eng="${esc(e.login)}">
                  <div class="mgr-eng-name-wrap">
                    <span class="mgr-status-dot ${isOnline ? 'online' : 'offline'}"></span>
                    <div>
                      <div class="mgr-eng-name">${esc(e.fio || e.login)}</div>
                      <div class="mgr-eng-login">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : (e.platform ? ` - ${esc(e.platform)}` : '')}</div>
                    </div>
                  </div>
                  <div class="mgr-eng-addr">${esc(e.lastAddress || (hasValidCoords(e.lastLat, e.lastLon) ? `${Number(e.lastLat).toFixed(5)}, ${Number(e.lastLon).toFixed(5)}` : 'GPS ещё не передавался'))}</div>
                  <div class="mgr-eng-badges">
                    <span class="mgr-badge blue">В работе: ${Number(e.inWorkCount) || 0}</span>
                    ${Number(e.overdueCount) > 0 ? `<span class="mgr-badge red">Просрочено: ${Number(e.overdueCount)}</span>` : ''}
                    <span class="mgr-badge green">Выполнено: ${Number(e.completedCount) || 0}</span>
                  </div>
                </button>
                <div class="mgr-eng-right-col">
                  ${actionBtnHtml}
                  <div class="mgr-eng-time">${esc(e.lastGeoText || (isOnline ? 'Онлайн' : 'Нет GPS'))}</div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  _renderSelectedEngineerDetail(e) {
    const isOnline = Boolean(e.online ?? e.isOnline);
    const statsTickets = this.engDrawerStats?.tickets;
    const tickets = Array.isArray(statsTickets) ? statsTickets : (Array.isArray(e.tickets) ? e.tickets : []);
    const engStatsRow = this.engDrawerStats?.engineers?.[0] || this.engDrawerStats?.summary || {
      totalCount: (Number(e.inWorkCount) || 0) + (Number(e.completedCount) || 0),
      inProgressCount: Number(e.inWorkCount) || 0,
      completedCount: Number(e.completedCount) || 0,
      overdueCount: Number(e.overdueCount) || 0
    };

    return `
      <div class="mgr-eng-detail">
        <div class="mgr-eng-detail-actions">
          <button type="button" class="btn btn-sm btn-outline-neutral" id="mgr-back-to-list-btn">
            ${svgIcon('arrowBack', 15)} Все инженеры
          </button>
          <button type="button" class="btn btn-sm btn-primary" id="mgr-open-route-btn" data-route-login="${esc(e.login)}">
            ${svgIcon('history', 15)} Маршрут за день
          </button>
        </div>

        <div class="mgr-geo-box">
          <div class="mgr-geo-box-row">
            <span class="mgr-status-dot ${isOnline ? 'online' : 'offline'}"></span>
            <strong>${esc(e.fio || e.login)}</strong>
            <span style="margin-left:auto;font-size:12px;color:var(--text-secondary);">${esc(e.lastGeoText || (isOnline ? 'Онлайн' : 'Офлайн'))}</span>
          </div>
          <div class="mgr-geo-addr">${esc(e.lastAddress || 'Адрес не определён')}</div>
          <div class="mgr-geo-meta">
            ${hasValidCoords(e.lastLat, e.lastLon) ? `<span>GPS: ${Number(e.lastLat).toFixed(5)}, ${Number(e.lastLon).toFixed(5)}</span>` : '<span>Координат нет</span>'}
            ${e.lastAccuracy != null ? `<span>Точность: ±${Math.round(Number(e.lastAccuracy))} м</span>` : ''}
          </div>
        </div>

        <div class="mgr-drawer-stats-card">
          <div class="mgr-drawer-stats-head">
            <strong>Статистика за период</strong>
            <div class="mgr-drawer-period-tabs">
              ${[
                { id: 'today', label: 'Сегодня' },
                { id: '7d', label: '7 дней' },
                { id: '30d', label: '30 дней' }
              ].map((p) => `
                <button type="button" class="mgr-chip ${this.engDrawerPeriod === p.id ? 'active' : ''}" data-eng-drawer-period="${p.id}">${p.label}</button>
              `).join('')}
            </div>
          </div>
          ${this.engDrawerStatsLoading
            ? '<div style="font-size:12px;color:var(--text-secondary);padding:6px 0;">Загрузка статистики...</div>'
            : `
              <div class="mgr-kpi-grid-2x2">
                <div class="mgr-kpi-tile"><span class="mgr-kpi-lbl">Всего заявок</span><strong class="mgr-kpi-val">${Number(engStatsRow.totalCount) || 0}</strong></div>
                <div class="mgr-kpi-tile tone-blue"><span class="mgr-kpi-lbl">В работе</span><strong class="mgr-kpi-val">${Number(engStatsRow.inProgressCount) || 0}</strong></div>
                <div class="mgr-kpi-tile tone-green"><span class="mgr-kpi-lbl">Выполнено</span><strong class="mgr-kpi-val">${Number(engStatsRow.completedCount) || 0}</strong></div>
                <div class="mgr-kpi-tile tone-red"><span class="mgr-kpi-lbl">Просрочено</span><strong class="mgr-kpi-val">${Number(engStatsRow.overdueCount) || 0}</strong></div>
              </div>
            `}
        </div>

        <div class="mgr-tickets-head">
          <span>Заявки инженера (${tickets.length})</span>
          <span class="mgr-tickets-sub">В работе: ${Number(engStatsRow.inProgressCount ?? e.inWorkCount) || 0}</span>
        </div>

        ${tickets.length === 0
          ? '<div class="mgr-empty-state" style="padding:14px;">Заявок за выбранный период нет.</div>'
          : `
            <div class="mgr-ticket-list">
              ${tickets.map((t) => `
                <div class="mgr-ticket-card ${t.isOverdue ? 'overdue' : ''}">
                  <div class="mgr-ticket-top">
                    <span class="mgr-ticket-id">#${esc(t.id)}</span>
                    <span class="mgr-ticket-status">${esc(t.statusName || t.bucket || '')}</span>
                  </div>
                  <div class="mgr-ticket-name">${esc(t.name || 'Без названия')}</div>
                  <div class="mgr-ticket-meta">
                    ${t.deadlineText ? `<span class="${t.isOverdue ? 'mgr-overdue-txt' : ''}">Срок: ${esc(t.deadlineText)}</span>` : ''}
                    ${t.address ? `<span>${esc(t.address)}</span>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          `}
      </div>
    `;
  }

  _getStatsActiveSummaryLabel() {
    const scopeLbl = this.getActiveScope() === 'ALL' ? 'Все' : 'Мои';
    let periodLbl = 'Сегодня';
    if (this.statsPreset === 'day') {
      periodLbl = formatIsoToRuDate(this.statsDay);
    } else if (this.statsPreset === 'custom') {
      periodLbl = `${formatIsoToRuDate(this.statsFrom)} - ${formatIsoToRuDate(this.statsTo)}`;
    } else {
      periodLbl = getStatsDateRangeForPreset(this.statsPreset).label;
    }
    return `${periodLbl} - ${scopeLbl}`;
  }

  _renderStatsSummaryHtml(summary = {}) {
    const total = Number(summary.totalCount) || 0;
    const inProg = Number(summary.inProgressCount) || 0;
    const comp = Number(summary.completedCount) || 0;
    const over = Number(summary.overdueCount) || 0;
    return `
      <div class="mgr-stats-summary-card ${this.statsSummaryOpen ? 'open' : 'collapsed'}">
        <button type="button" class="mgr-stats-summary-head" id="mgr-stats-toggle-summary-btn" aria-expanded="${this.statsSummaryOpen ? 'true' : 'false'}">
          ${svgIcon('chart', 14)}
          <span class="mgr-stats-summary-title">Сводка</span>
          ${!this.statsSummaryOpen ? `
            <span class="mgr-stats-summary-pills">
              <span class="mgr-sum-pill neutral" title="Всего заявок" aria-label="Всего заявок: ${total}">${total}</span>
              <span class="mgr-sum-pill blue" title="В работе" aria-label="В работе: ${inProg}">${inProg}</span>
              <span class="mgr-sum-pill green" title="Выполнено" aria-label="Выполнено: ${comp}">${comp}</span>
              <span class="mgr-sum-pill red" title="Просрочено" aria-label="Просрочено: ${over}">${over}</span>
            </span>
          ` : '<span class="mgr-stats-summary-spacer"></span>'}
          ${svgIcon(this.statsSummaryOpen ? 'chevronUp' : 'chevronDown', 15, 'mgr-summary-chevron')}
        </button>
        ${this.statsSummaryOpen ? `
          <div class="mgr-kpi-grid-2x2 mgr-stats-summary-body" id="mgr-stats-kpi-slot">
            <div class="mgr-kpi-tile"><span class="mgr-kpi-lbl">Всего заявок</span><strong class="mgr-kpi-val">${total}</strong></div>
            <div class="mgr-kpi-tile tone-blue"><span class="mgr-kpi-lbl">В работе</span><strong class="mgr-kpi-val">${inProg}</strong></div>
            <div class="mgr-kpi-tile tone-green"><span class="mgr-kpi-lbl">Выполнено</span><strong class="mgr-kpi-val">${comp}</strong></div>
            <div class="mgr-kpi-tile tone-red"><span class="mgr-kpi-lbl">Просрочено</span><strong class="mgr-kpi-val">${over}</strong></div>
          </div>
        ` : ''}
      </div>
    `;
  }

  _renderStatsTab() {
    const scope = this.getActiveScope() === 'ALL' ? 'all' : 'mine';
    const selSet = this.getSelectedSet();
    const cleanEngineers = filterExcludedEngineers(this.engineers || []);
    const myCount = cleanEngineers.filter((e) => selSet.has(String(e.login || '').toLowerCase())).length;
    const totalCount = cleanEngineers.length;
    const data = this.statsData || computeFallbackStatsFromLive(this.engineers, {
      scope,
      selectedSet: selSet
    });
    const summary = data.summary || { engineerCount: 0, totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0 };
    const presets = [
      { id: 'today', label: 'Сегодня' },
      { id: 'yesterday', label: 'Вчера' },
      { id: 'yesterday_today', label: 'Вчера и Сегодня' },
      { id: '7d', label: '7 дней' },
      { id: '30d', label: '30 дней' },
      { id: 'custom', label: 'Свой период' }
    ];
    const displayDayRu = formatIsoToRuDate(this.statsDay);
    const showSingleDayStepper = this.statsPreset === 'today' || this.statsPreset === 'yesterday' || this.statsPreset === 'day';

    if (this.selectedStatsEngineerLogin) {
      const drill = this.statsEngineerDetail;
      const engRow = (data.engineers || []).find((x) => x.login === this.selectedStatsEngineerLogin) ||
        drill?.engineers?.[0] ||
        { fio: this.selectedStatsEngineerLogin, login: this.selectedStatsEngineerLogin, totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0 };
      const drillTickets = Array.isArray(drill?.tickets) ? drill.tickets : [];
      return `
        <div class="mgr-stats-page">
          <div class="mgr-stats-drill-head">
            <button type="button" class="btn btn-sm btn-outline-neutral" id="mgr-stats-drill-back">
              ${svgIcon('arrowBack', 15)} Назад к статистике
            </button>
            <strong class="mgr-stats-drill-title">${esc(engRow.fio || engRow.login)}</strong>
          </div>
          <div class="mgr-kpi-grid-2x2" style="padding:0 10px;">
            <div class="mgr-kpi-tile"><span class="mgr-kpi-lbl">Всего заявок</span><strong class="mgr-kpi-val">${Number(engRow.totalCount) || 0}</strong></div>
            <div class="mgr-kpi-tile tone-blue"><span class="mgr-kpi-lbl">В работе</span><strong class="mgr-kpi-val">${Number(engRow.inProgressCount) || 0}</strong></div>
            <div class="mgr-kpi-tile tone-green"><span class="mgr-kpi-lbl">Выполнено</span><strong class="mgr-kpi-val">${Number(engRow.completedCount) || 0}</strong></div>
            <div class="mgr-kpi-tile tone-red"><span class="mgr-kpi-lbl">Просрочено</span><strong class="mgr-kpi-val">${Number(engRow.overdueCount) || 0}</strong></div>
          </div>
          <div class="mgr-stats-list-scroll" id="mgr-stats-list-slot">
            ${this.statsEngineerLoading
              ? '<div class="mgr-empty-state">Загрузка заявок инженера...</div>'
              : (drillTickets.length === 0
                ? '<div class="mgr-empty-state">Заявок за выбранный период не найдено.</div>'
                : `
                  <div class="mgr-ticket-list">
                    ${drillTickets.map((t) => `
                      <div class="mgr-ticket-card ${t.isOverdue ? 'overdue' : ''}">
                        <div class="mgr-ticket-top">
                          <span class="mgr-ticket-id">#${esc(t.id)}</span>
                          <span class="mgr-ticket-status">${esc(t.statusName || t.bucket || '')}</span>
                        </div>
                        <div class="mgr-ticket-name">${esc(t.name || 'Без названия')}</div>
                        <div class="mgr-ticket-meta">
                          ${t.deadlineText ? `<span class="${t.isOverdue ? 'mgr-overdue-txt' : ''}">Срок: ${esc(t.deadlineText)}</span>` : ''}
                          ${t.serviceName ? `<span>${esc(t.serviceName)}</span>` : ''}
                          ${t.address ? `<span>${esc(t.address)}</span>` : ''}
                        </div>
                      </div>
                    `).join('')}
                  </div>
                `)}
          </div>
        </div>
      `;
    }

    return `
      <div class="mgr-stats-page">
        <div class="mgr-stats-controls">
          <div class="mgr-stats-top-bar">
            <button type="button" class="mgr-stats-period-bar-btn" id="mgr-stats-period-bar-btn" aria-expanded="${this.statsFiltersOpen ? 'true' : 'false'}" title="Показать или скрыть фильтры">
              ${svgIcon('calendar', 14)}
              <span class="mgr-stats-period-lbl" id="mgr-stats-period-lbl">${esc(this._getStatsActiveSummaryLabel())}</span>
            </button>
            <div class="mgr-stats-top-actions">
              <button type="button" class="mgr-filter-toggle-btn ${this.statsFiltersOpen || this.statsSearch ? 'active' : ''}" id="mgr-stats-toggle-filters-btn" aria-expanded="${this.statsFiltersOpen ? 'true' : 'false'}">
                <span>${this.statsFiltersOpen ? 'Скрыть' : 'Фильтры'}</span>
              </button>
              <button type="button" class="mgr-export-trigger-btn" id="mgr-open-export-stats-btn" title="Выгрузка" aria-label="Выгрузка">
                ${svgIcon('download', 14)}
                <span>Выгрузка</span>
              </button>
            </div>
          </div>

          ${this.statsFiltersOpen ? `
            <div class="mgr-stats-filters-drawer" id="mgr-stats-filters-drawer">
              <div class="mgr-stats-scope-seg" role="group" aria-label="Область инженеров">
                <button type="button" class="mgr-stats-scope-btn ${scope === 'mine' ? 'active' : ''}" data-stats-scope="MINE">Мои (${myCount})</button>
                <button type="button" class="mgr-stats-scope-btn ${scope === 'all' ? 'active' : ''}" data-stats-scope="ALL">Все (${totalCount})</button>
              </div>

              <div class="mgr-stats-presets-grid" role="group" aria-label="Выбор периода">
                ${presets.map((p) => `
                  <button type="button" class="mgr-stats-preset-btn ${this.statsPreset === p.id ? 'active' : ''}" data-stats-preset="${p.id}">
                    <span>${esc(p.label)}</span>
                  </button>
                `).join('')}
              </div>

              ${showSingleDayStepper ? `
                <div class="mgr-stats-day-row">
                  <div class="mgr-day-stepper mgr-day-stepper-full">
                    <button type="button" class="mgr-step-btn" id="mgr-stats-day-prev" title="Предыдущий день" aria-label="Предыдущий день">&lsaquo;</button>
                    <label class="mgr-day-picker-wrap" for="mgr-stats-day-input">
                      ${svgIcon('calendar', 14)}
                      <span>${esc(displayDayRu)}</span>
                      <input id="mgr-stats-day-input" type="date" value="${esc(this.statsDay)}" class="mgr-day-native-input" aria-label="Выбрать день">
                    </label>
                    <button type="button" class="mgr-step-btn" id="mgr-stats-day-next" title="Следующий день" aria-label="Следующий день">&rsaquo;</button>
                  </div>
                </div>
              ` : ''}

              ${this.statsPreset === 'custom' ? `
                <div class="mgr-stats-range-row">
                  <label class="mgr-range-lbl">С <input id="mgr-stats-from-input" type="date" value="${esc(this.statsFrom)}" class="mgr-input"></label>
                  <label class="mgr-range-lbl">По <input id="mgr-stats-to-input" type="date" value="${esc(this.statsTo)}" class="mgr-input"></label>
                  <button type="button" class="btn btn-sm btn-primary" id="mgr-stats-apply-range-btn">Применить</button>
                </div>
              ` : ''}

              <div class="input-box" style="min-height:30px;">
                <span class="input-ico">${svgIcon('search', 15)}</span>
                <input id="mgr-stats-search-inp" type="text" placeholder="Поиск инженера в статистике..." value="${esc(this.statsSearch)}">
              </div>
            </div>
          ` : ''}

          <div id="mgr-stats-summary-slot">${this._renderStatsSummaryHtml(summary)}</div>

          <div id="mgr-stats-meta-slot">${this._renderStatsMetaHtml()}</div>
        </div>

        <div class="mgr-stats-list-scroll" id="mgr-stats-list-slot">
          ${this._renderStatsEngineersListHtml(data.engineers || [])}
        </div>
      </div>
    `;
  }

  _renderStatsMetaHtml() {
    return [
      this.statsError ? `<div class="mgr-error-strip">${esc(this.statsError)}</div>` : '',
      this.statsIsFallback ? '<div class="mgr-stats-fallback-note">Показаны оперативные данные текущего снимка</div>' : ''
    ].filter(Boolean).join('');
  }

  _renderStatsEngineersListHtml(rows = []) {
    if (this.statsLoading && (!rows || rows.length === 0)) {
      return '<div class="mgr-empty-state">Загрузка статистики за период...</div>';
    }
    const q = String(this.statsSearch || '').trim().toLowerCase();
    const filtered = !q
      ? rows
      : rows.filter((r) => `${r.fio || ''} ${r.login || ''} ${r.department || ''}`.toLowerCase().includes(q));
    if (filtered.length === 0) {
      return '<div class="mgr-empty-state">По выбранным условиям инженеры не найдены.</div>';
    }
    return `
      <div class="mgr-eng-list">
        ${filtered.map((r) => `
          <button type="button" class="mgr-eng-card mgr-stats-eng-card" data-stats-eng-login="${esc(r.login)}">
            <div class="mgr-eng-card-top">
              <div class="mgr-eng-name-wrap">
                <span class="mgr-status-dot ${r.online ? 'online' : 'offline'}"></span>
                <div>
                  <div class="mgr-eng-name">${esc(r.fio || r.login)}</div>
                  <div class="mgr-eng-login">${esc(r.login)}${r.department ? ` - ${esc(r.department)}` : ''}</div>
                </div>
              </div>
              <span class="mgr-stats-total-tag">Всего: ${Number(r.totalCount) || 0}</span>
            </div>
            <div class="mgr-eng-badges">
              <span class="mgr-badge blue">В работе: ${Number(r.inProgressCount) || 0}</span>
              <span class="mgr-badge green">Выполнено: ${Number(r.completedCount) || 0}</span>
              ${Number(r.overdueCount) > 0 ? `<span class="mgr-badge red">Просрочено: ${Number(r.overdueCount)}</span>` : '<span class="mgr-badge neutral">Просрочено: 0</span>'}
            </div>
          </button>
        `).join('')}
      </div>
    `;
  }

  _patchStatsTabInPlace() {
    if (this.selectedStatsEngineerLogin) {
      this.onRequestRender();
      return;
    }
    const refreshBtn = document.getElementById('mgr-refresh-btn');
    if (refreshBtn) {
      refreshBtn.innerHTML = svgIcon('refresh', 16, this.statsLoading ? 'spin-ico' : '');
    }
    const periodLblEl = document.getElementById('mgr-stats-period-lbl');
    if (periodLblEl) {
      periodLblEl.textContent = this._getStatsActiveSummaryLabel();
    }
    const scope = this.getActiveScope() === 'ALL' ? 'all' : 'mine';
    const data = this.statsData || computeFallbackStatsFromLive(this.engineers, {
      scope,
      selectedSet: this.getSelectedSet()
    });
    const summary = data.summary || { totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0 };
    const summarySlot = document.getElementById('mgr-stats-summary-slot');
    if (summarySlot) {
      summarySlot.innerHTML = this._renderStatsSummaryHtml(summary);
      this._bindStatsSummaryToggle();
    }
    const metaSlot = document.getElementById('mgr-stats-meta-slot');
    if (metaSlot) {
      metaSlot.innerHTML = this._renderStatsMetaHtml();
    }
    const listSlot = document.getElementById('mgr-stats-list-slot');
    if (listSlot) {
      const prevScroll = listSlot.scrollTop;
      listSlot.innerHTML = this._renderStatsEngineersListHtml(data.engineers || []);
      listSlot.scrollTop = prevScroll;
      this._bindStatsListEvents();
    }
  }

  _renderHistoryFiltersHtml() {
    const today = todayRuDate();
    const yesterday = yesterdayRuDate();
    const isMineScope = this.getActiveScope() !== 'ALL';
    const selSet = this.getSelectedSet();
    const myCount = (this.engineers || []).filter((e) => selSet.has(String(e.login || '').toLowerCase())).length;
    const totalCount = (this.engineers || []).length;
    const scopedEngineers = this.getScopedHistoryEngineers();
    const defaultLabel = isMineScope ? `Мои инженеры (${myCount})` : 'Все инженеры';
    const hasFilter = Boolean(this.geoFilterLogin || this.geoFilterDate || this.geoFilterSearch);

    return `
      <div class="mgr-filters-card mgr-history-filters-card ${this.historyFiltersOpen ? 'open' : 'collapsed'}">
        <div class="mgr-history-top-strip">
          <div class="mgr-geo-scope-toggle">
            <button type="button" class="mgr-geo-scope-btn ${isMineScope ? 'active' : ''}" data-geo-scope="MINE">Мои (${myCount})</button>
            <button type="button" class="mgr-geo-scope-btn ${!isMineScope ? 'active' : ''}" data-geo-scope="ALL">Все (${totalCount})</button>
          </div>
          <div class="mgr-history-top-actions">
            <button type="button" class="mgr-geo-filter-pill" id="mgr-history-map-toggle-btn">
              <span>${this.historyMapCollapsed ? 'Показать карту' : 'Скрыть карту'}</span>
            </button>
            <button type="button" class="mgr-geo-filter-pill ${this.historyFiltersOpen || hasFilter ? 'active' : ''}" id="mgr-toggle-geo-filters-btn">
              <span>${this.historyFiltersOpen ? 'Скрыть' : (this.geoFilterDate || this.geoFilterSearch || 'Фильтр')}</span>
            </button>
            <button type="button" class="mgr-geo-filter-pill mgr-geo-export-pill" id="mgr-open-export-geo-btn" title="Выгрузить карту маршрутов и статистику">
              ${svgIcon('download', 13)}
              <span>Выгрузка</span>
            </button>
          </div>
        </div>
        <div class="mgr-filter-collapse-body">
          <div class="mgr-filter-row">
            <select id="mgr-geo-login-sel" class="mgr-select hv-select">
              <option value="">${esc(defaultLabel)}</option>
              ${scopedEngineers.map((e) => `
                <option value="${esc(e.login)}" ${this.geoFilterLogin === e.login ? 'selected' : ''}>
                  ${esc(e.fio ? `${e.fio} (${e.login})` : e.login)}
                </option>
              `).join('')}
            </select>
            <input id="mgr-geo-date-inp" type="text" class="mgr-input" placeholder="Дата (дд.мм.гггг)" value="${esc(this.geoFilterDate)}">
          </div>
          <div class="mgr-filter-row">
            <input id="mgr-geo-search-inp" type="text" class="mgr-input" placeholder="Поиск по адресу, ФИО, заявке..." value="${esc(this.geoFilterSearch)}">
          </div>
          <div class="mgr-filter-row">
            <div class="mgr-quick-dates">
              <button type="button" class="mgr-chip ${this.geoFilterDate === today ? 'active' : ''}" data-geo-date="${today}">Сегодня</button>
              <button type="button" class="mgr-chip ${this.geoFilterDate === yesterday ? 'active' : ''}" data-geo-date="${yesterday}">Вчера</button>
              <button type="button" class="mgr-chip ${!this.geoFilterDate ? 'active' : ''}" data-geo-date="">Все даты</button>
            </div>
            <button type="button" class="btn btn-sm btn-primary" id="mgr-geo-apply-btn">Показать</button>
          </div>
        </div>
      </div>
    `;
  }

  _renderHistoryTimelineHtml() {
    const items = this.getVisibleGeoHistory();
    const chronological = [...items].reverse();
    if (chronological.length === 0) return '';
    const safeIdx = Math.min(Math.max(0, this.geoPlayIndex), chronological.length - 1);
    const activePoint = chronological[safeIdx] || null;
    const addr = activePoint?.address || `${Number(activePoint?.lat || 0).toFixed(5)}, ${Number(activePoint?.lon || 0).toFixed(5)}`;
    return `
      <div class="mgr-timeline-card mgr-timeline-compact">
        <div class="mgr-timeline-head">
          <span class="mgr-timeline-badge">${safeIdx + 1}/${chronological.length}</span>
          <strong class="mgr-timeline-fio">${esc(activePoint?.fio || activePoint?.login || '')}</strong>
          <span class="mgr-timeline-time">${esc(activePoint?.createdText || '')}</span>
        </div>
        ${chronological.length > 1 ? `
          <div class="mgr-timeline-slider-row">
            <button type="button" class="mgr-step-btn" id="mgr-geo-prev-btn" ${safeIdx <= 0 ? 'disabled' : ''} title="Предыдущая точка">&lsaquo;</button>
            <input id="mgr-geo-slider" type="range" min="0" max="${Math.max(0, chronological.length - 1)}" value="${safeIdx}" class="mgr-slider">
            <button type="button" class="mgr-step-btn" id="mgr-geo-next-btn" ${safeIdx >= chronological.length - 1 ? 'disabled' : ''} title="Следующая точка">&rsaquo;</button>
          </div>
        ` : ''}
        <div class="mgr-timeline-addr-row">
          <span class="mgr-timeline-addr">${esc(addr)}</span>
          <span class="mgr-point-evt-badge">${esc(activePoint?.eventType || 'Геопозиция')}</span>
        </div>
      </div>
    `;
  }

  _renderHistoryPointsHtml() {
    const isMineScope = this.getActiveScope() !== 'ALL';
    const selSet = this.getSelectedSet();
    const items = this.getVisibleGeoHistory();
    const chronological = [...items].reverse();
    const safeIdx = chronological.length > 0 ? Math.min(Math.max(0, this.geoPlayIndex), chronological.length - 1) : 0;

    if (isMineScope && selSet.size === 0) {
      return `
        <div class="mgr-empty-state mgr-empty-mine-card">
          <strong>В списке «Мои» пока нет инженеров</strong>
          <div>Добавьте инженеров в «Мои» во вкладке «Инженеры» или выберите «Все», чтобы просматривать маршруты.</div>
          <div class="mgr-empty-mine-actions">
            <button type="button" class="mgr-team-btn" id="mgr-geo-goto-live-btn">К инженерам</button>
            <button type="button" class="btn btn-sm btn-primary" id="mgr-geo-show-all-btn">Показать всех (${(this.engineers || []).length})</button>
          </div>
        </div>
      `;
    }
    if (this.geoLoading) {
      return '<div class="mgr-empty-state">Загрузка истории маршрута...</div>';
    }
    if (items.length === 0) {
      return '<div class="mgr-empty-state">Точек геолокации за выбранный период не найдено.</div>';
    }
    return items.map((pt, idx) => {
      const chronoIdx = chronological.length - 1 - idx;
      const isCur = chronoIdx === safeIdx;
      const addr = pt.address || `${Number(pt.lat).toFixed(5)}, ${Number(pt.lon).toFixed(5)}`;
      return `
        <button type="button" class="mgr-point-row mgr-point-compact ${isCur ? 'active' : ''}" data-geo-point-idx="${chronoIdx}">
          <div class="mgr-point-line1">
            <span class="mgr-point-num ${isCur ? 'active' : ''}">${chronoIdx + 1}</span>
            <span class="mgr-point-eng">${esc(pt.fio || pt.login)}</span>
            <span class="mgr-point-time">${esc(pt.createdText || '')}</span>
          </div>
          <div class="mgr-point-line2">
            <span class="mgr-point-addr">${esc(addr)}</span>
            ${pt.ticketId ? `<span class="mgr-point-ticket">#${esc(pt.ticketId)}</span>` : ''}
            <span class="mgr-point-evt-badge">${esc(pt.eventType || 'Геопозиция')}</span>
          </div>
        </button>
      `;
    }).join('');
  }

  _renderGeoHistoryTab() {
    return `
      <div class="mgr-history-split ${this.historyMapCollapsed ? 'map-collapsed' : ''}" id="mgr-history-split">
        <div class="mgr-history-map-pane">
          <div class="mgr-layer-toggle mgr-layer-toggle-floating">
            <button type="button" class="${this.mapStyle === 'yandex' ? 'active' : ''}" data-map-style="yandex">Яндекс</button>
            <button type="button" class="${this.mapStyle === 'osm' ? 'active' : ''}" data-map-style="osm">OpenStreetMap</button>
          </div>
          <div id="mgr-history-map" class="mgr-leaflet-canvas"></div>
        </div>

        <section class="mgr-history-sidebar">
          <div id="mgr-history-filters-slot">${this._renderHistoryFiltersHtml()}</div>
          <div id="mgr-history-timeline-slot">${this._renderHistoryTimelineHtml()}</div>
          <div class="mgr-history-points-scroll">
            <div class="mgr-points-list" id="mgr-history-points-slot">
              ${this._renderHistoryPointsHtml()}
            </div>
          </div>
        </section>
      </div>
    `;
  }

  _patchHistoryInPlace() {
    const refreshBtn = document.getElementById('mgr-refresh-btn');
    if (refreshBtn) {
      refreshBtn.innerHTML = svgIcon('refresh', 16, this.geoLoading ? 'spin-ico' : '');
    }
    const splitEl = document.getElementById('mgr-history-split');
    if (splitEl) {
      const nextCls = `mgr-history-split ${this.historyMapCollapsed ? 'map-collapsed' : ''}`;
      if (splitEl.className !== nextCls) {
        splitEl.className = nextCls;
        if (!this.historyMapCollapsed) {
          setTimeout(() => { try { this._historyMap?.invalidateSize(); } catch {} }, 180);
        }
      }
    }

    const filtersSlot = document.getElementById('mgr-history-filters-slot');
    if (filtersSlot) filtersSlot.innerHTML = this._renderHistoryFiltersHtml();

    const timelineSlot = document.getElementById('mgr-history-timeline-slot');
    if (timelineSlot) timelineSlot.innerHTML = this._renderHistoryTimelineHtml();

    const pointsSlot = document.getElementById('mgr-history-points-slot');
    if (pointsSlot) pointsSlot.innerHTML = this._renderHistoryPointsHtml();

    this._bindHistoryDynamicEvents();
    if (!this.historyMapCollapsed) {
      this._mountOrUpdateHistoryMap();
    }
  }

  _renderAdminLogsTab() {
    const items = this.logs || [];
    return `
      <div class="mgr-logs-layout">
        <div class="mgr-filters-card">
          <div class="mgr-filter-row" style="justify-content:space-between;">
            <strong style="font-size:13.5px;">Журнал событий (Администратор)</strong>
            <button type="button" class="btn btn-sm btn-outline-neutral" id="mgr-logs-back-btn">
              ${svgIcon('arrowBack', 14)} К инженерам
            </button>
          </div>
          <div class="mgr-filter-row">
            <select id="mgr-log-login-sel" class="mgr-select hv-select">
              <option value="">Все пользователи</option>
              ${this.engineers.map((e) => `
                <option value="${esc(e.login)}" ${this.logFilterLogin === e.login ? 'selected' : ''}>
                  ${esc(e.fio ? `${e.fio} (${e.login})` : e.login)}
                </option>
              `).join('')}
            </select>
            <select id="mgr-log-level-sel" class="mgr-select hv-select" style="max-width:160px;">
              <option value="">Все уровни</option>
              <option value="error" ${this.logFilterLevel === 'error' ? 'selected' : ''}>Ошибки</option>
              <option value="warn" ${this.logFilterLevel === 'warn' ? 'selected' : ''}>Предупреждения</option>
              <option value="info" ${this.logFilterLevel === 'info' ? 'selected' : ''}>События</option>
            </select>
          </div>
          <div class="mgr-filter-row">
            <input id="mgr-log-search-inp" type="text" class="mgr-input" placeholder="Поиск (таймаут, ошибка сети, код ответа...)" value="${esc(this.logFilterSearch)}">
            <input id="mgr-log-date-inp" type="text" class="mgr-input" style="max-width:130px;" placeholder="дд.мм.гггг" value="${esc(this.logFilterDate)}">
          </div>
          <div class="mgr-filter-row">
            <button type="button" class="btn btn-sm btn-primary" id="mgr-log-apply-btn">Применить</button>
            <button type="button" class="btn btn-sm btn-outline-neutral" id="mgr-log-csv-btn">
              ${svgIcon('download', 15)} Скачать таблицу CSV
            </button>
          </div>
        </div>

        <div class="mgr-logs-list">
          ${this.logsLoading
            ? '<div class="mgr-empty-state">Загрузка журнала событий...</div>'
            : (items.length === 0
              ? '<div class="mgr-empty-state">Записей логов по фильтру не найдено.</div>'
              : items.map((row) => {
                const lvl = String(row.level || 'info').toLowerCase();
                const lvlLabel = lvl === 'error' ? 'ОШИБКА' : (lvl === 'warn' ? 'ВНИМАНИЕ' : 'ИНФО');
                const expanded = this.expandedLogId === row.id;
                return `
                  <div class="mgr-log-card lvl-${esc(lvl)}">
                    <button type="button" class="mgr-log-card-btn" data-toggle-log="${esc(row.id)}">
                      <div class="mgr-log-top">
                        <span class="mgr-log-lvl ${esc(lvl)}">${lvlLabel}</span>
                        <span class="mgr-log-type">${esc(row.eventType || 'Событие')}</span>
                        <span class="mgr-log-time">${esc(row.createdText || '')}</span>
                      </div>
                      <div class="mgr-log-user">
                        <strong>${esc(row.fio || row.login || 'Аноним')}</strong>
                        ${row.login ? `<span>(${esc(row.login)})</span>` : ''}
                        ${row.platform ? `<span class="mgr-log-plat">${esc(row.platform)} ${esc(row.appVersion || '')}</span>` : ''}
                      </div>
                      <div class="mgr-log-msg">${esc(row.message || '')}</div>
                    </button>
                    ${expanded ? `
                      <pre class="mgr-log-json">${esc(row.detailsJson || '{}')}</pre>
                    ` : ''}
                  </div>
                `;
              }).join(''))}
        </div>
      </div>
    `;
  }

  _bindLiveDynamicEvents() {
    document.querySelectorAll('[data-mgr-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filterChip = btn.dataset.mgrChip;
        this._notifyUiUpdate();
      });
    });
    document.querySelectorAll('[data-mgr-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectMode = false;
        this.teamScope = btn.dataset.mgrScope;
        this._notifyUiUpdate();
      });
    });
    document.getElementById('mgr-toggle-select-mode-btn')?.addEventListener('click', () => {
      if (!this.selectMode) {
        this.draftSelectedSet = this.getSelectedSet();
        this.selectMode = true;
        this.selectedEngineerLogin = '';
      } else {
        this.selectMode = false;
      }
      this._notifyUiUpdate();
    });
    document.getElementById('mgr-sync-dir-btn')?.addEventListener('click', () => {
      this._syncDirectoryNow();
    });
    document.querySelectorAll('[data-draft-check]').forEach((chk) => {
      chk.addEventListener('change', (ev) => {
        const login = String(ev.target.dataset.draftCheck || '').toLowerCase();
        if (!login) return;
        if (ev.target.checked) this.draftSelectedSet.add(login);
        else this.draftSelectedSet.delete(login);
        this._notifyUiUpdate();
      });
    });
    document.getElementById('mgr-select-visible-btn')?.addEventListener('click', () => {
      const visible = this.getFilteredEngineers();
      for (const e of visible) {
        const canon = String(e.login || '').toLowerCase();
        if (canon) this.draftSelectedSet.add(canon);
      }
      this._notifyUiUpdate();
    });
    document.getElementById('mgr-save-team-btn')?.addEventListener('click', async () => {
      const chosen = Array.from(this.draftSelectedSet);
      if (chosen.length === 0) return;
      this.selectMode = false;
      this.teamScope = 'MINE';
      await this._updateManagerPrefs(
        { filterConfigured: true, selectedLogins: chosen },
        `Сохранено своих инженеров: ${chosen.length} (остальные скрыты)`
      );
    });
    document.getElementById('mgr-show-all-team-btn')?.addEventListener('click', async () => {
      this.selectMode = false;
      this.teamScope = 'ALL';
      await this._updateManagerPrefs(
        { filterConfigured: false, selectedLogins: Array.from(this.draftSelectedSet) },
        'Отображаются все инженеры'
      );
    });
    document.querySelectorAll('[data-team-add]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const login = String(btn.dataset.teamAdd || '').toLowerCase();
        if (!login) return;
        await this._updateManagerPrefs(
          { filterConfigured: true, addLogins: [login] },
          'Инженер добавлен в «Мои»'
        );
      });
    });
    document.querySelectorAll('[data-team-hide]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const login = String(btn.dataset.teamHide || '').toLowerCase();
        if (!login) return;
        await this._updateManagerPrefs(
          { filterConfigured: true, removeLogins: [login] },
          'Инженер перемещён в «Скрытые»'
        );
      });
    });
    document.querySelectorAll('[data-select-eng]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedEngineerLogin = btn.dataset.selectEng;
        this.engDrawerStats = null;
        this.onNavigationStep?.();
        this.onRequestRender();
        this.loadEngineerDrawerStats(this.selectedEngineerLogin, this.engDrawerPeriod);
      });
    });
    document.querySelectorAll('[data-eng-drawer-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.engDrawerPeriod || 'today';
        this.loadEngineerDrawerStats(this.selectedEngineerLogin, p);
      });
    });
    document.getElementById('mgr-back-to-list-btn')?.addEventListener('click', () => {
      this.selectedEngineerLogin = '';
      this.engDrawerStats = null;
      this.onRequestRender();
    });
    document.getElementById('mgr-open-route-btn')?.addEventListener('click', (ev) => {
      const login = ev.currentTarget.dataset.routeLogin || '';
      this.geoFilterLogin = login;
      this.switchTab('GEO_HISTORY');
    });
  }

  _bindMapFloatingCardEvents() {
    document.getElementById('mgr-map-fc-close')?.addEventListener('click', () => {
      this.mapSelectedLogin = '';
      this._notifyUiUpdate();
    });
    document.getElementById('mgr-map-fc-route')?.addEventListener('click', (ev) => {
      const login = ev.currentTarget.dataset.routeLogin || '';
      this.geoFilterLogin = login;
      this.switchTab('GEO_HISTORY');
    });
    document.getElementById('mgr-map-fc-stats')?.addEventListener('click', (ev) => {
      const login = ev.currentTarget.dataset.mapStatsLogin || '';
      this.selectedStatsEngineerLogin = login;
      this.switchTab('STATS');
    });
  }

  _bindStatsSummaryToggle() {
    document.getElementById('mgr-stats-toggle-summary-btn')?.addEventListener('click', () => {
      this.statsSummaryOpen = !this.statsSummaryOpen;
      this._patchStatsTabInPlace();
    });
  }

  _bindStatsListEvents() {
    document.querySelectorAll('[data-stats-eng-login]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const login = btn.dataset.statsEngLogin;
        if (!login) return;
        this.onNavigationStep?.();
        this.loadStatsEngineerDrilldown(login);
      });
    });
  }

  _patchHistoryActivePointInPlace({ animateMap = true } = {}) {
    const items = this.getVisibleGeoHistory();
    const chronological = [...items].reverse();
    if (chronological.length === 0) return;
    const safeIdx = Math.min(Math.max(0, this.geoPlayIndex), chronological.length - 1);
    const activePoint = chronological[safeIdx] || null;
    const addr = activePoint?.address || `${Number(activePoint?.lat || 0).toFixed(5)}, ${Number(activePoint?.lon || 0).toFixed(5)}`;

    const timelineSlot = document.getElementById('mgr-history-timeline-slot');
    if (timelineSlot) {
      const badgeEl = timelineSlot.querySelector('.mgr-timeline-badge');
      if (badgeEl) badgeEl.textContent = `${safeIdx + 1}/${chronological.length}`;
      const fioEl = timelineSlot.querySelector('.mgr-timeline-fio');
      if (fioEl) fioEl.textContent = activePoint?.fio || activePoint?.login || '';
      const timeEl = timelineSlot.querySelector('.mgr-timeline-time');
      if (timeEl) timeEl.textContent = activePoint?.createdText || '';
      const addrEl = timelineSlot.querySelector('.mgr-timeline-addr');
      if (addrEl) addrEl.textContent = addr;
      const evtEl = timelineSlot.querySelector('.mgr-point-evt-badge');
      if (evtEl) evtEl.textContent = activePoint?.eventType || 'Геопозиция';
      const sliderEl = document.getElementById('mgr-geo-slider');
      if (sliderEl && Number(sliderEl.value) !== safeIdx) sliderEl.value = String(safeIdx);
      const prevBtn = document.getElementById('mgr-geo-prev-btn');
      if (prevBtn) prevBtn.disabled = safeIdx <= 0;
      const nextBtn = document.getElementById('mgr-geo-next-btn');
      if (nextBtn) nextBtn.disabled = safeIdx >= chronological.length - 1;
    }

    const pointsSlot = document.getElementById('mgr-history-points-slot');
    if (pointsSlot) {
      pointsSlot.querySelectorAll('.mgr-point-row.active').forEach((row) => {
        row.classList.remove('active');
        row.querySelector('.mgr-point-num.active')?.classList.remove('active');
      });
      const nextRow = pointsSlot.querySelector(`[data-geo-point-idx="${safeIdx}"]`);
      if (nextRow) {
        nextRow.classList.add('active');
        nextRow.querySelector('.mgr-point-num')?.classList.add('active');
      }
    }

    if (!this.historyMapCollapsed) {
      this._mountOrUpdateHistoryMap({ animateMap });
    }
  }

  _bindHistoryDynamicEvents() {
    document.getElementById('mgr-open-export-geo-btn')?.addEventListener('click', () => {
      this.openExportModal('MAP_ROUTES');
    });
    document.querySelectorAll('[data-geo-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextScope = btn.dataset.geoScope;
        if (!nextScope) return;
        this.teamScope = nextScope;
        if (nextScope !== 'ALL' && this.geoFilterLogin && !this.getSelectedSet().has(String(this.geoFilterLogin).toLowerCase())) {
          this.geoFilterLogin = '';
        }
        this.loadGeoHistory();
      });
    });
    document.getElementById('mgr-history-map-toggle-btn')?.addEventListener('click', () => {
      this.historyMapCollapsed = !this.historyMapCollapsed;
      this._notifyUiUpdate({ forceFullRender: true });
    });
    document.getElementById('mgr-geo-goto-live-btn')?.addEventListener('click', () => {
      this.switchTab('ENGINEERS');
    });
    document.getElementById('mgr-geo-show-all-btn')?.addEventListener('click', () => {
      this.teamScope = 'ALL';
      this.loadGeoHistory();
    });
    document.getElementById('mgr-toggle-geo-filters-btn')?.addEventListener('click', () => {
      this.historyFiltersOpen = !this.historyFiltersOpen;
      this._notifyUiUpdate();
    });
    document.getElementById('mgr-geo-login-sel')?.addEventListener('change', (ev) => {
      this.geoFilterLogin = ev.target.value;
      this.loadGeoHistory();
    });
    document.getElementById('mgr-geo-date-inp')?.addEventListener('input', (ev) => {
      this.geoFilterDate = ev.target.value;
    });
    document.getElementById('mgr-geo-search-inp')?.addEventListener('input', (ev) => {
      this.geoFilterSearch = ev.target.value;
    });
    document.getElementById('mgr-geo-search-inp')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        this.historyFiltersOpen = false;
        this.loadGeoHistory();
      }
    });
    document.querySelectorAll('[data-geo-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.geoFilterDate = btn.dataset.geoDate || '';
        this.loadGeoHistory();
      });
    });
    document.getElementById('mgr-geo-apply-btn')?.addEventListener('click', () => {
      this.historyFiltersOpen = false;
      this.loadGeoHistory();
    });
    document.getElementById('mgr-geo-slider')?.addEventListener('input', (ev) => {
      this.geoPlayIndex = Number(ev.target.value) || 0;
      if (this._sliderRafId != null) return;
      const run = () => {
        this._sliderRafId = null;
        if (!this._mounted || this.tab !== 'GEO_HISTORY') return;
        this._patchHistoryActivePointInPlace({ animateMap: false });
      };
      if (typeof requestAnimationFrame === 'function') {
        this._sliderRafId = requestAnimationFrame(run);
      } else {
        run();
      }
    });
    document.getElementById('mgr-geo-prev-btn')?.addEventListener('click', () => {
      this.geoPlayIndex = Math.max(0, (Number(this.geoPlayIndex) || 0) - 1);
      this._patchHistoryActivePointInPlace();
    });
    document.getElementById('mgr-geo-next-btn')?.addEventListener('click', () => {
      const total = this.getVisibleGeoHistory().length;
      this.geoPlayIndex = Math.min(Math.max(0, total - 1), (Number(this.geoPlayIndex) || 0) + 1);
      this._patchHistoryActivePointInPlace();
    });
    document.querySelectorAll('[data-geo-point-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.geoPlayIndex = Number(btn.dataset.geoPointIdx) || 0;
        this._patchHistoryActivePointInPlace();
      });
    });
  }

  bindEvents() {
    document.getElementById('mgr-settings-btn')?.addEventListener('click', () => this.onOpenSettings?.());
    document.getElementById('mgr-refresh-btn')?.addEventListener('click', () => this.refreshCurrentTab());
    document.getElementById('mgr-retry-btn')?.addEventListener('click', () => this.refreshCurrentTab());
    document.getElementById('mgr-logout-btn')?.addEventListener('click', () => this.onLogout?.());
    document.getElementById('mgr-switch-eng-btn')?.addEventListener('click', () => {
      this.destroy();
      this.onSwitchToEngineer?.();
    });

    document.querySelectorAll('[data-mgr-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.switchTab(btn.dataset.mgrTab);
      });
    });

    document.querySelectorAll('[data-map-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextStyle = btn.dataset.mapStyle;
        if (!nextStyle || nextStyle === this.mapStyle) return;
        this.mapStyle = nextStyle;
        this._destroyMaps();
        this.onRequestRender();
      });
    });

    if (this.tab === 'ENGINEERS') {
      const searchInp = document.getElementById('mgr-live-search');
      searchInp?.addEventListener('input', (ev) => {
        this.liveSearch = ev.target.value;
        this._notifyUiUpdate();
      });
      document.getElementById('mgr-clear-live-search')?.addEventListener('click', () => {
        this.liveSearch = '';
        if (searchInp) searchInp.value = '';
        this._notifyUiUpdate();
      });
      document.getElementById('mgr-toggle-eng-filters-btn')?.addEventListener('click', () => {
        this.engineersFiltersOpen = !this.engineersFiltersOpen;
        this._notifyUiUpdate();
      });
      document.getElementById('mgr-open-export-eng-btn')?.addEventListener('click', () => {
        this.openExportModal('STATS_XLSX');
      });
      this._bindLiveDynamicEvents();
      this._bindExportModalEvents();
    } else if (this.tab === 'MAP') {
      const searchInp = document.getElementById('mgr-live-search');
      searchInp?.addEventListener('input', (ev) => {
        this.liveSearch = ev.target.value;
        this._notifyUiUpdate();
      });
      document.getElementById('mgr-clear-live-search')?.addEventListener('click', () => {
        this.liveSearch = '';
        if (searchInp) searchInp.value = '';
        this._notifyUiUpdate();
      });
      document.getElementById('mgr-fit-all-btn')?.addEventListener('click', () => {
        this.mapSelectedLogin = '';
        this._hasInitialLiveFit = false;
        this._notifyUiUpdate({ recenterMap: true });
      });
      this._bindMapFloatingCardEvents();
      this._mountOrUpdateLiveMap();
      this._bindExportModalEvents();
    } else if (this.tab === 'STATS') {
      const toggleFilters = () => {
        this.statsFiltersOpen = !this.statsFiltersOpen;
        this.onRequestRender();
      };
      document.getElementById('mgr-stats-period-bar-btn')?.addEventListener('click', toggleFilters);
      document.getElementById('mgr-stats-toggle-filters-btn')?.addEventListener('click', toggleFilters);
      this._bindStatsSummaryToggle();
      document.getElementById('mgr-open-export-stats-btn')?.addEventListener('click', () => {
        this.openExportModal('STATS_XLSX');
      });
      document.getElementById('mgr-stats-drill-back')?.addEventListener('click', () => {
        this.selectedStatsEngineerLogin = '';
        this.statsEngineerDetail = null;
        this.onRequestRender();
      });
      document.querySelectorAll('[data-stats-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = btn.dataset.statsPreset || 'today';
          this.statsPreset = p;
          this.selectedStatsEngineerLogin = '';
          this.statsEngineerDetail = null;
          if (p === 'custom') {
            this.onRequestRender();
          } else {
            if (p === 'today' || p === 'yesterday_today') this.statsDay = toLocalIsoDate(new Date());
            else if (p === 'yesterday') this.statsDay = shiftIsoDateDays(toLocalIsoDate(new Date()), -1);
            this.onRequestRender();
            this.loadStats();
          }
        });
      });
      document.getElementById('mgr-stats-day-prev')?.addEventListener('click', () => {
        this.statsDay = shiftIsoDateDays(this.statsDay, -1);
        this.statsPreset = 'day';
        this.onRequestRender();
        this.loadStats();
      });
      document.getElementById('mgr-stats-day-next')?.addEventListener('click', () => {
        this.statsDay = shiftIsoDateDays(this.statsDay, 1);
        this.statsPreset = 'day';
        this.onRequestRender();
        this.loadStats();
      });
      document.getElementById('mgr-stats-day-input')?.addEventListener('change', (ev) => {
        if (ev.target.value) {
          this.statsDay = ev.target.value;
          this.statsPreset = 'day';
          this.onRequestRender();
          this.loadStats();
        }
      });
      document.getElementById('mgr-stats-from-input')?.addEventListener('change', (ev) => {
        if (ev.target.value) this.statsFrom = ev.target.value;
      });
      document.getElementById('mgr-stats-to-input')?.addEventListener('change', (ev) => {
        if (ev.target.value) this.statsTo = ev.target.value;
      });
      document.getElementById('mgr-stats-apply-range-btn')?.addEventListener('click', () => {
        this.statsPreset = 'custom';
        this.onRequestRender();
        this.loadStats();
      });
      document.querySelectorAll('[data-stats-scope]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.teamScope = btn.dataset.statsScope;
          this.onRequestRender();
          this.loadStats();
        });
      });
      document.getElementById('mgr-stats-search-inp')?.addEventListener('input', (ev) => {
        this.statsSearch = ev.target.value;
        this._patchStatsTabInPlace();
      });
      this._bindStatsListEvents();
      this._bindExportModalEvents();
    } else if (this.tab === 'GEO_HISTORY') {
      this._bindHistoryDynamicEvents();
      if (!this.historyMapCollapsed) {
        this._mountOrUpdateHistoryMap();
      }
      this._bindExportModalEvents();
    } else if (this.tab === 'ADMIN_LOGS' && isAdminRole(this.session)) {
      document.getElementById('mgr-logs-back-btn')?.addEventListener('click', () => {
        this.switchTab('ENGINEERS');
      });
      document.getElementById('mgr-log-login-sel')?.addEventListener('change', (ev) => {
        this.logFilterLogin = ev.target.value;
        this.loadAdminLogs();
      });
      document.getElementById('mgr-log-level-sel')?.addEventListener('change', (ev) => {
        this.logFilterLevel = ev.target.value;
        this.loadAdminLogs();
      });
      document.getElementById('mgr-log-search-inp')?.addEventListener('input', (ev) => {
        this.logFilterSearch = ev.target.value;
      });
      document.getElementById('mgr-log-date-inp')?.addEventListener('input', (ev) => {
        this.logFilterDate = ev.target.value;
      });
      document.getElementById('mgr-log-apply-btn')?.addEventListener('click', () => this.loadAdminLogs());
      document.getElementById('mgr-log-csv-btn')?.addEventListener('click', async () => {
        try {
          await ManagerApiClient.downloadAdminLogsCsv(
            this.session.portalBaseUrl,
            this.session.portalToken,
            {
              login: this.logFilterLogin,
              level: this.logFilterLevel,
              date: this.logFilterDate,
              search: this.logFilterSearch
            }
          );
          this.onToast?.('CSV-файл логов скачан');
        } catch (err) {
          this.onToast?.(err?.message || 'Ошибка экспорта CSV', true);
        }
      });
      document.querySelectorAll('[data-toggle-log]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.toggleLog);
          this.expandedLogId = this.expandedLogId === id ? null : id;
          this.onRequestRender();
        });
      });
    }
  }

  _buildEngineerPillIcon(L, e, selected) {
    const isOnline = Boolean(e.online ?? e.isOnline);
    const inWork = Number(e.inWorkCount) || 0;
    const overdue = Number(e.overdueCount) || 0;
    const titleTip = `${e.fio || e.login} - активных заявок в работе: ${inWork}${overdue > 0 ? `, просрочено: ${overdue}` : ''}`;
    const pillHtml = `
      <div class="mgr-map-pill ${isOnline ? 'online' : 'offline'} ${selected ? 'selected' : ''}" title="${esc(titleTip)}">
        <span class="mgr-map-pill-dot"></span>
        <span class="mgr-map-pill-name">${esc(shortSurnameLabel(e.fio, e.login))}</span>
        <span class="mgr-map-pill-cnt ${overdue > 0 ? 'overdue' : ''}" title="Активных заявок в работе: ${inWork}">${inWork}</span>
      </div>
    `;
    return L.divIcon({
      className: 'mgr-map-pill-wrap',
      html: pillHtml,
      iconSize: [140, 32],
      iconAnchor: [70, 16]
    });
  }

  _mountOrUpdateLiveMap({ recenterMap = false } = {}) {
    const el = document.getElementById('mgr-live-map');
    if (!el || typeof window === 'undefined' || !window.L) return;
    const L = window.L;
    if (this._liveMap && (this._liveMap._container !== el || this._liveMapStyle !== this.mapStyle)) {
      try { this._liveMap.remove(); } catch {}
      this._liveMap = null;
      this._liveLayerGroup = null;
      this._liveMarkersByLogin.clear();
      this._hasInitialLiveFit = false;
      this._lastSelectedMapLogin = '';
    }
    if (!this._liveMap) {
      const cfg = getLeafletTileConfig(this.mapStyle);
      this._liveMap = L.map(el, {
        crs: cfg.crs || L.CRS.EPSG3857,
        zoomControl: false,
        attributionControl: true
      }).setView([55.7558, 37.6173], 10);
      this._liveMap.attributionControl?.setPrefix(false);
      mountTileLayerWithCartoFallback(L, this._liveMap, cfg);
      this._liveLayerGroup = L.layerGroup().addTo(this._liveMap);
      this._liveMapStyle = this.mapStyle;
      setTimeout(() => { try { this._liveMap?.invalidateSize(); } catch {} }, 60);
    }

    const list = this.getMapEngineers().filter((e) => hasValidCoords(e.lastLat, e.lastLon));
    const bounds = [];
    const seen = new Set();

    for (const e of list) {
      const lat = Number(e.lastLat);
      const lon = Number(e.lastLon);
      const loginKey = String(e.login || '');
      seen.add(loginKey);
      bounds.push([lat, lon]);
      const isOnline = Boolean(e.online ?? e.isOnline);
      const selected = loginKey === this.mapSelectedLogin;
      const sig = `${shortSurnameLabel(e.fio, loginKey)}|${isOnline ? 1 : 0}|${selected ? 1 : 0}|${Number(e.inWorkCount) || 0}|${Number(e.overdueCount) || 0}`;
      const existing = this._liveMarkersByLogin.get(loginKey);

      if (existing) {
        if (Math.abs(existing.lat - lat) > 1e-7 || Math.abs(existing.lon - lon) > 1e-7) {
          existing.marker.setLatLng([lat, lon]);
          existing.lat = lat;
          existing.lon = lon;
        }
        if (existing.sig !== sig) {
          existing.marker.setIcon(this._buildEngineerPillIcon(L, e, selected));
          existing.marker.setZIndexOffset(selected ? 900 : 100);
          existing.sig = sig;
        }
      } else {
        const icon = this._buildEngineerPillIcon(L, e, selected);
        const marker = L.marker([lat, lon], { icon, zIndexOffset: selected ? 900 : 100 });
        marker.on('click', () => {
          this.mapSelectedLogin = loginKey;
          this._notifyUiUpdate();
        });
        marker.addTo(this._liveLayerGroup);
        this._liveMarkersByLogin.set(loginKey, { marker, lat, lon, sig });
      }
    }

    for (const [k, rec] of this._liveMarkersByLogin.entries()) {
      if (!seen.has(k)) {
        this._liveLayerGroup.removeLayer(rec.marker);
        this._liveMarkersByLogin.delete(k);
      }
    }

    const sel = list.find((e) => e.login === this.mapSelectedLogin);
    const selChanged = String(this.mapSelectedLogin || '') !== this._lastSelectedMapLogin;
    this._lastSelectedMapLogin = String(this.mapSelectedLogin || '');

    if (sel && (selChanged || recenterMap)) {
      this._liveMap.setView([Number(sel.lastLat), Number(sel.lastLon)], Math.max(14, this._liveMap.getZoom()), { animate: true });
    } else if ((!this._hasInitialLiveFit || recenterMap) && bounds.length > 0) {
      this._hasInitialLiveFit = true;
      if (bounds.length === 1) {
        this._liveMap.setView(bounds[0], 14);
      } else {
        this._liveMap.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
      }
    }
  }

  _mountOrUpdateHistoryMap({ animateMap = true } = {}) {
    if (this.historyMapCollapsed) return;
    const el = document.getElementById('mgr-history-map');
    if (!el || typeof window === 'undefined' || !window.L) return;
    const L = window.L;
    if (this._historyMap && (this._historyMap._container !== el || this._historyMapStyle !== this.mapStyle)) {
      try { this._historyMap.remove(); } catch {}
      this._historyMap = null;
      this._historyLayerGroup = null;
      this._historyMarkers = [];
      this._lastHistoryDataSig = '';
    }
    if (!this._historyMap) {
      const cfg = getLeafletTileConfig(this.mapStyle);
      this._historyMap = L.map(el, {
        crs: cfg.crs || L.CRS.EPSG3857,
        zoomControl: false,
        attributionControl: true
      }).setView([55.7558, 37.6173], 10);
      this._historyMap.attributionControl?.setPrefix(false);
      mountTileLayerWithCartoFallback(L, this._historyMap, cfg);
      this._historyLayerGroup = L.layerGroup().addTo(this._historyMap);
      this._historyMapStyle = this.mapStyle;
      setTimeout(() => { try { this._historyMap?.invalidateSize(); } catch {} }, 60);
    }

    const chrono = [...this.getVisibleGeoHistory()].reverse()
      .filter((pt) => hasValidCoords(pt.lat, pt.lon));
    const dataSig = chrono.map((pt) => `${pt.id || pt.createdMs || ''}:${pt.lat}:${pt.lon}`).join(';');
    const activeIdx = chrono.length > 0 ? Math.min(Math.max(0, this.geoPlayIndex), chrono.length - 1) : 0;

    if (dataSig !== this._lastHistoryDataSig) {
      this._lastHistoryDataSig = dataSig;
      this._historyLayerGroup.clearLayers();
      this._historyMarkers = [];

      if (chrono.length === 0) return;

      const byLogin = new Map();
      for (const pt of chrono) {
        const key = String(pt.login || '_');
        if (!byLogin.has(key)) byLogin.set(key, []);
        byLogin.get(key).push([Number(pt.lat), Number(pt.lon)]);
      }
      const palette = ['#1A6FB5', '#0D9488', '#7C3AED', '#EA580C', '#0284C7'];
      let colorIdx = 0;
      for (const seg of byLogin.values()) {
        if (seg.length > 1) {
          L.polyline(seg, { color: palette[colorIdx % palette.length], weight: 4, opacity: 0.85 }).addTo(this._historyLayerGroup);
        }
        colorIdx += 1;
      }

      chrono.forEach((pt, idx) => {
        const isCur = idx === activeIdx;
        const icon = L.divIcon({
          className: 'mgr-route-pin-wrap',
          html: `<div class="mgr-route-pin ${isCur ? 'active' : ''}">${idx + 1}</div>`,
          iconSize: isCur ? [28, 28] : [22, 22],
          iconAnchor: isCur ? [14, 14] : [11, 11]
        });
        const marker = L.marker([Number(pt.lat), Number(pt.lon)], { icon, zIndexOffset: isCur ? 1000 : idx });
        marker.on('click', () => {
          this.geoPlayIndex = idx;
          this._notifyUiUpdate();
        });
        marker.addTo(this._historyLayerGroup);
        this._historyMarkers.push({ marker, idx, isCur });
      });

      const activePt = chrono[activeIdx];
      if (chrono.length === 1 && activePt) {
        this._historyMap.setView([Number(activePt.lat), Number(activePt.lon)], 14);
      } else if (byLogin.size === 1) {
        this._historyMap.fitBounds(chrono.map((p) => [Number(p.lat), Number(p.lon)]), { padding: [36, 36], maxZoom: 15 });
      } else if (activePt) {
        this._historyMap.setView([Number(activePt.lat), Number(activePt.lon)], 13);
      }
      return;
    }

    for (const rec of this._historyMarkers) {
      const nextCur = rec.idx === activeIdx;
      if (rec.isCur !== nextCur) {
        rec.isCur = nextCur;
        rec.marker.setIcon(L.divIcon({
          className: 'mgr-route-pin-wrap',
          html: `<div class="mgr-route-pin ${nextCur ? 'active' : ''}">${rec.idx + 1}</div>`,
          iconSize: nextCur ? [28, 28] : [22, 22],
          iconAnchor: nextCur ? [14, 14] : [11, 11]
        }));
        rec.marker.setZIndexOffset(nextCur ? 1000 : rec.idx);
      }
    }
    this._focusHistoryPointOnMap({ animate: animateMap });
  }

  _focusHistoryPointOnMap({ animate = true } = {}) {
    if (!this._historyMap) return;
    const chrono = [...this.getVisibleGeoHistory()].reverse()
      .filter((pt) => hasValidCoords(pt.lat, pt.lon));
    if (chrono.length === 0) return;
    const activeIdx = Math.min(Math.max(0, this.geoPlayIndex), chrono.length - 1);
    const pt = chrono[activeIdx];
    if (pt) {
      const zoom = Math.max(12, this._historyMap.getZoom());
      if (animate) {
        this._historyMap.panTo([Number(pt.lat), Number(pt.lon)], { animate: true });
        if (this._historyMap.getZoom() < 12) this._historyMap.setZoom(14);
      } else {
        this._historyMap.setView([Number(pt.lat), Number(pt.lon)], zoom, { animate: false });
      }
    }
  }

  _getExportableEngineers() {
    const clean = filterExcludedEngineers(this.engineers || []);
    return [...clean].sort((a, b) => String(a.fio || a.login || '').localeCompare(String(b.fio || b.login || ''), 'ru'));
  }

  openExportModal(defaultTab = null) {
    const tabKey = defaultTab || (this.tab === 'GEO_HISTORY' ? 'MAP_ROUTES' : 'STATS_XLSX');
    const allEngineers = this._getExportableEngineers();
    const selSet = this.getSelectedSet();
    const isMineScope = this.getActiveScope() !== 'ALL';
    const initialLogins = new Set();
    if (tabKey === 'MAP_ROUTES' && this.geoFilterLogin && !isExcludedEngineerIdentity({ login: this.geoFilterLogin })) {
      initialLogins.add(String(this.geoFilterLogin).toLowerCase());
    } else if (isMineScope && selSet.size > 0) {
      for (const e of allEngineers) {
        const canon = String(e.login || '').toLowerCase();
        if (canon && selSet.has(canon)) initialLogins.add(canon);
      }
    } else {
      for (const e of allEngineers) {
        const canon = String(e.login || '').toLowerCase();
        if (canon) initialLogins.add(canon);
      }
    }

    const isSingleDayStats = this.statsPreset === 'day' && Boolean(this.statsDay);
    const todayIso = toLocalIsoDate(new Date());
    this.exportModal = {
      ...this.exportModal,
      open: true,
      tab: tabKey,
      search: '',
      selectedLogins: initialLogins,
      preset: isSingleDayStats ? 'custom' : (this.statsPreset || 'today'),
      day: this.statsDay || todayIso,
      from: isSingleDayStats ? this.statsDay : (this.statsFrom || shiftIsoDateDays(todayIso, -6)),
      to: isSingleDayStats ? this.statsDay : (this.statsTo || todayIso),
      busy: false,
      busyAction: '',
      statusText: '',
      errorText: '',
      desktopShareUrl: '',
      desktopShareLabel: ''
    };
    this.onNavigationStep?.();
    if (typeof window !== 'undefined' && window.StormModalStack?.push) {
      window.StormModalStack.push('mgr-export-modal', () => {
        if (!this.exportModal?.open) return false;
        if (this.exportModal.busy) return false;
        this.closeExportModal();
        return true;
      });
    }
    this._patchExportModalSlot();
  }

  closeExportModal() {
    if (!this.exportModal?.open) return;
    this.exportModal.open = false;
    this.exportModal.busy = false;
    this.exportModal.busyAction = '';
    this.exportModal.errorText = '';
    this.exportModal.statusText = '';
    if (typeof window !== 'undefined' && window.StormModalStack?.remove) {
      window.StormModalStack.remove('mgr-export-modal');
    }
    this._patchExportModalSlot();
  }

  _patchExportModalSlot() {
    if (typeof document === 'undefined') {
      this.onRequestRender?.();
      return;
    }
    const slot = document.getElementById('mgr-export-modal-slot');
    if (slot) {
      const bodyScroll = slot.querySelector('.mgr-export-body')?.scrollTop || 0;
      const listScroll = slot.querySelector('.mgr-export-checklist')?.scrollTop || 0;
      slot.innerHTML = this._renderExportModalHtml();
      const nextBody = slot.querySelector('.mgr-export-body');
      if (nextBody && bodyScroll > 0) nextBody.scrollTop = bodyScroll;
      const nextList = slot.querySelector('.mgr-export-checklist');
      if (nextList && listScroll > 0) nextList.scrollTop = listScroll;
      this._bindExportModalEvents();
      return;
    }
    this.onRequestRender?.();
  }

  _getExportPeriodLabel(em) {
    if (em.preset === 'day') return formatIsoToRuDate(em.day);
    if (em.preset === 'custom') return `${formatIsoToRuDate(em.from)} - ${formatIsoToRuDate(em.to)}`;
    const r = getStatsDateRangeForPreset(em.preset);
    if (r.from === r.to) return `${r.label} (${formatIsoToRuDate(r.from)})`;
    return `${r.label} (${formatIsoToRuDate(r.from)} - ${formatIsoToRuDate(r.to)})`;
  }

  _renderExportModalHtml() {
    const em = this.exportModal;
    if (!em?.open) return '';

    const allEngineers = this._getExportableEngineers();
    const selSet = this.getSelectedSet();
    const q = String(em.search || '').trim().toLowerCase();
    const visiblePickers = !q
      ? allEngineers
      : allEngineers.filter((e) => `${e.fio || ''} ${e.login || ''} ${e.department || ''}`.toLowerCase().includes(q));
    const selectedCount = Array.from(em.selectedLogins || []).filter((l) => !isExcludedEngineerIdentity({ login: l })).length;
    const presets = [
      { id: 'today', label: 'Сегодня' },
      { id: 'yesterday', label: 'Вчера' },
      { id: 'yesterday_today', label: 'Вчера и Сегодня' },
      { id: '7d', label: '7 дней' },
      { id: '30d', label: '30 дней' },
      { id: 'custom', label: 'Свой период' }
    ];

    return `
      <div class="modal-backdrop" id="mgr-export-backdrop">
        <div class="modal-sheet modal-sheet-wide mgr-export-sheet" role="dialog" aria-modal="true" aria-labelledby="mgr-export-title">
          <div class="modal-head-row mgr-export-head">
            <strong id="mgr-export-title" class="mgr-export-title">Выгрузка отчётов</strong>
            <button type="button" class="icon-btn-close" id="mgr-export-close-btn" aria-label="Закрыть">${svgIcon('close', 18)}</button>
          </div>

          <div class="mgr-export-tabs" role="tablist" aria-label="Тип выгрузки">
            <button type="button" role="tab" aria-selected="${em.tab === 'STATS_XLSX' ? 'true' : 'false'}" class="mgr-export-tab ${em.tab === 'STATS_XLSX' ? 'active' : ''}" data-export-tab="STATS_XLSX">Отчёт XLSX</button>
            <button type="button" role="tab" aria-selected="${em.tab === 'PIVOT_XLSX' ? 'true' : 'false'}" class="mgr-export-tab ${em.tab === 'PIVOT_XLSX' ? 'active' : ''}" data-export-tab="PIVOT_XLSX">Сводная XLSX</button>
            <button type="button" role="tab" aria-selected="${em.tab === 'MAP_ROUTES' ? 'true' : 'false'}" class="mgr-export-tab ${em.tab === 'MAP_ROUTES' ? 'active' : ''}" data-export-tab="MAP_ROUTES">Карта и пути</button>
          </div>

          <div class="mgr-export-body">
            <div class="mgr-export-section">
              <div class="mgr-export-sec-label">Период выгрузки</div>
              <div class="mgr-stats-presets-grid">
                ${presets.map((p) => `
                  <button type="button" class="mgr-stats-preset-btn ${em.preset === p.id ? 'active' : ''}" data-export-preset="${p.id}">
                    <span>${esc(p.label)}</span>
                  </button>
                `).join('')}
              </div>
              ${em.preset === 'custom' ? `
                <div class="mgr-stats-range-row" style="margin-top:4px;">
                  <label class="mgr-range-lbl">С <input id="mgr-export-from-inp" type="date" value="${esc(em.from)}" class="mgr-input"></label>
                  <label class="mgr-range-lbl">По <input id="mgr-export-to-inp" type="date" value="${esc(em.to)}" class="mgr-input"></label>
                </div>
              ` : ''}
            </div>

            ${em.tab === 'PIVOT_XLSX' ? `
              <div class="mgr-export-section">
                <div class="mgr-export-sec-label">Группировка в сводной таблице</div>
                <div class="hyp-option-grid">
                  <button type="button" class="hyp-option-btn ${em.groupBy === 'department' ? 'active' : ''}" data-export-groupby="department">
                    <span>По подразделениям</span>
                  </button>
                  <button type="button" class="hyp-option-btn ${em.groupBy === 'partner' ? 'active' : ''}" data-export-groupby="partner">
                    <span>По партнёрам</span>
                  </button>
                </div>
              </div>
            ` : ''}

            ${em.tab === 'MAP_ROUTES' ? `
              <div class="mgr-export-section">
                <div class="mgr-export-sec-label">Формат карты маршрутов</div>
                <div class="hyp-option-grid">
                  <button type="button" class="hyp-option-btn ${em.mapFormat === 'png' ? 'active' : ''}" data-export-mapformat="png">
                    <span>PNG-карта + статистика</span>
                  </button>
                  <button type="button" class="hyp-option-btn ${em.mapFormat === 'html' ? 'active' : ''}" data-export-mapformat="html">
                    <span>HTML-отчёт</span>
                  </button>
                </div>
              </div>
            ` : ''}

            <div class="mgr-export-section">
              <div class="mgr-export-picker-head">
                <span class="mgr-export-sec-label">Подрядчики и инженеры</span>
                <span class="mgr-export-count-badge">Выбрано: ${selectedCount}</span>
              </div>
              <div class="mgr-export-picker-tools">
                <div class="input-box" style="min-height:30px;flex:1;min-width:0;">
                  <span class="input-ico">${svgIcon('search', 14)}</span>
                  <input id="mgr-export-search-inp" type="text" placeholder="Поиск по ФИО, логину, СЦ..." value="${esc(em.search)}">
                </div>
              </div>
              <div class="mgr-export-picker-btns">
                <button type="button" class="mgr-team-btn" id="mgr-export-pick-all">Все (${allEngineers.length})</button>
                <button type="button" class="mgr-team-btn" id="mgr-export-pick-mine">Мои (${allEngineers.filter((e) => selSet.has(String(e.login || '').toLowerCase())).length})</button>
                <button type="button" class="mgr-team-btn subtle" id="mgr-export-pick-none">Сбросить</button>
              </div>
              <div class="mgr-export-checklist">
                ${visiblePickers.length === 0
                  ? '<div class="mgr-empty-state" style="padding:12px;">Подходящие инженеры не найдены.</div>'
                  : visiblePickers.map((e) => {
                    const canon = String(e.login || '').toLowerCase();
                    const checked = em.selectedLogins.has(canon);
                    return `
                      <label class="mgr-export-check-row ${checked ? 'checked' : ''}">
                        <input type="checkbox" data-export-eng-chk="${esc(canon)}" ${checked ? 'checked' : ''}>
                        <div class="mgr-export-check-meta">
                          <div class="mgr-export-check-name">${esc(e.fio || e.login)}</div>
                          <div class="mgr-export-check-sub">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : ''}</div>
                        </div>
                      </label>
                    `;
                  }).join('')}
              </div>
            </div>

            ${em.tab === 'STATS_XLSX' ? `
              <div class="mgr-export-info-card">
                <div class="mgr-export-info-row"><strong>Excel (.xlsx)</strong> - ${esc(this._getExportPeriodLabel(em))}</div>
                <div class="mgr-export-info-sub">2 листа с закреплённой шапкой, границами таблиц и автофильтром: «Сводка по инженерам» и «Детализация заявок».</div>
              </div>
            ` : ''}

            ${em.statusText ? `<div class="banner banner-sky" style="padding:8px 10px;font-size:12px;">${esc(em.statusText)}</div>` : ''}
            ${em.desktopShareUrl ? `
              <div class="banner banner-emerald" style="padding:8px 10px;font-size:12px;flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                <span>Файл сохранён на устройство</span>
                <a href="${esc(em.desktopShareUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary">${esc(em.desktopShareLabel || 'Открыть веб-версию')}</a>
              </div>
            ` : ''}
            ${em.errorText ? `<div class="banner banner-error" style="padding:8px 10px;font-size:12px;">${esc(em.errorText)}</div>` : ''}
          </div>

          <div class="mgr-export-footer">
            <button type="button" class="btn btn-primary btn-sm mgr-export-act-btn" id="mgr-export-download-btn" ${em.busy ? 'disabled' : ''}>
              ${svgIcon(em.busy && em.busyAction === 'download' ? 'refresh' : 'download', 15, em.busy && em.busyAction === 'download' ? 'spin-ico' : '')}
              <span>Скачать</span>
            </button>
            <button type="button" class="btn btn-outline btn-sm mgr-export-act-btn" id="mgr-export-telegram-btn" ${em.busy ? 'disabled' : ''}>
              ${svgIcon(em.busy && em.busyAction === 'telegram' ? 'refresh' : 'telegram', 15, em.busy && em.busyAction === 'telegram' ? 'spin-ico' : '')}
              <span>Telegram</span>
            </button>
            <button type="button" class="btn btn-outline btn-sm mgr-export-act-btn" id="mgr-export-max-btn" ${em.busy ? 'disabled' : ''}>
              ${svgIcon(em.busy && em.busyAction === 'max' ? 'refresh' : 'max', 15, em.busy && em.busyAction === 'max' ? 'spin-ico' : '')}
              <span>MAX</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  _bindExportModalEvents() {
    if (!this.exportModal?.open) return;
    const backdrop = document.getElementById('mgr-export-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop && !this.exportModal.busy) {
          this.closeExportModal();
        }
      });
    }
    document.getElementById('mgr-export-close-btn')?.addEventListener('click', () => {
      if (!this.exportModal.busy) this.closeExportModal();
    });
    document.querySelectorAll('[data-export-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.exportModal.busy) return;
        this.exportModal.tab = btn.dataset.exportTab;
        this.exportModal.errorText = '';
        this.exportModal.statusText = '';
        this.exportModal.desktopShareUrl = '';
        this._patchExportModalSlot();
      });
    });
    document.querySelectorAll('[data-export-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.exportModal.busy) return;
        const p = btn.dataset.exportPreset || 'today';
        this.exportModal.preset = p;
        if (p === 'today' || p === 'yesterday_today') this.exportModal.day = toLocalIsoDate(new Date());
        else if (p === 'yesterday') this.exportModal.day = shiftIsoDateDays(toLocalIsoDate(new Date()), -1);
        this.exportModal.errorText = '';
        this._patchExportModalSlot();
      });
    });
    document.getElementById('mgr-export-from-inp')?.addEventListener('change', (ev) => {
      if (ev.target.value) this.exportModal.from = ev.target.value;
    });
    document.getElementById('mgr-export-to-inp')?.addEventListener('change', (ev) => {
      if (ev.target.value) this.exportModal.to = ev.target.value;
    });
    document.querySelectorAll('[data-export-groupby]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.exportModal.groupBy = btn.dataset.exportGroupby === 'partner' ? 'partner' : 'department';
        this._patchExportModalSlot();
      });
    });
    document.querySelectorAll('[data-export-mapformat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.exportModal.mapFormat = btn.dataset.exportMapformat === 'html' ? 'html' : 'png';
        this._patchExportModalSlot();
      });
    });
    document.getElementById('mgr-export-search-inp')?.addEventListener('input', (ev) => {
      this.exportModal.search = ev.target.value;
      const listEl = document.querySelector('.mgr-export-checklist');
      if (listEl) {
        const allEngineers = this._getExportableEngineers();
        const q = String(this.exportModal.search || '').trim().toLowerCase();
        const visiblePickers = !q
          ? allEngineers
          : allEngineers.filter((e) => `${e.fio || ''} ${e.login || ''} ${e.department || ''}`.toLowerCase().includes(q));
        listEl.innerHTML = visiblePickers.length === 0
          ? '<div class="mgr-empty-state" style="padding:12px;">Подходящие инженеры не найдены.</div>'
          : visiblePickers.map((e) => {
            const canon = String(e.login || '').toLowerCase();
            const checked = this.exportModal.selectedLogins.has(canon);
            return `
              <label class="mgr-export-check-row ${checked ? 'checked' : ''}">
                <input type="checkbox" data-export-eng-chk="${esc(canon)}" ${checked ? 'checked' : ''}>
                <div class="mgr-export-check-meta">
                  <div class="mgr-export-check-name">${esc(e.fio || e.login)}</div>
                  <div class="mgr-export-check-sub">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : ''}</div>
                </div>
              </label>
            `;
          }).join('');
        this._bindExportCheckboxEvents();
      }
    });
    document.getElementById('mgr-export-pick-all')?.addEventListener('click', () => {
      const all = this._getExportableEngineers();
      this.exportModal.selectedLogins = new Set(all.map((e) => String(e.login || '').toLowerCase()).filter(Boolean));
      this._patchExportModalSlot();
    });
    document.getElementById('mgr-export-pick-mine')?.addEventListener('click', () => {
      const selSet = this.getSelectedSet();
      const all = this._getExportableEngineers();
      this.exportModal.selectedLogins = new Set(
        all.map((e) => String(e.login || '').toLowerCase()).filter((l) => l && selSet.has(l))
      );
      this._patchExportModalSlot();
    });
    document.getElementById('mgr-export-pick-none')?.addEventListener('click', () => {
      this.exportModal.selectedLogins = new Set();
      this._patchExportModalSlot();
    });
    this._bindExportCheckboxEvents();

    document.getElementById('mgr-export-download-btn')?.addEventListener('click', () => this._runExportAction('download'));
    document.getElementById('mgr-export-telegram-btn')?.addEventListener('click', () => this._runExportAction('telegram'));
    document.getElementById('mgr-export-max-btn')?.addEventListener('click', () => this._runExportAction('max'));
  }

  _bindExportCheckboxEvents() {
    document.querySelectorAll('[data-export-eng-chk]').forEach((chk) => {
      chk.addEventListener('change', (ev) => {
        const login = String(ev.target.dataset.exportEngChk || '').toLowerCase();
        if (!login) return;
        if (ev.target.checked) this.exportModal.selectedLogins.add(login);
        else this.exportModal.selectedLogins.delete(login);
        const row = ev.target.closest('.mgr-export-check-row');
        if (row) row.classList.toggle('checked', ev.target.checked);
        const count = Array.from(this.exportModal.selectedLogins).filter((l) => !isExcludedEngineerIdentity({ login: l })).length;
        const badge = document.querySelector('.mgr-export-count-badge');
        if (badge) {
          badge.textContent = `Выбрано: ${count}`;
        }
      });
    });
  }

  _buildFallbackRoutesPayload(selectedLogins = []) {
    const selSet = new Set((selectedLogins || []).map((x) => String(x || '').toLowerCase()));
    const engineers = this._getExportableEngineers().filter((e) => (
      selSet.size === 0 || selSet.has(String(e.login || '').toLowerCase())
    ));
    const rawPts = filterExcludedEngineers(this.geoHistory || []);
    const ptsByLogin = new Map();
    for (const pt of rawPts) {
      const key = String(pt.login || '').toLowerCase();
      if (!key) continue;
      if (selSet.size > 0 && !selSet.has(key)) continue;
      if (!hasValidCoords(pt.lat, pt.lon)) continue;
      if (!ptsByLogin.has(key)) ptsByLogin.set(key, []);
      ptsByLogin.get(key).push(pt);
    }
    const routes = engineers.map((e) => {
      const key = String(e.login || '').toLowerCase();
      const pts = [...(ptsByLogin.get(key) || [])].reverse();
      if (pts.length === 0 && hasValidCoords(e.lastLat, e.lastLon)) {
        pts.push({
          login: e.login,
          fio: e.fio || e.login,
          lat: Number(e.lastLat),
          lon: Number(e.lastLon),
          address: e.lastAddress || '',
          createdText: e.lastGeoText || ''
        });
      }
      let distKm = 0;
      for (let i = 1; i < pts.length; i += 1) {
        distKm += haversineKm(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
      }
      return {
        login: e.login,
        fio: e.fio || e.login,
        department: e.department || '',
        points: pts,
        pointCount: pts.length,
        distanceKm: Number(distKm.toFixed(2)),
        totalCount: Number(e.totalCount ?? ((Number(e.inWorkCount) || 0) + (Number(e.completedCount) || 0))) || 0,
        inProgressCount: Number(e.inWorkCount) || 0,
        completedCount: Number(e.completedCount) || 0,
        overdueCount: Number(e.overdueCount) || 0
      };
    });
    const stats = sanitizeStatsPayload(this.statsData || computeFallbackStatsFromLive(engineers, { scope: 'all' }));
    return { routes, engineers: stats.engineers || engineers, stats };
  }

  async _renderRoutesMapCanvasPngBlob(routesPayload, periodLabel) {
    if (typeof document === 'undefined') {
      throw new Error('Отрисовка карты доступна только в браузере');
    }
    const palette = ['#1A6FB5', '#0D9488', '#7C3AED', '#EA580C', '#DC2626', '#0284C7', '#16A34A', '#D97706'];
    const sourceRoutes = Array.isArray(routesPayload?.routes) && routesPayload.routes.length > 0
      ? routesPayload.routes
      : (Array.isArray(routesPayload?.engineers) ? routesPayload.engineers : []);
    const rawRoutes = filterExcludedEngineers(sourceRoutes);
    const statsRows = filterExcludedEngineers(routesPayload?.stats?.engineers || routesPayload?.engineers || []);
    const statsByLogin = new Map(statsRows.map((r) => [String(r.login || '').toLowerCase(), r]));
    const pickRouteColor = (rawColor, idx) => (
      typeof rawColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rawColor.trim())
        ? rawColor.trim()
        : palette[idx % palette.length]
    );

    const normalizedRoutes = rawRoutes.map((r, idx) => {
      const key = String(r.login || '').toLowerCase();
      const st = statsByLogin.get(key) || {};
      const pts = (Array.isArray(r.points) ? r.points : []).filter((p) => hasValidCoords(p.lat, p.lon));
      let distKm = Number(r.distanceKm);
      if (!Number.isFinite(distKm)) {
        distKm = 0;
        for (let i = 1; i < pts.length; i += 1) {
          distKm += haversineKm(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
        }
      }
      const parsedPointCount = Number(r.pointCount);
      return {
        login: r.login || '',
        fio: r.fio || st.fio || r.login || 'Инженер',
        department: r.department || st.department || '',
        color: pickRouteColor(r.color, idx),
        points: pts,
        pointCount: Number.isFinite(parsedPointCount) ? parsedPointCount : pts.length,
        distanceKm: Number(distKm.toFixed(2)),
        totalCount: Number(r.totalCount ?? st.totalCount ?? ((Number(st.inProgressCount) || 0) + (Number(st.completedCount) || 0))) || 0,
        inProgressCount: Number(r.inProgressCount ?? st.inProgressCount) || 0,
        completedCount: Number(r.completedCount ?? st.completedCount) || 0,
        overdueCount: Number(r.overdueCount ?? st.overdueCount) || 0
      };
    });

    const tableRows = normalizedRoutes.length > 0
      ? normalizedRoutes
      : statsRows.map((st, idx) => ({
        login: st.login || '',
        fio: st.fio || st.login || 'Инженер',
        department: st.department || '',
        color: pickRouteColor(st.color, idx),
        points: [],
        pointCount: 0,
        distanceKm: 0,
        totalCount: Number(st.totalCount) || 0,
        inProgressCount: Number(st.inProgressCount) || 0,
        completedCount: Number(st.completedCount) || 0,
        overdueCount: Number(st.overdueCount) || 0
      }));

    const shownRows = tableRows.slice(0, 24);
    const width = 1200;
    const headerH = 86;
    const mapX = 30;
    const mapY = headerH + 16;
    const mapW = width - 60;
    const mapH = 540;
    const rowH = 30;
    const tableTop = mapY + mapH + 28;
    const tableHeight = (shownRows.length + 2) * rowH + 36;
    const height = Math.max(760, tableTop + tableHeight + 28);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Не удалось создать графический контекст Canvas');

    const allPts = [];
    for (const r of normalizedRoutes) {
      for (const p of r.points) allPts.push([Number(p.lat), Number(p.lon)]);
    }

    let minLat = 55.65;
    let maxLat = 55.86;
    let minLon = 37.45;
    let maxLon = 37.78;
    if (allPts.length > 0) {
      minLat = Math.min(...allPts.map((p) => p[0]));
      maxLat = Math.max(...allPts.map((p) => p[0]));
      minLon = Math.min(...allPts.map((p) => p[1]));
      maxLon = Math.max(...allPts.map((p) => p[1]));
      const latPad = Math.max(0.008, (maxLat - minLat) * 0.16);
      const lonPad = Math.max(0.012, (maxLon - minLon) * 0.16);
      minLat -= latPad;
      maxLat += latPad;
      minLon -= lonPad;
      maxLon += lonPad;
    }

    const latToWorldY = (lat, zoom) => {
      const sin = Math.sin((lat * Math.PI) / 180);
      const clamped = Math.min(Math.max(sin, -0.9999), 0.9999);
      const n = 256 * (2 ** zoom);
      return (0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI)) * n;
    };
    const lonToWorldX = (lon, zoom) => ((lon + 180) / 360) * 256 * (2 ** zoom);

    let zoom = 11;
    for (let z = 16; z >= 5; z -= 1) {
      const dx = Math.abs(lonToWorldX(maxLon, z) - lonToWorldX(minLon, z));
      const dy = Math.abs(latToWorldY(minLat, z) - latToWorldY(maxLat, z));
      if (dx <= mapW * 0.88 && dy <= mapH * 0.88) {
        zoom = z;
        break;
      }
    }

    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;
    const centerWx = lonToWorldX(centerLon, zoom);
    const centerWy = latToWorldY(centerLat, zoom);
    const project = (lat, lon) => ({
      x: mapX + mapW / 2 + (lonToWorldX(lon, zoom) - centerWx),
      y: mapY + mapH / 2 + (latToWorldY(lat, zoom) - centerWy)
    });

    const loadTile = (tx, ty) => new Promise((resolve) => {
      if (typeof Image === 'undefined') { resolve(null); return; }
      const nTiles = 2 ** zoom;
      const wrappedX = ((tx % nTiles) + nTiles) % nTiles;
      if (ty < 0 || ty >= nTiles) { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let done = false;
      const finish = (res) => {
        if (done) return;
        done = true;
        clearTimeout(tm);
        resolve(res);
      };
      const tm = setTimeout(() => finish(null), 2400);
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
    });

    const worldLeft = centerWx - mapW / 2;
    const worldTop = centerWy - mapH / 2;
    const txMin = Math.floor(worldLeft / 256);
    const txMax = Math.floor((worldLeft + mapW) / 256);
    const tyMin = Math.floor(worldTop / 256);
    const tyMax = Math.floor((worldTop + mapH) / 256);
    const tileJobs = [];
    for (let tx = txMin; tx <= txMax && tileJobs.length < 24; tx += 1) {
      for (let ty = tyMin; ty <= tyMax && tileJobs.length < 24; ty += 1) {
        tileJobs.push(loadTile(tx, ty).then((img) => ({ tx, ty, img })));
      }
    }
    const loadedTiles = await Promise.all(tileJobs);

    const drawReport = (allowTiles) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      const grad = ctx.createLinearGradient(0, 0, width, headerH);
      grad.addColorStop(0, '#1A6FB5');
      grad.addColorStop(0.6, '#2894D1');
      grad.addColorStop(1, '#38B3DF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, headerH);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 24px "Segoe UI", sans-serif';
      ctx.fillText('IntraService Mobile - Карта маршрутов и статистика', 30, 38);
      ctx.font = '500 14px "Segoe UI", sans-serif';
      ctx.fillText(`Период: ${periodLabel} | Инженеров: ${tableRows.length} | Сформировано: ${new Date().toLocaleString('ru-RU')}`, 30, 64);

      ctx.save();
      ctx.beginPath();
      ctx.rect(mapX, mapY, mapW, mapH);
      ctx.clip();

      ctx.fillStyle = '#EEF5FB';
      ctx.fillRect(mapX, mapY, mapW, mapH);

      // Offline coordinate grid fallback
      ctx.strokeStyle = 'rgba(26, 111, 181, 0.12)';
      ctx.lineWidth = 1;
      for (let gx = mapX; gx <= mapX + mapW; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, mapY);
        ctx.lineTo(gx, mapY + mapH);
        ctx.stroke();
      }
      for (let gy = mapY; gy <= mapY + mapH; gy += 60) {
        ctx.beginPath();
        ctx.moveTo(mapX, gy);
        ctx.lineTo(mapX + mapW, gy);
        ctx.stroke();
      }

      if (allowTiles) {
        for (const t of loadedTiles) {
          if (!t.img) continue;
          const dx = mapX + (t.tx * 256 - worldLeft);
          const dy = mapY + (t.ty * 256 - worldTop);
          try {
            ctx.drawImage(t.img, dx, dy, 256, 256);
          } catch {}
        }
      }

      // Routes + markers
      for (const r of normalizedRoutes) {
        if (r.points.length === 0) continue;
        const ptsPx = r.points.map((p) => project(Number(p.lat), Number(p.lon)));
        if (ptsPx.length > 1) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(ptsPx[0].x, ptsPx[0].y);
          for (let i = 1; i < ptsPx.length; i += 1) ctx.lineTo(ptsPx[i].x, ptsPx[i].y);
          ctx.stroke();

          ctx.strokeStyle = r.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(ptsPx[0].x, ptsPx[0].y);
          for (let i = 1; i < ptsPx.length; i += 1) ctx.lineTo(ptsPx[i].x, ptsPx[i].y);
          ctx.stroke();
        }
        ptsPx.forEach((pt, i) => {
          const isLast = i === ptsPx.length - 1;
          ctx.fillStyle = isLast ? r.color : '#FFFFFF';
          ctx.strokeStyle = isLast ? '#FFFFFF' : r.color;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isLast ? 7 : 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        const endPt = ptsPx[ptsPx.length - 1];
        const label = `${shortSurnameLabel(r.fio, r.login)} (${r.distanceKm} км)`;
        ctx.font = '700 12px "Segoe UI", sans-serif';
        const tw = ctx.measureText(label).width;
        const lx = Math.min(Math.max(mapX + 6, endPt.x + 10), mapX + mapW - tw - 16);
        const ly = Math.min(Math.max(mapY + 20, endPt.y - 8), mapY + mapH - 12);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 1.5;
        ctx.fillRect(lx - 5, ly - 13, tw + 10, 18);
        ctx.strokeRect(lx - 5, ly - 13, tw + 10, 18);
        ctx.fillStyle = '#0F172A';
        ctx.fillText(label, lx, ly);
      }

      if (allPts.length === 0) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.font = '700 16px "Segoe UI", sans-serif';
        ctx.fillText('GPS-координаты за выбранный период отсутствуют', mapX + 24, mapY + 42);
      }

      // Map legend box
      const legendItems = normalizedRoutes.slice(0, 8);
      if (legendItems.length > 0) {
        const legW = 310;
        const legH = 26 + legendItems.length * 20;
        const legX = mapX + 12;
        const legY = mapY + mapH - legH - 12;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.93)';
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.fillRect(legX, legY, legW, legH);
        ctx.strokeRect(legX, legY, legW, legH);
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 12px "Segoe UI", sans-serif';
        ctx.fillText('Легенда маршрутов:', legX + 10, legY + 17);
        legendItems.forEach((item, i) => {
          const ry = legY + 34 + i * 20;
          ctx.fillStyle = item.color;
          ctx.fillRect(legX + 10, ry - 9, 12, 10);
          ctx.fillStyle = '#000000';
          ctx.font = '600 11.5px "Segoe UI", sans-serif';
          const txt = `${shortSurnameLabel(item.fio, item.login)} - ${item.pointCount} т., ${item.distanceKm} км`;
          ctx.fillText(txt.slice(0, 38), legX + 28, ry);
        });
      }

      ctx.restore();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mapX, mapY, mapW, mapH);

      // Statistics table below map
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 16px "Segoe UI", sans-serif';
      ctx.fillText('Сводная статистика по инженерам', mapX, tableTop - 8);

      const cols = [
        { label: 'Инженер', w: 290, align: 'left' },
        { label: 'Подразделение', w: 210, align: 'left' },
        { label: 'Всего', w: 95, align: 'right' },
        { label: 'В работе', w: 105, align: 'right' },
        { label: 'Выполнено', w: 115, align: 'right' },
        { label: 'Просрочено', w: 115, align: 'right' },
        { label: 'Точек GPS', w: 105, align: 'right' },
        { label: 'Пробег (км)', w: 105, align: 'right' }
      ];

      const drawRow = (y, vals, { isHeader = false, isTotal = false, zebra = false, color = '' } = {}) => {
        ctx.fillStyle = isHeader ? '#E2E8F0' : (isTotal ? '#E7F3FC' : (zebra ? '#F8FAFC' : '#FFFFFF'));
        ctx.fillRect(mapX, y, mapW, rowH);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.strokeRect(mapX, y, mapW, rowH);

        let cx = mapX;
        cols.forEach((col, ci) => {
          if (ci > 0) {
            ctx.beginPath();
            ctx.moveTo(cx, y);
            ctx.lineTo(cx, y + rowH);
            ctx.stroke();
          }
          ctx.fillStyle = '#000000';
          ctx.font = (isHeader || isTotal) ? '700 12px "Segoe UI", sans-serif' : '500 12px "Segoe UI", sans-serif';
          let text = String(vals[ci] ?? '');
          if (ci === 0 && color && !isHeader && !isTotal) {
            ctx.fillStyle = color;
            ctx.fillRect(cx + 8, y + 9, 10, 12);
            ctx.fillStyle = '#000000';
            ctx.fillText(text.slice(0, 34), cx + 24, y + 19);
          } else if (col.align === 'right' && !isHeader) {
            const w = ctx.measureText(text).width;
            ctx.fillText(text, cx + col.w - w - 10, y + 19);
          } else if (isHeader) {
            const w = ctx.measureText(text).width;
            ctx.fillText(text, cx + Math.max(8, (col.w - w) / 2), y + 19);
          } else {
            ctx.fillText(text.slice(0, 28), cx + 8, y + 19);
          }
          cx += col.w;
        });
      };

      drawRow(tableTop, cols.map((c) => c.label), { isHeader: true });
      const totals = { total: 0, inProg: 0, done: 0, overdue: 0, pts: 0, km: 0 };
      shownRows.forEach((r, idx) => {
        totals.total += r.totalCount;
        totals.inProg += r.inProgressCount;
        totals.done += r.completedCount;
        totals.overdue += r.overdueCount;
        totals.pts += r.pointCount;
        totals.km += r.distanceKm;
        drawRow(tableTop + rowH * (idx + 1), [
          r.fio,
          r.department || '-',
          r.totalCount,
          r.inProgressCount,
          r.completedCount,
          r.overdueCount,
          r.pointCount,
          r.distanceKm.toFixed(1)
        ], { zebra: idx % 2 === 1, color: r.color });
      });
      drawRow(tableTop + rowH * (shownRows.length + 1), [
        `Итого (${shownRows.length})`,
        '',
        totals.total,
        totals.inProg,
        totals.done,
        totals.overdue,
        totals.pts,
        totals.km.toFixed(1)
      ], { isTotal: true });
    };

    const toBlobAsync = () => new Promise((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('Не удалось сформировать PNG-изображение'));
      }, 'image/png');
    });

    drawReport(true);
    try {
      return await toBlobAsync();
    } catch {
      drawReport(false);
      return await toBlobAsync();
    }
  }

  _triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }

  async _deliverExportFile({ blob, filename, mimeType, title, target }) {
    if (target === 'telegram' || target === 'max') {
      const targetName = target === 'telegram' ? 'Telegram' : 'MAX';
      const canUseFileShare = typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        typeof File !== 'undefined';
      if (canUseFileShare) {
        try {
          const file = new File([blob], filename, { type: mimeType || blob.type || 'application/octet-stream' });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title,
              text: `${title} (${filename})`
            });
            this.onToast?.(`Файл отправлен через меню «Поделиться» (${targetName})`);
            return { sharedNatively: true };
          }
        } catch (err) {
          if (err?.name === 'AbortError') {
            return { cancelled: true };
          }
        }
      }
      this._triggerBlobDownload(blob, filename);
      this.onToast?.(`Файл «${filename}» скачан - прикрепите его в ${targetName}`);
      return {
        sharedNatively: false,
        webUrl: target === 'telegram' ? 'https://web.telegram.org/' : 'https://web.max.ru/',
        webLabel: target === 'telegram' ? 'Открыть Telegram Web' : 'Открыть MAX Web'
      };
    }

    this._triggerBlobDownload(blob, filename);
    this.onToast?.(`Файл «${filename}» сохранён`);
    return { downloaded: true };
  }

  async _runExportAction(target = 'download') {
    const em = this.exportModal;
    if (!em?.open || em.busy) return;

    const baseUrl = this.session?.portalBaseUrl;
    const token = this.session?.portalToken;
    if (!baseUrl || !token) {
      em.errorText = 'Не настроен адрес сервера VPS или отсутствует сессия менеджера';
      this._patchExportModalSlot();
      return;
    }

    const selectedLogins = sanitizeExportLogins(Array.from(em.selectedLogins || []));
    if (selectedLogins.length === 0) {
      em.errorText = 'Выберите хотя бы одного подрядчика или инженера для выгрузки';
      this._patchExportModalSlot();
      return;
    }

    const todayIso = toLocalIsoDate(new Date());
    const dateTag = em.preset === 'custom'
      ? `${em.from}_${em.to}`
      : (em.preset === 'day'
        ? em.day
        : (em.preset === 'yesterday'
          ? shiftIsoDateDays(todayIso, -1)
          : (em.preset === 'yesterday_today' || em.preset === '2d'
            ? `${shiftIsoDateDays(todayIso, -1)}_${todayIso}`
            : todayIso)));
    const periodLabel = this._getExportPeriodLabel(em);
    const commonParams = {
      preset: em.preset,
      day: em.day,
      from: em.from,
      to: em.to,
      scope: 'all',
      logins: selectedLogins
    };

    em.busy = true;
    em.busyAction = target;
    em.errorText = '';
    em.statusText = 'Формирование файла отчёта...';
    em.desktopShareUrl = '';
    em.desktopShareLabel = '';
    this._patchExportModalSlot();

    try {
      let blob;
      let filename;
      let mimeType;
      let title;

      if (em.tab === 'STATS_XLSX') {
        const url = ManagerApiClient.buildExportStatsXlsxUrl(baseUrl, commonParams);
        const dl = await ManagerApiClient.downloadExportBlob(url, token);
        blob = dl.blob;
        filename = dl.filename || `intraservice-stats-${dateTag}.xlsx`;
        mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        title = `Отчёт IntraService (${periodLabel})`;
      } else if (em.tab === 'PIVOT_XLSX') {
        const url = ManagerApiClient.buildExportPivotXlsxUrl(baseUrl, {
          ...commonParams,
          groupBy: em.groupBy
        });
        const dl = await ManagerApiClient.downloadExportBlob(url, token);
        blob = dl.blob;
        filename = dl.filename || `intraservice-pivot-${dateTag}.xlsx`;
        mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        title = `Сводная таблица IntraService (${periodLabel})`;
      } else if (em.mapFormat === 'html') {
        const url = ManagerApiClient.buildExportMapReportHtmlUrl(baseUrl, commonParams);
        const dl = await ManagerApiClient.downloadExportBlob(url, token);
        blob = dl.blob;
        filename = dl.filename || `intraservice-routes-map-${dateTag}.html`;
        mimeType = 'text/html';
        title = `Карта маршрутов IntraService (${periodLabel})`;
      } else {
        let routesPayload = null;
        try {
          routesPayload = await ManagerApiClient.fetchExportRoutesData(baseUrl, token, commonParams);
        } catch (err) {
          if (err?.status === 401) throw err;
          routesPayload = this._buildFallbackRoutesPayload(selectedLogins);
        }
        blob = await this._renderRoutesMapCanvasPngBlob(routesPayload, periodLabel);
        filename = `intraservice-routes-map-${dateTag}.png`;
        mimeType = 'image/png';
        title = `Карта маршрутов и статистика (${periodLabel})`;
      }

      const delivery = await this._deliverExportFile({ blob, filename, mimeType, title, target });
      em.busy = false;
      em.busyAction = '';
      em.statusText = delivery.cancelled ? 'Отправка отменена' : `Готово: ${filename}`;
      if (delivery.webUrl) {
        em.desktopShareUrl = delivery.webUrl;
        em.desktopShareLabel = delivery.webLabel;
      }
      this._patchExportModalSlot();
    } catch (err) {
      em.busy = false;
      em.busyAction = '';
      em.statusText = '';
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      em.errorText = err?.message || 'Не удалось выполнить выгрузку';
      this._patchExportModalSlot();
      this.onToast?.(em.errorText, true);
    }
  }
}

export function executeBackNavigationStep({
  state,
  managerPortal = null,
  closeActiveModal = null,
  onClearTooltip = null,
  onExitDetail = null,
  onSwitchListTab = null,
  onSwitchWorkspace = null,
  onRootHint = null
} = {}) {
  if (!state) return { handled: false, reason: 'NO_STATE' };

  if (state.modal) {
    closeActiveModal?.();
    return { handled: true, reason: 'MODAL' };
  }

  if (state.activeStatusTooltip) {
    state.activeStatusTooltip = null;
    onClearTooltip?.();
    return { handled: true, reason: 'TOOLTIP' };
  }

  if (state.screen === 'MANAGER_PORTAL' && managerPortal) {
    if (managerPortal.exportModal?.open) {
      managerPortal.closeExportModal();
      return { handled: true, reason: 'EXPORT_MODAL' };
    }
    if (
      managerPortal.selectMode ||
      managerPortal.selectedStatsEngineerLogin ||
      managerPortal.selectedEngineerLogin ||
      managerPortal.mapSelectedLogin
    ) {
      if (managerPortal.popBackStep()) {
        return { handled: true, reason: 'MANAGER_DRAWER' };
      }
    }
  }

  if (state.screen === 'DETAIL') {
    onExitDetail?.();
    return { handled: true, reason: 'DETAIL_TO_LIST' };
  }

  if (state.screen === 'MANAGER_PORTAL' && managerPortal) {
    if (Array.isArray(managerPortal.tabBackStack) && managerPortal.tabBackStack.length > 0) {
      if (managerPortal.popBackStep()) {
        return { handled: true, reason: 'MANAGER_TAB' };
      }
    }
  }

  if (state.screen === 'LIST' && Array.isArray(state.listTabBackStack)) {
    while (state.listTabBackStack.length > 0) {
      const prevTab = state.listTabBackStack.pop();
      if (prevTab && prevTab !== state.selectedTab) {
        onSwitchListTab?.(prevTab);
        return { handled: true, reason: 'LIST_TAB' };
      }
    }
  }

  if (
    state.previousWorkspaceScreen &&
    state.previousWorkspaceScreen !== state.screen &&
    (state.screen === 'MANAGER_PORTAL' || state.screen === 'LIST')
  ) {
    const targetScreen = state.previousWorkspaceScreen;
    state.previousWorkspaceScreen = null;
    onSwitchWorkspace?.(targetScreen);
    return { handled: true, reason: 'WORKSPACE_MODE' };
  }

  onRootHint?.('Вы на главном экране. Для выхода нажмите «Выйти»');
  return { handled: false, reason: 'ROOT' };
}

export function pushListTabBackHistory(state, nextTab) {
  if (!state || !nextTab || nextTab === state.selectedTab) return false;
  if (!Array.isArray(state.listTabBackStack)) state.listTabBackStack = [];
  if (state.listTabBackStack[state.listTabBackStack.length - 1] !== state.selectedTab) {
    state.listTabBackStack.push(state.selectedTab);
    if (state.listTabBackStack.length > 20) state.listTabBackStack.shift();
  }
  return true;
}
