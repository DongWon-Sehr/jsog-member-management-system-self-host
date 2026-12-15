import assert from 'node:assert/strict';
import test from 'node:test';
import { botCommand } from '../server/services/bot.js';
import { nowKst } from '../server/util.js';
import { lastTally, memberMatcher } from '../src/composables/kakaoChat.js';
import { addMember, addWeek, makeApp } from './helpers.js';

const BOT = { token: 'bot-token-0123456789abcdef', room: '테스트방', name: '인증봇' };
const BINDINGS = { BOT_TOKEN: BOT.token, BOT_ROOM: BOT.room, BOT_NAME: BOT.name };
const at = (kst) => Date.parse(`${kst.replace(' ', 'T')}+09:00`);
const A = '🐶회원가';
const B = '🍷회원나';
const C = '🌴회원다';

/** 이번 주 = 2026-12-14(월) ~ 12-20(일), 12월 3주차. 지난주 2주차, 다음 주는 휴식주. */
function setup() {
  const app = makeApp(BINDINGS);
  addWeek(app.raw, { year: 2026, month: 12, week_number: 2, start_date: '2026-12-07', end_date: '2026-12-13' });
  addWeek(app.raw, { year: 2026, month: 12, week_number: 3, start_date: '2026-12-14', end_date: '2026-12-20' });
  addWeek(app.raw, { year: 2026, month: 12, week_number: 0, start_date: '2026-12-21', end_date: '2026-12-27', is_rest_week: 1 });
  const ids = Object.fromEntries([A, B, C].map((name) => [name, addMember(app.raw, { name })]));
  let clock = at('2026-12-16 12:00:00');
  /** 명령 하나. 기본은 1분씩 뒤 시각(속도 제한에 안 걸리게), opts.at 으로 메시지 시각, opts.now 로 서버 시각. */
  const send = (sender, text, opts = {}) => {
    const postedAt = opts.at ?? (clock += 61_000);
    return botCommand(app.db, BOT, { room: BOT.room, sender, message: `@${BOT.name} ${text}`, postedAt }, opts.now ?? postedAt);
  };
  const logs = (name) => app.raw.prepare('SELECT * FROM workout_logs WHERE member_id = ? ORDER BY workout_date, rowid').all(ids[name]);
  const count = (name, week = 3) => app.raw.prepare('SELECT count FROM workout_records WHERE member_id = ? AND year = 2026 AND month = 12 AND week_number = ?').get(ids[name], week)?.count ?? 0;
  const line = (reply, name) => reply.split('\n').find((l) => l.startsWith(`${name} :`));
  return { app, ids, send, logs, count, line };
}

