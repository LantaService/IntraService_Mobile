import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

export const SESSION_COOKIE_NAME = 'intra_portal_sid';
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const MOBILE_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function timingSafeStrEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseScryptParts(storedPassword) {
  const parts = String(storedPassword || '').split('$');
  if (parts.length !== 3) return null;
  const [, salt, expectedHex] = parts;
  if (!expectedHex || expectedHex.length === 0 || expectedHex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(expectedHex)) {
    return null;
  }
  return { salt, expectedHex, keyLen: expectedHex.length / 2 };
}

export async function verifyPasswordAsync(plainInput, storedPassword) {
  const input = String(plainInput || '');
  const expected = String(storedPassword || '');
  if (!input || !expected) return false;
  if (expected.startsWith('scrypt$')) {
    const parsed = parseScryptParts(expected);
    if (!parsed) return false;
    const derived = await new Promise((resolve, reject) => {
      crypto.scrypt(input, parsed.salt, parsed.keyLen, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    return timingSafeStrEqual(derived.toString('hex'), parsed.expectedHex);
  }
  return timingSafeStrEqual(input, expected);
}

function parseLoginList(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  }
  return String(raw || '')
    .split(/[,;\s]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

export function buildAuthConfig(overrides = {}) {
  const secret = String(overrides.sessionSecret || process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
  const adminUsername = String(overrides.adminUsername || process.env.ADMIN_USERNAME || 'admin').trim();
  const adminPassword = String(overrides.adminPassword || process.env.ADMIN_PASSWORD || '').trim();
  const adminDisplayName = String(overrides.adminDisplayName || process.env.ADMIN_DISPLAY_NAME || 'Администратор').trim();
  const adminIntraLogins = parseLoginList(overrides.adminIntraLogins ?? process.env.ADMIN_INTRA_LOGINS ?? '');
  const intraUpstreamUrl = String(overrides.intraUpstreamUrl || process.env.INTRA_UPSTREAM_URL || 'https://intra.lantaservice.com')
    .trim()
    .replace(/\/+$/, '');

  let managers = Array.isArray(overrides.managers) ? overrides.managers : null;
  if (!managers) {
    const rawJson = String(process.env.MANAGERS_JSON || '').trim();
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (Array.isArray(parsed)) managers = parsed;
      } catch {
        managers = [];
      }
    } else {
      managers = [];
    }
  }
  return {
    secret,
    adminUsername,
    adminPassword,
    adminDisplayName,
    adminIntraLogins,
    intraUpstreamUrl,
    managers,
    discoveredManagers: []
  };
}

export function canonicalizeLogin(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes('\\')) s = s.split('\\').pop() || s;
  if (s.includes('@')) s = s.split('@')[0] || s;
  return s.trim().toLowerCase();
}

function normalizeExclusionName(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[.,;:!?()[\]"'«»/\\|_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isExcludedEngineerIdentity(identity = {}, extraCfg = null) {
  if (!identity || typeof identity !== 'object') return false;
  const rawLogin = String(identity.login ?? identity.username ?? '').trim();
  const rawEmail = String(identity.email ?? '').trim();
  const rawFio = String(identity.fio ?? identity.name ?? identity.displayName ?? '').trim();

  const canonLogin = canonicalizeLogin(rawLogin);
  const canonEmail = canonicalizeLogin(rawEmail);
  const lowerLogin = rawLogin.toLowerCase();
  const lowerEmail = rawEmail.toLowerCase();

  if (
    canonLogin.includes('stasyuk') ||
    canonEmail.includes('stasyuk') ||
    lowerLogin.includes('stasyuk') ||
    lowerEmail.includes('stasyuk')
  ) {
    return true;
  }

  const normFio = normalizeExclusionName(rawFio);
  if (normFio) {
    const tokens = normFio.split(' ').filter(Boolean);
    const hasStasyuk = tokens.some((t) => t === 'стасюк' || t.startsWith('стасюк'));
    const hasPavel = tokens.some((t) => t === 'павел' || t.startsWith('павл') || t === 'п');
    if (hasStasyuk && hasPavel) {
      return true;
    }
  }

  const envLogins = parseLoginList(extraCfg?.excludedEngineerLogins ?? process.env.EXCLUDED_ENGINEER_LOGINS ?? '');
  if (envLogins.length > 0) {
    const loginSet = new Set(envLogins.map((x) => canonicalizeLogin(x)).filter(Boolean));
    if ((canonLogin && loginSet.has(canonLogin)) || (canonEmail && loginSet.has(canonEmail))) {
      return true;
    }
  }

  const rawEnvNames = extraCfg?.excludedEngineerNames ?? process.env.EXCLUDED_ENGINEER_NAMES ?? '';
  const namePatterns = (Array.isArray(rawEnvNames) ? rawEnvNames : String(rawEnvNames).split(','))
    .map((x) => normalizeExclusionName(x))
    .filter(Boolean);
  if (normFio && namePatterns.length > 0) {
    const fioTokenSet = new Set(normFio.split(' ').filter(Boolean));
    for (const pat of namePatterns) {
      if (normFio === pat) return true;
      const patTokens = pat.split(' ').filter(Boolean);
      if (patTokens.length >= 2 && patTokens.every((t) => fioTokenSet.has(t))) {
        return true;
      }
    }
  }

  return false;
}

export function getExcludedManagerLogins(authCfg, currentUser = null) {
  const excluded = new Set();
  const add = (val) => {
    const c = canonicalizeLogin(val);
    if (c) excluded.add(c);
  };
  add(authCfg?.adminUsername);
  for (const a of authCfg?.adminIntraLogins || []) add(a);
  for (const m of [...(authCfg?.managers || []), ...(authCfg?.discoveredManagers || [])]) {
    if (!m) continue;
    add(m.username);
    add(m.intraLogin);
    if (Array.isArray(m.aliases)) {
      for (const al of m.aliases) add(al);
    }
  }
  if (currentUser) {
    add(currentUser.username);
    add(currentUser.login);
  }
  return excluded;
}

function normalizeLoginCandidates(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return [];
  const list = [];
  const pushUnique = (val) => {
    const v = String(val || '').trim();
    if (!v) return;
    if (!list.some((x) => x.toLowerCase() === v.toLowerCase())) {
      list.push(v);
    }
  };
  if (clean.includes('@')) {
    pushUnique(clean.split('@')[0]);
  }
  if (clean.includes('\\')) {
    pushUnique(clean.split('\\').pop());
  }
  pushUnique(clean);
  return list;
}

export function findConfiguredRoleEntry(login, authCfg) {
  const clean = String(login || '').trim();
  const candidates = normalizeLoginCandidates(clean).map((x) => x.toLowerCase());
  if (!candidates.length) return null;

  const adminLower = String(authCfg.adminUsername || '').trim().toLowerCase();
  const adminIntraSet = new Set(
    (authCfg.adminIntraLogins || []).flatMap((x) => normalizeLoginCandidates(x).map((c) => c.toLowerCase()))
  );
  if (candidates.includes(adminLower) || candidates.some((c) => adminIntraSet.has(c))) {
    return {
      username: candidates[0] || clean,
      displayName: authCfg.adminDisplayName || 'Администратор',
      role: 'admin',
      hasLocalPassword: Boolean(authCfg.adminPassword) && candidates.includes(adminLower),
      canSwitchToEngineer: true
    };
  }

  for (const m of [...(authCfg.managers || []), ...(authCfg.discoveredManagers || [])]) {
    if (!m) continue;
    const uname = String(m.username || '').trim();
    const intraLogin = String(m.intraLogin || '').trim();
    const aliases = Array.isArray(m.aliases) ? m.aliases : [];
    const entryKeys = [
      ...normalizeLoginCandidates(uname),
      ...normalizeLoginCandidates(intraLogin),
      ...aliases.flatMap((al) => normalizeLoginCandidates(al))
    ].map((x) => x.toLowerCase());
    if (entryKeys.length && candidates.some((c) => entryKeys.includes(c))) {
      const matchedCandidate = candidates.find((c) => entryKeys.includes(c)) || uname || intraLogin;
      return {
        username: matchedCandidate || uname || intraLogin,
        displayName: String(m.displayName || uname || intraLogin).trim(),
        role: 'manager',
        hasLocalPassword: Boolean(m.password),
        canSwitchToEngineer: true
      };
    }
  }
  return null;
}

export async function authenticatePortalUser(username, password, authCfg) {
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');
  if (!cleanUser || !cleanPass) return null;

  if (authCfg.adminPassword && timingSafeStrEqual(cleanUser.toLowerCase(), authCfg.adminUsername.toLowerCase())) {
    if (await verifyPasswordAsync(cleanPass, authCfg.adminPassword)) {
      return {
        username: authCfg.adminUsername,
        displayName: authCfg.adminDisplayName || 'Администратор',
        role: 'admin',
        canSwitchToEngineer: true,
        hasIntraSession: false
      };
    }
    return null;
  }

  for (const m of authCfg.managers || []) {
    if (!m || !m.password) continue;
    const candidates = [m.username, m.intraLogin, ...(Array.isArray(m.aliases) ? m.aliases : [])]
      .map((x) => String(x || '').trim())
      .filter(Boolean);
    const matched = candidates.some((c) => timingSafeStrEqual(cleanUser.toLowerCase(), c.toLowerCase()));
    if (matched) {
      if (await verifyPasswordAsync(cleanPass, m.password)) {
        const canonical = String(m.username || m.intraLogin || cleanUser).trim();
        return {
          username: canonical,
          displayName: String(m.displayName || canonical).trim(),
          role: 'manager',
          canSwitchToEngineer: true,
          hasIntraSession: false
        };
      }
      return null;
    }
  }
  return null;
}

function verifySingleIntraCandidate(candidateLogin, cleanPass, base) {
  const basic = Buffer.from(`${candidateLogin}:${cleanPass}`, 'utf8').toString('base64');
  const targetUrl = new URL(`${base}/api/user?getcurrentuserinfo=true`);
  const isHttps = targetUrl.protocol === 'https:';
  const transport = isHttps ? https : http;

  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const reqOpts = {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: `${targetUrl.pathname}${targetUrl.search}`,
      method: 'GET',
      headers: {
        Authorization: `Basic ${basic}`,
        Accept: 'application/json',
        Connection: 'close'
      },
      timeout: 6000
    };
    if (isHttps) {
      reqOpts.minVersion = 'TLSv1.2';
      reqOpts.maxVersion = 'TLSv1.2';
      reqOpts.ciphers = 'HIGH:!aNULL:!MD5';
      reqOpts.servername = targetUrl.hostname;
    }

    const req = transport.request(reqOpts, (res) => {
      const status = Number(res.statusCode || 0);
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (status === 401 || status === 403) {
          done({ ok: false, status, error: 'Неверный логин или пароль IntraService' });
          return;
        }
        if (status < 200 || status >= 300) {
          done({ ok: false, status: status || 502, error: `HTTP ${status || 502}` });
          return;
        }
        const rawText = Buffer.concat(chunks).toString('utf8');
        let data = {};
        try {
          data = JSON.parse(rawText);
        } catch {
          data = {};
        }
        const userObj = (Array.isArray(data?.Users) && data.Users[0]) || data?.User || data || {};
        const displayName = String(userObj.Name || userObj.FullName || userObj.DisplayName || '').trim();
        const resolvedLogin = String(userObj.Login || userObj.Email || candidateLogin).trim();
        const userId = Number(userObj.Id || 0) || 0;
        const companyId = Number(userObj.CompanyId ?? userObj.companyId ?? userObj.OrganizationId ?? 0) || 0;
        done({
          ok: true,
          status: 200,
          userId,
          companyId,
          basicAuth: basic,
          login: resolvedLogin || candidateLogin,
          displayName: displayName || resolvedLogin || candidateLogin
        });
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('TIMEOUT'));
    });
    req.on('error', (err) => {
      done({ ok: false, status: 502, error: err?.message || 'NETWORK_ERROR' });
    });
    req.end();
  });
}

