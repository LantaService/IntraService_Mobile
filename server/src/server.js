import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MOBILE_SESSION_TTL_MS,
  SESSION_COOKIE_NAME,
  authenticatePortalUser,
  buildAuthConfig,
  canonicalizeLogin,
  extractBearerToken,
  findConfiguredRoleEntry,
  getExcludedManagerLogins,
  hashSessionToken,
  parseCookies,
  signSessionCookie,
  timingSafeStrEqual,
  verifyIntraServiceCredentials,
  verifySessionToken
} from './auth.js';
import { PortalDb, computeDayBoundsUtcMs, formatLogsCsv, formatRuDateTime, resolveStatsPeriod } from './db.js';
import { isTestOrDummyAccount, parseExtraSystemLogins, syncIntraServiceDirectory } from './intraSync.js';

const MAX_BODY_BYTES = 256 * 1024;
const SERVER_VERSION = '2.17.0';
const DIRECTORY_SCHEMA_VERSION = 'contractors-sc-v1';
const BASE_TEST_DUMMY_LOGINS = ['testsc'];
const DEFAULT_ALLOWED_ORIGINS = [
  'https://intraservice-mobile.lantaservice.ru',
  'https://lantaservice.github.io'
];

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function isRequestHttps(req) {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return xfProto.split(',')[0].trim() === 'https' || Boolean(req.socket?.encrypted);
}

