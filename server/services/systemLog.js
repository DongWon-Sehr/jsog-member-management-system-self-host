// GAS SystemLogService 의 D1 판.
import { generateUUID, nowKst, rows } from '../util.js';

/** 로그 기록 실패가 본 요청을 깨뜨리면 안 된다(GAS 판도 조용히 넘어갔다). */
export async function addLog(db, action, details) {
  const log = { id: generateUUID(), timestamp: nowKst(), action: String(action), details: typeof details === 'object' ? JSON.stringify(details) : String(details) };
  try {
    await db.prepare('INSERT INTO logs (id, timestamp, action, details) VALUES (?, ?, ?, ?)').bind(log.id, log.timestamp, log.action, log.details).run();
  } catch (err) {
    console.error(`[systemLog] 기록 실패: ${err.stack || err}`);
  }
  return log;
}

export const getRecentLogs = (db, limit = 50) =>
  rows(db.prepare('SELECT * FROM logs ORDER BY timestamp DESC, rowid DESC LIMIT ?').bind(Math.min(Math.max(Number(limit) || 50, 1), 1000)));
