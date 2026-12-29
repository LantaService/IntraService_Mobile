import { esc, fetchJsonWithTimeout, normalizePortalBaseUrl } from './constants.js';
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
  const scoped = (engineers || []).filter((e) => {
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
      engineers: Array.isArray(res.data?.engineers) ? res.data.engineers : [],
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
    return res.data;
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
    return res.data.items || [];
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
    return res.data.items || [];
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
  constructor({ onRequestRender, onLogout, onUnauthorized, onSwitchToEngineer, onOpenSettings, onToast }) {
    this.onRequestRender = onRequestRender;
    this.onLogout = onLogout;
    this.onUnauthorized = onUnauthorized;
    this.onSwitchToEngineer = onSwitchToEngineer;
    this.onOpenSettings = onOpenSettings;
    this.onToast = onToast;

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

    this.statsPreset = 'today'; // today | yesterday | 7d | 30d | day | custom
    this.statsDay = todayIso;
    this.statsFrom = shiftIsoDateDays(todayIso, -6);
    this.statsTo = todayIso;
    this.statsSearch = '';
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

  switchTab(nextTab) {
    if (!nextTab) return;
    if (nextTab === 'ADMIN_LOGS' && !isAdminRole(this.session)) return;
    if (this.tab === nextTab) return;
    this._destroyMaps();
    this.tab = nextTab;
    this.onRequestRender?.();
    this.refreshCurrentTab();
  }

  focusActiveSearch() {
    if (this.tab === 'ENGINEERS' || this.tab === 'MAP') {
      const inp = document.getElementById('mgr-live-search');
      if (inp) { inp.focus(); return true; }
    } else if (this.tab === 'STATS') {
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
      this.engineers = live.engineers || [];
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
      this.statsData = data;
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
      const scoped = isMineOnly
        ? items.filter((pt) => selSet.has(String(pt.login || '').toLowerCase()))
        : items;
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
    const all = this.engineers || [];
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
      ? (this.engineers || [])
      : this.getScopedEngineers('MINE');
    const list = mapBase.filter((e) => this._matchesSearchAndStatus(e));
    if (this.mapSelectedLogin && !list.some((e) => e.login === this.mapSelectedLogin)) {
      const sel = (this.engineers || []).find((e) => e.login === this.mapSelectedLogin);
      if (sel) list.push(sel);
    }
    return list;
  }

  getScopedHistoryEngineers() {
    if (this.getActiveScope() === 'ALL') return this.engineers || [];
    const selSet = this.getSelectedSet();
    return (this.engineers || []).filter((e) => selSet.has(String(e.login || '').toLowerCase()));
  }

  getVisibleGeoHistory() {
    const raw = this.geoHistory || [];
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

  _renderStatsTab() {
    const scope = this.getActiveScope() === 'ALL' ? 'all' : 'mine';
    const selSet = this.getSelectedSet();
    const myCount = (this.engineers || []).filter((e) => selSet.has(String(e.login || '').toLowerCase())).length;
    const totalCount = (this.engineers || []).length;
    const data = this.statsData || computeFallbackStatsFromLive(this.engineers, {
      scope,
      selectedSet: selSet
    });
    const summary = data.summary || { engineerCount: 0, totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0 };
    const presets = [
      { id: 'today', label: 'Сегодня' },
      { id: 'yesterday', label: 'Вчера' },
      { id: '7d', label: '7 дней' },
      { id: '30d', label: '30 дней' },
      { id: 'custom', label: 'Свой период' }
    ];
    const displayDayRu = formatIsoToRuDate(this.statsDay);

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
          <div class="mgr-stats-presets-grid" role="group" aria-label="Выбор периода">
            ${presets.map((p) => `
              <button type="button" class="mgr-stats-preset-btn ${this.statsPreset === p.id ? 'active' : ''}" data-stats-preset="${p.id}">
                <span>${esc(p.label)}</span>
              </button>
            `).join('')}
          </div>

          <div class="mgr-stats-day-row">
            <div class="mgr-day-stepper">
              <button type="button" class="mgr-step-btn" id="mgr-stats-day-prev" title="Предыдущий день" aria-label="Предыдущий день">&lsaquo;</button>
              <label class="mgr-day-picker-wrap" for="mgr-stats-day-input">
                ${svgIcon('calendar', 14)}
                <span>${esc(displayDayRu)}</span>
                <input id="mgr-stats-day-input" type="date" value="${esc(this.statsDay)}" class="mgr-day-native-input" aria-label="Выбрать день">
              </label>
              <button type="button" class="mgr-step-btn" id="mgr-stats-day-next" title="Следующий день" aria-label="Следующий день">&rsaquo;</button>
            </div>
            <div class="mgr-geo-scope-toggle">
              <button type="button" class="mgr-geo-scope-btn ${scope === 'mine' ? 'active' : ''}" data-stats-scope="MINE">Мои (${myCount})</button>
              <button type="button" class="mgr-geo-scope-btn ${scope === 'all' ? 'active' : ''}" data-stats-scope="ALL">Все (${totalCount})</button>
            </div>
          </div>

          ${this.statsPreset === 'custom' ? `
            <div class="mgr-stats-range-row">
              <label class="mgr-range-lbl">С <input id="mgr-stats-from-input" type="date" value="${esc(this.statsFrom)}" class="mgr-input"></label>
              <label class="mgr-range-lbl">По <input id="mgr-stats-to-input" type="date" value="${esc(this.statsTo)}" class="mgr-input"></label>
              <button type="button" class="btn btn-sm btn-primary" id="mgr-stats-apply-range-btn">Применить</button>
            </div>
          ` : ''}

          <div class="mgr-kpi-grid-2x2" id="mgr-stats-kpi-slot">
            <div class="mgr-kpi-tile"><span class="mgr-kpi-lbl">Всего заявок</span><strong class="mgr-kpi-val">${Number(summary.totalCount) || 0}</strong></div>
            <div class="mgr-kpi-tile tone-blue"><span class="mgr-kpi-lbl">В работе</span><strong class="mgr-kpi-val">${Number(summary.inProgressCount) || 0}</strong></div>
            <div class="mgr-kpi-tile tone-green"><span class="mgr-kpi-lbl">Выполнено</span><strong class="mgr-kpi-val">${Number(summary.completedCount) || 0}</strong></div>
            <div class="mgr-kpi-tile tone-red"><span class="mgr-kpi-lbl">Просрочено</span><strong class="mgr-kpi-val">${Number(summary.overdueCount) || 0}</strong></div>
          </div>

          <div class="input-box" style="min-height:30px;">
            <span class="input-ico">${svgIcon('search', 15)}</span>
            <input id="mgr-stats-search-inp" type="text" placeholder="Поиск инженера в статистике..." value="${esc(this.statsSearch)}">
          </div>

          ${this.statsError ? `<div class="mgr-error-strip">${esc(this.statsError)}</div>` : ''}
          ${this.statsIsFallback ? '<div class="mgr-stats-fallback-note">Показаны оперативные данные текущего снимка</div>' : ''}
        </div>

        <div class="mgr-stats-list-scroll" id="mgr-stats-list-slot">
          ${this._renderStatsEngineersListHtml(data.engineers || [])}
        </div>
      </div>
    `;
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
    const scope = this.getActiveScope() === 'ALL' ? 'all' : 'mine';
    const data = this.statsData || computeFallbackStatsFromLive(this.engineers, {
      scope,
      selectedSet: this.getSelectedSet()
    });
    const summary = data.summary || { totalCount: 0, inProgressCount: 0, completedCount: 0, overdueCount: 0 };
    const kpiSlot = document.getElementById('mgr-stats-kpi-slot');
    if (kpiSlot) {
      kpiSlot.innerHTML = `
        <div class="mgr-kpi-tile"><span class="mgr-kpi-lbl">Всего заявок</span><strong class="mgr-kpi-val">${Number(summary.totalCount) || 0}</strong></div>
        <div class="mgr-kpi-tile tone-blue"><span class="mgr-kpi-lbl">В работе</span><strong class="mgr-kpi-val">${Number(summary.inProgressCount) || 0}</strong></div>
        <div class="mgr-kpi-tile tone-green"><span class="mgr-kpi-lbl">Выполнено</span><strong class="mgr-kpi-val">${Number(summary.completedCount) || 0}</strong></div>
        <div class="mgr-kpi-tile tone-red"><span class="mgr-kpi-lbl">Просрочено</span><strong class="mgr-kpi-val">${Number(summary.overdueCount) || 0}</strong></div>
      `;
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
          <div style="display:flex;align-items:center;gap:5px;">
            <button type="button" class="mgr-geo-filter-pill" id="mgr-history-map-toggle-btn">
              <span>${this.historyMapCollapsed ? 'Показать карту' : 'Скрыть карту'}</span>
            </button>
            <button type="button" class="mgr-geo-filter-pill ${this.historyFiltersOpen || hasFilter ? 'active' : ''}" id="mgr-toggle-geo-filters-btn">
              <span>${this.historyFiltersOpen ? 'Скрыть' : (this.geoFilterDate || this.geoFilterSearch || 'Фильтр')}</span>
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
      this._destroyMaps();
      this.geoFilterLogin = login;
      this.tab = 'GEO_HISTORY';
      this.onRequestRender();
      this.loadGeoHistory();
    });
  }

  _bindMapFloatingCardEvents() {
    document.getElementById('mgr-map-fc-close')?.addEventListener('click', () => {
      this.mapSelectedLogin = '';
      this._notifyUiUpdate();
    });
    document.getElementById('mgr-map-fc-route')?.addEventListener('click', (ev) => {
      const login = ev.currentTarget.dataset.routeLogin || '';
      this._destroyMaps();
      this.geoFilterLogin = login;
      this.tab = 'GEO_HISTORY';
      this.onRequestRender();
      this.loadGeoHistory();
    });
    document.getElementById('mgr-map-fc-stats')?.addEventListener('click', (ev) => {
      const login = ev.currentTarget.dataset.mapStatsLogin || '';
      this._destroyMaps();
      this.selectedStatsEngineerLogin = login;
      this.tab = 'STATS';
      this.onRequestRender();
      this.loadStats();
    });
  }

  _bindStatsListEvents() {
    document.querySelectorAll('[data-stats-eng-login]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const login = btn.dataset.statsEngLogin;
        if (!login) return;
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
      this._bindLiveDynamicEvents();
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
    } else if (this.tab === 'STATS') {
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
            if (p === 'today') this.statsDay = toLocalIsoDate(new Date());
            else if (p === 'yesterday') this.statsDay = shiftIsoDateDays(toLocalIsoDate(new Date()), -1);
            this.loadStats();
          }
        });
      });
      document.getElementById('mgr-stats-day-prev')?.addEventListener('click', () => {
        this.statsDay = shiftIsoDateDays(this.statsDay, -1);
        this.statsPreset = 'day';
        this.loadStats();
      });
      document.getElementById('mgr-stats-day-next')?.addEventListener('click', () => {
        this.statsDay = shiftIsoDateDays(this.statsDay, 1);
        this.statsPreset = 'day';
        this.loadStats();
      });
      document.getElementById('mgr-stats-day-input')?.addEventListener('change', (ev) => {
        if (ev.target.value) {
          this.statsDay = ev.target.value;
          this.statsPreset = 'day';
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
        this.loadStats();
      });
      document.querySelectorAll('[data-stats-scope]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.teamScope = btn.dataset.statsScope;
          this.loadStats();
        });
      });
      document.getElementById('mgr-stats-search-inp')?.addEventListener('input', (ev) => {
        this.statsSearch = ev.target.value;
        this._patchStatsTabInPlace();
      });
      this._bindStatsListEvents();
    } else if (this.tab === 'GEO_HISTORY') {
      this._bindHistoryDynamicEvents();
      if (!this.historyMapCollapsed) {
        this._mountOrUpdateHistoryMap();
      }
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
}
