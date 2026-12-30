import assert from 'node:assert/strict';
import test from 'node:test';
import { ORIGIN, addMember, login, makeApp, rpc } from './helpers.js';

const setup = async () => {
  const app = makeApp();
  const admin = (await login(app, '1111')).cookie;
  await login(app, '2222');
  await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED');
  return { app, admin, viewer: (await login(app, '2222')).cookie };
};

test('이름: 자기 것은 뷰어도, 남의 것은 슈퍼어드민만. 처음에는 카카오 닉네임이 저장되고, 고치면 다시 로그인해도 남는다', async () => {
  const { app, admin, viewer } = await setup();
  const nameOf = async (id) => (await rpc(app, admin, 'apiGetAdmins')).body.data.find((a) => a.kakao_id === id).name;
  assert.equal((await rpc(app, viewer, 'apiSetMyName', '  도   윤 ')).body.data, '도 윤');
  await login(app, '2222');
  assert.equal(await nameOf('2222'), '도 윤');
  assert.equal(await nameOf('1111'), '닉1111');
  assert.equal((await rpc(app, viewer, 'apiLoadInitialData')).body.data.me.name, '도 윤');
  assert.match((await rpc(app, viewer, 'apiSetAdminName', '1111', 'x')).body.message, /보기 전용/);
  await rpc(app, admin, 'apiSetAdminName', '2222', '서연');
  assert.equal(await nameOf('2222'), '서연');
  assert.match((await rpc(app, admin, 'apiSetAdminName', '2222', '가'.repeat(21))).body.message, /20자/);
  assert.match((await rpc(app, admin, 'apiSetAdminName', '9999', 'x')).body.message, /계정이 없/);
  assert.match((await rpc(app, admin, 'apiSetAdminName', '2222', ' ')).body.message, /이름을 입력/);
  assert.equal(await nameOf('2222'), '서연');
  // 회원이 연결되면 본인도 슈퍼어드민도 못 고치고, 풀면 다시 고친다
  const id = addMember(app.raw, { name: '하늘' });
  await rpc(app, admin, 'apiSetAdminMember', '2222', id);
  assert.match((await rpc(app, viewer, 'apiSetMyName', 'x')).body.message, /연결된 회원/);
  assert.match((await rpc(app, admin, 'apiSetAdminName', '2222', 'x')).body.message, /연결된 회원/);
  await rpc(app, admin, 'apiSetAdminMember', '2222', null);
  assert.equal((await rpc(app, viewer, 'apiSetMyName', '지안')).body.data, '지안');
});

test('가입 신청 알림: 새 신청 때만 슈퍼어드민 기기로, 서명이 맞고, 없어진 기기는 지운다', async (t) => {
  const { app, admin, viewer } = await setup();
  const sent = [];
  let status = 201;
  t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push({ url: String(url), ...init }); return new Response(null, { status }); });
  const count = () => app.raw.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n;

  const endpoint = 'https://push.example.test/abc';
  for (const name of ['apiGetPushKey', 'apiGetPendingAdmins', 'apiSavePushSubscription']) assert.match((await rpc(app, viewer, name, endpoint)).body.message, /보기 전용/, name);
  assert.equal((await rpc(app, admin, 'apiSavePushSubscription', 'http://push.example.test/abc')).body.success, false);
  assert.equal((await rpc(app, admin, 'apiSavePushSubscription', endpoint)).body.success, true);
  assert.equal(sent.length, 1); // 켜자마자 확인 신호

  const [, jwt, k] = sent[0].headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
  assert.equal(k, (await rpc(app, admin, 'apiGetPushKey')).body.data);
  const [head, claims, sig] = jwt.split('.');
  const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(sig, 'base64url'), Buffer.from(`${head}.${claims}`)));
  const { aud, sub } = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.deepEqual([aud, sub], ['https://push.example.test', ORIGIN]);

  await login(app, '3333');
  assert.equal(sent.length, 2);
  assert.deepEqual((await rpc(app, admin, 'apiGetPendingAdmins')).body.data, ['닉3333']);
  // 대기 중 재로그인은 조용히(초 단위로 비교하므로 신청 시각을 과거로)
  app.raw.prepare("UPDATE admins SET created_at = '2026-01-01 00:00:00' WHERE kakao_id = '3333'").run();
  await login(app, '3333');
  assert.equal(sent.length, 2);

  // 알림 서버가 죽어도 가입 신청은 된다
  status = 500;
  assert.equal((await login(app, '4444')).cb.headers.get('location'), '/login?pending');
  assert.equal(count(), 1);
  status = 410;
  await login(app, '5555');
  assert.equal(count(), 0);
});

