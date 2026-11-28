// スロットの演出の部品（AT・決定フェーズ・継続チャレンジ・CZ・エンディング）。js/slot-stage.js に register で足す。
(function () {
  var S = window.SlotStage, U = S._;
  var $ = U.$, sleep = U.sleep, esc = U.esc, mk = U.mk, gone = U.gone, snd = U.snd, shake = U.shake, burst = U.burst, confetti = U.confetti;
  function lcd() { return U.layer('lcd'); }
  function cab() { return U.layer('cab'); }
  function spd() { return window.slotSpeed || 1; }

  // ── 決定フェーズの上乗せの玉（appear → up → break）。玉はゲームの終わりまで残す ──
  S.register('orb', async function (s, x) {
    var c = s.color | 0, o = lcd().querySelector('.orb');
    if (s.phase === 'appear' || !o) {
      if (o) o.remove();
      o = x.mk(lcd(), 'orb keep c' + c, '<i></i><b>上乗せ<br>チャンス</b>');
      await x.sleep(450);
      if (s.phase === 'appear') return;
    }
    if (s.phase === 'up') {
      o.className = 'orb keep c' + c;
      U.restart(o, 'up', 600);
      burst(lcd(), c);
      if (c >= 4) shake(false);
      return x.sleep(550);
    }
    // break
    o.classList.add(s.empty ? 'fizzle' : 'break');
    if (s.empty && s.quiet) {
      await x.sleep(300);                         // 静かに消える（文字は出さない）
    } else if (s.empty) {
      var t = x.mk(lcd(), 'orb-msg', esc(s.text || '…'));
      await x.sleep(650); t.remove();
    } else {
      burst(lcd(), c);
      await x.sleep(400);
    }
    o.remove();
  });

  // ── 上乗せ +NG（大きさ xs〜max で見せ方を変える） ──
  var UW_MS = { xs: 750, s: 850, m: 1050, l: 1350, xl: 1750, max: 2300 };
  S.register('uwanose', async function (s, x) {
    var size = UW_MS[s.size] ? s.size : 'xs', c = s.color | 0;
    if (size === 'max') {
      var b = x.mk(cab(), 'blackout'); await x.sleep(700); b.remove();
    }
    var html = (s.cutin ? '<div class="uw-band">上乗せ！</div>' : '') + (s.late ? '<div class="uw-late">後乗せ！！</div>' : '') +
      '<div class="uw-num">+' + (s.amount | 0) + '<small>G</small></div>' + (s.kiwami ? '<div class="uw-kw">極</div>' : '');
    var d = x.mk(cab(), 'uwanose sz-' + size + ' c' + c, html);
    // ドラム式: 数字がドラムのように回って止まる。climb があれば小さい数で一度止まり「まだ…！」→ 回り直して本当の G 数へ
    if (s.drum) {
      var num = d.querySelector('.uw-num');
      d.classList.add('drum');
      var stops = (s.climb || []).filter(function (v) { return v < (s.amount | 0); }).concat([s.amount | 0]);
      for (var k = 0; k < stops.length; k++) {
        num.classList.add('rolling');
        // 回っている間の数字も止まる数以下だけ（本当より大きく見せない）
        var faces = [10, 20, 30, 50, 100, 200, 300].filter(function (v) { return v <= stops[k]; });
        if (faces.length < 2) faces = [stops[k], '?'];
        for (var r = 0; r < 8; r++) {
          num.innerHTML = '+' + faces[r % faces.length] + '<small>G</small>';
          snd('stepup', { step: 1 + (r % 5), volume: 0.25 });
          await x.sleep(45 + r * 6);
        }
        num.classList.remove('rolling');
        num.innerHTML = '+' + stops[k] + '<small>G</small>';
        U.restart(num, 'pop', 350);
        if (k < stops.length - 1) {
          var more = x.mk(d, 'uw-more', 'まだ…！');
          await x.sleep(520); more.remove();
        }
      }
    }
    if (s.shake) shake(size === 'xl' || size === 'max');
    if (size === 'xl' || size === 'max') confetti(cab(), size === 'max' ? 60 : 30, c >= 5);
    await x.sleep(UW_MS[size]);
    d.classList.add('out'); gone(d, 300);
  });

  // ── カウンター（決定フェーズの合計・AT の残りG をパラパラ数える／継続チャレンジの残りG） ──
  S.register('counter', async function (s, x) {
    if (s.target === 'challenge') {
      // 残りG は液晶の下段（.left）の 1 か所だけ。正解の押し順などを出している間は触らない
      var lf = $('#lcd-sub .left');
      if (s.gamesLeft != null && lf) { lf.textContent = '残り ' + (s.gamesLeft | 0) + 'G'; U.restart(lf, 'pop', 500); }
      return x.sleep(150);
    }
    var el = $('#lcd-msg .big');
    if (!el) return;
    var V = window.SlotView, from = V.shownValue(el);
    if (from == null) from = parseInt(el.textContent, 10) || 0;
    var to = Math.max(0, from + (s.add | 0));
    if (to === from) return;
    // 1 ずつ数える（SlotView.countTo）。増えるときはパラパラ音
    el.classList.add('counting');
    V.countTo(el, to, { tick: function (dir) { if (dir > 0) snd('payout_tick', { volume: 0.5 }); } });
    await x.sleep(Math.min(1500, Math.abs(to - from) * 50) + 100);
    el.classList.remove('counting'); U.restart(el, 'pop', 400);
  });

  S.register('decideTotal', async function (s, x) {
    var d = x.mk(cab(), 'total-ov' + (s.kiwami ? ' kw' : ''), '<div class="tt">AT</div><div class="tn">' + (s.total | 0) + '<small>G</small></div><div class="tt">獲得！！</div>');
    shake(true); confetti(cab(), 36, !!s.kiwami);
    await x.sleep(1600);
    d.classList.add('out'); gone(d, 300);
  });

  S.register('kiwamiUp', async function (s, x) {
    var b = x.mk(cab(), 'blackout'); await x.sleep(400);
    b.innerHTML = '<div class="kw-big">極</div><div class="kw-t">' + esc(s.text || '極 昇格！') + '</div>';
    b.classList.add('kw'); shake(true); confetti(cab(), 40, false);
    await x.sleep(1500);
    b.classList.add('out'); gone(b, 300);
  });

  // ── 継続チャレンジ ──
  S.register('challengeStart', async function (s, x) {
    var bg = Math.max(1, Math.min(5, s.bg | 0 || 1));
    var d = x.mk(lcd(), 'ch-start c' + bg, '<div class="ct">継続チャレンジ</div><div class="cs">' + esc(s.text || '') + '</div><div class="cm">7 を 7 個そろえろ！</div>');
    if (bg >= 4) shake(bg >= 5);
    if (bg >= 5) confetti(cab(), 30, true);
    await x.sleep(1600);
    d.classList.add('out'); gone(d, 300);
  });
  // 7 の飛翔: リールに見えている 7 を 1 個ずつ、メーターの自分のマス（次の空きマス）へ飛ばし、着いたらそのマスを点ける
  S.register('sevenFly', async function (s, x) {
    var meter = $('#lcd-meter'), fly = U.layer('fly');
    var count = Math.max(1, s.count | 0), got = Math.min(7, s.got | 0), first = Math.max(0, got - count);
    var cells = meter && !meter.hidden ? meter.querySelectorAll('i') : [];
    var srcs = visibleSevens(), FLY = 700, GAP = 180, color = s.color | 0;
    // 2 個・3 個そろったら DOUBLE / TRIPLE のカットイン
    if (count >= 2) {
      var cb = x.mk(lcd(), 'combo7 c' + color + (count >= 3 ? ' triple' : ''), count >= 3 ? 'TRIPLE 7!!!' : 'DOUBLE 7!!');
      gone(cb, 1300); shake(count >= 3);
    }
    for (var k = 0; k < count; k++) {
      var r = srcs[Math.min(k, srcs.length - 1)], cell = cells[first + k];
      // 見えない 7: 最後の 1 個はリールに見えないので、液晶の上から降ってくる（「7どこ？」）
      if (s.hidden && k === count - 1) {
        var lr = $('#lcd').getBoundingClientRect();
        r = { left: lr.left + lr.width / 2 - 20, top: lr.top - 30, width: 40, height: 40 };
        gone(x.mk(lcd(), 'where7', '7どこ？'), 1400);
      }
      var t = cell ? cell.getBoundingClientRect() : $('#lcd').getBoundingClientRect();
      var f = x.mk(fly, 'fly7', '7');
      var sx = r.left + r.width / 2, sy = r.top + r.height / 2;
      f.style.left = sx + 'px'; f.style.top = sy + 'px';
      f.style.setProperty('--dx', (t.left + t.width / 2 - sx) + 'px');
      f.style.setProperty('--dy', (t.top + t.height / 2 - sy) + 'px');
      f.style.animationDelay = 'calc(' + (k * GAP) + 'ms / var(--slot-speed, 1))';
      gone(f, FLY + k * GAP + 60);
      f.className = 'fly7 c' + color;
      if (cell) landAt(cell, FLY + k * GAP, color, first + k);
    }
    await x.sleep(FLY + (count - 1) * GAP + 120);
    for (var i = 0; i < cells.length; i++) if (i < got) cells[i].classList.add('on');   // 念のため（7 が見えていない等）
    if (meter && !meter.hidden) U.restart(meter, 'bump', 500);
    var tx = x.mk(lcd(), 'get7', '7 GET!' + (count > 1 ? ' ×' + count : '') + '<small>' + got + '/7</small>');
    gone(tx, 1000);
    await x.sleep(600);
  });
  function landAt(cell, ms, color, idx) {
    setTimeout(function () {
      cell.classList.add('on', 'pop', 'c' + color);
      if (window.SlotView) window.SlotView.setMeterColor(idx, color);
      snd('seven_get', { volume: 0.5 });
    }, ms / spd());
  }
  function visibleSevens() {
    var out = [];
    Array.prototype.forEach.call(document.querySelectorAll('#reels .reel'), function (reel) {
      var rr = reel.getBoundingClientRect();
      Array.prototype.forEach.call(reel.querySelectorAll('.sym.s7'), function (sym) {
        var r = sym.getBoundingClientRect();
        if (r.top >= rr.top - 2 && r.bottom <= rr.bottom + 2) { out.push(r); sym.classList.add('glow7'); setTimeout(function () { sym.classList.remove('glow7'); }, 1200 / spd()); }
      });
    });
    if (!out.length) out.push($('#reels').getBoundingClientRect());
    return out;
  }
  S.register('remain', async function (s, x) {
    var d = x.mk(lcd(), 'remain', 'あと <b>' + (s.n | 0) + '</b> 個！' + (s.gamesLeft != null ? '<small>残り ' + (s.gamesLeft | 0) + 'G</small>' : ''));
    gone(d, 1000); await x.sleep(800);
  });
  S.register('lastGame', async function (s, x) {
    var d = x.mk(lcd(), 'lastg', esc(s.text || 'ラスト1G') + (s.sub ? '<small>' + esc(s.sub) + '</small>' : ''));
    shake(false); gone(d, 1600);
    // 逆転の可能性があるとき: 3 本のリールに 7 の影
    if (s.reversal) reelMarks(x, 'sil7', 1600);
    await x.sleep(1300);
  });
  // リールの窓の上に要素を重ねる（画面全体の層。位置はリールの見た目から）
  function reelMarks(x, cls, ms, only) {
    var fly = U.layer('fly');
    Array.prototype.forEach.call(document.querySelectorAll('#reels .reel'), function (reel, i) {
      if (only && only.indexOf(i) < 0) return;
      var r = reel.getBoundingClientRect(), m = x.mk(fly, cls, '7');
      m.style.left = r.left + 'px'; m.style.top = r.top + 'px'; m.style.width = r.width + 'px'; m.style.height = r.height + 'px';
      gone(m, ms);
    });
  }

  // ── 7 の演出（継続チャレンジ）──
  // 7予告: ルーレットでこのゲームの 7 の数を予告（？ = 予告しない）。ガセは多めに止まってから「…」で本当の数に直す
  S.register('sevenRoulette', async function (s, x) {
    var d = x.mk(lcd(), 'roul7', '<span class="r7">7</span><span class="rx">×</span><b>0</b>');
    var b = d.querySelector('b');
    for (var k = 0; k < 9; k++) { b.textContent = String(k % 4); await x.sleep(55 + k * 8); }
    var land = function (v) { b.textContent = v == null ? '？' : String(v); d.classList.toggle('hot', v >= 2); U.restart(b, 'pop', 350); };
    // 止められない演出なので短めに
    if (s.mystery) { land(null); await x.sleep(500); }
    else if (s.under != null) { land(s.under); await x.sleep(500); }   // 矛盾: 予告より多く出る
    else if (s.gase != null) { land(s.gase); await x.sleep(450); b.textContent = '…'; await x.sleep(350); land(s.count); await x.sleep(450); }
    else { land(s.count); await x.sleep(500); }
    d.classList.add('out'); gone(d, 300);
  });
  // 7テンパイ: 止まったリールに 7 が見えていたら、そのリールの枠を光らせ 7 の影をちらつかせる（1 ゲーム 1 リール 1 回）
  S.register('sevenTenpai', async function (s, x) {
    var hit = [];
    Array.prototype.forEach.call(document.querySelectorAll('#reels .reel'), function (reel, i) {
      var strip = reel.querySelector('.strip');
      if (!strip || strip.classList.contains('spinning') || reel.classList.contains('tenpai')) return;
      var rr = reel.getBoundingClientRect();
      var has = Array.prototype.some.call(reel.querySelectorAll('.sym.s7'), function (sym) {
        var r = sym.getBoundingClientRect(); return r.top >= rr.top - 2 && r.bottom <= rr.bottom + 2;
      });
      if (has) { reel.classList.add('tenpai'); hit.push(i); }
    });
    if (!hit.length) return;
    snd('seven_get', { volume: 0.35, pitch: 5 });
    reelMarks(x, 'sil7 flick', 700, hit);
    await x.sleep(600);
  });
  // 5・6 個: メーターが鼓動し、「あと1個」を大きく
  S.register('sevenHeart', async function (s, x) {
    var meter = $('#lcd-meter');
    if (meter) meter.classList.add('heart');
    var d = x.mk(lcd(), 'heart7' + (s.n === 1 ? ' one' : ''), 'あと <b>' + (s.n | 0) + '</b> 個' + (s.n === 1 ? '!!' : '！'));
    try {
      for (var k = 0; k < 3; k++) { snd('heartbeat'); await x.sleep(520); }
    } finally {
      d.classList.add('out'); gone(d, 300);
      if (meter) meter.classList.remove('heart');
    }
  }, true);
  // 7の雨（熱い 0 個のゲーム）: 7 が降って「まだまだ！」
  S.register('sevenRain', async function (s, x) {
    var box = x.mk(lcd(), 'rain7 c' + (s.color | 0));
    for (var k = 0; k < 16; k++) {
      var i = document.createElement('i');
      i.textContent = '7';
      i.style.left = (Math.random() * 94) + '%';
      i.style.animationDelay = 'calc(' + Math.floor(Math.random() * 700) + 'ms / var(--slot-speed, 1))';
      box.appendChild(i);
    }
    var t = x.mk(lcd(), 'rain7t', esc(s.text || 'まだまだ！'));
    gone(t, 1500); gone(box, 1700);
    await x.sleep(1400);
  });
  S.register('reversal777', async function (s, x) {
    var d = x.mk(cab(), 'rev777', '<span>7</span><span>7</span><span>7</span>');
    await x.sleep(1200); shake(true); confetti(cab(), 40, true);
    await x.sleep(500);
    d.classList.add('out'); gone(d, 300);
  });
  S.register('fail', async function (s, x) {
    var d = x.mk(cab(), 'fail-ov', '<div>' + esc(s.text || '残念……') + '</div>');
    await x.sleep(1400);
    d.classList.add('out'); gone(d, 300);
  });

  // ── CZ の帯（ゲームの終わりまで残す） ──
  S.register('czBand', async function (s, x) {
    var old = lcd().querySelector('.czband'); if (old) old.remove();
    x.mk(lcd(), 'czband keep', 'CHANCE ZONE');      // 残りG は液晶の中央だけに出す
    await x.sleep(350);
  });

  // ── ステージの切り替え: 前のステージの空が流れて消え、新しいステージが現れる（太陽 → 夕日 → 月 → 炎）──
  var STAGE_ICON = { day: '☀️', evening: '🌇', night: '🌙', zencho: '🔥' };
  var STAGE_NAME = { day: '昼', evening: '夕方', night: '夜', zencho: '前兆' };
  S.register('stageChange', async function (s, x) {
    var from = STAGE_ICON[s.from] ? s.from : 'day', to = STAGE_ICON[s.to] ? s.to : 'day';
    if (from === to) return;
    // 前のステージの空（とアイコン）が沈んでから横に拭き取られ、後ろの新しいステージが見える。
    // 新しいアイコンと名前は拭き取る幕の外（上の層）に出すので途中で切れない。止められない（block）・約1.2秒
    var d = x.mk(lcd(), 'stgchg sky-' + from + (s.dir === 'down' ? ' down' : ''), '<span class="ic from">' + STAGE_ICON[from] + '</span>');
    var t = x.mk(lcd(), 'stgchg-t' + (s.dir === 'down' ? ' down' : ''),
      '<span class="ic to">' + STAGE_ICON[to] + '</span><b>' + STAGE_NAME[to] + 'ステージ' + (s.dir === 'up' ? '！' : '') + '</b>');
    var l = $('#lcd');
    l.classList.add('stg-moving');                 // 液晶の文字（アバター・G 数）は移動の間うすくする（重ならない）
    try { await x.sleep(1200); }
    finally { l.classList.remove('stg-moving'); d.remove(); t.remove(); }
  });

  S.register('ending', async function (s, x) {
    var d = x.mk(cab(), 'ending-ov', '<div class="et">' + esc(s.text || 'ENDING') + '</div><div class="es">おめでとう！！</div>');
    shake(true); confetti(cab(), 70, false); confetti(cab(), 40, true);
    await x.sleep(2400);
    d.classList.add('out'); gone(d, 300);
  });
})();
