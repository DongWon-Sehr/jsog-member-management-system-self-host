<template>
  <div class="space-y-0 pb-6">
    <div class="sticky top-28 md:top-16 z-30 bg-white">
      <div class="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-indigo-50/30 rounded-t-3xl border-t border-x border-gray-100 gap-4">
        <div class="flex items-center gap-3">
          <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl shadow-sm">
            <i class="ph-bold ph-chart-bar text-xl"></i>
          </div>
          <h2 class="text-xl font-black text-gray-900 tracking-tight">리포트</h2>
        </div>
        <select v-if="years.length > 0" v-model="year" aria-label="연도" class="bg-white border-2 border-indigo-100 rounded-xl px-3 py-2 text-indigo-700 font-bold outline-none cursor-pointer focus:border-indigo-500">
          <option v-for="y in years" :key="y" :value="y">{{ y }}년</option>
        </select>
      </div>
    </div>

    <div class="bg-gray-50/50 border-x border-b border-gray-100 rounded-b-3xl p-4 sm:p-6 min-h-[400px]">
      <div v-if="!report" class="py-24 text-center text-gray-400 font-bold">{{ isLoading ? '불러오는 중입니다.' : '인증 기록이 없습니다.' }}</div>

      <div v-else class="space-y-6 break-keep">
        <YearRecap :year="year" />

        <div v-if="report.inProgress || report.gaps.length > 0" class="bg-amber-50 border border-amber-100 rounded-2xl px-5 py-4 text-xs font-bold text-amber-800 leading-relaxed space-y-1">
          <p v-if="report.inProgress">{{ year }}년은 진행 중입니다. 작년과의 비교는 작년 같은 주차까지만 셉니다.</p>
          <p v-if="emptyMonths">{{ emptyMonths }}은 상세 기록이 없어 종목·시간 집계에서 제외됩니다.</p>
          <p v-for="g in partialGaps" :key="g.month">{{ g.month }}월은 인증 {{ g.count }}회 중 {{ g.missing }}회의 상세 기록이 없어 종목·시간 집계에 일부만 들어갑니다.</p>
        </div>

        <!-- 전체 요약 -->
        <section class="space-y-4">
          <h3 class="text-lg font-black text-gray-800">{{ year }}년 전체 요약</h3>
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div v-for="s in summary" :key="s.label" class="bg-white p-4 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
              <p class="text-[11px] font-black text-gray-400 mb-1">{{ s.label }}</p>
              <p class="text-xl sm:text-2xl font-black text-gray-900">{{ s.value }}</p>
              <p v-if="s.sub" class="text-xs font-bold text-gray-400 mt-1">{{ s.sub }}</p>
            </div>
          </div>
          <div class="bg-white p-5 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
            <h4 class="font-black text-gray-800 mb-4">월별 인증 횟수</h4>
            <div class="relative h-64"><canvas ref="totalCanvas" role="img" :aria-label="`${year}년 월별 인증 횟수 막대그래프`"></canvas></div>
          </div>
        </section>

        <!-- 연간 순위 -->
        <section class="space-y-4">
          <h3 class="text-lg font-black text-gray-800">연간 순위</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            <div v-for="r in rankings" :key="r.title" class="bg-white p-5 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
              <h4 class="font-black text-gray-800">{{ r.title }}</h4>
              <p class="text-xs font-bold text-gray-400 mt-1 mb-4">{{ r.note }}</p>
              <p v-if="r.rows.length === 0" class="py-8 text-center text-gray-400 font-bold">상세 기록이 없습니다.</p>
              <ol class="space-y-3">
                <li v-for="row in r.rows" :key="row.id">
                  <div class="flex items-baseline justify-between gap-3 text-sm">
                    <span class="font-bold text-gray-900 min-w-0"><span class="inline-block w-6 text-gray-400 font-black">{{ row.rank }}</span>{{ row.name }}</span>
                    <span class="shrink-0 font-black text-indigo-600">{{ row.text }}</span>
                  </div>
                  <div class="mt-1 ml-6 h-2 rounded-full bg-gray-100">
                    <div class="h-2 rounded-full bg-indigo-500" :style="{ width: `${(row.value / r.rows[0].value) * 100}%` }"></div>
                  </div>
                </li>
              </ol>
            </div>
          </div>
        </section>

        <!-- 종목 -->
        <section class="space-y-4">
          <h3 class="text-lg font-black text-gray-800">종목</h3>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <div class="bg-white p-5 sm:p-8 rounded-3xl border border-gray-100 shadow-sm lg:row-span-2">
              <h4 class="font-black text-gray-800">인기 종목</h4>
              <p class="text-xs font-bold text-gray-400 mt-1 mb-4">비슷한 이름은 한 종목으로 합쳤습니다(춤 → 댄스, 조깅 → 러닝 등).</p>
              <p v-if="report.types.length === 0" class="py-8 text-center text-gray-400 font-bold">상세 기록이 없습니다.</p>
              <ol class="space-y-3">
                <li v-for="t in topTypes" :key="t.type">
                  <div class="flex items-baseline justify-between gap-3 text-sm">
                    <span class="font-bold text-gray-900 min-w-0"><span class="inline-block w-6 text-gray-400 font-black">{{ t.rank }}</span>{{ t.type }}</span>
                    <span class="shrink-0 font-black text-indigo-600">{{ t.count }}회 <span class="text-xs font-bold text-gray-400">· {{ t.members }}명</span></span>
                  </div>
                  <div class="mt-1 ml-6 h-2 rounded-full bg-gray-100">
                    <div class="h-2 rounded-full bg-indigo-500" :style="{ width: `${(t.count / report.types[0].count) * 100}%` }"></div>
                  </div>
                </li>
              </ol>
              <p v-if="report.unknownCount > 0" class="mt-4 text-xs font-bold text-gray-400">종류를 알 수 없는 기록 {{ report.unknownCount }}회는 모든 종목 순위에서 뺐습니다.</p>
            </div>

            <div class="bg-white p-5 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
              <h4 class="font-black text-gray-800">올해의 트렌드</h4>
              <p class="text-xs font-bold text-gray-400 mt-1 mb-4">작년보다 비중이 많이 늘어난 종목 (그 해 {{ TREND_MIN_MEMBERS }}명 이상 참여{{ report.inProgress ? ', 작년 같은 주차까지와 비교' : '' }})</p>
              <p v-if="!report.trends" class="py-8 text-center text-gray-400 font-bold">{{ year - 1 }}년 기록이 없어 비교할 수 없습니다.</p>
              <p v-else-if="report.trends.length === 0" class="py-8 text-center text-gray-400 font-bold">조건에 맞는 종목이 없습니다.</p>
              <ol v-else class="divide-y divide-gray-100">
                <li v-for="(t, i) in report.trends" :key="t.type" class="py-3 flex items-center justify-between gap-3">
                  <span class="font-bold text-gray-900 text-sm"><span class="inline-block w-6 text-gray-400 font-black">{{ i + 1 }}</span>{{ t.type }}</span>
                  <span class="text-right shrink-0">
                    <span class="block text-sm font-black text-emerald-600">+{{ (t.gain * 100).toFixed(1) }}%p</span>
                    <span class="block text-xs font-bold text-gray-400">{{ t.prevCount }}회 → {{ t.count }}회 · {{ t.members }}명</span>
                  </span>
                </li>
              </ol>
            </div>

            <div class="bg-white p-5 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
              <h4 class="font-black text-gray-800">꾸준히 사랑받은 운동</h4>
              <p class="text-xs font-bold text-gray-400 mt-1 mb-4">{{ report.steadyYears.join('·') }}년 모두 횟수 {{ STEADY_TOP }}위 안에 든 종목</p>
              <p v-if="!report.steady" class="py-8 text-center text-gray-400 font-bold">두 해 이상의 기록이 있어야 볼 수 있습니다.</p>
              <p v-else-if="report.steady.length === 0" class="py-8 text-center text-gray-400 font-bold">조건에 맞는 종목이 없습니다.</p>
              <ul v-else class="divide-y divide-gray-100">
                <li v-for="t in report.steady" :key="t.type" class="py-3 flex items-center justify-between gap-3">
                  <span class="font-bold text-gray-900 text-sm">{{ t.type }}</span>
                  <span class="text-right shrink-0">
                    <span class="block text-sm font-black text-indigo-600">{{ report.steadyMonths }}개월 중 {{ t.activeMonths }}개월</span>
                    <span class="block text-xs font-bold text-gray-400">누적 {{ t.count.toLocaleString() }}회</span>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <!-- 개인 -->
        <section class="space-y-4">
          <h3 class="text-lg font-black text-gray-800">내 리포트</h3>
          <template v-if="person">
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div v-for="s in personSummary" :key="s.label" class="bg-white p-4 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                <p class="text-[11px] font-black text-gray-400 mb-1">{{ s.label }}</p>
                <p class="text-xl sm:text-2xl font-black text-gray-900">{{ s.value }}</p>
                <p v-for="line in s.subs" :key="line" class="text-xs font-bold text-gray-400 mt-1">{{ line }}</p>
              </div>
            </div>
            <div class="bg-white p-5 sm:p-8 rounded-3xl border border-gray-100 shadow-sm">
              <h4 class="font-black text-gray-800 mb-4">내 월별 인증 횟수</h4>
              <div class="relative h-56"><canvas ref="personCanvas" role="img" :aria-label="`내 ${year}년 월별 인증 횟수 막대그래프`"></canvas></div>
            </div>
            <p class="text-xs font-bold text-gray-400 leading-relaxed">
              순위는 {{ year }}년에 1회 이상 인증한 회원 기준이고 같은 값은 같은 순위입니다. 주 평균은 가입한 주부터 휴식주를 뺀 {{ person.weekCount }}주로 나눴습니다.
              <template v-if="person.missing > 0">상세 기록이 없는 {{ person.missing }}회는 운동 시간과 최애 운동에 들어가지 않습니다.</template>
            </p>
          </template>
          <p v-else class="bg-white px-5 py-10 rounded-3xl border border-gray-100 shadow-sm text-center text-gray-400 font-bold">{{ noPersonText }}</p>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import YearRecap from '../components/YearRecap.vue';
