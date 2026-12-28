<template>
  <div v-if="hasRecords">
    <button ref="opener" type="button" aria-haspopup="dialog" @click="open" class="group w-full flex items-center gap-4 text-left rounded-3xl px-5 py-4 text-white bg-gradient-to-r from-indigo-600 to-violet-700 hover:from-indigo-700 hover:to-violet-800 shadow-lg shadow-indigo-200 transition active:scale-[0.99] motion-reduce:transform-none outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 break-keep">
      <span class="shrink-0 w-11 h-11 rounded-full bg-white text-indigo-700 flex items-center justify-center"><i class="ph-fill ph-play text-xl" aria-hidden="true"></i></span>
      <span class="min-w-0">
        <span class="block text-lg font-black tracking-tight">{{ year }} 돌아보기</span>
        <span class="block text-xs font-bold text-indigo-100 mt-0.5">{{ year }}년의 운동 기록을 카드로 넘겨 보세요</span>
      </span>
    </button>

    <Teleport to="body">
      <div v-if="isOpen" class="fixed inset-0 z-[110] flex justify-center items-start bg-gray-900/80 backdrop-blur-sm recap-overlay">
        <div
          ref="dialog" role="dialog" aria-modal="true" :aria-label="`${year} 돌아보기`" tabindex="-1"
          class="recap-frame relative w-full flex flex-col overflow-hidden outline-none select-none text-white bg-gradient-to-b break-keep [overflow-wrap:anywhere]" :class="look.bg"
          @click="onTap" @touchstart.passive="onTouchStart" @touchend="onTouchEnd"
        >
          <!-- 장식 -->
          <div :key="`deco-${index}`" class="absolute inset-0 pointer-events-none" aria-hidden="true">
            <i class="ph-fill absolute -right-12 -bottom-10 text-[280px] leading-none text-white/[0.07] -rotate-12" :class="look.icon"></i>
            <template v-if="look.confetti">
              <span v-for="([left, top, turn, color], i) in CONFETTI" :key="i" class="recap-confetti absolute w-2 h-4 rounded-sm [@media(max-height:480px)]:hidden" :class="color" :style="{ left: `${left}%`, top: `${top}%`, rotate: `${turn}deg`, animationDelay: `${i * 40}ms` }"></span>
            </template>
          </div>

          <div class="relative shrink-0 px-4 pt-3">
            <div class="flex gap-1" aria-hidden="true">
              <span v-for="(c, i) in cards" :key="c.key" class="h-1 flex-1 rounded-full transition-colors" :class="i <= index ? 'bg-white' : 'bg-white/30'"></span>
            </div>
            <div class="flex items-center justify-between h-12 pl-1">
              <span class="text-xs font-black text-indigo-100">주삼오공 · {{ year }} 돌아보기</span>
              <button type="button" aria-label="닫기" @click="close" :class="ROUND_BUTTON" class="-mr-2"><i class="ph-bold ph-x text-xl" aria-hidden="true"></i></button>
            </div>
          </div>

          <div ref="scroller" class="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col px-6 scrollbar-hide" aria-live="polite" aria-atomic="true">
            <div :key="index" class="recap-card w-full max-w-sm m-auto py-2">
              <template v-if="card.key === 'cover'">
                <p :class="LEAD">{{ report.inProgress ? '지금까지의 기록' : '한 해의 기록' }}</p>
                <h2 class="mt-3 font-black tracking-tight leading-[1.1]">
                  <span class="block" :class="sizeOf(owner)">{{ owner }}</span>
                  <span class="block text-6xl text-amber-300 mt-1">{{ year }}년</span>
                </h2>
                <p class="mt-8 text-sm font-bold text-indigo-100">오른쪽을 누르거나 밀어서 넘겨 보세요</p>
              </template>

              <template v-else-if="card.key === 'count'">
                <p :class="LEAD">{{ period }}</p>
                <p class="mt-2 font-black tracking-tighter leading-none"><span class="text-8xl text-amber-300">{{ card.count.toLocaleString() }}</span><span class="text-4xl ml-1">회</span></p>
                <p class="mt-4 text-xl font-black">운동을 인증했어요</p>
                <p class="mt-1 text-base font-bold text-indigo-100">일주일에 평균 {{ card.weeklyAverage.toFixed(1) }}회</p>
                <div class="mt-7 flex flex-wrap gap-[5px] [@media(max-height:480px)]:hidden" aria-hidden="true">
                  <span v-for="n in card.count" :key="n" class="w-2 h-2 rounded-full bg-amber-300/90"></span>
                </div>
              </template>

              <template v-else-if="card.key === 'time'">
                <p :class="LEAD">{{ period }}</p>
                <p class="mt-2 font-black tracking-tighter leading-none"><span class="text-7xl text-amber-300">{{ timeOf(card.minutes)[0] }}</span><span class="text-4xl ml-1">{{ timeOf(card.minutes)[1] }}</span></p>
                <p class="mt-4 text-xl font-black">{{ card.missing ? '넘게 움직였어요' : '움직였어요' }}</p>
                <p v-if="daysOf(card.minutes) >= 0.1" class="mt-1 text-base font-bold text-indigo-100">24시간 내내로 치면 {{ daysOf(card.minutes) }}일</p>
                <p v-if="card.missing" :class="NOTE">상세 기록이 없는 인증 {{ card.missing }}회의 시간은 빠져 있어요.</p>
              </template>

              <template v-else-if="card.key === 'favorite'">
                <p :class="LEAD">{{ period }} 가장 많이 한 운동</p>
                <p class="mt-3 font-black tracking-tight leading-[1.1] text-amber-300" :class="sizeOf(card.type)">{{ card.type }}</p>
                <p class="mt-4 text-xl font-black">{{ card.count.toLocaleString() }}회 함께했어요</p>
                <p v-if="card.missing" :class="NOTE">상세 기록이 없는 인증 {{ card.missing }}회는 빼고 셌어요.</p>
              </template>

              <template v-else-if="card.key === 'month'">
                <p :class="LEAD">{{ period }} 가장 뜨거웠던 달</p>
                <p class="mt-3 font-black tracking-tight leading-[1.1] text-amber-300" :class="sizeOf(monthsOf(card))">{{ monthsOf(card) }}</p>
                <p class="mt-3 text-xl font-black">{{ card.months.length > 1 ? '각각 ' : '' }}{{ card.count }}회 인증했어요</p>
                <div class="mt-7 [@media(max-height:480px)]:mt-3 flex items-end gap-1.5" role="img" :aria-label="`월별 인증 횟수: ${card.monthly.map((n, i) => `${i + 1}월 ${n}회`).join(', ')}`">
                  <div v-for="(n, i) in card.monthly" :key="i" class="flex-1 min-w-0 text-center">
                    <div class="h-32 [@media(max-height:480px)]:h-16 flex items-end">
                      <div class="w-full rounded-t-md min-h-[3px]" :class="n === card.count ? 'bg-amber-300' : 'bg-white/30'" :style="{ height: `${(n / card.count) * 100}%` }"></div>
                    </div>
                    <span class="block mt-1.5 text-xs font-black" :class="n === card.count ? 'text-amber-300' : 'text-indigo-100'">{{ i + 1 }}</span>
                  </div>
                </div>
              </template>

              <template v-else-if="card.key === 'rank'">
                <p :class="LEAD">{{ period }} 인증 횟수</p>
                <p class="mt-2 font-black tracking-tighter leading-none"><span class="text-8xl text-amber-300">{{ card.rank }}</span><span class="text-4xl ml-1">위</span></p>
                <p class="mt-4 text-xl font-black">{{ card.of }}명 중 {{ card.rank }}위</p>
                <p class="mt-3 inline-block px-4 py-2 rounded-full bg-white text-indigo-700 text-base font-black">상위 {{ card.percent }}%</p>
              </template>

              <template v-else-if="card.key === 'growth'">
                <p :class="LEAD">{{ prevPeriod }}보다</p>
                <p class="mt-2 font-black tracking-tighter leading-none"><span class="text-8xl text-amber-300">+{{ card.gain.toLocaleString() }}</span><span class="text-4xl ml-1">회</span></p>
                <p class="mt-4 text-xl font-black">더 많이 인증했어요</p>
              </template>

              <template v-else-if="card.key === 'club'">
                <p :class="LEAD">{{ period }} 주삼오공은</p>
                <p class="mt-2 font-black tracking-tighter leading-none"><span class="text-7xl text-amber-300">{{ card.total.toLocaleString() }}</span><span class="text-4xl ml-1">회</span></p>
                <p class="mt-3 text-xl font-black">{{ card.participants }}명이 함께 인증했어요</p>
                <dl class="mt-6 [@media(max-height:480px)]:mt-3 space-y-3">
                  <div v-if="card.topType" class="rounded-2xl bg-white/10 px-4 py-3">
                    <dt class="text-xs font-black text-indigo-100">가장 인기 있던 운동</dt>
                    <dd class="text-xl font-black mt-0.5">{{ card.topType }}</dd>
                  </div>
                  <div v-if="card.trend" class="rounded-2xl bg-white/10 px-4 py-3">
                    <dt class="text-xs font-black text-indigo-100">가장 떠오른 운동</dt>
                    <dd class="text-xl font-black mt-0.5">{{ card.trend.type }}</dd>
                    <dd class="text-xs font-bold text-indigo-100 mt-0.5">{{ prevPeriod }}보다 비중 +{{ (card.trend.gain * 100).toFixed(1) }}%p</dd>
                  </div>
                </dl>
                <p v-if="card.partial && card.topType" :class="NOTE">운동 종류는 상세 기록이 있는 인증만 셌어요.</p>
              </template>

              <!-- 저장되는 이미지. 캡처가 모든 글을 한 줄로 묶어서(useScreenshot NO_WRAP_CSS) 길 수 있는 글은 인라인 !important 로 되돌린다. 글자색 등 바깥에서 물려받는 값도 캡처에는 없으니 여기 직접 쓴다 -->
              <div v-else id="recap-summary" class="w-full rounded-3xl p-5 text-white break-keep [overflow-wrap:anywhere] bg-gradient-to-br from-indigo-600 to-violet-800">
                <p class="text-xs font-black text-indigo-100">주삼오공 · {{ period }}</p>
                <p style="white-space: normal !important" class="mt-1 text-2xl font-black leading-tight">{{ owner }} {{ year }}년</p>
                <p class="mt-3 font-black tracking-tighter leading-none text-amber-300"><span class="text-6xl">{{ (byKey.count?.count ?? byKey.club.total).toLocaleString() }}</span><span class="text-2xl ml-1">회 인증</span></p>
                <dl class="mt-4 border-t border-white/20">
                  <div v-for="[label, value] in summaryRows" :key="label" class="flex items-baseline justify-between gap-4 py-2 border-b border-white/20 last:border-0">
                    <dt class="shrink-0 text-sm font-bold text-indigo-100">{{ label }}</dt>
                    <dd style="white-space: normal !important" class="min-w-0 text-right text-base font-black">{{ value }}</dd>
                  </div>
                </dl>
                <p v-if="summaryPartial" style="white-space: normal !important" class="mt-3 text-xs font-bold text-indigo-100">시간·종류는 상세 기록이 있는 인증만 셌어요.</p>
              </div>
            </div>
          </div>

          <div class="relative shrink-0 flex items-center justify-between gap-3 px-4 py-2">
            <button type="button" aria-label="이전 카드" :aria-disabled="index === 0" @click="go(-1)" :class="[ROUND_BUTTON, { 'opacity-30': index === 0 }]"><i class="ph-bold ph-caret-left text-xl" aria-hidden="true"></i></button>
            <button v-if="card.key === 'summary'" type="button" :disabled="isCapturing" @click="save" class="h-11 px-5 rounded-full bg-white text-indigo-700 text-sm font-black whitespace-nowrap flex items-center gap-2 disabled:opacity-60 outline-none focus-visible:ring-4 focus-visible:ring-amber-300">
              <i class="ph-bold ph-download-simple text-lg" aria-hidden="true"></i>{{ isCapturing ? '만드는 중' : '이미지로 저장' }}
            </button>
            <span v-else class="text-xs font-black text-indigo-100">{{ index + 1 }} / {{ cards.length }}</span>
            <button type="button" aria-label="다음 카드" :aria-disabled="isLast" @click="go(1)" :class="[ROUND_BUTTON, { 'opacity-30': isLast }]"><i class="ph-bold ph-caret-right text-xl" aria-hidden="true"></i></button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { useStore } from '../composables/useStore';
