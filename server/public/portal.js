const apiBase = `${window.location.origin}/api`;
const THEME_STORAGE_KEY = 'intra_portal_theme';

function loadSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {}
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {}
}

const state = {
  user: null,
  tab: 'LIVE', // LIVE | GEO_HISTORY | ADMIN_LOGS
  mapStyle: 'osm', // osm | yandex
  theme: loadSavedTheme(),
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
  showPrivacyModal: false,
  privacyStatus: ''
};

applyTheme(state.theme);

let liveMap = null;
let liveLayerGroup = null;
let liveTileLayer = null;
let liveMapStyle = null;
let liveFallbackUsed = false;
let liveMapHasInitialFit = false;
let liveMarkersByLogin = new Map();

let historyMap = null;
let historyLayerGroup = null;
let historyTileLayer = null;
let historyMapStyle = null;
let historyFallbackUsed = false;

let liveTimer = null;

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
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
      <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px;" id="dismiss-banner-btn">Закрыть</button>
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
    throw new Error(data.error || 'HTTP 401');
  }
  if (!resp.ok) {
    throw new Error(data.error || `HTTP ${resp.status}`);
  }
  return data;
}

function destroyLiveMap() {
  if (liveMap) {
    liveMap.remove();
    liveMap = null;
    liveLayerGroup = null;
    liveTileLayer = null;
    liveMapStyle = null;
    liveFallbackUsed = false;
    liveMapHasInitialFit = false;
    liveMarkersByLogin.clear();
  }
}

function destroyHistoryMap() {
  if (historyMap) {
    historyMap.remove();
    historyMap = null;
    historyLayerGroup = null;
    historyTileLayer = null;
    historyMapStyle = null;
    historyFallbackUsed = false;
  }
}

function destroyMaps() {
  destroyLiveMap();
  destroyHistoryMap();
}

async function bootstrap() {
  try {
    const me = await apiJson('/auth/me');
    state.user = me.user;
    await loadLiveSnapshot();
    startLivePolling();
  } catch {
    state.user = null;
  }
  render();
}

