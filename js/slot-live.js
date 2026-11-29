// 台の画面の「いま打っている人」パネル（window.SlotLive）。js/slot.js が台の画面に入ったら start、離れたら stop。
// 取得: GET /api/slot/live（3 分以内に回した・自分以外・(人, 台) ごと。サーバーが公開 state から作った要約だけ）。
// 更新: Supabase Realtime の Broadcast（公開 topic 'slot-live'・event 'changed'。中身のない合図）を受けたら
//       500ms まとめて取り直す（同時に 1 本まで）。5 秒で SUBSCRIBED にならない・切れたら 3 秒ごとのポーリングに切り替える。
//       合図があっても 30 秒ごとに取り直す（打つのをやめた人を消すため）。タブが隠れている間は全部止める。
// 表示は esc / tu（js/util.js）を通す。行は (userId, machineId) ごとに要素を使い回し、数字だけその場で更新する。
// アニメーション（短いものだけ・transform / opacity）: AT・極になった瞬間の光、数字の数え上げ（0.4〜0.8 秒）と増減の光、
// 行の出入り（フェード）。最初の描画とタブが見えるようになった直後は数えない。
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

  // ── 数字 ───────────────────────────────────────────────
  // <span class="lv-num" data-k="..."> を数え上げる。0.4〜0.8 秒・ease-out（差が大きいほど少し長い）。
  // requestAnimationFrame ごとに途中の値を出すので、大きな差でも 1 ずつは刻まない。増えたら緑・減ったら赤の短い光（::after の opacity）
  var reduced = false;
  try { reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduced = false; }
  function numSpan(k, v, fmt) { return '<span class="lv-num" data-k="' + k + '" data-v="' + v + '">' + fmt(v) + '</span>'; }
  function setNum(el, to, fmt, animate) {
    var c = el._lv || (el._lv = { cur: Number(el.getAttribute('data-v')) || 0, to: null, raf: 0 });
    if (c.to === to || (c.to == null && c.cur === to)) return;
    if (c.raf) cancelAnimationFrame(c.raf);
    var from = c.cur;
    c.to = to;
    if (!animate || reduced || from === to) { c.cur = to; c.raf = 0; el.textContent = fmt(to); return; }
    var diff = Math.abs(to - from), dur = Math.min(800, 400 + 150 * Math.log10(diff + 1)), t0 = 0;
    el.classList.remove('lv-up', 'lv-down'); void el.offsetWidth;
    el.classList.add(to > from ? 'lv-up' : 'lv-down');
    (function frame(ts) {
      var now = ts || performance.now();
      if (!t0) t0 = now;
      var t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      c.cur = t >= 1 ? to : Math.round(from + (to - from) * e);
      el.textContent = fmt(c.cur);
      c.raf = t >= 1 ? 0 : requestAnimationFrame(frame);
    })(0);
    clearTimeout(c.pulseT);
    c.pulseT = setTimeout(function () { el.classList.remove('lv-up', 'lv-down'); }, 800);   // 光（0.7 秒）が終わったら外す
  }
  function plain(v) { return String(v); }

  // 状態の行（形 = status と極。形が同じなら数字だけその場で更新する）
  function lineShape(p) { return (p.status || 'normal') + (p.kiwami ? '+kw' : ''); }
  function lineHtml(p) {
    var st = p.status;
    if (st === 'normal') {
      var g = STAGE[p.stage] ? p.stage : 'day';
      return '<span class="lv-st">通常 ' + numSpan('since', n(p.sinceHit), plain) + 'G</span><span class="lv-stage lv-sg-' + g + '">' + STAGE[g] + '</span>';
    }
    if (st === 'cz') return '<span class="lv-st lv-cz">CZ</span>';
    if (st === 'hiki') return '<span class="lv-st lv-hiki">引き戻し</span>';
    var kw = p.kiwami ? '<span class="lv-kw">極</span>' : '';
    if (st === 'challenge') return kw + '<span class="lv-st lv-at">継続チャレンジ 7×' + numSpan('sevens', n(p.sevens), plain) + '</span>';
    if (st === 'bonus') return kw + '<span class="lv-st lv-at">ボーナス 7×' + numSpan('sevens', n(p.sevens), plain) + '</span>';
    return kw + '<span class="lv-st lv-at">AT ' + numSpan('sets', n(p.sets), plain) + 'セット目 ' + numSpan('gain', n(p.gain), fmtNet) + '枚</span>';
  }
  var NUMS = { since: ['sinceHit', plain], sevens: ['sevens', plain], sets: ['sets', plain], gain: ['gain', fmtNet], net: ['net', fmtNet] };
  function modelName(m) { var M = window.SlotSpec && SlotSpec.MODELS[m]; return M ? M.name : ''; }
  // 行の骨組み（最初の 1 回だけ）。名前などの文字は updateRow で esc して入れる
  function buildRow(el, p) {
    el.innerHTML = '<span class="lv-ava" aria-hidden="true"></span>' +
      '<span class="lv-body">' +
        '<span class="lv-top"><b class="lv-name"></b><span class="lv-ago"></span></span>' +
        '<span class="lv-mc"><span class="lv-mname"></span>' +
          '<span class="lv-net" title="今回（打ち始めてからの差枚）">今回 ' + numSpan('net', n(p.net), fmtNet) + '枚</span></span>' +
        '<span class="lv-line"></span>' +
      '</span>';
    el._shape = null;
  }
  function updateRow(el, p, animate) {
    var q = function (s) { return el.querySelector(s); };
    var ava = esc(p.avatar || '🐸'), name = esc(tu(p.username));
    if (el._ava !== ava) { q('.lv-ava').innerHTML = ava; el._ava = ava; }
    if (el._name !== name) { q('.lv-name').innerHTML = name; el._name = name; }
    q('.lv-ago').textContent = agoText(n(p.ago));
    var mn = '台' + n(p.machineId) + (modelName(p.model) ? '（' + modelName(p.model) + '）' : '');
    if (q('.lv-mname').textContent !== mn) q('.lv-mname').textContent = mn;
    var net = n(p.net);
    q('.lv-net').className = 'lv-net' + (net > 0 ? ' up' : net < 0 ? ' down' : '');
    var shape = lineShape(p), line = q('.lv-line');
    if (el._shape !== shape) { line.innerHTML = lineHtml(p); el._shape = shape; }   // 形が変わったら作り直す（数えない）
    else if (p.status === 'normal') {
      var g = STAGE[p.stage] ? p.stage : 'day', sg = line.querySelector('.lv-stage');
      if (sg && sg.textContent !== STAGE[g]) { sg.className = 'lv-stage lv-sg-' + g; sg.textContent = STAGE[g]; }
    }
    Array.prototype.forEach.call(el.querySelectorAll('.lv-num'), function (sp) {
      var d = NUMS[sp.getAttribute('data-k')];
      if (d) setNum(sp, n(p[d[0]]), d[1], animate);
    });
  }

  // animateNext: 最初の描画・タブが見えるようになった直後は数えない（値をそのまま出す）
  var animateNext = false;
  function render(players) {
    var list = cfg.list, now = Date.now(), seen = {}, before = prev, animate = animateNext;
    prev = {};
    // 消えていく途中の行は並びの外（末尾）に置く
    var live = Array.prototype.filter.call(list.children, function (el) { return !el.classList.contains('lv-leave'); });
    players.forEach(function (p, i) {
      var key = n(p.userId) + ':' + n(p.machineId);
      seen[key] = true;
      var old = before && before[key];
      // AT に入った・極になった瞬間だけ光らせる（最初の読み込みと、新しく出てきた行は光らせない）
      if (old && ((inAT(p.status) && !inAT(old.status)) || (p.kiwami && !old.kiwami))) {
        flashUntil[key] = now + FLASH_MS;
        // 速報の合図（js/slot-stage-fx6.js のホール速報）。中身は生の値（受け取る側で esc する）
        emit({ kind: p.kiwami && !old.kiwami ? 'kiwami' : 'at', name: tu(p.username), avatar: p.avatar || '', machineId: n(p.machineId) });
      }
      prev[key] = { status: p.status, kiwami: !!p.kiwami };
      var el = rows.get(key), fresh = !el;
      if (fresh) {
        el = document.createElement('a');
        buildRow(el, p);
        rows.set(key, el);
      }
      el.href = cfg.link(n(p.machineId));
      var enter = fresh ? (animate && !reduced) : el.classList.contains('lv-enter');
      el.className = 'lv-row lv-' + (p.status || 'normal') + (p.kiwami ? ' kw' : '') + (n(p.machineId) === cfg.machineId ? ' here' : '') +
        (flashUntil[key] > now ? ' lv-flash' : '') + (enter ? ' lv-enter' : '');
      el.title = '台' + n(p.machineId) + ' へ';
      updateRow(el, p, animate && !fresh);
      // 並び順どおりに。動かすとアニメーションが最初からになるので、場所が違うときだけ動かす
      if (live[i] !== el) {
        list.insertBefore(el, live[i] || null);
        var k = live.indexOf(el); if (k >= 0) live.splice(k, 1);
        live.splice(i, 0, el);
      }
    });
    rows.forEach(function (el, key) {
      if (seen[key]) return;
      rows.delete(key); delete flashUntil[key];
      if (animate && !reduced) {
        el.classList.remove('lv-enter', 'lv-flash'); el.classList.add('lv-leave'); el.style.pointerEvents = 'none';
        list.appendChild(el);
        setTimeout(function () { el.remove(); }, 320);
      } else el.remove();
    });
    cfg.empty.hidden = players.length > 0;
    cfg.count.textContent = players.length ? players.length + '人' : '';
    cfg.root.hidden = false;
    animateNext = true;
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
    animateNext = false;                             // 隠れていた間の変化は数えずにそのまま出す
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
    cfg = opts; running = true; prev = null; animateNext = false;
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
    rows.forEach(function (el) { el.remove(); }); rows.clear(); if (cfg && cfg.list) cfg.list.textContent = ''; flashUntil = {}; prev = null;
    if (cfg && cfg.root) cfg.root.hidden = true;
  }

  // 戻る/進むでページがそのまま戻ってきた（bfcache）ときは、離れる前の設定で再開する
  window.addEventListener('pageshow', function (e) { if (e.persisted && cfg && !running) start(cfg); });

  // 他の人が AT・極に入った瞬間の合図（最初の読み込みと新しく出てきた行では出さない）。on(fn) で受ける・off(fn) で外す
  var listeners = [];
  function emit(e) { listeners.slice().forEach(function (fn) { try { fn(e); } catch (err) { /* 受け手の失敗で止めない */ } }); }
  window.SlotLive = { start: start, stop: stop, _render: function (players) { render(players); },
                      on: function (fn) { if (typeof fn === 'function' && listeners.indexOf(fn) < 0) listeners.push(fn); },
                      off: function (fn) { listeners = listeners.filter(function (f) { return f !== fn; }); } };
})();
