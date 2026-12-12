<template>
  <Teleport to="body">
    <transition name="modal-fade">
      <div v-if="isOpen" class="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm transition-all duration-300">
        <!-- Dim Overlay -->
        <div class="absolute inset-0 bg-gray-900/60 transition-opacity duration-300"></div>

        <!-- Modal Content -->
        <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden transform transition-all duration-300 scale-100 opacity-100">
          
          <!-- Header -->
          <div class="flex items-center justify-between px-6 py-5 border-b border-gray-100 bg-indigo-50/30">
            <div class="flex items-center gap-3">
              <div class="p-2 bg-indigo-100 text-indigo-600 rounded-xl">
                <i class="ph-bold text-xl" :class="isEditMode && !readOnly ? 'ph-pencil-simple' : 'ph-gift'"></i>
              </div>
              <h3 class="text-xl font-bold text-gray-900">{{ readOnly ? '리워드 정보' : isEditMode ? '리워드 정보 수정' : '리워드 지급 등록' }}</h3>
            </div>
          </div>

          <!-- Main Body (뷰어는 보기만) -->
          <fieldset :disabled="readOnly" class="p-6 space-y-5 min-w-0 border-0 m-0">
            <!-- Member Selection -->
            <div class="space-y-1.5">
              <label class="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">지급 대상 회원</label>
              <select 
                v-model="form.memberId"
                class="w-full px-4 py-3 bg-gray-50 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none font-bold text-gray-900 transition-all"
              >
                <option value="">-- 회원 선택 --</option>
                <option v-for="m in activeMembers" :key="m.id" :value="m.id">{{ m.name }}</option>
              </select>
            </div>

            <!-- Reward Date -->
            <div class="space-y-1.5">
              <label class="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">지급 일자</label>
              <input
                v-model="form.rewardDate"
                type="date"
                class="w-full px-4 py-3 bg-gray-50 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none font-bold text-gray-900 transition-all"
              />
            </div>

            <!-- Amount -->
            <div class="space-y-1.5">
              <label class="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">금액 (원)</label>
              <input
                :value="form.amount ? form.amount.toLocaleString() : ''"
                @input="onAmountInput"
                type="text"
                inputmode="numeric"
                placeholder="0"
                class="w-full px-4 py-3 bg-gray-50 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none font-bold text-gray-900 transition-all"
              />
            </div>

            <!-- Description -->
            <div class="space-y-1.5">
              <label class="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">상세 내용</label>
              <!-- 뷰어: 막힌 textarea 는 스크롤이 안 돼 긴 설명이 잘린다. 글로 다 보여 준다 -->
              <p v-if="readOnly" class="w-full px-4 py-3 bg-gray-50 rounded-2xl font-bold text-gray-900 whitespace-pre-wrap break-words">{{ form.description || '-' }}</p>
              <textarea v-else
                v-model="form.description"
                rows="2"
                placeholder="지급 사유를 입력하세요"
                class="w-full px-4 py-3 bg-gray-50 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none font-bold text-gray-900 transition-all resize-none"
              ></textarea>
            </div>
          </fieldset>

          <!-- Footer -->
          <div class="px-6 py-6 bg-gray-50/50 flex gap-3">
            <button v-if="isEditMode && !readOnly" @click="remove" :disabled="isProcessing" class="px-4 py-3.5 bg-white border border-red-200 text-red-500 rounded-2xl font-black shadow-sm hover:bg-red-50 transition-all active:scale-95 disabled:opacity-50" title="삭제">
              <i class="ph-bold ph-trash text-lg"></i>
            </button>
            <button @click="close" class="flex-1 py-3.5 bg-white border border-gray-200 text-gray-600 rounded-2xl font-black shadow-sm hover:bg-gray-100 transition-all active:scale-95">
              닫기
            </button>
            <button v-if="!readOnly" @click="save" :disabled="isProcessing || !isValid" class="flex-1 py-3.5 bg-indigo-600 text-white rounded-2xl font-black shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all active:scale-95 disabled:opacity-50">
              {{ isEditMode ? '수정 완료' : '지급하기' }}
            </button>
          </div>

        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { toRef } from 'vue';
import { useScrollLock } from '../composables/useScrollLock';
import { reactive, computed, onMounted, onUnmounted, watch } from 'vue';
import { useStore } from '../composables/useStore';
import { useDialog } from '../composables/useDialog';

const props = defineProps({
  isOpen: Boolean,
  isProcessing: Boolean,
  initialData: Object
});

useScrollLock(toRef(props, 'isOpen'));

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

const isEditMode = computed(() => !!form.id);

const isValid = computed(() => {
  return form.memberId && form.rewardDate && form.amount > 0;
});

const handleEsc = (e) => {
  if (e.key === 'Escape' && props.isOpen) close();
};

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
  window.addEventListener('keydown', handleEsc);
  resetForm();
});

watch(() => props.isOpen, (newVal) => {
  if (newVal) resetForm();
});

watch(() => props.initialData, () => {
  resetForm();
}, { deep: true });

onUnmounted(() => window.removeEventListener('keydown', handleEsc));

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

<style scoped>
.modal-fade-enter-active, .modal-fade-leave-active {
  transition: all 0.3s ease;
}
.modal-fade-enter-from, .modal-leave-to {
  opacity: 0;
  transform: scale(0.95);
}
</style>
