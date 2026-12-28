const apiBase = `${window.location.origin}/api`;
const THEME_STORAGE_KEY = 'intra_portal_theme_v3';
const ACCENT_STORAGE_KEY = 'intra_portal_accent_v3';
const ICON_PACK_STORAGE_KEY = 'intra_portal_icon_pack_v3';
const SIDEBAR_WIDTH_KEY = 'intra_portal_sidebar_w';
const SIDEBAR_COLLAPSED_KEY = 'intra_portal_sidebar_collapsed';
const AUTO_REFRESH_KEY = 'intra_portal_auto_refresh';
const MAP_STYLE_KEY = 'intra_portal_map_style';

const THEMES = [
  { id: 't01', name: 'STORM DAY', swatch: '#f8fafd', mode: 'light' },
  { id: 't02', name: 'STORM NIGHT', swatch: '#0d1016', mode: 'dark' },
  { id: 't03', name: 'STORM MIDNIGHT', swatch: '#18163e', mode: 'dark' },
  { id: 't04', name: 'STORM DREAM', swatch: '#e4d2fc', mode: 'light' },
  { id: 't05', name: 'STORM ELEMENTS', swatch: '#e8e4d4', mode: 'light' },
  { id: 't06', name: 'STORM GOTHIC', swatch: '#21172b', mode: 'dark' },
  { id: 't07', name: 'STORM ENERGY', swatch: '#15273e', mode: 'dark' },
  { id: 't08', name: 'STORM BLADE', swatch: '#1f252d', mode: 'dark' },
  { id: 't09', name: 'STORM ELECTRO', swatch: '#102d47', mode: 'dark' },
  { id: 't10', name: 'STORM FANTASY', swatch: '#251c45', mode: 'dark' },
  { id: 't11', name: 'STORM CYBERPUNK 2077', swatch: '#fcee0a', mode: 'dark' },
  { id: 't12', name: 'STORM WARHAMMER 40K', swatch: '#d4af37', mode: 'dark' },
  { id: 't13', name: 'STORM CITY', swatch: '#b9c3d1', mode: 'light' }
];

const ACCENTS = [
  { hex: '#8b5cf6', name: 'Фиолетовый', top: '#7c3aed', bot: '#6d28d9' },
  { hex: '#06b6d4', name: 'Голубой', top: '#0e7490', bot: '#155e75' },
  { hex: '#3b82f6', name: 'Синий', top: '#2563eb', bot: '#1d4ed8' },
  { hex: '#6366f1', name: 'Индиго', top: '#4f46e5', bot: '#4338ca' },
  { hex: '#14b8a6', name: 'Бирюзовый', top: '#0f766e', bot: '#115e59' },
  { hex: '#10b981', name: 'Изумрудный', top: '#047857', bot: '#065f46' },
  { hex: '#84cc16', name: 'Лайм', top: '#4d7c0f', bot: '#3f6212' },
  { hex: '#f59e0b', name: 'Янтарный', top: '#b45309', bot: '#92400e' },
  { hex: '#f97316', name: 'Оранжевый', top: '#c2410c', bot: '#9a3412' },
  { hex: '#ef4444', name: 'Кармин', top: '#dc2626', bot: '#b91c1c' },
  { hex: '#f43f5e', name: 'Розовый', top: '#e11d48', bot: '#be123c' },
  { hex: '#ec4899', name: 'Малиновый', top: '#db2777', bot: '#be185d' },
  { hex: '#e2e8f0', name: 'Платиновый', top: '#475569', bot: '#334155' }
];

const ICON_PACKS = [
  { id: 'minimal', name: '1. Простой минимал' },
  { id: 'studio_3d', name: '2. Цветной объем 3D' },
  { id: 'neo_enamel', name: '3. Цветной бейдж' },
  { id: 'vector_ink', name: '4. Цветной контур' },
  { id: 'duotone_pro', name: '5. Дуотон Про' }
];

const LOG_LEVEL_LABELS = {
  info: 'Информация',
  warn: 'Предупреждение',
  error: 'Ошибка'
};

function readLs(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val != null ? val : fallback;
  } catch {
    return fallback;
  }
}

function writeLs(key, val) {
  try {
    localStorage.setItem(key, String(val));
  } catch {}
}

function clampSidebarWidth(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 272;
  return Math.max(224, Math.min(420, Math.round(num)));
}

function loadSavedTheme() {
  const saved = readLs(THEME_STORAGE_KEY, '');
  if (THEMES.some((t) => t.id === saved)) return saved;
  return 't01';
}

function loadSavedAccent() {
  const saved = readLs(ACCENT_STORAGE_KEY, '');
  if (ACCENTS.some((a) => a.hex === saved)) return saved;
  return '#3b82f6';
}

function loadSavedIconPack() {
  const saved = readLs(ICON_PACK_STORAGE_KEY, '');
  if (ICON_PACKS.some((p) => p.id === saved)) return saved;
  return 'studio_3d';
}

function applyTheme(themeId) {
  const valid = THEMES.find((t) => t.id === themeId) ? themeId : 't01';
  document.documentElement.setAttribute('data-theme', valid);
  if (document.body) {
    document.body.className = `theme-${valid}`;
  }
  writeLs(THEME_STORAGE_KEY, valid);
}

function applyAccent(hex) {
  const item = ACCENTS.find((a) => a.hex === hex) || ACCENTS[2];
  const root = document.documentElement;
  root.style.setProperty('--accent', item.hex);
  root.style.setProperty('--accent-top', item.top);
  root.style.setProperty('--accent-bot', item.bot);
  root.style.setProperty('--accent-fg', '#ffffff');
  writeLs(ACCENT_STORAGE_KEY, item.hex);
}

function applySidebarWidth(widthPx) {
  const clamped = clampSidebarWidth(widthPx);
  document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
  writeLs(SIDEBAR_WIDTH_KEY, clamped);
  return clamped;
}

const state = {
  user: null,
  tab: 'LIVE', // LIVE | GEO_HISTORY | ADMIN_LOGS
  mapStyle: readLs(MAP_STYLE_KEY, 'osm') === 'yandex' ? 'yandex' : 'osm',
  theme: loadSavedTheme(),
  accent: loadSavedAccent(),
  iconPack: loadSavedIconPack(),
  sidebarWidth: clampSidebarWidth(readLs(SIDEBAR_WIDTH_KEY, '272')),
  sidebarCollapsed: readLs(SIDEBAR_COLLAPSED_KEY, '0') === '1',
  autoRefresh: readLs(AUTO_REFRESH_KEY, '1') !== '0',
  engineers: [],
  liveSnapshot: [],
  managerPrefs: { filterConfigured: false, selectedLogins: [] },
  directoryMeta: null,
  teamScope: 'AUTO',
  liveSearch: '',
  selectedEngineerLogin: '',
  geoHistory: [],
  geoFilterLogin: '',
  geoFilterSearch: '',
  geoFilterDate: '',
  geoPlayIndex: 0,
  logs: [],
  logFilterLogin: '',
  logFilterSearch: '',
  logFilterLevel: '',
  logFilterDate: '',
  loginError: '',
  bannerMessage: '',
  bannerType: 'error',
  syncingDirectory: false,
  showSettingsModal: false,
  privacyStatus: ''
};

applyTheme(state.theme);
applyAccent(state.accent);
applySidebarWidth(state.sidebarWidth);

const liveMapState = {
  map: null,
  layerGroup: null,
  tileLayer: null,
  style: null,
  fallbackUsed: false,
  hasInitialFit: false,
  markersByLogin: new Map(),
  isHistory: false
};

const historyMapState = {
  map: null,
  layerGroup: null,
  tileLayer: null,
  style: null,
  fallbackUsed: false,
  hasInitialFit: false,
  markersByLogin: new Map(),
  isHistory: true
};

let liveTimer = null;

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/* =========================================================================
   5 Multicolor Icon Packs using CSS --ico-* Semantic Color Tokens (Law 61/74)
   Zero inline SVG gradient IDs, unique SVG path geometry per icon key.
   ========================================================================= */
