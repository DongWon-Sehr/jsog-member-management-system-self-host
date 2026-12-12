// Pages Functions 라우터. /assets/* 는 정적 파일(dist/_routes.json), 나머지는 모두 여기로 온다.
import { executeApi, hasApi } from './api.js';
import { KakaoOAuth, assertSameOrigin, currentUser, handleAuth } from './auth.js';
import { loadEnv } from './env.js';
import { isSuperAdmin } from './services/admin.js';
import { DEFAULT_VIEW, SUPER_ADMIN_VIEWS, VIEW_PATHS, viewOfPath } from '../src/viewPaths.js';

const MAX_BODY = 1024 * 1024; // 주차 플래너가 한 해(52주) 를 한 번에 보낸다
const COMMON_HEADERS = { 'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' };

const redirect = (location) => new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
const text = (status, body) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function readArgs(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw Object.assign(new Error('Payload too large'), { status: 413 });
  const args = raw ? (JSON.parse(raw).args ?? []) : [];
  if (!Array.isArray(args)) throw new Error('args must be an array');
  return args;
}

async function handleRpc(app, request, name) {
  if (!assertSameOrigin(request, app.env.appOrigin)) return json(403, { success: false, data: null, message: 'Forbidden origin' });
  const user = await currentUser(app, request);
  if (!user) return json(401, { success: false, data: null, message: '로그인이 필요합니다.' });
  if (!hasApi(name)) return json(404, { success: false, data: null, message: `Unknown RPC: ${name}` });
  let args;
  try {
    args = await readArgs(request);
  } catch (err) {
    return json(err.status || 400, { success: false, data: null, message: err.message });
  }
  return json(200, await executeApi(app.db, name, args, user));
}

async function route(app, request, url) {
  if (request.method === 'GET' && url.pathname === '/healthz') {
    await app.db.prepare('SELECT 1').first();
    return text(200, 'ok');
  }
  // 브라우저·크롤러가 아이콘 링크 없이 찾는 주소(iOS 는 홈 화면 추가 때 /apple-touch-icon*.png 도 찾는다)
  const ROOT_ICONS = { '/favicon.ico': '/assets/favicon-32.png', '/apple-touch-icon.png': '/assets/apple-touch-icon.png', '/apple-touch-icon-precomposed.png': '/assets/apple-touch-icon.png' };
  if ((request.method === 'GET' || request.method === 'HEAD') && ROOT_ICONS[url.pathname]) return app.assets.fetch(new URL(ROOT_ICONS[url.pathname], url));
  const auth = await handleAuth(app, request, url);
  if (auth) return auth;
  const rpc = request.method === 'POST' && url.pathname.match(/^\/api\/rpc\/(\w+)$/);
  if (rpc) return handleRpc(app, request, rpc[1]);
  const view = viewOfPath(url.pathname);
  if ((request.method === 'GET' || request.method === 'HEAD') && (url.pathname === '/' || view)) {
    const user = await currentUser(app, request);
    if (!user) return redirect('/login');
    // 메뉴마다 주소가 있다(/dashboard …). 뷰어는 슈퍼어드민 메뉴 주소로 와도 대시보드로
    if (!view || (SUPER_ADMIN_VIEWS.includes(view) && !isSuperAdmin(user))) return redirect(VIEW_PATHS[DEFAULT_VIEW]);
    const page = await app.assets.fetch(new URL('/', url));
    const res = new Response(page.body, page);
    res.headers.set('Cache-Control', 'no-store'); // 새 배포의 assets 이름(해시)을 바로 따라가게
    res.headers.set('X-Frame-Options', 'DENY');
    return res;
  }
  return text(404, 'Not Found');
}

/** oauth: 테스트용 카카오 대역(없으면 실제 KakaoOAuth). handle(request, bindings) — bindings = Pages env(DB, ASSETS, vars, 시크릿). */
export function createHandler({ oauth } = {}) {
  return async function handle(request, bindings) {
    const url = new URL(request.url);
    let res;
    try {
      const env = loadEnv(bindings);
      res = await route({ env, db: bindings.DB, assets: bindings.ASSETS, oauth: oauth ?? new KakaoOAuth(env) }, request, url);
    } catch (err) {
      console.error(`[http] ${request.method} ${url.pathname}: ${err.stack || err}`);
      res = text(500, 'Internal Server Error');
    }
    res = new Response(request.method === 'HEAD' ? null : res.body, res);
    for (const [k, v] of Object.entries(COMMON_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
    return res;
  };
}
