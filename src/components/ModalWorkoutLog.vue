<template>
  <Teleport to="body">
    <transition name="modal-fade">
      <div v-if="isOpen" class="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm transition-all duration-300">
        <!-- Dim Overlay -->
        <div class="absolute inset-0 bg-gray-900/60 transition-opacity duration-300"></div>

        <!-- Modal Content -->
        <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden transform transition-all duration-300 scale-100 opacity-100">
          
          <!-- Header (Static) -->
          <div class="flex items-center justify-between px-4 sm:px-6 py-4 sm:py-5 border-b border-gray-100 bg-indigo-50/30 shrink-0">
            <div class="flex items-center gap-3">
              <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl">
                <i class="ph-fill ph-notebook text-xl"></i>
              </div>
              <div>
                <h3 class="text-xl font-bold text-gray-900">{{ memberName }} 님의 운동 기록</h3>
                <p class="text-sm font-medium text-gray-500">
                  {{ formatWeekLabel(weekData) }} ({{ weekData?.start_date }} ~ {{ weekData?.end_date }})
                </p>
              </div>
            </div>
          </div>

          <!-- Main Scrollable Body (div handles scroll/flex; fieldset only disables inputs) -->
          <div class="flex-1 min-w-0 min-h-0 overflow-y-auto bg-white">
          <fieldset :disabled="readOnly" class="border-0 p-0 m-0 min-w-0">
            <!-- Top Sections (Note & Add) -->
            <div class="p-4 sm:p-6 pb-0 space-y-4 sm:space-y-6">
              <!-- Weekly Note Section -->
              <div class="bg-indigo-50/50 p-4 rounded-2xl border border-indigo-100">
                <h4 class="text-sm font-bold text-indigo-700 mb-2 flex items-center gap-2">
                  <i class="ph-bold ph-note-pencil"></i>
                  이번 주차 메모
                </h4>
                <input
                  v-model="localWeeklyNote"
                  type="text"
                  placeholder="부상, 개인사정 등 이번 주차 특이사항"
                  class="w-full bg-white border border-indigo-100 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-indigo-500 transition-all shadow-sm"
                />

                <div class="mt-3 pt-3 border-t border-indigo-100 flex items-center justify-between gap-3">
                  <div class="flex flex-col justify-center min-w-0">
                    <p class="text-sm font-bold text-indigo-700 flex items-center gap-2">
                      <i class="ph-bold ph-sparkle"></i>
                      슈퍼패스 적용
                    </p>
                    <p class="text-xs font-medium" :class="superPassBlockedReason ? 'text-red-500' : 'text-indigo-400'">
                      {{ superPassBlockedReason || (localSuperPass ? '이번 주차에 사용 처리됩니다' : '월 1회, 1회 이상 인증 시 사용 가능') }}
                    </p>
                  </div>
                  <button
                    @click="toggleLocalSuperPass"
                    :disabled="!!superPassBlockedReason && !localSuperPass"
                    class="relative block h-7 w-12 flex-shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ring-offset-2 focus:ring-2 ring-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed"
                    :class="localSuperPass ? 'bg-indigo-600' : 'bg-gray-300'"
                  >
                    <span
                      class="absolute top-1 pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-md ring-0 transition-all duration-200 ease-in-out"
                      :class="localSuperPass ? 'left-6' : 'left-1'"
                    ></span>
                  </button>
                </div>
              </div>

              <!-- Add New Log Form -->
              <div v-if="!readOnly" class="bg-gray-50 p-4 rounded-2xl border border-gray-100 shadow-inner">
                <h4 class="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
                  <i class="ph-bold ph-plus-circle text-indigo-500"></i>
                  새 운동 기록 추가
                </h4>
                <!-- 인증 종류: 일반 / 여행지 걸음수(2만보 이상, 그날의 유일한 기록) -->
                <div class="flex gap-2 mb-3">
                  <button v-for="k in [['normal', '일반 인증'], ['steps', '✈️ 여행지 걸음수']]" :key="k[0]" type="button" @click="newKind = k[0]"
                    class="px-3 py-1.5 rounded-xl text-xs font-bold border transition-all"
                    :class="newKind === k[0] ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'">{{ k[1] }}</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                  <div class="flex flex-col">
                    <label class="text-xs font-bold text-gray-500 mb-1">날짜</label>
                    <select v-model="newDate" class="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold text-gray-900 outline-none focus:border-indigo-500 transition-all h-[38px] cursor-pointer">
                      <option v-for="d in weekDates" :key="d.value" :value="d.value">{{ d.label }}</option>
                    </select>
                  </div>
                  <div class="flex flex-col">
                    <label class="text-xs font-bold text-gray-500 mb-1">시간</label>
                    <TimeInput v-model="newTime" />
                  </div>
                  <div v-if="newKind === 'normal'" class="flex flex-col">
                    <label class="text-xs font-bold text-gray-500 mb-1">운동 종류</label>
                    <input v-model="newType" type="text" placeholder="런닝, 필라테스 등" class="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 transition-all h-[38px]">
                  </div>
                  <div v-else class="flex flex-col">
                    <label class="text-xs font-bold text-gray-500 mb-1">여행지</label>
                    <input v-model="newPlace" type="text" placeholder="제주, 오사카 등" class="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 transition-all h-[38px]">
                  </div>
                  <div class="flex items-end gap-2">
                    <div v-if="newKind === 'normal'" class="flex flex-col flex-1">
                      <label class="text-xs font-bold text-gray-500 mb-1">운동 시간 (분)</label>
                      <input v-model="newDuration" type="number" min="1" class="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 transition-all h-[38px]">
                    </div>
                    <div v-else class="flex flex-col flex-1">
                      <label class="text-xs font-bold text-gray-500 mb-1">걸음수 (2만보 이상)</label>
                      <input v-model="newSteps" type="text" inputmode="numeric" placeholder="23,000" class="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 transition-all h-[38px]">
                    </div>
                    <button @click="addLogLocal" class="p-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all flex-shrink-0 shadow-sm h-[38px]">
                      <i class="ph-bold ph-plus"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Existing Logs List Section -->
            <div class="p-4 sm:p-6 space-y-3">
              <div class="flex items-center justify-between px-1">
                <h4 class="text-sm font-bold text-gray-700 flex items-center gap-2">
                  <i class="ph-bold ph-list-dashes text-gray-400"></i>
                  운동 로그 ({{ localLogs.length }})
                </h4>
                <p v-if="hasDuplicates" class="text-[10px] font-black text-red-500 animate-pulse flex items-center gap-1">
                  <i class="ph-bold ph-warning-circle"></i>
                  중복 데이터 존재
                </p>
              </div>

              <!-- List Body -->
              <div class="bg-gray-50/50 rounded-2xl border border-gray-100 shadow-inner overflow-visible">
                <!-- Table Header (Sticky) -->
                <div class="hidden sm:block sticky top-0 z-30 bg-gray-50/95 backdrop-blur-sm px-4 py-3 border-b border-gray-100 rounded-t-2xl">
                  <div class="grid grid-cols-12 gap-2 px-4 py-2 bg-gray-100 rounded-lg text-[10px] font-black text-gray-400 uppercase tracking-widest shadow-sm border border-gray-200">
                    <div class="col-span-2">날짜</div>
                    <div class="col-span-3 text-center">시간</div>
                    <div class="col-span-3">운동 종류</div>
                    <div class="col-span-4 text-center">운동 시간 (분)</div>
                  </div>
                </div>

                <!-- List Content -->
                <div class="px-4 pb-4 space-y-2 pt-3">
                  <div v-if="localLogs.length === 0" class="py-12 flex flex-col items-center justify-center text-center">
                    <i class="ph-fill ph-empty text-gray-200 text-4xl mb-2"></i>
                    <p class="text-sm font-bold text-gray-400">기록이 없습니다.</p>
                  </div>

                  <div v-else v-for="log in localLogs" :key="log.id" 
                    class="flex flex-col gap-3 p-4 bg-white rounded-2xl border-2 shadow-sm relative transition-all hover:border-indigo-200 sm:grid sm:grid-cols-12 sm:gap-2 sm:px-4 sm:py-1.5 sm:items-center sm:rounded-xl group"
                    :class="[
                      duplicateIds.has(log.id) ? 'border-red-400 bg-red-50/30' : 'border-gray-50',
                      { 'animate-highlight': recentlyAddedIds.includes(log.id) }
                    ]"
                  >
                    <!-- Badges -->
                    <div class="absolute left-2 top-2 sm:left-0.5 sm:top-0.5 z-10 flex gap-0.5">
                      <span v-if="duplicateIds.has(log.id)" class="flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[8px] font-black text-white shadow-sm ring-1 ring-white" title="중복 데이터">!</span>
                      <span v-if="log.isNew || log.isModified" 
                        class="flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-black text-white shadow-sm ring-1 ring-white"
                        :class="log.isNew ? 'bg-red-500' : 'bg-orange-500'"
                      >
                        {{ log.isNew ? 'N' : 'M' }}
                      </span>
                    </div>

                    <!-- Inline Editable Fields -->
                    <!-- Date & Time Group -->
                    <div class="grid grid-cols-2 gap-2 sm:contents">
                      <!-- Date Input -->
                      <div class="col-span-1 sm:col-span-2 flex flex-col sm:block">
                        <label class="text-[10px] font-bold text-gray-400 sm:hidden">날짜</label>
                        <select
                          v-model="log.local_date"
                          @change="updateLogTimestamp(log)"
                          class="w-full bg-gray-50 border border-gray-200 text-xs font-bold text-gray-900 rounded-xl p-2 outline-none focus:border-indigo-500 transition-all cursor-pointer sm:bg-transparent sm:border-none sm:text-[11px] sm:rounded sm:p-0.5 sm:focus:ring-1 sm:focus:ring-indigo-200"
                        >
                          <option v-for="d in weekDates" :key="d.value" :value="d.value">{{ d.label }}</option>
                        </select>
                      </div>

                      <!-- Time Input -->
                      <div class="col-span-1 sm:col-span-3 flex flex-col sm:block">
                        <label class="text-[10px] font-bold text-gray-400 sm:hidden">시간</label>
                        <TimeInput 
                          v-model="log.local_time"
                          @update:model-value="updateLogTimestamp(log)"
                          variant="responsive-mini"
                        />
                      </div>
                    </div>

                    <!-- 여행지 걸음수 기록: 종류·운동시간 대신 여행지·걸음수 -->
                    <div v-if="log.steps != null" class="grid grid-cols-2 gap-2 sm:contents">
                      <div class="col-span-1 sm:col-span-3 flex flex-col sm:block">
                        <label class="text-[10px] font-bold text-gray-400 sm:hidden">✈️ 여행지</label>
                        <input type="text" v-model="log.place" @change="markAsModified(log)" placeholder="✈️ 여행지" class="w-full bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 rounded-xl p-2 outline-none focus:border-indigo-500 transition-all sm:bg-transparent sm:border-none sm:text-[11px] sm:rounded sm:p-0.5 sm:focus:ring-1 sm:focus:ring-indigo-200 truncate " />
                      </div>
                      <div class="col-span-1 sm:col-span-3 flex flex-col sm:block">
                        <label class="text-[10px] font-bold text-gray-400 sm:hidden">걸음수</label>
                        <input type="text" inputmode="numeric" v-model="log.steps" @change="markAsModified(log)" placeholder="걸음수" class="w-full bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 rounded-xl p-2 outline-none focus:border-indigo-500 transition-all sm:bg-transparent sm:border-none sm:text-[11px] sm:rounded sm:p-0.5 sm:focus:ring-1 sm:focus:ring-indigo-200 truncate " />
                      </div>
                    </div>

                    <!-- Type & Duration Group -->
                    <div v-else class="grid grid-cols-2 gap-2 sm:contents">
                      <!-- Workout Type -->
                      <div class="col-span-1 sm:col-span-3 flex flex-col sm:block">
                        <label class="text-[10px] font-bold text-gray-400 sm:hidden">운동 종류</label>
                        <input 
                          type="text" 
                          v-model="log.workout_type"
                          @change="markAsModified(log)"
                          placeholder="종류"
                          class="w-full bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 rounded-xl p-2 outline-none focus:border-indigo-500 transition-all sm:bg-transparent sm:border-none sm:text-[11px] sm:rounded sm:p-0.5 sm:focus:ring-1 sm:focus:ring-indigo-200 truncate "
                        />
                      </div>

                      <!-- Duration -->
                      <div class="col-span-1 sm:col-span-3 flex flex-col sm:block">
                        <label class="text-[10px] font-bold text-gray-400 sm:hidden">운동 시간 (분)</label>
                        <input 
                          type="number" 
                          v-model="log.duration_minutes"
                          @change="markAsModified(log)"
                          class="w-full bg-gray-50 border border-gray-200 text-xs font-black text-gray-500 rounded-xl p-2 outline-none focus:border-indigo-500 transition-all sm:bg-transparent sm:border-none sm:text-[11px] sm:text-center sm:rounded sm:py-0.5 sm:focus:ring-1 sm:focus:ring-indigo-200"
                        />
                      </div>
                    </div>

                    <!-- Delete Button -->
                    <div class="absolute right-2 top-2 sm:relative sm:right-auto sm:top-auto sm:col-span-1 sm:text-right flex justify-end">
                      <button v-if="!readOnly" @click="deleteLogLocal(log.id)" class="p-2 sm:p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-xl sm:rounded-lg opacity-100 sm:opacity-0 group-hover:opacity-100 transition-all">
                        <i class="ph-bold ph-trash text-base sm:text-sm"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </fieldset>
          </div>

          <!-- Footer (Static) -->
          <div class="px-4 sm:px-6 py-3.5 sm:py-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-3 shrink-0">
            <button @click="close" class="px-6 py-2.5 bg-white border border-gray-200 text-gray-600 rounded-xl font-bold shadow-sm hover:bg-gray-50 transition-all disabled:opacity-50 text-sm">
              닫기
            </button>
            <button v-if="!readOnly" @click="saveBatch" :disabled="isProcessing || !hasChanges || hasDuplicates" class="px-8 py-2.5 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all disabled:opacity-50 text-sm">
              저장하기
            </button>
          </div>

        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { toRef } from 'vue';
import { useScrollLock } from '../composables/useScrollLock';
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import { formatWeekLabel } from '../composables/weekUtils';
import TimeInput from './TimeInput.vue';

const props = defineProps({
  isOpen: Boolean,
  memberId: String,
  weekData: Object
});

useScrollLock(toRef(props, 'isOpen'));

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

const handleEsc = (e) => {
  if (e.key === 'Escape' && props.isOpen) close();
};

onMounted(() => window.addEventListener('keydown', handleEsc));
onUnmounted(() => window.removeEventListener('keydown', handleEsc));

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
.modal-fade-enter-active, .modal-fade-leave-active {
  transition: all 0.3s ease;
}
.modal-fade-enter-from, .modal-leave-to {
  opacity: 0;
  transform: scale(0.95);
}
</style>