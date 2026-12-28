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
          <!-- 넓은 화면은 모든 행의 칸이 세로로도 맞게 폭을 고정한다. 좁으면 회원 연결이, 휴대폰에서는 버튼까지 아랫줄로 간다 -->
          <div v-for="a in group.items" :key="a.kakao_id" class="row flex flex-wrap xl:flex-nowrap items-center gap-x-4 gap-y-3">
            <img v-if="a.profile_image" :src="a.profile_image" alt="" referrerpolicy="no-referrer" class="h-10 w-10 rounded-full object-cover bg-gray-100 shrink-0" />
            <div v-else class="h-10 w-10 rounded-full bg-gray-100 flex items-center justify-center shrink-0"><i class="ph-fill ph-user text-lg leading-none text-gray-300" aria-hidden="true"></i></div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-x-2">
                <span class="font-bold truncate">{{ a.nickname || '이름 없음' }}</span>
                <span class="badge" :class="a.role === 'SUPER_ADMIN' ? 'badge-accent' : 'badge-gray'">{{ a.role === 'SUPER_ADMIN' ? '슈퍼어드민' : '뷰어' }}</span>
                <span v-if="a.me" class="shrink-0 note">나</span>
              </div>
              <p class="note">최근 로그인 {{ a.last_login_at }}</p>
            </div>
            <div class="order-last w-full xl:order-none xl:w-80 xl:shrink-0 flex items-center gap-3">
              <span role="status" class="shrink-0 w-[4.75rem] text-[13px]" :class="savedId === a.kakao_id ? 'font-bold text-emerald-700' : 'text-gray-500'">{{ savedId === a.kakao_id ? '저장됨' : '연결된 회원' }}</span>
              <AppSelect v-model="a.member_id" @change="saveMember(a)" :options="memberOptions(a)" :disabled="isSaving" searchable :aria-label="`${a.nickname || '이름 없음'} 계정에 연결된 회원`" class="field flex-1" />
            </div>
            <div class="order-last sm:order-none w-full sm:w-auto xl:w-36 flex justify-end gap-2 shrink-0" :class="{ 'hidden xl:flex': a.me }">
              <template v-if="!a.me">
                <button v-if="a.status !== 'APPROVED'" type="button" @click="setStatus(a, 'APPROVED')" class="btn btn-primary flex-1 sm:flex-none">승인</button>
                <button v-if="a.status === 'PENDING'" type="button" @click="setStatus(a, 'REJECTED')" class="btn btn-gray flex-1 sm:flex-none">거절</button>
                <button v-if="a.status === 'APPROVED'" type="button" @click="setStatus(a, 'REJECTED')" class="btn btn-red flex-1 sm:flex-none">비활성화</button>
              </template>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useDialog } from '../composables/useDialog';
import { useStore } from '../composables/useStore';
import AppSelect from '../components/ui/AppSelect.vue';
import MemberTabs from '../components/MemberTabs.vue';
import PageHeader from '../components/ui/PageHeader.vue';

const { alert, confirm } = useDialog();
const { sortedMembers, me } = useStore();
const admins = ref([]);
const isLoading = ref(false);
const isSaving = ref(false);
const savedId = ref(null);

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
  savedId.value = null;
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
      savedId.value = a.kakao_id;
      if (a.me) me.value.memberId = a.member_id;
    })
    .withFailureHandler(() => fail('서버 요청 중 오류가 발생했습니다.'))
    .apiSetAdminMember(a.kakao_id, a.member_id);
};

const LABELS = { APPROVED: '승인', REJECTED: '거절' };

const setStatus = async (a, status) => {
  const revoke = a.status === 'APPROVED' && status === 'REJECTED';
  const name = a.nickname || '이 계정';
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
      if (res && res.success) Object.assign(a, { status, member_id: status === 'APPROVED' ? memberId : null });
      else alert({ title: '오류', message: (res && res.message) || '변경하지 못했습니다.', isDanger: true });
    })
    .withFailureHandler(() => alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true }))
    .apiSetAdminStatus(a.kakao_id, status, memberId);
};

onMounted(fetchAdmins);
</script>
