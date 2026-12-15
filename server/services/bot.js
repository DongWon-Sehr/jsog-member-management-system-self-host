// 인증봇: 단톡방 멘션 명령 → 운동 기록 등록·수정·취소 + 이번 주 집계표 답장(docs/kakao-bot.md).
// 횟수는 importWorkoutLogs·batchSaveWorkoutLogs 가 batch 안에서 기록 수로 다시 센다. addWorkoutLog·deleteWorkoutLog(읽고 ±1)는 쓰지 않는다.
import { addDays, clockTime, dateHint, memberMatcher, multiDayHints, parseCertification, parseWorkouts, sha256, stripMentions } from '../../src/composables/kakaoChat.js';
import { getActiveMembers } from './member.js';
import { addLog } from './systemLog.js';
import { getWeekByDate } from './week.js';
import { assertSuperPassAvailable, getRecordsByWeek } from './workout.js';
import { batchSaveWorkoutLogs, importWorkoutLogs } from './workoutLog.js';
import { nowKst, rows, toDateString } from '../util.js';

const RATE_LIMIT = 5; // 보낸 사람당 1분
const ANY_WEEK = { start_date: '0000-01-01', end_date: '9999-12-31' }; // 날짜 표현을 주 밖이어도 읽어 내 거부 이유를 고른다
const MIN_OK = { 러닝: [30, '30분'], 걷기: [60, '1시간'] }; // 회칙 인정 기준. 막지 않고 표시만
const COMMANDS = { 내역: 'list', 취소: 'cancel', 수정: 'edit', 현황: 'status' };

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

const R = {
  noMember: '⚠️ 대화방 이름으로 회원을 찾지 못했어요. 관리자에게 알려 주세요.',
  noWeek: '⚠️ 이번 주 주차가 아직 등록되지 않았어요. 관리자 확인 필요.',
  rest: '💤 이번 주는 휴식주예요.',
  minutes: (bot) => `⚠️ 운동 시간을 찾지 못했어요. 예) @${bot} 헬스 70분`,
  type: (t) => `⚠️ 운동 종류를 모르겠어요: "${t}". 예) 헬스·러닝·요가·필라테스…`,
  multi: '⚠️ 운동이 여러 개면 + (1회) 또는 , (각각) 로 구분해 주세요',
  count: (bot) => `⚠️ 한 번에 하나씩 보내 주세요. 예) @${bot} 요가 60분`,
  range: (w) => `⚠️ 이번 주(${md(w.start_date)}~${md(w.end_date)}) 기록만 등록·수정할 수 있어요.`,
  closed: '⚠️ 지난주는 일요일 23:59:59 에 마감됐어요',
  exists: 'ℹ️ 이미 등록된 기록이에요.',
  buddy: (names) => `ℹ️ ${names}님이 이미 함께 등록했어요`,
  noLog: (n, bot) => `⚠️ ${n ? `${n}번 ` : '이번 주 '}기록이 없어요. @${bot} 내역 으로 확인해 주세요.`,
  editOne: (bot) => `⚠️ 수정은 한 건씩 해 주세요. 예) @${bot} 수정 헬스 60분`,
  help: (bot) => `사용법: @${bot} 헬스 70분 · @${bot} 취소 · @${bot} 수정 헬스 60분 · @${bot} 내역 · @${bot} 현황`,
};

/** 사용자 입력 문제: 답장으로 돌려주고 bot_commands 에 저장한다(재전송에도 같은 답). */
const fail = (reply) => {
  throw Object.assign(new Error(reply), { botReply: reply });
};

const parseError = (parsed, bot) => ({ count: R.count(bot), multi: R.multi, minutes: R.minutes(bot), type: R.type(parsed.text) })[parsed.error];

/**
 * 봇 앱이 넘긴 알림 한 건 → 답장 문장, 무시면 null. now 는 테스트용(epoch ms).
 * 순서: 방·멘션 → 속도 제한 → bot_commands 자리 잡기(재전송이면 저장된 답장) → 실행 → 답장 저장.
 */
