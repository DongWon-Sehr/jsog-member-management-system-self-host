// /assets/* 를 뺀 모든 경로(public/_routes.json). 화면은 dist/index.html, 서버 코드는 server/.
import { createHandler } from '../server/app.js';

const handle = createHandler();
export const onRequest = (ctx) => handle(ctx.request, ctx.env, (p) => { ctx.waitUntil(p); });
