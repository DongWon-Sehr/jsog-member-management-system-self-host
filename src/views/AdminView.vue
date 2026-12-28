<template>
  <div class="space-y-0 pb-6">
    <div class="sticky top-28 md:top-16 z-30 bg-white">
      <div class="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-indigo-50/30 rounded-t-3xl border-t border-x border-gray-100 gap-4">
        <div class="flex items-center gap-3">
          <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl shadow-sm">
            <i class="ph-bold ph-user-gear text-xl"></i>
          </div>
          <h2 class="text-xl font-black text-gray-900 tracking-tight">관리자</h2>
        </div>
        <button @click="fetchAdmins" :disabled="isLoading" class="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-all shadow-sm active:scale-95 disabled:opacity-50 shrink-0" title="새로고침">
          <i class="ph-bold ph-arrows-clockwise text-gray-500 text-xl" :class="{ 'animate-spin': isLoading }"></i>
        </button>
      </div>
    </div>

    <div class="bg-gray-50/50 border-x border-b border-gray-100 rounded-b-3xl overflow-hidden min-h-[400px] px-6 py-6 space-y-8">
      <p class="text-xs font-bold text-gray-400 leading-relaxed">
        카카오로 로그인한 사람이 승인 대기에 올라옵니다. 승인하면 <b class="text-gray-600">뷰어</b> (조회만, 회원 이메일·계좌번호는 가려짐)로 들어올 수 있습니다. 회원을 연결하면 그 사람이 리포트에서 자기 기록을 봅니다.
      </p>

      <section v-for="group in groups" :key="group.status">
        <h3 class="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-3">{{ group.title }} {{ group.items.length }}</h3>
        <div v-if="group.items.length === 0" class="text-sm font-bold text-gray-300 py-4">없음</div>
        <div class="space-y-3">
          <!-- 넓은 화면은 모든 행의 칸이 세로로도 맞게 폭을 고정한다. 좁으면 회원 연결이, 휴대폰에서는 버튼까지 아랫줄로 간다 -->
          <div v-for="a in group.items" :key="a.kakao_id" class="bg-white px-5 py-4 rounded-2xl border border-gray-100 shadow-sm flex flex-wrap lg:flex-nowrap items-center gap-x-4 gap-y-3">
            <img v-if="a.profile_image" :src="a.profile_image" alt="" referrerpolicy="no-referrer" class="h-10 w-10 rounded-full object-cover bg-gray-100 shrink-0" />
            <div v-else class="h-10 w-10 rounded-full bg-gray-100 flex items-center justify-center shrink-0"><i class="ph-bold ph-user text-gray-400"></i></div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-x-2">
                <span class="font-black text-gray-900 truncate">{{ a.nickname || '이름 없음' }}</span>
                <span class="shrink-0 px-2 py-0.5 rounded-md text-[10px] font-black" :class="a.role === 'SUPER_ADMIN' ? 'bg-indigo-50 text-indigo-600' : 'bg-gray-100 text-gray-500'">{{ a.role === 'SUPER_ADMIN' ? '슈퍼어드민' : '뷰어' }}</span>
                <span v-if="a.me" class="shrink-0 text-[10px] font-black text-gray-400">나</span>
              </div>
              <p class="text-xs font-bold text-gray-400 mt-0.5">최근 로그인 {{ a.last_login_at }}</p>
            </div>
            <label class="order-last w-full lg:order-none lg:w-72 lg:shrink-0 flex items-center gap-3">
              <span role="status" class="shrink-0 w-16 text-xs font-black" :class="savedId === a.kakao_id ? 'text-emerald-600' : 'text-gray-400'">{{ savedId === a.kakao_id ? '저장됨' : '연결된 회원' }}</span>
              <select v-model="a.member_id" @change="saveMember(a)" :disabled="isSaving" :aria-label="`${a.nickname || '이름 없음'} 계정에 연결된 회원`" class="min-w-0 flex-1 h-10 bg-white border border-gray-200 rounded-xl px-3 text-sm text-gray-700 font-bold outline-none cursor-pointer focus:border-indigo-500 disabled:opacity-50">
                <option :value="null">연결 안 함</option>
                <option v-for="m in sortedMembers" :key="m.id" :value="m.id" :disabled="isTaken(m.id, a)">{{ m.name }}{{ m.enabled ? '' : ' (비활성)' }}{{ isTaken(m.id, a) ? ' (다른 계정)' : '' }}</option>
              </select>
            </label>
            <div class="order-last sm:order-none w-full sm:w-auto lg:w-28 flex justify-end gap-2 shrink-0" :class="{ 'hidden lg:flex': a.me }">
              <template v-if="!a.me">
                <button v-if="a.status !== 'APPROVED'" @click="setStatus(a, 'APPROVED')" class="flex-1 sm:flex-none h-10 px-3 rounded-xl bg-indigo-600 text-white text-xs font-black whitespace-nowrap hover:bg-indigo-700 active:scale-95 transition-all">승인</button>
                <button v-if="a.status === 'PENDING'" @click="setStatus(a, 'REJECTED')" class="flex-1 sm:flex-none h-10 px-3 rounded-xl bg-white border border-gray-200 text-gray-500 text-xs font-black whitespace-nowrap hover:bg-gray-50 active:scale-95 transition-all">거절</button>
                <button v-if="a.status === 'APPROVED'" @click="setStatus(a, 'REJECTED')" class="flex-1 sm:flex-none h-10 px-3 rounded-xl bg-white border border-red-200 text-red-500 text-xs font-black whitespace-nowrap hover:bg-red-50 active:scale-95 transition-all">비활성화</button>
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
