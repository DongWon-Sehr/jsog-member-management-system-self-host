<template>
  <Teleport to="body">
    <div v-if="isOpen" v-leave class="sheet-wrap !items-center !p-6" style="z-index: 200">
      <div class="scrim"></div>
      <div ref="box" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-message" tabindex="-1" class="alert">
        <h3 v-if="title" id="dialog-title" class="px-2 text-center text-[17px] leading-[22px] font-bold tracking-tight">{{ title }}</h3>
        <p id="dialog-message" class="px-2 mt-1.5 text-center text-sm leading-relaxed text-gray-700 whitespace-pre-wrap max-h-[50vh] overflow-y-auto">{{ message }}</p>
        <div class="flex gap-2 mt-5">
          <button v-if="dialogType === 'confirm'" type="button" @click="handleCancel" class="btn btn-gray flex-1">{{ cancelText }}</button>
          <button type="button" @click="handleConfirm" class="btn flex-1" :class="isDanger && dialogType === 'confirm' ? 'btn-danger' : 'btn-primary'">{{ confirmText }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';
import { useDialog } from '../composables/useDialog';
import { useScrollLock } from '../composables/useScrollLock';
import { pushLayer, vLeave } from '../composables/useLayer';
const { isOpen, dialogType, title, message, confirmText, cancelText, isDanger, handleConfirm, handleCancel } = useDialog();

useScrollLock(isOpen);

const box = ref(null);
let release = null;
let opener = null;
watch(isOpen, async (open) => {
  release?.();
  release = null;
  if (!open) {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    return;
  }
  opener = document.activeElement;
  release = pushLayer({ onEscape: () => (dialogType.value === 'alert' ? handleConfirm() : handleCancel()), trapEl: () => box.value });
  await nextTick();
  box.value?.focus({ preventScroll: true });
});
</script>