export async function verifyIntraServiceCredentials(login, password, upstreamUrl = 'https://intra.lantaservice.com') {
  const cleanLogin = String(login || '').trim();
  const cleanPass = String(password || '');
  if (!cleanLogin || !cleanPass) {
    return { ok: false, status: 400, error: 'Не указаны логин или пароль' };
  }
  const base = String(upstreamUrl || 'https://intra.lantaservice.com').trim().replace(/\/+$/, '');
  const candidates = normalizeLoginCandidates(cleanLogin);
  let lastResult = { ok: false, status: 401, error: 'Неверный логин или пароль IntraService' };
  for (const cand of candidates) {
    const res = await verifySingleIntraCandidate(cand, cleanPass, base);
    if (res.ok) return res;
    lastResult = res;
    if (res.status !== 401 && res.status !== 403) break;
  }
  return lastResult;
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token || ''), 'utf8').digest('hex');
}

export function signSessionCookie(user, secret, ttlMs = SESSION_TTL_MS) {
  const payloadObj = {
    u: user.username,
    d: user.displayName,
    r: user.role,
    i: Boolean(user.hasIntraSession),
    c: user.role === 'admin' || user.role === 'manager',
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + ttlMs
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionCookie(token, secret, revokedTokens = null) {
  const raw = String(token || '').trim();
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  if (revokedTokens && revokedTokens instanceof Map) {
    const tokenHash = hashSessionToken(raw);
    const revokedExp = revokedTokens.get(tokenHash);
    if (revokedExp && revokedExp > Date.now()) return null;
  }
  const payloadB64 = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  if (!timingSafeStrEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.u || !parsed.r || Number(parsed.exp) < Date.now()) return null;
    return {
      username: parsed.u,
      displayName: parsed.d || parsed.u,
      role: parsed.r,
      hasIntraSession: Boolean(parsed.i),
      canSwitchToEngineer: parsed.r === 'admin' || parsed.r === 'manager',
      exp: Number(parsed.exp)
    };
  } catch {
    return null;
  }
}

export const verifySessionToken = verifySessionCookie;

export function extractBearerToken(headerValue) {
  const raw = String(headerValue || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  return raw.slice(7).trim();
}

export function parseCookies(headerValue) {
  const out = {};
  for (const part of String(headerValue || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}