const ICON_PATHS = {
  brand: `<path fill="var(--ico-sky)" d="M12 2L3 7v10l9 5 9-5V7l-9-5z"/><path fill="var(--ico-cyan)" d="M12 4.5L5.5 8.1v7.8L12 19.5l6.5-3.6V8.1L12 4.5z"/><circle cx="12" cy="12" r="3" fill="var(--ico-amber)"/>`,
  map: `<path fill="var(--ico-teal)" d="M20.5 3l-5.4 2.1L9 3 3.5 5v15.5l5.5-2 6 2.1 5.5-1.9V3z"/><path fill="var(--ico-emerald)" d="M15 19.1l-6-2.1V5l6 2.1v12z"/><circle cx="12" cy="10" r="2.2" fill="var(--ico-amber)"/>`,
  history: `<path fill="var(--ico-sky)" d="M12 3a9 9 0 1 0 9 9h-2.2A6.8 6.8 0 1 1 12 5.2V8l4.2-3.6L12 .8V3z"/><path fill="var(--ico-violet)" d="M11.2 7.5v5.1l4.1 2.4.9-1.5-3.2-1.9V7.5h-1.8z"/>`,
  logs: `<rect x="4" y="3" width="16" height="18" rx="2.5" fill="var(--ico-indigo)"/><path fill="var(--ico-cyan)" d="M7.5 7.5h9v2h-9zm0 4h9v2h-9z"/><path fill="var(--ico-amber)" d="M7.5 15.5h5.5v2H7.5z"/>`,
  settings: `<path fill="var(--ico-indigo)" d="M19.4 13a7.8 7.8 0 0 0 .1-1 7.8 7.8 0 0 0-.1-1l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.3 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.8 7.8 0 0 0-.1 1c0 .3 0 .7.1 1l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.3 2.6h4l.3-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5L19.4 13z"/><circle cx="13" cy="12" r="3.2" fill="var(--ico-amber)"/>`,
  refresh: `<path fill="var(--ico-cyan)" d="M17.6 6.4A7.9 7.9 0 0 0 12 4a8 8 0 1 0 7.7 10h-2.1A5.9 5.9 0 1 1 12 6c1.6 0 3.1.7 4.2 1.8L13 11h7V4l-2.4 2.4z"/><circle cx="12" cy="12" r="2" fill="var(--ico-sky)"/>`,
  sync: `<path fill="var(--ico-emerald)" d="M6.8 17.5H5.5a4.2 4.2 0 0 1-.4-8.4 5.7 5.7 0 0 1 11.2-1.1 3.9 3.9 0 0 1 1.6 7.5H16"/><path fill="var(--ico-sky)" d="M12 11.5v7.2l-2.6-2.5-1.3 1.3L12 21.4l3.9-3.9-1.3-1.3-2.6 2.5v-7.2z"/>`,
  logout: `<path fill="var(--ico-rose)" d="M4 4h8v2.2H6.2v11.6H12V20H4V4z"/><path fill="var(--ico-orange)" d="M16.5 7.5l-1.4 1.4 2.3 2.2H9.5v2h7.9l-2.3 2.2 1.4 1.4L21 12l-4.5-4.5z"/>`,
  users: `<circle cx="9.2" cy="8.2" r="3.4" fill="var(--ico-sky)"/><path fill="var(--ico-indigo)" d="M3.5 18.5c0-2.6 2.5-4.2 5.7-4.2s5.7 1.6 5.7 4.2V20H3.5v-1.5z"/><circle cx="16.8" cy="9.4" r="2.6" fill="var(--ico-teal)"/><path fill="var(--ico-cyan)" d="M15.8 14.8c2.6.3 4.7 1.6 4.7 3.7V20h-4.7v-5.2z"/>`,
  online: `<circle cx="12" cy="12" r="8.5" fill="var(--ico-emerald)"/><path fill="var(--ico-teal)" d="M8.5 12.2l2.3 2.3 4.8-5 1.4 1.4-6.2 6.4-3.7-3.7z"/>`,
  work: `<rect x="3.5" y="6.5" width="17" height="13.5" rx="2.5" fill="var(--ico-sky)"/><path fill="var(--ico-indigo)" d="M8.5 6.5V4.8A1.8 1.8 0 0 1 10.3 3h3.4a1.8 1.8 0 0 1 1.8 1.8v1.7h-2V4.9h-3v1.6h-2z"/><rect x="8.5" y="11" width="7" height="2.4" rx="1" fill="var(--ico-amber)"/>`,
  overdue: `<path fill="var(--ico-rose)" d="M12 2.5L2.2 20h19.6L12 2.5z"/><rect x="11" y="9" width="2" height="5.5" rx="0.8" fill="var(--ico-amber)"/><circle cx="12" cy="17.2" r="1.2" fill="var(--ico-amber)"/>`,
  gps: `<path fill="var(--ico-emerald)" d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.9 6.5 12.2 6.5 12.2s6.5-7.3 6.5-12.2A6.5 6.5 0 0 0 12 2.5z"/><circle cx="12" cy="9" r="2.6" fill="var(--ico-sky)"/>`,
  plus: `<rect x="4" y="4" width="16" height="16" rx="3" fill="var(--ico-emerald)"/><path fill="var(--ico-lime)" d="M11 7.5h2v9h-2z"/><path fill="var(--ico-teal)" d="M7.5 11h9v2h-9z"/>`,
  hide: `<path fill="var(--ico-amber)" d="M12 5C7.2 5 3.1 7.9 1.5 12c1.6 4.1 5.7 7 10.5 7s8.9-2.9 10.5-7C20.9 7.9 16.8 5 12 5z"/><circle cx="12" cy="12" r="3.2" fill="var(--ico-violet)"/><path fill="var(--ico-rose)" d="M4.2 3.2L20.8 19.8l-1.4 1.4L2.8 4.6z"/>`,
  close: `<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="var(--ico-rose)"/><path fill="var(--ico-amber)" d="M8.4 7L12 10.6 15.6 7 17 8.4 13.4 12 17 15.6 15.6 17 12 13.4 8.4 17 7 15.6 10.6 12 7 8.4z"/>`,
  export: `<rect x="4" y="15.5" width="16" height="4.5" rx="1.5" fill="var(--ico-indigo)"/><path fill="var(--ico-sky)" d="M12 3.5l5 5h-3.2v5.8h-3.6V8.5H7l5-5z"/>`,
  trash: `<path fill="var(--ico-rose)" d="M6 7h12l-1 13.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20.5L6 7z"/><path fill="var(--ico-orange)" d="M9 3.5h6l1 1.8h3.5v1.8h-15V5.3H8l1-1.8z"/>`,
  filter: `<path fill="var(--ico-sky)" d="M3.5 5h17l-6.4 7.4v6.1l-4.2 2v-8.1L3.5 5z"/><circle cx="17.5" cy="17.5" r="3" fill="var(--ico-amber)"/>`,
  collapse: `<rect x="3.5" y="4" width="5.5" height="16" rx="1.5" fill="var(--ico-indigo)"/><path fill="var(--ico-sky)" d="M15.8 7.2L11 12l4.8 4.8 1.5-1.5L14 12l3.3-3.3z"/>`,
  expand: `<rect x="3.5" y="4" width="5.5" height="16" rx="1.5" fill="var(--ico-teal)"/><path fill="var(--ico-sky)" d="M13.2 7.2L18 12l-4.8 4.8-1.5-1.5L15 12l-3.3-3.3z"/>`,
  shield: `<path fill="var(--ico-teal)" d="M12 2.5L4.5 5.6v5.7c0 4.9 3.2 9.1 7.5 10.4 4.3-1.3 7.5-5.5 7.5-10.4V5.6L12 2.5z"/><path fill="var(--ico-emerald)" d="M10.4 15.2l-3-3 1.4-1.4 1.6 1.6 4.4-4.5 1.4 1.4z"/>`
};

function portalIcon(key, size = 16) {
  const pack = state.iconPack || 'studio_3d';
  const raw = ICON_PATHS[key] || ICON_PATHS.brand;
  if (pack === 'neo_enamel') {
    return `<svg class="svg-ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="var(--ico-indigo)" fill-opacity="0.16" stroke="var(--ico-sky)" stroke-width="1.2"/>${raw}</svg>`;
  }
  if (pack === 'vector_ink') {
    return `<svg class="svg-ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" stroke="var(--ico-indigo)" stroke-width="0.65">${raw}</svg>`;
  }
  if (pack === 'duotone_pro') {
    return `<svg class="svg-ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" opacity="0.92">${raw}</svg>`;
  }
  if (pack === 'minimal') {
    return `<svg class="svg-ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${raw}</svg>`;
  }
  // Default: studio_3d
  return `<svg class="svg-ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="var(--ico-sky)" fill-opacity="0.10"/>${raw}</svg>`;
}

function showBanner(message, type = 'error') {
  state.bannerMessage = String(message || '').trim();
  state.bannerType = type === 'success' ? 'success' : 'error';
  renderBannerSlot();
}

function clearBanner() {
  state.bannerMessage = '';
  renderBannerSlot();
}

function renderBannerSlot() {
  const el = document.getElementById('portal-banner-slot');
  if (!el) return;
  if (!state.bannerMessage) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `
    <div class="toast-banner ${state.bannerType === 'success' ? 'success' : 'error'}" role="alert">
      <span>${esc(state.bannerMessage)}</span>
      <button type="button" class="btn btn-outline btn-compact" id="dismiss-banner-btn">
        ${portalIcon('close', 14)}
        <span>Закрыть</span>
      </button>
    </div>
  `;
  document.getElementById('dismiss-banner-btn')?.addEventListener('click', clearBanner);
}

function stopLivePolling() {
  if (liveTimer) {
    clearInterval(liveTimer);
    liveTimer = null;
  }
}

function handleUnauthorized(msg = 'Сессия истекла. Выполните повторный вход.') {
  stopLivePolling();
  destroyMaps();
  state.user = null;
  state.bannerMessage = '';
  state.loginError = msg;
  render();
}

