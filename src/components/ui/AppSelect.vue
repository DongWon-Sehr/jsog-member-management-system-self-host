<template>
  <button
    ref="trigger" type="button" v-bind="$attrs" class="picker" :disabled="disabled"
    aria-haspopup="listbox" :aria-expanded="isOpen" :aria-controls="isOpen ? `${id}-list` : undefined" :aria-label="ariaLabel && `${ariaLabel}: ${selected?.label ?? '선택 안 됨'}`"
    @click="isOpen ? close() : openList()" @keydown.up.down.prevent="openList"
  >
    <span>{{ selected?.label ?? '' }}<!-- 고른 값에 따라 너비가 바뀌지 않게 가장 긴 항목만큼 자리를 잡는다 --><span class="picker-sizer no-capture" aria-hidden="true">{{ options.map((o) => o.label).join('\n') }}</span></span><i class="ph-bold ph-caret-up-down" aria-hidden="true"></i>
  </button>
  <Teleport to="body">
    <div v-if="isOpen" ref="panel" v-leave class="popover" :style="style" @keydown="onKeydown">
      <div v-if="searchable" class="popover-search">
        <i class="ph-bold ph-magnifying-glass" aria-hidden="true"></i>
        <input ref="search" :value="query" @input="onSearch" type="text" placeholder="이름 검색" aria-label="이름 검색" :aria-controls="`${id}-list`" :aria-activedescendant="activeId" />
      </div>
      <ul :id="`${id}-list`" ref="list" role="listbox" tabindex="-1" class="popover-list outline-none" :aria-label="ariaLabel" :aria-activedescendant="activeId">
        <template v-for="(o, i) in options" :key="i">
          <li
            v-if="matches(o)" :id="`${id}-${i}`" role="option" :aria-selected="o.value === modelValue" :aria-disabled="o.disabled || undefined"
            class="option" :class="{ 'is-active': i === active }" @pointermove="o.disabled || (active = i)" @click="choose(i)"
          >
            <i :class="{ 'ph-bold ph-check': o.value === modelValue }" aria-hidden="true"></i><span class="min-w-0">{{ o.label }}</span>
          </li>
        </template>
        <li v-if="!options.some(matches)" role="none" class="option">검색 결과가 없습니다.</li>
      </ul>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref, useId } from 'vue';
import { usePopover } from '../../composables/usePopover';
import { vLeave } from '../../composables/useLayer';
import { toKeys } from '../../composables/hangul';

defineOptions({ inheritAttrs: false });
// options: [{ value, label, disabled? }]. value 는 받은 그대로(null·숫자·글자) 돌려준다
const props = defineProps({ modelValue: null, options: { type: Array, required: true }, ariaLabel: String, disabled: Boolean, searchable: Boolean });
// change 는 v-model 이 바뀐 뒤에 온다(기본 select 와 같다)
const emit = defineEmits(['update:modelValue', 'change']);

const id = useId();
const trigger = ref(null);
const panel = ref(null);
const list = ref(null);
const search = ref(null);
const active = ref(-1);
const query = ref('');
const { isOpen, style, open, close } = usePopover(trigger, panel, { maxHeight: 320, minWidth: 168 });

const selected = computed(() => props.options.find((o) => o.value === props.modelValue));
const activeId = computed(() => (active.value < 0 ? undefined : `${id}-${active.value}`));
const matches = (o) => !query.value.trim() || toKeys(o.label).includes(toKeys(query.value.trim()));
const usable = (o) => !o.disabled && matches(o);

/** from 에서 dir 쪽으로 고를 수 있는 다음 줄. 끝이면 그대로. */
const step = (from, dir) => {
  for (let i = from + dir; props.options[i]; i += dir) if (usable(props.options[i])) return i;
  return from;
};
const moveTo = async (i) => {
  active.value = i;
  await nextTick();
  document.getElementById(activeId.value)?.scrollIntoView({ block: 'nearest' });
};

const openList = async () => {
  if (isOpen.value) return;
  query.value = '';
  await open();
  // 휴대폰에서는 목록부터 보이게 검색칸에 바로 들어가지 않는다(자판이 올라온다)
  const target = props.searchable && !matchMedia('(pointer: coarse)').matches ? search.value : list.value;
  target?.focus({ preventScroll: true });
  const now = props.options.indexOf(selected.value);
  moveTo(now >= 0 && !selected.value.disabled ? now : step(-1, 1));
};
const choose = (i) => {
  const o = props.options[i];
  if (!o || !usable(o)) return;
  close(true);
  if (o.value === props.modelValue) return;
  emit('update:modelValue', o.value);
  emit('change', o.value);
};
const onSearch = (e) => {
  query.value = e.target.value;
  moveTo(step(-1, 1));
};

let typed = '';
let typedAt = 0;
const onKeydown = (e) => {
  if (e.isComposing) return;
  const inSearch = e.target === search.value;
  if (e.key === 'Tab') return close(true); // 초점을 버튼으로 돌려놓으면 브라우저가 거기서 다음 칸으로 옮긴다
  if (e.key === 'ArrowDown') moveTo(step(active.value, 1));
  else if (e.key === 'ArrowUp') moveTo(step(active.value, -1));
  else if (e.key === 'Home' && !inSearch) moveTo(step(-1, 1));
  else if (e.key === 'End' && !inSearch) moveTo(step(props.options.length, -1));
  else if (e.key === 'Enter' || (e.key === ' ' && !inSearch)) choose(active.value);
  else {
    // 글자를 치면 그 글자로 시작하는 줄로 간다
    if (inSearch || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    typed = (e.timeStamp - typedAt > 700 ? '' : typed) + toKeys(e.key);
    typedAt = e.timeStamp;
    const hit = props.options.findIndex((o) => usable(o) && toKeys(o.label).startsWith(typed));
    if (hit >= 0) moveTo(hit);
  }
  e.preventDefault();
};
</script>
