import {
  APP_BUILD,
  APP_VERSION,
  resolvePortalBaseUrl,
  resolveTelemetryKey
} from './constants.js';
import {
  STORM_ICON_PACKS,
  setActiveIconPack,
  svgIcon
} from './icons.js';

export { STORM_ICON_PACKS };

const LS_THEME_KEY = 'intra_pwa_hv_theme_v1';
const LS_ACCENT_KEY = 'intra_pwa_hv_accent_v1';
const LS_ICON_PACK_KEY = 'intra_pwa_hv_icon_pack_v1';
const LS_PRIVACY_ACCEPTED = 'intra_pwa_privacy_accepted_v1';

export const LIGHT_THEME_IDS = ['day', 'dream', 'elements', 'city'];

export const THEME_META_COLORS = {
  day: '#1A6FB5',
  night: '#06070a',
  midnight: '#0a091c',
  dream: '#e4d2fc',
  elements: '#efede4',
  gothic: '#100b14',
  energy: '#09121e',
  blade: '#0f1216',
  electro: '#061522',
  fantasy: '#130e24',
  cyberpunk_2077: '#08070c',
  warhammer_40k: '#0b0908',
  city: '#b9c3d1'
};

export function isLightTheme(themeId) {
  return LIGHT_THEME_IDS.includes(String(themeId || '').toLowerCase());
}

export const STORM_THEMES = [
  { id: 'day', cssClass: 'theme-day', label: 'STORM DAY', desc: 'Светлая корпоративная тема' },
  { id: 'night', cssClass: 'theme-night', label: 'STORM NIGHT', desc: 'Глубокая ночная тема' },
  { id: 'midnight', cssClass: 'theme-midnight', label: 'STORM MIDNIGHT', desc: 'Фирменный тёмный индиго' },
  { id: 'dream', cssClass: 'theme-dream', label: 'STORM DREAM', desc: 'Мягкая лавандовая светлая' },
  { id: 'elements', cssClass: 'theme-elements', label: 'STORM ELEMENTS', desc: 'Тёплая природная светлая' },
  { id: 'gothic', cssClass: 'theme-gothic', label: 'STORM GOTHIC', desc: 'Тёмно-фиолетовый бархат' },
  { id: 'energy', cssClass: 'theme-energy', label: 'STORM ENERGY', desc: 'Глубокий электрик синий' },
  { id: 'blade', cssClass: 'theme-blade', label: 'STORM BLADE', desc: 'Стальной графит' },
  { id: 'electro', cssClass: 'theme-electro', label: 'STORM ELECTRO', desc: 'Неоновый циан' },
  { id: 'fantasy', cssClass: 'theme-fantasy', label: 'STORM FANTASY', desc: 'Индиго и золото' },
  { id: 'cyberpunk_2077', cssClass: 'theme-cyberpunk-2077', label: 'STORM CYBERPUNK 2077', desc: 'Неоновый киберпанк' },
  { id: 'warhammer_40k', cssClass: 'theme-warhammer-40k', label: 'STORM WARHAMMER 40K', desc: 'Имперская бронза и золото' },
  { id: 'city', cssClass: 'theme-city', label: 'STORM CITY', desc: 'Светлый городской сланец' }
];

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

export function loadThemePrefs() {
  let theme = 'day';
  let accent = '#3b82f6';
  let iconPack = 'studio_3d';
  try {
    if (typeof localStorage !== 'undefined') {
      const t = String(localStorage.getItem(LS_THEME_KEY) || '').toLowerCase();
      if (STORM_THEMES.some((x) => x.id === t)) theme = t;
      const a = String(localStorage.getItem(LS_ACCENT_KEY) || '').toLowerCase();
      if (STORM_ACCENTS.some((x) => x.hex === a)) accent = a;
      const p = String(localStorage.getItem(LS_ICON_PACK_KEY) || '').toLowerCase();
      if (STORM_ICON_PACKS.some((x) => x.id === p)) iconPack = p;
    }
  } catch {
    // Ignore
  }
  return { theme, accent, iconPack };
}

export function saveThemePrefs({ theme, accent, iconPack }) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (theme && STORM_THEMES.some((x) => x.id === theme)) {
        localStorage.setItem(LS_THEME_KEY, theme);
      }
      if (accent && STORM_ACCENTS.some((x) => x.hex === String(accent).toLowerCase())) {
        localStorage.setItem(LS_ACCENT_KEY, String(accent).toLowerCase());
      }
      if (iconPack && STORM_ICON_PACKS.some((x) => x.id === iconPack)) {
        localStorage.setItem(LS_ICON_PACK_KEY, iconPack);
      }
    }
  } catch {
    // Ignore
  }
}