import { buildReport, reportYears } from '../composables/report';
import { buildRecap } from '../composables/recap';
import { useScreenshot } from '../composables/useScreenshot';
import { useScrollLock } from '../composables/useScrollLock';

const props = defineProps({ year: { type: Number, required: true } });
const { weeks, workoutRecords, workoutLogs, sortedMembers, me } = useStore();
const { captureElement, isCapturing } = useScreenshot();

const LEAD = 'text-base font-black text-indigo-100';
const NOTE = 'mt-5 text-xs font-bold text-indigo-100 leading-relaxed';
const ROUND_BUTTON = 'w-11 h-11 rounded-full flex items-center justify-center hover:bg-white/15 transition-colors outline-none focus-visible:ring-4 focus-visible:ring-amber-300';
const LOOKS = {
  cover: { bg: 'from-indigo-600 to-violet-800', icon: 'ph-barbell', confetti: true },
  count: { bg: 'from-indigo-700 to-indigo-950', icon: 'ph-check-circle' },
  time: { bg: 'from-violet-700 to-indigo-950', icon: 'ph-timer' },
  favorite: { bg: 'from-fuchsia-800 to-indigo-900', icon: 'ph-heart' },
  month: { bg: 'from-indigo-700 to-violet-900', icon: 'ph-fire' },
  rank: { bg: 'from-violet-700 to-indigo-800', icon: 'ph-trophy', confetti: true },
  growth: { bg: 'from-violet-700 to-indigo-800', icon: 'ph-trend-up', confetti: true },
  club: { bg: 'from-indigo-800 to-indigo-950', icon: 'ph-users-three' },
  summary: { bg: 'from-indigo-900 to-indigo-950', icon: 'ph-confetti' },
};
// [왼쪽 %, 위 %, 각도, 색]
const CONFETTI = [
  [8, 17, 20, 'bg-amber-300'], [24, 12, -35, 'bg-pink-400'], [43, 18, 60, 'bg-sky-300'], [63, 13, -15, 'bg-white'], [82, 19, 40, 'bg-amber-300'], [92, 29, -50, 'bg-pink-400'],
  [6, 80, -25, 'bg-sky-300'], [20, 87, 50, 'bg-amber-300'], [40, 82, -60, 'bg-white'], [60, 88, 15, 'bg-pink-400'], [78, 80, -40, 'bg-sky-300'], [93, 72, 30, 'bg-amber-300'],
];

