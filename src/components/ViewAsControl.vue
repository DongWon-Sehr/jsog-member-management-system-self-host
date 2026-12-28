<template>
  <button v-if="isSuperAdmin" type="button" @click="emit('view-as')" aria-haspopup="dialog" title="뷰어로 보기: 고른 회원에게 보이는 화면으로 봅니다" class="view-as justify-center gap-1.5">
    <i class="ph ph-flask text-base" aria-hidden="true"></i><span :class="{ 'sr-only': compact }">뷰어로 보기</span>
  </button>
  <div v-else-if="testMode" class="view-as" :class="{ 'is-compact': compact }">
    <button v-if="me" type="button" @click="emit('view-as')" aria-haspopup="dialog" :aria-label="`${viewingAs} 화면으로 보는 중, 회원 바꾸기`" :title="compact ? `${viewingAs} 화면으로 보는 중. 다른 회원으로 바꿉니다` : '다른 회원으로 바꿉니다'" class="view-as-name">
      <i class="ph ph-eye text-base" aria-hidden="true"></i><span v-if="!compact" class="truncate">{{ viewingAs }}</span><i v-if="!compact" class="ph-bold ph-caret-down text-[11px]" aria-hidden="true"></i>
    </button>
    <button type="button" @click="setTestMode(null)" aria-label="뷰어 보기 종료" title="슈퍼어드민 화면으로 돌아갑니다" class="view-as-end">종료</button>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from '../composables/useStore';
import { hasTestModeCookie, setTestMode } from '../composables/testMode';

defineProps({ compact: Boolean });
const emit = defineEmits(['view-as']);
const { me, isSuperAdmin, isLoading, sortedMembers } = useStore();
// 첫 데이터를 못 받아도 빠져나갈 수 있게, 그때는 쿠키로 본다
const testMode = computed(() => (me.value ? !!me.value.testMode : !isLoading.value && hasTestModeCookie()));
const viewingAs = computed(() => sortedMembers.value.find((m) => m.id === me.value?.memberId)?.name ?? '연결 안 됨');
</script>

<style scoped>
.view-as { display: flex; align-items: center; min-width: 0; height: 36px; padding: 0 12px; border-radius: 9999px; background: var(--fill-3); font-size: 13px; font-weight: 600; white-space: nowrap; color: var(--label); }
div.view-as { padding: 2px; background: var(--accent-tint); color: var(--accent); }
.view-as-name { flex: 1 1 auto; min-width: 0; height: 32px; padding: 0 8px 0 10px; border-radius: 9999px; display: flex; align-items: center; justify-content: center; gap: 5px; }
.view-as-end { flex-shrink: 0; height: 32px; padding: 0 12px; border-radius: 9999px; }
button.view-as-end { background: var(--accent); color: #fff; }
div.view-as.is-compact { flex-direction: column; height: auto; border-radius: 18px; }
.is-compact > button { width: 100%; padding: 0; }
.is-compact > button::before { inset: 0; }
/* 보이는 크기는 36px 이라도 손가락은 44px */
button { position: relative; }
button::before { content: ''; position: absolute; inset: -6px 0; }
</style>
