const apiBase = window.location.pathname.startsWith('/portal')
  ? `${window.location.origin}/api`
  : `${window.location.origin}/api`;

const state = {
  user: null,
  tab: 'LIVE', // LIVE | GEO_HISTORY | ADMIN_LOGS
  mapStyle: 'osm', // osm | yandex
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
  loginError: ''
};

let liveMap = null;
let liveLayerGroup = null;
let liveTileLayer = null;
let historyMap = null;
let historyLayerGroup = null;
let historyTileLayer = null;
let liveTimer = null;

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function getTileLayer(styleKey) {
  if (!window.L) return null;
  if (styleKey === 'yandex') {
    return window.L.tileLayer('https://core-renderer-tiles.maps.yandex.net/tiles?l=map&v=21.06.10-0&x={x}&y={y}&z={z}&scale=1&lang=ru_RU', {
      maxZoom: 19,
      attribution: 'Yandex Maps'
    });
  }
  return window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: 'OpenStreetMap'
  });
}

async function apiJson(path, opts = {}) {
  const resp = await fetch(`${apiBase}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `HTTP ${resp.status}`);
  }
  return data;
}

let liveMapHasInitialFit = false;

function destroyMaps() {
  if (liveMap) {
    liveMap.remove();
    liveMap = null;
    liveLayerGroup = null;
    liveTileLayer = null;
    liveMapHasInitialFit = false;
  }
  if (historyMap) {
    historyMap.remove();
    historyMap = null;
    historyLayerGroup = null;
    historyTileLayer = null;
  }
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
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = setInterval(async () => {
    if (!state.user || state.tab !== 'LIVE') return;
    try {
      await loadLiveSnapshot();
      renderLiveMarkers();
      const listEl = document.getElementById('live-engineers-slot');
      if (listEl) listEl.innerHTML = renderLiveEngineersListHtml();
      bindLiveEngineerCardClicks();
    } catch {}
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

function getPortalFilteredEngineers() {
  const scope = getPortalScope();
  const selSet = getPortalSelectedSet();
  const q = String(state.liveSearch || '').trim().toLowerCase();
  return (state.liveSnapshot || []).filter((e) => {
    const canon = String(e.login || '').toLowerCase();
    if (scope === 'MINE' && state.managerPrefs?.filterConfigured && !selSet.has(canon)) return false;
    if (scope === 'MINE' && !state.managerPrefs?.filterConfigured && selSet.size > 0 && !selSet.has(canon)) return false;
    if (scope === 'HIDDEN' && selSet.has(canon)) return false;
    if (!q) return true;
    return `${e.fio || ''} ${e.login || ''} ${e.department || ''} ${e.lastAddress || ''}`.toLowerCase().includes(q);
  });
}

async function loadGeoHistory() {
  const isMineOnly = getPortalScope() !== 'ALL';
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
  const isMineOnly = scopedOnly && getPortalScope() !== 'ALL';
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
    : '<div style="color:var(--muted);">Активных заявок в снимке нет.</div>';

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

function render() {
  destroyMaps();
  const root = document.getElementById('portal-app');
  if (!root) return;

  if (!state.user) {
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

  const isAdmin = state.user.role === 'admin';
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
        <button type="button" class="btn btn-outline" id="portal-logout-btn">Выйти</button>
      </div>
    </header>

    <main class="main-wrap">
      ${state.tab === 'LIVE' ? `
        <div class="live-grid">
          <section class="panel">
            <div class="map-toolbar">
              <strong>Инженеры (${getPortalFilteredEngineers().length})</strong>
              <div style="display:flex;gap:6px;">
                ${state.directoryMeta?.canSyncDirectory ? `<button type="button" class="btn btn-outline" id="sync-dir-btn">Из Интры</button>` : ''}
                <button type="button" class="btn btn-outline" id="refresh-live-btn">Обновить</button>
              </div>
            </div>
            <div style="display:flex;gap:6px;padding:0 12px 8px;">
              <button type="button" class="btn ${getPortalScope() === 'MINE' ? 'btn-primary' : 'btn-outline'}" style="flex:1;padding:6px;font-size:12px;" data-portal-scope="MINE">Мои (${state.liveSnapshot.filter((e) => getPortalSelectedSet().has(String(e.login || '').toLowerCase())).length})</button>
              <button type="button" class="btn ${getPortalScope() === 'HIDDEN' ? 'btn-primary' : 'btn-outline'}" style="flex:1;padding:6px;font-size:12px;" data-portal-scope="HIDDEN">Скрытые (${state.liveSnapshot.filter((e) => !getPortalSelectedSet().has(String(e.login || '').toLowerCase())).length})</button>
              <button type="button" class="btn ${getPortalScope() === 'ALL' ? 'btn-primary' : 'btn-outline'}" style="flex:1;padding:6px;font-size:12px;" data-portal-scope="ALL">Все (${state.liveSnapshot.length})</button>
            </div>
            <div style="padding:0 12px 10px;">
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
            <div class="filter-item" style="max-width:210px;">
              <label class="field-label">Группа</label>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn ${getPortalScope() !== 'ALL' ? 'btn-primary' : ''}" data-geo-portal-scope="MINE">Мои (${getPortalSelectedSet().size})</button>
                <button type="button" class="btn ${getPortalScope() === 'ALL' ? 'btn-primary' : ''}" data-geo-portal-scope="ALL">Все (${state.engineers.length})</button>
              </div>
            </div>
            <div class="filter-item">
              <label class="field-label">Инженер (логин / ФИО)</label>
              <select class="select" id="geo-eng-select">${renderEngineerOptions(state.geoFilterLogin, true)}</select>
            </div>
            <div class="filter-item">
              <label class="field-label">Поиск по ФИО / логину / адресу</label>
              <input class="input" id="geo-search-input" value="${esc(state.geoFilterSearch)}" placeholder="Например: Петухов или m.petukhov">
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

          ${state.geoHistory.length > 0 ? `
            <div class="playback-row">
              <strong>Просмотр маршрута по времени:</strong>
              <input type="range" id="geo-time-slider" min="0" max="${state.geoHistory.length - 1}" value="${state.geoPlayIndex}" style="flex:1;min-width:180px;">
              <span id="geo-play-label" class="pill pill-online"></span>
            </div>
          ` : ''}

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
              <tbody>
                ${state.geoHistory.length === 0 ? `<tr><td colspan="7" style="color:var(--muted);text-align:center;">${getPortalScope() !== 'ALL' && getPortalSelectedSet().size === 0 ? 'В списке «Мои» нет инженеров. Добавьте их на вкладке «Карта» или выберите «Все».' : 'Нет записей геолокации за выбранный фильтр.'}</td></tr>` : ''}
                ${state.geoHistory.map((g) => `
                  <tr>
                    <td><strong>${esc(g.createdText)}</strong></td>
                    <td>${esc(g.login)}</td>
                    <td>${esc(g.fio)}</td>
                    <td>${esc(g.eventType)}${g.ticketId ? ` (#${g.ticketId})` : ''}</td>
                    <td>${Number(g.lat).toFixed(5)}, ${Number(g.lon).toFixed(5)}</td>
                    <td>${g.accuracy != null ? `${Math.round(g.accuracy)} м` : '-'}</td>
                    <td>${esc(g.address || '-')}</td>
                  </tr>
                `).join('')}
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
  `;

  bindPortalEvents();
  if (state.tab === 'LIVE') initLiveMap();
  if (state.tab === 'GEO_HISTORY') initHistoryMap();
}

function bindLiveEngineerCardClicks() {
  document.querySelectorAll('[data-eng-login]').forEach((card) => {
    card.addEventListener('click', () => {
      state.selectedEngineerLogin = card.dataset.engLogin;
      document.querySelectorAll('[data-eng-login]').forEach((c) => {
        c.classList.toggle('selected', c.dataset.engLogin === state.selectedEngineerLogin);
      });
      const detailSlot = document.getElementById('selected-eng-slot');
      if (detailSlot) {
        detailSlot.innerHTML = renderSelectedEngineerDetailHtml();
        document.querySelectorAll('[data-portal-add]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const login = btn.dataset.portalAdd;
      await apiJson('/manager/preferences', {
        method: 'POST',
        body: JSON.stringify({ filterConfigured: true, addLogins: [login] })
      }).catch(() => {});
      await loadLiveSnapshot().catch(() => {});
      render();
    });
  });
  document.querySelectorAll('[data-portal-hide]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const login = btn.dataset.portalHide;
      await apiJson('/manager/preferences', {
        method: 'POST',
        body: JSON.stringify({ filterConfigured: true, removeLogins: [login] })
      }).catch(() => {});
      await loadLiveSnapshot().catch(() => {});
      render();
    });
  });
  bindDetailHistoryButton();
      }
      const eng = state.liveSnapshot.find((e) => e.login === state.selectedEngineerLogin);
      if (eng && eng.lastLat != null && eng.lastLon != null && liveMap) {
        liveMap.setView([eng.lastLat, eng.lastLon], 14, { animate: true });
      }
    });
  });
  document.querySelectorAll('[data-portal-add]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const login = btn.dataset.portalAdd;
      await apiJson('/manager/preferences', {
        method: 'POST',
        body: JSON.stringify({ filterConfigured: true, addLogins: [login] })
      }).catch(() => {});
      await loadLiveSnapshot().catch(() => {});
      render();
    });
  });
  document.querySelectorAll('[data-portal-hide]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const login = btn.dataset.portalHide;
      await apiJson('/manager/preferences', {
        method: 'POST',
        body: JSON.stringify({ filterConfigured: true, removeLogins: [login] })
      }).catch(() => {});
      await loadLiveSnapshot().catch(() => {});
      render();
    });
  });
  bindDetailHistoryButton();
}