export async function botCommand(db, bot, { room, sender, message, postedAt }, now = Date.now()) {
  if (room !== bot.room || !message.includes(`@${bot.name}`)) return null;
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM bot_commands WHERE sender = ? AND created_at > ?').bind(sender, nowKst(new Date(now - 60_000))).first();
  if (recent.n >= RATE_LIMIT) return null;

  const base = `${nowKst(new Date(postedAt))}\n${sender}\n${message}`; // 보정 전 시각: 재전송이면 같은 키
  const key = await sha256(base);
  const claim = await db.prepare('INSERT INTO bot_commands (source_key, sender, created_at) VALUES (?, ?, ?) ON CONFLICT (source_key) DO NOTHING').bind(key, sender, nowKst(new Date(now))).run();
  if (!claim.meta.changes) return (await db.prepare('SELECT reply FROM bot_commands WHERE source_key = ?').bind(key).first())?.reply ?? null;

  // 폰 시계 오차·조작: 1분 넘게 미래거나 5분 넘게 과거면 서버 시각
  const at = postedAt > now + 60_000 || postedAt < now - 300_000 ? now : postedAt;
  const ctx = { bot, sender, message, base, posted: nowKst(new Date(at)), command: '', memberId: null, logIds: [] };
  let reply;
  try {
    reply = await run(db, ctx);
  } catch (err) {
    reply =
      err.botReply ??
      (/^\[[^\]]+\]/.test(err.message) ? err.message.replace(/^\[[^\]]+\]\s*/, '') : null) ?? // 서비스 규칙 위반(슈퍼패스 등)
      (/UNIQUE constraint failed: workout_logs\.source_key/.test(err.message) ? R.exists : null); // 같은 기록이 동시에 들어온 경우
    if (reply === null) {
      await db.prepare('DELETE FROM bot_commands WHERE source_key = ?').bind(key).run(); // 재전송이 다시 실행되게
      throw err;
    }
  }
  await db
    .prepare('UPDATE bot_commands SET member_id = ?, command = ?, log_ids = ?, reply = ? WHERE source_key = ?')
    .bind(ctx.memberId, ctx.command, JSON.stringify(ctx.logIds), reply, key)
    .run();
  await addLog(db, 'botCommand', { sender, command: ctx.command, message, result: reply.startsWith('💨') ? 'ok' : reply, logIds: ctx.logIds });
  return reply;
}

async function run(db, ctx) {
  const { bot, message, posted } = ctx;
  const members = await getActiveMembers(db);
  const match = memberMatcher(members);
  const me = match(ctx.sender);
  if (!me) fail(R.noMember);
  ctx.memberId = me.id;
  const week = await getWeekByDate(db, posted);
  if (!week) fail(R.noWeek);
  if (week.is_rest_week) fail(R.rest);

  const { names, rest } = stripMentions(message);
  const buddyNames = names.filter((n) => n !== bot.name);
  const [word, ...words] = rest.split(' ');
  const n = /^\d+$/.test(words[0] ?? '') ? Number(words[0]) : null;
  ctx.command = COMMANDS[word] ?? (rest && !message.includes('\n') ? 'register' : 'help');
  const W = { db, ctx, bot: bot.name, me, members, match, week };
  switch (ctx.command) {
    case 'register':
      return register(W, rest, buddyNames);
    case 'list': {
      const logs = await weekLogs(W, me.id);
      return logs.length ? logs.map((l, i) => `${i + 1}) ${md(l.workout_date)} ${l.workout_type} ${l.duration_minutes}분`).join(' ') : '이번 주 기록이 없어요.';
    }
    case 'cancel':
      return cancel(W, n);
    case 'edit':
      return edit(W, n, (n === null ? words : words.slice(1)).join(' '), buddyNames);
    case 'status':
      return tally(W);
    default:
      return R.help(bot.name);
  }
}

/** 날짜·시각 표현 → { rest, multi, dates: ['YYYY-MM-DD[ HH:mm:ss]'] }. 표현이 없으면 dates 는 빈 배열. 주 밖이면 실패 답장. */
function whenOf({ week, ctx }, text) {
  const { time, rest } = clockTime(text);
  const postedDate = ctx.posted.slice(0, 10);
  const days = multiDayHints(rest, postedDate, ANY_WEEK).map((d) => d.date);
  const hint = days.length ? null : dateHint(rest, postedDate, ANY_WEEK);
  const dates = days.length ? days : hint ? [hint.date] : time ? [postedDate] : [];
  for (const d of dates) {
    if (d < week.start_date && d >= addDays(week.start_date, -7)) fail(R.closed);
    if (d < week.start_date || d > postedDate) fail(R.range(week));
  }
  return { rest, multi: days.length > 0, dates: dates.map((d) => (time ? `${d} ${time}:00` : d)) };
}