function buildSessionCookieHeader(token, maxAgeSec, req) {
  const securePart = isRequestHttps(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${securePart}`;
}

function isPrivateOrLoopbackIp(rawIp) {
  let ip = String(rawIp || '').trim();
  if (!ip) return false;
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('127.')) return true;
  if (ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;
  const m172 = /^172\.(\d+)\./.exec(ip);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
  return false;
}

function parseAllowedOrigins(extraOrigins = null) {
  const list = [...DEFAULT_ALLOWED_ORIGINS];
  const raw = extraOrigins ?? process.env.ALLOWED_ORIGINS ?? '';
  const items = Array.isArray(raw) ? raw : String(raw).split(/[,;\s]+/);
  for (const item of items) {
    const clean = String(item || '').trim().replace(/\/+$/, '');
    if (clean && !list.includes(clean)) list.push(clean);
  }
  return new Set(list.map((o) => o.toLowerCase()));
}

function isAllowedCorsOrigin(origin, allowedOriginSet) {
  const clean = String(origin || '').trim().replace(/\/+$/, '');
  if (!clean) return false;
  if (allowedOriginSet.has(clean.toLowerCase())) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean);
}

function buildDirectCorsHeaders(req, allowedOriginSet) {
  const origin = String(req.headers.origin || '').trim();
  const remoteIp = String(req.socket?.remoteAddress || '').trim();
  const behindNginx = String(req.headers['x-forwarded-by'] || '').toLowerCase() === 'nginx' && isPrivateOrLoopbackIp(remoteIp);
  if (!origin || behindNginx) return {};
  if (!isAllowedCorsOrigin(origin, allowedOriginSet)) {
    return { Vary: 'Origin' };
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Telemetry-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function sendJson(req, res, status, obj, extraHeaders = {}, allowedOriginSet = null) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(allowedOriginSet ? buildDirectCorsHeaders(req, allowedOriginSet) : {}),
    ...extraHeaders
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error('Размер тела запроса превышает 256 КБ');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Некорректный формат JSON');
    err.statusCode = 400;
    throw err;
  }
}

function createRateLimiter({ maxRequests, windowMs = 60_000, maxKeys = 10_000 } = {}) {
  const buckets = new Map();
  return function allow(key) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const id = String(key || 'unknown');
    let list = buckets.get(id);
    if (list) {
      let drop = 0;
      while (drop < list.length && list[drop] <= cutoff) drop += 1;
      if (drop > 0) list.splice(0, drop);
    } else {
      list = [];
      buckets.set(id, list);
    }
    if (list.length >= maxRequests) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000)) };
    }
    list.push(now);
    if (buckets.size > maxKeys) {
      for (const [k, ts] of buckets.entries()) {
        if (ts.length === 0 || ts[ts.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }
    return { ok: true, retryAfterSec: 0 };
  };
}

function getClientIp(req, { trustProxy = false } = {}) {
  const remoteIp = String(req.socket?.remoteAddress || '').trim();
  const behindNginx = String(req.headers['x-forwarded-by'] || '').toLowerCase() === 'nginx';
  if ((behindNginx || trustProxy) && isPrivateOrLoopbackIp(remoteIp)) {
    const realIp = String(req.headers['x-real-ip'] || '').trim();
    if (realIp) return realIp;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return remoteIp || 'unknown';
}

export function createPortalServer(options = {}) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const defaultPublicDir = path.resolve(__dirname, '..', 'public');
  const publicDir = options.publicDir || defaultPublicDir;
  const publicRoot = path.resolve(publicDir);
  const vendorRoot = path.resolve(__dirname, '..', '..', 'pwa', 'vendor', 'leaflet');
  const dbPath = options.dbPath || process.env.DB_PATH || ':memory:';
  const tzOffsetMinutes = Number(options.tzOffsetMinutes ?? process.env.TZ_OFFSET_MINUTES ?? 180);
  const telemetryKey = String(options.telemetryKey ?? process.env.TELEMETRY_KEY ?? '').trim();
  const allowAnonymousTelemetry = Boolean(
    options.allowAnonymousTelemetry ??
    (String(process.env.ALLOW_ANONYMOUS_TELEMETRY || '').trim().toLowerCase() === 'true')
  );
  const trustProxy = Boolean(
    options.trustProxy ??
    (String(process.env.TRUST_PROXY || '').trim().toLowerCase() === 'true')
  );
  const allowedOriginSet = parseAllowedOrigins(options.allowedOrigins);
  const extraSystemLoginSet = parseExtraSystemLogins(options.extraSystemLogins ?? process.env.EXTRA_SYSTEM_LOGINS);
  const disableRateLimit = Boolean(options.disableRateLimit);
  const authLimiter = createRateLimiter({ maxRequests: Number(options.authRateLimitMax) || 30, windowMs: 60_000 });
  const syncLimiter = createRateLimiter({ maxRequests: Number(options.syncRateLimitMax) || 12, windowMs: 60_000 });
  const telemetryLimiter = createRateLimiter({ maxRequests: Number(options.telemetryRateLimitMax) || 180, windowMs: 60_000 });
  const ocrLimiter = createRateLimiter({ maxRequests: Number(options.ocrRateLimitMax) || 90, windowMs: 60_000 });
  const managerLimiter = createRateLimiter({ maxRequests: Number(options.managerRateLimitMax) || 120, windowMs: 60_000 });
  const adminLimiter = createRateLimiter({ maxRequests: Number(options.adminRateLimitMax) || 120, windowMs: 60_000 });
  const privacyLimiter = createRateLimiter({ maxRequests: Number(options.privacyRateLimitMax) || 20, windowMs: 15 * 60_000 });

  const replyJson = (req, res, status, obj, extraHeaders = {}) =>
    sendJson(req, res, status, obj, extraHeaders, allowedOriginSet);

  function enforceRateLimit(limiter, req, res) {
    if (disableRateLimit) return true;
    const result = limiter(getClientIp(req, { trustProxy }));
    if (!result.ok) {
      replyJson(req, res, 429, { error: 'Слишком много запросов, попробуйте позже' }, {
        'Retry-After': String(result.retryAfterSec)
      });
      return false;
    }
    return true;
  }

  const authCfg = buildAuthConfig(options);
  const verifyIntra = typeof options.verifyIntraCredentials === 'function'
    ? options.verifyIntraCredentials
    : (login, password) => verifyIntraServiceCredentials(login, password, authCfg.intraUpstreamUrl);
  const syncIntraDirFn = typeof options.syncIntraDirectory === 'function'
    ? options.syncIntraDirectory
    : (params) => syncIntraServiceDirectory(params);
  const db = new PortalDb(dbPath, { tzOffsetMinutes });

  // Restore previously auto-discovered manager logins from SQLite metadata
  try {
    const savedDiscovered = db.getMeta('discovered_manager_logins');
    if (savedDiscovered) {
      const parsed = JSON.parse(savedDiscovered);
      if (Array.isArray(parsed)) authCfg.discoveredManagers = parsed;
    }
  } catch {
    authCfg.discoveredManagers = [];
  }

  // Remove any previously recorded manager/admin and known test/dummy accounts from engineers table
  const baseExcludedLogins = getExcludedManagerLogins(authCfg);
  const configuredDummyLogins = [...BASE_TEST_DUMMY_LOGINS, ...extraSystemLoginSet];
  db.removeEngineersByLogins([...baseExcludedLogins, ...configuredDummyLogins]);

  // One-time cleanup of unfiltered pre-2.12.1 directory rows (office staff / service accounts)
  if (db.getMeta('directory_schema_version') !== DIRECTORY_SCHEMA_VERSION) {
    const purged = db.purgeDirectoryOnlyEngineers();
    db.setMeta('directory_schema_version', DIRECTORY_SCHEMA_VERSION);
    if (purged > 0) {
      console.log(`Directory schema upgraded to ${DIRECTORY_SCHEMA_VERSION}: purged ${purged} unfiltered rows`);
    }
  }

  let pruneTimer = null;
  if (dbPath !== ':memory:') {
    try {
      const pruned = db.pruneOldRecords();
      if (pruned.logsDeleted || pruned.ocrDeleted || pruned.geoDeleted) {
        console.log(`Startup retention prune: logs=${pruned.logsDeleted} ocr=${pruned.ocrDeleted} geo=${pruned.geoDeleted}`);
      }
    } catch (err) {
      console.error('Startup retention prune failed:', err?.message || err);
    }
    pruneTimer = setInterval(() => {
      try {
        const pruned = db.pruneOldRecords();
        if (pruned.logsDeleted || pruned.ocrDeleted || pruned.geoDeleted) {
          console.log(`Scheduled retention prune: logs=${pruned.logsDeleted} ocr=${pruned.ocrDeleted} geo=${pruned.geoDeleted}`);
        }
      } catch (err) {
        console.error('Scheduled retention prune failed:', err?.message || err);
      }
    }, 24 * 60 * 60_000);
    pruneTimer.unref?.();
  }

  // In-memory-only IntraService Basic Auth cache per active manager session (never written to disk/DB)
  const intraSessionCreds = new Map();
  const revokedTokens = new Map();
  const envSyncUser = String(options.intraSyncUser ?? process.env.INTRA_SYNC_USERNAME ?? '').trim();
  const envSyncPass = String(options.intraSyncPassword ?? process.env.INTRA_SYNC_PASSWORD ?? '').trim();
  const envSyncBasicAuth = envSyncUser && envSyncPass
    ? Buffer.from(`${envSyncUser}:${envSyncPass}`, 'utf8').toString('base64')
    : '';

  const evictionTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of intraSessionCreds.entries()) {
      if (!v || v.expiresMs <= now) intraSessionCreds.delete(k);
    }
    for (const [tokHash, expMs] of revokedTokens.entries()) {
      if (!expMs || expMs <= now) revokedTokens.delete(tokHash);
    }
  }, 15 * 60_000);
  evictionTimer.unref?.();

  const directoryState = {
    syncing: false,
    lastSyncMs: 0,
    lastSyncedCount: 0,
    lastRawUserCount: 0,
    lastSyncError: '',
    diagnostics: null
  };
  let activeSyncPromise = null;

  function rememberIntraSessionCreds(username, basicAuth, companyId = 0) {
    const key = canonicalizeLogin(username);
    if (!key || !basicAuth) return;
    intraSessionCreds.set(key, {
      basicAuth,
      companyId: Number(companyId || 0) || 0,
      expiresMs: Date.now() + MOBILE_SESSION_TTL_MS
    });
  }

  function resolveSyncCreds(user = null) {
    const now = Date.now();
    const userKey = canonicalizeLogin(user?.username);
    if (userKey) {
      const own = intraSessionCreds.get(userKey);
      if (own) {
        if (own.expiresMs > now) return own;
        intraSessionCreds.delete(userKey);
      }
    }
    if (envSyncBasicAuth) {
      return { basicAuth: envSyncBasicAuth, companyId: 0, expiresMs: now + 60_000 };
    }
    return null;
  }

  async function triggerDirectorySync({ basicAuth, companyId = 0, force = false } = {}) {
    if (!basicAuth) return { ok: false, skipped: true, reason: 'NO_CREDENTIALS' };
    const now = Date.now();
    if (!force && directoryState.lastSyncMs > 0 && (now - directoryState.lastSyncMs) < 5 * 60_000) {
      return { ok: true, cached: true, syncedCount: directoryState.lastSyncedCount };
    }
    if (activeSyncPromise) return activeSyncPromise;
    directoryState.syncing = true;
    const syncStartedMs = Date.now();
    activeSyncPromise = (async () => {
      try {
        const excluded = getExcludedManagerLogins(authCfg);
        const res = await syncIntraDirFn({
          basicAuth,
          upstreamUrl: authCfg.intraUpstreamUrl,
          currentCompanyId: companyId,
          excludedLogins: excluded,
          extraSystemLogins: extraSystemLoginSet,
          configuredManagers: authCfg.managers
        });
        if (res && Array.isArray(res.discoveredManagers) && res.discoveredManagers.length > 0) {
          authCfg.discoveredManagers = res.discoveredManagers;
          db.setMeta('discovered_manager_logins', JSON.stringify(res.discoveredManagers));
          console.log(
            `Auto-discovered manager logins (${res.discoveredManagers.length}): ` +
            res.discoveredManagers.map((m) => `${m.username}(${m.displayName})`).join(', ')
          );
        }
        const effectiveExcluded = getExcludedManagerLogins(authCfg);
        const pruneStale = res?.isComplete !== undefined
          ? Boolean(res.isComplete)
          : Boolean(res?.ok && !res?.partialFailure);
        if (res && res.ok && Array.isArray(res.engineers) && res.engineers.length > 0) {
          const upserted = db.upsertDirectoryEngineers(res.engineers, Date.now(), {
            pruneStale,
            syncStartedMs
          });
          db.removeEngineersByLogins([...effectiveExcluded, ...configuredDummyLogins]);
          directoryState.lastSyncedCount = upserted;
          directoryState.lastSyncMs = Date.now();
        }
        directoryState.lastRawUserCount = Number(res?.rawUserCount || 0);
        directoryState.lastSyncError = String(res?.error || '');
        directoryState.diagnostics = res?.diagnostics || null;
        if (res?.diagnostics) {
          console.log(
            `IntraService sync complete: synced=${directoryState.lastSyncedCount} raw=${directoryState.lastRawUserCount} ` +
            `complete=${pruneStale} groups=${res.diagnostics.userGroupsTotal}(matched:${res.diagnostics.matchedGroups?.length || 0}) ` +
            `companies=${res.diagnostics.companiesTotal}(matched:${res.diagnostics.matchedCompanies?.length || 0}) ` +
            `depts=${res.diagnostics.departmentsTotal}(matched:${res.diagnostics.matchedDepartments?.length || 0}) ` +
            `bindings=${res.diagnostics.groupBindingsCount}`
          );
        }
        return {
          ok: Boolean(res?.ok),
          isComplete: pruneStale,
          syncedCount: directoryState.lastSyncedCount,
          rawUserCount: directoryState.lastRawUserCount,
          diagnostics: directoryState.diagnostics,
          error: directoryState.lastSyncError
        };
      } catch (err) {
        directoryState.lastSyncError = err?.message || 'SYNC_ERROR';
        return { ok: false, syncedCount: 0, error: directoryState.lastSyncError };
      } finally {
        directoryState.syncing = false;
        activeSyncPromise = null;
      }
    })();
    return activeSyncPromise;
  }

  async function syncOnLoginIfPossible(username, intraRes) {
    if (!intraRes?.basicAuth) return;
    rememberIntraSessionCreds(username, intraRes.basicAuth, intraRes.companyId);
    const existingCount = db.listEngineers({ excludedLogins: getExcludedManagerLogins(authCfg) }).length;
    const mustWait = existingCount === 0 || directoryState.lastSyncMs === 0;
    const syncPromise = triggerDirectorySync({
      basicAuth: intraRes.basicAuth,
      companyId: intraRes.companyId,
      force: true
    });
    if (mustWait) {
      // Wait up to 2s on initial/fresh directory sync so login returns quickly while sync completes in background
      let waitTimer = null;
      try {
        await Promise.race([
          syncPromise.catch(() => null),
          new Promise((resolve) => {
            waitTimer = setTimeout(resolve, 2000);
            waitTimer.unref?.();
          })
        ]);
      } finally {
        if (waitTimer) clearTimeout(waitTimer);
      }
    } else {
      syncPromise.catch(() => {});
    }
  }

  function extractRequestTokens(req) {
    const tokens = [];
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) tokens.push(bearer);
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) tokens.push(cookies[SESSION_COOKIE_NAME]);
    return tokens;
  }

  function authenticateRequest(req) {
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const fromBearer = verifySessionToken(bearer, authCfg.secret, revokedTokens);
      if (fromBearer) return fromBearer;
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      return verifySessionToken(cookies[SESSION_COOKIE_NAME], authCfg.secret, revokedTokens);
    }
    return null;
  }

  function getTelemetryAuthContext(req) {
    const provided = String(req.headers['x-telemetry-key'] || '').trim();
    const hasValidKey = Boolean(telemetryKey && provided && timingSafeStrEqual(provided, telemetryKey));
    const authUser = authenticateRequest(req);
    const trusted = hasValidKey || Boolean(authUser);
    const allowed = trusted || (!telemetryKey && allowAnonymousTelemetry);
    return { allowed, trusted, hasValidKey, authUser };
  }

  function checkTelemetryKey(req) {
    return getTelemetryAuthContext(req).allowed;
  }

  function isManagerTelemetryRequest(req, body) {
    const authUser = authenticateRequest(req);
    const excluded = getExcludedManagerLogins(authCfg, authUser);
    const isAuthManager = Boolean(authUser && (authUser.role === 'manager' || authUser.role === 'admin'));
    return isAuthManager || excluded.has(canonicalizeLogin(body?.login));
  }

  function requireManagerOrAdmin(req, res) {
    if (!enforceRateLimit(managerLimiter, req, res)) return null;
    const user = authenticateRequest(req);
    if (!user) {
      replyJson(req, res, 401, { error: 'Требуется авторизация' });
      return null;
    }
    if (user.role !== 'manager' && user.role !== 'admin') {
      replyJson(req, res, 403, { error: 'Недостаточно прав' });
      return null;
    }
    return user;
  }

  function streamStaticFile(req, res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const stream = fs.createReadStream(filePath);
    stream.on('open', () => {
      if (!res.headersSent) {
        res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' });
      }
    });
    stream.on('error', (err) => {
      if (!res.headersSent) {
        const status = err?.code === 'ENOENT' ? 404 : 500;
        replyJson(req, res, status, { error: status === 404 ? 'Ресурс не найден' : 'Внутренняя ошибка сервера' });
      } else {
        res.destroy(err);
      }
    });
    stream.pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      let parsedUrl;
      try {
        parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      } catch {
        replyJson(req, res, 400, { error: 'Некорректный запрос' });
        return;
      }
      const pathname = parsedUrl.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
        res.writeHead(204, buildDirectCorsHeaders(req, allowedOriginSet));
        res.end();
        return;
      }

      if (method === 'GET' && (pathname === '/api/health' || pathname === '/api/app-config')) {
        try {
          db.ping();
        } catch (dbErr) {
          console.error('Healthcheck DB ping failed:', dbErr?.message || dbErr);
          replyJson(req, res, 503, {
            ok: false,
            error: 'База данных временно недоступна',
            version: SERVER_VERSION
          });
          return;
        }
        replyJson(req, res, 200, {
          ok: true,
          portalEnabled: true,
          supportsUnifiedAuth: true,
          version: SERVER_VERSION,
          time: new Date().toISOString()
        });
        return;
      }

      // Unified app login endpoint for Android / iOS / PWA
      if (method === 'POST' && pathname === '/api/app-auth') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const body = await readJsonBody(req);
        const rawLogin = String(body.login || body.username || '').trim();
        const rawPassword = String(body.password || '');
        if (!rawLogin || !rawPassword) {
          replyJson(req, res, 400, { error: 'Укажите логин и пароль' });
          return;
        }

        // 1. Standalone VPS admin/manager account check
        const standaloneUser = await authenticatePortalUser(rawLogin, rawPassword, authCfg);
        if (standaloneUser) {
          const token = signSessionCookie(standaloneUser, authCfg.secret, MOBILE_SESSION_TTL_MS);
          replyJson(req, res, 200, {
            ok: true,
            role: standaloneUser.role,
            authMode: 'vps',
            token,
            user: standaloneUser
          }, {
            'Set-Cookie': buildSessionCookieHeader(token, 604800, req)
          });
          return;
        }

        // 2. IntraService-backed admin/manager login check
        const configured = findConfiguredRoleEntry(rawLogin, authCfg);
        if (configured?.hasLocalPassword) {
          // Local VPS account exists -> NEVER fall through to IntraService!
          replyJson(req, res, 401, { error: 'Неверный логин или пароль' });
          return;
        }
        if (configured) {
          const intraRes = await verifyIntra(configured.username || rawLogin, rawPassword);
          if (intraRes?.ok) {
            const resolvedUser = {
              username: intraRes.login || configured.username,
              displayName: intraRes.displayName || configured.displayName,
              role: configured.role,
              canSwitchToEngineer: configured.role === 'admin' || configured.role === 'manager',
              hasIntraSession: true
            };
            const token = signSessionCookie(resolvedUser, authCfg.secret, MOBILE_SESSION_TTL_MS);
            await syncOnLoginIfPossible(resolvedUser.username, intraRes);
            replyJson(req, res, 200, {
              ok: true,
              role: resolvedUser.role,
              authMode: 'intraservice',
              token,
              user: resolvedUser,
              intraUserId: Number(intraRes.userId || 0) || 0
            }, {
              'Set-Cookie': buildSessionCookieHeader(token, 604800, req)
            });
            return;
          }
          if (intraRes?.status === 401 || intraRes?.status === 403) {
            replyJson(req, res, 401, { error: intraRes?.error || 'Неверный логин или пароль' });
            return;
          }
          replyJson(req, res, 502, { error: `Не удалось проверить учётную запись в IntraService: ${intraRes?.error || intraRes?.status || 'ошибка сети'}` });
          return;
        }

        // 3. Regular engineer -> app continues with standard IntraService login + GPS gate
        replyJson(req, res, 200, {
          ok: true,
          role: 'engineer',
          authMode: 'intraservice',
          token: null,
          user: {
            username: rawLogin,
            displayName: rawLogin,
            role: 'engineer',
            canSwitchToEngineer: false,
            hasIntraSession: true
          }
        });
        return;
      }

      // Auth routes
      if (method === 'POST' && pathname === '/api/auth/login') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const body = await readJsonBody(req);
        const rawLogin = String(body.username || body.login || '').trim();
        const rawPassword = String(body.password || '');
        let user = await authenticatePortalUser(rawLogin, rawPassword, authCfg);
        if (!user) {
          const configured = findConfiguredRoleEntry(rawLogin, authCfg);
          if (configured?.hasLocalPassword) {
            replyJson(req, res, 401, { error: 'Неверный логин или пароль' });
            return;
          }
          if (configured) {
            const intraRes = await verifyIntra(configured.username || rawLogin, rawPassword);
            if (intraRes?.ok) {
              user = {
                username: intraRes.login || configured.username,
                displayName: intraRes.displayName || configured.displayName,
                role: configured.role,
                canSwitchToEngineer: configured.role === 'admin' || configured.role === 'manager',
                hasIntraSession: true
              };
              await syncOnLoginIfPossible(user.username, intraRes);
            } else if (intraRes && intraRes.status !== 400 && intraRes.status !== 401 && intraRes.status !== 403) {
              replyJson(req, res, 502, {
                error: `Не удалось проверить учетную запись в IntraService: ${intraRes.error || intraRes.status || 'ошибка сети'}`
              });
              return;
            }
          }
        }
        if (!user) {
          replyJson(req, res, 401, { error: 'Неверный логин или пароль' });
          return;
        }
        const token = signSessionCookie(user, authCfg.secret);
        replyJson(req, res, 200, { user, token }, {
          'Set-Cookie': buildSessionCookieHeader(token, 86400, req)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const user = authenticateRequest(req);
        if (user?.username) {
          intraSessionCreds.delete(canonicalizeLogin(user.username));
        }
        for (const tok of extractRequestTokens(req)) {
          const parsed = verifySessionToken(tok, authCfg.secret);
          const expMs = parsed?.exp || (Date.now() + MOBILE_SESSION_TTL_MS);
          revokedTokens.set(hashSessionToken(tok), expMs);
        }
        replyJson(req, res, 200, { ok: true }, {
          'Set-Cookie': buildSessionCookieHeader('', 0, req)
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        replyJson(req, res, 200, { user });
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/session') {
        if (!enforceRateLimit(authLimiter, req, res)) return;
        const user = authenticateRequest(req);
        replyJson(req, res, 200, { authenticated: Boolean(user), user: user || null });
        return;
      }

      // Self-service privacy API (authenticated user exports or deletes own data)
      if (method === 'GET' && pathname === '/api/privacy/export') {
        if (!enforceRateLimit(privacyLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const exported = db.exportUserData(user.username);
        replyJson(req, res, 200, { ok: true, ...exported });
        return;
      }

      if (method === 'DELETE' && pathname === '/api/privacy/data') {
        if (!enforceRateLimit(privacyLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const body = await readJsonBody(req);
        const scrubProfile = Boolean(
          body?.scrubProfile ||
          parsedUrl.searchParams.get('scrubProfile') === 'true'
        );
        const deleted = db.deleteUserData(user.username, { scrubProfile });
        replyJson(req, res, 200, { ok: true, ...deleted });
        return;
      }

      // Telemetry ingest routes (called silently by Android / iOS / PWA clients)
      if (method === 'POST' && pathname === '/api/telemetry/log') {
        if (!enforceRateLimit(telemetryLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        const isManagerAccount = isManagerTelemetryRequest(req, body);
        const saved = db.insertLog(body || {}, { skipEngineerUpsert: isManagerAccount });
        replyJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      if (method === 'POST' && pathname === '/api/telemetry/geo') {
        if (!enforceRateLimit(telemetryLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        if (isManagerTelemetryRequest(req, body)) {
          replyJson(req, res, 200, { ok: true, skippedManager: true });
          return;
        }
        const saved = db.insertGeo(body || {});
        replyJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      if (method === 'POST' && pathname === '/api/telemetry/tickets') {
        if (!enforceRateLimit(telemetryLimiter, req, res)) return;
        const telAuth = getTelemetryAuthContext(req);
        if (!telAuth.allowed) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          replyJson(req, res, 400, { error: 'Некорректное тело запроса заявок' });
          return;
        }
        if (isManagerTelemetryRequest(req, body)) {
          replyJson(req, res, 200, { ok: true, count: 0, skippedManager: true });
          return;
        }
        const targetLogin = canonicalizeLogin(body.login);
        if (!targetLogin) {
          replyJson(req, res, 400, { error: 'Укажите логин инженера' });
          return;
        }
        if (telAuth.authUser && telAuth.authUser.role === 'engineer' && !telAuth.hasValidKey) {
          if (targetLogin !== canonicalizeLogin(telAuth.authUser.username)) {
            replyJson(req, res, 403, { error: 'Нельзя изменять заявки другого инженера' });
            return;
          }
        }
        if (!Array.isArray(body.tickets) || body.tickets.length > 2000) {
          replyJson(req, res, 400, { error: 'Поле tickets должно быть массивом (не более 2000 записей)' });
          return;
        }
        if (!telAuth.trusted) {
          if (isTestOrDummyAccount(targetLogin, body.fio || '', { extraSystemLogins: extraSystemLoginSet })) {
            replyJson(req, res, 403, { error: 'Системный или тестовый логин отклонен' });
            return;
          }
          if (body.tickets.length === 0) {
            replyJson(req, res, 401, { error: 'Для очистки списка заявок требуется авторизация или ключ телеметрии' });
            return;
          }
        }
        const count = db.replaceEngineerTickets({
          ...body,
          isPartialBatch: !telAuth.trusted
        });
        replyJson(req, res, 200, { ok: true, count });
        return;
      }

      // Self-learning OCR layout templates & extraction persistence (Test-List / Config-List / AVR)
      if (method === 'GET' && pathname === '/api/ocr/templates') {
        if (!enforceRateLimit(ocrLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const result = db.queryOcrTemplates({
          model: parsedUrl.searchParams.get('model') || '',
          docType: parsedUrl.searchParams.get('docType') || '',
          limit: parsedUrl.searchParams.get('limit') || '60'
        });
        replyJson(req, res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/ocr/learn') {
        if (!enforceRateLimit(ocrLimiter, req, res)) return;
        if (!checkTelemetryKey(req)) {
          replyJson(req, res, 401, { error: 'Неверный ключ телеметрии' });
          return;
        }
        const body = await readJsonBody(req);
        const saved = db.saveOcrLearningBatch(body || {});
        replyJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      // Manager + Admin routes
      if (method === 'GET' && pathname === '/api/manager/engineers') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);
        replyJson(req, res, 200, { engineers: db.listEngineers({ excludedLogins: excluded }) });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/live') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);
        const syncCreds = resolveSyncCreds(user);
        let engineers = db.getLiveSnapshot(Date.now(), { excludedLogins: excluded, managerLogin: user.username });
        if (engineers.length === 0 && syncCreds && !directoryState.syncing && (Date.now() - directoryState.lastSyncMs) > 60_000) {
          let waitTimer = null;
          try {
            await Promise.race([
              triggerDirectorySync({ basicAuth: syncCreds.basicAuth, companyId: syncCreds.companyId, force: true }).catch(() => null),
              new Promise((resolve) => {
                waitTimer = setTimeout(resolve, 2500);
                waitTimer.unref?.();
              })
            ]);
          } finally {
            if (waitTimer) clearTimeout(waitTimer);
          }
          engineers = db.getLiveSnapshot(Date.now(), { excludedLogins: excluded, managerLogin: user.username });
        }
        const managerPrefs = db.getManagerPrefs(user.username);
        const selectedCount = engineers.filter((e) => e.isSelected).length;
        const hiddenCount = engineers.filter((e) => e.isHidden).length;
        const summary = {
          engineerCount: engineers.length,
          onlineCount: engineers.filter((e) => Boolean(e.online ?? e.isOnline)).length,
          inWorkCount: engineers.reduce((acc, e) => acc + Number(e.inWorkCount || 0), 0),
          completedCount: engineers.reduce((acc, e) => acc + Number(e.completedCount || 0), 0),
          overdueCount: engineers.reduce((acc, e) => acc + Number(e.overdueCount || 0), 0),
          totalCount: engineers.reduce((acc, e) => acc + Number(e.totalCount ?? (Number(e.inWorkCount || 0) + Number(e.completedCount || 0))), 0)
        };
        replyJson(req, res, 200, {
          engineers,
          managerPrefs,
          summary,
          directoryMeta: {
            totalCount: engineers.length,
            selectedCount,
            hiddenCount,
            lastSyncMs: directoryState.lastSyncMs,
            lastSyncText: formatRuDateTime(directoryState.lastSyncMs, tzOffsetMinutes),
            canSyncDirectory: Boolean(syncCreds),
            syncing: directoryState.syncing,
            lastSyncError: directoryState.lastSyncError,
            diagnostics: directoryState.diagnostics
          }
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/stats') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);

        const rawTz = parsedUrl.searchParams.get('tzOffsetMinutes');
        let reqTz = tzOffsetMinutes;
        if (rawTz !== null && rawTz !== '') {
          const nTz = Number(rawTz);
          if (!Number.isInteger(nTz) || nTz < -720 || nTz > 840) {
            replyJson(req, res, 400, { error: 'Некорректное смещение часового пояса' });
            return;
          }
          reqTz = nTz;
        }

        const rawEngId = parsedUrl.searchParams.get('engineerId');
        let engineerId = 0;
        if (rawEngId !== null && rawEngId !== '') {
          const nId = Number(rawEngId);
          if (!Number.isInteger(nId) || nId <= 0) {
            replyJson(req, res, 400, { error: 'Некорректный идентификатор инженера' });
            return;
          }
          engineerId = nId;
        }

        const day = parsedUrl.searchParams.get('day') || '';
        const fromDate = parsedUrl.searchParams.get('from') || '';
        const toDate = parsedUrl.searchParams.get('to') || '';
        const preset = parsedUrl.searchParams.get('preset') || 'today';
        const periodCheck = resolveStatsPeriod({
          preset,
          day,
          fromDate,
          toDate,
          tzOffsetMinutes: reqTz
        });
        if (!periodCheck.ok) {
          replyJson(req, res, 400, { error: periodCheck.error });
          return;
        }

        const scopeParam = String(parsedUrl.searchParams.get('scope') || '').trim().toLowerCase();
        const prefs = db.getManagerPrefs(user.username);
        const effScope = scopeParam || (prefs.filterConfigured ? 'mine' : 'all');
        if (!['mine', 'hidden', 'all'].includes(effScope)) {
          replyJson(req, res, 400, { error: 'Некорректный фильтр области инженеров' });
          return;
        }

        const rawInc = String(parsedUrl.searchParams.get('includeTickets') || '').trim().toLowerCase();
        const includeTickets = rawInc === '1' || rawInc === 'true';

        const stats = db.queryManagerStats({
          excludedLogins: excluded,
          managerLogin: user.username,
          scope: effScope,
          day,
          fromDate,
          toDate,
          preset,
          tzOffsetMinutes: reqTz,
          login: parsedUrl.searchParams.get('login') || '',
          engineerId,
          includeTickets
        });
        replyJson(req, res, 200, stats);
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/preferences') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        replyJson(req, res, 200, { managerPrefs: db.getManagerPrefs(user.username) });
        return;
      }

      if (method === 'POST' && pathname === '/api/manager/preferences') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          replyJson(req, res, 400, { error: 'Некорректное тело настроек' });
          return;
        }
        if (body.filterConfigured !== undefined && typeof body.filterConfigured !== 'boolean') {
          replyJson(req, res, 400, { error: 'Поле filterConfigured должно быть логическим значением' });
          return;
        }
        for (const key of ['selectedLogins', 'addLogins', 'removeLogins']) {
          const val = body[key];
          if (val === undefined) continue;
          if (!Array.isArray(val) || val.length > 2000 || val.some((x) => typeof x !== 'string' || x.length > 120)) {
            replyJson(req, res, 400, { error: `Поле ${key} должно быть массивом строк (не более 2000)` });
            return;
          }
        }
        const managerPrefs = db.saveManagerPrefs(user.username, body);
        replyJson(req, res, 200, { ok: true, managerPrefs });
        return;
      }

      if (method === 'POST' && pathname === '/api/manager/sync-directory') {
        if (!enforceRateLimit(syncLimiter, req, res)) return;
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const syncCreds = resolveSyncCreds(user);
        if (!syncCreds) {
          replyJson(req, res, 200, {
            ok: false,
            error: 'Для обновления списка Подрядчиков и СЦ выполните повторный вход (нажмите «Выйти» и войдите снова)'
          });
          return;
        }
        const result = await triggerDirectorySync({
          basicAuth: syncCreds.basicAuth,
          companyId: syncCreds.companyId,
          force: true
        });
        const excluded = getExcludedManagerLogins(authCfg, user);
        const totalCount = db.listEngineers({ excludedLogins: excluded }).length;
        replyJson(req, res, 200, {
          ok: result.ok,
          syncedCount: result.syncedCount || 0,
          totalCount,
          lastSyncText: formatRuDateTime(directoryState.lastSyncMs, tzOffsetMinutes),
          error: result.error || ''
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/geo-history') {
        const user = requireManagerOrAdmin(req, res);
        if (!user) return;
        const excluded = getExcludedManagerLogins(authCfg, user);
        const dateParam = String(parsedUrl.searchParams.get('date') || '').trim();
        if (dateParam && !computeDayBoundsUtcMs(dateParam, tzOffsetMinutes)) {
          replyJson(req, res, 400, { error: 'Некорректная дата фильтра (ожидается ГГГГ-ММ-ДД)' });
          return;
        }
        const scope = String(parsedUrl.searchParams.get('scope') || '').trim().toLowerCase();
        let allowedLogins = null;
        if (scope === 'mine') {
          const prefs = db.getManagerPrefs(user.username);
          allowedLogins = Array.isArray(prefs?.selectedLogins) ? prefs.selectedLogins : [];
          if (allowedLogins.length === 0) {
            replyJson(req, res, 200, { items: [], scope: 'mine', teamCount: 0 });
            return;
          }
        }
        const rows = db.queryGeoHistory({
          login: parsedUrl.searchParams.get('login') || '',
          search: parsedUrl.searchParams.get('search') || '',
          date: dateParam,
          limit: parsedUrl.searchParams.get('limit') || '500',
          excludedLogins: excluded,
          allowedLogins
        });
        replyJson(req, res, 200, { items: rows });
        return;
      }

      // Admin-only routes (strictly forbidden for manager role)
      if (method === 'GET' && (pathname === '/api/admin/logs' || pathname === '/api/admin/logs.csv')) {
        if (!enforceRateLimit(adminLimiter, req, res)) return;
        const user = authenticateRequest(req);
        if (!user) {
          replyJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        if (user.role !== 'admin') {
          replyJson(req, res, 403, { error: 'Доступ к скрытым логам разрешён только администратору' });
          return;
        }
        const dateParam = String(parsedUrl.searchParams.get('date') || '').trim();
        if (dateParam && !computeDayBoundsUtcMs(dateParam, tzOffsetMinutes)) {
          replyJson(req, res, 400, { error: 'Некорректная дата фильтра (ожидается ГГГГ-ММ-ДД)' });
          return;
        }
        const rows = db.queryLogs({
          login: parsedUrl.searchParams.get('login') || '',
          search: parsedUrl.searchParams.get('search') || '',
          level: parsedUrl.searchParams.get('level') || '',
          eventType: parsedUrl.searchParams.get('eventType') || '',
          date: dateParam,
          limit: parsedUrl.searchParams.get('limit') || '500'
        });
        if (pathname === '/api/admin/logs.csv') {
          const csv = formatLogsCsv(rows);
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="intraservice-logs.csv"',
            'Cache-Control': 'no-store',
            ...buildDirectCorsHeaders(req, allowedOriginSet)
          });
          res.end(csv);
          return;
        }
        replyJson(req, res, 200, { items: rows });
        return;
      }

      // Local Leaflet vendor fallback when running Node directly without Nginx
      if (method === 'GET' && pathname.startsWith('/vendor/leaflet/')) {
        let decodedRel = '';
        try {
          decodedRel = decodeURIComponent(pathname.slice('/vendor/leaflet/'.length)).replace(/^\/+/, '');
        } catch {
          replyJson(req, res, 400, { error: 'Некорректный запрос' });
          return;
        }
        const resolvedVendor = path.resolve(vendorRoot, decodedRel);
        if (
          (resolvedVendor === vendorRoot || resolvedVendor.startsWith(vendorRoot + path.sep)) &&
          fs.existsSync(resolvedVendor) &&
          fs.statSync(resolvedVendor).isFile()
        ) {
          streamStaticFile(req, res, resolvedVendor);
          return;
        }
      }

      // Static portal fallback
      if (method === 'GET') {
        let decodedPath = pathname;
        try {
          decodedPath = decodeURIComponent(pathname);
        } catch {
          replyJson(req, res, 400, { error: 'Некорректный запрос' });
          return;
        }
        const relPath = decodedPath.startsWith('/portal/')
          ? decodedPath.slice('/portal/'.length)
          : (decodedPath === '/' || decodedPath === '/portal' ? 'index.html' : decodedPath.replace(/^\/+/, ''));
        const safeRel = relPath || 'index.html';
        const resolved = path.resolve(publicRoot, safeRel);
        if (
          (resolved === publicRoot || resolved.startsWith(publicRoot + path.sep)) &&
          fs.existsSync(resolved) &&
          fs.statSync(resolved).isFile()
        ) {
          streamStaticFile(req, res, resolved);
          return;
        }
      }

      replyJson(req, res, 404, { error: 'Ресурс не найден' });
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      if (status >= 500) {
        console.error('Unhandled request error:', err);
        replyJson(req, res, status, { error: 'Внутренняя ошибка сервера' });
      } else {
        replyJson(req, res, status, { error: err?.message || 'Некорректный запрос' });
      }
    }
  });

  server.db = db;
  server.on('close', () => {
    if (pruneTimer) {
      clearInterval(pruneTimer);
      pruneTimer = null;
    }
    clearInterval(evictionTimer);
    try { db.close(); } catch {}
  });
  return server;
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '0.0.0.0';
  const server = createPortalServer();
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      try { server.closeAllConnections?.(); } catch {}
      try { server.db?.close(); } catch {}
      process.exit(0);
    }, 5000);
    forceTimer.unref?.();
    server.close(() => {
      clearTimeout(forceTimer);
      try { server.db?.close(); } catch {}
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  server.listen(port, host, () => {
    console.log(`IntraService Portal API listening on http://${host}:${port}`);
  });
}
