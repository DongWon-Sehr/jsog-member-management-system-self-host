import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRecap, recapSeasonYear } from '../src/composables/recap.js';
import { buildReport } from '../src/composables/report.js';

const week = (year, month, start_date, end_date) => ({ year, month, week_number: 1, start_date, end_date, is_rest_week: false });
const P1 = week(2025, 1, '2025-01-06', '2025-01-12');
const P2 = week(2025, 2, '2025-02-03', '2025-02-09');
const W1 = week(2026, 1, '2026-01-05', '2026-01-11');
const W2 = week(2026, 2, '2026-02-02', '2026-02-08');
const members = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: `회원${id}`, joined_at: '2025-01-01' }));
// rows = [회원, 주차, 횟수, 상세 기록 수(없으면 횟수만큼)]
const recap = (id, rows, today = '2027-06-01') => {
  const report = buildReport({
    weeks: [P1, P2, W1, W2],
    members,
    workoutRecords: rows.map(([member_id, w, count]) => ({ member_id, year: w.year, month: w.month, week_number: w.week_number, count })),
    workoutLogs: rows.flatMap(([member_id, w, count, logs = count]) => Array.from({ length: logs }, () => ({ member_id, workout_date: `${w.start_date} 20:00:00`, workout_type: '헬스', duration_minutes: 60 }))),
  }, 2026, today);
  const cards = buildRecap(report, report.people.find((p) => p.id === id));
  return { keys: cards.map((c) => c.key), ...Object.fromEntries(cards.map((c) => [c.key, c])) };
};
const others = [['a', W1, 9], ['b', W1, 8], ['c', W1, 7]];
const WITHOUT_RANK = ['cover', 'count', 'time', 'favorite', 'month', 'club', 'summary'];

test('대시보드에 띄우는 기간: 12/31 이 든 주의 월요일 ~ 1/31', () => {
  const cases = {
    '2026-12-27': null, '2026-12-28': 2026, '2026-12-31': 2026, '2027-01-01': 2026, '2027-01-31': 2026, '2027-02-01': null,
    '2028-12-24': null, '2028-12-25': 2028, '2029-12-30': null, '2029-12-31': 2029, '2026-07-31': null,
  };
  for (const [today, year] of Object.entries(cases)) assert.equal(recapSeasonYear(today), year, today);
});

test('상위 절반(50% 포함): 카드 순서와 값', () => {
  const r = recap('b', [...others, ['d', W1, 1]]);
  assert.deepEqual(r.keys, ['cover', 'count', 'time', 'favorite', 'month', 'rank', 'club', 'summary']);
  assert.deepEqual([r.cover.name, r.count.count, r.count.weeklyAverage, r.time.minutes], ['회원b', 8, 4, 480]);
  assert.deepEqual([r.favorite.type, r.favorite.count, r.favorite.missing], ['헬스', 8, 0]);
  assert.deepEqual(r.rank, { key: 'rank', rank: 2, of: 4, percent: 50 });
  assert.deepEqual([r.club.total, r.club.topType, r.club.trend, r.club.partial], [25, '헬스', null, false]);
});

test('하위 절반: 전해보다 늘었으면 그만큼, 아니거나 전해 기록이 없으면 뺀다', () => {
  assert.equal(recap('d', [...others, ['d', W1, 5], ['d', P1, 2]]).growth.gain, 3);
  for (const prev of [[['d', P1, 5]], [['d', P1, 6]], []]) assert.deepEqual(recap('d', [...others, ['d', W1, 5], ...prev]).keys, WITHOUT_RANK);
});

test('진행 중인 해: 전해 같은 주차까지만 비교한다', () => {
  const rows = [...others, ['d', W1, 3], ['d', P1, 2], ['d', P2, 9]];
  assert.equal(recap('d', rows, '2026-01-07').growth.gain, 1);
  assert.equal(recap('d', rows).growth, undefined); // 끝난 해면 전해 전체(11회)와 비교
});

test('회원 연결이 없거나 그 해 기록이 없으면 모임 카드만', () => {
  for (const id of [undefined, 'd']) {
    const r = recap(id, [...others, ['d', P1, 3]]);
    assert.deepEqual([r.keys, r.cover.name], [['cover', 'club', 'summary'], null]);
  }
});

test('상세 기록이 없으면 시간·종목 카드를 빼고, 일부만 없으면 빠진 횟수를 알린다', () => {
  const none = recap('a', [['a', W1, 4, 0], ['b', W1, 1, 0]]);
  assert.deepEqual(none.keys, ['cover', 'count', 'month', 'rank', 'club', 'summary']);
  assert.deepEqual([none.club.topType, none.club.partial], [null, true]);
  const some = recap('a', [['a', W1, 4, 3]]);
  assert.deepEqual([some.time.missing, some.time.minutes, some.favorite.missing], [1, 180, 1]);
});

test('가장 많이 한 달이 여럿이면 모두', () => {
  const { month } = recap('a', [['a', W1, 4], ['a', W2, 4]]);
  assert.deepEqual([month.months, month.count], [[1, 2], 4]);
});
