// 카카오 로그인. 누구나 로그인할 수 있지만 admins 에서 승인(APPROVED)된 계정만 들어온다(server/services/admin.js).
// 세션은 서명한 쿠키 하나("<회원번호>.<만료 epoch초>.<HMAC>"). 요청마다 admins 를 다시 보므로 비활성화하면 바로 막힌다.
// shortcut: 로그아웃은 이 브라우저 쿠키만 지운다. 모든 세션을 한 번에 끊어야 하면 APP_SECRET 을 바꾼다.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getApprovedUser, isSuperAdmin, recordLogin } from './services/admin.js';
import { notifySuperAdmins } from './services/push.js';
import { loginHtml, sendHtml } from './pages.js';
import { TEST_MODE_COOKIE } from '../src/composables/testMode.js';

export const SESSION_COOKIE = 'jsog_session';
const STATE_COOKIE = 'jsog_oauth_state';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;
const STATE_MAX_AGE = 10 * 60;

const sign = (purpose, payload, secret) => createHmac('sha256', secret).update(`${purpose}:${payload}`).digest('base64url');
export const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
const nowSec = () => Math.floor(Date.now() / 1000);

export const issueSession = (kakaoId, secret, now = nowSec()) => {
  const payload = `${kakaoId}.${now + SESSION_MAX_AGE}`;
  return `${payload}.${sign('session', payload, secret)}`;
};

/** 서명·만료가 맞는 세션 쿠키면 카카오 회원번호, 아니면 null. */
export function verifySession(value, env, now = nowSec()) {
  const [id, expStr, sig, extra] = String(value || '').split('.');
  const exp = Number(expStr);
  if (extra !== undefined || !id || !sig || !Number.isInteger(exp) || exp < now) return null;
  if (!safeEqual(sig, sign('session', `${id}.${exp}`, env.appSecret))) return null;
  return id;
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

const cookie = (name, value, maxAge, secure) => `${name}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;

/** 세션 쿠키의 승인된 계정 행(admins), 없으면 null. 테스트 모드인 슈퍼어드민은 뷰어로 돌려준다(권한을 낮추기만 하므로 쿠키에 서명이 필요 없다). */
export async function currentUser({ env, db }, request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const id = verifySession(cookies[SESSION_COOKIE], env);
  const user = id ? await getApprovedUser(db, id) : null;
  const viewAs = cookies[TEST_MODE_COOKIE];
  if (!viewAs || !isSuperAdmin(user)) return user;
  // 쿠키 값: '1' = 내 계정에 연결된 회원, 'none' = 연결 안 된 계정, 그 밖에는 회원 id
  return { ...user, role: 'VIEWER', testMode: true, member_id: viewAs === '1' ? user.member_id : viewAs === 'none' ? null : viewAs };
}

/** CSRF: 상태를 바꾸는 POST 는 같은 출처에서 온 것만. */
export function assertSameOrigin(request, appOrigin) {
  const origin = request.headers.get('origin');
  if (origin) return origin.replace(/\/$/, '') === appOrigin;
  try {
    return new URL(request.headers.get('referer') || '').origin === appOrigin;
  } catch {
    return false;
  }
}

/** 카카오 REST API. 회원번호(id) + 닉네임·프로필 사진(동의 항목, 없어도 동작). 비즈 앱 전환 불필요. */
export class KakaoOAuth {
  constructor(env) {
    this.cfg = env.kakao;
  }

  buildAuthorizeUrl(redirectUri, state) {
    return `https://kauth.kakao.com/oauth/authorize?${new URLSearchParams({ client_id: this.cfg.restApiKey, redirect_uri: redirectUri, response_type: 'code', state })}`;
  }

  /** @returns {Promise<{kakaoId: string, nickname: string, profileImage: string}>} */
  async exchangeCode(code, redirectUri) {
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: this.cfg.restApiKey, redirect_uri: redirectUri, code });
    if (this.cfg.clientSecret) body.set('client_secret', this.cfg.clientSecret);
    const tokenRes = await fetch('https://kauth.kakao.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body,
      signal: AbortSignal.timeout(10000),
    });
    const token = tokenRes.ok ? await tokenRes.json() : {};
    if (!token.access_token) throw new Error(`Kakao token exchange failed (${tokenRes.status})`);
    const meRes = await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000) });
    const me = meRes.ok ? await meRes.json() : {};
    if (!me.id) throw new Error(`Kakao profile failed (${meRes.status})`);
    const profile = me.kakao_account?.profile || {};
    const image = profile.thumbnail_image_url || '';
    return { kakaoId: String(me.id), nickname: profile.nickname || me.properties?.nickname || '', profileImage: image.startsWith('https://') ? image : '' };
  }
}

