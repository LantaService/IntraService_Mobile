import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { isExcludedEngineerIdentity, parseCookies, signSessionCookie, verifyPasswordAsync } from '../src/auth.js';
import { PortalDb, classifyTicketStatus, formatLogsCsv, formatRuDateTime, resolveStatsPeriod, sanitizeDetails } from '../src/db.js';
import { discoverManagersFromIntraUsers, isTargetEngineerAffiliation, isTestOrDummyAccount, parseIntraDateMs, syncIntraServiceDirectory } from '../src/intraSync.js';
import { createPortalServer, isServerEntrypoint } from '../src/server.js';
import { buildXlsxWorkbook, sanitizeXlsxCellText } from '../src/xlsxBuilder.js';

function readZipEntries(buf) {
  const entries = new Map();
  let pos = 0;
  while (pos + 30 <= buf.length) {
    const sig = buf.readUInt32LE(pos);
    if (sig !== 0x04034b50) break;
    const method = buf.readUInt16LE(pos + 8);
    const compSize = buf.readUInt32LE(pos + 18);
    const nameLen = buf.readUInt16LE(pos + 26);
    const extraLen = buf.readUInt16LE(pos + 28);
    const nameStart = pos + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = buf.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const compData = buf.subarray(dataStart, dataStart + compSize);
    const raw = method === 8 ? zlib.inflateRawSync(compData) : compData;
    entries.set(name, raw.toString('utf8'));
    pos = dataStart + compSize;
  }
  return entries;
}

function startTestServer(extraOpts = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intra-portal-test-'));
  const dbPath = path.join(tmpDir, 'portal.db');
  const server = createPortalServer({
    dbPath,
    sessionSecret: 'test-session-secret-0123456789abcdef',
    adminUsername: 'admin_demo',
    adminPassword: 'AdminStrongPassword!1',
    telemetryKey: '',
    allowAnonymousTelemetry: true,
    managers: [
      { username: 'mgr_demo', password: 'ManagerPassword!1', displayName: 'Менеджер Демо' }
    ],
    tzOffsetMinutes: 180,
    ...extraOpts
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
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

test('formatRuDateTime formats Moscow dd.MM.yyyy HH:mm and sanitizeDetails strips secrets without false positives', () => {
  // 2026-12-08T06:05:00Z + 180 min = 08.12.2026 09:05 MSK
  const utcMs = Date.UTC(2026, 11, 8, 6, 5, 0);
  assert.equal(formatRuDateTime(utcMs, 180), '08.12.2026 09:05');

  const clean = sanitizeDetails({
    password: 'hidden',
    pwd: 'hidden2',
    userPwd: 'hidden3',
    Authorization: 'Basic 123',
    basicAuth: 'Basic 456',
    token: 'tok',
    session: 'sess',
    userSid: 'sid123',
    apiKey: 'api123',
    telemetry_key: 'tk123',
    private_key: 'pk123',
    nested: {
      cookieSecret: 'c',
      errorCode: 'CORS_BLOCKED',
      docType: 'TEST_LIST',
      bucketKey: 'IN_WORK',
      resident: 'zone-1'
    },
    diag: 'TIMEOUT_26s'
  });
  assert.deepEqual(clean, {
    nested: {
      errorCode: 'CORS_BLOCKED',
      docType: 'TEST_LIST',
      bucketKey: 'IN_WORK',
      resident: 'zone-1'
    },
    diag: 'TIMEOUT_26s'
  });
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
        login: 'engineer_demo_1',
        fio: 'Иванов Иван Иванович',
        platform: 'pwa-ios',
        appVersion: '2.15.0',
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
        login: 'engineer_demo_1',
        fio: 'Иванов Иван Иванович',
        lat: 55.7558,
        lon: 37.6173,
        accuracy: 12,
        address: 'Москва, ул. Тестовая, 1',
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
        login: 'engineer_demo_1',
        fio: 'Иванов Иван Иванович',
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
      body: JSON.stringify({ username: 'mgr_demo', password: 'ManagerPassword!1' })
    });
    assert.equal(mgrLogin.status, 200);
    const mgrCookie = mgrLogin.headers.get('set-cookie').split(';')[0];

    const liveResp = await fetch(`${app.baseUrl}/api/manager/live`, { headers: { Cookie: mgrCookie } });
    assert.equal(liveResp.status, 200);
    const liveData = await liveResp.json();
    assert.equal(liveData.engineers.length, 1);
    assert.equal(liveData.engineers[0].login, 'engineer_demo_1');
    assert.equal(liveData.engineers[0].lastGeoText, '08.12.2026 10:15');
    assert.equal(liveData.engineers[0].inWorkCount, 1);

    const histResp = await fetch(`${app.baseUrl}/api/manager/geo-history?login=engineer_demo_1`, {
      headers: { Cookie: mgrCookie }
    });
    assert.equal(histResp.status, 200);
    const histData = await histResp.json();
    assert.equal(histData.items.length, 1);
    assert.equal(histData.items[0].createdText, '08.12.2026 10:15');
    assert.equal(histData.items[0].address, 'Москва, ул. Тестовая, 1');

    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`, { headers: { Cookie: mgrCookie } })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs.csv`, { headers: { Cookie: mgrCookie } })).status, 403);

    // 6. Admin login -> full access to /api/admin/logs and /api/admin/logs.csv with redacted secrets
    const admLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin_demo', password: 'AdminStrongPassword!1' })
    });
    assert.equal(admLogin.status, 200);
    const admCookie = admLogin.headers.get('set-cookie').split(';')[0];

    const logsResp = await fetch(`${app.baseUrl}/api/admin/logs?login=engineer_demo_1`, {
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
    assert.ok(csvText.includes('engineer_demo_1'));
    assert.ok(csvText.includes('08.12.2026 10:15'));
  } finally {
    await app.close();
  }
});

test('POST /api/app-auth supports IntraService-backed managers/admins, standalone VPS accounts, Bearer RBAC, and engineers', async () => {
  const app = await startTestServer({
    adminIntraLogins: ['admin_intra_demo'],
    managers: [
      { username: 'mgr_demo', password: 'ManagerPassword!1', displayName: 'Менеджер Демо' },
      { username: 'mgr_intra_demo', displayName: 'Сидорова Анна Ивановна' }
    ],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'mgr_intra_demo' && password === 'IntraPass!1') {
        return { ok: true, status: 200, userId: 77, login: 'mgr_intra_demo', displayName: 'Сидорова Анна Ивановна' };
      }
      if (login === 'admin_intra_demo' && password === 'AdminIntra!1') {
        return { ok: true, status: 200, userId: 1, login: 'admin_intra_demo', displayName: 'Главный Администратор' };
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
    assert.equal(cfg.version, '2.20.0');

    // 2. IntraService-backed manager (no local VPS password stored)
    const mgrAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_intra_demo', password: 'IntraPass!1' })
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
      body: JSON.stringify({ login: 'mgr_intra_demo', password: 'WrongPassword' })
    });
    assert.equal(badMgr.status, 401);

    // 3. IntraService-backed admin -> canSwitchToEngineer=true + Bearer access to /api/admin/logs
    const admAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'admin_intra_demo', password: 'AdminIntra!1' })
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
      body: JSON.stringify({ login: 'mgr_demo', password: 'ManagerPassword!1' })
    });
    assert.equal(vpsMgr.status, 200);
    const vpsMgrData = await vpsMgr.json();
    assert.equal(vpsMgrData.role, 'manager');
    assert.equal(vpsMgrData.authMode, 'vps');
    assert.ok(vpsMgrData.token);

    // 5. Email login (mgr_intra_demo@example.test) matches configured manager username (mgr_intra_demo)
    const emailMgrAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_intra_demo@example.test', password: 'IntraPass!1' })
    });
    assert.equal(emailMgrAuth.status, 200);
    const emailMgrData = await emailMgrAuth.json();
    assert.equal(emailMgrData.role, 'manager');
    assert.equal(emailMgrData.authMode, 'intraservice');
    assert.ok(emailMgrData.token);

    const portalEmailLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mgr_intra_demo@example.test', password: 'IntraPass!1' })
    });
    assert.equal(portalEmailLogin.status, 200);
    const portalEmailData = await portalEmailLogin.json();
    assert.equal(portalEmailData.user?.role, 'manager');

    // 6. Regular engineer -> role='engineer', token=null
    const engAuth = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'engineer_demo_1', password: 'SomePassword' })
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
      { username: 'mgr_intra_demo', displayName: 'Сидорова Анна Ивановна' }
    ],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'mgr_intra_demo' && password === 'IntraPass!1') {
        return {
          ok: true,
          status: 200,
          userId: 77,
          companyId: 10,
          basicAuth: Buffer.from('mgr_intra_demo:IntraPass!1').toString('base64'),
          login: 'mgr_intra_demo',
          displayName: 'Сидорова Анна Ивановна'
        };
      }
      return { ok: false, status: 401, error: 'Неверный логин' };
    },
    syncIntraDirectory: async ({ excludedLogins }) => {
      assert.equal(excludedLogins.has('mgr_intra_demo'), true);
      return {
        ok: true,
        isComplete: true,
        rawUserCount: 4,
        engineers: [
          { login: 'engineer_demo_1', fio: 'Иванов Иван Иванович', intraUserId: 101, department: 'ОТС Москва', position: 'Инженер', tickets: [] },
          { login: 'engineer_demo_2', fio: 'Петров Петр Петрович', intraUserId: 102, department: 'ОТС СПб', position: 'СИ', tickets: [] },
          { login: 'engineer_demo_3', fio: 'Смирнов Сергей Сергеевич', intraUserId: 103, department: 'ОТС Екб', position: 'Инженер', tickets: [] }
        ]
      };
    }
  });
  try {
    // Telemetry from manager (both short and email) must NOT create engineer rows
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_intra_demo', fio: 'Сидорова Анна', lat: 55.75, lon: 37.61 })
    });
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_intra_demo@example.test', fio: '', lat: 55.76, lon: 37.62 })
    });
    // Engineer telemetry with email should canonicalize to short login
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'engineer_demo_1@example.test', fio: 'Иванов Иван Иванович', lat: 55.75, lon: 37.61, address: 'Москва' })
    });

    // Manager logs in with email -> triggers IntraService directory sync
    const loginResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_intra_demo@example.test', password: 'IntraPass!1' })
    });
    assert.equal(loginResp.status, 200);
    const loginData = await loginResp.json();
    assert.equal(loginData.role, 'manager');
    const token = loginData.token;

    // Live snapshot shows all 3 engineers (NO mgr_intra_demo, NO duplicates) and has both online & isOnline
    const live1Resp = await fetch(`${app.baseUrl}/api/manager/live`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(live1Resp.status, 200);
    const live1 = await live1Resp.json();
    const logins1 = live1.engineers.map((e) => e.login).sort();
    assert.deepEqual(logins1, ['engineer_demo_1', 'engineer_demo_2', 'engineer_demo_3']);
    const eng1 = live1.engineers.find((e) => e.login === 'engineer_demo_1');
    assert.equal(eng1.online, true);
    assert.equal(eng1.isOnline, true);
    assert.equal(eng1.lastLat, 55.75);
    assert.equal(live1.managerPrefs.filterConfigured, false);

    // Manager selects engineer_demo_1 as their own engineer and hides the rest
    const prefResp = await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['engineer_demo_1'] })
    });
    assert.equal(prefResp.status, 200);
    const prefData = await prefResp.json();
    assert.equal(prefData.managerPrefs.filterConfigured, true);
    assert.deepEqual(prefData.managerPrefs.selectedLogins, ['engineer_demo_1']);

    // Check isSelected / isHidden flags in /api/manager/live
    const live2 = await (await fetch(`${app.baseUrl}/api/manager/live`, {
      headers: { Authorization: `Bearer ${token}` }
    })).json();
    assert.equal(live2.engineers.find((e) => e.login === 'engineer_demo_1').isSelected, true);
    assert.equal(live2.engineers.find((e) => e.login === 'engineer_demo_1').isHidden, false);
    assert.equal(live2.engineers.find((e) => e.login === 'engineer_demo_2').isHidden, true);

    // Add engineer_demo_2 back from hidden via addLogins
    const addResp = await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ addLogins: ['engineer_demo_2'] })
    });
    assert.equal(addResp.status, 200);
    const addData = await addResp.json();
    assert.deepEqual(addData.managerPrefs.selectedLogins, ['engineer_demo_1', 'engineer_demo_2']);

    // Tickets with statusName "Требуется документ" sent under bucket COMPLETED must still count in inWorkCount
    await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'engineer_demo_1',
        fio: 'Иванов Иван Иванович',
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
    const eng1Updated = live3.engineers.find((e) => e.login === 'engineer_demo_1');
    assert.equal(eng1Updated.inWorkCount, 2);
    assert.equal(eng1Updated.completedCount, 1);
  } finally {
    await app.close();
  }
});

