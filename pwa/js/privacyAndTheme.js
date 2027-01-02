import {
  APP_BUILD,
  APP_VERSION,
  resolvePortalBaseUrl,
  resolveTelemetryKey
} from './constants.js';
import {
  DEFAULT_ICON_PACK,
  STORM_ICON_PACKS,
  normalizeIconPack,
  setActiveIconPack,
  svgIcon
} from './icons.js';

export { DEFAULT_ICON_PACK, STORM_ICON_PACKS, normalizeIconPack };

const LS_THEME_KEY = 'intra_pwa_hv_theme_v1';
const LS_ACCENT_KEY = 'intra_pwa_hv_accent_v1';
const LS_ICON_PACK_KEY = 'intra_pwa_hv_icon_pack_v1';
const LS_STRUCT_KEY = 'intra_pwa_prism_struct_v1';
const LS_FONT_KEY = 'intra_pwa_prism_font_v1';
const LS_SCALE_KEY = 'intra_pwa_prism_scale_v1';
const LS_LANG_KEY = 'intra_pwa_prism_lang_v1';
const LS_PRIVACY_ACCEPTED = 'intra_pwa_privacy_accepted_v1';

export const DEFAULT_THEME_ID = 'midnight';
export const DEFAULT_PRISM_THEME_ID = 't03';
export const DEFAULT_ACCENT_HEX = '#8b5cf6';
export const DEFAULT_STRUCT_ID = 's1';
export const DEFAULT_FONT_NAME = 'Century Gothic';
export const DEFAULT_SCALE_VALUE = '1';
export const DEFAULT_LANG_CODE = 'ru';

export const LIGHT_THEME_IDS = ['day', 'dream', 'elements', 'city', 't01', 't04', 't05', 't13'];

export const STORM_THEMES = [
  { id: 'day', prismId: 't01', cssClass: 'theme-day', label: 'STORM DAY', desc: 'Светлая корпоративная тема', light: true, metaColor: '#f1f5fb', swatchAccent: '#2563eb' },
  { id: 'night', prismId: 't02', cssClass: 'theme-night', label: 'STORM NIGHT', desc: 'Глубокая ночная тема', light: false, metaColor: '#06070a', swatchAccent: '#06b6d4' },
  { id: 'midnight', prismId: 't03', cssClass: 'theme-midnight', label: 'STORM MIDNIGHT', desc: 'Фирменный темный индиго', light: false, metaColor: '#0a091c', swatchAccent: '#8b5cf6' },
  { id: 'dream', prismId: 't04', cssClass: 'theme-dream', label: 'STORM DREAM', desc: 'Мягкая лавандовая светлая', light: true, metaColor: '#e4d2fc', swatchAccent: '#7c3aed' },
  { id: 'elements', prismId: 't05', cssClass: 'theme-elements', label: 'STORM ELEMENTS', desc: 'Теплая природная светлая', light: true, metaColor: '#efede4', swatchAccent: '#0f766e' },
  { id: 'gothic', prismId: 't06', cssClass: 'theme-gothic', label: 'STORM GOTHIC', desc: 'Темно-фиолетовый бархат', light: false, metaColor: '#100b14', swatchAccent: '#a855f7' },
  { id: 'energy', prismId: 't07', cssClass: 'theme-energy', label: 'STORM ENERGY', desc: 'Глубокий электрик синий', light: false, metaColor: '#09121e', swatchAccent: '#38bdf8' },
  { id: 'blade', prismId: 't08', cssClass: 'theme-blade', label: 'STORM BLADE', desc: 'Стальной графит', light: false, metaColor: '#0f1216', swatchAccent: '#3b82f6' },
  { id: 'electro', prismId: 't09', cssClass: 'theme-electro', label: 'STORM ELECTRO', desc: 'Неоновый циан', light: false, metaColor: '#061522', swatchAccent: '#22d3ee' },
  { id: 'fantasy', prismId: 't10', cssClass: 'theme-fantasy', label: 'STORM FANTASY', desc: 'Индиго и золото', light: false, metaColor: '#130e24', swatchAccent: '#f59e0b' },
  { id: 'cyberpunk_2077', prismId: 't11', cssClass: 'theme-cyberpunk-2077', label: 'STORM CYBERPUNK 2077', desc: 'Неоновый киберпанк', light: false, metaColor: '#08070c', swatchAccent: '#ec4899' },
  { id: 'warhammer_40k', prismId: 't12', cssClass: 'theme-warhammer-40k', label: 'STORM WARHAMMER 40K', desc: 'Имперская бронза и золото', light: false, metaColor: '#0b0908', swatchAccent: '#d97706' },
  { id: 'city', prismId: 't13', cssClass: 'theme-city', label: 'STORM CITY', desc: 'Светлый городской сланец', light: true, metaColor: '#b9c3d1', swatchAccent: '#475569' }
];

