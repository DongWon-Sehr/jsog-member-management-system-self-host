<template>
  <AppModal :open="isOpen" :title="`${memberName} 님의 운동 기록`" :subtitle="`${formatWeekLabel(weekData)} (${weekData?.start_date} ~ ${weekData?.end_date})`" size="max-w-3xl" @close="close">
    <!-- fieldset only disables inputs -->
    <fieldset :disabled="readOnly" class="min-w-0 space-y-6">
      <!-- Weekly Note Section -->
      <div class="group-box list">
        <label class="row flex flex-col sm:flex-row sm:items-center gap-x-4 gap-y-1.5"><span class="shrink-0">이번 주차 메모</span><input v-model="localWeeklyNote" type="text" placeholder="부상, 개인사정 등 이번 주차 특이사항" class="field" /></label>
        <div class="row flex items-center justify-between gap-4">
          <div>
            <p>슈퍼패스 적용</p>
            <p class="note" :class="{ '!text-red-700': superPassBlockedReason }">{{ superPassBlockedReason || (localSuperPass ? '이번 주차에 사용 처리됩니다' : '월 1회, 1회 이상 인증 시 사용 가능') }}</p>
          </div>
          <button type="button" role="switch" :aria-checked="localSuperPass" aria-label="슈퍼패스 적용" @click="toggleLocalSuperPass" :disabled="!!superPassBlockedReason && !localSuperPass" class="switch disabled:opacity-40"></button>
        </div>
      </div>

      <!-- Add New Log Form -->
      <section v-if="!readOnly">
        <h4 class="box-title px-1 pb-2">새 운동 기록 추가</h4>
        <div class="group-box p-4 sm:p-5">
          <!-- 인증 종류: 일반 / 여행지 걸음수(2만보 이상, 그날의 유일한 기록) -->
          <SegmentedControl v-model="newKind" :options="[['normal', '일반 인증'], ['steps', '✈️ 여행지 걸음수']]" aria-label="인증 종류" class="mb-3" />
          <div class="grid grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-3 items-end">
            <div class="min-w-0"><span class="field-label">날짜</span><AppSelect v-model="newDate" :options="weekDates" aria-label="날짜" class="field" /></div>
            <label class="block min-w-0"><span class="field-label">시간</span><TimeInput v-model="newTime" class="field" /></label>
            <template v-if="newKind === 'normal'">
              <label class="block min-w-0"><span class="field-label">운동 종류</span><input v-model="newType" type="text" placeholder="런닝, 필라테스 등" class="field" /></label>
              <label class="block min-w-0"><span class="field-label">운동 시간 (분)</span><input v-model="newDuration" type="number" min="1" class="field" /></label>
            </template>
            <template v-else>
              <label class="block min-w-0"><span class="field-label">여행지</span><input v-model="newPlace" type="text" placeholder="제주, 오사카 등" class="field" /></label>
              <label class="block min-w-0"><span class="field-label">걸음수 (2만보 이상)</span><input v-model="newSteps" type="text" inputmode="numeric" placeholder="23,000" class="field" /></label>
            </template>
            <button type="button" @click="addLogLocal" class="btn btn-tint col-span-2 lg:col-span-1 lg:!min-h-[38px]" title="기록 추가"><i class="ph-bold ph-plus" aria-hidden="true"></i>추가</button>
          </div>
        </div>
      </section>

      <!-- Existing Logs List Section -->
      <section>
        <div class="flex items-baseline justify-between px-1 pb-2">
          <h4 class="box-title">운동 로그 ({{ localLogs.length }})</h4>
          <p v-if="hasDuplicates" class="text-[13px] font-bold text-red-700">중복 데이터 존재</p>
        </div>
        <div v-if="localLogs.length" class="cols hidden sm:grid grid-cols-[1.2fr_0.8fr_1.4fr_1fr_4rem] gap-2 pb-2">
          <div>날짜</div><div>시간</div><div>운동 종류</div><div>운동 시간 (분)</div>
        </div>
        <div class="group-box list">
          <p v-if="localLogs.length === 0" class="py-12 text-center note">기록이 없습니다.</p>
          <div v-for="log in localLogs" :key="log.id" class="row !px-4 sm:!px-5 sm:!py-2 grid grid-cols-[1.6fr_1fr_2.5rem] sm:grid-cols-[1.2fr_0.8fr_1.4fr_1fr_4rem] gap-2 items-end sm:items-center" :class="{ 'bg-red-50': duplicateIds.has(log.id), 'animate-highlight': recentlyAddedIds.includes(log.id) }">
            <div class="min-w-0"><span class="field-label !pb-1 sm:sr-only">날짜</span><AppSelect v-model="log.local_date" @change="updateLogTimestamp(log)" :options="weekDates" aria-label="날짜" class="field field-sm" /></div>
            <label class="block min-w-0"><span class="field-label !pb-1 sm:sr-only">시간</span><TimeInput v-model="log.local_time" @update:model-value="updateLogTimestamp(log)" class="field field-sm" /></label>
            <!-- 여행지 걸음수 기록: 종류·운동시간 대신 여행지·걸음수 -->
            <template v-if="log.steps != null">
              <label class="block min-w-0"><span class="field-label !pb-1 sm:sr-only">✈️ 여행지</span><input type="text" v-model="log.place" @change="markAsModified(log)" placeholder="✈️ 여행지" class="field field-sm" /></label>
              <label class="block min-w-0"><span class="field-label !pb-1 sm:sr-only">걸음수</span><input type="text" inputmode="numeric" v-model="log.steps" @change="markAsModified(log)" placeholder="걸음수" class="field field-sm" /></label>
            </template>
            <template v-else>
              <label class="block min-w-0"><span class="field-label !pb-1 sm:sr-only">운동 종류</span><input type="text" v-model="log.workout_type" @change="markAsModified(log)" placeholder="종류" class="field field-sm" /></label>
              <label class="block min-w-0"><span class="field-label !pb-1 sm:sr-only">운동 시간 (분)</span><input type="number" v-model="log.duration_minutes" @change="markAsModified(log)" class="field field-sm" /></label>
            </template>
            <div class="col-start-3 row-start-1 row-span-2 sm:col-auto sm:row-auto self-stretch flex flex-col-reverse sm:flex-row items-center justify-between sm:justify-end gap-1">
              <span class="flex flex-col sm:flex-row gap-1">
                <span v-if="duplicateIds.has(log.id)" class="mark bg-red-600" title="중복 데이터">!</span>
                <span v-if="log.isNew || log.isModified" class="mark" :class="log.isNew ? 'bg-indigo-600' : 'bg-orange-600'" :title="log.isNew ? '새 기록' : '고친 기록'">{{ log.isNew ? 'N' : 'M' }}</span>
              </span>
              <button v-if="!readOnly" type="button" @click="deleteLogLocal(log.id)" class="tbtn sm:!w-7 sm:!h-8" title="기록 삭제" aria-label="기록 삭제"><i class="ph ph-trash" aria-hidden="true"></i></button>
            </div>
          </div>
        </div>
      </section>
    </fieldset>

    <template #footer>
      <button type="button" @click="close" class="btn btn-gray grow">닫기</button>
      <button v-if="!readOnly" type="button" @click="saveBatch" :disabled="isProcessing || !hasChanges || hasDuplicates" class="btn btn-primary grow">저장하기</button>
    </template>
  </AppModal>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import { formatWeekLabel } from '../composables/weekUtils';
