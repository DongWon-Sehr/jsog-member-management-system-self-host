import assert from 'node:assert/strict';
import test from 'node:test';
import { toDateTime } from '../server/util.js';
import { addMember, addWeek, login, makeApp, rpc } from './helpers.js';

async function setup() {
  const app = makeApp();
  const { cookie } = await login(app);
  return { app, call: async (name, ...args) => (await rpc(app, cookie, name, ...args)).body };
}

test('toDateTime: 화면이 보내는 날짜 → DATE_TIME', () => {
  assert.equal(toDateTime('2026-05-09 6:30'), '2026-05-09 06:30:00');
  assert.equal(toDateTime('2026-05-09'), '2026-05-09'); // 시간 모름
  assert.equal(toDateTime('2026-05-09 '), '2026-05-09');
  assert.equal(toDateTime('2026-05-09T06:30:15.000Z'), '2026-05-09 06:30:15');
});

test('회원: 추가·수정·비활성화, enabled 는 true/false, 쓰기는 시스템 로그에 남는다', async () => {
  const { call } = await setup();
  const added = await call('apiAddMember', '🐟도윤', 'a@b.c', { joined_at: '2024-01-10', bank_type: '신한', bank_account: '110' });
  assert.equal(added.success, true);
  const id = added.data.id;
  assert.equal((await call('apiUpdateMember', id, { name: '도윤', enabled: 'FALSE', joined_at: '2024-01-11T00:00:00' })).data, true);
  let [m] = (await call('apiGetAllMembers')).data;
  assert.deepEqual([m.name, m.enabled, m.joined_at, m.bank_account], ['도윤', false, '2024-01-11', '110']);
  await call('apiReactivateMember', id);
  assert.equal((await call('apiGetActiveMembers')).data.length, 1);
  assert.equal((await call('apiUpdateMember', 'nope', { name: 'x' })).data, false);
  const actions = (await call('apiGetRecentLogs', 50)).data.map((l) => l.action);
  assert.deepEqual(actions.sort(), ['apiAddMember', 'apiReactivateMember', 'apiUpdateMember', 'apiUpdateMember'].sort());
});

test('주차 저장: 범위를 통째로 다시 쓰고 id 는 start_date 로 이어받는다. 중복 번호·범위 밖 행은 아무것도 안 쓰고 거부', async () => {
  const { app, call } = await setup();
  const keepId = addWeek(app.raw, { start_date: '2026-05-04', end_date: '2026-05-10', week_number: 1 });
  addWeek(app.raw, { start_date: '2026-06-01', end_date: '2026-06-07', month: 6, week_number: 1 });
  const weeks = [
    { year: 2026, month: 5, week_number: 2, start_date: '2026-05-04', end_date: '2026-05-10', is_rest_week: false },
    { year: 2026, month: 5, week_number: 0, start_date: '2026-05-11', end_date: '2026-05-17', is_rest_week: true },
  ];
  assert.equal((await call('apiBatchSaveWeeks', weeks)).success, true);
  let all = (await call('apiGetAllWeeks')).data;
  assert.deepEqual(all.map((w) => [w.start_date, w.week_number, w.is_rest_week]), [['2026-05-04', 2, false], ['2026-05-11', 0, true], ['2026-06-01', 1, false]]);
  assert.equal(all[0].id, keepId);

  const dup = await call('apiBatchSaveWeeks', [weeks[0], { ...weeks[1], is_rest_week: false, week_number: 2 }]);
  assert.match(dup.message, /중복 지정/);
  const orphan = await call('apiBatchSaveWeeks', [{ ...weeks[0] }, { year: 2026, month: 6, week_number: 2, start_date: '2026-06-08', end_date: '2026-06-14' }]);
  assert.match(orphan.message, /플래너가 만들지 않은 주차가 있습니다: 2026-05-11, 2026-06-01/);
  assert.equal((await call('apiGetAllWeeks')).data.length, 3);
});