export const THEME_META_COLORS = STORM_THEMES.reduce((acc, t) => {
  acc[t.id] = t.metaColor;
  acc[t.prismId] = t.metaColor;
  return acc;
}, {});

export const STORM_ACCENTS = [
  { id: 'violet', hex: '#8b5cf6', name: 'Фиолетовый', rgb: '139, 92, 246', top: '#7c3aed', bot: '#6d28d9' },
  { id: 'cyan', hex: '#06b6d4', name: 'Циан', rgb: '6, 182, 212', top: '#0e7490', bot: '#155e75' },
  { id: 'blue', hex: '#3b82f6', name: 'Синий', rgb: '59, 130, 246', top: '#2563eb', bot: '#1d4ed8' },
  { id: 'indigo', hex: '#6366f1', name: 'Индиго', rgb: '99, 102, 241', top: '#4f46e5', bot: '#4338ca' },
  { id: 'teal', hex: '#14b8a6', name: 'Бирюзовый', rgb: '20, 184, 166', top: '#0f766e', bot: '#115e59' },
  { id: 'emerald', hex: '#10b981', name: 'Изумрудный', rgb: '16, 185, 129', top: '#047857', bot: '#065f46' },
  { id: 'lime', hex: '#84cc16', name: 'Лайм', rgb: '132, 204, 22', top: '#4d7c0f', bot: '#3f6212' },
  { id: 'amber', hex: '#f59e0b', name: 'Янтарный', rgb: '245, 158, 11', top: '#b45309', bot: '#92400e' },
  { id: 'orange', hex: '#f97316', name: 'Оранжевый', rgb: '249, 115, 22', top: '#c2410c', bot: '#9a3412' },
  { id: 'crimson', hex: '#ef4444', name: 'Алый', rgb: '239, 68, 68', top: '#dc2626', bot: '#b91c1c' },
  { id: 'rose', hex: '#f43f5e', name: 'Рубиновый', rgb: '244, 63, 94', top: '#e11d48', bot: '#be123c' },
  { id: 'pink', hex: '#ec4899', name: 'Розовый', rgb: '236, 72, 153', top: '#db2777', bot: '#be185d' },
  { id: 'platinum', hex: '#e2e8f0', name: 'Платина', rgb: '226, 232, 240', top: '#475569', bot: '#334155' }
];

export const STORM_STRUCTS = [
  { id: 's1', label: 'Боковая панель' },
  { id: 's2', label: 'Верхняя панель' },
  { id: 's3', label: 'Нижний док' },
  { id: 's4', label: 'Двойная панель' },
  { id: 's5', label: 'Остров' }
];

export const STORM_FONTS = [
  { id: 'Century Gothic', label: 'Century Gothic', css: '"Century Gothic", "URW Gothic", "AppleGothic", sans-serif' },
  { id: 'Inter Variable', label: 'Inter Variable', css: '"Inter Variable", "Inter", "Segoe UI", system-ui, sans-serif' },
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', css: '"Plus Jakarta Sans", "Segoe UI", sans-serif' },
  { id: 'Geist Sans', label: 'Geist Sans', css: '"Geist Sans", "Inter", "Segoe UI", sans-serif' },
  { id: 'Manrope', label: 'Manrope', css: '"Manrope", "Segoe UI", sans-serif' },
  { id: 'Outfit', label: 'Outfit', css: '"Outfit", "Century Gothic", sans-serif' },
  { id: 'Montserrat', label: 'Montserrat', css: '"Montserrat", "Segoe UI", sans-serif' },
  { id: 'Rubik', label: 'Rubik', css: '"Rubik", "Segoe UI", sans-serif' },
  { id: 'Orbitron', label: 'Orbitron', css: '"Orbitron", "Segoe UI", sans-serif' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono', css: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace' },
  { id: 'Fira Code', label: 'Fira Code', css: '"Fira Code", "Cascadia Code", Consolas, monospace' }
];

