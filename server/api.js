// GAS WebAppController + Api.js _executeApi 의 D1 판. 화면(google.script.run 호환 shim)이 부르는 RPC 이름 → 처리 함수.
import * as Admin from './services/admin.js';
import * as Member from './services/member.js';
import * as Push from './services/push.js';
import * as Phrase from './services/phrase.js';
import * as Reward from './services/reward.js';
import * as SystemLog from './services/systemLog.js';
import * as Week from './services/week.js';
import * as Workout from './services/workout.js';
import * as WorkoutLog from './services/workoutLog.js';
import { num, todayKst } from './util.js';

async function dashboardSummary(db, activeMembers, rewards) {
  const currentWeek = await Week.getWeekByDate(db, todayKst());
  // 휴식주에는 기록이 없다: 미지정 번호를 줍지 않도록 0 으로 둔다
  let weeklyWorkoutCount = 0;
  if (currentWeek && !Week.isRestWeek(currentWeek)) {
    const records = await Workout.getRecordsByWeek(db, currentWeek.year, currentWeek.month, currentWeek.week_number);
    weeklyWorkoutCount = records.reduce((sum, r) => sum + num(r.count), 0);
  }
  return {
    activeMemberCount: activeMembers.length,
    weeklyWorkoutCount,
    totalPrizeAmount: rewards.reduce((sum, r) => sum + num(r.amount), 0),
    currentWeekLabel: Week.formatWeekLabel(currentWeek),
  };
}

/** name → [처리 함수(db, ...args), 로그에 남길 params(...args)]. params 가 없으면 'No Params'. */
const API = {
  apiGetAllMembers: [(db) => Member.getAllMembers(db)],
  apiGetActiveMembers: [(db) => Member.getActiveMembers(db)],
  apiGetMemberById: [Member.getMemberById, (memberId) => ({ memberId })],
  apiAddMember: [Member.addMember, (name, email, details) => ({ name, email, details })],
  apiUpdateMember: [Member.updateMember, (memberId, updateData) => ({ memberId, updateData })],
  apiDeactivateMember: [Member.deactivateMember, (memberId) => ({ memberId })],
  apiReactivateMember: [Member.reactivateMember, (memberId) => ({ memberId })],

  apiGetAllWeeks: [(db) => Week.getAllWeeks(db)],
  apiBatchSaveWeeks: [Week.batchSaveWeeks, (weeks) => ({ weeksCount: Array.isArray(weeks) ? weeks.length : 0 })],

  apiGetAllWorkoutRecords: [(db) => Workout.getAllRecords(db)],
  apiGetRecordsByWeek: [Workout.getRecordsByWeek, (year, month, weekNumber) => ({ year, month, weekNumber })],
  apiUpdateWorkoutCount: [
    Workout.updateWorkoutCount,
    (memberId, year, month, weekNumber, count, superPass, note) => ({ memberId, year, month, weekNumber, count, superPass, note }),
  ],
  apiBatchUpdateWorkoutCounts: [Workout.batchUpdateWorkoutCounts, (records) => ({ count: Array.isArray(records) ? records.length : 0 })],

  apiGetAllWorkoutLogs: [(db) => WorkoutLog.getAllLogs(db)],
  apiGetLogsByMember: [WorkoutLog.getLogsByMember, (memberId) => ({ memberId })],
  apiAddWorkoutLog: [
    WorkoutLog.addWorkoutLog,
    (memberId, workoutDate, workoutType, durationMinutes, year, month, weekNumber) => ({ memberId, workoutDate, workoutType, durationMinutes, year, month, weekNumber }),
  ],
  apiImportWorkoutLogs: [
    WorkoutLog.importWorkoutLogs,
    (year, month, weekNumber, rows) => ({ year, month, weekNumber, rowCount: Array.isArray(rows) ? rows.length : 0 }),
  ],
  apiDeleteWorkoutLog: [WorkoutLog.deleteWorkoutLog, (logId, memberId, year, month, weekNumber) => ({ logId, memberId, year, month, weekNumber })],
  apiBatchSaveWorkoutLogs: [
    WorkoutLog.batchSaveWorkoutLogs,
    (memberId, year, month, weekNumber, adds, updates, deletes, weeklyNote, superPass) => ({
      memberId, year, month, weekNumber,
      addCount: adds?.length ?? 0, updateCount: updates?.length ?? 0, deleteCount: deletes?.length ?? 0,
      hasNote: !!weeklyNote, superPass,
    }),
  ],

  apiGetAllRewards: [(db) => Reward.getAllRewards(db)],
  apiGetRewardsByMember: [Reward.getRewardsByMember, (memberId) => ({ memberId })],
  apiAddReward: [Reward.addReward, (memberId, rewardDate, amount, description) => ({ memberId, rewardDate, amount, description })],
  apiUpdateReward: [Reward.updateReward, (rewardId, updateData) => ({ rewardId, updateData })],
  apiDeleteReward: [Reward.deleteReward, (rewardId) => ({ rewardId })],

  apiGetPhraseGroups: [(db) => Phrase.getPhraseGroups(db)],
  apiSavePhraseGroup: [Phrase.savePhraseGroup, (id, name, texts) => ({ id, name, count: Array.isArray(texts) ? texts.length : 0 })],
  apiDeletePhraseGroup: [Phrase.deletePhraseGroup, (id) => ({ id })],

  apiGetRecentLogs: [SystemLog.getRecentLogs, (limit) => ({ limit })],

  apiGetDashboardSummary: [
    async (db) => {
      const [members, rewards] = await Promise.all([Member.getActiveMembers(db), Reward.getAllRewards(db)]);
      return dashboardSummary(db, members, rewards);
    },
  ],

  // me: 화면이 권한에 따라 탭을 가린다. 뷰어에게는 시스템 로그를 주지 않는다(회원 수정 내역에 계좌번호가 남는다)
  apiLoadInitialData: [
    async (db, user) => {
      const viewer = !Admin.isSuperAdmin(user);
      const [members, rewards, weeks, workoutRecords, workoutLogs, recentLogs] = await Promise.all([
        Member.getAllMembers(db), Reward.getAllRewards(db), Week.getAllWeeks(db),
        Workout.getAllRecords(db), WorkoutLog.getAllLogs(db), viewer ? [] : SystemLog.getRecentLogs(db, 50),
      ]);
      const activeMembers = members.filter((m) => m.enabled);
      return {
        members, activeMembers, rewards, weeks, workoutRecords, workoutLogs, recentLogs,
        dashboardSummary: await dashboardSummary(db, activeMembers, rewards),
        me: { name: user.name, nickname: user.nickname, role: user.role, memberId: user.member_id, ...(user.testMode && { testMode: true }) },
      };
    },
    null,
    { withUser: true },
  ],

  apiGetAdmins: [Admin.getAdmins, null, { withUser: true }],
  apiSetAdminStatus: [Admin.setAdminStatus, (kakaoId, status, memberId) => ({ kakaoId, status, memberId }), { withUser: true }],
  apiGetPendingAdmins: [(db) => Admin.getPendingAdmins(db)],
  apiGetNotifications: [
    async (db) => {
      const [pendingAdmins, unreadAlerts] = await Promise.all([Admin.getPendingAdmins(db), SystemLog.getUnreadAlerts(db)]);
      return { pendingAdmins, unreadAlerts, total: pendingAdmins.length + unreadAlerts.length };
    },
  ],
  apiMarkAlertsRead: [SystemLog.markAlertsRead, (id) => ({ id: id || 'all' })],
  apiSetAdminName: [Admin.setAdminName, (kakaoId, name) => ({ kakaoId, name })],
  apiSetMyName: [(db, user, name) => Admin.setAdminName(db, user.kakao_id, name), (name) => ({ name }), { withUser: true }],
  // 알림 주소는 아는 사람이 신호를 보낼 수 있는 값이라 로그에 남기지 않는다
  apiGetPushKey: [Push.getPushKey, null, { withEnv: true }],
  apiSavePushSubscription: [Push.savePushSubscription, null, { withEnv: true }],
  apiDeletePushSubscription: [Push.deletePushSubscription, null, { withEnv: true }],
  apiSetAdminMember: [Admin.setAdminMember, (kakaoId, memberId) => ({ kakaoId, memberId })],
};

