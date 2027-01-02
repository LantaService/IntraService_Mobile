import {
  APP_VERSION,
  AUTO_REFRESH_INTERVAL_MS,
  PHOTO_DOC_TYPES,
  REPAIRED_STATUS_NAME,
  SERVER_HOST_DISPLAY,
  bootstrapPortalUrlFromQuery,
  resolvePortalBaseUrl
} from './constants.js';
import {
  ManagerApiClient,
  ManagerPortalController,
  executeBackNavigationStep,
  isManagerRole,
  pushListTabBackHistory,
  shouldOpenManagerPortal
} from './manager-portal.js';
import {
  DeadlineUrgencyDetector,
  PhotoDocumentTypeLock,
  TaskSaveValidator,
  WarehouseSelectorLogic,
  buildCustomFieldsUpdatePayload,
  compareSerialWithTicket,
  formatLocalDateTime,
  groupThousands,
  hasIncompletePartRows,
  isPartRowIncomplete,
  isPartRowQuantityPositive,
  parsePartRowsFromFields,
  visibleTabsForUser
} from './formatters.js';
import { loadPrinterCatalog, normalizePrinterModel } from './printerCatalog.js';
import {
  acceptPrivacyNotice,
  applyThemeToDocument,
  isLightTheme,
  loadThemePrefs,
  saveThemePrefs
} from './privacyAndTheme.js';
import {
  OCR_DOC_PRIORITY,
  buildOcrLearningItemsOnSave,
  extractEnhancedOcrFields,
  extractSerialFromLines,
  normalizePrinterSerial,
  resolvePriorityOcrFields
} from './ocrParsers.js';
import { StorageService, hasUserId } from './storage.js';
import { TelemetryClient } from './telemetry.js';
import {
  captureFreshGeoSnapshot,
  checkLocationPermissionState
} from './geo.js';
import { IntraRepository } from './api.js';
import {
  OCR_OFFLINE_FALLBACK_MESSAGE,
  getZxingBrowser,
  processCapturedDocument,
  runAvrOcrAnalysis,
  terminateOcrWorker
} from './cameraAndScan.js';
import { svgIcon } from './icons.js';
import {
  closeActiveModalView,
  dispatchGlobalHotkey,
  openLegalModal,
  renderModalView,
  toggleDocumentFullscreen
} from './modals.js';
import {
  captureFocusAndScrollView,
  esc,
  getNotifPermState,
  isIosDevice,
  patchDetailGeoInPlaceView,
  patchDetailOcrInPlaceView,
  patchDetailThumbsInPlaceView,
  patchListUiInPlaceView,
  renderDetailHtml,
  renderListHtml,
  renderLoginHtml,
  restoreFocusAndScrollView,
  updateSaveBtnReadinessView
} from './listAndDetailViews.js';

function emptyBucketsFromCache() {
  return repo.getCachedBuckets();
}

const repo = new IntraRepository();
let versionTapCount = 0;
let versionTapTimer = null;

const state = {
  screen: repo.session ? (shouldOpenManagerPortal(repo.session) ? 'MANAGER_PORTAL' : 'LIST') : 'LOGIN',
  locationStatus: 'PROMPT',
  forcedLogoutMessage: null,
  notificationPermission: getNotifPermState(),
  inAppAlertsEnabled: localStorage.getItem('intra_pwa_inapp_alerts') === '1',

  // Login
  loginInput: StorageService.loadRememberedCredentials().login || '',
  passwordInput: StorageService.loadRememberedCredentials().password || '',
  rememberMe: StorageService.loadRememberedCredentials().rememberMe !== false,
  showPassword: false,
  loginLoading: false,
  loginError: null,
  loginVpnHint: false,
  loginDiagnostic: null,

  // List
  buckets: emptyBucketsFromCache(),
  tickets: repo.getCachedTickets(),
  listLoading: false,
  listRefreshing: false,
  selectedTab: 'IN_WORK',
  listTabBackStack: [],
  previousWorkspaceScreen: null,
  searchQuery: '',
  searchScopedToTab: false,
  lastUpdatedTime: '',
  listError: null,
  listVpnHint: false,
  listDiagnostic: null,
  outboxCount: 0,
  outboxByTaskId: new Map(),
  isSyncingOutbox: false,

  // Detail
  currentTaskId: null,
  detailLoading: false,
  detailError: null,
  detail: null,
  markAsRepaired: false,
  isTransitioningStatus: false,
  commentText: '',
  pendingPhotos: [],
  counterValue: '',
  counterSourceLabel: '',
  colorCounterValue: '',
  showColorCounter: false,
  serialNumber: '',
  serialSourceLabel: '',
  serialMatchesTicket: null,
  serialMatchNote: '',
  ocrSnapshotsByKey: {},
  ocrTemplates: [],
  ocrAttemptedNoCounter: false,
  lastManualCrop: null,
  noAccess: false,
  postponeDeadline: false,
  geoSnapshot: StorageService.loadLastGoodGeo(),
  geoLoading: false,
  geoError: null,
  isInfoExpanded: true,
  isDocsExpanded: true,
  isHistoryExpanded: false,
  historyShowAll: false,
  isGeoExpanded: false,
  partItems: [{ partNumber: '', ut: '', quantity: '' }],
  isPartsExpanded: false,
  partsEdited: false,
  isWarehouseExpanded: true,
  otherWarehouse: false,
  selectedWarehouseOption: null,
  warehouseSelectionState: null,
  warehouseAutoSelected: false,
  warehouseManualOverride: false,
  isSaving: false,
  savingStage: '',
  saveActionMessage: null,
  activeStatusTooltip: null,
  swUpdateWaiting: false,
  swUpdateDismissed: false,

  modal: null
};

const appRoot = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

let autoRefreshTimer = null;
let countdownTimer = null;
let deadlineWatchTimer = null;
let searchDebounceTimer = null;
let waitingSwWorker = null;
let userApprovedSwReload = false;
let runtimeCacheEpoch = 0;

function isTextFieldFocused() {
  const ae = typeof document !== 'undefined' ? document.activeElement : null;
  return Boolean(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA'));
}

function renderSwUpdateBanner() {
  let banner = document.getElementById('sw-update-banner');
  if (!state.swUpdateWaiting) {
    if (banner) banner.remove();
    document.body?.classList?.remove('has-sw-update-banner');
    return;
  }
  document.body?.classList?.add('has-sw-update-banner');
  if (banner) return;
  banner = document.createElement('div');
  banner.id = 'sw-update-banner';
  banner.className = 'sw-update-banner banner banner-sky';
  banner.style.zIndex = '9600';
  banner.innerHTML = `
    <span class="sw-update-text">Доступно обновление IntraService Mobile</span>
    <div class="sw-update-actions">
      <button type="button" class="btn btn-outline-neutral btn-sm" id="sw-update-dismiss-btn">Позже</button>
      <button type="button" class="btn btn-primary btn-sm" id="sw-update-apply-btn">Обновить сейчас</button>
    </div>
  `;
  document.body.prepend(banner);
  banner.querySelector('#sw-update-dismiss-btn')?.addEventListener('click', () => {
    state.swUpdateWaiting = false;
    state.swUpdateDismissed = true;
    renderSwUpdateBanner();
  });
  banner.querySelector('#sw-update-apply-btn')?.addEventListener('click', async () => {
    userApprovedSwReload = true;
    const worker = waitingSwWorker ||
      (await navigator.serviceWorker?.getRegistration?.().then((r) => r?.waiting).catch(() => null));
    if (worker) {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });
}

function handleSwUpdateReady(worker) {
  if (!worker) return;
  waitingSwWorker = worker;
  if (state.swUpdateDismissed) return;
  state.swUpdateWaiting = true;
  renderSwUpdateBanner();
}

async function checkForAppUpdates() {
  if (!('serviceWorker' in navigator)) {
    showToast('Автообновление недоступно в данном браузере', 'info');
    return;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      showToast('Установлена актуальная версия приложения', 'info');
      return;
    }
    await reg.update();
    const pending = reg.waiting || waitingSwWorker;
    if (pending) {
      waitingSwWorker = pending;
      state.swUpdateDismissed = false;
      state.swUpdateWaiting = true;
      closeActiveModal();
      renderSwUpdateBanner();
    } else {
      showToast(`Установлена актуальная версия ${APP_VERSION}`, 'success');
    }
  } catch {
    showToast('Не удалось проверить обновления в офлайн-режиме', 'info');
  }
}

let sharedAlertAudioCtx = null;

function playAlertTone() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAlertAudioCtx || sharedAlertAudioCtx.state === 'closed') {
      sharedAlertAudioCtx = new Ctx();
    }
    const ctx = sharedAlertAudioCtx;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {}
}

async function deliverBrowserNotification(title, body, tag, taskId) {
  showToast(`${title}: ${body}`, 'info');
  if (state.inAppAlertsEnabled) {
    playAlertTone();
  }
  if (getNotifPermState() !== 'granted') return state.inAppAlertsEnabled;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          icon: './icons/icon-192.png',
          badge: './icons/logo-mark.png',
          data: { taskId }
        });
        return true;
      }
    }
    const n = new Notification(title, {
      body,
      tag,
      icon: './icons/icon-192.png'
    });
    n.onclick = () => {
      try { window.focus(); } catch {}
      if (taskId > 0 && repo.session) openTicketDetail(taskId);
    };
    return true;
  } catch {
    return false;
  }
}

async function processWebNotificationsForTickets(userId, activeTickets) {
  if (!hasUserId(userId) || !Array.isArray(activeTickets)) return;
  if (getNotifPermState() !== 'granted' && !state.inAppAlertsEnabled) return;

  const cleanActive = activeTickets.filter((t) => t && !t.isClosed && !t.isRejected && !t.isObserverTicket);
  const currentIds = cleanActive.map((t) => Number(t.id)).filter(Number.isFinite);
  const { seeded, ids: prevSeenArr } = StorageService.loadNotifSeenIds(userId);
  const prevSeenSet = new Set(prevSeenArr);
  const alertedArr = StorageService.loadAlertedDeadlines(userId);
  const alertedSet = new Set(alertedArr);
  const nowMs = Date.now();

  if (!seeded) {
    StorageService.saveNotifSeenIds(userId, currentIds, true);
    const urgentInit = DeadlineUrgencyDetector.findUrgentDeadlines(cleanActive, nowMs, alertedSet, 60);
    for (const { ticket, minutesLeft, alertKey } of urgentInit) {
      const minsText = minutesLeft <= 0 ? 'менее минуты' : `${minutesLeft} мин`;
      await deliverBrowserNotification(
        `Истекает срок по заявке #${ticket.id}`,
        `До просрочки осталось ${minsText} (срок ${ticket.deadlineText}): ${ticket.name}`,
        `intra_dl_${ticket.id}`,
        ticket.id
      );
      alertedSet.add(alertKey);
    }
    StorageService.saveAlertedDeadlines(userId, Array.from(alertedSet));
    return;
  }

  const newTickets = DeadlineUrgencyDetector.findNewTickets(prevSeenSet, cleanActive);
  for (const t of newTickets) {
    const body = t.deadlineText && t.deadlineText !== 'Без срока' ? `${t.name} - Срок: ${t.deadlineText}` : t.name;
    await deliverBrowserNotification(`Новая заявка #${t.id}`, body, `intra_new_${t.id}`, t.id);
  }

  const urgentDeadlines = DeadlineUrgencyDetector.findUrgentDeadlines(cleanActive, nowMs, alertedSet, 60);
  for (const { ticket, minutesLeft, alertKey } of urgentDeadlines) {
    const minsText = minutesLeft <= 0 ? 'менее минуты' : `${minutesLeft} мин`;
    await deliverBrowserNotification(
      `Истекает срок по заявке #${ticket.id}`,
      `До просрочки осталось ${minsText} (срок ${ticket.deadlineText}): ${ticket.name}`,
      `intra_dl_${ticket.id}`,
      ticket.id
    );
    alertedSet.add(alertKey);
  }

  const mergedSeen = Array.from(new Set([...prevSeenArr, ...currentIds]));
  StorageService.saveNotifSeenIds(userId, mergedSeen, true);
  StorageService.saveAlertedDeadlines(userId, Array.from(alertedSet));
}

function enableInAppAlertsFallback(reasonToast = '') {
  state.inAppAlertsEnabled = true;
  try {
    localStorage.setItem('intra_pwa_inapp_alerts', '1');
    localStorage.setItem('intra_pwa_notif_prompt_seen', '1');
  } catch {}
  playAlertTone();
  if (state.modal?.kind === 'NOTIF_FIRST_PROMPT' || state.modal?.kind === 'NOTIF_RESET_HELP') {
    state.modal = null;
    renderModal();
  }
  if (reasonToast) showToast(reasonToast, 'success');
  if (repo.session) {
    const baseline = state.buckets.IN_WORK?.length ? state.buckets.IN_WORK : repo.getCachedTickets();
    processWebNotificationsForTickets(repo.session.userId, baseline).catch(() => {});
  }
  render();
}

