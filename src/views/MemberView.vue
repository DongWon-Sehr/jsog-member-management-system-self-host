<template>
  <div class="page">
    <PageHeader title="회원 관리" collapse-key="members">
      <SearchField v-model="searchQuery" placeholder="멤버 이름 검색" />
      <label class="glass-capsule flex items-center gap-2.5 pl-4 pr-2 h-[var(--ctl)] text-[13px] font-medium whitespace-nowrap cursor-pointer">
        비활성 회원 포함
        <button type="button" role="switch" :aria-checked="showDisabled" @click="showDisabled = !showDisabled" class="switch"></button>
      </label>
      <button type="button" @click="openAddModal" class="btn btn-primary"><i class="ph-bold ph-plus" aria-hidden="true"></i>회원 등록</button>
      <div class="tools glass-capsule">
        <button type="button" @click="downloadCsv" :disabled="filteredMembers.length === 0" class="tbtn" title="CSV 다운로드" aria-label="CSV 다운로드"><i class="ph ph-download-simple" aria-hidden="true"></i></button>
      </div>
      <template #tabs><MemberTabs /></template>
      <template #below>
        <div class="cols row-go hidden md:grid grid-cols-12 gap-4">
          <div class="col-span-2">이름</div>
          <div class="col-span-3">이메일</div>
          <div class="col-span-3">환급 계좌</div>
          <div class="col-span-2">상태</div>
          <div class="col-span-2">가입일</div>
        </div>
      </template>
    </PageHeader>

    <div class="group-box list">
      <div
        v-for="member in filteredMembers" :key="member.id" @click="openEditModal(member)"
        class="row row-tap row-go grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-12 items-center gap-x-4 gap-y-0.5" :class="{ 'animate-highlight': recentlyAddedIds.includes(member.id) }"
      >
        <div class="md:col-span-2 min-w-0 font-bold text-[17px] md:text-[length:inherit]">{{ member.name }}</div>
        <div class="col-span-2 md:col-span-3 order-3 md:order-none min-w-0 truncate text-gray-600"><template v-if="member.email">{{ member.email }}</template><span v-else class="text-gray-400"><span class="md:hidden">이메일 </span>미등록</span></div>
        <div class="col-span-2 md:col-span-3 order-4 md:order-none min-w-0 truncate text-gray-600">
          <template v-if="member.bank_type || member.bank_account"><span class="md:block xl:inline-block xl:w-[5.25rem] mr-2 md:mr-0 text-gray-500">{{ member.bank_type || '-' }}</span>{{ member.bank_account || '-' }}</template>
          <span v-else class="text-gray-400"><span class="md:hidden">환급 계좌 </span>미등록</span>
        </div>
        <div class="md:col-span-2 order-2 md:order-none"><span class="badge" :class="member.enabled ? 'badge-accent' : 'badge-gray'">{{ member.enabled ? 'Active' : 'Disabled' }}</span></div>
        <div class="col-span-2 order-5 md:order-none text-gray-600"><span class="md:hidden text-gray-500 mr-2">가입일</span>{{ formatDate(member.joined_at || member.created_at) }}</div>
        <i class="chev ph-bold ph-caret-right" aria-hidden="true"></i>
      </div>
      <div v-if="filteredMembers.length === 0" class="empty"><i class="ph ph-users-three" aria-hidden="true"></i>표시할 회원이 없습니다.</div>
    </div>

    <!-- Member Modal -->
    <ModalMember 
      :is-open="isModalOpen" 
      :member-data="selectedMember" 
      @close="closeModal" 
      @save="handleSaveMember"
    />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import MemberTabs from '../components/MemberTabs.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import SearchField from '../components/ui/SearchField.vue';
import ModalMember from '../components/ModalMember.vue';
import { downloadCsvFile, todayStamp } from '../composables/useCsv';

const { members, sortedMembers } = useStore();
const { alert } = useDialog();

