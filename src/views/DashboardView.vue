<template>
  <div id="dashboard-page" class="page">
    <PageHeader title="대시보드">
      <div v-if="validWeeks.length > 0" class="stepper glass-capsule">
        <button type="button" @click="prevWeek" class="tbtn" title="이전 주차" aria-label="이전 주차" :disabled="isRefreshing"><i class="ph-bold ph-caret-left" aria-hidden="true"></i></button>
        <AppSelect v-model="selectedWeekId" :options="weekOptions" aria-label="주차" class="min-w-[8.5rem]" />
        <button type="button" @click="nextWeek" class="tbtn" title="다음 주차" aria-label="다음 주차" :disabled="isRefreshing"><i class="ph-bold ph-caret-right" aria-hidden="true"></i></button>
      </div>
      <div class="tools glass-capsule">
        <button type="button" @click="takeScreenshot" :disabled="isRefreshing" class="tbtn" title="이미지 복사" aria-label="이미지 복사"><i class="ph" :class="isCapturing ? 'ph-circle-notch animate-spin' : 'ph-camera'" aria-hidden="true"></i></button>
        <button type="button" @click="fullReload" class="tbtn" title="새로고침" aria-label="새로고침"><i class="ph ph-arrows-clockwise" :class="{ 'animate-spin': isRefreshing }" aria-hidden="true"></i></button>
      </div>
    </PageHeader>

    <div class="space-y-4">
      <!-- 연말연초에만. 이미지 복사에는 넣지 않는다 -->
      <YearRecap v-if="recapYear" :year="recapYear" class="no-capture" />

      <!-- Summary Stats -->
      <div class="grid grid-cols-1 md:grid-cols-3 group-box list stats">
        <div v-for="s in stats" :key="s.label" @click="currentView = s.view" class="row-tap p-5 flex items-center gap-4">
          <span class="app-icon" :class="s.color" aria-hidden="true"><i class="ph-fill" :class="s.icon"></i></span>
          <div class="min-w-0">
            <p class="note">{{ s.label }}</p>
            <p class="stat-value">{{ s.value }}</p>
          </div>
        </div>
      </div>

      <!-- Rankings Section -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="group-box pad flex flex-col">
          <h2 class="box-title flex items-center gap-2 mb-2"><i class="ph-fill ph-medal text-xl leading-none text-amber-500" aria-hidden="true"></i>{{ selectedWeekLabel }} 랭킹</h2>
          <p v-if="weeklyRanking.length === 0" class="py-12 text-center note">해당 주차 인증 데이터가 없습니다.</p>
          <ol class="list list-plain">
            <li v-for="item in visibleWeeklyRanking" :key="item.memberId" class="py-2.5 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0 flex-wrap">
                <span class="w-7 h-7 shrink-0 flex items-center justify-center rounded-full font-bold text-[13px]" :class="getRankClass(item.rank - 1)">{{ item.rank }}</span>
                <span class="font-medium text-[15px]">{{ item.name }}</span>
                <span v-if="item.superPass" class="badge badge-violet"><i class="ph-fill ph-sparkle" aria-hidden="true"></i>슈퍼패스</span>
              </div>
              <span class="shrink-0 note whitespace-nowrap"><b class="text-[17px] text-gray-900">{{ item.count }}</b>회</span>
            </li>
          </ol>
          <button v-if="weeklyRanking.length > 3 && !isCapturing" type="button" @click="showAllWeeklyRanking = !showAllWeeklyRanking" class="btn mt-2 -mb-2 self-center text-[color:var(--accent)]">
            {{ showAllWeeklyRanking ? '전체 랭킹 접기' : '전체 랭킹 더보기' }}<i class="ph-bold !text-xs" :class="showAllWeeklyRanking ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i>
          </button>
        </div>
        <div class="group-box pad flex flex-col">
          <h2 class="box-title flex items-center gap-2 mb-2"><i class="ph-fill ph-trophy text-xl leading-none text-indigo-500" aria-hidden="true"></i>{{ selectedQuarterLabel }} 누적 랭킹</h2>
          <p v-if="quarterlyRanking.length === 0" class="py-12 text-center note">해당 분기 누적 데이터가 없습니다.</p>
          <ol class="list list-plain">
            <li v-for="item in visibleQuarterlyRanking" :key="item.memberId" class="py-2.5 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0 flex-wrap">
                <span class="w-7 h-7 shrink-0 flex items-center justify-center rounded-full font-bold text-[13px]" :class="getRankClass(item.rank - 1)">{{ item.rank }}</span>
                <span class="font-medium text-[15px]">{{ item.name }}</span>
                <span v-for="mth in item.superPassMonths" :key="mth" class="badge badge-violet"><i class="ph-fill ph-sparkle" aria-hidden="true"></i>{{ mth }}월</span>
              </div>
              <span class="shrink-0 note whitespace-nowrap"><b class="text-[17px] text-gray-900">{{ item.count }}</b>회 누적</span>
            </li>
          </ol>
          <button v-if="quarterlyRanking.length > 3 && !isCapturing" type="button" @click="showAllQuarterlyRanking = !showAllQuarterlyRanking" class="btn mt-2 -mb-2 self-center text-[color:var(--accent)]">
            {{ showAllQuarterlyRanking ? '전체 랭킹 접기' : '전체 랭킹 더보기' }}<i class="ph-bold !text-xs" :class="showAllQuarterlyRanking ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <!-- Charts Section -->
      <div class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        <!-- Cumulative Quarterly Performance -->
        <div class="group-box pad min-h-[450px] flex flex-col lg:col-span-2">
          <div class="flex items-center justify-between gap-2 mb-4">
            <h2 class="box-title break-keep">{{ selectedQuarterLabel }} 멤버별 누적 성적</h2>
            <button v-if="hasPerfData" type="button" @click="toggleAllSeries" class="btn btn-gray no-capture">
              <i class="ph" :class="seriesAllVisible ? 'ph-eye-slash' : 'ph-eye'" aria-hidden="true"></i>{{ seriesAllVisible ? '전체 해제' : '전체 선택' }}
            </button>
          </div>
          <div class="flex-1 relative min-h-[350px]">
            <canvas ref="perfChartCanvas"></canvas>
            <!-- Empty State for Chart -->
            <div v-if="!hasPerfData" class="absolute inset-0 empty bg-white"><i class="ph ph-chart-line-up" aria-hidden="true"></i>선택한 기간의 활동 데이터가 없습니다.</div>
          </div>
        </div>

        <!-- Workout Type Distribution -->
        <div class="group-box pad min-h-[400px] flex flex-col lg:col-span-2 xl:col-span-1">
          <h2 class="box-title mb-4">{{ selectedQuarterLabel }} 운동 종류</h2>
          <div class="flex-1 relative min-h-[300px]"><canvas ref="typeChartCanvas"></canvas></div>
        </div>

        <!-- Day of Week Distribution -->
        <div class="group-box pad min-h-[400px] flex flex-col lg:col-span-2 xl:col-span-3">
          <h2 class="box-title mb-4 break-keep">{{ selectedQuarterLabel }} 요일별 운동 집중도</h2>
          <div class="flex-1 relative min-h-[320px]"><canvas ref="dayChartCanvas"></canvas></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, watch, nextTick } from 'vue';
