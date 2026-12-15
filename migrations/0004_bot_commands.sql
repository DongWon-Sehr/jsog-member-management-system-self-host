-- 인증봇 명령(docs/kakao-bot.md 5-2). 같은 메시지가 두 번 와도(봇 재전송) 한 번만 실행하고 저장한 답장을 돌려준다.
CREATE TABLE bot_commands (
  source_key TEXT PRIMARY KEY,           -- SHA-256(postedAt KST 'YYYY-MM-DD HH:mm:ss' \n sender \n message)
  sender TEXT NOT NULL,                  -- 방 닉네임(속도 제한·감사)
  member_id TEXT,                        -- 매칭된 보낸 사람 회원. 못 찾으면 NULL
  command TEXT NOT NULL DEFAULT '',      -- register | list | cancel | edit | status | help
  log_ids TEXT NOT NULL DEFAULT '[]',    -- 이 명령으로 만든 workout_logs.id(JSON 배열). 함께 운동 취소·이중 등록 판단에 쓴다
  reply TEXT,                            -- 저장한 답장. 실행 중이면 NULL
  created_at TEXT NOT NULL               -- KST 'YYYY-MM-DD HH:mm:ss'
);
CREATE INDEX bot_commands_sender_created ON bot_commands (sender, created_at);
