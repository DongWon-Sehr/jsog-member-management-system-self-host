import assert from 'node:assert/strict';
import test from 'node:test';
import { clockTime, dateHint, lastTally, memberMatcher, multiDayHints, parseCertification, parseChat } from '../src/composables/kakaoChat.js';

const members = [
  { id: 'jw', name: '😾민수' },
  { id: 'hw', name: '🐶지은' },
  { id: 'cj', name: '🍷준호' },
  { id: 'hj', name: '🌴서연' },
];
const week = { start_date: '2026-11-30', end_date: '2026-12-06' };
const csv = (rows) => '﻿Date,User,Message\n' + rows.map((r) => r.map((v) => `"${v.replaceAll('"', '""')}"`).join(',')).join('\n');

const CHAT = csv([
  ['2026-11-29 23:00:00', '😾민수', '헬스 50분'], // 주 범위 밖
  ['2026-12-01 22:20:00', '😾민수', 'Photo'],
  ['2026-12-01 22:23:00', '😾민수', '헬스 100분'],
  ['2026-12-02 21:00:00', '🐶지은', '수욜-지은 민수 헬스 1시간'],
  ['2026-12-03 09:00:00', '🍷김준호', '어제 러닝 5km 30분'],
  ['2026-12-04 18:00:00', '😾민수', '오전에 수영 40분'],
  ['2026-12-05 10:00:00', '🌴서연', 'Photo'],
  ['2026-12-05 10:01:00', '🌴서연', 'Photo'],
  ['2026-12-05 12:00:00', '🐶지은', '목요일 인증 깜빡했어요'],
  ['2026-12-05 12:01:00', '🐶지은', '요가 60분'],
  ['2026-12-05 13:00:00', '😾민수', '오늘 날씨 좋네요'],
  ['2026-12-06 22:00:00', '😾민수', '💨 2026년 12-1 주차 (11/30-12/6)\n- 인증사진 올리기\n\n😾민수 : 3\n🐶지은 : 2\n🍷준호 : 1\n🌴서연 : 1'],
  ['2026-12-07 08:00:00', '😾민수', '헬스 60분'], // 주 범위 밖
]);

test('운동 글 파싱: 종류·분, 잡담은 아님', () => {
  assert.deepEqual(parseCertification('헬스2시간'), { type: '헬스', minutes: 120, doubt: '' });
  assert.deepEqual(parseCertification('헬스2시'), { type: '헬스', minutes: 120, doubt: '' });
  assert.deepEqual(parseCertification('헬스2시란'), { type: '헬스', minutes: 120, doubt: '' });
  assert.deepEqual(parseCertification('헬스 2시에'), { type: '헬스', minutes: null, doubt: '' });
  assert.deepEqual(parseCertification('러닝 한시반!'), { type: '러닝', minutes: 90, doubt: '' });
  assert.deepEqual(parseCertification('2시에 헬스 60분'), { type: '헬스', minutes: 60, doubt: '' });
  assert.deepEqual(parseCertification('요가 1.5시간'), { type: '요가', minutes: 90, doubt: '' });
  assert.deepEqual(parseCertification('하타요가 70분'), { type: '요가', minutes: 70, doubt: '' });
  assert.deepEqual(parseCertification('월욜 운동 50분'), { type: '기타(알수없음)', minutes: 50, doubt: '종류 모름' });
  assert.deepEqual(parseCertification('프리다이빙 강습 2시간'), { type: '수영', minutes: 120, doubt: '' });
  assert.equal(parseCertification('5분 더 하고 올게요').doubt, '종류 모름 · 대화일 수 있음');
  assert.equal(parseCertification('그래도 운동 30분 하셨으면 카운팅 하시죠').doubt, '종류 모름 · 대화일 수 있음');
  assert.deepEqual(parseCertification('우면산 등산 1시간'), { type: '등산', minutes: 60, doubt: '' });
  assert.deepEqual(parseCertification('헬스 60븐'), { type: '헬스', minutes: 60, doubt: '' });
  assert.deepEqual(parseCertification('필라테스'), { type: '필라테스', minutes: null, doubt: '' });
  assert.equal(parseCertification('오늘 날씨 좋네요'), null);
  assert.equal(parseCertification('환급 계좌 알려주세요'), null);
});

