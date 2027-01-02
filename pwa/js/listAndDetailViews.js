import {
  APP_VERSION,
  PHOTO_DOC_TYPES,
  REPAIRED_STATUS_NAME,
  SERVER_HOST_DISPLAY,
  esc,
  resolvePortalBaseUrl
} from './constants.js';

export { esc };
import { isAdminRole, isManagerRole } from './manager-portal.js';
import {
  PhotoDocumentTypeLock,
  TaskSaveValidator,
  WarehouseSelectorLogic,
  computeUnifiedTicketBucketsAndSearch,
  extractExpectedSerialFromTicket,
  formatCountSpaced,
  groupThousands,
  hasIncompletePartRows,
  isPartRowComplete,
  isPartRowIncomplete,
  isPartRowQuantityPositive,
  isSafeIntermediateHopStatus,
  prioritizeStatusTransitions,
  priorityDotClass,
  statusPillVariant,
  visibleTabsForUser
} from './formatters.js';
import { renderPrivacyLoginDisclosureHtml } from './privacyAndTheme.js';
import {
  headerWaveRibbonSvg,
  loginWaveRibbonSvg,
  svgIcon
} from './icons.js';

export function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true;
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

export function formatKb(bytes) {
  return `${Math.max(1, Math.round((bytes || 0) / 1024))} КБ`;
}

export function initialsOf(name) {
  const parts = String(name || 'И').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'И').toUpperCase();
}

export function getNotifPermState() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission || 'default';
}

export function getFilteredTicketsForState(state, session) {
  return computeUnifiedTicketBucketsAndSearch({
    buckets: state.buckets,
    selectedTab: state.selectedTab,
    searchQuery: state.searchQuery,
    searchScopedToTab: state.searchScopedToTab,
    isManager: isManagerRole(session)
  });
}

export function renderLoginHtml(state) {
  const showInstallHint = !isStandaloneMode() && isIosDevice();
  const hasPortalServer = Boolean(resolvePortalBaseUrl());
  const geoBlocked = state.locationStatus !== 'READY';
  const disableLoginBtn = state.loginLoading || (geoBlocked && !hasPortalServer);
  const bannerTitle = state.locationStatus === 'DENIED'
    ? 'Геолокация в браузере запрещена'
    : 'Требуется доступ к геолокации';
  const bannerBtn = state.locationStatus === 'DENIED' ? 'Разрешить геолокацию' : 'Включить геолокацию';

  return `
    <div class="wave-bg">
      ${loginWaveRibbonSvg()}
      <div class="login-wrap">
        <div class="login-hero">
          <img src="./icons/logo-mark.png" alt="IntraService Mobile" class="login-hero-logo">
          <div class="storm-brand-row login-brand-row">
            <h1 class="login-hero-title storm-brand-title">IntraService Mobile</h1>
            <span class="storm-version-badge" id="login-version-pill" data-app-version="${esc(APP_VERSION)}" role="button" tabindex="0" title="Версия ${esc(APP_VERSION)}">${esc(APP_VERSION)}</span>
          </div>
          <span class="pill-frosted">Мобильное рабочее место инженера</span>
        </div>

        <form class="login-card" id="login-form">
          <div class="card-header-row">
            <div class="card-title" style="font-size:20px;font-weight:700;">Авторизация</div>
          </div>

          <div class="m3-field">
            <label class="m3-label" for="login-input">Логин или E-mail</label>
            <div class="m3-input-row">
              <span class="m3-ico">${svgIcon('person', 19)}</span>
              <input id="login-input" type="text" autocomplete="username" autocapitalize="none"
                value="${esc(state.loginInput)}">
            </div>
          </div>

          <div class="m3-field" style="margin-bottom:10px;">
            <label class="m3-label" for="password-input">Пароль</label>
            <div class="m3-input-row">
              <span class="m3-ico">${svgIcon('lock', 19)}</span>
              <input id="password-input" type="${state.showPassword ? 'text' : 'password'}" autocomplete="current-password"
                value="${esc(state.passwordInput)}">
              <button type="button" id="toggle-pw-btn" style="color:var(--text-secondary);padding:6px;" title="Показать пароль" aria-label="Показать или скрыть пароль">
                ${svgIcon(state.showPassword ? 'eyeOff' : 'eye', 19)}
              </button>
            </div>
          </div>

          <div class="hyp-switch-card toggle-row">
            <label class="hv-field-label" for="remember-me-chk" style="cursor:pointer;">Запомнить меня</label>
            <input type="checkbox" class="hv-switch-input" id="remember-me-chk" role="switch" aria-checked="${state.rememberMe ? 'true' : 'false'}" ${state.rememberMe ? 'checked' : ''}>
          </div>

          ${renderPrivacyLoginDisclosureHtml()}

          ${state.forcedLogoutMessage ? `
            <div class="banner banner-error" style="margin-bottom:10px;">
              <div style="display:flex;align-items:flex-start;gap:8px;">
                <span style="color:var(--red);margin-top:1px;">${svgIcon('errorOutline', 18)}</span>
                <span style="font-weight:600;">${esc(state.forcedLogoutMessage)}</span>
              </div>
            </div>
          ` : ''}

          ${geoBlocked ? `
            <div class="banner banner-warn" style="margin-bottom:10px;">
              <div style="display:flex;align-items:center;gap:8px;color:var(--text-primary);">
                <span style="color:var(--amber);">${svgIcon('locationOff', 18)}</span>
                <strong>${esc(bannerTitle)}</strong>
              </div>
              <span style="color:var(--text-secondary);">${hasPortalServer
                ? 'Для выездных инженеров требуется геолокация. Менеджеры могут войти без включения GPS.'
                : 'Авторизация заблокирована до подтверждения геолокации. Предоставьте доступ к местоположению, чтобы войти в приложение.'}</span>
              <button type="button" class="btn btn-outline-amber btn-sm btn-full" id="grant-geo-btn">
                ${svgIcon('myLocation', 16)} ${esc(bannerBtn)}
              </button>
            </div>
          ` : ''}

          ${state.loginError ? `
            <div class="banner banner-error" style="margin-bottom:10px;">
              <div style="display:flex;align-items:flex-start;gap:8px;">
                <span style="color:var(--red);margin-top:1px;">${svgIcon('errorOutline', 18)}</span>
                <span style="font-weight:500;">${esc(state.loginError)}</span>
              </div>
              ${state.loginDiagnostic ? `
                <div style="font-family:monospace;font-size:11px;opacity:0.85;word-break:break-all;background:rgba(15,23,42,0.05);padding:6px 8px;border-radius:6px;">
                  ${esc(state.loginDiagnostic)}
                </div>
              ` : ''}
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${state.loginVpnHint ? `
                  <button type="button" class="btn btn-outline-red btn-sm btn-full" id="copy-vpn-host-login">
                    ${svgIcon('copy', 15)} Скопировать ${esc(SERVER_HOST_DISPLAY)} для VPN
                  </button>
                ` : ''}
                ${state.loginDiagnostic ? `
                  <button type="button" class="btn btn-outline-red btn-sm btn-full" id="copy-diag-login">
                    ${svgIcon('copy', 15)} Скопировать диагностику
                  </button>
                ` : ''}
              </div>
            </div>
          ` : ''}

          <button type="submit" class="btn btn-primary btn-lg btn-full" id="login-submit-btn"
            ${disableLoginBtn ? 'disabled' : ''}>
            ${state.loginLoading ? `${svgIcon('refresh', 18, 'spin-ico')} Подключение...` : 'Войти'}
          </button>
        </form>

        ${showInstallHint ? `
          <div class="install-ios-banner">
            <strong>Установка на iPhone как приложение:</strong><br>
            Нажмите в Safari кнопку <strong>«Поделиться»</strong> -> <strong>«На экран "Домой"»</strong>. Будет работать как нативное приложение без слётов каждые 7 дней.
          </div>
        ` : ''}

        <div class="footer-pills">
          <span class="pill-frosted login-footer-pill">${svgIcon('https', 14)}<span>${esc(SERVER_HOST_DISPLAY)}</span></span>
          <button type="button" class="pill-frosted login-footer-pill" id="open-settings-login-btn" title="Настройки" aria-label="Настройки">${svgIcon('settings', 14)}<span>Настройки</span></button>
        </div>
      </div>
    </div>
  `;
}

export function renderSearchScopeHtml(state, activeTabMeta, selectedTabMatchCount, totalSearchMatches) {
  if (!state.searchQuery.trim()) return '';
  return `
    <div class="search-scope-bar">
      <span>${state.searchScopedToTab
        ? `Раздел «${esc(activeTabMeta.label)}»: найдено ${selectedTabMatchCount}`
        : `Поиск по всем разделам: найдено ${totalSearchMatches}`}</span>
      ${state.searchScopedToTab && totalSearchMatches > selectedTabMatchCount ? `
        <button type="button" class="search-scope-btn" id="search-show-all-btn">Показать все (${totalSearchMatches})</button>
      ` : ''}
    </div>
  `;
}