async function apiJson(path, opts = {}) {
  const resp = await fetch(`${apiBase}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  const data = await resp.json().catch(() => ({}));
  if (resp.status === 401 && path !== '/auth/login' && path !== '/auth/me') {
    handleUnauthorized(data.error || 'Требуется повторная авторизация');
    throw new Error(data.error || 'Ошибка 401');
  }
  if (!resp.ok) {
    throw new Error(data.error || `Ошибка сервера (код ${resp.status})`);
  }
  return data;
}

function destroyMapState(mapState) {
  if (mapState.map) {
    mapState.map.remove();
    mapState.map = null;
    mapState.layerGroup = null;
    mapState.tileLayer = null;
    mapState.style = null;
    mapState.fallbackUsed = false;
    mapState.hasInitialFit = false;
    mapState.markersByLogin.clear();
  }
}

function destroyMaps() {
  destroyMapState(liveMapState);
  destroyMapState(historyMapState);
}

async function bootstrap() {
  try {
    const sess = await apiJson('/auth/session');
    if (sess?.authenticated && sess.user) {
      state.user = sess.user;
      await loadLiveSnapshot();
      startLivePolling();
    } else {
      state.user = null;
    }
  } catch {
    state.user = null;
  }
  render();
}

function startLivePolling() {
  stopLivePolling();
  if (!state.autoRefresh) return;
  liveTimer = setInterval(async () => {
    if (!state.user || state.tab !== 'LIVE' || !state.autoRefresh) return;
    try {
      await loadLiveSnapshot();
      updateLiveDomIncremental();
      renderLiveMarkers();
    } catch (err) {
      if (state.user) {
        showBanner(`Не удалось обновить данные: ${err?.message || 'ошибка сети'}`, 'error');
      }
    }
  }, 15000);
}

async function loadLiveSnapshot() {
  const data = await apiJson('/manager/live');
  state.liveSnapshot = data.engineers || [];
  state.engineers = state.liveSnapshot;
  state.managerPrefs = data.managerPrefs || { filterConfigured: false, selectedLogins: [] };
  state.directoryMeta = data.directoryMeta || null;
  if (state.teamScope === 'AUTO') {
    state.teamScope = state.managerPrefs.filterConfigured ? 'MINE' : 'ALL';
  }
  const visible = getPortalFilteredEngineers();
  if (!state.selectedEngineerLogin && visible.length > 0) {
    state.selectedEngineerLogin = visible[0].login;
  }
}

function getPortalSelectedSet() {
  return new Set((state.managerPrefs?.selectedLogins || []).map((x) => String(x || '').toLowerCase()));
}

function getPortalScope() {
  if (state.teamScope === 'MINE' || state.teamScope === 'HIDDEN' || state.teamScope === 'ALL') return state.teamScope;
  return state.managerPrefs?.filterConfigured ? 'MINE' : 'ALL';
}

function isMineScopeConfiguredAndActive() {
  return getPortalScope() === 'MINE' && Boolean(state.managerPrefs?.filterConfigured);
}

function getPortalFilteredEngineers() {
  const scope = getPortalScope();
  const selSet = getPortalSelectedSet();
  const q = String(state.liveSearch || '').trim().toLowerCase();
  return (state.liveSnapshot || []).filter((e) => {
    const canon = String(e.login || '').toLowerCase();
    if (scope === 'MINE' && state.managerPrefs?.filterConfigured && !selSet.has(canon)) return false;
    if (scope === 'HIDDEN' && selSet.has(canon)) return false;
    if (!q) return true;
    return `${e.fio || ''} ${e.login || ''} ${e.department || ''} ${e.lastAddress || ''}`.toLowerCase().includes(q);
  });
}

async function loadGeoHistory() {
  const isMineOnly = isMineScopeConfiguredAndActive();
  const selSet = getPortalSelectedSet();
  if (isMineOnly && selSet.size === 0) {
    state.geoHistory = [];
    state.geoPlayIndex = 0;
    return;
  }
  if (isMineOnly && state.geoFilterLogin && !selSet.has(String(state.geoFilterLogin).toLowerCase())) {
    state.geoFilterLogin = '';
  }
  const qs = new URLSearchParams();
  if (state.geoFilterLogin) qs.set('login', state.geoFilterLogin);
  if (state.geoFilterSearch) qs.set('search', state.geoFilterSearch);
  if (state.geoFilterDate) qs.set('date', state.geoFilterDate);
  qs.set('scope', isMineOnly ? 'mine' : 'all');
  qs.set('limit', '500');
  const data = await apiJson(`/manager/geo-history?${qs.toString()}`);
  const items = data.items || [];
  state.geoHistory = isMineOnly
    ? items.filter((pt) => selSet.has(String(pt.login || '').toLowerCase()))
    : items;
  state.geoPlayIndex = state.geoHistory.length > 0 ? state.geoHistory.length - 1 : 0;
}

async function loadAdminLogs() {
  if (state.user?.role !== 'admin') return;
  const qs = new URLSearchParams();
  if (state.logFilterLogin) qs.set('login', state.logFilterLogin);
  if (state.logFilterSearch) qs.set('search', state.logFilterSearch);
  if (state.logFilterLevel) qs.set('level', state.logFilterLevel);
  if (state.logFilterDate) qs.set('date', state.logFilterDate);
  qs.set('limit', '500');
  const data = await apiJson(`/admin/logs?${qs.toString()}`);
  state.logs = data.items || [];
}

function getInitials(fio, login) {
  const src = String(fio || login || 'И').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function computeKpiSummary() {
  const list = getPortalFilteredEngineers();
  const total = list.length;
  const online = list.filter((e) => Boolean(e.online ?? e.isOnline)).length;
  const inWork = list.reduce((sum, e) => sum + Number(e.inWorkCount || 0), 0);
  const overdue = list.reduce((sum, e) => sum + Number(e.overdueCount || 0), 0);
  return { total, online, inWork, overdue };
}

function renderKpiBarHtml() {
  const kpi = computeKpiSummary();
  return `
    <section class="kpi-bar" aria-label="Сводные показатели">
      <div class="kpi-card">
        <div class="kpi-meta">
          <span class="kpi-label">Всего</span>
          <span class="kpi-value tabular" id="kpi-total-val">${kpi.total}</span>
        </div>
        <span class="kpi-ico-box">${portalIcon('users', 18)}</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-meta">
          <span class="kpi-label">Онлайн</span>
          <span class="kpi-value tabular" id="kpi-online-val">${kpi.online}</span>
        </div>
        <span class="kpi-ico-box">${portalIcon('online', 18)}</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-meta">
          <span class="kpi-label">В работе</span>
          <span class="kpi-value tabular" id="kpi-inwork-val">${kpi.inWork}</span>
        </div>
        <span class="kpi-ico-box">${portalIcon('work', 18)}</span>
      </div>
      <div class="kpi-card">
        <div class="kpi-meta">
          <span class="kpi-label">Просрочено</span>
          <span class="kpi-value tabular" id="kpi-overdue-val">${kpi.overdue}</span>
        </div>
        <span class="kpi-ico-box">${portalIcon('overdue', 18)}</span>
      </div>
    </section>
  `;
}

function renderScopeButtonsHtml(mode = 'live') {
  const counts = getLiveScopeCounts();
  const scope = getPortalScope();
  if (mode === 'geo') {
    return `
      <div class="scope-btn-row scope-btn-row-2">
        <button type="button" class="scope-btn ${scope !== 'ALL' ? 'is-active' : ''}" data-geo-portal-scope="MINE">Мои (${counts.mineCount})</button>
        <button type="button" class="scope-btn ${scope === 'ALL' ? 'is-active' : ''}" data-geo-portal-scope="ALL">Все (${counts.allCount})</button>
      </div>
    `;
  }
  return `
    <div class="sb-scope-group">
      <button type="button" class="scope-btn ${scope === 'MINE' ? 'is-active' : ''}" data-portal-scope="MINE">Мои (${counts.mineCount})</button>
      <button type="button" class="scope-btn ${scope === 'HIDDEN' ? 'is-active' : ''}" data-portal-scope="HIDDEN">Скрытые (${counts.hiddenCount})</button>
      <button type="button" class="scope-btn ${scope === 'ALL' ? 'is-active' : ''}" data-portal-scope="ALL">Все (${counts.allCount})</button>
    </div>
  `;
}

function renderEngineerOptions(selectedVal, scopedOnly = false) {
  const isMineOnly = scopedOnly && isMineScopeConfiguredAndActive();
  const selSet = getPortalSelectedSet();
  const list = isMineOnly
    ? state.engineers.filter((e) => selSet.has(String(e.login || '').toLowerCase()))
    : state.engineers;
  const opts = [`<option value="">${isMineOnly ? `Мои инженеры (${list.length})` : 'Все инженеры'}</option>`];
  for (const e of list) {
    const label = e.fio ? `${e.fio} (${e.login})` : e.login;
    opts.push(`<option value="${esc(e.login)}" ${selectedVal === e.login ? 'selected' : ''}>${esc(label)}</option>`);
  }
  return opts.join('');
}

/* Deduplicated Sidebar Card: compact identity + online/inWork/overdue badges + Add/Hide */
function renderLiveEngineersListHtml() {
  const list = getPortalFilteredEngineers();
  const selSet = getPortalSelectedSet();
  if (list.length === 0) {
    return '<div class="empty-state">Нет инженеров по выбранному фильтру.</div>';
  }
  return list.map((e) => {
    const sel = e.login === state.selectedEngineerLogin;
    const canon = String(e.login || '').toLowerCase();
    const isMine = selSet.has(canon);
    const isOnline = Boolean(e.online ?? e.isOnline);
    const initials = getInitials(e.fio, e.login);
    const titleAttr = `${e.fio || e.login} (${e.login})`;
    return `
      <div class="eng-card ${sel ? 'selected' : ''}" data-eng-login="${esc(e.login)}" role="button" tabindex="0" title="${esc(titleAttr)}" aria-label="${esc(titleAttr)}">
        <span class="eng-compact-avatar" aria-hidden="true">
          <span class="eng-marker-dot ${isOnline ? 'online' : ''}"></span>
          <span>${esc(initials)}</span>
        </span>
        <div class="eng-card-details">
          <div class="eng-row">
            <div class="eng-identity">
              <div class="eng-name">${esc(e.fio || e.login)}</div>
              <div class="eng-login">${esc(e.login)}</div>
            </div>
            <span class="pill ${isOnline ? 'pill-online' : 'pill-offline'}">${isOnline ? 'Онлайн' : 'Офлайн'}</span>
          </div>
          <div class="eng-badges-row">
            <span class="pill pill-offline">В работе: ${e.inWorkCount}</span>
            ${e.overdueCount > 0 ? `<span class="pill pill-danger">Просрочено: ${e.overdueCount}</span>` : ''}
          </div>
          <div class="eng-card-actions">
            ${!isMine
              ? `<button type="button" class="btn btn-outline btn-compact" data-portal-add="${esc(canon)}">${portalIcon('plus', 13)}<span>Добавить</span></button>`
              : `<button type="button" class="btn btn-outline btn-compact" data-portal-hide="${esc(canon)}">${portalIcon('hide', 13)}<span>Скрыть</span></button>`}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

/* Deduplicated Detail Panel: full address, coordinates, device, tickets list */
function renderSelectedEngineerDetailHtml() {
  const eng = state.liveSnapshot.find((e) => e.login === state.selectedEngineerLogin);
  if (!eng) {
    return '<div class="empty-state">Выберите инженера в списке слева или на карте для просмотра карточки.</div>';
  }
  const hasCoords = hasValidCoords(eng.lastLat, eng.lastLon);
  const coordsText = hasCoords
    ? `${Number(eng.lastLat).toFixed(5)}, ${Number(eng.lastLon).toFixed(5)}${eng.lastAccuracy != null ? ` (точность ${Math.round(eng.lastAccuracy)} м)` : ''}`
    : 'Координаты не поступали';
  const deviceParts = [eng.platform, eng.appVersion].filter(Boolean).join(' ');
  const deviceText = deviceParts
    ? `${deviceParts}${eng.lastSeenText ? ` - активность ${eng.lastSeenText}` : ''}`
    : (eng.lastSeenText ? `Активность ${eng.lastSeenText}` : 'Нет данных телеметрии');

  const ticketsHtml = (eng.tickets || []).length > 0
    ? eng.tickets.map((t) => `
        <div class="ticket-mini">
          <div class="ticket-mini-top">
            <strong>#${t.id}</strong>
            <span class="pill ${t.isOverdue ? 'pill-danger' : 'pill-offline'}">${esc(t.statusName || t.bucket)}</span>
          </div>
          <div class="ticket-mini-title">${esc(t.name)}</div>
          <div class="ticket-mini-meta">${esc(t.deadlineText || 'Без срока')}${t.serviceName ? ` - ${esc(t.serviceName)}` : ''}</div>
        </div>
      `).join('')
    : (eng.ticketsStripped && eng.isHidden
        ? '<div class="empty-state">Добавьте инженера в «Мои», чтобы видеть список заявок.</div>'
        : '<div class="empty-state">Активных заявок в снимке нет.</div>');

  return `
    <div class="detail-card">
      <div class="detail-header">
        <div>
          <strong class="detail-title">${esc(eng.fio || eng.login)}</strong>
          <span class="detail-login">(${esc(eng.login)})</span>
        </div>
        <div class="toolbar-actions">
          ${eng.lastGeoText ? `<span class="pill pill-online">${portalIcon('gps', 13)}<span>Геопозиция: ${esc(eng.lastGeoText)}</span></span>` : '<span class="pill pill-warn">Нет геопозиции</span>'}
          <button type="button" class="btn btn-outline" id="open-eng-history-btn" data-login="${esc(eng.login)}">
            ${portalIcon('history', 15)}
            <span>История перемещений</span>
          </button>
        </div>
      </div>

      <div class="detail-meta-grid">
        <div class="detail-meta-cell">
          <span class="hv-field-label">Адрес</span>
          <span class="detail-meta-val">${esc(eng.lastAddress || 'Не определен')}</span>
        </div>
        <div class="detail-meta-cell">
          <span class="hv-field-label">Координаты</span>
          <span class="detail-meta-val tabular">${esc(coordsText)}</span>
        </div>
        <div class="detail-meta-cell">
          <span class="hv-field-label">Устройство и связь</span>
          <span class="detail-meta-val">${esc(deviceText)}</span>
        </div>
        <div class="detail-meta-cell">
          <span class="hv-field-label">Подразделение</span>
          <span class="detail-meta-val">${esc(eng.department || 'Не указано')}</span>
        </div>
      </div>

      <div class="ticket-mini-list">${ticketsHtml}</div>
    </div>
  `;
}

function getLiveScopeCounts() {
  const selSet = getPortalSelectedSet();
  const mineCount = state.liveSnapshot.filter((e) => selSet.has(String(e.login || '').toLowerCase())).length;
  const hiddenCount = state.liveSnapshot.filter((e) => !selSet.has(String(e.login || '').toLowerCase())).length;
  const allCount = state.liveSnapshot.length;
  return { mineCount, hiddenCount, allCount, filteredCount: getPortalFilteredEngineers().length };
}

function updateLiveDomIncremental() {
  const listEl = document.getElementById('live-engineers-slot');
  if (listEl) listEl.innerHTML = renderLiveEngineersListHtml();
  const detailSlot = document.getElementById('selected-eng-slot');
  if (detailSlot) detailSlot.innerHTML = renderSelectedEngineerDetailHtml();

  const kpi = computeKpiSummary();
  const elTotal = document.getElementById('kpi-total-val');
  const elOnline = document.getElementById('kpi-online-val');
  const elWork = document.getElementById('kpi-inwork-val');
  const elOver = document.getElementById('kpi-overdue-val');
  if (elTotal) elTotal.textContent = String(kpi.total);
  if (elOnline) elOnline.textContent = String(kpi.online);
  if (elWork) elWork.textContent = String(kpi.inWork);
  if (elOver) elOver.textContent = String(kpi.overdue);

  const counts = getLiveScopeCounts();
  const headerCount = document.getElementById('live-total-count');
  if (headerCount) headerCount.textContent = `Инженеры (${counts.filteredCount})`;

  const scope = getPortalScope();
  document.querySelectorAll('[data-portal-scope]').forEach((btn) => {
    const s = btn.dataset.portalScope;
    const isActive = scope === s;
    btn.classList.toggle('is-active', isActive);
    if (s === 'MINE') btn.textContent = `Мои (${counts.mineCount})`;
    if (s === 'HIDDEN') btn.textContent = `Скрытые (${counts.hiddenCount})`;
    if (s === 'ALL') btn.textContent = `Все (${counts.allCount})`;
  });
}

function renderSettingsModalHtml() {
  if (!state.showSettingsModal) return '';
  const isLoggedIn = Boolean(state.user);
  return `
    <div class="modal-backdrop" id="settings-modal-backdrop" role="dialog" aria-modal="true" aria-label="Настройки портала">
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-title-wrap">
            ${portalIcon('settings', 18)}
            <h2 class="modal-title">Настройки</h2>
          </div>
          <button type="button" class="btn btn-outline btn-compact" id="close-settings-btn">
            ${portalIcon('close', 14)}
            <span>Закрыть</span>
          </button>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Тема оформления (13 тем STORM HYPERION 2026)</span>
          <div class="hyp-option-grid" data-option-group="themes">
            ${THEMES.map((t) => `
              <button type="button" class="hyp-opt-btn ${state.theme === t.id ? 'is-active' : ''}" data-th="${esc(t.id)}">
                <span class="swatch-chip" data-swatch-color="${esc(t.swatch)}"></span>
                <span>${esc(t.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Цветовой акцент (13 оттенков)</span>
          <div class="hyp-option-grid" data-option-group="accents">
            ${ACCENTS.map((a) => `
              <button type="button" class="hyp-opt-btn ${state.accent === a.hex ? 'is-active' : ''}" data-acc="${esc(a.hex)}">
                <span class="swatch-chip" data-swatch-color="${esc(a.hex)}"></span>
                <span>${esc(a.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Набор векторных иконок (5 комплектов)</span>
          <div class="hyp-option-grid" data-option-group="icon-packs">
            ${ICON_PACKS.map((p) => `
              <button type="button" class="hyp-opt-btn ${state.iconPack === p.id ? 'is-active' : ''}" data-icopack="${esc(p.id)}">
                ${portalIcon('brand', 15)}
                <span>${esc(p.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Поставщик картографии</span>
          <div class="hyp-option-grid hyp-option-grid-2" data-option-group="map-style">
            <button type="button" class="hyp-opt-btn ${state.mapStyle === 'osm' ? 'is-active' : ''}" data-mapstyle="osm">
              ${portalIcon('map', 15)}
              <span>OpenStreetMap</span>
            </button>
            <button type="button" class="hyp-opt-btn ${state.mapStyle === 'yandex' ? 'is-active' : ''}" data-mapstyle="yandex">
              ${portalIcon('gps', 15)}
              <span>Яндекс Карты</span>
            </button>
          </div>
        </div>

        <div class="settings-section">
          <div class="hyp-switch-card">
            <div class="hyp-switch-info">
              <span class="hyp-switch-title">Автообновление карты (каждые 15 секунд)</span>
              <span class="hyp-switch-desc">Автоматически запрашивать актуальный снимок координат и заявок</span>
            </div>
            <label class="hv-switch" aria-label="Автообновление карты">
              <input type="checkbox" class="hv-switch-input" id="auto-refresh-switch" ${state.autoRefresh ? 'checked' : ''}>
            </label>
          </div>
        </div>

        <div class="privacy-box">
          <span class="hv-field-label">Конфиденциальность данных и лицензии ПО</span>
          <p class="privacy-text">
            Портал хранит диагностические события (срок хранения 90 дней) и историю координат (срок хранения 180 дней) для координации выездных инженеров. Секреты авторизации автоматически исключаются из журналов.
          </p>
          ${isLoggedIn ? `
            <div class="privacy-actions">
              <button type="button" class="btn btn-primary" id="privacy-export-btn">
                ${portalIcon('export', 15)}
                <span>Выгрузить мои данные (JSON)</span>
              </button>
              <button type="button" class="btn btn-danger" id="privacy-delete-btn">
                ${portalIcon('trash', 15)}
                <span>Удалить мои телеметрические данные</span>
              </button>
            </div>
          ` : ''}
          ${state.privacyStatus ? `<div class="toast-banner success">${esc(state.privacyStatus)}</div>` : ''}
          <ul class="oss-list">
            <li>Leaflet - BSD 2-Clause License</li>
            <li>Карты OpenStreetMap - ODbL, CARTO, Яндекс Карты</li>
            <li>Node.js Runtime - MIT License</li>
          </ul>
        </div>
      </div>
    </div>
  `;
}

function paintModalSwatches() {
  document.querySelectorAll('[data-swatch-color]').forEach((el) => {
    el.style.backgroundColor = el.dataset.swatchColor || '#3b82f6';
  });
}

function renderGeoPlaybackSlotHtml() {
  if (state.geoHistory.length === 0) return '';
  return `
    <div class="playback-row">
      <strong class="hv-field-label">Просмотр маршрута по времени:</strong>
      <input type="range" class="hv-slider playback-slider" id="geo-time-slider" min="0" max="${state.geoHistory.length - 1}" value="${state.geoPlayIndex}">
      <span id="geo-play-label" class="pill pill-online"></span>
    </div>
  `;
}

function renderGeoHistoryRowsHtml() {
  const isMine = isMineScopeConfiguredAndActive();
  if (state.geoHistory.length === 0) {
    return `<tr><td colspan="7" data-label="Состояние">${isMine && getPortalSelectedSet().size === 0 ? 'В списке «Мои» нет инженеров. Добавьте их на вкладке «Карта онлайн» или выберите «Все».' : 'Нет записей геолокации за выбранный фильтр.'}</td></tr>`;
  }
  return state.geoHistory.map((g) => `
    <tr>
      <td data-label="Дата и время"><strong>${esc(g.createdText)}</strong></td>
      <td data-label="Логин">${esc(g.login)}</td>
      <td data-label="ФИО">${esc(g.fio)}</td>
      <td data-label="Событие">${esc(g.eventType)}${g.ticketId ? ` (#${g.ticketId})` : ''}</td>
      <td data-label="Координаты" class="tabular">${Number(g.lat).toFixed(5)}, ${Number(g.lon).toFixed(5)}</td>
      <td data-label="Точность" class="tabular">${g.accuracy != null ? `${Math.round(g.accuracy)} м` : '-'}</td>
      <td data-label="Адрес">${esc(g.address || '-')}</td>
    </tr>
  `).join('');
}

function renderAdminLogsRowsHtml() {
  if (state.logs.length === 0) {
    return '<tr><td colspan="7" data-label="Состояние">Логов по выбранному фильтру пока нет.</td></tr>';
  }
  return state.logs.map((l) => {
    const lvlKey = String(l.level || '').toLowerCase();
    const lvlRu = LOG_LEVEL_LABELS[lvlKey] || l.level || '-';
    const pillClass = lvlKey === 'error' ? 'pill-danger' : (lvlKey === 'warn' ? 'pill-warn' : 'pill-offline');
    return `
      <tr>
        <td data-label="Дата и время"><strong>${esc(l.createdText)}</strong></td>
        <td data-label="Уровень"><span class="pill ${pillClass}">${esc(lvlRu)}</span></td>
        <td data-label="Событие">${esc(l.eventType)}</td>
        <td data-label="Логин">${esc(l.login)}</td>
        <td data-label="ФИО">${esc(l.fio)}</td>
        <td data-label="Платформа / Версия">${esc(l.platform)} ${esc(l.appVersion)}</td>
        <td data-label="Сообщение и диагностика">
          <div>${esc(l.message)}</div>
          ${l.detailsJson ? `<details class="log-details"><summary class="log-summary">Детали JSON</summary><pre class="log-pre">${esc(l.detailsJson)}</pre></details>` : ''}
        </td>
      </tr>
    `;
  }).join('');
}

function render() {
  if (state.tab !== 'LIVE') destroyMapState(liveMapState);
  if (state.tab !== 'GEO_HISTORY') destroyMapState(historyMapState);

  const root = document.getElementById('portal-app');
  if (!root) return;

  if (!state.user) {
    destroyMaps();
    root.innerHTML = `
      <div class="login-shell">
        <div class="login-topbar">
          <div class="topbar-brand">
            <span class="brand-well">${portalIcon('brand', 20)}</span>
            <span class="topbar-title">IntraService - Отдел менеджера</span>
          </div>
          <button type="button" class="btn btn-outline" id="open-settings-btn">
            ${portalIcon('settings', 16)}
            <span>Настройки</span>
          </button>
        </div>

        <form class="login-card" id="portal-login-form">
          <div class="login-header">
            <span class="brand-well">${portalIcon('shield', 20)}</span>
            <div>
              <h1 class="login-title">Вход в отдел менеджера</h1>
              <p class="login-sub">Авторизация руководителей и администратора (версия 2.16.0)</p>
            </div>
          </div>

          <div class="form-field">
            <label class="hv-field-label" for="p-user">Логин</label>
            <input class="input" id="p-user" type="text" autocomplete="username" required>
          </div>
          <div class="form-field">
            <label class="hv-field-label" for="p-pass">Пароль</label>
            <input class="input" id="p-pass" type="password" autocomplete="current-password" required>
          </div>

          ${state.loginError ? `<div class="err-banner" role="alert">${esc(state.loginError)}</div>` : ''}
          <button type="submit" class="btn btn-primary btn-full">Войти</button>
        </form>
      </div>
      <div id="settings-modal-slot">${renderSettingsModalHtml()}</div>
    `;
    paintModalSwatches();
    bindSettingsModalEvents();
    document.getElementById('open-settings-btn')?.addEventListener('click', () => {
      state.showSettingsModal = true;
      state.privacyStatus = '';
      bindSettingsModalEvents();
    });
    document.getElementById('portal-login-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      state.loginError = '';
      const username = document.getElementById('p-user').value.trim();
      const password = document.getElementById('p-pass').value;
      try {
        const res = await apiJson('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password })
        });
        state.user = res.user;
        state.tab = 'LIVE';
        await loadLiveSnapshot();
        startLivePolling();
        render();
      } catch (err) {
        state.loginError = err.message || 'Ошибка входа';
        render();
      }
    });
    return;
  }

  destroyMaps();

  const isAdmin = state.user.role === 'admin';
  const counts = getLiveScopeCounts();

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-brand">
        <span class="brand-well">${portalIcon('brand', 20)}</span>
        <div>
          <div class="topbar-title">IntraService - Отдел менеджера</div>
          <div class="topbar-sub">Мониторинг выездных инженеров, маршруты и телеметрия</div>
        </div>
      </div>

      <nav class="nav-tabs" aria-label="Разделы портала">
        <button type="button" class="nav-tab ${state.tab === 'LIVE' ? 'active is-active' : ''}" data-ptab="LIVE" data-tab="LIVE">
          ${portalIcon('map', 16)}
          <span>Карта онлайн</span>
        </button>
        <button type="button" class="nav-tab ${state.tab === 'GEO_HISTORY' ? 'active is-active' : ''}" data-ptab="GEO_HISTORY" data-tab="GEO_HISTORY">
          ${portalIcon('history', 16)}
          <span>История геолокации</span>
        </button>
        ${isAdmin ? `
          <button type="button" class="nav-tab ${state.tab === 'ADMIN_LOGS' ? 'active is-active' : ''}" data-ptab="ADMIN_LOGS" data-tab="ADMIN_LOGS">
            ${portalIcon('logs', 16)}
            <span>Скрытые логи</span>
          </button>
        ` : ''}
      </nav>

      <div class="topbar-user">
        <span class="user-badge">${esc(state.user.displayName)} (${isAdmin ? 'Администратор' : 'Менеджер'})</span>
        <button type="button" class="btn btn-outline" id="open-settings-btn">
          ${portalIcon('settings', 16)}
          <span>Настройки</span>
        </button>
        <button type="button" class="btn btn-outline" id="portal-logout-btn">
          ${portalIcon('logout', 16)}
          <span>Выйти</span>
        </button>
      </div>
    </header>

    <main class="main-wrap">
      <div id="portal-banner-slot"></div>
      ${renderKpiBarHtml()}

      ${state.tab === 'LIVE' ? `
        <div class="live-grid">
          <aside class="panel sidebar ${state.sidebarCollapsed ? 'collapsed' : ''}" id="portal-sidebar">
            <div class="sidebar-header-row">
              <strong class="sb-title" id="live-total-count">Инженеры (${counts.filteredCount})</strong>
              <button type="button" class="sidebar-toggle" id="btnToggleSidebar" title="Свернуть или развернуть панель" aria-label="Свернуть или развернуть панель">
                ${portalIcon(state.sidebarCollapsed ? 'expand' : 'collapse', 15)}
                <span class="sb-btn-lbl">${state.sidebarCollapsed ? 'Развернуть' : 'Свернуть'}</span>
              </button>
            </div>

            <div class="sb-action-row">
              ${state.directoryMeta?.canSyncDirectory ? `
                <button type="button" class="btn btn-outline btn-compact" id="sync-dir-btn" ${state.syncingDirectory ? 'disabled' : ''}>
                  ${portalIcon('sync', 14)}
                  <span>${state.syncingDirectory ? 'Синхронизация...' : 'Из IntraService'}</span>
                </button>
              ` : ''}
              <button type="button" class="btn btn-outline btn-compact" id="refresh-live-btn">
                ${portalIcon('refresh', 14)}
                <span>Обновить</span>
              </button>
            </div>

            ${renderScopeButtonsHtml('live')}

            <div class="sb-search-wrap">
              <input class="input" id="portal-live-search" placeholder="Поиск по ФИО, логину, отделу..." value="${esc(state.liveSearch)}">
            </div>

            <div class="engineer-list" id="live-engineers-slot">${renderLiveEngineersListHtml()}</div>
          </aside>

          <div class="sidebar-resizer" id="sidebar-resizer" data-sidebar-resizer="1" role="separator" aria-orientation="vertical" aria-label="Изменить ширину боковой панели" title="Перетащите для изменения ширины, двойной клик для сброса"></div>

          <section class="panel live-main-panel">
            <div class="map-toolbar">
              <div class="toolbar-title-wrap">
                ${portalIcon('map', 18)}
                <span>Карта выездных инженеров</span>
              </div>
              <div class="toolbar-actions">
                <span class="pill pill-offline">${state.mapStyle === 'yandex' ? 'Яндекс Карты' : 'OpenStreetMap'}</span>
              </div>
            </div>
            <div id="live-map" class="map-box"></div>
            <div id="selected-eng-slot">${renderSelectedEngineerDetailHtml()}</div>
          </section>
        </div>
      ` : ''}

      ${state.tab === 'GEO_HISTORY' ? `
        <section class="panel">
          <div class="filter-bar">
            <div class="filter-item">
              <label class="hv-field-label">Группа</label>
              ${renderScopeButtonsHtml('geo')}
            </div>
            <div class="filter-item">
              <label class="hv-field-label" for="geo-eng-select">Инженер (логин / ФИО)</label>
              <select class="select" id="geo-eng-select">${renderEngineerOptions(state.geoFilterLogin, true)}</select>
            </div>
            <div class="filter-item">
              <label class="hv-field-label" for="geo-search-input">Поиск по ФИО / логину / адресу</label>
              <input class="input" id="geo-search-input" value="${esc(state.geoFilterSearch)}" placeholder="Например: Иванов или i.ivanov">
            </div>
            <div class="filter-item">
              <label class="hv-field-label" for="geo-date-input">Дата</label>
              <input class="input" id="geo-date-input" type="date" value="${esc(state.geoFilterDate)}">
            </div>
            <div class="filter-actions">
              <button type="button" class="btn btn-primary" id="geo-apply-btn">
                ${portalIcon('filter', 15)}
                <span>Показать</span>
              </button>
            </div>
          </div>

          <div id="history-map" class="map-box map-box-history"></div>

          <div id="geo-playback-slot">${renderGeoPlaybackSlotHtml()}</div>

          <div class="data-table-wrap">
            <table class="data-table hyp-table">
              <thead>
                <tr>
                  <th>Дата и время</th>
                  <th>Логин</th>
                  <th>ФИО</th>
                  <th>Событие</th>
                  <th>Координаты</th>
                  <th>Точность</th>
                  <th>Адрес</th>
                </tr>
              </thead>
              <tbody id="geo-history-tbody">
                ${renderGeoHistoryRowsHtml()}
              </tbody>
            </table>
          </div>
        </section>
      ` : ''}

      ${state.tab === 'ADMIN_LOGS' && isAdmin ? `
        <section class="panel">
          <div class="filter-bar">
            <div class="filter-item">
              <label class="hv-field-label" for="log-eng-select">Пользователь (логин / ФИО)</label>
              <select class="select" id="log-eng-select">${renderEngineerOptions(state.logFilterLogin)}</select>
            </div>
            <div class="filter-item">
              <label class="hv-field-label" for="log-search-input">Поиск по тексту / ошибке / ФИО</label>
              <input class="input" id="log-search-input" value="${esc(state.logFilterSearch)}" placeholder="Синхронизация, логин, ФИО...">
            </div>
            <div class="filter-item">
              <label class="hv-field-label" for="log-level-select">Уровень</label>
              <select class="select" id="log-level-select">
                <option value="">Все</option>
                <option value="info" ${state.logFilterLevel === 'info' ? 'selected' : ''}>Информация</option>
                <option value="warn" ${state.logFilterLevel === 'warn' ? 'selected' : ''}>Предупреждения</option>
                <option value="error" ${state.logFilterLevel === 'error' ? 'selected' : ''}>Ошибки</option>
              </select>
            </div>
            <div class="filter-item">
              <label class="hv-field-label" for="log-date-input">Дата</label>
              <input class="input" id="log-date-input" type="date" value="${esc(state.logFilterDate)}">
            </div>
            <div class="filter-actions">
              <button type="button" class="btn btn-primary" id="log-apply-btn">
                ${portalIcon('filter', 15)}
                <span>Применить</span>
              </button>
              <button type="button" class="btn btn-outline" id="log-csv-btn">
                ${portalIcon('export', 15)}
                <span>Экспорт CSV</span>
              </button>
            </div>
          </div>

          <div class="data-table-wrap">
            <table class="data-table hyp-table">
              <thead>
                <tr>
                  <th>Дата и время</th>
                  <th>Уровень</th>
                  <th>Событие</th>
                  <th>Логин</th>
                  <th>ФИО</th>
                  <th>Платформа / Версия</th>
                  <th>Сообщение и диагностика</th>
                </tr>
              </thead>
              <tbody>
                ${renderAdminLogsRowsHtml()}
              </tbody>
            </table>
          </div>
        </section>
      ` : ''}
    </main>

    <div id="settings-modal-slot">${renderSettingsModalHtml()}</div>
  `;

  paintModalSwatches();
  renderBannerSlot();
  bindPortalEvents();
  if (state.tab === 'LIVE') initLiveMap();
  if (state.tab === 'GEO_HISTORY') initHistoryMap();
}

function selectEngineerInLive(login, panToMap = true) {
  state.selectedEngineerLogin = login;
  const listEl = document.getElementById('live-engineers-slot');
  if (listEl) {
    listEl.querySelectorAll('[data-eng-login]').forEach((c) => {
      c.classList.toggle('selected', c.dataset.engLogin === state.selectedEngineerLogin);
    });
  }
  const detailSlot = document.getElementById('selected-eng-slot');
  if (detailSlot) {
    detailSlot.innerHTML = renderSelectedEngineerDetailHtml();
  }
  renderLiveMarkers();
  if (panToMap) {
    const eng = state.liveSnapshot.find((e) => e.login === state.selectedEngineerLogin);
    if (eng && hasValidCoords(eng.lastLat, eng.lastLon) && liveMapState.map) {
      liveMapState.map.setView([eng.lastLat, eng.lastLon], 14, { animate: true });
    }
  }
}

function bindLiveEngineerCardClicks() {
  const listEl = document.getElementById('live-engineers-slot');
  if (!listEl || listEl.dataset.delegatedBound === '1') return;
  listEl.dataset.delegatedBound = '1';

  listEl.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    if (ev.target.closest('button')) return;
    const card = ev.target.closest('[data-eng-login]');
    if (!card || !listEl.contains(card)) return;
    ev.preventDefault();
    selectEngineerInLive(card.dataset.engLogin);
  });

  listEl.addEventListener('click', async (ev) => {
    const addBtn = ev.target.closest('[data-portal-add]');
    if (addBtn && listEl.contains(addBtn)) {
      ev.stopPropagation();
      const login = addBtn.dataset.portalAdd;
      try {
        await apiJson('/manager/preferences', {
          method: 'POST',
          body: JSON.stringify({ filterConfigured: true, addLogins: [login] })
        });
        await loadLiveSnapshot();
        updateLiveDomIncremental();
        renderLiveMarkers();
      } catch (err) {
        showBanner(`Не удалось добавить инженера: ${err?.message || 'ошибка'}`, 'error');
      }
      return;
    }
    const hideBtn = ev.target.closest('[data-portal-hide]');
    if (hideBtn && listEl.contains(hideBtn)) {
      ev.stopPropagation();
      const login = hideBtn.dataset.portalHide;
      try {
        await apiJson('/manager/preferences', {
          method: 'POST',
          body: JSON.stringify({ filterConfigured: true, removeLogins: [login] })
        });
        await loadLiveSnapshot();
        updateLiveDomIncremental();
        renderLiveMarkers();
      } catch (err) {
        showBanner(`Не удалось скрыть инженера: ${err?.message || 'ошибка'}`, 'error');
      }
      return;
    }
    const card = ev.target.closest('[data-eng-login]');
    if (!card || !listEl.contains(card)) return;
    selectEngineerInLive(card.dataset.engLogin);
  });
}

function bindDetailHistoryButton() {
  const detailSlot = document.getElementById('selected-eng-slot');
  if (!detailSlot || detailSlot.dataset.delegatedBound === '1') return;
  detailSlot.dataset.delegatedBound = '1';
  detailSlot.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('#open-eng-history-btn');
    if (!btn || !detailSlot.contains(btn)) return;
    state.geoFilterLogin = btn.dataset.login || '';
    state.tab = 'GEO_HISTORY';
    try {
      await loadGeoHistory();
    } catch (err) {
      showBanner(`Не удалось загрузить историю: ${err?.message || 'ошибка'}`, 'error');
    }
    render();
  });
}

function bindSidebarInteractions() {
  const sidebar = document.getElementById('portal-sidebar');
  const resizer = document.getElementById('sidebar-resizer');
  const toggleBtn = document.getElementById('btnToggleSidebar');

  if (toggleBtn && sidebar) {
    toggleBtn.addEventListener('click', () => {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      writeLs(SIDEBAR_COLLAPSED_KEY, state.sidebarCollapsed ? '1' : '0');
      sidebar.classList.toggle('collapsed', state.sidebarCollapsed);
      toggleBtn.innerHTML = `${portalIcon(state.sidebarCollapsed ? 'expand' : 'collapse', 15)}<span class="sb-btn-lbl">${state.sidebarCollapsed ? 'Развернуть' : 'Свернуть'}</span>`;
      setTimeout(() => {
        liveMapState.map?.invalidateSize?.();
      }, 180);
    });
  }

  if (resizer && sidebar) {
    resizer.addEventListener('dblclick', () => {
      state.sidebarWidth = applySidebarWidth(272);
      liveMapState.map?.invalidateSize?.();
    });

    resizer.addEventListener('pointerdown', (ev) => {
      if (state.sidebarCollapsed) return;
      ev.preventDefault();
      const startX = ev.clientX;
      const startWidth = sidebar.getBoundingClientRect().width;
      resizer.classList.add('is-dragging');
      sidebar.classList.add('is-resizing');
      const isRtl = getComputedStyle(document.documentElement).direction === 'rtl';

      const onMove = (moveEv) => {
        const delta = isRtl ? (startX - moveEv.clientX) : (moveEv.clientX - startX);
        state.sidebarWidth = applySidebarWidth(startWidth + delta);
      };
      const onUp = () => {
        resizer.classList.remove('is-dragging');
        sidebar.classList.remove('is-resizing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        liveMapState.map?.invalidateSize?.();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }
}

function bindSettingsModalEvents() {
  const slot = document.getElementById('settings-modal-slot');
  if (!slot) return;
  slot.innerHTML = renderSettingsModalHtml();
  paintModalSwatches();
  if (!state.showSettingsModal) return;

  const closeSettings = () => {
    state.showSettingsModal = false;
    state.privacyStatus = '';
    bindSettingsModalEvents();
  };

  document.getElementById('close-settings-btn')?.addEventListener('click', closeSettings);
  document.getElementById('settings-modal-backdrop')?.addEventListener('click', (ev) => {
    if (ev.target.id === 'settings-modal-backdrop') closeSettings();
  });

  slot.querySelectorAll('[data-th]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.theme = btn.dataset.th;
      applyTheme(state.theme);
      bindSettingsModalEvents();
    });
  });

  slot.querySelectorAll('[data-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.accent = btn.dataset.acc;
      applyAccent(state.accent);
      bindSettingsModalEvents();
    });
  });

  slot.querySelectorAll('[data-icopack]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.iconPack = btn.dataset.icopack;
      writeLs(ICON_PACK_STORAGE_KEY, state.iconPack);
      render();
    });
  });

  slot.querySelectorAll('[data-mapstyle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapStyle = btn.dataset.mapstyle === 'yandex' ? 'yandex' : 'osm';
      writeLs(MAP_STYLE_KEY, state.mapStyle);
      if (state.tab === 'LIVE') initLiveMap();
      if (state.tab === 'GEO_HISTORY') initHistoryMap();
      render();
    });
  });

  document.getElementById('auto-refresh-switch')?.addEventListener('change', (ev) => {
    state.autoRefresh = Boolean(ev.target.checked);
    writeLs(AUTO_REFRESH_KEY, state.autoRefresh ? '1' : '0');
    if (state.autoRefresh) startLivePolling();
    else stopLivePolling();
  });

  document.getElementById('privacy-export-btn')?.addEventListener('click', async () => {
    try {
      const data = await apiJson('/privacy/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `intraservice-privacy-${state.user?.username || 'user'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      state.privacyStatus = 'Выгрузка данных сформирована.';
      bindSettingsModalEvents();
    } catch (err) {
      showBanner(`Ошибка экспорта данных: ${err?.message || 'ошибка'}`, 'error');
    }
  });

  document.getElementById('privacy-delete-btn')?.addEventListener('click', async () => {
    if (!window.confirm('Удалить вашу историю координат, диагностические логи и кэш заявок?')) return;
    try {
      const res = await apiJson('/privacy/data', { method: 'DELETE', body: JSON.stringify({ scrubProfile: false }) });
      state.privacyStatus = `Удалено записей: гео=${res.geoDeleted || 0}, логи=${res.logsDeleted || 0}, заявки=${res.ticketsDeleted || 0}.`;
      bindSettingsModalEvents();
    } catch (err) {
      showBanner(`Ошибка удаления данных: ${err?.message || 'ошибка'}`, 'error');
    }
  });
}

