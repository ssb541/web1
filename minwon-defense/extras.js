/* ==========================================================================
 * 민원 방어대 - 도감 / 랭킹 / 연합 레이드 / 합동 근무 / 근무 일지 (extras.js)
 * ========================================================================== */
(function () {
  'use strict';
  const M = window.MW, UI = window.MWUI, NET = window.NET;
  const { UNITS, RELICS, COMBOS } = M;
  const $ = (id) => document.getElementById(id);
  const box = $('modalBox');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n).toLocaleString('ko-KR');
  const RAR = ['', '일반', '숙련', '에이스'];
  const tagHtml = (tags) => tags.map(t => `<span>${t}</span>`).join('');

  /* ---------------- 덱 ---------------- */
  function parseJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  function myDeck() {
    const G = UI.getG();
    if (G && G.phase !== 'battle') { const d = M.deckSnapshot(G); if (d.length) return d; }
    const d = parseJSON(UI.store.get('mw_deck')); return M.validDeck(d) ? d : null;
  }
  function encodeDeck(deck) {
    const json = JSON.stringify({ v: 1, n: UI.store.get('mw_nick') || '', d: deck });
    return 'MW1.' + btoa(unescape(encodeURIComponent(json)));
  }
  function decodeDeck(code) {
    try {
      code = String(code || '').trim().replace(/\s+/g, '');
      if (!code.startsWith('MW1.')) return null;
      const o = JSON.parse(decodeURIComponent(escape(atob(code.slice(4)))));
      return o && M.validDeck(o.d) ? { nick: String(o.n || '').slice(0, 12), deck: o.d } : null;
    } catch (e) { return null; }
  }
  function copyText(text) {
    return new Promise((res) => {
      const fb = () => { try { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); res(ok); } catch (e) { res(false); } };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => res(true), fb); else fb();
    });
  }
  const deckIcons = (deck) => (deck || []).map(r => UNITS[r[0]] ? UI.pImg(r[0], 'pt xs') : '').join('');
  const deckEmoji = (deck) => (deck || []).map(r => UNITS[r[0]] ? UNITS[r[0]].emoji + '★'.repeat(r[1]) : '').join(' ');

  /* ---------------- 도감 ---------------- */
  function openCodex(back, tab) {
    tab = tab || 'unit';
    const G = UI.getG();
    const owned = new Set(G ? G.roster.map(u => u.key) : []);
    const combos = G ? M.comboInfo(G) : M.comboInfo({ roster: [], relics: [], snack: false, day: 1, extraSlots: 0 });
    const relics = new Set(G ? G.relics : []);
    let body = '';
    if (tab === 'unit') {
      const reach = Math.max(Number(UI.store.get('mw_campmax') || 0), G && G.camp ? M.campPos(G).gi : 0);   // 지금까지 도달한 단지(0부터)
      const st = M.REGIONS[0].stages;
      body = '<div class="dex">' + Object.keys(UNITS).map(k => {
        const d = UNITS[k], own = owned.has(k), at = M.UNLOCK_AT[k] || 0;
        if (at > reach) return `<div class="it dim"><span class="own-tag">🔒 잠김</span><div style="font-size:34px;opacity:.5">❔</div><b class="n">???</b>
          <div class="ds">${st[at - 1].homes}세대 단지를 클리어하면 면접에 등장해요<br><small>(${st[at].homes}세대부터)</small></div></div>`;
        const aw = (M.AWAKEN[k] || []).map((a, i) => `<div class="ds aw ${reach >= M.AWAKEN_GI[i] ? '' : 'off'}">${reach >= M.AWAKEN_GI[i] ? '✨' : '🔒'} ${st[M.AWAKEN_GI[i]].homes}세대 각성: <b>${a.name}</b> — ${a.desc}</div>`).join('');
        return `<div class="it ${own ? 'own' : ''}">${own ? '<span class="own-tag">보유</span>' : ''}${UI.pImg(k, 'pt')}<b class="n">${d.name}</b>
          <div class="tg">${tagHtml(d.tags)} <span>${RAR[d.rar]}</span></div>
          <div>❤️${d.hp} ⚔️${d.atk} 🎯${d.range}</div><div class="ds"><b>${d.skill}</b> — ${d.desc}</div><div class="ds evo">⭐ ★4 <b>${M.EVO_NAMES[k][0]}</b> (${M.EVO_SKILL[k][0]}) · ★5 <b>${M.EVO_NAMES[k][1]}</b> (${M.EVO_SKILL[k][1]})</div>${aw}</div>`;
      }).join('') + '</div>';
    } else if (tab === 'combo') {
      body = '<div class="dex">' + combos.map(c => {
        const co = COMBOS.find(x => x.id === c.id);
        const have = new Set(G ? M.boardUnits(G).map(u => u.key) : []);
        if (G) M.boardUnits(G).forEach(u => (u.inherit || []).forEach(k => have.add(k)));
        return `<div class="it ${c.on ? 'own' : c.n ? '' : 'dim'}">${c.on ? '<span class="own-tag">발동 중!</span>' : c.n ? `<span class="own-tag">${c.n}/${c.keys.length}</span>` : ''}
          <b class="n">${c.on ? '★ ' : ''}${c.name}</b>
          <div class="pts">${co.keys.map(k => `<span style="opacity:${have.has(k) ? 1 : .35}">${UI.pImg(k, 'pt xs')}</span>`).join('')}</div>
          <div>${co.keys.map(k => UNITS[k].name).join(' + ')}</div><div class="ds">${c.text}</div></div>`;
      }).join('') + '</div><p class="sub">배치(또는 합성으로 물려받은 기술)로 필요한 직원이 모두 모이면 자동으로 발동해요.</p>';
    } else {
      body = '<div class="dex">' + Object.keys(RELICS).map(k => {
        const r = RELICS[k], own = relics.has(k);
        return `<div class="it ${own ? 'own' : ''}">${own ? '<span class="own-tag">보유</span>' : ''}<div style="font-size:30px">${r.emoji}</div><b class="n">${r.name}</b><div class="ds">${r.desc}</div></div>`;
      }).join('') + '</div>';
    }
    const cnt = { unit: `보유 ${owned.size}/${Object.keys(UNITS).length}`, combo: `발동 ${combos.filter(c => c.on).length}/${combos.length}`, relic: `보유 ${relics.size}/${Object.keys(RELICS).length}` };
    UI.openModal(`<h2>📖 도감</h2>
      <div class="tabs">${[['unit', '👥 직원 16'], ['combo', '★ 특별 조합 9'], ['relic', '🎁 비품 11']].map(t => `<button data-t="${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</button>`).join('')}</div>
      <p class="sub">${cnt[tab]} · 노란 테두리는 지금 내가 가진 것이에요.</p>${body}
      <div class="row"><button class="btn" id="dxClose">닫기</button></div>`);
    box.querySelectorAll('.tabs button').forEach(b => b.onclick = () => openCodex(back, b.dataset.t));
    $('dxClose').onclick = () => back ? back() : UI.closeModal();
  }

  /* ---------------- 허브: 랭킹 / 레이드 / 합동 ---------------- */
  const nick = () => UI.store.get('mw_nick') || '';
  const modeBadge = () => `<span class="badge ${NET.mode() === 'live' ? 'live' : ''}">${NET.mode() === 'live' ? '● 실시간' : '모의 서버'}</span>`;
  function ensureNick() {
    const el = $('nickIn'); const v = el ? el.value.trim().slice(0, 12) : nick();
    if (!v) { UI.toast('닉네임을 먼저 입력해 주세요'); if (el) el.focus(); return null; }
    UI.store.set('mw_nick', v); return v;
  }
  const nickRow = () => `<div class="row" style="margin-top:0"><input id="nickIn" class="inp" maxlength="12" placeholder="닉네임 (최대 12자)" value="${esc(nick())}" style="flex:1"></div>`;

  function openHub(back, tab) {
    tab = tab || 'rank';
    if (UI.inBattle()) { UI.toast('근무 중에는 열 수 없어요'); return; }
    UI.openModal(`<h2>🏆 랭킹 · 레이드 ${modeBadge()}</h2>
      <div class="tabs">${[['rank', '🏅 랭킹 TOP 20'], ['raid', '🏛️ 연합 레이드'], ['coop', '🤝 합동 근무']].map(t => `<button data-t="${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</button>`).join('')}</div>
      <div id="hubBody"><p class="sub">불러오는 중…</p></div>
      <div class="row"><button class="btn" id="hbClose">닫기</button></div>`);
    box.querySelectorAll('.tabs button').forEach(b => b.onclick = () => openHub(back, b.dataset.t));
    $('hbClose').onclick = () => back ? back() : UI.closeModal();
    ({ rank: tabRank, raid: tabRaid, coop: tabCoop })[tab](back);
  }

  async function tabRank(back, board) {
    const today = 'daily:' + UI.todayStr();
    board = board || 'all';
    const run = parseJSON(UI.store.get('mw_lastrun'));
    const rows = await NET.getScores(board, 20);
    if (!$('hubBody')) return;
    const me = nick();
    const canSubmit = run && !run.sent && (board === (run.daily ? 'daily:' + run.daily : 'all'));
    $('hubBody').innerHTML = `
      <div class="tabs"><button data-b="all" class="${board === 'all' ? 'on' : ''}">전체</button><button data-b="${today}" class="${board === today ? 'on' : ''}">📅 오늘의 당직</button></div>
      <table class="rank"><tr><th>#</th><th>닉네임</th><th>일차</th><th>민원</th><th>덱</th></tr>
      ${rows.map((r, i) => `<tr class="${r.nick === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.nick)}</td><td>${r.day}</td><td>${num(r.kills)}</td><td><div class="dk">${deckIcons(r.deck)}</div></td></tr>`).join('') || '<tr><td colspan="5" class="sub">아직 기록이 없어요. 첫 번째가 되어 보세요!</td></tr>'}</table>
      ${canSubmit ? `<p class="sub" style="margin-top:10px">최근 기록: <b>${run.day}일차 · ${num(run.kills)}건</b>${run.daily ? ' (오늘의 당직)' : ''}</p>${nickRow()}<div class="row"><button class="btn go" id="rkSubmit">🏅 내 기록 등록</button></div>`
        : (run && run.sent ? '<p class="sub">이번 기록은 이미 등록했어요.</p>' : '<p class="sub" style="margin-top:10px">게임이 끝나면 여기서 기록을 등록할 수 있어요.</p>')}`;
    box.querySelectorAll('#hubBody .tabs button').forEach(b => b.onclick = () => { $('hubBody').innerHTML = '<p class="sub">불러오는 중…</p>'; tabRank(back, b.dataset.b); });
    const sb = $('rkSubmit');
    if (sb) sb.onclick = async () => {
      const n = ensureNick(); if (!n) return; sb.disabled = true;
      await NET.submitScore({ board: run.daily ? 'daily:' + run.daily : 'all', nick: n, day: run.day, kills: run.kills, rep: run.rep, deck: run.deck });
      run.sent = true; UI.store.set('mw_lastrun', JSON.stringify(run)); UI.toast('랭킹에 등록했어요!'); tabRank(back, board);
    };
  }

  async function tabRaid(back) {
    const st = await NET.getRaid(20); if (!$('hubBody')) return;
    const deck = myDeck();
    const stage = Math.max(1, Number(UI.store.get('mw_raid_stage') || 1));
    const bestStage = Number(UI.store.get('mw_raid_best') || 0);
    const info = M.raidStageInfo(stage);
    const pct = Math.max(0, Math.min(100, st.hp / NET.RAID_HP * 100));
    $('hubBody').innerHTML = `
      <div class="sub" style="margin-bottom:6px"><b style="font-size:16px;color:#fff">🗼 단계별 보스 도전</b> · 내 덱으로 <b>${info.seconds}초</b> 안에 보스를 쓰러뜨리면 <b>다음 단계</b>가 열려요.<br>단계마다 보스가 바뀌고 체력이 올라갑니다. 내가 넣은 피해는 아래 연합 레이드에도 쌓여요.</div>
      <div class="bar2"><i style="width:100%"></i><b>${info.stage}단계 · ${esc(info.name)} · HP ${num(info.hp)}</b></div>
      <p class="sub">지금 도전 <b>${info.stage}단계</b> · 최고 기록 <b>${bestStage ? bestStage + '단계' : '없음'}</b> · 제한시간 ${info.seconds}초</p>
      ${nickRow()}
      <div class="row"><button class="btn go" id="rdStage" ${deck ? '' : 'disabled'}>⚔️ ${info.stage}단계 도전 (${info.seconds}초)</button>
        <button class="btn" id="rdReset" ${stage > 1 ? '' : 'disabled'}>🔽 1단계부터</button></div>
      ${deck ? `<p class="sub">출전 덱: ${deckEmoji(deck)}</p>` : '<p class="sub">출전할 덱이 없어요. 먼저 한 판 플레이해서 직원을 배치해 보세요.</p>'}
      <div class="sub" style="margin:14px 0 2px"><b style="font-size:15px;color:#fff">🏛️ 연합 레이드</b> · 모든 주민이 함께 상대하는 거대 보스(전 단지 합동 감사단)예요. 내 피해가 누적됩니다.</div>
      <div class="bar2"><i style="width:${pct}%"></i><b>${st.hp > 0 ? `남은 HP ${num(st.hp)} / ${num(NET.RAID_HP)}` : '🎉 토벌 완료! (계속 도전해 순위를 올리세요)'}</b></div>
      <b>기여도 순위</b>${st.top.some(r => r.sample) ? ' <span class="sub">(‘예시’는 모의 서버 예시 기록이라 보스 HP에 반영되지 않아요)</span>' : ''}
      <table class="rank"><tr><th>#</th><th>닉네임</th><th>누적 피해</th><th>기여</th><th>덱</th></tr>
      ${st.top.map((r, i) => `<tr class="${r.nick === nick() ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.nick)}${r.sample ? ' <small class="sub">(예시)</small>' : ''}</td><td>${num(r.total)}</td><td>${r.sample ? '예시' : st.total ? Math.round(r.total / st.total * 1000) / 10 + '%' : '0%'}</td><td><div class="dk">${deckIcons(r.deck)}</div></td></tr>`).join('') || '<tr><td colspan="5" class="sub">아직 아무도 도전하지 않았어요.</td></tr>'}</table>`;
    const rs = $('rdReset');
    if (rs) rs.onclick = () => { UI.store.set('mw_raid_stage', '1'); UI.sfx('click'); tabRaid(back); };
    const go = $('rdStage');
    if (!go) return;
    go.onclick = () => {
      const n = ensureNick(); if (!n) return;
      const sg = info.stage;
      UI.runSideBattle('raid', deck, null, async (bb) => {
        const dmg = Math.round(bb.dmg), win = bb.over === 'win';
        await NET.submitRaidHit({ nick: n, damage: dmg, deck });
        const after = await NET.getRaid(20), mine = after.top.findIndex(r => r.nick === n);
        const bossLeft = Math.round(((bb.enemies || []).find(e => e.type === bb.stageType) || {}).hp || 0);
        const next = M.raidStageInfo(sg + 1);
        if (win) {
          UI.store.set('mw_raid_stage', String(sg + 1));
          if (sg > Number(UI.store.get('mw_raid_best') || 0)) UI.store.set('mw_raid_best', String(sg));
        }
        const contrib = bb.units.slice().sort((a, b) => (b.dmg || 0) - (a.dmg || 0));
        UI.sfx(win ? 'win' : 'lose');
        UI.openModal(`<div class="title-art">${win ? '🏆' : '😵'}</div><h2 class="center">${win ? `${sg}단계 클리어!` : `${sg}단계 실패`}</h2>
          <p class="sub center">${win ? `다음은 <b>${next.stage}단계 · ${esc(next.name)}</b> (HP ${num(next.hp)}, ${next.seconds}초)` : `보스를 쓰러뜨리지 못했어요. 남은 HP ${num(bossLeft)}`}</p>
          <div class="kv"><span>이번 판 피해</span><b>${num(dmg)}</b><span>내 누적 피해</span><b>${mine >= 0 ? num(after.top[mine].total) : num(dmg)}</b><span>현재 순위</span><b>${mine >= 0 ? (mine + 1) + '위' : '20위 밖'}</b><span>연합 보스 HP</span><b>${num(after.hp)}</b></div>
          <b>직원별 기여</b><table class="rank">${contrib.map(u => `<tr><td>${UI.pImg(u.key, 'pt xs')}</td><td>${UNITS[u.key].name}</td><td>${num(Math.round(u.dmg || 0))}</td><td>${dmg ? Math.round((u.dmg || 0) / dmg * 100) : 0}%</td></tr>`).join('')}</table>
          <div class="row">${win ? `<button class="btn go" id="rsNext">▶ ${next.stage}단계 도전</button>` : `<button class="btn go" id="rsAgain">🔁 ${sg}단계 다시 도전</button>`}<button class="btn" id="rsRank">🏛️ 순위 보기</button><button class="btn" id="rsClose">닫기</button></div>`);
        const nx = $('rsNext'); if (nx) nx.onclick = () => openHub(back, 'raid');
        const ag = $('rsAgain'); if (ag) ag.onclick = () => openHub(back, 'raid');
        $('rsRank').onclick = () => openHub(back, 'raid');
        $('rsClose').onclick = () => back ? back() : UI.closeModal();
      }, { stage: sg });
    };
  }

  function tabCoop(back) {
    const deck = myDeck();
    $('hubBody').innerHTML = `
      <p class="sub"><b>친구와 합동 근무</b>: 내 덱 코드를 보내고, 친구의 덱 코드를 붙여넣으면 친구의 <b>에이스 직원 2명</b>이 지원군으로 합류해서 <b>보스 3연전(보스 러시)</b>을 함께 막아요.</p>
      <b>① 내 덱 코드</b>
      ${deck ? `<textarea class="inp" id="cpMine" readonly>${encodeDeck(deck)}</textarea><div class="row"><button class="btn" id="cpCopy">📋 내 덱 코드 복사</button></div><p class="sub">${deckEmoji(deck)}</p>` : '<p class="sub">공유할 덱이 없어요. 먼저 한 판 플레이해 주세요.</p>'}
      <b>② 친구 덱 코드 붙여넣기</b>
      <textarea class="inp" id="cpFriend" placeholder="MW1.… 으로 시작하는 코드"></textarea>
      <div class="row"><button class="btn go" id="cpGo" ${deck ? '' : 'disabled'}>🤝 합동 근무 시작</button></div>
      <p class="sub">내 덱이 먼저 배치되고, 친구의 에이스가 뒤쪽에서 함께 싸워요. 클리어 기록은 이 기기에 저장돼요. (지금까지 클리어 ${UI.store.get('mw_rush') || 0}회)</p>`;
    const cp = $('cpCopy'); if (cp) cp.onclick = async () => UI.toast((await copyText($('cpMine').value)) ? '덱 코드를 복사했어요!' : '복사가 막혀 있어요. 코드를 길게 눌러 직접 복사해 주세요');
    $('cpGo').onclick = () => {
      const f = decodeDeck($('cpFriend').value);
      if (!f) { UI.toast('덱 코드가 올바르지 않아요'); return; }
      UI.runSideBattle('rush', deck, f.deck, (bb) => {
        const win = bb.over === 'win', aces = M.aceUnits(f.deck, 2);
        if (win) UI.store.set('mw_rush', String((Number(UI.store.get('mw_rush')) || 0) + 1));
        UI.openModal(`<div class="title-art">${win ? '🤝🏆' : '😵'}</div><h2 class="center">${win ? '합동 근무 성공!' : '합동 근무 실패'}</h2>
          <p class="sub center">${win ? `보스 3연전을 ${Math.round(bb.t)}초 만에 막아냈어요!` : '보스를 막지 못했어요. 덱을 더 키워서 다시 도전해 보세요.'}</p>
          <div class="kv"><span>처리한 민원</span><b>${bb.kills}건</b><span>지원군</span><b>${aces.map(r => UNITS[r[0]].emoji).join(' ')}${f.nick ? ' · ' + esc(f.nick) : ''}</b></div>
          <div class="row"><button class="btn go" id="cpAgain">🔁 다시 하기</button><button class="btn" id="cpClose">닫기</button></div>`);
        $('cpAgain').onclick = () => openHub(back, 'coop'); $('cpClose').onclick = () => back ? back() : UI.closeModal();
      });
    };
  }

  /* ---------------- 근무 일지 카드 ---------------- */
  function saveRun(G, win) {
    UI.store.set('mw_lastrun', JSON.stringify({ day: G.day, kills: G.stats.kills, rep: G.rep, deck: M.deckSnapshot(G), daily: G.dailySeed || '', win: !!win, sent: false }));
  }
  function mvpOf(G) {
    const list = M.boardUnits(G).length ? M.boardUnits(G) : G.roster;
    return list.slice().sort((a, b) => ((b.kills || 0) - (a.kills || 0)) || ((b.dmg || 0) - (a.dmg || 0)))[0] || null;
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function drawJournal(G, outcome) {
    const codeRows = Math.ceil(encodeDeck(M.deckSnapshot(G)).length / 78), CH = 1040 + 84 + codeRows * 17;
    const cvs = document.createElement('canvas'); cvs.width = 720; cvs.height = CH; const c = cvs.getContext('2d');
    c.imageSmoothingEnabled = false;   // 픽셀 도트 스프라이트가 뭉개지지 않게
    const F = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    const txt = (t, x, y, size, col, al, wt) => { c.font = `${wt || 'bold'} ${size}px ${F}`; c.textAlign = al || 'left'; c.textBaseline = 'middle'; c.fillStyle = col || '#fff'; c.fillText(t, x, y); };
    const bg = c.createLinearGradient(0, 0, 0, CH); bg.addColorStop(0, '#2c3a66'); bg.addColorStop(1, '#171c2a'); c.fillStyle = bg; c.fillRect(0, 0, 720, CH);
    c.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 9; i++) c.fillRect(40 + i * 75, 0, 28, CH);
    rr(c, 28, 28, 664, CH - 56, 28); c.fillStyle = '#fbf6e8'; c.fill(); c.strokeStyle = '#2b2540'; c.lineWidth = 6; c.stroke();
    // 머리
    c.fillStyle = '#e8433b'; rr(c, 28, 28, 664, 110, 28); c.fill(); c.fillRect(28, 100, 664, 38);
    txt('📔 근무 일지', 360, 70, 44, '#fff', 'center'); txt('민원 방어대 · 관리사무소 24시', 360, 112, 20, '#ffd9d6', 'center', '600');
    const win = outcome === 'win', ds = G.dailySeed;
    txt(ds ? `📅 오늘의 당직 ${ds}` : new Date().toLocaleDateString('ko-KR'), 360, 168, 22, '#6a5f86', 'center');
    txt(win ? (G.camp ? '🏆 강원 100~500세대 정복!' : '🏆 입주자대표회의 격파!') : (G.camp ? `😵 ${M.campLabel(G)}에서 마감` : `😵 ${G.day}일차에 마감`), 360, 222, 40, win ? '#c97a00' : '#b23a3a', 'center');
    // 통계 4칸
    const stat = [['도달 일차', G.day + '일차'], ['남은 평판', `${Math.round(G.rep)}/${G.maxRep}`], ['처리 민원', num(G.stats.kills) + '건'], ['놓친 민원', num(G.stats.leaked) + '건']];
    stat.forEach((s, i) => { const x = 60 + (i % 2) * 310, y = 262 + Math.floor(i / 2) * 92; rr(c, x, y, 290, 78, 16); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#d9d0b8'; c.lineWidth = 3; c.stroke(); txt(s[0], x + 18, y + 26, 18, '#8a7f9c', 'left', '600'); txt(s[1], x + 18, y + 54, 30, '#2b2540'); });
    // MVP
    const mv = mvpOf(G);
    rr(c, 60, 456, 600, 150, 20); c.fillStyle = '#fff3c4'; c.fill(); c.strokeStyle = '#e0b84a'; c.lineWidth = 4; c.stroke();
    txt('⭐ MVP 직원', 84, 486, 20, '#a8791a');
    if (mv) {
      c.save(); c.beginPath(); c.rect(70, 496, 130, 106); c.clip(); window.ART.person(c, mv.key, 135, 548, 1, { seed: 1 }); c.restore();
      txt(M.unitName(mv.key, mv.grade || 0, mv.star) + ' ' + '★'.repeat(mv.star), 220, 534, 28, '#2b2540');
      txt(`처치 ${num(mv.kills || 0)}건 · 누적 피해 ${num(Math.round(mv.dmg || 0))}`, 220, 576, 20, '#6a5f86', 'left', '600');
    } else txt('기록 없음', 220, 550, 24, '#6a5f86');
    // 덱
    txt('📋 최종 덱', 60, 646, 22, '#2b2540');
    const deck = M.boardUnits(G).length ? M.boardUnits(G) : G.roster.slice(0, 9);
    const cols = Math.min(5, Math.max(1, deck.length)), cw = 600 / 5;
    deck.slice(0, 9).forEach((u, i) => {
      const cx = 60 + (i % 5) * cw + cw / 2 + (deck.length < 5 && i < deck.length ? (5 - deck.length) * cw / 2 : 0), cy = 700 + Math.floor(i / 5) * 150;
      rr(c, cx - 56, cy - 44, 112, 138, 14); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = M.GRADES[u.grade || 0].col || '#d9d0b8'; c.lineWidth = u.grade ? 5 : 3; c.stroke();
      window.ART.person(c, u.key, cx, cy + 22, 1, { seed: i, star: u.star }); txt('★'.repeat(u.star), cx, cy - 30, 16, '#e0a21a', 'center');
      txt(UNITS[u.key].name, cx, cy + 74, 16, '#2b2540', 'center');
      if (u.grade) txt(M.gradeName(u.key, u.grade), cx, cy - 12 + 0, 13, M.GRADES[u.grade].col === '#ffd23f' ? '#b8860b' : '#4a6fd0', 'center');
    });
    // 시너지 / 조합
    const syn = M.synergyInfo(G).filter(s => s.lv > 0).map(s => (M.SYNERGY[s.tag].icon || '') + s.tag + ' ' + s.n);
    const cmb = M.comboInfo(G).filter(x => x.on).map(x => '★' + x.name);
    const lines = [syn.join('  ·  '), cmb.join('  ·  ')].filter(Boolean);
    lines.forEach((l, i) => txt(l.length > 40 ? l.slice(0, 40) + '…' : l, 360, 968 + i * 28 - (lines.length > 1 ? 8 : 0), 18, '#6a5f86', 'center', '600'));
    // 하단: 덱 공유 코드 (친구가 '합동 근무'의 덱 코드 칸에 붙여넣어 불러올 수 있어요)
    const code = encodeDeck(M.deckSnapshot(G)), rowsC = [];
    for (let i = 0; i < code.length; i += 78) rowsC.push(code.slice(i, i + 78));
    txt('🔗 내 덱 공유 코드', 60, 1038, 18, '#2b2540');
    c.font = '12px "SFMono-Regular",Menlo,Consolas,monospace'; c.textAlign = 'left'; c.fillStyle = '#6a5f86';
    rowsC.forEach((r, i) => c.fillText(r, 60, 1064 + i * 17));
    return cvs;
  }
  function resultText(G, outcome) {
    const mv = mvpOf(G), win = outcome === 'win';
    return `🏢 민원 방어대 근무 일지${G.dailySeed ? ' [📅 오늘의 당직 ' + G.dailySeed + ']' : ''}\n${win ? (G.camp ? '🏆 강원 100~500세대 정복!' : '🏆 입주자대표회의 격파!') : '😵 ' + (G.camp ? M.campLabel(G) : G.day + '일차') + '에 마감'} (도달 ${G.day}일차 · 평판 ${Math.round(G.rep)}/${G.maxRep})\n처리 민원 ${num(G.stats.kills)}건 · 놓친 민원 ${num(G.stats.leaked)}건\n⭐ MVP ${mv ? M.unitName(mv.key, mv.grade || 0) + ' (처치 ' + (mv.kills || 0) + ')' : '-'}\n덱: ${deckEmoji(M.deckSnapshot(G))}\n#민원방어대`;
  }
  function showJournal(G, outcome, back) {
    saveRun(G, outcome === 'win');
    const cvs = drawJournal(G, outcome);
    UI.openModal(`<h2>📔 근무 일지</h2><img class="jcard" id="jImg" alt="근무 일지 카드" src="${cvs.toDataURL('image/png')}">
      <p class="sub center">이미지를 길게 누르면 바로 저장할 수도 있어요.</p>
      <div class="row"><button class="btn go" id="jPng">📥 PNG 저장</button><button class="btn" id="jCopy">📋 결과 텍스트 복사</button></div>
      <div class="row"><button class="btn" id="jRank">🏅 랭킹 등록</button><button class="btn" id="jDeck">🔗 덱 코드 복사</button><button class="btn" id="jBack">돌아가기</button></div>`);
    $('jPng').onclick = () => { try { const a = document.createElement('a'); a.href = cvs.toDataURL('image/png'); a.download = `근무일지_${G.day}일차.png`; document.body.appendChild(a); a.click(); a.remove(); UI.toast('저장을 시도했어요. 안 되면 이미지를 길게 눌러 주세요'); } catch (e) { UI.toast('이미지를 길게 눌러 저장해 주세요'); } };
    $('jCopy').onclick = async () => UI.toast((await copyText(resultText(G, outcome))) ? '결과를 복사했어요!' : '복사가 막혀 있어요');
    $('jDeck').onclick = async () => UI.toast((await copyText(encodeDeck(M.deckSnapshot(G)))) ? '덱 코드를 복사했어요!' : '복사가 막혀 있어요');
    $('jRank').onclick = () => openHub(() => showJournal(G, outcome, back), 'rank');
    $('jBack').onclick = () => { UI.sfx('click'); if (back) back(); else UI.showTitle(); };
  }

  window.MWX = { openCodex, openHub, showJournal, saveRun, encodeDeck, decodeDeck, drawJournal, resultText };
  $('bCodex').onclick = () => { if (UI.inBattle()) UI.toast('근무 중에는 열 수 없어요'); else openCodex(null); };
  $('bHub').onclick = () => openHub(null);
})();
