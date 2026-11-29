// バトル専用の演出（仕様 §14 とその違和感の追記）。js/slot-stage.js の HP バトルに setBattleFx で差し込む。
// シナリオの印は js/slot-scenario-battle.js（レバーの battle ステップ・hp ステップのフィールド）。
//   仲間（パーティ）: 自分の HP バーの横に並ぶ（ゲームをまたいで残す）。仲間の攻撃はその仲間のアバターから（タイプの形で）。
//   駆けつけ: 停止の攻防の前に、画面のフラッシュ → 仲間が横から飛び込んで叫ぶ → パーティの席へ（開始時に居合わせた仲間は静かに）。
//   必殺技ゲージ（満タンの攻撃で全画面の必殺技）・ピンチ（HP 3 割未満で液晶のふちが赤く脈打ち、心音）・敵の溜め（警告 → 次のゲームで大技）・
//   声援・コンボ数・戦場（序盤 → 夕焼け → 嵐と雷）・波（BGM の強さと明かり）。
//   違和感: 効かない攻撃・ゲージ暴走・ダウンからの復帰・敵のおびえ・BGM の消失、確定: 虹の HP バー・「???」ダメージ。
// 規則: HP の数字はサーバーの値（見た目だけ）。続くアニメーションは transform / opacity だけ（タブが裏なら止まる: #cab の中）。
//       待ちは x.sleep（n 倍速）、CSS は calc(ms / var(--slot-speed, 1))。他人の名前・アバターは esc する。説明の文字は出さない。
(function () {
  var S = window.SlotStage, U = S && S._;
  if (!U || !U.setBattleFx) return;
  var $ = U.$, esc = U.esc, gone = U.gone, snd = U.snd, shake = U.shake, burst = U.burst, mk = U.mk;
  function lcd() { return U.layer('lcd'); }
  function cab() { return U.layer('cab'); }
  function spd() { return window.slotSpeed || 1; }
  function cfg() { return U.cfg; }
  function restart(el, cls, ms) { if (el) U.restart(el, cls, ms); }
  function anim(el, frames, ms, o) {
    if (!el || !el.animate) return null;
    try { return el.animate(frames, Object.assign({ duration: ms / spd() }, o || {})); } catch (e) { return null; }
  }
  var STYLE_COL = { combo: '#ff6a4a', magic: '#b78cff', counter: '#5cc8ff' };

  // ゲームをまたいで覚えること（バトルが終わったら end で捨てる）
  var B = fresh();
  function fresh() { return { gauge: null, gplan: null, combo: 0, field: null, hb: null, pinch: false, over: false }; }
  function allyInfo(slot) {
    var c = cfg();
    var o = (c.allyInfo && c.allyInfo(slot)) || null;
    return o && o.avatar ? o : { avatar: ['🦊', '🐼', '🐯'][slot % 3], name: '' };
  }

  // ── パーティ（自分の HP バーの横） ──
  function party(w) {
    var p = w.querySelector('.party');
    if (!p) p = mk(w, 'party');
    return p;
  }
  function member(w, slot, style, how) {
    var p = party(w), el = p.querySelector('.pm.s' + (slot | 0));
    if (el) return el;
    var info = allyInfo(slot | 0), st = STYLE_COL[style] ? style : 'combo';
    el = mk(p, 'pm s' + (slot | 0) + ' st-' + st, '<span class="av">' + esc(info.avatar) + '</span>');
    el.dataset.slot = String(slot | 0);
    // 参戦順に並べる
    var list = Array.prototype.slice.call(p.querySelectorAll('.pm')).sort(function (a, b) { return (a.dataset.slot | 0) - (b.dataset.slot | 0); });
    list.forEach(function (n) { p.appendChild(n); });
    if (how === 'pop') restart(el, 'pop', 600);
    return el;
  }

  // ── 必殺技ゲージ ──
  function gaugeEl(w) {
    var g = w.querySelector('.bgauge');
    if (!g) g = mk(w, 'bgauge', '<span class="lb">SP</span><div class="gb"><i></i></div>');
    return g;
  }
  function setGauge(w, v, cls) {
    var g = gaugeEl(w), i = g.querySelector('i');
    v = Math.max(0, Math.min(100, v));
    i.style.transform = 'scaleX(' + (v / 100).toFixed(3) + ')';
    g.classList.toggle('full', v >= 100);
    g.classList.toggle('hi', v >= 75 && v < 100);
    if (cls) restart(g, cls, 700);
  }
  // gi 番目（ゲージに効く攻撃）の後のゲージ（このゲームの後の値 gauge・必殺技の添字 gSp から見た目の途中の値を作る）
  function gaugeAfter(gi) {
    var p = B.gplan; if (!p) return null;
    if (p.sp >= 0 && gi < p.sp) return Math.min(95, p.start + (100 - p.start) * (gi + 1) / (p.sp + 1));
    if (gi === p.sp) return 0;
    var base = p.sp >= 0 ? 0 : p.start, n = p.n - (p.sp + 1), k = gi - p.sp;
    return n > 0 ? base + (p.end - base) * k / n : p.end;
  }

  // ── コンボ数（「12 HIT!」） ──
  function combo(w, n) {
    var c = w.querySelector('.bcombo');
    if (n < 2) {
      if (c && !c.classList.contains('brk') && !c.hidden) { c.classList.add('brk'); setTimeout(function () { c.hidden = true; c.classList.remove('brk'); }, 450 / spd()); }
      B.combo = n; return;
    }
    if (!c) c = mk(w, 'bcombo', '<b></b><span>HIT!</span>');
    c.hidden = false; c.classList.remove('brk');
    c.querySelector('b').textContent = String(n | 0);
    c.className = 'bcombo' + (n >= 20 ? ' lv3' : n >= 10 ? ' lv2' : n >= 5 ? ' lv1' : '');
    if (n !== B.combo) restart(c, 'bump', 300);
    B.combo = n;
  }

  // ── ピンチ（自分の HP 3 割未満）: 液晶のふちが赤く脈打つ・心音 ──
  function pinch(w, on) {
    if (on === B.pinch) return;
    B.pinch = on;
    var p = w.querySelector('.bpinch');
    if (on && !p) p = mk(w, 'bpinch');
    if (!on && p) p.remove();
    clearInterval(B.hb); B.hb = null;
    if (on) {
      var beat = function () { if (!document.hidden && B.pinch) snd('heartbeat', { volume: 0.7 }); };
      beat();
      B.hb = setInterval(beat, 1000 / spd());
    }
  }

  // ── 戦場（序盤 → 夕焼け → 嵐と雷）と波（明かりと BGM の強さ） ──
  function field(phase, wave) {
    var l = $('#lcd'); if (!l) return;
    var f = l.querySelector('.bfield');
    if (!f) { f = document.createElement('div'); f.className = 'bfield'; f.innerHTML = '<i class="sky"></i><i class="rain"></i><i class="bolt"></i><i class="glow"></i>'; l.insertBefore(f, l.firstChild); }
    var changed = B.field && B.field !== phase;
    f.className = 'bfield f-' + phase + ' w' + (wave | 0) + (changed ? ' shift' : '');
    if (changed && phase === 'late') { snd('thunder', { volume: 0.7 }); restart(f, 'strike', 900); }
    B.field = phase;
    try { if (window.SlotAudio && window.SlotAudio.bgmIntensity) window.SlotAudio.bgmIntensity(wave | 0); } catch (e) { /* 無視 */ }
  }

  // ── 敵の溜め（警告 → 次のゲームの大技まで敵が光り続ける） ──
  function charging(on) { var c = $('#cab'); if (c) c.classList.toggle('bt-charging', !!on); }
  async function chargeWarn(x) {
    var f = U.fighters();
    charging(true);
    snd('charge_warn');
    var d = x.mk(lcd(), 'bwarn', '<span>⚠ WARNING ⚠</span>');
    gone(d, 1500);
    if (f.foe) anim(f.foe, [{ transform: 'none' }, { transform: 'scale(1.35)' }, { transform: 'scale(1.15)' }], 700, { easing: 'ease-out' });
    shake(false);
    await x.sleep(1200);
  }
  // 溜め攻撃が来る（大技・回避・跳ね返し）: 敵がふくらんで画面が赤く光る
  async function chargeRelease(x, s) {
    var f = U.fighters();
    var v = x.mk(lcd(), 'bredflash'); gone(v, 900);
    if (f.foe) anim(f.foe, [{ transform: 'none' }, { transform: 'scale(1.6)', offset: 0.6 }, { transform: 'scale(1.2)' }], 650, { easing: 'ease-in' });
    snd('charge_warn', { volume: 0.5 });
    await x.sleep(650);
    charging(false);
    if (s.kind === 'charge') { snd('charge_hit'); shake(true); }
  }

  // ── 駆けつけ（熱いサイン） ──
  async function joinFx(x, w, j) {
    var info = allyInfo(j.slot | 0), st = STYLE_COL[j.style] ? j.style : 'combo';
    snd('ally_join');
    gone(x.mk(lcd(), 'bjoin-flash st-' + st), 600);
    shake(true);
    burst(lcd(), 4);
    var d = x.mk(lcd(), 'bjoin st-' + st,
      '<i class="lines"></i><span class="av">' + esc(info.avatar) + '</span>' +
      '<span class="shout">' + esc(j.line || '助太刀する！！') + (info.name ? '<small>' + esc(info.name) + '</small>' : '') + '</span>');
    await x.sleep(1150);
    // パーティの席へ飛んでいく
    var pm = member(w, j.slot | 0, st, null);
    pm.classList.add('arriving');
    var av = d.querySelector('.av'), ra = av.getBoundingClientRect(), rb = pm.getBoundingClientRect();
    d.classList.add('leave');
    anim(av, [{ transform: 'none' }, { transform: 'translate(' + Math.round(rb.left + rb.width / 2 - (ra.left + ra.width / 2)) + 'px,' +
      Math.round(rb.top + rb.height / 2 - (ra.top + ra.height / 2)) + 'px) scale(.35)' }], 320, { easing: 'ease-in', fill: 'forwards' });
    await x.sleep(320);
    d.remove();
    pm.classList.remove('arriving');
    restart(pm, 'pop', 600);
    snd('ally_in', { volume: 0.6 });
    await x.sleep(200);
  }

  // ── 必殺技（ゲージ満タン）: 全画面 ──
  async function special(x, w, s) {
    setGauge(w, 100, 'surge');
    await x.sleep(250);
    var who = s.who === 'ally' && s.ally ? allyInfo(s.ally.slot | 0).avatar : cfg().avatar();
    snd('special_move');
    var d = x.mk(cab(), 'bsp', '<i class="rays"></i><span class="av">' + esc(who) + '</span><b>必殺技！！</b>');
    shake(true);
    await x.sleep(1250);
    d.classList.add('out'); gone(d, 250);
    burst(lcd(), 4);
  }

  // ── 違和感 ──
  // 効かない攻撃: 敵の攻撃が当たる（揺れ・光）のに HP は減らない（guard / phantom の攻防 = dealt 0 だけ）
  async function noEffect(x, w, s) {
    var f = U.fighters();
    U.dash(false, 460, {});
    await x.sleep(460 * 0.45);
    var fl = x.mk(lcd(), 'flash c0'); gone(fl, 380);
    restart(w.querySelector('.me'), 'hit', 450);
    shake(false);
    snd('battle_hit', { volume: 0.9 });
    U.setBars(w, s.to);
    if (f.me) U.fxAt(x, f.me, 'bnoeff', 800);
    U.dmgPop(x, w.querySelector('.me'), '0', 'noeff');
    await x.sleep(260);
    snd('no_effect');
    await x.sleep(520);
  }
  // ダウンからの復帰: 自分が倒れ込む → 何事もなく立ち上がる
  async function down(x) {
    var f = U.fighters(); if (!f.me) return;
    var dim = x.mk(lcd(), 'bdim'); gone(dim, 1500);
    snd('blackout', { volume: 0.35 });
    anim(f.me, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(8px) rotate(-85deg)', opacity: 0.55, offset: 0.2 },
                { transform: 'translateY(8px) rotate(-85deg)', opacity: 0.55, offset: 0.7 }, { transform: 'translateY(-6px) rotate(0)', opacity: 1, offset: 0.85 },
                { transform: 'none', opacity: 1 }], 1400, { easing: 'ease-in-out' });
    await x.sleep(1000);
    snd('push_press', { volume: 0.6 });
    await x.sleep(400);
  }
  // 敵のおびえ: 攻撃の前に後ずさりして震える（セリフは「……」）
  async function fear(x) {
    var f = U.fighters(); if (!f.foe) return;
    anim(f.foe, [{ transform: 'none' }, { transform: 'translateX(16px)', offset: 0.3 }, { transform: 'translateX(13px)', offset: 0.45 },
                 { transform: 'translateX(17px)', offset: 0.6 }, { transform: 'translateX(14px)', offset: 0.75 }, { transform: 'none' }], 700, {});
    await x.sleep(700);
  }
  // ゲージ暴走: 攻撃していないのに一気に満タン → 元の値に戻る
  async function surge(x, w) {
    var g = gaugeEl(w), i = g.querySelector('i'), back = i.style.transform;
    snd('stepup', { step: 5, pitch: 8 });
    setGauge(w, 100, 'surge');
    await x.sleep(700);
    i.style.transform = back; g.classList.remove('full');
    await x.sleep(150);
  }

  // ── 声援（仲間の吹き出し・短い掛け声だけ） ──
  function cheer(w, c) {
    var pm = w.querySelector('.party .pm.s' + (c.slot | 0)); if (!pm) return;
    var b = mk(pm, 'bub', esc(c.text));
    gone(b, 1500);
    snd('notif', { pitch: 5, volume: 0.35 });
  }

  // ゲームごとの片付け: 打ち切られた攻防（順番待ちが捨てられた）の一時的な要素が残らないように
  S.on('reset', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.stg .bjoin, .stg .bjoin-flash, .stg .bsp, .stg .bwarn, .stg .bdim, .stg .bredflash, .hpw .pm.arriving'),
      function (n) { if (n.classList.contains('pm')) n.classList.remove('arriving'); else n.remove(); });
  });

  // ── slot-stage.js から呼ばれる口 ──
  U.setBattleFx({
    // レバー（battle ステップ・ゲームの最初）: パーティ・ゲージ・戦場を今のゲームに合わせる（読み込み直しても戻る）
    lever: function (s, w) {
      B.over = false;
      if (s.phase === 'start' || s.phase === 'promoStart') { clearInterval(B.hb); B = fresh(); var p = w.querySelector('.party'); if (p) p.innerHTML = ''; }
      (s.joinsStart || []).forEach(function (slot) {   // 開始時に居合わせた仲間（まれ）: 静かに
        var a = (s.party || []).filter(function (p) { return p.slot === slot; })[0] || { slot: slot, style: 'combo' };
        if (!w.querySelector('.party .pm.s' + slot)) { member(w, a.slot, a.style, 'pop'); snd('ally_in', { volume: 0.45 }); }
      });
      (s.party || []).forEach(function (a) { member(w, a.slot, a.style, null); });
      var end = Math.max(0, Math.min(99, s.gauge | 0));
      var start = B.gauge != null ? B.gauge : (s.gSp >= 0 ? 60 : Math.max(0, end - 12 * (s.gN | 0)));
      B.gplan = { start: start, end: end, n: s.gN | 0, sp: s.gSp == null ? -1 : s.gSp };
      setGauge(w, start);
      B.gauge = end;
      if (B.combo >= 2) combo(w, B.combo);
      field(s.field || 'early', s.wave | 0);
      if (s.charged) charging(true);
      if (s.hp) pinch(w, s.hp.me > 0 && s.hp.me < 0.3 * (s.hp.meMax || 100));
      if (s.bgmCut) setTimeout(function () { try { window.SlotAudio && window.SlotAudio.bgmCut && window.SlotAudio.bgmCut(s.bgmCut); } catch (e) { /* 無視 */ } }, 500 / spd());
    },
    cost: function (s) {
      return (s.join ? s.join.length * 1700 : 0) + (s.special ? 1500 : 0) + (s.charge ? 650 : 0) + (s.down ? 1400 : 0) +
             (s.fear ? 700 : 0) + (s.chargeWarn ? 1200 : 0) + (s.noEffect ? 600 : 0) + (s.surge ? 850 : 0);
    },
    pre: async function (s, x, w) {
      if (s.join) for (var i = 0; i < s.join.length; i++) await joinFx(x, w, s.join[i]);
      if (s.charge) await chargeRelease(x, s);
      if (s.fear && s.who === 'enemy') await fear(x);
      if (s.special) await special(x, w, s);
    },
    actor: function (s, w) { return s.ally ? member(w, s.ally.slot, s.ally.style, 'pop') : null; },
    text: function (s, txt) {
      if (s.fear && s.who === 'enemy') return '……';
      if (s.noEffect) return '敵の攻撃！';   // 効かない攻撃: 当たったように見せる
      if (s.charge) return s.kind === 'charge' ? '敵の大技！！' : s.kind === 'dodge' ? '大技を回避！！' : '大技を跳ね返した！！';
      if (s.link) return s.who === 'ally' ? '連携攻撃！！' : '連携フィニッシュ！！';
      if (s.who === 'ally' && s.ally) {
        if (s.kind === 'counter') return 'カウンター！！';
        if (s.kind === 'magic') return txt;
        return (s.hits || []).length > 1 ? '連続攻撃 ' + s.hits.length + 'HIT！' : '援護攻撃！';
      }
      return txt;
    },
    noEffect: noEffect,
    post: async function (s, x, w) {
      var ours = s.who === 'me' || s.who === 'ally';
      if (s.gi != null) { var g = gaugeAfter(s.gi); if (g != null) setGauge(w, g, s.special ? 'drain' : null); }
      if (ours && typeof s.combo === 'number') combo(w, s.combo);
      else if (!ours && (s.dealt | 0) > 0) combo(w, 0);
      if (s.rainbowHp) { var fb = w.querySelector('.foe .hpbar'); if (fb) restart(fb, 'rb', 1900); snd('kiwami_up', { volume: 0.55 }); await x.sleep(500); }
      if (s.cheer) cheer(w, s.cheer);
      if (s.surge) await surge(x, w);
      if (s.down && s.who === 'enemy') await down(x);
      if (s.chargeWarn) await chargeWarn(x);
    },
    bars: function (w, hp) { if (hp && hp.meMax) pinch(w, !B.over && hp.me > 0 && hp.me < 0.3 * hp.meMax); },
    // 決着（KO）: ピンチ・溜めの光を止める（この後の HP の動きではピンチに戻さない）
    finish: function () { B.over = true; pinch(lcd().querySelector('.hpw') || lcd(), false); charging(false); },
    end: function () {
      clearInterval(B.hb);
      B = fresh();
      charging(false);
      var f = document.querySelector('#lcd .bfield'); if (f) f.remove();
      try { if (window.SlotAudio && window.SlotAudio.bgmIntensity) window.SlotAudio.bgmIntensity(0); } catch (e) { /* 無視 */ }
    }
  });
})();
