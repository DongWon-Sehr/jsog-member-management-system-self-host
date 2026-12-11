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
        카카오로 로그인한 사람이 승인 대기에 올라옵니다. 승인하면 <b class="text-gray-600">뷰어</b> (조회만, 회원 이메일·계좌번호는 가려짐)로 들어올 수 있습니다.
      </p>

      <section v-for="group in groups" :key="group.status">
        <h3 class="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-3">{{ group.title }} {{ group.items.length }}</h3>
        <div v-if="group.items.length === 0" class="text-sm font-bold text-gray-300 py-4">없음</div>
        <div class="space-y-3">
          <div v-for="a in group.items" :key="a.kakao_id" class="bg-white px-5 py-4 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
            <img v-if="a.profile_image" :src="a.profile_image" alt="" referrerpolicy="no-referrer" class="h-10 w-10 rounded-full object-cover bg-gray-100 shrink-0" />
            <div v-else class="h-10 w-10 rounded-full bg-gray-100 flex items-center justify-center shrink-0"><i class="ph-bold ph-user text-gray-400"></i></div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="font-black text-gray-900 truncate">{{ a.nickname || '이름 없음' }}</span>
                <span class="px-2 py-0.5 rounded-md text-[10px] font-black" :class="a.role === 'SUPER_ADMIN' ? 'bg-indigo-50 text-indigo-600' : 'bg-gray-100 text-gray-500'">{{ a.role === 'SUPER_ADMIN' ? '슈퍼어드민' : '뷰어' }}</span>
                <span v-if="a.me" class="text-[10px] font-black text-gray-400">(나)</span>
              </div>
              <p class="text-xs font-bold text-gray-400 font-mono mt-0.5">최근 로그인 {{ a.last_login_at }}</p>
            </div>
            <div v-if="!a.me" class="flex gap-2 shrink-0">
              <button v-if="a.status !== 'APPROVED'" @click="setStatus(a, 'APPROVED')" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 active:scale-95 transition-all">승인</button>
              <button v-if="a.status === 'PENDING'" @click="setStatus(a, 'REJECTED')" class="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-500 text-xs font-black hover:bg-gray-50 active:scale-95 transition-all">거절</button>
              <button v-if="a.status === 'APPROVED'" @click="setStatus(a, 'REJECTED')" class="px-3 py-1.5 rounded-xl bg-white border border-red-200 text-red-500 text-xs font-black hover:bg-red-50 active:scale-95 transition-all">해제</button>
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

const { alert, confirm } = useDialog();
const admins = ref([]);
const isLoading = ref(false);

const groups = computed(() => [
  { status: 'PENDING', title: '승인 대기' },
  { status: 'APPROVED', title: '승인됨' },
  { status: 'REJECTED', title: '거절·해제' }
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

const LABELS = { APPROVED: '승인', REJECTED: '거절' };

const setStatus = async (a, status) => {
  const revoke = a.status === 'APPROVED' && status === 'REJECTED';
  const ok = await confirm({
    title: revoke ? '권한 해제' : LABELS[status],
    message: revoke ? `${a.nickname || '이 계정'}의 접근 권한을 해제할까요? 바로 들어올 수 없게 됩니다.` : `${a.nickname || '이 계정'}을(를) ${LABELS[status]}할까요?`,
    isDanger: status === 'REJECTED'
  });
  if (!ok) return;
  google.script.run
    .withSuccessHandler((res) => {
      if (res && res.success) fetchAdmins();
      else alert({ title: '오류', message: (res && res.message) || '변경하지 못했습니다.', isDanger: true });
    })
    .withFailureHandler(() => alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true }))
    .apiSetAdminStatus(a.kakao_id, status);
};

onMounted(fetchAdmins);
</script>
