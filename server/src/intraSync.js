import http from 'node:http';
import https from 'node:https';
import { canonicalizeLogin, isExcludedEngineerIdentity } from './auth.js';
import { classifyTicketStatus, formatRuDateIso, parseTimestampMs } from './db.js';

export function parseIntraDateMs(raw, tzOffsetMinutes = 180) {
  return parseTimestampMs(raw, tzOffsetMinutes);
}

const SYSTEM_LOGIN_RE = /^(support|helpdesk|noreply|no-reply|system|robot|bot|monitoring|zabbix|scanner|mailer|service|admin|administrator|postmaster|info|sales|office|test|testsc|testuser|testeng|testadmin|test\d+|demo|.*observer|.*handler|.*notifications)([._-].*)?$/i;
const TEST_FIO_RE = /^(?:test|тест)(?:[\s._-]*(?:sc|сц|user|eng|инж|акк|аккаунт|\d+))?$/i;
const HAS_LETTER_RE = /[а-яёa-z]/i;

const TARGET_CONTRACTOR_RE = /подряд/i;
const TARGET_SC_WORD_RE = /(?:^|[^а-яёa-z0-9])сц(?=$|[^а-яёa-z])/i;
const TARGET_SC_FULL_RE = /сервисн(?:ый|ого|ые|ых|ым|ыми|ом)?\s+центр/i;

const MAX_INTRA_RESPONSE_BYTES = 16 * 1024 * 1024;
const keepAliveHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 8 });
const keepAliveHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 8 });

export function parseExtraSystemLogins(raw = process.env.EXTRA_SYSTEM_LOGINS) {
  if (Array.isArray(raw)) {
    return new Set(raw.map((x) => canonicalizeLogin(x)).filter(Boolean));
  }
  return new Set(
    String(raw || '')
      .split(/[,;\s]+/)
      .map((x) => canonicalizeLogin(x))
      .filter(Boolean)
  );
}

function matchesExtraSystemLogin(cleanLogin, extraSet) {
  if (!cleanLogin || !extraSet || extraSet.size === 0) return false;
  if (extraSet.has(cleanLogin)) return true;
  for (const prefix of extraSet) {
    if (
      cleanLogin.startsWith(`${prefix}.`) ||
      cleanLogin.startsWith(`${prefix}_`) ||
      cleanLogin.startsWith(`${prefix}-`)
    ) {
      return true;
    }
  }
  return false;
}

export function isTestOrDummyAccount(login, fio = '', { extraSystemLogins = null } = {}) {
  const cleanLogin = canonicalizeLogin(login);
  const cleanFio = String(fio || '').trim();
  if (!cleanLogin || cleanLogin.length < 2) return true;
  if (SYSTEM_LOGIN_RE.test(cleanLogin)) return true;
  const extraSet = extraSystemLogins instanceof Set
    ? extraSystemLogins
    : parseExtraSystemLogins(extraSystemLogins ?? process.env.EXTRA_SYSTEM_LOGINS);
  if (matchesExtraSystemLogin(cleanLogin, extraSet)) return true;
  if (cleanFio && !HAS_LETTER_RE.test(cleanFio)) return true;
  if (cleanFio && TEST_FIO_RE.test(cleanFio)) return true;
  return false;
}

