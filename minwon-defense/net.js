/* ==========================================================================
 * 랭킹 · 연합 레이드 서버 연결 (net.js)
 *  - config.js 에 Supabase URL/키가 있으면 REST API 로 실시간 연동
 *  - 없거나 요청이 실패하면 localStorage 모의 서버로 자동 전환 (에러 없이 동작)
 * ========================================================================== */
(function (root) {
  'use strict';
  const CFG = root.MW_CONFIG || {};
  const RAID_ID = CFG.RAID_ID || 'season1';
  const RAID_HP = 100000;
  const live = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const base = (CFG.SUPABASE_URL || '').replace(/\/+$/, '') + '/rest/v1/';
  const mem = {};
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
  };

  /* ---------------- Supabase REST ---------------- */
  async function sb(path, opt) {
    opt = opt || {};
    const r = await fetch(base + path, {
      method: opt.method || 'GET',
      headers: Object.assign({ apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, opt.headers || {}),
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return opt.method === 'POST' ? null : r.json();
  }

  /* ---------------- 모의 서버 (localStorage) ---------------- */
  const FAKE = [
    ['101동 반장', 12, 640, 9, [['guard', 3, 2, ['fix']], ['elec', 2, 1, []], ['manager', 2, 1, []], ['welder', 2, 0, []]], 18340],
    ['야간순찰의 신', 12, 598, 7, [['patrol', 3, 1, []], ['guard', 2, 1, []], ['it', 2, 0, []], ['broadcaster', 2, 0, []]], 12210],
    ['관리소장님', 11, 560, 5, [['manager', 3, 0, []], ['accountant', 2, 1, []], ['counselor', 2, 0, []]], 9120],
    ['미화여왕', 10, 502, 6, [['cleaner', 3, 1, ['purifier']], ['plumber', 2, 0, []], ['fix', 2, 0, []]], 7740],
    ['신입사원K', 9, 410, 4, [['rookie', 3, 0, []], ['counselor', 2, 0, []], ['elec', 1, 0, []]], 4680],
    ['택배왕', 8, 355, 3, [['guard', 2, 0, []], ['safety', 2, 0, []], ['fix', 1, 0, []]], 2900],
    ['소음천재', 7, 300, 4, [['elec', 2, 0, []], ['it', 1, 0, []]], 1800],
    ['지나가던주민', 5, 190, 2, [['guard', 1, 0, []], ['cleaner', 1, 0, []]], 900],
  ];
  function mockDb() {
    let db; try { db = JSON.parse(ls.get('mw_mockdb') || 'null'); } catch (e) { db = null; }
    if (!db) {
      db = { scores: [], raid: [] };
      FAKE.forEach((f, i) => {
        db.scores.push({ board: 'all', nick: f[0], day: f[1], kills: f[2], rep: f[3], deck: f[4], t: 1 + i });
        db.raid.push({ raid_id: RAID_ID, nick: f[0], damage: f[5], deck: f[4], t: 1 + i, sample: true });   // 예시 데이터: 보스 HP에는 반영하지 않아요
      });
      ls.set('mw_mockdb', JSON.stringify(db));
    }
    db.raid.forEach(r => { if (r.t < 1000) r.sample = true; });   // 예전에 저장된 예시 기록도 표시
    return db;
  }
  const saveMock = (db) => ls.set('mw_mockdb', JSON.stringify(db));

  const better = (a, b) => (b.day - a.day) || (b.kills - a.kills) || (b.rep - a.rep);
  function topScores(rows, n) {   // 닉네임당 최고 기록 하나만
    const best = {};
    rows.forEach(r => { const k = r.nick; if (!best[k] || better(best[k], r) > 0) best[k] = r; });
    return Object.values(best).sort(better).slice(0, n);
  }
  function totals(rows) {
    const m = {};
    rows.forEach(r => { const o = m[r.nick] || (m[r.nick] = { nick: r.nick, total: 0, hits: 0, deck: r.deck, sample: !!r.sample }); if (!r.sample) o.sample = false; o.total += r.damage; o.hits++; o.deck = r.deck; });
    return Object.values(m).sort((a, b) => b.total - a.total);
  }

  const api = {
    live, RAID_ID, RAID_HP,
    mode() { return live && !api._fallback ? 'live' : 'mock'; },
    _fallback: false,
    async submitScore(s) {   // {board,nick,day,kills,rep,deck}
      if (live) { try { await sb('mw_scores', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { board: s.board, nick: s.nick, day: s.day, kills: s.kills, rep: s.rep, deck: s.deck } }); api._fallback = false; return true; } catch (e) { api._fallback = true; } }
      const db = mockDb(); db.scores.push(Object.assign({ t: Date.now() }, s)); saveMock(db); return true;
    },
    async getScores(board, n) {
      n = n || 20;
      if (live) { try { const rows = await sb('mw_scores?board=eq.' + encodeURIComponent(board) + '&select=nick,day,kills,rep,deck&order=day.desc,kills.desc&limit=300'); api._fallback = false; return topScores(rows, n); } catch (e) { api._fallback = true; } }
      return topScores(mockDb().scores.filter(r => r.board === board), n);
    },
    async submitRaidHit(h) {   // {nick,damage,deck}
      const row = { raid_id: RAID_ID, nick: h.nick, damage: Math.max(0, Math.min(60000, Math.round(h.damage))), deck: h.deck };
      if (live) { try { await sb('mw_raid_hits', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: row }); api._fallback = false; return true; } catch (e) { api._fallback = true; } }
      const db = mockDb(); db.raid.push(Object.assign({ t: Date.now() }, row)); saveMock(db); return true;
    },
    async getRaid(n) {   // {total, hp, top:[{nick,total,hits,deck}]}
      n = n || 20;
      if (live) {
        try {
          const rows = await sb('mw_raid_totals?raid_id=eq.' + encodeURIComponent(RAID_ID) + '&select=nick,total,hits,deck&order=total.desc&limit=' + n);
          const sum = await sb('mw_raid_sum?raid_id=eq.' + encodeURIComponent(RAID_ID) + '&select=total');
          const total = sum && sum[0] ? Number(sum[0].total) : 0; api._fallback = false;
          return { total, hp: Math.max(0, RAID_HP - total), top: rows.map(r => ({ nick: r.nick, total: Number(r.total), hits: Number(r.hits), deck: r.deck })) };
        } catch (e) { api._fallback = true; }
      }
      const rows = mockDb().raid.filter(r => r.raid_id === RAID_ID), all = totals(rows), total = all.reduce((a, r) => a + (r.sample ? 0 : r.total), 0);   // 보스 HP는 실제 도전 기록만 깎아요
      return { total, hp: Math.max(0, RAID_HP - total), top: all.slice(0, n) };
    },
  };
  root.NET = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
