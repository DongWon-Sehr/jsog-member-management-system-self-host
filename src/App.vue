<template>
  <div class="min-h-screen flex flex-col w-full transition-all duration-700">
    <!-- Common Header (Responsive) -->
    <LayoutHeader :currentView="currentView" @navigate="currentView = $event" @view-as="isViewAsOpen = true" />

    <!-- Main Content Area (Responsive margins) -->
    <main class="flex-grow max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 w-full transition-all duration-300">
      <transition 
        name="fade" 
        mode="out-in"
      >
        <component :is="activeComponent" />
      </transition>
    </main>

    <!-- Global Loading Overlay -->
    <div v-if="isLoading" class="fixed inset-0 bg-black bg-opacity-50 flex flex-col items-center justify-center z-[100] backdrop-blur-md">
      <div class="loading-card bg-white rounded-3xl shadow-2xl flex flex-col items-center justify-center text-center">
        <div class="loading-emoji-stage">
          <transition name="emoji-swap">
            <span :key="loadingEmoji" class="loading-emoji">{{ loadingEmoji }}</span>
          </transition>
        </div>
        <span class="font-black text-gray-900 text-xl tracking-tight">주삼오공 Admin</span>
        <p class="loading-phrase text-indigo-600 font-medium">{{ loadingText }}</p>
      </div>
    </div>

    <!-- Persistent Footer -->
    <footer class="p-6 bg-gray-50 text-gray-400 text-[10px] sm:text-xs font-bold text-center border-t border-gray-100">
      Made with ♥︎ By 🐟 | © 2026 주삼오공
    </footer>

    <!-- 테스트 모드 띠: sticky 라 늘 화면 아래에 보이고, 위쪽 고정 헤더들의 위치를 건드리지 않는다 -->
    <div v-if="me?.testMode" role="status" class="sticky bottom-0 z-40 border-t border-sky-200 bg-sky-50">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs font-bold text-sky-900 break-keep">
        <span class="min-w-0 truncate"><i class="ph-bold ph-flask"></i> {{ viewingAs }} 보는 중</span>
        <span class="shrink-0 flex gap-2">
          <button type="button" @click="isViewAsOpen = true" aria-haspopup="dialog" class="px-3 py-1.5 rounded-lg border border-sky-300 bg-white font-black hover:bg-sky-100">회원 바꾸기</button>
          <button type="button" @click="setTestMode(null)" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-black hover:bg-indigo-700">해제</button>
        </span>
      </div>
    </div>

    <!-- Global Dialog -->
    <GlobalDialog />
    <ModalViewAs :isOpen="isViewAsOpen" @close="isViewAsOpen = false" />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { VIEW_PATHS, DEFAULT_VIEW, SUPER_ADMIN_VIEWS, viewOfPath } from './viewPaths.js';
import LayoutHeader from './components/LayoutHeader.vue';
import GlobalDialog from './components/GlobalDialog.vue';
import ModalViewAs from './components/ModalViewAs.vue';
import { useStore } from './composables/useStore';
import { useGas } from './composables/useGas';
import { setTestMode } from './composables/testMode';

import Dashboard from './views/DashboardView.vue';
import Members from './views/MemberView.vue';
import WorkoutRecords from './views/WorkoutView.vue';
import Rewards from './views/RewardView.vue';
import Reports from './views/ReportView.vue';
import Logs from './views/LogView.vue';
import Admins from './views/AdminView.vue';
import Phrases from './views/PhraseView.vue';

const { members, activeMembers, rewards, weeks, workoutRecords, workoutLogs, systemLogs, dashboardSummary, isLoading, loadingText, LOADING_PHRASES, currentView, me, isSuperAdmin, sortedMembers } = useStore();
const { call } = useGas();

// 뷰어로 보기(테스트 모드): 누구로 볼지 고르는 창
const isViewAsOpen = ref(false);
const viewingAs = computed(() => {
  const member = sortedMembers.value.find((m) => m.id === me.value?.memberId);
  return member ? `${member.name}님으로` : '연결 안 된 뷰어로';
});

const phraseInterval = ref(null);
const LOADING_EMOJIS = ['🏃', '🏋️', '🧘', '🚴', '🏊', '🤸', '🎾', '⚽'];
const loadingEmoji = ref(LOADING_EMOJIS[0]);

