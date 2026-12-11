// GAS RewardService 의 D1 판.
import { generateUUID, nowKst, num, rows, text, toDateString } from '../util.js';

export const getAllRewards = (db) => rows(db.prepare('SELECT * FROM rewards_log ORDER BY rowid'));

export const getRewardsByMember = (db, memberId) => rows(db.prepare('SELECT * FROM rewards_log WHERE member_id = ? ORDER BY rowid').bind(text(memberId)));

export async function addReward(db, memberId, rewardDate, amount, description = '') {
  const r = { id: generateUUID(), member_id: text(memberId), reward_date: toDateString(rewardDate), amount: num(amount), description: text(description), created_at: nowKst() };
  await db
    .prepare('INSERT INTO rewards_log (id, member_id, reward_date, amount, description, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(r.id, r.member_id, r.reward_date, r.amount, r.description, r.created_at)
    .run();
  return r;
}

const FIELDS = { member_id: text, reward_date: toDateString, amount: num, description: text };

export async function updateReward(db, rewardId, updateData = {}) {
  const fields = Object.keys(FIELDS).filter((f) => updateData[f] !== undefined);
  if (!fields.length) return Boolean(await db.prepare('SELECT 1 FROM rewards_log WHERE id = ?').bind(text(rewardId)).first());
  const r = await db
    .prepare(`UPDATE rewards_log SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`)
    .bind(...fields.map((f) => FIELDS[f](updateData[f])), text(rewardId))
    .run();
  return r.meta.changes > 0;
}

export const deleteReward = async (db, rewardId) => (await db.prepare('DELETE FROM rewards_log WHERE id = ?').bind(text(rewardId)).run()).meta.changes > 0;
