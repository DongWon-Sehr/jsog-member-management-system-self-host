<template>
  <div id="reward-page" class="page">
    <PageHeader title="리워드" collapse-key="rewards">
      <SearchField v-model="searchQuery" placeholder="멤버 이름 검색" />
      <button v-if="isSuperAdmin" type="button" @click="isRecommendationOpen = true" class="btn glass-capsule no-capture"><i class="ph ph-magic-wand" aria-hidden="true"></i>추천 받기</button>
      <button v-if="isSuperAdmin" type="button" @click="openAddModal" class="btn btn-primary no-capture"><i class="ph-bold ph-plus" aria-hidden="true"></i>지급 등록</button>
      <div class="tools glass-capsule">
        <button type="button" @click="fetchRewards" :disabled="isLoading" class="tbtn" title="로그 새로고침" aria-label="로그 새로고침"><i class="ph ph-arrows-clockwise" :class="{ 'animate-spin': isLoading }" aria-hidden="true"></i></button>
        <button type="button" @click="takeScreenshot" :disabled="rewards.length === 0" class="tbtn" title="이미지 복사" aria-label="이미지 복사"><i class="ph" :class="isCapturing ? 'ph-circle-notch animate-spin' : 'ph-camera'" aria-hidden="true"></i></button>
        <button type="button" @click="downloadCsv" :disabled="rewards.length === 0" class="tbtn" title="CSV 다운로드" aria-label="CSV 다운로드"><i class="ph ph-download-simple" aria-hidden="true"></i></button>
      </div>
      <template #below>
        <p v-if="rewards.length > 0" class="note px-1 md:pb-3 tabular-nums">총 지급 건수 <b class="text-gray-900">{{ rewards.length }}건</b><span class="mx-2 text-gray-300">|</span>총 지급액 <b class="text-[color:var(--accent)]">{{ totalRewardAmount.toLocaleString() }}원</b></p>
        <div class="cols row-go hidden md:grid grid-cols-12 gap-4">
          <div class="col-span-2">지급 대상</div>
          <div class="col-span-2">지급 일자</div>
          <div class="col-span-2 text-right lg:pr-6">금액</div>
          <div class="col-span-6">설명</div>
        </div>
      </template>
    </PageHeader>

    <div class="group-box list">
      <div v-if="isLoading && rewards.length === 0" class="empty"><i class="ph ph-spinner animate-spin" aria-hidden="true"></i>데이터를 불러오는 중입니다...</div>
      <template v-else>
        <div
          v-for="reward in sortedRewards" :key="reward.id" @click="openEditModal(reward)"
          class="row row-tap row-go grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-12 items-center gap-x-4 gap-y-0.5" :class="{ 'animate-highlight': recentlyAddedIds.includes(reward.id) }"
        >
          <div class="md:col-span-2 min-w-0 font-bold text-[17px] md:text-[length:inherit]">{{ getMemberName(reward.member_id) }}</div>
          <div class="col-span-2 order-3 md:order-none text-gray-500 text-[13px] md:text-[length:inherit]">{{ reward.reward_date }}</div>
          <div class="md:col-span-2 md:text-right lg:pr-6 whitespace-nowrap font-bold text-[color:var(--accent)]">{{ Number(reward.amount).toLocaleString() }}원</div>
          <div class="col-span-2 md:col-span-6 order-4 md:order-none min-w-0 truncate text-gray-600">{{ reward.description || '-' }}</div>
          <i class="chev ph-bold ph-caret-right no-capture" aria-hidden="true"></i>
        </div>
        <div v-if="sortedRewards.length === 0" class="empty"><i class="ph ph-gift" aria-hidden="true"></i>기록이 없습니다.</div>
      </template>
    </div>

    <!-- Reward Modal -->
    <ModalReward 
      v-if="isModalOpen"
      :is-open="isModalOpen"
      :is-processing="isProcessing"
      :initial-data="prefillData"
      @close="isModalOpen = false"
      @save="handleSaveReward"
      @delete="handleModalDelete"
    />

    <!-- Recommendation Modal -->
    <ModalRewardRecommendation
      v-if="isRecommendationOpen"
      :is-open="isRecommendationOpen"
      @close="isRecommendationOpen = false"
      @select="handleRecommendationSelect"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';
import PageHeader from '../components/ui/PageHeader.vue';
import SearchField from '../components/ui/SearchField.vue';
import ModalReward from '../components/ModalReward.vue';
import ModalRewardRecommendation from '../components/ModalRewardRecommendation.vue';
import { downloadCsvFile, todayStamp } from '../composables/useCsv';
import { useScreenshot } from '../composables/useScreenshot';

const { memberMap, rewards, isSuperAdmin } = useStore();
const { alert, confirm } = useDialog();

const isLoading = ref(false);
const isProcessing = ref(false);
const isModalOpen = ref(false);
const isRecommendationOpen = ref(false);
const prefillData = ref(null);
const searchQuery = ref('');
const recentlyAddedIds = ref([]);

const getMemberName = (id) => memberMap.value[id]?.name || '알 수 없음';

