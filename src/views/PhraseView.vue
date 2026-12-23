<template>
  <div class="space-y-0 pb-6">
    <div class="sticky top-28 md:top-16 z-30 bg-white">
      <div class="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-indigo-50/30 rounded-t-3xl border-t border-x border-gray-100 gap-4">
        <div class="flex items-center gap-3">
          <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl shadow-sm">
            <i class="ph-bold ph-chat-circle-text text-xl"></i>
          </div>
          <h2 class="text-xl font-black text-gray-900 tracking-tight">챗봇 설정</h2>
        </div>
        <div class="flex gap-2 shrink-0">
          <button @click="openGroup(null)" class="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 active:scale-95 transition-all">새 그룹</button>
          <button @click="fetchGroups" :disabled="isLoading" class="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-all shadow-sm active:scale-95 disabled:opacity-50" title="새로고침">
            <i class="ph-bold ph-arrows-clockwise text-gray-500 text-xl" :class="{ 'animate-spin': isLoading }"></i>
          </button>
        </div>
      </div>
    </div>

    <div class="bg-gray-50/50 border-x border-b border-gray-100 rounded-b-3xl overflow-hidden min-h-[400px] px-6 py-6 space-y-3">
      <p class="text-xs font-bold text-gray-400 leading-relaxed">
        봇 앱 배치에서 내용을 <b class="text-gray-600">랜덤 문구</b> 로 고르고 <b class="text-gray-600">그룹 번호</b> 를 넣으면, 보낼 때마다 그 그룹의 문구 하나를 무작위로 보냅니다.
      </p>
      <div v-if="!isLoading && groups.length === 0" class="text-sm font-bold text-gray-300 py-4">그룹이 없습니다. "새 그룹" 으로 만드세요.</div>

      <div
        v-for="g in groups"
        :key="g.id"
        @click="openGroup(g)"
        class="bg-white px-5 py-4 rounded-2xl border border-gray-100 shadow-sm hover:border-indigo-200 transition-all cursor-pointer group flex items-center gap-4"
      >
        <span class="px-2.5 py-1 rounded-lg text-xs font-black shrink-0 bg-indigo-50 text-indigo-600">{{ g.id }}</span>
        <div class="flex-1 min-w-0">
          <div class="font-bold text-gray-900 truncate">{{ g.name }}</div>
          <div class="text-xs font-medium text-gray-400 truncate">{{ g.phrases[0] || '문구 없음' }}</div>
        </div>
        <span class="text-sm font-black text-gray-500 shrink-0">{{ g.phrases.length }}개</span>
        <i class="ph-bold ph-caret-right text-gray-300 group-hover:text-indigo-400 transition-colors"></i>
      </div>
    </div>

    <ModalPhraseGroup :is-open="editing !== undefined" :group="editing" :is-processing="isSaving" @close="editing = undefined" @save="saveGroup" @delete="removeGroup" />
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useDialog } from '../composables/useDialog';
import ModalPhraseGroup from '../components/ModalPhraseGroup.vue';

const { alert, confirm } = useDialog();
const groups = ref([]);
const isLoading = ref(false);
const isSaving = ref(false);
// undefined = 닫힘, null = 새 그룹
const editing = ref(undefined);

const fail = (res, fallback) => {
  isLoading.value = isSaving.value = false;
  alert({ title: '오류', message: (res && res.message) || fallback, isDanger: true });
};
const run = (name, args, onOk, fallback) =>
  google.script.run
    .withSuccessHandler((res) => (res && res.success ? onOk(res.data) : fail(res, fallback)))
    .withFailureHandler(() => fail(null, '서버 요청 중 오류가 발생했습니다.'))[name](...args);

const fetchGroups = () => {
  isLoading.value = true;
  run('apiGetPhraseGroups', [], (data) => {
    isLoading.value = false;
    groups.value = data.map((g) => ({ id: g.id, name: g.name, phrases: g.phrases.map((p) => p.text) }));
  }, '목록을 불러오지 못했습니다.');
};

const openGroup = (g) => (editing.value = g);

const saveGroup = (form) => {
  if (!form.name.trim()) return alert({ title: '확인', message: '그룹 이름을 입력해 주세요.' });
  const phrases = form.phrases.map((p) => p.trim()).filter(Boolean);
  isSaving.value = true;
  run('apiSavePhraseGroup', [form.id, form.name, phrases], (id) => {
    isSaving.value = false;
    const saved = { id, name: form.name.trim(), phrases };
    const i = groups.value.findIndex((g) => g.id === id);
    if (i < 0) groups.value.push(saved);
    else groups.value[i] = saved;
    editing.value = undefined;
    alert({ title: '저장됨', message: `그룹 ${id} 에 문구 ${phrases.length}개를 저장했습니다.` });
  }, '저장하지 못했습니다.');
};

const removeGroup = async (id) => {
  const g = groups.value.find((x) => x.id === id);
  const ok = await confirm({ title: '그룹 삭제', message: `그룹 ${id} (${g?.name}) 과 문구를 모두 지울까요? 이 그룹을 쓰는 배치는 아무것도 보내지 않게 됩니다.`, isDanger: true });
  if (!ok) return;
  run('apiDeletePhraseGroup', [id], () => {
    groups.value = groups.value.filter((x) => x.id !== id);
    editing.value = undefined;
  }, '삭제하지 못했습니다.');
};

onMounted(fetchGroups);
</script>
