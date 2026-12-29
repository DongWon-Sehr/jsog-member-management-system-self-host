<template>
  <div id="workout-page" class="page">
    <PageHeader title="운동 기록" collapse-key="workout" :subtitle="currentWeekData ? `${currentWeekData.year} · ${formatMdDate(currentWeekData.start_date)} ~ ${formatMdDate(currentWeekData.end_date)}` : ''">
      <SearchField v-model="searchQuery" placeholder="멤버 이름 검색" />
      <AppSelect v-model="statusFilter" :options="STATUS_OPTIONS" aria-label="상태" class="pop-btn glass-capsule no-capture" />
      <div class="stepper glass-capsule">
        <button type="button" @click="navigateYear(-1)" class="tbtn" title="이전 연도" aria-label="이전 연도"><i class="ph-bold ph-caret-left" aria-hidden="true"></i></button>
        <AppSelect v-model="selectedYear" :options="availableYears.map((y) => ({ value: y, label: `${y}년` }))" aria-label="연도" />
        <button type="button" @click="navigateYear(1)" class="tbtn" title="다음 연도" aria-label="다음 연도"><i class="ph-bold ph-caret-right" aria-hidden="true"></i></button>
      </div>
      <div class="stepper glass-capsule">
        <button type="button" @click="navigateWeek('prev')" class="tbtn" title="이전 주차" aria-label="이전 주차"><i class="ph-bold ph-caret-left" aria-hidden="true"></i></button>
        <AppSelect v-model="selectedWeekId" :options="weekOptions" aria-label="주차" class="min-w-[7.5rem]" />
        <button type="button" @click="navigateWeek('next')" class="tbtn" title="다음 주차" aria-label="다음 주차"><i class="ph-bold ph-caret-right" aria-hidden="true"></i></button>
      </div>
      <div class="tools glass-capsule">
        <button v-if="isSuperAdmin" type="button" @click="isPlannerOpen = true" class="tbtn" title="연간 주차 셋업" aria-label="연간 주차 셋업"><i class="ph ph-gear" aria-hidden="true"></i></button>
        <button v-if="isSuperAdmin" type="button" @click="isKakaoImportOpen = true" :disabled="!currentWeekData || isRestWeek(currentWeekData)" class="tbtn" title="카톡 대화로 이 주차 기록 가져오기" aria-label="카톡 대화로 이 주차 기록 가져오기"><i class="ph ph-chat-circle-text" aria-hidden="true"></i></button>
        <button type="button" @click="takeScreenshot" :disabled="!currentWeekData" class="tbtn" title="이미지 복사" aria-label="이미지 복사"><i class="ph" :class="isCapturing ? 'ph-circle-notch animate-spin' : 'ph-camera'" aria-hidden="true"></i></button>
        <button type="button" @click="downloadCsv" :disabled="!currentWeekData" class="tbtn" title="CSV 다운로드" aria-label="CSV 다운로드"><i class="ph ph-download-simple" aria-hidden="true"></i></button>
      </div>
      <template #below>
        <!-- Quick Summary Bar -->
        <div v-if="currentWeekData" class="flex flex-wrap items-center gap-x-3 gap-y-2 lg:pb-3">
          <SegmentedControl :model-value="statusFilter" @update:model-value="toggleStatusFilter" :options="[['all', `전체 ${summaryCounts.total}`], ['eligible', `환급대상 ${summaryCounts.eligible}`], ['incomplete', `미달성 ${summaryCounts.incomplete}`]]" aria-label="상태로 거르기" />
          <span class="note px-1 tabular-nums">환급대상 중 목표달성 {{ summaryCounts.targetReached }} / 슈퍼패스 {{ summaryCounts.superPassUsed }}</span>
        </div>
        <div v-if="currentWeekData && !isRestWeek(currentWeekData)" class="cols row-go hidden lg:grid grid-cols-12 gap-4">
          <div class="col-span-3">이름</div>
          <div class="col-span-2">운동 횟수</div>
          <div class="col-span-2">슈퍼패스</div>
          <div class="col-span-2">환급 상태</div>
          <div class="col-span-3">메모</div>
        </div>
      </template>
    </PageHeader>

    <div v-if="!currentWeekData" class="group-box empty"><i class="ph ph-calendar-x" aria-hidden="true"></i>주차를 먼저 선택하거나 생성해주세요.</div>

    <div v-else-if="isRestWeek(currentWeekData)" class="group-box empty">
      <i class="ph ph-coffee" aria-hidden="true"></i>
      <p><b class="block text-[17px] text-gray-900">이번 주는 휴식주간입니다.</b>운동 기록을 추가하거나 수정할 수 없습니다.</p>
    </div>

    <div v-else class="group-box list">
      <div v-for="record in memberRecords" :key="record.memberId" @click="openLogModal(record.memberId)" class="row row-tap row-go grid grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-12 items-center gap-x-4 gap-y-1.5">
        <div class="lg:col-span-3 min-w-0 font-bold text-[17px] lg:text-[length:inherit]">{{ record.name }}</div>
        <div class="lg:col-span-2 font-bold" :class="{ 'text-gray-400': !record.count }">{{ record.count }}회</div>
        <div class="lg:col-span-2 order-4 lg:order-none flex items-center gap-2.5">
          <span class="lg:hidden text-[13px] whitespace-nowrap text-gray-500">슈퍼패스</span>
          <button type="button" role="switch" :aria-checked="record.superPass" :aria-label="`${record.name} 슈퍼패스`" @click.stop="toggleSuperPass(record)" :disabled="!isSuperAdmin" class="switch"></button>
        </div>
        <div class="lg:col-span-2"><span class="badge" :class="getRefundStatus(record).class"><i :class="getRefundStatus(record).icon" aria-hidden="true"></i>{{ getRefundStatus(record).text }}</span></div>
        <div class="col-span-2 lg:col-span-3 order-5 lg:order-none min-w-0 truncate text-right lg:text-left text-gray-600"><span :class="{ 'hidden lg:inline': !record.note }"><span class="sr-only">메모</span>{{ record.note || '-' }}</span></div>
        <i class="chev ph-bold ph-caret-right no-capture" aria-hidden="true"></i>
      </div>
      <p v-if="memberRecords.length === 0" class="empty">조건에 맞는 회원이 없습니다.</p>
    </div>

    <!-- Planner Modal -->
    <ModalWeekPlanner 
      :is-open="isPlannerOpen" 
      @close="isPlannerOpen = false" 
    />

    <!-- KakaoTalk Import Modal -->
    <ModalKakaoImport
      v-if="isKakaoImportOpen && currentWeekData"
      :is-open="isKakaoImportOpen"
      :week-data="currentWeekData"
      @close="isKakaoImportOpen = false"
    />

    <!-- Workout Log Modal -->
    <ModalWorkoutLog 
      v-if="isLogModalOpen"
      :is-open="isLogModalOpen"
      :member-id="selectedMemberId"
      :week-data="currentWeekData"
      @close="isLogModalOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import { isRestWeek, formatWeekLabel, formatWeekNumberLabel } from '../composables/weekUtils';
