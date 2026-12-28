<template>
  <div class="search glass-capsule">
    <i class="ph ph-magnifying-glass" aria-hidden="true"></i>
    <input v-model="model" type="text" :placeholder="placeholder" :aria-label="placeholder" />
  </div>
</template>

<script setup>
const model = defineModel();
defineProps({ placeholder: { type: String, required: true } });
</script>
