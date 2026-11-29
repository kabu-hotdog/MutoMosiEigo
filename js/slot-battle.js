// HP バトルの展開を作る（純粋関数・UMD・依存なし）。サーバー（エンジン）が勝敗を知った上で 1 ゲームずつ呼ぶ。
// ダメージは 7 を集めるゲームと同じく「普通の乱数」で決める（基本の攻撃力 ± ばらつき・会心・連続攻撃・回避/ガード）。
//
// 長いバトル（最大 20G 前後）でも速いように、最初のゲームで「波」の計画を作る:
//   決着ゲームの直前（L-1 ゲーム目の後）に双方の HP をどこまで減らすかの目安 fMe/fEn（勝つ側も負ける側も 12〜67% の幅で
//   重なるので、HP だけでは決着ゲームが分からない）と、ゲームごとの減り方の重み wMe/wEn
//   （序盤 = 様子見で小さい・中盤 = 押し引き（片方だけが大きく減る「振れ」がいくつか入ってリードが入れ替わる）・終盤 = 激化）。
// 毎ゲーム「今の HP から目安までの残り × このゲームの重み / 残りの重み」を狙う基本攻撃力にして、このゲームだけを乱数で回し、
//   どちらも床（12%）より上に残る（決着ゲームの手前は負ける側が 12〜55%・勝つ側が 12% 以上）並びが出るまで引き直す（棄却サンプリング）。
//   レア役（反撃・魔法・連携攻撃）や必殺技・溜め攻撃は狙いの上乗せ（大きく振れる）で、その分は次のゲームから自然に戻る。
// 決着ゲームは終盤のゲームと同じくらいの攻防の後、after で勝つ側の一撃（乱数のまま。残り HP 以上が出るまで引き直す = オーバーキル）。
// 先のゲームを最後までシミュレーションしないので、20G のバトルでも 1 ゲーム数百回の小さな試行で済む。
//
// start(enemy, rng) → bs（バトルの状態）
//   { me, meMax: 100, en, enMax（敵の強さ 1/2/3 → 60/100/140）, enemy, atk（敵の攻撃の強さ 0.8/1/1.25）,
//     total（バトルの長さ・最初の turn で決まる）, wMe/wEn（重み）, fMe/fEn（目安）, allies: [{slot, style}],
//     gauge（必殺技ゲージ 0〜99）, combo（連続ヒット数）, charge（前のゲームで敵が溜めた）, played（消化ゲーム数） }
// turn(bs, { win, gamesLeftIncludingThis, koyaku, heat }, rng)
//   → { exchanges: { stop1: [ex], stop2: [ex], stop3: [ex] }, after: [ex]（決着ゲームの KO だけ）, next: 新しい bs,
//       ko: 'enemy'|'me'|null, allies: [{slot, style}]（このゲームの後にいる仲間）, joins: [{slot, style, at}],
//       gauge: 0〜99, enemyCharge: bool, combo: 数, phase: 'early'|'mid'|'late', fallback?: true }
//   ex = { who: 攻撃した側 'me'|'enemy'|'ally'（仲間。'me' と同じく敵が受ける）,
//          kind: 'hit'|'combo'|'crit'|'dodge'|'guard'|'phantom'|'counter'|'magic'|'ally'|'charge', hits: [ダメージ, ...]（乱数のまま）,
//          dealt: 実際に減った HP（after のオーバーキル以外は hits の合計）, hp: { me, en }（この攻撃の後・0 で止まる）,
//          element: 'fire'|'ice'|'thunder'（magic だけ）, ally: true と allyIndex（who 'ally' だけ。allies の添字）,
//          special: true（必殺技。ゲージが 100 に届いた攻撃）, link: true（チャンス目の連携攻撃）, charge: true（溜め攻撃とその回避/反撃）,
//          combo: こちらの連続ヒット数（この攻撃の後・こちら側の攻撃だけ） }
//   受ける側: who 'enemy' → こちら（me）、who 'me'|'ally' → 敵（en）。after の KO の kind は 'crit'|'combo'。
// single(enemy, win, koyaku, heat, rng) → turn と同じ形（1 ゲームで決着する決戦。after に KO）
//
// 停止ごとの攻防: 第1停止 = こちらの攻撃（仲間がいればときどき仲間が代わりに）、第2停止 = 敵の攻撃
//   （反撃タイプの仲間がいればときどき仲間が跳ね返す）、第3停止 = 小役しだい:
//   ベル = こちらの攻撃（hit/combo/crit/guard・ときどき仲間）、リプレイ = 敵の攻撃を回避（who 'enemy'・dodge）、ハズレ = 敵の攻撃、
//   チェリー = 反撃（who 'me'・counter: 敵の攻撃を跳ね返す。こちらは受けない）、
//   スイカ = 魔法（who 'me'・magic: 大きな 1 発 = 基本攻撃力 × 1.6〜2.6、element 付き）、
//   チャンス目 = 仲間が駆けつけ（3 人未満なら 1 人増える）→ 連携攻撃（仲間全員が who 'ally'・kind 'ally'・link → こちらの who 'me'・kind 'hit'・link）。
//   ハズレの敵の攻撃はときどき「すり抜ける」（kind 'phantom'・ダメージ 0）。勝つバトルで 30%、負けるバトルで 5%（勝ちの目安）。
// 敵の溜め: enemyCharge のゲームの次のゲームは第3停止で敵の大技（kind 'charge'・charge）。リプレイなら回避（dodge・charge）、
//   チェリーなら大技を跳ね返す（counter・charge）、ハズレなら大技を受ける、ベル・スイカ・チャンス目は大技を受けてから小役の攻撃。
//   負けるバトルほど溜めやすい（目安）。
// 仲間: 開始時に 1 人いるのはまれ（勝つ 14%・負ける 8%）。チャンス目で必ず 1 人、ほかにもまれに途中参戦（勝つ 3%・負ける 1% / ゲーム）。
//   最大 3 人・最後まで残る。タイプ style = 'combo'（連続攻撃）|'magic'（魔法）|'counter'（敵の攻撃を跳ね返す）。
// 必殺技ゲージ: こちら側の攻撃が当たるたびにたまる（勝つバトルほど少し速い）。100 に届く攻撃が必殺技（special・大きい）で 0 に戻る。
// phase は消化ゲーム数だけで決める（1〜3 early・4〜9 mid・10〜 late）。残りのゲーム数は出さない。
// 熱さは「目安」: そのゲームのこちらの与ダメージが少し増え、受けるダメージが少し減る（±6%/段階。確実ではない）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotBattle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var EN_MAX = [0, 60, 100, 140], ATK = [0, 0.8, 1, 1.25], ME_MAX = 100;
  var ELEMENTS = ['fire', 'ice', 'thunder'];
  var STYLES = ['combo', 'magic', 'counter'];
  var TRIES = 300;
  var HEAT_STEP = 0.06;
  var PHANTOM = { win: 0.3, lose: 0.05 };   // ハズレの第3停止で敵の攻撃がすり抜ける割合（勝つバトルほど多い）
  var FLOOR = 0.12;                          // 決着前はどちらもこの割合より上に残す（勝つ側・負ける側とも同じ）
  var READY_LOSER = 0.55;                    // 決着ゲームの手前で負ける側はこれ以下（一撃で届く範囲）
  var TARGET_LOSER = [0.18, 0.5], TARGET_WINNER = [0.22, 0.67];
  var ALLY_START = { win: 0.14, lose: 0.08 }, ALLY_JOIN = { win: 0.03, lose: 0.01 }, ALLY_MAX = 3, ALLY_ACT = 0.3, ALLY_COUNTER = 0.25;
  var CHARGE = { win: 0.07, lose: 0.13 };
  var GAUGE = { win: 1.15, lose: 0.9 };
  var ROLL_MEAN = 1.08;                      // roll の平均（基本攻撃力の何倍か）

  function clampEnemy(e) { e = e | 0; return e >= 1 && e <= 3 ? e : 2; }
  function start(enemy, rng) {
    var e = clampEnemy(enemy);
    return { me: ME_MAX, meMax: ME_MAX, en: EN_MAX[e], enMax: EN_MAX[e], enemy: e, atk: ATK[e], total: 0,
             allies: [], gauge: 0, combo: 0, charge: false, played: 0 };
  }
  function copy(bs) {
    var o = {}; for (var k in bs) o[k] = bs[k];
    if (Array.isArray(o.wMe)) o.wMe = o.wMe.slice();
    if (Array.isArray(o.wEn)) o.wEn = o.wEn.slice();
    o.allies = Array.isArray(bs.allies) ? bs.allies.map(function (a) { return { slot: a.slot, style: a.style }; }) : [];
    return o;
  }
  // ばらつき（0.55〜1.45・山なり）
  function vary(rng) { return 0.55 + 0.45 * (rng() + rng()); }
  function hit(v) { return Math.max(1, Math.round(v)); }
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function between(rng, r) { return r[0] + (r[1] - r[0]) * rng(); }

  // 波の計画（バトルの長さ L・勝敗が分かった最初のゲームで 1 回だけ）
  function setup(b, L, win, rng) {
    b.total = L;
    var n = L - 1, wMe = [], wEn = [], j;
    for (j = 0; j < n; j++) {
      var e = (j + 0.5) / n, base = e < 0.25 ? 0.4 : e < 0.7 ? 1 : 1.5;   // 序盤は様子見・終盤は激化
      wMe.push(base * (0.6 + 0.8 * rng()));
      wEn.push(base * (0.6 + 0.8 * rng()));
    }
    // 中盤の振れ（片方だけが大きく減る区間）。リードが入れ替わる
    var swings = n >= 4 ? 1 + Math.floor(n / 6) : n >= 2 && rng() < 0.5 ? 1 : 0, side = rng() < 0.5;
    for (var s = 0; s < swings; s++) {
      var at = Math.floor(n * (0.2 + 0.6 * rng())), len = 1 + Math.floor(rng() * 3);
      for (j = at; j < Math.min(n, at + len); j++) {
        (side ? wMe : wEn)[j] *= 2.3;
        (side ? wEn : wMe)[j] *= 0.45;
      }
      side = !side;
    }
    b.wMe = wMe; b.wEn = wEn;
    var lf = between(rng, TARGET_LOSER), wf = between(rng, TARGET_WINNER);
    b.fMe = win ? wf : lf; b.fEn = win ? lf : wf;
  }

  // 1 回の攻撃の乱数（ダメージの並び）
  function roll(base, rng) {
    var r = rng();
    if (r < 0.07) return { kind: 'guard', hits: [] };
    if (r < 0.17) return { kind: 'crit', hits: [hit(base * (1.7 + 0.6 * rng()) * vary(rng))] };
    if (r < 0.30) {
      var m = 2 + Math.floor(rng() * 4), h2 = [];
      for (var j = 0; j < m; j++) h2.push(hit(base * 0.4 * vary(rng)));
      return { kind: 'combo', hits: h2 };
    }
    return { kind: 'hit', hits: [hit(base * vary(rng))] };
  }
  // 仲間の攻撃（タイプで形が変わる）
  function allyRoll(style, base, rng) {
    if (style === 'combo') {
      var m = 2 + Math.floor(rng() * 4), hs = [];
      for (var j = 0; j < m; j++) hs.push(hit(base * 0.35 * vary(rng)));
      return { kind: 'combo', hits: hs };
    }
    if (style === 'magic') return { kind: 'magic', hits: [hit(base * (1 + 0.4 * rng()) * vary(rng))], element: ELEMENTS[Math.floor(rng() * 3)] };
    return { kind: 'hit', hits: [hit(base * vary(rng))] };
  }
  // 必殺技（ゲージが満タンになった攻撃）
  function specialRoll(base, rng) {
    if (rng() < 0.5) return { kind: 'crit', hits: [hit(base * (2.2 + 0.8 * rng()) * vary(rng))] };
    var n = 3 + Math.floor(rng() * 3), hs = [];
    for (var i = 0; i < n; i++) hs.push(hit(base * 0.75 * vary(rng)));
    return { kind: 'combo', hits: hs };
  }
  // 決着の一撃（勝つ側の大技）。負ける側の最大 HP の 2〜6 割くらい
  function finisher(loserMax, mul, rng) {
    var T = loserMax * 0.42 * vary(rng) * mul;
    if (rng() < 0.45) return { kind: 'crit', hits: [hit(T * 1.15)] };
    var n = 3 + Math.floor(rng() * 3), hs = [];
    for (var i = 0; i < n; i++) hs.push(hit(T / n * (0.6 + 0.8 * rng())));
    return { kind: 'combo', hits: hs };
  }

  // 1 ゲームをシミュレーションする。c = { k, heat, final, loser, win, pw, epw, charged, joins, allies }
  // safe = 0 になる攻撃をガード/回避に変える（引き直しが尽きたときだけ）
  // 戻り値: { ex, after, ok, boosted, hp, gauge, combo }
  function simGame(b, c, rng, safe) {
    var f = HEAT_STEP * (c.heat - 2), myMul = 1 + f, enMul = 1 - f;
    var hp = { me: b.me, en: b.en }, gauge = b.gauge | 0, combo = b.combo | 0, allies = c.allies.slice();
    var ex = { stop1: [], stop2: [], stop3: [] }, ok = true, boosted = false, pw = c.pw * myMul, epw = c.epw * enMul;
    var gmul = GAUGE[c.win ? 'win' : 'lose'];
    function joinAt(stop) {
      for (var i = 0; i < c.joins.length; i++) if (c.joins[i].at === stop) allies.push({ slot: c.joins[i].slot, style: c.joins[i].style });
    }
    // who 'me'|'ally' は敵が受ける。extra = 付ける印（allyIndex・link・charge）
    function act(slot, who, r, extra) {
      var ours = who !== 'enemy', side = ours ? 'en' : 'me', special = false, inc = 0;
      if (ours && r.hits.length) {
        inc = Math.round((8 + 8 * rng()) * gmul);
        if (gauge + inc >= 100) {   // 必殺技: 普通の攻撃は大技に、魔法・反撃・連携は 1.6 倍
          special = true;
          if (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'combo') r = specialRoll(pw, rng);
          else r = { kind: r.kind, hits: r.hits.map(function (h) { return hit(h * 1.6); }), element: r.element };
        }
      }
      var d = sum(r.hits);
      if (d > 0 && hp[side] - d <= 0) {
        if (safe) { r = { kind: ours ? 'guard' : 'dodge', hits: [] }; d = 0; special = false; }
        else ok = false;
      }
      hp[side] = Math.max(0, hp[side] - d);
      if (ours && d > 0) {
        combo += r.hits.length;
        gauge = special ? 0 : Math.min(99, gauge + inc);
      } else if (!ours && d > 0) combo = 0;
      var e = { who: who, kind: r.kind, hits: r.hits, dealt: d, hp: { me: hp.me, en: hp.en } };
      if (r.element && d > 0) e.element = r.element;
      if (who === 'ally') { e.ally = true; e.allyIndex = extra.allyIndex; }
      if (special) e.special = true;
      if (extra && extra.link) e.link = true;
      if (extra && extra.charge) e.charge = true;
      if (ours) e.combo = combo;
      ex[slot].push(e);
    }
    // こちらの攻撃（第1停止・ベル）。仲間がいればときどき仲間が代わりに
    function ourAttack(slot) {
      if (allies.length && rng() < ALLY_ACT) {
        var ai = Math.floor(rng() * allies.length);
        act(slot, 'ally', allyRoll(allies[ai].style, pw, rng), { allyIndex: ai });
      } else act(slot, 'me', roll(pw, rng));
    }
    function counterOf(base) { return hit(base * (0.8 + 0.6 * rng()) * (0.85 + 0.3 * rng())); }

    joinAt('start');
    joinAt('stop1');
    ourAttack('stop1');
    joinAt('stop2');
    var counters = [];
    for (var ci = 0; ci < allies.length; ci++) if (allies[ci].style === 'counter') counters.push(ci);
    if (counters.length && rng() < ALLY_COUNTER) {   // 反撃タイプの仲間が敵の攻撃を跳ね返す
      act('stop2', 'ally', { kind: 'counter', hits: [counterOf(epw)] }, { allyIndex: counters[Math.floor(rng() * counters.length)] });
    } else act('stop2', 'enemy', roll(epw, rng));
    joinAt('stop3');
    var k = c.k;
    if (c.charged) {   // 前のゲームで溜めた大技
      var big = hit(Math.max(epw * (2 + 0.8 * rng()), b.meMax * (0.07 + 0.05 * rng())) * vary(rng));
      if (k === 'replay') act('stop3', 'enemy', { kind: 'dodge', hits: [] }, { charge: true });
      else if (k === 'cherry') act('stop3', 'me', { kind: 'counter', hits: [hit(big * (0.8 + 0.4 * rng()))] }, { charge: true });
      else act('stop3', 'enemy', { kind: 'charge', hits: [big] }, { charge: true });
    }
    if (k === 'cherry' && !c.charged) act('stop3', 'me', { kind: 'counter', hits: [counterOf(epw)] });   // 敵の攻撃を跳ね返す
    else if (k === 'watermelon') act('stop3', 'me', { kind: 'magic', hits: [hit(pw * (1.6 + rng()))], element: ELEMENTS[Math.floor(rng() * 3)] });
    else if (k === 'chance') {   // 連携攻撃: 仲間全員 → こちら
      for (var ai = 0; ai < allies.length; ai++) {
        var an = 2 + Math.floor(rng() * 2), ah = [];
        for (var i = 0; i < an; i++) ah.push(hit(pw * 0.45 * vary(rng)));
        act('stop3', 'ally', { kind: 'ally', hits: ah }, { allyIndex: ai, link: true });
      }
      act('stop3', 'me', { kind: 'hit', hits: [hit(pw * vary(rng))] }, { link: true });
    }
    else if (c.charged) { /* リプレイ・ハズレは溜め攻撃で終わり */ }
    else if (k === 'replay') act('stop3', 'enemy', { kind: 'dodge', hits: [] });
    if (k === 'bell') ourAttack('stop3');
    else if (k === 'miss' && !c.charged) {
      if (rng() < (c.loser === 'en' ? PHANTOM.win : PHANTOM.lose)) act('stop3', 'enemy', { kind: 'phantom', hits: [] });   // すり抜ける
      else act('stop3', 'enemy', roll(epw, rng));
    }
    var after = [];
    if (c.final && ok) {
      var loser = c.loser, who = loser === 'en' ? 'me' : 'enemy';
      var r = finisher(loser === 'en' ? b.enMax : b.meMax, loser === 'en' ? myMul : enMul, rng);
      var rest = hp[loser], d = sum(r.hits);
      if (d < rest) {
        if (safe) {   // 引き直しが尽きたときだけ: 一撃を大きくして届かせる（少しオーバーキル）
          var kk = rest * (1 + 0.15 * rng()) / d;
          r.hits = r.hits.map(function (h) { return Math.max(1, Math.ceil(h * kk)); });
          boosted = true;
        } else ok = false;
      }
      if (ok) {
        hp[loser] = 0;
        after.push({ who: who, kind: r.kind, hits: r.hits, dealt: rest, hp: { me: hp.me, en: hp.en } });
      }
    }
    return { ex: ex, after: after, ok: ok, boosted: boosted, hp: hp, gauge: gauge, combo: combo, allies: allies };
  }

  function phaseOf(g) { return g <= 3 ? 'early' : g <= 9 ? 'mid' : 'late'; }

  function turn(bs, o, rng) {
    rng = rng || Math.random;
    o = o || {};
    var b = copy(bs || start(2, rng));
    var L = Math.max(1, o.gamesLeftIncludingThis | 0 || 1);
    var win = !!o.win, heat = Math.max(0, Math.min(5, o.heat | 0)), k = o.koyaku || 'miss';
    var loser = win ? 'en' : 'me', wkey = win ? 'win' : 'lose';
    var fresh = !(b.played > 0) && b.me === b.meMax && b.en === b.enMax;
    if (!b.total || b.total < L || !Array.isArray(b.wMe) || b.wMe.length !== b.total - 1) setup(b, L, win, rng);
    var final = L === 1;
    var g = (b.played | 0) + 1;                          // このゲームは何ゲーム目か（消化数だけ・残りは出さない）
    var idx = b.total - L;                               // 計画の添字（0..total-1）

    // 仲間の参戦（このゲームの攻防の前に決める）
    var joins = [], nAll = b.allies.length;
    function join(at) {
      if (nAll >= ALLY_MAX) return;
      joins.push({ slot: nAll, style: STYLES[Math.floor(rng() * STYLES.length)], at: at });
      nAll++;
    }
    if (fresh && rng() < ALLY_START[wkey]) join('start');
    if (k === 'chance') join('stop3');   // チャンス目は必ず 1 人（3 人未満なら）
    else if (rng() < ALLY_JOIN[wkey]) join(['stop1', 'stop2', 'stop3'][Math.floor(rng() * 3)]);
    // 敵の溜め（次のゲームで大技）。連続では溜めない
    var charged = !!b.charge, enemyCharge = g >= 2 && !charged && rng() < CHARGE[wkey];

    // このゲームの狙い（基本攻撃力）
    var tMe, tEn;
    if (!final) {
      var sMe = 0, sEn = 0;
      for (var j = idx; j < b.total - 1; j++) { sMe += b.wMe[j]; sEn += b.wEn[j]; }
      tMe = Math.max(0.012, b.me / b.meMax - b.fMe) * b.wMe[idx] / sMe;
      tEn = Math.max(0.012, b.en / b.enMax - b.fEn) * b.wEn[idx] / sEn;
    } else {   // 決着ゲームの攻防は終盤のゲームくらい
      tMe = Math.min(b.me / b.meMax - 0.1, b.me / b.meMax * 0.22);
      tEn = Math.min(b.en / b.enMax - 0.1, b.en / b.enMax * 0.22);
      tMe = Math.max(0.012, tMe); tEn = Math.max(0.012, tEn);
    }
    var nO = k === 'bell' ? 2 : 1, nE = k === 'miss' ? 2 - (win ? PHANTOM.win : PHANTOM.lose) : 1;
    var c = { k: k, heat: heat, final: final, loser: loser, win: win, charged: charged, joins: joins, allies: b.allies,
              pw: tEn * b.enMax / (nO * ROLL_MEAN), epw: tMe * b.meMax / (nE * ROLL_MEAN) };
    var nextFinal = L === 2;
    function good(s) {
      if (!s.ok) return false;
      if (final) return true;
      if (s.hp.me === b.me && s.hp.en === b.en) return false;   // 何も減らないゲームは作らない
      var me = s.hp.me / b.meMax, en = s.hp.en / b.enMax;
      if (me < FLOOR || en < FLOOR) return false;
      if (nextFinal && (loser === 'en' ? en : me) > READY_LOSER) return false;
      return true;
    }
    var res = null;
    for (var t = 0; t < TRIES && !res; t++) {
      var s1 = simGame(b, c, rng, false);
      if (good(s1)) res = s1;
    }
    var fallback = false;
    if (!res) {
      // 引き直しが尽きたとき（まれ）: 床の条件をゆるめ（0 にならなければよい）、それでもだめなら 0 になる攻撃をガード/回避にする
      for (var u = 0; u < TRIES && !res; u++) { var s2 = simGame(b, c, rng, false); if (s2.ok) res = s2; }
      for (var v = 0; v < TRIES && (!res || res.boosted); v++) {
        var s3 = simGame(b, c, rng, true);
        if (!res || !s3.boosted) res = s3;
      }
      fallback = true;
    }

    var next = copy(b);
    next.me = res.hp.me; next.en = res.hp.en;
    next.allies = res.allies; next.gauge = res.gauge; next.combo = res.combo;
    next.charge = enemyCharge; next.played = g;
    var out = { exchanges: res.ex, after: res.after, next: next, ko: final ? (win ? 'enemy' : 'me') : null,
                allies: res.allies.map(function (a) { return { slot: a.slot, style: a.style }; }), joins: joins,
                gauge: res.gauge, enemyCharge: enemyCharge, combo: res.combo, phase: phaseOf(g) };
    if (fallback) out.fallback = true;
    return out;
  }

  // 1 ゲーム決戦（昇格バトルなど・画面側で使う）: 新しいバトルを 1 ゲームで決着させる（停止の攻防 + after の KO）
  function single(enemy, win, koyaku, heat, rng) {
    rng = rng || Math.random;
    return turn(start(enemy, rng), { win: !!win, gamesLeftIncludingThis: 1, koyaku: koyaku, heat: heat }, rng);
  }

  return { start: start, turn: turn, single: single, EN_MAX: EN_MAX, ME_MAX: ME_MAX, STYLES: STYLES, ALLY_MAX: ALLY_MAX };
});
