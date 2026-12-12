# 주삼오공 Admin Self-Host — 운영 가이드

**프로젝트명:** `jsog-member-management-system-self-host`  
**문서 유형:** 카카오 로그인 설정·로컬 개발·시딩·배포·복구 절차  
**버전:** Draft 0.3  
**최근작성일:** 2026.12.12 15:24:49  
**관련 문서:** [README](../README.md) · [CHANGELOG.md](./CHANGELOG.md)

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
- **뷰어 추가** : 그 사람이 카카오 로그인 → "접근을 요청했습니다" 화면 → 슈퍼어드민이 관리자 탭의 승인 대기에서 닉네임·사진을 보고 **승인** → 그 사람이 다시 로그인.
- **해제** : 관리자 탭에서 **해제** 하면 다음 요청부터 막힌다. 자기 자신은 바꿀 수 없다.
- 뷰어는 대시보드·운동 기록·리워드 관리만 **읽기 전용** 으로 본다. 회원 관리·시스템 로그·관리자 메뉴는 보이지 않고 주소로 와도 대시보드로 보낸다. 운동 기록에서는 회원별 기록을 열어 볼 수만 있고(추가·수정·삭제·메모·슈퍼패스·주차 설정·카톡 가져오기 없음), 리워드는 목록과 상세(보기 전용 창)만 본다. 회원 이메일·계좌번호는 서버가 응답에서 지우고, 저장·수정 호출은 서버가 거부한다.
- 모든 세션을 한 번에 끊으려면 `APP_SECRET` 을 바꾼다.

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

GitHub environment `prod` 에 둘 값:

| 종류 | 이름 | 값 |
| --- | --- | --- |
| 시크릿 | `CLOUDFLARE_API_TOKEN` | Pages 편집 + D1 편집 권한 토큰 |
| 시크릿 | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 계정 id |
| 시크릿 | `APP_SECRET` | `openssl rand -base64 48` |
| 시크릿 | `KAKAO_REST_API_KEY` | 1장 |
| 시크릿 | `KAKAO_CLIENT_SECRET` | 1장(켰을 때만) |
| 변수 | `CF_PAGES_PROJECT` | Pages 프로젝트 이름(예: `jsog`) |
| 변수 | `APP_ORIGIN` | `https://<운영 도메인>` |

### 아이콘·링크 미리보기

- 파비콘·홈 화면 아이콘·미리보기 이미지는 `public/assets/` 에 있다(`favicon.svg` 가 원본: Phosphor "barbell" bold, 인디고 `#4f46e5`). iOS 는 `apple-touch-icon.png`(꽉 찬 사각형, iOS 가 모서리를 깎는다), Android 는 manifest 의 `icon-*.png`(any)와 `icon-maskable-*.png`(maskable: 바벨이 안쪽 80% 원 안에 있어야 기기 모양대로 잘려도 안 잘린다). 홈 화면에 추가하면 `manifest.webmanifest` 의 이름(주삼오공)·아이콘으로 `/dashboard` 가 열린다. 아이콘을 바꾸면 `apple-touch-icon` 링크의 `?v=` 를 올린다(`index.html`, `server/pages.js`). iOS 에서 예전 아이콘이나 첫 글자가 보이면 홈 화면 바로가기를 지우고 설정 → 앱 → Safari → 고급 → 웹 사이트 데이터에서 jsog.pages.dev 를 지운 뒤 다시 추가한다.
- 카톡·슬랙 미리보기는 로그인 화면의 og 태그(`server/pages.js`)를 읽는다. 이미지나 문구를 바꾸면 `OG_IMAGE_VERSION` 을 올리고, [카카오 공유 디버거](https://developers.kakao.com/tool/debugger/sharing)에 운영 주소를 넣어 캐시를 초기화한다.
- 1년 캐시는 이름에 해시가 붙는 빌드 파일(`/assets/app/*`)에만 건다(`public/_headers`). 아이콘처럼 이름이 고정인 파일은 바꾸면 바로 반영된다.

첫 배포가 끝나면 바로 로그인해 슈퍼어드민이 된다(1장). 첫 배포는 D1 을 만들고 경고로 id 를 알려 준다. 그 id 를 `wrangler.toml` 의 `database_id` 에 넣어 커밋한다. 커스텀 도메인은 Pages 프로젝트 → Custom domains 에서 붙이고, 카카오 Redirect URI·`APP_ORIGIN` 을 같은 도메인으로 맞춘다.

## 5. 백업·복구

- D1 Time Travel 이 30일치를 보관한다: `npx wrangler d1 time-travel info jsog` → `npx wrangler d1 time-travel restore jsog --timestamp=<시각>`.
- 파일 백업: `npx wrangler d1 export jsog --remote --output backup.sql`.