test('운동 기록 일괄 저장: 주 범위 기록 수로 횟수를 다시 세고, 범위 밖 날짜·휴식주는 거부', async () => {
  const { app, call } = await setup();
  const m = addMember(app.raw);
  addWeek(app.raw);
  const add = [{ workout_date: '2026-05-04 07:00', workout_type: '러닝', duration_minutes: 30 }, { workout_date: '2026-05-05 07:00', workout_type: '헬스', duration_minutes: '45' }];
  const saved = await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, add, [], [], '메모', null);
  assert.equal(saved.success, true);
  assert.equal(saved.data.added[0].workout_date, '2026-05-04 07:00:00');
  // 주 밖 기록(이전 어긋남)은 세지 않는다
  app.raw.prepare("INSERT INTO workout_logs (id, member_id, workout_date, created_at) VALUES ('x', ?, '2026-05-20 00:00:00', '')").run(m);
  const [first] = saved.data.added;
  await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, [{ workout_date: '2026-05-06 07:00', workout_type: '요가', duration_minutes: 60 }], [{ ...first, workout_type: '수영' }], [saved.data.added[1].id], '메모2');
  const [rec] = (await call('apiGetAllWorkoutRecords')).data;
  assert.deepEqual([rec.count, rec.note, rec.super_pass], [2, '메모2', false]);
  assert.equal((await call('apiGetLogsByMember', m)).data.find((l) => l.id === first.id).workout_type, '수영');

  assert.match((await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, [{ workout_date: '2026-05-11 07:00' }], [], [])).message, /범위를 벗어난/);
  assert.match((await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 0, [], [], [])).message, /주차 지정 오류/);
});

test('슈퍼패스는 회원당 월 1회: 위반이면 아무것도 쓰지 않는다', async () => {
  const { app, call } = await setup();
  const m = addMember(app.raw, { name: '하늘' });
  addWeek(app.raw);
  addWeek(app.raw, { week_number: 2, start_date: '2026-05-11', end_date: '2026-05-17' });
  assert.equal((await call('apiUpdateWorkoutCount', m, 2026, 5, 1, 1, true, '')).success, true);
  const denied = await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 2, [{ workout_date: '2026-05-11 07:00', workout_type: '러닝', duration_minutes: 30 }], [], [], '', true);
  assert.match(denied.message, /^System Error: Error: \[슈퍼패스 정책 위반\] 하늘 멤버는 이미 5-1주차/);
  assert.equal((await call('apiGetAllWorkoutLogs')).data.length, 0);
  assert.match((await call('apiBatchUpdateWorkoutCounts', [{ memberId: m, year: 2026, month: 6, weekNumber: 1, count: 3, superPass: true }, { memberId: m, year: 2026, month: 6, weekNumber: 2, count: 3, superPass: true }])).message, /저장 목록 내 동일한 월/);
  assert.equal((await call('apiGetRecentLogs', 10)).data.some((l) => l.action === 'apiBatchSaveWorkoutLogs_ERROR'), true);
});

test('슈퍼패스는 그 주 운동 1회 이상일 때만', async () => {
  const { app, call } = await setup();
  const m = addMember(app.raw, { name: '하늘' });
  addWeek(app.raw);
  const log = { workout_date: '2026-05-05 07:00', workout_type: '러닝', duration_minutes: 30 };
  assert.match((await call('apiUpdateWorkoutCount', m, 2026, 5, 1, 0, true, '')).message, /운동 1회 이상부터/);
  assert.match((await call('apiBatchUpdateWorkoutCounts', [{ memberId: m, year: 2026, month: 5, weekNumber: 1, count: 0, superPass: true }])).message, /운동 1회 이상부터/);
  assert.match((await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, [], [], [], '', true)).message, /운동 1회 이상부터/);
  // 기록을 넣으면서 쓰면 된다
  assert.equal((await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, [log], [], [], '', true)).success, true);
  // 남은 기록을 다 지우면서 슈퍼패스를 그대로 두면 거부, 같이 끄면 된다
  const [saved] = (await call('apiGetAllWorkoutLogs')).data;
  assert.match((await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, [], [], [saved.id], '', null)).message, /운동 1회 이상부터/);
  assert.equal((await call('apiBatchSaveWorkoutLogs', m, 2026, 5, 1, [], [], [saved.id], '', false)).success, true);
});

