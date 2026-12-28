<template>
  <AppModal :open="isOpen" :title="form.id ? `그룹 ${form.id}` : '새 그룹'" size="max-w-lg" @close="close">
    <label class="block"><span class="field-label">그룹 이름</span><input v-model="form.name" placeholder="그룹 이름 (예: 동기부여)" class="field" /></label>
    <p class="field-label pt-5">문구 {{ filled }}개</p>
    <div class="space-y-2">
      <div v-for="(p, pi) in form.phrases" :key="pi" class="flex items-center gap-2">
        <span class="w-5 text-right text-[13px] text-gray-400 tabular-nums shrink-0">{{ pi + 1 }}</span>
        <textarea v-model="form.phrases[pi]" rows="2" placeholder="문구" :aria-label="`문구 ${pi + 1}`" class="field"></textarea>
        <button type="button" @click="form.phrases.splice(pi, 1)" class="tbtn" title="문구 삭제" aria-label="문구 삭제"><i class="ph ph-trash" aria-hidden="true"></i></button>
      </div>
    </div>
    <button type="button" @click="form.phrases.push('')" class="btn btn-tint mt-3 ml-7"><i class="ph-bold ph-plus" aria-hidden="true"></i>문구 추가</button>
    <template #footer>
      <button v-if="form.id" type="button" @click="emit('delete', form.id)" :disabled="isProcessing" class="btn btn-red" title="그룹 삭제" aria-label="그룹 삭제"><i class="ph ph-trash" aria-hidden="true"></i></button>
      <button type="button" @click="close" class="btn btn-gray grow">닫기</button>
      <button type="button" @click="save" :disabled="isProcessing" class="btn btn-primary grow">저장</button>
    </template>
  </AppModal>
</template>

<script setup>
import { reactive, computed, watch } from 'vue';
import AppModal from './ui/AppModal.vue';

const props = defineProps({ isOpen: Boolean, isProcessing: Boolean, group: Object });
const emit = defineEmits(['close', 'save', 'delete']);

const form = reactive({ id: null, name: '', phrases: [] });
const filled = computed(() => form.phrases.filter((p) => p.trim()).length);

const reset = () => {
  form.id = props.group?.id ?? null;
  form.name = props.group?.name ?? '';
  form.phrases = props.group?.phrases?.length ? [...props.group.phrases] : [''];
};
watch(() => props.isOpen, (open) => open && reset(), { immediate: true });

const close = () => emit('close');
const save = () => emit('save', { id: form.id, name: form.name, phrases: [...form.phrases] });
</script>
