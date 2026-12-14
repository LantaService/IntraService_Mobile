import http from 'node:http';
import https from 'node:https';
import { canonicalizeLogin } from './auth.js';

const SYSTEM_LOGIN_RE = /^(focalist|support|helpdesk|noreply|no-reply|system|robot|bot|intraservice|1c|bitrix|monitoring|zabbix|scanner|mailer|service|admin|administrator|postmaster|info|sales|office|test|demo)([._-].*)?$/i;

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
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
        Connection: 'close'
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
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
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

export function isLikelyInternalEngineer(userObj, { currentCompanyId = 0, executorIds = new Set(), excludedLogins = new Set() } = {}) {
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
  if (!login || login.length < 2) return null;
  if (SYSTEM_LOGIN_RE.test(login)) return null;
  if (excludedLogins.has(login)) return null;

  const companyId = Number(userObj.CompanyId ?? userObj.companyId ?? userObj.OrganizationId ?? 0) || 0;
  const companyName = String(
    userObj.CompanyName ?? userObj.OrganizationName ?? userObj.Company?.Name ?? ''
  ).trim();
  const department = String(
    userObj.Department ?? userObj.DepartmentName ?? userObj.Division ?? userObj.Unit ?? ''
  ).trim();
  const position = String(
    userObj.Post ?? userObj.Position ?? userObj.JobTitle ?? ''
  ).trim();

  const roleText = [
    userObj.Role,
    userObj.RoleName,
    userObj.UserType,
    userObj.UserTypeName,
    userObj.TypeName,
    Array.isArray(userObj.Roles) ? userObj.Roles.map((r) => (typeof r === 'string' ? r : r?.Name || '')).join(' ') : ''
  ].filter(Boolean).join(' ').toLowerCase();

  const isExplicitClient = Boolean(userObj.IsClient || userObj.IsCustomer || userObj.IsApplicant) ||
    /\b(клиент|заказчик|заявител|client|customer|applicant)\b/i.test(roleText);
  const isExplicitExecutor = Boolean(
    userObj.IsExecutor || userObj.CanBeExecutor || userObj.IsStaff || userObj.IsEmployee ||
    (id > 0 && executorIds.has(id))
  ) || /\b(исполнител|инженер|специалист|сотрудник|отс|си|executor|engineer|staff|agent)\b/i.test(roleText);

  const isLantaEmail = /@lantaservice\.(ru|com)$/i.test(email) || /@lantaservice\.(ru|com)$/i.test(rawLogin);
  const isLantaCompany = (currentCompanyId > 0 && companyId > 0 && companyId === currentCompanyId) ||
    /ланта|lanta/i.test(companyName);

  // Exclude external customer contacts with non-Lanta email or different company unless explicitly executor
  const hasExternalEmail = email.includes('@') && !isLantaEmail;
  if (isExplicitClient && !isExplicitExecutor && !isLantaEmail) return null;
  if (hasExternalEmail && !isExplicitExecutor && !isLantaCompany) return null;
  if (currentCompanyId > 0 && companyId > 0 && companyId !== currentCompanyId && !isExplicitExecutor && !isLantaEmail) {
    return null;
  }

  const matchedInternal = isExplicitExecutor || isLantaEmail || isLantaCompany ||
    (!hasExternalEmail && companyId === 0 && !isExplicitClient && !rawLogin.includes('@'));
  if (!matchedInternal) return null;

  return {
    login,
    fio: fio || login,
    intraUserId: id,
    email,
    department,
    position
  };
}

