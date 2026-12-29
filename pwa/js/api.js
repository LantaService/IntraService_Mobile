import {
  FIXED_BASE_URL,
  REPAIRED_STATUS_KEYWORD,
  REPAIRED_STATUS_NAME,
  SPV_STATUS_NAME,
  SERVER_HOST_DISPLAY,
  resolveIntraBaseUrl
} from './constants.js';
import {
  PhotoDocumentTypeLock,
  TaskSaveValidator,
  buildDeferredPhotoName,
  buildOnlinePhotoName,
  buildSubmissionComment,
  encodeBasicAuth,
  enrichToStatuses,
  extractCustomFieldDisplayOverrides,
  extractCustomFieldValues,
  extractExpectedSerialFromTicket,
  extractFileTokensFromRaw,
  extractRawTaskAddress,
  extractTicketAddress,
  findBestRepairedTarget,
  findBestSpvTarget,
  isSpvStatusName,
  findClosedStatusIds,
  findDocumentRequiredStatusIds,
  findRejectedStatusIds,
  formatApiDateTime,
  formatDetailedApiError,
  formatLocalDateTime,
  isAllowedListStatusName,
  isDirectRepairedEligibleStatus,
  isSafeIntermediateHopStatus,
  isOverdueDate,
  isRejectedStatusName,
  isVpnBlockedHttpStatus,
  isWithinLast30Days,
  mergeActiveWithAppCompletedRepaired,
  mergeStatusMaps,
  mergeTaskTypeFields,
  needsTaskTypeOptionsFetch,
  normalizeStatusName,
  parseAttachments,
  parseLifetimeEvent,
  parsePaginator,
  parseTaskStatusesFlexible,
  parseTaskTypeFields,
  prioritizeStatusTransitions,
  resolveCustomFieldsMeta,
  stripHtmlToText,
  thirtyDaysAgoIsoDate
} from './formatters.js';
import { reverseGeocodeSnapshot } from './geo.js';
import { StorageService } from './storage.js';

export class IntraApiError extends Error {
  constructor(message, {
    status = 0,
    isNetwork = false,
    isUnauthorized = false,
    isVpnSuspected = false,
    diagnostic = ''
  } = {}) {
    super(message);
    this.status = status;
    this.isNetwork = isNetwork;
    this.isUnauthorized = isUnauthorized;
    this.isVpnSuspected = isVpnSuspected;
    this.diagnostic = diagnostic;
  }
}

export class IntraRepository {
  constructor() {
    this.session = StorageService.loadSession();
    this.statusesById = new Map();
    this.hasFullStatusCatalog = false;
    this.detailCache = new Map();
    this.detailFreshAtMs = new Map();
    this.inFlightDetailFetches = new Map();
    this.taskTypeFieldsCache = new Map();
    this.taskTypeFetchedKeys = new Set();
    this._activeDetailPrefetch = null;
    this._activeBucketsPrefetch = null;
    this._bgStatusRefreshStarted = false;
    this._hydratePersistentDetailCaches();
    this._mergeStatuses(StorageService.loadStatusCatalog(), { persist: false });
    const hintedRepaired = StorageService.loadRepairedStatusHint();
    if (hintedRepaired) {
      this._mergeStatuses([hintedRepaired], { persist: false });
    }
    this.isSyncingOutbox = false;
    this.onUnauthorized = null;
    this.onOutboxSynced = null;
    this.onLogoutCleanup = null;
    this._ticketCacheRam = null;
  }

  _hydratePersistentDetailCaches() {
    const savedTt = StorageService.loadTaskTypeFieldsCache();
    for (const [k, v] of Object.entries(savedTt)) {
      if (Array.isArray(v) && v.length > 0) {
        this.taskTypeFieldsCache.set(k, v);
        this.taskTypeFetchedKeys.add(k);
      }
    }
    if (this.session?.userId) {
      const uid = this.session.userId;
      const savedDetails = StorageService.loadDetailCache(uid);
      for (const d of savedDetails) {
        if (d && d.id != null && !this.detailCache.has(Number(d.id))) {
          this.detailCache.set(Number(d.id), d);
        }
      }
      if (savedDetails.length === 0 && typeof StorageService.loadDetailCacheAsync === 'function') {
        StorageService.loadDetailCacheAsync(uid)
          .then((asyncDetails) => {
            if (this.session?.userId !== uid) return;
            for (const d of asyncDetails) {
              if (d && d.id != null && !this.detailCache.has(Number(d.id))) {
                this.detailCache.set(Number(d.id), d);
              }
            }
          })
          .catch(() => {});
      }
    }
  }

  _allStatusesList() {
    return Array.from(this.statusesById.values());
  }

  _mergeStatuses(list, { persist = false } = {}) {
    if (!Array.isArray(list) || list.length === 0) return this._allStatusesList();
    this.statusesById = mergeStatusMaps(this.statusesById, list);
    const all = this._allStatusesList();
    const repaired = findBestRepairedTarget(all);
    if (repaired) {
      StorageService.saveRepairedStatusHint(repaired);
    }
    if (persist) {
      StorageService.saveStatusCatalog(all);
    }
    return all;
  }

  _headers(explicitAuth = null, extra = {}) {
    const authHeader = explicitAuth ||
      (this.session ? encodeBasicAuth(this.session.login, this.session.password) : null);
    if (!authHeader) {
      throw new IntraApiError('Требуется авторизация', { status: 401, isUnauthorized: true });
    }
    return {
      Authorization: authHeader,
      Accept: 'application/json',
      ...extra
    };
  }

