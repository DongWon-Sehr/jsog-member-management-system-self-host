<template>
  <AppModal :open="isOpen" title="카톡으로 가져오기" :subtitle="`${weekData.month}월 ${weekData.week_number}주차 · ${weekData.start_date} ~ ${weekData.end_date}`" size="max-w-5xl" backdrop-close :esc-close="false" close-button @close="close">
    <template v-if="rows" #header>
      <div class="w-full space-y-2 text-left">
        <p class="note">
          전체 대화 {{ meta.total.toLocaleString() }}건 중 이 주차 {{ meta.inWeek }}건 → 운동 후보 <b class="text-gray-900">{{ rows.length }}</b>건<template v-if="doubtCount">, 그중 <b class="text-amber-800">확인 필요 {{ doubtCount }}건</b></template><template v-if="noMinutesCount">, <b class="text-red-700">운동 시간 입력 필요 {{ noMinutesCount }}건</b></template>.
          시간이 빈 행은 "어제·목요일·오전에"처럼 날짜만 알 수 있는 경우입니다.
        </p>
        <!-- Per-member tally check -->
        <div v-if="tallyChips.length" class="flex flex-wrap items-center gap-1.5">
          <span v-for="c in tallyChips" :key="c.id" class="badge" :class="c.ok ? 'badge-gray' : 'badge-amber'" title="선택한 기록 / 마지막 집계표 횟수">{{ c.name }} {{ c.selected }}/{{ c.tally }}</span>
          <span class="text-xs text-gray-500">선택 / 집계표(마지막 복붙)</span>
        </div>
      </div>
    </template>

    <!-- Step 1: file -->
    <template v-if="!rows">
      <label
        class="flex flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-dashed py-14 px-6 cursor-pointer text-center transition-colors"
        :class="isDragging ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 bg-white/60 hover:border-indigo-300'"
        @dragover.prevent="isDragging = true" @dragleave.prevent="isDragging = false" @drop.prevent="onDrop"
      >
        <i class="ph text-[color:var(--accent)] text-5xl leading-none" :class="isParsing ? 'ph-spinner animate-spin' : 'ph-file-csv'" aria-hidden="true"></i>
        <span class="font-bold">{{ isParsing ? '대화를 분석하는 중...' : '카카오톡 대화 내보내기 파일(.csv)을 선택하거나 끌어다 놓으세요' }}</span>
        <span class="note">이 주차에 보낸 메시지만 봅니다. 파일은 서버로 올라가지 않고, 검수한 기록만 등록됩니다.</span>
        <input type="file" accept=".csv,text/csv" class="sr-only" @change="onFile" />
      </label>
      <p v-if="parseError" class="mt-4 text-sm font-bold text-red-700 text-center">{{ parseError }}</p>
    </template>

    <!-- Step 2: review -->
    <template v-else>
      <div class="cols hidden md:grid md:grid-cols-[2.25rem_8rem_7.25rem_4.75rem_7.5rem_4rem_minmax(0,1fr)] gap-3 !px-4 pb-2">
        <div>등록</div><div>회원</div><div>날짜</div><div>시간</div><div>운동</div><div>분</div><div>원본 메시지</div>
      </div>
      <div class="group-box list">
        <div v-for="row in rows" :key="row.id" class="px-4 py-3 grid grid-cols-2 md:grid-cols-[2.25rem_8rem_7.25rem_4.75rem_7.5rem_4rem_minmax(0,1fr)] md:items-center gap-2 md:gap-3">
          <label class="col-span-2 md:col-span-1 min-h-[36px] flex items-center gap-2 cursor-pointer">
            <input type="checkbox" v-model="row.included" :disabled="row.imported" /><span class="md:sr-only text-[15px]">등록</span>
          </label>
          <div class="min-w-0"><span class="field-label !pb-1 md:hidden">회원</span><AppSelect v-model="row.memberId" :options="[{ value: '', label: `회원 선택 (${row.chatUser})` }, ...memberChoices]" searchable aria-label="회원" class="field field-sm" :class="{ 'is-bad': row.included && !row.memberId, 'opacity-50': !row.included }" /></div>
          <div class="min-w-0"><span class="field-label !pb-1 md:hidden">날짜</span><AppSelect v-model="row.date" :options="weekDates" aria-label="날짜" class="field field-sm" :class="{ 'opacity-50': !row.included }" /></div>
          <div class="min-w-0"><span class="field-label !pb-1 md:hidden">시간</span><TimeInput v-model="row.time" optional aria-label="시간" title="비워 두면 시간 모름" class="field field-sm" :class="{ 'opacity-50': !row.included }" /></div>
          <div class="min-w-0"><span class="field-label !pb-1 md:hidden">운동</span><input v-model.trim="row.type" list="kakao-import-types" placeholder="운동 종류" aria-label="운동 종류" class="field field-sm" :class="{ 'is-bad': row.included && !row.type, 'opacity-50': !row.included }" /></div>
          <div class="min-w-0"><span class="field-label !pb-1 md:hidden">분</span><input type="number" min="1" max="600" v-model.number="row.minutes" placeholder="분" aria-label="운동 시간 (분)" class="field field-sm" :class="{ 'is-bad': row.included && !(row.minutes > 0), 'opacity-50': !row.included }" /></div>
          <div class="col-span-2 md:col-span-1 min-w-0 flex items-center gap-1">
            <div class="min-w-0 flex-1">
              <p class="text-[13px] leading-[18px] break-words line-clamp-2" :title="row.message">{{ row.message }}</p>
              <p class="text-xs text-gray-500 tabular-nums">{{ row.chatUser }} · {{ row.postedAt.slice(5, 16) }}</p>
              <div class="flex flex-wrap gap-1 mt-1">
                <span v-if="row.imported" class="badge badge-gray">등록됨</span>
                <span v-if="row.exists" class="badge badge-gray">같은 일시·운동 있음</span>
                <span v-if="row.sameDay" class="badge badge-amber">같은 날 같은 운동 있음</span>
                <span v-if="row.hintLabel" class="badge badge-blue">날짜 추정: {{ row.hintLabel }}</span>
                <span v-if="row.withName" class="badge badge-violet">함께: {{ row.withName }} 글</span>
                <span v-if="row.photoOnly" class="badge badge-amber">사진만</span>
                <span v-if="!row.memberId" class="badge badge-red">회원 모름</span>
                <span v-if="row.doubt" class="badge badge-amber !whitespace-normal">확인 필요: {{ row.doubt }}</span>
                <span v-if="!(row.minutes > 0)" class="badge badge-red">운동 시간 입력 필요</span>
              </div>
            </div>
            <button type="button" @click="duplicateRow(row)" class="tbtn" title="한 글에 운동이 둘이면 복제해서 나누기" aria-label="한 글에 운동이 둘이면 복제해서 나누기"><i class="ph ph-copy" aria-hidden="true"></i></button>
          </div>
        </div>
        <p v-if="rows.length === 0" class="empty">이 주차에서 찾은 운동 인증이 없습니다.</p>
      </div>
      <datalist id="kakao-import-types"><option v-for="t in typeOptions" :key="t" :value="t" /></datalist>
    </template>

    <template v-if="rows" #footer>
      <div class="flex-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p class="text-[13px]" :class="problemCount ? 'text-red-700' : 'text-gray-500'">{{ selected.length }}건 선택<span v-if="problemCount"> · {{ problemCount }}건은 회원·운동·분을 채워 주세요</span></p>
        <div class="flex gap-2 flex-1 sm:flex-none">
          <button type="button" @click="reset" :disabled="isSaving" class="btn btn-gray flex-1">다른 파일</button>
          <button type="button" @click="submit" :disabled="isSaving || !selected.length || problemCount > 0" class="btn btn-primary flex-1"><i v-if="isSaving" class="ph-bold ph-spinner animate-spin" aria-hidden="true"></i>{{ selected.length }}건 등록</button>
        </div>
      </div>
    </template>
  </AppModal>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import TimeInput from './TimeInput.vue';
