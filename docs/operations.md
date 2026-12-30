# 주삼오공 Admin Self-Host — 운영 가이드

**프로젝트명:** `jsog-member-management-system-self-host`  
**문서 유형:** 카카오 로그인 설정·로컬 개발·시딩·배포·복구·인증봇 운영 절차  
**버전:** Draft 0.22  
**최근작성일:** 2026.12.31 01:02:00  
**관련 문서:** [README](../README.md) · [CHANGELOG.md](./CHANGELOG.md) · [kakao-bot.md](./kakao-bot.md)

## 1. 카카오 로그인 설정 (developers.kakao.com)

1. 내 애플리케이션 → 애플리케이션 추가.
2. **카카오 로그인** 을 활성화하고 Redirect URI 를 등록한다.
   - 로컬: `http://localhost:3400/auth/callback/kakao`
   - 운영: `https://<운영 도메인>/auth/callback/kakao`
3. 동의 항목에서 **닉네임** · **프로필 사진** 을 켠다(선택 동의로 충분). 승인 화면에 이름·사진이 나온다. 꺼도 로그인은 된다. 비즈 앱 전환은 필요 없다.
4. 앱 키의 **REST API 키** → `KAKAO_REST_API_KEY`. 보안 → Client Secret 을 켰다면 그 값 → `KAKAO_CLIENT_SECRET`.

### 권한과 승인

권한은 **슈퍼어드민** (모든 기능)과 **뷰어** (조회만) 둘이다. 카카오 회원번호는 아무도 알 필요가 없다.

- **첫 슈퍼어드민** : 배포 직후 본인이 가장 먼저 로그인한다. 승인된 슈퍼어드민이 없을 때 로그인한 사람이 자동으로 슈퍼어드민이 된다(로컬 D1 도 같다).
- **뷰어 추가** : 그 사람이 카카오 로그인 → "접근을 요청했습니다" 화면 → 슈퍼어드민이 회원 관리의 **로그인 계정** 탭 승인 대기에서 닉네임·사진을 보고 **연결된 회원** 을 고른 뒤 **승인** → 그 사람이 다시 로그인. 회원이 아닌 사람은 `연결 안 함` 으로 승인한다.
- **회원 연결** : 계정에 회원을 연결하면 그 사람이 리포트의 **내 리포트** 에서 자기 기록을 본다. 승인된 계정은 로그인 계정 탭에서 고르는 즉시 저장되고, 슈퍼어드민 자신(`(나)`)도 여기서 연결한다. 회원 한 명은 계정 하나에만 연결된다. 다시 로그인해도 연결은 남는다.
- **이름** : 카카오 닉네임이 이상하면 본인이 **마이페이지** 에서, 또는 슈퍼어드민이 로그인 계정 탭의 점 세 개 메뉴 → **이름 수정** 에서 고친다. 회원이 연결된 계정은 회원 이름을 쓰므로 고칠 수 없다(회원 명단에서 바꾼다). 처음 로그인할 때의 카카오 닉네임이 저장돼 있고, 고친 뒤에는 다시 로그인해도 남는다.
- **관리자 알림** : 슈퍼어드민이 받을 기기마다 **마이페이지** → **관리자 알림** 을 켠다. 켜면 확인용 알림이 한 번 온다. 아이폰은 사파리에서 홈 화면에 추가한 앱에서만 켤 수 있다(iOS 16.4 이상). 새 가입 신청이나 봇 장애·하트비트 단절이 오면 푸시가 뜨고, 앱 상단 🔔 알림함과 OS 앱 아이콘 숫자(승인 대기 + 미확인 장애)가 갱신된다. 모바일 하단 **더보기** 와 **회원 관리** 메뉴에는 승인 대기 인원 빨간 숫자 배지가 뜬다. 안드로이드는 앱 아이콘 숫자가 점으로 보일 수 있다.
- **비활성화** : 로그인 계정 탭의 점 세 개 메뉴에서 **비활성화** 하면 다음 요청부터 막힌다. 계정은 삭제되지 않는다. 자기 자신은 바꿀 수 없다. 거절·비활성화하면 회원 연결도 지워져 그 회원을 다른 계정에 연결할 수 있고, 다시 승인할 때는 회원을 다시 골라야 한다.
- 뷰어는 대시보드·운동 기록·리워드·리포트만 **읽기 전용** 으로 본다(리포트의 개인 부분은 슈퍼어드민도 자기 것만 보인다. 화면에서만 가린 것이고, 운동 기록 탭에서는 모든 회원의 기록을 볼 수 있다). 회원 관리(로그인 계정 포함)·시스템 로그·챗봇 설정 메뉴는 보이지 않고 주소로 와도 대시보드로 보낸다. 운동 기록에서는 회원별 기록을 열어 볼 수만 있고(추가·수정·삭제·메모·슈퍼패스·주차 설정·카톡 가져오기 없음), 리워드는 목록과 상세(보기 전용 창)만 본다. 회원 이메일·계좌번호는 서버가 응답에서 지우고, 저장·수정 호출은 서버가 거부한다.
- **테스트 모드** : 슈퍼어드민이 사이드바 아래(좁은 화면은 맨 위)의 **뷰어로 보기** 를 누르고 누구로 볼지 고르면 그 브라우저가 뷰어 권한으로 바뀐다(메뉴·주소·개인정보 가림·저장 거부 모두 서버가 뷰어와 똑같이 처리). 같은 자리에 생기는 **종료** 로 돌아오고, 로그아웃해도 꺼진다. 고른 회원에 연결된 뷰어처럼 내 리포트와 돌아보기를 보며, 그 옆의 회원 이름을 누르면 다른 회원을 고른다(저장된 회원 연결은 바뀌지 않음). 첫 데이터를 못 받아도 **종료** 는 보인다. 같은 브라우저의 다른 탭에도 적용된다. 쿠키 `jsog_test_mode` 는 슈퍼어드민의 권한을 낮추기만 하고 뷰어에게는 아무 효과가 없다.
- 모든 세션을 한 번에 끊으려면 `APP_SECRET` 을 바꾼다. 알림 서명 키도 여기서 만들므로 바꾼 뒤에는 기기마다 관리자 알림을 껐다 켠다.

