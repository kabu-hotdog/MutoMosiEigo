// スロット（slot.html）の画面制御 v2。ホール画面（台を選ぶ）と台画面（?m=N）。
// 抽選はサーバー（POST /api/slot/spin）。押し順ベルは 3 本止めた後に POST /api/slot/stop で精算する（2 段階）。
// 画面は結果に合わせてリールを止め、演出を見せるだけ。液晶などの描画は js/slot-view.js（window.SlotView）。
// 演出: spin の応答から js/slot-scenario.js がタイミング（lever / stop1〜3 / after / next）ごとのステップを組み立て、
//       js/slot-stage.js（window.SlotStage）が描く。音は js/slot-audio.js（window.SlotAudio・初期はミュート）。
// ?demo=1 はサーバーを使わずブラウザ内でエンジンを回す確認用モード（メダルは保存されない・設定を表示する）。
(function () {
  var SPEC = window.SlotSpec, Engine = window.SlotEngine, Reels = window.SlotReels, View = window.SlotView;
  var Scenario = window.SlotScenario, Stage = window.SlotStage;
  var Audio = window.SlotAudio || { play: function () {}, bgm: function () {}, isMuted: function () { return true; },
                                    setMuted: function () {}, getVolume: function () { return 0; }, setVolume: function () {} };
  var ENEMIES = ['', '🦇', '👹', '🐉']; // cue.enemy: 1 弱 / 2 中 / 3 強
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
        var bet = Engine.betOf(states[machineId] || Engine.initialState());   // リプレイの次は無料（サーバーと同じ）
        if (medals < bet) return Promise.reject(bad('no_medals', 'メダルが足りません'));
        var lv = Engine.lever(model(machineId), settings[machineId - 1], states[machineId] || Engine.initialState(), Math.random, force);
        var r = lv.result, settled = lv.settled;
        states[machineId] = r.state;
        medals += (settled ? settled.payout : 0) + r.payout - r.bet;
        if (settled) applyEvents(machineId, null, settled.events, false);
        var st = applyEvents(machineId, r.koyaku, r.events, true);
        save();
        return sleep(120).then(function () {
          return { koyaku: r.koyaku, payout: r.payout, bet: r.bet, freeNext: r.freeNext, pendingStop: r.pendingStop, navi: r.navi, cue: r.cue, events: r.events,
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
      rescue: function () { medals = 100; save(); return Promise.resolve({ medals: medals }); },
      // デモ専用: メダル補充（+1000）
      refill: function () { medals += 1000; save(); return Promise.resolve({ medals: medals }); },
      // デモ専用: 8台の設定だけを引き直す（メダル・台の状態はそのまま）
      reroll: function () { settings = Engine.pickSettings(SPEC.MACHINES.length, Math.random); save(); return Promise.resolve(settings); }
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
    View.countTo($('#hall-medals'), hall.medals, { fmt: function (v) { return v.toLocaleString(); } });
    $('#rescue').hidden = !hall.rescueAvailable;
    var atBy = {}, hidden = {};
    hall.myState.forEach(function (x) {
      // 後告知がまだの台は、当たる前の見た目（AT中のバッジ・回数を出さない）
      var h = loadHidden(x.machineId, x.state);
      if (h) hidden[x.machineId] = h;
      var st = h ? h.shown : x.state;
      if (View.inAT(st.mode)) atBy[x.machineId] = st;
    });
    $('#hall-grid').innerHTML = hall.machines.map(function (m) {
      var at = atBy[m.id], s = hidden[m.id] && hidden[m.id].shownStats ? hidden[m.id].shownStats : m.stats;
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
  var initStops = Reels.stopsFor('miss', Math.random);   // 最初の見た目もハズレの形（7-7-7 などがたまたま揃わない）
  strips.forEach(function (el, i) {
    var st = Reels.STRIPS[i];
    el.innerHTML = st.concat(st, st).map(symHtml).join(''); // 3 周分並べて、真ん中の周に止める
    setStop(i, initStops[i]);
  });
  function setStop(i, p) {
    strips[i].classList.remove('spinning');
    strips[i].style.transform = 'translateY(' + (-(19 + p) * H) + 'px)'; // 中段に STRIPS[i][p]
  }
  function spinAll() { strips.forEach(function (el) { el.style.transform = ''; el.classList.add('spinning'); }); }

  // ── 台画面: 1 ゲームの流れ ──────────────────────────────
  // state = public state（サーバーの応答）。前兆中も mode は 'normal'（stage が 'zencho'）
  var state = Engine.publicState(Engine.initialState()), medals = 0, mstats = null, sessionGain = 0;
  // メダルの表示: レバーで 3 枚を先に減らし、払い出しは小役がそろったときに足す（addPayout）。
  // serverMedals = サーバーの最新の値。ゲームの終わりと次のレバーで表示をこれに合わせる（reconcile。ずれは「今回」にも反映）
  // 払い出しは「+N」をラインに出してメダルの表示まで飛ばし、着いたら足す（Stage.payoutPop）。
  // 飛んでいる途中の「+N」は次のレバーでも打ち切らない（着いたら足す。レバーの −3 はその上に重ねる）。
  // 合わせ込み（reconcile）は飛んでいる分（p.n）を見込んで、全部着いたときにサーバーの値になるようにする（表示が跳ねない）
  var serverMedals = 0, pops = [];
  // 「今回」（sessionGain）はサーバーの差枚（slot_state.net。この台で打ち始めてから・3 分空いたら 0 から）と同じ値。
  // serverNet = サーバーの最新の差枚（デモは null = 画面だけで数える）。reconcile でメダルと一緒に合わせる。
  // lastSpinMs = 前回 spin の時刻（3 分空いたらサーバーが 0 から数え直すので、レバーの時点で画面も 0 にする）
  var serverNet = null, lastSpinMs = 0, NET_GAP_MS = 180 * 1000;
  function addPayout(n, where) {
    if (!(n > 0)) return null;
    var p = { landed: false, n: n };
    p.land = function () {
      if (p.landed) return;
      p.landed = true;
      var k = pops.indexOf(p); if (k >= 0) pops.splice(k, 1);
      medals += p.n; sessionGain += p.n;
      renderBar();
    };
    pops.push(p);
    var h = Stage.payoutPop(n, where, p.land);
    p.flush = function () { h.flush(); p.land(); };
    return p;
  }
  function flushPops() { pops.slice().forEach(function (p) { p.flush(); }); }
  function inFlight() { return pops.reduce(function (a, p) { return a + p.n; }, 0); }
  function medalsAll() { return medals + inFlight(); }   // 飛んでいる分も含めた枚数
  function reconcile(server) {
    if (server == null) return;
    var d = server - medalsAll();
    var before = sessionGain;
    if (d) medals += d;
    if (serverNet != null) sessionGain = serverNet - inFlight();   // 飛んでいる「+N」が着いたらサーバーの差枚になる
    else sessionGain += d;
    if (d || sessionGain !== before) renderBar();
  }
  // レバーの −3: 数えている途中でも、表示と行き先をその場で 3 減らす（View.shift）
  // このゲームの BET: 前のゲームがリプレイなら 0（無料の1回転・state.replay）
  function curBet() { return state && state.replay ? 0 : SPEC.BET; }
  function betNow(bet) {
    if (!bet) return;
    medals -= bet; sessionGain -= bet;
    View.shift($('#bar-medals'), -bet, fmtMedals);
    View.shift($('#bar-at'), -bet, fmtGain);
    renderBar();
  }
  // レバーがガコンと下がってバネで戻る（見た目だけ。音はレバーの音）
  function pullAnim() {
    var lv = $('#lever'); if (!lv) return;
    lv.classList.remove('pulled'); void lv.offsetWidth; lv.classList.add('pulled');
    clearTimeout(pullAnim.t); pullAnim.t = setTimeout(function () { lv.classList.remove('pulled'); }, 450 / (window.slotSpeed || 1));
  }
  // REPLAY ランプ（レバーの上）: 次のゲームが無料のあいだ点く
  function replayLamp(on) { var l = $('#replay-lamp'); if (l) l.classList.toggle('on', !!on); }
  var busy = false, game = null, premiumNext = false;
  // shown = 液晶とバーに見せている state。後告知（次ゲームのレバーで告知）の間は、当たる前の見た目のまま
  var shown = state, pendingNext = null, heldStats = null, curBgm = null;
  var battleBgm = false, lastCue = null;   // 前兆バトルの途中（決着のゲームの後まで）: バトルの BGM（js/slot-audio.js bgm_battle）
  // 後告知の保存（台ごと・sessionStorage）。ホールへ戻ったり再読み込みしても、次のレバーまで当たりを隠し、そこで告知する。
  //   { next: 告知のステップ, shown: 見せている state, shownStats: 見せている台データ, stats: 告知後の台データ, real: 本当の state }
  //   real が今の state と違えば（別の端末で回した等）捨てる
  function stableStr(o) {
    if (Array.isArray(o)) return '[' + o.map(stableStr).join(',') + ']';
    if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + stableStr(o[k]); }).join(',') + '}';
    return JSON.stringify(o === undefined ? null : o);
  }
  function hidKey(mid) { return 'slot_hidden_' + (DEMO ? 'demo' : ((window.appShell && appShell.user && appShell.user.id) || 'u')) + '_' + mid; }
  function saveHidden(mid, h) {
    try { if (h) sessionStorage.setItem(hidKey(mid), JSON.stringify(h)); else sessionStorage.removeItem(hidKey(mid)); } catch (e) { /* 保存できなくても動く */ }
  }
  function loadHidden(mid, real) {
    var h = null;
    try { h = JSON.parse(sessionStorage.getItem(hidKey(mid))); } catch (e) { h = null; }
    if (!h || !Array.isArray(h.next) || !h.shown || h.real !== stableStr(real)) { if (h) saveHidden(mid, null); return null; }
    return h;
  }
  var stopBtns = Array.prototype.slice.call(document.querySelectorAll('.stop'));
  function setStopsEnabled() { stopBtns.forEach(function (b, i) { b.disabled = !game || game.pressed[i] || game.holding || !!game.autoSeq || !!(game.spinBtn && game.spun[i]); }); }
  function sameOrder(a, b) { return !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }

  function fmtMedals(v) { return v.toLocaleString(); }
  function fmtGain(v) { return '今回 ' + sg(v) + '枚'; }
  function renderBar() {
    // メダルと「今回」は 1 ずつ動かす。メダルが増えるときは 1 枚ごとに払い出しの音
    View.countTo($('#bar-medals'), medals, { fmt: fmtMedals,
      tick: function (dir) { if (dir > 0) Audio.play('payout_tick'); } });
    View.countTo($('#bar-at'), sessionGain, { fmt: fmtGain }); // mode の情報（AT の獲得など）は液晶だけに出す
    if (mstats) { var t = '台' + MACHINE.id + ' ' + statsText(mstats); $('#bar-stats').textContent = t; $('#bar-stats').title = t; }
  }
  var enemy = ENEMIES[2];
  function viewOpts(cue) {
    var md = SPEC.MODELS[MACHINE.model];
    return { cue: cue, avatar: myAvatar(), enemy: enemy, endingGain: md.endingGain, ceiling: md.ceiling, overflowGames: md.sevenOverflowGames };
  }
  function renderLcd(cue) { View.render(shown, viewOpts(cue)); }

  // 1 ゲーム分のリールの止め方。
  //   押し順ベル以外: spin の応答で 3 本の位置を先に決める（stopsFor）。
  //   押し順ベル: どのリールが最後に止まるか分からないので、1 本止めるたびに Reels.bellNext で位置を決める。
  //     最後の 1 本は hit/miss の 2 通りを持ち、ナビどおりに押したら hit をすぐ表示（8 枚を先に加算）、
  //     それ以外は回したまま /stop の応答を待ち、正解なら hit・外れなら miss で止める。
  //   7-7-7 をそろえるゲーム（逆転継続の最終G）がベルだった場合は 7-7-7 の表示を優先し、/stop は止めた後に呼ぶだけ。
  function makeGame(res, sc) {
    var cue = res.cue || {};
    // 見えない 7: リールに見せる 7 を 1 個減らす（サーバーの個数・メーターはそのまま）
    var sv = Math.max(0, (cue.sevens | 0) - (sc && sc.hiddenSeven && !cue.sevenLine ? 1 : 0));
    var g = { res: res, stopped: [false, false, false], order: [], pos: [null, null, null], sevens: sv,
              pendingStop: !!res.pendingStop, bell: !!res.pendingStop && !cue.sevenLine,
              stopP: null, final: null, last: -1, optimistic: false, done: null,
              pressed: [false, false, false], nPressed: 0, holding: false, sc: null, special: false };
    if (!g.bell) g.stops = Reels.stopsFor(res.pendingStop ? 'miss' : res.koyaku, rng, { sevens: sv, sevenLine: cue.sevenLine });
    return g;
  }

  // リーチ目（確定目）: シナリオが選んだゲームだけ、役は同じで「特別な並び」が見える停止形にする（押し順ベル・7 の演出は除く）
  function useReach(g, sc, res) {
    var cue = res.cue || {}, r = null;
    // 上乗せを 7-7-7 で見せるゲーム（ハズレだけ・押し順ベルではない）: 7-7-7 の形（判定は seven・払い出しなし）
    if (sc.sevenLine && !g.bell && !res.pendingStop && res.koyaku === 'miss') g.stops = Reels.stopsFor('miss', rng, { sevens: 3, sevenLine: true });
    else if (sc.sevenLine) sc.stop3 = sc.stop3.filter(function (x) { return x.type !== 'sevenLineUwanose'; });
    if (sc.reach && !g.bell && !res.pendingStop && !cue.sevenLine && !(cue.sevens | 0) && Reels.reachStops) r = Reels.reachStops(res.koyaku, rng);
    if (r) g.stops = r.stops;
    sc.stop3 = sc.stop3.filter(function (x) { if (x.type !== 'reachMe') return true; x.line = r ? r.line : null; return !!r; });
  }

  // 停止ボタン: リールはすぐ止める。そのタイミング（n 本目 = stop1〜3）の演出は裏で並行して見せる（Stage.background）。
  // block: true の演出（止まらない・遅れ）だけは見せ終わるまでリールを止めない（熱い合図）
  function stopReel(i) {
    var g = game;
    if (g && g.spinBtn) { spinPress(g, i); return; }            // 回転ボタン（演出）: 押したリールが回り始める
    if (g && g.autoSeq && !g.seqCall) return;                    // 回転ボタンの後の自動停止の途中は押せない
    if (g && g.merge && !g.merging) { mergeStop(g); return; }   // 停止ボタンの合体（演出）: どれを押しても 3 リールが続けて止まる
    if (!g || g.pressed[i] || g.holding) return;
    g.pressed[i] = true;
    var nth = ++g.nPressed;
    var steps = (g.sc && g.sc['stop' + nth]) || [];
    steps.forEach(function (x) { if (x.type === 'silentStop') x.reel = i; });
    var blk = steps.filter(function (x) { return x.block; }), nb = steps.filter(function (x) { return !x.block && !x.lock; });
    var lk = steps.filter(function (x) { return x.lock && !x.block; });
    if (!blk.length) { doStop(g, i, nth); if (nb.length) Stage.background(nb); if (lk.length) lockAfterStop(g, lk); return; }
    g.holding = true; setStopsEnabled(); Stage.cancelBg();
    Stage.playAll(blk).then(function () {
      g.holding = false;
      if (game !== g) return;
      doStop(g, i, nth);
      if (nb.length) Stage.background(nb);
      if (lk.length) lockAfterStop(g, lk);
    }, function (e) { g.holding = false; g.err = e; g.done(); });
  }
  // 停止ボタンの合体: 左→中→右（まだのもの）を順に止める。停止の演出（block / lock）は 1 本ずつ待つ。押し順ベル（/stop を使うゲーム）では出さない
  async function mergeStop(g) {
    if (g.merging) return;
    g.merging = true;
    try {
      for (var r = 0; r < 3; r++) {
        while (game === g && g.holding) await sleep(30);
        if (game !== g) return;
        if (g.pressed[r]) continue;
        stopReel(r);
        await sleep(110);
      }
    } finally { g.merging = false; }
  }
  // 回転ボタン（演出・仕様 §15-B3）: レバーで結果（spin）は済んでいる。リールは止まって見え、停止ボタンは「回転」。
  // 押したリール（J/K/L・オートも同じ）から回り始め、3 本とも回ったら 左→中→右 で自動で止まる（停止の演出は 1 本ずつ待つ）。
  // 押し順ベル（ナビ・/stop を待つゲーム）では使わない（mergeOk と同じ条件）
  var SPIN_LABEL = '回転';
  function spinStart(g) {
    g.spinBtn = true; g.spun = [false, false, false];
    strips.forEach(function (el) { el.classList.remove('spinning'); });
    stopBtns.forEach(function (b) { b._label = b.textContent; b.textContent = SPIN_LABEL; b.classList.add('spin-mode'); });
  }
  function spinLabels() { stopBtns.forEach(function (b) { if (b._label != null) b.textContent = b._label; b._label = null; b.classList.remove('spin-mode'); }); }
  function spinPress(g, i) {
    if (g.spun[i] || g.holding) return;
    g.spun[i] = true;
    strips[i].classList.add('spinning');
    stopBtns[i].textContent = '';
    Audio.play('lever', { volume: 0.6 });
    if (g.spun.every(Boolean)) {
      g.spinBtn = false; g.autoSeq = true; spinLabels(); setStopsEnabled();
      (async function () {
        await sleep(600);
        for (var r = 0; r < 3; r++) {
          while (game === g && g.holding) await sleep(30);
          if (game !== g) return;
          if (g.pressed[r]) continue;
          g.seqCall = true; try { stopReel(r); } finally { g.seqCall = false; }
          await sleep(260);
        }
        g.autoSeq = false;
        if (game === g) setStopsEnabled();
      })();
    } else setStopsEnabled();
  }
  // lock のステップ（バトルの攻防）: リールは止めたうえで、見せ終わるまで停止ボタンを押せない（オートも待つ）
  function lockAfterStop(g, lk) {
    // 最後の停止なら待たない（全停止後に hpDone で待つ）。順番待ちにすぐ全部入れる（hpDone が最後の攻防まで待てるように）
    if (game !== g || g.order.length >= 3) { lk.forEach(function (x) { Stage.play(x); }); return; }
    g.holding = true; setStopsEnabled();
    Stage.playAll(lk).then(function () { g.holding = false; if (game === g) setStopsEnabled(); });
  }
  // 例外は pullLever に渡す（ここで投げるとゲームが止まったままになる）
  function doStop(g, i, nth) {
    try { stopReelInner(g, i, nth); }
    catch (e) { g.err = e; g.done(); }
  }
  function stopReelInner(g, i, nth) {
    if (!(g.sc && g.sc.silent && g.sc.silent.indexOf(nth) >= 0))            // 無音停止（違和感の演出）
      Audio.play(nth === 1 && g.special ? 'reel_stop_special' : 'reel_stop', g.highStop === nth ? { pitch: 4 } : undefined); // レア小役は第1停止の音が変わる・高い停止音（演出）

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
        g.optPop = addPayout(SPEC.PAYOUT.bell, { line: Reels.judge(g.pos).line, koyaku: 'bell' });
        Audio.play('bell');                            // 払い出しの音はメダルの表示に合わせて鳴る（renderBar）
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
      if (g.optPop && !g.optPop.landed) g.optPop.n = 0;  // 先に足した 8 枚を取り消す（未精算のベルは次の spin で精算される）
      reconcile(g.res.medals);
      if (e && typeof e === 'object') e.fromStop = true;
      throw e;
    }
    if (g.bell && (!g.optimistic || !r.correct)) {
      g.pos[g.last] = r.correct ? g.final.hit : g.final.miss;
      setStop(g.last, g.pos[g.last]);
    }
    if (r.correct && !g.optimistic) Audio.play('bell');
    serverMedals = r.medals;
    if (typeof r.net === 'number') serverNet = r.net;
    if (!g.optimistic) addPayout(r.payout, { line: Reels.judge(g.pos).line, koyaku: r.correct ? 'bell' : 'miss' });
    else if (!r.correct) {                              // 先に 8 枚を足したが外れだった（1 枚）
      if (g.optPop && !g.optPop.landed) g.optPop.n = r.payout | 0;
      reconcile(r.medals);
    }
    // 外れても正解の押し順は見せない（ユーザーの決定）
    return r;
  }

  async function pullLever() {
    if (busy) return;
    var bet = curBet();
    if (medalsAll() < bet) { setAuto(false); noMedals(); return; }
    busy = true;
    $('#lever').disabled = true;
    pullAnim();
    var my = gen, stale = function () { return my !== gen; }; // ログアウト等で世代が変わったら結果を捨てる
    var before = state;
    // 画面に見えているステージ（後告知の間は当たる前の見た目 = 昼のことがある）。ステージ移動はここから見せる
    var shownStage = shown && shown.mode === 'normal' ? (shown.stage || 'day') : null;
    View.winLine(-1); View.setHint(''); View.navi(null); Stage.reset(); spinLabels();
    // レバー: リールと音はすぐ（応答を待たない）。後告知があるゲームはその演出が無音スタートなので鳴らさない
    spinAll();
    if (!pendingNext) Audio.play('lever');
    // 3 枚はレバーを押した時点で減らす（応答を待たない。回せなかったら戻す）
    reconcile(serverMedals);
    if (serverNet != null && lastSpinMs && Date.now() - lastSpinMs > NET_GAP_MS) { serverNet = 0; sessionGain = 0 - inFlight(); }
    betNow(bet);
    replayLamp(false);
    var started = Date.now(), res;
    try {
      res = await backend.spin(MACHINE.id, forceValue());
    } catch (e) {
      var s = Reels.stopsFor('miss', Math.random);
      strips.forEach(function (_, i) { setStop(i, s[i]); });
      medals += bet; sessionGain += bet; renderBar();   // 回せなかったので BET を戻す
      replayLamp(curBet() === 0);
      if (stale()) { busy = false; $('#lever').disabled = false; return; }
      // 回せなくても（メダル不足など）、隠していた当たりは告知する
      if (pendingNext) { try { await revealPending(); } catch (e2) { /* そのまま */ } renderLcd(null); }
      busy = false; $('#lever').disabled = false;
      if (stale()) return;
      await onSpinError(e);
      return;
    }
    if (stale()) { busy = false; $('#lever').disabled = false; return; }
    try {
      var cue = res.cue || {};
      var ctx = Scenario.context(res, before);
      // プレミア演出の強制（確認用・画面だけ）: 次に AT が当たるゲームまで持ち越す
      if (premiumNext) ctx.premium = true;
      if ((res.events || []).some(function (e) { return e.type === 'at_start'; })) premiumNext = false;
      var sc = Scenario.build(ctx, Math.random);   // HP バトルの展開は cue.battleTurn（サーバー）
      if (shownStage) sc.lever = sc.lever.filter(function (x) {
        if (x.type !== 'stageChange') return true;
        x.from = shownStage;
        return x.from !== x.to;                        // 見えているステージと同じなら移動は見せない
      });
      if (typeof res.net === 'number') { serverNet = res.net; lastSpinMs = Date.now(); }
      serverMedals = res.medals;                       // 3 枚を引き、このゲームの払い出し（押し順ベルは /stop で）と前回の精算を足した値
      if (res.settledPayout) addPayout(res.settledPayout, { label: '前回のベル' });
      if (cue.enemy) enemy = ENEMIES[cue.enemy] || enemy;
      if (!cue.battle) Stage.endBattle();               // バトルが終わったら HP バーを片付ける（バトル中はゲームをまたいで残す）
      // 前兆バトルの BGM（決着のゲームの間も鳴らし、ゲームの終わりの updateBgm で戻す）。昇格バトルは AT の曲のまま
      battleBgm = !!(cue.battle && !cue.promoBattle && cue.battleTurn);
      if (battleBgm && curBgm !== 'bgm_battle') { curBgm = 'bgm_battle'; Audio.bgm(curBgm); }
      if (cue.battle === 1) allyPick = null;             // 仲間（ホールの他の人）の顔ぶれはバトルごとに選び直す
      // 前のゲームの後告知（次ゲームのレバーで告知）を先に見せ、液晶・台データを本当の state に戻す
      if (pendingNext) {
        await revealPending();
        if (stale()) return;
      }
      var hide = sc.announce === 'nextLever' && sc.next.length > 0; // このゲームの当たりを次のレバーまで隠す
      // ゲーム中の液晶: 回す前の state にこのゲームのステージ・バトルを重ねる
      // バトル中は見えているステージのまま（決着のゲームは cue.stage が決着後の昼になるので、それを使うと決着が分かってしまう）
      View.render(Object.assign({}, before, { stage: cue.battle ? (before.stage || cue.stage) : (cue.stage || before.stage) }), viewOpts(cue));
      if (res.navi) {
        View.navi(res.navi, []);                     // ナビはリールの上の ①②③ だけ（液晶には重ねて出さない）
      } else if (res.settledPayout != null) {
        View.setHint('<span class="hint">前回の押し順ベルを精算 +' + res.settledPayout + '枚</span>');
      }
      await sleep(Math.max(0, 300 - (Date.now() - started)));
      // 停止ボタンの合体は押し順ベル（ナビ・/stop を待つゲーム）では見せない（シナリオも小役 bell には出さない）
      var mergeOk = !res.pendingStop && !res.navi && res.koyaku !== 'bell';
      if (!mergeOk) sc.lever = sc.lever.filter(function (x) { return x.type !== 'stopMerge' && x.type !== 'spinButtons'; });
      // レバーの演出: 遅れスタート・フリーズ（block）だけ待ち、ほかは停止と並行して見せる
      await Stage.playAll(sc.lever.filter(function (x) { return x.block; }));
      if (stale()) return;
      Stage.background(sc.lever.filter(function (x) { return !x.block; }));
      if (Stage.armReels) Stage.armReels(sc);   // 全部7・偽の 7 揃い・アバター揃い: 止まった瞬間にそのリールを化けさせる
      var g = makeGame(res, sc);
      g.sc = sc;
      useReach(g, sc, res);
      g.special = sc.stop1.some(function (x) { return x.type === 'rareSign'; });
      var hs = sc.lever.filter(function (x) { return x.type === 'highStop'; })[0];
      g.highStop = hs ? hs.reel | 0 : 0;
      // 停止ボタンの合体（演出）: 押し順ベル（ナビ・/stop を待つゲーム）では使わない（シナリオも出さない）
      g.merge = !g.bell && mergeOk && sc.lever.some(function (x) { return x.type === 'stopMerge'; });
      if (!g.bell && !g.merge && mergeOk && sc.lever.some(function (x) { return x.type === 'spinButtons'; })) spinStart(g);
      await new Promise(function (resolve) {
        g.done = resolve; game = g;
        setStopsEnabled();
        if (auto()) autoStop(g);
      });
      game = null; setStopsEnabled();
      if (g.err) throw g.err;
      if (stale()) return;
      View.navi(null); if (res.settledPayout != null) View.setHint(''); // 終わったゲームのナビは消す
      var stopRes = null;
      if (g.pendingStop) stopRes = await settleBell(g);
      else { addPayout(res.payout, { line: Reels.judge(g.pos).line, koyaku: res.koyaku }); winSound(res, Reels.judge(g.pos).line); }
      if (stale()) return;
      View.winLine(Reels.judge(g.pos).line);
      var newStats = (stopRes && stopRes.stats) || res.stats;
      if (hide) heldStats = newStats; else mstats = newStats;   // 隠す当たりの回数（AT など）は告知まで台データに出さない
      var after = stopRes ? stopRes.state : res.state;
      // 全停止後の演出。精算（前ゲームの自動精算・/stop）で起きたエンディングはシナリオに入っていないので足す
      var extra = (res.settledEvents || []).concat((stopRes && stopRes.events) || []);
      var afterSteps = sc.after.slice();
      var isEnding = function (x) { return x.type === 'ending'; };
      if (extra.some(isEnding) && !afterSteps.some(isEnding)) afterSteps.push({ type: 'ending', text: 'ENDING', sound: 'ending' });
      // メダルの表示は演出の後（先に増えると告知のネタバレになる。ナビどおりのベルの +8 だけは止めた時点で出す）
      await Stage.hpDone(15000);                     // HP バトルの攻防（順番待ち）を見せ終わってから
      if (afterSteps.length) {
        await Stage.bgDone(2500);                    // 第3停止の演出を見せ終わってから（全停止後の演出は順番に）
        Stage.cancelBg();
        await Stage.playAll(afterSteps);
      }
      if (stale()) return;
      state = after;
      // 後告知: このゲームは当たっていないように見せ（前兆はガセの見た目）、次のレバーで告知する
      if (hide) {
        pendingNext = sc.next;
        shown = before.mode === 'normal' ? Object.assign({}, before, { stage: 'day', sinceHit: (before.sinceHit | 0) + 1 }) : state;
        saveHidden(MACHINE.id, { next: pendingNext, shown: shown, shownStats: mstats, stats: heldStats, real: stableStr(state) });
      } else shown = state;
      renderLcd(cue.battleFinal || (!cue.battleTurn && cue.battle === 4) || pendingNext ? null : cue);
      lastCue = cue;
      renderBar(); updateBgm();
      // 表示をサーバーの値に合わせる（通常はすでに同じ）。「+N」が飛んでいる途中なら、着いてから合わせる
      reconcile(serverMedals);
      // AT 終了画面（液晶を新しい状態にしてから出す。閉じるまで次のゲームへ進まない）
      var ends = (res.settledEvents || []).concat(res.events || [], (stopRes && stopRes.events) || [])
        .filter(function (x) { return x.type === 'at_end'; });
      for (var k = 0; k < ends.length; k++) { setAuto(false); Audio.play('at_end'); await View.endOverlay(ends[k], myAvatar()); }
      if (medalsAll() < curBet()) setAuto(false);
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
    if (medalsAll() < curBet()) noMedals();
    if (auto()) setTimeout(pullLever, 580 / (window.slotSpeed || 1)); // 次のゲームまで約0.58秒（1倍）
  }
  // 隠していた当たりを告知して、液晶・台データ・BGM を本当の state に戻す
  async function revealPending() {
    var nx = pendingNext;
    pendingNext = null;
    saveHidden(MACHINE.id, null);
    await Stage.playAll(nx);
    shown = state;
    if (heldStats) { mstats = heldStats; heldStats = null; }
    renderBar(); updateBgm();
  }
  // 小役の音と払い出しの音（押し順ベルは stopReelInner / settleBell で鳴らす）
  function winSound(res, line) {
    if (res.koyaku !== 'replay') return;
    Audio.play('replay');
    // 払い出しはなく、次のゲームが無料: 「REPLAY」をラインに出し、レバーの上の REPLAY ランプを点ける
    Stage.play({ type: 'replayPop', line: line });
    replayLamp(true);
  }
  // BGM: AT 系の mode は AT の曲（極は別の曲）、引き戻しゾーンも AT の続きなので同じ曲を 60% の音量で。それ以外（AT 終了後）は無音
  function updateBgm() {
    var zone = shown.mode === 'hikimodoshi';
    var name = View.inAT(shown.mode) || zone ? (shown.kiwami ? 'bgm_kiwami' : 'bgm_at') : null;
    if (battleBgm && lastCue && !lastCue.battleFinal && !pendingNext) name = 'bgm_battle';   // バトルの途中のゲームはバトルの曲のまま
    if (Audio.bgmVolume) Audio.bgmVolume(zone ? 0.6 : 1);
    if (name !== curBgm) { curBgm = name; Audio.bgm(name); }
  }
  // オート: ナビがあればその順、なければランダムな順。途中でオンにしたら、まだ止めていないリールをその順で
  async function autoStop(g) {
    if (g.autoRunning) return; // オンオフを繰り返しても止める処理は 1 本だけ
    g.autoRunning = true;
    try {
      var order = g.res.navi || ORDERS[Math.floor(Math.random() * ORDERS.length)];
      for (var n = 0; n < 3; n++) {
        await sleep(n === 0 ? 450 : 330); // 1倍のテンポ（レバーから約0.45秒、停止の間は約0.33秒）
        while (game === g && g.holding) await sleep(60); // 停止の演出の再生中は待つ
        if (game !== g || !auto()) return;
        while (game === g && g.autoSeq) await sleep(60);   // 回転ボタンの後の自動停止は待つ
        var next = order.filter(function (r) { return !g.pressed[r] && !(g.spinBtn && g.spun[r]); })[0];
        if (next == null) return;
        stopReel(next);
      }
    } finally { g.autoRunning = false; }
  }

  async function onSpinError(e) {
    if (e.status === 429) { await sleep(500); if (auto()) pullLever(); return; }
    setAuto(false);
    if (e.status === 400 && e.body && e.body.code === 'no_medals') { medals = 0; serverMedals = 0; renderBar(); noMedals(); return; }
    if (e.status === 423) { msg('サイトがロック中のため回せません', true); return; }
    msg('通信エラーが起きました。状態を読み込み直します', true);
    try { await loadHall(); enterMachine(); msg(''); } catch (e2) { /* そのまま */ }
  }
  function noMedals() {
    msg('メダルが足りません。' + '<a href="' + link() + '">ホール</a>で救済（1日1回）を受け取れる場合があります。' +
        '<a href="/">勉強してポイントを稼ぐ</a>とメダルも増えます（獲得ptの1/4）。', true);
  }

  // ── 演出の設定 ─────────────────────────────────────────
  // ライバル（他人のアバター）: 速報・ランキングの人から
  function rivalAvatar() {
    var mine = myAvatar();
    var others = ((hall && hall.feed) || []).concat((hall && hall.ranking) || [])
      .map(function (f) { return f.avatar; }).filter(function (a) { return a && a !== mine; });
    return others.length ? others[Math.floor(Math.random() * others.length)] : '👑';
  }
  // 乱入する人（速報・ランキングの他人）: { avatar, name }
  function rivalInfo() {
    var mine = myAvatar();
    var others = ((hall && hall.feed) || []).concat((hall && hall.ranking) || []).filter(function (f) { return f.avatar && f.avatar !== mine; });
    if (!others.length) return { avatar: '👑', name: '' };
    var o = others[Math.floor(Math.random() * others.length)];
    return { avatar: o.avatar, name: o.username ? tu(o.username) : '' };
  }
  // バトルの仲間（slot = 参戦順 0..2）: 速報・ランキングの他人から重ならないように。顔ぶれはバトルごとに選び直す（同じバトルの間は同じ人）
  var allyPick = null;
  function allyInfo(slot) {
    if (!allyPick) {
      var mine = myAvatar(), seen = {};
      var others = ((hall && hall.feed) || []).concat((hall && hall.ranking) || []).filter(function (f) {
        var k = (f.username || '') + '|' + f.avatar;
        if (!f.avatar || f.avatar === mine || seen[k]) return false;
        seen[k] = true; return true;
      });
      for (var i = others.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = others[i]; others[i] = others[j]; others[j] = t; }
      allyPick = others.map(function (o) { return { avatar: o.avatar, name: o.username ? tu(o.username) : '' }; });
    }
    var fb = [{ avatar: '🦊', name: '' }, { avatar: '🐼', name: '' }, { avatar: '🐯', name: '' }];
    slot = Math.max(0, slot | 0);
    return allyPick[slot] || fb[slot % fb.length];
  }
  Stage.configure({ avatar: myAvatar, myName: function () { return (window.appShell && appShell.user && appShell.user.username) ? tu(appShell.user.username) : ''; }, rival: rivalAvatar, rivalInfo: rivalInfo, allyInfo: allyInfo, enemy: function (n) { return ENEMIES[n] || ENEMIES[2]; },
                    isAuto: function () { return auto(); },
                    // 極昇格の大演出: 暗転で BGM を止め、見せ終わったら極の BGM へ（この後の updateBgm は同じ曲なので鳴らし直さない）
                    onKiwami: function (k) { curBgm = k === 'end' ? 'bgm_kiwami' : null; Audio.bgm(curBgm); },
                    // 楽曲変化（通常時の金の演出）: このゲームの間だけ特別な BGM（ゲームの終わりの updateBgm でいつもの曲に戻る）
                    onBgm: function (name) { curBgm = name; Audio.bgm(name); } });

  // ── 台画面: 操作 ───────────────────────────────────────
  // オート: 台のパーツ風ボタン（aria-pressed。ON は LED が点いて押し込まれた見た目）
  function auto() { return $('#auto').getAttribute('aria-pressed') === 'true'; }
  function setAuto(on) { $('#auto').setAttribute('aria-pressed', on ? 'true' : 'false'); }
  // 強制は 1 回だけ（選んだまま毎ゲーム効くと、チャンス目の上乗せで AT が終わらなくなる）
  function forceValue() {
    if ($('#admin-force').hidden) return '';
    var v = $('#force').value;
    $('#force').value = '';
    if (v === 'premium') { premiumNext = true; return 'at'; }   // プレミアは画面だけ（AT 当選を強制し、その告知でプレミア）
    return v;
  }
  // n 倍速（デモ・管理者の確認用）。演出の待ち時間とオートの間隔が縮む。端末に記憶する
  function setSpeed(n) {
    window.slotSpeed = [0.5, 1, 2, 4, 8].indexOf(n) >= 0 ? n : 1;
    $('#speed').value = String(window.slotSpeed);
    document.documentElement.style.setProperty('--slot-speed', window.slotSpeed);
    try { localStorage.setItem('slot_speed', String(window.slotSpeed)); } catch (e) { /* 記憶できなくても動く */ }
  }
  try { setSpeed(Number(localStorage.getItem('slot_speed')) || 1); } catch (e) { setSpeed(1); }
  $('#speed').addEventListener('change', function () { setSpeed(Number(this.value)); this.blur(); });
  // タブを裏に回している間は台のアニメーション（ランプ・歩くアバター・極の背景など）を止める（見ていないのに CPU・電池を使わない）
  function syncHidden() { document.documentElement.classList.toggle('page-hidden', document.hidden); }
  document.addEventListener('visibilitychange', syncHidden); syncHidden();
  // デモ専用のメダル補充。表示を確実にそろえるため、補充したら読み込み直す
  if (DEMO) {
    $('#demo-refill').hidden = false;
    $('#demo-refill').addEventListener('click', function () { backend.refill().then(function () { location.reload(); }); });
    $('#demo-reroll').hidden = false;
    $('#demo-fx').hidden = false;                       // 演出の確認ページ（slot-fx.html）
    $('#demo-reroll').addEventListener('click', function () { backend.reroll().then(function () { location.reload(); }); });
  }
  // 音: 🔇/🔊 と音量（SlotAudio が端末に記憶する。初期はミュート）
  function renderSnd() {
    $('#snd-toggle').textContent = Audio.isMuted() ? '🔇' : '🔊';
    $('#snd-vol').value = String(Audio.getVolume());
  }
  $('#snd-toggle').addEventListener('click', function () { Audio.setMuted(!Audio.isMuted()); renderSnd(); this.blur(); });
  $('#snd-vol').addEventListener('input', function () {
    Audio.setVolume(Number(this.value));
    if (Audio.isMuted() && Number(this.value) > 0) Audio.setMuted(false);
    renderSnd();
  });
  $('#snd-vol').addEventListener('change', function () { this.blur(); });
  renderSnd();
  $('#lever').addEventListener('click', pullLever);
  stopBtns.forEach(function (b, i) { b.addEventListener('click', function () { stopReel(i); }); });
  $('#auto').addEventListener('click', function () {
    setAuto(!auto());
    if (this.matches(':focus-visible')) { /* キーボード操作ならフォーカスは残す */ } else this.blur();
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
    if (Stage.onKey(e)) return; // PUSH ボタンの表示中は Space / Enter で押す
    if (e.target && e.target.matches && e.target.matches('input:not([type=checkbox]):not([type=range]),select,textarea')) return;
    if (e.target && e.target.id === 'auto' && ['Space', 'Enter', 'NumpadEnter'].indexOf(e.code) >= 0) return;   // オートのボタンは自分で切り替える
    if (e.code === 'Space') { e.preventDefault(); pullLever(); }
    var k = { KeyJ: 0, KeyK: 1, KeyL: 2 }[e.code];
    if (k != null) stopReel(k);
  });

  function enterMachine() {
    $('#machine').hidden = false;
    $('#back').href = link();
    $('#m-title').textContent = '台' + MACHINE.id + '（' + modelName(MACHINE.model) + '）' + (DEMO ? ' 設定' + backend.settings[MACHINE.id - 1] : '');
    $('#admin-force').hidden = !DEMO; // 演出確認・速さはデモだけ（本番では管理者でも使えない）
    if ($('#admin-force').hidden) { window.slotSpeed = 1; document.documentElement.style.setProperty('--slot-speed', 1); }
    var mine = hall.myState.find(function (x) { return x.machineId === MACHINE.id; });
    state = mine ? mine.state : Engine.publicState(Engine.initialState());
    Stage.reset(); Stage.endBattle(); battleBgm = false;   // バトルの画面（HP バー・仲間・戦場・ピンチの心音）は次のバトルのレバーで作り直す
    flushPops();
    medals = hall.medals; serverMedals = medals;
    // 「今回」= サーバーのこの台の差枚（デモは 0 から画面で数える）
    serverNet = DEMO ? null : (mine && typeof mine.net === 'number' ? mine.net : 0);
    sessionGain = serverNet != null ? serverNet : 0;
    lastSpinMs = mine && mine.ago != null ? Date.now() - mine.ago * 1000 : 0;
    mstats = (hall.machines.find(function (m) { return m.id === MACHINE.id; }) || {}).stats || null;
    // 後告知がまだなら、当たる前の見た目に戻して次のレバーで告知する
    var h = loadHidden(MACHINE.id, state);
    if (h) { pendingNext = h.next; shown = h.shown; heldStats = h.stats || null; if (h.shownStats) mstats = h.shownStats; }
    else { pendingNext = null; shown = state; heldStats = null; }
    View.navi(null); View.setHint(''); View.winLine(-1);
    renderLcd(null);
    renderBar(); updateBgm();
    appShell.dock($('#slot-bar'));
    if (medals < curBet()) noMedals();
    replayLamp(curBet() === 0);
    startLive();
  }
  // いま打っている人（js/slot-live.js）。デモは出さない
  function startLive() {
    if (DEMO || !window.SlotLive) return;
    SlotLive.start({ root: $('#live'), list: $('#live-list'), empty: $('#live-empty'), count: $('#live-count'), machineId: MACHINE.id,
      fetch: function () { return api.get('/api/slot/live'); }, link: function (id) { return link('m=' + id); } });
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
    if (window.SlotLive) SlotLive.stop();
    curBgm = null; Audio.bgm(null); battleBgm = false;
    try { Stage.endBattle(); if (Stage.restoreOut) Stage.restoreOut(); } catch (e) { /* 片付けで止めない */ }   // 台の外の演出（題名・カーソル・虹）も戻す
    if (game && game.done) game.done();             // 止める途中のゲームを終わらせる（busy が残らないように）
  }
  // 台の画面を離れたら BGM を止める
  window.addEventListener('pagehide', function () { curBgm = null; Audio.bgm(null); });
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
