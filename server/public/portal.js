const apiBase = `${window.location.origin}/api`;
const APP_VERSION = '2.20.0';
const APP_BUILD = '61';
const THEME_STORAGE_KEY = 'intra_portal_theme_v5';
const ACCENT_STORAGE_KEY = 'intra_portal_accent_v5';
const ICON_PACK_STORAGE_KEY = 'intra_portal_icon_pack_v5';
const STRUCT_STORAGE_KEY = 'intra_portal_struct_v5';
const FONT_STORAGE_KEY = 'intra_portal_font_v5';
const SCALE_STORAGE_KEY = 'intra_portal_scale_v5';
const LANG_STORAGE_KEY = 'intra_portal_lang_v5';
const SIDEBAR_WIDTH_KEY = 'intra_portal_sidebar_w';
const SIDEBAR_COLLAPSED_KEY = 'intra_portal_sidebar_collapsed';
const AUTO_REFRESH_KEY = 'intra_portal_auto_refresh';
const MAP_STYLE_KEY = 'intra_portal_map_style';

const THEMES = [
  { id: 't01', name: 'STORM DAY', swatch: '#f8fafd', metaColor: '#f1f5fb', mode: 'light' },
  { id: 't02', name: 'STORM NIGHT', swatch: '#0d1016', metaColor: '#06070a', mode: 'dark' },
  { id: 't03', name: 'STORM MIDNIGHT', swatch: '#18163e', metaColor: '#0a091c', mode: 'dark' },
  { id: 't04', name: 'STORM DREAM', swatch: '#e4d2fc', metaColor: '#e4d2fc', mode: 'light' },
  { id: 't05', name: 'STORM ELEMENTS', swatch: '#e8e4d4', metaColor: '#efede4', mode: 'light' },
  { id: 't06', name: 'STORM GOTHIC', swatch: '#21172b', metaColor: '#100b14', mode: 'dark' },
  { id: 't07', name: 'STORM ENERGY', swatch: '#15273e', metaColor: '#09121e', mode: 'dark' },
  { id: 't08', name: 'STORM BLADE', swatch: '#1f252d', metaColor: '#0f1216', mode: 'dark' },
  { id: 't09', name: 'STORM ELECTRO', swatch: '#102d47', metaColor: '#061522', mode: 'dark' },
  { id: 't10', name: 'STORM FANTASY', swatch: '#251c45', metaColor: '#130e24', mode: 'dark' },
  { id: 't11', name: 'STORM CYBERPUNK 2077', swatch: '#fcee0a', metaColor: '#08070c', mode: 'dark' },
  { id: 't12', name: 'STORM WARHAMMER 40K', swatch: '#d4af37', metaColor: '#0b0908', mode: 'dark' },
  { id: 't13', name: 'STORM CITY', swatch: '#b9c3d1', metaColor: '#b9c3d1', mode: 'light' }
];

const ACCENTS = [
  { key: 'violet', hex: '#8b5cf6', name: 'Фиолетовый', top: '#7c3aed', bot: '#6d28d9' },
  { key: 'cyan', hex: '#06b6d4', name: 'Голубой', top: '#0e7490', bot: '#155e75' },
  { key: 'blue', hex: '#3b82f6', name: 'Синий', top: '#2563eb', bot: '#1d4ed8' },
  { key: 'indigo', hex: '#6366f1', name: 'Индиго', top: '#4f46e5', bot: '#4338ca' },
  { key: 'teal', hex: '#14b8a6', name: 'Бирюзовый', top: '#0f766e', bot: '#115e59' },
  { key: 'emerald', hex: '#10b981', name: 'Изумрудный', top: '#047857', bot: '#065f46' },
  { key: 'lime', hex: '#84cc16', name: 'Лайм', top: '#4d7c0f', bot: '#3f6212' },
  { key: 'amber', hex: '#f59e0b', name: 'Янтарный', top: '#b45309', bot: '#92400e' },
  { key: 'orange', hex: '#f97316', name: 'Оранжевый', top: '#c2410c', bot: '#9a3412' },
  { key: 'crimson', hex: '#ef4444', name: 'Кармин', top: '#dc2626', bot: '#b91c1c' },
  { key: 'rose', hex: '#f43f5e', name: 'Розовый', top: '#e11d48', bot: '#be123c' },
  { key: 'pink', hex: '#ec4899', name: 'Малиновый', top: '#db2777', bot: '#be185d' },
  { key: 'platinum', hex: '#e2e8f0', name: 'Платиновый', top: '#475569', bot: '#334155' }
];

const DEFAULT_ICON_PACK = 'sculpted_toy_hd';
const ICON_PACKS = [
  { id: 'sculpted_toy_hd', name: 'Точеная 3D-Миниатюра HD' },
  { id: 'ultra_gloss_3d', name: 'Ультра-четкий Нео-3D Глянец' },
  { id: 'jewel_enamel_chrome', name: 'Ювелирная Эмаль и Хром' },
  { id: 'hyper_vector_25d', name: 'Кристальный Гипер-Вектор 2.5D' },
  { id: 'studio_cel_vivid', name: 'Нео-Поп Цел-Шейдинг 3D' },
  { id: 'anodized_neon_precision', name: 'Анодированный Титан и Неон' },
  { id: 'crisp_optical_glass', name: 'Оптический Кристалл' },
  { id: 'vivid_porcelain_3d', name: 'Глазурованная 3D-Керамика HD' },
  { id: 'premium_ink_vivid', name: 'Премиум Иллюстрация (Ink & Vivid)' },
  { id: 'luxe_electro_3d', name: 'Кибер-Золото и Электро' }
];

const APPROVED_ICON_PACK_SET = new Set(ICON_PACKS.map((p) => p.id));

const STRUCTS = [
  { id: 's1', name: 'Боковая панель' },
  { id: 's2', name: 'Верхняя панель' },
  { id: 's3', name: 'Нижний док' },
  { id: 's4', name: 'Двойная панель' },
  { id: 's5', name: 'Остров' }
];

const FONTS = [
  { id: 'Century Gothic', css: '"Century Gothic", "URW Gothic", "AppleGothic", sans-serif' },
  { id: 'Inter Variable', css: '"Inter Variable", "Inter", "Segoe UI", system-ui, sans-serif' },
  { id: 'Plus Jakarta Sans', css: '"Plus Jakarta Sans", "Segoe UI", sans-serif' },
  { id: 'Geist Sans', css: '"Geist Sans", "Inter", "Segoe UI", sans-serif' },
  { id: 'Manrope', css: '"Manrope", "Segoe UI", sans-serif' },
  { id: 'Outfit', css: '"Outfit", "Century Gothic", sans-serif' },
  { id: 'Montserrat', css: '"Montserrat", "Segoe UI", sans-serif' },
  { id: 'Rubik', css: '"Rubik", "Segoe UI", sans-serif' },
  { id: 'Orbitron', css: '"Orbitron", "Segoe UI", sans-serif' },
  { id: 'JetBrains Mono', css: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace' },
  { id: 'Fira Code', css: '"Fira Code", "Cascadia Code", Consolas, monospace' }
];

const SCALES = [
  { id: '0.85', label: '85%' },
  { id: '0.95', label: '95%' },
  { id: '1', label: '100%' },
  { id: '1.1', label: '110%' },
  { id: '1.25', label: '125%' }
];

const STORM_LANGUAGES = [
  { code: 'auto', native: 'Авто (система)', rtl: false },
  { code: 'ru', native: 'Русский', rtl: false },
  { code: 'en', native: 'English', rtl: false },
  { code: 'de', native: 'Deutsch', rtl: false },
  { code: 'es', native: 'Español', rtl: false },
  { code: 'fr', native: 'Français', rtl: false },
  { code: 'it', native: 'Italiano', rtl: false },
  { code: 'pt-BR', native: 'Português (Brasil)', rtl: false },
  { code: 'vi', native: 'Tiếng Việt', rtl: false },
  { code: 'be', native: 'Беларуская', rtl: false },
  { code: 'uk', native: 'Українська', rtl: false },
  { code: 'ur', native: 'اردو', rtl: true },
  { code: 'ar', native: 'العربية', rtl: true },
  { code: 'hi', native: 'हिन्दी', rtl: false },
  { code: 'bn', native: 'বাংলা', rtl: false },
  { code: 'ja', native: '日本語', rtl: false },
  { code: 'zh', native: '简体中文', rtl: false }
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

function normalizeIconPackId(raw) {
  const val = String(raw || '').trim();
  if (APPROVED_ICON_PACK_SET.has(val)) return val;
  if (
    !val ||
    val === 'minimal' ||
    val === 'studio_3d' ||
    val === 'neo_enamel' ||
    val === 'vector_ink' ||
    val === 'duotone_pro' ||
    val === 'sovereign_3d' ||
    val.startsWith('prism_')
  ) {
    return DEFAULT_ICON_PACK;
  }
  return DEFAULT_ICON_PACK;
}

function clampSidebarWidth(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 224;
  return Math.max(224, Math.min(420, Math.round(num)));
}

function loadSavedTheme() {
  const saved = readLs(THEME_STORAGE_KEY, '');
  if (THEMES.some((t) => t.id === saved)) return saved;
  return 't03';
}

function loadSavedAccent() {
  const saved = readLs(ACCENT_STORAGE_KEY, '');
  if (ACCENTS.some((a) => a.hex === saved)) return saved;
  return '#8b5cf6';
}

function loadSavedIconPack() {
  const raw = readLs(ICON_PACK_STORAGE_KEY, '') || readLs('intra_portal_icon_pack_v3', '');
  const normalized = normalizeIconPackId(raw);
  if (raw && raw !== normalized) {
    writeLs(ICON_PACK_STORAGE_KEY, normalized);
  }
  return normalized;
}

function loadSavedStruct() {
  const saved = readLs(STRUCT_STORAGE_KEY, '');
  return STRUCTS.some((s) => s.id === saved) ? saved : 's1';
}

function loadSavedFont() {
  const saved = readLs(FONT_STORAGE_KEY, '');
  return FONTS.some((f) => f.id === saved) ? saved : 'Century Gothic';
}

function loadSavedScale() {
  const saved = readLs(SCALE_STORAGE_KEY, '');
  return SCALES.some((s) => s.id === saved) ? saved : '1';
}

function loadSavedLang() {
  const saved = readLs(LANG_STORAGE_KEY, '');
  return STORM_LANGUAGES.some((l) => l.code === saved) ? saved : 'ru';
}

function getAccentKeyByHex(hex) {
  const item = ACCENTS.find((a) => a.hex === hex);
  return item ? item.key : 'default';
}

function applyTheme(themeId) {
  const theme = THEMES.find((t) => t.id === themeId) || THEMES[2];
  const valid = theme.id;
  document.documentElement.setAttribute('data-theme', valid);
  if (document.body) {
    document.body.className = `theme-${valid}`;
    document.body.setAttribute('data-theme', valid);
  }
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', theme.mode === 'dark' ? 'only dark' : 'only light');
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', theme.metaColor || theme.swatch);
  }
  writeLs(THEME_STORAGE_KEY, valid);
}

function applyAccent(hex) {
  const item = ACCENTS.find((a) => a.hex === hex) || ACCENTS[0];
  const root = document.documentElement;
  root.style.setProperty('--accent', item.hex);
  root.style.setProperty('--t-accent', item.hex);
  root.style.setProperty('--accent-top', item.top);
  root.style.setProperty('--accent-bot', item.bot);
  root.style.setProperty('--accent-fg', '#ffffff');
  writeLs(ACCENT_STORAGE_KEY, item.hex);
}

function applyIconPack(packId) {
  const valid = normalizeIconPackId(packId);
  document.documentElement.setAttribute('data-icon-pack', valid);
  if (document.body) {
    document.body.setAttribute('data-icon-pack', valid);
  }
  writeLs(ICON_PACK_STORAGE_KEY, valid);
  return valid;
}

function applyStruct(structId) {
  const valid = STRUCTS.some((s) => s.id === structId) ? structId : 's1';
  document.documentElement.setAttribute('data-struct', valid);
  if (document.body) {
    document.body.setAttribute('data-struct', valid);
  }
  writeLs(STRUCT_STORAGE_KEY, valid);
  return valid;
}

function applyFont(fontName) {
  const meta = FONTS.find((f) => f.id === fontName) || FONTS[0];
  document.documentElement.style.setProperty('--font-family', meta.css);
  document.documentElement.style.setProperty('--t-font', meta.css);
  writeLs(FONT_STORAGE_KEY, meta.id);
  return meta.id;
}

function applyScale(scaleVal) {
  const valid = SCALES.some((s) => s.id === String(scaleVal)) ? String(scaleVal) : '1';
  document.documentElement.style.setProperty('--portal-scale', valid);
  document.documentElement.setAttribute('data-scale', valid);
  writeLs(SCALE_STORAGE_KEY, valid);
  return valid;
}

function applyLang(langCode) {
  const meta = STORM_LANGUAGES.find((l) => l.code === langCode) || STORM_LANGUAGES[1];
  document.documentElement.setAttribute('data-lang', meta.code);
  document.documentElement.setAttribute('lang', meta.code === 'auto' ? 'ru' : meta.code);
  document.documentElement.setAttribute('dir', meta.rtl ? 'rtl' : 'ltr');
  writeLs(LANG_STORAGE_KEY, meta.code);
  return meta.code;
}

function applySidebarWidth(widthPx) {
  const clamped = clampSidebarWidth(widthPx);
  document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
  writeLs(SIDEBAR_WIDTH_KEY, clamped);
  return clamped;
}

function getTodayIsoLocal() {
  const d = new Date();
  const pad2 = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function shiftIsoDate(isoStr, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '').trim());
  const base = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : new Date();
  base.setUTCDate(base.getUTCDate() + Number(deltaDays || 0));
  const pad2 = (v) => String(v).padStart(2, '0');
  return `${base.getUTCFullYear()}-${pad2(base.getUTCMonth() + 1)}-${pad2(base.getUTCDate())}`;
}

function formatIsoToRu(isoStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '').trim());
  if (!m) return String(isoStr || '');
  return `${m[3]}.${m[2]}.${m[1]}`;
}

const todayInitIso = getTodayIsoLocal();
const isCompactViewport = typeof window !== 'undefined' && window.innerWidth <= 768;

const state = {
  user: null,
  tab: 'LIVE', // LIVE | MAP | STATS | GEO_HISTORY | ADMIN_LOGS
  mapStyle: readLs(MAP_STYLE_KEY, 'osm') === 'yandex' ? 'yandex' : 'osm',
  theme: loadSavedTheme(),
  accent: loadSavedAccent(),
  iconPack: loadSavedIconPack(),
  struct: loadSavedStruct(),
  font: loadSavedFont(),
  scale: loadSavedScale(),
  lang: loadSavedLang(),
  sidebarWidth: clampSidebarWidth(readLs(SIDEBAR_WIDTH_KEY, '224')),
  sidebarCollapsed: readLs(SIDEBAR_COLLAPSED_KEY, '0') === '1',
  autoRefresh: readLs(AUTO_REFRESH_KEY, '1') !== '0',
  engineers: [],
  liveSnapshot: [],
  managerPrefs: { filterConfigured: false, selectedLogins: [] },
  directoryMeta: null,
  teamScope: 'AUTO',
  liveSearch: '',
  selectedEngineerLogin: '',
  statsPreset: 'today',
  statsDay: todayInitIso,
  statsFrom: todayInitIso,
  statsTo: todayInitIso,
  statsSearch: '',
  statsSortKey: 'totalCount',
  statsSortDir: 'desc',
  statsData: null,
  statsLoading: false,
  statsDetailLogin: '',
  statsDetailTickets: [],
  statsDetailLoading: false,
  statsFiltersCollapsed: false,
  statsSummaryCollapsed: isCompactViewport,
  liveSummaryCollapsed: isCompactViewport,
  statsMobileFiltersOpen: false,
  geoHistory: [],
  geoFilterLogin: '',
  geoFilterSearch: '',
  geoFilterDate: '',
  geoPlayIndex: 0,
  historyMapExpandedMobile: false,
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
  showHotkeyModal: false,
  showExportModal: false,
  exportTab: 'STATS_XLSX',
  exportPreset: 'today',
  exportDay: todayInitIso,
  exportFrom: todayInitIso,
  exportTo: todayInitIso,
  exportScope: 'ALL',
  exportGroupBy: 'department',
  exportSelectedLogins: [],
  exportSelectionTouched: false,
  exportPartnerSearch: '',
  exportLoading: false,
  exportStatus: '',
  exportStatusType: 'success',
  exportRoutesData: null,
  exportMapPngUrl: '',
  exportMapPngBlob: null,
  tabBackStack: [],
  historyGuardSeeded: false,
  isFullscreen: Boolean(document.fullscreenElement),
  preFullscreenScroll: null,
  privacyStatus: ''
};

applyTheme(state.theme);
applyAccent(state.accent);
applyIconPack(state.iconPack);
applyStruct(state.struct);
applyFont(state.font);
applyScale(state.scale);
applyLang(state.lang);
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
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/* =========================================================================
   STORM PRISM 5.0.0 - 10 Crisp Unboxed Icon Packs + Ecosystem Helpers
   ========================================================================= */