const components = {
  Dashboard,
  Members,
  WorkoutRecords,
  Rewards,
  Reports,
  Logs,
  Phrases,
  Admins
};

const activeComponent = computed(() => components[currentView.value]);

// 메뉴 ↔ 주소: 메뉴를 바꾸면 주소에 남기고(뒤로 가기·새로고침·링크 공유), 뒤로 가기는 메뉴를 되돌린다
watch(currentView, (view) => {
  const path = VIEW_PATHS[view] || VIEW_PATHS[DEFAULT_VIEW];
  if (window.location.pathname !== path) history.pushState(null, '', path);
});
// 뷰어는 슈퍼어드민 메뉴로 못 간다(대시보드의 회원 바로가기 등 화면 안 이동 포함). me 가 오기 전엔 판단하지 않는다
watch([currentView, me], ([view]) => {
  if (me.value && !isSuperAdmin.value && SUPER_ADMIN_VIEWS.includes(view)) currentView.value = DEFAULT_VIEW;
}, { immediate: true });
const onPopState = () => { currentView.value = viewOfPath(window.location.pathname) ?? DEFAULT_VIEW; };
window.addEventListener('popstate', onPopState);
onUnmounted(() => window.removeEventListener('popstate', onPopState));

const startLoadingAnimation = () => {
  let index = 0;
  loadingText.value = LOADING_PHRASES[0];
  loadingEmoji.value = LOADING_EMOJIS[0];
  phraseInterval.value = setInterval(() => {
    index += 1;
    loadingText.value = LOADING_PHRASES[index % LOADING_PHRASES.length];
    loadingEmoji.value = LOADING_EMOJIS[index % LOADING_EMOJIS.length];
  }, 1400);
};

const stopLoadingAnimation = () => {
  if (phraseInterval.value) {
    clearInterval(phraseInterval.value);
    phraseInterval.value = null;
  }
};

const loadData = async () => {
  isLoading.value = true;
  startLoadingAnimation();

  if (typeof google === 'undefined' || !google.script || !google.script.run) {
    console.warn("GAS environment not detected. Initializing with mock data.");
    await new Promise(resolve => setTimeout(resolve, 1000));
    stopLoadingAnimation();
    isLoading.value = false;
    return;
  }

  await new Promise((resolve) => {
    google.script.run
      .withSuccessHandler((res) => {
        if (res && res.success) {
          members.value = res.data.members || [];
          rewards.value = res.data.rewards || [];
          Object.assign(dashboardSummary, res.data.dashboardSummary);
          weeks.value = res.data.weeks || [];
          workoutRecords.value = res.data.workoutRecords || [];
          workoutLogs.value = res.data.workoutLogs || [];
          systemLogs.value = res.data.recentLogs || [];
          me.value = res.data.me || null;
        }
        resolve();
      })
      .withFailureHandler((err) => {
        console.error("Failed to load initial data:", err);
        resolve();
      })
      .apiLoadInitialData();
  });

  stopLoadingAnimation();
  isLoading.value = false;
};

onMounted(() => {
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    loadData();
  }
});

onUnmounted(() => {
  stopLoadingAnimation();
});
</script>

<style>
html, body {
  margin: 0;
  padding: 0;
  height: 100%;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s ease-out;
}

.slide-up-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.slide-up-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.scrollbar-hide::-webkit-scrollbar {
  display: none;
}

/* Loading card */
.loading-card {
  width: 320px;
  height: 232px;
  padding: 28px 24px;
  gap: 6px;
}

.loading-emoji-stage {
  position: relative;
  width: 72px;
  height: 72px;
  margin-bottom: 10px;
}

.loading-emoji {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 44px;
  line-height: 1;
}

.emoji-swap-enter-active {
  transition: opacity 0.45s ease-out, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.emoji-swap-leave-active {
  transition: opacity 0.4s ease-in, transform 0.4s cubic-bezier(0.55, 0, 1, 0.45);
}

.emoji-swap-enter-from {
  opacity: 0;
  transform: translateX(-72px) scale(0.6) rotate(-14deg);
}

.emoji-swap-leave-to {
  opacity: 0;
  transform: translateX(72px) scale(0.6) rotate(14deg);
}

.loading-phrase {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  font-size: 14px;
  line-height: 1.4;
}
</style>