// 演出の確認ページ（slot-fx.html）。サーバー・ログイン不要（静的ファイルだけ）。
// SlotStage に register された step type を全部一覧にし（名前・分類は js/slot-fx-catalog.js。無いものは「その他」に type のまま）、
// 選んだ熱さ・速さ・タイミングで再生する。台・リール・液晶は slot.html と同じ部品（SlotStage / SlotView / styles）。
// 辻褄: 一覧の X(...)（場面 = その演出が本物のゲームで出たときの 液晶・cue・リール・同じゲームの構造の演出・回した後の液晶）を
// js/slot.js の 1 ゲームの流れ（pullLever）と同じ順で見せる。レバーで液晶を描き → レバーの演出 → 停止（押し順・block / lock の待ち・無音・高い停止音）→
// 払い出し・REPLAY・ライン → 全停止後の演出 → 回した後の液晶。選んだ演出だけは打ち切らずに最後まで見せる。結果やメダルには関わらない（見た目だけ）。
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var Stage = window.SlotStage, View = window.SlotView, Reels = window.SlotReels, Cat = window.SlotFxCatalog || { CATS: [], ENTRIES: {} };
  var SPEC = window.SlotSpec, MD = SPEC.MODELS.A;          // 場面は機種 A で作ってある（scripts/slot-fx-context.js）
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function spd() { return window.slotSpeed || 1; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms / spd()); }); }
  var HEAT_COL = ['#e8e8f0', '#3a8ee6', '#2fbf5f', '#ee2b36', '#ffc61a', 'linear-gradient(90deg,#f33,#ff3,#3f6,#39f,#93f)'];
  var ENEMIES = ['', '🦇', '👹', '🐉'];                      // slot.js と同じ（cue.enemy: 1 弱 / 2 中 / 3 強）
  var TIMINGS = ['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'];
  // リールを待たせる演出（js/slot-scenario.js の BLOCK_REEL と同じ。ステップの hold: true も）
  var BLOCK_REEL = ['reelDelay', 'reelHold', 'freeze', 'cutin', 'sevenRoulette', 'stageChange', 'phoneNotif', 'treasure', 'countdown', 'sevenRain'];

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
  // 場面のリール（小役・7 の数・7-7-7・リーチ目）→ 停止位置（slot.js の makeGame / useReach と同じ選び方）
  function makeStops(r) {
    var k = r.koyaku || 'miss';
    if (r.reach && Reels.reachStops) { var rs = Reels.reachStops(k, Math.random); if (rs) return { stops: rs.stops, reach: rs.line }; }
    try { return { stops: Reels.stopsFor(k, Math.random, { sevens: r.sevens | 0, sevenLine: !!r.sevenLine }), reach: null }; }
    catch (e) { return { stops: Reels.stopsFor('miss', Math.random), reach: null }; }
  }
  var stopBtns = Array.prototype.slice.call(document.querySelectorAll('.ctrl .stop'));
  function replayLamp(on) { var l = $('#replay-lamp'); if (l) l.classList.toggle('on', !!on); }

  // ── メダルの表示（見本: 毎回 1,000 枚から。レバーで −3、払い出しは「+N」が着いたら足す） ──
  var medals = 1000, net = 0;
  function barSet(m, n) {
    medals = m; net = n;
    [['#bar-medals', String(m.toLocaleString())], ['#bar-at', '今回 ' + (n >= 0 ? '+' : '') + n + '枚']].forEach(function (x) { var el = $(x[0]); if (el) { el._count = null; el.textContent = x[1]; } });
  }
  function barAdd(d) {
    medals += d; net += d;
    View.countTo($('#bar-medals'), medals, { fmt: function (v) { return v.toLocaleString(); } });
    View.countTo($('#bar-at'), net, { fmt: function (v) { return '今回 ' + (v >= 0 ? '+' : '') + v + '枚'; } });
  }

  // ── 演出の設定（見本のアバター・他の人） ──
  var OTHERS = [{ avatar: '🦊', name: 'きつね' }, { avatar: '🐼', name: 'ぱんだ' }, { avatar: '🐯', name: 'とら' }, { avatar: '🐧', name: 'ぺんぎん' }];
  var auto = false;
  Stage.configure({
    avatar: function () { return '🐸'; }, myName: function () { return 'ゲスト'; },
    rival: function () { return OTHERS[Math.floor(Math.random() * OTHERS.length)].avatar; },
    rivalInfo: function () { return OTHERS[Math.floor(Math.random() * OTHERS.length)]; },
    allyInfo: function (slot) { return OTHERS[(slot | 0) % OTHERS.length]; },
    enemy: function (n) { return ENEMIES[n] || ENEMIES[2]; },
    isAuto: function () { return auto; },
    onKiwami: function () { /* 見本: BGM は鳴らさない */ }, onBgm: function () { /* 見本: BGM は鳴らさない */ }
  });

  // ── 場面がない演出（「その他」に出る新しい type）の液晶 ──
  var SCENES = {
    normal: { mode: 'normal', stage: 'day', sinceHit: 123 },
    zencho: { mode: 'normal', stage: 'zencho', sinceHit: 214 },
    cz: { mode: 'cz', cz: { left: 5 } },
    hikimodoshi: { mode: 'hikimodoshi', hiki: { left: 3 }, atSets: 2, atGain: 320 },
    decide: { mode: 'decide', decide: { total: 50, left: 3 }, atSets: 1, atGain: 40 },
    at: { mode: 'at', atLeft: 42, atSets: 1, atGain: 180 },
    challenge: { mode: 'challenge', challenge: { left: 4, got: 5 }, atSets: 1 },
    battle: { mode: 'normal', stage: 'zencho', sinceHit: 214 },
    promo: { mode: 'at', atLeft: 42, atSets: 1, atGain: 180 }
  };
  function ctxOf(e) {
    if (e.ctx) return JSON.parse(JSON.stringify(e.ctx));
    var st = SCENES[e.scene] || SCENES.normal;
    return { state: st, reels: { koyaku: 'miss' }, seq: {}, after: st };
  }
  function viewOpts(cue) {
    cue = cue || {};
    return { cue: cue, avatar: '🐸', enemy: ENEMIES[cue.enemy | 0] || ENEMIES[2], endingGain: MD.endingGain, ceiling: MD.ceiling, overflowGames: MD.sevenOverflowGames };
  }
  // 液晶を描く。fresh = 前の演出の数字から数え直さない（別の演出に切り替えたとき）
  function lcd(st, cue, fresh) {
    if (fresh) View.render({ mode: 'normal', stage: 'fxreset', sinceHit: 0 }, {});   // 場面の記憶（数え上げの起点・メーターの色）を切る
    View.render(st, viewOpts(cue));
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
  var gen = 0;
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
    s.$target = true;
    return s;
  }
  // 場面の seq（同じゲームの構造の演出・'$' = この演出）→ タイミングごとの並び。タイミングを選び直したら、この演出だけそこへ移す
  function buildSeq(c, step, at) {
    var seq = {};
    TIMINGS.forEach(function (t) {
      seq[t] = ((c.seq && c.seq[t]) || []).map(function (x) { return x === '$' ? (t === at ? step : null) : x; }).filter(Boolean);
    });
    if (seq[at].indexOf(step) < 0) seq[at].push(step);
    return seq;
  }
  var MODE_NAME = { cz: 'CZ', decide: '決定フェーズ', at: 'AT', challenge: '継続チャレンジ', hikimodoshi: '引き戻しゾーン' };
  function sceneText(c) {
    var s = c.state || {}, cue = c.cue || {}, t;
    if (s.mode === 'normal') t = cue.battle ? 'バトル ' + cue.battle + 'G目' : ({ day: '昼', evening: '夕方', night: '夜', zencho: '前兆' }[s.stage] || '') + 'ステージ ' + (s.sinceHit | 0) + 'G';
    else if (s.mode === 'challenge') t = (s.challenge.bonus ? 'ボーナスタイム' : '継続チャレンジ') + ' 残り' + s.challenge.left + 'G・7×' + s.challenge.got;
    else t = (cue.promoBattle ? '昇格バトル ' : '') + (MODE_NAME[s.mode] || s.mode);
    if (s.kiwami) t += '（極）';
    var k = c.reels && c.reels.koyaku;
    if (k) t += ' ／ ' + ({ replay: 'リプレイ', bell: 'ベル', cherry: 'チェリー', watermelon: 'スイカ', chance: 'チャンス目', miss: 'ハズレ' }[k] || k) +
      (c.reels.sevenLine ? '（7-7-7）' : (c.reels.sevens ? '・7×' + c.reels.sevens : '')) + (c.reels.reach ? '（リーチ目）' : '');
    if (c.next) t += ' ／ 次のレバーで告知';
    return t;
  }
  function label(e, extra) { $('#fx-now').innerHTML = '再生中: <b>' + esc(e.name) + '</b> <small>' + esc(e.type) + '</small>' + (extra ? ' <small>' + esc(extra) + '</small>' : ''); }
  function clearPlaying() { Array.prototype.forEach.call(document.querySelectorAll('.fx-item.playing'), function (b) { b.classList.remove('playing'); }); }
  function isBlock(s) { return s.$target ? BLOCK_REEL.indexOf(s.type) >= 0 || s.hold === true : !!s.block; }

  // 1 つのタイミングの並び: この演出は最後まで待つ。ほかは block（とバトルの攻防 lock）だけ待ち、残りは並行（slot.js と同じ）
  async function runList(g, list, wait) {
    for (var i = 0; i < list.length; i++) {
      if (g !== gen) return;
      var s = list[i];
      if (s.$target || wait || isBlock(s)) await Stage.play(s);
      else Stage.play(s);
    }
  }
  // 回転ボタン（slot.js の spinStart / spinPress と同じ見え方）: リールが止まって見え、停止ボタンが「回転」→ 1 本ずつ回り → 3 本回ったら止める
  async function spinButtons(g) {
    strips.forEach(function (el) { el.classList.remove('spinning'); });
    var labels = stopBtns.map(function (b) { return b.textContent; });
    stopBtns.forEach(function (b) { b.textContent = '回転'; b.classList.add('spin-mode'); });
    for (var i = 2; i >= 0; i--) { await sleep(500); if (g !== gen) break; strips[i].classList.add('spinning'); stopBtns[i].textContent = ''; }
    stopBtns.forEach(function (b, k) { b.textContent = labels[k]; b.classList.remove('spin-mode'); });
    await sleep(600);
  }

  async function playEntry(e) {
    var g = ++gen;
    clearPlaying();
    var btn = document.querySelector('.fx-item[data-type="' + e.type + '"]'); if (btn) btn.classList.add('playing');
    var c = ctxOf(e), step = stepOf(e), at = $('#fx-timing').value || e.at || 'lever';
    if (c.next && at !== 'next') { c.next = false; c.reels = { koyaku: 'miss' }; c.seq = {}; }   // 後告知の演出を別のタイミングで見る
    if (!c.next && at === 'next') at = 'lever';
    label(e, sceneText(c));
    Stage.reset(); Stage.endBattle(); if (Stage.restoreOut) Stage.restoreOut();
    View.navi(null); View.setHint(''); View.winLine(-1); replayLamp(false);
    barSet(1000, 0);
    var seq = buildSeq(c, step, at);
    lcd(c.state, c.cue, true);

    // ── 後告知（前のゲームは外れに見えた液晶のまま、次のレバーで告知 → 本当の液晶）──
    if (c.next) {
      barAdd(-SPEC.BET);
      spinAll();
      await Stage.playAll(seq.next);
      if (g !== gen) return;
      lcd(c.after, null);
      var nx = Reels.stopsFor('miss', Math.random);
      for (var q = 0; q < 3; q++) { await sleep(q ? 330 : 450); if (g !== gen) return; setStop(q, nx[q]); snd('reel_stop'); }
      await sleep(700);
      return finish(g);
    }

    // ── レバー ──
    var r = c.reels || { koyaku: 'miss' }, ms = makeStops(r);
    stops = ms.stops;
    seq.stop3 = seq.stop3.filter(function (x) { if (x.type !== 'reachMe') return true; x.line = ms.reach; return ms.reach != null; });
    if (step.type === 'reachMe' && seq.stop3.indexOf(step) < 0 && at === 'stop3') { step.line = ms.reach != null ? ms.reach : Reels.judge(stops).line; seq.stop3.push(step); }
    if (step.type === 'reachMe' && step.line == null) step.line = ms.reach != null ? ms.reach : 0;
    var navi = r.navi || null, order = (navi || r.order || [0, 1, 2]).slice();
    if (navi) View.navi(navi, []);
    barAdd(-SPEC.BET);
    spinAll();
    var spinBtn = seq.lever.some(function (x) { return x.type === 'spinButtons'; }), merge = seq.lever.some(function (x) { return x.type === 'stopMerge'; });
    if (spinBtn || merge) order = [0, 1, 2];
    if (Stage.armReels) Stage.armReels({ lever: seq.lever, after: seq.after });   // 全部7・偽の 7 揃い・アバター揃い: 止まった瞬間にリールを化けさせる
    await runList(g, seq.lever, false);
    if (g !== gen) return;
    if (spinBtn) await spinButtons(g);

    // ── 停止（押し順はナビ・記録した順。停止の演出は slot.js の stopReel と同じ待ち方）──
    var hs = seq.lever.filter(function (x) { return x.type === 'highStop'; })[0], highStop = hs ? hs.reel | 0 : 0;
    var special = seq.stop1.some(function (x) { return x.type === 'rareSign'; }), silent = r.silent || [], done = [];
    for (var n = 0; n < 3; n++) {
      await sleep(merge ? (n ? 110 : 700) : spinBtn ? (n ? 260 : 0) : (n ? 330 : 450));
      if (g !== gen) return;
      var i = order[n], list = seq['stop' + (n + 1)];
      list.forEach(function (x) { if (x.type === 'silentStop') x.reel = i; });
      if (step.type === 'silentStop' && list.indexOf(step) >= 0 && silent.indexOf(n + 1) < 0) silent = silent.concat([n + 1]);
      for (var b = 0; b < list.length; b++) if (isBlock(list[b])) { await Stage.play(list[b]); if (g !== gen) return; }
      setStop(i, stops[i]); done.push(i);
      if (silent.indexOf(n + 1) < 0) snd(n === 0 && special ? 'reel_stop_special' : 'reel_stop', highStop === n + 1 ? { pitch: 4 } : undefined);
      if (navi) View.navi(navi, done);
      var rest = list.filter(function (x) { return !isBlock(x); });
      for (var k = 0; k < rest.length; k++) {
        var x = rest[k];
        // この演出・バトルの攻防（lock）は見せ終わってから次のリール（最後の停止の攻防は全停止後に待つ）
        if (x.$target || (x.lock && n < 2)) await Stage.play(x); else Stage.play(x);
        if (g !== gen) return;
      }
    }

    // ── 全停止後: 払い出し・REPLAY・ライン → 攻防と第3停止の演出を待つ → 全停止後の演出 → 回した後の液晶 ──
    if (navi) View.navi(null);
    var j = Reels.judge(stops);
    if (step.type === 'replayPop') step.line = j.line;
    if (r.payout > 0 && r.koyaku !== 'replay') {
      var pay = r.payout | 0;
      Stage.payoutPop(pay, { line: j.line, koyaku: r.koyaku }, function () { if (g === gen) barAdd(pay); });
    }
    if (r.koyaku === 'replay') { snd('replay'); if (step.type !== 'replayPop') Stage.play({ type: 'replayPop', line: j.line }); replayLamp(true); }
    View.winLine(j.line);
    await Stage.hpDone(8000);
    if (g !== gen) return;
    if (seq.after.length) { await Stage.bgDone(2500); await runList(g, seq.after, true); }
    if (g !== gen) return;
    // 回した後の液晶。バトルが終わった・場面（mode）が変わったときは、本物では次のレバーで片付く HP バー・CZ／引き戻しの帯をここで片付ける
    // （確認ページは次のレバーがないので、新しい液晶の上に前の場面の帯が残って辻褄が合わなく見えないように）
    var af = c.after || c.state;
    if (!c.endCue) Stage.endBattle();
    if (af.mode !== c.state.mode) Array.prototype.forEach.call(document.querySelectorAll('#lcd .czband, #lcd .hikiband'), function (n) { n.remove(); });
    lcd(af, c.endCue ? c.cue : null);
    await sleep(900);
    return finish(g);
  }
  function snd(name, o) { try { if (window.SlotAudio) SlotAudio.play(name, o); } catch (e) { /* 音で止めない */ } }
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

  // 確認用（ヘッドレスの確認スクリプトから使う）。state() = いまの液晶とリール（辻褄の確認用）
  window.SlotFx = { entries: function () { return ALL.map(function (e) { return { type: e.type, name: e.name, cat: e.cat, unknown: !!e.unknown }; }); },
                    play: function (type) { var e = ALL.filter(function (x) { return x.type === type; })[0]; return e ? playEntry(e) : Promise.resolve(); },
                    playAll: playAll, stop: stopAll, setAuto: function (v) { auto = !!v; },
                    stops: function () { return stops.slice(); } };
})();
