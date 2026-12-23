<template>
  <Teleport to="body">
    <transition name="modal-fade">
      <div v-if="isOpen" class="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm">
        <div class="absolute inset-0 bg-gray-900/60"></div>

        <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
          <div class="flex items-center gap-3 px-6 py-5 border-b border-gray-100 bg-indigo-50/30">
            <span class="px-2.5 py-1 rounded-lg text-xs font-black shrink-0" :class="form.id ? 'bg-indigo-100 text-indigo-600' : 'bg-gray-100 text-gray-400'">{{ form.id || '새 그룹' }}</span>
            <input v-model="form.name" placeholder="그룹 이름 (예: 동기부여)" class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 text-base font-bold focus:outline-none focus:border-indigo-400" />
          </div>

          <div class="flex-1 overflow-y-auto px-6 py-5 space-y-2">
            <div class="text-xs font-black text-gray-400 ml-1">문구 {{ filled }}개</div>
            <div v-for="(p, pi) in form.phrases" :key="pi" class="flex items-start gap-2">
              <span class="w-6 pt-2.5 text-right text-xs font-black text-gray-300 shrink-0">{{ pi + 1 }}</span>
              <textarea v-model="form.phrases[pi]" rows="2" placeholder="문구" class="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-indigo-400 resize-none"></textarea>
              <button @click="form.phrases.splice(pi, 1)" class="p-2 pt-2.5 text-gray-300 hover:text-red-500" title="문구 삭제"><i class="ph-bold ph-trash"></i></button>
            </div>
            <button @click="form.phrases.push('')" class="ml-8 px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-600 text-xs font-black hover:bg-gray-50 active:scale-95 transition-all">+ 문구 추가</button>
          </div>

          <div class="px-6 py-5 bg-gray-50/50 border-t border-gray-100 flex gap-3">
            <button v-if="form.id" @click="emit('delete', form.id)" :disabled="isProcessing" class="px-4 py-3.5 bg-white border border-red-200 text-red-500 rounded-2xl font-black shadow-sm hover:bg-red-50 transition-all active:scale-95 disabled:opacity-50" title="그룹 삭제">
              <i class="ph-bold ph-trash text-lg"></i>
            </button>
            <button @click="close" class="flex-1 py-3.5 bg-white border border-gray-200 text-gray-600 rounded-2xl font-black shadow-sm hover:bg-gray-100 transition-all active:scale-95">닫기</button>
            <button @click="save" :disabled="isProcessing" class="flex-1 py-3.5 bg-indigo-600 text-white rounded-2xl font-black shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all active:scale-95 disabled:opacity-50">저장</button>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { reactive, computed, watch, toRef, onMounted, onUnmounted } from 'vue';
import { useScrollLock } from '../composables/useScrollLock';

const props = defineProps({ isOpen: Boolean, isProcessing: Boolean, group: Object });
const emit = defineEmits(['close', 'save', 'delete']);
useScrollLock(toRef(props, 'isOpen'));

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

const onEsc = (e) => e.key === 'Escape' && props.isOpen && close();
onMounted(() => window.addEventListener('keydown', onEsc));
onUnmounted(() => window.removeEventListener('keydown', onEsc));
</script>

<style scoped>
.modal-fade-enter-active, .modal-fade-leave-active { transition: all 0.3s ease; }
.modal-fade-enter-from, .modal-fade-leave-to { opacity: 0; transform: scale(0.95); }
</style>
