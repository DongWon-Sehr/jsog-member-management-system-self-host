// 관리자 알림(가입 신청·봇 장애). /sw.js 로 나간다(server/app.js). 화면 파일은 캐시하지 않는다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => e.waitUntil((async () => {
  // 신호에는 내용이 없다. 로그인이 풀렸거나 뷰어로 보는 중이면 세부 내용을 받지 못한다
  let body = '새 알림이 있어요';
  let url = '/admins';
  try {
    const res = await fetch('/api/rpc/apiGetNotifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"args":[]}' });
    const { success, data } = await res.json();
    if (success && data) {
      const pending = data.pendingAdmins || [];
      const alerts = data.unreadAlerts || [];
      const total = data.total ?? (pending.length + alerts.length);
      if (total === 0) {
        body = '관리자 알림이 켜져 있어요';
      } else if (alerts.length > 0) {
        body = `${alerts[0].title}${total > 1 ? ` 외 알림 ${total - 1}건` : ''}`;
        url = '/?alerts=1';
      } else {
        body = `${pending[0]}님${pending.length > 1 ? ` 외 ${pending.length - 1}명` : ''}이 승인을 기다려요`;
        url = '/admins';
      }
      await (total ? self.navigator.setAppBadge?.(total) : self.navigator.clearAppBadge?.());
    }
  } catch { /* 기본 문구로 */ }
  await self.registration.showNotification('주삼오공', { body, icon: '/assets/icon-192.png', tag: 'admin-alert', renotify: true, data: { url } });
})()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = e.notification.data?.url || '/admins';
  e.waitUntil((async () => {
    const [win] = await self.clients.matchAll({ type: 'window' });
    try {
      await win.focus();
      await win.navigate(target);
    } catch {
      await self.clients.openWindow(target);
    }
  })());
});
