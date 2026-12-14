import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatRuDateTime, sanitizeDetails } from '../src/db.js';
import { createPortalServer } from '../src/server.js';

function startTestServer(extraOpts = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intra-portal-test-'));
  const dbPath = path.join(tmpDir, 'portal.db');
  const server = createPortalServer({
    dbPath,
    sessionSecret: 'test-session-secret-0123456789abcdef',
    adminUsername: 'reikatari',
    adminPassword: 'AdminStrongPassword!1',
    managers: [
      { username: 'mgr1', password: 'ManagerPassword!1', displayName: 'Менеджер Иван' }
    ],
    tzOffsetMinutes: 180,
    ...extraOpts
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => {
          server.close(() => {
            fs.rmSync(tmpDir, { recursive: true, force: true });
            done();
          });
        })
      });
    });
  });
}

test('formatRuDateTime formats Moscow dd.MM.yyyy HH:mm and sanitizeDetails strips secrets', () => {
  // 2026-12-08T06:05:00Z + 180 min = 08.12.2026 09:05 MSK
  const utcMs = Date.UTC(2026, 11, 8, 6, 5, 0);
  assert.equal(formatRuDateTime(utcMs, 180), '08.12.2026 09:05');

  const clean = sanitizeDetails({
    password: 'hidden',
    Authorization: 'Basic 123',
    token: 'tok',
    nested: { cookieSecret: 'c', errorCode: 'CORS_BLOCKED' },
    diag: 'TIMEOUT_26s'
  });
  assert.deepEqual(clean, { nested: { errorCode: 'CORS_BLOCKED' }, diag: 'TIMEOUT_26s' });
});

