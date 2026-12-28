import { MAX_APP_COMPLETED_REPAIRED, MAX_GEO_CACHE_ENTRIES } from './constants.js';

const LS_KEYS = {
  REMEMBERED_CREDS: 'intra_pwa_remembered_creds',
  SESSION: 'intra_pwa_session',
  AUTH_HINT_PREFIX: 'intra_pwa_auth_hint_',
  LAST_GEO: 'intra_pwa_last_good_geo',
  GEO_CACHE: 'intra_pwa_geo_address_cache',
  TICKET_CACHE_PREFIX: 'intra_pwa_tickets_user_',
  BUCKET_CACHE_PREFIX: 'intra_pwa_buckets_user_',
  COMPLETED_REPAIRED_PREFIX: 'intra_pwa_completed_repaired_user_',
  REPAIRED_HISTORY_PREFIX: 'intra_pwa_repaired_history_user_',
  AVR_CROP_ROI_TEMPLATE: 'intra_pwa_avr_crop_roi_template',
  STATUS_CATALOG: 'intra_pwa_status_catalog',
  REPAIRED_STATUS_HINT: 'intra_pwa_repaired_status_hint',
  DETAIL_CACHE_PREFIX: 'intra_pwa_details_user_',
  TASKTYPE_FIELDS_CACHE: 'intra_pwa_tasktype_fields_v1',
  NOTIF_SEEN_PREFIX: 'intra_pwa_notif_seen_user_',
  NOTIF_DEADLINE_PREFIX: 'intra_pwa_notif_deadline_user_'
};

const SS_TAB_SECRET = 'intra_pwa_tab_ephemeral_auth';

const DB_NAME = 'intra_pwa_db';
const DB_VERSION = 3;
const STORE_OUTBOX = 'pending_outbox';
const STORE_DETAIL_CACHE = 'detail_cache';
const STORE_BUCKET_CACHE = 'bucket_cache';

let _dbPromise = null;
const _detailCacheMirror = new Map();
const _bucketCacheMirror = new Map();
const _lastNotifSeenJson = new Map();
const _lastAlertedDeadlinesJson = new Map();

export function hasUserId(userId) {
  return userId !== null && userId !== undefined && String(userId).trim() !== '';
}

function hasLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function hasSessionStorage() {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage !== null;
  } catch {
    return false;
  }
}

function isQuotaError(err) {
  if (!err) return false;
  return err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014;
}

