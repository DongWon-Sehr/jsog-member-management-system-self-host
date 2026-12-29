-- 앱에서 고친 이름. nickname(카카오)은 로그인할 때마다 덮어쓰므로 따로 둔다. NULL 이면 nickname 을 보여 준다.
ALTER TABLE admins ADD COLUMN name TEXT;

-- 가입 신청 알림을 켠 기기(웹 푸시 주소). 내용 없이 신호만 보내므로 암호화 키는 저장하지 않는다.
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  kakao_id TEXT NOT NULL REFERENCES admins (kakao_id),
  created_at TEXT NOT NULL
);
