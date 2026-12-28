<template>
  <AppModal :open="isOpen" title="누구로 볼까요?" subtitle="고른 회원에게 보이는 화면으로 바뀌어요. 저장된 회원 연결은 그대로예요." backdrop-close @close="emit('close')">
    <div class="group-box list">
      <button v-for="o in options" :key="o.value" type="button" @click="setTestMode(o.value)" :aria-current="o.current || undefined" class="row row-tap w-full flex items-center justify-between gap-3 text-left">
        <span class="min-w-0" :class="{ 'font-bold text-[color:var(--accent)]': o.current }">{{ o.label }}</span>
        <span class="shrink-0 flex items-center gap-2 note">{{ o.note }}<i v-if="o.current" class="ph-bold ph-check text-[color:var(--accent)]" aria-hidden="true"></i></span>
      </button>
    </div>
    <template #footer><button type="button" @click="emit('close')" class="btn btn-gray grow">취소</button></template>
  </AppModal>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from '../composables/useStore';
import { setTestMode } from '../composables/testMode';
import AppModal from './ui/AppModal.vue';

defineProps({ isOpen: { type: Boolean, required: true } });
const emit = defineEmits(['close']);
const { sortedMembers, me } = useStore();

const options = computed(() => [
  ...sortedMembers.value.map((m) => {
    const mine = m.id === me.value?.memberId;
    const note = mine ? (me.value.testMode ? '지금 보는 중' : '내 계정에 연결됨') : m.enabled ? '' : '비활성';
    return { value: m.id, label: m.name, note, current: mine };
  }),
  { value: 'none', label: '연결 안 된 뷰어', note: '회원을 연결하기 전 화면', current: !!me.value?.testMode && !me.value.memberId },
]);
</script>