const data = computed(() => ({ weeks: weeks.value, workoutRecords: workoutRecords.value, workoutLogs: workoutLogs.value, members: sortedMembers.value }));
const hasRecords = computed(() => reportYears(data.value).includes(props.year));

const isOpen = ref(false);
const index = ref(0);
const opener = ref(null);
const dialog = ref(null);
const scroller = ref(null);
useScrollLock(isOpen);

const report = computed(() => buildReport(data.value, props.year));
const cards = computed(() => buildRecap(report.value, report.value.people.find((p) => p.id === me.value?.memberId)));
const byKey = computed(() => Object.fromEntries(cards.value.map((c) => [c.key, c])));
const card = computed(() => cards.value[index.value]);
const look = computed(() => LOOKS[card.value.key]);
const owner = computed(() => (byKey.value.cover.name ? `${byKey.value.cover.name}님의` : '주삼오공의'));
const isLast = computed(() => index.value === cards.value.length - 1);

// 1월에는 지난해를 보므로 '올해'·'작년' 대신 연도로 쓴다
const period = computed(() => `${props.year}년 ${report.value.inProgress ? '지금까지' : '한 해 동안'}`);
const prevPeriod = computed(() => `${props.year - 1}년${report.value.inProgress ? ' 같은 기간' : ''}`);
const timeOf = (minutes) => (minutes < 60 ? [Math.round(minutes), '분'] : [Math.floor(minutes / 60).toLocaleString(), '시간']);
const daysOf = (minutes) => Math.floor(minutes / 144) / 10;
const monthsOf = ({ months }) => months.map((m) => `${m}월`).join('·');
const sizeOf = (text) => (text.length <= 4 ? 'text-6xl' : text.length === 5 ? 'text-5xl' : text.length <= 8 ? 'text-4xl' : 'text-3xl');

