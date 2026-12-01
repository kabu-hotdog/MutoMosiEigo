/* スロット v2 の音。ブラウザ専用（window.SlotAudio）。
 * 音は /sounds/manifest.json に名前があればファイル、なければ合成音。初期はミュート。 */
(function () {
  'use strict';
  var NAMES = ['lever', 'lever_special', 'reel_stop', 'reel_stop_special', 'replay', 'bell', 'payout_tick', 'navi',
    'telop', 'cutin', 'stepup', 'push_appear', 'push_press', 'battle_hit', 'kyuin', 'gako', 'blackout', 'freeze',
    'uwanose_small', 'uwanose_big', 'seven_get', 'heartbeat', 'continue', 'reversal', 'at_end', 'ending', 'kiwami_up', 'fanfare', 'premium', 'kiwami_fanfare',
    'parry', 'magic_fire', 'magic_ice', 'magic_thunder', 'ally_in',
    'ally_join', 'special_move', 'charge_warn', 'charge_hit', 'no_effect',
    'coin', 'thunder', 'herd', 'crack', 'shatter', 'timestop', 'countdown', 'countdown_zero', 'pencil', 'notif', 'page'];
  var BGMS = ['bgm_at', 'bgm_kiwami', 'bgm_special', 'bgm_battle'];
  var KEY = 'slotAudio';

  var ctx = null, master = null, noiseBuf = null;
  var muted = true, volume = 0.6, previewing = false, previewTimer = null;
  var manifest = {}, buffers = {}, loading = {};
  var inited = false, last = {};
  var bgmName = null, bgmSrc = null, bgmTimer = null, bgmNext = 0, bgmStep = 0, bgmGain = null;

  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    if (typeof saved.muted === 'boolean') muted = saved.muted;
    if (typeof saved.volume === 'number') volume = Math.max(0, Math.min(1, saved.volume));
  } catch (e) { /* 記憶できなくても動く */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify({ muted: muted, volume: volume })); } catch (e) { /* 無視 */ } }

  function getCtx() {
    if (ctx) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = (muted && !previewing) ? 0 : volume;
      master.connect(ctx.destination);
      var n = ctx.sampleRate, b = ctx.createBuffer(1, n, n), d = b.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      noiseBuf = b;
    } catch (e) { ctx = null; master = null; }
    return ctx;
  }
  function resume() { try { if (ctx && ctx.state === 'suspended') ctx.resume(); } catch (e) { /* 無視 */ } }
  function applyGain() {
    try { if (master) master.gain.setTargetAtTime((muted && !previewing) ? 0 : volume, ctx.currentTime, 0.01); } catch (e) { /* 無視 */ }
  }

  /* ---- 合成の部品 ---- */
  // 音程つきの音。o: end(終了周波数), vib([Hz,深さ])、att(立ち上がり)、dst(出力先)
  function tone(dst, t, f, dur, type, vol, o) {
    o = o || {};
    var osc = ctx.createOscillator(), g = ctx.createGain(), att = o.att || 0.005;
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.end) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.end), t + dur);
    if (o.vib) {
      var l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(dst);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  // ノイズ。o: ftype, f(中心), fend, q
  function noise(dst, t, dur, vol, o) {
    o = o || {};
    var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true;
    fl.type = o.ftype || 'lowpass'; fl.Q.value = o.q || 1;
    fl.frequency.setValueAtTime(o.f || 1000, t);
    if (o.fend) fl.frequency.exponentialRampToValueAtTime(o.fend, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dst);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  function arp(d, t, notes, step, dur, type, vol) {
    notes.forEach(function (f, i) { tone(d, t + i * step, f, dur, type, vol); });
  }
  var C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

  // 各声: (出力先, 開始時刻, opts)
  var VOICES = {
    lever: function (d, t) { noise(d, t, 0.05, 0.5, { f: 1800, ftype: 'bandpass', q: 2 }); tone(d, t, 140, 0.09, 'square', 0.35, { end: 70 }); tone(d, t + 0.07, 220, 0.05, 'square', 0.25); },
    lever_special: function (d, t) { VOICES.lever(d, t); tone(d, t + 0.08, 400, 0.3, 'sawtooth', 0.18, { end: 1600 }); },
    reel_stop: function (d, t) { tone(d, t, 180, 0.07, 'square', 0.35, { end: 90 }); noise(d, t, 0.03, 0.35, { f: 2500, ftype: 'highpass' }); },
    reel_stop_special: function (d, t) { tone(d, t, 150, 0.12, 'sawtooth', 0.3, { end: 60, vib: [30, 20] }); noise(d, t, 0.12, 0.3, { f: 900, fend: 200, q: 4, ftype: 'bandpass' }); },
    replay: function (d, t) { arp(d, t, [G5, C6], 0.08, 0.14, 'triangle', 0.3); },
    bell: function (d, t) { tone(d, t, 1568, 0.35, 'sine', 0.3); tone(d, t, 3136, 0.2, 'sine', 0.1); tone(d, t + 0.11, 2093, 0.5, 'sine', 0.3); tone(d, t + 0.11, 4186, 0.25, 'sine', 0.1); },
    payout_tick: function (d, t) { tone(d, t, 1200, 0.03, 'square', 0.18, { end: 900 }); },
    heartbeat: function (d, t) { tone(d, t, 70, 0.14, 'sine', 0.6, { end: 42 }); tone(d, t + 0.2, 62, 0.16, 'sine', 0.5, { end: 38 }); }, // 鼓動（ドクン）
    navi: function (d, t, o) { var f = [C6, E6, G6][Math.max(0, Math.min(2, ((o && o.pitch) | 0)))]; tone(d, t, f, 0.18, 'sine', 0.3); tone(d, t + 0.07, f * 1.5, 0.22, 'sine', 0.22); },
    telop: function (d, t) { tone(d, t, 880, 0.06, 'square', 0.18); tone(d, t + 0.07, 1175, 0.1, 'square', 0.18); },
    cutin: function (d, t) { noise(d, t, 0.25, 0.45, { f: 6000, fend: 400 }); tone(d, t, 90, 0.3, 'sine', 0.5, { end: 40 }); tone(d, t + 0.02, 600, 0.18, 'sawtooth', 0.2, { end: 300 }); },
    stepup: function (d, t, o) { var s = Math.max(1, Math.min(5, ((o && o.step) | 0) || 1)); var f = 440 * Math.pow(2, (s - 1) * 3 / 12); tone(d, t, f, 0.16, 'square', 0.22); tone(d, t, f * 2, 0.16, 'triangle', 0.15); },
    push_appear: function (d, t) { tone(d, t, 300, 0.2, 'sawtooth', 0.2, { end: 1200 }); tone(d, t + 0.15, 1500, 0.12, 'square', 0.18); },
    push_press: function (d, t) { tone(d, t, 110, 0.18, 'sine', 0.55, { end: 45 }); noise(d, t, 0.06, 0.4, { f: 2000, ftype: 'bandpass', q: 1 }); },
    battle_hit: function (d, t) { noise(d, t, 0.2, 0.6, { f: 3500, fend: 200 }); tone(d, t, 120, 0.25, 'sawtooth', 0.45, { end: 40 }); },
    kyuin: function (d, t) { tone(d, t, 300, 0.5, 'sawtooth', 0.22, { end: 2400, vib: [18, 40], att: 0.02 }); tone(d, t, 600, 0.5, 'square', 0.1, { end: 4800, vib: [18, 80] }); },
    gako: function (d, t) { noise(d, t, 0.12, 0.7, { f: 1200, fend: 150 }); tone(d, t, 70, 0.3, 'sine', 0.8, { end: 35 }); tone(d, t + 0.1, 55, 0.2, 'square', 0.3, { end: 40 }); },
    blackout: function (d, t) { tone(d, t, 600, 0.9, 'sine', 0.3, { end: 40 }); noise(d, t, 0.9, 0.18, { f: 1500, fend: 80 }); },
    freeze: function (d, t) {
      tone(d, t, 55, 1.0, 'sawtooth', 0.28, { att: 0.2 }); tone(d, t, 58, 1.0, 'sawtooth', 0.2, { att: 0.2 });
      noise(d, t, 1.0, 0.12, { f: 200, fend: 300 });
      tone(d, t + 0.9, 110, 1.2, 'sawtooth', 0.28, { end: 2200, att: 0.1, vib: [10, 8] });
    },
    uwanose_small: function (d, t) { arp(d, t, [C6, E6], 0.07, 0.18, 'triangle', 0.28); },
    uwanose_big: function (d, t) { arp(d, t, [C5, E5, G5, C6, E6, G6], 0.06, 0.25, 'square', 0.18); tone(d, t + 0.36, C6, 0.6, 'triangle', 0.3); },
    seven_get: function (d, t) { arp(d, t, [G5, C6, E6, G6], 0.07, 0.2, 'sawtooth', 0.15); tone(d, t + 0.28, 3136, 0.3, 'sine', 0.15); },
    continue: function (d, t) { arp(d, t, [E5, G5, C6], 0.1, 0.22, 'triangle', 0.3); tone(d, t + 0.3, C6, 0.4, 'square', 0.15); },
    reversal: function (d, t) { noise(d, t, 0.15, 0.4, { f: 5000, fend: 500 }); tone(d, t, 200, 0.5, 'sawtooth', 0.25, { end: 1600 }); arp(d, t + 0.4, [G5, C6, E6, G6], 0.06, 0.3, 'square', 0.18); },
    at_end: function (d, t) { arp(d, t, [G5, E5, C5], 0.14, 0.3, 'triangle', 0.3); tone(d, t + 0.42, 130, 0.6, 'sine', 0.3); },
    ending: function (d, t) { arp(d, t, [C5, E5, G5, C6, G5, C6, E6, G6], 0.13, 0.4, 'triangle', 0.25); [C5, E5, G5].forEach(function (f) { tone(d, t + 1.1, f, 1.2, 'sine', 0.2); }); },
    kiwami_up: function (d, t) { tone(d, t, 220, 0.8, 'sawtooth', 0.22, { end: 1760 }); arp(d, t + 0.6, [C6, E6, G6, C6 * 2], 0.07, 0.3, 'square', 0.18); noise(d, t + 0.6, 0.5, 0.2, { f: 8000, fend: 2000, ftype: 'highpass' }); },
    // プレミア: きらきらの上昇アルペジオ → 鐘の和音（長め）
    premium: function (d, t) {
      noise(d, t, 0.6, 0.15, { f: 9000, fend: 3000, ftype: 'highpass' });
      arp(d, t, [C5, E5, G5, C6, E6, G6, C6 * 2], 0.07, 0.35, 'triangle', 0.22);
      [C6, E6, G6].forEach(function (f, i) { tone(d, t + 0.55 + i * 0.02, f, 1.6, 'sine', 0.22, { vib: [6, 6] }); tone(d, t + 0.55, f * 2, 0.9, 'sine', 0.06); });
      [C5, G5].forEach(function (f) { tone(d, t + 0.55, f, 1.4, 'sawtooth', 0.07); });
    },
    // 極昇格の大ファンファーレ（約7.5秒）: せり上がり（グリッサンド・ノイズ・スネアのロール）→ ドン（和音・クラッシュ）→
    // 金管風の主旋律（G G G C— / G C E— / D E F G— E G C——）→ 最後に長い和音ときらきら
    kiwami_fanfare: function (d, t) {
      var F = { C3: 130.81, G3: 196, C4: 261.63, E4: 329.63, G4: 392, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, C6: 1046.5, E6: 1318.5, G6: 1568 };
      function brass(f, at, dur, v) { v = v || 1; tone(d, at, f, dur, 'sawtooth', 0.11 * v, { att: 0.02 }); tone(d, at, f, dur, 'square', 0.05 * v, { att: 0.02 }); tone(d, at, f / 2, dur, 'triangle', 0.09 * v, { att: 0.01 }); }
      function timp(at, f) { tone(d, at, f || 98, 0.5, 'sine', 0.55, { end: (f || 98) * 0.6 }); noise(d, at, 0.12, 0.25, { f: 400, ftype: 'lowpass' }); }
      // せり上がり 0〜1.3 秒
      tone(d, t, 110, 1.3, 'sawtooth', 0.16, { end: 880, att: 0.3 });
      tone(d, t, 165, 1.3, 'square', 0.06, { end: 1320, att: 0.3 });
      noise(d, t, 1.3, 0.22, { f: 300, fend: 9000, ftype: 'bandpass', q: 2 });
      for (var r = 0; r < 14; r++) { var at = t + 1.3 * (1 - Math.pow(1 - r / 14, 1.6)); noise(d, at, 0.05, 0.12 + r * 0.015, { f: 2500, ftype: 'highpass' }); }
      // ドン（1.3 秒）
      var s0 = t + 1.3;
      tone(d, s0, 80, 0.9, 'sine', 0.8, { end: 32 });
      noise(d, s0, 1.6, 0.3, { f: 7000, fend: 2500, ftype: 'highpass' });
      [F.C4, F.E4, F.G4, F.C5].forEach(function (f) { brass(f, s0, 0.55, 0.9); });
      // 主旋律（1.9 秒〜）
      var seq = [['G4', 1], ['G4', 1], ['G4', 1], ['C5', 3], ['G4', 1], ['C5', 1], ['E5', 3], ['D5', 1], ['E5', 1], ['F5', 1], ['G5', 2], ['E5', 1], ['G5', 1]];
      var b = 0.18, at2 = t + 1.9;
      seq.forEach(function (n, i) {
        brass(F[n[0]], at2, n[1] * b * 0.92);
        if (i === 0 || i === 3 || i === 6 || i === 10) timp(at2, i === 6 ? 131 : 98);
        at2 += n[1] * b;
      });
      tone(d, t + 1.9, F.C3, 1.6, 'triangle', 0.16); tone(d, t + 3.5, F.G3, 1.4, 'triangle', 0.16);
      // 最後の和音（約 6.2 秒〜・長く）＋きらきら
      [F.E5, F.G5, F.C6, F.E6].forEach(function (f, i) { brass(f, at2 + i * 0.015, 2.2, 0.85); tone(d, at2, f, 2.4, 'sine', 0.06, { vib: [5.5, 5] }); });
      tone(d, at2, F.C3, 2.2, 'triangle', 0.22); timp(at2, 131); timp(at2 + 0.12, 98);
      noise(d, at2, 1.8, 0.2, { f: 7000, fend: 3000, ftype: 'highpass' });
      arp(d, at2 + 0.2, [F.C6, F.E6, F.G6, F.C6 * 2, F.G6, F.E6 * 2], 0.09, 0.35, 'sine', 0.08);
    },
    // バトル: 反撃（受け流しの金属音 → 跳ね返す）・魔法（属性ごと）・仲間参戦
    parry: function (d, t) { tone(d, t, 2400, 0.25, 'square', 0.12, { end: 1800 }); tone(d, t, 3600, 0.35, 'sine', 0.14); noise(d, t, 0.08, 0.4, { f: 6000, ftype: 'highpass' }); tone(d, t + 0.18, 300, 0.25, 'sawtooth', 0.2, { end: 1400 }); },
    magic_fire: function (d, t) { tone(d, t, 200, 0.4, 'sawtooth', 0.15, { end: 900, att: 0.05 }); noise(d, t + 0.35, 0.7, 0.55, { f: 1200, fend: 150 }); tone(d, t + 0.35, 60, 0.6, 'sine', 0.6, { end: 30 }); },
    magic_ice: function (d, t) { arp(d, t, [2093, 2637, 3136, 2349, 2794], 0.05, 0.3, 'sine', 0.12); noise(d, t + 0.3, 0.5, 0.3, { f: 8000, fend: 4000, ftype: 'highpass' }); tone(d, t + 0.32, 4186, 0.6, 'triangle', 0.08); },
    magic_thunder: function (d, t) { noise(d, t, 0.06, 0.6, { f: 4000, ftype: 'highpass' }); noise(d, t + 0.08, 0.9, 0.6, { f: 2500, fend: 80 }); tone(d, t + 0.08, 45, 0.8, 'sawtooth', 0.35, { end: 30 }); tone(d, t, 1800, 0.12, 'square', 0.1, { end: 300 }); },
    // バトル（仕様 §14）: 駆けつけ（ため → 一気に上がる和音）・必殺技（うなり → 爆発）・敵の溜めの警報・溜め攻撃の直撃・効かない攻撃（金属音）
    ally_join: function (d, t) {
      noise(d, t, 0.45, 0.5, { f: 300, fend: 7000, ftype: 'bandpass', q: 1.2 });
      tone(d, t, 220, 0.4, 'sawtooth', 0.18, { end: 880 });
      [C5, E5, G5, C6].forEach(function (f, i) { tone(d, t + 0.38 + i * 0.012, f, 0.7, 'square', 0.1); tone(d, t + 0.38, f / 2, 0.7, 'sawtooth', 0.06); });
      arp(d, t + 0.5, [G5, C6, E6, G6], 0.05, 0.22, 'triangle', 0.16);
      tone(d, t + 0.38, 80, 0.5, 'sine', 0.55, { end: 40 });
    },
    special_move: function (d, t) {
      tone(d, t, 110, 0.9, 'sawtooth', 0.2, { end: 880, vib: [9, 14], att: 0.05 });
      noise(d, t, 0.9, 0.25, { f: 400, fend: 6000, ftype: 'bandpass', q: 2 });
      noise(d, t + 0.9, 0.8, 0.7, { f: 3000, fend: 100 });
      tone(d, t + 0.9, 55, 0.9, 'sine', 0.8, { end: 28 });
      [C6, E6, G6].forEach(function (f) { tone(d, t + 0.92, f, 0.6, 'square', 0.08); });
    },
    charge_warn: function (d, t) { for (var i = 0; i < 3; i++) { tone(d, t + i * 0.26, 880, 0.12, 'square', 0.16); tone(d, t + i * 0.26 + 0.12, 660, 0.12, 'square', 0.16); } tone(d, t, 60, 0.9, 'sawtooth', 0.15, { vib: [6, 10] }); },
    charge_hit: function (d, t) { noise(d, t, 0.9, 0.8, { f: 2500, fend: 60 }); tone(d, t, 45, 1, 'sine', 0.9, { end: 25 }); tone(d, t, 160, 0.4, 'sawtooth', 0.35, { end: 40 }); },
    no_effect: function (d, t) { tone(d, t, 2093, 0.4, 'square', 0.1, { end: 1975 }); tone(d, t, 3322, 0.6, 'sine', 0.16); tone(d, t + 0.01, 4699, 0.5, 'sine', 0.08); },
    ally_in: function (d, t) { noise(d, t, 0.3, 0.35, { f: 500, fend: 5000, ftype: 'bandpass', q: 1.5 }); arp(d, t + 0.15, [G5, C6, E6], 0.06, 0.18, 'square', 0.14); },
    // 追加演出（仕様 8・9）
    coin: function (d, t) { tone(d, t, 2637, 0.12, 'square', 0.12); tone(d, t + 0.06, 3520, 0.35, 'sine', 0.16); tone(d, t + 0.06, 5274, 0.2, 'sine', 0.05); },
    thunder: function (d, t) { noise(d, t, 0.08, 0.5, { f: 5000, ftype: 'highpass' }); noise(d, t + 0.1, 1.4, 0.45, { f: 900, fend: 60 }); tone(d, t + 0.1, 50, 1.2, 'sine', 0.4, { end: 28 }); },
    herd: function (d, t) { for (var i = 0; i < 10; i++) { noise(d, t + i * 0.07, 0.05, 0.25, { f: 300 + (i % 3) * 120, ftype: 'lowpass' }); tone(d, t + i * 0.07, 70, 0.05, 'sine', 0.3); } },
    crack: function (d, t) { noise(d, t, 0.05, 0.6, { f: 4500, ftype: 'highpass' }); noise(d, t + 0.04, 0.08, 0.4, { f: 2500, ftype: 'bandpass', q: 3 }); tone(d, t, 1800, 0.04, 'square', 0.12, { end: 900 }); },
    shatter: function (d, t) { noise(d, t, 0.6, 0.6, { f: 6000, fend: 1500, ftype: 'highpass' }); for (var i = 0; i < 6; i++) tone(d, t + 0.05 + i * 0.05, 3000 + i * 400, 0.12, 'sine', 0.08); tone(d, t, 90, 0.4, 'sine', 0.4, { end: 40 }); },
    timestop: function (d, t) { tone(d, t, 880, 0.6, 'sine', 0.25, { end: 55 }); tone(d, t, 1320, 0.5, 'triangle', 0.1, { end: 80 }); noise(d, t, 0.3, 0.2, { f: 3000, fend: 100 }); },
    // 先読みカウントダウン: 鼓動（ドクン）＋カチッ。o.n が小さいほど高く・大きく
    countdown: function (d, t, o) {
      var n = Math.max(1, Math.min(5, (o && o.n) | 0 || 3)), k = 5 - n, v = 0.5 + k * 0.12, f = 880 * Math.pow(2, k * 3 / 12);
      tone(d, t, 75 + k * 6, 0.13, 'sine', v, { end: 40 }); tone(d, t + 0.17, 66 + k * 6, 0.15, 'sine', v * 0.8, { end: 36 });
      tone(d, t, f, 0.05, 'square', 0.08 + k * 0.025); noise(d, t, 0.03, 0.2 + k * 0.06, { f: 3000 + k * 700, ftype: 'highpass' });
      if (n <= 2) tone(d, t + 0.02, f * 2, 0.22, 'sine', 0.06 + (2 - n) * 0.05, { vib: [9, 14] });
    },
    // 0: ドン＋上へ駆け上がる音＋きらっとした和音（はじける）
    countdown_zero: function (d, t) {
      tone(d, t, 110, 0.6, 'sine', 0.7, { end: 30 }); noise(d, t, 0.5, 0.5, { f: 2500, fend: 120 });
      tone(d, t, 300, 0.35, 'sawtooth', 0.14, { end: 2400 });
      [1319, 1661, 1976, 2637].forEach(function (f, i) { tone(d, t + 0.28 + i * 0.02, f, 0.6, 'sine', 0.1, { vib: [6, 8] }); });
      noise(d, t + 0.28, 0.6, 0.25, { f: 7000, fend: 3000, ftype: 'highpass' });
    },
    pencil: function (d, t) { noise(d, t, 0.02, 0.35, { f: 3500, ftype: 'bandpass', q: 6 }); tone(d, t, 2400, 0.02, 'square', 0.08); },
    notif: function (d, t, o) { var p = Math.pow(2, (((o && o.pitch) | 0)) / 12); tone(d, t, 1568 * p, 0.09, 'sine', 0.22); tone(d, t + 0.09, 2093 * p, 0.18, 'sine', 0.22); },
    page: function (d, t) { noise(d, t, 0.18, 0.35, { f: 2500, fend: 6000, ftype: 'bandpass', q: 1 }); },
    fanfare: function (d, t) { arp(d, t, [C5, E5, G5, C6], 0.09, 0.25, 'square', 0.18); [C5, E5, G5, C6].forEach(function (f) { tone(d, t + 0.4, f, 0.8, 'sawtooth', 0.12); }); }
  };

  /* ---- ファイル音 ---- */
  function fileFor(name) { var v = manifest[name]; return (v && v !== 'synth' && typeof v === 'string') ? v : null; }
  function load(name) {
    var f = fileFor(name);
    if (!f || buffers[name] || loading[name] || !getCtx()) return;
    loading[name] = true;
    try {
      fetch('/sounds/' + f).then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
        return new Promise(function (ok, ng) { var p = ctx.decodeAudioData(ab, ok, ng); if (p && p.catch) p.catch(ng); });
      }).then(function (b) { buffers[name] = b; if (bgmName === name && !bgmSrc && !bgmTimer) startBgm(name); })
        .catch(function () { manifest[name] = 'synth'; }); // 読めなければ合成音に戻す
    } catch (e) { manifest[name] = 'synth'; }
  }

  function playNow(name, opts, force) {
    try {
      if (!force && muted) return;
      if (!getCtx()) return;
      resume();
      opts = opts || {};
      var now = Date.now();
      if ((window.slotSpeed || 1) > 1 && last[name] && now - last[name] < 100) return; // 倍速では同じ音を重ねない
      last[name] = now;
      var buf = buffers[name], dst = master;
      if (opts.volume != null && opts.volume !== 1) { dst = ctx.createGain(); dst.gain.value = opts.volume; dst.connect(master); }
      if (opts.synth) buf = null; else if (!buf && fileFor(name)) load(name); // 初回は読み込み中なので合成音で代用
      if (buf) {
        var s = ctx.createBufferSource();
        s.buffer = buf;
        s.playbackRate.value = (opts.rate || 1) * (opts.pitch ? Math.pow(2, opts.pitch / 12) : 1);
        s.connect(dst); s.start();
        return;
      }
      var v = VOICES[name];
      if (v) v(dst, ctx.currentTime + 0.005, opts);
    } catch (e) { /* 音で止めない */ }
  }

  /* ---- BGM ---- */
  var PATTERNS = {
    bgm_at: { bpm: 132, bass: [110, 110, 165, 110, 131, 131, 196, 131], lead: [440, 0, 523, 659, 0, 523, 587, 0] },
    bgm_special: { bpm: 150, bass: [98, 98, 147, 98, 110, 110, 165, 123], lead: [784, 0, 988, 1175, 988, 0, 1319, 1175] },
    bgm_kiwami: { bpm: 168, bass: [123, 123, 185, 123, 147, 147, 220, 147], lead: [659, 784, 988, 784, 880, 988, 1175, 988] },
    // バトル（前兆バトル）: 強さ（bgmIntensity 0〜3）で速さと重なる音が増える（序盤は低音と刻みだけ → 終盤・大きく動いたゲームは激しく）
    bgm_battle: { bpm: 138, bass: [82, 82, 98, 82, 110, 110, 98, 123], lead: [330, 0, 392, 0, 440, 392, 0, 494], battle: true }
  };
  var bgmInt = 0;
  // BGM の音量（引き戻しゾーンは小さめ）。BGM は全部この bus を通す
  var bgmBus = null, bgmLevel = 1;
  var cutNode = null, cutTimer = null;   // BGM の消失（違和感の演出）: bus と master の間で一時的に 0 にする
  function bus() {
    if (!bgmBus && ctx) {
      bgmBus = ctx.createGain(); bgmBus.gain.value = bgmLevel;
      cutNode = ctx.createGain(); cutNode.gain.value = 1;
      bgmBus.connect(cutNode); cutNode.connect(master);
    }
    return bgmBus || master;
  }
  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    try { if (bgmSrc) { bgmSrc.stop(); bgmSrc.disconnect(); } } catch (e) { /* 無視 */ }
    try { if (bgmGain) bgmGain.disconnect(); } catch (e) { /* 無視 */ }
    bgmSrc = null; bgmGain = null;
  }
  function startBgm(name) {
    stopBgm();
    if (!name || muted || !getCtx()) return;
    resume();
    try {
      if (fileFor(name)) {
        load(name);
        if (buffers[name]) {
          bgmSrc = ctx.createBufferSource(); bgmGain = ctx.createGain();
          bgmSrc.buffer = buffers[name]; bgmSrc.loop = true; bgmGain.gain.value = 0.6;
          bgmSrc.connect(bgmGain); bgmGain.connect(bus()); bgmSrc.start();
          return;
        }
        // 読み込み中は合成ループで繋ぐ（読み込み完了で差し替え）
      }
      var p = PATTERNS[name];
      if (!p) return;
      bgmStep = 0; bgmNext = ctx.currentTime + 0.05;
      var sp = 60 / p.bpm / 2, kiwami = name === 'bgm_kiwami';
      var tick = function () {
        try {
          // タブが裏にいた間などで遅れたら、溜まった音を一気に鳴らさず今から刻み直す
          if (bgmNext < ctx.currentTime) bgmNext = ctx.currentTime + 0.05;
          while (bgmNext < ctx.currentTime + 0.25) {
            var i = bgmStep % 8, t = bgmNext;
            var B = bus();
            if (p.battle) {
              // バトル: 強さ 0 = 低音と刻み、1 = 旋律、2 = 速く・裏の刻み、3 = さらに速く・毎拍の太鼓と 1 オクターブ上の旋律
              sp = 60 / (p.bpm * (1 + 0.07 * bgmInt)) / 2;
              tone(B, t, p.bass[i], sp * 0.9, bgmInt >= 2 ? 'sawtooth' : 'triangle', bgmInt >= 2 ? 0.12 : 0.2);
              if (bgmInt >= 1 && p.lead[i]) tone(B, t, p.lead[i], sp * 0.7, 'square', 0.05);
              if (bgmInt >= 3 && p.lead[i]) tone(B, t, p.lead[i] * 2, sp * 0.5, 'square', 0.025);
              if (i % 2 === 0) noise(B, t, 0.04, 0.12, { f: 6000, ftype: 'highpass' });
              if (bgmInt >= 2) noise(B, t + sp / 2, 0.03, 0.07, { f: 8000, ftype: 'highpass' });
              if (bgmInt >= 3 || i % 4 === 0) tone(B, t, 65, 0.12, 'sine', 0.35, { end: 40 });
            } else {
              tone(B, t, p.bass[i], sp * 0.9, 'triangle', 0.22);
              if (p.lead[i]) tone(B, t, p.lead[i], sp * 0.7, kiwami ? 'sawtooth' : 'square', kiwami ? 0.07 : 0.06);
              if (i % 2 === 0) noise(B, t, 0.04, 0.12, { f: 6000, ftype: 'highpass' });
              if (kiwami) noise(B, t + sp / 2, 0.03, 0.08, { f: 8000, ftype: 'highpass' });
            }
            bgmNext += sp; bgmStep++;
          }
        } catch (e) { /* 無視 */ }
      };
      tick();
      bgmTimer = setInterval(tick, 80);
    } catch (e) { /* 無視 */ }
  }

  /* ---- 公開 ---- */
  var SlotAudio = {
    names: NAMES.slice(),
    bgmNames: BGMS.slice(),
    init: function () {
      if (inited) return;
      inited = true;
      try {
        var go = function () { getCtx(); resume(); };
        window.addEventListener('pointerdown', go, { passive: true });
        window.addEventListener('keydown', go);
        fetch('/sounds/manifest.json').then(function (r) { return r.ok ? r.json() : {}; })
          .then(function (m) { if (m && typeof m === 'object') manifest = m; if (!muted && getCtx()) Object.keys(manifest).forEach(load); })
          .catch(function () { /* マニフェスト無しは合成音 */ });
      } catch (e) { /* 無視 */ }
    },
    play: function (name, opts) { playNow(name, opts, false); },
    preview: function (name, opts) { // ミュート中でも鳴らす（試聴ページ用）
      try {
        previewing = true; getCtx(); applyGain();
        if (master && ctx) master.gain.setValueAtTime(volume, ctx.currentTime);
        playNow(name, Object.assign({ synth: true }, opts || {}), true);
        clearTimeout(previewTimer);
        previewTimer = setTimeout(function () { previewing = false; applyGain(); }, 3500);
      } catch (e) { /* 無視 */ }
    },
    bgm: function (name) { bgmName = name || null; startBgm(bgmName); },
    // BGM の音量（0〜1・既定 1）。曲は止めずに音量だけ変える
    bgmVolume: function (v) {
      v = Math.max(0, Math.min(1, +v || 0));
      if (v === bgmLevel) return;
      bgmLevel = v;
      try { if (bgmBus) bgmBus.gain.setTargetAtTime(v, ctx.currentTime, 0.15); } catch (e) { /* 無視 */ }
    },
    getBgmVolume: function () { return bgmLevel; },
    // バトルの BGM の強さ（0〜3）。曲は止めずに次の拍から変わる
    bgmIntensity: function (n) { bgmInt = Math.max(0, Math.min(3, n | 0)); },
    // BGM の消失（違和感の演出）: ms のあいだ BGM だけ無音にして戻す（n 倍速で縮む）
    bgmCut: function (ms) {
      try {
        if (!ctx || !cutNode) return;
        clearTimeout(cutTimer);
        cutNode.gain.cancelScheduledValues(ctx.currentTime);
        cutNode.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        cutTimer = setTimeout(function () {
          try { cutNode.gain.cancelScheduledValues(ctx.currentTime); cutNode.gain.setTargetAtTime(1, ctx.currentTime, 0.25); } catch (e) { /* 無視 */ }
        }, (ms || 3000) / (window.slotSpeed || 1));
      } catch (e) { /* 無視 */ }
    },
    setMuted: function (b) {
      muted = !!b; persist(); applyGain();
      if (muted) stopBgm(); else if (bgmName) startBgm(bgmName);
    },
    isMuted: function () { return muted; },
    setVolume: function (v) { v = +v; if (isNaN(v)) return; volume = Math.max(0, Math.min(1, v)); persist(); applyGain(); },
    getVolume: function () { return volume; }
  };
  window.SlotAudio = SlotAudio;
  // タブが見えない間は止める（戻ったら再開）
  try {
    document.addEventListener('visibilitychange', function () {
      try {
        if (!ctx) return;
        if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
        else if (ctx.state === 'suspended') ctx.resume();
      } catch (e) { /* 無視 */ }
    });
  } catch (e) { /* 無視 */ }
  try { SlotAudio.init(); } catch (e) { /* 無視 */ }
})();
