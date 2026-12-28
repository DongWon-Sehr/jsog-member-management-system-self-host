import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReport, reportType, reportYears } from '../src/composables/report.js';

const week = (year, month, week_number, start_date, end_date, is_rest_week = false) => ({ year, month, week_number, start_date, end_date, is_rest_week });
const member = (id, joined_at = '2024-01-01') => ({ id, name: `회원${id}`, joined_at, created_at: '2024-01-01 00:00:00', enabled: true });
const logs = (member_id, date, workout_type, n = 1, duration_minutes = 60) => Array.from({ length: n }, () => ({ member_id, workout_date: `${date} 22:00:00`, workout_type, duration_minutes }));
const record = (member_id, w, count) => ({ member_id, year: w.year, month: w.month, week_number: w.week_number, count });

const W25 = week(2025, 1, 1, '2024-12-30', '2025-01-05');
const W25B = week(2025, 2, 1, '2025-02-03', '2025-02-09');
const REST = week(2026, 1, 0, '2025-12-29', '2026-01-04', true);
const W26 = week(2026, 1, 1, '2026-01-05', '2026-01-11');
const W26B = week(2026, 2, 1, '2026-02-02', '2026-02-08');
const W26C = week(2026, 3, 1, '2026-03-02', '2026-03-08');
const weeks = [W25, W25B, REST, W26, W26B, W26C];
const build = (over, year = 2026, today = '2027-06-01') => buildReport({ weeks, members: [], workoutRecords: [], workoutLogs: [], ...over }, year, today);

test('종목 이름: 같은 운동은 합치고, 낱말이 일부만 겹치면 합치지 않는다', () => {
  const cases = {
    춤: '댄스', 재활운동: '재활', 자전거: '사이클', '실내 사이클': '사이클', 조깅: '러닝', 트레드밀: '러닝', 러닝머신: '러닝', 마라톤: '러닝', 걷뛰: '러닝', 런이: '러닝',
    천계: '헬스', 천국의계단: '헬스', 홈트: '헬스', 유산소: '헬스', 트레킹: '걷기', 스텝밀: '걷기', 걸음수: '걷기', '걷기(여행 2만보)': '걷기',
    축구: '풋살', 킥복싱: '복싱', 플라잉요가: '요가', 등산: '등산', f45: 'F45', 프리다이빙: '프리다이빙', 스키: '스키', 하이록스: '하이록스',
  };
  for (const [raw, type] of Object.entries(cases)) assert.equal(reportType(raw), type, raw);
  for (const raw of ['75', '', null, '기타', '기타(알수없음)']) assert.equal(reportType(raw), null, String(raw));
});

test('해는 주차의 year: 2024-12-30 은 2025년, 주 마지막 날 밤도 들어가고 휴식주는 빠진다', () => {
  const data = {
    weeks, members: [member('a')],
    workoutRecords: [record('a', W25, 2), record('a', REST, 5), record('a', W26, 1)],
    workoutLogs: [...logs('a', '2024-12-30', '헬스'), ...logs('a', '2025-01-05', '헬스'), ...logs('a', '2025-12-31', '수영'), ...logs('a', '2026-01-05', '요가')],
  };
  assert.deepEqual(reportYears(data), [2026, 2025]);
  const r25 = buildReport(data, 2025, '2027-06-01');
  assert.deepEqual([r25.total, r25.minutes, r25.types.map((t) => [t.type, t.count])], [2, 120, [['헬스', 2]]]);
  const r26 = buildReport(data, 2026, '2027-06-01');
  assert.deepEqual([r26.total, r26.types.map((t) => t.type)], [1, ['요가']]);
});

test('상세 기록이 빠진 달: 전부 없는 달과 일부만 있는 달', () => {
  const r = build({
    members: [member('a'), member('b')],
    workoutRecords: [record('a', W26, 2), record('a', W26B, 3), record('a', W26C, 2), record('b', W26C, 1)],
    workoutLogs: [...logs('a', '2026-01-06', '헬스', 2), ...logs('a', '2026-03-03', '헬스', 1), ...logs('b', '2026-03-03', '75', 2)],
  });
  assert.deepEqual(r.gaps, [{ month: 2, count: 3, missing: 3 }, { month: 3, count: 3, missing: 1 }]); // b 의 남는 기록이 a 의 빈자리를 가리지 않는다
  assert.equal(r.unknownCount, 2);
  assert.deepEqual(r.types.map((t) => t.type), ['헬스']);
  assert.equal(r.people.find((p) => p.id === 'a').missing, 4);
});

