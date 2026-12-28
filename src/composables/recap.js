// 돌아보기(YearRecap) 규칙. 순수 함수만 둔다(test/recap.test.js).

/** 대시보드에 돌아보기를 띄우는 기간의 해: 12/31 이 든 주의 월요일 ~ 1/31. 12월엔 그해, 1월엔 지난해, 기간 밖이면 null. today = 'YYYY-MM-DD'. */
export function recapSeasonYear(today) {
  const [year, month, day] = today.split('-').map(Number);
  if (month === 1) return year - 1;
  const lastMonday = 31 - ((new Date(Date.UTC(year, 11, 31)).getUTCDay() + 6) % 7);
  return month === 12 && day >= lastMonday ? year : null;
}

/** 보여 줄 카드와 값. 값이 없는 카드는 넣지 않는다. report = buildReport 결과, person = report.people 중 내 회원(연결 안 됨·그 해 기록 없음이면 모임 카드만). */
export function buildRecap(report, person) {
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

  const best = Math.max(...person.monthly);
  const cards = [
    { key: 'cover', name: person.name },
    { key: 'count', count: person.count, weeklyAverage: person.weeklyAverage },
    person.minutes > 0 && { key: 'time', minutes: person.minutes, missing: person.missing },
    person.favorite && { key: 'favorite', type: person.favorite.type, count: person.favorite.count, missing: person.missing },
    { key: 'month', months: person.monthly.flatMap((n, i) => (n === best ? [i + 1] : [])), count: best, monthly: person.monthly },
  ];
  // 순위는 상위 절반만. 아니면 전해보다 늘었을 때만 그만큼을 보여 준다(prevCount 는 진행 중인 해면 전해 같은 주차까지)
  if (person.percent <= 50) cards.push({ key: 'rank', rank: person.rank, of: report.people.length, percent: person.percent });
  else if (person.prevCount > 0 && person.count > person.prevCount) cards.push({ key: 'growth', gain: person.count - person.prevCount });
  cards.push(club, { key: 'summary' });
  return cards.filter(Boolean);
}
