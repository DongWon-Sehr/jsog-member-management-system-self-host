-- 봇 공기계 생존 신호(하트비트). 항상 id = 1 한 행만 갱신한다.
CREATE TABLE bot_heartbeat (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_seen_ms INTEGER NOT NULL,
  last_seen_at TEXT NOT NULL,
  battery INTEGER,
  charging INTEGER,
  listener_connected INTEGER NOT NULL DEFAULT 1,
  offline_alerted INTEGER NOT NULL DEFAULT 0,
  battery_alerted INTEGER NOT NULL DEFAULT 0
);
