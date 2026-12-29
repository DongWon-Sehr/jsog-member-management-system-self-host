<template>
  <button ref="trigger" type="button" v-bind="$attrs" class="tbtn" :title="label" :aria-label="label" aria-haspopup="menu" :aria-expanded="isOpen" @click="isOpen ? close() : show()"><i class="ph-bold ph-dots-three-vertical" aria-hidden="true"></i></button>
  <Teleport to="body">
    <div v-if="isOpen" ref="panel" v-leave class="popover" :style="style" @keydown="onKeydown">
      <div role="menu" :aria-label="label" class="popover-list">
        <button v-for="o in items" :key="o.label" type="button" role="menuitem" class="option menu-option" :class="{ 'is-danger': o.danger }" @click="close(true); o.run()">
          <i class="ph-bold" :class="o.icon" aria-hidden="true"></i>{{ o.label }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref } from 'vue';
import { usePopover } from '../../composables/usePopover';
import { vLeave } from '../../composables/useLayer';

defineOptions({ inheritAttrs: false });
// items: [{ label, icon, run, danger? }]
defineProps({ items: { type: Array, required: true }, label: { type: String, default: '더보기' } });
const trigger = ref(null);
const panel = ref(null);
const { isOpen, style, open, close } = usePopover(trigger, panel, { minWidth: 168 });

const show = async () => {
  await open();
  panel.value?.querySelector('button')?.focus({ preventScroll: true });
};
const onKeydown = (e) => {
  if (e.key === 'Tab') return close(true);
  const dir = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!dir) return;
  e.preventDefault();
  const all = [...panel.value.querySelectorAll('button')];
  all[(all.indexOf(document.activeElement) + dir + all.length) % all.length].focus();
};
</script>
