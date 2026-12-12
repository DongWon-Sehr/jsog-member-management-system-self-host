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

const TITLE = '주삼오공 Admin';
// 카톡 미리보기는 설명을 한 줄(20자 남짓)만 보여 준다
const DESCRIPTION = '주 3회 오운완 공유방 운영 페이지';
// 미리보기 이미지를 바꾸면 이 값을 올리고 카카오 공유 디버거에서 캐시를 지운다
const OG_IMAGE_VERSION = '1';

/**
 * notice: 'pending' | 'rejected' | 'failed' | null (고정 문구만, 요청 값은 화면에 넣지 않는다).
 * origin: 링크 미리보기(카톡·슬랙)의 절대 주소. 로그인 전 / 는 여기로 오므로 미리보기 태그는 이 화면에 둔다.
 */
export function loginHtml({ notice = null, origin = '' } = {}) {
  const text = NOTICES[notice];
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>로그인 · ${TITLE}</title>
<meta name="description" content="${DESCRIPTION}" />
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/assets/favicon-32.png" sizes="32x32" type="image/png" />
<link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png?v=2" />
<link rel="manifest" href="/assets/manifest.webmanifest" />
<meta name="theme-color" content="#4f46e5" />
<meta name="apple-mobile-web-app-title" content="주삼오공" />
<meta name="mobile-web-app-capable" content="yes" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="${TITLE}" />
<meta property="og:title" content="${TITLE}" />
<meta property="og:description" content="${DESCRIPTION}" />
<meta property="og:url" content="${origin}/" />
<meta property="og:image" content="${origin}/assets/og.png?v=${OG_IMAGE_VERSION}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${TITLE}: 주 3회 오운완 공유방 운영 페이지" />
<meta property="og:locale" content="ko_KR" />
<meta name="twitter:card" content="summary_large_image" />
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f9fafb; color: #1f2937; font-family: Inter, system-ui, -apple-system, 'Apple SD Gothic Neo', sans-serif; }
  main { width: min(360px, calc(100% - 32px)); background: #fff; border-radius: 24px; box-shadow: 0 20px 40px rgba(0,0,0,.08); padding: 40px 28px; text-align: center; }
  .logo { display: block; margin: 0 auto 16px; }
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
  <img class="logo" src="/assets/favicon.svg" alt="" width="56" height="56" />
  <h1>주삼오공 <span>Admin</span></h1>
  <p class="sub">승인된 계정만 들어올 수 있습니다.</p>
  <form method="post" action="/auth/kakao"><button type="submit">카카오 로그인</button></form>
  ${text ? `<p class="notice${notice === 'pending' ? ' info' : ''}">${text}</p>` : ''}
</main>
</body>
</html>`;
}
