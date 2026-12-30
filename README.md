# 주삼오공 Admin Self-Host

온라인 운동 인증 모임 **주삼오공** 의 관리자 앱이다. 회원 관리, 주간 운동 기록·슈퍼패스, 주차 플래너, 분기 랭킹·리워드, 연간 리포트, 시스템 로그를 제공한다. GAS 웹앱([jsog-member-management-system](../jsog-member-management-system))을 옮긴 것으로, 화면(Vue)은 그대로이고 서버와 DB 만 바뀌었다.

Cloudflare Pages(정적 파일) + Pages Functions(서버, `server/`) + D1(SQLite) 에서 돈다. 로그인은 카카오이고, 권한은 **슈퍼어드민** (모든 기능)과 **뷰어** (조회만) 둘이다. 배포 후 처음 로그인한 사람이 슈퍼어드민이 되고, 그 뒤에 로그인한 사람은 회원 관리의 로그인 계정 탭에서 승인해야 뷰어로 들어온다.

## 빠른 시작

```bash
nvm use                 # Node 24 (.nvmrc)
npm ci
npm test
cp .env.example .env    # APP_SECRET·KAKAO_REST_API_KEY 채우기. 커밋 금지
npm run dev             # http://localhost:3400 (빌드 → 로컬 D1 마이그레이션 → wrangler pages dev)
npm run seed            # 시트 CSV(seed/) → 로컬 D1 (첫 1회)
npm run smoke           # 실제 런타임 스모크(임시 D1)
```

클론 후 `npm ci`(또는 `npm install`) 하면 `prepare` 가 `.githooks` 를 자동 적용한다(수동: `git config core.hooksPath .githooks`). `main` 직접 커밋·푸시를 훅이 막는다(긴급 우회: `--no-verify`).

`main` 머지가 곧 운영 배포다(GitHub Actions). 카카오 앱 설정·시딩·배포는 [운영 가이드](docs/operations.md)를 본다.

## 구조

```
src/            Vue 화면(GAS 판 그대로). src/gasShim.js 가 google.script.run 을 POST /api/rpc/<이름> 으로 잇는다. src/viewPaths.js = 메뉴별 주소(서버와 같이 씀)
public/assets/  파비콘·홈 화면 아이콘·manifest·링크 미리보기 이미지(og.png). 빌드 파일은 dist/assets/app/
server/         Pages Functions: app.js(라우터) auth.js(카카오 로그인) api.js(RPC = GAS WebAppController, 권한 검사) services/(GAS 서비스의 D1 판 + admin.js 계정 승인·회원 연결 + bot.js 인증봇 명령)
functions/      Pages 진입점([[path]].js → server/app.js)
migrations/     D1 스키마(시트 6개와 같은 테이블·열 이름, 0004_bot_commands = 인증봇 명령 중복 방지, 0005 = 걸음수 기록, 0006 = 챗봇 문구, 0007~0009 = 계정에 연결된 회원, 0010~0011 = 계정 이름·웹 푸시, 0012~0013 = 봇 장애 알림·하트비트)
scripts/        seed.js(시트 CSV → D1), smoke.sh, sqlite.js(테스트용 스키마)
test/           node:test (node:sqlite 위의 D1 대역)
docs/           operations.md(운영 가이드) CHANGELOG.md(변경 이력) kakao-bot.md(인증봇 설계)
```

## GAS 판과 다른 점

