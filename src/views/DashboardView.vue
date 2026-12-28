<template>
  <div id="dashboard-page" class="space-y-0 pb-6">
    <!-- 연말연초에만. 이미지 복사에는 넣지 않는다 -->
    <YearRecap v-if="recapYear && !isCapturing" :year="recapYear" class="pb-4" />

    <!-- Unified Header Section -->
    <div class="sticky top-28 md:top-16 z-30 bg-white">
      <div class="px-6 py-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-indigo-50/30 rounded-t-3xl border-t border-x border-gray-100">
        <div class="flex items-center gap-3">
          <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl shadow-sm">
            <i class="ph-bold ph-chart-pie-slice text-xl"></i>
          </div>
          <h2 class="text-xl font-black text-gray-900 tracking-tight">대시보드</h2>
        </div>

        <div class="flex flex-wrap items-center gap-2 sm:gap-3">
          <!-- Year/Week Selectors -->
          <div v-if="validWeeks.length > 0" class="flex items-center gap-1.5">
            <div class="flex items-center gap-1 bg-white border-2 border-indigo-100 rounded-xl p-1 shadow-sm transition-all focus-within:border-indigo-500">
              <button @click="prevWeek" class="p-1 text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors" :disabled="isRefreshing">
                <i class="ph-bold ph-caret-left"></i>
              </button>
              <select v-model="selectedWeekId" class="bg-transparent text-indigo-700 font-bold outline-none cursor-pointer text-center appearance-none px-2 min-w-[120px]">
                <option v-for="w in validWeeks" :key="w.id" :value="w.id">
                  {{ w.year }}년 {{ w.month }}월 {{ isRestWeek(w) ? '휴식주간' : w.week_number + '주차' }}
                </option>
              </select>
              <button @click="nextWeek" class="p-1 text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors" :disabled="isRefreshing">
                <i class="ph-bold ph-caret-right"></i>
              </button>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <button @click="takeScreenshot" :disabled="isRefreshing" class="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-all shadow-sm active:scale-95" title="이미지 복사">
              <i class="ph-bold ph-camera text-gray-500 text-xl"></i>
            </button>
            <button @click="fullReload" class="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-all shadow-sm active:scale-95" title="새로고침">
              <i class="ph-bold ph-arrows-clockwise text-gray-500 text-xl" :class="{ 'animate-spin': isRefreshing }"></i>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Main Content Area (Captured Area): everything inside #capture-area is included in the screenshot export -->
    <div id="capture-area" class="bg-gray-50/50 border-x border-b border-gray-100 rounded-b-3xl p-6 space-y-6 min-h-[400px]">
      <!-- Summary Stats -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <!-- Activity Member Card -->
        <div 
          @click="currentView = 'Members'"
          class="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4 cursor-pointer hover:border-indigo-200 hover:shadow-md transition-all active:scale-95 group"
        >
          <div class="p-4 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-inner">
            <i class="ph-bold ph-users text-3xl"></i>
          </div>
          <div>
            <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">활동 회원</p>
            <p class="text-2xl font-black text-gray-900">{{ dashboardSummary.activeMemberCount }}명</p>
          </div>
        </div>

        <!-- Selected Week Workout Card -->
        <div 
          @click="goToWorkoutRecords"
          class="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4 cursor-pointer hover:border-emerald-200 hover:shadow-md transition-all active:scale-95 group"
        >
          <div class="p-4 rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-all shadow-inner">
            <i class="ph-bold ph-play-circle text-3xl"></i>
          </div>
          <div>
            <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">{{ selectedWeekLabel }} 인증</p>
            <p class="text-2xl font-black text-gray-900">{{ selectedWeekWorkoutCount }}회</p>
          </div>
        </div>

        <!-- Total Rewards Card -->
        <div
          @click="currentView = 'Rewards'"
          class="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4 cursor-pointer hover:border-amber-200 hover:shadow-md transition-all active:scale-95 group"
        >
          <div class="p-4 rounded-xl bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white transition-all shadow-inner">
            <i class="ph-bold ph-gift text-3xl"></i>
          </div>
          <div>
            <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">누적 리워드</p>
            <p class="text-2xl font-black text-gray-900">{{ (dashboardSummary.totalPrizeAmount || 0).toLocaleString() }}원</p>
          </div>
        </div>
      </div>

      <!-- Rankings Section -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Selected Week Ranking -->
        <div class="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm flex flex-col">
          <div class="flex items-center justify-between mb-6">
            <h3 class="text-lg font-black text-gray-800 flex items-center gap-2">
              <i class="ph-bold ph-medal text-amber-500"></i>
              {{ selectedWeekLabel }} 랭킹
            </h3>
          </div>
          
          <div class="space-y-3">
            <div v-if="weeklyRanking.length === 0" class="py-12 text-center text-gray-400 font-bold">
              해당 주차 인증 데이터가 없습니다.
            </div>
            <div v-for="item in visibleWeeklyRanking" :key="item.memberId" class="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100 group hover:border-indigo-200 transition-all gap-2">
              <div class="flex items-center gap-3 min-w-0 flex-wrap">
                <div class="w-8 h-8 flex-shrink-0 flex items-center justify-center rounded-full font-black text-sm shadow-sm" :class="getRankClass(item.rank - 1)">
                  {{ item.rank }}
                </div>
                <span class="font-bold text-gray-900">{{ item.name }}</span>
                <span v-if="item.superPass" class="inline-block px-2 leading-[18px] rounded-lg bg-violet-100 text-violet-600 text-[10px] font-black border border-violet-200 uppercase tracking-tight whitespace-nowrap">
                  <i class="ph-fill ph-sparkle align-middle mr-0.5"></i><span class="align-middle">슈퍼패스</span>
                </span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-lg font-black text-indigo-600">{{ item.count }}</span>
                <span class="text-xs font-bold text-gray-400 uppercase">회</span>
              </div>
            </div>
          </div>
          
          <button v-if="weeklyRanking.length > 3 && !isCapturing" @click="showAllWeeklyRanking = !showAllWeeklyRanking" class="mt-4 w-full py-2.5 bg-gray-50 hover:bg-gray-100 text-gray-500 font-bold rounded-xl transition-colors border border-gray-200 text-sm flex items-center justify-center gap-2">
            <span>{{ showAllWeeklyRanking ? '전체 랭킹 접기' : '전체 랭킹 더보기' }}</span>
            <i class="ph-bold" :class="showAllWeeklyRanking ? 'ph-caret-up' : 'ph-caret-down'"></i>
          </button>
        </div>

        <!-- Selected Quarter Ranking -->
        <div class="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm flex flex-col">
          <div class="flex items-center justify-between mb-6">
            <h3 class="text-lg font-black text-gray-800 flex items-center gap-2">
              <i class="ph-bold ph-trophy text-indigo-500"></i>
              {{ selectedQuarterLabel }} 누적 랭킹
            </h3>
          </div>

          <div class="space-y-3">
            <div v-if="quarterlyRanking.length === 0" class="py-12 text-center text-gray-400 font-bold">
              해당 분기 누적 데이터가 없습니다.
            </div>
            <div v-for="item in visibleQuarterlyRanking" :key="item.memberId" class="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100 group hover:border-indigo-200 transition-all gap-2">
              <div class="flex items-center gap-3 min-w-0 flex-wrap">
                <div class="w-8 h-8 flex-shrink-0 flex items-center justify-center rounded-full font-black text-sm shadow-sm" :class="getRankClass(item.rank - 1)">
                  {{ item.rank }}
                </div>
                <span class="font-bold text-gray-900">{{ item.name }}</span>
                <span v-for="mth in item.superPassMonths" :key="mth" class="inline-block px-2 leading-[18px] rounded-lg bg-violet-100 text-violet-600 text-[10px] font-black border border-violet-200 tracking-tight whitespace-nowrap">
                  <i class="ph-fill ph-sparkle align-middle mr-0.5"></i><span class="align-middle">{{ mth }}월</span>
                </span>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="text-lg font-black text-indigo-600">{{ item.count }}</span>
                <span class="text-xs font-bold text-gray-400 uppercase whitespace-nowrap">회 누적</span>
              </div>
            </div>
          </div>
          
          <button v-if="quarterlyRanking.length > 3 && !isCapturing" @click="showAllQuarterlyRanking = !showAllQuarterlyRanking" class="mt-4 w-full py-2.5 bg-gray-50 hover:bg-gray-100 text-gray-500 font-bold rounded-xl transition-colors border border-gray-200 text-sm flex items-center justify-center gap-2">
            <span>{{ showAllQuarterlyRanking ? '전체 랭킹 접기' : '전체 랭킹 더보기' }}</span>
            <i class="ph-bold" :class="showAllQuarterlyRanking ? 'ph-caret-up' : 'ph-caret-down'"></i>
          </button>
        </div>
      </div>
      <!-- Charts Section -->
      <div class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        <!-- Cumulative Quarterly Performance -->
        <div class="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm min-h-[450px] flex flex-col xl:col-span-2">
          <div class="flex items-center justify-between gap-2 mb-6">
            <h3 class="text-lg font-black text-gray-800 flex items-center gap-2 break-keep">
              <i class="ph-bold ph-chart-line-up text-indigo-500"></i>
              {{ selectedQuarterLabel }} 멤버별 누적 성적
            </h3>
            <button
              v-if="hasPerfData"
              @click="toggleAllSeries"
              class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-100 bg-white text-indigo-600 text-xs font-black hover:bg-indigo-50 transition-all active:scale-95 shadow-sm"
            >
              <i class="ph-bold" :class="seriesAllVisible ? 'ph-eye-slash' : 'ph-eye'"></i>
              {{ seriesAllVisible ? '전체 해제' : '전체 선택' }}
            </button>
          </div>
          
          <div class="flex-1 relative min-h-[350px]">
            <canvas ref="perfChartCanvas"></canvas>
            
            <!-- Empty State for Chart -->
            <div v-if="!hasPerfData" class="absolute inset-0 flex flex-col items-center justify-center text-center bg-white/80 backdrop-blur-[1px]">
              <div class="bg-gray-50 p-4 rounded-full mb-4">
                <i class="ph-bold ph-chart-line-up text-gray-300 text-4xl"></i>
              </div>
              <p class="text-gray-400 font-bold">선택한 기간의 활동 데이터가 없습니다.</p>
            </div>
          </div>
        </div>

        <!-- Workout Type Distribution -->
        <div class="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm min-h-[450px] flex flex-col">
          <h3 class="text-lg font-black text-gray-800 mb-6 flex items-center gap-2">
            <i class="ph-bold ph-chart-pie text-indigo-500"></i>
            {{ selectedQuarterLabel }} 운동 종류
          </h3>
          
          <div class="flex-1 relative min-h-[300px]">
            <canvas ref="typeChartCanvas"></canvas>
          </div>
        </div>

        <!-- Day of Week Distribution -->
        <div class="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm min-h-[450px] flex flex-col xl:col-span-3">
          <h3 class="text-lg font-black text-gray-800 mb-6 flex items-center gap-2 break-keep">
            <i class="ph-bold ph-calendar-check text-indigo-500"></i>
            {{ selectedQuarterLabel }} 요일별 운동 집중도
          </h3>
          
          <div class="flex-1 relative min-h-[350px]">
            <canvas ref="dayChartCanvas"></canvas>
          </div>
        </div>
      </div>

    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, watch, nextTick } from 'vue';
