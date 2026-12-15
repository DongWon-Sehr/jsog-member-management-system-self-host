// 카카오톡 대화 내보내기(CSV: Date,User,Message) → 한 주의 운동 기록 후보. 브라우저에서만 돈다(대화 파일은 서버로 가지 않는다).
// 운동 종류·시간 규칙은 GAS 판 scripts/parse-kakao-chat.js 에서 가져왔다. 결과는 사람이 검수한 뒤 등록한다.
//
// - 보낸 날짜가 주 범위(start_date ~ end_date) 밖인 메시지는 버린다.
// - 운동 시간(workout_date)은 보낸 시각. "어제/목요일/12/10/오전에" 같은 말이 있으면 날짜만 그 날로, 시간은 비운다.
// - 사진만 있고 운동 글이 없으면 후보로만 보여 준다(기본 제외).
// - 중복: 같은 메시지(source_key = 보낸 시각+사람+내용의 SHA-256)와 같은 회원·같은 일시·같은 종류는 서버가 건너뛴다.
//   손으로 넣은 기록은 보통 실제 운동 시각이라 올린 시각과 다르다: 같은 날 같은 종류가 있으면 경고만 하고 기본 제외(하루 두 번도 있으니 막지는 않는다).

/** RFC4180: 따옴표 필드 안의 쉼표·""·줄바꿈. 행 객체 배열. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  text = String(text).replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header = [], ...body] = rows.filter((r) => r.some((v) => v !== ''));
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])));
}

// ---- 운동 종류·시간 (GAS 판과 같은 규칙) ----

export const WORKOUT_TYPES = [
  ['등산', ['등산', '등반', '둘레길', '마실길', '산행']],
  ['러닝', ['러닝', '런닝', '트밀', '트레드밀', '런데이', '달리기', '조깅', '걷뛰', '인터벌', '마라톤', '뜀박질', '뛈박질', '뛰뛰', '나이키런', '페메', '런']],
  ['걷기', ['걷기', '산책', '워킹', '플로깅', '등산', '하이킹', '트래킹', '트레킹', '스텝밀']],
  ['요가', ['요가', '하타', '빈야사', '아쉬탕가']],
  ['클라이밍', ['클라이밍', '클밍', '볼더링', '클라이민', '망클']],
  ['수영', ['수영', '아쿠아', '다이빙']],
  ['사이클', ['자전거', '사이클', '싸이클', '스피닝', '라이딩', '자장구', '따릉이']],
  ['필라테스', ['필라테스', '필테', '필리테스']],
  ['크로스핏', ['크로스핏', '크핏', '크오스핏', '서킷']],
  ['테니스', ['테니스', '새태', '밤테', '금밤태']],
  ['SNPE', ['snpe']],
  ['F45', ['f45']],
  ['점핑', ['점핑']],
  ['헬스', ['헬스', '핼스', '헹스', '헬사', '피트니스', '웨이트', 'pt', '피티', '하체', '상체', '어깨', '가슴', '등', '머신', '로잉', '홈트', '기구', '근력', '유산소', '인클라인', '복근', '전신', '천계', '천국의계단']],
  ['스쿼시', ['스쿼시']], ['배드민턴', ['배드민턴']], ['풋살', ['풋살', '축구']], ['농구', ['농구']],
  ['발레', ['발레']], ['댄스', ['춤', '댄스', '줌바']], ['골프', ['골프']], ['탁구', ['탁구']],
  ['볼링', ['볼링']], ['스케이트', ['스케이트', '스키']],
  ['복싱', ['복싱', '주짓수', '검도', '사브르', '펜싱']],
  ['재활', ['재활', '재홯', '번지', '피지오']],
];

const DISTANCE_ONLY_RE = /^\d+(?:\.\d+)?\s*(?:km|k|키로|킬로)$/i;
const CHATTER_RE = /인정|쳐주|해주시|예정|담에|측정|끝난|계신|미쵸|조지|늦춘|이었|되겠|채워|고고|패스|린정|꺼질|못꼈|날라|어떠신|합미다|이면|환급/;
const VERB_TAIL_RE = /\s*(했|하|탔|뛰|걸|찍|밟|타)\S{0,8}$/;
const VERB_TYPE = [[/걸/, '걷기'], [/뛰/, '러닝'], [/탔/, '사이클']];
const TRAILING_JUNK_RE = /[^가-힣A-Za-z0-9)]+$/;
export const UNKNOWN_TYPE = '기타(알수없음)';
const KOREAN_HOURS = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 };
const DURATION_RE = /(?:(\d+(?:\.\d+)?)\s*(?:시간|h|H)\s*(?:(\d{1,3})\s*분)?|(\d{1,3})\s*분)\s*(반)?/;

function classifyWorkout(text) {
  const compact = text.toLowerCase().replace(/\s+/g, '');
  if (!compact) return null;
  if (DISTANCE_ONLY_RE.test(compact)) return '러닝';
  for (const [canonical, keywords] of WORKOUT_TYPES) if (keywords.some((k) => compact.includes(k))) return canonical;
  return null;
}

function classifyFromText(text) {
  const trimmed = text.trim();
  const verb = VERB_TAIL_RE.exec(trimmed);
  const stripped = trimmed.replace(VERB_TAIL_RE, '').replace(/[.,~!/()]+/g, ' ').trim();
  // 동사 꼬리 떼기가 단어 속 글자를 먹을 수 있어("하타요가"의 '하') 원문으로도 본다
  const type = classifyWorkout(stripped) ?? classifyWorkout(trimmed.replace(/[.,~!/()]+/g, ' '));
  if (type) return type;
  if (verb) return VERB_TYPE.find(([p]) => p.test(verb[1]))?.[1] ?? null;
  return null;
}

/**
 * 한 줄 인증 글 → { type, minutes|null, doubt }, 인증이 아니면 null.
 * 시간(분)을 적었으면 긴 글·잡담 같은 글도 후보로 올리고 doubt 에 이유를 남긴다(검수 때 지운다).
 * 시간이 없으면 짧고 잡담이 아닌 글만 본다(운동 낱말만으로는 대화와 구분이 안 된다).
 */