export const STORM_SCALES = [
  { id: '0.85', label: '85%' },
  { id: '0.95', label: '95%' },
  { id: '1', label: '100%' },
  { id: '1.1', label: '110%' },
  { id: '1.25', label: '125%' }
];

export const STORM_LANGUAGES = [
  { code: 'auto', label: 'Автоматически', rtl: false },
  { code: 'ru', label: 'Русский', rtl: false },
  { code: 'en', label: 'English', rtl: false },
  { code: 'de', label: 'Deutsch', rtl: false },
  { code: 'es', label: 'Español', rtl: false },
  { code: 'fr', label: 'Français', rtl: false },
  { code: 'it', label: 'Italiano', rtl: false },
  { code: 'pt-BR', label: 'Português', rtl: false },
  { code: 'vi', label: 'Tiếng Việt', rtl: false },
  { code: 'be', label: 'Беларуская', rtl: false },
  { code: 'uk', label: 'Українська', rtl: false },
  { code: 'ur', label: 'اردو', rtl: true },
  { code: 'ar', label: 'العربية', rtl: true },
  { code: 'hi', label: 'हिन्दी', rtl: false },
  { code: 'bn', label: 'বাংলা', rtl: false },
  { code: 'ja', label: '日本語', rtl: false },
  { code: 'zh', label: '简体中文', rtl: false }
];

export function resolveThemeMeta(themeId) {
  const raw = String(themeId || DEFAULT_THEME_ID).trim().toLowerCase();
  return STORM_THEMES.find((t) => t.id === raw || t.prismId === raw) || STORM_THEMES[2];
}

export function isLightTheme(themeId) {
  return resolveThemeMeta(themeId).light;
}

export function resolveFontMeta(fontName) {
  const raw = String(fontName || DEFAULT_FONT_NAME).trim();
  return STORM_FONTS.find((f) => f.id === raw) || STORM_FONTS[0];
}

export function resolveScaleValue(val) {
  const num = parseFloat(String(val || DEFAULT_SCALE_VALUE));
  if (!Number.isFinite(num)) return DEFAULT_SCALE_VALUE;
  const clamped = Math.max(0.85, Math.min(1.25, Math.round(num * 100) / 100));
  return String(clamped);
}

export function resolveLangMeta(code) {
  const raw = String(code || DEFAULT_LANG_CODE).trim();
  return STORM_LANGUAGES.find((l) => l.code === raw || l.code.toLowerCase() === raw.toLowerCase()) || STORM_LANGUAGES[1];
}

function getPrismGlobal(name) {
  if (typeof window !== 'undefined' && window[name]) return window[name];
  if (typeof globalThis !== 'undefined' && globalThis[name]) return globalThis[name];
  return null;
}

export function renderLanguageFlagSvg(code, width = 22, height = 15) {
  const flagsApi = getPrismGlobal('StormLanguageFlags');
  if (flagsApi && typeof flagsApi.renderLanguageFlag === 'function') {
    return flagsApi.renderLanguageFlag(code, width, height);
  }
  const safeCode = String(code || 'ru').toUpperCase().slice(0, 2);
  return `<svg class="storm-flag-svg" data-lang-flag="${code || 'ru'}" width="${width}" height="${height}" viewBox="0 0 24 16" fill="none" aria-hidden="true"><rect width="24" height="16" rx="2" fill="var(--ico-indigo, #4338ca)"/><text x="12" y="11" font-size="7" font-weight="700" text-anchor="middle" fill="#ffffff">${safeCode}</text></svg>`;
}

export function renderPlatformBadgeSvg(platformId, size = 18) {
  const platApi = getPrismGlobal('StormPlatformIcons');
  if (platApi && typeof platApi.renderPlatformIcon === 'function') {
    return platApi.renderPlatformIcon(platformId, size);
  }
  return `<svg class="storm-platform-ico" data-platform="${platformId}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="var(--ico-sky, #0369a1)"/></svg>`;
}

