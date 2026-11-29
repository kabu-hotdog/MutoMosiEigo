// スロットの演出の部品・第7弾（仕様 §16: 学校行事・台の外の演出 18 種）。js/slot-stage.js に register で足す。シナリオは js/slot-scenario-fx7.js。
// 色（熱さ）は .c0〜.c5、待ちは x.sleep（n 倍速）、CSS は calc(ms / var(--slot-speed, 1))。動きは演出の間だけ・transform / opacity。
// 台の外の演出（ヘッダーのアバター・タブの題名・カーソル・ページ全体の虹）は、ゲームの片付け（reset）・タブを隠す・ページを離れる・時間切れで
// 必ず元に戻す。本当の値（題名の元の文字・アバターの中身）は書き換えずに戻す / 重ねるだけ。何も保存しない。名前は esc / textContent。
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
  function anim(el, frames, ms, o) { if (!el || !el.animate) return null; try { return el.animate(frames, Object.assign({ duration: ms / spd() }, o || {})); } catch (e) { return null; } }
  function over(x, el, cls, html) {
    if (!el) return null;
    var r = el.getBoundingClientRect(), d = x.mk(fly(), cls, html);
    d.style.left = r.left + 'px'; d.style.top = r.top + 'px'; d.style.width = r.width + 'px'; d.style.height = r.height + 'px';
    return d;
  }
  function reels() { return Array.prototype.slice.call(document.querySelectorAll('#reels .reel')); }

  // ── 台の外のものを元に戻す（何度呼んでもよい） ──
  var realTitle = null, titleT = null;
  function restoreOut() {
    clearTimeout(titleT); titleT = null;
    if (realTitle != null) { document.title = realTitle; realTitle = null; }
    var h = document.documentElement;
    h.classList.remove('f7-cursor', 'f7-rainbow');
  }
  S.on('reset', restoreOut);
  window.addEventListener('pagehide', restoreOut);
  document.addEventListener('visibilitychange', function () { if (document.hidden) restoreOut(); });
  S.restoreOut = restoreOut;   // slot.js / 確認ページが台を離れるときにも呼べる

  // 停止に合わせて見せる（リレー・看板）: リールの .strip から spinning が外れたら n 本目の停止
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
  S.on('reset', function () { if (stopObs) stopObs.disconnect(); stopObs = null; stopHandlers = []; stopCount = 0; });

  // 1 ペン回し（白・決まれば青）
  S.register('penSpin', function (s, x) {
    var a = $('#lcd-ava'); if (!a) return x.sleep(0);
    var L = lcd(), lr = L.getBoundingClientRect(), r = a.getBoundingClientRect();
    var d = x.mk(L, 'f7-pen c' + (s.color | 0) + (s.success ? ' ok' : ''), '<i>🖊️</i>');
    d.style.left = Math.round(r.right - lr.left - 6) + 'px'; d.style.top = Math.round(r.top - lr.top + 4) + 'px';
    gone(d, 1400); if (s.success) setTimeout(function () { snd('stepup', { step: 3, volume: 0.4 }); }, 900 / spd());
    return x.sleep(400);
  });
  // 2 ヘッダーのアバターがウインク（白〜青・台の外）: アバターを動かすだけ（中身は書き換えない）＋ウインクの顔を一瞬重ねる
  S.register('headerWink', function (s, x) {
    var a = document.getElementById('auth-avatar');
    if (!a || a.offsetParent === null) return x.sleep(0);
    var n = Math.max(1, Math.min(2, s.n | 0));
    anim(a, [{ transform: 'none' }, { transform: 'scaleY(.2)', offset: 0.25 }, { transform: 'none', offset: 0.5 }].concat(n > 1 ? [{ transform: 'scaleY(.2)', offset: 0.75 }] : []).concat([{ transform: 'none' }]), 500 * n);
    var d = over(x, a, 'f7-wink', '<b>😉</b>'); gone(d, 500 * n + 100);
    return x.sleep(300);
  });
  // 3 窓の外の天気（雨 → 日が差せば緑）
  S.register('windowWeather', function (s, x) {
    var d = x.mk(lcd(), 'f7-window c' + (s.color | 0) + (s.sun ? ' sun' : ''), '<i class="rain"></i><i class="ray"></i>'); gone(d, 2200);
    return x.sleep(500);
  });
  // 4 校内放送（白・自分の名前で緑）: 「ピンポンパンポーン…」の帯
  S.register('announcement', async function (s, x) {
    var name = s.me && cfg().myName ? String(cfg().myName() || '') : '';
    var d = x.mk(lcd(), 'f7-pa c' + (s.color | 0), '<span class="sp">📢</span><span class="tx"></span>');
    d.querySelector('.tx').textContent = name ? '…' + name + ' さん、呼び出しです' : 'ピンポンパンポーン…呼び出しです';
    snd('notif', { pitch: 0, volume: 0.4 }); await x.sleep(160); snd('notif', { pitch: 4, volume: 0.4 }); await x.sleep(160); snd('notif', { pitch: 7, volume: 0.4 });
    await x.sleep(1400); d.classList.add('out'); gone(d, 300);
  });
  // 5 マグネット（数で熱さ）: ホワイトボードのマグネットがリールの上に落ちる
  S.register('magnets', async function (s, x) {
    var rs = reels(), n = Math.max(1, Math.min(3, s.n | 0)), cols = ['#e33', '#39f', '#fc3'];
    for (var i = 0; i < n; i++) {
      var r = rs[i % rs.length]; if (!r) break;
      var d = over(x, r, 'f7-magnet', '<i></i>'); d.querySelector('i').style.background = cols[i % 3]; gone(d, 2400);
      snd('push_press', { volume: 0.5 }); await x.sleep(260);
    }
  });
  // 6 カプセルトイ（カプセルの色: 緑・赤）
  S.register('capsule', async function (s, x) {
    var d = x.mk(lcd(), 'f7-gacha c' + (s.color | 0), '<span class="mc">🎰</span><i class="cap"></i>');
    snd('coin', { volume: 0.5 }); await x.sleep(500); d.classList.add('out1'); snd('push_press', { volume: 0.4 });
    await x.sleep(900); d.classList.add('out'); gone(d, 300);
  });
  // 7 当たり付き自販機（777 で「もう1本！」= 金）
  S.register('vending', async function (s, x) {
    var d = x.mk(lcd(), 'f7-vend c' + (s.color | 0), '<span class="body">🥤</span><b>000</b><small></small>'), b = d.querySelector('b');
    for (var k = 0; k < 12; k++) { b.textContent = String(100 + Math.floor(Math.random() * 900)); await x.sleep(55); }
    b.textContent = s.hit ? '777' : String(700 + Math.floor(Math.random() * 70));
    if (s.hit) { d.querySelector('small').textContent = 'もう1本！'; d.classList.add('hit'); snd('seven_get'); burst(lcd(), 4); }
    await x.sleep(s.hit ? 1000 : 500); d.classList.add('out'); gone(d, 300);
  });
  // 8 玉入れ（赤・入った数）
  S.register('tamaire', async function (s, x) {
    var n = Math.max(1, Math.min(9, s.n | 0)), d = x.mk(lcd(), 'f7-tama c3', '<span class="basket">🧺</span><b>0</b>'), b = d.querySelector('b');
    for (var i = 1; i <= n; i++) { var ball = document.createElement('i'); ball.className = 'ball'; ball.style.left = (20 + Math.random() * 50) + '%'; d.appendChild(ball); b.textContent = String(i); snd('push_press', { volume: 0.3 }); await x.sleep(150); }
    await x.sleep(500); d.classList.add('out'); gone(d, 300);
  });
  // 9 ブラウザのタブの題名（「！！！」赤・7️⃣7️⃣7️⃣ 金）: タブが見えているときだけ・すぐ戻す
  S.register('tabTitle', async function (s, x) {
    if (document.hidden) return;
    if (realTitle == null) realTitle = document.title;
    document.title = s.seven ? '7️⃣7️⃣7️⃣' : '！！！';
    clearTimeout(titleT); titleT = setTimeout(restoreOut, 2500);   // 何があっても 2.5 秒で戻す
    var d = x.mk(lcd(), 'f7-tab c' + (s.color | 0), '<b></b>'); d.querySelector('b').textContent = s.seven ? '7️⃣7️⃣7️⃣' : '！！！'; gone(d, 1200);
    if (s.seven) { snd('seven_get'); burst(lcd(), 4); }
    await x.sleep(s.seven ? 1300 : 900);
    if (realTitle != null) { document.title = realTitle; realTitle = null; }
  });
  // 10 試験の残り時間（5 分・1 分 = 赤・10 秒 = 金）
  S.register('examTimer', async function (s, x) {
    var seq = s.to === '10s' ? ['残り 5:00', '残り 1:00', '残り 0:10'] : s.to === '1m' ? ['残り 5:00', '残り 1:00'] : ['残り 5:00'];
    var d = x.mk(lcd(), 'f7-timer c' + (s.color | 0), '<span>⏱️</span><b></b>'), b = d.querySelector('b');
    for (var i = 0; i < seq.length; i++) { b.textContent = seq[i]; restart(d, 'tick', 300); snd('telop', { volume: 0.4 }); await x.sleep(420); }
    if (s.to === '10s') { shake(false); burst(lcd(), 4); }
    await x.sleep(500); d.classList.add('out'); gone(d, 300);
  });
  // 11 リレーのバトン（停止ごとに渡る。アンカーまで = 金）
  S.register('relay', function (s, x) {
    var legs = Math.max(1, Math.min(3, s.legs | 0)), d = x.mk(lcd(), 'f7-relay c' + (s.color | 0) + ' keep', '<i class="track"></i><span class="bt">🏃</span>');
    onReelStop(function (n) {
      if (n > legs) return;
      d.style.setProperty('--p', n / 3);
      restart(d.querySelector('.bt'), 'run', 400);
      snd('stepup', { step: n + 1, volume: 0.45 });
      if (n === 3) { d.classList.add('goal'); burst(lcd(), 4); }
    });
    return x.sleep(0);
  });
  // 12 文化祭の看板（停止ごとに塗られる・完成で金）
  S.register('festivalSign', function (s, x) {
    var parts = Math.max(1, Math.min(3, s.parts | 0)), d = x.mk(lcd(), 'f7-sign c' + (s.color | 0) + ' keep', '<i class="p1"></i><i class="p2"></i><i class="p3"></i><b>文化祭</b>');
    onReelStop(function (n) {
      if (n > parts) return;
      d.classList.add('on' + n); snd('pencil');
      if (n === 3) { d.classList.add('done'); burst(lcd(), 4); }
    });
    return x.sleep(0);
  });
  // 13 マウスカーソル（金）: このゲームの間だけ ⚡（reset・タブを隠す・ページを離れる・15 秒で必ず戻す）
  S.register('cursorBolt', function (s, x) {
    document.documentElement.classList.add('f7-cursor');
    setTimeout(function () { document.documentElement.classList.remove('f7-cursor'); }, 15000);
    snd('thunder', { volume: 0.3 });
    return x.sleep(0);
  });
  // 14 家庭訪問（金）: 玄関のチャイム「ピンポーン」
  S.register('homeVisit', async function (s, x) {
    var d = x.mk(lcd(), 'f7-door c4', '<span class="door">🚪</span><span class="bell">🔔</span>');
    snd('notif', { pitch: 4 }); await x.sleep(380); snd('notif', { pitch: 0 }); shake(false);
    await x.sleep(700); d.classList.add('open'); burst(lcd(), 4);
    await x.sleep(600); d.classList.add('out'); gone(d, 300);
  });
  // 15 卒業証書（金）: 巻かれた証書がゆっくり開く
  S.register('diploma', async function (s, x) {
    var d = x.mk(cab(), 'f7-diploma c4', '<div class="paper"><b>卒業証書</b></div>');
    snd('page'); await x.sleep(200); d.classList.add('open');
    await x.sleep(1100); snd('fanfare', { volume: 0.5 }); burst(cab(), 4);
    await x.sleep(500); d.classList.add('out'); gone(d, 300);
  });
  // 16 校舎の窓（夜・金。「AT」の文字は虹 = 当たりのときだけ）
  var AT_CELLS = [0, 2, 4, 6, 9, 11, 12, 14, 15, 16, 18, 20, 22];   // 5 列 × 5 行の窓で「AT」の形（1 文字は 3 列 × 5 行の簡易版）
  S.register('schoolWindows', async function (s, x) {
    var d = x.mk(lcd(), 'f7-school c' + (s.color | 0) + (s.letters ? ' at' : ''), '<div class="grid">' + new Array(26).join('<i></i>') + '</div>');
    var cells = d.querySelectorAll('.grid i');
    var lit = s.letters ? [1, 5, 7, 10, 11, 12, 15, 17, 20, 22, 3, 4, 8, 13, 18, 23] : AT_CELLS.slice(0, 8);
    for (var k = 0; k < lit.length; k++) { if (cells[lit[k]]) cells[lit[k]].classList.add('on'); if (k % 3 === 0) snd('stepup', { step: 1 + (k % 5), volume: 0.35 }); await x.sleep(70); }
    if (s.letters) { snd('kyuin'); shake(true); confetti(lcd(), 30, true); }
    await x.sleep(s.letters ? 1300 : 800); d.classList.add('out'); gone(d, 300);
  });
  // 19 教科書のリール（虹・当たりのときだけ）: リールが教科書のページになってめくれ「正解」。重ねるだけで出目は本当の結果
  S.register('textbookReels', async function (s, x) {
    var ds = reels().map(function (r) { return over(x, r, 'f7-book', '<i class="pg"></i><i class="pg b"></i><b>正解</b>'); });
    snd('page'); await x.sleep(300); ds.forEach(function (d) { if (d) d.classList.add('flip'); });
    await x.sleep(700); snd('kyuin'); burst(cab(), 5); shake(true);
    await x.sleep(900); ds.forEach(function (d) { if (d) { d.classList.add('out'); gone(d, 300); } });
    await x.sleep(300);
  });
  // 20 ページ全体が虹色（虹・当たりのときだけ）: 台の外の背景・ヘッダーまで。すぐ戻す（reset などでも戻る）
  S.register('pageRainbow', async function (s, x) {
    var h = document.documentElement;
    h.classList.add('f7-rainbow');
    var t = setTimeout(function () { h.classList.remove('f7-rainbow'); }, 3000);
    try { confetti(cab(), 30, true); await x.sleep(1800); }
    finally { clearTimeout(t); h.classList.remove('f7-rainbow'); }
  });
})();