const redirect = (location, cookies = []) => {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
};
const forbidden = () => new Response('Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/** /login, /auth/*. 해당 없으면 null. */
export async function handleAuth(app, request, url) {
  const { env, db, oauth } = app;
  const { pathname: path } = url;
  const get = request.method === 'GET';
  const post = request.method === 'POST';
  const secure = env.appOrigin.startsWith('https://');
  const redirectUri = `${env.appOrigin}/auth/callback/kakao`;

  if (get && path === '/login') {
    if (await currentUser(app, request)) return redirect('/');
    const notice = ['pending', 'rejected', 'failed'].find((k) => url.searchParams.has(k)) || null;
    return sendHtml(200, loginHtml({ notice, origin: env.appOrigin }));
  }

  if (post && path === '/auth/kakao') {
    if (!assertSameOrigin(request, env.appOrigin)) return forbidden();
    const payload = `${randomBytes(16).toString('base64url')}.${nowSec() + STATE_MAX_AGE}`;
    const state = `${payload}.${sign('oauth-state', payload, env.appSecret)}`;
    return redirect(oauth.buildAuthorizeUrl(redirectUri, state), [cookie(STATE_COOKIE, state, STATE_MAX_AGE, secure)]);
  }
  if (get && path === '/auth/kakao') return redirect('/login');

  if (get && path === '/auth/callback/kakao') {
    const clearState = cookie(STATE_COOKIE, '', 0, secure);
    const state = url.searchParams.get('state') || '';
    const code = url.searchParams.get('code');
    const [nonce, expStr, sig] = state.split('.');
    const stateOk =
      code && nonce && sig && parseCookies(request.headers.get('cookie'))[STATE_COOKIE] === state &&
      Number(expStr) >= nowSec() && safeEqual(sig, sign('oauth-state', `${nonce}.${expStr}`, env.appSecret));
    // 사용자가 동의 화면에서 취소하면 error=access_denied 로 온다: 로그인 화면으로
    if (!stateOk) return redirect('/login', [clearState]);
    let profile;
    try {
      profile = await oauth.exchangeCode(code, redirectUri);
    } catch (err) {
      console.warn(`[auth] ${err.message}`);
      return redirect('/login?failed', [clearState]);
    }
    const user = await recordLogin(db, profile);
    // 처음 온 가입 신청만 알린다(대기 중에 다시 로그인하면 조용히)
    if (user.status === 'PENDING' && user.created_at === user.last_login_at) await app.waitUntil(notifySuperAdmins(db, env));
    if (user.status !== 'APPROVED') return redirect(`/login?${user.status.toLowerCase()}`, [clearState]);
    return redirect('/', [clearState, cookie(SESSION_COOKIE, issueSession(user.kakao_id, env.appSecret), SESSION_MAX_AGE, secure)]);
  }

  if (post && path === '/auth/logout') {
    if (!assertSameOrigin(request, env.appOrigin)) return forbidden();
    return redirect('/login', [cookie(SESSION_COOKIE, '', 0, secure), cookie(TEST_MODE_COOKIE, '', 0, secure)]);
  }
  return null;
}
