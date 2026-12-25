import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCookies, signSessionCookie, verifyPassword } from '../src/auth.js';
import { PortalDb, formatLogsCsv, formatRuDateTime, sanitizeDetails } from '../src/db.js';
import { discoverManagersFromIntraUsers, isTargetEngineerAffiliation, isTestOrDummyAccount, syncIntraServiceDirectory } from '../src/intraSync.js';
import { createPortalServer } from '../src/server.js';

function startTestServer(extraOpts = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intra-portal-test-'));
  const dbPath = path.join(tmpDir, 'portal.db');
  const server = createPortalServer({
    dbPath,
    sessionSecret: 'test-session-secret-0123456789abcdef',
    adminUsername: 'reikatari',
    adminPassword: 'AdminStrongPassword!1',
    telemetryKey: '',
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
    assert.equal(mgrData.user.canSwitchToEngineer, true);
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

    // 2.12.3: tickets with statusName "Требуется документ" sent under bucket COMPLETED must still count in inWorkCount
    await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'i.ivanov',
        fio: 'Иванов Иван',
        tickets: [
          { id: 5001, name: 'Т1', statusName: 'Требуется документ', bucket: 'COMPLETED' },
          { id: 5002, name: 'Т2', statusName: 'Требуется документ', bucket: 'COMPLETED' },
          { id: 5003, name: 'Т3', statusName: 'Закрыта', bucket: 'COMPLETED' }
        ]
      })
    });
    const live3 = await (await fetch(`${app.baseUrl}/api/manager/live`, {
      headers: { Authorization: `Bearer ${token}` }
    })).json();
    const ivanov3 = live3.engineers.find((e) => e.login === 'i.ivanov');
    assert.equal(ivanov3.inWorkCount, 2);
    assert.equal(ivanov3.completedCount, 1);
  } finally {
    await app.close();
  }
});

