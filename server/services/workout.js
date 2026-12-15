// GAS WorkoutService(주간 인증 횟수) 의 D1 판. 행 키 = (member_id, year, month, week_number).
import { getMemberById } from './member.js';
import { getWeek } from './week.js';
import { generateUUID, nowKst, num, rows, text, toBoolean } from '../util.js';

const toRecord = (r) => ({ ...r, super_pass: r.super_pass === 1 });

export const getAllRecords = async (db) => (await rows(db.prepare('SELECT * FROM workout_records ORDER BY rowid'))).map(toRecord);

export const getRecordsByWeek = async (db, year, month, weekNumber) =>
  (await rows(db.prepare('SELECT * FROM workout_records WHERE year = ? AND month = ? AND week_number = ? ORDER BY rowid').bind(num(year), num(month), num(weekNumber)))).map(toRecord);

/** 슈퍼패스는 그 주 운동 1회 이상일 때, 회원당 한 달에 한 번: 같은 달 다른 주에 이미 썼으면 거부. */
export async function assertSuperPassAvailable(db, memberId, year, month, weekNumber, count) {
  if (num(count) < 1) {
    const name = (await getMemberById(db, memberId))?.name || memberId;
    throw new Error(`[슈퍼패스 정책 위반] ${name} 멤버는 ${month}-${weekNumber}주차 운동 기록이 없습니다. 슈퍼패스는 운동 1회 이상부터 쓸 수 있습니다.`);
  }
  const used = await db
    .prepare('SELECT week_number FROM workout_records WHERE member_id = ? AND year = ? AND month = ? AND week_number <> ? AND super_pass = 1 LIMIT 1')
    .bind(text(memberId), num(year), num(month), num(weekNumber))
    .first();
  if (used) {
    const name = (await getMemberById(db, memberId))?.name || memberId;
    throw new Error(`[슈퍼패스 정책 위반] ${name} 멤버는 이미 ${month}-${used.week_number}주차에 슈퍼패스를 사용했습니다.`);
  }
}

/**
 * upsert 문. count 에 SQL 조각을 줄 수 있다(countSql + countBinds): workout_logs 에서 다시 세는 경우.
 */
export function upsertRecordStatement(db, { memberId, year, month, weekNumber, count, superPass, note }, ts = nowKst(), countSql = '?', countBinds = [num(count)]) {
  return db
    .prepare(
      `INSERT INTO workout_records (id, member_id, year, month, week_number, count, super_pass, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ${countSql}, ?, ?, ?, ?)
       ON CONFLICT (member_id, year, month, week_number) DO UPDATE SET
         count = excluded.count, super_pass = excluded.super_pass, note = excluded.note, updated_at = excluded.updated_at`,
    )
    .bind(generateUUID(), text(memberId), num(year), num(month), num(weekNumber), ...countBinds, toBoolean(superPass) ? 1 : 0, text(note), ts, ts);
}

export async function updateWorkoutCount(db, memberId, year, month, weekNumber, count, superPass = false, note = '') {
  // 그 주에 기록(logs)이 있으면 횟수를 기록 수로 다시 센다: 관리자 슈퍼패스 토글이 봇이 올린 횟수를 낡은 값으로 덮지 않게.
  // 기록이 없으면(레거시·수기 횟수만 있는 주) 넘겨받은 count 를 그대로 쓴다.
  // shortcut: 기록 0 인데 봇이 방금 모두 취소한 경우엔 낡은 count 를 쓸 수 있다, 봇 취소/관리자 토글이 겹칠 때만이라 받아들임.
  const week = await getWeek(db, year, month, weekNumber);
  const logCount = week ? num((await db.prepare('SELECT COUNT(*) AS n FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ?').bind(text(memberId), week.start_date, week.end_date).first())?.n) : 0;
  const effectiveCount = logCount > 0 ? logCount : num(count);
  if (toBoolean(superPass)) await assertSuperPassAvailable(db, memberId, year, month, weekNumber, effectiveCount);
  await upsertRecordStatement(db, { memberId, year, month, weekNumber, count: effectiveCount, superPass, note }).run();
}

export async function batchUpdateWorkoutCounts(db, recordsArray) {
  const list = Array.isArray(recordsArray) ? recordsArray : [];
  const inPayload = {};
  for (const r of list) {
    if (!toBoolean(r.superPass)) continue;
    await assertSuperPassAvailable(db, r.memberId, r.year, r.month, r.weekNumber, r.count);
    const key = `${r.memberId}_${r.year}_${r.month}`;
    if (inPayload[key]) {
      const name = (await getMemberById(db, r.memberId))?.name || r.memberId;
      throw new Error(`[슈퍼패스 정책 위반] ${name} 멤버는 이미 저장 목록 내 동일한 월(${r.month}월)에 슈퍼패스 사용 요청이 포함되어 있습니다.`);
    }
    inPayload[key] = true;
  }
  const ts = nowKst();
  if (list.length) await db.batch(list.map((r) => upsertRecordStatement(db, r, ts)));
  return true;
}

/** 횟수를 amount 만큼 더한다(0 아래로는 안 내려감). 새 행이면 0 에서 시작. 새 횟수를 돌려준다. */
export async function incrementWorkoutCount(db, memberId, year, month, weekNumber, amount) {
  const existing = await db
    .prepare('SELECT count, super_pass, note FROM workout_records WHERE member_id = ? AND year = ? AND month = ? AND week_number = ?')
    .bind(text(memberId), num(year), num(month), num(weekNumber))
    .first();
  const newCount = Math.max(0, num(existing?.count) + num(amount));
  if (existing) {
    await db
      .prepare('UPDATE workout_records SET count = ?, updated_at = ? WHERE member_id = ? AND year = ? AND month = ? AND week_number = ?')
      .bind(newCount, nowKst(), text(memberId), num(year), num(month), num(weekNumber))
      .run();
  } else {
    await updateWorkoutCount(db, memberId, year, month, weekNumber, newCount);
  }
  return newCount;
}