import TimeInput from './TimeInput.vue';
import AppModal from './ui/AppModal.vue';
import AppSelect from './ui/AppSelect.vue';
import SegmentedControl from './ui/SegmentedControl.vue';

const props = defineProps({
  isOpen: Boolean,
  memberId: String,
  weekData: Object
});

const emit = defineEmits(['close']);

const { memberMap, workoutRecords, workoutLogs, isSuperAdmin } = useStore();
// 뷰어는 보기만: 추가·삭제·저장은 숨기고 나머지 입력은 fieldset 으로 막는다(서버도 거부한다)
const readOnly = computed(() => !isSuperAdmin.value);
const { alert, confirm } = useDialog();

const isProcessing = ref(false);
const localLogs = ref([]);
const deletedIds = ref([]);
const localWeeklyNote = ref('');
const initialWeeklyNote = ref('');
const localSuperPass = ref(false);
const initialSuperPass = ref(false);
const recentlyAddedIds = ref([]);

const newDate = ref('');
const newTime = ref('00:00');
const newType = ref('');
const newDuration = ref(30);
const newKind = ref('normal'); // 'normal' | 'steps'(여행지 걸음수)
const newSteps = ref('');
const newPlace = ref('');
// 서버(workoutLog.stepsOf·MIN_STEPS)와 같은 규칙: 콤마·'보' 무시, 2만보 이상
const stepsNum = (v) => Number(String(v ?? '').replace(/[,\s]|보$/g, '')) || 0;

