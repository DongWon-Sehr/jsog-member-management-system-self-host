// 연간 리포트(/reports) 집계. Vue 없이 순수 함수로 둔다(test/report.test.js). 저장된 데이터는 바꾸지 않는다.
//
// - 해는 달력이 아니라 주차의 year 다(2025년 첫 주는 2024-12-30 시작). 휴식주는 뺀다. 랭킹과 같은 기준.
// - 횟수는 workout_records.count, 종목·시간은 workout_logs. 상세 기록 없이 횟수만 있는 달이 있어(예: 이전하며 빠진 달) 둘을 섞지 않고 빠진 달을 따로 알린다.
import { UNKNOWN_TYPE, WORKOUT_TYPES } from './kakaoChat.js';
import { isWorkoutWeek, todayIso } from './weekUtils.js';

export const TREND_MIN_MEMBERS = 3;
/** 1인당 횟수 순위에 넣는 종목의 최소 횟수(참여 회원은 TREND_MIN_MEMBERS 이상). */
export const DEVOTED_MIN_COUNT = 10;
/** 한 번 평균 시간 순위에 넣는 종목의 최소 횟수(혼자 한 종목도 넣는다). */
export const LONGEST_MIN_COUNT = 4;
export const STEADY_TOP = 5;

const compact = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, '');
const dayOf = (v) => String(v ?? '').split(' ')[0].split('T')[0];

// 대화 분류용 낱말 표를 "정확히 같은 말" 로만 쓴다. 분류용으로 묶었을 뿐 다른 운동인 말은 뺀다
const NOT_ALIAS = new Set(['주짓수', '검도', '사브르', '펜싱', '스키', '번지']);
const ALIASES = new Map(Object.entries({
  재활운동: '재활', 실내사이클: '사이클', 러닝머신: '러닝', 런이: '러닝', 걸음수: '걷기', '걷기(여행2만보)': '걷기', 킥복싱: '복싱', 플라잉요가: '요가',
}));
// 여러 종목에 겹치는 말(등산)은 먼저 나온 종목이 이긴다
for (const [type, words] of WORKOUT_TYPES) for (const w of [type, ...words].map(compact)) if (!NOT_ALIAS.has(w) && !ALIASES.has(w)) ALIASES.set(w, type);

/** 저장된 운동 종류 → 리포트용 종목. 비었거나 '기타'·숫자뿐이면 null(알 수 없음). */
export function reportType(raw) {
  const key = compact(raw);
  if (/^[\d.,]*$/.test(key) || key === '기타' || key === UNKNOWN_TYPE) return null;
  return ALIASES.get(key) ?? String(raw).trim();
}

