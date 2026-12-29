<template>
  <div class="page">
    <PageHeader title="회원 관리">
      <div class="tools glass-capsule">
        <button type="button" @click="fetchAdmins" :disabled="isLoading" class="tbtn" title="새로고침" aria-label="새로고침"><i class="ph ph-arrows-clockwise" :class="{ 'animate-spin': isLoading }" aria-hidden="true"></i></button>
      </div>
      <template #tabs><MemberTabs /></template>
    </PageHeader>

    <div class="space-y-7">
      <p class="note px-1">
        카카오로 로그인한 사람이 승인 대기에 올라옵니다. 승인하면 <b>뷰어</b> (조회만, 회원 이메일·계좌번호는 가려짐)로 들어올 수 있습니다. 회원을 연결하면 그 사람이 리포트에서 자기 기록을 봅니다.
      </p>

      <section v-for="group in groups" :key="group.status">
        <h2 class="px-5 pb-2 text-[13px] leading-[18px] font-bold text-gray-500">{{ group.title }} {{ group.items.length }}</h2>
        <div class="group-box list">
          <p v-if="group.items.length === 0" class="row flex items-center note">없음</p>
          <!-- 휴대폰에서는 회원 연결과 버튼이 이름 아랫줄로 간다. 넓은 화면은 버튼을 왼쪽에 두어 회원 연결 칸이 모든 행에서 맞는다 -->
          <div v-for="a in group.items" :key="a.kakao_id" class="row flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2">
            <AppAvatar :src="a.profile_image" class="h-10 w-10 text-lg" />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-x-2">
                <span class="font-bold truncate">{{ nameOf(a) }}</span>
                <span class="badge" :class="a.role === 'SUPER_ADMIN' ? 'badge-accent' : 'badge-gray'">{{ a.role === 'SUPER_ADMIN' ? '슈퍼어드민' : '뷰어' }}</span>
                <span v-if="a.me" class="shrink-0 note">나</span>
              </div>
              <p class="note"><span v-if="a.nickname && a.nickname !== nameOf(a)" class="block sm:inline truncate">카카오 {{ a.nickname }}<span class="hidden sm:inline"> · </span></span><span class="whitespace-nowrap">최근 로그인 {{ a.last_login_at.slice(0, 10) }}<span class="hidden min-[360px]:inline">{{ a.last_login_at.slice(10, 16) }}</span></span></p>
            </div>
            <AppMenu :items="menuOf(a)" :label="`${nameOf(a)} 계정 메뉴`" class="sm:order-last -mr-2" :class="{ invisible: !menuOf(a).length }" />
            <div class="w-full sm:w-auto min-[360px]:pl-[52px] sm:pl-0 flex sm:flex-row-reverse items-center gap-2">
              <AppSelect v-model="a.member_id" @change="saveMember(a)" :options="memberOptions(a)" :disabled="isSaving" searchable :aria-label="`${nameOf(a)} 계정에 연결된 회원`" class="pill-pick" />
              <template v-if="a.status !== 'APPROVED'">
                <button v-if="a.status === 'PENDING'" type="button" @click="setStatus(a, 'REJECTED')" class="btn btn-gray btn-pill order-1 sm:order-none">거절</button>
                <button type="button" @click="setStatus(a, 'APPROVED')" class="btn btn-primary btn-pill">승인</button>
              </template>
            </div>
          </div>
        </div>
      </section>
    </div>
    <ModalAccount :isOpen="!!editing" :account="editing" @close="editing = null" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useDialog } from '../composables/useDialog';
import { showToast } from '../composables/useScreenshot';
import { useStore } from '../composables/useStore';
import { usePush } from '../composables/usePush';
import AppAvatar from '../components/ui/AppAvatar.vue';
import AppMenu from '../components/ui/AppMenu.vue';
import ModalAccount from '../components/ModalAccount.vue';
import AppSelect from '../components/ui/AppSelect.vue';
import MemberTabs from '../components/MemberTabs.vue';
import PageHeader from '../components/ui/PageHeader.vue';

const { alert, confirm } = useDialog();
const { sortedMembers, memberMap, me } = useStore();
const admins = ref([]);
const isLoading = ref(false);
const isSaving = ref(false);
const editing = ref(null);
const { syncBadge } = usePush();

