import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { issueSession } from '../server/auth.js';
import { loadEnv } from '../server/env.js';
import { BINDINGS, ORIGIN, addMember, login, makeApp, rpc } from './helpers.js';

const env = loadEnv(BINDINGS);

test('로그인 전: / 는 로그인 화면으로, RPC 는 401, 로그인 화면은 카카오 버튼', async () => {
  const app = makeApp();
  const home = await app.request('/');
  assert.equal(home.status, 302);
  assert.equal(home.headers.get('location'), '/login');
  assert.equal((await app.request('/members')).headers.get('location'), '/login');
  assert.equal((await rpc(app, '', 'apiLoadInitialData')).status, 401);
  const page = await app.request('/login');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /action="\/auth\/kakao"/);
  // 카톡 미리보기: 절대 주소의 이미지, 아이콘·매니페스트 링크
  assert.ok(html.includes(`<meta property="og:image" content="${ORIGIN}/assets/og.png?v=`));
  assert.match(html, /rel="apple-touch-icon"[\s\S]*rel="manifest"/);
  assert.equal((await app.request('/healthz')).status, 200);
  // iOS 가 링크 없이 찾는 홈 화면 아이콘 주소
  assert.equal((await app.request('/apple-touch-icon.png')).status, 200);
});

test('처음 로그인한 사람은 SUPER_ADMIN: 앱 화면과 RPC 사용, 내 정보가 온다', async () => {
  const app = makeApp();
  const { cb, cookie } = await login(app, '1111');
  assert.equal(cb.headers.get('location'), '/');
  // / 는 대시보드 주소로, 메뉴 주소마다 앱 화면. 모르는 주소는 404
  assert.equal((await app.request('/', { headers: { cookie } })).headers.get('location'), '/dashboard');
  for (const path of ['/dashboard', '/members', '/workouts', '/rewards', '/reports', '/logs', '/admins']) {
    const page = await app.request(path, { headers: { cookie } });
    assert.equal(page.status, 200, path);
    assert.match(await page.text(), /id="app"/);
  }
  assert.equal((await app.request('/nope', { headers: { cookie } })).status, 404);
  const r = await rpc(app, cookie, 'apiLoadInitialData');
  assert.deepEqual(r.body.data.me, { name: '닉1111', nickname: '닉1111', profileImage: '', role: 'SUPER_ADMIN', memberId: null });
  // 다시 로그인해도 그대로
  assert.ok((await login(app, '1111')).cookie);
});