function handleNotifPermResult(result, interactive) {
  const resolved = result || getNotifPermState();
  state.notificationPermission = resolved;
  try {
    localStorage.setItem('intra_pwa_notif_prompt_seen', '1');
  } catch {}
  if (resolved === 'granted') {
    if (state.modal?.kind === 'NOTIF_FIRST_PROMPT' || state.modal?.kind === 'NOTIF_RESET_HELP') {
      state.modal = null;
      renderModal();
    }
    if (interactive) showToast('Уведомления о заявках и сроках включены', 'success');
    if (repo.session) {
      const baseline = state.buckets.IN_WORK?.length ? state.buckets.IN_WORK : repo.getCachedTickets();
      processWebNotificationsForTickets(repo.session.userId, baseline).catch(() => {});
    }
    render();
    return;
  }
  if (interactive && resolved === 'denied') {
    state.modal = { kind: 'NOTIF_RESET_HELP' };
    renderModal();
    render();
    return;
  }
  if (interactive) {
    enableInAppAlertsFallback('Оповещения в приложении включены (системный запрос браузера скрыт или недоступен)');
    return;
  }
  render();
}

function requestNotificationPermissionSync(interactive = true) {
  if (typeof Notification === 'undefined' || typeof Notification.requestPermission !== 'function') {
    state.notificationPermission = 'unsupported';
    if (interactive) {
      enableInAppAlertsFallback('Звуковые и экранные оповещения о заявках включены');
    } else {
      render();
    }
    return;
  }
  const current = getNotifPermState();
  if (current === 'granted') {
    handleNotifPermResult('granted', interactive);
    return;
  }
  if (current === 'denied') {
    state.notificationPermission = 'denied';
    if (interactive) {
      state.modal = { kind: 'NOTIF_RESET_HELP' };
      renderModal();
    }
    render();
    return;
  }

  let settled = false;
  const finish = (res) => {
    if (settled) return;
    settled = true;
    clearTimeout(guardTimer);
    handleNotifPermResult(res, interactive);
  };
  const guardTimer = setTimeout(() => {
    finish(getNotifPermState());
  }, 3500);

  try {
    const reqResult = Notification.requestPermission.length === 0
      ? Notification.requestPermission()
      : Notification.requestPermission((legacyRes) => finish(legacyRes));
    if (reqResult && typeof reqResult.then === 'function') {
      reqResult
        .then((res) => finish(res))
        .catch(() => finish(getNotifPermState()));
    }
  } catch {
    finish(getNotifPermState());
  }
}

function showToast(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

class LRUMap extends Map {
  constructor(maxSize = 24, onEvict = null) {
    super();
    this.maxSize = maxSize;
    this.onEvict = onEvict;
  }

  get(key) {
    if (!super.has(key)) return undefined;
    const val = super.get(key);
    super.delete(key);
    super.set(key, val);
    return val;
  }

  set(key, value) {
    if (super.has(key)) {
      super.delete(key);
    }
    super.set(key, value);
    while (this.size > this.maxSize) {
      const oldestKey = this.keys().next().value;
      const oldestVal = super.get(oldestKey);
      super.delete(oldestKey);
      if (typeof this.onEvict === 'function') {
        try { this.onEvict(oldestVal, oldestKey); } catch {}
      }
    }
    return this;
  }

  clear() {
    if (typeof this.onEvict === 'function') {
      for (const [k, v] of super.entries()) {
        try { this.onEvict(v, k); } catch {}
      }
    }
    super.clear();
  }
}

function revokeBlobUrl(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    try { URL.revokeObjectURL(url); } catch {}
  }
}

const serverImageThumbCache = new LRUMap(24, (val) => revokeBlobUrl(val));
const serverOcrResultCache = new LRUMap(30, (cached) => revokeBlobUrl(cached?.cropTarget?.url));
const ocrTemplatesModelCache = new Map();

function updateSerialWithTicketCheck(rawSerial, sourceLabel = '') {
  const clean = normalizePrinterSerial(rawSerial || '');
  state.serialNumber = clean;
  if (!clean) {
    state.serialSourceLabel = '';
    state.serialMatchesTicket = null;
    state.serialMatchNote = '';
    return;
  }
  if (sourceLabel) state.serialSourceLabel = sourceLabel;
  const customSn = state.detail?.customFieldsMeta?.deviceSerial || '';
  const searchName = customSn ? `S/N: ${customSn}\n${state.detail?.name || ''}` : (state.detail?.name || '');
  const cmp = compareSerialWithTicket(clean, searchName, state.detail?.description || '');
  state.serialMatchesTicket = cmp.matchesTicket;
  state.serialMatchNote = cmp.matchNote || '';
}

function cleanupRuntimeCaches() {
  runtimeCacheEpoch += 1;
  if (typeof managerPortal !== 'undefined') managerPortal.destroy();
  state.listTabBackStack = [];
  state.previousWorkspaceScreen = null;
  state.passwordInput = '';
  state.showPassword = false;
  serverImageThumbCache.clear();
  serverOcrResultCache.clear();
  revokeBlobUrl(state.serverOcrCropTarget?.url);
  state.serverOcrCropTarget = null;
  ocrTemplatesModelCache.clear();
  revokePendingUrls();
  state.pendingPhotos = [];
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
  terminateOcrWorker();
}

function patchDetailThumbsInPlace(attId = null) {
  return patchDetailThumbsInPlaceView({ state, serverImageThumbCache, attId });
}

function patchDetailOcrInPlace() {
  return patchDetailOcrInPlaceView({ state, updateSaveBtnReadiness });
}

function patchDetailGeoInPlace() {
  return patchDetailGeoInPlaceView({ state, updateSaveBtnReadiness });
}

function hydrateServerImageThumbs(attachments) {
  if (!Array.isArray(attachments)) return;
  const toFetch = [];
  for (const att of attachments) {
    if (!att.isImage || serverImageThumbCache.has(att.id)) continue;
    serverImageThumbCache.set(att.id, 'LOADING');
    toFetch.push(att);
  }
  if (toFetch.length === 0) return;
  const epoch = runtimeCacheEpoch;
  let cursor = 0;
  const workerCount = Math.min(3, toFetch.length);
  const runWorker = async () => {
    while (cursor < toFetch.length) {
      const att = toFetch[cursor];
      cursor += 1;
      try {
        const blobUrl = await repo.fetchAttachmentBlobUrl(att.id);
        if (epoch !== runtimeCacheEpoch) {
          if (typeof blobUrl === 'string' && blobUrl.startsWith('blob:')) {
            try { URL.revokeObjectURL(blobUrl); } catch {}
          }
          return;
        }
        serverImageThumbCache.set(att.id, blobUrl);
        if (state.screen === 'DETAIL') {
          if (!patchDetailThumbsInPlace(att.id) && !isTextFieldFocused()) {
            render();
          }
        }
      } catch {
        if (epoch === runtimeCacheEpoch) {
          serverImageThumbCache.set(att.id, 'ERR');
        }
      }
    }
  };
  for (let i = 0; i < workerCount; i += 1) {
    runWorker();
  }
}

async function copyTextToClipboard(text, okMsg = 'Скопировано') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg, 'success');
  } catch {
    showToast(text, 'info');
  }
}

async function copyDomainToClipboard() {
  await copyTextToClipboard(SERVER_HOST_DISPLAY, `Скопировано: ${SERVER_HOST_DISPLAY} (для исключений VPN)`);
}

async function copyDiagnosticToClipboard(diagText) {
  if (!diagText) return;
  await copyTextToClipboard(diagText, 'Код диагностики скопирован');
}

async function refreshOutboxState() {
  if (!repo.session) {
    state.outboxCount = 0;
    state.outboxByTaskId = new Map();
    return;
  }
  const list = await StorageService.listOutbox(repo.session.userId);
  state.outboxCount = list.length;
  state.outboxByTaskId = new Map(list.map((e) => [e.taskId, e]));
}

async function switchAdminToEngineerMode() {
  if (!isManagerRole(repo.session)) return;
  try {
    if (state.locationStatus !== 'READY') {
      requestGeoOnLogin().catch(() => {});
    }
    const updated = await repo.ensureIntraSessionForAdmin();
    repo.updateWorkspaceMode('engineer');
    state.previousWorkspaceScreen = 'MANAGER_PORTAL';
    state.screen = 'LIST';
    state.buckets = emptyBucketsFromCache();
    state.tickets = state.buckets[state.selectedTab] || [];
    ensureHistoryGuard();
    render();
    loadTickets(false);
    showToast(`Режим инженера (${updated.displayName})`, 'success');
  } catch (err) {
    repo.updateWorkspaceMode('manager');
    state.screen = 'MANAGER_PORTAL';
    managerPortal.activate(repo.session);
    render();
    showToast(err?.message || 'Не удалось перейти в режим инженера', 'error');
  }
}

const managerPortal = new ManagerPortalController({
  onRequestRender: () => {
    if (state.screen === 'MANAGER_PORTAL') render();
  },
  onNavigationStep: () => ensureHistoryGuard(),
  onLogout: () => {
    state.modal = { kind: 'LOGOUT_CONFIRM' };
    renderModal();
  },
  onUnauthorized: () => {
    managerPortal.destroy();
    repo.logoutImmediate();
    state.passwordInput = '';
    state.screen = 'LOGIN';
    state.forcedLogoutMessage = 'Сессия менеджера истекла. Войдите повторно.';
    render();
  },
  onSwitchToEngineer: switchAdminToEngineerMode,
  onOpenSettings: () => {
    state.modal = { kind: 'SETTINGS', section: 'appearance' };
    renderModal();
  },
  onToast: (msg, isError = false) => showToast(msg, isError ? 'error' : 'success')
});

async function verifyLocationGate() {
  const perm = await checkLocationPermissionState();
  if (perm === 'granted') {
    state.locationStatus = 'READY';
  } else if (perm === 'denied') {
    // Non-destructive recovery: keep authenticated session & cached tickets/drafts intact
    state.locationStatus = 'DENIED';
  } else if (perm === 'unsupported') {
    state.locationStatus = 'UNSUPPORTED';
  } else {
    state.locationStatus = 'PROMPT';
  }
}

function reportGeoCaptured(snap) {
  if (!snap) return;
  TelemetryClient.logEvent({
    eventType: 'GEO_CAPTURED',
    login: state.loginInput || repo.session?.login || '',
    fio: repo.session?.displayName || '',
    message: snap.fullAddress || 'Геолокация получена',
    details: { lat: snap.latitude, lon: snap.longitude, accuracyMeters: snap.accuracyMeters, jammerSuspected: Boolean(snap.jammerSuspected) }
  });
  if (!isManagerRole(repo.session) && (state.loginInput || repo.session?.login) && !snap.jammerSuspected && !snap.coordinatesWithheld && snap.latitude != null) {
    TelemetryClient.recordGeo({
      login: repo.session?.login || state.loginInput,
      fio: repo.session?.displayName || '',
      role: repo.session?.role || '',
      lat: snap.latitude,
      lon: snap.longitude,
      accuracy: snap.accuracyMeters,
      address: snap.fullAddress,
      eventType: 'LOGIN_GEO'
    });
  }
}

async function requestGeoOnLogin() {
  try {
    state.geoSnapshot = await captureFreshGeoSnapshot({
      fastForLogin: true,
      maxWaitMs: 4000,
      onAddressResolved: (enriched) => {
        if (!enriched) return;
        state.geoSnapshot = enriched;
        if (state.screen === 'DETAIL') patchDetailGeoInPlace();
        reportGeoCaptured(enriched);
      }
    });
    state.locationStatus = 'READY';
    state.loginError = null;
    state.loginDiagnostic = null;
    if (state.geoSnapshot?.addressResolved) reportGeoCaptured(state.geoSnapshot);
  } catch (err) {
    state.locationStatus = 'DENIED';
    state.loginError = err.message;
    state.loginDiagnostic = null;
    TelemetryClient.logEvent({
      eventType: 'GEO_DENIED',
      level: 'warn',
      login: state.loginInput || '',
      message: err?.message || 'Геолокация отклонена'
    });
  }
  render();
}