import { useScreenshot } from '../composables/useScreenshot';
import AppSelect from '../components/ui/AppSelect.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import SearchField from '../components/ui/SearchField.vue';
import SegmentedControl from '../components/ui/SegmentedControl.vue';
import ModalWeekPlanner from '../components/ModalWeekPlanner.vue';
import ModalWorkoutLog from '../components/ModalWorkoutLog.vue';
import ModalKakaoImport from '../components/ModalKakaoImport.vue';
import { downloadCsvFile } from '../composables/useCsv';

const { weeks, activeMembers, membersOfWeek, workoutRecords, selectedWeekId, isSuperAdmin } = useStore();
const { confirm, alert } = useDialog();
const isPlannerOpen = ref(false);
const isKakaoImportOpen = ref(false);

const selectedYear = ref(new Date().getFullYear());
const searchQuery = ref('');
const statusFilter = ref('all');
const STATUS_OPTIONS = [
  { value: 'all', label: '전체 상태' },
  { value: 'eligible', label: '환급 대상' },
  { value: 'incomplete', label: '미달성' },
];
let isNavigating = false; // suppresses the year watcher during programmatic week navigation

const isLogModalOpen = ref(false);
const selectedMemberId = ref(null);

const validWeeks = computed(() => {
  return [...weeks.value]
    .sort((a, b) => new Date(b.start_date) - new Date(a.start_date));
});

const availableYears = computed(() => {
  const years = [...new Set(validWeeks.value.map(w => Number(w.year)))];
  if (years.length === 0) years.push(new Date().getFullYear());
  return years.sort((a, b) => b - a);
});

const navigateYear = (direction) => {
  const years = availableYears.value;
  const currentIndex = years.indexOf(selectedYear.value);
  let nextIndex = currentIndex - direction; 
  if (nextIndex >= 0 && nextIndex < years.length) {
    selectedYear.value = years[nextIndex];
  }
};

const filteredWeeks = computed(() => {
  return validWeeks.value.filter(w => Number(w.year) === selectedYear.value);
});

const weekOptions = computed(() => [{ value: '', label: '-- 주차 선택 --' }, ...filteredWeeks.value.map(w => ({ value: w.id, label: formatWeekLabel(w) }))]);

