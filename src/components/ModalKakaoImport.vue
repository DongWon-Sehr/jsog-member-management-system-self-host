<template>
  <div v-if="isOpen" class="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] flex items-center justify-center p-2 sm:p-4" @click.self="close">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
      <!-- Header -->
      <div class="px-6 py-5 border-b border-gray-100 bg-indigo-50/30 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl shadow-sm"><i class="ph-bold ph-chat-circle-text text-xl"></i></div>
          <div class="min-w-0">
            <h3 class="text-lg font-black text-gray-900 tracking-tight">카톡으로 가져오기</h3>
            <p class="text-[11px] font-bold text-indigo-500">{{ weekData.month }}월 {{ weekData.week_number }}주차 · {{ weekData.start_date }} ~ {{ weekData.end_date }}</p>
          </div>
        </div>
        <button @click="close" class="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-all" title="닫기"><i class="ph-bold ph-x text-xl"></i></button>
      </div>

      <!-- Step 1: file -->
      <div v-if="!rows" class="p-8 sm:p-12">
        <label
          class="flex flex-col items-center justify-center gap-3 border-2 border-dashed rounded-3xl py-14 px-6 cursor-pointer transition-all text-center"
          :class="isDragging ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:border-indigo-300 hover:bg-gray-50'"
          @dragover.prevent="isDragging = true" @dragleave.prevent="isDragging = false" @drop.prevent="onDrop"
        >
          <i class="ph-bold text-indigo-500 text-4xl" :class="isParsing ? 'ph-spinner animate-spin' : 'ph-file-csv'"></i>
          <span class="font-black text-gray-800">{{ isParsing ? '대화를 분석하는 중...' : '카카오톡 대화 내보내기 파일(.csv)을 선택하거나 끌어다 놓으세요' }}</span>
          <span class="text-xs font-bold text-gray-400 leading-relaxed">이 주차에 보낸 메시지만 봅니다. 파일은 서버로 올라가지 않고, 검수한 기록만 등록됩니다.</span>
          <input type="file" accept=".csv,text/csv" class="hidden" @change="onFile" />
        </label>
        <p v-if="parseError" class="mt-4 text-sm font-bold text-red-500 text-center">{{ parseError }}</p>
      </div>

      <!-- Step 2: review -->
      <template v-else>
        <div class="px-6 pt-4 pb-3 border-b border-gray-100 space-y-3">
          <p class="text-xs font-bold text-gray-500">
            전체 대화 {{ meta.total.toLocaleString() }}건 중 이 주차 {{ meta.inWeek }}건 → 운동 후보 <b class="text-gray-800">{{ rows.length }}</b>건<template v-if="doubtCount">, 그중 <b class="text-amber-700">확인 필요 {{ doubtCount }}건</b></template><template v-if="noMinutesCount">, <b class="text-red-600">운동 시간 입력 필요 {{ noMinutesCount }}건</b></template>.
            <span class="text-gray-400">시간이 빈 행은 "어제·목요일·오전에"처럼 날짜만 알 수 있는 경우입니다.</span>
          </p>
          <!-- Per-member tally check -->
          <div v-if="tallyChips.length" class="flex flex-wrap gap-1.5">
            <span v-for="c in tallyChips" :key="c.id" class="px-2 py-1 rounded-lg text-[11px] font-black border"
              :class="c.ok ? 'bg-white border-gray-200 text-gray-500' : 'bg-amber-50 border-amber-200 text-amber-700'"
              :title="'선택한 기록 / 마지막 집계표 횟수'">
              {{ c.name }} {{ c.selected }}<span class="text-gray-400">/{{ c.tally }}</span>
            </span>
            <span class="text-[10px] font-bold text-gray-400 self-center">선택 / 집계표(마지막 복붙)</span>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto bg-gray-50/50 px-4 sm:px-6 py-4 space-y-2">
          <div class="hidden md:grid md:grid-cols-[2.5rem_8rem_7.5rem_7.5rem_7.5rem_4.5rem_minmax(0,1fr)] gap-3 px-4 py-2 text-[10px] font-black text-gray-400 uppercase tracking-widest">
            <div class=" text-center">등록</div>
            <div class="">회원</div>
            <div class="">날짜</div>
            <div class="">시간</div>
            <div class="">운동</div>
            <div class="">분</div>
            <div class="">원본 메시지</div>
          </div>

          <div v-for="row in rows" :key="row.id"
            class="bg-white rounded-2xl border px-4 py-3 flex flex-col gap-2 md:grid md:grid-cols-[2.5rem_8rem_7.5rem_7.5rem_7.5rem_4.5rem_minmax(0,1fr)] md:items-center md:gap-3 transition-all"
            :class="[row.included ? (problemOf(row) ? 'border-red-300' : 'border-indigo-200') : 'border-gray-100 opacity-60']">
            <label class=" flex items-center gap-2 md:justify-center cursor-pointer">
              <input type="checkbox" v-model="row.included" :disabled="row.imported" class="h-4 w-4 accent-indigo-600" />
              <span class="md:hidden text-xs font-black text-gray-500">등록</span>
            </label>
            <select v-model="row.memberId" class=" px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 outline-none focus:border-indigo-400" :class="{ 'border-red-300': row.included && !row.memberId }">
              <option value="">회원 선택 ({{ row.chatUser }})</option>
              <option v-for="m in memberOptions" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
            <select v-model="row.date" class=" px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 outline-none focus:border-indigo-400">
              <option v-for="d in weekDates" :key="d.value" :value="d.value">{{ d.label }}</option>
            </select>
            <input type="time" v-model="row.time" class=" px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 outline-none focus:border-indigo-400" title="비워 두면 시간 모름" />
            <input v-model.trim="row.type" list="kakao-import-types" placeholder="운동 종류" class=" px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 outline-none focus:border-indigo-400" :class="{ 'border-red-300': row.included && !row.type }" />
            <input type="number" min="1" max="600" v-model.number="row.minutes" placeholder="분" class=" px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 outline-none focus:border-indigo-400" :class="{ 'border-red-300': row.included && !(row.minutes > 0) }" />
            <div class=" min-w-0 flex items-start gap-2">
              <div class="min-w-0 flex-1">
                <p class="text-xs font-medium text-gray-700 break-words line-clamp-2" :title="row.message">{{ row.message }}</p>
                <p class="text-[10px] font-bold text-gray-400 font-mono">{{ row.chatUser }} · {{ row.postedAt.slice(5, 16) }}</p>
                <div class="flex flex-wrap gap-1 mt-1">
                  <span v-if="row.imported" class="badge bg-gray-100 text-gray-500">등록됨</span>
                  <span v-if="row.exists" class="badge bg-gray-100 text-gray-500">같은 일시·운동 있음</span>
                  <span v-if="row.sameDay" class="badge bg-amber-50 text-amber-700">같은 날 같은 운동 있음</span>
                  <span v-if="row.hintLabel" class="badge bg-sky-50 text-sky-700">날짜 추정: {{ row.hintLabel }}</span>
                  <span v-if="row.withName" class="badge bg-violet-50 text-violet-700">함께: {{ row.withName }} 글</span>
                  <span v-if="row.photoOnly" class="badge bg-amber-50 text-amber-700">사진만</span>
                  <span v-if="!row.memberId" class="badge bg-red-50 text-red-600">회원 모름</span>
                  <span v-if="row.doubt" class="badge bg-amber-50 text-amber-700">확인 필요: {{ row.doubt }}</span>
                  <span v-if="!(row.minutes > 0)" class="badge bg-red-50 text-red-600">운동 시간 입력 필요</span>
                </div>
              </div>
              <button @click="duplicateRow(row)" class="p-1.5 text-gray-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg shrink-0" title="한 글에 운동이 둘이면 복제해서 나누기"><i class="ph-bold ph-copy"></i></button>
            </div>
          </div>
          <p v-if="rows.length === 0" class="py-16 text-center text-sm font-bold text-gray-400">이 주차에서 찾은 운동 인증이 없습니다.</p>
          <datalist id="kakao-import-types"><option v-for="t in typeOptions" :key="t" :value="t" /></datalist>
        </div>

        <div class="px-6 py-4 border-t border-gray-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p class="text-xs font-bold" :class="problemCount ? 'text-red-500' : 'text-gray-500'">
            {{ selected.length }}건 선택<span v-if="problemCount"> · {{ problemCount }}건은 회원·운동·분을 채워 주세요</span>
          </p>
          <div class="flex gap-2 justify-end">
            <button @click="reset" :disabled="isSaving" class="px-5 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50">다른 파일</button>
            <button @click="submit" :disabled="isSaving || !selected.length || problemCount > 0" class="px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all disabled:opacity-50 text-sm">
              <i v-if="isSaving" class="ph-bold ph-spinner animate-spin mr-1"></i>{{ selected.length }}건 등록
            </button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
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

<style scoped>
.badge { padding: 1px 6px; border-radius: 6px; font-size: 10px; font-weight: 900; }
</style>