test('트렌드는 3명 이상·비중이 늘어난 종목만, 작년 기록이 없으면 null. 꾸준한 종목은 해마다 상위', () => {
  const over = {
    members: ['a', 'b', 'c'].map((id) => member(id)),
    workoutRecords: [record('a', W25, 10), record('a', W26, 10)],
    workoutLogs: [
      ...logs('a', '2025-01-01', '헬스', 9), ...logs('a', '2025-01-01', '댄스'),
      ...logs('a', '2026-01-06', '헬스', 4), ...logs('a', '2026-01-06', '춤'), ...logs('b', '2026-01-06', '댄스', 2), ...logs('c', '2026-01-06', '댄스'),
      ...logs('a', '2026-01-06', '요가', 3), ...logs('b', '2026-01-06', '요가', 3), // 2명뿐
    ],
  };
  const r = build(over);
  assert.deepEqual(r.trends.map((t) => [t.type, t.prevCount, t.count, t.members]), [['댄스', 1, 4, 3]]);
  assert.deepEqual(r.steady.map((t) => [t.type, t.activeMonths]), [['헬스', 2], ['댄스', 2]]);
  const first = build(over, 2025);
  assert.deepEqual([first.trends, first.steady, first.hasPrev], [null, null, false]);
});

test('개인: 동점은 같은 순위, 상위 %, 중간 가입자의 주 평균', () => {
  const r = build({
    members: [member('a'), member('b', '2026-02-04'), member('c'), member('d'), member('early', '2026-03-02')],
    workoutRecords: [record('a', W26, 6), record('b', W26B, 2), record('b', W26C, 2), record('c', W26, 4), record('d', W25, 9), record('early', W26B, 3)],
    workoutLogs: logs('a', '2026-01-06', '헬스', 6),
  });
  assert.deepEqual(r.people.map((p) => [p.id, p.rank, p.percent]), [['a', 1, 25], ['b', 2, 50], ['c', 2, 50], ['early', 4, 100]]); // 올해 0회인 d 는 빠진다
  const by = Object.fromEntries(r.people.map((p) => [p.id, p]));
  assert.deepEqual([by.a.weekCount, by.b.weekCount, by.b.weeklyAverage], [3, 2, 2]);
  assert.equal(by.early.weekCount, 2); // 가입일보다 앞선 기록이 있으면 그 주부터
  assert.deepEqual(by.a.time, { rank: 1, of: 1, percent: 100 });
  assert.equal(by.b.time, null);
});

test('진행 중인 해: 작년은 같은 주차까지만 비교하고, 아직 안 온 주는 평균에서 뺀다', () => {
  const over = { members: [member('a')], workoutRecords: [record('a', W25, 3), record('a', W25B, 4), record('a', W26, 2)] };
  const now = build(over, 2026, '2026-01-07');
  assert.deepEqual([now.inProgress, now.prevTotal, now.weekCount, now.people[0].prevCount], [true, 3, 1, 3]);
  const done = build(over);
  assert.deepEqual([done.inProgress, done.prevTotal, done.weekCount], [false, 7, 3]);
  assert.deepEqual(reportYears({ weeks: [], members: [], workoutRecords: [], workoutLogs: [] }), []);
});

test('끝난 해: 마지막 운동주가 끝난 다음 날부터. 뒤에 휴식주만 남은 것은 기다리지 않고, 12월 끝까지 주차가 없으면 진행 중', () => {
  const work = week(2026, 12, 4, '2026-12-21', '2026-12-27');
  const last = (isRest) => week(2026, 12, 5, '2026-12-28', '2027-01-03', isRest);
  const open = (list, today) => build({ weeks: [W26, ...list] }, 2026, today).inProgress;
  assert.deepEqual(['2026-12-27', '2026-12-28'].map((d) => open([work, last(true)], d)), [true, false]);
  assert.deepEqual(['2026-12-28', '2027-01-03', '2027-01-04'].map((d) => open([work, last(false)], d)), [true, true, false]);
  assert.deepEqual(['2026-12-28', '2027-01-01'].map((d) => open([work], d)), [true, false]);
});

test('분기별 3위까지, 1인당 횟수는 3명·10회 이상, 한 번 평균 시간은 혼자라도 4회 이상 종목만', () => {
  const Q2 = week(2026, 4, 1, '2026-04-06', '2026-04-12');
  const r = build({
    weeks: [W26, Q2],
    workoutLogs: [
      ...['a', 'b', 'c'].flatMap((id) => logs(id, '2026-01-05', '요가', 4, 60)),
      ...['a', 'b', 'c', 'd', 'e'].flatMap((id) => logs(id, '2026-01-05', '수영', 2, 90)),
      ...logs('a', '2026-01-05', '수영', 1, 0), // 시간을 안 적은 기록은 평균 시간에서 뺀다
      ...logs('a', '2026-01-05', '스키', 20, 300), // 1명
      ...['a', 'b', 'c'].flatMap((id) => logs(id, '2026-04-06', '등산', 3, 200)), // 9회
      ...logs('a', '2026-04-06', '댄스', 3, 400), // 3회
    ],
  });
  const names = (list) => list.map((t) => t.type);
  assert.deepEqual(r.quarterTypes.map(names), [['스키', '요가', '수영'], ['등산', '댄스'], [], []]);
  assert.deepEqual(r.devoted.map((t) => [t.type, t.average]), [['요가', 4], ['수영', 2.2]]);
  assert.deepEqual(r.longest.map((t) => [t.type, t.average]), [['스키', 300], ['등산', 200], ['수영', 90], ['요가', 60]]);
});
