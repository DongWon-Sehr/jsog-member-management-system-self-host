import { nextTick, onBeforeUnmount, ref } from 'vue';
import { pushLayer } from './useLayer';

const GAP = 6;
const MARGIN = 8;

/**
 * 버튼 아래(자리가 없으면 위)에 뜨는 판. body 로 옮기고 화면 기준으로 두어 창에 잘리지 않는다.
 * 바깥을 누르거나, 뒤 화면이 움직이거나, Esc 를 누르면 닫힌다.
 */
export function usePopover(trigger, panel, { maxHeight = Infinity, minWidth = 0 } = {}) {
  const isOpen = ref(false);
  const style = ref({});
  let release = null;

  const place = () => {
    const r = trigger.value.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const seen = window.visualViewport?.height ?? window.innerHeight; // 휴대폰 자판이 가린 만큼 뺀다
    const below = seen - r.bottom - GAP - MARGIN;
    const above = r.top - GAP - MARGIN;
    const want = Math.min(maxHeight, panel.value.scrollHeight);
    const up = below < want && above > below;
    const width = Math.min(Math.max(r.width, minWidth), vw - 2 * MARGIN);
    const left = Math.min(Math.max(MARGIN, r.left), vw - MARGIN - width);
    style.value = {
      left: `${left}px`,
      width: `${width}px`,
      maxHeight: `${Math.max(120, Math.min(maxHeight, up ? above : below))}px`,
      transformOrigin: `${r.left + r.width / 2 - left}px ${up ? '100%' : '0'}`,
      ...(up ? { bottom: `${window.innerHeight - r.top + GAP}px` } : { top: `${r.bottom + GAP}px` }),
    };
  };
  const onMove = (e) => {
    // 사라지는 중인 사본(vLeave)도 스크롤 이벤트를 낸다
    if (panel.value?.contains(e.target) || e.target.closest?.('.is-leaving')) return;
    // 휴대폰에서 검색칸을 누르면 자판이 화면을 민다: 그때는 닫지 않고 따라간다
    if (matchMedia('(pointer: coarse)').matches && document.activeElement?.tagName === 'INPUT' && panel.value?.contains(document.activeElement)) place();
    else close();
  };
  const onPress = (e) => {
    if (!trigger.value.contains(e.target) && !panel.value?.contains(e.target)) close();
  };

  const open = async () => {
    if (isOpen.value) return;
    isOpen.value = true;
    release = pushLayer({ onEscape: () => close(true) });
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    await nextTick();
    if (panel.value) place();
  };
  const close = (refocus = false) => {
    if (!isOpen.value) return;
    isOpen.value = false;
    release();
    document.removeEventListener('pointerdown', onPress, true);
    document.removeEventListener('scroll', onMove, true);
    window.removeEventListener('resize', onMove);
    if (refocus) trigger.value?.focus({ preventScroll: true });
  };
  onBeforeUnmount(() => close());

  return { isOpen, style, open, close };
}
