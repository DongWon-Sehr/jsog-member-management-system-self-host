import { ref, reactive, computed } from 'vue';
import { DEFAULT_VIEW, viewOfPath } from '../viewPaths.js';

const members = ref([]);

const joinedAtOf = (member) => {
  const value = member.joined_at || member.created_at || '';
  return String(value).split(' ')[0].split('T')[0] || '9999-12-31';
};

const byJoinedAt = (a, b) => {
  const dateA = joinedAtOf(a);
  const dateB = joinedAtOf(b);
  if (dateA !== dateB) return dateA < dateB ? -1 : 1;
  return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
};

const sortedMembers = computed(() => [...members.value].sort(byJoinedAt));
const activeMembers = computed(() =>
  sortedMembers.value.filter(m => m.enabled === true || String(m.enabled).toUpperCase() === 'TRUE')
);

const hasJoinedBy = (member, date) => {
  if (!date) return true;
  const joined = member.joined_at || member.created_at || '';
  if (!joined) return true;
  return String(joined).split(' ')[0].split('T')[0] <= String(date).split(' ')[0].split('T')[0];
};

const membersJoinedBy = (date) => activeMembers.value.filter(m => hasJoinedBy(m, date));

const membersOfWeek = (week) => membersJoinedBy(week ? week.end_date : null);
const rewards = ref([]);
const weeks = ref([]);
const workoutRecords = ref([]);
const workoutLogs = ref([]);
const systemLogs = ref([]);
const dashboardSummary = reactive({
  activeMemberCount: 0,
  weeklyWorkoutCount: 0,
  totalPrizeAmount: 0
});
const isLoading = ref(false);
const loadingText = ref('데이터를 불러오는 중입니다... 🚀');
// 첫 화면은 주소로 정한다(/members → 회원 관리). 주소 동기화는 App.vue
const currentView = ref(viewOfPath(window.location.pathname) ?? DEFAULT_VIEW);
const selectedWeekId = ref(null);
// 로그인한 계정 { name(앱에서 쓰는 이름. 회원이 연결돼 있으면 회원 이름이 먼저다, myName), nickname(카카오), role: 'SUPER_ADMIN' | 'VIEWER', memberId(연결된 회원, 없으면 null), testMode? } (apiLoadInitialData.me). testMode = 슈퍼어드민이 뷰어로 보는 중(role 은 VIEWER)
const me = ref(null);
const isSuperAdmin = computed(() => me.value?.role === 'SUPER_ADMIN');
const pendingAdmins = ref([]);
const unreadAlerts = ref([]);
const pendingAdminCount = computed(() => pendingAdmins.value.length);
const unreadAlertCount = computed(() => unreadAlerts.value.length);
const totalNotificationCount = computed(() => pendingAdminCount.value + unreadAlertCount.value);

const memberMap = computed(() => {
  const map = {};
  members.value.forEach(m => {
    map[m.id] = m;
  });
  return map;
});

// 화면에 보이는 내 이름: 연결된 회원이 있으면 그 회원 이름
const myName = computed(() => memberMap.value[me.value?.memberId]?.name || me.value?.name || me.value?.nickname || '');

const LOADING_PHRASES = [
  "주삼오공 멤버 데이터를 불러오는 중... 🏃‍♂️",
  "이번 주 오운완 기록을 집계하고 있습니다. ✨",
  "열심히 운동한 기록을 동기화 중... 📊",
  "리워드 정산 내역을 확인하고 있습니다. 💰",
  "관리자 페이지를 최적화하는 중... 🛠️",
  "잠시만 기다려주세요. 거의 다 되었습니다! 😊",
];

/**
 * Global Store Composable
 */
export function useStore() {
  return {
    members,
    sortedMembers,
    activeMembers,
    hasJoinedBy,
    membersJoinedBy,
    membersOfWeek,
    rewards,
    weeks,
    workoutRecords,
    workoutLogs,
    systemLogs,
    dashboardSummary,
    isLoading,
    loadingText,
    currentView,
    selectedWeekId,
    me,
    isSuperAdmin,
    myName,
    pendingAdmins,
    unreadAlerts,
    pendingAdminCount,
    unreadAlertCount,
    totalNotificationCount,
    
    memberMap,
    
    LOADING_PHRASES
  };
}
