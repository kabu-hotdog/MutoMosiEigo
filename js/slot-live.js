// 台の画面の「いま打っている人」パネル（window.SlotLive）。js/slot.js が台の画面に入ったら start、離れたら stop。
// 取得: GET /api/slot/live（3 分以内に回した・自分以外・(人, 台) ごと。サーバーが公開 state から作った要約だけ）。
// 更新: Supabase Realtime の Broadcast（公開 topic 'slot-live'・event 'changed'。中身のない合図）を受けたら
//       500ms まとめて取り直す（同時に 1 本まで）。5 秒で SUBSCRIBED にならない・切れたら 3 秒ごとのポーリングに切り替える。
//       合図があっても 30 秒ごとに取り直す（打つのをやめた人を消すため）。タブが隠れている間は全部止める。
// 表示は esc / tu（js/util.js）を通す。アニメーションは AT・極になった瞬間の短い光だけ（transform / opacity）。
(function () {
  var TOPIC = 'slot-live', EVENT = 'changed';
  var COALESCE_MS = 500, POLL_MS = 3000, SAFETY_MS = 30000, SUB_WAIT_MS = 5000, FLASH_MS = 1600;
  var STAGE = { day: '☀ 昼', evening: '🌇 夕方', night: '🌙 夜', zencho: '⚡ 前兆ステージ' };
  var cfg = null, running = false, paused = false;
  var inflight = false, again = false, coalesceT = null, pollT = null, safetyT = null, subT = null;
  var ch = null, subscribed = false, prev = null, rows = new Map(), flashUntil = {};

  function esc(s) { return window.esc ? window.esc(s) : String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tu(s) { return window.tu ? window.tu(s) : String(s || ''); }
  function n(v) { return typeof v === 'number' && isFinite(v) ? Math.trunc(v) : 0; }
  function fmtNet(v) { return v > 0 ? '+' + v.toLocaleString() : v < 0 ? '−' + (-v).toLocaleString() : '±0'; }
  function agoText(s) { return s < 10 ? 'いま' : s < 60 ? s + '秒前' : Math.floor(s / 60) + '分前'; }
  function inAT(st) { return st === 'at' || st === 'challenge' || st === 'bonus'; }

  function statusHtml(p) {
    var st = p.status;
    if (st === 'normal') {
      var g = STAGE[p.stage] ? p.stage : 'day';
      return '<span class="lv-st">通常 ' + n(p.sinceHit) + 'G</span><span class="lv-stage lv-sg-' + g + '">' + STAGE[g] + '</span>';
    }
    if (st === 'cz') return '<span class="lv-st lv-cz">CZ</span>';
    if (st === 'hiki') return '<span class="lv-st lv-hiki">引き戻し</span>';
    var kw = p.kiwami ? '<span class="lv-kw">極</span>' : '';
    if (st === 'challenge') return kw + '<span class="lv-st lv-at">継続チャレンジ 7×' + n(p.sevens) + '</span>';
    if (st === 'bonus') return kw + '<span class="lv-st lv-at">ボーナス 7×' + n(p.sevens) + '</span>';
    return kw + '<span class="lv-st lv-at">AT ' + n(p.sets) + 'セット目 ' + fmtNet(n(p.gain)) + '枚</span>';
  }
  function modelName(m) { var M = window.SlotSpec && SlotSpec.MODELS[m]; return M ? M.name : ''; }
  function rowHtml(p) {
    var net = n(p.net);
    return '<span class="lv-ava" aria-hidden="true">' + esc(p.avatar || '🐸') + '</span>' +
      '<span class="lv-body">' +
        '<span class="lv-top"><b class="lv-name">' + esc(tu(p.username)) + '</b><span class="lv-ago">' + agoText(n(p.ago)) + '</span></span>' +
        '<span class="lv-mc">台' + n(p.machineId) + (modelName(p.model) ? '（' + esc(modelName(p.model)) + '）' : '') +
          '<span class="lv-net ' + (net > 0 ? 'up' : net < 0 ? 'down' : '') + '" title="今回（打ち始めてからの差枚）">今回 ' + fmtNet(net) + '枚</span></span>' +
        '<span class="lv-line">' + statusHtml(p) + '</span>' +
      '</span>';
  }

  function render(players) {
    var list = cfg.list, now = Date.now(), seen = {}, before = prev;
    prev = {};
    players.forEach(function (p) {
      var key = n(p.userId) + ':' + n(p.machineId);
      seen[key] = true;
      var old = before && before[key];
      // AT に入った・極になった瞬間だけ光らせる（最初の読み込みと、新しく出てきた行は光らせない）
      if (old && ((inAT(p.status) && !inAT(old.status)) || (p.kiwami && !old.kiwami))) flashUntil[key] = now + FLASH_MS;
      prev[key] = { status: p.status, kiwami: !!p.kiwami };
      var el = rows.get(key);
      if (!el) {
        el = document.createElement('a');
        rows.set(key, el);
      }
      el.href = cfg.link(n(p.machineId));
      el.className = 'lv-row lv-' + (p.status || 'normal') + (p.kiwami ? ' kw' : '') + (n(p.machineId) === cfg.machineId ? ' here' : '') +
        (flashUntil[key] > now ? ' lv-flash' : '');
      el.title = '台' + n(p.machineId) + ' へ';
      var h = rowHtml(p);
      if (el.__h !== h) { el.innerHTML = h; el.__h = h; }
      list.appendChild(el);                        // 並び順どおりに付け直す（同じ要素なら移動だけ・光は続く）
    });
    rows.forEach(function (el, key) { if (!seen[key]) { el.remove(); rows.delete(key); delete flashUntil[key]; } });
    cfg.empty.hidden = players.length > 0;
    cfg.count.textContent = players.length ? players.length + '人' : '';
    cfg.root.hidden = false;
  }

  function refresh() {
    if (!running || paused) return;
    if (inflight) { again = true; return; }
    inflight = true;
    Promise.resolve().then(cfg.fetch).then(function (r) {
      if (running && !paused) render((r && Array.isArray(r.players)) ? r.players : []);
    }).catch(function () { /* 次の合図・ポーリングで取り直す */ }).then(function () {
      inflight = false;
      if (again) { again = false; soon(); }
    });
  }
  function soon() { if (!coalesceT) coalesceT = setTimeout(function () { coalesceT = null; refresh(); }, COALESCE_MS); }

  function startPolling() { if (!pollT && running && !paused) pollT = setInterval(refresh, POLL_MS); }
  function stopPolling() { clearInterval(pollT); pollT = null; }

  function subscribe() {
    var sb = null;
    try { sb = window.api && api.sb ? api.sb() : window.__mutoSb; } catch (e) { sb = null; }
    if (!sb || !sb.channel) { startPolling(); return; }
    subscribed = false;
    try {
      ch = sb.channel(TOPIC).on('broadcast', { event: EVENT }, function () { soon(); });
      var mine = ch;
      ch.subscribe(function (status) {
        if (mine !== ch) return;                   // 片付けた古いチャンネル
        if (status === 'SUBSCRIBED') { subscribed = true; clearTimeout(subT); stopPolling(); soon(); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { subscribed = false; startPolling(); }
      });
    } catch (e) { ch = null; startPolling(); return; }
    clearTimeout(subT);
    subT = setTimeout(function () { if (!subscribed) startPolling(); }, SUB_WAIT_MS);
  }
  function unsubscribe() {
    clearTimeout(subT); subT = null;
    var c = ch; ch = null; subscribed = false;
    if (c) { try { (api.sb ? api.sb() : window.__mutoSb).removeChannel(c); } catch (e) { try { c.unsubscribe(); } catch (e2) { /* 片付けで止めない */ } } }
  }

  function resume() {
    if (!running) return;
    paused = false;
    refresh();
    subscribe();
    clearInterval(safetyT); safetyT = setInterval(refresh, SAFETY_MS);
  }
  function pause() {
    paused = true;
    clearTimeout(coalesceT); coalesceT = null; again = false;
    stopPolling(); clearInterval(safetyT); safetyT = null;
    unsubscribe();
  }
  function onVis() { if (!running) return; if (document.hidden) pause(); else if (paused) resume(); }

  // opts: { root, list, empty, count, fetch: () => Promise<{players}>, link: (machineId) => href, machineId }
  function start(opts) {
    stop();
    cfg = opts; running = true; prev = null;
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', stop);
    if (document.hidden) { paused = true; return; }
    resume();
  }
  function stop() {
    if (!running) return;
    running = false;
    pause();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', stop);
    rows.forEach(function (el) { el.remove(); }); rows.clear(); flashUntil = {}; prev = null;
    if (cfg && cfg.root) cfg.root.hidden = true;
  }

  // 戻る/進むでページがそのまま戻ってきた（bfcache）ときは、離れる前の設定で再開する
  window.addEventListener('pageshow', function (e) { if (e.persisted && cfg && !running) start(cfg); });

  window.SlotLive = { start: start, stop: stop, _render: function (players) { render(players); } };
})();