function pruneOldestLocalStorageCaches(excludeKey = '') {
  if (!hasLocalStorage()) return;
  try {
    // 1. Remove deprecated per-user detail cache keys (now stored in IndexedDB)
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || k === excludeKey) continue;
      if (k.startsWith(LS_KEYS.DETAIL_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }

    // 2. Prune geo address cache to newest 20
    const geoRaw = localStorage.getItem(LS_KEYS.GEO_CACHE);
    if (geoRaw) {
      try {
        const geoMap = JSON.parse(geoRaw);
        const entries = Object.entries(geoMap || {})
          .sort((a, b) => (b[1]?.cachedAt || 0) - (a[1]?.cachedAt || 0))
          .slice(0, 20);
        localStorage.setItem(LS_KEYS.GEO_CACHE, JSON.stringify(Object.fromEntries(entries)));
      } catch {
        localStorage.removeItem(LS_KEYS.GEO_CACHE);
      }
    }

    // 3. Prune taskType fields cache to 6 newest
    if (excludeKey !== LS_KEYS.TASKTYPE_FIELDS_CACHE) {
      const ttRaw = localStorage.getItem(LS_KEYS.TASKTYPE_FIELDS_CACHE);
      if (ttRaw) {
        try {
          const ttObj = JSON.parse(ttRaw);
          const entries = Object.entries(ttObj || {}).slice(-6);
          localStorage.setItem(LS_KEYS.TASKTYPE_FIELDS_CACHE, JSON.stringify(Object.fromEntries(entries)));
        } catch {
          localStorage.removeItem(LS_KEYS.TASKTYPE_FIELDS_CACHE);
        }
      }
    }

    // 4. Prune legacy duplicate ticket/history caches if still tight
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || k === excludeKey) continue;
      if (k.startsWith(LS_KEYS.REPAIRED_HISTORY_PREFIX)) {
        try {
          const m = JSON.parse(localStorage.getItem(k) || '{}');
          localStorage.setItem(k, JSON.stringify(Object.fromEntries(Object.entries(m).slice(-150))));
        } catch {
          localStorage.removeItem(k);
        }
      } else if (k.startsWith(LS_KEYS.TICKET_CACHE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore prune errors
  }
}

function compactTicketSummary(t) {
  if (!t || typeof t !== 'object') return t;
  return {
    id: t.id,
    name: String(t.name || '').slice(0, 180),
    descriptionPreview: String(t.descriptionPreview || '').slice(0, 110),
    statusId: t.statusId ?? null,
    statusName: t.statusName || '',
    priorityId: t.priorityId ?? null,
    priorityName: t.priorityName || '',
    serviceName: String(t.serviceName || '').slice(0, 100),
    creatorName: String(t.creatorName || '').slice(0, 100),
    executors: String(t.executors || '').slice(0, 120),
    createdText: t.createdText || '',
    changedText: t.changedText || '',
    changedRaw: t.changedRaw || '',
    deadlineText: t.deadlineText || '',
    deadlineRaw: t.deadlineRaw || '',
    isOverdue: Boolean(t.isOverdue),
    attachmentCount: Number(t.attachmentCount || 0),
    hasAvrAttached: Boolean(t.hasAvrAttached),
    hasHadRepairedStatus: Boolean(t.hasHadRepairedStatus),
    isClosed: Boolean(t.isClosed),
    isRejected: Boolean(t.isRejected),
    isObserverTicket: Boolean(t.isObserverTicket),
    isLifetimeChecked: Boolean(t.isLifetimeChecked)
  };
}

function stripDetailForStorage(d) {
  if (!d || typeof d !== 'object') return d;
  const copy = { ...d, history: [] };
  if (d.customFieldsMeta && typeof d.customFieldsMeta === 'object') {
    const cfCopy = { ...d.customFieldsMeta };
    delete cfCopy.fieldDefs;
    if (cfCopy.warehouseField && typeof cfCopy.warehouseField === 'object') {
      const wfCopy = { ...cfCopy.warehouseField };
      delete wfCopy.options;
      cfCopy.warehouseField = wfCopy;
    }
    copy.customFieldsMeta = cfCopy;
  }
  return copy;
}

function readJson(key, fallback) {
  if (!hasLocalStorage()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  if (!hasLocalStorage()) return false;
  const payload = JSON.stringify(val);
  try {
    localStorage.setItem(key, payload);
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      pruneOldestLocalStorageCaches(key);
      try {
        localStorage.setItem(key, payload);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

function saveTabPassword(password) {
  if (!hasSessionStorage()) return;
  try {
    const pw = String(password || '');
    if (pw) {
      sessionStorage.setItem(SS_TAB_SECRET, pw);
    } else {
      sessionStorage.removeItem(SS_TAB_SECRET);
    }
  } catch {
    // Ignore
  }
}

function loadTabPassword() {
  if (!hasSessionStorage()) return '';
  try {
    return String(sessionStorage.getItem(SS_TAB_SECRET) || '');
  } catch {
    return '';
  }
}

function clearTabPassword() {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.removeItem(SS_TAB_SECRET);
  } catch {
    // Ignore
  }
}

export function scrubLegacySecrets() {
  if (!hasLocalStorage()) return;
  try {
    const creds = readJson(LS_KEYS.REMEMBERED_CREDS, null);
    if (creds && typeof creds === 'object' && 'password' in creds) {
      writeJson(LS_KEYS.REMEMBERED_CREDS, {
        login: String(creds.login || ''),
        rememberMe: creds.rememberMe !== false
      });
    }
    const sess = readJson(LS_KEYS.SESSION, null);
    if (sess && typeof sess === 'object' && 'password' in sess) {
      const legacyPw = String(sess.password || '');
      if (legacyPw && !loadTabPassword()) {
        saveTabPassword(legacyPw);
      }
      const { password: _removed, ...cleanSession } = sess;
      writeJson(LS_KEYS.SESSION, cleanSession);
    }
  } catch {
    // Ignore
  }
}

// Run scrub immediately when module loads
scrubLegacySecrets();

export const StorageService = {
  scrubLegacySecrets,

  loadRememberedCredentials() {
    const raw = readJson(LS_KEYS.REMEMBERED_CREDS, { login: '', rememberMe: true });
    if (raw && typeof raw === 'object' && 'password' in raw) {
      const cleaned = {
        login: String(raw.login || ''),
        rememberMe: raw.rememberMe !== false
      };
      writeJson(LS_KEYS.REMEMBERED_CREDS, cleaned);
      return { ...cleaned, password: '' };
    }
    return {
      login: String(raw?.login || ''),
      password: '',
      rememberMe: raw?.rememberMe !== false
    };
  },

  saveRememberedCredentials(login, _password, rememberMe) {
    // P0-015: Never persist plaintext password in localStorage
    if (rememberMe) {
      writeJson(LS_KEYS.REMEMBERED_CREDS, { login: String(login || ''), rememberMe: true });
    } else {
      writeJson(LS_KEYS.REMEMBERED_CREDS, { login: '', rememberMe: false });
    }
  },

  loadSession() {
    const raw = readJson(LS_KEYS.SESSION, null);
    if (!raw || typeof raw !== 'object') return null;
    let tabPw = loadTabPassword();
    if ('password' in raw) {
      if (raw.password && !tabPw) {
        tabPw = String(raw.password);
        saveTabPassword(tabPw);
      }
      const { password: _removed, ...clean } = raw;
      writeJson(LS_KEYS.SESSION, clean);
      return { ...clean, password: tabPw };
    }
    return { ...raw, password: tabPw };
  },

  saveSession(session) {
    if (!session || typeof session !== 'object') return;
    const { password, ...safeSession } = session;
    saveTabPassword(password || '');
    writeJson(LS_KEYS.SESSION, safeSession);
  },

  loadAuthHint(rawLogin) {
    const clean = String(rawLogin || '').trim().toLowerCase();
    if (!clean) return null;
    return readJson(`${LS_KEYS.AUTH_HINT_PREFIX}${clean}`, null);
  },

  saveAuthHint(rawLogin, effectiveLogin) {
    const clean = String(rawLogin || '').trim().toLowerCase();
    const eff = String(effectiveLogin || '').trim();
    if (!clean || !eff || clean === eff.toLowerCase()) return;
    writeJson(`${LS_KEYS.AUTH_HINT_PREFIX}${clean}`, eff);
  },

  clearSession() {
    clearTabPassword();
    if (!hasLocalStorage()) return;
    try {
      localStorage.removeItem(LS_KEYS.SESSION);
    } catch {
      // Ignore
    }
  },

  loadTicketCache(userId) {
    if (!hasUserId(userId)) return [];
    const buckets = this.loadBucketCache(userId);
    if (buckets) {
      const combined = [...(buckets.IN_WORK || []), ...(buckets.COMPLETED || [])];
      if (combined.length > 0) return combined;
    }
    return readJson(`${LS_KEYS.TICKET_CACHE_PREFIX}${userId}`, []);
  },

  saveTicketCache(userId, tickets) {
    if (!hasUserId(userId)) return;
    const compact = (Array.isArray(tickets) ? tickets : []).slice(0, 120).map(compactTicketSummary);
    writeJson(`${LS_KEYS.TICKET_CACHE_PREFIX}${userId}`, compact);
  },

  loadBucketCache(userId) {
    if (!hasUserId(userId)) return null;
    const uidKey = String(userId);
    if (_bucketCacheMirror.has(uidKey)) {
      return _bucketCacheMirror.get(uidKey);
    }
    const raw = readJson(`${LS_KEYS.BUCKET_CACHE_PREFIX}${uidKey}`, null);
    if (!raw || typeof raw !== 'object') return null;
    const normalized = {
      IN_WORK: Array.isArray(raw.IN_WORK) ? raw.IN_WORK : [],
      COMPLETED: Array.isArray(raw.COMPLETED) ? raw.COMPLETED : [],
      REQUIRES_DOCUMENT: Array.isArray(raw.REQUIRES_DOCUMENT) ? raw.REQUIRES_DOCUMENT : [],
      OBSERVER: Array.isArray(raw.OBSERVER) ? raw.OBSERVER : [],
      CLOSED: Array.isArray(raw.CLOSED) ? raw.CLOSED : [],
      REJECTED: Array.isArray(raw.REJECTED) ? raw.REJECTED : []
    };
    _bucketCacheMirror.set(uidKey, normalized);
    return normalized;
  },

  async loadBucketCacheAsync(userId) {
    if (!hasUserId(userId)) return null;
    const uidKey = String(userId);
    try {
      const db = await this._openDb();
      const res = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_BUCKET_CACHE, 'readonly');
        const store = tx.objectStore(STORE_BUCKET_CACHE);
        const req = store.get(uidKey);
        req.onsuccess = () => resolve(req.result?.buckets || null);
        req.onerror = () => reject(req.error);
      });
      if (res && typeof res === 'object') {
        _bucketCacheMirror.set(uidKey, res);
        return res;
      }
    } catch {
      // Fallback to compact localStorage mirror
    }
    return this.loadBucketCache(userId);
  },

  saveBucketCache(userId, buckets) {
    if (!hasUserId(userId) || !buckets || typeof buckets !== 'object') return;
    const uidKey = String(userId);
    const full = {
      IN_WORK: Array.isArray(buckets.IN_WORK) ? buckets.IN_WORK : [],
      COMPLETED: Array.isArray(buckets.COMPLETED) ? buckets.COMPLETED : [],
      REQUIRES_DOCUMENT: Array.isArray(buckets.REQUIRES_DOCUMENT) ? buckets.REQUIRES_DOCUMENT : [],
      OBSERVER: Array.isArray(buckets.OBSERVER) ? buckets.OBSERVER : [],
      CLOSED: Array.isArray(buckets.CLOSED) ? buckets.CLOSED : [],
      REJECTED: Array.isArray(buckets.REJECTED) ? buckets.REJECTED : []
    };
    _bucketCacheMirror.set(uidKey, full);

    // Compact summary in localStorage so cold start never stores 3x full duplicate ticket payloads
    const compactBuckets = {
      IN_WORK: full.IN_WORK.slice(0, 80).map(compactTicketSummary),
      COMPLETED: full.COMPLETED.slice(0, 80).map(compactTicketSummary),
      REQUIRES_DOCUMENT: full.REQUIRES_DOCUMENT.slice(0, 80).map(compactTicketSummary),
      OBSERVER: full.OBSERVER.slice(0, 80).map(compactTicketSummary),
      CLOSED: full.CLOSED.slice(0, 80).map(compactTicketSummary),
      REJECTED: full.REJECTED.slice(0, 80).map(compactTicketSummary)
    };
    writeJson(`${LS_KEYS.BUCKET_CACHE_PREFIX}${uidKey}`, compactBuckets);

    if (typeof indexedDB !== 'undefined') {
      this._openDb()
        .then((db) => new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_BUCKET_CACHE, 'readwrite');
          const store = tx.objectStore(STORE_BUCKET_CACHE);
          const req = store.put({ userId: uidKey, buckets: full, updatedAt: Date.now() });
          req.onsuccess = () => resolve(true);
          req.onerror = () => reject(req.error);
        }))
        .catch(() => {});
    }
  },

  loadAppCompletedRepaired(userId) {
    if (!hasUserId(userId)) return [];
    return readJson(`${LS_KEYS.COMPLETED_REPAIRED_PREFIX}${userId}`, []);
  },

  saveAppCompletedRepaired(userId, list) {
    if (!hasUserId(userId)) return;
    const trimmed = (Array.isArray(list) ? list : [])
      .slice(0, MAX_APP_COMPLETED_REPAIRED)
      .map(compactTicketSummary);
    writeJson(`${LS_KEYS.COMPLETED_REPAIRED_PREFIX}${userId}`, trimmed);
  },

  recordAppCompletedRepaired(userId, ticketItem) {
    if (!hasUserId(userId) || !ticketItem) return [];
    const cur = this.loadAppCompletedRepaired(userId).filter((t) => t.id !== ticketItem.id);
    const updated = [{ ...compactTicketSummary(ticketItem), hasHadRepairedStatus: true, isLifetimeChecked: true }, ...cur]
      .slice(0, MAX_APP_COMPLETED_REPAIRED);
    this.saveAppCompletedRepaired(userId, updated);
    return updated;
  },

  loadRepairedHistoryMap(userId) {
    if (!hasUserId(userId)) return {};
    return readJson(`${LS_KEYS.REPAIRED_HISTORY_PREFIX}${userId}`, {});
  },

  saveRepairedHistoryMap(userId, mapObj) {
    if (!hasUserId(userId) || !mapObj) return;
    const entries = Object.entries(mapObj).slice(-600);
    writeJson(`${LS_KEYS.REPAIRED_HISTORY_PREFIX}${userId}`, Object.fromEntries(entries));
  },

  loadAvrCropRoiTemplate() {
    return readJson(LS_KEYS.AVR_CROP_ROI_TEMPLATE, null);
  },

  saveAvrCropRoiTemplate(rect) {
    if (!rect) return;
    writeJson(LS_KEYS.AVR_CROP_ROI_TEMPLATE, rect);
  },

  loadStatusCatalog() {
    const list = readJson(LS_KEYS.STATUS_CATALOG, []);
    return Array.isArray(list) ? list : [];
  },

  saveStatusCatalog(list) {
    if (!Array.isArray(list)) return;
    writeJson(LS_KEYS.STATUS_CATALOG, list);
  },

  loadRepairedStatusHint() {
    const hint = readJson(LS_KEYS.REPAIRED_STATUS_HINT, null);
    return hint && hint.Id != null ? hint : null;
  },

  saveRepairedStatusHint(statusObj) {
    if (!statusObj || statusObj.Id == null) return;
    writeJson(LS_KEYS.REPAIRED_STATUS_HINT, {
      Id: Number(statusObj.Id),
      Name: String(statusObj.Name || 'Починил').trim() || 'Починил',
      IsCommentRequired: Boolean(statusObj.IsCommentRequired)
    });
  },

  loadLastGoodGeo() {
    return readJson(LS_KEYS.LAST_GEO, null);
  },

  saveLastGoodGeo(snapshot) {
    if (snapshot) writeJson(LS_KEYS.LAST_GEO, snapshot);
  },

  loadNotifSeenIds(userId) {
    if (!hasUserId(userId)) return { seeded: false, ids: [] };
    const data = readJson(`${LS_KEYS.NOTIF_SEEN_PREFIX}${userId}`, null);
    if (!data || typeof data !== 'object') return { seeded: false, ids: [] };
    return {
      seeded: Boolean(data.seeded),
      ids: Array.isArray(data.ids) ? data.ids.map(Number).filter(Number.isFinite) : []
    };
  },

  saveNotifSeenIds(userId, ids, seeded = true) {
    if (!hasUserId(userId)) return;
    const key = `${LS_KEYS.NOTIF_SEEN_PREFIX}${userId}`;
    const val = {
      seeded: Boolean(seeded),
      ids: Array.from(new Set((ids || []).map(Number).filter(Number.isFinite))).slice(-500)
    };
    const serialized = JSON.stringify(val);
    if (_lastNotifSeenJson.get(key) === serialized) return;
    if (writeJson(key, val)) {
      _lastNotifSeenJson.set(key, serialized);
    }
  },

  loadAlertedDeadlines(userId) {
    if (!hasUserId(userId)) return [];
    const arr = readJson(`${LS_KEYS.NOTIF_DEADLINE_PREFIX}${userId}`, []);
    return Array.isArray(arr) ? arr.map(String) : [];
  },

  saveAlertedDeadlines(userId, keys) {
    if (!hasUserId(userId)) return;
    const key = `${LS_KEYS.NOTIF_DEADLINE_PREFIX}${userId}`;
    const val = Array.from(new Set((keys || []).map(String))).slice(-300);
    const serialized = JSON.stringify(val);
    if (_lastAlertedDeadlinesJson.get(key) === serialized) return;
    if (writeJson(key, val)) {
      _lastAlertedDeadlinesJson.set(key, serialized);
    }
  },

  loadGeoCache() {
    return readJson(LS_KEYS.GEO_CACHE, {});
  },

  loadTaskTypeFieldsCache() {
    const obj = readJson(LS_KEYS.TASKTYPE_FIELDS_CACHE, {});
    return obj && typeof obj === 'object' ? obj : {};
  },

  saveTaskTypeFieldsCache(map) {
    if (!map) return;
    const entries = map instanceof Map ? Array.from(map.entries()) : Object.entries(map);
    const trimmed = Object.fromEntries(entries.slice(-20));
    writeJson(LS_KEYS.TASKTYPE_FIELDS_CACHE, trimmed);
  },

  loadDetailCache(userId) {
    if (!hasUserId(userId)) return [];
    const uidKey = String(userId);
    if (_detailCacheMirror.has(uidKey)) {
      return _detailCacheMirror.get(uidKey);
    }
    const legacy = readJson(`${LS_KEYS.DETAIL_CACHE_PREFIX}${uidKey}`, []);
    const arr = Array.isArray(legacy) ? legacy.map(stripDetailForStorage) : [];
    _detailCacheMirror.set(uidKey, arr);
    return arr;
  },

  async loadDetailCacheAsync(userId) {
    if (!hasUserId(userId)) return [];
    const uidKey = String(userId);
    try {
      const db = await this._openDb();
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_DETAIL_CACHE, 'readonly');
        const store = tx.objectStore(STORE_DETAIL_CACHE);
        const idx = store.index('userId');
        const req = idx.getAll(uidKey);
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
      const items = rows
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        .slice(0, 30)
        .map((r) => r.detail)
        .filter(Boolean);
      if (items.length > 0) {
        _detailCacheMirror.set(uidKey, items);
        return items;
      }
    } catch {
      // Fallback to in-memory mirror / legacy localStorage
    }
    return this.loadDetailCache(userId);
  },

  saveDetailEntry(userId, detail, updatedAtMs = Date.now()) {
    if (!hasUserId(userId) || !detail || detail.id == null) return;
    const uidKey = String(userId);
    const stripped = stripDetailForStorage(detail);
    const existing = _detailCacheMirror.get(uidKey) || [];
    const next = [stripped, ...existing.filter((d) => Number(d.id) !== Number(detail.id))].slice(0, 30);
    _detailCacheMirror.set(uidKey, next);
    if (typeof indexedDB === 'undefined') return;
    this._openDb()
      .then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_DETAIL_CACHE, 'readwrite');
        const store = tx.objectStore(STORE_DETAIL_CACHE);
        const req = store.put({
          storageKey: `${uidKey}:${detail.id}`,
          userId: uidKey,
          taskId: Number(detail.id),
          detail: stripped,
          updatedAt: updatedAtMs
        });
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      }))
      .catch(() => {});
  },

  saveDetailCache(userId, map, freshAtMap = null) {
    if (!hasUserId(userId) || !map) return;
    const uidKey = String(userId);
    const values = map instanceof Map ? Array.from(map.values()) : Object.values(map);
    const sorted = values
      .filter((d) => d && d.id != null)
      .sort((a, b) => {
        const ta = freshAtMap?.get?.(a.id) || 0;
        const tb = freshAtMap?.get?.(b.id) || 0;
        return tb - ta;
      })
      .slice(0, 30)
      .map(stripDetailForStorage);
    _detailCacheMirror.set(uidKey, sorted);
    if (hasLocalStorage()) {
      try { localStorage.removeItem(`${LS_KEYS.DETAIL_CACHE_PREFIX}${uidKey}`); } catch {}
    }
    if (typeof indexedDB === 'undefined') return;
    this._openDb()
      .then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_DETAIL_CACHE, 'readwrite');
        const store = tx.objectStore(STORE_DETAIL_CACHE);
        const keepIds = new Set(sorted.map((d) => Number(d.id)));
        const idx = store.index('userId');
        const keysReq = idx.getAllKeys(uidKey);
        keysReq.onsuccess = () => {
          const existingKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
          for (const k of existingKeys) {
            const tid = Number(String(k).split(':')[1]);
            if (!keepIds.has(tid)) store.delete(k);
          }
          for (const d of sorted) {
            store.put({
              storageKey: `${uidKey}:${d.id}`,
              userId: uidKey,
              taskId: Number(d.id),
              detail: d,
              updatedAt: freshAtMap?.get?.(d.id) || Date.now()
            });
          }
        };
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      }))
      .catch(() => {});
  },

  async clearDetailCache(userId = null) {
    if (hasUserId(userId)) {
      const uidKey = String(userId);
      _detailCacheMirror.delete(uidKey);
      _bucketCacheMirror.delete(uidKey);
      if (hasLocalStorage()) {
        try { localStorage.removeItem(`${LS_KEYS.DETAIL_CACHE_PREFIX}${uidKey}`); } catch {}
        try { localStorage.removeItem(`${LS_KEYS.BUCKET_CACHE_PREFIX}${uidKey}`); } catch {}
        try { localStorage.removeItem(`${LS_KEYS.TICKET_CACHE_PREFIX}${uidKey}`); } catch {}
      }
    } else {
      _detailCacheMirror.clear();
      _bucketCacheMirror.clear();
    }
    if (typeof indexedDB === 'undefined') return false;
    try {
      const db = await this._openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_DETAIL_CACHE, STORE_BUCKET_CACHE], 'readwrite');
        const detailStore = tx.objectStore(STORE_DETAIL_CACHE);
        const bucketStore = tx.objectStore(STORE_BUCKET_CACHE);
        if (hasUserId(userId)) {
          const uidKey = String(userId);
          bucketStore.delete(uidKey);
          const idx = detailStore.index('userId');
          const keysReq = idx.getAllKeys(uidKey);
          keysReq.onsuccess = () => {
            for (const k of (keysReq.result || [])) detailStore.delete(k);
          };
        } else {
          detailStore.clear();
          bucketStore.clear();
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch {
      return false;
    }
  },

  putGeoCache(coordKey, addressData) {
    const map = this.loadGeoCache();
    map[coordKey] = { ...addressData, cachedAt: Date.now() };
    const entries = Object.entries(map).sort((a, b) => (b[1].cachedAt || 0) - (a[1].cachedAt || 0));
    const pruned = Object.fromEntries(entries.slice(0, MAX_GEO_CACHE_ENTRIES));
    writeJson(LS_KEYS.GEO_CACHE, pruned);
  },

  // ---------- IndexedDB Outbox, Detail Cache & Bucket Cache ----------
  _openDb() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('Локальное хранилище IndexedDB недоступно'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          db.createObjectStore(STORE_OUTBOX, { keyPath: 'storageKey' });
        }
        if (db.objectStoreNames.contains(STORE_DETAIL_CACHE)) {
          const existingDetailStore = ev.currentTarget.transaction.objectStore(STORE_DETAIL_CACHE);
          if (existingDetailStore.keyPath !== 'storageKey') {
            db.deleteObjectStore(STORE_DETAIL_CACHE);
          }
        }
        if (!db.objectStoreNames.contains(STORE_DETAIL_CACHE)) {
          const detailStore = db.createObjectStore(STORE_DETAIL_CACHE, { keyPath: 'storageKey' });
          detailStore.createIndex('userId', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_BUCKET_CACHE)) {
          db.createObjectStore(STORE_BUCKET_CACHE, { keyPath: 'userId' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch {}
          _dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('Ошибка открытия локального хранилища IndexedDB'));
    }).catch((err) => {
      _dbPromise = null;
      throw err;
    });
    return _dbPromise;
  },

  resetDbConnection() {
    _dbPromise = null;
    _detailCacheMirror.clear();
    _bucketCacheMirror.clear();
    _lastNotifSeenJson.clear();
    _lastAlertedDeadlinesJson.clear();
  },

  async listOutbox(userId = null) {
    try {
      const db = await this._openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, 'readonly');
        const store = tx.objectStore(STORE_OUTBOX);
        const req = store.getAll();
        req.onsuccess = () => {
          const all = (req.result || []).sort((a, b) => (a.recordedAtEpochMs || 0) - (b.recordedAtEpochMs || 0));
          resolve(hasUserId(userId) ? all.filter((e) => String(e.userId) === String(userId)) : all);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  },

  async saveOutboxEntry(entry) {
    if (!entry || !hasUserId(entry.userId) || entry.taskId == null) {
      throw new Error('Некорректная запись офлайн-очереди');
    }
    const db = await this._openDb();
    const key = `${entry.userId}:${entry.taskId}`;
    const record = { ...entry, storageKey: key };
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      const store = tx.objectStore(STORE_OUTBOX);
      const req = store.put(record);
      req.onsuccess = () => resolve(record);
      req.onerror = () => reject(req.error);
    });
  },

  async removeOutboxEntry(userId, taskId) {
    if (!hasUserId(userId) || taskId == null) return false;
    try {
      const db = await this._openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, 'readwrite');
        const store = tx.objectStore(STORE_OUTBOX);
        const req = store.delete(`${userId}:${taskId}`);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return false;
    }
  }
};
