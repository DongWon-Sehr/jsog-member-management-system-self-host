<template>
  <!-- 이미지 복사 맨 위에 붙는 상호 줄. 화면 밖에 둔다(useScreenshot 이 id 로 찾는다) -->
  <div class="capture-strip" aria-hidden="true">
    <div id="gnb-capture" class="px-8 pt-7 pb-1"><div class="brand"><i class="ph-bold ph-barbell"></i><span>주삼오공 <span class="text-[color:var(--accent)]">Admin</span></span></div></div>
  </div>

  <!-- 넓은 화면: 왼쪽 사이드바 -->
  <aside class="sidebar glass-panel" :class="{ 'is-collapsed': isRail, 'is-rail': compact }" @pointerenter="onEnter" @pointerleave="peek(false)">
    <button type="button" @click="reloadApp" class="brand side-brand" title="새로고침"><i class="ph-bold ph-barbell" aria-hidden="true"></i><span>주삼오공 <span class="text-[color:var(--accent)]">Admin</span></span></button>
    <nav aria-label="메뉴" class="space-y-0.5">
      <template v-for="group in groups" :key="group.title">
        <p v-if="group.title" class="side-title"><span>{{ group.title }}</span></p>
        <button v-for="item in group.items" :key="item.id" type="button" @click="currentView = item.id" class="side-item relative" :title="compact ? item.name : undefined" :class="{ 'is-active': isCurrent(item) }" :aria-current="isCurrent(item) ? 'page' : undefined">
          <i :class="[isCurrent(item) ? 'ph-fill' : 'ph', item.icon]" aria-hidden="true"></i><span class="side-label flex-1 truncate">{{ item.name }}</span>
          <span v-if="item.id === 'Members' && pendingAdminCount > 0" class="nav-badge side-badge" :aria-label="`승인 대기 ${pendingAdminCount}건`">{{ badgeText(pendingAdminCount) }}</span>
        </button>
      </template>
    </nav>
    <div class="mt-auto pt-4 space-y-2">
      <button v-if="isSuperAdmin" type="button" @click="emit('notifications')" aria-haspopup="dialog" class="side-item relative" :title="compact ? '알림' : undefined" aria-label="알림">
        <i :class="totalNotificationCount > 0 ? 'ph-fill' : 'ph'" class="ph-bell" aria-hidden="true"></i><span class="side-label flex-1 truncate">알림</span>
        <span v-if="totalNotificationCount > 0" class="nav-badge side-badge">{{ badgeText(totalNotificationCount) }}</span>
      </button>
      <ViewAsControl class="w-full" :compact="compact" @view-as="emit('view-as')" />
      <button type="button" @click="emit('my-page')" aria-haspopup="dialog" class="side-item side-me" title="마이페이지"><span class="w-full text-center truncate">{{ compact ? 'MY' : myName || '마이페이지' }}</span></button>
      <!-- 접든 펼치든 버튼이 같은 자리에 있어 마우스를 옮기지 않고 다시 누를 수 있다 -->
      <div class="side-foot">
        <button type="button" @click="toggleRail" class="tbtn" :title="isRail ? '사이드바 고정해서 펼치기' : '사이드바 접기'" aria-label="사이드바" :aria-expanded="!isRail"><i class="ph ph-sidebar-simple" aria-hidden="true"></i></button>
      </div>
    </div>
  </aside>

  <!-- 좁은 화면: 위 막대 + 아래 탭바 -->
  <header class="topbar">
    <button type="button" @click="reloadApp" class="brand" title="새로고침"><i class="ph-bold ph-barbell" aria-hidden="true"></i><span>주삼오공 <span class="hidden min-[400px]:inline text-[color:var(--accent)]">Admin</span></span></button>
    <div class="flex items-center gap-2 min-w-0">
      <ViewAsControl class="max-w-[11rem]" @view-as="emit('view-as')" />
      <button v-if="isSuperAdmin" type="button" @click="emit('notifications')" aria-haspopup="dialog" title="알림" :aria-label="totalNotificationCount > 0 ? `알림 ${totalNotificationCount}건` : '알림'" class="btn btn-gray shrink-0 relative !w-9 !h-9 !min-h-0 !p-0 before:absolute before:-inset-1 before:content-['']">
        <i :class="totalNotificationCount > 0 ? 'ph-fill' : 'ph'" class="ph-bell text-[18px] leading-none" aria-hidden="true"></i>
        <span v-if="totalNotificationCount > 0" class="nav-badge nav-badge-float !-top-1 !-right-1">{{ badgeText(totalNotificationCount) }}</span>
      </button>
      <button type="button" @click="emit('my-page')" aria-haspopup="dialog" title="마이페이지" aria-label="마이페이지" class="btn btn-gray shrink-0 relative !w-9 !h-9 !min-h-0 !p-0 !text-[13px] before:absolute before:-inset-1 before:content-['']">MY</button>
    </div>
  </header>
  <nav aria-label="메뉴" class="tabbar glass-capsule">
    <button v-for="item in groups[0].items" :key="item.id" type="button" @click="currentView = item.id" class="tab" :class="{ 'is-active': isCurrent(item) }" :aria-current="isCurrent(item) ? 'page' : undefined">
      <i :class="[isCurrent(item) ? 'ph-fill' : 'ph', item.icon]" aria-hidden="true"></i>{{ item.name }}
    </button>
    <button v-if="groups[1]" type="button" @click="isMoreOpen = true" aria-haspopup="dialog" class="tab relative" :class="{ 'is-active': inMore }" :aria-current="inMore ? 'true' : undefined">
      <span class="relative inline-flex">
        <i :class="inMore ? 'ph-fill' : 'ph'" class="ph-dots-three-circle" aria-hidden="true"></i>
        <span v-if="pendingAdminCount > 0" class="nav-badge nav-badge-float !-top-1.5 !-right-2.5" :aria-label="`승인 대기 ${pendingAdminCount}건`">{{ badgeText(pendingAdminCount) }}</span>
      </span>더보기
    </button>
  </nav>

  <AppModal :open="isMoreOpen" title="관리" backdrop-close @close="isMoreOpen = false">
    <div class="group-box list">
      <button v-for="item in groups[1]?.items" :key="item.id" type="button" class="row row-tap w-full flex items-center gap-3 text-left" :aria-current="isCurrent(item) ? 'page' : undefined" @click="isMoreOpen = false; currentView = item.id">
        <i class="ph text-[22px] leading-none text-[color:var(--label-2)]" :class="item.icon" aria-hidden="true"></i>
        <span class="flex-1" :class="{ 'font-bold': isCurrent(item) }">{{ item.name }}</span>
        <span v-if="item.id === 'Members' && pendingAdminCount > 0" class="nav-badge" :aria-label="`승인 대기 ${pendingAdminCount}건`">{{ badgeText(pendingAdminCount) }}</span>
        <i class="chev ph-bold" :class="isCurrent(item) ? 'ph-check !text-[color:var(--accent)]' : 'ph-caret-right'" aria-hidden="true"></i>
      </button>
    </div>
  </AppModal>
