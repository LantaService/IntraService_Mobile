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
  parseCookies,
  signSessionCookie,
  verifyIntraServiceCredentials,
  verifySessionCookie
} from './auth.js';
import { PortalDb, formatLogsCsv, formatRuDateTime } from './db.js';
import { syncIntraServiceDirectory } from './intraSync.js';

const MAX_BODY_BYTES = 64 * 1024;
const SERVER_API_VERSION = '2.13.3';
const DIRECTORY_SCHEMA_VERSION = 'contractors-sc-v1';
const TEST_DUMMY_LOGINS = ['podrt', 'testsc'];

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

function buildDirectCorsHeaders(req) {
  const origin = String(req.headers.origin || '').trim();
  const behindNginx = String(req.headers['x-forwarded-by'] || '').toLowerCase() === 'nginx';
  if (!origin || behindNginx) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Telemetry-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function sendJson(req, res, status, obj, extraHeaders = {}) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildDirectCorsHeaders(req),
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
      const err = new Error('Payload too large');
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
    const err = new Error('Invalid JSON');
    err.statusCode = 400;
    throw err;
  }
}

export function createPortalServer(options = {}) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const defaultPublicDir = path.resolve(__dirname, '..', 'public');
  const publicDir = options.publicDir || defaultPublicDir;
  const dbPath = options.dbPath || process.env.DB_PATH || ':memory:';
  const tzOffsetMinutes = Number(options.tzOffsetMinutes ?? process.env.TZ_OFFSET_MINUTES ?? 180);
  const telemetryKey = String(options.telemetryKey ?? process.env.TELEMETRY_KEY ?? '').trim();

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
  db.removeEngineersByLogins([...baseExcludedLogins, ...TEST_DUMMY_LOGINS]);

  // One-time cleanup of unfiltered pre-2.12.1 directory rows (office staff / service accounts)
  if (db.getMeta('directory_schema_version') !== DIRECTORY_SCHEMA_VERSION) {
    const purged = db.purgeDirectoryOnlyEngineers();
    db.setMeta('directory_schema_version', DIRECTORY_SCHEMA_VERSION);
    if (purged > 0) {
      console.log(`Directory schema upgraded to ${DIRECTORY_SCHEMA_VERSION}: purged ${purged} unfiltered rows`);
    }
  }

  // In-memory-only IntraService Basic Auth cache per active manager session (never written to disk/DB)
  const intraSessionCreds = new Map();
  const envSyncUser = String(options.intraSyncUser ?? process.env.INTRA_SYNC_USERNAME ?? '').trim();
  const envSyncPass = String(options.intraSyncPassword ?? process.env.INTRA_SYNC_PASSWORD ?? '').trim();
  const envSyncBasicAuth = envSyncUser && envSyncPass
    ? Buffer.from(`${envSyncUser}:${envSyncPass}`, 'utf8').toString('base64')
    : '';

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
      if (own && own.expiresMs > now) return own;
    }
    for (const [k, v] of intraSessionCreds.entries()) {
      if (v.expiresMs <= now) {
        intraSessionCreds.delete(k);
        continue;
      }
      return v;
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
    activeSyncPromise = (async () => {
      try {
        const excluded = getExcludedManagerLogins(authCfg);
        const res = await syncIntraDirFn({
          basicAuth,
          upstreamUrl: authCfg.intraUpstreamUrl,
          currentCompanyId: companyId,
          excludedLogins: excluded,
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
        if (res && Array.isArray(res.engineers) && res.engineers.length > 0) {
          const upserted = db.upsertDirectoryEngineers(res.engineers, Date.now(), { pruneStale: true });
          db.removeEngineersByLogins([...effectiveExcluded, ...TEST_DUMMY_LOGINS]);
          directoryState.lastSyncedCount = upserted;
        }
        directoryState.lastRawUserCount = Number(res?.rawUserCount || 0);
        directoryState.lastSyncMs = Date.now();
        directoryState.lastSyncError = String(res?.error || '');
        directoryState.diagnostics = res?.diagnostics || null;
        if (res?.diagnostics) {
          console.log(
            `IntraService sync complete: synced=${directoryState.lastSyncedCount} raw=${directoryState.lastRawUserCount} ` +
            `groups=${res.diagnostics.userGroupsTotal}(matched:${res.diagnostics.matchedGroups?.length || 0}) ` +
            `companies=${res.diagnostics.companiesTotal}(matched:${res.diagnostics.matchedCompanies?.length || 0}) ` +
            `depts=${res.diagnostics.departmentsTotal}(matched:${res.diagnostics.matchedDepartments?.length || 0}) ` +
            `bindings=${res.diagnostics.groupBindingsCount}`
          );
        }
        return {
          ok: Boolean(res?.ok),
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
      // Wait up to 9s on initial/fresh directory sync so manager sees Contractors + SC immediately
      await Promise.race([
        syncPromise.catch(() => null),
        new Promise((resolve) => setTimeout(resolve, 9000))
      ]);
    } else {
      syncPromise.catch(() => {});
    }
  }

  function getSessionUser(req) {
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const fromBearer = verifySessionCookie(bearer, authCfg.secret);
      if (fromBearer) return fromBearer;
    }
    const cookies = parseCookies(req.headers.cookie);
    return verifySessionCookie(cookies[SESSION_COOKIE_NAME], authCfg.secret);
  }

  function checkTelemetryKey(req) {
    if (!telemetryKey) return true;
    const provided = String(req.headers['x-telemetry-key'] || '').trim();
    return provided === telemetryKey;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = parsedUrl.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
        res.writeHead(204, buildDirectCorsHeaders(req));
        res.end();
        return;
      }

      if (method === 'GET' && (pathname === '/api/health' || pathname === '/api/app-config')) {
        sendJson(req, res, 200, {
          ok: true,
          portalEnabled: true,
          supportsUnifiedAuth: true,
          version: SERVER_API_VERSION,
          time: new Date().toISOString()
        });
        return;
      }

      // Unified app login endpoint for Android / iOS / PWA
      if (method === 'POST' && pathname === '/api/app-auth') {
        const body = await readJsonBody(req);
        const rawLogin = String(body.login || body.username || '').trim();
        const rawPassword = String(body.password || '');
        if (!rawLogin || !rawPassword) {
          sendJson(req, res, 400, { error: 'Укажите логин и пароль' });
          return;
        }

        // 1. Standalone VPS admin/manager account check
        const standaloneUser = authenticatePortalUser(rawLogin, rawPassword, authCfg);
        if (standaloneUser) {
          const token = signSessionCookie(standaloneUser, authCfg.secret, MOBILE_SESSION_TTL_MS);
          sendJson(req, res, 200, {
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
            sendJson(req, res, 200, {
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
          if (intraRes?.status === 401 || intraRes?.status === 403 || configured.hasLocalPassword) {
            sendJson(req, res, 401, { error: intraRes?.error || 'Неверный логин или пароль' });
            return;
          }
          sendJson(req, res, 502, { error: `Не удалось проверить учётную запись в IntraService: ${intraRes?.error || intraRes?.status || 'ошибка сети'}` });
          return;
        }

        // 3. Regular engineer -> app continues with standard IntraService login + GPS gate
        sendJson(req, res, 200, {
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
        const body = await readJsonBody(req);
        const rawLogin = String(body.username || body.login || '').trim();
        const rawPassword = String(body.password || '');
        let user = authenticatePortalUser(rawLogin, rawPassword, authCfg);
        if (!user) {
          const configured = findConfiguredRoleEntry(rawLogin, authCfg);
          if (configured) {
            const intraRes = await verifyIntra(configured.username || rawLogin, rawPassword);
            if (intraRes?.ok) {
              user = {
                username: intraRes.login || configured.username,
                displayName: intraRes.displayName || configured.displayName,
                role: configured.role,
                canSwitchToEngineer: configured.role === 'admin',
                hasIntraSession: true
              };
              await syncOnLoginIfPossible(user.username, intraRes);
            }
          }
        }
        if (!user) {
          sendJson(req, res, 401, { error: 'Неверный логин или пароль' });
          return;
        }
        const token = signSessionCookie(user, authCfg.secret);
        sendJson(req, res, 200, { user, token }, {
          'Set-Cookie': buildSessionCookieHeader(token, 86400, req)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        sendJson(req, res, 200, { ok: true }, {
          'Set-Cookie': buildSessionCookieHeader('', 0, req)
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        sendJson(req, res, 200, { user });
        return;
      }

      // Telemetry ingest routes (called silently by Android / iOS / PWA clients)
      if (method === 'POST' && pathname === '/api/telemetry/log') {
        if (!checkTelemetryKey(req)) {
          sendJson(req, res, 403, { error: 'Invalid telemetry key' });
          return;
        }
        const body = await readJsonBody(req);
        const excluded = getExcludedManagerLogins(authCfg);
        const isManagerAccount = excluded.has(canonicalizeLogin(body?.login));
        const saved = db.insertLog(body || {}, { skipEngineerUpsert: isManagerAccount });
        sendJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      if (method === 'POST' && pathname === '/api/telemetry/geo') {
        if (!checkTelemetryKey(req)) {
          sendJson(req, res, 403, { error: 'Invalid telemetry key' });
          return;
        }
        const body = await readJsonBody(req);
        const excluded = getExcludedManagerLogins(authCfg);
        if (excluded.has(canonicalizeLogin(body?.login))) {
          sendJson(req, res, 200, { ok: true, skippedManager: true });
          return;
        }
        const saved = db.insertGeo(body || {});
        sendJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      if (method === 'POST' && pathname === '/api/telemetry/tickets') {
        if (!checkTelemetryKey(req)) {
          sendJson(req, res, 403, { error: 'Invalid telemetry key' });
          return;
        }
        const body = await readJsonBody(req);
        const excluded = getExcludedManagerLogins(authCfg);
        if (excluded.has(canonicalizeLogin(body?.login))) {
          sendJson(req, res, 200, { ok: true, count: 0, skippedManager: true });
          return;
        }
        const count = db.replaceEngineerTickets(body || {});
        sendJson(req, res, 200, { ok: true, count });
        return;
      }

      // Self-learning OCR layout templates & extraction persistence (Test-List / Config-List / AVR)
      if (method === 'GET' && pathname === '/api/ocr/templates') {
        if (!checkTelemetryKey(req)) {
          sendJson(req, res, 403, { error: 'Invalid telemetry key' });
          return;
        }
        const result = db.queryOcrTemplates({
          model: parsedUrl.searchParams.get('model') || '',
          docType: parsedUrl.searchParams.get('docType') || '',
          limit: parsedUrl.searchParams.get('limit') || '60'
        });
        sendJson(req, res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/ocr/learn') {
        if (!checkTelemetryKey(req)) {
          sendJson(req, res, 403, { error: 'Invalid telemetry key' });
          return;
        }
        const body = await readJsonBody(req);
        const saved = db.saveOcrLearningBatch(body || {});
        sendJson(req, res, 200, { ok: true, ...saved });
        return;
      }

      // Manager + Admin routes
      if (method === 'GET' && pathname === '/api/manager/engineers') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        sendJson(req, res, 200, { engineers: db.listEngineers({ excludedLogins: excluded }) });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/live') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        const syncCreds = resolveSyncCreds(user);
        let engineers = db.getLiveSnapshot(Date.now(), { excludedLogins: excluded, managerLogin: user.username });
        if (engineers.length === 0 && syncCreds && !directoryState.syncing && (Date.now() - directoryState.lastSyncMs) > 60_000) {
          await Promise.race([
            triggerDirectorySync({ basicAuth: syncCreds.basicAuth, companyId: syncCreds.companyId, force: true }).catch(() => null),
            new Promise((resolve) => setTimeout(resolve, 6000))
          ]);
          engineers = db.getLiveSnapshot(Date.now(), { excludedLogins: excluded, managerLogin: user.username });
        }
        const managerPrefs = db.getManagerPrefs(user.username);
        const selectedCount = engineers.filter((e) => e.isSelected).length;
        const hiddenCount = engineers.filter((e) => e.isHidden).length;
        sendJson(req, res, 200, {
          engineers,
          managerPrefs,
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

      if (method === 'GET' && pathname === '/api/manager/preferences') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        sendJson(req, res, 200, { managerPrefs: db.getManagerPrefs(user.username) });
        return;
      }

      if (method === 'POST' && pathname === '/api/manager/preferences') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const body = await readJsonBody(req);
        const managerPrefs = db.saveManagerPrefs(user.username, body || {});
        sendJson(req, res, 200, { ok: true, managerPrefs });
        return;
      }

      if (method === 'POST' && pathname === '/api/manager/sync-directory') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const syncCreds = resolveSyncCreds(user);
        if (!syncCreds) {
          sendJson(req, res, 200, {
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
        sendJson(req, res, 200, {
          ok: result.ok,
          syncedCount: result.syncedCount || 0,
          totalCount,
          lastSyncText: formatRuDateTime(directoryState.lastSyncMs, tzOffsetMinutes),
          error: result.error || ''
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/manager/geo-history') {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        const excluded = getExcludedManagerLogins(authCfg, user);
        const scope = String(parsedUrl.searchParams.get('scope') || '').trim().toLowerCase();
        let allowedLogins = null;
        if (scope === 'mine') {
          const prefs = db.getManagerPrefs(user.username);
          allowedLogins = Array.isArray(prefs?.selectedLogins) ? prefs.selectedLogins : [];
          if (allowedLogins.length === 0) {
            sendJson(req, res, 200, { items: [], scope: 'mine', teamCount: 0 });
            return;
          }
        }
        const rows = db.queryGeoHistory({
          login: parsedUrl.searchParams.get('login') || '',
          search: parsedUrl.searchParams.get('search') || '',
          date: parsedUrl.searchParams.get('date') || '',
          limit: parsedUrl.searchParams.get('limit') || '500',
          excludedLogins: excluded,
          allowedLogins
        });
        sendJson(req, res, 200, { items: rows });
        return;
      }

      // Admin-only routes (strictly forbidden for manager role)
      if (method === 'GET' && (pathname === '/api/admin/logs' || pathname === '/api/admin/logs.csv')) {
        const user = getSessionUser(req);
        if (!user) {
          sendJson(req, res, 401, { error: 'Требуется авторизация' });
          return;
        }
        if (user.role !== 'admin') {
          sendJson(req, res, 403, { error: 'Доступ к скрытым логам разрешён только администратору' });
          return;
        }
        const rows = db.queryLogs({
          login: parsedUrl.searchParams.get('login') || '',
          search: parsedUrl.searchParams.get('search') || '',
          level: parsedUrl.searchParams.get('level') || '',
          eventType: parsedUrl.searchParams.get('eventType') || '',
          date: parsedUrl.searchParams.get('date') || '',
          limit: parsedUrl.searchParams.get('limit') || '500'
        });
        if (pathname === '/api/admin/logs.csv') {
          const csv = formatLogsCsv(rows);
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="intraservice-logs.csv"',
            'Cache-Control': 'no-store',
            ...buildDirectCorsHeaders(req)
          });
          res.end(csv);
          return;
        }
        sendJson(req, res, 200, { items: rows });
        return;
      }

      // Local Leaflet vendor fallback when running Node directly without Nginx
      if (method === 'GET' && pathname.startsWith('/vendor/leaflet/')) {
        const vendorRoot = path.resolve(__dirname, '..', '..', 'pwa', 'vendor', 'leaflet');
        const safeVendorRel = pathname.slice('/vendor/leaflet/'.length).replace(/^\/+/, '');
        const resolvedVendor = path.resolve(vendorRoot, safeVendorRel);
        if (resolvedVendor.startsWith(vendorRoot) && fs.existsSync(resolvedVendor) && fs.statSync(resolvedVendor).isFile()) {
          const ext = path.extname(resolvedVendor).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' });
          fs.createReadStream(resolvedVendor).pipe(res);
          return;
        }
      }

      // Static portal fallback
      if (method === 'GET') {
        const relPath = pathname.startsWith('/portal/')
          ? pathname.slice('/portal/'.length)
          : (pathname === '/' || pathname === '/portal' ? 'index.html' : pathname.replace(/^\/+/, ''));
        const safeRel = relPath || 'index.html';
        const resolved = path.resolve(publicDir, safeRel);
        if (resolved.startsWith(path.resolve(publicDir)) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          const ext = path.extname(resolved).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' });
          fs.createReadStream(resolved).pipe(res);
          return;
        }
      }

      sendJson(req, res, 404, { error: 'Not found' });
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      sendJson(req, res, status, { error: err?.message || 'Internal server error' });
    }
  });

  server.db = db;
  server.on('close', () => {
    try { db.close(); } catch {}
  });
  return server;
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '0.0.0.0';
  const server = createPortalServer();
  server.listen(port, host, () => {
    console.log(`IntraService Portal API listening on http://${host}:${port}`);
  });
}
