<template>
  <!-- account 가 있으면 그 계정의 이름 수정(슈퍼어드민), 없으면 마이페이지 -->
  <AppModal :open="isOpen" :title="account ? '이름 수정' : '마이페이지'" :backdrop-close="!account" @close="emit('close')">
    <form v-if="target && canRename" :id="formId" class="space-y-5 pb-5" @submit.prevent="save">
      <div v-if="account" class="flex items-center gap-3 px-1">
        <AppAvatar :src="account.profile_image" class="h-14 w-14 text-2xl" />
        <p class="min-w-0 font-bold truncate">{{ savedName || '이름 없음' }}</p>
      </div>
      <label class="block">
        <span class="field-label">이름</span>
        <input v-model="name" type="text" maxlength="20" placeholder="이름" autocomplete="off" class="field" />
      </label>
    </form>
    <template v-if="!account">
      <div class="group-box list">
        <template v-if="me">
          <!-- 회원이 연결된 계정은 회원 이름을 그대로 쓴다. 고칠 수 있으면 위 입력칸에 이름이 있다 -->
          <div v-if="!canRename" class="row flex items-center justify-between gap-4"><span class="shrink-0">이름</span><span class="note truncate">{{ savedName }}</span></div>
          <div class="row flex items-center justify-between gap-4"><span>권한</span><span class="note">{{ me.role === 'SUPER_ADMIN' ? '슈퍼어드민' : '뷰어' }}</span></div>
          <div v-if="isSuperAdmin" class="row flex items-center justify-between gap-4">
            <div>
              <p>관리자 알림</p>
              <p class="note">{{ PUSH_NOTES[pushState] }}</p>
            </div>
            <button type="button" role="switch" :aria-checked="pushState === 'on'" aria-label="관리자 알림" :disabled="isPushBusy || pushState === 'unsupported' || pushState === 'denied'" @click="togglePush" class="switch disabled:opacity-40"></button>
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
      <button v-if="target && canRename" type="submit" :form="formId" :disabled="isSaving || !name.trim() || name.trim() === savedName" class="btn btn-primary grow">저장하기</button>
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
const { me, isSuperAdmin, myName } = useStore();
const { alert, confirm } = useDialog();
const { call } = useGas();
const { pushState, checkPush, enablePush, disablePush } = usePush();

// Injected from package.json at build time by vite.config.js
const appVersion = __APP_VERSION__;
const formId = useId();
const target = computed(() => props.account ?? me.value);
const savedName = computed(() => (props.account ? props.account.name || props.account.nickname : myName.value));
const canRename = computed(() => !!props.account || !me.value?.memberId);
const name = ref('');
const isSaving = ref(false);
const isPushBusy = ref(false);
const PUSH_NOTES = {
  on: '가입 신청·봇 장애를 이 기기로 알려 드려요',
  off: '새 가입 신청이나 봇 장애가 오면 이 기기로 알려 드려요',
  denied: '알림이 차단돼 있어요. 기기 설정에서 허용해 주세요',
  unsupported: '홈 화면에 추가한 앱에서 켤 수 있어요',
};

watch(() => props.isOpen, (open) => {
  if (!open) return;
  name.value = savedName.value;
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
