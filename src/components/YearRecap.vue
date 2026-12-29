<template>
  <div v-if="hasRecords">
    <button ref="opener" type="button" aria-haspopup="dialog" @click="open" class="recap-entry w-full flex items-center gap-4 text-left px-5 py-5 break-keep">
      <i class="recap-entry-mark ph-fill ph-confetti" aria-hidden="true"></i>
      <span class="app-icon app-icon-glass" aria-hidden="true"><i class="ph-fill ph-play"></i></span>
      <span class="min-w-0 flex-1">
        <span class="block text-xl font-bold tracking-tight">{{ year }} 돌아보기</span>
        <span class="block mt-0.5 text-[13px] leading-[18px] font-medium">{{ year }}년 운동 기록, 카드로 넘겨 봐요</span>
      </span>
      <i class="ph-bold ph-caret-right text-lg leading-none" aria-hidden="true"></i>
    </button>

    <Teleport to="body">
      <div v-if="isOpen" class="fixed inset-0 z-[110] flex justify-center items-start bg-gray-900/80 backdrop-blur-sm recap-overlay">
        <div
          ref="dialog" role="dialog" aria-modal="true" :aria-label="`${year} 돌아보기`" tabindex="-1"
          class="recap-frame recap-safe relative w-full flex flex-col justify-between overflow-hidden outline-none select-none break-keep [overflow-wrap:anywhere]" :class="look.ink ?? 'text-white'"
          @click="onTap" @touchstart.passive="onTouchStart" @touchend="onTouchEnd"
        >
          <!-- 카드: 새 카드가 넘기는 쪽에서 밀고 들어온다. 새로 들어온 카드만 읽어 준다 -->
          <div class="absolute inset-0" aria-live="polite">
            <Transition :name="forward ? 'recap-next' : 'recap-prev'" @before-leave="(el) => el.setAttribute('aria-hidden', 'true')">
              <div :key="index" class="recap-page recap-safe absolute inset-0 flex flex-col overflow-hidden bg-gradient-to-b" :class="[look.bg, look.ink ?? 'text-white']">
                <i class="recap-icon ph-fill absolute -right-12 -bottom-10 text-[280px] leading-none opacity-[0.08]" :class="look.icon" aria-hidden="true"></i>
                <div class="recap-scroll relative my-[60px] flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col px-6 scrollbar-hide">
                  <div class="w-full max-w-sm m-auto py-2">
                    <template v-if="hero">
                      <p :class="LEAD">{{ hero.lead }}</p>
                      <p class="mt-2 font-black tracking-tighter leading-none">
                        <span aria-hidden="true" class="text-amber-300" :class="hero.size">{{ hero.sign }}{{ Math.round(hero.value * progress).toLocaleString() }}</span><span class="sr-only">{{ hero.sign }}{{ hero.value.toLocaleString() }}</span><span class="text-4xl ml-1">{{ hero.unit }}</span>
                      </p>
                    </template>

                    <template v-if="card.key === 'cover'">
                      <p :class="LEAD">주삼오공과 함께한 자기주도 건강생활</p>
                      <h2 class="mt-3 font-black tracking-tight leading-[1.1]">
                        <span class="block" :class="sizeOf(owner)">{{ owner }}</span>
                        <span class="block text-6xl text-amber-300 mt-1">{{ year }}년</span>
                      </h2>
                      <p :class="SUB" class="mt-8">옆으로 밀거나 오른쪽을 눌러 봐요</p>
                    </template>

                    <template v-else-if="card.key === 'count'">
                      <p class="mt-3 text-xl font-black">운동했어요</p>
                      <p :class="SUB" class="mt-1">일주일에 평균 {{ card.weeklyAverage.toFixed(1) }}회</p>
                      <p v-if="card.compare" :class="SUB">{{ card.compare.percent ? `상위 ${card.compare.percent}% · ` : '' }}중간값 {{ card.compare.median.toLocaleString() }}회</p>
                      <p v-if="card.joinedMonth" class="mt-1 text-xs font-bold leading-relaxed">{{ card.joinedMonth }}월에 합류해서 연간 순위는 낮게 나와요. 너무 신경 쓰지 마세요!</p>
                      <div class="mt-4 rounded-2xl px-4 py-3" :class="card.tier === 'top' ? 'bg-amber-300 text-amber-950' : 'bg-black/20'">
                        <p class="text-base font-black"><i v-if="card.tier === 'top'" class="ph-fill ph-crown mr-1" aria-hidden="true"></i>{{ card.praise[0] }}</p>
                        <p class="mt-1 text-sm font-bold leading-relaxed">{{ card.praise[1] }}</p>
                      </div>
                      <div v-memo="[card]" class="mt-5 flex flex-wrap gap-1 [@media(max-height:639px)]:hidden" aria-hidden="true">
                        <span v-for="n in card.count" :key="n" class="recap-dot w-[7px] h-[7px] rounded-full bg-amber-300" :style="{ animationDelay: `${150 + (n / card.count) * 700}ms` }"></span>
                      </div>
                    </template>

                    <template v-else-if="card.key === 'time'">
                      <p class="mt-3 text-xl font-black">{{ card.missing ? '넘게 운동을 했어요' : '운동을 했어요' }}</p>
                      <p v-if="card.compare" :class="SUB" class="mt-1">{{ card.compare.percent ? `상위 ${card.compare.percent}% · ` : '' }}중간값 {{ timeOf(card.compare.median).join('') }}</p>
                      <p v-if="card.compare && card.joinedMonth" class="text-xs font-bold">{{ card.joinedMonth }}월 합류 후 기록</p>
                      <div class="mt-5 rounded-2xl bg-black/20 px-4 py-3">
                        <p class="text-base font-black">일주일에 {{ card.missing ? '적어도' : '평균' }} {{ card.weeklyMinutes.toLocaleString() }}분</p>
                        <div class="relative mt-3 h-3 rounded-full bg-white/20" aria-hidden="true">
                          <div class="recap-fill h-3 rounded-full bg-amber-300" :style="{ width: `${(card.weeklyMinutes / whoScale) * 100}%` }"></div>
                          <span class="absolute -top-1 h-5 w-1 -ml-0.5 rounded-full bg-white" :style="{ left: `${(WHO_WEEKLY_MINUTES / whoScale) * 100}%` }"></span>
                        </div>
                        <p class="mt-3 text-sm font-bold leading-relaxed">{{ whoText }}</p>
                      </div>
                      <p v-if="card.missing" :class="NOTE">상세 기록이 없는 {{ card.missing }}회는 빠졌어요.</p>
                    </template>

                    <template v-else-if="card.key === 'favorite'">
                      <p :class="LEAD">{{ period }} 제일 많이 한 운동</p>
                      <p class="recap-pop mt-3 font-black tracking-tight leading-[1.1] text-amber-300" :class="sizeOf(card.type)">{{ card.type }}</p>
                      <p class="mt-4 text-xl font-black">{{ card.count.toLocaleString() }}회 했어요</p>
                      <template v-if="card.others.length">
                        <p :class="SUB" class="mt-6 [@media(max-height:480px)]:mt-3">이런 운동도 했어요</p>
                        <ul class="mt-2 flex flex-wrap gap-2">
                          <li v-for="(t, i) in card.others" :key="t.type" class="recap-pop px-3 py-1.5 rounded-2xl bg-black/20 text-sm font-black" :style="{ animationDelay: `${250 + i * 80}ms` }">{{ t.type }} <span class="text-amber-300">{{ t.count.toLocaleString() }}회</span></li>
                        </ul>
                      </template>
                      <p v-if="card.missing" :class="NOTE">상세 기록이 없는 {{ card.missing }}회는 빼고 셌어요.</p>
                    </template>

                    <template v-else-if="card.key === 'month'">
                      <p :class="LEAD">{{ period }} 인증이 제일 많았던 달</p>
                      <p class="mt-3 font-black tracking-tight leading-[1.1] text-amber-300" :class="sizeOf(monthsOf(card))">{{ monthsOf(card) }}</p>
                      <p class="mt-3 text-xl font-black">{{ card.months.length > 1 ? `똑같이 ${card.count}회씩 했어요` : `이 달에만 ${card.count}회 했어요` }}</p>
                      <div class="mt-7 [@media(max-height:480px)]:mt-3 flex items-end gap-1.5" role="img" :aria-label="`월별 인증 횟수: ${card.monthly.map((n, i) => `${i + 1}월 ${n}회`).join(', ')}`">
                        <div v-for="(n, i) in card.monthly" :key="i" class="flex-1 min-w-0 text-center">
                          <div class="h-32 [@media(max-height:480px)]:h-16 flex items-end">
                            <div class="recap-bar w-full rounded-t-md min-h-[3px]" :class="n === card.count ? 'bg-amber-300' : 'bg-white/30'" :style="{ height: `${(n / card.count) * 100}%`, animationDelay: `${i * 20}ms` }"></div>
                          </div>
                          <span class="block mt-1.5 text-xs font-black" :class="{ 'text-amber-300': n === card.count }">{{ i + 1 }}</span>
                        </div>
                      </div>
                    </template>

                    <template v-else-if="card.key === 'quarterWins' || card.key === 'monthWins'">
                      <i :class="[AWARD_ICON, look.icon]" aria-hidden="true"></i>
                      <p :class="LEAD" class="mt-3">{{ card.key === 'quarterWins' ? '축하해요!' : '박수 짝짝짝!' }}</p>
                      <p class="mt-1 text-5xl font-black tracking-tight leading-[1.1]">{{ card.key === 'quarterWins' ? '분기 1등' : '월간 1등' }}</p>
                      <ul class="mt-5 flex flex-wrap gap-2">
                        <li v-for="(n, i) in card.periods" :key="n" class="recap-pop px-4 py-2 rounded-full bg-indigo-950 text-amber-300 text-lg font-black" :style="{ animationDelay: `${200 + i * 60}ms` }">{{ n }}{{ card.key === 'quarterWins' ? '분기' : '월' }}</li>
                      </ul>
                      <p class="mt-5 text-lg font-black">{{ winText }}</p>
                    </template>

                    <template v-else-if="card.key === 'prizes'">
                      <i :class="[AWARD_ICON, look.icon]" aria-hidden="true"></i>
                      <p :class="LEAD" class="mt-3">좋은 소식이 있어요</p>
                      <p class="mt-1 text-5xl font-black tracking-tight leading-[1.1]">우수 활동자</p>
                      <ul class="mt-5 space-y-3">
                        <li v-for="(p, i) in card.prizes" :key="i" class="recap-pop rounded-2xl bg-white/70 px-4 py-3" :style="{ animationDelay: `${200 + i * 100}ms` }">
                          <p class="flex flex-wrap items-baseline justify-between gap-x-3 font-black"><span class="text-sm">{{ year }}년 {{ p.quarter }}분기</span><span v-if="p.amount" class="text-xl">{{ p.amount.toLocaleString() }}원</span></p>
                          <p v-if="p.product || p.choosing" class="mt-1 text-base font-bold leading-snug whitespace-pre-line">{{ p.product ?? '상품은 아직 고르는 중이에요' }}</p>
                          <p class="mt-2 text-sm font-black leading-relaxed"><template v-if="p.lucky">럭키비키! 운도 실력이에요 🍀<br />상품 수여 축하해요~</template><template v-else>1등으로 받는 상품이라 더 뿌듯하죠!</template></p>
                        </li>
                      </ul>
                    </template>

                    <template v-else-if="RANK_METRIC[card.key]">
                      <template v-if="card.rank === 1">
                        <i :class="AWARD_ICON" class="ph-crown text-amber-300" aria-hidden="true"></i>
                        <p :class="LEAD" class="mt-3">드디어 발표할게요</p>
                        <p class="recap-pop mt-1 text-4xl font-black tracking-tight leading-[1.1]">{{ year }}년 {{ report.inProgress ? '지금까지' : '전체' }} <span class="block">{{ RANK_METRIC[card.key] }}</span> <span class="block text-7xl text-amber-300">1등</span></p>
                      </template>
                      <p class="mt-4 text-xl font-black">{{ card.of }}명 중 {{ card.rank }}위</p>
                      <p v-if="card.rank > 1" class="recap-pop mt-3 inline-block px-4 py-2 rounded-full bg-white text-indigo-700 text-base font-black">상위 {{ card.percent }}%</p>
                      <p v-if="card.missing" :class="NOTE">상세 기록이 없는 {{ card.missing }}회는 빠졌어요.</p>
                    </template>

                    <p v-else-if="card.key === 'growth'" class="mt-4 text-xl font-black">더 많이 했어요</p>

                    <template v-else-if="card.key === 'club'">
                      <p class="mt-3 text-xl font-black">{{ card.participants }}명이 같이 해냈어요</p>
                      <dl class="mt-6 [@media(max-height:480px)]:mt-3 space-y-3">
                        <div v-if="card.topType" class="recap-pop rounded-2xl bg-black/20 px-4 py-3">
                          <dt class="text-xs font-black">인기 많았던 운동</dt>
                          <dd class="text-xl font-black mt-0.5">{{ card.topType }}</dd>
                        </div>
                        <div v-if="card.trend" class="recap-pop rounded-2xl bg-black/20 px-4 py-3" style="animation-delay: 270ms">
                          <dt class="text-xs font-black">부쩍 늘어난 운동</dt>
                          <dd class="text-xl font-black mt-0.5">{{ card.trend.type }}</dd>
                          <dd class="text-xs font-bold mt-0.5">{{ prevPeriod }}보다 비중이 {{ (card.trend.gain * 100).toFixed(1) }}%p 늘었어요</dd>
                        </div>
                      </dl>
                      <p v-if="card.partial && card.topType" :class="NOTE">운동 종류는 상세 기록이 있는 것만 셌어요.</p>
                    </template>

                    <!-- 저장되는 이미지는 recapImage.js 가 따로 그린다. 여기를 바꾸면 거기도 맞춘다 -->
                    <div v-else-if="card.key === 'summary'" class="recap-fit w-full max-w-sm">
                      <div id="recap-summary" class="relative w-full rounded-3xl p-5 text-white break-keep [overflow-wrap:anywhere] bg-gradient-to-br from-indigo-600 to-indigo-800">
                        <p class="text-xs font-black text-indigo-100">주삼오공 · {{ period }}</p>
                        <p class="mt-1 text-2xl font-black leading-tight">{{ owner }} {{ year }}년</p>
                        <p class="mt-3 font-black tracking-tighter leading-none text-amber-300"><span class="text-6xl">{{ (byKey.count?.count ?? byKey.club.total).toLocaleString() }}</span><span class="text-2xl ml-1">회 인증</span></p>
                        <dl class="mt-4 border-t border-white/20">
                          <div v-for="[label, value, detail] in summaryRows" :key="label" class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 py-2 border-b border-white/20 last:border-0">
                            <dt class="shrink-0 text-sm font-bold text-indigo-100">{{ label }}</dt>
                            <dd class="text-right text-base font-black">{{ value }}</dd>
                            <!-- 길 수 있는 글은 아래 줄에 왼쪽부터 카드 폭 전체로 -->
                            <dd v-if="detail" class="col-span-2 mt-0.5 text-sm font-bold leading-snug">{{ detail }}</dd>
                          </div>
                        </dl>
                        <p v-if="summaryPartial" class="mt-3 text-xs font-bold text-indigo-100">{{ PARTIAL_NOTE }}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Transition>
          </div>
          <canvas ref="canvas" class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true"></canvas>

          <div class="relative px-4 pt-3">
            <div class="flex gap-1" aria-hidden="true">
              <span v-for="(c, i) in cards" :key="c.key" class="recap-segment h-1 flex-1 rounded-full bg-current transition-opacity" :class="i <= index ? '' : 'opacity-30'"></span>
            </div>
            <div class="flex items-center justify-between h-11 pl-1">
              <span class="text-xs font-black">주삼오공 · {{ year }} 돌아보기</span>
              <button type="button" aria-label="닫기" @click="close" :class="ROUND_BUTTON" class="-mr-2"><i class="ph-bold ph-x text-xl" aria-hidden="true"></i></button>
            </div>
          </div>

          <div class="relative flex items-center justify-between gap-3 px-4 py-2">
            <button type="button" aria-label="이전 카드" :aria-disabled="index === 0" @click="go(-1)" :class="[ROUND_BUTTON, { 'opacity-30': index === 0 }]"><i class="ph-bold ph-caret-left text-xl" aria-hidden="true"></i></button>
            <button v-if="card.key === 'summary'" type="button" :disabled="isSaving" @click="save" class="h-11 px-5 rounded-full bg-white text-indigo-700 text-sm font-black whitespace-nowrap flex items-center gap-2 disabled:opacity-60 outline-none focus-visible:ring-4 focus-visible:ring-amber-300">
              <i class="ph-bold ph-download-simple text-lg" aria-hidden="true"></i>{{ isSaving ? '만드는 중' : '이미지로 저장' }}
            </button>
            <span v-else class="text-xs font-black">{{ index + 1 }} / {{ cards.length }}</span>
            <button type="button" aria-label="다음 카드" :aria-disabled="isLast" @click="go(1)" :class="[ROUND_BUTTON, { 'opacity-30': isLast }]"><i class="ph-bold ph-caret-right text-xl" aria-hidden="true"></i></button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useStore } from '../composables/useStore';