test('2.12.1 Contractors and SC strict directory filter via UserGroups, Company hierarchy, EXTRA_SYSTEM_LOGINS, and stale pruning', async () => {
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
  assert.equal(isTargetEngineerAffiliation('Отдел кадров'), false);

  // Test/dummy accounts and EXTRA_SYSTEM_LOGINS must be rejected
  assert.equal(isTestOrDummyAccount('dummy_dash', '-'), true);
  assert.equal(isTestOrDummyAccount('testsc', 'testSC'), true);
  assert.equal(isTestOrDummyAccount('test_eng', 'Тест'), true);
  assert.equal(
    isTestOrDummyAccount('svc_custom_sync', 'Синхронизатор', { extraSystemLogins: new Set(['svc_custom_sync']) }),
    true
  );
  assert.equal(isTestOrDummyAccount('79000000001', 'Кузнецов Алексей Николаевич'), false);
  assert.equal(isTestOrDummyAccount('engineer_demo_1', 'Иванов Иван Иванович'), false);

  // Auto-discover manager logins by FIO (e.g. AD login u_demo_01 for Дмитрий Соколов)
  const discovered = discoverManagersFromIntraUsers([
    { Id: 1034, Login: 'u_demo_01', Name: 'Соколов Дмитрий Андреевич', Email: 'sokolov@example.test' },
    { Id: 2743, Login: 'mgr_demo_2', Name: 'Морозов Игорь Викторович', Email: 'morozov@example.test' },
    { Id: 3001, Login: 'mgr_demo_3', Name: 'Волков Антон Сергеевич', Email: 'volkov@example.test' },
    { Id: 3002, Login: 'mgr_demo_4', Name: 'Орлова Анна Петровна', Email: 'orlova@example.test' },
    { Id: 3003, Login: 'engineer_demo_1', Name: 'Иванов Иван Иванович', Email: 'ivanov@example.test' }
  ], [
    { username: 'd.sokolov', displayName: 'Соколов Дмитрий' },
    { username: 'i.morozov', displayName: 'Морозов Игорь' },
    { username: 'a.volkov', displayName: 'Волков Антон' },
    { username: 'a.orlova', displayName: 'Орлова Анна' }
  ]);
  assert.deepEqual(
    discovered.map((d) => d.username).sort(),
    ['mgr_demo_2', 'mgr_demo_3', 'mgr_demo_4', 'u_demo_01']
  );

  // 2. Full syncIntraServiceDirectory simulation with UserGroups + Company ParentId hierarchy + service accounts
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
            { Id: 1, Name: 'Тестовая Организация', ParentId: 0 },
            { Id: 50, Name: 'Подрядчики', ParentId: 0 },
            { Id: 51, Name: 'ООО Альфа Сервис', ParentId: 50 },
            { Id: 60, Name: 'СЦ (Новосибирск)', ParentId: 1 },
            { Id: 70, Name: 'ООО Тест Клиент', ParentId: 0 }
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
            { Id: 101, Login: 'eng_kras_demo', Name: 'Васильев Василий', Email: 'vasiliev@example.test', CompanyId: 1, Post: 'Сервисный инженер' },
            { Id: 102, Login: 'eng_spb_demo', Name: 'Николаев Николай', Email: 'nikolaev@example.test', CompanyId: 1, UserGroupIds: '11', Post: 'Сервисный инженер' },
            { Id: 103, Login: 'contractor_demo', Name: 'ООО Альфа Сервис', Email: 'contractor@example.test', CompanyId: 51, Post: '' },
            { Id: 104, Login: 'eng_nsk_demo', Name: 'Федоров Федор', Email: 'fedorov@example.test', CompanyId: 60, Post: 'Инженер' },
            { Id: 105, Login: 'eng_brn_demo', Name: 'Павлов Павел', Email: 'pavlov@example.test', CompanyId: 1, Post: 'Инженер СЦ (Барнаул)' },
            // MUST BE EXCLUDED: office staff & generic/extra system accounts & client & manager
            { Id: 201, Login: 'office_buh_demo', Name: 'Бухгалтер Ольга', Email: 'buh@example.test', CompanyId: 1, UserGroupIds: '13', Post: 'Главный бухгалтер' },
            { Id: 202, Login: 'analyst_demo', Name: 'Аналитики', Email: 'analyst@example.test', CompanyId: 1, UserGroupIds: '14', Post: 'Аналитик' },
            { Id: 203, Login: 'api_observer', Name: 'API Observer', Email: 'obs@example.test', CompanyId: 1, Post: '' },
            { Id: 204, Login: 'svc_extra_bot', Name: 'Extra Bot', Email: 'bot@example.test', CompanyId: 1, Post: '' },
            { Id: 205, Login: 'webhook_handler', Name: 'Webhook Handler', Email: 'hook@example.test', CompanyId: 1, Post: '' },
            { Id: 206, Login: 'client_demo', Name: 'Представитель ООО Тест Клиент', Email: 'client@example.test', CompanyId: 70, Post: '' },
            { Id: 207, Login: 'mgr_intra_demo', Name: 'Сидорова Анна', Email: 'sidorova@example.test', CompanyId: 60, Post: 'Менеджер' },
            { Id: 208, Login: 'dummy_dash', Name: '-', Email: '', CompanyId: 50, Post: '' },
            { Id: 209, Login: 'testsc', Name: 'testSC', Email: '', CompanyId: 60, Post: '' }
          ]
        }
      };
    }
    return { ok: false, status: 404, data: null, error: 'HTTP 404' };
  };

  const syncRes = await syncIntraServiceDirectory({
    basicAuth: 'dGVzdDp0ZXN0',
    excludedLogins: new Set(['mgr_intra_demo']),
    extraSystemLogins: new Set(['svc_extra_bot']),
    requestFn: mockRequest
  });

  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.isComplete, true);
  assert.equal(syncRes.partialFailure, false);
  const logins = syncRes.engineers.map((e) => e.login).sort();
  assert.deepEqual(logins, ['contractor_demo', 'eng_brn_demo', 'eng_kras_demo', 'eng_nsk_demo', 'eng_spb_demo']);
  assert.equal(syncRes.engineers.find((e) => e.login === 'eng_kras_demo').department, 'СЦ (Красноярск)');
  assert.equal(syncRes.engineers.find((e) => e.login === 'eng_spb_demo').department, 'СЦ (Санкт-Петербург)');
  assert.equal(syncRes.engineers.find((e) => e.login === 'contractor_demo').department, 'Подрядчики');
  assert.equal(syncRes.engineers.find((e) => e.login === 'eng_nsk_demo').department, 'СЦ (Новосибирск)');
  assert.equal(syncRes.diagnostics.matchedGroups.length, 3);
  assert.equal(syncRes.diagnostics.matchedCompanies.length, 3);
});

test('2.13.1 GET /api/manager/geo-history strictly enforces scope=mine (empty team returns 0 points)', async () => {
  const app = await startTestServer({
    managers: [{ username: 'mgr_intra_demo', displayName: 'Сидорова Анна Ивановна' }],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'mgr_intra_demo' && password === 'IntraPass!1') {
        return {
          ok: true,
          status: 200,
          userId: 77,
          companyId: 10,
          basicAuth: Buffer.from('mgr_intra_demo:IntraPass!1').toString('base64'),
          login: 'mgr_intra_demo',
          displayName: 'Сидорова Анна Ивановна'
        };
      }
      return { ok: false, status: 401, error: 'Неверный логин' };
    },
    syncIntraDirectory: async () => ({
      ok: true,
      isComplete: true,
      rawUserCount: 2,
      engineers: [
        { login: 'eng_alpha', fio: 'Альфа Инженер', intraUserId: 101, department: 'Подрядчики', position: '', tickets: [] },
        { login: 'eng_beta', fio: 'Бета Инженер', intraUserId: 102, department: 'Подрядчики', position: '', tickets: [] }
      ]
    })
  });
  try {
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'eng_alpha', fio: 'Альфа Инженер', lat: 55.75, lon: 37.61, address: 'Москва' })
    });
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'eng_beta', fio: 'Бета Инженер', lat: 56.01, lon: 92.85, address: 'Красноярск' })
    });

    const authResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_intra_demo', password: 'IntraPass!1' })
    });
    const { token } = await authResp.json();

    // 1. No engineers in Мои -> scope=mine MUST return 0 points
    const mineEmptyResp = await fetch(`${app.baseUrl}/api/manager/geo-history?scope=mine`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(mineEmptyResp.status, 200);
    const mineEmpty = await mineEmptyResp.json();
    assert.equal(mineEmpty.items.length, 0);

    // 2. scope=all returns both engineers GPS history
    const allResp = await fetch(`${app.baseUrl}/api/manager/geo-history?scope=all`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const allData = await allResp.json();
    assert.equal(allData.items.length, 2);

    // 3. Add eng_alpha to Мои -> scope=mine returns ONLY eng_alpha
    await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['eng_alpha'] })
    });
    const mineAlphaResp = await fetch(`${app.baseUrl}/api/manager/geo-history?scope=mine`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const mineAlpha = await mineAlphaResp.json();
    assert.equal(mineAlpha.items.length, 1);
    assert.equal(mineAlpha.items[0].login, 'eng_alpha');
  } finally {
    await app.close();
  }
});

test('2.13.4 OCR layout learning DB saves variable positions for Test-List/Config-List/AVR and ranks by model/brand', async () => {
  const app = await startTestServer();
  try {
    const learn1 = await fetch(`${app.baseUrl}/api/ocr/learn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'engineer_demo_1',
        ticketId: 742332,
        printerModel: 'Kyocera ECOSYS M2040dn',
        platform: 'android',
        appVersion: '2.15.0',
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

    const learn2 = await fetch(`${app.baseUrl}/api/ocr/learn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'engineer_demo_2',
        ticketId: 742400,
        printerModel: 'Kyocera ECOSYS M2040dn',
        platform: 'ios',
        appVersion: '2.15.0',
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

    const qExact = await fetch(`${app.baseUrl}/api/ocr/templates?model=${encodeURIComponent('Kyocera ECOSYS M2040dn')}`);
    assert.equal(qExact.status, 200);
    const dExact = await qExact.json();
    assert.equal(dExact.ok, true);
    assert.equal(dExact.templates.length, 2);
    const bwTpl = dExact.templates.find((t) => t.docType === 'TEST_LIST' && t.fieldType === 'COUNTER_BW');
    assert.equal(bwTpl.matchKind, 'exact_model');
    assert.equal(bwTpl.confirmCount, 2);
    assert.ok(Math.abs(bwTpl.bbox.x - 0.64) < 0.005);

    const qBrand = await fetch(`${app.baseUrl}/api/ocr/templates?model=${encodeURIComponent('Kyocera TASKalfa 2553ci')}&docType=CONFIG_LIST`);
    const dBrand = await qBrand.json();
    assert.equal(dBrand.templates.length, 1);
    assert.equal(dBrand.templates[0].matchKind, 'brand');
    assert.equal(dBrand.templates[0].anchorLabel, 'Machine Serial Number');
  } finally {
    await app.close();
  }
});

test('2.15.0 P0-023 fail-closed TELEMETRY_KEY enforcement rejects anonymous requests when key is empty unless ALLOW_ANONYMOUS_TELEMETRY=true', async () => {
  const secret = 'test-session-secret-0123456789abcdef';
  const appFailClosed = await startTestServer({
    telemetryKey: '',
    allowAnonymousTelemetry: false,
    sessionSecret: secret
  });
  try {
    const body = JSON.stringify({
      eventType: 'PING',
      level: 'info',
      login: 'eng_one',
      fio: 'Инженер Один',
      message: 'ok'
    });
    // Empty TELEMETRY_KEY + no auth -> MUST reject 401
    assert.equal((await fetch(`${appFailClosed.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    })).status, 401);

    assert.equal((await fetch(`${appFailClosed.baseUrl}/api/ocr/templates?model=kyocera`)).status, 401);

    // Authenticated Bearer session MUST succeed
    const engToken = signSessionCookie({ username: 'eng_one', displayName: 'Инженер Один', role: 'engineer' }, secret);
    assert.equal((await fetch(`${appFailClosed.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${engToken}` },
      body
    })).status, 200);
    assert.equal((await fetch(`${appFailClosed.baseUrl}/api/ocr/templates?model=kyocera`, {
      headers: { Authorization: `Bearer ${engToken}` }
    })).status, 200);
  } finally {
    await appFailClosed.close();
  }

  const appWithKey = await startTestServer({ telemetryKey: 'tel-secret-key-2150', allowAnonymousTelemetry: false, sessionSecret: secret });
  try {
    const body = JSON.stringify({ eventType: 'PING', level: 'info', login: 'eng_one', message: 'ok' });
    assert.equal((await fetch(`${appWithKey.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    })).status, 401);
    assert.equal((await fetch(`${appWithKey.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telemetry-Key': 'wrong-key' },
      body
    })).status, 401);
    assert.equal((await fetch(`${appWithKey.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telemetry-Key': 'tel-secret-key-2150' },
      body
    })).status, 200);
  } finally {
    await appWithKey.close();
  }
});

test('2.14.0 RBAC blocks engineer role from /api/manager/* with 403 and async scrypt handles malformed hashes', async () => {
  const secret = 'test-session-secret-0123456789abcdef';
  const app = await startTestServer({
    sessionSecret: secret,
    managers: [
      { username: 'mgr_intra_demo', displayName: 'Сидорова Анна' }
    ],
    verifyIntraCredentials: async (login, password) => {
      if (login === 'mgr_intra_demo' && password === 'IntraPass!1') {
        return { ok: true, status: 200, userId: 77, login: 'mgr_intra_demo', displayName: 'Сидорова Анна' };
      }
      return { ok: false, status: 401, error: 'Неверный логин или пароль' };
    }
  });
  try {
    const engToken = signSessionCookie({ username: 'eng_worker', displayName: 'Инженер', role: 'engineer' }, secret);
    for (const urlPath of ['/api/manager/live', '/api/manager/engineers', '/api/manager/geo-history', '/api/manager/preferences']) {
      const resp = await fetch(`${app.baseUrl}${urlPath}`, {
        headers: { Authorization: `Bearer ${engToken}` }
      });
      assert.equal(resp.status, 403, `Expected 403 for engineer on ${urlPath}`);
    }

    const mgrLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mgr_intra_demo', password: 'IntraPass!1' })
    });
    assert.equal(mgrLogin.status, 200);
    const mgrData = await mgrLogin.json();
    assert.equal(mgrData.user.role, 'manager');
    assert.equal(mgrData.user.canSwitchToEngineer, true);

    assert.deepEqual(parseCookies('a=%ZZ; ok=hello%20world'), { a: '%ZZ', ok: 'hello world' });
    const badCookieResp = await fetch(`${app.baseUrl}/api/auth/me`, {
      headers: { Cookie: 'a=%ZZ; intra_portal_sid=%E0%A4%A' }
    });
    assert.equal(badCookieResp.status, 401);

    assert.equal(await verifyPasswordAsync('secret', 'scrypt$salt$zzzz'), false);
    assert.equal(await verifyPasswordAsync('secret', 'scrypt$salt$abc'), false);
    assert.equal(await verifyPasswordAsync('secret', 'scrypt$salt$'), false);
  } finally {
    await app.close();
  }
});