import YearRecap from '../components/YearRecap.vue';
import { useStore } from '../composables/useStore';
import { recapSeasonYear } from '../composables/recap';
import { isRestWeek, todayIso } from '../composables/weekUtils';
import { useScreenshot } from '../composables/useScreenshot';

const { dashboardSummary, currentView, weeks, workoutRecords, members, activeMembers, membersOfWeek, hasJoinedBy, workoutLogs, selectedWeekId } = useStore();
const isRefreshing = ref(false);
const { captureElement, isCapturing } = useScreenshot();
const recapYear = recapSeasonYear(todayIso());

const showAllWeeklyRanking = ref(false);
const showAllQuarterlyRanking = ref(false);
const seriesAllVisible = ref(true);

const perfChartCanvas = ref(null);
const dayChartCanvas = ref(null);
const typeChartCanvas = ref(null);
let perfChartInstance = null;
let dayChartInstance = null;
let typeChartInstance = null;

const validWeeks = computed(() => {
  return [...weeks.value]
    .sort((a, b) => new Date(b.start_date) - new Date(a.start_date));
});

const currentWeekData = computed(() => {
  if (!selectedWeekId.value) return null;
  return weeks.value.find(w => w.id === selectedWeekId.value) || null;
});

const selectedWeekLabel = computed(() => {
  const w = currentWeekData.value;
  if (!w) return '미지정';
  return isRestWeek(w) ? `${w.month}월 휴식주간` : `${w.month}-${w.week_number}주차`;
});

