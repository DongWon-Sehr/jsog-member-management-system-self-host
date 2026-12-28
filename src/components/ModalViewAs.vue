<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm" @keydown.esc="emit('close')">
      <div class="absolute inset-0 bg-gray-900/60" @click="emit('close')"></div>
      <div ref="dialog" role="dialog" aria-modal="true" aria-labelledby="view-as-title" tabindex="-1" class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden outline-none break-keep">
        <div class="px-6 py-5 border-b border-gray-100 bg-indigo-50/30 shrink-0">
          <h3 id="view-as-title" class="text-xl font-bold text-gray-900">누구로 볼까요?</h3>
          <p class="mt-1 text-xs font-bold text-gray-500">고른 회원에게 보이는 화면으로 바뀌어요. 저장된 회원 연결은 그대로예요.</p>
        </div>
        <div class="flex-1 overflow-y-auto p-4 grid grid-cols-2 gap-2">
          <button v-for="o in options" :key="o.value" type="button" @click="setTestMode(o.value)" :aria-current="o.current || undefined" class="px-3 py-3 rounded-xl border text-left text-sm font-bold outline-none focus-visible:ring-4 focus-visible:ring-indigo-200" :class="o.current ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-700 hover:bg-gray-50'">
            {{ o.label }}<span v-if="o.note" class="block text-[11px] text-gray-400">{{ o.note }}</span>
          </button>
        </div>
        <div class="p-4 border-t border-gray-100 shrink-0">
          <button type="button" @click="emit('close')" class="w-full py-3 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 font-bold rounded-xl">취소</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref, toRef, watch } from 'vue';
import { useStore } from '../composables/useStore';
import { setTestMode } from '../composables/testMode';
import { useScrollLock } from '../composables/useScrollLock';

const props = defineProps({ isOpen: { type: Boolean, required: true } });
const emit = defineEmits(['close']);
const { sortedMembers, me } = useStore();
useScrollLock(toRef(props, 'isOpen'));

const options = computed(() => [
  ...sortedMembers.value.map((m) => {
    const mine = m.id === me.value?.memberId;
    const note = mine ? (me.value.testMode ? '지금 보는 중' : '내 계정에 연결됨') : m.enabled ? '' : '비활성';
    return { value: m.id, label: m.name, note, current: mine };
  }),
  { value: 'none', label: '연결 안 된 뷰어', note: '회원을 연결하기 전 화면', current: !!me.value?.testMode && !me.value.memberId },
]);

const dialog = ref(null);
watch(() => props.isOpen, async (open) => {
  if (!open) return;
  await nextTick();
  dialog.value?.focus();
});
</script>
