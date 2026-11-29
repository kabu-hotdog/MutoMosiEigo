// バトル専用の演出の組み立て（仕様 §14 とその違和感の追記）。純粋関数・UMD・DOM なし。
// js/slot-scenario.js の battlePlan（サーバーの cue.battleTurn → 停止ごとの hp ステップ）の後で decorate(plan, ctx, rng, promo) が呼ばれ、
// 新しいステップは作らず、レバーの battle ステップと hp ステップに「見せ方の印」を足すだけ（停止の待ち・lock の規則は変えない）:
//   レバー（battle）: party（このゲームの前からいる仲間）, joinsStart（開始時に居合わせた仲間・静かに登場）, gauge（このゲームの後）,
//                    gN / gSp（ゲージに効く攻撃の数・必殺技の添字）, field（戦場 = cue の phase）, wave（波の強さ 0〜3）, charged（このゲームで溜め攻撃が来る）,
//                    bgmCut（BGM の消失 ms・違和感）
//   hp: join（この攻防の前に駆けつける仲間 [{slot, style, line}]）, ally（{slot, style}）, special, link, charge, combo, gi（ゲージの添字）,
//       chargeWarn（敵が溜める・このゲームの最後の攻防の後）, cheer（仲間の声援 {slot, text}）,
//       違和感: noEffect（効かない攻撃）, surge（ゲージ暴走）, down（ダウンからの復帰）, fear（敵のおびえ）, 確定: rainbowHp, qqq（「???」ダメージ）
// 規則:
//   - HP の数字は常にサーバーの値（違和感は見た目だけ。効かない攻撃は dealt 0 の guard / phantom の攻防だけ）。
//   - 確定（rainbowHp / qqq）は熱さ 5 だけ（前兆バトルの熱さの真実 = このバトルに勝つ。5 は勝つバトルにしか出ない）。昇格バトルは金まで（確定は出さない）。
//   - 激アツの違和感は熱さが高いほど出やすく、外れ（低い熱さ）でもまれに出る。1 ゲームに 1 つまで。
//   - 決着のゲームかどうかで変えない（溜めの警告だけは次のゲームがないので出さない＝見た目に差は出ない）。説明の文字は出さない。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScenarioBattle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var STYLES = ['combo', 'magic', 'counter'];
  // 熱さごとの「激アツの違和感」が出る割合（1 ゲームあたり）
  var ODD_P = [0.006, 0.01, 0.025, 0.12, 0.35, 0.5];
  var CONFIRM_P = 0.4;       // 熱さ 5 の確定（虹の HP バー / ???）
  var CHEER_P = 0.45;        // 仲間がいるゲームの声援
  var JOIN_LINES = ['助太刀する！！', '待たせたな！', '加勢するよ！', '今行く！！', 'まかせて！'];
  var CHEER_LINES = ['いけー！', 'そこだ！', 'ナイス！', 'まだまだ！', '負けるな！', 'ファイト！', 'がんばれ！'];

  function pickW(rows, rng) {
    var t = 0, i;
    for (i = 0; i < rows.length; i++) t += rows[i][1];
    if (t <= 0) return null;
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1] && rows[i][1] > 0) return rows[i][0]; r -= rows[i][1]; }
    return null;
  }
  function one(a, rng) { return a[Math.floor(rng() * a.length) % a.length]; }
  function ours(s) { return s.who === 'me' || s.who === 'ally'; }
  function styleOf(s) { return STYLES.indexOf(s) >= 0 ? s : 'combo'; }

  // plan = slot-scenario.js の battlePlan の戻り値（stops の hp ステップは ex と 1 対 1・順番どおり）
  function decorate(plan, ctx, rng, promo) {
    var bt = (ctx.cue || {}).battleTurn;
    if (!plan || !bt) return {};
    var H = ctx.heat | 0, T = ['stop1', 'stop2', 'stop3'];
    var exs = [], all = [];
    T.forEach(function (t) {
      (bt.exchanges[t] || []).forEach(function (ex, k) {
        var st = plan.stops[t][k];
        if (st) { exs.push(ex); all.push({ t: t, s: st, ex: ex, first: k === 0 }); }
      });
    });
    var allies = (Array.isArray(bt.allies) ? bt.allies : []).map(function (a) { return { slot: a.slot | 0, style: styleOf(a.style) }; });
    var joins = (Array.isArray(bt.joins) ? bt.joins : []).map(function (j) { return { slot: j.slot | 0, style: styleOf(j.style), at: j.at }; });
    var joined = {};
    joins.forEach(function (j) { if (j.at !== 'start') joined[j.slot] = true; });
    var findAlly = function (i) { for (var a = 0; a < allies.length; a++) if (allies[a].slot === i) return allies[a]; return { slot: i | 0, style: 'combo' }; };

    // 攻防ごとの印（サーバーの ex から）
    var gi = 0, gSp = -1;
    all.forEach(function (o) {
      var s = o.s, ex = o.ex;
      if (ex.who === 'ally') s.ally = findAlly(ex.allyIndex | 0);
      if (ex.special) s.special = true;
      if (ex.link) s.link = true;
      if (ex.charge) s.charge = true;
      if (typeof ex.combo === 'number') s.combo = ex.combo | 0;
      if (ours(ex) && (ex.dealt | 0) > 0) { s.gi = gi; if (ex.special) gSp = gi; gi++; }
    });
    // 駆けつけ（at の停止の最初の攻防の前）
    joins.forEach(function (j) {
      if (j.at === 'start') return;
      var o = all.filter(function (a) { return a.t === j.at && a.first; })[0];
      if (!o) return;
      (o.s.join = o.s.join || []).push({ slot: j.slot, style: j.style, line: one(JOIN_LINES, rng) });
    });
    // 敵の溜め（このゲームの最後の攻防の後に警告。決着のゲームは次がないので出さない）
    var final = !!(ctx.cue || {}).battleFinal;
    if (bt.enemyCharge && !final && all.length) all[all.length - 1].s.chargeWarn = true;

    // 波の強さ: 序盤 0・中盤 1・終盤 2、大きく動いたゲーム（どちらかが 2 割以上減る・駆けつけ・必殺技）は +1
    var dMe = 0, dEn = 0;
    exs.forEach(function (ex) { if (ex.who === 'enemy') dMe += ex.dealt | 0; else dEn += ex.dealt | 0; });
    var swing = dMe >= 0.2 * (bt.hp.meMax || 100) || dEn >= 0.2 * (bt.hp.enMax || 100) || joins.length > 0 || gSp >= 0;
    var wave = Math.min(3, ({ early: 0, mid: 1, late: 2 }[bt.phase] || 0) + (swing ? 1 : 0));

    var lever = {
      party: allies.filter(function (a) { return !joined[a.slot]; }),
      joinsStart: joins.filter(function (j) { return j.at === 'start'; }).map(function (j) { return j.slot; }),
      gauge: Math.max(0, Math.min(99, bt.gauge | 0)), gN: gi, gSp: gSp,
      field: ['early', 'mid', 'late'].indexOf(bt.phase) >= 0 ? bt.phase : 'early', wave: wave,
      charged: exs.some(function (ex) { return !!ex.charge; })
    };

    // 仲間の声援（中身のない短い掛け声。熱さとは関係なく出す）
    var party = allies.slice();
    if (party.length && rng() < CHEER_P) {
      var oursSteps = all.filter(function (o) { return ours(o.s) && !o.s.join; });
      if (oursSteps.length) one(oursSteps, rng).s.cheer = { slot: one(party, rng).slot, text: one(CHEER_LINES, rng) };
    }

    // ── 違和感・矛盾（1 ゲームに 1 つまで） ──
    var odd = null;
    if (H >= 5 && !promo && rng() < CONFIRM_P) {
      var hitsMine = all.filter(function (o) { return ours(o.s) && (o.ex.dealt | 0) > 0; });
      odd = hitsMine.length && rng() < 0.5 ? 'qqq' : 'rainbowHp';
      var tgt = hitsMine.length ? one(hitsMine, rng) : all.length ? all[all.length - 1] : null;
      if (tgt) { tgt.s[odd] = true; tgt.s.color = 5; } else odd = null;
    }
    if (!odd && rng() < ODD_P[Math.max(0, Math.min(5, H))]) {
      var noEff = all.filter(function (o) { return o.ex.who === 'enemy' && (o.ex.kind === 'guard' || o.ex.kind === 'phantom') && !(o.ex.dealt | 0); });
      var downs = all.filter(function (o) { return o.t === 'stop2' && o.ex.who === 'enemy' && (o.ex.dealt | 0) > 0 && !o.ex.charge; });
      var fears = all.filter(function (o) { return o.ex.who === 'enemy' && o.ex.kind !== 'dodge'; });
      var kind = pickW([['noEffect', noEff.length ? 3 : 0], ['down', downs.length ? 2 : 0], ['fear', fears.length ? 2 : 0],
                        ['surge', all.length ? 2 : 0], ['bgmCut', 1.5]], rng);
      if (kind === 'noEffect') one(noEff, rng).s.noEffect = true;
      else if (kind === 'down') one(downs, rng).s.down = true;
      else if (kind === 'fear') fears[0].s.fear = true;
      else if (kind === 'surge') one(all, rng).s.surge = true;
      else if (kind === 'bgmCut') lever.bgmCut = 2500 + Math.floor(rng() * 1500);
      odd = kind;
    }
    lever.odd = odd || null;   // 確認用（画面は使わない）
    return lever;
  }

  return { decorate: decorate, ODD_P: ODD_P, CONFIRM_P: CONFIRM_P, JOIN_LINES: JOIN_LINES, CHEER_LINES: CHEER_LINES };
});
