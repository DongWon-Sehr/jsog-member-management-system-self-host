<template>
  <div class="page">
    <PageHeader title="시스템 로그" collapse-key="logs">
      <SearchField v-model="searchQuery" placeholder="액션 검색" />
      <AppSelect v-model="statusFilter" :options="STATUS_OPTIONS" aria-label="상태" class="pop-btn glass-capsule" />
      <div class="tools glass-capsule">
        <button type="button" @click="fetchLogs" :disabled="isLoading" class="tbtn" title="로그 새로고침" aria-label="로그 새로고침"><i class="ph ph-arrows-clockwise" :class="{ 'animate-spin': isLoading }" aria-hidden="true"></i></button>
      </div>
      <template #below>
        <div class="cols row-go hidden md:grid grid-cols-12 gap-4">
          <div class="col-span-3">발생 일시</div>
          <div class="col-span-3">액션 유형</div>
          <div class="col-span-6">상세 내용</div>
        </div>
      </template>
    </PageHeader>

    <div class="group-box list">
      <div v-if="isLoading && filteredLogs.length === 0" class="empty"><i class="ph ph-spinner animate-spin" aria-hidden="true"></i>로그를 불러오는 중입니다...</div>
      <template v-else>
        <div v-for="log in filteredLogs" :key="log.id" @click="showLogDetail(log)" class="row row-tap row-go grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-12 items-center gap-x-4 gap-y-1">
          <div class="md:col-span-3 order-2 md:order-none text-gray-500 tabular-nums text-[13px] md:text-[length:inherit]">{{ formatFullDate(log.timestamp) }}</div>
          <div class="md:col-span-3 min-w-0"><span class="badge max-w-full" :class="getActionClass(log.action)"><span class="truncate">{{ log.action }}</span></span></div>
          <div class="order-3 md:order-none col-span-2 md:col-span-6 min-w-0 truncate text-gray-600">{{ log.details || '-' }}</div>
          <i class="chev ph-bold ph-caret-right" aria-hidden="true"></i>
        </div>
        <div v-if="filteredLogs.length === 0" class="empty"><i class="ph ph-terminal-window" aria-hidden="true"></i>기록이 없습니다.</div>
      </template>
    </div>

    <AppModal :open="!!detailLog" title="로그 상세 정보" size="max-w-2xl" @close="detailLog = null">
      <template v-if="detailLog">
        <dl class="group-box list">
          <div class="row flex items-center justify-between gap-4"><dt class="shrink-0 text-gray-500">발생 시각</dt><dd class="text-right">{{ detailLog.timestamp }}</dd></div>
          <div class="row flex items-center justify-between gap-4"><dt class="shrink-0 text-gray-500">액션 유형</dt><dd class="text-right font-bold break-all">{{ detailLog.action }}</dd></div>
        </dl>
        <p class="field-label pt-5">상세 데이터 (JSON)</p>
        <pre class="group-box p-4 text-[13px] leading-relaxed whitespace-pre-wrap break-all" style="font-family: var(--font-code)">{{ formatJson(detailLog.details) }}</pre>
      </template>
      <template #footer><button type="button" @click="detailLog = null" class="btn btn-gray grow">닫기</button></template>
    </AppModal>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import AppModal from '../components/ui/AppModal.vue';
import AppSelect from '../components/ui/AppSelect.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import SearchField from '../components/ui/SearchField.vue';
import { downloadCsvFile, todayStamp } from '../composables/useCsv';

const { systemLogs: logs } = useStore();
const { alert } = useDialog();

const isLoading = ref(false);
const detailLog = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const STATUS_OPTIONS = [
  { value: 'all', label: '전체 상태' },
  { value: 'success', label: '성공 (Success)' },
  { value: 'error', label: '오류 (Error)' },
];

const filteredLogs = computed(() => {
  let list = [...logs.value];

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim();
    list = list.filter(l => (l.action || '').toLowerCase().includes(q));
  }

  if (statusFilter.value === 'success') {
    list = list.filter(l => !l.action.toUpperCase().includes('ERROR'));
  } else if (statusFilter.value === 'error') {
    list = list.filter(l => l.action.toUpperCase().includes('ERROR'));
  }

  return list;
});

const fetchLogs = () => {
  isLoading.value = true;
  google.script.run
    .withSuccessHandler((res) => {
      isLoading.value = false;
      if (res && res.success) {
        logs.value = res.data;
      } else {
        alert({ title: '오류', message: '로그를 불러오는데 실패했습니다.', isDanger: true });
      }
    })
    .withFailureHandler((err) => {
      isLoading.value = false;
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiGetRecentLogs(50);
};

const showLogDetail = (log) => {
  detailLog.value = log;
};

const downloadCsv = () => {
  const data = filteredLogs.value;
  if (data.length === 0) return;

  const headers = ['발생일시', '액션유형', '상세내용'];
  const rows = data.map(l => [
    l.timestamp,
    l.action,
    l.details || ''
  ]);

  downloadCsvFile(`system_logs_${todayStamp()}.csv`, headers, rows);
};

const getActionClass = (action) => {
  if (!action) return 'badge-gray';
  const a = action.toUpperCase();
  if (a.includes('ERROR')) return 'badge-red';
  if (a.includes('ADD') || a.includes('BATCH')) return 'badge-green';
  if (a.includes('WEBHOOK')) return 'badge-amber';
  return 'badge-blue';
};

const formatFullDate = (ts) => {
  if (!ts) return '-';
  const parts = ts.split(' ');
  if (parts.length < 2) return ts;
  return parts[0].slice(5) + ' ' + parts[1].slice(0, 8);
};

const formatJson = (details) => {
  if (!details) return '-';
  try {
    const obj = JSON.parse(details);
    return JSON.stringify(obj, null, 2);
  } catch (e) {
    return details;
  }
};

onMounted(fetchLogs);
</script>
