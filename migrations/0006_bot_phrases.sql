-- 봇 랜덤 문구(docs/kakao-bot.md 5-1a). 봇 앱 배치가 그룹 번호로 GET /api/bot/notice?kind=phrase&group=N 을 부르면 그 그룹에서 하나를 무작위로 보낸다.
-- 그룹 id 는 앱에 손으로 적으므로 짧은 정수.
CREATE TABLE phrase_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL               -- KST 'YYYY-MM-DD HH:mm:ss'
);
CREATE TABLE phrases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL,             -- phrase_groups.id (그룹 삭제 때 함께 지운다)
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX phrases_group ON phrases (group_id);
