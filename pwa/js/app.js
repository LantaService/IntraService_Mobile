import {
  APP_VERSION,
  AUTO_REFRESH_INTERVAL_MS,
  PHOTO_DOC_TYPES,
  REPAIRED_STATUS_NAME,
  SERVER_HOST_DISPLAY,
  bootstrapPortalUrlFromQuery,
  resolvePortalBaseUrl,
  resolveTelemetryKey,
  savePortalBaseUrl,
  saveTelemetryKey
} from './constants.js';
import {
  ManagerApiClient,
  ManagerPortalController,
  isAdminRole,
  isManagerRole,
  shouldOpenManagerPortal
} from './manager-portal.js';
import {
  DeadlineUrgencyDetector,
  PhotoDocumentTypeLock,
  TICKET_TABS,
  VISIBLE_ENGINEER_TABS,
  visibleTabsForUser,
  formatCountSpaced,
  TaskSaveValidator,
  WarehouseSelectorLogic,
  buildCustomFieldsUpdatePayload,
  compareSerialWithTicket,
  computeUnifiedTicketBucketsAndSearch,
  extractExpectedSerialFromTicket,
  formatLocalDateTime,
  groupThousands,
  hasIncompletePartRows,
  isDirectRepairedEligibleStatus,
  isPartRowComplete,
  isPartRowIncomplete,
  isPartRowQuantityPositive,
  parsePartRowsFromFields,
  priorityDotClass,
  statusPillVariant
} from './formatters.js';
import {
  OCR_DOC_PRIORITY,
  buildOcrLearningItemsOnSave,
  extractEnhancedOcrFields,
  extractSerialFromLines,
  normalizePrinterSerial,
  resolvePriorityOcrFields
} from './ocrParsers.js';
import { StorageService } from './storage.js';
import { TelemetryClient } from './telemetry.js';
import {
  accuracyQualityLabel,
  captureFreshGeoSnapshot,
  checkLocationPermissionState
} from './geo.js';
import { IntraRepository } from './api.js';
import {
  getZxingBrowser,
  processCapturedDocument,
  recognizeCounterInCropRect,
  runAvrOcrAnalysis,
  terminateOcrWorker
} from './cameraAndScan.js';
import {
  headerWaveRibbonSvg,
  loginWaveRibbonSvg,
  shieldBadgeSvg,
  svgIcon
} from './icons.js';

function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isStandaloneMode() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function formatKb(bytes) {
  return `${Math.max(1, Math.round((bytes || 0) / 1024))} КБ`;
}

function initialsOf(name) {
  const parts = String(name || 'И').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'И').toUpperCase();
}

function getNotifPermState() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission || 'default';
}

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
  isStatusExpanded: true,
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

function isUserBusyForSwUpdate() {
  return state.screen === 'DETAIL' || state.isSaving || state.pendingPhotos.length > 0;
}

