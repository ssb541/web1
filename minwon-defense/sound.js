/* 민원 방어대 — 사운드 (Web Audio API 신스, 파일 없이 전부 코드로 만듭니다)
 * SND.play(kind)       효과음
 * SND.bgm('prep'|'battle'|'off')  배경 음악 루프
 * SND.setMuted(bool)   음소거 (즉시 모든 소리·음악 정지)
 * SND.unlock()         첫 터치/클릭 때 오디오를 깨웁니다 (브라우저 자동재생 정책) */
(function (root) {
  'use strict';
  let ac = null, master = null, sfxBus = null, bgmBus = null, noiseBuf = null;
  let muted = false, mode = 'off', timer = null, nextT = 0, step = 0, bar = 0;
  const last = {};   // 효과음 종류별 마지막 재생 시각 (너무 자주 울리지 않게)
  const MIN_GAP = { thud: .07, tick: .06, zap: .08, splash: .09, fire: .09, leaf: .09, thump: .15, puff: .3, ring: .25, dodge: .2, redeem: .12, gold: .08 };

  function ctx() {
    if (!ac) {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
      ac = new AC();
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.9;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      master.connect(comp); comp.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.85; sfxBus.connect(master);
      bgmBus = ac.createGain(); bgmBus.gain.value = 0.22; bgmBus.connect(master);
      const n = ac.sampleRate * 1.2; noiseBuf = ac.createBuffer(1, n, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  // ---------- 소리 재료 ----------
  // 음 하나: 주파수 f(→f2로 미끄러짐), 길이 d, 파형, 음량 v, 시작 지연 at, 출력 bus
  function tone(f, d, type, v, at, f2, bus) {
    const t = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v || .1, t + Math.min(.012, d / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(bus || sfxBus); o.start(t); o.stop(t + d + .03);
  }
  // 잡음: 필터 종류/주파수(→f2 스윕)
  function noise(d, v, at, ft, f, f2, q, bus) {
    const t = ac.currentTime + (at || 0), s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; fl.type = ft || 'bandpass'; fl.frequency.setValueAtTime(f || 1000, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + d); fl.Q.value = q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v || .1, t + .008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl); fl.connect(g); g.connect(bus || sfxBus); s.start(t, Math.random() * .5); s.stop(t + d + .03);
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ---------- 효과음 ----------
  const FX = {
    click() { tone(560, .06, 'triangle', .1, 0, 380); },
    card() { tone(660, .05, 'triangle', .09); tone(990, .07, 'triangle', .08, .04); },
    place() { tone(320, .09, 'sine', .22, 0, 190); noise(.05, .08, 0, 'lowpass', 900); tone(740, .08, 'triangle', .07, .06); },   // 배치: 톡
    hire() { FX.place(); tone(880, .12, 'triangle', .08, .1); },
    gold() { for (let i = 0; i < 6; i++) { tone(2000 + Math.random() * 1800, .16, 'sine', .07, i * .045); } tone(1568, .18, 'triangle', .07, 0); tone(2093, .22, 'triangle', .06, .08); },   // 골드 획득: 찰랑
    start() { tone(330, .1, 'square', .07); tone(440, .1, 'square', .07, .1); tone(660, .22, 'square', .07, .2); },
    evolve() {   // 진화·합성 성공 팡파르
      [523, 659, 784, 1046].forEach((f, i) => { tone(f, .2, 'square', .06, i * .09); tone(f * 2, .2, 'triangle', .05, i * .09); });
      [523, 659, 784, 1046].forEach(f => tone(f, .7, 'triangle', .07, .4)); tone(1568, .6, 'sine', .06, .4); noise(.5, .05, .38, 'highpass', 6000);
    },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, .2, 'triangle', .1, i * .1)); tone(1568, .5, 'sine', .07, .42); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, .26, 'sawtooth', .07, i * .16)); },
    leak() { tone(170, .18, 'sawtooth', .08, 0, 90); },
    // 타격음
    thud() { tone(170, .13, 'sine', .3, 0, 55); noise(.07, .1, 0, 'lowpass', 1200); },                          // 근접 둔탁음
    zap() { noise(.14, .12, 0, 'bandpass', 3200, 900, 3); for (let i = 0; i < 4; i++) tone(900 + Math.random() * 1800, .03, 'square', .05, i * .025); },   // 전기 지직
    splash() { noise(.22, .16, 0, 'bandpass', 2200, 700, 1.2); tone(500 + Math.random() * 300, .09, 'sine', .08, .05, 1100); tone(700, .07, 'sine', .06, .12, 1400); },   // 물보라
    fire() { noise(.2, .14, 0, 'highpass', 2500, 5000); tone(260, .2, 'sawtooth', .07, 0, 110); noise(.12, .08, .05, 'bandpass', 1500, 600); },   // 불꽃
    leaf() { noise(.1, .1, 0, 'highpass', 4500, 7000); },
    tick() { tone(880, .04, 'triangle', .05, 0, 700); },
    // 스킬
    skill() { tone(420, .22, 'sine', .1, 0, 980); tone(1320, .12, 'triangle', .06, .12); noise(.12, .04, .02, 'highpass', 5000); },
    skill5() {   // ★5 발동: 웅장한 하강 저음 + 상승 화음 + 폭발
      tone(130, .8, 'sawtooth', .16, 0, 48); noise(.55, .1, 0, 'lowpass', 400, 4000);
      [262, 330, 392, 523].forEach((f, i) => { tone(f, .5, 'square', .05, .12 + i * .06); tone(f * 2, .5, 'triangle', .05, .12 + i * .06); });
      tone(60, .5, 'sine', .35, .55, 30); noise(.4, .14, .55, 'lowpass', 1800, 200); [1046, 1318, 1568].forEach((f, i) => tone(f, .5, 'sine', .05, .6 + i * .04));
    },
    // 보스 등장: 아파트 안내방송 차임벨 딩-동-댕-동 + 경고음
    boss() {
      [[659, 0], [523, .5], [587, 1.0], [392, 1.5]].forEach(p => { tone(p[0], 1.1, 'sine', .22, p[1]); tone(p[0] * 2.01, .6, 'sine', .07, p[1]); tone(p[0] * 3, .3, 'sine', .03, p[1]); });
      for (let i = 0; i < 4; i++) { tone(i % 2 ? 620 : 880, .16, 'square', .07, 2.35 + i * .2); }
    },
    mergefail() { tone(330, .28, 'sawtooth', .09, 0, 110); tone(220, .3, 'square', .06, .12, 90); noise(.25, .08, 0, 'lowpass', 900, 200); },   // 합성 실패: 풀 죽는 소리
    redeem() { tone(700, .1, 'sine', .14, 0, 1500); tone(1760, .16, 'triangle', .1, .08); tone(2349, .22, 'sine', .07, .15); },   // 갱생 퇴장: 뾰롱
    // 민원인 스킬
    thump() { tone(95, .35, 'sine', .4, 0, 38); noise(.18, .14, 0, 'lowpass', 600); },
    dodge() { tone(700, .26, 'sine', .1, 0, 330); tone(760, .22, 'sine', .06, .05, 360); },
    rev() { tone(70, .55, 'sawtooth', .1, 0, 420); noise(.5, .06, 0, 'lowpass', 500, 2000); },
    ring() { for (let i = 0; i < 4; i++) { tone(1320, .05, 'square', .05, i * .08); tone(1040, .05, 'square', .05, i * .08 + .04); } },
    puff() { noise(.35, .09, 0, 'lowpass', 700, 300); },
  };
  FX.merge = FX.evolve;

  function play(kind) {
    if (muted) return;
    const c = ctx(); if (!c || c.state !== 'running') return;
    const f = FX[kind]; if (!f) return;
    const now = c.currentTime, gap = MIN_GAP[kind] || 0;
    if (gap && last[kind] != null && now - last[kind] < gap) return;
    last[kind] = now;
    try { f(); } catch (e) { /* 소리 실패는 무시 */ }
  }

  // ---------- 배경 음악 (가볍고 경쾌한 루프) ----------
  // 코드 진행: C – Am – F – G (4마디 루프), 한 마디 = 8분음표 8칸
  const CH = [[48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50]];   // 베이스 기준 화음(미디)
  const MEL = {   // 미디 노트 (0 = 쉼표)
    prep: [[76, 0, 79, 0, 76, 0, 72, 0], [72, 0, 76, 0, 81, 0, 79, 0], [77, 0, 76, 0, 72, 0, 69, 0], [74, 0, 71, 0, 74, 0, 79, 0]],
    battle: [[79, 79, 0, 76, 0, 79, 81, 0], [81, 81, 0, 79, 0, 76, 79, 0], [77, 77, 0, 76, 0, 72, 76, 0], [74, 76, 74, 71, 0, 74, 79, 0]],
  };
  const TEMPO = { prep: 96, battle: 132 };
  function bgmStep(m, i, t) {
    const b = bar % 4, ch = CH[b], at = t - ac.currentTime;
    const note = (f, d, type, v, a, f2) => tone(f, d, type, v, at + (a || 0), f2, bgmBus);
    if (m === 'prep') {
      if (i === 0 || i === 4) note(mtof(ch[0]), .5, 'triangle', .5);                            // 베이스
      note(mtof(ch[i % 3] + 12), .3, 'sine', .22);                                           // 부드러운 아르페지오
      const mn = MEL.prep[b][i]; if (mn) note(mtof(mn), .34, 'triangle', .3);
      if (i % 2) noise(.04, .05, at, 'highpass', 7000, 0, 1, bgmBus);
    } else {
      if (i === 0 || i === 4) { note(150, .12, 'sine', .7, 0, 45); }                           // 킥
      if (i === 2 || i === 6) noise(.1, .22, at, 'bandpass', 2400, 0, 0.8, bgmBus);            // 스네어
      noise(.03, i % 2 ? .1 : .06, at, 'highpass', 8000, 0, 1, bgmBus);                         // 하이햇
      note(mtof(ch[0] + (i % 4 === 2 ? 12 : 0)), .2, 'triangle', .5);                           // 8분 베이스
      const mn = MEL.battle[b][i]; if (mn) note(mtof(mn), .2, 'square', .13);
      if (i === 0) ch.forEach(n => note(mtof(n + 12), .5, 'sine', .12));
    }
  }
  function sched() {
    if (!ac || muted || mode === 'off') return;
    const sd = 60 / TEMPO[mode] / 2;
    if (nextT < ac.currentTime) nextT = ac.currentTime + .05;
    while (nextT < ac.currentTime + .35) {
      bgmStep(mode, step, nextT);
      nextT += sd; step++; if (step >= 8) { step = 0; bar++; }
    }
  }
  function startTimer() { if (timer || !ac) return; nextT = ac.currentTime + .08; step = 0; bar = 0; timer = setInterval(sched, 90); }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function bgm(m) {
    if (m === mode) return;
    mode = m; stopTimer(); step = 0; bar = 0;
    if (m !== 'off' && !muted && ac && ac.state === 'running') startTimer();
  }
  function setMuted(v) {
    muted = !!v;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ac.currentTime, .01);   // 이미 예약된 소리까지 즉시 잠금
    if (muted) stopTimer(); else if (mode !== 'off' && ac && ac.state === 'running') startTimer();
  }
  function unlock() {
    const c = ctx(); if (!c) return;
    const go = () => { if (mode !== 'off' && !muted && !timer) startTimer(); };
    if (c.state === 'running') go(); else c.resume().then(go).catch(() => { });
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => root.addEventListener(ev, unlock, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { stopTimer(); ac.suspend && ac.suspend(); } else { ac.resume && ac.resume().then(() => { if (mode !== 'off' && !muted) startTimer(); }); } });

  root.SND = { play, bgm, setMuted, unlock, isMuted: () => muted };
})(window);