test('2.15.0 DB queryGeoHistory >500 logins, OCR template SQL ordering, CSV formula neutralization, hidden ticket stripping, and retention env', async () => {
  const db = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
  try {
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

    db.saveManagerPrefs('mgr_demo', { filterConfigured: true, selectedLogins: ['eng_other'] });
    const snap = db.getLiveSnapshot(Date.now(), { managerLogin: 'mgr_demo' });
    const hiddenEng = snap.find((e) => e.login === 'eng.hidden');
    assert.ok(hiddenEng);
    assert.equal(hiddenEng.isHidden, true);
    assert.equal(hiddenEng.ticketsStripped, true);
    assert.deepEqual(hiddenEng.tickets, []);
    assert.equal(hiddenEng.inWorkCount, 1);
    assert.equal(hiddenEng.overdueCount, 1);
    assert.equal(hiddenEng.completedCount, 1);

    // P1-051: queryGeoHistory with >500 allowedLogins must filter in SQL before LIMIT
    const baseMs = Date.UTC(2026, 11, 20, 9, 0, 0);
    db.insertGeo({ login: 'allowed_501', lat: 55.7, lon: 37.6, address: 'Allowed501', timestampMs: baseMs });
    for (let i = 0; i < 20; i++) {
      db.insertGeo({ login: 'unlisted_user', lat: 55.7, lon: 37.6, address: `Unlisted${i}`, timestampMs: baseMs + (i + 1) * 1000 });
    }
    const bigAllowed = Array.from({ length: 520 }, (_, idx) => (idx === 501 ? 'allowed_501' : `team_member_${idx}`));
    const bigMineRes = db.queryGeoHistory({ allowedLogins: bigAllowed, limit: 5 });
    assert.equal(bigMineRes.length, 1);
    assert.equal(bigMineRes[0].login, 'allowed_501');

    // Past-date SQL filtering
    const pastMs = Date.UTC(2026, 0, 10, 9, 0, 0);
    db.insertGeo({ login: 'Mixed.User', lat: 55.7, lon: 37.6, address: 'PastGeo', timestampMs: pastMs });
    db.insertLog({ login: 'Mixed.User', eventType: 'OLD_EVT', level: 'info', message: 'PastLog', timestampMs: pastMs });
    for (let i = 0; i < 15; i++) {
      db.insertGeo({ login: 'mixed.user', lat: 55.7, lon: 37.6, address: `NewGeo${i}`, timestampMs: baseMs + i * 1000 });
      db.insertLog({ login: 'mixed.user', eventType: 'NEW_EVT', level: 'info', message: `NewLog${i}`, timestampMs: baseMs + i * 1000 });
    }
    assert.equal(db.queryGeoHistory({ login: 'MIXED.USER', date: '2026-01-10', limit: 5 }).length, 1);
    assert.equal(db.queryLogs({ login: 'MIXED.USER', date: '2026-01-10', limit: 5 }).length, 1);

    // P2-027: OCR template SQL ordering prevents 450 coordinate-only global templates from crowding out exact/brand templates
    for (let i = 0; i < 450; i++) {
      db.saveOcrLearningBatch({
        printerModel: `HP LaserJet ${1000 + i}`,
        items: [{
          docType: 'TEST_LIST',
          fieldType: 'COUNTER_BW',
          value: String(i + 1),
          anchorLabel: '',
          bbox: { x: 0.1, y: 0.1, w: 0.1, h: 0.03 }
        }]
      });
    }
    db.saveOcrLearningBatch({
      printerModel: 'Kyocera ECOSYS P2040dn',
      items: [{ docType: 'TEST_LIST', fieldType: 'COUNTER_BW', value: '999', anchorLabel: 'Kyocera Total' }]
    });
    const kyoRes = db.queryOcrTemplates({ model: 'Kyocera TASKalfa 2553ci', docType: 'TEST_LIST', limit: 10 });
    assert.ok(kyoRes.templates.some((t) => t.anchorLabel === 'Kyocera Total'));

    // CSV formula neutralization
    const csv = formatLogsCsv([
      { createdText: '25.12.2026 10:00', level: 'info', eventType: 'TEST', login: '=1+1', fio: '+cmd', platform: '-1', appVersion: '@SUM(A1)', message: '\tTab', detailsJson: '' }
    ]);
    assert.ok(csv.includes('"\'=1+1"'));
    assert.ok(csv.includes('"\'+cmd"'));
    assert.ok(csv.includes('"\'-1"'));
    assert.ok(csv.includes('"\'@SUM(A1)"'));
    assert.ok(csv.includes('"\'\tTab"'));

    // P0-032: pruneOldRecords supports env GEO_RETENTION_DAYS / LOG_RETENTION_DAYS
    const refNow = Date.UTC(2026, 11, 25, 12, 0, 0);
    const oldLogMs = refNow - 100 * 24 * 60 * 60_000;
    const recentLogMs = refNow - 10 * 24 * 60 * 60_000;
    const oldGeoMs = refNow - 200 * 24 * 60 * 60_000;
    const recentGeoMs = refNow - 100 * 24 * 60 * 60_000;
    const db2 = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
    const prevGeoEnv = process.env.GEO_RETENTION_DAYS;
    const prevLogEnv = process.env.LOG_RETENTION_DAYS;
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

      process.env.LOG_RETENTION_DAYS = '90';
      process.env.GEO_RETENTION_DAYS = '180';
      const pruned = db2.pruneOldRecords({ nowMs: refNow });
      assert.equal(pruned.logsDeleted, 1);
      assert.equal(pruned.ocrDeleted, 1);
      assert.equal(pruned.geoDeleted, 1);
      assert.equal(db2.queryLogs({ limit: 10 }).length, 1);
      assert.equal(db2.queryGeoHistory({ limit: 10 }).length, 1);
    } finally {
      if (prevGeoEnv === undefined) delete process.env.GEO_RETENTION_DAYS;
      else process.env.GEO_RETENTION_DAYS = prevGeoEnv;
      if (prevLogEnv === undefined) delete process.env.LOG_RETENTION_DAYS;
      else process.env.LOG_RETENTION_DAYS = prevLogEnv;
      db2.close();
    }
  } finally {
    db.close();
  }
});

test('2.15.0 P1-057/P1-058/P0-024/P0-025/P1-050/P1-052/P0-032 security, validation, CORS, static safety, privacy, and revocation', async () => {
  let intraVerifyCalls = 0;
  let syncCalls = 0;
  const app = await startTestServer({
    authRateLimitMax: 4,
    managerRateLimitMax: 100,
    trustProxy: true,
    managers: [
      { username: 'mgr_local', password: 'LocalMgrPassword!1', displayName: 'Локальный Менеджер' },
      { username: 'mgr_a', displayName: 'Менеджер А' },
      { username: 'mgr_b', displayName: 'Менеджер Б' }
    ],
    verifyIntraCredentials: async (login, password) => {
      intraVerifyCalls += 1;
      if (login === 'mgr_a' && password === 'PassA!1') {
        return {
          ok: true,
          status: 200,
          userId: 11,
          basicAuth: Buffer.from('mgr_a:PassA!1').toString('base64'),
          login: 'mgr_a',
          displayName: 'Менеджер А'
        };
      }
      if (login === 'mgr_b' && password === 'NetworkFail') {
        return { ok: false, status: 502, error: 'ETIMEDOUT' };
      }
      return { ok: false, status: 401, error: 'Invalid credentials' };
    },
    syncIntraDirectory: async () => {
      syncCalls += 1;
      await new Promise((r) => setTimeout(r, 80));
      return {
        ok: true,
        isComplete: true,
        rawUserCount: 1,
        engineers: [{ login: 'engineer_demo_1', fio: 'Иванов Иван', intraUserId: 101, department: 'Подрядчики', tickets: [] }]
      };
    }
  });

  try {
    // 1. P1-057: Wrong password for local VPS admin/manager MUST NOT fall through to verifyIntraCredentials
    const beforeCalls = intraVerifyCalls;
    const badLocalAdmin = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
      body: JSON.stringify({ login: 'admin_demo', password: 'WrongPassword' })
    });
    assert.equal(badLocalAdmin.status, 401);
    assert.equal(intraVerifyCalls, beforeCalls);

    const badLocalMgr = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
      body: JSON.stringify({ login: 'mgr_local', password: 'WrongPassword' })
    });
    assert.equal(badLocalMgr.status, 401);
    assert.equal(intraVerifyCalls, beforeCalls);

    const badPortalLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
      body: JSON.stringify({ username: 'admin_demo', password: 'WrongPassword' })
    });
    assert.equal(badPortalLogin.status, 401);
    assert.equal(intraVerifyCalls, beforeCalls);

    // 2. P1-057: 502 upstream error when IntraService network fails
    const netErrResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
      body: JSON.stringify({ login: 'mgr_b', password: 'NetworkFail' })
    });
    assert.equal(netErrResp.status, 502);

    // 3. P1-057: Rate limit 429 + Retry-After on 5th request from same X-Forwarded-For IP
    const rateLimitedResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
      body: JSON.stringify({ login: 'admin_demo', password: 'WrongPassword' })
    });
    assert.equal(rateLimitedResp.status, 429);
    assert.ok(Number(rateLimitedResp.headers.get('retry-after')) >= 1);

    // 4. P1-057: CORS allowlist allows trusted origin & localhost, rejects arbitrary evil origin
    const goodCors = await fetch(`${app.baseUrl}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://intraservice-mobile.lantaservice.ru' }
    });
    assert.equal(goodCors.status, 204);
    assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://intraservice-mobile.lantaservice.ru');

    const localCors = await fetch(`${app.baseUrl}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000' }
    });
    assert.equal(localCors.status, 204);
    assert.equal(localCors.headers.get('access-control-allow-origin'), 'http://localhost:3000');

    const evilCors = await fetch(`${app.baseUrl}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' }
    });
    assert.equal(evilCors.status, 204);
    assert.equal(evilCors.headers.get('access-control-allow-origin'), null);

    // 5. P0-025: Static serving + path traversal rejection
    const portalHtml = await fetch(`${app.baseUrl}/portal/`);
    assert.equal(portalHtml.status, 200);
    assert.ok((await portalHtml.text()).includes('IntraService - Отдел менеджера'));

    const leafletJs = await fetch(`${app.baseUrl}/vendor/leaflet/leaflet.js`);
    assert.equal(leafletJs.status, 200);

    const traversal1 = await fetch(`${app.baseUrl}/portal/%2e%2e/package.json`);
    assert.equal(traversal1.status, 404);
    const traversal2 = await fetch(`${app.baseUrl}/vendor/leaflet/%2e%2e/%2e%2e/package.json`);
    assert.equal(traversal2.status, 404);

    // 6. P1-050 & P1-052: Invalid JSON -> 400, >256 KiB -> 413, invalid geo (0,0)/null/""/out-of-range -> 400
    const invalidJson = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad-json'
    });
    assert.equal(invalidJson.status, 400);

    const tooBigPayload = JSON.stringify({ eventType: 'BIG', message: 'x'.repeat(270 * 1024) });
    const resp413 = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: tooBigPayload
    });
    assert.equal(resp413.status, 413);

    for (const badCoord of [
      { lat: 0, lon: 0 },
      { lat: null, lon: 37.6 },
      { lat: '', lon: 37.6 },
      { lat: 95, lon: 37.6 },
      { lat: 55.7, lon: -185 },
      { lat: 'abc', lon: 37.6 }
    ]) {
      const geoBad = await fetch(`${app.baseUrl}/api/telemetry/geo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'engineer_demo_1', ...badCoord })
      });
      assert.equal(geoBad.status, 400, `Expected 400 for coords ${JSON.stringify(badCoord)}`);
    }

    // 7. P0-024: resolveSyncCreds NEVER borrows another manager's IntraService credentials + concurrent sync dedup
    const mgrALogin = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.11' },
      body: JSON.stringify({ login: 'mgr_a', password: 'PassA!1' })
    });
    assert.equal(mgrALogin.status, 200);
    const mgrAData = await mgrALogin.json();

    const mgrLocalLogin = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.12' },
      body: JSON.stringify({ login: 'mgr_local', password: 'LocalMgrPassword!1' })
    });
    assert.equal(mgrLocalLogin.status, 200);
    const mgrLocalData = await mgrLocalLogin.json();

    // mgr_local has no IntraService creds and must NOT borrow mgr_a's creds
    const borrowedAttempt = await fetch(`${app.baseUrl}/api/manager/sync-directory`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgrLocalData.token}`, 'X-Forwarded-For': '198.51.100.12' }
    });
    assert.equal(borrowedAttempt.status, 200);
    const borrowedJson = await borrowedAttempt.json();
    assert.equal(borrowedJson.ok, false);

    // Concurrent sync calls by mgr_a deduplicate into a single syncIntraDirectory call
    const prevSyncCount = syncCalls;
    const [s1, s2] = await Promise.all([
      fetch(`${app.baseUrl}/api/manager/sync-directory`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${mgrAData.token}`, 'X-Forwarded-For': '198.51.100.11' }
      }),
      fetch(`${app.baseUrl}/api/manager/sync-directory`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${mgrAData.token}`, 'X-Forwarded-For': '198.51.100.11' }
      })
    ]);
    assert.equal(s1.status, 200);
    assert.equal(s2.status, 200);
    assert.equal(syncCalls - prevSyncCount, 1);

    // 8. P1-058 & P0-024: Logout revokes token & clears intraSessionCreds
    const logoutResp = await fetch(`${app.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgrAData.token}` }
    });
    assert.equal(logoutResp.status, 200);
    const afterLogoutMe = await fetch(`${app.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${mgrAData.token}` }
    });
    assert.equal(afterLogoutMe.status, 401);

    // 9. P0-032: Self-service privacy export & delete for authenticated engineer
    const secret = 'test-session-secret-0123456789abcdef';
    const engToken = signSessionCookie({ username: 'privacy_eng', displayName: 'Приватный Инженер', role: 'engineer' }, secret);
    await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'privacy_eng', fio: 'Приватный Инженер', lat: 55.75, lon: 37.61, address: 'Тест' })
    });
    await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'privacy_eng', eventType: 'TEST', level: 'info', message: 'hello' })
    });
    await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'privacy_eng', tickets: [{ id: 901, name: 'Заявка 901', statusName: 'В работе', bucket: 'IN_WORK' }] })
    });

    assert.equal((await fetch(`${app.baseUrl}/api/privacy/export`)).status, 401);
    const expResp = await fetch(`${app.baseUrl}/api/privacy/export`, {
      headers: { Authorization: `Bearer ${engToken}` }
    });
    assert.equal(expResp.status, 200);
    const expData = await expResp.json();
    assert.equal(expData.ok, true);
    assert.equal(expData.login, 'privacy_eng');
    assert.equal(expData.geoHistory.length, 1);
    assert.equal(expData.logs.length, 1);
    assert.equal(expData.tickets.length, 1);

    const delResp = await fetch(`${app.baseUrl}/api/privacy/data`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${engToken}` },
      body: JSON.stringify({ scrubProfile: true })
    });
    assert.equal(delResp.status, 200);
    const delData = await delResp.json();
    assert.equal(delData.geoDeleted, 1);
    assert.equal(delData.logsDeleted, 1);
    assert.equal(delData.ticketsDeleted, 1);
    assert.equal(delData.profileScrubbed, true);

    const expAfter = await (await fetch(`${app.baseUrl}/api/privacy/export`, {
      headers: { Authorization: `Bearer ${engToken}` }
    })).json();
    assert.equal(expAfter.geoHistory.length, 0);
    assert.equal(expAfter.logs.length, 0);
    assert.equal(expAfter.tickets.length, 0);

    // 10. P2-017: /api/health returns 503 if SQLite DB fails
    app.server.db.close();
    const unhealthy = await fetch(`${app.baseUrl}/api/health`);
    assert.equal(unhealthy.status, 503);
  } finally {
    await app.close();
  }
});

test('2.15.0 P0-019 multi-page syncIntraServiceDirectory partial failure does NOT prune active or recent telemetry engineers', async () => {
  // 1. Page 2 of /api/user fails -> partialFailure=true, isComplete=false, ok=false
  const partialRes = await syncIntraServiceDirectory({
    basicAuth: 'dGVzdDp0ZXN0',
    requestFn: async (url) => {
      if (url.includes('/api/usergroup?')) return { ok: true, status: 200, data: { UserGroups: [{ Id: 10, Name: 'Подрядчики' }] } };
      if (url.includes('/api/company?')) return { ok: true, status: 200, data: { Companies: [] } };
      if (url.includes('/api/department?')) return { ok: false, status: 404, data: null };
      if (url.includes('/api/task?')) return { ok: true, status: 200, data: { Tasks: [] } };
      if (url.includes('/api/user?') && url.includes('page=1')) {
        return {
          ok: true,
          status: 200,
          data: {
            Paginator: { PageCount: 2, Count: 600, CountOnPage: 500 },
            Users: [{ Id: 101, Login: 'eng_page1', Name: 'Инженер Стр1', UserGroupIds: '10' }]
          }
        };
      }
      if (url.includes('/api/user?') && url.includes('page=2')) {
        return { ok: false, status: 502, data: null, error: 'UPSTREAM_502' };
      }
      return { ok: false, status: 404, data: null };
    }
  });
  assert.equal(partialRes.partialFailure, true);
  assert.equal(partialRes.isComplete, false);
  assert.equal(partialRes.ok, false);
  assert.equal(partialRes.engineers.length, 1);

  // 2. DB upsertDirectoryEngineers with pruneStale=true must NOT prune recent (within 24h) source='telemetry' engineer even if last_geo_ms=0
  const db = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
  try {
    const nowMs = Date.UTC(2026, 11, 28, 12, 0, 0);
    db.insertLog({
      login: 'telemetry_recent',
      fio: 'Недавний Инженер',
      eventType: 'BOOT',
      level: 'info',
      message: 'started',
      timestampMs: nowMs - 2 * 60 * 60_000 // 2h ago, last_geo_ms=0
    });
    db.insertLog({
      login: 'telemetry_stale',
      fio: 'Старый Инженер',
      eventType: 'BOOT',
      level: 'info',
      message: 'started',
      timestampMs: nowMs - 72 * 60 * 60_000 // 72h ago, last_geo_ms=0
    });
    db.upsertDirectoryEngineers([
      { login: 'eng_page1', fio: 'Инженер Стр1', intraUserId: 101, department: 'Подрядчики' }
    ], nowMs, { pruneStale: true });

    const logins = db.listEngineers().map((e) => e.login).sort();
    assert.deepEqual(logins, ['eng_page1', 'telemetry_recent']);
  } finally {
    db.close();
  }
});

