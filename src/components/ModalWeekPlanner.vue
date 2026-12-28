<template>
  <AppModal :open="isOpen" title="연간 주차 플래너" size="max-w-4xl" :esc-close="!isSaving" @close="close">
    <template #header>
      <div class="w-full flex flex-wrap items-center justify-between gap-2">
        <div class="stepper rounded-full bg-[color:var(--fill-3)]">
          <button type="button" @click="selectedYear > availableYears[0] ? selectedYear-- : null" class="tbtn" title="이전 연도" aria-label="이전 연도" :disabled="selectedYear <= availableYears[0]"><i class="ph-bold ph-caret-left" aria-hidden="true"></i></button>
          <AppSelect v-model="selectedYear" :options="availableYears.map((y) => ({ value: y, label: `${y}년` }))" aria-label="연도" />
          <button type="button" @click="selectedYear < availableYears[availableYears.length - 1] ? selectedYear++ : null" class="tbtn" title="다음 연도" aria-label="다음 연도" :disabled="selectedYear >= availableYears[availableYears.length - 1]"><i class="ph-bold ph-caret-right" aria-hidden="true"></i></button>
        </div>
        <SegmentedControl v-model="viewMode" :options="[['edit', '편집'], ['calendar', '달력 뷰']]" aria-label="보기" />
      </div>
      <div v-if="viewMode === 'edit'" class="cols hidden sm:grid w-full grid-cols-12 gap-4 text-center">
        <div class="col-span-4 text-left">기간 (월 ~ 일)</div>
        <div class="col-span-2">휴식 여부</div>
        <div class="col-span-2">기준 연도</div>
        <div class="col-span-2">지정 월</div>
        <div class="col-span-2">지정 주차</div>
      </div>
    </template>

    <!-- Body / Calendar (read-only) -->
    <div v-if="viewMode === 'calendar'" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      <div v-for="cal in calendarMonths" :key="cal.month" class="group-box p-4 tabular-nums">
        <h4 class="font-bold text-[15px] mb-2">{{ selectedYear }}년 {{ cal.month }}월</h4>
        <div class="flex items-center gap-1 mb-1 text-[11px] text-gray-500">
          <div class="grid grid-cols-7 flex-1"><span v-for="d in ['월','화','수','목','금','토','일']" :key="d" class="text-center">{{ d }}</span></div>
          <div class="w-[4.25rem] text-right">주차</div>
        </div>
        <div v-for="week in cal.weeks" :key="week.key" class="flex items-center gap-1 py-0.5">
          <div class="grid grid-cols-7 flex-1">
            <span v-for="day in week.days" :key="day.iso" class="justify-self-center w-6 h-6 flex items-center justify-center text-xs rounded-full" :class="day.iso === todayIso ? 'bg-indigo-600 text-white font-bold' : (day.inMonth ? '' : 'text-gray-300')">{{ day.date }}</span>
          </div>
          <div class="w-[4.25rem] flex justify-end">
            <span v-if="week.row?.is_rest_week" class="badge badge-gray !text-[11px] !px-1.5">휴식</span>
            <span v-else-if="week.row" class="badge !text-[11px] !px-1.5" :class="duplicateLabels.has(labelKey(week.row)) ? 'badge-red' : 'badge-accent'">{{ week.row.month }}-{{ week.row.week_number }}주차</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Body / Matrix -->
    <div v-else class="group-box list">
      <div v-for="row in plannerMatrix" :key="row.start_date" class="row flex flex-col sm:grid sm:grid-cols-12 sm:items-center gap-x-4 gap-y-2">
        <div class="sm:col-span-6 sm:grid sm:grid-cols-6 sm:gap-4 flex items-center justify-between">
          <span class="sm:col-span-4 font-medium">{{ formatDateShort(row.start_date) }} ~ {{ formatDateShort(row.end_date) }}</span>
          <label class="sm:col-span-2 min-h-[36px] flex items-center justify-center gap-2 cursor-pointer">
            <input v-model="row.is_rest_week" @change="handleRestWeekChange(row)" type="checkbox" /><span class="sm:sr-only">휴식</span>
          </label>
        </div>
        <div class="grid grid-cols-3 gap-2 sm:contents">
          <!-- Year/month stay editable on rest weeks: the dashboard still labels them by month, and straddling weeks need a manual call -->
          <label class="relative block sm:col-span-2"><span class="field-label sm:sr-only">연도</span><input v-model.number="row.year" type="number" class="field field-sm text-center" /></label>
          <label class="relative block sm:col-span-2"><span class="field-label sm:sr-only">지정 월</span><input v-model.number="row.month" type="number" min="1" max="12" class="field field-sm text-center" /><span class="absolute right-2.5 bottom-0 h-10 lg:h-8 flex items-center text-xs text-gray-400 pointer-events-none">월</span></label>
          <!-- Only the workout week number is withheld on a rest week -->
          <div v-if="row.is_rest_week" class="sm:col-span-2 self-end sm:self-auto h-10 lg:h-8 flex items-center justify-center gap-1.5 text-[13px] text-gray-500"><i class="ph ph-coffee text-base leading-none" aria-hidden="true"></i>휴식</div>
          <label v-else class="relative block sm:col-span-2"><span class="field-label sm:sr-only">지정 주차</span><input v-model.number="row.week_number" type="number" min="1" max="6" class="field field-sm text-center" :class="{ 'is-bad': duplicateLabels.has(labelKey(row)) }" /><span class="absolute right-2.5 bottom-0 h-10 lg:h-8 flex items-center text-xs text-gray-400 pointer-events-none">주차</span></label>
        </div>
        <p v-if="!row.is_rest_week && duplicateLabels.has(labelKey(row))" class="sm:col-span-12 text-[13px] text-red-700">{{ row.year }}년 {{ row.month }}월 {{ row.week_number }}주차가 다른 주와 중복됩니다.</p>
      </div>
    </div>

    <template #footer>
      <div class="flex-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <p v-if="hasBlockingIssue && viewMode === 'edit'" class="w-full sm:w-auto sm:mr-auto text-[13px] text-red-700">주차 번호가 중복되거나 비어 있어 저장할 수 없습니다.</p>
        <button type="button" @click="close" class="btn btn-gray flex-1 sm:flex-none sm:min-w-[7rem]">닫기</button>
        <button v-if="viewMode === 'edit'" type="button" @click="saveBatch" :disabled="isSaving || hasBlockingIssue" class="btn btn-primary flex-1 sm:flex-none sm:min-w-[9rem]">{{ isSaving ? '저장 중...' : '일괄 저장하기' }}</button>
      </div>
    </template>

    <template #overlay>
      <div v-if="isSaving" class="absolute inset-0 z-50 bg-white/60 flex flex-col items-center justify-center gap-3 cursor-wait"><i class="ph-bold ph-spinner animate-spin text-[color:var(--accent)] text-4xl leading-none" aria-hidden="true"></i><span class="font-bold">저장 중입니다...</span></div>
    </template>
  </AppModal>
