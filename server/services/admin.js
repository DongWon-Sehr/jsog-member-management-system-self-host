// 로그인 계정 승인. 권한: SUPER_ADMIN(모든 기능) · VIEWER(조회만). 화면: 관리자 탭(src/views/AdminView.vue).
import { nowKst, rows, text } from '../util.js';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];
export const isSuperAdmin = (user) => user?.role === 'SUPER_ADMIN';

/**
 * 로그인할 때마다: 없으면 만들고(PENDING·VIEWER, 단 승인된 SUPER_ADMIN 이 아무도 없으면 APPROVED·SUPER_ADMIN),
 * 있으면 닉네임·사진만 갱신(이름 name 은 처음에만 닉네임으로 채우고 그 뒤로는 건드리지 않는다). 갱신된 행을 돌려준다.
 * shortcut: 첫 SUPER_ADMIN 은 "배포 후 먼저 로그인한 사람". 주소를 아는 남이 먼저 들어오면 그 사람이 된다 — 배포 직후 바로 로그인할 것.
 */
export async function recordLogin(db, { kakaoId, nickname, profileImage }) {
  const ts = nowKst();
  const none = `NOT EXISTS (SELECT 1 FROM admins WHERE status = 'APPROVED' AND role = 'SUPER_ADMIN')`;
  const [, select] = await db.batch([
    db
      .prepare(
        `INSERT INTO admins (kakao_id, name, nickname, profile_image, role, status, created_at, updated_at, last_login_at)
         VALUES (?1, NULLIF(?2, ''), ?2, ?3, CASE WHEN ${none} THEN 'SUPER_ADMIN' ELSE 'VIEWER' END, CASE WHEN ${none} THEN 'APPROVED' ELSE 'PENDING' END, ?4, ?4, ?4)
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
    db.prepare("SELECT kakao_id, name, nickname, profile_image, role, status, member_id, created_at, last_login_at FROM admins ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, last_login_at DESC"),
  );
  return list.map((a) => ({ ...a, me: a.kakao_id === user.kakao_id }));
}

/** 승인 대기 중인 이름들, 최근 신청이 먼저(알림 문구와 앱 아이콘 숫자). */
export const getPendingAdmins = async (db) =>
  (await rows(db.prepare("SELECT COALESCE(name, nickname) AS name FROM admins WHERE status = 'PENDING' ORDER BY created_at DESC"))).map((a) => a.name || '이름 없음');

/** 앱에서 쓰는 이름. 저장된 이름을 돌려준다. 회원이 연결된 계정은 회원 이름을 쓰므로 고칠 수 없다. */
export async function setAdminName(db, kakaoId, name) {
  const value = text(name).replace(/\s+/g, ' ').trim();
  if (!value) throw new Error('이름을 입력해 주세요.');
  if ([...value].length > 20) throw new Error('이름은 20자까지 쓸 수 있습니다.');
  const r = await db.prepare('UPDATE admins SET name = ?, updated_at = ? WHERE kakao_id = ? AND member_id IS NULL').bind(value, nowKst(), text(kakaoId)).run();
  if (r.meta.changes === 0) throw new Error('계정이 없거나, 연결된 회원 이름을 쓰는 계정이라 고칠 수 없습니다.');
  return value;
}

/** 이 계정에 연결할 회원 id. 비었으면 null, 없는 회원이거나 다른 계정에 연결돼 있으면 오류. */
async function linkableMember(db, kakaoId, memberId) {
  if (!text(memberId)) return null;
  const member = await db
    .prepare('SELECT m.id, a.kakao_id, COALESCE(a.name, a.nickname) AS account FROM member m LEFT JOIN admins a ON a.member_id = m.id AND a.kakao_id <> ? WHERE m.id = ?')
    .bind(text(kakaoId), text(memberId))
    .first();
  if (!member) throw new Error('회원을 찾을 수 없습니다.');
  if (member.kakao_id) throw new Error(`이미 다른 계정(${member.account || '이름 없음'})에 연결된 회원입니다.`);
  return member.id;
}

/**
 * 승인(→ 뷰어)·거절·비활성화(둘 다 REJECTED). 자기 자신은 못 바꾼다(마지막 SUPER_ADMIN 이 스스로 잠기는 것을 막는다).
 * 승인은 회원 연결(memberId, 없어도 됨)과 한 번에 저장하고, 거절·비활성화는 연결을 지운다(그 회원을 다른 계정에 연결할 수 있게).
 */
export async function setAdminStatus(db, user, kakaoId, status, memberId) {
  if (!STATUSES.includes(status)) throw new Error(`알 수 없는 상태: ${status}`);
  if (text(kakaoId) === user.kakao_id) throw new Error('자기 자신의 권한은 바꿀 수 없습니다.');
  const linked = status === 'APPROVED' ? await linkableMember(db, kakaoId, memberId) : null;
  const r = await db
    .prepare("UPDATE admins SET status = ?1, member_id = CASE WHEN ?1 = 'APPROVED' THEN COALESCE(?2, member_id) END, updated_at = ?3 WHERE kakao_id = ?4")
    .bind(status, linked, nowKst(), text(kakaoId))
    .run();
  return r.meta.changes > 0;
}

/** 승인된 계정(자기 자신 포함)의 회원 연결·변경, memberId 가 비면 연결 해제. */
export async function setAdminMember(db, kakaoId, memberId) {
  const linked = await linkableMember(db, kakaoId, memberId);
  const r = await db.prepare("UPDATE admins SET member_id = ?, updated_at = ? WHERE kakao_id = ? AND status = 'APPROVED'").bind(linked, nowKst(), text(kakaoId)).run();
  if (r.meta.changes === 0) throw new Error('승인된 계정을 찾을 수 없습니다.');
  return true;
}
