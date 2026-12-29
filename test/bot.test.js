import assert from 'node:assert/strict';
import test from 'node:test';
import { botCommand, botNotice, isRestWeekNow, weekEmoji } from '../server/services/bot.js';
import { updateWorkoutCount } from '../server/services/workout.js';
import { batchSaveWorkoutLogs } from '../server/services/workoutLog.js';
import { nowKst } from '../server/util.js';
import { lastTally, memberMatcher, sha256 } from '../src/composables/kakaoChat.js';
import { addMember, addWeek, login, makeApp, rpc } from './helpers.js';

// 방 chat_id(알림 tag 'recipient_id_chat_id' 의 뒤쪽 숫자). 대상 방은 봇 앱이 고르고 서버는 거르지 않는다.
const BOT = { token: 'bot-token-0123456789abcdef', room: '11111111111111111', name: '인증봇' }; // room: 테스트 payload 용 방(서버는 방을 거르지 않음)
const BINDINGS = { JSOG_BOT_TOKEN: BOT.token, JSOG_BOT_NAME: BOT.name };
const at = (kst) => Date.parse(`${kst.replace(' ', 'T')}+09:00`);
const A = '🐶회원가';
const B = '🍷회원나';
const C = '🌴회원다';
const keyOf = (name) => `key-${name}`;
const E3 = weekEmoji({ start_date: '2026-12-14', end_date: '2026-12-20' }); // 12월 3주차 머리줄 이모지(주마다 고정)

/** 이번 주 = 2026-12-14(월) ~ 12-20(일), 12월 3주차. 지난주 2주차, 다음 주는 휴식주. */
function setup() {
  const app = makeApp(BINDINGS);
  addWeek(app.raw, { year: 2026, month: 12, week_number: 2, start_date: '2026-12-07', end_date: '2026-12-13' });
  addWeek(app.raw, { year: 2026, month: 12, week_number: 3, start_date: '2026-12-14', end_date: '2026-12-20' });
  addWeek(app.raw, { year: 2026, month: 12, week_number: 0, start_date: '2026-12-21', end_date: '2026-12-27', is_rest_week: 1 });
  const ids = Object.fromEntries([A, B, C].map((name) => [name, addMember(app.raw, { name })]));
  let clock = at('2026-12-16 12:00:00');
  let chatLog = 100000;
  /**
   * 명령 하나. 기본은 1분씩 뒤 시각(속도 제한에 안 걸리게)·새 chatLogId(새 메시지).
   * opts.at 메시지 시각, opts.now 서버 시각, opts.chatLogId 재전송용(같은 값), opts.senderKey, opts.raw 전체 본문, opts.threadId.
   */
  const send = (sender, text, opts = {}) => {
    const postedAt = opts.at ?? (clock += 61_000);
    const chatLogId = opts.chatLogId ?? String(++chatLog);
    return botCommand(
      app.db,
      BOT,
      {
        roomId: BOT.room,
        chatLogId,
        threadId: opts.threadId ?? 0,
        senderKey: opts.senderKey ?? keyOf(sender),
        senderName: sender,
        text: opts.raw ?? `@${BOT.name} ${text}`,
        postedAt,
      },
      opts.now ?? postedAt,
    );
  };
  // 인증(register)은 폼 전용: 운동일시/운동종류/운동시간 라벨로 보낸다. 기본 운동일시는 '지금'(전송시각 등록).
  const formMsg = (type, dur, { when = '지금', buddies } = {}) =>
    ['/운동인증', `- 운동일시: ${when}`, `- 운동종류: ${type}`, `- 운동시간: ${dur}`, ...(buddies ? [`- 운동버디: ${buddies}`] : [])].join('\n');
  const reg = (sender, type, dur, opts = {}) => send(sender, formMsg(type, dur, opts), opts);
  const logs = (name) => app.raw.prepare('SELECT * FROM workout_logs WHERE member_id = ? ORDER BY workout_date, rowid').all(ids[name]);
  const count = (name, week = 3) => app.raw.prepare('SELECT count FROM workout_records WHERE member_id = ? AND year = 2026 AND month = 12 AND week_number = ?').get(ids[name], week)?.count ?? 0;
  const line = (reply, name) => reply.split('\n').find((l) => l.startsWith(`${name} :`));
  return { app, ids, send, reg, logs, count, line };
}

