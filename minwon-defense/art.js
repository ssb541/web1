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
    const o = PEOPLE[key], s = o.scale || 1;
    const idle = st.dead ? 0 : Math.sin(t * 3 + (st.seed || 0)) * 1.6;
    const walk = st.walk ? Math.sin(t * 12) : 0, hop = st.walk ? -Math.abs(walk) * 4 : 0;
    c.save();
    c.translate(x + (st.lunge || 0), y + idle * 0.5 + hop); c.scale(st.flip ? -s : s, s);
    if (st.dead) { const f = Math.min(1, (st.deadT || 0) / 0.35); c.translate(0, 4 + f * 16); c.rotate(f * 1.45); c.globalAlpha = 0.55; }
    else if (st.lean) c.rotate(st.lean * 0.12);
    const cx = 0, cy = 0, hy = -21 + idle * 0.4;
    E(c, 0, 38, 21, 6, 'rgba(0,0,0,.28)', 0);
    // 다리 + 신발
    const lg = walk * 4;
    R(c, -11 - lg * 0.6, 22, 9, 15 - Math.max(0, lg), 3, o.pants, 2.5); R(c, 2 + lg * 0.6, 22, 9, 15 + Math.min(0, lg), 3, o.pants, 2.5);
    R(c, -13 - lg, 33 - Math.max(0, lg), 12, 6, 3, '#3a3248', 2); R(c, 1 + lg, 33 + Math.min(0, lg), 12, 6, 3, '#3a3248', 2);
    if (o.hairBack) o.hairBack(c, 0, hy);
    // 몸
    R(c, -16, -3, 32, 28, 10, o.shirt, 3);
    R(c, -15, 13, 30, 11, 8, 'rgba(0,0,0,.11)', 0); line(c, -11, 1, -11, 9, 2.2, 'rgba(255,255,255,.3)');
    // 팔 (뒤)
    c.save(); c.translate(-19, 4); c.rotate((st.cheer || 0) * 2.5); c.translate(19, -4);
    R(c, -23, 2, 8, 19, 4, o.shirt, 2.5); C(c, -19, 23, 4.2, o.glove || o.skin, 2);
    c.restore();
    if (o.body) o.body(c, cx, cy);
    // 팔 (앞) + 들고 있는 물건
    c.save(); c.translate(19, 4); c.rotate(st.swing || 0); c.translate(-19, -4);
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
  ENEMY_ART.boss3 = function (c, t) {
    E(c, 0, 40, 40, 6, 'rgba(0,0,0,.25)', 0);
    R(c, -40, 30, 80, 9, 2, '#b9ad92', 2.5);
    R(c, -34, 8, 68, 24, 3, '#8b6f47', 3);
    for (let i = 0; i < 4; i++) R(c, -29 + i * 19, -14, 10, 24, 2, '#f0e8d2', 2.5);
    poly(c, [[-40, -14], [0, -40], [40, -14]], '#d8c9a4', 3);
    C(c, 0, -22, 5, '#e8433b', 2);
    [-1, 1].forEach(s => { E(c, s * 11, 20, 5.5, 6, '#fff', 2); C(c, s * 11 - 1.5, 21, 2.5, OUT, 0); line(c, s * 17, 11, s * 4, 16, 3.2); });
    E(c, 0, 29, 9, 3.5, '#3a1a1a', 2);
    const sw = Math.sin(t * 8) * 0.35;
    c.save(); c.translate(38, 0); c.rotate(-0.6 + sw); R(c, -2, -3, 5, 28, 2, '#6b4a2b', 2); R(c, -8, -10, 17, 9, 3, '#8b5e34', 2.5); c.restore();
  };

  function enemy(c, type, x, y, size, t, st) {
    st = st || {};
    if (type === 'raid') type = 'boss3';
    const f = ENEMY_ART[type]; if (!f) return;
    const sc = size / 50, bounce = Math.abs(Math.sin(t * 6 + (st.seed || 0))) * (st.moving === false ? 0 : 3);
    c.save();
    c.translate(x + (st.lunge || 0), y - bounce); c.scale(sc * (1 + (st.squash || 0) * 0.16), sc * (1 - (st.squash || 0) * 0.12));
    if (type !== 'boss3' && type !== 'boss1' && type !== 'boss2') E(c, 0, 34, 22, 5, 'rgba(0,0,0,.25)', 0);
    f(c, t + (st.seed || 0));
    if (st.flash) { c.globalAlpha = 0.5; C(c, 0, 0, 34, '#fff', 0); }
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
  function makeBackground(W, H, LANES, COLX, DOORX) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    // 하늘
    const sky = c.createLinearGradient(0, 0, 0, 130); sky.addColorStop(0, '#6bb4f2'); sky.addColorStop(1, '#d7f0ff');
    c.fillStyle = sky; c.fillRect(0, 0, W, 140);
    C(c, 840, 36, 24, '#fff6b8', 0); c.globalAlpha = .35; C(c, 840, 36, 38, '#fff6b8', 0); c.globalAlpha = 1;
    cloud(c, 150, 38, 0.8); cloud(c, 470, 26, 1); cloud(c, 700, 54, 0.7);
    // 먼 도시
    c.fillStyle = '#a9c8e8'; for (let x = 70; x < W; x += 58) { const h = 28 + ((x * 13) % 40); c.fillRect(x, 120 - h, 46, h + 20); }
    // 아파트 단지 (가까운 건물)
    const blds = [[100, 46, 150, '#f3e9d6'], [262, 30, 130, '#e8dcc3'], [404, 52, 150, '#f7efe0'], [566, 36, 140, '#ecdfc7'], [716, 48, 130, '#f3e9d6'], [850, 40, 120, '#e8dcc3']];
    blds.forEach(b => {
      c.fillStyle = b[3]; c.fillRect(b[0], b[1], b[2] - 8 < 0 ? 100 : 118, 130 - b[1]); c.strokeStyle = 'rgba(60,50,80,.35)'; c.lineWidth = 2; c.strokeRect(b[0], b[1], 118, 130 - b[1]);
      windowsGrid(c, b[0], b[1] + 4, 118, 130 - b[1], '#8cbcea', '#ffe9a0');
      c.fillStyle = '#c9b999'; c.fillRect(b[0] - 3, b[1] - 5, 124, 6);
    });
    // 울타리 / 화단
    c.fillStyle = '#2f7a43'; for (let x = 0; x < W; x += 30) { c.beginPath(); c.arc(x + 15, 126, 17, PI, 0); c.fill(); }
    c.fillStyle = '#3d9954'; for (let x = 8; x < W; x += 36) { c.beginPath(); c.arc(x + 15, 130, 13, PI, 0); c.fill(); }
    // 잔디 레인
    for (let r = 0; r < 3; r++) {
      const top = LANES[r] - 60;
      const g = c.createLinearGradient(0, top, 0, top + 120); g.addColorStop(0, r % 2 ? '#5aa955' : '#66b862'); g.addColorStop(1, r % 2 ? '#4f9d4d' : '#5cab58');
      c.fillStyle = g; c.fillRect(0, top, W, 120);
      for (let x = 0; x < W; x += 48) { c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(x + (r % 2 ? 24 : 0), top, 24, 120); }
      // 잔디 결, 꽃
      for (let i = 0; i < 26; i++) {
        const x = (i * 97 + r * 41) % W, y = top + 8 + ((i * 53 + r * 17) % 104);
        if (x < DOORX + 10) continue;
        if (i % 4 === 0) { C(c, x, y, 2.6, ['#fff', '#ffd1e6', '#ffe27a'][i % 3], 0); } else { line(c, x, y, x - 2, y - 4, 1.4, 'rgba(30,100,45,.5)'); line(c, x, y, x + 2, y - 4, 1.4, 'rgba(30,100,45,.5)'); }
      }
      c.fillStyle = '#e9e1cf'; c.fillRect(0, top + 118, W, 4); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, top + 122, W, 2);
    }
    // 인도
    c.fillStyle = '#9ba0ad'; c.fillRect(0, 472, W, H - 472);
    c.fillStyle = '#b4b9c4'; c.fillRect(0, 472, W, 8);
    c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 2;
    for (let x = 0; x < W; x += 60) { c.beginPath(); c.moveTo(x, 480); c.lineTo(x, H); c.stroke(); }
    c.beginPath(); c.moveTo(0, 508); c.lineTo(W, 508); c.stroke();
    // 가로등
    [230, 560, 880].forEach(x => { line(c, x, 478, x, 410, 5, '#3a3f4f'); C(c, x, 404, 8, '#ffe9a0', 2.5); });
    // 관리사무소
    c.fillStyle = '#e3d2a8'; c.fillRect(0, 100, DOORX - 4, 372); c.strokeStyle = OUT; c.lineWidth = 3; c.strokeRect(-2, 100, DOORX - 2, 372);
    c.fillStyle = '#c9553d'; c.fillRect(0, 100, DOORX - 4, 8);
    R(c, 3, 110, DOORX - 11, 24, 5, '#2f6b4a', 2.5);
    c.fillStyle = '#fff'; c.font = 'bold 9px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('관리사무소', (DOORX - 11) / 2 + 3, 122);
    for (let r = 0; r < 3; r++) {
      const y = LANES[r];
      R(c, 6, y - 34, DOORX - 18, 68, 4, '#7a4f2b', 3); R(c, 11, y - 29, DOORX - 28, 58, 3, '#ffe3a1', 0); // 문(열린 입구)
      c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(13, y - 27, 10, 54);
      C(c, DOORX - 18, y, 2.2, '#f2b705', 1);
    }
    c.fillStyle = '#c9553d'; c.fillRect(0, 465, DOORX - 4, 7);
    // 나무
    [[925, 150], [940, 450]].forEach(p => { R(c, p[0] - 4, p[1] + 6, 8, 22, 2, '#7a4f2b', 2.5); C(c, p[0], p[1] - 6, 22, '#2f9a4f', 3); C(c, p[0] - 10, p[1], 14, '#3fb25f', 0); });
    // 주차된 차량 (장식)
    [[690, 504, '#5b8def'], [860, 504, '#f0c24a']].forEach(p => {
      c.save(); c.translate(p[0], p[1]); c.scale(0.6, 0.6);
      poly(c, [[-15, -3], [-10, -18], [12, -18], [19, -3]], p[2], 3); poly(c, [[-12, -5], [-8, -15], [10, -15], [15, -5]], '#d8efff', 2);
      R(c, -27, -4, 54, 22, 8, p[2], 3); C(c, -15, 19, 8, '#2b2b33', 2.5); C(c, 16, 19, 8, '#2b2b33', 2.5); C(c, -26, 4, 4, '#ffe27a', 2); c.restore();
    });
    return cv;
  }

  root.ART = { person, enemy, makeBackground, PEOPLE, ENEMY_ART, rr, R, C, E };
})(window);
