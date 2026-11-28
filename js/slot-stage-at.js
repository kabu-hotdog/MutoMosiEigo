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
    if (s.empty) {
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
    var srcs = visibleSevens(), FLY = 700, GAP = 180;
    for (var k = 0; k < count; k++) {
      var r = srcs[Math.min(k, srcs.length - 1)], cell = cells[first + k];
      var t = cell ? cell.getBoundingClientRect() : $('#lcd').getBoundingClientRect();
      var f = x.mk(fly, 'fly7', '7');
      var sx = r.left + r.width / 2, sy = r.top + r.height / 2;
      f.style.left = sx + 'px'; f.style.top = sy + 'px';
      f.style.setProperty('--dx', (t.left + t.width / 2 - sx) + 'px');
      f.style.setProperty('--dy', (t.top + t.height / 2 - sy) + 'px');
      f.style.animationDelay = 'calc(' + (k * GAP) + 'ms / var(--slot-speed, 1))';
      gone(f, FLY + k * GAP + 60);
      if (cell) landAt(cell, FLY + k * GAP);
    }
    await x.sleep(FLY + (count - 1) * GAP + 120);
    for (var i = 0; i < cells.length; i++) if (i < got) cells[i].classList.add('on');   // 念のため（7 が見えていない等）
    if (meter && !meter.hidden) U.restart(meter, 'bump', 500);
    var tx = x.mk(lcd(), 'get7', '7 GET!' + (count > 1 ? ' ×' + count : '') + '<small>' + got + '/7</small>');
    gone(tx, 1000);
    await x.sleep(600);
  });
  function landAt(cell, ms) {
    setTimeout(function () { cell.classList.add('on', 'pop'); snd('seven_get', { volume: 0.5 }); }, ms / spd());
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
    var d = x.mk(lcd(), 'lastg', esc(s.text || 'ラスト1G'));
    shake(false); gone(d, 1200); await x.sleep(1000);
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

  S.register('ending', async function (s, x) {
    var d = x.mk(cab(), 'ending-ov', '<div class="et">' + esc(s.text || 'ENDING') + '</div><div class="es">おめでとう！！</div>');
    shake(true); confetti(cab(), 70, false); confetti(cab(), 40, true);
    await x.sleep(2400);
    d.classList.add('out'); gone(d, 300);
  });
})();
