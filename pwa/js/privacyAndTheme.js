import { svgIcon } from './icons.js';

const LS_THEME_KEY = 'intra_pwa_hv_theme_v1';
const LS_ACCENT_KEY = 'intra_pwa_hv_accent_v1';
const LS_PRIVACY_ACCEPTED = 'intra_pwa_privacy_accepted_v1';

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
  { hex: '#8b5cf6', name: 'Violet', rgb: '139, 92, 246', top: '#7c3aed', bot: '#6d28d9' },
  { hex: '#06b6d4', name: 'Cyan', rgb: '6, 182, 212', top: '#0e7490', bot: '#155e75' },
  { hex: '#3b82f6', name: 'Blue', rgb: '59, 130, 246', top: '#2563eb', bot: '#1d4ed8' },
  { hex: '#6366f1', name: 'Indigo', rgb: '99, 102, 241', top: '#4f46e5', bot: '#4338ca' },
  { hex: '#14b8a6', name: 'Teal', rgb: '20, 184, 166', top: '#0f766e', bot: '#115e59' },
  { hex: '#10b981', name: 'Emerald', rgb: '16, 185, 129', top: '#047857', bot: '#065f46' },
  { hex: '#84cc16', name: 'Lime', rgb: '132, 204, 22', top: '#4d7c0f', bot: '#3f6212' },
  { hex: '#f59e0b', name: 'Amber', rgb: '245, 158, 11', top: '#b45309', bot: '#92400e' },
  { hex: '#f97316', name: 'Orange', rgb: '249, 115, 22', top: '#c2410c', bot: '#9a3412' },
  { hex: '#ef4444', name: 'Crimson', rgb: '239, 68, 68', top: '#dc2626', bot: '#b91c1c' },
  { hex: '#f43f5e', name: 'Rose', rgb: '244, 63, 94', top: '#e11d48', bot: '#be123c' },
  { hex: '#ec4899', name: 'Pink', rgb: '236, 72, 153', top: '#db2777', bot: '#be185d' },
  { hex: '#e2e8f0', name: 'Platinum', rgb: '226, 232, 240', top: '#475569', bot: '#334155' }
];

export function loadThemePrefs() {
  let theme = 'day';
  let accent = '#3b82f6';
  try {
    if (typeof localStorage !== 'undefined') {
      const t = String(localStorage.getItem(LS_THEME_KEY) || '').toLowerCase();
      if (STORM_THEMES.some((x) => x.id === t)) theme = t;
      const a = String(localStorage.getItem(LS_ACCENT_KEY) || '').toLowerCase();
      if (STORM_ACCENTS.some((x) => x.hex === a)) accent = a;
    }
  } catch {
    // Ignore
  }
  return { theme, accent };
}

export function saveThemePrefs({ theme, accent }) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (theme && STORM_THEMES.some((x) => x.id === theme)) {
        localStorage.setItem(LS_THEME_KEY, theme);
      }
      if (accent && STORM_ACCENTS.some((x) => x.hex === accent.toLowerCase())) {
        localStorage.setItem(LS_ACCENT_KEY, accent.toLowerCase());
      }
    }
  } catch {
    // Ignore
  }
}

