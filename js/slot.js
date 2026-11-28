// スロット（slot.html）の画面制御 v2。ホール画面（台を選ぶ）と台画面（?m=N）。
// 抽選はサーバー（POST /api/slot/spin）。押し順ベルは 3 本止めた後に POST /api/slot/stop で精算する（2 段階）。
// 画面は結果に合わせてリールを止め、演出を見せるだけ。液晶などの描画は js/slot-view.js（window.SlotView）。
// ?demo=1 はサーバーを使わずブラウザ内でエンジンを回す確認用モード（メダルは保存されない・設定を表示する）。
(function () {
  var SPEC = window.SlotSpec, Engine = window.SlotEngine, Reels = window.SlotReels, Fx = window.SlotFx, View = window.SlotView;
  var params = new URLSearchParams(location.search);
  var DEMO = params.get('demo') === '1';
  var MID = Number(params.get('m')) || 0;
  var MACHINE = SPEC.MACHINES.find(function (m) { return m.id === MID; }) || null;
  var ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  var $ = function (s) { return document.querySelector(s); };
  // 演出の待ち時間は速さ（デモ・管理者の確認用 n 倍速。window.slotSpeed）で割る
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms / (window.slotSpeed || 1)); }); };
  var rng = Math.random;
  var link = function (extra) { return '/slot.html' + (extra || DEMO ? '?' + [extra, DEMO ? 'demo=1' : ''].filter(Boolean).join('&') : ''); };
  function bad(code, error, status) { var e = new Error(error); e.status = status || 400; e.body = { code: code, error: error }; return e; }

  // ── バックエンド（本番 = API、デモ = ブラウザ内） ─────────────────
  function serverBackend() {
    return {
      hall: function () { return api.get('/api/slot/hall'); },
      spin: function (machineId, force) { return api.post('/api/slot/spin', force ? { machineId: machineId, force: force } : { machineId: machineId }); },
      stop: function (machineId, order) { return api.post('/api/slot/stop', { machineId: machineId, order: order }); },
      rescue: function () { return api.post('/api/slot/rescue'); }
    };
  }
  // サーバー（server/slot-routes.js）と同じ形の応答を Engine.lever / settleStop で作る
  function demoBackend() {
    var blank = function () { return { games: 0, at_count: 0, cz_count: 0, kiwami_count: 0, replay: 0, bell: 0, cherry: 0, watermelon: 0, chance: 0 }; };
    // タブ内ではホールと台画面で同じ設定・メダルを共有する（sessionStorage。v1 と形が違うので key を変えた）
    var KEY = 'slot_demo_v2', saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { saved = null; }
    if (!saved || !Array.isArray(saved.settings) || saved.settings.length !== SPEC.MACHINES.length || typeof saved.medals !== 'number') saved = null;
    var settings = saved ? saved.settings : Engine.pickSettings(SPEC.MACHINES.length, Math.random);
    var states = {}, stats = (saved && saved.stats) || {}, medals = saved ? saved.medals : 1000, feed = (saved && saved.feed) || [];
    Object.keys((saved && saved.states) || {}).forEach(function (id) { states[id] = Engine.fromData(saved.states[id]); });
    function save() {
      try { sessionStorage.setItem(KEY, JSON.stringify({ settings: settings, medals: medals, states: states, stats: stats, feed: feed })); }
      catch (e) { /* 保存できなくても動く */ }
    }
    save();
    console.info('[slot demo] 設定', settings);
    // サーバーの applyEvents と同じ数え方
    function applyEvents(id, koyaku, events, countGame) {
      var st = stats[id] || (stats[id] = blank());
      if (countGame) st.games++;
      if (koyaku && koyaku in st && koyaku !== 'games') st[koyaku]++;
      events.forEach(function (e) {
        if (e.type === 'at_start') { st.at_count++; if (e.kiwami) st.kiwami_count++; }
        else if (e.type === 'cz_start') st.cz_count++;
        else if (e.type === 'kiwami_up' && e.reason !== 'freeze') st.kiwami_count++;
        else if (e.type === 'at_end' && (e.gain >= SPEC.FEED_MIN_GAIN || e.sets >= SPEC.FEED_MIN_SETS || e.ending || e.kiwami)) {
          var u = (window.appShell && appShell.user) || {};
          feed.unshift({ machine_id: id, sets: e.sets, gain: e.gain, kiwami: !!e.kiwami, ending: !!e.ending,
            username: u.username || 'あなた', avatar: u.avatar || '🐸', created_at: new Date().toISOString() });
          feed.length = Math.min(feed.length, 50);
        }
      });
      return Object.assign({}, st);
    }
    function model(id) { return SPEC.MODELS[SPEC.MACHINES.find(function (m) { return m.id === id; }).model]; }
    return {
      settings: settings,
      hall: function () {
        return Promise.resolve({
          medals: medals, dailyBonus: 0, rescueAvailable: medals < SPEC.BET,
          machines: SPEC.MACHINES.map(function (m) { return { id: m.id, model: m.model, stats: Object.assign(blank(), stats[m.id]) }; }),
          myState: Object.keys(states).map(function (id) { return { machineId: Number(id), state: Engine.publicState(states[id]) }; }),
          feed: feed.slice(), ranking: []
        });
      },
      spin: function (machineId, force) {
        if (medals < SPEC.BET) return Promise.reject(bad('no_medals', 'メダルが足りません'));
        var lv = Engine.lever(model(machineId), settings[machineId - 1], states[machineId] || Engine.initialState(), Math.random, force);
        var r = lv.result, settled = lv.settled;
        states[machineId] = r.state;
        medals += (settled ? settled.payout : 0) + r.payout - SPEC.BET;
        if (settled) applyEvents(machineId, null, settled.events, false);
        var st = applyEvents(machineId, r.koyaku, r.events, true);
        save();
        return sleep(120).then(function () {
          return { koyaku: r.koyaku, payout: r.payout, pendingStop: r.pendingStop, navi: r.navi, cue: r.cue, events: r.events,
            medals: medals, state: Engine.publicState(r.state), stats: st,
            settledPayout: settled ? settled.payout : null, settledEvents: settled ? settled.events : [] };
        });
      },
      stop: function (machineId, order) {
        var cur = states[machineId];
        if (!cur || !cur.pending) return Promise.reject(bad('no_pending', '精算するベルがありません'));
        var want = cur.pending.order;
        var r = Engine.settleStop(model(machineId), settings[machineId - 1], cur, order, Math.random);
        states[machineId] = r.state;
        medals += r.payout;
        var st = applyEvents(machineId, null, r.events, false);
        save();
        return sleep(150).then(function () {
          return { payout: r.payout, correct: r.correct, order: want, medals: medals, events: r.events, state: Engine.publicState(r.state), stats: st };
        });
      },
      rescue: function () { medals = 30; save(); return Promise.resolve({ medals: medals }); }
    };
  }
  var backend = DEMO ? demoBackend() : serverBackend();

  // ── 共通 ───────────────────────────────────────────────
  var hall = null;          // /api/slot/hall の応答
  function msg(html, isBad) {
    var el = $('#slot-msg');
    el.hidden = !html; el.innerHTML = html || ''; el.classList.toggle('bad', !!isBad);
  }
  function myAvatar() { return (window.appShell && appShell.user && appShell.user.avatar) || '🐸'; }
  function statsText(s) {
    return '本日 ' + s.games + 'G ／ CZ ' + (s.cz_count | 0) + ' ／ AT ' + s.at_count + ' ／ 極 ' + (s.kiwami_count | 0) +
      ' ／ 🍒' + s.cherry + ' 🍉' + s.watermelon + ' 🎯' + s.chance;
  }
  function modelName(m) { return SPEC.MODELS[m].name; }
  function sg(g) { return (g >= 0 ? '+' : '') + g; }

  // ── ホール画面 ─────────────────────────────────────────
  function renderHall() {
    $('#hall').hidden = false;
    $('#hall-medals').textContent = hall.medals.toLocaleString();
    $('#rescue').hidden = !hall.rescueAvailable;
    var atBy = {};
    hall.myState.forEach(function (x) { if (View.inAT(x.state.mode)) atBy[x.machineId] = x.state; });
    $('#hall-grid').innerHTML = hall.machines.map(function (m) {
      var at = atBy[m.id], s = m.stats;
      return '<a class="mcard model-' + m.model + '" href="' + link('m=' + m.id) + '">' +
        '<b>' + m.id + '</b><span class="kind">' + esc(modelName(m.model)) + (DEMO ? '（設定' + backend.settings[m.id - 1] + '）' : '') + '</span>' +
        '<span class="data">' + s.games + 'G</span>' +
        '<span class="data">CZ ' + (s.cz_count | 0) + ' ／ AT ' + s.at_count + ' ／ 極 ' + (s.kiwami_count | 0) + '</span>' +
        (at ? '<span class="at-badge">AT中' + (at.kiwami ? '（極）' : '') + '</span>' : '') + '</a>';
    }).join('');
    $('#feed').innerHTML = hall.feed.length ? hall.feed.map(function (f) {
      return '<li>' + (f.kiwami ? '【極】' : '') + (f.ending ? '【ENDING】' : '') + esc(f.avatar || '🐸') + ' ' + esc(tu(f.username)) +
        ' 台' + f.machine_id + ' AT ' + f.sets + '連 ' + sg(f.gain) + '枚</li>';
    }).join('') : '<li class="muted">まだありません</li>';
    $('#rank').innerHTML = hall.ranking.length ? hall.ranking.map(function (u) {
      return '<li>' + esc(u.avatar || '🐸') + ' ' + esc(tu(u.username)) + ' ' + u.medals.toLocaleString() + '枚</li>';
    }).join('') : '<li class="muted">まだありません</li>';
  }
  $('#rescue').addEventListener('click', function () {
    var btn = $('#rescue');
    if (btn.disabled) return;
    btn.disabled = true;
    backend.rescue().then(function (r) { hall.medals = r.medals; hall.rescueAvailable = false; renderHall(); msg('救済で ' + r.medals + '枚 になりました'); })
      .catch(function (e) { msg(esc((e.body && e.body.error) || '受け取れませんでした'), true); })
      .then(function () { btn.disabled = false; });
  });

  // ── 台画面: リール ─────────────────────────────────────
  var H = 52; // .reels の --h と同じ
  var strips = Array.prototype.slice.call(document.querySelectorAll('#reels .strip'));
  function symHtml(s) {
    if (s === '7') return '<div class="sym s7">7</div>';
    if (s === 'BAR') return '<div class="sym sbar"><span>BAR</span></div>';
    return '<div class="sym">' + s + '</div>';
  }
  strips.forEach(function (el, i) {
    var st = Reels.STRIPS[i];
    el.innerHTML = st.concat(st, st).map(symHtml).join(''); // 3 周分並べて、真ん中の周に止める
    setStop(i, Math.floor(Math.random() * st.length));
  });
  function setStop(i, p) {
    strips[i].classList.remove('spinning');
    strips[i].style.transform = 'translateY(' + (-(19 + p) * H) + 'px)'; // 中段に STRIPS[i][p]
  }
  function spinAll() { strips.forEach(function (el) { el.style.transform = ''; el.classList.add('spinning'); }); }

  // ── 台画面: 1 ゲームの流れ ──────────────────────────────
  // state = public state（サーバーの応答）。前兆中も mode は 'normal'（stage が 'zencho'）
  var state = Engine.publicState(Engine.initialState()), medals = 0, mstats = null, sessionGain = 0;
  var busy = false, game = null;
  var stopBtns = Array.prototype.slice.call(document.querySelectorAll('.stop'));
  function setStopsEnabled() { stopBtns.forEach(function (b, i) { b.disabled = !game || game.stopped[i]; }); }
  function sameOrder(a, b) { return !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }

  function renderBar() {
    $('#bar-medals').textContent = medals.toLocaleString();
    $('#bar-at').textContent = (View.inAT(state.mode) ? 'AT中 ' + sg(state.atGain) + '枚 ／ ' : '') + '今回 ' + sg(sessionGain) + '枚';
    if (mstats) { var t = '台' + MACHINE.id + ' ' + statsText(mstats); $('#bar-stats').textContent = t; $('#bar-stats').title = t; }
  }
  var enemy = '👹';
  function renderLcd(cue) {
    View.render(state, { cue: cue, avatar: myAvatar(), enemy: enemy, endingGain: SPEC.MODELS[MACHINE.model].endingGain });
  }

  // 1 ゲーム分のリールの止め方。
  //   押し順ベル以外: spin の応答で 3 本の位置を先に決める（stopsFor）。
  //   押し順ベル: どのリールが最後に止まるか分からないので、1 本止めるたびに Reels.bellNext で位置を決める。
  //     最後の 1 本は hit/miss の 2 通りを持ち、ナビどおりに押したら hit をすぐ表示（8 枚を先に加算）、
  //     それ以外は回したまま /stop の応答を待ち、正解なら hit・外れなら miss で止める。
  //   7-7-7 をそろえるゲーム（逆転継続の最終G）がベルだった場合は 7-7-7 の表示を優先し、/stop は止めた後に呼ぶだけ。
  function makeGame(res) {
    var cue = res.cue || {};
    var g = { res: res, stopped: [false, false, false], order: [], pos: [null, null, null], sevens: cue.sevens | 0,
              pendingStop: !!res.pendingStop, bell: !!res.pendingStop && !cue.sevenLine,
              stopP: null, final: null, last: -1, optimistic: false, done: null };
    if (!g.bell) g.stops = Reels.stopsFor(res.pendingStop ? 'miss' : res.koyaku, rng, { sevens: cue.sevens, sevenLine: cue.sevenLine });
    return g;
  }

  function stopReel(i) {
    var g = game;
    if (!g || g.stopped[i]) return;
    // 例外は pullLever に渡す（ここで投げるとゲームが止まったままになる）
    try { stopReelInner(g, i); }
    catch (e) { g.err = e; g.done(); }
  }
  function stopReelInner(g, i) {
    g.stopped[i] = true; g.order.push(i);
    if (!g.bell) { g.pos[i] = g.stops[i]; setStop(i, g.pos[i]); }
    else if (g.order.length < 3) { g.pos[i] = Reels.bellNext(g.pos, i, rng, { sevens: g.sevens }); setStop(i, g.pos[i]); }
    else {
      g.last = i;
      g.final = Reels.bellNext(g.pos, i, rng, { sevens: g.sevens });
      g.stopP = backend.stop(MACHINE.id, g.order.slice());
      g.stopP.catch(function () { /* settleBell で扱う */ });
      if (sameOrder(g.order, g.res.navi)) {
        // AT 中にナビどおり: 応答を待たずに当たりを表示（ずれていたら settleBell で直す）
        g.optimistic = true;
        g.pos[i] = g.final.hit; setStop(i, g.pos[i]);
        medals = g.res.medals + SPEC.PAYOUT.bell; sessionGain += SPEC.PAYOUT.bell;
        renderBar();
      } // それ以外は最後のリールを回したまま
    }
    if (g.res.navi) View.navi(g.res.navi, g.order);
    setStopsEnabled();
    if (g.order.length === 3) g.done();
  }

  // 押し順ベルの精算（/stop の応答を待つ）。戻り値 = /stop の応答
  async function settleBell(g) {
    if (!g.stopP) g.stopP = backend.stop(MACHINE.id, g.order.slice());
    var r;
    try { r = await g.stopP; }
    catch (e) {
      // 精算できなかった: ハズレの形で止める（未精算なら次の spin でサーバーが 1 枚で精算する）
      if (g.bell) { g.pos[g.last] = g.final.miss; setStop(g.last, g.pos[g.last]); }
      if (g.optimistic) sessionGain -= SPEC.PAYOUT.bell;
      medals = g.res.medals;
      if (e && typeof e === 'object') e.fromStop = true;
      throw e;
    }
    if (g.bell && (!g.optimistic || !r.correct)) {
      g.pos[g.last] = r.correct ? g.final.hit : g.final.miss;
      setStop(g.last, g.pos[g.last]);
    }
    medals = r.medals;
    sessionGain += r.payout - (g.optimistic ? SPEC.PAYOUT.bell : 0);
    if (!r.correct && Array.isArray(r.order)) View.setHint('<span class="hint">正解は ' + View.circled(r.order) + ' でした</span>');
    return r;
  }

  async function pullLever() {
    if (busy) return;
    if (medals < SPEC.BET) { setAuto(false); noMedals(); return; }
    busy = true;
    $('#lever').disabled = true;
    var my = gen, stale = function () { return my !== gen; }; // ログアウト等で世代が変わったら結果を捨てる
    var before = state;
    View.winLine(-1); View.setHint(''); View.navi(null);
    spinAll();
    var started = Date.now(), res;
    try {
      res = await backend.spin(MACHINE.id, forceValue());
    } catch (e) {
      var s = Reels.stopsFor('miss', Math.random);
      strips.forEach(function (_, i) { setStop(i, s[i]); });
      busy = false; $('#lever').disabled = false;
      if (stale()) return;
      await onSpinError(e);
      return;
    }
    if (stale()) { busy = false; $('#lever').disabled = false; return; }
    try {
      var cue = res.cue || {};
      sessionGain += (res.settledPayout || 0) + res.payout - SPEC.BET;
      if (cue.battle === 1) enemy = ['👹', '👺', '🐉', '🦖'][Math.floor(Math.random() * 4)];
      // ゲーム中の液晶: 回す前の state にこのゲームのステージ・バトルを重ねる
      View.render(Object.assign({}, before, { stage: cue.stage || before.stage }),
        { cue: cue, avatar: myAvatar(), enemy: enemy, endingGain: SPEC.MODELS[MACHINE.model].endingGain });
      if (res.navi) {
        View.navi(res.navi, []);
        View.setHint('<span class="navi">' + View.orderText(res.navi) + '</span>');
      } else if (res.settledPayout != null) {
        View.setHint('<span class="hint">前回の押し順ベルを精算 +' + res.settledPayout + '枚</span>');
      }
      // 弱い予告は通常時・前兆（public では normal）のゲームだけ。バトル中は出さない
      var preview = before.mode === 'normal' && !cue.battle ? Fx.pick({ koyaku: res.koyaku }, Math.random) : { kind: 'none' };
      await sleep(Math.max(0, 500 - (Date.now() - started)));
      if (cue.battle) await battleStep(cue.battle);
      await preEffect(preview);
      var g = makeGame(res);
      await new Promise(function (resolve) {
        g.done = resolve; game = g;
        setStopsEnabled();
        if (auto()) autoStop(g);
      });
      game = null; setStopsEnabled();
      if (g.err) throw g.err;
      if (stale()) return;
      View.navi(null); if (res.navi || res.settledPayout != null) View.setHint(''); // 終わったゲームのナビは消す
      var stopRes = null;
      if (g.pendingStop) stopRes = await settleBell(g);
      else medals = res.medals;
      if (stale()) return;
      View.winLine(Reels.judge(g.pos).line);
      mstats = (stopRes && stopRes.stats) || res.stats;
      var after = stopRes ? stopRes.state : res.state;
      // メダルの表示は演出の後（先に増えると告知のネタバレになる。ナビどおりのベルの +8 だけは止めた時点で出す）
      var ends = await postEffect(res, stopRes, after);
      if (stale()) return;
      state = after;
      renderLcd(cue.battle === 4 ? null : cue);
      renderBar();
      // AT 終了画面（液晶を新しい状態にしてから出す。閉じるまで次のゲームへ進まない）
      for (var k = 0; k < ends.length; k++) { setAuto(false); await View.endOverlay(ends[k], myAvatar()); }
      if (medals < SPEC.BET) setAuto(false);
    } catch (e) {
      if (stale()) return;
      console.error('[slot]', e);
      setAuto(false);
      if (e && e.fromStop) msg(e.status === 423 ? 'サイトがロック中のため回せません' : '通信エラーが起きました。状態を読み込み直します', true);
      else msg('表示でエラーが起きました', true);
      try { await loadHall(); enterMachine(); if (e && e.fromStop && e.status !== 423) msg(''); } catch (e2) { /* そのまま */ }
    } finally {
      game = null; setStopsEnabled();
      busy = false; $('#lever').disabled = false;
    }
    if (stale()) return;
    if (medals < SPEC.BET) noMedals();
    if (auto()) setTimeout(pullLever, 250 / (window.slotSpeed || 1));
  }
  // オート: ナビがあればその順、なければランダムな順。途中でオンにしたら、まだ止めていないリールをその順で
  async function autoStop(g) {
    if (g.autoRunning) return; // オンオフを繰り返しても止める処理は 1 本だけ
    g.autoRunning = true;
    try {
      var order = g.res.navi || ORDERS[Math.floor(Math.random() * ORDERS.length)];
      for (var n = 0; n < 3; n++) {
        await sleep(220);
        if (game !== g || !auto()) return;
        var next = order.filter(function (r) { return !g.stopped[r]; })[0];
        if (next == null) return;
        stopReel(next);
      }
    } finally { g.autoRunning = false; }
  }

  async function onSpinError(e) {
    if (e.status === 429) { await sleep(500); if (auto()) pullLever(); return; }
    setAuto(false);
    if (e.status === 400 && e.body && e.body.code === 'no_medals') { medals = 0; renderBar(); noMedals(); return; }
    if (e.status === 423) { msg('サイトがロック中のため回せません', true); return; }
    msg('通信エラーが起きました。状態を読み込み直します', true);
    try { await loadHall(); enterMachine(); msg(''); } catch (e2) { /* そのまま */ }
  }
  function noMedals() {
    msg('メダルが足りません。' + '<a href="' + link() + '">ホール</a>で救済（1日1回）を受け取れる場合があります。' +
        '<a href="/">勉強してポイントを稼ぐ</a>とメダルも増えます（獲得ptの1/10）。', true);
  }

  // ── 演出 ──────────────────────────────────────────────
  var showFx = View.showFx, clearFx = View.clearFx;
  function rivalAvatar() {
    var others = ((hall && hall.feed) || []).map(function (f) { return f.avatar; }).filter(Boolean);
    return others.length ? others[Math.floor(Math.random() * others.length)] : '👑';
  }
  function vs(hitMe) {
    return '<div class="vs"><span' + (hitMe ? ' class="hit"' : '') + '>' + esc(myAvatar()) + '</span><span>⚡</span><span class="hit">' + esc(enemy) + '</span></div>';
  }
  // 停止ボタンを押す前（弱い予告）
  async function preEffect(fx) {
    if (fx.kind === 'flash') await View.flash();
    else if (fx.kind === 'tint') await View.tint(700);
    else if (fx.kind === 'freeze') {
      var m = $('#lcd-msg'), old = m.innerHTML; m.textContent = '……';
      await sleep(1200); m.innerHTML = old; // リールは回ったまま止められない
    } else if (fx.kind === 'cutin') {
      await showFx('fx-cutin', '<div class="big">' + esc(myAvatar()) + '</div><div>チャンス！</div>', 900); clearFx();
    } else if (fx.kind === 'rival') {
      await showFx('fx-cutin', '<div class="big">' + esc(rivalAvatar()) + '</div><div>激アツ！！</div>', 1000); clearFx();
    }
  }
  // 前兆のバトル（最後の 4G をまたぐ）。1..3 は途中経過、4 は決着ゲーム（結果は止めた後の battleEnd）
  async function battleStep(n) {
    await showFx('fx-battle', vs(false) + '<div>' + (n < 4 ? 'バトル ' + n + '/4' : '決着！') + '</div>', n < 4 ? 900 : 1100);
    clearFx();
  }
  async function battleEnd(win) {
    await showFx('fx-battle', vs(true) + '<div>……！</div>', 1000);
    if (!win) await showFx('fx-lose', '残念……', 1100);
    clearFx();
  }
  // 3 本止めた後（告知・上乗せ・7・継続・エンディング）。events はサーバーの順で集め、見せる順は下で決める。戻り値 = at_end の一覧
  async function postEffect(res, stopRes, after) {
    var cue = res.cue || {};
    var ev = (res.settledEvents || []).concat(res.events || [], (stopRes && stopRes.events) || []);
    var find = function (t) { return ev.filter(function (e) { return e.type === t; })[0]; };
    var atStart = find('at_start'), cont = find('continue');
    if (cue.battle === 4) await battleEnd(cue.reveal === 'at' || cue.reveal === 'cz');
    if (atStart) {
      if (atStart.freeze) { await showFx('fx-black', '', 900); await showFx('fx-kiwami', '極', 1400); }
      else if (atStart.ceiling) await showFx('fx-gold', '天井到達！', 1000);
      await showFx('fx-rainbow', (cue.reveal === 'cz_win' ? 'CZ成功！<br>' : '') + (atStart.kiwami ? '極 ' : '') + 'AT確定！！', 1600);
    }
    if (find('cz_start')) await showFx('fx-cz', 'CZ突入！', 1300);
    if (cue.reveal === 'cz_lose') await showFx('fx-lose', 'CZ失敗……', 1000);
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.type === 'uwanose') await showFx('fx-uwanose', '+' + (e.games | 0) + 'G', 900);
      else if (e.type === 'kiwami_up' && e.reason === 'chance') await showFx('fx-gold', '極 昇格！', 1400);
      else if (e.type === 'decide_end') await showFx('fx-gold', 'AT ' + (e.games | 0) + 'G スタート！', 1200);
      else if (e.type === 'challenge_start') await showFx('fx-battle', '継続チャレンジ！<div style="font-size:.85rem">7 を 7 個そろえろ</div>', 1300);
      else if (e.type === 'seven' && e.count > 0) await showFx('fx-seven', '7 × ' + (e.count | 0) + '<div style="font-size:.9rem">' + (e.got | 0) + '/7</div>', 600);
    }
    if (cont) {
      if (cont.reversal) await showFx('fx-seven', '7 - 7 - 7 !!', 1000);
      await showFx('fx-rainbow', '継続！<div style="font-size:1rem">SET ' + (after.atSets | 0) + '</div>', 1500);
      if (ev.some(function (x) { return x.type === 'kiwami_up' && x.reason === 'reversal'; })) await showFx('fx-gold', '極 昇格！', 1400);
    }
    if (cue.reveal === 'end') await showFx('fx-lose', '継続ならず……', 1000);
    if (find('ending')) await showFx('fx-gold', 'ENDING', 2000);
    clearFx();
    return ev.filter(function (x) { return x.type === 'at_end'; });
  }

  // ── 台画面: 操作 ───────────────────────────────────────
  function auto() { return $('#auto').checked; }
  function setAuto(on) { $('#auto').checked = on; }
  // 強制は 1 回だけ（選んだまま毎ゲーム効くと、チャンス目の上乗せで AT が終わらなくなる）
  function forceValue() {
    if ($('#admin-force').hidden) return '';
    var v = $('#force').value;
    $('#force').value = '';
    return v;
  }
  // n 倍速（デモ・管理者の確認用）。演出の待ち時間とオートの間隔が縮む。端末に記憶する
  function setSpeed(n) {
    window.slotSpeed = [1, 2, 4, 8].indexOf(n) >= 0 ? n : 1;
    $('#speed').value = String(window.slotSpeed);
    document.documentElement.style.setProperty('--slot-speed', window.slotSpeed);
    try { localStorage.setItem('slot_speed', String(window.slotSpeed)); } catch (e) { /* 記憶できなくても動く */ }
  }
  try { setSpeed(Number(localStorage.getItem('slot_speed')) || 1); } catch (e) { setSpeed(1); }
  $('#speed').addEventListener('change', function () { setSpeed(Number(this.value)); this.blur(); });
  $('#lever').addEventListener('click', pullLever);
  stopBtns.forEach(function (b, i) { b.addEventListener('click', function () { stopReel(i); }); });
  $('#auto').addEventListener('change', function () {
    this.blur();
    if (!auto()) return;
    if (!busy) pullLever(); else if (game) autoStop(game);
  });
  document.addEventListener('keydown', function (e) {
    if (!MACHINE || $('#machine').hidden) return;
    if (View.isEndOpen()) {
      // AT 終了画面: Space / Enter / Esc で閉じる。押しっぱなし（repeat）と開いた直後 600ms は無視（オートの連打で即閉じしない）。
      // それ以外のキー（F5・Ctrl+R など）は邪魔しない。クリックはすぐ閉じる
      if (['Space', 'Enter', 'NumpadEnter', 'Escape'].indexOf(e.code) < 0) return;
      e.preventDefault();
      if (!e.repeat && View.endOpenMs() >= 600) View.dismissEnd();
      return;
    }
    if (e.target && e.target.matches && e.target.matches('input:not([type=checkbox]),select,textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); pullLever(); }
    var k = { KeyJ: 0, KeyK: 1, KeyL: 2 }[e.code];
    if (k != null) stopReel(k);
  });

  function enterMachine() {
    $('#machine').hidden = false;
    $('#back').href = link();
    $('#m-title').textContent = '台' + MACHINE.id + '（' + modelName(MACHINE.model) + '）' + (DEMO ? ' 設定' + backend.settings[MACHINE.id - 1] : '');
    $('#admin-force').hidden = !(DEMO || (appShell.user && appShell.user.isAdmin));
    if ($('#admin-force').hidden) window.slotSpeed = 1; // 倍速はデモと管理者だけ
    var mine = hall.myState.find(function (x) { return x.machineId === MACHINE.id; });
    state = mine ? mine.state : Engine.publicState(Engine.initialState());
    medals = hall.medals;
    mstats = (hall.machines.find(function (m) { return m.id === MACHINE.id; }) || {}).stats || null;
    View.navi(null); View.setHint(''); View.winLine(-1);
    renderLcd(null);
    renderBar();
    appShell.dock($('#slot-bar'));
    if (medals < SPEC.BET) noMedals();
  }

  // ── 起動 ──────────────────────────────────────────────
  async function loadHall() {
    hall = await backend.hall();
    if (hall.dailyBonus) msg('今日のボーナス +' + hall.dailyBonus + '枚！');
  }
  var started = false, gen = 0; // gen: ログアウトで古い読み込み結果を捨てるための世代番号
  function showLogin() {
    gen++;
    msg('ログインするとスロットで遊べます（右上からログイン）');
    $('#hall').hidden = true; $('#machine').hidden = true; setAuto(false);
  }
  async function start() {
    if (started) return;
    started = true;
    var my = ++gen;
    try { await loadHall(); }
    catch (e) {
      if (my !== gen) return;
      started = false;
      msg(e && e.status === 423 ? 'サイトがロック中のため遊べません' : '読み込みに失敗しました。再読み込みしてください', true);
      return;
    }
    if (my !== gen) return;
    if (MACHINE) enterMachine(); else renderHall();
  }

  if (DEMO) {
    appShell.mount(document.getElementById('app-shell-bar'), { nav: window.APP_NAV });
    msg('デモモード：サーバーを使わずに回しています（メダルは保存されません）'); start();
  } else {
    // appshell:auth は mount 中に同期で発火することがあるので、先に待ち受ける
    window.addEventListener('appshell:auth', function (e) {
      if (e.detail) { if (!started) msg(''); start(); } // トークン更新でも発火するので、遊んでいる最中のメッセージは消さない
      else { started = false; showLogin(); }
    });
    appShell.mount(document.getElementById('app-shell-bar'), { nav: window.APP_NAV });
    if (appShell.user) start();
  }
})();