const selectedQuarterLabel = computed(() => {
  const w = currentWeekData.value;
  if (!w) return '-';
  const quarter = Math.ceil(Number(w.month) / 3);
  return `${w.year} Q${quarter} 분기`;
});

const prevWeek = () => {
  const idx = validWeeks.value.findIndex(w => w.id === selectedWeekId.value);
  if (idx < validWeeks.value.length - 1) {
    selectedWeekId.value = validWeeks.value[idx + 1].id;
  }
};

const nextWeek = () => {
  const idx = validWeeks.value.findIndex(w => w.id === selectedWeekId.value);
  if (idx > 0) {
    selectedWeekId.value = validWeeks.value[idx - 1].id;
  }
};

const selectedWeekWorkoutCount = computed(() => {
  const w = currentWeekData.value;
  if (!w) return 0;
  return workoutRecords.value
    .filter(r => String(r.year) === String(w.year) && String(r.month) === String(w.month) && String(r.week_number) === String(w.week_number))
    .reduce((sum, r) => sum + (Number(r.count) || 0), 0);
});

// Tied counts share the same rank (competition ranking)
const calculateAllRanks = (list) => {
  if (list.length === 0) return [];
  const sorted = [...list].sort((a, b) => b.count - a.count);
  const ranked = [];
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].count < sorted[i-1].count) {
      currentRank = i + 1;
    }
    ranked.push({ ...sorted[i], rank: currentRank });
  }
  return ranked;
};