const navigateWeek = async (directionStr) => {
  const list = validWeeks.value;
  const currentIndex = list.findIndex(w => w.id === selectedWeekId.value);
  
  if (currentIndex === -1) {
    if (list.length > 0) {
      selectedYear.value = Number(list[0].year);
      await nextTick();
      selectedWeekId.value = list[0].id;
    }
    return;
  }
  
  let nextIndex = currentIndex;
  if (directionStr === 'prev') {
    nextIndex = currentIndex + 1;
  } else if (directionStr === 'next') {
    nextIndex = currentIndex - 1;
  }
  
  if (nextIndex >= 0 && nextIndex < list.length) {
    isNavigating = true;
    const targetWeek = list[nextIndex];
    if (selectedYear.value !== Number(targetWeek.year)) {
      selectedYear.value = Number(targetWeek.year);
      await nextTick();
    }
    selectedWeekId.value = targetWeek.id;
    await nextTick();
    isNavigating = false;
  }
};

const currentWeekData = computed(() => {
  if (!selectedWeekId.value) return null;
  return weeks.value.find(w => w.id === selectedWeekId.value) || null;
});

const memberRecords = computed(() => {
  const weekData = currentWeekData.value;
  if (!weekData) return [];

  const dbRecords = workoutRecords.value.filter(r => 
    String(r.year) === String(weekData.year) &&
    String(r.month) === String(weekData.month) &&
    String(r.week_number) === String(weekData.week_number)
  );
  
  return membersOfWeek(weekData)
    .map(member => {
      const existing = dbRecords.find(r => r.member_id === member.id);
      return {
        memberId: member.id,
        name: member.name,
        count: existing ? Number(existing.count) : 0,
        superPass: existing ? (existing.super_pass === true || String(existing.super_pass).toUpperCase() === 'TRUE') : false,
        note: existing ? existing.note : ''
      };
    })
    .filter(record => {
      if (searchQuery.value.trim() && !record.name.toLowerCase().includes(searchQuery.value.toLowerCase().trim())) {
        return false;
      }
      
      const isEligible = record.count >= 3 || (record.count >= 1 && record.superPass);
      if (statusFilter.value === 'eligible' && !isEligible) return false;
      if (statusFilter.value === 'incomplete' && isEligible) return false;

      return true;
    });
});

const summaryCounts = computed(() => {
  const weekData = currentWeekData.value;
  if (!weekData) return { total: 0, eligible: 0, incomplete: 0, targetReached: 0, superPassUsed: 0 };

  const dbRecords = workoutRecords.value.filter(r => 
    String(r.year) === String(weekData.year) &&
    String(r.month) === String(weekData.month) &&
    String(r.week_number) === String(weekData.week_number)
  );

  const stats = membersOfWeek(weekData).reduce((acc, m) => {
    const existing = dbRecords.find(r => r.member_id === m.id);
    const count = existing ? Number(existing.count) : 0;
    const sp = existing ? (existing.super_pass === true || String(existing.super_pass).toUpperCase() === 'TRUE') : false;
    
    acc.total++;
    if (count >= 3 || (count >= 1 && sp)) {
      acc.eligible++;
      if (count >= 3) acc.targetReached++;
      else acc.superPassUsed++;
    } else {
      acc.incomplete++;
    }
    
    return acc;
  }, { total: 0, eligible: 0, incomplete: 0, targetReached: 0, superPassUsed: 0 });

  return stats;
});

// Summary-bar chips are a single-select toggle; re-clicking the active chip resets to 'all'
const toggleStatusFilter = (value) => {
  statusFilter.value = statusFilter.value === value ? 'all' : value;
};

