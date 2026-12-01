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
    rivalInfo: function () { return { avatar: cfg.rival(), name: '' }; },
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
  var OWN_SOUND = { rareSign: 1, stepup: 1, navi: 1, push: 1, czPush: 1, hp: 1 };

  // テロップ: 液晶の下を流れる文字
  H.telop = function (s, x) {
    var d = x.mk(L.lcd, 'telop c' + (s.color | 0), '<span>' + esc(s.text) + '</span>');
    if ((s.color | 0) >= 4) shake(false);
    gone(d, 1800);
    return x.sleep((s.color | 0) >= 4 ? 1100 : 800);
  };
  // セリフ: アバターの吹き出し（ゲームの終わりまで残す）
  H.serif = function (s, x) {
    var old = L.lcd.querySelector('.serif'); if (old) old.remove();
    x.mk(L.lcd, 'serif keep c' + (s.color | 0), '<span class="who">' + esc(cfg.avatar()) + '</span><span class="bub">' + esc(s.text) + '</span>');
    return x.sleep(750);
  };
  // カットイン: n 回目（1〜3）。3 回目は金。ライバル（他人のアバター）は激アツ
  H.cutin = function (s, x) {
    var n = Math.max(1, Math.min(3, s.n | 0)), c = s.color | 0;
    var who = s.rival ? cfg.rival() : s.swap ? cfg.enemy(3) : cfg.avatar();   // 取り違え: 自分のはずが敵
    var lbl = s.hush ? '……' : s.rival ? 'ライバル参戦！？' : ['', 'CUT IN', 'CUT IN ×2', 'CUT IN ×3!!'][n];
    var d = x.mk(L.lcd, 'cutin c' + c + ' n' + n + (s.rival ? ' rival' : ''),
      '<div class="band"></div><div class="ch">' + esc(who) + '</div><div class="lbl">' + lbl + '</div>');
    if (n === 3 || c >= 4) { shake(c >= 4); burst(L.lcd, c); }
    gone(d, 1100);
    return x.sleep(850 + n * 120);
  };
  // ステップアップ: 5 段のパネルを 1 段ずつ点ける（段の色: 1〜2 青、3 緑、4 赤、5 金）
  // ステップアップ: 5 段のパネル（段の色: 1〜2 青、3 緑、4 赤、5 金）。パネルは 1 ゲームのあいだ残し（次のレバーで消える）、
  // 後のタイミングのステップアップは前の段の続きから点ける（例: レバー 3 段 → 第2停止 5 段なら 4・5 段だけ）。1 段 約115ms
  H.stepup = async function (s, x) {
    var lv = Math.max(1, Math.min(5, s.level | 0)), CL = [0, 1, 1, 2, 3, 4];
    var d = L.lcd.querySelector('.stepup');
    if (!d) d = mk(L.lcd, 'stepup keep', [1, 2, 3, 4, 5].map(function (k) { return '<i class="c' + CL[k] + '">' + k + '</i>'; }).join(''));
    var cells = d.querySelectorAll('i'), from = d.querySelectorAll('i.on').length;
    d.classList.remove('hide');
    try {
      if (s.reverse) {
        // 逆走: 3 段まで点けてから 1 段に戻る → 一気に 5 段（'stay' は戻ったまま）
        for (var a = from; a < 3; a++) { cells[a].classList.add('on'); snd('stepup', { step: a + 1, pitch: a * 2 }); await x.sleep(115); }
        await x.sleep(200);
        for (var b = 2; b >= 1; b--) { cells[b].classList.remove('on'); snd('stepup', { step: 1, pitch: -b * 3, volume: 0.6 }); await x.sleep(130); }
        await x.sleep(300);
        if (s.reverse === 'stay') { lv = 1; return; }
        from = 1;
        for (var z = 1; z < 5; z++) cells[z].classList.add('on');
        snd('stepup', { step: 5, pitch: 10 }); burst(L.lcd, 4); shake(true);
        await x.sleep(400);
        return;
      }
      for (var k = from; k < lv; k++) {
        cells[k].classList.add('on');
        snd('stepup', { step: k + 1, pitch: k * 2 });
        await x.sleep(115);
      }
      if (lv >= 4 && lv > from) { burst(L.lcd, CL[lv]); shake(lv >= 5); }
      await x.sleep(300);
    } finally {
      for (var j = 0; j < lv; j++) cells[j].classList.add('on');   // 打ち切られても段は残す（次は続きから）
      d.classList.add('hide');
    }
  };
  H.flash = function (s, x) { var d = x.mk(L.lcd, 'flash c' + (s.color | 0)); gone(d, 500); return x.sleep(320); };
  H.tint = function (s, x) {
    var old = L.lcd.querySelector('.tintl'); if (old) old.remove();
    x.mk(L.lcd, 'tintl keep c' + (s.color | 0));
    return x.sleep(300);
  };
  // レバー音の変化（音は step.sound）。レバーを光らせる
  H.leverSound = function (s, x) {
    var lv = $('#lever');
    if (lv) restart(lv, s.tone === 'silent' ? 'lv-silent' : 'lv-high', 1200);
    if (s.tone === 'silent') return x.sleep(700);   // 無音（文字は出さない）
    return x.sleep(200);
  };
  // リール演出: 遅れスタート・消灯・止まらない
  H.reelDelay = async function (s, x) {
    var r = $('#reels'); r.classList.add('paused');
    await x.sleep(s.ms || 400);
    r.classList.remove('paused');
  };
  H.reelDark = function (s, x) { $('#reels').classList.add('dark'); return x.sleep(350); };
  H.reelHold = async function (s, x) {
    var r = $('#reels'); r.classList.add('hold');
    await x.sleep(s.ms || 1200);
    r.classList.remove('hold');
  };
  // レア小役の違和感: 枠の光・ランプ（停止音は slot.js が変える）
  H.rareSign = function (s, x) {
    $('#reels').classList.add('rare');
    var old = L.cab.querySelector('.lamp'); if (old) old.remove();
    x.mk(L.cab, 'lamp keep ' + (s.lamp === 'blink' ? 'blink' : 'glow') + ' k-' + esc(s.koyaku));
    return x.sleep(0);
  };
  H.zenchoAura = function (s, x) { var d = x.mk(L.lcd, 'aura'); gone(d, 1100); return x.sleep(600); };

  // ── PUSH ボタン（単押し・長押し・連打）。オート中・倍速中は自動で押す。放置しても 15 秒で自動 ──
  var push = null; // 表示中の PUSH { kind, hold, start, mash, done }
  function pushUI(s, x) {
    return new Promise(function (resolve) {
      var c = s.color | 0, kind = ['press', 'long', 'mash'].indexOf(s.kind) >= 0 ? s.kind : 'press';
      var label = { press: 'PUSH!', long: '長押し！', mash: '連打！！' }[kind];
      var d = x.mk(L.cab, 'pushw c' + c + ' k-' + kind,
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
      // タッチの既定動作（長押しの選択・メニュー・ダブルタップ拡大）を止める。押す処理は pointerdown/up だけ
      btn.addEventListener('touchstart', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
      btn.addEventListener('touchend', function (e) { if (e.cancelable) e.preventDefault(); p.up(); }, { passive: false });
      btn.addEventListener('pointerup', function () { p.up(); });
      btn.addEventListener('pointerleave', function () { p.up(); });
      btn.addEventListener('pointercancel', function () { p.up(); });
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
  // スマホの長押し・連打: 台・演出・バー・AT 終了画面では長押しメニュー・文字選択・ドラッグを出さない（入力欄・選択欄は除く）
  var NOSEL = '#cab, .stg-fly, #slot-bar, #end-ov';
  function inSlotUi(t) {
    if (!t || !t.closest) t = t && t.parentElement;
    return !!(t && t.closest && t.closest(NOSEL) && !t.closest('input, select, textarea'));
  }
  ['contextmenu', 'selectstart', 'dragstart'].forEach(function (type) {
    document.addEventListener(type, function (e) { if (inSlotUi(e.target)) e.preventDefault(); });
  });

  // ── バトル（前兆の最後の 4G）。敵の強さ 1 弱 / 2 中 / 3 強 ──
  function vsHtml(s, me, foe) {
    var e = Math.max(1, Math.min(3, s.enemy | 0 || 1));
    return '<div class="vs"><span class="me ' + (me || '') + '">' + esc(cfg.avatar()) + '</span><b>VS</b>' +
      '<span class="foe e' + e + ' ' + (foe || '') + '">' + esc(cfg.enemy(e)) + '</span></div>' +
      '<div class="ename e' + e + '">' + ['', '弱敵', '中ボス', '強敵！！'][e] + '</div>';
  }
  // ── HP バトル: 液晶の HP バー（敵は右上、こちらは左下）。.keep なので次のレバーまで残る ──
  function hpBars(hp, e) {
    var w = L.lcd.querySelector('.hpw');
    if (!w) {
      w = mk(L.lcd, 'hpw',            // ゲームをまたいで残す（reset では消さない。バトルが終わったら endBattle）
        '<div class="hpr foe"><span class="nm"></span><div class="hpbar"><i></i><b></b></div></div>' +
        '<div class="hpr me"><span class="nm"></span><div class="hpbar"><i></i><b></b></div></div>');
    }
    var ek = Math.max(1, Math.min(3, e | 0 || 1));
    w.className = 'hpw e' + ek;
    w.querySelector('.foe .nm').textContent = cfg.enemy(ek);
    w.querySelector('.me .nm').textContent = cfg.avatar();
    if (hp) setBars(w, hp);
    return w;
  }
  function setBars(w, hp) {
    [['me', hp.me, hp.meMax], ['foe', hp.enemy, hp.enemyMax]].forEach(function (r) {
      var row = w.querySelector('.' + r[0]), pct = Math.max(0, Math.min(100, 100 * r[1] / (r[2] || 1)));
      row.querySelector('i').style.width = pct + '%';
      row.querySelector('b').textContent = r[1] + ' / ' + r[2];
      row.classList.toggle('low', pct <= 25);
    });
    if (BF) BF.bars(w, hp);   // ピンチ（js/slot-stage-battle.js）
  }
  // バトル専用の演出（js/slot-stage-battle.js が setBattleFx で入れる）: 仲間・ゲージ・コンボ・ピンチ・溜め・戦場・違和感
  var BF = null;
  // ダメージの表示（確定の「???」は数字を隠す。HP バーはサーバーの値どおりに動く）
  function dmgText(s, n) { return s && s.qqq ? '???' : String(n); }
  // ダメージの数字（行の上に浮かぶ）
  function dmgPop(x, row, text, cls) { var d = x.mk(row, 'dmg ' + (cls || ''), text); gone(d, 1000); restart(row, 'hit', 450); }
  // 1 回の攻防（停止ごと・止まらない）。who = 攻撃した側、hits = ダメージ（連続攻撃は 1 発ずつ数字を出して HP を減らす）
  var HP_TEXT = { me: { hit: '攻撃！', combo: '連続攻撃！！', crit: '会心の一撃！！', guard: '攻撃…ガードされた', counter: '反撃！！' },
                  enemy: { hit: '敵の攻撃！', combo: '敵の連続攻撃！', crit: '敵の痛恨の一撃！', dodge: '回避！', guard: 'ガード！', phantom: '敵の攻撃！' } };
  // from から hits を 1 発ずつ減らしながらバーと数字を出す。1 発ごとに 数字・バーの段・揺れ・打撃音（間は 約300ms、会心は少し長く光る）
  var HIT_GAP = 300;
  // 液晶の VS（#lcd-ava.vs の左 = 自分・右 = 敵）。なければ HP バーの名前
  function fighters() {
    var v = document.querySelector('#lcd-ava.vs');
    var sp = v ? v.querySelectorAll('span') : [];
    var w = L.lcd.querySelector('.hpw');
    return { me: sp[0] || (w && w.querySelector('.me .nm')), foe: sp[2] || (w && w.querySelector('.foe .nm')) };
  }
  // 突進（行って当たって戻る）。ms は全体の長さ、当たるのは 45% の所。phantom はすり抜けて半透明
  function dash(mine, ms, opts) {
    opts = opts || {};
    var f = fighters(), a = opts.actor || (mine ? f.me : f.foe), b = opts.target || (mine ? f.foe : f.me);
    if (!a || !a.animate) return;
    var ra = a.getBoundingClientRect(), rb = b ? b.getBoundingClientRect() : ra;
    var dx = (rb.left + rb.width / 2) - (ra.left + ra.width / 2), dy = (rb.top + rb.height / 2) - (ra.top + ra.height / 2);
    var k = opts.through ? 1.25 : 0.72;
    var mid = 'translate(' + Math.round(dx * k) + 'px,' + Math.round(dy * k) + 'px) scale(' + (opts.crit ? 1.35 : 1.15) + ')';
    try {
      a.animate([{ transform: 'none', opacity: 1 }, { transform: mid, opacity: opts.through ? 0.35 : 1, offset: 0.45 }, { transform: 'none', opacity: 1 }],
                { duration: ms / spd(), easing: 'ease-in-out' });
      if (b && !opts.through && !opts.miss) setTimeout(function () {
        try { b.animate([{ transform: 'none' }, { transform: 'translateX(' + (mine ? 6 : -6) + 'px) rotate(' + (mine ? 8 : -8) + 'deg)' }, { transform: 'none' }], { duration: 180 / spd() }); } catch (e) { /* 無視 */ }
      }, ms * 0.45 / spd());
    } catch (e) { /* 古いブラウザは動かさない */ }
  }
  async function hpHits(x, w, s, mine, actor) {
    var row = w.querySelector(mine ? '.foe' : '.me'), cur = { me: s.from.me, meMax: s.from.meMax, enemy: s.from.enemy, enemyMax: s.from.enemyMax };
    var hits = s.hits || [];
    for (var i = 0; i < hits.length; i++) {
      var crit = s.kind === 'crit' || s.kind === 'charge' || (hits.length > 1 && i === hits.length - 1);
      var per = crit ? HIT_GAP + 120 : HIT_GAP;
      dash(mine, per, { crit: crit, actor: actor });
      await x.sleep(per * 0.45);
      if (mine) cur.enemy = Math.max(0, cur.enemy - hits[i]); else cur.me = Math.max(0, cur.me - hits[i]);   // 決着の一撃はオーバーキル（0 で止める）
      setBars(w, cur);
      dmgPop(x, row, (hits.length > 1 ? (i + 1) + 'HIT ' : '') + '-' + dmgText(s, hits[i]), (crit ? 'crit' : '') + (s.qqq ? ' qqq' : '') + (s.special ? ' sp' : ''));
      snd('battle_hit', { pitch: i, volume: crit ? 1 : 0.75 });
      if (crit) { var f = x.mk(L.lcd, 'flash c' + (mine ? 4 : 3)); gone(f, 450); }
      if (mine) restart(L.lcd, 'hitjolt', 160); else shake(false);
      await x.sleep(per * 0.55);
    }
    setBars(w, s.to);
  }

  // 攻防は順番待ち（新しい攻防が来ても前の攻防を打ち切らずに続ける）。待ちが 約3秒 を超えたら早送り。
  // 停止は待たせない（ハンドラはすぐ返る）。全停止後は slot.js が hpDone で見せ終わるのを待つ。レバー（reset）で捨てる
  var hpQ = { chain: Promise.resolve(), backlog: 0, gen: 0 };
  function hpCost(s) {
    var n = (s.hits || []).length;
    if (s.kind === 'counter') return 1500;
    if (s.kind === 'magic') return 1700;
    if (s.kind === 'ally') return 1100 + n * HIT_GAP;
    return 220 + Math.max(0, n - 1) * HIT_GAP + (s.kind === 'crit' ? 120 : 0) + 450;
  }
  function QCtx(gen, fast) { this.els = []; this.gen = gen; this.fast = fast; }
  QCtx.prototype.mk = function (parent, cls, html) { var d = mk(parent, cls, html); this.els.push(d); return d; };
  QCtx.prototype.sleep = function (ms) { var self = this; return sleep(ms * self.fast).then(function () { if (hpQ.gen !== self.gen) throw CANCEL; }); };
  async function hpRun(s, x) {
    // BATTLE START の帯が残っていたら消して、突進を見せる
    Array.prototype.forEach.call(L.lcd.querySelectorAll('.battle.start'), function (n) { n.remove(); });
    var mine = s.who === 'me' || s.who === 'ally', c = s.color | 0, w = hpBars(s.from, s.enemy);
    if (BF) await BF.pre(s, x, w);                // 駆けつけ・必殺技・溜め攻撃・敵のおびえ（攻防の前）
    var actor = s.who === 'ally' && BF ? BF.actor(s, w) : null;   // 仲間の攻撃は仲間のアバターから
    var txt = (HP_TEXT[mine ? 'me' : 'enemy'] || {})[s.kind] || '';
    if ((s.hits || []).length > 1) txt = (mine ? '連続攻撃 ' : '敵の連続攻撃 ') + s.hits.length + 'HIT！';
    if (s.kind === 'magic') txt = MAGIC[s.element] ? MAGIC[s.element].name : '魔法！！';
    if (s.who === 'ally' && !actor) { s.allyInfo = (cfg.rivalInfo && cfg.rivalInfo()) || { avatar: cfg.rival(), name: '' }; txt = s.allyInfo.name ? s.allyInfo.name + ' 参戦！！' : '仲間 参戦！！'; }
    if (BF) txt = BF.text(s, txt);
    gone(x.mk(L.lcd, 'hp-act ' + (mine ? 'mine' : 'theirs') + ' k-' + s.kind + ' c' + c + (s.element ? ' el-' + esc(s.element) : '') + (s.who === 'ally' ? ' by-ally' : ''), esc(txt)), 1000 + ((s.hits || []).length - 1) * HIT_GAP);
    if (mine && (s.kind === 'crit' || s.kind === 'combo')) { var f = x.mk(L.lcd, 'flash c' + Math.max(3, c)); gone(f, 500); burst(L.lcd, Math.max(3, c)); shake(true); }
    await x.sleep(160);
    if (s.noEffect && BF && !(s.hits || []).length) await BF.noEffect(x, w, s);   // 効かない攻撃（違和感）: 当たったのに HP は減らない
    else if (s.kind === 'phantom') {
      // すり抜け: 敵の攻撃がこちらをすり抜ける（ダメージ 0）。幽霊のように半透明で通り過ぎる
      setBars(w, s.to);
      var g = x.mk(L.lcd, 'phantom', esc(cfg.enemy(s.enemy)));
      gone(g, 900);
      dash(false, 420, { through: true });
      await x.sleep(380);
      dmgPop(x, w.querySelector('.me'), 'MISS', 'miss phantom');
      snd('blackout', { volume: 0.35 });
    } else if (s.kind === 'dodge') { dash(false, HIT_GAP, { miss: true }); await x.sleep(HIT_GAP * 0.45); setBars(w, s.to); dmgPop(x, w.querySelector('.me'), 'MISS', 'miss'); snd('push_press', { volume: 0.4 }); }
    else if (s.kind === 'counter' && (s.hits || []).length) await hpCounter(x, w, s, actor);
    else if (s.kind === 'magic' && (s.hits || []).length) await hpMagic(x, w, s, actor);
    else if (s.who === 'ally' && (s.hits || []).length && (s.kind === 'ally' || !actor)) await hpAlly(x, w, s, actor);
    else if (!(s.hits || []).length) { dash(mine, HIT_GAP, { miss: true, actor: actor }); await x.sleep(HIT_GAP * 0.45); setBars(w, s.to); dmgPop(x, w.querySelector(mine ? '.foe' : '.me'), 'GUARD', 'miss'); snd('push_press', { volume: 0.4 }); }
    else await hpHits(x, w, s, mine, actor);
    if (BF) await BF.post(s, x, w);               // ゲージ・コンボ・声援・違和感・溜めの警告（攻防の後）
    await x.sleep(280);
  }
  // ── 新しい攻防: 反撃・魔法・仲間参戦 ──
  var MAGIC = { fire: { name: 'ファイア！！', col: '#ff4a2a', snd: 'magic_fire', ic: '🔥' },
                ice: { name: 'ブリザード！！', col: '#6fd3ff', snd: 'magic_ice', ic: '❄' },
                thunder: { name: 'サンダー！！', col: '#ffe14a', snd: 'magic_thunder', ic: '⚡' } };
  function center(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  // 画面全体の層に弾を出して a → b へ飛ばす（ms）。戻り値は着弾まで待つ Promise
  function shot(x, a, b, cls, html, ms) {
    if (!a || !b) return x.sleep(ms);
    var p = center(a), q = center(b), d = x.mk(L.fly, 'bshot ' + cls, html || '');
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    try { d.animate([{ transform: 'translate(-50%,-50%) scale(.6)' }, { transform: 'translate(calc(-50% + ' + Math.round(q.x - p.x) + 'px),calc(-50% + ' + Math.round(q.y - p.y) + 'px)) scale(1.3)' }],
                    { duration: ms / spd(), easing: 'ease-in', fill: 'forwards' }); } catch (e) { /* 動かさない */ }
    gone(d, ms + 40);
    return x.sleep(ms);
  }
  function fxAt(x, el, cls, ms, html) {
    if (!el) return null;
    var p = center(el), d = x.mk(L.fly, cls, html || '');
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    gone(d, ms);
    return d;
  }
  // 反撃: 敵が突っ込んでくる → こちらが受け流して光る（ダメージなし）→ 攻撃が跳ね返って敵に当たる
  // actor = 反撃タイプの仲間（仲間がこちらの前に飛び出して受け止め、仲間から跳ね返す）
  async function hpCounter(x, w, s, actor) {
    var f = fighters(), dmg = (s.hits || []).reduce(function (a, b) { return a + b; }, 0);
    var guard = actor || f.me;
    if (actor && actor.animate && f.me) {
      var ra = actor.getBoundingClientRect(), rm = f.me.getBoundingClientRect();
      var tx = Math.round(rm.left + rm.width * 0.9 - ra.left), ty = Math.round(rm.top - ra.top);
      try { actor.animate([{ transform: 'none' }, { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(1.5)', offset: 0.25 },
                           { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(1.5)', offset: 0.8 }, { transform: 'none' }],
                          { duration: 1500 / spd(), easing: 'ease-out' }); } catch (e) { /* 動かさない */ }
      await x.sleep(260);
    }
    dash(false, 520, { target: guard });
    await x.sleep(520 * 0.42);
    fxAt(x, guard, 'bparry' + (actor ? ' ally' : ''), 520);
    snd('parry');
    var fl = x.mk(L.lcd, 'flash c0'); gone(fl, 380);
    restart(L.lcd, 'hitjolt', 160);
    await x.sleep(260);
    await shot(x, guard, f.foe, 'reflect', '', 320);
    setBars(w, s.to);
    fxAt(x, f.foe, 'bboom c4', 600);
    dmgPop(x, w.querySelector('.foe'), '-' + dmgText(s, dmg), 'crit' + (s.qqq ? ' qqq' : ''));
    snd('battle_hit', { pitch: 3 });
    shake(false);
    await x.sleep(300);
  }
  // 魔法: こちらの足もとに魔法陣 → 属性の色の弾 → 爆発・大きい数字
  async function hpMagic(x, w, s, actor) {
    var f = fighters(), m = MAGIC[s.element] || MAGIC.fire, el = MAGIC[s.element] ? s.element : 'fire';
    var dmg = (s.hits || []).reduce(function (a, b) { return a + b; }, 0), src = actor || f.me;
    if (actor) restart(actor, 'pm-cast', 900);
    var circle = fxAt(x, src, 'bcircle el-' + el + (actor ? ' small' : ''), 1200);
    if (circle) circle.style.setProperty('--mc', m.col);
    snd(m.snd);
    await x.sleep(520);
    var sh = shot(x, src, f.foe, 'magic el-' + el, esc(m.ic), 340);
    await sh;
    var ex = fxAt(x, f.foe, 'bboom magic el-' + el, 800);
    if (ex) ex.style.setProperty('--mc', m.col);
    var fl = x.mk(L.lcd, 'flash el-' + el); fl.style.background = m.col; gone(fl, 450);
    setBars(w, s.to);
    dmgPop(x, w.querySelector('.foe'), '-' + dmgText(s, dmg), 'crit magic el-' + el + (s.qqq ? ' qqq' : ''));
    shake(true);
    await x.sleep(560);
  }
  // 仲間参戦: 速報・ランキングの誰か（アバター・名前は esc）が横から飛び込んで連続攻撃。この後のこちらの追撃まで残る
  async function hpAlly(x, w, s, actor) {
    var info = s.allyInfo || {}, hits = s.hits || [], f = fighters();
    var a = actor;
    if (!a) {
      a = mk(L.lcd, 'ally-ch', esc(info.avatar || '👑'));
      gone(a, 1500 + hits.length * HIT_GAP + 1800);   // 追撃（次の攻防）の間も横にいる
      snd('ally_in');
      await x.sleep(560);
    } else await x.sleep(120);
    var cur = { me: s.from.me, meMax: s.from.meMax, enemy: s.from.enemy, enemyMax: s.from.enemyMax }, row = w.querySelector('.foe');
    for (var i = 0; i < hits.length; i++) {
      var last = i === hits.length - 1;
      try {
        var ra = a.getBoundingClientRect(), rb = f.foe ? f.foe.getBoundingClientRect() : ra;
        a.animate([{ transform: 'none' }, { transform: 'translate(' + Math.round((rb.left - ra.left) * 0.8) + 'px,' + Math.round((rb.top - ra.top) * 0.8) + 'px) scale(1.2)', offset: 0.45 }, { transform: 'none' }],
                  { duration: HIT_GAP / spd(), easing: 'ease-in-out' });
      } catch (e) { /* 動かさない */ }
      await x.sleep(HIT_GAP * 0.45);
      cur.enemy = Math.max(0, cur.enemy - hits[i]); setBars(w, cur);
      dmgPop(x, row, (i + 1) + 'HIT -' + dmgText(s, hits[i]), (last ? 'crit ally' : 'ally') + (s.qqq ? ' qqq' : ''));
      snd('battle_hit', { pitch: i * 2, volume: last ? 1 : 0.7 });
      restart(L.lcd, 'hitjolt', 160);
      await x.sleep(HIT_GAP * 0.55);
    }
    setBars(w, s.to);
    if (!actor) a.classList.add('side');
    await x.sleep(200);
  }
  // 攻防の順番待ちに fn(x) を入れる（cost = 見せる長さの目安 ms）。戻り値はこれを見せ終わるまで
  function enqueue(cost, fn) {
    var gen = hpQ.gen;
    hpQ.backlog += cost;
    hpQ.chain = hpQ.chain.then(function () {
      if (gen !== hpQ.gen) return;
      var x = new QCtx(gen, hpQ.backlog > 3000 + cost ? 0.35 : 1);   // 前の待ちが長すぎるときは早送り
      return Promise.resolve(fn(x)).catch(function (e) { if (e !== CANCEL) console.error('[stage] hp', e); });
    }).then(function () { if (gen === hpQ.gen) hpQ.backlog -= cost; });
    return hpQ.chain;
  }
  H.hp = function (s) {
    var cost = hpCost(s) + (BF ? BF.cost(s) : 0);
    return enqueue(cost, function (x) { return hpRun(s, x); });   // この攻防が見せ終わるまで（lock のステップは slot.js が待つ）
  };
  // 攻防の順番待ちが終わるまで待つ（最大 ms）
  function hpDone(ms) { return Promise.race([hpQ.chain, new Promise(function (r) { setTimeout(r, (ms || 4000) / spd()); })]); }
  function hpReset() { hpQ.gen++; hpQ.backlog = 0; hpQ.chain = Promise.resolve(); }

  H.battle = async function (s, x) {
    var c = s.color | 0, d;
    if (s.hp && s.phase !== 'finish') hpBars(s.hp, s.enemy);
    if (BF && s.hp && s.phase !== 'finish' && s.phase !== 'chance') BF.lever(s, hpBars(null, s.enemy));   // 仲間・ゲージ・戦場（ゲームをまたいで残す）
    if (BF && s.phase === 'finish') BF.finish(s);
    if (s.promo) $('#cab').classList.add('promo-bt');   // AT の上の昇格バトル: 液晶のアバターをうすくして HP バーの攻防を見せる（数字は残す）
    if (s.phase === 'finish' && s.to) {
      // 最後の一撃（サーバーの KO。勝ち = 敵 0・負け = こちら 0）。こちらが瀕死なら「逆転」、敵があと少しなら「あと一撃…」
      var w = hpBars(s.from, s.enemy), win0 = s.result === 'win';
      gone(x.mk(L.lcd, 'hp-act ' + (win0 ? 'mine c4' : 'theirs'), win0 ? 'とどめの' + ((s.hits || []).length > 1 ? s.hits.length + '連撃！！' : '一撃！！') : '敵の猛攻！'), 1000);
      if (s.hits && s.hits.length) await hpHits(x, w, { from: s.from, to: s.to, hits: s.hits, kind: 'crit' }, win0);
      else { setBars(w, s.to); dmgPop(x, w.querySelector(win0 ? '.foe' : '.me'), '-' + (s.dmg | 0), 'crit'); }
      gone(x.mk(L.lcd, 'ko' + (win0 ? '' : ' lose'), 'K.O.!!'), 900);
      shake(true);
      await x.sleep(800);
    }
    if (s.phase === 'start' || s.phase === 'promoStart') {
      var promo = s.phase === 'promoStart';   // AT 本編の昇格バトル（最初のゲームだけ帯を出す）
      if (promo && s.hp) hpBars(s.hp, s.enemy);
      d = x.mk(L.lcd, 'battle start' + (promo ? ' promo' : ''), '<div class="bt">' + (promo ? '極への昇格バトル' : 'BATTLE START!!') + '</div>' + vsHtml(s));
      shake(false); await x.sleep(promo ? 1500 : 1300);
    } else if (s.phase === 'round' || s.phase === 'final') {
      return;                                   // 途中・決着のゲームは HP バーと攻防だけ（帯は出さない）
    } else if (s.phase === 'chance') {
      var mv = { attack: '攻撃！', dodge: '回避！', counter: '反撃！！', special: '必殺技！！！' }[s.move] || 'チャンス！';
      d = x.mk(L.lcd, 'battle chance c' + c + ' mv-' + esc(s.move || 'attack'), vsHtml(s, 'act', s.move === 'dodge' ? '' : 'hit') + '<div class="mv c' + c + '">' + mv + '</div>');
      if (c >= 3) shake(c >= 4);
      await x.sleep(850);
    } else {
      var win = s.result === 'win';
      d = x.mk(L.lcd, 'battle finish ' + (win ? 'win' : 'lose') + (s.special ? ' special' : ''),
        vsHtml(s, win ? 'act' : 'down', win ? 'boom' : 'act') + '<div class="bt">' + (win ? (s.special ? '必殺！！撃破！！' : '撃破！！') : s.promo ? '……' : '敗北……') + '</div>');
      if (win) { shake(true); burst(L.lcd, s.special ? 4 : 3); }
      await x.sleep(win ? 1400 : 1300);
    }
    d.classList.add('out'); gone(d, 250);
  };

  // ── 告知（確定系） ──
  H.revive = async function (s, x) {
    var d = x.mk(L.cab, 'revive', '<div class="crack">……</div>');
    await x.sleep(700);
    d.innerHTML = '<div class="rv">復活！！</div>';
    d.classList.add('go'); shake(true); confetti(L.cab, 30, true);
    await x.sleep(1100); d.remove();
  };
  H.blackout = async function (s, x) {
    var d = x.mk(L.cab, 'blackout');
    await x.sleep(s.ms || 900);
    d.classList.add('out'); gone(d, 300);
  };
  H.kyuin = async function (s, x) {
    var gako = s.variant === 'gako';
    // 枠の光は別の要素（#cab の animation は揺れに使うので取り合わない）
    var f = x.mk(L.cab, 'kyuin-frame ' + (gako ? 'gako' : 'kyuin'));
    var d = x.mk(L.cab, 'kyuin-t' + (gako ? ' g' : ''), gako ? 'ガコッ！' : 'キュイン！！');
    await x.sleep(1000); d.remove();
    gone(f, 400);
  };
  H.freeze = async function (s, x) {
    var r = $('#reels'), d = x.mk(L.cab, 'freeze-ov', '<div>……</div>');
    if (s.reverse) r.classList.add('reverse');
    $('#lcd').classList.add('frozen');
    await x.sleep((s.ms || 3000) * 0.75);
    d.innerHTML = '<div class="kw">極</div>'; shake(true);
    await x.sleep((s.ms || 3000) * 0.25 + 500);
    r.classList.remove('reverse'); $('#lcd').classList.remove('frozen');
    d.classList.add('out'); gone(d, 300);
  };
  H.rainbow = async function (s, x) {
    var d = x.mk(L.cab, 'rainbow-ov', '<div class="rt">' + esc(s.text || '確定！！') + '</div>');
    shake(true); confetti(L.cab, 40, true);
    await x.sleep(1800);
    d.classList.add('out'); gone(d, 300);
  };
  // ナビ: ①②③ を光らせる（音は押す順に音程を上げる）
  H.navi = async function (s, x) {
    var marks = $('#navi-marks');
    if (marks) restart(marks, 'pulse', 700);
    for (var k = 0; k < 3; k++) { snd('navi', { pitch: k }); await x.sleep(110); }
  };

  // ── 再生の文脈 ──
  // ハンドラは x.mk / x.sleep を使う。止まらない演出（background）は次のタイミングが来たら kill され、
  // その時点で x.sleep が CANCEL を投げて続きを打ち切り、作った要素（.keep 以外）を消す（演出が積み重ならない）
  var CANCEL = { cancelled: true };
  function Ctx() { this.els = []; this.dead = false; }
  Ctx.prototype.mk = function (parent, cls, html) { var d = mk(parent, cls, html); this.els.push(d); return d; };
  Ctx.prototype.sleep = function (ms) { var self = this; return sleep(ms).then(function () { if (self.dead) throw CANCEL; }); };
  Ctx.prototype.kill = function () {
    this.dead = true;
    this.els.forEach(function (d) { if (d.parentNode && !d.classList.contains('keep')) d.parentNode.removeChild(d); });
  };

  // ── 公開 ──
  function play(step, x) {
    if (!step || !H[step.type]) return Promise.resolve();
    init();
    x = x || new Ctx();
    if (step.sound && !OWN_SOUND[step.type]) snd(step.sound);
    hooks.step.forEach(function (fn) { try { fn(step); } catch (e) { /* 見た目の付け足しで止めない */ } });
    var fail = function (e) { if (e !== CANCEL) console.error('[stage]', step.type, e); };
    try { return Promise.resolve(H[step.type](step, x)).catch(fail); }
    catch (e) { fail(e); return Promise.resolve(); }
  }
  // 順番に再生して待つ（after / next・リールを待たせる演出）
  async function playAll(steps) { for (var i = 0; i < (steps || []).length; i++) await play(steps[i]); }
  // 止まらない演出: 待たずに裏で順番に再生する。前の background は打ち切る
  var bg = null;
  var bgRun = null;
  function background(steps) {
    if (!steps || !steps.length) return Promise.resolve();   // 新しい演出がなければ、前の演出はそのまま
    cancelBg();
    var x = bg = new Ctx();
    bgRun = (async function () {
      for (var i = 0; i < steps.length && !x.dead; i++) await play(steps[i], x);
      if (bg === x) bg = null;
    })();
    return bgRun;
  }
  function cancelBg() { if (bg) { bg.kill(); bg = null; } }
  // 裏の演出が終わるのを待つ（最大 ms）
  function bgDone(ms) {
    if (!bg || !bgRun) return Promise.resolve();
    return Promise.race([bgRun, new Promise(function (r) { setTimeout(r, (ms || 2500) / spd()); })]);
  }
  // 1 ゲーム分の残りもの（色・消灯・セリフ・ランプ）を片付ける
  function reset() {
    cancelBg();
    hpReset();
    hooks.reset.forEach(function (fn) { try { fn(); } catch (e) { /* 片付けで止めない */ } });
    init();
    Array.prototype.slice.call(document.querySelectorAll('.stg .keep')).forEach(function (n) { n.remove(); });
    Array.prototype.slice.call(document.querySelectorAll('.stg .ally-ch')).forEach(function (n) { n.remove(); });   // 仲間（次のゲームには残さない）
    var r = $('#reels'); if (r) r.classList.remove('dark', 'rare', 'hold', 'paused', 'reverse');
    Array.prototype.forEach.call(document.querySelectorAll('#reels .reel.tenpai'), function (n) { n.classList.remove('tenpai'); });
  }
  // ── 払い出しの「+N」: そろったライン（チェリーは左リール）に大きく出し、メダルの表示まで飛ばす ──
  // where = { line: Reels.judge の line, koyaku, label }。着いたら onLand()。flush() で今すぐ着いたことにする
  function payoutPop(n, where, onLand) {
    init();
    where = where || {};
    var from = null;
    if (where.line != null && where.line >= 0) { var ln = document.querySelectorAll('#paylines line')[where.line]; if (ln) from = ln.getBoundingClientRect(); }
    if (!from && where.koyaku === 'cherry') { var lr = document.querySelector('#reels .reel'); if (lr) from = lr.getBoundingClientRect(); }
    if (!from) from = $('#reels').getBoundingClientRect();
    var label = where.label || (where.koyaku === 'replay' ? 'REPLAY' : '');
    var d = mk(L.fly, 'paypop' + (where.koyaku === 'replay' ? ' replay' : '') + (n >= 6 ? ' big' : ''),
      (label ? '<small>' + esc(label) + '</small>' : '') + '+' + (n | 0));
    var sx = from.left + from.width / 2, sy = from.top + from.height / 2;
    d.style.left = sx + 'px'; d.style.top = sy + 'px';
    var timers = [], landed = false;
    function land() {
      if (landed) return;
      landed = true;
      timers.forEach(clearTimeout);
      if (d.parentNode) d.parentNode.removeChild(d);
      onLand();
    }
    timers.push(setTimeout(function () {
      var t = $('#bar-medals');
      var to = t ? t.getBoundingClientRect() : { left: sx, top: 0, width: 0, height: 0 };
      d.classList.add('flying');
      d.style.transform = 'translate(' + (to.left + to.width / 2 - sx) + 'px,' + (to.top + to.height / 2 - sy) + 'px) scale(.45)';
      timers.push(setTimeout(land, 520 / spd()));
    }, 480 / spd()));
    return { flush: land };
  }

  // 付け足しの見た目（筐体ランプなど）: on('step', fn(step)) = ステップの再生ごと、on('reset', fn) = ゲームごとの片付け
  var hooks = { step: [], reset: [] };
  function on(evt, fn) { if (hooks[evt]) hooks[evt].push(fn); }
  // バトルが終わった（このゲームはバトルではない）: HP バーを片付ける
  function endBattle() {
    init(); Array.prototype.forEach.call(L.lcd.querySelectorAll('.hpw'), function (n) { n.remove(); });
    if (BF) BF.end();
    var l = $('#cab'); if (l) l.classList.remove('promo-bt');
  }
  function register(type, fn, ownSound) { H[type] = fn; if (ownSound) OWN_SOUND[type] = 1; }

  window.SlotStage = {
    play: play, playAll: playAll, payoutPop: payoutPop, background: background, cancelBg: cancelBg, bgDone: bgDone, reset: reset, configure: configure, onKey: onKey, register: register, on: on, hpDone: hpDone, endBattle: endBattle,
    pushActive: function () { return !!push; }, types: function () { return Object.keys(H); },
    // slot-stage-at.js 用の小道具
    _: { $: $, sleep: sleep, esc: esc, mk: mk, gone: gone, snd: snd, shake: shake, burst: burst, confetti: confetti, restart: restart,
         layer: function (k) { init(); return L[k]; }, cfg: cfg, COLOR_TEXT: COLOR_TEXT,
         // js/slot-stage-battle.js 用
         setBattleFx: function (o) { BF = o; }, enqueue: enqueue, fighters: fighters, dash: dash, dmgPop: dmgPop, setBars: setBars,
         hpBars: hpBars, fxAt: fxAt, shot: shot, CANCEL: CANCEL }
  };
})();