async function handleLoginSubmit(ev) {
  ev?.preventDefault();
  if (state.loginLoading) return;
  const cleanLogin = String(state.loginInput || '').trim();
  const cleanPass = String(state.passwordInput || '');
  if (!cleanLogin || !cleanPass) {
    state.loginError = 'Укажите логин или E-mail и пароль';
    render();
    return;
  }
  const consentChk = document.getElementById('privacy-consent-chk');
  if (consentChk && !consentChk.checked) {
    state.loginError = 'Подтвердите согласие на обработку персональных данных (152-ФЗ)';
    render();
    return;
  }
  acceptPrivacyNotice();

  const portalBaseUrl = resolvePortalBaseUrl();
  if (!portalBaseUrl && state.locationStatus !== 'READY') {
    await requestGeoOnLogin();
    if (state.locationStatus !== 'READY') return;
  }

  state.loginLoading = true;
  state.loginError = null;
  state.loginVpnHint = false;
  state.loginDiagnostic = null;
  state.forcedLogoutMessage = null;
  render();

  try {
    if (portalBaseUrl) {
      let portalAuth = null;
      try {
        portalAuth = await ManagerApiClient.appAuth(portalBaseUrl, cleanLogin, cleanPass);
      } catch (portalErr) {
        if (portalErr?.isAuthRejected) {
          throw portalErr;
        }
        // VPS temporarily unreachable -> fall through to direct engineer login
      }

      if (portalAuth && (portalAuth.role === 'manager' || portalAuth.role === 'admin') && portalAuth.token) {
        const u = portalAuth.user || {};
        const portalSession = repo.setPortalSession({
          login: u.username || cleanLogin,
          password: cleanPass,
          displayName: u.displayName || u.username || cleanLogin,
          role: portalAuth.role,
          portalToken: portalAuth.token,
          portalBaseUrl,
          canSwitchToEngineer: Boolean(u.canSwitchToEngineer || portalAuth.role === 'admin'),
          hasIntraSession: Boolean(u.hasIntraSession || portalAuth.authMode === 'intraservice'),
          userId: Number(portalAuth.intraUserId || 0) || 0,
          rememberMe: state.rememberMe
        });
        state.loginLoading = false;
        state.screen = 'MANAGER_PORTAL';
        TelemetryClient.logEvent({
          eventType: 'MANAGER_LOGIN_SUCCESS',
          login: portalSession.login,
          fio: portalSession.displayName,
          message: `Вход в Отдел менеджера (${portalSession.role})`
        });
        managerPortal.setSession(portalSession);
        render();
        managerPortal.activate(portalSession);
        return;
      }
    }

    // Engineer path requires GPS enabled
    if (state.locationStatus !== 'READY') {
      state.loginLoading = false;
      await requestGeoOnLogin();
      if (state.locationStatus !== 'READY') return;
      state.loginLoading = true;
      render();
    }

    const session = await repo.login(cleanLogin, cleanPass, state.rememberMe);
    state.screen = 'LIST';
    state.loginLoading = false;
    state.buckets = emptyBucketsFromCache();
    state.tickets = state.buckets[state.selectedTab] || [];
    TelemetryClient.logEvent({
      eventType: 'LOGIN_SUCCESS',
      login: session.login,
      fio: session.displayName,
      message: 'Успешная авторизация'
    });
    if (
      !isManagerRole(session) &&
      !isManagerRole(repo.session) &&
      state.geoSnapshot?.latitude != null &&
      state.geoSnapshot?.longitude != null &&
      !state.geoSnapshot?.jammerSuspected &&
      !state.geoSnapshot?.coordinatesWithheld
    ) {
      TelemetryClient.recordGeo({
        login: session.login,
        fio: session.displayName,
        role: session.role || '',
        lat: state.geoSnapshot.latitude,
        lon: state.geoSnapshot.longitude,
        accuracy: state.geoSnapshot.accuracyMeters,
        address: state.geoSnapshot.fullAddress,
        eventType: 'LOGIN'
      });
    }
    await refreshOutboxState();
    maybeOfferFirstNotifPrompt();
    render();
    loadTickets(false);
  } catch (err) {
    state.loginLoading = false;
    state.loginError = err.message || 'Не удалось выполнить вход';
    state.loginVpnHint = Boolean(err.isVpnSuspected);
    state.loginDiagnostic = err.diagnostic || null;
    TelemetryClient.logEvent({
      eventType: 'LOGIN_ERROR',
      level: 'error',
      login: cleanLogin,
      message: state.loginError,
      details: { diagnostic: state.loginDiagnostic, status: err.status || 0 }
    });
    render();
  }
}

function maybeOfferFirstNotifPrompt() {
  if (getNotifPermState() === 'default' && !localStorage.getItem('intra_pwa_notif_prompt_seen') && !state.modal) {
    state.modal = { kind: 'NOTIF_FIRST_PROMPT' };
    renderModal();
  }
}

async function loadTickets(isRefresh = false) {
  if (!repo.session) return;
  const activeTab = state.selectedTab || 'IN_WORK';
  const currentList = state.buckets[activeTab] || [];
  if (isRefresh) {
    state.listRefreshing = true;
  } else if (currentList.length === 0) {
    state.listLoading = true;
  } else {
    state.listRefreshing = true;
  }
  state.listError = null;
  state.listVpnHint = false;
  state.listDiagnostic = null;
  if (!patchListUiInPlace()) render();

  if (state.outboxCount > 0 && navigator.onLine !== false) {
    syncOutboxWithUi();
  }

  try {
    let notifDoneForWave = false;
    const buckets = await repo.loadAllTicketBuckets({
      onProgress: (partialBuckets, { isPartial } = {}) => {
        if (!repo.session) return;
        state.buckets = partialBuckets;
        state.tickets = partialBuckets[state.selectedTab] || [];
        state.listLoading = false;
        state.listRefreshing = Boolean(isPartial);
        state.lastUpdatedTime = formatLocalDateTime();
        state.listError = null;
        state.listVpnHint = false;
        state.listDiagnostic = null;
        if (!notifDoneForWave) {
          notifDoneForWave = true;
          processWebNotificationsForTickets(repo.session.userId, partialBuckets.IN_WORK).catch(() => {});
        }
        if (state.screen === 'LIST') {
          if (!patchListUiInPlace()) render();
        }
      }
    });
    state.buckets = buckets;
    state.tickets = buckets[state.selectedTab] || [];
    state.lastUpdatedTime = formatLocalDateTime();
    state.listError = null;
    state.listVpnHint = false;
    state.listDiagnostic = null;
    if (!isManagerRole(repo.session)) {
      TelemetryClient.syncTicketsSnapshot({
        login: repo.session.login,
        fio: repo.session.displayName,
        role: repo.session.role || '',
        buckets
      });
    }
  } catch (err) {
    state.listError = err.message || 'Не удалось загрузить заявки';
    state.listVpnHint = Boolean(err.isVpnSuspected);
    state.listDiagnostic = err.diagnostic || null;
    TelemetryClient.logEvent({
      eventType: 'LIST_LOAD_ERROR',
      level: 'error',
      login: repo.session?.login || '',
      fio: repo.session?.displayName || '',
      message: state.listError,
      details: { diagnostic: state.listDiagnostic, status: err.status || 0 }
    });
  } finally {
    state.listLoading = false;
    state.listRefreshing = false;
    await refreshOutboxState();
    if (state.screen === 'LIST') {
      if (!patchListUiInPlace()) render();
    } else {
      render();
    }
  }
}

async function syncOutboxWithUi({ forceManual = false } = {}) {
  if (state.isSyncingOutbox) return;
  state.isSyncingOutbox = true;
  render();
  const count = await repo.syncPendingOutboxNow({ forceManual });
  state.isSyncingOutbox = false;
  await refreshOutboxState();
  if (count > 0) {
    showToast(`Отправлено из очереди: ${count}`, 'success');
    await loadTickets(true);
  } else {
    render();
  }
}

function restoreDraftFromOutbox(queued) {
  if (!queued) return;
  state.commentText = queued.userComment || '';
  state.counterValue = queued.counterValue || '';
  state.counterSourceLabel = queued.counterValue ? 'MANUAL' : '';
  state.colorCounterValue = queued.colorCounterValue || '';
  state.showColorCounter = Boolean(queued.colorCounterValue);
  state.counterEditedByUser = Boolean(queued.counterValue);
  state.colorCounterEditedByUser = Boolean(queued.colorCounterValue);
  state.serialEditedByUser = Boolean(queued.serialNumber);
  updateSerialWithTicketCheck(queued.serialNumber || '', queued.serialNumber ? 'MANUAL' : '');
  state.postponeDeadline = Boolean(queued.postponeDeadline);
  state.markAsRepaired = Boolean(queued.newStatusId && !queued.postponeDeadline);
  state.noAccess = Boolean(queued.noAccess);
  if (Array.isArray(queued.partItems) && queued.partItems.length > 0) {
    state.partItems = queued.partItems.map((r) => ({
      partNumber: String(r?.partNumber || ''),
      ut: String(r?.ut || ''),
      quantity: String(r?.quantity || '')
    }));
    state.partsEdited = true;
    state.isPartsExpanded = true;
  }
  if (queued.selectedWarehouseOption) {
    state.selectedWarehouseOption = { ...queued.selectedWarehouseOption };
    state.warehouseManualOverride = true;
    state.warehouseAutoSelected = false;
  }
  if (state.pendingPhotos.length === 0) {
    state.pendingPhotos = (queued.photos || []).map((p) => {
      const blob = p.blob instanceof Blob ? p.blob : new Blob([p.blob], { type: 'image/jpeg' });
      return {
        id: p.id || String(Math.random()),
        blob,
        url: URL.createObjectURL(blob),
        nameWithoutExt: p.nameWithoutExt,
        sizeBytes: blob.size,
        documentType: p.documentType || 'AVR',
        createdAtEpochMs: queued.recordedAtEpochMs || Date.now()
      };
    });
  }
}

function resetDetailDraftState() {
  state.markAsRepaired = false;
  state.commentText = '';
  state.pendingPhotos = [];
  state.counterValue = '';
  state.counterSourceLabel = '';
  state.colorCounterValue = '';
  state.showColorCounter = false;
  state.counterEditedByUser = false;
  state.colorCounterEditedByUser = false;
  state.serialEditedByUser = false;
  updateSerialWithTicketCheck('', '');
  state.ocrSnapshotsByKey = {};
  state.ocrAttemptedNoCounter = false;
  state.noAccess = false;
  state.postponeDeadline = false;
  state.partItems = [{ partNumber: '', ut: '', quantity: '' }];
  state.partsEdited = false;
  state.selectedWarehouseOption = null;
  state.warehouseAutoSelected = false;
  state.warehouseManualOverride = false;
  state.saveActionMessage = null;
}

async function cancelDeferredSend() {
  if (!repo.session || !state.currentTaskId) return;
  await StorageService.removeOutboxEntry(repo.session.userId, state.currentTaskId);
  await refreshOutboxState();
  revokePendingUrls();
  resetDetailDraftState();
  if (state.detail) syncCustomFieldsStateFromDetail(state.detail);
  showToast('Отложенная отправка отменена, черновик очищен', 'info');
  render();
}

async function openTicketDetail(taskId) {
  revokePendingUrls();
  TelemetryClient.logEvent({
    eventType: 'TICKET_OPEN',
    login: repo.session?.login || '',
    fio: repo.session?.displayName || '',
    message: `Открытие заявки #${taskId}`,
    details: { taskId }
  });
  const cachedPreview = repo.getCachedDetailPreview(taskId);
  ensureHistoryGuard();
  state.screen = 'DETAIL';
  state.currentTaskId = taskId;
  state.detailLoading = cachedPreview == null;
  state.detailError = null;
  state.detail = cachedPreview;
  resetDetailDraftState();
  state.isTransitioningStatus = false;
  state.serverOcrSignature = '';
  state.serverOcrRunning = false;
  state.serverOcrCropTarget = null;
  state.ocrTemplates = [];
  state.lastManualCrop = null;
  state.isInfoExpanded = true;
  state.isDocsExpanded = true;
  state.isHistoryExpanded = false;
  state.historyShowAll = false;
  state.isGeoExpanded = false;
  state.isPartsExpanded = false;
  state.isWarehouseExpanded = true;
  state.otherWarehouse = false;
  state.warehouseSelectionState = null;
  state.savingStage = '';
  state.activeStatusTooltip = null;

  const queued = state.outboxByTaskId.get(taskId);
  if (cachedPreview) {
    hydrateServerImageThumbs(cachedPreview.attachments || []);
    syncCustomFieldsStateFromDetail(cachedPreview);
  }
  if (queued) {
    restoreDraftFromOutbox(queued);
  }
  render();

  refreshDetailGeo();
  await reloadDetailPreservingEdits();
}

