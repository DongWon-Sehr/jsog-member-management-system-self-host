<template>
  <img v-if="src" :src="src" alt="" referrerpolicy="no-referrer" class="rounded-full object-cover bg-gray-100 shrink-0" />
  <span v-else class="rounded-full bg-gray-100 flex items-center justify-center shrink-0"><i class="ph-fill ph-user leading-none !text-gray-300" aria-hidden="true"></i></span>
</template>

<script setup>
defineProps({ src: String });
</script>