const sortedRewards = computed(() => {
  let list = [...rewards.value];

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim();
    list = list.filter(r => getMemberName(r.member_id).toLowerCase().includes(q));
  }

  return list.sort((a, b) => {
    const dateA = String(a.reward_date || '').split(' ')[0].split('T')[0];
    const dateB = String(b.reward_date || '').split(' ')[0].split('T')[0];
    if (dateA !== dateB) return dateA < dateB ? 1 : -1;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
});

const totalRewardAmount = computed(() => {
  return rewards.value.reduce((sum, r) => sum + Number(r.amount), 0);
});

const fetchRewards = () => {
  isLoading.value = true;
  google.script.run
    .withSuccessHandler((res) => {
      isLoading.value = false;
      if (res && res.success) {
        rewards.value = res.data;
      }
    })
    .withFailureHandler(() => {
      isLoading.value = false;
      alert({ title: '오류', message: '데이터를 불러오는데 실패했습니다.', isDanger: true });
    })
    .apiGetAllRewards();
};

const openAddModal = () => {
  prefillData.value = null;
  isModalOpen.value = true;
};

const openEditModal = (reward) => {
  prefillData.value = {
    id: reward.id,
    memberId: reward.member_id,
    rewardDate: reward.reward_date,
    amount: Number(reward.amount),
    description: reward.description || ''
  };
  isModalOpen.value = true;
};

const handleRecommendationSelect = (data) => {
  prefillData.value = data;
  isRecommendationOpen.value = false;
  isModalOpen.value = true;
};

const handleSaveReward = (formData) => {
  isProcessing.value = true;

  if (formData.id) {
    const idx = rewards.value.findIndex(r => r.id === formData.id);
    if (idx === -1) {
      isProcessing.value = false;
      return;
    }
    const oldReward = { ...rewards.value[idx] };
    const updateData = {
      member_id: formData.memberId,
      reward_date: formData.rewardDate,
      amount: formData.amount,
      description: formData.description
    };
    
    rewards.value[idx] = { ...rewards.value[idx], ...updateData };

    google.script.run
      .withSuccessHandler((res) => {
        isProcessing.value = false;
        if (!res || !res.success) {
          rewards.value[idx] = oldReward;
          alert({ title: '오류', message: '리워드 수정에 실패했습니다.', isDanger: true });
        }
      })
      .withFailureHandler(() => {
        isProcessing.value = false;
        rewards.value[idx] = oldReward;
        alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
      })
      .apiUpdateReward(formData.id, updateData);
    isModalOpen.value = false;
    return;
  }

  const tempId = 'temp-' + Date.now();
  const tempReward = {
    id: tempId,
    member_id: formData.memberId,
    reward_date: formData.rewardDate,
    amount: Number(formData.amount),
    description: formData.description || '',
    created_at: new Date().toISOString()
  };
  
  rewards.value.unshift(tempReward);
  recentlyAddedIds.value.push(tempId);
  setTimeout(() => {
    recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
  }, 2000);

  google.script.run
    .withSuccessHandler((res) => {
      isProcessing.value = false;
      if (res && res.success) {
        const idx = rewards.value.findIndex(r => r.id === tempId);
        if (idx !== -1) {
          rewards.value[idx] = res.data;
          
          const hIdx = recentlyAddedIds.value.indexOf(tempId);
          if (hIdx > -1) {
            recentlyAddedIds.value[hIdx] = res.data.id;
            setTimeout(() => {
              recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== res.data.id);
            }, 2000);
          }
        }
      } else {
        rewards.value = rewards.value.filter(r => r.id !== tempId);
        recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
        alert({ title: '오류', message: '리워드 지급 등록에 실패했습니다.', isDanger: true });
      }
    })
    .withFailureHandler(() => {
      isProcessing.value = false;
      rewards.value = rewards.value.filter(r => r.id !== tempId);
      recentlyAddedIds.value = recentlyAddedIds.value.filter(id => id !== tempId);
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiAddReward(formData.memberId, formData.rewardDate, formData.amount, formData.description);
  isModalOpen.value = false;
};

const handleModalDelete = async (id) => {
  const ok = await confirm({
    title: '지급 내역 삭제',
    message: '해당 리워드 지급 내역을 정말 삭제하시겠습니까?',
    confirmText: '삭제',
    isDanger: true
  });

  if (!ok) return;

  const oldRewards = [...rewards.value];
  rewards.value = rewards.value.filter(r => r.id !== id);
  isModalOpen.value = false;

  google.script.run
    .withSuccessHandler((res) => {
      if (!res || !res.success) {
        rewards.value = oldRewards;
        alert({ title: '오류', message: '삭제에 실패했습니다.', isDanger: true });
      }
    })
    .withFailureHandler(() => {
      rewards.value = oldRewards;
      alert({ title: '오류', message: '서버 요청 중 오류가 발생했습니다.', isDanger: true });
    })
    .apiDeleteReward(id);
};

const { captureElement, isCapturing } = useScreenshot();
const takeScreenshot = () => captureElement(
  [{ id: 'gnb-capture' }, { id: 'reward-page' }],
  `jsog_rewards_${todayStamp()}.png`
);

const downloadCsv = () => {
  const data = sortedRewards.value;
  if (data.length === 0) return;

  const headers = ['지급대상', '지급일자', '금액', '상세내용'];
  const rows = data.map(r => [
    getMemberName(r.member_id),
    r.reward_date,
    r.amount,
    r.description || ''
  ]);

  downloadCsvFile(`rewards_history_${todayStamp()}.csv`, headers, rows);
};
</script>