import { buildReport, reportYears } from '../composables/report';
import { WHO_WEEKLY_MINUTES, buildRecap, findPrizes, findWins } from '../composables/recap';
import { createFireworks } from '../composables/fireworks';
import { saveImage, showToast } from '../composables/useScreenshot';
import { drawRecapSummary } from '../composables/recapImage';
import { setThemeColor, useScrollLock } from '../composables/useScrollLock';

const props = defineProps({ year: { type: Number, required: true } });
const { weeks, workoutRecords, workoutLogs, sortedMembers, rewards, me } = useStore();

const LEAD = 'text-base font-black';
const SUB = 'text-sm font-bold leading-relaxed';
const NOTE = 'mt-4 text-xs font-bold leading-relaxed';
const AWARD_ICON = 'recap-pop ph-fill inline-block text-7xl leading-none [@media(max-height:480px)]:hidden';
const ROUND_BUTTON = 'w-11 h-11 rounded-full flex items-center justify-center hover:bg-white/15 transition-colors outline-none focus-visible:ring-4 focus-visible:ring-current';
/** 순위 카드와 그 기준. */
const RANK_METRIC = { rank: '운동 횟수', timeRank: '운동 시간' };
// 표지의 폭죽: [ms, 왼쪽(0~1), 위(0~1), 조각 수, 세기]
const FIREWORKS = [[250, 0.3, 0.28, 55, 460], [950, 0.75, 0.22, 55, 460], [1700, 0.5, 0.4, 75, 540]];
const FIREWORK_COLORS = ['#fcd34d', '#f9a8d4', '#7dd3fc', '#ffffff'];
// bar = bg 의 맨 위 색(아이폰 상태 막대 띠). 남색·파랑 한 계열로 두고 수상 카드만 금색. 어두운 카드의 강조는 모두 amber-300
const LOOKS = {
  cover: { bar: '#4f46e5', bg: 'from-indigo-600 to-indigo-950', icon: 'ph-barbell' },
  count: { bar: '#1d4ed8', bg: 'from-blue-700 to-indigo-950', icon: 'ph-check-circle' },
  time: { bar: '#075985', bg: 'from-sky-800 to-blue-950', icon: 'ph-timer' },
  favorite: { bar: '#4338ca', bg: 'from-indigo-700 to-slate-900', icon: 'ph-heart' },
  month: { bar: '#1e40af', bg: 'from-blue-800 to-slate-900', icon: 'ph-fire' },
  quarterWins: { bar: '#fcd34d', bg: 'from-amber-300 to-amber-500', icon: 'ph-trophy', ink: 'text-amber-950' },
  monthWins: { bar: '#fcd34d', bg: 'from-amber-300 to-amber-500', icon: 'ph-medal', ink: 'text-amber-950' },
  prizes: { bar: '#fcd34d', bg: 'from-amber-300 to-amber-500', icon: 'ph-gift', ink: 'text-amber-950' },
  rank: { bar: '#4338ca', bg: 'from-indigo-700 to-indigo-950', icon: 'ph-ranking' },
  timeRank: { bar: '#1e40af', bg: 'from-blue-800 to-indigo-950', icon: 'ph-hourglass-medium' },
  growth: { bar: '#4338ca', bg: 'from-indigo-700 to-indigo-950', icon: 'ph-trend-up' },
  club: { bar: '#475569', bg: 'from-slate-600 to-slate-900', icon: 'ph-users-three' },
  summary: { bar: '#312e81', bg: 'from-indigo-900 to-indigo-950', icon: 'ph-confetti' },
};