import YearRecap from '../components/YearRecap.vue';
import AppSelect from '../components/ui/AppSelect.vue';
import PageHeader from '../components/ui/PageHeader.vue';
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

const weekOptions = computed(() => validWeeks.value.map(w => ({ value: w.id, label: `${w.year}년 ${w.month}월 ${isRestWeek(w) ? '휴식주간' : `${w.week_number}주차`}` })));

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
  if (index === 0) return 'bg-amber-100 text-amber-700';
  if (index === 1) return 'bg-gray-100 text-gray-600';
  if (index === 2) return 'bg-orange-100 text-orange-700';
  return 'bg-gray-50 text-gray-500';
};

const hasPerfData = computed(() => {
  return currentWeekData.value !== null;
});

const fullReload = () => {
  window.location.reload();
};

const stats = computed(() => [
  { label: '활동 회원', value: `${dashboardSummary.activeMemberCount}명`, view: 'Members', icon: 'ph-users', color: 'app-icon-blue' },
  { label: `${selectedWeekLabel.value} 인증`, value: `${selectedWeekWorkoutCount.value}회`, view: 'WorkoutRecords', icon: 'ph-seal-check', color: 'app-icon-green' },
  { label: '누적 리워드', value: `${(dashboardSummary.totalPrizeAmount || 0).toLocaleString()}원`, view: 'Rewards', icon: 'ph-gift', color: 'app-icon-orange' },
]);