test('2.15.1 RBAC hardening: engineer token 403 on all manager/admin routes, manager 403 on admin logs, and authenticated manager telemetry alias skipped', async () => {
  const secret = 'test-session-secret-0123456789abcdef';
  const app = await startTestServer({ sessionSecret: secret });
  try {
    // 1. Engineer gets token: null from /api/app-auth and 401 from /api/auth/login
    const appAuthResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'engineer_rbac_1', password: 'SomePassword' })
    });
    assert.equal(appAuthResp.status, 200);
    const appAuthJson = await appAuthResp.json();
    assert.equal(appAuthJson.role, 'engineer');
    assert.equal(appAuthJson.token, null);

    const portalLoginResp = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'engineer_rbac_1', password: 'SomePassword' })
    });
    assert.equal(portalLoginResp.status, 401);

    // 2. Valid HMAC-signed engineer token gets 403 on ALL manager & admin routes
    const engToken = signSessionCookie({
      username: 'engineer_rbac_1',
      displayName: 'Инженер RBAC',
      role: 'engineer',
      hasIntraSession: false
    }, secret);
    const engHeaders = { Authorization: `Bearer ${engToken}` };

    assert.equal((await fetch(`${app.baseUrl}/api/manager/engineers`, { headers: engHeaders })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/live`, { headers: engHeaders })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/geo-history`, { headers: engHeaders })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/preferences`, { headers: engHeaders })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { ...engHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['engineer_rbac_1'] })
    })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/sync-directory`, {
      method: 'POST',
      headers: engHeaders
    })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`, { headers: engHeaders })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs.csv`, { headers: engHeaders })).status, 403);

    // 3. Manager login -> 403 on /api/admin/logs and /api/admin/logs.csv
    const mgrLoginResp = await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_demo', password: 'ManagerPassword!1' })
    });
    assert.equal(mgrLoginResp.status, 200);
    const mgrAuth = await mgrLoginResp.json();
    assert.equal(mgrAuth.role, 'manager');
    assert.ok(mgrAuth.token);
    const mgrHeaders = { Authorization: `Bearer ${mgrAuth.token}`, 'Content-Type': 'application/json' };

    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs`, { headers: { Authorization: `Bearer ${mgrAuth.token}` } })).status, 403);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs.csv`, { headers: { Authorization: `Bearer ${mgrAuth.token}` } })).status, 403);

    // 4. Authenticated manager/admin sending telemetry with an arbitrary alias in body.login
    const admToken = signSessionCookie({
      username: 'admin_demo',
      displayName: 'Админ',
      role: 'admin',
      hasIntraSession: false
    }, secret);
    const admHeaders = { Authorization: `Bearer ${admToken}`, 'Content-Type': 'application/json' };

    const mgrGeoResp = await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify({
        login: 'arbitrary_alias_mgr',
        fio: 'Алиас Менеджер',
        lat: 55.7558,
        lon: 37.6173,
        address: 'Москва'
      })
    });
    assert.equal(mgrGeoResp.status, 200);
    assert.equal((await mgrGeoResp.json()).skippedManager, true);

    const mgrTicketsResp = await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify({
        login: 'arbitrary_alias_mgr',
        tickets: [{ id: 1001, name: 'Test', statusName: 'В работе', bucket: 'IN_WORK' }]
      })
    });
    assert.equal(mgrTicketsResp.status, 200);
    const mgrTicketsJson = await mgrTicketsResp.json();
    assert.equal(mgrTicketsJson.skippedManager, true);
    assert.equal(mgrTicketsJson.count, 0);

    const mgrLogResp = await fetch(`${app.baseUrl}/api/telemetry/log`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify({
        login: 'arbitrary_alias_mgr',
        eventType: 'APP_BOOT',
        level: 'info',
        message: 'boot'
      })
    });
    assert.equal(mgrLogResp.status, 200);

    const admGeoResp = await fetch(`${app.baseUrl}/api/telemetry/geo`, {
      method: 'POST',
      headers: admHeaders,
      body: JSON.stringify({
        login: 'arbitrary_alias_adm',
        fio: 'Алиас Админ',
        lat: 55.7558,
        lon: 37.6173
      })
    });
    assert.equal(admGeoResp.status, 200);
    assert.equal((await admGeoResp.json()).skippedManager, true);

    const admTicketsResp = await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: admHeaders,
      body: JSON.stringify({
        login: 'arbitrary_alias_adm',
        tickets: [{ id: 1002, name: 'Test 2', statusName: 'В работе', bucket: 'IN_WORK' }]
      })
    });
    assert.equal(admTicketsResp.status, 200);
    assert.equal((await admTicketsResp.json()).skippedManager, true);

    // Neither alias appears in /api/manager/engineers, /api/manager/live, or /api/manager/geo-history
    const engList = await (await fetch(`${app.baseUrl}/api/manager/engineers`, { headers: { Authorization: `Bearer ${mgrAuth.token}` } })).json();
    const liveList = await (await fetch(`${app.baseUrl}/api/manager/live`, { headers: { Authorization: `Bearer ${mgrAuth.token}` } })).json();
    const geoHist = await (await fetch(`${app.baseUrl}/api/manager/geo-history`, { headers: { Authorization: `Bearer ${mgrAuth.token}` } })).json();

    assert.equal(engList.engineers.some((e) => e.login === 'arbitrary_alias_mgr' || e.login === 'arbitrary_alias_adm'), false);
    assert.equal(liveList.engineers.some((e) => e.login === 'arbitrary_alias_mgr' || e.login === 'arbitrary_alias_adm'), false);
    assert.equal(geoHist.items.some((p) => p.login === 'arbitrary_alias_mgr' || p.login === 'arbitrary_alias_adm'), false);
  } finally {
    await app.close();
  }
});

test('2.16.0 privacy & auth/me rate limiters, /api/auth/login 502 upstream propagation, stale ticket clearing, and duplicate login ticket migration', async () => {
  // 1. Rate limiting on /api/privacy/export, /api/privacy/data, /api/auth/me + 502 on IntraService failure in /api/auth/login
  const app = await startTestServer({
    authRateLimitMax: 4,
    privacyRateLimitMax: 2,
    managers: [
      { username: 'mgr_demo', password: 'ManagerPassword!1', displayName: 'Менеджер Демо' },
      { username: 'mgr_intra_down', displayName: 'Интра Менеджер' }
    ],
    verifyIntraCredentials: async (login) => {
      if (login === 'mgr_intra_down') {
        return { ok: false, status: 502, error: 'NETWORK_ERROR' };
      }
      return { ok: false, status: 401, error: 'Неверный логин или пароль' };
    }
  });
  try {
    // 502 on upstream error from /api/auth/login
    const badUpstream = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mgr_intra_down', password: 'AnyPassword1!' })
    });
    assert.equal(badUpstream.status, 502);

    // Valid manager login -> token
    const okLogin = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mgr_demo', password: 'ManagerPassword!1' })
    });
    assert.equal(okLogin.status, 200);
    const { token } = await okLogin.json();
    const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    // /api/privacy/export + /api/privacy/data share privacyRateLimitMax = 2
    assert.equal((await fetch(`${app.baseUrl}/api/privacy/export`, { headers: authHeaders })).status, 200);
    assert.equal((await fetch(`${app.baseUrl}/api/privacy/data`, { method: 'DELETE', headers: authHeaders, body: '{}' })).status, 200);
    const limitedPrivacy = await fetch(`${app.baseUrl}/api/privacy/export`, { headers: authHeaders });
    assert.equal(limitedPrivacy.status, 429);

    // /api/auth/session returns 200 { authenticated: false, user: null } without noise when unauthenticated
    const anonSess = await fetch(`${app.baseUrl}/api/auth/session`);
    assert.equal(anonSess.status, 200);
    assert.deepEqual(await anonSess.json(), { authenticated: false, user: null });

    // /api/auth/me shares authLimiter (max 4, 2 login + 1 session calls already used -> 1 allowed, next -> 429)
    assert.equal((await fetch(`${app.baseUrl}/api/auth/me`, { headers: authHeaders })).status, 200);
    const limitedMe = await fetch(`${app.baseUrl}/api/auth/me`, { headers: authHeaders });
    assert.equal(limitedMe.status, 429);
  } finally {
    await app.close();
  }

  // 2. DB upsertDirectoryEngineers clears stale tickets when tickets: [] is explicitly provided
  const db = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
  try {
    const t0 = Date.UTC(2026, 11, 28, 10, 0, 0);
    db.upsertDirectoryEngineers([
      {
        login: 'eng_clear_test',
        fio: 'Тестов Тест',
        tickets: [{ id: 5001, name: 'Старая заявка', statusName: 'В работе', bucket: 'IN_WORK', isOverdue: false }]
      }
    ], t0, { pruneStale: false });
    let snap = db.getLiveSnapshot(t0 + 1000);
    assert.equal(snap.find((e) => e.login === 'eng_clear_test')?.tickets.length, 1);

    db.upsertDirectoryEngineers([
      {
        login: 'eng_clear_test',
        fio: 'Тестов Тест',
        tickets: []
      }
    ], t0 + 5000, { pruneStale: false });
    snap = db.getLiveSnapshot(t0 + 6000);
    assert.equal(snap.find((e) => e.login === 'eng_clear_test')?.tickets.length, 0);
  } finally {
    db.close();
  }

  // 3. DB _deduplicateEngineerLogins migrates engineer_tickets before deleting duplicate non-canonical login
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intra-dedup-test-'));
  const dbFile = path.join(tmpDir, 'dedup.db');
  try {
    const firstDb = new PortalDb(dbFile, { tzOffsetMinutes: 180 });
    firstDb.db.prepare('INSERT INTO engineers (login, fio, source) VALUES (?, ?, ?)').run('eng_dup', 'Дубликат', 'telemetry');
    firstDb.db.prepare('INSERT INTO engineers (login, fio, source) VALUES (?, ?, ?)').run('CORP\\Eng_Dup', 'Дубликат Доменный', 'intraservice');
    firstDb.db.prepare('INSERT INTO engineer_tickets (login, ticket_id, name, status_name, bucket, is_overdue, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').run('eng_dup', 9001, 'Существующая', 'В работе', 'IN_WORK', 0, 1000);
    firstDb.db.prepare('INSERT INTO engineer_tickets (login, ticket_id, name, status_name, bucket, is_overdue, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').run('CORP\\Eng_Dup', 9002, 'Мигрируемая', 'В работе', 'IN_WORK', 1, 2000);
    firstDb.close();

    const reopened = new PortalDb(dbFile, { tzOffsetMinutes: 180 });
    const rows = reopened.db.prepare('SELECT login FROM engineers').all();
    assert.deepEqual(rows.map((r) => r.login), ['eng_dup']);
    const tix = reopened.db.prepare('SELECT login, ticket_id, name FROM engineer_tickets ORDER BY ticket_id ASC').all();
    assert.deepEqual(tix.map((t) => ({ login: t.login, id: t.ticket_id })), [
      { login: 'eng_dup', id: 9001 },
      { login: 'eng_dup', id: 9002 }
    ]);
    reopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('all server backend and portal JS files pass node --check syntax validation', () => {
  const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = [
    path.join(serverDir, 'src', 'db.js'),
    path.join(serverDir, 'src', 'auth.js'),
    path.join(serverDir, 'src', 'intraSync.js'),
    path.join(serverDir, 'src', 'xlsxBuilder.js'),
    path.join(serverDir, 'src', 'server.js'),
    path.join(serverDir, 'public', 'portal.js')
  ];
  for (const f of files) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }
});

