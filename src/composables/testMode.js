// 테스트 모드: 슈퍼어드민이 일반 뷰어에게 보이는 화면을 확인한다. 판정은 서버(server/auth.js currentUser)가 한다.
export const TEST_MODE_COOKIE = 'jsog_test_mode';

/** 켜고 끈 뒤 통째로 새로고침한다(받아 둔 슈퍼어드민 데이터를 남기지 않는다). 브라우저를 닫으면 꺼지는 세션 쿠키. */
export function setTestMode(on) {
  document.cookie = `${TEST_MODE_COOKIE}=${on ? '1' : '; Max-Age=0'}; Path=/; SameSite=Lax`;
  window.location.reload();
}
