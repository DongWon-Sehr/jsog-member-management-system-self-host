<template>
  <div class="page">
    <PageHeader title="챗봇 설정">
      <button type="button" @click="openGroup(null)" class="btn btn-primary"><i class="ph-bold ph-plus" aria-hidden="true"></i>새 그룹</button>
      <div class="tools glass-capsule">
        <button type="button" @click="fetchGroups" :disabled="isLoading" class="tbtn" title="새로고침" aria-label="새로고침"><i class="ph ph-arrows-clockwise" :class="{ 'animate-spin': isLoading }" aria-hidden="true"></i></button>
      </div>
    </PageHeader>

    <div class="space-y-4">
      <p class="note px-1">
        봇 앱 배치에서 내용을 <b>랜덤 문구</b> 로 고르고 <b>그룹 번호</b> 를 넣으면, 보낼 때마다 그 그룹의 문구 하나를 무작위로 보냅니다.
      </p>
      <div v-if="!isLoading && groups.length === 0" class="group-box empty">그룹이 없습니다. "새 그룹" 으로 만드세요.</div>

      <div v-else class="group-box list">
        <div v-for="g in groups" :key="g.id" @click="openGroup(g)" class="row row-tap flex items-center gap-4">
          <span class="badge badge-accent min-w-[2rem] justify-center">{{ g.id }}</span>
          <div class="flex-1 min-w-0">
            <div class="font-bold truncate">{{ g.name }}</div>
            <div class="note truncate">{{ g.phrases[0] || '문구 없음' }}</div>
          </div>
          <span class="shrink-0 text-gray-500">{{ g.phrases.length }}개</span>
          <i class="chev ph-bold ph-caret-right" aria-hidden="true"></i>
        </div>
      </div>
    </div>

    <ModalPhraseGroup :is-open="editing !== undefined" :group="editing" :is-processing="isSaving" @close="editing = undefined" @save="saveGroup" @delete="removeGroup" />
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useDialog } from '../composables/useDialog';
import PageHeader from '../components/ui/PageHeader.vue';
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
