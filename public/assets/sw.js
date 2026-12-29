// 가입 신청 알림. /sw.js 로 나간다(server/app.js). 화면 파일은 캐시하지 않는다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => e.waitUntil((async () => {
  // 신호에는 내용이 없다. 로그인이 풀렸거나 뷰어로 보는 중이면 이름을 받지 못한다
  let body = '새 가입 신청이 있어요';
  try {
    const res = await fetch('/api/rpc/apiGetPendingAdmins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"args":[]}' });
    const { success, data } = await res.json();
    if (success) {
      body = data.length === 0 ? '가입 신청 알림이 켜져 있어요' : `${data[0]}님${data.length > 1 ? ` 외 ${data.length - 1}명` : ''}이 승인을 기다려요`;
      await (data.length ? self.navigator.setAppBadge?.(data.length) : self.navigator.clearAppBadge?.());
    }
  } catch { /* 기본 문구로 */ }
  await self.registration.showNotification('주삼오공', { body, icon: '/assets/icon-192.png', tag: 'pending', renotify: true });
})()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [win] = await self.clients.matchAll({ type: 'window' });
    try {
      await win.focus();
      await win.navigate('/admins');
    } catch {
      await self.clients.openWindow('/admins');
    }
  })());
});