export const hasApi = (name) => Object.hasOwn(API, name);

/** 뷰어가 부를 수 있는 RPC: 조회와 자기 이름 바꾸기만. 시스템 로그·계정 목록·가입 신청 알림은 SUPER_ADMIN 만. */
const VIEWER_DENIED = new Set(['apiGetRecentLogs', 'apiGetAdmins', 'apiGetPendingAdmins', 'apiGetNotifications', 'apiGetPushKey']);
export const viewerAllowed = (name) => (name.startsWith('apiGet') && !VIEWER_DENIED.has(name)) || name === 'apiLoadInitialData' || name === 'apiSetMyName';

/** 뷰어에게 보내지 않는 회원 개인정보. 응답 어디에 있든 지운다. */
const PRIVATE_KEYS = new Set(['email', 'bank_type', 'bank_account', 'kakao_plus_id']);
const scrub = (v) =>
  Array.isArray(v) ? v.map(scrub)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !PRIVATE_KEYS.has(k)).map(([k, x]) => [k, scrub(x)]))
  : v;

/**
 * _executeApi: { success, data, message } 로 감싸고, 이름에 'get' 이 없는 호출(쓰기 + apiLoadInitialData)은 logs 에 남긴다.
 * 오류는 GAS 판처럼 메시지를 화면에 보낸다(관리자 전용 앱이고, 업무 규칙 위반 안내가 이 메시지로 간다).
 */
export async function executeApi(db, name, args, user, env) {
  const viewer = !Admin.isSuperAdmin(user);
  if (viewer && !viewerAllowed(name)) return { success: false, data: null, message: '보기 전용 계정입니다. 수정은 관리자만 할 수 있습니다.' };
  const [action, paramsOf, opts] = API[name];
  const params = paramsOf ? paramsOf(...args) : null;
  const started = Date.now();
  try {
    let data = opts?.withEnv ? await action(db, user, env, ...args) : opts?.withUser ? await action(db, user, ...args) : await action(db, ...args);
    if (viewer) data = scrub(data);
    const duration = Date.now() - started;
    if (!name.toLowerCase().includes('get')) await SystemLog.addLog(db, name, { params, duration: `${duration}ms`, status: 'SUCCESS' });
    console.log(`[${name}] ok (${duration}ms)`);
    return { success: true, data: data ?? null };
  } catch (err) {
    console.error(`[${name}] error (${Date.now() - started}ms): ${err.stack || err}`);
    await SystemLog.addLog(db, `${name}_ERROR`, { params, error: String(err), stack: err.stack });
    return { success: false, data: null, message: `System Error: ${err}` };
  }
}