export const sumOf = (list, key) => list.reduce((sum, x) => sum + x[key], 0);
const uniq = (list, key) => new Set(list.map((x) => x[key])).size;
export const groupBy = (list, keyOf) => {
  const groups = new Map();
  for (const x of list) {
    const key = keyOf(x);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  return groups;
};
/** 같은 값은 같은 순위(1, 2, 2, 4). */
const rankBy = (list, key) => {
  const sorted = [...list].sort((a, b) => b[key] - a[key]);
  return sorted.map((x) => ({ ...x, rank: sorted.findIndex((y) => y[key] === x[key]) + 1 }));
};

const labelOf = (x) => `${Number(x.year)}-${Number(x.month)}-${Number(x.week_number)}`;
const positionOf = (week) => Number(week.month) * 100 + Number(week.week_number);

/** 기록에 주차를 붙인다. counts = 횟수, details = 상세 기록. */
export function joinWeeks({ weeks, workoutRecords, workoutLogs }) {
  const active = weeks.filter(isWorkoutWeek);
  const byLabel = new Map(active.map((w) => [labelOf(w), w]));
  const counts = workoutRecords
    .map((r) => ({ memberId: r.member_id, week: byLabel.get(labelOf(r)), count: Number(r.count) || 0 }))
    .filter((r) => r.week && r.count > 0);
  const details = workoutLogs
    .map((l) => {
      const day = dayOf(l.workout_date);
      return { memberId: l.member_id, week: active.find((w) => day >= dayOf(w.start_date) && day <= dayOf(w.end_date)), type: reportType(l.workout_type), minutes: Number(l.duration_minutes) || 0 };
    })
    .filter((l) => l.week);
  return { active, counts, details };
}

const inYear = (year) => (x) => Number(x.week.year) === year;
const yearsOf = (counts) => [...new Set(counts.map((c) => Number(c.week.year)))].sort((a, b) => b - a);

/** 인증이 있는 해, 최근부터. */
export const reportYears = (data) => yearsOf(joinWeeks(data).counts);

/** 종목별 횟수·참여 회원·비중(종목을 아는 기록 중), 많은 순. */
function rankTypes(details) {
  const known = details.filter((l) => l.type);
  return rankBy([...groupBy(known, (l) => l.type)].map(([type, list]) => ({
    type, count: list.length, members: uniq(list, 'memberId'), minutes: sumOf(list, 'minutes'), timed: list.filter((l) => l.minutes > 0).length, share: list.length / known.length,
  })), 'count');
}

/** 횟수보다 상세 기록이 적은 달: [{ month, count, missing }]. */
function findGaps(counts, details) {
  const keyOf = (x) => `${x.memberId}|${x.week.start_date}`;
  const logged = groupBy(details, keyOf);
  const rows = counts.map((c) => ({ ...c, month: Number(c.week.month), missing: Math.max(0, c.count - (logged.get(keyOf(c))?.length ?? 0)) }));
  return [...groupBy(rows, (r) => r.month)]
    .map(([month, list]) => ({ month, count: sumOf(list, 'count'), missing: sumOf(list, 'missing') }))
    .filter((g) => g.missing > 0)
    .sort((a, b) => a.month - b.month);
}

const monthly = (counts) => Array.from({ length: 12 }, (_, i) => sumOf(counts.filter((c) => Number(c.week.month) === i + 1), 'count'));

/** data = useStore 의 { weeks, workoutRecords, workoutLogs, members }, today = 'YYYY-MM-DD'. */
export function buildReport(data, year, today = todayIso()) {
  const { active, counts: allCounts, details: allDetails } = joinWeeks(data);
  const counts = allCounts.filter(inYear(year));
  const details = allDetails.filter(inYear(year));
  const startedWeeks = active.filter((w) => Number(w.year) === year && dayOf(w.start_date) <= today);

  // 진행 중인 해는 작년도 같은 주차까지만 잘라 비교한다
  // 마지막 운동주가 끝나면 끝난 해다(뒤에 휴식주만 남아도). 12월 끝까지 주차가 없으면 아직 만드는 중으로 본다
  const lastDayOf = (weeks) => weeks.filter((w) => Number(w.year) === year).map((w) => dayOf(w.end_date)).sort().at(-1) ?? '';
  const inProgress = today <= lastDayOf(active) || (Number(today.slice(0, 4)) <= year && lastDayOf(data.weeks) < `${year}-12-28`);
  const cut = inProgress ? Math.max(0, ...startedWeeks.map(positionOf)) : Infinity;
  const comparable = (x) => inYear(year - 1)(x) && positionOf(x.week) <= cut;
  const prevYearCounts = allCounts.filter(inYear(year - 1));
  const prevCounts = prevYearCounts.filter(comparable);
  const prevTypes = rankTypes(allDetails.filter(comparable));

  const types = rankTypes(details);
  const trends = prevTypes.length === 0 ? null : types
    .filter((t) => t.members >= TREND_MIN_MEMBERS)
    .map((t) => {
      const prev = prevTypes.find((p) => p.type === t.type);
      return { ...t, prevCount: prev?.count ?? 0, prevShare: prev?.share ?? 0, gain: t.share - (prev?.share ?? 0) };
    })
    .filter((t) => t.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 5);

  const topAverage = (list, averageOf) => list
    .map((t) => ({ ...t, average: averageOf(t) }))
    .sort((a, b) => b.average - a.average)
    .slice(0, 5);

  const steadyYears = yearsOf(allCounts).filter((y) => y <= year && allDetails.some((l) => l.type && inYear(y)(l)));
  const topByYear = steadyYears.map((y) => new Set(rankTypes(allDetails.filter(inYear(y))).filter((t) => t.rank <= STEADY_TOP).map((t) => t.type)));
  const steadyDetails = allDetails.filter((l) => steadyYears.includes(Number(l.week.year)));
  const monthsOf = (list) => new Set(list.map((l) => `${l.week.year}-${l.week.month}`)).size;
  const steady = steadyYears.length < 2 ? null : [...topByYear[0]]
    .filter((type) => topByYear.every((top) => top.has(type)))
    .map((type) => {
      const list = steadyDetails.filter((l) => l.type === type);
      return { type, count: list.length, activeMonths: monthsOf(list) };
    })
    .sort((a, b) => b.activeMonths - a.activeMonths || b.count - a.count);

  return {
    year,
    inProgress,
    hasPrev: prevYearCounts.length > 0,
    total: sumOf(counts, 'count'),
    prevTotal: sumOf(prevCounts, 'count'),
    minutes: sumOf(details, 'minutes'),
    participants: uniq(counts, 'memberId'),
    weekCount: startedWeeks.length,
    monthly: monthly(counts),
    prevMonthly: monthly(prevYearCounts),
    gaps: findGaps(counts, details),
    types,
    quarterTypes: [1, 2, 3, 4].map((q) => rankTypes(details.filter((l) => Math.ceil(Number(l.week.month) / 3) === q)).filter((t) => t.rank <= 3)),
    devoted: topAverage(types.filter((t) => t.members >= TREND_MIN_MEMBERS && t.count >= DEVOTED_MIN_COUNT), (t) => t.count / t.members),
    longest: topAverage(types.filter((t) => t.timed >= LONGEST_MIN_COUNT), (t) => t.minutes / t.timed),
    unknownCount: details.filter((l) => !l.type).length,
    trends,
    steady,
    steadyYears: [...steadyYears].reverse(),
    steadyMonths: monthsOf(steadyDetails),
    people: buildPeople(data.members, { counts, details, prevCounts, startedWeeks }),
  };
}

/** 그 해 1회 이상 인증한 회원(지금은 비활성인 회원 포함)의 개인 리포트. */
function buildPeople(members, { counts, details, prevCounts, startedWeeks }) {
  const people = members
    .map((m) => {
      const mine = (list) => list.filter((x) => x.memberId === m.id);
      const myCounts = mine(counts);
      const myDetails = mine(details);
      // 가입일보다 앞선 기록이 있으면 그 주부터 센다(분모가 작아져 평균이 부풀지 않게)
      const from = [dayOf(m.joined_at || m.created_at), ...myCounts.map((c) => dayOf(c.week.start_date))].sort()[0];
      const count = sumOf(myCounts, 'count');
      const myWeeks = startedWeeks.filter((w) => dayOf(w.end_date) >= from);
      const weekCount = Math.max(1, myWeeks.length);
      const [favorite = null, ...otherTypes] = rankTypes(myDetails).sort((a, b) => b.count - a.count || b.minutes - a.minutes);
      return {
        id: m.id,
        name: m.name,
        count,
        minutes: sumOf(myDetails, 'minutes'),
        weekCount,
        // 해 중간에 들어왔으면 처음 센 주의 달, 처음부터 있었으면 null
        joinedMonth: myWeeks.length < startedWeeks.length ? Math.min(...myWeeks.map((w) => Number(w.month))) : null,
        weeklyAverage: count / weekCount,
        favorite,
        otherTypes,
        prevCount: sumOf(mine(prevCounts), 'count'),
        missing: sumOf(findGaps(myCounts, myDetails), 'missing'),
        monthly: monthly(myCounts),
      };
    })
    .filter((p) => p.count > 0);
  const percent = (rank, of) => Math.ceil((rank / of) * 100);
  const byTime = rankBy(people.filter((p) => p.minutes > 0), 'minutes');
  return rankBy(people, 'count').map((p) => {
    const time = byTime.find((t) => t.id === p.id);
    return { ...p, percent: percent(p.rank, people.length), time: time ? { rank: time.rank, of: byTime.length, percent: percent(time.rank, byTime.length) } : null };
  });
}