const weeklyRanking = computed(() => {
  const w = currentWeekData.value;
  if (!w) return [];

  // Weekly ranking lists every active member, including those with 0 workouts
  const rawCounts = membersOfWeek(w).map(m => {
    const record = workoutRecords.value.find(r =>
      r.member_id === m.id &&
      String(r.year) === String(w.year) &&
      String(r.month) === String(w.month) &&
      String(r.week_number) === String(w.week_number)
    );
    return {
      memberId: m.id,
      name: m.name,
      count: record ? Number(record.count) : 0,
      superPass: record ? (record.super_pass === true || String(record.super_pass).toUpperCase() === 'TRUE') : false
    };
  });

  return calculateAllRanks(rawCounts);
});

const visibleWeeklyRanking = computed(() => {
  if (showAllWeeklyRanking.value || isCapturing.value) {
    return weeklyRanking.value;
  }
  return weeklyRanking.value.filter(item => item.rank <= 3);
});

// Non-rest weeks of the selected week's quarter, cumulative up to the selected week (same population as quarterlyRanking)
const quarterWeekRanges = computed(() => {
  const wRef = currentWeekData.value;
  if (!wRef) return [];
  const currentQuarter = Math.ceil(Number(wRef.month) / 3);
  return weeks.value
    .filter(w => {
      const q = Math.ceil(Number(w.month) / 3);
      return Number(w.year) === Number(wRef.year) && q === currentQuarter && !isRestWeek(w) && w.start_date <= wRef.end_date;
    })
    .map(w => ({ start: w.start_date, end: w.end_date }));
});

