// 서버가 직접 그리는 HTML(로그인 화면). 앱 화면은 dist/index.html(Vite 빌드)을 ASSETS 에서 꺼내 준다.
export const sendHtml = (status, html, extraHeaders = {}) =>
  new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'",
      ...extraHeaders,
    },
  });

const NOTICES = {
  pending: '접근을 요청했습니다.<br>관리자가 승인하면 다시 로그인해 주세요.',
  rejected: '접근이 허용되지 않은 계정입니다.',
  failed: '카카오 로그인에 실패했습니다. 다시 시도해 주세요.',
};

/** notice: 'pending' | 'rejected' | 'failed' | null (고정 문구만, 요청 값은 화면에 넣지 않는다). */
export function loginHtml({ notice = null } = {}) {
  const text = NOTICES[notice];
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>로그인 · 주삼오공 Admin</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f9fafb; color: #1f2937; font-family: Inter, system-ui, -apple-system, 'Apple SD Gothic Neo', sans-serif; }
  main { width: min(360px, calc(100% - 32px)); background: #fff; border-radius: 24px; box-shadow: 0 20px 40px rgba(0,0,0,.08); padding: 40px 28px; text-align: center; }
  h1 { margin: 0 0 8px; font-size: 22px; font-weight: 900; }
  h1 span { color: #4f46e5; }
  p.sub { margin: 0 0 28px; color: #9ca3af; font-size: 14px; }
  button { width: 100%; height: 48px; border: 0; border-radius: 12px; background: #fee500; color: rgba(0,0,0,.85); font-size: 15px; font-weight: 700; cursor: pointer; }
  button:hover { filter: brightness(.97); }
  .notice { margin: 20px 0 0; padding: 12px; border-radius: 12px; background: #fef2f2; color: #b91c1c; font-size: 13px; line-height: 1.6; }
  .notice.info { background: #eef2ff; color: #4338ca; }
</style>
</head>
<body>
<main>
  <h1>주삼오공 <span>Admin</span></h1>
  <p class="sub">승인된 계정만 들어올 수 있습니다.</p>
  <form method="post" action="/auth/kakao"><button type="submit">카카오 로그인</button></form>
  ${text ? `<p class="notice${notice === 'pending' ? ' info' : ''}">${text}</p>` : ''}
</main>
</body>
</html>`;
}
