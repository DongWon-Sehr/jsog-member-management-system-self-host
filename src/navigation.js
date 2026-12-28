// 그림은 대시보드 위쪽 카드와 같게 둔다
export const ALL_NAVIGATION = [
  { name: '대시보드', id: 'Dashboard', icon: 'ph-squares-four' },
  { name: '회원 관리', id: 'Members', icon: 'ph-users' },
  { name: '운동 기록', id: 'WorkoutRecords', icon: 'ph-seal-check' },
  { name: '리워드', id: 'Rewards', icon: 'ph-gift' },
  { name: '리포트', id: 'Reports', icon: 'ph-chart-bar' },
  { name: '시스템 로그', id: 'Logs', icon: 'ph-terminal-window' },
  { name: '챗봇 설정', id: 'Phrases', icon: 'ph-chat-circle-text' }
];

/** 화면 제목 앞에 붙는 메뉴 아이콘. 로그인 계정(Admins)은 회원 관리 안의 탭이라 같은 그림을 쓴다. */
export const iconOf = (view) => ALL_NAVIGATION.find((item) => item.id === (view === 'Admins' ? 'Members' : view))?.icon;
