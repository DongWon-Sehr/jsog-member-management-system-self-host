<template>
  <header class="bg-white border-b border-gray-200 sticky top-0 z-40">
    <div id="gnb-capture" class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex justify-between h-16 items-center gap-3">
        <div class="flex items-center min-w-0">
          <button @click="reloadApp" class="group flex-shrink-0 flex items-center gap-1 cursor-pointer" title="새로고침">
            <div class="h-10 flex items-center justify-center">
              <i class="ph-bold ph-barbell text-indigo-600 text-3xl -rotate-[15deg] transition-transform duration-300 group-hover:rotate-[15deg]"></i>
            </div>
            <span class="text-xl font-bold text-gray-900 tracking-tight">주삼오공 <span class="text-indigo-600">Admin</span></span>
          </button>
          <nav class="hidden md:ml-4 xl:ml-8 md:flex xl:space-x-4 items-center min-w-0 overflow-x-auto scrollbar-hide">
            <button 
              v-for="item in navigation" 
              :key="item.name"
              @click="currentView = item.id"
              class="shrink-0 whitespace-nowrap px-2 xl:px-3 py-2 rounded-md text-sm font-black transition-colors uppercase tracking-tight"
              :class="currentView === item.id ? 'bg-indigo-50 text-indigo-700' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-50'"
            >
              {{ item.name }}
            </button>
          </nav>
        </div>
        <div class="flex items-center shrink-0 gap-2 sm:gap-4">
          <span class="text-xs text-gray-400 font-mono hidden sm:inline-block md:hidden xl:inline-block">v{{ appVersion }}</span>

          <span v-if="me && !isSuperAdmin" class="px-2 py-1 rounded-lg bg-gray-100 text-gray-500 text-[10px] font-black tracking-tight whitespace-nowrap" :class="{ 'hidden sm:inline': testMode }" title="조회만 할 수 있습니다">보기 전용</span>

          <button v-if="isSuperAdmin" type="button" @click="setTestMode(true)" title="테스트 모드: 일반 뷰어에게 보이는 화면으로 봅니다" class="shrink-0 px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-500 text-[11px] font-black tracking-tight whitespace-nowrap hover:bg-gray-50">
            <i class="ph-bold ph-flask"></i> 뷰어로 보기
          </button>
          <button v-else-if="testMode" type="button" @click="setTestMode(false)" title="슈퍼어드민 화면으로 돌아갑니다" class="shrink-0 px-2 py-1.5 rounded-lg border border-indigo-600 bg-indigo-600 text-white text-[11px] font-black tracking-tight whitespace-nowrap hover:bg-indigo-700">
            <i class="ph-bold ph-flask"></i> 뷰어 보기 종료
          </button>

          <form method="post" action="/auth/logout">
            <button type="submit" title="로그아웃" aria-label="로그아웃" class="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center border border-gray-200 shadow-inner hover:bg-gray-200 cursor-pointer">
              <i class="ph-bold ph-sign-out text-gray-400"></i>
            </button>
          </form>
        </div>
      </div>
    </div>
    
    <!-- Mobile Navigation -->
    <div class="md:hidden border-t border-gray-100 px-2 py-3 flex overflow-x-auto space-x-2 scrollbar-hide bg-white/80 backdrop-blur-md">
      <button 
        v-for="item in navigation" 
        :key="item.name"
        @click="currentView = item.id"
        class="flex-none px-4 py-2 rounded-full text-xs font-black whitespace-nowrap uppercase tracking-widest shadow-sm transition-all"
        :class="currentView === item.id ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-400'"
      >
        {{ item.name }}
      </button>
    </div>
  </header>
</template>

<script setup>
import { SUPER_ADMIN_VIEWS } from '../viewPaths.js';
import { computed } from 'vue';
import { useStore } from '../composables/useStore';
import { hasTestModeCookie, setTestMode } from '../composables/testMode';

const { currentView, me, isSuperAdmin, isLoading } = useStore();
// 첫 데이터를 못 받아도 빠져나갈 수 있게, 그때는 쿠키로 본다
const testMode = computed(() => (me.value ? !!me.value.testMode : !isLoading.value && hasTestModeCookie()));

// Injected from package.json at build time by vite.config.js
const appVersion = __APP_VERSION__;

const reloadApp = () => window.location.reload();

const ALL_NAVIGATION = [
  { name: '대시보드', id: 'Dashboard' },
  { name: '회원 관리', id: 'Members' },
  { name: '운동 기록', id: 'WorkoutRecords' },
  { name: '리워드 관리', id: 'Rewards' },
  { name: '리포트', id: 'Reports' },
  { name: '시스템 로그', id: 'Logs' },
  { name: '챗봇 설정', id: 'Phrases' },
  { name: '관리자', id: 'Admins' }
];
// 뷰어에게는 슈퍼어드민 메뉴(회원 관리·시스템 로그·챗봇 설정·관리자)를 숨긴다(서버도 그 주소를 막는다)
const navigation = computed(() => ALL_NAVIGATION.filter(item => isSuperAdmin.value || !SUPER_ADMIN_VIEWS.includes(item.id)));
</script>

<style scoped>
.scrollbar-hide::-webkit-scrollbar {
  display: none;
}
.scrollbar-hide {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>