test('2.12.1 Contractors and SC strict directory filter via UserGroups, Company hierarchy, and stale pruning', async () => {
  // 1. Affiliation matching unit assertions
  assert.equal(isTargetEngineerAffiliation('Подрядчики'), true);
  assert.equal(isTargetEngineerAffiliation('Подрядчик'), true);
  assert.equal(isTargetEngineerAffiliation('Внешние подрядные организации'), true);
  assert.equal(isTargetEngineerAffiliation('СЦ (Красноярск)'), true);
  assert.equal(isTargetEngineerAffiliation('СЦ(Санкт-Петербург)'), true);
  assert.equal(isTargetEngineerAffiliation('СЦ Москва'), true);
  assert.equal(isTargetEngineerAffiliation('СЦ-Новосибирск'), true);
  assert.equal(isTargetEngineerAffiliation('Инженер СЦ (Барнаул)'), true);
  assert.equal(isTargetEngineerAffiliation('Сервисный центр Самара'), true);

  // Must reject non-SC / non-contractor / false substring matches
  assert.equal(isTargetEngineerAffiliation('Бухгалтерия'), false);
  assert.equal(isTargetEngineerAffiliation('Аналитики'), false);
  assert.equal(isTargetEngineerAffiliation('Юрист'), false);
  assert.equal(isTargetEngineerAffiliation('Склад Москва'), false);
  assert.equal(isTargetEngineerAffiliation('Расценка работ'), false);
  assert.equal(isTargetEngineerAffiliation('Сценарий обработки'), false);
  assert.equal(isTargetEngineerAffiliation('ОСК'), false);

  // Test/dummy accounts (podrt with "-", testSC) must be rejected
  assert.equal(isTestOrDummyAccount('podrt', '-'), true);
  assert.equal(isTestOrDummyAccount('testsc', 'testSC'), true);
  assert.equal(isTestOrDummyAccount('test_eng', 'Тест'), true);
  assert.equal(isTestOrDummyAccount('89242777999', 'Бояркин Давид Алексеевич (ГПХ)'), false);
  assert.equal(isTestOrDummyAccount('r.loginov', 'Логинов Роман Евгеньевич'), false);

  // Auto-discover manager logins by FIO (e.g. quirky AD login qq2147449 for Иван Леонович)
  const discovered = discoverManagersFromIntraUsers([
    { Id: 1034, Login: 'qq2147449', Name: 'Леонович Иван Александрович', Email: 'i.leonovich@lantaservice.com' },
    { Id: 2743, Login: 'i.gorynkin', Name: 'Горынкин Игорь Викторович', Email: 'i.gorynkin@lantaservice.com' },
    { Id: 3001, Login: 'podurushin_a', Name: 'Подурушин Антон Сергеевич', Email: 'a.podurushin@lantaservice.ru' },
    { Id: 3002, Login: 'a.alexeeva', Name: 'Алексеева Анна Петровна', Email: 'a.alexeeva@lantaservice.ru' },
    { Id: 3003, Login: 'r.loginov', Name: 'Логинов Роман Евгеньевич', Email: 'r.loginov@lantaservice.ru' }
  ], [
    { username: 'i.leonovich', displayName: 'Леонович Иван' },
    { username: 'i.gorynkin', displayName: 'Горынкин Игорь' },
    { username: 'a.podurushin', displayName: 'Подурушин Антон' },
    { username: 'a.alekseeva', displayName: 'Алексеева Анна' }
  ]);
  assert.deepEqual(
    discovered.map((d) => d.username).sort(),
    ['a.alexeeva', 'i.gorynkin', 'podurushin_a', 'qq2147449']
  );

  // 2. Full syncIntraServiceDirectory simulation with UserGroups + Company ParentId hierarchy + service accounts + office staff
  const mockRequest = async (url) => {
    if (url.includes('/api/usergroup?')) {
      return {
        ok: true,
        status: 200,
        data: {
          UserGroups: [
            { Id: 10, Name: 'СЦ (Красноярск)', UserIds: [101] },
            { Id: 11, Name: 'СЦ (Санкт-Петербург)' },
            { Id: 12, Name: 'Подрядчики' },
            { Id: 13, Name: 'Бухгалтерия', UserIds: [201] },
            { Id: 14, Name: 'Аналитики', UserIds: [202] }
          ]
        }
      };
    }
    if (url.includes('/api/usergroup/11')) {
      return { ok: true, status: 200, data: { Id: 11, Name: 'СЦ (Санкт-Петербург)', UserIds: [102] } };
    }
    if (url.includes('/api/company?')) {
      return {
        ok: true,
        status: 200,
        data: {
          Companies: [
            { Id: 1, Name: 'Ланта Сервис', ParentId: 0 },
            { Id: 50, Name: 'Подрядчики', ParentId: 0 },
            { Id: 51, Name: 'К Экспресс Сервис ООО', ParentId: 50 },
            { Id: 60, Name: 'СЦ (Новосибирск)', ParentId: 1 },
            { Id: 70, Name: 'ООО Р-КЛИМАТ', ParentId: 0 }
          ]
        }
      };
    }
    if (url.includes('/api/department?')) {
      return { ok: false, status: 404, data: null, error: 'HTTP 404' };
    }
    if (url.includes('/api/task?')) {
      return { ok: true, status: 200, data: { Tasks: [], Users: [], Statuses: [] } };
    }
    if (url.includes('/api/user?')) {
      return {
        ok: true,
        status: 200,
        data: {
          Users: [
            // Matched via UserGroup 10 "СЦ (Красноярск)"
            { Id: 101, Login: 'i.krasnoyarsk', Name: 'Красноярский Иван', Email: 'i.kras@lantaservice.ru', CompanyId: 1, Post: 'Сервисный инженер' },
            // Matched via UserGroupId 11 inline "СЦ (Санкт-Петербург)"
            { Id: 102, Login: 'p.spb', Name: 'Питерский Пётр', Email: 'p.spb@lantaservice.ru', CompanyId: 1, UserGroupIds: '11', Post: 'Сервисный инженер' },
            // Matched via Company ParentId -> "Подрядчики"
            { Id: 103, Login: 'kexpress', Name: 'К Экспресс Сервис ООО', Email: 'kexpress@mail.ru', CompanyId: 51, Post: '' },
            // Matched via Company "СЦ (Новосибирск)"
            { Id: 104, Login: 's.nsk', Name: 'Новосибирский Сергей', Email: 's.nsk@lantaservice.ru', CompanyId: 60, Post: 'Инженер' },
            // Matched via Position "Инженер СЦ (Барнаул)" even if Company is root Lanta
            { Id: 105, Login: 'a.barnaul', Name: 'Барнаульский Алексей', Email: 'a.barnaul@lantaservice.ru', CompanyId: 1, Post: 'Инженер СЦ (Барнаул)' },
            // MUST BE EXCLUDED: office staff & service accounts & client & manager
            { Id: 201, Login: 'buh1', Name: 'Бухгалтер Ольга', Email: 'buh1@lantaservice.ru', CompanyId: 1, UserGroupIds: '13', Post: 'Главный бухгалтер' },
            { Id: 202, Login: 'a.arshinov', Name: 'Аналитики', Email: 'a@lantaservice.com', CompanyId: 1, UserGroupIds: '14', Post: 'Аналитик' },
            { Id: 203, Login: 'api.o', Name: 'API_observer', Email: 'api.o@lantaservice.ru', CompanyId: 1, Post: '' },
            { Id: 204, Login: 'bradminneftm', Name: 'Bradmin', Email: 'bradminneftm@lantaservice.com', CompanyId: 1, Post: '' },
            { Id: 205, Login: 'ls', Name: 'ls_lantaservice.com', Email: 'ls@lantaservice.com', CompanyId: 1, Post: '' },
            { Id: 206, Login: 'metro', Name: 'MetroLanta', Email: 'metro@lantaservice.com', CompanyId: 1, Post: '' },
            { Id: 207, Login: 'n8n', Name: 'n8n_handler', Email: 'n8n@lantaservice.ru', CompanyId: 1, Post: '' },
            { Id: 208, Login: 'client.user', Name: 'Клиент Р-Климат', Email: 'client@rklimat.ru', CompanyId: 70, Post: '' },
            { Id: 209, Login: 'k.vorobeva', Name: 'Воробьева Ксения', Email: 'k.vorobeva@lantaservice.ru', CompanyId: 60, Post: 'Менеджер' },
            { Id: 210, Login: 'podrt', Name: '-', Email: '', CompanyId: 50, Post: '' },
            { Id: 211, Login: 'testsc', Name: 'testSC', Email: '', CompanyId: 60, Post: '' }
          ]
        }
      };
    }
    return { ok: false, status: 404, data: null, error: 'HTTP 404' };
  };

  const syncRes = await syncIntraServiceDirectory({
    basicAuth: 'dGVzdDp0ZXN0',
    excludedLogins: new Set(['k.vorobeva']),
    requestFn: mockRequest
  });

  assert.equal(syncRes.ok, true);
  const logins = syncRes.engineers.map((e) => e.login).sort();
  assert.deepEqual(logins, ['a.barnaul', 'i.krasnoyarsk', 'kexpress', 'p.spb', 's.nsk']);
  assert.equal(syncRes.engineers.find((e) => e.login === 'i.krasnoyarsk').department, 'СЦ (Красноярск)');
  assert.equal(syncRes.engineers.find((e) => e.login === 'p.spb').department, 'СЦ (Санкт-Петербург)');
  assert.equal(syncRes.engineers.find((e) => e.login === 'kexpress').department, 'Подрядчики');
  assert.equal(syncRes.engineers.find((e) => e.login === 's.nsk').department, 'СЦ (Новосибирск)');
  assert.equal(syncRes.diagnostics.matchedGroups.length, 3);
  assert.equal(syncRes.diagnostics.matchedCompanies.length, 3);
});