export function renderListCardsHtml(state, visible) {
  if (state.listLoading && visible.length === 0) {
    return Array.from({ length: 5 }, () => `
      <div class="shimmer-card">
        <div style="display:flex;justify-content:space-between;">
          <div class="shimmer-line" style="width:28%;"></div>
          <div class="shimmer-line" style="width:26%;"></div>
        </div>
        <div class="shimmer-line" style="width:82%;height:18px;"></div>
        <div class="shimmer-line" style="width:60%;"></div>
      </div>
    `).join('');
  }
  if (visible.length === 0) {
    return `
      <div class="card" style="text-align:center;padding:34px 20px;display:flex;flex-direction:column;align-items:center;gap:10px;">
        <div style="width:58px;height:58px;border-radius:6px;border:1px solid var(--subtle-border);background:var(--sky-tint);color:var(--brand-primary);display:flex;align-items:center;justify-content:center;">
          ${svgIcon('completed', 30)}
        </div>
        <div style="font-size:17px;font-weight:700;color:var(--text-primary);">Заявок не найдено</div>
        <div style="font-size:13px;color:var(--text-secondary);">В выбранной вкладке нет активных заявок</div>
        <button type="button" class="btn btn-primary btn-sm" id="empty-refresh-btn">${svgIcon('refresh', 16)} Обновить</button>
      </div>
    `;
  }
  return visible.map((t) => {
    const queued = state.outboxByTaskId.get(t.id);
    const isCurRepaired = String(t.statusName || '').toLowerCase().includes('починил');
    const pillVar = statusPillVariant(t.statusName, t.isOverdue && !isCurRepaired);
    return `
      <button type="button" class="ticket-card ${t.isOverdue ? 'overdue' : ''}" data-task-id="${t.id}">
        <div class="ticket-top-row">
          <div class="ticket-id-group">
            <span class="ticket-id">#${t.id}</span>
            ${t.priorityName ? `
              <span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-secondary);font-weight:600;">
                <span class="priority-dot ${priorityDotClass(t.priorityName)}"></span>
                ${esc(t.priorityName)}
              </span>
            ` : ''}
          </div>
          <span class="pill pill-${pillVar}">${esc(t.statusName)}</span>
        </div>

        <div class="ticket-title">${esc(t.name)}</div>
        ${t.descriptionPreview ? `<div class="ticket-desc">${esc(t.descriptionPreview)}</div>` : ''}

        <div class="ticket-meta-row">
          <div>
            ${t.serviceName ? `<div style="color:var(--brand-steel);font-weight:600;">${esc(t.serviceName)}</div>` : ''}
            ${t.creatorName ? `<div style="color:var(--text-tertiary);">Заявитель: ${esc(t.creatorName)}</div>` : ''}
          </div>
          <div class="badges-row">
            ${t.attachmentCount > 0 ? `<span class="pill pill-neutral" style="padding:3px 7px;">${svgIcon('paperclip', 13)} ${t.attachmentCount}</span>` : ''}
            ${queued ? `<span class="pill pill-amber" style="padding:3px 7px;">${svgIcon('cloudUpload', 13)} В очереди: ${esc(queued.recordedAtText)}</span>` : ''}
            ${t.hasHadRepairedStatus && !isCurRepaired ? `<span class="pill pill-emerald" style="padding:3px 7px;">${svgIcon('checkCircle', 13)} ${REPAIRED_STATUS_NAME}</span>` : ''}
          </div>
        </div>

        <div class="ticket-meta-row" style="border-top:1px solid var(--subtle-border);padding-top:6px;">
          <span style="display:inline-flex;align-items:center;gap:4px;color:${t.isOverdue ? 'var(--red)' : 'var(--text-tertiary)'};font-weight:${t.isOverdue ? '700' : '500'};">
            ${svgIcon('schedule', 13)}
            ${t.deadlineText ? (t.isOverdue ? `Просрочено (${esc(t.deadlineText)})` : `Срок: ${esc(t.deadlineText)}`) : 'Без срока'}
          </span>
          <span style="color:var(--text-tertiary);">${esc(t.changedText)}</span>
        </div>
      </button>
    `;
  }).join('');
}

export function renderGeoRecoveryBannerHtml(state) {
  if (state.locationStatus === 'READY') return '';
  const denied = state.locationStatus === 'DENIED';
  return `
    <div class="banner banner-warn">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="display:inline-flex;align-items:center;gap:7px;">
          <span style="color:var(--amber);">${svgIcon('locationOff', 18)}</span>
          <span>${denied
            ? 'Доступ к GPS отключён. Просмотр кэша доступен, для отчёта включите геолокацию.'
            : 'Ожидание подтверждения GPS. Можно просматривать заявки, либо обновите геолокацию.'}</span>
        </span>
        <button type="button" class="btn btn-outline-amber btn-sm" id="recover-geo-btn">
          ${svgIcon('myLocation', 14)} Включить GPS
        </button>
      </div>
    </div>
  `;
}

export const LIST_TAB_DISPLAY_META = {
  IN_WORK: { label: 'В работе', icon: 'work' },
  COMPLETED: { label: 'Выполнено', icon: 'completed' },
  REQUIRES_DOCUMENT: { label: 'Документы', icon: 'pending' },
  OBSERVER: { label: 'Наблюдатель', icon: 'observer' },
  CLOSED: { label: 'Закрытые', icon: 'archive' },
  REJECTED: { label: 'Отклонена', icon: 'overdue' }
};

function resolveListTabMeta(t) {
  const mapped = LIST_TAB_DISPLAY_META[t?.key];
  return {
    key: t?.key || 'IN_WORK',
    tone: t?.tone || 'blue',
    label: mapped?.label || t?.label || '',
    icon: mapped?.icon || t?.icon || 'work'
  };
}

export function renderListBannersHtml(state, isManager = false) {
  return `
    ${isManager ? '' : renderGeoRecoveryBannerHtml(state)}
    ${state.notificationPermission !== 'granted' && state.notificationPermission !== 'unsupported' && !state.inAppAlertsEnabled ? `
      <div class="notif-perm-bar">
        <span style="display:inline-flex;align-items:center;gap:7px;">
          <span style="color:var(--amber);display:inline-flex;">${svgIcon('notificationsOff', 18)}</span>
          <span>${state.notificationPermission === 'denied' ? 'Уведомления заблокированы в браузере' : 'Уведомления о заявках и сроках отключены'}</span>
        </span>
        <button type="button" class="notif-perm-btn" id="enable-notif-btn">Включить</button>
      </div>
    ` : ''}
    ${state.outboxCount > 0 ? `
      <div class="banner banner-warn">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span style="display:inline-flex;align-items:center;gap:7px;">
            <span style="color:var(--amber);">${svgIcon('cloudUpload', 18)}</span>
            <strong>Ожидают отправки в Интру: ${state.outboxCount}</strong>
          </span>
          <button type="button" class="btn btn-sm" style="color:var(--amber);font-weight:700;padding:4px 8px;" id="sync-outbox-btn" ${state.isSyncingOutbox ? 'disabled' : ''}>
            ${state.isSyncingOutbox ? 'Отправка...' : 'Отправить'}
          </button>
        </div>
      </div>
    ` : ''}
    ${state.listError ? `
      <div class="banner banner-error">
        <div style="display:flex;align-items:flex-start;gap:8px;">
          <span>${svgIcon('errorOutline', 18)}</span>
          <span>${esc(state.listError)}</span>
        </div>
        ${state.listDiagnostic ? `
          <div style="font-family:monospace;font-size:11px;opacity:0.85;word-break:break-all;background:rgba(15,23,42,0.05);padding:6px 8px;border-radius:6px;">
            ${esc(state.listDiagnostic)}
          </div>
        ` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-soft-danger btn-sm" id="retry-list-btn">Повторить</button>
          ${state.listVpnHint ? `
            <button type="button" class="btn btn-outline btn-sm" id="copy-vpn-host-list">
              ${svgIcon('copy', 15)} Скопировать ${esc(SERVER_HOST_DISPLAY)}
            </button>
          ` : ''}
          ${state.listDiagnostic ? `
            <button type="button" class="btn btn-outline btn-sm" id="copy-diag-list">
              ${svgIcon('copy', 15)} Скопировать диагностику
            </button>
          ` : ''}
        </div>
      </div>
    ` : ''}
  `;
}

export function patchListUiInPlaceView({
  state,
  session,
  bindListDynamicActions,
  render,
  onClearSearch
}) {
  if (state.screen !== 'LIST') return false;
  const cardsSlot = document.getElementById('list-cards-slot');
  if (!cardsSlot) return false;
  const { tabCounts, totalSearchMatches, selectedTabMatchCount, visibleTickets: visible } = getFilteredTicketsForState(state, session);
  const activeBusy = state.listLoading || state.listRefreshing || state.isSyncingOutbox;
  const visibleTabs = visibleTabsForUser(isManagerRole(session));
  if (!visibleTabs.some((t) => t.key === state.selectedTab)) {
    state.selectedTab = 'IN_WORK';
  }
  const activeTabRaw = visibleTabs.find((t) => t.key === state.selectedTab) || visibleTabs[0];
  const activeTabMeta = resolveListTabMeta(activeTabRaw);

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    const tKey = btn.dataset.tab;
    const tRaw = visibleTabs.find((t) => t.key === tKey);
    const tMeta = resolveListTabMeta(tRaw || { key: tKey, tone: 'blue' });
    const active = state.selectedTab === tKey;
    const formattedCnt = formatCountSpaced(tabCounts[tKey] ?? 0);
    btn.className = `tab-btn tab-icon-btn tone-${tMeta.tone} ${active ? `active-${tMeta.tone}` : ''}`;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('aria-label', `${tMeta.label}: ${formattedCnt}`);
    const cntEl = btn.querySelector('[data-tab-count]');
    if (cntEl) cntEl.textContent = formattedCnt;
  });

  const clearSlot = document.getElementById('clear-search-slot');
  if (clearSlot) {
    const hasQ = Boolean(state.searchQuery);
    const hasBtn = Boolean(clearSlot.querySelector('#clear-search-btn'));
    if (hasQ && !hasBtn) {
      clearSlot.innerHTML = `<button type="button" id="clear-search-btn" style="color:var(--text-secondary);padding:4px;" title="Очистить" aria-label="Очистить поиск">${svgIcon('close', 16)}</button>`;
      document.getElementById('clear-search-btn')?.addEventListener('click', () => {
        onClearSearch();
      });
    } else if (!hasQ && hasBtn) {
      clearSlot.innerHTML = '';
    }
  }

  const scopeSlot = document.getElementById('search-scope-slot');
  if (scopeSlot) {
    scopeSlot.innerHTML = renderSearchScopeHtml(state, activeTabMeta, selectedTabMatchCount, totalSearchMatches);
  }

  const refreshMetaEl = document.getElementById('refresh-meta-status');
  if (refreshMetaEl) {
    refreshMetaEl.textContent = state.listRefreshing ? 'Синхронизация...' : (state.lastUpdatedTime ? `Обновлено: ${state.lastUpdatedTime}` : 'Загрузка...');
  }

  const progressSlot = document.getElementById('list-progress-slot');
  if (progressSlot) {
    progressSlot.innerHTML = activeBusy ? '<div class="progress-line"><div class="progress-line-bar"></div></div>' : '';
  }

  const bannersSlot = document.getElementById('list-banners-slot');
  if (bannersSlot) {
    bannersSlot.innerHTML = renderListBannersHtml(state, isManagerRole(session));
  }

  cardsSlot.innerHTML = renderListCardsHtml(state, visible);
  bindListDynamicActions();
  return true;
}

