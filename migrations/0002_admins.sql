-- 앱에 로그인한 카카오 계정. 권한은 SUPER_ADMIN(모든 기능) · VIEWER(조회만, 개인정보 가림) 둘.
-- 처음 로그인하면 PENDING·VIEWER 이고 SUPER_ADMIN 이 앱(관리자 탭)에서 승인(APPROVED)·거절(REJECTED)한다.
-- 승인된 SUPER_ADMIN 이 한 명도 없을 때 로그인한 사람은 바로 APPROVED·SUPER_ADMIN(배포 직후 첫 관리자).
CREATE TABLE admins (
  kakao_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL DEFAULT '',
  profile_image TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'VIEWER' CHECK (role IN ('VIEWER', 'SUPER_ADMIN')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL
);