test('2.13.1 GET /api/manager/geo-history strictly enforces scope=mine (empty team returns 0 points)', async () => {
  const app = await startTestServer({
    managers: [{ username: 'k.vorobeva', displayName: 'Воробьева Ксения Константиновна' }],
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
    syncIntraDirectory: async () => ({
      ok: true,
      rawUserCount: 2,
      engineers: [
        { login: 'eng.alpha', fio: 'Альфа Инженер', intraUserId: 101, department: 'Подрядчики', position: '', tickets: [] },
        { login: 'eng.beta', fio: 'Бета Инженер', intraUserId: 102, department: 'Подрядчики', position: '', tickets: [] }
      ]
    })
  });
  try {
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'eng.alpha', fio: 'Альфа Инженер', lat: 55.75, lon: 37.61, address: 'Москва' })
    });
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'eng.beta', fio: 'Бета Инженер', lat: 56.01, lon: 92.85, address: 'Красноярск' })
    });

    const authResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'k.vorobeva', password: 'IntraPass!1' })
    });
    const { token } = await authResp.json();

    // 1. No engineers in Мои -> scope=mine MUST return 0 points
    const mineEmptyResp = await fetch(`${app.baseUrl}/api/manager/geo-history?scope=mine`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(mineEmptyResp.status, 200);
    const mineEmpty = await mineEmptyResp.json();
    assert.equal(mineEmpty.items.length, 0);

    // 2. scope=all returns both engineers' GPS history
    const allResp = await fetch(`${app.baseUrl}/api/manager/geo-history?scope=all`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const allData = await allResp.json();
    assert.equal(allData.items.length, 2);

    // 3. Add eng.alpha to Мои -> scope=mine returns ONLY eng.alpha
    await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['eng.alpha'] })
    });
    const mineAlphaResp = await fetch(`${app.baseUrl}/api/manager/geo-history?scope=mine`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const mineAlpha = await mineAlphaResp.json();
    assert.equal(mineAlpha.items.length, 1);
    assert.equal(mineAlpha.items[0].login, 'eng.alpha');
  } finally {
    await app.close();
  }
});

