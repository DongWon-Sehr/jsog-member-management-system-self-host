-- 회원 한 명은 다시 계정 하나에만 연결한다(0008 을 되돌린다). 다른 회원으로 확인하는 일은 테스트 모드에서 한다.
CREATE UNIQUE INDEX admins_member ON admins (member_id);
