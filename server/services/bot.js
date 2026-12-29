// 인증봇: 단톡방 멘션 명령 → 운동 기록 등록·수정·취소 + 이번 주 집계표 답장(docs/kakao-bot.md).
// 횟수는 importWorkoutLogs·batchSaveWorkoutLogs 가 batch 안에서 기록 수로 다시 센다. addWorkoutLog·deleteWorkoutLog(읽고 ±1)는 쓰지 않는다.
import { addDays, clockTime, dateHint, memberMatcher, multiDayHints, parseWorkouts, sha256, stripMentions } from '../../src/composables/kakaoChat.js';
import { getActiveMembers } from './member.js';
import { randomPhrase } from './phrase.js';
import { addLog } from './systemLog.js';
import { getWeekByDate } from './week.js';
import { assertSuperPassAvailable, getRecordsByWeek } from './workout.js';
import { MIN_STEPS, STEPS_TYPE, batchSaveWorkoutLogs, importWorkoutLogs, stepsOf } from './workoutLog.js';
import { nowKst, num, rows, toDateString } from '../util.js';

const RATE_LIMIT = 10; // 보낸 사람당 1분
const ANY_WEEK = { start_date: '0000-01-01', end_date: '9999-12-31' }; // 날짜 표현을 주 밖이어도 읽어 내 거부 이유를 고른다
const MIN_OK = { 러닝: [30, '30분'], 걷기: [60, '1시간'] }; // 회칙 인정 기준. 막지 않고 표시만
const COMMANDS = { 내역: 'list', 취소: 'cancel', 수정: 'edit', 현황: 'status', 인증현황: 'status', 걸음인증: 'steps', 운동인증: 'register', 내기록: 'list', 인증취소: 'cancel', 인증수정: 'edit', 슈퍼패스: 'superpassHelp', 슈퍼패스확인: 'superpassCheck', 슈퍼패스사용: 'superpass', 도움: 'help', help: 'help' };
const REST_WEEK_OK = ['superpassHelp', 'superpassCheck']; // 휴식주에도 답하는 읽기 전용 명령
const BUDDY_WINDOW_MS = 3 * 60 * 60 * 1000; // 함께 운동 이중 등록 판단 창(다른 사람 명령이 만든 같은 종류 기록이 이 시간 안이면 넣지 않는다)

const LATE_UNTIL = '01:00'; // 새 주 첫날 이 시각 전까지는 지난주에 한 운동의 인증을 지난주 기록으로 받고, 새 주 기록은 받지 않는다

const NOW_RE = /^\s*(지금|방금|방금\s*전|방금\s*막|지금\s*막|now)\s*$/i; // 운동일시 전체가 '지금' 류면 전송시각으로 등록(경고 없이)

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const wdOf = (d) => WD[new Date(String(d).slice(0, 10) + 'T00:00:00Z').getUTCDay()]; // TZ 드리프트 방지 위해 UTC 고정 파싱
const hm = (min) => (min == null || min === '' ? '' : `${Math.floor(min / 60)}시간 ${min % 60}분`); // 0 이어도 0시간 0분, 레거시 널은 생략
const quarterOf = (w) => Math.ceil(w.month / 3); // 화면 분기 랭킹과 같은 기준(주차의 월)
const msOf = (d) => Date.parse((d.length > 10 ? d.replace(' ', 'T') : `${d}T00:00:00`) + 'Z'); // 날짜만이면 00:00:00 기준(차이만 쓴다)
// 주차 이모지: 주마다 고정(start_date 해시), 주끼리는 제각각. 기념일 주는 고정 이모지, 아니면 계절 + 운동 이모지 중 하나.
const SKIN = '🏼'; // 사람 이모지 피부색: 중간 밝은 톤(황인 톤, 기본 노랑 대신)
const HOLIDAY_EMOJI = { '12-25': `🎅${SKIN}`, '01-01': '🎍', '02-14': '💝', '10-31': '🎃' };
const SEASON_EMOJI = { 겨울: ['☃️', '❄️', '⛄', '🧤', '🧣'], 봄: ['🌸', '🌷', '🌱', '🐣', '🌼'], 여름: ['🌊', '☀️', '🍉', '🏖️', '🌻'], 가을: ['🍁', '🍂', '🌰', '🎑', '🍇'] };
const WORKOUT_EMOJI = ['💨', `🏃${SKIN}`, `💪${SKIN}`, `🏋${SKIN}`, `🚴${SKIN}`, `🏊${SKIN}`, `🤸${SKIN}`, `🧗${SKIN}`, '🥊', '🏸', `⛹${SKIN}`, '🔥'];
const seasonOf = (m) => (m <= 2 || m === 12 ? '겨울' : m <= 5 ? '봄' : m <= 8 ? '여름' : '가을');
export function weekEmoji(week) {
  const start = Date.parse(`${week.start_date}T00:00:00Z`);
  const end = Date.parse(`${week.end_date}T00:00:00Z`);
  for (let t = start; t <= end; t += 86_400_000) {
    const hit = HOLIDAY_EMOJI[new Date(t).toISOString().slice(5, 10)];
    if (hit) return hit;
  }
  const pool = [...SEASON_EMOJI[seasonOf(Number(week.start_date.slice(5, 7)))], ...WORKOUT_EMOJI];
  let h = 0;
  for (const ch of week.start_date) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}