function normalizeNameTokens(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^а-яa-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export function discoverManagersFromIntraUsers(rawUsersIterable, configuredManagers = []) {
  const patterns = [];
  for (const m of configuredManagers || []) {
    if (!m) continue;
    const names = [];
    if (Array.isArray(m.matchNames)) names.push(...m.matchNames);
    if (m.displayName) names.push(m.displayName);
    for (const nm of names) {
      const toks = normalizeNameTokens(nm);
      if (toks.length >= 2) {
        patterns.push({
          required: toks.slice(0, 2),
          displayName: String(m.displayName || nm).trim()
        });
      }
    }
  }
  if (!patterns.length) return [];

  const foundByLogin = new Map();
  for (const u of rawUsersIterable || []) {
    if (!u || typeof u !== 'object') continue;
    const isArchived = Boolean(
      u.IsArchive || u.Archive || u.Deleted || u.IsDeleted ||
      u.IsBlocked || u.Blocked || u.Disabled
    );
    if (isArchived) continue;
    const fio = String(
      u.Name ?? u.FullName ?? u.DisplayName ?? u.Fio ??
      [u.LastName, u.FirstName, u.MiddleName].filter(Boolean).join(' ')
    ).trim();
    if (!fio) continue;
    const fioTokens = new Set(normalizeNameTokens(fio));
    if (fioTokens.size < 2) continue;

    const matchedPat = patterns.find((p) => p.required.every((tok) => fioTokens.has(tok)));
    if (!matchedPat) continue;

    const rawLogin = String(u.Login ?? u.login ?? u.UserName ?? u.Email ?? '').trim();
    const email = String(u.Email ?? u.email ?? '').trim();
    const canon = canonicalizeLogin(rawLogin || email);
    if (!canon || canon.length < 2) continue;
    const aliases = [];
    const emailCanon = canonicalizeLogin(email);
    if (emailCanon && emailCanon !== canon) aliases.push(emailCanon);
    foundByLogin.set(canon, {
      username: canon,
      aliases,
      displayName: fio || matchedPat.displayName,
      email,
      intraUserId: Number(u.Id ?? u.id ?? 0) || 0
    });
  }
  return Array.from(foundByLogin.values());
}

export function isTargetEngineerAffiliation(raw) {
  const text = String(raw || '').trim();
  if (!text) return false;
  return TARGET_CONTRACTOR_RE.test(text) || TARGET_SC_WORD_RE.test(text) || TARGET_SC_FULL_RE.test(text);
}

function requestIntraJson(fullUrl, basicAuth, timeoutMs = 15000) {
  const targetUrl = new URL(fullUrl);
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
      agent: isHttps ? keepAliveHttpsAgent : keepAliveHttpAgent,
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json'
      },
      timeout: timeoutMs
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
      let totalBytes = 0;
      let abortedForSize = false;
      res.on('data', (c) => {
        totalBytes += c.length;
        if (totalBytes > MAX_INTRA_RESPONSE_BYTES) {
          abortedForSize = true;
          const err = new Error('RESPONSE_TOO_LARGE');
          res.destroy(err);
          req.destroy(err);
          done({ ok: false, status: 502, data: null, error: 'RESPONSE_TOO_LARGE' });
          return;
        }
        chunks.push(c);
      });
      res.on('error', (err) => {
        done({ ok: false, status: 502, data: null, error: err?.message || 'RESPONSE_ERROR' });
      });
      res.on('end', () => {
        if (abortedForSize || settled) return;
        const raw = Buffer.concat(chunks).toString('utf8');
        if (status < 200 || status >= 300) {
          done({ ok: false, status, data: null, error: `HTTP ${status}` });
          return;
        }
        try {
          done({ ok: true, status, data: JSON.parse(raw), error: null });
        } catch {
          done({ ok: false, status, data: null, error: 'INVALID_JSON' });
        }
      });
    });

    req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
    req.on('error', (err) => done({ ok: false, status: 502, data: null, error: err?.message || 'NETWORK_ERROR' }));
    req.end();
  });
}

function extractArray(data, keys) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  for (const k of keys) {
    if (Array.isArray(data[k])) return data[k];
  }
  return [];
}

function getPageCount(data) {
  const p = data?.Paginator || data?.paginator || {};
  const pc = Number(p.PageCount ?? p.pageCount ?? p.Pages ?? 0);
  if (Number.isFinite(pc) && pc > 0) return pc;
  const total = Number(p.Count ?? p.TotalCount ?? p.count ?? 0);
  const size = Number(p.CountOnPage ?? p.PageSize ?? p.pageSize ?? 0);
  if (total > 0 && size > 0) return Math.ceil(total / size);
  return 1;
}

function getTotalCount(data, fallbackLen = 0) {
  const p = data?.Paginator || data?.paginator || {};
  const total = Number(p.Count ?? p.TotalCount ?? p.count ?? 0);
  if (Number.isFinite(total) && total > 0) return total;
  return fallbackLen;
}

function parseIdsAndNames(raw) {
  const ids = [];
  const names = [];
  const pushVal = (item) => {
    if (item == null) return;
    if (typeof item === 'number' && Number.isFinite(item) && item > 0) {
      ids.push(item);
    } else if (typeof item === 'string') {
      const trimmed = item.trim();
      if (!trimmed) return;
      if (/^\d+(?:[,;\s]+\d+)*$/.test(trimmed)) {
        for (const part of trimmed.split(/[,;\s]+/)) {
          const n = Number(part.trim());
          if (n > 0) ids.push(n);
        }
      } else {
        names.push(trimmed);
      }
    } else if (typeof item === 'object') {
      const id = Number(item.Id ?? item.id ?? item.UserId ?? item.UserGroupId ?? item.GroupId ?? 0) || 0;
      if (id > 0) ids.push(id);
      const name = String(item.Name ?? item.name ?? item.Title ?? item.DisplayName ?? '').trim();
      if (name) names.push(name);
    }
  };

  if (Array.isArray(raw)) {
    for (const item of raw) pushVal(item);
  } else {
    pushVal(raw);
  }
  return {
    ids: Array.from(new Set(ids)),
    names: Array.from(new Set(names))
  };
}

function getHierarchyNames(entityMap, startId) {
  const result = [];
  const seen = new Set();
  let curId = Number(startId || 0) || 0;
  let depth = 0;
  while (curId > 0 && !seen.has(curId) && depth < 10) {
    seen.add(curId);
    const node = entityMap.get(curId);
    if (!node) break;
    if (node.name) result.push(node.name);
    curId = Number(node.parentId || 0) || 0;
    depth += 1;
  }
  return result;
}