async function register(W, body, buddyNames) {
  const { db, ctx, me, week } = W;
  if (!parseCertification(clockTime(body).rest)) return R.help(W.bot); // "안녕" 처럼 운동 글이 아니면 사용법
  const buddies = [];
  for (const name of buddyNames) {
    const m = W.match(name);
    if (!m) fail(`${R.noMember} (@${name})`);
    if (m.id !== me.id && !buddies.includes(m)) buddies.push(m);
  }
  const when = whenOf(W, body);
  const parsed = parseWorkouts(when.rest);
  if (parsed.error) fail(parseError(parsed, W.bot));

  // 기록 키: CSV 판 parseChat 과 같은 입력 + 함께한 회원 id, 여러 날의 날짜, ',' 로 나눈 둘째 부분부터 #i
  const targets = [me, ...buddies];
  const items = [];
  for (const at of when.dates.length ? when.dates : [ctx.posted]) {
    for (const [i, w] of parsed.items.entries()) {
      for (const m of targets) {
        const sourceKey = await sha256(`${ctx.base}${m === me ? '' : `\n${m.id}`}${when.multi ? `\n${at.slice(0, 10)}` : ''}${i ? `\n#${i}` : ''}`);
        items.push({ memberId: m.id, workout_date: at, workout_type: w.type, duration_minutes: w.minutes, source_key: sourceKey });
      }
    }
  }

  // 함께 운동 이중 등록: 같은 날·같은 종류 기록이 다른 사람의 봇 명령으로 이미 들어갔으면 넣지 않는다
  const byOthers = await rows(
    db
      .prepare(
        `SELECT l.member_id, substr(l.workout_date, 1, 10) AS day, l.workout_type, c.member_id AS by_id
         FROM bot_commands c, json_each(c.log_ids) j JOIN workout_logs l ON l.id = j.value
         WHERE c.member_id <> ? AND l.member_id IN (SELECT value FROM json_each(?)) AND substr(l.workout_date, 1, 10) BETWEEN ? AND ?`,
      )
      .bind(me.id, JSON.stringify(targets.map((t) => t.id)), week.start_date, week.end_date),
  );
  const takenBy = new Map(byOthers.map((r) => [`${r.member_id}|${r.day}|${r.workout_type}`, r.by_id]));
  const skippedBy = new Set();
  const fresh = items.filter((it) => {
    const by = takenBy.get(`${it.memberId}|${it.workout_date.slice(0, 10)}|${it.workout_type}`);
    if (by) skippedBy.add(by);
    return !by;
  });
  const { added } = fresh.length ? await importWorkoutLogs(db, week.year, week.month, week.week_number, fresh) : { added: [] };
  ctx.logIds = added.map((l) => l.id);

  const notes = skippedBy.size ? [R.buddy([...skippedBy].map((id) => W.members.find((m) => m.id === id)?.name ?? '').join('·'))] : [];
  if (!added.length) return tally(W, new Map(), notes.length ? notes : [R.exists]);
  const marks = new Map();
  for (const m of targets) {
    const mine = added.filter((l) => l.member_id === m.id);
    if (!mine.length) continue;
    const short = [...new Set(mine.filter((l) => MIN_OK[l.workout_type] && l.duration_minutes < MIN_OK[l.workout_type][0]).map((l) => `(${l.workout_type} ${MIN_OK[l.workout_type][1]} 미만)`))];
    marks.set(m.id, [' ✅', ...short].join(' '));
  }
  const mineCount = added.filter((l) => l.member_id === me.id).length;
  if (mineCount > 1) notes.unshift(`✅ ${mineCount}회 등록`);
  return tally(W, marks, notes);
}

/** 이번 주 그 회원 기록, 번호 순(운동 일시 → created_at → rowid). */
const weekLogs = ({ db, week }, memberId) =>
  rows(
    db
      .prepare('SELECT rowid AS rn, * FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ? ORDER BY workout_date, created_at, rowid')
      .bind(memberId, week.start_date, week.end_date),
  );

/** 번호가 있으면 그 번호, 없으면 가장 최근에 등록한 기록. */
async function pickLog(W, n) {
  const logs = await weekLogs(W, W.me.id);
  const latest = logs.reduce((a, l) => (!a || l.created_at > a.created_at || (l.created_at === a.created_at && l.rn > a.rn) ? l : a), null);
  return (n === null ? latest : logs[n - 1]) || fail(R.noLog(n, W.bot));
}

/**
 * 회원별 수정·삭제를 batchSaveWorkoutLogs 로(메모는 그대로 넘기고 슈퍼패스는 null = 유지). changes: Map(memberId → { updates, deletes }).
 * 슈퍼패스 규칙은 모든 회원을 먼저 검사해 하나라도 걸리면 아무것도 바꾸지 않는다.
 */
async function saveLogs({ db, week }, changes) {
  const notes = new Map();
  for (const [memberId, { deletes }] of changes) {
    const rec = await db.prepare('SELECT note, super_pass FROM workout_records WHERE member_id = ? AND year = ? AND month = ? AND week_number = ?').bind(memberId, week.year, week.month, week.week_number).first();
    notes.set(memberId, rec?.note ?? '');
    if (rec?.super_pass === 1 && deletes.length) {
      const left = await db
        .prepare('SELECT COUNT(*) AS n FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ? AND id NOT IN (SELECT value FROM json_each(?))')
        .bind(memberId, week.start_date, week.end_date, JSON.stringify(deletes))
        .first();
      await assertSuperPassAvailable(db, memberId, week.year, week.month, week.week_number, left.n);
    }
  }
  for (const [memberId, { updates, deletes }] of changes) {
    await batchSaveWorkoutLogs(db, memberId, week.year, week.month, week.week_number, [], updates, deletes, notes.get(memberId), null);
  }
}

async function cancel(W, n) {
  const { db, me, week } = W;
  const target = await pickLog(W, n);
  let ids = [target.id];
  if (n === null) {
    // 자기 명령으로 만든 기록이면 그 명령의 기록 전부(함께한 회원 몫·여러 부분·여러 날)
    const cmd = await db
      .prepare("SELECT log_ids FROM bot_commands WHERE member_id = ? AND command = 'register' AND EXISTS (SELECT 1 FROM json_each(log_ids) WHERE value = ?)")
      .bind(me.id, target.id)
      .first();
    if (cmd) ids = JSON.parse(cmd.log_ids);
  }
  // 지울 기록은 DB 에서 회원·주 범위와 함께 다시 읽는다(batchSaveWorkoutLogs 의 DELETE 는 id 로만 지운다)
  const doomed = await rows(
    db.prepare('SELECT id, member_id FROM workout_logs WHERE id IN (SELECT value FROM json_each(?)) AND substr(workout_date, 1, 10) BETWEEN ? AND ?').bind(JSON.stringify(ids), week.start_date, week.end_date),
  );
  const changes = new Map();
  for (const l of doomed) {
    if (!changes.has(l.member_id)) changes.set(l.member_id, { updates: [], deletes: [] });
    changes.get(l.member_id).deletes.push(l.id);
  }
  await saveLogs(W, changes);
  return tally(W, new Map([...changes.keys()].map((id) => [id, ' ✅'])));
}

async function edit(W, n, body, buddyNames) {
  if (buddyNames.length) fail(R.editOne(W.bot));
  const target = await pickLog(W, n);
  const when = whenOf(W, body);
  if (when.multi) fail(R.editOne(W.bot));
  const parsed = parseWorkouts(when.rest);
  if (parsed.error) fail(parseError(parsed, W.bot));
  if (parsed.items.length > 1) fail(R.editOne(W.bot));
  const [{ type, minutes }] = parsed.items;
  // 날짜 표현이 없으면 원래 운동 일시를 그대로 둔다
  const update = { id: target.id, workout_date: when.dates[0] ?? target.workout_date, workout_type: type, duration_minutes: minutes };
  await saveLogs(W, new Map([[W.me.id, { updates: [update], deletes: [] }]]));
  return tally(W, new Map([[W.me.id, ' ✅']]));
}

/** 집계표(4-1): 회원들이 복붙하던 양식 그대로라 lastTally 가 읽는다. notes 는 첫 줄 아래에 붙인다. */
async function tally({ db, bot, week, members }, marks = new Map(), notes = []) {
  const counts = new Map((await getRecordsByWeek(db, week.year, week.month, week.week_number)).map((r) => [r.member_id, r.count]));
  // 화면 useStore.membersOfWeek 와 같은 기준: 그 주 end_date 까지 가입한 활성 회원
  const joined = (m) => {
    const d = toDateString(m.joined_at || m.created_at);
    return !d || d <= week.end_date;
  };
  return [
    `💨 ${week.year}년 ${week.month}-${week.week_number} 주차 (${md(week.start_date)}-${md(week.end_date)})`,
    ...notes,
    `- 인증: @${bot} 헬스 70분 · 취소: @${bot} 취소 · 내 기록: @${bot} 내역`,
    '',
    ...members.filter(joined).map((m) => `${m.name} :${counts.get(m.id) ? ` ${counts.get(m.id)}` : ''}${marks.get(m.id) ?? ''}`),
  ].join('\n');
}
