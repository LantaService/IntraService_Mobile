import { normalizePortalBaseUrl } from './constants.js';
import { headerWaveRibbonSvg, svgIcon } from './icons.js';

function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 12000) {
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

export const ManagerApiClient = {
  async checkConfig(baseUrl) {
    const base = normalizePortalBaseUrl(baseUrl);
    if (!base) throw new Error('Укажите адрес сервера VPS');
    const res = await fetchJsonWithTimeout(`${base}/api/app-config`, { method: 'GET' }, 7000);
    if (!res.ok || !res.data?.ok) {
      throw new Error(res.data?.error || `Сервер ответил HTTP ${res.status}`);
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
      const err = new Error(res.data?.error || `Ошибка сервера (HTTP ${res.status})`);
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
    if (!res.ok) throw new Error(res.data?.error || `HTTP ${res.status}`);
    return {
      engineers: Array.isArray(res.data?.engineers) ? res.data.engineers : [],
      managerPrefs: res.data?.managerPrefs || { filterConfigured: false, selectedLogins: [] },
      directoryMeta: res.data?.directoryMeta || null
    };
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
    if (!res.ok) throw new Error(res.data?.error || `HTTP ${res.status}`);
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
    if (!res.ok) throw new Error(res.data?.error || `HTTP ${res.status}`);
    return res.data || { ok: false };
  },

  async fetchGeoHistory(baseUrl, token, { login = '', search = '', date = '', limit = 500 } = {}) {
    const base = normalizePortalBaseUrl(baseUrl);
    const qs = new URLSearchParams();
    if (login) qs.set('login', login);
    if (search) qs.set('search', search);
    if (date) qs.set('date', date);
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
    if (!res.ok) throw new Error(res.data?.error || `HTTP ${res.status}`);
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
    if (!res.ok) throw new Error(res.data?.error || `HTTP ${res.status}`);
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
    if (!resp.ok) throw new Error(`Не удалось скачать CSV (HTTP ${resp.status})`);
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
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${now.getFullYear()}`;
}

function yesterdayRuDate() {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

function getLeafletTileConfig(mapStyle) {
  if (mapStyle === 'yandex') {
    return {
      crs: window.L?.CRS?.EPSG3395,
      url: 'https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=2&lang=ru_RU',
      attribution: 'Яндекс Карты'
    };
  }
  return {
    crs: window.L?.CRS?.EPSG3857,
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: 'OpenStreetMap'
  };
}

export class ManagerPortalController {
  constructor({ onRequestRender, onLogout, onUnauthorized, onSwitchToEngineer, onToast }) {
    this.onRequestRender = onRequestRender;
    this.onLogout = onLogout;
    this.onUnauthorized = onUnauthorized;
    this.onSwitchToEngineer = onSwitchToEngineer;
    this.onToast = onToast;

    this.session = null;
    this.tab = 'LIVE'; // LIVE | GEO_HISTORY | ADMIN_LOGS
    this.mapStyle = 'yandex'; // yandex | osm
    this.sheetMode = 'HALF'; // PEEK | HALF | FULL
    this.filterChip = 'ALL'; // ALL | ONLINE | OVERDUE | OFFLINE
    this.liveSearch = '';
    this.selectedEngineerLogin = '';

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

    this._liveMap = null;
    this._liveMapStyle = null;
    this._liveLayerGroup = null;
    this._historyMap = null;
    this._historyMapStyle = null;
    this._historyLayerGroup = null;
    this._pollTimer = null;
    this._mounted = false;
  }

  activate(session) {
    this.session = session;
    if (!isAdminRole(session) && this.tab === 'ADMIN_LOGS') {
      this.tab = 'LIVE';
    }
    this._mounted = true;
    this.startPolling();
    this.refreshCurrentTab();
  }

  destroy() {
    this._mounted = false;
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    this._destroyMaps();
  }

  _destroyMaps() {
    if (this._liveMap) {
      try { this._liveMap.remove(); } catch {}
      this._liveMap = null;
      this._liveLayerGroup = null;
      this._liveMapStyle = null;
    }
    if (this._historyMap) {
      try { this._historyMap.remove(); } catch {}
      this._historyMap = null;
      this._historyLayerGroup = null;
      this._historyMapStyle = null;
    }
  }

  startPolling() {
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = setInterval(() => {
      if (!this._mounted || !this.session || this.tab !== 'LIVE') return;
      this.loadLive({ silent: true });
    }, 15000);
  }

  _formatNowHm() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  async refreshCurrentTab() {
    if (this.tab === 'LIVE') {
      await this.loadLive({ silent: false });
    } else if (this.tab === 'GEO_HISTORY') {
      await this.loadGeoHistory();
    } else if (this.tab === 'ADMIN_LOGS' && isAdminRole(this.session)) {
      await this.loadAdminLogs();
    }
  }

  async loadLive({ silent = false } = {}) {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken) {
      this.error = 'Не настроен адрес сервера VPS';
      this.onRequestRender();
      return;
    }
    if (!silent) {
      this.loading = true;
      this.error = null;
      this.onRequestRender();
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
      this.onRequestRender();
    } catch (err) {
      this.loading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      if (!silent) {
        this.error = err?.message || 'Не удалось загрузить карту инженеров';
        this.onRequestRender();
      }
    }
  }

  async loadGeoHistory() {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken) return;
    this.geoLoading = true;
    this.error = null;
    this.onRequestRender();
    try {
      const items = await ManagerApiClient.fetchGeoHistory(
        this.session.portalBaseUrl,
        this.session.portalToken,
        {
          login: this.geoFilterLogin,
          date: this.geoFilterDate,
          search: this.geoFilterSearch,
          limit: 500
        }
      );
      this.geoHistory = items;
      this.geoPlayIndex = items.length > 0 ? items.length - 1 : 0;
      this.geoLoading = false;
      this.onRequestRender();
    } catch (err) {
      this.geoLoading = false;
      if (err?.status === 401) {
        this.destroy();
        this.onUnauthorized?.();
        return;
      }
      this.error = err?.message || 'Не удалось загрузить историю геолокации';
      this.onRequestRender();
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
      if (!this.managerPrefs?.filterConfigured && selSet.size === 0) return all;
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
    const mapBase = (this.managerPrefs?.filterConfigured && scope !== 'ALL')
      ? this.getScopedEngineers('MINE')
      : (this.engineers || []);
    const list = mapBase.filter((e) => this._matchesSearchAndStatus(e));
    if (this.selectedEngineerLogin && !list.some((e) => e.login === this.selectedEngineerLogin)) {
      const sel = (this.engineers || []).find((e) => e.login === this.selectedEngineerLogin);
      if (sel) list.push(sel);
    }
    return list;
  }

  async _updateManagerPrefs(payload, successToast = '') {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken || this.savingPrefs) return;
    this.savingPrefs = true;
    this.onRequestRender();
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
      this.onRequestRender();
    } catch (err) {
      this.savingPrefs = false;
      this.onToast?.(err?.message || 'Не удалось сохранить список инженеров', true);
      this.onRequestRender();
    }
  }

  async _syncDirectoryNow() {
    if (!this.session?.portalBaseUrl || !this.session?.portalToken || this.syncingDirectory) return;
    this.syncingDirectory = true;
    this.onRequestRender();
    try {
      const res = await ManagerApiClient.syncDirectory(this.session.portalBaseUrl, this.session.portalToken);
      this.syncingDirectory = false;
      if (res?.ok) {
        this.onToast?.(`Синхронизировано инженеров из IntraService: ${res.totalCount ?? res.syncedCount ?? 0}`);
        await this.loadLive({ silent: true });
      } else {
        this.onToast?.(res?.error || 'Не удалось обновить список инженеров', true);
        this.onRequestRender();
      }
    } catch (err) {
      this.syncingDirectory = false;
      this.onToast?.(err?.message || 'Ошибка синхронизации с IntraService', true);
      this.onRequestRender();
    }
  }

  renderHtml() {
    const s = this.session || {};
    const isAdmin = isAdminRole(s);
    const activeTeam = this.managerPrefs?.filterConfigured ? this.getScopedEngineers('MINE') : (this.engineers || []);
    const totalCount = activeTeam.length;
    const onlineCount = activeTeam.filter((e) => Boolean(e.online ?? e.isOnline)).length;
    const overdueCount = activeTeam.reduce((acc, e) => acc + (Number(e.overdueCount) || 0), 0);
    const roleLabel = isAdmin ? 'Администратор' : 'Отдел менеджера';

    return `
      <div class="mgr-shell">
        <header class="intra-header mgr-header">
          ${headerWaveRibbonSvg()}
          <div class="header-row">
            <div class="header-left">
              <div class="avatar-circle mgr-avatar">
                ${svgIcon('map', 20)}
                <span class="avatar-dot"></span>
              </div>
              <div class="header-title-wrap">
                <div class="header-title">Отдел менеджера</div>
                <div class="header-subtitle">${esc(s.displayName || s.login || roleLabel)}</div>
                <div class="mgr-header-pills">
                  <span class="mgr-live-pill">Онлайн: ${onlineCount} / ${totalCount}</span>
                  ${overdueCount > 0 ? `<span class="mgr-overdue-pill">Просрочено: ${overdueCount}</span>` : ''}
                  ${this.lastUpdated ? `<span class="mgr-time-pill">${esc(this.lastUpdated)}</span>` : ''}
                </div>
              </div>
            </div>
            <div class="header-actions">
              ${isManagerRole(s) ? `
                <button type="button" class="mgr-switch-eng-btn" id="mgr-switch-eng-btn" title="Переключиться в режим инженера (свои заявки)">
                  ${svgIcon('build', 15)} <span>Режим инженера</span>
                </button>
              ` : ''}
              <button type="button" class="icon-btn-header" id="mgr-refresh-btn" title="Обновить">
                ${svgIcon('refresh', 20, (this.loading || this.geoLoading || this.logsLoading) ? 'spin-ico' : '')}
              </button>
              <button type="button" class="icon-btn-header" id="mgr-logout-btn" title="Выйти">
                ${svgIcon('logout', 20)}
              </button>
            </div>
          </div>
        </header>

        ${this.error ? `
          <div class="mgr-error-strip">
            <span>${esc(this.error)}</span>
            <button type="button" id="mgr-retry-btn" class="btn btn-sm btn-outline-red">Повторить</button>
          </div>
        ` : ''}

        <main class="mgr-main">
          ${this.tab === 'LIVE' ? this._renderLiveTab() : ''}
          ${this.tab === 'GEO_HISTORY' ? this._renderGeoHistoryTab() : ''}
          ${this.tab === 'ADMIN_LOGS' && isAdmin ? this._renderAdminLogsTab() : ''}
        </main>

        <nav class="mgr-bottom-nav" role="tablist" aria-label="Навигация Отдела менеджера">
          <button type="button" class="mgr-nav-item ${this.tab === 'LIVE' ? 'active' : ''}" data-mgr-tab="LIVE">
            ${svgIcon('map', 21)}
            <span>Карта</span>
          </button>
          <button type="button" class="mgr-nav-item ${this.tab === 'GEO_HISTORY' ? 'active' : ''}" data-mgr-tab="GEO_HISTORY">
            ${svgIcon('history', 21)}
            <span>История GPS</span>
          </button>
          ${isAdmin ? `
            <button type="button" class="mgr-nav-item ${this.tab === 'ADMIN_LOGS' ? 'active' : ''}" data-mgr-tab="ADMIN_LOGS">
              ${svgIcon('terminal', 21)}
              <span>Логи</span>
            </button>
          ` : ''}
        </nav>
      </div>
    `;
  }

  _renderLiveTab() {
    const filtered = this.getFilteredEngineers();
    const selectedEng = (!this.selectMode && this.selectedEngineerLogin)
      ? this.engineers.find((e) => e.login === this.selectedEngineerLogin) || null
      : null;

    const selSet = this.getSelectedSet();
    const allCount = this.engineers.length;
    const myCount = this.engineers.filter((e) => selSet.has(String(e.login || '').toLowerCase())).length;
    const hiddenCount = Math.max(0, allCount - myCount);
    const activeScope = this.getActiveScope();
    const statusBase = (this.managerPrefs?.filterConfigured && activeScope !== 'ALL')
      ? this.getScopedEngineers('MINE')
      : this.engineers;

    const chips = [
      { key: 'ALL', label: `Все (${statusBase.length})` },
      { key: 'ONLINE', label: `Онлайн (${statusBase.filter((e) => Boolean(e.online ?? e.isOnline)).length})` },
      { key: 'OVERDUE', label: `Просрочка (${statusBase.filter((e) => Number(e.overdueCount) > 0).length})` },
      { key: 'OFFLINE', label: `Офлайн (${statusBase.filter((e) => !Boolean(e.online ?? e.isOnline)).length})` }
    ];

    return `
      <div class="mgr-live-layout sheet-${this.sheetMode.toLowerCase()}">
        <div class="mgr-map-pane">
          <div class="mgr-map-overlay-top">
            <div class="mgr-map-search-box">
              <span class="input-ico">${svgIcon('search', 16)}</span>
              <input id="mgr-live-search" type="text" placeholder="ФИО, логин, СЦ, подрядчик, адрес..." value="${esc(this.liveSearch)}">
              ${this.liveSearch ? `<button type="button" id="mgr-clear-live-search" class="mgr-clear-btn">${svgIcon('close', 14)}</button>` : ''}
            </div>
            <div class="mgr-layer-toggle">
              <button type="button" class="${this.mapStyle === 'yandex' ? 'active' : ''}" data-map-style="yandex">Яндекс</button>
              <button type="button" class="${this.mapStyle === 'osm' ? 'active' : ''}" data-map-style="osm">OSM</button>
            </div>
          </div>
          <div class="mgr-chips-overlay">
            ${chips.map((c) => `
              <button type="button" class="mgr-chip ${this.filterChip === c.key ? 'active' : ''}" data-mgr-chip="${c.key}">${esc(c.label)}</button>
            `).join('')}
          </div>
          <div id="mgr-live-map" class="mgr-leaflet-canvas"></div>
        </div>

        <section class="mgr-sheet">
          <div class="mgr-sheet-handle-bar" id="mgr-sheet-cycle-btn" title="Изменить высоту панели">
            <span class="mgr-sheet-grabber"></span>
            <div class="mgr-sheet-bar-row">
              <strong>${selectedEng ? esc(selectedEng.fio || selectedEng.login) : (this.selectMode ? `Выбор своих (${this.draftSelectedSet.size})` : `Инженеры (${filtered.length})`)}</strong>
              <span class="mgr-sheet-size-hint">${this.sheetMode === 'FULL' ? 'Свернуть' : (this.sheetMode === 'PEEK' ? 'Развернуть' : 'Полный экран')}</span>
            </div>
          </div>

          ${!selectedEng ? `
            <div class="mgr-team-toolbar">
              <div class="mgr-team-scope-tabs">
                <button type="button" class="mgr-scope-tab ${!this.selectMode && activeScope === 'MINE' ? 'active' : ''}" data-mgr-scope="MINE">Мои (${myCount})</button>
                <button type="button" class="mgr-scope-tab ${!this.selectMode && activeScope === 'HIDDEN' ? 'active' : ''}" data-mgr-scope="HIDDEN">Скрытые (${hiddenCount})</button>
                <button type="button" class="mgr-scope-tab ${!this.selectMode && activeScope === 'ALL' ? 'active' : ''}" data-mgr-scope="ALL">Все (${allCount})</button>
              </div>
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
              ${!this.selectMode && !this.managerPrefs?.filterConfigured && allCount > 0 ? `
                <div class="mgr-team-hint">
                  Отметьте своих инженеров, чтобы скрыть остальных. Любого инженера всегда можно добавить обратно во вкладке «Скрытые».
                </div>
              ` : ''}
              ${!this.selectMode && activeScope === 'HIDDEN' ? `
                <div class="mgr-team-hint">
                  Нажмите «+ Добавить» рядом с инженером, чтобы перенести его в «Мои».
                </div>
              ` : ''}
            </div>
          ` : ''}

          <div class="mgr-sheet-body">
            ${selectedEng ? this._renderSelectedEngineerDetail(selectedEng) : this._renderEngineersList(filtered)}
          </div>

          ${this.selectMode ? `
            <div class="mgr-select-footer">
              <button type="button" class="btn btn-outline-neutral btn-sm" id="mgr-select-visible-btn" ${this.savingPrefs || filtered.length === 0 ? 'disabled' : ''}>Выбрать видимых (${filtered.length})</button>
              <button type="button" class="btn btn-primary btn-sm" style="flex:1;" id="mgr-save-team-btn" ${this.savingPrefs || this.draftSelectedSet.size === 0 ? 'disabled' : ''}>
                ${this.savingPrefs ? 'Сохранение...' : `Сохранить (${this.draftSelectedSet.size}) и скрыть остальных`}
              </button>
              ${this.managerPrefs?.filterConfigured ? `
                <button type="button" class="btn btn-outline-neutral btn-sm" id="mgr-show-all-team-btn" ${this.savingPrefs ? 'disabled' : ''}>Всех</button>
              ` : ''}
            </div>
          ` : ''}
        </section>
      </div>
    `;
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
            <div class="mgr-empty-sub">Нажмите «Отметить своих» или перейдите во вкладку «Скрытые» / «Все», чтобы добавить нужных сотрудников.</div>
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
              ? 'Нажмите «Обновить из Интры», чтобы загрузить список Подрядчиков и СЦ.'
              : 'Для загрузки обновлённого списка Подрядчиков и СЦ нажмите «Выйти» в правом верхнем углу и войдите снова.')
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
            <div class="mgr-eng-card ${e.login === this.selectedEngineerLogin ? 'selected' : ''}" data-select-eng="${esc(e.login)}" role="button" tabindex="0">
              <div class="mgr-eng-card-top">
                <div class="mgr-eng-name-wrap">
                  <span class="mgr-status-dot ${isOnline ? 'online' : 'offline'}"></span>
                  <div>
                    <div class="mgr-eng-name">${esc(e.fio || e.login)}</div>
                    <div class="mgr-eng-login">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : (e.platform ? ` - ${esc(e.platform)}` : '')}</div>
                  </div>
                </div>
                <div class="mgr-eng-right-col">
                  ${actionBtnHtml}
                  <div class="mgr-eng-time">${esc(e.lastGeoText || (isOnline ? 'Онлайн' : 'Нет GPS'))}</div>
                </div>
              </div>
              <div class="mgr-eng-addr">${esc(e.lastAddress || (hasValidCoords(e.lastLat, e.lastLon) ? `${Number(e.lastLat).toFixed(5)}, ${Number(e.lastLon).toFixed(5)}` : 'GPS ещё не передавался'))}</div>
              <div class="mgr-eng-badges">
                <span class="mgr-badge blue">В работе: ${Number(e.inWorkCount) || 0}</span>
                ${Number(e.overdueCount) > 0 ? `<span class="mgr-badge red">Просрочено: ${Number(e.overdueCount)}</span>` : ''}
                <span class="mgr-badge green">Выполнено: ${Number(e.completedCount) || 0}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  _renderSelectedEngineerDetail(e) {
    const tickets = Array.isArray(e.tickets) ? e.tickets : [];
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
            <span class="mgr-status-dot ${e.online ? 'online' : 'offline'}"></span>
            <strong>${e.online ? 'Онлайн на линии' : 'Офлайн'}</strong>
            <span style="margin-left:auto;font-size:12px;color:var(--text-secondary);">${esc(e.lastGeoText || 'Нет данных')}</span>
          </div>
          <div class="mgr-geo-addr">${esc(e.lastAddress || 'Адрес не определён')}</div>
          <div class="mgr-geo-meta">
            ${e.lastLat != null ? `<span>GPS: ${Number(e.lastLat).toFixed(5)}, ${Number(e.lastLon).toFixed(5)}</span>` : '<span>Координат нет</span>'}
            ${e.lastAccuracy != null ? `<span>Точность: ±${Math.round(Number(e.lastAccuracy))} м</span>` : ''}
          </div>
        </div>

        <div class="mgr-tickets-head">
          <span>Заявки инженера (${tickets.length})</span>
          <span class="mgr-tickets-sub">Только просмотр</span>
        </div>

        ${tickets.length === 0
          ? '<div class="mgr-empty-state" style="padding:14px;">Активных заявок в снимке нет.</div>'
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

  _renderGeoHistoryTab() {
    const items = this.geoHistory || [];
    const chronological = [...items].reverse();
    const safeIdx = chronological.length > 0 ? Math.min(Math.max(0, this.geoPlayIndex), chronological.length - 1) : 0;
    const activePoint = chronological[safeIdx] || null;
    const today = todayRuDate();
    const yesterday = yesterdayRuDate();

    return `
      <div class="mgr-history-layout">
        <div class="mgr-filters-card">
          <div class="mgr-filter-row">
            <select id="mgr-geo-login-sel" class="mgr-select">
              <option value="">Все инженеры</option>
              ${this.engineers.map((e) => `
                <option value="${esc(e.login)}" ${this.geoFilterLogin === e.login ? 'selected' : ''}>
                  ${esc(e.fio ? `${e.fio} (${e.login})` : e.login)}
                </option>
              `).join('')}
            </select>
            <input id="mgr-geo-date-inp" type="text" class="mgr-input" placeholder="Дата (dd.MM.yyyy)" value="${esc(this.geoFilterDate)}">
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

        <div class="mgr-history-map-wrap">
          <div class="mgr-layer-toggle mgr-layer-toggle-floating">
            <button type="button" class="${this.mapStyle === 'yandex' ? 'active' : ''}" data-map-style="yandex">Яндекс</button>
            <button type="button" class="${this.mapStyle === 'osm' ? 'active' : ''}" data-map-style="osm">OSM</button>
          </div>
          <div id="mgr-history-map" class="mgr-leaflet-canvas"></div>
        </div>

        ${chronological.length > 0 ? `
          <div class="mgr-timeline-card">
            <div class="mgr-timeline-head">
              <strong>Точка ${safeIdx + 1} из ${chronological.length}</strong>
              <span class="mgr-timeline-time">${esc(activePoint?.createdText || '')}</span>
            </div>
            <input id="mgr-geo-slider" type="range" min="0" max="${Math.max(0, chronological.length - 1)}" value="${safeIdx}" class="mgr-slider">
            <div class="mgr-timeline-callout">
              <div><strong>${esc(activePoint?.fio || activePoint?.login || '')}</strong> - ${esc(activePoint?.eventType || 'GPS')}</div>
              <div>${esc(activePoint?.address || `${Number(activePoint?.lat || 0).toFixed(5)}, ${Number(activePoint?.lon || 0).toFixed(5)}`)}</div>
            </div>
          </div>
        ` : ''}

        <div class="mgr-points-list">
          ${this.geoLoading
            ? '<div class="mgr-empty-state">Загрузка истории маршрута...</div>'
            : (items.length === 0
              ? '<div class="mgr-empty-state">Точек геолокации за выбранный период не найдено.</div>'
              : items.map((pt, idx) => {
                const chronoIdx = chronological.length - 1 - idx;
                const isCur = chronoIdx === safeIdx;
                return `
                  <button type="button" class="mgr-point-row ${isCur ? 'active' : ''}" data-geo-point-idx="${chronoIdx}">
                    <div class="mgr-point-top">
                      <span class="mgr-point-time">${esc(pt.createdText || '')}</span>
                      <span class="mgr-point-evt">${esc(pt.eventType || 'GPS')}</span>
                    </div>
                    <div class="mgr-point-eng">${esc(pt.fio ? `${pt.fio} (${pt.login})` : pt.login)}</div>
                    <div class="mgr-point-addr">${esc(pt.address || `${Number(pt.lat).toFixed(5)}, ${Number(pt.lon).toFixed(5)}`)}</div>
                    <div class="mgr-point-meta">
                      <span>${Number(pt.lat).toFixed(5)}, ${Number(pt.lon).toFixed(5)}</span>
                      ${pt.accuracy != null ? `<span>±${Math.round(Number(pt.accuracy))} м</span>` : ''}
                      ${pt.ticketId ? `<span>Заявка #${esc(pt.ticketId)}</span>` : ''}
                    </div>
                  </button>
                `;
              }).join(''))}
        </div>
      </div>
    `;
  }

  _renderAdminLogsTab() {
    const items = this.logs || [];
    return `
      <div class="mgr-logs-layout">
        <div class="mgr-filters-card">
          <div class="mgr-filter-row">
            <select id="mgr-log-login-sel" class="mgr-select">
              <option value="">Все пользователи</option>
              ${this.engineers.map((e) => `
                <option value="${esc(e.login)}" ${this.logFilterLogin === e.login ? 'selected' : ''}>
                  ${esc(e.fio ? `${e.fio} (${e.login})` : e.login)}
                </option>
              `).join('')}
            </select>
            <select id="mgr-log-level-sel" class="mgr-select" style="max-width:130px;">
              <option value="">Все уровни</option>
              <option value="error" ${this.logFilterLevel === 'error' ? 'selected' : ''}>ERROR</option>
              <option value="warn" ${this.logFilterLevel === 'warn' ? 'selected' : ''}>WARN</option>
              <option value="info" ${this.logFilterLevel === 'info' ? 'selected' : ''}>INFO</option>
            </select>
          </div>
          <div class="mgr-filter-row">
            <input id="mgr-log-search-inp" type="text" class="mgr-input" placeholder="Поиск (TIMEOUT, HTTP 400, CORS...)" value="${esc(this.logFilterSearch)}">
            <input id="mgr-log-date-inp" type="text" class="mgr-input" style="max-width:130px;" placeholder="dd.MM.yyyy" value="${esc(this.logFilterDate)}">
          </div>
          <div class="mgr-filter-row">
            <button type="button" class="btn btn-sm btn-primary" id="mgr-log-apply-btn">Применить</button>
            <button type="button" class="btn btn-sm btn-outline-neutral" id="mgr-log-csv-btn">
              ${svgIcon('download', 15)} Скачать CSV (Excel)
            </button>
          </div>
        </div>

        <div class="mgr-logs-list">
          ${this.logsLoading
            ? '<div class="mgr-empty-state">Загрузка скрытых логов...</div>'
            : (items.length === 0
              ? '<div class="mgr-empty-state">Записей логов по фильтру не найдено.</div>'
              : items.map((row) => {
                const lvl = String(row.level || 'info').toLowerCase();
                const expanded = this.expandedLogId === row.id;
                return `
                  <div class="mgr-log-card lvl-${esc(lvl)}">
                    <button type="button" class="mgr-log-card-btn" data-toggle-log="${esc(row.id)}">
                      <div class="mgr-log-top">
                        <span class="mgr-log-lvl ${esc(lvl)}">${esc(lvl.toUpperCase())}</span>
                        <span class="mgr-log-type">${esc(row.eventType || 'EVENT')}</span>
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

  bindEvents() {
    document.getElementById('mgr-refresh-btn')?.addEventListener('click', () => this.refreshCurrentTab());
    document.getElementById('mgr-retry-btn')?.addEventListener('click', () => this.refreshCurrentTab());
    document.getElementById('mgr-logout-btn')?.addEventListener('click', () => this.onLogout?.());
    document.getElementById('mgr-switch-eng-btn')?.addEventListener('click', () => {
      this.destroy();
      this.onSwitchToEngineer?.();
    });

    document.querySelectorAll('[data-mgr-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.mgrTab;
        if (nextTab === 'ADMIN_LOGS' && !isAdminRole(this.session)) return;
        if (this.tab === nextTab) return;
        this._destroyMaps();
        this.tab = nextTab;
        this.onRequestRender();
        this.refreshCurrentTab();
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

    if (this.tab === 'LIVE') {
      const searchInp = document.getElementById('mgr-live-search');
      searchInp?.addEventListener('input', (ev) => {
        this.liveSearch = ev.target.value;
        this.onRequestRender();
        const fresh = document.getElementById('mgr-live-search');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
      document.getElementById('mgr-clear-live-search')?.addEventListener('click', () => {
        this.liveSearch = '';
        this.onRequestRender();
      });
      document.querySelectorAll('[data-mgr-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.filterChip = btn.dataset.mgrChip;
          this.onRequestRender();
        });
      });
      document.querySelectorAll('[data-mgr-scope]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectMode = false;
          this.teamScope = btn.dataset.mgrScope;
          this.onRequestRender();
        });
      });
      document.getElementById('mgr-toggle-select-mode-btn')?.addEventListener('click', () => {
        if (!this.selectMode) {
          this.draftSelectedSet = this.getSelectedSet();
          this.selectMode = true;
          this.selectedEngineerLogin = '';
          if (this.sheetMode === 'PEEK') this.sheetMode = 'FULL';
        } else {
          this.selectMode = false;
        }
        this.onRequestRender();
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
          this.onRequestRender();
        });
      });
      document.getElementById('mgr-select-visible-btn')?.addEventListener('click', () => {
        const visible = this.getFilteredEngineers();
        for (const e of visible) {
          const canon = String(e.login || '').toLowerCase();
          if (canon) this.draftSelectedSet.add(canon);
        }
        this.onRequestRender();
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
      document.getElementById('mgr-sheet-cycle-btn')?.addEventListener('click', () => {
        const order = ['PEEK', 'HALF', 'FULL'];
        this.sheetMode = order[(order.indexOf(this.sheetMode) + 1) % order.length];
        this.onRequestRender();
      });
      document.querySelectorAll('[data-select-eng]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedEngineerLogin = btn.dataset.selectEng;
          if (this.sheetMode === 'PEEK') this.sheetMode = 'HALF';
          this.onRequestRender();
        });
      });
      document.getElementById('mgr-back-to-list-btn')?.addEventListener('click', () => {
        this.selectedEngineerLogin = '';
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
      this._mountOrUpdateLiveMap();
    } else if (this.tab === 'GEO_HISTORY') {
      document.getElementById('mgr-geo-login-sel')?.addEventListener('change', (ev) => {
        this.geoFilterLogin = ev.target.value;
        this.loadGeoHistory();
      });
      document.getElementById('mgr-geo-date-inp')?.addEventListener('input', (ev) => {
        this.geoFilterDate = ev.target.value;
      });
      document.querySelectorAll('[data-geo-date]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.geoFilterDate = btn.dataset.geoDate || '';
          this.loadGeoHistory();
        });
      });
      document.getElementById('mgr-geo-apply-btn')?.addEventListener('click', () => this.loadGeoHistory());
      document.getElementById('mgr-geo-slider')?.addEventListener('input', (ev) => {
        this.geoPlayIndex = Number(ev.target.value) || 0;
        this._focusHistoryPointOnMap();
        this.onRequestRender();
      });
      document.querySelectorAll('[data-geo-point-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.geoPlayIndex = Number(btn.dataset.geoPointIdx) || 0;
          this.onRequestRender();
          this._focusHistoryPointOnMap();
        });
      });
      this._mountOrUpdateHistoryMap();
    } else if (this.tab === 'ADMIN_LOGS' && isAdminRole(this.session)) {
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

  _mountOrUpdateLiveMap() {
    const el = document.getElementById('mgr-live-map');
    if (!el || typeof window === 'undefined' || !window.L) return;
    const L = window.L;
    if (this._liveMap && (this._liveMap._container !== el || this._liveMapStyle !== this.mapStyle)) {
      try { this._liveMap.remove(); } catch {}
      this._liveMap = null;
      this._liveLayerGroup = null;
    }
    if (!this._liveMap) {
      const cfg = getLeafletTileConfig(this.mapStyle);
      this._liveMap = L.map(el, {
        crs: cfg.crs || L.CRS.EPSG3857,
        zoomControl: false,
        attributionControl: false
      }).setView([55.7558, 37.6173], 10);
      L.tileLayer(cfg.url, { maxZoom: 19, attribution: cfg.attribution }).addTo(this._liveMap);
      this._liveLayerGroup = L.layerGroup().addTo(this._liveMap);
      this._liveMapStyle = this.mapStyle;
    }
    setTimeout(() => { try { this._liveMap?.invalidateSize(); } catch {} }, 60);

    this._liveLayerGroup.clearLayers();
    const list = this.getMapEngineers().filter((e) => hasValidCoords(e.lastLat, e.lastLon));
    const bounds = [];
    for (const e of list) {
      const lat = Number(e.lastLat);
      const lon = Number(e.lastLon);
      bounds.push([lat, lon]);
      const selected = e.login === this.selectedEngineerLogin;
      const pillHtml = `
        <div class="mgr-map-pill ${e.online ? 'online' : 'offline'} ${selected ? 'selected' : ''}">
          <span class="mgr-map-pill-dot"></span>
          <span class="mgr-map-pill-name">${esc(shortSurnameLabel(e.fio, e.login))}</span>
          <span class="mgr-map-pill-cnt ${Number(e.overdueCount) > 0 ? 'overdue' : ''}">${Number(e.inWorkCount) || 0}</span>
        </div>
      `;
      const icon = L.divIcon({
        className: 'mgr-map-pill-wrap',
        html: pillHtml,
        iconSize: [140, 32],
        iconAnchor: [70, 16]
      });
      const marker = L.marker([lat, lon], { icon });
      marker.on('click', () => {
        this.selectedEngineerLogin = e.login;
        if (this.sheetMode === 'PEEK') this.sheetMode = 'HALF';
        this.onRequestRender();
      });
      marker.addTo(this._liveLayerGroup);
    }

    const sel = list.find((e) => e.login === this.selectedEngineerLogin);
    if (sel) {
      this._liveMap.setView([Number(sel.lastLat), Number(sel.lastLon)], Math.max(14, this._liveMap.getZoom()), { animate: true });
    } else if (bounds.length === 1) {
      this._liveMap.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      this._liveMap.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
    }
  }

  _mountOrUpdateHistoryMap() {
    const el = document.getElementById('mgr-history-map');
    if (!el || typeof window === 'undefined' || !window.L) return;
    const L = window.L;
    if (this._historyMap && (this._historyMap._container !== el || this._historyMapStyle !== this.mapStyle)) {
      try { this._historyMap.remove(); } catch {}
      this._historyMap = null;
      this._historyLayerGroup = null;
    }
    if (!this._historyMap) {
      const cfg = getLeafletTileConfig(this.mapStyle);
      this._historyMap = L.map(el, {
        crs: cfg.crs || L.CRS.EPSG3857,
        zoomControl: false,
        attributionControl: false
      }).setView([55.7558, 37.6173], 10);
      L.tileLayer(cfg.url, { maxZoom: 19, attribution: cfg.attribution }).addTo(this._historyMap);
      this._historyLayerGroup = L.layerGroup().addTo(this._historyMap);
      this._historyMapStyle = this.mapStyle;
    }
    setTimeout(() => { try { this._historyMap?.invalidateSize(); } catch {} }, 60);

    this._historyLayerGroup.clearLayers();
    const chrono = [...(this.geoHistory || [])].reverse()
      .filter((pt) => hasValidCoords(pt.lat, pt.lon));
    if (chrono.length === 0) return;

    const coords = chrono.map((pt) => [Number(pt.lat), Number(pt.lon)]);
    if (coords.length > 1) {
      L.polyline(coords, { color: '#1A6FB5', weight: 4, opacity: 0.85 }).addTo(this._historyLayerGroup);
    }

    const activeIdx = Math.min(Math.max(0, this.geoPlayIndex), chrono.length - 1);
    chrono.forEach((pt, idx) => {
      const isCur = idx === activeIdx;
      const icon = L.divIcon({
        className: 'mgr-route-pin-wrap',
        html: `<div class="mgr-route-pin ${isCur ? 'active' : ''}">${idx + 1}</div>`,
        iconSize: isCur ? [30, 30] : [22, 22],
        iconAnchor: isCur ? [15, 15] : [11, 11]
      });
      const marker = L.marker([Number(pt.lat), Number(pt.lon)], { icon, zIndexOffset: isCur ? 1000 : idx });
      marker.on('click', () => {
        this.geoPlayIndex = idx;
        this.onRequestRender();
      });
      marker.addTo(this._historyLayerGroup);
    });

    this._focusHistoryPointOnMap();
  }

  _focusHistoryPointOnMap() {
    if (!this._historyMap) return;
    const chrono = [...(this.geoHistory || [])].reverse()
      .filter((pt) => hasValidCoords(pt.lat, pt.lon));
    if (chrono.length === 0) return;
    const activeIdx = Math.min(Math.max(0, this.geoPlayIndex), chrono.length - 1);
    const pt = chrono[activeIdx];
    if (pt) {
      this._historyMap.setView([Number(pt.lat), Number(pt.lon)], Math.max(14, this._historyMap.getZoom()), { animate: true });
    }
  }
}
