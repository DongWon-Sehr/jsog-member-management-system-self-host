// 돌아보기(YearRecap) 규칙. 순수 함수만 둔다(test/recap.test.js).
import { groupBy, joinWeeks, sumOf } from './report.js';
import { todayIso } from './weekUtils.js';

/** 이보다 적은 인원에서는 상위 %·중간값이 우스워진다(혼자 100%, 둘 중 하나). */
const MIN_COMPARE = 3;
/** 모임의 목표: 주 3회. */
const WEEKLY_GOAL = 3;
/** 최애 운동 아래에 보여 줄 다른 운동 수. */
const OTHER_TYPES = 4;
/** WHO 성인 권장: 중강도 신체 활동 주 150분. */
export const WHO_WEEKLY_MINUTES = 150;

/** 대시보드에 돌아보기를 띄우는 기간의 해: 12/31 이 든 주의 월요일 ~ 1/31. 12월엔 그해, 1월엔 지난해, 기간 밖이면 null. today = 'YYYY-MM-DD'. */
export function recapSeasonYear(today) {
  const [year, month, day] = today.split('-').map(Number);
  if (month === 1) return year - 1;
  const lastMonday = 31 - ((new Date(Date.UTC(year, 11, 31)).getUTCDay() + 6) % 7);
  return month === 12 && day >= lastMonday ? year : null;
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 그 해 회원이 횟수 1등을 한 분기·월. 대시보드 랭킹처럼 휴식주를 뺀 횟수 합계로 보고, 끝난 기간만, 동점은 모두 1등. */
export function findWins({ weeks, workoutRecords }, year, memberId, today = todayIso()) {
  const { active, counts } = joinWeeks({ weeks, workoutRecords, workoutLogs: [] });
  const isFirst = (monthsOfPeriod) => {
    const inPeriod = (w) => Number(w.year) === year && monthsOfPeriod.includes(Number(w.month));
    // 마지막 달 주차가 아직 없으면 계획 중인 분기다
    if (!weeks.some((w) => Number(w.year) === year && Number(w.month) === monthsOfPeriod.at(-1))) return false;
    if (active.some((w) => inPeriod(w) && String(w.end_date).slice(0, 10) >= today)) return false;
    const totals = new Map([...groupBy(counts.filter((c) => inPeriod(c.week)), (c) => c.memberId)].map(([id, list]) => [id, sumOf(list, 'count')]));
    return totals.has(memberId) && totals.get(memberId) === Math.max(...totals.values());
  };
  return {
    quarters: [1, 2, 3, 4].filter((q) => isFirst([q * 3 - 2, q * 3 - 1, q * 3])),
    months: Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => isFirst([m])),
  };
}

/**
 * 회원이 받은 분기 상품: [{ quarter, product, choosing, amount }]. choosing = 구매상품이 아직 '미정'. 설명이 '2026-Q1 … 구매상품: …' 인 리워드만. 해는 지급일이 아니라 설명의 분기로 본다(4분기 상품은 다음 해 1월에 준다).
 * 상품은 한 사람이 한 해에 한 번만 받아 다음 순위로 넘어가므로 횟수 1등(findWins)과 다를 수 있다. 그래서 카드도 따로 둔다.
 */
export function findPrizes(rewards, year, memberId) {
  return rewards
    .filter((r) => r.member_id === memberId)
    .flatMap((r) => {
      const text = String(r.description ?? '').trim();
      const [, rewardYear, quarter] = text.match(/^(\d{4})-Q([1-4])(?!\d)/) ?? [];
      if (Number(rewardYear) !== year) return [];
      const product = text.match(/구매상품\s*:\s*([\s\S]+)/)?.[1] ?? null;
      const choosing = product === '미정';
      return [{ quarter: Number(quarter), product: choosing ? null : product, choosing, amount: Number(r.amount) || null }];
    })
    .sort((a, b) => a.quarter - b.quarter);
}

/** 인증 횟수 카드의 칭찬 [제목, 글]. next = '2027년엔' | '앞으로는'. */
const PRAISE = {
  top: () => ['와, 진짜 대단해요!', '이렇게까지 해내는 사람 정말 드물어요. 오늘은 마음껏 자랑해도 돼요.'],
  middle: () => ['너무 수고 많았어요', '평균만큼 하는 것도 얼마나 어려운데요. 바쁜 날에도 챙겨 낸 거 다 알아요.'],
  steady: () => ['벌써 습관이 됐네요!', '일주일에 3번, 말처럼 쉽지 않은데 잘 지키고 있어요. 이대로 쭉 가요.'],
  newcomer: (next) => ['함께해서 반가웠어요', `짧은 시간에도 이만큼 쌓았네요. ${next} 더 오래 같이 운동해요.`],
  rest: (next) => ['한 번 한 번 애쓴 거 알아요', `운동하러 나서는 게 제일 어렵잖아요. ${next} 운동을 습관으로 만들어 봐요.`],
  few: () => ['하나하나 다 소중한 기록이에요', '다음에도 같이 운동해요.'],
};
const tierOf = ({ rank, percent }, of) => {
  if (of < MIN_COMPARE) return 'few';
  if (rank === 1 || percent <= 30) return 'top';
  return percent <= 70 ? 'middle' : 'rest';
};