</template>

<script setup>
import { ref, watch, computed } from 'vue';
import AppModal from './ui/AppModal.vue';
import AppSelect from './ui/AppSelect.vue';
import SegmentedControl from './ui/SegmentedControl.vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import { isRestWeek } from '../composables/weekUtils';

const props = defineProps({
  isOpen: Boolean
});

const emit = defineEmits(['close']);
const { weeks } = useStore();
const { alert } = useDialog();

const isSaving = ref(false);
const viewMode = ref('edit');



const currentYear = new Date().getFullYear();
const availableYears = [];
for (let y = 2024; y <= currentYear + 1; y++) {
  availableYears.push(y);
}
const selectedYear = ref(currentYear);

const plannerMatrix = ref([]);

const formatDateFull = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDateShort = (dateStr) => {
  const [, m, d] = dateStr.split('-');
  return `${m}.${d}`;
};

// (year, month, week_number) is the join key for workout_records — unique among workout weeks only; rest weeks hold no records
const labelKey = (row) => `${row.year}-${row.month}-${row.week_number}`;

const duplicateLabels = computed(() => {
  const seen = new Set();
  const duplicates = new Set();

  plannerMatrix.value.forEach(row => {
    if (row.is_rest_week) return;
    const key = labelKey(row);
    if (seen.has(key)) duplicates.add(key);
    else seen.add(key);
  });

  return duplicates;
});

const unnumberedRows = computed(() =>
  plannerMatrix.value.filter(row => !row.is_rest_week && !(Number(row.week_number) > 0))
);

const hasBlockingIssue = computed(() => duplicateLabels.value.size > 0 || unnumberedRows.value.length > 0);

const nextFreeWeekNumber = (rows, target) => {
  const taken = new Set(
    rows
      .filter(row => row !== target && !row.is_rest_week && Number(row.year) === Number(target.year) && Number(row.month) === Number(target.month))
      .map(row => Number(row.week_number))
  );

  let candidate = 1;
  while (taken.has(candidate)) candidate++;
  return candidate;
};