const ICON_PATHS = {
  brand: `<path fill="var(--ico-sky)" d="M12 2L3 7v10l9 5 9-5V7l-9-5z"/><path fill="var(--ico-cyan)" d="M12 4.5L5.5 8.1v7.8L12 19.5l6.5-3.6V8.1L12 4.5z"/><rect x="9.5" y="9.5" width="5" height="5" rx="1.5" fill="var(--ico-amber)"/>`,
  users: `<circle cx="9.2" cy="8.2" r="3.4" fill="var(--ico-sky)"/><path fill="var(--ico-indigo)" d="M3.5 18.5c0-2.6 2.5-4.2 5.7-4.2s5.7 1.6 5.7 4.2V20H3.5v-1.5z"/><circle cx="16.8" cy="9.4" r="2.6" fill="var(--ico-teal)"/><path fill="var(--ico-cyan)" d="M15.8 14.8c2.6.3 4.7 1.6 4.7 3.7V20h-4.7v-5.2z"/>`,
  map: `<path fill="none" stroke="var(--ico-teal)" stroke-width="1.85" stroke-linejoin="round" d="M3.5 5.4L9 3.4l6 2.1 5.5-2v15.1L15 20.6l-6-2.1-5.5 2V5.4z"/><path fill="none" stroke="var(--ico-emerald)" stroke-width="1.65" d="M9 3.4v15.1M15 5.5v15.1"/><circle cx="12" cy="11.8" r="1.9" fill="var(--ico-amber)" stroke="none"/>`,
  chart: `<rect x="3.5" y="12" width="4" height="8" rx="1.2" fill="var(--ico-sky)"/><rect x="10" y="7" width="4" height="13" rx="1.2" fill="var(--ico-indigo)"/><rect x="16.5" y="4" width="4" height="16" rx="1.2" fill="var(--ico-emerald)"/><path fill="var(--ico-amber)" d="M4 8.5l6-3.5 4.2 2.2 5.5-4 1.1 1.6-6.4 4.6-4.3-2.2-5 2.9z"/>`,
  history: `<path fill="var(--ico-sky)" d="M12 3a9 9 0 1 0 9 9h-2.2A6.8 6.8 0 1 1 12 5.2V8l4.2-3.6L12 .8V3z"/><path fill="var(--ico-violet)" d="M11.2 7.5v5.1l4.1 2.4.9-1.5-3.2-1.9V7.5h-1.8z"/>`,
  logs: `<path fill="var(--ico-violet)" d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"/><rect x="5" y="7" width="14" height="12" rx="1.2" fill="var(--ico-indigo)" opacity="0.35"/><path fill="var(--ico-lime)" d="M7.2 15.8l3.2-3.2-3.2-3.2 1.4-1.4 4.6 4.6-4.6 4.6z"/><rect x="12.5" y="15" width="5" height="2" rx="0.8" fill="var(--ico-cyan)"/>`,
  work: `<path fill="var(--ico-sky)" d="M22.2 18.6l-8.6-8.6c.8-2.2.3-4.8-1.5-6.6-1.9-1.9-4.7-2.3-7-1.2l4 4-3 3-4-4c-1.1 2.3-.7 5.1 1.2 7 1.8 1.8 4.4 2.3 6.6 1.5l8.6 8.6c.5.5 1.3.5 1.8 0l1.9-1.9c.5-.5.5-1.3 0-1.8z"/><circle cx="18.6" cy="18.6" r="1.8" fill="var(--ico-indigo)"/>`,
  completed: `<rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="var(--ico-emerald)"/><path fill="var(--ico-lime)" d="M10.2 16.2l-4-4 1.6-1.6 2.4 2.4 6-6 1.6 1.6z"/>`,
  pending: `<path fill="var(--ico-amber)" d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z"/><rect x="11" y="11" width="2" height="4.5" rx="0.8" fill="var(--ico-orange)"/><circle cx="12" cy="17.5" r="1.2" fill="var(--ico-orange)"/>`,
  observer: `<path fill="var(--ico-violet)" d="M12 5C7.2 5 3.1 7.9 1.5 12c1.6 4.1 5.7 7 10.5 7s8.9-2.9 10.5-7C20.9 7.9 16.8 5 12 5z"/><circle cx="12" cy="12" r="3.4" fill="var(--ico-cyan)"/><circle cx="12" cy="12" r="1.4" fill="var(--ico-indigo)"/>`,
  archive: `<path fill="var(--ico-violet)" d="M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM5.12 5l.81-1h12l.94 1H5.12z"/><path fill="var(--ico-teal)" d="M12 17.5L6.5 12H10v-2h4v2h3.5L12 17.5z"/>`,
  overdue: `<path fill="#ef4444" stroke="#991b1b" stroke-width="1" stroke-linejoin="round" d="M12 2.4L2 20.2h20L12 2.4z"/><rect x="10.9" y="8.8" width="2.2" height="5.8" rx="1" fill="#ffffff"/><circle cx="12" cy="17.3" r="1.3" fill="#ffffff"/>`,
  settings: `<path fill="var(--ico-indigo)" d="M19.4 13a7.8 7.8 0 0 0 .1-1 7.8 7.8 0 0 0-.1-1l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.3 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.8 7.8 0 0 0-.1 1c0 .3 0 .7.1 1l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.3 2.6h4l.3-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5L19.4 13z"/><circle cx="12" cy="12" r="3.2" fill="var(--ico-amber)"/>`,
  refresh: `<path fill="var(--ico-cyan)" d="M17.6 6.4A7.9 7.9 0 0 0 12 4a8 8 0 1 0 7.7 10h-2.1A5.9 5.9 0 1 1 12 6c1.6 0 3.1.7 4.2 1.8L13 11h7V4l-2.4 2.4z"/><circle cx="12" cy="12" r="2" fill="var(--ico-sky)"/>`,
  logout: `<path fill="var(--ico-rose)" d="M4 4h8v2.2H6.2v11.6H12V20H4V4z"/><path fill="var(--ico-orange)" d="M16.5 7.5l-1.4 1.4 2.3 2.2H9.5v2h7.9l-2.3 2.2 1.4 1.4L21 12l-4.5-4.5z"/>`,
  roleSwitch: `<path fill="var(--ico-teal)" d="M4 8.5h11.5V5.8L20 9.8l-4.5 4v-2.7H4V8.5z"/><path fill="var(--ico-violet)" d="M20 15.5H8.5v2.7L4 14.2l4.5-4v2.7H20v2.6z"/>`,
  calendar: `<rect x="3.5" y="4.5" width="17" height="16" rx="2.5" fill="var(--ico-sky)"/><path fill="var(--ico-indigo)" d="M3.5 7a2.5 2.5 0 0 1 2.5-2.5h12A2.5 2.5 0 0 1 20.5 7v2.5h-17V7z"/><rect x="7" y="12" width="3.5" height="3.5" rx="0.8" fill="var(--ico-amber)"/><rect x="13.5" y="12" width="3.5" height="3.5" rx="0.8" fill="var(--ico-emerald)"/>`,
  sync: `<path fill="var(--ico-emerald)" d="M6.8 17.5H5.5a4.2 4.2 0 0 1-.4-8.4 5.7 5.7 0 0 1 11.2-1.1 3.9 3.9 0 0 1 1.6 7.5H16"/><path fill="var(--ico-sky)" d="M12 11.5v7.2l-2.6-2.5-1.3 1.3L12 21.4l3.9-3.9-1.3-1.3-2.6 2.5v-7.2z"/>`,
  online: `<circle cx="12" cy="12" r="9.2" fill="none" stroke="#10b981" stroke-width="2" opacity="0.45"/><circle cx="12" cy="12" r="5.6" fill="#10b981" stroke="#047857" stroke-width="1.1"/><circle cx="10.4" cy="10.4" r="1.6" fill="#d1fae5"/>`,
  gps: `<path fill="var(--ico-emerald)" d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.9 6.5 12.2 6.5 12.2s6.5-7.3 6.5-12.2A6.5 6.5 0 0 0 12 2.5z"/><circle cx="12" cy="9" r="2.6" fill="var(--ico-sky)"/>`,
  plus: `<rect x="4" y="4" width="16" height="16" rx="3" fill="var(--ico-emerald)"/><path fill="var(--ico-lime)" d="M11 7.5h2v9h-2z"/><path fill="var(--ico-teal)" d="M7.5 11h9v2h-9z"/>`,
  hide: `<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M2.5 12s3.6-6.2 9.5-6.2 9.5 6.2 9.5 6.2-3.6 6.2-9.5 6.2S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.7" fill="none" stroke="var(--ico-sky)" stroke-width="1.9"/><path fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" d="M4 4l16 16"/>`,
  close: `<path fill="none" stroke="#ef4444" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M5.5 5.5l13 13M18.5 5.5l-13 13"/>`,
  export: `<path fill="none" stroke="var(--ico-indigo)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M4 15.2v3.3a1.8 1.8 0 0 0 1.8 1.8h12.4a1.8 1.8 0 0 0 1.8-1.8v-3.3"/><path fill="none" stroke="var(--ico-sky)" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" d="M12 14.8V4.2M7.6 8.4L12 4l4.4 4.4"/>`,
  trash: `<path fill="var(--ico-rose)" d="M6 7h12l-1 13.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20.5L6 7z"/><path fill="var(--ico-orange)" d="M9 3.5h6l1 1.8h3.5v1.8h-15V5.3H8l1-1.8z"/>`,
  filter: `<path fill="none" stroke="var(--ico-sky)" stroke-width="1.85" stroke-linejoin="round" d="M3.5 5h17l-6.4 7.3v6.2l-4.2 1.9v-8.1L3.5 5z"/><circle cx="18" cy="17.5" r="2.4" fill="var(--ico-amber)" stroke="none"/>`,
  collapse: `<rect x="3.5" y="4" width="5.5" height="16" rx="1.5" fill="var(--ico-indigo)"/><path fill="var(--ico-sky)" d="M15.8 7.2L11 12l4.8 4.8 1.5-1.5L14 12l3.3-3.3z"/>`,
  expand: `<rect x="3.5" y="4" width="5.5" height="16" rx="1.5" fill="var(--ico-teal)"/><path fill="var(--ico-sky)" d="M13.2 7.2L18 12l-4.8 4.8-1.5-1.5L15 12l-3.3-3.3z"/>`,
  shield: `<path fill="var(--ico-teal)" d="M12 2.5L4.5 5.6v5.7c0 4.9 3.2 9.1 7.5 10.4 4.3-1.3 7.5-5.5 7.5-10.4V5.6L12 2.5z"/><path fill="var(--ico-emerald)" d="M10.4 15.2l-3-3 1.4-1.4 1.6 1.6 4.4-4.5 1.4 1.4z"/>`,
  keyboard: `<rect x="2" y="5" width="20" height="14" rx="2.4" fill="none" stroke="var(--ico-sky)" stroke-width="1.9"/><path fill="currentColor" d="M5.2 8.4h2.2v2H5.2zm3.6 0H11v2H8.8zm3.6 0h2.2v2h-2.2zm3.6 0h2.8v2H16zm-10.8 3.2h2.8v2H5.2zm4.2 0h4.2v2H9.4zm5.6 0h3.8v2H15z"/><rect x="7.2" y="15" width="9.6" height="1.7" rx="0.8" fill="var(--ico-amber)"/>`,
  fullscreen: `<path fill="var(--ico-sky)" d="M4 9V4h5v2.2H6.2V9H4zm11-5h5v5h-2.2V6.2H15V4zM6.2 15H4v5h5v-2.2H6.2V15zm11.6 0H20v5h-5v-2.2h2.8V15z"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="var(--ico-amber)"/>`,
  xlsx: `<rect x="3.5" y="3" width="17" height="18" rx="2.2" fill="none" stroke="var(--ico-emerald)" stroke-width="1.85" stroke-linejoin="round"/><path fill="none" stroke="var(--ico-emerald)" stroke-width="1.7" d="M3.5 8.2h17"/><path fill="none" stroke="var(--ico-teal)" stroke-width="1.55" d="M12.6 8.2V21"/><path fill="none" stroke="var(--ico-lime)" stroke-width="1.8" stroke-linecap="round" d="M6.4 11.8l3.6 5.4M10 11.8l-3.6 5.4"/><path fill="none" stroke="var(--ico-teal)" stroke-width="1.7" stroke-linecap="round" d="M15 12.6h3M15 16.4h3"/>`,
  pivot: `<rect x="3" y="3.5" width="18" height="17" rx="2.3" fill="none" stroke="var(--ico-indigo)" stroke-width="1.85" stroke-linejoin="round"/><path fill="none" stroke="var(--ico-indigo)" stroke-width="1.7" d="M3 9h18M9.5 3.5v17"/><path fill="none" stroke="var(--ico-teal)" stroke-width="1.75" stroke-linecap="round" d="M12.3 6.3h5.2M5.6 12.6h1.6M5.6 16.6h1.6"/><path fill="none" stroke="var(--ico-amber)" stroke-width="1.85" stroke-linecap="round" d="M12.3 12.6h5.7M12.3 16.6h3.6"/>`,
  telegram: `<circle cx="12" cy="12" r="9.5" fill="var(--ico-sky)"/><path fill="var(--ico-cyan)" d="M6.4 11.8l10.8-4.2c.5-.2.9.1.7.8l-1.8 8.6c-.1.6-.5.7-1.1.5l-3-2.2-1.5 1.4c-.2.2-.3.3-.7.3l.2-3.1 5.6-5.1c.2-.2-.1-.3-.4-.1l-6.9 4.4-3-.9c-.6-.2-.6-.6.1-.9z"/>`,
  max: `<rect x="3" y="3.5" width="18" height="15" rx="4" fill="var(--ico-violet)"/><path fill="var(--ico-pink)" d="M7 18.5l2.8-2.5h4.2c3 0 5-1.9 5-4.5S17 7 14 7h-4C7 7 5 8.9 5 11.5c0 1.8.8 3.2 2 4v3z"/><circle cx="10" cy="11.5" r="1.2" fill="var(--ico-amber)"/><circle cx="14" cy="11.5" r="1.2" fill="var(--ico-cyan)"/>`,
  globe: `<circle cx="12" cy="12" r="9" fill="var(--ico-sky)"/><path fill="var(--ico-emerald)" d="M12 3a9 9 0 0 0-3 17.5c-.6-2-.9-4.5-.9-8.5s.3-6.5.9-8.5A9 9 0 0 0 12 3zm0 0c2.2 0 4 4 4 9s-1.8 9-4 9c2.2 0 4.8-4 4.8-9S14.2 3 12 3z"/><path fill="var(--ico-cyan)" d="M3.6 9.5h16.8v1.6H3.6zm0 3.4h16.8v1.6H3.6z"/>`,
  chevronDown: `<path fill="none" stroke="var(--ico-sky)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/>`,
  chevronUp: `<path fill="none" stroke="var(--ico-indigo)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" d="M18 15l-6-6-6 6"/>`
};

const PRISM_ICON_KEY_MAP = {
  brand: 'layers',
  users: 'remote',
  map: 'vpn',
  chart: 'chart',
  history: 'sync',
  logs: 'terminal',
  completed: 'shield',
  pending: 'bell',
  observer: 'search',
  archive: 'archive',
  settings: 'settings',
  refresh: 'sync',
  roleSwitch: 'palette',
  sync: 'cloud',
  gps: 'launcher',
  export: 'download',
  trash: 'trash',
  shield: 'shield',
  fullscreen: 'layers',
  globe: 'cloud'
};

const APP_SPECIFIC_ICON_KEYS = new Set([
  'online',
  'work',
  'overdue',
  'calendar',
  'filter',
  'keyboard',
  'telegram',
  'max',
  'xlsx',
  'pivot',
  'close',
  'chevronDown',
  'chevronUp',
  'collapse',
  'expand',
  'logout',
  'plus',
  'hide'
]);

function portalIcon(key, size = 16, packOverride = null) {
  const pack = normalizeIconPackId(packOverride || state.iconPack || DEFAULT_ICON_PACK);
  const px = Math.max(10, Math.round(Number(size) || 16));
  const prismKey = PRISM_ICON_KEY_MAP[key];
  const prismApi = typeof window !== 'undefined' ? window.StormPrismIcons : null;
  if (!APP_SPECIFIC_ICON_KEYS.has(key) && prismKey && prismApi && typeof prismApi.render === 'function') {
    return prismApi.render(prismKey, px, pack);
  }
  const raw = ICON_PATHS[key] || ICON_PATHS.brand;
  return `<svg class="svg-ico storm-ico si-pack-${esc(pack)}" data-storm-icon="${esc(key)}" data-storm-pack="${esc(pack)}" width="${px}" height="${px}" viewBox="0 0 32 32" shape-rendering="geometricPrecision" aria-hidden="true"><g transform="translate(4 4)">${raw}</g></svg>`;
}

function renderVersionBadgeHtml(ver = APP_VERSION) {
  const clean = String(ver || APP_VERSION).replace(/^[vV]+(?=\d)/, '').trim();
  const api = typeof window !== 'undefined' ? window.StormVersionBadge : null;
  if (api && typeof api.renderVersionBadge === 'function') {
    return api.renderVersionBadge(clean, { title: `Версия ${clean}` });
  }
  return `<span class="storm-version-badge" data-app-version="${esc(clean)}" title="Версия ${esc(clean)}">${esc(clean)}</span>`;
}

function renderPackPreviewRowHtml(packId) {
  const pk = normalizeIconPackId(packId);
  const api = typeof window !== 'undefined' ? window.StormPrismIcons : null;
  if (api && typeof api.render === 'function') {
    return `${api.render('home', 18, pk)}${api.render('shield', 18, pk)}${api.render('settings', 18, pk)}`;
  }
  return `${portalIcon('online', 18, pk)}${portalIcon('completed', 18, pk)}${portalIcon('settings', 18, pk)}`;
}

function renderLangFlagHtml(code) {
  const api = typeof window !== 'undefined' ? window.StormLanguageFlags : null;
  if (api && typeof api.renderLanguageFlag === 'function') {
    return api.renderLanguageFlag(code, 22, 15);
  }
  return `<span class="storm-flag-fallback">${esc(String(code || 'auto').toUpperCase())}</span>`;
}

function renderPlatformIconHtml(id, size = 18) {
  const api = typeof window !== 'undefined' ? window.StormPlatformIcons : null;
  if (api && typeof api.renderPlatformIcon === 'function') {
    return api.renderPlatformIcon(id, size);
  }
  return portalIcon('globe', size);
}

function pushModalStack(id, closeFn) {
  const api = typeof window !== 'undefined' ? window.StormModalStack : null;
  if (api && typeof api.push === 'function') {
    api.push(id, closeFn);
  }
}

function removeModalStack(id) {
  const api = typeof window !== 'undefined' ? window.StormModalStack : null;
  if (api && typeof api.remove === 'function') {
    api.remove(id);
  }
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
  state.historyGuardSeeded = false;
  state.tabBackStack = [];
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

function isMapContainerVisible(map) {
  if (!map || typeof map.getContainer !== 'function') return false;
  const el = map.getContainer();
  if (!el || !el.isConnected) return false;
  return el.offsetWidth > 0 && el.offsetHeight > 0;
}

function isLiveMapActiveAndVisible() {
  const isLiveOrMap = state.tab === 'LIVE' || state.tab === 'MAP';
  return isLiveOrMap && isMapContainerVisible(liveMapState.map);
}

function isHistoryMapActiveAndVisible() {
  return state.tab === 'GEO_HISTORY' && isMapContainerVisible(historyMapState.map);
}

function safeStopMap(mapState) {
  const map = mapState?.map;
  if (map && typeof map.stop === 'function') {
    try { map.stop(); } catch {}
  }
}

function safeInvalidateMap(mapState, isTabActiveFn) {
  const map = mapState?.map;
  if (!map || !isTabActiveFn()) return;
  try {
    if (typeof map.stop === 'function') map.stop();
    map.invalidateSize(false);
  } catch {}
}

function destroyMapState(mapState) {
  if (mapState.map) {
    safeStopMap(mapState);
    try { mapState.map.remove(); } catch {}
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

let _stormShellMounted = false;
let _stormCookieHandle = null;

function openPortalLegalModal(kind) {
  const existing = document.getElementById('storm-legal-modal-backdrop');
  if (existing) existing.remove();
  const isPrivacy = kind === 'privacy';
  const title = isPrivacy ? 'Политика конфиденциальности' : 'Условия использования';
  const bodyText = isPrivacy
    ? 'IntraService Mobile хранит настройки оформления (тема, акцент, структура, шрифт, масштаб, комплект иконок, язык) и согласие на файлы Cookie локально в браузере (localStorage и cookie). Персональные данные не передаются третьим лицам.'
    : 'Программный комплекс IntraService Mobile разработан STORM TEAM. Использование веб-портала менеджера допускается для авторизованной координации выездных инженеров и внутренней аналитики.';
  const backdrop = document.createElement('div');
  backdrop.id = 'storm-legal-modal-backdrop';
  backdrop.className = 'modal-backdrop storm-modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', title);
  backdrop.innerHTML = `
    <div class="modal-card storm-legal-modal-card">
      <div class="modal-header">
        <div class="modal-title-wrap">
          ${portalIcon('shield', 18)}
          <h2 class="modal-title">${esc(title)}</h2>
        </div>
        <button type="button" class="btn btn-outline btn-compact" id="close-legal-modal-btn">
          ${portalIcon('close', 14)}
          <span>Закрыть</span>
        </button>
      </div>
      <div class="settings-section">
        <p class="privacy-text">${esc(bodyText)}</p>
        <p class="privacy-text">IntraService Mobile ${esc(APP_VERSION)} (сборка ${esc(APP_BUILD)}) | Разработано STORM TEAM</p>
      </div>
    </div>
  `;
  const closeLegal = () => {
    backdrop.remove();
    removeModalStack('legal-modal');
  };
  document.body.appendChild(backdrop);
  backdrop.querySelector('#close-legal-modal-btn')?.addEventListener('click', closeLegal);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) closeLegal();
  });
  pushModalStack('legal-modal', closeLegal);
}