import AppModal from './ui/AppModal.vue';
import AppSelect from './ui/AppSelect.vue';
import { WORKOUT_TYPES, addDays, parseChat, sha256 } from '../composables/kakaoChat';

const props = defineProps({ isOpen: Boolean, weekData: { type: Object, required: true } });
const emit = defineEmits(['close']);

const { members, sortedMembers, workoutLogs, workoutRecords } = useStore();
const { alert, confirm } = useDialog();

const rows = ref(null);
const meta = ref({ total: 0, inWeek: 0 });
const tally = ref(null);
const isParsing = ref(false);
const isSaving = ref(false);
const isDragging = ref(false);
const parseError = ref('');

const memberOptions = computed(() => sortedMembers.value);
const memberChoices = computed(() => memberOptions.value.map((m) => ({ value: m.id, label: m.name })));
const typeOptions = computed(() => [...new Set([...WORKOUT_TYPES.map(([t]) => t), ...workoutLogs.value.map(l => l.workout_type).filter(Boolean)])]);
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const weekDates = computed(() => Array.from({ length: 7 }, (_, i) => {
  const value = addDays(props.weekData.start_date, i);
  return { value, label: `${Number(value.slice(5, 7))}/${Number(value.slice(8))} (${WEEKDAY[new Date(`${value}T00:00:00Z`).getUTCDay()]})` };
}).filter(d => d.value <= props.weekData.end_date));