function bindPortalEvents() {
  document.getElementById('open-settings-btn')?.addEventListener('click', () => {
    state.showSettingsModal = true;
    state.privacyStatus = '';
    bindSettingsModalEvents();
  });

  bindSettingsModalEvents();

  document.getElementById('portal-logout-btn')?.addEventListener('click', async () => {
    try {
      await apiJson('/auth/logout', { method: 'POST' });
    } catch {}
    stopLivePolling();
    destroyMaps();
    state.user = null;
    state.bannerMessage = '';
    render();
  });

  document.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.tab = btn.dataset.ptab;
      clearBanner();
      try {
        if (state.tab === 'LIVE') await loadLiveSnapshot();
        if (state.tab === 'GEO_HISTORY') await loadGeoHistory();
        if (state.tab === 'ADMIN_LOGS') await loadAdminLogs();
      } catch (err) {
        showBanner(`Ошибка загрузки вкладки: ${err?.message || 'ошибка сети'}`, 'error');
      }
      render();
    });
  });

  document.getElementById('refresh-live-btn')?.addEventListener('click', async () => {
    try {
      await loadLiveSnapshot();
      updateLiveDomIncremental();
      renderLiveMarkers();
      clearBanner();
    } catch (err) {
      showBanner(`Не удалось обновить список: ${err?.message || 'ошибка сети'}`, 'error');
    }
  });

  document.getElementById('sync-dir-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('sync-dir-btn');
    state.syncingDirectory = true;
    if (btn) btn.disabled = true;
    try {
      const syncRes = await apiJson('/manager/sync-directory', { method: 'POST', body: '{}' });
      await loadLiveSnapshot();
      updateLiveDomIncremental();
      renderLiveMarkers();
      if (!syncRes.ok) {
        showBanner(syncRes.error || 'Синхронизация с IntraService завершилась с ошибкой', 'error');
      } else {
        showBanner(`Справочник обновлен: загружено инженеров ${syncRes.syncedCount || 0} (всего ${syncRes.totalCount || 0})`, 'success');
      }
    } catch (err) {
      showBanner(`Ошибка синхронизации с IntraService: ${err?.message || 'ошибка сети'}`, 'error');
    } finally {
      state.syncingDirectory = false;
      const curBtn = document.getElementById('sync-dir-btn');
      if (curBtn) curBtn.disabled = false;
    }
  });

  document.querySelectorAll('[data-portal-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.teamScope = btn.dataset.portalScope;
      updateLiveDomIncremental();
      renderLiveMarkers();
    });
  });

  document.getElementById('portal-live-search')?.addEventListener('input', (ev) => {
    state.liveSearch = ev.target.value;
    updateLiveDomIncremental();
    renderLiveMarkers();
  });

  bindSidebarInteractions();
  bindLiveEngineerCardClicks();
  bindDetailHistoryButton();

  document.querySelectorAll('[data-geo-portal-scope]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.teamScope = btn.dataset.geoPortalScope;
      document.querySelectorAll('[data-geo-portal-scope]').forEach((b) => {
        const isActive = (state.teamScope !== 'ALL' && b.dataset.geoPortalScope === 'MINE') ||
          (state.teamScope === 'ALL' && b.dataset.geoPortalScope === 'ALL');
        b.classList.toggle('is-active', isActive);
      });
      try {
        await loadGeoHistory();
        const selEl = document.getElementById('geo-eng-select');
        if (selEl) selEl.innerHTML = renderEngineerOptions(state.geoFilterLogin, true);
        updateHistoryDomAndMap();
      } catch (err) {
        showBanner(`Не удалось загрузить историю: ${err?.message || 'ошибка сети'}`, 'error');
      }
    });
  });

  document.getElementById('geo-apply-btn')?.addEventListener('click', async () => {
    state.geoFilterLogin = document.getElementById('geo-eng-select')?.value || '';
    state.geoFilterSearch = document.getElementById('geo-search-input')?.value || '';
    state.geoFilterDate = document.getElementById('geo-date-input')?.value || '';
    try {
      await loadGeoHistory();
      updateHistoryDomAndMap();
      clearBanner();
    } catch (err) {
      showBanner(`Не удалось загрузить историю: ${err?.message || 'ошибка сети'}`, 'error');
    }
  });

  document.getElementById('log-apply-btn')?.addEventListener('click', async () => {
    state.logFilterLogin = document.getElementById('log-eng-select')?.value || '';
    state.logFilterSearch = document.getElementById('log-search-input')?.value || '';
    state.logFilterLevel = document.getElementById('log-level-select')?.value || '';
    state.logFilterDate = document.getElementById('log-date-input')?.value || '';
    try {
      await loadAdminLogs();
      clearBanner();
      render();
    } catch (err) {
      showBanner(`Не удалось загрузить логи: ${err?.message || 'ошибка сети'}`, 'error');
    }
  });

  document.getElementById('log-csv-btn')?.addEventListener('click', () => {
    const qs = new URLSearchParams();
    if (state.logFilterLogin) qs.set('login', state.logFilterLogin);
    if (state.logFilterSearch) qs.set('search', state.logFilterSearch);
    if (state.logFilterLevel) qs.set('level', state.logFilterLevel);
    if (state.logFilterDate) qs.set('date', state.logFilterDate);
    window.open(`${apiBase}/admin/logs.csv?${qs.toString()}`, '_blank');
  });
}