test('2.17.0 historical ticket upsert, non-destructive persistence, archive sync, and TICKET_RETENTION_DAYS pruning', async () => {
  // 1. parseIntraDateMs & classifyTicketStatus
  assert.ok(parseIntraDateMs('2026-12-20T10:15:00Z') === Date.UTC(2026, 11, 20, 10, 15, 0));
  assert.ok(parseIntraDateMs('2026-12-20T13:15:00', 180) === Date.UTC(2026, 11, 20, 10, 15, 0));
  assert.ok(parseIntraDateMs('20.12.2026 13:15', 180) === Date.UTC(2026, 11, 20, 10, 15, 0));

  assert.equal(classifyTicketStatus({ statusName: 'Требуется документ', bucket: 'COMPLETED' }).isInProgress, true);
  assert.equal(classifyTicketStatus({ statusName: 'Требуется документ', bucket: 'COMPLETED' }).isCompleted, false);
  assert.equal(classifyTicketStatus({ statusName: 'Закрыта' }).isClosed, true);
  assert.equal(classifyTicketStatus({ statusName: 'Выполнена' }).isCompleted, true);
  assert.equal(classifyTicketStatus({ statusName: 'Отклонена' }).isRejected, true);
  assert.equal(classifyTicketStatus({ statusName: 'Отклонена' }).isCompleted, false);

  // 2. syncIntraServiceDirectory fetches BOTH active (archive=false) AND archived (archive=true) tasks
  let sawActiveCall = false;
  let sawArchiveCall = false;
  const syncRes = await syncIntraServiceDirectory({
    basicAuth: 'dGVzdDp0ZXN0',
    requestFn: async (url) => {
      if (url.includes('/api/usergroup?')) return { ok: true, status: 200, data: { UserGroups: [{ Id: 10, Name: 'Подрядчики' }] } };
      if (url.includes('/api/company?')) return { ok: true, status: 200, data: { Companies: [] } };
      if (url.includes('/api/department?')) return { ok: false, status: 404, data: null };
      if (url.includes('/api/task?') && url.includes('archive=false')) {
        sawActiveCall = true;
        return {
          ok: true,
          status: 200,
          data: {
            Statuses: [{ Id: 1, Name: 'В работе', IsFinal: false }],
            Tasks: [
              {
                Id: 8001,
                Name: 'Активная заявка',
                StatusId: 1,
                StatusName: 'В работе',
                ExecutorId: 101,
                Created: '2026-12-28T09:00:00Z',
                Changed: '2026-12-28T11:00:00Z',
                Deadline: '2026-12-25T10:00:00Z',
                ServiceName: 'Ремонт МФУ',
                CompanyName: 'ООО Клиент'
              }
            ]
          }
        };
      }
      if (url.includes('/api/task?') && url.includes('archive=true')) {
        sawArchiveCall = true;
        return {
          ok: true,
          status: 200,
          data: {
            Statuses: [{ Id: 2, Name: 'Закрыта', IsFinal: true }],
            Tasks: [
              {
                Id: 8002,
                Name: 'Архивная закрытая заявка',
                StatusId: 2,
                StatusName: 'Закрыта',
                StatusIsFinal: true,
                ExecutorId: 101,
                Created: '2026-12-20T08:00:00Z',
                Changed: '2026-12-21T16:00:00Z',
                Closed: '2026-12-21T16:00:00Z',
                ResolutionOverdue: false,
                ServiceName: 'ТО',
                CompanyName: 'ООО Клиент 2'
              }
            ]
          }
        };
      }
      if (url.includes('/api/user?')) {
        return {
          ok: true,
          status: 200,
          data: {
            Users: [{ Id: 101, Login: 'eng_hist', Name: 'Исторический Инженер', UserGroupIds: '10' }]
          }
        };
      }
      return { ok: false, status: 404, data: null };
    }
  });
  assert.equal(sawActiveCall, true);
  assert.equal(sawArchiveCall, true);
  assert.equal(syncRes.engineers.length, 1);
  assert.equal(syncRes.engineers[0].tickets.length, 2);

  // 3. Non-destructive persistence across subsequent active-only syncs + vanished open row cleanup + retention prune
  const db = new PortalDb(':memory:', { tzOffsetMinutes: 180 });
  try {
    const tSync1 = Date.UTC(2026, 11, 28, 12, 0, 0);
    db.upsertDirectoryEngineers(syncRes.engineers, tSync1, { pruneStale: false });

    // Next active-only snapshot: 8001 vanished (reassigned), new 8003 active, 8002 NOT in incoming list
    db.replaceEngineerTickets({
      login: 'eng_hist',
      fio: 'Исторический Инженер',
      tickets: [
        { id: 8003, name: 'Новая активная', statusName: 'В работе', bucket: 'IN_WORK', createdAt: '2026-12-28T12:00:00Z' }
      ],
      timestampMs: tSync1 + 60_000
    });

    const allRows = db.db.prepare('SELECT ticket_id, is_completed, is_closed, is_final FROM engineer_tickets WHERE login = ? ORDER BY ticket_id').all('eng_hist');
    // 8001 vanished active row was reconciled, 8002 historical closed row was PRESERVED, 8003 added!
    assert.deepEqual(allRows.map((r) => r.ticket_id), [8002, 8003]);
    assert.equal(allRows[0].is_closed, 1);
    assert.equal(allRows[0].is_final, 1);

    // Retention pruning removes only historical final tickets older than TICKET_RETENTION_DAYS
    db.replaceEngineerTickets({
      login: 'eng_hist',
      tickets: [
        { id: 8003, name: 'Новая активная', statusName: 'В работе', bucket: 'IN_WORK', createdAt: '2026-12-28T12:00:00Z' },
        { id: 7999, name: 'Очень старая закрытая', statusName: 'Закрыта', isClosed: true, isFinal: true, closedAt: '2026-01-01T10:00:00Z' }
      ],
      timestampMs: tSync1 + 120_000
    });
    const pruned = db.pruneOldRecords({ ticketRetentionDays: 180, nowMs: tSync1 + 120_000 });
    assert.equal(pruned.ticketsDeleted, 1);
    const remainingIds = db.db.prepare('SELECT ticket_id FROM engineer_tickets WHERE login = ? ORDER BY ticket_id').all('eng_hist').map((r) => r.ticket_id);
    assert.deepEqual(remainingIds, [8002, 8003]);
  } finally {
    db.close();
  }
});