test('clockTime: 콜론·한글 시각, 수식어 12→24, 맨 시각은 ambiguous, 운동 시간(헬스2시)은 제외', () => {
  const t = (text) => ({ time: clockTime(text).time, ambiguous: clockTime(text).ambiguous });
  assert.deepEqual(t('20:40'), { time: '20:40', ambiguous: false }); // 콜론은 모호하지 않음
  assert.deepEqual(t('8시40분'), { time: '08:40', ambiguous: true }); // 맨 시각 baseAM + 모호
  assert.deepEqual(t('8시 40분'), { time: '08:40', ambiguous: true });
  assert.deepEqual(t('8시'), { time: '08:00', ambiguous: true });
  assert.deepEqual(t('8시반'), { time: '08:30', ambiguous: true });
  assert.deepEqual(t('오후 8시40분'), { time: '20:40', ambiguous: false }); // 수식어 우선
  assert.deepEqual(t('저녁 7시'), { time: '19:00', ambiguous: false });
  assert.deepEqual(t('아침 8시'), { time: '08:00', ambiguous: false });
  assert.deepEqual(t('오전 12시'), { time: '00:00', ambiguous: false });
  assert.deepEqual(t('오후 12시'), { time: '12:00', ambiguous: false });
  assert.deepEqual(t('낮 2시'), { time: '14:00', ambiguous: false });
  assert.deepEqual(t('15시'), { time: '15:00', ambiguous: false }); // 24시간제는 모호하지 않음
  assert.equal(clockTime('헬스2시').time, ''); // 운동 시간(2시간)은 시각이 아님
  assert.equal(clockTime('요가 1.5시간').time, '');
  assert.equal(clockTime('8시40분 헬스').rest, '헬스'); // 시각은 rest 에서 제거
});

test('날짜 표현: 어제·그제·요일·M/D·오전(시간만 모름), 주 밖이면 무시', () => {
  assert.deepEqual(dateHint('어제 헬스', '2026-12-03', week), { date: '2026-12-02', label: '어제' });
  assert.deepEqual(dateHint('그저께 요가', '2026-12-03', week), { date: '2026-12-01', label: '그제' });
  assert.deepEqual(dateHint('목욜 러닝', '2026-12-05', week), { date: '2026-12-03', label: '목요일' });
  assert.deepEqual(dateHint('12/1 수영', '2026-12-05', week), { date: '2026-12-01', label: '12/1' });
  assert.deepEqual(dateHint('오전에 수영', '2026-12-04', week), { date: '2026-12-04', label: '오전' });
  assert.equal(dateHint('어제 헬스', '2026-11-30', week), null);
  assert.equal(dateHint('헬스 50분', '2026-12-04', week), null);
});

test('회원 매칭: 아이콘 + 이름, 성이 붙어도 아이콘이 같으면', () => {
  const match = memberMatcher(members);
  assert.equal(match('🍷김준호')?.id, 'cj');
  assert.equal(match('🍷준호')?.id, 'cj');
  assert.equal(match('김준호'), null);
  assert.equal(match('🐱준호'), null);
});

test('한 주 대화 → 후보: 범위 밖 버림, 시간 없는 날짜 추정, 함께 운동, 사진만, 집계표', async () => {
  const { rows, tally, total, inWeek } = await parseChat(CHAT, week, members);
  assert.equal(total, 13);
  assert.equal(inWeek, 11);
  const view = rows.map((r) => [r.memberId, r.date, r.time, r.type, r.minutes, r.included, [r.hintLabel, r.withName, r.photoOnly ? '사진만' : ''].filter(Boolean).join(' ')]);
  assert.deepEqual(view, [
    ['jw', '2026-12-01', '22:23', '헬스', 100, true, ''],
    ['hw', '2026-12-02', '', '헬스', 60, true, '수요일'],
    ['jw', '2026-12-02', '', '헬스', 60, true, '수요일 🐶지은'],
    ['cj', '2026-12-02', '', '러닝', 30, true, '어제'],
    ['jw', '2026-12-04', '', '수영', 40, true, '오전'],
    ['hj', '2026-12-05', '10:00', '', null, false, '사진만'],
    ['hw', '2026-12-03', '', '요가', 60, true, '목요일'],
  ]);
  assert.deepEqual(tally, { jw: 3, hw: 2, cj: 1, hj: 1 });
  assert.equal(new Set(rows.map((r) => r.source_key)).size, rows.length);
  assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.source_key)));
});

