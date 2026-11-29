// スロットの演出の部品・第5弾（仕様 11・12・13）。js/slot-stage.js に register で足す。シナリオは js/slot-scenario-fx5.js。
// 色（熱さ）は .c0〜.c5、待ちは x.sleep（n 倍速）、CSS は calc(ms / var(--slot-speed, 1))・続く動きは transform / opacity だけ。
// 説明の文字は出さない。他人の名前・アバターは esc（textContent）する。
(function () {
  var S = window.SlotStage, U = S && S._;
  if (!U) return;
  var $ = U.$, esc = U.esc, gone = U.gone, snd = U.snd, shake = U.shake, burst = U.burst, confetti = U.confetti;
  function lcd() { return U.layer('lcd'); }
  function cab() { return U.layer('cab'); }
  function fly() { return U.layer('fly'); }
  function spd() { return window.slotSpeed || 1; }
  function cfg() { return U.cfg; }
  function restart(el, cls, ms) { if (el) U.restart(el, cls, ms); }
  function ava() { var a = $('#lcd-ava'); return a && !a.classList.contains('vs') ? a : null; }
  function anim(el, frames, ms, o) {
    if (!el || !el.animate) return null;
    try { return el.animate(frames, Object.assign({ duration: ms / spd() }, o || {})); } catch (e) { return null; }
  }
  // 液晶の中で、アバターの近く（右上）に小物を出す
  function nearAva(x, cls, html, ms) {
    var L = lcd(), a = ava(), d = x.mk(L, 'f5-near ' + cls, html);
    if (a) {
      var lr = L.getBoundingClientRect(), r = a.getBoundingClientRect();
      d.style.left = Math.round(r.right - lr.left - 4) + 'px';
      d.style.top = Math.round(r.top - lr.top - 14) + 'px';
    }
    gone(d, ms || 1400);
    return d;
  }
  // 画面全体の層に、ある要素の上に重ねて置く
  function over(x, el, cls, html) {
    if (!el) return null;
    var r = el.getBoundingClientRect(), d = x.mk(fly(), cls, html);
    d.style.left = r.left + 'px'; d.style.top = r.top + 'px'; d.style.width = r.width + 'px'; d.style.height = r.height + 'px';
    return d;
  }
  function sprinkle(box, n, ch, spread) {
    for (var i = 0; i < n; i++) {
      var p = document.createElement('i');
      p.textContent = ch;
      p.style.left = Math.floor(Math.random() * 100) + '%';
      p.style.animationDelay = 'calc(' + Math.floor(Math.random() * (spread || 900)) + 'ms / var(--slot-speed, 1))';
      p.style.setProperty('--dx', (Math.floor(Math.random() * 60) - 30) + 'px');
      box.appendChild(p);
    }
  }

  // ════ §11 ════
  // 1 液晶ノイズ（白）: 古いテレビのように一瞬乱れる
  S.register('lcdNoise', function (s, x) { var d = x.mk(lcd(), 'f5-noise'); gone(d, 450); snd('blackout', { volume: 0.15 }); return x.sleep(300); });
  // 2 アバターの表情（にっこり = 白・真顔 = 青）
  S.register('avatarFace', function (s, x) {
    nearAva(x, 'f5-face c' + (s.color | 0), s.face === 'serious' ? '😐' : '😊', 1300);
    return x.sleep(400);
  });
  // 3 スマホの振動（短い = 青・長い = 赤）: このゲームでユーザーが押した停止だけ振動（オート・ミュート中は鳴らさない）。停止ボタンも小さく震える
  var buzz = null;
  function onStopPress(e) {
    if (!buzz || !e.isTrusted) return;
    var t = e.target && e.target.closest ? e.target.closest('.ctrl .stop') : null;
    if (e.type === 'keydown') { if (['KeyJ', 'KeyK', 'KeyL'].indexOf(e.code) < 0 || e.repeat) return; t = document.querySelectorAll('.ctrl .stop')[['KeyJ', 'KeyK', 'KeyL'].indexOf(e.code)]; }
    else if (!t) return;
    if (t && t.disabled) return;
    if (cfg().isAuto && cfg().isAuto()) return;
    restart(t, 'f5-buzz', 400);
    try {
      var muted = window.SlotAudio && window.SlotAudio.isMuted ? window.SlotAudio.isMuted() : true;
      if (!muted && navigator.vibrate) navigator.vibrate(buzz.long ? [180, 60, 180] : 40);
    } catch (err) { /* 対応していない端末は何もしない */ }
  }
  document.addEventListener('pointerdown', onStopPress, true);
  document.addEventListener('keydown', onStopPress, true);
  S.register('vibrate', function (s, x) { buzz = { long: !!s.long }; return x.sleep(0); });
  S.on('reset', function () { buzz = null; var e = document.querySelector('#lcd .f5-exam'); if (e) e.remove(); });
  // 4 花びら（緑・多いと赤・吹雪で金）
  S.register('petals', function (s, x) {
    var n = Math.max(4, Math.min(40, s.n | 0)), d = x.mk(lcd(), 'f5-petals c' + (s.color | 0) + (n >= 30 ? ' storm' : ''));
    sprinkle(d, n, '🌸', n >= 30 ? 1200 : 900);
    gone(d, 3000);
    if (n >= 30) { snd('herd', { volume: 0.4 }); shake(false); }
    return x.sleep(600);
  });
  // 5 時報（チャイム 1 回 = 緑・3 回 = 赤）: 時計の針が回ってチャイム
  S.register('timeSignal', async function (s, x) {
    var d = x.mk(lcd(), 'f5-clock c' + (s.color | 0), '<i class="hand"></i><i class="hand m"></i>');
    gone(d, 900 + (s.chimes | 0) * 380 + 500);
    await x.sleep(800);
    for (var i = 0; i < Math.max(1, s.chimes | 0); i++) { snd('notif', { pitch: i === 2 ? 5 : 0 }); restart(d, 'ring', 300); await x.sleep(380); }
  });
  // 6 モブの会話（赤）: 背景の 2 人がヒソヒソ
  S.register('mobTalk', function (s, x) {
    var d = x.mk(lcd(), 'f5-mobs c' + (s.color | 0), '<span class="m l">🧑<b>ヒソヒソ</b></span><span class="m r">👩<b>ヒソヒソ</b></span>');
    gone(d, 2000);
    return x.sleep(700);
  });
  // 7 期待度メーター（25・50% 赤・80% 金・100% 虹 = 当たりのときだけ）: 伸びて止まる
  S.register('expectMeter', async function (s, x) {
    var pct = [25, 50, 80, 100].indexOf(s.pct) >= 0 ? s.pct : 25;
    var d = x.mk(lcd(), 'f5-meter c' + (s.color | 0) + (pct === 100 ? ' max' : ''), '<div class="bar"><i></i></div><b>0%</b>');
    var bar = d.querySelector('i'), lbl = d.querySelector('b');
    await x.sleep(60);
    bar.style.transform = 'scaleX(' + (pct / 100) + ')';
    for (var v = 0; v <= pct; v += 5) { lbl.textContent = v + '%'; if (v % 25 === 0) snd('stepup', { step: Math.min(5, 1 + v / 25), volume: 0.5 }); await x.sleep(28); }
    if (pct >= 80) { burst(lcd(), Math.min(5, s.color | 0)); shake(pct === 100); }
    if (pct === 100) confetti(lcd(), 24, true);
    await x.sleep(pct >= 80 ? 900 : 500);
    d.classList.add('out'); gone(d, 300);
  });
  // 8 試験会場ステージ（金）: 背景が試験会場になり、試験開始のチャイム
  // 背景は #lcd の直下（液晶の中身の下・z-index:-1）。このゲームの間だけ（reset で消す）
  S.register('examStage', async function (s, x) {
    var l = $('#lcd'); if (!l) return;
    var old = l.querySelector('.f5-exam'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'f5-exam';
    d.innerHTML = '<i class="board"></i><i class="desks"></i><i class="clock"></i>';
    l.insertBefore(d, l.firstChild);
    snd('notif', { pitch: 0 }); await x.sleep(300); snd('notif', { pitch: -3 }); await x.sleep(300); snd('notif', { pitch: 2 });
    restart(d, 'go', 900);
    await x.sleep(900);
  });
  // 9 合格発表（見つからない = 金・見つかる = 虹 = 当たりのときだけ）: 掲示板で自分の受験番号を探す
  S.register('passBoard', async function (s, x) {
    var mine = 100 + Math.floor(Math.random() * 800), nums = [];
    for (var i = 0; i < 12; i++) nums.push(mine - 40 + i * 7 + (i > 5 ? 3 : 0));
    var at = s.found ? 7 : -1;
    if (at >= 0) nums[at] = mine; else nums = nums.map(function (n) { return n === mine ? n + 1 : n; });
    var d = x.mk(cab(), 'f5-board c' + (s.color | 0), '<div class="me">' + mine + '</div><div class="grid">' +
      nums.map(function (n) { return '<i>' + n + '</i>'; }).join('') + '</div>');
    var cells = d.querySelectorAll('.grid i');
    snd('page');
    await x.sleep(500);
    for (var k = 0; k < cells.length; k++) { cells[k].classList.add('look'); snd('pencil'); await x.sleep(110); cells[k].classList.remove('look'); }
    if (at >= 0) {
      cells[at].classList.add('hit'); snd('kyuin'); shake(true); confetti(cab(), 36, true);
      await x.sleep(1300);
    } else { d.classList.add('none'); await x.sleep(700); }
    d.classList.add('out'); gone(d, 300);
  });
  // 10 台が逆さま（虹・当たりのときだけ）: 台全体が回って上下逆さま → 戻って確定。transform だけなので台の大きさ・配置は変わらない
  S.register('cabinetFlip', async function (s, x) {
    var c = $('#cab');
    anim(c, [{ transform: 'none' }, { transform: 'rotate(180deg)', offset: 0.3 }, { transform: 'rotate(180deg)', offset: 0.65 }, { transform: 'rotate(360deg)' }],
         2200, { easing: 'cubic-bezier(.5,0,.3,1)' });
    await x.sleep(1450);
    snd('gako');
    await x.sleep(750);
    burst(cab(), 5);
  });

  // ════ §12 ════
  // 1 リールの照明のちらつき（白）
  S.register('reelFlicker', function (s, x) { var d = over(x, $('#reels'), 'f5-flick'); gone(d, 600); return x.sleep(300); });
  // 2 鼻歌（♪ 1 つ = 白・2 つ = 青）
  S.register('humming', function (s, x) { nearAva(x, 'f5-hum c' + (s.color | 0), (s.n | 0) >= 2 ? '<i>♪</i><i>♪</i>' : '<i>♪</i>', 1600); return x.sleep(400); });
  // 3 消しゴムのカス（青）
  S.register('eraserBits', function (s, x) { var d = x.mk(lcd(), 'f5-bits c1'); sprinkle(d, 10, '•', 500); gone(d, 1800); return x.sleep(400); });
  // 4 付箋（黄 = 青・ピンク = 緑・赤 = 赤。重なるほど熱い）: ゲームの終わりまで残す
  S.register('stickyNote', async function (s, x) {
    var d = x.mk(lcd(), 'f5-notes keep');
    var list = (s.notes && s.notes.length ? s.notes : [s.color | 0]).map(function (n) { return Math.max(1, Math.min(3, n | 0)); });
    for (var i = 0; i < list.length; i++) {
      var n = document.createElement('i'); n.className = 'n' + list[i]; n.style.setProperty('--r', ((i % 2 ? 1 : -1) * (4 + i * 3)) + 'deg'); d.appendChild(n);
      snd('page', { volume: 0.5 }); await x.sleep(260);
    }
  });
  // 5 カメラのズーム（緑）: 液晶のカメラがアバターの顔に寄る
  S.register('cameraZoom', async function (s, x) {
    var a = ava(); if (!a) return;
    var v = x.mk(lcd(), 'f5-vignette'); gone(v, 1300);
    anim(a, [{ transform: 'none' }, { transform: 'scale(2.3)', offset: 0.35 }, { transform: 'scale(2.3)', offset: 0.75 }, { transform: 'none' }], 1300, { easing: 'ease-in-out' });
    await x.sleep(900);
  });
  // 6 予言カード（星・月 = 赤・太陽 = 金）: 裏返しのカードがめくれる
  S.register('omenCard', async function (s, x) {
    var ic = { star: '★', moon: '☾', sun: '☀' }[s.card] || '★';
    var d = x.mk(lcd(), 'f5-card c' + (s.color | 0), '<div class="in"><i class="back"></i><i class="front">' + ic + '</i></div>');
    await x.sleep(450);
    d.classList.add('flip'); snd(s.card === 'sun' ? 'uwanose_big' : 'telop');
    if (s.card === 'sun') { burst(lcd(), 4); shake(false); }
    await x.sleep(s.card === 'sun' ? 1100 : 700);
    d.classList.add('out'); gone(d, 300);
  });
  // 7 落雷（1 回 = 赤・2 回 = 金）: 台に雷が落ちて画面が真っ白
  S.register('lightning', async function (s, x) {
    for (var i = 0; i < Math.max(1, Math.min(2, s.n | 0)); i++) {
      var b = x.mk(cab(), 'f5-bolt c' + (s.color | 0) + (i ? ' r' : '')); gone(b, 700);
      if (i) snd('thunder');
      shake(true);
      await x.sleep(650);
    }
  });
  // 8 「よくできました」スタンプ（金・花丸は虹 = 当たりのときだけ）
  S.register('stamp', async function (s, x) {
    var d = x.mk(cab(), 'f5-stamp c' + (s.color | 0) + (s.hanamaru ? ' hana' : ''), '<div class="st"><b>よくできました</b>' + (s.hanamaru ? '<i class="maru"></i>' : '') + '</div>');
    await x.sleep(380);
    snd('push_press'); shake(!!s.hanamaru); burst(cab(), s.hanamaru ? 5 : 4);
    if (s.hanamaru) { snd('kyuin'); confetti(cab(), 36, true); }
    await x.sleep(s.hanamaru ? 1400 : 1000);
    d.classList.add('out'); gone(d, 300);
  });
  // 9 停止ボタンの合体（金）: 3 つの停止ボタンが 1 つにつながって光る。押すと 3 リールが続けて止まる（slot.js の mergeStop）。次のレバーで戻る
  S.register('stopMerge', function (s, x) { var c = $('#cab'); if (c) { c.classList.add('f5-merge'); restart(c.querySelector('.ctrl'), 'f5-mergein', 600); } return x.sleep(300); });
  S.on('reset', function () { var c = $('#cab'); if (c) c.classList.remove('f5-merge'); });
  // 10 全部7（虹・当たりのときだけ）: 一瞬リールの図柄がすべて 7 に見える（上に重ねるだけ。出目は本当の結果のまま）
  S.register('allSeven', async function (s, x) {
    var reels = Array.prototype.slice.call(document.querySelectorAll('#reels .reel'));
    var ds = reels.map(function (r) { return over(x, r, 'f5-all7', '<b>7</b><b>7</b><b>7</b>'); });
    snd('seven_get'); burst(cab(), 5);
    await x.sleep(800);
    ds.forEach(function (d) { if (d) { d.classList.add('out'); gone(d, 250); } });
    await x.sleep(250);
  });

})();
