-- 인증봇 명령(docs/kakao-bot.md 5-2). 같은 메시지가 두 번 와도(봇 재전송) 한 번만 실행하고 저장한 답장을 돌려준다.
-- source_key 는 (roomId, chatLogId) 로 만든다: 같은 chatLogId 가 다시 와도 두 번 등록하지 않는다(멱등).
CREATE TABLE bot_commands (
  source_key TEXT PRIMARY KEY,           -- SHA-256(roomId '\n' chatLogId)
  sender TEXT NOT NULL,                  -- senderName(방 닉네임, 감사)
  sender_key TEXT,                       -- senderKey(sender_person.key, 속도 제한·식별)
  member_id TEXT,                        -- 매칭된 보낸 사람 회원. 못 찾으면 NULL
  command TEXT NOT NULL DEFAULT '',      -- register | list | cancel | edit | status | help
  logs TEXT NOT NULL DEFAULT '[]',       -- 이 명령으로 만든 기록 스냅샷(JSON): [{ id, member_id, workout_type, duration_minutes, workout_date }]. 함께 운동 취소·이중 등록 판단에 쓴다
  reply TEXT,                            -- 저장한 답장. 실행 중이면 NULL
  created_at TEXT NOT NULL               -- KST 'YYYY-MM-DD HH:mm:ss'
);
CREATE INDEX bot_commands_sender_created ON bot_commands (sender_key, created_at);

-- senderKey ↔ 회원 매핑(방 단위). 처음 한 번 정확한 닉네임으로 매칭하면 저장하고, 그 뒤로는 senderKey 로 식별한다(닉네임 사칭 방지).
CREATE TABLE bot_senders (
  room TEXT NOT NULL,                    -- chat_id(BOT_ROOM)
  sender_key TEXT NOT NULL,              -- sender_person.key(64자 16진수)
  member_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (room, sender_key)
);