  async _buildDiagnosticNetworkError(err, path, attemptTimeout, baseUrl) {
    const uaShort = typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 90) : '';
    const rawErr = `${err?.name || 'Error'}: ${err?.message || String(err || 'unknown')}`;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return new IntraApiError('Нет подключения к интернету (устройство в офлайне).', {
        isNetwork: true,
        isVpnSuspected: false,
        diagnostic: `OFFLINE | ${path}`
      });
    }
    if (err?.name === 'AbortError') {
      const sec = Math.max(1, Math.round(attemptTimeout / 1000));
      return new IntraApiError(
        `Превышено время ожидания ответа от ${SERVER_HOST_DISPLAY} (${sec} с). Проверьте скорость сети или корпоративный прокси.`,
        {
          isNetwork: true,
          isVpnSuspected: false,
          diagnostic: `TIMEOUT_${sec}s | ${path} | ${uaShort}`
        }
      );
    }

    let probeOk = false;
    let probeErr = '';
    const probeController = new AbortController();
    const probeTimer = setTimeout(() => probeController.abort(), 5000);
    try {
      await fetch(`${baseUrl}/`, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: probeController.signal
      });
      probeOk = true;
    } catch (pErr) {
      probeErr = `${pErr?.name || 'Error'}: ${pErr?.message || String(pErr || 'failed')}`;
    } finally {
      clearTimeout(probeTimer);
    }

    if (probeOk) {
      return new IntraApiError(
        `Сервер ${SERVER_HOST_DISPLAY} доступен, но браузер или корпоративный прокси заблокировал API-запрос (CORS/OPTIONS). Откройте ссылку напрямую в Safari или Chrome (не внутри Bitrix24).`,
        {
          isNetwork: true,
          isVpnSuspected: false,
          diagnostic: `CORS_BLOCKED | ${rawErr} | ${path} | ${uaShort}`
        }
      );
    }

    const isProbeTimeout = probeErr.startsWith('AbortError');
    const code = isProbeTimeout ? 'TLS_TIMEOUT' : 'TLS_OR_NETWORK_BLOCKED';
    const reason = isProbeTimeout ? 'таймаут 5 с при проверке сервера' : 'разрыв или блокировка TLS-соединения';
    return new IntraApiError(
      `Не удалось установить защищённое соединение с ${SERVER_HOST_DISPLAY} (${reason}). Возможная причина: TLS/сертификат, корпоративный прокси, iCloud Private Relay или VPN.`,
      {
        isNetwork: true,
        isVpnSuspected: true,
        diagnostic: `${code} | ${rawErr} | probe=${probeErr} | ${path} | ${uaShort}`
      }
    );
  }

  async _request(path, { method = 'GET', explicitAuth = null, body = null, headers = {}, timeoutMs = 18000 } = {}) {
    const baseUrl = resolveIntraBaseUrl();
    const url = `${baseUrl}/${path.replace(/^\/+/, '')}`;
    const canRetry = !(body instanceof FormData);
    const maxAttempts = canRetry ? 2 : 1;
    let lastErr = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const attemptTimeout = attempt === 1 ? timeoutMs : Math.max(timeoutMs, 26000);
      const timer = setTimeout(() => controller.abort(), attemptTimeout);
      try {
        const resp = await fetch(url, {
          method,
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          headers: this._headers(explicitAuth, headers),
          body,
          signal: controller.signal
        });
        if (resp.status === 401 && !explicitAuth && this.session) {
          this.logoutImmediate();
          if (this.onUnauthorized) this.onUnauthorized();
          throw new IntraApiError('Сессия истекла (401). Войдите повторно.', {
            status: 401,
            isUnauthorized: true,
            diagnostic: `HTTP_401 | ${path}`
          });
        }
        const ct = resp.headers.get('Content-Type') || '';
        if (isVpnBlockedHttpStatus(resp.status, ct)) {
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 450));
            continue;
          }
          throw new IntraApiError(
            `Сервер ${baseUrl} вернул HTML-заглушку (HTTP ${resp.status}). Проверьте VPN или корпоративный прокси.`,
            {
              status: resp.status,
              isNetwork: true,
              isVpnSuspected: true,
              diagnostic: `WAF_OR_PROXY_HTTP_${resp.status} | ct=${ct} | ${path}`
            }
          );
        }
        return resp;
      } catch (err) {
        if (err instanceof IntraApiError) {
          lastErr = err;
          if (!err.isNetwork || attempt >= maxAttempts) throw err;
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        if (attempt < maxAttempts && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        throw await this._buildDiagnosticNetworkError(err, path, attemptTimeout, baseUrl);
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr || new IntraApiError('Ошибка сети', { isNetwork: true, diagnostic: `NETWORK_UNKNOWN | ${path}` });
  }

  async login(rawLogin, password, rememberMe = true) {
    const cleanLogin = String(rawLogin || '').trim();
    if (!cleanLogin || !password) {
      throw new IntraApiError('Укажите логин или E-mail и пароль');
    }

    const candidates = [];
    const hinted = StorageService.loadAuthHint(cleanLogin);
    if (hinted && hinted !== cleanLogin) {
      candidates.push({ login: hinted, isEmailFallback: false });
    }
    candidates.push({ login: cleanLogin, isEmailFallback: false });
    if (cleanLogin.includes('@')) {
      const localPart = cleanLogin.split('@')[0].trim();
      if (localPart && !candidates.some((c) => c.login === localPart)) {
        candidates.push({ login: localPart, isEmailFallback: true });
      }
    }

    let lastStatus = 0;
    for (const candidateObj of candidates) {
      const candidate = candidateObj.login;
      const auth = encodeBasicAuth(candidate, password);
      const resp = await this._request('api/user?getcurrentuserinfo=true', { explicitAuth: auth, timeoutMs: 20000 });
      lastStatus = resp.status;
      if (resp.ok) {
        const user = await resp.json();
        if (user.IsArchive) {
          throw new IntraApiError('Учётная запись заблокирована (архивная)');
        }
        if (candidateObj.isEmailFallback && user.Email && user.Email.trim().toLowerCase() !== cleanLogin.toLowerCase()) {
          throw new IntraApiError('Неверный логин или пароль', { status: 401 });
        }
        const effectiveLogin = (user.Login && String(user.Login).trim()) ? String(user.Login).trim() : candidate;
        StorageService.saveAuthHint(cleanLogin, effectiveLogin);
        const session = {
          userId: user.Id,
          login: effectiveLogin,
          password,
          displayName: user.Name || effectiveLogin,
          email: user.Email || null,
          phone: user.MobilePhone || user.Phone || null,
          position: user.Position || null,
          roleType: user.RoleType ?? null,
          role: 'engineer',
          portalToken: null,
          portalBaseUrl: null,
          canSwitchToEngineer: false,
          hasIntraSession: true,
          workspaceMode: 'engineer'
        };
        this.session = session;
        this._ticketCacheRam = null;
        StorageService.saveSession(session);
        StorageService.saveRememberedCredentials(cleanLogin, password, rememberMe);
        this._hydratePersistentDetailCaches();
        this.startPrefetchBuckets();
        return session;
      }
      if (resp.status !== 401 && resp.status !== 403) {
        throw new IntraApiError(`Ошибка сервера авторизации (HTTP ${resp.status})`, { status: resp.status });
      }
    }
    throw new IntraApiError('Неверный логин или пароль', { status: lastStatus || 401 });
  }

  setPortalSession({
    login,
    password = '',
    displayName = '',
    role = 'manager',
    portalToken = '',
    portalBaseUrl = '',
    canSwitchToEngineer = false,
    hasIntraSession = false,
    userId = 0,
    rememberMe = true
  }) {
    const cleanLogin = String(login || '').trim();
    const session = {
      userId: Number(userId || 0) || 0,
      login: cleanLogin,
      password: String(password || ''),
      displayName: String(displayName || cleanLogin).trim(),
      email: null,
      phone: null,
      position: role === 'admin' ? 'Администратор' : 'Менеджер',
      roleType: null,
      role,
      portalToken: String(portalToken || ''),
      portalBaseUrl: String(portalBaseUrl || ''),
      canSwitchToEngineer: Boolean(canSwitchToEngineer),
      hasIntraSession: Boolean(hasIntraSession),
      workspaceMode: 'manager'
    };
    this.session = session;
    this._ticketCacheRam = null;
    StorageService.saveSession(session);
    StorageService.saveRememberedCredentials(cleanLogin, password, rememberMe);
    return session;
  }

  updateWorkspaceMode(mode) {
    if (!this.session) return null;
    this.session = { ...this.session, workspaceMode: mode === 'engineer' ? 'engineer' : 'manager' };
    StorageService.saveSession(this.session);
    return this.session;
  }

  async ensureIntraSessionForAdmin() {
    if (!this.session) throw new IntraApiError('Требуется авторизация');
    if (this.session.userId > 0 && this.session.password) {
      return this.session;
    }
    if (!this.session.login || !this.session.password) {
      throw new IntraApiError('Для режима инженера требуется вход по корпоративному логину IntraService');
    }
    const prevPortal = {
      role: this.session.role,
      portalToken: this.session.portalToken,
      portalBaseUrl: this.session.portalBaseUrl,
      canSwitchToEngineer: this.session.canSwitchToEngineer
    };
    const intra = await this.login(this.session.login, this.session.password, true);
    this.session = {
      ...intra,
      ...prevPortal,
      hasIntraSession: true,
      workspaceMode: 'engineer'
    };
    StorageService.saveSession(this.session);
    return this.session;
  }

  logoutImmediate() {
    const prevUserId = this.session?.userId;
    this.session = null;
    this.lastBuckets = null;
    this.statusesById.clear();
    this.hasFullStatusCatalog = false;
    this._bgStatusRefreshStarted = false;
    this.taskTypeFieldsCache.clear();
    this.taskTypeFetchedKeys.clear();
    this._ticketCacheRam = null;
    this._activeBucketsPrefetch = null;
    this._activeDetailPrefetch = null;
    this.detailCache.clear();
    this.detailFreshAtMs.clear();
    this.inFlightDetailFetches.clear();
    if (prevUserId) {
      StorageService.clearDetailCache(prevUserId);
    }
    StorageService.clearSession();
    this.onLogoutCleanup?.();
  }

  getCachedTickets() {
    if (!this.session) {
      this._ticketCacheRam = null;
      return [];
    }
    if (this._ticketCacheRam && this._ticketCacheRam.userId === this.session.userId) {
      return this._ticketCacheRam.items;
    }
    const base = StorageService.loadTicketCache(this.session.userId);
    const completed = StorageService.loadAppCompletedRepaired(this.session.userId);
    const merged = mergeActiveWithAppCompletedRepaired(base, completed);
    this._ticketCacheRam = { userId: this.session.userId, items: merged };
    return merged;
  }

  getCachedBuckets() {
    if (!this.session) {
      return { IN_WORK: [], COMPLETED: [], REQUIRES_DOCUMENT: [], OBSERVER: [], CLOSED: [], REJECTED: [] };
    }
    const saved = StorageService.loadBucketCache(this.session.userId);
    if (saved) {
      const localCompleted = StorageService.loadAppCompletedRepaired(this.session.userId)
        .filter((t) => !isRejectedStatusName(t.statusName) && isWithinLast30Days(t.changedRaw, t.changedText));
      if (localCompleted.length > 0) {
        const doneIds = new Set(saved.COMPLETED.map((t) => t.id));
        const mergedDone = [...saved.COMPLETED];
        for (const c of localCompleted) {
          if (!doneIds.has(c.id)) {
            doneIds.add(c.id);
            mergedDone.push(c);
          }
        }
        return {
          ...saved,
          IN_WORK: saved.IN_WORK.filter((t) => !doneIds.has(t.id)),
          COMPLETED: mergedDone.sort((a, b) => Number(b.id) - Number(a.id))
        };
      }
      return saved;
    }
    const cached = this.getCachedTickets();
    return {
      IN_WORK: cached.filter((t) => !t.hasHadRepairedStatus && !t.isClosed && !t.isRejected),
      COMPLETED: cached.filter((t) => (t.hasHadRepairedStatus || t.isClosed) && !t.isRejected),
      REQUIRES_DOCUMENT: [],
      OBSERVER: [],
      CLOSED: [],
      REJECTED: []
    };
  }

  async _ensureStatuses(forceRefresh = false) {
    if (!forceRefresh && this.statusesById.size > 0) {
      if (!this.hasFullStatusCatalog && !this._bgStatusRefreshStarted) {
        this._bgStatusRefreshStarted = true;
        this._ensureStatuses(true).catch(() => {});
      }
      return this._allStatusesList();
    }
    try {
      const resp = await this._request('api/taskstatus');
      if (resp.ok) {
        const raw = await resp.json();
        const parsed = parseTaskStatusesFlexible(raw);
        if (parsed.length > 0) {
          this.hasFullStatusCatalog = true;
          return this._mergeStatuses(parsed, { persist: true });
        }
      }
    } catch {
      // Optional fallback
    }
    return this._allStatusesList();
  }

  async _discoverRepairedStatus() {
    let found = findBestRepairedTarget(this._allStatusesList()) || StorageService.loadRepairedStatusHint();
    if (found) {
      this._mergeStatuses([found], { persist: false });
      return found;
    }

    await this._ensureStatuses(true);
    found = findBestRepairedTarget(this._allStatusesList());
    if (found) return found;

    // Step 2: Query IsFixed=true per IntraService API 4.47
    try {
      const resp = await this._request('api/taskstatus?IsFixed=true');
      if (resp.ok) {
        const parsed = parseTaskStatusesFlexible(await resp.json());
        this._mergeStatuses(parsed, { persist: true });
        found = findBestRepairedTarget(this._allStatusesList());
        if (found) return found;
      }
    } catch {
      // Continue discovery
    }

    // Step 3 & 4: Harvest statuses + historical tasks without StatusIds filter
    const taskQueries = [];
    if (this.session?.userId) {
      taskQueries.push(`api/task?ExecutorIds=${this.session.userId}&include=status&sort=${encodeURIComponent('Changed desc')}&pagesize=100&page=1`);
    }
    taskQueries.push(`api/task?include=status&sort=${encodeURIComponent('Changed desc')}&pagesize=50&page=1`);

    for (const q of taskQueries) {
      try {
        const resp = await this._request(q);
        if (resp.ok) {
          const data = await resp.json();
          const combined = [...(Array.isArray(data?.Statuses) ? data.Statuses : [])];
          const tasks = Array.isArray(data?.Tasks) ? data.Tasks : [];
          for (const t of tasks) {
            if (t?.StatusId != null && t?.StatusName) {
              combined.push({
                Id: Number(t.StatusId),
                Name: String(t.StatusName).trim(),
                IsFixed: Boolean(t.StatusIsFixed),
                IsFinal: Boolean(t.StatusIsFinal)
              });
            }
          }
          this._mergeStatuses(combined, { persist: true });
          found = findBestRepairedTarget(this._allStatusesList());
          if (found) return found;
        }
      } catch {
        // Continue discovery
      }
    }

    return StorageService.loadRepairedStatusHint();
  }

  async _fetchTasksPaged({ executorId = null, observerId = null, statusIds = [], archive = null, changedMoreThan = null, maxPages = 8 }) {
    const params = [];
    if (executorId != null) params.push(`ExecutorIds=${encodeURIComponent(String(executorId))}`);
    if (observerId != null) params.push(`ObserverIds=${encodeURIComponent(String(observerId))}`);
    if (Array.isArray(statusIds) && statusIds.length > 0) {
      params.push(`StatusIds=${encodeURIComponent(statusIds.join(','))}`);
    }
    if (archive === true || archive === false) {
      params.push(`archive=${archive ? 'true' : 'false'}`);
    }
    if (changedMoreThan) {
      params.push(`ChangedMoreThan=${encodeURIComponent(String(changedMoreThan))}`);
    }
    params.push('include=status,priority,service');
    params.push(`sort=${encodeURIComponent('Changed desc')}`);
    params.push('pagesize=200');
    const baseQuery = params.join('&');

    const resp1 = await this._request(`api/task?${baseQuery}&page=1`);
    if (!resp1.ok) {
      throw new IntraApiError(`Не удалось загрузить заявки (HTTP ${resp1.status})`, { status: resp1.status });
    }
    const data1 = await resp1.json();
    if (Array.isArray(data1.Statuses) && data1.Statuses.length > 0) {
      this._mergeStatuses(data1.Statuses, { persist: false });
    }
    const list1 = Array.isArray(data1.Tasks) ? data1.Tasks : [];
    const allTasks = [...list1];
    const paginator = parsePaginator(data1.Paginator);
    const totalPages = Math.min(maxPages, Math.max(1, Number(paginator?.PageCount || 1)));
    if (totalPages > 1 && list1.length > 0) {
      const pageNums = [];
      for (let p = 2; p <= totalPages; p += 1) pageNums.push(p);
      const extraPages = new Array(pageNums.length).fill(null);
      let cursor = 0;
      const workerCount = Math.min(3, pageNums.length);
      const runPageWorker = async () => {
        while (cursor < pageNums.length) {
          const idx = cursor;
          cursor += 1;
          const p = pageNums[idx];
          extraPages[idx] = await this._request(`api/task?${baseQuery}&page=${p}`)
            .then(async (r) => (r.ok ? r.json() : null))
            .catch(() => null);
        }
      };
      await Promise.all(Array.from({ length: workerCount }, () => runPageWorker()));
      for (const data of extraPages) {
        if (!data) continue;
        if (Array.isArray(data.Statuses) && data.Statuses.length > 0) {
          this._mergeStatuses(data.Statuses, { persist: false });
        }
        if (Array.isArray(data.Tasks)) {
          allTasks.push(...data.Tasks);
        }
      }
    }
    return allTasks;
  }

  _buildItemsFromTasks(allTasks, {
    applyAllowedStatusFilter = true,
    includeClosed = false,
    isClosedFlag = false,
    isObserverFlag = false
  } = {}) {
    const statusById = this.statusesById;
    const allStatuses = this._allStatusesList();
    const items = [];
    const seenIds = new Set();

    const historyMap = StorageService.loadRepairedHistoryMap(this.session.userId);
    const repairedIds = new Set(
      allStatuses
        .filter((s) => String(s.Name || '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD))
        .map((s) => s.Id)
    );

    for (const t of allTasks) {
      if (!t || seenIds.has(t.Id)) continue;
      seenIds.add(t.Id);
      const stObj = t.StatusId != null ? statusById.get(t.StatusId) : null;
      const stName = String(t.StatusName || stObj?.Name || '').trim();
      const isFinal = Boolean(t.StatusIsFinal || stObj?.IsFinal);
      const hasClosedDate = Boolean(t.Closed && String(t.Closed).trim());
      const isRejected = isRejectedStatusName(stName);
      if (!includeClosed && (isFinal || hasClosedDate || isRejected)) continue;
      if (applyAllowedStatusFilter && (!isAllowedListStatusName(stName) || isRejected)) continue;

      const attachments = parseAttachments(t, resolveIntraBaseUrl());
      const hasAvrAttached = attachments.some(
        (a) => PhotoDocumentTypeLock.detectTypeFromFileName(a.name) === 'AVR'
      );
      const rawDesc = stripHtmlToText(t.Description || '');
      const preview = rawDesc.length > 140 ? `${rawDesc.slice(0, 140)}...` : rawDesc;
      const isCurRep = !isRejected && (stName.toLowerCase().includes(REPAIRED_STATUS_KEYWORD) || repairedIds.has(t.StatusId));
      const cacheKey = `${t.Id}|${String(t.Changed || '')}`;
      const cachedHad = historyMap[cacheKey] === true;
      const isClosed = !isRejected && Boolean(isClosedFlag || isFinal || hasClosedDate || normalizeStatusName(stName).includes('закрыт'));

      items.push({
        id: t.Id,
        name: String(t.Name || `Заявка #${t.Id}`).trim(),
        descriptionPreview: preview,
        descriptionFull: rawDesc,
        statusId: t.StatusId ?? null,
        statusName: stName,
        priorityId: t.PriorityId ?? null,
        priorityName: String(t.PriorityName || '').trim(),
        serviceName: String(t.ServiceName || '').trim(),
        categories: String(t.Categories || '').trim(),
        typeName: String(t.TypeName || '').trim(),
        typeId: t.TypeId ?? t.TaskTypeId ?? null,
        serviceId: t.ServiceId ?? null,
        creatorName: String(t.Creator || '').trim(),
        creatorPhone: t.CreatorMobilePhone || t.CreatorPhone || null,
        executors: String(t.Executors || '').trim(),
        createdText: formatApiDateTime(t.Created),
        createdRaw: String(t.Created || ''),
        changedText: formatApiDateTime(t.Changed),
        changedRaw: String(t.Changed || ''),
        closedRaw: String(t.Closed || ''),
        deadlineText: formatApiDateTime(t.Deadline),
        deadlineRaw: String(t.Deadline || ''),
        isOverdue: Boolean(t.ResolutionOverdue) || isOverdueDate(t.Deadline),
        attachmentCount: attachments.length,
        hasAvrAttached,
        isClosed,
        isRejected,
        isObserverTicket: Boolean(isObserverFlag),
        hasHadRepairedStatus: Boolean(
          applyAllowedStatusFilter && isAllowedListStatusName(stName)
            ? isCurRep
            : (isCurRep || cachedHad)
        ),
        isLifetimeChecked: Boolean(isCurRep || (cacheKey in historyMap))
      });
    }
    return items;
  }

  async loadOpenTickets() {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    const statuses = await this._ensureStatuses();
    const targetIds = statuses
      .filter((s) => isAllowedListStatusName(s.Name))
      .map((s) => s.Id);

    const repairedIds = statuses
      .filter((s) => normalizeStatusName(s.Name).includes(REPAIRED_STATUS_KEYWORD))
      .map((s) => s.Id);
    const closedIds = findClosedStatusIds(statuses);
    const completedStatusIds = Array.from(new Set([...repairedIds, ...closedIds]));
    const since30 = thirtyDaysAgoIsoDate();

    const [allTasks, compLive, compArch] = await Promise.all([
      this._fetchTasksPaged({
        executorId: this.session.userId,
        statusIds: targetIds,
        maxPages: 8
      }),
      completedStatusIds.length > 0
        ? this._fetchTasksPaged({
            executorId: this.session.userId,
            statusIds: completedStatusIds,
            archive: false,
            changedMoreThan: since30,
            maxPages: 3
          }).catch(() => [])
        : Promise.resolve([]),
      completedStatusIds.length > 0
        ? this._fetchTasksPaged({
            executorId: this.session.userId,
            statusIds: completedStatusIds,
            archive: true,
            changedMoreThan: since30,
            maxPages: 3
          }).catch(() => [])
        : Promise.resolve([])
    ]);

    const activeItems = this._buildItemsFromTasks(allTasks, {
      applyAllowedStatusFilter: true,
      includeClosed: false
    });
    const serverCompletedItems = this._buildItemsFromTasks([...compLive, ...compArch], {
      applyAllowedStatusFilter: false,
      includeClosed: true
    })
      .filter((t) => isWithinLast30Days(t.changedRaw, t.changedText))
      .map((t) => ({ ...t, hasHadRepairedStatus: true, isLifetimeChecked: true }));

    StorageService.saveTicketCache(this.session.userId, activeItems);
    this._ticketCacheRam = null;
    const localCompleted = StorageService.loadAppCompletedRepaired(this.session.userId)
      .filter((t) => isWithinLast30Days(t.changedRaw, t.changedText));
    return mergeActiveWithAppCompletedRepaired(activeItems, [...serverCompletedItems, ...localCompleted]);
  }

  async loadFilteredTickets(filter = 'ALL') {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    if (filter === 'ALL') {
      return this.loadOpenTickets();
    }
    const statuses = await this._ensureStatuses();

    if (filter === 'REQUIRES_DOCUMENT') {
      const docIds = findDocumentRequiredStatusIds(statuses);
      if (docIds.length > 0) {
        const tasks = await this._fetchTasksPaged({
          executorId: this.session.userId,
          statusIds: docIds,
          maxPages: 5
        });
        return this._buildItemsFromTasks(tasks, {
          applyAllowedStatusFilter: false,
          includeClosed: false
        });
      }
      const open = await this.loadOpenTickets();
      return open.filter((it) => !it.hasAvrAttached && !it.hasHadRepairedStatus && !it.isClosed);
    }

    if (filter === 'OBSERVER') {
      const since30 = thirtyDaysAgoIsoDate();
      const [liveObs, archObs] = await Promise.all([
        this._fetchTasksPaged({
          observerId: this.session.userId,
          archive: false,
          maxPages: 6
        }),
        this._fetchTasksPaged({
          observerId: this.session.userId,
          archive: true,
          changedMoreThan: since30,
          maxPages: 3
        }).catch(() => [])
      ]);
      return this._buildItemsFromTasks([...liveObs, ...archObs], {
        applyAllowedStatusFilter: false,
        includeClosed: true,
        isObserverFlag: true
      }).map((item) => {
        if (item.isRejected) return null;
        const isDone = item.hasHadRepairedStatus || item.isClosed;
        if (isDone) {
          return isWithinLast30Days(item.changedRaw, item.changedText)
            ? { ...item, hasHadRepairedStatus: true, isLifetimeChecked: true }
            : null;
        }
        return item;
      }).filter(Boolean);
    }

    if (filter === 'CLOSED') {
      const closedIds = findClosedStatusIds(statuses);
      const since30 = thirtyDaysAgoIsoDate();
      const [archTasks, liveTasks] = await Promise.all([
        this._fetchTasksPaged({
          executorId: this.session.userId,
          statusIds: closedIds,
          archive: true,
          changedMoreThan: since30,
          maxPages: 3
        }).catch(() => []),
        this._fetchTasksPaged({
          executorId: this.session.userId,
          statusIds: closedIds,
          archive: false,
          changedMoreThan: since30,
          maxPages: 3
        }).catch(() => [])
      ]);
      const built = this._buildItemsFromTasks([...archTasks, ...liveTasks], {
        applyAllowedStatusFilter: false,
        includeClosed: true,
        isClosedFlag: true
      });
      return built.filter((t) => (
        !t.isRejected &&
        (t.isClosed || normalizeStatusName(t.statusName).includes('закрыт')) &&
        isWithinLast30Days(t.changedRaw, t.changedText)
      )).map((t) => ({ ...t, hasHadRepairedStatus: true, isClosed: true, isRejected: false, isLifetimeChecked: true }));
    }

    return this.loadOpenTickets();
  }

  startPrefetchBuckets() {
    if (!this.session) return null;
    const uid = this.session.userId;
    if (this._activeBucketsPrefetch && this._activeBucketsPrefetch.userId === uid) {
      return this._activeBucketsPrefetch;
    }
    const entry = {
      userId: uid,
      latestBuckets: null,
      listeners: new Set(),
      promise: null
    };
    entry.promise = this._executeAllTicketBuckets({
      onProgress: (buckets, meta) => {
        entry.latestBuckets = buckets;
        for (const fn of entry.listeners) {
          try { fn(buckets, meta); } catch {}
        }
      }
    }).finally(() => {
      if (this._activeBucketsPrefetch === entry) {
        this._activeBucketsPrefetch = null;
      }
    });
    this._activeBucketsPrefetch = entry;
    return entry;
  }

  async loadAllTicketBuckets({ onProgress = null } = {}) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    const existing = this._activeBucketsPrefetch;
    if (existing && existing.userId === this.session.userId) {
      if (existing.latestBuckets && typeof onProgress === 'function') {
        try { onProgress(existing.latestBuckets, { isPartial: true }); } catch {}
      }
      if (typeof onProgress === 'function') {
        existing.listeners.add(onProgress);
      }
      try {
        return await existing.promise;
      } finally {
        if (typeof onProgress === 'function') {
          existing.listeners.delete(onProgress);
        }
      }
    }
    return this._executeAllTicketBuckets({ onProgress });
  }

  async _executeAllTicketBuckets({ onProgress = null } = {}) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    const statuses = await this._ensureStatuses();
    const targetIds = statuses.filter((s) => isAllowedListStatusName(s.Name)).map((s) => s.Id);
    const repairedIds = statuses
      .filter((s) => normalizeStatusName(s.Name).includes(REPAIRED_STATUS_KEYWORD))
      .map((s) => s.Id);
    const closedIds = findClosedStatusIds(statuses);
    const docIds = findDocumentRequiredStatusIds(statuses);
    const rejectedIds = findRejectedStatusIds(statuses);

    const activeDocIds = Array.from(new Set([...targetIds, ...docIds]));
    const doneRejIds = Array.from(new Set([...repairedIds, ...closedIds, ...rejectedIds]));
    const since30 = thirtyDaysAgoIsoDate();

    // Wave 1: 3 fast non-archive queries (browser allocates all concurrent sockets here)
    const [activeDocTasks, doneRejLive, obsLive] = await Promise.all([
      this._fetchTasksPaged({
        executorId: this.session.userId,
        statusIds: activeDocIds,
        archive: false,
        maxPages: 6
      }),
      doneRejIds.length > 0
        ? this._fetchTasksPaged({
            executorId: this.session.userId,
            statusIds: doneRejIds,
            archive: false,
            changedMoreThan: since30,
            maxPages: 3
          }).catch(() => [])
        : Promise.resolve([]),
      this._fetchTasksPaged({
        observerId: this.session.userId,
        archive: false,
        maxPages: 5
      }).catch(() => [])
    ]);

    const assembleBuckets = (doneRejTasks, obsTasks, prevCached, isPartial) => {
      const updatedStatuses = this._allStatusesList();
      const docIdSet = new Set([...docIds, ...findDocumentRequiredStatusIds(updatedStatuses)]);
      const rejIdSet = new Set([...rejectedIds, ...findRejectedStatusIds(updatedStatuses)]);

      const rawActive = this._buildItemsFromTasks(activeDocTasks, {
        applyAllowedStatusFilter: true,
        includeClosed: false
      }).filter((t) => !t.isRejected && !t.isClosed);
      const activeInWorkIds = new Set(rawActive.map((t) => t.id));
      const IN_WORK = rawActive.map((t) => ({ ...t, hasHadRepairedStatus: false }));

      const builtDoneRej = this._buildItemsFromTasks(doneRejTasks, {
        applyAllowedStatusFilter: false,
        includeClosed: true
      });

      const execRejected = builtDoneRej
        .filter((t) => (t.isRejected || isRejectedStatusName(t.statusName) || rejIdSet.has(Number(t.statusId))) &&
          isWithinLast30Days(t.changedRaw, t.changedText))
        .map((t) => ({ ...t, isRejected: true }));

      const serverCompletedItems = builtDoneRej
        .filter((t) => !activeInWorkIds.has(t.id) &&
          !t.isRejected && !isRejectedStatusName(t.statusName) && !rejIdSet.has(Number(t.statusId)) &&
          isWithinLast30Days(t.changedRaw, t.changedText))
        .map((t) => ({ ...t, hasHadRepairedStatus: true, isLifetimeChecked: true }));

      const rawLocalCompleted = StorageService.loadAppCompletedRepaired(this.session.userId);
      const localCompleted = rawLocalCompleted.filter(
        (t) => !activeInWorkIds.has(t.id) && !isRejectedStatusName(t.statusName) && isWithinLast30Days(t.changedRaw, t.changedText)
      );
      if (!isPartial && localCompleted.length !== rawLocalCompleted.length) {
        StorageService.saveAppCompletedRepaired(this.session.userId, localCompleted);
        this._ticketCacheRam = null;
      }

      const cachedDone30 = (prevCached?.COMPLETED || [])
        .filter((t) => !activeInWorkIds.has(t.id) && !isRejectedStatusName(t.statusName) && isWithinLast30Days(t.changedRaw, t.changedText));

      const doneSeen = new Set();
      const mergedCompleted = [];
      for (const item of [...serverCompletedItems, ...localCompleted, ...cachedDone30]) {
        if (!item || activeInWorkIds.has(item.id) || doneSeen.has(item.id)) continue;
        doneSeen.add(item.id);
        mergedCompleted.push(item);
      }
      mergedCompleted.sort((a, b) => Number(b.id) - Number(a.id));

      const REQUIRES_DOCUMENT = docIdSet.size > 0
        ? this._buildItemsFromTasks(
            activeDocTasks.filter((t) => docIdSet.has(Number(t.StatusId))),
            { applyAllowedStatusFilter: false, includeClosed: false }
          ).filter((t) => !t.isRejected && !t.isClosed)
        : IN_WORK.filter((it) => !it.hasAvrAttached);

      const obsBuilt = this._buildItemsFromTasks(obsTasks, {
        applyAllowedStatusFilter: false,
        includeClosed: true,
        isObserverFlag: true
      });
      const obsSeen = new Set();
      const OBSERVER = [];
      const obsRejected = [];
      for (const item of obsBuilt) {
        if (item.isRejected || isRejectedStatusName(item.statusName)) {
          if (isWithinLast30Days(item.changedRaw, item.changedText)) {
            obsRejected.push({ ...item, isRejected: true });
          }
          continue;
        }
        const isDone = item.hasHadRepairedStatus || item.isClosed;
        if (isDone) {
          if (isWithinLast30Days(item.changedRaw, item.changedText) && !obsSeen.has(item.id)) {
            obsSeen.add(item.id);
            OBSERVER.push({ ...item, hasHadRepairedStatus: true, isLifetimeChecked: true });
          }
        } else if (!obsSeen.has(item.id)) {
          obsSeen.add(item.id);
          OBSERVER.push(item);
        }
      }
      for (const item of (prevCached?.OBSERVER || [])) {
        if (!item || item.isRejected || obsSeen.has(item.id)) continue;
        const isDone = item.hasHadRepairedStatus || item.isClosed;
        if (!isDone || isWithinLast30Days(item.changedRaw, item.changedText)) {
          obsSeen.add(item.id);
          OBSERVER.push(item);
        }
      }
      OBSERVER.sort((a, b) => Number(b.id) - Number(a.id));

      const closedSeen = new Set();
      const CLOSED = [];
      for (const t of serverCompletedItems) {
        if ((t.isClosed || normalizeStatusName(t.statusName).includes('закрыт')) && !closedSeen.has(t.id)) {
          closedSeen.add(t.id);
          CLOSED.push({ ...t, hasHadRepairedStatus: true, isClosed: true, isRejected: false, isLifetimeChecked: true });
        }
      }
      for (const t of (prevCached?.CLOSED || [])) {
        if (t && !closedSeen.has(t.id) && isWithinLast30Days(t.changedRaw, t.changedText)) {
          closedSeen.add(t.id);
          CLOSED.push(t);
        }
      }
      CLOSED.sort((a, b) => Number(b.id) - Number(a.id));

      const rejSeen = new Set();
      const REJECTED = [];
      const cachedRej30 = (prevCached?.REJECTED || []).filter((t) => isWithinLast30Days(t.changedRaw, t.changedText));
      for (const item of [...execRejected, ...obsRejected, ...cachedRej30]) {
        if (!item || rejSeen.has(item.id)) continue;
        rejSeen.add(item.id);
        REJECTED.push({ ...item, isRejected: true });
      }
      REJECTED.sort((a, b) => Number(b.id) - Number(a.id));

      return {
        IN_WORK,
        COMPLETED: mergedCompleted,
        REQUIRES_DOCUMENT,
        OBSERVER,
        CLOSED,
        REJECTED
      };
    };

    const prevCachedBuckets = StorageService.loadBucketCache(this.session.userId);
    const wave1Buckets = assembleBuckets(doneRejLive, obsLive, prevCachedBuckets, true);
    this.lastBuckets = wave1Buckets;
    if (typeof onProgress === 'function') {
      try { onProgress(wave1Buckets, { isPartial: true }); } catch {}
    }
    this.prefetchTopTicketDetails(wave1Buckets);

    // Wave 2: 2 background archive queries (last 30 days)
    const [doneRejArch, obsArch] = await Promise.all([
      doneRejIds.length > 0
        ? this._fetchTasksPaged({
            executorId: this.session.userId,
            statusIds: doneRejIds,
            archive: true,
            changedMoreThan: since30,
            maxPages: 3
          }).catch(() => [])
        : Promise.resolve([]),
      this._fetchTasksPaged({
        observerId: this.session.userId,
        archive: true,
        changedMoreThan: since30,
        maxPages: 3
      }).catch(() => [])
    ]);

    const finalBuckets = assembleBuckets(
      [...doneRejLive, ...doneRejArch],
      [...obsLive, ...obsArch],
      null,
      false
    );

    StorageService.saveTicketCache(this.session.userId, [...finalBuckets.IN_WORK, ...finalBuckets.COMPLETED]);
    StorageService.saveAppCompletedRepaired(this.session.userId, finalBuckets.COMPLETED);
    StorageService.saveBucketCache(this.session.userId, finalBuckets);
    this._ticketCacheRam = null;

    this.lastBuckets = finalBuckets;
    if (typeof onProgress === 'function') {
      try { onProgress(finalBuckets, { isPartial: false }); } catch {}
    }
    this.prefetchTopTicketDetails(finalBuckets);
    return finalBuckets;
  }

  prefetchTopTicketDetails(buckets) {
    if (!this.session?.userId || !buckets || this._activeDetailPrefetch) return;
    const now = Date.now();
    const userId = this.session.userId;
    const candidates = [
      ...(buckets.IN_WORK || []),
      ...(buckets.REQUIRES_DOCUMENT || []),
      ...(buckets.COMPLETED || []),
      ...(buckets.OBSERVER || []),
      ...(buckets.CLOSED || [])
    ];
    const orderedIds = [];
    const seen = new Set();
    for (const item of candidates) {
      const tid = Number(item?.id);
      if (!Number.isFinite(tid) || seen.has(tid)) continue;
      seen.add(tid);
      const freshAt = this.detailFreshAtMs.get(tid) || 0;
      if (now - freshAt > 120000) {
        orderedIds.push(tid);
        if (orderedIds.length >= 10) break;
      }
    }
    if (orderedIds.length === 0) return;

    this._activeDetailPrefetch = (async () => {
      try {
        // Fetch first ticket alone to populate taskTypeFieldsCache for lightweight subsequent calls
        if (this.session?.userId !== userId) return;
        await this.loadTicketDetailFast(orderedIds[0], { forceRefresh: false }).catch(() => {});
        for (let i = 1; i < orderedIds.length; i += 2) {
          if (this.session?.userId !== userId) return;
          const batch = orderedIds.slice(i, i + 2);
          await Promise.all(batch.map((tid) => this.loadTicketDetailFast(tid, { forceRefresh: false }).catch(() => {})));
        }
      } finally {
        this._activeDetailPrefetch = null;
      }
    })();
  }

  async resolveRepairedHistoryForTickets(items) {
    if (!this.session || !Array.isArray(items) || items.length === 0) return null;
    const statuses = await this._ensureStatuses();
    const repairedIds = new Set(
      statuses
        .filter((s) => String(s.Name || '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD))
        .map((s) => s.Id)
    );
    const historyMap = StorageService.loadRepairedHistoryMap(this.session.userId);
    const pending = items.filter((it) => !it.hasHadRepairedStatus && !it.isLifetimeChecked).slice(0, 40);
    if (pending.length === 0) return null;

    let changedAny = false;
    const concurrency = 5;
    for (let i = 0; i < pending.length; i += concurrency) {
      const batch = pending.slice(i, i + concurrency);
      await Promise.all(batch.map(async (it) => {
        try {
          const resp = await this._request(`api/tasklifetime?taskid=${it.id}&include=status&pagesize=100&page=1`, { timeoutMs: 8000 });
          if (!resp.ok) return;
          const body = await resp.json();
          const stList = Array.isArray(body?.Statuses) ? body.Statuses : [];
          for (const s of stList) {
            if (String(s.Name || '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD)) repairedIds.add(s.Id);
          }
          const rows = Array.isArray(body?.TaskLifetimes) ? body.TaskLifetimes : [];
          const hit = rows.some((ev) => {
            const stId = ev?.StatusId != null ? Number(ev.StatusId) : null;
            const stN = String(ev?.StatusName || ev?.Status || '').toLowerCase();
            return (stId != null && repairedIds.has(stId)) || stN.includes(REPAIRED_STATUS_KEYWORD);
          });
          historyMap[`${it.id}|${it.changedRaw || ''}`] = hit;
          changedAny = true;
        } catch {
          // Non-fatal
        }
      }));
    }
    if (!changedAny) return null;
    StorageService.saveRepairedHistoryMap(this.session.userId, historyMap);
    const refreshed = items.map((it) => {
      const key = `${it.id}|${it.changedRaw || ''}`;
      if (key in historyMap) {
        return {
          ...it,
          hasHadRepairedStatus: Boolean(it.hasHadRepairedStatus || historyMap[key]),
          isLifetimeChecked: true
        };
      }
      return it;
    });
    StorageService.saveTicketCache(this.session.userId, refreshed);
    this._ticketCacheRam = null;
    return refreshed;
  }

  getCachedDetailPreview(taskId) {
    const numId = Number(taskId);
    if (this.detailCache.size === 0 && this.session?.userId) {
      this._hydratePersistentDetailCaches();
    }
    if (this.detailCache.has(numId)) {
      return this.detailCache.get(numId);
    }
    let item = this.getCachedTickets().find((t) => Number(t.id) === Number(taskId));
    if (!item && this.lastBuckets) {
      for (const arr of Object.values(this.lastBuckets)) {
        item = (arr || []).find((t) => Number(t.id) === Number(taskId));
        if (item) break;
      }
    }
    if (!item) return null;
    const allStatuses = this._allStatusesList();
    const repairedTarget = findBestRepairedTarget(allStatuses) || StorageService.loadRepairedStatusHint();
    const isCurrentlyRepaired = String(item.statusName || '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD) ||
      (repairedTarget != null && item.statusId === repairedTarget.Id);
    const isEligibleDirect = isDirectRepairedEligibleStatus(item.statusName);
    const desc = item.descriptionFull || item.descriptionPreview || '';
    return {
      id: item.id,
      name: item.name || `Заявка #${taskId}`,
      description: desc,
      statusId: item.statusId ?? null,
      statusName: item.statusName || '',
      priorityName: item.priorityName || '',
      serviceName: item.serviceName || '',
      creatorName: item.creatorName || '',
      creatorPhone: item.creatorPhone || null,
      executors: item.executors || this.session?.displayName || '',
      createdText: item.createdText || '',
      changedText: item.changedText || '',
      deadlineText: item.deadlineText || '',
      isOverdue: Boolean(item.isOverdue),
      isCurrentlyRepaired,
      hasHadRepairedStatus: Boolean(item.hasHadRepairedStatus || isCurrentlyRepaired),
      canSetRepaired: Boolean(!isCurrentlyRepaired && (repairedTarget != null || isEligibleDirect)),
      repairedStatusId: repairedTarget?.Id ?? null,
      repairedStatusName: repairedTarget?.Name || REPAIRED_STATUS_NAME,
      isCommentRequiredForRepaired: Boolean(repairedTarget?.IsCommentRequired),
      repairedUnavailableReason: null,
      canAttachFiles: true,
      canComment: true,
      attachments: [],
      history: [],
      addressText: extractTicketAddress('', desc, item.name || ''),
      availableTransitions: [],
      categories: item.categories || '',
      typeName: item.typeName || '',
      isCartridgeCategory: TaskSaveValidator.isCartridgeCategory(
        item.categories || '',
        item.serviceName || '',
        item.typeName || ''
      ),
      typeId: null,
      serviceId: null,
      customFieldsMeta: resolveCustomFieldsMeta()
    };
  }

  async loadTicketDetailFast(taskId, { forceRefresh = false } = {}) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    const numId = Number(taskId);
    if (!forceRefresh) {
      const freshAt = this.detailFreshAtMs.get(numId) || 0;
      const existing = this.detailCache.get(numId);
      if (existing && (Date.now() - freshAt) < 15000) {
        return existing;
      }
    }
    if (this.inFlightDetailFetches.has(numId)) {
      return this.inFlightDetailFetches.get(numId);
    }
    const promise = this._loadTicketDetailFastInternal(numId).finally(() => {
      if (this.inFlightDetailFetches.get(numId) === promise) {
        this.inFlightDetailFetches.delete(numId);
      }
    });
    this.inFlightDetailFetches.set(numId, promise);
    return promise;
  }

  async _loadTicketDetailFastInternal(taskId) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    if (this.taskTypeFieldsCache.size === 0) {
      this._hydratePersistentDetailCaches();
    }
    const cachedListItem = this._findCachedTicketItem(taskId);
    const prevKnown = this.detailCache.get(taskId);
    const knownSvcId = prevKnown?.serviceId ?? cachedListItem?.serviceId ?? null;
    const knownTypeId = prevKnown?.typeId ?? cachedListItem?.typeId ?? null;
    const knownTtKey = knownSvcId != null && knownTypeId != null ? `${knownSvcId}:${knownTypeId}` : null;
    const hasCachedTaskType = Boolean(knownTtKey && (this.taskTypeFieldsCache.get(knownTtKey)?.length || 0) > 0);
    const includeParam = hasCachedTaskType
      ? 'status,priority,service,usertaskrights,user'
      : 'status,priority,service,usertaskrights,tasktype,user';

    const detailResp = await this._request(`api/task/${taskId}?include=${includeParam}`);
    if (!detailResp.ok) {
      throw new IntraApiError(`Ошибка загрузки заявки #${taskId} (HTTP ${detailResp.status})`, { status: detailResp.status });
    }
    const rawDetail = await detailResp.json();
    const taskObj = rawDetail?.Task ? rawDetail.Task : rawDetail;

    if (Array.isArray(rawDetail?.Statuses) && rawDetail.Statuses.length > 0) {
      this._mergeStatuses(rawDetail.Statuses, { persist: false });
    }
    const rawToStatuses = Array.isArray(rawDetail?.UserTaskRights?.ToStatuses)
      ? rawDetail.UserTaskRights.ToStatuses
      : [];
    if (rawToStatuses.length > 0) {
      this._mergeStatuses(
        rawToStatuses.filter((s) => String(s?.Name || '').trim()),
        { persist: false }
      );
    }

    if (!findBestRepairedTarget(this._allStatusesList())) {
      if (!StorageService.loadRepairedStatusHint()) {
        await this._discoverRepairedStatus();
      } else {
        this._discoverRepairedStatus().catch(() => {});
      }
    }

    const statusById = this.statusesById;
    const allStatuses = this._allStatusesList();
    const rights = rawDetail?.UserTaskRights || null;
    const toStatuses = enrichToStatuses(rawToStatuses, statusById);

    const targetFromRights = toStatuses.length > 0 ? findBestRepairedTarget(toStatuses) : null;
    const targetFromCatalog = findBestRepairedTarget(allStatuses) || StorageService.loadRepairedStatusHint();
    const repairedTarget = targetFromRights || targetFromCatalog;

    const spvFromRights = toStatuses.length > 0 ? findBestSpvTarget(toStatuses) : null;
    const spvFromCatalog = findBestSpvTarget(allStatuses);
    const spvTarget = spvFromRights || spvFromCatalog;

    const statusEditable = rights ? (Number(rights.Status || 0) & 1) !== 0 : true;
    const canAttachFiles = rights ? (Number(rights.Files || 0) & 1) !== 0 : true;
    const commentRight = rights ? Number(rights.Comment || 0) : 0;
    const canComment = !rights || (commentRight & 1) !== 0 || commentRight === 0;

    const statusName = String(taskObj.StatusName || statusById.get(taskObj.StatusId)?.Name || '').trim();
    const isCurrentlyRepaired = statusName.toLowerCase().includes(REPAIRED_STATUS_KEYWORD) ||
      (repairedTarget != null && taskObj.StatusId === repairedTarget.Id);
    const isEligibleDirect = isDirectRepairedEligibleStatus(statusName);

    let repairedUnavailableReason = null;
    if (!isCurrentlyRepaired) {
      if (!repairedTarget) {
        repairedUnavailableReason = 'В системе не найден статус «Починил»';
      } else if (!statusEditable) {
        repairedUnavailableReason = 'У текущего пользователя нет прав на смену статуса';
      } else if (rights && toStatuses.length > 0 && !targetFromRights && !isEligibleDirect) {
        repairedUnavailableReason = `Перевод в статус «Починил» недоступен из текущего статуса «${statusName}»`;
      }
    }

    const canSetRepaired = Boolean(
      !isCurrentlyRepaired &&
      repairedTarget &&
      statusEditable &&
      (isEligibleDirect || !(rights && toStatuses.length > 0 && !targetFromRights))
    );
    const availableTransitions = prioritizeStatusTransitions(
      toStatuses.filter((s) => (
        s.Id !== taskObj.StatusId &&
        !String(s.Name || '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD) &&
        String(s.Name || '').trim().length > 0
      ))
    );
    const fullStatusObj = repairedTarget ? statusById.get(repairedTarget.Id) : null;
    const isCommentRequiredForRepaired = Boolean(
      fullStatusObj?.IsCommentRequired ?? repairedTarget?.IsCommentRequired
    );
    const isCurrentlySpv = isSpvStatusName(statusName) || (spvTarget != null && taskObj.StatusId === spvTarget.Id);
    const fullSpvStatusObj = spvTarget ? statusById.get(spvTarget.Id) : null;
    const isCommentRequiredForSpv = Boolean(
      fullSpvStatusObj?.IsCommentRequired ?? spvTarget?.IsCommentRequired
    );

    const prevDetail = this.detailCache.get(taskId);
    const prevHistory = Array.isArray(prevDetail?.history) ? prevDetail.history : [];
    const localCompleted = StorageService.loadAppCompletedRepaired(this.session.userId);
    const hasLocalRepaired = localCompleted.some((t) => t.id === taskId);
    const hasHistoryRepaired = prevHistory.some((h) => h.statusName.toLowerCase().includes(REPAIRED_STATUS_KEYWORD));

    const plainDesc = stripHtmlToText(taskObj.Description || '');
    const rawAddr = extractRawTaskAddress(taskObj);
    const addressText = extractTicketAddress(rawAddr, plainDesc, taskObj.Name || '');
    const cachedTicket = this.getCachedTickets().find((t) => Number(t.id) === Number(taskId));
    const resolvedExecutors = String(taskObj.Executors || '').trim() ||
      cachedTicket?.executors ||
      this.session.displayName ||
      '';

    const resolvedCategories = String(taskObj.Categories || '').trim() || cachedTicket?.categories || '';
    const resolvedTypeName = String(taskObj.TypeName || '').trim() || cachedTicket?.typeName || '';
    const resolvedServiceName = String(taskObj.ServiceName || '').trim();
    const resolvedTypeId = taskObj.TypeId ?? taskObj.TaskTypeId ?? rawDetail?.TaskType?.Id ?? rawDetail?.TaskTypes?.[0]?.Id ?? null;
    const resolvedServiceId = taskObj.ServiceId ?? null;
    const ttKey = resolvedTypeId != null && resolvedServiceId != null ? `${resolvedServiceId}:${resolvedTypeId}` : null;

    let fieldDefs = parseTaskTypeFields(rawDetail, resolvedTypeId);
    if (fieldDefs.length === 0 && ttKey) {
      fieldDefs = this.taskTypeFieldsCache.get(ttKey) || [];
    }
    if (fieldDefs.length > 0 && ttKey && !this.taskTypeFieldsCache.has(ttKey)) {
      this.taskTypeFieldsCache.set(ttKey, fieldDefs);
      StorageService.saveTaskTypeFieldsCache(this.taskTypeFieldsCache);
    }
    if (ttKey && resolvedTypeId != null && resolvedServiceId != null &&
        !this.taskTypeFetchedKeys.has(ttKey) &&
        needsTaskTypeOptionsFetch(fieldDefs)) {
      this.taskTypeFetchedKeys.add(ttKey);
      try {
        const ttResp = await this._request(`api/tasktype/${resolvedTypeId}?serviceid=${resolvedServiceId}`);
        if (ttResp.ok) {
          const fetchedDefs = parseTaskTypeFields(await ttResp.json(), resolvedTypeId);
          if (fetchedDefs.length > 0) {
            fieldDefs = mergeTaskTypeFields(fieldDefs, fetchedDefs);
            this.taskTypeFieldsCache.set(ttKey, fieldDefs);
            StorageService.saveTaskTypeFieldsCache(this.taskTypeFieldsCache);
          }
        }
      } catch {
        // Optional fallback
      }
    }
    const fieldValues = extractCustomFieldValues(rawDetail);
    const displayOverrides = extractCustomFieldDisplayOverrides(rawDetail);
    const usersArr = Array.isArray(rawDetail?.Users) ? rawDetail.Users : (Array.isArray(rawDetail?.users) ? rawDetail.users : []);
    const creatorUserObj = taskObj.CreatorId != null
      ? usersArr.find((u) => Number(u?.Id) === Number(taskObj.CreatorId))
      : null;
    const rawComp = taskObj.CompanyName || taskObj.CreatorCompany ||
      (typeof taskObj.Company === 'object' ? (taskObj.Company?.Name || taskObj.Company?.Text) : taskObj.Company) ||
      taskObj.CustomerCompany || creatorUserObj?.CompanyName || '';
    const descOrgMatch = /(?:название\s+организации|организация|клиент|юридическое\s+лицо)\s*[:-]\s*([^\n\r;]{2,120})/i.exec(plainDesc || '');
    const fallbackCompanyName = String(rawComp || descOrgMatch?.[1] || '').trim();
    const fallbackContactName = String(taskObj.Creator || creatorUserObj?.Name || '').trim();
    const fallbackContactPhone = String(
      taskObj.CreatorMobilePhone || taskObj.CreatorPhone || creatorUserObj?.MobilePhone || creatorUserObj?.Phone || cachedTicket?.creatorPhone || ''
    ).trim();
    const fallbackDeviceModel = String(taskObj.Assets || '').trim();
    const fallbackDeviceSerial = extractExpectedSerialFromTicket(
      [taskObj.Assets, taskObj.Name].filter(Boolean).join(' '),
      plainDesc || ''
    ) || '';
    const fallbackWhatToDo = plainDesc && plainDesc !== 'Описание не указано' ? plainDesc : '';

    const customFieldsMeta = resolveCustomFieldsMeta({
      typeId: resolvedTypeId,
      serviceId: resolvedServiceId,
      typeName: resolvedTypeName,
      fieldDefs,
      fieldValues,
      displayOverrides,
      fallbackCompanyName,
      fallbackAddress: addressText || '',
      fallbackDeviceModel,
      fallbackDeviceSerial,
      fallbackWhatToDo,
      fallbackContactName,
      fallbackContactPhone
    });

    const detail = {
      id: taskObj.Id || taskId,
      name: String(taskObj.Name || `Заявка #${taskId}`).trim(),
      description: plainDesc,
      statusId: taskObj.StatusId ?? null,
      statusName,
      priorityName: String(taskObj.PriorityName || '').trim(),
      serviceName: resolvedServiceName,
      categories: resolvedCategories,
      typeName: resolvedTypeName,
      typeId: resolvedTypeId,
      serviceId: resolvedServiceId,
      customFieldsMeta,
      isCartridgeCategory: TaskSaveValidator.isCartridgeCategory(
        resolvedCategories,
        resolvedServiceName,
        resolvedTypeName
      ),
      creatorName: String(taskObj.Creator || '').trim(),
      creatorPhone: taskObj.CreatorMobilePhone || taskObj.CreatorPhone || cachedTicket?.creatorPhone || null,
      executors: resolvedExecutors,
      createdText: formatApiDateTime(taskObj.Created),
      changedText: formatApiDateTime(taskObj.Changed),
      deadlineText: formatApiDateTime(taskObj.Deadline),
      isOverdue: Boolean(taskObj.ResolutionOverdue) || isOverdueDate(taskObj.Deadline),
      isCurrentlyRepaired,
      hasHadRepairedStatus: isCurrentlyRepaired || hasLocalRepaired || hasHistoryRepaired,
      canSetRepaired,
      repairedStatusId: repairedTarget?.Id ?? null,
      repairedStatusName: repairedTarget?.Name || REPAIRED_STATUS_NAME,
      isCommentRequiredForRepaired,
      spvStatusId: spvTarget?.Id ?? null,
      spvStatusName: spvTarget?.Name || SPV_STATUS_NAME,
      isCurrentlySpv,
      isCommentRequiredForSpv,
      repairedUnavailableReason,
      canAttachFiles,
      canComment,
      attachments: parseAttachments(taskObj, resolveIntraBaseUrl()),
      history: prevHistory,
      addressText,
      availableTransitions
    };
    this.detailCache.set(taskId, detail);
    this.detailFreshAtMs.set(taskId, Date.now());
    StorageService.saveDetailEntry(this.session.userId, detail, Date.now());
    return detail;
  }

  _findCachedTicketItem(taskId) {
    const numId = Number(taskId);
    const listHit = this.getCachedTickets().find((t) => Number(t.id) === numId);
    if (listHit) return listHit;
    if (this.lastBuckets) {
      for (const arr of Object.values(this.lastBuckets)) {
        if (!Array.isArray(arr)) continue;
        const found = arr.find((t) => Number(t.id) === numId);
        if (found) return found;
      }
    }
    return null;
  }

  async loadTicketHistory(taskId) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    const lifeResp = await this._request(
      `api/tasklifetime?taskid=${taskId}&include=status,priority,service&lastcommentsontop=true&pagesize=100&page=1`,
      { timeoutMs: 12000 }
    );
    if (!lifeResp.ok) return [];
    const lifeData = await lifeResp.json();
    if (Array.isArray(lifeData?.Statuses) && lifeData.Statuses.length > 0) {
      this._mergeStatuses(lifeData.Statuses, { persist: false });
    }
    const items = Array.isArray(lifeData?.TaskLifetimes) ? lifeData.TaskLifetimes : [];
    const history = [];
    for (const ev of items) {
      const parsedEv = parseLifetimeEvent(ev, this.statusesById);
      if (parsedEv) history.push(parsedEv);
    }
    const existing = this.detailCache.get(taskId);
    if (existing) {
      const merged = this.mergeHistoryIntoDetail(existing, history);
      this.detailCache.set(taskId, merged);
    }
    return history;
  }

  mergeHistoryIntoDetail(detail, history) {
    if (!detail) return detail;
    const hasHistoryRepaired = Array.isArray(history) && history.some(
      (h) => String(h.statusName || '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD)
    );
    const catalogRepaired = detail.repairedStatusId != null
      ? { Id: detail.repairedStatusId, Name: detail.repairedStatusName }
      : (findBestRepairedTarget(this._allStatusesList()) || StorageService.loadRepairedStatusHint());
    const canNowSet = detail.isCurrentlyRepaired
      ? false
      : (detail.canSetRepaired || Boolean(
        catalogRepaired &&
        isDirectRepairedEligibleStatus(detail.statusName) &&
        String(detail.repairedUnavailableReason || '').includes('не найден')
      ));
    return {
      ...detail,
      history: Array.isArray(history) ? history : (detail.history || []),
      hasHadRepairedStatus: Boolean(detail.hasHadRepairedStatus || hasHistoryRepaired),
      repairedStatusId: detail.repairedStatusId ?? catalogRepaired?.Id ?? null,
      repairedStatusName: detail.repairedStatusId != null
        ? detail.repairedStatusName
        : (catalogRepaired?.Name || detail.repairedStatusName),
      canSetRepaired: canNowSet,
      repairedUnavailableReason: canNowSet ? null : detail.repairedUnavailableReason
    };
  }

  async resolveRepairedStatusIdForSave(taskId) {
    const existing = findBestRepairedTarget(this._allStatusesList()) || StorageService.loadRepairedStatusHint();
    if (existing?.Id != null) return existing.Id;
    const discovered = await this._discoverRepairedStatus();
    if (discovered?.Id != null) return discovered.Id;
    return this.detailCache.get(taskId)?.repairedStatusId ?? null;
  }

  async resolveSpvStatusIdForSave(taskId) {
    const cached = this.detailCache.get(taskId);
    if (cached?.spvStatusId != null) return cached.spvStatusId;
    const fromTrans = findBestSpvTarget(cached?.availableTransitions || []);
    if (fromTrans?.Id != null) return fromTrans.Id;
    const fromCat = findBestSpvTarget(this._allStatusesList());
    if (fromCat?.Id != null) return fromCat.Id;
    await this._ensureStatuses(true).catch(() => {});
    const afterCat = findBestSpvTarget(this._allStatusesList());
    if (afterCat?.Id != null) return afterCat.Id;
    const fresh = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => null);
    return fresh?.spvStatusId ?? findBestSpvTarget(fresh?.availableTransitions || [])?.Id ?? null;
  }

  async loadTicketDetail(taskId) {
    const [detail, history] = await Promise.all([
      this.loadTicketDetailFast(taskId),
      this.loadTicketHistory(taskId).catch(() => [])
    ]);
    const merged = this.mergeHistoryIntoDetail(detail, history);
    this.detailCache.set(taskId, merged);
    return merged;
  }

  async transitionTicketStatus(taskId, targetStatusId, comment = null) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });
    const statusObj = this.statusesById.get(targetStatusId);
    const effectiveComment = (comment && String(comment).trim())
      ? String(comment).trim()
      : (statusObj?.IsCommentRequired ? 'Перевод статуса инженером' : null);
    const putResp = await this._request(`api/task/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ StatusId: targetStatusId, FileTokens: null, Comment: effectiveComment }),
      timeoutMs: 25000
    });
    if (!putResp.ok) {
      const rawText = await putResp.text().catch(() => '');
      throw new IntraApiError(
        formatDetailedApiError(putResp.status, rawText, { stage: 'перевод статуса', sentKeys: ['StatusId'] }),
        { status: putResp.status }
      );
    }
    this.detailCache.delete(Number(taskId));
    this.detailFreshAtMs.delete(Number(taskId));
  }

  async fetchAttachmentBlob(fileId) {
    const resp = await this._request(`api/taskfile/${encodeURIComponent(fileId)}`, {
      headers: { Accept: '*/*' }
    });
    if (!resp.ok) {
      throw new IntraApiError(`Ошибка загрузки файла (HTTP ${resp.status})`, { status: resp.status });
    }
    return resp.blob();
  }

  async fetchAttachmentBlobUrl(fileId) {
    const blob = await this.fetchAttachmentBlob(fileId);
    return URL.createObjectURL(blob);
  }

  _buildTaskUpdateBody({
    newStatusId = null,
    fileTokens = null,
    commentText = null,
    customFields = {},
    numericFieldKeys = []
  }) {
    const body = {
      StatusId: newStatusId ?? null,
      FileTokens: fileTokens || null,
      Comment: commentText && String(commentText).trim() ? String(commentText).trim() : null
    };
    const numericSet = new Set(Array.isArray(numericFieldKeys) ? numericFieldKeys : []);
    for (const [fk, fv] of Object.entries(customFields || {})) {
      if (!fk || fv == null) continue;
      const trimmed = String(fv).trim();
      if (!trimmed) continue;
      if (numericSet.has(fk) && /^\d+$/.test(trimmed)) {
        const parsed = Number.parseInt(trimmed, 10);
        body[fk] = Number.isSafeInteger(parsed) ? parsed : trimmed;
      } else {
        body[fk] = trimmed;
      }
    }
    return body;
  }

  _mergeFallbackLinesIntoComment(commentText, extraLines = []) {
    const base = String(commentText || '').trim();
    const additions = (extraLines || [])
      .map((line) => String(line || '').trim())
      .filter((line) => line && !base.includes(line));
    if (additions.length === 0) return base || null;
    return [base, ...additions].filter(Boolean).join('\n\n') || null;
  }

  async _sendTaskPutStage(taskId, stage, bodyObj) {
    const sentKeys = Object.keys(bodyObj || {}).filter((k) => bodyObj[k] != null);
    const resp = await this._request(`api/task/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
      timeoutMs: 30000
    });
    const rawText = resp.ok ? '' : await resp.text().catch(() => '');
    return { ok: resp.ok, status: resp.status, rawText, stage, sentKeys };
  }

  async _tryPutCustomFieldsBestEffort(taskId, customFields, comboNameFallbacks, numericFieldKeys) {
    const entries = Object.entries(customFields || {}).filter(([k, v]) => k && v != null && String(v).trim());
    if (entries.length === 0) return;
    const typedBody = this._buildTaskUpdateBody({
      newStatusId: null,
      fileTokens: null,
      commentText: null,
      customFields,
      numericFieldKeys
    });
    const res1 = await this._sendTaskPutStage(taskId, 'customFields', typedBody).catch(() => null);
    if (res1?.ok) return;
    if (comboNameFallbacks && Object.keys(comboNameFallbacks).length > 0) {
      const fallbackFields = { ...customFields };
      let changed = false;
      for (const [fk, nameVal] of Object.entries(comboNameFallbacks)) {
        if (fk in fallbackFields && nameVal && fallbackFields[fk] !== nameVal) {
          fallbackFields[fk] = nameVal;
          changed = true;
        }
      }
      if (changed) {
        await this._sendTaskPutStage(
          taskId,
          'customFieldsFallback',
          this._buildTaskUpdateBody({ customFields: fallbackFields, numericFieldKeys })
        ).catch(() => null);
      }
    }
  }

  async _verifyAndEnsureTargetStatus(taskId, targetStatusId, { attachedPhotosCount = 0, customFieldKeys = [], stage1Error = '', noAccess = false, targetStatusName = '' } = {}) {
    const resolvedTargetName = String(
      targetStatusName || this.statusesById.get(Number(targetStatusId))?.Name || ''
    ).trim();
    const isAtTarget = (detail) => {
      if (!detail) return true;
      if (Number(detail.statusId) === Number(targetStatusId)) return true;
      if (resolvedTargetName && normalizeStatusName(detail.statusName) === normalizeStatusName(resolvedTargetName)) {
        return true;
      }
      const isTargetSpv = (detail.spvStatusId != null && Number(targetStatusId) === Number(detail.spvStatusId)) ||
        isSpvStatusName(resolvedTargetName);
      if (isTargetSpv) {
        return Boolean(detail.isCurrentlySpv) || isSpvStatusName(detail.statusName);
      }
      const isTargetRepaired = (detail.repairedStatusId != null && Number(targetStatusId) === Number(detail.repairedStatusId)) ||
        normalizeStatusName(resolvedTargetName).includes(REPAIRED_STATUS_KEYWORD);
      if (isTargetRepaired) {
        return Boolean(detail.isCurrentlyRepaired);
      }
      return false;
    };

    const initialDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => null);
    if (isAtTarget(initialDetail)) return;

    const effectiveTargetLabel = resolvedTargetName ||
      (initialDetail?.spvStatusId != null && Number(targetStatusId) === Number(initialDetail.spvStatusId)
        ? (initialDetail.spvStatusName || SPV_STATUS_NAME)
        : (initialDetail?.repairedStatusName || REPAIRED_STATUS_NAME));
    const statusOnlyBody = this._buildTaskUpdateBody({
      newStatusId: targetStatusId,
      fileTokens: null,
      commentText: `Статус обновлён на «${effectiveTargetLabel}»`
    });
    await this._sendTaskPutStage(taskId, 'проверка смены статуса', statusOnlyBody).catch(() => null);

    let currentDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => initialDetail);
    if (isAtTarget(currentDetail)) return;

    let transitions = currentDetail?.availableTransitions || [];
    let curStatusId = currentDetail?.statusId ?? null;
    const triedIds = new Set();
    for (let hop = 0; hop < 2; hop += 1) {
      const prioritized = prioritizeStatusTransitions(transitions);
      const step = prioritized.find((s) => s.Id !== curStatusId && !triedIds.has(s.Id) && isSafeIntermediateHopStatus(s.Name));
      if (!step) break;
      triedIds.add(step.Id);
      try {
        await this.transitionTicketStatus(taskId, step.Id);
        await this._sendTaskPutStage(taskId, `смена статуса после ${step.Name || step.Id}`, statusOnlyBody).catch(() => null);
        currentDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => currentDetail);
        if (isAtTarget(currentDetail)) return;
        curStatusId = currentDetail?.statusId ?? step.Id;
        transitions = currentDetail?.availableTransitions || [];
      } catch {
        break;
      }
    }

    if (this.session) {
      const cleaned = StorageService.loadAppCompletedRepaired(this.session.userId)
        .filter((t) => Number(t.id) !== Number(taskId));
      StorageService.saveAppCompletedRepaired(this.session.userId, cleaned);
      this._ticketCacheRam = null;
    }
    const finalDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => currentDetail);
    if (isAtTarget(finalDetail)) return;
    const availList = (finalDetail?.availableTransitions || []);
    const availNames = availList.map((t) => t.Name).filter(Boolean).join(', ');
    const targetName = this.statusesById.get(targetStatusId)?.Name || 'Починил';
    const msg = attachedPhotosCount > 0
      ? `Документы прикреплены (${attachedPhotosCount}), но сервер оставил заявку в статусе «${finalDetail?.statusName || '?'}» вместо «${targetName}»${availNames ? `. Доступные переходы в Интре: ${availNames}` : ''}`
      : `Данные сохранены, но сервер оставил заявку в статусе «${finalDetail?.statusName || '?'}» вместо «${targetName}»${availNames ? `. Доступные переходы: ${availNames}` : ''}`;
    const err = new IntraApiError(msg);
    err.attachedFilesSaved = attachedPhotosCount > 0;
    err.attachedCount = attachedPhotosCount;
    err.saveDiagnostics = {
      currentStatus: `${finalDetail?.statusName || '?'} (${finalDetail?.statusId ?? '?'})`,
      targetStatus: `${targetName} (${targetStatusId})`,
      toStatuses: availList.map((t) => `${t.Name}(${t.Id})`).join(', ').slice(0, 450),
      httpCode: '',
      photosCount: String(attachedPhotosCount),
      attachedSaved: String(attachedPhotosCount > 0),
      noAccess: String(Boolean(noAccess)),
      customFieldKeys: customFieldKeys.join(',').slice(0, 250),
      stagesTrace: 'verify_status_unchanged',
      stage1Error: String(stage1Error || '').slice(0, 450),
      rawBody: ''
    };
    throw err;
  }

  async _uploadFilesAndPutTask({
    taskId,
    newStatusId,
    newStatusName = '',
    commentText,
    photos,
    availableTransitions = [],
    currentStatusId = null,
    currentStatusName = '',
    noAccess = false,
    customFields = {},
    customFieldFallbackNames = {},
    numericFieldKeys = [],
    extraCustomFieldsCommentLines = []
  }) {
    let fileTokens = null;
    if (Array.isArray(photos) && photos.length > 0) {
      const formData = new FormData();
      photos.forEach((p, idx) => {
        const blob = p.blob instanceof Blob ? p.blob : new Blob([p.blob], { type: 'image/jpeg' });
        const filename = `${p.nameWithoutExt}.jpg`;
        formData.append(`file${idx}`, blob, filename);
        formData.append(`file${idx}Name`, p.nameWithoutExt);
      });
      const uploadResp = await this._request('api/TaskFile', {
        method: 'POST',
        body: formData,
        timeoutMs: 45000
      });
      if (!uploadResp.ok) {
        const rawErr = await uploadResp.text().catch(() => '');
        const isRecoverable = [408, 429, 502, 503, 504].includes(uploadResp.status);
        throw new IntraApiError(
          formatDetailedApiError(uploadResp.status, rawErr, { stage: 'загрузка фото' }),
          { status: uploadResp.status, isNetwork: isRecoverable }
        );
      }
      const rawBody = await uploadResp.text();
      fileTokens = extractFileTokensFromRaw(rawBody);
      if (!fileTokens) {
        throw new IntraApiError('Сервер не вернул FileTokens после загрузки фото');
      }
    }

    const customEntries = Object.entries(customFields || {}).filter(([k, v]) => k && v != null && String(v).trim());
    const hasCustomFields = customEntries.length > 0;
    const retryableHttp = new Set([400, 403, 500]);
    const stagesTrace = [];
    let stage1Attempt = null;
    let stage1ErrorText = '';
    let attachedFilesSaved = false;
    const markAttachedSaved = () => {
      if (Array.isArray(photos) && photos.length > 0) {
        attachedFilesSaved = true;
      }
    };

    const trySafeHops = async ({ statusOnlyComment = null, tryFullAndCore = true, fullBody = null, coreComment = null, stagePrefix = 'после промежуточного статуса' }) => {
      if (newStatusId == null) return { ok: false, attempt: null };
      let curStatusId = currentStatusId;
      let transitions = Array.isArray(availableTransitions) ? availableTransitions : [];
      if (transitions.length === 0) {
        const freshDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => null);
        transitions = freshDetail?.availableTransitions || [];
        if (curStatusId == null) curStatusId = freshDetail?.statusId ?? null;
      }
      if (transitions.length === 0) return { ok: false, attempt: null };
      const triedIds = new Set();
      let lastHopAttempt = null;
      for (let hop = 0; hop < 2; hop += 1) {
        const prioritized = prioritizeStatusTransitions(transitions);
        const step = prioritized.find((s) => s.Id !== curStatusId && !triedIds.has(s.Id) && isSafeIntermediateHopStatus(s.Name));
        if (!step) break;
        triedIds.add(step.Id);
        try {
          await this.transitionTicketStatus(taskId, step.Id);
          if (tryFullAndCore && fullBody) {
            const hopFull = await this._sendTaskPutStage(
              taskId,
              `${stagePrefix} (${step.Name || step.Id})`,
              fullBody
            );
            if (hopFull.ok) return { ok: true, attempt: hopFull };
            lastHopAttempt = hopFull;
            stagesTrace.push(`H${hop}:${hopFull.status}`);
            if (hasCustomFields && retryableHttp.has(hopFull.status)) {
              const hopCore = await this._sendTaskPutStage(
                taskId,
                `без доп. полей после статуса (${step.Name || step.Id})`,
                this._buildTaskUpdateBody({ newStatusId, fileTokens, commentText: coreComment })
              );
              if (hopCore.ok) {
                await this._tryPutCustomFieldsBestEffort(taskId, customFields, customFieldFallbackNames, numericFieldKeys);
                return { ok: true, attempt: hopCore };
              }
              lastHopAttempt = hopCore;
              stagesTrace.push(`HC${hop}:${hopCore.status}`);
            }
          } else {
            const hopStatus = await this._sendTaskPutStage(
              taskId,
              `${stagePrefix} (${step.Name || step.Id})`,
              this._buildTaskUpdateBody({
                newStatusId,
                fileTokens: null,
                commentText: statusOnlyComment
              })
            );
            if (hopStatus.ok) return { ok: true, attempt: hopStatus };
            lastHopAttempt = hopStatus;
            stagesTrace.push(`HS${hop}:${hopStatus.status}`);
          }
          if (!retryableHttp.has(lastHopAttempt.status) || hop === 1) break;
          curStatusId = step.Id;
          const freshDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => null);
          transitions = freshDetail?.availableTransitions || [];
        } catch {
          break;
        }
      }
      return { ok: false, attempt: lastHopAttempt };
    };

    const runResilientPut = async () => {
      const fullBody = this._buildTaskUpdateBody({
        newStatusId,
        fileTokens,
        commentText,
        customFields,
        numericFieldKeys
      });
      let lastAttempt = await this._sendTaskPutStage(taskId, 'основное сохранение', fullBody);
      if (lastAttempt.ok) {
        markAttachedSaved();
        return;
      }
      stage1Attempt = lastAttempt;
      stage1ErrorText = formatDetailedApiError(lastAttempt.status, lastAttempt.rawText, {
        stage: lastAttempt.stage,
        sentKeys: lastAttempt.sentKeys
      });
      stagesTrace.push(`S1:${lastAttempt.status}`);

      // Stage 1: combo display name fallback on HTTP 400
      if (lastAttempt.status === 400 && customFieldFallbackNames && Object.keys(customFieldFallbackNames).length > 0) {
        const altCustom = { ...customFields };
        let swapped = false;
        for (const [fk, nameVal] of Object.entries(customFieldFallbackNames)) {
          if (fk in altCustom && nameVal && altCustom[fk] !== nameVal) {
            altCustom[fk] = nameVal;
            swapped = true;
          }
        }
        if (swapped) {
          const altAttempt = await this._sendTaskPutStage(
            taskId,
            'замена ID склада на название',
            this._buildTaskUpdateBody({
              newStatusId,
              fileTokens,
              commentText,
              customFields: altCustom,
              numericFieldKeys
            })
          );
          if (altAttempt.ok) {
            markAttachedSaved();
            return;
          }
          lastAttempt = altAttempt;
          stagesTrace.push(`S1b:${altAttempt.status}`);
        }
      }

      // Stage 2: decouple custom fields from core task PUT
      const coreComment = this._mergeFallbackLinesIntoComment(commentText, extraCustomFieldsCommentLines);
      if (retryableHttp.has(lastAttempt.status) && hasCustomFields) {
        const coreAttempt = await this._sendTaskPutStage(
          taskId,
          'сохранение без доп. полей',
          this._buildTaskUpdateBody({ newStatusId, fileTokens, commentText: coreComment })
        );
        if (coreAttempt.ok) {
          markAttachedSaved();
          await this._tryPutCustomFieldsBestEffort(taskId, customFields, customFieldFallbackNames, numericFieldKeys);
          return;
        }
        lastAttempt = coreAttempt;
        stagesTrace.push(`S2:${coreAttempt.status}`);
      }

      // Stage 3: safe intermediate workflow transitions when server rejects direct status change
      if (newStatusId != null && retryableHttp.has(lastAttempt.status)) {
        const hopRes = await trySafeHops({
          tryFullAndCore: true,
          fullBody,
          coreComment,
          stagePrefix: 'после промежуточного статуса'
        });
        if (hopRes.ok) {
          markAttachedSaved();
          return;
        }
        if (hopRes.attempt) lastAttempt = hopRes.attempt;
      }

      // Stage 4: split files+comment PUT from StatusId PUT
      if (retryableHttp.has(lastAttempt.status) && fileTokens && (coreComment || commentText) && newStatusId != null) {
        const filesAttempt = await this._sendTaskPutStage(
          taskId,
          'отдельная отправка файлов и комментария',
          this._buildTaskUpdateBody({ newStatusId: null, fileTokens, commentText: coreComment || commentText })
        );
        if (filesAttempt.ok) {
          markAttachedSaved();
          stagesTrace.push('S4a:200');
          const statusFallbackComment = 'Статус обновлён после прикрепления документов';
          let statusApplied = false;
          if (hasCustomFields) {
            const stCfAttempt = await this._sendTaskPutStage(
              taskId,
              'отдельная смена статуса + поля',
              this._buildTaskUpdateBody({
                newStatusId,
                fileTokens: null,
                commentText: statusFallbackComment,
                customFields,
                numericFieldKeys
              })
            );
            if (stCfAttempt.ok) {
              statusApplied = true;
              return;
            }
            lastAttempt = stCfAttempt;
            stagesTrace.push(`S4bCf:${stCfAttempt.status}`);
          }
          if (!statusApplied) {
            const statusAttempt = await this._sendTaskPutStage(
              taskId,
              'отдельная смена статуса',
              this._buildTaskUpdateBody({
                newStatusId,
                fileTokens: null,
                commentText: statusFallbackComment
              })
            );
            if (statusAttempt.ok) {
              if (hasCustomFields) {
                await this._tryPutCustomFieldsBestEffort(taskId, customFields, customFieldFallbackNames, numericFieldKeys);
              }
              return;
            }
            lastAttempt = statusAttempt;
            stagesTrace.push(`S4b:${statusAttempt.status}`);
            if (retryableHttp.has(statusAttempt.status)) {
              const hopRes2 = await trySafeHops({
                statusOnlyComment: statusFallbackComment,
                tryFullAndCore: false,
                stagePrefix: 'переход + отдельная смена статуса'
              });
              if (hopRes2.ok) {
                if (hasCustomFields) {
                  await this._tryPutCustomFieldsBestEffort(taskId, customFields, customFieldFallbackNames, numericFieldKeys);
                }
                return;
              }
              if (hopRes2.attempt) lastAttempt = hopRes2.attempt;
            }
          }
        } else {
          lastAttempt = filesAttempt;
          stagesTrace.push(`S4a:${filesAttempt.status}`);
        }
      }

      let freshTransitions = Array.isArray(availableTransitions) ? availableTransitions : [];
      const freshDetail = await this.loadTicketDetailFast(taskId, { forceRefresh: true }).catch(() => null);
      if (Array.isArray(freshDetail?.availableTransitions) && freshDetail.availableTransitions.length > 0) {
        freshTransitions = freshDetail.availableTransitions;
      }
      const allowedSummary = freshTransitions.map((t) => `${t.Name}(${t.Id})`).join(', ');
      const allowedNames = freshTransitions.map((t) => t.Name).filter(Boolean).join(', ');
      const targetName = this.statusesById.get(newStatusId)?.Name || '';
      const targetInAllowed = newStatusId != null && freshTransitions.some((t) => Number(t.Id) === Number(newStatusId));

      const formattedLast = formatDetailedApiError(lastAttempt.status, lastAttempt.rawText, {
        stage: lastAttempt.stage,
        sentKeys: lastAttempt.sentKeys
      });
      let combinedMsg = attachedFilesSaved
        ? `Документы прикреплены (${photos.length}), но сервер не сменил статус: ${formattedLast}`
        : formattedLast;
      if (stage1ErrorText && stage1ErrorText !== formattedLast) {
        combinedMsg += ` | Первый ответ: ${stage1ErrorText.slice(0, 260)}`;
      }
      if (newStatusId != null && !targetInAllowed && allowedNames) {
        combinedMsg += `. Доступные переходы в Интре: ${allowedNames}`;
      }

      if (attachedFilesSaved) {
        this.detailCache.delete(Number(taskId));
        this.detailFreshAtMs.delete(Number(taskId));
      }

      const isRecoverable = !attachedFilesSaved && [408, 429, 502, 503, 504].includes(lastAttempt.status);
      const err = new IntraApiError(combinedMsg, { status: lastAttempt.status, isNetwork: isRecoverable });
      err.attachedFilesSaved = attachedFilesSaved;
      err.attachedCount = photos.length;
      err.saveDiagnostics = {
        currentStatus: `${currentStatusName || '?'} (${currentStatusId ?? '?'})`,
        targetStatus: `${targetName || '?'} (${newStatusId ?? '?'})`,
        toStatuses: allowedSummary.slice(0, 450),
        httpCode: String(lastAttempt.status ?? ''),
        photosCount: String(photos.length),
        attachedSaved: String(attachedFilesSaved),
        noAccess: String(Boolean(noAccess)),
        customFieldKeys: Object.keys(customFields || {}).join(',').slice(0, 250),
        stagesTrace: stagesTrace.join('->').slice(0, 250),
        stage1Error: stage1ErrorText.slice(0, 450),
        rawBody: String(lastAttempt.rawText || stage1Attempt?.rawText || '').slice(0, 450)
      };
      throw err;
    };

    await runResilientPut();
    if (newStatusId != null) {
      await this._verifyAndEnsureTargetStatus(taskId, newStatusId, {
        attachedPhotosCount: attachedFilesSaved ? photos.length : 0,
        customFieldKeys: Object.keys(customFields || {}),
        stage1Error: stage1ErrorText,
        noAccess,
        targetStatusName: newStatusName
      });
    }
  }

  _recordCompletedLocallyIfRepaired(detail, newStatusId, { postponeDeadline = false } = {}) {
    if (!this.session || !newStatusId || postponeDeadline) return false;
    if (detail?.spvStatusId != null && Number(newStatusId) === Number(detail.spvStatusId)) return false;
    const statusCatalogName = this.statusesById.get(Number(newStatusId))?.Name || '';
    if (isSpvStatusName(statusCatalogName)) return false;
    const isRep = detail?.repairedStatusId != null
      ? Number(newStatusId) === Number(detail.repairedStatusId)
      : normalizeStatusName(statusCatalogName || detail?.repairedStatusName).includes(REPAIRED_STATUS_KEYWORD);
    if (!isRep) return false;

    const existing = this.getCachedTickets().find((t) => t.id === detail.id);
    const item = {
      id: detail.id,
      name: detail.name,
      descriptionPreview: detail.description.slice(0, 140),
      statusId: newStatusId,
      statusName: detail.repairedStatusName || REPAIRED_STATUS_NAME,
      priorityId: existing?.priorityId ?? null,
      priorityName: detail.priorityName,
      serviceName: detail.serviceName,
      creatorName: detail.creatorName,
      createdText: detail.createdText,
      changedText: formatLocalDateTime(),
      changedRaw: new Date().toISOString(),
      deadlineText: detail.deadlineText,
      isOverdue: detail.isOverdue,
      attachmentCount: (detail.attachments?.length || 0),
      hasHadRepairedStatus: true,
      isLifetimeChecked: true
    };
    StorageService.recordAppCompletedRepaired(this.session.userId, item);
    this._ticketCacheRam = null;
    return true;
  }

  async saveTicketChanges({
    detail,
    newStatusId,
    newStatusName = '',
    postponeDeadline = false,
    userComment,
    counterValue,
    colorCounterValue = '',
    serialNumber,
    serialMatchNote,
    pendingPhotos,
    geoSnapshot,
    noAccess = false,
    partItems = [],
    selectedWarehouseOption = null,
    customFields = {},
    customFieldFallbackNames = {},
    numericCustomFieldKeys = [],
    extraCustomFieldsCommentLines = []
  }) {
    if (!this.session) throw new IntraApiError('Требуется авторизация', { status: 401 });

    const counts = {
      AVR: pendingPhotos.filter((p) => p.documentType === 'AVR').length,
      TEST_LIST: pendingPhotos.filter((p) => p.documentType === 'TEST_LIST').length,
      CONFIG_LIST: pendingPhotos.filter((p) => p.documentType === 'CONFIG_LIST').length
    };

    const fullComment = buildSubmissionComment({
      userComment,
      counterValue,
      colorCounterValue,
      serialNumber,
      serialMatchNote,
      photoCounts: counts,
      geo: geoSnapshot,
      noAccess: Boolean(noAccess)
    });

    const preparedPhotos = pendingPhotos.map((p, idx) => ({
      ...p,
      nameWithoutExt: buildOnlinePhotoName(p.documentType, detail.id, idx)
    }));

    const resolvedNewStatusName = String(
      newStatusName ||
      (newStatusId != null ? this.statusesById.get(Number(newStatusId))?.Name : '') ||
      (postponeDeadline ? (detail.spvStatusName || SPV_STATUS_NAME) : (newStatusId != null ? (detail.repairedStatusName || REPAIRED_STATUS_NAME) : ''))
    ).trim();

    try {
      await this._uploadFilesAndPutTask({
        taskId: detail.id,
        newStatusId,
        newStatusName: resolvedNewStatusName,
        commentText: fullComment,
        photos: preparedPhotos,
        availableTransitions: detail.availableTransitions || [],
        currentStatusId: detail.statusId ?? null,
        currentStatusName: detail.statusName || '',
        noAccess: Boolean(noAccess),
        customFields,
        customFieldFallbackNames,
        numericFieldKeys: numericCustomFieldKeys,
        extraCustomFieldsCommentLines
      });
      await StorageService.removeOutboxEntry(this.session.userId, detail.id);
      this.detailCache.delete(Number(detail.id));
      this.detailFreshAtMs.delete(Number(detail.id));
      const moved = this._recordCompletedLocallyIfRepaired(detail, newStatusId, { postponeDeadline: Boolean(postponeDeadline) });
      return {
        movedToRepairedTab: moved,
        attachedCount: preparedPhotos.length,
        statusChanged: newStatusId != null,
        deferred: false
      };
    } catch (err) {
      const isRecoverable = err instanceof IntraApiError &&
        (err.isNetwork || [408, 429, 502, 503, 504].includes(err.status));
      if (!isRecoverable) throw err;

      // Save to IndexedDB offline outbox
      const nowEpoch = Date.now();
      const recordedAtText = formatLocalDateTime(new Date(nowEpoch));
      await StorageService.saveOutboxEntry({
        taskId: detail.id,
        userId: this.session.userId,
        taskTitle: detail.name,
        newStatusId: newStatusId ?? null,
        newStatusName: resolvedNewStatusName,
        postponeDeadline: Boolean(postponeDeadline),
        repairedStatusId: detail.repairedStatusId ?? null,
        repairedStatusName: detail.repairedStatusName || REPAIRED_STATUS_NAME,
        ticketSnapshot: detail,
        userComment: userComment || '',
        counterValue: counterValue || '',
        colorCounterValue: colorCounterValue || '',
        serialNumber: serialNumber || '',
        serialMatchNote: serialMatchNote || '',
        noAccess: Boolean(noAccess),
        partItems: Array.isArray(partItems) ? partItems.map((r) => ({ ...r })) : [],
        selectedWarehouseOption: selectedWarehouseOption ? { ...selectedWarehouseOption } : null,
        customFields: customFields || {},
        customFieldFallbackNames: customFieldFallbackNames || {},
        numericCustomFieldKeys: Array.isArray(numericCustomFieldKeys) ? numericCustomFieldKeys : [],
        extraCustomFieldsCommentLines: Array.isArray(extraCustomFieldsCommentLines) ? extraCustomFieldsCommentLines : [],
        photoCounts: counts,
        filesUploaded: false,
        geoSnapshot: geoSnapshot || null,
        recordedAtEpochMs: nowEpoch,
        recordedAtText,
        attemptCount: 1,
        permanentRetryCount: 0,
        permanentFailure: false,
        nextRetryAtMs: nowEpoch + 20000,
        lastError: err.message,
        photos: pendingPhotos.map((p, idx) => ({
          id: p.id,
          documentType: p.documentType,
          nameWithoutExt: buildDeferredPhotoName(p.documentType, detail.id, recordedAtText, idx),
          blob: p.blob
        }))
      });
      this.detailCache.delete(Number(detail.id));
      this.detailFreshAtMs.delete(Number(detail.id));
      const moved = this._recordCompletedLocallyIfRepaired(detail, newStatusId, { postponeDeadline: Boolean(postponeDeadline) });
      return {
        movedToRepairedTab: moved,
        attachedCount: pendingPhotos.length,
        statusChanged: newStatusId != null,
        deferred: true,
        deferredRecordedAt: recordedAtText
      };
    }
  }

  async syncPendingOutboxNow({ forceManual = false } = {}) {
    if (!this.session || this.isSyncingOutbox || navigator.onLine === false) return 0;
    const MAX_PERMANENT_AUTO_RETRIES = 1;
    const BACKOFF_MS = [20000, 60000, 180000, 300000];
    this.isSyncingOutbox = true;
    let syncedCount = 0;
    try {
      const entries = await StorageService.listOutbox(this.session.userId);
      const nowMs = Date.now();
      for (const entry of entries) {
        if (!forceManual) {
          if (entry.permanentFailure) continue;
          if (entry.nextRetryAtMs && nowMs < Number(entry.nextRetryAtMs)) continue;
        }
        try {
          let geo = entry.geoSnapshot;
          if (geo && !geo.addressResolved) {
            geo = await reverseGeocodeSnapshot(geo);
          }
          const comment = buildSubmissionComment({
            userComment: entry.userComment,
            counterValue: entry.counterValue,
            colorCounterValue: entry.colorCounterValue || '',
            serialNumber: entry.serialNumber,
            serialMatchNote: entry.serialMatchNote,
            photoCounts: entry.photoCounts,
            geo,
            noAccess: Boolean(entry.noAccess),
            deferredRecordedAtText: entry.recordedAtText
          });
          const photosToUpload = entry.filesUploaded ? [] : (entry.photos || []);
          await this._uploadFilesAndPutTask({
            taskId: entry.taskId,
            newStatusId: entry.newStatusId,
            newStatusName: entry.newStatusName || '',
            commentText: comment,
            photos: photosToUpload,
            customFields: entry.customFields || {},
            customFieldFallbackNames: entry.customFieldFallbackNames || {},
            numericFieldKeys: entry.numericCustomFieldKeys || entry.numericFieldKeys || [],
            extraCustomFieldsCommentLines: entry.extraCustomFieldsCommentLines || []
          });
          await StorageService.removeOutboxEntry(this.session.userId, entry.taskId);
          let movedToRepairedTab = false;
          if (entry.ticketSnapshot && entry.newStatusId) {
            movedToRepairedTab = this._recordCompletedLocallyIfRepaired(
              entry.ticketSnapshot,
              entry.newStatusId,
              { postponeDeadline: Boolean(entry.postponeDeadline) }
            );
          }
          syncedCount += 1;
          if (this.onOutboxSynced) {
            this.onOutboxSynced({
              taskId: entry.taskId,
              movedToRepairedTab
            });
          }
        } catch (err) {
          const filesWereSaved = Boolean(entry.filesUploaded || err?.attachedFilesSaved === true);
          const nextAttempt = (entry.attemptCount || 1) + 1;
          const httpStatus = Number(err?.status || 0);
          const isPermanent4xx = httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408 && httpStatus !== 429;
          const nextPermCount = isPermanent4xx ? (entry.permanentRetryCount || 0) + 1 : (entry.permanentRetryCount || 0);
          const permanentFailure = isPermanent4xx && nextPermCount > MAX_PERMANENT_AUTO_RETRIES;
          const backoffIdx = Math.min(BACKOFF_MS.length - 1, Math.max(0, nextAttempt - 2));
          const delayMs = BACKOFF_MS[backoffIdx];

          await StorageService.saveOutboxEntry({
            ...entry,
            photos: filesWereSaved ? [] : (entry.photos || []),
            filesUploaded: filesWereSaved,
            attemptCount: nextAttempt,
            permanentRetryCount: nextPermCount,
            permanentFailure,
            nextRetryAtMs: Date.now() + delayMs,
            lastError: err?.message || 'Ошибка синхронизации'
          });
          if (err instanceof IntraApiError && err.isNetwork) break;
        }
      }
    } finally {
      this.isSyncingOutbox = false;
    }
    return syncedCount;
  }
}
