// スロットの演出の部品（DOM・CSS アニメーション）。window.SlotStage。
// js/slot-scenario.js が組み立てたステップ（{ type, color, sound, ... }）を 1 つずつ描き、終わりを待つ Promise を返す。
// 予告・告知・PUSH・バトル・リール演出はこのファイル、AT/CZ/継続チャレンジの部品は js/slot-stage-at.js（register で追加）。
// 色（熱さ）: 0 白 < 1 青 < 2 緑 < 3 赤 < 4 金 < 5 虹（CSS の .c0〜.c5）。CSS は /styles/slot-stage.css。
// 待ち時間はすべて n 倍速（window.slotSpeed）で割る。CSS のアニメーションも calc(ms / var(--slot-speed)) で縮む。
(function () {
  var $ = function (s) { return document.querySelector(s); };
  function spd() { return window.slotSpeed || 1; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms / spd()); }); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var COLOR_TEXT = ['', '青', '緑', '赤', '金', '虹'];

  // slot.js から渡す設定（アバター・ライバル・敵・オート中か）
  var cfg = {
    avatar: function () { return '🐸'; }, rival: function () { return '👑'; },
    enemy: function (n) { return ['👻', '👻', '👹', '🐉'][n | 0] || '👹'; }, isAuto: function () { return false; }
  };
  function configure(o) { for (var k in o) if (o[k]) cfg[k] = o[k]; }

  // ── 層 ───────────────────────────────────────────────
  // L.lcd = 液晶の上、L.cab = 筐体全体の上（暗転・虹・PUSH・大きい上乗せ）、L.fly = 画面全体（7 の飛翔）
  var L = {};
  function init() {
    if (L.lcd && document.body.contains(L.lcd) && document.body.contains(L.cab)) return;
    L.lcd = mk($('#lcd'), 'stg stg-lcd');
    L.cab = mk($('#cab'), 'stg stg-cab');
    L.fly = mk(document.body, 'stg-fly');
  }
  function mk(parent, cls, html) {
    var d = document.createElement('div');
    d.className = cls;
    if (html != null) d.innerHTML = html;
    parent.appendChild(d);
    return d;
  }
  // ms 後に消す（n 倍速で縮む）
  function gone(d, ms) { setTimeout(function () { if (d && d.parentNode) d.parentNode.removeChild(d); }, (ms || 0) / spd()); }
  function snd(name, o) { try { if (name && window.SlotAudio) window.SlotAudio.play(name, o); } catch (e) { /* 音で止めない */ } }
  function restart(el, cls, ms) {
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    if (ms) setTimeout(function () { el.classList.remove(cls); }, ms / spd());
  }
  function shake(strong) { restart($('#cab'), strong ? 'shake-l' : 'shake', strong ? 900 : 600); }
  function confetti(layer, n, rainbow) {
    var box = mk(layer, 'confetti');
    var cols = rainbow ? ['#f33', '#f93', '#ff3', '#3f6', '#39f', '#93f'] : ['#ffd34d', '#fff2a8', '#d9a400', '#fff'];
    for (var i = 0; i < n; i++) {
      var s = document.createElement('i');
      s.style.left = (Math.random() * 100) + '%';
      s.style.background = cols[i % cols.length];
      s.style.animationDelay = 'calc(' + Math.floor(Math.random() * 500) + 'ms / var(--slot-speed, 1))';
      s.style.transform = 'rotate(' + Math.floor(Math.random() * 360) + 'deg)';
      box.appendChild(s);
    }
    gone(box, 2600);
  }
  function burst(layer, color) { var b = mk(layer, 'burst c' + color); gone(b, 700); }

  // ── ハンドラ ─────────────────────────────────────────
  var H = {};
  // 自分で音を鳴らすステップ（step.sound を共通処理で鳴らさない）
  var OWN_SOUND = { rareSign: 1, stepup: 1, navi: 1, push: 1, czPush: 1 };

  // テロップ: 液晶の下を流れる文字
  H.telop = function (s) {
    var d = mk(L.lcd, 'telop c' + (s.color | 0), '<span>' + esc(s.text) + '</span>');
    if ((s.color | 0) >= 4) shake(false);
    gone(d, 1800);
    return sleep((s.color | 0) >= 4 ? 1100 : 800);
  };
  // セリフ: アバターの吹き出し（ゲームの終わりまで残す）
  H.serif = function (s) {
    var old = L.lcd.querySelector('.serif'); if (old) old.remove();
    mk(L.lcd, 'serif keep c' + (s.color | 0), '<span class="who">' + esc(cfg.avatar()) + '</span><span class="bub">' + esc(s.text) + '</span>');
    return sleep(750);
  };
  // カットイン: n 回目（1〜3）。3 回目は金。ライバル（他人のアバター）は激アツ
  H.cutin = function (s) {
    var n = Math.max(1, Math.min(3, s.n | 0)), c = s.color | 0;
    var who = s.rival ? cfg.rival() : cfg.avatar();
    var lbl = s.rival ? 'ライバル参戦！？' : ['', 'CUT IN', 'CUT IN ×2', 'CUT IN ×3!!'][n];
    var d = mk(L.lcd, 'cutin c' + c + ' n' + n + (s.rival ? ' rival' : ''),
      '<div class="band"></div><div class="ch">' + esc(who) + '</div><div class="lbl">' + lbl + '</div>');
    if (n === 3 || c >= 4) { shake(c >= 4); burst(L.lcd, c); }
    gone(d, 1100);
    return sleep(850 + n * 120);
  };
  // ステップアップ: 5 段のパネルを 1 段ずつ点ける（段の色: 1〜2 青、3 緑、4 赤、5 金）
  H.stepup = async function (s) {
    var lv = Math.max(1, Math.min(5, s.level | 0)), CL = [0, 1, 1, 2, 3, 4];
    var d = mk(L.lcd, 'stepup', [1, 2, 3, 4, 5].map(function (k) { return '<i class="c' + CL[k] + '">' + k + '</i>'; }).join(''));
    var cells = d.querySelectorAll('i');
    for (var k = 0; k < lv; k++) {
      cells[k].classList.add('on');
      snd('stepup', { step: k + 1, pitch: k * 2 });
      await sleep(230);
    }
    if (lv >= 4) { burst(L.lcd, CL[lv]); shake(lv >= 5); }
    await sleep(380);
    d.classList.add('out'); gone(d, 300);
  };
  H.flash = function (s) { var d = mk(L.lcd, 'flash c' + (s.color | 0)); gone(d, 500); return sleep(320); };
  H.tint = function (s) {
    var old = L.lcd.querySelector('.tintl'); if (old) old.remove();
    mk(L.lcd, 'tintl keep c' + (s.color | 0));
    return sleep(300);
  };
  // レバー音の変化（音は step.sound）。レバーを光らせる
  H.leverSound = function (s) {
    var lv = $('#lever');
    if (lv) restart(lv, s.tone === 'silent' ? 'lv-silent' : 'lv-high', 1200);
    if (s.tone === 'silent') { var d = mk(L.lcd, 'silent-mark', '……'); gone(d, 900); return sleep(700); }
    return sleep(200);
  };
  // リール演出: 遅れスタート・消灯・止まらない
  H.reelDelay = async function (s) {
    var r = $('#reels'); r.classList.add('paused');
    await sleep(s.ms || 400);
    r.classList.remove('paused');
  };
  H.reelDark = function () { $('#reels').classList.add('dark'); return sleep(350); };
  H.reelHold = async function (s) {
    var r = $('#reels'); r.classList.add('hold');
    var d = mk(L.cab, 'hold-mark', '止まらない…！？');
    await sleep(s.ms || 1200);
    r.classList.remove('hold'); d.remove();
  };
  // レア小役の違和感: 枠の光・ランプ（停止音は slot.js が変える）
  H.rareSign = function (s) {
    $('#reels').classList.add('rare');
    var old = L.cab.querySelector('.lamp'); if (old) old.remove();
    mk(L.cab, 'lamp keep ' + (s.lamp === 'blink' ? 'blink' : 'glow') + ' k-' + esc(s.koyaku));
    return sleep(0);
  };
  H.zenchoAura = function () { var d = mk(L.lcd, 'aura'); gone(d, 1100); return sleep(600); };

  // ── PUSH ボタン（単押し・長押し・連打）。オート中・倍速中は自動で押す。放置しても 15 秒で自動 ──
  var push = null; // 表示中の PUSH { kind, hold, start, mash, done }
  function pushUI(s) {
    return new Promise(function (resolve) {
      var c = s.color | 0, kind = ['press', 'long', 'mash'].indexOf(s.kind) >= 0 ? s.kind : 'press';
      var label = { press: 'PUSH!', long: '長押し！', mash: '連打！！' }[kind];
      var d = mk(L.cab, 'pushw c' + c + ' k-' + kind,
        '<button type="button" class="pushb"><span>' + label + '</span></button>' +
        (kind === 'press' ? '' : '<div class="gauge"><i></i></div>') +
        '<div class="ptxt">' + (kind === 'long' ? '1.5秒 押しつづけて！' : kind === 'mash' ? 'ボタンを連打！' : 'ボタンを押して！') + '</div>');
      snd('push_appear');
      var btn = d.querySelector('.pushb'), bar = d.querySelector('.gauge i');
      var p = push = { kind: kind, v: 0, holdT: null, done: false };
      var timers = [];
      function finish() {
        if (p.done) return;
        p.done = true; push = null;
        timers.forEach(clearTimeout); clearInterval(p.iv);
        snd('push_press');
        d.classList.add('pressed');
        burst(L.cab, c);
        if (c >= 4) shake(true);
        setTimeout(function () { d.remove(); resolve(); }, 450 / spd());
      }
      function setGauge(v) { p.v = Math.min(1, v); if (bar) bar.style.width = Math.round(p.v * 100) + '%'; if (p.v >= 1) finish(); }
      p.down = function () {
        if (p.done) return;
        btn.classList.add('down');
        if (kind === 'press') finish();
        else if (kind === 'mash') { setGauge(p.v + 0.12); snd('push_press', { volume: 0.4 }); }
        else if (!p.iv) { var t0 = Date.now(); p.iv = setInterval(function () { setGauge((Date.now() - t0) * spd() / 1500); }, 30); }
      };
      p.up = function () {
        btn.classList.remove('down');
        if (kind === 'long' && p.iv && !p.done) { clearInterval(p.iv); p.iv = null; setGauge(0); }
      };
      if (kind === 'mash') p.iv = setInterval(function () { if (p.v > 0 && p.v < 1) setGauge(p.v - 0.01); }, 60);
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); p.down(); });
      btn.addEventListener('pointerup', function () { p.up(); });
      btn.addEventListener('pointerleave', function () { p.up(); });
      // オート・倍速は自動で押す（長押しはゲージを満たす・連打は何回か押す）
      if (cfg.isAuto() || spd() > 1) {
        timers.push(setTimeout(function () {
          if (kind === 'press') return p.down();
          if (kind === 'long') { p.down(); return; }
          var k = 0, iv = setInterval(function () { if (p.done || k++ > 20) return clearInterval(iv); p.down(); }, 90 / spd());
        }, 600 / spd()));
      }
      timers.push(setTimeout(finish, 15000));
    });
  }
  H.push = pushUI;
  H.czPush = pushUI;
  // Space / Enter で PUSH を押す（長押しは keyup で離す）。押せたら true
  function onKey(e) {
    if (!push || ['Space', 'Enter', 'NumpadEnter'].indexOf(e.code) < 0) return false;
    e.preventDefault();
    if (e.type === 'keydown') { if (!e.repeat) push.down(); } // 押しっぱなしの repeat は数えない（長押しは keyup まで続く）
    else push.up();
    return true;
  }
  document.addEventListener('keyup', function (e) { if (push) onKey(e); });

  // ── バトル（前兆の最後の 4G）。敵の強さ 1 弱 / 2 中 / 3 強 ──
  function vsHtml(s, me, foe) {
    var e = Math.max(1, Math.min(3, s.enemy | 0 || 1));
    return '<div class="vs"><span class="me ' + (me || '') + '">' + esc(cfg.avatar()) + '</span><b>VS</b>' +
      '<span class="foe e' + e + ' ' + (foe || '') + '">' + esc(cfg.enemy(e)) + '</span></div>' +
      '<div class="ename e' + e + '">' + ['', '弱敵', '中ボス', '強敵！！'][e] + '</div>';
  }
  H.battle = async function (s) {
    var c = s.color | 0, d;
    if (s.phase === 'start') {
      d = mk(L.lcd, 'battle start', '<div class="bt">BATTLE START!!</div>' + vsHtml(s));
      shake(false); await sleep(1300);
    } else if (s.phase === 'round') {
      d = mk(L.lcd, 'battle round', '<div class="bt">ROUND ' + (s.round | 0) + '</div>' + vsHtml(s));
      await sleep(800);
    } else if (s.phase === 'final') {
      d = mk(L.lcd, 'battle final', '<div class="bt">決着！！</div>' + vsHtml(s, '', 'glare'));
      shake(true); await sleep(1100);
    } else if (s.phase === 'chance') {
      var mv = { attack: '攻撃！', dodge: '回避！', counter: '反撃！！', special: '必殺技！！！' }[s.move] || 'チャンス！';
      d = mk(L.lcd, 'battle chance c' + c + ' mv-' + esc(s.move || 'attack'), vsHtml(s, 'act', s.move === 'dodge' ? '' : 'hit') + '<div class="mv c' + c + '">' + mv + '</div>');
      if (c >= 3) shake(c >= 4);
      await sleep(850);
    } else {
      var win = s.result === 'win';
      d = mk(L.lcd, 'battle finish ' + (win ? 'win' : 'lose') + (s.special ? ' special' : ''),
        vsHtml(s, win ? 'act' : 'down', win ? 'boom' : 'act') + '<div class="bt">' + (win ? (s.special ? '必殺！！撃破！！' : '撃破！！') : '敗北……') + '</div>');
      if (win) { shake(true); burst(L.lcd, s.special ? 4 : 3); }
      await sleep(win ? 1400 : 1300);
    }
    d.classList.add('out'); gone(d, 250);
  };

  // ── 告知（確定系） ──
  H.revive = async function () {
    var d = mk(L.cab, 'revive', '<div class="crack">……</div>');
    await sleep(700);
    d.innerHTML = '<div class="rv">復活！！</div>';
    d.classList.add('go'); shake(true); confetti(L.cab, 30, true);
    await sleep(1100); d.remove();
  };
  H.blackout = async function (s) {
    var d = mk(L.cab, 'blackout');
    await sleep(s.ms || 900);
    d.classList.add('out'); gone(d, 300);
  };
  H.kyuin = async function (s) {
    var cab = $('#cab'), gako = s.variant === 'gako';
    restart(cab, gako ? 'gako' : 'kyuin', 1400);
    var d = mk(L.cab, 'kyuin-t' + (gako ? ' g' : ''), gako ? 'ガコッ！' : 'キュイン！！');
    await sleep(1000); d.remove();
  };
  H.freeze = async function (s) {
    var r = $('#reels'), d = mk(L.cab, 'freeze-ov', '<div>……</div>');
    if (s.reverse) r.classList.add('reverse');
    $('#lcd').classList.add('frozen');
    await sleep((s.ms || 3000) * 0.75);
    d.innerHTML = '<div class="kw">極</div>'; shake(true);
    await sleep((s.ms || 3000) * 0.25 + 500);
    r.classList.remove('reverse'); $('#lcd').classList.remove('frozen');
    d.classList.add('out'); gone(d, 300);
  };
  H.rainbow = async function (s) {
    var d = mk(L.cab, 'rainbow-ov', '<div class="rt">' + esc(s.text || '確定！！') + '</div>');
    shake(true); confetti(L.cab, 40, true);
    await sleep(1800);
    d.classList.add('out'); gone(d, 300);
  };
  // ナビ: ①②③ を光らせる（音は押す順に音程を上げる）
  H.navi = async function (s) {
    var marks = $('#navi-marks');
    if (marks) restart(marks, 'pulse', 700);
    for (var k = 0; k < 3; k++) { snd('navi', { pitch: k }); await sleep(110); }
  };

  // ── 公開 ──
  function play(step) {
    if (!step || !H[step.type]) return Promise.resolve();
    init();
    if (step.sound && !OWN_SOUND[step.type]) snd(step.sound);
    try {
      return Promise.resolve(H[step.type](step)).catch(function (e) { console.error('[stage]', step.type, e); });
    } catch (e) { console.error('[stage]', step.type, e); return Promise.resolve(); }
  }
  async function playAll(steps) { for (var i = 0; i < (steps || []).length; i++) await play(steps[i]); }
  // 1 ゲーム分の残りもの（色・消灯・セリフ・ランプ）を片付ける
  function reset() {
    init();
    Array.prototype.slice.call(document.querySelectorAll('.stg .keep')).forEach(function (n) { n.remove(); });
    var r = $('#reels'); if (r) r.classList.remove('dark', 'rare', 'hold', 'paused', 'reverse');
  }
  function register(type, fn, ownSound) { H[type] = fn; if (ownSound) OWN_SOUND[type] = 1; }

  window.SlotStage = {
    play: play, playAll: playAll, reset: reset, configure: configure, onKey: onKey, register: register,
    pushActive: function () { return !!push; }, types: function () { return Object.keys(H); },
    // slot-stage-at.js 用の小道具
    _: { $: $, sleep: sleep, esc: esc, mk: mk, gone: gone, snd: snd, shake: shake, burst: burst, confetti: confetti, restart: restart,
         layer: function (k) { init(); return L[k]; }, cfg: cfg, COLOR_TEXT: COLOR_TEXT }
  };
})();
