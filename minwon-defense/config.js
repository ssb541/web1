/* ==========================================================================
 * 서버 연동 설정 (config.js)
 * 비워 두면 '모의 서버'(내 브라우저 저장소)로 랭킹·레이드가 바로 동작합니다.
 * Supabase 를 만든 뒤 아래 두 값만 채우면 즉시 실시간 연동돼요.
 * 자세한 순서는 SUPABASE_SETUP.md 를 보세요.
 * ========================================================================== */
window.MW_CONFIG = {
  SUPABASE_URL: '',        // 예: 'https://abcdxyz.supabase.co'
  SUPABASE_ANON_KEY: '',   // Project Settings → API → anon public key
  RAID_ID: 'season1',      // 레이드 회차 이름 (바꾸면 새 보스가 나타나요)
};