import { useStore } from '../composables/useStore';
import { STEADY_TOP, TREND_MIN_MEMBERS, buildReport, reportYears } from '../composables/report';

const { weeks, workoutRecords, workoutLogs, sortedMembers, isLoading, me, isSuperAdmin } = useStore();
const TOP_RANK = 5;

const data = computed(() => ({ weeks: weeks.value, workoutRecords: workoutRecords.value, workoutLogs: workoutLogs.value, members: sortedMembers.value }));
const years = computed(() => reportYears(data.value));
const year = ref(null);

const report = computed(() => (years.value.includes(year.value) ? buildReport(data.value, year.value) : null));
// 내 계정에 연결된 회원(관리자 탭에서 연결). 그 해 기록이 없으면 null
const person = computed(() => report.value?.people.find((p) => p.id === me.value?.memberId) ?? null);
const noPersonText = computed(() => {
  if (me.value?.memberId) return `${year.value}년 인증 기록이 없습니다.`;
  return isSuperAdmin.value ? '관리자 메뉴에서 내 계정에 회원을 연결해 주세요.' : '관리자에게 회원 연결을 요청해 주세요.';
});

// 첫 데이터는 화면이 뜬 뒤에 온다
watch(years, (list) => { if (!list.includes(year.value)) year.value = list[0] ?? null; }, { immediate: true });