const data = computed(() => ({ weeks: weeks.value, workoutRecords: workoutRecords.value, workoutLogs: workoutLogs.value, members: sortedMembers.value }));
const hasRecords = computed(() => reportYears(data.value).includes(props.year));

const isOpen = ref(false);
const index = ref(0);
const opener = ref(null);
const dialog = ref(null);
const canvas = ref(null);
const forward = ref(true);
const progress = ref(1);
useScrollLock(isOpen);

const report = computed(() => buildReport(data.value, props.year));
const cards = computed(() => {
  const person = report.value.people.find((p) => p.id === me.value?.memberId);
  return buildRecap(report.value, person, person && { wins: findWins(data.value, props.year, person.id), prizes: findPrizes(rewards.value, props.year, person.id) });
});
const byKey = computed(() => Object.fromEntries(cards.value.map((c) => [c.key, c])));
const card = computed(() => cards.value[index.value]);
const look = computed(() => LOOKS[card.value.key]);
watch([isOpen, look], () => { if (isOpen.value) setThemeColor(look.value.bar); });
const owner = computed(() => (byKey.value.cover.name ? `${byKey.value.cover.name}님의` : '주삼오공의'));
const isLast = computed(() => index.value === cards.value.length - 1);

// 1월에는 지난해를 보므로 '올해'·'작년' 대신 연도로 쓴다
const period = computed(() => `${props.year}년 ${report.value.inProgress ? '지금까지' : '한 해 동안'}`);
const prevPeriod = computed(() => `${props.year - 1}년${report.value.inProgress ? ' 같은 기간' : ''}`);
const timeNumber = (minutes) => Math.floor(minutes < 60 ? minutes : minutes / 60);
const timeOf = (minutes) => [timeNumber(minutes).toLocaleString(), minutes < 60 ? '분' : '시간'];
const monthsOf = ({ months }) => months.map((m) => `${m}월`).join('·');
const sizeOf = (text) => (text.length <= 4 ? 'text-6xl' : text.length === 5 ? 'text-5xl' : text.length <= 8 ? 'text-4xl' : 'text-3xl');

