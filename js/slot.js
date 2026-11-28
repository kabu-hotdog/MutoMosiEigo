// スロット（slot.html）の画面制御。ホール画面（台を選ぶ）と台画面（?m=N）。
// 抽選はサーバー（POST /api/slot/spin）。画面は結果に合わせてリールを止め、演出を見せるだけ。
// ?demo=1 はサーバーを使わずブラウザ内でエンジンを回す確認用モード（メダルは保存されない・設定を表示する）。
(function () {
  var SPEC = window.SlotSpec, Engine = window.SlotEngine, Reels = window.SlotReels, Fx = window.SlotFx;
  var params = new URLSearchParams(location.search);
  var DEMO = params.get('demo') === '1';
  var MID = Number(params.get('m')) || 0;
  var MACHINE = SPEC.MACHINES.find(function (m) { return m.id === MID; }) || null;
  var $ = function (s) { return document.querySelector(s); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var link = function (extra) { return '/slot.html' + (extra || DEMO ? '?' + [extra, DEMO ? 'demo=1' : ''].filter(Boolean).join('&') : ''); };

  // ── バックエンド（本番 = API、デモ = ブラウザ内） ─────────────────
  function serverBackend() {
    return {
      hall: function () { return api.get('/api/slot/hall'); },
      spin: function (machineId, force) { return api.post('/api/slot/spin', force ? { machineId: machineId, force: force } : { machineId: machineId }); },
      rescue: function () { return api.post('/api/slot/rescue'); }
    };
  }
  function demoBackend() {
    var blank = function () { return { games: 0, at_count: 0, replay: 0, bell: 0, cherry: 0, watermelon: 0, chance: 0 }; };
    // タブ内ではホールと台画面で同じ設定・メダルを共有する（sessionStorage）
    var saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('slot_demo')); } catch (e) { saved = null; }
    if (!saved || !saved.settings || saved.settings.length !== SPEC.MACHINES.length || typeof saved.medals !== 'number') saved = null;
    var settings = saved ? saved.settings : Engine.pickSettings(SPEC.MACHINES.length, Math.random);
    var states = saved ? (saved.states || {}) : {}, stats = saved ? (saved.stats || {}) : {}, medals = saved ? saved.medals : 1000;
    var day = (saved && saved.day) || new Date().toISOString().slice(0, 10);
    function save() { try { sessionStorage.setItem('slot_demo', JSON.stringify({ settings: settings, medals: medals, states: states, stats: stats, day: day })); } catch (e) { /* 保存できなくても動く */ } }
    save();
    console.info('[slot demo] 設定', settings);
    return {
      settings: settings,
      hall: function () {
        return Promise.resolve({
          medals: medals, dailyBonus: 0, rescueAvailable: medals < SPEC.BET,
          machines: SPEC.MACHINES.map(function (m) { return { id: m.id, model: m.model, stats: Object.assign(blank(), stats[m.id]) }; }),
          myState: Object.keys(states).map(function (id) { return { machineId: Number(id), state: states[id] }; }),
          feed: [], ranking: []
        });
      },
      spin: function (machineId, force) {
        if (medals < SPEC.BET) {
          var err = new Error('no medals'); err.status = 400; err.body = { code: 'no_medals', error: 'メダルが足りません' };
          return Promise.reject(err);
        }
        var mc = SPEC.MACHINES.find(function (m) { return m.id === machineId; });
        var r = Engine.spin(SPEC.MODELS[mc.model], settings[machineId - 1], states[machineId] || Engine.initialState(), Math.random, force);
        states[machineId] = r.state;
        medals += r.payout - SPEC.BET;
        var st = stats[machineId] || (stats[machineId] = blank());
        st.games++;
        if (r.koyaku in st) st[r.koyaku]++;
        if (r.events.some(function (e) { return e.type === 'at_win'; })) st.at_count++;
        save();
        return sleep(120).then(function () {
          return { koyaku: r.koyaku, payout: r.payout, medals: medals, events: r.events, state: r.state, stats: Object.assign({}, st) };
        });
      },
      rescue: function () { medals = 30; save(); return Promise.resolve({ medals: medals }); }
    };
  }
  var backend = DEMO ? demoBackend() : serverBackend();

  // ── 共通 ───────────────────────────────────────────────
  var hall = null;          // /api/slot/hall の応答
  function msg(html, bad) {
    var el = $('#slot-msg');
    el.hidden = !html; el.innerHTML = html || ''; el.classList.toggle('bad', !!bad);
  }
  function myAvatar() { return (window.appShell && appShell.user && appShell.user.avatar) || '🐸'; }
  function statsText(s) {
    return '本日 ' + s.games + 'G ／ AT ' + s.at_count + '回 ／ 🍒' + s.cherry + ' 🍉' + s.watermelon + ' 🎯' + s.chance;
  }
  function modelName(m) { return SPEC.MODELS[m].name; }

  // ── ホール画面 ─────────────────────────────────────────
  function renderHall() {
    $('#hall').hidden = false;
    $('#hall-medals').textContent = hall.medals.toLocaleString();
    $('#rescue').hidden = !hall.rescueAvailable;
    var atBy = {};
    hall.myState.forEach(function (x) { if (x.state.mode === 'at') atBy[x.machineId] = x.state; });
    $('#hall-grid').innerHTML = hall.machines.map(function (m) {
      var at = atBy[m.id];
      return '<a class="mcard model-' + m.model + '" href="' + link('m=' + m.id) + '">' +
        '<b>' + m.id + '</b><span class="kind">' + esc(modelName(m.model)) + (DEMO ? '（設定' + backend.settings[m.id - 1] + '）' : '') + '</span>' +
        '<span class="data">' + m.stats.games + 'G ／ AT ' + m.stats.at_count + '回</span>' +
        (at ? '<span class="at-badge">AT 残り' + at.atGamesLeft + 'G</span>' : '') + '</a>';
    }).join('');
    $('#feed').innerHTML = hall.feed.length ? hall.feed.map(function (f) {
      return '<li>' + esc(f.avatar || '🐸') + ' ' + esc(tu(f.username)) + ' 台' + f.machine_id + ' AT ' + f.sets + '連 +' + f.gain + '枚</li>';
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
  var state = Engine.initialState(), medals = 0, mstats = null, sessionGain = 0;
  var busy = false, pending = null;
  var stopBtns = Array.prototype.slice.call(document.querySelectorAll('.stop'));
  function setStopsEnabled(on) { stopBtns.forEach(function (b, i) { b.disabled = !on || !pending || pending.stopped[i]; }); }

  function sg(g) { return (g >= 0 ? '+' : '') + g; }
  function renderMachineInfo() {
    $('#bar-medals').textContent = medals.toLocaleString();
    $('#cab').classList.toggle('mode-at', state.mode === 'at');
    if (state.mode === 'at') {
      $('#lcd-msg').textContent = 'AT SET ' + state.atSet + ' ／ 残り ' + state.atGamesLeft + 'G ／ ' + (state.atGain >= 0 ? '+' : '') + state.atGain + '枚';
      $('#bar-at').textContent = 'AT中 ' + sg(state.atGain) + '枚 ／ 今回 ' + sg(sessionGain) + '枚';
    } else {
      $('#lcd-msg').textContent = state.sinceHit + 'G';
      $('#bar-at').textContent = '今回 ' + sg(sessionGain) + '枚';
    }
    if (mstats) $('#bar-stats').textContent = '台' + MACHINE.id + ' ' + statsText(mstats);
  }

  function stopReel(i) {
    if (!pending || pending.stopped[i]) return;
    pending.stopped[i] = true;
    setStop(i, pending.stops[i]);
    setStopsEnabled(true);
    if (pending.stopped.every(Boolean)) pending.done();
  }

  async function pullLever() {
    if (busy) return;
    if (medals < SPEC.BET) { setAuto(false); noMedals(); return; }
    busy = true;
    $('#lever').disabled = true;
    var before = state;
    spinAll();
    var started = Date.now(), res;
    try {
      res = await backend.spin(MACHINE.id, forceValue());
    } catch (e) {
      var s = Reels.stopsFor('miss', Math.random);
      strips.forEach(function (_, i) { setStop(i, s[i]); });
      busy = false; $('#lever').disabled = false;
      await onSpinError(e);
      return;
    }
    try {
      var fx = Fx.pick({ mode: before.mode, koyaku: res.koyaku, events: res.events }, Math.random);
      await sleep(Math.max(0, 500 - (Date.now() - started)));
      await preEffect(fx);
      await new Promise(function (resolve) {
        pending = { stops: Reels.stopsFor(res.koyaku, Math.random), stopped: [false, false, false], done: resolve };
        setStopsEnabled(true);
        if (auto()) autoStop(pending);
      });
      pending = null; setStopsEnabled(false);
      sessionGain += res.payout - SPEC.BET;
      medals = res.medals; state = res.state; mstats = res.stats;
      renderMachineInfo();
      await postEffect(fx, res);
      if (fx.win || medals < SPEC.BET) setAuto(false);
    } catch (e) {
      setAuto(false);
      msg('表示でエラーが起きました', true);
      try { await loadHall(); enterMachine(); } catch (e2) { /* そのまま */ }
    } finally {
      pending = null; setStopsEnabled(false);
      busy = false; $('#lever').disabled = false;
    }
    if (medals < SPEC.BET) noMedals();
    if (auto()) setTimeout(pullLever, 250);
  }
  async function autoStop(p) {
    for (var i = 0; i < 3; i++) { await sleep(220); if (pending !== p) return; stopReel(i); }
  }

  async function onSpinError(e) {
    if (e.status === 429) { await sleep(500); if (auto()) pullLever(); return; }
    setAuto(false);
    if (e.status === 400 && e.body && e.body.code === 'no_medals') { medals = 0; renderMachineInfo(); noMedals(); return; }
    if (e.status === 423) { msg('サイトがロック中のため回せません', true); return; }
    msg('通信エラーが起きました。状態を読み込み直します', true);
    try { await loadHall(); enterMachine(); msg(''); } catch (e2) { /* そのまま */ }
  }
  function noMedals() {
    msg('メダルが足りません。' + '<a href="' + link() + '">ホール</a>で救済（1日1回）を受け取れる場合があります。' +
        '<a href="/">勉強してポイントを稼ぐ</a>とメダルも増えます（獲得ptの1/10）。', true);
  }

  // ── 演出 ──────────────────────────────────────────────
  async function showFx(cls, html, ms) {
    var el = $('#lcd-fx'); el.className = 'lcd-fx on ' + cls; el.innerHTML = html;
    await sleep(ms);
  }
  function clearFx() { var el = $('#lcd-fx'); el.className = 'lcd-fx'; el.innerHTML = ''; }
  function rivalAvatar() {
    var others = ((hall && hall.feed) || []).map(function (f) { return f.avatar; }).filter(Boolean);
    return others.length ? others[Math.floor(Math.random() * others.length)] : '👑';
  }
  // 停止ボタンを押す前（予告）
  async function preEffect(fx) {
    if (fx.kind === 'flash') {
      var l = $('#lcd'); l.classList.remove('fx-flash'); void l.offsetWidth; l.classList.add('fx-flash');
      await sleep(300);
    } else if (fx.kind === 'tint') {
      var t = $('#lcd'); t.classList.add('fx-tint');
      await sleep(700); t.classList.remove('fx-tint');
    } else if (fx.kind === 'freeze') {
      var m = $('#lcd-msg'), old = m.textContent; m.textContent = '……';
      await sleep(1200); m.textContent = old; // リールは回ったまま止められない
    } else if (fx.kind === 'cutin') {
      await showFx('fx-cutin', '<div class="big">' + esc(myAvatar()) + '</div><div>チャンス！</div>', 900); clearFx();
    } else if (fx.kind === 'rival') {
      await showFx('fx-cutin', '<div class="big">' + esc(rivalAvatar()) + '</div><div>激アツ！！</div>', 1000); clearFx();
    }
  }
  async function battle(win, isSet) {
    var enemy = isSet ? '🐉' : '👹';
    await showFx('fx-battle', '<div class="vs"><span>' + esc(myAvatar()) + '</span><span>VS</span><span class="hit">' + enemy + '</span></div><div>' + (isSet ? '継続バトル' : 'バトル') + '</div>', 1400);
    await showFx('fx-battle', '<div class="vs"><span class="hit">' + esc(myAvatar()) + '</span><span>⚡</span><span class="hit">' + enemy + '</span></div><div>……！</div>', 1000);
    if (!win) { await showFx('fx-lose', '残念……', 1100); clearFx(); }
  }
  // 3 つ止まった後（告知・バトルの結果・上乗せ・継続・AT 終了）
  async function postEffect(fx, res) {
    if (fx.kind === 'battle') await battle(fx.win, false);
    else if (fx.kind === 'blackout') await showFx('fx-black', '', 700);
    if (fx.win) { await showFx('fx-rainbow', 'AT確定！！', 1600); clearFx(); }
    if (fx.uwanose) { await showFx('fx-uwanose', '+' + fx.uwanose + 'G', 900); clearFx(); }
    if (fx.setEnd) {
      await battle(fx.cont, true);
      if (fx.cont) { await showFx('fx-rainbow', 'セット継続！ SET ' + res.state.atSet, 1300); clearFx(); }
    }
    if (fx.atEnd) {
      await showFx('fx-lose', 'AT終了<br>' + fx.atEnd.sets + '連 ／ ' + (fx.atEnd.gain >= 0 ? '+' : '') + fx.atEnd.gain + '枚', 2200); clearFx();
    }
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
  $('#lever').addEventListener('click', pullLever);
  stopBtns.forEach(function (b, i) { b.addEventListener('click', function () { stopReel(i); }); });
  $('#auto').addEventListener('change', function () {
    this.blur();
    if (!auto()) return;
    if (!busy) pullLever(); else if (pending) autoStop(pending);
  });
  document.addEventListener('keydown', function (e) {
    if (!MACHINE || $('#machine').hidden) return;
    if (e.target && e.target.matches && e.target.matches('input:not([type=checkbox]),select,textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); pullLever(); }
    var k = { KeyJ: 0, KeyK: 1, KeyL: 2 }[e.code];
    if (k != null) stopReel(k);
  });

  function enterMachine() {
    $('#machine').hidden = false;
    $('#back').href = link();
    $('#m-title').textContent = '台' + MACHINE.id + '（' + modelName(MACHINE.model) + '）' + (DEMO ? ' 設定' + backend.settings[MACHINE.id - 1] : '');
    $('#lcd-ava').textContent = myAvatar();
    $('#admin-force').hidden = !(DEMO || (appShell.user && appShell.user.isAdmin));
    var mine = hall.myState.find(function (x) { return x.machineId === MACHINE.id; });
    state = mine ? mine.state : Engine.initialState();
    medals = hall.medals;
    mstats = (hall.machines.find(function (m) { return m.id === MACHINE.id; }) || {}).stats || null;
    renderMachineInfo();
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