const emptyMonths = computed(() => report.value.gaps.filter((g) => g.missing === g.count).map((g) => `${g.month}월`).join('·'));
const partialGaps = computed(() => report.value.gaps.filter((g) => g.missing < g.count));
const topTypes = computed(() => report.value.types.filter((t) => t.rank <= TOP_RANK));

const formatMinutes = (total) => {
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  return [h && `${h.toLocaleString()}시간`, (m || !h) && `${m}분`].filter(Boolean).join(' ');
};
const rankings = computed(() => {
  const { people } = report.value;
  const byTime = people.filter((p) => p.time?.rank <= TOP_RANK).sort((a, b) => a.time.rank - b.time.rank);
  return [
    { title: '운동 횟수', note: `인증 횟수 ${TOP_RANK}위까지`, rows: people.filter((p) => p.rank <= TOP_RANK).map((p) => ({ id: p.id, name: p.name, rank: p.rank, value: p.count, text: `${p.count.toLocaleString()}회` })) },
    { title: '운동 시간', note: `상세 기록의 운동 시간 ${TOP_RANK}위까지`, rows: byTime.map((p) => ({ id: p.id, name: p.name, rank: p.time.rank, value: p.minutes, text: formatMinutes(p.minutes) })) },
  ];
});
const comparedToPrev = (now, prev) => {
  if (!prev) return `${year.value - 1}년${report.value.inProgress ? ' 같은 기간' : ''} 기록 없음`;
  const diff = now - prev;
  return `${report.value.inProgress ? '작년 같은 기간' : '작년'} ${prev.toLocaleString()}회 대비 ${diff > 0 ? '+' : ''}${diff.toLocaleString()}회`;
};
const rankText = (rank, of, percent) => `${of}명 중 ${rank}위 (상위 ${percent}%)`;