const memberName = computed(() => memberMap.value[props.memberId]?.name || '회원');

const superPassBlockedReason = computed(() => {
  if (!props.weekData) return '';

  if (localLogs.value.length === 0) {
    return '인증 1회 이상부터 사용할 수 있습니다';
  }

  const usedElsewhere = workoutRecords.value.find(r =>
    String(r.member_id) === String(props.memberId) &&
    String(r.year) === String(props.weekData.year) &&
    String(r.month) === String(props.weekData.month) &&
    String(r.week_number) !== String(props.weekData.week_number) &&
    (r.super_pass === true || String(r.super_pass).toUpperCase() === 'TRUE')
  );
  if (usedElsewhere) {
    return `${props.weekData.month}-${usedElsewhere.week_number}주차에 이미 사용했습니다`;
  }

  return '';
});

const toggleLocalSuperPass = () => {
  if (!localSuperPass.value && superPassBlockedReason.value) return;
  localSuperPass.value = !localSuperPass.value;
};

const hasChanges = computed(() => {
  return localLogs.value.some(l => l.isNew || l.isModified) || 
         deletedIds.value.length > 0 || 
         localWeeklyNote.value !== initialWeeklyNote.value ||
         localSuperPass.value !== initialSuperPass.value;
});

const duplicateIds = computed(() => {
  const dateMap = {};
  const conflictIds = new Set();
  
  localLogs.value.forEach(log => {
    // 하루 여러 번 인증은 된다: 같은 시간에 같은 운동만 중복
    const key = `${log.local_date} ${log.local_time} ${log.workout_type}`;
    if (!dateMap[key]) {
      dateMap[key] = [];
    }
    dateMap[key].push(log.id);
  });

  Object.values(dateMap).forEach(ids => {
    if (ids.length > 1) {
      ids.forEach(id => conflictIds.add(id));
    }
  });

  return conflictIds;
});

const hasDuplicates = computed(() => duplicateIds.value.size > 0);



// Accepts 'YYYY-MM-DD HH:mm:ss' strings or Date objects
const parseToLocalParts = (input) => {
  if (!input) return { date: '', time: '00:00' };
  // 날짜만 있는 기록(카톡에서 가져와 시간을 모름)은 시간을 비운다. new Date('YYYY-MM-DD') 는 UTC 로 읽혀 09:00 이 되므로 먼저 거른다
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(input).trim())) return { date: String(input).trim(), time: '' };
  
  let dateObj = null;
  if (input instanceof Date) {
    dateObj = input;
  } else {
    const str = String(input).replace(' ', 'T');
    dateObj = new Date(str);
  }

  if (isNaN(dateObj.getTime())) {
    const parts = String(input).split(' ');
    return { date: parts[0] || '', time: (parts[1] || '00:00').slice(0, 5) };
  }
  
  const pad = n => n < 10 ? '0'+n : n;
  return {
    date: `${dateObj.getFullYear()}-${pad(dateObj.getMonth()+1)}-${pad(dateObj.getDate())}`,
    time: `${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`
  };
};

const weekRange = computed(() => {
  if (!props.weekData) return { start: '', end: '' };
  return {
    start: parseToLocalParts(props.weekData.start_date).date,
    end: parseToLocalParts(props.weekData.end_date).date
  };
});

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

