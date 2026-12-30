// Pages Functions 라우터. /assets/* 는 정적 파일(dist/_routes.json), 나머지는 모두 여기로 온다.
import { executeApi, hasApi } from './api.js';
import { KakaoOAuth, assertSameOrigin, currentUser, handleAuth, safeEqual } from './auth.js';
import { NOTICE_KINDS, botCommand, botNotice, isRestWeekNow } from './services/bot.js';
import { getPhraseGroups } from './services/phrase.js';
import { loadEnv } from './env.js';
import { isSuperAdmin } from './services/admin.js';
import { notifySuperAdmins } from './services/push.js';
import { addAlert, checkBotHealth, recordHeartbeat } from './services/systemLog.js';
import { DEFAULT_VIEW, SUPER_ADMIN_VIEWS, VIEW_PATHS, viewOfPath } from '../src/viewPaths.js';

const MAX_BODY = 1024 * 1024; // 주차 플래너가 한 해(52주) 를 한 번에 보낸다
const MAX_BOT_BODY = 8 * 1024;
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
  return json(200, await executeApi(app.db, name, args, user, app.env));
}

/** 인증봇(docs/kakao-bot.md 5-1). 쿠키·같은 출처 대신 Bearer JSOG_BOT_TOKEN. */
async function handleBot(app, request) {
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${app.env.bot.token}`)) return json(401, { error: 'unauthorized' });
  // 한도는 본문을 다 읽기 전에 Content-Length 로 먼저 막는다
  if (Number(request.headers.get('content-length')) > MAX_BOT_BODY) return json(413, { error: 'Payload too large' });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BOT_BODY) return json(413, { error: 'Payload too large' });
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    return json(400, { error: 'invalid JSON' });
  }
  const { roomId, chatLogId, threadId, senderKey, senderName, text, postedAt } = body ?? {};
  // roomId·chatLogId 는 큰 정수라 문자열로 받는다(Number 정밀도 손실 방지). threadId 는 0 또는 값(앱 답장 위치용, 서버는 안 씀).
  const str = (v) => typeof v === 'string' && v;
  const idish = (v) => (typeof v === 'string' ? v !== '' : Number.isFinite(v));
  if (!str(roomId) || !str(senderKey) || !str(senderName) || typeof text !== 'string' || !text || !idish(chatLogId) || !Number.isFinite(postedAt)) {
    return json(400, { error: 'roomId·senderKey·senderName·text(문자열), chatLogId·postedAt 이 필요합니다.' });
  }
  return json(200, { reply: await botCommand(app.db, app.env.bot, { roomId, chatLogId: String(chatLogId), threadId, senderKey, senderName, text, postedAt }) });
}

/** 봇 앱 배치 안내 문구(docs/kakao-bot.md 5-1a): GET ?kind=weekEnd|weekStart|phrase(&group=N) → { reply }(null 이면 보내지 않음). */
async function handleBotNotice(app, request, url) {
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${app.env.bot.token}`)) return json(401, { error: 'unauthorized' });
  const kind = url.searchParams.get('kind');
  if (!NOTICE_KINDS.includes(kind)) return json(400, { error: `kind 는 ${NOTICE_KINDS.join('·')} 중 하나여야 합니다.` });
  const group = url.searchParams.get('group');
  if (kind === 'phrase' && !/^\d+$/.test(group ?? '')) return json(400, { error: 'kind=phrase 는 group(그룹 번호)이 필요합니다.' });
  return json(200, { reply: await botNotice(app.db, kind, Date.now(), group) });
}

/** 봇 앱 배치의 "휴식주에는 보내지 않기" 용: { restWeek }. */
async function handleBotWeek(app, request) {
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${app.env.bot.token}`)) return json(401, { error: 'unauthorized' });
  return json(200, { restWeek: await isRestWeekNow(app.db) });
}

/** 봇 앱 배치 모달 드롭다운용 문구 그룹 목록: { groups: [{ id, name, count }] }. */
async function handleBotPhraseGroups(app, request) {
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${app.env.bot.token}`)) return json(401, { error: 'unauthorized' });
  const groups = (await getPhraseGroups(app.db)).map((g) => ({ id: g.id, name: g.name, count: g.phrases.length }));
  return json(200, { groups });
}