async function reloadDetailPreservingEdits({ forceRefresh = false } = {}) {
  const taskId = state.currentTaskId;
  if (!taskId) return;
  state.detailLoading = state.detail == null;
  render();

  try {
    const detail = await repo.loadTicketDetailFast(taskId, { forceRefresh });
    if (state.currentTaskId !== taskId) return;
    state.detail = detail;
    if (!state.detail.canSetRepaired) state.markAsRepaired = false;
    hydrateServerImageThumbs(state.detail.attachments);
    syncCustomFieldsStateFromDetail(state.detail);
    if (state.serialNumber) {
      updateSerialWithTicketCheck(state.serialNumber, state.serialSourceLabel);
    }
    const queued = state.outboxByTaskId.get(taskId);
    if (queued) {
      restoreDraftFromOutbox(queued);
    }
  } catch (err) {
    if (state.currentTaskId === taskId) {
      state.detailError = err.message || 'Ошибка загрузки заявки';
    }
  } finally {
    if (state.currentTaskId === taskId) {
      state.detailLoading = false;
      render();
      if (state.detail) {
        prefetchOcrTemplatesForModel(state.detail?.customFieldsMeta?.deviceModel || '');
        runServerAttachmentsOcrIfNeeded(state.detail);
      }
    }
  }
}

async function prefetchOcrTemplatesForModel(rawModel) {
  const model = normalizePrinterModel(rawModel);
  const key = model.toLowerCase() || '_generic_';
  if (ocrTemplatesModelCache.has(key)) {
    state.ocrTemplates = ocrTemplatesModelCache.get(key) || [];
    return state.ocrTemplates;
  }
  const loaded = await TelemetryClient.fetchOcrTemplates({ printerModel: model });
  if (loaded.length > 0) {
    ocrTemplatesModelCache.set(key, loaded);
    state.ocrTemplates = loaded;
  }
  return loaded;
}

async function ensureOcrTemplatesLoaded() {
  if (Array.isArray(state.ocrTemplates) && state.ocrTemplates.length > 0) return state.ocrTemplates;
  return prefetchOcrTemplatesForModel(state.detail?.customFieldsMeta?.deviceModel || '');
}

function ocrPriorityOf(docType) {
  const idx = OCR_DOC_PRIORITY.indexOf(String(docType || '').toUpperCase());
  return idx >= 0 ? idx : OCR_DOC_PRIORITY.length;
}

function shouldScanDocumentForPriority(docType) {
  const dt = String(docType || '').toUpperCase();
  if (dt === 'TEST_LIST') return true;
  const resolved = resolvePriorityOcrFields(Object.values(state.ocrSnapshotsByKey || {}));
  const myPrio = ocrPriorityOf(dt);
  const bwNeed = !state.counterEditedByUser && (!resolved.bwCounter || ocrPriorityOf(resolved.bwCounter.docType) > myPrio);
  const colorNeed = !state.colorCounterEditedByUser && (!resolved.colorCounter || ocrPriorityOf(resolved.colorCounter.docType) > myPrio);
  const serialNeed = !state.serialEditedByUser && (!resolved.serialNumber || ocrPriorityOf(resolved.serialNumber.docType) > myPrio);
  return bwNeed || colorNeed || serialNeed || dt === 'AVR';
}

function docSourceCode(docType) {
  if (docType === 'TEST_LIST') return 'AUTO_TEST_LIST';
  if (docType === 'CONFIG_LIST') return 'AUTO_CONFIG_LIST';
  return 'AUTO_AVR';
}

function reconcileDocumentOcrFields() {
  const snaps = Object.values(state.ocrSnapshotsByKey || {});
  const resolved = resolvePriorityOcrFields(snaps);
  const anyScanned = snaps.length > 0;

  if (!state.counterEditedByUser) {
    if (resolved.bwCounter?.match?.value) {
      state.counterValue = TaskSaveValidator.normalizeCounterDigits(resolved.bwCounter.match.value);
      state.counterSourceLabel = docSourceCode(resolved.bwCounter.docType);
    } else {
      const initBw = TaskSaveValidator.normalizeCounterDigits(state.detail?.customFieldsMeta?.initialBwCounter || '');
      if (TaskSaveValidator.isValidCounter(initBw)) {
        state.counterValue = initBw;
        state.counterSourceLabel = 'SERVER_FIELD';
      } else {
        state.counterValue = '';
        state.counterSourceLabel = '';
      }
    }
  }
  state.ocrAttemptedNoCounter = anyScanned && !TaskSaveValidator.isValidCounter(state.counterValue);

  if (!state.colorCounterEditedByUser) {
    if (resolved.colorCounter?.match?.value) {
      state.colorCounterValue = TaskSaveValidator.normalizeCounterDigits(resolved.colorCounter.match.value);
      state.showColorCounter = true;
    } else {
      const initCol = TaskSaveValidator.normalizeCounterDigits(state.detail?.customFieldsMeta?.initialColorCounter || '');
      if (TaskSaveValidator.isValidCounter(initCol)) {
        state.colorCounterValue = initCol;
        state.showColorCounter = true;
      } else {
        state.colorCounterValue = '';
      }
    }
  }

  if (!state.serialEditedByUser) {
    if (resolved.serialNumber?.match?.value) {
      updateSerialWithTicketCheck(resolved.serialNumber.match.value, docSourceCode(resolved.serialNumber.docType));
    } else {
      state.serialNumber = '';
      state.serialSourceLabel = '';
      state.serialMatchesTicket = null;
      state.serialMatchNote = '';
    }
  }
}

async function runServerAttachmentsOcrIfNeeded(detail) {
  if (!detail || state.currentTaskId !== detail.id) return;
  const needCounter = !state.counterValue && !state.counterEditedByUser;
  const needSerial = !state.serialNumber && !state.serialEditedByUser;
  if (!needCounter && !needSerial) return;

  const priorityOrder = ['TEST_LIST', 'CONFIG_LIST', 'AVR'];
  const orderedDocs = [];
  for (const docType of priorityOrder) {
    for (const att of (detail.attachments || [])) {
      if (att.isImage && PhotoDocumentTypeLock.detectTypeFromFileName(att.name) === docType) {
        orderedDocs.push({ docType, att });
      }
    }
  }
  if (orderedDocs.length === 0) return;

  const sig = `${detail.id}|${orderedDocs.map((x) => x.att.id).join(',')}`;
  if (state.serverOcrSignature === sig || state.serverOcrRunning) return;
  state.serverOcrSignature = sig;

  if (serverOcrResultCache.has(sig)) {
    const cached = serverOcrResultCache.get(sig);
    for (const snap of (cached?.snapshots || [])) {
      state.ocrSnapshotsByKey[snap.key] = snap;
    }
    reconcileDocumentOcrFields();
    if (cached?.cropTarget && !state.serverOcrCropTarget) {
      state.serverOcrCropTarget = cached.cropTarget;
    }
    if (isTextFieldFocused()) {
      patchDetailOcrInPlace();
    } else {
      render();
    }
    return;
  }

  state.serverOcrRunning = true;
  if (isTextFieldFocused()) {
    patchDetailOcrInPlace();
  } else {
    render();
  }

  const collectedSnaps = [];
  let anyOffline = false;
  try {
    const templates = await ensureOcrTemplatesLoaded();
    for (const { docType, att } of orderedDocs) {
      if (state.currentTaskId !== detail.id) break;
      if (!shouldScanDocumentForPriority(docType) && state.serverOcrCropTarget) continue;

      let blob;
      try {
        blob = await repo.fetchAttachmentBlob(att.id);
      } catch {
        continue;
      }
      if (!blob || state.currentTaskId !== detail.id) break;
      if (!state.serverOcrCropTarget || docType === 'AVR') {
        const prevUrl = state.serverOcrCropTarget?.url;
        if (prevUrl) {
          try { URL.revokeObjectURL(prevUrl); } catch {}
        }
        state.serverOcrCropTarget = { blob, url: URL.createObjectURL(blob), documentType: docType };
      }

      const res = await runAvrOcrAnalysis(blob);
      if (state.currentTaskId !== detail.id) break;
      if (res?.offline) {
        anyOffline = true;
        continue;
      }

      const snap = extractEnhancedOcrFields({
        key: `srv_${att.id}`,
        normalizedBoxes: res?.normalizedBoxes || [],
        clusteredLines: res?.lines || [],
        baseCounter: res?.counter || null,
        baseCounterBox: res?.counterBox || null,
        baseSerial: res?.serial || null,
        docType,
        templates
      });
      state.ocrSnapshotsByKey[snap.key] = snap;
      collectedSnaps.push(snap);
      reconcileDocumentOcrFields();
    }
    if (anyOffline && collectedSnaps.length === 0) {
      state.serverOcrSignature = '';
    } else if (!anyOffline && (collectedSnaps.length > 0 || state.serverOcrCropTarget)) {
      serverOcrResultCache.set(sig, {
        snapshots: collectedSnaps,
        cropTarget: state.serverOcrCropTarget
      });
    }
  } finally {
    if (state.currentTaskId === detail.id) {
      state.serverOcrRunning = false;
      if (isTextFieldFocused()) {
        patchDetailOcrInPlace();
      } else {
        render();
      }
    }
  }
}

async function performIntermediateTransition(statusId, statusName) {
  if (state.isTransitioningStatus || state.isSaving || !state.detail) return;
  state.isTransitioningStatus = true;
  state.saveActionMessage = null;
  render();
  try {
    await repo.transitionTicketStatus(state.detail.id, statusId);
    showToast(`Статус обновлён: ${statusName}`, 'success');
    await reloadDetailPreservingEdits({ forceRefresh: true });
  } catch (err) {
    showToast(err.message || `Не удалось перевести в «${statusName}»`, 'error');
  } finally {
    state.isTransitioningStatus = false;
    render();
  }
}

async function refreshDetailGeo() {
  state.geoLoading = true;
  state.geoError = null;
  if (state.screen === 'DETAIL') {
    patchDetailGeoInPlace();
  }
  try {
    state.geoSnapshot = await captureFreshGeoSnapshot();
    state.locationStatus = 'READY';
  } catch (err) {
    state.geoError = err.message || 'Не удалось определить геолокацию';
  } finally {
    state.geoLoading = false;
    if (state.screen === 'DETAIL') {
      patchDetailGeoInPlace();
    }
  }
}

function revokePendingUrls() {
  for (const p of state.pendingPhotos) {
    if (p.url) URL.revokeObjectURL(p.url);
  }
}