function mountStormEcosystemShell() {
  if (_stormShellMounted || typeof window === 'undefined' || typeof document === 'undefined') return;
  _stormShellMounted = true;

  const openCookies = () => {
    if (_stormCookieHandle && typeof _stormCookieHandle.open === 'function') {
      _stormCookieHandle.open();
      pushModalStack('cookie-banner', () => {
        if (_stormCookieHandle.saveConsent) _stormCookieHandle.saveConsent('essential');
        _stormCookieHandle.close();
        removeModalStack('cookie-banner');
      });
    }
  };

  if (window.StormCookieConsent && typeof window.StormCookieConsent.mount === 'function') {
    _stormCookieHandle = window.StormCookieConsent.mount({
      siteName: 'IntraService Mobile',
      autoShow: true,
      onOpenLegal: (kind) => {
        if (kind === 'cookies') openCookies();
        else openPortalLegalModal(kind);
      },
      onChange: () => {
        removeModalStack('cookie-banner');
      }
    });
    if (_stormCookieHandle && typeof _stormCookieHandle.isOpen === 'function' && _stormCookieHandle.isOpen()) {
      pushModalStack('cookie-banner', () => {
        if (_stormCookieHandle.saveConsent) _stormCookieHandle.saveConsent('essential');
        _stormCookieHandle.close();
        removeModalStack('cookie-banner');
      });
    }
  }

  let footerHost = document.getElementById('portal-legal-footer-host');
  if (!footerHost) {
    footerHost = document.createElement('div');
    footerHost.id = 'portal-legal-footer-host';
    document.body.appendChild(footerHost);
  }
  if (window.StormLegalFooter && typeof window.StormLegalFooter.mount === 'function') {
    window.StormLegalFooter.mount({
      hostEl: footerHost,
      productName: 'IntraService Mobile',
      version: APP_VERSION,
      year: 2027,
      isWebsite: true,
      onOpenCookies: openCookies,
      onOpenLegal: openPortalLegalModal
    });
  }

  if (window.StormSiteShield && typeof window.StormSiteShield.enable === 'function') {
    window.StormSiteShield.enable({ allowAppSave: true });
  }

  if (window.StormContextMenu && typeof window.StormContextMenu.createContextMenu === 'function') {
    window.StormContextMenu.createContextMenu({
      hostEl: document.body,
      listenTarget: document.body,
      resolve: (target) => {
        const items = [];
        const selText = typeof window.getSelection === 'function' ? String(window.getSelection() || '').trim() : '';
        if (selText) {
          items.push({
            icon: 'copy',
            label: 'Копировать',
            kbd: 'Ctrl+C',
            action: () => {
              if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(selText).catch((err) => { if (typeof console !== 'undefined' && console.debug) console.debug('[StormContextMenu:copy]', err); });
              }
            }
          });
        }
        if (target && target.closest && target.closest('input, textarea')) {
          return null;
        }
        items.push(
          {
            icon: 'refresh',
            label: 'Обновить данные',
            kbd: 'F5',
            action: () => { if (state.user) refreshActiveTab(); }
          },
          {
            icon: 'settings',
            label: 'Настройки',
            kbd: 'Ctrl+,',
            action: () => {
              state.showSettingsModal = true;
              state.privacyStatus = '';
              pushPortalHistoryState('settings');
              bindSettingsModalEvents();
            }
          },
          {
            icon: 'hotkeys',
            label: 'Горячие клавиши',
            kbd: 'F1',
            action: () => {
              state.showHotkeyModal = true;
              pushPortalHistoryState('modal');
              bindHotkeyModalEvents();
            }
          },
          {
            icon: 'fullscreen',
            label: 'Полный экран',
            kbd: 'F11',
            action: () => toggleFullscreen()
          }
        );
        return { items };
      }
    });
  }
}

