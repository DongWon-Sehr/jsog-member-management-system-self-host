// GAS MemberService 의 D1 판.
import { generateUUID, nowKst, rows, text, toBoolean, toDateString, todayKst } from '../util.js';

const toMember = (r) => ({ ...r, enabled: r.enabled === 1 });

export const getAllMembers = async (db) => (await rows(db.prepare('SELECT * FROM member ORDER BY rowid'))).map(toMember);

export const getActiveMembers = async (db) => (await getAllMembers(db)).filter((m) => m.enabled);

export async function getMemberById(db, memberId) {
  const row = await db.prepare('SELECT * FROM member WHERE id = ?').bind(text(memberId)).first();
  return row ? toMember(row) : null;
}

export async function addMember(db, name, email, extra) {
  const details = extra || {};
  const ts = nowKst();
  const m = {
    id: generateUUID(),
    name: text(name),
    email: text(email),
    kakao_plus_id: '',
    created_at: ts,
    updated_at: ts,
    enabled: true,
    joined_at: details.joined_at ? toDateString(details.joined_at) : todayKst(),
    bank_type: text(details.bank_type),
    bank_account: text(details.bank_account),
  };
  await db
    .prepare(
      `INSERT INTO member (id, name, email, kakao_plus_id, created_at, updated_at, enabled, joined_at, bank_type, bank_account)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    )
    .bind(m.id, m.name, m.email, m.kakao_plus_id, m.created_at, m.updated_at, m.joined_at, m.bank_type, m.bank_account)
    .run();
  return m;
}

const TEXT_FIELDS = ['name', 'email', 'kakao_plus_id', 'bank_type', 'bank_account'];

/** 넘어온 필드만 고친다(undefined 는 그대로). 없는 회원이면 false. */
export async function updateMember(db, memberId, updateData = {}) {
  const sets = [];
  const binds = [];
  for (const f of TEXT_FIELDS) {
    if (updateData[f] === undefined) continue;
    sets.push(`${f} = ?`);
    binds.push(text(updateData[f]));
  }
  if (updateData.joined_at !== undefined) {
    sets.push('joined_at = ?');
    binds.push(toDateString(updateData.joined_at));
  }
  if (updateData.enabled !== undefined) {
    sets.push('enabled = ?');
    binds.push(toBoolean(updateData.enabled) ? 1 : 0);
  }
  sets.push('updated_at = ?');
  binds.push(nowKst());
  const r = await db.prepare(`UPDATE member SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, text(memberId)).run();
  return r.meta.changes > 0;
}

const setEnabled = async (db, memberId, enabled) =>
  (await db.prepare('UPDATE member SET enabled = ?, updated_at = ? WHERE id = ?').bind(enabled, nowKst(), text(memberId)).run()).meta.changes > 0;

export const deactivateMember = (db, memberId) => setEnabled(db, memberId, 0);
export const reactivateMember = (db, memberId) => setEnabled(db, memberId, 1);