test('그다음 사람은 승인 대기 → 승인하면 뷰어, 해제하면 바로 막힌다', async () => {
  const app = makeApp();
  const admin = (await login(app, '1111')).cookie;
  const first = await login(app, '2222');
  assert.equal(first.cb.headers.get('location'), '/login?pending');
  assert.equal(first.cookie, undefined);
  assert.match(await (await app.request('/login?pending')).text(), /접근을 요청했습니다/);

  const list = (await rpc(app, admin, 'apiGetAdmins')).body.data;
  assert.deepEqual(list.map((a) => [a.nickname, a.status, a.role, a.me]), [['닉2222', 'PENDING', 'VIEWER', false], ['닉1111', 'APPROVED', 'SUPER_ADMIN', true]]);
  assert.equal((await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED')).body.data, true);
  const viewer = (await login(app, '2222')).cookie;
  assert.equal((await rpc(app, viewer, 'apiLoadInitialData')).body.data.me.role, 'VIEWER');
  // 뷰어는 슈퍼어드민 메뉴(회원 관리·시스템 로그·관리자) 주소로 와도 대시보드로
  assert.equal((await app.request('/admins', { headers: { cookie: viewer } })).headers.get('location'), '/dashboard');
  assert.equal((await app.request('/logs', { headers: { cookie: viewer } })).headers.get('location'), '/dashboard');
  assert.equal((await app.request('/members', { headers: { cookie: viewer } })).headers.get('location'), '/dashboard');
  assert.equal((await app.request('/workouts', { headers: { cookie: viewer } })).status, 200);

  await rpc(app, admin, 'apiSetAdminStatus', '2222', 'REJECTED');
  assert.equal((await rpc(app, viewer, 'apiGetAllMembers')).status, 401);
  assert.equal((await login(app, '2222')).cb.headers.get('location'), '/login?rejected');
  assert.match((await rpc(app, admin, 'apiSetAdminStatus', '1111', 'REJECTED')).body.message, /자기 자신/);
});

test('뷰어: 조회만, 회원 개인정보·시스템 로그·계정 목록은 받지 못한다', async () => {
  const app = makeApp();
  const admin = (await login(app, '1111')).cookie;
  await login(app, '2222');
  await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED');
  const viewer = (await login(app, '2222')).cookie;
  await rpc(app, admin, 'apiAddMember', '도윤', 'a@b.c', { bank_type: '신한', bank_account: '110' });

  const init = (await rpc(app, viewer, 'apiLoadInitialData')).body.data;
  assert.equal(init.members[0].name, '도윤');
  for (const k of ['email', 'bank_type', 'bank_account', 'kakao_plus_id']) assert.equal(k in init.members[0], false, k);
  assert.deepEqual(init.recentLogs, []);
  assert.equal('bank_account' in (await rpc(app, viewer, 'apiGetAllMembers')).body.data[0], false);
  for (const [name, ...args] of [['apiAddMember', 'x', '', {}], ['apiGetRecentLogs', 50], ['apiGetAdmins'], ['apiSetAdminStatus', '1111', 'REJECTED']]) {
    assert.match((await rpc(app, viewer, name, ...args)).body.message, /보기 전용/, name);
  }
  assert.equal((await rpc(app, admin, 'apiGetAllMembers')).body.data[0].bank_account, '110');
});

test('테스트 모드: 슈퍼어드민이 뷰어와 똑같이 받고, 끄면 돌아온다. 뷰어가 쿠키를 보내도 달라지지 않는다', async () => {
  const app = makeApp();
  const admin = (await login(app, '1111')).cookie;
  await login(app, '2222');
  await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED');
  await rpc(app, admin, 'apiAddMember', '도윤', 'a@b.c', { bank_type: '신한', bank_account: '110' });
  const viewer = (await login(app, '2222')).cookie;
  const testing = `${admin}; jsog_test_mode=1`;

  const { me, ...seen } = (await rpc(app, testing, 'apiLoadInitialData')).body.data;
  assert.deepEqual(me, { name: '닉1111', nickname: '닉1111', profileImage: '', role: 'VIEWER', memberId: null, testMode: true });
  const { me: viewerMe, ...viewerSeen } = (await rpc(app, `${viewer}; jsog_test_mode=1`, 'apiLoadInitialData')).body.data;
  assert.deepEqual(viewerMe, { name: '닉2222', nickname: '닉2222', profileImage: '', role: 'VIEWER', memberId: null });
  assert.deepEqual(seen, viewerSeen);
  assert.equal('bank_account' in seen.members[0], false);
  assert.deepEqual(seen.recentLogs, []);
  for (const path of ['/members', '/logs', '/phrases', '/admins']) assert.equal((await app.request(path, { headers: { cookie: testing } })).headers.get('location'), '/dashboard', path);
  assert.equal((await app.request('/reports', { headers: { cookie: testing } })).status, 200);
  for (const [name, ...args] of [['apiAddMember', 'x', '', {}], ['apiGetRecentLogs', 50], ['apiGetAdmins'], ['apiSetAdminStatus', '2222', 'REJECTED']]) {
    assert.match((await rpc(app, testing, name, ...args)).body.message, /보기 전용/, name);
  }

  // 끄면(쿠키 없음) 바로 슈퍼어드민
  assert.equal((await rpc(app, admin, 'apiGetAllMembers')).body.data[0].bank_account, '110');
  assert.equal((await app.request('/admins', { headers: { cookie: admin } })).status, 200);
  const out = await app.request('/auth/logout', { method: 'POST', headers: { origin: ORIGIN, cookie: testing } });
  assert.ok(out.headers.getSetCookie().some((c) => c.startsWith('jsog_test_mode=; Max-Age=0')));
});

test('0007~0009: 계정이 있는 DB 에도 적용되고, 연결 없는 계정은 여럿이어도 회원 하나는 계정 하나에만', () => {
  const dir = new URL('../migrations/', import.meta.url);
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    if (f.startsWith('0007')) db.exec("INSERT INTO admins (kakao_id, created_at, updated_at, last_login_at) VALUES ('1', '', '', ''), ('2', '', '', '')");
    db.exec(readFileSync(new URL(f, dir), 'utf8'));
  }
  assert.deepEqual(db.prepare('SELECT member_id FROM admins').all().map((r) => r.member_id), [null, null]);
  addMember(db, { id: 'm1' });
  db.exec("UPDATE admins SET member_id = 'm1' WHERE kakao_id = '1'");
  assert.throws(() => db.exec("UPDATE admins SET member_id = 'm1' WHERE kakao_id = '2'"), /UNIQUE/);
  assert.throws(() => db.exec("UPDATE admins SET member_id = 'none' WHERE kakao_id = '2'"), /FOREIGN KEY/);
});

test('회원 연결: 승인과 함께 저장되고, 바꾸고 지울 수 있고, 다시 로그인해도 남고, 해제하면 풀린다', async () => {
  const app = makeApp();
  const admin = (await login(app, '1111')).cookie;
  await login(app, '2222');
  await login(app, '3333');
  for (const id of ['m1', 'm2']) addMember(app.raw, { id });
  const accountOf = (id) => ({ ...app.raw.prepare('SELECT status, member_id FROM admins WHERE kakao_id = ?').get(id) });
  const meOf = async (cookie) => (await rpc(app, cookie, 'apiLoadInitialData')).body.data.me;

  // 자기 계정도 연결할 수 있고 테스트 모드에서도 그대로
  assert.equal((await rpc(app, admin, 'apiSetAdminMember', '1111', 'm1')).body.data, true);
  assert.equal((await meOf(admin)).memberId, 'm1');
  assert.equal((await meOf(`${admin}; jsog_test_mode=1`)).memberId, 'm1');
  assert.equal((await rpc(app, admin, 'apiGetAdmins')).body.data.find((a) => a.me).member_id, 'm1');

  // 테스트 모드에서 고른 회원으로 본다. 뷰어는 쿠키로 다른 회원이 될 수 없다
  const viewAs = async (cookie, value) => (await meOf(`${cookie}; jsog_test_mode=${value}`)).memberId;
  assert.deepEqual([await viewAs(admin, 'm2'), await viewAs(admin, 'none'), await viewAs(admin, '1')], ['m2', null, 'm1']);

  // 연결이 안 되면 승인도 안 된다
  assert.match((await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED', 'm1')).body.message, /이미 다른 계정\(닉1111\)에 연결된 회원/);
  assert.match((await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED', 'none')).body.message, /회원을 찾을 수 없습니다/);
  assert.deepEqual(accountOf('2222'), { status: 'PENDING', member_id: null });
  assert.equal((await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED', 'm2')).body.data, true);
  assert.deepEqual(accountOf('2222'), { status: 'APPROVED', member_id: 'm2' });
  const viewer = (await login(app, '2222')).cookie; // 다시 로그인
  assert.equal((await meOf(viewer)).memberId, 'm2');
  assert.equal(await viewAs(viewer, 'm1'), 'm2');

  // 변경·해제·오류
  assert.match((await rpc(app, admin, 'apiSetAdminMember', '2222', 'm1')).body.message, /이미 다른 계정/);
  assert.match((await rpc(app, admin, 'apiSetAdminMember', '2222', 'none')).body.message, /회원을 찾을 수 없습니다/);
  for (const id of ['3333', '9999']) assert.match((await rpc(app, admin, 'apiSetAdminMember', id, null)).body.message, /승인된 계정을 찾을 수 없습니다/);
  await rpc(app, admin, 'apiSetAdminMember', '1111', null);
  assert.equal((await meOf(admin)).memberId, null);
  await rpc(app, admin, 'apiSetAdminMember', '2222', 'm1');
  assert.equal(accountOf('2222').member_id, 'm1');

  // 뷰어와 테스트 모드는 못 바꾼다
  for (const cookie of [viewer, `${admin}; jsog_test_mode=1`]) {
    assert.match((await rpc(app, cookie, 'apiSetAdminMember', '2222', 'm2')).body.message, /보기 전용/);
  }
  assert.equal(accountOf('2222').member_id, 'm1');

  // 권한 해제 → 그 회원을 다른 계정에. 회원 없이 승인도 된다
  await rpc(app, admin, 'apiSetAdminStatus', '2222', 'REJECTED');
  assert.deepEqual(accountOf('2222'), { status: 'REJECTED', member_id: null });
  assert.equal((await rpc(app, admin, 'apiSetAdminStatus', '3333', 'APPROVED', 'm1')).body.data, true);
  assert.equal((await rpc(app, admin, 'apiSetAdminStatus', '2222', 'APPROVED')).body.data, true);
  assert.deepEqual(accountOf('2222'), { status: 'APPROVED', member_id: null });
});

test('state 위조·카카오 오류는 로그인 화면으로', async () => {
  const app = makeApp();
  const forged = await app.request('/auth/callback/kakao?code=1111&state=x.1.y', { headers: { cookie: 'jsog_oauth_state=x.1.y' } });
  assert.equal(forged.headers.get('location'), '/login');
  assert.equal((await login(app, 'boom')).cb.headers.get('location'), '/login?failed');
});

test('세션 쿠키: 서명 위조·만료·없는 계정은 통하지 않는다', async () => {
  const app = makeApp();
  await login(app, '1111');
  const [, exp, sig] = issueSession('1111', env.appSecret).split('.');
  assert.equal((await rpc(app, `jsog_session=2222.${exp}.${sig}`, 'apiGetAllMembers')).status, 401);
  assert.equal((await rpc(app, `jsog_session=${issueSession('1111', env.appSecret, 0)}`, 'apiGetAllMembers')).status, 401);
  assert.equal((await rpc(app, `jsog_session=${issueSession('3333', env.appSecret)}`, 'apiGetAllMembers')).status, 401);
});

test('다른 출처의 RPC·로그인 시작·로그아웃은 403, 로그아웃은 쿠키를 지운다', async () => {
  const app = makeApp();
  const { cookie } = await login(app);
  const evil = { origin: 'https://evil.example', cookie };
  assert.equal((await app.request('/api/rpc/apiGetAllMembers', { method: 'POST', headers: evil, body: '{}' })).status, 403);
  assert.equal((await app.request('/auth/kakao', { method: 'POST', headers: evil })).status, 403);
  assert.equal((await app.request('/auth/logout', { method: 'POST', headers: evil })).status, 403);
  const out = await app.request('/auth/logout', { method: 'POST', headers: { origin: ORIGIN, cookie } });
  assert.equal(out.headers.get('location'), '/login');
  assert.match(out.headers.get('set-cookie'), /jsog_session=; Max-Age=0/);
});

test('없는 RPC 404, 운영 설정 검사', async () => {
  const app = makeApp();
  const { cookie } = await login(app);
  assert.equal((await rpc(app, cookie, 'apiValidatePin', '0000')).status, 404);
  assert.throws(() => loadEnv({ ...BINDINGS, NODE_ENV: 'production' }), /https:\/\//);
  assert.throws(() => loadEnv({ ...BINDINGS, APP_SECRET: 'short' }), /APP_SECRET/);
  assert.equal((await makeApp({ APP_SECRET: '' }).request('/login')).status, 500);
});
