// GAS SystemLogService 의 D1 판.
import { generateUUID, nowKst, rows, text } from '../util.js';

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

/** 봇 장애 알림 기록(logs.alert_state = 'UNREAD'). */
export async function addAlert(db, { kind = 'error', title, message = '' }) {
  const cleanKind = text(kind).slice(0, 60) || 'error';
  const cleanTitle = text(title).slice(0, 120);
  const cleanMessage = text(message).slice(0, 1000);
  const id = generateUUID();
  const timestamp = nowKst();
  const details = JSON.stringify({ kind: cleanKind, title: cleanTitle, message: cleanMessage });
  await db
    .prepare("INSERT INTO logs (id, timestamp, action, details, alert_state) VALUES (?, ?, 'BOT_ALERT', ?, 'UNREAD')")
    .bind(id, timestamp, details)
    .run();
  return { id, timestamp, kind: cleanKind, title: cleanTitle, message: cleanMessage };
}

function parseAlert(row) {
  try {
    const d = JSON.parse(row.details || '{}');
    return { id: row.id, timestamp: row.timestamp, kind: d.kind || 'error', title: d.title || row.action, message: d.message || '' };
  } catch {
    return { id: row.id, timestamp: row.timestamp, kind: 'error', title: row.action, message: row.details || '' };
  }
}

export async function getUnreadAlerts(db, limit = 30) {
  const list = await rows(
    db.prepare("SELECT id, timestamp, action, details FROM logs WHERE alert_state = 'UNREAD' ORDER BY timestamp DESC, rowid DESC LIMIT ?").bind(Math.min(Math.max(Number(limit) || 30, 1), 100)),
  );
  return list.map(parseAlert);
}

export async function markAlertsRead(db, id = null) {
  const cleanId = text(id);
  const r = cleanId
    ? await db.prepare("UPDATE logs SET alert_state = 'READ' WHERE id = ? AND alert_state = 'UNREAD'").bind(cleanId).run()
    : await db.prepare("UPDATE logs SET alert_state = 'READ' WHERE alert_state = 'UNREAD'").run();
  return r.meta.changes;
}

export const getRecentLogs = (db, limit = 50) =>
  rows(db.prepare('SELECT * FROM logs ORDER BY timestamp DESC, rowid DESC LIMIT ?').bind(Math.min(Math.max(Number(limit) || 50, 1), 1000)));

export const HEARTBEAT_TIMEOUT_MS = 15 * 60 * 1000;

/** 봇 공기계 5분 하트비트 기록. 충전 분리 + 배터리 20% 이하면 1회 사전 경고 알림 생성. */
export async function recordHeartbeat(db, { battery = null, charging = null, listenerConnected = true } = {}, nowMs = Date.now()) {
  const prev = await db.prepare('SELECT battery_alerted FROM bot_heartbeat WHERE id = 1').first();
  const bat = Number.isInteger(battery) && battery >= 0 && battery <= 100 ? battery : null;
  const chg = typeof charging === 'boolean' ? (charging ? 1 : 0) : null;
  const lowBat = chg === 0 && bat !== null && bat <= 20;
  const resetBat = chg === 1 || (bat !== null && bat > 25);
  const shouldAlertBat = lowBat && !prev?.battery_alerted;
  const nextBatAlerted = shouldAlertBat ? 1 : resetBat ? 0 : (prev?.battery_alerted ?? 0);

  await db
    .prepare(
      `INSERT INTO bot_heartbeat (id, last_seen_ms, last_seen_at, battery, charging, listener_connected, offline_alerted, battery_alerted)
       VALUES (1, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT (id) DO UPDATE SET
         last_seen_ms = excluded.last_seen_ms,
         last_seen_at = excluded.last_seen_at,
         battery = excluded.battery,
         charging = excluded.charging,
         listener_connected = excluded.listener_connected,
         offline_alerted = 0,
         battery_alerted = excluded.battery_alerted`,
    )
    .bind(nowMs, nowKst(), bat, chg, listenerConnected ? 1 : 0, nextBatAlerted)
    .run();

  if (shouldAlertBat) {
    await addAlert(db, { kind: 'battery_low', title: '봇 공기계 배터리 부족', message: `배터리 ${bat}% (충전기 분리됨)` });
  }
  return { alerted: shouldAlertBat };
}

/** UptimeRobot 폴링용: 마지막 핑이 15분 넘게 끊겼으면 1회 장애 알림 생성 + offline 반환. */
export async function checkBotHealth(db, nowMs = Date.now()) {
  const row = await db.prepare('SELECT last_seen_ms, last_seen_at, offline_alerted FROM bot_heartbeat WHERE id = 1').first();
  if (!row) return { ok: true, status: 'pending', alerted: false };
  const ageMs = nowMs - row.last_seen_ms;
  if (ageMs <= HEARTBEAT_TIMEOUT_MS) return { ok: true, status: 'ok', alerted: false };
  let alerted = false;
  if (!row.offline_alerted) {
    const r = await db.prepare('UPDATE bot_heartbeat SET offline_alerted = 1 WHERE id = 1 AND offline_alerted = 0').run();
    if (r.meta.changes === 1) {
      await addAlert(db, { kind: 'bot_offline', title: '봇 공기계 응답 없음', message: `마지막 신호: ${row.last_seen_at} (${Math.floor(ageMs / 60_000)}분 전)` });
      alerted = true;
    }
  }
  return { ok: false, status: 'offline', alerted };
}
