import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRecap, findPrizes, findWins, median, recapSeasonYear } from '../src/composables/recap.js';
import { wrapText } from '../src/composables/recapImage.js';
import { buildReport } from '../src/composables/report.js';

const week = (year, month, start_date, end_date) => ({ year, month, week_number: 1, start_date, end_date, is_rest_week: false });
const P1 = week(2025, 1, '2025-01-06', '2025-01-12');
const P2 = week(2025, 2, '2025-02-03', '2025-02-09');
const W1 = week(2026, 1, '2026-01-05', '2026-01-11');
const W2 = week(2026, 2, '2026-02-02', '2026-02-08');
const W3 = week(2026, 3, '2026-03-02', '2026-03-08');
const W10 = week(2026, 10, '2026-10-05', '2026-10-11');
const WEEKS = [P1, P2, W1, W2];
const member = (id, joined_at = '2025-01-01') => ({ id, name: `회원${id}`, joined_at });
const record = (member_id, w, count) => ({ member_id, year: w.year, month: w.month, week_number: w.week_number, count });
const NONE = { quarters: [], months: [] };
// rows = [회원, 주차, 횟수, 상세 기록 수(없으면 횟수만큼)]
const recap = (id, rows, { today = '2027-06-01', weeks = WEEKS, joined = {}, wins = NONE, prizes = [] } = {}) => {
  const report = buildReport({
    weeks,
    members: [...new Set(['a', 'b', 'c', 'd', ...rows.map((r) => r[0])])].map((m) => member(m, joined[m])),
    workoutRecords: rows.map(([m, w, count]) => record(m, w, count)),
    workoutLogs: rows.flatMap(([member_id, w, count, logs = count]) => Array.from({ length: logs }, () => ({ member_id, workout_date: `${w.start_date} 20:00:00`, workout_type: '헬스', duration_minutes: 60 }))),
  }, 2026, today);
  const cards = buildRecap(report, report.people.find((p) => p.id === id), { wins, prizes, today });
  return { keys: cards.map((x) => x.key), ...Object.fromEntries(cards.map((x) => [x.key, x])) };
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
  assert.deepEqual(r.keys, ['cover', 'count', 'time', 'favorite', 'month', 'rank', 'timeRank', 'club', 'summary']);
  assert.deepEqual([r.cover.name, r.count.count, r.count.weeklyAverage, r.time.minutes], ['회원b', 8, 4, 480]);
  assert.deepEqual([r.favorite.type, r.favorite.count, r.favorite.missing, r.favorite.others], ['헬스', 8, 0, []]);
  assert.deepEqual(r.rank, { key: 'rank', rank: 2, of: 4, percent: 50 });
  assert.deepEqual(r.timeRank, { key: 'timeRank', rank: 2, of: 4, percent: 50, missing: 0 });
  assert.deepEqual([r.club.total, r.club.topType, r.club.trend, r.club.partial], [25, '헬스', null, false]);
});

test('하위 절반: 전해보다 늘었으면 그만큼, 아니거나 전해 기록이 없으면 뺀다', () => {
  assert.equal(recap('d', [...others, ['d', W1, 5], ['d', P1, 2]]).growth.gain, 3);
  for (const prev of [[['d', P1, 5]], [['d', P1, 6]], []]) assert.deepEqual(recap('d', [...others, ['d', W1, 5], ...prev]).keys, WITHOUT_RANK);
});

test('시간 순위: 횟수 순위와 따로, 상위 절반만. 시간 기록이 없으면 뺀다', () => {
  const cut = [['a', W1, 9, 1], ['b', W1, 8, 2], ['c', W1, 7, 0], ['d', W1, 5, 4], ['e', W1, 1]];
  assert.deepEqual(recap('d', cut).keys, ['cover', 'count', 'time', 'favorite', 'month', 'timeRank', 'club', 'summary']);
  assert.deepEqual(recap('d', cut).timeRank, { key: 'timeRank', rank: 1, of: 4, percent: 25, missing: 1 });
  assert.deepEqual(recap('d', [...cut, ['d', P1, 2]]).keys.slice(5, 7), ['growth', 'timeRank']);
  for (const id of ['a', 'c']) { // a = 시간은 하위 절반, c = 시간 기록 없음
    const { rank, timeRank } = recap(id, [...cut, ['f', W1, 1]]);
    assert.deepEqual([!!rank, timeRank], [true, undefined], id);
  }
});

