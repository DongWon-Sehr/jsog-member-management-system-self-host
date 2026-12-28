<template>
  <Teleport to="body">
    <div v-if="open" v-leave class="sheet-wrap">
      <div class="scrim" @click="backdropClose && emit('close')"></div>
      <div ref="sheet" role="dialog" aria-modal="true" :aria-labelledby="`${id}-title`" tabindex="-1" class="sheet" :class="size">
        <div class="sheet-head">
          <div class="max-w-full" :class="{ 'px-8': closeButton }">
            <h3 :id="`${id}-title`" class="sheet-title">{{ title }}</h3>
            <p v-if="subtitle" class="sheet-sub">{{ subtitle }}</p>
          </div>
          <button v-if="closeButton" type="button" class="tbtn sheet-close" title="닫기" aria-label="닫기" @click="emit('close')"><i class="ph-bold ph-x" aria-hidden="true"></i></button>
          <slot name="header" />
        </div>
        <div class="sheet-body"><slot /></div>
        <div v-if="$slots.footer" class="sheet-foot"><slot name="footer" /></div>
        <slot name="overlay" />
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, toRef, useId, watch } from 'vue';
import { useScrollLock } from '../../composables/useScrollLock';
import { pushLayer, vLeave } from '../../composables/useLayer';

// 바깥을 눌러 닫는 것은 켠 창만: 적던 내용이 사라지지 않게 기본은 끔
const props = defineProps({
  open: Boolean,
  title: { type: String, required: true },
  subtitle: String,
  size: { type: String, default: 'max-w-md' },
  backdropClose: Boolean,
  escClose: { type: Boolean, default: true },
  closeButton: Boolean,
});
const emit = defineEmits(['close']);
const id = useId();
const sheet = ref(null);
useScrollLock(toRef(props, 'open'));

let release = null;
let opener = null;
const leave = () => {
  release?.();
  release = null;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  opener = null;
};
watch(() => props.open, async (open) => {
  if (!open) return leave();
  opener = document.activeElement;
  release = pushLayer({ onEscape: () => props.escClose && emit('close'), trapEl: () => sheet.value });
  await nextTick();
  sheet.value?.focus({ preventScroll: true });
}, { immediate: true });
onBeforeUnmount(leave);
</script>
