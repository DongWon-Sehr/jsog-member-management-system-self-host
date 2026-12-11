// 구글 시트 CSV 내보내기(seed/) → D1. 첫 이전용 1회성: 회원이 이미 있는 DB 에는 넣지 않는다.
// 시트 값은 KST 벽시계라 시간대 변환 없이 형식만 바꾼다: DATE → 'YYYY-MM-DD', DATE_TIME → 'YYYY-MM-DD HH:mm:ss'.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DB_NAME = 'jsog';
export const USAGE = 'Usage: node scripts/seed.js [--remote] [--dry-run] [seedDir=./seed]   (npm run seed -- --remote)';

/** RFC4180: 따옴표 필드 안의 쉼표·""·줄바꿈. 행 객체 배열. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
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
  const [header, ...body] = rows.filter((r) => r.some((v) => v !== ''));
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

const p2 = (n) => String(Number(n)).padStart(2, '0');

/** '5/9/2026 6:39:04' · '1/1/2024' · '2024. 1. 10' · '2026. 8. 10 오후 3:41:06' → 'YYYY-MM-DD HH:mm:ss'. 빈 값은 ''. */
export function parseDateTime(s) {
  const v = String(s).trim();
  if (!v) return '';
  let m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2}):(\d{2}))?$/);
  if (m) return `${m[3]}-${p2(m[1])}-${p2(m[2])} ${p2(m[4] || 0)}:${m[5] || '00'}:${m[6] || '00'}`;
  m = v.match(/^(\d{4})\. (\d{1,2})\. (\d{1,2})(?: (오전|오후) (\d{1,2}):(\d{2}):(\d{2}))?$/);
  if (m) {
    const h = m[4] ? (Number(m[5]) % 12) + (m[4] === '오후' ? 12 : 0) : 0;
    return `${m[1]}-${p2(m[2])}-${p2(m[3])} ${p2(h)}:${m[6] || '00'}:${m[7] || '00'}`;
  }
  throw new Error(`날짜 형식 오류: "${s}"`);
}
export const parseDate = (s) => parseDateTime(s).slice(0, 10);
export const parseAmount = (s) => Number(String(s).replace(/[₩,\s]/g, '')) || 0;
export const parseBool = (s) => (String(s).trim().toUpperCase() === 'TRUE' ? 1 : 0);
const int = (s) => {
  const n = Number(String(s).trim());
  if (!Number.isFinite(n)) throw new Error(`숫자 형식 오류: "${s}"`);
  return n;
};
const str = (s) => String(s ?? '').trim();

/** 테이블(외래 키 순서) → CSV 행 → 열 값. */
export const TABLES = {
  member: (r) => ({
    id: str(r.id), name: str(r.name), email: str(r.email), kakao_plus_id: str(r.kakao_plus_id),
    created_at: parseDateTime(r.created_at), updated_at: parseDateTime(r.updated_at || r.created_at),
    enabled: parseBool(r.enabled), joined_at: parseDate(r.joined_at), bank_type: str(r.bank_type), bank_account: str(r.bank_account),
  }),
  workout_weeks: (r) => ({
    id: str(r.id), year: int(r.year), month: int(r.month), week_number: int(r.week_number || 0),
    start_date: parseDate(r.start_date), end_date: parseDate(r.end_date), created_at: parseDateTime(r.created_at), is_rest_week: parseBool(r.is_rest_week),
  }),
  workout_records: (r) => ({
    id: str(r.id), member_id: str(r.member_id), year: int(r.year), month: int(r.month), week_number: int(r.week_number),
    count: int(r.count || 0), super_pass: parseBool(r.super_pass), note: String(r.note ?? ''),
    created_at: parseDateTime(r.created_at), updated_at: parseDateTime(r.updated_at || r.created_at),
  }),
  workout_logs: (r) => ({
    id: str(r.id), member_id: str(r.member_id), workout_date: parseDateTime(r.workout_date), workout_type: str(r.workout_type),
    duration_minutes: int(r.duration_minutes || 0), created_at: parseDateTime(r.created_at),
  }),
  rewards_log: (r) => ({
    id: str(r.id), member_id: str(r.member_id), reward_date: parseDate(r.reward_date), amount: parseAmount(r.amount),
    description: String(r.description ?? ''), created_at: parseDateTime(r.created_at),
  }),
  logs: (r) => ({ id: str(r.id), timestamp: parseDateTime(r.timestamp), action: str(r.action), details: String(r.details ?? '') }),
};

const literal = (v) => (typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);

/** seedDir 의 '<아무 이름> - <테이블>.csv' 들 → { sql, counts }. 테이블 CSV 가 하나라도 없으면 throw. */
export function buildSeedSql(seedDir) {
  const files = readdirSync(seedDir);
  const counts = {};
  const lines = [];
  for (const [table, toRow] of Object.entries(TABLES)) {
    const file = files.find((f) => f.endsWith(` - ${table}.csv`));
    if (!file) throw new Error(`${seedDir} 에 '* - ${table}.csv' 가 없습니다`);
    const rows = parseCsv(readFileSync(join(seedDir, file), 'utf8')).filter((r) => str(r.id));
    rows.forEach((r, i) => {
      let row;
      try {
        row = toRow(r);
      } catch (err) {
        throw new Error(`${file} ${i + 2}행: ${err.message}`);
      }
      lines.push(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(literal).join(', ')});`);
    });
    counts[table] = rows.length;
  }
  return { sql: lines.join('\n') + '\n', counts };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a.startsWith('-') && !['--remote', '--dry-run'].includes(a));
  if (unknown.length) {
    console.error(USAGE);
    process.exit(1);
  }
  const remote = args.includes('--remote');
  const seedDir = args.find((a) => !a.startsWith('-')) || 'seed';
  const root = fileURLToPath(new URL('..', import.meta.url));
  const where = remote ? '--remote' : '--local';
  const wrangler = (...a) => spawnSync(join(root, 'node_modules/.bin/wrangler'), a, { cwd: root, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  const fail = (msg) => {
    console.error(msg);
    process.exit(1);
  };

  const { sql, counts } = buildSeedSql(seedDir);
  console.log(`[seed] 대상: ${remote ? `운영 D1 ${DB_NAME} (remote)` : `로컬 D1 ${DB_NAME} (.wrangler/state)`}`);
  console.log(`[seed] ${Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(', ')}`);
  if (args.includes('--dry-run')) process.exit(0);

  const check = wrangler('d1', 'execute', DB_NAME, where, '--json', '--command', 'SELECT COUNT(*) AS n FROM member');
  if (check.status !== 0) fail(`[seed] DB 확인 실패(마이그레이션 전이면 npm run dev 또는 배포를 먼저):\n${check.stderr || check.stdout}`);
  const n = JSON.parse(check.stdout)[0]?.results?.[0]?.n;
  if (n !== 0) fail(`[seed] 이미 회원 ${n}명이 있어 넣지 않습니다(첫 이전 전용).`);

  const dir = mkdtempSync(join(tmpdir(), 'jsog-seed-'));
  try {
    const file = join(dir, 'seed.sql');
    writeFileSync(file, sql);
    const r = wrangler('d1', 'execute', DB_NAME, where, '--file', file, '--yes');
    if (r.status !== 0) fail(`[seed] 적용 실패:\n${r.stderr || r.stdout}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log('[seed] 완료');
}