export function applyThemeToDocument({ theme = 'day', accent = '#3b82f6' } = {}) {
  if (typeof document === 'undefined') return;
  const safeTheme = STORM_THEMES.some((x) => x.id === theme) ? theme : 'day';
  const accentObj = STORM_ACCENTS.find((x) => x.hex === String(accent || '').toLowerCase()) || STORM_ACCENTS[2];

  const body = document.body;
  const root = document.documentElement;
  if (body) {
    for (const t of STORM_THEMES) {
      body.classList.remove(t.cssClass);
    }
    const activeMeta = STORM_THEMES.find((x) => x.id === safeTheme) || STORM_THEMES[0];
    body.classList.add(activeMeta.cssClass);
    body.setAttribute('data-theme', safeTheme);
  }
  if (root) {
    root.setAttribute('data-theme', safeTheme);
    root.style.setProperty('--accent', accentObj.hex);
    root.style.setProperty('--accent-rgb', accentObj.rgb);
    root.style.setProperty('--s-btn-top', accentObj.top);
    root.style.setProperty('--s-btn-bot', accentObj.bot);
    if (!['day', 'dream', 'elements', 'city'].includes(safeTheme)) {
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
        <span>Согласие на обработку ПДн (152-ФЗ: логин, ФИО, геолокация и фотоотчёты)</span>
      </label>
      <button type="button" class="privacy-link-btn" id="open-privacy-login-btn">
        ${svgIcon('info', 14)} Политика ПДн и лицензии OSS
      </button>
    </div>
  `;
}

export function renderPrivacyModalHtml(esc) {
  return `
    <div class="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="privacy-modal-title">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong id="privacy-modal-title" style="font-size:17px;">Политика ПДн и лицензии OSS</strong>
          <button type="button" id="close-privacy-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
        </div>
        <div class="privacy-scroll-body">
          <div class="hv-field-label" style="margin-bottom:4px;">1. Обработка персональных данных (152-ФЗ)</div>
          <p>
            Мобильное рабочее место IntraService Mobile обрабатывает учётные данные сотрудника (логин, ФИО),
            координаты геолокации в момент входа и сохранения отчётов, а также прикрепляемые фото документов
            (АВР, тест-листы, листы конфигурации) исключительно для выполнения сервисных заявок в корпоративной
            системе IntraService.
          </p>
          <div class="hv-field-label" style="margin-bottom:4px;">2. Хранение, экспорт и удаление данных</div>
          <p>
            Локальный кэш заявок и очередь отправки хранятся только в памяти устройства (IndexedDB / sessionStorage)
            и полностью очищаются при выходе из аккаунта. Журнал телеметрии на корпоративном сервере хранится
            в соответствии с регламентом ИБ; запрос на выгрузку или удаление данных доступен через корпоративный API
            (<code>/api/privacy/export</code>, <code>DELETE /api/privacy/data</code>) или администратора портала.
          </p>
          <div class="hv-field-label" style="margin-bottom:4px;">3. Открытые лицензии (OSS)</div>
          <ul style="margin:4px 0 0 18px;padding:0;line-height:1.45;">
            <li><strong>Leaflet</strong> - BSD-2-Clause License</li>
            <li><strong>Tesseract.js</strong> - Apache License 2.0</li>
            <li><strong>@zxing/browser</strong> - MIT License</li>
            <li><strong>OpenStreetMap / Nominatim / Overpass</strong> - ODbL 1.0</li>
            <li><strong>CARTO Basemaps</strong> - CC BY 3.0</li>
          </ul>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-primary btn-sm" id="accept-privacy-modal-btn">Понятно</button>
        </div>
      </div>
    </div>
  `;
}

export function renderThemeSettingsModalHtml(esc) {
  const cur = loadThemePrefs();
  return `
    <div class="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="theme-modal-title">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong id="theme-modal-title" style="font-size:17px;">Оформление (STORM HYPER VELVET)</strong>
          <button type="button" id="close-theme-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <label class="hv-field-label" for="hv-theme-select">Тема оформления</label>
          <select id="hv-theme-select" class="hv-select">
            ${STORM_THEMES.map((t) => `
              <option value="${esc(t.id)}" ${cur.theme === t.id ? 'selected' : ''}>${esc(t.label)} - ${esc(t.desc)}</option>
            `).join('')}
          </select>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <span class="hv-field-label">Акцентный цвет</span>
          <div class="hv-accent-grid">
            ${STORM_ACCENTS.map((a) => `
              <button type="button" class="hv-accent-swatch ${cur.accent === a.hex ? 'active' : ''}" data-pick-accent="${a.hex}" title="${esc(a.name)}" aria-label="${esc(a.name)}">
                <span class="hv-accent-dot" style="background:${a.hex};"></span>
                <span>${esc(a.name)}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-primary btn-sm" id="close-theme-done-btn">Готово</button>
        </div>
      </div>
    </div>
  `;
}
