/**
 * Cloudflare bindings(wrangler.toml [vars], Pages 시크릿, 로컬 .env) → 앱 설정. 요청마다 부른다(가볍다).
 * 거부할 설정이면 throw → 라우터가 모든 요청을 500 으로 막는다.
 */
export function loadEnv(src = {}) {
  const env = {
    nodeEnv: src.NODE_ENV || 'development',
    appOrigin: (src.APP_ORIGIN || 'http://localhost:3400').replace(/\/$/, ''),
    appSecret: src.APP_SECRET || '',
    kakao: { restApiKey: src.KAKAO_REST_API_KEY || '', clientSecret: src.KAKAO_CLIENT_SECRET || '' },
  };
  const errors = [];
  if (env.appSecret.length < 32) errors.push('APP_SECRET 32자 미만');
  if (!env.kakao.restApiKey) errors.push('KAKAO_REST_API_KEY 없음');
  if (env.nodeEnv === 'production' && !env.appOrigin.startsWith('https://')) errors.push('APP_ORIGIN 이 https:// 가 아님');
  if (errors.length) throw new Error(`설정 거부: ${errors.join(', ')} (로컬 .env 또는 Cloudflare 시크릿)`);
  return env;
}
