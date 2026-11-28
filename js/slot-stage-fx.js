// スロットの演出の部品（第3弾）。js/slot-stage.js に register / on で足す。
// 引き戻しゾーンの帯・再チャレンジ・決定フェーズ延長・筐体ランプ・ボタン色変化・図柄変化・リーチ目・乱入・プレミア。
// 色（熱さ）の規則は同じ（.c0〜.c5）。待ちは x.sleep（n 倍速で縮む）、CSS は calc(ms / var(--slot-speed, 1))。
(function () {
  var S = window.SlotStage, U = S._;
  var $ = U.$, esc = U.esc, gone = U.gone, snd = U.snd, shake = U.shake, burst = U.burst, confetti = U.confetti;
  function lcd() { return U.layer('lcd'); }
  function cab() { return U.layer('cab'); }
  function spd() { return window.slotSpeed || 1; }
  var COLORS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'];

  // ── 筐体ランプ: 筐体の左右のランプ。ふだんは静かに光り（AT 中は琥珀）、演出の色に合わせて上がる ──
  //   青 = ゆっくり、緑 = 脈打つ、赤 = 流れる（チェイス）、金 = 点滅、虹 = 全部が虹色。ゲームごと（レバー）に戻る。
  //   色はステップの色（= 熱さ以下）か、確定演出（当たりのときだけ）なので、ランプも熱さに正直
  var lampEl = null, lampLv = 0;
  function lamps() {
    var c = $('#cab');
    if (!c) return null;
    if (lampEl && c.contains(lampEl)) return lampEl;
    lampEl = document.createElement('div');
    lampEl.className = 'cab-lamps lp-idle';
    lampEl.setAttribute('aria-hidden', 'true');
    var h = '';
    ['l', 'r'].forEach(function (side) {
      h += '<div class="lp-col ' + side + '">';
      for (var i = 0; i < 9; i++) h += '<i style="--i:' + i + '"></i>';
      h += '</div>';
    });
    lampEl.innerHTML = h;
    c.appendChild(lampEl);
    return lampEl;
  }
  function setLamp(lv) {
    var el = lamps();
    if (!el) return;
    lampLv = lv;
    var at = $('#cab').classList.contains('at-on');
    el.className = 'cab-lamps ' + (lv >= 1 ? 'lp-c' + lv : at ? 'lp-at' : 'lp-idle') + (dark ? ' lp-dark' : '');
  }
  var dark = false;
  function raise(lv) { if (lv > lampLv) { if (dark) { lampLv = Math.min(5, lv); return; } setLamp(Math.min(5, lv)); } }
  // 確定演出（当たりのときだけ）はランプを虹に
  var RAINBOW = { rainbow: 1, revive: 1, kyuin: 1, premium: 1, reversal777: 1, retry: 1, reachMe: 0 };
  S.on('step', function (s) {
    if (RAINBOW[s.type]) raise(5);
    else if ((s.color | 0) >= 1 && s.type !== 'counter') raise(s.color | 0);
  });
  S.on('reset', function () {
    setLamp(0);
    // ボタン色変化を戻す
    Array.prototype.forEach.call(document.querySelectorAll('.bt-tint'), function (b) {
      b.classList.remove('bt-tint'); COLORS.forEach(function (c) { b.classList.remove(c); });
    });
  });

  // ── ボタン色変化（レバーで点く）: 停止ボタンとレバーが熱さの色に ──
  S.register('btnTint', function (s, x) {
    var c = Math.max(0, Math.min(5, s.color | 0));
    Array.prototype.forEach.call(document.querySelectorAll('.ctrl .stop, #lever'), function (b) {
      COLORS.forEach(function (k) { b.classList.remove(k); });
      b.classList.add('bt-tint', 'c' + c);
    });
    snd('lever_special', { volume: 0.5 });
    return x.sleep(0);
  }, true);

  // ── 図柄変化: 止まっているリールに見えているベル・7 が一瞬 金（赤のときは赤金）に光る（見た目だけ） ──
  S.register('symGold', async function (s, x) {
    var c = Math.min(4, Math.max(3, s.color | 0)), hit = [];
    Array.prototype.forEach.call(document.querySelectorAll('#reels .reel'), function (reel) {
      var strip = reel.querySelector('.strip');
      if (!strip || strip.classList.contains('spinning')) return;
      var rr = reel.getBoundingClientRect();
      Array.prototype.forEach.call(reel.querySelectorAll('.sym'), function (sym) {
        if (!(sym.classList.contains('s7') || sym.textContent === '🔔')) return;
        var r = sym.getBoundingClientRect();
        if (r.top >= rr.top - 2 && r.bottom <= rr.bottom + 2) hit.push(sym);
      });
    });
    if (!hit.length) return;
    hit.forEach(function (sym) { sym.classList.add('gsym', 'g' + c); });
    snd('seven_get', { volume: 0.3, pitch: 7 });
    setTimeout(function () { hit.forEach(function (sym) { sym.classList.remove('gsym', 'g3', 'g4'); }); }, 1100 / spd());
    await x.sleep(400);
  }, true);

  // ── リーチ目（確定目）: 当たらない特別な並び（7-BAR-7 など）のラインがうっすら光る。文字は出さない ──
  S.register('reachMe', function (s, x) {
    if (s.line == null) return x.sleep(0);
    var ln = document.querySelectorAll('#paylines line')[s.line];
    if (ln) { ln.classList.add('reach'); setTimeout(function () { ln.classList.remove('reach'); }, 2200 / spd()); }
    return x.sleep(0);
  });

  // ── 引き戻しゾーンの帯（ゲームの終わりまで残す）。最後のゲームは LAST ──
  S.register('hikiBand', async function (s, x) {
    var old = lcd().querySelector('.hikiband'); if (old) old.remove();
    x.mk(lcd(), 'hikiband keep' + (s.last ? ' last' : ''), s.last ? '引き戻しゾーン <b>LAST</b>' : '引き戻しゾーン');
    await x.sleep(350);
  });

  // ── 再チャレンジ: 「あと N 個…」で終わったように見せて、割れて「もう一回！！」。メーターを 0 に戻す ──
  S.register('retry', async function (s, x) {
    var d = x.mk(cab(), 'retry-ov', '<div class="r1">あと ' + (s.remain | 0) + ' 個…</div>');
    await x.sleep(900);
    d.innerHTML = '<div class="crack">……</div>';
    await x.sleep(450);
    d.innerHTML = '<div class="r2">' + esc(s.text || 'もう一回！') + '！</div><div class="r3">再チャレンジ</div>';
    d.classList.add('go');
    shake(true); confetti(cab(), 36, true); burst(cab(), 5);
    snd('continue');
    if (window.SlotView && window.SlotView.resetMeter) window.SlotView.resetMeter();
    await x.sleep(1400);
    d.classList.add('out'); gone(d, 300);
  });

  // ── 決定フェーズ延長: 「延長！ +5G」 ──
  S.register('extend', async function (s, x) {
    var d = x.mk(cab(), 'extend-ov', '<div class="e1">' + esc(s.text || '延長！') + '</div><div class="e2">+' + (s.games | 0) +
      '<small>G</small></div><div class="e3">決定フェーズ 延長</div>');
    shake(false); burst(cab(), 4);
    await x.sleep(1500);
    d.classList.add('out'); gone(d, 300);
  });

  // ── 乱入: 速報・ランキングの誰かが飛び込んで「おめでとう」 ──
  S.register('intrude', async function (s, x) {
    var info = (U.cfg.rivalInfo && U.cfg.rivalInfo()) || {};
    var d = x.mk(cab(), 'intrude', '<div class="ia">' + esc(info.avatar || '👑') + '</div>' +
      '<div class="ib">' + (info.name ? '<b>' + esc(info.name) + '</b>' : '') + esc(s.text || 'おめでとう！！') + '</div>');
    await x.sleep(1400);
    d.classList.add('out'); gone(d, 300);
  });

  // ── ボーナスタイム（継続確定後・10G まで。超えた 7 は 1 個 +NG）──
  S.register('bonusStart', async function (s, x) {
    var d = x.mk(cab(), 'bonus-ov', '<div class="b1">' + esc(s.text || '継続確定！') + '</div><div class="b2">BONUS TIME</div>' +
      '<div class="b3">' + ((s.games | 0) > 0 ? 'いきなり <b>+' + (s.games | 0) + 'G</b>！' : '7 を集めるたび AT に上乗せ！') + '</div>');
    shake(true); burst(cab(), 4); confetti(cab(), 30, false);
    await x.sleep(1800);
    d.classList.add('out'); gone(d, 300);
  });
  // ボーナスの 7: リールに見えている 7 がボーナスカウンター（液晶の下段）へ飛び、「+NG」になって数字が増える
  S.register('bonusSeven', async function (s, x) {
    var ctr = $('#lcd-sub .bonus'), fly = U.layer('fly');
    var t = (ctr || $('#lcd')).getBoundingClientRect(), n = Math.max(1, s.count | 0), per = Math.round((s.games | 0) / n);
    var srcs = [];
    Array.prototype.forEach.call(document.querySelectorAll('#reels .reel'), function (reel) {
      var rr = reel.getBoundingClientRect();
      Array.prototype.forEach.call(reel.querySelectorAll('.sym.s7'), function (sym) {
        var r = sym.getBoundingClientRect();
        if (r.top >= rr.top - 2 && r.bottom <= rr.bottom + 2) srcs.push(r);
      });
    });
    if (!srcs.length) srcs.push($('#reels').getBoundingClientRect());
    for (var k = 0; k < n; k++) {
      var r = srcs[Math.min(k, srcs.length - 1)], f = x.mk(fly, 'fly7 c4', '7');
      var sx = r.left + r.width / 2, sy = r.top + r.height / 2;
      f.style.left = sx + 'px'; f.style.top = sy + 'px';
      f.style.setProperty('--dx', (t.left + t.width / 2 - sx) + 'px');
      f.style.setProperty('--dy', (t.top + t.height / 2 - sy) + 'px');
      gone(f, 760);
      await x.sleep(700);
      var cur = ctr ? parseInt(ctr.textContent.replace(/[^0-9]/g, ''), 10) || 0 : 0;
      if (ctr) { ctr.textContent = '+' + (cur + per); U.restart(ctr, 'pop', 400); }
      var p = x.mk(lcd(), 'bonus-pop', '+' + per + 'G');
      gone(p, 900);
      snd('uwanose_small');
    }
    await x.sleep(300);
  });
  S.register('bonusEnd', async function (s, x) {
    var d = x.mk(cab(), 'bonus-ov end', '<div class="b2">BONUS</div><div class="b4">+' + (s.games | 0) + '<small>G</small></div>' +
      '<div class="b3">' + ((s.games | 0) > 0 ? '7 × ' + (s.extra | 0) + ' 個ぶん AT に上乗せ！' : 'ボーナスなし…次の決定フェーズへ') + '</div>');
    if ((s.games | 0) > 0) { shake(false); confetti(cab(), 24, false); }
    await x.sleep(1700);
    d.classList.add('out'); gone(d, 300);
  });

  // ── 上乗せを 7-7-7 で見せる: 揃ったラインが光り「7揃い！ +NG」 ──
  S.register('sevenLineUwanose', async function (s, x) {
    var d = x.mk(cab(), 'seven-uw c' + Math.max(3, s.color | 0), '<div class="s7">7 7 7</div><div class="t">7揃い！</div><div class="n">+' + (s.amount | 0) + '<small>G</small></div>');
    shake(true); burst(cab(), Math.max(4, s.color | 0)); confetti(cab(), 30, (s.color | 0) >= 5);
    await x.sleep(1500);
    d.classList.add('out'); gone(d, 300);
  });

  // ── 決定フェーズの小さな上乗せ: 「+NG」が液晶の合計G へ軽く飛ぶ（止めない） ──
  S.register('smallUp', async function (s, x) {
    var big = $('#lcd-msg .big'), l = $('#lcd');
    var d = x.mk(lcd(), 'small-up', '+' + (s.amount | 0) + '<small>G</small>');
    if (big && l) {
      var rb = big.getBoundingClientRect(), rl = l.getBoundingClientRect();
      d.style.setProperty('--tx', Math.round(rb.left + rb.width / 2 - rl.left - rl.width / 2) + 'px');
      d.style.setProperty('--ty', Math.round(rb.top + rb.height / 2 - rl.top - rl.height * 0.8) + 'px');
    }
    gone(d, 750);
    await x.sleep(700);
  });

  // ── サプライズナビ（通常時・前兆）: 「ナビ発生!?」・ナビの ①②③ が光る ──
  S.register('surpriseNavi', async function (s, x) {
    var d = x.mk(lcd(), 'snavi', '<b>ナビ発生!?</b>');
    var marks = $('#navi-marks');
    if (marks) { marks.classList.add('surprise'); setTimeout(function () { marks.classList.remove('surprise'); }, 1600 / spd()); }
    for (var k = 0; k < 3; k++) { snd('navi', { pitch: k }); await x.sleep(110); }
    await x.sleep(700);
    d.classList.add('out'); gone(d, 300);
  });

  // ── 違和感・矛盾の演出 ──
  // 3. テロップの書き換え: 「残念…」が文字化けのように一瞬 flash（「確定」）に化けて戻る
  S.register('telopGlitch', async function (s, x) {
    var d = x.mk(lcd(), 'telop c0 glitch', '<span>' + esc(s.text || '残念…') + '</span>');
    var sp = d.querySelector('span');
    await x.sleep(650);
    sp.textContent = s.flash || '確定'; d.classList.add('flip'); snd('reel_stop_special', { volume: 0.5 });
    await x.sleep(140);
    sp.textContent = s.text || '残念…'; d.classList.remove('flip');
    await x.sleep(700);
    d.remove();
  });
  // 4. 無音停止: 止めたリールの上に小さく「♪×」
  S.register('silentStop', function (s, x) {
    var reel = document.querySelectorAll('#reels .reel')[s.reel | 0];
    if (reel) { var m = mk(reel, 'mute-mark', '♪×'); gone(m, 1500); }
    return x.sleep(0);
  });
  // 6. ランプの裏切り: 熱い演出の途中で筐体ランプが真っ暗になる（少しして戻る）／何も起きていないのにランプだけ金（色はフックが上げる）
  S.register('lampDark', async function (s, x) {
    var el = lamps(); if (!el) return;
    dark = true; el.classList.add('lp-dark');
    await sleepRaw(1200);
    dark = false; el.classList.remove('lp-dark'); setLamp(lampLv);
  });
  S.register('lampOnly', function (s, x) { return x.sleep(0); });
  // 10. 溢れたメーター: 一瞬だけメーターが満タンに見える
  S.register('meterOverflow', async function (s, x) {
    var m = $('#lcd-meter'); if (!m || m.hidden) return;
    m.classList.add('overflow');
    await x.sleep(450);
    m.classList.remove('overflow');
  });
  // 5. ナビ消失: ①②③ の代わりに「？？？」
  S.register('naviHidden', function (s, x) {
    Array.prototype.forEach.call(document.querySelectorAll('#navi-marks span'), function (sp) { sp.textContent = '？'; sp.className = 'next hid'; });
    if (window.SlotView) window.SlotView.setHint('<span class="hint">ナビが…消えた！？</span>');
    return x.sleep(200);
  });
  function sleepRaw(ms) { return new Promise(function (r) { setTimeout(r, ms / spd()); }); }

  // ── リプレイ: 払い出しはなく次のゲームが無料。そろったラインに「REPLAY」（メダルへは飛ばさない） ──
  S.register('replayPop', function (s, x) {
    var ln = s.line != null && s.line >= 0 ? document.querySelectorAll('#paylines line')[s.line] : null;
    var r = (ln || $('#reels')).getBoundingClientRect();
    var d = mk(U.layer('fly'), 'replaypop', 'REPLAY<small>次のゲームは無料</small>');
    d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + r.height / 2) + 'px';
    gone(d, 1100);
    return x.sleep(0);
  });
  function mk(p, c, h) { return U.mk(p, c, h); }

  // ── 温め:初めて出す演出は 文字（大きい絵文字）の描画・スタイル計算で 1 回目だけ重くなる（カクつき）。
  //    台に入ってすぐ、見えない（opacity .01）部品を一度だけ描いて捨てておく ──
  function prewarm() {
    var l = $('#lcd');
    if (!l || !l.offsetParent) return false;
    var av = esc(U.cfg.avatar()), rv = esc(U.cfg.rival());
    var w = U.mk(l, 'stg-warm',
      '<div class="stepup">' + [1, 2, 3, 4, 5].map(function (k) { return '<i class="on c' + [0, 1, 1, 2, 3, 4][k] + '">' + k + '</i>'; }).join('') + '</div>' +
      '<div class="cutin c4 n1"><div class="band"></div><div class="ch">' + av + '</div><div class="lbl">CUT IN ×3!!</div></div>' +
      '<div class="cutin c3 n2"><div class="ch">' + av + '</div></div><div class="cutin c5 n3"><div class="ch">' + rv + '</div></div>' +
      '<div class="telop c4"><span>激アツ！！大チャンス！！ チャンス！ ？？</span></div><div class="telop c5"><span>AT確定！！継続！CZ突入！</span></div>' +
      '<div class="roul7 hot"><span class="r7">7</span><span class="rx">×</span><b>？0123</b></div>' +
      '<div class="rainbow-ov"><div class="rt">AT確定！！ 継続！ 引き戻し！ CZ成功！</div></div>' +
      '<div class="serif c3"><span class="who">' + av + '</span><span class="bub">これは来る！！</span></div>' +
      '<div class="uwanose sz-l c4"><div class="uw-num">+1234567890<small>G</small></div></div>');
    requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(function () { w.remove(); }, 300); }); });
    return true;
  }
  (function tryWarm(n) {
    if (prewarm() || n > 40) return;
    setTimeout(function () { tryWarm(n + 1); }, 500);   // 台の画面が出るまで待つ
  })(0);

  // ── プレミア（AT 当選の約1/50）: 自分のアバターが金色・ランプが全部虹・専用のジングル ──
  S.register('premium', async function (s, x) {
    setLamp(5);
    var ava = $('#lcd-ava');
    if (ava) ava.classList.add('gold-ava');
    var d = x.mk(cab(), 'premium-ov', '<div class="pa">' + esc(U.cfg.avatar()) + '</div><div class="pt">' + esc(s.text || 'PREMIUM') +
      '</div><div class="ps">プレミア演出！！</div>');
    shake(true); confetti(cab(), 60, false); confetti(cab(), 40, true);
    await x.sleep(2600);
    d.classList.add('out'); gone(d, 300);
  });
})();