export function renderListHtml(state, user) {
  const { tabCounts, totalSearchMatches, selectedTabMatchCount, visibleTickets: visible } = getFilteredTicketsForState(state, user);
  const activeBusy = state.listLoading || state.listRefreshing || state.isSyncingOutbox;
  const isMgr = isManagerRole(user);
  const isAdm = isAdminRole(user);
  const roleDisplay = isAdm ? 'Администратор' : (isMgr ? 'Менеджер' : (user.position || 'Инженер'));
  const visibleTabs = visibleTabsForUser(isMgr);
  if (!visibleTabs.some((t) => t.key === state.selectedTab)) state.selectedTab = 'IN_WORK';
  const activeTabMeta = resolveListTabMeta(visibleTabs.find((t) => t.key === state.selectedTab) || visibleTabs[0]);

  return `
    <header class="intra-header list-compact-header">
      ${headerWaveRibbonSvg()}
      <div class="header-row list-header-col">
        <div class="storm-brand-row storm-header-brand">
          <span class="storm-brand-title">IntraService Mobile</span>
          <span class="storm-version-badge" data-app-version="${esc(APP_VERSION)}" title="Версия ${esc(APP_VERSION)}">${esc(APP_VERSION)}</span>
        </div>
        <div class="list-header-top">
          <div class="avatar-circle list-avatar-compact">
            ${esc(initialsOf(user.displayName))}
            <span class="avatar-dot"></span>
          </div>
          <div class="header-title list-fio-full">${esc(user.displayName || user.login)}</div>
        </div>
        <div class="list-header-bottom">
          <div class="list-role-group">
            <span class="list-role-badge">${esc(roleDisplay)}</span>
            ${!isMgr ? `
              <span class="gps-header-pill header-gps-inline ${state.locationStatus === 'READY' ? '' : 'warn'}" title="Статус геолокации">
                ${svgIcon('location', 12)} Геолокация
              </span>
            ` : ''}
          </div>
          <div class="header-actions list-header-actions">
            ${isMgr ? `
              <button type="button" class="hyp-hdr-btn hyp-hdr-switch" id="switch-to-mgr-btn" title="Вернуться в Отдел менеджера">
                ${svgIcon('roleSwitch', 15)} <span>Менеджер</span>
              </button>
            ` : ''}
            <button type="button" class="hyp-hdr-btn icon-only" id="open-settings-list-btn" title="Настройки" aria-label="Настройки">
              ${svgIcon('settings', 16)}
            </button>
            <button type="button" class="hyp-hdr-btn icon-only" id="list-refresh-btn" title="Обновить" aria-label="Обновить">
              ${svgIcon('refresh', 16, state.listRefreshing ? 'spin-ico' : '')}
            </button>
            <button type="button" class="hyp-hdr-btn icon-only" id="logout-btn" title="Выйти" aria-label="Выйти">
              ${svgIcon('logout', 16)}
            </button>
          </div>
        </div>
      </div>
    </header>

    <section class="controls-panel list-controls-compact">
      <div class="controls-inner">
        <div class="list-search-row">
          <div class="input-box" style="flex:1;min-width:0;">
            <span class="input-ico">${svgIcon('search', 16)}</span>
            <input id="search-input" type="text" placeholder="Поиск по заявкам..." value="${esc(state.searchQuery)}">
            <span id="clear-search-slot">${state.searchQuery ? `
              <button type="button" id="clear-search-btn" style="color:var(--text-secondary);padding:4px;" title="Очистить" aria-label="Очистить поиск">
                ${svgIcon('close', 15)}
              </button>
            ` : ''}</span>
          </div>
          <span class="filters-bar-right" id="refresh-meta-status">${state.listRefreshing ? 'Синхронизация...' : (state.lastUpdatedTime ? `${esc(state.lastUpdatedTime)}` : 'Загрузка...')}</span>
        </div>

        <div class="tabs-grid-3 tabs-grid-full" role="tablist" aria-label="Разделы заявок">
          ${visibleTabs.map((tRaw) => {
            const t = resolveListTabMeta(tRaw);
            const active = state.selectedTab === t.key;
            const activeCls = active ? `active-${t.tone}` : '';
            const countText = formatCountSpaced(tabCounts[t.key] ?? 0);
            return `
              <button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" class="tab-btn tab-icon-btn tone-${t.tone} ${activeCls}" data-tab="${t.key}" title="${esc(t.label)}" aria-label="${esc(t.label)}: ${countText}">
                <span class="tab-btn-top">
                  <span class="tab-btn-ico">${svgIcon(t.icon, 15)}</span>
                  <span class="tab-count-val" data-tab-count="${t.key}">${countText}</span>
                </span>
                <span class="tab-btn-label">${esc(t.label)}</span>
              </button>
            `;
          }).join('')}
        </div>

        <div id="search-scope-slot">${renderSearchScopeHtml(state, activeTabMeta, selectedTabMatchCount, totalSearchMatches)}</div>
      </div>
    </section>

    <div id="list-progress-slot">${activeBusy ? '<div class="progress-line"><div class="progress-line-bar"></div></div>' : ''}</div>

    <main class="page-list">
      <div id="list-banners-slot" style="display:flex;flex-direction:column;gap:8px;">${renderListBannersHtml(state, isMgr)}</div>
      <div id="list-cards-slot" style="display:flex;flex-direction:column;gap:10px;">${renderListCardsHtml(state, visible)}</div>
    </main>
  `;
}