/** 봇 앱 장애 알림 웹훅: POST { kind?, title, message? } → logs(alert_state='UNREAD') + 슈퍼어드민 웹 푸시. */
async function handleBotAlert(app, request) {
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${app.env.bot.token}`)) return json(401, { error: 'unauthorized' });
  if (Number(request.headers.get('content-length')) > MAX_BOT_BODY) return json(413, { error: 'Payload too large' });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BOT_BODY) return json(413, { error: 'Payload too large' });
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    return json(400, { error: 'invalid JSON' });
  }
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title) return json(400, { error: 'title 이 필요합니다.' });
  const alert = await addAlert(app.db, {
    kind: typeof body.kind === 'string' ? body.kind : 'error',
    title,
    message: typeof body.message === 'string' ? body.message : '',
  });
  await app.waitUntil(notifySuperAdmins(app.db, app.env));
  return json(200, { ok: true, id: alert.id });
}

/** 봇 공기계 5분 하트비트 수신: POST { battery?, charging?, listenerConnected? }. */
async function handleBotHeartbeat(app, request) {
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${app.env.bot.token}`)) return json(401, { error: 'unauthorized' });
  if (Number(request.headers.get('content-length')) > MAX_BOT_BODY) return json(413, { error: 'Payload too large' });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BOT_BODY) return json(413, { error: 'Payload too large' });
  let body = {};
  if (buf.byteLength > 0) {
    try {
      body = JSON.parse(new TextDecoder().decode(buf)) ?? {};
    } catch {
      return json(400, { error: 'invalid JSON' });
    }
  }
  const { alerted } = await recordHeartbeat(app.db, {
    battery: body.battery,
    charging: body.charging,
    listenerConnected: body.listenerConnected !== false,
  });
  if (alerted) await app.waitUntil(notifySuperAdmins(app.db, app.env));
  return json(200, { ok: true });
}

/** UptimeRobot 5분 폴링용 봇 생존 검사: 15분 초과 시 1회 알림 발송 + 503. 민감 정보 미노출. */
async function handleBotHealth(app) {
  const { ok, status, alerted } = await checkBotHealth(app.db);
  if (alerted) await app.waitUntil(notifySuperAdmins(app.db, app.env));
  return text(ok ? 200 : 503, ok ? 'ok' : status);
}

async function route(app, request, url) {
  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/healthz') {
    await app.db.prepare('SELECT 1').first();
    return text(200, 'ok');
  }
  // 서비스 워커는 / 에 있어야 모든 화면을 맡는다
  // 브라우저·크롤러가 아이콘 링크 없이 찾는 주소(iOS 는 홈 화면 추가 때 /apple-touch-icon*.png 도 찾는다)
  const ROOT_FILES = { '/sw.js': '/assets/sw.js', '/favicon.ico': '/assets/favicon-32.png', '/apple-touch-icon.png': '/assets/apple-touch-icon.png', '/apple-touch-icon-precomposed.png': '/assets/apple-touch-icon.png' };
  if ((request.method === 'GET' || request.method === 'HEAD') && ROOT_FILES[url.pathname]) return app.assets.fetch(new URL(ROOT_FILES[url.pathname], url));
  if (request.method === 'POST' && url.pathname === '/api/bot/command' && app.env.bot) return handleBot(app, request);
  if (request.method === 'GET' && url.pathname === '/api/bot/notice' && app.env.bot) return handleBotNotice(app, request, url);
  if (request.method === 'GET' && url.pathname === '/api/bot/week' && app.env.bot) return handleBotWeek(app, request);
  if (request.method === 'GET' && url.pathname === '/api/bot/phrase-groups' && app.env.bot) return handleBotPhraseGroups(app, request);
  if (request.method === 'POST' && url.pathname === '/api/bot/alert' && app.env.bot) return handleBotAlert(app, request);
  if (request.method === 'POST' && url.pathname === '/api/bot/heartbeat' && app.env.bot) return handleBotHeartbeat(app, request);
  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/api/bot/health' && app.env.bot) return handleBotHealth(app);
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

/** oauth: 테스트용 카카오 대역(없으면 실제 KakaoOAuth). handle(request, bindings, waitUntil) — bindings = Pages env(DB, ASSETS, vars, 시크릿), waitUntil 이 없으면(테스트) 뒷일을 기다린다. */
export function createHandler({ oauth } = {}) {
  return async function handle(request, bindings, waitUntil = (p) => p) {
    const url = new URL(request.url);
    let res;
    try {
      const env = loadEnv(bindings);
      res = await route({ env, db: bindings.DB, assets: bindings.ASSETS, waitUntil, oauth: oauth ?? new KakaoOAuth(env) }, request, url);
    } catch (err) {
      console.error(`[http] ${request.method} ${url.pathname}: ${err.stack || err}`);
      res = text(500, 'Internal Server Error');
    }
    res = new Response(request.method === 'HEAD' ? null : res.body, res);
    for (const [k, v] of Object.entries(COMMON_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
    return res;
  };
}
