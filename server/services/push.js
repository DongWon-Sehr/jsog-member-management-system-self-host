// 가입 신청 알림(웹 푸시). 내용 없는 신호만 보내고, 문구와 숫자는 서비스 워커(public/assets/sw.js)가 로그인 쿠키로 받아 온다.
import { createECDH, createHmac } from 'node:crypto';
import { nowKst, rows, text } from '../util.js';

/** 서명 키(VAPID)는 APP_SECRET 에서 만든다: 따로 둘 시크릿이 없다. APP_SECRET 을 바꾸면 기기마다 알림을 껐다 켜야 한다. */
function vapidKeys(secret) {
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(createHmac('sha256', secret).update('vapid:v1').digest());
  return { d: ecdh.getPrivateKey(), pub: ecdh.getPublicKey() };
}

const b64 = (v) => Buffer.from(v).toString('base64url');

export const getPushKey = (db, user, env) => b64(vapidKeys(env.appSecret).pub);

async function send(env, endpoint) {
  const { d, pub } = vapidKeys(env.appSecret);
  const jwk = { kty: 'EC', crv: 'P-256', d: b64(d), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: env.appOrigin };
  const body = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(body));
  return fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `vapid t=${body}.${b64(sig)}, k=${b64(pub)}`, TTL: '86400', Urgency: 'high' },
    signal: AbortSignal.timeout(10000),
  });
}

/** 이 기기로 받기. 바로 신호를 한 번 보내 실제로 오는지 켠 사람이 볼 수 있게 한다. 못 보내면 저장하지 않는다. */
export async function savePushSubscription(db, user, env, endpoint) {
  const url = text(endpoint);
  if (!URL.canParse(url) || !url.startsWith('https://') || url.length > 2000) throw new Error('알림 주소가 올바르지 않습니다.');
  const res = await send(env, url);
  if (!res.ok) throw new Error(`알림 서버가 거절했습니다(${res.status}).`);
  await db
    .prepare('INSERT INTO push_subscriptions (endpoint, kakao_id, created_at) VALUES (?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET kakao_id = excluded.kakao_id')
    .bind(url, user.kakao_id, nowKst())
    .run();
  return true;
}

export async function deletePushSubscription(db, user, env, endpoint) {
  await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND kakao_id = ?').bind(text(endpoint), user.kakao_id).run();
  return true;
}

/** 승인된 슈퍼어드민의 모든 기기로. 실패해도 던지지 않는다(가입 신청은 그대로 된다). 없어진 기기는 지운다. */
export async function notifySuperAdmins(db, env) {
  try {
    const subs = await rows(
      db.prepare("SELECT s.endpoint FROM push_subscriptions s JOIN admins a ON a.kakao_id = s.kakao_id WHERE a.status = 'APPROVED' AND a.role = 'SUPER_ADMIN'"),
    );
    await Promise.all(subs.map(async ({ endpoint }) => {
      try {
        const res = await send(env, endpoint);
        if (res.status === 404 || res.status === 410) await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
        else if (!res.ok) console.warn(`[push] ${new URL(endpoint).host} ${res.status}`);
      } catch (err) {
        console.warn(`[push] ${err.message}`);
      }
    }));
  } catch (err) {
    console.error(`[push] ${err.stack || err}`);
  }
}