function bindDetailHistoryButton() {
  document.getElementById('open-eng-history-btn')?.addEventListener('click', async (ev) => {
    state.geoFilterLogin = ev.currentTarget.dataset.login || '';
    state.tab = 'GEO_HISTORY';
    await loadGeoHistory().catch(() => {});
    render();
  });
}

function bindPortalEvents() {
  document.getElementById('portal-logout-btn')?.addEventListener('click', async () => {
    await apiJson('/auth/logout', { method: 'POST' }).catch(() => {});
    state.user = null;
    render();
  });

  document.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.tab = btn.dataset.ptab;
      if (state.tab === 'LIVE') await loadLiveSnapshot().catch(() => {});
      if (state.tab === 'GEO_HISTORY') await loadGeoHistory().catch(() => {});
      if (state.tab === 'ADMIN_LOGS') await loadAdminLogs().catch(() => {});
      render();
    });
  });

  document.getElementById('refresh-live-btn')?.addEventListener('click', async () => {
    await loadLiveSnapshot().catch(() => {});
    render();
  });

  document.getElementById('sync-dir-btn')?.addEventListener('click', async () => {
    await apiJson('/manager/sync-directory', { method: 'POST', body: '{}' }).catch(() => {});
    await loadLiveSnapshot().catch(() => {});
    render();
  });

  document.querySelectorAll('[data-portal-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.teamScope = btn.dataset.portalScope;
      render();
    });
  });

  document.getElementById('portal-live-search')?.addEventListener('input', (ev) => {
    state.liveSearch = ev.target.value;
    const listEl = document.getElementById('live-engineers-slot');
    if (listEl) listEl.innerHTML = renderLiveEngineersListHtml();
    bindLiveEngineerCardClicks();
    renderLiveMarkers();
  });

  document.getElementById('map-style-select')?.addEventListener('change', (ev) => {
    state.mapStyle = ev.target.value;
    if (state.tab === 'LIVE') initLiveMap();
    if (state.tab === 'GEO_HISTORY') initHistoryMap();
  });

  bindLiveEngineerCardClicks();

  document.querySelectorAll('[data-geo-portal-scope]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.teamScope = btn.dataset.geoPortalScope;
      await loadGeoHistory().catch(() => {});
      render();
    });
  });

  document.getElementById('geo-apply-btn')?.addEventListener('click', async () => {
    state.geoFilterLogin = document.getElementById('geo-eng-select')?.value || '';
    state.geoFilterSearch = document.getElementById('geo-search-input')?.value || '';
    state.geoFilterDate = document.getElementById('geo-date-input')?.value || '';
    await loadGeoHistory().catch(() => {});
    render();
  });

  document.getElementById('log-apply-btn')?.addEventListener('click', async () => {
    state.logFilterLogin = document.getElementById('log-eng-select')?.value || '';
    state.logFilterSearch = document.getElementById('log-search-input')?.value || '';
    state.logFilterLevel = document.getElementById('log-level-select')?.value || '';
    state.logFilterDate = document.getElementById('log-date-input')?.value || '';
    await loadAdminLogs().catch(() => {});
    render();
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

function initLiveMap() {
  const el = document.getElementById('live-map');
  if (!el || !window.L) return;
  if (!liveMap) {
    liveMap = window.L.map(el).setView([55.7558, 37.6173], 10);
    liveLayerGroup = window.L.layerGroup().addTo(liveMap);
  }
  if (liveTileLayer) liveMap.removeLayer(liveTileLayer);
  liveTileLayer = getTileLayer(state.mapStyle);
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

function renderLiveMarkers() {
  if (!liveMap || !liveLayerGroup || !window.L) return;
  liveLayerGroup.clearLayers();
  const bounds = [];
  for (const eng of getPortalFilteredEngineers()) {
    if (!hasValidCoords(eng.lastLat, eng.lastLon)) continue;
    const icon = window.L.divIcon({
      className: '',
      html: `<div class="eng-marker-pin"><span class="eng-marker-dot ${eng.isOnline ? 'online' : ''}"></span><span>${esc(eng.fio || eng.login)}</span></div>`,
      iconSize: [140, 28],
      iconAnchor: [70, 14]
    });
    const marker = window.L.marker([eng.lastLat, eng.lastLon], { icon });
    marker.bindPopup(`
      <strong>${esc(eng.fio || eng.login)}</strong> (${esc(eng.login)})<br>
      GPS: ${esc(eng.lastGeoText || '-')}<br>
      В работе: ${eng.inWorkCount}${eng.overdueCount ? `, просрочено: ${eng.overdueCount}` : ''}<br>
      ${esc(eng.lastAddress || '')}
    `);
    marker.on('click', () => {
      state.selectedEngineerLogin = eng.login;
      const detailSlot = document.getElementById('selected-eng-slot');
      if (detailSlot) {
        detailSlot.innerHTML = renderSelectedEngineerDetailHtml();
        document.querySelectorAll('[data-portal-add]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const login = btn.dataset.portalAdd;
      await apiJson('/manager/preferences', {
        method: 'POST',
        body: JSON.stringify({ filterConfigured: true, addLogins: [login] })
      }).catch(() => {});
      await loadLiveSnapshot().catch(() => {});
      render();
    });
  });
  document.querySelectorAll('[data-portal-hide]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const login = btn.dataset.portalHide;
      await apiJson('/manager/preferences', {
        method: 'POST',
        body: JSON.stringify({ filterConfigured: true, removeLogins: [login] })
      }).catch(() => {});
      await loadLiveSnapshot().catch(() => {});
      render();
    });
  });
  bindDetailHistoryButton();
      }
    });
    marker.addTo(liveLayerGroup);
    bounds.push([eng.lastLat, eng.lastLon]);
  }
  if (bounds.length > 0 && !liveMapHasInitialFit) {
    liveMapHasInitialFit = true;
    liveMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  }
}

function initHistoryMap() {
  const el = document.getElementById('history-map');
  if (!el || !window.L) return;
  if (!historyMap) {
    historyMap = window.L.map(el).setView([55.7558, 37.6173], 10);
    historyLayerGroup = window.L.layerGroup().addTo(historyMap);
  }
  if (historyTileLayer) historyMap.removeLayer(historyTileLayer);
  historyTileLayer = getTileLayer(state.mapStyle);
  if (historyTileLayer) historyTileLayer.addTo(historyMap);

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
      className: '',
      html: `<div class="geo-point-pin">${idx + 1}</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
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