function normalizeCert(rawMessage) {
  let text = rawMessage.trim().replace(TRAILING_JUNK_RE, '');
  // 글 끝의 "헬스2시", "두시반", 오타 "헬스2시란" 은 시간. 시각은 "2시에", "7시쯤", "7시 헬스" 처럼 쓴다
  text = text.replace(/(\d+(?:\.\d+)?|한|두|세|네|다섯)\s*시(\s*반|[가-힣](?<![에쯤경]))?$/, (_, n, tail) => `${n}시간${tail?.includes('반') ? ' 반' : ''}`);
  for (const [word, digit] of Object.entries(KOREAN_HOURS)) text = text.replace(new RegExp(`${word}\\s*시간`, 'g'), `${digit}시간`);
  text = text.replace(/[뷴븐]/g, '분');
  // 날짜 표현은 분류를 헷갈리게 하므로 떼고 본다(목요일 → '목', 12/10 → 숫자)
  return text.replace(DATE_PHRASE_RE, ' ');
}

const minutesOf = (d) => Math.round((d[1] ? Number(d[1]) : 0) * 60 + Number(d[2] || d[3] || 0) + (d[4] ? 30 : 0));

export function parseCertification(rawMessage) {
  const text = normalizeCert(rawMessage.split('\n')[0]); // 여러 줄이면 첫 줄만 본다
  const firstLine = rawMessage.split('\n')[0];
  const chatter = CHATTER_RE.test(text) || firstLine.length > 60;
  const duration = DURATION_RE.exec(text);
  if (!duration) {
    const type = chatter ? null : classifyFromText(text);
    return type ? { type, minutes: null, doubt: '' } : null;
  }
  const total = minutesOf(duration);
  const rest = text.slice(0, duration.index) + ' ' + text.slice(duration.index + duration[0].length);
  const type = classifyFromText(rest);
  const minutes = total >= 5 && total <= 300 ? total : null;
  const doubts = [];
  if (!type) doubts.push('종류 모름');
  if (chatter || (!type && (total < 20 || rest.replace(/[^가-힣A-Za-z]/g, '').length > 8))) doubts.push('대화일 수 있음');
  return { type: type || UNKNOWN_TYPE, minutes, doubt: doubts.join(' · ') };
}

