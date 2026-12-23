// 봇 랜덤 문구 그룹(관리 메뉴 "챗봇 설정"). 그룹 하나를 문구 목록째 통째로 저장한다(화면이 고친 뒤 한 번에 보냄).
import { nowKst, rows } from '../util.js';

/** [{ id, name, phrases: [{ id, text }] }] 그룹 id 순. */
export async function getPhraseGroups(db) {
  const [groups, phrases] = await Promise.all([
    rows(db.prepare('SELECT id, name FROM phrase_groups ORDER BY id')),
    rows(db.prepare('SELECT id, group_id, text FROM phrases ORDER BY id')),
  ]);
  return groups.map((g) => ({ ...g, phrases: phrases.filter((p) => p.group_id === g.id).map(({ id, text }) => ({ id, text })) }));
}

/** id 가 없으면 새 그룹. 문구는 빈 줄을 빼고 통째로 바꾼다. 저장한 그룹 id 를 돌려준다. */
export async function savePhraseGroup(db, id, name, texts) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new Error('[챗봇 설정] 그룹 이름을 입력해 주세요.');
  const list = (Array.isArray(texts) ? texts : []).map((t) => String(t ?? '').trim()).filter(Boolean);
  const now = nowKst();
  let groupId = id == null || id === '' ? null : Number(id);
  if (groupId == null) {
    groupId = (await db.prepare('INSERT INTO phrase_groups (name, created_at) VALUES (?, ?) RETURNING id').bind(clean, now).first()).id;
  } else if (!(await db.prepare('SELECT 1 FROM phrase_groups WHERE id = ?').bind(groupId).first())) {
    throw new Error(`[챗봇 설정] ${groupId}번 그룹이 없습니다.`);
  }
  await db.batch([
    db.prepare('UPDATE phrase_groups SET name = ? WHERE id = ?').bind(clean, groupId),
    db.prepare('DELETE FROM phrases WHERE group_id = ?').bind(groupId),
    ...list.map((t) => db.prepare('INSERT INTO phrases (group_id, text, created_at) VALUES (?, ?, ?)').bind(groupId, t, now)),
  ]);
  return groupId;
}

export async function deletePhraseGroup(db, id) {
  await db.batch([db.prepare('DELETE FROM phrases WHERE group_id = ?').bind(Number(id)), db.prepare('DELETE FROM phrase_groups WHERE id = ?').bind(Number(id))]);
  return true;
}

/** 그룹에서 무작위 문구 하나. 그룹이 없거나 비었으면 null. */
export async function randomPhrase(db, groupId) {
  const row = await db.prepare('SELECT text FROM phrases WHERE group_id = ? ORDER BY RANDOM() LIMIT 1').bind(Number(groupId)).first();
  return row?.text ?? null;
}