/* Global Escape LIFO stack for closing active modals/popovers */
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (state.showSettingsModal) {
    state.showSettingsModal = false;
    state.privacyStatus = '';
    bindSettingsModalEvents();
  }
});

function createTileLayerWithFallback(styleKey, forceCartoFallback, onFallbackNeeded) {
  if (!window.L) return null;
  const useYandex = styleKey === 'yandex' && !forceCartoFallback;
  let url;
  const opts = { maxZoom: 19 };
  if (forceCartoFallback) {
    url = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png';
    opts.subdomains = 'abcd';
    opts.attribution = '&copy; OpenStreetMap, &copy; CARTO';
  } else if (useYandex) {
    url = 'https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=2&lang=ru_RU';
    opts.attribution = '&copy; Яндекс';
  } else {
    url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    opts.attribution = '&copy; OpenStreetMap contributors';
  }

  let loadedTiles = 0;
  let failedTiles = 0;
  const layer = window.L.tileLayer(url, opts);
  layer.on('tileload', () => {
    loadedTiles += 1;
  });
  layer.on('tileerror', () => {
    failedTiles += 1;
    if (!forceCartoFallback && loadedTiles === 0 && failedTiles >= 4 && typeof onFallbackNeeded === 'function') {
      onFallbackNeeded();
    }
  });
  return layer;
}

