// 演出の確認ページ（slot-fx.html）。サーバー・ログイン不要（静的ファイルだけ）。
// SlotStage に register された step type を全部一覧にし（名前・分類は js/slot-fx-catalog.js。無いものは「その他」に type のまま）、
// 選んだ熱さ・速さ・タイミングで再生する。台・リール・液晶は slot.html と同じ部品（SlotStage / SlotView / styles）。
// 演出に必要な場面（AT の液晶・継続チャレンジのメーター・バトルの HP バー・リールの止まり方など）は見本の値で作る。結果やメダルには関わらない。
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var Stage = window.SlotStage, View = window.SlotView, Reels = window.SlotReels, Cat = window.SlotFxCatalog || { CATS: [], ENTRIES: {} };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function spd() { return window.slotSpeed || 1; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms / spd()); }); }
  var HEAT_COL = ['#e8e8f0', '#3a8ee6', '#2fbf5f', '#ee2b36', '#ffc61a', 'linear-gradient(90deg,#f33,#ff3,#3f6,#39f,#93f)'];

  // ── リール（slot.js と同じ並べ方） ──
  var H = 52, strips = Array.prototype.slice.call(document.querySelectorAll('#reels .strip'));
  function symHtml(s) {
    if (s === '7') return '<div class="sym s7">7</div>';
    if (s === 'BAR') return '<div class="sym sbar"><span>BAR</span></div>';
    return '<div class="sym">' + s + '</div>';
  }
  var stops = Reels.stopsFor('miss', Math.random);
  strips.forEach(function (el, i) { var st = Reels.STRIPS[i]; el.innerHTML = st.concat(st, st).map(symHtml).join(''); setStop(i, stops[i]); });
  function setStop(i, p) { strips[i].classList.remove('spinning'); strips[i].style.transform = 'translateY(' + (-(19 + p) * H) + 'px)'; }
  function spinAll() { strips.forEach(function (el) { el.style.transform = ''; el.classList.add('spinning'); }); }
  function pickStops(type) {
    var sevens = ['sevenTenpai', 'sevenLineUwanose', 'symGold', 'sevenGlint'].indexOf(type) >= 0;
    try { return Reels.stopsFor('miss', Math.random, sevens ? { sevens: 3, sevenLine: type === 'sevenLineUwanose' } : undefined); } catch (e) { return Reels.stopsFor('miss', Math.random); }
  }
  var stopBtns = Array.prototype.slice.call(document.querySelectorAll('.ctrl .stop'));

  // ── 演出の設定（見本のアバター・他の人） ──
  var OTHERS = [{ avatar: '🦊', name: 'きつね' }, { avatar: '🐼', name: 'ぱんだ' }, { avatar: '🐯', name: 'とら' }, { avatar: '🐧', name: 'ぺんぎん' }];
  var auto = false;
  Stage.configure({
    avatar: function () { return '🐸'; }, myName: function () { return 'ゲスト'; },
    rival: function () { return OTHERS[Math.floor(Math.random() * OTHERS.length)].avatar; },
    rivalInfo: function () { return OTHERS[Math.floor(Math.random() * OTHERS.length)]; },
    allyInfo: function (slot) { return OTHERS[(slot | 0) % OTHERS.length]; },
    enemy: function (n) { return ['👻', '👻', '👹', '🐉'][n | 0] || '👹'; },
    isAuto: function () { return auto; },
    onKiwami: function () { /* 見本: BGM は鳴らさない */ }, onBgm: function () { /* 見本: BGM は鳴らさない */ }
  });

  // ── 場面（液晶の見た目） ──
  var SCENES = {
    normal: { mode: 'normal', stage: 'day', sinceHit: 123 },
    zencho: { mode: 'normal', stage: 'zencho', sinceHit: 214 },
    cz: { mode: 'cz', cz: { left: 5 }, sinceHit: 0 },
    hikimodoshi: { mode: 'hikimodoshi', hiki: { left: 3 }, atSets: 2, atGain: 320 },
    decide: { mode: 'decide', decide: { total: 50, left: 3 }, atSets: 1 },
    at: { mode: 'at', atLeft: 42, atSets: 1, atGain: 180 },
    challenge: { mode: 'challenge', challenge: { left: 4, got: 5 }, atSets: 1 },
    battle: { mode: 'normal', stage: 'zencho', sinceHit: 214 },
    promo: { mode: 'at', atLeft: 42, atSets: 1, atGain: 180 }
  };
  var NIGHT = ['nightSnack', 'shootingStars', 'schoolWindows', 'skyGlint'];
  function scene(e) {
    var sc = e.scene || 'normal', st = Object.assign({}, SCENES[sc] || SCENES.normal);
    if (NIGHT.indexOf(e.type) >= 0 && st.mode === 'normal') st.stage = 'night';
    var cue = sc === 'battle' || sc === 'promo' ? { battle: 3, enemy: 2, promoBattle: sc === 'promo' } : {};
    View.render(st, { cue: cue, avatar: '🐸', enemy: '👹', endingGain: 2400, ceiling: 1200, overflowGames: 8 });
  }
  // バトルの HP バー・仲間を出す（hp の見本の前）
  function battleBase(e, hp) {
    return { type: 'battle', phase: 'round', round: 3, enemy: 2, color: 0, promo: e.scene === 'promo', hp: hp || { me: 72, meMax: 100, enemy: 64, enemyMax: 100 },
             party: [{ slot: 0, style: 'magic' }], joinsStart: [], gauge: 60, gN: 1, gSp: -1, field: 'mid', wave: 2, charged: false };
  }

  // ── 一覧 ──
  function entries() {
    var reg = Stage.types().slice().sort(), list = [];
    reg.forEach(function (t) {
      var e = Cat.ENTRIES[t];
      list.push(e ? e : { type: t, name: t, cat: 'other', at: 'lever', scene: 'normal', colors: [], step: {}, unknown: true });
    });
    return list;
  }
  var ALL = entries();
  function render() {
    var box = $('#fx-list'), html = '';
    var cats = Cat.CATS.slice(); if (!cats.some(function (c) { return c[0] === 'other'; })) cats.push(['other', 'その他']);
    cats.forEach(function (c) {
      var items = ALL.filter(function (e) { return e.cat === c[0]; });
      if (!items.length) return;
      html += '<section class="fx-cat"><h2>' + esc(c[1]) + '（' + items.length + '）</h2><div class="fx-list">' + items.map(function (e) {
        var dots = (e.colors || []).map(function (k) { return '<i style="background:' + HEAT_COL[k] + '"></i>'; }).join('');
        return '<button type="button" class="fx-item" data-type="' + esc(e.type) + '">' + esc(e.name) + '<small>' + esc(e.type) + '</small>' + (dots ? '<span class="dots">' + dots + '</span>' : '') + '</button>';
      }).join('') + '</div></section>';
    });
    box.innerHTML = html;
  }
  render();

  // ── 再生 ──
  var gen = 0, busy = false;
  function heatFor(e) {
    var v = $('#fx-heat').value, cs = e.colors || [];
    if (!cs.length || e.step.announce) return null;          // 色のない演出・確定演出は見本のまま
    if (v === '') return null;
    var h = +v, best = cs[0];
    cs.forEach(function (c) { if (Math.abs(c - h) < Math.abs(best - h)) best = c; });   // その演出が出す色の中で一番近いもの
    return best;
  }
  function stepOf(e) {
    var s = Object.assign({ type: e.type }, JSON.parse(JSON.stringify(e.step || {})));
    var h = heatFor(e); if (h != null) s.color = h;
    if (e.type === 'reachMe' && s.line == null) s.line = 0;
    if (e.type === 'replayPop' && s.line == null) s.line = 0;
    return s;
  }
  function label(e, extra) { $('#fx-now').innerHTML = '再生中: <b>' + esc(e.name) + '</b> <small>' + esc(e.type) + '</small>' + (extra ? ' ' + esc(extra) : ''); }
  function clearPlaying() { Array.prototype.forEach.call(document.querySelectorAll('.fx-item.playing'), function (b) { b.classList.remove('playing'); }); }

  async function stopReels(g, from, to, at, step) {
    for (var i = from; i < to; i++) {
      if (g !== gen) return;
      await sleep(330);
      setStop(i, stops[i]);
      try { if (window.SlotAudio) SlotAudio.play('reel_stop'); } catch (e) { /* 音で止めない */ }
      if (step && at === 'stop' + (i + 1)) await Stage.play(step);
    }
  }
  // 回転ボタン（slot.js の spinStart / spinPress と同じ見え方）: リールが止まって見え、停止ボタンが「回転」→ 1 本ずつ回り → 3 本回ったら止まる
  async function spinButtons(g, step) {
    strips.forEach(function (el) { el.classList.remove('spinning'); });
    var labels = stopBtns.map(function (b) { return b.textContent; });
    stopBtns.forEach(function (b) { b.textContent = '回転'; b.classList.add('spin-mode'); });
    await Stage.play(step);
    for (var i = 2; i >= 0; i--) { await sleep(500); if (g !== gen) break; strips[i].classList.add('spinning'); stopBtns[i].textContent = ''; }
    stopBtns.forEach(function (b, k) { b.textContent = labels[k]; b.classList.remove('spin-mode'); });
    await sleep(500); await stopReels(g, 0, 3);
  }
  async function playEntry(e) {
    var g = ++gen;
    clearPlaying();
    var btn = document.querySelector('.fx-item[data-type="' + e.type + '"]'); if (btn) btn.classList.add('playing');
    label(e);
    Stage.reset(); Stage.endBattle(); if (Stage.restoreOut) Stage.restoreOut();
    View.navi(null); View.setHint(''); View.winLine(-1);
    scene(e);
    stops = pickStops(e.type);
    var step = stepOf(e), at = $('#fx-timing').value || e.at || 'lever';
    if (e.type === 'hp' || e.type === 'battle' && step.phase !== 'start') await Stage.play(battleBase(e, step.from));
    else if (e.scene === 'battle' || e.scene === 'promo') { if (e.type !== 'battle') await Stage.play(battleBase(e)); }
    if (g !== gen) return;
    if (e.type === 'navi' || e.type === 'surpriseNavi') View.navi(step.order || [0, 1, 2], []);
    spinAll();
    if (e.type === 'spinButtons') { await spinButtons(g, step); await Stage.hpDone(4000); return finish(g); }
    if (at === 'lever') { await Stage.play(step); await stopReels(g, 0, 3); }
    else if (at === 'after') { if (Stage.armReels) Stage.armReels({ lever: [], after: [step] }); await stopReels(g, 0, 3); await sleep(200); await Stage.play(step); }
    else if (e.type === 'stopMerge') { await Stage.play(step); await sleep(700); for (var i = 0; i < 3; i++) { setStop(i, stops[i]); await sleep(110); } }
    else await stopReels(g, 0, 3, at, step);
    await Stage.hpDone(6000);
    await Stage.bgDone(3000);
    await sleep(700);
    return finish(g);
  }
  function finish(g) {
    if (g !== gen) return;
    View.navi(null);
    if (!all) $('#fx-now').textContent = '';
    clearPlaying();
  }

  // 全部を順番に（止めるまで）
  var all = false;
  async function playAll() {
    all = true; auto = true;
    $('#fx-stop').disabled = false; $('#fx-all').disabled = true;
    try {
      for (var i = 0; i < ALL.length && all; i++) {
        await playEntry(ALL[i]);
        window.__fxDone = (window.__fxDone || 0) + 1;
        await sleep(400);
      }
    } finally {
      all = false; auto = false; gen++;
      $('#fx-stop').disabled = true; $('#fx-all').disabled = false; $('#fx-now').textContent = '';
      Stage.reset(); if (Stage.restoreOut) Stage.restoreOut();
    }
  }
  function stopAll() { all = false; gen++; Stage.cancelBg(); Stage.reset(); Stage.endBattle(); if (Stage.restoreOut) Stage.restoreOut(); clearPlaying(); }

  $('#fx-list').addEventListener('click', function (ev) {
    var b = ev.target.closest('.fx-item'); if (!b || all) return;
    var e = ALL.filter(function (x) { return x.type === b.dataset.type; })[0];
    if (e) playEntry(e).catch(function (err) { console.error('[fx]', err); });
  });
  $('#fx-all').addEventListener('click', function () { playAll().catch(function (err) { console.error('[fx]', err); }); });
  $('#fx-stop').addEventListener('click', stopAll);
  function setSpeed(n) { window.slotSpeed = n; document.documentElement.style.setProperty('--slot-speed', n); }
  $('#fx-speed').addEventListener('change', function () { setSpeed(+this.value || 1); });
  setSpeed(1);
  // 音: 既定は消す。台の画面の音の設定（端末に記憶）を変えないよう、ページを離れるときに元に戻す
  var wasMuted = window.SlotAudio ? SlotAudio.isMuted() : true;
  if (window.SlotAudio) SlotAudio.setMuted(true);
  $('#fx-sound').addEventListener('change', function () { if (window.SlotAudio) SlotAudio.setMuted(!this.checked); });
  window.addEventListener('pagehide', function () { try { if (window.SlotAudio) SlotAudio.setMuted(wasMuted); } catch (e) { /* 無視 */ } });
  function syncHidden() { document.documentElement.classList.toggle('page-hidden', document.hidden); }
  document.addEventListener('visibilitychange', syncHidden); syncHidden();
  // PUSH ボタンなどのキー（Space / Enter）
  document.addEventListener('keydown', function (e) { if (Stage.onKey) Stage.onKey(e); });

  // 確認用（ヘッドレスの確認スクリプトから使う）
  window.SlotFx = { entries: function () { return ALL.map(function (e) { return { type: e.type, name: e.name, cat: e.cat, unknown: !!e.unknown }; }); },
                    play: function (type) { var e = ALL.filter(function (x) { return x.type === type; })[0]; return e ? playEntry(e) : Promise.resolve(); },
                    playAll: playAll, stop: stopAll, setAuto: function (v) { auto = !!v; } };
})();
