<template>
  <AppModal :open="isOpen" title="리워드 지급 대상 추천" size="max-w-xl" @close="close">
    <span class="field-label">추천 기준 분기</span>
    <div class="flex items-center gap-2">
      <AppSelect v-model="selectedQuarter" :options="availableQuarters" aria-label="추천 기준 분기" class="field flex-1" />
      <button type="button" @click="calculateRecommendations" class="btn btn-primary">분석하기</button>
    </div>

    <div v-if="recommendations.length > 0" class="pt-6">
      <div class="flex items-baseline justify-between px-1 pb-2">
        <h4 class="box-title">추천 대상 (상위 5명)</h4>
        <p class="note">누적 운동 횟수 기준</p>
      </div>
      <div class="group-box list">
        <div v-for="(rec, index) in recommendations" :key="rec.memberId" class="row flex items-center gap-3">
          <span class="w-7 h-7 shrink-0 flex items-center justify-center rounded-full font-bold text-[13px]" :class="getRankClass(index)">{{ index + 1 }}</span>
          <div class="flex-1 min-w-0"><p class="font-bold">{{ rec.name }}</p><p class="note">성공률 {{ rec.successRate }}%</p></div>
          <div class="text-right"><p class="font-bold">{{ rec.totalCount }}회</p><p class="note">인증 완료</p></div>
          <button type="button" @click="selectMember(rec)" class="btn btn-tint !px-3" title="이 회원에게 지급" :aria-label="`${rec.name} 회원에게 지급`"><i class="ph-bold ph-plus" aria-hidden="true"></i></button>
        </div>
      </div>
    </div>
    <div v-else-if="hasCalculated" class="empty"><i class="ph ph-magnifying-glass" aria-hidden="true"></i>해당 기간의 기록이 없습니다.</div>

    <template #footer><button type="button" @click="close" class="btn btn-gray grow">닫기</button></template>
  </AppModal>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import AppModal from './ui/AppModal.vue';
import AppSelect from './ui/AppSelect.vue';
import { useStore } from '../composables/useStore';
import { isRestWeek, hasWeekStarted } from '../composables/weekUtils';

const props = defineProps({
  isOpen: Boolean
});

const emit = defineEmits(['close', 'select']);
const { members, weeks, workoutRecords } = useStore();

const selectedQuarter = ref('');
const recommendations = ref([]);
const hasCalculated = ref(false);

const availableQuarters = computed(() => {
  const currentYear = new Date().getFullYear();
  return [
    { label: `${currentYear}년 1분기 (1~3월)`, value: `${currentYear}-Q1` },
    { label: `${currentYear}년 2분기 (4~6월)`, value: `${currentYear}-Q2` },
    { label: `${currentYear}년 3분기 (7~9월)`, value: `${currentYear}-Q3` },
    { label: `${currentYear}년 4분기 (10~12월)`, value: `${currentYear}-Q4` },
  ];
});

const calculateRecommendations = () => {
  if (!selectedQuarter.value) return;
  
  const [year, qStr] = selectedQuarter.value.split('-Q');
  const quarter = parseInt(qStr);
  const targetYear = parseInt(year);

  // Rest weeks are excluded — nobody can score in them, so counting them would deflate success rates
  const quarterWeeks = weeks.value.filter(w => {
    const q = Math.ceil(Number(w.month) / 3);
    return Number(w.year) === targetYear && q === quarter && !isRestWeek(w) && hasWeekStarted(w);
  });

  const totalWeeks = quarterWeeks.length;
  if (totalWeeks === 0) {
    recommendations.value = [];
    hasCalculated.value = true;
    return;
  }

  const results = members.value.map(m => {
    const records = workoutRecords.value.filter(r => {
      if (r.member_id !== m.id) return false;
      const isSameYear = Number(r.year) === targetYear;
      const rQuarter = Math.ceil(Number(r.month) / 3);
      return isSameYear && rQuarter === quarter;
    });

    const totalCount = records.reduce((sum, r) => sum + (Number(r.count) || 0), 0);
    // Success rate counts real workouts only (weekly count >= 3) — super-pass weeks are excluded
    const successWeeks = records.filter(r => Number(r.count) >= 3).length;

    return {
      memberId: m.id,
      name: m.name,
      totalCount,
      successWeeks,
      successRate: Math.round((successWeeks / totalWeeks) * 100) || 0
    };
  });

  recommendations.value = results
    .filter(r => r.totalCount > 0)
    .sort((a, b) => b.totalCount - a.totalCount || b.successWeeks - a.successWeeks)
    .slice(0, 5);
  
  hasCalculated.value = true;
};

const selectMember = (rec) => {
  emit('select', {
    memberId: rec.memberId,
    description: `${selectedQuarter.value} 우수 활동자 추천 (인증 ${rec.totalCount}회, 성공률 ${rec.successRate}%)`
  });
};

const getRankClass = (index) => {
  if (index === 0) return 'bg-amber-100 text-amber-700';
  if (index === 1) return 'bg-gray-100 text-gray-600';
  if (index === 2) return 'bg-orange-100 text-orange-700';
  return 'bg-gray-50 text-gray-500';
};

onMounted(() => {
  const month = new Date().getMonth() + 1;
  const currentQ = Math.ceil(month / 3);
  selectedQuarter.value = `${new Date().getFullYear()}-Q${currentQ}`;
});

const close = () => {
  emit('close');
};
</script>
