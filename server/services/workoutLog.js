// GAS WorkoutLogService(개별 운동 기록) 의 D1 판.
import { getWeek } from './week.js';
import { assertSuperPassAvailable, incrementWorkoutCount, upsertRecordStatement } from './workout.js';
import { generateUUID, hasWeekNumber, nowKst, num, rows, text, toBoolean, toDateString, toDateTime } from '../util.js';

export const getAllLogs = (db) => rows(db.prepare('SELECT * FROM workout_logs ORDER BY rowid'));

export const getLogsByMember = (db, memberId) => rows(db.prepare('SELECT * FROM workout_logs WHERE member_id = ? ORDER BY rowid').bind(text(memberId)));

// 여행지 걸음수 인증: steps 가 있으면 이 종류·운동시간 0 으로 고정. 2만보 이상·여행지 필수, 그날의 유일한 기록(assertStepsRules)
export const STEPS_TYPE = '걸음수';
export const MIN_STEPS = 20000;
/** '23,000' · '23000보' · 23000 → 23000, 비면 null(일반 운동). */
export const stepsOf = (v) => {
  const s = String(v ?? '').replace(/[,\s]|보$/g, '');
  return s === '' ? null : Math.round(num(s));
};
/** 저장할 필드(일반/걸음수 공통 정규화). */
const fields = (log) => {
  const steps = stepsOf(log.steps);
  return steps === null
    ? { workout_date: toDateTime(log.workout_date), workout_type: text(log.workout_type), duration_minutes: num(log.duration_minutes), steps: null, place: null }
    : { workout_date: toDateTime(log.workout_date), workout_type: STEPS_TYPE, duration_minutes: 0, steps, place: text(log.place).trim() };
};

