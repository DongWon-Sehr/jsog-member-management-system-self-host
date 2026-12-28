// 메뉴 ↔ 주소. 서버(server/app.js)와 화면(App.vue)이 같이 쓴다.
export const VIEW_PATHS = {
  Dashboard: '/dashboard',
  Members: '/members',
  WorkoutRecords: '/workouts',
  Rewards: '/rewards',
  Reports: '/reports',
  Logs: '/logs',
  Phrases: '/phrases',
  Admins: '/admins',
};

/** 슈퍼어드민만 여는 메뉴(뷰어에게 숨기고, 주소로 들어오면 대시보드로 보낸다). */
export const SUPER_ADMIN_VIEWS = ['Members', 'Logs', 'Phrases', 'Admins'];

export const DEFAULT_VIEW = 'Dashboard';

/** 주소 → 메뉴 id. 모르는 주소면 null. */
export const viewOfPath = (path) => Object.keys(VIEW_PATHS).find((k) => VIEW_PATHS[k] === path) ?? null;
