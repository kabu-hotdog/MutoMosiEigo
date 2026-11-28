// スロットの演出の部品（AT・決定フェーズ・継続チャレンジ・CZ・エンディング）。js/slot-stage.js に register で足す。
(function () {
  var S = window.SlotStage, U = S._;
  var $ = U.$, sleep = U.sleep, esc = U.esc, mk = U.mk, gone = U.gone, snd = U.snd, shake = U.shake, burst = U.burst, confetti = U.confetti;
  function lcd() { return U.layer('lcd'); }
  function cab() { return U.layer('cab'); }
  function spd() { return window.slotSpeed || 1; }

  // ── 決定フェーズの上乗せの玉（appear → up → break）。玉はゲームの終わりまで残す ──
  S.register('orb', async function (s) {
    var c = s.color | 0, o = lcd().querySelector('.orb');
    if (s.phase === 'appear' || !o) {
      if (o) o.remove();
      o = mk(lcd(), 'orb keep c' + c, '<i></i><b>上乗せ<br>チャンス</b>');
      await sleep(450);
      if (s.phase === 'appear') return;
    }
    if (s.phase === 'up') {
      o.className = 'orb keep c' + c;
      U.restart(o, 'up', 600);
      burst(lcd(), c);
      if (c >= 4) shake(false);
      return sleep(550);
    }
    // break
    o.classList.add(s.empty ? 'fizzle' : 'break');
    if (s.empty) {
      var t = mk(lcd(), 'orb-msg', esc(s.text || '…'));
      await sleep(650); t.remove();
    } else {
      burst(lcd(), c);
      await sleep(400);
    }
    o.remove();
  });

  // ── 上乗せ +NG（大きさ xs〜max で見せ方を変える） ──
  var UW_MS = { xs: 750, s: 850, m: 1050, l: 1350, xl: 1750, max: 2300 };
  S.register('uwanose', async function (s) {
    var size = UW_MS[s.size] ? s.size : 'xs', c = s.color | 0;
    if (size === 'max') {
      var b = mk(cab(), 'blackout'); await sleep(700); b.remove();
    }
    var html = (s.cutin ? '<div class="uw-band">上乗せ！</div>' : '') + (s.late ? '<div class="uw-late">後乗せ！！</div>' : '') +
      '<div class="uw-num">+' + (s.amount | 0) + '<small>G</small></div>' + (s.kiwami ? '<div class="uw-kw">極</div>' : '');
    var d = mk(cab(), 'uwanose sz-' + size + ' c' + c, html);
    if (s.shake) shake(size === 'xl' || size === 'max');
    if (size === 'xl' || size === 'max') confetti(cab(), size === 'max' ? 60 : 30, c >= 5);
    await sleep(UW_MS[size]);
    d.classList.add('out'); gone(d, 300);
  });

  // ── カウンター（決定フェーズの合計・AT の残りG をパラパラ数える／継続チャレンジの残りG） ──
  S.register('counter', async function (s) {
    if (s.target === 'challenge') {
      // 下段はナビの表示に使うので、残りG は上のラベルに出す
      var lb = $('#lcd-label');
      if (s.gamesLeft != null && lb) { lb.textContent = '継続チャレンジ ／ 残り ' + s.gamesLeft + 'G'; U.restart(lb, 'pop', 500); }
      return sleep(150);
    }
    var el = $('#lcd-msg .big');
    if (!el) return;
    var from = parseInt(el.textContent, 10) || 0, to = Math.max(0, from + (s.add | 0));
    if (to === from) return;
    var steps = Math.min(12, Math.abs(to - from));
    el.classList.add('counting');
    for (var k = 1; k <= steps; k++) {
      el.textContent = String(Math.round(from + (to - from) * k / steps));
      if (to > from) snd('payout_tick', { volume: 0.5 });
      await sleep(45);
    }
    el.classList.remove('counting'); U.restart(el, 'pop', 400);
  });

  S.register('decideTotal', async function (s) {
    var d = mk(cab(), 'total-ov' + (s.kiwami ? ' kw' : ''), '<div class="tt">AT</div><div class="tn">' + (s.total | 0) + '<small>G</small></div><div class="tt">獲得！！</div>');
    shake(true); confetti(cab(), 36, !!s.kiwami);
    await sleep(1600);
    d.classList.add('out'); gone(d, 300);
  });

  S.register('kiwamiUp', async function (s) {
    var b = mk(cab(), 'blackout'); await sleep(400);
    b.innerHTML = '<div class="kw-big">極</div><div class="kw-t">' + esc(s.text || '極 昇格！') + '</div>';
    b.classList.add('kw'); shake(true); confetti(cab(), 40, false);
    await sleep(1500);
    b.classList.add('out'); gone(b, 300);
  });

  // ── 継続チャレンジ ──
  S.register('challengeStart', async function (s) {
    var bg = Math.max(1, Math.min(5, s.bg | 0 || 1));
    var d = mk(lcd(), 'ch-start c' + bg, '<div class="ct">継続チャレンジ</div><div class="cs">' + esc(s.text || '') + '</div><div class="cm">7 を 7 個そろえろ！</div>');
    if (bg >= 4) shake(bg >= 5);
    if (bg >= 5) confetti(cab(), 30, true);
    await sleep(1600);
    d.classList.add('out'); gone(d, 300);
  });
  // 7 の飛翔: 見えている 7 からメーターへ飛ばす → メーターが跳ねる
  S.register('sevenFly', async function (s) {
    var meter = $('#lcd-meter'), fly = U.layer('fly');
    var target = meter && !meter.hidden ? meter.getBoundingClientRect() : $('#lcd').getBoundingClientRect();
    var tx = target.left + target.width / 2, ty = target.top + target.height / 2;
    var srcs = visibleSevens().slice(0, Math.max(1, s.count | 0));
    srcs.forEach(function (r, k) {
      var f = mk(fly, 'fly7', '7');
      f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top + r.height / 2) + 'px';
      f.style.setProperty('--dx', (tx - r.left - r.width / 2) + 'px');
      f.style.setProperty('--dy', (ty - r.top - r.height / 2) + 'px');
      f.style.animationDelay = 'calc(' + (k * 120) + 'ms / var(--slot-speed, 1))';
      gone(f, 1000 + k * 120);
    });
    await sleep(700 + srcs.length * 120);
    if (meter && !meter.hidden) {
      var cells = meter.querySelectorAll('i'), got = Math.min(7, s.got | 0);
      for (var i = 0; i < cells.length; i++) if (i < got && !cells[i].classList.contains('on')) { cells[i].classList.add('on', 'pop'); }
      U.restart(meter, 'bump', 500);
    }
    var t = mk(lcd(), 'get7', '7 GET!' + ((s.count | 0) > 1 ? ' ×' + (s.count | 0) : '') + '<small>' + (s.got | 0) + '/7</small>');
    gone(t, 1000);
    await sleep(600);
  });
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
  S.register('remain', async function (s) {
    var d = mk(lcd(), 'remain', 'あと <b>' + (s.n | 0) + '</b> 個！' + (s.gamesLeft != null ? '<small>残り ' + s.gamesLeft + 'G</small>' : ''));
    gone(d, 1000); await sleep(800);
  });
  S.register('lastGame', async function (s) {
    var d = mk(lcd(), 'lastg', esc(s.text || 'ラスト1G'));
    shake(false); gone(d, 1200); await sleep(1000);
  });
  S.register('reversal777', async function () {
    var d = mk(cab(), 'rev777', '<span>7</span><span>7</span><span>7</span>');
    await sleep(1200); shake(true); confetti(cab(), 40, true);
    await sleep(500);
    d.classList.add('out'); gone(d, 300);
  });
  S.register('fail', async function (s) {
    var d = mk(cab(), 'fail-ov', '<div>' + esc(s.text || '残念……') + '</div>');
    await sleep(1400);
    d.classList.add('out'); gone(d, 300);
  });

  // ── CZ の帯（ゲームの終わりまで残す） ──
  S.register('czBand', async function (s) {
    var old = lcd().querySelector('.czband'); if (old) old.remove();
    mk(lcd(), 'czband keep', 'CHANCE ZONE' + (s.left != null ? ' <b>残り ' + (s.left | 0) + 'G</b>' : ''));
    await sleep(350);
  });

  S.register('ending', async function (s) {
    var d = mk(cab(), 'ending-ov', '<div class="et">' + esc(s.text || 'ENDING') + '</div><div class="es">おめでとう！！</div>');
    shake(true); confetti(cab(), 70, false); confetti(cab(), 40, true);
    await sleep(2400);
    d.classList.add('out'); gone(d, 300);
  });
})();