test('봇 장애 알림 웹훅: Bearer 인증 후 logs(UNREAD) 저장 + 푸시 발송 + 통합 알림 조회/읽음 처리', async (t) => {
  const app = makeApp({ JSOG_BOT_TOKEN: 'bot-secret', JSOG_BOT_NAME: '쭈삼이' });
  const admin = (await login(app, '1111')).cookie;
  await login(app, '2222');
  await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED');
  const viewer = (await login(app, '2222')).cookie;
  await login(app, '3333'); // 승인 대기 1명

  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push({ url: String(url), ...init }); return new Response(null, { status: 201 }); });
  await rpc(app, admin, 'apiSavePushSubscription', 'https://push.example.test/sub1');
  assert.equal(sent.length, 1);

  // 뷰어는 알림 조회·읽음 불가
  assert.match((await rpc(app, viewer, 'apiGetNotifications')).body.message, /보기 전용/);
  assert.match((await rpc(app, viewer, 'apiMarkAlertsRead', null)).body.message, /보기 전용/);

  // 잘못된 토큰·빈 title 차단
  const postAlert = (token, body) =>
    app.request('/api/bot/alert', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await postAlert('wrong', { title: 'x' })).status, 401);
  assert.equal((await postAlert('bot-secret', { title: '  ' })).status, 400);

  // 정상 장애 알림 수신 → 푸시 발송 + 통합 알림 반영
  const res = await postAlert('bot-secret', { kind: 'listener_disconnected', title: '봇 리스너 끊김', message: '재연결 요청함' });
  assert.equal(res.status, 200);
  const { ok, id } = await res.json();
  assert.equal(ok, true);
  assert.ok(id);
  assert.equal(sent.length, 2);

  const n1 = (await rpc(app, admin, 'apiGetNotifications')).body.data;
  assert.deepEqual(n1.pendingAdmins, ['닉3333']);
  assert.equal(n1.unreadAlerts.length, 1);
  assert.equal(n1.unreadAlerts[0].id, id);
  assert.equal(n1.unreadAlerts[0].title, '봇 리스너 끊김');
  assert.equal(n1.total, 2);

  // 단건 읽음 처리 → unreadAlerts 0건, pendingAdmins 1명 유지
  assert.equal((await rpc(app, admin, 'apiMarkAlertsRead', id)).body.data, 1);
  const n2 = (await rpc(app, admin, 'apiGetNotifications')).body.data;
  assert.equal(n2.unreadAlerts.length, 0);
  assert.equal(n2.total, 1);

  // 여러 건 등록 후 모두 읽음 처리
  await postAlert('bot-secret', { kind: 'batch_error', title: '배치 실패 1' });
  await postAlert('bot-secret', { kind: 'batch_error', title: '배치 실패 2' });
  assert.equal((await rpc(app, admin, 'apiMarkAlertsRead', null)).body.data, 2);
  assert.equal((await rpc(app, admin, 'apiGetNotifications')).body.data.unreadAlerts.length, 0);
});

test('봇 하트비트 & /api/bot/health: 15분 초과 시 1회 알림 + 503, 복구 후 재감지, 저배터리 사전 경고', async (t) => {
  const app = makeApp({ JSOG_BOT_TOKEN: 'bot-secret', JSOG_BOT_NAME: '쭈삼이' });
  const admin = (await login(app, '1111')).cookie;
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push({ url: String(url), ...init }); return new Response(null, { status: 201 }); });
  await rpc(app, admin, 'apiSavePushSubscription', 'https://push.example.test/sub-hb');
  assert.equal(sent.length, 1);

  const postHb = (body, token = 'bot-secret') =>
    app.request('/api/bot/heartbeat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  // 첫 핑 전에는 오탐 없이 200 ok
  assert.equal((await app.request('/api/bot/health')).status, 200);
  assert.equal((await postHb({}, 'wrong')).status, 401);

  // 정상 핑 수신 → 200 ok
  assert.equal((await postHb({ battery: 80, charging: true, listenerConnected: true })).status, 200);
  assert.equal((await app.request('/api/bot/health')).status, 200);
  assert.equal(sent.length, 1);

  // 16분 전으로 되돌림 → 첫 폴링에서만 503 + 푸시 1회, 두 번째 폴링은 중복 알림 없음
  app.raw.prepare('UPDATE bot_heartbeat SET last_seen_ms = ? WHERE id = 1').run(Date.now() - 16 * 60_000);
  assert.equal((await app.request('/api/bot/health')).status, 503);
  assert.equal(sent.length, 2);
  assert.equal((await app.request('/api/bot/health')).status, 503);
  assert.equal(sent.length, 2);

  // 봇 복구 + 충전기 분리 & 배터리 18% → 저배터리 경고 1회, 연속 핑은 중복 없음
  assert.equal((await postHb({ battery: 18, charging: false })).status, 200);
  assert.equal(sent.length, 3);
  assert.equal((await postHb({ battery: 17, charging: false })).status, 200);
  assert.equal(sent.length, 3);
  assert.equal((await app.request('/api/bot/health')).status, 200);

  const alerts = (await rpc(app, admin, 'apiGetNotifications')).body.data.unreadAlerts;
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].kind, 'battery_low');
  assert.equal(alerts[1].kind, 'bot_offline');
});