const post = (app, body, headers = {}) =>
  app.request('/api/bot/command', { method: 'POST', headers: { authorization: `Bearer ${BOT.token}`, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('경로: JSOG_BOT_TOKEN 없으면 404, 토큰 틀림 401, 잘못된 본문 400·413, 멘션 없음은 reply null, 방은 거르지 않음', async () => {
  const off = makeApp();
  assert.equal((await post(off, {})).status, 404);

  const { app } = setup();
  const body = { roomId: BOT.room, chatLogId: '1', senderKey: keyOf(A), senderName: A, text: `@${BOT.name} /현황`, postedAt: Date.now() };
  assert.equal((await post(app, body, { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await post(app, body, { authorization: '' })).status, 401);
  assert.equal((await post(app, '{not json')).status, 400);
  assert.equal((await post(app, { ...body, postedAt: 'x' })).status, 400);
  assert.equal((await post(app, { ...body, senderKey: '' })).status, 400);
  assert.equal((await post(app, { ...body, text: 'x'.repeat(9000) })).status, 413);
  assert.ok((await (await post(app, { ...body, roomId: '999', chatLogId: 'other-room' })).json()).reply.startsWith(`@${A}\n`)); // 대상 방은 앱이 고른다
  assert.deepEqual(await (await post(app, { ...body, text: '헬스 70분' })).json(), { reply: null });

  // 오늘이 든 주가 있으면 실제 시각으로 현황 답장(@발신자 접두어 + 💨/🌿)
  const today = nowKst().slice(0, 10);
  if (!app.raw.prepare('SELECT 1 FROM workout_weeks WHERE start_date <= ? AND end_date >= ?').get(today, today)) addWeek(app.raw, { year: 2099, month: 1, week_number: 1, start_date: today, end_date: today });
  const res = await post(app, body);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match((await res.json()).reply, /^@[^\n]+\n(\S+ \d{4}년|🌿)/);
});

test('봇 자신이 보낸 메시지는 멘션·슬래시 명령이어도 통째로 무시(return null)', async () => {
  const { send } = setup();
  assert.equal(await send(BOT.name, '/운동인증 헬스 70분', { at: at('2026-12-16 09:00:00') }), null); // 멘션+슬래시 포함이어도 무시
  assert.equal(await send(BOT.name, '', { raw: `[Mention] @${BOT.name} /현황` }), null);
});

test('슬래시 필수: 슬래시 없는 태그/폼/인라인·모르는 명령은 전부 unknown(안내), 등록 안 됨', async () => {
  const { send, count } = setup();
  const hasList = (r) =>
    /^@[^\n]+\n❓ 알 수 없는 명령이에요\.\n/.test(r) &&
    r.includes('/운동인증') &&
    r.includes('/내기록') &&
    r.includes('/인증취소') &&
    r.includes('/슈퍼패스') &&
    // 복붙용 폼 양식 라벨 4줄이 그대로 노출된다
    r.includes('- 운동일시:') &&
    r.includes('- 운동종류:') &&
    r.includes('- 운동시간:');

  // 슬래시 없는 인라인 → unknown(등록 안 됨)
  assert.match(await send(A, '헬스 70분', { at: at('2026-12-16 09:00:00') }), /혹시 이 명령인가요.*🏋️/s);
  assert.equal(count(A), 0);
  // 슬래시 없는 구조화 폼 → unknown(등록 안 됨)
  assert.match(await send(A, '운동인증\n- 운동종류: 헬스\n- 운동시간: 70분', { at: at('2026-12-16 09:30:00') }), /혹시 이 명령인가요.*🏋️/s);
  assert.equal(count(A), 0);
  // 모르는 슬래시 명령 → unknown
  assert.ok(hasList(await send(A, '/아무거나')));
  // 슬래시 없는 아무 말 → unknown
  assert.ok(hasList(await send(A, '안녕')));
});

test('모든 답장은 보낸 사람 @이름 으로 시작(성공 집계표·내기록·현황 포함)', async () => {
  const { send, reg } = setup();
  // 실패: unknown·noMember·범위 모두 @{senderName} 첫 줄
  assert.ok((await send(B, '안녕')).startsWith(`@${B}\n`));
  assert.ok((await reg('🍷나', '헬스', '70분', { senderKey: 'kkey-none' })).startsWith('@🍷나\n')); // 회원매칭 실패여도 senderName 으로 표시
  assert.ok((await reg(C, '헬스', '70분', { when: '12/1' })).startsWith(`@${C}\n`));
  // 성공 집계표·/내기록·/현황 도 @발신자 로 시작(통일)
  assert.ok((await reg(A, '헬스', '70분', { at: at('2026-12-16 07:00:00') })).startsWith(`@${A}\n${E3}`));
  assert.ok((await send(A, '/내기록')).startsWith(`@${A}\n${E3}`));
  assert.ok((await send(A, '/현황')).startsWith(`@${A}\n${E3}`));
});

test('등록: 횟수 +1, 집계표(✅ 위치, 0 은 빈칸), 접두어 붙은 집계표도 lastTally 가 다시 읽음', async () => {
  const { app, ids, send, reg, count, line } = setup();
  const reply = await reg(A, '헬스', '70분', { at: at('2026-12-16 07:10:05') });
  assert.equal(count(A), 1);
  assert.deepEqual(app.raw.prepare('SELECT workout_date, workout_type, duration_minutes FROM workout_logs WHERE member_id = ?').all(ids[A]).map((l) => [l.workout_date, l.workout_type, l.duration_minutes]), [['2026-12-16 07:10:05', '헬스', 70]]);
  assert.ok(reply.startsWith(`@${A}\n${E3} 2026년 12-3 주차 (12/14-12/20)\n\n✅ ${A} 12/16(수) 07:10 헬스 1시간 10분\n\n`)); // 헤더 → 빈 줄 → 등록된 기록 → 빈 줄 → 회원 줄(명령 안내 푸터 제거)
  assert.equal(line(reply, A), `${A} : 1 ✅`);
  assert.equal(line(reply, B), `${B} :`);
  const members = [A, B, C].map((name) => ({ id: ids[name], name }));
  assert.deepEqual(lastTally([{ Message: reply }], memberMatcher(members)), { [ids[A]]: 1, [ids[B]]: 0, [ids[C]]: 0 });

  // 현황은 아무것도 바꾸지 않고 ✅ 없음
  const status = await send(B, '/현황');
  assert.equal(line(status, A), `${A} : 1`);
  assert.equal(count(A), 1);
  // 운동 인정 기준 미달은 표시만
  assert.match(line(await reg(B, '러닝', '20분'), B), /✅ \(러닝 30분 미만\)$/);
  assert.equal(count(B), 1);
  // 모르는 말은 unknown(여러 줄 + 슬래시 명령 안내)
  const help = await send(C, '안녕');
  assert.match(help, /^@[^\n]+\n❓ 알 수 없는 명령이에요\.\n/);
  assert.ok(help.includes('/운동인증') && help.includes('/내기록') && help.includes('/슈퍼패스'));
});

test('파싱: + 는 1회, 구분 없는 여러 운동·횟수·모르는 종류·시간 없음·여러 날은 실패, 시각', async () => {
  const { reg, logs, count } = setup();
  assert.match(await reg(A, '웨이트+트레드밀', '90분'), /✅/);
  assert.deepEqual(logs(A).map((l) => [l.workout_type, l.duration_minutes]), [['헬스', 90]]);

  // 서로 다른 종류를 각각 올리면 각각 1회(폼은 한 명령 1건이라 명령을 나눠 보낸다)
  await reg(B, '요가', '60분');
  await reg(B, '러닝', '30분');
  assert.deepEqual(logs(B).map((l) => [l.workout_type, l.duration_minutes]).sort(), [['러닝', 30], ['요가', 60]]);
  assert.equal(count(B), 2);

  assert.equal(await reg(C, '클밍 2시간 춤', '3시간'), `@${C}\n⚠️ 운동시간은 합쳐서 하나만 적어 주세요. 예) - 운동시간: 70분`);
  assert.equal(await reg(C, '요가', '2번'), `@${C}\n⚠️ 한 번에 하나씩 보내 주세요. 자세히는 @인증봇 /도움`);
  assert.match(await reg(C, '뜨개질', '60분'), /^@[^\n]+\n⚠️ 운동 종류를 모르겠어요: "뜨개질 60분"/);
  assert.match(await reg(C, '헬스', '많이'), /^@[^\n]+\n⚠️ 운동 시간을 찾지 못했어요/);
  assert.equal(logs(C).length, 0);

  await reg(C, '헬스', '70분', { when: '12/14 07:30' });
  await reg(C, '요가', '50분', { when: '어제' });
  assert.deepEqual(logs(C).map((l) => l.workout_date), ['2026-12-14 07:30:00', '2026-12-15']);

  // '2번째'(순서 표현)는 횟수 오류가 아니다. B 는 앞서 2회(요가·러닝) + 1 = 3
  assert.match(await reg(B, '헬스', '70분 (2번째)'), /✅/);
  assert.equal(count(B), 3);

  const { reg: reg2, logs: logs2 } = setup();
  const oneDay = `@${A}\n⚠️ 날짜는 하루만 적어 주세요. 인증은 한 번에 1회씩이에요.`;
  for (const when of ['월화', '월화 7시', '월수금']) assert.equal(await reg2(A, '헬스', '50분', { when, at: at('2026-12-16 21:00:00') }), oneDay);
  for (const dur of ['30분, 40분', '30분/40분', '30분 40분', '30분, 요가 40분']) assert.equal(await reg2(A, '헬스, 러닝', dur), `@${A}\n⚠️ 운동시간은 합쳐서 하나만 적어 주세요. 예) - 운동시간: 70분`, dur);
  assert.equal(logs2(A).length, 0);
  await reg2(A, '헬스, 러닝', '30분+40분'); // + 는 합쳐서 1회
  assert.deepEqual(logs2(A).map((l) => [l.workout_type, l.duration_minutes]), [['헬스', 70]]);
});

test('구조화 인증 폼: 종류 여러 개여도 1회(처음 종류), 운동버디 @멘션 함께 등록', async () => {
  const { send, logs, count, line } = setup();
  const reply = await send(A, `/운동인증\n- 운동일시: 지금\n- 운동종류: 헬스, 러닝\n- 운동시간: 70분\n- 운동버디: @${B}`, { at: at('2026-12-16 09:00:00') });
  assert.equal(count(A), 1); // 종류 2개여도 1회
  assert.equal(count(B), 1); // 운동버디도 1회
  assert.deepEqual(logs(A).map((l) => [l.workout_type, l.duration_minutes]), [['헬스', 70]]); // 기록 종류는 처음 것
  assert.match(line(reply, A), /✅/);
});

test('폼 전용: 비폼/필수 라벨 누락은 formGuide, 운동일시 해석 불가는 whenBad', async () => {
  const { send, count } = setup();
  // 인라인(폼 아님) → formGuide
  const inline = await send(A, '/운동인증 헬스 70분', { at: at('2026-12-16 09:00:00') });
  assert.match(inline, /인증 폼 형식이 맞지 않아요/);
  assert.ok(inline.startsWith(`@${A}\n`));
  assert.equal(count(A), 0);
  // 운동종류/운동시간 라벨 없음(운동일시만) → formGuide
  assert.match(await send(A, '/운동인증\n- 운동일시: 지금', { at: at('2026-12-16 09:05:00') }), /인증 폼 형식이 맞지 않아요/);
  assert.equal(count(A), 0);
  // 운동일시 라벨 없음 → formGuide
  assert.match(await send(B, '/운동인증\n- 운동종류: 헬스\n- 운동시간: 70분', { at: at('2026-12-16 09:10:00') }), /인증 폼 형식이 맞지 않아요/);
  assert.equal(count(B), 0);
  // 운동일시 빈 값 → formGuide
  assert.match(await send(B, '/운동인증\n- 운동일시:\n- 운동종류: 헬스\n- 운동시간: 70분', { at: at('2026-12-16 09:12:00') }), /인증 폼 형식이 맞지 않아요/);
  assert.equal(count(B), 0);
  // 운동일시 적었지만 해석 불가 → whenBad(등록 안 됨)
  const bad = await send(C, '/운동인증\n- 운동일시: 어쩌구\n- 운동종류: 요가\n- 운동시간: 50분', { at: at('2026-12-16 09:15:00') });
  assert.match(bad, /운동일시를 못 읽었어요/);
  assert.equal(count(C), 0);
});

test('운동버디: @ 유무 무관 회원 매칭, 비회원은 본인만 등록 + 제외 노티, 줄 없으면 노티 없음', async () => {
  const { send, count, line } = setup();
  // @ 붙은 운동버디 → 함께 등록
  await send(A, `/운동인증\n- 운동일시: 지금\n- 운동종류: 헬스\n- 운동시간: 70분\n- 운동버디: @${B}`, { at: at('2026-12-16 09:00:00') });
  assert.equal(count(B), 1);
  // @ 없는 운동버디도 동일 동작
  await send(A, `/운동인증\n- 운동일시: 지금\n- 운동종류: 요가\n- 운동시간: 50분\n- 운동버디: ${C}`, { at: at('2026-12-16 10:00:00') });
  assert.equal(count(C), 1);

  // 비회원(@ 유무 무관) → 본인만 등록 성공 + 제외 노티(B 는 앞서 받은 헬스와 겹치지 않게 요가로)
  const r1 = await send(B, `/운동인증\n- 운동일시: 지금\n- 운동종류: 요가\n- 운동시간: 50분\n- 운동버디: @없는사람`, { at: at('2026-12-16 11:00:00') });
  assert.equal(count(B), 2);
  assert.match(r1, /없는사람 는 회원이 아니라 제외했어요/);
  assert.match(line(r1, B), /✅/);
  const r2 = await send(B, `/운동인증\n- 운동일시: 지금\n- 운동종류: 수영\n- 운동시간: 40분\n- 운동버디: 없는사람2`, { at: at('2026-12-16 12:30:00') });
  assert.match(r2, /없는사람2 는 회원이 아니라 제외했어요/);

  // 운동버디 줄 없음 → 본인만, 제외 노티 없음
  const r3 = await send(C, `/운동인증\n- 운동일시: 지금\n- 운동종류: 수영\n- 운동시간: 40분`, { at: at('2026-12-16 13:00:00') });
  assert.doesNotMatch(r3, /제외했어요/);
});

test('구조화 폼 운동일시 "지금/방금전": 전송시각으로 등록(경고 없음), 해석 불가는 whenBad', async () => {
  const { send, logs, count } = setup();
  const r1 = await send(A, '/운동인증\n- 운동종류: 헬스\n- 운동시간: 70분\n- 운동일시: 지금', { at: at('2026-12-16 09:15:00') });
  assert.equal(count(A), 1);
  assert.deepEqual(logs(A).map((l) => [l.workout_type, l.workout_date]), [['헬스', '2026-12-16 09:15:00']]);
  assert.ok(r1.startsWith(`@${A}\n${E3}`));

  const r2 = await send(B, '/운동인증\n- 운동종류: 요가\n- 운동시간: 50분\n- 운동일시: 방금전', { at: at('2026-12-16 10:30:00') });
  assert.equal(count(B), 1);
  assert.deepEqual(logs(B).map((l) => [l.workout_type, l.workout_date]), [['요가', '2026-12-16 10:30:00']]);

  // 못 읽는 일시 → whenBad(등록 안 됨)
  const r3 = await send(C, '/운동인증\n- 운동종류: 헬스\n- 운동시간: 70분\n- 운동일시: 어쩌구', { at: at('2026-12-16 11:00:00') });
  assert.match(r3, /운동일시를 못 읽었어요/);
  assert.equal(count(C), 0);
});

test('한글 시각: 맨 시각은 가까운 과거, 오전/오후 수식어는 그대로, 콜론 회귀, 못 읽으면 whenBad', async () => {
  const { send, logs } = setup();
  const form = (type, dur, when) => `/운동인증\n- 운동종류: ${type}\n- 운동시간: ${dur}분\n- 운동일시: ${when}`;
  const dateOf = (name, type) => logs(name).find((l) => l.workout_type === type).workout_date;

  // 맨 "8시40분": 22:35 전송이면 가까운 과거 20:40, 09:00 전송이면 08:40
  await send(A, form('헬스', 70, '8시40분'), { at: at('2026-12-16 22:35:00') });
  assert.equal(dateOf(A, '헬스'), '2026-12-16 20:40:00');
  await send(B, form('요가', 50, '8시 40분'), { at: at('2026-12-16 09:00:00') });
  assert.equal(dateOf(B, '요가'), '2026-12-16 08:40:00');

  // 수식어 우선(posted 무관): 오후 8시40분=20:40, 저녁 7시=19:00, 아침 8시=08:00
  await send(C, form('수영', 60, '오후 8시40분'), { at: at('2026-12-16 21:00:00') });
  assert.equal(dateOf(C, '수영'), '2026-12-16 20:40:00');
  await send(A, form('러닝', 40, '저녁 7시'), { at: at('2026-12-16 23:00:00') });
  assert.equal(dateOf(A, '러닝'), '2026-12-16 19:00:00');
  await send(B, form('수영', 45, '아침 8시'), { at: at('2026-12-16 12:00:00') });
  assert.equal(dateOf(B, '수영'), '2026-12-16 08:00:00');

  // "8시반": 20:50 전송이면 가까운 과거 20:30
  await send(C, form('등산', 30, '8시반'), { at: at('2026-12-16 20:50:00') });
  assert.equal(dateOf(C, '등산'), '2026-12-16 20:30:00');

  // 콜론 "20:40" 회귀: 그대로
  await send(A, form('등산', 50, '20:40'), { at: at('2026-12-16 21:30:00') });
  assert.equal(dateOf(A, '등산'), '2026-12-16 20:40:00');

  // 수식어 없고 못 읽는 말은 whenBad(등록 안 됨)
  const r2 = await send(B, form('헬스', 70, '어쩌구'), { at: at('2026-12-16 11:00:00') });
  assert.match(r2, /운동일시를 못 읽었어요/);
  assert.equal(logs(B).filter((l) => l.workout_type === '헬스').length, 0);
});

test('자정 이후 맨 시각: 지난 24시간 중 가장 가까운 과거(전날 저녁으로 넘김), 지난주는 월요일 새벽 1시부터 마감', async () => {
  const { send, logs } = setup();
  const form = (type, dur, when) => `/운동인증\n- 운동종류: ${type}\n- 운동시간: ${dur}분\n- 운동일시: ${when}`;
  const dateOf = (name, type) => logs(name).find((l) => l.workout_type === type).workout_date;

  // 버그 케이스: 00:30 전송 "8시40분" → 오늘 08:40·20:40 둘 다 미래 → 어제 20:40(이번 주 내)로 등록
  await send(A, form('헬스', 70, '8시40분'), { at: at('2026-12-16 00:30:00') });
  assert.equal(dateOf(A, '헬스'), '2026-12-15 20:40:00');

  // 09:00 전송 → 오늘 아침 08:40
  await send(B, form('요가', 50, '8시40분'), { at: at('2026-12-16 09:00:00') });
  assert.equal(dateOf(B, '요가'), '2026-12-16 08:40:00');

  // 22:00 전송 → 오늘 저녁 20:40
  await send(C, form('수영', 60, '8시40분'), { at: at('2026-12-16 22:00:00') });
  assert.equal(dateOf(C, '수영'), '2026-12-16 20:40:00');

  // 주 시작일 01:00 전송 "8시40분" → 어제(12/13)는 지난주 → 마감 거부
  const r = await send(A, form('등산', 30, '8시40분'), { at: at('2026-12-14 01:00:00') });
  assert.match(r, /지난주 기록은 마감/);
  assert.equal(logs(A).filter((l) => l.workout_type === '등산').length, 0);
});

test('식별: senderKey 매핑 우선(닉네임 바뀌어도), 정확한 닉네임만', async () => {
  const { app, ids, reg, count } = setup();
  await reg(A, '헬스', '70분', { senderKey: 'kkey-A' });
  assert.equal(count(A), 1);
  assert.equal(app.raw.prepare('SELECT member_id FROM bot_senders WHERE room = ? AND sender_key = ?').get(BOT.room, 'kkey-A').member_id, ids[A]);
  // 닉네임이 바뀌어도 senderKey 로 A 로 식별
  await reg('🐶딴닉네임', '요가', '50분', { senderKey: 'kkey-A' });
  assert.equal(count(A), 2);
  // 부분 닉네임은 안 붙는다(🍷나 ≠ 🍷회원나)
  assert.match(await reg('🍷나', '헬스', '70분', { senderKey: 'kkey-new' }), /회원을 찾지 못했어요/);
});

test('접두어·멘션 판별: [Mention]/[Reply in thread] 떼기, @봇 없이 [Mention] 만으로도', async () => {
  const { send, count } = setup();
  await send(A, '', { raw: '[Mention] /운동인증\n- 운동일시: 지금\n- 운동종류: 헬스\n- 운동시간: 70분', chatLogId: 'p1' });
  assert.equal(count(A), 1);
  await send(B, '', { raw: `[Reply in thread] [Mention] @${BOT.name} /운동인증\n- 운동일시: 지금\n- 운동종류: 요가\n- 운동시간: 50분`, chatLogId: 'p2' });
  assert.equal(count(B), 1);
  // 한국어 카톡(노트9 관찰): [나를 멘션] 접두어도 떼고 @봇 으로 멘션 판별 → /인증현황 정상 답장
  const ko = await send(C, '', { raw: `[나를 멘션] @${BOT.name} /인증현황`, chatLogId: 'p4' });
  assert.ok(ko.startsWith(`@${C}\n${E3}`), ko);
  // 접두어·@봇 전혀 없음 → 무시
  assert.equal(await send(C, '', { raw: '/운동인증\n- 운동일시: 지금\n- 운동종류: 헬스\n- 운동시간: 70분', chatLogId: 'p3' }), null);
});

test('운동버디: 이중 등록 방지(3시간 창), 보낸 사람 취소는 그 명령 전부(고쳐진 몫은 제외), 함께한 사람 취소는 자기 것만', async () => {
  const { send, reg, logs, count, line } = setup();
  const reply = await reg(A, '헬스', '70분', { buddies: `@${B} @${C}` });
  for (const n of [A, B, C]) {
    assert.equal(count(n), 1);
    assert.equal(line(reply, n), `${n} : 1 ✅`);
  }
  // B 가 같은 운동을 따로 올리면 넣지 않는다(3시간 안)
  const dup = await reg(B, '헬스', '70분');
  assert.match(dup, new RegExp(`ℹ️ ${A}님이 이미 함께 등록했어요`));
  assert.equal(count(B), 1);
  // 같은 날 다른 종류는 등록
  await reg(B, '요가', '50분');
  assert.equal(count(B), 2);

  // C 의 취소는 C 기록만(가장 최근 등록 = 함께 운동 기록)
  assert.doesNotMatch(await send(C, '/인증취소'), /기록도 함께 취소/);
  assert.deepEqual([count(A), count(B), count(C)], [1, 2, 0]);
  // A 의 취소는 그 명령으로 만든 기록 전부(남은 A·B 몫). B 가 직접 올린 요가는 남는다. 버디 기록을 지웠으면 안내
  const canceled = await send(A, '/인증취소');
  assert.match(canceled, new RegExp(`ℹ️ ${B}님 기록도 함께 취소했어요`));
  assert.doesNotMatch(canceled, new RegExp(`${C}님 기록도`)); // C 는 이미 직접 취소
  assert.deepEqual([count(A), count(B), count(C)], [0, 1, 0]);
  assert.deepEqual(logs(B).map((l) => l.workout_type), ['요가']);
});

test('운동버디 취소: 함께한 사람이 자기 몫을 고쳤으면 태그한 사람의 취소가 지우지 않는다', async () => {
  const { send, reg, logs, count } = setup();
  await reg(A, '헬스', '70분', { buddies: `@${B}` });
  await send(B, '/인증수정 요가 60분'); // B 가 자기 몫(함께 등록된 헬스)을 요가로 고침
  assert.deepEqual(logs(B).map((l) => [l.workout_type, l.duration_minutes]), [['요가', 60]]);
  await send(A, '/인증취소'); // A 몫만 지워지고 B 의 수정본은 남는다
  assert.deepEqual([count(A), count(B)], [0, 1]);
  assert.deepEqual(logs(B).map((l) => l.workout_type), ['요가']);
});

test('주·마감: 일요일 23:59:59 는 그 주, 월요일 1시의 "어제" 는 마감, 주 밖·미래 거부, 휴식주·주차 없음, 시계 보정', async () => {
  const { reg, logs, count } = setup();
  await reg(A, '헬스', '70분', { at: at('2026-12-20 23:59:59') });
  assert.equal(count(A, 3), 1);

  assert.equal(await reg(A, '헬스', '70분', { when: '어제', at: at('2026-12-21 01:00:00') }), `@${A}\n🌿 이번 주는 휴식주예요.`);
  assert.equal(await reg(B, '헬스', '70분', { when: '어제', at: at('2026-12-14 01:00:00') }), `@${B}\n⚠️ 지난주 기록은 마감됐어요 (인증은 월요일 새벽 1시 전까지)`);
  assert.equal(await reg(B, '헬스', '70분', { when: '일요일' }), `@${B}\n⚠️ 지난주 기록은 마감됐어요 (인증은 월요일 새벽 1시 전까지)`);
  assert.equal(await reg(B, '헬스', '70분', { when: '12/1' }), `@${B}\n⚠️ 이번 주(12/14~12/20) 기록만 등록·수정할 수 있어요.`);
  assert.equal(await reg(B, '헬스', '70분', { when: '12/19' }), `@${B}\n⚠️ 이번 주(12/14~12/20) 기록만 등록·수정할 수 있어요.`); // 미래
  // 맨 시각은 오늘 미래면 어제로 넘어가므로(지난 24h 과거) 더는 거부하지 않는다 — 자정 케이스 테스트에서 검증.
  assert.equal(count(B), 0);
  assert.equal(await reg(B, '헬스', '70분', { at: at('2027-03-01 12:00:00') }), `@${B}\n⚠️ 이번 주 주차가 아직 등록되지 않았어요. 관리자 확인 필요.`);

  // postedAt 이 미래면 서버 시각(24시간 안 과거는 믿는다)
  await reg(C, '헬스', '70분', { at: at('2026-12-19 09:00:00'), now: at('2026-12-16 09:00:00') });
  assert.deepEqual(logs(C).map((l) => l.workout_date), ['2026-12-16 09:00:00']);
});

test('마감 유예: 월요일 새벽 1시 전에는 지난주 운동을 지난주 기록으로 받는다', async () => {
  const { app, send, reg, logs, count } = setup();
  const T = { at: at('2026-12-14 00:09:00') };
  // 맨 시각·어제·요일·날짜 → 지난주(2주차), 답장도 지난주 집계표
  const r = await reg(A, '헬스', '40분', { when: '23:10', buddies: `@${B}`, ...T });
  assert.match(r, /12-2 주차 \(12\/7-12\/13\)/);
  assert.deepEqual([count(A, 2), count(B, 2), count(A, 3)], [1, 1, 0]);
  assert.equal(logs(A)[0].workout_date, '2026-12-13 23:10:00');
  for (const when of ['어제 20:00', '일요일 21:00', '12/12 10:00']) assert.match(await reg(A, '요가', '60분', { when, at: at('2026-12-14 00:59:59') }), /12-2 주차/, when);
  assert.equal(count(A, 2), 4);
  // '지금'·자정 뒤 시각은 거절하고 23시59분으로 안내, 안내대로 보내면 지난주 기록
  for (const when of ['지금', '방금', '00:05', '12시5분', '오늘', '오늘 00:05']) {
    assert.equal(await reg(C, '헬스', '70분', { when, at: at('2026-12-14 00:09:00') + 61_000 * logs(C).length }), `@${C}\n⚠️ 일요일 운동 기록이라면 운동일시를 23시59분으로 등록해 주세요.`, when);
  }
  assert.equal(logs(C).length, 0);
  assert.match(await reg(C, '헬스', '70분', { when: '23시59분', at: at('2026-12-14 00:12:00') }), /12-2 주차/);
  assert.equal(logs(C)[0].workout_date, '2026-12-13 23:59:00');
  assert.match(await reg(C, '헬스', '', { when: '지금', at: at('2026-12-14 00:14:00') }), /양식|형식/);
  assert.match(await reg(C, '헬스', '70분', { when: '지금', at: at('2026-12-14 01:00:00') }), /12-3 주차/); // 1시부터는 새 주
  assert.match(await send(A, '/걸음인증 21000 제주', { at: at('2026-12-14 00:30:00') }), /운동일시를 어제로/);
  // 지지난주는 여전히 거부, 걸음인증도 같은 유예
  assert.match(await reg(C, '헬스', '70분', { when: '12/6', ...T }), /⚠️/);
  assert.match(await send(B, '/걸음인증 21000 제주 12/12', { at: at('2026-12-14 00:20:00') }), /12-2 주차/);
  assert.match(await send(C, '/걸음인증 21000 제주 12/12', { at: at('2026-12-14 01:00:00') }), /마감/);
  // 새 주가 휴식주이거나 등록 전이어도 지난주 인증은 받는다
  assert.match(await reg(A, '헬스', '70분', { when: '어제 22:00', at: at('2026-12-21 00:30:00') }), /12-3 주차/);
  assert.match(await reg(A, '헬스', '70분', { when: '지금', at: at('2026-12-21 00:40:00') }), /23시59분/);
  app.raw.prepare("DELETE FROM workout_weeks WHERE start_date = '2026-12-21'").run();
  assert.match(await reg(B, '헬스', '70분', { when: '어제 22:00', at: at('2026-12-21 00:30:00') }), /12-3 주차/);
  // 화요일 새벽 등 주 중간은 그대로
  assert.match(await reg(B, '헬스', '70분', { when: '23:00', at: at('2026-12-16 00:30:00') }), /12-3 주차/);
});

test('중복: 재전송(같은 chatLogId)은 1번만·같은 답장, 취소 재전송은 1건만, 같은 분·같은 종류 중복은 막음', async () => {
  const { send, reg, logs, count } = setup();
  const t = at('2026-12-16 08:00:00');
  const first = await reg(A, '헬스', '70분', { at: t, chatLogId: 'cl-1' });
  assert.equal(await reg(A, '헬스', '70분', { at: t, now: t + 30_000, chatLogId: 'cl-1' }), first);
  assert.equal(count(A), 1);

  await reg(A, '요가', '50분', { at: at('2026-12-16 09:00:00') });
  await send(A, '/인증취소', { at: at('2026-12-16 10:00:00'), chatLogId: 'cl-cancel' });
  await send(A, '/인증취소', { at: at('2026-12-16 10:00:00'), now: at('2026-12-16 10:00:10'), chatLogId: 'cl-cancel' });
  assert.deepEqual(logs(A).map((l) => l.workout_type), ['헬스']);

  // 다른 메시지(다른 chatLogId)여도 같은 분·같은 종류면 중복으로 막고 안내한다
  assert.match(await reg(A, '헬스', '70분', { at: t + 20_000 }), /이미 등록된 운동이에요/);
  assert.equal(count(A), 1);
});

test('같은 운동 중복: 같은 시각·같은 종류 재전송은 안 셈(안내), 다른 시각/종류는 각각 인정', async () => {
  const { send, count } = setup();
  const form = (type, dur, when) => `/운동인증\n- 운동종류: ${type}\n- 운동시간: ${dur}분\n- 운동일시: ${when}`;
  const p = { at: at('2026-12-16 21:00:00') };

  // 같은 시각(분)·같은 종류를 새 메시지로 두 번 → 두 번째는 중복, 카운트 그대로 + 안내
  await send(A, form('헬스', 70, '20:40'), p);
  assert.equal(count(A), 1);
  assert.match(await send(A, form('헬스', 70, '20:40'), p), /이미 등록된 운동이에요/);
  assert.equal(count(A), 1);

  // 같은 시각이라도 종류가 다르면 각각 인정
  await send(B, form('헬스', 70, '20:40'), p);
  await send(B, form('요가', 60, '20:40'), p);
  assert.equal(count(B), 2);

  // 같은 종류라도 시각이 다르면 각각 인정
  await send(C, form('헬스', 70, '20:00'), p);
  await send(C, form('헬스', 70, '21:00'), p);
  assert.equal(count(C), 2);
});

test('크래시로 reply NULL 로 남은 명령은 30초 뒤 재전송이 다시 실행한다', async () => {
  const { app, reg, count } = setup();
  const key = await sha256(`${BOT.room}\ncl-stale`);
  const old = nowKst(new Date(at('2026-12-16 12:00:00') - 40_000)); // 40초 전
  app.raw.prepare("INSERT INTO bot_commands (source_key, sender, sender_key, command, logs, reply, created_at) VALUES (?, ?, ?, 'register', '[]', NULL, ?)").run(key, A, keyOf(A), old);
  assert.match(await reg(A, '헬스', '70분', { at: at('2026-12-16 12:00:00'), chatLogId: 'cl-stale' }), new RegExp(`^@${A}\\n${E3}`));
  assert.equal(count(A), 1);
});

test('번호 명령: 취소 1번·수정 2번 형태도 번호로 읽는다', async () => {
  const { send, reg, logs } = setup();
  await reg(A, '헬스', '70분', { at: at('2026-12-15 08:00:00') });
  await reg(A, '요가', '50분', { at: at('2026-12-16 08:00:00') });
  await send(A, '/인증취소 1번'); // 1번 = 15일 헬스(가장 최근이 아니다)
  assert.deepEqual(logs(A).map((l) => l.workout_type), ['요가']);
});

test('권한: 번호는 본인 기록만, 관리자 기록도 취소, 메모 유지, 슈퍼패스 규칙', async () => {
  const { app, ids, send, reg, logs, count } = setup();
  // 관리자가 넣은 기록 + 메모
  app.raw.prepare("INSERT INTO workout_logs (id, member_id, workout_date, workout_type, duration_minutes, created_at) VALUES ('admin-1', ?, '2026-12-14 06:00:00', '수영', 40, '2026-01-01 00:00:00')").run(ids[A]);
  app.raw.prepare("INSERT INTO workout_records (id, member_id, year, month, week_number, count, super_pass, note, created_at, updated_at) VALUES ('r1', ?, 2026, 12, 3, 1, 0, '관리자 메모', '', '')").run(ids[A]);
  await reg(B, '헬스', '70분');
  await reg(A, '헬스', '70분');
  assert.equal(await send(A, '/내역'), `@${A}\n${E3} 2026년 12-3 주차 (12/14-12/20)\n\n1) 12/14(월) 06:00 수영 0시간 40분\n2) 12/16(수) 12:02 헬스 1시간 10분`);
  assert.equal(await send(A, '/인증수정 3 요가 60분'), `@${A}\n⚠️ 3번 기록이 없어요. @인증봇 /내기록 으로 확인해 주세요.`);

  await send(A, '/인증수정 1 어제 요가 60분');
  assert.deepEqual(logs(A).map((l) => [l.id, l.workout_date, l.workout_type]).filter(([id]) => id === 'admin-1'), [['admin-1', '2026-12-15', '요가']]);
  assert.deepEqual(logs(B).map((l) => l.workout_type), ['헬스']);
  await send(A, '/인증수정 필라테스 50분'); // 번호 없으면 가장 최근에 등록한 것, 날짜는 그대로
  assert.deepEqual(logs(A).find((l) => l.id !== 'admin-1').workout_type, '필라테스');
  assert.equal(await send(A, `/인증수정 @${B} 헬스 60분`), `@${A}\n⚠️ 수정은 한 건씩 해 주세요. 예) @인증봇 /인증수정 헬스 60분`);

  await send(A, '/인증취소 1'); // 관리자 기록(어제로 옮긴 요가)
  assert.equal(logs(A).length, 1);
  assert.equal(count(A), 1);
  const rec = () => app.raw.prepare('SELECT note, super_pass FROM workout_records WHERE member_id = ? AND week_number = 3').get(ids[A]);
  assert.equal(rec().note, '관리자 메모');

  // 슈퍼패스를 쓴 주의 마지막 기록은 슈퍼패스를 함께 해제하며 취소된다(인증취소 전용)
  app.raw.prepare('UPDATE workout_records SET super_pass = 1 WHERE member_id = ?').run(ids[A]);
  assert.match(await send(A, '/인증취소'), /슈퍼패스도 함께 해제하고 인증을 취소했어요/);
  assert.equal(logs(A).length, 0);
  assert.deepEqual({ ...rec() }, { note: '관리자 메모', super_pass: 0 });
});

test('관리자 슈퍼패스 토글이 봇이 올린 횟수를 낡은 값으로 덮지 않는다(COUNT 재계산)', async () => {
  const { app, ids, reg, count } = setup();
  await reg(A, '헬스', '70분');
  await reg(A, '요가', '50분', { at: at('2026-12-17 08:00:00') });
  assert.equal(count(A), 2);
  // 관리자 화면이 낡은 count=1 로 토글 호출 → 서버가 기록 수(2)로 다시 센다
  await updateWorkoutCount(app.db, ids[A], 2026, 12, 3, 1, false, '메모');
  assert.equal(count(A), 2);
});

test('운동버디 취소: 한 명이라도 슈퍼패스 규칙에 걸리면 아무것도 지우지 않는다', async () => {
  const { app, ids, send, reg, count } = setup();
  await reg(A, '헬스', '70분', { buddies: `@${B}` });
  app.raw.prepare('UPDATE workout_records SET super_pass = 1 WHERE member_id = ?').run(ids[B]);
  assert.match(await send(A, '/인증취소'), /멤버는 12-3주차 운동 기록이 없습니다/);
  assert.deepEqual([count(A), count(B)], [1, 1]);
});

test('인증취소: 슈퍼패스 주 마지막 1건이면 슈퍼패스 해제 후 삭제 + 안내', async () => {
  const { app, ids, send, reg, logs } = setup();
  const sp = () => app.raw.prepare('SELECT super_pass FROM workout_records WHERE member_id = ? AND week_number = 3').get(ids[A])?.super_pass;
  await reg(A, '헬스', '70분');
  app.raw.prepare('UPDATE workout_records SET super_pass = 1 WHERE member_id = ?').run(ids[A]);
  const r = await send(A, '/인증취소');
  assert.match(r, /슈퍼패스도 함께 해제하고 인증을 취소했어요/);
  assert.equal(logs(A).length, 0);
  assert.equal(sp(), 0);
});

test('인증취소: 슈퍼패스 주라도 기록이 2건 이상이면 1건 취소해도 슈퍼패스 유지', async () => {
  const { app, ids, send, reg, logs } = setup();
  const sp = () => app.raw.prepare('SELECT super_pass FROM workout_records WHERE member_id = ? AND week_number = 3').get(ids[A])?.super_pass;
  await reg(A, '헬스', '70분', { at: at('2026-12-16 08:00:00') });
  await reg(A, '요가', '50분', { at: at('2026-12-17 08:00:00') });
  app.raw.prepare('UPDATE workout_records SET super_pass = 1 WHERE member_id = ?').run(ids[A]);
  const r = await send(A, '/인증취소'); // 최근 1건만 취소, 1건 남음
  assert.doesNotMatch(r, /슈퍼패스도 함께 해제/);
  assert.equal(logs(A).length, 1);
  assert.equal(sp(), 1);
});

test('집계표: super_pass=1 회원은 모든 집계 경로에 (슈퍼패스) 를 1번만 표시', async () => {
  const { send, reg, line } = setup();
  await reg(A, '헬스', '70분'); // A 1회
  await send(A, '/슈퍼패스사용'); // A super_pass=1
  await reg(B, '요가', '50분'); // B 는 일반 등록
  const r = await send(B, '/현황'); // 일반 집계(status)
  assert.match(line(r, A), /\(슈퍼패스\)/);
  assert.doesNotMatch(line(r, B), /\(슈퍼패스\)/);
  const sp = await send(A, '/슈퍼패스사용'); // 슈퍼패스 응답에도 중복 안 붙음
  assert.equal((line(sp, A).match(/\(슈퍼패스\)/g) || []).length, 1);
});

test('동시성: 서로 다른 회원 10명 동시 등록, 같은 회원 동시 2건, 같은 명령 동시 2건', async () => {
  const { app, reg, count } = setup();
  const names = Array.from({ length: 10 }, (_, i) => `🏃회원${i}`);
  for (const name of names) addMember(app.raw, { name });
  const t = at('2026-12-17 20:00:00');
  await Promise.all(names.map((name) => reg(name, '헬스', '70분', { at: t })));
  const counts = app.raw.prepare("SELECT m.name, r.count FROM workout_records r JOIN member m ON m.id = r.member_id WHERE m.name LIKE '🏃%'").all();
  assert.equal(counts.length, 10);
  assert.ok(counts.every((r) => r.count === 1));

  await Promise.all([reg(A, '헬스', '70분', { at: t }), reg(A, '요가', '50분', { at: t })]);
  assert.equal(count(A), 2);

  const same = await Promise.all([reg(B, '헬스', '70분', { at: t, chatLogId: 'cl-same' }), reg(B, '헬스', '70분', { at: t, chatLogId: 'cl-same' })]);
  assert.equal(same.filter((r) => r?.includes(' 주차 (')).length, 1);
  assert.equal(count(B), 1);
});

test('실패/거부는 집계표 없이 사유만, 성공 등록은 집계표', async () => {
  const { reg, line } = setup();
  const hasTally = (r) => [A, B, C].some((n) => line(r, n) !== undefined);

  // 성공 등록 → 집계표 있음(회귀)
  const ok = await reg(A, '헬스', '70분', { at: at('2026-12-16 07:10:05') });
  assert.ok(hasTally(ok) && ok.startsWith(`@${A}\n${E3}`));

  // 같은 분·종류 중복 재인증 → 사유만, 집계표 없음
  const dup = await reg(A, '헬스', '70분', { at: at('2026-12-16 07:10:40') });
  assert.equal(dup, `@${A}\n⚠️ 이미 등록된 운동이에요 (같은 시각·같은 종류는 한 번만 셉니다)`);
  assert.ok(!hasTally(dup));

  // 회원 못 찾음(하드 에러) → 사유만
  const nom = await reg('🍷나', '헬스', '70분', { senderKey: 'kkey-x' });
  assert.ok(!hasTally(nom) && /회원을 찾지 못했어요/.test(nom));

  // 시간 없음 → 사유만
  const noMin = await reg(B, '헬스', '많이');
  assert.ok(!hasTally(noMin) && /운동 시간을 찾지 못했어요/.test(noMin));
});

test('슬래시 커맨드: /내기록(주차 헤더 + 이름 + 줄바꿈 목록)·/운동인증(폼 전용)·/현황', async () => {
  const { send, count, line } = setup();
  await send(A, '/운동인증\n- 운동일시: 지금\n- 운동종류: 헬스\n- 운동시간: 70분', { at: at('2026-12-16 07:00:00') });
  assert.equal(await send(A, '/내기록'), `@${A}\n${E3} 2026년 12-3 주차 (12/14-12/20)\n\n1) 12/16(수) 07:00 헬스 1시간 10분`); // 날짜(요일) 운동시각 종류 H시간 M분

  const reg1 = await send(B, '/운동인증\n- 운동일시: 지금\n- 운동종류: 요가\n- 운동시간: 60분', { at: at('2026-12-16 09:00:00') });
  assert.equal(count(B), 1);
  assert.match(line(reg1, B), /✅/);

  const st = await send(C, '/현황');
  assert.equal(line(st, A), `${A} : 1`);
  const st2 = await send(C, '/인증현황', { at: at('2026-12-16 09:30:00') }); // /현황 별칭: 같은 집계, ✅ 없음
  assert.equal(line(st2, A), `${A} : 1`);
  assert.doesNotMatch(st2, /✅/);

  // /운동인증 + 인라인 운동(폼 아님) → 더 이상 등록 안 됨, formGuide
  const inline1 = await send(B, '/운동인증 헬스 70분', { at: at('2026-12-16 10:00:00') });
  assert.match(inline1, /인증 폼 형식이 맞지 않아요/);
  assert.equal(count(B), 1);
  // 슬래시 없는 '운동인증 ...' 는 등록 안 됨 → unknown
  assert.match(await send(C, '운동인증 요가 50분', { at: at('2026-12-16 11:00:00') }), /^@[^\n]+\n❓ 알 수 없는 명령이에요/);
  assert.equal(count(C), 0);
});

test('/내기록: 기록이 없으면 주차 헤더 + 이름 + "이번 주 기록이 없어요."', async () => {
  const { send } = setup();
  assert.equal(await send(A, '/내기록'), `@${A}\n${E3} 2026년 12-3 주차 (12/14-12/20)\n\n이번 주 기록이 없어요.`);
});

test('취소는 자기 것만: 본인 최근 1건 삭제, 타인 멘션은 거부', async () => {
  const { send, reg, logs, count } = setup();
  await reg(A, '헬스', '70분', { at: at('2026-12-15 08:00:00') });
  await reg(A, '요가', '50분', { at: at('2026-12-16 08:00:00') });

  // 다른 회원 멘션한 취소 → 거부(아무것도 안 지움)
  assert.equal(await send(A, `/인증취소 @${B}`), `@${A}\n⚠️ 본인 인증만 취소할 수 있어요. @인증봇 /인증취소`);
  assert.equal(count(A), 2);

  // 자기 자신 멘션은 정상 진행
  await send(A, `/인증취소 @${A}`); // created_at 최근 = 요가
  assert.deepEqual(logs(A).map((l) => l.workout_type), ['헬스']);

  // 멘션 없는 취소도 정상
  await send(A, '/인증취소');
  assert.equal(logs(A).length, 0);
});

test('슈퍼패스: 그 주 1회 이상이면 사용 완료, 0회면 거부, 같은 달 다른 주에 썼으면 거부', async () => {
  const { app, ids, send, reg, line } = setup();
  const sp = (name, week = 3) => app.raw.prepare('SELECT super_pass FROM workout_records WHERE member_id = ? AND year = 2026 AND month = 12 AND week_number = ?').get(ids[name], week)?.super_pass;

  // 0회면 거부
  assert.equal(await send(A, '/슈퍼패스사용'), `@${A}\n⚠️ 슈퍼패스는 이번 주 운동 1회 이상부터 쓸 수 있어요.`);

  // 1회 이상이면 사용 완료(super_pass=1, 회원 행에 (슈퍼패스) 표시된 집계표)
  await reg(A, '헬스', '70분', { at: at('2026-12-16 07:00:00') });
  const r = await send(A, '/슈퍼패스사용');
  assert.equal(sp(A), 1);
  assert.doesNotMatch(r, /🎫/);
  assert.match(line(r, A), /\(슈퍼패스\) ✅$/);

  // 멱등: 다시 써도 사용 완료
  assert.match(line(await send(A, '/슈퍼패스사용'), A), /\(슈퍼패스\)/);
  assert.equal(sp(A), 1);

  // 같은 달 다른 주(2주차)에 이미 썼으면 거부
  app.raw.prepare("INSERT INTO workout_records (id, member_id, year, month, week_number, count, super_pass, note, created_at, updated_at) VALUES ('sp-b2', ?, 2026, 12, 2, 1, 1, '', '', '')").run(ids[B]);
  await reg(B, '헬스', '70분', { at: at('2026-12-16 08:00:00') });
  assert.equal(await send(B, '/슈퍼패스사용'), `@${B}\n⚠️ 이번 달 슈퍼패스는 이미 사용했어요 (회원당 월 1회).`);
  assert.equal(sp(B), 0); // 거부되어 week3 super_pass 는 그대로 0
});

test('속도 제한: 같은 사람 1분에 11번째는 안내 답장', async () => {
  const { send } = setup();
  const t = at('2026-12-16 13:00:00');
  const replies = [];
  for (let i = 0; i < 11; i++) replies.push(await send(A, '/현황', { at: t + i * 1000 }));
  assert.ok(replies.slice(0, 10).every((r) => r?.includes(' 주차 (')));
  assert.match(replies[10], /@.*\n⏳ 잠깐 사이 요청이 많아요/s);
});

test('걸음인증: 콤마 무관·2만보 이상·여행지 필수·지난 날짜는 23:59·그날의 유일한 기록·/내기록 표시', async () => {
  const { app, ids, send, reg, logs, count, line } = setup();
  const t = at('2026-12-16 21:00:00');
  assert.match(await send(A, '/걸음인증', { at: t }), /걸음 인증 형식이 맞지 않아요.*\n@인증봇 \/걸음인증\n- 운동일시: 오늘\n- 걸음수: 23,000/);
  assert.match(await send(A, '/걸음인증 23000', { at: t }), /형식/); // 여행지 없음
  assert.match(await send(A, '/걸음인증 15,000 제주', { at: t }), /2만보 이상만 인정돼요. \(입력: 15,000보\)/);
  assert.equal(count(A), 0);

  const ok = await send(A, '/걸음인증 23,000 제주 애월', { at: t });
  assert.match(line(ok, A), /: 1 ✅/);
  assert.match(ok, new RegExp(`${A} 12/16\\(수\\) ✈️ 제주 애월 걸음수 23,000보`));
  const [l] = logs(A);
  assert.deepEqual([l.workout_type, l.duration_minutes, l.steps, l.place, l.workout_date], ['걸음수', 0, 23000, '제주 애월', '2026-12-16 21:00:00']);

  // 걸음수 인증한 날은 다른 운동 인증 불가
  assert.match(await reg(A, '헬스', '70분', { at: at('2026-12-16 22:00:00') }), /12\/16 은 걸음수 인증을 한 날이라/);
  assert.equal(count(A), 1);
  assert.match(await send(A, '/내기록', { at: at('2026-12-16 22:10:00') }), /1\) 12\/16\(수\) ✈️ 제주 애월 걸음수 23,000보/);

  // 콤마 없이 + 어제 → 그날 23:59
  await send(B, '/걸음인증 21000보 부산 어제', { at: t });
  assert.equal(logs(B)[0].workout_date, '2026-12-15 23:59:00');
  assert.equal(count(B), 1);

  // 운동이 먼저 있는 날은 걸음수 인증 불가
  await reg(C, '헬스', '70분', { at: at('2026-12-16 07:00:00') });
  assert.match(await send(C, '/걸음인증 25000 강릉', { at: t }), /12\/16 은 이미 운동 인증이 있어요/);
  assert.equal(count(C), 1);

  // 관리 화면 저장(batchSaveWorkoutLogs)도 같은 규칙: 걸음수 날에 일반 기록 추가 거부, 2만 미만 거부
  await assert.rejects(batchSaveWorkoutLogs(app.db, ids[A], 2026, 12, 3, [{ workout_date: '2026-12-16 08:00', workout_type: '요가', duration_minutes: 60 }], [], []), /걸음수 인증을 한 날/);
  await assert.rejects(batchSaveWorkoutLogs(app.db, ids[C], 2026, 12, 3, [{ workout_date: '2026-12-17 23:59', steps: '19,999', place: '속초' }], [], []), /2만보 이상만/);
  // 걸음수 기록을 지우고 일반 기록으로 바꾸는 건 한 번에 된다
  await batchSaveWorkoutLogs(app.db, ids[A], 2026, 12, 3, [{ workout_date: '2026-12-16 08:00', workout_type: '요가', duration_minutes: 60 }], [], [l.id]);
  assert.deepEqual(logs(A).map((x) => [x.workout_type, x.steps]), [['요가', null]]);
});

test('걸음인증 버디: @이름 은 같은 걸음수·여행지로 함께 등록, 그날 기록 있는 버디·비회원은 제외', async () => {
  const { send, reg, logs, count, line } = setup();
  await reg(C, '헬스', '70분', { at: at('2026-12-15 07:00:00') }); // C 는 12/15 에 이미 운동
  const r = await send(A, `/걸음인증 22,500 오사카 어제 @${B} @${C} @없는사람`, { at: at('2026-12-16 10:00:00') });
  assert.match(line(r, A), /: 1 ✅/);
  assert.match(line(r, B), /: 1 ✅/);
  assert.match(r, new RegExp(`${C}님은 12/15 에 이미 기록이 있어 제외했어요`));
  assert.match(r, /@없는사람 는 회원이 아니라 제외했어요/);
  assert.deepEqual([logs(B)[0].steps, logs(B)[0].place, logs(B)[0].workout_date], [22500, '오사카', '2026-12-15 23:59:00']);
  assert.equal(count(C), 1);
});

test('걸음인증 폼: 걸음수·여행지·운동일시·운동버디 라벨(순서 무관), 오늘이면 전송시각·어제면 23:59, 버디는 @ 유무 무관', async () => {
  const { send, logs, count, line } = setup();
  const form = (...rows) => ['/걸음인증', ...rows].join('\n');
  const t = at('2026-12-16 21:00:00');
  assert.match(await send(A, form('- 운동일시: 오늘', '- 여행지: 제주'), { at: t }), /걸음 인증 형식이 맞지 않아요/); // 걸음수 없음
  assert.match(await send(A, form('- 걸음수: 23,000'), { at: t }), /걸음 인증 형식이 맞지 않아요/); // 여행지 없음

  const r = await send(A, form('- 여행지: 제주 애월', '- 걸음수: 23,000', '- 운동일시: 오늘', `- 운동버디: ${B}`), { at: t });
  assert.match(line(r, A), /: 1 ✅/);
  assert.match(line(r, B), /: 1 ✅/);
  assert.deepEqual([logs(A)[0].steps, logs(A)[0].place, logs(A)[0].workout_date], [23000, '제주 애월', '2026-12-16 21:00:00']);
  assert.deepEqual([logs(B)[0].steps, logs(B)[0].place], [23000, '제주 애월']);

  await send(C, form('- 운동일시: 어제', '- 걸음수: 21000보', '- 여행지: 부산'), { at: t });
  assert.equal(logs(C)[0].workout_date, '2026-12-15 23:59:00');
  assert.equal(count(C), 1);
});

test('인증수정: 걸음 인증은 걸음수·여행지(순서 무관, 여행지 생략 시 유지)로 고치고, 운동↔걸음 인증 전환은 거부', async () => {
  const { send, reg, logs } = setup();
  const t = at('2026-12-16 21:00:00');
  await send(A, '/걸음인증 23,000 제주', { at: t });
  await send(A, '/인증수정 부산 25,000', { at: at('2026-12-16 21:10:00') });
  assert.deepEqual([logs(A)[0].steps, logs(A)[0].place, logs(A)[0].workout_type], [25000, '부산', '걸음수']);
  await send(A, '/인증수정 1 27,000 어제', { at: at('2026-12-16 21:20:00') });
  assert.deepEqual([logs(A)[0].steps, logs(A)[0].place, logs(A)[0].workout_date], [27000, '부산', '2026-12-15 23:59:00']);
  assert.match(await send(A, '/인증수정 15,000', { at: at('2026-12-16 21:30:00') }), /2만보 이상만 인정돼요/);
  assert.match(await send(A, '/인증수정 요가 60분', { at: at('2026-12-16 21:40:00') }), /운동 인증과 걸음 인증은 서로 바꿀 수 없어요/);
  assert.match(await send(A, '/인증수정 제주', { at: at('2026-12-16 21:50:00') }), /걸음 인증 형식이 맞지 않아요/);
  assert.equal(logs(A)[0].steps, 27000);

  await reg(B, '헬스', '70분', { at: t });
  assert.match(await send(B, '/인증수정 제주 25,000', { at: at('2026-12-16 21:10:00') }), /운동 인증과 걸음 인증은 서로 바꿀 수 없어요/);
  await send(B, '/인증수정 요가 60분', { at: at('2026-12-16 21:20:00') });
  assert.deepEqual([logs(B)[0].workout_type, logs(B)[0].steps], ['요가', null]);
});

test('/도움: 운동·걸음 인증 양식과 인증수정·인증취소 안내', async () => {
  const { send } = setup();
  const r = await send(A, '/도움');
  assert.match(r, /🏋️ 운동 인증 · 복사해서 보내기\n@인증봇 \/운동인증\n- 운동일시: 8시40분/);
  assert.match(r, /🚶 걸음 인증 · 여행지 2만보 이상 · 복사해서 보내기\n@인증봇 \/걸음인증\n- 운동일시: 오늘\n- 걸음수: 23,000\n- 여행지: 제주\n- 운동버디: @민수/);
  assert.match(r, /\/인증수정 \[인증번호\] \[운동일시\] \[운동종류 또는 여행지\] \[운동시간 또는 걸음수\]/);
});

test('배치 안내 /api/bot/notice: 월 0시 최종 집계(지난주, 휴식주 null)·월 5시 새 주 안내(운동주/휴식주)·주차 없음 null', async () => {
  const { app, reg, line } = setup();
  await reg(A, '헬스', '70분');
  const end = await botNotice(app.db, 'weekEnd', at('2026-12-21 00:00:00'));
  assert.ok(end.startsWith(`${E3} 2026년 12-3 주차 (12/14-12/20)\n🏁`));
  assert.equal(line(end, A), `${A} : 1`);
  assert.equal(await botNotice(app.db, 'weekEnd', at('2026-12-28 00:00:00')), null); // 끝난 주가 휴식주
  assert.match(await botNotice(app.db, 'weekStart', at('2026-12-14 05:00:00')), /^📣 12-3 주차 운동기간이 시작됩니다 \(12\/14-12\/20\)/);
  assert.match(await botNotice(app.db, 'weekStart', at('2026-12-13 21:00:00')), /^📣 12-3 주차/); // 일요일 밤에 미리 보내도 다음 주
  assert.equal(await botNotice(app.db, 'weekStart', at('2026-12-21 05:00:00')), '🌿 이번 주는 휴식주간입니다.\n자율운동 후 사진만 인증해 주시거나(카운트 X) 충분한 휴식을 취해 주세요.');
  assert.equal(await botNotice(app.db, 'weekStart', at('2027-01-04 05:00:00')), null);

  const get = (q, auth = `Bearer ${BOT.token}`) => app.request(`/api/bot/notice${q}`, { headers: { authorization: auth } });
  assert.equal((await get('?kind=weekEnd', 'Bearer wrong')).status, 401);
  assert.equal((await get('?kind=nope')).status, 400);
  const res = await get('?kind=weekStart');
  assert.equal(res.status, 200);
  assert.ok('reply' in (await res.json()));
  assert.equal((await makeApp().request('/api/bot/notice?kind=weekEnd')).status, 404); // 토큰 없으면 꺼짐
});

test('최종 집계: 분기 마지막 운동주면 분기 마감 안내를 덧붙인다', async () => {
  const app = makeApp(BINDINGS);
  const W = (start_date, end_date, month, week_number, is_rest_week = 0, year = 2026) => addWeek(app.raw, { year, month, week_number, start_date, end_date, is_rest_week });
  const quarter = async (kst) => (await botNotice(app.db, 'weekEnd', at(kst))).split('\n').find((l) => l.startsWith('🏆'));
  W('2026-03-16', '2026-03-22', 3, 3);
  assert.equal(await quarter('2026-03-23 01:00:00'), undefined); // 다음 주차 등록 전, 3월이 더 남음
  W('2026-03-23', '2026-03-29', 3, 4);
  assert.equal(await quarter('2026-03-23 01:00:00'), undefined);
  assert.match(await quarter('2026-03-30 01:00:00'), /1분기/); // 다음 주차 등록 전, 다음 주는 4월로 넘어감
  W('2026-03-30', '2026-04-05', 3, 5);
  assert.equal(await quarter('2026-03-30 01:00:00'), undefined); // 3월 5주차가 있으면 아직 아님
  W('2026-04-06', '2026-04-12', 4, 1);
  assert.equal(await quarter('2026-04-06 01:00:00'), '🏆 1분기도 마감됐어요! 오늘 오전에 분기 1등을 발표할 예정이에요.');
  assert.equal(await quarter('2026-04-05 23:59:00'), '🏆 1분기도 마감됐어요! 내일 오전에 분기 1등을 발표할 예정이에요.');
  W('2026-12-21', '2026-12-27', 12, 4);
  W('2026-12-28', '2027-01-03', 12, 0, 1);
  assert.match(await quarter('2026-12-28 01:00:00'), /4분기/); // 휴식주만 남으면 그 앞 운동주가 마지막
  W('2027-01-04', '2027-01-10', 1, 1, 0, 2027);
  assert.match(await quarter('2026-12-28 01:00:00'), /4분기/);
});

test('주차 이모지: 주마다 고정, 크리스마스 주 🎅·새해 주 🎍, 집계 머리줄 형식 유지', async () => {
  const wk = (s, e) => weekEmoji({ start_date: s, end_date: e });
  assert.equal(wk('2026-12-21', '2026-12-27'), '🎅🏼'); // 사람 이모지는 황인 톤
  assert.equal(wk('2026-12-28', '2027-01-03'), '🎍');
  assert.equal(wk('2026-12-14', '2026-12-20'), wk('2026-12-14', '2026-12-20'));
  const seen = new Set(['2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22', '2027-03-29', '2027-04-05'].map((s) => wk(s, s)));
  assert.ok(seen.size > 1); // 주끼리는 다르게 나온다
  const { send } = setup();
  assert.ok((await send(A, '/인증현황')).startsWith(`@${A}\n${E3} 2026년 12-3 주차 (12/14-12/20)`));
});

test('챗봇 설정: 그룹 저장(새·수정·빈 줄 제외)·삭제, notice kind=phrase 는 그 그룹의 문구 하나, 빈/없는 그룹 null, group 없으면 400', async () => {
  const { app } = setup();
  const { cookie } = await login(app);
  const call = async (name, ...args) => (await rpc(app, cookie, name, ...args)).body;
  const g1 = (await call('apiSavePhraseGroup', null, ' 동기부여 ', ['오늘도 한 걸음!', '  ', '땀은 배신하지 않아요 💦'])).data;
  const g2 = (await call('apiSavePhraseGroup', null, '빈 그룹', [])).data;
  assert.equal(typeof g1, 'number');
  assert.deepEqual((await call('apiGetPhraseGroups')).data.map((g) => [g.id, g.name, g.phrases.map((p) => p.text)]), [
    [g1, '동기부여', ['오늘도 한 걸음!', '땀은 배신하지 않아요 💦']],
    [g2, '빈 그룹', []],
  ]);
  assert.equal((await call('apiSavePhraseGroup', g1, '', ['x'])).success, false); // 이름 필수
  assert.ok(['오늘도 한 걸음!', '땀은 배신하지 않아요 💦'].includes(await botNotice(app.db, 'phrase', Date.now(), g1)));
  assert.equal(await botNotice(app.db, 'phrase', Date.now(), g2), null);
  await call('apiSavePhraseGroup', g1, '동기부여2', ['하나만']);
  assert.equal(await botNotice(app.db, 'phrase', Date.now(), g1), '하나만');

  const get = (q) => app.request(`/api/bot/notice${q}`, { headers: { authorization: `Bearer ${BOT.token}` } });
  assert.equal((await get('?kind=phrase')).status, 400);
  const groups = (auth) => app.request('/api/bot/phrase-groups', { headers: { authorization: auth } });
  assert.equal((await groups('Bearer wrong')).status, 401);
  assert.deepEqual(await (await groups(`Bearer ${BOT.token}`)).json(), { groups: [{ id: g1, name: '동기부여2', count: 1 }, { id: g2, name: '빈 그룹', count: 0 }] });
  assert.deepEqual(await (await get(`?kind=phrase&group=${g1}`)).json(), { reply: '하나만' });
  await call('apiDeletePhraseGroup', g1);
  assert.deepEqual(await (await get(`?kind=phrase&group=${g1}`)).json(), { reply: null });
  assert.equal(app.raw.prepare('SELECT COUNT(*) AS n FROM phrases').get().n, 0);
});

test('GET /api/bot/week: 토큰 검사, 휴식주만 true(주차 미등록은 false)', async () => {
  const { app } = setup();
  const week = (auth) => app.request('/api/bot/week', { headers: { authorization: auth } });
  assert.equal((await week('Bearer wrong')).status, 401);
  assert.equal(typeof (await (await week(`Bearer ${BOT.token}`)).json()).restWeek, 'boolean');
  const rest = (kst) => isRestWeekNow(app.db, at(kst));
  assert.deepEqual([await rest('2026-12-20 23:59:59'), await rest('2026-12-21 00:00:00'), await rest('2026-12-27 22:00:00'), await rest('2027-03-01 12:00:00')], [false, true, true, false]);
});

test('등록 성공 답장: 이번에 등록된 기록만 회원별로 표시(부분 성공이면 성공한 사람만)', async () => {
  const { send, reg } = setup();
  const detail = (r) => r.split('\n').filter((l) => /\d+\/\d+\([일월화수목금토]\)/.test(l));
  const both = await reg(A, '헬스', '70분', { when: '12/16 07:10', buddies: `@${B}` });
  assert.deepEqual(detail(both), [`✅ ${A} 12/16(수) 07:10 헬스 1시간 10분`, `✅ ${B} 12/16(수) 07:10 헬스 1시간 10분`]);

  // B 는 A 가 이미 함께 등록 → C 만 성공
  const partial = await reg(C, '헬스', '70분', { when: '12/16 07:10', buddies: `@${B}` });
  assert.deepEqual(detail(partial), [`✅ ${C} 12/16(수) 07:10 헬스 1시간 10분`]);
  assert.match(partial, /이미 함께 등록했어요/);

  const steps = await send(A, `/걸음인증 22,500 오사카 어제 @${B}`);
  assert.deepEqual(detail(steps), [A, B].map((n) => `✅ ${n} 12/15(화) ✈️ 오사카 걸음수 22,500보`));
});

test('슈퍼패스 안내·확인: 아무것도 바꾸지 않고, 이번 달 사용 주차를 알려 준다(휴식주에도)', async () => {
  const { app, send, reg } = setup();
  const used = () => app.raw.prepare('SELECT COUNT(*) AS n FROM workout_records WHERE super_pass = 1').get().n;
  await reg(A, '헬스', '70분');
  assert.equal(await send(A, '/슈퍼패스'), `@${A}\n📋 슈퍼패스 사용법\n@${BOT.name} 를 멘션하고 / 명령을 보내요.\n\n/슈퍼패스확인 – 이번 달 슈퍼패스 사용 여부\n/슈퍼패스사용 – 이번 주 슈퍼패스 사용\n\n💡 전체 기능은 @${BOT.name} /도움 을 보내 주세요.`);
  assert.equal(await send(A, '/슈퍼패스확인'), `@${A}\n✅ 12월 슈퍼패스를 아직 안 썼어요.`);
  assert.equal(used(), 0);

  await send(A, '/슈퍼패스사용');
  assert.equal(await send(A, '/슈퍼패스확인'), `@${A}\n🎫 12월 슈퍼패스는 12-3 주차에 사용했어요.`);
  assert.equal(await send(B, '/슈퍼패스확인'), `@${B}\n✅ 12월 슈퍼패스를 아직 안 썼어요.`);

  const rest = { at: at('2026-12-22 12:00:00') };
  assert.match(await send(A, '/슈퍼패스확인', rest), /12-3 주차에 사용했어요/);
  assert.match(await send(A, '/슈퍼패스사용', { at: rest.at + 61_000 }), /휴식주예요/);
});

test('비슷하게 친 명령은 해당 명령 안내만, 전혀 모르겠으면 /도움 전체', async () => {
  const { send, count } = setup();
  const MARKS = { register: '🏋️', steps: '🚶', edit: '✏️', status: '/인증현황 –', superpass: '/슈퍼패스사용 –' };
  const shown = (r) => Object.keys(MARKS).filter((k) => r.includes(MARKS[k])).join();
  const cases = {
    register: ['/운동', '/인증', '/운동인중', '운동인증', '헬스 70분', '/헬스 70분'],
    steps: ['/걸음', '걸음인증 23,000 제주', '/만보인증'],
    edit: ['/인증 취소', '/기록수정', '/삭제 2', '취소'],
    status: ['/내 기록', '/기록', '/집계', '현황'],
    superpass: ['/슈퍼 패스', '/슈퍼페스', '슈퍼패스 썼나?'],
  };
  for (const [topic, texts] of Object.entries(cases)) {
    for (const text of texts) {
      const r = await send(A, text);
      assert.equal(shown(r), topic, text);
      assert.match(r, /^@[^\n]+\n❓ 알 수 없는 명령이에요\. 혹시 이 명령인가요\?\n/);
      assert.ok(r.endsWith(`\n\n💡 전체 기능은 @${BOT.name} /도움 을 보내 주세요.`), text);
    }
  }
  for (const text of ['/아무거나', '안녕', '']) assert.equal(shown(await send(A, text)), Object.keys(MARKS).join(), text);
  assert.equal(count(A), 0); // 안내만 하고 아무것도 실행하지 않는다
});