// ---- 날짜 표현 ----

const WEEKDAYS = '일월화수목금토';
const DATE_PHRASE_RE = /(어제|그제|그저께|[일월화수목금토](?:요일|욜)|\d{1,2}\s*[/.]\s*\d{1,2}(?![\d.]*\s*(?:시|h|H|분))|\d{1,2}\s*월\s*\d{1,2}\s*일|오전|아침|새벽|점심|낮에|아까)(?:에|에는|꺼|거|것)?/g;

/** 'YYYY-MM-DD' + n일 (시간대 영향 없게 UTC 로 계산). */
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * 글 안의 날짜 표현 → { date, label } (시간은 모름). 주 범위를 벗어나면 무시. 없으면 null.
 * 오전/아침/아까 같은 말은 "보낸 날 이전 시각에 했다"는 뜻이라 날짜는 그대로, 시간만 비운다.
 */
export function dateHint(text, postedDate, week) {
  const inWeek = (d) => d >= week.start_date && d <= week.end_date;
  const pick = (date, label) => (inWeek(date) ? { date, label } : null);
  let m;
  if (/그제|그저께/.test(text)) return pick(addDays(postedDate, -2), '그제');
  if (/어제/.test(text)) return pick(addDays(postedDate, -1), '어제');
  if ((m = /([일월화수목금토])(?:요일|욜)/.exec(text))) {
    const back = (weekdayOf(postedDate) - WEEKDAYS.indexOf(m[1]) + 7) % 7;
    return pick(addDays(postedDate, -back), `${m[1]}요일`);
  }
  // "1.5시간", "5.5km" 는 날짜가 아니다
  if ((m = /(\d{1,2})\s*(?:[/.]|월)\s*(\d{1,2})(?![\d.]*\s*(?:시|h|H|분|k|K|키로|킬로))\s*일?/.exec(text))) {
    const mm = Number(m[1]);
    const dd = Number(m[2]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      const year = Number(postedDate.slice(0, 4)) - (mm > Number(postedDate.slice(5, 7)) ? 1 : 0);
      return pick(`${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`, `${mm}/${dd}`);
    }
  }
  if ((m = /오전|아침|새벽|점심|낮에|아까/.exec(text))) return { date: postedDate, label: m[0] };
  return null;
}

/**
 * "수목 헬스", "월수금" 처럼 요일을 붙여 쓴 여러 날 → [{ date, label }] (2일 이상). 아니면 [].
 * 각 요일은 주(week) 안의 그 요일 날짜로 고정한다. 수요일에 "월수금" 이면 금은 이번 주 금요일(미래)이라,
 * "지난주 마감" 이 아니라 호출하는 쪽의 미래 검사에 걸린다(월수금 중간 전송 버그 수정).
 */
export function multiDayHints(text, postedDate, week) {
  const m = /(?<![가-힣])([일월화수목금토]{2,4})(?:요일|욜)?(?![가-힣])/.exec(text);
  if (!m || new Set(m[1]).size !== m[1].length) return [];
  const startDow = weekdayOf(week.start_date);
  const days = [...m[1]].map((d) => ({ date: addDays(week.start_date, (WEEKDAYS.indexOf(d) - startDow + 7) % 7), label: m[1] }));
  return days.every((d) => d.date >= week.start_date && d.date <= week.end_date) ? days : [];
}

// ---- 사람 ----

const purify = (s) => String(s ?? '').replace(/[^\wㄱ-힣]/g, '');

/** 이름 앞 아이콘(이모지 등 글자가 아닌 부분). '🍷김준호' → '🍷'. */
const iconOf = (s) => String(s ?? '').trim().match(/^[^\wㄱ-힣]*/)[0];

/**
 * 대화방 이름 → 회원. 아이콘 + 이름으로 본다: 완전히 같으면 그 회원, 아니면 아이콘이 같고 이름이 한쪽에 포함(성 유무: 🍷김준호 ↔ 🍷준호)되는 회원이 하나뿐일 때.
 * 아이콘이 없는 이름은 글자가 완전히 같을 때만. fuzzy=false 면 정확히 같을 때만(인증봇: 🍷나 가 🍷회원나 로 잘못 붙지 않게).
 */