## 2. 로컬 개발

```bash
nvm use && npm ci
cp .env.example .env   # 값 채우기
npm run dev            # http://localhost:3400
```

`npm run dev` 는 Vite 빌드 → 로컬 D1 마이그레이션 → `wrangler pages dev` 다. 화면을 고치면 다시 실행한다(핫 리로드 없음). 로컬 D1 은 `.wrangler/state/` 에 있다.

### 카톡 대화로 운동 기록 가져오기

1. 카카오톡 PC/모바일에서 단톡방 **대화 내보내기** 로 CSV(`Date,User,Message`)를 받는다.
2. 운동 기록 탭에서 주차를 고르고 💬 버튼 → 파일을 올린다. 그 주차 밖 메시지는 버린다.
3. 회원별 칩(선택 / 집계표)이 노란색인 사람부터 본다. "사진만"·"회원 모름"·"같은 날 같은 운동 있음" 행은 기본 해제이니 확인 후 체크한다.
4. **N건 등록** . 같은 파일을 다시 올려도 이미 등록된 행은 "등록됨" 으로 빠진다.

## 3. 시딩 (구글 시트 → D1, 첫 이전 1회)

1. 구글 시트의 탭 6개(member, workout_weeks, workout_records, workout_logs, rewards_log, logs)를 CSV 로 내려받아 `seed/` 에 둔다. 파일 이름은 `<아무 이름> - <탭 이름>.csv`. `seed/` 는 개인정보라 커밋하지 않는다.
2. `npm run seed -- --dry-run` 으로 행 수를 확인한다.
3. 로컬: `npm run seed`. 운영: `npx wrangler login` 후 `npm run seed -- --remote` (첫 배포로 마이그레이션이 끝난 뒤).

회원이 한 명이라도 있는 DB 에는 넣지 않는다. 다시 넣으려면 로컬은 `.wrangler/state/` 를 지우고 `npm run dev` 부터 다시 한다.

## 4. 배포 (GitHub Actions → Cloudflare Pages)

`main` 에 머지하면 Deploy 워크플로가 CI → D1 마이그레이션 → 시크릿 동기화 → Pages 배포 → `/healthz` 를 돈다.