- **인증** : GAS 는 URL 만 알면 누구나 열 수 있었다. 이제 카카오 로그인 + 앱 안 승인. 뷰어는 대시보드·운동 기록·리워드·리포트만 읽기 전용으로 보고(회원 관리·시스템 로그·챗봇 설정 메뉴 없음), 회원 이메일·계좌번호는 받지 않는다. 쓰지 않던 PIN 화면(ModalAuth·ModalSettings)은 뺐다.
- **카카오 챗봇 웹훅** (`doPost /kakao`)은 옮기지 않았다(로그상 호출 0건). 대신 단톡방 **인증봇** 을 새로 만들었다(아래).
- **운동 기록 일괄 저장** 은 한 트랜잭션이다. 슈퍼패스 규칙 위반이면 기록도 쓰지 않는다(GAS 판은 기록만 쓰고 횟수 갱신에서 실패했다).
- **카톡 대화 가져오기** (2.1.0): 운동 기록 탭에서 단톡방 내보내기 CSV 로 그 주 인증을 뽑아 검수 후 등록한다. 자세한 것은 [operations.md](docs/operations.md#카톡-대화로-운동-기록-가져오기).
- **인증봇** (2.4.0~): 단톡방에서 `@인증봇 /운동인증` 양식처럼 멘션과 `/` 명령을 보내면 봇 폰이 `POST /api/bot/command` 로 넘기고, 서버가 기록을 등록·수정·취소한 뒤 이번 주 집계표를 답장한다. `JSOG_BOT_TOKEN` 이 없으면 꺼진다. 집계 머리줄 이모지는 주마다 바뀐다(크리스마스 주 🎅🏼). **챗봇 설정** 메뉴(`/phrases`)의 문구 그룹을 봇 앱 배치가 무작위로 보낸다(2.9.0). 설계는 [kakao-bot.md](docs/kakao-bot.md), 운영은 [operations.md](docs/operations.md#6-인증봇).
- **메뉴별 주소** : `/dashboard` `/members` `/workouts` `/rewards` `/reports` `/logs` `/phrases` `/admins`. 새로고침·뒤로 가기·링크 공유가 그 메뉴로 간다. `/` 는 `/dashboard` 로, 뷰어가 `/members`·`/logs`·`/phrases`·`/admins` 로 오면 `/dashboard` 로 보낸다.
- **마이페이지와 관리자 알림** (3.1.0, 3.3.0): 자기 이름을 고치고(연결된 회원이 있으면 회원 이름을 쓰고 고칠 수 없다), 슈퍼어드민은 새 가입 신청과 봇 장애·하트비트 단절(`POST /api/bot/alert`, `POST /api/bot/heartbeat`, `GET /api/bot/health`)을 웹 푸시와 상단 알림함·메뉴 배지로 받는다(`server/services/push.js`, `public/assets/sw.js`). 서명 키는 `APP_SECRET` 에서 만들어 따로 둘 시크릿이 없다.
- **연간 리포트** (2.15.0): **리포트** 메뉴(`/reports`)가 화면이 받은 기록으로 연도별 요약·연간 횟수·시간 순위(5위까지)·분기별 인기 운동·종목별 순위(트렌드, 꾸준함, 1인당 횟수, 한 번 평균 시간)·내 리포트를 계산한다(`src/composables/report.js`, 집계 테이블 없음). **내 리포트** 는 로그인 계정 탭에서 내 계정에 연결된 회원의 것만 보인다(2.16.0).
- **돌아보기** (2.17.0): 리포트 맨 위 버튼으로 고른 연도의 기록을 카드로 넘겨 보고 요약을 이미지로 저장한다. 12월 31일이 든 주의 월요일부터 1월 31일까지는 대시보드 맨 위에도 뜬다(12월엔 그해, 1월엔 지난해). 기간과 카드 규칙은 `src/composables/recap.js`, 화면은 `src/components/YearRecap.vue`, 저장하는 요약 이미지는 `src/composables/recapImage.js`(둘은 같이 고친다). 분기·월간 1등은 횟수로, 받은 상품은 리워드 설명(`2026-Q1 … 구매상품: …`)으로 따로 보여 준다(2.18.0). 모두 화면이 열릴 때 계산하므로 리워드를 등록하면 새로고침 뒤 바로 보인다.
- **화면** (3.0.0): 색·글꼴·움직임은 `src/style.css`, 공통 컴포넌트는 `src/components/ui/` 에 있다. 유리 효과는 메뉴·버튼 묶음·창에만 쓰고 표와 카드는 흰 바탕으로 둔다.
- **테스트 모드** (2.15.0): 슈퍼어드민이 **뷰어로 보기** 로 일반 뷰어 화면을 확인한다. 어느 회원으로 볼지 고르고, 보는 중에는 같은 자리의 회원 이름과 **종료** 로 바꾸거나 끝낸다. 권한은 서버가 낮춘다. 자세한 것은 [operations.md](docs/operations.md#권한과-승인).
- 날짜는 KST 벽시계 문자열로 저장한다(`YYYY-MM-DD`, `YYYY-MM-DD HH:mm:ss`). 화면이 받는 모양은 GAS 와 같다.