export async function syncIntraServiceDirectory({
  basicAuth,
  upstreamUrl = 'https://intra.lantaservice.com',
  currentCompanyId = 0,
  excludedLogins = new Set(),
  requestFn = requestIntraJson
}) {
  const base = String(upstreamUrl || 'https://intra.lantaservice.com').trim().replace(/\/+$/, '');
  const executorIds = new Set();
  const rawUsersByKey = new Map();
  const ticketsByUserId = new Map();
  let rawUserCount = 0;
  let lastError = '';

  const collectUser = (u) => {
    if (!u || typeof u !== 'object') return;
    const id = Number(u.Id ?? u.id ?? 0) || 0;
    const rawLogin = String(u.Login ?? u.login ?? u.UserName ?? u.Email ?? '').trim();
    const key = id > 0 ? `id:${id}` : `login:${canonicalizeLogin(rawLogin)}`;
    if (!key || key === 'login:') return;
    const prev = rawUsersByKey.get(key);
    rawUsersByKey.set(key, prev ? { ...prev, ...u } : u);
  };

  // 1. Fetch active tasks (1-3 pages) to discover active executors and their open tickets
  const maxTaskPages = 3;
  for (let page = 1; page <= maxTaskPages; page++) {
    const tRes = await requestFn(
      `${base}/api/task?include=status,user&sort=${encodeURIComponent('Changed desc')}&pagesize=200&page=${page}`,
      basicAuth,
      14000
    );
    if (!tRes.ok || !tRes.data) {
      if (page === 1) lastError = tRes.error || 'TASK_SYNC_FAILED';
      break;
    }
    const taskUsers = extractArray(tRes.data, ['Users', 'users']);
    for (const u of taskUsers) collectUser(u);

    const statusList = extractArray(tRes.data, ['Statuses', 'TaskStatuses', 'statuses']);
    const statusMap = new Map();
    for (const st of statusList) {
      const sid = Number(st?.Id ?? st?.id ?? 0);
      if (sid > 0) statusMap.set(sid, st);
    }

    const tasks = extractArray(tRes.data, ['Tasks', 'tasks', 'Items']);
    for (const t of tasks) {
      const stObj = statusMap.get(Number(t?.StatusId || 0));
      const statusName = String(t?.StatusName || stObj?.Name || '').trim();
      const isFinal = Boolean(t?.StatusIsFinal || stObj?.IsFinal || (t?.Closed && String(t.Closed).trim()));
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
      const uniqueExecs = Array.from(new Set(execIds));
      for (const eid of uniqueExecs) {
        executorIds.add(eid);
        if (!isFinal && Number(t?.Id) > 0) {
          if (!ticketsByUserId.has(eid)) ticketsByUserId.set(eid, []);
          const deadlineRaw = String(t?.Deadline || '').trim();
          const deadlineMs = deadlineRaw ? Date.parse(deadlineRaw) : NaN;
          ticketsByUserId.get(eid).push({
            id: Number(t.Id),
            name: String(t?.Name || `Заявка #${t.Id}`),
            statusName: statusName || 'В работе',
            bucket: /требуетс.*документ/i.test(statusName) ? 'REQUIRES_DOCUMENT' : 'IN_WORK',
            deadlineText: deadlineRaw,
            isOverdue: Number.isFinite(deadlineMs) ? deadlineMs < Date.now() : false,
            serviceName: String(t?.ServiceName || ''),
            address: ''
          });
        }
      }
    }

    const pageCount = getPageCount(tRes.data);
    if (page >= pageCount || tasks.length < 200) break;
  }

  // 2. Fetch full user directory from IntraService (paginated, non-archived first)
  let userQueryBase = `${base}/api/user?IsArchive=false&pagesize=500`;
  let firstUserRes = await requestFn(`${userQueryBase}&page=1`, basicAuth, 15000);
  if (!firstUserRes.ok || extractArray(firstUserRes.data, ['Users', 'users', 'Items']).length === 0) {
    userQueryBase = `${base}/api/user?pagesize=500`;
    firstUserRes = await requestFn(`${userQueryBase}&page=1`, basicAuth, 15000);
  }

  if (firstUserRes.ok && firstUserRes.data) {
    const firstBatch = extractArray(firstUserRes.data, ['Users', 'users', 'Items']);
    rawUserCount += firstBatch.length;
    for (const u of firstBatch) collectUser(u);

    const totalPages = Math.min(8, getPageCount(firstUserRes.data));
    for (let page = 2; page <= totalPages; page++) {
      const pRes = await requestFn(`${userQueryBase}&page=${page}`, basicAuth, 15000);
      if (!pRes.ok || !pRes.data) break;
      const batch = extractArray(pRes.data, ['Users', 'users', 'Items']);
      if (batch.length === 0) break;
      rawUserCount += batch.length;
      for (const u of batch) collectUser(u);
      if (batch.length < 500) break;
    }
  } else if (!lastError) {
    lastError = firstUserRes.error || 'USER_DIRECTORY_FAILED';
  }

  // 3. Filter to real internal engineers, deduplicated by canonical login
  const engineersByLogin = new Map();
  for (const rawUser of rawUsersByKey.values()) {
    const eng = isLikelyInternalEngineer(rawUser, {
      currentCompanyId,
      executorIds,
      excludedLogins
    });
    if (!eng) continue;
    const prev = engineersByLogin.get(eng.login);
    if (!prev || (eng.fio && eng.fio !== eng.login && (!prev.fio || prev.fio === prev.login))) {
      engineersByLogin.set(eng.login, {
        ...eng,
        tickets: eng.intraUserId > 0 ? (ticketsByUserId.get(eng.intraUserId) || []) : []
      });
    }
  }

  return {
    ok: engineersByLogin.size > 0 || !lastError,
    engineers: Array.from(engineersByLogin.values()),
    rawUserCount,
    executorCount: executorIds.size,
    error: engineersByLogin.size > 0 ? '' : lastError
  };
}
