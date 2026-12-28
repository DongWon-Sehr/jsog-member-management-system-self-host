<template>
  <div class="segmented" role="group" :aria-label="ariaLabel">
    <button v-for="[value, label] in options" :key="value" type="button" :aria-pressed="value === modelValue" @click="emit('update:modelValue', value)">{{ label }}</button>
  </div>
</template>

<script setup>
// options: [[value, label], ...]. 이미 고른 것을 눌러도 알린다(다시 눌러 푸는 화면이 있다)
defineProps({ modelValue: String, options: { type: Array, required: true }, ariaLabel: String });
const emit = defineEmits(['update:modelValue']);
</script>