/** 보여 줄 카드와 값. 값이 없는 카드는 넣지 않는다. report = buildReport 결과, person = report.people 중 내 회원(연결 안 됨·그 해 기록 없음이면 모임 카드만), wins = findWins, prizes = findPrizes 결과. */
export function buildRecap(report, person, { wins, prizes, today = todayIso() } = {}) {
  const club = {
    key: 'club',
    total: report.total,
    participants: report.participants,
    minutes: report.minutes,
    topType: report.types.filter((t) => t.rank === 1).map((t) => t.type).join('·') || null,
    trend: report.trends?.[0] ?? null,
    partial: report.gaps.length > 0,
  };
  if (!person) return [{ key: 'cover', name: null }, club, { key: 'summary' }];

  const of = report.people.length;
  const timed = report.people.filter((p) => p.minutes > 0);
  const next = report.year + 1 >= Number(today.slice(0, 4)) ? `${report.year + 1}년엔` : '앞으로는';
  const tier = tierOf(person, of);
  // 해 중간에 들어와 연간 순위가 낮은 사람에게는 합류한 달을 알려 준다. 1월에 한두 주 늦은 것은 뺀다
  const joinedMonthFor = (t) => (t === 'rest' && person.joinedMonth >= 2 ? person.joinedMonth : null);
  // 화면에 3.0 으로 보이면 3회로 친다
  const steady = Number(person.weeklyAverage.toFixed(1)) >= WEEKLY_GOAL;
  const praise = tier !== 'rest' ? tier : steady ? 'steady' : joinedMonthFor(tier) ? 'newcomer' : 'rest';
  // 꼴찌에게 '상위 100%' 는 보이지 않는다
  // 1등은 상위 % 를 보이지 않는다(19명 중 1등이 상위 6% 라 오히려 덜해 보인다)
  const compare = (list, key, { rank, percent }) => (list.length < MIN_COMPARE ? null : { percent: rank > 1 && percent < 100 ? percent : null, median: median(list.map((p) => p[key])) });
  const best = Math.max(...person.monthly);
  const cards = [
    { key: 'cover', name: person.name },
    {
      key: 'count', count: person.count, weeklyAverage: person.weeklyAverage, compare: compare(report.people, 'count', person),
      tier, joinedMonth: joinedMonthFor(tier), praise: PRAISE[praise](next),
    },
    person.minutes > 0 && {
      key: 'time', minutes: person.minutes, missing: person.missing, weeklyMinutes: Math.floor(person.minutes / person.weekCount),
      compare: compare(timed, 'minutes', person.time), joinedMonth: joinedMonthFor(tierOf(person.time, timed.length)),
    },
    person.favorite && {
      key: 'favorite', type: person.favorite.type, count: person.favorite.count, missing: person.missing,
      others: person.otherTypes.slice(0, OTHER_TYPES).map(({ type, count }) => ({ type, count })),
    },
    { key: 'month', months: person.monthly.flatMap((n, i) => (n === best ? [i + 1] : [])), count: best, monthly: person.monthly },
    wins.months.length > 0 && { key: 'monthWins', periods: wins.months },
    wins.quarters.length > 0 && { key: 'quarterWins', periods: wins.quarters },
    // 횟수 1등이 아닌 분기에 받은 상품은 다른 말로 축하한다
    prizes.length > 0 && { key: 'prizes', prizes: prizes.map((p) => ({ ...p, lucky: !wins.quarters.includes(p.quarter) })) },
  ];
  // 순위는 상위 절반만. 아니면 전해보다 늘었을 때만 그만큼을 보여 준다(prevCount 는 진행 중인 해면 전해 같은 주차까지)
  if (person.percent <= 50) cards.push({ key: 'rank', rank: person.rank, of, percent: person.percent });
  else if (person.prevCount > 0 && person.count > person.prevCount) cards.push({ key: 'growth', gain: person.count - person.prevCount });
  if (person.time?.percent <= 50) cards.push({ key: 'timeRank', ...person.time, missing: person.missing });
  cards.push(club, { key: 'summary' });
  return cards.filter(Boolean);
}
