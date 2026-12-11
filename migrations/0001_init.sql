-- GAS 시트 6개(MigrationService.SCHEMA)를 그대로 옮긴 테이블. 열 이름은 시트와 같다(화면이 이 이름을 그대로 읽는다).
-- 날짜는 KST 벽시계 문자열: DATE = 'YYYY-MM-DD', DATE_TIME = 'YYYY-MM-DD HH:mm:ss'. BOOLEAN 은 0/1(서버가 true/false 로 돌려준다).

CREATE TABLE member (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  kakao_plus_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  joined_at TEXT NOT NULL DEFAULT '',
  bank_type TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT ''
);

-- 주차는 start_date 로 식별한다. (year, month, week_number) 는 휴식주가 아닌 주끼리만 유일(서버가 저장 전에 검사)
CREATE TABLE workout_weeks (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  week_number INTEGER NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL UNIQUE,
  end_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  is_rest_week INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE workout_records (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES member (id),
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  week_number INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  super_pass INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (member_id, year, month, week_number)
);

CREATE TABLE workout_logs (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES member (id),
  workout_date TEXT NOT NULL,
  workout_type TEXT NOT NULL DEFAULT '',
  duration_minutes REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX workout_logs_member_date ON workout_logs (member_id, workout_date);

CREATE TABLE rewards_log (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES member (id),
  reward_date TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE logs (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT ''
);
CREATE INDEX logs_timestamp ON logs (timestamp);