async function bootstrap() {
  mountStormEcosystemShell();
  try {
    const sess = await apiJson('/auth/session');
    if (sess?.authenticated && sess.user) {
      state.user = sess.user;
      seedPortalHistoryGuard();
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
    if (!state.user || (state.tab !== 'LIVE' && state.tab !== 'MAP') || !state.autoRefresh) return;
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

function isExcludedEngineerIdentityClient(item) {
  if (!item || typeof item !== 'object') return false;
  const rawLogin = String(item.login ?? item.username ?? '').trim().toLowerCase();
  const rawEmail = String(item.email ?? '').trim().toLowerCase();
  const canonLogin = rawLogin.split('\\').pop().split('@')[0];
  const canonEmail = rawEmail.split('\\').pop().split('@')[0];
  if (
    canonLogin.includes('stasyuk') ||
    canonEmail.includes('stasyuk') ||
    rawLogin.includes('stasyuk') ||
    rawEmail.includes('stasyuk')
  ) {
    return true;
  }
  const rawFio = String(item.fio ?? item.name ?? item.displayName ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[.,;:!?()[\]"'«»/\\|_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawFio) return false;
  const tokens = rawFio.split(' ').filter(Boolean);
  const hasStasyuk = tokens.some((t) => t === 'стасюк' || t.startsWith('стасюк'));
  const hasPavel = tokens.some((t) => t === 'павел' || t.startsWith('павл') || t === 'п');
  return hasStasyuk && hasPavel;
}

function pushPortalHistoryState(kind = 'tab') {
  try {
    window.history?.pushState?.({ portalTab: state.tab, kind }, '');
  } catch {}
}

function seedPortalHistoryGuard() {
  try {
    if (state.historyGuardSeeded) return;
    state.historyGuardSeeded = true;
    window.history?.replaceState?.({ portalTab: state.tab, kind: 'root', portalGuard: true }, '');
    window.history?.pushState?.({ portalTab: state.tab, kind: 'guard' }, '');
  } catch {}
}

async function loadLiveSnapshot() {
  const data = await apiJson('/manager/live');
  state.liveSnapshot = (data.engineers || []).filter((e) => !isExcludedEngineerIdentityClient(e));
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
    if (isExcludedEngineerIdentityClient(e)) return false;
    const canon = String(e.login || '').toLowerCase();
    if (scope === 'MINE' && !selSet.has(canon)) return false;
    if (scope === 'HIDDEN' && selSet.has(canon)) return false;
    if (!q) return true;
    return `${e.fio || ''} ${e.login || ''} ${e.department || ''} ${e.lastAddress || ''}`.toLowerCase().includes(q);
  });
}

async function loadManagerStats() {
  state.statsLoading = true;
  const qs = new URLSearchParams();
  const scope = getPortalScope().toLowerCase();
  qs.set('scope', scope);
  qs.set('tzOffsetMinutes', String(-new Date().getTimezoneOffset()));
  if (state.statsPreset === 'day') {
    qs.set('day', state.statsDay || getTodayIsoLocal());
  } else if (state.statsPreset === 'custom') {
    qs.set('from', state.statsFrom || getTodayIsoLocal());
    qs.set('to', state.statsTo || state.statsFrom || getTodayIsoLocal());
  } else {
    qs.set('preset', state.statsPreset || 'today');
  }
  try {
    const rawStats = await apiJson(`/manager/stats?${qs.toString()}`);
    if (rawStats && Array.isArray(rawStats.engineers)) {
      rawStats.engineers = rawStats.engineers.filter((e) => !isExcludedEngineerIdentityClient(e));
      const engs = rawStats.engineers;
      const totalCount = engs.reduce((sum, e) => sum + Number(e.totalCount || 0), 0);
      const inProgressCount = engs.reduce((sum, e) => sum + Number(e.inProgressCount || 0), 0);
      const completedCount = engs.reduce((sum, e) => sum + Number(e.completedCount || 0), 0);
      const overdueCount = engs.reduce((sum, e) => sum + Number(e.overdueCount || 0), 0);
      const reqDocCount = engs.reduce((sum, e) => sum + Number(e.reqDocCount || 0), 0);
      rawStats.summary = {
        ...(rawStats.summary || {}),
        engineerCount: engs.length,
        onlineCount: engs.filter((e) => Boolean(e.online ?? e.isOnline)).length,
        totalCount,
        inProgressCount,
        completedCount,
        overdueCount,
        reqDocCount,
        completionRate: totalCount > 0 ? completedCount / totalCount : 0
      };
    }
    state.statsData = rawStats;
    if (state.statsData?.period?.from) state.statsFrom = state.statsData.period.from;
    if (state.statsData?.period?.to) state.statsTo = state.statsData.period.to;
    if (state.statsPreset === 'day' && state.statsData?.period?.from) {
      state.statsDay = state.statsData.period.from;
    }
  } finally {
    state.statsLoading = false;
  }
}

async function loadEngineerStatsDetail(login, { fromRefresh = false } = {}) {
  if (!login) return;
  const wasOpen = Boolean(state.statsDetailLogin);
  state.statsDetailLogin = login;
  state.statsDetailLoading = true;
  state.statsDetailTickets = [];
  if (!fromRefresh && !wasOpen) {
    pushPortalHistoryState('statsDetail');
  }
  renderStatsDrawerSlot();
  const qs = new URLSearchParams();
  qs.set('scope', getPortalScope().toLowerCase());
  qs.set('login', login);
  qs.set('includeTickets', '1');
  qs.set('tzOffsetMinutes', String(-new Date().getTimezoneOffset()));
  if (state.statsPreset === 'day') {
    qs.set('day', state.statsDay || getTodayIsoLocal());
  } else if (state.statsPreset === 'custom') {
    qs.set('from', state.statsFrom || getTodayIsoLocal());
    qs.set('to', state.statsTo || state.statsFrom || getTodayIsoLocal());
  } else {
    qs.set('preset', state.statsPreset || 'today');
  }
  try {
    const res = await apiJson(`/manager/stats?${qs.toString()}`);
    if (state.statsDetailLogin === login) {
      state.statsDetailTickets = res.tickets || [];
    }
  } catch (err) {
    showBanner(`Не удалось загрузить заявки инженера: ${err?.message || 'ошибка'}`, 'error');
  } finally {
    state.statsDetailLoading = false;
    renderStatsDrawerSlot();
  }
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
  const items = (data.items || []).filter((pt) => !isExcludedEngineerIdentityClient(pt));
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
  const online = list.filter((e) => Boolean(e.online ?? e.isOnline)).length;
  const inWork = list.reduce((sum, e) => sum + Number(e.inWorkCount || 0), 0);
  const completed = list.reduce((sum, e) => sum + Number(e.completedCount || 0), 0);
  const overdue = list.reduce((sum, e) => sum + Number(e.overdueCount || 0), 0);
  return { online, inWork, completed, overdue };
}

function renderKpiBarHtml() {
  const kpi = computeKpiSummary();
  const collapsed = Boolean(state.liveSummaryCollapsed);
  return `
    <section class="kpi-collapsible-panel ${collapsed ? 'is-collapsed' : ''}" aria-label="Сводные показатели">
      <div class="kpi-panel-header">
        <div class="kpi-panel-title-wrap">
          ${portalIcon('chart', 15)}
          <span class="kpi-panel-title">Сводка</span>
        </div>
        ${collapsed ? `
          <div class="kpi-collapsed-pills">
            <span class="kpi-inline-pill tone-online" title="Онлайн" aria-label="Онлайн: ${kpi.online}"><span id="kpi-pill-online-val" class="tabular">${kpi.online}</span></span>
            <span class="kpi-inline-pill tone-work" title="В работе" aria-label="В работе: ${kpi.inWork}"><span id="kpi-pill-inwork-val" class="tabular">${kpi.inWork}</span></span>
            <span class="kpi-inline-pill tone-completed" title="Выполнено" aria-label="Выполнено: ${kpi.completed}"><span id="kpi-pill-completed-val" class="tabular">${kpi.completed}</span></span>
            <span class="kpi-inline-pill tone-overdue" title="Просрочено" aria-label="Просрочено: ${kpi.overdue}"><span id="kpi-pill-overdue-val" class="tabular">${kpi.overdue}</span></span>
          </div>
        ` : ''}
        <button type="button" class="btn btn-outline btn-compact kpi-toggle-btn" id="toggle-live-summary-btn" aria-expanded="${collapsed ? 'false' : 'true'}">
          ${portalIcon(collapsed ? 'chevronDown' : 'chevronUp', 14)}
          <span>${collapsed ? 'Развернуть' : 'Свернуть'}</span>
        </button>
      </div>
      ${!collapsed ? `
        <div class="kpi-bar">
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
              <span class="kpi-label">Выполнено</span>
              <span class="kpi-value tabular" id="kpi-completed-val">${kpi.completed}</span>
            </div>
            <span class="kpi-ico-box">${portalIcon('completed', 18)}</span>
          </div>
          <div class="kpi-card">
            <div class="kpi-meta">
              <span class="kpi-label">Просрочено</span>
              <span class="kpi-value tabular" id="kpi-overdue-val">${kpi.overdue}</span>
            </div>
            <span class="kpi-ico-box">${portalIcon('overdue', 18)}</span>
          </div>
        </div>
      ` : ''}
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
  if (mode === 'stats') {
    return `
      <div class="scope-btn-row stats-scope-seg" role="group" aria-label="Группа инженеров">
        <button type="button" class="scope-btn ${scope === 'MINE' ? 'is-active' : ''}" data-stats-scope="MINE">Мои (${counts.mineCount})</button>
        <button type="button" class="scope-btn ${scope === 'HIDDEN' ? 'is-active' : ''}" data-stats-scope="HIDDEN">Скрытые (${counts.hiddenCount})</button>
        <button type="button" class="scope-btn ${scope === 'ALL' ? 'is-active' : ''}" data-stats-scope="ALL">Все (${counts.allCount})</button>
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
  const baseList = (state.engineers || []).filter((e) => !isExcludedEngineerIdentityClient(e));
  const list = isMineOnly
    ? baseList.filter((e) => selSet.has(String(e.login || '').toLowerCase()))
    : baseList;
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
  const elOnline = document.getElementById('kpi-online-val');
  const elWork = document.getElementById('kpi-inwork-val');
  const elComp = document.getElementById('kpi-completed-val');
  const elOver = document.getElementById('kpi-overdue-val');
  if (elOnline) elOnline.textContent = String(kpi.online);
  if (elWork) elWork.textContent = String(kpi.inWork);
  if (elComp) elComp.textContent = String(kpi.completed);
  if (elOver) elOver.textContent = String(kpi.overdue);
  const elPillOnline = document.getElementById('kpi-pill-online-val');
  const elPillWork = document.getElementById('kpi-pill-inwork-val');
  const elPillComp = document.getElementById('kpi-pill-completed-val');
  const elPillOver = document.getElementById('kpi-pill-overdue-val');
  if (elPillOnline) elPillOnline.textContent = String(kpi.online);
  if (elPillWork) elPillWork.textContent = String(kpi.inWork);
  if (elPillComp) elPillComp.textContent = String(kpi.completed);
  if (elPillOver) elPillOver.textContent = String(kpi.overdue);

  const counts = getLiveScopeCounts();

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
    <div class="modal-backdrop storm-modal-backdrop" id="settings-modal-backdrop" role="dialog" aria-modal="true" aria-label="Настройки портала" data-settings-panel="1">
      <div class="modal-card storm-settings-modal-card" id="storm-unified-settings-modal" data-settings-panel="1">
        <div class="modal-header">
          <div class="modal-title-wrap">
            ${portalIcon('settings', 18)}
            <h2 class="modal-title">Настройки</h2>
            <span class="storm-design-badge" data-design-system="STORM PRISM">STORM PRISM 5.0.0</span>
          </div>
          <button type="button" class="btn btn-outline btn-compact" id="close-settings-btn">
            ${portalIcon('close', 14)}
            <span>Закрыть</span>
          </button>
        </div>

        <div class="settings-section portal-live-preview-wrap">
          <span class="hv-field-label">Живой предпросмотр (наведите или выберите параметр)</span>
          <div id="portal-live-preview-stage" class="portal-live-preview-stage" aria-live="polite"></div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Тема оформления (13 тем)</span>
          <div class="hyp-option-grid" data-option-group="themes">
            ${THEMES.map((t) => `
              <button type="button" class="hyp-opt-btn ${state.theme === t.id ? 'is-active' : ''}" data-th="${esc(t.id)}">
                <span class="swatch-chip" data-swatch-color="${esc(t.swatch)}"></span>
                <span class="opt-label-wrap">${esc(t.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Цветовой акцент (13 оттенков)</span>
          <div class="hyp-option-grid" data-option-group="accents">
            ${ACCENTS.map((a) => `
              <button type="button" class="hyp-opt-btn ${state.accent === a.hex ? 'is-active' : ''}" data-acc="${esc(a.hex)}" data-acc-key="${esc(a.key)}">
                <span class="swatch-chip" data-swatch-color="${esc(a.hex)}"></span>
                <span class="opt-label-wrap">${esc(a.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Структура навигации (5 вариантов)</span>
          <div class="hyp-option-grid hyp-option-grid-structs" data-option-group="structs">
            ${STRUCTS.map((s) => `
              <button type="button" class="hyp-opt-btn hyp-opt-struct ${state.struct === s.id ? 'is-active' : ''}" data-struct-opt="${esc(s.id)}">
                <span class="opt-label-wrap">${esc(s.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Набор векторных иконок (10 комплектов)</span>
          <div class="hyp-option-grid hyp-option-grid-packs" data-option-group="icon-packs">
            ${ICON_PACKS.map((p) => `
              <button type="button" class="hyp-opt-btn hyp-opt-pack ${state.iconPack === p.id ? 'is-active' : ''}" data-icopack="${esc(p.id)}">
                <span class="pack-ico-preview">${renderPackPreviewRowHtml(p.id)}</span>
                <span class="opt-label-wrap">${esc(p.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Шрифт интерфейса (11 шрифтов)</span>
          <div class="hyp-option-grid hyp-option-grid-fonts" data-option-group="fonts">
            ${FONTS.map((f) => `
              <button type="button" class="hyp-opt-btn ${state.font === f.id ? 'is-active' : ''}" data-font-opt="${esc(f.id)}">
                <span class="opt-label-wrap">${esc(f.id)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Масштаб интерфейса</span>
          <div class="hyp-option-grid hyp-option-grid-scales" data-option-group="scales">
            ${SCALES.map((sc) => `
              <button type="button" class="hyp-opt-btn ${state.scale === sc.id ? 'is-active' : ''}" data-scale-opt="${esc(sc.id)}">
                <span class="opt-label-wrap">${esc(sc.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="settings-section">
          <span class="hv-field-label">Язык интерфейса (Авто + 16 языков)</span>
          <div class="hyp-option-grid hyp-option-grid-langs" data-option-group="languages">
            ${STORM_LANGUAGES.map((l) => `
              <button type="button" class="hyp-opt-btn hyp-opt-lang ${state.lang === l.code ? 'is-active' : ''}" data-lang-opt="${esc(l.code)}">
                ${renderLangFlagHtml(l.code)}
                <span class="opt-label-wrap">${esc(l.native)}</span>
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

        <div class="settings-section">
          <div class="toolbar-actions">
            <button type="button" class="btn btn-outline" id="settings-open-hotkeys-btn">
              ${portalIcon('keyboard', 15)}
              <span>Горячие клавиши (F1 / ?)</span>
            </button>
            <button type="button" class="btn btn-outline" id="settings-toggle-fs-btn">
              ${portalIcon('fullscreen', 15)}
              <span>Полный экран (F11)</span>
            </button>
          </div>
        </div>

        <div class="settings-section about-program-box">
          <span class="hv-field-label">О программе</span>
          <div class="about-meta-row">
            <span class="about-product-name">IntraService Mobile</span>
            <span class="storm-version-badge" data-app-version="${esc(APP_VERSION)}">${esc(APP_VERSION)}</span>
            <span class="about-build-text">(сборка ${esc(APP_BUILD)})</span>
            <span class="about-author-text">Разработано STORM TEAM</span>
          </div>
          <div class="storm-platform-bar" aria-label="Поддерживаемые платформы">
            <span class="storm-platform-chip">${renderPlatformIconHtml('web', 18)}<span>Web</span></span>
            <span class="storm-platform-chip">${renderPlatformIconHtml('android', 18)}<span>Android</span></span>
            <span class="storm-platform-chip">${renderPlatformIconHtml('ios', 18)}<span>iOS</span></span>
            <span class="storm-platform-chip">${renderPlatformIconHtml('windows', 18)}<span>Windows</span></span>
          </div>
        </div>

        <div class="privacy-box">
          <span class="hv-field-label">Конфиденциальность данных и лицензии программного обеспечения</span>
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

const HOTKEY_MAP_ITEMS = [
  { kbd: 'F11', desc: 'Полный экран / возврат к обычному размеру' },
  { kbd: 'Esc', desc: 'Закрыть окно / панель или выйти из полного экрана' },
  { kbd: 'F1 / ?', desc: 'Открыть или закрыть карту горячих клавиш' },
  { kbd: 'Ctrl + K / Ctrl + F', desc: 'Перейти к поиску на активной вкладке' },
  { kbd: 'Ctrl + ,', desc: 'Открыть настройки портала' },
  { kbd: 'Ctrl + B', desc: 'Свернуть или развернуть список инженеров' },
  { kbd: 'F5 / Ctrl + R', desc: 'Обновить данные активной вкладки' },
  { kbd: 'Ctrl + 1..4', desc: 'Переключение вкладок (Карта, Статистика, Маршруты, Журнал)' }
];

function renderHotkeyModalHtml() {
  if (!state.showHotkeyModal) return '';
  return `
    <div class="modal-backdrop" id="hotkey-modal-backdrop" role="dialog" aria-modal="true" aria-label="Горячие клавиши">
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-title-wrap">
            ${portalIcon('keyboard', 18)}
            <h2 class="modal-title">Горячие клавиши</h2>
          </div>
          <button type="button" class="btn btn-outline btn-compact" id="close-hotkey-btn">
            ${portalIcon('close', 14)}
            <span>Закрыть</span>
          </button>
        </div>
        <div class="hotkey-grid">
          ${HOTKEY_MAP_ITEMS.map((item) => `
            <div class="hotkey-item">
              <span class="hotkey-desc">${esc(item.desc)}</span>
              <kbd class="hotkey-kbd">${esc(item.kbd)}</kbd>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function bindHotkeyModalEvents() {
  const slot = document.getElementById('hotkey-modal-slot');
  if (!slot) return;
  slot.innerHTML = renderHotkeyModalHtml();
  if (!state.showHotkeyModal) {
    removeModalStack('hotkey-modal');
    return;
  }
  const closeHotkeys = () => {
    state.showHotkeyModal = false;
    removeModalStack('hotkey-modal');
    bindHotkeyModalEvents();
  };
  pushModalStack('hotkey-modal', closeHotkeys);
  document.getElementById('close-hotkey-btn')?.addEventListener('click', closeHotkeys);
  document.getElementById('hotkey-modal-backdrop')?.addEventListener('click', (ev) => {
    if (ev.target.id === 'hotkey-modal-backdrop') closeHotkeys();
  });
}

function getFilteredSortedStatsEngineers() {
  const rawList = state.statsData?.engineers || [];
  const q = String(state.statsSearch || '').trim().toLowerCase();
  const filtered = q
    ? rawList.filter((e) => `${e.fio || ''} ${e.login || ''} ${e.department || ''}`.toLowerCase().includes(q))
    : [...rawList];
  const key = state.statsSortKey || 'totalCount';
  const dir = state.statsSortDir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    if (key === 'fio') {
      return dir * String(a.fio || a.login).localeCompare(String(b.fio || b.login), 'ru');
    }
    if (key === 'online') {
      const av = a.online ? 1 : 0;
      const bv = b.online ? 1 : 0;
      return dir * (av - bv) || String(a.fio || a.login).localeCompare(String(b.fio || b.login), 'ru');
    }
    const av = Number(a[key] || 0);
    const bv = Number(b[key] || 0);
    if (av !== bv) return dir * (av - bv);
    return String(a.fio || a.login).localeCompare(String(b.fio || b.login), 'ru');
  });
  return filtered;
}

function renderStatsSummaryHtml() {
  const sum = state.statsData?.summary || {
    engineerCount: 0,
    totalCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    overdueCount: 0
  };
  const collapsed = Boolean(state.statsSummaryCollapsed);
  return `
    <section class="kpi-collapsible-panel ${collapsed ? 'is-collapsed' : ''}" aria-label="Сводка статистики за период">
      <div class="kpi-panel-header">
        <div class="kpi-panel-title-wrap">
          ${portalIcon('chart', 15)}
          <span class="kpi-panel-title">Сводка</span>
        </div>
        ${collapsed ? `
          <div class="kpi-collapsed-pills">
            <span class="kpi-inline-pill tone-neutral" title="Всего заявок" aria-label="Всего заявок: ${sum.totalCount}"><span class="tabular">${sum.totalCount}</span></span>
            <span class="kpi-inline-pill tone-work" title="В работе" aria-label="В работе: ${sum.inProgressCount}"><span class="tabular">${sum.inProgressCount}</span></span>
            <span class="kpi-inline-pill tone-completed" title="Выполнено" aria-label="Выполнено: ${sum.completedCount}"><span class="tabular">${sum.completedCount}</span></span>
            <span class="kpi-inline-pill tone-overdue" title="Просрочено" aria-label="Просрочено: ${sum.overdueCount}"><span class="tabular">${sum.overdueCount}</span></span>
          </div>
        ` : ''}
        <button type="button" class="btn btn-outline btn-compact kpi-toggle-btn" id="toggle-stats-summary-btn" aria-expanded="${collapsed ? 'false' : 'true'}">
          ${portalIcon(collapsed ? 'chevronDown' : 'chevronUp', 14)}
          <span>${collapsed ? 'Развернуть' : 'Свернуть'}</span>
        </button>
      </div>
      ${!collapsed ? `
        <div class="kpi-bar">
          <div class="kpi-card">
            <div class="kpi-meta">
              <span class="kpi-label">Всего заявок</span>
              <span class="kpi-value tabular">${sum.totalCount}</span>
            </div>
            <span class="kpi-ico-box">${portalIcon('archive', 18)}</span>
          </div>
          <div class="kpi-card">
            <div class="kpi-meta">
              <span class="kpi-label">В работе</span>
              <span class="kpi-value tabular">${sum.inProgressCount}</span>
            </div>
            <span class="kpi-ico-box">${portalIcon('work', 18)}</span>
          </div>
          <div class="kpi-card">
            <div class="kpi-meta">
              <span class="kpi-label">Выполнено</span>
              <span class="kpi-value tabular">${sum.completedCount}</span>
            </div>
            <span class="kpi-ico-box">${portalIcon('completed', 18)}</span>
          </div>
          <div class="kpi-card">
            <div class="kpi-meta">
              <span class="kpi-label">Просрочено</span>
              <span class="kpi-value tabular">${sum.overdueCount}</span>
            </div>
            <span class="kpi-ico-box">${portalIcon('overdue', 18)}</span>
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

function renderStatsTableRowsHtml() {
  if (state.statsLoading && !state.statsData) {
    return '<tr><td colspan="6" data-label="Состояние">Загрузка статистики...</td></tr>';
  }
  const rows = getFilteredSortedStatsEngineers();
  if (rows.length === 0) {
    return '<tr><td colspan="6" data-label="Состояние">Нет данных по выбранному периоду или фильтру.</td></tr>';
  }
  return rows.map((e) => {
    const isSel = state.statsDetailLogin === e.login;
    return `
      <tr class="stats-row-clickable ${isSel ? 'selected' : ''}" data-stats-eng="${esc(e.login)}" tabindex="0" role="button" aria-label="Детализация заявок: ${esc(e.fio || e.login)}">
        <td data-label="Инженер">
          <div class="stats-eng-cell-val">
            <div class="eng-name">${esc(e.fio || e.login)}</div>
            <div class="eng-login">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : ''}</div>
          </div>
        </td>
        <td data-label="Статус">
          <span class="pill ${e.online ? 'pill-online' : 'pill-offline'}">${e.online ? 'Онлайн' : 'Офлайн'}</span>
        </td>
        <td data-label="Всего" class="tabular stats-num-cell">${e.totalCount}</td>
        <td data-label="В работе" class="tabular stats-num-cell">${e.inProgressCount}</td>
        <td data-label="Выполнено" class="tabular stats-num-cell">${e.completedCount}</td>
        <td data-label="Просрочено" class="tabular stats-num-cell">
          ${e.overdueCount > 0 ? `<span class="pill pill-danger">${e.overdueCount}</span>` : '0'}
        </td>
      </tr>
    `;
  }).join('');
}

function renderStatsDrawerHtml() {
  if (!state.statsDetailLogin) return '';
  const eng = (state.statsData?.engineers || []).find((e) => e.login === state.statsDetailLogin);
  const title = eng ? `${eng.fio || eng.login} (${eng.login})` : state.statsDetailLogin;
  const periodLabel = state.statsData?.period
    ? `${formatIsoToRu(state.statsData.period.from)} - ${formatIsoToRu(state.statsData.period.to)}`
    : '';
  let bodyHtml = '';
  if (state.statsDetailLoading) {
    bodyHtml = '<div class="empty-state">Загрузка заявок инженера...</div>';
  } else if (state.statsDetailTickets.length === 0) {
    bodyHtml = '<div class="empty-state">За выбранный период заявок не найдено.</div>';
  } else {
    bodyHtml = `
      <div class="ticket-mini-list">
        ${state.statsDetailTickets.map((t) => {
          const statusCls = t.isOverdue
            ? 'pill-danger'
            : (t.isCompleted || t.isClosed ? 'pill-online' : 'pill-offline');
          const dateMeta = t.closedText
            ? `Закрыта: ${t.closedText}`
            : (t.changedText ? `Изменена: ${t.changedText}` : (t.createdText ? `Создана: ${t.createdText}` : ''));
          return `
            <div class="ticket-mini">
              <div class="ticket-mini-top">
                <strong>#${t.id}</strong>
                <span class="pill ${statusCls}">${esc(t.statusName || t.bucket)}</span>
              </div>
              <div class="ticket-mini-title">${esc(t.name)}</div>
              <div class="ticket-mini-meta">${esc(dateMeta || t.deadlineText || 'Без даты')}${t.serviceName ? ` - ${esc(t.serviceName)}` : ''}</div>
              ${t.customerName ? `<div class="ticket-mini-meta">${esc(t.customerName)}</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
  return `
    <div class="stats-drawer" id="stats-detail-drawer" role="region" aria-label="Заявки инженера за период">
      <div class="stats-drawer-header">
        <div>
          <strong class="detail-title">${esc(title)}</strong>
          ${periodLabel ? `<span class="detail-login">(${esc(periodLabel)})</span>` : ''}
        </div>
        <button type="button" class="btn btn-outline btn-compact" id="close-stats-drawer-btn">
          ${portalIcon('close', 14)}
          <span>Закрыть</span>
        </button>
      </div>
      ${bodyHtml}
    </div>
  `;
}

function renderStatsDrawerSlot() {
  const slot = document.getElementById('stats-drawer-slot');
  if (!slot) return;
  slot.innerHTML = renderStatsDrawerHtml();
  if (!state.statsDetailLogin) {
    removeModalStack('stats-drawer');
    return;
  }
  const closeDrawer = () => {
    state.statsDetailLogin = '';
    state.statsDetailTickets = [];
    removeModalStack('stats-drawer');
    renderStatsDrawerSlot();
    document.querySelectorAll('[data-stats-eng]').forEach((r) => r.classList.remove('selected'));
  };
  pushModalStack('stats-drawer', closeDrawer);
  document.getElementById('close-stats-drawer-btn')?.addEventListener('click', closeDrawer);
}

function sortArrow(colKey) {
  if (state.statsSortKey !== colKey) return '';
  const dir = state.statsSortDir === 'asc' ? 'M12 7l5 7H7l5-7z' : 'M12 17l-5-7h10l-5 7z';
  return `<svg class="sort-glyph" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${dir}"/></svg>`;
}

function getStatsActivePeriodLabel({ compact } = {}) {
  const p = state.statsPreset || 'today';
  const todayIso = getTodayIsoLocal();
  const fromIso = state.statsData?.period?.from || state.statsFrom || todayIso;
  const toIso = state.statsData?.period?.to || state.statsTo || fromIso;
  const scope = getPortalScope();
  const scopeSuffix = scope === 'MINE' ? ' - Мои' : (scope === 'HIDDEN' ? ' - Скрытые' : ' - Все');
  const useCompact = typeof compact === 'boolean'
    ? compact
    : (typeof window !== 'undefined' && window.innerWidth <= 380);
  let periodText;
  if (p === 'today') {
    periodText = useCompact ? 'Сегодня' : `Сегодня (${formatIsoToRu(fromIso)})`;
  } else if (p === 'yesterday') {
    periodText = useCompact ? 'Вчера' : `Вчера (${formatIsoToRu(state.statsData?.period?.from || shiftIsoDate(todayIso, -1))})`;
  } else if (p === 'yesterday_today' || p === '2d') {
    const f = state.statsData?.period?.from || shiftIsoDate(todayIso, -1);
    const t = state.statsData?.period?.to || todayIso;
    periodText = useCompact ? 'Вчера и Сегодня' : `Вчера и Сегодня (${formatIsoToRu(f)} - ${formatIsoToRu(t)})`;
  } else if (p === '7d') {
    periodText = useCompact ? '7 дней' : `7 дней (${formatIsoToRu(fromIso)} - ${formatIsoToRu(toIso)})`;
  } else if (p === '30d') {
    periodText = useCompact ? '30 дней' : `30 дней (${formatIsoToRu(fromIso)} - ${formatIsoToRu(toIso)})`;
  } else if (p === 'day') {
    periodText = useCompact ? formatIsoToRu(state.statsDay || fromIso) : `День (${formatIsoToRu(state.statsDay || fromIso)})`;
  } else {
    periodText = `${formatIsoToRu(state.statsFrom || fromIso)} - ${formatIsoToRu(state.statsTo || toIso)}`;
  }
  return `${periodText}${scopeSuffix}`;
}

function renderStatsViewHtml() {
  const p = state.statsPreset || 'today';
  const activeDayDisplay = formatIsoToRu(state.statsDay || state.statsData?.period?.from || getTodayIsoLocal());
  const mobileOpen = Boolean(state.statsMobileFiltersOpen);
  const desktopCollapsed = Boolean(state.statsFiltersCollapsed);
  return `
    <div id="stats-kpi-slot">${renderStatsSummaryHtml()}</div>

    <section class="panel stats-controls-card ${mobileOpen ? 'is-mobile-open' : ''} ${desktopCollapsed ? 'is-desktop-collapsed' : ''}">
      <div class="stats-mobile-bar">
        <div class="stats-mobile-period">
          ${portalIcon('calendar', 15)}
          <span class="stats-mobile-period-text">${esc(getStatsActivePeriodLabel({ compact: true }))}</span>
        </div>
        <div class="stats-mobile-actions">
          <button type="button" class="btn btn-outline btn-compact" id="stats-mobile-filters-btn" aria-expanded="${mobileOpen ? 'true' : 'false'}">
            ${portalIcon('filter', 14)}
            <span>${mobileOpen ? 'Скрыть' : 'Фильтры'}</span>
          </button>
          <button type="button" class="btn btn-primary btn-compact" data-open-export="STATS_XLSX" title="Выгрузка отчетов в Excel">
            ${portalIcon('xlsx', 14)}
            <span>Выгрузка</span>
          </button>
        </div>
      </div>

      <div class="stats-controls-body">
        <div class="map-toolbar">
          <div class="toolbar-title-wrap">
            ${portalIcon('calendar', 18)}
            <span>Период и фильтры статистики</span>
            ${desktopCollapsed ? `<span class="pill pill-offline stats-collapsed-period-pill">${esc(getStatsActivePeriodLabel({ compact: false }))}</span>` : ''}
          </div>
          <div class="toolbar-actions">
            <button type="button" class="btn btn-outline btn-compact" id="stats-collapse-filters-btn" aria-expanded="${desktopCollapsed ? 'false' : 'true'}">
              ${portalIcon(desktopCollapsed ? 'chevronDown' : 'chevronUp', 14)}
              <span>${desktopCollapsed ? 'Развернуть' : 'Свернуть'}</span>
            </button>
            <button type="button" class="btn btn-primary btn-compact" data-open-export="STATS_XLSX">
              ${portalIcon('xlsx', 15)}
              <span>Выгрузка / XLSX</span>
            </button>
          </div>
        </div>

        <div class="stats-filters-collapsible-inner">
          <div class="stats-preset-grid" role="group" aria-label="Быстрый выбор периода">
            <button type="button" class="scope-btn stats-preset-btn ${p === 'today' ? 'is-active' : ''}" data-stats-preset="today">Сегодня</button>
            <button type="button" class="scope-btn stats-preset-btn ${p === 'yesterday' ? 'is-active' : ''}" data-stats-preset="yesterday">Вчера</button>
            <button type="button" class="scope-btn stats-preset-btn ${p === 'yesterday_today' ? 'is-active' : ''}" data-stats-preset="yesterday_today">Вчера и Сегодня</button>
            <button type="button" class="scope-btn stats-preset-btn ${p === '7d' ? 'is-active' : ''}" data-stats-preset="7d">7 дней</button>
            <button type="button" class="scope-btn stats-preset-btn ${p === '30d' ? 'is-active' : ''}" data-stats-preset="30d">30 дней</button>
            <button type="button" class="scope-btn stats-preset-btn ${p === 'custom' ? 'is-active' : ''}" data-stats-preset="custom">Свой период</button>
          </div>

          <div class="stats-filter-row">
            <div>
              <span class="hv-field-label">Быстрый выбор дня</span>
              <div class="stats-day-stepper">
                <button type="button" class="btn btn-outline btn-compact" id="stats-day-prev" title="Предыдущий день" aria-label="Предыдущий день">&lt;</button>
                <span class="stats-day-label tabular" id="stats-day-label">${esc(activeDayDisplay)}</span>
                <button type="button" class="btn btn-outline btn-compact" id="stats-day-next" title="Следующий день" aria-label="Следующий день">&gt;</button>
              </div>
            </div>

            <div class="stats-date-pair">
              <div class="stats-date-field">
                <label class="hv-field-label" for="stats-from-date">С</label>
                <input class="input" id="stats-from-date" type="date" value="${esc(state.statsFrom)}">
              </div>
              <div class="stats-date-field">
                <label class="hv-field-label" for="stats-to-date">По</label>
                <input class="input" id="stats-to-date" type="date" value="${esc(state.statsTo)}">
              </div>
              <button type="button" class="btn btn-primary" id="stats-apply-range-btn">
                ${portalIcon('filter', 15)}
                <span>Показать</span>
              </button>
            </div>

            <div class="stats-scope-wrap">
              <span class="hv-field-label">Группа инженеров</span>
              ${renderScopeButtonsHtml('stats')}
            </div>

            <div class="stats-search-field">
              <label class="hv-field-label" for="stats-search-input">Поиск инженера</label>
              <input class="input" id="stats-search-input" placeholder="ФИО, логин или подразделение..." value="${esc(state.statsSearch)}">
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="data-table-wrap">
        <table class="data-table hyp-table">
          <thead>
            <tr>
              <th><button type="button" class="sortable-th-btn" data-stats-sort="fio">Инженер${sortArrow('fio')}</button></th>
              <th><button type="button" class="sortable-th-btn" data-stats-sort="online">Статус${sortArrow('online')}</button></th>
              <th><button type="button" class="sortable-th-btn" data-stats-sort="totalCount">Всего${sortArrow('totalCount')}</button></th>
              <th><button type="button" class="sortable-th-btn" data-stats-sort="inProgressCount">В работе${sortArrow('inProgressCount')}</button></th>
              <th><button type="button" class="sortable-th-btn" data-stats-sort="completedCount">Выполнено${sortArrow('completedCount')}</button></th>
              <th><button type="button" class="sortable-th-btn" data-stats-sort="overdueCount">Просрочено${sortArrow('overdueCount')}</button></th>
            </tr>
          </thead>
          <tbody id="stats-tbody">${renderStatsTableRowsHtml()}</tbody>
        </table>
      </div>
      <div id="stats-drawer-slot">${renderStatsDrawerHtml()}</div>
    </section>
  `;
}

function render() {
  const isLiveOrMap = state.tab === 'LIVE' || state.tab === 'MAP';
  if (!isLiveOrMap) destroyMapState(liveMapState);
  if (state.tab !== 'GEO_HISTORY') destroyMapState(historyMapState);

  const root = document.getElementById('portal-app');
  if (!root) return;

  if (!state.user) {
    destroyMaps();
    root.innerHTML = `
      <div class="login-shell">
        <div class="login-topbar">
          <div class="topbar-brand">
            <img src="./logo-mark.png" alt="IntraService Mobile" class="portal-brand-logo" width="32" height="32">
            <div class="storm-brand-row">
              <span class="storm-brand-title topbar-title">IntraService - Отдел менеджера</span>
              ${renderVersionBadgeHtml(APP_VERSION)}
            </div>
          </div>
        </div>

        <form class="login-card" id="portal-login-form">
          <div class="login-header">
            <span class="brand-well">${portalIcon('shield', 20)}</span>
            <div>
              <h1 class="login-title">Вход в отдел менеджера</h1>
              <p class="login-sub">Авторизация руководителей и администратора</p>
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

        <div class="login-footer-row" aria-label="Ссылки и версия">
          <a class="login-footer-badge" href="https://intra.lantaservice.com" target="_blank" rel="noopener">
            ${portalIcon('globe', 14)}
            <span>intra.lantaservice.com</span>
          </a>
          <button type="button" class="login-footer-badge" id="footer-settings-btn">
            ${portalIcon('settings', 14)}
            <span>Настройки</span>
          </button>
          <span class="login-footer-badge">
            ${portalIcon('shield', 14)}
            <span>Версия ${esc(APP_VERSION)} (сборка ${esc(APP_BUILD)})</span>
          </span>
        </div>
      </div>
      <div id="settings-modal-slot">${renderSettingsModalHtml()}</div>
      <div id="hotkey-modal-slot">${renderHotkeyModalHtml()}</div>
      <div id="export-modal-slot"></div>
    `;
    paintModalSwatches();
    bindSettingsModalEvents();
    bindHotkeyModalEvents();
    const openLoginSettings = () => {
      state.showSettingsModal = true;
      state.privacyStatus = '';
      pushPortalHistoryState('settings');
      bindSettingsModalEvents();
    };
    document.getElementById('footer-settings-btn')?.addEventListener('click', openLoginSettings);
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
        state.tabBackStack = [];
        state.historyGuardSeeded = false;
        seedPortalHistoryGuard();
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
  const mobileMapView = state.tab === 'MAP' ? 'MAP' : 'LIVE';

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-brand">
        <img src="./logo-mark.png" alt="IntraService Mobile" class="portal-brand-logo" width="32" height="32">
        <div class="topbar-brand-text">
          <div class="storm-brand-row">
            <span class="storm-brand-title topbar-title">IntraService - Отдел менеджера</span>
            ${renderVersionBadgeHtml(APP_VERSION)}
          </div>
          <div class="topbar-sub">Мониторинг выездных инженеров, маршруты и статистика</div>
        </div>
      </div>

      <nav class="nav-tabs" aria-label="Разделы портала">
        <button type="button" class="nav-tab ${isLiveOrMap ? 'active is-active' : ''}" data-ptab="LIVE" data-tab="LIVE">
          ${portalIcon('map', 16)}
          <span>Инженеры и карта</span>
        </button>
        <button type="button" class="nav-tab ${state.tab === 'STATS' ? 'active is-active' : ''}" data-ptab="STATS" data-tab="STATS">
          ${portalIcon('chart', 16)}
          <span>Статистика</span>
        </button>
        <button type="button" class="nav-tab ${state.tab === 'GEO_HISTORY' ? 'active is-active' : ''}" data-ptab="GEO_HISTORY" data-tab="GEO_HISTORY">
          ${portalIcon('history', 16)}
          <span>Маршруты</span>
        </button>
        ${isAdmin ? `
          <button type="button" class="nav-tab ${state.tab === 'ADMIN_LOGS' ? 'active is-active' : ''}" data-ptab="ADMIN_LOGS" data-tab="ADMIN_LOGS">
            ${portalIcon('logs', 16)}
            <span>Журнал</span>
          </button>
        ` : ''}
      </nav>

      <div class="topbar-user">
        <span class="user-badge">${esc(state.user.displayName)} (${isAdmin ? 'Администратор' : 'Менеджер'})</span>
        <div class="topbar-actions">
          ${isAdmin ? `
            <button type="button" class="btn btn-outline btn-compact topbar-admin-logs-btn ${state.tab === 'ADMIN_LOGS' ? 'is-active' : ''}" data-ptab="ADMIN_LOGS" title="Журнал диагностики">
              ${portalIcon('logs', 15)}
              <span>Журнал</span>
            </button>
          ` : ''}
          <button type="button" class="btn btn-outline btn-compact" id="open-hotkeys-btn" title="Горячие клавиши (F1 / ?)" aria-label="Горячие клавиши">
            ${portalIcon('keyboard', 15)}
            <span>?</span>
          </button>
          <button type="button" class="btn btn-outline" id="open-settings-btn">
            ${portalIcon('settings', 16)}
            <span>Настройки</span>
          </button>
          <button type="button" class="btn btn-outline" id="portal-logout-btn">
            ${portalIcon('logout', 16)}
            <span>Выйти</span>
          </button>
        </div>
      </div>
    </header>

    <main class="main-wrap">
      <div id="portal-banner-slot"></div>
      ${isLiveOrMap ? `<div id="live-kpi-slot">${renderKpiBarHtml()}</div>` : ''}

      ${isLiveOrMap ? `
        <div class="live-grid" data-mobile-view="${mobileMapView}">
          <aside class="panel sidebar ${state.sidebarCollapsed ? 'collapsed' : ''}" id="portal-sidebar">
            <div class="sb-top-row">
              <div class="sidebar-header-row">
                <strong class="sb-title" id="live-total-count">Инженеры</strong>
                <button type="button" class="sidebar-toggle" id="btnToggleSidebar" title="Свернуть или развернуть панель (Ctrl+B)" aria-label="Свернуть или развернуть панель">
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
                <button type="button" class="btn btn-primary btn-compact" data-open-export="STATS_XLSX">
                  ${portalIcon('xlsx', 14)}
                  <span>Выгрузка / XLSX</span>
                </button>
              </div>
            </div>

            ${renderScopeButtonsHtml('live')}

            <div class="sb-search-wrap">
              <input class="input" id="portal-live-search" placeholder="ФИО, логин, СЦ..." value="${esc(state.liveSearch)}">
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
                <button type="button" class="btn btn-outline btn-compact" data-open-export="MAP_ROUTES">
                  ${portalIcon('xlsx', 14)}
                  <span>Выгрузка / XLSX</span>
                </button>
                <button type="button" class="btn btn-outline btn-compact mobile-map-toggle-wrap" data-ptab="LIVE">
                  ${portalIcon('users', 14)}
                  <span>К списку</span>
                </button>
              </div>
            </div>
            <div id="live-map" class="map-box"></div>
            <div id="selected-eng-slot">${renderSelectedEngineerDetailHtml()}</div>
          </section>
        </div>
      ` : ''}

      ${state.tab === 'STATS' ? renderStatsViewHtml() : ''}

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
              <button type="button" class="btn btn-outline" data-open-export="MAP_ROUTES">
                ${portalIcon('xlsx', 15)}
                <span>Выгрузка / XLSX</span>
              </button>
            </div>
          </div>

          <div class="mobile-map-toggle-wrap">
            <span class="hv-field-label">Маршрут на карте</span>
            <button type="button" class="btn btn-outline btn-compact" id="toggle-history-map-mobile-btn">
              ${portalIcon('map', 14)}
              <span>${state.historyMapExpandedMobile ? 'Скрыть карту' : 'Показать карту'}</span>
            </button>
          </div>

          <div id="history-map" class="map-box map-box-history ${state.historyMapExpandedMobile ? '' : 'is-collapsed-mobile'}"></div>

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

    <nav class="mobile-bottom-nav" aria-label="Мобильная навигация">
      <button type="button" class="mobile-nav-btn ${state.tab === 'LIVE' ? 'is-active' : ''}" data-ptab="LIVE">
        ${portalIcon('users', 18)}
        <span>Инженеры</span>
      </button>
      <button type="button" class="mobile-nav-btn ${state.tab === 'MAP' ? 'is-active' : ''}" data-ptab="MAP">
        ${portalIcon('map', 18)}
        <span>Карта</span>
      </button>
      <button type="button" class="mobile-nav-btn ${state.tab === 'STATS' ? 'is-active' : ''}" data-ptab="STATS">
        ${portalIcon('chart', 18)}
        <span>Статистика</span>
      </button>
      <button type="button" class="mobile-nav-btn ${state.tab === 'GEO_HISTORY' ? 'is-active' : ''}" data-ptab="GEO_HISTORY">
        ${portalIcon('history', 18)}
        <span>Маршруты</span>
      </button>
    </nav>

    <div id="settings-modal-slot">${renderSettingsModalHtml()}</div>
    <div id="hotkey-modal-slot">${renderHotkeyModalHtml()}</div>
    <div id="export-modal-slot">${renderExportModalHtml()}</div>
  `;

  paintModalSwatches();
  renderBannerSlot();
  bindPortalEvents();
  if (isLiveOrMap) {
    initLiveMap();
    setTimeout(() => safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible), 60);
  }
  if (state.tab === 'GEO_HISTORY') {
    initHistoryMap();
    setTimeout(() => safeInvalidateMap(historyMapState, isHistoryMapActiveAndVisible), 60);
  }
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
  if (panToMap && isLiveMapActiveAndVisible()) {
    const eng = state.liveSnapshot.find((e) => e.login === state.selectedEngineerLogin);
    if (eng && hasValidCoords(eng.lastLat, eng.lastLon) && liveMapState.map) {
      try {
        safeStopMap(liveMapState);
        liveMapState.map.setView([eng.lastLat, eng.lastLon], 14, { animate: true });
      } catch {}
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
    await switchPortalTab('GEO_HISTORY');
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
        safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible);
      }, 180);
    });
  }

  if (resizer && sidebar) {
    resizer.addEventListener('dblclick', () => {
      state.sidebarWidth = applySidebarWidth(224);
      safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible);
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
        safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }
}

function getLivePreviewState(overrides = {}) {
  return {
    theme: state.theme || 't03',
    accent: getAccentKeyByHex(state.accent),
    font: state.font || 'Century Gothic',
    scale: state.scale || '1',
    structId: state.struct || 's1',
    viewMode: 'flagship',
    iconPack: normalizeIconPackId(state.iconPack),
    lang: state.lang || 'ru',
    ...overrides
  };
}

function updatePortalLivePreview(overrides = null, previewLabel = '') {
  const host = document.getElementById('portal-live-preview-stage');
  if (!host) return;
  const lp = typeof window !== 'undefined' ? window.StormLivePreview : null;
  if (lp && typeof lp.renderStage === 'function') {
    const isPreview = Boolean(overrides && Object.keys(overrides).length > 0);
    lp.renderStage(host, getLivePreviewState(overrides || {}), {
      isPreview,
      previewLabel: previewLabel || ''
    });
  } else {
    host.textContent = `${state.theme.toUpperCase()} | ${state.iconPack} | ${state.font} | ${Math.round(Number(state.scale) * 100)}%`;
  }
}

function bindLivePreviewHover(btn, overrides, label) {
  btn.addEventListener('mouseenter', () => updatePortalLivePreview(overrides, label));
  btn.addEventListener('focus', () => updatePortalLivePreview(overrides, label));
}

function bindSettingsModalEvents() {
  const slot = document.getElementById('settings-modal-slot');
  if (!slot) return;
  slot.innerHTML = renderSettingsModalHtml();
  paintModalSwatches();
  if (!state.showSettingsModal) {
    removeModalStack('settings-modal');
    return;
  }

  const closeSettings = () => {
    state.showSettingsModal = false;
    state.privacyStatus = '';
    removeModalStack('settings-modal');
    bindSettingsModalEvents();
  };

  pushModalStack('settings-modal', closeSettings);
  updatePortalLivePreview();

  slot.querySelectorAll('.hyp-option-grid').forEach((grid) => {
    grid.addEventListener('mouseleave', () => updatePortalLivePreview());
    grid.addEventListener('focusout', (ev) => {
      if (!grid.contains(ev.relatedTarget)) updatePortalLivePreview();
    });
  });

  document.getElementById('close-settings-btn')?.addEventListener('click', closeSettings);
  document.getElementById('settings-modal-backdrop')?.addEventListener('click', (ev) => {
    if (ev.target.id === 'settings-modal-backdrop') closeSettings();
  });

  slot.querySelectorAll('[data-th]').forEach((btn) => {
    const thId = btn.dataset.th;
    const thName = THEMES.find((t) => t.id === thId)?.name || thId;
    bindLivePreviewHover(btn, { theme: thId }, thName);
    btn.addEventListener('click', () => {
      state.theme = thId;
      applyTheme(state.theme);
      bindSettingsModalEvents();
    });
  });

  slot.querySelectorAll('[data-acc]').forEach((btn) => {
    const accHex = btn.dataset.acc;
    const accKey = btn.dataset.accKey || getAccentKeyByHex(accHex);
    const accName = ACCENTS.find((a) => a.hex === accHex)?.name || accKey;
    bindLivePreviewHover(btn, { accent: accKey }, accName);
    btn.addEventListener('click', () => {
      state.accent = accHex;
      applyAccent(state.accent);
      bindSettingsModalEvents();
    });
  });

  slot.querySelectorAll('[data-struct-opt]').forEach((btn) => {
    const sId = btn.dataset.structOpt;
    const sName = STRUCTS.find((s) => s.id === sId)?.name || sId;
    bindLivePreviewHover(btn, { structId: sId }, sName);
    btn.addEventListener('click', () => {
      state.struct = applyStruct(sId);
      render();
      setTimeout(() => {
        safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible);
        safeInvalidateMap(historyMapState, isHistoryMapActiveAndVisible);
      }, 60);
    });
  });

  slot.querySelectorAll('[data-icopack]').forEach((btn) => {
    const packId = normalizeIconPackId(btn.dataset.icopack);
    const packName = ICON_PACKS.find((p) => p.id === packId)?.name || packId;
    bindLivePreviewHover(btn, { iconPack: packId }, packName);
    btn.addEventListener('click', () => {
      state.iconPack = applyIconPack(packId);
      render();
    });
  });

  slot.querySelectorAll('[data-font-opt]').forEach((btn) => {
    const fontName = btn.dataset.fontOpt;
    bindLivePreviewHover(btn, { font: fontName }, fontName);
    btn.addEventListener('click', () => {
      state.font = applyFont(fontName);
      bindSettingsModalEvents();
    });
  });

  slot.querySelectorAll('[data-scale-opt]').forEach((btn) => {
    const scaleId = btn.dataset.scaleOpt;
    const label = SCALES.find((s) => s.id === scaleId)?.label || scaleId;
    bindLivePreviewHover(btn, { scale: scaleId }, label);
    btn.addEventListener('click', () => {
      state.scale = applyScale(scaleId);
      bindSettingsModalEvents();
      setTimeout(() => {
        safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible);
        safeInvalidateMap(historyMapState, isHistoryMapActiveAndVisible);
      }, 60);
    });
  });

  slot.querySelectorAll('[data-lang-opt]').forEach((btn) => {
    const langCode = btn.dataset.langOpt;
    const langName = STORM_LANGUAGES.find((l) => l.code === langCode)?.native || langCode;
    bindLivePreviewHover(btn, { lang: langCode }, langName);
    btn.addEventListener('click', () => {
      state.lang = applyLang(langCode);
      bindSettingsModalEvents();
    });
  });

  slot.querySelectorAll('[data-mapstyle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapStyle = btn.dataset.mapstyle === 'yandex' ? 'yandex' : 'osm';
      writeLs(MAP_STYLE_KEY, state.mapStyle);
      if (state.tab === 'LIVE' || state.tab === 'MAP') initLiveMap();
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

  document.getElementById('settings-open-hotkeys-btn')?.addEventListener('click', () => {
    state.showSettingsModal = false;
    removeModalStack('settings-modal');
    state.showHotkeyModal = true;
    pushPortalHistoryState('modal');
    bindSettingsModalEvents();
    bindHotkeyModalEvents();
  });

  document.getElementById('settings-toggle-fs-btn')?.addEventListener('click', () => {
    toggleFullscreen();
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

async function switchPortalTab(nextTab, { fromPopState = false } = {}) {
  if (!state.user) return;
  if (nextTab === 'ADMIN_LOGS' && state.user.role !== 'admin') return;
  if (nextTab !== 'LIVE' && nextTab !== 'MAP') safeStopMap(liveMapState);
  if (nextTab !== 'GEO_HISTORY') safeStopMap(historyMapState);
  if (!fromPopState && state.tab && state.tab !== nextTab) {
    state.tabBackStack.push(state.tab);
    if (state.tabBackStack.length > 30) state.tabBackStack.shift();
  }
  state.tab = nextTab;
  if (!fromPopState) {
    pushPortalHistoryState('tab');
  }
  clearBanner();
  try {
    if (nextTab === 'LIVE' || nextTab === 'MAP') await loadLiveSnapshot();
    if (nextTab === 'STATS') await loadManagerStats();
    if (nextTab === 'GEO_HISTORY') await loadGeoHistory();
    if (nextTab === 'ADMIN_LOGS') await loadAdminLogs();
  } catch (err) {
    showBanner(`Ошибка загрузки вкладки: ${err?.message || 'ошибка сети'}`, 'error');
  }
  render();
}

async function refreshActiveTab() {
  if (!state.user) return;
  clearBanner();
  try {
    if (state.tab === 'LIVE' || state.tab === 'MAP') {
      await loadLiveSnapshot();
      updateLiveDomIncremental();
      renderLiveMarkers();
    } else if (state.tab === 'STATS') {
      await loadManagerStats();
      render();
      if (state.statsDetailLogin) {
        loadEngineerStatsDetail(state.statsDetailLogin, { fromRefresh: true });
      }
    } else if (state.tab === 'GEO_HISTORY') {
      await loadGeoHistory();
      updateHistoryDomAndMap();
    } else if (state.tab === 'ADMIN_LOGS' && state.user.role === 'admin') {
      await loadAdminLogs();
      render();
    }
  } catch (err) {
    showBanner(`Не удалось обновить данные: ${err?.message || 'ошибка сети'}`, 'error');
  }
}

function getExportAllEngineersPool() {
  const scope = String(state.exportScope || 'ALL').toUpperCase();
  const selSet = getPortalSelectedSet();
  return (state.liveSnapshot || []).filter((e) => {
    if (isExcludedEngineerIdentityClient(e)) return false;
    const canon = String(e.login || '').toLowerCase();
    if (scope === 'MINE' && !selSet.has(canon)) return false;
    if (scope === 'HIDDEN' && selSet.has(canon)) return false;
    return true;
  });
}

function getEffectiveExportSelectedLogins() {
  const pool = getExportAllEngineersPool();
  const poolSet = new Set(pool.map((e) => String(e.login || '').toLowerCase()));
  if (!state.exportSelectionTouched) {
    return pool.map((e) => String(e.login || '').toLowerCase());
  }
  return (state.exportSelectedLogins || []).filter((l) => poolSet.has(l));
}

function requireSelectedExportPartners() {
  const selected = getEffectiveExportSelectedLogins();
  if (selected.length > 0) return true;
  const msg = 'Выберите хотя бы одного партнера / инженера';
  state.exportStatus = msg;
  state.exportStatusType = 'error';
  showBanner(msg, 'error');
  bindExportModalEvents();
  return false;
}

function buildExportApiQuery({ includeGroupBy = false, includeLogins = true } = {}) {
  const qs = new URLSearchParams();
  let effScope = String(state.exportScope || 'ALL').toLowerCase();
  if (effScope === 'mine' && !state.managerPrefs?.filterConfigured) {
    effScope = 'all';
  }
  qs.set('scope', effScope);
  qs.set('tzOffsetMinutes', String(-new Date().getTimezoneOffset()));
  if (state.exportPreset === 'day') {
    qs.set('day', state.exportDay || getTodayIsoLocal());
  } else if (state.exportPreset === 'custom') {
    qs.set('from', state.exportFrom || getTodayIsoLocal());
    qs.set('to', state.exportTo || state.exportFrom || getTodayIsoLocal());
  } else {
    qs.set('preset', state.exportPreset || 'today');
  }
  if (includeGroupBy) {
    qs.set('groupBy', state.exportGroupBy === 'partner' ? 'partner' : 'department');
  }
  if (includeLogins) {
    const selected = getEffectiveExportSelectedLogins();
    if (selected.length > 0 && selected.length <= 500) {
      qs.set('logins', selected.join(','));
      qs.set('scope', 'all');
    }
  }
  return qs.toString();
}

function getExportDatesForFilename() {
  const p = state.exportPreset || 'today';
  if (p === 'day') {
    const d = state.exportDay || getTodayIsoLocal();
    return `${d}_${d}`;
  }
  if (p === 'custom') {
    return `${state.exportFrom || getTodayIsoLocal()}_${state.exportTo || state.exportFrom || getTodayIsoLocal()}`;
  }
  if (p === 'yesterday') {
    const y = shiftIsoDate(getTodayIsoLocal(), -1);
    return `${y}_${y}`;
  }
  if (p === 'yesterday_today' || p === '2d') {
    const today = getTodayIsoLocal();
    return `${shiftIsoDate(today, -1)}_${today}`;
  }
  if (p === '7d') {
    return `${shiftIsoDate(getTodayIsoLocal(), -6)}_${getTodayIsoLocal()}`;
  }
  if (p === '30d') {
    return `${shiftIsoDate(getTodayIsoLocal(), -29)}_${getTodayIsoLocal()}`;
  }
  const t = getTodayIsoLocal();
  return `${t}_${t}`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function fetchExportBlob(url) {
  const resp = await fetch(url, { credentials: 'include' });
  if (!resp.ok) {
    const errJson = await resp.json().catch(() => ({}));
    throw new Error(errJson.error || `Ошибка сервера (код ${resp.status})`);
  }
  return resp.blob();
}

async function shareExportArtifact({ url = '', blob = null, filename, mimeType, title, channel }) {
  try {
    state.exportLoading = true;
    state.exportStatus = 'Подготовка файла...';
    state.exportStatusType = 'success';
    bindExportModalEvents();

    const finalBlob = blob || await fetchExportBlob(url);
    const fileObj = new File([finalBlob], filename, { type: mimeType });

    if (navigator.share && navigator.canShare?.({ files: [fileObj] })) {
      try {
        await navigator.share({
          files: [fileObj],
          title,
          text: title
        });
        state.exportStatus = `Отчет "${filename}" передан в системное меню отправки.`;
        state.exportStatusType = 'success';
        return;
      } catch (shareErr) {
        if (shareErr?.name === 'AbortError') {
          state.exportStatus = 'Отправка отменена.';
          state.exportStatusType = 'success';
          return;
        }
      }
    }

    triggerBlobDownload(finalBlob, filename);
    const targetUrl = channel === 'telegram'
      ? `https://t.me/share/url?text=${encodeURIComponent(title)}`
      : 'https://web.max.ru/';
    const channelLabel = channel === 'telegram' ? 'Telegram' : 'MAX';
    state.exportStatus = `Файл "${filename}" скачан. Прикрепите его в открывшемся окне ${channelLabel}.`;
    state.exportStatusType = 'success';
    try {
      window.open(targetUrl, '_blank', 'noopener');
    } catch {}
  } catch (err) {
    state.exportStatus = `Ошибка выгрузки: ${err?.message || 'ошибка сети'}`;
    state.exportStatusType = 'error';
  } finally {
    state.exportLoading = false;
    bindExportModalEvents();
  }
}

function loadTileImageAsync(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve(null);
    }, timeoutMs);
    img.onload = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function renderRoutesMapPngCanvas(routesData) {
  const engineers = (routesData?.engineers || []).filter((e) => !isExcludedEngineerIdentityClient(e));
  const allPts = [];
  for (const eng of engineers) {
    for (const pt of eng.points || []) allPts.push(pt);
  }
  const sum = {
    engineerCount: engineers.length,
    totalPoints: engineers.reduce((acc, e) => acc + Number(e.pointCount ?? (e.points || []).length ?? 0), 0),
    totalDistanceKm: Math.round(engineers.reduce((acc, e) => acc + Number(e.distanceKm || 0), 0) * 100) / 100,
    totalCount: engineers.reduce((acc, e) => acc + Number(e.totalCount || 0), 0),
    inProgressCount: engineers.reduce((acc, e) => acc + Number(e.inProgressCount || 0), 0),
    completedCount: engineers.reduce((acc, e) => acc + Number(e.completedCount || 0), 0),
    overdueCount: engineers.reduce((acc, e) => acc + Number(e.overdueCount || 0), 0)
  };

  const W = 1200;
  const mapH = 520;
  const legendRows = Math.max(1, Math.ceil(engineers.length / 3));
  const legendH = 26 + legendRows * 22;
  const rowH = 30;
  const tableHeaderH = 34;
  const tableRowsCount = Math.max(1, engineers.length) + 1; // + grand total
  const tableH = 44 + tableHeaderH + tableRowsCount * rowH + 24;
  const H = 76 + mapH + legendH + tableH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px "Century Gothic", "Segoe UI", sans-serif';
  ctx.fillText('IntraService - Карта маршрутов и статистика инженеров', 28, 36);
  ctx.fillStyle = '#334155';
  ctx.font = '600 13px "Century Gothic", "Segoe UI", sans-serif';
  const periodStr = routesData?.period ? `${formatIsoToRu(routesData.period.from)} - ${formatIsoToRu(routesData.period.to)}` : '';
  ctx.fillText(
    `Период: ${periodStr} | Инженеров: ${sum.engineerCount} | Точек GPS: ${sum.totalPoints} | Дистанция: ${Number(sum.totalDistanceKm || 0).toFixed(2)} км | Заявок: ${sum.totalCount}`,
    28,
    58
  );

  // Map frame
  const mapX = 28;
  const mapY = 74;
  const mapW = W - 56;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  if (allPts.length === 0) {
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 16px "Century Gothic", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Нет GPS-точек маршрута за выбранный период', mapX + mapW / 2, mapY + mapH / 2);
    ctx.textAlign = 'left';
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
    const padLat = Math.max(0.008, (maxLat - minLat) * 0.16);
    const padLon = Math.max(0.012, (maxLon - minLon) * 0.16);
    minLat -= padLat;
    maxLat += padLat;
    minLon -= padLon;
    maxLon += padLon;

    // Web Mercator helpers for OSM tile stitching
    const lon2x = (lon, z) => ((lon + 180) / 360) * Math.pow(2, z);
    const lat2y = (lat, z) => {
      const rad = (lat * Math.PI) / 180;
      return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
    };
    let zoom = 14;
    for (let z = 15; z >= 5; z--) {
      const spanX = (lon2x(maxLon, z) - lon2x(minLon, z)) * 256;
      const spanY = (lat2y(minLat, z) - lat2y(maxLat, z)) * 256;
      if (spanX <= mapW * 0.9 && spanY <= mapH * 0.9) {
        zoom = z;
        break;
      }
    }

    const centerLon = (minLon + maxLon) / 2;
    const centerLat = (minLat + maxLat) / 2;
    const centerTileX = lon2x(centerLon, zoom);
    const centerTileY = lat2y(centerLat, zoom);
    const projectCanvas = (lat, lon) => {
      const dx = (lon2x(lon, zoom) - centerTileX) * 256;
      const dy = (lat2y(lat, zoom) - centerTileY) * 256;
      return [mapX + mapW / 2 + dx, mapY + mapH / 2 + dy];
    };

    // Fetch up to 20 OSM tiles covering the viewport
    const minTileX = Math.floor(centerTileX - mapW / 512);
    const maxTileX = Math.floor(centerTileX + mapW / 512);
    const minTileY = Math.floor(centerTileY - mapH / 512);
    const maxTileY = Math.floor(centerTileY + mapH / 512);
    const maxTiles = 1 << zoom;

    const tileJobs = [];
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty >= maxTiles) continue;
        const wrappedX = ((tx % maxTiles) + maxTiles) % maxTiles;
        const url = `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
        tileJobs.push({ tx, ty, url });
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(mapX, mapY, mapW, mapH);
    ctx.clip();

    let tilesLoaded = 0;
    if (tileJobs.length <= 24) {
      const loaded = await Promise.all(tileJobs.map(async (j) => ({ ...j, img: await loadTileImageAsync(j.url, 1500) })));
      for (const t of loaded) {
        if (!t.img) continue;
        tilesLoaded += 1;
        const px = mapX + mapW / 2 + (t.tx - centerTileX) * 256;
        const py = mapY + mapH / 2 + (t.ty - centerTileY) * 256;
        ctx.drawImage(t.img, px, py, 256, 256);
      }
    }

    if (tilesLoaded === 0) {
      // Crisp vector grid fallback when offline or OSM blocked
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(mapX, mapY, mapW, mapH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      for (let gx = 1; gx < 8; gx++) {
        const x = mapX + (gx / 8) * mapW;
        ctx.beginPath();
        ctx.moveTo(x, mapY);
        ctx.lineTo(x, mapY + mapH);
        ctx.stroke();
      }
      for (let gy = 1; gy < 5; gy++) {
        const y = mapY + (gy / 5) * mapH;
        ctx.beginPath();
        ctx.moveTo(mapX, y);
        ctx.lineTo(mapX + mapW, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Draw engineer tracks & markers
    for (const eng of engineers) {
      const pts = eng.points || [];
      if (pts.length === 0) continue;
      const xy = pts.map((p) => projectCanvas(p.lat, p.lon));
      if (xy.length > 1) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        xy.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();

        ctx.strokeStyle = eng.color || '#2563eb';
        ctx.lineWidth = 4;
        ctx.beginPath();
        xy.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
      }
      for (let i = 1; i < xy.length - 1; i++) {
        const [x, y] = xy[i];
        ctx.fillStyle = eng.color || '#2563eb';
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      const [sx, sy] = xy[0];
      const [ex, ey] = xy[xy.length - 1];
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = eng.color || '#2563eb';
      ctx.lineWidth = 2.5;
      ctx.fillRect(sx - 8, sy - 8, 16, 16);
      ctx.strokeRect(sx - 8, sy - 8, 16, 16);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px "Century Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('S', sx, sy + 3.5);

      const initials = getInitials(eng.fio, eng.login);
      ctx.fillStyle = eng.color || '#2563eb';
      ctx.fillRect(ex - 12, ey - 12, 24, 24);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(ex - 12, ey - 12, 24, 24);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px "Century Gothic", sans-serif';
      ctx.fillText(initials, ex, ey + 3.5);
      ctx.textAlign = 'left';
    }
    ctx.restore();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mapX, mapY, mapW, mapH);
  }

  // Legend
  const ruPointsWord = (n) => {
    const abs = Math.abs(Number(n) || 0) % 100;
    const d = abs % 10;
    if (abs >= 11 && abs <= 19) return 'точек';
    if (d === 1) return 'точка';
    if (d >= 2 && d <= 4) return 'точки';
    return 'точек';
  };
  let legY = mapY + mapH + 20;
  ctx.font = 'bold 12px "Century Gothic", "Segoe UI", sans-serif';
  engineers.forEach((eng, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const lx = 28 + col * 385;
    const ly = legY + row * 22;
    ctx.fillStyle = eng.color || '#2563eb';
    ctx.fillRect(lx, ly - 10, 12, 12);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(lx, ly - 10, 12, 12);
    ctx.fillStyle = '#0f172a';
    const label = `${eng.fio} (${eng.pointCount} ${ruPointsWord(eng.pointCount)}, ${Number(eng.distanceKm || 0).toFixed(2)} км)`.slice(0, 50);
    ctx.fillText(label, lx + 18, ly);
  });

  // Statistics table below map
  const tblX = 28;
  let tblY = mapY + mapH + legendH + 10;
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 15px "Century Gothic", "Segoe UI", sans-serif';
  ctx.fillText('Статистика инженеров и маршрутов за период', tblX, tblY);
  tblY += 12;

  const cols = [
    { title: '№', w: 42, align: 'center' },
    { title: 'Инженер (ФИО)', w: 252, align: 'left' },
    { title: 'Подразделение', w: 190, align: 'left' },
    { title: 'Точек', w: 76, align: 'right' },
    { title: 'Дистанция, км', w: 112, align: 'right' },
    { title: 'Всего', w: 80, align: 'right' },
    { title: 'В работе', w: 86, align: 'right' },
    { title: 'Выполнено', w: 96, align: 'right' },
    { title: 'Просрочено', w: 98, align: 'right' },
    { title: 'Выполнение, %', w: 112, align: 'right' }
  ];

  // Header row
  let curX = tblX;
  ctx.font = 'bold 12px "Century Gothic", "Segoe UI", sans-serif';
  for (const col of cols) {
    ctx.fillStyle = '#dcebff';
    ctx.fillRect(curX, tblY, col.w, tableHeaderH);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.strokeRect(curX, tblY, col.w, tableHeaderH);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.fillText(col.title, curX + col.w / 2, tblY + 21);
    curX += col.w;
  }
  tblY += tableHeaderH;

  const drawRowCells = (values, isTotal = false, engColor = '') => {
    let cx = tblX;
    ctx.font = isTotal ? 'bold 12px "Century Gothic", "Segoe UI", sans-serif' : '12px "Century Gothic", "Segoe UI", sans-serif';
    values.forEach((val, idx) => {
      const col = cols[idx];
      ctx.fillStyle = isTotal ? '#e2e8f0' : '#ffffff';
      ctx.fillRect(cx, tblY, col.w, rowH);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx, tblY, col.w, rowH);
      ctx.fillStyle = '#000000';
      const txt = String(val ?? '');
      if (col.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(txt, cx + col.w / 2, tblY + 19);
      } else if (col.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(txt, cx + col.w - 8, tblY + 19);
      } else {
        ctx.textAlign = 'left';
        let offsetX = 8;
        if (idx === 1 && engColor) {
          ctx.fillStyle = engColor;
          ctx.fillRect(cx + 8, tblY + 9, 10, 10);
          ctx.fillStyle = '#000000';
          offsetX = 24;
        }
        const maxChars = idx === 2 ? 23 : 30;
        ctx.fillText(txt.slice(0, maxChars), cx + offsetX, tblY + 19);
      }
      cx += col.w;
    });
    ctx.textAlign = 'left';
    tblY += rowH;
  };

  if (engineers.length === 0) {
    drawRowCells(['-', 'Нет данных за выбранный период', '-', 0, '0.00', 0, 0, 0, 0, '0.0%']);
  } else {
    engineers.forEach((eng, idx) => {
      const pct = eng.totalCount > 0 ? `${((eng.completedCount / eng.totalCount) * 100).toFixed(1)}%` : '0.0%';
      drawRowCells([
        idx + 1,
        eng.fio || eng.login,
        eng.department || '-',
        eng.pointCount,
        Number(eng.distanceKm || 0).toFixed(2),
        eng.totalCount,
        eng.inProgressCount,
        eng.completedCount,
        eng.overdueCount,
        pct
      ], false, eng.color);
    });
  }

  const totPct = sum.totalCount > 0 ? `${((sum.completedCount / sum.totalCount) * 100).toFixed(1)}%` : '0.0%';
  drawRowCells([
    '',
    `ИТОГО (${sum.engineerCount})`,
    '',
    sum.totalPoints,
    Number(sum.totalDistanceKm || 0).toFixed(2),
    sum.totalCount,
    sum.inProgressCount,
    sum.completedCount,
    sum.overdueCount,
    totPct
  ], true);

  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
}

async function generateExportRoutesPreview({ requireSelection = true } = {}) {
  if (requireSelection && !requireSelectedExportPartners()) return;
  state.exportLoading = true;
  state.exportStatus = 'Построение карты маршрутов и статистики...';
  state.exportStatusType = 'success';
  bindExportModalEvents();
  try {
    const qs = buildExportApiQuery({ includeGroupBy: false, includeLogins: true });
    const data = await apiJson(`/manager/export/routes-data?${qs}`);
    if (data && Array.isArray(data.engineers)) {
      data.engineers = data.engineers.filter((e) => !isExcludedEngineerIdentityClient(e));
      const engs = data.engineers;
      data.summary = {
        ...(data.summary || {}),
        engineerCount: engs.length,
        totalPoints: engs.reduce((acc, e) => acc + Number(e.pointCount ?? (e.points || []).length ?? 0), 0),
        totalDistanceKm: Math.round(engs.reduce((acc, e) => acc + Number(e.distanceKm || 0), 0) * 100) / 100,
        totalCount: engs.reduce((acc, e) => acc + Number(e.totalCount || 0), 0),
        inProgressCount: engs.reduce((acc, e) => acc + Number(e.inProgressCount || 0), 0),
        completedCount: engs.reduce((acc, e) => acc + Number(e.completedCount || 0), 0),
        overdueCount: engs.reduce((acc, e) => acc + Number(e.overdueCount || 0), 0)
      };
    }
    state.exportRoutesData = data;
    const blob = await renderRoutesMapPngCanvas(data);
    if (state.exportMapPngUrl) {
      try { URL.revokeObjectURL(state.exportMapPngUrl); } catch {}
    }
    state.exportMapPngBlob = blob;
    state.exportMapPngUrl = blob ? URL.createObjectURL(blob) : '';
    state.exportStatus = `Карта готова: инженеров ${data.summary?.engineerCount || 0}, GPS-точек ${data.summary?.totalPoints || 0}, дистанция ${Number(data.summary?.totalDistanceKm || 0).toFixed(2)} км.`;
    state.exportStatusType = 'success';
  } catch (err) {
    state.exportStatus = `Ошибка построения карты: ${err?.message || 'ошибка'}`;
    state.exportStatusType = 'error';
  } finally {
    state.exportLoading = false;
    bindExportModalEvents();
  }
}

function openExportModal(defaultTab = 'STATS_XLSX') {
  state.showExportModal = true;
  state.exportTab = defaultTab || 'STATS_XLSX';
  state.exportSelectionTouched = false;
  state.exportSelectedLogins = [];
  state.exportPartnerSearch = '';
  if (state.statsPreset === 'day' && state.statsDay) {
    state.exportPreset = 'custom';
    state.exportDay = state.statsDay;
    state.exportFrom = state.statsDay;
    state.exportTo = state.statsDay;
  } else {
    state.exportPreset = state.statsPreset || 'today';
    state.exportDay = state.statsDay || getTodayIsoLocal();
    state.exportFrom = state.statsFrom || getTodayIsoLocal();
    state.exportTo = state.statsTo || getTodayIsoLocal();
  }
  state.exportScope = getPortalScope();
  state.exportStatus = '';
  state.exportStatusType = 'success';
  pushPortalHistoryState('export');
  bindExportModalEvents();
  if (state.exportTab === 'MAP_ROUTES') {
    if (getEffectiveExportSelectedLogins().length > 0) {
      generateExportRoutesPreview({ requireSelection: false });
    } else if (state.exportSelectionTouched) {
      requireSelectedExportPartners();
    }
  }
}

function closeExportModal() {
  state.showExportModal = false;
  state.exportStatus = '';
  removeModalStack('export-modal');
  if (state.exportMapPngUrl) {
    try { URL.revokeObjectURL(state.exportMapPngUrl); } catch {}
    state.exportMapPngUrl = '';
  }
  state.exportMapPngBlob = null;
  bindExportModalEvents();
}

function renderExportPartnerSelectorHtml() {
  const pool = getExportAllEngineersPool();
  const q = String(state.exportPartnerSearch || '').trim().toLowerCase();
  const filtered = q
    ? pool.filter((e) => `${e.fio || ''} ${e.login || ''} ${e.department || ''}`.toLowerCase().includes(q))
    : pool;
  const selectedSet = new Set(getEffectiveExportSelectedLogins());
  const selectedCount = selectedSet.size;

  return `
    <div class="export-partner-box">
      <div class="export-partner-toolbar">
        <span class="hv-field-label" style="margin:0">Выбор партнеров / инженеров (${selectedCount} из ${pool.length})</span>
        <div class="export-partner-actions">
          <button type="button" class="btn btn-outline btn-compact" id="exp-sel-all-btn">Выбрать всех</button>
          <button type="button" class="btn btn-outline btn-compact" id="exp-sel-mine-btn">Выбрать моих</button>
          <button type="button" class="btn btn-outline btn-compact" id="exp-sel-clear-btn">Сбросить</button>
        </div>
      </div>
      <input class="input" id="exp-partner-search" placeholder="Поиск по ФИО, логину, СЦ..." value="${esc(state.exportPartnerSearch)}">
      <div class="export-partner-list">
        ${filtered.length === 0
          ? '<div class="empty-state">Нет доступных партнеров по фильтру.</div>'
          : filtered.map((e) => {
              const canon = String(e.login || '').toLowerCase();
              const checked = selectedSet.has(canon);
              return `
                <label class="export-partner-item">
                  <input type="checkbox" data-exp-partner="${esc(canon)}" ${checked ? 'checked' : ''}>
                  <span class="export-partner-meta">
                    <span class="export-partner-name">${esc(e.fio || e.login)}</span>
                    <span class="export-partner-sub">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : ''}</span>
                  </span>
                </label>
              `;
            }).join('')}
      </div>
    </div>
  `;
}

function renderExportModalHtml() {
  if (!state.showExportModal) return '';
  const ep = state.exportPreset || 'today';
  const es = state.exportScope || 'ALL';
  const tab = state.exportTab || 'STATS_XLSX';
  const counts = getLiveScopeCounts();

  let tabBodyHtml = '';
  let footerButtonsHtml = '';

  if (tab === 'STATS_XLSX') {
    tabBodyHtml = `
      ${renderExportPartnerSelectorHtml()}
      <div class="export-summary-strip">
        <span>Двухлистовая книга Excel (.xlsx): <strong>Сводка по инженерам</strong> + <strong>Детализация заявок</strong></span>
        <span class="pill pill-online">Фильтры, границы, заморозка шапки</span>
      </div>
      <div class="export-note-box">
        Отчет формируется на сервере в формате Microsoft Excel (.xlsx) с автошириной столбцов, автофильтром, процентным форматом и защитой от формульных инъекций.
      </div>
    `;
    footerButtonsHtml = `
      <button type="button" class="btn btn-primary" id="exp-dl-stats-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('xlsx', 15)}
        <span>Скачать XLSX</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-tg-stats-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('telegram', 15)}
        <span>Отправить в Telegram</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-max-stats-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('max', 15)}
        <span>Отправить в MAX</span>
      </button>
    `;
  } else if (tab === 'PIVOT_XLSX') {
    tabBodyHtml = `
      <div class="settings-section">
        <span class="hv-field-label">Группировка сводной таблицы</span>
        <div class="hyp-option-grid hyp-option-grid-2">
          <button type="button" class="hyp-opt-btn ${state.exportGroupBy === 'department' ? 'is-active' : ''}" data-exp-groupby="department">
            ${portalIcon('pivot', 15)}
            <span>По подразделениям</span>
          </button>
          <button type="button" class="hyp-opt-btn ${state.exportGroupBy === 'partner' ? 'is-active' : ''}" data-exp-groupby="partner">
            ${portalIcon('users', 15)}
            <span>По партнерам</span>
          </button>
        </div>
      </div>
      ${renderExportPartnerSelectorHtml()}
      <div class="export-note-box">
        Три листа: <strong>Сводная по группам</strong> (сворачиваемые группировки Excel), <strong>Матрица по дням</strong> и <strong>Заявки по партнерам</strong>.
      </div>
    `;
    footerButtonsHtml = `
      <button type="button" class="btn btn-primary" id="exp-dl-pivot-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('pivot', 15)}
        <span>Скачать сводную XLSX</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-tg-pivot-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('telegram', 15)}
        <span>Отправить в Telegram</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-max-pivot-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('max', 15)}
        <span>Отправить в MAX</span>
      </button>
    `;
  } else {
    tabBodyHtml = `
      ${renderExportPartnerSelectorHtml()}
      <div class="toolbar-actions">
        <button type="button" class="btn btn-primary" id="exp-build-map-btn" ${state.exportLoading ? 'disabled' : ''}>
          ${portalIcon('map', 15)}
          <span>${state.exportLoading ? 'Построение...' : 'Построить карту и пути'}</span>
        </button>
      </div>
      <div class="export-map-preview-wrap">
        ${state.exportMapPngUrl
          ? `<img class="export-map-preview-img" src="${state.exportMapPngUrl}" alt="Карта маршрутов инженеров за период">`
          : '<div class="empty-state">Нажмите «Построить карту и пути» для формирования PNG-карты маршрутов и статистики.</div>'}
      </div>
    `;
    footerButtonsHtml = `
      <button type="button" class="btn btn-primary" id="exp-dl-png-btn" ${state.exportLoading || !state.exportMapPngBlob ? 'disabled' : ''}>
        ${portalIcon('export', 15)}
        <span>Скачать PNG-карту</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-dl-html-btn" ${state.exportLoading ? 'disabled' : ''}>
        ${portalIcon('globe', 15)}
        <span>Скачать HTML-карту</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-tg-map-btn" ${state.exportLoading || !state.exportMapPngBlob ? 'disabled' : ''}>
        ${portalIcon('telegram', 15)}
        <span>Отправить в Telegram</span>
      </button>
      <button type="button" class="btn btn-outline" id="exp-max-map-btn" ${state.exportLoading || !state.exportMapPngBlob ? 'disabled' : ''}>
        ${portalIcon('max', 15)}
        <span>Отправить в MAX</span>
      </button>
    `;
  }

  return `
    <div class="modal-backdrop" id="export-modal-backdrop" role="dialog" aria-modal="true" aria-label="Выгрузка отчетов и карты">
      <div class="modal-card export-modal-card">
        <div class="modal-header">
          <div class="modal-title-wrap">
            ${portalIcon('xlsx', 18)}
            <h2 class="modal-title">Выгрузка отчетов и карты</h2>
          </div>
          <button type="button" class="btn btn-outline btn-compact" id="close-export-btn">
            ${portalIcon('close', 14)}
            <span>Закрыть</span>
          </button>
        </div>

        <div class="export-tab-row" role="tablist">
          <button type="button" class="export-tab-btn ${tab === 'STATS_XLSX' ? 'is-active' : ''}" data-exp-tab="STATS_XLSX">
            ${portalIcon('xlsx', 15)}
            <span>Отчет XLSX</span>
          </button>
          <button type="button" class="export-tab-btn ${tab === 'PIVOT_XLSX' ? 'is-active' : ''}" data-exp-tab="PIVOT_XLSX">
            ${portalIcon('pivot', 15)}
            <span>Сводная XLSX</span>
          </button>
          <button type="button" class="export-tab-btn ${tab === 'MAP_ROUTES' ? 'is-active' : ''}" data-exp-tab="MAP_ROUTES">
            ${portalIcon('map', 15)}
            <span>Карта и пути</span>
          </button>
        </div>

        <div class="export-modal-body">
          <div class="settings-section">
            <span class="hv-field-label">Период отчета</span>
            <div class="stats-preset-grid">
              <button type="button" class="scope-btn stats-preset-btn ${ep === 'today' ? 'is-active' : ''}" data-exp-preset="today">Сегодня</button>
              <button type="button" class="scope-btn stats-preset-btn ${ep === 'yesterday' ? 'is-active' : ''}" data-exp-preset="yesterday">Вчера</button>
              <button type="button" class="scope-btn stats-preset-btn ${ep === 'yesterday_today' ? 'is-active' : ''}" data-exp-preset="yesterday_today">Вчера и Сегодня</button>
              <button type="button" class="scope-btn stats-preset-btn ${ep === '7d' ? 'is-active' : ''}" data-exp-preset="7d">7 дней</button>
              <button type="button" class="scope-btn stats-preset-btn ${ep === '30d' ? 'is-active' : ''}" data-exp-preset="30d">30 дней</button>
              <button type="button" class="scope-btn stats-preset-btn ${ep === 'custom' ? 'is-active' : ''}" data-exp-preset="custom">Свой период</button>
            </div>
            ${ep === 'custom' ? `
              <div class="stats-date-pair">
                <div class="stats-date-field">
                  <label class="hv-field-label" for="exp-from-date">С</label>
                  <input class="input" id="exp-from-date" type="date" value="${esc(state.exportFrom)}">
                </div>
                <div class="stats-date-field">
                  <label class="hv-field-label" for="exp-to-date">По</label>
                  <input class="input" id="exp-to-date" type="date" value="${esc(state.exportTo)}">
                </div>
              </div>
            ` : ''}
          </div>

          <div class="settings-section">
            <span class="hv-field-label">Область инженеров</span>
            <div class="scope-btn-row">
              <button type="button" class="scope-btn ${es === 'MINE' ? 'is-active' : ''}" data-exp-scope="MINE">Мои (${counts.mineCount})</button>
              <button type="button" class="scope-btn ${es === 'HIDDEN' ? 'is-active' : ''}" data-exp-scope="HIDDEN">Скрытые (${counts.hiddenCount})</button>
              <button type="button" class="scope-btn ${es === 'ALL' ? 'is-active' : ''}" data-exp-scope="ALL">Все (${counts.allCount})</button>
            </div>
          </div>

          ${tabBodyHtml}

          ${state.exportStatus ? `<div class="toast-banner ${state.exportStatusType === 'error' ? 'error' : 'success'}" role="${state.exportStatusType === 'error' ? 'alert' : 'status'}">${esc(state.exportStatus)}</div>` : ''}
        </div>

        <div class="export-modal-footer">
          ${footerButtonsHtml}
        </div>
      </div>
    </div>
  `;
}

function bindExportModalEvents() {
  const slot = document.getElementById('export-modal-slot');
  if (!slot) return;
  slot.innerHTML = renderExportModalHtml();
  if (!state.showExportModal) {
    removeModalStack('export-modal');
    return;
  }
  pushModalStack('export-modal', closeExportModal);

  document.getElementById('close-export-btn')?.addEventListener('click', closeExportModal);
  document.getElementById('export-modal-backdrop')?.addEventListener('click', (ev) => {
    if (ev.target.id === 'export-modal-backdrop') closeExportModal();
  });

  slot.querySelectorAll('[data-exp-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportTab = btn.dataset.expTab;
      state.exportStatus = '';
      state.exportStatusType = 'success';
      bindExportModalEvents();
      if (state.exportTab === 'MAP_ROUTES' && !state.exportMapPngBlob) {
        if (getEffectiveExportSelectedLogins().length > 0) {
          generateExportRoutesPreview({ requireSelection: false });
        } else if (state.exportSelectionTouched) {
          requireSelectedExportPartners();
        }
      }
    });
  });

  slot.querySelectorAll('[data-exp-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportPreset = btn.dataset.expPreset;
      bindExportModalEvents();
    });
  });

  document.getElementById('exp-from-date')?.addEventListener('change', (ev) => {
    state.exportFrom = ev.target.value || state.exportFrom;
  });
  document.getElementById('exp-to-date')?.addEventListener('change', (ev) => {
    state.exportTo = ev.target.value || state.exportTo;
  });

  slot.querySelectorAll('[data-exp-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportScope = btn.dataset.expScope;
      state.exportSelectionTouched = false;
      bindExportModalEvents();
    });
  });

  slot.querySelectorAll('[data-exp-groupby]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportGroupBy = btn.dataset.expGroupby === 'partner' ? 'partner' : 'department';
      bindExportModalEvents();
    });
  });

  document.getElementById('exp-partner-search')?.addEventListener('input', (ev) => {
    state.exportPartnerSearch = ev.target.value;
    const cursorPos = ev.target.selectionStart || state.exportPartnerSearch.length;
    bindExportModalEvents();
    const inp = document.getElementById('exp-partner-search');
    if (inp) {
      inp.focus();
      inp.setSelectionRange?.(cursorPos, cursorPos);
    }
  });

  document.getElementById('exp-sel-all-btn')?.addEventListener('click', () => {
    state.exportSelectionTouched = true;
    state.exportSelectedLogins = getExportAllEngineersPool().map((e) => String(e.login || '').toLowerCase());
    if (state.exportStatusType === 'error') state.exportStatus = '';
    bindExportModalEvents();
  });

  document.getElementById('exp-sel-mine-btn')?.addEventListener('click', () => {
    const selSet = getPortalSelectedSet();
    if (String(state.exportScope || '').toUpperCase() === 'HIDDEN') {
      state.exportScope = 'MINE';
    }
    state.exportSelectionTouched = true;
    state.exportSelectedLogins = (state.liveSnapshot || [])
      .filter((e) => !isExcludedEngineerIdentityClient(e))
      .map((e) => String(e.login || '').toLowerCase())
      .filter((l) => selSet.has(l));
    if (state.exportSelectedLogins.length > 0 && state.exportStatusType === 'error') {
      state.exportStatus = '';
    }
    bindExportModalEvents();
  });

  document.getElementById('exp-sel-clear-btn')?.addEventListener('click', () => {
    state.exportSelectionTouched = true;
    state.exportSelectedLogins = [];
    if (state.exportMapPngUrl) {
      try { URL.revokeObjectURL(state.exportMapPngUrl); } catch {}
      state.exportMapPngUrl = '';
    }
    state.exportMapPngBlob = null;
    state.exportStatus = '';
    bindExportModalEvents();
  });

  slot.querySelectorAll('[data-exp-partner]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const login = cb.dataset.expPartner;
      const cur = new Set(getEffectiveExportSelectedLogins());
      if (cb.checked) cur.add(login);
      else cur.delete(login);
      state.exportSelectionTouched = true;
      state.exportSelectedLogins = Array.from(cur);
      if (state.exportSelectedLogins.length === 0) {
        if (state.exportMapPngUrl) {
          try { URL.revokeObjectURL(state.exportMapPngUrl); } catch {}
          state.exportMapPngUrl = '';
        }
        state.exportMapPngBlob = null;
      } else if (state.exportStatusType === 'error') {
        state.exportStatus = '';
      }
      bindExportModalEvents();
    });
  });

  const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const dateSpan = getExportDatesForFilename();

  const downloadFromEndpoint = async (url, filename) => {
    try {
      state.exportLoading = true;
      state.exportStatus = 'Формирование файла...';
      state.exportStatusType = 'success';
      bindExportModalEvents();
      const blob = await fetchExportBlob(url);
      triggerBlobDownload(blob, filename);
      state.exportStatus = `Файл "${filename}" сформирован и скачан.`;
      state.exportStatusType = 'success';
    } catch (err) {
      state.exportStatus = `Ошибка выгрузки: ${err?.message || 'ошибка сети'}`;
      state.exportStatusType = 'error';
    } finally {
      state.exportLoading = false;
      bindExportModalEvents();
    }
  };

  document.getElementById('exp-dl-stats-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: false, includeLogins: true });
    downloadFromEndpoint(`${apiBase}/manager/export/stats.xlsx?${qs}`, `IntraService_Statistika_${dateSpan}.xlsx`);
  });
  document.getElementById('exp-tg-stats-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: false, includeLogins: true });
    shareExportArtifact({
      url: `${apiBase}/manager/export/stats.xlsx?${qs}`,
      filename: `IntraService_Statistika_${dateSpan}.xlsx`,
      mimeType: xlsxMime,
      title: `IntraService - Отчет по инженерам (${dateSpan})`,
      channel: 'telegram'
    });
  });
  document.getElementById('exp-max-stats-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: false, includeLogins: true });
    shareExportArtifact({
      url: `${apiBase}/manager/export/stats.xlsx?${qs}`,
      filename: `IntraService_Statistika_${dateSpan}.xlsx`,
      mimeType: xlsxMime,
      title: `IntraService - Отчет по инженерам (${dateSpan})`,
      channel: 'max'
    });
  });

  document.getElementById('exp-dl-pivot-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: true, includeLogins: true });
    downloadFromEndpoint(`${apiBase}/manager/export/pivot.xlsx?${qs}`, `IntraService_Svodnaya_${dateSpan}.xlsx`);
  });
  document.getElementById('exp-tg-pivot-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: true, includeLogins: true });
    shareExportArtifact({
      url: `${apiBase}/manager/export/pivot.xlsx?${qs}`,
      filename: `IntraService_Svodnaya_${dateSpan}.xlsx`,
      mimeType: xlsxMime,
      title: `IntraService - Сводная таблица (${dateSpan})`,
      channel: 'telegram'
    });
  });
  document.getElementById('exp-max-pivot-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: true, includeLogins: true });
    shareExportArtifact({
      url: `${apiBase}/manager/export/pivot.xlsx?${qs}`,
      filename: `IntraService_Svodnaya_${dateSpan}.xlsx`,
      mimeType: xlsxMime,
      title: `IntraService - Сводная таблица (${dateSpan})`,
      channel: 'max'
    });
  });

  document.getElementById('exp-build-map-btn')?.addEventListener('click', () => {
    generateExportRoutesPreview({ requireSelection: true });
  });
  document.getElementById('exp-dl-png-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    if (!state.exportMapPngBlob) return;
    triggerBlobDownload(state.exportMapPngBlob, `IntraService_Karta_${dateSpan}.png`);
    state.exportStatus = `PNG-карта "IntraService_Karta_${dateSpan}.png" скачана.`;
    state.exportStatusType = 'success';
    bindExportModalEvents();
  });
  document.getElementById('exp-dl-html-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    const qs = buildExportApiQuery({ includeGroupBy: false, includeLogins: true });
    downloadFromEndpoint(`${apiBase}/manager/export/map-report.html?${qs}`, `IntraService_Karta_${dateSpan}.html`);
  });
  document.getElementById('exp-tg-map-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    if (!state.exportMapPngBlob) return;
    shareExportArtifact({
      blob: state.exportMapPngBlob,
      filename: `IntraService_Karta_${dateSpan}.png`,
      mimeType: 'image/png',
      title: `IntraService - Карта маршрутов (${dateSpan})`,
      channel: 'telegram'
    });
  });
  document.getElementById('exp-max-map-btn')?.addEventListener('click', () => {
    if (!requireSelectedExportPartners()) return;
    if (!state.exportMapPngBlob) return;
    shareExportArtifact({
      blob: state.exportMapPngBlob,
      filename: `IntraService_Karta_${dateSpan}.png`,
      mimeType: 'image/png',
      title: `IntraService - Карта маршрутов (${dateSpan})`,
      channel: 'max'
    });
  });
}

function bindPortalEvents() {
  document.getElementById('open-settings-btn')?.addEventListener('click', () => {
    state.showSettingsModal = true;
    state.privacyStatus = '';
    pushPortalHistoryState('settings');
    bindSettingsModalEvents();
  });

  document.getElementById('open-hotkeys-btn')?.addEventListener('click', () => {
    state.showHotkeyModal = !state.showHotkeyModal;
    if (state.showHotkeyModal) pushPortalHistoryState('hotkeys');
    bindHotkeyModalEvents();
  });

  document.querySelectorAll('[data-open-export]').forEach((btn) => {
    btn.addEventListener('click', () => openExportModal(btn.dataset.openExport || 'STATS_XLSX'));
  });

  bindSettingsModalEvents();
  bindHotkeyModalEvents();
  bindExportModalEvents();

  document.getElementById('portal-logout-btn')?.addEventListener('click', async () => {
    try {
      await apiJson('/auth/logout', { method: 'POST' });
    } catch {}
    stopLivePolling();
    destroyMaps();
    state.user = null;
    state.historyGuardSeeded = false;
    state.tabBackStack = [];
    state.bannerMessage = '';
    render();
  });

  document.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => switchPortalTab(btn.dataset.ptab));
  });

  document.getElementById('refresh-live-btn')?.addEventListener('click', () => refreshActiveTab());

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

  document.getElementById('toggle-history-map-mobile-btn')?.addEventListener('click', () => {
    state.historyMapExpandedMobile = !state.historyMapExpandedMobile;
    const mapEl = document.getElementById('history-map');
    const btn = document.getElementById('toggle-history-map-mobile-btn');
    if (mapEl) mapEl.classList.toggle('is-collapsed-mobile', !state.historyMapExpandedMobile);
    if (btn) {
      btn.innerHTML = `${portalIcon('map', 14)}<span>${state.historyMapExpandedMobile ? 'Скрыть карту' : 'Показать карту'}</span>`;
    }
    if (state.historyMapExpandedMobile) {
      if (!historyMapState.map) initHistoryMap();
      setTimeout(() => safeInvalidateMap(historyMapState, isHistoryMapActiveAndVisible), 60);
    } else {
      safeStopMap(historyMapState);
    }
  });

  function bindLiveSummaryToggle() {
    document.getElementById('toggle-live-summary-btn')?.addEventListener('click', () => {
      state.liveSummaryCollapsed = !state.liveSummaryCollapsed;
      const slot = document.getElementById('live-kpi-slot');
      if (slot) {
        slot.innerHTML = renderKpiBarHtml();
        bindLiveSummaryToggle();
      }
      setTimeout(() => safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible), 60);
    });
  }

  function bindStatsSummaryToggle() {
    document.getElementById('toggle-stats-summary-btn')?.addEventListener('click', () => {
      state.statsSummaryCollapsed = !state.statsSummaryCollapsed;
      const slot = document.getElementById('stats-kpi-slot');
      if (slot) {
        slot.innerHTML = renderStatsSummaryHtml();
        bindStatsSummaryToggle();
      }
    });
  }

  bindLiveSummaryToggle();
  bindStatsSummaryToggle();

  document.getElementById('stats-collapse-filters-btn')?.addEventListener('click', () => {
    state.statsFiltersCollapsed = !state.statsFiltersCollapsed;
    render();
  });

  document.getElementById('stats-mobile-filters-btn')?.addEventListener('click', () => {
    state.statsMobileFiltersOpen = !state.statsMobileFiltersOpen;
    const card = document.querySelector('.stats-controls-card');
    const btn = document.getElementById('stats-mobile-filters-btn');
    if (card) card.classList.toggle('is-mobile-open', state.statsMobileFiltersOpen);
    if (btn) {
      btn.setAttribute('aria-expanded', state.statsMobileFiltersOpen ? 'true' : 'false');
      btn.innerHTML = `${portalIcon('filter', 14)}<span>${state.statsMobileFiltersOpen ? 'Скрыть' : 'Фильтры'}</span>`;
    }
  });

  document.querySelectorAll('[data-stats-preset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const preset = btn.dataset.statsPreset;
      state.statsPreset = preset;
      if (preset === 'today' || preset === 'yesterday_today') {
        state.statsDay = getTodayIsoLocal();
      } else if (preset === 'yesterday') {
        state.statsDay = shiftIsoDate(getTodayIsoLocal(), -1);
      }
      state.statsDetailLogin = '';
      state.statsDetailTickets = [];
      if (preset !== 'custom') {
        try {
          await loadManagerStats();
          clearBanner();
        } catch (err) {
          showBanner(`Ошибка загрузки статистики: ${err?.message || 'ошибка'}`, 'error');
        }
      }
      render();
    });
  });

  const stepStatsDay = async (delta) => {
    const baseIso = state.statsDay || state.statsData?.period?.from || getTodayIsoLocal();
    state.statsDay = shiftIsoDate(baseIso, delta);
    state.statsPreset = 'day';
    state.statsDetailLogin = '';
    state.statsDetailTickets = [];
    try {
      await loadManagerStats();
      clearBanner();
    } catch (err) {
      showBanner(`Ошибка загрузки статистики: ${err?.message || 'ошибка'}`, 'error');
    }
    render();
  };

  document.getElementById('stats-day-prev')?.addEventListener('click', () => stepStatsDay(-1));
  document.getElementById('stats-day-next')?.addEventListener('click', () => stepStatsDay(1));

  document.getElementById('stats-apply-range-btn')?.addEventListener('click', async () => {
    state.statsFrom = document.getElementById('stats-from-date')?.value || state.statsFrom;
    state.statsTo = document.getElementById('stats-to-date')?.value || state.statsTo || state.statsFrom;
    state.statsPreset = 'custom';
    state.statsDetailLogin = '';
    state.statsDetailTickets = [];
    try {
      await loadManagerStats();
      clearBanner();
      render();
    } catch (err) {
      showBanner(`Ошибка загрузки статистики: ${err?.message || 'ошибка'}`, 'error');
    }
  });

  document.querySelectorAll('[data-stats-scope]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.teamScope = btn.dataset.statsScope;
      state.statsDetailLogin = '';
      state.statsDetailTickets = [];
      try {
        await loadManagerStats();
        clearBanner();
        render();
      } catch (err) {
        showBanner(`Ошибка загрузки статистики: ${err?.message || 'ошибка'}`, 'error');
      }
    });
  });

  document.getElementById('stats-search-input')?.addEventListener('input', (ev) => {
    state.statsSearch = ev.target.value;
    const tbody = document.getElementById('stats-tbody');
    if (tbody) tbody.innerHTML = renderStatsTableRowsHtml();
  });

  document.querySelectorAll('[data-stats-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const col = btn.dataset.statsSort;
      if (state.statsSortKey === col) {
        state.statsSortDir = state.statsSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.statsSortKey = col;
        state.statsSortDir = col === 'fio' ? 'asc' : 'desc';
      }
      render();
    });
  });

  const statsTbody = document.getElementById('stats-tbody');
  if (statsTbody && statsTbody.dataset.delegatedBound !== '1') {
    statsTbody.dataset.delegatedBound = '1';
    statsTbody.addEventListener('click', (ev) => {
      const row = ev.target.closest('[data-stats-eng]');
      if (!row || !statsTbody.contains(row)) return;
      const login = row.dataset.statsEng;
      statsTbody.querySelectorAll('[data-stats-eng]').forEach((r) => {
        r.classList.toggle('selected', r.dataset.statsEng === login);
      });
      loadEngineerStatsDetail(login);
    });
    statsTbody.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const row = ev.target.closest('[data-stats-eng]');
      if (!row || !statsTbody.contains(row)) return;
      ev.preventDefault();
      loadEngineerStatsDetail(row.dataset.statsEng);
    });
  }

  document.getElementById('log-csv-btn')?.addEventListener('click', () => {
    const qs = new URLSearchParams();
    if (state.logFilterLogin) qs.set('login', state.logFilterLogin);
    if (state.logFilterSearch) qs.set('search', state.logFilterSearch);
    if (state.logFilterLevel) qs.set('level', state.logFilterLevel);
    if (state.logFilterDate) qs.set('date', state.logFilterDate);
    window.open(`${apiBase}/admin/logs.csv?${qs.toString()}`, '_blank');
  });
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      state.preFullscreenScroll = { x: window.scrollX || 0, y: window.scrollY || 0 };
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      state.isFullscreen = Boolean(document.fullscreenElement);
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
      state.isFullscreen = false;
      if (state.preFullscreenScroll) {
        window.scrollTo(state.preFullscreenScroll.x, state.preFullscreenScroll.y);
      }
    }
  } catch {
    // Fullscreen may be blocked in headless or restricted iframes
  }
}

document.addEventListener('fullscreenchange', () => {
  state.isFullscreen = Boolean(document.fullscreenElement);
  if (!state.isFullscreen && state.preFullscreenScroll) {
    window.scrollTo(state.preFullscreenScroll.x, state.preFullscreenScroll.y);
    state.preFullscreenScroll = null;
  }
  setTimeout(() => {
    safeInvalidateMap(liveMapState, isLiveMapActiveAndVisible);
    safeInvalidateMap(historyMapState, isHistoryMapActiveAndVisible);
  }, 80);
});

/* Browser Back Button History (P1-309) */
window.addEventListener('popstate', (ev) => {
  if (state.showExportModal) {
    closeExportModal();
    return;
  }
  if (state.showHotkeyModal) {
    state.showHotkeyModal = false;
    bindHotkeyModalEvents();
    return;
  }
  if (state.showSettingsModal) {
    state.showSettingsModal = false;
    state.privacyStatus = '';
    bindSettingsModalEvents();
    return;
  }
  if (state.statsDetailLogin) {
    state.statsDetailLogin = '';
    state.statsDetailTickets = [];
    renderStatsDrawerSlot();
    document.querySelectorAll('[data-stats-eng]').forEach((r) => r.classList.remove('selected'));
    return;
  }
  if (state.user && state.tabBackStack.length > 0) {
    const prevTab = state.tabBackStack.pop();
    if (prevTab && prevTab !== state.tab) {
      switchPortalTab(prevTab, { fromPopState: true });
      return;
    }
  }
  if (state.user && ev.state?.portalGuard) {
    pushPortalHistoryState('guard');
  }
});

/* Law 77 (DEF-021): Full Keyboard Hotkey Matrix + F11 Fullscreen + Esc LIFO */
document.addEventListener('keydown', (ev) => {
  const code = ev.code || '';
  const key = ev.key || '';
  const ctrlOrMeta = ev.ctrlKey || ev.metaKey;
  const typing = isTypingTarget(ev.target);

  if (code === 'F11' || key === 'F11') {
    ev.preventDefault();
    toggleFullscreen();
    return;
  }

  if (code === 'Escape' || key === 'Escape') {
    if (ev._stormEscHandled) return;
    if (typeof window !== 'undefined' && window.StormModalStack && typeof window.StormModalStack.peek === 'function' && window.StormModalStack.peek()) {
      return;
    }
    if (state.showExportModal) {
      closeExportModal();
      return;
    }
    if (state.showHotkeyModal) {
      state.showHotkeyModal = false;
      bindHotkeyModalEvents();
      return;
    }
    if (state.showSettingsModal) {
      state.showSettingsModal = false;
      state.privacyStatus = '';
      bindSettingsModalEvents();
      return;
    }
    if (state.statsDetailLogin) {
      state.statsDetailLogin = '';
      state.statsDetailTickets = [];
      renderStatsDrawerSlot();
      document.querySelectorAll('[data-stats-eng]').forEach((r) => r.classList.remove('selected'));
      return;
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    return;
  }

  if (code === 'F1' || key === 'F1' || (!typing && !ctrlOrMeta && ev.shiftKey && (code === 'Slash' || key === '?'))) {
    ev.preventDefault();
    state.showHotkeyModal = !state.showHotkeyModal;
    if (state.showHotkeyModal) pushPortalHistoryState('modal');
    bindHotkeyModalEvents();
    return;
  }

  if (ctrlOrMeta && (code === 'Comma' || key === ',')) {
    ev.preventDefault();
    state.showSettingsModal = !state.showSettingsModal;
    state.privacyStatus = '';
    if (state.showSettingsModal) pushPortalHistoryState('modal');
    bindSettingsModalEvents();
    return;
  }

  if (!state.user) return;

  if (ctrlOrMeta && (code === 'KeyK' || code === 'KeyF')) {
    ev.preventDefault();
    if (state.tab === 'STATS' && (state.statsFiltersCollapsed || !state.statsMobileFiltersOpen)) {
      state.statsFiltersCollapsed = false;
      state.statsMobileFiltersOpen = true;
      render();
    }
    const searchEl =
      document.getElementById('portal-live-search') ||
      document.getElementById('stats-search-input') ||
      document.getElementById('geo-search-input') ||
      document.getElementById('log-search-input');
    if (searchEl) {
      searchEl.focus();
      searchEl.select?.();
    }
    return;
  }

  if (ctrlOrMeta && code === 'KeyB' && !typing) {
    ev.preventDefault();
    document.getElementById('btnToggleSidebar')?.click();
    return;
  }

  if ((code === 'F5' || (ctrlOrMeta && code === 'KeyR')) && !ev.shiftKey) {
    ev.preventDefault();
    refreshActiveTab();
    return;
  }

  if (ctrlOrMeta && !ev.shiftKey && !ev.altKey) {
    if (code === 'Digit1') {
      ev.preventDefault();
      switchPortalTab('LIVE');
      return;
    }
    if (code === 'Digit2') {
      ev.preventDefault();
      switchPortalTab('STATS');
      return;
    }
    if (code === 'Digit3') {
      ev.preventDefault();
      switchPortalTab('GEO_HISTORY');
      return;
    }
    if (code === 'Digit4' && state.user.role === 'admin') {
      ev.preventDefault();
      switchPortalTab('ADMIN_LOGS');
    }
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
  if (el.offsetWidth === 0 || el.offsetHeight === 0) return;
  const style = state.mapStyle === 'yandex' ? 'yandex' : 'osm';
  const useYandexCrs = style === 'yandex' && !mapState.fallbackUsed;

  const needsProjectionRebuild = mapState.map && (
    (mapState.style === 'yandex' && !mapState.fallbackUsed) !== useYandexCrs ||
    mapState.style !== style
  );

  if (needsProjectionRebuild) {
    safeStopMap(mapState);
    const prevCenter = mapState.map.getCenter();
    const prevZoom = mapState.map.getZoom();
    try { mapState.map.remove(); } catch {}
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

  if (bounds.length > 0 && !liveMapState.hasInitialFit && isLiveMapActiveAndVisible()) {
    liveMapState.hasInitialFit = true;
    try {
      safeStopMap(liveMapState);
      liveMapState.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14, animate: false });
    } catch {}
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
  if (latLngs.length > 0 && isHistoryMapActiveAndVisible()) {
    try {
      safeStopMap(historyMapState);
      historyMapState.map.fitBounds(latLngs, { padding: [35, 35], maxZoom: 15, animate: false });
    } catch {}
  }

  const slider = document.getElementById('geo-time-slider');
  const label = document.getElementById('geo-play-label');
  const updatePlayback = (idxVal) => {
    const item = ordered[idxVal];
    if (!item || !label) return;
    label.textContent = `${item.createdText} - ${item.fio || item.login} (${item.address || item.eventType})`;
    if (isHistoryMapActiveAndVisible()) {
      try {
        safeStopMap(historyMapState);
        historyMapState.map.panTo([item.lat, item.lon], { animate: true });
      } catch {}
    }
  };
  if (slider) {
    slider.oninput = () => updatePlayback(Number(slider.value));
    updatePlayback(Number(slider.value));
  }
}

bootstrap();