async function fetchPagedCollection(base, path, keys, basicAuth, requestFn, { pageSize = 500, maxPages = 10, timeoutMs = 12000 } = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const firstRes = await requestFn(`${base}/${path}${sep}pagesize=${pageSize}&page=1`, basicAuth, timeoutMs);
  if (!firstRes.ok || !firstRes.data) return { ok: false, partialFailure: false, firstFailed: true, items: [], total: 0, firstData: null };
  const firstBatch = extractArray(firstRes.data, keys);
  const items = [...firstBatch];
  const totalPages = Math.min(maxPages, getPageCount(firstRes.data));
  let partialFailure = false;
  if (totalPages > 1) {
    const pages = [];
    for (let page = 2; page <= totalPages; page++) pages.push(page);
    const pageResults = new Map();
    await runPool(pages, 3, async (page) => {
      const pRes = await requestFn(`${base}/${path}${sep}pagesize=${pageSize}&page=${page}`, basicAuth, timeoutMs);
      if (!pRes.ok || !pRes.data) {
        partialFailure = true;
        return;
      }
      pageResults.set(page, extractArray(pRes.data, keys));
    });
    for (const page of pages) {
      if (!pageResults.has(page)) {
        partialFailure = true;
        break;
      }
      const batch = pageResults.get(page);
      if (!batch || batch.length === 0) break;
      items.push(...batch);
      if (batch.length < pageSize) break;
    }
  }
  return {
    ok: !partialFailure,
    partialFailure,
    items,
    total: getTotalCount(firstRes.data, items.length),
    firstData: firstRes.data
  };
}

async function runPool(items, concurrency, worker) {
  const list = Array.from(items || []);
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, Math.max(1, list.length)) }, async () => {
    while (idx < list.length) {
      const cur = list[idx++];
      await worker(cur);
    }
  });
  await Promise.all(runners);
}

function normalizeNode(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.Id ?? raw.id ?? 0) || 0;
  const name = String(raw.Name ?? raw.name ?? raw.Title ?? raw.FullName ?? '').trim();
  const parentId = Number(raw.ParentId ?? raw.parentId ?? raw.ParentCompanyId ?? raw.ParentGroupId ?? 0) || 0;
  if (id <= 0 && !name) return null;
  return { id, name, parentId, raw };
}