test('2.13.4 OCR layout learning DB saves variable positions for Test-List/Config-List/AVR and ranks by model/brand', async () => {
  const app = await startTestServer();
  try {
    // 1. Learn Kyocera ECOSYS M2040dn TEST_LIST + CONFIG_LIST variable layouts
    const learn1 = await fetch(`${app.baseUrl}/api/ocr/learn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'm.petukhov',
        ticketId: 742332,
        printerModel: 'Kyocera ECOSYS M2040dn',
        platform: 'android',
        appVersion: '2.13.4',
        items: [
          {
            docType: 'TEST_LIST',
            fieldType: 'COUNTER_BW',
            value: '48215',
            source: 'manual_matched',
            anchorLabel: 'Total Impressions',
            labelRel: 'LEFT',
            bbox: { x: 0.62, y: 0.34, w: 0.14, h: 0.03 }
          },
          {
            docType: 'CONFIG_LIST',
            fieldType: 'SERIAL_NUMBER',
            value: 'VCS8X12345',
            source: 'auto',
            anchorLabel: 'Machine Serial Number',
            labelRel: 'ABOVE',
            bbox: { x: 0.12, y: 0.78, w: 0.22, h: 0.03 }
          }
        ]
      })
    });
    assert.equal(learn1.status, 200);
    const l1 = await learn1.json();
    assert.equal(l1.ok, true);
    assert.equal(l1.saved, 2);
    assert.equal(l1.modelKey, 'kyocera ecosys m2040dn');
    assert.equal(l1.brandKey, 'kyocera');

    // 2. Second confirmation averages bbox and increments confirmCount
    const learn2 = await fetch(`${app.baseUrl}/api/ocr/learn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'i.ivanov',
        ticketId: 742400,
        printerModel: 'Kyocera ECOSYS M2040dn',
        platform: 'ios',
        appVersion: '2.13.4',
        items: [
          {
            docType: 'TEST_LIST',
            fieldType: 'COUNTER_BW',
            value: '49100',
            source: 'auto',
            anchorLabel: 'Total Impressions',
            labelRel: 'LEFT',
            bbox: { x: 0.66, y: 0.36, w: 0.14, h: 0.03 }
          }
        ]
      })
    });
    assert.equal(learn2.status, 200);

    // 3. Query exact model -> returns exact_model with confirmCount=2 and averaged bbox
    const qExact = await fetch(`${app.baseUrl}/api/ocr/templates?model=${encodeURIComponent('Kyocera ECOSYS M2040dn')}`);
    assert.equal(qExact.status, 200);
    const dExact = await qExact.json();
    assert.equal(dExact.ok, true);
    assert.equal(dExact.templates.length, 2);
    const bwTpl = dExact.templates.find((t) => t.docType === 'TEST_LIST' && t.fieldType === 'COUNTER_BW');
    assert.equal(bwTpl.matchKind, 'exact_model');
    assert.equal(bwTpl.confirmCount, 2);
    assert.ok(Math.abs(bwTpl.bbox.x - 0.64) < 0.005);

    // 4. Query another Kyocera model -> falls back to brand match
    const qBrand = await fetch(`${app.baseUrl}/api/ocr/templates?model=${encodeURIComponent('Kyocera TASKalfa 2553ci')}&docType=CONFIG_LIST`);
    const dBrand = await qBrand.json();
    assert.equal(dBrand.templates.length, 1);
    assert.equal(dBrand.templates[0].matchKind, 'brand');
    assert.equal(dBrand.templates[0].anchorLabel, 'Machine Serial Number');
  } finally {
    await app.close();
  }
});