// Counts are stored per (year, month, week); limiting selectable dates to this week keeps a log from corrupting another week's count
const weekDates = computed(() => {
  const { start, end } = weekRange.value;
  if (!start || !end) return [];

  const pad = n => n < 10 ? '0'+n : n;
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  if (isNaN(cursor.getTime()) || isNaN(last.getTime())) return [];

  const dates = [];
  // Guard against a malformed week range spinning forever.
  while (cursor <= last && dates.length < 31) {
    dates.push({
      value: `${cursor.getFullYear()}-${pad(cursor.getMonth()+1)}-${pad(cursor.getDate())}`,
      label: `${pad(cursor.getMonth()+1)}/${pad(cursor.getDate())} (${WEEKDAY_LABELS[cursor.getDay()]})`
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
});

const syncLocalState = () => {
  if (!props.weekData || !props.memberId) {
    localLogs.value = [];
    localWeeklyNote.value = '';
    localSuperPass.value = false;
    initialSuperPass.value = false;
    initialWeeklyNote.value = '';
    return;
  }
  
  const startParts = parseToLocalParts(props.weekData.start_date);
  const endParts = parseToLocalParts(props.weekData.end_date);
  const startDate = startParts.date;
  const endDate = endParts.date;

  localLogs.value = workoutLogs.value
    .filter((log) => {
      const idMatch = String(log.member_id) === String(props.memberId);
      const parts = parseToLocalParts(log.workout_date);
      const dateMatch = parts.date >= startDate && parts.date <= endDate;
      return idMatch && dateMatch;
    })
    .map(log => {
      const parts = parseToLocalParts(log.workout_date);
      return { 
        ...log, 
        local_date: parts.date,
        local_time: parts.time,
        isNew: false, 
        isModified: false 
      };
    })
    .sort((a, b) => new Date(b.workout_date) - new Date(a.workout_date));
  
  const record = workoutRecords.value.find(r => 
    String(r.member_id) === String(props.memberId) &&
    String(r.year) === String(props.weekData.year) &&
    String(r.month) === String(props.weekData.month) &&
    String(r.week_number) === String(props.weekData.week_number)
  );
  
  const note = record ? (record.note || '') : '';
  localWeeklyNote.value = note;
  initialWeeklyNote.value = note;

  const superPass = record
    ? (record.super_pass === true || String(record.super_pass).toUpperCase() === 'TRUE')
    : false;
  localSuperPass.value = superPass;
  initialSuperPass.value = superPass;

  deletedIds.value = [];
};

const setDefaultValues = () => {
  if (props.isOpen && props.weekData) {
    const now = new Date();
    const pad = n => n < 10 ? '0'+n : n;
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
    
    const { start: startDate, end: endDate } = weekRange.value;
    
    let defaultDate = todayStr;
    if (todayStr < startDate) defaultDate = startDate;
    else if (todayStr > endDate) defaultDate = endDate;
    
    newDate.value = defaultDate;
    newTime.value = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    newType.value = '';
    newDuration.value = 30;
  }
};

onMounted(() => {
  syncLocalState();
  setDefaultValues();
});

watch(() => props.isOpen, (newVal) => {
  if (newVal) {
    syncLocalState();
    setDefaultValues();
  }
});

watch(() => workoutLogs.value, () => {
  if (props.isOpen) syncLocalState();
}, { deep: true });

const close = () => {
  emit('close');
};

const addLogLocal = () => {
  if (!newDate.value || !newTime.value) return;
  const isSteps = newKind.value === 'steps';
  if (isSteps && (stepsNum(newSteps.value) < 20000 || !newPlace.value.trim())) {
    alert({ title: '확인', message: '여행지 걸음수 인증은 여행지와 2만보 이상의 걸음수가 필요합니다.', isDanger: true });
    return;
  }
  const tempId = 'new-' + Date.now();

  localLogs.value.unshift({
    id: tempId,
    member_id: props.memberId,
    workout_date: `${newDate.value} ${newTime.value}`,
    local_date: newDate.value,
    local_time: newTime.value,
    workout_type: isSteps ? '걸음수' : newType.value,
    duration_minutes: isSteps ? 0 : Number(newDuration.value),
    steps: isSteps ? stepsNum(newSteps.value) : null,
    place: isSteps ? newPlace.value.trim() : null,
    isNew: true,
    isModified: false
  });

  recentlyAddedIds.value.push(tempId);
  setTimeout(() => {
    recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
  }, 2000);

  const now = new Date();
  const pad = n => n < 10 ? '0'+n : n;
  newTime.value = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

const updateLogTimestamp = (log) => {
  log.workout_date = `${log.local_date} ${log.local_time}`;
  markAsModified(log);
};

const markAsModified = (log) => {
  if (!log.isNew) log.isModified = true;
};

const deleteLogLocal = (id) => {
  const log = localLogs.value.find(l => l.id === id);
  if (!log) return;
  if (!log.isNew) deletedIds.value.push(id);
  localLogs.value = localLogs.value.filter(l => l.id !== id);
};

const saveBatch = () => {
  const prevLogs = JSON.parse(JSON.stringify(workoutLogs.value));
  const prevRecords = JSON.parse(JSON.stringify(workoutRecords.value));

  const logsToAddLocal = localLogs.value.filter(l => l.isNew);
  const tempIds = logsToAddLocal.map(l => l.id);

  const logsToAdd = logsToAddLocal.map(l => ({
    workout_date: l.workout_date,
    workout_type: l.workout_type,
    duration_minutes: l.duration_minutes,
    steps: l.steps ?? null,
    place: l.place ?? null
  }));
  const logsToUpdate = localLogs.value.filter(l => l.isModified).map(l => ({
    id: l.id,
    workout_date: l.workout_date,
    workout_type: l.workout_type,
    duration_minutes: l.duration_minutes,
    steps: l.steps ?? null,
    place: l.place ?? null
  }));
  const idsToDelete = deletedIds.value;
  const weeklyNote = localWeeklyNote.value;

  let updatedLogs = workoutLogs.value.filter(l => !idsToDelete.includes(l.id));
  logsToUpdate.forEach(u => {
    const idx = updatedLogs.findIndex(l => l.id === u.id);
    if (idx > -1) updatedLogs[idx] = { ...updatedLogs[idx], ...u };
  });
  const timestamp = new Date().toISOString();
  logsToAddLocal.forEach(l => {
    updatedLogs.push({
      id: l.id,
      member_id: props.memberId,
      workout_date: l.workout_date,
      workout_type: l.workout_type,
      duration_minutes: l.duration_minutes,
      steps: l.steps ?? null,
      place: l.place ?? null,
      created_at: timestamp
    });
  });
  workoutLogs.value = updatedLogs;

  const recordIndex = workoutRecords.value.findIndex(r => 
    String(r.member_id) === String(props.memberId) &&
    String(r.year) === String(props.weekData.year) &&
    String(r.month) === String(props.weekData.month) &&
    String(r.week_number) === String(props.weekData.week_number)
  );

  // localLogs holds exactly this member's in-week logs, so its length is the count — mirrors the server's recompute
  const weekLogCount = localLogs.value.length;
  const superPass = localSuperPass.value;
  if (recordIndex > -1) {
    workoutRecords.value[recordIndex].count = weekLogCount;
    workoutRecords.value[recordIndex].note = weeklyNote;
    workoutRecords.value[recordIndex].super_pass = superPass;
  } else {
    workoutRecords.value.push({
      member_id: props.memberId,
      year: props.weekData.year,
      month: props.weekData.month,
      week_number: props.weekData.week_number,
      count: weekLogCount,
      super_pass: superPass,
      note: weeklyNote
    });
  }

  isProcessing.value = true;
  emit('close');

  google.script.run
    .withSuccessHandler((res) => {
      isProcessing.value = false;
      if (res && res.success) {
        // Swap temp IDs with permanent server-assigned IDs
        if (res.data.added) {
          const finalLogs = [...workoutLogs.value];
          res.data.added.forEach((serverLog, index) => {
            const tempId = tempIds[index];
            const idx = finalLogs.findIndex(l => l.id === tempId);
            if (idx > -1) {
              finalLogs[idx] = serverLog;
            }
          });
          workoutLogs.value = finalLogs;
        }
        syncLocalState();
      } else {
        workoutLogs.value = prevLogs;
        workoutRecords.value = prevRecords;
        syncLocalState();
        alert({ title: '오류', message: '저장에 실패했습니다: ' + (res?.message || '알 수 없는 오류'), isDanger: true });
      }
    })
    .withFailureHandler((err) => {
      isProcessing.value = false;
      workoutLogs.value = prevLogs;
      workoutRecords.value = prevRecords;
      syncLocalState();
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiBatchSaveWorkoutLogs(props.memberId, props.weekData.year, props.weekData.month, props.weekData.week_number, logsToAdd, logsToUpdate, idsToDelete, weeklyNote, superPass);
};
</script>

<style scoped>
.mark { width: 18px; height: 18px; border-radius: 9999px; display: flex; align-items: center; justify-content: center; font-size: 11px; line-height: 1; font-weight: 700; color: #fff; }
</style>
