/* ==========================================================================
 * 민원 방어대 - 화면/조작 (game.js)
 * ========================================================================== */
(function () {
  'use strict';
  const M = window.MW;
  const { W, H, LANES, COLX, DOORX, UNITS, ENEMIES, RELICS, SYNERGY } = M;
  const $ = (id) => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  const params = new URLSearchParams(location.search);
  if (params.get('seed')) M.setSeed(Number(params.get('seed')));

  let G = null, B = null, sel = null, speed = 1, acc = 0, last = 0, tickerAt = 0;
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
  let ac = null;
  function sfx(kind) {
    if (muted) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const t = ac.currentTime;
      const tone = (f, d, type, v, at) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type || 'square'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(v || 0.05, t + (at || 0)); g.gain.exponentialRampToValueAtTime(0.0001, t + (at || 0) + d);
        o.start(t + (at || 0)); o.stop(t + (at || 0) + d + 0.02);
      };
      if (kind === 'hire') { tone(523, .1, 'triangle', .08); tone(784, .15, 'triangle', .08, .09); }
      else if (kind === 'click') tone(440, .05, 'triangle', .05);
      else if (kind === 'start') { tone(330, .1, 'square', .06); tone(440, .1, 'square', .06, .1); tone(660, .2, 'square', .06, .2); }
      else if (kind === 'win') { [523, 659, 784, 1046].forEach((f, i) => tone(f, .18, 'triangle', .08, i * .1)); }
      else if (kind === 'lose') { [392, 330, 262, 196].forEach((f, i) => tone(f, .22, 'sawtooth', .06, i * .14)); }
      else if (kind === 'leak') tone(150, .15, 'sawtooth', .07);
    } catch (e) { /* 소리 실패는 무시 */ }
  }

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 1800);
  }

  /* ---------------- 모달 ---------------- */
  const modal = $('modal'), box = $('modalBox');
  function openModal(html) { box.innerHTML = html; modal.hidden = false; box.scrollTop = 0; }
  function closeModal() { modal.hidden = true; box.innerHTML = ''; }
  const stars = (n) => '★'.repeat(n);
  const tagHtml = (tags) => tags.map(t => `<span>${t}</span>`).join('');
  const RAR = ['', '일반', '숙련', '에이스'];

  function unitCardHtml(key, extra) {
    const d = UNITS[key];
    return `<span class="em">${d.emoji}</span><span class="nm">${d.name}</span>
      <span class="tg">${tagHtml(d.tags)}</span><span class="rar">${RAR[d.rar]} · ${d.skill}</span>
      <span class="ds">${d.desc}</span>${extra || ''}`;
  }

  /* ---------------- 흐름 ---------------- */
  function showTitle() {
    openModal(`
      <div class="title-art">🏢🛡️</div>
      <h2 class="center">민원 방어대</h2>
      <p class="sub center">관리사무소 24시 — 직원을 뽑고, 배치하고, 민원을 막아내세요</p>
      <div class="sub">
        <b>1.</b> 매일 아침 이력서 3장 중 한 명을 <b>채용</b>해요. 같은 직원이 또 오면 <b>승진(★)</b>해서 강해져요.<br>
        <b>2.</b> 직원을 단지 배치도 칸에 <b>세워요</b>. 앞줄은 버티고, 뒷줄은 멀리서 쏴요.<br>
        <b>3.</b> 같은 직군을 모으면 <b>시너지</b>가 발동해요. (현장 · 사무 · 베테랑 · 신입)<br>
        <b>4.</b> ▶ 근무 시작! 전투는 자동이에요. 민원이 입구까지 닿으면 <b>평판</b>이 깎여요.<br>
        <b>5.</b> ${M.FINAL_DAY}일차 <b>입주자대표회의</b>를 막아내면 클리어!
      </div>
      <p class="sub center">최고 기록 ${best() ? best() + '일차' : '없음'} · 클리어 ${wins()}회</p>
      <div class="row"><button class="btn go" id="mStart">▶ 첫 출근하기</button></div>`);
    $('mStart').onclick = () => { sfx('start'); startRun(); };
  }

  function startRun() {
    G = M.newGame(); M.startRun(G); B = null; sel = null;
    closeModal(); beginDraft();
  }

  function beginDraft() {
    G.phase = 'draft'; refresh();
    if (G.draftsLeft > 0) showDraft(M.draftOptions(G, 3));
    else enterPrep();
  }

  function showDraft(opts, rerolled) {
    const first = G.day === 1;
    const html = opts.map((k, i) => {
      const has = G.roster.find(u => u.key === k && u.star < 3);
      const ok = M.canHire(G, k);
      const note = has ? `<span class="st">⭐ 승진! (${stars(has.star)} → ${stars(has.star + 1)})</span>` :
        (ok ? '' : '<span class="st">자리 부족 · 먼저 퇴사시키세요</span>');
      return `<button class="card" data-k="${k}" ${ok ? '' : 'disabled'}>${unitCardHtml(k, note)}</button>`;
    }).join('');
    openModal(`
      <h2>📑 ${G.day}일차 면접</h2>
      <p class="sub">${first ? '첫날은 <b>세 명</b>을 뽑아 팀을 꾸려요! ' : ''}이력서 한 장을 골라 채용하세요. 남은 채용 ${G.draftsLeft}회 · 💰 ${G.gold}</p>
      <div class="cards">${html}</div>
      <div class="row">
        <button class="btn" id="mReroll" ${G.gold < 2 ? 'disabled' : ''}>🔄 다시 보기 (2💰)</button>
        <button class="btn" id="mSkip">건너뛰고 +3💰</button>
      </div>`);
    box.querySelectorAll('.card').forEach(b => b.onclick = () => {
      const k = b.dataset.k; const r = M.hire(G, k);
      if (!r.ok) { toast('자리가 부족해요'); return; }
      sfx('hire'); G.draftsLeft--;
      toast(r.merged ? `${UNITS[k].name} 승진! ${stars(r.merged.star)}` : `${UNITS[k].name} 입사!`);
      closeModal(); refresh(); afterPick();
    });
    $('mReroll').onclick = () => { if (G.gold >= 2) { G.gold -= 2; sfx('click'); refresh(); showDraft(M.draftOptions(G, 3), true); } };
    $('mSkip').onclick = () => { G.gold += 3; G.draftsLeft--; sfx('click'); closeModal(); refresh(); afterPick(); };
  }
  function afterPick() {
    if (G.draftsLeft > 0) showDraft(M.draftOptions(G, 3)); else enterPrep();
  }

  function enterPrep() {
    G.phase = 'prep'; sel = null; refresh();
  }

  function startBattle() {
    if (G.phase !== 'prep') return;
    if (!M.boardUnits(G).length) { toast('배치된 직원이 없어요!'); return; }
    sfx('start'); sel = null;
    B = M.createBattle(G); acc = 0; G.phase = 'battle';
    $('ticker').innerHTML = '';
    refresh();
  }

  function finishBattle() {
    const res = M.applyDayResult(G, B);
    if (!res.win) {
      G.phase = 'over'; sfx('lose'); refresh();
      const prevBest = best();
      if (G.day > prevBest) store.set('mw_best', String(G.day));
      openModal(`
        <div class="title-art">😵</div>
        <h2 class="center">${G.day}일차에 무너졌어요</h2>
        <p class="sub center">평판이 바닥나 관리소가 마비됐습니다…</p>
        <div class="kv"><span>도달한 날</span><b>${G.day}일차</b><span>처리한 민원</span><b>${G.stats.kills}건</b>
          <span>놓친 민원</span><b>${G.stats.leaked}건</b><span>최고 기록</span><b>${Math.max(prevBest, G.day)}일차</b></div>
        <p class="sub center">팁: 같은 직군을 모아 시너지를 켜고, 앞줄에 튼튼한 직원을 세워보세요.</p>
        <div class="row"><button class="btn go" id="mRetry">🔁 다시 출근하기</button></div>`);
      $('mRetry').onclick = () => { sfx('click'); startRun(); };
      return;
    }
    sfx('win'); refresh();
    openModal(`
      <div class="title-art">🎉</div>
      <h2 class="center">${G.day}일차 근무 완료!</h2>
      <div class="kv"><span>처리한 민원</span><b>${B.kills}건</b><span>놓친 민원</span><b>${B.leaked}건</b>
        <span>일당</span><b>+${res.reward}💰</b><span>평판 회복</span><b>+${res.heal}</b></div>
      <div class="row"><button class="btn go" id="mNext">비품 고르기 ▶</button></div>`);
    $('mNext').onclick = () => { sfx('click'); showRelicPick(); };
  }

  function showRelicPick() {
    const opts = M.relicOptions(G, 3);
    if (!opts.length) { afterRelic(); return; }
    const html = opts.map(k => `<button class="card" data-k="${k}"><span class="em">${RELICS[k].emoji}</span>
      <span class="nm">${RELICS[k].name}</span><span class="ds">${RELICS[k].desc}</span></button>`).join('');
    openModal(`<h2>🎁 비품 지급</h2><p class="sub">관리비 예산이 나왔어요. 한 가지를 고르세요. (영구 효과)</p>
      <div class="cards">${html}</div>
      <div class="row"><button class="btn" id="mSkipR">받지 않고 +4💰</button></div>`);
    box.querySelectorAll('.card').forEach(b => b.onclick = () => {
      G.relics.push(b.dataset.k); M.recomputeMaxRep(G); sfx('hire'); toast(`${RELICS[b.dataset.k].name} 획득!`);
      closeModal(); afterRelic();
    });
    $('mSkipR').onclick = () => { G.gold += 4; closeModal(); afterRelic(); };
  }

  function afterRelic() {
    if (G.day === M.FINAL_DAY && !G.endless) { showVictory(); return; }
    advance();
  }
  function advance() { M.nextDay(G); B = null; beginDraft(); }

  function showVictory() {
    store.set('mw_wins', String(wins() + 1));
    if (G.day > best()) store.set('mw_best', String(G.day));
    openModal(`
      <div class="title-art">🏆</div>
      <h2 class="center">입주자대표회의를 막아냈다!</h2>
      <p class="sub center">${M.FINAL_DAY}일간 단지의 평화를 지켰어요. 최고의 관리사무소입니다.</p>
      <div class="kv"><span>처리한 민원</span><b>${G.stats.kills}건</b><span>놓친 민원</span><b>${G.stats.leaked}건</b>
        <span>채용 횟수</span><b>${G.stats.hires}회</b><span>남은 평판</span><b>${G.rep}</b></div>
      <div class="row"><button class="btn go" id="mEndless">♾️ 계속 근무 (무한 모드)</button>
        <button class="btn" id="mAgain">처음부터 다시</button></div>`);
    $('mEndless').onclick = () => { G.endless = true; closeModal(); advance(); };
    $('mAgain').onclick = () => startRun();
  }

  /* ---------------- 배치 조작 ---------------- */
  function selUnit() { return sel ? G.roster.find(u => u.id === sel) : null; }
  function cellFromEvent(ev) {
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) * W / r.width, y = (ev.clientY - r.top) * H / r.height;
    for (let rr = 0; rr < 3; rr++) for (let c = 0; c < 3; c++)
      if (Math.abs(x - COLX[c]) <= 47 && Math.abs(y - LANES[rr]) <= 58) return [rr, c];
    return null;
  }
  cv.addEventListener('click', (ev) => {
    if (!G || G.phase !== 'prep') return;
    const cell = cellFromEvent(ev); if (!cell) { sel = null; refresh(); return; }
    const at = M.unitAt(G, cell[0], cell[1]); const cur = selUnit();
    if (cur) {
      if (at && at.id === cur.id) { sel = null; }
      else if (M.moveUnit(G, cur.id, cell[0], cell[1])) { sfx('click'); sel = null; }
      else { toast(`배치 인원 한도예요 (${M.boardUnits(G).length}/${M.boardLimit(G)})`); }
    } else if (at) { sel = at.id; sfx('click'); }
    refresh();
  });
  $('bench').addEventListener('click', (ev) => {
    if (!G || G.phase !== 'prep') return;
    const card = ev.target.closest('.ucard');
    if (card) { const id = Number(card.dataset.id); sel = sel === id ? null : id; sfx('click'); refresh(); return; }
    const cur = selUnit();
    if (cur && cur.cell) { M.benchUnit(G, cur.id); sel = null; sfx('click'); refresh(); }
  });
  $('benchBox').addEventListener('click', (ev) => {
    if (ev.target.closest('#bench')) return;
    const cur = selUnit(); if (G && G.phase === 'prep' && cur && cur.cell) { M.benchUnit(G, cur.id); sel = null; refresh(); }
  });

  $('bAuto').onclick = () => { if (G.phase !== 'prep') return; M.autoArrange(G); sel = null; sfx('click'); refresh(); };
  $('bSnack').onclick = () => {
    if (G.phase !== 'prep') return;
    if (G.snack) { G.snack = false; G.gold += 4; } else if (G.gold >= 4) { G.gold -= 4; G.snack = true; } else { toast('골드가 부족해요'); return; }
    sfx('click'); refresh();
  };
  $('bMore').onclick = () => {
    if (G.phase !== 'prep') return;
    if (G.gold < 3) { toast('골드가 부족해요'); return; }
    G.gold -= 3; G.draftsLeft = 1; sfx('click'); refresh(); showDraft(M.draftOptions(G, 3));
  };
  $('bGo').onclick = startBattle;
  $('bSpeed').onclick = () => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('bSpeed').textContent = 'x' + speed; };
  $('bMute').onclick = () => { muted = !muted; store.set('mw_mute', muted ? '1' : '0'); $('bMute').textContent = muted ? '🔇' : '🔊'; };

  /* ---------------- 패널 갱신 ---------------- */
  function unitCard(u) {
    const d = UNITS[u.key];
    return `<div class="ucard ${sel === u.id ? 'sel' : ''}" data-id="${u.id}" title="${d.name}">
      <span class="st">${stars(u.star)}</span>${d.emoji}<small>${d.name.split(' ')[1]}</small></div>`;
  }
  function refresh() {
    if (!G) return;
    const prep = G.phase === 'prep';
    $('hDay').textContent = G.endless ? `${G.day}일차 ♾️` : `${G.day}/${M.FINAL_DAY}일차`;
    $('hGold').textContent = G.gold;
    const rep = B && G.phase === 'battle' ? Math.max(0, B.rep) : G.rep;
    $('repFill').style.width = Math.max(0, rep / G.maxRep * 100) + '%';
    $('repText').textContent = `${Math.max(0, Math.round(rep))} / ${G.maxRep}`;
    $('relicRow').innerHTML = G.relics.map(k => `<span title="${RELICS[k].name}: ${RELICS[k].desc}">${RELICS[k].emoji}</span>`).join('');

    // 시너지
    $('syn').innerHTML = M.synergyInfo(G).map(s => {
      const nxt = s.th[Math.min(s.lv, s.th.length - 1)];
      const txt = s.lv > 0 ? s.text[s.lv - 1] : `${s.th[0]}명부터: ${s.text[0]}`;
      return `<div class="s ${s.lv ? 'on' : ''}"><b>${s.tag}</b> ${s.n}/${nxt} · ${txt}</div>`;
    }).join('');

    // 대기석
    const bench = M.benchUnits(G);
    $('benchCount').textContent = `· 배치 ${M.boardUnits(G).length}/${M.boardLimit(G)} · 대기 ${bench.length}/${M.benchMax(G)}`;
    let bh = bench.map(unitCard).join('');
    for (let i = bench.length; i < M.benchMax(G); i++) bh += '<div class="slot">빈자리</div>';
    $('bench').innerHTML = bh;

    // 정보
    const u = selUnit();
    if (u) {
      const d = UNITS[u.key], m = Math.pow(1.7, u.star - 1);
      $('info').innerHTML = `<b class="n">${d.emoji} ${d.name} ${stars(u.star)}</b> <span class="tags">${tagHtml(d.tags)}</span><br>
        체력 ${Math.round(d.hp * m)} · 공격 ${(d.atk * m).toFixed(1)} · 사거리 ${d.range}<br>
        <span class="k">${d.skill}</span>: ${d.desc}<br>
        <button class="mini" id="iBench">${u.cell ? '⬇ 대기석으로' : ''}</button>
        <button class="mini" id="iSell">퇴사 (+${1 + u.star}💰)</button>`;
      const ib = $('iBench'); if (ib) { if (!u.cell) ib.remove(); else ib.onclick = () => { M.benchUnit(G, u.id); sel = null; refresh(); }; }
      $('iSell').onclick = () => { if (prep) { M.sell(G, u.id); sel = null; sfx('click'); refresh(); } };
    } else {
      $('info').innerHTML = prep ?
        '직원을 눌러 선택하고 <b>배치도의 칸</b>을 누르면 이동해요. 다시 누르면 선택 해제. 앞줄(오른쪽)이 민원과 먼저 부딪혀요.' :
        (G.phase === 'battle' ? '근무 중… 전투는 자동으로 진행돼요.' : '');
    }

    // 예보
    if (G.wave && (prep || G.phase === 'draft')) {
      const sm = M.waveSummary(G.wave).map(s => `${ENEMIES[s.type].emoji}${ENEMIES[s.type].name} ×${s.n}`).join(' · ');
      $('forecast').innerHTML = `<b>📋 오늘의 민원 예보</b> ${sm}${G.day % 4 === 0 ? ' · <b>⚠️ 보스 등장</b>' : ''}`;
    } else if (G.phase === 'battle' && B) {
      $('forecast').innerHTML = `<b>📋 진행</b> 처리 ${B.kills}건 · 남은 민원 ${B.enemies.length + B.queue.length}건 · 놓침 ${B.leaked}건`;
    }

    // 버튼
    $('bAuto').disabled = !prep;
    $('bSnack').disabled = !prep; $('bSnack').classList.toggle('on', !!G.snack);
    $('bSnack').textContent = G.snack ? '🍱 간식 준비됨 (취소)' : '🍱 간식 (4💰)';
    $('bMore').disabled = !prep || G.gold < 3;
    $('bGo').disabled = !prep;
    $('bMute').textContent = muted ? '🔇' : '🔊';
  }

  /* ---------------- 그리기 ---------------- */
  function emoji(ch, x, y, size, alpha) {
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.font = `${size}px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ch, x, y); ctx.globalAlpha = 1;
  }
  function hpBar(x, y, w, ratio, col) {
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - w / 2, y, w, 5);
    ctx.fillStyle = col; ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), 5);
  }
  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, 110); sky.addColorStop(0, '#6aa7e6'); sky.addColorStop(1, '#bfe0f7');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 110);
    // 먼 아파트 실루엣
    ctx.fillStyle = '#8fb1d1';
    [[120, 40, 70], [210, 20, 80], [300, 50, 60], [520, 30, 90], [640, 48, 70], [760, 22, 85], [870, 45, 65]].forEach(b => ctx.fillRect(b[0], b[1], b[2], 110 - b[1]));
    ctx.fillStyle = '#d6ecff';
    for (let x = 130; x < 900; x += 22) for (let y = 55; y < 100; y += 16) if ((x * 7 + y * 3) % 5 < 2) ctx.fillRect(x, y, 8, 8);
    // 잔디 레인
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = r % 2 ? '#4c8f4d' : '#58a058'; ctx.fillRect(0, LANES[r] - 60, W, 120);
    }
    ctx.fillStyle = '#7d848f'; ctx.fillRect(0, 470, W, H - 470);
    ctx.fillStyle = '#9aa1ad'; for (let x = 20; x < W; x += 90) ctx.fillRect(x, 500, 50, 4);
    // 관리사무소 입구
    ctx.fillStyle = '#d9c9a3'; ctx.fillRect(0, 110, DOORX - 6, 360);
    ctx.fillStyle = '#b79f6e'; ctx.fillRect(DOORX - 10, 110, 4, 360);
    emoji('🏢', 30, 290, 62);
    ctx.fillStyle = '#5a4b2b'; ctx.font = `bold 12px ${EMOJI_FONT}`; ctx.textAlign = 'center';
    ctx.fillText('관리사무소', 28, 335);
    emoji('🌳', 925, 135, 40); emoji('🌳', 905, 455, 40); emoji('🌷', 780, 495, 22); emoji('🚗', 560, 505, 30); emoji('🚙', 250, 505, 30);
  }

  function drawUnitSprite(x, y, key, star, opts) {
    opts = opts || {};
    const bob = opts.bob || 0;
    ctx.fillStyle = opts.dead ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(x, y + bob * .3, 31, 0, 6.3); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.stroke();
    emoji(UNITS[key].emoji, x, y + bob, 50, opts.dead ? .3 : 1);
    ctx.fillStyle = '#ffd36b'; ctx.font = `bold 13px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★'.repeat(star), x, y - 36);
  }

  function draw(ts) {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    const prep = G && G.phase === 'prep';
    // 배치 칸
    if (G && (G.phase === 'prep' || G.phase === 'draft')) {
      const cur = selUnit();
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const x = COLX[c], y = LANES[r];
        ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.strokeStyle = (cur && !M.unitAt(G, r, c)) ? '#ffe08a' : 'rgba(255,255,255,.45)';
        ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.roundRect(x - 42, y - 52, 84, 104, 12); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
        if (c === 2 && r === 1) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `12px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.fillText('앞줄 ▶', x, y + 66); }
      }
      G.roster.filter(u => u.cell).forEach(u => {
        const x = COLX[u.cell[1]], y = LANES[u.cell[0]];
        if (sel === u.id) { ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x - 44, y - 54, 88, 108, 12); ctx.stroke(); }
        drawUnitSprite(x, y - 2, u.key, u.star, { bob: Math.sin(ts / 400 + u.id) * 2 });
      });
    }
    // 전투
    if (B && G && (G.phase === 'battle' || G.phase === 'result' || G.phase === 'over')) {
      B.units.forEach(u => {
        if (u.dead) { drawUnitSprite(u.x, u.y - 2, u.key, u.star, { dead: true }); return; }
        const sh = u.flash > 0 ? 4 : 0;
        drawUnitSprite(u.x + (sh ? (Math.random() - .5) * sh : 0), u.y - 2, u.key, u.star, { bob: Math.sin(ts / 300 + u.bob) * 2 });
        hpBar(u.x, u.y + 34, 48, u.hp / u.maxHp, '#6be28d');
        if (u.shield > 0) { ctx.strokeStyle = 'rgba(140,200,255,.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(u.x, u.y, 34, 0, 6.3); ctx.stroke(); }
        if (u.buffT > 0) emoji('⚡', u.x + 22, u.y - 22, 16);
      });
      B.enemies.slice().sort((a, b) => a.y - b.y).forEach(e => {
        const d = ENEMIES[e.type];
        ctx.fillStyle = d.boss ? 'rgba(120,10,10,.45)' : 'rgba(90,20,20,.35)';
        ctx.beginPath(); ctx.arc(e.x, e.y, d.size * .62, 0, 6.3); ctx.fill();
        emoji(d.emoji, e.x, e.y + Math.sin(ts / 200 + e.bob) * 2, d.size + 6, e.flash > 0 ? .55 : 1);
        if (e.stunT > 0) emoji('💫', e.x, e.y - d.size * .6, 18);
        else if (e.slowT > 0) emoji('🐌', e.x + d.size * .45, e.y - d.size * .4, 16);
        if (e.weakT > 0) emoji('💗', e.x - d.size * .45, e.y - d.size * .4, 14);
        hpBar(e.x, e.y - d.size * .72, d.boss ? 70 : 36, e.hp / e.maxHp, d.boss ? '#ff6b6b' : '#ffb36b');
      });
      B.beams.forEach(b => {
        ctx.strokeStyle = b.col; ctx.lineWidth = 3; ctx.globalAlpha = 1 - b.t / .12;
        ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke(); ctx.globalAlpha = 1;
      });
      B.fx.forEach(f => {
        ctx.globalAlpha = Math.max(0, 1 - f.t / .9); ctx.font = `bold 15px ${EMOJI_FONT}`; ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, f.y); ctx.globalAlpha = 1;
      });
    }
    // 타이틀/초기 화면 힌트
    if (!G) { emoji('🏢', 480, 270, 90); }
  }

  /* ---------------- 메인 루프 ---------------- */
  function pushTicker(q) {
    const now = performance.now();
    if (now - tickerAt < 1200) return; tickerAt = now;
    const el = document.createElement('div');
    el.textContent = `${ENEMIES[q.type].emoji} ${q.text}`;
    const t = $('ticker'); t.appendChild(el);
    while (t.children.length > 3) t.removeChild(t.firstChild);
    setTimeout(() => el.remove(), 4000);
  }
  let leakSeen = 0, repShown = -1, refreshAt = 0;
  function frame(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    if (G && G.phase === 'battle' && B && !B.over) {
      acc += dt * speed;
      let n = 0;
      while (acc >= 1 / 30 && n++ < 12) { M.stepBattle(B, 1 / 30); acc -= 1 / 30; if (B.over) break; }
      if (B.quip.length) { pushTicker(B.quip.shift()); B.quip.length = 0; }
      if (B.leaked !== leakSeen) { if (B.leaked > leakSeen) sfx('leak'); leakSeen = B.leaked; }
      if (Math.round(B.rep) !== repShown || B.over || ts - refreshAt > 400) { repShown = Math.round(B.rep); refreshAt = ts; refresh(); }
      if (B.over) { G.phase = 'result'; leakSeen = 0; setTimeout(finishBattle, 600); }
    } else if (!G || G.phase !== 'battle') leakSeen = 0;
    draw(ts);
    requestAnimationFrame(frame);
  }

  // 테스트/디버그용 훅
  window.__mw = { get G() { return G; }, get B() { return B; }, M, startRun, startBattle, refresh, setSpeed(n) { speed = n; } };

  $('bMute').textContent = muted ? '🔇' : '🔊';
  showTitle();
  requestAnimationFrame(frame);
})();
