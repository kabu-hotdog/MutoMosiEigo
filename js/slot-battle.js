// HP バトルの展開を作る（純粋関数・UMD・依存なし）。サーバー（エンジン）が勝敗を知った上で 1 ゲームずつ呼ぶ。
// ダメージは 7 を集めるゲームと同じく「普通の乱数」で決める（基本の攻撃力 ± ばらつき・会心・連続攻撃・回避/ガード）。
// 逆算はしない: 毎ゲーム、残りのゲームを最後まで本当にシミュレーションし、
//   「勝つ側が勝つ」「決着ゲームの全停止後（after）より前にどちらも 0 にならない」「決着の一撃の乱数が残り HP 以上」
// を満たす並びが出るまで引き直す（棄却サンプリング）。採用した並びのうち このゲームの分だけを使う。
// 次のゲームは実際の小役で同じことをするので、流れ（大きく振れる・逆転する）はすべて乱数から自然に出てくる。
// 決着の一撃は乱数のまま（残り HP を超えてよい = オーバーキル）。HP は 0 で止まる。
//
// start(enemy, rng) → bs（バトルの状態）
//   { me, meMax: 100, en, enMax（敵の強さ 1/2/3 → 60/100/140）, enemy, atk（敵の攻撃の強さ 0.8/1/1.25）,
//     total（バトルの長さ・最初の turn で決まる）, pw（こちらの基本攻撃力）, epw（敵の基本攻撃力） }
// turn(bs, { win, gamesLeftIncludingThis, koyaku, heat }, rng)
//   → { exchanges: { stop1: [ex], stop2: [ex], stop3: [ex] }, after: [ex]（決着ゲームの KO だけ）, next: 新しい bs, ko: 'enemy'|'me'|null }
//   ex = { who: 攻撃した側 'me'|'enemy'|'ally'（仲間。'me' と同じく敵が受ける）,
//          kind: 'hit'|'combo'|'crit'|'dodge'|'guard'|'phantom'|'counter'|'magic'|'ally', hits: [ダメージ, ...]（乱数のまま）,
//          dealt: 実際に減った HP（after のオーバーキル以外は hits の合計）, hp: { me, en }（この攻撃の後・0 で止まる）,
//          element: 'fire'|'ice'|'thunder'（magic だけ）, ally: true（who 'ally' だけ） }
//   受ける側: who 'enemy' → こちら（me）、who 'me'|'ally' → 敵（en）。after の KO の kind は 'crit'|'combo'。
// single(enemy, win, koyaku, heat, rng) → turn と同じ形（1 ゲームで決着する決戦。after に KO）
//
// 停止ごとの攻防: 第1停止 = こちらの攻撃、第2停止 = 敵の攻撃、第3停止 = 小役しだい:
//   ベル = こちらの攻撃（hit/combo/crit/guard）、リプレイ = 敵の攻撃を回避（who 'enemy'・dodge）、ハズレ = 敵の攻撃、
//   チェリー = 反撃（who 'me'・counter: 敵の攻撃を跳ね返す。敵の攻撃力 × 0.8〜1.4・こちらは受けない）、
//   スイカ = 魔法（who 'me'・magic: 大きな 1 発 = 基本攻撃力 × 1.6〜2.6、element 付き）、
//   チャンス目 = 仲間参戦（stop3 に 2 つ: who 'ally'・kind 'ally' の 2〜4 連続 → who 'me'・kind 'hit' の追撃）。
//   ハズレの敵の攻撃はときどき「すり抜ける」（kind 'phantom'・ダメージ 0）。勝つバトルで 30%、負けるバトルで 5%（勝ちの目安）。
// 熱さは「目安」: そのゲームのこちらの与ダメージが少し増え、受けるダメージが少し減る（±6%/段階。確実ではない）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotBattle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var EN_MAX = [0, 60, 100, 140], ATK = [0, 0.8, 1, 1.25], ME_MAX = 100;
  var ELEMENTS = ['fire', 'ice', 'thunder'];
  // 先のゲームの小役（シミュレーション用の目安）
  var FUTURE = [['replay', 25], ['bell', 25], ['cherry', 4], ['watermelon', 3], ['chance', 3], ['miss', 40]];
  var TRIES = 1000;
  var HEAT_STEP = 0.06;
  var PHANTOM = { win: 0.3, lose: 0.05 };   // ハズレの第3停止で敵の攻撃がすり抜ける割合（勝つバトルほど多い）
  var WIN_SHARE = 0.66, LOSE_SHARE = 0.5;
  var READY_LOSER = [0.2, 0.5], READY_WINNER = 0.25;

  function clampEnemy(e) { e = e | 0; return e >= 1 && e <= 3 ? e : 2; }
  function start(enemy, rng) {
    var e = clampEnemy(enemy);
    return { me: ME_MAX, meMax: ME_MAX, en: EN_MAX[e], enMax: EN_MAX[e], enemy: e, atk: ATK[e], total: 0, pw: 0, epw: 0 };
  }
  function copy(bs) { var o = {}; for (var k in bs) o[k] = bs[k]; return o; }
  function pickW(rows, rng) {
    var t = 0, i; for (i = 0; i < rows.length; i++) t += rows[i][1];
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1]) return rows[i][0]; r -= rows[i][1]; }
    return rows[rows.length - 1][0];
  }
  // ばらつき（0.55〜1.45・山なり）
  function vary(rng) { return 0.55 + 0.45 * (rng() + rng()); }
  function hit(v) { return Math.max(1, Math.round(v)); }

  // バトルの長さ L から基本攻撃力を決める（長さが変わっても同じくらいの削れ方になるように）
  // 決着の一撃の前までに、負ける側は平均で最大 HP の 2/3 くらい、勝つ側は半分くらいを受ける目安
  // 勝つ側が少しだけ押し気味（7 の台本と同じく「当たりやすさ」に差があるだけ。1 回 1 回は普通の乱数）
  function setup(b, L, win) {
    b.total = L;
    b.pw = (win ? WIN_SHARE : LOSE_SHARE) * b.enMax / (L * 1.35);
    b.epw = (win ? LOSE_SHARE : WIN_SHARE) * b.meMax / (L * 1.4) * b.atk;
  }

  // 1 回の攻撃の乱数（ダメージの並び）
  function roll(base, mode, rng) {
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
  // 決着の一撃（勝つ側の大技）。負ける側の最大 HP の 2〜6 割くらい
  function finisher(loserMax, mul, rng) {
    var T = loserMax * 0.42 * vary(rng) * mul;
    if (rng() < 0.45) return { kind: 'crit', hits: [hit(T * 1.15)] };
    var n = 3 + Math.floor(rng() * 3), hs = [];
    for (var i = 0; i < n; i++) hs.push(hit(T / n * (0.6 + 0.8 * rng())));
    return { kind: 'combo', hits: hs };
  }
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }

  // 1 ゲームをシミュレーションする。hp は書き換える。safe = 0 になる攻撃をガード/回避に変える（引き直しが尽きたときだけ）
  // 戻り値: { ex, after, ok }（ok = 全停止の後まで両方残り、決着ゲームなら負ける側が KO された）
  function simGame(b, hp, koyaku, heat, final, loser, rng, safe) {
    var f = HEAT_STEP * (heat - 2), myMul = 1 + f, enMul = 1 - f;
    var ex = { stop1: [], stop2: [], stop3: [] }, ok = true, boosted = false;
    function act(slot, who, r) {
      var side = who === 'enemy' ? 'me' : 'en', d = sum(r.hits);   // 'me'・'ally' の攻撃は敵が受ける
      if (d > 0 && hp[side] - d <= 0) {
        if (safe) { r = { kind: who === 'enemy' ? 'dodge' : 'guard', hits: [] }; d = 0; }
        else ok = false;
      }
      hp[side] = Math.max(0, hp[side] - d);
      var e = { who: who, kind: r.kind, hits: r.hits, dealt: d, hp: { me: hp.me, en: hp.en } };
      if (r.element && d > 0) e.element = r.element;
      if (who === 'ally') e.ally = true;
      ex[slot].push(e);
    }
    act('stop1', 'me', roll(b.pw * myMul, 'normal', rng));
    act('stop2', 'enemy', roll(b.epw * enMul, 'normal', rng));
    if (koyaku === 'cherry') act('stop3', 'me', { kind: 'counter', hits: [hit(b.epw * enMul * (0.8 + 0.6 * rng()) * (0.85 + 0.3 * rng()))] });   // 敵の攻撃を跳ね返す
    else if (koyaku === 'watermelon') act('stop3', 'me', { kind: 'magic', hits: [hit(b.pw * myMul * (1.6 + rng()))], element: ELEMENTS[Math.floor(rng() * 3)] });
    else if (koyaku === 'chance') {   // 仲間が参戦（2〜4 連続）→ こちらの追撃
      var an = 2 + Math.floor(rng() * 3), ah = [];
      for (var i = 0; i < an; i++) ah.push(hit(b.pw * myMul * 0.55 * vary(rng)));
      act('stop3', 'ally', { kind: 'ally', hits: ah });
      act('stop3', 'me', { kind: 'hit', hits: [hit(b.pw * myMul * vary(rng))] });
    }
    else if (koyaku === 'replay') act('stop3', 'enemy', { kind: 'dodge', hits: [] });
    else if (koyaku === 'bell') act('stop3', 'me', roll(b.pw * myMul, 'normal', rng));
    else if (rng() < (loser === 'en' ? PHANTOM.win : PHANTOM.lose)) act('stop3', 'enemy', { kind: 'phantom', hits: [] });   // 敵の攻撃がすり抜ける
    else act('stop3', 'enemy', roll(b.epw * enMul, 'normal', rng));
    var after = [];
    if (final && ok) {
      var who = loser === 'en' ? 'me' : 'enemy';
      var r = finisher(loser === 'en' ? b.enMax : b.meMax, loser === 'en' ? myMul : enMul, rng);
      var rest = hp[loser], d = sum(r.hits);
      if (d < rest) {
        if (safe) {   // 引き直しが尽きたときだけ: 一撃を大きくして届かせる（少しオーバーキル）
          var k = rest * (1 + 0.15 * rng()) / d;
          r.hits = r.hits.map(function (h) { return Math.max(1, Math.ceil(h * k)); });
          boosted = true;
        } else ok = false;
      }
      if (ok) {
        hp[loser] = 0;
        after.push({ who: who, kind: r.kind, hits: r.hits, dealt: rest, hp: { me: hp.me, en: hp.en } });
      }
    }
    return { ex: ex, after: after, ok: ok, boosted: boosted };
  }

  // 決着ゲームに入る時点で、どんな小役でも決着できそうな HP か（負ける側が削れていて、勝つ側に少し余裕がある）
  // これを満たさない並びは捨てる → 実際の小役が想定と違っても決着ゲームで引き直しが尽きない
  function ready(b, hp, loser) {
    var win = loser === 'en' ? 'me' : 'en', mx = { me: b.meMax, en: b.enMax };
    return hp[loser] >= READY_LOSER[0] * mx[loser] && hp[loser] <= READY_LOSER[1] * mx[loser] && hp[win] >= READY_WINNER * mx[win];
  }

  function turn(bs, o, rng) {
    rng = rng || Math.random;
    o = o || {};
    var b = copy(bs || start(2, rng));
    var L = Math.max(1, o.gamesLeftIncludingThis | 0 || 1);
    var win = !!o.win, heat = Math.max(0, Math.min(5, o.heat | 0)), k = o.koyaku || 'miss';
    var loser = win ? 'en' : 'me';
    if (!b.total || b.total < L || !b.pw) setup(b, L, win);
    var final = L === 1, res = null;

    // 残りのゲーム（n ゲーム）を先の小役を引きながら最後まで回して、勝つ側が勝って終われるか
    function future(hp0, n, strict) {
      var h = { me: hp0.me, en: hp0.en };
      for (; n >= 1; n--) {
        if (n === 1 && strict) {
          // 決着ゲームの手前: 小役がレア役（こちらの大技が必ず出る）でもリプレイ（削れない）でも決着できる HP か
          if (!ready(b, h, loser)) return false;
          if (!simGame(b, { me: h.me, en: h.en }, 'cherry', 2, true, loser, rng, false).ok) return false;
          if (!simGame(b, { me: h.me, en: h.en }, 'replay', 2, true, loser, rng, false).ok) return false;
        }
        if (!simGame(b, h, pickW(FUTURE, rng), 2, n === 1, loser, rng, false).ok) return false;
      }
      return true;
    }
    // 1 周目: 先の流れを 2 通り回してどちらも決着できる並びだけ（実際の小役が想定と違っても行き詰まりにくい）
    // 2 周目: 1 通りでよい
    for (var pass = 0; pass < 2 && !res; pass++) {
      for (var t = 0; t < TRIES && !res; t++) {
        var hp = { me: b.me, en: b.en };
        var g = simGame(b, hp, k, heat, final, loser, rng, false);
        if (!g.ok) continue;
        var good = true;
        for (var r = 0; r < (pass === 0 ? 2 : 1) && good && !final; r++) good = future(hp, L - 1, pass === 0);
        if (good) res = { g: g, hp: hp };
      }
    }
    if (!res) {
      // 引き直しが尽きたとき（レア役が続いたときなど・まれ）: 0 になる攻撃はガード/回避にして、
      // 決着の一撃が自然に届く並びを探す。それでもだめなら一撃を大きくして届かせる
      for (var u = 0; u < TRIES && (!res || res.g.boosted); u++) {
        var hp2 = { me: b.me, en: b.en };
        var g2 = simGame(b, hp2, k, heat, final, loser, rng, true);
        if (!res || !g2.boosted) res = { g: g2, hp: hp2, fallback: true };
      }
    }

    var next = copy(b);
    next.me = res.hp.me; next.en = res.hp.en;
    var out = { exchanges: res.g.ex, after: res.g.after, next: next, ko: final ? (win ? 'enemy' : 'me') : null };
    if (res.fallback) out.fallback = true;
    return out;
  }

  // 1 ゲーム決戦（昇格バトルなど・画面側で使う）: 新しいバトルを 1 ゲームで決着させる（停止の攻防 + after の KO）
  function single(enemy, win, koyaku, heat, rng) {
    rng = rng || Math.random;
    return turn(start(enemy, rng), { win: !!win, gamesLeftIncludingThis: 1, koyaku: koyaku, heat: heat }, rng);
  }

  return { start: start, turn: turn, single: single, EN_MAX: EN_MAX, ME_MAX: ME_MAX };
});