/** 큰 숫자로 시작하는 카드. 들어올 때 0 부터 센다. */
const hero = computed(() => {
  const c = card.value;
  switch (c.key) {
    case 'count': return { lead: period.value, value: c.count, unit: '회', size: 'text-8xl' };
    case 'time': return { lead: period.value, value: timeNumber(c.minutes), unit: timeOf(c.minutes)[1], size: 'text-7xl' };
    case 'rank':
    case 'timeRank': return c.rank === 1 ? null : { lead: `${period.value} ${RANK_METRIC[c.key]}`, value: c.rank, unit: '위', size: 'text-8xl' };
    case 'growth': return { lead: `${prevPeriod.value}보다`, value: c.gain, unit: '회', size: 'text-8xl', sign: '+' };
    case 'club': return { lead: `${period.value} 주삼오공은`, value: c.total, unit: '회', size: 'text-7xl' };
    default: return null;
  }
});
const whoScale = computed(() => Math.max(card.value.weeklyMinutes, WHO_WEEKLY_MINUTES));
const whoText = computed(() => {
  const { weeklyMinutes, missing } = card.value;
  const goal = `WHO가 권하는 주 ${WHO_WEEKLY_MINUTES}분`;
  const times = Math.floor((weeklyMinutes / WHO_WEEKLY_MINUTES) * 10) / 10;
  if (times > 1) return `${goal}의 ${times}배${missing ? '도 넘어요' : '나 했어요'}`;
  if (times === 1) return `${goal}을 다 채웠어요`;
  if (times >= 0.5) return `${goal}, 벌써 ${Math.floor((weeklyMinutes / WHO_WEEKLY_MINUTES) * 100)}%${missing ? '는 넘었어요' : '나 왔어요'}`;
  return `WHO는 주 ${WHO_WEEKLY_MINUTES}분을 권해요. 조금씩 늘려 가면 돼요`;
});
const winText = computed(() => {
  const { key, periods: { length } } = card.value;
  if (key === 'quarterWins') return length > 1 ? `한 번도 어려운 걸 ${length}번이나 해냈어요` : '1등 자리, 아주 잘 어울려요';
  return length > 1 ? `월간 1등만 ${length}번이에요. 멋져요!` : '그달의 주인공이었어요';
});