function renderSwUpdateBanner() {
  let banner = document.getElementById('sw-update-banner');
  if (!state.swUpdateWaiting) {
    if (banner) banner.remove();
    return;
  }
  if (banner) return;
  banner = document.createElement('div');
  banner.id = 'sw-update-banner';
  banner.className = 'banner banner-sky';
  banner.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(var(--safe-top) + 64px);z-index:90;flex-direction:row;align-items:center;justify-content:space-between;gap:10px;box-shadow:0 8px 24px rgba(15,23,42,0.18);max-width:520px;margin:0 auto;';
  banner.innerHTML = `
    <span style="font-size:13px;font-weight:600;">Доступно обновление приложения</span>
    <button type="button" class="btn btn-primary btn-sm" id="sw-update-apply-btn">Обновить</button>
  `;
  document.body.appendChild(banner);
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
  if (!isUserBusyForSwUpdate()) {
    worker.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  state.swUpdateWaiting = true;
  renderSwUpdateBanner();
}

function playAlertTone() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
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
  if (!userId || !Array.isArray(activeTickets)) return;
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

const serverImageThumbCache = new Map();
const serverOcrResultCache = new Map();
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
  for (const val of serverImageThumbCache.values()) {
    if (typeof val === 'string' && val.startsWith('blob:')) {
      try { URL.revokeObjectURL(val); } catch {}
    }
  }
  serverImageThumbCache.clear();
  for (const cached of serverOcrResultCache.values()) {
    const url = cached?.cropTarget?.url;
    if (typeof url === 'string' && url.startsWith('blob:')) {
      try { URL.revokeObjectURL(url); } catch {}
    }
  }
  serverOcrResultCache.clear();
  if (state.serverOcrCropTarget?.url && String(state.serverOcrCropTarget.url).startsWith('blob:')) {
    try { URL.revokeObjectURL(state.serverOcrCropTarget.url); } catch {}
  }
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

function patchDetailOcrInPlace() {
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

function patchDetailGeoInPlace() {
  if (state.screen !== 'DETAIL') return false;
  const addrEl = document.getElementById('detail-geo-addr');
  if (addrEl) {
    addrEl.textContent = state.geoSnapshot?.fullAddress || state.geoError || 'Координаты получены';
  }
  const refreshBtn = document.getElementById('refresh-geo-btn');
  if (refreshBtn) {
    refreshBtn.disabled = Boolean(state.geoLoading);
  }
  updateSaveBtnReadiness();
  return true;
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
    state.screen = 'LIST';
    state.buckets = emptyBucketsFromCache();
    state.tickets = state.buckets[state.selectedTab] || [];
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
  onLogout: () => {
    state.modal = { kind: 'LOGOUT_CONFIRM' };
    renderModal();
  },
  onUnauthorized: () => {
    repo.logoutImmediate();
    state.screen = 'LOGIN';
    state.forcedLogoutMessage = 'Сессия менеджера истекла. Войдите повторно.';
    render();
  },
  onSwitchToEngineer: switchAdminToEngineerMode,
  onToast: (msg, isError = false) => showToast(msg, isError ? 'error' : 'success')
});

async function verifyLocationGate() {
  const perm = await checkLocationPermissionState();
  if (perm === 'granted') {
    state.locationStatus = 'READY';
  } else if (perm === 'denied') {
    state.locationStatus = 'DENIED';
    if (repo.session && !isManagerRole(repo.session) && !shouldOpenManagerPortal(repo.session)) {
      repo.logoutImmediate();
      state.screen = 'LOGIN';
      state.forcedLogoutMessage = 'Доступ к геолокации отключён. Вход заблокирован до включения геолокации.';
    }
  } else if (perm === 'unsupported') {
    state.locationStatus = 'UNSUPPORTED';
  } else {
    state.locationStatus = 'PROMPT';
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
        if (state.screen === 'DETAIL') {
          patchDetailGeoInPlace();
        }
        TelemetryClient.logEvent({
          eventType: 'GEO_CAPTURED',
          login: state.loginInput || repo.session?.login || '',
          fio: repo.session?.displayName || '',
          message: enriched.fullAddress || 'Геолокация получена',
          details: {
            lat: enriched.latitude,
            lon: enriched.longitude,
            accuracyMeters: enriched.accuracyMeters
          }
        });
        if (state.loginInput || repo.session?.login) {
          TelemetryClient.recordGeo({
            login: repo.session?.login || state.loginInput,
            fio: repo.session?.displayName || '',
            lat: enriched.latitude,
            lon: enriched.longitude,
            accuracy: enriched.accuracyMeters,
            address: enriched.fullAddress,
            eventType: 'LOGIN_GEO'
          });
        }
      }
    });
    state.locationStatus = 'READY';
    state.loginError = null;
    state.loginDiagnostic = null;
    if (state.geoSnapshot?.addressResolved) {
      TelemetryClient.logEvent({
        eventType: 'GEO_CAPTURED',
        login: state.loginInput || repo.session?.login || '',
        fio: repo.session?.displayName || '',
        message: state.geoSnapshot?.fullAddress || 'Геолокация получена',
        details: {
          lat: state.geoSnapshot?.latitude,
          lon: state.geoSnapshot?.longitude,
          accuracyMeters: state.geoSnapshot?.accuracyMeters
        }
      });
      if (state.loginInput || repo.session?.login) {
        TelemetryClient.recordGeo({
          login: repo.session?.login || state.loginInput,
          fio: repo.session?.displayName || '',
          lat: state.geoSnapshot?.latitude,
          lon: state.geoSnapshot?.longitude,
          accuracy: state.geoSnapshot?.accuracyMeters,
          address: state.geoSnapshot?.fullAddress,
          eventType: 'LOGIN_GEO'
        });
      }
    }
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
    if (state.geoSnapshot?.latitude != null && state.geoSnapshot?.longitude != null) {
      TelemetryClient.recordGeo({
        login: session.login,
        fio: session.displayName,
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
    TelemetryClient.syncTicketsSnapshot({
      login: repo.session.login,
      fio: repo.session.displayName,
      buckets
    });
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

async function syncOutboxWithUi() {
  if (state.isSyncingOutbox) return;
  state.isSyncingOutbox = true;
  render();
  const count = await repo.syncPendingOutboxNow();
  state.isSyncingOutbox = false;
  await refreshOutboxState();
  if (count > 0) {
    showToast(`Отправлено из очереди: ${count}`, 'success');
    await loadTickets(true);
  } else {
    render();
  }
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
  state.screen = 'DETAIL';
  state.currentTaskId = taskId;
  state.detailLoading = cachedPreview == null;
  state.detailError = null;
  state.detail = cachedPreview;
  state.markAsRepaired = false;
  state.isTransitioningStatus = false;
  state.commentText = '';
  state.pendingPhotos = [];
  state.counterValue = '';
  state.counterSourceLabel = '';
  state.colorCounterValue = '';
  state.showColorCounter = false;
  state.serialNumber = '';
  state.serialSourceLabel = '';
  state.serialMatchesTicket = null;
  state.serialMatchNote = '';
  state.counterEditedByUser = false;
  state.colorCounterEditedByUser = false;
  state.serialEditedByUser = false;
  state.serverOcrSignature = '';
  state.serverOcrRunning = false;
  state.serverOcrCropTarget = null;
  state.ocrSnapshotsByKey = {};
  state.ocrTemplates = [];
  state.ocrAttemptedNoCounter = false;
  state.lastManualCrop = null;
  state.noAccess = false;
  state.postponeDeadline = false;
  state.isInfoExpanded = true;
  state.isStatusExpanded = true;
  state.isDocsExpanded = true;
  state.isHistoryExpanded = false;
  state.historyShowAll = false;
  state.isGeoExpanded = false;
  state.partItems = [{ partNumber: '', ut: '', quantity: '' }];
  state.isPartsExpanded = false;
  state.partsEdited = false;
  state.isWarehouseExpanded = true;
  state.otherWarehouse = false;
  state.selectedWarehouseOption = null;
  state.warehouseSelectionState = null;
  state.warehouseAutoSelected = false;
  state.warehouseManualOverride = false;
  state.savingStage = '';
  state.saveActionMessage = null;
  state.activeStatusTooltip = null;

  const queued = state.outboxByTaskId.get(taskId);
  if (cachedPreview) {
    hydrateServerImageThumbs(cachedPreview.attachments || []);
    syncCustomFieldsStateFromDetail(cachedPreview);
  }
  if (queued) {
    state.commentText = queued.userComment || '';
    state.counterValue = queued.counterValue || '';
    state.counterSourceLabel = queued.counterValue ? 'MANUAL' : '';
    state.colorCounterValue = queued.colorCounterValue || '';
    state.showColorCounter = Boolean(queued.colorCounterValue);
    state.counterEditedByUser = Boolean(queued.counterValue);
    state.colorCounterEditedByUser = Boolean(queued.colorCounterValue);
    state.serialEditedByUser = Boolean(queued.serialNumber);
    updateSerialWithTicketCheck(queued.serialNumber || '', queued.serialNumber ? 'MANUAL' : '');
    state.markAsRepaired = Boolean(queued.newStatusId);
    state.noAccess = Boolean(queued.noAccess);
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
    if (queued && state.pendingPhotos.length === 0) {
      state.commentText = queued.userComment || '';
      state.counterValue = queued.counterValue || '';
      state.counterSourceLabel = queued.counterValue ? 'MANUAL' : '';
      state.colorCounterValue = queued.colorCounterValue || '';
      state.showColorCounter = Boolean(queued.colorCounterValue);
      updateSerialWithTicketCheck(queued.serialNumber || '', queued.serialNumber ? 'MANUAL' : '');
      state.markAsRepaired = Boolean(queued.newStatusId);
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
  const model = String(rawModel || '').trim();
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

      const snap = extractEnhancedOcrFields({
        key: `srv_${att.id}`,
        normalizedBoxes: res?.normalizedBoxes || [],
        clusteredLines: res?.lines || [],
        baseCounter: res?.counter || null,
        baseSerial: res?.serial || null,
        docType,
        templates
      });
      state.ocrSnapshotsByKey[snap.key] = snap;
      collectedSnaps.push(snap);
      reconcileDocumentOcrFields();
    }
    if (collectedSnaps.length > 0 || state.serverOcrCropTarget) {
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
  if (preferCamera) {
    input.capture = 'environment';
  } else {
    input.multiple = true;
  }
  input.onchange = async () => {
    const files = Array.from(input.files || []).slice(0, 5);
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
      openManualCounterModal('Офлайн-режим: введите счётчик копий вручную.');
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
      state.modal.zxingControls = reader.decodeFromVideoElement(videoEl, (res) => {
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

    const result = await repo.saveTicketChanges({
      detail,
      newStatusId,
      userComment: combinedUserComment,
      counterValue: state.counterValue,
      colorCounterValue: state.colorCounterValue,
      serialNumber: state.serialNumber,
      serialMatchNote: state.serialMatchNote,
      pendingPhotos: state.pendingPhotos,
      geoSnapshot: state.geoSnapshot,
      noAccess: state.noAccess,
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
      const modelStr = detail?.customFieldsMeta?.deviceModel || '';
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
    if (state.geoSnapshot?.latitude != null && state.geoSnapshot?.longitude != null) {
      TelemetryClient.recordGeo({
        login: repo.session?.login || '',
        fio: repo.session?.displayName || '',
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
      if (repo.session?.userId) {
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
  const saveBtn = document.getElementById('save-ticket-btn');
  if (!saveBtn || !state.detail) return;
  const incompParts = hasIncompletePartRows(state.partItems);
  const completePartsCount = state.partItems.filter((r) => isPartRowComplete(r)).length;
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
  let partsBadge = document.querySelector('[data-status-badge="PARTS"]');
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

// ---------- Renderers ----------

function renderLogin() {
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
          <h1 class="login-hero-title">IntraService Mobile</h1>
          <span class="pill-frosted">Мобильное рабочее место инженера</span>
        </div>

        <form class="login-card" id="login-form">
          <div class="card-header-row">
            <img src="./icons/logo-mark.png" alt="" style="width:28px;height:28px;border-radius:7px;">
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
              <button type="button" id="toggle-pw-btn" style="color:var(--text-secondary);padding:6px;" title="Показать пароль">
                ${svgIcon(state.showPassword ? 'eyeOff' : 'eye', 19)}
              </button>
            </div>
          </div>

          <div class="toggle-row">
            <span style="font-size:14px;color:var(--text-secondary);">Запомнить меня</span>
            <label class="switch">
              <input type="checkbox" id="remember-me-chk" ${state.rememberMe ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>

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
          <span class="pill-frosted">${svgIcon('https', 14)} ${esc(SERVER_HOST_DISPLAY)}</span>
          <span class="pill-frosted" id="login-version-pill" style="cursor:pointer;">Версия ${esc(APP_VERSION)}</span>
        </div>
      </div>
    </div>
  `;
}

function getFilteredTickets() {
  return computeUnifiedTicketBucketsAndSearch({
    buckets: state.buckets,
    selectedTab: state.selectedTab,
    searchQuery: state.searchQuery,
    searchScopedToTab: state.searchScopedToTab
  });
}

function renderSearchScopeHtml(activeTabMeta, selectedTabMatchCount, totalSearchMatches) {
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

function renderListCardsHtml(visible) {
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
        <div style="width:58px;height:58px;border-radius:50%;background:var(--sky-tint);color:var(--brand-primary);display:flex;align-items:center;justify-content:center;">
          ${svgIcon('taskAlt', 30)}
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
            ${t.attachmentCount > 0 ? `<span class="pill pill-neutral" style="border-radius:8px;padding:3px 7px;">${svgIcon('paperclip', 13)} ${t.attachmentCount}</span>` : ''}
            ${queued ? `<span class="pill pill-amber" style="border-radius:8px;padding:3px 7px;">${svgIcon('cloudUpload', 13)} В очереди: ${esc(queued.recordedAtText)}</span>` : ''}
            ${t.hasHadRepairedStatus && !isCurRepaired ? `<span class="pill pill-emerald" style="border-radius:8px;padding:3px 7px;">${svgIcon('checkCircle', 13)} ${REPAIRED_STATUS_NAME}</span>` : ''}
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

function renderListBannersHtml() {
  return `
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
  document.getElementById('sync-outbox-btn')?.addEventListener('click', syncOutboxWithUi);
  document.querySelectorAll('#list-cards-slot [data-task-id]').forEach((card) => {
    card.addEventListener('click', () => {
      openTicketDetail(Number(card.dataset.taskId));
    });
  });
}

function patchListUiInPlace() {
  if (state.screen !== 'LIST') return false;
  const cardsSlot = document.getElementById('list-cards-slot');
  if (!cardsSlot) return false;
  const { tabCounts, totalSearchMatches, selectedTabMatchCount, visibleTickets: visible } = getFilteredTickets();
  const activeBusy = state.listLoading || state.listRefreshing || state.isSyncingOutbox;
  const visibleTabs = visibleTabsForUser(isManagerRole(repo.session));
  if (!visibleTabs.some((t) => t.key === state.selectedTab)) {
    state.selectedTab = 'IN_WORK';
  }
  const activeTabMeta = visibleTabs.find((t) => t.key === state.selectedTab) || visibleTabs[0];

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    const tKey = btn.dataset.tab;
    const tMeta = visibleTabs.find((t) => t.key === tKey);
    const active = state.selectedTab === tKey;
    const formattedCnt = formatCountSpaced(tabCounts[tKey] ?? 0);
    btn.className = `tab-btn tab-icon-btn tone-${tMeta ? tMeta.tone : 'blue'} ${active && tMeta ? `active-${tMeta.tone}` : ''}`;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    if (tMeta) {
      btn.setAttribute('aria-label', `${tMeta.label}: ${formattedCnt}`);
    }
    const cntEl = btn.querySelector('[data-tab-count]');
    if (cntEl) cntEl.textContent = formattedCnt;
  });
  const activeTabLabelSlot = document.getElementById('active-tab-name-slot');
  if (activeTabLabelSlot) activeTabLabelSlot.textContent = activeTabMeta.label;

  const clearSlot = document.getElementById('clear-search-slot');
  if (clearSlot) {
    const hasQ = Boolean(state.searchQuery);
    const hasBtn = Boolean(clearSlot.querySelector('#clear-search-btn'));
    if (hasQ && !hasBtn) {
      clearSlot.innerHTML = `<button type="button" id="clear-search-btn" style="color:var(--text-secondary);padding:4px;" title="Очистить">${svgIcon('close', 16)}</button>`;
      document.getElementById('clear-search-btn')?.addEventListener('click', () => {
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
      });
    } else if (!hasQ && hasBtn) {
      clearSlot.innerHTML = '';
    }
  }

  const scopeSlot = document.getElementById('search-scope-slot');
  if (scopeSlot) {
    scopeSlot.innerHTML = renderSearchScopeHtml(activeTabMeta, selectedTabMatchCount, totalSearchMatches);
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
    bannersSlot.innerHTML = renderListBannersHtml();
  }

  cardsSlot.innerHTML = renderListCardsHtml(visible);
  bindListDynamicActions();
  return true;
}

function renderList() {
  const user = repo.session;
  const { tabCounts, totalSearchMatches, selectedTabMatchCount, visibleTickets: visible } = getFilteredTickets();
  const activeBusy = state.listLoading || state.listRefreshing || state.isSyncingOutbox;
  const visibleTabs = visibleTabsForUser(isManagerRole(user));
  if (!visibleTabs.some((t) => t.key === state.selectedTab)) state.selectedTab = 'IN_WORK';
  const activeTabMeta = visibleTabs.find((t) => t.key === state.selectedTab) || visibleTabs[0];

  return `
    <header class="intra-header">
      ${headerWaveRibbonSvg()}
      <div class="header-row list-header-row">
        <div class="header-left">
          <div class="avatar-circle">
            ${esc(initialsOf(user.displayName))}
            <span class="avatar-dot"></span>
          </div>
          <div class="header-title-wrap">
            <div class="header-title">${esc(user.displayName)}</div>
            <div class="header-subtitle">${esc(user.position || user.login)}</div>
          </div>
        </div>
        <div class="header-actions list-header-actions">
          <div class="header-mode-stack ${isManagerRole(user) ? 'has-mgr-btn' : ''}">
            <span class="gps-header-pill header-gps-inline ${state.locationStatus === 'READY' ? '' : 'warn'}" title="Статус геолокации">
              ${svgIcon('location', 12)} GPS
            </span>
            ${isManagerRole(user) ? `
              <button type="button" class="mgr-switch-eng-btn" id="switch-to-mgr-btn" title="Вернуться в Отдел менеджера">
                ${svgIcon('map', 14)} <span class="mgr-switch-label-full">Отдел менеджера</span><span class="mgr-switch-label-short">Менеджер</span>
              </button>
            ` : ''}
          </div>
          <button type="button" class="icon-btn-header" id="list-refresh-btn" title="Обновить">
            ${svgIcon('refresh', 20)}
          </button>
          <button type="button" class="icon-btn-header" id="logout-btn" title="Выйти">
            ${svgIcon('logout', 20)}
          </button>
        </div>
      </div>
    </header>

    <section class="controls-panel">
      <div class="controls-inner">
        <div class="input-box">
          <span class="input-ico">${svgIcon('search', 18)}</span>
          <input id="search-input" type="text" placeholder="Поиск по всем разделам..." value="${esc(state.searchQuery)}">
          <span id="clear-search-slot">${state.searchQuery ? `
            <button type="button" id="clear-search-btn" style="color:var(--text-secondary);padding:4px;" title="Очистить">
              ${svgIcon('close', 16)}
            </button>
          ` : ''}</span>
        </div>

        <div class="filters-bar-row">
          <div class="filters-bar-left">
            <span class="live-dot"></span>
            <strong id="active-tab-name-slot" class="active-tab-name">${esc(activeTabMeta.label)}</strong>
          </div>
          <div class="tabs-grid-3" role="tablist" aria-label="Разделы заявок">
            ${visibleTabs.map((t) => {
              const active = state.selectedTab === t.key;
              const activeCls = active ? `active-${t.tone}` : '';
              const countText = formatCountSpaced(tabCounts[t.key] ?? 0);
              return `
                <button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" class="tab-btn tab-icon-btn tone-${t.tone} ${activeCls}" data-tab="${t.key}" title="${esc(t.label)}" aria-label="${esc(t.label)}: ${countText}">
                  <span class="tab-btn-ico">${svgIcon(t.icon, 20)}</span>
                  <span class="tab-count-val" data-tab-count="${t.key}">${countText}</span>
                </button>
              `;
            }).join('')}
          </div>
          <div class="filters-bar-right" id="refresh-meta-status">${state.listRefreshing ? 'Синхронизация...' : (state.lastUpdatedTime ? `Обновлено: ${esc(state.lastUpdatedTime)}` : 'Загрузка...')}</div>
        </div>

        <div id="search-scope-slot">${renderSearchScopeHtml(activeTabMeta, selectedTabMatchCount, totalSearchMatches)}</div>
      </div>
    </section>

    <div id="list-progress-slot">${activeBusy ? '<div class="progress-line"><div class="progress-line-bar"></div></div>' : ''}</div>

    <main class="page-list">
      <div id="list-banners-slot" style="display:flex;flex-direction:column;gap:10px;">${renderListBannersHtml()}</div>
      <div id="list-cards-slot" style="display:flex;flex-direction:column;gap:10px;">${renderListCardsHtml(visible)}</div>
    </main>
  `;
}

function renderPhotoCategoryBlock(docKey, d) {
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
      <div class="avr-metric-banner ${hasCounter ? 'ok' : 'warn'}" id="avr-counter-banner" role="button" tabindex="0">
        <div class="avr-metric-top">
          <div>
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
        <div class="avr-metric-banner ${hasColorCounter ? 'ok' : ''}" id="avr-color-counter-banner" role="button" tabindex="0"
          style="${hasColorCounter ? '' : 'border-color:rgba(30,126,200,0.35);'}">
          <div class="avr-metric-top">
            <div>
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
        <button type="button" class="btn btn-outline btn-sm btn-full" id="add-color-counter-btn" style="border-radius:12px;">
          + Добавить цветной счётчик
        </button>
      `}

      <div class="avr-metric-banner ${serialBannerClass}" id="avr-serial-banner" role="button" tabindex="0">
        <div class="avr-metric-top">
          <div>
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
              ? `<span class="pill pill-emerald" style="border-radius:8px;padding:2px 8px;font-size:11px;">Приложено: ${pendingOfType.length + serverOfType.length}</span>`
              : (isReqEffective
                ? '<span class="pill pill-amber" style="border-radius:8px;padding:2px 8px;font-size:11px;">Обязательно</span>'
                : '<span class="pill pill-neutral" style="border-radius:8px;padding:2px 8px;font-size:11px;">Необязательно</span>')}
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
                  ? `<button type="button" class="btn btn-soft btn-sm" style="font-size:11px;min-height:28px;padding:3px 6px;border-radius:9px;" data-cycle-type="${p.id}">
                       ${svgIcon('swapHoriz', 12)} <span>Сменить (${PhotoDocumentTypeLock.formatRemainingMmSs(p.createdAtEpochMs)})</span>
                     </button>`
                  : `<span class="pill pill-neutral" style="justify-content:center;font-size:11px;border-radius:9px;">${svgIcon('lock', 11)} Зафиксировано</span>`}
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

function renderDetail() {
  const d = state.detail;
  const queued = state.outboxByTaskId.get(state.currentTaskId);

  return `
    <header class="intra-header">
      ${headerWaveRibbonSvg()}
      <div class="header-row">
        <div class="header-left">
          <button type="button" class="icon-btn-plain" id="detail-back-btn" title="Назад">
            ${svgIcon('arrowBack', 22)}
          </button>
          <div class="header-title-wrap">
            <div class="header-title">Заявка #${esc(state.currentTaskId)}</div>
            <div class="header-subtitle">${esc(d?.statusName || 'Загрузка...')}</div>
          </div>
        </div>
        <div class="header-actions">
          <button type="button" class="icon-btn-plain" id="detail-refresh-btn" title="Обновить">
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
    ` : renderDetailBody(d, queued)}
  `;
}

function renderDetailBody(d, queued) {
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

  return `
    <main class="detail-scroll">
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
      <label class="spv-postpone-card ${isSpvMode ? 'checked' : ''}" for="spv-postpone-cb">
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
            <label class="no-access-row ${state.noAccess ? 'checked' : ''}" for="no-access-checkbox">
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

            ${renderPhotoCategoryBlock('TEST_LIST', d)}
            ${renderPhotoCategoryBlock('CONFIG_LIST', d)}
            ${renderPhotoCategoryBlock('AVR', d)}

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
                <span class="pill ${filledRows > 0 ? 'pill-emerald' : 'pill-neutral'}" style="border-radius:8px;padding:2px 8px;font-size:11px;">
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
          engineerDisplayName: repo.session?.displayName || '',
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
                <span class="pill ${sel ? 'pill-emerald' : 'pill-neutral'}" style="border-radius:8px;padding:2px 8px;font-size:11px;">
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
                <label class="no-access-row ${state.otherWarehouse ? 'checked' : ''}" for="other-warehouse-checkbox">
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
            <span class="card-title">${!d.isCurrentlyRepaired && d.isCommentRequiredForRepaired ? 'Комментарий к заявке (обязательно)' : 'Комментарий к заявке (необязательно)'}</span>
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
        ${state.saveActionMessage ? `<div style="font-size:12px;color:var(--red);font-weight:600;text-align:left;background:var(--red-tint);border-radius:10px;padding:8px 10px;white-space:pre-wrap;word-break:break-word;max-height:140px;overflow-y:auto;line-height:1.35;">${esc(state.saveActionMessage)}</div>` : ''}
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

function renderModal() {
  const m = state.modal;
  if (!m) {
    modalRoot.innerHTML = '';
    return;
  }

  if (m.kind === 'LOGOUT_CONFIRM') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Выйти из аккаунта?</strong>
            <button type="button" id="close-logout-modal" style="padding:4px;">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:14px;color:var(--text-secondary);">Текущая сессия будет завершена.</div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-logout-btn">Отмена</button>
            <button type="button" class="btn btn-amber" id="confirm-logout-btn">Выйти</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-logout-modal').onclick =
      modalRoot.querySelector('#cancel-logout-btn').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#confirm-logout-btn').onclick = () => {
      state.modal = null;
      renderModal();
      managerPortal.destroy();
      repo.logoutImmediate();
      state.screen = 'LOGIN';
      render();
    };
    return;
  }

  if (m.kind === 'VPS_CONFIG') {
    const curUrl = resolvePortalBaseUrl();
    const curKey = resolveTelemetryKey();
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Сервер Отдела менеджера (VPS)</strong>
            <button type="button" id="close-vps-modal" style="padding:4px;">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">
            Укажите адрес вашего сервера (по умолчанию <code>https://intraservice-mobile.lantaservice.ru</code>) для Отдела менеджера, карты GPS и скрытых логов.
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <label style="font-size:12px;font-weight:600;color:var(--text-secondary);">Адрес сервера (URL)</label>
            <input id="vps-url-input" type="url" class="mgr-input" placeholder="https://intraservice-mobile.lantaservice.ru" value="${esc(curUrl)}">
            <label style="font-size:12px;font-weight:600;color:var(--text-secondary);">Ключ телеметрии X-Telemetry-Key (необязательно)</label>
            <input id="vps-key-input" type="text" class="mgr-input" placeholder="Оставьте пустым, если не задан" value="${esc(curKey)}">
          </div>
          <div id="vps-status-msg" style="font-size:12px;color:var(--text-secondary);"></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline-neutral" id="clear-vps-btn">Сбросить</button>
            <button type="button" class="btn btn-primary" id="save-vps-btn">Проверить и сохранить</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-vps-modal').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#clear-vps-btn').onclick = () => {
      savePortalBaseUrl('');
      saveTelemetryKey('');
      state.modal = null;
      renderModal();
      render();
      showToast('Адрес сервера VPS сброшен');
    };
    modalRoot.querySelector('#save-vps-btn').onclick = async () => {
      const urlVal = modalRoot.querySelector('#vps-url-input').value.trim();
      const keyVal = modalRoot.querySelector('#vps-key-input').value.trim();
      const statusEl = modalRoot.querySelector('#vps-status-msg');
      if (!urlVal) {
        savePortalBaseUrl('');
        saveTelemetryKey('');
        state.modal = null;
        renderModal();
        render();
        return;
      }
      statusEl.textContent = 'Проверка подключения к серверу...';
      statusEl.style.color = 'var(--text-secondary)';
      try {
        await ManagerApiClient.checkConfig(urlVal);
        savePortalBaseUrl(urlVal);
        saveTelemetryKey(keyVal);
        state.modal = null;
        renderModal();
        render();
        showToast('Сервер VPS подключён и сохранён', 'success');
      } catch (err) {
        savePortalBaseUrl(urlVal);
        saveTelemetryKey(keyVal);
        statusEl.textContent = `Адрес сохранён, но сервер пока недоступен: ${err?.message || 'ошибка сети'}`;
        statusEl.style.color = 'var(--amber)';
        render();
      }
    };
    return;
  }

  if (m.kind === 'TRANSITION_CONFIRM') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Сменить этап заявки?</strong>
            <button type="button" id="close-tr-modal" style="padding:4px;">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:14px;color:var(--text-secondary);">
            Перевести заявку в статус <strong>«${esc(m.statusName)}»</strong>, чтобы затем открыть статус «Починил»?
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-tr-btn">Отмена</button>
            <button type="button" class="btn btn-primary" id="confirm-tr-btn">Перевести</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-tr-modal').onclick =
      modalRoot.querySelector('#cancel-tr-btn').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#confirm-tr-btn').onclick = () => {
      const { statusId, statusName } = m;
      state.modal = null;
      renderModal();
      performIntermediateTransition(statusId, statusName);
    };
    return;
  }

  if (m.kind === 'CHOOSE_DOC_BEFORE_CAPTURE') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Тип документа</strong>
            <button type="button" id="close-choose-doc-modal">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">Выберите категорию перед съёмкой или выбором фото:</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${Object.values(PHOTO_DOC_TYPES).map((meta) => `
              <button type="button" class="btn btn-outline-neutral" style="justify-content:space-between;" data-pick-doc-before="${meta.key}">
                <span><strong>${esc(meta.shortTitle)}</strong> - ${esc(meta.fullTitle)}</span>
                ${meta.isRequired ? '<span class="pill pill-amber">Обяз.</span>' : ''}
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-choose-doc-modal').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelectorAll('[data-pick-doc-before]').forEach((b) => {
      b.onclick = () => {
        const docKey = b.dataset.pickDocBefore;
        const preferCamera = m.preferCamera;
        state.modal = null;
        renderModal();
        triggerPhotoInput({ preferCamera, preselectedType: docKey });
      };
    });
    return;
  }

  if (m.kind === 'PHOTO_REVIEW') {
    const imgUrl = m.previewUrls[m.selectedVariant];
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Проверка скана и выбор формата</strong>
            <button type="button" id="modal-cancel-photo" style="padding:4px;">${svgIcon('close', 20)}</button>
          </div>
          <img src="${esc(imgUrl)}" alt="Предпросмотр" style="width:100%;max-height:38dvh;object-fit:contain;border-radius:12px;background:#0F172A;">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
            <button type="button" class="btn btn-sm ${m.selectedVariant === 'SCAN_BW' ? 'btn-primary' : 'btn-outline-neutral'}" data-variant="SCAN_BW">Ч/Б Скан</button>
            <button type="button" class="btn btn-sm ${m.selectedVariant === 'COLOR' ? 'btn-primary' : 'btn-outline-neutral'}" data-variant="COLOR">Цвет</button>
            <button type="button" class="btn btn-sm ${m.selectedVariant === 'ORIGINAL' ? 'btn-primary' : 'btn-outline-neutral'}" data-variant="ORIGINAL">Оригинал</button>
          </div>
          <div style="font-size:13px;font-weight:700;margin-top:4px;">Тип документа:</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${Object.values(PHOTO_DOC_TYPES).map((meta) => `
              <button type="button" class="btn btn-sm ${m.selectedDocType === meta.key ? 'btn-emerald' : 'btn-outline-neutral'}"
                style="justify-content:space-between;" data-choose-doctype="${meta.key}">
                <span>${esc(meta.shortTitle)} - ${esc(meta.fullTitle)}</span>
                <span>${m.selectedDocType === meta.key ? svgIcon('checkCircle', 16) : ''}</span>
              </button>
            `).join('')}
          </div>
          <button type="button" class="btn btn-primary btn-full" id="modal-confirm-photo" ${!m.selectedDocType ? 'disabled' : ''}>
            Прикрепить документ
          </button>
        </div>
      </div>
    `;
    modalRoot.querySelector('#modal-cancel-photo').onclick = () => {
      Object.values(m.previewUrls).forEach((u) => URL.revokeObjectURL(u));
      state.modal = null;
      renderModal();
    };
    modalRoot.querySelectorAll('[data-variant]').forEach((b) => {
      b.onclick = () => { m.selectedVariant = b.dataset.variant; renderModal(); };
    });
    modalRoot.querySelectorAll('[data-choose-doctype]').forEach((b) => {
      b.onclick = () => { m.selectedDocType = b.dataset.chooseDoctype; renderModal(); };
    });
    modalRoot.querySelector('#modal-confirm-photo').onclick = confirmPhotoReviewModal;
    return;
  }

  if (m.kind === 'COUNTER_MANUAL') {
    const isColor = Boolean(m.isColor);
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">${isColor ? 'Цветной счётчик копий' : 'Счётчик копий (АВР)'}</strong>
            <button type="button" id="close-counter-modal">${svgIcon('close', 20)}</button>
          </div>
          ${m.hint ? `<div class="banner banner-warn">${esc(m.hint)}</div>` : ''}
          <div class="input-box">
            <input id="manual-counter-input" type="text" inputmode="numeric" placeholder="${isColor ? 'Например: 42150' : 'Например: 2320'}" value="${esc(m.value)}">
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-counter-btn">Отмена</button>
            <button type="button" class="btn btn-primary" id="save-counter-btn">Сохранить</button>
          </div>
        </div>
      </div>
    `;
    const inputEl = modalRoot.querySelector('#manual-counter-input');
    inputEl.focus();
    modalRoot.querySelector('#close-counter-modal').onclick =
      modalRoot.querySelector('#cancel-counter-btn').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#save-counter-btn').onclick = () => {
      const clean = TaskSaveValidator.normalizeCounterDigits(inputEl.value);
      if (isColor) {
        state.colorCounterEditedByUser = true;
        state.colorCounterValue = clean;
        if (clean) state.showColorCounter = true;
      } else {
        state.counterEditedByUser = true;
        state.counterValue = clean;
        state.counterSourceLabel = clean ? 'MANUAL' : '';
      }
      state.modal = null;
      renderModal();
      render();
    };
    return;
  }

  if (m.kind === 'COUNTER_CROP') {
    const r = m.rect;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Область счётчика на АВР</strong>
            <button type="button" id="close-crop-modal">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">Проведите пальцем по фото АВР, чтобы выделить рамкой поле со счётчиком копий.</div>
          <div class="crop-stage" id="crop-stage">
            <img src="${esc(m.photoUrl)}" alt="АВР">
            <div class="crop-rect" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%;"></div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-primary);cursor:pointer;">
            <input type="checkbox" id="remember-crop-tpl-chk" ${m.rememberTemplate ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--brand-primary);">
            Запомнить шаблон АВР для следующих заявок
          </label>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-crop-btn">Отмена</button>
            <button type="button" class="btn btn-primary" id="apply-crop-btn" ${m.recognizing ? 'disabled' : ''}>
              ${m.recognizing ? 'Распознавание...' : 'Распознать цифры'}
            </button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#remember-crop-tpl-chk')?.addEventListener('change', (e) => {
      m.rememberTemplate = e.target.checked;
    });
    const stage = modalRoot.querySelector('#crop-stage');
    const rectEl = stage.querySelector('.crop-rect');
    let dragStart = null;
    const toNorm = (clientX, clientY) => {
      const box = stage.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (clientX - box.left) / box.width)),
        y: Math.max(0, Math.min(1, (clientY - box.top) / box.height))
      };
    };
    stage.onpointerdown = (ev) => {
      dragStart = toNorm(ev.clientX, ev.clientY);
      stage.setPointerCapture(ev.pointerId);
    };
    stage.onpointermove = (ev) => {
      if (!dragStart) return;
      const cur = toNorm(ev.clientX, ev.clientY);
      const x = Math.min(dragStart.x, cur.x);
      const y = Math.min(dragStart.y, cur.y);
      const w = Math.max(0.06, Math.abs(cur.x - dragStart.x));
      const h = Math.max(0.04, Math.abs(cur.y - dragStart.y));
      m.rect = { x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) };
      rectEl.style.left = `${m.rect.x * 100}%`;
      rectEl.style.top = `${m.rect.y * 100}%`;
      rectEl.style.width = `${m.rect.w * 100}%`;
      rectEl.style.height = `${m.rect.h * 100}%`;
    };
    const onUp = () => { dragStart = null; };
    stage.onpointerup = onUp;
    stage.onpointercancel = onUp;

    modalRoot.querySelector('#close-crop-modal').onclick =
      modalRoot.querySelector('#cancel-crop-btn').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#apply-crop-btn').onclick = async () => {
      if (m.rememberTemplate) {
        StorageService.saveAvrCropRoiTemplate(m.rect);
      }
      m.recognizing = true;
      renderModal();
      const recognized = await recognizeCounterInCropRect(m.photoBlob, m.rect);
      m.recognizing = false;
      if (recognized) {
        state.counterEditedByUser = true;
        state.counterValue = TaskSaveValidator.normalizeCounterDigits(recognized);
        state.counterSourceLabel = 'CROP';
        state.ocrAttemptedNoCounter = false;
        state.lastManualCrop = { rect: { ...m.rect }, docType: m.docType || 'AVR' };
        state.modal = null;
        renderModal();
        render();
        showToast(`Распознано: ${groupThousands(state.counterValue)}`, 'success');
      } else {
        renderModal();
        showToast('Цифры в области не распознаны - уточните рамку или введите вручную', 'error');
      }
    };
    return;
  }

  if (m.kind === 'SERIAL_MANUAL') {
    const expectedFromTicket = extractExpectedSerialFromTicket(state.detail?.name || '', state.detail?.description || '');
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Серийный номер (S/N)</strong>
            <button type="button" id="close-sn-modal">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);">Буквы O автоматически заменяются на цифру 0.</div>
          <div class="input-box">
            <input id="manual-sn-input" type="text" autocapitalize="characters" placeholder="Например: CNG9D4V0G3" value="${esc(m.value)}">
          </div>
          ${expectedFromTicket ? `
            <button type="button" class="btn btn-soft btn-sm btn-full" id="fill-sn-from-ticket-btn">
              Подставить из заявки: ${esc(expectedFromTicket)}
            </button>
          ` : ''}
          <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
            ${m.value ? `<button type="button" class="btn btn-soft-danger btn-sm" id="clear-sn-btn">Очистить</button>` : ''}
            <button type="button" class="btn btn-soft btn-sm" id="open-sn-scanner-from-manual">${svgIcon('qrScanner', 16)} Сканер</button>
            <button type="button" class="btn btn-primary btn-sm" id="save-sn-btn">Применить</button>
          </div>
        </div>
      </div>
    `;
    const inputEl = modalRoot.querySelector('#manual-sn-input');
    inputEl.focus();
    modalRoot.querySelector('#close-sn-modal').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#fill-sn-from-ticket-btn')?.addEventListener('click', () => {
      inputEl.value = expectedFromTicket;
    });
    modalRoot.querySelector('#clear-sn-btn')?.addEventListener('click', () => {
      state.serialEditedByUser = true;
      updateSerialWithTicketCheck('', '');
      state.modal = null;
      renderModal();
      render();
    });
    modalRoot.querySelector('#open-sn-scanner-from-manual').onclick = openSerialCameraScanner;
    modalRoot.querySelector('#save-sn-btn').onclick = () => {
      state.serialEditedByUser = true;
      updateSerialWithTicketCheck(inputEl.value, 'MANUAL');
      state.modal = null;
      renderModal();
      render();
    };
    return;
  }

  if (m.kind === 'SERIAL_SCANNER') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Сканировать серийный номер</strong>
            <button type="button" id="close-scan-modal">${svgIcon('close', 20)}</button>
          </div>
          <div class="camera-video-wrap">
            <video id="serial-scan-video" playsinline muted></video>
            <div class="scanner-reticle"></div>
          </div>
          <div class="banner banner-sky">${esc(m.statusText)}</div>
          ${m.foundSerial ? `
            <div class="banner banner-emerald">
              <strong>Найден S/N: ${esc(m.foundSerial)}</strong>
            </div>
          ` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline-neutral btn-sm" id="scan-ocr-frame-btn" ${m.ocrBusy ? 'disabled' : ''}>
              ${m.ocrBusy ? 'Распознавание...' : 'Считать текст S/N с кадра'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" style="flex:1;" id="use-found-sn-btn" ${!m.foundSerial ? 'disabled' : ''}>
              Использовать S/N
            </button>
          </div>
        </div>
      </div>
    `;
    const videoEl = modalRoot.querySelector('#serial-scan-video');
    if (m.stream && videoEl && videoEl.srcObject !== m.stream) {
      videoEl.srcObject = m.stream;
      videoEl.play().catch(() => {});
    }
    modalRoot.querySelector('#close-scan-modal').onclick = stopSerialScannerModal;
    modalRoot.querySelector('#scan-ocr-frame-btn').onclick = captureFrameAndOcrSerial;
    modalRoot.querySelector('#use-found-sn-btn').onclick = () => {
      if (m.foundSerial) {
        updateSerialWithTicketCheck(m.foundSerial, 'SCANNER');
      }
      stopSerialScannerModal();
      render();
    };
    return;
  }

  if (m.kind === 'WAREHOUSE_PICKER') {
    const renderWhItems = (searchText) => {
      const q = String(searchText || '').trim().toLowerCase();
      const filtered = !q ? m.options : m.options.filter((o) => o.name.toLowerCase().includes(q));
      if (filtered.length === 0) {
        return '<div style="padding:18px;text-align:center;color:var(--text-secondary);font-size:13px;">Совпадений не найдено</div>';
      }
      return filtered.map((opt) => {
        const sel = state.selectedWarehouseOption?.id === opt.id;
        return `
          <button type="button" class="warehouse-opt-btn ${sel ? 'selected' : ''}" data-pick-wh="${opt.id}">
            <span style="flex:1;text-align:left;">${esc(opt.name)}</span>
            ${sel ? svgIcon('checkCircle', 18) : ''}
          </button>
        `;
      }).join('');
    };
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">${esc(m.title)}</strong>
            <button type="button" id="close-wh-modal">${svgIcon('close', 20)}</button>
          </div>
          <div class="input-box">
            <span class="input-ico">${svgIcon('search', 18)}</span>
            <input id="wh-search-input" type="text" placeholder="Поиск склада..." value="${esc(m.search || '')}">
          </div>
          <div class="warehouse-picker-list">${renderWhItems(m.search)}</div>
        </div>
      </div>
    `;
    const searchEl = modalRoot.querySelector('#wh-search-input');
    const listEl = modalRoot.querySelector('.warehouse-picker-list');
    searchEl.focus();
    searchEl.addEventListener('input', (e) => {
      m.search = e.target.value;
      if (listEl) listEl.innerHTML = renderWhItems(m.search);
    });
    modalRoot.querySelector('#close-wh-modal').onclick = () => { state.modal = null; renderModal(); };
    listEl?.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-pick-wh]');
      if (!btn) return;
      const pickedId = Number(btn.dataset.pickWh);
      const opt = m.options.find((o) => o.id === pickedId);
      if (opt) {
        state.selectedWarehouseOption = opt;
        state.warehouseAutoSelected = false;
        state.warehouseManualOverride = true;
      }
      state.modal = null;
      renderModal();
      render();
    });
    return;
  }

  if (m.kind === 'NOTIF_FIRST_PROMPT') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <strong style="font-size:18px;">Уведомления о заявках и сроках</strong>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.45;">
            Разрешите системные уведомления, чтобы сразу получать сигнал о новых заявках и предупреждение за 1 час до истечения срока.
          </p>
          <div style="display:flex;gap:10px;">
            <button type="button" class="btn btn-outline" style="flex:1;" id="notif-prompt-later">Позже</button>
            <button type="button" class="btn btn-primary" style="flex:1.4;" id="notif-prompt-allow">Включить уведомления</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#notif-prompt-later').onclick = () => {
      try { localStorage.setItem('intra_pwa_notif_prompt_seen', '1'); } catch {}
      state.modal = null;
      renderModal();
    };
    const allowBtn = modalRoot.querySelector('#notif-prompt-allow');
    allowBtn.onclick = () => {
      allowBtn.disabled = true;
      allowBtn.textContent = 'Запрос...';
      requestNotificationPermissionSync(true);
    };
    return;
  }

  if (m.kind === 'NOTIF_RESET_HELP') {
    const ios = isIosDevice();
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:17px;">Сброс блокировки уведомлений</strong>
            <button type="button" id="close-notif-help">${svgIcon('close', 20)}</button>
          </div>
          <p style="font-size:13px;color:var(--text-secondary);line-height:1.45;">
            Браузер ранее запретил уведомления для этого сайта - политикой браузеров сайт не может сам сбросить запрет. Сделайте 2 шага:
          </p>
          <div style="background:var(--bg-ice);border:1px solid var(--subtle-border);border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.5;color:var(--text-primary);">
            ${ios ? `
              1. Откройте на iPhone <strong>Настройки -> Уведомления -> IntraService</strong> и включите <strong>Допуск уведомлений</strong>.<br>
              2. Если открыто в Safari (не на экране «Домой»), сначала добавьте сайт: <strong>Поделиться -> На экран «Домой»</strong>.
            ` : `
              1. Нажмите на иконку настроек сайта/замка слева от адреса <strong>${esc(window.location.host || 'intraservice-mobile.lantaservice.ru')}</strong>.<br>
              2. Переключите пункт <strong>«Уведомления»</strong> в положение <strong>«Разрешить»</strong> (или нажмите «Сбросить разрешения»).
            `}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn btn-primary" id="notif-help-recheck">Проверить снова</button>
            <button type="button" class="btn btn-outline" id="notif-help-inapp">Включить звуковые оповещения в окне</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-notif-help').onclick = () => { state.modal = null; renderModal(); };
    modalRoot.querySelector('#notif-help-recheck').onclick = () => {
      const cur = getNotifPermState();
      state.notificationPermission = cur;
      if (cur === 'granted') {
        state.modal = null;
        renderModal();
        showToast('Уведомления разрешены и включены', 'success');
        if (repo.session) {
          processWebNotificationsForTickets(repo.session.userId, state.buckets.IN_WORK).catch(() => {});
        }
        render();
      } else if (cur === 'default') {
        state.modal = null;
        renderModal();
        requestNotificationPermissionSync(true);
      } else {
        showToast('В настройках браузера всё ещё стоит запрет на уведомления', 'error');
      }
    };
    modalRoot.querySelector('#notif-help-inapp').onclick = () => {
      state.inAppAlertsEnabled = true;
      try { localStorage.setItem('intra_pwa_inapp_alerts', '1'); } catch {}
      playAlertTone();
      state.modal = null;
      renderModal();
      showToast('Звуковые и экранные оповещения о новых заявках и сроках включены', 'success');
      render();
    };
    return;
  }

  if (m.kind === 'IMAGE_PREVIEW') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="preview-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:15px;">${esc(m.title)}</strong>
            <button type="button" id="close-preview-modal">${svgIcon('close', 20)}</button>
          </div>
          <img src="${esc(m.url)}" alt="${esc(m.title)}" style="width:100%;max-height:70dvh;object-fit:contain;border-radius:10px;background:#0F172A;">
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-preview-modal').onclick = () => {
      if (m.ownedUrl) URL.revokeObjectURL(m.url);
      state.modal = null;
      renderModal();
    };
  }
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
      render();
    });
    document.getElementById('grant-geo-btn')?.addEventListener('click', requestGeoOnLogin);
    document.getElementById('copy-vpn-host-login')?.addEventListener('click', copyDomainToClipboard);
    document.getElementById('copy-diag-login')?.addEventListener('click', () => copyDiagnosticToClipboard(state.loginDiagnostic));
    document.getElementById('login-version-pill')?.addEventListener('click', () => {
      versionTapCount += 1;
      if (versionTapTimer) clearTimeout(versionTapTimer);
      if (versionTapCount >= 5) {
        versionTapCount = 0;
        state.modal = { kind: 'VPS_CONFIG' };
        renderModal();
      } else {
        versionTapTimer = setTimeout(() => { versionTapCount = 0; }, 3000);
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
      state.screen = 'MANAGER_PORTAL';
      managerPortal.setSession(repo.session);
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
        state.selectedTab = nextTab;
        if (state.searchQuery.trim()) {
          state.searchScopedToTab = true;
        }
        state.tickets = state.buckets[nextTab] || [];
        if (!patchListUiInPlace()) render();
      });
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
    document.getElementById('detail-back-btn')?.addEventListener('click', () => {
      revokePendingUrls();
      terminateOcrWorker();
      state.screen = 'LIST';
      state.tickets = state.buckets[state.selectedTab] || repo.getCachedTickets();
      render();
    });
    document.getElementById('detail-refresh-btn')?.addEventListener('click', () => reloadDetailPreservingEdits({ forceRefresh: true }));
    document.getElementById('detail-retry-btn')?.addEventListener('click', () => reloadDetailPreservingEdits({ forceRefresh: true }));

    document.getElementById('toggle-info-btn')?.addEventListener('click', () => {
      state.isInfoExpanded = !state.isInfoExpanded;
      render();
    });
    document.getElementById('toggle-status-btn')?.addEventListener('click', () => {
      state.isStatusExpanded = !state.isStatusExpanded;
      render();
    });
    document.getElementById('toggle-docs-btn')?.addEventListener('click', () => {
      state.isDocsExpanded = !state.isDocsExpanded;
      render();
    });

    document.getElementById('toggle-repaired-btn')?.addEventListener('click', () => {
      state.markAsRepaired = !state.markAsRepaired;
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

    document.getElementById('avr-counter-banner')?.addEventListener('click', (ev) => {
      if (ev.target.closest('button')) return;
      openManualCounterModal();
    });
    document.getElementById('avr-serial-banner')?.addEventListener('click', (ev) => {
      if (ev.target.closest('button')) return;
      openManualSerialModal();
    });
    document.getElementById('show-all-history-btn')?.addEventListener('click', () => {
      state.historyShowAll = true;
      render();
    });
    document.getElementById('copy-geo-addr-btn')?.addEventListener('click', () => {
      if (state.geoSnapshot?.fullAddress) {
        copyTextToClipboard(state.geoSnapshot.fullAddress, 'Адрес скопирован');
      }
    });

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

    document.getElementById('toggle-history-btn')?.addEventListener('click', () => {
      state.isHistoryExpanded = !state.isHistoryExpanded;
      render();
    });
    document.getElementById('toggle-geo-btn')?.addEventListener('click', () => {
      state.isGeoExpanded = !state.isGeoExpanded;
      render();
    });
    document.getElementById('refresh-geo-btn')?.addEventListener('click', refreshDetailGeo);
    document.getElementById('spv-postpone-cb')?.addEventListener('change', (ev) => {
      state.postponeDeadline = Boolean(ev.target.checked);
      state.saveActionMessage = null;
      render();
    });
    document.getElementById('save-ticket-btn')?.addEventListener('click', handleSaveTicket);
    document.getElementById('detail-sync-now-btn')?.addEventListener('click', syncOutboxWithUi);
    document.getElementById('detail-cancel-outbox-btn')?.addEventListener('click', async () => {
      if (!repo.session) return;
      await StorageService.removeOutboxEntry(repo.session.userId, state.currentTaskId);
      await refreshOutboxState();
      state.markAsRepaired = false;
      render();
    });
  }
}

function render() {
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
}

async function bootstrap() {
  bootstrapPortalUrlFromQuery();
  if ('serviceWorker' in navigator) {
    let reloadingForSw = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadingForSw) return;
      if (!userApprovedSwReload && isUserBusyForSwUpdate()) {
        state.swUpdateWaiting = true;
        renderSwUpdateBanner();
        return;
      }
      const reloadKey = `intra_sw_reloaded_${APP_VERSION}`;
      if (!userApprovedSwReload && sessionStorage.getItem(reloadKey)) return;
      reloadingForSw = true;
      sessionStorage.setItem(reloadKey, '1');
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
  TelemetryClient.logEvent({
    eventType: 'APP_BOOT',
    login: repo.session?.login || state.loginInput || '',
    fio: repo.session?.displayName || '',
    message: `Запуск PWA ${APP_VERSION} (geo=${state.locationStatus})`
  });
  if (repo.session && state.locationStatus === 'READY' && state.geoSnapshot?.latitude != null) {
    TelemetryClient.recordGeo({
      login: repo.session.login,
      fio: repo.session.displayName,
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
      if (ev.data?.type === 'OPEN_TASK' && Number(ev.data?.taskId) > 0 && repo.session) {
        openTicketDetail(Number(ev.data.taskId));
      }
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      state.notificationPermission = getNotifPermState();
      if (repo.session && state.screen === 'LIST' && !state.listLoading && !state.listRefreshing) {
        loadTickets(false);
      }
    }
  });

  if (repo.session && shouldOpenManagerPortal(repo.session)) {
    state.screen = 'MANAGER_PORTAL';
    managerPortal.setSession(repo.session);
    render();
    managerPortal.activate(repo.session);
  } else if (repo.session && (state.locationStatus === 'READY' || isManagerRole(repo.session))) {
    if (openTaskParam > 0) {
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
    if (repo.session && state.locationStatus !== 'READY' && !isManagerRole(repo.session)) {
      state.screen = 'LOGIN';
    }
    render();
  }

  autoRefreshTimer = setInterval(() => {
    if (document.visibilityState === 'hidden') return;
    if (state.screen === 'LIST' && repo.session && !state.listLoading && !state.listRefreshing) {
      loadTickets(false);
    }
  }, AUTO_REFRESH_INTERVAL_MS);

  deadlineWatchTimer = setInterval(() => {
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