test('2.14.0 TELEMETRY_KEY enforcement accepts valid key or authenticated Bearer session and rejects missing/wrong key with 401', async () => {
  const secret = 'test-session-secret-0123456789abcdef';
  const app = await startTestServer({ telemetryKey: 'tel-secret-key-2140', sessionSecret: secret });
  try {
    const body = JSON.stringify({
      eventType: 'PING',
      level: 'info',
      login: 'eng.one',
      fio: 'Инженер Один',
      message: 'ok'
    });
    const noKey = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });
    assert.equal(noKey.status, 401);

    const wrongKey = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telemetry-Key': 'wrong-key' },
      body
    });
    assert.equal(wrongKey.status, 401);

    const okKey = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telemetry-Key': 'tel-secret-key-2140' },
      body
    });
    assert.equal(okKey.status, 200);

    const engToken = signSessionCookie({ username: 'eng.one', displayName: 'Инженер Один', role: 'engineer' }, secret);
    const okBearer = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${engToken}` },
      body
    });
    assert.equal(okBearer.status, 200);

    const noKeyOcr = await fetch(`${app.baseUrl}/api/ocr/templates?model=kyocera`);
    assert.equal(noKeyOcr.status, 401);

    const okBearerOcr = await fetch(`${app.baseUrl}/api/ocr/templates?model=kyocera`, {
      headers: { Authorization: `Bearer ${engToken}` }
    });
    assert.equal(okBearerOcr.status, 200);
  } finally {
    await app.close();
  }
});

test('2.14.0 RBAC blocks engineer role from /api/manager/* with 403 and manager login returns canSwitchToEngineer=true', async () => {
  const secret = 'test-session-secret-0123456789abcdef';
  const app = await startTestServer({
    sessionSecret: secret,
    managers: [
      { username: 'k.vorobeva', displayName: 'Воробьева Ксения' }
    ],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'k.vorobeva' && password === 'IntraPass!1') {
        return { ok: true, status: 200, userId: 77, login: 'k.vorobeva', displayName: 'Воробьева Ксения' };
      }
      return { ok: false, status: 401, error: 'Неверный логин или пароль' };
    }
  });
  try {
    const engToken = signSessionCookie({ username: 'eng.worker', displayName: 'Инженер', role: 'engineer' }, secret);
    for (const urlPath of ['/api/manager/live', '/api/manager/engineers', '/api/manager/geo-history', '/api/manager/preferences']) {
      const resp = await fetch(`${app.baseUrl}${urlPath}`, {
        headers: { Authorization: `Bearer ${engToken}` }
      });
      assert.equal(resp.status, 403, `Expected 403 for engineer on ${urlPath}`);
    }

    const mgrLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'k.vorobeva', password: 'IntraPass!1' })
    });
    assert.equal(mgrLogin.status, 200);
    const mgrData = await mgrLogin.json();
    assert.equal(mgrData.user.role, 'manager');
    assert.equal(mgrData.user.canSwitchToEngineer, true);

    // Malformed Cookie header must not crash with HTTP 500
    assert.deepEqual(parseCookies('a=%ZZ; ok=hello%20world'), { a: '%ZZ', ok: 'hello world' });
    const badCookieResp = await fetch(`${app.baseUrl}/api/auth/me`, {
      headers: { Cookie: 'a=%ZZ; intra_portal_sid=%E0%A4%A' }
    });
    assert.equal(badCookieResp.status, 401);

    // Malformed scrypt hash must return false instead of throwing
    assert.equal(verifyPassword('secret', 'scrypt$salt$zzzz'), false);
    assert.equal(verifyPassword('secret', 'scrypt$salt$abc'), false);
    assert.equal(verifyPassword('secret', 'scrypt$salt$'), false);
  } finally {
    await app.close();
  }
});

test('2.14.0 SQL past-date filtering, OCR template brand/model SQL filtering, CSV formula neutralization, hidden ticket stripping, transaction safety, and pruneOldRecords', async () => {
  const db = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
  try {
    // 1. Nested transaction check: upsertDirectoryEngineers seeding tickets must not throw
    const seeded = db.upsertDirectoryEngineers([
      {
        login: 'Eng.Hidden',
        fio: 'Скрытый Инженер',
        department: 'Подрядчики',
        tickets: [
          { id: 101, name: 'Заявка 1', statusName: 'В работе', bucket: 'IN_WORK', isOverdue: true },
          { id: 102, name: 'Заявка 2', statusName: 'Закрыта', bucket: 'COMPLETED', isOverdue: false }
        ]
      }
    ], Date.now(), { pruneStale: false });
    assert.equal(seeded, 1);

    // 2. isHidden engineer tickets stripped while counts remain intact
    db.saveManagerPrefs('mgr1', { filterConfigured: true, selectedLogins: ['eng.other'] });
    const snap = db.getLiveSnapshot(Date.now(), { managerLogin: 'mgr1' });
    const hiddenEng = snap.find((e) => e.login === 'eng.hidden');
    assert.ok(hiddenEng);
    assert.equal(hiddenEng.isHidden, true);
    assert.equal(hiddenEng.ticketsStripped, true);
    assert.deepEqual(hiddenEng.tickets, []);
    assert.equal(hiddenEng.inWorkCount, 1);
    assert.equal(hiddenEng.overdueCount, 1);
    assert.equal(hiddenEng.completedCount, 1);

    // 3. Past-date SQL filtering when newer rows exceed limit
    const pastMs = Date.UTC(2026, 0, 10, 9, 0, 0); // 10.01.2026 12:00 MSK
    const newerBaseMs = Date.UTC(2026, 11, 20, 9, 0, 0);
    db.insertGeo({ login: 'Mixed.User', lat: 55.7, lon: 37.6, address: 'PastGeo', timestampMs: pastMs });
    db.insertLog({ login: 'Mixed.User', eventType: 'OLD_EVT', level: 'info', message: 'PastLog', timestampMs: pastMs });
    for (let i = 0; i < 15; i++) {
      db.insertGeo({ login: 'mixed.user', lat: 55.7, lon: 37.6, address: `NewGeo${i}`, timestampMs: newerBaseMs + i * 1000 });
      db.insertLog({ login: 'mixed.user', eventType: 'NEW_EVT', level: 'info', message: `NewLog${i}`, timestampMs: newerBaseMs + i * 1000 });
    }
    const geoPast = db.queryGeoHistory({ login: 'MIXED.USER', date: '2026-01-10', limit: 5 });
    assert.equal(geoPast.length, 1);
    assert.equal(geoPast[0].address, 'PastGeo');
    const logPast = db.queryLogs({ login: 'MIXED.USER', date: '2026-01-10', limit: 5 });
    assert.equal(logPast.length, 1);
    assert.equal(logPast[0].message, 'PastLog');

    // 4. OCR template SQL filtering ensures unrelated popular brand rows do not crowd out requested model/brand
    for (let i = 0; i < 420; i++) {
      db.saveOcrLearningBatch({
        printerModel: `HP LaserJet ${1000 + i}`,
        items: [{ docType: 'TEST_LIST', fieldType: 'COUNTER_BW', value: String(i + 1), anchorLabel: `HP Anchor ${i}` }]
      });
    }
    db.saveOcrLearningBatch({
      printerModel: 'Kyocera ECOSYS P2040dn',
      items: [{ docType: 'TEST_LIST', fieldType: 'COUNTER_BW', value: '999', anchorLabel: 'Kyocera Total' }]
    });
    const kyoRes = db.queryOcrTemplates({ model: 'Kyocera TASKalfa 2553ci', docType: 'TEST_LIST', limit: 10 });
    assert.ok(kyoRes.templates.some((t) => t.anchorLabel === 'Kyocera Total'));

    // 5. CSV formula injection neutralization
    const csv = formatLogsCsv([
      { createdText: '25.12.2026 10:00', level: 'info', eventType: 'TEST', login: '=1+1', fio: '+cmd', platform: '-1', appVersion: '@SUM(A1)', message: '\tTab', detailsJson: '' }
    ]);
    assert.ok(csv.includes('"\'=1+1"'));
    assert.ok(csv.includes('"\'+cmd"'));
    assert.ok(csv.includes('"\'-1"'));
    assert.ok(csv.includes('"\'@SUM(A1)"'));
    assert.ok(csv.includes('"\'\tTab"'));

    // 6. pruneOldRecords deletes old rows and preserves recent rows
    const refNow = Date.UTC(2026, 11, 25, 12, 0, 0);
    const oldLogMs = refNow - 100 * 24 * 60 * 60_000;
    const recentLogMs = refNow - 10 * 24 * 60 * 60_000;
    const oldGeoMs = refNow - 200 * 24 * 60 * 60_000;
    const recentGeoMs = refNow - 100 * 24 * 60 * 60_000;
    const db2 = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
    try {
      db2.insertLog({ login: 'u1', eventType: 'OLD', level: 'info', message: 'old', timestampMs: oldLogMs });
      db2.insertLog({ login: 'u1', eventType: 'NEW', level: 'info', message: 'new', timestampMs: recentLogMs });
      db2.insertGeo({ login: 'u1', lat: 55.7, lon: 37.6, address: 'old', timestampMs: oldGeoMs });
      db2.insertGeo({ login: 'u1', lat: 55.7, lon: 37.6, address: 'new', timestampMs: recentGeoMs });
      db2.db.prepare(`
        INSERT INTO ocr_extractions (doc_type, field_type, value, created_ms, created_text)
        VALUES ('TEST_LIST', 'COUNTER_BW', '100', ?, 'old'),
               ('TEST_LIST', 'COUNTER_BW', '200', ?, 'new')
      `).run(oldLogMs, recentLogMs);

      const pruned = db2.pruneOldRecords({ logRetentionDays: 90, ocrRetentionDays: 90, geoRetentionDays: 180, nowMs: refNow });
      assert.equal(pruned.logsDeleted, 1);
      assert.equal(pruned.ocrDeleted, 1);
      assert.equal(pruned.geoDeleted, 1);
      assert.equal(db2.queryLogs({ limit: 10 }).length, 1);
      assert.equal(db2.queryGeoHistory({ limit: 10 }).length, 1);
      assert.equal(db2.db.prepare('SELECT COUNT(*) AS cnt FROM ocr_extractions').get().cnt, 1);
    } finally {
      db2.close();
    }
  } finally {
    db.close();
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