const PARTIAL_NOTE = '시간과 종류는 상세 기록이 있는 것만 셌어요.';
const summaryPartial = computed(() => (byKey.value.count ? !!(byKey.value.time ?? byKey.value.favorite)?.missing : byKey.value.club.partial && !!byKey.value.club.topType));
const summaryRows = computed(() => {
  const { count, time, favorite, month, quarterWins, monthWins, prizes, rank, growth, club } = byKey.value;
  const wins = [monthWins && `월간 ${monthWins.periods.length}번`, quarterWins && `분기 ${quarterWins.periods.length}번`].filter(Boolean).join(' · ');
  const products = prizes?.prizes.map((p) => p.product ?? (p.choosing && '상품은 아직 고르는 중이에요')).filter(Boolean).join(', ');
  const prizeAmount = prizes?.prizes.reduce((sum, p) => sum + (p.amount ?? 0), 0);
  const rows = count ? [
    ['주 평균', `${count.weeklyAverage.toFixed(1)}회`],
    time && ['운동 시간', timeOf(time.minutes).join('')],
    favorite && ['최애 운동', `${favorite.type} ${favorite.count}회`],
    ['최고의 달', `${monthsOf(month)} ${month.count}회`],
    wins && ['1등', wins],
    (products || prizeAmount > 0) && ['받은 상품', prizeAmount > 0 ? `${prizeAmount.toLocaleString()}원` : '', products],
    rank && ['순위', `${rank.of}명 중 ${rank.rank}위${rank.rank > 1 ? ` · 상위 ${rank.percent}%` : ''}`],
    growth && [`${prevPeriod.value}보다`, `+${growth.gain}회`],
  ] : [
    ['함께한 회원', `${club.participants}명`],
    club.minutes > 0 && ['운동 시간', timeOf(club.minutes).join('')],
    club.topType && ['인기 운동', club.topType],
    club.trend && ['늘어난 운동', club.trend.type],
  ];
  return rows.filter(Boolean);
});

