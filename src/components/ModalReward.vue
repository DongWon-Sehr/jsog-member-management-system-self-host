<template>
  <AppModal :open="isOpen" :title="readOnly ? '리워드 정보' : isEditMode ? '리워드 정보 수정' : '리워드 지급 등록'" @close="close">
    <!-- 뷰어는 보기만 -->
    <fieldset :disabled="readOnly" class="space-y-4 min-w-0">
      <div><span class="field-label">지급 대상 회원</span><AppSelect v-model="form.memberId" :options="memberOptions" searchable aria-label="지급 대상 회원" class="field" /></div>
      <div><span class="field-label">지급 일자</span><AppDatePicker v-model="form.rewardDate" aria-label="지급 일자" class="field" /></div>
      <label class="block"><span class="field-label">금액 (원)</span><input :value="form.amount ? form.amount.toLocaleString() : ''" @input="onAmountInput" type="text" inputmode="numeric" placeholder="0" class="field" /></label>
      <div>
        <label for="reward-note" class="field-label">상세 내용</label>
        <!-- 뷰어: 막힌 textarea 는 스크롤이 안 돼 긴 설명이 잘린다. 글로 다 보여 준다 -->
        <p v-if="readOnly" class="field !py-[11px] whitespace-pre-wrap">{{ form.description || '-' }}</p>
        <textarea v-else id="reward-note" v-model="form.description" rows="2" placeholder="지급 사유를 입력하세요" class="field"></textarea>
      </div>
    </fieldset>
    <template #footer>
      <button v-if="isEditMode && !readOnly" type="button" @click="remove" :disabled="isProcessing" class="btn btn-red" title="삭제" aria-label="삭제"><i class="ph ph-trash" aria-hidden="true"></i></button>
      <button type="button" @click="close" class="btn btn-gray grow">닫기</button>
      <button v-if="!readOnly" type="button" @click="save" :disabled="isProcessing || !isValid" class="btn btn-primary grow">{{ isEditMode ? '수정 완료' : '지급하기' }}</button>
    </template>
  </AppModal>
</template>

<script setup>
import { reactive, computed, onMounted, watch } from 'vue';
import AppDatePicker from './ui/AppDatePicker.vue';
import AppModal from './ui/AppModal.vue';
import AppSelect from './ui/AppSelect.vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';

const props = defineProps({
  isOpen: Boolean,
  isProcessing: Boolean,
  initialData: Object
});

const emit = defineEmits(['close', 'save', 'delete']);
const { activeMembers, isSuperAdmin } = useStore();
// 뷰어는 내용만 본다: 입력은 fieldset 으로 막고 저장·삭제 버튼은 숨긴다(서버도 거부한다)
const readOnly = computed(() => !isSuperAdmin.value);
const { alert } = useDialog();

const form = reactive({
  id: '',
  memberId: '',
  rewardDate: '',
  amount: 0,
  description: ''
});

const memberOptions = computed(() => [{ value: '', label: '-- 회원 선택 --' }, ...activeMembers.value.map((m) => ({ value: m.id, label: m.name }))]);

const isEditMode = computed(() => !!form.id);

const isValid = computed(() => {
  return form.memberId && form.rewardDate && form.amount > 0;
});

const resetForm = () => {
  if (props.initialData) {
    form.id = props.initialData.id || '';
    form.memberId = props.initialData.memberId || '';
    form.rewardDate = props.initialData.rewardDate || new Date().toISOString().split('T')[0];
    form.amount = props.initialData.amount || 0;
    form.description = props.initialData.description || '';
  } else {
    form.id = '';
    form.memberId = '';
    form.rewardDate = new Date().toISOString().split('T')[0];
    form.amount = 0;
    form.description = '';
  }
};

onMounted(() => {
  resetForm();
});

watch(() => props.isOpen, (newVal) => {
  if (newVal) resetForm();
});

watch(() => props.initialData, () => {
  resetForm();
}, { deep: true });

const close = () => {
  emit('close');
};

// Display the amount with thousand separators while keeping form.amount a pure number
const onAmountInput = (e) => {
  const digits = e.target.value.replace(/[^\d]/g, '');
  form.amount = digits ? Number(digits) : 0;
  // force the field to show the comma-formatted value (and strip any invalid chars)
  e.target.value = form.amount ? form.amount.toLocaleString() : '';
};

const save = () => {
  if (!isValid.value) return;
  emit('save', { ...form });
};

const remove = () => {
  if (!form.id) return;
  emit('delete', form.id);
};
</script>
