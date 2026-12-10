/* ==========================================================================
 * 민원 방어대 - 핵심 규칙 (core.js)
 *  화면(DOM)과 완전히 분리된 순수 로직입니다. 브라우저/Node 양쪽에서 동작합니다.
 * ========================================================================== */
(function (root) {
  'use strict';

  const W = 960, H = 540;
  const LANES = [170, 290, 410];      // 레인(행) y 좌표
  const COLX = [150, 265, 380];       // 열 x 좌표 (0=뒷줄 ... 2=앞줄)
  const CELLW = 106, CELLH = 116;     // 배치 칸 크기
  const DOORX = 60;                   // 관리사무소 입구
  const FINAL_DAY = 12;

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
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  /* ---------- 직원 데이터 ---------- */
  // cd: 스킬 쿨타임(초) / pref: 자동배치 선호 열 (0 뒤 ~ 2 앞)
  const UNITS = {
    guard: {
      name: '김 경비원', emoji: '💂', tags: ['현장', '베테랑'], rar: 1,
      hp: 130, atk: 9, itv: 1.1, range: 48, cd: 8, pref: 2,
      skill: '든든한 방패', desc: '8초마다 자신에게 보호막(최대체력 40%)을 두릅니다. 앞줄을 맡기세요.',
    },
    cleaner: {
      name: '이 미화원', emoji: '🧹', tags: ['현장', '베테랑'], rar: 1,
      hp: 85, atk: 6, itv: 1.3, range: 85, cd: 5, pref: 2,
      skill: '대걸레 휘두르기', desc: '5초마다 주변 적 전체를 쓸어 피해를 주고 2초간 느리게 만듭니다.',
    },
    fix: {
      name: '정 시설기사', emoji: '🔧', tags: ['현장'], rar: 1,
      hp: 65, atk: 12, itv: 1.3, range: 175, cd: 6, pref: 1,
      skill: '긴급 수리', desc: '6초마다 가장 다친 동료를 치료합니다. 멀리서 공구를 던집니다.',
    },
    rookie: {
      name: '최 신입', emoji: '🧑‍💼', tags: ['신입'], rar: 1,
      hp: 55, atk: 7, itv: 0.75, range: 135, cd: 0, pref: 0,
      skill: '패기', desc: '적을 처치할 때마다 공격력이 올라갑니다. 공격이 빠릅니다.',
    },
    accountant: {
      name: '한 경리', emoji: '🧮', tags: ['사무'], rar: 2,
      hp: 60, atk: 5, itv: 1.4, range: 195, cd: 9, pref: 0,
      skill: '예산 집행', desc: '9초마다 모든 동료의 공격 속도를 4초간 25% 올립니다. 배치돼 있으면 승리 골드 +1.',
    },
    counselor: {
      name: '윤 상담사', emoji: '🎧', tags: ['사무', '신입'], rar: 2,
      hp: 70, atk: 6, itv: 1.3, range: 165, cd: 7, pref: 0,
      skill: '경청과 공감', desc: '7초마다 주변 적의 공격력을 4초간 40% 낮춥니다.',
    },
    safety: {
      name: '박 방재담당', emoji: '🧯', tags: ['현장'], rar: 2,
      hp: 85, atk: 7, itv: 1.2, range: 125, cd: 6, pref: 1,
      skill: '소화기 분사', desc: '6초마다 적 무리를 3초간 절반 속도로 늦춥니다.',
    },
    elec: {
      name: '강 전기기사', emoji: '⚡', tags: ['현장', '신입'], rar: 3,
      hp: 60, atk: 15, itv: 1.5, range: 165, cd: 7, pref: 0,
      skill: '고압 방전', desc: '7초마다 적 3명에게 강한 번개를 내리칩니다. 평타도 두 번째 적에게 튑니다.',
    },
    manager: {
      name: '오 관리소장', emoji: '👔', tags: ['사무', '베테랑'], rar: 3,
      hp: 95, atk: 8, itv: 1.3, range: 150, cd: 10, pref: 1,
      skill: '소장 결재', desc: '10초마다 모든 적을 1.5초 멈춥니다. 동료 전체 공격력 +10%(상시).',
    },
  };

  /* ---------- 시너지 (서로 다른 직원 종류 기준) ---------- */
  const SYNERGY = {
    '현장': { th: [2, 4], text: ['체력 +15%', '체력 +35%, 공격 +10%'], eff: [{ hp: .15 }, { hp: .35, atk: .10 }] },
    '사무': { th: [2, 3], text: ['스킬 쿨타임 -20%', '쿨타임 -35%, 승리 골드 +2'], eff: [{ cd: .20 }, { cd: .35, gold: 2 }] },
    '베테랑': { th: [2, 3], text: ['공격력 +15%', '공격력 +30%'], eff: [{ atk: .15 }, { atk: .30 }] },
    '신입': { th: [2, 3], text: ['공격 속도 +20%', '공격 속도 +40%'], eff: [{ spd: .20 }, { spd: .40 }] },
  };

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
    noise:   { name: '층간소음', emoji: '🔊', hp: 30, spd: 58, atk: 4, itv: 1.0, reach: 40, cost: 8, size: 34, leak: 1 },
    parcel:  { name: '택배 분실', emoji: '📦', hp: 38, spd: 66, atk: 3, itv: 1.0, reach: 38, cost: 10, size: 34, leak: 1, steal: 4 },
    parking: { name: '주차 분쟁', emoji: '🚗', hp: 125, spd: 26, atk: 11, itv: 1.2, reach: 44, cost: 20, size: 44, leak: 2 },
    leak:    { name: '누수', emoji: '💧', hp: 55, spd: 36, atk: 5, itv: 1.0, reach: 38, cost: 14, size: 36, leak: 1, split: 'drip' },
    drip:    { name: '물방울', emoji: '🫧', hp: 16, spd: 52, atk: 3, itv: 1.0, reach: 34, cost: 0, size: 26, leak: 1 },
    call:    { name: '항의 전화', emoji: '☎️', hp: 42, spd: 30, atk: 5, itv: 1.6, reach: 40, range: 150, cost: 14, size: 34, leak: 1 },
    boss1:   { name: '악성 민원인', emoji: '😡', hp: 470, spd: 20, atk: 16, itv: 1.3, reach: 50, cost: 0, size: 68, leak: 3, boss: true, summon: 'noise', summonT: 5 },
    boss2:   { name: '악성 유튜버', emoji: '🎥', hp: 900, spd: 19, atk: 18, itv: 1.2, reach: 50, cost: 0, size: 68, leak: 3, boss: true, summon: 'call', summonT: 5.5 },
    boss3:   { name: '입주자대표회의', emoji: '🏛️', hp: 1900, spd: 17, atk: 24, itv: 1.2, reach: 56, cost: 0, size: 78, leak: 5, boss: true, summon: 'parking', summonT: 6 },
  };
  const BOSS_ORDER = ['boss1', 'boss2', 'boss3'];

  const QUIPS = {
    noise: ['"윗집에서 새벽에 러닝머신을 돌려요!"', '"쿵쿵 소리 때문에 잠을 못 자요!"', '"애들 뛰는 소리 좀 어떻게 해주세요!"'],
    parcel: ['"택배가 없어졌어요! CCTV 보여주세요!"', '"제 택배 어디 갔나요?"'],
    parking: ['"제 자리에 누가 주차했어요!"', '"이중주차 차 좀 빼주세요!"', '"방문차량 주차 왜 막아요?"'],
    leak: ['"천장에서 물이 새요!"', '"화장실 배수구가 역류해요!"'],
    call: ['"여보세요? 소장님 좀 바꿔주세요."', '"엘리베이터 또 고장났어요!"', '"관리비가 왜 이렇게 올랐죠?"'],
    boss1: ['"내가 누군 줄 알아! 책임자 나와!"'],
    boss2: ['"지금부터 생방송 켭니다? 구독 부탁드려요~"'],
    boss3: ['"관리 방식에 대해 긴급 안건 상정합니다!"'],
  };

  /* ---------- 게임 상태 ---------- */
  function newGame() {
    return {
      day: 1, gold: 6, rep: 10, maxRep: 10,
      roster: [],            // {id,key,star,cell:null|[row,col]}
      relics: [],
      nextId: 1,
      snack: false,
      phase: 'draft',
      draftsLeft: 3,         // 오늘 남은 채용 횟수 (첫날은 3명으로 시작)
      wave: null,
      stats: { kills: 0, leaked: 0, hires: 0 },
      endless: false,
    };
  }

  function relicMods(G) {
    const m = { hp: 0, atk: 0, spd: 0, cd: 0, range: 0, gold: 0, regen: 0, stunStart: 0, slots: 0, bench: 0, maxRep: 0, repHeal: 0 };
    G.relics.forEach(k => { const r = RELICS[k].mod; for (const p in r) m[p] += r[p]; });
    return m;
  }
  function boardLimit(G) { return Math.min(9, 3 + Math.floor((G.day - 1) / 2) + relicMods(G).slots); }
  function benchMax(G) { return 5 + relicMods(G).bench; }
  function rosterCap(G) { return boardLimit(G) + benchMax(G); }
  function boardUnits(G) { return G.roster.filter(u => u.cell); }
  function benchUnits(G) { return G.roster.filter(u => !u.cell); }
  function unitAt(G, r, c) { return G.roster.find(u => u.cell && u.cell[0] === r && u.cell[1] === c) || null; }

  function synergyInfo(G) {
    const keys = new Set(boardUnits(G).map(u => u.key));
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
    if (G.snack) m.atk += 0.15;
    const mg = boardUnits(G).filter(u => u.key === 'manager');
    m.aura = mg.reduce((a, u) => a + 0.10 + 0.05 * (u.star - 1), 0);
    return m;
  }

  /* ---------- 채용 / 승진 / 퇴사 / 배치 ---------- */
  function draftOptions(G, n) {
    n = n || 3;
    const w = (k) => {
      const r = UNITS[k].rar;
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
  function relicOptions(G, n) {
    const keys = Object.keys(RELICS).filter(k => !G.relics.includes(k));
    const res = [];
    while (res.length < (n || 3) && keys.length) res.push(keys.splice(Math.floor(rnd() * keys.length), 1)[0]);
    return res;
  }

  function canHire(G, key) {
    if (G.roster.some(u => u.key === key && u.star < 3)) return true;   // 승진 가능
    return G.roster.length < rosterCap(G);
  }
  function hire(G, key) {
    const ex = G.roster.filter(u => u.key === key && u.star < 3).sort((a, b) => a.star - b.star)[0];
    G.stats.hires++;
    if (ex) { ex.star++; return { ok: true, merged: ex }; }
    if (G.roster.length >= rosterCap(G)) return { ok: false };
    const u = { id: G.nextId++, key, star: 1, cell: null };
    G.roster.push(u);
    if (boardUnits(G).length < boardLimit(G)) autoPlaceOne(G, u);
    return { ok: true, unit: u };
  }
  function sell(G, id) {
    const i = G.roster.findIndex(u => u.id === id);
    if (i < 0) return 0;
    const g = 1 + G.roster[i].star; G.roster.splice(i, 1); G.gold += g; return g;
  }

  function autoPlaceOne(G, u) {
    const pref = UNITS[u.key].pref;
    let best = null, bs = -1e9;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      if (unitAt(G, r, c)) continue;
      const rowCount = boardUnits(G).filter(x => x.cell[0] === r).length;
      const s = -Math.abs(c - pref) * 10 - rowCount * 3 + (r === 1 ? 0.5 : 0) + rnd() * 0.1;
      if (s > bs) { bs = s; best = [r, c]; }
    }
    if (best) u.cell = best;
  }
  // 전체 자동 배치: 강한 순으로 칸 수만큼 올리고 열/행을 고르게 분산
  function autoArrange(G) {
    G.roster.forEach(u => u.cell = null);
    const lim = boardLimit(G);
    const order = G.roster.slice().sort((a, b) => (b.star - a.star) || (UNITS[b.key].rar - UNITS[a.key].rar));
    // 시너지 폭이 넓어지도록: 같은 종류가 이미 있으면 뒤로
    const seen = new Set(), first = [], rest = [];
    order.forEach(u => { (seen.has(u.key) ? rest : first).push(u); seen.add(u.key); });
    first.concat(rest).slice(0, lim).forEach(u => autoPlaceOne(G, u));
  }
  function moveUnit(G, id, r, c) {
    const u = G.roster.find(x => x.id === id); if (!u) return false;
    const other = unitAt(G, r, c);
    if (other && other.id === u.id) return false;
    if (!u.cell && !other && boardUnits(G).length >= boardLimit(G)) return false;   // 자리 초과
    const from = u.cell;
    if (other) other.cell = from ? from.slice() : null;
    u.cell = [r, c];
    return true;
  }
  function benchUnit(G, id) { const u = G.roster.find(x => x.id === id); if (u) u.cell = null; }

  /* ---------- 민원 웨이브 생성 ---------- */
  function enemyScale(day) { return { hp: 1 + 0.14 * (day - 1) + (day > FINAL_DAY ? 0.12 * (day - FINAL_DAY) : 0), atk: 1 + 0.08 * (day - 1) }; }
  function makeWave(day) {
    const types = ['noise'];
    if (day >= 2) types.push('parcel', 'parking');
    if (day >= 3) types.push('leak');
    if (day >= 4) types.push('call');
    const isBoss = day % 4 === 0;
    let budget = (26 + 17 * day) * (isBoss ? 0.7 : 1);
    const list = [];
    while (true) {
      const opts = types.filter(t => ENEMIES[t].cost <= budget);
      if (!opts.length) break;
      const t = pick(opts); list.push(t); budget -= ENEMIES[t].cost;
    }
    const span = 18 + day * 1.5;
    const sp = list.map(type => ({ t: 1.5 + rnd() * span, type, row: ri(0, 2) }));
    if (isBoss) sp.push({ t: 3, type: BOSS_ORDER[(day / 4 - 1) % 3], row: 1 });
    sp.sort((a, b) => a.t - b.t);
    return sp;
  }
  function waveSummary(wave) {
    const c = {}; wave.forEach(s => c[s.type] = (c[s.type] || 0) + 1);
    return Object.keys(c).map(t => ({ type: t, n: c[t] }));
  }

  /* ---------- 전투 시뮬레이션 ---------- */
  function createBattle(G) {
    const mods = calcMods(G);
    const B = {
      t: 0, day: G.day, over: null, rep: G.rep, goldLost: 0,
      units: [], enemies: [], queue: G.wave.map(s => Object.assign({}, s)),
      fx: [], beams: [], puffs: [], nextE: 1, kills: 0, leaked: 0, mods,
      regenT: 5, log: [], quip: [],
    };
    boardUnits(G).forEach(ru => {
      const d = UNITS[ru.key], m = Math.pow(1.7, ru.star - 1);
      const hp = d.hp * m * (1 + mods.hp);
      const u = {
        id: ru.id, key: ru.key, star: ru.star, row: ru.cell[0], col: ru.cell[1],
        x: COLX[ru.cell[1]], y: LANES[ru.cell[0]],
        hp, maxHp: hp,
        atk: d.atk * m * (1 + mods.atk + (ru.key === 'manager' ? 0 : mods.aura)),
        itv: d.itv, range: d.range * (1 + mods.range),
        spdMul: 1 + mods.spd, t: rnd() * 0.4,
        cdMax: d.cd ? Math.max(1.5, d.cd * (1 - mods.cd)) : 0, cd: 0,
        shield: 0, shieldT: 0, buffT: 0, kills: 0, flash: 0, anim: 0, dead: false, bob: rnd() * 6,
      };
      u.cd = u.cdMax * 0.5;
      B.units.push(u);
    });
    if (mods.stunStart) B.stunAll = mods.stunStart;
    return B;
  }

  function spawnEnemy(B, type, row, x, noQueue) {
    const d = ENEMIES[type], sc = enemyScale(B.day);
    const hp = d.hp * sc.hp;
    const e = {
      id: B.nextE++, type, row, x: x == null ? W + 30 : x, y: LANES[row] + ri(-12, 12),
      hp, maxHp: hp, spd: d.spd * (0.92 + rnd() * 0.16), atk: d.atk * sc.atk, itv: d.itv,
      t: rnd() * d.itv, reach: d.reach, range: d.range || 0, slow: 1, slowT: 0, stunT: B.stunAll || 0,
      weakT: 0, summonT: d.summonT || 0, flash: 0, anim: 0, dead: false, bob: rnd() * 6,
    };
    B.enemies.push(e);
    if (d.boss || (rnd() < 0.25 && QUIPS[type])) B.quip.push({ type, text: pick(QUIPS[type]) });
    return e;
  }

  function addFx(B, x, y, text, col) { B.fx.push({ x, y, text, col: col || '#fff', t: 0 }); }
  function beam(B, x1, y1, x2, y2, col) { B.beams.push({ x1, y1, x2, y2, col: col || '#ffe08a', t: 0 }); }

  function hitEnemy(B, e, dmg, src) {
    if (e.dead) return;
    e.hp -= dmg; e.flash = 0.1;
    addFx(B, e.x, e.y - 30, String(Math.round(dmg)), '#fff3b0');
    if (e.hp <= 0) killEnemy(B, e, src);
  }
  function killEnemy(B, e, src) {
    e.dead = true; B.kills++; B.puffs.push({ x: e.x, y: e.y, t: 0, big: !!ENEMIES[e.type].boss });
    if (src) { src.kills++; if (src.key === 'rookie') src.atk += 0.7 * Math.pow(1.7, src.star - 1); }
    const d = ENEMIES[e.type];
    if (d.split) for (let i = 0; i < 2; i++) { const s = spawnEnemy(B, d.split, e.row, e.x + (i ? 18 : -18), true); s.y = e.y + (i ? 10 : -10); }
  }
  function hurtUnit(B, u, dmg) {
    if (u.dead) return;
    if (u.shield > 0) { const a = Math.min(u.shield, dmg); u.shield -= a; dmg -= a; }
    if (dmg > 0) { u.hp -= dmg; u.flash = 0.1; addFx(B, u.x, u.y - 36, '-' + Math.round(dmg), '#ff9a9a'); }
    if (u.hp <= 0) { u.dead = true; addFx(B, u.x, u.y - 40, '퇴근…', '#cfd8ff'); }
  }

  const alive = (arr) => arr.filter(x => !x.dead);

  function castSkill(B, u) {
    const E = alive(B.enemies), A = alive(B.units);
    const near = (cx, cy, r) => E.filter(e => Math.hypot(e.x - cx, e.y - cy) <= r);
    const m = Math.pow(1.7, u.star - 1);
    switch (u.key) {
      case 'guard': {
        if (!E.some(e => e.x < u.x + 330)) return false;
        u.shield = u.maxHp * 0.4; u.shieldT = 5; addFx(B, u.x, u.y - 50, '🛡️', '#fff'); return true;
      }
      case 'cleaner': {
        const t = near(u.x, u.y, 100); if (!t.length) return false;
        t.forEach(e => { hitEnemy(B, e, u.atk * 2.2, u); e.slow = 0.6; e.slowT = 2; });
        addFx(B, u.x + 40, u.y - 50, '🫧', '#fff'); return true;
      }
      case 'fix': {
        const hurt = A.filter(a => a.hp < a.maxHp * 0.85).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!hurt) return false;
        const h = 30 * m; hurt.hp = Math.min(hurt.maxHp, hurt.hp + h);
        addFx(B, hurt.x, hurt.y - 45, '+' + Math.round(h), '#9dffb0'); beam(B, u.x, u.y, hurt.x, hurt.y, '#9dffb0'); return true;
      }
      case 'elec': {
        const t = near(u.x, u.y, u.range).sort((a, b) => a.x - b.x).slice(0, 3); if (!t.length) return false;
        t.forEach(e => { beam(B, u.x, u.y, e.x, e.y, '#7ad7ff'); hitEnemy(B, e, u.atk * 2.0, u); }); return true;
      }
      case 'safety': {
        const f = near(u.x, u.y, u.range + 120).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        near(f.x, f.y, 140).forEach(e => { e.slow = 0.5; e.slowT = 3; hitEnemy(B, e, u.atk * 0.6, u); });
        beam(B, u.x, u.y, f.x, f.y, '#ffffff'); addFx(B, f.x, f.y - 50, '💨', '#fff'); return true;
      }
      case 'accountant': {
        if (!E.length) return false;
        A.forEach(a => { a.buffT = 4; }); addFx(B, u.x, u.y - 50, '💰 속도↑', '#ffe08a'); return true;
      }
      case 'manager': {
        const front = E.filter(e => e.x < 700); if (front.length < 2) return false;
        const d = 1.5 + 0.3 * (u.star - 1);
        E.forEach(e => { e.stunT = Math.max(e.stunT, d); }); addFx(B, u.x, u.y - 55, '✋ 잠깐!', '#fff'); return true;
      }
      case 'counselor': {
        const f = near(u.x, u.y, u.range + 60).sort((a, b) => a.x - b.x)[0]; if (!f) return false;
        near(f.x, f.y, 150).forEach(e => { e.weakT = 4; }); beam(B, u.x, u.y, f.x, f.y, '#ffb3e6');
        addFx(B, f.x, f.y - 50, '💗', '#fff'); return true;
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
    while (B.queue.length && B.queue[0].t <= B.t) { const s = B.queue.shift(); spawnEnemy(B, s.type, s.row); }
    B.stunAll = 0;
    // 에어컨 회복
    if (B.mods.regen) { B.regenT -= dt; if (B.regenT <= 0) { B.regenT = 5; alive(B.units).forEach(u => { u.hp = Math.min(u.maxHp, u.hp + B.mods.regen); }); } }

    const E = alive(B.enemies);
    // 직원
    alive(B.units).forEach(u => {
      u.flash = Math.max(0, u.flash - dt); u.anim = Math.max(0, u.anim - dt);
      if (u.shieldT > 0) { u.shieldT -= dt; if (u.shieldT <= 0) u.shield = 0; }
      if (u.buffT > 0) u.buffT -= dt;
      const sp = u.spdMul * (u.buffT > 0 ? 1.25 : 1);
      u.t -= dt * sp;
      if (u.cdMax) { u.cd -= dt; if (u.cd <= 0 && castSkill(B, u)) u.cd = u.cdMax; else if (u.cd <= 0) u.cd = 0.4; }
      if (u.t <= 0) {
        let tg = null, bx = 1e9;
        E.forEach(e => { if (!e.dead && e.x < bx && Math.hypot(e.x - u.x, e.y - u.y) <= u.range + 6) { tg = e; bx = e.x; } });
        if (tg) {
          u.t = u.itv; u.anim = 0.2;
          if (u.range > 70) beam(B, u.x, u.y - 6, tg.x, tg.y, '#ffe9a8');
          hitEnemy(B, tg, u.atk, u);
          if (u.key === 'elec') {
            const t2 = E.find(e => !e.dead && e !== tg && Math.hypot(e.x - tg.x, e.y - tg.y) < 130);
            if (t2) { beam(B, tg.x, tg.y, t2.x, t2.y, '#7ad7ff'); hitEnemy(B, t2, u.atk * 0.6, u); }
          }
        } else u.t = 0;
      }
    });

    // 민원
    const U = alive(B.units);
    E.forEach(e => {
      if (e.dead) return;
      const d = ENEMIES[e.type];
      e.flash = Math.max(0, e.flash - dt); e.anim = Math.max(0, e.anim - dt);
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 1; }
      if (e.weakT > 0) e.weakT -= dt;
      if (e.stunT > 0) { e.stunT -= dt; return; }
      if (d.summon) { e.summonT -= dt; if (e.summonT <= 0) { e.summonT = d.summonT; const r = ri(0, 2); spawnEnemy(B, d.summon, r, e.x - 10); } }
      e.t -= dt;
      const row = U.filter(u => !u.dead && u.row === e.row && u.x <= e.x);
      let blocker = null; row.forEach(u => { if (!blocker || u.x > blocker.x) blocker = u; });
      let target = null;
      if (blocker) {
        const dist = e.x - blocker.x;
        if (e.range ? dist <= e.range : dist <= e.reach) target = blocker;
      }
      if (target) {
        if (e.t <= 0) { e.t = e.itv; e.anim = 0.22; hurtUnit(B, target, e.atk * (e.weakT > 0 ? 0.6 : 1)); if (e.range) beam(B, e.x, e.y, target.x, target.y, '#ff9a9a'); }
      } else {
        e.x -= e.spd * e.slow * dt;
        if (e.x <= DOORX) {
          e.dead = true; B.leaked++;
          B.rep -= d.leak; addFx(B, DOORX + 20, e.y - 20, '평판 -' + d.leak, '#ff6b6b');
          if (d.steal) { B.goldLost += d.steal; addFx(B, DOORX + 20, e.y - 44, '-' + d.steal + '💰', '#ffd36b'); }
        }
      }
    });
    B.enemies = B.enemies.filter(e => !e.dead);

    B.fx.forEach(f => { f.t += dt; f.y -= 18 * dt; }); B.fx = B.fx.filter(f => f.t < 0.9);
    B.beams.forEach(b => b.t += dt); B.beams = B.beams.filter(b => b.t < 0.12);
    B.puffs.forEach(p => p.t += dt); B.puffs = B.puffs.filter(p => p.t < 0.45);

    if (B.rep <= 0) B.over = 'lose';
    else if (!B.queue.length && !B.enemies.length) B.over = 'win';
    else if (B.t > 240) B.over = 'lose';
  }

  /* ---------- 하루 정산 ---------- */
  function applyDayResult(G, B) {
    const mods = calcMods(G);
    G.stats.kills += B.kills; G.stats.leaked += B.leaked;
    G.snack = false;
    G.gold = Math.max(0, G.gold - B.goldLost);
    G.rep = Math.min(G.maxRep, Math.max(0, B.rep));
    if (B.over !== 'win') return { win: false };
    const acc = boardUnits(G).filter(u => u.key === 'accountant').length;
    const reward = 4 + Math.ceil(G.day / 2) + (mods.gold || 0) + acc;
    G.gold += reward;
    const heal = 1 + (mods.repHeal || 0);
    G.rep = Math.min(G.maxRep, G.rep + heal);
    return { win: true, reward, heal };
  }
  function recomputeMaxRep(G) { G.maxRep = 10 + relicMods(G).maxRep; }
  function nextDay(G) {
    G.day++; G.draftsLeft = 1; G.phase = 'draft'; G.wave = makeWave(G.day);
  }
  function startRun(G) { G.wave = makeWave(G.day); }

  const api = {
    W, H, LANES, COLX, DOORX, CELLW, CELLH, FINAL_DAY, UNITS, SYNERGY, RELICS, ENEMIES, QUIPS,
    setSeed, newGame, relicMods, boardLimit, benchMax, rosterCap, boardUnits, benchUnits, unitAt,
    synergyInfo, calcMods, draftOptions, relicOptions, canHire, hire, sell, autoArrange, autoPlaceOne,
    moveUnit, benchUnit, makeWave, waveSummary, createBattle, stepBattle, applyDayResult,
    recomputeMaxRep, nextDay, startRun,
  };
  root.MW = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