/* Shared Leaflet map initializer deduplicating initLiveMap and initHistoryMap */
function createPortalMap(containerId, mapState, onRenderLayers, onFallbackRebuild) {
  const el = document.getElementById(containerId);
  if (!el || !window.L) return;
  const style = state.mapStyle === 'yandex' ? 'yandex' : 'osm';
  const useYandexCrs = style === 'yandex' && !mapState.fallbackUsed;

  const needsProjectionRebuild = mapState.map && (
    (mapState.style === 'yandex' && !mapState.fallbackUsed) !== useYandexCrs ||
    mapState.style !== style
  );

  if (needsProjectionRebuild) {
    const prevCenter = mapState.map.getCenter();
    const prevZoom = mapState.map.getZoom();
    mapState.map.remove();
    mapState.map = null;
    mapState.layerGroup = null;
    mapState.tileLayer = null;
    mapState.markersByLogin.clear();
    mapState.map = window.L.map(el, {
      crs: useYandexCrs ? window.L.CRS.EPSG3395 : window.L.CRS.EPSG3857,
      attributionControl: true
    }).setView(prevCenter || [55.7558, 37.6173], prevZoom || 10);
    if (mapState.map.attributionControl) mapState.map.attributionControl.setPrefix(false);
    mapState.layerGroup = window.L.layerGroup().addTo(mapState.map);
  } else if (!mapState.map) {
    mapState.map = window.L.map(el, {
      crs: useYandexCrs ? window.L.CRS.EPSG3395 : window.L.CRS.EPSG3857,
      attributionControl: true
    }).setView([55.7558, 37.6173], 10);
    if (mapState.map.attributionControl) mapState.map.attributionControl.setPrefix(false);
    mapState.layerGroup = window.L.layerGroup().addTo(mapState.map);
  }

  if (mapState.tileLayer) mapState.map.removeLayer(mapState.tileLayer);
  mapState.style = style;
  mapState.tileLayer = createTileLayerWithFallback(style, mapState.fallbackUsed, () => {
    mapState.fallbackUsed = true;
    onFallbackRebuild();
  });
  if (mapState.tileLayer) mapState.tileLayer.addTo(mapState.map);
  onRenderLayers();
}

