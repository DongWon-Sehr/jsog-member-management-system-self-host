// GAS Util.js 의 D1 판. 시트가 하던 형 변환(날짜 → 문자열, BOOLEAN → true/false)을 여기서 한다.
import { randomUUID } from 'node:crypto';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const generateUUID = () => randomUUID();

/** 지금 KST 'YYYY-MM-DD HH:mm:ss' (GAS 프로젝트 시간대가 Asia/Seoul 이었다. Workers 는 UTC 라 직접 더한다). */
export const nowKst = (now = new Date()) => new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');
export const todayKst = (now = new Date()) => nowKst(now).slice(0, 10);

/** 'YYYY-MM-DD ...' / 'YYYY-MM-DDT...' → 'YYYY-MM-DD'. */
export const toDateString = (value) => String(value ?? '').trim().split(' ')[0].split('T')[0];

/**
 * DATE_TIME 열에 넣을 값 → 'YYYY-MM-DD HH:mm:ss'. 시트가 '2026-05-09 06:30' 을 날짜로 바꿔 저장하던 것과 같은 결과.
 * 날짜만 오면 날짜만('YYYY-MM-DD' = 시간 모름: 카톡에서 가져온 "어제 했어요"). 알아볼 수 없는 값은 그대로 둔다.
 */
export function toDateTime(value) {
  const s = String(value ?? '').trim();
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return s;
  const p = (n) => String(Number(n || 0)).padStart(2, '0');
  if (m[4] === undefined) return `${m[1]}-${p(m[2])}-${p(m[3])}`;
  return `${m[1]}-${p(m[2])}-${p(m[3])} ${p(m[4])}:${p(m[5])}:${p(m[6])}`;
}

/** 'TRUE'·'true'·'1'·'Y'·true → true. */
export function toBoolean(value) {
  if (value === true) return true;
  if (value === false || value === null || value === undefined) return false;
  const normalized = String(value).trim().toUpperCase();
  return normalized === 'TRUE' || normalized === '1' || normalized === 'Y';
}

/** 0 은 "주차 미지정"(휴식주). 0 이 falsy 라 모든 호출이 이 함수를 거친다. */
export function hasWeekNumber(weekNumber) {
  if (weekNumber === null || weekNumber === undefined || weekNumber === '') return false;
  return Number(weekNumber) > 0;
}

export const text = (v) => (v === null || v === undefined ? '' : String(v));
export const num = (v) => Number(v) || 0;
export const rows = async (stmt) => (await stmt.all()).results;