export function loadThemePrefs() {
  let theme = DEFAULT_THEME_ID;
  let accent = DEFAULT_ACCENT_HEX;
  let iconPack = DEFAULT_ICON_PACK;
  let struct = DEFAULT_STRUCT_ID;
  let font = DEFAULT_FONT_NAME;
  let scale = DEFAULT_SCALE_VALUE;
  let lang = DEFAULT_LANG_CODE;
  try {
    if (typeof localStorage !== 'undefined') {
      const t = String(localStorage.getItem(LS_THEME_KEY) || '').toLowerCase();
      if (t && STORM_THEMES.some((x) => x.id === t || x.prismId === t)) {
        theme = resolveThemeMeta(t).id;
      }
      const a = String(localStorage.getItem(LS_ACCENT_KEY) || '').toLowerCase();
      if (STORM_ACCENTS.some((x) => x.hex === a)) accent = a;
      const p = String(localStorage.getItem(LS_ICON_PACK_KEY) || '').toLowerCase();
      if (p) iconPack = normalizeIconPack(p);
      const s = String(localStorage.getItem(LS_STRUCT_KEY) || '').toLowerCase();
      if (STORM_STRUCTS.some((x) => x.id === s)) struct = s;
      const fn = String(localStorage.getItem(LS_FONT_KEY) || '').trim();
      if (STORM_FONTS.some((x) => x.id === fn)) font = fn;
      const sc = localStorage.getItem(LS_SCALE_KEY);
      if (sc != null && sc !== '') scale = resolveScaleValue(sc);
      const lg = String(localStorage.getItem(LS_LANG_KEY) || '').trim();
      if (STORM_LANGUAGES.some((x) => x.code === lg)) lang = lg;
    }
  } catch {
    // Ignore
  }
  return { theme, accent, iconPack, struct, font, scale, lang };
}

export function saveThemePrefs(patch = {}) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (patch.theme && STORM_THEMES.some((x) => x.id === patch.theme || x.prismId === patch.theme)) {
        localStorage.setItem(LS_THEME_KEY, resolveThemeMeta(patch.theme).id);
      }
      if (patch.accent && STORM_ACCENTS.some((x) => x.hex === String(patch.accent).toLowerCase())) {
        localStorage.setItem(LS_ACCENT_KEY, String(patch.accent).toLowerCase());
      }
      if (patch.iconPack) {
        localStorage.setItem(LS_ICON_PACK_KEY, normalizeIconPack(patch.iconPack));
      }
      if (patch.struct && STORM_STRUCTS.some((x) => x.id === patch.struct)) {
        localStorage.setItem(LS_STRUCT_KEY, patch.struct);
      }
      if (patch.font && STORM_FONTS.some((x) => x.id === patch.font)) {
        localStorage.setItem(LS_FONT_KEY, patch.font);
      }
      if (patch.scale != null) {
        localStorage.setItem(LS_SCALE_KEY, resolveScaleValue(patch.scale));
      }
      if (patch.lang && STORM_LANGUAGES.some((x) => x.code === patch.lang)) {
        localStorage.setItem(LS_LANG_KEY, patch.lang);
      }
    }
  } catch {
    // Ignore
  }
}

