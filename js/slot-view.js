// スロット台画面の表示（液晶・ナビ・7メーター・ライン・演出の部品・AT 終了画面）。DOM を書くだけで、通信や順番は js/slot.js。
// 前兆はサーバーが mode を 'normal' に見せるので、state.stage === 'zencho' と cue.battle で表現する。
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms / (window.slotSpeed || 1)); }); }; // 速さ（n 倍速）は slot.js が決める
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

  // 押し順 [i,j,k]（i が最初に止めるリール）→ リールの並び（左・中・右）で何番目に押すか。例: [1,0,2] → '②①③'
  function circled(order) {
    var out = ['', '', ''];
    order.forEach(function (reel, n) { out[reel] = CIRCLED[n]; });
    return out.join('');
  }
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
    $('#lcd-kiwami').hidden = !(at && st.kiwami);
    var ava = $('#lcd-ava'), label = '', msg = '', sub = '', meter = null;
    ava.className = 'lcd-ava'; ava.textContent = opts.avatar || '🐸';
    if (mode === 'normal') {
      label = STAGE_NAMES[stage] || STAGE_NAMES.day;
      msg = '<span class="big">' + (st.sinceHit | 0) + '</span>G';
      if (battle) {
        label = battle < 4 ? 'BATTLE ' + battle + '/4' : 'BATTLE 決着';
        ava.className = 'lcd-ava vs';
        ava.innerHTML = '<span>' + esc(opts.avatar || '🐸') + '</span><span class="v">VS</span><span>' + esc(opts.enemy || '👹') + '</span>';
        msg = 'バトル中！';
      } else if (stage === 'zencho') sub = 'なにかが起こりそう…';
    } else if (mode === 'cz') {
      label = 'CHANCE ZONE';
      msg = '残り <span class="big">' + (st.cz ? st.cz.left : 0) + '</span>G';
      sub = 'レア小役で AT のチャンス！';
    } else if (mode === 'decide') {
      label = '決定フェーズ ／ SET ' + st.atSets;
      msg = 'AT <span class="big">' + (st.decide ? st.decide.total : 0) + '</span>G';
      sub = '残り ' + (st.decide ? st.decide.left : 0) + 'G 上乗せのチャンス';
    } else if (mode === 'at') {
      label = 'AT ／ SET ' + st.atSets;
      msg = '残り <span class="big">' + (st.atLeft | 0) + '</span>G';
      sub = '獲得 ' + sg(st.atGain) + '枚';
    } else if (mode === 'challenge') {
      var c = st.challenge || { left: 0, got: 0 };
      label = '継続チャレンジ ／ SET ' + st.atSets;
      meter = Math.min(7, c.got | 0);
      msg = '7 を 7 個そろえろ！ <b>' + (c.got | 0) + '/7</b>';
      sub = '残り ' + c.left + 'G';
    }
    if (at && opts.endingGain && st.atGain >= opts.endingGain - 600) sub += ' ／ ENDING まで ' + Math.max(0, opts.endingGain - st.atGain) + '枚';
    $('#lcd-label').textContent = label;
    $('#lcd-msg').innerHTML = msg;
    var m = $('#lcd-meter');
    m.hidden = meter == null;
    if (meter != null) {
      var h = '';
      for (var i = 0; i < 7; i++) h += '<i class="' + (i < meter ? 'on' : '') + '">7</i>';
      m.innerHTML = h;
    }
    lastSub = sub;
    paintSub();
  }
  function sg(g) { return (g >= 0 ? '+' : '') + g; }
  function paintSub() { $('#lcd-sub').innerHTML = hint || esc(lastSub); }
  // html は呼び出し側で組み立てた安全な文字列（数字・固定の文）だけ
  function setHint(html) { hint = html || ''; paintSub(); }

  // ナビ: 各リールの上に ①②③（order[n] が n 番目に止めるリール）。stopped = 止めた順。order が null なら消す
  function navi(order, stopped) {
    var spans = document.querySelectorAll('#navi-marks span');
    stopped = stopped || [];
    for (var r = 0; r < 3; r++) {
      var n = order ? order.indexOf(r) : -1;
      spans[r].textContent = n >= 0 ? CIRCLED[n] : '';
      spans[r].className = n < 0 ? '' : stopped.indexOf(r) >= 0 ? 'done' : n === stopped.length ? 'next' : '';
    }
  }

  // 揃ったラインを光らせる（idx = Reels.judge の line。-1 なら消すだけ）
  function winLine(idx) {
    var lines = document.querySelectorAll('#paylines line');
    for (var i = 0; i < lines.length; i++) lines[i].classList.toggle('win', i === idx);
  }

  // ── 演出の部品 ──
  async function showFx(cls, html, ms) {
    var el = $('#lcd-fx'); el.className = 'lcd-fx on ' + cls; el.innerHTML = html;
    await sleep(ms);
  }
  function clearFx() { var el = $('#lcd-fx'); el.className = 'lcd-fx'; el.innerHTML = ''; }
  async function flash() {
    var l = $('#lcd'); l.classList.remove('fx-flash'); void l.offsetWidth; l.classList.add('fx-flash');
    await sleep(300);
  }
  async function tint(ms) { var t = $('#lcd'); t.classList.add('fx-tint'); await sleep(ms); t.classList.remove('fx-tint'); }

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
    REEL_NAMES: REEL_NAMES, circled: circled, orderText: orderText, inAT: inAT,
    render: render, setHint: setHint, navi: navi, winLine: winLine,
    showFx: showFx, clearFx: clearFx, flash: flash, tint: tint,
    endOverlay: endOverlay, isEndOpen: isEndOpen, endOpenMs: endOpenMs, dismissEnd: dismissEnd
  };
})();
