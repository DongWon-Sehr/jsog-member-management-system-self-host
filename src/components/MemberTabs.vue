<template>
  <!-- 회원(모임 명단)과 로그인 계정(이 앱에 들어오는 사람)은 다른 정보라 탭으로 나눈다. 주소는 각각 /members, /admins -->
  <SegmentedControl :model-value="currentView" @update:model-value="currentView = $event" :options="[['Members', '회원 명단'], ['Admins', '로그인 계정']]" aria-label="회원 관리 나누기" />
</template>

<script setup>
import { useStore } from '../composables/useStore';
import SegmentedControl from './ui/SegmentedControl.vue';

const { currentView } = useStore();
</script>