export function applyThemeToDocument(inputPrefs = {}) {
  const activeMeta = resolveThemeMeta(inputPrefs.theme || DEFAULT_THEME_ID);
  const accentObj = STORM_ACCENTS.find((x) => x.hex === String(inputPrefs.accent || DEFAULT_ACCENT_HEX).toLowerCase()) || STORM_ACCENTS[0];
  const safePack = setActiveIconPack(inputPrefs.iconPack || DEFAULT_ICON_PACK);
  const safeStruct = STORM_STRUCTS.some((x) => x.id === inputPrefs.struct) ? inputPrefs.struct : DEFAULT_STRUCT_ID;
  const fontMeta = resolveFontMeta(inputPrefs.font || DEFAULT_FONT_NAME);
  const safeScale = resolveScaleValue(inputPrefs.scale || DEFAULT_SCALE_VALUE);
  const langMeta = resolveLangMeta(inputPrefs.lang || DEFAULT_LANG_CODE);
  const lightTheme = activeMeta.light;
  const colorSchemeValue = lightTheme ? 'only light' : 'only dark';
  const themeColorHex = activeMeta.metaColor || '#0a091c';

  if (typeof document === 'undefined') return;
  const body = document.body;
  const root = document.documentElement;
  if (body) {
    for (const t of STORM_THEMES) {
      body.classList.remove(t.cssClass);
      body.classList.remove(`theme-${t.prismId}`);
    }
    body.classList.add(activeMeta.cssClass);
    body.classList.add(`theme-${activeMeta.prismId}`);
    body.setAttribute('data-theme', activeMeta.prismId);
    body.setAttribute('data-accent', accentObj.id);
    body.setAttribute('data-icon-pack', safePack);
    body.setAttribute('data-struct', safeStruct);
    body.setAttribute('dir', langMeta.rtl ? 'rtl' : 'ltr');
    if (body.style) {
      body.style.colorScheme = colorSchemeValue;
    }
  }
  if (root) {
    root.setAttribute('data-theme', activeMeta.prismId);
    root.setAttribute('data-accent', accentObj.id);
    root.setAttribute('data-icon-pack', safePack);
    root.setAttribute('data-struct', safeStruct);
    root.setAttribute('lang', langMeta.code === 'auto' ? 'ru' : langMeta.code);
    root.setAttribute('dir', langMeta.rtl ? 'rtl' : 'ltr');
    if (root.style) {
      root.style.colorScheme = colorSchemeValue;
      root.style.setProperty('--accent', accentObj.hex);
      root.style.setProperty('--accent-rgb', accentObj.rgb);
      root.style.setProperty('--s-btn-top', accentObj.top);
      root.style.setProperty('--s-btn-bot', accentObj.bot);
      root.style.setProperty('--font-family', fontMeta.css);
      root.style.setProperty('--storm-ui-scale', safeScale);
      if (!lightTheme) {
        root.style.setProperty('--brand-primary', accentObj.hex);
        root.style.setProperty('--brand-deep', accentObj.bot);
        root.style.setProperty('--brand-mid', accentObj.top);
      } else {
        root.style.removeProperty('--brand-primary');
        root.style.removeProperty('--brand-deep');
        root.style.removeProperty('--brand-mid');
      }
    }
  }
  const metaColorScheme = document.querySelector?.('meta[name="color-scheme"]');
  if (metaColorScheme?.setAttribute) {
    metaColorScheme.setAttribute('content', colorSchemeValue);
  }
  const metaThemeColor = document.querySelector?.('meta[name="theme-color"]');
  if (metaThemeColor?.setAttribute) {
    metaThemeColor.setAttribute('content', themeColorHex);
  }
}

export function renderLivePreviewStageInto(host, prefs, opts = {}) {
  const lp = getPrismGlobal('StormLivePreview');
  if (!host || !lp || typeof lp.renderStage !== 'function') return;
  const cur = prefs || loadThemePrefs();
  const th = resolveThemeMeta(cur.theme);
  const accObj = STORM_ACCENTS.find((a) => a.hex === String(cur.accent || '').toLowerCase()) || STORM_ACCENTS[0];
  lp.renderStage(host, {
    theme: th.prismId,
    accent: accObj.id,
    font: cur.font || DEFAULT_FONT_NAME,
    scale: cur.scale || DEFAULT_SCALE_VALUE,
    structId: cur.struct || DEFAULT_STRUCT_ID,
    viewMode: 'flagship',
    iconPack: normalizeIconPack(cur.iconPack || DEFAULT_ICON_PACK),
    lang: cur.lang || DEFAULT_LANG_CODE
  }, opts);
}

export function hasAcceptedPrivacyNotice() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LS_PRIVACY_ACCEPTED) === '1';
  } catch {
    return false;
  }
}

export function acceptPrivacyNotice() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_PRIVACY_ACCEPTED, '1');
    }
  } catch {
    // Ignore
  }
}

export function renderPrivacyLoginDisclosureHtml() {
  const accepted = hasAcceptedPrivacyNotice();
  return `
    <div class="privacy-disclosure-box">
      <label class="privacy-consent-row" for="privacy-consent-chk">
        <input type="checkbox" id="privacy-consent-chk" ${accepted ? 'checked' : ''}>
        <span>Согласие на обработку персональных данных (<span style="white-space:nowrap;">152-ФЗ</span>: логин, ФИО, геолокация и фотоотчеты)</span>
      </label>
      <button type="button" class="privacy-link-btn" id="open-privacy-login-btn">
        ${svgIcon('info', 14)} Политика конфиденциальности и лицензии
      </button>
    </div>
  `;
}