const showDisabled = ref(false);
const searchQuery = ref('');
const isModalOpen = ref(false);
const selectedMember = ref(null);
const recentlyAddedIds = ref([]);

const filteredMembers = computed(() => {
  let list = sortedMembers.value;
  
  if (!showDisabled.value) {
    list = list.filter(m => m.enabled === true || m.enabled === 'TRUE' || m.enabled === 'true');
  }

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim();
    list = list.filter(m => (m.name || '').toLowerCase().includes(q));
  }

  return list;
});

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  return String(dateStr).split(' ')[0];
};

const openAddModal = () => {
  selectedMember.value = null;
  isModalOpen.value = true;
};

const openEditModal = (member) => {
  selectedMember.value = member;
  isModalOpen.value = true;
};

const closeModal = () => {
  isModalOpen.value = false;
};

const downloadCsv = () => {
  const data = filteredMembers.value;
  if (data.length === 0) return;

  const headers = ['이름', '이메일', '은행', '계좌번호', '상태', '가입일'];
  const rows = data.map(m => [
    m.name,
    m.email || '',
    m.bank_type || '',
    m.bank_account || '',
    m.enabled ? '활동' : '비활동',
    formatDate(m.joined_at || m.created_at)
  ]);

  downloadCsvFile(`members_${todayStamp()}.csv`, headers, rows);
};

const handleSaveMember = (formData) => {
  const isEdit = !!formData.id;
  
  if (isEdit) {
    const idx = members.value.findIndex(m => m.id === formData.id);
    if (idx !== -1) {
      const oldMember = { ...members.value[idx] };
      members.value[idx] = {
        ...members.value[idx],
        ...formData,
        joined_at: formData.joinedAt,
        bank_type: formData.bankType,
        bank_account: formData.bankAccount
      };
      
      google.script.run
        .withSuccessHandler(res => {
          if (!res || !res.success) {
            console.error('Edit failed:', res?.message);
            members.value[idx] = oldMember;
            alert({ title: '오류', message: '회원 정보 수정에 실패했습니다.', isDanger: true });
          }
        })
        .withFailureHandler(err => {
          console.error('Edit failed:', err);
          members.value[idx] = oldMember;
          alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
        })
        .apiUpdateMember(formData.id, {
          name: formData.name,
          email: formData.email,
          enabled: formData.enabled,
          joined_at: formData.joinedAt,
          bank_type: formData.bankType,
          bank_account: formData.bankAccount
        });
      closeModal();
    }
  } else {
    const tempId = 'temp-' + Date.now();
    const tempMember = {
      ...formData,
      id: tempId,
      joined_at: formData.joinedAt,
      bank_type: formData.bankType,
      bank_account: formData.bankAccount,
      created_at: new Date().toISOString()
    };
    members.value.unshift(tempMember);
    recentlyAddedIds.value.push(tempId);
    
    setTimeout(() => {
      recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
    }, 2000);
    
    google.script.run
      .withSuccessHandler(res => {
        if (res && res.success) {
          const idx = members.value.findIndex(m => m.id === tempId);
          if (idx !== -1) {
            members.value[idx] = res.data;
            
            // Transfer any active highlight from the temp ID to the server-assigned ID
            const hIdx = recentlyAddedIds.value.indexOf(tempId);
            if (hIdx > -1) {
              recentlyAddedIds.value[hIdx] = res.data.id;
              setTimeout(() => {
                recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== res.data.id);
              }, 2000);
            }
          }
        } else {
          members.value = members.value.filter(m => m.id !== tempId);
          recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
          alert({ title: '오류', message: '회원 등록에 실패했습니다.', isDanger: true });
        }
      })
      .withFailureHandler(err => {
        console.error('Add failed:', err);
        members.value = members.value.filter(m => m.id !== tempId);
        recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
        alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
      })
      .apiAddMember(formData.name, formData.email, {
        joined_at: formData.joinedAt,
        bank_type: formData.bankType,
        bank_account: formData.bankAccount
      });
    closeModal();
  }
};
</script>