</template>

<script setup>
import { SUPER_ADMIN_VIEWS } from '../viewPaths.js';
import { computed, onBeforeUnmount, ref } from 'vue';
import { useStore } from '../composables/useStore';
import { ALL_NAVIGATION } from '../navigation';
import AppModal from './ui/AppModal.vue';
import ViewAsControl from './ViewAsControl.vue';

const emit = defineEmits(['view-as', 'my-page', 'notifications']);
const { currentView, isSuperAdmin, myName, pendingAdminCount, totalNotificationCount } = useStore();
const badgeText = (n) => (n > 99 ? '99+' : String(n));

const reloadApp = () => window.location.reload();

// 로그인 계정(Admins)은 회원 관리 안의 탭이다(MemberTabs.vue)
const isCurrent = (item) => currentView.value === item.id || (item.id === 'Members' && currentView.value === 'Admins');
// 뷰어에게는 슈퍼어드민 메뉴(회원 관리·시스템 로그·챗봇 설정)를 숨긴다(서버도 그 주소를 막는다)
const isAdminMenu = (item) => SUPER_ADMIN_VIEWS.includes(item.id);
const groups = computed(() => [
  { title: '', items: ALL_NAVIGATION.filter((item) => !isAdminMenu(item)) },
  ...(isSuperAdmin.value ? [{ title: '관리', items: ALL_NAVIGATION.filter(isAdminMenu) }] : []),
]);
// 접으면 아이콘만 남는다. 이 브라우저에 기억한다
const RAIL_KEY = 'jsog_sidebar_rail';
const isRail = ref(localStorage.getItem(RAIL_KEY) === '1');
// 접힌 채로 마우스를 올리면 본문 위로 잠깐 펼친다. 지나가기만 할 때 번쩍이지 않게 조금 기다린다
const isPeeking = ref(false);
const compact = computed(() => isRail.value && !isPeeking.value);
let peekTimer = 0;
const peek = (on) => {
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => { isPeeking.value = on; }, on ? 120 : 160);
};
const onEnter = (e) => { if (e.pointerType === 'mouse') peek(true); };
onBeforeUnmount(() => clearTimeout(peekTimer));
const toggleRail = () => {
  // 접은 직후에는 마우스가 아직 위에 있어도 접힌 채로 둔다. 나갔다 다시 들어오면 펼친다
  clearTimeout(peekTimer);
  isPeeking.value = false;
  isRail.value = !isRail.value;
  localStorage.setItem(RAIL_KEY, isRail.value ? '1' : '0');
};
const isMoreOpen = ref(false);
const inMore = computed(() => SUPER_ADMIN_VIEWS.includes(currentView.value));
</script>
