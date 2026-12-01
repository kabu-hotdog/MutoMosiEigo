// スロットの演出の部品・第6弾（仕様 §15: 15-A 勉強・模試テーマ / 15-B ユーザー提案）。js/slot-stage.js に register で足す。
// シナリオは js/slot-scenario-fx6.js。色（熱さ）は .c0〜.c5、待ちは x.sleep（n 倍速）、CSS は calc(ms / var(--slot-speed, 1))。
// 続く動きは演出の間だけ・transform / opacity。説明の文字は出さない。他人の名前・アバターは esc（textContent）する。
// 数字の演出（numberFx）は本当の数字の要素の上に重ねるだけ（要素の値・保存した値には触れない。終われば重ねたものを消すだけ）。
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
  function over(x, el, cls, html) {
    if (!el) return null;
    var r = el.getBoundingClientRect(), d = x.mk(fly(), cls, html);
    d.style.left = r.left + 'px'; d.style.top = r.top + 'px'; d.style.width = r.width + 'px'; d.style.height = r.height + 'px';
    return d;
  }
  function reels() { return Array.prototype.slice.call(document.querySelectorAll('#reels .reel')); }
  function others() {
    var c = cfg(), out = [];
    for (var i = 0; i < 3; i++) { var o = c.allyInfo ? c.allyInfo(i) : null; if (o && o.avatar) out.push(o.avatar); }
    return out.length ? out : ['🦊', '🐼', '🐯'];
  }

  // ── 停止に合わせて見せる（芯が折れる・蛍光ペン・丸付け）: リールの .strip から spinning が外れたら n 本目の停止 ──
  var stopObs = null, stopHandlers = [], stopCount = 0;
  function onReelStop(fn) {
    stopHandlers.push(fn);
    if (stopObs) return;
    var strips = document.querySelectorAll('#reels .strip'); if (!strips.length || !window.MutationObserver) return;
    var was = Array.prototype.map.call(strips, function (s) { return s.classList.contains('spinning'); });
    stopObs = new MutationObserver(function () {
      Array.prototype.forEach.call(strips, function (s, i) {
        var now = s.classList.contains('spinning');
        if (was[i] && !now) { stopCount++; var n = stopCount; stopHandlers.forEach(function (h) { try { h(n, i); } catch (e) { /* 見た目で止めない */ } }); }
        was[i] = now;
      });
    });
    Array.prototype.forEach.call(strips, function (s) { stopObs.observe(s, { attributes: true, attributeFilter: ['class'] }); });
  }
  S.on('reset', function () {
    if (stopObs) stopObs.disconnect();
    stopObs = null; stopHandlers = []; stopCount = 0;
    var c = $('#cab'); if (c) c.classList.remove('f6-spin');
  });
  function onReel(i, cls, html, ms) {
    var r = reels()[i]; if (!r) return null;
    var b = r.getBoundingClientRect(), d = U.mk(fly(), cls, html);
    d.style.left = b.left + 'px'; d.style.top = b.top + 'px'; d.style.width = b.width + 'px'; d.style.height = b.height + 'px';
    gone(d, ms || 1200);
    return d;
  }

  // ════ 15-A 勉強・模試テーマ ════
  // 1 シャーペンの芯が折れる（白）: n 本目の停止の瞬間に芯が飛ぶ
  S.register('leadBreak', function (s, x) {
    var want = Math.max(1, Math.min(3, s.reel | 0 || 1));
    onReelStop(function (n, i) { if (n === want) { onReel(i, 'f6-lead', '<i></i>', 700); snd('crack', { volume: 0.35 }); } });
    return x.sleep(0);
  });
  // 2 黒板消し（白・消し跡に一瞬「7」が見えたら青）
  S.register('eraser', function (s, x) {
    var d = x.mk(lcd(), 'f6-eraser c' + (s.color | 0), (s.trace ? '<b>7</b>' : '') + '<i></i>'); gone(d, 1500); return x.sleep(400);
  });
  // 3 鉛筆が転がる（白・芯が上で止まれば緑）
  S.register('pencilRoll', function (s, x) {
    var r = $('#reels'); if (!r) return x.sleep(0);
    var d = over(x, r, 'f6-pencil' + (s.up ? ' up' : ''), '<i>✏️</i>'); gone(d, 1900); return x.sleep(300);
  });
  // 4 夜食（青・夜ステージだけ）: カップ麺の湯気と 3 分タイマー
  S.register('nightSnack', function (s, x) {
    var d = x.mk(lcd(), 'f6-ramen c1', '<span class="cup">🍜<i></i><i></i></span><b>3:00</b>'); gone(d, 1900); return x.sleep(400);
  });
  // 5 単語カード（青〜赤: 難しい単語ほど熱い）
  var WORDS = ['', 'apple', 'ambiguous', 'ubiquitous'];
  S.register('wordCard', async function (s, x) {
    var lv = Math.max(1, Math.min(3, s.level | 0 || 1));
    var d = x.mk(lcd(), 'f6-word c' + lv, '<div class="in"><i class="back"></i><i class="front">' + esc(WORDS[lv]) + '</i></div>');
    await x.sleep(350); d.classList.add('flip'); snd('page');
    await x.sleep(900); d.classList.add('out'); gone(d, 300);
  });
  // 6 蛍光ペン（黄 = 青・緑 = 緑・ピンク = 赤）: 止めたリールに線
  S.register('highlighter', function (s, x) {
    var ink = ['yellow', 'green', 'pink'].indexOf(s.ink) >= 0 ? s.ink : 'yellow';
    onReelStop(function (n, i) { onReel(i, 'f6-hl ink-' + ink, '<i></i>', 2600); snd('pencil', { volume: 0.5 }); });
    return x.sleep(0);
  });
  // 7 差し入れ（緑）: 横から手が伸びてお菓子を置く（ホールの他の人のアバター）
  S.register('snack', function (s, x) {
    var who = others()[Math.floor(Math.random() * others().length)];
    var d = x.mk(lcd(), 'f6-snack c2', '<span class="who"></span><span class="hand">🫴</span><span class="cookie">🍪</span>');
    d.querySelector('.who').textContent = who;
    gone(d, 2200); return x.sleep(500);
  });
  // 8 パラパラ漫画（ゴールまで = 赤・途中で止まる = 緑）
  S.register('flipbook', function (s, x) {
    var d = x.mk(lcd(), 'f6-flipbook c' + (s.color | 0) + (s.goal ? ' goal' : ''), '<span class="flag">🚩</span><span class="run">🏃</span>'); gone(d, 2200);
    return x.sleep(500);
  });
  // 9 ポモドーロタイマー（赤〜金: 早く鳴るほど熱い）: 25:00 から一気に減ってアラーム
  S.register('pomodoro', async function (s, x) {
    var d = x.mk(lcd(), 'f6-pomo c' + (s.color | 0), '<span>🍅</span><b>25:00</b>'), b = d.querySelector('b');
    var stopAt = Math.max(0, 25 - Math.min(24, s.ringAt | 0));
    for (var m = 25; m >= stopAt; m -= 1) { b.textContent = (m < 10 ? '0' : '') + m + ':00'; await x.sleep(45); }
    d.classList.add('ring'); snd('notif', { pitch: 7 }); await x.sleep(200); snd('notif', { pitch: 7 });
    if ((s.color | 0) >= 4) { burst(lcd(), 4); shake(false); }
    await x.sleep((s.color | 0) >= 4 ? 900 : 600);
    d.classList.add('out'); gone(d, 300);
  });
  // 10 黒板の数式（7 → 77 → 777 で金）
  S.register('mathBoard', async function (s, x) {
    var ans = [7, 77, 777].indexOf(s.answer) >= 0 ? s.answer : 7;
    var d = x.mk(lcd(), 'f6-math c' + (s.color | 0), '<span>3 + 4 =</span><b></b>'), b = d.querySelector('b');
    await x.sleep(300);
    var seq = ans === 777 ? ['7', '77', '777'] : ans === 77 ? ['7', '77'] : ['7'];
    for (var i = 0; i < seq.length; i++) { b.textContent = seq[i]; restart(b, 'grow', 300); snd('pencil'); await x.sleep(380); }
    if (ans === 777) { burst(lcd(), 4); shake(false); snd('uwanose_big'); }
    await x.sleep(ans === 777 ? 800 : 400);
    d.classList.add('out'); gone(d, 300);
  });
  // 11 模試の判定（E・D 緑・C・B 赤・A 金・S 虹 = 当たりのときだけ）: 封筒を開ける
  S.register('mockGrade', async function (s, x) {
    var g = ['S', 'A', 'B', 'C', 'D', 'E'].indexOf(s.grade) >= 0 ? s.grade : 'E';
    var d = x.mk(cab(), 'f6-grade c' + (s.color | 0) + (g === 'S' ? ' s' : ''), '<div class="env"><i class="flap"></i></div><div class="sheet"><small>判定</small><b>' + g + '</b></div>');
    snd('page'); await x.sleep(600);
    d.classList.add('open'); snd(g === 'S' ? 'kyuin' : g === 'A' ? 'uwanose_big' : 'telop');
    if (g === 'S') { shake(true); confetti(cab(), 36, true); } else if (g === 'A') burst(cab(), 4);
    await x.sleep(g === 'S' ? 1500 : 1000);
    d.classList.add('out'); gone(d, 300);
  });
  // 12 問題用紙が配られる（問題番号の色 = 熱さ）: 裏向き → 「始め！」でめくる
  S.register('examPaper', async function (s, x) {
    var d = x.mk(lcd(), 'f6-paper c' + (s.color | 0), '<div class="in"><i class="back"></i><i class="front"><b>問1</b></i></div><span class="go">始め！</span>');
    await x.sleep(500); d.classList.add('flip'); snd('page');
    await x.sleep((s.color | 0) >= 4 ? 1000 : 700); d.classList.add('out'); gone(d, 300);
  });
  // 13 「そこまで！」（金・第3停止）: 試験終了のベル、教室の全員が鉛筆を置く。最後のリールは見せ終わるまで止まらない
  S.register('sokomade', async function (s, x) {
    var d = x.mk(lcd(), 'f6-soko', '<span class="bell">🔔</span><span class="row">' + new Array(7).join('<i>✏️</i>') + '</span>');
    snd('notif', { pitch: 4 }); await x.sleep(250); snd('notif', { pitch: 4 }); shake(false);
    await x.sleep(900); d.classList.add('out'); gone(d, 300);
  });
  // 14 流れ星（夜ステージだけ・2 つで金）
  S.register('shootingStars', async function (s, x) {
    for (var i = 0; i < Math.max(1, Math.min(2, s.n | 0)); i++) {
      var d = x.mk(lcd(), 'f6-star c' + (s.color | 0) + (i ? ' b' : ''), '<i></i>'); gone(d, 1100);
      snd('stepup', { step: 5, pitch: 6 + i * 3, volume: 0.5 }); await x.sleep(550);
    }
    if ((s.n | 0) >= 2) burst(lcd(), 4);
    await x.sleep(300);
  });
  // 15 合格祈願のお守り（金）: 揺れて紐がほどけ、光があふれる
  S.register('omamori', async function (s, x) {
    var d = x.mk(lcd(), 'f6-omamori c4', '<div class="bag"><b>合格</b><i class="knot"></i></div><i class="glow"></i>');
    await x.sleep(900); d.classList.add('open'); snd('kiwami_up', { volume: 0.6 }); burst(lcd(), 4); shake(false);
    await x.sleep(900); d.classList.add('out'); gone(d, 300);
  });
  // 16 赤ペンの丸付け（金: 停止ごとに ○。確定は全停止後に ○○ → 花丸）
  S.register('redPen', async function (s, x) {
    var marks = (s.marks || ['o', 'o', 'o']).slice(0, 3);
    if (!s.announce) {
      onReelStop(function (n, i) { var m = marks[n - 1] || 'o'; onReel(i, 'f6-mark m-' + m, '<i></i>', 3000); snd('pencil'); });
      return;
    }
    var rs = reels();
    for (var k = 0; k < 3; k++) {
      onReel(k, 'f6-mark m-' + (marks[k] || 'o'), '<i></i>', 2400);
      snd(marks[k] === 'hana' ? 'kyuin' : 'pencil'); await x.sleep(marks[k] === 'hana' ? 700 : 380);
    }
    if (marks[2] === 'hana') { confetti(cab(), 36, true); shake(true); }
    await x.sleep(900);
    return rs;
  });
  // 17 満点の答案が舞う（虹・当たりのときだけ）
  S.register('perfectPapers', async function (s, x) {
    var d = x.mk(cab(), 'f6-papers');
    for (var i = 0; i < 18; i++) {
      var p = document.createElement('i'); p.textContent = '💯';
      p.style.left = Math.floor(Math.random() * 96) + '%';
      p.style.setProperty('--dx', (Math.floor(Math.random() * 80) - 40) + 'px');
      p.style.animationDelay = 'calc(' + Math.floor(Math.random() * 700) + 'ms / var(--slot-speed, 1))';
      d.appendChild(p);
    }
    shake(true); burst(cab(), 5);
    await x.sleep(1900); d.classList.add('out'); gone(d, 300);
  });
  // 18 スタンディングオベーション（虹・当たりのときだけ）
  S.register('ovation', async function (s, x) {
    var d = x.mk(lcd(), 'f6-ovation', new Array(8).join('<span><i>🧑</i><b>👏</b></span>'));
    snd('herd', { volume: 0.5 }); await x.sleep(500); d.classList.add('up'); confetti(lcd(), 30, true);
    await x.sleep(1500); d.classList.add('out'); gone(d, 300);
  });
  // 20 ざわめき（赤〜金: 「ざわ…」が多いほど熱い）
  S.register('zawa', async function (s, x) {
    var n = Math.max(3, Math.min(16, s.n | 0)), d = x.mk(lcd(), 'f6-zawa c' + (s.color | 0));
    for (var i = 0; i < n; i++) {
      var z = document.createElement('i'); z.textContent = 'ざわ…';
      z.style.left = Math.floor(Math.random() * 82) + '%'; z.style.top = Math.floor(Math.random() * 78) + '%';
      z.style.animationDelay = 'calc(' + (i * 90) + 'ms / var(--slot-speed, 1))';
      d.appendChild(z);
    }
    await x.sleep(n * 90 + 700); d.classList.add('out'); gone(d, 400);
  });

  // 19 ホール速報（熱さとは関係なし）: 他の人が AT・極に入った瞬間を液晶の端に流す（js/slot-live.js の合図・デモでは来ない）。10 秒に 1 件まで
  var lastNews = 0;
  function news(e) {
    if (!e || Date.now() - lastNews < 10000) return;
    var m = $('#machine'); if (!m || m.hidden || document.hidden) return;
    lastNews = Date.now();
    var L = lcd(); if (!L) return;
    var d = U.mk(L, 'f6-news ' + (e.kind === 'kiwami' ? 'kw' : 'at'));
    var ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = e.avatar || '🐸';
    var tx = document.createElement('span'); tx.className = 'tx';
    tx.textContent = '台' + (e.machineId | 0) + ' ' + (e.name || '') + (e.kind === 'kiwami' ? ' 極！' : ' AT突入！');
    d.appendChild(ic); d.appendChild(tx);
    gone(d, 4200);
  }
  var tries = 0;
  (function hook() { if (window.SlotLive && SlotLive.on) SlotLive.on(news); else if (tries++ < 20) setTimeout(hook, 500); })();

  // ════ 15-B ユーザー提案 ════
  // 1 意外な場所の数字（震える 青・色 緑・桁が回る 赤・777 金・虹 = 当たりのときだけ）。本当の数字の要素の上に重ねるだけで、要素には書かない
  var NUM = { medals: '#bar-medals', net: '#bar-at', games: '#lcd-msg .big', points: '[data-role="points"]' };
  function numTarget(t) {
    var order = [t, 'medals', 'net', 'games'];
    for (var i = 0; i < order.length; i++) {
      var el = NUM[order[i]] && document.querySelector(NUM[order[i]]);
      if (el) { var r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return el; }
    }
    return null;
  }
  S.register('numberFx', async function (s, x) {
    var el = numTarget(s.target); if (!el) return;
    var kind = ['shake', 'tint', 'roll', 'seven', 'rainbow'].indexOf(s.kind) >= 0 ? s.kind : 'shake';
    var real = el.textContent, cs = getComputedStyle(el);
    var d = over(x, el, 'f6-num k-' + kind + ' c' + (s.color | 0), '<b></b>'), b = d.querySelector('b');
    d.style.font = cs.font; d.style.lineHeight = d.style.height;
    b.textContent = real;
    el.classList.add('f6-numhide');
    try {
      if (kind === 'roll' || kind === 'seven' || kind === 'rainbow') {
        var digits = real.replace(/[^0-9]/g, '').length || 3;
        for (var k = 0; k < 10; k++) {
          var t = ''; for (var j = 0; j < digits; j++) t += Math.floor(Math.random() * 10);
          b.textContent = real.replace(/[0-9,]+/, t); snd('reel_stop', { volume: 0.2 }); await x.sleep(60);
        }
        if (kind === 'roll') b.textContent = real;
        else { b.textContent = real.replace(/[0-9,]+/, '777'); restart(d, 'hit', 500); snd(kind === 'rainbow' ? 'kyuin' : 'seven_get'); if (kind === 'rainbow') burst(cab(), 5); }
        await x.sleep(kind === 'roll' ? 300 : 900);
      } else { snd('notif', { volume: 0.3 }); await x.sleep(900); }
    } finally {
      el.classList.remove('f6-numhide');   // 本当の数字に戻す（要素の値には触れていない）
      d.remove();
    }
  });
  // 2 通知が鳴り止まない（赤〜金。999 = 虹 = 当たりのときだけ）: 要素は 20 枚を使い回し、件数は数字だけ増やす
  S.register('notifFlood', async function (s, x) {
    var n = Math.max(20, Math.min(999, s.n | 0)), conf = n >= 999;
    var d = x.mk(lcd(), 'f6-flood c' + (s.color | 0), '<div class="stack"></div><b class="cnt">0</b>');
    var st = d.querySelector('.stack'), cnt = d.querySelector('.cnt'), nodes = [], NOTIF = ['見てるよ', 'がんばれ〜', '今どう？', 'そろそろ来る？', '応援してる'];
    var av = others();
    for (var i = 0; i < 20; i++) {
      var e = document.createElement('div'); e.className = 'nf';
      var ic = document.createElement('span'); ic.textContent = av[i % av.length];
      var tx = document.createElement('span'); tx.textContent = NOTIF[i % NOTIF.length];
      e.appendChild(ic); e.appendChild(tx); nodes.push(e);
    }
    var shown = 0, steps = 46;
    for (var k = 1; k <= steps; k++) {
      var target = Math.round(Math.min(n, conf ? 140 : n) * k / steps);
      while (shown < target) { var nd = nodes[shown % 20]; nd.style.setProperty('--y', (shown % 20) * -6 + 'px'); st.appendChild(nd); restart(nd, 'in', 300); shown++; }
      cnt.textContent = shown > 99 ? '99+' : String(shown);
      if (k % 3 === 0) snd('notif', { pitch: k % 7, volume: 0.35 });
      await x.sleep(55);
    }
    if (conf) { await x.sleep(300); cnt.textContent = '999'; cnt.classList.add('max'); snd('kyuin'); shake(true); burst(lcd(), 5); await x.sleep(1100); }
    else await x.sleep(500);
    d.classList.add('out'); gone(d, 300);
  });
  // 3 回転ボタン（金）: リールを止めて停止ボタンを「回転」にするのは slot.js（spinStart）。ここはボタンの光
  S.register('spinButtons', function (s, x) { var c = $('#cab'); if (c) c.classList.add('f6-spin'); snd('push_appear'); return x.sleep(0); });
  // 4 影が突き破る（金・虹 = 当たりのときだけ）: リールの後ろの影が止まり、リールを突き破って出てくる
  S.register('shadowBreak', async function (s, x) {
    var r = $('#reels'); if (!r) return;
    var d = over(x, r, 'f6-shadow c' + (s.color | 0), '<i class="sil">👤</i><i class="crack"></i>');
    snd('blackout', { volume: 0.4 });
    await x.sleep(900); d.classList.add('break'); snd('shatter'); shake(true); burst(cab(), (s.color | 0) >= 5 ? 5 : 4);
    if ((s.color | 0) >= 5) confetti(cab(), 30, true);
    await x.sleep(900); d.classList.add('out'); gone(d, 300);
  });
  // ── 止まった瞬間に図柄が化ける確定（全部7・偽の 7 揃い・アバター揃い）: レバーで armReels(sc) が after の確定を見つけたら、
  // リールが止まるたびにそのリールの上へ重ねる（回り直したら外す）。after の本番のステップはその重ねたものを使って締める。
  // 重ねるだけ（出目は本当の結果のまま）。後告知（next）にはシナリオが出さない
  var MASK = {
    allSeven: ['f5-all7', function () { return '<b>7</b><b>7</b><b>7</b>'; }],
    fake777: ['f6-fake7', function () { return '<b>7</b>'; }],
    avatarLine: ['f6-avaline', function () { var me = esc(cfg().avatar()); return '<b>' + me + '</b><b>' + me + '</b><b>' + me + '</b>'; }],
  };
  var mask = null;   // { type, ds: [3], obs }
  function maskOne(type, i) {
    var r = reels()[i]; if (!r) return null;
    var b = r.getBoundingClientRect(), d = U.mk(fly(), MASK[type][0], MASK[type][1]());
    d.style.left = b.left + 'px'; d.style.top = b.top + 'px'; d.style.width = b.width + 'px'; d.style.height = b.height + 'px';
    return d;
  }
  function clearMask() {
    if (!mask) return;
    if (mask.obs) mask.obs.disconnect();
    mask.ds.forEach(function (d) { if (d) d.remove(); });
    mask = null;
  }
  function armReels(sc) {
    clearMask();
    var st = sc && (sc.after || []).filter(function (x) { return MASK[x.type] && x.announce; })[0];
    if (!st) return;
    var strips = Array.prototype.slice.call(document.querySelectorAll('#reels .strip')); if (strips.length !== 3) return;
    // 回転ボタンのゲームは、いったん止まって見えたあと回り直してからが本当の停止
    var spinBtn = (sc.lever || []).some(function (x) { return x.type === 'spinButtons'; });
    var armed = strips.map(function (el) { return !spinBtn && el.classList.contains('spinning'); });
    mask = { type: st.type, ds: [null, null, null], obs: null };
    var m = mask;
    if (!window.MutationObserver) return;
    m.obs = new MutationObserver(function () {
      if (mask !== m) return;
      strips.forEach(function (el, i) {
        var now = el.classList.contains('spinning');
        if (now) { armed[i] = true; if (m.ds[i]) { m.ds[i].remove(); m.ds[i] = null; } }
        else if (armed[i] && !m.ds[i]) { armed[i] = false; m.ds[i] = maskOne(m.type, i); }
      });
    });
    strips.forEach(function (el) { m.obs.observe(el, { attributes: true, attributeFilter: ['class'] }); });
  }
  // 本番のステップ: 止まった瞬間に重ねたものを受け取る（重なっていないリールにはここで重ねる。一覧のページなど）
  function takeMask(type) {
    if (mask && mask.type !== type) clearMask();
    var ds = mask ? mask.ds : [null, null, null];
    if (mask && mask.obs) mask.obs.disconnect();
    mask = null;
    return ds.map(function (d, i) { return d || maskOne(type, i); });
  }
  S.armReels = armReels;
  S.on('reset', clearMask);
  // 10（第5弾）全部7（確定・当たりのときだけ）: 止まった瞬間にそのリールが縦に 7・7・7 に見える
  S.register('allSeven', async function (s, x) {
    var ds = takeMask('allSeven');
    snd('seven_get'); burst(cab(), 5);
    await x.sleep(800);
    ds.forEach(function (d) { if (d) { d.classList.add('out'); gone(d, 250); } });
    await x.sleep(250);
  });
  // 5 偽の 7 揃い（確定・当たりのときだけ）: 止まった瞬間に 7 が並んで 7-7-7 に見え、一瞬暗転して本当のリールが現れる（リールの値には触れない）
  S.register('fake777', async function (s, x) {
    var ds = takeMask('fake777');
    snd('seven_get'); await x.sleep(900);
    var bo = x.mk(cab(), 'f6-black'); snd('blackout');
    await x.sleep(450);
    ds.forEach(function (d) { if (d) d.remove(); });
    await x.sleep(350); bo.classList.add('out'); gone(bo, 300); burst(cab(), 5);
    await x.sleep(300);
  });
  // 6 プレイヤーの図柄揃い（確定・当たりのときだけ）: 止まった瞬間にそのリールの図柄が自分のアバターに化けて揃い、本当の出目に戻る
  S.register('avatarLine', async function (s, x) {
    var ds = takeMask('avatarLine');
    snd('kyuin'); burst(cab(), 5); shake(true);
    await x.sleep(1300);
    ds.forEach(function (d) { if (d) { d.classList.add('out'); gone(d, 300); } });
    await x.sleep(300);
  });
})();