test('2.17.0 GET /api/manager/stats presets/day/range/scope/drilldown (strict created_ms), strict 400 validation, RBAC, and telemetry spoofing hardening', async () => {
  const secret = 'test-session-secret-0123456789abcdef';
  const app = await startTestServer({
    sessionSecret: secret,
    managers: [
      { username: 'mgr_demo', password: 'ManagerPassword!1', displayName: 'Менеджер Демо' }
    ]
  });

  try {
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60_000;
    const pad2 = (v) => String(v).padStart(2, '0');
    const toMskIso = (ms) => {
      const d = new Date(ms + 180 * 60_000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    };
    const toRuFull = (iso) => {
      const [y, m, d] = iso.split('-');
      return `${d}.${m}.${y}`;
    };
    const todayIso = toMskIso(nowMs);
    const yesterdayIso = toMskIso(nowMs - dayMs);
    const sixDaysAgoIso = toMskIso(nowMs - 6 * dayMs);
    const tenDaysAgoIso = toMskIso(nowMs - 10 * dayMs);

    // Seed two engineers and tickets across Today, Yesterday (including closed Today!), and 10 days ago (including open overdue!)
    app.server.db.upsertDirectoryEngineers([
      {
        login: 'eng_alpha',
        fio: 'Альфа Инженер',
        intraUserId: 101,
        department: 'СЦ Москва',
        tickets: [
          {
            id: 1005,
            name: 'Зарегистрирована сегодня',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: false,
            createdAt: `${todayIso}T09:30:00+03:00`,
            changedAt: `${todayIso}T10:00:00+03:00`
          },
          {
            id: 1001,
            name: 'В работе просроченная (10 дней назад)',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: true,
            createdAt: `${tenDaysAgoIso}T09:00:00+03:00`,
            changedAt: `${todayIso}T10:00:00+03:00`
          },
          {
            id: 1002,
            name: 'Создана вчера и закрыта сегодня',
            statusName: 'Закрыта',
            bucket: 'COMPLETED',
            isOverdue: false,
            createdAt: `${yesterdayIso}T09:00:00+03:00`,
            changedAt: `${todayIso}T11:00:00+03:00`,
            closedAt: `${todayIso}T11:00:00+03:00`
          },
          {
            id: 1003,
            name: 'Закрыта 10 дней назад',
            statusName: 'Выполнена',
            bucket: 'COMPLETED',
            isOverdue: false,
            createdAt: `${tenDaysAgoIso}T08:00:00+03:00`,
            changedAt: `${tenDaysAgoIso}T15:00:00+03:00`,
            closedAt: `${tenDaysAgoIso}T15:00:00+03:00`
          }
        ]
      },
      {
        login: 'eng_beta',
        fio: 'Бета Инженер',
        intraUserId: 102,
        department: 'Подрядчики',
        tickets: [
          {
            id: 2001,
            name: 'Закрыта вчера',
            statusName: 'Закрыта',
            bucket: 'COMPLETED',
            isOverdue: false,
            createdAt: `${yesterdayIso}T10:00:00+03:00`,
            changedAt: `${yesterdayIso}T16:00:00+03:00`,
            closedAt: `${yesterdayIso}T16:00:00+03:00`
          }
        ]
      }
    ], nowMs, { pruneStale: false });

    // Anonymous -> 401
    assert.equal((await fetch(`${app.baseUrl}/api/manager/stats`)).status, 401);

    // Engineer token -> 403
    const engToken = signSessionCookie({ username: 'eng_alpha', displayName: 'Альфа', role: 'engineer' }, secret);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/stats`, {
      headers: { Authorization: `Bearer ${engToken}` }
    })).status, 403);

    // Manager login
    const mgrAuth = await (await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_demo', password: 'ManagerPassword!1' })
    })).json();
    const mgrHeaders = { Authorization: `Bearer ${mgrAuth.token}`, 'Content-Type': 'application/json' };

    // 1. preset=today: strictly counts ONLY ticket 1005 registered Today (excludes 10-day-old open 1001 AND excludes yesterday-registered closed-today 1002!)
    const todayRes = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=today&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(todayRes.ok, true);
    assert.equal(todayRes.period.preset, 'today');
    assert.equal(todayRes.period.label, 'Сегодня');
    assert.equal(todayRes.summary.engineerCount, 2);
    assert.equal(todayRes.summary.totalCount, 1);
    assert.equal(todayRes.summary.inProgressCount, 1);
    assert.equal(todayRes.summary.completedCount, 0);
    assert.equal(todayRes.summary.overdueCount, 0);
    assert.equal(todayRes.engineers.some((e) => e.login === 'mgr_demo' || e.login === 'admin_demo'), false);

    // 2. preset=yesterday & day=yesterdayIso: strictly tickets registered Yesterday (1002 + 2001 = 2)
    const yestRes = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=yesterday&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(yestRes.period.preset, 'yesterday');
    assert.equal(yestRes.period.label, 'Вчера');
    assert.equal(yestRes.period.from, yesterdayIso);
    assert.equal(yestRes.period.to, yesterdayIso);
    assert.equal(yestRes.summary.totalCount, 2);
    assert.equal(yestRes.summary.completedCount, 2);
    assert.equal(yestRes.summary.inProgressCount, 0);
    const dayRes = await (await fetch(`${app.baseUrl}/api/manager/stats?day=${yesterdayIso}&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(dayRes.period.preset, 'day');
    assert.equal(dayRes.period.label, toRuFull(yesterdayIso));
    assert.equal(dayRes.summary.totalCount, 2);
    assert.equal(dayRes.summary.completedCount, 2);

    // 2b. preset=yesterday_today AND alias preset=2d: counts Yesterday + Today (1005 + 1002 + 2001 = 3), excludes 10-day-old (1001, 1003)
    for (const p of ['yesterday_today', '2d']) {
      const ytRes = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=${p}&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
      assert.equal(ytRes.period.preset, 'yesterday_today');
      assert.equal(ytRes.period.label, 'Вчера и Сегодня');
      assert.equal(ytRes.period.from, yesterdayIso);
      assert.equal(ytRes.period.to, todayIso);
      assert.equal(ytRes.summary.totalCount, 3);
      assert.equal(ytRes.summary.inProgressCount, 1);
      assert.equal(ytRes.summary.completedCount, 2);
      assert.equal(ytRes.summary.overdueCount, 0);
    }

    // 2c. preset=7d: strictly includes Today + Yesterday tickets (1005, 1002, 2001 = 3) and excludes 10-day-old tickets (1001, 1003)
    const res7d = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=7d&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(res7d.ok, true);
    assert.equal(res7d.period.preset, '7d');
    assert.equal(res7d.period.label, '7 дней');
    assert.equal(res7d.period.from, sixDaysAgoIso);
    assert.equal(res7d.period.to, todayIso);
    assert.equal(res7d.summary.engineerCount, 2);
    assert.equal(res7d.summary.totalCount, 3);
    assert.equal(res7d.summary.inProgressCount, 1);
    assert.equal(res7d.summary.completedCount, 2);
    assert.equal(res7d.summary.overdueCount, 0);
    const alpha7d = res7d.engineers.find((e) => e.login === 'eng_alpha');
    const beta7d = res7d.engineers.find((e) => e.login === 'eng_beta');
    assert.ok(alpha7d && beta7d);
    assert.equal(alpha7d.totalCount, 2);
    assert.equal(alpha7d.inProgressCount, 1);
    assert.equal(alpha7d.completedCount, 1);
    assert.equal(alpha7d.overdueCount, 0);
    assert.equal(beta7d.totalCount, 1);
    assert.equal(beta7d.inProgressCount, 0);
    assert.equal(beta7d.completedCount, 1);
    assert.equal(beta7d.overdueCount, 0);

    // 3. preset=30d & custom range: includes all 5 registered tickets (1005, 1001, 1002, 1003, 2001)
    const res30d = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=30d&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(res30d.period.label, '30 дней');
    assert.equal(res30d.summary.totalCount, 5);
    assert.equal(res30d.summary.completedCount, 3);
    assert.equal(res30d.summary.inProgressCount, 2);
    assert.equal(res30d.summary.overdueCount, 1);

    const customRes = await (await fetch(`${app.baseUrl}/api/manager/stats?from=${tenDaysAgoIso}&to=${todayIso}&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(customRes.period.preset, 'custom');
    assert.equal(customRes.period.label, `${toRuFull(tenDaysAgoIso)} - ${toRuFull(todayIso)}`);
    assert.equal(customRes.summary.totalCount, 5);

    // 4. scope=mine / scope=hidden
    await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['eng_alpha'] })
    });
    const mineStats = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=30d&scope=mine&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(mineStats.engineers.length, 1);
    assert.equal(mineStats.engineers[0].login, 'eng_alpha');
    assert.equal(mineStats.counts.mine, 1);
    assert.equal(mineStats.counts.hidden, 1);

    const hiddenStats = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=30d&scope=hidden&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(hiddenStats.engineers.length, 1);
    assert.equal(hiddenStats.engineers[0].login, 'eng_beta');

    // 5. Single engineer drill-down via engineerId & login + includeTickets=1 (sorted overdue DESC, created_ms DESC, ticket_id DESC)
    const drillToday = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=today&scope=all&engineerId=101&includeTickets=1&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(drillToday.engineers.length, 1);
    assert.deepEqual(drillToday.tickets.map((t) => t.id), [1005]);

    const drill7d = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=7d&scope=all&engineerId=101&includeTickets=1&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(drill7d.engineers.length, 1);
    assert.deepEqual(drill7d.tickets.map((t) => t.id), [1005, 1002]);
    assert.equal(drill7d.tickets.some((t) => t.id === 1001 || t.id === 1003), false);

    const drillRes = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=30d&scope=all&engineerId=101&includeTickets=1&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(drillRes.engineers.length, 1);
    assert.equal(drillRes.tickets.length, 4);
    assert.deepEqual(drillRes.tickets.map((t) => t.id), [1001, 1005, 1002, 1003]);

    // 6. Strict 400 validation
    for (const badUrl of [
      '/api/manager/stats?day=2026-02-31',
      '/api/manager/stats?day=not-a-date',
      '/api/manager/stats?from=2026-12-20&to=2026-12-10',
      '/api/manager/stats?from=2025-01-01&to=2026-12-31',
      '/api/manager/stats?from=2026-12-01',
      '/api/manager/stats?preset=bad_preset',
      '/api/manager/stats?scope=bad_scope',
      '/api/manager/stats?engineerId=abc',
      '/api/manager/geo-history?date=2026-02-31'
    ]) {
      const r = await fetch(`${app.baseUrl}${badUrl}`, { headers: mgrHeaders });
      assert.equal(r.status, 400, `Expected 400 for ${badUrl}`);
    }

    const admToken = signSessionCookie({ username: 'admin_demo', displayName: 'Админ', role: 'admin' }, secret);
    assert.equal((await fetch(`${app.baseUrl}/api/admin/logs?date=2026-13-01`, {
      headers: { Authorization: `Bearer ${admToken}` }
    })).status, 400);

    // 7. POST /api/manager/preferences validation
    assert.equal((await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify(['not-an-object'])
    })).status, 400);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify({ filterConfigured: 'yes' })
    })).status, 400);
    assert.equal((await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: mgrHeaders,
      body: JSON.stringify({ selectedLogins: Array.from({ length: 2005 }, (_, i) => `e${i}`) })
    })).status, 400);

    // 8. POST /api/telemetry/tickets spoofing & wipe hardening
    // Unauthenticated tickets:[] wipe MUST be rejected 401
    assert.equal((await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'eng_alpha', tickets: [] })
    })).status, 401);

    // Authenticated engineer cannot overwrite another engineer's tickets -> 403
    assert.equal((await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${engToken}` },
      body: JSON.stringify({ login: 'eng_beta', tickets: [{ id: 9999, name: 'Spoof', statusName: 'В работе', bucket: 'IN_WORK' }] })
    })).status, 403);

    // Unauthenticated partial upsert cannot erase eng_alpha's active ticket 1001
    const anonUpsert = await fetch(`${app.baseUrl}/api/telemetry/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'eng_alpha',
        tickets: [{ id: 1004, name: 'Добавленная', statusName: 'В работе', bucket: 'IN_WORK', createdAt: `${todayIso}T12:00:00+03:00` }]
      })
    });
    assert.equal(anonUpsert.status, 200);
    const afterAnon30d = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=30d&login=eng_alpha&includeTickets=1&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.ok(afterAnon30d.tickets.some((t) => t.id === 1001));
    assert.ok(afterAnon30d.tickets.some((t) => t.id === 1004));
    const afterAnonToday = await (await fetch(`${app.baseUrl}/api/manager/stats?preset=today&login=eng_alpha&includeTickets=1&tzOffsetMinutes=180`, { headers: mgrHeaders })).json();
    assert.equal(afterAnonToday.tickets.some((t) => t.id === 1001), false);
    assert.equal(afterAnonToday.tickets.some((t) => t.id === 1002), false);
    assert.equal(afterAnonToday.tickets.some((t) => t.id === 1004), true);
    assert.equal(afterAnonToday.tickets.some((t) => t.id === 1005), true);
  } finally {
    await app.close();
  }
});

test('2.18.0 P0-301 universal exclusion of Stasyuk Pavel across auth, DB purge, intraSync, telemetry, and manager APIs', async () => {
  // 1. Identity matching unit assertions + zero false positives
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк Павел' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк Павел Николаевич' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Стасюк П.' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Павел Стасюк' }), true);
  assert.equal(isExcludedEngineerIdentity({ login: 'p.stasyuk' }), true);
  assert.equal(isExcludedEngineerIdentity({ login: 'CORP\\stasyuk_p' }), true);
  assert.equal(isExcludedEngineerIdentity({ email: 'pavel.stasyuk@lantaservice.ru' }), true);
  assert.equal(isExcludedEngineerIdentity({ login: 'custom_hidden_eng' }, { excludedEngineerLogins: 'custom_hidden_eng' }), true);
  assert.equal(isExcludedEngineerIdentity({ fio: 'Скрытый Сотрудник' }, { excludedEngineerNames: 'Скрытый Сотрудник' }), true);
  assert.equal(isExcludedEngineerIdentity({ login: 'pavlov', fio: 'Павлов Павел Сергеевич' }), false);
  assert.equal(isExcludedEngineerIdentity({ login: 'ivanov', fio: 'Иванов Иван Иванович' }), false);

  // 2. Startup purge of legacy rows from engineers, geo_history, engineer_tickets, and manager_engineer_prefs
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intra-stasyuk-purge-'));
  const dbPath = path.join(tmpDir, 'portal.db');
  try {
    const preDb = new PortalDb(dbPath, { tzOffsetMinutes: 180 });
    preDb.db.prepare('INSERT INTO engineers (login, fio, email, source) VALUES (?, ?, ?, ?)').run('p.stasyuk', 'Стасюк Павел', 'p.stasyuk@lantaservice.ru', 'intraservice');
    preDb.db.prepare('INSERT INTO engineers (login, fio, email, source) VALUES (?, ?, ?, ?)').run('legacy_alias', 'Стасюк П.', '', 'telemetry');
    preDb.db.prepare('INSERT INTO engineers (login, fio, email, source) VALUES (?, ?, ?, ?)').run('eng_valid', 'Петров Петр', 'petrov@example.test', 'telemetry');
    preDb.db.prepare('INSERT INTO geo_history (login, fio, lat, lon, created_ms, created_text) VALUES (?, ?, ?, ?, ?, ?)').run('p.stasyuk', 'Стасюк Павел', 55.75, 37.61, Date.now(), '29.12.2026 10:00');
    preDb.db.prepare('INSERT INTO geo_history (login, fio, lat, lon, created_ms, created_text) VALUES (?, ?, ?, ?, ?, ?)').run('legacy_alias', 'Стасюк П.', 55.76, 37.62, Date.now(), '29.12.2026 10:01');
    preDb.db.prepare('INSERT INTO engineer_tickets (login, ticket_id, name, updated_ms) VALUES (?, ?, ?, ?)').run('p.stasyuk', 7771, 'Скрытая заявка', Date.now());
    preDb.db.prepare('INSERT INTO manager_engineer_prefs (manager_login, engineer_login, updated_ms) VALUES (?, ?, ?)').run('mgr_demo', 'p.stasyuk', Date.now());
    preDb.close();

    // Opening server triggers purgeExcludedEngineers()
    const app = createPortalServer({
      dbPath,
      sessionSecret: 'test-session-secret-0123456789abcdef',
      allowAnonymousTelemetry: true,
      managers: [{ username: 'mgr_demo', password: 'ManagerPassword!1', displayName: 'Менеджер Демо' }],
      syncIntraDirectory: async () => ({
        ok: true,
        isComplete: true,
        engineers: []
      })
    });
    await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${app.address().port}`;
    try {
      const remEng = app.db.listEngineers().map((e) => e.login);
      assert.deepEqual(remEng, ['eng_valid']);
      assert.equal(app.db.db.prepare('SELECT COUNT(*) AS c FROM geo_history WHERE login IN (?, ?)').get('p.stasyuk', 'legacy_alias').c, 0);
      assert.equal(app.db.db.prepare('SELECT COUNT(*) AS c FROM engineer_tickets WHERE login = ?').get('p.stasyuk').c, 0);

      // 3. Telemetry geo & tickets for excluded identity return 200 { ok: true, skipped: true } and do NOT store
      const geoSkip = await fetch(`${baseUrl}/api/telemetry/geo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'p.stasyuk', fio: 'Стасюк Павел', lat: 55.75, lon: 37.61 })
      });
      assert.equal(geoSkip.status, 200);
      assert.equal((await geoSkip.json()).skipped, true);

      const tixSkip = await fetch(`${baseUrl}/api/telemetry/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'eng_x', fio: 'Стасюк П.', tickets: [{ id: 8888, name: 'Test', statusName: 'В работе', bucket: 'IN_WORK' }] })
      });
      assert.equal(tixSkip.status, 200);
      const tixJson = await tixSkip.json();
      assert.equal(tixJson.skipped, true);
      assert.equal(tixJson.count, 0);

      // 4. Absent from all /api/manager/* endpoints
      const mgrAuth = await (await fetch(`${baseUrl}/api/app-auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'mgr_demo', password: 'ManagerPassword!1' })
      })).json();
      const hdrs = { Authorization: `Bearer ${mgrAuth.token}` };

      const engList = await (await fetch(`${baseUrl}/api/manager/engineers`, { headers: hdrs })).json();
      const liveList = await (await fetch(`${baseUrl}/api/manager/live`, { headers: hdrs })).json();
      const statsRes = await (await fetch(`${baseUrl}/api/manager/stats?preset=30d`, { headers: hdrs })).json();
      const routesRes = await (await fetch(`${baseUrl}/api/manager/export/routes-data?preset=30d`, { headers: hdrs })).json();
      for (const arr of [engList.engineers, liveList.engineers, statsRes.engineers, routesRes.engineers]) {
        assert.equal(arr.some((e) => e.login === 'p.stasyuk' || /стасюк/i.test(e.fio || '')), false);
      }
    } finally {
      await new Promise((done) => app.close(done));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 5. syncIntraServiceDirectory skips Stasyuk Pavel
  const syncRes = await syncIntraServiceDirectory({
    basicAuth: 'dGVzdDp0ZXN0',
    requestFn: async (url) => {
      if (url.includes('/api/usergroup?')) return { ok: true, status: 200, data: { UserGroups: [{ Id: 10, Name: 'Подрядчики' }] } };
      if (url.includes('/api/company?')) return { ok: true, status: 200, data: { Companies: [] } };
      if (url.includes('/api/department?')) return { ok: false, status: 404, data: null };
      if (url.includes('/api/task?')) return { ok: true, status: 200, data: { Tasks: [] } };
      if (url.includes('/api/user?')) {
        return {
          ok: true,
          status: 200,
          data: {
            Users: [
              { Id: 1, Login: 'p.stasyuk', Name: 'Стасюк Павел', UserGroupIds: '10' },
              { Id: 2, Login: 'eng_ok', Name: 'Орлов Олег', UserGroupIds: '10' }
            ]
          }
        };
      }
      return { ok: false, status: 404, data: null };
    }
  });
  assert.deepEqual(syncRes.engineers.map((e) => e.login), ['eng_ok']);
});

test('2.18.0 P0-302/P0-303/P0-304/P1-301 XLSX stats, Pivot XLSX with groupings, routes-data JSON, map-report HTML, and RBAC/validation', async () => {
  // Unit check formula neutralization (including leading whitespace/newline triggers) & ZIP structure
  assert.equal(sanitizeXlsxCellText('=CMD|calc'), "'=CMD|calc");
  assert.equal(sanitizeXlsxCellText('+1+2'), "'+1+2");
  assert.equal(sanitizeXlsxCellText('-cmd'), "'-cmd");
  assert.equal(sanitizeXlsxCellText('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(sanitizeXlsxCellText('  =CMD|calc'), "'  =CMD|calc");
  assert.equal(sanitizeXlsxCellText('\n=1+1'), "'\n=1+1");
  assert.equal(sanitizeXlsxCellText('  +1+2'), "'  +1+2");
  assert.equal(sanitizeXlsxCellText('  -cmd'), "'  -cmd");
  assert.equal(sanitizeXlsxCellText('  @SUM(A1)'), "'  @SUM(A1)");
  assert.equal(sanitizeXlsxCellText('\t=1'), "'\t=1");
  assert.equal(sanitizeXlsxCellText('\r=1'), "'\r=1");
  assert.equal(sanitizeXlsxCellText('  #12345'), '  #12345');

  // Verify no duplicate /api/manager/export/ route definitions exist in server/src/server.js (P1-301)
  const serverSrcPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/server.js');
  const serverSrc = fs.readFileSync(serverSrcPath, 'utf8');
  for (const routePath of [
    '/api/manager/export/stats.xlsx',
    '/api/manager/export/pivot.xlsx',
    '/api/manager/export/routes-data',
    '/api/manager/export/map-report.html'
  ]) {
    const matches = serverSrc.match(new RegExp(`pathname === '${routePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`, 'g')) || [];
    assert.equal(matches.length, 1, `Expected exactly 1 route handler for ${routePath}, found ${matches.length}`);
  }

  const simpleXlsx = buildXlsxWorkbook([{ name: 'Test', freezeRows: 1, rows: [{ cells: ['A', 'B'] }] }]);
  assert.equal(simpleXlsx[0], 0x50);
  assert.equal(simpleXlsx[1], 0x4b);
  assert.equal(simpleXlsx[2], 0x03);
  assert.equal(simpleXlsx[3], 0x04);

  const secret = 'test-session-secret-0123456789abcdef';
  const app = await startTestServer({ sessionSecret: secret });
  try {
    const nowMs = Date.now();
    const pad2 = (v) => String(v).padStart(2, '0');
    const toMskIso = (ms) => {
      const d = new Date(ms + 180 * 60_000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    };
    const todayIso = toMskIso(nowMs);
    const yesterdayIso = toMskIso(nowMs - 24 * 60 * 60_000);

    // Seed 2 engineers + 1 Stasyuk Pavel (must be blocked) + GPS tracks + formula-injection ticket name
    app.server.db.upsertDirectoryEngineers([
      {
        login: 'eng_alpha',
        fio: 'Альфа Алексей',
        intraUserId: 101,
        department: 'СЦ Москва',
        tickets: [
          {
            id: 3001,
            name: '=CMD|"/C calc"!A0',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: true,
            serviceName: 'Ремонт МФУ',
            customerName: 'ООО Ромашка',
            createdAt: `${todayIso}T09:00:00+03:00`
          },
          {
            id: 3002,
            name: 'Замена термопленки',
            statusName: 'Закрыта',
            bucket: 'COMPLETED',
            isOverdue: false,
            serviceName: 'ТО',
            customerName: 'ООО Лютик',
            createdAt: `${yesterdayIso}T09:00:00+03:00`,
            closedAt: `${todayIso}T12:00:00+03:00`
          }
        ]
      },
      {
        login: 'eng_beta',
        fio: 'Бета Борис',
        intraUserId: 102,
        department: 'Подрядчики',
        tickets: [
          {
            id: 3003,
            name: 'Ожидает акт',
            statusName: 'Требуется документ',
            bucket: 'COMPLETED',
            isOverdue: false,
            serviceName: 'Выезд',
            createdAt: `${yesterdayIso}T10:00:00+03:00`,
            changedAt: `${yesterdayIso}T11:00:00+03:00`
          }
        ]
      },
      {
        login: 'p.stasyuk',
        fio: 'Стасюк Павел',
        intraUserId: 103,
        department: 'СЦ Москва',
        tickets: [{ id: 3004, name: 'Не должен попасть', statusName: 'В работе', bucket: 'IN_WORK' }]
      }
    ], nowMs, { pruneStale: false });

    app.server.db.insertGeo({ login: 'eng_alpha', fio: 'Альфа Алексей', lat: 55.7558, lon: 37.6173, address: 'Москва, точка 1', timestampMs: nowMs - 3600_000 });
    app.server.db.insertGeo({ login: 'eng_alpha', fio: 'Альфа Алексей', lat: 55.7658, lon: 37.6273, address: 'Москва, точка 2', timestampMs: nowMs - 1800_000 });
    app.server.db.insertGeo({ login: 'eng_beta', fio: 'Бета Борис', lat: 59.9343, lon: 30.3351, address: 'СПб, точка 1', timestampMs: nowMs - 1200_000 });

    // RBAC: anonymous -> 401, engineer -> 403
    for (const ep of [
      '/api/manager/export/stats.xlsx',
      '/api/manager/export/pivot.xlsx',
      '/api/manager/export/routes-data',
      '/api/manager/export/map-report.html'
    ]) {
      assert.equal((await fetch(`${app.baseUrl}${ep}`)).status, 401);
      const engTok = signSessionCookie({ username: 'eng_alpha', displayName: 'Альфа', role: 'engineer' }, secret);
      assert.equal((await fetch(`${app.baseUrl}${ep}`, { headers: { Authorization: `Bearer ${engTok}` } })).status, 403);
    }

    const mgrAuth = await (await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_demo', password: 'ManagerPassword!1' })
    })).json();
    const mgrHdrs = { Authorization: `Bearer ${mgrAuth.token}` };

    // Strict 400 validation
    for (const bad of [
      '/api/manager/export/stats.xlsx?day=2026-02-30',
      '/api/manager/export/pivot.xlsx?groupBy=invalid',
      '/api/manager/export/routes-data?scope=invalid',
      '/api/manager/export/map-report.html?from=2026-12-20&to=2026-12-10'
    ]) {
      assert.equal((await fetch(`${app.baseUrl}${bad}`, { headers: mgrHdrs })).status, 400, `Expected 400 for ${bad}`);
    }

    // 1. GET /api/manager/export/stats.xlsx
    const statsXlsxResp = await fetch(`${app.baseUrl}/api/manager/export/stats.xlsx?preset=7d&tzOffsetMinutes=180`, { headers: mgrHdrs });
    assert.equal(statsXlsxResp.status, 200);
    assert.equal(statsXlsxResp.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.ok(statsXlsxResp.headers.get('content-disposition').includes('IntraService_Statistika_'));
    const statsBuf = Buffer.from(await statsXlsxResp.arrayBuffer());
    assert.equal(statsBuf.subarray(0, 4).toString('binary'), 'PK\x03\x04');
    const statsFiles = readZipEntries(statsBuf);
    assert.ok(statsFiles.has('[Content_Types].xml'));
    assert.ok(statsFiles.has('xl/workbook.xml'));
    assert.ok(statsFiles.has('xl/styles.xml'));
    assert.ok(statsFiles.has('xl/worksheets/sheet1.xml'));
    assert.ok(statsFiles.has('xl/worksheets/sheet2.xml'));

    const wbXml = statsFiles.get('xl/workbook.xml');
    assert.ok(wbXml.includes('Сводка по инженерам'));
    assert.ok(wbXml.includes('Детализация заявок'));

    const stylesXml = statsFiles.get('xl/styles.xml');
    assert.ok(stylesXml.includes('FFDCEBFF'));
    assert.ok(stylesXml.includes('style="thin"'));
    assert.ok(stylesXml.includes('horizontal="center"'));
    assert.ok(stylesXml.includes('formatCode="0.0%"'));

    const sheet1Xml = statsFiles.get('xl/worksheets/sheet1.xml');
    assert.ok(sheet1Xml.includes('ySplit="4"'));
    assert.ok(sheet1Xml.includes('state="frozen"'));
    assert.ok(sheet1Xml.includes('<autoFilter ref="A4:J'));
    assert.ok(sheet1Xml.includes('Альфа Алексей'));
    assert.ok(!sheet1Xml.includes('Стасюк'));

    const sheet2Xml = statsFiles.get('xl/worksheets/sheet2.xml');
    assert.ok(sheet2Xml.includes('ySplit="3"'));
    assert.ok(sheet2Xml.includes('&apos;=CMD|&quot;/C calc&quot;!A0'));

    // 2. GET /api/manager/export/pivot.xlsx with multi-partner logins filter & department grouping
    const pivotResp = await fetch(`${app.baseUrl}/api/manager/export/pivot.xlsx?preset=7d&logins=eng_alpha,eng_beta&groupBy=department&tzOffsetMinutes=180`, { headers: mgrHdrs });
    assert.equal(pivotResp.status, 200);
    assert.ok(pivotResp.headers.get('content-disposition').includes('IntraService_Svodnaya_'));
    const pivotBuf = Buffer.from(await pivotResp.arrayBuffer());
    const pivotFiles = readZipEntries(pivotBuf);
    assert.ok(pivotFiles.has('xl/worksheets/sheet1.xml'));
    assert.ok(pivotFiles.has('xl/worksheets/sheet2.xml'));
    assert.ok(pivotFiles.has('xl/worksheets/sheet3.xml'));

    const pWbXml = pivotFiles.get('xl/workbook.xml');
    assert.ok(pWbXml.includes('Сводная по группам'));
    assert.ok(pWbXml.includes('Матрица по дням'));
    assert.ok(pWbXml.includes('Заявки по партнерам'));

    const p1Xml = pivotFiles.get('xl/worksheets/sheet1.xml');
    assert.ok(p1Xml.includes('summaryBelow="0"'));
    assert.ok(p1Xml.includes('outlineLevel="1"'));
    assert.ok(p1Xml.includes('СЦ Москва'));

    const p2Xml = pivotFiles.get('xl/worksheets/sheet2.xml');
    assert.ok(p2Xml.includes('xSplit="1" ySplit="4"'));
    assert.ok(p2Xml.includes('state="frozen"'));

    // 3. GET /api/manager/export/routes-data
    const routesResp = await fetch(`${app.baseUrl}/api/manager/export/routes-data?preset=7d&logins=eng_alpha,eng_beta,p.stasyuk&tzOffsetMinutes=180`, { headers: mgrHdrs });
    assert.equal(routesResp.status, 200);
    const routesJson = await routesResp.json();
    assert.equal(routesJson.ok, true);
    assert.equal(routesJson.engineers.length, 2);
    assert.equal(routesJson.summary.totalPoints, 3);
    assert.ok(routesJson.summary.totalDistanceKm > 0.5);
    const alphaRoute = routesJson.engineers.find((e) => e.login === 'eng_alpha');
    assert.equal(alphaRoute.pointCount, 2);
    assert.ok(alphaRoute.distanceKm > 0.5);
    assert.ok(/^#[0-9a-f]{6}$/i.test(alphaRoute.color));

    // 4. GET /api/manager/export/map-report.html
    const htmlResp = await fetch(`${app.baseUrl}/api/manager/export/map-report.html?preset=7d&logins=eng_alpha,eng_beta&tzOffsetMinutes=180`, { headers: mgrHdrs });
    assert.equal(htmlResp.status, 200);
    assert.ok(htmlResp.headers.get('content-disposition').includes('IntraService_Karta_'));
    const htmlText = await htmlResp.text();
    assert.ok(htmlText.includes('<svg class="map-svg"'));
    assert.ok(htmlText.includes('<polyline'));
    assert.ok(htmlText.includes('Альфа Алексей'));
    assert.ok(!htmlText.includes('Стасюк'));

    // 5. Single login query fallback (P1-301) + non-mine explicit login not dropped when filterConfigured=true
    const prefSetResp = await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...mgrHdrs },
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['eng_alpha'] })
    });
    assert.equal(prefSetResp.status, 200);
    const singleLoginRoutes = await (await fetch(`${app.baseUrl}/api/manager/export/routes-data?preset=7d&login=eng_beta&tzOffsetMinutes=180`, { headers: mgrHdrs })).json();
    assert.equal(singleLoginRoutes.ok, true);
    assert.deepEqual(singleLoginRoutes.engineers.map((e) => e.login), ['eng_beta']);

    // 6. Indented formula-like engineer name in pivot.xlsx is neutralized in worksheet XML
    app.server.db.upsertDirectoryEngineers([
      {
        login: 'eng_formula',
        fio: '=CMD|calc',
        intraUserId: 109,
        department: 'СЦ Тест',
        tickets: [{ id: 3099, name: 'Тест', statusName: 'В работе', bucket: 'IN_WORK', createdAt: `${todayIso}T09:00:00+03:00` }]
      }
    ], nowMs, { pruneStale: false });
    const formulaPivotResp = await fetch(`${app.baseUrl}/api/manager/export/pivot.xlsx?preset=7d&login=eng_formula&groupBy=department&tzOffsetMinutes=180`, { headers: mgrHdrs });
    assert.equal(formulaPivotResp.status, 200);
    const formulaPivotFiles = readZipEntries(Buffer.from(await formulaPivotResp.arrayBuffer()));
    assert.ok(formulaPivotFiles.get('xl/worksheets/sheet1.xml').includes('&apos;  =CMD|calc'));
  } finally {
    await app.close();
  }
});