function triggerPhotoInput({ preferCamera = true, preselectedType = null }) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.style.display = 'none';
  if (preferCamera) {
    input.capture = 'environment';
  } else {
    input.multiple = true;
  }
  const cleanupInput = () => {
    window.removeEventListener('focus', onFocusCleanup);
    if (input.parentNode) {
      try { input.parentNode.removeChild(input); } catch {}
    }
  };
  const onFocusCleanup = () => {
    setTimeout(() => {
      if (!input.files || input.files.length === 0) cleanupInput();
    }, 600);
  };
  document.body.appendChild(input);
  window.addEventListener('focus', onFocusCleanup, { once: true });
  input.onchange = async () => {
    const files = Array.from(input.files || []).slice(0, 5);
    cleanupInput();
    if (files.length === 0) return;

    if (files.length > 1 && preselectedType) {
      showToast(`Обработка фото (${files.length})...`, 'info');
      const meta = PHOTO_DOC_TYPES[preselectedType];
      const needOcr = shouldScanDocumentForPriority(preselectedType);
      let firstOcrId = null;
      for (const file of files) {
        try {
          const processed = await processCapturedDocument(file);
          const blob = processed.variants.SCAN_BW;
          const photoId = `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const runOnThis = needOcr && !firstOcrId;
          state.pendingPhotos.push({
            id: photoId,
            blob,
            url: URL.createObjectURL(blob),
            nameWithoutExt: `${meta.filePrefix}_task${state.currentTaskId}_${Date.now()}`,
            sizeBytes: blob.size,
            documentType: preselectedType,
            createdAtEpochMs: Date.now(),
            ocrRunning: runOnThis
          });
          if (runOnThis) firstOcrId = photoId;
        } catch {
          // Skip broken image
        }
      }
      render();
      if (firstOcrId) {
        runOcrForDocumentPhoto(firstOcrId, { promptManualIfMissing: preselectedType === 'AVR' });
      }
      return;
    }

    const file = files[0];
    showToast('Обработка скана...', 'info');
    try {
      const processed = await processCapturedDocument(file);
      const variants = processed.variants;
      const previewUrls = {
        SCAN_BW: URL.createObjectURL(variants.SCAN_BW),
        COLOR: URL.createObjectURL(variants.COLOR),
        ORIGINAL: URL.createObjectURL(variants.ORIGINAL)
      };
      state.modal = {
        kind: 'PHOTO_REVIEW',
        variants,
        previewUrls,
        selectedVariant: 'SCAN_BW',
        selectedDocType: preselectedType,
        remainingFiles: files.slice(1)
      };
      renderModal();
    } catch {
      showToast('Не удалось обработать изображение', 'error');
    }
  };
  input.click();
}

function openDocTypeBeforeCaptureModal({ preferCamera = true }) {
  state.modal = {
    kind: 'CHOOSE_DOC_BEFORE_CAPTURE',
    preferCamera
  };
  renderModal();
}

async function confirmPhotoReviewModal() {
  const m = state.modal;
  if (!m || m.kind !== 'PHOTO_REVIEW') return;
  const docType = m.selectedDocType;
  if (!docType) {
    showToast('Выберите тип документа', 'error');
    return;
  }
  const blob = m.variants[m.selectedVariant] || m.variants.SCAN_BW;
  const remaining = Array.isArray(m.remainingFiles) ? m.remainingFiles : [];
  Object.values(m.previewUrls).forEach((u) => URL.revokeObjectURL(u));
  state.modal = null;
  renderModal();

  const meta = PHOTO_DOC_TYPES[docType];
  const photoId = `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const shouldRunOcr = shouldScanDocumentForPriority(docType);
  const entry = {
    id: photoId,
    blob,
    url: URL.createObjectURL(blob),
    nameWithoutExt: `${meta.filePrefix}_task${state.currentTaskId}_${Date.now()}`,
    sizeBytes: blob.size,
    documentType: docType,
    createdAtEpochMs: Date.now(),
    ocrRunning: shouldRunOcr
  };
  state.pendingPhotos.push(entry);
  render();

  if (remaining.length > 0) {
    for (const extraFile of remaining) {
      try {
        const processed = await processCapturedDocument(extraFile);
        const extraBlob = processed.variants[m.selectedVariant] || processed.variants.SCAN_BW;
        state.pendingPhotos.push({
          id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          blob: extraBlob,
          url: URL.createObjectURL(extraBlob),
          nameWithoutExt: `${meta.filePrefix}_task${state.currentTaskId}_${Date.now()}`,
          sizeBytes: extraBlob.size,
          documentType: docType,
          createdAtEpochMs: Date.now(),
          ocrRunning: false
        });
      } catch {
        // Ignore single file error
      }
    }
    render();
  }

  if (shouldRunOcr) {
    runOcrForDocumentPhoto(photoId, { promptManualIfMissing: docType === 'AVR' });
  }
}

async function runOcrForDocumentPhoto(photoId, { promptManualIfMissing = false } = {}) {
  const photo = state.pendingPhotos.find((p) => p.id === photoId);
  if (!photo) return;
  const docLabel = PHOTO_DOC_TYPES[photo.documentType]?.shortTitle || 'документа';
  if (promptManualIfMissing) {
    showToast('Распознавание счётчика и S/N...', 'info');
  }
  const templates = await ensureOcrTemplatesLoaded();
  const res = await runAvrOcrAnalysis(photo.blob);
  const target = state.pendingPhotos.find((p) => p.id === photoId);
  if (target) target.ocrRunning = false;

  const prevBw = state.counterValue;
  const prevColor = state.colorCounterValue;
  const prevSn = state.serialNumber;
  const snap = extractEnhancedOcrFields({
    key: photoId,
    normalizedBoxes: res?.normalizedBoxes || [],
    clusteredLines: res?.lines || [],
    baseCounter: res?.counter || null,
    baseCounterBox: res?.counterBox || null,
    baseSerial: res?.serial || null,
    docType: photo.documentType,
    templates
  });
  state.ocrSnapshotsByKey[photoId] = snap;
  reconcileDocumentOcrFields();

  if (state.counterValue && state.counterValue !== prevBw) {
    showToast(`Распознан счётчик (${docLabel}): ${groupThousands(state.counterValue)}`, 'success');
  }
  if (state.colorCounterValue && state.colorCounterValue !== prevColor) {
    showToast(`Распознан цветной счётчик (${docLabel}): ${groupThousands(state.colorCounterValue)}`, 'success');
  }
  if (state.serialNumber && state.serialNumber !== prevSn) {
    showToast(`Распознан S/N (${docLabel}): ${state.serialNumber}`, 'success');
  }
  render();

  if (promptManualIfMissing && !state.counterValue && !isSkipTestAndCounter()) {
    if (!res.offline) {
      openManualCounterModal('Не удалось автоматически распознать счётчик по тест-листу, листу конфигурации и АВР. Введите вручную или выделите область.');
    } else {
      openManualCounterModal(OCR_OFFLINE_FALLBACK_MESSAGE);
    }
  }
}

function openManualCounterModal(hint = '', isColor = false) {
  state.modal = {
    kind: 'COUNTER_MANUAL',
    isColor: Boolean(isColor),
    value: isColor ? (state.colorCounterValue || '') : (state.counterValue || ''),
    hint
  };
  renderModal();
}

function openCropCounterModal() {
  const avrPhoto = state.pendingPhotos.find((p) => p.documentType === 'AVR') ||
    state.pendingPhotos.find((p) => p.documentType === 'TEST_LIST' || p.documentType === 'CONFIG_LIST') ||
    state.serverOcrCropTarget;
  if (!avrPhoto) {
    showToast('Сначала приложите фото документа', 'error');
    return;
  }
  const savedTpl = StorageService.loadAvrCropRoiTemplate();
  state.modal = {
    kind: 'COUNTER_CROP',
    photoUrl: avrPhoto.url,
    photoBlob: avrPhoto.blob,
    rect: savedTpl || { x: 0.48, y: 0.25, w: 0.44, h: 0.18 },
    rememberTemplate: true,
    recognizing: false
  };
  renderModal();
}

function openManualSerialModal() {
  state.modal = {
    kind: 'SERIAL_MANUAL',
    value: state.serialNumber || ''
  };
  renderModal();
}

async function openSerialCameraScanner() {
  state.modal = {
    kind: 'SERIAL_SCANNER',
    statusText: 'Наведите камеру на штрихкод или серийный номер (S/N)...',
    foundSerial: '',
    stream: null,
    ocrBusy: false
  };
  renderModal();

  if (!navigator.mediaDevices?.getUserMedia) {
    if (state.modal?.kind === 'SERIAL_SCANNER') {
      state.modal.statusText = 'Живая камера недоступна - введите S/N вручную';
      renderModal();
    }
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    if (!state.modal || state.modal.kind !== 'SERIAL_SCANNER') {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    state.modal.stream = stream;
    const videoEl = document.getElementById('serial-scan-video');
    if (videoEl) {
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
    }

    const zxing = await getZxingBrowser();
    if (zxing && zxing.BrowserMultiFormatReader && videoEl) {
      const reader = new zxing.BrowserMultiFormatReader();
      const controls = await reader.decodeFromVideoElement(videoEl, (res) => {
        if (res && state.modal?.kind === 'SERIAL_SCANNER') {
          const text = String(res.getText() || '').trim();
          const parsed = extractSerialFromLines([], [text]);
          if (parsed?.serialNumber) {
            state.modal.foundSerial = parsed.serialNumber;
            state.modal.statusText = `Найден штрихкод: ${parsed.serialNumber}`;
            renderModal();
          }
        }
      });
      if (!state.modal || state.modal.kind !== 'SERIAL_SCANNER') {
        try { controls?.stop?.(); } catch {}
        return;
      }
      state.modal.zxingControls = controls;
    }
  } catch {
    if (state.modal?.kind === 'SERIAL_SCANNER') {
      state.modal.statusText = 'Нет доступа к камере. Введите S/N вручную.';
      renderModal();
    }
  }
}

function stopSerialScannerModal() {
  if (state.modal?.kind === 'SERIAL_SCANNER') {
    try { state.modal.zxingControls?.stop?.(); } catch {}
    state.modal.stream?.getTracks?.().forEach((t) => t.stop());
  }
  state.modal = null;
  renderModal();
}

async function captureFrameAndOcrSerial() {
  const m = state.modal;
  if (!m || m.kind !== 'SERIAL_SCANNER' || m.ocrBusy) return;
  const videoEl = document.getElementById('serial-scan-video');
  if (!videoEl || videoEl.videoWidth === 0) return;

  m.ocrBusy = true;
  m.statusText = 'Распознавание серийного номера...';
  renderModal();

  const c = document.createElement('canvas');
  c.width = videoEl.videoWidth;
  c.height = videoEl.videoHeight;
  c.getContext('2d').drawImage(videoEl, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  const res = await runAvrOcrAnalysis(blob);
  m.ocrBusy = false;
  if (res.serial?.serialNumber) {
    m.foundSerial = res.serial.serialNumber;
    m.statusText = `Считан S/N: ${m.foundSerial}`;
  } else if (res.offline) {
    m.statusText = OCR_OFFLINE_FALLBACK_MESSAGE;
  } else {
    m.statusText = 'S/N не распознан - приблизьте камеру или введите вручную';
  }
  renderModal();
}

async function openAttachmentPreview(att) {
  if (!att.isImage) {
    showToast(`Скачивание файла ${att.name}...`, 'info');
  }
  try {
    const blobUrl = await repo.fetchAttachmentBlobUrl(att.id);
    if (att.isImage) {
      state.modal = { kind: 'IMAGE_PREVIEW', title: att.name, url: blobUrl, ownedUrl: true };
      renderModal();
    } else {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = att.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }
  } catch (err) {
    showToast(err.message || 'Не удалось открыть файл', 'error');
  }
}

function syncCustomFieldsStateFromDetail(detail) {
  const meta = detail?.customFieldsMeta;
  if (!meta) return;
  if (!state.partsEdited) {
    const parsed = parsePartRowsFromFields(meta);
    state.partItems = parsed;
    if (parsed.some((r) => r.partNumber || r.ut || r.quantity || isPartRowIncomplete(r))) {
      state.isPartsExpanded = true;
    }
  }
  const wField = meta.warehouseField;
  const rawSaved = wField ? (meta.initialFieldValues?.[wField.id] || '') : '';
  const wState = WarehouseSelectorLogic.resolveSelection({
    warehouseField: wField,
    currentRawValue: rawSaved,
    engineerDisplayName: repo.session?.displayName || '',
    otherWarehouse: state.otherWarehouse,
    previousSelection: state.selectedWarehouseOption,
    manualOverride: state.warehouseManualOverride
  });
  state.otherWarehouse = state.otherWarehouse || wState.shouldEnableOtherWarehouse;
  state.warehouseSelectionState = wState;
  state.selectedWarehouseOption = wState.selectedOption;
  state.warehouseAutoSelected = wState.autoSelected;

  if (!state.counterEditedByUser && !state.counterValue && meta.initialBwCounter) {
    state.counterValue = meta.initialBwCounter;
    state.counterSourceLabel = 'SERVER_FIELD';
  }
  if (!state.colorCounterEditedByUser && !state.colorCounterValue && meta.initialColorCounter) {
    state.colorCounterValue = meta.initialColorCounter;
    state.showColorCounter = true;
  }
}

function isSkipTestAndCounter() {
  return Boolean(state.noAccess || state.postponeDeadline);
}

async function handleSaveTicket() {
  if (state.isSaving || !state.detail) return;
  const detail = state.detail;

  const isSpv = Boolean(state.postponeDeadline);
  const shouldApplyRepaired = !isSpv && !Boolean(detail.isCurrentlyRepaired);
  const readiness = TaskSaveValidator.evaluate({
    pendingPhotos: state.pendingPhotos,
    existingAttachments: detail.attachments,
    counterValue: state.counterValue,
    hasChanges: computeHasChanges(),
    skipTestListAndCounter: isSkipTestAndCounter(),
    requireRepaired: false,
    isRepairedSelected: true,
    hasIncompletePartRows: hasIncompletePartRows(state.partItems)
  });

  if (!readiness.isReadyToSave) {
    const missing = readiness.missingItems();
    showToast(missing.length ? `Необходимо: ${missing.join(', ')}` : 'Нет изменений для сохранения', 'error');
    return;
  }

  if (isSpv && detail.isCommentRequiredForSpv && !state.commentText.trim()) {
    showToast(`Для статуса «${detail.spvStatusName || 'Сервис печати восстановлен'}» обязателен комментарий`, 'error');
    return;
  }
  if (shouldApplyRepaired && detail.isCommentRequiredForRepaired && !state.commentText.trim()) {
    showToast(`Для статуса «${detail.repairedStatusName}» обязателен комментарий`, 'error');
    return;
  }

  state.isSaving = true;
  state.savingStage = isSpv ? 'Перевод в статус СПВ...' : 'Отправка в IntraService...';
  state.saveActionMessage = null;
  render();

  try {
    let newStatusId = null;
    if (isSpv) {
      newStatusId = detail.spvStatusId ?? await repo.resolveSpvStatusIdForSave(detail.id);
      if (newStatusId == null) {
        throw new Error('В системе не найден статус «Сервис печати восстановлен» (СПВ)');
      }
    } else if (shouldApplyRepaired) {
      newStatusId = detail.repairedStatusId;
      if (newStatusId == null) {
        newStatusId = await repo.resolveRepairedStatusIdForSave(detail.id);
      }
      if (newStatusId == null) {
        throw new Error('В системе не найден статус «Починил»');
      }
    }
    const cfPayload = buildCustomFieldsUpdatePayload({
      meta: detail.customFieldsMeta,
      partRows: state.partItems,
      warehouseOption: state.selectedWarehouseOption,
      includeWarehouse: Boolean(state.selectedWarehouseOption),
      counterValue: state.counterValue,
      colorCounterValue: state.colorCounterValue
    });
    const combinedUserComment = [
      state.commentText.trim(),
      ...cfPayload.fallbackCommentLines
    ].filter(Boolean).join('\n\n');

    const newStatusName = isSpv
      ? (detail.spvStatusName || 'Сервис печати восстановлен')
      : (shouldApplyRepaired ? (detail.repairedStatusName || REPAIRED_STATUS_NAME) : '');
    const result = await repo.saveTicketChanges({
      detail,
      newStatusId,
      newStatusName,
      postponeDeadline: isSpv,
      userComment: combinedUserComment,
      counterValue: state.counterValue,
      colorCounterValue: state.colorCounterValue,
      serialNumber: state.serialNumber,
      serialMatchNote: state.serialMatchNote,
      pendingPhotos: state.pendingPhotos,
      geoSnapshot: state.geoSnapshot,
      noAccess: state.noAccess,
      partItems: state.partItems,
      selectedWarehouseOption: state.selectedWarehouseOption,
      customFields: cfPayload.fieldValues,
      customFieldFallbackNames: cfPayload.comboNameFallbacks,
      numericCustomFieldKeys: cfPayload.numericFieldKeys,
      extraCustomFieldsCommentLines: cfPayload.humanFallbackLines
    });

    await refreshOutboxState();
    const learnedOcrItems = buildOcrLearningItemsOnSave({
      snapshots: Object.values(state.ocrSnapshotsByKey || {}),
      finalBwCounter: state.counterValue,
      finalColorCounter: state.colorCounterValue,
      finalSerial: state.serialNumber,
      manualCropRect: state.lastManualCrop?.rect || null,
      manualCropDocType: state.lastManualCrop?.docType || null
    });
    if (learnedOcrItems.length > 0) {
      const modelStr = normalizePrinterModel(detail?.customFieldsMeta?.deviceModel || '');
      TelemetryClient.learnOcrLayouts({
        login: repo.session?.login || '',
        ticketId: detail.id,
        printerModel: modelStr,
        items: learnedOcrItems
      });
      ocrTemplatesModelCache.delete(modelStr.trim().toLowerCase() || '_generic_');
    }
    TelemetryClient.logEvent({
      eventType: result.deferred ? 'TICKET_DEFERRED' : 'TICKET_SAVE',
      login: repo.session?.login || '',
      fio: repo.session?.displayName || '',
      message: result.deferred ? `Сохранено в офлайн-очередь #${detail.id}` : `Сохранена заявка #${detail.id}`,
      details: { taskId: detail.id, newStatusId }
    });
    if (
      !isManagerRole(repo.session) &&
      state.geoSnapshot?.latitude != null &&
      state.geoSnapshot?.longitude != null &&
      !state.geoSnapshot?.jammerSuspected &&
      !state.geoSnapshot?.coordinatesWithheld
    ) {
      TelemetryClient.recordGeo({
        login: repo.session?.login || '',
        fio: repo.session?.displayName || '',
        role: repo.session?.role || '',
        lat: state.geoSnapshot.latitude,
        lon: state.geoSnapshot.longitude,
        accuracy: state.geoSnapshot.accuracyMeters,
        address: state.geoSnapshot.fullAddress,
        eventType: 'TICKET_SAVE',
        ticketId: detail.id
      });
    }
    if (result.deferred) {
      showToast('Нет сети: отчёт сохранён в офлайн-очередь', 'info');
    } else if (isSpv) {
      showToast('Срок перенесён: статус «Сервис печати восстановлен» (СПВ)', 'success');
    } else {
      showToast('Изменения сохранены в IntraService', 'success');
    }

    revokePendingUrls();
    terminateOcrWorker();
    state.screen = 'LIST';
    if (result.movedToRepairedTab) {
      state.selectedTab = 'COMPLETED';
    }
    state.isSaving = false;
    state.savingStage = '';
    render();
    loadTickets(false);
  } catch (err) {
    state.isSaving = false;
    state.savingStage = '';
    state.saveActionMessage = err.message || 'Ошибка сохранения';
    if (err?.attachedFilesSaved) {
      revokePendingUrls();
      state.pendingPhotos = [];
      if (hasUserId(repo.session?.userId)) {
        StorageService.removeOutboxEntry(repo.session.userId, detail.id).catch(() => null);
      }
      repo.loadTicketDetailFast(detail.id, { forceRefresh: true })
        .then((fresh) => {
          if (state.screen === 'DETAIL' && state.currentTaskId === detail.id && fresh) {
            state.detail = fresh;
            render();
          }
        })
        .catch(() => null);
    }
    TelemetryClient.logEvent({
      eventType: 'TICKET_SAVE_ERROR',
      level: 'error',
      login: repo.session?.login || '',
      fio: repo.session?.displayName || '',
      message: state.saveActionMessage,
      details: {
        taskId: detail.id,
        httpCode: err?.status ?? '',
        noAccess: String(Boolean(state.noAccess)),
        ...(err?.saveDiagnostics || {}),
        diagnostic: err?.diagnostic || ''
      }
    });
    render();
    showToast(state.saveActionMessage, 'error');
  }
}

function computeHasChanges() {
  const hasPartRows = state.partItems.some(
    (r) => String(r?.partNumber || '').trim() || String(r?.ut || '').trim() || String(r?.quantity || '').trim()
  );
  return Boolean(
    state.pendingPhotos.length > 0 ||
    state.commentText.trim() ||
    state.markAsRepaired ||
    TaskSaveValidator.isValidCounter(state.counterValue) ||
    TaskSaveValidator.isValidCounter(state.colorCounterValue) ||
    state.serialNumber.trim() ||
    state.noAccess ||
    state.postponeDeadline ||
    state.partsEdited ||
    hasPartRows ||
    state.warehouseManualOverride ||
    state.selectedWarehouseOption != null
  );
}

function updateSaveBtnReadiness() {
  updateSaveBtnReadinessView({ state, isSkipTestAndCounter, computeHasChanges, render });
}

// ---------- Renderers ----------

function renderLogin() {
  return renderLoginHtml(state);
}

function bindListDynamicActions() {
  document.getElementById('search-show-all-btn')?.addEventListener('click', () => {
    state.searchScopedToTab = false;
    if (!patchListUiInPlace()) render();
  });
  document.getElementById('enable-notif-btn')?.addEventListener('click', () => {
    requestNotificationPermissionSync(true);
  });
  document.getElementById('empty-refresh-btn')?.addEventListener('click', () => loadTickets(true));
  document.getElementById('retry-list-btn')?.addEventListener('click', () => loadTickets(true));
  document.getElementById('copy-vpn-host-list')?.addEventListener('click', copyDomainToClipboard);
  document.getElementById('copy-diag-list')?.addEventListener('click', () => copyDiagnosticToClipboard(state.listDiagnostic));
  document.getElementById('sync-outbox-btn')?.addEventListener('click', () => syncOutboxWithUi({ forceManual: true }));
  document.getElementById('recover-geo-btn')?.addEventListener('click', requestGeoOnLogin);
  document.querySelectorAll('#list-cards-slot [data-task-id]').forEach((card) => {
    card.addEventListener('click', () => {
      openTicketDetail(Number(card.dataset.taskId));
    });
  });
}

function patchListUiInPlace() {
  return patchListUiInPlaceView({
    state,
    session: repo.session,
    bindListDynamicActions,
    render,
    onClearSearch: () => {
      if (searchDebounceTimer) {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      state.searchQuery = '';
      state.searchScopedToTab = false;
      const inp = document.getElementById('search-input');
      if (inp) inp.value = '';
      if (!patchListUiInPlace()) render();
      inp?.focus();
    }
  });
}

function renderList() {
  return renderListHtml(state, repo.session);
}

function renderDetail() {
  return renderDetailHtml({
    state,
    session: repo.session,
    serverImageThumbCache,
    isSkipTestAndCounter,
    computeHasChanges
  });
}

function closeActiveModal() {
  closeActiveModalView({ state, stopSerialScannerModal, renderModal });
}

function renderModal() {
  if (state.modal) ensureHistoryGuard();
  renderModalView({
    state,
    modalRoot,
    repo,
    managerPortal,
    esc,
    isIosDevice,
    getNotifPermState,
    render,
    renderModal,
    closeActiveModal,
    showToast,
    performIntermediateTransition,
    triggerPhotoInput,
    confirmPhotoReviewModal,
    openSerialCameraScanner,
    stopSerialScannerModal,
    captureFrameAndOcrSerial,
    updateSerialWithTicketCheck,
    requestNotificationPermissionSync,
    processWebNotificationsForTickets,
    playAlertTone,
    checkForAppUpdates
  });
}

function bindEvents() {
  if (state.screen === 'LOGIN') {
    const form = document.getElementById('login-form');
    const loginEl = document.getElementById('login-input');
    const pwEl = document.getElementById('password-input');
    const rememberEl = document.getElementById('remember-me-chk');

    loginEl?.addEventListener('input', (e) => { state.loginInput = e.target.value; });
    pwEl?.addEventListener('input', (e) => { state.passwordInput = e.target.value; });
    rememberEl?.addEventListener('change', (e) => {
      state.rememberMe = e.target.checked;
      StorageService.saveRememberedCredentials(state.loginInput, state.passwordInput, state.rememberMe);
    });
    document.getElementById('toggle-pw-btn')?.addEventListener('click', () => {
      state.showPassword = !state.showPassword;
      if (pwEl) {
        pwEl.type = state.showPassword ? 'text' : 'password';
        pwEl.focus();
      }
      const toggleBtn = document.getElementById('toggle-pw-btn');
      if (toggleBtn) {
        toggleBtn.innerHTML = svgIcon(state.showPassword ? 'eyeOff' : 'eye', 19);
      }
    });
    document.getElementById('open-privacy-login-btn')?.addEventListener('click', () => {
      state.modal = { kind: 'SETTINGS', section: 'privacy' };
      renderModal();
    });
    document.getElementById('open-settings-login-btn')?.addEventListener('click', () => {
      state.modal = { kind: 'SETTINGS', section: 'appearance' };
      renderModal();
    });
    document.getElementById('grant-geo-btn')?.addEventListener('click', requestGeoOnLogin);
    document.getElementById('copy-vpn-host-login')?.addEventListener('click', copyDomainToClipboard);
    document.getElementById('copy-diag-login')?.addEventListener('click', () => copyDiagnosticToClipboard(state.loginDiagnostic));
    const versionPill = document.getElementById('login-version-pill');
    const handleVersionTap = () => {
      versionTapCount += 1;
      if (versionTapTimer) clearTimeout(versionTapTimer);
      if (versionTapCount >= 5) {
        versionTapCount = 0;
        state.modal = { kind: 'SETTINGS', section: 'vps' };
        renderModal();
      } else {
        versionTapTimer = setTimeout(() => { versionTapCount = 0; }, 3000);
      }
    };
    versionPill?.addEventListener('click', handleVersionTap);
    versionPill?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        handleVersionTap();
      }
    });
    form?.addEventListener('submit', handleLoginSubmit);
    return;
  }

  if (state.screen === 'MANAGER_PORTAL') {
    managerPortal.bindEvents();
    return;
  }

  if (state.screen === 'LIST') {
    document.getElementById('switch-to-mgr-btn')?.addEventListener('click', () => {
      if (!isManagerRole(repo.session)) return;
      repo.updateWorkspaceMode('manager');
      state.previousWorkspaceScreen = 'LIST';
      state.screen = 'MANAGER_PORTAL';
      managerPortal.setSession(repo.session);
      ensureHistoryGuard();
      render();
      managerPortal.activate(repo.session);
    });
    const searchEl = document.getElementById('search-input');
    searchEl?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      state.searchScopedToTab = false;
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        searchDebounceTimer = null;
        if (state.screen === 'LIST' && !patchListUiInPlace()) render();
      }, 120);
    });

    document.getElementById('clear-search-btn')?.addEventListener('click', () => {
      if (searchDebounceTimer) {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      state.searchQuery = '';
      state.searchScopedToTab = false;
      if (searchEl) searchEl.value = '';
      if (!patchListUiInPlace()) render();
      document.getElementById('search-input')?.focus();
    });

    document.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        const nextTab = b.dataset.tab;
        if (pushListTabBackHistory(state, nextTab)) ensureHistoryGuard();
        state.selectedTab = nextTab;
        if (state.searchQuery.trim()) {
          state.searchScopedToTab = true;
        }
        state.tickets = state.buckets[nextTab] || [];
        if (!patchListUiInPlace()) render();
      });
    });

    document.getElementById('open-settings-list-btn')?.addEventListener('click', () => {
      state.modal = { kind: 'SETTINGS', section: 'appearance' };
      renderModal();
    });
    document.getElementById('list-refresh-btn')?.addEventListener('click', () => loadTickets(true));
    document.getElementById('logout-btn')?.addEventListener('click', () => {
      state.modal = { kind: 'LOGOUT_CONFIRM' };
      renderModal();
    });

    bindListDynamicActions();
    return;
  }

  if (state.screen === 'DETAIL') {
    document.getElementById('detail-back-btn')?.addEventListener('click', exitDetailToList);
    document.getElementById('open-settings-detail-btn')?.addEventListener('click', () => {
      state.modal = { kind: 'SETTINGS', section: 'appearance' };
      renderModal();
    });
    document.getElementById('detail-refresh-btn')?.addEventListener('click', () => reloadDetailPreservingEdits({ forceRefresh: true }));
    document.getElementById('detail-retry-btn')?.addEventListener('click', () => reloadDetailPreservingEdits({ forceRefresh: true }));

    document.getElementById('toggle-info-btn')?.addEventListener('click', () => {
      state.isInfoExpanded = !state.isInfoExpanded;
      render();
    });
    document.getElementById('toggle-docs-btn')?.addEventListener('click', () => {
      state.isDocsExpanded = !state.isDocsExpanded;
      render();
    });

    document.querySelectorAll('[data-transition-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.modal = {
          kind: 'TRANSITION_CONFIRM',
          statusId: Number(btn.dataset.transitionId),
          statusName: btn.dataset.transitionName
        };
        renderModal();
      });
    });

    document.getElementById('toggle-warehouse-btn')?.addEventListener('click', () => {
      state.isWarehouseExpanded = !state.isWarehouseExpanded;
      render();
    });

    document.getElementById('open-warehouse-picker-btn')?.addEventListener('click', () => {
      const wField = state.detail?.customFieldsMeta?.warehouseField;
      if (!wField) return;
      const wState = state.warehouseSelectionState || WarehouseSelectorLogic.resolveSelection({
        warehouseField: wField,
        currentRawValue: state.detail?.customFieldsMeta?.initialFieldValues?.[wField.id] || '',
        engineerDisplayName: repo.session?.displayName || '',
        otherWarehouse: state.otherWarehouse,
        previousSelection: state.selectedWarehouseOption,
        manualOverride: state.warehouseManualOverride
      });
      state.modal = {
        kind: 'WAREHOUSE_PICKER',
        title: `Склад (${wField.name || 'Инженер ОТС'})`,
        options: wState.visibleOptions,
        search: ''
      };
      renderModal();
    });

    document.getElementById('other-warehouse-checkbox')?.addEventListener('change', (e) => {
      state.otherWarehouse = Boolean(e.target.checked);
      const wField = state.detail?.customFieldsMeta?.warehouseField;
      if (wField) {
        const resolved = WarehouseSelectorLogic.resolveSelection({
          warehouseField: wField,
          currentRawValue: state.detail?.customFieldsMeta?.initialFieldValues?.[wField.id] || '',
          engineerDisplayName: repo.session?.displayName || '',
          otherWarehouse: state.otherWarehouse,
          previousSelection: state.selectedWarehouseOption,
          manualOverride: state.warehouseManualOverride
        });
        state.warehouseSelectionState = resolved;
        state.selectedWarehouseOption = resolved.selectedOption;
        state.warehouseAutoSelected = resolved.autoSelected;
      }
      render();
    });

    document.getElementById('toggle-parts-btn')?.addEventListener('click', () => {
      state.isPartsExpanded = !state.isPartsExpanded;
      render();
    });

    document.getElementById('add-part-row-btn')?.addEventListener('click', () => {
      state.partItems.push({ partNumber: '', ut: '', quantity: '' });
      state.isPartsExpanded = true;
      state.partsEdited = true;
      render();
    });

    document.querySelectorAll('[data-remove-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.removePart);
        if (state.partItems.length <= 1) {
          state.partItems = [{ partNumber: '', ut: '', quantity: '' }];
        } else {
          state.partItems.splice(idx, 1);
        }
        state.partsEdited = true;
        render();
      });
    });

    document.querySelectorAll('[data-part-field]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(inp.dataset.partIdx);
        const field = inp.dataset.partField;
        if (!state.partItems[idx]) return;
        let val = e.target.value;
        if (field === 'quantity') {
          val = val.replace(/\D/g, '').slice(0, 6);
          if (e.target.value !== val) e.target.value = val;
        }
        state.partItems[idx][field] = val;
        state.partsEdited = true;
        const rowObj = state.partItems[idx];
        const card = inp.closest('.parts-row-card');
        if (card) {
          const incomp = isPartRowIncomplete(rowObj);
          card.classList.toggle('error', incomp);
          card.querySelector('[data-part-field="partNumber"]')?.classList.toggle('error', incomp && !String(rowObj?.partNumber || '').trim());
          card.querySelector('[data-part-field="ut"]')?.classList.toggle('error', incomp && !String(rowObj?.ut || '').trim());
          card.querySelector('[data-part-field="quantity"]')?.classList.toggle('error', incomp && !isPartRowQuantityPositive(rowObj));
          const errEl = card.querySelector('.parts-row-error');
          if (errEl) errEl.style.display = incomp ? 'block' : 'none';
        }
        updateSaveBtnReadiness();
      });
    });

    document.getElementById('no-access-checkbox')?.addEventListener('change', (e) => {
      state.noAccess = Boolean(e.target.checked);
      state.saveActionMessage = null;
      render();
    });

    document.getElementById('comment-textarea')?.addEventListener('input', (e) => {
      state.commentText = e.target.value;
      updateSaveBtnReadiness();
    });

    document.getElementById('take-photo-btn')?.addEventListener('click', () => openDocTypeBeforeCaptureModal({ preferCamera: true }));
    document.getElementById('pick-gallery-btn')?.addEventListener('click', () => openDocTypeBeforeCaptureModal({ preferCamera: false }));

    const bindMetricTrigger = (el, fn) => {
      if (!el) return;
      el.addEventListener('click', fn);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          fn();
        }
      });
    };
    bindMetricTrigger(document.getElementById('avr-counter-info'), () => openManualCounterModal());
    bindMetricTrigger(document.getElementById('avr-serial-info'), () => openManualSerialModal());
    bindMetricTrigger(document.getElementById('avr-color-info'), () => openManualCounterModal('', true));
    document.getElementById('recover-geo-btn')?.addEventListener('click', requestGeoOnLogin);

    document.querySelectorAll('[data-capture-type]').forEach((btn) => {
      btn.addEventListener('click', () => triggerPhotoInput({ preferCamera: true, preselectedType: btn.dataset.captureType }));
    });

    document.querySelectorAll('[data-remove-pending]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.removePending;
        const idx = state.pendingPhotos.findIndex((p) => p.id === id);
        if (idx >= 0) {
          URL.revokeObjectURL(state.pendingPhotos[idx].url);
          state.pendingPhotos.splice(idx, 1);
          delete state.ocrSnapshotsByKey[id];
          reconcileDocumentOcrFields();
          render();
        }
      });
    });

    document.querySelectorAll('[data-preview-pending]').forEach((wrap) => {
      wrap.addEventListener('click', () => {
        const p = state.pendingPhotos.find((it) => it.id === wrap.dataset.previewPending);
        if (p) {
          state.modal = { kind: 'IMAGE_PREVIEW', title: p.nameWithoutExt, url: p.url, ownedUrl: false };
          renderModal();
        }
      });
    });

    document.querySelectorAll('[data-status-badge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.statusBadge;
        state.activeStatusTooltip = state.activeStatusTooltip === key ? null : key;
        render();
      });
    });
    document.getElementById('status-tooltip-box')?.addEventListener('click', () => {
      state.activeStatusTooltip = null;
      render();
    });

    document.querySelectorAll('[data-cycle-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = state.pendingPhotos.find((it) => it.id === btn.dataset.cycleType);
        if (!p || !PhotoDocumentTypeLock.canChangeType(p.createdAtEpochMs)) return;
        const order = ['TEST_LIST', 'CONFIG_LIST', 'AVR'];
        const nextType = order[(order.indexOf(p.documentType) + 1) % order.length];
        p.documentType = nextType;
        p.nameWithoutExt = PhotoDocumentTypeLock.renamePrefix(p.nameWithoutExt, nextType);
        if (state.ocrSnapshotsByKey[p.id]) {
          state.ocrSnapshotsByKey[p.id] = { ...state.ocrSnapshotsByKey[p.id], docType: nextType };
          reconcileDocumentOcrFields();
        }
        render();
        if (shouldScanDocumentForPriority(nextType)) {
          runOcrForDocumentPhoto(p.id, { promptManualIfMissing: nextType === 'AVR' });
        }
      });
    });

    document.querySelectorAll('[data-open-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const att = state.detail?.attachments.find((a) => a.id === btn.dataset.openAtt);
        if (att) openAttachmentPreview(att);
      });
    });

    document.getElementById('avr-crop-btn')?.addEventListener('click', openCropCounterModal);
    document.getElementById('avr-counter-edit-btn')?.addEventListener('click', () => openManualCounterModal('', false));
    document.getElementById('add-color-counter-btn')?.addEventListener('click', () => {
      state.showColorCounter = true;
      render();
      openManualCounterModal('', true);
    });
    document.getElementById('avr-color-counter-banner')?.addEventListener('click', (ev) => {
      if (ev.target.closest('button')) return;
      openManualCounterModal('', true);
    });
    document.getElementById('avr-color-edit-btn')?.addEventListener('click', () => openManualCounterModal('', true));
    document.getElementById('avr-color-remove-btn')?.addEventListener('click', () => {
      state.colorCounterEditedByUser = true;
      state.showColorCounter = false;
      state.colorCounterValue = '';
      render();
    });
    document.getElementById('serial-scan-btn')?.addEventListener('click', openSerialCameraScanner);
    document.getElementById('serial-edit-btn')?.addEventListener('click', openManualSerialModal);

    document.getElementById('refresh-geo-btn')?.addEventListener('click', refreshDetailGeo);
    document.getElementById('spv-postpone-cb')?.addEventListener('change', (ev) => {
      state.postponeDeadline = Boolean(ev.target.checked);
      state.saveActionMessage = null;
      render();
    });
    document.getElementById('save-ticket-btn')?.addEventListener('click', handleSaveTicket);
    document.getElementById('detail-sync-now-btn')?.addEventListener('click', () => syncOutboxWithUi({ forceManual: true }));
    document.getElementById('detail-cancel-outbox-btn')?.addEventListener('click', cancelDeferredSend);
  }
}