export function memberMatcher(members, fuzzy = true) {
  const exact = new Map(members.map((m) => [String(m.name).trim(), m]));
  return (user) => {
    const found = exact.get(String(user).trim());
    if (found) return found;
    if (!fuzzy) return null;
    const icon = iconOf(user);
    const u = purify(user);
    if (!u) return null;
    const near = members.filter((m) => {
      const n = purify(m.name);
      if (!n || iconOf(m.name) !== icon) return false;
      return icon ? u.includes(n) || n.includes(u) : u === n;
    });
    return near.length === 1 ? near[0] : null;
  };
}

/** 글에 이름이 나온 다른 회원들(함께 운동: "회원A 회원B 헬스70분"). 이름 두 글자 이상만. */
const mentionedMembers = (text, members, author) =>
  members.filter((m) => m.id !== author?.id && purify(m.name).length >= 2 && text.includes(purify(m.name)));

// ---- 집계표(복붙 현황) ----

const ENTRY_RE = /^(.{1,20}?)\s*[:：]\s*(\d{0,2})/;

/** 주 범위 안 마지막 집계표 메시지 → { 회원 id: 횟수 }. 없으면 null. */
export function lastTally(rows, matchMember) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const lines = rows[i].Message.split('\n');
    if (!/주\s*차/.test(lines[0]) || lines.length < 3) continue;
    const tally = {};
    for (const line of lines.slice(1)) {
      const e = ENTRY_RE.exec(line.trim());
      const member = e && matchMember(e[1]);
      if (member) tally[member.id] = e[2] === '' ? 0 : Number(e[2]);
    }
    if (Object.keys(tally).length) return tally;
  }
  return null;
}

// ---- 인증봇 한 줄 명령(server/services/bot.js, docs/kakao-bot.md 2장) ----

/** '@닉네임' 을 모두 떼어 낸다(닉네임은 공백 전까지). → { names, rest } */
export function stripMentions(text) {
  const names = [];
  const rest = String(text).replace(/@(\S+)/g, (_, n) => { names.push(n); return ' '; }).replace(/\s+/g, ' ').trim();
  return { names, rest };
}