const summaryPartial = computed(() => (byKey.value.count ? !!(byKey.value.time ?? byKey.value.favorite)?.missing : byKey.value.club.partial && !!byKey.value.club.topType));
const summaryRows = computed(() => {
  const { count, time, favorite, month, rank, growth, club } = byKey.value;
  const rows = count ? [
    ['주 평균', `${count.weeklyAverage.toFixed(1)}회`],
    time && ['운동 시간', timeOf(time.minutes).join('')],
    favorite && ['최애 운동', `${favorite.type} ${favorite.count}회`],
    ['최고의 달', `${monthsOf(month)} ${month.count}회`],
    rank && ['순위', `${rank.of}명 중 ${rank.rank}위 (상위 ${rank.percent}%)`],
    growth && [`${prevPeriod.value}보다`, `+${growth.gain}회`],
  ] : [
    ['함께한 회원', `${club.participants}명`],
    club.minutes > 0 && ['운동 시간', timeOf(club.minutes).join('')],
    club.topType && ['인기 운동', club.topType],
    club.trend && ['떠오른 운동', club.trend.type],
  ];
  return rows.filter(Boolean);
});

/** 마지막 카드의 다음, 첫 카드의 이전은 그대로 머문다. */
const go = (step) => {
  const next = index.value + step;
  if (!cards.value[next]) return;
  index.value = next;
  scroller.value.scrollTop = 0;
};
const onTap = (e) => {
  if (e.target.closest('button')) return;
  const { left, width } = dialog.value.getBoundingClientRect();
  go(e.clientX - left < width / 3 ? -1 : 1);
};
let touch = null;
const onTouchStart = (e) => { touch = e.touches.length === 1 ? e.touches[0] : null; };
const onTouchEnd = (e) => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.clientX;
  const dy = e.changedTouches[0].clientY - touch.clientY;
  touch = null;
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
  e.preventDefault(); // 민 뒤에 click 까지 와서 두 장 넘어가지 않게
  go(dx < 0 ? 1 : -1);
};
const onKeydown = (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') close();
  else if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
};

