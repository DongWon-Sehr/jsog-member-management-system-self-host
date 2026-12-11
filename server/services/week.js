// GAS WorkoutWeekService 의 D1 판.
// 주차는 start_date 로 식별한다. year·month·week_number 는 관리자가 손으로 붙이는 이름표라 행을 찾는 데 쓰지 않는다.
// is_rest_week 가 휴식주의 유일한 기준. (year, month, week_number) 는 workout_records 의 조인 키로, 휴식주가 아닌 주끼리만 유일하다.
import { generateUUID, hasWeekNumber, nowKst, rows, toBoolean, toDateString } from '../util.js';

const toWeek = (r) => ({ ...r, is_rest_week: r.is_rest_week === 1 });

export const isRestWeek = (week) => Boolean(week && week.is_rest_week);

export function formatWeekLabel(week) {
  if (!week) return '미지정';
  return isRestWeek(week) ? `${week.month}월 휴식주간` : `${week.month}월 ${week.week_number}주차`;
}

export const getAllWeeks = async (db) => (await rows(db.prepare('SELECT * FROM workout_weeks ORDER BY start_date'))).map(toWeek);

/** (year, month, week_number) 로 운동 주를 찾는다. 휴식주는 번호가 없으므로 절대 걸리지 않는다. */
export async function getWeek(db, year, month, weekNumber) {
  if (!hasWeekNumber(weekNumber)) return null;
  const row = await db
    .prepare('SELECT * FROM workout_weeks WHERE is_rest_week = 0 AND year = ? AND month = ? AND week_number = ?')
    .bind(Number(year), Number(month), Number(weekNumber))
    .first();
  return row ? toWeek(row) : null;
}

/** 날짜('YYYY-MM-DD')가 든 주. 휴식주도 포함(호출하는 쪽이 휴식주인지 알아야 한다). */
export async function getWeekByDate(db, dateString) {
  const d = toDateString(dateString);
  const row = await db.prepare('SELECT * FROM workout_weeks WHERE start_date <= ? AND end_date >= ? ORDER BY start_date LIMIT 1').bind(d, d).first();
  return row ? toWeek(row) : null;
}

function normalizeWeekInput(week) {
  const startDate = toDateString(week.start_date);
  const endDate = toDateString(week.end_date);
  if (!startDate) throw new Error('[주차 저장 오류] start_date가 없는 주차가 있습니다.');
  if (!endDate) throw new Error(`[주차 저장 오류] ${startDate} 주차에 end_date가 없습니다.`);
  return {
    year: Number(week.year),
    month: Number(week.month),
    // 휴식주도 마지막 번호를 남긴다(0 = 지정한 적 없음). 휴식을 풀면 관리자가 고른 번호가 돌아온다
    week_number: hasWeekNumber(week.week_number) ? Number(week.week_number) : 0,
    start_date: startDate,
    end_date: endDate,
    is_rest_week: toBoolean(week.is_rest_week),
  };
}

function assertPayloadIsConsistent(payload) {
  const seenStartDates = {};
  const seenLabels = {};
  for (const week of payload) {
    if (seenStartDates[week.start_date]) throw new Error(`[주차 저장 오류] 시작일 ${week.start_date}이(가) 중복 전달되었습니다.`);
    seenStartDates[week.start_date] = true;
    if (week.is_rest_week) continue;
    if (!hasWeekNumber(week.week_number)) throw new Error(`[주차 저장 오류] ${week.start_date} 주는 운동주간인데 주차 번호가 지정되지 않았습니다.`);
    const label = `${week.year}-${week.month}-${week.week_number}`;
    if (seenLabels[label]) {
      throw new Error(`[주차 저장 오류] ${week.year}년 ${week.month}월 ${week.week_number}주차가 중복 지정되었습니다. (${seenLabels[label]}, ${week.start_date})`);
    }
    seenLabels[label] = week.start_date;
  }
}

/**
 * payload 의 start_date 범위 안 주차를 통째로 다시 쓴다(행 단위 upsert 가 아니라). id·created_at 은 같은 start_date 행에서 이어받는다.
 * 범위 안에 플래너가 만들지 않은 행이 있으면 아무것도 쓰지 않고 거부한다. DELETE + INSERT 는 한 batch(트랜잭션).
 */
export async function batchSaveWeeks(db, weeksArray) {
  if (!Array.isArray(weeksArray) || weeksArray.length === 0) return true;
  const payload = weeksArray.map(normalizeWeekInput);
  assertPayloadIsConsistent(payload);

  const starts = payload.map((w) => w.start_date).sort();
  const spanStart = starts[0];
  const spanEnd = starts[starts.length - 1];
  const inSpan = await rows(db.prepare('SELECT id, start_date, created_at FROM workout_weeks WHERE start_date BETWEEN ? AND ?').bind(spanStart, spanEnd));

  const wanted = new Set(starts);
  const orphans = inSpan.filter((r) => !wanted.has(r.start_date)).map((r) => r.start_date);
  if (orphans.length > 0) {
    throw new Error(`[주차 저장 오류] 저장 범위(${spanStart} ~ ${spanEnd}) 안에 플래너가 만들지 않은 주차가 있습니다: ${orphans.sort().join(', ')} (시작일이 월요일이 아닌 행일 수 있습니다.) 해당 행을 확인·정리한 뒤 다시 저장해주세요.`);
  }
  const carried = Object.fromEntries(inSpan.map((r) => [r.start_date, r]));
  const ts = nowKst();
  await db.batch([
    db.prepare('DELETE FROM workout_weeks WHERE start_date BETWEEN ? AND ?').bind(spanStart, spanEnd),
    ...payload.map((w) =>
      db
        .prepare('INSERT INTO workout_weeks (id, year, month, week_number, start_date, end_date, created_at, is_rest_week) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(carried[w.start_date]?.id || generateUUID(), w.year, w.month, w.week_number, w.start_date, w.end_date, carried[w.start_date]?.created_at || ts, w.is_rest_week ? 1 : 0),
    ),
  ]);
  return true;
}
