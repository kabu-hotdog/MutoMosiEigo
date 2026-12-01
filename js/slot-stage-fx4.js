// スロットの演出の部品（仕様 8・9 の追加演出・先読みカウントダウン）。js/slot-stage.js に register で足す。
// シナリオは js/slot-scenario-fx4.js。色（熱さ）は .c0〜.c5、待ちは x.sleep（n 倍速）、CSS は calc(ms / var(--slot-speed, 1))。
// 説明の文字は出さない（黒板・通知・答案の中身は演出の絵の一部）。他人の名前・アバターは esc する。
(function () {
  var S = window.SlotStage, U = S._;
  var $ = U.$, esc = U.esc, gone = U.gone, snd = U.snd, shake = U.shake, burst = U.burst, confetti = U.confetti;
  function lcd() { return U.layer('lcd'); }
  function cab() { return U.layer('cab'); }
  function fly() { return U.layer('fly'); }
  function spd() { return window.slotSpeed || 1; }
  function cfg() { return U.cfg; }
  function restart(el, cls, ms) { if (el) U.restart(el, cls, ms); }
  function rect(el) { return el ? el.getBoundingClientRect() : null; }
  // 画面全体の層に、ある要素の上に重ねて置く
  function over(x, el, cls, html) {
    var r = rect(el); if (!r) return null;
    var d = x.mk(fly(), cls, html);
    d.style.left = r.left + 'px'; d.style.top = r.top + 'px'; d.style.width = r.width + 'px'; d.style.height = r.height + 'px';
    return d;
  }

  // ── 8-1 アバターのしぐさ（白）: あくび・まばたき・こちらを見る ──
  S.register('avatarAct', function (s, x) {
    var a = $('#lcd-ava'); if (!a || a.classList.contains('vs')) return x.sleep(0);
    restart(a, 'act-' + (['yawn', 'blink', 'look'].indexOf(s.act) >= 0 ? s.act : 'blink'), 1300);
    return x.sleep(400);
  });
  // ── 8-2 背景の小物: 昼 = 鳥、夕 = 風船、夜 = 流れ星（流れ星だけ青〜緑） ──
  S.register('bgProp', function (s, x) {
    var k = ['bird', 'balloon', 'star'].indexOf(s.kind) >= 0 ? s.kind : 'bird';
    var d = x.mk(lcd(), 'bgprop k-' + k + ' c' + (s.color | 0), k === 'bird' ? '🐦' : k === 'balloon' ? '🎈' : '<i></i>');
    gone(d, k === 'balloon' ? 2600 : 1800);
    if (k === 'star' && (s.color | 0) >= 1) snd('stepup', { step: 5, volume: 0.25 });
    return x.sleep(300);
  });
  // ── 8-3 コイン音予告（青）: レバーの瞬間に「チャリン」（音は step.sound）。レバーの根元がきらっと光る ──
  S.register('coinSound', function (s, x) {
    var lv = $('#lever'); if (lv) restart(lv, 'coin-glint', 700);
    return x.sleep(0);
  });
  // ── 8-4 アバターのジャンプ（1 回 = 青・2 回 = 緑） ──
  S.register('avatarJump', async function (s, x) {
    var a = $('#lcd-ava'); if (!a) return;
    for (var k = 0; k < Math.max(1, Math.min(2, s.n | 0)); k++) { restart(a, 'jump', 520); snd('navi', { pitch: k, volume: 0.35 }); await x.sleep(560); }
  });
  // ── 8-5 先読みカウントダウン（cue.countdown）: レバーで数字が液晶の真ん中に大きく出て、隅のバッジへ飛ぶ。
  //    5・4 白→黄 / 3 黄 / 2 橙 / 1 赤（減るほど光が強く、鼓動が速い）。0 は画面が光って「0」がはじけ、バッジは消える
  //    （何が起きるかは次の演出しだい）。大きい数字の間（約1秒）は停止できない（シナリオで block）。要素は x.mk で作らず（次のタイミングで消されない）、
  //    動きは CSS（n 倍速）・片付けは gone。バッジは .keep でゲームの終わりまで残り、次のレバーで作り直す。
  S.register('countdown', function (s, x) {
    var L = lcd(), n = Math.max(0, s.n | 0), cls = 'n' + Math.min(5, n);
    Array.prototype.forEach.call(L.querySelectorAll('.cdown,.cdbig,.cdwave'), function (d) { d.remove(); });
    snd(s.sound || (n === 0 ? 'countdown_zero' : 'countdown'), { n: n });
    var big = U.mk(L, 'cdbig ' + cls, '<b>' + n + '</b>');
    if (n === 0) {
      var f = U.mk(L, 'flash c0'); gone(f, 500);
      var w = U.mk(L, 'cdwave'); gone(w, 1200);
      var w2 = U.mk(L, 'cdwave w2'); gone(w2, 1350);
      gone(big, 1150);
      return x.sleep(900);                   // 大きい数字（はじけるまで）の間は停止できない（block）
    }
    var badge = U.mk(L, 'cdown keep ' + cls, '<b>' + n + '</b>');
    // 大きい数字の飛ぶ先 = バッジの位置（液晶の中の相対位置）
    var lr = rect(L), br = rect(badge);
    if (lr && br) {
      big.style.setProperty('--dx', Math.round(br.left + br.width / 2 - (lr.left + lr.width / 2)) + 'px');
      big.style.setProperty('--dy', Math.round(br.top + br.height / 2 - (lr.top + lr.height / 2)) + 'px');
    }
    gone(big, 1100);
    return x.sleep(1000);                    // 大きい数字がバッジへ飛ぶまでは停止できない（block）。バッジは止めない
  }, true);
  // ── 8-6 群れ予告（赤・人数が多いほど熱い）: ホールの他の人のアバターが大群で走り抜ける ──
  S.register('herd', async function (s, x) {
    var n = Math.max(3, Math.min(18, s.n | 0)), box = x.mk(lcd(), 'herd c' + (s.color | 0));
    for (var i = 0; i < n; i++) {
      var r = document.createElement('i');
      r.textContent = cfg().rival();                   // textContent なので esc 不要
      r.style.bottom = (4 + (i % 4) * 14) + 'px';
      r.style.animationDelay = 'calc(' + (i * 70 + Math.floor(Math.random() * 60)) + 'ms / var(--slot-speed, 1))';
      box.appendChild(r);
    }
    gone(box, 1500 + n * 70);
    if ((s.color | 0) >= 4) shake(false);
    await x.sleep(s.hold ? 1100 + n * 70 : 900);   // 金の群れ（hold）は走り抜けるまで停止できない
  });
  // ── 8-7 液晶のひび割れ（赤・割れたら金）: 停止ごとにひびが広がる（.keep）。3 で割れて金に光る ──
  var CRACK = '<svg viewBox="0 0 100 60" preserveAspectRatio="none"><path class="p1" d="M52 30 L44 18 L46 8 M52 30 L63 22 L72 24 M52 30 L49 42"/>' +
    '<path class="p2" d="M44 18 L30 12 L18 16 M72 24 L86 14 L96 18 M49 42 L40 52 L28 56 M52 30 L66 40 L80 50 L94 52 M46 8 L42 0"/></svg>';
  S.register('lcdCrack', async function (s, x) {
    var d = lcd().querySelector('.crack');
    if (!d) d = x.mk(lcd(), 'crack keep', CRACK);
    var ph = s.phase | 0;
    d.className = 'crack keep ph' + Math.min(2, ph);
    restart(lcd(), 'hitjolt', 160);
    if (ph >= 3) {
      d.classList.add('broken');
      var sh = x.mk(lcd(), 'shards', new Array(14).join('<i></i>'));
      Array.prototype.forEach.call(sh.querySelectorAll('i'), function (i, k) {
        i.style.setProperty('--dx', Math.round(Math.cos(k * 0.9) * (60 + k * 6)) + 'px');
        i.style.setProperty('--dy', Math.round(Math.sin(k * 0.9) * (40 + k * 4)) + 'px');
      });
      gone(sh, 900);
      var f = x.mk(lcd(), 'flash c4'); gone(f, 500);
      burst(lcd(), 4); shake(true);
      await x.sleep(700);
      d.remove();
    } else await x.sleep(250);
  });
  // ── 8-8 役物落下（金・半分で止まると赤のガセ）: 台の上から大きなエンブレムが落ちてくる ──
  S.register('gimmickDrop', async function (s, x) {
    var d = x.mk(cab(), 'gimmick ' + (s.full ? 'full' : 'half') + ' c' + (s.color | 0), '<div class="gm"><b>★</b></div>');
    if (s.full) {
      await x.sleep(560); shake(true); burst(cab(), 4); snd('gako');
      await x.sleep(900);
    } else {
      await x.sleep(520); snd('reel_stop_special'); await x.sleep(700);
    }
    d.classList.add('up'); gone(d, 500);
    await x.sleep(300);
  });
  // ── 8-9 全停止後のリール再回転（金）: リールがゆっくり回り、同じ出目に止まり直す（役と矛盾しない） ──
  S.register('reelRespin', async function (s, x) {
    var strips = Array.prototype.slice.call(document.querySelectorAll('#reels .strip'));
    var len = window.SlotReels && window.SlotReels.STRIPS ? window.SlotReels.STRIPS[0].length : 21, H = 52;
    snd('freeze', { volume: 0.4 });
    var waits = strips.map(function (el, i) {
      var cur = el.style.transform, m = /-?[0-9.]+/.exec(cur || ''), y = m ? parseFloat(m[0]) : 0;
      var n = window.SlotReels && window.SlotReels.STRIPS ? window.SlotReels.STRIPS[i].length : len;
      try {
        var an = el.animate([{ transform: 'translateY(' + (y + n * H) + 'px)' }, { transform: 'translateY(' + y + 'px)' }],
                            { duration: (1100 + i * 450) / spd(), easing: 'cubic-bezier(.2,.6,.3,1)' });
        return new Promise(function (r) { an.onfinish = function () { snd('reel_stop'); r(); }; an.oncancel = r; });
      } catch (e) { return Promise.resolve(); }
    });
    $('#reels').classList.add('respin');
    try { await Promise.race([Promise.all(waits), x.sleep(2600)]); await x.sleep(250); }
    finally { $('#reels').classList.remove('respin'); }
  });
  // ── 8-10 時間停止（虹・当たりのときだけ）: 画面が止まってモノクロ → 沈黙 → 砕けて確定 ──
  S.register('timeStop', async function (s, x) {
    var c = $('#cab');
    c.classList.add('tstop');
    var d = x.mk(cab(), 'tstop-ov', '<div class="tsc"></div>');
    try {
      await x.sleep(1700);
      d.classList.add('crack'); snd('crack');
      await x.sleep(450);
      c.classList.remove('tstop');
      d.classList.add('break'); snd('shatter');
      shake(true); burst(cab(), 5); confetti(cab(), 40, true);
      await x.sleep(650);
    } finally { c.classList.remove('tstop'); d.remove(); }
  });

  // ── 9-1 リールの影（白）: 何かの影がリールの上を横切る ──
  S.register('reelShadow', function (s, x) {
    var d = over(x, $('#reels'), 'rshadow', '<i></i>');
    if (d) gone(d, 1300);
    return x.sleep(200);
  });
  // ── 9-2 天気の変化（白〜青・雷は緑）──
  S.register('weather', function (s, x) {
    var k = ['rain', 'snow', 'thunder'].indexOf(s.kind) >= 0 ? s.kind : 'rain';
    var box = x.mk(lcd(), 'wthr k-' + k + ' c' + (s.color | 0));
    for (var i = 0; i < (k === 'snow' ? 22 : 30); i++) {
      var p = document.createElement('i');
      p.style.left = (Math.random() * 100) + '%';
      p.style.animationDelay = 'calc(' + Math.floor(Math.random() * 1200) + 'ms / var(--slot-speed, 1))';
      box.appendChild(p);
    }
    if (k === 'thunder') { var b = x.mk(lcd(), 'bolt'); gone(b, 700); var f = x.mk(lcd(), 'flash c0'); gone(f, 400); }
    gone(box, 2600);
    return x.sleep(300);
  });
  // ── 9-3 鉛筆カチカチ（青） ──
  S.register('pencil', async function (s, x) {
    var d = x.mk(lcd(), 'pencil', '✏️');
    gone(d, 1300);
    for (var k = 0; k < 3; k++) { snd('pencil'); await x.sleep(180); }
  });
  // ── 9-4 黒板チョーク（青「がんばれ」・緑「来るぞ」・赤チョーク）。1 文字ずつ書く ──
  S.register('chalk', async function (s, x) {
    var d = x.mk(lcd(), 'chalk c' + (s.color | 0) + (s.red ? ' red' : ''), '<b></b>');
    var b = d.querySelector('b'), t = String(s.text || 'がんばれ');
    gone(d, 2200);
    for (var k = 0; k < t.length; k++) { b.textContent = t.slice(0, k + 1); snd('pencil', { volume: 0.4 }); await x.sleep(110); }
    await x.sleep(300);
  });
  // ── 9-5 宝箱予告（木 = 緑・銀 = 赤・金 = 金）: レバーで出て、第3停止で開く（緑はその場で開く）。空っぽ（ガセ）あり ──
  async function chestOpen(d, s, x) {
    d.classList.add('open'); snd(s.empty ? 'push_press' : 'uwanose_small');
    if (s.empty) { d.classList.add('empty'); var p = x.mk(d, 'puff'); gone(p, 700); }
    else { var l = x.mk(d, 'beam c' + (s.color | 0)); gone(l, 1200); burst(lcd(), s.color | 0); if ((s.color | 0) >= 4) shake(false); }
    await x.sleep(900);
  }
  S.register('treasure', async function (s, x) {
    var k = ['wood', 'silver', 'gold'].indexOf(s.chest) >= 0 ? s.chest : 'wood';
    var d = lcd().querySelector('.chest');
    if (s.phase !== 'open' || !d) {
      if (d) d.remove();
      d = x.mk(lcd(), 'chest keep k-' + k, '<i class="lid"></i><i class="box"></i>');
      await x.sleep(450);
    }
    if (s.phase === 'appear') return;
    await chestOpen(d, s, x);
    d.classList.add('out');
  });
  // ── 9-6 観戦者（赤・5 人で金）: 台の下に他の人のアバターが集まる（.keep） ──
  S.register('spectators', async function (s, x) {
    var old = cab().querySelector('.specs'); if (old) old.remove();
    var n = Math.max(1, Math.min(5, s.n | 0)), d = x.mk(cab(), 'specs keep c' + (s.color | 0));
    for (var i = 0; i < n; i++) {
      var a = document.createElement('i');
      a.textContent = cfg().rival();
      a.style.animationDelay = 'calc(' + (i * 160) + 'ms / var(--slot-speed, 1))';
      d.appendChild(a);
    }
    await x.sleep(300 + n * 160);
  });
  // ── 9-7 スマホ通知（赤・3 件で金）: 液晶にスマホの通知が「ピロン」 ──
  var NOTIF = ['見てるよ', 'がんばれ〜', '今どう？', 'そろそろ来る？', '応援してる'];
  S.register('phoneNotif', async function (s, x) {
    var n = Math.max(1, Math.min(3, s.n | 0)), box = x.mk(lcd(), 'notifs c' + (s.color | 0));
    gone(box, 1400 + n * 450);
    for (var i = 0; i < n; i++) {
      var info = (cfg().rivalInfo && cfg().rivalInfo()) || {};
      x.mk(box, 'notif', '<span class="ic">' + esc(info.avatar || '👑') + '</span><span class="tx"><b>' + esc(info.name || 'ホール') + '</b>' +
        esc(NOTIF[Math.floor(Math.random() * NOTIF.length)]) + '</span>');
      snd('notif', { pitch: i * 2 });
      await x.sleep(450);
    }
    await x.sleep(400);
  });
  // ── 9-8 テスト返却（60 点 = 赤・80 点 = 金・100 点 = 虹で当たりのときだけ）: 答案がめくられて点数 ──
  S.register('testReturn', async function (s, x) {
    var sc = [60, 80, 100].indexOf(s.score) >= 0 ? s.score : 60;
    var d = x.mk(cab(), 'tpaper s' + sc + ' c' + (s.color | 0), '<div class="pp"><div class="back"></div><div class="front"><b>' + sc + '</b><small>点</small>' +
      (sc === 100 ? '<i class="hana"></i>' : '') + '</div></div>');
    snd('page');
    await x.sleep(700);
    d.classList.add('flip'); snd(sc === 100 ? 'kyuin' : sc === 80 ? 'uwanose_big' : 'telop');
    if (sc >= 80) { shake(sc === 100); burst(cab(), sc === 100 ? 5 : 4); }
    if (sc === 100) confetti(cab(), 40, true);
    await x.sleep(1300);
    d.classList.add('out'); gone(d, 300);
  });
  // ── 9-9 楽曲変化（金）: 通常時に特別な BGM が流れ始める（このゲームの間。次の画面更新でいつもの BGM に戻る） ──
  S.register('specialBgm', function (s, x) {
    try { if (cfg().onBgm) cfg().onBgm('bgm_special'); } catch (e) { /* 音で止めない */ }
    var d = x.mk(lcd(), 'notes', '<i>♪</i><i>♫</i><i>♪</i>'); gone(d, 2200);
    return x.sleep(0);
  });
  // ── 9-10 レバーが吹っ飛ぶ（虹・当たりのときだけ）: レバーが外れて画面の外へ飛び、戻ってきて確定 ──
  S.register('leverFly', async function (s, x) {
    var lv = $('#lever'), arm = lv && lv.querySelector('.lv-arm');
    if (!arm || !arm.animate) return;
    var r = arm.getBoundingClientRect(), up = -(r.top + r.height + 60);
    shake(true);
    try {
      await new Promise(function (ok) {
        var a = arm.animate([{ transform: 'none' }, { transform: 'translate(40px,' + up + 'px) rotate(720deg)', offset: 0.45 },
                             { transform: 'translate(40px,' + up + 'px) rotate(720deg)', offset: 0.6 }, { transform: 'none' }],
                            { duration: 2200 / spd(), easing: 'ease-in-out' });
        a.onfinish = ok; a.oncancel = ok;
      });
    } catch (e) { /* 動かさない */ }
    snd('gako'); burst(cab(), 5); shake(true);
    var k = x.mk(cab(), 'kyuin-frame kyuin'); gone(k, 600);
    await x.sleep(500);
  });
})();