const selected = computed(() => (rows.value || []).filter(r => r.included));
const doubtCount = computed(() => (rows.value || []).filter(r => r.doubt).length);
const noMinutesCount = computed(() => selected.value.filter(r => !(r.minutes > 0)).length);
const problemOf = (r) => !r.memberId || !r.type || !(r.minutes > 0) || !r.date;
const problemCount = computed(() => selected.value.filter(problemOf).length);

const tallyChips = computed(() => {
  if (!tally.value) return [];
  return memberOptions.value
    .filter(m => tally.value[m.id] !== undefined)
    .map(m => {
      const n = selected.value.filter(r => r.memberId === m.id).length;
      return { id: m.id, name: m.name, selected: n, tally: tally.value[m.id], ok: n === tally.value[m.id] };
    });
});

const parseText = async (text) => {
  isParsing.value = true;
  parseError.value = '';
  try {
    const result = await parseChat(text, props.weekData, members.value, workoutLogs.value);
    if (!result.total) throw new Error('카카오톡 대화 내보내기 CSV(Date,User,Message)가 아닌 것 같습니다.');
    rows.value = result.rows;
    meta.value = { total: result.total, inWeek: result.inWeek };
    tally.value = result.tally;
  } catch (err) {
    parseError.value = err.message || String(err);
  } finally {
    isParsing.value = false;
  }
};

const onFile = async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) await parseText(await file.text());
};
const onDrop = async (e) => {
  isDragging.value = false;
  const file = e.dataTransfer.files?.[0];
  if (file) await parseText(await file.text());
};

/** 한 글에 운동이 둘인 경우: 같은 메시지에서 나온 다른 기록이므로 키를 새로 만든다(같은 복제본은 다시 올려도 한 번만). */
const duplicateRow = async (row) => {
  const base = row.parentKey || row.source_key;
  const siblings = rows.value.filter(r => (r.parentKey || r.source_key) === base).length;
  const source_key = await sha256(`${base}#${siblings}`);
  rows.value.splice(rows.value.indexOf(row) + 1, 0, { ...row, id: source_key, source_key, parentKey: base, imported: false, exists: false, sameDay: false, doubt: '', included: true, type: '', minutes: null });
};

const reset = () => { rows.value = null; tally.value = null; parseError.value = ''; };
const close = () => { if (!isSaving.value) { reset(); emit('close'); } };

const refreshStore = () => new Promise((resolve) => {
  google.script.run
    .withSuccessHandler((res) => {
      if (res && res.success) { workoutLogs.value = res.data.workoutLogs; workoutRecords.value = res.data.workoutRecords; }
      resolve();
    })
    .withFailureHandler(() => resolve())
    .apiLoadInitialData();
});

const submit = async () => {
  const list = selected.value;
  const ok = await confirm({ title: '기록 등록', message: `${props.weekData.month}월 ${props.weekData.week_number}주차에 ${list.length}건을 등록할까요? 이미 있는 기록(같은 메시지, 같은 일시·운동)은 건너뜁니다.` });
  if (!ok) return;
  isSaving.value = true;
  google.script.run
    .withSuccessHandler(async (res) => {
      if (res && res.success) {
        await refreshStore();
        isSaving.value = false;
        reset();
        emit('close');
        alert({ title: '등록 완료', message: `${res.data.added.length}건 등록${res.data.skipped ? `, ${res.data.skipped}건은 이미 있어 건너뛰었습니다` : ''}. 주간 횟수도 다시 셌습니다.` });
      } else {
        isSaving.value = false;
        alert({ title: '오류', message: (res && res.message) || '등록하지 못했습니다.', isDanger: true });
      }
    })
    .withFailureHandler(() => {
      isSaving.value = false;
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiImportWorkoutLogs(props.weekData.year, props.weekData.month, props.weekData.week_number, list.map(r => ({
      memberId: r.memberId,
      workout_date: r.time ? `${r.date} ${r.time}` : r.date,
      workout_type: r.type,
      duration_minutes: r.minutes,
      source_key: r.source_key
    })));
};
</script>
