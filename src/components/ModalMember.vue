<template>
  <AppModal :open="isOpen" :title="isEditMode ? '회원 정보 관리' : '신규 회원 등록'" size="max-w-lg" @close="close">
    <template #header>
      <SegmentedControl v-if="isEditMode" v-model="activeTab" :options="[['info', '기본 정보'], ['activity', '활동 이력']]" aria-label="보기" />
    </template>

    <!-- Tab: Info -->
    <div v-if="activeTab === 'info'" class="space-y-4">
      <label class="block"><span class="field-label">이름</span><input v-model="form.name" type="text" placeholder="닉네임을 입력하세요" class="field" /></label>
      <label class="block"><span class="field-label">이메일 (선택)</span><input v-model="form.email" type="email" placeholder="example@email.com" class="field" /></label>
      <div><span class="field-label">가입일</span><AppDatePicker v-model="form.joinedAt" aria-label="가입일" class="field" /></div>
      <div>
        <span class="field-label">환급 계좌 (선택)</span>
        <div class="grid grid-cols-5 gap-2">
          <input v-model="form.bankType" @paste="onBankPaste" @blur="normalizeBankType" type="text" list="bank-list" placeholder="은행" aria-label="은행" class="field col-span-2" />
          <datalist id="bank-list"><option v-for="bank in BANKS" :key="bank" :value="bank"></option></datalist>
          <input :value="form.bankAccount" @input="onAccountInput" @paste="onAccountPaste" type="text" inputmode="numeric" placeholder="계좌번호 (숫자만)" aria-label="계좌번호" class="field col-span-3" />
        </div>
      </div>
      <div v-if="isEditMode" class="group-box row flex items-center justify-between gap-4">
        <div>
          <p>활동 상태</p>
          <p class="note">{{ form.enabled ? '현재 활동 중입니다' : '현재 비활성 상태입니다' }}</p>
        </div>
        <button type="button" role="switch" :aria-checked="!!form.enabled" aria-label="활동 상태" @click="form.enabled = !form.enabled" class="switch"></button>
      </div>
    </div>

    <!-- Tab: Activity -->
    <div v-else-if="activeTab === 'activity'" class="space-y-5">
      <div class="grid grid-cols-2 gap-3">
        <div class="group-box p-4"><p class="note">총 인증 횟수</p><p class="stat-value">{{ stats.totalWorkouts }}회</p></div>
        <div class="group-box p-4"><p class="note">누적 리워드</p><p class="stat-value">{{ stats.totalRewardAmount.toLocaleString() }}원</p></div>
      </div>
      <section>
        <h4 class="field-label">분기별 달성 현황</h4>
        <div class="group-box list">
          <div v-for="q in stats.quarterlyStats" :key="q.label" class="row flex items-center justify-between gap-3">
            <span>{{ q.label }}</span>
            <span class="text-right"><b>{{ q.count }}회 인증</b><span class="note ml-2">성공률 {{ q.successRate }}%</span></span>
          </div>
          <p v-if="stats.quarterlyStats.length === 0" class="py-10 text-center note">활동 기록이 없습니다.</p>
        </div>
      </section>
      <section>
        <h4 class="field-label">최근 리워드 내역</h4>
        <div class="group-box list">
          <div v-for="r in stats.recentRewards" :key="r.id" class="row flex items-center justify-between gap-4">
            <div class="min-w-0"><p>{{ r.description }}</p><p class="note">{{ r.reward_date }}</p></div>
            <b class="shrink-0">{{ Number(r.amount).toLocaleString() }}원</b>
          </div>
          <p v-if="stats.recentRewards.length === 0" class="py-10 text-center note">지급된 리워드가 없습니다.</p>
        </div>
      </section>
    </div>

    <template #footer>
      <button type="button" @click="close" class="btn btn-gray grow">닫기</button>
      <button v-if="activeTab === 'info'" type="button" @click="save" class="btn btn-primary grow">저장하기</button>
    </template>
  </AppModal>
</template>

<script setup>
import { ref, reactive, watch, computed } from 'vue';
import AppDatePicker from './ui/AppDatePicker.vue';
import AppModal from './ui/AppModal.vue';
import SegmentedControl from './ui/SegmentedControl.vue';
import { useDialog } from '../composables/useDialog';
import { useStore } from '../composables/useStore';
import { isRestWeek, hasWeekStarted } from '../composables/weekUtils';

const props = defineProps({
  isOpen: Boolean,
  memberData: Object
});

const emit = defineEmits(['close', 'save']);
const { alert } = useDialog();
const { workoutRecords, rewards, weeks } = useStore();

const isEditMode = ref(false);
const activeTab = ref('info');
const form = reactive({
  id: '',
  name: '',
  email: '',
  joinedAt: '',
  bankType: '',
  bankAccount: '',
  enabled: true
});

const today = () => new Date().toISOString().split('T')[0];

const BANKS = ['카카오뱅크', '토스뱅크', '케이뱅크', '국민', '신한', '우리', '하나', '농협', '기업',
  'SC제일', '씨티', '새마을금고', '우체국', '부산', '대구', '경남', '광주', '전북', '제주', '수협', '산업'];