const isInSelectedQuarter = (dateStr) => quarterWeekRanges.value.some(r => dateStr >= r.start && dateStr <= r.end);

const quarterlyRanking = computed(() => {
  const wRef = currentWeekData.value;
  if (!wRef) return [];
  
  const currentQuarter = Math.ceil(Number(wRef.month) / 3);
  const quarterWeeks = weeks.value.filter(w => {
    const q = Math.ceil(Number(w.month) / 3);
    return Number(w.year) === Number(wRef.year) && q === currentQuarter && !isRestWeek(w) && w.start_date <= wRef.end_date;
  });

  if (quarterWeeks.length === 0) return [];

  const rawCounts = members.value.map(m => {
    let totalCount = 0;
    const superPassMonths = new Set();
    quarterWeeks.forEach(w => {
      const record = workoutRecords.value.find(r =>
        r.member_id === m.id &&
        String(r.year) === String(w.year) &&
        String(r.month) === String(w.month) &&
        String(r.week_number) === String(w.week_number)
      );
      if (record) {
        totalCount += (Number(record.count) || 0);
        const sp = record.super_pass === true || String(record.super_pass).toUpperCase() === 'TRUE';
        if (sp) superPassMonths.add(Number(w.month));
      }
    });
    return {
      memberId: m.id,
      name: m.name,
      count: totalCount,
      superPassMonths: [...superPassMonths].sort((a, b) => a - b)
    };
  }).filter(i => i.count > 0);

  return calculateAllRanks(rawCounts);
});

const visibleQuarterlyRanking = computed(() => {
  if (showAllQuarterlyRanking.value || isCapturing.value) {
    return quarterlyRanking.value;
  }
  return quarterlyRanking.value.filter(item => item.rank <= 3);
});

const getRankClass = (index) => {
  if (index === 0) return 'bg-amber-100 text-amber-600 border-amber-200';
  if (index === 1) return 'bg-slate-100 text-slate-500 border-slate-200';
  if (index === 2) return 'bg-orange-50 text-orange-600 border-orange-100';
  return 'bg-gray-100 text-gray-500 border border-gray-200';
};

const hasPerfData = computed(() => {
  return currentWeekData.value !== null;
});

const fullReload = () => {
  window.location.reload();
};

const goToWorkoutRecords = () => {
  currentView.value = 'WorkoutRecords';
};

const takeScreenshot = () => captureElement(
  [{ id: 'gnb-capture', bg: '#ffffff' }, { id: 'dashboard-page' }],
  `jsog_dashboard_${selectedWeekLabel.value.replace(/ /g, '_')}.png`
);

const colors = [
  '#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', 
  '#8b5cf6', '#ef4444', '#06b6d4', '#f97316', '#a855f7',
  '#1e1b4b', '#be123c', '#ca8a04', '#15803d', '#1d4ed8',
  '#6d28d9', '#b91c1c', '#0e7490', '#c2410c', '#7e22ce'
];