const takeScreenshot = () => captureElement(
  [{ id: 'gnb-capture' }, { id: 'dashboard-page' }],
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
      borderWidth: 3,
      tension: 0,
      pointRadius: 3,
      pointHoverRadius: 6,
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
          labels: { boxWidth: 10, padding: 15, font: { weight: 500, size: 12 }, usePointStyle: true, pointStyle: 'circle' },
          onClick: (e, legendItem, legend) => {
            const index = legendItem.datasetIndex;
            const ci = legend.chart;
            const dataset = ci.data.datasets[index];
            const baseColor = colors[index % colors.length];
            if (dataset.borderWidth === 3) {
              dataset.borderWidth = 1.5;
              dataset.borderColor = baseColor + '26';
              dataset.backgroundColor = baseColor + '26';
              dataset.pointRadius = 0;
            } else {
              dataset.borderWidth = 3;
              dataset.borderColor = baseColor;
              dataset.backgroundColor = baseColor;
              dataset.pointRadius = 3;
            }
            ci.update();
            // Keep the select-all button label in sync with manual legend toggles
            seriesAllVisible.value = ci.data.datasets.every(d => d.borderWidth === 3);
          }
        },
        tooltip: {
          filter: (tooltipItem) => tooltipItem.dataset.borderWidth === 3,
          backgroundColor: 'rgba(44, 44, 46, 0.95)', padding: 12, titleFont: { size: 14, weight: 500 }, bodyFont: { size: 13 },
          callbacks: { label: (context) => `${context.dataset.label}: 누적 ${context.raw}회 (+${context.dataset.weeklyData[context.dataIndex]}회)` }
        }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: 'rgba(60, 60, 67, 0.12)' }, ticks: { font: { weight: 500 }, color: '#6c6c70' }, title: { display: true, text: '누적 인증 횟수', font: { weight: 500 } } },
        x: { grid: { display: false }, ticks: { font: { weight: 500 }, color: '#6c6c70' } }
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
      dataset.borderWidth = 3;
      dataset.borderColor = baseColor;
      dataset.backgroundColor = baseColor;
      dataset.pointRadius = 3;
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
        backgroundColor: '#6366f1',
        borderRadius: 8,
        maxBarThickness: 72,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(44, 44, 46, 0.95)', padding: 12, titleFont: { size: 14, weight: 500 }, bodyFont: { size: 13 },
          callbacks: { label: (context) => `인증 ${context.raw}회` }
        }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: 'rgba(60, 60, 67, 0.12)' }, ticks: { font: { weight: 500 }, color: '#6c6c70' } },
        x: { grid: { display: false }, ticks: { font: { weight: 500 }, color: '#6c6c70' } }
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
        legend: { position: 'bottom', labels: { boxWidth: 8, padding: 12, font: { weight: 500, size: 12 }, usePointStyle: true } },
        tooltip: {
          backgroundColor: 'rgba(44, 44, 46, 0.95)', padding: 12, titleFont: { size: 14, weight: 500 }, bodyFont: { size: 13 },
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

<style scoped>
/* 넓으면 칸 사이를 세로선으로 나눈다 */
@media (min-width: 768px) { .stats > * + *::before { inset: 16px auto 16px 0; border-top: 0; border-left: 0.5px solid var(--separator); } }
</style>