export function renderPhotoCategoryBlockHtml({
  docKey,
  d,
  state,
  serverImageThumbCache,
  isSkipTestAndCounter
}) {
  const meta = PHOTO_DOC_TYPES[docKey];
  const isReqEffective = docKey === 'TEST_LIST' && isSkipTestAndCounter() ? false : meta.isRequired;
  const pendingOfType = state.pendingPhotos.filter((p) => p.documentType === docKey);
  const serverOfType = d.attachments.filter((a) => PhotoDocumentTypeLock.detectTypeFromFileName(a.name) === docKey);
  const hasAny = pendingOfType.length > 0 || serverOfType.length > 0;
  const boxClass = hasAny ? 'has-files' : (isReqEffective ? 'missing-required' : '');
  const captureBtnClass = docKey === 'TEST_LIST' ? 'btn-emerald' : 'btn-primary';

  let extrasHtml = '';
  if (docKey === 'AVR') {
    const hasCounter = TaskSaveValidator.isValidCounter(state.counterValue);
    const hasSerial = Boolean(state.serialNumber.trim());
    const serialMismatch = hasSerial && state.serialMatchesTicket === false;
    const serialBannerClass = serialMismatch ? 'error' : (hasSerial ? 'ok' : 'warn');
    const customSn = d.customFieldsMeta?.deviceSerial || '';
    const expectedSn = customSn || extractExpectedSerialFromTicket(d.name, d.description);
    const serialSub = hasSerial
      ? (state.serialMatchesTicket === true
        ? 'Совпадает с заявкой'
        : serialMismatch
          ? (state.serialMatchNote || 'Не совпадает с заявкой')
          : state.serialSourceLabel === 'MANUAL'
            ? 'Указано инженером вручную'
            : state.serialSourceLabel === 'AUTO_TEST_LIST'
              ? 'Распознан на тест-листе'
              : state.serialSourceLabel === 'AUTO_CONFIG_LIST'
                ? 'Распознан на листе конфигурации'
                : state.serialSourceLabel === 'AUTO_AVR'
                  ? 'Автоматически распознан на фото документа'
                  : 'Считан с шильдика / штрихкода')
      : (expectedSn ? `В заявке указан S/N: ${expectedSn}` : 'Определится с тест-листа, ЛК или АВР (либо нажмите для ввода)');

    const hasColorCounter = TaskSaveValidator.isValidCounter(state.colorCounterValue);
    const hasCropPhoto = pendingOfType.length > 0 ||
      state.pendingPhotos.some((p) => p.documentType === 'TEST_LIST' || p.documentType === 'CONFIG_LIST') ||
      Boolean(state.serverOcrCropTarget);
    const counterSourceSub = state.serverOcrRunning
      ? 'Распознавание счётчика и S/N по документам...'
      : state.counterSourceLabel === 'SERVER_FIELD'
        ? 'Загружен из заявки'
        : state.counterSourceLabel === 'AUTO_TEST_LIST'
          ? 'Распознан по тест-листу'
          : state.counterSourceLabel === 'AUTO_CONFIG_LIST'
            ? 'Распознан по листу конфигурации'
            : (state.counterSourceLabel === 'AUTO_AVR' || state.counterSourceLabel === 'AUTO')
              ? 'Распознан по АВР'
              : state.counterSourceLabel === 'CROP'
                ? 'Распознан по выделенной области'
                : 'Указано инженером вручную';
    extrasHtml = `
      <div class="avr-metric-banner ${hasCounter ? 'ok' : 'warn'}" id="avr-counter-banner">
        <div class="avr-metric-top">
          <div class="avr-metric-info" id="avr-counter-info" role="button" tabindex="0">
            <span class="avr-metric-label">${state.showColorCounter ? 'Чёрно-белый счётчик' : 'Счётчик копий'}</span>
            <div class="avr-metric-value">${state.serverOcrRunning && !hasCounter ? 'Поиск...' : (hasCounter ? esc(groupThousands(state.counterValue)) : 'Не указан')}</div>
            <div class="avr-metric-sub">
              ${hasCounter || state.serverOcrRunning
                ? counterSourceSub
                : (state.ocrAttemptedNoCounter
                    ? 'Не распознан по тест-листу, ЛК и АВР - введите вручную'
                    : 'Проверка: Тест-лист -> Лист конфигурации -> АВР (или вручную)')}
            </div>
          </div>
          <div class="avr-metric-actions">
            <button type="button" class="avr-metric-pill-btn" id="avr-counter-edit-btn" style="color:${hasCounter ? 'var(--emerald-deep)' : 'var(--amber)'};">
              ${svgIcon('edit', 14)} ${hasCounter ? 'Изменить' : 'Ввести'}
            </button>
            ${hasCropPhoto ? `<button type="button" class="avr-metric-pill-btn region" id="avr-crop-btn">${svgIcon('crop', 14)} Область</button>` : ''}
          </div>
        </div>
      </div>

      ${state.showColorCounter ? `
        <div class="avr-metric-banner ${hasColorCounter ? 'ok' : ''}" id="avr-color-counter-banner"
          style="${hasColorCounter ? '' : 'border-color:rgba(30,126,200,0.35);'}">
          <div class="avr-metric-top">
            <div class="avr-metric-info" id="avr-color-info" role="button" tabindex="0">
              <span class="avr-metric-label" style="${hasColorCounter ? '' : 'color:var(--brand-primary);'}">Цветной счётчик</span>
              <div class="avr-metric-value" style="${hasColorCounter ? '' : 'color:var(--brand-primary);font-size:17px;'}">${hasColorCounter ? esc(groupThousands(state.colorCounterValue)) : 'Не указан'}</div>
              <div class="avr-metric-sub">
                ${hasColorCounter ? 'Для цветного аппарата' : 'Нажмите для ввода цветного счётчика'}
              </div>
            </div>
            <div class="avr-metric-actions">
              <button type="button" class="avr-metric-pill-btn" id="avr-color-edit-btn" style="color:${hasColorCounter ? 'var(--emerald-deep)' : 'var(--brand-primary)'};">
                ${svgIcon('edit', 14)} ${hasColorCounter ? 'Изменить' : 'Ввести'}
              </button>
              <button type="button" class="avr-metric-pill-btn" id="avr-color-remove-btn" style="background:var(--red-tint);color:var(--red);">
                ${svgIcon('close', 14)} Убрать
              </button>
            </div>
          </div>
        </div>
      ` : `
        <button type="button" class="btn btn-outline btn-sm btn-full" id="add-color-counter-btn">
          + Добавить цветной счётчик
        </button>
      `}

      <div class="avr-metric-banner ${serialBannerClass}" id="avr-serial-banner">
        <div class="avr-metric-top">
          <div class="avr-metric-info" id="avr-serial-info" role="button" tabindex="0">
            <span class="avr-metric-label">Серийный номер (S/N)</span>
            <div class="avr-metric-value">${hasSerial ? esc(state.serialNumber) : 'Не указан'}</div>
            <div class="avr-metric-sub">${esc(serialSub)}</div>
          </div>
          <div class="avr-metric-actions">
            <button type="button" class="avr-metric-pill-btn" id="serial-edit-btn"
              style="color:${serialMismatch ? 'var(--red)' : (hasSerial ? 'var(--emerald-deep)' : 'var(--amber)')};">
              ${svgIcon('edit', 14)} ${hasSerial ? 'Изменить' : 'Ввести'}
            </button>
            <button type="button" class="avr-metric-pill-btn region" id="serial-scan-btn">${svgIcon('qrScanner', 14)} Сканер</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="doc-category-box ${boxClass}">
      <div class="doc-cat-header">
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:15px;">${esc(meta.shortTitle)}</strong>
            ${hasAny
              ? `<span class="pill pill-emerald" style="padding:2px 8px;font-size:11px;">Приложено: ${pendingOfType.length + serverOfType.length}</span>`
              : (isReqEffective
                ? '<span class="pill pill-amber" style="padding:2px 8px;font-size:11px;">Обязательно</span>'
                : '<span class="pill pill-neutral" style="padding:2px 8px;font-size:11px;">Необязательно</span>')}
          </div>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${esc(meta.fullTitle)}</div>
        </div>
        ${d.canAttachFiles ? `
          <button type="button" class="btn ${captureBtnClass} btn-sm" data-capture-type="${docKey}">
            ${svgIcon('camera', 16)} ${esc(meta.captureButtonLabel)}
          </button>
        ` : ''}
      </div>

      ${pendingOfType.length > 0 ? `
        <div class="photo-thumbs-row">
          ${pendingOfType.map((p) => {
            const canChange = PhotoDocumentTypeLock.canChangeType(p.createdAtEpochMs);
            return `
              <div class="photo-thumb-card">
                <div class="photo-thumb-wrap" data-preview-pending="${p.id}">
                  <img src="${esc(p.url)}" alt="${esc(p.nameWithoutExt)}">
                  <span class="thumb-size-badge">${svgIcon('autoFix', 11)} ${formatKb(p.sizeBytes)}</span>
                  <button type="button" class="thumb-del-btn" data-remove-pending="${p.id}" title="Удалить">${svgIcon('close', 13)}</button>
                </div>
                ${canChange
                  ? `<button type="button" class="btn btn-soft btn-sm" style="font-size:11px;min-height:28px;padding:3px 6px;" data-cycle-type="${p.id}">
                       ${svgIcon('swapHoriz', 12)} <span>Сменить (${PhotoDocumentTypeLock.formatRemainingMmSs(p.createdAtEpochMs)})</span>
                     </button>`
                  : `<span class="pill pill-neutral" style="justify-content:center;font-size:11px;">${svgIcon('lock', 11)} Зафиксировано</span>`}
              </div>
            `;
          }).join('')}
        </div>
      ` : (serverOfType.length === 0 ? `
        <div style="font-size:12px;color:var(--text-tertiary);">
          ${isReqEffective
            ? 'Пока нет фото. Необходимо приложить для сохранения заявки.'
            : 'Пока нет фото (прикладывается при необходимости).'}
        </div>
      ` : '')}

      ${serverOfType.length > 0 ? `
        <div class="server-atts-row">
          ${serverOfType.map((a) => {
            const thumb = serverImageThumbCache.get(a.id);
            const hasUrl = thumb && thumb !== 'LOADING' && thumb !== 'ERR';
            return `
              <button type="button" class="server-att-card" data-open-att="${esc(a.id)}">
                <div class="server-att-thumb">
                  ${hasUrl
                    ? `<img src="${esc(thumb)}" alt="${esc(a.name)}" style="width:100%;height:100%;object-fit:cover;">`
                    : svgIcon(a.isImage ? 'gallery' : 'description', 22)}
                </div>
                <span class="server-att-name">${esc(a.name)}</span>
              </button>
            `;
          }).join('')}
        </div>
      ` : ''}

      ${extrasHtml}
    </div>
  `;
}

export function renderDetailBodyHtml({
  d,
  queued,
  state,
  session,
  serverImageThumbCache,
  isSkipTestAndCounter,
  computeHasChanges
}) {
  const isSpvMode = Boolean(state.postponeDeadline);
  const skipTestAndCounter = Boolean(state.noAccess || isSpvMode);
  const incompParts = hasIncompletePartRows(state.partItems);
  const completePartsCount = state.partItems.filter((r) => isPartRowComplete(r)).length;
  const readiness = TaskSaveValidator.evaluate({
    pendingPhotos: state.pendingPhotos,
    existingAttachments: d.attachments,
    counterValue: state.counterValue,
    hasChanges: computeHasChanges(),
    skipTestListAndCounter: skipTestAndCounter,
    requireRepaired: false,
    isRepairedSelected: true,
    hasIncompletePartRows: incompParts
  });
  const otherAtts = d.attachments.filter((a) => !PhotoDocumentTypeLock.detectTypeFromFileName(a.name));
  const geo = state.geoSnapshot;
  const detailPillVar = statusPillVariant(d.statusName, d.isOverdue && !d.isCurrentlyRepaired);
  const cf = d.customFieldsMeta || {};
  const resolvedClient = cf.clientName || '';
  const resolvedAddress = cf.fullAddress || d.addressText || '';
  const resolvedModel = cf.deviceModel || '';
  const resolvedSerial = cf.deviceSerial || '';
  const resolvedWhatToDo = cf.whatToDo || '';
  const resolvedContactName = cf.contactName || '';
  const resolvedContactPhone = cf.contactPhone || '';

  const avrTone = readiness.hasAvr ? 'green' : 'gray';
  const testTone = readiness.hasTestList ? 'green' : (readiness.skipTestListAndCounter ? 'blue' : 'gray');
  const counterTone = readiness.hasValidCounter ? 'green' : (readiness.skipTestListAndCounter ? 'blue' : 'gray');
  const partsTone = incompParts ? 'error' : (completePartsCount > 0 ? 'green' : 'gray');

  const tooltipMeta = (() => {
    switch (state.activeStatusTooltip) {
      case 'AVR':
        return {
          tone: avrTone,
          title: 'АВР',
          desc: readiness.hasAvr ? 'Документ приложен' : 'Не приложен (обязательно)'
        };
      case 'TEST_LIST':
        return {
          tone: testTone,
          title: 'Тест-лист',
          desc: readiness.hasTestList
            ? 'Документ приложен'
            : (readiness.skipTestListAndCounter
              ? (isSpvMode ? 'Не требуется для СПВ (Перенос срока)' : 'Не требуется (отмечено «Нет доступа»)')
              : 'Не приложен (обязательно)')
        };
      case 'COUNTER':
        return {
          tone: counterTone,
          title: 'Счётчик',
          desc: readiness.hasValidCounter
            ? (TaskSaveValidator.isValidCounter(state.colorCounterValue)
              ? `Указан: ${groupThousands(state.counterValue)} / ${groupThousands(state.colorCounterValue)}`
              : `Указан: ${groupThousands(state.counterValue)}`)
            : (readiness.skipTestListAndCounter
              ? (isSpvMode ? 'Не требуется для СПВ (Перенос срока)' : 'Не требуется (отмечено «Нет доступа»)')
              : 'Не указан (обязательно)')
        };
      case 'PARTS':
        return {
          tone: partsTone,
          title: 'Товары (необязательно)',
          desc: incompParts
            ? 'Заполните все 3 поля: Парт-номер, УТ и Количество (> 0)'
            : (completePartsCount > 0 ? `Добавлено позиций: ${completePartsCount}` : 'Не добавлены (поле необязательно)')
        };
      default:
        return null;
    }
  })();

  const ctaLabel = queued ? 'Обновить очередь' : (isSpvMode ? 'СПВ' : 'Починил');
  const ctaBtnClass = isSpvMode ? 'btn-amber' : 'btn-emerald';
  const safeTransitions = (!d.isCurrentlyRepaired && !isSpvMode)
    ? prioritizeStatusTransitions(d.availableTransitions || []).filter(
        (t) => t && Number(t.Id) !== Number(d.statusId) && isSafeIntermediateHopStatus(t.Name)
      )
    : [];
  const geoCoordsOk = Boolean(geo && !geo.coordinatesWithheld && geo.latitude != null && geo.longitude != null);
  const geoPillText = formatDetailGeoPillText(state);
  const commentRequired = Boolean(
    (isSpvMode && d.isCommentRequiredForSpv) ||
    (!isSpvMode && !d.isCurrentlyRepaired && d.isCommentRequiredForRepaired)
  );

  return `
    <main class="detail-scroll">
      ${state.locationStatus !== 'READY'
        ? renderGeoRecoveryBannerHtml(state)
        : `
          <div id="detail-geo-pill-bar" class="detail-geo-pill-bar ${geoCoordsOk && !geo.jammerSuspected ? 'ok' : 'warn'}">
            <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;">
              ${svgIcon(geoCoordsOk ? 'location' : 'locationOff', 16)}
              <span id="detail-geo-addr" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(geoPillText)}</span>
            </span>
            <button type="button" class="btn btn-outline btn-sm" id="refresh-geo-btn" ${state.geoLoading ? 'disabled' : ''}>
              ${svgIcon('myLocation', 14)} Обновить GPS
            </button>
          </div>
        `}

      ${queued ? `
        <div class="banner banner-warn">
          <strong>В очереди отложенной отправки (${esc(queued.recordedAtText)})</strong>
          <span>Попыток: ${queued.attemptCount || 1}. ${esc(queued.lastError || '')}</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-amber btn-sm" id="detail-sync-now-btn">Отправить сейчас</button>
            <button type="button" class="btn btn-outline-neutral btn-sm" id="detail-cancel-outbox-btn">Отменить</button>
          </div>
        </div>
      ` : ''}

      <!-- 1. TicketInfoCard (8 structured IntraService fields) -->
      <section class="card ${d.isOverdue && !d.isCurrentlyRepaired ? 'card-overdue' : ''}">
        <button type="button" class="collapse-header" id="toggle-info-btn">
          <span class="card-title-row">
            <span class="section-ico">${svgIcon('info', 20)}</span>
            <span class="card-title">${state.isInfoExpanded ? 'Информация о заявке' : esc(resolvedClient || d.name)}</span>
          </span>
          <span class="collapse-chevron">${svgIcon(state.isInfoExpanded ? 'chevronUp' : 'chevronDown', 22)}</span>
        </button>

        ${state.isInfoExpanded ? `
          <div class="card-collapse-body">
            <div class="badges-row" style="justify-content:space-between;">
              <span class="pill pill-${detailPillVar}">${esc(d.statusName)}</span>
              ${safeTransitions.length > 0 ? `
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${safeTransitions.slice(0, 2).map((tr) => `
                    <button type="button" class="btn btn-outline btn-sm" data-transition-id="${esc(tr.Id)}" data-transition-name="${esc(tr.Name)}" ${state.isTransitioningStatus || state.isSaving ? 'disabled' : ''}>
                      ${esc(tr.Name)}
                    </button>
                  `).join('')}
                </div>
              ` : ''}
            </div>

            <div class="kv-table">
              <div class="kv-row"><span class="kv-key">Клиент</span><span class="kv-val">${esc(resolvedClient || 'Не указан')}</span></div>
              <div class="kv-row"><span class="kv-key">Срок</span><span class="kv-val" style="color:${d.isOverdue && !d.isCurrentlyRepaired ? 'var(--red)' : 'inherit'};font-weight:${d.isOverdue && !d.isCurrentlyRepaired ? '700' : '500'};">${esc(d.deadlineText || 'Не указан')}</span></div>
              <div class="kv-row">
                <span class="kv-key">Адрес</span>
                ${resolvedAddress ? `
                  <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
                    <span style="font-weight:500;">${esc(resolvedAddress)}</span>
                    <div>
                      <a class="btn btn-outline btn-sm" style="text-decoration:none;min-height:32px;padding:4px 10px;font-size:12px;"
                        href="https://maps.google.com/?q=${encodeURIComponent(resolvedAddress)}" target="_blank" rel="noopener">
                        ${svgIcon('map', 14)} На карте
                      </a>
                    </div>
                  </div>
                ` : '<span class="kv-val">Не указан</span>'}
              </div>
              <div class="kv-row"><span class="kv-key">Модель аппарата</span><span class="kv-val">${esc(resolvedModel || 'Не указана')}</span></div>
              <div class="kv-row"><span class="kv-key">Серийный номер аппарата</span><span class="kv-val">${esc(resolvedSerial || 'Не указан')}</span></div>
              <div class="kv-row"><span class="kv-key">Что сделать</span><span class="kv-val" style="white-space:pre-line;">${esc(resolvedWhatToDo || 'Не указано')}</span></div>
              <div class="kv-row"><span class="kv-key">Контактное лицо</span><span class="kv-val">${esc(resolvedContactName || 'Не указано')}</span></div>
              <div class="kv-row">
                <span class="kv-key">Телефон контактного лица</span>
                ${resolvedContactPhone ? `
                  <span class="kv-val">
                    <a href="tel:${esc(resolvedContactPhone)}" style="color:var(--brand-primary);font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:5px;">
                      ${svgIcon('phone', 15)} ${esc(resolvedContactPhone)}
                    </a>
                  </span>
                ` : '<span class="kv-val">Не указан</span>'}
              </div>
            </div>
          </div>
        ` : ''}
      </section>

      <!-- 1.5 Postpone deadline (СПВ) card in scrollable area -->
      <label class="hyp-switch-card spv-postpone-card ${isSpvMode ? 'checked' : ''}" for="spv-postpone-cb">
        <input type="checkbox" id="spv-postpone-cb" ${isSpvMode ? 'checked' : ''} ${state.isSaving ? 'disabled' : ''}>
        <span class="spv-postpone-text">
          <strong>Перенос срока</strong>
          <span class="spv-postpone-sub">Статус СПВ (требуется АВР)</span>
        </span>
      </label>

      <!-- 2. AttachmentsCard (Test-List -> Config-List -> AVR below) -->
      <section class="card">
        <button type="button" class="collapse-header" id="toggle-docs-btn">
          <span class="card-title-row">
            <span class="section-ico">${svgIcon('attachFile', 20)}</span>
            <span class="card-title">Документы и фотоотчёт</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span style="font-size:12px;color:var(--text-tertiary);font-weight:600;">${state.pendingPhotos.length + d.attachments.length}</span>
            <span class="collapse-chevron">${svgIcon(state.isDocsExpanded ? 'chevronUp' : 'chevronDown', 22)}</span>
          </span>
        </button>

        ${state.isDocsExpanded ? `
          <div class="card-collapse-body">
            <label class="hyp-switch-card no-access-row ${state.noAccess ? 'checked' : ''}" for="no-access-checkbox">
              <input type="checkbox" id="no-access-checkbox" ${state.noAccess ? 'checked' : ''} ${state.isSaving ? 'disabled' : ''}>
              <div style="flex:1;min-width:0;">
                <div style="font-size:13.5px;font-weight:700;color:var(--text-primary);">Нет доступа</div>
                <div style="font-size:11.5px;color:var(--text-secondary);">Тест-лист и счётчик не обязательны (остаётся только АВР)</div>
              </div>
            </label>

            ${d.canAttachFiles ? `
              <div class="doc-buttons-grid">
                <button type="button" class="btn btn-primary" id="take-photo-btn">${svgIcon('camera', 18)} Сделать фото</button>
                <button type="button" class="btn btn-outline" id="pick-gallery-btn">${svgIcon('gallery', 18)} Галерея</button>
              </div>
            ` : ''}

            ${renderPhotoCategoryBlockHtml({ docKey: 'TEST_LIST', d, state, serverImageThumbCache, isSkipTestAndCounter })}
            ${renderPhotoCategoryBlockHtml({ docKey: 'CONFIG_LIST', d, state, serverImageThumbCache, isSkipTestAndCounter })}
            ${renderPhotoCategoryBlockHtml({ docKey: 'AVR', d, state, serverImageThumbCache, isSkipTestAndCounter })}

            ${otherAtts.length > 0 ? `
              <div>
                <div style="font-size:13px;font-weight:700;margin-bottom:6px;">Прочие вложения в заявке (${otherAtts.length})</div>
                <div class="server-atts-row">
                  ${otherAtts.map((a) => {
                    const thumb = serverImageThumbCache.get(a.id);
                    const hasUrl = thumb && thumb !== 'LOADING' && thumb !== 'ERR';
                    return `
                      <button type="button" class="server-att-card" data-open-att="${esc(a.id)}">
                        <div class="server-att-thumb">
                          ${hasUrl ? `<img src="${esc(thumb)}" alt="${esc(a.name)}" style="width:100%;height:100%;object-fit:cover;">` : svgIcon(a.isImage ? 'gallery' : 'description', 22)}
                        </div>
                        <span class="server-att-name">${esc(a.name)}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </section>

      <!-- 3. Parts Card (optional) -->
      <section class="card">
        ${(() => {
          const filledRows = state.partItems.filter((r) => r.partNumber?.trim() || r.ut?.trim() || r.quantity?.trim()).length;
          return `
            <button type="button" class="collapse-header" id="toggle-parts-btn">
              <span class="card-title-row">
                <span class="section-ico">${svgIcon('inventory', 20)}</span>
                <span class="card-title">Товары заявки</span>
              </span>
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span class="pill ${filledRows > 0 ? 'pill-emerald' : 'pill-neutral'}" style="padding:2px 8px;font-size:11px;">
                  ${filledRows > 0 ? `Строк: ${filledRows}` : 'Добавить'}
                </span>
                <span class="collapse-chevron">${svgIcon(state.isPartsExpanded ? 'chevronUp' : 'chevronDown', 22)}</span>
              </span>
            </button>
            ${state.isPartsExpanded ? `
              <div class="card-collapse-body">
                ${state.partItems.map((row, idx) => {
                  const rowIncomp = isPartRowIncomplete(row);
                  const partErr = rowIncomp && !String(row?.partNumber || '').trim();
                  const utErr = rowIncomp && !String(row?.ut || '').trim();
                  const qtyErr = rowIncomp && !isPartRowQuantityPositive(row);
                  return `
                  <div class="parts-row-card ${rowIncomp ? 'error' : ''}" data-part-idx="${idx}">
                    <div class="parts-row-head">
                      <span style="${rowIncomp ? 'color:var(--red);' : ''}">Позиция ${idx + 1}</span>
                      <button type="button" class="parts-del-btn" data-remove-part="${idx}" ${state.isSaving ? 'disabled' : ''}>Удалить</button>
                    </div>
                    <input type="text" class="parts-input ${partErr ? 'error' : ''}" data-part-field="partNumber" data-part-idx="${idx}"
                      placeholder="Парт-номер (артикул)" value="${esc(row.partNumber || '')}" ${state.isSaving ? 'disabled' : ''}>
                    <div class="parts-row-grid">
                      <input type="text" class="parts-input ${utErr ? 'error' : ''}" data-part-field="ut" data-part-idx="${idx}"
                        placeholder="УТ" value="${esc(row.ut || '')}" ${state.isSaving ? 'disabled' : ''}>
                      <input type="text" inputmode="numeric" class="parts-input ${qtyErr ? 'error' : ''}" data-part-field="quantity" data-part-idx="${idx}"
                        placeholder="Количество" value="${esc(row.quantity || '')}" ${state.isSaving ? 'disabled' : ''}>
                    </div>
                    <div class="parts-row-error" style="display:${rowIncomp ? 'block' : 'none'};">Заполните все 3 поля: Парт-номер (артикул), УТ и Количество (&gt; 0)</div>
                  </div>
                `;
                }).join('')}
                <button type="button" class="btn btn-outline btn-full btn-sm" id="add-part-row-btn" ${state.isSaving ? 'disabled' : ''}>
                  + Добавить строку
                </button>
              </div>
            ` : ''}
          `;
        })()}
      </section>

      <!-- 6. Warehouse Selector Card -->
      ${d.customFieldsMeta?.warehouseField ? (() => {
        const wField = d.customFieldsMeta.warehouseField;
        const wState = state.warehouseSelectionState || WarehouseSelectorLogic.resolveSelection({
          warehouseField: wField,
          currentRawValue: d.customFieldsMeta.initialFieldValues?.[wField.id] || '',
          engineerDisplayName: session?.displayName || '',
          otherWarehouse: state.otherWarehouse,
          previousSelection: state.selectedWarehouseOption,
          manualOverride: state.warehouseManualOverride
        });
        const sel = state.selectedWarehouseOption;
        const hint = state.otherWarehouse
          ? `Показаны все склады в Интре (${wState.visibleOptions.length})`
          : (state.warehouseAutoSelected
            ? 'Подобран автоматически для инженера'
            : (wState.usingGeneralFallback
              ? `Общие склады без привязки к ФИО (${wState.visibleOptions.length})`
              : `Доступно складов: ${wState.visibleOptions.length}`));
        return `
          <section class="card">
            <button type="button" class="collapse-header" id="toggle-warehouse-btn">
              <span class="card-title-row">
                <span class="section-ico">${svgIcon('swapHoriz', 20)}</span>
                <span class="card-title">Склад (${esc(wField.name || 'Инженер ОТС')})</span>
              </span>
              <span style="display:inline-flex;align-items:center;gap:6px;">
                <span class="pill ${sel ? 'pill-emerald' : 'pill-neutral'}" style="padding:2px 8px;font-size:11px;">
                  ${sel ? (state.warehouseAutoSelected ? 'Авто' : 'Выбран') : 'Не выбран'}
                </span>
                <span class="collapse-chevron">${svgIcon(state.isWarehouseExpanded ? 'chevronUp' : 'chevronDown', 22)}</span>
              </span>
            </button>
            ${state.isWarehouseExpanded ? `
              <div class="card-collapse-body">
                <button type="button" class="warehouse-trigger ${sel ? 'selected' : ''}" id="open-warehouse-picker-btn" ${state.isSaving ? 'disabled' : ''}>
                  <div style="flex:1;min-width:0;text-align:left;">
                    <div class="warehouse-trigger-title ${sel ? 'has-val' : ''}">${esc(sel ? sel.name : 'Выберите склад из списка...')}</div>
                    <div class="warehouse-trigger-sub">${esc(hint)}</div>
                  </div>
                  <span style="color:var(--text-secondary);">${svgIcon('chevronDown', 20)}</span>
                </button>
                <label class="hyp-switch-card no-access-row ${state.otherWarehouse ? 'checked' : ''}" for="other-warehouse-checkbox">
                  <input type="checkbox" id="other-warehouse-checkbox" ${state.otherWarehouse ? 'checked' : ''} ${state.isSaving ? 'disabled' : ''}>
                  <div style="flex:1;min-width:0;">
                    <div style="font-size:13.5px;font-weight:700;color:var(--text-primary);">Другой склад</div>
                    <div style="font-size:11.5px;color:var(--text-secondary);">Разблокировать выбор из всех складов IntraService</div>
                  </div>
                </label>
              </div>
            ` : ''}
          </section>
        `;
      })() : ''}

      <!-- 5. Comment Card (directly below Warehouse) -->
      ${d.canComment ? `
        <section class="card">
          <div class="card-title-row" style="margin-bottom:10px;">
            <span class="section-ico">${svgIcon('chat', 20)}</span>
            <span class="card-title">${commentRequired ? 'Комментарий к заявке (обязательно)' : 'Комментарий к заявке (необязательно)'}</span>
          </div>
          <div class="m3-field" style="margin:0;">
            <div class="m3-textarea-wrap">
              <textarea id="comment-textarea" placeholder="Введите комментарий при необходимости...">${esc(state.commentText)}</textarea>
            </div>
          </div>
        </section>
      ` : ''}
    </main>

    <!-- Stylized Status Check Icons + Починил Sticky Bar -->
    <div class="sticky-save-bar">
      <div class="sticky-save-inner">
        ${state.saveActionMessage ? `<div style="font-size:12px;color:var(--red);font-weight:600;text-align:left;background:var(--red-tint);border-radius:8px;padding:8px 10px;white-space:pre-wrap;word-break:break-word;max-height:140px;overflow-y:auto;line-height:1.35;">${esc(state.saveActionMessage)}</div>` : ''}
        ${!state.isSaving && tooltipMeta ? `
          <div class="status-tooltip-box tone-${tooltipMeta.tone}" id="status-tooltip-box" role="status">
            <span class="status-tooltip-dot"></span>
            <div style="flex:1;min-width:0;">
              <div style="font-size:12px;font-weight:700;color:var(--text-primary);">${esc(tooltipMeta.title)}</div>
              <div style="font-size:12px;color:var(--text-secondary);">${esc(tooltipMeta.desc)}</div>
            </div>
            <span style="color:var(--text-tertiary);">${svgIcon('close', 16)}</span>
          </div>
        ` : ''}
        ${!state.isSaving ? `
          <div class="status-icon-row">
            <button type="button" class="status-icon-btn tone-${avrTone} ${state.activeStatusTooltip === 'AVR' ? 'selected' : ''}" data-status-badge="AVR" aria-label="АВР">
              ${svgIcon('description', 17)}
              ${avrTone !== 'gray' ? '<span class="status-icon-dot"></span>' : ''}
            </button>
            <button type="button" class="status-icon-btn tone-${testTone} ${state.activeStatusTooltip === 'TEST_LIST' ? 'selected' : ''}" data-status-badge="TEST_LIST" aria-label="Тест-лист">
              ${svgIcon('factCheck', 17)}
              ${testTone !== 'gray' ? '<span class="status-icon-dot"></span>' : ''}
            </button>
            <button type="button" class="status-icon-btn tone-${counterTone} ${state.activeStatusTooltip === 'COUNTER' ? 'selected' : ''}" data-status-badge="COUNTER" aria-label="Счётчик">
              ${svgIcon('speed', 17)}
              ${counterTone !== 'gray' ? '<span class="status-icon-dot"></span>' : ''}
            </button>
            ${incompParts ? `
              <button type="button" class="status-icon-btn tone-error ${state.activeStatusTooltip === 'PARTS' ? 'selected' : ''}" data-status-badge="PARTS" aria-label="Товары">
                ${svgIcon('inventory', 17)}
                <span class="status-icon-dot"></span>
              </button>
            ` : ''}
          </div>
        ` : ''}
        <button type="button" id="save-ticket-btn" class="btn btn-compact-cta btn-full ${ctaBtnClass}"
          ${(!readiness.isReadyToSave || state.isSaving) ? 'disabled' : ''}>
          ${state.isSaving
            ? `${svgIcon('refresh', 17, 'spin-ico')} ${esc(state.savingStage || 'Сохранение...')}`
            : `${svgIcon(isSpvMode ? 'schedule' : 'checkCircle', 17)} ${esc(ctaLabel)}`}
        </button>
      </div>
    </div>
  `;
}

export function renderDetailHtml({
  state,
  session,
  serverImageThumbCache,
  isSkipTestAndCounter,
  computeHasChanges
}) {
  const d = state.detail;
  const queued = state.outboxByTaskId.get(state.currentTaskId);

  return `
    <header class="intra-header">
      ${headerWaveRibbonSvg()}
      <div class="header-row">
        <div class="header-left">
          <button type="button" class="icon-btn-plain" id="detail-back-btn" title="Назад" aria-label="Назад">
            ${svgIcon('arrowBack', 22)}
          </button>
          <div class="header-title-wrap">
            <div class="storm-brand-row storm-header-brand storm-header-brand-inline">
              <span class="storm-brand-title">IntraService Mobile</span>
              <span class="storm-version-badge" data-app-version="${esc(APP_VERSION)}" title="Версия ${esc(APP_VERSION)}">${esc(APP_VERSION)}</span>
            </div>
            <div class="header-title">Заявка #${esc(state.currentTaskId)}</div>
            <div class="header-subtitle">${esc(d?.statusName || 'Загрузка...')}</div>
          </div>
        </div>
        <div class="header-actions">
          <button type="button" class="icon-btn-plain" id="open-settings-detail-btn" title="Настройки" aria-label="Настройки">
            ${svgIcon('settings', 20)}
          </button>
          <button type="button" class="icon-btn-plain" id="detail-refresh-btn" title="Обновить" aria-label="Обновить">
            ${svgIcon('refresh', 22)}
          </button>
        </div>
      </div>
    </header>

    ${state.detailLoading ? `
      <div class="detail-scroll"><div class="card" style="text-align:center;padding:28px;">Загрузка данных заявки...</div></div>
    ` : state.detailError ? `
      <div class="detail-scroll">
        <div class="banner banner-error">
          <div>${esc(state.detailError)}</div>
          <div><button type="button" class="btn btn-soft-danger btn-sm" id="detail-retry-btn">Повторить</button></div>
        </div>
      </div>
    ` : renderDetailBodyHtml({
      d,
      queued,
      state,
      session,
      serverImageThumbCache,
      isSkipTestAndCounter,
      computeHasChanges
    })}
  `;
}

export function patchDetailThumbsInPlaceView({ state, serverImageThumbCache, attId = null }) {
  if (state.screen !== 'DETAIL') return false;
  const targets = attId != null
    ? document.querySelectorAll(`.server-att-card[data-open-att="${attId}"] .server-att-thumb`)
    : document.querySelectorAll('.server-att-card[data-open-att] .server-att-thumb');
  if (!targets || targets.length === 0) return false;
  let patchedAny = false;
  targets.forEach((thumbEl) => {
    const card = thumbEl.closest('[data-open-att]');
    const id = card?.dataset?.openAtt;
    if (!id) return;
    const thumb = serverImageThumbCache.get(Number(id)) || serverImageThumbCache.get(id);
    const hasUrl = thumb && thumb !== 'LOADING' && thumb !== 'ERR';
    if (hasUrl) {
      const att = state.detail?.attachments?.find((a) => String(a.id) === String(id));
      thumbEl.innerHTML = `<img src="${esc(thumb)}" alt="${esc(att?.name || '')}" style="width:100%;height:100%;object-fit:cover;">`;
      patchedAny = true;
    }
  });
  return patchedAny;
}

export function patchDetailOcrInPlaceView({ state, updateSaveBtnReadiness }) {
  if (state.screen !== 'DETAIL' || !state.detail) return false;
  const counterBanner = document.getElementById('avr-counter-banner');
  const serialBanner = document.getElementById('avr-serial-banner');
  if (!counterBanner && !serialBanner) return false;

  const hasCounter = TaskSaveValidator.isValidCounter(state.counterValue);
  const counterSourceSub = state.serverOcrRunning
    ? 'Распознавание счётчика и S/N по документам...'
    : state.counterSourceLabel === 'SERVER_FIELD'
      ? 'Загружен из заявки'
      : state.counterSourceLabel === 'AUTO_TEST_LIST'
        ? 'Распознан по тест-листу'
        : state.counterSourceLabel === 'AUTO_CONFIG_LIST'
          ? 'Распознан по листу конфигурации'
          : (state.counterSourceLabel === 'AUTO_AVR' || state.counterSourceLabel === 'AUTO')
            ? 'Распознан по АВР'
            : state.counterSourceLabel === 'CROP'
              ? 'Распознан по выделенной области'
              : 'Указано инженером вручную';

  if (counterBanner) {
    counterBanner.className = `avr-metric-banner ${hasCounter ? 'ok' : 'warn'}`;
    const valEl = counterBanner.querySelector('.avr-metric-value');
    if (valEl) {
      valEl.textContent = state.serverOcrRunning && !hasCounter
        ? 'Поиск...'
        : (hasCounter ? groupThousands(state.counterValue) : 'Не указан');
    }
    const subEl = counterBanner.querySelector('.avr-metric-sub');
    if (subEl) {
      subEl.textContent = (hasCounter || state.serverOcrRunning)
        ? counterSourceSub
        : (state.ocrAttemptedNoCounter
            ? 'Не распознан по тест-листу, ЛК и АВР - введите вручную'
            : 'Проверка: Тест-лист -> Лист конфигурации -> АВР (или вручную)');
    }
    const editBtn = document.getElementById('avr-counter-edit-btn');
    if (editBtn) {
      editBtn.style.color = hasCounter ? 'var(--emerald-deep)' : 'var(--amber)';
      editBtn.innerHTML = `${svgIcon('edit', 14)} ${hasCounter ? 'Изменить' : 'Ввести'}`;
    }
  }

  const colorBanner = document.getElementById('avr-color-counter-banner');
  if (colorBanner) {
    const hasColorCounter = TaskSaveValidator.isValidCounter(state.colorCounterValue);
    colorBanner.className = `avr-metric-banner ${hasColorCounter ? 'ok' : ''}`;
    const valEl = colorBanner.querySelector('.avr-metric-value');
    if (valEl) valEl.textContent = hasColorCounter ? groupThousands(state.colorCounterValue) : 'Не указан';
    const subEl = colorBanner.querySelector('.avr-metric-sub');
    if (subEl) subEl.textContent = hasColorCounter ? 'Для цветного аппарата' : 'Нажмите для ввода цветного счётчика';
  }

  if (serialBanner) {
    const hasSerial = Boolean(state.serialNumber.trim());
    const serialMismatch = hasSerial && state.serialMatchesTicket === false;
    serialBanner.className = `avr-metric-banner ${serialMismatch ? 'error' : (hasSerial ? 'ok' : 'warn')}`;
    const customSn = state.detail?.customFieldsMeta?.deviceSerial || '';
    const expectedSn = customSn || extractExpectedSerialFromTicket(state.detail?.name || '', state.detail?.description || '');
    const serialSub = hasSerial
      ? (state.serialMatchesTicket === true
        ? 'Совпадает с заявкой'
        : serialMismatch
          ? (state.serialMatchNote || 'Не совпадает с заявкой')
          : state.serialSourceLabel === 'MANUAL'
            ? 'Указано инженером вручную'
            : state.serialSourceLabel === 'AUTO_TEST_LIST'
              ? 'Распознан на тест-листе'
              : state.serialSourceLabel === 'AUTO_CONFIG_LIST'
                ? 'Распознан на листе конфигурации'
                : state.serialSourceLabel === 'AUTO_AVR'
                  ? 'Автоматически распознан на фото документа'
                  : 'Считан с шильдика / штрихкода')
      : (expectedSn ? `В заявке указан S/N: ${expectedSn}` : 'Определится с тест-листа, ЛК или АВР (либо нажмите для ввода)');
    const valEl = serialBanner.querySelector('.avr-metric-value');
    if (valEl) valEl.textContent = hasSerial ? state.serialNumber : 'Не указан';
    const subEl = serialBanner.querySelector('.avr-metric-sub');
    if (subEl) subEl.textContent = serialSub;
    const editBtn = document.getElementById('serial-edit-btn');
    if (editBtn) {
      editBtn.style.color = serialMismatch ? 'var(--red)' : (hasSerial ? 'var(--emerald-deep)' : 'var(--amber)');
      editBtn.innerHTML = `${svgIcon('edit', 14)} ${hasSerial ? 'Изменить' : 'Ввести'}`;
    }
  }

  updateSaveBtnReadiness();
  return true;
}

export function formatDetailGeoPillText(state) {
  const geo = state?.geoSnapshot;
  const geoCoordsOk = Boolean(geo && !geo.coordinatesWithheld && geo.latitude != null && geo.longitude != null);
  if (state?.geoLoading) return 'Определение геолокации...';
  if (!geoCoordsOk) return state?.geoError || 'Геопозиция недоступна';
  const accPart = geo.accuracyMeters ? ` / точность ${Math.round(geo.accuracyMeters)} м` : '';
  const base = geo.jammerSuspected ? `Геопозиция резервная${accPart}` : `Геопозиция активна${accPart}`;
  return geo.fullAddress ? `${base} - ${geo.fullAddress}` : base;
}

export function patchDetailGeoInPlaceView({ state, updateSaveBtnReadiness }) {
  if (state.screen !== 'DETAIL') return false;
  const pillBar = document.getElementById('detail-geo-pill-bar') || document.querySelector('.detail-geo-pill-bar');
  const geo = state.geoSnapshot;
  const geoCoordsOk = Boolean(geo && !geo.coordinatesWithheld && geo.latitude != null && geo.longitude != null);
  const isOk = Boolean(geoCoordsOk && !geo.jammerSuspected);
  if (pillBar) {
    pillBar.classList.toggle('ok', isOk);
    pillBar.classList.toggle('warn', !isOk);
  }
  const addrEl = document.getElementById('detail-geo-addr');
  if (addrEl) {
    addrEl.textContent = formatDetailGeoPillText(state);
  }
  const refreshBtn = document.getElementById('refresh-geo-btn');
  if (refreshBtn) {
    refreshBtn.disabled = Boolean(state.geoLoading);
  }
  updateSaveBtnReadiness();
  return true;
}

export function updateSaveBtnReadinessView({ state, isSkipTestAndCounter, computeHasChanges, render }) {
  const saveBtn = document.getElementById('save-ticket-btn');
  if (!saveBtn || !state.detail) return;
  const incompParts = hasIncompletePartRows(state.partItems);
  const readiness = TaskSaveValidator.evaluate({
    pendingPhotos: state.pendingPhotos,
    existingAttachments: state.detail.attachments,
    counterValue: state.counterValue,
    hasChanges: computeHasChanges(),
    skipTestListAndCounter: isSkipTestAndCounter(),
    requireRepaired: false,
    isRepairedSelected: true,
    hasIncompletePartRows: incompParts
  });
  saveBtn.disabled = !readiness.isReadyToSave || state.isSaving;
  const iconRow = document.querySelector('.status-icon-row');
  const partsBadge = document.querySelector('[data-status-badge="PARTS"]');
  if (incompParts) {
    if (!partsBadge && iconRow) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `status-icon-btn tone-error ${state.activeStatusTooltip === 'PARTS' ? 'selected' : ''}`;
      btn.dataset.statusBadge = 'PARTS';
      btn.setAttribute('aria-label', 'Товары');
      btn.innerHTML = `${svgIcon('inventory', 17)}<span class="status-icon-dot"></span>`;
      btn.addEventListener('click', () => {
        state.activeStatusTooltip = state.activeStatusTooltip === 'PARTS' ? null : 'PARTS';
        render();
      });
      iconRow.appendChild(btn);
    }
  } else {
    if (partsBadge) partsBadge.remove();
    if (state.activeStatusTooltip === 'PARTS') {
      state.activeStatusTooltip = null;
      document.getElementById('status-tooltip-box')?.remove();
    }
  }
}

export function captureFocusAndScrollView(appRoot) {
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  let focusMeta = null;
  if (active && appRoot.contains(active)) {
    focusMeta = {
      id: active.id || '',
      partIdx: active.dataset?.partIdx ?? null,
      partField: active.dataset?.partField ?? null,
      selStart: typeof active.selectionStart === 'number' ? active.selectionStart : null,
      selEnd: typeof active.selectionEnd === 'number' ? active.selectionEnd : null
    };
  }
  const detailScrollEl = document.querySelector('.detail-scroll');
  return {
    focusMeta,
    windowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
    detailScrollTop: detailScrollEl ? detailScrollEl.scrollTop : 0
  };
}

export function restoreFocusAndScrollView(snap) {
  if (!snap) return;
  if (typeof window !== 'undefined' && snap.windowScrollY > 0) {
    window.scrollTo(0, snap.windowScrollY);
  }
  const detailScrollEl = document.querySelector('.detail-scroll');
  if (detailScrollEl && snap.detailScrollTop > 0) {
    detailScrollEl.scrollTop = snap.detailScrollTop;
  }
  const fm = snap.focusMeta;
  if (!fm) return;
  let target = fm.id ? document.getElementById(fm.id) : null;
  if (!target && fm.partIdx != null && fm.partField) {
    target = document.querySelector(`[data-part-idx="${fm.partIdx}"][data-part-field="${fm.partField}"]`);
  }
  if (target && typeof target.focus === 'function') {
    try { target.focus({ preventScroll: true }); } catch (err) { console.debug('[view:focus]', err); }
    if (fm.selStart != null && typeof target.setSelectionRange === 'function') {
      try { target.setSelectionRange(fm.selStart, fm.selEnd ?? fm.selStart); } catch (err) { console.debug('[view:sel]', err); }
    }
  }
}