const initPerfChart = () => {
  if (!perfChartCanvas.value || !hasPerfData.value) return;

  const wRef = currentWeekData.value;
  const currentQuarter = Math.ceil(Number(wRef.month) / 3);

  const quarterWeeks = weeks.value
    .filter(w => {
      const q = Math.ceil(Number(w.month) / 3);
      return Number(w.year) === Number(wRef.year) && q === currentQuarter && !isRestWeek(w) && w.start_date <= wRef.end_date;
    })
    .sort((a, b) => new Date(a.start_date) - new Date(b.start_date));

  if (quarterWeeks.length === 0) return;

  const labels = quarterWeeks.map(w => `${w.month}-${w.week_number}주차`);
  
  const membersWithCumulative = membersOfWeek(wRef).map(m => {
    let runningTotal = 0;
    const weeklyDataList = [];
    const cumulativeData = quarterWeeks.map(w => {
      if (!hasJoinedBy(m, w.end_date)) {
        weeklyDataList.push(null);
        return runningTotal === 0 ? null : runningTotal;
      }
      const record = workoutRecords.value.find(r => 
        r.member_id === m.id && 
        String(r.year) === String(w.year) && 
        String(r.month) === String(w.month) && 
        String(r.week_number) === String(w.week_number)
      );
      const weeklyCount = (record ? Number(record.count) : 0);
      weeklyDataList.push(weeklyCount);
      runningTotal += weeklyCount;
      return runningTotal;
    });
    return { member: m, cumulativeData, weeklyDataList, finalTotal: runningTotal };
  }).filter(item => item.finalTotal > 0);

  membersWithCumulative.sort((a, b) => b.finalTotal - a.finalTotal);

  const datasets = membersWithCumulative.map((item, i) => {
    const color = colors[i % colors.length];
    return {
      label: item.member.name,
      data: item.cumulativeData,
      weeklyData: item.weeklyDataList,
      borderColor: color,
      backgroundColor: color,
      borderWidth: 5,
      tension: 0,
      pointRadius: 4,
      pointHoverRadius: 8,
    };
  });

  if (perfChartInstance) perfChartInstance.destroy();
  seriesAllVisible.value = true; // datasets are created in the highlighted state
  perfChartInstance = new Chart(perfChartCanvas.value, {
    type: 'line',
    data: { labels: labels, datasets: datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 10, padding: 15, font: { weight: 'bold', size: 10 }, usePointStyle: true, pointStyle: 'circle' },
          onClick: (e, legendItem, legend) => {
            const index = legendItem.datasetIndex;
            const ci = legend.chart;
            const dataset = ci.data.datasets[index];
            const baseColor = colors[index % colors.length];
            if (dataset.borderWidth === 5) {
              dataset.borderWidth = 1.5;
              dataset.borderColor = baseColor + '26';
              dataset.backgroundColor = baseColor + '26';
              dataset.pointRadius = 0;
            } else {
              dataset.borderWidth = 5;
              dataset.borderColor = baseColor;
              dataset.backgroundColor = baseColor;
              dataset.pointRadius = 4;
            }
            ci.update();
            // Keep the select-all button label in sync with manual legend toggles
            seriesAllVisible.value = ci.data.datasets.every(d => d.borderWidth === 5);
          }
        },
        tooltip: {
          filter: (tooltipItem) => tooltipItem.dataset.borderWidth === 5,
          backgroundColor: '#1e1b4b', padding: 12, titleFont: { size: 14, weight: 'bold' }, bodyFont: { size: 13 },
          callbacks: { label: (context) => `${context.dataset.label}: 누적 ${context.raw}회 (+${context.dataset.weeklyData[context.dataIndex]}회)` }
        }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { weight: 'bold' }, color: '#94a3b8' }, title: { display: true, text: '누적 인증 횟수', font: { weight: 'bold' } } },
        x: { grid: { display: false }, ticks: { font: { weight: 'bold' }, color: '#64748b' } }
      }
    }
  });
};

const toggleAllSeries = () => {
  if (!perfChartInstance) return;
  const show = !seriesAllVisible.value;
  perfChartInstance.data.datasets.forEach((dataset, index) => {
    const baseColor = colors[index % colors.length];
    if (show) {
      dataset.borderWidth = 5;
      dataset.borderColor = baseColor;
      dataset.backgroundColor = baseColor;
      dataset.pointRadius = 4;
    } else {
      dataset.borderWidth = 1.5;
      dataset.borderColor = baseColor + '26';
      dataset.backgroundColor = baseColor + '26';
      dataset.pointRadius = 0;
    }
  });
  perfChartInstance.update();
  seriesAllVisible.value = show;
};