const post = (app, body, headers = {}) =>
  app.request('/api/bot/command', { method: 'POST', headers: { authorization: `Bearer ${BOT.token}`, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('경로: BOT_TOKEN 없으면 404, 토큰 틀림 401, 잘못된 본문 400·413, 다른 방·멘션 없음은 reply null', async () => {
  const off = makeApp();
  assert.equal((await post(off, {})).status, 404);

  const { app } = setup();
  const body = { room: BOT.room, sender: A, message: `@${BOT.name} 현황`, postedAt: Date.now() };
  assert.equal((await post(app, body, { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await post(app, body, { authorization: '' })).status, 401);
  assert.equal((await post(app, '{not json')).status, 400);
  assert.equal((await post(app, { ...body, postedAt: 'x' })).status, 400);
  assert.equal((await post(app, { ...body, message: 'x'.repeat(9000) })).status, 413);
  assert.deepEqual(await (await post(app, { ...body, room: '다른방' })).json(), { reply: null });
  assert.deepEqual(await (await post(app, { ...body, message: '헬스 70분' })).json(), { reply: null });

  // 오늘이 든 주가 있으면 실제 시각으로 현황 답장
  const today = nowKst().slice(0, 10);
  if (!app.raw.prepare('SELECT 1 FROM workout_weeks WHERE start_date <= ? AND end_date >= ?').get(today, today)) addWeek(app.raw, { year: 2099, month: 1, week_number: 1, start_date: today, end_date: today });
  const res = await post(app, body);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match((await res.json()).reply, /^(💨|💤)/);
});

test('등록: 횟수 +1, 집계표(✅ 위치, 0 은 빈칸), lastTally 로 다시 읽으면 같은 숫자', async () => {
  const { app, ids, send, logs, count, line } = setup();
  const reply = await send(A, '헬스 70분', { at: at('2026-12-16 07:10:05') });
  assert.equal(count(A), 1);
  assert.deepEqual(logs(A).map((l) => [l.workout_date, l.workout_type, l.duration_minutes]), [['2026-12-16 07:10:05', '헬스', 70]]);
  assert.match(reply, /^💨 2026년 12-3 주차 \(12\/14-12\/20\)\n- 인증: @인증봇 헬스 70분/);
  assert.equal(line(reply, A), `${A} : 1 ✅`);
  assert.equal(line(reply, B), `${B} :`);
  const members = [A, B, C].map((name) => ({ id: ids[name], name }));
  assert.deepEqual(lastTally([{ Message: reply }], memberMatcher(members)), { [ids[A]]: 1, [ids[B]]: 0, [ids[C]]: 0 });

  // 현황은 아무것도 바꾸지 않고 ✅ 없음
  const status = await send(B, '현황');
  assert.equal(line(status, A), `${A} : 1`);
  assert.equal(count(A), 1);
  // 운동 인정 기준 미달은 표시만
  assert.match(line(await send(B, '러닝 20분'), B), /✅ \(러닝 30분 미만\)$/);
  assert.equal(count(B), 1);
  // 모르는 말은 사용법
  assert.match(await send(C, '안녕'), /^사용법: @인증봇 헬스 70분/);
});

test('파싱: + 는 1회, , 는 각각, 구분 없는 여러 운동·횟수·모르는 종류는 실패, 시각·여러 날', async () => {
  const { send, logs, count } = setup();
  assert.match(await send(A, '웨이트+트레드밀 90분'), /✅/);
  assert.deepEqual(logs(A).map((l) => [l.workout_type, l.duration_minutes]), [['헬스', 90]]);

  const two = await send(B, '요가 60분, 러닝 30분');
  assert.match(two, /\n✅ 2회 등록\n/);
  assert.deepEqual(logs(B).map((l) => [l.workout_type, l.duration_minutes]).sort(), [['러닝', 30], ['요가', 60]]);
  assert.equal(count(B), 2);

  assert.equal(await send(C, '클밍 2시간 춤 3시간'), '⚠️ 운동이 여러 개면 + (1회) 또는 , (각각) 로 구분해 주세요');
  assert.equal(await send(C, '요가 2번'), '⚠️ 한 번에 하나씩 보내 주세요. 예) @인증봇 요가 60분');
  assert.match(await send(C, '뜨개질 60분'), /^⚠️ 운동 종류를 모르겠어요: "뜨개질 60분"/);
  assert.match(await send(C, '헬스'), /^⚠️ 운동 시간을 찾지 못했어요/);
  assert.equal(logs(C).length, 0);

  await send(C, '12/14 07:30 헬스 70분');
  await send(C, '어제 요가 50분');
  assert.deepEqual(logs(C).map((l) => l.workout_date), ['2026-12-14 07:30:00', '2026-12-15']);

  const { send: send2, logs: logs2 } = setup();
  await send2(A, '월화 헬스 50분', { at: at('2026-12-16 21:00:00') });
  assert.deepEqual(logs2(A).map((l) => l.workout_date), ['2026-12-14', '2026-12-15']);
});

test('함께 운동: @멘션만, 이중 등록 방지, 보낸 사람 취소는 그 명령 전부, 함께한 사람 취소는 자기 것만', async () => {
  const { send, logs, count, line } = setup();
  assert.match(await send(A, '@없는사람 헬스 70분'), /회원을 찾지 못했어요.*\(@없는사람\)/);
  assert.equal(logs(A).length, 0);

  const reply = await send(A, `@${B} @${C} 헬스 70분`);
  for (const n of [A, B, C]) {
    assert.equal(count(n), 1);
    assert.equal(line(reply, n), `${n} : 1 ✅`);
  }
  // B 가 같은 운동을 따로 올리면 넣지 않는다
  const dup = await send(B, '헬스 70분');
  assert.match(dup, new RegExp(`ℹ️ ${A}님이 이미 함께 등록했어요`));
  assert.equal(count(B), 1);
  // 같은 날 다른 종류는 등록
  await send(B, '요가 50분');
  assert.equal(count(B), 2);

  // C 의 취소는 C 기록만(가장 최근 등록 = 함께 운동 기록)
  await send(C, '취소');
  assert.deepEqual([count(A), count(B), count(C)], [1, 2, 0]);
  // A 의 취소는 그 명령으로 만든 기록 전부(남은 A·B 몫). B 가 직접 올린 요가는 남는다
  await send(A, '취소');
  assert.deepEqual([count(A), count(B), count(C)], [0, 1, 0]);
  assert.deepEqual(logs(B).map((l) => l.workout_type), ['요가']);
});

test('주·마감: 일요일 23:59:59 는 그 주, 월요일 0시의 "어제" 는 마감, 주 밖·미래 거부, 휴식주·주차 없음, 시계 보정', async () => {
  const { app, send, logs, count } = setup();
  await send(A, '헬스 70분', { at: at('2026-12-20 23:59:59') });
  assert.equal(count(A, 3), 1);

  assert.equal(await send(A, '어제 헬스 70분', { at: at('2026-12-21 00:00:00') }), '💤 이번 주는 휴식주예요.');
  assert.equal(await send(B, '어제 헬스 70분', { at: at('2026-12-14 00:00:00') }), '⚠️ 지난주는 일요일 23:59:59 에 마감됐어요');
  assert.equal(await send(B, '일요일 헬스 70분'), '⚠️ 지난주는 일요일 23:59:59 에 마감됐어요');
  assert.equal(await send(B, '12/1 헬스 70분'), '⚠️ 이번 주(12/14~12/20) 기록만 등록·수정할 수 있어요.');
  assert.equal(await send(B, '12/19 헬스 70분'), '⚠️ 이번 주(12/14~12/20) 기록만 등록·수정할 수 있어요.'); // 미래
  assert.equal(count(B), 0);
  assert.equal(await send(B, '헬스 70분', { at: at('2027-03-01 12:00:00') }), '⚠️ 이번 주 주차가 아직 등록되지 않았어요. 관리자 확인 필요.');

  // postedAt 이 5분 넘게 과거면 서버 시각(마감 뒤 폰 시계 조작 방지)
  await send(C, '헬스 70분', { at: at('2026-12-13 23:00:00'), now: at('2026-12-16 09:00:00') });
  assert.equal(count(C, 2), 0);
  assert.deepEqual(logs(C).map((l) => l.workout_date), ['2026-12-16 09:00:00']);
});

test('중복: 재전송은 1번만 실행하고 같은 답장, 취소 재전송은 1건만, 같은 분·같은 종류는 이미 등록', async () => {
  const { send, logs, count } = setup();
  const t = at('2026-12-16 08:00:00');
  const first = await send(A, '헬스 70분', { at: t });
  assert.equal(await send(A, '헬스 70분', { at: t, now: t + 30_000 }), first);
  assert.equal(count(A), 1);

  await send(A, '요가 50분', { at: at('2026-12-16 09:00:00') });
  const c = at('2026-12-16 10:00:00');
  await send(A, '취소', { at: c });
  await send(A, '취소', { at: c, now: c + 10_000 });
  assert.deepEqual(logs(A).map((l) => l.workout_type), ['헬스']);

  // 다른 메시지지만 같은 회원·같은 분·같은 종류
  assert.match(await send(A, '헬스 70분 !', { at: t + 20_000 }), /^💨.*\nℹ️ 이미 등록된 기록이에요\./);
  assert.equal(count(A), 1);
});

test('권한: 번호는 본인 기록만, 관리자 기록도 취소, 메모 유지, 슈퍼패스 규칙', async () => {
  const { app, ids, send, logs, count } = setup();
  // 관리자가 넣은 기록 + 메모
  app.raw.prepare("INSERT INTO workout_logs (id, member_id, workout_date, workout_type, duration_minutes, created_at) VALUES ('admin-1', ?, '2026-12-14 06:00:00', '수영', 40, '2026-01-01 00:00:00')").run(ids[A]);
  app.raw.prepare("INSERT INTO workout_records (id, member_id, year, month, week_number, count, super_pass, note, created_at, updated_at) VALUES ('r1', ?, 2026, 12, 3, 1, 0, '관리자 메모', '', '')").run(ids[A]);
  await send(B, '헬스 70분');
  await send(A, '헬스 70분');
  assert.equal(await send(A, '내역'), '1) 12/14 수영 40분 2) 12/16 헬스 70분');
  assert.equal(await send(A, '수정 3 요가 60분'), '⚠️ 3번 기록이 없어요. @인증봇 내역 으로 확인해 주세요.');

  await send(A, '수정 1 어제 요가 60분');
  assert.deepEqual(logs(A).map((l) => [l.id, l.workout_date, l.workout_type]).filter(([id]) => id === 'admin-1'), [['admin-1', '2026-12-15', '요가']]);
  assert.deepEqual(logs(B).map((l) => l.workout_type), ['헬스']);
  await send(A, '수정 필라테스 50분'); // 번호 없으면 가장 최근에 등록한 것, 날짜는 그대로
  assert.deepEqual(logs(A).find((l) => l.id !== 'admin-1').workout_type, '필라테스');
  assert.equal(await send(A, `수정 @${B} 헬스 60분`), '⚠️ 수정은 한 건씩 해 주세요. 예) @인증봇 수정 헬스 60분');

  await send(A, '취소 1'); // 관리자 기록(어제로 옮긴 요가)
  assert.equal(logs(A).length, 1);
  assert.equal(count(A), 1);
  const rec = () => app.raw.prepare('SELECT note, super_pass FROM workout_records WHERE member_id = ? AND week_number = 3').get(ids[A]);
  assert.equal(rec().note, '관리자 메모');

  // 슈퍼패스를 쓴 주의 마지막 기록은 못 지운다
  app.raw.prepare('UPDATE workout_records SET super_pass = 1 WHERE member_id = ?').run(ids[A]);
  assert.match(await send(A, '취소'), /^슈퍼패스 정책 위반|멤버는 12-3주차 운동 기록이 없습니다/);
  assert.equal(logs(A).length, 1);
  assert.deepEqual({ ...rec() }, { note: '관리자 메모', super_pass: 1 });
});

test('함께 운동 취소: 한 명이라도 슈퍼패스 규칙에 걸리면 아무것도 지우지 않는다', async () => {
  const { app, ids, send, count } = setup();
  await send(A, `@${B} 헬스 70분`);
  app.raw.prepare('UPDATE workout_records SET super_pass = 1 WHERE member_id = ?').run(ids[B]);
  assert.match(await send(A, '취소'), /멤버는 12-3주차 운동 기록이 없습니다/);
  assert.deepEqual([count(A), count(B)], [1, 1]);
});

test('동시성: 서로 다른 회원 10명 동시 등록, 같은 회원 동시 2건, 같은 명령 동시 2건', async () => {
  const { app, send, count } = setup();
  const names = Array.from({ length: 10 }, (_, i) => `🏃회원${i}`);
  for (const name of names) addMember(app.raw, { name });
  const t = at('2026-12-17 20:00:00');
  await Promise.all(names.map((name) => send(name, '헬스 70분', { at: t })));
  const counts = app.raw.prepare("SELECT m.name, r.count FROM workout_records r JOIN member m ON m.id = r.member_id WHERE m.name LIKE '🏃%'").all();
  assert.equal(counts.length, 10);
  assert.ok(counts.every((r) => r.count === 1));

  await Promise.all([send(A, '헬스 70분', { at: t }), send(A, '요가 50분', { at: t })]);
  assert.equal(count(A), 2);

  const same = await Promise.all([send(B, '헬스 70분', { at: t }), send(B, '헬스 70분', { at: t })]);
  assert.equal(same.filter((r) => r?.startsWith('💨')).length, 1);
  assert.equal(count(B), 1);
});

test('속도 제한: 같은 사람 1분에 6번째는 reply null', async () => {
  const { send } = setup();
  const t = at('2026-12-16 13:00:00');
  const replies = [];
  for (let i = 0; i < 6; i++) replies.push(await send(A, '현황', { at: t + i * 1000 }));
  assert.ok(replies.slice(0, 5).every((r) => r?.startsWith('💨')));
  assert.equal(replies[5], null);
});
