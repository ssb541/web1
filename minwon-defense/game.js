/* ==========================================================================
 * 민원 방어대 - 화면/조작 (game.js)
 * ========================================================================== */
(function () {
  'use strict';
  const M = window.MW;
  const { W, H, LANES, ZONE, DOORX, UNITS, ENEMIES, RELICS, SYNERGY } = M;
  const $ = (id) => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  // 폰처럼 좁은 화면에서는 판 쪽을 확대해서 보여줍니다 (오른쪽 일부와 위아래 여백을 잘라냄)
  let VIEW = { w: 960, h: 540, oy: 0 };
  function applyView() {
    const narrow = window.innerWidth < 600;
    VIEW = narrow ? { w: 600, h: 470, oy: 70 } : { w: 960, h: 540, oy: 0 };
    fitRes(true);
  }
  // 화면 해상도: 실제 보이는 크기(×기기 배율)에 맞춰 캔버스 픽셀 수를 키워 또렷하게 그립니다
  let RS = 1, BG = null, BGth = 0;   // BGth: 현재 배경 테마(단지별)
  function fitRes(force) {
    const cssW = cv.clientWidth || VIEW.w, dpr = Math.min(2, window.devicePixelRatio || 1);
    const want = Math.max(1, Math.min(2.5, Math.round(cssW * dpr / VIEW.w * 4) / 4));
    const cw = Math.round(VIEW.w * want), ch = Math.round(VIEW.h * want);
    if (!force && want === RS && cv.width === cw) return;
    RS = want; cv.width = cw; cv.height = ch;
    BG = ART.makeBackground(W, H, LANES, null, DOORX, RS, BGth);
  }
  applyView(); window.addEventListener('resize', applyView);
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  const params = new URLSearchParams(location.search);
  if (params.get('seed')) M.setSeed(Number(params.get('seed')));

  let G = null, B = null, sel = null, speed = 1, acc = 0, last = 0, tickerAt = 0, lastQuip = '', side = null, wasDaily = false, paused = false;
  const todayStr = () => { const d = new Date(); return String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
  // 저장소가 막힌 환경에서도 게임이 켜지도록 안전하게 감쌉니다
  const mem = {};
  const store = {
    get(k) { try { const v = localStorage.getItem(k); return v == null ? (mem[k] || null) : v; } catch (e) { return mem[k] || null; } },
    set(k, v) { mem[k] = String(v); try { localStorage.setItem(k, String(v)); } catch (e) { /* 무시 */ } },
  };
  let muted = store.get('mw_mute') === '1';
  const best = () => Number(store.get('mw_best') || 0);
  const wins = () => Number(store.get('mw_wins') || 0);

  /* ---------------- 소리 ---------------- */
  // 효과음·BGM 은 sound.js(Web Audio 신스)가 담당합니다. 음소거 버튼과 연동됩니다
  const sfx = (kind) => { try { SND.play(kind); } catch (e) { /* 무시 */ } };
  SND.setMuted(muted);

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 1800);
  }

  /* ---------------- 초상화 (카드용 작은 그림) ---------------- */
  const portraits = {};
  function portrait(kind, key, star) {
    const id = kind + key + (star || ''); if (portraits[id]) return portraits[id];
    const isP = kind === 'p';
    const w = isP ? 80 : 72, h = isP ? 96 : 72;
    let cvs = ART.portraitCanvas(kind, key, w, h, star);      // 픽셀 도트 PNG (로드 완료 시)
    if (!cvs) {
      cvs = document.createElement('canvas'); cvs.width = w; cvs.height = h;
      const c = cvs.getContext('2d');
      if (isP) ART.person(c, key, 40, 52, 1.2, { seed: 1 }); else ART.enemy(c, key, 36, 38, key.startsWith('boss') ? 50 : 40, 1.2, { moving: false });
    }
    const url = cvs.toDataURL();
    if (ART.spritesReady && ART.spritesReady()) portraits[id] = url;   // 스프라이트 로드 전엔 캐시하지 않음
    return url;
  }
  const pImg = (key, cls, star) => `<img class="${cls || 'pt'}" alt="" src="${portrait('p', key, star)}">`;
  const eImg = (key, cls) => `<img class="${cls || 'pe'}" alt="" src="${portrait('e', key)}">`;

  /* ---------------- 모달 ---------------- */
  const modal = $('modal'), box = $('modalBox');
  function openModal(html, cls) { box.className = 'box' + (cls ? ' ' + cls : ''); box.innerHTML = html; modal.hidden = false; box.scrollTop = 0; }
  function closeModal() { modal.hidden = true; box.innerHTML = ''; box.className = 'box'; }
  const stars = (n) => '★'.repeat(n);
  const tagHtml = (tags) => tags.map(t => `<span>${t}</span>`).join('');
  const RAR = ['', '일반', '숙련', '에이스'];

  function unitCardHtml(key, extra) {
    const d = UNITS[key];
    return `${pImg(key, 'pt big')}<span class="nm">${d.name}</span>
      <span class="tg">${tagHtml(d.tags)}</span><span class="rar">${RAR[d.rar]} · ${d.skill}</span>
      <span class="ds">${d.desc}</span>${extra || ''}`;
  }

  /* ---------------- 흐름 ---------------- */
  // 첫 화면: 제목 + 한 줄 소개 + 기록 + 큰 시작 버튼만. 설명은 '❓ 방법'에서
  const campMax = () => Number(store.get('mw_campmax') || 0);   // 지금까지 클리어한 최고 단지 수 (직원 해금 표시에 사용)
  function showTitle() {
    openModal(`
      <div class="title-art">🏢🛡️</div>
      <h2 class="center">민원 방어대</h2>
      <p class="sub center">직원을 뽑아 배치하고 민원을 막아내자!</p>
      <p class="titleBest">최고 기록 <b>${best() ? best() + '일차' : '없음'}</b> · 클리어 <b>${wins()}회</b></p>
      <p class="regionLine">⛰️ <b>강원</b> 100~500세대 ${campMax() >= 5 ? '✅ 정복' : campMax() > 0 ? '· ' + campMax() + '단지 클리어' : ''}  ·  🌾 충청 600~1000세대 🔒 곧 오픈</p>
      <div class="row"><button class="btn go" id="mStart">🗺 스테이지 선택</button></div>
      <div class="titleRow">
        <button class="btn tbtn" id="mDaily" title="오늘의 당직 ${todayStr()}">📅 오늘의 당직</button>
        <button class="btn tbtn" id="mDex">📖 도감</button>
        <button class="btn tbtn" id="mHub">🏆 랭킹</button>
        <button class="btn tbtn" id="mHelp">❓ 방법</button>
      </div>`, 'title');
    $('mStart').onclick = () => { sfx('start'); showLobby(); };
    $('mDaily').onclick = () => { sfx('start'); startRun({ daily: todayStr() }); };
    $('mDex').onclick = () => window.MWX && MWX.openCodex(showTitle);
    $('mHub').onclick = () => window.MWX && MWX.openHub(showTitle);
    $('mHelp').onclick = () => { sfx('click'); showHelp(showTitle); };
  }

  /* ---------------- 로비: 챕터 · 스테이지 선택, 영구 강화 ---------------- */
  const metaDef = () => ({ pts: 0, up: { gold: 0, atk: 0, hp: 0, merge: 0 }, stars: [0, 0, 0, 0, 0] });
  function meta() {
    try { const m = JSON.parse(store.get('mw_meta') || 'null'); if (m && m.up) { const d = metaDef(); return Object.assign(d, m, { up: Object.assign(d.up, m.up), stars: (m.stars || d.stars).slice() }); } } catch (e) { /* 무시 */ }
    return metaDef();
  }
  const saveMeta = (m) => store.set('mw_meta', JSON.stringify(m));
  function addPts(n, si, stars) { const m = meta(); m.pts += n; if (si != null) m.stars[si] = Math.max(m.stars[si] || 0, stars || 0); saveMeta(m); return m; }
  const starRow = (n) => '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i>';
  function goLobby() { selItem = null; mergeFrom = null; G = null; B = null; sel = null; paused = false; side = null; closeModal(); resetHud(); showLobby(); }
  function showLobby() {
    const m = meta(), cm = campMax(), regs = M.REGIONS, stages = regs[0].stages;
    openModal(`
      <div class="lobbyTop"><h2>🗺 스테이지 선택</h2><div class="ptsBadge">🏅 관리비 포인트 <b>${m.pts}</b></div></div>
      <div class="chapTabs">
        <div class="chap on"><b>Ch.1</b> ${regs[0].emoji} ${regs[0].name} · 100~500세대</div>
        <div class="chap lock"><b>Ch.2</b> ${regs[1].emoji} ${regs[1].name} · 600~1000세대 <span>🔒 예정</span></div>
      </div>
      <div class="stages">${stages.map((st, i) => {
        const open = i <= cm, done = i < cm;
        return `<button class="stg ${open ? '' : 'lock'} ${done ? 'done' : ''}" data-si="${i}" ${open ? '' : 'disabled'}>
          <span class="stgNo">${st.homes}</span><span class="stgEm">${open ? st.emoji : '🔒'}</span>
          <b>${st.name}</b><small>${open ? st.desc : '앞 단지를 클리어하면 열려요'}</small>
          <span class="stgStar">${open ? starRow(m.stars[i] || 0) : ''}</span></button>`;
      }).join('')}</div>
      <p class="sub center">단지를 선택하면 그 단지부터 10일간 근무해요. 클리어하면 <b>관리비 포인트</b>를 받아 아래 영구 강화에 쓸 수 있어요.</p>
      <div class="row"><button class="btn go" id="mUp">🛠 영구 강화</button><button class="btn" id="mLobbyBack">← 타이틀</button></div>`, 'lobby');
    box.querySelectorAll('.stg').forEach(b => b.onclick = () => { sfx('start'); startRun({ stage: Number(b.dataset.si) }); });
    $('mUp').onclick = () => { sfx('click'); showUpgrades(); };
    $('mLobbyBack').onclick = () => { sfx('click'); showTitle(); };
  }
  function showUpgrades() {
    const m = meta();
    openModal(`
      <div class="lobbyTop"><h2>🛠 영구 강화</h2><div class="ptsBadge">🏅 <b>${m.pts}</b> 포인트</div></div>
      <p class="sub">모든 캠페인에 적용돼요. 포인트는 단지 클리어(별 많을수록↑)와 근무 일수로 모입니다.</p>
      <div class="ups">${Object.keys(M.META_UP).map(k => {
        const u = M.META_UP[k], lv = m.up[k] || 0, max = lv >= M.META_MAX, cost = M.metaCost(lv);
        return `<div class="up"><span class="em">${u.emoji}</span><div class="ut"><b>${u.name}</b><small>${u.text}</small><div class="pips">${'<i class="on"></i>'.repeat(lv)}${'<i></i>'.repeat(M.META_MAX - lv)}</div></div>
          <button class="btn ${max ? '' : 'go'}" data-k="${k}" ${max || m.pts < cost ? 'disabled' : ''}>${max ? '최대' : cost + '🏅'}</button></div>`;
      }).join('')}</div>
      <div class="row"><button class="btn" id="mUpBack">← 스테이지 선택</button></div>`, 'lobby');
    box.querySelectorAll('.up .btn').forEach(b => b.onclick = () => {
      const mm = meta(), k = b.dataset.k, lv = mm.up[k] || 0, cost = M.metaCost(lv);
      if (lv >= M.META_MAX || mm.pts < cost) return;
      mm.pts -= cost; mm.up[k] = lv + 1; saveMeta(mm); sfx('gold'); showUpgrades();
    });
    $('mUpBack').onclick = () => { sfx('click'); showLobby(); };
  }

  function startRun(opts) {
    opts = opts || {};
    if (opts.daily) { M.setSeed(Number(opts.daily)); wasDaily = true; }
    else if (wasDaily) { M.setSeed(params.get('seed') ? Number(params.get('seed')) : null); wasDaily = false; }
    G = opts.daily ? M.newGame() : M.newCampaign(meta().up, opts.stage || 0); if (opts.daily) G.dailySeed = String(opts.daily);
    M.startRun(G); B = null; sel = null; selItem = null; mergeFrom = null; paid = {}; side = null; paused = false; acc = 0; snapDay = null; ckpts = {};
    closeModal(); refresh(); if (G.camp) showStageIntro(); else beginDraft();
  }

  // 포기하고 타이틀로 (오늘의 당직도 새로고침 없이 다시 할 수 있음)
  function resetHud() {
    $('hDay').textContent = '캠페인';
    $('hGold').textContent = '0';
    $('repFill').style.width = '100%'; $('repText').textContent = '10 / 10';
    $('relicRow').innerHTML = ''; $('syn').innerHTML = ''; $('combos').innerHTML = '';
    $('bench').innerHTML = ''; $('benchCount').textContent = ''; $('forecast').innerHTML = '';
    $('info').innerHTML = ''; $('actions').classList.remove('inBattle');
    $('bPause').textContent = '⏸'; $('bPause').classList.remove('on'); $('bPause').disabled = true;
    ['bAuto', 'bShop', 'bMore', 'bSlot', 'bGo', 'bSk0', 'bSk1'].forEach(id => { const el = $(id); if (el) el.disabled = true; });
  }
  function goTitle() {
    selItem = null; mergeFrom = null; side = null; B = null; sel = null; paused = false; G = null;
    closeModal(); resetHud(); showTitle();
  }
  function togglePause() {
    if (!G || G.phase !== 'battle') { toast('근무 중에만 일시정지할 수 있어요'); return; }
    paused = !paused;
    $('bPause').textContent = paused ? '▶' : '⏸';
    $('bPause').classList.toggle('on', paused);
    toast(paused ? '⏸ 일시정지 — 다시 누르면 이어서 해요' : '▶ 이어서 근무합니다');
  }
  function askQuit() {
    if (!G) { goTitle(); return; }
    const inRun = G.phase !== 'over';
    openModal(`<h2>🏠 타이틀로 돌아갈까요?</h2>
      <p class="sub">${inRun ? '지금 나가면 이번 판은 저장되지 않아요. (오늘의 당직은 다시 도전할 수 있어요)' : '오늘의 당직·게임 시작을 처음부터 다시 고를 수 있어요.'}</p>
      <div class="row"><button class="btn go" id="qYes">네, 타이틀로</button><button class="btn" id="qNo">계속 하기</button></div>`);
    $('qYes').onclick = () => { sfx('click'); goTitle(); };
    $('qNo').onclick = () => { closeModal(); };
  }

  function beginDraft() {
    G.phase = 'draft'; refresh();
    if (G.draftsLeft > 0) showEnvelopes('draft');
    else enterPrep();
  }

  /* ---------------- 블라인드 서류 봉투 (직원 · 비품 · 공문) ---------------- */
  // mode: 'draft'(날마다 채용 기회 / 추가면접) · 'reward'(전투 종료 보상)
  function envFace(e) {
    if (e.type === 'staff') { const d = UNITS[e.key]; return `${pImg(e.key, 'pt')}<b>${d.name}</b><small>${d.skill}</small><span class="envTag">직원</span>`; }
    if (e.type === 'item') { const x = M.ITEMS[e.key]; return `<span class="em">${x.emoji}</span><b>${x.name}</b><small>${x.desc}</small><span class="envTag">비품</span>`; }
    const m = M.MEMOS.find(q => q.id === e.id); return `<span class="em">${m.emoji}</span><b>${m.name}</b><small>${M.memoText(G, e.id)}</small><span class="envTag">공문</span>`;
  }
  function envDone(mode) {
    closeModal();
    if (mode === 'draft') { G.draftsLeft--; G.rr = 0; if (G.draftsLeft > 0) showEnvelopes('draft'); else enterPrep(); }
    else afterRelic();
  }
  function showEnvelopes(mode, keepRR) {
    if (mode === 'reward' && !keepRR) G.rr = 0;
    const opts = M.envelopeOptions(G, 3), left = mode === 'draft' ? G.draftsLeft : 1, rc = M.envRerollCost(G);
    let picked = false;
    openModal(`<h2>📨 서류 봉투를 고르세요</h2>
      <p class="sub center">${mode === 'reward' ? '오늘 근무 보상! ' : ''}봉투 3개 중 <b>1개</b> — 열기 전에는 직원·비품·공문 중 무엇인지 알 수 없어요${left > 1 ? ` · 남은 선택 <b>${left}</b>회` : ''}</p>
      <div class="envs">${opts.map((e, i) => `<button class="env" data-i="${i}"><div class="envIn"><div class="envBack"><span class="envIcon">📨</span><b>???</b><small>봉투 ${i + 1}</small></div><div class="envFront">${envFace(e)}</div></div></button>`).join('')}</div>
      <div class="envNote" id="envNote">&nbsp;</div>
      <div class="row" id="envBtns"><button class="btn" id="eRe" ${G.gold < rc ? 'disabled' : ''}>🔄 새로고침 (${rc}💰)</button><button class="btn" id="eSkip">⏭ 다음으로 넘기기 (+2💰)</button></div>`, 'envbox');
    box.querySelectorAll('.env').forEach(b => b.onclick = () => {
      if (picked) return; picked = true;
      const i = Number(b.dataset.i), e = opts[i], res = M.openEnvelope(G, e);
      box.querySelectorAll('.env').forEach(x => { x.classList.add(x === b ? 'open' : 'peek'); });
      sfx(e.type === 'staff' ? 'hire' : e.type === 'item' ? 'card' : e.id === 'bonus' ? 'gold' : 'win');
      $('envNote').innerHTML = res.full ? `${e.type === 'staff' ? '대기석이' : '비품 슬롯이'} 가득 차서 <b>+${res.gold}💰</b>으로 바꿔 드렸어요` :
        e.type === 'staff' ? `<b>${UNITS[e.key].name}</b> 입사! ${res.unit.pos ? '자동으로 배치했어요' : '대기석에서 기다려요'}` :
        e.type === 'item' ? `<b>${M.ITEMS[e.key].name}</b> 획득! 비품 슬롯의 아이템을 직원에게 끌어다 장착하세요` :
        e.id === 'bonus' ? `<b>+${res.v}💰</b> 받았어요` : `평판 <b>+${res.v}</b> 회복`;
      $('envBtns').innerHTML = `<button class="btn go" id="eOk">${mode === 'draft' && left > 1 ? '다음 봉투 ▶' : '확인 ▶'}</button>`;
      $('eOk').onclick = () => { sfx('click'); envDone(mode); };
      refresh();
    });
    $('eRe').onclick = () => { if (picked || G.gold < rc) return; G.gold -= rc; G.rr = (G.rr || 0) + 1; sfx('click'); refresh(); showEnvelopes(mode, true); };
    $('eSkip').onclick = () => { if (picked) return; G.gold += 2; sfx('gold'); refresh(); envDone(mode); };
  }
  function afterPick() { G.rr = 0; if (G.draftsLeft > 0) showEnvelopes('draft'); else enterPrep(); }

  function enterPrep() {
    G.phase = 'prep'; sel = null; refresh();
  }

  let snapDay = null, ckpts = {};
  function restoreFrom(snap) {
    G = JSON.parse(JSON.stringify(snap)); G.phase = 'prep'; B = null; sel = null; selItem = null; mergeFrom = null; side = null; paused = false; acc = 0;
    closeModal(); refresh();
  }
  function startBattle() {
    if (G.phase !== 'prep') return;
    if (!M.boardUnits(G).length) { toast('배치된 직원이 없어요!'); return; }
    sfx('start'); sel = null; paused = false;
    store.set('mw_deck', JSON.stringify(M.deckSnapshot(G)));
    snapDay = JSON.parse(JSON.stringify(G));   // 이 날 시작 상태 (패배 시 '이 날만 다시')
    if (G.day % 5 === 0) ckpts[G.day] = snapDay;   // 5일 단위 체크포인트
    B = M.createBattle(G); acc = 0; G.phase = 'battle';
    $('ticker').innerHTML = '';
    refresh();
  }

  function finishBattle() {
    paused = false; $('bPause').textContent = '⏸'; $('bPause').classList.remove('on');
    if (side) {
      const s = side, bb = B; side = null; G = s.prevG; B = null; sfx(bb.over === 'lose' ? 'lose' : 'win');
      if (G) refresh(); else resetHud();   // 타이틀에서 시작한 레이드·합동 근무가 끝나면 HUD도 원래대로
      s.onEnd(bb); return;
    }
    B.units.forEach(u => { const r = G.roster.find(x => x.id === u.id); if (r) { r.kills = (r.kills || 0) + u.kills; r.dmg = (r.dmg || 0) + (u.dmg || 0); } });
    const res = M.applyDayResult(G, B);
    if (!res.win) {
      G.phase = 'over'; sfx('lose'); refresh();
      const prevBest = best();
      if (G.day > prevBest) store.set('mw_best', String(G.day));
      const lostPts = Math.floor(Math.max(0, G.day - 1 - (G.startStage || 0) * M.STAGE_DAYS) / 3);   // 버틴 날 3일마다 1포인트
      if (G.camp && !G.dailySeed && lostPts > (paid.lose || 0)) { addPts(lostPts - (paid.lose || 0)); paid.lose = lostPts; }
      const cpDay = Object.keys(ckpts).map(Number).filter(d => d < G.day).sort((a, b) => b - a)[0] || 0;
      const renderOver = () => {
      openModal(`
        <div class="title-art">😵</div>
        <h2 class="center">${G.camp ? M.campLabel(G) + '에서' : G.day + '일차에'} 무너졌어요</h2>
        <p class="sub center">평판이 바닥나 관리소가 마비됐습니다…</p>
        <div class="kv"><span>도달한 날</span><b>${G.day}일차</b><span>처리한 민원</span><b>${G.stats.kills}건</b>
          <span>놓친 민원</span><b>${G.stats.leaked}건</b><span>최고 기록</span><b>${Math.max(prevBest, G.day)}일차</b></div>
        ${G.camp && !G.dailySeed && lostPts > 0 ? `<p class="award">🏅 관리비 포인트 <b>+${lostPts}</b> (버틴 날 기준)</p>` : ''}
        <p class="sub center">팁: 같은 직원 둘을 겹쳐 합성하면 ★이 올라요. 비품은 직원에게 끌어다 장착!</p>
        <div class="row">${snapDay ? '<button class="btn go" id="mRetryDay">🔁 이 날만 다시 (' + G.day + '일차)</button>' : ''}${cpDay ? '<button class="btn" id="mRetryCp">📌 ' + cpDay + '일차부터</button>' : ''}<button class="btn" id="mRetry">🆕 처음부터</button></div>
        <div class="row"><button class="btn" id="mJournal">📔 근무 일지</button><button class="btn" id="mLobbyL">🗺 스테이지 선택</button><button class="btn" id="mTitle">🏠 타이틀</button></div>`);
      store.set('mw_deck', JSON.stringify(M.deckSnapshot(G)));
      $('mLobbyL').onclick = () => { sfx('click'); goLobby(); };
      $('mRetry').onclick = () => { sfx('click'); startRun(G.dailySeed ? { daily: G.dailySeed } : undefined); };
      if ($('mRetryDay')) $('mRetryDay').onclick = () => { sfx('click'); restoreFrom(snapDay); };
      if ($('mRetryCp')) $('mRetryCp').onclick = () => { sfx('click'); restoreFrom(ckpts[cpDay]); };
      $('mJournal').onclick = () => window.MWX && MWX.showJournal(G, 'lose', renderOver);
      $('mTitle').onclick = () => { sfx('click'); goTitle(); };
      };
      window.MWX && MWX.saveRun(G, false);
      renderOver();
      return;
    }
    sfx('win'); setTimeout(() => sfx('gold'), 650); refresh();
    const stage = M.stageForDay(G.day);
    openModal(`
      <div class="title-art">🎉</div>
      <h2 class="center">${G.camp ? M.campLabel(G) : G.day + '일차'} 근무 완료!</h2>
      ${G.camp && M.campPos(G).isFinal ? '<p class="sub center">🏆 <b>' + M.campPos(G).st.homes + '세대 단지</b>의 민원을 모두 정리했어요!</p>' : G.camp && M.campPos(G).isMini ? '<p class="sub center">⚔️ 중간 보스를 막아냈어요! 절반 왔습니다</p>' : ''}
      ${B.timeout ? '<p class="sub center">⏰ 근무 시간이 끝나 퇴근했어요 (평판이 남아 있어 클리어 처리)</p>' : ''}
      ${G.endless && G.day % 3 === 0 ? `<p class="sub center">🎖️ <b>${stage}단계</b> 돌파! 다음 보스는 더 강해집니다</p>` : ''}
      <div class="kv"><span>처리한 민원</span><b>${B.kills}건</b><span>놓친 민원</span><b>${B.leaked}건</b>
        <span>일당</span><b>+${res.reward}💰</b><span>평판 회복</span><b>+${res.heal}</b></div>
      <div class="row"><button class="btn go" id="mNext">📨 서류 봉투 고르기 ▶</button><button class="btn" id="mTitle">🏠 타이틀</button></div>`);
    $('mNext').onclick = () => { sfx('click'); showEnvelopes('reward'); };
    $('mTitle').onclick = () => { sfx('click'); goTitle(); };
  }

  function afterRelic() {
    const P = M.campPos(G);
    if (P) {
      if (P.isFinal) {
        const rw = M.stageReward(G); G.lastAward = rw; if (!paid['s' + P.si]) { paid['s' + P.si] = 1; addPts(rw.pts, P.si, rw.stars); } else { rw.pts = 0; }   // 관리비 포인트 정산
        store.set('mw_campmax', String(Math.max(campMax(), Math.min(P.gi + 1, P.reg.stages.length))));
        if (P.si === P.reg.stages.length - 1 && !G.endless) { showCampEnding(P); return; }
        showStageClear(P); return;
      }
      advance(); return;
    }
    if (G.day === M.FINAL_DAY && !G.endless) { showVictory(); return; }
    advance();
  }
  function advance() { M.nextDay(G); B = null; refresh(); if (G.camp && M.campPos(G).local === 1) showStageIntro(); else beginDraft(); }

  /* ---------------- 지역 · 세대수 캠페인 화면 ---------------- */
  // 단지 클리어: 평판 일부 회복 + 특전 3택1 (직원·자리·골드는 그대로 다음 단지로 이어집니다)
  function showStageClear(P) {
    const sc = M.stageClear(G), opts = M.perkOptions(G), next = P.reg.stages[(P.si + 1) % P.reg.stages.length];
    refresh();
    openModal(`
      <div class="title-art">🏆</div>
      <h2 class="center">${P.st.homes}세대 단지 클리어!</h2>
      <p class="sub center">평판 <b>+${sc.heal}</b> 회복 · 직원과 골드는 다음 단지 <b>${next.homes}세대</b>로 그대로 이어져요</p>
      <p class="award">🏅 관리비 포인트 <b>+${(G.lastAward || {}).pts || 0}</b> · 별점 <span class="stgStar">${starRow((G.lastAward || {}).stars || 1)}</span></p>
      <p class="sub center">🎁 단지 클리어 특전 — 한 가지를 고르세요 (이어서 다음 단지로 진행)</p>
      <div class="cards">${opts.map(k => `<button class="card" data-k="${k}"><span class="em">${M.PERKS[k].emoji}</span><span class="nm">${M.PERKS[k].name}</span><span class="ds">${M.PERKS[k].text}</span></button>`).join('')}</div>
      <div class="row"><button class="btn" id="mToLobby">🏠 여기까지 하고 로비로 (포인트는 저장됐어요)</button></div>`);
    $('mToLobby').onclick = () => { sfx('click'); goLobby(); };
    box.querySelectorAll('.card').forEach(b => b.onclick = () => {
      const r = M.applyPerk(G, b.dataset.k); sfx('hire');
      toast(b.dataset.k === 'elite' && r.key ? `${UNITS[r.key].name} 정예 영입!` : `${M.PERKS[b.dataset.k].name} 획득!`);
      closeModal(); refresh(); advance();
    });
  }
  // 새 단지 시작 안내: 단지 이름·환경·보스·새로 면접 풀에 들어온 직원·각성 소식
  function showStageIntro() {
    const P = M.campPos(G); if (!P) { beginDraft(); return; }
    const st = P.st, nu = (st.units || []).filter(k => UNITS[k]);
    const bn = (t) => ENEMIES[t] ? ENEMIES[t].name : '?';
    const aw = P.gi === M.AWAKEN_GI[0] ? '2차 패시브' : P.gi === M.AWAKEN_GI[1] ? '3차 강화 스킬' : '';
    openModal(`
      <div class="title-art">${st.emoji}</div>
      <h2 class="center">${P.reg.name} ${st.homes}세대${P.cycle ? ' ♾️' : ''}</h2>
      <p class="sub center"><b>${st.name}</b> — ${st.desc || ''}</p>
      <div class="kv"><span>기간</span><b>${M.STAGE_DAYS}일</b><span>5일차 중간 보스</span><b>${bn(st.mini.type)}</b><span>${M.STAGE_DAYS}일차 최종 보스</span><b>${bn(st.boss)}</b>
        ${P.env ? `<span>단지 환경</span><b>${P.env.emoji} ${st.env.name}</b>` : ''}</div>
      ${aw ? `<p class="sub center">✨ <b>직원 각성</b> — 기존 직원에게 <b>${aw}</b>가 열렸어요! (직원을 눌러 확인)</p>` : ''}
      ${nu.length && (P.gi > 0 || P.cycle === 0) ? `<p class="sub center">🆕 <b>${P.gi === 0 ? '면접에 나오는 직원' : '새로 면접에 나오는 직원'}</b></p>
      <div class="newUnits">${nu.map(k => `<div class="nu">${pImg(k, 'pt')}<b>${UNITS[k].name}</b><small>${UNITS[k].skill}</small></div>`).join('')}</div>` : ''}
      <div class="row"><button class="btn go" id="mIntro">근무 시작 ▶</button></div>`);
    $('mIntro').onclick = () => { sfx('click'); closeModal(); beginDraft(); };
  }
  // 강원 정복 엔딩 + 다음 지역 / 무한 도전
  function showCampEnding(P) {
    store.set('mw_wins', String(wins() + 1));
    if (G.day > best()) store.set('mw_best', String(G.day));
    const nr = M.REGIONS[P.reg.id === M.REGIONS[G.camp.r].id ? G.camp.r + 1 : 99];
    const render = () => {
      openModal(`
        <div class="title-art">🎉🏔️🎉</div>
        <h2 class="center">${P.reg.name} 정복!</h2>
        <p class="award">🏅 관리비 포인트 <b>+${(G.lastAward || {}).pts || 0}</b></p>
        <p class="sub center">100~500세대 모두 클리어! 소형 빌라단지부터 강원 대장 단지까지, 5개 단지의 평화를 지켜냈어요. 최고의 관리소장님입니다! 🎖️</p>
        <div class="kv"><span>처리한 민원</span><b>${G.stats.kills}건</b><span>놓친 민원</span><b>${G.stats.leaked}건</b>
          <span>채용 횟수</span><b>${G.stats.hires}회</b><span>남은 평판</span><b>${G.rep}</b></div>
        <div class="nextRegion">${nr ? `${nr.emoji} <b>${nr.name} ${nr.stages[0].homes}~${nr.stages[nr.stages.length - 1].homes}세대</b> ${nr.open ? '' : '🔒 <b>곧 오픈!</b> 조금만 기다려 주세요'}` : ''}</div>
        <div class="row">
          ${nr && nr.open ? '<button class="btn go" id="mNextReg">🌾 다음 지역으로 ▶</button>' : `<button class="btn" disabled>${nr ? nr.emoji + ' ' + nr.name + ' (곧 오픈)' : ''}</button>`}
          <button class="btn go" id="mEndless">♾️ 무한 도전 (강원 순환)</button>
          <button class="btn" id="mJournal">📔 근무 일지</button><button class="btn" id="mAgain">처음부터 다시</button><button class="btn" id="mLobby2">🗺 스테이지 선택</button><button class="btn" id="mTitle">🏠 타이틀</button></div>`);
      store.set('mw_deck', JSON.stringify(M.deckSnapshot(G)));
      $('mLobby2').onclick = () => { sfx('click'); goLobby(); };
      $('mJournal').onclick = () => window.MWX && MWX.showJournal(G, 'win', render);
      $('mEndless').onclick = () => { G.endless = true; closeModal(); showStageClear(P); };
      const nb = $('mNextReg'); if (nb) nb.onclick = () => { G.camp.r++; G.day = 0; G.dayOff = 0; closeModal(); advance(); };
      $('mAgain').onclick = () => startRun({ stage: 0 });
      $('mTitle').onclick = () => { sfx('click'); goTitle(); };
    };
    sfx('win'); render();
  }

  function showVictory() {
    store.set('mw_wins', String(wins() + 1));
    if (G.day > best()) store.set('mw_best', String(G.day));
    const render = () => {
    openModal(`
      <div class="title-art">🏆</div>
      <h2 class="center">입주자대표회의를 막아냈다!</h2>
      <p class="sub center">${M.FINAL_DAY}일간 단지의 평화를 지켰어요. 최고의 관리사무소입니다.</p>
      <div class="kv"><span>처리한 민원</span><b>${G.stats.kills}건</b><span>놓친 민원</span><b>${G.stats.leaked}건</b>
        <span>채용 횟수</span><b>${G.stats.hires}회</b><span>남은 평판</span><b>${G.rep}</b></div>
      <div class="row"><button class="btn go" id="mEndless">♾️ 계속 근무 (단계 도전)</button>
        <button class="btn" id="mJournal">📔 근무 일지</button><button class="btn" id="mAgain">처음부터 다시</button><button class="btn" id="mTitle">🏠 타이틀</button></div>`);
    store.set('mw_deck', JSON.stringify(M.deckSnapshot(G)));
    $('mJournal').onclick = () => window.MWX && MWX.showJournal(G, 'win', render);
    $('mEndless').onclick = () => { G.endless = true; closeModal(); advance(); };
    $('mAgain').onclick = () => startRun(G.dailySeed ? { daily: G.dailySeed } : undefined);
    $('mTitle').onclick = () => { sfx('click'); goTitle(); };
    };
    window.MWX && MWX.saveRun(G, true);
    render();
  }

  /* ---------------- 보조 전투 (합동 근무 · 연합 레이드) ---------------- */
  function runSideBattle(kind, snap, friendSnap, onEnd, opts) {
    const prev = G;
    G = M.gameFromDeck(snap); G.phase = 'battle'; sel = null; paused = false;
    B = kind === 'raid' ? M.createRaid(G, opts && opts.stage) : M.createRush(G, friendSnap);
    side = { kind, prevG: prev, onEnd }; acc = 0; speed = 1; $('bSpeed').textContent = 'x1';
    $('ticker').innerHTML = ''; closeModal(); sfx('start'); refresh();
  }
  const SKCD = 15;
  function updateSkills() {
    const bt = !!(G && G.phase === 'battle' && B);
    $('actions').classList.toggle('inBattle', bt);
    if (!bt) return;
    [0, 1].forEach(i => {
      const b = $('bSk' + i), cd = B.actCd[i], dead = !B.units.some(u => !u.dead);
      b.querySelector('.cdfill').style.height = (cd > 0 ? Math.min(100, cd / SKCD * 100) : 0) + '%';
      b.classList.toggle('ready', cd <= 0 && !B.over && !dead);
      b.disabled = cd > 0 || !!B.over || dead;
      b.querySelector('span').textContent = (i ? '☕ 커피 돌리기' : '📢 긴급 방송') + (cd > 0 ? ` ${Math.ceil(cd)}s` : '');
    });
  }
  function useSkill(i) { if (G && G.phase === 'battle' && B && M.useActive(B, i)) { sfx(i ? 'hire' : 'start'); if (i === 0) shake = 1; updateSkills(); } }
  $('bSk0').onclick = () => useSkill(0); $('bSk1').onclick = () => useSkill(1);
  window.addEventListener('keydown', (e) => { if (e.key === '1' || e.key === 'q') useSkill(0); else if (e.key === '2' || e.key === 'w') useSkill(1); });
  window.MWUI = { openModal, closeModal, toast, pImg, eImg, stars, store, sfx, showTitle, startRun, runSideBattle, todayStr, getG: () => G, inBattle: () => !!(G && G.phase === 'battle') };

  /* ---------------- 합성 ---------------- */
  const gTag = (key, g) => `<b class="gl g${g}">${M.unitName(key, g)}</b>`;
  function showMerge(aId, bId) {
    const m = M.mergeCards(G, aId, bId);
    if (!m.ok) { toast(m.why); refresh(); return; }
    const row = (u) => `<div class="mpart">${pImg(u.key, 'pt', u.star)}<small>${M.unitName(u.key, u.grade || 0, u.star)} ${stars(u.star)}</small></div>`;
    if (m.mode === 'star') {   // 같은 직원 + 같은 ★ → 직접 끌어다 놓는 확률 합성
      const pc = Math.round(m.p * 100), pa = m.a.pos && Object.assign({}, m.a.pos), pb = m.b.pos && Object.assign({}, m.b.pos);
      const bonus = ((G.metaUp && G.metaUp.merge) || 0) * 2;
      openModal(`<h2>⭐ 확률 합성</h2>
        <div class="mrow">${row(m.a)}<span class="plus">+</span>${row(m.b)}<span class="plus">→</span><div class="mpart">${pImg(m.a.key, 'pt', m.to)}<small>${M.unitName(m.a.key, Math.max(m.a.grade || 0, m.b.grade || 0), m.to)} ${stars(m.to)}</small></div></div>
        <div class="chance"><div class="chBar"><i style="width:${pc}%"></i></div><b>성공 확률 ${pc}%</b>${bonus ? `<small>(영구 강화 +${bonus}%p 포함)</small>` : ''}</div>
        <p class="sub center"><b>성공</b>하면 ${stars(m.to)} 진화! (능력치 ×${M.starMul(m.to).toFixed(1)}${m.to >= 4 ? ' · 공속·사거리·스킬 대폭 강화' : ''})<br>
        <b>실패</b>하면 끌어온 <b>재료 직원 1명만 사라지고</b> 위로금 <b>+${m.comfort}💰</b>을 받아요. 대상 직원은 그대로예요.</p>
        <div class="row"><button class="btn go" id="mgo">🎲 합성하기 (${pc}%)</button><button class="btn" id="mno">취소</button></div>`, 'merge');
      $('mno').onclick = () => { closeModal(); refresh(); };
      $('mgo').onclick = () => {
        box.innerHTML = '<div class="rolling"><div class="dice">🎲</div><p>합성 중…</p></div>';
        let n = 0; const tk = setInterval(() => { sfx('card'); if (++n >= 3) clearInterval(tk); }, 280);
        setTimeout(() => {
          const r = M.mergeStarRoll(G, aId, bId);
          if (!r.ok) { closeModal(); refresh(); toast(r.why || '합성할 수 없어요'); return; }
          if (r.success) {
            sel = r.unit.id; sfx('evolve');
            if (pb) { fxAt(pb, 'ok'); }
            openModal(`<h2 class="okT">🎉 합성 성공!</h2><div class="mresult ok"><span class="sp s1">✨</span><span class="sp s2">⭐</span><span class="sp s3">✨</span>${pImg(r.unit.key, 'pt big', r.star)}<p>${M.unitName(r.unit.key, r.unit.grade || 0, r.star)} <b>${stars(r.star)}</b></p></div>
              <div class="row"><button class="btn go" id="mok">확인</button></div>`, 'merge');
          } else {
            sfx('mergefail'); if (pa) fxAt(pa, 'fail'); else if (pb) fxAt(pb, 'fail');
            openModal(`<h2 class="failT">💥 합성 실패…</h2><div class="mresult fail">${pImg(m.a.key, 'pt big gone', m.a.star)}<p>재료로 쓴 <b>${UNITS[m.a.key].name} ${stars(m.a.star)}</b>가 사라졌어요</p>
              <p class="sub center">위로금 <b>+${r.comfort}💰</b> · <b>${UNITS[r.target.key].name} ${stars(r.target.star)}</b>는 그대로 남아 있어요 (다시 도전!)</p></div>
              <div class="row"><button class="btn go" id="mok">확인</button></div>`, 'merge');
          }
          $('mok').onclick = () => { closeModal(); refresh(); };
          refresh();
        }, 950);
      };
      return;
    }
    const cards = m.cards.map(c => `<div class="mc g${c.grade}"><b>${M.gradeName(m.a.key, c.grade)}</b><span>${Math.round(c.p * 1000) / 10}%</span></div>`).join('');
    openModal(`<h2>🧬 합성</h2>
      <div class="mrow">${row(m.a)}<span class="plus">+</span>${row(m.b)}</div>
      <p class="sub center">두 직원이 사라지고 <b>고유 기술이 모두 합쳐진</b> 한 명이 나와요. 아래 카드는 <b>각각 따로</b> 확률로 뽑혀요.<br>성공한 카드 중 하나를 고르고, 전부 실패하면 <b>B급(등급 그대로)</b> 한 명만 남아요.</p>
      <div class="mcards">${cards}</div>
      <p class="sub center msyn ${m.syn.lost.length ? 'warn' : 'ok'}">${m.syn.lost.length ? '⚠️ 합성하면 ' + m.syn.lost.join(', ') + '될 수 있어요' : '✅ 두 직원의 직군·속성 시너지는 그대로 이어져요'}</p>
      <div class="row"><button class="btn go" id="mgo">🎲 합성하기</button><button class="btn" id="mno">취소</button></div>`);
    $('mno').onclick = () => { closeModal(); refresh(); };
    $('mgo').onclick = () => {
      const r = M.mergeRoll(G, aId, bId); sfx('click');
      const hits = r.rolls.filter(x => x.hit);
      if (!hits.length) return finishMerge(aId, bId, r.fail, r.star, true);
      if (hits.length === 1) return finishMerge(aId, bId, hits[0], r.star);
      openModal(`<h2>✨ 합성 성공!</h2><p class="sub center">하나를 골라 주세요</p>
        <div class="mcards">${hits.map((h, i) => `<button class="mc pick g${h.grade}" data-i="${i}">${pImg(h.key, 'pt')}<b>${M.unitName(h.key, h.grade)}</b></button>`).join('')}</div>`);
      box.querySelectorAll('.pick').forEach(b => b.onclick = () => finishMerge(aId, bId, hits[Number(b.dataset.i)], r.star));
    };
  }
  function finishMerge(aId, bId, pick, star, failed) {
    const u = M.mergeApply(G, aId, bId, pick, star); sel = u ? u.id : null;
    openModal(`<h2>${failed ? '😅 아쉽지만 B급' : pick.grade >= 3 ? '🌟 대박!!' : '🎉 승급!'}</h2>
      <div class="center">${pImg(pick.key, 'pt big')}<p>${gTag(pick.key, pick.grade)} ${stars(star || 1)}</p></div>
      <div class="row"><button class="btn go" id="mok">확인</button></div>`);
    sfx(failed ? 'click' : 'evolve');
    $('mok').onclick = () => { closeModal(); refresh(); };
  }

  /* ---------------- 배치 조작 ---------------- */
  function selUnit() { return sel ? G.roster.find(u => u.id === sel) : null; }
  function worldPos(ev) {
    const r = cv.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * VIEW.w / r.width, y: (ev.clientY - r.top) * VIEW.h / r.height + VIEW.oy };
  }
  const inZone = (p) => p.x >= ZONE.x0 - 40 && p.x <= ZONE.x1 + 40 && p.y >= ZONE.y0 - 40 && p.y <= ZONE.y1 + 40;
  let drag = null, mergeFrom = null, selItem = null, paid = {};
  // 준비 화면에서도 쓰는 짧은 도트 이펙트 (합성 성공·실패, 비품 장착)
  const prepFx = [];
  function fxAt(pos, kind) {
    const col = kind === 'fail' ? '#ff6b6b' : kind === 'eq' ? '#9fe8ff' : '#ffd23f';
    prepFx.push({ k: 'ring', x: pos.x, y: pos.y + 14, r0: 8, r1: 70, col, dur: .6, t: 0 }, { k: 'burst', x: pos.x, y: pos.y, r: kind === 'eq' ? 40 : 80, col, n: kind === 'eq' ? 10 : 24, big: kind === 'ok', dur: .8, t: 0 });
  }
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', (ev) => {
    if (!G || G.phase !== 'prep') return;
    const p = worldPos(ev), u = M.unitNear(G, p.x, p.y - 6, 42), prevSel = sel;
    if (mergeFrom) { const f = mergeFrom; mergeFrom = null; if (u && u.id !== f) { showMerge(f, u.id); return; } }
    if (selItem != null && u) { equipTo(u.id); return; }
    if (u) {
      sel = u.id; drag = { id: u.id, sp: Object.assign({}, u.pos), ox: u.pos.x - p.x, oy: u.pos.y - p.y, moved: false, sx: p.x, sy: p.y, wasSel: prevSel === u.id };
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* 무시 */ }
      sfx('click'); refresh(); return;
    }
    const cur = selUnit();
    if (cur && inZone(p)) {
      if (M.placeUnit(G, cur.id, p.x, p.y)) { sfx('place'); } else toast(`배치 인원 한도예요 (${M.boardUnits(G).length}/${M.boardLimit(G)})`);
    } else sel = null;
    refresh();
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const p = worldPos(ev), u = G.roster.find(q => q.id === drag.id); if (!u || !u.pos) return;
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 6) return;
    drag.moved = true;
    u.pos = { x: Math.max(ZONE.x0, Math.min(ZONE.x1, p.x + drag.ox)), y: Math.max(ZONE.y0, Math.min(ZONE.y1, p.y + drag.oy)) };
  });
  const endDrag = () => {
    if (!drag) return;
    const u = G.roster.find(q => q.id === drag.id);
    if (u && u.pos) {
      const tgt = drag.moved ? G.roster.find(o => o.pos && o.id !== u.id && Math.hypot(o.pos.x - u.pos.x, o.pos.y - u.pos.y) < 34) : null;
      if (tgt) { u.pos = drag.sp; drag = null; showMerge(u.id, tgt.id); return; }
      if (drag.moved) { M.placeUnit(G, u.id, u.pos.x, u.pos.y); sfx('place'); }
      else if (drag.wasSel) sel = null;
    }
    drag = null; refresh();
  };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  $('bench').addEventListener('click', (ev) => {
    if (!G || G.phase !== 'prep') return;
    const card = ev.target.closest('.ucard');
    if (card && selItem != null) { equipTo(Number(card.dataset.id)); return; }
    if (card && mergeFrom) { const f = mergeFrom, id = Number(card.dataset.id); mergeFrom = null; if (id !== f) { showMerge(f, id); return; } }
    if (card) { const id = Number(card.dataset.id); sel = sel === id ? null : id; sfx('card'); refresh(); return; }
    const cur = selUnit();
    if (cur && cur.pos) { M.benchUnit(G, cur.id); sel = null; sfx('click'); refresh(); }
  });
  $('benchBox').addEventListener('click', (ev) => {
    if (ev.target.closest('#bench, #itemHalf')) return;
    const cur = selUnit(); if (G && G.phase === 'prep' && cur && cur.pos) { M.benchUnit(G, cur.id); sel = null; refresh(); }
  });

  // ---- 비품 슬롯: 끌어서 직원 위에 놓기(또는 비품을 누른 뒤 직원을 누르기) ----
  function equipTo(unitId) {
    const i = selItem; selItem = null;
    if (!G || G.phase !== 'prep' || i == null) { refresh(); return; }
    const r = M.equipItem(G, i, unitId);
    if (!r.ok) { toast(r.why); sfx('click'); refresh(); return; }
    const u = G.roster.find(x => x.id === unitId); sel = unitId; sfx('card');
    if (u && u.pos) fxAt(u.pos, 'eq');
    toast(`${M.ITEMS[r.key].emoji} ${M.ITEMS[r.key].name} 장착! ${UNITS[u.key].name}`);
    refresh();
  }
  let idrag = null, ghost = null;
  $('items').addEventListener('pointerdown', (ev) => {
    const el = ev.target.closest('.islot'); if (!el || !G || G.phase !== 'prep') return;
    idrag = { i: Number(el.dataset.i), sx: ev.clientX, sy: ev.clientY, moved: false };
    ev.preventDefault();
  });
  window.addEventListener('pointermove', (ev) => {
    if (!idrag) return;
    if (!idrag.moved && Math.hypot(ev.clientX - idrag.sx, ev.clientY - idrag.sy) < 8) return;
    if (!idrag.moved) { idrag.moved = true; ghost = document.createElement('div'); ghost.className = 'itemGhost'; ghost.textContent = M.ITEMS[G.items[idrag.i]].emoji; document.body.appendChild(ghost); }
    ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
  });
  window.addEventListener('pointerup', (ev) => {
    if (!idrag) return;
    const d = idrag; idrag = null;
    if (ghost) { ghost.remove(); ghost = null; }
    if (!G || G.phase !== 'prep') return;
    if (!d.moved) { selItem = selItem === d.i ? null : d.i; sfx('card'); if (selItem != null) toast('장착할 직원을 누르세요 (필드 또는 대기석)'); refresh(); return; }
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    selItem = d.i;
    if (el === cv) { const p = worldPos(ev), u = M.unitNear(G, p.x, p.y - 6, 46); if (u) { equipTo(u.id); return; } }
    const card = el && el.closest && el.closest('.ucard'); if (card) { equipTo(Number(card.dataset.id)); return; }
    selItem = null; refresh();
  });

  $('combos').addEventListener('click', (ev) => {
    const el = ev.target.closest('.cb'); if (!el) return;
    if (el.dataset.cbs) { toast('진행 중인 조합: ' + M.comboInfo(G).filter(c => c.n > 0 && !c.on).map(c => `${c.name} ${c.n}/${c.keys.length}`).join(' · ')); return; }
    const c = M.COMBOS.find(x => x.id === el.dataset.cb); if (!c) return;
    toast(`${c.name}: ${c.keys.map(k => UNITS[k].name).join(' + ')} → ${c.text}`);
  });
  $('syn').addEventListener('click', (ev) => {
    const el = ev.target.closest('.s'); if (!el) return;
    const S = SYNERGY[el.dataset.tag]; if (!S) return;
    const owners = Object.keys(UNITS).filter(k => UNITS[k].tags.includes(el.dataset.tag)).map(k => UNITS[k].name).join(', ');
    toast(`${el.dataset.tag} (${S.th.join('·')}명): ${S.text.join(' / ')} — ${owners}`);
  });
  $('forecast').addEventListener('click', (ev) => { const el = ev.target.closest('.fc'); if (el) toast(el.dataset.n); });
  $('bAuto').onclick = () => { if (G.phase !== 'prep') return; M.autoArrange(G); sel = null; sfx('click'); refresh(); };
  // 🛠 현장 지원(상점): 간식 · 현장 강화 · 비품 구매를 한 곳에 모았어요
  function showShop() {
    if (!G || G.phase !== 'prep') return;
    const boostMax = (G.boost || 0) >= M.BOOST_MAX, relicLeft = M.relicBuyPool(G).length;
    const items = [
      { id: 'snack', em: '🍱', nm: G.snack ? '간식 준비됨' : '간식', ds: '이번 전투 공격력 +15%', pr: G.snack ? '취소 +4💰' : '4💰', dis: !G.snack && G.gold < 4, on: G.snack },
      { id: 'boost', em: '🛠', nm: `현장 강화 ${G.boost || 0}단계`, ds: '팀 전체 공격·체력 +5% (영구)', pr: boostMax ? '최대' : M.boostCost(G) + '💰', dis: boostMax || G.gold < M.boostCost(G) },
      { id: 'relic', em: '🎁', nm: '비품 구매', ds: relicLeft ? '무작위 비품 1개 (영구)' : '모두 모았어요', pr: relicLeft ? M.RELIC_BUY_COST + '💰' : '완성', dis: !relicLeft || G.gold < M.RELIC_BUY_COST },
    ];
    openModal(`<h2>🛠 현장 지원</h2><p class="sub">보유 💰 <b>${G.gold}</b></p>
      <div class="shop">${items.map(it => `<button class="shopItem ${it.on ? 'on' : ''}" data-id="${it.id}" ${it.dis ? 'disabled' : ''}><span class="em">${it.em}</span><span class="tx"><b>${it.nm}</b><small>${it.ds}</small></span><span class="pr">${it.pr}</span></button>`).join('')}</div>
      <div class="row"><button class="btn" id="mShopClose">닫기</button></div>`);
    box.querySelectorAll('.shopItem').forEach(b => b.onclick = () => {
      const id = b.dataset.id;
      if (id === 'snack') { if (G.snack) { G.snack = false; G.gold += 4; } else if (G.gold >= 4) { G.gold -= 4; G.snack = true; } sfx('click'); }
      else if (id === 'boost') { const r = M.buyBoost(G); if (!r.ok) { toast('살 수 없어요'); return; } sfx('hire'); toast(`현장 강화 ${r.boost}단계! 팀 전체 공격·체력 +${r.boost * 5}%`); }
      else { const r = M.buyRelic(G); if (!r.ok) { toast('살 수 없어요'); return; } sfx('hire'); toast(`${RELICS[r.key].name} 획득! (${RELICS[r.key].desc})`); }
      refresh(); showShop();
    });
    $('mShopClose').onclick = () => closeModal();
  }
  $('bShop').onclick = showShop;
  $('bSlot').onclick = () => {
    if (G.phase !== 'prep') return;
    const r = M.buySlot(G);
    if (!r.ok) { toast(r.why === 'max' ? '배치 인원이 최대(9명)예요' : r.why === 'room' ? '아직 빈 자리가 있어요. 직원을 더 세워 보세요' : `골드가 부족해요 (${M.slotCost(G)}💰 필요)`); return; }
    sfx('hire'); toast(`배치 +1! 이제 ${M.boardLimit(G)}명까지 세울 수 있어요`); refresh();
  };
  $('bMore').onclick = () => {
    if (G.phase !== 'prep') return;
    if (G.gold < 3) { toast('골드가 부족해요'); return; }
    G.gold -= 3; G.draftsLeft = 1; sfx('click'); refresh(); showEnvelopes('draft');
  };
  $('bGo').onclick = startBattle;
  $('bPause').onclick = () => togglePause();
  $('bHome').onclick = () => { sfx('click'); askQuit(); };
  function campFc() {
    const P = M.campPos(G);
    if (!P) return G.day % 3 === 0 ? '<span class="fc boss" data-n="보스 등장">⚠️<i>보스</i></span>' : '';
    const bn = (t) => ENEMIES[t] ? ENEMIES[t].name : '';
    return (P.isFinal ? `<span class="fc boss" data-n="최종 보스: ${bn(P.st.boss)}" title="최종 보스: ${bn(P.st.boss)}">${eImg(P.st.boss, 'pe')}<i>최종</i></span>` : P.isMini ? `<span class="fc boss" data-n="중간 보스: ${bn(P.st.mini.type)}" title="중간 보스: ${bn(P.st.mini.type)}">${eImg(P.st.mini.type, 'pe')}<i>중간</i></span>` : '') + (P.env ? `<span class="fc env" data-n="${P.env.emoji} ${P.env.name}: ${P.env.text || ''}" title="${P.env.name}">${P.env.emoji}</span>` : '');
  }
  function showHelp(back) {
    openModal(`<h2>❓ 게임 방법</h2><div class="sub">
      <b>1. 채용</b> 매일 아침 이력서 3장 중 한 명을 뽑아요. 같은 직원이 또 오면 <b>승진(★)</b>해서 강해져요.<br>
      <b>2. 배치</b> 직원을 <b>끌어서</b> 배치 구역 안 원하는 곳에 세워요. 근무가 시작되면 직원들이 <b>앞으로 달려 나가</b> 민원을 쫓아가 잡고, 끝나면 제자리로 돌아와요. 길목을 넓게 막아야 민원이 관리사무소로 못 들어가요. 귀찮으면 <b>🧩 자동 배치</b>!<br>
      <b>3. 시너지</b> 서로 다른 직원이 같은 직군(현장·사무·베테랑·신입)을 모을수록 모두가 강해져요. 위쪽 칩에서 확인하세요. 속성(🔥불·💧물·⚡전기·🪨땅)도 같은 속성끼리 모으면 효과가 있고, 노란 ★ 칩은 특정 직원 조합(예: 경비원+야간순찰)이에요.<br>
      <b>4. 근무 시작</b> 전투는 자동이에요. 민원이 왼쪽 <b>관리사무소</b>에 닿으면 평판이 깎이고, 0이 되면 끝나요.<br>
      <b>5. 골드</b> 💰로 이력서를 새로 보거나(2), 추가 면접(3), 간식(4: 이번 전투 공격력 +15%), <b>🪑 자리 +1</b>(배치 인원 늘리기), <b>🛠 현장 강화</b>(팀 전체 공격·체력 +5%/단계), <b>🎁 비품 구매</b>(12💰, 무작위 비품 1개)를 할 수 있어요. 배치 인원은 이틀마다 자동으로도 1명씩 늘고, 비품 '책상 한 줄 추가'로도 늘어요(최대 9명).<br>
      <b>⏸ 일시정지 · 🏠 타이틀</b> 전투 중에는 화면 위 <b>⏸</b>로 멈추고, <b>🏠</b>로 언제든 타이틀에 돌아갈 수 있어요. 결과 화면에서도 <b>🏠 타이틀</b>을 누르면 페이지를 새로고침하지 않고 오늘의 당직을 다시 도전할 수 있어요.<br>
      <b>📱 팁</b> 폰을 <b>가로로</b> 돌리면 판이 더 크게 보여요.<br>
      <b>6. 캠페인</b> <b>강원 100→500세대</b> 5개 단지를 차례로 지켜요. 한 단지는 <b>10일</b>: 5일차 중간 보스, 10일차 최종 보스! 단지를 깨면 평판이 회복되고 <b>특전 3택1</b>을 받아요. 직원·골드·자리는 다음 단지로 <b>그대로 이어지고</b>, 단지가 커질수록 새 직원이 면접에 나오며 기존 직원도 <b>각성</b>(200세대·400세대)해요.</div>
      <div class="row"><button class="btn go" id="mHelpOk">알겠어요</button></div>`);
    $('mHelpOk').onclick = () => { if (back) back(); else closeModal(); };
  }
  $('bHelp').onclick = () => showHelp();
  $('bSpeed').onclick = () => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('bSpeed').textContent = 'x' + speed; };
  $('bMute').onclick = () => { muted = !muted; SND.setMuted(muted); store.set('mw_mute', muted ? '1' : '0'); $('bMute').textContent = muted ? '🔇' : '🔊'; };

  /* ---------------- 패널 갱신 ---------------- */
  function unitCard(u) {
    const d = UNITS[u.key], g = u.grade || 0;
    return `<div class="ucard ${sel === u.id ? 'sel' : ''} ${g ? 'g' + g : ''}" data-id="${u.id}" title="${M.unitName(u.key, g, u.star)}">
      <span class="st">${stars(u.star)}</span>${pImg(u.key, 'pt sm', u.star)}<small>${d.name}</small></div>`;
  }
  function refresh() {
    if (!G) return;
    const prep = G.phase === 'prep';
    $('hDay').textContent = side ? (side.kind === 'raid' ? `🏛️ ${B && B.stage ? B.stage + '단계 레이드' : '연합 레이드'}` : '🤝 합동 근무') : G.dailySeed ? `📅 ${G.day}/${M.FINAL_DAY}일차` : G.camp ? M.campLabel(G) : G.endless ? `${G.day}일차 ♾️ ${M.stageForDay(G.day)}단계` : `${G.day}/${M.FINAL_DAY}일차`;
    $('hGold').textContent = G.gold;
    const rep = B && G.phase === 'battle' ? Math.max(0, B.rep) : G.rep;
    if (side) {   // 합동 근무·레이드: 평판 대신 모드에 맞는 표시
      let pct = 100, txt = side.kind === 'raid' ? '⏱️ 제한시간 30초' : '🛡️ 보스 러시 진행 중';
      if (B && G.phase === 'battle' && !B.over) {
        if (B.mode === 'raid') { const left = Math.max(0, B.timeLimit - B.t); pct = left / B.timeLimit * 100; txt = `⏱️ 제한시간 ${Math.ceil(left)}초${B.stage ? ' · ' + B.stage + '단계' : ''}`; }
        else txt = `🛡️ 보스 러시 · 남은 민원 ${B.enemies.filter(e => !e.dead).length + B.queue.length}건`;
      }
      $('repFill').style.width = pct + '%'; $('repText').textContent = txt;
    } else {
      $('repFill').style.width = Math.max(0, rep / G.maxRep * 100) + '%';
      $('repText').textContent = `${Math.max(0, Math.round(rep))} / ${G.maxRep}`;
    }
    $('relicRow').innerHTML = G.relics.map(k => `<span title="${RELICS[k].name}: ${RELICS[k].desc}">${RELICS[k].emoji}</span>`).join('');

    // 시너지
    // 발동한 시너지만 크게, 미달인 것은 작은 아이콘+숫자로 한 줄에 접어요
    const syn = M.synergyInfo(G), nxtOf = (s) => s.th[Math.min(s.lv, s.th.length - 1)];
    $('syn').innerHTML = syn.filter(s => s.lv > 0).map(s =>
      `<div class="s on" data-tag="${s.tag}" title="${s.text[s.lv - 1]}"><b>${(SYNERGY[s.tag].icon || '') + s.tag}</b> ${s.n}/${nxtOf(s)}<span class="fx"> · ${s.text[s.lv - 1]}</span></div>`).join('')
      + `<div class="synOff">${syn.filter(s => !s.lv).map(s => `<span class="s off ${s.n ? 'part' : ''}" data-tag="${s.tag}" title="${s.tag} ${s.n}/${s.th[0]}">${SYNERGY[s.tag].icon || s.tag[0]}<i>${s.n}/${s.th[0]}</i></span>`).join('')}</div>`;

    // 특별 조합: 하나라도 갖춘 조합만 보여줘요
    const cbs = M.comboInfo(G).filter(c => c.n > 0), cbPart = cbs.filter(c => !c.on);
    $('combos').innerHTML = cbs.filter(c => c.on).map(c =>
      `<div class="s cb on" data-cb="${c.id}" title="${c.text}"><b>★ ${c.name}</b><span class="fx"> · ${c.text}</span></div>`).join('')
      + (cbPart.length ? `<div class="s cb off" data-cbs="1" title="${cbPart.map(c => c.name + ' ' + c.n + '/' + c.keys.length).join(' · ')}">★<i>${cbPart.length}</i></div>` : '');

    // 대기석
    const bench = M.benchUnits(G);
    const nd = M.nextFreeSlotDay(G);
    $('benchCount').textContent = `· 배치 ${M.boardUnits(G).length}/${M.boardLimit(G)} · 대기 ${bench.length}/${M.benchMax(G)}`; $('benchCount').title = nd ? `${nd}일차에 배치 자리 +1` : '';
    let bh = bench.map(unitCard).join('');
    for (let i = bench.length; i < M.benchMax(G); i++) bh += '<div class="slot">빈자리</div>';
    $('bench').innerHTML = bh;
    const its = G.items || [];
    if (selItem != null && !its[selItem]) selItem = null;
    $('itemCount').textContent = `· ${its.length}/${M.ITEM_SLOTS}`;
    let ih = its.map((k, i) => { const x = M.ITEMS[k]; return `<div class="islot ${selItem === i ? 'sel' : ''}" data-i="${i}" title="${x.name}: ${x.desc}"><span class="ie">${x.emoji}</span><small>${x.name}</small></div>`; }).join('');
    for (let i = its.length; i < M.ITEM_SLOTS; i++) ih += '<div class="slot">빈칸</div>';
    $('items').innerHTML = ih;

    // 정보
    const u = selUnit();
    if (u) {
      const d = UNITS[u.key], m = M.starMul(u.star) * M.GRADES[u.grade || 0].m;
      $('info').innerHTML = `<b class="n g${u.grade || 0}">${M.unitName(u.key, u.grade || 0, u.star)} ${stars(u.star)}</b> <span class="tags">${tagHtml(d.tags)}</span><br>
        체력 ${Math.round(d.hp * m)} · 공격 ${(d.atk * m).toFixed(1)} · 사거리 ${d.range}<br>
        <span class="k">${d.skill}</span>: ${d.desc}<br>
        ${(u.inherit || []).map(k => `<span class="k">+ ${UNITS[k].skill}</span> (${UNITS[k].name}): ${UNITS[k].desc}<br>`).join('')}
        ${G.camp ? M.awakenInfo(G, u.key).map(a => a.on ? `<span class="k aw">✨ 각성${a.tier}차 ${a.name}</span>: ${a.desc}<br>` : `<span class="aw off">🔒 ${a.homes}세대 각성: ${a.name}</span><br>`).join('') : ''}
        ${(u.items || []).length ? '🎒 ' + u.items.map((k, si) => `<span class="eqi" data-s="${si}" title="${M.ITEMS[k].name}: ${M.ITEMS[k].desc} (눌러서 해제)">${M.ITEMS[k].emoji} ${M.ITEMS[k].name} ✕</span>`).join(' ') + '<br>' : ''}
        <button class="mini" id="iBench">${u.pos ? '⬇ 대기석으로' : ''}</button>
        <button class="mini" id="iMerge">🧬 합성</button>
        <button class="mini" id="iSell">퇴사 (+${1 + u.star + 2 * (u.grade || 0)}💰)</button>`;
      $('iMerge').onclick = () => { if (!prep) return; mergeFrom = u.id; toast('합성할 짝을 누르세요 (배치된 직원 또는 대기석). 끌어서 겹쳐도 돼요'); };
      $('info').querySelectorAll('.eqi').forEach(el => el.onclick = () => { if (!prep) return; const r = M.unequipItem(G, u.id, Number(el.dataset.s)); if (!r.ok) toast(r.why); else sfx('click'); refresh(); });
      const ib = $('iBench'); if (ib) { if (!u.pos) ib.remove(); else ib.onclick = () => { M.benchUnit(G, u.id); sel = null; refresh(); }; }
      $('iSell').onclick = () => { if (prep) { M.sell(G, u.id); sel = null; sfx('click'); refresh(); } };
    } else {
      $('info').innerHTML = '';   // 조작법은 상단 ❓ 도움말에만 둡니다
    }

    // 예보
    if (G.wave && (prep || G.phase === 'draft')) {
      const sm = M.waveSummary(G.wave).map(s => `<span class="fc" data-n="${ENEMIES[s.type].name}" title="${ENEMIES[s.type].name}">${eImg(s.type, 'pe')}<i>×${s.n}</i></span>`).join('');
      $('forecast').innerHTML = `<b>📋 예보</b>${sm}${campFc()}`;
    } else if (G.phase === 'battle' && B) {
      $('forecast').innerHTML = `<b>📋 진행</b> 처리 ${B.kills}건 · 남은 민원 ${B.enemies.length + B.queue.length}건 · 놓침 ${B.leaked}건`;
    }

    // 버튼
    $('bAuto').disabled = !prep;
    $('bShop').disabled = !prep; $('bShop').classList.toggle('on', !!G.snack);
    $('bMore').disabled = !prep || G.gold < 3;
    const maxed = M.boardLimit(G) >= 9;
    const roomLeft = M.boardUnits(G).length < M.boardLimit(G);   // 빈 자리가 있는 동안에는 자리를 더 살 필요가 없습니다
    $('bSlot').disabled = !prep || maxed || roomLeft || G.gold < M.slotCost(G);
    $('bSlot').textContent = maxed ? '🪑 자리 최대' : `🪑 자리+1 · ${M.slotCost(G)}💰`;
    $('bGo').disabled = !prep;
    $('bPause').disabled = G.phase !== 'battle';
    if (G.phase !== 'battle') { paused = false; $('bPause').textContent = '⏸'; $('bPause').classList.remove('on'); }
    updateSkills();
    $('bMute').textContent = muted ? '🔇' : '🔊';
  }


  /* ---------------- 이펙트 ---------------- */
  const lerp = (a, b, k) => a + (b - a) * k;
  const easeIO = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  function heartPath(c, r) {
    c.beginPath(); c.moveTo(0, r * .9); c.bezierCurveTo(-r * 1.6, -r * .2, -r * .7, -r * 1.3, 0, -r * .45);
    c.bezierCurveTo(r * .7, -r * 1.3, r * 1.6, -r * .2, 0, r * .9); c.closePath();
  }
  // ---- 16비트 도트 느낌의 이펙트: 픽셀 사각형 + 흰색 코어 + 네온 글로우(가산 합성) ----
  const PX = 3;   // 도트 한 칸(px)
  const sn = (v) => Math.round(v / PX) * PX;
  function px(x, y, s, col) { ctx.fillStyle = col; const z = Math.max(PX, sn(s)); ctx.fillRect(sn(x) - z / 2, sn(y) - z / 2, z, z); }
  function glow(x, y, s, col, a) {   // 가산 합성 글로우 + 흰 코어
    const o = ctx.globalAlpha; ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = o * a * .5; px(x, y, s * 2.2, col); ctx.globalAlpha = o * a; px(x, y, s * 1.3, col);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = o; px(x, y, s * .6, '#fff');
  }
  const rh = (s, i) => (((s || 1) * 9301 + i * 49297) % 233280) / 233280;   // 결정적 난수(재생 중 깜빡이지 않게)
  function pixLine(x1, y1, x2, y2, col, s, core) {
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / PX));
    for (let i = 0; i <= n; i++) { const f = i / n; px(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, s, col); if (core) px(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, Math.max(PX, s - PX * 2), '#fff'); }
  }
  const HEART = ['01010', '11111', '11111', '01110', '00100'];
  function pixHeart(x, y, s, col) { HEART.forEach((r, j) => { for (let i = 0; i < 5; i++) if (r[i] === '1') px(x + (i - 2) * s, y + (j - 2) * s, s, col); }); }
  function drawVfx(v) {
    const k = v.t / v.dur; ctx.save();
    switch (v.k) {
      case 'hit': {   // 도트 별 번쩍임
        const r = (v.big ? 30 : 20) * (0.4 + k * 1.0), n = v.big ? 8 : 6;
        ctx.globalAlpha = 1 - k; glow(v.x, v.y, (v.big ? 16 : 11) * (1 - k * .6), v.col, 1);
        for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n + .3; px(v.x + Math.cos(a) * r, v.y + Math.sin(a) * r, 6 * (1 - k * .7), i % 2 ? '#fff' : v.col); }
        break;
      }
      case 'slash': {   // 베기 궤적: 도트 호 + 잔상
        ctx.translate(v.x, v.y); ctx.scale(v.face || 1, 1);
        const a0 = -1.05, a1 = a0 + 2.1 * Math.min(1, k * 1.6 + .1);
        for (let j = 0; j < 14; j++) {
          const f = j / 13, a = lerp(a0, a1, f), tail = f;
          ctx.globalAlpha = (1 - k * k) * (.25 + .75 * tail);
          const X = -14 + Math.cos(a) * 38, Y = Math.sin(a) * 38;
          px(X, Y, 9 * tail + 4, v.col); if (tail > .5) px(X, Y, 4, '#fff');
        }
        ctx.globalAlpha = 1 - k; glow(-14 + Math.cos(a1) * 38, Math.sin(a1) * 38, 9, v.col, 1);
        break;
      }
      case 'melee': {   // 직업별 큰 근접 궤적 (대걸레 호 · 방패 밀치기 · 경광봉 타격파)
        ctx.translate(v.x, v.y); ctx.scale(v.face || 1, 1);
        if (v.style === 'mop') {          // 대걸레 휘두르기: 넓은 호 + 물방울
          const a0 = -1.45, a1 = a0 + 2.9 * Math.min(1, k * 1.8 + .1);
          for (let j = 0; j < 24; j++) {
            const f = j / 23, a = lerp(a0, a1, f), R = 46 + Math.sin(f * Math.PI) * 18;
            ctx.globalAlpha = (1 - k) * (.2 + .8 * f);
            px(Math.cos(a) * R, Math.sin(a) * R * .8, 8 + f * 5, j % 3 ? v.col : '#fff');
          }
          for (let i = 0; i < 5; i++) { const f = (i + 1) / 6, a = lerp(a0, a1, f); ctx.globalAlpha = (1 - k) * .8; px(Math.cos(a) * 62, Math.sin(a) * 50, 5, '#bfefff'); }
        } else if (v.style === 'shield') { // 방패 밀치기: 반원 충격파 + 먼지
          const r = 18 + k * 54;
          ctx.globalAlpha = 1 - k;
          for (let i = 0; i < 9; i++) { const a = -0.9 + i * 0.225; px(Math.cos(a) * r, Math.sin(a) * r * .75, 9 - k * 4, i % 2 ? v.col : '#fff'); }
          ctx.globalAlpha = (1 - k) * .9;
          for (let i = 0; i < 6; i++) { const a = rh(v.s, i) * 3.2; px(6 + Math.cos(a) * r * 1.15, 18 + Math.sin(a) * 4 - k * 10, 6, '#efe6d2'); }
        } else {                            // 경광봉 타격파: 짧고 굵은 호 + 충격 링
          const a0 = -1.2, a1 = a0 + 2.4 * Math.min(1, k * 2 + .15);
          ctx.globalAlpha = 1 - k;
          for (let j = 0; j < 16; j++) { const f = j / 15, a = lerp(a0, a1, f); px(Math.cos(a) * 40, Math.sin(a) * 40, 10 - f * 4, f > .6 ? '#fff' : v.col); }
          const rr2 = 12 + k * 46; ctx.globalAlpha = (1 - k) * .8;
          for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; px(Math.cos(a) * rr2, Math.sin(a) * rr2 * .7, 6, '#fff3a0'); }
        }
        break;
      }
      case 'spark': {
        for (let i = 0; i < 6; i++) {
          const a = rh(v.s, i) * 6.283, sp = 24 + (i % 3) * 14;
          ctx.globalAlpha = 1 - k; px(v.x + Math.cos(a) * sp * k, v.y + Math.sin(a) * sp * k + 34 * k * k, 6 * (1 - k * .5), i % 2 ? '#fff' : v.col);
        }
        break;
      }
      case 'crit': {   // 도트 폭죽
        const r = 14 + k * 34; ctx.globalAlpha = 1 - k; glow(v.x, v.y, 20 * (1 - k * .5), '#ffb347', 1);
        for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + k, rr = i % 2 ? r * .6 : r; px(v.x + Math.cos(a) * rr, v.y + Math.sin(a) * rr, i % 2 ? 6 : 9 * (1 - k * .5), i % 3 ? '#fff3a0' : '#ff8a2b'); }
        break;
      }
      case 'ring': {   // 도트 링 + 안쪽 흰 링 + 글로우
        const r = lerp(v.r0, v.r1, 1 - (1 - k) * (1 - k)), n = Math.min(28, Math.max(12, Math.round(r / 3)));
        if (v.fill) { ctx.globalAlpha = (1 - k) * .18; ctx.fillStyle = v.col; ctx.beginPath(); ctx.arc(v.x, v.y, r, 0, 6.3); ctx.fill(); }
        ctx.globalAlpha = 1 - k;
        for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (1 - k) * .45; px(v.x + Math.cos(a) * r, v.y + Math.sin(a) * r * .9, 9, v.col); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1 - k; px(v.x + Math.cos(a) * r, v.y + Math.sin(a) * r * .9, 5, v.col); if (i % 2) px(v.x + Math.cos(a) * r * .88, v.y + Math.sin(a) * r * .88 * .9, 3, '#fff'); }
        break;
      }
      case 'bolt': {   // 번개: 도트 지그재그 + 분기
        ctx.globalAlpha = 1 - k;
        for (let i = 0; i < v.pts.length - 1; i++) {
          pixLine(v.pts[i][0], v.pts[i][1], v.pts[i + 1][0], v.pts[i + 1][1], v.col, 6, true);
          if (i > 0 && i < v.pts.length - 2 && rh(v.pts[i][0], i) < .7) { const p = v.pts[i], d = rh(p[1], i) < .5 ? -1 : 1; pixLine(p[0], p[1], p[0] + 16, p[1] + d * 18, v.col, 4, false); }   // 분기
        }
        v.pts.forEach((p, i) => { if (i % 2 === 0) glow(p[0], p[1], 8, v.col, 1); });
        break;
      }
      case 'heal': {
        for (let i = 0; i < 4; i++) { const x = v.x + (i - 1.5) * 16, y = v.y - 10 - k * 42 - (i % 2) * 10; ctx.globalAlpha = 1 - k * k; px(x, y, 12, '#2fbf6a'); px(x, y, 6, '#7dffa8'); px(x - 6, y, 6, '#7dffa8'); px(x + 6, y, 6, '#7dffa8'); px(x, y - 6, 6, '#7dffa8'); px(x, y + 6, 6, '#7dffa8'); }
        break;
      }
      case 'coins': {
        ctx.globalAlpha = 1 - k * k;
        for (let i = 0; i < 4; i++) { const a = i * 1.6 + k * 2, x = v.x + Math.cos(a) * 26, y = v.y - 8 - k * 30 + Math.sin(a) * 8; px(x, y, 9, '#a67a00'); px(x, y, 6, '#ffd23f'); px(x - 1.5, y - 1.5, 3, '#fff'); }
        break;
      }
      case 'hearts': {
        ctx.globalAlpha = 1 - k * k;
        for (let i = 0; i < 5; i++) pixHeart(v.x + (i - 2) * 22, v.y - 6 - k * 46 - (i % 2) * 12, 3, '#ff7fc0');
        break;
      }
      case 'stamp': {   // 결재 도장 + 충격파
        const f = k < .35 ? 1.9 - 0.9 * (k / .35) : 1;
        if (k > .25 && k < .8) { const q = (k - .25) / .55; ctx.save(); ctx.globalAlpha = (1 - q) * .8; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; px(v.x + Math.cos(a) * (20 + q * 70), v.y + Math.sin(a) * (20 + q * 70) * .6, 6 * (1 - q), i % 2 ? '#fff' : '#ff6b75'); } ctx.restore(); }
        ctx.translate(v.x, v.y); ctx.rotate(-.25); ctx.scale(f, f);
        ctx.globalAlpha = k < .8 ? 1 : (1 - k) / .2; ctx.strokeStyle = '#d6303a'; ctx.fillStyle = 'rgba(255,240,240,.9)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, 19, 0, 6.3); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#d6303a'; ctx.font = 'bold 15px "Apple SD Gothic Neo","Malgun Gothic",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('결재', 0, 1);
        break;
      }
      case 'cloud': {   // 소화기·물·뿌리 등: 도트 뭉게구름
        for (let i = 0; i < 12; i++) {
          const a = i * 2.4, rr = v.r * (0.25 + 0.75 * k) * (0.35 + (i % 4) * 0.2);
          ctx.globalAlpha = (1 - k) * .85; px(v.x + Math.cos(a) * rr, v.y + Math.sin(a) * rr * .6, 14 + (i % 3) * 6, v.col); if (i % 3 === 0) px(v.x + Math.cos(a) * rr - 3, v.y + Math.sin(a) * rr * .6 - 3, 5, '#fff');
        }
        break;
      }
      // ---- ★4·★5 전용 스킬 이펙트 (도트 사각형 파편 기반) ----
      case 'quake': {   // 대지 충격파: 납작한 도트 링 + 튀어 오르는 돌 파편
        const r = v.r * (0.12 + k * 0.88), n = v.big ? 40 : 28;
        ctx.globalAlpha = 1 - k * .9;
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; px(v.x + Math.cos(a) * r, v.y + 20 + Math.sin(a) * r * .36, v.big ? 10 : 7, i % 3 ? v.col : '#fff'); }
        if (v.big) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + .08; px(v.x + Math.cos(a) * r * .72, v.y + 20 + Math.sin(a) * r * .26, 6, '#fff'); }
        for (let i = 0; i < (v.big ? 16 : 9); i++) { const a = i * 2.39, d = r * (.35 + (i % 4) * .13), h = Math.sin(k * Math.PI) * (26 + (i % 3) * 18); ctx.globalAlpha = 1 - k; px(v.x + Math.cos(a) * d, v.y + 20 + Math.sin(a) * d * .3 - h, 7, i % 2 ? '#8a6a4a' : v.col); }
        break;
      }
      case 'splash': {  // 물보라: 솟구쳤다 떨어지는 물방울
        const n = v.big ? 36 : 24;
        for (let i = 0; i < n; i++) {
          const a = i * 2.39, rr = v.r * (.25 + (i % 6) / 8) * Math.min(1, k * 1.6), h = Math.sin(Math.min(1, k * 1.15) * Math.PI) * (36 + (i % 5) * 14);
          ctx.globalAlpha = 1 - k * .8; px(v.x + Math.cos(a) * rr, v.y + 16 + Math.sin(a) * rr * .3 - h, 6 + (i % 3) * 2, i % 3 ? v.col : '#fff');
        }
        ctx.globalAlpha = (1 - k) * .3; ctx.fillStyle = v.col; ctx.beginPath(); ctx.ellipse(v.x, v.y + 20, v.r * Math.min(1, k * 2), v.r * .3 * Math.min(1, k * 2), 0, 0, 6.3); ctx.fill();
        break;
      }
      case 'burst': {   // 사방으로 튀는 픽셀 파편
        const n = v.n || 16, d = (v.r || 60) * (1 - Math.pow(1 - k, 2));
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + i * .9; ctx.globalAlpha = 1 - k; px(v.x + Math.cos(a) * d * (.6 + (i % 3) * .25), v.y - 8 + Math.sin(a) * d * (.5 + (i % 3) * .2) - k * 14, (v.big ? 9 : 7) * (1 - k * .5), i % 3 ? v.col : '#fff'); }
        break;
      }
      case 'palms': {   // 진수천수: 황금 손바닥이 위에서 우르르 낙하
        const n = v.n || 12, big = v.big;
        for (let i = 0; i < n; i++) {
          const kk = Math.max(0, Math.min(1, (k - i * .022) * 1.5)); if (kk <= 0) continue;
          const tx = v.at === 'all' ? lerp(120, M.SEE_X - 10, rh(7, i)) : v.x + (rh(7, i) - .5) * (v.r || 100) * 2, ty = v.at === 'all' ? 160 + rh(11, i) * 280 : v.y + (rh(11, i) - .5) * 60;
          const land = kk >= 1 ? 1 : 0, yy = lerp(ty - 240, ty, kk * kk), sz = (big ? 40 : 30) + (i % 3) * 4;
          ctx.globalAlpha = Math.min(1, kk * 3) * (1 - Math.max(0, k - .75) * 4);
          glow(tx, yy, sz * .5, '#ffd23f', .9); ctx.font = sz + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🖐️', tx, yy);
          if (kk > .9) for (let j = 0; j < 6; j++) { const a = j * 1.05 + i; px(tx + Math.cos(a) * (kk - .9) * 260, ty + 14 + Math.sin(a) * (kk - .9) * 80, 6, j % 2 ? '#fff' : '#ffd23f'); }
        }
        break;
      }
      case 'fly': {   // 거대한 회전 투척 (스패너·물결 등)
        const kk = Math.min(1, k * 1.25), x = lerp(v.x1, v.x2, kk), y = lerp(v.y1, v.y2, kk);
        for (let j = 1; j <= 8; j++) { const k2 = Math.max(0, kk - j * .03); ctx.globalAlpha = (1 - j / 9) * .6; px(lerp(v.x1, v.x2, k2), lerp(v.y1, v.y2, k2) + Math.sin(j) * 4, (v.big ? 12 : 8) - j * .6, j % 2 ? v.col : '#fff'); }
        ctx.globalAlpha = 1 - Math.max(0, k - .8) * 5; glow(x, y, (v.size || 34) * .45, v.col, .9);
        ctx.translate(x, y); ctx.rotate(k * 28); ctx.font = (v.size || 34) + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(v.sym || '🔧', 0, 0);
        break;
      }
      case 'rain': {    // 위에서 쏟아지는 상징물 (잎·동전·도장·코드·수정…)
        const n = v.n || 6;
        for (let i = 0; i < n; i++) {
          const kk = Math.max(0, Math.min(1, (k - (i % 12) * .03) * 1.7)); if (kk <= 0) continue;
          const tx = v.at === 'all' ? lerp(110, M.SEE_X, rh(3, i)) : v.x + (rh(3, i) - .5) * 120, ty = v.at === 'all' ? 150 + rh(5, i) * 290 : v.y + (rh(5, i) - .5) * 40, yy = lerp(ty - 220, ty, kk * kk);
          ctx.globalAlpha = (1 - k * .6) * Math.min(1, kk * 4); ctx.font = ((v.big ? 30 : 22) + (i % 3) * 3) + 'px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.save(); ctx.translate(tx, yy); ctx.rotate(kk * 3 + i); ctx.fillText(v.sym || '✨', 0, 0); ctx.restore();
          if (kk >= 1) for (let j = 0; j < 4; j++) px(tx + Math.cos(j * 1.6 + i) * (k * 30), ty + 10 + Math.sin(j * 1.6 + i) * 8, 5, j % 2 ? '#fff' : v.col);
        }
        break;
      }
      case 'column': {  // 낙뢰·빛기둥
        const w = (v.big ? 26 : 16) * (1 - k * .6);
        ctx.globalAlpha = 1 - k; ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = v.col; ctx.fillRect(sn(v.x - w / 2), 0, w, sn(v.y)); ctx.globalAlpha = (1 - k) * .9; ctx.fillStyle = '#fff'; ctx.fillRect(sn(v.x - w / 5), 0, Math.max(PX, w / 2.5), sn(v.y));
        ctx.globalCompositeOperation = 'source-over'; glow(v.x, v.y, 18 * (1 - k * .5), v.col, 1);
        break;
      }
      case 'lsword': {  // 빛검 베기: 교차하는 광선
        const r = v.r || 90, kk = Math.min(1, k * 2.2);
        ctx.globalAlpha = 1 - k;
        pixLine(v.x - r * kk, v.y - r * .7 * kk, v.x + r * kk, v.y + r * .5 * kk, v.col, 7, true);
        pixLine(v.x + r * kk, v.y - r * .6 * kk, v.x - r * kk, v.y + r * .6 * kk, '#fff', 5, false);
        break;
      }
      case 'rise': {   // 스킬 시전: 올라가는 도트 파티클
        ctx.globalAlpha = 1 - k;
        for (let i = 0; i < 7; i++) { const a = rh(v.s, i) * 6.283, rr = 12 + rh(v.s, i + 9) * 26; px(v.x + Math.cos(a) * rr, v.y + 30 - k * (40 + i * 6), 6 - k * 3, i % 2 ? '#fff' : v.col); }
        break;
      }
    }
    ctx.restore();
  }
  // 스킬 컷인: 발동하는 순간 캐릭터 위에 스킬명 표시 (★4·★5는 큼직한 금빛 컷인)
  function drawCutin(c) {
    const u = c.u; if (!u || u.dead) return;
    const p = c.t / c.dur, a = p < .12 ? p / .12 : p > .72 ? Math.max(0, (1 - p) / .28) : 1, big = c.tier >= 4;
    const y = u.y - 118 - (big ? 8 : 0) - p * 16;
    ctx.save(); ctx.globalAlpha = a; ctx.font = (big ? '800 16px ' : '800 12px ') + '"Apple SD Gothic Neo","Malgun Gothic",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const txt = (c.tier >= 5 ? '✨ ' : '') + c.text, w = ctx.measureText(txt).width + (big ? 26 : 18), h = big ? 28 : 20, x = Math.max(w / 2 + 4, Math.min(VIEW.w - w / 2 - 4, u.x));
    ctx.fillStyle = 'rgba(14,12,34,.88)'; ctx.strokeStyle = c.tier >= 5 ? '#ffd23f' : c.col; ctx.lineWidth = big ? 3 : 2;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 8) : ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 4; i++) px(x - w / 2 + 2 + i * (w - 4) / 3, y + h / 2 + 1, 4, i % 2 ? '#fff' : c.col);
    ctx.fillStyle = c.tier >= 5 ? '#ffe9a0' : '#fff'; ctx.fillText(txt, x, y + 1); ctx.restore();
  }
  function drawProj(p) {
    const k = Math.min(1, p.t / p.dur), arc = { wrench: 28, paper: 16, coin: 22, heart: 10, doc: 14, leaf: 12, spark: 8, data: 10, drop: 14, sound: 6 }[p.k] || 0;
    const x = lerp(p.x1, p.x2, k), y = lerp(p.y1, p.y2, k) - Math.sin(k * Math.PI) * arc;
    const tc = { wrench: '#dfe6ef', paper: '#ffffff', coin: '#ffd23f', heart: '#ff9fd0', water: '#7fd4ff', doc: '#ffffff', wave: '#ff9a9a', leaf: '#8ee06a', spark: '#ffb347', data: '#7af0ff', drop: '#8fd8ff', sound: '#d9a8ff' }[p.k];
    ctx.save();
    if (tc) for (let j = 1; j <= 4; j++) {   // 날아온 길에 남는 도트 꼬리
      const kk = Math.max(0, k - j * .05), tx = lerp(p.x1, p.x2, kk), ty = lerp(p.y1, p.y2, kk) - Math.sin(kk * Math.PI) * arc;
      ctx.globalAlpha = .55 - j * .12; px(tx, ty, 9 - j * 1.5, tc);
    }
    ctx.globalAlpha = 1; glow(x, y, 8, tc || '#fff', .8);
    ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (p.star >= 4) { const sc = p.star >= 5 ? 1.7 : 1.35; ctx.scale(sc, sc); for (let j = 0; j < 5; j++) { ctx.globalAlpha = .5 - j * .08; px(-j * 7 + Math.sin(p.t * 30 + j) * 2, Math.cos(p.t * 26 + j) * 3, 5, j % 2 ? '#fff' : (p.star >= 5 ? '#ffd23f' : '#e0b3ff')); } ctx.globalAlpha = 1; }
    switch (p.k) {
      case 'wrench': ctx.rotate(p.t * 24 + p.spin); ART.R(ctx, -2.5, -11, 5, 23, 2, '#b9c2cf', 2); ART.C(ctx, 0, -12, 6, '#b9c2cf', 2); break;
      case 'paper': ctx.rotate(p.t * 11 + p.spin); ART.R(ctx, -7, -9, 14, 18, 1.5, '#fff', 2); ctx.strokeStyle = '#8aa'; ctx.lineWidth = 1.2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-4, -4 + i * 5); ctx.lineTo(4, -4 + i * 5); ctx.stroke(); } break;
      case 'coin': ctx.scale(Math.max(.25, Math.abs(Math.cos(p.t * 14 + p.spin))), 1); ART.C(ctx, 0, 0, 8, '#ffd23f', 2.2); ctx.strokeStyle = '#a67a00'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, 6.3); ctx.stroke(); break;
      case 'heart': { const sc = 1 + Math.sin(p.t * 20) * .12; ctx.scale(sc, sc); ctx.fillStyle = '#ff7fc0'; ctx.strokeStyle = '#7a2a5a'; ctx.lineWidth = 2.4; heartPath(ctx, 9); ctx.fill(); ctx.stroke(); break; }
      case 'water': {
        ctx.rotate(Math.atan2(p.y2 - p.y1, p.x2 - p.x1)); ctx.fillStyle = '#7fd4ff'; ctx.strokeStyle = '#2b4a7a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5.5, 0, 0, 6.3); ctx.fill(); ctx.stroke(); px(-3, -2, 5, '#fff'); break;
      }
      case 'doc': ctx.rotate(p.t * 7 + p.spin); ART.R(ctx, -8, -10, 16, 20, 2, '#fff', 2); ART.C(ctx, 2, 3, 4.5, '#ff9aa2', 1.6); break;
      case 'wave': {
        for (let i = 0; i < 3; i++) { ctx.globalAlpha = 1 - i * .3; ctx.strokeStyle = '#ff9a9a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(i * 7 - 8, 0, 8 + i * 5, Math.PI * .65, Math.PI * 1.35); ctx.stroke(); }
        break;
      }
      case 'leaf': {   // 날아가는 나뭇잎 + 전지가위 칼날
        ctx.rotate(p.t * 16 + p.spin);
        ctx.fillStyle = '#5fbf3a'; ctx.strokeStyle = '#2b2540'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-10, 0); ctx.quadraticCurveTo(0, -8, 11, 0); ctx.quadraticCurveTo(0, 8, -10, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#2e7a22'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(8, 0); ctx.stroke();        px(7, -7, 5, '#cfe9b0'); px(-8, 6, 4, '#cfe9b0');
        break;
      }
      case 'spark': {   // 용접 불꽃: 주황 파편 + 흰 코어
        ctx.globalAlpha = .95;
        for (let i = 0; i < 5; i++) { const a = rh(p.spin * 97, i) * 6.283; px(Math.cos(a) * (6 + i * 3), Math.sin(a) * (6 + i * 3), 6 - i * .6, i % 2 ? '#fff6d0' : '#ff8a2b'); }
        glow(0, 0, 9, '#ffb347', 1); px(0, 0, 5, '#fff');
        break;
      }
      case 'data': {   // 전산 패킷: 파란 사각형 + 안쪽 격자
        ctx.rotate(p.t * 9 + p.spin);
        ctx.fillStyle = '#1de0c0'; ctx.strokeStyle = '#0a3b46'; ctx.lineWidth = 2;
        ctx.fillRect(-8, -8, 16, 16); ctx.strokeRect(-8, -8, 16, 16);
        ctx.fillStyle = '#eafffb'; ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = '#7af0ff'; ctx.fillRect(-6, 6, 4, 3); ctx.fillRect(2, -9, 4, 3);
        break;
      }
      case 'drop': {   // 물방울
        ctx.rotate(p.t * 6); ctx.fillStyle = '#8fd8ff'; ctx.strokeStyle = '#1f5f8a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(9, 2, 0, 10); ctx.quadraticCurveTo(-9, 2, 0, -11); ctx.closePath(); ctx.fill(); ctx.stroke();
        px(-3, 2, 4, '#fff');
        break;
      }
      case 'sound': {   // 음파 파동
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = (1 - i * .28) * .95; ctx.strokeStyle = i === 0 ? '#fff' : '#d9a8ff'; ctx.lineWidth = 4 - i * .6;
          ctx.beginPath(); ctx.arc(-i * 6, 0, 8 + i * 6, -Math.PI * .55, Math.PI * .55); ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();
  }

  /* ---------------- 그리기 ---------------- */
  let shake = 0;
  // 아군·적 공통: 머리 위의 얇은 3px 체력바 (테두리 없음)
  function hpBar(x, y, w, ratio, col) {
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - w / 2, y, w, 3);
    ctx.fillStyle = col; ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), 3);
  }
  function label(text, x, y, size, col) {
    ctx.font = `bold ${size}px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,16,34,.8)';
    ctx.strokeText(text, x, y); ctx.fillStyle = col || '#fff'; ctx.fillText(text, x, y);
  }
  function drawBubble(b, ts) {
    const u = b.u; if (!u || u.dead) return;
    const a = b.t < .15 ? b.t / .15 : b.t > b.dur - .3 ? Math.max(0, (b.dur - b.t) / .3) : 1;
    ctx.save(); ctx.globalAlpha = a;
    ctx.font = 'bold 11px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    const w = ctx.measureText(b.text).width + 14, h = 19, x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, u.x)), y = u.y - 100 - Math.min(5, b.t * 10);
    ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = '#2b2540'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 10) : ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(u.x - 5, y + h / 2 - 1); ctx.lineTo(u.x, y + h / 2 + 8); ctx.lineTo(u.x + 6, y + h / 2 - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fffdf4'; ctx.fillRect(u.x - 4, y + h / 2 - 3, 9, 4);
    ctx.fillStyle = '#2b2540'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.text, x, y + 1);
    ctx.restore();
  }
  // 굴복·갱생한 민원인: 고개 숙이고 땀 흘리며 사과하고, 단지 안쪽(왼쪽 출구)으로 얌전히 걸어 나감
  // (민원 도트는 원래 왼쪽을 보고 있어서 반전 없이 왼쪽으로 걸으면 자연스러워요)
  function drawExit(g, t) {
    // 갱생하면 몸집이 한 뼘 작아지고, 목줄 찬 보스는 일반 민원인과 비슷한 크기까지 줄어듭니다
    const baseH = ART.enemyTargetH(g.type, false), tameH = ART.enemyTargetH(g.type, true);
    const kk = g.tamed ? easeIO(Math.min(1, g.t / .9)) : 0;
    const kscale = g.tamed ? lerp(1, tameH / baseH, kk) : .88;
    const hh = ART.enemyH(g.type, g.tamed) * kscale;
    ctx.save();
    ctx.translate(g.x, g.y);
    // 험악한 붉은기 대신 부드러운 파스텔 후광
    const halo = ctx.createRadialGradient(0, -hh * .45, 2, 0, -hh * .45, hh * .95);
    halo.addColorStop(0, g.tamed ? 'rgba(196,255,216,.46)' : 'rgba(255,224,240,.42)');
    halo.addColorStop(.6, 'rgba(214,240,255,.20)'); halo.addColorStop(1, 'rgba(214,240,255,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.ellipse(0, -hh * .42, hh * .92, hh * .82, 0, 0, 6.3); ctx.fill();
    ctx.rotate(-.13 - Math.sin(g.t * 9 + g.bob) * .015);   // 수그린 자세 + 종종걸음
    if ('filter' in ctx) ctx.filter = 'saturate(.42) brightness(1.12) contrast(.92)';   // 순해진 파스텔 톤
    ART.enemy(ctx, g.type, 0, 0, 50, t, { moving: true, seed: g.bob, tamed: g.tamed, kscale });
    if ('filter' in ctx) ctx.filter = 'none';
    ctx.restore();
    // 머리 위 반짝이: 순해졌다는 표시
    for (let i = 0; i < 3; i++) {
      const ph = (g.t * 1.15 + i * .34) % 1, a = Math.sin(ph * Math.PI);
      if (a < .06) continue;
      const sx = g.x + (i - 1) * hh * .46, sy = g.y - hh * (i === 1 ? 1.0 : .88) - ph * 10;
      ctx.save(); ctx.globalAlpha = a * .95;
      px(sx, sy, 4, '#fff8cc'); px(sx - 5, sy, 2, '#ffd9ef'); px(sx + 5, sy, 2, '#ffd9ef'); px(sx, sy - 5, 2, '#d8f6ff'); px(sx, sy + 5, 2, '#d8f6ff');
      ctx.restore();
    }
    for (let i = 0; i < 2; i++) { const f = (g.t * 1.3 + i * .5) % 1; ctx.save(); ctx.globalAlpha = 1 - f; px(g.x + 10 + i * 9, g.y - hh * .85 + f * 16, 5, '#8fd8ff'); ctx.restore(); }   // 땀방울
    if (g.msg && g.t < 1.9) {
      const a = g.t < .15 ? g.t / .15 : g.t > 1.6 ? Math.max(0, (1.9 - g.t) / .3) : 1;
      ctx.save(); ctx.globalAlpha = a; ctx.font = 'bold 13px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      const txt = g.msg.replace(/^"|"$/g, ''), w = ctx.measureText(txt).width + 18, h = 24, x = Math.max(w / 2 + 4, Math.min(VIEW.w - w / 2 - 4, g.x)), y = g.y - hh - 14 - (g.msgDy || 0) - Math.min(6, g.t * 10);
      ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = '#2b2540'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 10) : ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(g.x - 5, y + h / 2 - 1); ctx.lineTo(g.x, y + h / 2 + 8); ctx.lineTo(g.x + 6, y + h / 2 - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fffdf4'; ctx.fillRect(g.x - 4, y + h / 2 - 3, 9, 4);
      ctx.fillStyle = '#2b2540'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 1); ctx.restore();
    }
  }
  /* ---------------- 상단 배너 ----------------
   * ★5 스킬 배너가 여러 개 동시에 터져도 글자가 뭉개지지 않도록
   * 최대 2개를 세로로 나눠 놓고, 나머지는 순서를 기다렸다가 차례로 보여 줍니다. */
  const bannerState = { B: null, q: [], slots: [null, null], seen: new WeakSet() };
  function bannerSlots() {
    const s = bannerState, n = VIEW.oy > 0 ? 1 : 2;   // 좁은 화면은 한 개씩 차례로
    if (!B) return [];
    if (s.B !== B || s.slots.length !== n) { s.B = B; s.q = []; s.slots = new Array(n).fill(null); s.seen = new WeakSet(); }
    B.banners.forEach(b => { if (b.t >= 0 && !s.seen.has(b)) { s.seen.add(b); s.q.push(b); } });
    if (s.q.length > 4) s.q.splice(0, s.q.length - 4);   // 너무 밀린 배너는 버립니다
    for (let i = 0; i < n; i++) {
      const cur = s.slots[i];
      if (cur && cur.b.t >= cur.dur) s.slots[i] = null;   // 배너 자기 시간이 다 되면 자리를 비웁니다
      if (!s.slots[i] && s.q.length) { const b = s.q.shift(); b.t = 0; s.slots[i] = { b, dur: Math.max(1.1, b.dur) }; }   // 기다린 배너는 처음부터 보여 줍니다
    }
    return s.slots;
  }
  function drawBannerAt(b, p, y, k) {
    const a = p < .12 ? p / .12 : p > .82 ? Math.max(0, (1 - p) / .18) : 1;
    const sc = (1 + (p < .12 ? (1 - p / .12) * .3 : 0)) * k;
    ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.translate(VIEW.w / 2, y); ctx.scale(sc, sc);
    const grad = ctx.createLinearGradient(-VIEW.w / 2, 0, VIEW.w / 2, 0); grad.addColorStop(0, 'rgba(30,20,60,0)'); grad.addColorStop(.16, 'rgba(30,20,60,.88)'); grad.addColorStop(.84, 'rgba(30,20,60,.88)'); grad.addColorStop(1, 'rgba(30,20,60,0)');
    ctx.fillStyle = grad; ctx.fillRect(-VIEW.w / 2, -23, VIEW.w, 46);
    label(b.text, 0, -6, 21, '#ffe08a'); label(b.sub || '', 0, 13, 12, '#e6ddff');
    ctx.restore();
    return { y0: y - 23 * sc, y1: y + 23 * sc };
  }
  function drawBanners() {
    if (!B || !G || (G.phase !== 'battle' && G.phase !== 'result' && G.phase !== 'over')) return [];
    const narrow = VIEW.oy > 0;
    const y0 = narrow ? 104 : 62;     // 좁은 화면은 잘려 보이는 위쪽을 피해 조금 내립니다
    const out = [];
    bannerSlots().forEach((sl, i) => {
      if (!sl) return;
      const p = sl.b.t / sl.dur; if (p < 0 || p >= 1) return;   // 배너 자기 시간 기준으로 진행
      out.push(drawBannerAt(sl.b, p, y0 + i * 52, i ? .84 : 1));
    });
    return out;
  }
  // 보스: 1.5초 전면 배너 + 화면 상단 전용 체력 게이지
  function drawBossUI(ts) {
    if (!B) return;
    const oy = VIEW.oy || 0, bb = B.bossBanner;
    if (bb) {
      const p = (B.t - bb.at) / 1.5;
      if (p >= 0 && p < 1) {
        const a = p < .12 ? p / .12 : p > .8 ? (1 - p) / .2 : 1, cy = oy + VIEW.h / 2 - 20, h = 118, slide = (1 - Math.min(1, p / .15)) * 160;
        ctx.save(); ctx.globalAlpha = a * .86; ctx.fillStyle = '#12081a'; ctx.fillRect(0, cy - h / 2, W, h);
        ctx.globalAlpha = a; ctx.fillStyle = '#ff4d4d'; ctx.fillRect(0, cy - h / 2, W, 5); ctx.fillRect(0, cy + h / 2 - 5, W, 5);
        for (let i = 0; i < 14; i++) { ctx.fillStyle = i % 2 ? '#ffd23f' : '#222'; ctx.fillRect(i * 70 - (p * 140) % 140, cy - h / 2 + 5, 35, 5); ctx.fillRect(i * 70 - (p * 140) % 140, cy + h / 2 - 10, 35, 5); }
        ctx.translate(slide, 0);
        label('⚠ 보스 등장 ⚠', W / 2, cy - 24, 22, '#ff8a8a');
        label(bb.emoji + ' ' + bb.name, W / 2, cy + 18, 38, '#ffe27a');
        ctx.restore();
      }
    }
    const boss = B.enemies.find(e => !e.dead && ENEMIES[e.type].boss && e.type !== 'raid' && e.x <= W + 40);
    if (boss) {
      const d = ENEMIES[boss.type], w = 420, x = (W - w) / 2, y = oy + 14, r = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
      ctx.save(); ctx.fillStyle = 'rgba(18,8,26,.7)'; ART.rr(ctx, x - 8, y - 6, w + 16, 40, 8); ctx.fill();
      label(d.emoji + ' ' + d.name, W / 2, y + 6, 13, '#ffe9a0');
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, y + 17, w, 10);
      const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#ff5a5a'); g.addColorStop(1, '#ff9a4d');
      ctx.fillStyle = g; ctx.fillRect(x, y + 17, w * r, 10);
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(x, y + 17, w * r, 3);
      ctx.restore();
    }
  }
  function drawZone(ts) {
    const picked = !!selUnit();
    ART.rr(ctx, ZONE.x0 - 40, ZONE.y0 - 38, ZONE.x1 - ZONE.x0 + 80, ZONE.y1 - ZONE.y0 + 76, 18);
    ctx.fillStyle = picked ? 'rgba(255,240,170,.28)' : 'rgba(255,255,255,.14)'; ctx.fill();
    ctx.setLineDash([9, 7]); ctx.lineWidth = 3; ctx.strokeStyle = picked ? '#ffe27a' : 'rgba(255,255,255,.7)'; ctx.stroke(); ctx.setLineDash([]);
    label(picked ? '👆 세울 곳을 누르세요' : '배치 구역 — 직원을 끌어서 원하는 곳에 세우세요', (ZONE.x0 + ZONE.x1) / 2, ZONE.y1 + 56, 14, picked ? '#ffe27a' : '#fff');
    const k = (Math.sin(ts / 350) + 1) * 6;
    label('민원이 오는 방향 ▶', 760 + k, 84, 15, '#fff');
  }

  /* ---------------- 직원 이름표: 옆 유닛과 겹치지 않게 줄(lane)을 나눠 위로 쌓습니다 ---------------- */
  const LBL = { lhGap: 2, laneGap: 13, padX: 3 };
  let labelPlan = new Map(), labelBands = [];
  const lblK = () => VIEW.w < 700 ? 1.35 : 1;   // 좁은 화면에서는 판이 작게 보여 글자를 키웁니다
  const fontFor = (size) => `bold ${size}px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif`;
  function textW(text, size) { ctx.font = fontFor(size); return ctx.measureText(text).width; }

  // 이름표: 등급 무관 ★1부터 '이름 ★N' 한 줄 칩
  function unitLines(u) {
    const star = u.star || 1, k = lblK(), narrow = VIEW.w < 700;
    const nm = M.unitName(u.key, u.grade || 0, star);
    const col = star >= 5 ? '#ffd23f' : star >= 4 ? '#e8c3ff' : (u.grade ? M.GRADES[u.grade].col : '#ffffff');
    const eq = (u.items || []).map(k => M.ITEMS[k] ? M.ITEMS[k].emoji : '').join('');
    const full = nm + ' ★' + star + eq, shortNm = nm.replace(/\s+/g, '');
    return [{ text: narrow ? shortNm.slice(0, 3) + ' ★' + star + eq : full, short: shortNm.slice(0, 2) + ' ★' + star + eq, size: Math.round(11 * k), col }];
  }
  function buildLabelPlan() {
    labelPlan = new Map();
    const showStar = !!(G && (G.phase === 'prep' || G.phase === 'draft'));
    const arr = [];
    if (B && G && G.phase !== 'prep' && G.phase !== 'draft') B.units.forEach(u => { if (!u.dead) arr.push({ id: u.id, u, x: u.x, y: u.y - 4 }); });
    else if (G) G.roster.forEach(u => { if (u.pos) arr.push({ id: u.id, u, x: u.pos.x, y: u.pos.y - 4 }); });
    const items = arr.map(o => {
      const lines = unitLines(o.u);
      if (!lines.length) return null;
      const w = Math.max.apply(null, lines.map(l => textW(l.text, l.size))) + LBL.padX * 2;
      const wShort = Math.max.apply(null, lines.map(l => textW(l.short, l.size))) + LBL.padX * 2;
      const h = lines.reduce((a, l) => a + l.size + LBL.lhGap, 0);
      return { id: o.id, u: o.u, x: o.x, lines, w, wShort, h, bottom: o.y - 58 };   // 체력바(머리 위) 6px 위
    }).filter(Boolean);
    // ★ 높은 직원(이름표가 긴 유닛)부터 자리를 잡고, 같은 급이면 왼쪽부터
    items.sort((a, b) => (b.u.star - a.u.star) || (a.x - b.x));
    const placed = [], lanes = VIEW.oy > 0 ? 2 : 3;
    items.forEach(it => {
      let best = null;
      for (let lane = 0; lane < lanes && !best; lane++) {
        const bottom = it.bottom - lane * LBL.laneGap;
        const cand = { cx: it.x, x0: it.x - it.w / 2, x1: it.x + it.w / 2, y0: bottom - it.h, y1: bottom, lines: it.lines };
        if (!placed.some(p => cand.x0 < p.x1 - 1 && cand.x1 > p.x0 + 1 && cand.y0 < p.y1 - 1 && cand.y1 > p.y0 + 1)) best = cand;
      }
      if (!best) {   // 자리가 없으면 이름을 줄여서 맨 위 줄에 놓습니다 (별은 그대로 보이게)
        const bottom = it.bottom - (lanes - 1) * LBL.laneGap;
        const lines = it.lines.map(l => Object.assign({}, l, { text: l.short }));
        best = { cx: it.x, x0: it.x - it.wShort / 2, x1: it.x + it.wShort / 2, y0: bottom - it.h, y1: bottom, lines };
      }
      placed.push(best);
      // 화면 밖으로 나가지 않게 가운데를 살짝 당깁니다
      const half = (best.x1 - best.x0) / 2;
      const cx = Math.max(half + 2, Math.min(VIEW.w - half - 2, best.cx));
      let cur = best.y1, out = [];
      for (let i = best.lines.length - 1; i >= 0; i--) { const l = best.lines[i]; cur -= l.size / 2; out.push({ text: l.text, x: cx, y: cur, size: l.size, col: l.col }); cur -= l.size / 2 + LBL.lhGap; }
      labelPlan.set(it.id, out);
    });
  }
  function flushLabels() {
    if (!labelPlan.size) return;
    labelPlan.forEach(list => {
      if (!list.length) return;
      // 이름표 뒤에 얇은 판을 깔아 도트 위에서도 읽히게 합니다
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      list.forEach(L => { if (labelBands.some(b => L.y > b.y0 - 3 && L.y < b.y1 + 3)) return; x0 = Math.min(x0, L.x - textW(L.text, L.size) / 2); x1 = Math.max(x1, L.x + textW(L.text, L.size) / 2); y0 = Math.min(y0, L.y - L.size / 2); y1 = Math.max(y1, L.y + L.size / 2); });
      if (x1 <= x0) return;
      ctx.save(); ctx.globalAlpha = .34; ctx.fillStyle = '#1b1630';
      ART.rr(ctx, x0 - 4, y0 - 2, x1 - x0 + 8, y1 - y0 + 4, 4); ctx.fill(); ctx.restore();
      list.forEach(L => {
        if (labelBands.some(b => L.y > b.y0 - 3 && L.y < b.y1 + 3)) return;   // 배너 자리는 비워 둡니다
        label(L.text, L.x, L.y, L.size, L.col);
      });
    });
  }

  function drawUnit(u, x, y, ts, st) {
    const g = u.grade || 0, gc = M.GRADES[g].col;
    if (g) { // 등급 오라
      ctx.save(); ctx.globalAlpha = .28 + .1 * Math.sin(ts / 260); ctx.fillStyle = gc;
      ctx.beginPath(); ctx.ellipse(x, y + 38, 30 + g * 3, 10 + g, 0, 0, 6.3); ctx.fill(); ctx.restore();
    }
    st.star = u.star;
    ART.person(ctx, u.key, x, y, ts / 1000, st);
    if (u.star >= 4) { ctx.save(); ctx.globalAlpha = .22 + .1 * Math.sin(ts / 200); const ec = M.elCol(u.key); ctx.fillStyle = u.star >= 5 ? '#ffd23f' : ec; ctx.beginPath(); ctx.ellipse(x, y + 38, 34, 11, 0, 0, 6.3); ctx.fill(); ctx.restore(); }
    // 이름·직급·별 라벨은 draw() 끝에서 한 번에 그립니다 (겹침 방지)
  }

  let lastFit = 0;
  // 겨울 리조트 단지: 하늘에서 천천히 내리는 눈송이
  function drawSnow(t) {
    ctx.save(); ctx.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) {
      const sp = 22 + (i % 7) * 7, x = ((i * 137.5) % W + Math.sin(t * .7 + i) * 14 + W) % W, y = ((i * 53 + t * sp) % (H + 20)) - 10, s = 1.5 + (i % 3) * 1.1;
      ctx.globalAlpha = .55 + (i % 4) * .12; ctx.fillRect(Math.round(x), Math.round(y), s, s);
    }
    ctx.restore();
  }
  function draw(ts) {
    const t = ts / 1000;
    if (ts - lastFit > 700) { lastFit = ts; fitRes(); }
    ctx.setTransform(RS, 0, 0, RS, 0, 0);
    ctx.clearRect(0, 0, VIEW.w, VIEW.h);
    ctx.save(); ctx.translate(0, -VIEW.oy);
    if (shake > 0) { ctx.translate((Math.random() - .5) * shake * 14, (Math.random() - .5) * shake * 14); shake = Math.max(0, shake - 0.05); }
    { const th = G && G.camp ? M.campPos(G).si % 5 : 0; if (th !== BGth) { BGth = th; BG = ART.makeBackground(W, H, LANES, null, DOORX, RS, th); } }
    ctx.drawImage(BG, 0, 0, W, H);
    SND.bgm(G && G.phase === 'battle' && B && !B.over ? 'battle' : 'prep');
    if (BGth === 3) drawSnow(t);
    const inPrep = G && (G.phase === 'prep' || G.phase === 'draft');
    buildLabelPlan();
    if (inPrep) {
      drawZone(ts);
      G.roster.filter(u => u.pos).sort((a, b) => a.pos.y - b.pos.y).forEach(u => {
        const x = u.pos.x, y = u.pos.y, dragging = drag && drag.id === u.id && drag.moved;
        if (sel === u.id) {
          ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y + 38, 30, 10, 0, 0, 6.3); ctx.stroke();
          ctx.fillStyle = 'rgba(255,179,71,.25)'; ctx.fill();
        }
        drawUnit(u, x, y - (dragging ? 10 : 4), ts, { seed: u.id, showStar: true });
      });
    }
    for (let i = prepFx.length - 1; i >= 0; i--) { const v = prepFx[i]; v.t += 1 / 60; if (v.t >= v.dur) prepFx.splice(i, 1); else drawVfx(v); }
    if (B && G && G.phase === 'battle') {   // 단지 경계(민원 대기 구역) — 좁은 화면에서도 얇게 보이게
      const bx = M.SEE_X, wide = VIEW.w > 700;
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,' + (wide ? .28 : .4) + ')'; ctx.lineWidth = wide ? 2 : 1.5; ctx.setLineDash(wide ? [10, 9] : [6, 6]); ctx.beginPath(); ctx.moveTo(bx, 120); ctx.lineTo(bx, 470); ctx.stroke(); ctx.setLineDash([]);
      const gr = ctx.createLinearGradient(bx, 0, VIEW.w, 0); gr.addColorStop(0, 'rgba(20,16,40,.0)'); gr.addColorStop(1, 'rgba(20,16,40,.28)'); ctx.fillStyle = gr; ctx.fillRect(bx, 120, VIEW.w - bx, 350);
      ctx.font = wide ? '700 13px sans-serif' : '700 10px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.fillText(wide ? '단지 경계 · 민원 대기 구역 ▶' : '경계 ▶', bx + (wide ? 10 : 4), 138); ctx.restore();
    }
    if (B && G && (G.phase === 'battle' || G.phase === 'result' || G.phase === 'over')) {
      const items = [];
      B.ghosts.forEach(g => items.push({ y: g.y - 1, f() {
        if (g.exit) { drawExit(g, t); return; }
        const k = g.t / .45; ctx.save(); ctx.translate(g.x, g.y - k * 34); ctx.rotate(k * 4.5 * g.dir); ctx.globalAlpha = 1 - k;
        ART.enemy(ctx, g.type, 0, 0, 50, t, { moving: false, kscale: 1 - .35 * k }); ctx.restore();
      } }));
      B.units.forEach(u => items.push({ y: u.y, f() {
        const k = u.anim > 0 ? 1 - u.anim / 0.24 : 0;
        // 준비 동작(뒤로 젖힘) → 빠른 타격 → 부드럽게 복귀
        const swingAmt = k <= 0 ? 0 : (k < .3 ? lerp(0, .8, easeIO(k / .3)) : k < .55 ? lerp(.8, -1.6, easeIO((k - .3) / .25)) : lerp(-1.6, 0, easeIO((k - .55) / .45)));
        const strike = k <= 0 ? 0 : (k < .3 ? lerp(0, -4, easeIO(k / .3)) : k < .55 ? lerp(-4, 11, easeIO((k - .3) / .25)) : lerp(11, 0, easeIO((k - .55) / .45)));
        const casting = u.cast > 0;
        const lunge = (u.anim > 0 ? strike : 0) * u.face + (u.flash > 0 ? (u.kick || 0) * 4 : 0) + (u.dash > 0 ? Math.sin((1 - u.dash / 0.16) * Math.PI) * 12 * u.face : 0);
        // 스쿼시(웅크림) → 스트레치(쭉 뻗으며 도약) → 복귀
        const sq = k <= 0 ? 0 : (k < .3 ? easeIO(k / .3) : k < .55 ? -easeIO((k - .3) / .25) : -(1 - easeIO((k - .55) / .45)));
        const sx = u.anim > 0 ? 1 + (sq > 0 ? sq * .10 : sq * .16) : (casting ? 1 + Math.sin(ts / 40) * .03 : 0), sy = u.anim > 0 ? 1 - (sq > 0 ? sq * .10 : sq * .14) : (casting ? 1 - Math.sin(ts / 40) * .03 : 0);
        const st = { sx, sy, hit: u.flash > 0, lunge, seed: u.bob, flip: u.face < 0, walk: u.moving, swing: casting ? -2.5 : swingAmt, cheer: casting ? 1 : 0, shout: u.anim > 0 || casting, lean: u.anim > 0 ? Math.sin(k * Math.PI) : 0 };
        if (u.dead) { drawUnit(u, u.x, u.y - 4, ts, { dead: true, deadT: u.deadT, seed: u.bob, flip: u.face < 0 }); return; }
        if (casting) {   // 속성 컬러 오라 링 (도트)
          const col = M.elCol(u.key), cp = 1 - u.cast / 0.4; ctx.save();
          for (let i = 0; i < 20; i++) { const a = i * Math.PI * 2 / 20 + ts / 400; ctx.globalAlpha = .85 - cp * .4; px(u.x + Math.cos(a) * (30 + cp * 12), u.y + 36 + Math.sin(a) * (11 + cp * 4), 6, i % 3 ? col : '#fff'); }
          ctx.globalAlpha = .22; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(u.x, u.y + 36, 32 + cp * 12, 12 + cp * 4, 0, 0, 6.3); ctx.fill(); ctx.restore();
        }
        const jy = u.jump > 0 ? Math.sin((1 - u.jump / 0.4) * Math.PI) * 18 : 0;
        drawUnit(u, u.x, u.y - 4 - jy, ts, st);
        if (u.flash > 0) { ctx.globalAlpha = .18; ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(u.x, u.y, 34, 0, 6.3); ctx.fill(); ctx.globalAlpha = 1; }
        hpBar(u.x, u.y - 56, 40, u.hp / u.maxHp, '#58d68d');
        if (u.shield > 0) { ctx.strokeStyle = 'rgba(140,210,255,.95)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(u.x, u.y, 42, 0, 6.3); ctx.stroke(); }
        if (u.buffT > 0) label('⚡', u.x + 26, u.y - 28, 16);
        if (u.coffeeT > 0) label('☕', u.x - 26, u.y - 28, 16);
        if (u.ally) label('🤝 지원', u.x, u.y - 78, 11, '#9fe8ff');
      } }));
      B.enemies.forEach(e => items.push({ y: e.y, f() {
        const d = ENEMIES[e.type], k = e.anim > 0 ? 1 - e.anim / 0.26 : 0, lunge = e.anim > 0 ? -Math.sin(k * Math.PI) * 12 : 0;
        const es = ART.enemySize(e.type), top = Math.max(20, ART.enemyH(e.type) - 38);   // 통일된 목표 높이 기준 머리 위 여백
        // 맞았을 때 살짝 미끄러지는 넉백 (그리는 위치만)
        const nx = e.x + (e.nudgeT > 0 ? Math.sin((1 - e.nudgeT / 0.16) * Math.PI) * (e.nudge || 0) * (e.nudgeDir || 1) : 0);
        ART.enemy(ctx, e.type, nx, e.y, es, t, { lunge, flash: e.flash > 0, seed: e.bob, moving: e.moving && e.stunT <= 0, squash: e.anim > 0 ? Math.sin(k * Math.PI) : 0 });
        if (e.stunT > 0) label('💫', nx, e.y - top - 6, 18);
        else if (e.slowT > 0) label('🐌', nx + top * .7, e.y - top * .55, 15);
        if (e.weakT > 0) label('💗', nx - top * .7, e.y - top * .55, 14);
        hpBar(nx, e.y - top - 2, d.boss ? 70 : 40, e.hp / e.maxHp, '#ff6b6b');
      } }));
      items.sort((a, b) => a.y - b.y).forEach(i => i.f());
      B.vfx.forEach(drawVfx);
      B.proj.forEach(drawProj);
      (B.cutins || []).forEach(drawCutin);
      B.puffs.forEach(p => {
        const k = p.t / .45; ctx.globalAlpha = 1 - k; ctx.fillStyle = '#fff';
        for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4, r = (p.big ? 40 : 22) * k; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, (p.big ? 9 : 5) * (1 - k * .5), 0, 6.3); ctx.fill(); }
        ctx.globalAlpha = 1;
      });
      if (B.bcT > 0) { ctx.globalAlpha = .10 + .05 * Math.sin(ts / 90); ctx.fillStyle = '#ffd36b'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      B.bubbles.forEach(b => drawBubble(b, ts));
      B.fx.forEach(f => { ctx.globalAlpha = Math.max(0, 1 - f.t / .9); label(f.text, f.x, f.y, f.size || 16, f.col); ctx.globalAlpha = 1; });
      labelBands = drawBanners();
      drawBossUI(ts);
      flushLabels();
    } else {
      labelBands = [];
      if (inPrep) flushLabels();
    }
    ctx.restore();
  }

  /* ---------------- 메인 루프 ---------------- */
  function pushTicker(q) {
    const now = performance.now();
    if (now - tickerAt < 1200) return;
    if (q.text === lastQuip) return;   // 같은 대사 연속 출력 방지
    lastQuip = q.text; tickerAt = now;
    const el = document.createElement('div');
    el.innerHTML = `${eImg(q.type, 'pe tk')}<span></span>`; el.lastChild.textContent = q.text;
    const t = $('ticker'); t.appendChild(el);
    while (t.children.length > 3) t.removeChild(t.firstChild);
    setTimeout(() => el.remove(), 4000);
  }
  let leakSeen = 0, repShown = -1, refreshAt = 0;
  function frame(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    if (G && G.phase === 'battle' && B && !B.over && modal.hidden && !paused) {
      acc += dt * speed;
      let n = 0;
      while (acc >= 1 / 30 && n++ < 12) { M.stepBattle(B, 1 / 30); acc -= 1 / 30; if (B.over) break; }
      if (B.snd && B.snd.length) { B.snd.splice(0, 40).slice(0, 8).forEach(k => sfx(k)); }   // 이번 프레임에 쌓인 전투 효과음 재생 (동시에 너무 많이 울리지 않게 제한)
      if (B.shake > 0) { shake = Math.max(shake, B.shake); B.shake = 0; }
      if (B.bcT > 0) shake = Math.max(shake, 0.3);
      updateSkills();
      if (B.quip.length) { pushTicker(B.quip.shift()); B.quip.length = 0; }
      if (B.leaked !== leakSeen) { if (B.leaked > leakSeen) { sfx('leak'); shake = 0.6; } leakSeen = B.leaked; }
      if (Math.round(B.rep) !== repShown || B.over || ts - refreshAt > 400) { repShown = Math.round(B.rep); refreshAt = ts; refresh(); }
      if (B.over) { G.phase = 'result'; leakSeen = 0; setTimeout(finishBattle, B.hadBoss && B.over === 'win' ? 2200 : 600); }   // 보스 격파 연출(목줄·사과·왼쪽 퇴장)을 충분히 보여준 뒤 결과 창
    } else if (G && G.phase === 'result' && B) M.stepFx(B, dt * speed);   // 결과 창이 뜨기 전까지 퇴장 연출 계속
    else if (!G || G.phase !== 'battle') leakSeen = 0;
    draw(ts);
    requestAnimationFrame(frame);
  }

  // 테스트/디버그용 훅
  window.__mw = { get G() { return G; }, get B() { return B; }, M, startRun, startBattle, refresh, showMerge, setSpeed(n) { speed = n; }, draw, frameOnce(ts) { last = (ts || 0) - 16; frame(ts || 16); }, goTitle, togglePause };

  // 픽셀 도트 PNG 로드 → 초상화 캐시 비우고 화면 다시 그리기
  if (ART.loadSprites) ART.loadSprites(() => {
    Object.keys(portraits).forEach(k => { delete portraits[k]; });
    if (G && (G.phase === 'prep' || G.phase === 'draft')) refresh();
  });

  $('bMute').textContent = muted ? '🔇' : '🔊';
  showTitle();
  requestAnimationFrame(frame);
})();