const initDayChart = () => {
  if (!dayChartCanvas.value || workoutLogs.value.length === 0 || !currentWeekData.value) return;

  const dayCounts = [0, 0, 0, 0, 0, 0, 0];
  workoutLogs.value.forEach(log => {
    const date = new Date(log.workout_date.replace(' ', 'T'));
    const dateStr = log.workout_date.split(' ')[0];
    if (!isNaN(date.getTime()) && isInSelectedQuarter(dateStr)) {
      dayCounts[date.getDay()]++;
    }
  });

  const labels = ['월', '화', '수', '목', '금', '토', '일'];
  const data = [dayCounts[1], dayCounts[2], dayCounts[3], dayCounts[4], dayCounts[5], dayCounts[6], dayCounts[0]];

  if (dayChartInstance) dayChartInstance.destroy();
  dayChartInstance = new Chart(dayChartCanvas.value, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: '인증 횟수',
        data: data,
        backgroundColor: 'rgba(99, 102, 241, 0.2)',
        borderColor: 'rgb(99, 102, 241)',
        borderWidth: 2,
        borderRadius: 12,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1e1b4b', padding: 12, titleFont: { size: 14, weight: 'bold' }, bodyFont: { size: 13 },
          callbacks: { label: (context) => `인증 ${context.raw}회` }
        }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { weight: 'bold' }, color: '#94a3b8' } },
        x: { grid: { display: false }, ticks: { font: { weight: 'bold' }, color: '#64748b' } }
      }
    }
  });
};

const initTypeChart = () => {
  if (!typeChartCanvas.value || workoutLogs.value.length === 0 || !currentWeekData.value) return;

  const typeMap = {};
  workoutLogs.value.forEach(log => {
    const dateStr = log.workout_date.split(' ')[0];
    if (isInSelectedQuarter(dateStr)) {
      const type = log.workout_type || '기타';
      typeMap[type] = (typeMap[type] || 0) + 1;
    }
  });

  const sortedTypes = Object.entries(typeMap).sort((a, b) => b[1] - a[1]).slice(0, 7);
  const labels = sortedTypes.map(t => t[0]);
  const data = sortedTypes.map(t => t[1]);

  if (typeChartInstance) typeChartInstance.destroy();
  typeChartInstance = new Chart(typeChartCanvas.value, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{ data: data, backgroundColor: colors, borderWidth: 0, hoverOffset: 10 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '70%',
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 8, padding: 12, font: { weight: 'bold', size: 10 }, usePointStyle: true } },
        tooltip: {
          backgroundColor: '#1e1b4b', padding: 12, titleFont: { size: 14, weight: 'bold' }, bodyFont: { size: 13 },
          callbacks: { label: (context) => ` ${context.label}: ${context.raw}회` }
        }
      }
    }
  });
};

const initCharts = () => {
  initPerfChart();
  initDayChart();
  initTypeChart();
};

onMounted(() => {
  // Week selection is shared with the workout tab across remounts — only default to today's week when unset
  const alreadySelected = selectedWeekId.value && weeks.value.some(w => w.id === selectedWeekId.value);

  if (!alreadySelected) {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const currentWeek = weeks.value.find(w => {
      if (!w.start_date || !w.end_date) return false;
      const start = String(w.start_date).split(' ')[0].split('T')[0];
      const end = String(w.end_date).split(' ')[0].split('T')[0];
      return todayStr >= start && todayStr <= end;
    });

    if (currentWeek) {
      selectedWeekId.value = currentWeek.id;
    } else if (validWeeks.value.length > 0) {
      selectedWeekId.value = validWeeks.value[0].id;
    }
  }

  nextTick(() => {
    initCharts();
  });
});

watch([selectedWeekId, workoutRecords, activeMembers, workoutLogs], () => {
  initCharts();
}, { deep: true });

// Initial data arrives after mount, so default the week once weeks load
watch(weeks, (newWeeks) => {
  if (newWeeks.length > 0 && !selectedWeekId.value) {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    
    const currentWeek = newWeeks.find(w => {
      if (!w.start_date || !w.end_date) return false;
      const start = String(w.start_date).split(' ')[0].split('T')[0];
      const end = String(w.end_date).split(' ')[0].split('T')[0];
      return todayStr >= start && todayStr <= end;
    });

    if (currentWeek) {
      selectedWeekId.value = currentWeek.id;
    } else {
      selectedWeekId.value = validWeeks.value[0]?.id;
    }
  }
}, { immediate: true });
</script>