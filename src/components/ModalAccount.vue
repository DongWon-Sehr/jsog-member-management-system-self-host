<template>
  <!-- account 가 있으면 그 계정의 이름 수정(슈퍼어드민), 없으면 마이페이지 -->
  <AppModal :open="isOpen" :title="account ? '이름 수정' : '마이페이지'" @close="emit('close')">
    <form v-if="target" :id="formId" class="space-y-5 pb-5" @submit.prevent="save">
      <div class="flex items-center gap-3 px-1">
        <AppAvatar :src="account ? account.profile_image : me.profileImage" class="h-14 w-14 text-2xl" />
        <div class="min-w-0">
          <p class="font-bold truncate">{{ target.name || target.nickname || '이름 없음' }}</p>
          <p class="note truncate">카카오 닉네임 {{ target.nickname || '없음' }}</p>
        </div>
      </div>
      <label class="block">
        <span class="field-label">이름</span>
        <input v-model="name" type="text" maxlength="20" :placeholder="target.nickname" autocomplete="off" class="field" />
        <span class="note block px-1 pt-1.5">비워 두면 카카오 닉네임으로 보여요.</span>
      </label>
    </form>
    <template v-if="!account">
      <div class="group-box list">
        <template v-if="me">
          <div class="row flex items-center justify-between gap-4"><span>권한</span><span class="note">{{ me.role === 'SUPER_ADMIN' ? '슈퍼어드민' : '뷰어' }}</span></div>
          <div class="row flex items-center justify-between gap-4"><span>연결된 회원</span><span class="note truncate">{{ memberMap[me.memberId]?.name ?? '없음' }}</span></div>
          <div v-if="isSuperAdmin" class="row flex items-center justify-between gap-4">
            <div>
              <p>가입 신청 알림</p>
              <p class="note">{{ PUSH_NOTES[pushState] }}</p>
            </div>
            <button type="button" role="switch" :aria-checked="pushState === 'on'" aria-label="가입 신청 알림" :disabled="isPushBusy || pushState === 'unsupported' || pushState === 'denied'" @click="togglePush" class="switch disabled:opacity-40"></button>
          </div>
        </template>
        <form method="post" action="/auth/logout" @submit.prevent="logout">
          <button type="submit" class="row row-tap w-full flex items-center gap-2 text-[#d70015]"><i class="ph-bold ph-power" aria-hidden="true"></i>로그아웃</button>
        </form>
      </div>
      <p class="note text-center pt-4 tabular-nums">버전 {{ appVersion }}</p>
    </template>
    <template #footer>
      <button type="button" @click="emit('close')" class="btn btn-gray grow">닫기</button>
      <button v-if="target" type="submit" :form="formId" :disabled="isSaving || name.trim() === (target?.name || '')" class="btn btn-primary grow">저장하기</button>
    </template>
  </AppModal>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue';
import { useDialog } from '../composables/useDialog';
import { useGas } from '../composables/useGas';
import { usePush } from '../composables/usePush';
import { useStore } from '../composables/useStore';
import { showToast } from '../composables/useScreenshot';
import AppAvatar from './ui/AppAvatar.vue';
import AppModal from './ui/AppModal.vue';

const props = defineProps({ isOpen: { type: Boolean, required: true }, account: { type: Object, default: null } });
const emit = defineEmits(['close']);
const { me, isSuperAdmin, memberMap } = useStore();
const { alert, confirm } = useDialog();
const { call } = useGas();
const { pushState, checkPush, enablePush, disablePush } = usePush();

// Injected from package.json at build time by vite.config.js
const appVersion = __APP_VERSION__;
const formId = useId();
const target = computed(() => props.account ?? me.value);
const name = ref('');
const isSaving = ref(false);
const isPushBusy = ref(false);
const PUSH_NOTES = {
  on: '이 기기로 알려 드려요',
  off: '새 가입 신청이 오면 이 기기로 알려 드려요',
  denied: '알림이 차단돼 있어요. 기기 설정에서 허용해 주세요',
  unsupported: '홈 화면에 추가한 앱에서 켤 수 있어요',
};

watch(() => props.isOpen, (open) => {
  if (!open) return;
  name.value = target.value?.name || '';
  if (!props.account && isSuperAdmin.value) checkPush();
});

const fail = (err) => alert({ title: '오류', message: err.message.replace(/^System Error: Error: /, ''), isDanger: true });

const save = async () => {
  if (isSaving.value) return;
  isSaving.value = true;
  try {
    const { account } = props;
    const saved = account ? await call('apiSetAdminName', account.kakao_id, name.value) : await call('apiSetMyName', name.value);
    if (account) account.name = saved;
    if (!account || account.me) me.value.name = saved;
    showToast('이름을 저장했어요');
    emit('close');
  } catch (err) {
    fail(err);
  } finally {
    isSaving.value = false;
  }
};

const logout = async ({ target: form }) => {
  if (await confirm({ title: '로그아웃', message: '로그아웃할까요?', confirmText: '로그아웃', cancelText: '취소' })) form.submit();
};

const togglePush = async () => {
  isPushBusy.value = true;
  try {
    await (pushState.value === 'on' ? disablePush() : enablePush());
  } catch (err) {
    fail(err);
    await checkPush();
  } finally {
    isPushBusy.value = false;
  }
};
</script>
