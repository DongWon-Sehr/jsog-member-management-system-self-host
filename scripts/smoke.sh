#!/bin/sh
# 실제 런타임 스모크: wrangler pages dev(workerd) + 임시 로컬 D1. Cloudflare 계정·카카오 키 없이 돈다.
# 라우팅, node:crypto(세션 서명), D1, ASSETS('/' 앱 화면, /assets/*) 를 본다. 세션은 임시 D1 에 넣은 SUPER_ADMIN + 테스트 비밀키로 서명한 쿠키.
# --binding 값만 쓰므로 개발자의 .env·로컬 D1 은 건드리지 않는다. 먼저 npm run build.
set -eu
PORT="${SMOKE_PORT:-8798}"
BASE="http://localhost:$PORT"
STATE="$(mktemp -d)"
LOG="$STATE/dev.log"
SECRET=smoke-secret-0123456789abcdef0123456789
WRANGLER=./node_modules/.bin/wrangler
export WRANGLER_SEND_METRICS=false CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false
PID=""
cleanup() { [ -n "$PID" ] && kill "$PID" 2>/dev/null; rm -rf "$STATE"; }
trap cleanup EXIT
fail() { echo "[smoke] FAIL: $1"; tail -40 "$LOG" 2>/dev/null; exit 1; }

[ -f dist/index.html ] || fail "npm run build 를 먼저 실행하세요"
"$WRANGLER" d1 migrations apply jsog --local --persist-to "$STATE" >/dev/null
"$WRANGLER" d1 execute jsog --local --persist-to "$STATE" --command "INSERT INTO admins (kakao_id, nickname, role, status, created_at, updated_at, last_login_at) VALUES ('1', 'smoke', 'SUPER_ADMIN', 'APPROVED', '', '', '')" >/dev/null
"$WRANGLER" pages dev --port "$PORT" --persist-to "$STATE" --show-interactive-dev-session=false \
  -b NODE_ENV=development -b "APP_ORIGIN=$BASE" -b "APP_SECRET=$SECRET" -b KAKAO_REST_API_KEY=smoke-key >"$LOG" 2>&1 &
PID=$!
i=0
until curl -fsS "$BASE/healthz" >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -gt 90 ] && fail "서버가 90초 안에 뜨지 않음"; sleep 1
done
COOKIE="jsog_session=$(APP_SECRET="$SECRET" node --input-type=module -e 'import { issueSession } from "./server/auth.js"; console.log(issueSession("1", process.env.APP_SECRET))')"
ASSET="$(sed -n 's#.*src="\(/assets/[^"]*\.js\)".*#\1#p' dist/index.html)"

[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/login")" = 200 ] || fail "/login"
[ "$(curl -s -o /dev/null -w '%{redirect_url}' "$BASE/")" = "$BASE/login" ] || fail "로그인 전 / → /login"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "origin: $BASE" "$BASE/api/rpc/apiLoadInitialData")" = 401 ] || fail "세션 없는 RPC 401"
curl -s -o /dev/null -w '%{redirect_url}' -X POST -H "origin: $BASE" "$BASE/auth/kakao" | grep -q '^https://kauth.kakao.com/oauth/authorize?client_id=smoke-key' || fail "/auth/kakao → 카카오"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE$ASSET")" = 200 ] || fail "$ASSET"
curl -s -b "$COOKIE" "$BASE/dashboard" | grep -q "$ASSET" || fail "로그인 후 /dashboard 앱 화면"
curl -s -b "$COOKIE" -H "origin: $BASE" -H 'content-type: application/json' -d '{"args":["스모크","",{}]}' "$BASE/api/rpc/apiAddMember" | grep -q '"success":true' || fail "apiAddMember"
curl -s -b "$COOKIE" -H "origin: $BASE" -H 'content-type: application/json' -d '{"args":[]}' "$BASE/api/rpc/apiLoadInitialData" \
  | grep -q '"activeMemberCount":1' || fail "apiLoadInitialData"
echo "[smoke] ok"
