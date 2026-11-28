// スロット台画面の表示（液晶・ナビ・7メーター・ライン・AT 終了画面）。DOM を書くだけで、通信や順番は js/slot.js。
// 前兆はサーバーが mode を 'normal' に見せるので、state.stage === 'zencho' と cue.battle で表現する。
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var REEL_NAMES = ['左', '中', '右'];
  var CIRCLED = ['①', '②', '③'];
  var STAGE_NAMES = { day: '昼ステージ', evening: '夕方ステージ', night: '夜ステージ', zencho: '⚡ 前兆ステージ' };
  var AT_MODES = ['decide', 'at', 'challenge'];
  // AT 終了画面（設定示唆）: [キャラ, 一言]。枠の色は CSS の .end-<種類>
  var SCREENS = {
    default: [null, 'おつかれさまでした！'],
    odd: ['🦊', '奇数設定に期待…？'],
    even: ['🐼', '偶数設定に期待…？'],
    ge2: ['🐯', '設定2以上！'],
    gold: ['👑', '設定4以上 確定！'],
    rainbow: ['🦄', '設定6 確定！！']
  };
  var TROPHIES = { bronze: '銅', silver: '銀', gold: '金', kirin: 'キリン柄', rainbow: '虹' };
  var hint = '';       // 液晶の下段に一時的に出す文（ナビ・正解の押し順）。空なら mode ごとの既定の文
  var lastSub = '';

  // ── 数字のカウント（2 以上変わる数字は 1 ずつ動かす） ──
  // el の表示を to まで 1 ずつ動かす。1 コマ 約50ms（n 倍速で縮む）。合計が 約1.5秒 を超えるときは間隔を詰め、
  // 差が 150 を超えるときだけ 1 コマで複数ずつ進める。動いている途中に新しい値が来たら、今の表示から向きを変えて続ける。
  // opts: { fmt(v) → 文字列, tick(dir) 1 コマごと（音など） }
  function countTo(el, to, opts) {
    if (!el) return;
    opts = opts || {};
    to = Math.round(Number(to) || 0);
    var fmt = opts.fmt || function (v) { return String(v); };
    var c = el._count || (el._count = { cur: null, timer: null });
    if (c.timer && c.to === to) return;                 // 同じ値へ数えている途中なら、そのまま続ける
    if (c.timer) { clearTimeout(c.timer); c.timer = null; }
    c.to = to;
    var from = c.cur;
    if (from == null || !isFinite(from) || Math.abs(to - from) < 2) { c.cur = to; el.textContent = fmt(to); return; }
    var diff = Math.abs(to - from), dir = to > from ? 1 : -1;
    var step = diff > 150 ? Math.ceil(diff / 150) : 1;
    var interval = Math.min(50, 1500 / Math.ceil(diff / step));
    (function tick() {
      // 行き先は c.to（途中で shift されたらそれに合わせる）
      var to = c.to, dir = to > c.cur ? 1 : -1;
      if (c.cur === to) { c.timer = null; return; }
      var next = c.cur + dir * step;
      c.cur = dir > 0 ? Math.min(to, next) : Math.max(to, next);
      el.textContent = fmt(c.cur);
      if (opts.tick) opts.tick(dir);
      if (c.cur !== to) c.timer = setTimeout(tick, interval / (window.slotSpeed || 1));
      else c.timer = null;
    })();
  }
  // 表示と行き先を delta だけその場でずらす（数えている途中でも止めずに、ずらした所から続ける）。レバーの −3 用
  function shift(el, delta, fmt) {
    if (!el || !el._count || el._count.cur == null) return;
    var c = el._count;
    c.cur += delta;
    c.to = (c.to != null ? c.to : c.cur - delta) + delta;
    el.textContent = (fmt || String)(c.cur);
  }
  // 今表示している値（カウント中なら途中の値）
  function shownValue(el) { return el && el._count && el._count.cur != null ? el._count.cur : null; }

  // 押し順 → 「中→左→右」
  function orderText(order) { return order.map(function (r) { return REEL_NAMES[r]; }).join('→'); }
  function inAT(mode) { return AT_MODES.indexOf(mode) >= 0; }

  // 液晶を state（public）に合わせて描く。opts = { cue, avatar, enemy, endingGain }
  function render(st, opts) {
    opts = opts || {};
    var cue = opts.cue || {}, lcd = $('#lcd'), cab = $('#cab');
    var mode = st.mode, stage = st.stage || 'day', at = inAT(mode);
    var battle = mode === 'normal' && cue.battle ? cue.battle : 0; // 1..3 = 途中、4 = 決着ゲーム
    lcd.className = 'lcd ' + (mode === 'normal' ? 'st-' + stage : 'm-' + mode);
    cab.classList.toggle('at-on', at);
    cab.classList.toggle('kiwami', at && !!st.kiwami);
    cab.classList.toggle('th-kiwami', at && !!st.kiwami); // 極のテーマ（styles/slot-stage.css）
    $('#lcd-kiwami').hidden = !(at && st.kiwami);
    var ava = $('#lcd-ava'), label = '', msg = '', sub = '', meter = null;
    // 同じ場面のまま数字が変わったら、前の値から 1 ずつ動かす
    var key = mode + '|' + stage + '|' + (battle ? 1 : 0);
    var oldBig = lastKey === key ? numOf($('#lcd-msg .big')) : null;
    // 継続チャレンジ（ボーナス込み）・引き戻しから決定フェーズへ: 合計G を 0 から数え上げる
    if (mode === 'decide' && lastKey && /^(challenge|hikimodoshi)\|/.test(lastKey)) oldBig = 0;
    var oldGain = lastKey === key ? numOf($('#lcd-sub .gain')) : null;
    lastKey = key;
    ava.className = 'lcd-ava'; ava.textContent = opts.avatar || '🐸';
    // 情報は 1 か所にだけ出す（ラベル = 場面の名前と SET、中央 = その場面の一番大事な数、下段 = 2 番目の数）。
    // ナビの順番はリールの上の ①②③ だけ、AT の獲得枚数は液晶の下段だけ（バーには出さない）
    if (mode === 'normal') {
      label = STAGE_NAMES[stage] || STAGE_NAMES.day;
      msg = '<span class="big">' + (st.sinceHit | 0) + '</span>G';
      if (battle) {
        // バトルの長さは見せない（何ゲーム目かだけ）。決着ゲームは「決着」
        var fin = cue.battleTurn ? !!cue.battleFinal : (cue.battleFinal != null ? !!cue.battleFinal : battle === 4);
        label = fin ? 'BATTLE 決着' : 'BATTLE ROUND ' + battle;
        ava.className = 'lcd-ava vs';
        ava.innerHTML = '<span>' + esc(opts.avatar || '🐸') + '</span><span class="v">VS</span><span>' + esc(opts.enemy || '👹') + '</span>';
        msg = '';
      }
    } else if (mode === 'cz') {
      label = '';                                    // 「CHANCE ZONE」は帯（czBand）が出す
      msg = '残り <span class="big">' + (st.cz ? st.cz.left : 0) + '</span>G';
    } else if (mode === 'decide') {
      label = '決定フェーズ ／ SET ' + st.atSets;
      msg = 'AT <span class="big">' + (st.decide ? st.decide.total : 0) + '</span>G';
      sub = '<span class="left">あと ' + (st.decide ? st.decide.left : 0) + 'G</span>';
    } else if (mode === 'at') {
      label = 'AT ／ SET ' + st.atSets;
      msg = '残り <span class="big">' + (st.atLeft | 0) + '</span>G';
      sub = '獲得 <span class="gain">' + sg(st.atGain) + '</span>枚';
    } else if (mode === 'challenge') {
      var c = st.challenge || { left: 0, got: 0 };
      label = (c.bonus ? 'BONUS TIME' : '継続チャレンジ') + ' ／ SET ' + st.atSets;
      meter = Math.min(7, c.got | 0);                // 7 の数はメーターだけ
      sub = '<span class="left">残り ' + c.left + 'G</span>';
      // ボーナスタイム（継続確定後）: メーターは満タンで光り、超えた 7 × N G をボーナスカウンターに
      if (c.bonus) sub += ' ／ ボーナス <span class="bonus">+' + Math.max(0, (c.got | 0) - 7) * (opts.overflowGames | 0) + '</span>G';
    } else if (mode === 'hikimodoshi') {
      label = '引き戻しゾーン ／ SET ' + st.atSets;
      msg = '残り <span class="big">' + (st.hiki ? st.hiki.left : 0) + '</span>G';
      sub = '獲得 <span class="gain">' + sg(st.atGain) + '</span>枚';
    }
    lcd.classList.toggle('bonus', mode === 'challenge' && !!(st.challenge && st.challenge.bonus));
    ceiling(mode === 'normal' && !battle ? st.sinceHit | 0 : -1, opts.ceiling | 0);
    if (at && mode !== 'challenge' && opts.endingGain && st.atGain >= opts.endingGain - 600) sub += ' ／ ENDING まで ' + Math.max(0, opts.endingGain - st.atGain) + '枚';
    if (mode !== 'challenge') meterColors = [];
    $('#lcd-label').textContent = label;
    $('#lcd-msg').innerHTML = msg;
    var big = $('#lcd-msg .big');
    if (big) { big._count = null; if (oldBig != null) { big._count = { cur: oldBig, timer: null }; big.textContent = String(oldBig); countTo(big, numOf({ textContent: bigTarget(msg) })); } else countTo(big, numOf(big)); }
    var m = $('#lcd-meter');
    m.hidden = meter == null;
    if (meter != null) {
      var h = '';
      for (var i = 0; i < 7; i++) h += '<i class="' + (i < meter ? 'on c' + (meterColors[i] | 0) : '') + '">7</i>';
      m.innerHTML = h;
    }
    lastSub = sub;
    paintSub();
    var gain = $('#lcd-sub .gain');
    if (gain) {
      var gTo = numOf(gain);
      gain._count = null;
      if (oldGain != null) { gain._count = { cur: oldGain, timer: null }; gain.textContent = sg(oldGain); }
      countTo(gain, gTo, { fmt: sg });
    }
  }
  // 天井カウントダウン: 天井の 50G 前から液晶の右下に小さく、最後の 10G は大きく
  function ceiling(since, ceil) {
    var el = $('#lcd-ceil');
    if (!el) return;
    var left = ceil - since;
    if (!(ceil > 0) || since < 0 || left > 50 || left <= 0) { el.hidden = true; return; }
    el.hidden = false;
    el.className = 'lcd-ceil' + (left <= 10 ? ' hot' : '');
    el.innerHTML = '天井まで <b>' + left + '</b>G';
  }
  // 再チャレンジ: メーターを 0 に戻す（色も忘れる）
  function resetMeter() {
    meterColors = [];
    Array.prototype.forEach.call(document.querySelectorAll('#lcd-meter i'), function (i) { i.className = ''; });
  }
  function sg(g) { return (g >= 0 ? '+' : '') + g; }
  var lastKey = null;
  // 継続チャレンジのメーターのマスの色（集めた 7 の色 = そのときの熱さ）。チャレンジの外では忘れる
  var meterColors = [];
  function setMeterColor(i, c) { meterColors[i] = c | 0; }
  function numOf(el) { if (!el) return null; var n = parseInt(String(el.textContent).replace(/[^0-9-]/g, ''), 10); return isNaN(n) ? null : n; }
  function bigTarget(html) { var m = /<span class="big">(-?\d+)<\/span>/.exec(html); return m ? m[1] : ''; }
  function paintSub() { $('#lcd-sub').innerHTML = hint || lastSub; } // lastSub は数字と固定の文だけ
  // html は呼び出し側で組み立てた安全な文字列（数字・固定の文）だけ
  function setHint(html) { hint = html || ''; paintSub(); }

  // ナビ: 各リールの上に ①②③（order[n] が n 番目に止めるリール）。stopped = 止めた順。order が null なら消す
  function navi(order, stopped) {
    var spans = document.querySelectorAll('#navi-marks span');
    stopped = stopped || [];
    // 強調は「次に押すリール」だけ = ナビの順で、まだ止めていない最初のリール（違うリールを押しても、正しい次を指し続ける）
    var next = -1;
    if (order) for (var k = 0; k < order.length; k++) if (stopped.indexOf(order[k]) < 0) { next = order[k]; break; }
    for (var r = 0; r < 3; r++) {
      var n = order ? order.indexOf(r) : -1;
      spans[r].textContent = n >= 0 ? CIRCLED[n] : '';
      spans[r].className = n < 0 ? '' : stopped.indexOf(r) >= 0 ? 'done' : r === next ? 'next' : 'wait';
    }
  }

  // 揃ったラインを光らせる（idx = Reels.judge の line。-1 なら消すだけ）
  function winLine(idx) {
    var lines = document.querySelectorAll('#paylines line');
    for (var i = 0; i < lines.length; i++) lines[i].classList.toggle('win', i === idx);
  }

  // ── AT 終了画面（クリックかキーで閉じる）──
  var closeEnd = null, openedAt = 0;
  function endOverlay(ev, avatar) {
    openedAt = Date.now();
    var sc = SCREENS[ev.endScreen] || SCREENS.default;
    var ov = $('#end-ov');
    ov.innerHTML = '<div class="end-card end-' + (SCREENS[ev.endScreen] ? ev.endScreen : 'default') + '">' +
      '<div class="ttl">AT 終了' + (ev.ending ? '<span class="tag">ENDING</span>' : '') + (ev.kiwami ? '<span class="tag">極</span>' : '') + '</div>' +
      '<div class="chara">' + esc(sc[0] || avatar || '🐸') + '</div><div class="line">' + sc[1] + '</div>' +
      '<div class="nums"><b>' + (ev.sets | 0) + '</b>連 ／ <b>' + sg(ev.gain | 0) + '</b>枚</div>' +
      (ev.trophy && TROPHIES[ev.trophy] ? '<div class="trophy t-' + ev.trophy + '">🏆 ' + TROPHIES[ev.trophy] + 'トロフィー</div>' : '') +
      '<div class="close">クリック・Space・Enter で閉じる</div></div>';
    ov.hidden = false;
    return new Promise(function (resolve) {
      closeEnd = function () { ov.hidden = true; ov.innerHTML = ''; closeEnd = null; resolve(); };
      ov.onclick = function () { if (closeEnd) closeEnd(); };
    });
  }
  function isEndOpen() { return !!closeEnd; }
  // 開いてから何 ms たったか（キーで閉じるのは少し待ってから。押しっぱなしの Space で即閉じしないため）
  function endOpenMs() { return closeEnd ? Date.now() - openedAt : 0; }
  function dismissEnd() { if (closeEnd) closeEnd(); }

  window.SlotView = {
    REEL_NAMES: REEL_NAMES, orderText: orderText, inAT: inAT, countTo: countTo, shift: shift, shownValue: shownValue, setMeterColor: setMeterColor, resetMeter: resetMeter,
    render: render, setHint: setHint, navi: navi, winLine: winLine,
    endOverlay: endOverlay, isEndOpen: isEndOpen, endOpenMs: endOpenMs, dismissEnd: dismissEnd
  };
})();
