// 떠 있는 것(확인 창·창·펼침 목록)의 순서. Esc 는 맨 위 것만 닫고, 창은 Tab 초점을 안에 가둔다.
const stack = [];
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

const onKeydown = (e) => {
  if (e.isComposing) return; // 한글을 조합하는 중의 Esc·Tab 은 입력기 것
  const top = stack[stack.length - 1];
  if (e.key === 'Escape') return top.onEscape();
  const root = top.trapEl?.();
  if (e.key !== 'Tab' || !root) return;
  const items = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
  const [first, last] = [items[0], items[items.length - 1]];
  const now = document.activeElement;
  const outside = now === root || !root.contains(now);
  if (!first) e.preventDefault();
  else if (e.shiftKey && (outside || now === first)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (outside || now === last)) { e.preventDefault(); first.focus(); }
};

/** { onEscape, trapEl? } 를 맨 위에 올린다. 돌려받은 함수로 내린다(여러 번 불러도 된다). */
export function pushLayer(layer) {
  stack.push(layer);
  if (stack.length === 1) document.addEventListener('keydown', onKeydown);
  return () => {
    const i = stack.indexOf(layer);
    if (i < 0) return;
    stack.splice(i, 1);
    if (!stack.length) document.removeEventListener('keydown', onKeydown);
  };
}

/**
 * 사라지는 움직임. 부모가 v-if 로 통째로 지우는 창은 Vue <Transition> 의 leave 가 돌지 않아,
 * 누를 수 없는 사본을 잠깐 남겨 나가게 한다(.is-leaving 의 애니메이션은 style.css).
 */
export const vLeave = {
  beforeUnmount(el) {
    const copy = el.cloneNode(true);
    copy.classList.add('is-leaving');
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    document.body.appendChild(copy);
    const from = el.querySelectorAll('.sheet-body, .popover-list');
    copy.querySelectorAll('.sheet-body, .popover-list').forEach((n, i) => { n.scrollTop = from[i].scrollTop; });
    setTimeout(() => copy.remove(), 200);
  },
};