export function applyThemeToDocument({ theme = 'day', accent = '#3b82f6', iconPack = 'studio_3d' } = {}) {
  const safeTheme = STORM_THEMES.some((x) => x.id === theme) ? theme : 'day';
  const accentObj = STORM_ACCENTS.find((x) => x.hex === String(accent || '').toLowerCase()) || STORM_ACCENTS[2];
  const safePack = setActiveIconPack(iconPack);
  const lightTheme = isLightTheme(safeTheme);
  const colorSchemeValue = lightTheme ? 'only light' : 'only dark';
  const themeColorHex = THEME_META_COLORS[safeTheme] || '#1A6FB5';

  if (typeof document === 'undefined') return;
  const body = document.body;
  const root = document.documentElement;
  if (body) {
    for (const t of STORM_THEMES) {
      body.classList.remove(t.cssClass);
    }
    const activeMeta = STORM_THEMES.find((x) => x.id === safeTheme) || STORM_THEMES[0];
    body.classList.add(activeMeta.cssClass);
    body.setAttribute('data-theme', safeTheme);
    body.setAttribute('data-accent', accentObj.id);
    body.setAttribute('data-icon-pack', safePack);
    if (body.style) {
      body.style.colorScheme = colorSchemeValue;
    }
  }
  if (root) {
    root.setAttribute('data-theme', safeTheme);
    root.setAttribute('data-accent', accentObj.id);
    root.setAttribute('data-icon-pack', safePack);
    if (root.style) {
      root.style.colorScheme = colorSchemeValue;
      root.style.setProperty('--accent', accentObj.hex);
      root.style.setProperty('--accent-rgb', accentObj.rgb);
      root.style.setProperty('--s-btn-top', accentObj.top);
      root.style.setProperty('--s-btn-bot', accentObj.bot);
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
        <span>Согласие на обработку персональных данных (152-ФЗ: логин, ФИО, геолокация и фотоотчёты)</span>
      </label>
      <button type="button" class="privacy-link-btn" id="open-privacy-login-btn">
        ${svgIcon('info', 14)} Политика конфиденциальности и лицензии
      </button>
    </div>
  `;
}

export function renderThemeOptionsSectionHtml(esc, cur = loadThemePrefs()) {
  return `
    <div class="hyp-settings-section">
      <div class="hv-field-label">Тема оформления (13 тем STORM HYPERION 2026)</div>
      <div class="hyp-option-grid cols-2" data-option-group="theme">
        ${STORM_THEMES.map((t) => `
          <button type="button" class="hyp-option-btn ${cur.theme === t.id ? 'active' : ''}" data-pick-theme="${esc(t.id)}" title="${esc(t.desc)}">
            <span>${esc(t.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Акцентный цвет (13 оттенков)</div>
      <div class="hyp-option-grid cols-3" data-option-group="accent">
        ${STORM_ACCENTS.map((a) => `
          <button type="button" class="hyp-option-btn hv-accent-swatch ${cur.accent === a.hex ? 'active' : ''}" data-pick-accent="${a.hex}" title="${esc(a.name)}" aria-label="${esc(a.name)}">
            <span class="hv-accent-dot" style="background:${a.hex};"></span>
            <span>${esc(a.name)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="hyp-settings-section">
      <div class="hv-field-label">Набор иконок (5 стилей)</div>
      <div class="hyp-option-grid cols-2" data-option-group="icon-pack">
        ${STORM_ICON_PACKS.map((p) => `
          <button type="button" class="hyp-option-btn ${cur.iconPack === p.id ? 'active' : ''}" data-pick-icon-pack="${esc(p.id)}">
            ${svgIcon('palette', 15, '', p.id)}
            <span>${esc(p.label)}</span>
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
        Мобильное рабочее место IntraService Mobile обрабатывает учётные данные сотрудника (логин, ФИО),
        координаты геолокации в момент входа и сохранения отчётов, а также прикрепляемые фото документов
        (АВР, тест-листы, листы конфигурации) исключительно для выполнения сервисных заявок в корпоративной
        системе IntraService.
      </p>
      <div class="hv-field-label">2. Хранение, выгрузка и удаление данных</div>
      <p style="margin:0;font-size:12.5px;line-height:1.45;">
        Локальный кэш заявок и очередь отправки хранятся только в памяти устройства (IndexedDB и sessionStorage)
        и полностью очищаются при выходе из аккаунта. Запрос на выгрузку или удаление данных доступен через
        корпоративный портал или администратора системы.
      </p>
      <div class="hv-field-label">3. Открытые лицензии программного обеспечения</div>
      <ul style="margin:2px 0 0 18px;padding:0;font-size:12px;line-height:1.45;">
        <li><strong>Leaflet</strong> - BSD-2-Clause License</li>
        <li><strong>Tesseract.js</strong> - Apache License 2.0</li>
        <li><strong>ZXing Browser</strong> - MIT License</li>
        <li><strong>OpenStreetMap / Nominatim / Overpass</strong> - ODbL 1.0</li>
        <li><strong>CARTO Basemaps</strong> - CC BY 3.0</li>
      </ul>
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

  return `
    <div class="modal-backdrop">
      <div class="modal-sheet modal-sheet-wide" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
        <div class="modal-head-row">
          <strong id="settings-modal-title" style="font-size:17px;">Настройки</strong>
          <button type="button" class="icon-btn-close" id="close-settings-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
        </div>

        <div class="hyp-option-grid cols-2" role="tablist" aria-label="Разделы настроек" data-option-group="settings-tabs">
          ${sections.map((sec) => `
            <button type="button" role="tab" aria-selected="${activeSection === sec.id ? 'true' : 'false'}"
              class="hyp-option-btn ${activeSection === sec.id ? 'active' : ''}" data-settings-tab="${sec.id}">
              ${svgIcon(sec.icon, 15)}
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
                Мобильное рабочее место инженера и Отдел менеджера на единой дизайн-системе STORM HYPERION 2026 (3.0.0).
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" id="check-sw-update-btn">
                  ${svgIcon('refresh', 15)} ${swUpdateWaiting ? 'Применить доступное обновление' : 'Проверить обновления'}
                </button>
                <button type="button" class="btn btn-outline-neutral btn-sm" id="open-hotkeys-about-btn">
                  ${svgIcon('keyboard', 15)} Горячие клавиши (F1)
                </button>
              </div>
            </div>
          ` : ''}
        </div>

        <div style="display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline-neutral btn-sm" id="open-hotkeys-from-settings-btn">
            ${svgIcon('keyboard', 15)} Горячие клавиши (F1 / ?)
          </button>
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