function captureFocusAndScroll() {
  return captureFocusAndScrollView(appRoot);
}

function restoreFocusAndScroll(snap) {
  restoreFocusAndScrollView(snap);
}

function render() {
  const snap = captureFocusAndScroll();
  if (state.screen === 'LOGIN') {
    appRoot.innerHTML = renderLogin();
  } else if (state.screen === 'MANAGER_PORTAL') {
    appRoot.innerHTML = managerPortal.renderHtml();
  } else if (state.screen === 'LIST') {
    appRoot.innerHTML = renderList();
  } else {
    appRoot.innerHTML = renderDetail();
  }
  bindEvents();
  restoreFocusAndScroll(snap);
}

function ensureHistoryGuard() {
  try {
    if (typeof window !== 'undefined' && window.history?.pushState && window.history.state?.intraGuard !== 'active') {
      window.history.pushState({ intraGuard: 'active' }, '');
    }
  } catch {}
}

function exitDetailToList() {
  revokePendingUrls();
  terminateOcrWorker();
  state.screen = 'LIST';
  state.tickets = state.buckets[state.selectedTab] || repo.getCachedTickets();
  render();
}

function handleBrowserPopstate() {
  const result = executeBackNavigationStep({
    state,
    managerPortal,
    closeActiveModal,
    onClearTooltip: render,
    onExitDetail: exitDetailToList,
    onSwitchListTab: (prevTab) => {
      state.selectedTab = prevTab;
      state.tickets = state.buckets[prevTab] || [];
      if (!patchListUiInPlace()) render();
    },
    onSwitchWorkspace: (targetScreen) => {
      if (targetScreen === 'MANAGER_PORTAL' && isManagerRole(repo.session)) {
        repo.updateWorkspaceMode('manager');
        state.screen = 'MANAGER_PORTAL';
        managerPortal.setSession(repo.session);
        render();
        managerPortal.activate(repo.session);
      } else if (targetScreen === 'LIST' && isManagerRole(repo.session)) {
        managerPortal.destroy();
        switchAdminToEngineerMode();
      }
    },
    onRootHint: (msg) => showToast(msg, 'info')
  });
  if (state.screen !== 'LOGIN' || result.handled) ensureHistoryGuard();
}

