// 로그인 계정 승인. 권한: SUPER_ADMIN(모든 기능) · VIEWER(조회만). 화면: 관리자 탭(src/views/AdminView.vue).
import { nowKst, rows, text } from '../util.js';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];
export const isSuperAdmin = (user) => user?.role === 'SUPER_ADMIN';

/**
 * 로그인할 때마다: 없으면 만들고(PENDING·VIEWER, 단 승인된 SUPER_ADMIN 이 아무도 없으면 APPROVED·SUPER_ADMIN),
 * 있으면 닉네임·사진만 갱신. 갱신된 행을 돌려준다.
 * shortcut: 첫 SUPER_ADMIN 은 "배포 후 먼저 로그인한 사람". 주소를 아는 남이 먼저 들어오면 그 사람이 된다 — 배포 직후 바로 로그인할 것.
 */
export async function recordLogin(db, { kakaoId, nickname, profileImage }) {
  const ts = nowKst();
  const none = `NOT EXISTS (SELECT 1 FROM admins WHERE status = 'APPROVED' AND role = 'SUPER_ADMIN')`;
  const [, select] = await db.batch([
    db
      .prepare(
        `INSERT INTO admins (kakao_id, nickname, profile_image, role, status, created_at, updated_at, last_login_at)
         VALUES (?1, ?2, ?3, CASE WHEN ${none} THEN 'SUPER_ADMIN' ELSE 'VIEWER' END, CASE WHEN ${none} THEN 'APPROVED' ELSE 'PENDING' END, ?4, ?4, ?4)
         ON CONFLICT (kakao_id) DO UPDATE SET nickname = excluded.nickname, profile_image = excluded.profile_image, last_login_at = excluded.last_login_at,
           role = CASE WHEN ${none} THEN 'SUPER_ADMIN' ELSE admins.role END, status = CASE WHEN ${none} THEN 'APPROVED' ELSE admins.status END`,
      )
      .bind(kakaoId, text(nickname), text(profileImage), ts),
    db.prepare('SELECT * FROM admins WHERE kakao_id = ?').bind(kakaoId),
  ]);
  return select.results[0];
}

export const getApprovedUser = (db, kakaoId) => db.prepare("SELECT * FROM admins WHERE kakao_id = ? AND status = 'APPROVED'").bind(text(kakaoId)).first();

/** 대기 → 승인됨 → 거절 순, 각 안에서는 최근 로그인 순. me = 지금 보는 사람. */
export async function getAdmins(db, user) {
  const list = await rows(
    db.prepare("SELECT kakao_id, nickname, profile_image, role, status, created_at, last_login_at FROM admins ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, last_login_at DESC"),
  );
  return list.map((a) => ({ ...a, me: a.kakao_id === user.kakao_id }));
}

/** 승인(→ 뷰어)·거절·해제. 자기 자신은 못 바꾼다(마지막 SUPER_ADMIN 이 스스로 잠기는 것을 막는다). */
export async function setAdminStatus(db, user, kakaoId, status) {
  if (!STATUSES.includes(status)) throw new Error(`알 수 없는 상태: ${status}`);
  if (text(kakaoId) === user.kakao_id) throw new Error('자기 자신의 권한은 바꿀 수 없습니다.');
  const r = await db.prepare('UPDATE admins SET status = ?, updated_at = ? WHERE kakao_id = ?').bind(status, nowKst(), text(kakaoId)).run();
  return r.meta.changes > 0;
}
