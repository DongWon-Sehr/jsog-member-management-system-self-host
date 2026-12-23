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
          <button @click="addGroup" class="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 active:scale-95 transition-all">새 그룹</button>
          <button @click="fetchGroups" :disabled="isLoading" class="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-all shadow-sm active:scale-95 disabled:opacity-50" title="새로고침">
            <i class="ph-bold ph-arrows-clockwise text-gray-500 text-xl" :class="{ 'animate-spin': isLoading }"></i>
          </button>
        </div>
      </div>
    </div>

    <div class="bg-gray-50/50 border-x border-b border-gray-100 rounded-b-3xl overflow-hidden min-h-[400px] px-6 py-6 space-y-6">
      <p class="text-xs font-bold text-gray-400 leading-relaxed">
        봇 앱 배치에서 내용을 <b class="text-gray-600">랜덤 문구</b> 로 고르고 <b class="text-gray-600">그룹 번호</b> 를 넣으면, 보낼 때마다 그 그룹의 문구 하나를 무작위로 보냅니다.
      </p>
      <div v-if="!isLoading && groups.length === 0" class="text-sm font-bold text-gray-300 py-4">그룹이 없습니다. "새 그룹" 으로 만드세요.</div>

      <div v-for="(g, gi) in groups" :key="g.key" class="bg-white px-5 py-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
        <div class="flex items-center gap-3">
          <span class="px-2.5 py-1 rounded-lg text-xs font-black shrink-0" :class="g.id ? 'bg-indigo-50 text-indigo-600' : 'bg-gray-100 text-gray-400'">{{ g.id ? `그룹 ${g.id}` : '새 그룹' }}</span>
          <input v-model="g.name" placeholder="그룹 이름 (예: 동기부여)" class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:border-indigo-400" />
        </div>
        <div v-for="(p, pi) in g.phrases" :key="pi" class="flex items-start gap-2">
          <textarea v-model="g.phrases[pi]" rows="2" placeholder="문구" class="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-indigo-400"></textarea>
          <button @click="g.phrases.splice(pi, 1)" class="p-2 text-gray-400 hover:text-red-500" title="문구 삭제"><i class="ph-bold ph-trash"></i></button>
        </div>
        <div class="flex flex-wrap gap-2 justify-between">
          <button @click="g.phrases.push('')" class="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-600 text-xs font-black hover:bg-gray-50 active:scale-95 transition-all">+ 문구 추가</button>
          <div class="flex gap-2">
            <button @click="removeGroup(g, gi)" class="px-3 py-1.5 rounded-xl bg-white border border-red-200 text-red-500 text-xs font-black hover:bg-red-50 active:scale-95 transition-all">그룹 삭제</button>
            <button @click="saveGroup(g)" :disabled="g.saving" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 active:scale-95 transition-all disabled:opacity-50">저장</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useDialog } from '../composables/useDialog';

const { alert, confirm } = useDialog();
const groups = ref([]);
const isLoading = ref(false);
let seq = 0;

const fail = (res, fallback) => alert({ title: '오류', message: (res && res.message) || fallback, isDanger: true });
const run = (name, args, onOk, fallback) =>
  google.script.run
    .withSuccessHandler((res) => (res && res.success ? onOk(res.data) : fail(res, fallback)))
    .withFailureHandler(() => fail(null, '서버 요청 중 오류가 발생했습니다.'))[name](...args);

const fetchGroups = () => {
  isLoading.value = true;
  run('apiGetPhraseGroups', [], (data) => {
    isLoading.value = false;
    groups.value = data.map((g) => ({ key: ++seq, id: g.id, name: g.name, phrases: g.phrases.map((p) => p.text) }));
  }, '목록을 불러오지 못했습니다.');
};

const addGroup = () => groups.value.unshift({ key: ++seq, id: null, name: '', phrases: [''] });

const saveGroup = (g) => {
  if (!g.name.trim()) return alert({ title: '확인', message: '그룹 이름을 입력해 주세요.' });
  g.saving = true;
  run('apiSavePhraseGroup', [g.id, g.name, g.phrases], (id) => {
    g.saving = false;
    g.id = id;
    g.phrases = g.phrases.map((p) => p.trim()).filter(Boolean);
    alert({ title: '저장됨', message: `그룹 ${id} 에 문구 ${g.phrases.length}개를 저장했습니다.` });
  }, '저장하지 못했습니다.');
};

const removeGroup = async (g, gi) => {
  if (!g.id) return groups.value.splice(gi, 1);
  const ok = await confirm({ title: '그룹 삭제', message: `그룹 ${g.id} (${g.name}) 과 문구를 모두 지울까요? 이 그룹을 쓰는 배치는 아무것도 보내지 않게 됩니다.`, isDanger: true });
  if (!ok) return;
  run('apiDeletePhraseGroup', [g.id], () => groups.value.splice(gi, 1), '삭제하지 못했습니다.');
};

onMounted(fetchGroups);
</script>