// 승인된 계정에 회원이 연결돼 있으면 회원 이름을 쓰고 고칠 수 없다(대기 중에 골라 둔 회원은 아직 연결 전)
const linkedName = (a) => (a.status === 'APPROVED' && memberMap.value[a.member_id]?.name) || '';
const nameOf = (a) => linkedName(a) || a.name || a.nickname || '이름 없음';
const menuOf = (a) => [
  ...(linkedName(a) ? [] : [{ label: '이름 수정', icon: 'ph-pencil-simple', run: () => { editing.value = a; } }]),
  ...(a.status === 'APPROVED' && !a.me ? [{ label: '비활성화', icon: 'ph-prohibit', danger: true, run: () => setStatus(a, 'REJECTED') }] : []),
];
// 마이페이지에서 고친 이름을 목록에도
watch(() => me.value?.name, (name) => {
  const mine = admins.value.find((a) => a.me);
  if (mine) mine.name = name;
});

const groups = computed(() => [
  { status: 'PENDING', title: '승인 대기' },
  { status: 'APPROVED', title: '승인됨' },
  { status: 'REJECTED', title: '거절·비활성' }
].map(g => ({ ...g, items: admins.value.filter(a => a.status === g.status) })));

const fetchAdmins = () => {
  isLoading.value = true;
  google.script.run
    .withSuccessHandler((res) => {
      isLoading.value = false;
      if (res && res.success) admins.value = res.data;
      else alert({ title: '오류', message: (res && res.message) || '목록을 불러오지 못했습니다.', isDanger: true });
    })
    .withFailureHandler(() => {
      isLoading.value = false;
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiGetAdmins();
};

// 다른 계정에 연결됐거나, 승인 전 다른 계정에 골라 둔 회원
const isTaken = (memberId, account) => admins.value.some((a) => a !== account && a.member_id === memberId);
const memberOptions = (account) => [
  { value: null, label: '연결 안 함' },
  ...sortedMembers.value.map((m) => {
    const taken = isTaken(m.id, account);
    return { value: m.id, label: `${m.name}${m.enabled ? '' : ' (비활성)'}${taken ? ' (다른 계정)' : ''}`, disabled: taken };
  }),
];

/** 승인된 계정은 고르면 바로 저장, 승인 전이면 골라 두었다가 승인할 때 같이 보낸다. */
const saveMember = (a) => {
  if (a.status !== 'APPROVED') return;
  isSaving.value = true;
  const fail = (message) => {
    isSaving.value = false;
    alert({ title: '오류', message, isDanger: true });
    fetchAdmins();
  };
  google.script.run
    .withSuccessHandler((res) => {
      if (!res || !res.success) return fail((res && res.message) || '변경하지 못했습니다.');
      isSaving.value = false;
      showToast(a.member_id ? '회원을 연결했어요' : '회원 연결을 지웠어요');
      if (a.me) me.value.memberId = a.member_id;
    })
    .withFailureHandler(() => fail('서버 요청 중 오류가 발생했습니다.'))
    .apiSetAdminMember(a.kakao_id, a.member_id);
};

const LABELS = { APPROVED: '승인', REJECTED: '거절' };

const setStatus = async (a, status) => {
  const revoke = a.status === 'APPROVED' && status === 'REJECTED';
  const name = nameOf(a);
  const memberId = a.member_id;
  const member = sortedMembers.value.find((m) => m.id === memberId);
  const ok = await confirm({
    title: revoke ? '계정 비활성화' : LABELS[status],
    message: revoke ? `${name} 계정을 비활성화할까요? 바로 들어올 수 없게 되고 회원 연결이 지워집니다. 계정은 삭제되지 않으며 나중에 다시 승인할 수 있습니다.`
      : status === 'APPROVED' ? `${name}을(를) ${member ? `회원 ${member.name}에 연결해` : '회원 연결 없이'} 승인할까요?`
      : `${name}을(를) 거절할까요?`,
    isDanger: status === 'REJECTED'
  });
  if (!ok) return;
  google.script.run
    .withSuccessHandler((res) => {
      // 다시 불러오지 않는다: 다른 대기 계정에 골라 둔 회원이 지워진다
      if (res && res.success) {
        Object.assign(a, { status, member_id: status === 'APPROVED' ? memberId : null });
        syncBadge().catch(console.error);
      }
      else alert({ title: '오류', message: (res && res.message) || '변경하지 못했습니다.', isDanger: true });
    })
    .withFailureHandler(() => alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true }))
    .apiSetAdminStatus(a.kakao_id, status, memberId);
};

onMounted(fetchAdmins);
</script>