export function renderThemeOptionsSectionHtml(esc, cur = loadThemePrefs()) {
  const activeTheme = resolveThemeMeta(cur.theme);
  const safePack = normalizeIconPack(cur.iconPack);
  const safeStruct = STORM_STRUCTS.some((s) => s.id === cur.struct) ? cur.struct : DEFAULT_STRUCT_ID;
  const safeFont = resolveFontMeta(cur.font).id;
  const safeScale = resolveScaleValue(cur.scale);
  const scalePct = Math.round(parseFloat(safeScale) * 100);
  const safeLang = resolveLangMeta(cur.lang).code;

  return `
    <div class="hyp-settings-section">
      <div class="hv-field-label">Живой предпросмотр оформления</div>
      <div id="pwa-live-preview-stage" class="pwa-live-preview-stage" aria-live="polite"></div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Тема оформления (13 тем)</div>
      <div class="hyp-option-grid cols-2" data-option-group="theme">
        ${STORM_THEMES.map((t) => `
          <button type="button" class="hyp-option-btn storm-theme-btn ${activeTheme.id === t.id ? 'active' : ''}" data-pick-theme="${esc(t.id)}" data-preview-kind="theme" data-preview-val="${esc(t.prismId)}" data-preview-label="${esc(t.label)}" title="${esc(t.desc)}">
            <span class="storm-theme-swatch" style="background:linear-gradient(135deg, ${t.metaColor} 58%, ${t.swatchAccent} 58%);" aria-hidden="true"></span>
            <span>${esc(t.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Акцентный цвет (13 оттенков)</div>
      <div class="hyp-option-grid cols-3" data-option-group="accent">
        ${STORM_ACCENTS.map((a) => `
          <button type="button" class="hyp-option-btn hv-accent-swatch ${String(cur.accent || '').toLowerCase() === a.hex ? 'active' : ''}" data-pick-accent="${a.hex}" data-preview-kind="accent" data-preview-val="${esc(a.id)}" data-preview-label="${esc(a.name)}" title="${esc(a.name)}" aria-label="${esc(a.name)}">
            <span class="hv-accent-dot" style="background:${a.hex};"></span>
            <span>${esc(a.name)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Структура интерфейса (5 вариантов)</div>
      <div class="hyp-option-grid cols-3" data-option-group="struct">
        ${STORM_STRUCTS.map((st) => `
          <button type="button" class="hyp-option-btn ${safeStruct === st.id ? 'active' : ''}" data-pick-struct="${esc(st.id)}" data-preview-kind="struct" data-preview-val="${esc(st.id)}" data-preview-label="${esc(st.label)}">
            <span>${esc(st.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Комплект иконок (10 стилей без подложек)</div>
      <div class="hyp-option-grid cols-2 storm-pack-grid" data-option-group="icon-pack">
        ${STORM_ICON_PACKS.map((p) => `
          <button type="button" class="hyp-option-btn storm-pack-tile ${safePack === p.id ? 'active' : ''}" data-pick-icon-pack="${esc(p.id)}" data-preview-kind="pack" data-preview-val="${esc(p.id)}" data-preview-label="${esc(p.label)}">
            <span class="storm-pack-preview-strip" aria-hidden="true">
              ${svgIcon('home', 20, 'storm-pack-tile-ico', p.id)}
              ${svgIcon('shield', 20, 'storm-pack-tile-ico', p.id)}
              ${svgIcon('settings', 20, 'storm-pack-tile-ico', p.id)}
            </span>
            <span class="storm-pack-tile-label">${esc(p.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Шрифт интерфейса (11 семейств)</div>
      <div class="hyp-option-grid cols-2" data-option-group="font">
        ${STORM_FONTS.map((f) => `
          <button type="button" class="hyp-option-btn ${safeFont === f.id ? 'active' : ''}" data-pick-font="${esc(f.id)}" data-preview-kind="font" data-preview-val="${esc(f.id)}" data-preview-label="${esc(f.label)}" style="font-family:${esc(f.css)};">
            <span>${esc(f.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label" style="display:flex;justify-content:space-between;align-items:center;">
        <span>Масштаб интерфейса</span>
        <strong id="pwa-scale-readout">${scalePct}%</strong>
      </div>
      <input type="range" id="pwa-scale-slider" class="storm-range" min="0.85" max="1.25" step="0.05" value="${esc(safeScale)}" aria-label="Масштаб интерфейса">
      <div class="hyp-option-grid cols-5" data-option-group="scale">
        ${STORM_SCALES.map((sc) => `
          <button type="button" class="hyp-option-btn storm-scale-btn ${Math.abs(parseFloat(safeScale) - parseFloat(sc.id)) < 0.01 ? 'active' : ''}" data-pick-scale="${esc(sc.id)}" data-preview-kind="scale" data-preview-val="${esc(sc.id)}" data-preview-label="${esc(sc.label)}">
            <span>${esc(sc.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Язык интерфейса (Авто и 16 языков)</div>
      <div class="hyp-option-grid cols-3 storm-lang-grid" data-option-group="lang">
        ${STORM_LANGUAGES.map((lg) => `
          <button type="button" class="hyp-option-btn storm-lang-tile ${safeLang === lg.code ? 'active' : ''}" data-pick-lang="${esc(lg.code)}" data-preview-kind="lang" data-preview-val="${esc(lg.code)}" data-preview-label="${esc(lg.label)}">
            ${renderLanguageFlagSvg(lg.code, 22, 15)}
            <span>${esc(lg.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

export function renderPrivacySectionHtml() {
  return `
    <div class="hyp-settings-section">
      <div class="hv-field-label">1. Обработка персональных данных (152-ФЗ)</div>
      <p style="margin:0;font-size:12.5px;line-height:1.45;">
        Мобильное рабочее место IntraService Mobile обрабатывает учетные данные сотрудника (логин, ФИО),
        координаты геолокации в момент входа и сохранения отчетов, а также прикрепляемые фото документов
        (АВР, тест-листы, листы конфигурации) исключительно для выполнения сервисных заявок в корпоративной
        системе IntraService.
      </p>
      <div class="hv-field-label">2. Хранение, выгрузка и удаление данных</div>
      <p style="margin:0;font-size:12.5px;line-height:1.45;">
        Локальный кэш заявок и очередь отправки хранятся только в памяти устройства (IndexedDB и sessionStorage)
        и полностью очищаются при выходе из аккаунта. Настройки оформления и согласие на файлы cookie хранятся
        локально в браузере (localStorage и cookie).
      </p>
      <div class="hv-field-label">3. Открытые лицензии программного обеспечения</div>
      <ul style="margin:2px 0 0 18px;padding:0;font-size:12px;line-height:1.45;">
        <li><strong>Leaflet</strong> - BSD-2-Clause License</li>
        <li><strong>Tesseract.js</strong> - Apache License 2.0</li>
        <li><strong>ZXing Browser</strong> - MIT License</li>
        <li><strong>OpenStreetMap / Nominatim / Overpass</strong> - ODbL 1.0</li>
        <li><strong>CARTO Basemaps</strong> - CC BY 3.0</li>
      </ul>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
        <button type="button" class="btn btn-outline-neutral btn-sm" id="open-legal-from-settings-btn">
          ${svgIcon('factCheck', 15)} Открыть правовую информацию
        </button>
      </div>
    </div>
  `;
}

export function renderUnifiedSettingsModalHtml(esc, opts = {}) {
  const { activeSection = 'appearance', swUpdateWaiting = false } = opts;
  const cur = loadThemePrefs();
  const curUrl = resolvePortalBaseUrl();
  const curKey = resolveTelemetryKey();
  const sections = [
    { id: 'appearance', label: 'Оформление', icon: 'palette' },
    { id: 'privacy', label: 'Данные и лицензии', icon: 'https' },
    { id: 'vps', label: 'Сервер', icon: 'build' },
    { id: 'about', label: 'О программе', icon: 'info' }
  ];

  const platforms = [
    { id: 'android', label: 'Android' },
    { id: 'ios', label: 'iOS' },
    { id: 'web', label: 'Web PWA' },
    { id: 'windows', label: 'Windows' }
  ];

  return `
    <div class="modal-backdrop" id="storm-unified-settings-modal">
      <div class="modal-sheet modal-sheet-wide storm-settings-sheet" data-settings-panel="1" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
        <div class="modal-head-row storm-settings-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;">
            <strong id="settings-modal-title" style="font-size:17px;">Настройки</strong>
            <span class="storm-design-badge" data-design-system="STORM PRISM">STORM PRISM 5.0.0</span>
          </div>
          <button type="button" class="icon-btn-close" id="close-settings-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
        </div>

        <div class="hyp-option-grid cols-2 storm-settings-tabs" role="tablist" aria-label="Разделы настроек" data-option-group="settings-tabs">
          ${sections.map((sec) => `
            <button type="button" role="tab" aria-selected="${activeSection === sec.id ? 'true' : 'false'}"
              class="hyp-option-btn ${activeSection === sec.id ? 'active' : ''}" data-settings-tab="${sec.id}">
              ${svgIcon(sec.icon, 16)}
              <span>${esc(sec.label)}</span>
            </button>
          `).join('')}
        </div>

        <div class="settings-scroll-body">
          ${activeSection === 'appearance' ? renderThemeOptionsSectionHtml(esc, cur) : ''}

          ${activeSection === 'privacy' ? renderPrivacySectionHtml() : ''}

          ${activeSection === 'vps' ? `
            <div class="hyp-settings-section">
              <div style="font-size:12.5px;line-height:1.45;">
                Укажите адрес корпоративного шлюза (по умолчанию <code>https://intraservice-mobile.lantaservice.ru</code>) для Отдела менеджера, карты геолокации и журнала событий.
              </div>
              <label class="hv-field-label" for="vps-url-input">Адрес сервера (URL)</label>
              <input id="vps-url-input" type="url" class="mgr-input" placeholder="https://intraservice-mobile.lantaservice.ru" value="${esc(curUrl)}">
              <label class="hv-field-label" for="vps-key-input">Ключ телеметрии (необязательно)</label>
              <input id="vps-key-input" type="text" class="mgr-input" placeholder="Оставьте пустым, если не задан" value="${esc(curKey)}">
              <div id="vps-status-msg" style="font-size:12px;"></div>
              <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline-neutral btn-sm" id="clear-vps-btn">Сбросить</button>
                <button type="button" class="btn btn-primary btn-sm" id="save-vps-btn">Проверить и сохранить</button>
              </div>
            </div>
          ` : ''}

          ${activeSection === 'about' ? `
            <div class="hyp-settings-section">
              <div class="hyp-about-card">
                <img src="./icons/logo-mark.png" alt="IntraService Mobile" style="width:44px;height:44px;border-radius:6px;">
                <div style="min-width:0;flex:1;">
                  <div style="font-size:15px;font-weight:700;">IntraService Mobile</div>
                  <div style="font-size:12.5px;">Версия ${esc(APP_VERSION)} (сборка ${esc(APP_BUILD)})</div>
                </div>
              </div>
              <div style="font-size:12.5px;line-height:1.45;">
                Мобильное рабочее место инженера и Отдел менеджера на дизайн-системе STORM PRISM 5.0.0 от команды STORM TEAM.
              </div>
              <div class="hv-field-label">Поддерживаемые платформы</div>
              <div class="storm-platforms-row">
                ${platforms.map((pl) => `
                  <span class="storm-platform-chip" data-platform-chip="${esc(pl.id)}">
                    ${renderPlatformBadgeSvg(pl.id, 18)}
                    <span>${esc(pl.label)}</span>
                  </span>
                `).join('')}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" id="check-sw-update-btn">
                  ${svgIcon('refresh', 15)} ${swUpdateWaiting ? 'Применить доступное обновление' : 'Проверить обновления'}
                </button>
                <button type="button" class="btn btn-outline-neutral btn-sm" id="open-hotkeys-about-btn">
                  ${svgIcon('keyboard', 15)} Горячие клавиши (F1)
                </button>
                <button type="button" class="btn btn-outline-neutral btn-sm" id="open-legal-about-btn">
                  ${svgIcon('factCheck', 15)} Правовая информация
                </button>
              </div>
            </div>
          ` : ''}
        </div>

        <div class="storm-settings-foot">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline-neutral btn-sm" id="open-hotkeys-from-settings-btn">
              ${svgIcon('keyboard', 15)} Горячие клавиши (F1 / ?)
            </button>
            <button type="button" class="btn btn-outline-neutral btn-sm" id="open-legal-footer-settings-btn">
              ${svgIcon('factCheck', 15)} Условия и политика
            </button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="close-settings-done-btn">Готово</button>
        </div>
      </div>
    </div>
  `;
}

export function renderPrivacyModalHtml(esc) {
  return renderUnifiedSettingsModalHtml(esc, { activeSection: 'privacy' });
}

export function renderThemeSettingsModalHtml(esc) {
  return renderUnifiedSettingsModalHtml(esc, { activeSection: 'appearance' });
}
