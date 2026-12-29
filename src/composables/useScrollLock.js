import { watch, onUnmounted, isRef } from 'vue';

// 창 위에 확인 창이 또 열려도 잠금은 하나다: 안쪽 것이 닫힐 때 뒤 화면이 맨 위로 튀지 않는다
let locks = 0;
let scrollPosition = 0;

/** 아이폰 상태 막대 띠의 색(홈 화면 앱). 비우면 바탕색으로 돌아간다. */
export const setThemeColor = (color = '#f2f2f7') => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);

export function useScrollLock(isOpenProp) {
  let isLocked = false;

  const lockScroll = () => {
    if (isLocked) return;
    isLocked = true;
    if (locks++) return;
    setThemeColor('#bdbdc1'); // 바탕에 --scrim 을 씌운 색(style.css 의 html:has(.scrim))
    scrollPosition = window.scrollY || document.documentElement.scrollTop;
    document.body.style.setProperty('overflow', 'hidden', 'important');
    document.body.style.setProperty('position', 'fixed', 'important');
    document.body.style.setProperty('top', `-${scrollPosition}px`, 'important');
    document.body.style.setProperty('width', '100%', 'important');
  };

  const unlockScroll = () => {
    if (!isLocked) return;
    isLocked = false;
    if (--locks) return;
    setThemeColor();
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('position');
    document.body.style.removeProperty('top');
    document.body.style.removeProperty('width');
    window.scrollTo(0, scrollPosition);
  };

  watch(
    () => (isRef(isOpenProp) ? isOpenProp.value : isOpenProp),
    (newVal) => {
      if (newVal) lockScroll();
      else unlockScroll();
    },
    { immediate: true }
  );

  onUnmounted(() => {
    unlockScroll();
  });
}