const insertLog = (db, log) =>
  db
    .prepare('INSERT INTO workout_logs (id, member_id, workout_date, workout_type, duration_minutes, steps, place, created_at, source_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(log.id, log.member_id, log.workout_date, log.workout_type, log.duration_minutes, log.steps, log.place, log.created_at, log.source_key ?? null);

const newLog = (memberId, log, ts) => ({ id: generateUUID(), member_id: text(memberId), ...fields(log), created_at: ts });

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/**
 * 걸음수 인증 규칙: 2만보 이상·여행지 필수, 걸음수 기록이 있는 날은 그 회원의 유일한 기록.
 * adds/updates 는 fields() 로 정규화된 값, deletes 는 지울 id. 위반이면 [걸음수 인증] 오류(봇은 접두어를 떼고 답장).
 */
export async function assertStepsRules(db, memberId, adds, updates = [], deletes = []) {
  const touched = [...adds, ...updates];
  for (const l of touched) {
    if (l.steps === null) continue;
    if (!(l.steps >= MIN_STEPS)) throw new Error(`[걸음수 인증] ⚠️ 2만보 이상만 인정돼요. (입력: ${l.steps.toLocaleString('en-US')}보)`);
    if (!l.place) throw new Error('[걸음수 인증] ⚠️ 여행지를 입력해 주세요.');
  }
  const dates = [...new Set(touched.map((l) => toDateString(l.workout_date)))];
  if (!dates.length) return;
  const existing = await rows(
    db.prepare('SELECT id, workout_date, steps FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) IN (SELECT value FROM json_each(?))').bind(text(memberId), JSON.stringify(dates)),
  );
  const byId = new Map(existing.filter((l) => !deletes.includes(l.id)).map((l) => [l.id, l]));
  for (const u of updates) byId.set(text(u.id), u);
  const all = [...byId.values(), ...adds];
  for (const d of dates) {
    const day = all.filter((l) => toDateString(l.workout_date) === d);
    if (day.length < 2 || !day.some((l) => l.steps !== null)) continue;
    const newSteps = touched.some((l) => l.steps !== null && toDateString(l.workout_date) === d);
    throw new Error(newSteps
      ? `[걸음수 인증] ⚠️ ${md(d)} 은 이미 운동 인증이 있어요. 걸음수 인증은 그날 다른 운동이 없을 때만 돼요.`
      : `[걸음수 인증] ⚠️ ${md(d)} 은 걸음수 인증을 한 날이라 다른 운동을 따로 인증할 수 없어요.`);
  }
}

/**
 * 한 회원·한 주의 기록 추가/수정/삭제 + 그 주 횟수·메모·슈퍼패스 동기화를 한 batch(트랜잭션)로.
 * 주 정의가 있으면 횟수를 그 주 범위의 기록 수로 다시 센다(예전 어긋남도 고쳐진다). superPass 가 null/undefined 면 기존 값 유지.
 * GAS 판은 기록을 먼저 쓰고 슈퍼패스 규칙에서 실패하면 횟수만 안 바뀌었다. 여기서는 규칙을 먼저 검사해 아무것도 쓰지 않는다.
 */
export async function batchSaveWorkoutLogs(db, memberId, year, month, weekNumber, logsToAdd, logsToUpdate, logIdsToDelete, weeklyNote, superPass) {
  if (!year || !month || !hasWeekNumber(weekNumber)) {
    throw new Error('[주차 지정 오류] 운동 주차가 지정되지 않은 주에는 운동 기록을 저장할 수 없습니다. 휴식주간이 아닌지 확인해주세요.');
  }
  const adds = (logsToAdd || []).map(fields);
  const updates = (logsToUpdate || []).map((u) => ({ id: text(u.id), ...fields(u) }));
  const deletes = (logIdsToDelete || []).map(text);

  const week = await getWeek(db, year, month, weekNumber);
  if (week) {
    const outOfRange = [...adds, ...updates].map((l) => toDateString(l.workout_date)).filter((d) => d < week.start_date || d > week.end_date);
    if (outOfRange.length > 0) {
      throw new Error(`[주차 범위 오류] ${month}월 ${weekNumber}주차(${week.start_date} ~ ${week.end_date}) 범위를 벗어난 운동 날짜가 있습니다: ${[...new Set(outOfRange)].join(', ')}`);
    }
  }

  await assertStepsRules(db, memberId, adds, updates, deletes);

  const existing = await db
    .prepare('SELECT count, super_pass, note FROM workout_records WHERE member_id = ? AND year = ? AND month = ? AND week_number = ?')
    .bind(text(memberId), num(year), num(month), num(weekNumber))
    .first();
  const newSuperPass = superPass === undefined || superPass === null ? existing?.super_pass === 1 : toBoolean(superPass);
  // weeklyNote 가 null/undefined 면 기존 메모를 그대로 둔다(봇이 낡은 값으로 메모를 덮지 않게 — 슈퍼패스와 같은 방식)
  const newNote = weeklyNote === undefined || weeklyNote === null ? (existing?.note ?? '') : weeklyNote;
  if (newSuperPass) {
    // 저장 뒤 그 주 횟수: 주 범위가 있으면 남는 기록 + 추가분, 없으면 기존 횟수에서 계산
    const after = week
      ? num((await db
          .prepare('SELECT COUNT(*) AS n FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ? AND id NOT IN (SELECT value FROM json_each(?))')
          .bind(text(memberId), week.start_date, week.end_date, JSON.stringify(deletes))
          .first())?.n) + adds.length
      : num(existing?.count) + adds.length - deletes.length;
    await assertSuperPassAvailable(db, memberId, year, month, weekNumber, after);
  }

  const ts = nowKst();
  const added = adds.map((l) => newLog(memberId, l, ts));
  const record = { memberId, year, month, weekNumber, superPass: newSuperPass, note: newNote };
  const recordStmt = week
    ? upsertRecordStatement(db, record, ts, `(SELECT COUNT(*) FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ?)`, [text(memberId), week.start_date, week.end_date])
    : upsertRecordStatement(db, { ...record, count: Math.max(0, num(existing?.count) + adds.length - deletes.length) }, ts);

  await db.batch([
    ...(deletes.length ? [db.prepare('DELETE FROM workout_logs WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(deletes))] : []),
    ...updates.map((u) =>
      db.prepare('UPDATE workout_logs SET workout_date = ?, workout_type = ?, duration_minutes = ?, steps = ?, place = ? WHERE id = ?').bind(u.workout_date, u.workout_type, u.duration_minutes, u.steps, u.place, u.id),
    ),
    ...added.map((l) => insertLog(db, l)),
    recordStmt,
  ]);
  return { added, deletedCount: deletes.length };
}

const SOURCE_KEY_RE = /^[0-9a-f]{64}$/;
const sameWorkout = (memberId, workoutDate, type) => `${memberId}|${String(workoutDate).slice(0, 16)}|${type}`;

/**
 * 카카오톡 대화에서 가져온(검수를 마친) 기록을 한 주에 넣는다. items: [{ memberId, workout_date, workout_type, duration_minutes, source_key }].
 * 건너뜀: 이미 들어간 source_key(같은 메시지), 같은 회원·같은 일시(분)·같은 종류가 이미 있는 것. 다른 시각이나 종류면 하루 여러 번도 각각 인정하고, 같은 시각·같은 종류는 한 번만 센다.
 * 넣은 회원마다 그 주 횟수를 기록 수로 다시 센다(슈퍼패스·메모는 그대로). 전부 한 batch(트랜잭션).
 * skipSameWorkout=true 면 "같은 회원·같은 분·같은 종류" 검사를 하지 않는다(멱등은 source_key(roomId+chatLogId)로만). 봇은 기본값 false 라 같은 시각·종류 중복을 막는다.
 */
export async function importWorkoutLogs(db, year, month, weekNumber, items, { skipSameWorkout = false } = {}) {
  const week = await getWeek(db, year, month, weekNumber);
  if (!week) throw new Error('[주차 지정 오류] 운동 주차가 아닌 주에는 기록을 가져올 수 없습니다. 휴식주간이 아닌지 확인해주세요.');
  const list = Array.isArray(items) ? items : [];
  for (const r of list) {
    const d = toDateString(r.workout_date);
    if (d < week.start_date || d > week.end_date) throw new Error(`[주차 범위 오류] ${month}월 ${weekNumber}주차(${week.start_date} ~ ${week.end_date}) 범위를 벗어난 운동 날짜가 있습니다: ${d}`);
    if (!text(r.memberId) || (stepsOf(r.steps) === null && (!text(r.workout_type) || !(num(r.duration_minutes) > 0)))) throw new Error('[가져오기 오류] 회원·운동 종류·운동 시간(분)이 비어 있는 행이 있습니다.');
    if (!SOURCE_KEY_RE.test(text(r.source_key))) throw new Error('[가져오기 오류] 원본 메시지 키가 올바르지 않습니다.');
  }
  const memberIds = [...new Set(list.map((r) => text(r.memberId)))];
  const existing = memberIds.length
    ? await rows(
        db
          .prepare('SELECT member_id, workout_date, workout_type, source_key FROM workout_logs WHERE member_id IN (SELECT value FROM json_each(?)) OR source_key IN (SELECT value FROM json_each(?))')
          .bind(JSON.stringify(memberIds), JSON.stringify(list.map((r) => r.source_key))),
      )
    : [];
  const seenKeys = new Set(existing.map((l) => l.source_key).filter(Boolean));
  const seenWorkouts = skipSameWorkout ? null : new Set(existing.map((l) => sameWorkout(l.member_id, l.workout_date, l.workout_type)));

  const ts = nowKst();
  const added = [];
  for (const r of list) {
    const log = { ...newLog(r.memberId, r, ts), source_key: r.source_key };
    const key = sameWorkout(log.member_id, log.workout_date, log.workout_type);
    if (seenKeys.has(log.source_key) || seenWorkouts?.has(key)) continue;
    seenKeys.add(log.source_key);
    seenWorkouts?.add(key);
    added.push(log);
  }
  const touched = [...new Set(added.map((l) => l.member_id))];
  for (const memberId of touched) await assertStepsRules(db, memberId, added.filter((l) => l.member_id === memberId)); // 중복 걸러낸 뒤 검사(재가져오기가 걸리지 않게)
  if (added.length) {
    await db.batch([
      ...added.map((l) => insertLog(db, l)),
      ...touched.map((memberId) =>
        db
          .prepare(
            `INSERT INTO workout_records (id, member_id, year, month, week_number, count, super_pass, note, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, (SELECT COUNT(*) FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ?), 0, '', ?, ?)
             ON CONFLICT (member_id, year, month, week_number) DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at`,
          )
          .bind(generateUUID(), memberId, num(year), num(month), num(weekNumber), memberId, week.start_date, week.end_date, ts, ts),
      ),
    ]);
  }
  return { added, skipped: list.length - added.length };
}

export async function addWorkoutLog(db, memberId, workoutDate, workoutType, durationMinutes, year, month, weekNumber) {
  const log = newLog(memberId, { workout_date: workoutDate, workout_type: workoutType, duration_minutes: durationMinutes }, nowKst());
  await assertStepsRules(db, memberId, [log]);
  await insertLog(db, log).run();
  if (year && month && hasWeekNumber(weekNumber)) await incrementWorkoutCount(db, memberId, year, month, weekNumber, 1);
  else console.warn(`[workoutLog] ${log.id} 횟수 동기화 없이 저장: 주차 번호 없음 (year=${year}, month=${month}, week=${weekNumber})`);
  return log;
}

export async function deleteWorkoutLog(db, logId, memberId, year, month, weekNumber) {
  const r = await db.prepare('DELETE FROM workout_logs WHERE id = ?').bind(text(logId)).run();
  if (!r.meta.changes) return false;
  if (memberId && year && month && hasWeekNumber(weekNumber)) await incrementWorkoutCount(db, memberId, year, month, weekNumber, -1);
  return true;
}