function initLiveMap() {
  createPortalMap('live-map', liveMapState, renderLiveMarkers, initLiveMap);
}

function initHistoryMap() {
  createPortalMap('history-map', historyMapState, renderHistoryLayers, initHistoryMap);
}

function hasValidCoords(lat, lon) {
  if (lat == null || lon == null || lat === '' || lon === '') return false;
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
  if (Math.abs(la) < 0.0001 && Math.abs(lo) < 0.0001) return false;
  return la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

function makeLiveMarkerIcon(eng, isSel) {
  const isOnline = Boolean(eng.online ?? eng.isOnline);
  return window.L.divIcon({
    className: 'eng-marker-wrap',
    html: `<div class="eng-marker-pin ${isSel ? 'selected' : ''}"><span class="eng-marker-dot ${isOnline ? 'online' : ''}"></span><span>${esc(eng.fio || eng.login)}</span></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

/* Deduplicated Map Popup: FIO + quick status + "Подробнее" */
function makeLivePopupHtml(eng) {
  const isOnline = Boolean(eng.online ?? eng.isOnline);
  const statusText = isOnline ? 'Онлайн' : 'Офлайн';
  return `
    <div class="map-popup-box">
      <strong>${esc(eng.fio || eng.login)}</strong>
      <span>${statusText} - В работе: ${eng.inWorkCount}${eng.overdueCount ? `, просрочено: ${eng.overdueCount}` : ''}</span>
      <button type="button" class="btn btn-primary btn-compact" data-popup-detail="${esc(eng.login)}">Подробнее</button>
    </div>
  `;
}

function renderLiveMarkers() {
  if (!liveMapState.map || !liveMapState.layerGroup || !window.L) return;
  const visible = getPortalFilteredEngineers();
  const nextLogins = new Set();
  const bounds = [];

  for (const eng of visible) {
    if (!hasValidCoords(eng.lastLat, eng.lastLon)) continue;
    const key = String(eng.login || '').toLowerCase();
    nextLogins.add(key);
    const isSel = eng.login === state.selectedEngineerLogin;
    const latLng = [Number(eng.lastLat), Number(eng.lastLon)];
    bounds.push(latLng);

    const existing = liveMapState.markersByLogin.get(key);
    if (existing) {
      existing.setLatLng(latLng);
      existing.setIcon(makeLiveMarkerIcon(eng, isSel));
      existing.setPopupContent(makeLivePopupHtml(eng));
    } else {
      const marker = window.L.marker(latLng, { icon: makeLiveMarkerIcon(eng, isSel) });
      marker.bindPopup(makeLivePopupHtml(eng));
      marker.on('click', () => selectEngineerInLive(eng.login, false));
      marker.on('popupopen', (ev) => {
        const popupEl = ev.popup?.getElement?.();
        const detailBtn = popupEl?.querySelector?.('[data-popup-detail]');
        if (detailBtn) {
          detailBtn.addEventListener('click', () => {
            selectEngineerInLive(detailBtn.dataset.popupDetail, false);
            document.getElementById('selected-eng-slot')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          });
        }
      });
      marker.addTo(liveMapState.layerGroup);
      liveMapState.markersByLogin.set(key, marker);
    }
  }

  for (const [key, marker] of liveMapState.markersByLogin.entries()) {
    if (!nextLogins.has(key)) {
      liveMapState.layerGroup.removeLayer(marker);
      liveMapState.markersByLogin.delete(key);
    }
  }

  if (bounds.length > 0 && !liveMapState.hasInitialFit) {
    liveMapState.hasInitialFit = true;
    liveMapState.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  }
}

function updateHistoryDomAndMap() {
  const tbody = document.getElementById('geo-history-tbody');
  if (tbody) tbody.innerHTML = renderGeoHistoryRowsHtml();

  const pbSlot = document.getElementById('geo-playback-slot');
  if (pbSlot) pbSlot.innerHTML = renderGeoPlaybackSlotHtml();

  renderHistoryLayers();
}

function renderHistoryLayers() {
  if (!historyMapState.map || !historyMapState.layerGroup || !window.L) return;
  historyMapState.layerGroup.clearLayers();
  const ordered = [...state.geoHistory].reverse().filter((g) => hasValidCoords(g.lat, g.lon));
  const latLngs = ordered.map((g) => [Number(g.lat), Number(g.lon)]);
  const byLogin = new Map();
  for (const g of ordered) {
    const key = String(g.login || '_');
    if (!byLogin.has(key)) byLogin.set(key, []);
    byLogin.get(key).push([Number(g.lat), Number(g.lon)]);
  }
  const palette = ['#2563eb', '#059669', '#7c3aed', '#ea580c'];
  let cIdx = 0;
  for (const seg of byLogin.values()) {
    if (seg.length > 1) {
      window.L.polyline(seg, { color: palette[cIdx % palette.length], weight: 4, opacity: 0.8 }).addTo(historyMapState.layerGroup);
    }
    cIdx += 1;
  }
  ordered.forEach((g, idx) => {
    const icon = window.L.divIcon({
      className: 'geo-point-wrap',
      html: `<div class="geo-point-pin">${idx + 1}</div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
    const marker = window.L.marker([g.lat, g.lon], { icon });
    marker.bindPopup(`<strong>${esc(g.createdText)}</strong><br>${esc(g.fio || g.login)}<br>${esc(g.eventType)}<br>${esc(g.address || '')}`);
    marker.addTo(historyMapState.layerGroup);
  });
  if (latLngs.length > 0) {
    historyMapState.map.fitBounds(latLngs, { padding: [35, 35], maxZoom: 15 });
  }

  const slider = document.getElementById('geo-time-slider');
  const label = document.getElementById('geo-play-label');
  const updatePlayback = (idxVal) => {
    const item = ordered[idxVal];
    if (!item || !label) return;
    label.textContent = `${item.createdText} - ${item.fio || item.login} (${item.address || item.eventType})`;
    if (historyMapState.map) historyMapState.map.panTo([item.lat, item.lon], { animate: true });
  };
  if (slider) {
    slider.addEventListener('input', () => updatePlayback(Number(slider.value)));
    updatePlayback(Number(slider.value));
  }
}

bootstrap();