test('server ingests telemetry/geo/tickets and enforces admin-only RBAC on hidden logs', async () => {
  const app = await startTestServer();
  try {
    const tsMs = Date.UTC(2026, 11, 8, 7, 15, 0); // 08.12.2026 10:15 MSK

    // 1. Ingest diagnostic log with secret fields inside details
    const logResp = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: 'LOGIN_ERROR',
        level: 'error',
        login: 'm.petukhov',
        fio: 'Петухов Максим',
        platform: 'pwa-ios',
        appVersion: '2.9.4',
        timestampMs: tsMs,
        message: 'Сервер недоступен',
        details: { diagnostic: 'CORS_BLOCKED', password: 'must-be-stripped', authorization: 'Basic x' }
      })
    });
    assert.equal(logResp.status, 200);
    const logJson = await logResp.json();
    assert.equal(logJson.createdText, '08.12.2026 10:15');

    // 2. Ingest geolocation point
    const geoResp = await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'm.petukhov',
        fio: 'Петухов Максим',
        lat: 55.7558,
        lon: 37.6173,
        accuracy: 12,
        address: 'Москва, ул. Тверская, 1',
        eventType: 'APP_BOOT',
        timestampMs: tsMs
      })
    });
    assert.equal(geoResp.status, 200);

    // 3. Ingest active tickets snapshot
    const tResp = await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'm.petukhov',
        fio: 'Петухов Максим',
        tickets: [
          { id: 740393, name: 'Замена картриджа', statusName: 'В работе', bucket: 'IN_WORK', isOverdue: true }
        ]
      })
    });
    assert.equal(tResp.status, 200);

    // 4. Anonymous access rejected with 401
    assert.equal((await fetch(`${app.baseUrl}/api/manager/live`)).status, 401);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`)).status, 401);

    // 5. Manager login -> allowed on /api/manager/*, STRICTLY 403 on /api/admin/logs*
    const mgrLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mgr1', password: 'ManagerPassword!1' })
    });
    assert.equal(mgrLogin.status, 200);
    const mgrCookie = mgrLogin.headers.get('set-cookie').split(';')[0];

    const liveResp = await fetch(`${app.baseUrl}/api/manager/live`, { headers: { Cookie: mgrCookie } });
    assert.equal(liveResp.status, 200);
    const liveData = await liveResp.json();
    assert.equal(liveData.engineers.length, 1);
    assert.equal(liveData.engineers[0].login, 'm.petukhov');
    assert.equal(liveData.engineers[0].lastGeoText, '08.12.2026 10:15');
    assert.equal(liveData.engineers[0].inWorkCount, 1);

    const histResp = await fetch(`${app.baseUrl}/api/manager/geo-history?login=m.petukhov`, {
      headers: { Cookie: mgrCookie }
    });
    assert.equal(histResp.status, 200);
    const histData = await histResp.json();
    assert.equal(histData.items.length, 1);
    assert.equal(histData.items[0].createdText, '08.12.2026 10:15');
    assert.equal(histData.items[0].address, 'Москва, ул. Тверская, 1');

    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`, { headers: { Cookie: mgrCookie } })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs.csv`, { headers: { Cookie: mgrCookie } })).status, 403);

    // 6. Admin login -> full access to /api/admin/logs and /api/admin/logs.csv with redacted secrets
    const admLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'reikatari', password: 'AdminStrongPassword!1' })
    });
    assert.equal(admLogin.status, 200);
    const admCookie = admLogin.headers.get('set-cookie').split(';')[0];

    const logsResp = await fetch(`${app.baseUrl}/api/admin/logs?login=m.petukhov`, {
      headers: { Cookie: admCookie }
    });
    assert.equal(logsResp.status, 200);
    const logsData = await logsResp.json();
    assert.equal(logsData.items.length, 1);
    assert.equal(logsData.items[0].createdText, '08.12.2026 10:15');
    assert.ok(logsData.items[0].detailsJson.includes('CORS_BLOCKED'));
    assert.ok(!logsData.items[0].detailsJson.includes('must-be-stripped'));

    const csvResp = await fetch(`${app.baseUrl}/api/admin/logs.csv`, {
      headers: { Cookie: admCookie }
    });
    assert.equal(csvResp.status, 200);
    const csvBuf = Buffer.from(await csvResp.arrayBuffer());
    assert.equal(csvBuf[0], 0xef);
    assert.equal(csvBuf[1], 0xbb);
    assert.equal(csvBuf[2], 0xbf);
    const csvText = csvBuf.toString('utf8');
    assert.ok(csvText.includes('m.petukhov'));
    assert.ok(csvText.includes('08.12.2026 10:15'));
  } finally {
    await app.close();
  }
});

test('POST /api/app-auth supports IntraService-backed managers/admins, standalone VPS accounts, Bearer RBAC, and engineers', async () => {
  const app = await startTestServer({
    adminIntraLogins: ['a.admin'],
    managers: [
      { username: 'mgr1', password: 'ManagerPassword!1', displayName: 'Менеджер Иван' },
      { username: 'k.vorobeva', displayName: 'Воробьева Ксения' }
    ],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'k.vorobeva' && password === 'IntraPass!1') {
        return { ok: true, status: 200, userId: 77, login: 'k.vorobeva', displayName: 'Воробьева Ксения Константиновна' };
      }
      if (login === 'a.admin' && password === 'AdminIntra!1') {
        return { ok: true, status: 200, userId: 1, login: 'a.admin', displayName: 'Главный Администратор' };
      }
      return { ok: false, status: 401, error: 'Неверный логин или пароль IntraService' };
    }
  });
  try {
    // 1. Health / app-config
    const cfgResp = await fetch(`${app.baseUrl}/api/app-config`);
    assert.equal(cfgResp.status, 200);
    const cfg = await cfgResp.json();
    assert.equal(cfg.portalEnabled, true);
    assert.equal(cfg.supportsUnifiedAuth, true);

    // 2. IntraService-backed manager (no local VPS password stored)
    const mgrAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva', password: 'IntraPass!1' })
    });
    assert.equal(mgrAuth.status, 200);
    const mgrData = await mgrAuth.json();
    assert.equal(mgrData.role, 'manager');
    assert.equal(mgrData.authMode, 'intraservice');
    assert.equal(mgrData.user.canSwitchToEngineer, false);
    assert.ok(mgrData.token);

    // Bearer works for /api/manager/live, strictly 403 on /api/admin/logs
    assert.equal((await fetch(`${app.baseUrl}/api/manager/live`, { headers: { Authorization: `Bearer ${mgrData.token}` } })).status, 200);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`, { headers: { Authorization: `Bearer ${mgrData.token}` } })).status, 403);

    // Wrong password for IntraService manager -> 401
    const badMgr = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva', password: 'WrongPassword' })
    });
    assert.equal(badMgr.status, 401);

    // 3. IntraService-backed admin -> canSwitchToEngineer=true + Bearer access to /api/admin/logs
    const admAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'a.admin', password: 'AdminIntra!1' })
    });
    assert.equal(admAuth.status, 200);
    const admData = await admAuth.json();
    assert.equal(admData.role, 'admin');
    assert.equal(admData.user.canSwitchToEngineer, true);
    assert.equal(admData.user.hasIntraSession, true);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`, { headers: { Authorization: `Bearer ${admData.token}` } })).status, 200);

    // 4. Standalone VPS manager account
    const vpsMgr = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr1', password: 'ManagerPassword!1' })
    });
    assert.equal(vpsMgr.status, 200);
    const vpsMgrData = await vpsMgr.json();
    assert.equal(vpsMgrData.role, 'manager');
    assert.equal(vpsMgrData.authMode, 'vps');
    assert.ok(vpsMgrData.token);

    // 5. Email login (k.vorobeva@lantaservice.ru) matches configured manager username (k.vorobeva) on /api/app-auth and /api/auth/login
    const emailMgrAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva@lantaservice.ru', password: 'IntraPass!1' })
    });
    assert.equal(emailMgrAuth.status, 200);
    const emailMgrData = await emailMgrAuth.json();
    assert.equal(emailMgrData.role, 'manager');
    assert.equal(emailMgrData.authMode, 'intraservice');
    assert.ok(emailMgrData.token);

    const portalEmailLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'k.vorobeva@lantaservice.ru', password: 'IntraPass!1' })
    });
    assert.equal(portalEmailLogin.status, 200);
    const portalEmailData = await portalEmailLogin.json();
    assert.equal(portalEmailData.user?.role, 'manager');

    // 6. Regular engineer -> role='engineer', token=null
    const engAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'm.petukhov', password: 'SomePassword' })
    });
    assert.equal(engAuth.status, 200);
    const engData = await engAuth.json();
    assert.equal(engData.role, 'engineer');
    assert.equal(engData.token, null);
  } finally {
    await app.close();
  }
});

test('2.12.0 manager exclusion, email login dedup, IntraService directory sync, and per-manager team preferences', async () => {
  const app = await startTestServer({
    managers: [
      { username: 'k.vorobeva', displayName: 'Воробьева Ксения Константиновна' }
    ],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'k.vorobeva' && password === 'IntraPass!1') {
        return {
          ok: true,
          status: 200,
          userId: 77,
          companyId: 10,
          basicAuth: Buffer.from('k.vorobeva:IntraPass!1').toString('base64'),
          login: 'k.vorobeva',
          displayName: 'Воробьева Ксения Константиновна'
        };
      }
      return { ok: false, status: 401, error: 'Неверный логин' };
    },
    syncIntraDirectory: async ({ excludedLogins }) => {
      assert.equal(excludedLogins.has('k.vorobeva'), true);
      return {
        ok: true,
        rawUserCount: 4,
        engineers: [
          { login: 'i.ivanov', fio: 'Иванов Иван', intraUserId: 101, department: 'ОТС Москва', position: 'Инженер', tickets: [] },
          { login: 'p.petrov', fio: 'Петров Пётр', intraUserId: 102, department: 'ОТС СПб', position: 'СИ', tickets: [] },
          { login: 's.sidorov', fio: 'Сидоров Сергей', intraUserId: 103, department: 'ОТС Екб', position: 'Инженер', tickets: [] }
        ]
      };
    }
  });
  try {
    // Telemetry from manager (both short and email) must NOT create engineer rows
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva', fio: 'Воробьева Ксения', lat: 55.75, lon: 37.61 })
    });
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva@lantaservice.ru', fio: '', lat: 55.76, lon: 37.62 })
    });
    // Engineer telemetry with email should canonicalize to short login
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'i.ivanov@lantaservice.ru', fio: 'Иванов Иван', lat: 55.75, lon: 37.61, address: 'Москва' })
    });

    // Manager logs in with corporate email -> triggers IntraService directory sync
    const loginResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva@lantaservice.ru', password: 'IntraPass!1' })
    });
    assert.equal(loginResp.status, 200);
    const loginData = await loginResp.json();
    assert.equal(loginData.role, 'manager');
    const token = loginData.token;

    // Live snapshot shows all 3 engineers (NO k.vorobeva, NO duplicates) and has both online & isOnline
    const live1Resp = await fetch(`${app.baseUrl}/api/manager/live`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(live1Resp.status, 200);
    const live1 = await live1Resp.json();
    const logins1 = live1.engineers.map((e) => e.login).sort();
    assert.deepEqual(logins1, ['i.ivanov', 'p.petrov', 's.sidorov']);
    const ivanov = live1.engineers.find((e) => e.login === 'i.ivanov');
    assert.equal(ivanov.online, true);
    assert.equal(ivanov.isOnline, true);
    assert.equal(ivanov.lastLat, 55.75);
    assert.equal(live1.managerPrefs.filterConfigured, false);

    // Manager selects i.ivanov as their own engineer and hides the rest
    const prefResp = await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['i.ivanov'] })
    });
    assert.equal(prefResp.status, 200);
    const prefData = await prefResp.json();
    assert.equal(prefData.managerPrefs.filterConfigured, true);
    assert.deepEqual(prefData.managerPrefs.selectedLogins, ['i.ivanov']);

    // Check isSelected / isHidden flags in /api/manager/live
    const live2 = await (await fetch(`${app.baseUrl}/api/manager/live`, {
      headers: { Authorization: `Bearer ${token}` }
    })).json();
    assert.equal(live2.engineers.find((e) => e.login === 'i.ivanov').isSelected, true);
    assert.equal(live2.engineers.find((e) => e.login === 'i.ivanov').isHidden, false);
    assert.equal(live2.engineers.find((e) => e.login === 'p.petrov').isHidden, true);

    // Add p.petrov back from hidden via addLogins
    const addResp = await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ addLogins: ['p.petrov'] })
    });
    assert.equal(addResp.status, 200);
    const addData = await addResp.json();
    assert.deepEqual(addData.managerPrefs.selectedLogins, ['i.ivanov', 'p.petrov']);
  } finally {
    await app.close();
  }
});

test('all server backend and portal JS files pass node --check syntax validation', () => {
  const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = [
    path.join(serverDir, 'src', 'db.js'),
    path.join(serverDir, 'src', 'auth.js'),
    path.join(serverDir, 'src', 'intraSync.js'),
    path.join(serverDir, 'src', 'server.js'),
    path.join(serverDir, 'public', 'portal.js')
  ];
  for (const f of files) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }
});
