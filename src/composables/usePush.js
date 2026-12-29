// 가입 신청 알림(이 기기에서 켜고 끄기)과 앱 아이콘 숫자. 서버 쪽은 server/services/push.js, 알림을 띄우는 쪽은 public/assets/sw.js
import { ref } from 'vue';
import { useGas } from './useGas';

const { call } = useGas();
// 'unsupported' = 이 브라우저는 못 받음(아이폰은 홈 화면에 추가한 앱만 된다)
const pushState = ref('unsupported'); // 'unsupported' | 'denied' | 'off' | 'on'
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const subscription = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();

async function checkPush() {
  if (!supported) return;
  pushState.value = Notification.permission === 'denied' ? 'denied' : (await subscription()) ? 'on' : 'off';
}

/** 앱 아이콘 숫자 = 승인 대기 인원. 알림을 켠 기기만. */
async function syncBadge() {
  await checkPush();
  if (pushState.value !== 'on' || !navigator.setAppBadge) return;
  const { length } = await call('apiGetPendingAdmins');
  await (length ? navigator.setAppBadge(length) : navigator.clearAppBadge());
}

/** 누른 순간에 불러야 한다(허용 창은 누른 동작에서만 뜬다). */
async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted') return checkPush();
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  // 예전 서명 키로 등록된 것이 남아 있으면 새로 등록할 수 없다
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await call('apiGetPushKey') });
  try {
    await call('apiSavePushSubscription', sub.endpoint);
  } catch (err) {
    await sub.unsubscribe();
    throw err;
  }
  await syncBadge();
}

async function disablePush() {
  const sub = await subscription();
  if (sub) {
    await call('apiDeletePushSubscription', sub.endpoint);
    await sub.unsubscribe();
  }
  await navigator.clearAppBadge?.();
  await checkPush();
}

export const usePush = () => ({ pushState, checkPush, syncBadge, enablePush, disablePush });
