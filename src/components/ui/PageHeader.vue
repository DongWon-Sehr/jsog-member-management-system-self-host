<template>
  <div class="page-head glass-bar">
    <div class="page-head-row">
      <div class="min-w-0">
        <div class="flex items-center gap-1">
          <h1 class="page-title"><i class="ph" :class="icon" aria-hidden="true"></i>{{ title }}</h1>
          <button v-if="collapseKey" type="button" class="tbtn no-capture -my-1.5 md:hidden" :aria-expanded="isHeaderExpanded" :title="isHeaderExpanded ? '메뉴 접기' : '메뉴 펼치기'" :aria-label="isHeaderExpanded ? '메뉴 접기' : '메뉴 펼치기'" @click="isHeaderExpanded = !isHeaderExpanded">
            <i class="ph-bold text-base" :class="isHeaderExpanded ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i>
          </button>
        </div>
        <p v-if="subtitle" class="page-sub">{{ subtitle }}</p>
      </div>
      <div class="page-actions" :class="[shown ? 'flex' : 'hidden md:flex', { 'is-block': collapseKey }]"><slot /></div>
    </div>
    <div v-if="$slots.tabs" class="pt-3"><slot name="tabs" /></div>
    <div v-if="$slots.below" class="pt-3" :class="{ 'hidden md:block': !shown }"><slot name="below" /></div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useHeaderCollapse } from '../../composables/useHeaderCollapse';
import { useStore } from '../../composables/useStore';
import { iconOf } from '../../navigation';

// collapseKey 를 주면 휴대폰에서 조작부를 접어 둔다(useHeaderCollapse)
const props = defineProps({ title: { type: String, required: true }, subtitle: String, collapseKey: String });
// 열릴 때 한 번만 읽는다: 다른 메뉴로 넘어가며 사라지는 동안 그림이 먼저 바뀌지 않는다
const icon = iconOf(useStore().currentView.value);
const { isHeaderExpanded } = useHeaderCollapse(props.collapseKey);
const shown = computed(() => !props.collapseKey || isHeaderExpanded.value);
</script>
