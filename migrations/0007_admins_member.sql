-- 로그인 계정 ↔ 회원 연결(리포트의 "내 리포트"). 비어 있으면 연결 안 됨. 회원 한 명은 계정 하나에만(UNIQUE 는 NULL 끼리는 겹쳐도 된다).
ALTER TABLE admins ADD COLUMN member_id TEXT REFERENCES member (id);
CREATE UNIQUE INDEX admins_member ON admins (member_id);