function startLivePolling() {
  stopLivePolling();
  liveTimer = setInterval(async () => {
    if (!state.user || state.tab !== 'LIVE') return;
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
    // Match Android / iOS / PWA behavior: MINE shows ALL until filterConfigured is true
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

function renderLiveEngineersListHtml() {
  const list = getPortalFilteredEngineers();
  const selSet = getPortalSelectedSet();
  if (list.length === 0) {
    return '<div style="color:var(--muted);padding:16px;text-align:center;">Нет инженеров по выбранному фильтру.</div>';
  }
  return list.map((e) => {
    const sel = e.login === state.selectedEngineerLogin;
    const canon = String(e.login || '').toLowerCase();
    const isMine = selSet.has(canon);
    const isOnline = Boolean(e.online ?? e.isOnline);
    return `
      <div class="eng-card ${sel ? 'selected' : ''}" data-eng-login="${esc(e.login)}" role="button" tabindex="0">
        <div class="eng-row">
          <div>
            <div class="eng-name">${esc(e.fio || e.login)}</div>
            <div class="eng-login">${esc(e.login)}${e.department ? ` - ${esc(e.department)}` : (e.platform ? ` - ${esc(e.platform)}` : '')}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            <span class="pill ${isOnline ? 'pill-online' : 'pill-offline'}">${isOnline ? 'Онлайн' : 'Офлайн'}</span>
            ${!isMine
              ? `<button type="button" class="btn btn-outline" style="padding:2px 8px;font-size:11px;" data-portal-add="${esc(canon)}">+ Добавить</button>`
              : `<button type="button" class="btn btn-outline" style="padding:2px 8px;font-size:11px;" data-portal-hide="${esc(canon)}">Скрыть</button>`}
          </div>
        </div>
        <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;">
          <span class="pill pill-offline">В работе: ${e.inWorkCount}</span>
          ${e.overdueCount > 0 ? `<span class="pill pill-danger">Просрочено: ${e.overdueCount}</span>` : ''}
          ${e.lastGeoText ? `<span class="pill pill-online">GPS: ${esc(e.lastGeoText)}</span>` : '<span class="pill pill-warn">Нет GPS</span>'}
        </div>
        ${e.lastAddress ? `<div style="margin-top:6px;font-size:12px;color:var(--muted);">${esc(e.lastAddress)}</div>` : ''}
      </div>
    `;
  }).join('');
}

function renderSelectedEngineerDetailHtml() {
  const eng = state.liveSnapshot.find((e) => e.login === state.selectedEngineerLogin);
  if (!eng) return '';
  const ticketsHtml = (eng.tickets || []).length > 0
    ? eng.tickets.map((t) => `
        <div class="ticket-mini">
          <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:4px;">
            <strong>#${t.id}</strong>
            <span class="pill ${t.isOverdue ? 'pill-danger' : 'pill-offline'}">${esc(t.statusName || t.bucket)}</span>
          </div>
          <div style="font-weight:600;margin-bottom:4px;">${esc(t.name)}</div>
          <div style="font-size:12px;color:var(--muted);">${esc(t.deadlineText || 'Без срока')} ${t.serviceName ? `- ${esc(t.serviceName)}` : ''}</div>
        </div>
      `).join('')
    : (eng.ticketsStripped && eng.isHidden
        ? '<div style="color:var(--muted);">Добавьте инженера в «Мои», чтобы видеть список заявок.</div>'
        : '<div style="color:var(--muted);">Активных заявок в снимке нет.</div>');

  return `
    <div style="margin-top:14px;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <strong style="font-size:16px;">${esc(eng.fio || eng.login)}</strong>
          <span style="color:var(--muted);margin-left:8px;">(${esc(eng.login)})</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          ${eng.lastGeoText ? `<span class="pill pill-online">Обновлено: ${esc(eng.lastGeoText)}</span>` : ''}
          <button type="button" class="btn btn-outline" id="open-eng-history-btn" data-login="${esc(eng.login)}">
            История перемещений
          </button>
        </div>
      </div>
      ${eng.lastAddress ? `<div style="margin-top:6px;color:var(--muted);">Адрес: ${esc(eng.lastAddress)}</div>` : ''}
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

  const counts = getLiveScopeCounts();
  const headerCount = document.getElementById('live-total-count');
  if (headerCount) headerCount.textContent = `Инженеры (${counts.filteredCount})`;

  const scope = getPortalScope();
  document.querySelectorAll('[data-portal-scope]').forEach((btn) => {
    const s = btn.dataset.portalScope;
    const isActive = scope === s;
    btn.classList.toggle('btn-primary', isActive);
    btn.classList.toggle('btn-outline', !isActive);
    if (s === 'MINE') btn.textContent = `Мои (${counts.mineCount})`;
    if (s === 'HIDDEN') btn.textContent = `Скрытые (${counts.hiddenCount})`;
    if (s === 'ALL') btn.textContent = `Все (${counts.allCount})`;
  });
}

function renderPrivacyModalHtml() {
  if (!state.showPrivacyModal) return '';
  return `
    <div class="modal-backdrop" id="privacy-modal-backdrop" role="dialog" aria-modal="true" aria-label="Конфиденциальность и лицензии">
      <div class="modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
          <h2 style="margin:0;font-size:18px;">Конфиденциальность, данные и OSS-лицензии</h2>
          <button type="button" class="btn btn-outline" id="close-privacy-btn">Закрыть</button>
        </div>
        <p style="margin:0 0 10px;color:var(--muted);line-height:1.45;">
          Портал хранит диагностические события (срок хранения 90 дней) и историю координат (срок хранения 180 дней) для оперативной координации выездных инженеров. Секреты авторизации автоматически исключаются из журналов.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <button type="button" class="btn btn-primary" id="privacy-export-btn">Выгрузить мои данные (JSON)</button>
          <button type="button" class="btn btn-danger" id="privacy-delete-btn">Удалить мои телеметрические данные</button>
        </div>
        ${state.privacyStatus ? `<div class="toast-banner success" style="margin-bottom:12px;">${esc(state.privacyStatus)}</div>` : ''}
        <div style="border-top:1px solid var(--border);padding-top:10px;font-size:12px;color:var(--muted);line-height:1.45;">
          <strong>Используемое ПО с открытым исходным кодом:</strong>
          <ul style="margin:6px 0 0;padding-left:18px;">
            <li>Leaflet - BSD 2-Clause License</li>
            <li>Карты OpenStreetMap - ODbL, CARTO, Яндекс Карты</li>
            <li>Node.js Runtime - MIT License</li>
          </ul>
        </div>
      </div>
    </div>
  `;
}

function renderGeoHistoryRowsHtml() {
  const isMine = isMineScopeConfiguredAndActive();
  if (state.geoHistory.length === 0) {
    return `<tr><td colspan="7" style="color:var(--muted);text-align:center;">${isMine && getPortalSelectedSet().size === 0 ? 'В списке «Мои» нет инженеров. Добавьте их на вкладке «Карта» или выберите «Все».' : 'Нет записей геолокации за выбранный фильтр.'}</td></tr>`;
  }
  return state.geoHistory.map((g) => `
    <tr>
      <td><strong>${esc(g.createdText)}</strong></td>
      <td>${esc(g.login)}</td>
      <td>${esc(g.fio)}</td>
      <td>${esc(g.eventType)}${g.ticketId ? ` (#${g.ticketId})` : ''}</td>
      <td>${Number(g.lat).toFixed(5)}, ${Number(g.lon).toFixed(5)}</td>
      <td>${g.accuracy != null ? `${Math.round(g.accuracy)} м` : '-'}</td>
      <td>${esc(g.address || '-')}</td>
    </tr>
  `).join('');
}

function render() {
  if (state.tab !== 'LIVE') destroyLiveMap();
  if (state.tab !== 'GEO_HISTORY') destroyHistoryMap();

  const root = document.getElementById('portal-app');
  if (!root) return;

  if (!state.user) {
    destroyMaps();
    root.innerHTML = `
      <div class="login-shell">
        <form class="login-card" id="portal-login-form">
          <h1 class="login-title">IntraService Portal</h1>
          <p class="login-sub">Вход для менеджеров и администратора</p>
          <label class="field-label" for="p-user">Логин</label>
          <input class="input" id="p-user" type="text" autocomplete="username" required>
          <label class="field-label" for="p-pass">Пароль</label>
          <input class="input" id="p-pass" type="password" autocomplete="current-password" required>
          ${state.loginError ? `<div class="err-banner">${esc(state.loginError)}</div>` : ''}
          <button type="submit" class="btn btn-primary" style="width:100%;margin-top:16px;padding:11px;">Войти</button>
        </form>
      </div>
    `;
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

  // If current tab's map is already alive in DOM, keep container intact on partial updates;
  // full render only recreates shell when switching tabs or login state.
  destroyMaps();

  const isAdmin = state.user.role === 'admin';
  const counts = getLiveScopeCounts();
  const scope = getPortalScope();

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-brand">
        <div>
          <div class="topbar-title">IntraService Portal</div>
          <div class="topbar-sub">Мониторинг инженеров, карта и история геопозиций</div>
        </div>
      </div>

      <nav class="nav-tabs">
        <button type="button" class="nav-tab ${state.tab === 'LIVE' ? 'active' : ''}" data-ptab="LIVE">Карта онлайн</button>
        <button type="button" class="nav-tab ${state.tab === 'GEO_HISTORY' ? 'active' : ''}" data-ptab="GEO_HISTORY">История геолокации</button>
        ${isAdmin ? `<button type="button" class="nav-tab ${state.tab === 'ADMIN_LOGS' ? 'active' : ''}" data-ptab="ADMIN_LOGS">Скрытые логи (Админ)</button>` : ''}
      </nav>

      <div class="topbar-user">
        <span>${esc(state.user.displayName)} (${isAdmin ? 'Администратор' : 'Менеджер'})</span>
        <button type="button" class="btn btn-outline" id="theme-toggle-btn">${state.theme === 'dark' ? 'Светлая тема' : 'Темная тема'}</button>
        <button type="button" class="btn btn-outline" id="portal-logout-btn">Выйти</button>
      </div>
    </header>

    <main class="main-wrap">
      <div id="portal-banner-slot"></div>

      ${state.tab === 'LIVE' ? `
        <div class="live-grid">
          <section class="panel">
            <div class="map-toolbar">
              <strong id="live-total-count">Инженеры (${counts.filteredCount})</strong>
              <div style="display:flex;gap:6px;">
                ${state.directoryMeta?.canSyncDirectory ? `<button type="button" class="btn btn-outline" id="sync-dir-btn" ${state.syncingDirectory ? 'disabled' : ''}>${state.syncingDirectory ? 'Синхронизация...' : 'Из Интры'}</button>` : ''}
                <button type="button" class="btn btn-outline" id="refresh-live-btn">Обновить</button>
              </div>
            </div>
            <div style="display:flex;gap:6px;padding:0 0 8px;">
              <button type="button" class="btn ${scope === 'MINE' ? 'btn-primary' : 'btn-outline'}" style="flex:1;padding:6px;font-size:12px;" data-portal-scope="MINE">Мои (${counts.mineCount})</button>
              <button type="button" class="btn ${scope === 'HIDDEN' ? 'btn-primary' : 'btn-outline'}" style="flex:1;padding:6px;font-size:12px;" data-portal-scope="HIDDEN">Скрытые (${counts.hiddenCount})</button>
              <button type="button" class="btn ${scope === 'ALL' ? 'btn-primary' : 'btn-outline'}" style="flex:1;padding:6px;font-size:12px;" data-portal-scope="ALL">Все (${counts.allCount})</button>
            </div>
            <div style="padding:0 0 10px;">
              <input class="input" id="portal-live-search" placeholder="Поиск по ФИО, логину, отделу..." value="${esc(state.liveSearch)}">
            </div>
            <div class="engineer-list" id="live-engineers-slot">${renderLiveEngineersListHtml()}</div>
          </section>

          <section class="panel">
            <div class="map-toolbar">
              <strong>Карта выездных инженеров (стиль Яндекс Go)</strong>
              <div style="display:flex;gap:8px;align-items:center;">
                <select class="select" id="map-style-select" style="width:auto;">
                  <option value="osm" ${state.mapStyle === 'osm' ? 'selected' : ''}>OpenStreetMap</option>
                  <option value="yandex" ${state.mapStyle === 'yandex' ? 'selected' : ''}>Яндекс Карты</option>
                </select>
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
            <div class="filter-item" style="max-width:220px;">
              <label class="field-label">Группа</label>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn ${scope !== 'ALL' ? 'btn-primary' : 'btn-outline'}" data-geo-portal-scope="MINE">Мои (${counts.mineCount})</button>
                <button type="button" class="btn ${scope === 'ALL' ? 'btn-primary' : 'btn-outline'}" data-geo-portal-scope="ALL">Все (${counts.allCount})</button>
              </div>
            </div>
            <div class="filter-item">
              <label class="field-label">Инженер (логин / ФИО)</label>
              <select class="select" id="geo-eng-select">${renderEngineerOptions(state.geoFilterLogin, true)}</select>
            </div>
            <div class="filter-item">
              <label class="field-label">Поиск по ФИО / логину / адресу</label>
              <input class="input" id="geo-search-input" value="${esc(state.geoFilterSearch)}" placeholder="Например: Иванов или i.ivanov">
            </div>
            <div class="filter-item" style="max-width:190px;">
              <label class="field-label">Дата</label>
              <input class="input" id="geo-date-input" type="date" value="${esc(state.geoFilterDate)}">
            </div>
            <button type="button" class="btn btn-primary" id="geo-apply-btn">Показать</button>
            <select class="select" id="map-style-select" style="width:auto;">
              <option value="osm" ${state.mapStyle === 'osm' ? 'selected' : ''}>OpenStreetMap</option>
              <option value="yandex" ${state.mapStyle === 'yandex' ? 'selected' : ''}>Яндекс Карты</option>
            </select>
          </div>

          <div id="history-map" class="map-box" style="height:400px;"></div>

          <div id="geo-playback-slot">
            ${state.geoHistory.length > 0 ? `
              <div class="playback-row">
                <strong>Просмотр маршрута по времени:</strong>
                <input type="range" id="geo-time-slider" min="0" max="${state.geoHistory.length - 1}" value="${state.geoPlayIndex}" style="flex:1;min-width:180px;">
                <span id="geo-play-label" class="pill pill-online"></span>
              </div>
            ` : ''}
          </div>

          <div class="data-table-wrap">
            <table class="data-table">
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
              <label class="field-label">Пользователь (логин / ФИО)</label>
              <select class="select" id="log-eng-select">${renderEngineerOptions(state.logFilterLogin)}</select>
            </div>
            <div class="filter-item">
              <label class="field-label">Поиск по тексту / ошибке / ФИО</label>
              <input class="input" id="log-search-input" value="${esc(state.logFilterSearch)}" placeholder="CORS, TLS, login, ФИО...">
            </div>
            <div class="filter-item" style="max-width:160px;">
              <label class="field-label">Уровень</label>
              <select class="select" id="log-level-select">
                <option value="">Все</option>
                <option value="info" ${state.logFilterLevel === 'info' ? 'selected' : ''}>info</option>
                <option value="warn" ${state.logFilterLevel === 'warn' ? 'selected' : ''}>warn</option>
                <option value="error" ${state.logFilterLevel === 'error' ? 'selected' : ''}>error</option>
              </select>
            </div>
            <div class="filter-item" style="max-width:190px;">
              <label class="field-label">Дата</label>
              <input class="input" id="log-date-input" type="date" value="${esc(state.logFilterDate)}">
            </div>
            <button type="button" class="btn btn-primary" id="log-apply-btn">Применить</button>
            <button type="button" class="btn btn-outline" id="log-csv-btn">Экспорт CSV (Excel)</button>
          </div>

          <div class="data-table-wrap">
            <table class="data-table">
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
                ${state.logs.length === 0 ? '<tr><td colspan="7" style="color:var(--muted);text-align:center;">Логов по выбранному фильтру пока нет.</td></tr>' : ''}
                ${state.logs.map((l) => `
                  <tr>
                    <td><strong>${esc(l.createdText)}</strong></td>
                    <td><span class="pill ${l.level === 'error' ? 'pill-danger' : (l.level === 'warn' ? 'pill-warn' : 'pill-offline')}">${esc(l.level)}</span></td>
                    <td>${esc(l.eventType)}</td>
                    <td>${esc(l.login)}</td>
                    <td>${esc(l.fio)}</td>
                    <td>${esc(l.platform)} ${esc(l.appVersion)}</td>
                    <td>
                      <div>${esc(l.message)}</div>
                      ${l.detailsJson ? `<details style="margin-top:4px;"><summary style="cursor:pointer;color:var(--brand);font-size:12px;">Детали JSON</summary><pre style="margin:6px 0 0;font-size:11px;white-space:pre-wrap;word-break:break-all;">${esc(l.detailsJson)}</pre></details>` : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      ` : ''}
    </main>

    <footer class="portal-footer">
      <span>IntraService Mobile Portal - LantaService</span>
      <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px;" id="open-privacy-btn">Конфиденциальность и лицензии OSS</button>
    </footer>
    <div id="privacy-modal-slot">${renderPrivacyModalHtml()}</div>
  `;

  renderBannerSlot();
  bindPortalEvents();
  if (state.tab === 'LIVE') initLiveMap();
  if (state.tab === 'GEO_HISTORY') initHistoryMap();
}

function selectEngineerInLive(login) {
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
  const eng = state.liveSnapshot.find((e) => e.login === state.selectedEngineerLogin);
  if (eng && hasValidCoords(eng.lastLat, eng.lastLon) && liveMap) {
    liveMap.setView([eng.lastLat, eng.lastLon], 14, { animate: true });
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

function bindPrivacyModalEvents() {
  const slot = document.getElementById('privacy-modal-slot');
  if (!slot) return;
  slot.innerHTML = renderPrivacyModalHtml();
  if (!state.showPrivacyModal) return;

  document.getElementById('close-privacy-btn')?.addEventListener('click', () => {
    state.showPrivacyModal = false;
    state.privacyStatus = '';
    bindPrivacyModalEvents();
  });
  document.getElementById('privacy-modal-backdrop')?.addEventListener('click', (ev) => {
    if (ev.target.id === 'privacy-modal-backdrop') {
      state.showPrivacyModal = false;
      state.privacyStatus = '';
      bindPrivacyModalEvents();
    }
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
      bindPrivacyModalEvents();
    } catch (err) {
      showBanner(`Ошибка экспорта данных: ${err?.message || 'ошибка'}`, 'error');
    }
  });
  document.getElementById('privacy-delete-btn')?.addEventListener('click', async () => {
    if (!window.confirm('Удалить вашу историю координат, диагностические логи и кэш заявок?')) return;
    try {
      const res = await apiJson('/privacy/data', { method: 'DELETE', body: JSON.stringify({ scrubProfile: false }) });
      state.privacyStatus = `Удалено записей: гео=${res.geoDeleted || 0}, логи=${res.logsDeleted || 0}, заявки=${res.ticketsDeleted || 0}.`;
      bindPrivacyModalEvents();
    } catch (err) {
      showBanner(`Ошибка удаления данных: ${err?.message || 'ошибка'}`, 'error');
    }
  });
}

function bindPortalEvents() {
  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(state.theme);
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) btn.textContent = state.theme === 'dark' ? 'Светлая тема' : 'Темная тема';
  });

  document.getElementById('open-privacy-btn')?.addEventListener('click', () => {
    state.showPrivacyModal = true;
    state.privacyStatus = '';
    bindPrivacyModalEvents();
  });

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
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Синхронизация...';
    }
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
      if (curBtn) {
        curBtn.disabled = false;
        curBtn.textContent = 'Из Интры';
      }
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

  document.getElementById('map-style-select')?.addEventListener('change', (ev) => {
    state.mapStyle = ev.target.value;
    if (state.tab === 'LIVE') initLiveMap();
    if (state.tab === 'GEO_HISTORY') initHistoryMap();
  });

  bindLiveEngineerCardClicks();
  bindDetailHistoryButton();

  document.querySelectorAll('[data-geo-portal-scope]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.teamScope = btn.dataset.geoPortalScope;
      document.querySelectorAll('[data-geo-portal-scope]').forEach((b) => {
        const isActive = (state.teamScope !== 'ALL' && b.dataset.geoPortalScope === 'MINE') ||
          (state.teamScope === 'ALL' && b.dataset.geoPortalScope === 'ALL');
        b.classList.toggle('btn-primary', isActive);
        b.classList.toggle('btn-outline', !isActive);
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

function initLiveMap() {
  const el = document.getElementById('live-map');
  if (!el || !window.L) return;
  const style = state.mapStyle === 'yandex' ? 'yandex' : 'osm';
  const useYandexCrs = style === 'yandex' && !liveFallbackUsed;

  const needsProjectionRebuild = liveMap && (
    (liveMapStyle === 'yandex' && !liveFallbackUsed) !== useYandexCrs ||
    liveMapStyle !== style
  );
  if (needsProjectionRebuild) {
    const prevCenter = liveMap.getCenter();
    const prevZoom = liveMap.getZoom();
    liveMap.remove();
    liveMap = null;
    liveLayerGroup = null;
    liveTileLayer = null;
    liveMarkersByLogin.clear();
    liveMap = window.L.map(el, {
      crs: useYandexCrs ? window.L.CRS.EPSG3395 : window.L.CRS.EPSG3857,
      attributionControl: true
    }).setView(prevCenter || [55.7558, 37.6173], prevZoom || 10);
    if (liveMap.attributionControl) liveMap.attributionControl.setPrefix(false);
    liveLayerGroup = window.L.layerGroup().addTo(liveMap);
  } else if (!liveMap) {
    liveMap = window.L.map(el, {
      crs: useYandexCrs ? window.L.CRS.EPSG3395 : window.L.CRS.EPSG3857,
      attributionControl: true
    }).setView([55.7558, 37.6173], 10);
    if (liveMap.attributionControl) liveMap.attributionControl.setPrefix(false);
    liveLayerGroup = window.L.layerGroup().addTo(liveMap);
  }

  if (liveTileLayer) liveMap.removeLayer(liveTileLayer);
  liveMapStyle = style;
  liveTileLayer = createTileLayerWithFallback(style, liveFallbackUsed, () => {
    liveFallbackUsed = true;
    initLiveMap();
  });
  if (liveTileLayer) liveTileLayer.addTo(liveMap);
  renderLiveMarkers();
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

function makeLivePopupHtml(eng) {
  return `
    <strong>${esc(eng.fio || eng.login)}</strong> (${esc(eng.login)})<br>
    GPS: ${esc(eng.lastGeoText || '-')}<br>
    В работе: ${eng.inWorkCount}${eng.overdueCount ? `, просрочено: ${eng.overdueCount}` : ''}<br>
    ${esc(eng.lastAddress || '')}
  `;
}

function renderLiveMarkers() {
  if (!liveMap || !liveLayerGroup || !window.L) return;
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

    const existing = liveMarkersByLogin.get(key);
    if (existing) {
      existing.setLatLng(latLng);
      existing.setIcon(makeLiveMarkerIcon(eng, isSel));
      existing.setPopupContent(makeLivePopupHtml(eng));
    } else {
      const marker = window.L.marker(latLng, { icon: makeLiveMarkerIcon(eng, isSel) });
      marker.bindPopup(makeLivePopupHtml(eng));
      marker.on('click', () => {
        state.selectedEngineerLogin = eng.login;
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
      });
      marker.addTo(liveLayerGroup);
      liveMarkersByLogin.set(key, marker);
    }
  }

  for (const [key, marker] of liveMarkersByLogin.entries()) {
    if (!nextLogins.has(key)) {
      liveLayerGroup.removeLayer(marker);
      liveMarkersByLogin.delete(key);
    }
  }

  if (bounds.length > 0 && !liveMapHasInitialFit) {
    liveMapHasInitialFit = true;
    liveMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  }
}

function updateHistoryDomAndMap() {
  const tbody = document.getElementById('geo-history-tbody');
  if (tbody) tbody.innerHTML = renderGeoHistoryRowsHtml();

  const pbSlot = document.getElementById('geo-playback-slot');
  if (pbSlot) {
    pbSlot.innerHTML = state.geoHistory.length > 0 ? `
      <div class="playback-row">
        <strong>Просмотр маршрута по времени:</strong>
        <input type="range" id="geo-time-slider" min="0" max="${state.geoHistory.length - 1}" value="${state.geoPlayIndex}" style="flex:1;min-width:180px;">
        <span id="geo-play-label" class="pill pill-online"></span>
      </div>
    ` : '';
  }

  renderHistoryLayers();
}

function initHistoryMap() {
  const el = document.getElementById('history-map');
  if (!el || !window.L) return;
  const style = state.mapStyle === 'yandex' ? 'yandex' : 'osm';
  const useYandexCrs = style === 'yandex' && !historyFallbackUsed;

  const needsProjectionRebuild = historyMap && (
    (historyMapStyle === 'yandex' && !historyFallbackUsed) !== useYandexCrs ||
    historyMapStyle !== style
  );
  if (needsProjectionRebuild) {
    const prevCenter = historyMap.getCenter();
    const prevZoom = historyMap.getZoom();
    historyMap.remove();
    historyMap = null;
    historyLayerGroup = null;
    historyTileLayer = null;
    historyMap = window.L.map(el, {
      crs: useYandexCrs ? window.L.CRS.EPSG3395 : window.L.CRS.EPSG3857,
      attributionControl: true
    }).setView(prevCenter || [55.7558, 37.6173], prevZoom || 10);
    if (historyMap.attributionControl) historyMap.attributionControl.setPrefix(false);
    historyLayerGroup = window.L.layerGroup().addTo(historyMap);
  } else if (!historyMap) {
    historyMap = window.L.map(el, {
      crs: useYandexCrs ? window.L.CRS.EPSG3395 : window.L.CRS.EPSG3857,
      attributionControl: true
    }).setView([55.7558, 37.6173], 10);
    if (historyMap.attributionControl) historyMap.attributionControl.setPrefix(false);
    historyLayerGroup = window.L.layerGroup().addTo(historyMap);
  }

  if (historyTileLayer) historyMap.removeLayer(historyTileLayer);
  historyMapStyle = style;
  historyTileLayer = createTileLayerWithFallback(style, historyFallbackUsed, () => {
    historyFallbackUsed = true;
    initHistoryMap();
  });
  if (historyTileLayer) historyTileLayer.addTo(historyMap);
  renderHistoryLayers();
}

function renderHistoryLayers() {
  if (!historyMap || !historyLayerGroup || !window.L) return;
  historyLayerGroup.clearLayers();
  const ordered = [...state.geoHistory].reverse().filter((g) => hasValidCoords(g.lat, g.lon));
  const latLngs = ordered.map((g) => [Number(g.lat), Number(g.lon)]);
  const byLogin = new Map();
  for (const g of ordered) {
    const key = String(g.login || '_');
    if (!byLogin.has(key)) byLogin.set(key, []);
    byLogin.get(key).push([Number(g.lat), Number(g.lon)]);
  }
  const palette = ['#1A6FB5', '#0D9488', '#7C3AED', '#EA580C'];
  let cIdx = 0;
  for (const seg of byLogin.values()) {
    if (seg.length > 1) {
      window.L.polyline(seg, { color: palette[cIdx % palette.length], weight: 4, opacity: 0.8 }).addTo(historyLayerGroup);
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
    marker.addTo(historyLayerGroup);
  });
  if (latLngs.length > 0) {
    historyMap.fitBounds(latLngs, { padding: [35, 35], maxZoom: 15 });
  }

  const slider = document.getElementById('geo-time-slider');
  const label = document.getElementById('geo-play-label');
  const updatePlayback = (idxVal) => {
    const item = ordered[idxVal];
    if (!item || !label) return;
    label.textContent = `${item.createdText} - ${item.fio || item.login} (${item.address || item.eventType})`;
    if (historyMap) historyMap.panTo([item.lat, item.lon], { animate: true });
  };
  if (slider) {
    slider.addEventListener('input', () => updatePlayback(Number(slider.value)));
    updatePlayback(Number(slider.value));
  }
}

bootstrap();