const CLOCK_RE = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/;
const MERIDIEM = { 오전: 0, 새벽: 0, 아침: 0, 오후: 12, 저녁: 12, 밤: 12, 낮: 12, 점심: 12 };
// 한글 시각. "헬스2시"(2시간)는 글자에 붙어 있어(lookbehind) 안 잡고, "2시간"도 시(?!간) 로 뺀다
const KO_CLOCK_RE = /(오전|오후|새벽|아침|저녁|밤|낮|점심)?\s*(?<![가-힣:\d])([01]?\d|2[0-3])\s*시(?!간)(?:\s*반|\s*([0-5]?\d)\s*분)?/;
const cut = (text, m) => `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();

/**
 * 시각 → { time:'HH:MM', rest, ambiguous }. 콜론(20:40)·한글("오후 8시40분", "저녁 7시", "8시반", "8시") 모두.
 * 오전/오후/저녁/아침/낮 등 수식어가 없는 1~12시는 ambiguous=true(AM/PM 모호) → whenOf 가 기준시각으로 해석한다.
 * "헬스2시"(=2시간)처럼 운동 시간은 시각으로 보지 않는다.
 */
export function clockTime(text) {
  const c = CLOCK_RE.exec(text);
  if (c) return { time: `${c[1].padStart(2, '0')}:${c[2]}`, rest: cut(text, c), ambiguous: false };
  const m = KO_CLOCK_RE.exec(text);
  if (!m) return { time: '', rest: text, ambiguous: false };
  const h = Number(m[2]);
  const min = m[0].includes('반') ? 30 : Number(m[3] || 0);
  const mer = m[1] ? MERIDIEM[m[1]] : null;
  const ambiguous = mer === null && h >= 1 && h <= 12;
  const hour = mer === null ? h % 24 : (h % 12) + mer; // 수식어 있으면 그 말대로 12→24
  return { time: `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`, rest: cut(text, m), ambiguous };
}

/**
 * 구조화 인증 폼 → { when, type, dur, title } (종류·시간이 둘 다 있을 때만, 아니면 null). 라벨 줄은 순서 무관.
 *   @봇 운동인증
 *   - 운동일시: 어제 07:30   (없거나 해석 불가면 전송시각)
 *   - 운동종류: 헬스, 러닝   (여러 개여도 한 번. 기록 종류는 처음 것)
 *   - 운동시간: 70분
 *   - 같이한 사람: @회원나   (@멘션은 호출하는 쪽이 stripMentions 로 따로 뽑는다)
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
  }
  return field.type && field.dur ? field : null;
}

const DURATION_ALL_RE = new RegExp(DURATION_RE.source, 'g');
// ',' 와 '/' 로 나눈다. 숫자 사이 '/' 는 날짜(12/14)라 나누지 않는다
const PART_SPLIT_RE = /\s*(?:,|(?<!\d)\/|\/(?!\d))\s*/;

function workoutPiece(raw) {
  const text = normalizeCert(raw);
  const durations = [...text.matchAll(DURATION_ALL_RE)];
  return { durations: durations.length, minutes: durations.reduce((sum, d) => sum + minutesOf(d), 0), type: classifyFromText(text.replace(DURATION_ALL_RE, ' ')) };
}

/**
 * 여러 운동 규칙: '+' 로 이은 것은 1회(시간 합산, 종류는 처음 쓴 운동). ',' '/' 로 나누고 부분마다 시간이 있으면 부분마다 1회,
 * 시간이 한 곳에만 있으면 '+' 와 같다. 띄어쓰기로만 이은 여러 시간, "2번" 같은 횟수 표현은 거부.
 * → { items: [{ type, minutes }] } | { error: 'count'|'multi'|'minutes'|'type', text? }
 */
export function parseWorkouts(text) {
  if (/\d+\s*번(?!째)/.test(text)) return { error: 'count' }; // '2번째'(순서 표현)는 횟수로 보지 않는다
  const parts = text.split(PART_SPLIT_RE).filter((p) => p.trim());
  const timed = parts.filter((p) => workoutPiece(p).durations > 0).length;
  if (timed >= 2 && timed < parts.length) return { error: 'multi' };
  const items = [];
  for (const unit of timed >= 2 ? parts : [parts.join('+')]) {
    const pieces = unit.split('+').map(workoutPiece);
    if (pieces.some((p) => p.durations > 1)) return { error: 'multi' };
    const minutes = pieces.reduce((sum, p) => sum + p.minutes, 0);
    if (minutes < 5 || minutes > 300) return { error: 'minutes' };
    const type = pieces.find((p) => p.type)?.type;
    if (!type) return { error: 'type', text: unit.trim() };
    items.push({ type, minutes });
  }
  return { items };
}

// ---- 본체 ----

const HINT_BEFORE_MS = 30 * 60 * 1000;
const HINT_AFTER_MS = 10 * 60 * 1000;
const PHOTO_WINDOW_MS = 15 * 60 * 1000;
const isPhoto = (msg) => /^(Photo|사진|Photos|\d+ photos|사진 \d+장)$/i.test(msg.trim());
// 인증봇이 방에 쓴 답장(집계표·안내·내역)은 가져오기에서 뺀다
const isBotReply = (msg) => /^(@|💨|⚠️|ℹ️|💤|❓|📋|사용법:|\d+\)\s)/.test(String(msg).trim());
const msOf = (date) => Date.parse(date.replace(' ', 'T') + 'Z');

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 기존 기록과 같은 운동인가: 같은 회원·같은 일시(분까지, 시간 없으면 날짜)·같은 종류. */
export const sameWorkoutKey = (memberId, workoutDate, type) => `${memberId}|${String(workoutDate).trim().slice(0, 16)}|${String(type).trim()}`;

/**
 * @param {string} text 대화 CSV
 * @param {{start_date: string, end_date: string}} week
 * @param {Array} members 회원 목록(store.members)
 * @param {Array} existingLogs 이미 등록된 운동 기록(store.workoutLogs)
 * @returns {Promise<{ rows: Array, tally: object|null, total: number, inWeek: number }>}
 */
export async function parseChat(text, week, members, existingLogs = []) {
  const all = parseCsv(text).filter((r) => r.Date && r.User !== undefined && r.Message !== undefined);
  const chat = all.filter((r) => {
    const d = r.Date.slice(0, 10);
    return d >= week.start_date && d <= week.end_date;
  });
  const matchMember = memberMatcher(members);
  const importedKeys = new Set(existingLogs.map((l) => l.source_key).filter(Boolean));
  const existingWorkouts = new Set(existingLogs.map((l) => sameWorkoutKey(l.member_id, l.workout_date, l.workout_type)));
  const existingDays = new Set(existingLogs.map((l) => sameWorkoutKey(l.member_id, String(l.workout_date).slice(0, 10), l.workout_type)));

  const byUser = new Map();
  for (const r of chat) {
    if (!byUser.has(r.User)) byUser.set(r.User, []);
    byUser.get(r.User).push({ ...r, ms: msOf(r.Date), cert: isPhoto(r.Message) || isBotReply(r.Message) ? null : parseCertification(r.Message) });
  }

  const candidates = [];
  for (const [user, msgs] of byUser) {
    const member = matchMember(user);
    const certTimes = msgs.filter((m) => m.cert).map((m) => m.ms);
    for (const m of msgs) {
      const photoOnly = !m.cert && isPhoto(m.Message) && !certTimes.some((t) => Math.abs(t - m.ms) <= PHOTO_WINDOW_MS);
      if (!m.cert && !photoOnly) continue;
      // 연달아 올린 사진은 하나로
      if (photoOnly && candidates.some((c) => c.user === user && c.photoOnly && m.ms - c.m.ms <= PHOTO_WINDOW_MS)) continue;
      const postedDate = m.Date.slice(0, 10);
      const nearby = msgs.filter((o) => o !== m && !o.cert && !isPhoto(o.Message) && !isBotReply(o.Message) && !o.Message.includes('\n') && o.ms >= m.ms - HINT_BEFORE_MS && o.ms <= m.ms + HINT_AFTER_MS);
      const hint = dateHint(m.Message, postedDate, week) || nearby.map((o) => dateHint(o.Message, postedDate, week)).find(Boolean) || null;
      // "수목 50분 헬스" 는 수·목 이틀치: 날마다 한 행
      const days = m.cert ? multiDayHints(m.Message, postedDate, week) : [];
      for (const h of days.length ? days : [hint]) {
        const day = days.length ? h.date : '';
        candidates.push({ m, user, member, photoOnly, hint: h, day });
        if (m.cert) for (const buddy of mentionedMembers(m.Message, members, member)) candidates.push({ m, user, member: buddy, photoOnly, hint: h, day, with: member?.name || user });
      }
    }
  }

  const rows = [];
  for (const { m, user, member, photoOnly, hint, day, with: withName } of candidates.sort((a, b) => a.m.ms - b.m.ms)) {
    // 함께 운동한 사람·여러 날 행은 같은 메시지라도 따로 등록되도록 키에 회원·날짜를 붙인다
    const sourceKey = await sha256(`${m.Date}\n${m.User}\n${m.Message}${withName ? `\n${member.id}` : ''}${day ? `\n${day}` : ''}`);
    const date = hint ? hint.date : m.Date.slice(0, 10);
    const time = hint ? '' : m.Date.slice(11, 16);
    const type = m.cert?.type || '';
    const imported = importedKeys.has(sourceKey);
    const exists = Boolean(member && type && existingWorkouts.has(sameWorkoutKey(member.id, time ? `${date} ${time}` : date, type)));
    const sameDay = !exists && Boolean(member && type && existingDays.has(sameWorkoutKey(member.id, date, type)));
    rows.push({
      id: sourceKey,
      source_key: sourceKey,
      included: !imported && !exists && !sameDay && !photoOnly && Boolean(member),
      memberId: member?.id || '',
      chatUser: user,
      date,
      time,
      type,
      minutes: m.cert?.minutes ?? null,
      doubt: m.cert?.doubt || '',
      message: m.Message,
      postedAt: m.Date,
      ms: m.ms,
      photoOnly,
      hintLabel: hint?.label || '',
      withName: withName || '',
      imported,
      exists,
      sameDay,
    });
  }
  return { rows: rows.map(({ ms, ...r }) => r), tally: lastTally(chat, matchMember), total: all.length, inWeek: chat.length };
}