function uniqueNonEmpty(arr) {
  const seen = new Set();
  const out = [];
  for (const item of arr || []) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function isLikelyInternalEngineer(
  userObj,
  {
    executorIds = new Set(),
    excludedLogins = new Set(),
    extraSystemLogins = null,
    companyById = new Map(),
    userGroupById = new Map(),
    departmentById = new Map(),
    userIdToGroupNames = new Map(),
    hasTargetDirectoryStructure = false
  } = {}
) {
  if (!userObj || typeof userObj !== 'object') return null;

  const isArchived = Boolean(
    userObj.IsArchive || userObj.Archive || userObj.Deleted || userObj.IsDeleted ||
    userObj.IsBlocked || userObj.Blocked || userObj.Disabled
  );
  if (isArchived) return null;

  const id = Number(userObj.Id ?? userObj.id ?? 0) || 0;
  const rawLogin = String(userObj.Login ?? userObj.login ?? userObj.UserName ?? userObj.Email ?? '').trim();
  const email = String(userObj.Email ?? userObj.email ?? '').trim();
  const fio = String(
    userObj.Name ?? userObj.FullName ?? userObj.DisplayName ?? userObj.Fio ??
    [userObj.LastName, userObj.FirstName, userObj.MiddleName].filter(Boolean).join(' ')
  ).trim();

  const login = canonicalizeLogin(rawLogin || email);
  if (isTestOrDummyAccount(login, fio, { extraSystemLogins })) return null;
  if (isExcludedEngineerIdentity({ login, fio, email })) return null;
  if (excludedLogins.has(login)) return null;

  // Gather company hierarchy names
  const companyId = Number(userObj.CompanyId ?? userObj.companyId ?? userObj.OrganizationId ?? 0) || 0;
  const companyNames = uniqueNonEmpty([
    ...getHierarchyNames(companyById, companyId),
    userObj.CompanyName,
    userObj.OrganizationName,
    userObj.Company?.Name
  ]);

  // Gather user group names (from reverse group map + user fields)
  const parsedGroups = [
    parseIdsAndNames(userObj.UserGroupIds),
    parseIdsAndNames(userObj.GroupIds),
    parseIdsAndNames(userObj.UserGroups),
    parseIdsAndNames(userObj.Groups),
    parseIdsAndNames(userObj.UserGroupNames),
    parseIdsAndNames(userObj.UserGroupName),
    parseIdsAndNames(userObj.GroupName),
    parseIdsAndNames(userObj.UserGroup)
  ];
  const groupNamesRaw = [];
  if (id > 0 && userIdToGroupNames.has(id)) {
    for (const n of userIdToGroupNames.get(id)) groupNamesRaw.push(n);
  }
  for (const pg of parsedGroups) {
    for (const gid of pg.ids) {
      for (const hName of getHierarchyNames(userGroupById, gid)) groupNamesRaw.push(hName);
    }
    for (const n of pg.names) groupNamesRaw.push(n);
  }
  const groupNames = uniqueNonEmpty(groupNamesRaw);

  // Gather department names
  const departmentId = Number(userObj.DepartmentId ?? userObj.departmentId ?? userObj.DivisionId ?? userObj.SubdivisionId ?? 0) || 0;
  const departmentNames = uniqueNonEmpty([
    ...getHierarchyNames(departmentById, departmentId),
    userObj.Department,
    userObj.DepartmentName,
    userObj.Division,
    userObj.Subdivision,
    userObj.Unit
  ]);

  const position = String(userObj.Post ?? userObj.Position ?? userObj.JobTitle ?? '').trim();

  // Check strict affiliation with "Подрядчики" or any "СЦ (...)"
  const matchedOrgLabels = uniqueNonEmpty([
    ...groupNames.filter(isTargetEngineerAffiliation),
    ...companyNames.filter(isTargetEngineerAffiliation),
    ...departmentNames.filter(isTargetEngineerAffiliation)
  ]);

  const matchedPosition = isTargetEngineerAffiliation(position);
  const matchedFio = isTargetEngineerAffiliation(fio);

  // Strict rule: ONLY Contractors ("Подрядчики") and Service Centers ("СЦ ...")
  let isAllowed = false;
  let resolvedDepartment = '';

  if (matchedOrgLabels.length > 0) {
    isAllowed = true;
    resolvedDepartment = matchedOrgLabels.slice(0, 2).join(', ');
  } else if (matchedPosition) {
    isAllowed = true;
    resolvedDepartment = position;
  } else if (!hasTargetDirectoryStructure) {
    // Fallback ONLY when IntraService did not expose UserGroups/Companies/Departments
    const isExternalContractorExecutor =
      id > 0 &&
      executorIds.has(id) &&
      email.includes('@') &&
      !/@lantaservice\.(ru|com)$/i.test(email);
    if (matchedFio) {
      isAllowed = true;
      resolvedDepartment = fio;
    } else if (isExternalContractorExecutor) {
      isAllowed = true;
      resolvedDepartment = 'Подрядчики';
    }
  }

  if (!isAllowed) return null;

  return {
    login,
    fio: fio || login,
    intraUserId: id,
    email,
    department: resolvedDepartment,
    position
  };
}

export async function syncIntraServiceDirectory({
  basicAuth,
  upstreamUrl = 'https://intra.lantaservice.com',
  currentCompanyId = 0,
  excludedLogins = new Set(),
  extraSystemLogins = null,
  configuredManagers = [],
  requestFn = requestIntraJson
}) {
  const base = String(upstreamUrl || 'https://intra.lantaservice.com').trim().replace(/\/+$/, '');
  const extraSystemLoginSet = extraSystemLogins instanceof Set
    ? extraSystemLogins
    : parseExtraSystemLogins(extraSystemLogins ?? process.env.EXTRA_SYSTEM_LOGINS);
  const executorIds = new Set();
  const rawUsersByKey = new Map();
  const ticketsByUserId = new Map();
  const userGroupById = new Map();
  const companyById = new Map();
  const departmentById = new Map();
  const userIdToGroupNames = new Map();
  let rawUserCount = 0;
  let lastError = '';

  const addUserGroupBinding = (userId, groupName) => {
    const uid = Number(userId || 0) || 0;
    const gName = String(groupName || '').trim();
    if (uid <= 0 || !gName) return;
    if (!userIdToGroupNames.has(uid)) userIdToGroupNames.set(uid, new Set());
    userIdToGroupNames.get(uid).add(gName);
  };

  const collectUser = (u) => {
    if (!u || typeof u !== 'object') return;
    const id = Number(u.Id ?? u.id ?? 0) || 0;
    const rawLogin = String(u.Login ?? u.login ?? u.UserName ?? u.Email ?? '').trim();
    const key = id > 0 ? `id:${id}` : `login:${canonicalizeLogin(rawLogin)}`;
    if (!key || key === 'login:') return;
    const prev = rawUsersByKey.get(key);
    rawUsersByKey.set(key, prev ? { ...prev, ...u } : u);
  };

  const registerGroups = (items) => {
    for (const raw of items || []) {
      const node = normalizeNode(raw);
      if (!node || node.id <= 0) continue;
      const prev = userGroupById.get(node.id);
      userGroupById.set(node.id, prev ? { ...prev, ...node, name: node.name || prev.name } : node);

      // Register any inline member IDs / user objects on the group
      const members = [
        raw.UserIds,
        raw.Users,
        raw.Members,
        raw.MemberIds
      ];
      for (const m of members) {
        if (!m) continue;
        if (Array.isArray(m)) {
          for (const item of m) {
            if (typeof item === 'object' && item) {
              collectUser(item);
              const uid = Number(item.Id ?? item.id ?? item.UserId ?? 0) || 0;
              if (uid > 0 && node.name) addUserGroupBinding(uid, node.name);
            } else {
              const uid = Number(item) || 0;
              if (uid > 0 && node.name) addUserGroupBinding(uid, node.name);
            }
          }
        } else {
          const parsed = parseIdsAndNames(m);
          for (const uid of parsed.ids) {
            if (node.name) addUserGroupBinding(uid, node.name);
          }
        }
      }
    }
  };

  const registerCompanies = (items) => {
    for (const raw of items || []) {
      const node = normalizeNode(raw);
      if (!node || node.id <= 0) continue;
      const prev = companyById.get(node.id);
      companyById.set(node.id, prev ? { ...prev, ...node, name: node.name || prev.name } : node);
    }
  };

  const registerDepartments = (items) => {
    for (const raw of items || []) {
      const node = normalizeNode(raw);
      if (!node || node.id <= 0) continue;
      const prev = departmentById.get(node.id);
      departmentById.set(node.id, prev ? { ...prev, ...node, name: node.name || prev.name } : node);
    }
  };

  // 1. Fetch UserGroups, Companies, and Departments in parallel
  const [groupsRes, companiesRes, departmentsRes] = await Promise.all([
    fetchPagedCollection(base, 'api/usergroup', ['UserGroups', 'userGroups', 'Groups', 'Items'], basicAuth, requestFn, { maxPages: 5 }),
    fetchPagedCollection(base, 'api/company', ['Companies', 'companies', 'Organizations', 'Items'], basicAuth, requestFn, { maxPages: 12 }),
    fetchPagedCollection(base, 'api/department', ['Departments', 'departments', 'Divisions', 'Items'], basicAuth, requestFn, { maxPages: 5 })
  ]);

  registerGroups(groupsRes.items);
  registerCompanies(companiesRes.items);
  registerDepartments(departmentsRes.items);

  // 2. Fetch active tasks (archive=false) AND recent archived/completed tasks (archive=true, last 90 days)
  const ticketsMapByUserId = new Map();
  const tzOffsetMinutes = 180;
  const nowMs = Date.now();
  const changedMoreThanIso = formatRuDateIso(nowMs - 90 * 24 * 60 * 60_000, tzOffsetMinutes);

  const ingestTaskResponse = (data) => {
    registerGroups(extractArray(data, ['UserGroups', 'userGroups']));
    registerCompanies(extractArray(data, ['Companies', 'companies']));
    const taskUsers = extractArray(data, ['Users', 'users']);
    for (const u of taskUsers) collectUser(u);

    const statusList = extractArray(data, ['Statuses', 'TaskStatuses', 'statuses']);
    const statusMap = new Map();
    for (const st of statusList) {
      const sid = Number(st?.Id ?? st?.id ?? 0);
      if (sid > 0) statusMap.set(sid, st);
    }

    const tasks = extractArray(data, ['Tasks', 'tasks', 'Items']);
    for (const t of tasks) {
      const taskId = Number(t?.Id ?? t?.id ?? 0);
      const statusId = Number(t?.StatusId ?? t?.statusId ?? 0) || 0;
      const stObj = statusMap.get(statusId);
      const statusName = String(t?.StatusName || stObj?.Name || '').trim();
      const createdRaw = String(
        t?.Created ?? t?.CreateDate ?? t?.CreatedAt ?? t?.DateCreated ?? t?.CreatedDate ?? t?.RegistrationDate ?? ''
      ).trim();
      const changedRaw = String(t?.Changed ?? t?.ChangeDate ?? t?.ChangedAt ?? '').trim();
      const closedRaw = String(t?.Closed ?? t?.CloseDate ?? t?.ClosedAt ?? '').trim();
      const deadlineRaw = String(t?.Deadline ?? t?.DeadlineDate ?? '').trim();

      const createdMs = parseIntraDateMs(createdRaw, tzOffsetMinutes);
      const changedMs = parseIntraDateMs(changedRaw, tzOffsetMinutes);
      const closedMs = parseIntraDateMs(closedRaw, tzOffsetMinutes);
      const deadlineMs = parseIntraDateMs(deadlineRaw, tzOffsetMinutes);

      const isFinalFlag = Boolean(t?.StatusIsFinal || stObj?.IsFinal || closedMs > 0);
      const cls = classifyTicketStatus({
        statusId,
        statusName,
        isFinal: isFinalFlag,
        closedMs
      });

      const resOverdue = Boolean(t?.ResolutionOverdue ?? t?.IsOverdue ?? t?.Overdue);
      const isOverdue = resOverdue || (
        deadlineMs > 0 && (cls.isFinal ? (closedMs > 0 ? closedMs > deadlineMs : false) : deadlineMs < nowMs)
      );

      const execIds = [];
      if (Number(t?.ExecutorId) > 0) execIds.push(Number(t.ExecutorId));
      if (Array.isArray(t?.ExecutorIds)) {
        for (const eid of t.ExecutorIds) {
          if (Number(eid) > 0) execIds.push(Number(eid));
        }
      } else if (typeof t?.ExecutorIds === 'string' && t.ExecutorIds.trim()) {
        for (const part of t.ExecutorIds.split(/[,;\s]+/)) {
          const eid = Number(part.trim());
          if (eid > 0) execIds.push(eid);
        }
      }
      if (Array.isArray(t?.Executors)) {
        for (const ex of t.Executors) {
          if (typeof ex === 'object' && ex) {
            collectUser(ex);
            if (Number(ex.Id) > 0) execIds.push(Number(ex.Id));
          } else if (Number(ex) > 0) {
            execIds.push(Number(ex));
          }
        }
      }

      const ticketObj = taskId > 0 ? {
        id: taskId,
        name: String(t?.Name || `Заявка #${taskId}`),
        statusId,
        statusName: statusName || (cls.isFinal ? 'Выполнена' : 'В работе'),
        bucket: cls.bucket,
        isCompleted: cls.isCompleted,
        isClosed: cls.isClosed,
        isRejected: cls.isRejected,
        isFinal: cls.isFinal,
        createdMs,
        changedMs,
        closedMs,
        deadlineMs,
        deadlineText: deadlineRaw,
        isOverdue,
        serviceName: String(t?.ServiceName || t?.Service?.Name || '').trim(),
        customerName: String(t?.CompanyName || t?.CustomerName || t?.CreatorName || t?.Company?.Name || '').trim(),
        address: String(t?.Address || '').trim()
      } : null;

      const uniqueExecs = Array.from(new Set(execIds));
      for (const eid of uniqueExecs) {
        executorIds.add(eid);
        if (ticketObj) {
          let userMap = ticketsMapByUserId.get(eid);
          if (!userMap) {
            userMap = new Map();
            ticketsMapByUserId.set(eid, userMap);
          }
          const existing = userMap.get(taskId);
          if (!existing || (ticketObj.changedMs >= existing.changedMs)) {
            userMap.set(taskId, ticketObj);
          }
        }
      }
    }
    return tasks.length;
  };

  const maxTaskPages = 3;
  for (let page = 1; page <= maxTaskPages; page++) {
    const tRes = await requestFn(
      `${base}/api/task?include=status,user&archive=false&sort=${encodeURIComponent('Changed desc')}&pagesize=200&page=${page}`,
      basicAuth,
      14000
    );
    if (!tRes.ok || !tRes.data) {
      if (page === 1) lastError = tRes.error || 'TASK_SYNC_FAILED';
      break;
    }
    const cnt = ingestTaskResponse(tRes.data);
    const pageCount = getPageCount(tRes.data);
    if (page >= pageCount || cnt < 200) break;
  }

  // Fetch recent archived / completed tasks (up to 90 days, max 3 pages) for historical manager statistics
  const maxArchivePages = 3;
  for (let page = 1; page <= maxArchivePages; page++) {
    const archRes = await requestFn(
      `${base}/api/task?include=status,user&archive=true&ChangedMoreThan=${encodeURIComponent(changedMoreThanIso)}&sort=${encodeURIComponent('Changed desc')}&pagesize=200&page=${page}`,
      basicAuth,
      14000
    );
    if (!archRes.ok || !archRes.data) break;
    const cnt = ingestTaskResponse(archRes.data);
    const pageCount = getPageCount(archRes.data);
    if (page >= pageCount || cnt < 200) break;
  }

  for (const [eid, userMap] of ticketsMapByUserId.entries()) {
    ticketsByUserId.set(eid, Array.from(userMap.values()));
  }

  // 3. Fetch full user directory from IntraService (try with include=company,usergroup first)
  const userBaseCandidates = [
    `${base}/api/user?include=company,usergroup&IsArchive=false&pagesize=500`,
    `${base}/api/user?include=company&IsArchive=false&pagesize=500`,
    `${base}/api/user?IsArchive=false&pagesize=500`,
    `${base}/api/user?pagesize=500`
  ];
  let userQueryBase = '';
  let firstUserRes = { ok: false, data: null, error: 'USER_DIRECTORY_FAILED' };
  for (const cand of userBaseCandidates) {
    const res = await requestFn(`${cand}&page=1`, basicAuth, 15000);
    if (res.ok && res.data && extractArray(res.data, ['Users', 'users', 'Items']).length > 0) {
      userQueryBase = cand;
      firstUserRes = res;
      break;
    }
    if (!firstUserRes.ok) firstUserRes = res;
  }

  let totalUnfilteredUsers = 0;
  let totalUserPagesAvailable = 1;
  let userPartialFailure = false;
  if (firstUserRes.ok && firstUserRes.data) {
    registerGroups(extractArray(firstUserRes.data, ['UserGroups', 'userGroups', 'Groups']));
    registerCompanies(extractArray(firstUserRes.data, ['Companies', 'companies']));
    registerDepartments(extractArray(firstUserRes.data, ['Departments', 'departments']));

    const firstBatch = extractArray(firstUserRes.data, ['Users', 'users', 'Items']);
    rawUserCount += firstBatch.length;
    totalUnfilteredUsers = getTotalCount(firstUserRes.data, firstBatch.length);
    for (const u of firstBatch) collectUser(u);

    totalUserPagesAvailable = getPageCount(firstUserRes.data);
    const totalPages = Math.min(25, totalUserPagesAvailable);
    if (totalPages > 1) {
      const pages = [];
      for (let page = 2; page <= totalPages; page++) pages.push(page);
      const pageResults = new Map();
      await runPool(pages, 3, async (page) => {
        const pRes = await requestFn(`${userQueryBase}&page=${page}`, basicAuth, 15000);
        if (!pRes.ok || !pRes.data) {
          userPartialFailure = true;
          if (!lastError) lastError = pRes.error || `USER_PAGE_${page}_FAILED`;
          return;
        }
        pageResults.set(page, pRes.data);
      });
      for (const page of pages) {
        const data = pageResults.get(page);
        if (!data) {
          userPartialFailure = true;
          break;
        }
        registerGroups(extractArray(data, ['UserGroups', 'userGroups', 'Groups']));
        registerCompanies(extractArray(data, ['Companies', 'companies']));
        registerDepartments(extractArray(data, ['Departments', 'departments']));
        const batch = extractArray(data, ['Users', 'users', 'Items']);
        if (batch.length === 0) break;
        rawUserCount += batch.length;
        for (const u of batch) collectUser(u);
        if (batch.length < 500) break;
      }
    }
  } else {
    userPartialFailure = true;
    if (!lastError) {
      lastError = firstUserRes.error || 'USER_DIRECTORY_FAILED';
    }
  }

  // 4. Identify target Groups, Companies, and Departments ("Подрядчики" and all "СЦ ...")
  const matchingGroupEntries = [];
  for (const [gid, node] of userGroupById.entries()) {
    const chain = getHierarchyNames(userGroupById, gid);
    const matched = chain.find(isTargetEngineerAffiliation);
    if (matched) matchingGroupEntries.push({ id: gid, name: node.name || matched, matched });
  }

  const matchingCompanyEntries = [];
  for (const [cid, node] of companyById.entries()) {
    const chain = getHierarchyNames(companyById, cid);
    const matched = chain.find(isTargetEngineerAffiliation);
    if (matched) matchingCompanyEntries.push({ id: cid, name: node.name || matched, matched });
  }

  const matchingDeptEntries = [];
  for (const [did, node] of departmentById.entries()) {
    const chain = getHierarchyNames(departmentById, did);
    const matched = chain.find(isTargetEngineerAffiliation);
    if (matched) matchingDeptEntries.push({ id: did, name: node.name || matched, matched });
  }

  // 5. If matching UserGroups exist, verify whether we already have member links; if not, query group details or filtered /api/user
  let usersHaveInlineGroupFields = false;
  for (const u of rawUsersByKey.values()) {
    if (u.UserGroupIds || u.GroupIds || u.UserGroups || u.Groups || u.UserGroupNames || u.UserGroupName) {
      usersHaveInlineGroupFields = true;
      break;
    }
  }

  if (matchingGroupEntries.length > 0 && userIdToGroupNames.size === 0 && !usersHaveInlineGroupFields) {
    const probeGroup = matchingGroupEntries[0];
    let groupDetailSupported = false;
    const probeDetail = await requestFn(`${base}/api/usergroup/${probeGroup.id}`, basicAuth, 10000);
    if (probeDetail.ok && probeDetail.data) {
      const gObj = probeDetail.data.UserGroup || probeDetail.data.userGroup || probeDetail.data;
      if (gObj && typeof gObj === 'object') {
        registerGroups([{ ...gObj, Id: gObj.Id ?? probeGroup.id, Name: gObj.Name || probeGroup.name }]);
        if (
          Array.isArray(gObj.Users) || Array.isArray(gObj.UserIds) ||
          typeof gObj.UserIds === 'string' || Array.isArray(gObj.Members) ||
          Array.isArray(probeDetail.data.Users)
        ) {
          groupDetailSupported = true;
        }
      }
      if (Array.isArray(probeDetail.data.Users)) {
        for (const u of probeDetail.data.Users) {
          collectUser(u);
          addUserGroupBinding(u.Id ?? u.id, probeGroup.name);
        }
      }
    }

    if (groupDetailSupported) {
      await runPool(matchingGroupEntries.slice(1, 80), 5, async (g) => {
        const res = await requestFn(`${base}/api/usergroup/${g.id}`, basicAuth, 10000);
        if (!res.ok || !res.data) return;
        const gObj = res.data.UserGroup || res.data.userGroup || res.data;
        if (gObj && typeof gObj === 'object') {
          registerGroups([{ ...gObj, Id: gObj.Id ?? g.id, Name: gObj.Name || g.name }]);
        }
        if (Array.isArray(res.data.Users)) {
          for (const u of res.data.Users) {
            collectUser(u);
            addUserGroupBinding(u.Id ?? u.id, g.name);
          }
        }
      });
    } else {
      // Probe filtered /api/user?UserGroupIds=<id> or UserGroupId=<id> across up to 3 groups (in case first is empty)
      const paramCandidates = ['UserGroupIds', 'UserGroupId', 'GroupId'];
      const probeSlice = matchingGroupEntries.slice(0, 3);
      let workingParam = '';
      const probedIds = new Set();
      const maxAllowedSubset = totalUnfilteredUsers >= 20
        ? Math.floor(totalUnfilteredUsers * 0.85)
        : Math.max(0, totalUnfilteredUsers - 1);

      for (const pName of paramCandidates) {
        let paramConfirmed = false;
        let paramIgnored = false;
        for (const pg of probeSlice) {
          const res = await requestFn(`${base}/api/user?${pName}=${pg.id}&IsArchive=false&pagesize=500&page=1`, basicAuth, 12000);
          if (!res.ok || !res.data) continue;
          const batch = extractArray(res.data, ['Users', 'users', 'Items']);
          const cnt = getTotalCount(res.data, batch.length);
          if (totalUnfilteredUsers > 0 && cnt > maxAllowedSubset) {
            paramIgnored = true;
            break;
          }
          if (batch.length > 0) {
            paramConfirmed = true;
            probedIds.add(pg.id);
            for (const u of batch) {
              collectUser(u);
              addUserGroupBinding(u.Id ?? u.id, pg.name);
            }
          }
        }
        if (paramConfirmed && !paramIgnored) {
          workingParam = pName;
          break;
        }
      }

      if (workingParam) {
        const remaining = matchingGroupEntries.slice(0, 80).filter((g) => !probedIds.has(g.id));
        await runPool(remaining, 5, async (g) => {
          const res = await requestFn(`${base}/api/user?${workingParam}=${g.id}&IsArchive=false&pagesize=500&page=1`, basicAuth, 12000);
          if (!res.ok || !res.data) return;
          const batch = extractArray(res.data, ['Users', 'users', 'Items']);
          const cnt = getTotalCount(res.data, batch.length);
          const isStrictSubset = totalUnfilteredUsers === 0 || cnt <= maxAllowedSubset;
          if (!isStrictSubset) return;
          for (const u of batch) {
            collectUser(u);
            addUserGroupBinding(u.Id ?? u.id, g.name);
          }
        });
      }
    }
  }

  // 6. If matching Companies exist and /api/user had >25 pages (could have been truncated), fetch matching company users directly
  if (matchingCompanyEntries.length > 0 && totalUserPagesAvailable > 25) {
    const maxAllowedSubset = totalUnfilteredUsers >= 20
      ? Math.floor(totalUnfilteredUsers * 0.85)
      : Math.max(0, totalUnfilteredUsers - 1);
    await runPool(matchingCompanyEntries.slice(0, 60), 5, async (c) => {
      const res = await requestFn(`${base}/api/user?CompanyId=${c.id}&IsArchive=false&pagesize=500&page=1`, basicAuth, 12000);
      if (!res.ok || !res.data) return;
      const batch = extractArray(res.data, ['Users', 'users', 'Items']);
      const cnt = getTotalCount(res.data, batch.length);
      if (totalUnfilteredUsers > 0 && cnt > maxAllowedSubset) return;
      for (const u of batch) collectUser(u);
    });
  }

  const hasTargetDirectoryStructure =
    matchingGroupEntries.length > 0 ||
    matchingCompanyEntries.length > 0 ||
    matchingDeptEntries.length > 0;

  // 6b. Auto-discover exact IntraService logins for configured managers by FIO and exclude them from engineers list
  const discoveredManagers = discoverManagersFromIntraUsers(rawUsersByKey.values(), configuredManagers);
  const effectiveExcludedLogins = new Set(excludedLogins);
  for (const dm of discoveredManagers) {
    if (dm.username) effectiveExcludedLogins.add(canonicalizeLogin(dm.username));
    for (const al of dm.aliases || []) effectiveExcludedLogins.add(canonicalizeLogin(al));
  }

  // 7. Filter strictly to Contractors ("Подрядчики") and Service Centers ("СЦ ..."), deduplicated by canonical login
  const engineersByLogin = new Map();
  let sampleUserKeys = [];
  for (const rawUser of rawUsersByKey.values()) {
    if (sampleUserKeys.length === 0 && rawUser && typeof rawUser === 'object') {
      sampleUserKeys = Object.keys(rawUser).slice(0, 40);
    }
    const eng = isLikelyInternalEngineer(rawUser, {
      currentCompanyId,
      executorIds,
      excludedLogins: effectiveExcludedLogins,
      extraSystemLogins: extraSystemLoginSet,
      companyById,
      userGroupById,
      departmentById,
      userIdToGroupNames,
      hasTargetDirectoryStructure
    });
    if (!eng || isExcludedEngineerIdentity(eng)) continue;
    const prev = engineersByLogin.get(eng.login);
    if (!prev || (eng.fio && eng.fio !== eng.login && (!prev.fio || prev.fio === prev.login))) {
      engineersByLogin.set(eng.login, {
        ...eng,
        tickets: eng.intraUserId > 0 ? (ticketsByUserId.get(eng.intraUserId) || []) : []
      });
    }
  }

  const collectionPartialFailure = Boolean(
    groupsRes.partialFailure ||
    companiesRes.partialFailure ||
    departmentsRes.partialFailure
  );
  const partialFailure = Boolean(userPartialFailure || collectionPartialFailure);
  const isComplete = Boolean(firstUserRes.ok && !partialFailure);

  const diagnostics = {
    userGroupsTotal: userGroupById.size,
    matchedGroups: matchingGroupEntries.map((g) => g.name).slice(0, 40),
    companiesTotal: companyById.size,
    matchedCompanies: matchingCompanyEntries.map((c) => c.name).slice(0, 40),
    departmentsTotal: departmentById.size,
    matchedDepartments: matchingDeptEntries.map((d) => d.name).slice(0, 20),
    groupBindingsCount: userIdToGroupNames.size,
    hasTargetDirectoryStructure,
    partialFailure,
    isComplete,
    sampleUserKeys
  };

  return {
    ok: !partialFailure && (engineersByLogin.size > 0 || !lastError),
    isComplete,
    partialFailure,
    engineers: Array.from(engineersByLogin.values()),
    discoveredManagers,
    rawUserCount,
    executorCount: executorIds.size,
    diagnostics,
    error: (!partialFailure && engineersByLogin.size > 0) ? '' : lastError
  };
}