const toggleSuperPass = async (record) => {
  if (!isSuperAdmin.value) return;
  const newValue = !record.superPass;
  const weekData = currentWeekData.value;

  if (newValue) {
    if (!(record.count >= 1)) {
      await alert({ title: '사용 불가', message: '슈퍼패스는 이번 주 운동 1회 이상부터 쓸 수 있습니다.', isDanger: true });
      return;
    }
    const alreadyUsed = workoutRecords.value.find(r => 
      r.member_id === record.memberId &&
      String(r.year) === String(weekData.year) &&
      String(r.month) === String(weekData.month) &&
      String(r.week_number) !== String(weekData.week_number) &&
      (r.super_pass === true || String(r.super_pass).toUpperCase() === 'TRUE')
    );
    if (alreadyUsed) {
      await alert({ title: '사용 불가', message: `해당 멤버는 이미 ${weekData.month}-${alreadyUsed.week_number}주차에 슈퍼패스를 사용했습니다.`, isDanger: true });
      return;
    }
  }

  const confirmResult = await confirm({
    title: '슈퍼패스 상태 변경',
    message: record.superPass ? '슈퍼패스 사용을 취소하시겠습니까?' : '슈퍼패스를 사용 처리하시겠습니까?',
    confirmText: '변경',
    cancelText: '닫기'
  });
  if (!confirmResult) return;

  const dbRecordIndex = workoutRecords.value.findIndex(r => 
    r.member_id === record.memberId &&
    String(r.year) === String(weekData.year) &&
    String(r.month) === String(weekData.month) &&
    String(r.week_number) === String(weekData.week_number)
  );

  const prevRecords = JSON.parse(JSON.stringify(workoutRecords.value));
  if (dbRecordIndex > -1) {
    workoutRecords.value[dbRecordIndex].super_pass = newValue;
  } else {
    workoutRecords.value.push({
      member_id: record.memberId, year: weekData.year, month: weekData.month,
      week_number: weekData.week_number, count: 0, super_pass: newValue, note: ''
    });
  }

  const actualDbRecord = workoutRecords.value.find(r => 
    r.member_id === record.memberId &&
    String(r.year) === String(weekData.year) &&
    String(r.month) === String(weekData.month) &&
    String(r.week_number) === String(weekData.week_number)
  );

  google.script.run
    .withSuccessHandler((res) => {
      if (!res || !res.success) {
        workoutRecords.value = prevRecords;
        alert({ title: '오류', message: '저장에 실패했습니다.', isDanger: true });
      }
    })
    .withFailureHandler((err) => {
      console.error('Superpass toggle failed:', err);
      workoutRecords.value = prevRecords;
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiUpdateWorkoutCount(record.memberId, weekData.year, weekData.month, weekData.week_number, actualDbRecord.count, newValue, actualDbRecord.note);
};

const setInitialWeek = async () => {
  if (validWeeks.value.length === 0) return;

  // Week selection is shared with the dashboard, so the year selector must follow it across years
  // Keep it only while the week still exists — planner saves can drop rows and strand a dangling id
  const shared = validWeeks.value.find(w => w.id === selectedWeekId.value);
  if (shared) {
    if (selectedYear.value !== Number(shared.year)) {
      selectedYear.value = Number(shared.year);
      await nextTick();
      selectedWeekId.value = shared.id;
    }
    return;
  }

  const today = new Date();
  today.setHours(0,0,0,0);
  const pad = n => n < 10 ? '0'+n : n;
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
  
  const currentWeek = validWeeks.value.find(w => {
    const start = w.start_date.split(' ')[0].split('T')[0];
    const end = w.end_date.split(' ')[0].split('T')[0];
    return todayStr >= start && todayStr <= end;
  });

  if (currentWeek) {
    selectedYear.value = Number(currentWeek.year);
    await nextTick();
    selectedWeekId.value = currentWeek.id;
  } else {
    selectedYear.value = Number(validWeeks.value[0].year);
    await nextTick();
    selectedWeekId.value = validWeeks.value[0].id;
  }
};

onMounted(() => {
  setInitialWeek();
});

watch(weeks, () => {
  setInitialWeek();
}, { immediate: true });

watch(() => selectedYear.value, (newYear) => {
  if (isNavigating) return;
  if (selectedWeekId.value) {
    const exists = filteredWeeks.value.find(w => w.id === selectedWeekId.value);
    if (!exists && filteredWeeks.value.length > 0) {
      selectedWeekId.value = filteredWeeks.value[0].id;
    }
  }
});

const getRefundStatus = (record) => {
  if (record.count >= 3 || (record.count >= 1 && record.superPass)) {
    return { text: '환급 대상', icon: 'ph-fill ph-check-circle', class: 'badge-blue' };
  }
  return { text: '환급 불가', icon: 'ph-fill ph-x-circle', class: 'badge-red' };
};

const openLogModal = (memberId) => {
  selectedMemberId.value = memberId;
  isLogModalOpen.value = true;
};

const { captureElement, isCapturing } = useScreenshot();
const takeScreenshot = () => {
  if (!currentWeekData.value) return;
  captureElement(
    [{ id: 'gnb-capture' }, { id: 'workout-page' }],
    `jsog_workouts_${formatWeekLabel(currentWeekData.value).replace(/ /g, '_')}.png`
  );
};

const downloadCsv = () => {
  if (!currentWeekData.value) return;
  const data = memberRecords.value;
  const week = currentWeekData.value;
  const headers = ['이름', '운동횟수', '슈퍼패스', '환급상태', '메모'];
  const rows = data.map(r => [r.name, r.count, r.superPass ? '사용' : '-', getRefundStatus(r).text, r.note || '']);
  const weekLabel = formatWeekNumberLabel(week);
  const fileWeekLabel = isRestWeek(week) ? '휴식주간' : `W${week.week_number}`;

  downloadCsvFile(
    `workout_report_${week.year}_${week.month}_${fileWeekLabel}.csv`,
    headers,
    rows,
    [`주차: ${week.year}년 ${week.month}월 ${weekLabel} (${week.start_date} ~ ${week.end_date})`]
  );
};

const formatMdDate = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return isNaN(date.getTime()) ? dateStr : `${date.getMonth() + 1}/${date.getDate()}`;
};
</script>