test('기록 단건 추가·삭제는 횟수를 ±1, 리워드 CRUD, 초기 데이터 대시보드 합계', async () => {
  const { app, call } = await setup();
  const m = addMember(app.raw);
  addWeek(app.raw);
  const log = (await call('apiAddWorkoutLog', m, '2026-05-04 07:00', '러닝', 30, 2026, 5, 1)).data;
  await call('apiAddWorkoutLog', m, '2026-05-05 07:00', '러닝', 30, 2026, 5, 1);
  assert.equal((await call('apiDeleteWorkoutLog', log.id, m, 2026, 5, 1)).data, true);
  assert.equal((await call('apiGetRecordsByWeek', 2026, 5, 1)).data[0].count, 1);

  const r = (await call('apiAddReward', m, '2026-05-21', 46000, '1회차')).data;
  await call('apiAddReward', m, '2026-06-21', '4000', '2회차');
  assert.equal((await call('apiUpdateReward', r.id, { amount: 50000 })).data, true);
  const del = (await call('apiAddReward', m, '2026-07-01', 1, 'x')).data;
  assert.equal((await call('apiDeleteReward', del.id)).data, true);
  assert.equal((await call('apiGetRewardsByMember', m)).data.length, 2);

  const init = (await call('apiLoadInitialData')).data;
  assert.equal(init.dashboardSummary.totalPrizeAmount, 54000);
  assert.equal(init.dashboardSummary.activeMemberCount, 1);
  assert.equal(init.activeMembers.length, 1);
  assert.deepEqual(Object.keys(init).sort(), ['activeMembers', 'dashboardSummary', 'me', 'members', 'recentLogs', 'rewards', 'weeks', 'workoutLogs', 'workoutRecords']);
});

test('카톡 가져오기: 같은 메시지·같은 일시·운동은 건너뛰고, 하루 여러 번·시간 모름은 넣고, 회원별 횟수를 다시 센다', async () => {
  const { app, call } = await setup();
  const jw = addMember(app.raw, { name: '민수' });
  const hw = addMember(app.raw, { name: '지은' });
  addWeek(app.raw);
  await call('apiUpdateWorkoutCount', jw, 2026, 5, 1, 1, true, '메모');
  const k = (n) => String(n).repeat(64).slice(0, 64);
  const rows = [
    { memberId: jw, workout_date: '2026-05-04 07:00', workout_type: '헬스', duration_minutes: 60, source_key: k(1) },
    { memberId: jw, workout_date: '2026-05-04 19:00', workout_type: '헬스', duration_minutes: 30, source_key: k(2) },
    { memberId: hw, workout_date: '2026-05-05', workout_type: '헬스', duration_minutes: 60, source_key: k(3) },
    { memberId: jw, workout_date: '2026-05-05', workout_type: '헬스', duration_minutes: 60, source_key: k(4) },
  ];
  const first = await call('apiImportWorkoutLogs', 2026, 5, 1, rows);
  assert.deepEqual([first.data.added.length, first.data.skipped], [4, 0]);
  assert.equal(first.data.added[2].workout_date, '2026-05-05');

  // 같은 파일 다시 + 손으로 넣은 것과 같은 일시·운동
  await call('apiAddWorkoutLog', hw, '2026-05-06 08:00', '러닝', 30, 2026, 5, 1);
  const again = await call('apiImportWorkoutLogs', 2026, 5, 1, [...rows, { memberId: hw, workout_date: '2026-05-06 08:00', workout_type: '러닝', duration_minutes: 30, source_key: k(5) }]);
  assert.deepEqual([again.data.added.length, again.data.skipped], [0, 5]);

  const records = Object.fromEntries((await call('apiGetRecordsByWeek', 2026, 5, 1)).data.map((r) => [r.member_id, r]));
  assert.deepEqual([records[jw].count, records[jw].super_pass, records[jw].note], [3, true, '메모']);
  assert.equal(records[hw].count, 2);

  assert.match((await call('apiImportWorkoutLogs', 2026, 5, 1, [{ ...rows[0], workout_date: '2026-05-11 07:00', source_key: k(6) }])).message, /범위를 벗어난/);
  assert.match((await call('apiImportWorkoutLogs', 2026, 5, 1, [{ ...rows[0], duration_minutes: null, source_key: k(7) }])).message, /비어 있는 행/);
  assert.match((await call('apiImportWorkoutLogs', 2026, 5, 1, [{ ...rows[0], source_key: 'x' }])).message, /원본 메시지 키/);
});