const generateMatrix = (year) => {
  const matrix = [];

  const jan1 = new Date(year, 0, 1);

  let dayOfWeek = jan1.getDay(); // 0 is Sunday, 1 is Monday
  let diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  const startDate = new Date(jan1);
  startDate.setDate(startDate.getDate() - diffToMonday);

  const nextYearJan1 = new Date(year + 1, 0, 1);

  let currentStart = new Date(startDate);

  while (currentStart < nextYearJan1) {
    const currentEnd = new Date(currentStart);
    currentEnd.setDate(currentEnd.getDate() + 6);

    const startStr = formatDateFull(currentStart);
    const endStr = formatDateFull(currentEnd);

    const existingRecord = weeks.value.find(w => {
      if (!w.start_date) return false;
      // Handle standardized date (YYYY-MM-DD) or datetime (YYYY-MM-DD HH:mm:ss)
      const dbStart = String(w.start_date).split(' ')[0].split('T')[0];
      return dbStart === startStr;
    });

    // The Thursday decides a week's default month; the admin overrides straddling weeks manually
    const thursday = new Date(currentStart);
    thursday.setDate(thursday.getDate() + 3);

    if (existingRecord) {
      matrix.push({
        id: existingRecord.id,
        start_date: startStr,
        end_date: endStr,
        year: Number(existingRecord.year),
        month: Number(existingRecord.month),
        week_number: Number(existingRecord.week_number) || 0,
        is_rest_week: isRestWeek(existingRecord),
        needsDefaultNumber: false
      });
    } else {
      matrix.push({
        start_date: startStr,
        end_date: endStr,
        year: thursday.getFullYear(),
        month: thursday.getMonth() + 1,
        week_number: 0,
        is_rest_week: false,
        // Numbered in a second pass, once the weeks already saved for that month are known
        needsDefaultNumber: true
      });
    }

    currentStart.setDate(currentStart.getDate() + 7);
  }

  matrix.forEach(row => {
    if (!row.needsDefaultNumber) return;
    row.week_number = nextFreeWeekNumber(matrix, row);
    row.needsDefaultNumber = false;
  });

  plannerMatrix.value = matrix;
};

const handleRestWeekChange = (row) => {
  // week_number is kept while a week is rest so unchecking restores the admin's choice;
  // a number is only invented when the row never had one (0, e.g. rows from the old schema)
  if (!row.is_rest_week && !(Number(row.week_number) > 0)) {
    row.week_number = nextFreeWeekNumber(plannerMatrix.value, row);
  }
};

watch(() => selectedYear.value, (newYear) => {
  if (props.isOpen) generateMatrix(newYear);
});

watch(() => props.isOpen, (isOpen) => {
  if (isOpen) {
    viewMode.value = 'edit';
    generateMatrix(selectedYear.value);
  }
});

const todayIso = formatDateFull(new Date());

// A straddling week appears in both month cards, labeled with its assigned (possibly overridden) month
const calendarMonths = computed(() => {
  const byMonday = new Map(plannerMatrix.value.map(r => [r.start_date, r]));
  const months = [];

  for (let m = 0; m < 12; m++) {
    const first = new Date(selectedYear.value, m, 1);
    const last = new Date(selectedYear.value, m + 1, 0);
    const start = new Date(first);
    const dow = first.getDay();
    start.setDate(first.getDate() - (dow === 0 ? 6 : dow - 1));

    const weekRows = [];
    for (let cur = new Date(start); cur <= last; cur.setDate(cur.getDate() + 7)) {
      const days = [];
      for (let k = 0; k < 7; k++) {
        const d = new Date(cur);
        d.setDate(cur.getDate() + k);
        days.push({ date: d.getDate(), inMonth: d.getMonth() === m, iso: formatDateFull(d) });
      }
      const key = formatDateFull(cur);
      weekRows.push({ key, days, row: byMonday.get(key) || null });
    }
    months.push({ month: m + 1, weeks: weekRows });
  }

  return months;
});

const close = () => {
  emit('close');
};

const saveBatch = async () => {
  if (duplicateLabels.value.size > 0) {
    await alert({
      title: '주차 번호 중복',
      message: `같은 연도·월에 동일한 주차 번호가 지정된 주가 있습니다: ${[...duplicateLabels.value].join(', ')}\n운동 기록이 어느 주차의 것인지 구분할 수 없으므로 먼저 수정해주세요.`,
      isDanger: true
    });
    return;
  }

  if (unnumberedRows.value.length > 0) {
    await alert({
      title: '주차 번호 누락',
      message: `주차 번호가 지정되지 않은 운동주간이 ${unnumberedRows.value.length}개 있습니다. (${unnumberedRows.value[0].start_date} 등)\n휴식주간으로 두거나 번호를 입력해주세요.`,
      isDanger: true
    });
    return;
  }

  isSaving.value = true;

  // A rest week keeps its week_number so the choice survives toggling; the server ignores it for lookups
  const payload = plannerMatrix.value.map(row => ({
    year: row.year,
    month: row.month,
    week_number: Number(row.week_number) > 0 ? Number(row.week_number) : 0,
    start_date: row.start_date,
    end_date: row.end_date,
    is_rest_week: !!row.is_rest_week
  }));

  google.script.run
    .withSuccessHandler((res) => {
      if (res && res.success) {
        google.script.run
          .withSuccessHandler(r => {
            isSaving.value = false;
            if (r.success) {
              weeks.value = r.data;
              // Rebuild from server truth so rejected/adjusted rows become visible; modal stays open
              generateMatrix(selectedYear.value);
            }
          })
          .withFailureHandler(err => {
            isSaving.value = false;
            console.error(err);
          })
          .apiGetAllWeeks();
      } else {
        isSaving.value = false;
        alert({ title: '오류', message: (res && res.message) || '저장 중 오류가 발생했습니다.', isDanger: true });
      }
    })
    .withFailureHandler((err) => {
      isSaving.value = false;
      console.error(err);
      alert({ title: '오류', message: '서버 오류가 발생했습니다.', isDanger: true });
    })
    .apiBatchSaveWeeks(payload);
};
</script>