// 카드가 들어올 때의 효과: 숫자 세기, 표지에서는 폭죽. 다음 카드로 넘기면 하던 것을 버리고 새로 시작한다
const COUNT_MS = 1100;
let fireworks = null;
let countFrame = 0;
const enter = () => {
  cancelAnimationFrame(countFrame);
  progress.value = 1;
  if (card.value.key === 'cover') fireworks.play(FIREWORKS, FIREWORK_COLORS);
  else fireworks.stop();
  if (!hero.value) return;
  progress.value = 0;
  let start = 0;
  const count = (now) => {
    start ||= now;
    const t = Math.min(1, (now - start) / COUNT_MS);
    progress.value = (1 - Math.cos(Math.PI * t)) / 2; // 처음에 확 튀지 않고 고르게 오른다
    if (t < 1) countFrame = requestAnimationFrame(count);
  };
  countFrame = requestAnimationFrame(count);
};

/** 마지막 카드의 다음, 첫 카드의 이전은 그대로 머문다. */
const go = (step) => {
  const next = index.value + step;
  if (!cards.value[next]) return;
  forward.value = step > 0;
  index.value = next;
  enter();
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

const isSaving = ref(false);
const save = async () => {
  isSaving.value = true;
  try {
    const el = dialog.value.querySelector('.recap-icon');
    const glyph = getComputedStyle(el, '::before').content.replace(/["']/g, '');
    const blob = await drawRecapSummary({
      period: period.value,
      title: `${owner.value} ${props.year}년`,
      count: byKey.value.count?.count ?? byKey.value.club.total,
      rows: summaryRows.value,
      note: summaryPartial.value ? PARTIAL_NOTE : '',
      icon: glyph.length <= 2 ? { char: glyph, font: `280px ${getComputedStyle(el).fontFamily}` } : null,
    });
    await saveImage(blob, `jsog_recap_${props.year}.png`);
  } catch (err) {
    console.error('Recap image failed:', err);
    showToast('이미지를 만들지 못했어요');
  } finally {
    isSaving.value = false;
  }
};

// 뒤 화면은 inert 로 막아 초점이 창 밖으로 나가지 않게 한다(창은 #app 밖에 있다)
const app = document.getElementById('app');
let closing = false;
const open = async () => {
  closing = false;
  index.value = 0;
  isOpen.value = true;
  app.inert = true;
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('popstate', dismiss);
  history.pushState(null, ''); // 뒤로 가기가 페이지를 떠나지 않고 카드만 닫게
  await nextTick();
  if (!dialog.value) return;
  dialog.value.focus();
  fireworks = createFireworks(canvas.value);
  enter();
};
const release = () => {
  cancelAnimationFrame(countFrame);
  fireworks?.stop();
  app.inert = false;
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('popstate', dismiss);
};
const dismiss = () => {
  isOpen.value = false;
  release();
  opener.value?.focus({ preventScroll: true });
};
/** 닫기 버튼·Esc 도 뒤로 가기로 닫는다(열 때 남긴 기록을 지우려고). 두 번 눌러도 한 번만 돌아간다. */
const close = () => {
  if (closing) return;
  closing = true;
  history.back();
};
onBeforeUnmount(() => { if (isOpen.value) release(); });
</script>

<style scoped>
.recap-frame {
  height: 100vh;
  touch-action: pan-y pinch-zoom;
}
.recap-safe { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
@supports (height: 100dvh) {
  .recap-frame { height: 100dvh; }
}
@media (min-width: 768px) and (min-height: 600px) {
  .recap-overlay { align-items: center; }
  .recap-frame { width: 420px; height: min(740px, 100vh - 48px); border-radius: 32px; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.5); }
}
.recap-icon { rotate: -12deg; }
/* 낮은 휴대폰에서도 요약이 한눈에 들어오게 줄인다. */
@media (max-height: 700px) { .recap-overlay .recap-fit { zoom: 0.92; } }
@media (max-height: 600px) { .recap-overlay .recap-fit { zoom: 0.78; } }
/* 나가는 카드에서 시작한 밀기는 그 카드가 사라지면 끊긴다 */
.recap-next-leave-active, .recap-prev-leave-active { pointer-events: none; }
/* 기기의 동작 줄이기 설정과 상관없이 늘 움직인다(운영자 결정) */
.recap-next-enter-active, .recap-next-leave-active, .recap-prev-enter-active, .recap-prev-leave-active { transition: transform 0.42s cubic-bezier(0.22, 1, 0.36, 1); }
.recap-next-enter-from { transform: translateX(100%); }
.recap-next-leave-to { transform: translateX(-30%); }
.recap-prev-enter-from { transform: translateX(-100%); }
.recap-prev-leave-to { transform: translateX(30%); }
.recap-icon { animation: recap-icon 0.9s 0.1s cubic-bezier(0.34, 1.3, 0.64, 1) backwards; }
.recap-pop { animation: recap-pop 0.6s 0.15s cubic-bezier(0.34, 1.3, 0.64, 1) backwards; }
.recap-dot { animation: recap-pop 0.25s ease-out backwards; }
.recap-bar { transform-origin: bottom; animation: recap-grow-y 0.85s cubic-bezier(0.4, 0, 0.2, 1) backwards; }
.recap-fill { transform-origin: left; animation: recap-grow-x 1.1s cubic-bezier(0.4, 0, 0.2, 1) backwards; }
@keyframes recap-icon { from { transform: scale(0.5) rotate(40deg); } }
@keyframes recap-pop { from { opacity: 0; transform: scale(0.6); } }
@keyframes recap-grow-y { from { transform: scaleY(0); } }
@keyframes recap-grow-x { from { transform: scaleX(0); } }
</style>