export const WEEK_HEADER_RE = /^\S+ \d{4}년 \d+-\d+ 주차 \(/; // 이모지와 무관하게 집계표·내기록 머리줄
const weekHeader = (week) => `${weekEmoji(week)} ${week.year}년 ${week.month}-${week.week_number} 주차 (${md(week.start_date)}-${md(week.end_date)})`; // 집계표·내기록 공통 주차 헤더(lastTally 파서가 읽는 포맷 — 바꾸지 말 것)

// 운동인증 폼 양식(라벨·순서·예시값) — R.help 안내와 R.formGuide 실패 예시가 같은 문자열을 쓴다.
const stepsFormLines = (bot) => [`@${bot} /걸음인증`, '- 운동일시: 오늘', '- 걸음수: 23,000', '- 여행지: 제주', '- 운동버디: @민수'];
const formLines = (bot) => [`@${bot} /운동인증`, '- 운동일시: 8시40분', '- 운동종류: 헬스', '- 운동시간: 70분', '- 운동버디: @민수'];
const superPassLines = ['/슈퍼패스확인 – 이번 달 슈퍼패스 사용 여부', '/슈퍼패스사용 – 이번 주 슈퍼패스 사용'];

// 명령별 안내. /도움 은 전부, 비슷하게 친 명령은 해당하는 것만 보여 준다.
const guides = {
  register: (bot) => ['🏋️ 운동 인증 · 복사해서 보내기', ...formLines(bot)],
  steps: (bot) => ['🚶 걸음 인증 · 여행지 2만보 이상 · 복사해서 보내기', ...stepsFormLines(bot)],
  edit: (bot) => [
    '✏️ 기록 고치기 · 인증번호는 /내기록 에서',
    `@${bot} /인증수정 [인증번호] [운동일시] [운동종류 또는 여행지] [운동시간 또는 걸음수]`,
    `예) @${bot} /인증수정 2 어제 요가 60분`,
    `예) @${bot} /인증수정 3 제주 25,000`,
    `@${bot} /인증취소 [인증번호]`,
    '(인증번호·운동일시는 빼도 돼요. 인증번호가 없으면 가장 최근 인증이 수정·취소돼요)',
  ],
  status: () => ['/인증현황 – 이번 주 집계', '/내기록 – 내 기록·인증번호'],
  superpass: () => superPassLines,
};
const moreHelp = (bot) => `💡 전체 기능은 @${bot} /도움 을 보내 주세요.`;
// 위에서부터 먼저 맞는 것('인증취소'·'걸음인증' 이 '인증' 보다 먼저)
const TOPICS = [
  [/슈퍼|패스/, 'superpass'],
  [/수정|취소|삭제|변경/, 'edit'],
  [/걸음|만보/, 'steps'],
  [/현황|집계|기록|내역/, 'status'],
  [/운동|인증/, 'register'],
];
/** 모르는 명령의 첫 두 낱말('/인증 취소' 처럼 띄어 쓴 것도)로 어떤 안내를 줄지 짐작한다. '헬스 70분' 처럼 운동으로 읽히면 운동 인증. 모르겠으면 undefined. */
const guessTopic = (text) => {
  const head = text.trim().split(/\s+/).slice(0, 2).join('');
  return TOPICS.find(([re]) => re.test(head))?.[1] ?? (parseWorkouts(text.replace(/^\s*\//, '')).error ? undefined : 'register');
};

const R = {
  noMember: '⚠️ 닉네임으로 회원을 찾지 못했어요. 관리자에게 닉네임 등록을 요청해 주세요.',
  noWeek: '⚠️ 이번 주 주차가 아직 등록되지 않았어요. 관리자 확인 필요.',
  rateLimited: '⏳ 잠깐 사이 요청이 많아요. 잠시 후 다시 보내 주세요',
  rest: '🌿 이번 주는 휴식주예요.',
  minutes: () => `⚠️ 운동 시간을 찾지 못했어요. 예) - 운동시간: 70분`,
  type: (t) => `⚠️ 운동 종류를 모르겠어요: "${t}". 예) - 운동종류: 헬스`,
  multi: '⚠️ 운동시간은 합쳐서 하나만 적어 주세요. 예) - 운동시간: 70분',
  count: (bot) => `⚠️ 한 번에 하나씩 보내 주세요. 자세히는 @${bot} /도움`,
  oneDay: '⚠️ 날짜는 하루만 적어 주세요. 인증은 한 번에 1회씩이에요.',
  range: (w) => `⚠️ 이번 주(${md(w.start_date)}~${md(w.end_date)}) 기록만 등록·수정할 수 있어요.`,
  closed: '⚠️ 지난주 기록은 마감됐어요 (인증은 월요일 새벽 1시 전까지)',
  lateNow: '⚠️ 일요일 운동 기록이라면 운동일시를 23시59분으로 등록해 주세요.',
  lateNowSteps: '⚠️ 일요일 걸음 기록이라면 운동일시를 어제로 등록해 주세요.',
  exists: 'ℹ️ 이미 등록된 기록이에요.',
  dup: '⚠️ 이미 등록된 운동이에요 (같은 시각·같은 종류는 한 번만 셉니다)',
  buddy: (names) => `ℹ️ ${names}님이 이미 함께 등록했어요`,
  buddyExcluded: (names) => `⚠️ ${names.map((n) => `@${n}`).join(' · ')} 는 회원이 아니라 제외했어요`,
  noLog: (n, bot) => `⚠️ ${n ? `${n}번 ` : '이번 주 '}기록이 없어요. @${bot} /내기록 으로 확인해 주세요.`,
  editOne: (bot) => `⚠️ 수정은 한 건씩 해 주세요. 예) @${bot} /인증수정 헬스 60분`,
  cancelOther: (bot) => `⚠️ 본인 인증만 취소할 수 있어요. @${bot} /인증취소`,
  superPassNoWork: '⚠️ 슈퍼패스는 이번 주 운동 1회 이상부터 쓸 수 있어요.',
  superPassUsed: '⚠️ 이번 달 슈퍼패스는 이미 사용했어요 (회원당 월 1회).',
  superPassUnused: (w) => `✅ ${w.month}월 슈퍼패스를 아직 안 썼어요.`,
  superPassUsedIn: (w, n) => `🎫 ${w.month}월 슈퍼패스는 ${w.month}-${n} 주차에 사용했어요.`,
  superPassHelp: (bot) => ['📋 슈퍼패스 사용법', `@${bot} 를 멘션하고 / 명령을 보내요.`, '', ...superPassLines, '', moreHelp(bot)].join('\n'),
  superPassReleased: 'ℹ️ 슈퍼패스도 함께 해제하고 인증을 취소했어요.',
  editKind: (bot) => `⚠️ 운동 인증과 걸음 인증은 서로 바꿀 수 없어요. @${bot} /인증취소 후 다시 인증해 주세요.`,
  buddyCanceled: (names) => `ℹ️ ${names}님 기록도 함께 취소했어요`,
  help: (bot) =>
    [
      '📋 인증봇 사용법',
      `@${bot} 를 멘션하고 / 명령을 보내요.`,
      '',
      ...guides.register(bot),
      '',
      ...guides.steps(bot),
      '',
      ...guides.edit(bot),
      '',
      '📌 그 밖의 명령',
      ...guides.status(),
      ...superPassLines,
    ].join('\n'),
  stepsGuide: (bot) => ['⚠️ 걸음 인증 형식이 맞지 않아요. 아래 형식으로 보내주세요:', ...stepsFormLines(bot), '(여행지에서 2만보 이상, 하루 1회 · 그날 다른 운동 인증 없이)'].join('\n'),
  stepsBuddySkip: (names, d) => `ℹ️ ${names}님은 ${d} 에 이미 기록이 있어 제외했어요`,
  stepsLow: (n) => `⚠️ 걸음수 인증은 2만보 이상만 인정돼요. (입력: ${n.toLocaleString('en-US')}보)`,
  weekEnd: '🏁 최종 집계예요. 한 주 고생 많으셨어요!',
  quarterEnd: (w, day) => `🏆 ${quarterOf(w)}분기도 마감됐어요! ${day} 오전에 분기 1등을 발표할 예정이에요.`,
  weekStart: (w) => `📣 ${w.month}-${w.week_number} 주차 운동기간이 시작됩니다 (${md(w.start_date)}-${md(w.end_date)})\n이번 주도 화이팅~ 💪${SKIN}`,
  restStart: '🌿 이번 주는 휴식주간입니다.\n자율운동 후 사진만 인증해 주시거나(카운트 X) 충분한 휴식을 취해 주세요.',
  unknown: (bot) => `❓ 알 수 없는 명령이에요.\n\n${R.help(bot)}`,
  unknownTopic: (bot, topic) => ['❓ 알 수 없는 명령이에요. 혹시 이 명령인가요?', `@${bot} 를 멘션하고 / 명령을 보내요.`, '', ...guides[topic](bot), '', moreHelp(bot)].join('\n'),
  formGuide: (bot) => ['⚠️ 인증 폼 형식이 맞지 않아요. 아래 형식으로 보내주세요:', ...formLines(bot)].join('\n'),
  whenBad: (bot) => `⏱️ 운동일시를 못 읽었어요. (예: 8시40분, 20:40, 지금)\n\n${R.formGuide(bot)}`,
};

/** 사용자 입력 문제: 답장으로 돌려주고 bot_commands 에 저장한다(재전송에도 같은 답). */
const fail = (reply) => {
  throw Object.assign(new Error(reply), { botReply: reply });
};

const parseError = (parsed, bot) => ({ count: R.count(bot), multi: R.multi, minutes: R.minutes(bot), type: R.type(parsed.text) })[parsed.error];

/**
 * 구조화 인증 폼(봇 전용) → { when, type, dur, steps, place, buddies } 중 적힌 라벨만. 라벨 줄은 순서 무관.
 *   @봇 /운동인증
 *   - 운동일시: 어제 07:30   (없거나 해석 불가면 실패)
 *   - 운동종류: 헬스, 러닝   (여러 개여도 한 번. 기록 종류는 처음 것)
 *   - 운동시간: 70분
 *   - 운동버디: @민수        (@ 유무 무관, 콤마·공백 구분. 비회원은 제외)
 * 걸음인증 폼은 운동종류·운동시간 대신 걸음수·여행지.
 */
export function parseCertForm(text) {
  const field = {};
  for (const line of String(text).split('\n')) {
    const m = /^[\s\-*•·]*([가-힣 ]+?)\s*[:：]\s*(.*)$/.exec(line);
    if (!m) continue;
    const label = m[1].replace(/\s/g, '');
    const val = m[2].trim();
    if (/^운동일시$|^일시$/.test(label)) field.when = val;
    else if (/^운동종류$|^종류$/.test(label)) field.type = val;
    else if (/^운동시간$|^시간$/.test(label)) field.dur = val;
    else if (/^운동버디$|^같이한사람$|^함께$/.test(label)) field.buddies = val;
    else if (/^걸음수$|^걸음$/.test(label)) field.steps = val;
    else if (/^여행지$|^장소$/.test(label)) field.place = val;
  }
  return field;
}

/**
 * 봇 앱이 넘긴 알림 한 건 → 답장 문장, 무시면 null. now 는 테스트용(epoch ms).
 * 알림 payload: roomId(chat_id), chatLogId, threadId(앱 답장 위치용·서버는 안 씀), senderKey, senderName, text, postedAt.
 * 순서: 멘션 → 속도 제한 → bot_commands 자리 잡기(재전송이면 저장된 답장) → 실행 → 답장 저장.
 */
export async function botCommand(db, bot, { roomId, chatLogId, threadId, senderKey, senderName, text, postedAt }, now = Date.now()) {
  if (senderName && bot?.name && senderName.trim() === bot.name) return null; // 봇 자기 자신의 메시지는 통째로 무시(재처리·루프 방지)
  // 맨 앞 [..] 표시는 언어 무관하게 모두 뗀다([Mention]·[나를 멘션]·[Reply in thread] …, 순서 무관) + 멘션 판별([Mention] 접두어 또는 @봇이름)
  let msg = String(text);
  let mentioned = false;
  for (let m; (m = /^\[([^\]\n]+)\]\s*/.exec(msg)); ) {
    if (m[1] === 'Mention') mentioned = true;
    msg = msg.slice(m[0].length);
  }
  if (!mentioned && !msg.includes(`@${bot.name}`)) return null;

  const recent = await db.prepare('SELECT COUNT(*) AS n FROM bot_commands WHERE sender_key = ? AND created_at > ?').bind(senderKey, nowKst(new Date(now - 60_000))).first();
  if (recent.n >= RATE_LIMIT) return senderName ? `@${senderName}\n${R.rateLimited}` : R.rateLimited;

  const base = `${roomId}\n${chatLogId}`; // 멱등 키: 같은 chatLogId 가 다시 와도 한 번만 등록
  const key = await sha256(base);
  const claim = await db
    .prepare('INSERT INTO bot_commands (source_key, sender, sender_key, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (source_key) DO NOTHING')
    .bind(key, senderName, senderKey, nowKst(new Date(now)))
    .run();
  if (!claim.meta.changes) {
    const row = await db.prepare('SELECT reply, created_at FROM bot_commands WHERE source_key = ?').bind(key).first();
    if (row?.reply != null) return row.reply;
    // 앞 요청이 끝내지 못하고(크래시) reply NULL 로 30초 넘게 남았으면 자리를 다시 잡아 실행한다(영구히 막히지 않게)
    if (!row || row.created_at > nowKst(new Date(now - 30_000))) return null;
    const reclaim = await db.prepare('UPDATE bot_commands SET created_at = ? WHERE source_key = ? AND reply IS NULL AND created_at = ?').bind(nowKst(new Date(now)), key, row.created_at).run();
    if (!reclaim.meta.changes) return null; // 다른 재전송이 먼저 가져갔다
  }

  // 폰 시계: 1분 넘게 미래면 서버 시각. 과거는 24시간까지 믿는다(일요일 23:58 글이 00:04 에 처리돼도 그 주로 센다)
  const at = postedAt > now + 60_000 || postedAt < now - 86_400_000 ? now : postedAt;
  const ctx = { bot, roomId, senderKey, senderName, message: msg, base, posted: nowKst(new Date(at)), command: '', memberId: null, logs: [] };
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
  const ok = WEEK_HEADER_RE.test(reply); // 성공(집계표) 판정은 @이름 프리픽스 붙기 전 raw 기준
  // 모든 답장(집계표·내기록·현황 포함) 첫 줄에 보낸 사람 @이름 을 붙인다(동시 다발 구분용, 실제 멘션 아님). senderName 은 회원매칭 실패해도 항상 있다.
  if (reply && senderName) reply = `@${senderName}\n${reply}`;
  await db
    .prepare('UPDATE bot_commands SET member_id = ?, command = ?, logs = ?, reply = ? WHERE source_key = ?')
    .bind(ctx.memberId, ctx.command, JSON.stringify(ctx.logs), reply, key)
    .run();
  await addLog(db, 'botCommand', { sender: senderName, command: ctx.command, message: msg, result: ok ? 'ok' : reply, logIds: ctx.logs.map((l) => l.id) });
  return reply;
}

// 봇 앱 배치용 안내(docs/kakao-bot.md 5-1a). 주는 now±12시간이 든 주: 월요일 새벽 최종 집계는 지난주, 일요일 밤에 미리 보내는 새 주 안내도 다음 주.
const NOTICE_SHIFT_H = { weekEnd: -12, weekStart: 12 };
export const NOTICE_KINDS = [...Object.keys(NOTICE_SHIFT_H), 'phrase'];

/** kind: weekEnd(그 주 최종 집계, 휴식주면 null) · weekStart(운동주/휴식주 안내) · phrase(group 그룹의 무작위 문구). 보낼 게 없으면 null(앱은 보내지 않는다). */
export async function botNotice(db, kind, now = Date.now(), group = null) {
  if (kind === 'phrase') return randomPhrase(db, group);
  const week = await getWeekByDate(db, nowKst(new Date(now + NOTICE_SHIFT_H[kind] * 3_600_000)));
  if (!week) return null;
  if (kind === 'weekStart') return week.is_rest_week ? R.restStart : R.weekStart(week);
  if (week.is_rest_week) return null;
  const notes = [R.weekEnd];
  if (await isQuarterEnd(db, week)) notes.push(R.quarterEnd(week, nowKst(new Date(now)).slice(0, 10) > week.end_date ? '오늘' : '내일'));
  return tally({ db, week, members: await getActiveMembers(db) }, new Map(), notes);
}

/** 분기의 마지막 운동주인지: 다음 운동주(휴식주는 건너뜀)가 다른 분기. 다음 주차가 아직 등록 전이면 다음 주 일요일이 분기를 넘는지로 본다. */
async function isQuarterEnd(db, week) {
  const next = await db.prepare('SELECT year, month FROM workout_weeks WHERE is_rest_week = 0 AND start_date > ? ORDER BY start_date LIMIT 1').bind(week.start_date).first();
  if (next) return next.year !== week.year || quarterOf(next) !== quarterOf(week);
  return addDays(week.end_date, 7) > `${week.year}-${String(quarterOf(week) * 3).padStart(2, '0')}-31`;
}

/** 오늘(KST)이 휴식주인지. 주차가 등록되지 않았으면 false. */
export const isRestWeekNow = async (db, now = Date.now()) => Boolean((await getWeekByDate(db, nowKst(new Date(now))))?.is_rest_week);

/** 기록 한 건 표시(내기록·등록 성공 답장 공통). */
function logText(l) {
  const d = String(l.workout_date);
  const day = `${md(d)}(${wdOf(d)})`;
  if (l.steps != null) return `${day} ✈️ ${l.place ? `${l.place} ` : ''}걸음수 ${Number(l.steps).toLocaleString('en-US')}보`; // 시각·운동시간은 의미 없어 생략
  const hhmm = d.slice(11, 16); // 날짜만인 레거시 기록은 '' → 운동시각 생략
  const dur = hm(l.duration_minutes);
  return `${day} ${hhmm ? hhmm + ' ' : ''}${l.workout_type}${dur ? ' ' + dur : ''}`;
}

/** 등록된 기록 줄. 머리줄과 구분되게 빈 줄을 앞에 둔다. */
const addedLines = ({ members }, added) => ['', ...added.map((l) => `✅ ${members.find((m) => m.id === l.member_id)?.name ?? ''} ${logText(l)}`)];

async function run(db, ctx) {
  const { bot, message, posted } = ctx;
  const members = await getActiveMembers(db);
  const match = memberMatcher(members, false); // 봇은 정확한 닉네임만(🍷나 가 🍷회원나 로 잘못 붙지 않게)

  // 보낸 사람: senderKey 매핑 우선 → 정확한 닉네임(찾으면 매핑 저장) → 실패
  let me = null;
  if (ctx.senderKey) {
    const row = await db.prepare('SELECT member_id FROM bot_senders WHERE room = ? AND sender_key = ?').bind(ctx.roomId, ctx.senderKey).first();
    if (row) me = members.find((m) => m.id === row.member_id) || null;
  }
  if (!me) {
    me = match(ctx.senderName);
    if (me && ctx.senderKey) {
      await db.prepare('INSERT INTO bot_senders (room, sender_key, member_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (room, sender_key) DO NOTHING').bind(ctx.roomId, ctx.senderKey, me.id, nowKst()).run();
    }
  }
  if (!me) fail(R.noMember);
  ctx.memberId = me.id;

  const { names, rest } = stripMentions(message);
  const buddyNames = names.filter((n) => n !== bot.name);
  const form = parseCertForm(message);
  const [word, ...words] = rest.trim().split(/\s+/); // 공백·개행 모두로 토큰 분리(폼 첫 줄 "/운동인증\n- ..." 도 word 는 /운동인증)
  const isSlash = word.startsWith('/');
  const key = isSlash ? word.slice(1) : null; // 슬래시 명령만 유효(선행 '/' 1개 제거)
  const nm = /^(\d+)번?$/.exec(words[0] ?? ''); // '취소 2' · '취소 2번' 둘 다
  const n = nm ? Number(nm[1]) : null;
  ctx.command = key && COMMANDS[key] ? COMMANDS[key] : 'unknown'; // 슬래시 없는 태그·모르는 명령은 모두 unknown
  // 마감 유예를 볼 운동일시. 걸음인증은 생략하면 전송시각, 형식이 덜 갖춰진 글은 뒤에서 양식 안내를 한다
  let whenText = '';
  if (ctx.command === 'register' && form.type && form.dur) whenText = form.when;
  else if (ctx.command === 'steps' && (form.steps || words.length)) whenText = (form.steps ? form.when : stepsFromWords(words).dateText) || '지금';
  const week = (whenText && (await lateWeek(db, posted, whenText, ctx.command === 'steps' ? R.lateNowSteps : R.lateNow))) || (await getWeekByDate(db, posted));
  if (!week) fail(R.noWeek);
  if (week.is_rest_week && !REST_WEEK_OK.includes(ctx.command)) fail(R.rest);
  const W = { db, ctx, bot: bot.name, me, members, match, week };
  switch (ctx.command) {
    case 'register':
      // 폼 전용: 운동종류·운동시간 라벨이 있어야 등록, 아니면 register 안에서 실패 안내. 버디는 운동버디 필드에서만
      return register(W, form);
    case 'list': {
      const logs = await weekLogs(W, me.id);
      const body = logs.length ? logs.map((l, i) => `${i + 1}) ${logText(l)}`).join('\n') : '이번 주 기록이 없어요.';
      return `${weekHeader(week)}\n\n${body}`; // @발신자 프리픽스가 이미 붙으므로 "님의 기록" 줄은 뺀다(중복)
    }
    case 'cancel':
      // 타인 멘션 거부: 보낸 사람이 아닌 회원을 멘션하면 취소 불가(자기 멘션·멘션 없음은 정상)
      if (buddyNames.some((name) => { const m = match(name); return m && m.id !== me.id; })) fail(R.cancelOther(bot.name));
      return cancel(W, n);
    case 'edit':
      return edit(W, n, (n === null ? words : words.slice(1)).join(' '), buddyNames);
    case 'superpassHelp':
      return R.superPassHelp(bot.name);
    case 'superpassCheck': {
      const used = await db.prepare('SELECT week_number FROM workout_records WHERE member_id = ? AND year = ? AND month = ? AND super_pass = 1 LIMIT 1').bind(me.id, week.year, week.month).first();
      return used ? R.superPassUsedIn(week, used.week_number) : R.superPassUnused(week);
    }
    case 'superpass':
      return superpass(W);
    case 'steps':
      return form.steps ? stepsCert(W, stepsFromForm(form), formBuddies(form, bot.name)) : stepsCert(W, stepsFromWords(words), buddyNames);
    case 'status':
      return tally(W);
    case 'help':
      return R.help(bot.name);
    default: { // 'unknown': 슬래시 없는 태그·모르는 명령
      const topic = guessTopic(rest);
      return topic ? R.unknownTopic(bot.name, topic) : R.unknown(bot.name);
    }
  }
}

/** 모호한 맨 시각(오전/오후 없는 1~12시): baseAM(그대로)·altPM((h+12)%24) 중 posted 이하이면서 가장 가까운 과거. 둘 다 미래면 baseAM. */
function nearestPast(date, time, posted) {
  const altH = (Number(time.slice(0, 2)) + 12) % 24;
  const alt = `${String(altH).padStart(2, '0')}${time.slice(2)}`;
  const past = [time, alt].filter((t) => `${date} ${t}:00` <= posted).sort();
  return past.length ? past[past.length - 1] : time;
}

/** 요일/날짜 힌트 없는 맨 시각: 지난 24시간(오늘·어제) 중 AM/PM 고려해 가장 가까운 과거 datetime. 어제 같은 시각은 항상 과거라 past 는 비지 않는다. */
function nearestPastDT(time, ambiguous, posted) {
  const H = Number(time.slice(0, 2));
  const hhs = ambiguous ? [H, (H + 12) % 24] : [H];
  const today = posted.slice(0, 10);
  const cands = [];
  for (const off of [0, -1]) {
    const d = addDays(today, off);
    for (const h of hhs) cands.push(`${d} ${String(h).padStart(2, '0')}${time.slice(2)}:00`);
  }
  const past = cands.filter((c) => c <= posted).sort();
  return past[past.length - 1];
}

/** 마감 유예(LATE_UNTIL): 운동일시가 지난주면 그 주, 오늘('지금'·'00:05')이면 대개 일요일 운동이라 nowReply 로 거절, 그 밖은 null(보낸 날의 주). */
async function lateWeek(db, posted, whenText, nowReply) {
  if (posted.slice(11, 16) >= LATE_UNTIL) return null;
  const today = posted.slice(0, 10);
  const last = await getWeekByDate(db, addDays(today, -1));
  if (!last || last.end_date >= today) return null;
  const { time, rest, ambiguous } = clockTime(whenText);
  const d = dateHint(rest, today, ANY_WEEK)?.date ?? (time ? nearestPastDT(time, ambiguous, posted).slice(0, 10) : null);
  if (!last.is_rest_week && (d === today || (!d && (NOW_RE.test(whenText) || /오늘/.test(whenText))))) fail(nowReply);
  return d && d >= last.start_date && d <= last.end_date ? last : null;
}

/** 날짜·시각 표현 → { rest, date: 'YYYY-MM-DD[ HH:mm:ss]' }. 표현이 없으면 date 는 null. 여러 요일('월수금')·주 밖이면 실패 답장. */
function whenOf({ week, ctx }, text) {
  const { time, rest, ambiguous } = clockTime(text);
  const postedDate = ctx.posted.slice(0, 10);
  if (multiDayHints(rest, postedDate, week).length) fail(R.oneDay);
  const hint = dateHint(rest, postedDate, ANY_WEEK);
  // 맨 시각(요일/날짜 힌트 없음): 지난 24시간 중 가장 가까운 과거 — 자정 넘어 전날 저녁 인증을 어제로 넘긴다.
  if (!hint && time) {
    const dt = nearestPastDT(time, ambiguous, ctx.posted);
    const d = dt.slice(0, 10);
    if (d < week.start_date && d >= addDays(week.start_date, -7)) fail(R.closed);
    if (d < week.start_date || d > postedDate) fail(R.range(week));
    return { rest, date: dt }; // dt 는 이미 ≤ posted
  }
  if (!hint) return { rest, date: null };
  const d = hint.date;
  if (d < week.start_date && d >= addDays(week.start_date, -7)) fail(R.closed);
  if (d < week.start_date || d > postedDate) fail(R.range(week));
  if (!time) return { rest, date: d };
  const dt = `${d} ${ambiguous ? nearestPast(d, time, ctx.posted) : time}:00`; // 모호한 시각은 가까운 과거
  if (dt > ctx.posted) fail(R.range(week)); // 오늘의 미래 시각 거부
  return { rest, date: dt };
}

async function register(W, form) {
  const { db, ctx, me, week } = W;
  // 폼 전용: 운동종류·운동시간 라벨(parseCertForm)과 운동일시가 모두 있어야 한다. 하나라도 없으면 고정 예시로 실패.
  if (!form.type || !form.dur) fail(R.formGuide(W.bot));
  const whenText = (form.when || '').trim();
  if (!whenText) fail(R.formGuide(W.bot));
  // 구조화 폼: 운동 1건 = 1회(종류가 여러 개여도). 종류 구분자(,»·/)를 + 로 바꿔 한 건으로 합친다(기록 종류는 처음 것)
  const workoutText = `${form.type.replace(/\s*[,»·/]\s*/g, '+')} ${form.dur}`;
  const notes = [];

  // 운동버디: 필드 값의 각 이름(@ 유무 무관)을 회원 매칭. 인식된 버디만 함께 등록, 비회원은 본인 등록을 막지 않고 제외하고 노티한다
  const buddies = [];
  const unknownBuddies = [];
  for (const raw of String(form.buddies || '').split(/[\s,·]+/)) {
    const name = raw.replace(/^@/, '').trim();
    if (!name || name === W.bot) continue;
    const m = W.match(name);
    if (!m) { if (!unknownBuddies.includes(name)) unknownBuddies.push(name); continue; }
    if (m.id !== me.id && !buddies.includes(m)) buddies.push(m);
  }
  if (unknownBuddies.length) notes.push(R.buddyExcluded(unknownBuddies));

  const when = whenOf(W, whenText);
  if (!when.date && !NOW_RE.test(whenText)) fail(R.whenBad(W.bot)); // 일시를 적었는데 못 읽으면 실패('지금/방금' 류는 전송시각 의도이므로 유효)
  const parsed = parseWorkouts(workoutText);
  // 운동시간 칸에 '30분, 40분'(둘째 부분에 종류가 없어 type 오류)·'30분, 요가 40분' 처럼 여러 개 적은 경우
  if (parsed.items?.length > 1 || (parsed.error === 'type' && /[,/]/.test(form.dur))) fail(R.multi);
  if (parsed.error) fail(parseError(parsed, W.bot));
  const [w] = parsed.items;

  // 기록 키: 멱등 키(roomId+chatLogId) + 함께한 회원 id
  const targets = [me, ...buddies];
  const items = [];
  for (const m of targets) {
    const sourceKey = await sha256(`${ctx.base}${m === me ? '' : `\n${m.id}`}`);
    items.push({ memberId: m.id, workout_date: when.date ?? ctx.posted, workout_type: w.type, duration_minutes: w.minutes, source_key: sourceKey });
  }

  // 함께 운동 이중 등록: 같은 종류 기록이 다른 사람의 봇 명령으로 3시간 안에 이미 들어갔으면 넣지 않는다
  const buddyRows = await rows(
    db
      .prepare(
        `SELECT l.member_id, l.workout_type, l.workout_date, c.member_id AS by_id
         FROM bot_commands c, json_each(c.logs) j JOIN workout_logs l ON l.id = json_extract(j.value, '$.id')
         WHERE c.member_id <> ? AND c.command = 'register' AND l.member_id IN (SELECT value FROM json_each(?)) AND substr(l.workout_date, 1, 10) BETWEEN ? AND ?`,
      )
      .bind(me.id, JSON.stringify(targets.map((t) => t.id)), week.start_date, week.end_date),
  );
  const skippedBy = new Set();
  const fresh = items.filter((it) => {
    const hit = buddyRows.find((r) => r.member_id === it.memberId && r.workout_type === it.workout_type && Math.abs(msOf(r.workout_date) - msOf(it.workout_date)) <= BUDDY_WINDOW_MS);
    if (hit) skippedBy.add(hit.by_id);
    return !hit;
  });
  const { added } = fresh.length ? await importWorkoutLogs(db, week.year, week.month, week.week_number, fresh) : { added: [] }; // 내용 중복 검사 on: 같은 회원·같은 분·같은 종류는 한 번만
  ctx.logs = added.map((l) => ({ id: l.id, member_id: l.member_id, workout_type: l.workout_type, duration_minutes: l.duration_minutes, workout_date: l.workout_date }));

  const buddyNote = skippedBy.size ? [R.buddy([...skippedBy].map((id) => W.members.find((m) => m.id === id)?.name ?? '').join('·'))] : [];
  // 본인이 보낸 기록이 buddy-skip 이 아닌데도 하나도 안 들어갔으면(= 같은 분·종류 중복 또는 같은 메시지 재전송) 안내
  const dupNote = fresh.some((it) => it.memberId === me.id) && !added.some((l) => l.member_id === me.id) ? [R.dup] : [];
  // 본인 인증이 새로 안 들어갔으면(중복·전부 skip) 집계표 없이 사유만 답장한다
  if (!added.length) return [...notes, ...(dupNote.length ? dupNote : buddyNote.length ? buddyNote : [R.exists])].join('\n');
  const marks = new Map();
  for (const m of targets) {
    const mine = added.filter((l) => l.member_id === m.id);
    if (!mine.length) continue;
    const short = [...new Set(mine.filter((l) => MIN_OK[l.workout_type] && l.duration_minutes < MIN_OK[l.workout_type][0]).map((l) => `(${l.workout_type} ${MIN_OK[l.workout_type][1]} 미만)`))];
    marks.set(m.id, [' ✅', ...short].join(' '));
  }
  const allNotes = [...addedLines(W, added), ...notes, ...dupNote, ...buddyNote];
  return tally(W, marks, allNotes);
}

/** 걸음 인증 일시: 날짜 표현이 없으면 null, 오늘이면 전송시각, 지난 날짜는 그날 23:59(기존 수동 등록 방식). */
function stepsAt(W, dateText) {
  if (!dateText) return null;
  const { date } = whenOf(W, dateText); // 주 범위·마감·미래 검사
  if (!date) fail(R.stepsGuide(W.bot));
  const d = date.slice(0, 10);
  return d === W.ctx.posted.slice(0, 10) ? W.ctx.posted : `${d} 23:59:00`;
}

const STEPS_DATE_RE = /^(어제|그제|그저께|[일월화수목금토]요일|\d{1,2}[/.]\d{1,2}|\d{1,2}월\d{1,2}일)$/;

const stepsFromWords = ([first, ...more]) => {
  const dateWords = more.filter((w) => STEPS_DATE_RE.test(w));
  return { stepsText: first, place: more.filter((w) => !STEPS_DATE_RE.test(w)).join(' '), dateText: dateWords[0] ?? '', bad: dateWords.length > 1 };
};
const stepsFromForm = (form) => ({ stepsText: (form.steps || '').replace(/\s/g, ''), place: form.place || '', dateText: /^\s*(오늘)?\s*$/.test(form.when || '') || NOW_RE.test(form.when) ? '' : form.when });
const formBuddies = (form, bot) => String(form.buddies || '').split(/[\s,·]+/).map((n) => n.replace(/^@/, '').trim()).filter((n) => n && n !== bot);

/**
 * 여행지 걸음수 인증. 폼(걸음수·여행지·운동일시·운동버디) 또는 한 줄 /걸음인증 [걸음수] [여행지] [어제·요일·M/D] @버디.
 * 일시는 전송시각, 날짜를 주면 그날 23:59. 2만보 이상·그날의 유일한 기록 규칙은 importWorkoutLogs 의 assertStepsRules 가 지킨다.
 */
async function stepsCert(W, { stepsText, place: rawPlace, dateText, bad }, buddyNames = []) {
  const { db, ctx, me, week } = W;
  const steps = /^[\d,]+(보|걸음)?$/.test(stepsText ?? '') ? stepsOf(stepsText.replace(/걸음$/, '')) : null;
  if (steps === null) fail(R.stepsGuide(W.bot));
  if (steps < MIN_STEPS) fail(R.stepsLow(steps));
  const place = rawPlace.trim();
  if (!place || bad) fail(R.stepsGuide(W.bot));
  const at = stepsAt(W, dateText) ?? ctx.posted;
  const day = at.slice(0, 10);

  // 여행 버디(@이름): 같은 걸음수·여행지로 함께 등록. 비회원은 제외, 그날 이미 기록이 있는 버디는 건너뛴다(본인은 규칙 위반이면 실패)
  const notes = [];
  const buddies = [];
  const unknown = [];
  for (const name of buddyNames) {
    const m = W.match(name);
    if (!m) { if (!unknown.includes(name)) unknown.push(name); continue; }
    if (m.id !== me.id && !buddies.includes(m)) buddies.push(m);
  }
  if (unknown.length) notes.push(R.buddyExcluded(unknown));
  const busy = new Set(
    (await rows(db.prepare('SELECT DISTINCT member_id FROM workout_logs WHERE substr(workout_date, 1, 10) = ? AND member_id IN (SELECT value FROM json_each(?))').bind(day, JSON.stringify(buddies.map((b) => b.id))))).map((r) => r.member_id),
  );
  const skipped = buddies.filter((b) => busy.has(b.id));
  if (skipped.length) notes.push(R.stepsBuddySkip(skipped.map((b) => b.name).join('·'), md(day)));
  const targets = [me, ...buddies.filter((b) => !busy.has(b.id))];

  const items = [];
  for (const m of targets) {
    const source_key = await sha256(`${ctx.base}${m === me ? '' : `\n${m.id}`}`);
    items.push({ memberId: m.id, workout_date: at, workout_type: STEPS_TYPE, duration_minutes: 0, steps, place, source_key });
  }
  const { added } = await importWorkoutLogs(db, week.year, week.month, week.week_number, items);
  ctx.logs = added.map((l) => ({ id: l.id, member_id: l.member_id, workout_type: l.workout_type, duration_minutes: l.duration_minutes, workout_date: l.workout_date }));
  if (!added.some((l) => l.member_id === me.id)) return [...notes, R.exists].join('\n');
  const marks = new Map(added.map((l) => [l.member_id, ' ✅']));
  return tally(W, marks, [...addedLines(W, added), ...notes]);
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
 * 회원별 수정·삭제를 batchSaveWorkoutLogs 로(메모·슈퍼패스는 null = 유지, 낡은 값 덮어쓰기 방지). changes: Map(memberId → { updates, deletes }).
 * 슈퍼패스 규칙은 모든 회원을 먼저 검사해 하나라도 걸리면 아무것도 바꾸지 않는다.
 * releaseSuperPassFor=memberId(인증취소 전용): 그 회원 본인의 기록이 삭제로 0이 되면 차단 대신 super_pass 를 해제하고 진행(타인 몫은 기존 보호 유지). 해제했으면 그 회원 id 를 돌려준다.
 */
async function saveLogs({ db, week }, changes, { releaseSuperPassFor = null } = {}) {
  const released = new Set();
  for (const [memberId, { deletes }] of changes) {
    const rec = await db.prepare('SELECT super_pass FROM workout_records WHERE member_id = ? AND year = ? AND month = ? AND week_number = ?').bind(memberId, week.year, week.month, week.week_number).first();
    if (rec?.super_pass === 1 && deletes.length) {
      const left = await db
        .prepare('SELECT COUNT(*) AS n FROM workout_logs WHERE member_id = ? AND substr(workout_date, 1, 10) BETWEEN ? AND ? AND id NOT IN (SELECT value FROM json_each(?))')
        .bind(memberId, week.start_date, week.end_date, JSON.stringify(deletes))
        .first();
      if (releaseSuperPassFor === memberId && left.n < 1) {
        // 인증취소로 그 주 마지막 기록까지 지우면 슈퍼패스를 함께 해제한다(이후 batchSaveWorkoutLogs 가 super_pass=0 을 읽어 그대로 둠)
        await db.prepare('UPDATE workout_records SET super_pass = 0 WHERE member_id = ? AND year = ? AND month = ? AND week_number = ?').bind(memberId, week.year, week.month, week.week_number).run();
        released.add(memberId);
      } else {
        await assertSuperPassAvailable(db, memberId, week.year, week.month, week.week_number, left.n);
      }
    }
  }
  for (const [memberId, { updates, deletes }] of changes) {
    await batchSaveWorkoutLogs(db, memberId, week.year, week.month, week.week_number, [], updates, deletes, null, null);
  }
  return released;
}

async function cancel(W, n) {
  const { db, me, week } = W;
  const target = await pickLog(W, n);
  let ids = [target.id];
  let snaps = null;
  if (n === null) {
    // 자기 명령으로 만든 기록이면 그 명령의 기록 전부(함께한 회원 몫. 2.11.2 전 기록은 여러 날도)
    const cmd = await db
      .prepare("SELECT logs FROM bot_commands WHERE member_id = ? AND command = 'register' AND EXISTS (SELECT 1 FROM json_each(logs) WHERE json_extract(value, '$.id') = ?)")
      .bind(me.id, target.id)
      .first();
    if (cmd) {
      snaps = JSON.parse(cmd.logs);
      ids = snaps.map((s) => s.id);
    }
  }
  const snapById = new Map((snaps || []).map((s) => [s.id, s]));
  // 지울 기록은 DB 에서 회원·주 범위와 함께 다시 읽는다(batchSaveWorkoutLogs 의 DELETE 는 id 로만 지운다)
  const doomed = await rows(
    db
      .prepare('SELECT id, member_id, workout_type, duration_minutes, workout_date FROM workout_logs WHERE id IN (SELECT value FROM json_each(?)) AND substr(workout_date, 1, 10) BETWEEN ? AND ?')
      .bind(JSON.stringify(ids), week.start_date, week.end_date),
  );
  const changes = new Map();
  for (const l of doomed) {
    // 함께한 회원 몫은 그 회원이 생성 뒤 고쳤으면 지우지 않는다(태그한 사람의 취소가 남의 수정본을 지우지 않게)
    if (l.member_id !== me.id) {
      const s = snapById.get(l.id);
      if (s && !(s.workout_type === l.workout_type && num(s.duration_minutes) === num(l.duration_minutes) && s.workout_date === l.workout_date)) continue;
    }
    if (!changes.has(l.member_id)) changes.set(l.member_id, { updates: [], deletes: [] });
    changes.get(l.member_id).deletes.push(l.id);
  }
  const released = await saveLogs(W, changes, { releaseSuperPassFor: me.id });
  const notes = released.size ? [R.superPassReleased] : [];
  const buddies = [...changes.keys()].filter((id) => id !== me.id).map((id) => W.members.find((m) => m.id === id)?.name ?? '');
  if (buddies.length) notes.push(R.buddyCanceled(buddies.join('·')));
  return tally(W, new Map([...changes.keys()].map((id) => [id, ' ✅'])), notes);
}

async function edit(W, n, body, buddyNames) {
  if (buddyNames.length) fail(R.editOne(W.bot));
  const target = await pickLog(W, n);
  const when = whenOf(W, body);
  const words = when.rest.trim().split(/\s+/).filter(Boolean);
  const stepsWord = words.find((w) => /^[\d,]{4,}(보|걸음)?$/.test(w));
  if (target.steps != null && !stepsWord) fail(parseWorkouts(when.rest).error ? R.stepsGuide(W.bot) : R.editKind(W.bot));
  if (target.steps == null && stepsWord) fail(R.editKind(W.bot));
  let update;
  if (stepsWord) {
    // 걸음 인증: 걸음수·여행지(순서 무관, 여행지를 빼면 그대로). 2만보·그날 유일 규칙은 batchSaveWorkoutLogs 가 검사
    const steps = stepsOf(stepsWord.replace(/걸음$/, ''));
    if (steps < MIN_STEPS) fail(R.stepsLow(steps));
    const place = words.filter((w) => w !== stepsWord && !STEPS_DATE_RE.test(w)).join(' ') || target.place;
    const at = when.date ? stepsAt(W, body) : target.workout_date;
    update = { id: target.id, workout_date: at, steps, place };
  } else {
    const parsed = parseWorkouts(when.rest);
    if (parsed.error) fail(parseError(parsed, W.bot));
    if (parsed.items.length > 1) fail(R.editOne(W.bot));
    const [{ type, minutes }] = parsed.items;
    // 날짜 표현이 없으면 원래 운동 일시를 그대로 둔다
    update = { id: target.id, workout_date: when.date ?? target.workout_date, workout_type: type, duration_minutes: minutes };
  }
  await saveLogs(W, new Map([[W.me.id, { updates: [update], deletes: [] }]]));
  return tally(W, new Map([[W.me.id, ' ✅']]));
}

/**
 * 보낸 사람의 이번 주 슈퍼패스 사용 처리(super_pass=1). batchSaveWorkoutLogs 가 assertSuperPassAvailable 로
 * "그 주 1회 이상 + 월 1회" 를 검사해 throw 할 수 있다. 실패는 사유만, 성공은 (슈퍼패스) 표시된 집계표(이미 썼어도 멱등).
 */
async function superpass(W) {
  const { db, me, week } = W;
  try {
    await batchSaveWorkoutLogs(db, me.id, week.year, week.month, week.week_number, [], [], [], null, true);
  } catch (err) {
    const m = String(err.message);
    if (m.includes('운동 기록이 없')) fail(R.superPassNoWork);
    if (m.includes('이미')) fail(R.superPassUsed);
    fail(m.replace(/^\[슈퍼패스 정책 위반\]\s*/, ''));
  }
  return tally(W, new Map([[W.me.id, ' ✅']]));
}

/** 집계표(4-1): 회원들이 복붙하던 양식 그대로라 lastTally 가 읽는다. notes 는 첫 줄 아래에 붙인다. */
async function tally({ db, bot, week, members }, marks = new Map(), notes = []) {
  const records = await getRecordsByWeek(db, week.year, week.month, week.week_number);
  const counts = new Map(records.map((r) => [r.member_id, r.count]));
  const superPassed = new Set(records.filter((r) => r.super_pass).map((r) => r.member_id)); // 그 주 슈퍼패스 보유 회원
  // 화면 useStore.membersOfWeek 와 같은 기준: 그 주 end_date 까지 가입한 활성 회원
  const joined = (m) => {
    const d = toDateString(m.joined_at || m.created_at);
    return !d || d <= week.end_date;
  };
  return [
    weekHeader(week),
    ...notes,
    '',
    ...members.filter(joined).map((m) => `${m.name} :${counts.get(m.id) ? ` ${counts.get(m.id)}` : ''}${superPassed.has(m.id) ? ' (슈퍼패스)' : ''}${marks.get(m.id) ?? ''}`),
  ].join('\n');
}