const BANK_ALIASES = {
  '카카오뱅크': ['카카오뱅크', '카뱅', 'kakaobank'],
  '토스뱅크': ['토스뱅크', '토스', 'toss'],
  '케이뱅크': ['케이뱅크', 'k뱅크', 'kbank'],
  '국민': ['국민', 'kb'],
  '신한': ['신한', 'shinhan'],
  '우리': ['우리', 'woori'],
  '하나': ['하나', 'keb', 'hana'],
  '농협': ['농협', 'nh'],
  '기업': ['기업', 'ibk'],
  'SC제일': ['sc제일', 'sc'],
  '씨티': ['씨티', 'citi'],
  '새마을금고': ['새마을'],
  '우체국': ['우체국'],
  '부산': ['부산'], '대구': ['대구'], '경남': ['경남'], '광주': ['광주'],
  '전북': ['전북'], '제주': ['제주'], '수협': ['수협'], '산업': ['산업', 'kdb']
};

const ACCOUNT_PREFIXES = [
  { prefix: '3333', bank: '카카오뱅크' },
  { prefix: '1000', bank: '토스뱅크' }
];

const bankFromText = (text) => {
  const compact = String(text).toLowerCase().replace(/\s/g, '');
  for (const [bank, aliases] of Object.entries(BANK_ALIASES)) {
    if (aliases.some(alias => compact.includes(alias))) return bank;
  }
  return '';
};

const bankFromAccount = (digits) => {
  const match = ACCOUNT_PREFIXES.find(entry => digits.startsWith(entry.prefix));
  return match ? match.bank : '';
};

const onAccountInput = (event) => {
  const input = event.target;
  const raw = input.value;
  const digits = raw.replace(/\D/g, '');

  form.bankAccount = digits;

  if (raw !== digits) {
    const caret = input.selectionStart === null ? raw.length : input.selectionStart;
    const kept = raw.slice(0, caret).replace(/\D/g, '').length;
    input.value = digits;
    input.setSelectionRange(kept, kept);
  }

  if (!form.bankType) form.bankType = bankFromAccount(digits);
};

const clipboardText = (event) =>
  (event.clipboardData || window.clipboardData || { getData: () => '' }).getData('text') || '';

const onAccountPaste = (event) => {
  const bank = bankFromText(clipboardText(event));
  if (bank && !form.bankType) form.bankType = bank;
};

const onBankPaste = (event) => {
  const text = clipboardText(event);
  const bank = bankFromText(text);
  const digits = text.replace(/\D/g, '');

  if (!bank && digits.length < 8) return;

  event.preventDefault();
  form.bankType = bank || form.bankType;
  if (digits.length >= 8) form.bankAccount = digits;
};

const normalizeBankType = () => {
  const bank = bankFromText(form.bankType);
  if (bank) form.bankType = bank;
};

const stats = computed(() => {
  if (!props.memberData || !props.memberData.id) {
    return { totalWorkouts: 0, totalRewardAmount: 0, quarterlyStats: [], recentRewards: [] };
  }

  const memberId = props.memberData.id;
  const memberRecords = workoutRecords.value.filter(r => r.member_id === memberId);
  const memberRewards = rewards.value.filter(r => r.member_id === memberId);

  const totalWorkouts = memberRecords.reduce((sum, r) => sum + (Number(r.count) || 0), 0);
  const totalRewardAmount = memberRewards.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const qMap = {};
  memberRecords.forEach(r => {
    const q = Math.ceil(Number(r.month) / 3);
    const label = `${r.year} Q${q}`;
    if (!qMap[label]) qMap[label] = { count: 0, successWeeks: 0, totalWeeks: 0 };
    
    qMap[label].count += (Number(r.count) || 0);
    // Success rate counts real workouts only — a super-pass week is not a success
    if (Number(r.count) >= 3) qMap[label].successWeeks++;
  });

  Object.keys(qMap).forEach(label => {
    const [year, qPart] = label.split(' Q');
    const quarter = parseInt(qPart);
    const targetYear = parseInt(year);
    qMap[label].totalWeeks = weeks.value.filter(w =>
      Number(w.year) === targetYear && Math.ceil(Number(w.month) / 3) === quarter && !isRestWeek(w) && hasWeekStarted(w)
    ).length;
  });

  const quarterlyStats = Object.entries(qMap).map(([label, data]) => ({
    label,
    count: data.count,
    successRate: Math.round((data.successWeeks / data.totalWeeks) * 100) || 0
  })).sort((a, b) => b.label.localeCompare(a.label));

  const recentRewards = [...memberRewards]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5);

  return { totalWorkouts, totalRewardAmount, quarterlyStats, recentRewards };
});



watch(() => props.memberData, (newVal) => {
  activeTab.value = 'info';
  if (newVal) {
    isEditMode.value = true;
    form.id = newVal.id;
    form.name = newVal.name;
    form.email = newVal.email || '';
    form.joinedAt = (newVal.joined_at || newVal.created_at || '').split(' ')[0].split('T')[0];
    form.bankType = newVal.bank_type || '';
    form.bankAccount = newVal.bank_account || '';
    form.enabled = newVal.enabled === true || newVal.enabled === 'TRUE' || newVal.enabled === 'true';
  } else {
    isEditMode.value = false;
    form.id = '';
    form.name = '';
    form.email = '';
    form.joinedAt = today();
    form.bankType = '';
    form.bankAccount = '';
    form.enabled = true;
  }
}, { immediate: true });

const close = () => {
  emit('close');
};

const save = () => {
  if (!form.name.trim()) {
    alert({ message: '이름을 입력해주세요.', isDanger: true });
    return;
  }
  emit('save', { ...form, bankAccount: String(form.bankAccount || '').replace(/\D/g, '') });
};
</script>