const summary = computed(() => {
  const r = report.value;
  return [
    { label: '총 인증', value: `${r.total.toLocaleString()}회`, sub: comparedToPrev(r.total, r.prevTotal) },
    { label: '총 운동 시간', value: formatMinutes(r.minutes), sub: '상세 기록 기준' },
    { label: '참여 회원', value: `${r.participants}명`, sub: '1회 이상 인증' },
    { label: '주 평균 인증', value: `${(r.total / Math.max(1, r.weekCount)).toFixed(1)}회`, sub: `휴식주 뺀 ${r.weekCount}주${r.inProgress ? ' (진행 중)' : ''}` },
  ];
});
const personSummary = computed(() => {
  const p = person.value;
  return [
    { label: '연간 인증', value: `${p.count}회`, subs: [rankText(p.rank, report.value.people.length, p.percent), comparedToPrev(p.count, p.prevCount)] },
    { label: '총 운동 시간', value: formatMinutes(p.minutes), subs: p.time ? [rankText(p.time.rank, p.time.of, p.time.percent)] : [] },
    { label: '주 평균', value: `${p.weeklyAverage.toFixed(1)}회`, subs: [] },
    { label: '최애 운동', value: p.favorite?.type ?? '-', subs: p.favorite ? [`${p.favorite.count}회`] : [] },
  ];
});

const totalCanvas = ref(null);
const personCanvas = ref(null);
const charts = {};
const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);
const barsOf = (label, values, color) => ({ label, data: values, backgroundColor: color, borderRadius: 6 });

const draw = (key, canvas, datasets) => {
  charts[key]?.destroy();
  charts[key] = canvas && new Chart(canvas, {
    type: 'bar',
    data: { labels: MONTHS, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: datasets.length > 1, position: 'bottom', labels: { boxWidth: 10, padding: 15, font: { weight: 'bold', size: 11 }, usePointStyle: true } },
        tooltip: { backgroundColor: '#1e1b4b', padding: 12, callbacks: { label: (c) => `${c.dataset.label}: ${c.raw}회` } },
      },
      scales: {
        y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { precision: 0, font: { weight: 'bold' }, color: '#94a3b8' } },
        x: { grid: { display: false }, ticks: { font: { weight: 'bold' }, color: '#64748b' } },
      },
    },
  });
};
const drawTotal = () => {
  const r = report.value;
  draw('total', r && totalCanvas.value, r ? [
    ...(r.hasPrev ? [barsOf(`${r.year - 1}년`, r.prevMonthly, '#c7d2fe')] : []),
    barsOf(`${r.year}년`, r.monthly, '#6366f1'),
  ] : []);
};
const drawPerson = () => draw('person', person.value && personCanvas.value, person.value ? [barsOf(`${year.value}년`, person.value.monthly, '#6366f1')] : []);

onMounted(() => { drawTotal(); drawPerson(); });
watch(report, drawTotal, { flush: 'post' });
watch(person, drawPerson, { flush: 'post' });
onBeforeUnmount(() => Object.values(charts).forEach((c) => c?.destroy()));
</script>