배포 스텝은 **새 deployment URL 의 `/healthz` 본문이 `ok` 인지** 로 Functions 탑재를 검증한다. `wrangler pages deploy` 가 가끔 Functions 없이 뜨면(모든 POST 405, `/healthz` 가 `index.html`) **자동으로 재배포**(최대 3회)하고, 3회 모두 실패하면 워크플로를 실패시킨다. 새 배포가 정상인데 `APP_ORIGIN/healthz` 가 아직 `ok` 가 아니면 production alias 전파 지연일 수 있어 경고만 남긴다.

GitHub environment `prod` 에 둘 값:

| 종류 | 이름 | 값 |
| --- | --- | --- |
| 시크릿 | `CLOUDFLARE_API_TOKEN` | Pages 편집 + D1 편집 권한 토큰 |
| 시크릿 | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 계정 id |
| 시크릿 | `APP_SECRET` | `openssl rand -base64 48` |
| 시크릿 | `KAKAO_REST_API_KEY` | 1장 |
| 시크릿 | `KAKAO_CLIENT_SECRET` | 1장(켰을 때만) |
| 시크릿 | `JSOG_BOT_TOKEN` | 인증봇 토큰 `openssl rand -base64 32`(6장). 비우면 인증봇 꺼짐 |
| 변수 | `CF_PAGES_PROJECT` | Pages 프로젝트 이름(예: `jsog`) |
| 변수 | `APP_ORIGIN` | `https://<운영 도메인>` |
| 변수 | `JSOG_BOT_NAME` | 봇 계정의 방 닉네임, `@` 뺀 것(예: `인증봇`) |

### 아이콘·링크 미리보기