test('isServerEntrypoint matches direct and atomic-symlinked release paths and rejects other/empty paths', () => {
  const realServerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const realServerFile = path.join(realServerDir, 'src', 'server.js');
  const realServerUrl = pathToFileURL(fs.realpathSync(realServerFile)).href;

  // 1. Direct path returns true
  assert.equal(isServerEntrypoint(realServerFile, realServerUrl), true);

  // 2. Atomic-symlink deployment layout (symlink/junction to releases/<ts>/server and to real server/)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intra-entrypoint-test-'));
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  const realServerLink = path.join(tmpDir, 'server-real-link');
  const releaseServerDir = path.join(tmpDir, 'releases', '20261229-100000', 'server');
  const releaseEntryFile = path.join(releaseServerDir, 'src', 'server.js');
  const atomicSymlinkDir = path.join(tmpDir, 'server');
  const atomicArgvPath = path.join(atomicSymlinkDir, 'src', 'server.js');
  try {
    fs.mkdirSync(path.dirname(releaseEntryFile), { recursive: true });
    fs.writeFileSync(releaseEntryFile, '// mock server entrypoint\n', 'utf8');
    fs.symlinkSync(releaseServerDir, atomicSymlinkDir, linkType);
    fs.symlinkSync(realServerDir, realServerLink, linkType);

    const releaseModuleUrl = pathToFileURL(fs.realpathSync(releaseEntryFile)).href;
    // Confirm naive path.resolve comparison fails on symlinked deploy path
    assert.notEqual(path.resolve(atomicArgvPath), path.resolve(fileURLToPath(releaseModuleUrl)));
    assert.equal(isServerEntrypoint(atomicArgvPath, releaseModuleUrl), true);

    // Symlinked real server/ directory against real server.js URL
    const linkedRealArgv = path.join(realServerLink, 'src', 'server.js');
    assert.equal(isServerEntrypoint(linkedRealArgv, realServerUrl), true);

    // 3. Different script path, non-existent path, and empty/invalid inputs return false
    const otherScript = path.join(realServerDir, 'src', 'auth.js');
    assert.equal(isServerEntrypoint(otherScript, realServerUrl), false);
    assert.equal(isServerEntrypoint(path.join(tmpDir, 'does-not-exist', 'server.js'), realServerUrl), false);
    assert.equal(isServerEntrypoint('', realServerUrl), false);
    assert.equal(isServerEntrypoint('   ', realServerUrl), false);
    assert.equal(isServerEntrypoint(undefined, realServerUrl), false);
    assert.equal(isServerEntrypoint(null, realServerUrl), false);
    assert.equal(isServerEntrypoint(realServerFile, ''), false);
    assert.equal(isServerEntrypoint(realServerFile, 'file://[::1'), false);
  } finally {
    try {
      fs.unlinkSync(realServerLink);
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
    try {
      fs.unlinkSync(atomicSymlinkDir);
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('2.19.0 P0-401/P0-402/P1-401 strict registration-date (created_ms) filtering, yesterday_today preset & labels, expanded createdRaw, and multi-contractor XLSX/Pivot/Routes exports', async () => {
  // 1. Unit check resolveStatsPeriod labels and exact bounds for all presets (including yesterday_today & 2d alias)
  const fixedNowMs = Date.UTC(2026, 11, 29, 9, 0, 0); // 29.12.2026 12:00 MSK
  const pToday = resolveStatsPeriod({ preset: 'today', tzOffsetMinutes: 180, nowMs: fixedNowMs });
  assert.equal(pToday.ok, true);
  assert.equal(pToday.preset, 'today');
  assert.equal(pToday.label, 'Сегодня');
  assert.equal(pToday.from, '2026-12-29');
  assert.equal(pToday.to, '2026-12-29');

  const pYest = resolveStatsPeriod({ preset: 'yesterday', tzOffsetMinutes: 180, nowMs: fixedNowMs });
  assert.equal(pYest.ok, true);
  assert.equal(pYest.preset, 'yesterday');
  assert.equal(pYest.label, 'Вчера');
  assert.equal(pYest.from, '2026-12-28');
  assert.equal(pYest.to, '2026-12-28');

  for (const rawPreset of ['yesterday_today', '2d', 'YESTERDAY_TODAY', '2D']) {
    const pYT = resolveStatsPeriod({ preset: rawPreset, tzOffsetMinutes: 180, nowMs: fixedNowMs });
    assert.equal(pYT.ok, true);
    assert.equal(pYT.preset, 'yesterday_today');
    assert.equal(pYT.label, 'Вчера и Сегодня');
    assert.equal(pYT.from, '2026-12-28');
    assert.equal(pYT.to, '2026-12-29');
    assert.equal(pYT.startMs, pYest.startMs);
    assert.equal(pYT.endMs, pToday.endMs);
    assert.equal(pYT.endMs - pYT.startMs, 48 * 60 * 60_000);
  }

  assert.equal(resolveStatsPeriod({ preset: '7d', tzOffsetMinutes: 180, nowMs: fixedNowMs }).label, '7 дней');
  assert.equal(resolveStatsPeriod({ preset: '30d', tzOffsetMinutes: 180, nowMs: fixedNowMs }).label, '30 дней');
  assert.equal(resolveStatsPeriod({ preset: 'month', tzOffsetMinutes: 180, nowMs: fixedNowMs }).label, 'Текущий месяц');
  assert.equal(resolveStatsPeriod({ day: '2026-12-15', tzOffsetMinutes: 180, nowMs: fixedNowMs }).label, '15.12.2026');
  assert.equal(
    resolveStatsPeriod({ fromDate: '2026-12-10', toDate: '2026-12-20', tzOffsetMinutes: 180, nowMs: fixedNowMs }).label,
    '10.12.2026 - 20.12.2026'
  );

  // 2. syncIntraServiceDirectory extracts DateCreated / CreatedDate / RegistrationDate fallbacks
  const syncRes = await syncIntraServiceDirectory({
    basicAuth: 'dGVzdDp0ZXN0',
    requestFn: async (url) => {
      if (url.includes('/api/usergroup?')) return { ok: true, status: 200, data: { UserGroups: [{ Id: 10, Name: 'Подрядчики' }] } };
      if (url.includes('/api/company?')) return { ok: true, status: 200, data: { Companies: [] } };
      if (url.includes('/api/department?')) return { ok: false, status: 404, data: null };
      if (url.includes('/api/task?') && url.includes('archive=false')) {
        return {
          ok: true,
          status: 200,
          data: {
            Statuses: [{ Id: 1, Name: 'В работе', IsFinal: false }],
            Tasks: [
              { Id: 9101, Name: 'По DateCreated', StatusId: 1, ExecutorId: 101, DateCreated: '2026-12-28T09:00:00Z' },
              { Id: 9102, Name: 'По CreatedDate', StatusId: 1, ExecutorId: 101, CreatedDate: '2026-12-29T08:00:00Z' },
              { Id: 9103, Name: 'По RegistrationDate', StatusId: 1, ExecutorId: 101, RegistrationDate: '29.12.2026 12:30' }
            ]
          }
        };
      }
      if (url.includes('/api/task?') && url.includes('archive=true')) {
        return { ok: true, status: 200, data: { Tasks: [] } };
      }
      if (url.includes('/api/user?')) {
        return { ok: true, status: 200, data: { Users: [{ Id: 101, Login: 'eng_dates', Name: 'Даты Инженер', UserGroupIds: '10' }] } };
      }
      return { ok: false, status: 404, data: null };
    }
  });
  assert.equal(syncRes.engineers.length, 1);
  const syncedTix = new Map(syncRes.engineers[0].tickets.map((t) => [t.id, t]));
  assert.equal(syncedTix.get(9101).createdMs, Date.UTC(2026, 11, 28, 9, 0, 0));
  assert.equal(syncedTix.get(9102).createdMs, Date.UTC(2026, 11, 29, 8, 0, 0));
  assert.equal(syncedTix.get(9103).createdMs, Date.UTC(2026, 11, 29, 9, 30, 0));

  // 3. End-to-end exports: stats.xlsx, pivot.xlsx (daily matrix strictly by created_ms), routes-data
  const app = await startTestServer();
  try {
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60_000;
    const pad2 = (v) => String(v).padStart(2, '0');
    const toMskIso = (ms) => {
      const d = new Date(ms + 180 * 60_000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    };
    const todayIso = toMskIso(nowMs);
    const yesterdayIso = toMskIso(nowMs - dayMs);
    const tenDaysAgoIso = toMskIso(nowMs - 10 * dayMs);

    app.server.db.upsertDirectoryEngineers([
      {
        login: 'eng_alpha',
        fio: 'Альфа Алексей',
        intraUserId: 101,
        department: 'СЦ Москва',
        tickets: [
          {
            id: 4001,
            name: 'Альфа сегодня в работе',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: false,
            serviceName: 'Ремонт МФУ',
            createdAt: `${todayIso}T10:00:00+03:00`
          },
          {
            id: 4002,
            name: 'Альфа вчера, закрыта сегодня',
            statusName: 'Закрыта',
            bucket: 'COMPLETED',
            isOverdue: false,
            serviceName: 'ТО',
            createdAt: `${yesterdayIso}T09:00:00+03:00`,
            changedAt: `${todayIso}T13:00:00+03:00`,
            closedAt: `${todayIso}T13:00:00+03:00`
          },
          {
            id: 4003,
            name: 'Альфа вчера в работе',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: false,
            serviceName: 'Выезд',
            createdAt: `${yesterdayIso}T15:00:00+03:00`
          },
          {
            id: 4004,
            name: 'Альфа 10 дней назад просрочена',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: true,
            serviceName: 'Ремонт МФУ',
            createdAt: `${tenDaysAgoIso}T08:00:00+03:00`,
            changedAt: `${todayIso}T10:00:00+03:00`
          }
        ]
      },
      {
        login: 'eng_beta',
        fio: 'Бета Борис',
        intraUserId: 102,
        department: 'Подрядчики',
        tickets: [
          {
            id: 4005,
            name: 'Бета вчера закрыта',
            statusName: 'Закрыта',
            bucket: 'COMPLETED',
            isOverdue: false,
            serviceName: 'ТО',
            createdAt: `${yesterdayIso}T11:00:00+03:00`,
            closedAt: `${yesterdayIso}T17:00:00+03:00`
          },
          {
            id: 4006,
            name: 'Бета 10 дней назад открыта',
            statusName: 'В работе',
            bucket: 'IN_WORK',
            isOverdue: true,
            serviceName: 'Выезд',
            createdAt: `${tenDaysAgoIso}T09:00:00+03:00`
          }
        ]
      }
    ], nowMs, { pruneStale: false });

    const mgrAuth = await (await fetch(`${app.baseUrl}/api/app-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'mgr_demo', password: 'ManagerPassword!1' })
    })).json();
    const mgrHdrs = { Authorization: `Bearer ${mgrAuth.token}`, 'Content-Type': 'application/json' };

    // Configure manager prefs to ONLY eng_beta to prove explicit logins=eng_alpha still overrides via scope=all fallback
    await fetch(`${app.baseUrl}/api/manager/preferences`, {
      method: 'POST',
      headers: mgrHdrs,
      body: JSON.stringify({ filterConfigured: true, selectedLogins: ['eng_beta'] })
    });

    // Helper to parse row cells from worksheet XML
    const parseWorksheetRows = (xml) => {
      const rows = [];
      for (const rm of xml.matchAll(/<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
        const rowNum = Number(rm[1]);
        const cells = [];
        for (const cm of rm[2].matchAll(/<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const attrs = cm[1] || '';
          const inner = cm[2] || '';
          if (/\bt="n"/.test(attrs)) {
            const vm = /<v>([^<]*)<\/v>/.exec(inner);
            cells.push(vm ? Number(vm[1]) : 0);
          } else {
            const tm = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
            cells.push(tm ? tm[1] : '');
          }
        }
        rows.push({ rowNum, cells });
      }
      return rows;
    };

    // 3a. stats.xlsx?preset=today&logins=eng_alpha -> ONLY eng_alpha, ONLY ticket 4001 (registered Today)
    const todayStatsResp = await fetch(
      `${app.baseUrl}/api/manager/export/stats.xlsx?preset=today&logins=eng_alpha&tzOffsetMinutes=180`,
      { headers: mgrHdrs }
    );
    assert.equal(todayStatsResp.status, 200);
    const todayStatsFiles = readZipEntries(Buffer.from(await todayStatsResp.arrayBuffer()));
    const tsSheet1 = todayStatsFiles.get('xl/worksheets/sheet1.xml');
    const tsSheet2 = todayStatsFiles.get('xl/worksheets/sheet2.xml');
    assert.ok(tsSheet1.includes('По дате регистрации'));
    assert.ok(tsSheet1.includes('Выбрано подрядчиков: 1'));
    assert.ok(tsSheet1.includes('Альфа Алексей'));
    assert.equal(tsSheet1.includes('Бета Борис'), false);
    assert.ok(tsSheet2.includes('По дате регистрации'));
    assert.ok(tsSheet2.includes('Альфа сегодня в работе'));
    assert.equal(tsSheet2.includes('Альфа вчера, закрыта сегодня'), false);
    assert.equal(tsSheet2.includes('Альфа 10 дней назад просрочена'), false);
    assert.equal(tsSheet2.includes('Бета вчера закрыта'), false);

    // Verify numeric total in Sheet 1 eng_alpha row (row 5): total=1, inProgress=1, completed=0, overdue=0
    const ts1Rows = parseWorksheetRows(tsSheet1);
    const alphaSummaryRow = ts1Rows.find((r) => r.cells.includes('eng_alpha'));
    assert.ok(alphaSummaryRow);
    assert.equal(alphaSummaryRow.cells[5], 1); // totalCount
    assert.equal(alphaSummaryRow.cells[6], 1); // inProgressCount
    assert.equal(alphaSummaryRow.cells[7], 0); // completedCount
    assert.equal(alphaSummaryRow.cells[8], 0); // overdueCount

    // 3b. stats.xlsx?preset=yesterday_today&logins=eng_alpha,eng_beta -> both contractors, Yesterday+Today tickets only (4001, 4002, 4003, 4005)
    const ytStatsResp = await fetch(
      `${app.baseUrl}/api/manager/export/stats.xlsx?preset=yesterday_today&logins=eng_alpha,eng_beta&tzOffsetMinutes=180`,
      { headers: mgrHdrs }
    );
    assert.equal(ytStatsResp.status, 200);
    const ytStatsFiles = readZipEntries(Buffer.from(await ytStatsResp.arrayBuffer()));
    const ytS1 = ytStatsFiles.get('xl/worksheets/sheet1.xml');
    const ytS2 = ytStatsFiles.get('xl/worksheets/sheet2.xml');
    assert.ok(ytS1.includes('Выбрано подрядчиков: 2'));
    assert.ok(ytS1.includes('Альфа Алексей'));
    assert.ok(ytS1.includes('Бета Борис'));
    assert.ok(ytS2.includes('Альфа сегодня в работе'));
    assert.ok(ytS2.includes('Альфа вчера, закрыта сегодня'));
    assert.ok(ytS2.includes('Альфа вчера в работе'));
    assert.ok(ytS2.includes('Бета вчера закрыта'));
    assert.equal(ytS2.includes('Альфа 10 дней назад просрочена'), false);
    assert.equal(ytS2.includes('Бета 10 дней назад открыта'), false);

    // 3c. pivot.xlsx?preset=yesterday_today&logins=eng_alpha,eng_beta&groupBy=partner -> Матрица по дням strictly buckets by created_ms!
    // Ticket 4002 was registered Yesterday and closed Today -> MUST land in Yesterday column (2 for eng_alpha on Yesterday, 1 on Today)!
    const pivotResp = await fetch(
      `${app.baseUrl}/api/manager/export/pivot.xlsx?preset=yesterday_today&logins=eng_alpha,eng_beta&groupBy=partner&tzOffsetMinutes=180`,
      { headers: mgrHdrs }
    );
    assert.equal(pivotResp.status, 200);
    const pivotFiles = readZipEntries(Buffer.from(await pivotResp.arrayBuffer()));
    const p1Xml = pivotFiles.get('xl/worksheets/sheet1.xml');
    const p2Xml = pivotFiles.get('xl/worksheets/sheet2.xml');
    assert.ok(p1Xml.includes('По дате регистрации'));
    assert.ok(p1Xml.includes('Выбрано подрядчиков: 2'));
    assert.ok(p2Xml.includes('По дате регистрации'));

    const p2Rows = parseWorksheetRows(p2Xml);
    const p2Alpha = p2Rows.find((r) => r.cells[0] === 'Альфа Алексей');
    const p2Beta = p2Rows.find((r) => r.cells[0] === 'Бета Борис');
    const p2Total = p2Rows.find((r) => r.cells[0] === 'ИТОГО');
    assert.ok(p2Alpha && p2Beta && p2Total);
    // Columns in Матрица по дням: [Name, Yesterday, Today, Всего, Выполнено, Просрочено]
    assert.deepEqual(p2Alpha.cells.slice(1), [2, 1, 3, 1, 0]);
    assert.deepEqual(p2Beta.cells.slice(1), [1, 0, 1, 1, 0]);
    assert.deepEqual(p2Total.cells.slice(1), [3, 1, 4, 2, 0]);

    // 3d. routes-data?preset=yesterday_today&logins=eng_alpha -> ONLY eng_alpha, ONLY Yesterday+Today registered tickets (3 total, 0 overdue)
    const routesYT = await (await fetch(
      `${app.baseUrl}/api/manager/export/routes-data?preset=yesterday_today&logins=eng_alpha&tzOffsetMinutes=180`,
      { headers: mgrHdrs }
    )).json();
    assert.equal(routesYT.ok, true);
    assert.equal(routesYT.period.preset, 'yesterday_today');
    assert.equal(routesYT.period.label, 'Вчера и Сегодня');
    assert.equal(routesYT.period.from, yesterdayIso);
    assert.equal(routesYT.period.to, todayIso);
    assert.equal(routesYT.engineers.length, 1);
    assert.equal(routesYT.engineers[0].login, 'eng_alpha');
    assert.equal(routesYT.engineers[0].totalCount, 3);
    assert.equal(routesYT.engineers[0].inProgressCount, 2);
    assert.equal(routesYT.engineers[0].completedCount, 1);
    assert.equal(routesYT.engineers[0].overdueCount, 0);
    assert.equal(routesYT.summary.totalCount, 3);

    // routes-data?preset=today&logins=eng_alpha -> ONLY 1 ticket registered Today
    const routesToday = await (await fetch(
      `${app.baseUrl}/api/manager/export/routes-data?preset=today&logins=eng_alpha&tzOffsetMinutes=180`,
      { headers: mgrHdrs }
    )).json();
    assert.equal(routesToday.period.label, 'Сегодня');
    assert.equal(routesToday.summary.totalCount, 1);
    assert.equal(routesToday.summary.overdueCount, 0);
  } finally {
    await app.close();
  }
});

test('2.20.0 P0-502/P2-501 STORM PRISM vendor fallback, traversal guard, icon fallback, and SERVER_VERSION', async () => {
  const app = await startTestServer();
  try {
    // 1. /api/health exposes SERVER_VERSION = 2.20.0
    const healthResp = await fetch(`${app.baseUrl}/api/health`);
    assert.equal(healthResp.status, 200);
    const health = await healthResp.json();
    assert.equal(health.ok, true);
    assert.equal(health.version, '2.20.0');

    // 2. STORM PRISM CSS & JS served with proper MIME types
    const prismCss = await fetch(`${app.baseUrl}/vendor/storm_prism/storm_prism.css`);
    assert.equal(prismCss.status, 200);
    assert.ok(String(prismCss.headers.get('content-type') || '').includes('text/css'));
    assert.equal(prismCss.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(prismCss.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(prismCss.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const prismCssText = await prismCss.text();
    assert.ok(prismCssText.length > 0);

    const prismJs = await fetch(`${app.baseUrl}/vendor/storm_prism/storm_prism.js`);
    assert.equal(prismJs.status, 200);
    assert.ok(String(prismJs.headers.get('content-type') || '').includes('javascript'));
    assert.equal(prismJs.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(prismJs.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(prismJs.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const prismJsText = await prismJs.text();
    assert.ok(prismJsText.length > 0);

    // 3. Leaflet vendor fallback still works
    const leafletCss = await fetch(`${app.baseUrl}/vendor/leaflet/leaflet.css`);
    assert.equal(leafletCss.status, 200);
    assert.ok(String(leafletCss.headers.get('content-type') || '').includes('text/css'));
    assert.equal(leafletCss.headers.get('x-content-type-options'), 'nosniff');

    // 4. Static portal headers and %00 null-byte rejection
    const portalResp = await fetch(`${app.baseUrl}/portal/`);
    assert.equal(portalResp.status, 200);
    assert.equal(portalResp.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(portalResp.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(portalResp.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const portalNullByte = await fetch(`${app.baseUrl}/portal/index.html%00.js`);
    assert.equal(portalNullByte.status, 400);

    const vendorNullByte = await fetch(`${app.baseUrl}/vendor/storm_prism/storm_prism.css%00.js`);
    assert.equal(vendorNullByte.status, 400);

    // 5. Path traversal blocked (both raw normalized and percent-encoded)
    const rawTraversal = await fetch(`${app.baseUrl}/vendor/storm_prism/../../package.json`);
    assert.ok(rawTraversal.status === 403 || rawTraversal.status === 404);

    const encTraversal = await fetch(`${app.baseUrl}/vendor/storm_prism/%2e%2e/%2e%2e/package.json`);
    assert.ok(encTraversal.status === 403 || encTraversal.status === 404);

    const backslashTraversal = await fetch(`${app.baseUrl}/vendor/storm_prism/..%5c..%5cpackage.json`);
    assert.ok(backslashTraversal.status === 403 || backslashTraversal.status === 404);

    const missingVendor = await fetch(`${app.baseUrl}/vendor/storm_prism/does_not_exist.css`);
    assert.equal(missingVendor.status, 404);

    const badEncoding = await fetch(`${app.baseUrl}/vendor/storm_prism/%E0%A4%A`);
    assert.equal(badEncoding.status, 400);

    // 6. Icon routes return 200 image/x-icon if present or clean 404 if missing
    for (const iconPath of ['/favicon.ico', '/AppIcon.ico', '/portal/favicon.ico', '/portal/AppIcon.ico']) {
      const iconResp = await fetch(`${app.baseUrl}${iconPath}`);
      if (iconResp.status === 200) {
        assert.ok(String(iconResp.headers.get('content-type') || '').includes('image/x-icon'));
      } else {
        assert.equal(iconResp.status, 404);
      }
    }
  } finally {
    await app.close();
  }
});
