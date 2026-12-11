import { createHandler } from '../server/app.js';
import { openSqlite } from '../scripts/sqlite.js';
import { d1 } from './d1.js';

export const ORIGIN = 'http://localhost:3400';
export const BINDINGS = { NODE_ENV: 'test', APP_ORIGIN: ORIGIN, APP_SECRET: 'test-secret-0123456789abcdef0123456789', KAKAO_REST_API_KEY: 'test-key' };

/** 테스트용 카카오 대역: 콜백의 code 가 곧 카카오 회원번호, 닉네임은 '닉<번호>'. */
export const fakeKakao = {
  buildAuthorizeUrl: (redirectUri, state) => `https://kauth.example.test/authorize?${new URLSearchParams({ redirect_uri: redirectUri, state })}`,
  exchangeCode: async (code) => {
    if (code === 'boom') throw new Error('kakao down');
    return { kakaoId: code, nickname: `닉${code}`, profileImage: '' };
  },
};

/** ASSETS 대역: '/' 에 앱 화면. */
const ASSETS = { fetch: async () => new Response('<!DOCTYPE html><div id="app"></div>', { headers: { 'Content-Type': 'text/html' } }) };

export function makeApp(bindings = {}) {
  const raw = openSqlite();
  const db = d1(raw);
  const handle = createHandler({ oauth: fakeKakao });
  const env = { ...BINDINGS, DB: db, ASSETS, ...bindings };
  const request = (path, init = {}) => handle(new Request(ORIGIN + path, { redirect: 'manual', ...init }), env);
  return { raw, db, request };
}

/** 카카오 로그인을 끝까지 거쳐 세션 쿠키("name=value")를 얻는다. 승인 전이면 cookie 는 undefined. 처음 로그인한 번호가 SUPER_ADMIN. */
export async function login(app, kakaoId = '1111') {
  const start = await app.request('/auth/kakao', { method: 'POST', headers: { origin: ORIGIN } });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const stateCookie = start.headers.get('set-cookie').split(';')[0];
  const cb = await app.request(`/auth/callback/kakao?code=${kakaoId}&state=${encodeURIComponent(state)}`, { headers: { cookie: stateCookie } });
  const session = cb.headers.getSetCookie().find((c) => c.startsWith('jsog_session=') && !c.includes('Max-Age=0'));
  return { cb, cookie: session?.split(';')[0] };
}

export async function rpc(app, cookie, name, ...args) {
  const res = await app.request(`/api/rpc/${name}`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ args }),
  });
  return { status: res.status, body: await res.json() };
}

export function addMember(raw, { id = crypto.randomUUID(), name = '회원', enabled = 1 } = {}) {
  raw.prepare("INSERT INTO member (id, name, created_at, updated_at, enabled) VALUES (?, ?, '2026-01-01 00:00:00', '2026-01-01 00:00:00', ?)").run(id, name, enabled);
  return id;
}

export function addWeek(raw, { year = 2026, month = 5, week_number = 1, start_date = '2026-05-04', end_date = '2026-05-10', is_rest_week = 0, id = crypto.randomUUID() } = {}) {
  raw.prepare("INSERT INTO workout_weeks (id, year, month, week_number, start_date, end_date, created_at, is_rest_week) VALUES (?, ?, ?, ?, ?, ?, '2026-01-01 00:00:00', ?)")
    .run(id, year, month, week_number, start_date, end_date, is_rest_week);
  return id;
}