test('lastTally: 집계표 맨 앞에 @발신자 접두어가 붙어도 "주차" 줄을 찾아 읽는다', () => {
  const match = memberMatcher(members);
  const prefixed = { Message: '@동원\n💨 2026년 12-1 주차 (11/30-12/6)\n😾민수 : 1 ✅\n🐶지은 : 2' };
  assert.deepEqual(lastTally([prefixed], match), { jw: 1, hw: 2 });
  // 접두어 없는 집계표도 그대로
  const plain = { Message: '💨 2026년 12-1 주차 (11/30-12/6)\n😾민수 : 3\n🐶지은 : 0' };
  assert.deepEqual(lastTally([plain], match), { jw: 3, hw: 0 });
});

test('이미 있는 기록: 같은 메시지는 등록됨, 같은 일시·운동은 제외, 같은 날 같은 운동은 경고(기본 제외)', async () => {
  const first = await parseChat(CHAT, week, members);
  const existing = [
    { member_id: 'jw', workout_date: '2026-12-01 22:23:00', workout_type: '헬스', source_key: first.rows[0].source_key },
    { member_id: 'cj', workout_date: '2026-12-02', workout_type: '러닝', source_key: null },
    { member_id: 'jw', workout_date: '2026-12-04 07:00:00', workout_type: '수영', source_key: null },
  ];
  const { rows } = await parseChat(CHAT, week, members, existing);
  const by = (member, type) => rows.find((r) => r.memberId === member && r.type === type);
  assert.deepEqual([by('jw', '헬스').imported, by('jw', '헬스').included], [true, false]);
  assert.deepEqual([by('cj', '러닝').exists, by('cj', '러닝').included], [true, false]);
  assert.deepEqual([by('jw', '수영').sameDay, by('jw', '수영').included], [true, false]);
  assert.equal(by('hw', '요가').included, true);
});

test('가져오기: 인증봇이 쓴 답장(집계표·안내·내역)은 후보로 올리지 않는다', async () => {
  const chat = csv([
    ['2026-12-01 10:00:00', '😾민수', '헬스 60분'],
    ['2026-12-01 10:01:00', '인증봇', '💨 2026년 12-1 주차 (11/30-12/06)\n- 인증: @인증봇 헬스 70분\n\n😾민수 : 1 ✅'],
    ['2026-12-01 10:02:00', '인증봇', '사용법: @인증봇 헬스 70분 · @인증봇 취소'],
    ['2026-12-01 10:03:00', '인증봇', '1) 12/1 헬스 60분'],
    ['2026-12-01 10:04:00', '인증봇', 'ℹ️ 이미 등록된 기록이에요.'],
    ['2026-12-01 10:05:00', '인증봇', '🌿 이번 주는 휴식주예요. 헬스 60분'],
  ]);
  const { rows } = await parseChat(chat, week, members);
  // 봇 답장은 어느 것도 운동 후보가 아니다. 회원의 '헬스 60분' 한 건만.
  assert.deepEqual(rows.map((r) => [r.chatUser, r.type]), [['😾민수', '헬스']]);
});

test('여러 날 한 번에: "수목" 은 그 주 수·목 이틀(전송 요일과 무관하게 주에 고정)', async () => {
  const wk = { start_date: '2026-11-30', end_date: '2026-12-06' };
  assert.deepEqual(multiDayHints('수목 50분 헬스', '2026-12-04', wk).map((d) => d.date), ['2026-12-02', '2026-12-03']);
  assert.deepEqual(multiDayHints('수요일 헬스', '2026-12-04', wk), []); // 한 요일은 여러 날이 아니다
  // 월요일(주 시작)에 "수목" 을 써도 그 주 수·목으로 본다(지난주로 보던 예전 동작과 달라졌다 — 월수금 중간 전송 버그 수정)
  assert.deepEqual(multiDayHints('헬스 수목', '2026-11-30', wk).map((d) => d.date), ['2026-12-02', '2026-12-03']);
  const csv = 'Date,User,Message\n"2026-12-04 18:35:00","🐶지은","수목 50분 헬스"\n';
  const { rows } = await parseChat(csv, wk, [{ id: 'hw', name: '🐶지은' }]);
  assert.deepEqual(rows.map((r) => [r.date, r.time, r.minutes, r.included]), [['2026-12-02', '', 50, true], ['2026-12-03', '', 50, true]]);
  assert.notEqual(rows[0].source_key, rows[1].source_key);
});
