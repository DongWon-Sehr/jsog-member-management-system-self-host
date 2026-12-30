<template>
  <AppModal :open="isOpen" title="알림" backdrop-close @close="emit('close')">
    <div v-if="totalNotificationCount === 0" class="empty">
      <i class="ph ph-bell-slash" aria-hidden="true"></i>확인할 알림이 없습니다.
    </div>

    <div v-else class="space-y-5">
      <section v-if="pendingAdmins.length > 0">
        <p class="field-label">가입 승인 대기 {{ pendingAdmins.length }}</p>
        <div class="group-box list">
          <button type="button" class="row row-tap row-go w-full flex items-center gap-3 text-left" @click="goAdmins">
            <i class="ph-fill ph-user-plus text-[20px] leading-none text-[color:var(--accent)]" aria-hidden="true"></i>
            <div class="min-w-0 flex-1">
              <p class="font-semibold truncate">{{ pendingSummary }}</p>
              <p class="note">로그인 계정에서 승인하거나 거절하세요</p>
            </div>
            <i class="chev ph-bold ph-caret-right" aria-hidden="true"></i>
          </button>
        </div>
      </section>

      <section v-if="unreadAlerts.length > 0">
        <div class="flex items-center justify-between pr-1">
          <p class="field-label">봇 장애 알림 {{ unreadAlerts.length }}</p>
          <button type="button" :disabled="isBusy" @click="markRead(null)" class="text-[13px] font-semibold text-[color:var(--accent)] disabled:opacity-40">모두 읽음</button>
        </div>
        <div class="group-box list">
          <div v-for="a in unreadAlerts" :key="a.id" class="row flex items-start gap-3">
            <i class="ph-fill ph-warning-circle text-[20px] leading-none text-[#d70015] mt-0.5 shrink-0" aria-hidden="true"></i>
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline justify-between gap-2">
                <p class="font-semibold break-words">{{ a.title }}</p>
                <span class="note shrink-0 tabular-nums">{{ formatTime(a.timestamp) }}</span>
              </div>
              <p v-if="a.message" class="note mt-0.5 whitespace-pre-wrap break-words">{{ a.message }}</p>
            </div>
            <button type="button" :disabled="isBusy" @click="markRead(a.id)" class="btn btn-gray btn-pill shrink-0 !text-[12px] !px-2.5 !min-h-[28px]">확인</button>
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <button v-if="unreadAlerts.length > 0" type="button" @click="goLogs" class="btn btn-gray grow">시스템 로그</button>
      <button type="button" @click="emit('close')" class="btn btn-gray grow">닫기</button>
    </template>
  </AppModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useGas } from '../composables/useGas';
import { usePush } from '../composables/usePush';
import { useStore } from '../composables/useStore';
import { showToast } from '../composables/useScreenshot';
import AppModal from './ui/AppModal.vue';

const props = defineProps({ isOpen: { type: Boolean, required: true } });
const emit = defineEmits(['close']);
const { call } = useGas();
const { syncBadge } = usePush();
const { currentView, pendingAdmins, unreadAlerts, totalNotificationCount } = useStore();
const isBusy = ref(false);

const pendingSummary = computed(() => {
  const list = pendingAdmins.value;
  if (!list.length) return '';
  return `${list[0]}님${list.length > 1 ? ` 외 ${list.length - 1}명` : ''}이 승인을 기다려요`;
});

const formatTime = (ts) => (ts ? String(ts).slice(5, 16) : '');

watch(() => props.isOpen, (open) => {
  if (open) syncBadge().catch(console.error);
});

const goAdmins = () => {
  currentView.value = 'Admins';
  emit('close');
};

const goLogs = () => {
  currentView.value = 'Logs';
  emit('close');
};

const markRead = async (id) => {
  if (isBusy.value) return;
  isBusy.value = true;
  try {
    await call('apiMarkAlertsRead', id);
    await syncBadge();
    showToast(id ? '알림을 확인했어요' : '모든 장애 알림을 확인했어요');
  } catch (err) {
    console.error(err);
  } finally {
    isBusy.value = false;
  }
};
</script>
