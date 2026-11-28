// HP バトルの展開を作る（純粋関数・UMD・依存なし）。サーバー（エンジン）が勝敗を知った上で 1 ゲームずつ呼ぶ。
// ダメージは本物で積み上がり、負ける側の HP は最後のバトルゲームでちょうど 0 になる（KO）。勝つ側は必ず残る。
//
// start(enemy, rng) → bs（バトルの状態）
//   { me, meMax: 100, en, enMax（敵の強さ 1/2/3 → 60/100/140）, enemy, atk（敵の攻撃の強さ 0.8/1/1.25）, arc, total }
// turn(bs, { win, gamesLeftIncludingThis, koyaku, heat }, rng)
//   → { exchanges: { stop1: [ex], stop2: [ex], stop3: [ex] }, after: [ex]（最後のゲームの KO だけ）, next: 新しい bs, ko: 'enemy'|'me'|null }
//   ex = { who: 攻撃した側 'me'|'enemy', kind: 'hit'|'combo'|'crit'|'dodge'|'guard', hits: [ダメージ, ...], hp: { me, en }（この攻撃の後） }
//
// 停止ごとの攻防: 第1停止 = こちらの攻撃、第2停止 = 敵の攻撃、第3停止 = 小役しだい
//   （レア役 = こちらの会心/連続攻撃、リプレイ = 敵の攻撃を回避、ベル = こちらの攻撃、ハズレ = 敵の攻撃）。
// 展開（arc。最初の turn で勝敗に合わせて決める）:
//   steady   … 負ける側がじわじわ削られる（勝ち・負けどちらも）
//   comeback … 勝ち: こちらが瀕死まで追い込まれてから、最後に大逆転
//   choke    … 負け: こちらが押していたのに、最後に逆転される
// 熱さは「目安」: 熱いほどこちらの与えるダメージが多く、受けるダメージが少ない（確実ではない）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotBattle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var EN_MAX = [0, 60, 100, 140], ATK = [0, 0.8, 1, 1.25], ME_MAX = 100;
  var RARE = ['cherry', 'watermelon', 'chance'];

  function clampEnemy(e) { e = e | 0; return e >= 1 && e <= 3 ? e : 2; }
  function start(enemy, rng) {
    var e = clampEnemy(enemy);
    return { me: ME_MAX, meMax: ME_MAX, en: EN_MAX[e], enMax: EN_MAX[e], enemy: e, atk: ATK[e], arc: null, total: 0 };
  }
  function copy(bs) { var o = {}; for (var k in bs) o[k] = bs[k]; return o; }
  function pickW(rows, rng) {
    var t = 0, i; for (i = 0; i < rows.length; i++) t += rows[i][1];
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1]) return rows[i][0]; r -= rows[i][1]; }
    return rows[rows.length - 1][0];
  }
  // n 個に分ける（合計 = total、どれも 1 以上。total < n なら n を減らす）
  function split(total, n, rng) {
    n = Math.max(1, Math.min(n, total));
    var w = [], s = 0, i;
    for (i = 0; i < n; i++) { w.push(0.6 + rng()); s += w[i]; }
    var out = [], used = 0;
    for (i = 0; i < n; i++) {
      var v = i === n - 1 ? total - used : Math.max(1, Math.round(total * w[i] / s));
      if (i < n - 1 && used + v > total - (n - 1 - i)) v = total - (n - 1 - i) - used;
      out.push(v); used += v;
    }
    return out;
  }

  // このゲームの後に、各側の HP をどこまで減らすか（最後のゲームの手前まで）
  // done = このゲームを終えた時点でのバトルの進み（0〜1。最後のゲームの手前で 1）
  function targetFrac(arc, side, loser, done, heat, rng) {
    var drop;
    var isLoser = side === loser;
    if (arc === 'comeback') drop = side === 'me' ? 0.84 : 0.42;          // 勝ち: こちら（勝つ側）が瀕死、敵はまだ元気
    else if (arc === 'choke') drop = side === 'en' ? 0.86 : 0.55;        // 負け: 敵（勝つ側）が瀕死、こちらは半分
    else drop = isLoser ? 0.68 : 0.40;                                   // じわじわ
    var f = 1 - drop * done + (rng() - 0.5) * 0.08;
    // 熱さの目安: 熱いほど敵は減り、こちらは減らない
    var skew = 0.045 * ((heat | 0) - 2);
    f += side === 'en' ? -skew : skew;
    return Math.max(0.04, Math.min(1, f));
  }

  // 1 回の攻撃（damage = 0 ならガード）
  function strike(who, kind, dmg, hp, rng) {
    var hits;
    if (dmg <= 0) return { who: who, kind: kind === 'dodge' ? 'dodge' : 'guard', hits: [], hp: { me: hp.me, en: hp.en } };
    if (kind === 'combo') hits = split(dmg, 2 + Math.floor(rng() * 4), rng);
    else hits = [dmg];
    if (who === 'me') hp.en -= dmg; else hp.me -= dmg;
    return { who: who, kind: hits.length > 1 ? 'combo' : kind, hits: hits, hp: { me: hp.me, en: hp.en } };
  }

  function turn(bs, o, rng) {
    rng = rng || Math.random;
    o = o || {};
    var b = copy(bs || start(2, rng));
    var L = Math.max(1, o.gamesLeftIncludingThis | 0 || 1);
    var win = !!o.win, heat = Math.max(0, Math.min(5, o.heat | 0)), k = o.koyaku || 'miss';
    var loser = win ? 'en' : 'me';
    if (!b.arc) {
      b.arc = pickW(win ? [['steady', 55], ['comeback', 45]] : [['steady', 55], ['choke', 45]], rng);
      b.total = L;
    }
    if (b.total < L) b.total = L;
    var hp = { me: b.me, en: b.en };
    var final = L === 1;

    // このゲームで各側が受けるダメージ（合計）
    var need = { me: 0, en: 0 };
    if (!final) {
      var done = b.total > 1 ? (b.total - L + 1) / (b.total - 1) : 1;   // 最後のゲームの手前で 1
      ['me', 'en'].forEach(function (side) {
        var max = side === 'me' ? b.meMax : b.enMax;
        var t = Math.round(max * targetFrac(b.arc, side, loser, Math.min(1, done), heat, rng));
        t = Math.max(1, Math.min(hp[side], t));                          // 減るだけ・最後のゲームまで 0 にしない
        need[side] = hp[side] - t;
      });
    } else {
      // 最後のゲーム: 停止ごとの攻防で負ける側を少し削り（0 にはしない）、KO は全停止後。勝つ側は残す
      need[loser] = Math.max(0, Math.min(hp[loser] - 1, Math.floor(hp[loser] * (0.15 + 0.25 * rng()))));
      var w = win ? 'me' : 'en';
      need[w] = Math.max(0, Math.min(hp[w] - 1, Math.floor((w === 'me' ? b.meMax : b.enMax) * 0.08 * rng())));
    }

    // 停止ごとの役割（攻撃する側）
    var roles = { stop1: 'me', stop2: 'enemy' };
    var k3;
    if (RARE.indexOf(k) >= 0) { roles.stop3 = 'me'; k3 = rng() < 0.5 || heat >= 4 ? 'combo' : 'crit'; }
    else if (k === 'replay') { roles.stop3 = 'enemy'; k3 = 'dodge'; }
    else if (k === 'bell') { roles.stop3 = 'me'; k3 = 'hit'; }
    else { roles.stop3 = 'enemy'; k3 = 'hit'; }

    // ダメージを攻撃ごとに分ける（こちらの攻撃 = 敵が受ける、敵の攻撃 = こちらが受ける）
    var ours = ['stop1'].concat(roles.stop3 === 'me' ? ['stop3'] : []);
    var theirs = ['stop2'].concat(roles.stop3 === 'enemy' && k3 !== 'dodge' ? ['stop3'] : []);
    function share(total, slots, bigLast) {
      var out = {};
      if (slots.length === 1) { out[slots[0]] = total; return out; }
      var a = Math.round(total * (bigLast ? 0.3 + 0.15 * rng() : 0.4 + 0.2 * rng()));
      out[slots[0]] = a; out[slots[1]] = total - a;
      return out;
    }
    var dEn = share(need.en, ours, RARE.indexOf(k) >= 0), dMe = share(need.me, theirs, false);

    var ex = { stop1: [], stop2: [], stop3: [] };
    ['stop1', 'stop2', 'stop3'].forEach(function (t) {
      if (roles[t] === 'me') {
        var kind = t === 'stop3' ? k3 : (dEn[t] >= 0.3 * b.enMax && rng() < 0.6 ? 'combo' : 'hit');
        ex[t].push(strike('me', kind, dEn[t] || 0, hp, rng));
      } else {
        var dodge = t === 'stop3' && k3 === 'dodge';
        var kd = dodge ? 'dodge' : (dMe[t] >= 0.3 * b.meMax && rng() < 0.6 ? 'combo' : 'hit');
        ex[t].push(strike('enemy', kd, dodge ? 0 : (dMe[t] || 0), hp, rng));
      }
    });

    // KO（最後のゲームの全停止後）: 負ける側の残りを全部
    var after = [], ko = null;
    if (final) {
      var rest = hp[loser];
      var kind = rest >= 0.25 * (loser === 'en' ? b.enMax : b.meMax) || rng() < 0.5 ? 'combo' : 'crit';
      after.push(strike(win ? 'me' : 'enemy', kind, rest, hp, rng));
      ko = win ? 'enemy' : 'me';
    }
    var next = copy(b);
    next.me = hp.me; next.en = hp.en;
    return { exchanges: ex, after: after, next: next, ko: ko };
  }

  return { start: start, turn: turn, EN_MAX: EN_MAX, ME_MAX: ME_MAX };
});