test('진행 중인 해: 전해 같은 주차까지만 비교한다', () => {
  const rows = [...others, ['d', W1, 3], ['d', P1, 2], ['d', P2, 9]];
  assert.equal(recap('d', rows, { today: '2026-01-07' }).growth.gain, 1);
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

test('중간값: 홀수·짝수', () => {
  assert.deepEqual([median([9, 1, 5]), median([10, 1, 5, 4])], [5, 4.5]);
});

test('칭찬 단계: 상위 30%·70% 경계, 비교값은 모두에게', () => {
  const ten = Array.from({ length: 10 }, (_, i) => [`m${i}`, W1, 20 - i]);
  const at = (rank) => recap(`m${rank - 1}`, ten).count;
  assert.deepEqual([1, 3, 4, 7].map((r) => [at(r).compare.percent, at(r).tier]), [[null, 'top'], [30, 'top'], [40, 'middle'], [70, 'middle']]);
  assert.deepEqual([at(8).tier, at(10).compare], ['rest', { percent: null, median: 15.5 }]);
  assert.equal(recap('a', others).count.tier, 'top'); // 3명 중 1위는 34% 여도 1등
});

test('2명 이하면 상위 %·중간값·단계가 없다', () => {
  for (const rows of [[['a', W1, 2]], [['a', W1, 2], ['b', W1, 5]]]) {
    const r = recap('a', rows);
    assert.deepEqual([r.count.compare, r.count.tier, r.time.compare], [null, 'few', null]);
  }
});

test('하위권 문구의 해: 다음 해가 지나지 않았으면 그 해, 지났으면 앞으로는', () => {
  const text = (today) => recap('d', [...others, ['d', W1, 1]], { today }).count.praise[1];
  assert.match(text('2026-12-28'), /2027년엔/);
  assert.match(text('2027-01-15'), /2027년엔/);
  assert.match(text('2028-01-01'), /앞으로는/);
});

test('하위권이라도 주 3.0회면 습관을 만들자고 하지 않는다', () => {
  const weeks = Array.from({ length: 10 }, (_, i) => ({ ...W1, week_number: i + 1, start_date: `2026-01-${10 + i}`, end_date: `2026-01-${10 + i}` }));
  const title = (n) => recap('d', [['a', weeks[0], 60], ['b', weeks[0], 50], ['c', weeks[0], 40], ['d', weeks[0], n]], { weeks }).count;
  assert.deepEqual([title(30).weeklyAverage, title(30).praise[0]], [3, '벌써 습관이 됐네요!']);
  assert.deepEqual([title(29).weeklyAverage, title(29).praise[0]], [2.9, '한 번 한 번 애쓴 거 알아요']);
  assert.equal(title(30).compare.percent, null);
});

test('중간 합류: 2월 이후 합류한 하위권에게만 합류한 달을 알린다', () => {
  const weeks = [...WEEKS, W10];
  const rows = (n) => [['a', W1, 9], ['b', W1, 8], ['c', W1, 7], ['d', W10, n]];
  const late = (n, joined) => recap('d', rows(n), { weeks, joined: { d: joined } });
  const oct = late(3, '2026-10-05');
  assert.deepEqual([oct.count.joinedMonth, oct.time.joinedMonth, oct.count.praise[0]], [10, 10, '벌써 습관이 됐네요!']);
  assert.deepEqual([late(2, '2026-10-05').count.joinedMonth, late(2, '2026-10-05').count.praise[0]], [10, '함께해서 반가웠어요']);
  assert.deepEqual([late(2, '2025-01-01').count.joinedMonth, late(2, '2025-01-01').count.praise[0]], [null, '한 번 한 번 애쓴 거 알아요']);
  // 1월에 늦게 들어온 사람
  const JAN = { ...W1, week_number: 2, start_date: '2026-01-12', end_date: '2026-01-18' };
  const jan = recap('d', [...others, ['d', JAN, 1]], { weeks: [...weeks, JAN], joined: { d: '2026-01-12' } });
  assert.deepEqual([jan.count.tier, jan.count.joinedMonth], ['rest', null]);
  // 중간 단계
  const middle = recap('d', [['a', W1, 9], ['b', W1, 5], ['c', W1, 1], ['d', W10, 6]], { weeks, joined: { d: '2026-10-05' } });
  assert.deepEqual([middle.count.tier, middle.count.joinedMonth], ['middle', null]);
});

test('횟수 1등: 끝난 기간만, 동점은 모두, 휴식주는 뺀다', () => {
  const REST = { ...week(2026, 3, '2026-03-09', '2026-03-15'), week_number: 2, is_rest_week: true };
  const data = { weeks: [W1, W2, W3, REST], workoutRecords: [record('a', W1, 5), record('b', W1, 3), record('a', W2, 1), record('b', W2, 3), record('c', W3, 4), record('c', REST, 9)] };
  const wins = (id, today) => findWins(data, 2026, id, today);
  assert.deepEqual(wins('a', '2026-03-09'), { quarters: [1], months: [1] });
  assert.deepEqual(wins('b', '2026-03-09'), { quarters: [1], months: [2] }); // 6회 동점
  assert.deepEqual(wins('c', '2026-03-09'), { quarters: [], months: [3] });
  assert.deepEqual(wins('a', '2026-03-08'), { quarters: [], months: [1] }); // 마지막 날은 아직 안 끝남
  assert.deepEqual(findWins({ ...data, weeks: [W1, W2] }, 2026, 'a', '2026-02-20').quarters, []); // 3월 주차를 아직 안 만듦
  assert.deepEqual(wins('d', '2026-06-01'), NONE);
});

test('상품: 설명에서 분기·구매상품을 읽는다', () => {
  const reward = (description, amount, over) => ({ member_id: 'a', reward_date: '2026-05-01', description, amount, ...over });
  const read = (...rewards) => findPrizes(rewards, 2026, 'a');
  assert.deepEqual(read(reward('2026-Q1 우수 활동자 / 구매상품: 러닝화 (가나 1 블랙), 양말', 165056)), [{ quarter: 1, product: '러닝화 (가나 1 블랙), 양말', choosing: false, amount: 165056 }]);
  assert.deepEqual(read(reward('2026-Q2 우수 활동자 추천 (인증 60회, 성공률 100%)', 0), reward('2026-Q1 우수 활동자', undefined)), [{ quarter: 1, product: null, choosing: false, amount: null }, { quarter: 2, product: null, choosing: false, amount: null }]);
  assert.deepEqual(read(reward('2026-Q4 우수 활동자 / 구매상품:  미정 ', 5000)), [{ quarter: 4, product: null, choosing: true, amount: 5000 }]);
  assert.deepEqual(read(reward('2026-Q4 우수 활동자 / 구매상품: 매트', 100, { reward_date: '2027-01-20' })).map((p) => p.quarter), [4]);
  assert.equal(read(reward('2026-Q1 가 / 구매상품: 나', 1), reward('2026-Q1 가 / 구매상품: 다', 2)).length, 2);
  assert.deepEqual(read(reward('이벤트 상품', 100), reward('2025-Q4 우수 활동자', 100), reward('2026-Q1 우수 활동자', 100, { member_id: 'b' })), []);
});

test('1등 카드와 상품 카드는 따로: 1등이 아닌 분기의 상품만 럭키', () => {
  const prize = (quarter) => ({ quarter, product: null, amount: 100 });
  const cards = (quarters, prizes) => recap('b', others, { wins: { quarters, months: [] }, prizes: prizes.map(prize) });
  assert.deepEqual(cards([1], []).keys.slice(5, 7), ['quarterWins', 'club']);
  assert.deepEqual(cards([], [3]).keys.slice(5, 7), ['prizes', 'club']);
  assert.deepEqual(cards([1, 2], [1]).keys.slice(5, 7), ['quarterWins', 'prizes']);
  assert.deepEqual(cards([1, 2], [1, 3]).prizes.prizes.map((p) => p.lucky), [false, true]);
  assert.deepEqual(recap('b', others, { wins: { quarters: [1], months: [2] }, prizes: [prize(1)] }).keys.slice(5, 8), ['monthWins', 'quarterWins', 'prizes']);
});

test('최애 운동 아래에는 다른 운동을 많이 한 순으로 4개까지, 알 수 없는 종류는 뺀다', () => {
  const types = ['헬스', '헬스', '헬스', '헬스', '요가', '요가', '요가', '수영', '수영', '러닝', '댄스', '풋살', '기타'];
  const report = buildReport({
    weeks: WEEKS, members: [member('a')], workoutRecords: [record('a', W1, types.length)],
    workoutLogs: types.map((workout_type, i) => ({ member_id: 'a', workout_date: '2026-01-05 20:00:00', workout_type, duration_minutes: 60 - i })),
  }, 2026, '2027-06-01');
  const { type, others } = buildRecap(report, report.people[0], { wins: NONE, prizes: [] }).find((c) => c.key === 'favorite');
  assert.deepEqual([type, others.map((t) => `${t.type}${t.count}`)], ['헬스', ['요가3', '수영2', '러닝1', '댄스1']]);
});

test('요약 이미지 줄바꿈: 띄어쓰기에서 끊고, 한 줄보다 긴 낱말만 글자에서 자른다', () => {
  const wrap = (text) => wrapText(text, 5, (t) => t.length);
  assert.deepEqual(wrap('러닝화 양말'), ['러닝화', '양말']);
  assert.deepEqual(wrap('가 나 다라'), ['가 나', '다라']);
  assert.deepEqual(wrap('아주긴이름의신발 끈'), ['아주긴이름', '의신발 끈']);
});
