/* ==========================================================================
 * 민원 방어대 - 그림 (art.js)
 *  이모지 대신 캔버스로 직접 그리는 캐릭터/민원/배경입니다. (외부 이미지 없음)
 *  규칙: 굵은 외곽선 + 단순한 색면 + 큰 머리(2등신 느낌)
 * ========================================================================== */
(function (root) {
  'use strict';
  const OUT = '#2b2540';
  const PI = Math.PI;

  /* ---------- 그리기 도구 ---------- */
  function rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function stroke(c, w, col) { c.lineWidth = w == null ? 3 : w; c.strokeStyle = col || OUT; c.lineJoin = 'round'; c.lineCap = 'round'; if (w !== 0) c.stroke(); }
  function fs(c, fill, w) { if (fill) { c.fillStyle = fill; c.fill(); } stroke(c, w); }
  function R(c, x, y, w, h, r, fill, sw) { rr(c, x, y, w, h, r); fs(c, fill, sw); }
  function C(c, x, y, r, fill, sw) { c.beginPath(); c.arc(x, y, r, 0, PI * 2); fs(c, fill, sw); }
  function E(c, x, y, rx, ry, fill, sw) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, PI * 2); fs(c, fill, sw == null ? 0 : sw); }
  function poly(c, pts, fill, sw) { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); fs(c, fill, sw); }
  function line(c, x1, y1, x2, y2, w, col) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); stroke(c, w, col); }
  function dome(c, x, y, r, fill, sw) { c.beginPath(); c.arc(x, y, r, PI, 0); c.closePath(); fs(c, fill, sw); }
  const lerp = (a, b, k) => a + (b - a) * k;

  /* =====================================================================
   *  픽셀 도트 스프라이트 (직원 16종 · 민원 13종)
   *  assets/staff/{key}.png · assets/enemies/{key}.png
   *  원본 기준선: 일반 128 캔버스의 발바닥 y=124, 보스 176 캔버스의 y=172
   *  → 알파 경계를 직접 재서 발바닥에 정확히 맞춘다.
   * ===================================================================== */
  const SPR_K = 64 / 118;   // 원본 캐릭터 118px → 게임 64px (모든 스프라이트 공통 배율)
  const SPR_IDS = {
    staff: ['guard', 'cleaner', 'fix', 'rookie', 'accountant', 'counselor', 'safety', 'elec', 'manager', 'gardener', 'plumber', 'patrol', 'welder', 'it', 'purifier', 'broadcaster'],
    enemies: ['noise', 'parcel', 'parking', 'leak', 'drip', 'call', 'drunk', 'rider', 'smoker', 'boss1', 'boss2', 'boss3', 'raid', 'boss_dog', 'boss_dog_tamed', 'dog', 'boss_kids', 'boss_kids_tamed'],   // boss_dog*·dog·boss_kids* 도 파일이 없으면 절차적 그림으로 대체
  };
  const SPR = { staff: {}, enemies: {}, evo: {} };
  const SPR_META = new WeakMap();
  const SPR_FLASH = new WeakMap();
  const SPR_STATE = { started: false, done: false, left: 0, waiters: [] };

  function measureSprite(img) {
    try {
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(img, 0, 0);
      const d = c.getImageData(0, 0, cv.width, cv.height).data;
      let top = cv.height, bottom = -1, left = cv.width, right = -1;
      for (let y = 0; y < cv.height; y++) {
        const row = y * cv.width;
        for (let x = 0; x < cv.width; x++) {
          if (d[(row + x) * 4 + 3] > 8) {
            if (y < top) top = y;
            if (y > bottom) bottom = y;
            if (x < left) left = x;
            if (x > right) right = x;
          }
        }
      }
      if (bottom < 0) return { top: 0, bottom: img.naturalHeight, left: 0, right: img.naturalWidth };
      return { top: top, bottom: bottom + 1, left: left, right: right + 1 };
    } catch (e) {
      return { top: 0, bottom: Math.round(img.naturalHeight * 0.97), left: 0, right: img.naturalWidth };
    }
  }

  function loadSprites(cb) {
    if (SPR_STATE.done) { if (cb) cb(); return; }
    if (cb) SPR_STATE.waiters.push(cb);
    if (SPR_STATE.started) return;
    SPR_STATE.started = true;
    const jobs = [];
    SPR_IDS.staff.forEach(k => jobs.push(['staff', k, 'assets/staff/' + k + '.png']));
    SPR_IDS.enemies.forEach(k => jobs.push(['enemies', k, 'assets/enemies/' + k + '.png']));
    SPR_IDS.staff.forEach(k => [1, 2, 3, 4, 5].forEach(t => jobs.push(['evo', k + '_' + t, 'assets/staff-evo/' + k + '_' + t + '.png'])));   // ★1~★5 진화 도트
    SPR_STATE.left = jobs.length;
    const fin = () => {
      if (--SPR_STATE.left > 0) return;
      SPR_STATE.done = true;
      const q = SPR_STATE.waiters; SPR_STATE.waiters = [];
      q.forEach(f => { try { f(); } catch (e) { /* 무시 */ } });
    };
    jobs.forEach(j => {
      const img = new Image();
      img.onload = () => { SPR_META.set(img, measureSprite(img)); SPR[j[0]][j[1]] = img; fin(); };
      img.onerror = () => { fin(); };
      img.src = j[2];
    });
  }

  function spr(grp, key) {
    const img = SPR[grp] && SPR[grp][key];
    return img && img.complete && img.naturalWidth ? img : null;
  }

  // footY = 발바닥 y(로컬 좌표), k = 추가 배율(보통 1)
  function drawSpr(c, img, footY, k) {
    const m = SPR_META.get(img) || { bottom: img.naturalHeight };
    const s = (k || 1) * SPR_K, w = img.naturalWidth * s, h = img.naturalHeight * s;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, -w / 2, footY - m.bottom * s, w, h);
  }

  function sprSilhouette(img) {
    let cv = SPR_FLASH.get(img);
    if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = false; c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-in'; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    SPR_FLASH.set(img, cv);
    return cv;
  }

  // 피격 하얀 플래시 — 스프라이트 실루엣 전체를 밝힌다
  function drawSprFlash(c, img, footY, k) {
    const m = SPR_META.get(img) || { bottom: img.naturalHeight };
    const s = (k || 1) * SPR_K, w = img.naturalWidth * s, h = img.naturalHeight * s;
    c.save(); c.globalAlpha = 0.85; c.imageSmoothingEnabled = false;
    c.drawImage(sprSilhouette(img), -w / 2, footY - m.bottom * s, w, h);
    c.restore();
  }

  // 스프라이트가 화면에서 실제로 차지하는 높이(불투명 영역) — 말풍선·이펙트 위치를 잡을 때 씁니다
  function sprH(grp, key) {
    const img = spr(grp, key); if (!img) return 0;
    const m = SPR_META.get(img) || { top: 0, bottom: img.naturalHeight };
    return (m.bottom - m.top) * SPR_K;
  }
  function sprKey(type, tamed) { return type === 'bossdog' ? (tamed ? 'boss_dog_tamed' : 'boss_dog') : type === 'boss_kids' ? (tamed ? 'boss_kids_tamed' : 'boss_kids') : type; }
  /* ---------- 민원인 크기 통일 ----------
   * PNG 도트는 그림마다 원본 높이가 달라서, 종류별로 '화면에서 차지할 높이(px)'만 정해 두고
   * 그 높이에 맞춰 배율을 계산합니다. 그래서 어떤 민원이 와도 크기가 들쭉날쭉하지 않습니다.
   *  - 일반: 직원 기준 크기와 동일(64px) · 꼬마(drip) 48px · 소환 강아지 40px
   *  - 보스급(boss1~3·boss_dog·boss_kids): 일반의 1.5배(96px), raid 1.6배(102px)
   *  - 갱생(tamed): 일반과 자연스럽게 어울리는 66px, 갱생한 보스는 76px
   */
  const EN_H = { normal: 64, small: 48, dog: 40, boss: 96, raid: 102, tamed: 66, bossTamed: 76 };
  const BOSS_KEYS = { boss1: 1, boss2: 1, boss3: 1, raid: 1, bossdog: 1, boss_kids: 1 };
  function enemyTargetH(type, tamed) {
    if (type === 'raid') return tamed ? EN_H.bossTamed : EN_H.raid;
    if (BOSS_KEYS[type]) return tamed ? EN_H.bossTamed : EN_H.boss;
    if (type === 'dog') return EN_H.dog;
    if (type === 'drip') return EN_H.small;
    return tamed ? EN_H.tamed : EN_H.normal;
  }
  // 목표 높이에 맞춘 drawSpr 추가 배율 (k)
  function sprScale(img, targetH) {
    const m = SPR_META.get(img); if (!m) return targetH / (SPR_K * img.naturalHeight);
    const oh = (m.bottom - m.top) || img.naturalHeight;
    return targetH / (oh * SPR_K);
  }
  function enemyH(type, tamed) {
    const key = sprKey(type, tamed);   // raid 는 raid.png
    if (spr('enemies', key)) return enemyTargetH(type, tamed);
    return (H50[type] || 85) * SPR_K;
  }

  // 초상화용: 스프라이트를 주어진 상자에 꽉 차게(잘리지 않게) 그린 캔버스
  function staffSpr(key, star) { return (star && spr('evo', key + '_' + Math.max(1, Math.min(5, star)))) || spr('staff', key); }
  function portraitCanvas(kind, key, w, h, star) {
    const grp = kind === 'p' ? 'staff' : 'enemies';
    const img = kind === 'p' ? staffSpr(key, star) : spr(grp, key);
    const m = img && SPR_META.get(img);
    if (!img || !m) return null;
    const cvs = document.createElement('canvas'); cvs.width = w; cvs.height = h;
    const c = cvs.getContext('2d'); c.imageSmoothingEnabled = false;
    const padX = Math.round(w * 0.05), padT = Math.round(h * 0.05), padB = Math.round(h * 0.045);
    const bw = Math.max(1, m.right - m.left), bh = Math.max(1, m.bottom - m.top);
    const k = Math.min((w - padX * 2) / bw, (h - padT - padB) / bh);
    const dx = w / 2 - ((m.left + m.right) / 2) * k;
    const dy = h - padB - m.bottom * k;
    c.drawImage(img, dx, dy, img.naturalWidth * k, img.naturalHeight * k);
    return cvs;
  }

  /* =====================================================================
   *  직원 (원점 = 몸 중심, 발바닥은 y+38)
   * ===================================================================== */
  const PEOPLE = {
    guard: {
      skin: '#f2c79b', shirt: '#2d4a8a', pants: '#243558', hair: '#2a2a33', scale: 1.05,
      body(c, x, y) {
        c.fillStyle = '#ffd23f'; c.fillRect(x - 15, y + 7, 30, 5); c.fillRect(x - 15, y + 16, 30, 4);
        C(c, x, y + 1, 1.8, '#ffd23f', 0); C(c, x, y + 24 - 3, 0, '#000', 0);
        R(c, x + 5, y - 1, 7, 6, 1.5, '#fff', 1.5);                       // 이름표
      },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#243d7a', 3); R(c, x - 21, y - 5, 42, 6, 3, '#1b2e5e', 2.5);
        C(c, x, y - 13, 3.8, '#ffd23f', 1.5);
      },
      hold(c, x, y) { c.save(); c.translate(x, y); c.rotate(-0.45); R(c, -2.5, -26, 5, 30, 2.5, '#303040', 2); c.restore(); },
    },
    cleaner: {
      skin: '#f5cfa8', shirt: '#f2a1c4', pants: '#7a6aa8', hair: '#5a3a28',
      body(c, x, y) {
        R(c, x - 12, y + 1, 24, 24, 7, '#bfe6f7', 2.5); R(c, x - 6, y + 12, 12, 7, 2, '#9ad0ea', 1.5);
        line(c, x - 9, y + 1, x - 12, y - 3, 2.5);
      },
      hairBack(c, x, y) { R(c, x - 18, y - 14, 36, 26, 12, '#5a3a28', 3); },
      top(c, x, y) {
        dome(c, x, y - 2, 18, '#f26d9a', 3); C(c, x + 15, y - 9, 6, '#f26d9a', 2.5);
        [[-8, -12], [2, -15], [9, -9], [-2, -6]].forEach(p => C(c, x + p[0], y + p[1], 1.8, '#fff', 0));
      },
      hold(c, x, y) {
        c.save(); c.translate(x + 2, y); c.rotate(0.12);
        R(c, -2, -50, 4, 70, 2, '#b8884a', 2); R(c, -12, 14, 24, 9, 3, '#f2f2f2', 2.5);
        for (let i = -9; i <= 9; i += 4.5) line(c, i, 19, i, 24, 1.5);
        c.restore();
      },
    },
    fix: {
      skin: '#f0bf94', shirt: '#f0a02a', pants: '#3b5f9c', hair: '#3a2a1e',
      body(c, x, y) {
        R(c, x - 11, y + 3, 22, 23, 5, '#3b5f9c', 2.5); line(c, x - 9, y + 3, x - 12, y - 3, 3); line(c, x + 9, y + 3, x + 12, y - 3, 3);
        R(c, x - 6, y + 12, 12, 8, 2, '#2f4f87', 1.5); C(c, x - 9, y + 5, 1.6, '#ffd23f', 0); C(c, x + 9, y + 5, 1.6, '#ffd23f', 0);
      },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#ffb21e', 3); R(c, x - 22, y - 5, 44, 6, 3, '#ff9800', 2.5); R(c, x - 3.5, y - 22, 7, 14, 2.5, '#ff9800', 2);
      },
      hold(c, x, y) {
        c.save(); c.translate(x, y); c.rotate(-0.7);
        R(c, -2.5, -26, 5, 30, 2.5, '#b9c2cf', 2); C(c, 0, -29, 7, '#b9c2cf', 2.2); R(c, -2.5, -38, 5, 7, 0, '#8e9aae', 0);
        c.restore();
      },
    },
    rookie: {
      skin: '#f6d2b0', shirt: '#f7f9ff', pants: '#3a4156', hair: '#2b2b38',
      body(c, x, y) {
        poly(c, [[x, y - 3], [x - 4.5, y + 3], [x, y + 20], [x + 4.5, y + 3]], '#e5484d', 2);
        R(c, x - 14, y + 10, 9, 11, 2, '#9fd4ff', 1.5);
      },
      top(c, x, y) {
        dome(c, x, y - 2, 18, '#2b2b38', 3);
        c.beginPath(); c.moveTo(x - 14, y - 6); c.quadraticCurveTo(x - 4, y - 16, x + 4, y - 6); c.quadraticCurveTo(x + 10, y - 12, x + 16, y - 5); c.lineTo(x + 16, y - 12); c.lineTo(x - 15, y - 12); c.closePath(); fs(c, '#2b2b38', 2);
        E(c, x + 20, y - 8, 2.6, 3.6, '#7fd0ff', 1.2);                     // 땀방울
      },
      hold(c, x, y) { R(c, x - 2, y - 4, 17, 22, 2, '#f3d58a', 2); R(c, x + 1, y - 1, 11, 4, 1, '#fff', 0); },
    },
    accountant: {
      skin: '#f5d0b0', shirt: '#f5ead2', pants: '#4a4a5c', hair: '#6a4328',
      body(c, x, y) {
        R(c, x - 15, y - 2, 30, 27, 9, '#2f9c95', 2.5); poly(c, [[x - 6, y - 3], [x, y + 5], [x + 6, y - 3]], '#fff', 2);
      },
      hairBack(c, x, y) { R(c, x - 19, y - 14, 38, 33, 15, '#6a4328', 3); },
      top(c, x, y) {
        dome(c, x, y - 2, 18, '#6a4328', 3); E(c, x - 6, y - 11, 11, 5, '#6a4328', 0); E(c, x + 8, y - 12, 9, 4, '#6a4328', 0);
        c.strokeStyle = '#3a3a48'; c.lineWidth = 2; c.beginPath(); c.arc(x - 6, y + 1, 5.2, 0, PI * 2); c.stroke();
        c.beginPath(); c.arc(x + 6, y + 1, 5.2, 0, PI * 2); c.stroke(); line(c, x - 1, y + 1, x + 1, y + 1, 2, '#3a3a48');
      },
      hold(c, x, y) {
        R(c, x - 2, y + 1, 24, 17, 2, '#a56a2f', 2);
        for (let i = 0; i < 3; i++) { line(c, x + 1, y + 5 + i * 5, x + 19, y + 5 + i * 5, 1.2); C(c, x + 5 + i * 5, y + 5 + i * 5, 2, '#f5e9c8', 1); C(c, x + 14 - i * 3, y + 5 + i * 5, 2, '#f5e9c8', 1); }
      },
    },
    counselor: {
      skin: '#f5d0b0', shirt: '#b49cf2', pants: '#4d4770', hair: '#4a2e3a',
      body(c, x, y) { R(c, x - 10, y - 3, 20, 6, 3, '#fff', 1.5); C(c, x, y + 12, 2, '#fff', 0); },
      hairBack(c, x, y) { R(c, x - 20, y - 14, 40, 50, 17, '#4a2e3a', 3); },
      top(c, x, y) {
        dome(c, x, y - 2, 18, '#4a2e3a', 3); E(c, x - 5, y - 10, 13, 6, '#4a2e3a', 0);
        c.strokeStyle = '#34343f'; c.lineWidth = 4; c.beginPath(); c.arc(x, y - 1, 20, PI * 1.05, PI * 1.95); c.stroke();
        C(c, x - 19, y + 2, 5, '#ff6fa8', 2); C(c, x + 19, y + 2, 5, '#ff6fa8', 2);
        c.strokeStyle = '#34343f'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 19, y + 6); c.quadraticCurveTo(x + 18, y + 16, x + 6, y + 13); c.stroke(); C(c, x + 5, y + 13, 2.6, '#34343f', 0);
      },
      hold(c, x, y) { R(c, x - 2, y + 2, 17, 21, 2, '#fff3c4', 2); for (let i = 0; i < 3; i++) line(c, x + 2, y + 8 + i * 5, x + 12, y + 8 + i * 5, 1.2); },
    },
    safety: {
      skin: '#f0bf94', shirt: '#27344d', pants: '#27344d', hair: '#3a2a1e',
      body(c, x, y) {
        R(c, x - 16, y - 3, 32, 28, 10, '#ff8a2b', 2.5); c.fillStyle = '#fff'; c.fillRect(x - 15, y + 8, 30, 4); c.fillRect(x - 15, y + 17, 30, 4);
      },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#e8433b', 3); R(c, x - 21, y - 5, 42, 6, 3, '#c9302a', 2.5); R(c, x - 5, y - 15, 10, 8, 2, '#fff', 1.5);
        line(c, x - 3, y - 11, x + 3, y - 11, 1.5, '#e8433b'); line(c, x, y - 14, x, y - 8, 1.5, '#e8433b');
      },
      hold(c, x, y) {
        R(c, x - 3, y - 6, 14, 30, 5, '#d92d2d', 2.5); R(c, x, y - 11, 8, 6, 2, '#2a2a33', 2); R(c, x - 1, y + 6, 10, 9, 1, '#fff', 1.2);
        c.strokeStyle = OUT; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 8, y - 8); c.quadraticCurveTo(x + 18, y - 8, x + 16, y + 2); c.stroke();
      },
    },
    elec: {
      skin: '#f2c398', shirt: '#4d5a73', pants: '#2f3750', hair: '#2a2a33', glove: '#ffd23f',
      body(c, x, y) {
        R(c, x - 6, y + 3, 12, 11, 3, '#ffd23f', 1.8);
        poly(c, [[x + 1, y + 4], [x - 3, y + 9], [x, y + 9], [x - 1, y + 13], [x + 4, y + 7], [x + 1, y + 7]], '#2b2540', 0);
      },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#ffd23f', 3); R(c, x - 22, y - 5, 44, 6, 3, '#f2b705', 2.5);
        poly(c, [[x + 2, y - 20], [x - 4, y - 12], [x - 0.5, y - 12], [x - 2, y - 6], [x + 5, y - 14], [x + 1, y - 14]], '#2b2540', 0);
      },
      hold(c, x, y, t) {
        R(c, x - 2, y - 2, 7, 26, 2.5, '#ffd23f', 2);
        c.strokeStyle = '#7ad7ff'; c.lineWidth = 2.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + 1, y - 4);
        const j = Math.floor(t * 18);
        for (let i = 1; i <= 4; i++) c.lineTo(x + 1 + (((j * 7 + i * 13) % 11) - 5), y - 4 - i * 5);
        c.stroke();
      },
    },
    manager: {
      skin: '#f1c9a4', shirt: '#3d4058', pants: '#33364b', hair: '#c9cbd6', scale: 1.1,
      body(c, x, y) {
        poly(c, [[x - 7, y - 3], [x, y + 8], [x + 7, y - 3]], '#fff', 2); poly(c, [[x, y + 1], [x - 3.5, y + 6], [x, y + 22], [x + 3.5, y + 6]], '#d94a4a', 2);
        line(c, x - 12, y + 6, x - 4, y + 25, 1.5); line(c, x + 12, y + 6, x + 4, y + 25, 1.5);
      },
      top(c, x, y) {
        dome(c, x, y - 4, 17.5, '#c9cbd6', 3); E(c, x, y - 8, 11, 6, '#f1c9a4', 0);
        E(c, x - 6, y + 6, 6, 3, '#9a9cab', 1.5); E(c, x + 6, y + 6, 6, 3, '#9a9cab', 1.5);
        c.strokeStyle = '#3a3a48'; c.lineWidth = 2; c.beginPath(); c.arc(x - 6, y + 0.5, 5, 0, PI * 2); c.stroke(); c.beginPath(); c.arc(x + 6, y + 0.5, 5, 0, PI * 2); c.stroke();
        line(c, x - 1, y + 0.5, x + 1, y + 0.5, 2, '#3a3a48');
      },
      hold(c, x, y) { R(c, x - 3, y - 2, 19, 25, 2, '#c9a36a', 2); R(c, x, y + 2, 13, 19, 1, '#fff', 1.2); for (let i = 0; i < 3; i++) line(c, x + 3, y + 7 + i * 5, x + 10, y + 7 + i * 5, 1.1); },
    },
    gardener: {
      skin: '#eab98c', shirt: '#7fbf5a', pants: '#6b5a3c', hair: '#5a3a28',
      body(c, x, y) { R(c, x - 12, y + 2, 24, 23, 6, '#8a5a2b', 2.5); line(c, x - 8, y + 2, x - 10, y - 3, 3); line(c, x + 8, y + 2, x + 10, y - 3, 3); C(c, x, y + 14, 3, '#5fa83a', 1.5); },
      top(c, x, y) {
        dome(c, x, y - 3, 17, '#5a3a28', 3);
        E(c, x, y - 7, 30, 6, '#e8c872', 2.5); dome(c, x, y - 8, 13, '#f0d68a', 2.5); R(c, x - 13, y - 10, 26, 4, 1, '#5fa83a', 1.5);
      },
      hold(c, x, y) { c.save(); c.translate(x, y); c.rotate(-0.3); R(c, -2, -22, 4, 44, 2, '#8a5a2b', 2); R(c, -9, -30, 18, 11, 3, '#9aa7b5', 2.5); c.restore(); },
    },
    plumber: {
      skin: '#f0bf94', shirt: '#3b8fd9', pants: '#2c4f7a', hair: '#3a2a1e',
      body(c, x, y) { R(c, x - 11, y + 3, 22, 23, 5, '#2c6fb0', 2.5); R(c, x - 5, y + 12, 10, 8, 2, '#235a91', 1.5); C(c, x - 9, y + 5, 1.6, '#ffd23f', 0); C(c, x + 9, y + 5, 1.6, '#ffd23f', 0); },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#e8433b', 3); R(c, x - 21, y - 5, 42, 6, 3, '#c9302a', 2.5);
        C(c, x, y - 12, 4.5, '#fff', 1.5); line(c, x - 2.5, y - 12, x + 2.5, y - 12, 1.6, '#e8433b');
        E(c, x, y + 7, 9, 3, '#3a2a1e', 1.5);
      },
      hold(c, x, y) {
        R(c, x - 3, y - 4, 7, 28, 3, '#c9302a', 2); R(c, x - 3, y - 11, 21, 7, 3, '#9aa7b5', 2.2); C(c, x + 17, y - 7, 5, '#9aa7b5', 2.2); R(c, x + 12, y - 8, 4, 3, 0, '#58d6ff', 0);
      },
    },
    welder: {
      skin: '#e8b48a', shirt: '#d9561f', pants: '#3a3a48', hair: '#2a2a33', glove: '#b8884a',
      body(c, x, y) { R(c, x - 14, y + 1, 28, 26, 8, '#8a5a2b', 2.5); R(c, x - 5, y + 10, 10, 9, 2, '#6f4620', 1.5); },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#2f3340', 3); R(c, x - 17, y - 8, 34, 14, 5, '#3b4152', 2.5);
        R(c, x - 12, y - 4, 24, 6, 2, '#b8f2ff', 1.5); line(c, x - 12, y - 1, x + 12, y - 1, 1, 'rgba(255,255,255,.5)');
      },
      hold(c, x, y, t) {
        R(c, x - 3, y + 2, 8, 20, 3, '#6a7280', 2.2); R(c, x - 1, y - 6, 4, 9, 1, '#aab4c2', 1.5);
        C(c, x + 1, y - 9, 4.5 + Math.sin(t * 25) * 1.2, '#ffd23f', 1); C(c, x + 1, y - 9, 2.3, '#fff', 0);
      },
    },
    it: {
      skin: '#f5d0b0', shirt: '#4a3d6b', pants: '#2a2a3c', hair: '#1f1f2a',
      body(c, x, y) { R(c, x - 14, y - 2, 28, 27, 9, '#e9e6f5', 2.5); R(c, x - 6, y + 4, 12, 8, 2, '#4a3d6b', 1.5); C(c, x, y + 8, 1.8, '#7af0a8', 0); },
      hairBack(c, x, y) { R(c, x - 18, y - 13, 36, 26, 12, '#1f1f2a', 3); },
      top(c, x, y) {
        dome(c, x, y - 2, 18, '#1f1f2a', 3); E(c, x - 4, y - 10, 12, 5, '#1f1f2a', 0);
        c.strokeStyle = '#7af0a8'; c.lineWidth = 2.2; c.strokeRect(x - 12, y - 4, 10, 9); c.strokeRect(x + 2, y - 4, 10, 9); line(c, x - 2, y, x + 2, y, 2, '#7af0a8');
      },
      hold(c, x, y) { R(c, x - 3, y + 4, 22, 15, 2, '#2d3a4f', 2); R(c, x - 1, y + 6, 18, 10, 1, '#7af0a8', 1.2); R(c, x - 4, y + 18, 24, 3, 1, '#9aa7b5', 1.5); },
    },
    patrol: {
      skin: '#f0bf94', shirt: '#1f2a44', pants: '#1a2236', hair: '#2a2a33',
      body(c, x, y) { R(c, x - 15, y + 7, 30, 4, 0, '#ffd23f', 0); R(c, x - 14, y + 18, 28, 4, 0, '#ffd23f', 0); R(c, x + 4, y - 1, 8, 6, 1.5, '#fff', 1.5); C(c, x - 9, y + 3, 2.4, '#ffd23f', 1); },
      top(c, x, y) {
        dome(c, x, y - 3, 18, '#1a2236', 3); R(c, x - 20, y - 5, 40, 6, 3, '#10182b', 2.5); R(c, x - 10, y - 17, 20, 3, 1, '#ffd23f', 0); C(c, x, y - 12, 3.4, '#ffd23f', 1.5);
      },
      hold(c, x, y, t) {
        c.save(); c.translate(x, y + 6); c.rotate(-0.5); R(c, -3, -14, 7, 24, 3, '#3a3f4d', 2);
        c.globalAlpha = .35 + .1 * Math.sin(t * 8); c.fillStyle = '#fff6b0'; c.beginPath(); c.moveTo(-3, -14); c.lineTo(-14, -42); c.lineTo(14, -42); c.lineTo(4, -14); c.fill(); c.restore();
      },
    },
    purifier: {
      skin: '#f5d0b0', shirt: '#7fd0f0', pants: '#3b5f7a', hair: '#8a5a3c',
      body(c, x, y) { R(c, x - 14, y - 1, 28, 26, 8, '#fff', 2.5); C(c, x, y + 12, 5, '#58c4ee', 1.8); line(c, x, y + 8, x, y + 16, 1.5, '#fff'); },
      hairBack(c, x, y) { R(c, x - 18, y - 13, 36, 28, 13, '#8a5a3c', 3); },
      top(c, x, y) { dome(c, x, y - 2, 18, '#8a5a3c', 3); E(c, x, y - 11, 14, 5, '#8a5a3c', 0); R(c, x - 17, y - 14, 34, 5, 2, '#58c4ee', 2); },
      hold(c, x, y) { R(c, x - 4, y - 8, 15, 30, 4, '#e6f4fb', 2.2); R(c, x - 2, y - 5, 11, 12, 3, '#58c4ee', 1.5); C(c, x + 3, y + 13, 2, '#58c4ee', 0); R(c, x - 2, y + 18, 11, 4, 1, '#9aa7b5', 1.2); },
    },
    broadcaster: {
      skin: '#f0c9a4', shirt: '#9a4dd6', pants: '#3a2f55', hair: '#e8c872',
      body(c, x, y) { R(c, x - 12, y - 2, 24, 8, 4, '#fff', 1.5); C(c, x, y + 14, 3, '#ffd23f', 1.5); },
      hairBack(c, x, y) { R(c, x - 19, y - 13, 38, 36, 15, '#e8c872', 3); },
      top(c, x, y) {
        dome(c, x, y - 2, 18, '#e8c872', 3); E(c, x - 5, y - 10, 12, 5, '#e8c872', 0);
        c.strokeStyle = '#2a2a33'; c.lineWidth = 3.5; c.beginPath(); c.arc(x, y - 1, 20, PI * 1.05, PI * 1.95); c.stroke();
        C(c, x - 19, y + 2, 5.5, '#2a2a33', 2); C(c, x + 19, y + 2, 5.5, '#2a2a33', 2);
        c.strokeStyle = '#2a2a33'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 19, y + 6); c.quadraticCurveTo(x - 20, y + 14, x - 8, y + 12); c.stroke(); C(c, x - 7, y + 12, 2.6, '#ff4d6d', 1);
      },
      hold(c, x, y) { R(c, x - 3, y - 4, 7, 26, 3, '#3a2f55', 2); C(c, x + 0.5, y - 9, 6.5, '#2a2a33', 2); C(c, x + 0.5, y - 9, 3, '#5a5a6a', 0); },
    },
  };

  function person(c, key, x, y, t, st) {
    st = st || {};
    const o = PEOPLE[key];
    // 픽셀 도트 PNG 가 있으면 그걸 그리고, 없으면 아래 절차적 드로잉으로 대체
    const simg = staffSpr(key, st.star);
    // 도트는 16종 모두 같은 기준 크기(64px)로 그립니다 — 옛날 절차적 그림의 scale(경비원 1.05·소장 1.10)은 도트에 적용하지 않습니다
    const s = simg ? 1 : (o.scale || 1);
    const idle = st.dead ? 0 : Math.sin(t * 3 + (st.seed || 0)) * 1.6;
    const walk = st.walk ? Math.sin(t * 12) : 0, hop = st.walk ? -Math.abs(walk) * 5 : 0;
    c.save();
    c.translate(x + (st.lunge || 0), y + idle * 0.5 + hop); c.scale(st.flip ? -s : s, s);
    if (st.dead) { const f = Math.min(1, (st.deadT || 0) / 0.35); c.translate(0, 4 + f * 16); c.rotate(f * 1.45); c.globalAlpha = 0.55; }
    else c.rotate((st.lean || 0) * 0.12 + (st.walk ? 0.07 + Math.sin(t * 12) * 0.03 : Math.sin(t * 2.6 + (st.seed || 0)) * 0.012));
    const cx = 0, cy = 0, hy = -21 + idle * 0.4 + (st.walk ? Math.sin(t * 24) * 0.9 : 0);
    E(c, 0, 38, 21 + hop * 0.7, 6 + hop * 0.15, 'rgba(0,0,0,.28)', 0);
    if (simg) {
      if (st.sx) { c.translate(0, 39); c.scale(st.sx, st.sy); c.translate(0, -39); }   // 스쿼시 & 스트레치(탄력 도약)
      drawSpr(c, simg, 39);
      if (st.hit) drawSprFlash(c, simg, 39);   // 피격 하얀 번쩍임
      c.restore(); return;
    }
    // 다리 + 신발
    const lg = walk * 4;
    R(c, -11 - lg * 0.6, 22, 9, 15 - Math.max(0, lg), 3, o.pants, 2.5); R(c, 2 + lg * 0.6, 22, 9, 15 + Math.min(0, lg), 3, o.pants, 2.5);
    R(c, -13 - lg, 33 - Math.max(0, lg), 12, 6, 3, '#3a3248', 2); R(c, 1 + lg, 33 + Math.min(0, lg), 12, 6, 3, '#3a3248', 2);
    if (o.hairBack) o.hairBack(c, 0, hy);
    // 몸
    R(c, -16, -3, 32, 28, 10, o.shirt, 3);
    R(c, -15, 13, 30, 11, 8, 'rgba(0,0,0,.11)', 0); line(c, -11, 1, -11, 9, 2.2, 'rgba(255,255,255,.3)');
    // 팔 (뒤)
    c.save(); c.translate(-19, 4); c.rotate((st.cheer || 0) * 2.5 + (st.walk ? walk * 0.5 : 0)); c.translate(19, -4);
    R(c, -23, 2, 8, 19, 4, o.shirt, 2.5); C(c, -19, 23, 4.2, o.glove || o.skin, 2);
    c.restore();
    if (o.body) o.body(c, cx, cy);
    // 팔 (앞) + 들고 있는 물건
    c.save(); c.translate(19, 4); c.rotate((st.swing || 0) + (st.walk && !st.swing ? -walk * 0.5 : 0)); c.translate(-19, -4);
    if (o.hold) o.hold(c, 20, 18, t);
    R(c, 15, 2, 8, 19, 4, o.shirt, 2.5); C(c, 19, 23, 4.2, o.glove || o.skin, 2);
    c.restore();
    // 머리
    C(c, -17, hy + 2, 3.6, o.skin, 2); C(c, 17, hy + 2, 3.6, o.skin, 2);
    C(c, 0, hy, 17, o.skin, 3);
    const blink = (Math.floor(t * 1.1 + (st.seed || 0)) % 5 === 0) && ((t * 1.1) % 1 < 0.12);
    if (blink) { line(c, -9, hy + 1, -4, hy + 1, 2); line(c, 4, hy + 1, 9, hy + 1, 2); }
    else { E(c, -6.5, hy + 1, 2.3, 3.2, OUT, 0); E(c, 6.5, hy + 1, 2.3, 3.2, OUT, 0); C(c, -5.8, hy - 0.4, 0.9, '#fff', 0); C(c, 7.2, hy - 0.4, 0.9, '#fff', 0); }
    E(c, -11.5, hy + 7, 3.4, 2.2, 'rgba(255,120,120,.55)', 0); E(c, 11.5, hy + 7, 3.4, 2.2, 'rgba(255,120,120,.55)', 0);
    if (st.shout) E(c, 0, hy + 8, 3.2, 3.8, '#5a1f2a', 1.6);
    else { c.beginPath(); c.arc(0, hy + 6, 3.2, 0.15 * PI, 0.85 * PI); stroke(c, 1.8); }
    E(c, -6, hy - 10, 6, 3.2, 'rgba(255,255,255,.28)', 0);
    if (o.top) o.top(c, 0, hy);
    c.restore();
  }

  /* =====================================================================
   *  민원 (원점 = 중심, 기준 크기 56, 왼쪽을 바라봄)
   * ===================================================================== */
  function angryEyes(c, x, y, k, look) {
    k = k || 1; look = look == null ? -1.5 : look;
    [-1, 1].forEach(s => {
      E(c, x + s * 7 * k, y, 4.6 * k, 5.2 * k, '#fff', 2); C(c, x + s * 7 * k + look, y + 1, 2.3 * k, OUT, 0);
      line(c, x + s * 12 * k, y - 8.5 * k, x + s * 2.5 * k, y - 4.5 * k, 2.6 * k);
    });
  }
  const ENEMY_ART = {
    noise(c, t) {
      for (let i = 0; i < 3; i++) {
        const r = 30 + i * 8 + ((t * 40) % 16); c.globalAlpha = 1 - ((r - 30) / 40);
        c.strokeStyle = '#d6c4ff'; c.lineWidth = 3; c.beginPath(); c.arc(-4, -2, r, PI * 0.82, PI * 1.18); c.stroke();
      }
      c.globalAlpha = 1;
      E(c, 0, 4, 25, 23, '#9b6cf5', 3); E(c, -8, -8, 7, 4, 'rgba(255,255,255,.4)', 0);
      R(c, -16, 24, 9, 6, 3, '#6d44c4', 2); R(c, 7, 24, 9, 6, 3, '#6d44c4', 2);
      angryEyes(c, 0, -3, 1); E(c, 0, 13, 9, 6, '#3b1f66', 2); E(c, 0, 16, 5, 3, '#ff7d9c', 0);
    },
    parcel(c, t) {
      R(c, -24, -22, 48, 44, 5, '#d39a52', 3); c.fillStyle = '#efd9a8'; c.fillRect(8, -21, 9, 42);
      R(c, -18, 7, 14, 9, 1.5, '#fff', 1.5); line(c, -16, 10, -7, 10, 1.2); line(c, -16, 13, -9, 13, 1.2);
      R(c, -16, 22, 9, 7, 3, '#8a5a2a', 2); R(c, 6, 22, 9, 7, 3, '#8a5a2a', 2);
      angryEyes(c, -6, -7, 0.9); line(c, -12, 3, -2, 1, 2);
    },
    parking(c, t) {
      poly(c, [[-15, -3], [-10, -18], [12, -18], [19, -3]], '#e24d4d', 3);
      poly(c, [[-12, -5], [-8, -15], [10, -15], [15, -5]], '#bfe6ff', 2);
      R(c, -27, -4, 54, 22, 8, '#e24d4d', 3); R(c, -27, 6, 54, 4, 0, '#c43d3d', 0);
      C(c, -26, 4, 4.5, '#ffe27a', 2); C(c, -15, 19, 8, '#2b2b33', 2.5); C(c, -15, 19, 3, '#bbb', 0); C(c, 16, 19, 8, '#2b2b33', 2.5); C(c, 16, 19, 3, '#bbb', 0);
      angryEyes(c, 0, -10, 0.55);
      line(c, 26, -30, 26, -4, 2.5); R(c, 18, -34, 16, 14, 3, '#3b82f6', 2);
      c.fillStyle = '#fff'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 26, -26);
    },
    leak(c, t) {
      c.beginPath(); c.moveTo(0, -30); c.bezierCurveTo(8, -14, 23, -4, 23, 10); c.arc(0, 10, 23, 0, PI, false); c.bezierCurveTo(-23, -4, -8, -14, 0, -30); c.closePath();
      fs(c, '#4fc3f7', 3); E(c, -10, 6, 4, 8, 'rgba(255,255,255,.55)', 0);
      angryEyes(c, 0, 5, 0.85); E(c, 0, 18, 5, 3, '#1b5e86', 0); E(c, 0, 34, 20, 4, 'rgba(79,195,247,.5)', 0);
    },
    call(c, t) {
      R(c, -24, -3, 48, 28, 9, '#d94b4b', 3); C(c, 0, 11, 9, '#f6f6f6', 2.5); for (let i = 0; i < 6; i++) C(c, Math.cos(i * 1.05) * 5, 11 + Math.sin(i * 1.05) * 5, 1.2, OUT, 0);
      R(c, -12, -9, 4, 8, 1, '#a63232', 1.5); R(c, 8, -9, 4, 8, 1, '#a63232', 1.5);
      const sh = Math.sin(t * 30) * 1.5;
      R(c, -29 + sh, -22, 58, 13, 6.5, '#c23a3a', 3);
      angryEyes(c, 0, -15, 0.55);
      c.strokeStyle = '#ffb4b4'; c.lineWidth = 2.5; c.lineCap = 'round';
      [[-1, 0], [1, 0]].forEach(s => { c.beginPath(); c.arc(s[0] * 34, -16, 9 + (t * 20 % 6), s[0] < 0 ? PI * 0.7 : -PI * 0.3, s[0] < 0 ? PI * 1.3 : PI * 0.3); c.stroke(); });
    },
  };
  ENEMY_ART.drip = ENEMY_ART.leak;

  /* =====================================================================
   *  민원 좀비 (사람 모양) — 왼쪽(관리사무소 방향)을 보고 걸어옵니다
   *  원점 = 몸 중심, 발바닥은 y+37. st: {moving, atk(0~1 공격 모션)}
   * ===================================================================== */
  function zarm(c, sx, sy, ang, len, wd, col, skin) {
    c.save(); c.translate(sx, sy); c.rotate(ang);
    R(c, -wd / 2, -2, wd, len, wd / 2, col, 2.5); C(c, 0, len + 2, 4.8, skin, 2.2);
    c.restore();
    return [sx - Math.sin(ang) * (len + 2), sy + Math.cos(ang) * (len + 2)];
  }
  function zface(c, t, hx, hy, o) {
    const e = o.eyes;
    if (e === 'rage') angryEyes(c, hx, hy, 0.78, -1.5);
    else if (e === 'x') { [-1, 1].forEach(sg => { const x = hx + sg * 6.5; line(c, x - 3, hy - 3, x + 3, hy + 3, 2.4); line(c, x + 3, hy - 3, x - 3, hy + 3, 2.4); }); }
    else if (e === 'spiral') { [-1, 1].forEach(sg => { const x = hx + sg * 6.5; C(c, x, hy, 4.6, '#fff', 1.8); c.strokeStyle = OUT; c.lineWidth = 1.3; c.beginPath(); for (let a = 0; a < 9; a += .5) c.lineTo(x + Math.cos(a + t * 6) * a * .45, hy + Math.sin(a + t * 6) * a * .45); c.stroke(); }); }
    else { // 피곤한 눈 (다크서클 + 반쯤 감김)
      [-1, 1].forEach(sg => { const x = hx + sg * 6.5; E(c, x, hy + 4.5, 5.2, 2.4, 'rgba(90,60,120,.45)', 0); E(c, x, hy, 4.4, 4.6, '#f4f4e4', 1.8); C(c, x - 1.4, hy + 0.6, 1.9, OUT, 0); R(c, x - 5, hy - 5.6, 10, 5, 2, o.skin, 0); line(c, x - 5, hy - 0.8, x + 5, hy - 1.8, 2); });
    }
    const mo = o.shout ? 6.5 : 4 + Math.sin(t * 5) * 1.3;
    E(c, hx - 1, hy + 10, o.shout ? 6.5 : 5.2, mo, '#3a1018', 2); R(c, hx - 5, hy + 6.5, 8, 3, 1, '#fff', 0); E(c, hx - 1, hy + 12.5, 3, 1.8, '#d9576b', 0);
  }
  function zombie(c, t, st, o) {
    st = st || {};
    o = Object.assign({ skin: '#b9d3a2', shirt: '#6a7a9c', pants: '#3d4560', shoe: '#2f2a3a', w: 1, eyes: 'tired', sway: 0, speed: 7, lean: 0 }, o);
    const w = o.w, mv = st.moving !== false, ph = t * o.speed, atk = st.atk || 0;
    const bob = mv ? Math.abs(Math.sin(ph)) * 2.8 : Math.sin(t * 2.2) * 1.2;
    const lg = mv ? Math.sin(ph) * 6 : 0;
    c.save(); c.translate(0, -bob); c.rotate(-0.07 - o.lean - atk * 0.16 + (o.sway ? Math.sin(t * 2.4) * o.sway : 0));
    if (o.back) o.back(c, t, st);
    // 다리
    R(c, -10 * w - lg * .6, 22, 9 * w, 14 - Math.max(0, lg * .4), 3, o.pants, 2.5); R(c, 2 * w + lg * .6, 22, 9 * w, 14 + Math.min(0, lg * .4), 3, o.pants, 2.5);
    R(c, -14 * w - lg, 32 - Math.max(0, lg * .5), 13 * w, 6, 3, o.shoe, 2); R(c, 1 * w + lg, 32 + Math.min(0, lg * .5), 13 * w, 6, 3, o.shoe, 2);
    // 뒤쪽 팔(몸 뒤)
    zarm(c, 9 * w, 5, 1.25 + Math.sin(ph + 3) * 0.13 + atk * 0.2, 17, 8, o.shirt, o.skin);
    // 몸통 + 찢어진 옷자락
    R(c, -14 * w, -4, 28 * w, 29, 9, o.shirt, 3);
    poly(c, [[-14 * w + 2, 23], [-9 * w, 29], [-5 * w, 24], [0, 30], [5 * w, 24], [10 * w, 29], [14 * w - 2, 23]], o.shirt, 0);
    E(c, 3 * w, 14, 5 * w, 8, 'rgba(0,0,0,.10)', 0);
    if (o.body) o.body(c, t, st);
    // 앞쪽 팔: 앞으로 뻗은 좀비 자세, 공격 때는 크게 휘두름
    const aa = 1.5 + Math.sin(ph) * 0.13 - Math.sin(atk * PI) * 0.9;
    const hand = zarm(c, -9 * w, 4, aa, 19, 8.5, o.shirt, o.skin);
    if (o.hold) o.hold(c, t, hand[0], hand[1], st);
    // 머리 (살짝 기울어져 흔들림)
    const hx = -4, hy = -22 + (mv ? Math.sin(ph * 2) * 0.9 : 0);
    c.save(); c.translate(hx, hy + 6); c.rotate(-0.1 + Math.sin(t * 1.7) * 0.07 + atk * 0.1); c.translate(-hx, -(hy + 6));
    if (o.hairBack) o.hairBack(c, hx, hy, t);
    C(c, hx - 15, hy + 3, 3.4, o.skin, 2); C(c, hx + 15, hy + 3, 3.4, o.skin, 2);
    C(c, hx, hy, 16, o.skin, 3);
    E(c, hx + 8, hy - 6, 4, 5, 'rgba(60,90,70,.22)', 0); E(c, hx - 9, hy + 5, 3, 2.5, 'rgba(255,120,120,.3)', 0);   // 얼룩/볼
    if (o.scar) { line(c, hx + 4, hy - 13, hx + 9, hy - 5, 1.8); [0, 1, 2].forEach(i => line(c, hx + 3 + i * 2.6, hy - 11 + i * 3.4, hx + 7 + i * 2.6, hy - 8 + i * 3.4, 1.3)); }
    zface(c, t, hx, hy, Object.assign({}, o, { shout: o.shout || atk > 0.2 }));
    if (o.top) o.top(c, hx, hy, t);
    c.restore();
    c.restore();
  }
  const drop = (c, x, y, r, col) => { c.beginPath(); c.moveTo(x, y - r * 1.6); c.quadraticCurveTo(x + r * 1.1, y, x, y + r * .7); c.quadraticCurveTo(x - r * 1.1, y, x, y - r * 1.6); fs(c, col, 1.6); };

  ENEMY_ART.noise = (c, t, st) => zombie(c, t, st, {
    skin: '#a9c9b4', shirt: '#9cc4ff', pants: '#7aa3e6', eyes: 'tired', speed: 6.5,
    back(c, t) { for (let i = 0; i < 3; i++) { const r = 24 + i * 8 + ((t * 36) % 14); c.globalAlpha = Math.max(0, 1 - (r - 24) / 36); c.strokeStyle = '#d6c4ff'; c.lineWidth = 3; c.beginPath(); c.arc(-10, 2, r, PI * 0.86, PI * 1.14); c.stroke(); } c.globalAlpha = 1; },
    body(c) { [4, 11, 18].forEach(y => line(c, -13, y, 13, y, 1.6, 'rgba(255,255,255,.6)')); },
    hairBack(c, x, y) { R(c, x - 17, y - 12, 34, 22, 11, '#5a4636', 3); },
    top(c, x, y) { dome(c, x, y - 3, 16, '#5a4636', 3); poly(c, [[x - 16, y - 8], [x + 12, y - 14], [x + 24, y + 6], [x + 12, y - 5]], '#e8575d', 2.5); C(c, x + 24, y + 7, 4.5, '#fff', 2); R(c, x - 17, y - 9, 30, 5, 2.5, '#fff', 2); },
    hold(c, t, x, y) { R(c, x - 17, y - 12, 26, 24, 8, '#fff', 2.5); line(c, x - 12, y - 4, x + 4, y - 4, 1.4, '#c9d3e6'); },
  });
  ENEMY_ART.parcel = (c, t, st) => zombie(c, t, st, {
    skin: '#c9d6a8', shirt: '#3b3f55', pants: '#2b2f40', eyes: 'tired', speed: 8,
    top(c, x, y) { dome(c, x, y - 3, 16.5, '#3d78c9', 3); R(c, x - 25, y - 5, 28, 6, 3, '#2f5f9e', 2.5); R(c, x - 5, y - 12, 9, 6, 2, '#fff', 1.5); },
    hold(c, t, x, y) { R(c, x - 20, y - 14, 30, 28, 4, '#d39a52', 3); c.fillStyle = '#efd9a8'; c.fillRect(x - 8, y - 13, 7, 26); R(c, x - 17, y + 1, 11, 8, 1.5, '#fff', 1.4); },
  });
  ENEMY_ART.parking = (c, t, st) => zombie(c, t, st, {
    skin: '#e3a38b', shirt: '#ececec', pants: '#4a4f66', w: 1.22, eyes: 'rage', speed: 5, shout: true,
    body(c) { R(c, -17, -3, 34, 27, 8, '#f08a2b', 2.5); [6, 15].forEach(y => { c.fillStyle = '#f5f5dc'; c.fillRect(-16, y, 32, 3.5); }); },
    top(c, x, y) { E(c, x + 1, y - 14, 10, 3.5, '#6a5a4a', 0); C(c, x + 14, y + 4, 4, '#e8858f', 0); },
    hold(c, t, x, y) { line(c, x - 4, y - 30, x - 4, y + 6, 3.2); R(c, x - 14, y - 36, 20, 17, 3, '#3b82f6', 2.2); c.fillStyle = '#fff'; c.font = 'bold 13px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', x - 4, y - 27); },
  });
  ENEMY_ART.leak = (c, t, st) => zombie(c, t, st, {
    skin: '#8fd0e0', shirt: '#4f93c9', pants: '#2f5f8a', eyes: 'x', speed: 5,
    back(c, t) { E(c, 0, 37, 24, 5, 'rgba(79,195,247,.55)', 0); for (let i = 0; i < 3; i++) { const k = (t * 1.3 + i * .33) % 1; c.globalAlpha = 1 - k; drop(c, -14 + i * 14, -8 + k * 44, 3.2, '#8fe0ff'); } c.globalAlpha = 1; },
    hairBack(c, x, y) { R(c, x - 17, y - 12, 34, 30, 12, '#2c4a66', 3); },
    top(c, x, y) { dome(c, x, y - 2, 16, '#2c4a66', 3); drop(c, x + 16, y + 12 + Math.sin(t * 4) * 2, 3, '#8fe0ff'); },
    body(c) { drop(c, -6, 18, 3, '#8fe0ff'); drop(c, 7, 8, 2.4, '#8fe0ff'); },
  });
  ENEMY_ART.drip = ENEMY_ART.leak;
  ENEMY_ART.call = (c, t, st) => zombie(c, t, st, {
    skin: '#d3d9a8', shirt: '#e56f8f', pants: '#5a4a6a', eyes: 'rage', speed: 5.5, shout: true,
    body(c) { [[-6, 4], [6, 9], [-3, 16], [8, 19]].forEach(p => C(c, p[0], p[1], 2.2, '#fff3b0', 0)); R(c, -9, 12, 18, 12, 3, '#f1e3a0', 1.8); },
    hairBack(c, x, y) { R(c, x - 20, y - 13, 40, 34, 16, '#7a4a3a', 3); },
    top(c, x, y) { dome(c, x, y - 2, 17, '#7a4a3a', 3); [[-13, -9], [-4, -14], [6, -13], [14, -7]].forEach(p => { R(c, x + p[0] - 4, y + p[1] - 3, 9, 6, 3, '#ff9fc4', 1.8); }); },
    hold(c, t, x, y) {
      poly(c, [[x - 4, y - 4], [x - 26, y - 14], [x - 26, y + 12], [x - 4, y + 4]], '#f0d44a', 2.6); R(c, x - 6, y - 5, 9, 10, 2, '#d94b4b', 2);
      c.strokeStyle = '#ffb4b4'; c.lineWidth = 2.5; c.lineCap = 'round'; for (let i = 0; i < 2; i++) { c.globalAlpha = 1 - ((t * 3 + i * .5) % 1); c.beginPath(); c.arc(x - 28 - i * 7, y, 8 + i * 6, PI * .7, PI * 1.3); c.stroke(); } c.globalAlpha = 1;
    },
  });
  // 새 민원: 진상 취객 / 배달 라이더 / 베란다 흡연러
  ENEMY_ART.drunk = (c, t, st) => zombie(c, t, st, {
    skin: '#e8a898', shirt: '#2f3350', pants: '#3b4260', w: 1.08, eyes: 'spiral', sway: 0.13, speed: 4.2,
    body(c) { poly(c, [[-7, -3], [0, 6], [7, -3]], '#fff', 1.8); poly(c, [[-1, 4], [-4, 8], [-1, 22], [3, 9]], '#d94a4a', 1.8); },
    hairBack(c, x, y) { R(c, x - 17, y - 12, 34, 20, 10, '#9a9aa8', 3); },
    top(c, x, y, t) { dome(c, x, y - 3, 16, '#9a9aa8', 3); C(c, x - 9, y + 4, 4, '#ff7a7a', 0); E(c, x + 1, y + 5, 4.5, 3.5, '#f07060', 1.6); c.fillStyle = '#fff'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'; c.fillText('딸꾹', x + 14, y - 22 - ((t * 10) % 8)); },
    hold(c, t, x, y) { c.save(); c.translate(x - 4, y); c.rotate(-0.5 + Math.sin(t * 3) * .2); R(c, -4, -18, 8, 24, 3, '#3f9e4a', 2.2); R(c, -2, -26, 4, 9, 1.5, '#3f9e4a', 2); R(c, -3.5, -6, 7, 9, 1, '#f1e8c8', 1); c.restore(); },
  });
  ENEMY_ART.rider = (c, t, st) => zombie(c, t, st, {
    skin: '#c4d8a0', shirt: '#18b6a0', pants: '#2c3a50', w: 0.92, eyes: 'rage', speed: 13, lean: 0.14,
    back(c, t) { R(c, 6, -10, 24, 28, 4, '#18b6a0', 3); R(c, 9, -6, 18, 9, 2, '#0e8f7c', 1.5); line(c, 12, 14, 24, 14, 2, '#0e8f7c'); for (let i = 0; i < 3; i++) line(c, 34 + i * 6, -2 + i * 9, 48 + i * 8, -2 + i * 9, 2, 'rgba(255,255,255,.55)'); },
    top(c, x, y) { dome(c, x, y - 2, 17.5, '#ffd23f', 3); R(c, x - 20, y - 4, 22, 9, 4, '#2b2540', 2); R(c, x - 17, y - 2, 16, 4, 2, 'rgba(160,230,255,.7)', 0); },
  });
  ENEMY_ART.smoker = (c, t, st) => zombie(c, t, st, {
    skin: '#c8d0a8', shirt: '#f2f2f2', pants: '#7a8a9c', eyes: 'tired', speed: 5.2,
    body(c) { R(c, -14, 8, 28, 4, 0, '#8aa6d8', 0); R(c, 6, -6, 9, 22, 4, '#f4c28a', 2); },
    hairBack(c, x, y) { R(c, x - 17, y - 12, 34, 22, 11, '#6a6a72', 3); },
    top(c, x, y, t) {
      dome(c, x, y - 3, 16, '#6a6a72', 3); R(c, x - 20, y + 8, 12, 3, 1.5, '#fff', 1.4); C(c, x - 21, y + 9.5, 1.8, '#ff7a30', 0);
      for (let i = 0; i < 3; i++) { const k = (t * .9 + i * .33) % 1; c.globalAlpha = (1 - k) * .75; C(c, x - 24 - k * 14, y + 8 - k * 30 + Math.sin(k * 8 + i) * 3, 4 + k * 6, '#e6e6ee', 0); } c.globalAlpha = 1;
    },
    hold(c, t, x, y) { R(c, x - 5, y - 5, 10, 10, 2, '#d0d0d8', 1.8); C(c, x, y, 2, '#ff7a30', 0); },
  });

  function bossBase(c, bodyCol, headCol) {
    R(c, -22, 4, 44, 32, 10, bodyCol, 3); R(c, -8, 34, 8, 8, 3, '#3a3248', 2); R(c, 2, 34, 8, 8, 3, '#3a3248', 2);
    C(c, 0, -14, 22, headCol, 3);
  }
  ENEMY_ART.boss1 = function (c, t) {
    E(c, 0, 42, 26, 6, 'rgba(0,0,0,.25)', 0);
    bossBase(c, '#555a73', '#ef8a73');
    poly(c, [[0, 2], [-4, 8], [0, 26], [4, 8]], '#e5484d', 2);
    C(c, -21, -23, 6, '#c9c9d6', 2.5); C(c, 21, -23, 6, '#c9c9d6', 2.5);
    [-1, 1].forEach(s => { E(c, s * 8, -16, 5.5, 6, '#fff', 2); C(c, s * 8 - 1.5, -15, 2.4, OUT, 0); line(c, s * 15, -27, s * 3, -20, 3.4); });
    E(c, 0, -2, 10, 8, '#4a1520', 2.5); R(c, -7, -6, 14, 4, 1, '#fff', 0);
    C(c, -29, 8 + Math.sin(t * 10) * 2, 8, '#ef8a73', 2.5);                      // 치켜든 주먹
    for (let i = 0; i < 3; i++) { const k = (t * 22 + i * 9) % 26; c.globalAlpha = 1 - k / 26; C(c, (i - 1) * 16 + (i === 1 ? 0 : 0), -34 - k, 5, '#fff', 0); }
    c.globalAlpha = 1;
  };
  ENEMY_ART.boss2 = function (c, t) {
    E(c, 0, 42, 26, 6, 'rgba(0,0,0,.25)', 0);
    bossBase(c, '#7d5fe0', '#f2c398');
    R(c, -10, 8, 20, 14, 4, '#6a4cc9', 2);
    dome(c, 0, -17, 22, '#2b2b38', 3); E(c, 0, -26, 20, 6, '#2b2b38', 0);
    c.strokeStyle = '#34343f'; c.lineWidth = 4; c.beginPath(); c.arc(0, -14, 24, PI * 1.02, PI * 1.98); c.stroke();
    C(c, -23, -12, 6, '#ff6fa8', 2.5); C(c, 23, -12, 6, '#ff6fa8', 2.5);
    angryEyes(c, 0, -12, 1.1); E(c, 0, 0, 8, 6, '#4a1520', 2.5);
    c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(36, -20, 13, 0, PI * 2); c.stroke(); c.strokeStyle = OUT; c.lineWidth = 1.5; c.beginPath(); c.arc(36, -20, 16, 0, PI * 2); c.stroke();
    line(c, 36, -7, 28, 8, 3); R(c, 24, -2, 10, 17, 2, '#222', 2);
    const on = Math.floor(t * 2) % 2 === 0;
    R(c, -38, -44, 36, 14, 5, on ? '#ff3b4e' : '#b02a38', 2); c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('LIVE', -20, -37);
  };

  // 보스: 입주자대표회의 — 의장 + 양옆 위원들
  ENEMY_ART.boss3 = function (c, t, st) {
    st = st || {};
    const bob = Math.sin(t * 2.4) * 1.5, ph = t * 3;
    E(c, 0, 40, 42, 6, 'rgba(0,0,0,.25)', 0);
    [-1, 1].forEach(s => { // 양옆 위원
      c.save(); c.translate(s * 34, 8 + Math.sin(t * 2 + s) * 1.5); c.scale(.62, .62);
      R(c, -15, 8, 30, 30, 8, '#444a63', 3); C(c, 0, -8, 15, '#cfc7a2', 3); dome(c, 0, -10, 15, '#bdbdc8', 3);
      [-1, 1].forEach(q => { E(c, q * 6, -6, 4, 4.4, '#fff', 1.6); C(c, q * 6 - 1, -5, 1.8, OUT, 0); }); c.strokeStyle = OUT; c.lineWidth = 1.8; [-6, 6].forEach(x => { c.beginPath(); c.arc(x, -6, 5.6, 0, PI * 2); c.stroke(); }); E(c, 0, 4, 5, 3.2, '#3a1018', 1.6);
      c.restore();
    });
    c.save(); c.translate(0, bob);
    R(c, -34, 26, 68, 16, 3, '#8b6f47', 3); R(c, -28, 28, 56, 3, 0, '#a98a5c', 0);                // 단상
    R(c, -22, -6, 44, 36, 10, '#2f3350', 3); poly(c, [[-7, -6], [0, 8], [7, -6]], '#fff', 2); poly(c, [[0, 4], [-4, 9], [0, 28], [4, 9]], '#c9a227', 2);
    C(c, -13, 6, 4, '#ffd23f', 1.8);                                                                // 배지
    C(c, 0, -26, 20, '#d6c9a0', 3); E(c, 0, -37, 12, 4, '#f2f2f2', 0); [-1, 1].forEach(s => E(c, s * 18, -26, 4, 8, '#f2f2f2', 0));
    [-1, 1].forEach(s => { E(c, s * 8, -24, 5, 5.5, '#fff', 2); C(c, s * 8 - 1.5, -23, 2.3, OUT, 0); line(c, s * 14, -33, s * 3, -28, 3.2); });
    E(c, 0, -10, 8, 5 + Math.sin(t * 5) * 1.2, '#3a1018', 2.5); R(c, -5, -14, 10, 3, 1, '#fff', 0);
    c.strokeStyle = OUT; c.lineWidth = 2; [-8, 8].forEach(x => { c.beginPath(); c.arc(x, -24, 7.5, 0, PI * 2); c.stroke(); });
    c.restore();
    c.save(); c.translate(28, -6 + bob); c.rotate(-0.9 + Math.sin(ph * 2) * 0.35 - (st.atk || 0) * 1.2);                 // 의사봉
    R(c, -2.5, -4, 5, 32, 2, '#6b4a2b', 2); R(c, -10, -12, 20, 11, 4, '#8b5e34', 2.6); c.restore();
  };


  /* ---------- 강아지 / 목줄 안 한 개 아줌마 (3일차 보스) ---------- */
  // 왼쪽을 보는 강아지. mad: 사납게 달려듦 / tamed: 목줄 찬 얌전한 상태
  function dogArt(c, t, x, y, k, o) {
    o = o || {}; const run = o.run !== false && !o.tamed, ph = t * (run ? 16 : 3), fur = o.fur || '#c8935a', dk = '#8a5a30';
    c.save(); c.translate(x, y - (run ? Math.abs(Math.sin(ph)) * 3 * k : 0)); c.scale(k, k);
    const lg = run ? Math.sin(ph) * 5 : 0;
    // 꼬리
    c.save(); c.translate(15, -4); c.rotate(-0.5 + Math.sin(t * (o.tamed ? 9 : 5)) * 0.45); R(c, -1.5, -11, 4, 13, 2, fur, 2); c.restore();
    // 다리
    R(c, -9 - lg, 6, 5, 9 + Math.max(0, lg * .3), 2, dk, 2); R(c, 8 + lg, 6, 5, 9 - Math.min(0, lg * .3), 2, dk, 2);
    E(c, 3, 2, 17, 9, fur, 2.6);
    R(c, -12 + lg * .5, 6, 5, 9, 2, fur, 2); R(c, 6 - lg * .5, 6, 5, 9, 2, fur, 2);
    // 머리
    const hb = o.tamed ? 2 : 0;
    C(c, -17, -6 + hb, 9, fur, 2.6); E(c, -26, -3 + hb, 6, 4.5, '#e6c79a', 2); C(c, -30, -4 + hb, 1.8, '#2b2540', 0);
    poly(c, [[-15, -13 + hb], [-10, -22 + hb], [-8, -11 + hb]], dk, 2);
    C(c, -19, -8 + hb, 1.8, '#2b2540', 0); if (!o.tamed) line(c, -23, -12 + hb, -16, -10 + hb, 1.6);
    if (o.tamed) { E(c, -26, 2, 3, 3.5, '#ff8fa3', 1.2); } else { poly(c, [[-30, 0], [-24, 0], [-27, 6]], '#fff', 1); E(c, -26, 0.5, 5, 2, '#a02838', 1); }
    // 목줄/목걸이
    if (o.tamed || o.collar) R(c, -16, -1 + hb, 9, 4, 2, '#e8433b', 1.6);
    c.restore();
  }
  ENEMY_ART.dog = (c, t, st) => dogArt(c, t, 0, 26, 1.45, { run: st && st.moving !== false });
  ENEMY_ART.bossdog = (c, t, st) => {
    const tamed = !!(st && st.tamed);
    zombie(c, t, tamed ? { moving: false } : st, {
      skin: '#eab59c', shirt: '#f27fb0', pants: '#5d5a78', w: 1.18, eyes: tamed ? 'tired' : 'rage', shout: !tamed, speed: 5, lean: tamed ? 0.16 : 0,
      body(c) { [[-8, 4], [5, 8], [-2, 16], [9, 18]].forEach(p => { C(c, p[0], p[1], 2.6, '#fff', 0); C(c, p[0], p[1], 1.2, '#ffd23f', 0); }); },
      hairBack(c, x, y) { R(c, x - 21, y - 14, 42, 34, 17, '#4a3a3a', 3); },
      top(c, x, y) {
        dome(c, x, y - 3, 17.5, '#4a3a3a', 3); [[-14, -9], [-5, -15], [6, -15], [14, -8]].forEach(p => C(c, x + p[0], y + p[1], 5, '#4a3a3a', 2));
        R(c, x - 20, y - 8, 30, 6, 3, '#fff', 2.4); R(c, x - 30, y - 6, 16, 4, 2, '#ff7aa8', 2);   // 챙 넓은 바이저
        if (tamed) { drop(c, x + 14, y + 6 + Math.sin(t * 5) * 2, 3, '#8fe0ff'); drop(c, x + 20, y + 14, 2.4, '#8fe0ff'); }
      },
      hold(c, t, x, y) {   // 끊어진 목줄 손잡이 (순화 후엔 팽팽한 목줄)
        R(c, x - 6, y - 5, 12, 10, 4, '#e8433b', 2.2);
        if (tamed) { c.strokeStyle = '#e8433b'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 4, y); c.quadraticCurveTo(x - 24, y + 22, x - 46, y + 17); c.stroke(); }
        else { c.strokeStyle = '#e8433b'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 4, y); c.quadraticCurveTo(x - 12, y + 12 + Math.sin(t * 6) * 3, x - 18, y + 6 + Math.sin(t * 8) * 4); c.stroke(); }
      },
    });
    // 아줌마 앞에 선 강아지 (왼쪽)
    dogArt(c, t, tamed ? -62 : -66 - Math.sin(t * 9) * 3, 24, 1.05, tamed ? { tamed: true } : { run: !(st && st.moving === false) });
  };

  // 쿵쿵따 뛰어노는 아이들 (100세대 최종 보스): 세 아이가 번갈아 쿵쿵 뜁니다. 갱생하면 얌전히 손잡고 걸어요
  ENEMY_ART.boss_kids = (c, t, st) => {
    const tamed = !!(st && st.tamed), mv = !(st && st.moving === false) && !tamed;
    const kids = [[-26, '#ff7a7a', '#5a3b2a', 0], [2, '#ffd23f', '#2b2540', 2.1], [30, '#6fd3ff', '#8a5a30', 4.2]];
    kids.forEach(([x, shirt, hair, ph], i) => {
      const jump = tamed ? 0 : Math.abs(Math.sin(t * (mv ? 7 : 4) + ph)) * 16, y = 26 - jump, sq = tamed ? 0 : 1 - jump / 90;
      E(c, x, 30, 11 - jump * 0.25, 3.4, 'rgba(0,0,0,.22)', 0);
      R(c, x - 6, y - 4, 4.5, 14 * sq + 4, 2, '#4d4a7a', 2); R(c, x + 2, y - 4, 4.5, 14 * sq + 4, 2, '#4d4a7a', 2);   // 다리
      R(c, x - 9, y - 22, 18, 20, 6, shirt, 2.4);                                                                    // 몸
      const a = tamed ? 0.2 : Math.sin(t * 7 + ph) * 0.9;                                                            // 팔: 쿵쿵 위아래
      R(c, x - 14, y - 22 - a * 6, 5, 12, 2.5, '#f6c9a8', 2); R(c, x + 9, y - 22 + a * 6, 5, 12, 2.5, '#f6c9a8', 2);
      C(c, x, y - 32, 10, '#f6c9a8', 2.4); dome(c, x, y - 34, 10.5, hair, 2.4);
      if (tamed) { C(c, x - 3.4, y - 32, 1.2, '#2b2540', 0); C(c, x + 3.4, y - 32, 1.2, '#2b2540', 0); line(c, x - 3, y - 27, x + 3, y - 27, 1.3); }
      else { C(c, x - 3.4, y - 32, 1.5, '#2b2540', 0); C(c, x + 3.4, y - 32, 1.5, '#2b2540', 0); E(c, x, y - 26.5, 3.4, 2.4 + jump * 0.05, '#a02838', 1.4); }
      if (!tamed && jump > 9 && i === 1) { c.globalAlpha = 0.8; ['쿵', '쿵', '따'].forEach((w, k) => { c.fillStyle = '#ffb36b'; c.font = 'bold 11px sans-serif'; c.fillText(w, x - 22 + k * 15, y - 50 - k * 4); }); c.globalAlpha = 1; }
    });
  };

  function enemy(c, type, x, y, size, t, st) {
    st = st || {};
    const key = sprKey(type, st.tamed);   // 'raid' 는 raid.png 사용, 개 아줌마·아이들은 boss_dog*/boss_kids*(.png)가 있으면 그걸 사용
    const art = type === 'raid' ? 'boss3' : type;      // 스프라이트가 없을 때 쓸 절차적 그림
    const f = ENEMY_ART[art]; if (!f) return;
    const boss = type === 'boss1' || type === 'boss2' || type === 'boss3' || type === 'raid' || type === 'bossdog' || type === 'boss_kids';
    const sc = size / 50;
    const moving = st.moving !== false;
    const ph = t * 7 + (st.seed || 0);
    // 걷기 모션: 상하 통통 바운스 + 미세 기울기 (살아 움직이는 느낌)
    const bounce = moving ? Math.abs(Math.sin(ph)) * (boss ? 3.2 : 5) : 0;
    const sway = moving ? Math.sin(ph) * 0.035 : 0;
    const land = moving ? Math.max(0, 1 - Math.abs(Math.sin(ph)) * 2.4) * 0.07 : 0;   // 발이 땅에 닿을 때 살짝 찌그러짐
    const sqX = 1 + (st.squash || 0) * 0.16 + land, sqY = 1 - (st.squash || 0) * 0.12 - land;
    const img = spr('enemies', key);
    c.save();
    c.translate(x + (st.lunge || 0), y - bounce);
    c.rotate(sway);
    if (img) {
      // 도트 PNG 는 '종류별 목표 높이'로만 그립니다 — size/50 배율을 곱하지 않아 크기가 일정합니다
      const k = sprScale(img, enemyTargetH(type, st.tamed)) * (st.kscale || 1);
      const FOOT = 38;   // 발바닥은 직원과 같은 높이에 둡니다
      E(c, 0, FOOT, (boss ? 26 : 21) * Math.max(.8, k), 5.5, 'rgba(0,0,0,.25)', 0);
      c.save(); c.translate(0, FOOT); c.scale(k * sqX, k * sqY); c.translate(0, -FOOT);
      drawSpr(c, img, FOOT);
      if (st.flash) drawSprFlash(c, img, FOOT);
      c.restore();
    } else {
      c.scale(sc * sqX, sc * sqY);
      if (!boss || ((type === 'bossdog' || type === 'boss_kids') && !img)) E(c, 0, 38, st.tamed ? 20 : 26, 5, 'rgba(0,0,0,.25)', 0);
      f(c, t + (st.seed || 0), { moving: st.moving, atk: st.squash || 0, tamed: st.tamed });
      if (st.flash) { c.globalAlpha = 0.5; C(c, 0, 0, 34, '#fff', 0); }
    }
    c.restore();
  }

  /* =====================================================================
   *  배경 (한 번만 그려 두고 재사용)
   * ===================================================================== */
  function cloud(c, x, y, k) {
    c.fillStyle = 'rgba(255,255,255,.9)';
    [[0, 0, 22], [22, -6, 26], [48, 0, 20], [24, 6, 24]].forEach(p => { c.beginPath(); c.arc(x + p[0] * k, y + p[1] * k, p[2] * k, 0, PI * 2); c.fill(); });
  }
  function windowsGrid(c, x, y, w, h, col, lit) {
    for (let yy = y + 8; yy < y + h - 8; yy += 14) for (let xx = x + 7; xx < x + w - 8; xx += 13) {
      c.fillStyle = ((xx * 7 + yy * 3) % 11 < 3) ? lit : col; c.fillRect(xx, yy, 7, 8);
    }
  }
  // 단지(스테이지)별 배경 테마: 0 맑은 낮 소형 빌라 · 1 노을 구도심 · 2 바닷가 주상복합 · 3 겨울 리조트 · 4 야간 대단지
  const BG_THEMES = [
    { sky: ['#5fb0f5', '#9fd4fb', '#dcf2ff'], far: '#aecbe6', bld: ['#f7d9c4', '#f3e7b8', '#cfe6d4', '#f1d2d8', '#e4dcf3', '#f9e6c0'], win: ['#8cbcea', '#ffe9a0'], grass: ['#66b862', '#5aa955', '#5cab58', '#4f9d4d'], hedge: ['#2f7a43', '#3d9954'], tint: null },
    { sky: ['#5b4a98', '#f08a5d', '#ffd59a'], far: '#b97a86', bld: ['#d9b58f', '#c9a07a', '#e0c3a0', '#cfa58a', '#d8b08a', '#c79c78'], win: ['#d98a5c', '#ffd36b'], grass: ['#6fa352', '#628f48', '#68994c', '#58843f'], hedge: ['#3d6b34', '#4d7f3c'], tint: 'rgba(255,130,50,.16)' },
    { sky: ['#2f9bf2', '#85cdfb', '#d6f3ff'], far: '#8fc4e8', bld: ['#cfe6f5', '#dfeef8', '#bfdcee', '#e8f1f6', '#c6e0ee', '#d6e9f4'], win: ['#6fb4e8', '#fff3b0'], grass: ['#70c26a', '#62b45f', '#67ba62', '#57a655'], hedge: ['#2f8a56', '#3fa56a'], tint: null },
    { sky: ['#8ea6c0', '#c3d3e2', '#eaf1f7'], far: '#c4d2e0', bld: ['#c9a27a', '#d6b48c', '#bf9468', '#d9bd98', '#c4a07c', '#d0aa84'], win: ['#9cc0e0', '#ffe2a0'], grass: ['#f2f6fa', '#e6edf4', '#ebf1f7', '#dce6ef'], hedge: ['#e8eff6', '#f6f9fc'], tint: 'rgba(190,215,255,.10)' },
    { sky: ['#070d2c', '#1a2a5e', '#34457d'], far: '#222f58', bld: ['#3b4468', '#343c5e', '#434b70', '#2f3756', '#3d4770', '#383f63'], win: ['#2a3558', '#ffe08a'], grass: ['#2f6a45', '#285f3e', '#2c6542', '#245939'], hedge: ['#1e4a30', '#27583a'], tint: 'rgba(8,14,52,.42)' },
  ];
  function makeBackground(W, H, LANES, COLX, DOORX, S, theme) {
    S = S || 1;   // 화면 해상도 배율 (크게 보일 때 배경도 또렷하게)
    const th = theme || 0, T = BG_THEMES[th] || BG_THEMES[0];
    const cv = document.createElement('canvas'); cv.width = Math.round(W * S); cv.height = Math.round(H * S); const c = cv.getContext('2d'); c.scale(S, S);
    const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    // 하늘
    const sky = c.createLinearGradient(0, 0, 0, 132); sky.addColorStop(0, T.sky[0]); sky.addColorStop(.55, T.sky[1]); sky.addColorStop(1, T.sky[2]);
    c.fillStyle = sky; c.fillRect(0, 0, W, 140);
    if (th === 0) { C(c, 840, 36, 24, '#fff6b8', 0); c.globalAlpha = .35; C(c, 840, 36, 38, '#fff6b8', 0); c.globalAlpha = 1; cloud(c, 150, 38, 0.8); cloud(c, 470, 26, 1); cloud(c, 700, 54, 0.7); }
    if (th === 1) { c.globalAlpha = .4; C(c, 800, 104, 46, '#ffe9a0', 0); c.globalAlpha = 1; C(c, 800, 104, 28, '#fff2b8', 0); c.fillStyle = 'rgba(255,200,150,.55)'; [[120, 40, 1.0], [430, 62, .8], [640, 30, 1.2]].forEach(p => { for (let i = 0; i < 4; i++) c.fillRect(p[0] + i * 14 * p[2], p[1] + (i % 2) * 5, 46 * p[2], 7); }); }
    if (th === 2) { C(c, 120, 40, 22, '#fff6b8', 0); c.globalAlpha = .3; C(c, 120, 40, 36, '#fff6b8', 0); c.globalAlpha = 1; cloud(c, 330, 32, 1.1); cloud(c, 620, 46, .8); cloud(c, 820, 24, .9); }
    if (th === 3) { cloud(c, 200, 34, 1.1); cloud(c, 560, 48, 1.0); cloud(c, 800, 28, .8); }
    if (th === 4) {
      for (let i = 0; i < 70; i++) { c.globalAlpha = .35 + hash(i + 3) * .65; c.fillStyle = '#fff'; c.fillRect(hash(i) * W, hash(i + 90) * 100, i % 5 ? 1.5 : 2.5, i % 5 ? 1.5 : 2.5); }
      c.globalAlpha = 1; C(c, 840, 42, 20, '#fff6d0', 0); c.fillStyle = '#1a2a5e'; c.beginPath(); c.arc(850, 36, 17, 0, PI * 2); c.fill(); c.globalAlpha = .18; C(c, 840, 42, 40, '#cfe0ff', 0); c.globalAlpha = 1;
    }
    // 먼 풍경
    if (th === 2) {   // 바다
      const sea = c.createLinearGradient(0, 96, 0, 128); sea.addColorStop(0, '#5cbcf0'); sea.addColorStop(1, '#2f86c6'); c.fillStyle = sea; c.fillRect(0, 96, W, 34);
      c.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 40; i++) c.fillRect(hash(i + 7) * W, 100 + hash(i + 40) * 24, 10 + hash(i) * 14, 2);
      c.strokeStyle = '#fff'; c.lineWidth = 2; [[300, 50], [350, 38], [610, 60]].forEach(p => { c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(p[0] + 5, p[1] - 6, p[0] + 10, p[1]); c.quadraticCurveTo(p[0] + 15, p[1] - 6, p[0] + 20, p[1]); c.stroke(); });
    } else {
      c.fillStyle = T.far;
      if (th === 3) { c.beginPath(); c.moveTo(0, 130); [[120, 60], [240, 100], [380, 40], [520, 96], [660, 54], [800, 98], [960, 70]].forEach(p => c.lineTo(p[0], p[1])); c.lineTo(960, 130); c.fill(); c.fillStyle = '#fff'; [[120, 60], [380, 40], [660, 54]].forEach(p => { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] - 22, p[1] + 26); c.lineTo(p[0] + 22, p[1] + 26); c.fill(); }); }
      else for (let x = 70; x < W; x += 58) { const h = 28 + ((x * 13) % 40); c.fillRect(x, 120 - h, 46, h + 20); }
    }
    // 아파트 단지 (가까운 건물): 테마마다 높이·지붕 모양이 다릅니다
    const bx = [100, 262, 404, 566, 716, 850];
    bx.forEach((x, i) => {
      const col = T.bld[i % T.bld.length], tall = th === 2 ? 22 + (i * 17) % 30 : th === 0 ? 74 + (i * 11) % 22 : th === 4 ? 30 + (i * 19) % 34 : 40 + (i * 13) % 20;
      const w = th === 0 ? 100 : 118, top = tall;
      c.fillStyle = col; c.fillRect(x, top, w, 130 - top); c.strokeStyle = 'rgba(40,40,70,.4)'; c.lineWidth = 2; c.strokeRect(x, top, w, 130 - top);
      if (th === 2) {   // 주상복합: 유리 커튼월 + 발코니 줄
        for (let yy = top + 6; yy < 126; yy += 14) { c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + 2, yy, w - 4, 3); }
        windowsGrid(c, x, top + 4, w, 130 - top, T.win[0], T.win[1]); c.fillStyle = '#9fbfd6'; c.fillRect(x - 3, top - 5, w + 6, 6);
      } else if (th === 0) {   // 소형 빌라: 박공지붕
        windowsGrid(c, x, top + 4, w, 130 - top, T.win[0], T.win[1]);
        poly(c, [[x - 4, top], [x + w / 2, top - 22], [x + w + 4, top]], ['#c0574a', '#8a6fb0', '#4f8f8a', '#c98a3a', '#b0574a', '#6a7fb8'][i % 6], 2.5);
      } else if (th === 3) {   // 눈 덮인 리조트 롯지
        windowsGrid(c, x, top + 4, w, 130 - top, T.win[0], T.win[1]);
        poly(c, [[x - 6, top + 2], [x + w / 2, top - 22], [x + w + 6, top + 2]], '#8a6a4a', 2.5); poly(c, [[x - 6, top + 2], [x + w / 2, top - 22], [x + w + 6, top + 2], [x + w - 8, top + 8], [x + w / 2, top - 8], [x + 8, top + 8]], '#fff', 0);
      } else {
        windowsGrid(c, x, top + 4, w, 130 - top, T.win[0], T.win[1]);
        c.fillStyle = th === 4 ? '#2a3150' : '#c9b999'; c.fillRect(x - 3, top - 5, w + 6, 6);
      }
      if (th === 4) { c.fillStyle = 'rgba(255,224,138,.12)'; c.fillRect(x, top, w, 130 - top); }
    });
    // 울타리 / 화단 (겨울에는 눈 덮인 덤불)
    c.fillStyle = T.hedge[0]; for (let x = 0; x < W; x += 30) { c.beginPath(); c.arc(x + 15, 126, 17, PI, 0); c.fill(); }
    c.fillStyle = T.hedge[1]; for (let x = 8; x < W; x += 36) { c.beginPath(); c.arc(x + 15, 130, 13, PI, 0); c.fill(); }
    // 잔디(겨울엔 눈밭) 레인
    for (let r = 0; r < 3; r++) {
      const top = LANES[r] - 60;
      const g = c.createLinearGradient(0, top, 0, top + 120); g.addColorStop(0, T.grass[r % 2 ? 1 : 0]); g.addColorStop(1, T.grass[r % 2 ? 3 : 2]);
      c.fillStyle = g; c.fillRect(0, top, W, 120);
      for (let x = 0; x < W; x += 48) { c.fillStyle = th === 3 ? 'rgba(120,160,210,.07)' : 'rgba(255,255,255,.05)'; c.fillRect(x + (r % 2 ? 24 : 0), top, 24, 120); }
      for (let i = 0; i < 26; i++) {
        const x = (i * 97 + r * 41) % W, y = top + 8 + ((i * 53 + r * 17) % 104);
        if (x < DOORX + 10) continue;
        if (th === 3) { C(c, x, y, 2.4, i % 3 ? '#cfdcec' : '#ffffff', 0); }
        else if (i % 4 === 0) { C(c, x, y, 2.6, ['#fff', '#ffd1e6', '#ffe27a'][i % 3], 0); } else { line(c, x, y, x - 2, y - 4, 1.4, 'rgba(30,100,45,.5)'); line(c, x, y, x + 2, y - 4, 1.4, 'rgba(30,100,45,.5)'); }
      }
      c.fillStyle = th === 3 ? '#cfd9e4' : '#e9e1cf'; c.fillRect(0, top + 118, W, 4); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, top + 122, W, 2);
    }
    // 인도
    c.fillStyle = th === 3 ? '#b4bccb' : '#9ba0ad'; c.fillRect(0, 472, W, H - 472);
    c.fillStyle = th === 3 ? '#e8eef5' : '#b4b9c4'; c.fillRect(0, 472, W, 8);
    c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 2;
    for (let x = 0; x < W; x += 60) { c.beginPath(); c.moveTo(x, 480); c.lineTo(x, H); c.stroke(); }
    c.beginPath(); c.moveTo(0, 508); c.lineTo(W, 508); c.stroke();
    // 단정한 단층 관리사무소 현관 (작은 간판 + 유리 출입문 1개 + 화분)
    const oy = LANES[1];
    c.fillStyle = '#d8d0c0'; c.fillRect(14, oy + 56, 28, 472 - (oy + 56));   // 현관에서 인도로 이어지는 보도
    c.strokeStyle = 'rgba(0,0,0,.15)'; c.lineWidth = 1.5; for (let y = oy + 70; y < 472; y += 16) { c.beginPath(); c.moveTo(14, y); c.lineTo(42, y); c.stroke(); }
    poly(c, [[-3, oy - 30], [7, oy - 44], [49, oy - 44], [59, oy - 30]], '#b5503a', 3);
    R(c, 1, oy - 30, 54, 86, 2, '#efe3c4', 3);
    R(c, 6, oy - 25, 44, 14, 3, '#2f6b4a', 2);
    c.fillStyle = '#fff'; c.font = 'bold 8px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('관리사무소', 28, oy - 17);
    R(c, 17, oy - 4, 22, 60, 2, '#cfeaf6', 2.5); c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(20, oy - 1, 5, 54);
    line(c, 28, oy - 3, 28, oy + 56, 2, '#5b4a3a'); C(c, 25, oy + 28, 1.6, '#f2b705', 0); C(c, 31, oy + 28, 1.6, '#f2b705', 0);
    R(c, 12, oy + 56, 30, 4, 1, '#6b5a4a', 1.5);
    R(c, 3, oy + 38, 10, 16, 2, '#b5653a', 2); C(c, 8, oy + 32, 7, '#2f9a4f', 2); C(c, 4, oy + 36, 4.5, '#3fb25f', 0); C(c, 12, oy + 35, 4.5, '#3fb25f', 0);
    // 가로등
    [230, 560, 880].forEach(x => { line(c, x, 478, x, 410, 5, '#3a3f4f'); C(c, x, 404, 8, th === 4 ? '#fff0b0' : '#ffe9a0', 2.5); });
    // 나무 (겨울에는 눈 쌓인 전나무)
    [[925, 150], [940, 450]].forEach(p => {
      if (th === 3) { R(c, p[0] - 3, p[1] + 10, 6, 18, 1, '#6a4a2c', 2); poly(c, [[p[0], p[1] - 40], [p[0] - 24, p[1] + 14], [p[0] + 24, p[1] + 14]], '#2d6a4c', 2.5); poly(c, [[p[0], p[1] - 40], [p[0] - 13, p[1] - 12], [p[0] + 13, p[1] - 12]], '#fff', 0); return; }
      R(c, p[0] - 4, p[1] + 6, 8, 22, 2, '#7a4f2b', 2.5); C(c, p[0], p[1] - 6, 22, th === 1 ? '#c9742f' : '#2f9a4f', 3); C(c, p[0] - 10, p[1], 14, th === 1 ? '#e08a3a' : '#3fb25f', 0);
    });
    // 주차된 차량 (장식)
    [[690, 504, '#5b8def'], [860, 504, '#f0c24a']].forEach(p => {
      c.save(); c.translate(p[0], p[1]); c.scale(0.6, 0.6);
      poly(c, [[-15, -3], [-10, -18], [12, -18], [19, -3]], p[2], 3); poly(c, [[-12, -5], [-8, -15], [10, -15], [15, -5]], '#d8efff', 2);
      R(c, -27, -4, 54, 22, 8, p[2], 3); C(c, -15, 19, 8, '#2b2b33', 2.5); C(c, 16, 19, 8, '#2b2b33', 2.5); C(c, -26, 4, 4, '#ffe27a', 2); c.restore();
    });
    if (th === 3) {   // 쌓인 눈: 인도 위
      c.fillStyle = 'rgba(255,255,255,.85)'; for (let x = 0; x < W; x += 36) { c.beginPath(); c.ellipse(x + 18, 474, 22, 5, 0, 0, PI * 2); c.fill(); }
    }
    // 시간대 색감 (노을·겨울·밤)
    if (T.tint) { c.fillStyle = T.tint; c.fillRect(0, 0, W, H); }
    if (th === 4) {   // 가로등 불빛 + 관리사무소 창·간판 불빛
      c.globalCompositeOperation = 'lighter';
      [230, 560, 880].forEach(x => {
        const g = c.createRadialGradient(x, 404, 4, x, 410, 150); g.addColorStop(0, 'rgba(255,225,140,.55)'); g.addColorStop(1, 'rgba(255,225,140,0)'); c.fillStyle = g; c.fillRect(x - 150, 300, 300, 240);
      });
      const og = c.createRadialGradient(28, oy + 20, 4, 28, oy + 20, 80); og.addColorStop(0, 'rgba(255,230,160,.45)'); og.addColorStop(1, 'rgba(255,230,160,0)'); c.fillStyle = og; c.fillRect(-60, oy - 70, 160, 170);
      c.globalCompositeOperation = 'source-over';
      [230, 560, 880].forEach(x => C(c, x, 404, 7, '#fff7c8', 1.5));
      c.fillStyle = '#ffe9a8'; c.fillRect(18, oy - 3, 20, 58);
    }
    return cv;
  }

  // 크기 통일: 직원(약 91 단위 높이)과 일반 민원인을 1:1로, 꼬마는 살짝 작게, 보스는 더 크게
  const H50 = { dog: 60, boss_kids: 95, bossdog: 100, noise: 85, parcel: 86, parking: 83, leak: 84, drip: 84, call: 85, drunk: 98, rider: 85, smoker: 85, boss1: 100, boss2: 92, boss3: 92, raid: 92 };
  const PERSON_H = 91, REL = { dog: 0.55, boss_kids: 1.35, bossdog: 1.4, tamed: 1.15, drip: 0.85, boss1: 1.4, boss2: 1.4, boss3: 1.5, raid: 1.55 };   // dog: 직원 키의 약 절반(40~45px)
  function enemySize(type, rel) { return 50 * PERSON_H * (rel || REL[type] || 1) / (H50[type] || 85); }   // enemy(size) 인자값
  root.ART = {
    person, enemy, enemySize, enemyH, enemyTargetH, makeBackground, PEOPLE, ENEMY_ART, rr, R, C, E,
    loadSprites, portraitCanvas,
    spritesReady: () => SPR_STATE.done,
  };
})(window);