let lastVisibilityReloadMs = 0;
let _stormShellMounted = false;

function refreshCurrentScreen() {
  if (state.screen === 'MANAGER_PORTAL') managerPortal.refreshCurrentTab();
  else if (state.screen === 'LIST') loadTickets(true);
  else if (state.screen === 'DETAIL') reloadDetailPreservingEdits({ forceRefresh: true });
}

function toggleLightDarkTheme() {
  const cur = loadThemePrefs();
  const nextTheme = isLightTheme(cur.theme) ? 'midnight' : 'day';
  const next = { ...cur, theme: nextTheme };
  saveThemePrefs(next);
  applyThemeToDocument(next);
  render();
  if (state.modal) renderModal();
  showToast(nextTheme === 'midnight' ? 'Включена тема STORM MIDNIGHT' : 'Включена тема STORM DAY', 'info');
}

function mountStormPrismShell() {
  if (_stormShellMounted || typeof window === 'undefined' || typeof document === 'undefined') return;
  _stormShellMounted = true;

  const openLegal = (kind) => {
    openLegalModal(state, kind || 'privacy', renderModal);
  };
  let cookieController = null;
  const syncCookieBannerStack = () => {
    const stack = window.StormModalStack;
    if (!stack) return;
    if (cookieController && typeof cookieController.isOpen === 'function' && cookieController.isOpen()) {
      stack.push('cookie-banner', () => {
        if (!cookieController || !cookieController.isOpen()) return false;
        try { cookieController.saveConsent?.('essential'); } catch (err) { console.debug('[cookie:esc]', err); }
        cookieController.close();
        return true;
      });
    } else {
      stack.remove('cookie-banner');
    }
  };
  const closeCookieBanner = () => {
    if (cookieController && typeof cookieController.close === 'function') {
      cookieController.close();
    }
    window.StormModalStack?.remove?.('cookie-banner');
  };
  window.__stormCloseCookieBanner = closeCookieBanner;
  const openCookies = () => {
    if (cookieController && typeof cookieController.open === 'function') {
      cookieController.open();
      syncCookieBannerStack();
      return;
    }
    openLegal('cookies');
  };

  if (window.StormSiteShield && typeof window.StormSiteShield.enable === 'function') {
    window.StormSiteShield.enable({ allowAppSave: true });
  }

  if (window.StormLegalFooter && typeof window.StormLegalFooter.mount === 'function') {
    const mainHost = document.getElementById('main-content') || document.body;
    window.StormLegalFooter.mount({
      hostEl: mainHost,
      productName: 'IntraService Mobile',
      version: APP_VERSION,
      year: 2027,
      isWebsite: true,
      onOpenCookies: openCookies,
      onOpenLegal: openLegal
    });
  }

  if (window.StormCookieConsent && typeof window.StormCookieConsent.mount === 'function') {
    cookieController = window.StormCookieConsent.mount({
      hostEl: document.body,
      siteName: 'IntraService Mobile',
      autoShow: true,
      onOpenLegal: openLegal,
      onChange: () => {
        window.StormModalStack?.remove?.('cookie-banner');
      }
    });
    syncCookieBannerStack();
    if (cookieController?.el && typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(() => syncCookieBannerStack());
      obs.observe(cookieController.el, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  if (window.StormContextMenu && typeof window.StormContextMenu.createContextMenu === 'function') {
    window.StormContextMenu.createContextMenu({
      hostEl: document.body,
      listenTarget: document,
      resolve: () => ({
        header: 'IntraService Mobile',
        items: [
          {
            label: 'Настройки',
            icon: 'settings',
            kbd: 'Ctrl+,',
            action: () => {
              state.modal = { kind: 'SETTINGS', section: 'appearance' };
              renderModal();
            }
          },
          {
            label: 'Обновить',
            icon: 'refresh',
            kbd: 'F5',
            action: refreshCurrentScreen
          },
          {
            label: 'Сменить тему',
            icon: 'theme',
            action: toggleLightDarkTheme
          },
          {
            label: 'Полный экран',
            icon: 'fullscreen',
            kbd: 'F11',
            action: () => toggleDocumentFullscreen()
          },
          { sep: true },
          {
            label: 'Горячие клавиши',
            icon: 'info',
            kbd: 'F1',
            action: () => {
              state.modal = { kind: 'HOTKEY_MAP' };
              renderModal();
            }
          }
        ]
      })
    });
  }
}

async function bootstrap() {
  applyThemeToDocument(loadThemePrefs());
  mountStormPrismShell();
  loadPrinterCatalog().catch(() => {});
  bootstrapPortalUrlFromQuery();
  if (typeof window !== 'undefined' && window.history?.replaceState && window.history?.pushState) {
    try {
      window.history.replaceState({ intraGuard: 'root' }, '');
      window.history.pushState({ intraGuard: 'active' }, '');
    } catch {}
    window.addEventListener('popstate', handleBrowserPopstate);
  }
  document.addEventListener('keydown', (ev) => {
    if (ev._stormEscHandled) return;
    if ((ev.code === 'Escape' || ev.key === 'Escape') && !state.modal && state.screen === 'MANAGER_PORTAL' && managerPortal.exportModal?.open) {
      ev.preventDefault();
      managerPortal.closeExportModal();
      return;
    }
    dispatchGlobalHotkey(ev, {
      state,
      managerPortal,
      closeActiveModal,
      render,
      renderModal,
      onRefreshView: () => {
        if (state.screen === 'MANAGER_PORTAL') managerPortal.refreshCurrentTab();
        else if (state.screen === 'LIST') loadTickets(true);
        else if (state.screen === 'DETAIL') reloadDetailPreservingEdits({ forceRefresh: true });
      },
      onBackFromDetail: exitDetailToList,
      onSwitchListTab: (idx) => {
        const tabs = visibleTabsForUser(isManagerRole(repo.session));
        if (tabs[idx]) {
          const nextTab = tabs[idx].key;
          pushListTabBackHistory(state, nextTab);
          state.selectedTab = nextTab;
          state.tickets = state.buckets[state.selectedTab] || [];
          if (!patchListUiInPlace()) render();
        }
      }
    });
  });
  if ('serviceWorker' in navigator) {
    let reloadingForSw = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadingForSw) return;
      if (!userApprovedSwReload) {
        if (!state.swUpdateDismissed) {
          state.swUpdateWaiting = true;
          renderSwUpdateBanner();
        }
        return;
      }
      reloadingForSw = true;
      sessionStorage.setItem(`intra_sw_reloaded_${APP_VERSION}`, '1');
      window.location.reload();
    });
    navigator.serviceWorker.register(`./sw.js?v=${encodeURIComponent(APP_VERSION)}`, {
      updateViaCache: 'none'
    }).then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        handleSwUpdateReady(reg.waiting);
      }
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            handleSwUpdateReady(newWorker);
          }
        });
      });
      reg.update().catch(() => {});
    }).catch(() => {});
  }

  repo.onLogoutCleanup = cleanupRuntimeCaches;
  window.addEventListener('pagehide', () => terminateOcrWorker());

  repo.onUnauthorized = () => {
    managerPortal.destroy();
    state.passwordInput = '';
    state.screen = 'LOGIN';
    state.forcedLogoutMessage = 'Сессия истекла. Войдите повторно.';
    render();
  };
  repo.onOutboxSynced = ({ movedToRepairedTab }) => {
    if (movedToRepairedTab) state.selectedTab = 'COMPLETED';
  };

  window.addEventListener('online', () => {
    if (repo.session && state.outboxCount > 0) {
      syncOutboxWithUi();
    }
  });

  await verifyLocationGate();
  await refreshOutboxState();
  if (repo.session) {
    TelemetryClient.logEvent({
      eventType: 'APP_BOOT',
      login: repo.session.login || '',
      fio: repo.session.displayName || '',
      message: `Запуск PWA ${APP_VERSION} (geo=${state.locationStatus})`
    });
  }
  if (
    repo.session &&
    !isManagerRole(repo.session) &&
    state.locationStatus === 'READY' &&
    state.geoSnapshot?.latitude != null &&
    !state.geoSnapshot?.jammerSuspected &&
    !state.geoSnapshot?.coordinatesWithheld
  ) {
    TelemetryClient.recordGeo({
      login: repo.session.login,
      fio: repo.session.displayName,
      role: repo.session.role || '',
      lat: state.geoSnapshot.latitude,
      lon: state.geoSnapshot.longitude,
      accuracy: state.geoSnapshot.accuracyMeters,
      address: state.geoSnapshot.fullAddress,
      eventType: 'APP_BOOT'
    });
  }

  try {
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'notifications' }).then((status) => {
        status.onchange = () => {
          state.notificationPermission = getNotifPermState();
          render();
        };
      }).catch(() => {});
    }
  } catch {}

  const openTaskParam = Number(new URLSearchParams(window.location.search).get('openTask') || 0);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (
        ev.data?.type === 'OPEN_TASK' &&
        Number(ev.data?.taskId) > 0 &&
        repo.session?.hasIntraSession &&
        state.screen !== 'MANAGER_PORTAL' &&
        !shouldOpenManagerPortal(repo.session)
      ) {
        openTicketDetail(Number(ev.data.taskId));
      }
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      state.notificationPermission = getNotifPermState();
      const nowMs = Date.now();
      if (
        repo.session &&
        state.screen === 'LIST' &&
        !state.listLoading &&
        !state.listRefreshing &&
        nowMs - lastVisibilityReloadMs >= 15000
      ) {
        lastVisibilityReloadMs = nowMs;
        loadTickets(false);
      }
    }
  });

  if (repo.session && shouldOpenManagerPortal(repo.session)) {
    state.screen = 'MANAGER_PORTAL';
    managerPortal.setSession(repo.session);
    render();
    managerPortal.activate(repo.session);
  } else if (repo.session) {
    // Do NOT bounce an already-authenticated engineer to LOGIN on prompt/unsupported/denied GPS
    if (openTaskParam > 0 && repo.session.hasIntraSession) {
      openTicketDetail(openTaskParam);
    } else {
      state.screen = 'LIST';
      state.buckets = emptyBucketsFromCache();
      state.tickets = state.buckets[state.selectedTab] || [];
      render();
      maybeOfferFirstNotifPrompt();
      loadTickets(false);
    }
  } else {
    render();
  }

  autoRefreshTimer = setInterval(() => {
    if (document.visibilityState === 'hidden') return;
    if (state.screen === 'LIST' && repo.session && !state.listLoading && !state.listRefreshing) {
      loadTickets(false);
    }
  }, AUTO_REFRESH_INTERVAL_MS);

  deadlineWatchTimer = setInterval(() => {
    if (document.visibilityState === 'hidden') return;
    if (repo.session) {
      const activeList = state.buckets.IN_WORK?.length ? state.buckets.IN_WORK : repo.getCachedTickets();
      if (Array.isArray(activeList) && activeList.length > 0) {
        processWebNotificationsForTickets(repo.session.userId, activeList).catch(() => {});
      }
    }
  }, 30 * 1000);

  countdownTimer = setInterval(() => {
    if (state.screen === 'DETAIL' && state.pendingPhotos.some((p) => PhotoDocumentTypeLock.canChangeType(p.createdAtEpochMs))) {
      document.querySelectorAll('[data-cycle-type]').forEach((btn) => {
        const p = state.pendingPhotos.find((it) => it.id === btn.dataset.cycleType);
        if (p) {
          const span = btn.querySelector('span');
          if (span) {
            span.textContent = PhotoDocumentTypeLock.canChangeType(p.createdAtEpochMs)
              ? `Сменить (${PhotoDocumentTypeLock.formatRemainingMmSs(p.createdAtEpochMs)})`
              : 'Зафиксировано';
          }
        }
      });
    }
  }, 1000);
}

bootstrap();