- 파비콘·홈 화면 아이콘·미리보기 이미지는 `public/assets/` 에 있다(`favicon.svg` 가 원본: Phosphor "barbell" bold, 인디고 `#4f46e5`). iOS 는 `apple-touch-icon.png`(꽉 찬 사각형, iOS 가 모서리를 깎는다), Android 는 manifest 의 `icon-*.png`(any)와 `icon-maskable-*.png`(maskable: 바벨이 안쪽 80% 원 안에 있어야 기기 모양대로 잘려도 안 잘린다). 홈 화면에 추가하면 `manifest.webmanifest` 의 이름(주삼오공)·아이콘으로 `/dashboard` 가 열린다. 아이콘을 바꾸면 `apple-touch-icon` 링크의 `?v=` 를 올린다(`index.html`, `server/pages.js`). iOS 에서 예전 아이콘이나 첫 글자가 보이면 홈 화면 바로가기를 지우고 설정 → 앱 → Safari → 고급 → 웹 사이트 데이터에서 jsog.pages.dev 를 지운 뒤 다시 추가한다.
- 카톡·슬랙 미리보기는 로그인 화면의 og 태그(`server/pages.js`)를 읽는다. 이미지나 문구를 바꾸면 `OG_IMAGE_VERSION` 을 올리고, [카카오 공유 디버거](https://developers.kakao.com/tool/debugger/sharing)에 운영 주소를 넣어 캐시를 초기화한다.
- 1년 캐시는 이름에 해시가 붙는 빌드 파일(`/assets/app/*`)에만 건다(`public/_headers`). 아이콘처럼 이름이 고정인 파일은 바꾸면 바로 반영된다.

첫 배포가 끝나면 바로 로그인해 슈퍼어드민이 된다(1장). 첫 배포는 D1 을 만들고 경고로 id 를 알려 준다. 그 id 를 `wrangler.toml` 의 `database_id` 에 넣어 커밋한다. 커스텀 도메인은 Pages 프로젝트 → Custom domains 에서 붙이고, 카카오 Redirect URI·`APP_ORIGIN` 을 같은 도메인으로 맞춘다.

## 5. 백업·복구

- D1 Time Travel 이 30일치를 보관한다: `npx wrangler d1 time-travel info jsog` → `npx wrangler d1 time-travel restore jsog --timestamp=<시각>`.
- 파일 백업: `npx wrangler d1 export jsog --remote --output backup.sql`.

## 6. 인증봇

단톡방에서 `@인증봇 /운동인증` 양식처럼 멘션과 `/` 명령을 보내면 봇 폰이 `POST /api/bot/command` 로 넘기고, 서버가 운동 기록을 등록·수정·취소한 뒤 집계표를 답장으로 돌려준다(2.4.0~). 명령·규칙·API 는 [kakao-bot.md](./kakao-bot.md).

### 켜기

1. `JSOG_BOT_TOKEN` 을 만든다: `openssl rand -base64 32`. GitHub environment `prod` 에 시크릿 `JSOG_BOT_TOKEN`, 변수 `JSOG_BOT_NAME` 을 넣는다(4장 표). 대상 방은 봇 앱에서 고른다(서버 설정 없음). 로컬은 `.env`.
2. `main` 배포(마이그레이션 `0004_bot_commands` 와 시크릿 동기화가 같이 돈다).
3. 폰 없이 확인한다. 이번 주 주차가 등록돼 있어야 한다.

   ```bash
   curl -sS -X POST "$APP_ORIGIN/api/bot/command" \
     -H "Authorization: Bearer $JSOG_BOT_TOKEN" -H 'Content-Type: application/json' \
     -d "{\"roomId\":\"<방 chat_id>\",\"chatLogId\":\"$(date +%s)\",\"threadId\":0,\"senderKey\":\"test-key\",\"senderName\":\"<회원 이름>\",\"text\":\"@$JSOG_BOT_NAME /인증현황\",\"postedAt\":$(date +%s)000}"
   ```

   `{"reply":"@<회원 이름>\n… 주차 …"}` 처럼 이번 주 집계표(휴식주면 휴식주 안내)가 오면 된다. `404` 면 `JSOG_BOT_TOKEN` 이 비어 있고, `401` 이면 토큰이 다르다. `/인증현황` 은 아무것도 바꾸지 않는다. 처음엔 `senderName` 이 회원 이름과 정확히 같아야 매칭된다(그 뒤로는 `senderKey` 로 식별).
4. 봇 앱에 같은 주소·토큰을 넣는다.

### 토큰 바꾸기

토큰이 새었거나 봇 폰을 바꿀 때: 새 토큰으로 GitHub 시크릿 `JSOG_BOT_TOKEN` 을 바꾸고 재배포(또는 Deploy 워크플로 재실행) → 봇 앱의 토큰도 바꾼다. 바꾸는 사이에 온 명령은 401 이라 봇 앱이 연결 실패로 답장하고, 회원이 다시 보내면 된다.

### 끄기·장애 때 되돌리기

- 끄기: `JSOG_BOT_TOKEN` 을 비우고 재배포한다. 경로가 404 가 되고 나머지 기능은 그대로다.
- 봇 계정 정지·폰 고장·서버 장애 때는 예전 방식으로 돌아간다: 회원은 집계표 복붙, 관리자는 주 마감 때 **카톡 대화로 운동 기록 가져오기** (2장)로 등록한다. 봇이 이미 넣은 기록은 같은 메시지면 `source_key` 로, 아니면 "같은 회원·같은 분·같은 종류" 검사와 "같은 날 같은 운동" 경고로 걸러진다.
- 봇 명령 기록은 시스템 로그의 `botCommand` 로 남는다(보낸 사람·명령·본문·결과).

### 생존 감시 (UptimeRobot, 3.3.0)

Cloudflare Pages 는 자체 Cron 이 없어 외부 5분 폴링(UptimeRobot 무료 `HTTP(s)` 모니터 등)으로 서버와 봇 공기계를 함께 감시한다.

- **서버 감시** : `GET/HEAD $APP_ORIGIN/healthz` (5분 간격). `200 ok` 가 아니면 UptimeRobot 자체 알림(이메일·앱 푸시).
- **봇 공기계 감시** : `GET/HEAD $APP_ORIGIN/api/bot/health` (5분 간격). 봇 앱이 5분마다 `POST /api/bot/heartbeat` 를 보내고, 15분 넘게 끊기면 서버가 메인폰으로 직접 웹 푸시 + 알림함(`봇 공기계 응답 없음`)을 띄우고 `503 offline` 을 반환한다.
