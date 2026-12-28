<template>
  <button ref="trigger" type="button" v-bind="$attrs" class="picker" aria-haspopup="dialog" :aria-expanded="isOpen" :aria-label="`${ariaLabel}: ${label || '선택 안 됨'}`" @click="isOpen ? close() : openCalendar()" @keydown.up.down.prevent="openCalendar">
    <span class="tabular-nums" :class="{ 'text-gray-400': !label }">{{ label || '날짜 선택' }}</span><i class="ph ph-calendar-blank !text-lg" aria-hidden="true"></i>
  </button>
  <Teleport to="body">
    <div v-if="isOpen" ref="panel" v-leave role="dialog" :aria-label="ariaLabel" class="popover" :style="style" @keydown="onKeydown">
      <div class="cal popover-list">
        <div class="cal-head">
          <button type="button" class="btn !px-3 !min-h-[36px] !text-[15px]" :aria-label="`${year}년 ${month + 1}월, ${pickingMonth ? '날짜로 돌아가기' : '연도와 월 고르기'}`" @click="pickingMonth = !pickingMonth">{{ year }}년 <template v-if="!pickingMonth">{{ month + 1 }}월</template><i class="ph-bold text-xs text-[color:var(--accent)]" :class="pickingMonth ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i></button>
          <div class="flex">
            <button type="button" class="tbtn !h-9 !text-base" :aria-label="pickingMonth ? '이전 연도' : '이전 달'" @click="shift(-1)"><i class="ph-bold ph-caret-left" aria-hidden="true"></i></button>
            <button type="button" class="tbtn !h-9 !text-base" :aria-label="pickingMonth ? '다음 연도' : '다음 달'" @click="shift(1)"><i class="ph-bold ph-caret-right" aria-hidden="true"></i></button>
          </div>
        </div>
        <div v-if="pickingMonth" class="cal-months">
          <button v-for="m in 12" :key="m" type="button" :class="{ 'is-on': m - 1 === month }" @click="cursor = clamped(year, m - 1); pickingMonth = false">{{ m }}월</button>
        </div>
        <div v-else class="cal-grid">
          <span v-for="d in WEEKDAYS" :key="d" aria-hidden="true">{{ d }}</span>
          <button
            v-for="d in days" :key="iso(d)" type="button" class="cal-day" :data-day="iso(d)" :tabindex="iso(d) === iso(cursor) ? 0 : -1"
            :class="{ 'is-out': d.getMonth() !== month, 'is-on': iso(d) === modelValue }" :aria-pressed="iso(d) === modelValue" :aria-current="iso(d) === iso(new Date()) ? 'date' : undefined"
            :aria-label="`${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`" @click="pick(iso(d))"
          >{{ d.getDate() }}</button>
        </div>
        <div class="flex justify-between pt-2">
          <button type="button" class="btn !min-h-[36px] text-[color:var(--accent)]" @click="pick('')">지우기</button>
          <button type="button" class="btn !min-h-[36px] text-[color:var(--accent)]" @click="pick(iso(new Date()))">오늘</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
import { usePopover } from '../../composables/usePopover';
import { vLeave } from '../../composables/useLayer';

defineOptions({ inheritAttrs: false });
// 값은 'YYYY-MM-DD', 비어 있으면 ''
const props = defineProps({ modelValue: String, ariaLabel: { type: String, required: true } });
const emit = defineEmits(['update:modelValue']);

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (text) => {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})/.exec(text ?? '') ?? [];
  return y ? new Date(+y, m - 1, +d) : null;
};

const trigger = ref(null);
const panel = ref(null);
const { isOpen, style, open, close } = usePopover(trigger, panel, { minWidth: 308 });
const cursor = ref(new Date()); // 화살표로 옮겨 다니는 날. 보이는 달도 이 날의 달이다
const pickingMonth = ref(false);
const year = computed(() => cursor.value.getFullYear());
const month = computed(() => cursor.value.getMonth());
const label = computed(() => {
  const d = parse(props.modelValue);
  return d ? `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${WEEKDAYS[d.getDay()]})` : '';
});
const days = computed(() => {
  const start = 1 - new Date(year.value, month.value, 1).getDay();
  return Array.from({ length: 42 }, (_, i) => new Date(year.value, month.value, start + i));
});

/** 그 달에 없는 날(31일 → 2월)은 말일로. */
const clamped = (y, m) => new Date(y, m, Math.min(cursor.value.getDate(), new Date(y, m + 1, 0).getDate()));
const shift = (n) => { cursor.value = pickingMonth.value ? clamped(year.value + n, month.value) : clamped(year.value, month.value + n); };
const focusCursor = async () => {
  await nextTick();
  panel.value?.querySelector(`[data-day="${iso(cursor.value)}"]`)?.focus({ preventScroll: true });
};
const openCalendar = async () => {
  cursor.value = parse(props.modelValue) ?? new Date();
  pickingMonth.value = false;
  await open();
  focusCursor();
};
const pick = (value) => {
  emit('update:modelValue', value);
  close(true);
};
const onKeydown = (e) => {
  if (e.key === 'Tab') {
    // 달력 안에서 돌고, 끝에서 나가면 닫는다
    const items = [...panel.value.querySelectorAll('button:not([tabindex="-1"])')];
    if (e.target === items[e.shiftKey ? 0 : items.length - 1]) close(true);
    return;
  }
  if (!e.target.dataset.day) return;
  const c = cursor.value;
  const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -c.getDay(), End: 6 - c.getDay() }[e.key];
  if (move !== undefined) cursor.value = new Date(year.value, month.value, c.getDate() + move);
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    const n = e.key === 'PageUp' ? -1 : 1;
    cursor.value = e.shiftKey ? clamped(year.value + n, month.value) : clamped(year.value, month.value + n);
  } else return;
  e.preventDefault();
  focusCursor();
};
</script>
