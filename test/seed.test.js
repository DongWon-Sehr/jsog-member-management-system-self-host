import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildSeedSql, parseAmount, parseCsv, parseDate, parseDateTime } from '../scripts/seed.js';
import { openSqlite } from '../scripts/sqlite.js';

test('시트 내보내기 날짜·금액 형식', () => {
  assert.equal(parseDateTime('5/9/2026 6:39:04'), '2026-05-09 06:39:04');
  assert.equal(parseDateTime('12/31/2025 23:00:00'), '2025-12-31 23:00:00');
  assert.equal(parseDate('1/1/2024'), '2024-01-01');
  assert.equal(parseDate('2024. 1. 10'), '2024-01-10');
  assert.equal(parseDateTime('2026. 8. 10 오후 3:41:06'), '2026-08-10 15:41:06');
  assert.equal(parseDateTime('2026. 8. 10 오전 12:05:00'), '2026-08-10 00:05:00');
  assert.equal(parseDateTime('2026. 8. 10 오후 12:05:00'), '2026-08-10 12:05:00');
  assert.equal(parseDateTime(''), '');
  assert.throws(() => parseDateTime('2026/08/10'), /날짜 형식 오류/);
  assert.equal(parseAmount(' ₩ 46,000'), 46000);
  assert.deepEqual(parseCsv('a,b\n1,"x, ""y""\nz"\n'), [{ a: '1', b: 'x, "y"\nz' }]);
});

// seed/ 는 개인정보라 커밋하지 않는다: 있을 때만 실제 내보내기를 스키마에 넣어 본다(외래 키·유일 키 포함)
test('실제 seed/ CSV 가 스키마에 그대로 들어간다', { skip: !existsSync('seed') && 'seed/ 없음' }, () => {
  const { sql, counts } = buildSeedSql('seed');
  const db = openSqlite();
  db.exec(sql);
  for (const [table, n] of Object.entries(counts)) assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, n, table);
});
