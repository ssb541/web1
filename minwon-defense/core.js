/* ==========================================================================
 * 민원 방어대 - 핵심 규칙 (core.js)
 *  화면(DOM)과 완전히 분리된 순수 로직입니다. 브라우저/Node 양쪽에서 동작합니다.
 * ========================================================================== */
(function (root) {
  'use strict';

  const W = 960, H = 540;
  const LANES = [170, 290, 410];      // 레인(행) y 좌표
  const ZONE = { x0: 90, x1: 440, y0: 130, y1: 450 };   // 직원을 세울 수 있는 배치 구역(자유 배치)
  const DOORX = 60;                   // 관리사무소 입구
  const FINAL_DAY = 12;
  const SEE_X = 460;      // 민원이 이 선(화면 중앙)까지 들어오기 전에는 직원도 민원도 공격·스킬을 쓰지 않고, 들어오는 순간 일제히 교전합니다
  const CHASE_X = SEE_X - 6;    // 직원이 달려 나갈 수 있는 가장 오른쪽 위치 (경계선 안쪽까지만: 454)

  /* ---------- 난수 (테스트용 시드 지원) ---------- */
  let rnd = Math.random;
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function setSeed(s) { rnd = s == null ? Math.random : mulberry32(s); }
  function strHash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // 오늘의 당직: 같은 날짜면 누구나 같은 이력서·같은 민원 순서가 나오도록 용도별로 따로 난수를 만듭니다
  function withStream(G, tag, fn) {
    if (!G || !G.dailySeed) return fn();
    const old = rnd; rnd = mulberry32(strHash(G.dailySeed + '|' + tag));
    try { return fn(); } finally { rnd = old; }
  }
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  /* ---------- 직원 데이터 ---------- */
  // cd: 스킬 쿨타임(초) / pref: 자동배치 선호 열 (0 뒤 ~ 2 앞)
  const UNITS = {
    guard: {
      name: '경비원', emoji: '💂', tags: ['현장', '베테랑', '땅'], rar: 1,
      hp: 130, atk: 9, itv: 1.1, range: 48, cd: 8, pref: 2,
      skill: '든든한 방패', desc: '8초마다 자신에게 보호막(최대체력 40%)을 두릅니다. 앞줄을 맡기세요.',
    },
    cleaner: {
      name: '미화원', emoji: '🧹', tags: ['현장', '베테랑', '물'], rar: 1,
      hp: 85, atk: 6, itv: 1.3, range: 85, cd: 5, pref: 2,
      skill: '대걸레 휘두르기', desc: '5초마다 주변 적 전체를 쓸어 피해를 주고 2초간 느리게 만듭니다.',
    },
    fix: {
      name: '시설기사', emoji: '🔧', tags: ['현장', '불'], rar: 1,
      hp: 65, atk: 12, itv: 1.3, range: 175, cd: 6, pref: 1,
      skill: '긴급 수리', desc: '6초마다 가장 다친 동료를 치료합니다. 멀리서 공구를 던집니다.',
    },
    rookie: {
      name: '신입 인턴', emoji: '🧑‍💼', tags: ['신입', '불'], rar: 1,
      hp: 55, atk: 7, itv: 0.75, range: 135, cd: 0, pref: 0,
      skill: '패기', desc: '적을 처치할 때마다 공격력이 올라갑니다. 공격이 빠릅니다.',
    },
    accountant: {
      name: '경리', emoji: '🧮', tags: ['사무', '땅'], rar: 2,
      hp: 68, atk: 6, itv: 1.35, range: 195, cd: 7, pref: 0,
      skill: '예산 집행', desc: '7초마다 모든 동료의 공격 속도를 5초간 35% 올립니다. 배치돼 있으면 승리 골드 +2.',
    },
    counselor: {
      name: '민원상담원', emoji: '🎧', tags: ['사무', '신입', '물'], rar: 2,
      hp: 70, atk: 6, itv: 1.3, range: 165, cd: 7, pref: 0,
      skill: '경청과 공감', desc: '7초마다 주변 적의 공격력을 4초간 55% 낮춥니다.',
    },
    safety: {
      name: '안전관리자', emoji: '🧯', tags: ['현장', '불'], rar: 2,
      hp: 85, atk: 7, itv: 1.2, range: 125, cd: 6, pref: 1,
      skill: '소화기 분사', desc: '6초마다 적 무리를 3초간 절반 속도로 늦춥니다.',
    },
    elec: {
      name: '전기기사', emoji: '⚡', tags: ['현장', '신입', '전기'], rar: 3,
      hp: 60, atk: 15, itv: 1.5, range: 165, cd: 7, pref: 0,
      skill: '고압 방전', desc: '7초마다 적 3명에게 강한 번개를 내리칩니다. 평타도 두 번째 적에게 튑니다.',
    },
    manager: {
      name: '관리소장', emoji: '👔', tags: ['사무', '베테랑', '땅'], rar: 3,
      hp: 110, atk: 10, itv: 1.2, range: 150, cd: 9, pref: 1,
      skill: '소장 결재', desc: '9초마다 모든 적을 1.5초 멈춥니다. 동료 전체 공격력 +10%(상시).',
    },
    gardener: {
      name: '조경기사', emoji: '🌳', tags: ['현장', '베테랑', '땅'], rar: 1,
      hp: 105, atk: 7, itv: 1.2, range: 110, cd: 8, pref: 2,
      skill: '뿌리 속박', desc: '8초마다 적 무리를 뿌리로 1.4초 묶고 피해를 줍니다.',
    },
    plumber: {
      name: '배관기사', emoji: '🚰', tags: ['현장', '신입', '물'], rar: 1,
      hp: 80, atk: 11, itv: 1.3, range: 120, cd: 9, pref: 1,
      skill: '수압 폭발', desc: '9초마다 적 무리를 강한 물대포로 쓸어 큰 피해를 주고 느리게 합니다.',
    },
    patrol: {
      name: '야간순찰', emoji: '🔦', tags: ['현장', '신입', '전기'], rar: 1,
      hp: 85, atk: 8, itv: 1.0, range: 55, cd: 8, pref: 2,
      skill: '손전등 표시', desc: '8초마다 적 무리를 비춰 5초간 받는 피해를 30% 늘립니다.',
    },
    welder: {
      name: '용접기사', emoji: '🔥', tags: ['현장', '베테랑', '불'], rar: 2,
      hp: 90, atk: 10, itv: 1.2, range: 50, cd: 7, pref: 2,
      skill: '용접 불꽃', desc: '7초마다 주변 적에게 불꽃을 튀겨 피해를 주고 4초간 태웁니다.',
    },
    it: {
      name: '전산팀장', emoji: '🖥️', tags: ['사무', '신입', '전기'], rar: 2,
      hp: 55, atk: 7, itv: 1.3, range: 190, cd: 9, pref: 0,
      skill: '서버 과부하', desc: '9초마다 적 3명을 감전시켜 피해를 주고 1.2초 멈춥니다.',
    },
    purifier: {
      name: '정수기사', emoji: '💦', tags: ['사무', '베테랑', '물'], rar: 2,
      hp: 70, atk: 7, itv: 1.3, range: 170, cd: 8, pref: 0,
      skill: '시원한 정수', desc: '8초마다 모든 동료의 체력을 최대치의 25% 회복합니다.',
    },
    broadcaster: {
      name: '방송담당', emoji: '📢', tags: ['사무', '신입', '전기'], rar: 2,
      hp: 58, atk: 6, itv: 1.3, range: 185, cd: 9, pref: 0,
      skill: '안내 방송', desc: '9초마다 모든 민원을 4초간 느리게 하고 공격력을 낮춥니다.',
    },
  };

  /* ---------- 등급 (합성으로 올라가요) ---------- */
  const GRADES = [
    { n: '', m: 1, col: '' },
    { n: '경력직', m: 1.35, col: '#6fd3ff' },
    { n: '에이스', m: 1.8, col: '#c58bff' },
    { n: '', m: 2.6, col: '#ffd23f' },   // 명장: 직군마다 이름이 달라요
  ];
  const LEGEND = { '현장': '고급 기능장', '사무': '수석 주임', '베테랑': '전설의 반장', '신입': '사내 천재' };
  const legendTitle = (key) => LEGEND[UNITS[key].tags[0]] || '명장';
  const gradeName = (key, g) => g >= 3 ? legendTitle(key) : GRADES[g || 0].n;
  const unitName = (key, g, star) => (g ? gradeName(key, g) + ' ' : '') + (star >= 4 ? starName(key, star) : UNITS[key].name);

  // 전투 중 이동 속도(px/초)
  const MOVE = { guard: 78, cleaner: 90, fix: 82, rookie: 108, accountant: 70, counselor: 76, safety: 76, elec: 88, manager: 70, gardener: 80, plumber: 84, patrol: 94, welder: 82, it: 72, purifier: 72, broadcaster: 74 };

  /* ---------- 시너지 (서로 다른 직원 종류 기준) ---------- */
  const SYNERGY = {
    '현장': { th: [3, 5], text: ['체력 +15%', '체력 +35%, 공격 +10%'], eff: [{ hp: .15 }, { hp: .35, atk: .10 }] },
    '사무': { th: [2, 3], text: ['스킬 쿨타임 -20%', '쿨타임 -35%, 승리 골드 +2'], eff: [{ cd: .20 }, { cd: .35, gold: 2 }] },
    '베테랑': { th: [2, 3], text: ['공격력 +15%', '공격력 +30%'], eff: [{ atk: .15 }, { atk: .30 }] },
    '신입': { th: [2, 3], text: ['공격 속도 +20%', '공격 속도 +40%'], eff: [{ spd: .20 }, { spd: .40 }] },
  };

  // 속성 시너지 (롤토체스식): 같은 속성 직원을 모으면 전원에게 효과
  Object.assign(SYNERGY, {
    '불': { icon: '🔥', th: [2, 4], text: ['공격하면 3초간 화상 (초당 공격력 20%)', '화상 초당 공격력 45%'], eff: [{ burn: .20 }, { burn: .45 }] },
    '물': { icon: '💧', th: [2, 4], text: ['5초마다 체력 6% 회복', '5초마다 체력 12% 회복 + 시작 보호막'], eff: [{ regenP: .06 }, { regenP: .12, startShield: .2 }] },
    '전기': { icon: '⚡', th: [2, 4], text: ['공격이 25% 확률로 옆 적에게 튑니다', '튀는 확률 50%, 피해 증가'], eff: [{ chain: .25 }, { chain: .50 }] },
    '땅': { icon: '🪨', th: [2, 4], text: ['받는 피해 -12%', '받는 피해 -25%'], eff: [{ res: .12 }, { res: .25 }] },
  });

  /* ---------- 특별 조합 (이 직원들이 함께 배치되면 발동) ---------- */
  const COMBOS = [
    { id: 'night', name: '야간 순찰조', keys: ['guard', 'patrol'], text: '체력 +15%, 공격력 +8%', eff: { hp: .15, atk: .08 } },
    { id: 'pipe', name: '배관 긴급출동', keys: ['plumber', 'fix'], text: '스킬 쿨타임 -15%', eff: { cd: .15 } },
    { id: 'fire', name: '화재 대응반', keys: ['safety', 'welder'], text: '공격력 +12%, 화상 +10%', eff: { atk: .12, burn: .10 } },
    { id: 'garden', name: '시설팀 3인방', keys: ['fix', 'gardener', 'plumber'], text: '체력 +20%, 5초마다 3% 회복', eff: { hp: .20, regenP: .03 } },
    { id: 'cs', name: '민원 상담 TF', keys: ['counselor', 'accountant', 'manager'], text: '공격 속도 +15%, 승리 골드 +2', eff: { spd: .15, gold: 2 } },
    { id: 'it', name: '전산·방송 센터', keys: ['it', 'broadcaster'], text: '공격 속도 +20%', eff: { spd: .20 } },
    { id: 'mentor', name: '사수와 부사수', keys: ['manager', 'rookie'], text: '공격력 +15%', eff: { atk: .15 } },
    { id: 'clean', name: '위생 관리팀', keys: ['cleaner', 'purifier'], text: '5초마다 6% 회복, 체력 +10%', eff: { regenP: .06, hp: .10 } },
    { id: 'storm', name: '정전 대응반', keys: ['elec', 'patrol', 'it'], text: '튀는 확률 +25%, 공격력 +10%', eff: { chain: .25, atk: .10 } },
  ];
  function comboInfo(G) {
    const have = new Set(boardUnits(G).map(u => u.key));
    boardUnits(G).forEach(u => (u.inherit || []).forEach(k => have.add(k)));   // 물려받은 기술도 인정
    return COMBOS.map(c => ({ id: c.id, name: c.name, keys: c.keys, text: c.text, n: c.keys.filter(k => have.has(k)).length, on: c.keys.every(k => have.has(k)) }));
  }

  /* ---------- 비품(유물) ---------- */
  const RELICS = {
    radio:   { name: '무전기', emoji: '📻', desc: '공격 속도 +15%', mod: { spd: .15 } },
    gloves:  { name: '두툼한 장갑', emoji: '🧤', desc: '체력 +20%', mod: { hp: .20 } },
    coffee:  { name: '믹스커피 한 박스', emoji: '☕', desc: '스킬 쿨타임 -20%', mod: { cd: .20 } },
    ledger:  { name: '순찰 일지', emoji: '📒', desc: '승리 골드 +3', mod: { gold: 3 } },
    cctv:    { name: 'CCTV 증설', emoji: '📹', desc: '사거리 +20%', mod: { range: .20 } },
    aircon:  { name: '사무실 에어컨', emoji: '❄️', desc: '전투 중 5초마다 동료 전체 체력 회복', mod: { regen: 6 } },
    mic:     { name: '방송용 확성기', emoji: '📢', desc: '전투 시작 때 모든 적이 2.5초 멈춤', mod: { stunStart: 2.5 } },
    desk:    { name: '책상 한 줄 추가', emoji: '🪑', desc: '배치 가능 인원 +1', mod: { slots: 1 } },
    lounge:  { name: '직원 휴게실', emoji: '🛋️', desc: '대기석 +1, 평판 최대치 +2', mod: { bench: 1, maxRep: 2 } },
    award:   { name: '우수 사원상', emoji: '🏅', desc: '공격력 +12%', mod: { atk: .12 } },
    kit:     { name: '비상 약품함', emoji: '🩹', desc: '전투 후 평판 +1 추가 회복', mod: { repHeal: 1 } },
  };

  /* ---------- 민원(적) 데이터 ---------- */
  const ENEMIES = {
    noise:   { name: '층간소음 좀비', emoji: '🔊', hp: 30, spd: 58, atk: 4, itv: 1.0, reach: 40, cost: 8, size: 34, leak: 1 },
    parcel:  { name: '택배 분실 민원인', emoji: '📦', hp: 38, spd: 66, atk: 3, itv: 1.0, reach: 38, cost: 10, size: 34, leak: 1, steal: 4 },
    parking: { name: '주차 분쟁 아저씨', emoji: '🚗', hp: 125, spd: 26, atk: 11, itv: 1.2, reach: 44, cost: 20, size: 44, leak: 2 },
    leak:    { name: '누수 좀비', emoji: '💧', hp: 55, spd: 36, atk: 5, itv: 1.0, reach: 38, cost: 14, size: 36, leak: 1, split: 'drip' },
    drip:    { name: '물귀신 꼬맹이', emoji: '🫧', hp: 16, spd: 52, atk: 3, itv: 1.0, reach: 34, cost: 0, size: 26, leak: 1 },
    call:    { name: '항의 전화 아줌마', emoji: '☎️', hp: 42, spd: 30, atk: 5, itv: 1.6, reach: 40, range: 150, cost: 14, size: 34, leak: 1 },
    drunk:   { name: '진상 취객', emoji: '🍺', hp: 95, spd: 30, atk: 7, itv: 1.3, reach: 42, cost: 16, size: 38, leak: 1, sway: 1, dodge: 1 },
    rider:   { name: '배달 라이더', emoji: '🛵', hp: 22, spd: 100, atk: 5, itv: 0.9, reach: 38, cost: 8, size: 34, leak: 1 },
    smoker:  { name: '베란다 흡연러', emoji: '🚬', hp: 40, spd: 32, atk: 4, itv: 1.5, reach: 40, range: 140, cost: 13, size: 36, leak: 1 },
    boss1:   { name: '악성 민원인', emoji: '😡', hp: 600, spd: 20, atk: 15, itv: 1.3, reach: 50, cost: 0, size: 68, leak: 3, boss: true, summon: 'noise', summonT: 5 },
    boss2:   { name: '악성 유튜버', emoji: '🎥', hp: 1400, spd: 19, atk: 19, itv: 1.2, reach: 50, cost: 0, size: 68, leak: 3, boss: true, summon: 'call', summonT: 5.5 },
    boss3:   { name: '입주자대표회의', emoji: '🏛️', hp: 2900, spd: 17, atk: 28, itv: 1.2, reach: 56, cost: 0, size: 78, leak: 5, boss: true, summon: 'parking', summonT: 6 },
  };
  ENEMIES.raid = { name: '전 단지 합동 감사단', emoji: '📋', hp: 1e7, spd: 55, atk: 38, itv: 1.2, reach: 60, cost: 0, size: 90, leak: 0, boss: true, summon: 'noise', summonT: 4 };
  // 3일차 첫 보스: 목줄 안 한 개 아줌마 (풀린 강아지를 계속 내보냄). 이기면 목줄을 채우고 사과하며 퇴장
  ENEMIES.bossdog = { name: '목줄 안 한 개 아줌마', emoji: '🐕', hp: 250, spd: 24, atk: 8, itv: 1.3, reach: 48, cost: 0, size: 60, leak: 2, boss: true, summon: 'dog', summonT: 4.5, tame: true };
  // 100세대 최종 보스: 쿵쿵따 뛰어노는 아이들 — 라인을 빠르게 갈아타며 '층간소음 파동'(범위 피해)을 쏩니다
  ENEMIES.boss_kids = { name: '쿵쿵따 뛰어노는 아이들', emoji: '🧒', hp: 520, spd: 44, atk: 9, itv: 1.8, reach: 40, range: 175, cost: 0, size: 62, leak: 3, boss: true, summon: 'noise', summonT: 6, tame: true, hop: 1, aoe: 1 };
  ENEMIES.dog = { name: '풀린 강아지', emoji: '🐶', hp: 16, spd: 125, atk: 5, itv: 0.8, reach: 34, cost: 0, size: 28, leak: 1 };
  const BOSS_ORDER = ['bossdog', 'boss1', 'boss2', 'boss3'];   // 3·6·9·12일차 (이후 무한 모드에서도 반복)
  // 굴복·갱생한 민원인이 순해져서 왼쪽으로 지나가며 하는 말
  const SURRENDER = ['"죄송합니다…"', '"수고하십니다!"', '"조용히 지낼게요"', '"바로 치울게요"', '"다음엔 조심할게요"', '"제가 너무했네요…"'];
  const SURRENDER_BOSS = { bossdog: '"죄송합니다… 목줄 채울게요"', boss_kids: '"조용히 놀게요… 죄송합니다!"', boss1: '"…제가 너무 흥분했네요"', boss2: '"방송 끄겠습니다…"', boss3: '"안건 철회합니다…"', raid: '"감사를 마칩니다…"' };

  const QUIPS = {
    noise: ['"윗집에서 새벽에 러닝머신을 돌려요!"', '"쿵쿵 소리 때문에 잠을 못 자요!"', '"애들 뛰는 소리 좀 어떻게 해주세요!"'],
    parcel: ['"택배가 없어졌어요! CCTV 보여주세요!"', '"제 택배 어디 갔나요?"'],
    parking: ['"제 자리에 누가 주차했어요!"', '"이중주차 차 좀 빼주세요!"', '"방문차량 주차 왜 막아요?"'],
    leak: ['"천장에서 물이 새요!"', '"화장실 배수구가 역류해요!"'],
    call: ['"여보세요? 소장님 좀 바꿔주세요."', '"엘리베이터 또 고장났어요!"', '"관리비가 왜 이렇게 올랐죠?"'],
    drunk: ['"어이~ 관리소장 나와봐! 딸꾹!"', '"내가 이 동 반장이야~ 딸꾹!"'],
    rider: ['"배달 왔는데 문 좀 열어주세요!"', '"공동현관 비번이 뭐예요?"'],
    smoker: ['"베란다에서 담배 좀 피우는데 뭐 어때서!"', '"냄새 난다고요? 저 아닌데요?"'],
    boss1: ['"내가 누군 줄 알아! 책임자 나와!"'],
    boss2: ['"지금부터 생방송 켭니다? 구독 부탁드려요~"'],
    boss3: ['"관리 방식에 대해 긴급 안건 상정합니다!"'],
    raid: ['"전 단지 합동 감사를 시작합니다!"', '"서류 전부 제출하세요!"'],
  };
  QUIPS.boss_kids = ['"쿵쿵따! 쿵쿵따!"', '"뛰지 말라구요? 싫어요~!"'];
  QUIPS.bossdog = ['"우리 애는 안 물어요~! 순해요!"'];

  /* ---------- 게임 상태 ---------- */
  function newGame() {
    return {
      day: 1, gold: 6, rep: 10, maxRep: 10,
      roster: [],            // {id,key,star,pos:null|{x,y}}  pos 가 있으면 배치됨
      relics: [],
      boost: 0,              // 현장 전체 강화 단계 (골드로 구매, 팀 전체 공격·체력 +5%/단계)
      nextId: 1,
      snack: false,
      extraSlots: 0,         // 골드로 산 추가 배치 자리
      phase: 'draft',
      draftsLeft: 3,         // 오늘 남은 채용 횟수 (첫날은 3명으로 시작)
      wave: null,
      stats: { kills: 0, leaked: 0, hires: 0 },
      items: [],             // 비품 아이템 슬롯 (장착 전 보관함)
      metaUp: { gold: 0, atk: 0, hp: 0, merge: 0 },   // 로비 영구 강화 단계 (로비에서 구매한 값을 판 시작 때 복사)
      envN: 0,
      endless: false,
    };
  }

  /* ---------- 로비 영구 강화 · 장착 비품 · 블라인드 봉투 ---------- */
  const META_STEP = { atk: 0.03, hp: 0.03, merge: 0.02, gold: 1 };   // 한 단계당 효과
  const META_MAX = 5;
  const META_UP = {
    gold:  { name: '비상금 두둑', emoji: '💰', text: '시작 골드 +1 / 단계' },
    atk:   { name: '현장 교육', emoji: '🗡️', text: '직원 공격력 +3% / 단계' },
    hp:    { name: '근무 환경 개선', emoji: '🛡️', text: '직원 체력 +3% / 단계' },
    merge: { name: '행운의 도장', emoji: '🎲', text: '합성 성공 확률 +2%p / 단계' },
  };
  const metaCost = (lv) => 3 + 2 * lv;   // 0→1단계 3점, 1→2단계 5점 …
  const ITEM_SLOTS = 6, ITEM_PER_UNIT = 2;
  // 장착형 비품: 직원에게 끌어다 놓으면 그 직원만 강해집니다 (직원당 최대 2개)
  const ITEMS = {
    wrench:    { name: '몽키스패너', emoji: '🔧', desc: '공격력 +15%', mod: { atk: .15 }, w: 10 },
    helmet:    { name: '안전모', emoji: '⛑️', desc: '체력 +20%', mod: { hp: .20 }, w: 10 },
    energy:    { name: '에너지드링크', emoji: '🥤', desc: '공격 속도 +15%', mod: { as: .15 }, w: 8 },
    megaphone: { name: '확성기', emoji: '📢', desc: '사거리 +12% · 타격 시 민원 둔화', mod: { range: .12, slow: 1 }, w: 6 },
    parka:     { name: '방한복', emoji: '🧥', desc: '받는 피해 -12%', mod: { res: .12 }, w: 8 },
    coffee:    { name: '커피믹스', emoji: '☕', desc: '스킬 쿨타임 -15%', mod: { cd: .15 }, w: 8 },
  };
  function itemMods(u) {
    const m = { atk: 0, hp: 0, as: 0, range: 0, res: 0, cd: 0, slow: 0 };
    (u.items || []).forEach(k => { const x = ITEMS[k]; if (x) for (const p in x.mod) m[p] += x.mod[p]; });
    return m;
  }
  function equipItem(G, itemIdx, unitId) {
    const u = G.roster.find(x => x.id === unitId), k = G.items[itemIdx];
    if (!u || !k) return { ok: false, why: '장착할 수 없어요' };
    u.items = u.items || [];
    if (u.items.length >= ITEM_PER_UNIT) return { ok: false, why: '이 직원은 비품을 이미 ' + ITEM_PER_UNIT + '개 끼고 있어요' };
    G.items.splice(itemIdx, 1); u.items.push(k);
    return { ok: true, key: k };
  }
  function unequipItem(G, unitId, slot) {
    const u = G.roster.find(x => x.id === unitId); if (!u || !u.items || !u.items[slot]) return { ok: false };
    if (G.items.length >= ITEM_SLOTS) return { ok: false, why: '비품 슬롯이 가득 찼어요' };
    G.items.push(u.items.splice(slot, 1)[0]); return { ok: true };
  }
  const giveBackItems = (G, u) => { (u.items || []).forEach(k => { if (G.items.length < ITEM_SLOTS) G.items.push(k); else G.gold += 2; }); u.items = []; };

  // 블라인드 서류 봉투: 열기 전에는 직원/비품/공문 중 무엇인지 모릅니다
  const MEMOS = [
    { id: 'bonus', name: '특별 수당 공문', emoji: '💵', w: 6 },
    { id: 'rest',  name: '복지 공문',      emoji: '🩹', w: 4 },
  ];
  const memoVal = (G, id) => id === 'bonus' ? 3 + Math.ceil(effDay(G) / 2) : 2;
  const memoText = (G, id) => id === 'bonus' ? '골드 +' + memoVal(G, id) : '평판 +' + memoVal(G, id);
  function envelopeOptions(G, n) {
    n = n || 3;
    return withStream(G, 'e' + G.day + ':' + (G.envN || 0) + ':' + (G.rr || 0), () => {
      const need = G.roster.length < 3;   // 직원이 부족한 초반에는 세 봉투가 모두 직원입니다 (그래도 열기 전엔 비밀)
      const types = [];
      for (let i = 0; i < n; i++) { const r = rnd(); types.push(need ? 'staff' : r < 0.5 ? 'staff' : r < 0.82 ? 'item' : 'memo'); }
      const keys = draftOptions0(G, Math.max(1, types.filter(t => t === 'staff').length));
      return types.map(t => {
        if (t === 'staff') return { type: 'staff', key: keys.shift() || 'rookie' };
        if (t === 'item') { const ks = Object.keys(ITEMS), tot = ks.reduce((a, k) => a + ITEMS[k].w, 0); let x = rnd() * tot, key = ks[0]; for (const k of ks) { x -= ITEMS[k].w; if (x <= 0) { key = k; break; } } return { type: 'item', key }; }
        const tot = MEMOS.reduce((a, m) => a + m.w, 0); let x = rnd() * tot, id = MEMOS[0].id; for (const m of MEMOS) { x -= m.w; if (x <= 0) { id = m.id; break; } }
        return { type: 'memo', id };
      });
    });
  }
  const envRerollCost = (G) => 2 + (G.rr || 0);
  // 봉투를 열어 효과를 적용합니다. 자리가 없으면 골드로 바꿔 줍니다.
  function openEnvelope(G, env) {
    G.envN = (G.envN || 0) + 1;
    if (env.type === 'staff') {
      if (G.roster.length >= rosterCap(G)) { G.gold += 3; return Object.assign({ full: true, gold: 3 }, env); }
      G.stats.hires++;
      const u = { id: G.nextId++, key: env.key, star: 1, grade: 0, pos: null }; G.roster.push(u);
      if (boardUnits(G).length < boardLimit(G)) autoPlaceOne(G, u);
      return Object.assign({ unit: u }, env);
    }
    if (env.type === 'item') {
      if (G.items.length >= ITEM_SLOTS) { G.gold += 3; return Object.assign({ full: true, gold: 3 }, env); }
      G.items.push(env.key); return Object.assign({}, env);
    }
    const v = memoVal(G, env.id);
    if (env.id === 'bonus') G.gold += v; else G.rep = Math.min(G.maxRep, G.rep + v);
    return Object.assign({ v }, env);
  }
  // 단지 클리어 별점(평판이 많이 남을수록 높음)과 영구 재화 '관리비 포인트'
  const stageStars = (G) => { const r = G.rep / Math.max(1, G.maxRep); return r >= 0.8 ? 3 : r >= 0.5 ? 2 : 1; };
  function stageReward(G) { const P = campPos(G), st = stageStars(G); return { stars: st, pts: st + (P ? P.gi : 0) }; }
  const MERGE_P = [0, 0.80, 0.65, 0.45, 0.30];   // ★1→2, ★2→3, ★3→4, ★4→5 합성 기본 성공 확률
  const mergeChance = (G, star) => Math.min(0.95, (MERGE_P[star] || 0) + META_STEP.merge * ((G.metaUp && G.metaUp.merge) || 0));

  function relicMods(G) {
    const m = { hp: 0, atk: 0, spd: 0, cd: 0, range: 0, gold: 0, regen: 0, stunStart: 0, slots: 0, bench: 0, maxRep: 0, repHeal: 0, burn: 0, regenP: 0, chain: 0, res: 0, startShield: 0 };
    G.relics.forEach(k => { const r = RELICS[k].mod; for (const p in r) m[p] += r[p]; });
    return m;
  }
  function boardLimit(G) { return Math.min(9, 3 + Math.floor((G.day - (G.dayOff || 0) - 1) / 2) + relicMods(G).slots + (G.extraSlots || 0)); }
  const slotCost = (G) => 6 + 4 * (G.extraSlots || 0);
  function nextFreeSlotDay(G) { // 날짜가 지나면서 자연스럽게 늘어나는 다음 날짜 (없으면 0)
    for (let d = G.day + 1; d <= G.day + 12; d++) {
      if (3 + Math.floor((d - (G.dayOff || 0) - 1) / 2) + relicMods(G).slots + (G.extraSlots || 0) > boardLimit(G) && boardLimit(G) < 9) return d;
    }
    return 0;
  }
  function buySlot(G) {
    if (boardLimit(G) >= 9) return { ok: false, why: 'max' };
    if (boardUnits(G).length < boardLimit(G)) return { ok: false, why: 'room' };   // 아직 빈 자리가 있으면 살 필요가 없습니다
    const c = slotCost(G); if (G.gold < c) return { ok: false, why: 'gold' };
    G.gold -= c; G.extraSlots = (G.extraSlots || 0) + 1;
    const bench = benchUnits(G)[0]; if (bench && boardUnits(G).length < boardLimit(G)) autoPlaceOne(G, bench);
    return { ok: true, cost: c };
  }
  // 현장 전체 강화 (5~11일차에 남는 골드를 쓸 수 있는 반복 투자) — 한 단계마다 팀 전체 공격·체력 +5%
  const BOOST_MAX = 12;
  function boostCost(G) { return 8 + 4 * (G.boost || 0); }
  function buyBoost(G) {
    if ((G.boost || 0) >= BOOST_MAX) return { ok: false, why: 'max' };
    const c = boostCost(G);
    if (G.gold < c) return { ok: false, why: 'gold' };
    G.gold -= c; G.boost = (G.boost || 0) + 1;
    return { ok: true, cost: c, boost: G.boost };
  }
  // 비품 추가 구매 — 남는 골드로 무작위 비품 한 가지
  const RELIC_BUY_COST = 12;
  function relicBuyPool(G) { return Object.keys(RELICS).filter(k => !G.relics.includes(k) && !(k === 'desk' && boardLimit(G) >= 9)); }
  function buyRelic(G) {
    const opts = relicBuyPool(G);
    if (!opts.length) return { ok: false, why: 'empty' };
    if (G.gold < RELIC_BUY_COST) return { ok: false, why: 'gold', cost: RELIC_BUY_COST };
    G.gold -= RELIC_BUY_COST;
    const k = opts[Math.floor(rnd() * opts.length)];
    G.relics.push(k); recomputeMaxRep(G);
    return { ok: true, key: k, cost: RELIC_BUY_COST };
  }
  function benchMax(G) { return 5 + relicMods(G).bench; }
  function rosterCap(G) { return boardLimit(G) + benchMax(G); }
  function boardUnits(G) { return G.roster.filter(u => u.pos); }
  function benchUnits(G) { return G.roster.filter(u => !u.pos); }
  function unitNear(G, x, y, r) {
    let best = null, bd = r;
    G.roster.forEach(u => { if (!u.pos) return; const d = Math.hypot(u.pos.x - x, u.pos.y - y); if (d <= bd) { bd = d; best = u; } });
    return best;
  }

  function synergyInfo(G) {
    const keys = new Set();   // 합성으로 물려받은 직원의 직군·속성도 그대로 인정합니다
    boardUnits(G).forEach(u => { keys.add(u.key); (u.inherit || []).forEach(k => keys.add(k)); });
    const out = [];
    for (const tag in SYNERGY) {
      let n = 0; keys.forEach(k => { if (UNITS[k].tags.includes(tag)) n++; });
      const S = SYNERGY[tag];
      let lv = 0; S.th.forEach((t, i) => { if (n >= t) lv = i + 1; });
      out.push({ tag, n, lv, th: S.th, text: S.text });
    }
    return out;
  }

  // 시너지 + 비품 + 간식 + 소장 오라를 합친 전투 보정치
  function calcMods(G) {
    const m = relicMods(G);
    synergyInfo(G).forEach(s => {
      if (s.lv > 0) { const e = SYNERGY[s.tag].eff[s.lv - 1]; for (const p in e) m[p] = (m[p] || 0) + e[p]; }
    });
    comboInfo(G).forEach(c => { if (c.on) { const e = COMBOS.find(x => x.id === c.id).eff; for (const p in e) m[p] = (m[p] || 0) + e[p]; } });
    if (G.snack) m.atk += 0.15;
    if (G.boost) { m.atk += 0.05 * G.boost; m.hp += 0.05 * G.boost; }   // 현장 강화
    if (G.metaUp) { m.atk += META_STEP.atk * (G.metaUp.atk || 0); m.hp += META_STEP.hp * (G.metaUp.hp || 0); }   // 로비 영구 강화
    const mg = boardUnits(G).filter(u => hasSk(u, 'manager'));
    m.aura = mg.reduce((a, u) => a + 0.10 + 0.05 * (u.star - 1), 0);
    return m;
  }

  /* ---------- 채용 / 승진 / 퇴사 / 배치 ---------- */
  function draftOptions(G, n) { return withStream(G, 'd' + G.day + ':' + G.draftsLeft + ':' + (G.rr || 0), () => draftOptions0(G, n)); }
  function draftOptions0(G, n) {
    n = n || 3;
    const UL = G.camp ? new Set(unlockedKeys(G)) : null;
    const w = (k) => {
      const r = UNITS[k].rar;
      if (UL) return UL.has(k) ? (r === 1 ? 10 : r === 2 ? 7 : 5) : 0;
      if (r === 1) return 10;
      if (r === 2) return G.day >= 2 ? 6 : 0;
      return G.day >= 4 ? 4 : (G.day >= 3 ? 1.5 : 0);
    };
    // 첫날은 이미 뽑은 직원이 또 나오지 않게 해서 서로 다른 세 명으로 시작하게 합니다
    const keys = Object.keys(UNITS).filter(k => w(k) > 0 && !(G.day === 1 && G.roster.some(u => u.key === k)));
    const res = [];
    while (res.length < n && keys.length) {
      const tot = keys.reduce((a, k) => a + w(k), 0);
      let x = rnd() * tot, idx = 0;
      for (; idx < keys.length; idx++) { x -= w(keys[idx]); if (x <= 0) break; }
      idx = Math.min(idx, keys.length - 1);
      res.push(keys[idx]); keys.splice(idx, 1);
    }
    return res;
  }
  function relicOptions(G, n) { return withStream(G, 'r' + G.day, () => relicOptions0(G, n)); }
  function relicOptions0(G, n) {
    const keys = Object.keys(RELICS).filter(k => !G.relics.includes(k) && !(k === 'desk' && boardLimit(G) >= 9));
    const res = [];
    while (res.length < (n || 3) && keys.length) res.push(keys.splice(Math.floor(rnd() * keys.length), 1)[0]);
    return res;
  }

  function canHire(G, key) { return G.roster.length < rosterCap(G); }
  // 같은 직원·같은 ★ 둘을 직접 합치면 확률로 한 단계 진화합니다 (자동 합성은 없습니다)
  function evolvePair(G, a, b) {
    const pos = (b.pos || a.pos) ? Object.assign({}, b.pos || a.pos) : null;
    G.roster = G.roster.filter(x => x !== a && x !== b);
    const inh = []; [a, b].forEach(p => (p.inherit || []).forEach(k => { if (k !== a.key && !inh.includes(k)) inh.push(k); }));
    const u = { id: G.nextId++, key: a.key, star: a.star + 1, grade: Math.max(a.grade || 0, b.grade || 0), inherit: inh, pos: null, items: [] };
    (b.items || []).concat(a.items || []).forEach(k => { if (u.items.length < ITEM_PER_UNIT) u.items.push(k); else if (G.items.length < ITEM_SLOTS) G.items.push(k); else G.gold += 2; });
    G.roster.push(u); if (pos) u.pos = pos;
    G.stats.evos = (G.stats.evos || 0) + 1;
    return u;
  }
  function hire(G, key) {
    if (G.roster.length >= rosterCap(G)) return { ok: false };
    G.stats.hires++;
    const u = { id: G.nextId++, key, star: 1, grade: 0, pos: null }; G.roster.push(u);
    if (boardUnits(G).length < boardLimit(G)) autoPlaceOne(G, u);
    return { ok: true, unit: u };
  }
  function sell(G, id) {
    const i = G.roster.findIndex(u => u.id === id);
    if (i < 0) return 0;
    const g = 1 + G.roster[i].star + 2 * (G.roster[i].grade || 0); giveBackItems(G, G.roster[i]); G.roster.splice(i, 1); G.gold += g; return g;
  }

  /* ---------- 합성: 직원 두 명을 겹치면 확률로 더 높은 등급이 나와요 ---------- */
  function mergeCheck(G, aId, bId) {
    const a = G.roster.find(u => u.id === aId), b = G.roster.find(u => u.id === bId);
    if (!a || !b || a.id === b.id) return { ok: false, why: '합성할 직원 두 명을 골라 주세요' };
    if (a.key === b.key && a.star === b.star) {
      if (a.star >= STAR_MAX) return { ok: false, why: '이미 최고 진화(★5)예요' };
      return { ok: true, a, b, mode: 'star' };
    }
    if ((a.grade || 0) >= 3 && (b.grade || 0) >= 3) return { ok: false, why: '둘 다 이미 최고 등급이에요' };
    return { ok: true, a, b };
  }
  // 후보 카드와 확률. 카드마다 따로 뽑고, 성공한 카드 중 하나를 고를 수 있어요.
  function mergeCards(G, aId, bId) {
    const c = mergeCheck(G, aId, bId); if (!c.ok) return c;
    if (c.mode === 'star') return { ok: true, mode: 'star', a: c.a, b: c.b, to: c.a.star + 1, p: mergeChance(G, c.a.star), comfort: 2 + c.a.star, syn: { lost: [] } };
    const g = Math.max(c.a.grade || 0, c.b.grade || 0);
    const P = [[.80, .20, .01], [.60, .12, .01], [.40, .02, 0]][g] || [0, 0, 0];   // g+1, g+2, 명장
    const cards = [];
    const add = (grade, p) => { if (p > 0 && grade <= 3 && grade > g && !cards.some(x => x.grade === grade)) cards.push({ grade, p }); };
    add(g + 1, P[0]); add(g + 2, P[1]); add(3, P[2]);
    return { ok: true, a: c.a, b: c.b, g, cards, syn: mergeSynergyPreview(G, c.a, c.b) };
  }
  // 합성 뒤 시너지·특별 조합이 어떻게 달라지는지 미리 계산 (물려받은 직군·속성은 그대로 이어져요)
  function mergeSynergyPreview(G, a, b) {
    const onBoard = boardUnits(G);
    if (!a.pos && !b.pos) return { lost: [] };
    const inh = [a, b].reduce((r, p) => r.concat([p.key], p.inherit || []), []);
    const after = onBoard.filter(u => u !== a && u !== b).concat({ key: a.key, inherit: inh.filter(k => k !== a.key), pos: true });
    const f0 = { roster: onBoard }, f1 = { roster: after }, lost = [];
    const s1 = synergyInfo(f1), c1 = comboInfo(f1);
    synergyInfo(f0).forEach((x, i) => { if (s1[i].lv < x.lv) lost.push(`${SYNERGY[x.tag].icon || ''}${x.tag} 시너지 약화`); });
    comboInfo(f0).forEach((c, i) => { if (c.on && !c1[i].on) lost.push(`★ ${c.name} 해제`); });
    return { lost };
  }
  function mergeRoll(G, aId, bId) {
    const m = mergeCards(G, aId, bId); if (!m.ok || m.mode === 'star') return m.ok ? { ok: false, why: '같은 직원·같은 ★은 ★ 합성을 이용하세요' } : m;
    const keys = [m.a.key, m.b.key];
    const rolls = m.cards.map(cd => ({ grade: cd.grade, p: cd.p, hit: rnd() < cd.p, key: keys[Math.floor(rnd() * 2)] }));
    const star = Math.max(m.a.star, m.b.star);
    const fail = { grade: m.g, p: 1, hit: true, fail: true, key: (m.a.grade || 0) >= (m.b.grade || 0) ? m.a.key : m.b.key };
    return { ok: true, rolls, fail, star, a: m.a, b: m.b };
  }
  // ★ 확률 합성: aId(끌어온 재료)를 bId(대상) 위에 놓습니다.
  // 성공 → 대상이 한 단계 진화 / 실패 → 재료 1명만 사라지고 위로 골드를 받으며 대상은 그대로입니다
  function mergeStarRoll(G, aId, bId) {
    const c = mergeCheck(G, aId, bId); if (!c.ok || c.mode !== 'star') return { ok: false, why: c.why };
    const p = mergeChance(G, c.a.star); G.stats.merges = (G.stats.merges || 0) + 1;
    if (rnd() < p) return { ok: true, success: true, p, unit: evolvePair(G, c.a, c.b), star: c.a.star + 1 };
    const comfort = 2 + c.a.star;
    giveBackItems(G, c.a); G.roster = G.roster.filter(x => x !== c.a); G.gold += comfort; G.stats.mergeFails = (G.stats.mergeFails || 0) + 1;
    return { ok: true, success: false, p, target: c.b, comfort, star: c.a.star };
  }
  function mergeApply(G, aId, bId, pick, star) {
    const a = G.roster.find(u => u.id === aId), b = G.roster.find(u => u.id === bId);
    if (!a || !b) return null;
    const pos = (b.pos || a.pos) ? Object.assign({}, b.pos || a.pos) : null;
    G.roster = G.roster.filter(u => u !== a && u !== b);
    const inh = [];   // 두 직원의 고유 기술을 모두 물려받습니다
    [a, b].forEach(p => [p.key].concat(p.inherit || []).forEach(k => { if (k !== pick.key && !inh.includes(k)) inh.push(k); }));
    const u = { id: G.nextId++, key: pick.key, star: star || 1, grade: pick.grade, inherit: inh, pos: null, items: [] };
    (b.items || []).concat(a.items || []).forEach(k => { if (u.items.length < ITEM_PER_UNIT) u.items.push(k); else if (G.items.length < ITEM_SLOTS) G.items.push(k); else G.gold += 2; });
    G.roster.push(u);
    if (pos) u.pos = pos;
    G.stats.merges = (G.stats.merges || 0) + 1;
    return u;
  }

  const clampPos = (x, y) => ({ x: Math.max(ZONE.x0, Math.min(ZONE.x1, x)), y: Math.max(ZONE.y0, Math.min(ZONE.y1, y)) });
  // 겹치지 않게 살짝 밀어내기
  function resolveOverlap(G, id, x, y) {
    let p = clampPos(x, y);
    for (let it = 0; it < 14; it++) {
      let moved = false;
      for (const o of boardUnits(G)) {
        if (o.id === id) continue;
        const dx = p.x - o.pos.x, dy = p.y - o.pos.y, d = Math.hypot(dx, dy);
        if (d < 46) { const k = d < 0.5 ? { x: 1, y: 0 } : { x: dx / d, y: dy / d }; p = clampPos(o.pos.x + k.x * 46, o.pos.y + k.y * 46); moved = true; }
      }
      if (!moved) break;
    }
    return p;
  }
  // 원하는 자리(x,y)에 세우기. 대기석에서 올릴 때는 배치 인원 한도를 확인합니다.
  function placeUnit(G, id, x, y) {
    const u = G.roster.find(q => q.id === id); if (!u) return false;
    if (!u.pos && boardUnits(G).length >= boardLimit(G)) return false;
    u.pos = resolveOverlap(G, id, x, y);
    return true;
  }
  function autoPlaceOne(G, u) {
    const prefX = ZONE.x0 + 55 + UNITS[u.key].pref * 125;
    let best = null, bs = -1e9;
    [prefX - 35, prefX, prefX + 35].forEach(x => [165, 225, 290, 355, 415].forEach(y => {
      let md = 160; boardUnits(G).forEach(o => { if (o !== u) md = Math.min(md, Math.hypot(o.pos.x - x, o.pos.y - y)); });
      const sc = Math.min(md, 110) - Math.abs(x - prefX) * 0.3 + rnd() * 0.5;
      if (sc > bs) { bs = sc; best = { x, y }; }
    }));
    if (best) u.pos = clampPos(best.x, best.y);
  }
  // 전체 자동 배치: 특별 조합·시너지가 최대한 살아나는 조합을 골라 올리고, 역할에 맞게 앞/뒤로 흩어 놓습니다
  function arrScore(units) {
    const fake = { roster: units.map(u => ({ key: u.key, inherit: u.inherit, pos: true })) };
    let sc = 0;
    units.forEach(u => { sc += 10 * starMul(u.star) * GRADES[u.grade || 0].m * (1 + 0.12 * (UNITS[u.key].rar - 1)); });
    synergyInfo(fake).forEach(x => { sc += 14 * x.lv + (x.lv < x.th.length && x.n > 0 ? 2.5 * Math.min(1, x.n / x.th[x.lv]) : 0); });
    comboInfo(fake).forEach(c => { sc += c.on ? 30 : (c.n >= 2 ? 5 * c.n : 0); });
    return sc;
  }
  function autoArrange(G) {
    G.roster.forEach(u => u.pos = null);
    const lim = boardLimit(G), all = G.roster.slice();
    let pick = [];
    while (pick.length < Math.min(lim, all.length)) {   // 한 명씩, 점수가 가장 많이 오르는 직원을 추가
      let best = null, bs = -1e9;
      all.forEach(u => { if (pick.includes(u)) return; const sc = arrScore(pick.concat(u)); if (sc > bs) { bs = sc; best = u; } });
      pick.push(best);
    }
    for (let pass = 0; pass < 2; pass++) {   // 교체해서 더 좋아지면 교체
      let cur = arrScore(pick);
      for (let i = 0; i < pick.length; i++) all.forEach(c => {
        if (pick.includes(c)) return;
        const t = pick.slice(); t[i] = c; const sc = arrScore(t); if (sc > cur + 0.01) { pick = t; cur = sc; }
      });
    }
    pick.sort((a, b) => UNITS[b.key].pref - UNITS[a.key].pref).forEach(u => autoPlaceOne(G, u));
    pick.forEach(u => { if (u.pos) u.pos = resolveOverlap(G, u.id, u.pos.x, u.pos.y); });   // 드물게 겹친 직원을 살짝 밀어냄
  }
  function benchUnit(G, id) { const u = G.roster.find(x => x.id === id); if (u) u.pos = null; }

  /* ---------- 민원 웨이브 생성 ---------- */
  function enemyScale(day) { const d = day - 1; return { hp: 1 + 0.2 * d + 0.05 * d * d + (day > FINAL_DAY ? 0.12 * (day - FINAL_DAY) : 0), atk: 1 + 0.08 * d + 0.006 * d * d }; }
  // 아파트 공감 민원 풀 — 1일차부터 층간소음·택배·세대흡연·누수·물떨어짐·불법주차·취객이 골고루 섞여 나옵니다
  const WAVE_POOL = [
    ['noise', 12], ['parcel', 10], ['smoker', 8], ['leak', 8], ['drip', 5],
    ['parking', 6], ['drunk', 5], ['call', 4], ['rider', 3],
  ];
  // 무거운 민원은 초반에 한 마리씩만 (날이 갈수록 늘어납니다)
  function waveCap(t, day) {
    if (t === 'parking' || t === 'drunk') return 1 + Math.floor((day - 1) / 3);
    if (t === 'call') return 1 + Math.floor((day - 1) / 2);
    if (t === 'rider') return 1 + Math.floor((day - 1) / 2);
    if (t === 'drip') return 4;
    if (t === 'dog') return 8;
    return 99;
  }
  const EASE1 = { hp: 0.62, atk: 0.68, wave: 0.88, boss: 0.6, bossAtk: 0.55, summonT: 1.8, minion: 0.6 };   // 100세대(첫 단지) 초반 완화 배율 — 추가면접 없이도 10일차를 넘길 수 있게
  const WAVE_MUL = 0.43;           // 웨이브 총량 배율 (기존의 약 43%)
  const EN_HP_MUL = 2.4, EN_ATK_MUL = 0.7;   // 일반 민원: 체력 ×2.4, 공격력 ×0.7 (보스 제외)
  function makeWave(day, G) { if (G && G.camp) return withStream(G, 'w' + G.day, () => makeWave0(effDay(G), campPos(G))); return withStream(G, 'w' + day, () => makeWave0(day)); }
  function makeWave0(day, P) {
    const isBoss = P ? (P.isMini || P.isFinal) : day % 3 === 0;
    const POOL = P ? campPool(P) : WAVE_POOL, costOf = (t) => t === 'dog' ? 5 : ENEMIES[t].cost;
    const ed = day > FINAL_DAY ? FINAL_DAY + (day - FINAL_DAY) * 0.55 : day;   // 무한 모드 물량 폭증을 완만하게
    let budget = (60 + 42 * ed) * (1 + 0.03 * (ed - 1)) * (isBoss ? 0.7 : 1) * WAVE_MUL * (P && P.gi === 0 ? EASE1.wave : 1);   // 소수 정예: 물량은 줄이고 한 마리 한 마리를 단단하게
    const list = [], used = {};
    const opts = () => POOL.filter(([t, w]) => w > 0 && costOf(t) <= budget && (used[t] || 0) < waveCap(t, day));
    const add = (t) => { list.push(t); budget -= costOf(t); used[t] = (used[t] || 0) + 1; };
    // 첫 세 마리는 서로 다른 민원으로 — 1일차부터 '오늘은 뭐가 오나' 하는 다양성을 보장합니다
    const first = opts().slice();
    for (let i = first.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = first[i]; first[i] = first[j]; first[j] = x; }
    first.slice(0, 3).forEach(([t]) => { if (costOf(t) <= budget) add(t); });
    while (true) {
      const o = opts();
      if (!o.length) break;
      const tot = o.reduce((a, x) => a + x[1], 0);
      let r = rnd() * tot, t = o[o.length - 1][0];
      for (const x of o) { r -= x[1]; if (r <= 0) { t = x[0]; break; } }
      add(t);
    }
    const span = 26 + day * 1.8;   // 접수 간격을 넉넉하게 벌려 겹침을 줄입니다
    const sp = list.map(type => ({ t: 1.5 + rnd() * span, type, row: ri(0, 2) }));
    if (P) { if (P.isFinal) sp.push({ t: 3, type: P.st.boss, row: 1 }); else if (P.isMini) sp.push({ t: 3, type: P.st.mini.type, row: 1, hp: P.st.mini.hp }); }
    else if (isBoss) sp.push({ t: 3, type: BOSS_ORDER[(day / 3 - 1) % 4], row: 1 });
    sp.sort((a, b) => a.t - b.t);
    return sp;
  }
  function waveSummary(wave) {
    const c = {}; wave.forEach(s => { c[s.type] = (c[s.type] || 0) + 1; const sp = ENEMIES[s.type].split; if (sp) c[sp] = (c[sp] || 0) + 2; });   // 분열 민원(누수 좀비 → 물귀신 꼬맹이 2)도 예보 총합에 포함
    return Object.keys(c).map(t => ({ type: t, n: c[t] }));
  }

  /* ---------- 전투 시뮬레이션 ---------- */
  // 합성으로 물려받은 능력까지 포함해 이 스킬을 가졌는지
  const hasSk = (u, k) => u.key === k || (u.inherit && u.inherit.includes(k)) || (u.has && u.has.includes(k));
  /* ---------- ★1~★5 진화 ---------- */
  // 같은 직원 둘을 합치면 100% 확정으로 한 단계 진화합니다 (★1+★1→★2 … ★4+★4→★5)
  const STAR_MAX = 5, EVO_DMG = 0.5;   // 진화 전용 스킬의 위력 보정 (밸런스 조절용)
  const STAR_MUL = [0, 1, 1.7, 2.9, 3.4, 4.2];            // 체력·공격 배율
  const STAR_ITV = [1, 1, 1, 1, 0.92, 0.84];              // 공격 간격 (작을수록 빠름)
  const STAR_RNG = [1, 1, 1, 1, 1.08, 1.16];              // 사거리
  const STAR_CD = [1, 1, 1, 1, 0.92, 0.82];               // 스킬 쿨타임
  const STAR_SK = [0, 1, 1.7, 2.9, 3.4, 4.2];             // 스킬 계수 (치유량 등)
  const starMul = (s) => STAR_MUL[Math.max(1, Math.min(STAR_MAX, s || 1))];
  const EVO_NAMES = {
    guard: ['근육 경비원', '헐크 경비원'], cleaner: ['청소 대장', '청소 여신'], fix: ['강철 기사', '메카 기사'], rookie: ['열혈 인턴', '초사이언 인턴'],
    accountant: ['황금 경리', '금화 재벌 경리'], counselor: ['자비 상담원', '천수보살 상담원'], safety: ['철벽 안전관리자', '성채 안전관리자'], elec: ['스파크 기사', '뇌제 전기기사'],
    manager: ['결재 소장', '도장 대마왕 소장'], gardener: ['숲지기 조경사', '세계수 조경사'], plumber: ['배관 마스터', '해일 배관신'], patrol: ['빛검 순찰대원', '광검 순찰대장'],
    welder: ['불꽃 용접공', '화염 용접왕'], it: ['해커 팀장', '코드의 신 팀장'], purifier: ['수정 정수기사', '수정 현자 정수기사'], broadcaster: ['음파 아나운서', '대음향 방송왕'],
  };
  const EVO_SKILL = {
    guard: ['철벽 방어', '대지 강타'], cleaner: ['대청소 폭풍', '황금 정화'], fix: ['강철 스패너', '메카 스패너 투척'], rookie: ['열혈 연타', '초사이언 쇄도'],
    accountant: ['금화 투척', '황금 비'], counselor: ['자비의 손', '진수천수'], safety: ['철벽 방패', '성채 방벽'], elec: ['연쇄 전격', '뇌제 강림'],
    manager: ['결재 도장', '대결재 도장'], gardener: ['가시 덩굴', '세계수 강림'], plumber: ['고압 수류', '해일 폭발'], patrol: ['빛검 베기', '광검 난무'],
    welder: ['용광로 불꽃', '화염 폭풍'], it: ['코드 인젝션', '시스템 다운'], purifier: ['수정 정화', '수정 대정화'], broadcaster: ['음파 충격', '대음향 방송'],
  };
  const starName = (key, star) => star >= 4 && EVO_NAMES[key] ? EVO_NAMES[key][Math.min(star, 5) - 4] : UNITS[key].name;
  // ★4·★5 전용 추가 스킬 효과 (기존 스킬 발동 직후 함께 터집니다)
  // tg: near(가장 가까운 민원 주변)/all/self/line/rand · dmg: 공격력 배수 · gap: 연타 간격(초)
  const EVO_FX = {
    guard: {
      4: { tg: 'self', r: 110, dmg: 1.2, stun: 0.8, shield: 0.15, v: [{ k: 'quake', at: 'u', r: 110, col: '#ffe27a' }] },
      5: { tg: 'all', r: 0, dmg: 3.0, stun: 2.2, knock: 40, v: [{ k: 'quake', at: 'u', r: 260, col: '#8fe86a', big: 1 }, { k: 'burst', at: 'u', r: 150, col: '#8fe86a', n: 26 }] },
    },
    cleaner: {
      4: { tg: 'self', r: 150, dmg: 1.6, slow: [0.5, 3], v: [{ k: 'splash', at: 'u', r: 150, col: '#bfe9ff' }] },
      5: { tg: 'all', r: 0, dmg: 2.4, slow: [0.4, 3], heal: 0.22, v: [{ k: 'splash', at: 'u', r: 260, col: '#ffd86b', big: 1 }, { k: 'burst', at: 'u', r: 160, col: '#ffe9a0', n: 24 }] },
    },
    fix: {
      4: { tg: 'line', w: 46, dmg: 2.4, heal: 0.10, v: [{ k: 'fly', at: 'line', sym: '🔧', size: 34, col: '#ffd1a0' }] },
      5: { tg: 'line', w: 62, dmg: 5.5, heal: 0.18, knock: 30, v: [{ k: 'fly', at: 'line', sym: '🔧', size: 64, col: '#ff9a4d', big: 1 }] },
    },
    rookie: {
      4: { tg: 'rand', n: 5, dmg: 1.2, gap: 0.08, v: [{ k: 'bolt', at: 'e', col: '#fff3a0' }] },
      5: { tg: 'rand', n: 12, dmg: 1.6, gap: 0.06, v: [{ k: 'bolt', at: 'e', col: '#ffd23f' }, { k: 'burst', at: 'e', r: 40, col: '#ffd23f', n: 8 }] },
    },
    accountant: {
      4: { tg: 'rand', n: 4, dmg: 1.4, gap: 0.1, buff: 4, v: [{ k: 'rain', at: 'e', sym: '🪙', col: '#ffd23f' }] },
      5: { tg: 'all', r: 0, dmg: 2.6, buff: 7, v: [{ k: 'rain', at: 'all', sym: '🪙', col: '#ffd23f', n: 36 }, { k: 'burst', at: 'e', r: 36, col: '#ffe08a', n: 8 }] },
    },
    counselor: {
      4: { tg: 'near', r: 150, dmg: 1.8, stun: 1.0, v: [{ k: 'palms', at: 'c', r: 120, n: 5 }] },
      5: { tg: 'all', r: 0, dmg: 4.0, stun: 2.4, knock: 36, heal: 0.12, v: [{ k: 'palms', at: 'all', r: 0, n: 22, big: 1 }, { k: 'burst', at: 'e', r: 40, col: '#ffd23f', n: 10 }] },
    },
    safety: {
      4: { tg: 'self', r: 130, dmg: 0.8, shield: 0.25, v: [{ k: 'quake', at: 'u', r: 130, col: '#cfeeff' }] },
      5: { tg: 'all', r: 0, dmg: 1.6, shield: 0.45, stun: 1.4, v: [{ k: 'quake', at: 'u', r: 240, col: '#9fd8ff', big: 1 }, { k: 'rain', at: 'allies', sym: '🛡️', col: '#9fd8ff', n: 8 }] },
    },
    elec: {
      4: { tg: 'rand', n: 5, dmg: 1.4, gap: 0.09, stun: 0.6, v: [{ k: 'bolt', at: 'e', col: '#9be7ff' }, { k: 'column', at: 'e', col: '#9be7ff' }] },
      5: { tg: 'all', r: 0, dmg: 3.4, stun: 1.8, v: [{ k: 'column', at: 'e', col: '#fff3a0', big: 1 }, { k: 'burst', at: 'e', r: 46, col: '#9be7ff', n: 10 }] },
    },
    manager: {
      4: { tg: 'all', r: 0, dmg: 1.4, stun: 0.8, v: [{ k: 'rain', at: 'all', sym: '🔴', col: '#ff6b6b', n: 14 }] },
      5: { tg: 'all', r: 0, dmg: 3.2, stun: 1.6, mark: 6, v: [{ k: 'rain', at: 'all', sym: '🔴', col: '#ff6b6b', n: 30, big: 1 }, { k: 'quake', at: 'u', r: 220, col: '#ff6b6b' }] },
    },
    gardener: {
      4: { tg: 'near', r: 140, dmg: 1.8, stun: 1.6, v: [{ k: 'rain', at: 'c', sym: '🌿', col: '#7fd35a', n: 10 }, { k: 'quake', at: 'c', r: 120, col: '#7fd35a' }] },
      5: { tg: 'all', r: 0, dmg: 3.0, stun: 2.4, heal: 0.10, v: [{ k: 'rain', at: 'all', sym: '🍃', col: '#7fd35a', n: 34, big: 1 }, { k: 'quake', at: 'u', r: 240, col: '#7fd35a' }] },
    },
    plumber: {
      4: { tg: 'line', w: 52, dmg: 2.4, slow: [0.5, 3], knock: 24, v: [{ k: 'fly', at: 'line', sym: '💧', size: 36, col: '#9fdcff' }, { k: 'splash', at: 'c', r: 90, col: '#9fdcff' }] },
      5: { tg: 'all', r: 0, dmg: 3.4, slow: [0.35, 3.5], knock: 60, v: [{ k: 'splash', at: 'all', r: 120, col: '#5ec8ff', big: 1 }, { k: 'fly', at: 'line', sym: '🌊', size: 70, col: '#5ec8ff' }] },
    },
    patrol: {
      4: { tg: 'near', r: 150, dmg: 2.2, mark: 5, v: [{ k: 'lsword', at: 'c', r: 110, col: '#fff3a0' }] },
      5: { tg: 'rand', n: 9, dmg: 1.9, gap: 0.07, mark: 6, v: [{ k: 'lsword', at: 'e', r: 90, col: '#fff3a0' }, { k: 'burst', at: 'e', r: 36, col: '#fff3a0', n: 8 }] },
    },
    welder: {
      4: { tg: 'self', r: 150, dmg: 2.0, burn: 0.5, v: [{ k: 'burst', at: 'u', r: 150, col: '#ff9a3d', n: 24 }] },
      5: { tg: 'all', r: 0, dmg: 3.4, burn: 0.8, v: [{ k: 'burst', at: 'all', r: 70, col: '#ff6b2d', n: 14, big: 1 }, { k: 'quake', at: 'u', r: 200, col: '#ff9a3d' }] },
    },
    it: {
      4: { tg: 'rand', n: 4, dmg: 1.6, gap: 0.1, stun: 1.2, v: [{ k: 'rain', at: 'e', sym: '0️⃣', col: '#7af0a8' }, { k: 'bolt', at: 'e', col: '#7af0a8' }] },
      5: { tg: 'all', r: 0, dmg: 3.0, stun: 2.6, v: [{ k: 'rain', at: 'all', sym: '1️⃣', col: '#7af0a8', n: 40, big: 1 }, { k: 'quake', at: 'u', r: 220, col: '#7af0a8' }] },
    },
    purifier: {
      4: { tg: 'near', r: 130, dmg: 1.6, heal: 0.10, v: [{ k: 'burst', at: 'c', r: 110, col: '#bfeaff', n: 18 }, { k: 'rain', at: 'allies', sym: '💎', col: '#bfeaff', n: 6 }] },
      5: { tg: 'all', r: 0, dmg: 2.6, heal: 0.30, shield: 0.2, v: [{ k: 'rain', at: 'all', sym: '💎', col: '#bfeaff', n: 30, big: 1 }, { k: 'splash', at: 'u', r: 240, col: '#8fe0ff' }] },
    },
    broadcaster: {
      4: { tg: 'all', r: 0, dmg: 1.0, slow: [0.5, 3], v: [{ k: 'quake', at: 'u', r: 200, col: '#e0b3ff' }] },
      5: { tg: 'all', r: 0, dmg: 2.4, slow: [0.35, 4], stun: 1.2, knock: 40, v: [{ k: 'quake', at: 'u', r: 320, col: '#e0b3ff', big: 1 }, { k: 'quake', at: 'u', r: 220, col: '#fff' }] },
    },
  };
  // 예약 실행 (연타·시간차 이펙트용)
  function sched(B, delay, fn) { (B.sched = B.sched || []).push({ at: B.t + delay, fn }); }
  function evoCast(B, u, tier) {
    snd(B, tier >= 5 ? 'skill5' : 'skill');
    const f = EVO_FX[u.key] && EVO_FX[u.key][tier]; if (!f) return;
    const E = alive(B.enemies).filter(e => e.x <= SEE_X), A = alive(B.units);
    const name = EVO_SKILL[u.key][tier - 4], col = elCol(u.key);
    B.evoCasts = B.evoCasts || {}; B.evoCasts[u.key + ':' + tier] = (B.evoCasts[u.key + ':' + tier] || 0) + 1;   // 검증용 발동 횟수
    B.cutins = B.cutins || []; B.cutins.push({ u, text: name, col, t: 0, dur: 1.1, tier });
    u.jump = 0.4;
    vfx(B, { k: 'ring', x: u.x, y: u.y + 30, r0: 14, r1: tier === 5 ? 150 : 100, col: tier === 5 ? '#ffd23f' : col, dur: .65, fill: true });
    let hit = [];
    if (f.tg === 'all') hit = E.slice();
    else if (f.tg === 'self') hit = E.filter(e => Math.hypot(e.x - u.x, e.y - u.y) <= f.r);
    else if (f.tg === 'near') { const c = E.slice().sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0]; if (c) hit = E.filter(e => Math.hypot(e.x - c.x, e.y - c.y) <= f.r); }
    else if (f.tg === 'line') hit = E.filter(e => e.x >= u.x - 10 && Math.abs(e.y - u.y) <= (f.w || 50));
    else if (f.tg === 'rand') { for (let i = 0; i < f.n && E.length; i++) hit.push(E[Math.floor(rnd() * E.length)]); }
    const apply = (e) => {
      if (e.dead) return;
      if (f.dmg) hitEnemy(B, e, u.atk * f.dmg * EVO_DMG, u, true);
      if (e.dead) return;
      if (f.stun) e.stunT = Math.max(e.stunT, f.stun * 0.6);
      if (f.slow) { e.slow = Math.min(e.slow, f.slow[0]); e.slowT = Math.max(e.slowT, f.slow[1]); }
      if (f.knock) { e.x = Math.min(SEE_X, e.x + f.knock); e.nudge = 8; e.nudgeT = 0.2; e.nudgeDir = 1; }
      if (f.burn) { e.burnT = 4; e.burnD = Math.max(e.burnD || 0, u.atk * f.burn); }
      if (f.mark) e.markT = Math.max(e.markT, f.mark);
    };
    // 시각 효과
    const cen = hit.length ? { x: hit.reduce((a, e) => a + e.x, 0) / hit.length, y: hit.reduce((a, e) => a + e.y, 0) / hit.length } : { x: u.x + 120, y: u.y };
    (f.v || []).forEach(v => {
      if (v.at === 'u') vfx(B, Object.assign({ dur: .8, x: u.x, y: u.y + 10 }, v));
      else if (v.at === 'c') vfx(B, Object.assign({ dur: .8, x: cen.x, y: cen.y }, v));
      else if (v.at === 'all') vfx(B, Object.assign({ dur: 1.0, x: cen.x, y: cen.y, w: 420 }, v));
      else if (v.at === 'allies') A.slice(0, 6).forEach(a => vfx(B, Object.assign({ dur: .9, x: a.x, y: a.y }, v)));
      else if (v.at === 'line') vfx(B, Object.assign({ dur: .7, x1: u.x, y1: u.y - 10, x2: Math.min(SEE_X + 20, u.x + 520), y2: u.y - 10 }, v));
    });
    hit.forEach((e, i) => {
      const run = () => {
        if (e.dead) return;
        (f.v || []).forEach(v => { if (v.at !== 'e') return; if (v.k === 'bolt') bolt(B, u.x, u.y - 14, e.x, e.y - 8, v.col); else vfx(B, Object.assign({ dur: .5, x: e.x, y: e.y }, v)); });
        apply(e);
      };
      if (f.gap) sched(B, i * f.gap, run); else run();
    });
    if (f.heal) A.forEach(a => { const h = a.maxHp * f.heal; a.hp = Math.min(a.maxHp, a.hp + h); addFx(B, a.x, a.y - 45, '+' + Math.round(h), '#9dffb0'); vfx(B, { k: 'heal', x: a.x, y: a.y, dur: .9 }); });
    if (f.shield) A.forEach(a => { a.shield = Math.max(a.shield, a.maxHp * f.shield); a.shieldT = Math.max(a.shieldT, 6); });
    if (f.buff) A.forEach(a => { a.buffT = Math.max(a.buffT, f.buff); });
    B.shake = Math.max(B.shake, tier === 5 ? 0.9 : 0.45);
    if (tier === 5) B.banners.push({ text: '🌟 ' + name + '!', sub: starName(u.key, u.star), t: 0, dur: 1.4 });
  }

  function createBattle(G, opts) {
    opts = opts || {};
    const mods = calcMods(G);
    const B = {
      t: 0, day: opts.day || effDay(G), env: opts.env !== undefined ? opts.env : (G.camp ? campPos(G).env : null), over: null, rep: opts.mode ? 99999 : G.rep, goldLost: 0, mode: opts.mode || null, timeLimit: opts.timeLimit || 0,
      units: [], enemies: [], queue: (opts.wave || G.wave).map(s => Object.assign({}, s)),
      bubbles: [], banners: [], actCd: [4, 4], bcT: 0, shake: 0, dmg: 0, evoCasts: {},
      fx: [], beams: [], puffs: [], proj: [], vfx: [], ghosts: [], lost: 0, nextE: 1, kills: 0, leaked: 0, mods,
      mods, hpOverride: opts.hpOverride || null,
      regenT: 5, log: [], quip: [], hadBoss: false,
      ease: (G.camp && !opts.mode && campPos(G).gi === 0) ? EASE1 : null,
    };
    boardUnits(G).concat(opts.allies || []).forEach(ru => {
      const d = UNITS[ru.key], gm = GRADES[ru.grade || 0].m, m = starMul(ru.star) * gm;
      const im = itemMods(ru);
      const hp = d.hp * m * (1 + mods.hp + im.hp);
      const u = {
        id: ru.id, key: ru.key, star: ru.star, grade: ru.grade || 0,
        x: ru.pos.x, y: ru.pos.y, hx: ru.pos.x, hy: ru.pos.y, mv: MOVE[ru.key], face: 1, moving: false,
        hp, maxHp: hp,
        atk: d.atk * m * (1 + mods.atk + im.atk + (hasSk(ru, 'manager') ? 0 : mods.aura)),
        itv: d.itv * STAR_ITV[ru.star || 1], range: d.range * (1 + mods.range + im.range) * STAR_RNG[ru.star || 1],
        spdMul: 1 + mods.spd + im.as, t: rnd() * 0.4, res: im.res, slowHit: im.slow > 0,
        skills: (function () {
          const list = [ru.key].concat(ru.inherit || []).filter(k => UNITS[k].cd).map(k => ({ k, cdMax: Math.max(1.5, UNITS[k].cd * Math.max(0.35, 1 - mods.cd - im.cd) * STAR_CD[ru.star || 1]), cd: 0 }));
          // 기본 스킬이 없는 직원(신입 인턴, cd: 0)도 ★4 이상이면 진화 전용 스킬을 쓰도록 쿨타임 슬롯을 넣어 줍니다
          if (!UNITS[ru.key].cd && (ru.star || 1) >= 4 && EVO_FX[ru.key] && EVO_FX[ru.key][Math.min(STAR_MAX, ru.star)]) {
            list.push({ k: ru.key, evo: true, cdMax: Math.max(1.5, 8 * Math.max(0.35, 1 - mods.cd - (im.cd || 0)) * STAR_CD[ru.star || 1]), cd: 0 });
          }
          return list;
        })(),
        has: [ru.key].concat(ru.inherit || []),
        crit: 0.10, ally: !!ru.ally, dmg: 0, coffeeT: 0,
        shield: 0, shieldT: 0, buffT: 0, kills: 0, flash: 0, anim: 0, dead: false, bob: rnd() * 6,
      };
      if (G.camp && !ru.ally && !opts.mode) awakeUnit(B, u, awakenTier(G));
      u.skills.forEach(sk => { sk.cd = sk.cdMax * 0.5; });
      if (mods.startShield) { u.shield = u.maxHp * mods.startShield; u.shieldT = 8; }
      B.units.push(u);
    });
    if (B.awAura) B.units.forEach(u => { u.atk *= 1 + B.awAura; });
    if (B.teamShield) B.units.forEach(u => { u.shield += u.maxHp * B.teamShield; u.shieldT = Math.max(u.shieldT, 10); });
    if (G.camp && !opts.mode) { const P = campPos(G); if (awakenTier(G) > 0 && P.local === 1) B.banners.push({ text: '✨ 직원 각성 ' + awakenTier(G) + '차 적용', sub: '단지가 커진 만큼 직원도 강해졌어요', t: 0, dur: 2.2 }); if (P.env) B.banners.push({ text: P.env.emoji + ' ' + P.env.name, sub: P.env.text || '', t: 0.8, dur: 2.2 }); }
    if (mods.stunStart) B.stunAll = mods.stunStart;
    // 특별 조합이 켜져 있으면 전투 시작 때 크게 알려줍니다
    comboInfo(G).filter(c => c.on).forEach((c, i) => B.banners.push({ text: '★ ' + c.name + ' 발동!', sub: c.text, t: -i * 1.2, dur: 2.2 }));
    return B;
  }

  function spawnEnemy(B, type, row, x, noQueue, hpMul) {
    const d = ENEMIES[type], sc = enemyScale(B.day), ev = B.env || {};
    const hp = ((B.hpOverride && B.hpOverride[type]) || d.hp * sc.hp * (d.boss ? 1 : EN_HP_MUL)) * (hpMul || 1) * (B.ease ? B.ease.hp * (d.boss ? B.ease.boss : 1) : 1);
    const e = {
      id: B.nextE++, type, row, x: x == null ? W + 30 : x, y: Math.max(ZONE.y0, Math.min(ZONE.y1, LANES[row] + ri(-45, 45))),
      hp, maxHp: hp, spd: d.spd * (0.92 + rnd() * 0.16) * (ev.spd || 1), atk: d.atk * sc.atk * (ev.atk || 1) * (d.boss ? 1 : EN_ATK_MUL) * (B.ease ? B.ease.atk * (d.boss ? B.ease.bossAtk : 1) : 1), itv: d.itv,
      t: rnd() * d.itv, reach: d.reach, range: d.range || 0, slow: 1, slowT: 0, stunT: B.stunAll || 0,
      weakT: 0, markT: 0, burnT: 0, burnD: 0, summonT: d.summonT || 0, flash: 0, anim: 0, dead: false, bob: rnd() * 6,
    };
    B.enemies.push(e);
    if (B.stageType && type === B.stageType) B.bossSeen = true;
    if (d.boss) { B.hadBoss = true; snd(B, 'boss'); if (type !== 'raid' && !(B.bossBanner && B.t - B.bossBanner.at < 1.5)) B.bossBanner = { at: B.t, id: e.id, type, name: d.name, emoji: d.emoji }; }   // 보스전이었는지 (격파 연출을 충분히 보여준 뒤 결과 창을 띄우는 데 사용)
    if (d.boss || (rnd() < 0.25 && QUIPS[type])) B.quip.push({ type, text: pick(QUIPS[type]) });
    return e;
  }

  // 전투가 끝난 뒤에도 퇴장 연출(갱생해 걸어 나가는 민원 · 이펙트)이 계속 흐르도록 이펙트만 진행시킵니다
  function stepFx(B, dt) {
    if (!B) return;
    B.fx.forEach(f => { f.t += dt; f.y -= 18 * dt; }); B.fx = B.fx.filter(f => f.t < 0.9);
    B.beams.forEach(b => b.t += dt); B.beams = B.beams.filter(b => b.t < 0.12);
    B.vfx.forEach(v => v.t += dt); B.vfx = B.vfx.filter(v => v.t < v.dur);
    B.bubbles.forEach(b => b.t += dt); B.bubbles = B.bubbles.filter(b => b.t < b.dur);
    if (B.cutins) { B.cutins.forEach(c => c.t += dt); B.cutins = B.cutins.filter(c => c.t < c.dur); }
    B.ghosts.forEach(g => { g.t += dt; if (g.exit) g.x += g.vx * dt * (g.t < 0.5 ? g.t / 0.5 : 1); });
    B.ghosts = B.ghosts.filter(g => g.exit ? (g.x > -80 && g.t < 12) : g.t < 0.45);
  }

  function addFx(B, x, y, text, col) { B.fx.push({ x, y, text, col: col || '#fff', t: 0 }); }
  function beam(B, x1, y1, x2, y2, col) { B.beams.push({ x1, y1, x2, y2, col: col || '#ffe08a', t: 0 }); }

  // ---------- 연출용 이펙트 (화면에 그릴 데이터만 만듭니다) ----------
  const HITCOL = { guard: '#ffe27a', cleaner: '#bfe9ff', fix: '#ffd1a0', rookie: '#ffffff', accountant: '#ffe08a', counselor: '#ffb3e6', safety: '#cfeeff', elec: '#7ad7ff', manager: '#ff9aa2', gardener: '#b6f29a', plumber: '#9fdcff', patrol: '#fff3a0', welder: '#ffb066', it: '#9bffd0', purifier: '#bfeaff', broadcaster: '#e0b3ff' };
  // 기본 공격 방식: melee(근접 휘두르기) / bolt(번개) / proj(날아가는 물건, spd=초속 px)
  // 근접형은 fx(휘두르는 궤적)로, 원거리·스킬형은 proj(날아가는 물건)로 직업 개성을 냅니다
  const ATK = {
    guard: { melee: 1, fx: 'shield' }, cleaner: { melee: 1, fx: 'mop' }, safety: { melee: 1, fx: 'shield' },
    patrol: { melee: 1, fx: 'baton' },
    fix: { proj: 'wrench', spd: 640 }, rookie: { proj: 'paper', spd: 780 }, accountant: { proj: 'coin', spd: 660 },
    counselor: { proj: 'heart', spd: 540 }, elec: { bolt: 1 }, manager: { proj: 'doc', spd: 620 },
    gardener: { proj: 'leaf', spd: 720 }, plumber: { proj: 'water', spd: 840 },
    welder: { proj: 'spark', spd: 560 },
    it: { proj: 'data', spd: 720 }, purifier: { proj: 'drop', spd: 760 }, broadcaster: { proj: 'sound', spd: 520 },
  };
  const vfx = (B, o) => { o.t = 0; B.vfx.push(o); if (B.vfx.length > 70) B.vfx.shift(); };   // 모바일 성능을 위해 동시 이펙트 수 제한
  const ELCOL = { '불': '#ff8a3d', '물': '#5ec8ff', '전기': '#ffe45e', '땅': '#c49a5a' };   // 속성 컬러
  const elCol = (key) => { const t = UNITS[key].tags.find(x => ELCOL[x]); return t ? ELCOL[t] : '#ffe27a'; };
  const SK_SHAKE = { manager: .5, plumber: .35, welder: .3, gardener: .3, safety: .25, it: .3, elec: .3, broadcaster: .3, patrol: .15 };
  function bolt(B, x1, y1, x2, y2, col) {
    const pts = [[x1, y1]], n = 6, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    for (let i = 1; i < n; i++) pts.push([x1 + dx * i / n + (-dy / len) * (rnd() - .5) * 26, y1 + dy * i / n + (dx / len) * (rnd() - .5) * 26]);
    pts.push([x2, y2]); vfx(B, { k: 'bolt', pts, col: col || '#7ad7ff', dur: .22 });
  }
  function shoot(B, src, tgt, kind, dmg, spd, side) {
    const dist = Math.hypot(tgt.x - src.x, tgt.y - src.y);
    B.proj.push({ k: kind, x1: src.x, y1: src.y - 12, x2: tgt.x, y2: tgt.y - 8, t: 0, dur: Math.max(0.12, dist / spd), src, tgt, dmg, side, spin: rnd() * 6, star: (src && src.star) || 1 });
  }

  function bubble(B, u, text, col) {
    if (!B.bubbles) return;
    B.bubbles = B.bubbles.filter(b => b.u !== u);
    B.bubbles.push({ u, text, col: col || '#fff', t: 0, dur: 1.5 });
    while (B.bubbles.length > 2) B.bubbles.shift();   // 동시에 최대 2개
  }
  const SAYS = {
    guard: ['제 뒤에 계세요!', '문단속은 제가!'], cleaner: ['싹 쓸어버립니다!', '바닥 미끄러워요~'], fix: ['금방 고쳐드릴게요!', '응급처치 들어갑니다'],
    accountant: ['예산 승인!', '영수증 첨부해주세요'], counselor: ['충분히 이해합니다…', '심호흡 한번 하세요~'], safety: ['소화기 발사!', '불조심!'],
    elec: ['고압 주의!!', '찌릿하게 가죠!'], manager: ['결재 올리세요!', '내가 소장이야!'], gardener: ['뿌리부터 뽑는다!', '잔디 밟지 마세요'],
    plumber: ['배관 뚫립니다!', '물 나갑니다~'], patrol: ['거기 서세요!', '수상한 놈 발견!'], welder: ['불꽃 튄다!', '용접 들어갑니다!'],
    it: ['서버 재부팅!', '비밀번호 맞아요?'], purifier: ['시원하게 한 잔!', '정수 완료~'], broadcaster: ['안내 말씀 드립니다~', '주민 여러분~'], rookie: ['열심히 하겠습니다!', '넵! 바로 처리!'],
  };
  function say(B, u, sk) { const a = SAYS[sk] || SAYS[u.key]; if (a) bubble(B, u, a[Math.floor(rnd() * a.length)]); }


  // ---------- 효과음 이벤트 (core 는 소리를 내지 않고, 화면 쪽이 읽어 갑니다) ----------
  const snd = (B, k) => { const a = B.snd || (B.snd = []); if (a.length < 40) a.push(k); };
  const HITSND = { elec: 'zap', plumber: 'splash', cleaner: 'splash', purifier: 'splash', welder: 'fire', gardener: 'leaf' };

  // ---------- 민원인 고유 스킬 ----------
  const ESK = { noise: 6, parking: 7, leak: 6, call: 7, smoker: 6 };   // 쿨타임 기반 스킬 (초)
  function knockUnit(B, u, e, v, t) { u.knockT = t; u.knockD = t; u.knockV = (u.x >= e.x ? 1 : -1) * v; }
  function enemySkill(B, e, dt, U) {
    const ty = e.type;
    if (e.guardT > 0) e.guardT -= dt;
    if (e.buffT > 0) e.buffT -= dt;
    if (e.rushT > 0) e.rushT -= dt;
    if (e.dashT > 0) e.dashT -= dt;
    if (e.dodgeCd > 0) e.dodgeCd -= dt;
    if (e.slideY != null) { const dy = e.slideY - e.y, st = 240 * dt; if (Math.abs(dy) <= st) { e.y = e.slideY; e.slideY = null; } else e.y += Math.sign(dy) * st; }
    const vis = e.x <= SEE_X;
    if (ty === 'rider' && e.dashT == null && e.x <= W - 10) {   // 등장 직후 급발진
      e.dashT = 2.5; bubble(B, e, '급발진!!', '#ffd36b'); snd(B, 'rev');
      vfx(B, { k: 'burst', x: e.x, y: e.y + 6, r: 50, col: '#ffd36b', n: 12, dur: .5 });
    }
    if (ty === 'parcel' && !e.rushed && vis && e.hp <= e.maxHp * 0.5) {   // 반 이하로 깎이면 재촉 질주
      e.rushed = true; e.rushT = 3; bubble(B, e, '내 택배 내놔요!', '#ffd36b');
      vfx(B, { k: 'ring', x: e.x, y: e.y + 10, r0: 8, r1: 54, col: '#ffd36b', dur: .4 });
    }
    const cd = ESK[ty]; if (!cd || !vis) return;
    if (e.skT == null) e.skT = 2 + rnd() * 3;
    e.skT -= dt; if (e.skT > 0) return;
    const near = (r) => U.filter(u => !u.dead && Math.hypot(u.x - e.x, u.y - e.y) <= r);
    let ok = false;
    if (ty === 'noise') {   // 쿵쾅 파동
      const t = near(105); if (t.length) {
        ok = true; bubble(B, e, '쿵쾅쿵쾅!', '#ffb36b'); snd(B, 'thump');
        t.forEach(u => { hurtUnit(B, u, e.atk * 0.6, null); knockUnit(B, u, e, 210, 0.6); });
        vfx(B, { k: 'quake', x: e.x, y: e.y, r: 105, col: '#ffb36b' }); B.shake = Math.max(B.shake, 0.2);
      }
    } else if (ty === 'parking') {   // 차 빼!
      const t = near(150).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
      if (t) {
        ok = true; bubble(B, e, '차 빼!!', '#ff9a7a'); snd(B, 'thump');
        hurtUnit(B, t, e.atk * 0.5, null); knockUnit(B, t, e, 520, 0.5); e.guardT = 2.5;
        vfx(B, { k: 'quake', x: t.x, y: t.y, r: 70, col: '#ff9a7a' }); vfx(B, { k: 'ring', x: e.x, y: e.y + 10, r0: 10, r1: 48, col: '#cfd6e0', dur: .5 });
        B.shake = Math.max(B.shake, 0.25);
      }
    } else if (ty === 'leak') {   // 물바닥
      const t = near(125); if (t.length) {
        ok = true; bubble(B, e, '미끄러워~ 물바닥!', '#8fd8ff'); snd(B, 'splash');
        t.forEach(u => { u.puddleT = 3; });
        vfx(B, { k: 'splash', x: e.x, y: e.y, r: 125, col: '#7fd0ff' });
      }
    } else if (ty === 'call') {   // 민원 폭주
      const t = alive(B.enemies).filter(o => o !== e && !o.dead && o.x <= SEE_X + 40 && Math.hypot(o.x - e.x, o.y - e.y) <= 170);
      if (t.length) {
        ok = true; bubble(B, e, '다들 같이 항의해요!', '#ff8ac0'); snd(B, 'ring');
        t.concat([e]).forEach(o => { o.buffT = 4; vfx(B, { k: 'ring', x: o.x, y: o.y + 10, r0: 6, r1: 34, col: '#ff8ac0', dur: .45 }); });
      }
    } else if (ty === 'smoker') {   // 연기 뿜기
      const t = U.filter(u => !u.dead).sort((a, b) => b.range - a.range)[0];
      if (t) {
        ok = true; bubble(B, e, '후우~ 연기 뿜기', '#cfcfcf'); snd(B, 'puff');
        t.smokeT = 2.5; addFx(B, t.x, t.y - 50, '연기 자욱…', '#cfcfcf');
        vfx(B, { k: 'rain', x: t.x, y: t.y - 30, sym: '💨', col: '#bdbdbd', n: 6, dur: 1.0 });
        vfx(B, { k: 'burst', x: e.x, y: e.y - 10, r: 40, col: '#cfcfcf', n: 10, dur: .5 });
      }
    }
    e.skT = ok ? cd : 0.6;
  }

  function hitEnemy(B, e, dmg, src, noProc) {
    if (e.dead || e.x > SEE_X) return;   // 화면 밖 민원은 투사체·화상·스킬 모두 맞지 않습니다
    if (src && ENEMIES[e.type].dodge && !(e.dodgeCd > 0) && rnd() < 0.2) {   // 진상 취객: 비틀 회피 (피해 무효 + 옆 레인으로)
      e.dodgeCd = 0.6; e.slideY = Math.max(ZONE.y0, Math.min(ZONE.y1, e.y + (rnd() < 0.5 ? -1 : 1) * 46));
      if (Math.abs(e.slideY - e.y) < 12) e.slideY = Math.max(ZONE.y0, Math.min(ZONE.y1, e.y + 46 * (e.y > (ZONE.y0 + ZONE.y1) / 2 ? -1 : 1)));
      addFx(B, e.x, e.y - 34, '비틀~ 회피!', '#ffe08a'); bubble(B, e, '딸꾹! 안 아프다~', '#ffe08a'); snd(B, 'dodge');
      vfx(B, { k: 'burst', x: e.x, y: e.y, r: 34, col: '#ffe08a', n: 8, dur: .4 }); return;
    }
    if (e.markT > 0) dmg *= 1.3;
    if (e.guardT > 0) dmg *= 0.5;   // 주차 분쟁 아저씨: 방어 태세
    if (src && src.maxHp) snd(B, HITSND[src.key] || (ATK[src.key] && ATK[src.key].melee ? 'thud' : 'tick'));
    let crit = false;
    if (!noProc && src && src.maxHp && src.crit && rnd() < src.crit) { dmg *= 1.8; crit = true; }
    const before = e.hp; B.dmg += Math.min(before, dmg); if (src && src.maxHp) src.dmg = (src.dmg || 0) + Math.min(before, dmg);
    if (crit) {
      B.shake = Math.max(B.shake, 0.3);
      vfx(B, { k: 'crit', x: e.x, y: e.y - 14, dur: .45 });
      B.fx.push({ x: e.x, y: e.y - 44, text: '치명타! ' + Math.round(dmg), col: '#ffb347', size: 20, t: 0 });
      if (rnd() < 0.35) bubble(B, src, '급소 명중!', '#ffe08a');
    }
    e.hp -= dmg; e.flash = 0.1; if (ENEMIES[e.type].boss && dmg >= 18) B.shake = Math.max(B.shake, 0.14);
    // 살짝 밀리는 넉백 (그리는 위치에만 적용: 전투 판정은 그대로)
    e.nudge = Math.min(9, (e.nudge || 0) + 1.5 + Math.min(5, dmg * 0.10)); e.nudgeT = 0.16;
    e.nudgeDir = (src && src.maxHp && src.x < e.x) ? 1 : -1;
    addFx(B, e.x, e.y - 30, String(Math.round(dmg)), '#fff3b0');
    vfx(B, { k: 'hit', x: e.x, y: e.y - 8, col: (src && HITCOL[src.key]) || '#fff', dur: .28, big: dmg > 30 });
    vfx(B, { k: 'spark', x: e.x, y: e.y - 10, col: (src && HITCOL[src.key]) || '#ffe9a8', s: (e.id * 131 + Math.floor(B.t * 30) * 17) % 997, dur: .42 });
    if (!noProc && src && src.maxHp && !e.dead) {
      const mm = B.mods;
      if (mm.burn) { e.burnT = 3; e.burnD = Math.max(e.burnD || 0, src.atk * mm.burn); }
      if (mm.chain && rnd() < mm.chain) {
        const t2 = B.enemies.find(o => !o.dead && o.x <= SEE_X && o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 130);
        if (t2) { bolt(B, e.x, e.y - 8, t2.x, t2.y - 8, '#7ad7ff'); hitEnemy(B, t2, dmg * 0.6, src, true); }
      }
    }
    if (src && src.maxHp) { if (src.lifesteal) src.hp = Math.min(src.maxHp, src.hp + dmg * src.lifesteal); if (src.slowHit && !noProc && !e.dead) { e.slow = Math.min(e.slow, 0.7); e.slowT = Math.max(e.slowT, 1.5); } }
    if (e.hp <= 0) killEnemy(B, e, src);
  }
  function killEnemy(B, e, src) {
    e.dead = true; B.kills++;
    const d0 = ENEMIES[e.type];
    // 쓰러져 사라지는 대신 '굴복·갱생' 상태로 사과하고 단지 안쪽(왼쪽 출구)으로 얌전히 걸어 나갑니다 (이미 제압돼 공격·평판 감점 없음)
    const exits = B.ghosts.filter(g => g.exit).length;
    if (exits < 26) {
      const msgGhosts = B.ghosts.filter(g => g.exit && g.msg).length;
      const showMsg = d0.boss || (rnd() < 0.5 && msgGhosts < 2);
      B.ghosts.push({ exit: true, dir: -1, type: e.type, x: e.x, y: e.y, t: 0, vx: -(d0.boss ? 44 : 56 + rnd() * 20), tamed: !!d0.tame, msg: showMsg ? (SURRENDER_BOSS[e.type] || pick(SURRENDER)) : '', msgDy: Math.min(3, msgGhosts) * 30, bob: rnd() * 6 });
    }
    B.vfx.push({ k: 'spark', x: e.x, y: e.y - 10, col: '#ffe9a8', s: (e.id * 131) % 997, dur: .42, t: 0 });
    if (d0.boss) B.shake = Math.max(B.shake, 0.6);
    snd(B, 'redeem');
    if (src) { src.kills++; if (hasSk(src, 'rookie')) src.atk += 0.7 * starMul(src.star); }
    const d = d0;
    if (d.split) for (let i = 0; i < 2; i++) { const s = spawnEnemy(B, d.split, e.row, e.x + (i ? 18 : -18), true); s.y = e.y + (i ? 10 : -10); }
    if (d.tame) B.enemies.forEach(o => { if (!o.dead && o.type === d.summon && (o.fromBoss || d.summon === 'dog')) killEnemy(B, o, null); });   // 개들도 얌전해져 보호자와 함께 퇴장
  }
  function hurtUnit(B, u, dmg, from) {
    if (u.dead) return;
    dmg *= (1 - (B.mods.res || 0)) * (1 - (u.res || 0)); const raw = dmg;
    if (u.thorns && from && from.type && !from.dead && from.x <= SEE_X) { vfx(B, { k: 'ring', x: from.x, y: from.y + 6, r0: 6, r1: 40, col: '#ffe27a', dur: .25 }); hitEnemy(B, from, raw * u.thorns, u, true); }
    if (u.shield > 0) { const a = Math.min(u.shield, dmg); u.shield -= a; dmg -= a; }
    if (dmg > 0) {
      u.hp -= dmg; u.flash = 0.12; u.kick = from && from.x > u.x ? -1 : 1;
      addFx(B, u.x, u.y - 36, '-' + Math.round(dmg), '#ff9a9a');
      vfx(B, { k: 'hit', x: u.x, y: u.y - 8, col: '#ff8a8a', dur: .22 });
    }
    if (u.hp <= 0) {
      u.dead = true; u.deadT = 0; B.lost++;
      if (B.day >= 3) { B.rep -= 1; addFx(B, u.x, u.y - 40, '직원 쓰러짐! 평판 -1', '#ff8a8a'); }
      else addFx(B, u.x, u.y - 40, '직원 쓰러짐!', '#ff8a8a');
    }
  }

  const alive = (arr) => arr.filter(x => !x.dead);

  function castSkill(B, u, sk) {
    const E = alive(B.enemies), A = alive(B.units);
    const near = (cx, cy, r) => E.filter(e => e.x <= SEE_X && Math.hypot(e.x - cx, e.y - cy) <= r);   // 화면에 보이는 민원만
    const m = STAR_SK[Math.max(1, Math.min(5, u.star))];
    switch (sk) {
      case 'guard': {
        if (!E.some(e => e.x < u.x + 330)) return false;
        u.shield = u.maxHp * 0.4; u.shieldT = 5; u.cast = 0.4;
        vfx(B, { k: 'ring', x: u.x, y: u.y, r0: 20, r1: 62, col: '#8fd0ff', dur: .45, fill: true }); addFx(B, u.x, u.y - 56, '든든한 방패!', '#bfe3ff'); return true;
      }
      case 'cleaner': {
        const t = near(u.x, u.y, 100); if (!t.length) return false;
        u.cast = 0.4; t.forEach(e => { hitEnemy(B, e, u.atk * 2.2, u); e.slow = 0.6; e.slowT = 2; });
        vfx(B, { k: 'cloud', x: u.x, y: u.y + 8, r: 100, col: '#e8f8ff', dur: .6 }); addFx(B, u.x, u.y - 56, '대걸레 회오리!', '#e8f8ff'); return true;
      }
      case 'fix': {
        const hurt = A.filter(a => a.hp < a.maxHp * 0.85).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!hurt) return false;
        u.cast = 0.4; const h = 30 * m; hurt.hp = Math.min(hurt.maxHp, hurt.hp + h);
        addFx(B, hurt.x, hurt.y - 45, '+' + Math.round(h), '#9dffb0'); vfx(B, { k: 'heal', x: hurt.x, y: hurt.y, dur: .9 }); vfx(B, { k: 'ring', x: hurt.x, y: hurt.y, r0: 10, r1: 46, col: '#9dffb0', dur: .5 }); return true;
      }
      case 'elec': {
        const t = near(u.x, u.y, u.range).sort((a, b) => a.x - b.x).slice(0, 3); if (!t.length) return false;
        u.cast = 0.4; vfx(B, { k: 'ring', x: u.x, y: u.y - 10, r0: 8, r1: 40, col: '#7ad7ff', dur: .3 });
        t.forEach(e => { bolt(B, u.x, u.y - 14, e.x, e.y - 8, '#9be7ff'); vfx(B, { k: 'ring', x: e.x, y: e.y, r0: 6, r1: 34, col: '#9be7ff', dur: .3 }); hitEnemy(B, e, u.atk * 2.0, u); }); return true;
      }
      case 'safety': {
        const f = near(u.x, u.y, u.range + 120).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        u.cast = 0.4; near(f.x, f.y, 140).forEach(e => { e.slow = 0.5; e.slowT = 3; hitEnemy(B, e, u.atk * 0.6, u); });
        vfx(B, { k: 'cloud', x: f.x, y: f.y, r: 140, col: '#ffffff', dur: .9 }); addFx(B, f.x, f.y - 56, '소화기 분사!', '#fff'); return true;
      }
      case 'accountant': {
        if (!E.length) return false;
        u.cast = 0.4; A.forEach(a => { a.buffT = 5; vfx(B, { k: 'coins', x: a.x, y: a.y, dur: .9 }); }); addFx(B, u.x, u.y - 56, '예산 집행! 속도↑', '#ffe08a'); return true;
      }
      case 'manager': {
        const front = E.filter(e => e.x < 700); if (front.length < 2) return false;
        u.cast = 0.4; const d = 1.5 + 0.3 * (u.star - 1);
        E.forEach(e => { e.stunT = Math.max(e.stunT, d); vfx(B, { k: 'stamp', x: e.x, y: e.y - 20, dur: .5 }); });
        vfx(B, { k: 'ring', x: u.x, y: u.y, r0: 20, r1: 90, col: '#ff9aa2', dur: .5 }); addFx(B, u.x, u.y - 60, '소장 결재!', '#ffb3ba'); return true;
      }
      case 'gardener': {
        const f = near(u.x, u.y, u.range + 90).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        u.cast = 0.4; near(f.x, f.y, 110).forEach(e => { e.stunT = Math.max(e.stunT, 1.4); hitEnemy(B, e, u.atk * 1.2, u); });
        vfx(B, { k: 'ring', x: f.x, y: f.y, r0: 10, r1: 110, col: '#7fd35a', dur: .6, fill: true }); addFx(B, f.x, f.y - 56, '뿌리 속박!', '#c9f5a8'); return true;
      }
      case 'plumber': {
        const f = near(u.x, u.y, u.range + 100).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        u.cast = 0.4; near(f.x, f.y, 120).forEach(e => { hitEnemy(B, e, u.atk * 2.2, u); e.slow = 0.5; e.slowT = 2; });
        vfx(B, { k: 'cloud', x: f.x, y: f.y, r: 120, col: '#9fdcff', dur: .8 }); addFx(B, f.x, f.y - 56, '수압 폭발!', '#bfe9ff'); return true;
      }
      case 'patrol': {
        const f = near(u.x, u.y, u.range + 160).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        u.cast = 0.4; near(f.x, f.y, 160).forEach(e => { e.markT = 5; });
        vfx(B, { k: 'ring', x: f.x, y: f.y, r0: 12, r1: 150, col: '#fff3a0', dur: .6, fill: true }); addFx(B, f.x, f.y - 56, '손전등 표시!', '#fff3a0'); return true;
      }
      case 'welder': {
        const t = near(u.x, u.y, 110); if (!t.length) return false;
        u.cast = 0.4; t.forEach(e => { hitEnemy(B, e, u.atk * 1.8, u, true); e.burnT = 4; e.burnD = Math.max(e.burnD || 0, u.atk * 0.4); });
        vfx(B, { k: 'ring', x: u.x, y: u.y, r0: 14, r1: 110, col: '#ff9a3d', dur: .5, fill: true }); addFx(B, u.x, u.y - 56, '용접 불꽃!', '#ffc28a'); return true;
      }
      case 'it': {
        const t = near(u.x, u.y, u.range + 60).sort((a, b) => a.x - b.x).slice(0, 3); if (!t.length) return false;
        u.cast = 0.4; t.forEach(e => { bolt(B, u.x, u.y - 14, e.x, e.y - 8, '#7af0a8'); e.stunT = Math.max(e.stunT, 1.2); hitEnemy(B, e, u.atk * 1.4, u, true); });
        addFx(B, u.x, u.y - 56, '서버 과부하!', '#9bffd0'); return true;
      }
      case 'purifier': {
        if (!A.some(a => a.hp < a.maxHp * 0.9)) return false;
        u.cast = 0.4; A.forEach(a => { const h = a.maxHp * 0.25; a.hp = Math.min(a.maxHp, a.hp + h); addFx(B, a.x, a.y - 45, '+' + Math.round(h), '#9dffb0'); vfx(B, { k: 'heal', x: a.x, y: a.y, dur: .9 }); });
        vfx(B, { k: 'ring', x: u.x, y: u.y, r0: 10, r1: 60, col: '#8fe0ff', dur: .5 }); return true;
      }
      case 'broadcaster': {
        if (E.length < 2) return false;
        u.cast = 0.4; E.forEach(e => { e.slow = 0.5; e.slowT = 4; e.weakT = 4; });
        vfx(B, { k: 'ring', x: u.x, y: u.y, r0: 20, r1: 220, col: '#e0b3ff', dur: .7 }); addFx(B, u.x, u.y - 60, '안내 방송!', '#ecd0ff'); return true;
      }
      case 'counselor': {
        const f = near(u.x, u.y, u.range + 60).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        u.cast = 0.4; near(f.x, f.y, 150).forEach(e => { e.weakT = 4; });
        vfx(B, { k: 'ring', x: f.x, y: f.y, r0: 12, r1: 120, col: '#ffb3e6', dur: .7, fill: true }); vfx(B, { k: 'hearts', x: f.x, y: f.y, dur: .9 });
        addFx(B, f.x, f.y - 56, '경청과 공감', '#ffd6f0'); return true;
      }
    }
    return false;
  }

  function stepBattle(B, dt) {
    if (B.over) return;
    B.t += dt;
    // 필드에 민원이 하나도 없으면 다음 접수 직전까지 시간을 건너뜁니다 (지루한 대기 제거)
    if (B.queue.length && !B.enemies.some(e => !e.dead) && B.queue[0].t > B.t + 0.4) B.t = B.queue[0].t - 0.3;
    // 민원 접수
    while (B.queue.length && B.queue[0].t <= B.t) { const s = B.queue.shift(); spawnEnemy(B, s.type, s.row, null, false, s.hp); }
    if (B.sched && B.sched.length) { const due = B.sched.filter(x => x.at <= B.t); if (due.length) { B.sched = B.sched.filter(x => x.at > B.t); due.forEach(x => x.fn()); } }
    if (B.cutins) { B.cutins.forEach(c => c.t += dt); B.cutins = B.cutins.filter(c => c.t < c.dur); }
    alive(B.units).forEach(u => { if (u.jump > 0) u.jump = Math.max(0, u.jump - dt); });
    B.stunAll = 0;
    if (B.bcT > 0) B.bcT -= dt;
    B.actCd = B.actCd.map(c => Math.max(0, c - dt));
    B.bubbles.forEach(b => b.t += dt); B.bubbles = B.bubbles.filter(b => b.t < b.dur);
    B.banners.forEach(b => b.t += dt); B.banners = B.banners.filter(b => b.t < b.dur);
    // 각성 패시브: 주기적 단체 회복
    B.pulseT = (B.pulseT == null ? 5 : B.pulseT) - dt;
    if (B.pulseT <= 0) { B.pulseT = 5; const pu = alive(B.units).reduce((a, u) => a + (u.pulse || 0), 0); if (pu > 0) alive(B.units).forEach(u => { const h = u.maxHp * Math.min(pu, 0.2); u.hp = Math.min(u.maxHp, u.hp + h); vfx(B, { k: 'hit', x: u.x, y: u.y - 10, col: '#9dffb0', dur: .3 }); }); }
    // 에어컨 회복
    if (B.mods.regen || B.mods.regenP) { B.regenT -= dt; if (B.regenT <= 0) { B.regenT = 5; alive(B.units).forEach(u => { u.hp = Math.min(u.maxHp, u.hp + B.mods.regen + u.maxHp * (B.mods.regenP || 0)); }); } }

    const E = alive(B.enemies), meleeLoad = {};
    // 직원: 가까운 민원을 향해 달려가 해치우고, 할 일이 없으면 제자리로 돌아옵니다
    alive(B.units).forEach(u => {
      u.flash = Math.max(0, u.flash - dt); u.anim = Math.max(0, u.anim - dt);
      if (u.shieldT > 0) { u.shieldT -= dt; if (u.shieldT <= 0) u.shield = 0; }
      if (u.buffT > 0) u.buffT -= dt;
      if (u.coffeeT > 0) u.coffeeT -= dt;
      if (u.puddleT > 0) u.puddleT -= dt;
      if (u.smokeT > 0) u.smokeT -= dt;
      const sp = u.spdMul * (u.buffT > 0 ? 1.35 : 1) * (u.coffeeT > 0 ? 1.3 : 1) * (u.puddleT > 0 ? 0.8 : 1) * (u.smokeT > 0 ? 0.75 : 1);
      u.t -= dt * sp;
      u.skills.forEach(k => {
        k.cd -= dt;
        if (k.cd > 0) return;
        if (k.evo) {   // 기본 스킬이 없는 직원(신입 인턴)의 ★4·★5 진화 전용 스킬 슬롯
          if (!alive(B.enemies).some(e => e.x <= SEE_X)) { k.cd = 0.4; return; }   // 때릴 민원이 없으면 잠깐 미룹니다
          k.cd = k.cdMax; evoCast(B, u, Math.min(STAR_MAX, u.star)); say(B, u, u.key);
          B.shake = Math.max(B.shake, 0.3);
          vfx(B, { k: 'rise', x: u.x, y: u.y, col: elCol(u.key), s: (u.id * 53 + Math.floor(B.t * 10)) % 997, dur: .7 });
          return;
        }
        if (castSkill(B, u, k.k)) {
          k.cd = k.cdMax; say(B, u, k.k);
          if (u.star >= 4 && k.k === u.key) evoCast(B, u, Math.min(5, u.star));
          else { (B.cutins = B.cutins || []).push({ u, text: UNITS[k.k].skill, col: elCol(k.k), t: 0, dur: .9, tier: 1 }); u.jump = 0.4; snd(B, 'skill'); }
          B.shake = Math.max(B.shake, SK_SHAKE[k.k] || 0.15);
          vfx(B, { k: 'rise', x: u.x, y: u.y, col: elCol(u.key), s: (u.id * 53 + Math.floor(B.t * 10)) % 997, dur: .7 });
        } else k.cd = 0.4;
      });
      if (u.dash > 0) { u.dash -= dt; if (u.dash <= 0) u.dash = 0; }
      if (u.knockT > 0) {   // 민원인 스킬에 밀려나는 중
        u.knockT -= dt; u.moving = false; u.x += u.knockV * Math.max(0, u.knockT / u.knockD) * dt * 1.6;
        u.x = Math.max(DOORX + 24, Math.min(CHASE_X, u.x)); return;
      }
      // 화면 안에 보이는 민원 중 가장 가까운 민원을 향해 모두 함께 나갑니다 (화면 밖으로는 안 나감)
      // 한 민원에게 근접 직원이 3명 이상 달라붙지 않게: 이미 둘이 노리는 민원은 피해서 다른 민원을 노립니다 (전부 차 있으면 가장 가까운 민원)
      let tg = null, bd = 1e9, tgAny = null, bdAny = 1e9;
      const isMelee = !!(ATK[u.key] && ATK[u.key].melee);
      E.forEach(e => {
        if (e.dead || e.x > SEE_X) return;
        const dd = Math.hypot(e.x - u.x, e.y - u.y);
        if (dd < bdAny) { bdAny = dd; tgAny = e; }
        if (isMelee && (meleeLoad[e.id] || 0) >= 2 && !(u.tgtId === e.id)) return;
        if (dd < bd) { bd = dd; tg = e; }
      });
      if (!tg) { tg = tgAny; bd = bdAny; }
      if (tg) { u.tgtId = tg.id; if (isMelee) meleeLoad[tg.id] = (meleeLoad[tg.id] || 0) + 1; }
      u.moving = false;
      const walk = (tx, ty, stop) => {
        const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
        if (d <= stop) return;
        const step = Math.min(d - stop, u.mv * dt);
        u.x += dx / d * step; u.y += dy / d * step; u.moving = true;
        if (Math.abs(dx) > 4) u.face = dx > 0 ? 1 : -1;
      };
      if (tg) walk(tg.x, tg.y, Math.max(14, u.range * 0.8));
      else walk(u.hx, u.hy, 4);
      u.x = Math.max(DOORX + 24, Math.min(CHASE_X, u.x)); u.y = Math.max(ZONE.y0 - 10, Math.min(ZONE.y1 + 10, u.y));
      u.cast = Math.max(0, (u.cast || 0) - dt);
      if (u.t <= 0) {
        let at = null, ad = 1e9;
        E.forEach(e => { if (e.dead || e.x > SEE_X) return; const dd = Math.hypot(e.x - u.x, e.y - u.y); if (dd <= u.range + 6 && dd < ad) { ad = dd; at = e; } });
        if (at) {
          u.t = u.itv; u.anim = 0.24; if (at.x !== u.x) u.face = at.x > u.x ? 1 : -1;
          const a = ATK[u.key];
          if (u.smokeT > 0 && rnd() < 0.2) { addFx(B, u.x, u.y - 40, '빗나감', '#cfcfcf'); }
          else if (a.melee) {
            const style = a.fx || 'slash';
            u.dash = 0.16; u.dashDir = u.face;   // 돌진 반동
            vfx(B, { k: 'melee', style, x: u.x + u.face * 22, y: u.y - 6, face: u.face, col: HITCOL[u.key], dur: style === 'mop' ? .32 : .26, s: u.id * 37 });
            hitEnemy(B, at, u.atk, u);
            // 큼직한 궤적: 바로 옆 민원 한 마리를 더 함께 날려버립니다
            const spl = E.find(o => !o.dead && o.x <= SEE_X && o !== at && Math.hypot(o.x - at.x, o.y - at.y) < 54);
            if (spl) hitEnemy(B, spl, u.atk * (style === 'mop' ? .5 : .35), u, true);
          } else if (a.bolt) {
            bolt(B, u.x + u.face * 14, u.y - 14, at.x, at.y - 8, '#7ad7ff'); hitEnemy(B, at, u.atk, u);
            const t2 = E.find(e => !e.dead && e.x <= SEE_X && e !== at && Math.hypot(e.x - at.x, e.y - at.y) < 130);
            if (t2) { bolt(B, at.x, at.y - 8, t2.x, t2.y - 8, '#7ad7ff'); hitEnemy(B, t2, u.atk * 0.6, u); }
          } else shoot(B, u, at, a.proj, u.atk, a.spd, 'u');
        } else u.t = 0;
      }
    });
    B.units.forEach(u => { if (u.dead) u.deadT = (u.deadT || 0) + dt; });

    // 민원: 가까운 직원을 발견하면 쫓아가 공격하고, 아니면 관리사무소(왼쪽)로 걸어갑니다
    const U = alive(B.units), load = {};
    E.forEach(e => {
      if (e.dead) return;
      const d = ENEMIES[e.type];
      e.flash = Math.max(0, e.flash - dt); e.anim = Math.max(0, e.anim - dt);
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 1; }
      if (e.weakT > 0) e.weakT -= dt;
      if (e.markT > 0) e.markT -= dt;
      if (e.burnT > 0) { e.burnT -= dt; e.burnAcc = (e.burnAcc || 0) + dt; if (e.burnAcc >= 1) { e.burnAcc -= 1; if (e.x <= SEE_X) { hitEnemy(B, e, e.burnD, null, true); vfx(B, { k: 'hit', x: e.x, y: e.y - 14, col: '#ff9a4d', dur: .3 }); if (e.dead) return; } } }
      if (e.nudgeT > 0) { e.nudgeT -= dt; if (e.nudgeT <= 0) e.nudge = 0; }
      if (e.stunT > 0) { e.stunT -= dt; return; }
      if (d.summon) {
        e.summonT -= dt;
        if (e.summonT <= 0) { e.summonT = d.summonT * (B.ease ? B.ease.summonT : 1); const s2 = spawnEnemy(B, d.summon, ri(0, 2), e.x - 10, false, B.ease ? B.ease.minion : 1); s2.fromBoss = true; s2.y = Math.max(ZONE.y0, Math.min(ZONE.y1, e.y + ri(-40, 40))); }
      }
      e.t -= dt;
      enemySkill(B, e, dt, U);
      if (d.hop) {   // 쿵쿵따: 불쑥불쑥 다른 줄로 뛰어 옮겨 다닙니다
        e.hopT = (e.hopT == null ? 1.5 : e.hopT) - dt;
        if (e.hopT <= 0) { e.hopT = 2.2 + rnd() * 1.4; const cand = alive(B.units); if (cand.length) { e.hopY = Math.max(ZONE.y0, Math.min(ZONE.y1, pick(cand).y)); vfx(B, { k: 'ring', x: e.x, y: e.y + 10, r0: 8, r1: 46, col: '#ffd0a0', dur: .3 }); } }
        if (e.hopY != null) { const dy = e.hopY - e.y, st = 300 * dt; e.jump = 0.3; if (Math.abs(dy) <= st) { e.y = e.hopY; e.hopY = null; B.shake = Math.max(B.shake, 0.18); } else e.y += Math.sign(dy) * st; }
        else e.jump = 0;
      }
      // 직원이 살아있는 한 민원은 항상 가장 가까운 직원을 쫓아가 공격합니다 (무시하고 지나가지 않음)
      let tu = null, bd = 1e9;
      // 한 직원에게 몰리지 않게: 이미 여럿이 노리는 직원은 조금 멀게 취급합니다
      let bs = 1e9;
      U.forEach(u => { if (u.dead) return; const dd = Math.hypot(u.x - e.x, u.y - e.y), sc = dd + (load[u.id] || 0) * 34; if (sc < bs) { bs = sc; bd = dd; tu = u; } });
      if (tu) load[tu.id] = (load[tu.id] || 0) + 1;
      if (e.back > 0) { e.back -= dt; e.x = Math.min(SEE_X, e.x + 70 * dt); e.moving = true; return; }   // 때린 뒤 살짝 물러나는 밀고 당기기
      const atkR = e.range || e.reach;
      e.moving = false;
      if (tu && bd <= atkR && e.x <= SEE_X) {   // 화면 안으로 들어온 뒤에만 공격 (양쪽 모두 보이는 곳에서 싸움)
        if (e.t <= 0) {
          e.t = e.itv; e.anim = 0.26; const dmg = e.atk * (e.weakT > 0 ? 0.45 : 1) * (e.buffT > 0 ? 1.2 : 1);
          if (!e.range && !d.boss) e.back = 0.2;
          if (e.range) shoot(B, e, tu, 'wave', dmg, 420, 'e');
          else {
            hurtUnit(B, tu, dmg, e);
            if (d.boss) { vfx(B, { k: 'ring', x: tu.x, y: tu.y + 10, r0: 10, r1: 70, col: '#ff8a8a', dur: .35 }); B.shake = Math.max(B.shake, 0.3); }
          }
        }
      } else {
        const v = e.spd * e.slow * dt * (e.x > W + 10 ? 3.2 : e.x > SEE_X + 30 ? 1.5 : 1) * (B.bcT > 0 ? 0.5 : 1) * (e.rushT > 0 ? 1.4 : 1) * (e.dashT > 0 ? 1 + 1.4 * (e.dashT / 2.5) : 1);   // 화면 밖에서는 서둘러 입장
        if (e.x > SEE_X) {   // 교전선 밖에서는 무조건 안쪽(왼쪽)으로 진입 — 경계선에서 서로 못 때리는 사각지대 제거
          e.x -= Math.max(v, 36 * dt);
        } else if (tu) {
          e.entered = true;
          const dx = tu.x - e.x, dy = tu.y - e.y, dd = Math.hypot(dx, dy) || 1, st = Math.min(v, Math.max(0, dd - atkR + 2));
          e.x += dx / dd * st; e.y += dy / dd * st;
        } else { e.entered = true; e.x -= v; }   // 직원이 모두 쓰러졌을 때만 관리사무소로 향함
        if (d.sway) e.y += Math.sin(B.t * 2.6 + e.bob) * 34 * dt;   // 취객은 갈지자로 걷습니다
        e.moving = true;
        e.y = Math.max(ZONE.y0 - 10, Math.min(ZONE.y1 + 10, e.y));
        if (!tu && e.x <= DOORX) {
          e.dead = true; B.leaked++; snd(B, 'leak');
          B.rep -= d.leak; addFx(B, DOORX + 20, e.y - 20, '평판 -' + d.leak, '#ff6b6b');
          if (d.steal) { B.goldLost += d.steal; addFx(B, DOORX + 20, e.y - 44, '-' + d.steal + '💰', '#ffd36b'); }
        }
      }
    });
    // 서로 겹치지 않게 밀어내기
    const sep = (arr, minD) => {
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i], b = arr[j]; if (a.dead || b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y, dd = Math.hypot(dx, dy);
        if (dd < minD) { const k = dd < 0.01 ? { x: 1, y: 0 } : { x: dx / dd, y: dy / dd }, pu = (minD - dd) / 2; a.x -= k.x * pu; a.y -= k.y * pu; b.x += k.x * pu; b.y += k.y * pu; }
      }
    };
    sep(alive(B.units), 48);
    // 민원끼리 겹치지 않게 — 교전선 근처에서는 좌우로 밀어내지 않고 위아래로만 벌립니다
    // (좌우로 밀면 뒤에 선 민원이 경계 밖에 줄을 서서 아무도 못 때리는 상태가 됩니다)
    (function sepEnemies() {
      const arr = alive(B.enemies);
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i], b = arr[j];
        const dx = b.x - a.x, dy = b.y - a.y, dd = Math.hypot(dx, dy);
        if (dd >= 30) continue;
        const pu = (30 - dd) / 2;
        const nx = dd < 0.01 ? 0 : dx / dd, ny = dd < 0.01 ? (i % 2 ? 1 : -1) : dy / dd;
        const nearLine = Math.max(a.x, b.x) < SEE_X + 40 && Math.min(a.x, b.x) > SEE_X - 120;
        if (nearLine) { a.y -= ny * pu; b.y += ny * pu; a.x -= nx * pu * 0.12; b.x += nx * pu * 0.12; }
        else { a.x -= nx * pu; a.y -= ny * pu; b.x += nx * pu; b.y += ny * pu; }
      }
    })();
    // 밀어내기로 이미 들어온 민원이 교전선 밖으로 밀려나지 않게 (경계 밖 10px 사각지대 방지)
    B.enemies.forEach(e => { if (!e.dead && e.entered && e.x > SEE_X) e.x = SEE_X; });
    B.enemies = B.enemies.filter(e => !e.dead);

    B.fx.forEach(f => { f.t += dt; f.y -= 18 * dt; }); B.fx = B.fx.filter(f => f.t < 0.9);
    B.beams.forEach(b => b.t += dt); B.beams = B.beams.filter(b => b.t < 0.12);
    B.puffs.forEach(p => p.t += dt); B.puffs = B.puffs.filter(p => p.t < 0.45);
    B.vfx.forEach(v => v.t += dt); B.vfx = B.vfx.filter(v => v.t < v.dur);
    B.ghosts.forEach(g => { g.t += dt; if (g.exit) g.x += g.vx * dt * (g.t < 0.5 ? g.t / 0.5 : 1); });
    B.ghosts = B.ghosts.filter(g => g.exit ? (g.x > -80 && g.t < 12) : g.t < 0.45);
    // 날아가는 물건: 도착하면 피해
    B.proj.forEach(p => {
      p.t += dt; if (p.t < p.dur) return; p.done = true;
      if (p.side === 'e') {
        if (!p.tgt.dead) {
          hurtUnit(B, p.tgt, p.dmg, p.src);
          if (p.src && ENEMIES[p.src.type] && ENEMIES[p.src.type].aoe) {   // 층간소음 파동: 주변 직원에게도 번집니다
            vfx(B, { k: 'ring', x: p.tgt.x, y: p.tgt.y + 10, r0: 10, r1: 84, col: '#ffb36b', dur: .45 }); B.shake = Math.max(B.shake, 0.3);
            B.units.forEach(o => { if (!o.dead && o !== p.tgt && Math.hypot(o.x - p.tgt.x, o.y - p.tgt.y) < 80) hurtUnit(B, o, p.dmg * 0.5, null); });
          }
        }
        return;
      }
      let tg = p.tgt; if (tg.dead) { tg = null; let bd = 100; B.enemies.forEach(e => { if (e.dead) return; const dd = Math.hypot(e.x - p.x2, e.y - p.y2); if (dd < bd) { bd = dd; tg = e; } }); }
      if (tg) hitEnemy(B, tg, p.dmg, p.src);
    });
    B.proj = B.proj.filter(p => !p.done);

    if (B.mode) {   // 보조 모드(레이드·합동 근무): 다 잡았으면 클리어, 다 죽었으면 실패, 제한시간 종료도 따로 표시
      if (!alive(B.units).length) B.over = 'lose';
      else if (B.mode === 'raid' && B.stageType && B.bossSeen) {
        if (!B.enemies.some(e => !e.dead && e.type === B.stageType)) B.over = 'win';   // 단계 보스를 쓰러뜨리면 남은 잔당과 상관없이 클리어
        else if (B.t >= B.timeLimit) B.over = 'time';
      }
      else if (!B.queue.length && !B.enemies.length) B.over = 'win';
      else if (B.t >= B.timeLimit) B.over = 'time';
    }
    else if (B.rep <= 0) B.over = 'lose';
    else if (!B.queue.length && !B.enemies.length) B.over = 'win';
    else if (B.t > (B.timeLimit || 400)) { B.over = B.rep > 0 ? 'win' : 'lose'; B.timeout = true; }   // 시간 초과는 '퇴근' 판정 (평판이 남아 있으면 이긴 걸로)
  }

  /* ---------- 덱 공유 / 합동 근무 / 연합 레이드 ---------- */
  // 덱 스냅샷: [[직원키, 별, 등급, [물려받은 기술]], ...]  (배치된 직원만)
  function deckSnapshot(G) { return boardUnits(G).map(u => [u.key, u.star, u.grade || 0, (u.inherit || []).slice()]); }
  const validDeck = (d) => Array.isArray(d) && d.length > 0 && d.length <= 9 && d.every(r => Array.isArray(r) && UNITS[r[0]] && r[1] >= 1 && r[1] <= 5 && r[2] >= 0 && r[2] <= 3 && (r[3] || []).every(k => UNITS[k]));
  const unitPower = (r) => { const d = UNITS[r[0]], m = starMul(r[1]) * GRADES[r[2]].m; return (d.hp * m) * 0.04 + d.atk * m / d.itv + (r[3] || []).length * 3 + d.rar * 2; };
  function aceUnits(snap, n) { return snap.slice().sort((a, b) => unitPower(b) - unitPower(a)).slice(0, n || 2); }
  // 스냅샷으로 임시 게임 상태를 만듭니다 (보조 전투용)
  function gameFromDeck(snap) {
    const G = newGame(); G.day = 12; G.extraSlots = 9; G.draftsLeft = 0;
    snap.forEach(r => G.roster.push({ id: G.nextId++, key: r[0], star: r[1], grade: r[2], inherit: (r[3] || []).slice(), pos: null }));
    autoArrange(G); G.phase = 'prep'; return G;
  }
  // 합동 근무(보스 러시): 보스 3마리를 연달아 상대. 친구 에이스 2명이 지원군으로 참전합니다
  function createRush(G, friendSnap) {
    const aces = aceUnits(friendSnap, 2).map((r, i) => ({ id: 9000 + i, key: r[0], star: r[1], grade: r[2], inherit: r[3] || [], ally: true, pos: { x: 110, y: i ? 390 : 190 } }));
    const wave = [{ t: 2, type: 'boss1', row: 1 }, { t: 22, type: 'boss2', row: 1 }, { t: 50, type: 'boss3', row: 1 }];
    for (let i = 0; i < 6; i++) wave.push({ t: 6 + i * 7, type: ['noise', 'parcel', 'call', 'parking', 'leak', 'noise'][i], row: i % 3 });
    wave.sort((a, b) => a.t - b.t);
    const B = createBattle(G, { mode: 'rush', day: 6, wave, timeLimit: 240, allies: aces });
    B.allies = aces.map(a => a.key); return B;
  }
  const RAID_HP = 100000, RAID_SECONDS = 30;
  // 엔드리스 단계: 12일차를 깨면 3일마다 보스 = 한 단계씩 올라갑니다 (5단계부터 서서히 어려워짐)
  const stageForDay = (day) => Math.max(1, Math.ceil(day / 3));
  // 연합 레이드 단계 사다리 — 1단계 → 2단계 → 3단계 …로 보스가 교체되고 체력이 올라갑니다
  const RAID_STAGES = ['raid', 'boss3', 'boss2', 'boss1'];
  function raidStageInfo(stage) {
    stage = Math.max(1, Math.min(99, Math.floor(stage) || 1));
    const type = RAID_STAGES[(stage - 1) % RAID_STAGES.length];
    const hp = Math.round(12000 * Math.pow(1.09, stage - 1));   // 한 단계마다 약 9%씩 강해짐
    const seconds = RAID_SECONDS + Math.floor((stage - 1) / 4) * 5;   // 4단계마다 5초 더
    return { stage, type, name: ENEMIES[type].name, hp, day: 6 + stage * 2, seconds };
  }
  function createRaid(G, stage) {
    const info = raidStageInfo(stage || 1);
    const wave = [{ t: 0.5, type: info.type, row: 1 }];
    if (info.stage >= 2) wave.push(
      { t: 4, type: 'noise', row: 0 }, { t: 10, type: 'parcel', row: 2 },
      { t: 16, type: info.stage >= 4 ? 'drunk' : 'leak', row: 1 }, { t: 22, type: 'smoker', row: 0 });
    wave.sort((a, b) => a.t - b.t);
    const B = createBattle(G, { mode: 'raid', day: info.day, wave, timeLimit: info.seconds, hpOverride: { [info.type]: info.hp } });
    B.stage = info.stage; B.stageHp = info.hp; B.stageName = info.name; B.stageType = info.type;
    return B;
  }

  /* ---------- 소장님 긴급 지시 (전투 중 직접 쓰는 액티브) ---------- */
  const ACTIVE_CD = 15;
  function useActive(B, which) {
    if (!B || B.over || B.actCd[which] > 1e-6) return false;
    const A = alive(B.units); if (!A.length) return false;
    B.actCd[which] = ACTIVE_CD;
    if (which === 0) {   // 긴급 방송
      B.bcT = 3; B.shake = 1;
      vfx(B, { k: 'ring', x: 480, y: 270, r0: 30, r1: 520, col: '#ffd36b', dur: .8 });
      B.banners.push({ text: '📢 긴급 방송!', sub: '모든 민원 이동속도 50% 감소 (3초)', t: 0, dur: 2 });
      alive(B.enemies).forEach(e => { vfx(B, { k: 'stamp', x: e.x, y: e.y - 24, dur: .5 }); });
      bubble(B, A[0], '주민 여러분, 진정하세요~!', '#ffe08a');
    } else {             // 커피 돌리기
      A.forEach(u => { const h = u.maxHp * 0.25; u.hp = Math.min(u.maxHp, u.hp + h); u.coffeeT = 6; addFx(B, u.x, u.y - 48, '+' + Math.round(h), '#9dffb0'); vfx(B, { k: 'heal', x: u.x, y: u.y, dur: .9 }); vfx(B, { k: 'coins', x: u.x, y: u.y, dur: .9 }); });
      B.banners.push({ text: '☕ 커피 돌리기!', sub: '체력 25% 회복 + 공격 속도 30% (6초)', t: 0, dur: 2 });
      bubble(B, A[A.length - 1], '커피 한 잔 하고 힘내요!', '#ffd6a8');
    }
    return true;
  }

  /* ---------- 하루 정산 ---------- */
  function applyDayResult(G, B) {
    const mods = calcMods(G);
    G.stats.kills += B.kills; G.stats.leaked += B.leaked;
    G.snack = false;
    G.gold = Math.max(0, G.gold - B.goldLost);
    G.rep = Math.min(G.maxRep, Math.max(0, B.rep));
    if (B.over !== 'win') return { win: false };
    const acc = boardUnits(G).filter(u => hasSk(u, 'accountant')).length;
    const reward = 4 + Math.ceil(effDay(G) / 2) + (mods.gold || 0) + acc * 2;
    G.gold += reward;
    const heal = 1 + (mods.repHeal || 0);
    G.rep = Math.min(G.maxRep, G.rep + heal);
    return { win: true, reward, heal };
  }
  function recomputeMaxRep(G) { G.maxRep = 10 + relicMods(G).maxRep + (G.perkRep || 0); }
  function nextDay(G) {
    G.day++; G.draftsLeft = 1; G.phase = 'draft'; G.rr = 0; G.wave = makeWave(G.day, G);
  }
  function startRun(G) { G.wave = makeWave(G.day, G); }

  /* ---------- 지역 · 세대수 캠페인 ---------- */
  // G.day 는 '지역 안에서의 누적 일차'(1~50). 10일마다 한 단지(세대수) — 5일차 미니 보스, 10일차 최종 보스.
  // 새 지역은 REGIONS 에 항목만 추가하면 됩니다. (stages[].boss/mini/env/units 를 채우고 open:true)
  const STAGE_DAYS = 10, EFF_STEP = 1.1;   // 단지가 하나 올라갈 때마다 민원 난이도가 EFF_STEP 일치만큼 오릅니다
  const REGIONS = [
    { id: 'gangwon', name: '강원', emoji: '⛰️', open: true, stages: [
      { homes: 100, name: '소형 빌라단지', emoji: '🏘️', boss: 'boss_kids', mini: { type: 'bossdog', hp: 0.8 }, env: null,
        units: ['guard', 'cleaner', 'fix', 'rookie', 'counselor'], desc: '좁은 골목, 얇은 벽. 층간소음이 시작되는 곳.' },
      { homes: 200, name: '구도심 아파트', emoji: '🏢', boss: 'boss1', mini: { type: 'boss_kids', hp: 0.5 },
        env: { id: 'park', name: '주차·취객 빈도 증가', emoji: '🚗', text: '주차 분쟁·취객 민원이 자주 나옵니다', w: { parking: 2.2, drunk: 2.2 } },
        units: ['plumber', 'gardener', 'elec'], desc: '오래된 단지, 오래된 민원. 주차 전쟁이 벌어집니다.' },
      { homes: 300, name: '해변 주상복합', emoji: '🏖️', boss: 'bossdog', mini: { type: 'boss1', hp: 0.45 },
        env: { id: 'pet', name: '반려견·라이더 다수', emoji: '🐕', text: '풀린 강아지와 배달 라이더가 몰려옵니다', w: { rider: 3, dog: 2 } },
        units: ['safety', 'purifier', 'it'], desc: '피서철 인파와 반려견, 쏟아지는 배달.' },
      { homes: 400, name: '리조트형 단지', emoji: '🏔️', boss: 'boss2', mini: { type: 'boss1', hp: 0.6 },
        env: { id: 'season', name: '제설/폭염 비상', emoji: '❄️', text: '날마다 눈보라❄️(느리고 강함) / 폭염🔥(빠르고 약함)이 번갈아 옵니다' },
        units: ['welder', 'manager', 'accountant'], desc: '눈 덮인 산과 뜨거운 여름, 극한 날씨의 대단지.' },
      { homes: 500, name: '강원 대장 단지', emoji: '🏛️', boss: 'boss3', mini: { type: 'boss2', hp: 0.5 }, env: null,
        units: ['patrol', 'broadcaster'], desc: '강원 최대 규모. 마지막 관문이 기다립니다.' },
    ] },
    { id: 'chungcheong', name: '충청', emoji: '🌾', open: false, stages: [   // 곧 오픈 — 보스·환경은 오픈할 때 채웁니다
      { homes: 600, name: '재개발 구역', emoji: '🏗️' }, { homes: 700, name: '산업단지 사택', emoji: '🏭' },
      { homes: 800, name: '신도시 대단지', emoji: '🌆' }, { homes: 900, name: '혁신도시 주상복합', emoji: '🏙️' },
      { homes: 1000, name: '충청 대장 단지', emoji: '👑' },
    ] },
  ];
  const UNLOCK_AT = {};   // 직원 → 몇 번째 단지(0부터)를 깨야 면접 풀에 등장하는지
  REGIONS[0].stages.forEach((st, i) => (st.units || []).forEach(k => { UNLOCK_AT[k] = i; }));
  function campPos(G) {
    if (!G || !G.camp) return null;
    const reg = REGIONS[G.camp.r] || REGIONS[0], n = reg.stages.length;
    const gi = Math.floor((G.day - 1) / STAGE_DAYS), si = gi % n, cycle = Math.floor(gi / n);
    const local = ((G.day - 1) % STAGE_DAYS) + 1, st = reg.stages[si];
    let env = st.env || null;
    if (env && env.id === 'season') env = local % 2 ? { id: 'snow', name: '제설 비상', emoji: '❄️', text: '눈보라: 민원이 느리지만 더 아프게 때립니다', spd: 0.75, atk: 1.15 } : { id: 'heat', name: '폭염 비상', emoji: '🔥', text: '폭염: 민원이 빠르게 몰려오지만 힘이 빠졌어요', spd: 1.25, atk: 0.9 };
    return { reg, st, gi, si, cycle, local, env, isMini: local === 5, isFinal: local === STAGE_DAYS, eff: Math.round((local + EFF_STEP * gi) * 10) / 10 };
  }
  const effDay = (G) => G && G.camp ? campPos(G).eff : (G ? G.day : 1);
  function campLabel(G) {
    const P = campPos(G); if (!P) return null;
    return `${P.reg.name} ${P.st.homes}세대${P.cycle ? '+' + P.cycle : ''} · ${P.local}/${STAGE_DAYS}일차`;
  }
  // up: 로비 영구 강화 단계, si: 시작 단지(0=100세대). 뒤 단지부터 시작하면 그 단지에 맞는 출발 지원금·자리를 받습니다
  function newCampaign(up, si) {
    const G = newGame(); G.camp = { r: 0 };
    if (up) G.metaUp = { gold: up.gold || 0, atk: up.atk || 0, hp: up.hp || 0, merge: up.merge || 0 };
    G.gold += 2 + META_STEP.gold * G.metaUp.gold;   // 초반 완화: 기본 시작 골드 6 → 8
    si = Math.max(0, Math.min(REGIONS[0].stages.length - 1, si | 0));
    if (si > 0) { G.day = si * STAGE_DAYS + 1; G.dayOff = si * (STAGE_DAYS - 4); G.gold += 4 * si; G.draftsLeft = 3 + si; G.startStage = si; }
    return G;
  }
  function unlockedKeys(G, giOverride) {
    const gi = giOverride != null ? giOverride : (G.camp ? campPos(G).gi : 99);
    return Object.keys(UNITS).filter(k => (UNLOCK_AT[k] || 0) <= gi);
  }
  function campPool(P) {
    const w = (P.env && P.env.w) || {};
    const pool = WAVE_POOL.map(([t, x]) => [t, x * (w[t] || 1)]);
    if (w.dog) pool.push(['dog', w.dog * 3]);
    return pool;
  }

  // ---- 기존 직원 각성: 200세대부터 2차 패시브, 400세대부터 3차 강화 (누적 적용) ----
  const AWAKEN_GI = [1, 3];   // 몇 번째 단지(0부터)부터 1·2번째 각성이 켜지는지
  const AWAKEN = {
    guard: [{ name: '반사 방패', desc: '맞을 때 피해의 30%를 되돌려줍니다. 체력 +10%', fx: { thorns: .30, hp: .10 } }, { name: '단지 전체 보호막', desc: '전투 시작 때 모든 직원에게 최대체력 15% 보호막. 체력 +15%', fx: { teamShield: .15, hp: .15 } }],
    cleaner: [{ name: '미끄러운 바닥', desc: '공격이 적을 느리게 만듭니다. 공격력 +10%', fx: { slowHit: 1, atk: .10 } }, { name: '대청소 가속', desc: '이동·공격 속도 +25%, 공격력 +15%', fx: { spd: .25, atk: .15 } }],
    fix: [{ name: '상시 점검', desc: '5초마다 모든 직원이 최대체력 5% 회복', fx: { pulse: .05 } }, { name: '전천후 정비', desc: '단체 회복 6%로 강화, 체력 +15%', fx: { pulse: .06, hp: .15 } }],
    rookie: [{ name: '패기 폭발', desc: '치명타 확률 +12%, 공격력 +10%', fx: { crit: .12, atk: .10 } }, { name: '에이스 후보', desc: '공격력 +25%, 속도 +15%', fx: { atk: .25, spd: .15 } }],
    accountant: [{ name: '예산 증액', desc: '팀 공격력 +4%', fx: { aura: .04 } }, { name: '특별 예산', desc: '팀 공격력 +7%, 스킬 쿨타임 -15%', fx: { aura: .07, cd: .15 } }],
    counselor: [{ name: '공감 경청', desc: '5초마다 단체 회복 4%, 체력 +10%', fx: { pulse: .04, hp: .10 } }, { name: '마음 방어막', desc: '전투 시작 때 전원 최대체력 10% 보호막, 단체 회복 +4%', fx: { teamShield: .10, pulse: .04 } }],
    safety: [{ name: '방화복', desc: '맞을 때 피해의 20%를 되돌려줍니다. 체력 +10%', fx: { thorns: .20, hp: .10 } }, { name: '소화 포말', desc: '공격이 적을 느리게 합니다. 쿨타임 -20%', fx: { slowHit: 1, cd: .20 } }],
    elec: [{ name: '과전류', desc: '치명타 확률 +12%, 공격력 +10%', fx: { crit: .12, atk: .10 } }, { name: '고압 송전', desc: '속도 +20%, 사거리 +20', fx: { spd: .20, range: 20 } }],
    manager: [{ name: '결재 속도전', desc: '팀 공격력 +5%', fx: { aura: .05 } }, { name: '소장의 위엄', desc: '팀 공격력 +8%, 스킬 쿨타임 -20%', fx: { aura: .08, cd: .20 } }],
    gardener: [{ name: '튼튼한 뿌리', desc: '체력 +20%, 맞을 때 15% 반사', fx: { hp: .20, thorns: .15 } }, { name: '숲의 보호', desc: '전투 시작 때 전원 최대체력 12% 보호막, 체력 +10%', fx: { teamShield: .12, hp: .10 } }],
    plumber: [{ name: '고압 호스', desc: '공격력 +15%, 사거리 +15', fx: { atk: .15, range: 15 } }, { name: '배관 폭주', desc: '스킬 쿨타임 -25%, 공격력 +15%', fx: { cd: .25, atk: .15 } }],
    patrol: [{ name: '야간 시야', desc: '치명타 확률 +12%, 사거리 +15', fx: { crit: .12, range: 15 } }, { name: '기동 순찰', desc: '속도 +20%, 공격력 +15%', fx: { spd: .20, atk: .15 } }],
    welder: [{ name: '고출력 토치', desc: '공격력 +18%', fx: { atk: .18 } }, { name: '불꽃 흡수', desc: '준 피해의 8% 체력 회복, 공격력 +15%', fx: { lifesteal: .08, atk: .15 } }],
    it: [{ name: '코드 최적화', desc: '스킬 쿨타임 -15%, 속도 +10%', fx: { cd: .15, spd: .10 } }, { name: '서버 증설', desc: '쿨타임 -20%, 사거리 +25, 공격력 +15%', fx: { cd: .20, range: 25, atk: .15 } }],
    purifier: [{ name: '미네랄 보충', desc: '5초마다 단체 회복 5%', fx: { pulse: .05 } }, { name: '알칼리 정수', desc: '단체 회복 6%로 강화, 쿨타임 -15%', fx: { pulse: .06, cd: .15 } }],
    broadcaster: [{ name: '확성기 교체', desc: '사거리 +20, 속도 +10%', fx: { range: 20, spd: .10 } }, { name: '단지 전체 방송', desc: '팀 공격력 +6%, 공격이 적을 느리게 합니다', fx: { aura: .06, slowHit: 1 } }],
  };
  function awakenTier(G) {
    if (!G || !G.camp) return 0;
    const gi = campPos(G).gi; return gi >= AWAKEN_GI[1] ? 2 : gi >= AWAKEN_GI[0] ? 1 : 0;
  }
  function awakenInfo(G, key) {
    const t = awakenTier(G), a = AWAKEN[key] || [];
    return a.map((x, i) => ({ tier: i + 2, name: x.name, desc: x.desc, on: t > i, gi: AWAKEN_GI[i], homes: REGIONS[0].stages[AWAKEN_GI[i]].homes }));
  }
  function awakeUnit(B, u, tier) {
    const a = AWAKEN[u.key]; if (!a) return;
    for (let i = 0; i < tier && i < a.length; i++) {
      const f = a[i].fx;
      if (f.hp) { u.maxHp *= 1 + f.hp; u.hp = u.maxHp; }
      if (f.atk) u.atk *= 1 + f.atk;
      if (f.spd) u.spdMul += f.spd;
      if (f.crit) u.crit += f.crit;
      if (f.range) u.range += f.range;
      if (f.cd) u.skills.forEach(s => { s.cdMax = Math.max(1.5, s.cdMax * (1 - f.cd)); });
      if (f.thorns) u.thorns = (u.thorns || 0) + f.thorns;
      if (f.lifesteal) u.lifesteal = (u.lifesteal || 0) + f.lifesteal;
      if (f.slowHit) u.slowHit = true;
      if (f.pulse) u.pulse = (u.pulse || 0) + f.pulse;
      if (f.teamShield) B.teamShield = (B.teamShield || 0) + f.teamShield;
      if (f.aura) B.awAura = (B.awAura || 0) + f.aura;
    }
  }

  // ---- 단지 클리어 특전 (3택1) ----
  const PERKS = {
    gold: { emoji: '💰', name: '비상금', text: '즉시 +8💰' },
    rep: { emoji: '❤️', name: '평판 보강', text: '최대 평판 +2 (바로 +2 회복)' },
    boost: { emoji: '📈', name: '현장 강화', text: '팀 공격·체력 +5% (영구)' },
    elite: { emoji: '🎖️', name: '정예 영입', text: '다음 단지에서 풀리는 경력직 직원 1명을 즉시 영입' },
    slot: { emoji: '🪑', name: '자리 증설', text: '배치 자리 +1 (최대 9)' },
  };
  function perkOptions(G) {
    return withStream(G, 'p' + G.day, () => {
      const k = Object.keys(PERKS).filter(x => !(x === 'slot' && boardLimit(G) >= 9) && !(x === 'boost' && (G.boost || 0) >= BOOST_MAX));
      const res = []; while (res.length < 3 && k.length) res.push(k.splice(Math.floor(rnd() * k.length), 1)[0]);
      return res;
    });
  }
  function applyPerk(G, id) {
    if (id === 'gold') G.gold += 8;
    else if (id === 'rep') { G.perkRep = (G.perkRep || 0) + 2; recomputeMaxRep(G); G.rep = Math.min(G.maxRep, G.rep + 2); }
    else if (id === 'boost') G.boost = Math.min(BOOST_MAX, (G.boost || 0) + 1);
    else if (id === 'slot') G.extraSlots = (G.extraSlots || 0) + 1;
    else if (id === 'elite') {
      const P = campPos(G), pool = unlockedKeys(G, P ? P.gi + 1 : 99).filter(k => UNITS[k].rar >= 2 || (UNLOCK_AT[k] || 0) >= (P ? P.gi + 1 : 0));
      const key = pool[Math.floor(rnd() * pool.length)] || 'guard';
      if (G.roster.length < rosterCap(G)) {
        const u = { id: G.nextId++, key, star: 1, grade: 1, pos: null }; G.roster.push(u);
        if (!u.pos && boardUnits(G).length < boardLimit(G)) autoPlaceOne(G, u);
        return { key };
      }
      G.gold += 8; return { key, full: true };
    }
    return {};
  }
  // 단지를 깼을 때: 평판을 절반쯤 회복 (최소 3)
  function stageClear(G) {
    const before = G.rep; G.rep = Math.max(before, Math.min(G.maxRep, before + Math.max(3, Math.ceil(G.maxRep * 0.5))));
    return { heal: G.rep - before };
  }

  const api = {
    STAGE_DAYS, REGIONS, campPos, campLabel, effDay, newCampaign, unlockedKeys, UNLOCK_AT, AWAKEN, AWAKEN_GI, awakenTier, awakenInfo, PERKS, perkOptions, applyPerk, stageClear,
    SEE_X, elCol, stepFx, W, H, LANES, ZONE, DOORX, FINAL_DAY, UNITS, SYNERGY, RELICS, ENEMIES, QUIPS,
    setSeed, newGame, relicMods, boardLimit, benchMax, rosterCap, boardUnits, benchUnits, unitNear, placeUnit, slotCost, buySlot, nextFreeSlotDay,
    synergyInfo, calcMods, draftOptions, relicOptions, canHire, hire, sell, autoArrange, autoPlaceOne,
    benchUnit, makeWave, waveSummary, createBattle, stepBattle, applyDayResult,
    META_STEP, META_MAX, META_UP, metaCost, ITEM_SLOTS, ITEM_PER_UNIT, ITEMS, itemMods, equipItem, unequipItem, MEMOS, memoText, envelopeOptions, envRerollCost, openEnvelope, stageStars, stageReward, MERGE_P, mergeChance, mergeStarRoll,
    recomputeMaxRep, nextDay, startRun, deckSnapshot, validDeck, aceUnits, gameFromDeck, createRush, createRaid, RAID_HP, RAID_SECONDS, RAID_STAGES, raidStageInfo, stageForDay, BOOST_MAX, boostCost, buyBoost, buyRelic, RELIC_BUY_COST, relicBuyPool, unitPower, useActive, ACTIVE_CD, withStream, COMBOS, comboInfo, mergeCards, mergeRoll, mergeApply, STAR_MAX, starMul, starName, EVO_NAMES, EVO_SKILL, EVO_FX, STAR_SK, GRADES, gradeName, unitName,
  };
  root.MW = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