const save = () => captureElement([{ id: 'recap-summary', bg: '#312e81' }], `jsog_recap_${props.year}.png`, { download: true });

// 뒤 화면은 inert 로 막아 초점이 창 밖으로 나가지 않게 한다(창은 #app 밖에 있다)
const app = document.getElementById('app');
const open = async () => {
  index.value = 0;
  isOpen.value = true;
  app.inert = true;
  window.addEventListener('keydown', onKeydown);
  await nextTick();
  dialog.value?.focus();
};
const release = () => {
  app.inert = false;
  window.removeEventListener('keydown', onKeydown);
};
const close = () => {
  isOpen.value = false;
  release();
  opener.value?.focus({ preventScroll: true });
};
onBeforeUnmount(() => { if (isOpen.value) release(); });
</script>

<style scoped>
.recap-frame {
  height: 100vh;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  touch-action: pan-y pinch-zoom;
}
@supports (height: 100dvh) {
  .recap-frame { height: 100dvh; }
}
@media (min-width: 768px) and (min-height: 600px) {
  .recap-overlay { align-items: center; }
  .recap-frame { width: 420px; height: min(740px, 100vh - 48px); border-radius: 32px; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.5); }
}
.recap-card { animation: recap-in 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.recap-confetti { animation: recap-pop 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
@keyframes recap-in { from { opacity: 0; transform: translateY(16px); } }
@keyframes recap-pop { from { opacity: 0; transform: translateY(-40px) scale(0.4); } }
@media (prefers-reduced-motion: reduce) {
  .recap-card, .recap-confetti { animation: none; }
}
</style>
