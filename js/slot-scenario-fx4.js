// 演出シナリオの追加（仕様 8・9 の演出 19 種。先読みカウントダウンは cue.countdown）。純粋関数・UMD・DOM なし。
// js/slot-scenario.js の build の最後で decorate(out, c, rng, h) が呼ばれ、抽選ゾーン（通常時・前兆・CZ・引き戻し）のゲームに足す。
// 規則（slot-scenario.js と同じ）:
//   - 色は熱さ以下（announce: true の確定演出だけが例外）。虹（確定）は当たりのときだけ（CONFIRM に timeStop・leverFly）。
//   - 説明の文字は出さない。AT のふつうのゲーム・継続チャレンジには出さない（ここは抽選ゾーンだけ）。
//   - 停止のタイミング（stop1〜3）に足すのは赤以上だけ。lever / stop は止めない（block は slot-scenario.js の setBlock が決める）。
//   - 1 ゲームに「空気の演出」（白〜緑）1 つ・「熱い演出」（赤〜金）1 つまで。確定演出は 1 つまで。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScenarioFx4 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var TYPES = ['avatarAct', 'bgProp', 'coinSound', 'avatarJump', 'herd', 'lcdCrack', 'gimmickDrop', 'reelRespin', 'timeStop',
               'reelShadow', 'weather', 'pencil', 'chalk', 'treasure', 'spectators', 'phoneNotif', 'testReturn', 'specialBgm', 'leverFly',
               'countdown'];
  var CONFIRM = ['timeStop', 'leverFly'];
  var REVEAL = ['freeze', 'blackout', 'kyuin', 'revive', 'rainbow'];

  function pickW(rows, rng) {
    var t = 0, i;
    for (i = 0; i < rows.length; i++) t += rows[i][1];
    if (t <= 0) return null;
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1] && rows[i][1] > 0) return rows[i][0]; r -= rows[i][1]; }
    return null;
  }
  function one(a, rng) { return a[Math.floor(rng() * a.length) % a.length]; }

  // ── 空気の演出（白〜緑・レバー）。色 = 熱さ以下 ──
  // 白は外れでも普通に出る（期待度はほぼない）。青・緑は熱さがそこまであるときだけ
  function ambient(c, rng) {
    var H = c.heat, stage = c.stage === 'zencho' ? 'night' : c.stage;
    var rows = [
      [function () { return { type: 'avatarAct', act: one(['yawn', 'blink', 'look'], rng), color: 0 }; }, 3],
      [function () {
        var kind = stage === 'night' ? 'star' : stage === 'evening' ? 'balloon' : 'bird';
        return { type: 'bgProp', kind: kind, color: kind === 'star' ? Math.min(H, 1 + (H >= 2 && rng() < 0.5 ? 1 : 0)) : 0 };
      }, H >= 1 || stage !== 'night' ? 2 : 0],
      [function () { return { type: 'reelShadow', color: 0 }; }, 2],
      [function () { var th = H >= 2 && rng() < 0.4; return { type: 'weather', kind: th ? 'thunder' : one(['rain', 'snow'], rng), color: th ? 2 : Math.min(H, rng() < 0.5 ? 1 : 0), sound: th ? 'thunder' : null }; }, 2],
      [function () { return { type: 'coinSound', color: 1, sound: 'coin' }; }, H >= 1 ? 2 : 0],
      [function () { return { type: 'pencil', color: 1, sound: null }; }, H >= 1 ? 2 : 0],
      [function () { var n = H >= 2 && rng() < 0.5 ? 2 : 1; return { type: 'avatarJump', n: n, color: n }; }, H >= 1 ? 2 : 0],
      [function () { var k = H >= 2 && rng() < 0.5 ? 2 : 1; return { type: 'chalk', text: k === 2 ? '来るぞ' : 'がんばれ', red: false, color: k }; }, H >= 1 ? 2 : 0]
    ];
    var f = pickW(rows, rng);
    return f ? f() : null;
  }

  // ── 熱い演出（赤〜金）。色 = 熱さ以下 ──
  function hot(out, c, rng, h) {
    var H = c.heat;
    var rows = [
      ['herd', H >= 3 ? 3 : 0], ['lcdCrack', H >= 3 ? 3 : 0], ['spectators', H >= 3 ? 3 : 0], ['phoneNotif', H >= 3 ? 3 : 0],
      ['treasure', H >= 2 ? 3 : 0], ['chalkRed', H >= 3 ? 2 : 0], ['testReturn', H >= 3 ? 2 : 0],
      ['gimmickDrop', H >= 3 ? 2 : 0], ['reelRespin', H >= 4 ? 2 : 0], ['specialBgm', H >= 4 && c.mode === 'normal' ? 2 : 0]
    ];
    var k = pickW(rows, rng);
    if (!k) return;
    var col = Math.min(H, 4);
    // hold: true = 見せ終わるまで停止できない（slot-scenario.js の setBlock が block にする）。金の群れ・金の割れ・役物落下・5 人の観戦者
    if (k === 'herd') {
      var hn = col >= 4 ? 12 + Math.floor(rng() * 5) : 5 + Math.floor(rng() * 4);
      h.add(out, 'lever', { type: 'herd', n: hn, color: col, sound: 'herd', hold: hn >= 12 });
    }
    else if (k === 'lcdCrack') {
      // 第1停止でひび → 第2停止で広がる → 金なら第3停止で割れる
      h.add(out, 'stop1', { type: 'lcdCrack', phase: 1, color: 3, sound: 'crack' });
      h.add(out, 'stop2', { type: 'lcdCrack', phase: 2, color: 3, sound: 'crack' });
      if (col >= 4) h.add(out, 'stop3', { type: 'lcdCrack', phase: 3, color: 4, sound: 'shatter', hold: true });   // 割れるまで最後のリールを止めない
    } else if (k === 'spectators') {
      var sn = col >= 4 ? 5 : 2 + Math.floor(rng() * 3);
      h.add(out, 'lever', { type: 'spectators', n: sn, color: col, hold: sn >= 5 });
    }
    else if (k === 'phoneNotif') h.add(out, 'lever', { type: 'phoneNotif', n: col >= 4 ? 3 : 1 + (rng() < 0.5 ? 1 : 0), color: col, sound: null });
    else if (k === 'treasure') {
      // 木 = 緑・銀 = 赤・金 = 金。開くのは第3停止（緑はレバーで開く）。空っぽ（ガセ）は外れのときだけ
      var tc = H >= 4 ? (rng() < 0.7 ? 4 : 3) : H >= 3 ? (rng() < 0.75 ? 3 : 2) : 2;
      var empty = !c.win && rng() < 0.3;
      if (tc <= 2) h.add(out, 'lever', { type: 'treasure', phase: 'both', chest: 'wood', color: 2, empty: empty, sound: null });
      else {
        h.add(out, 'lever', { type: 'treasure', phase: 'appear', chest: tc >= 4 ? 'gold' : 'silver', color: Math.min(2, tc), sound: null });
        h.add(out, 'stop3', { type: 'treasure', phase: 'open', chest: tc >= 4 ? 'gold' : 'silver', color: tc, empty: empty, sound: null });
      }
    } else if (k === 'chalkRed') h.add(out, 'lever', { type: 'chalk', text: '来るぞ', red: true, color: 3 });
    else if (k === 'testReturn') h.add(out, 'after', { type: 'testReturn', score: col >= 4 ? 80 : 60, color: col, sound: null });
    else if (k === 'gimmickDrop') {
      // 金 = 最後まで落ちる。赤 = 途中で引っかかって止まる（ガセ）
      var full = col >= 4 && rng() < 0.8;
      h.add(out, 'lever', { type: 'gimmickDrop', full: full, color: full ? 4 : 3, sound: 'gako', hold: true });   // 落ちきる / 引っかかるまで停止できない
    } else if (k === 'reelRespin') h.add(out, 'after', { type: 'reelRespin', color: 4, sound: null });
    else if (k === 'specialBgm') h.add(out, 'lever', { type: 'specialBgm', color: 4, sound: null });
  }

  // ── 確定演出（当たりのときだけ）: 告知の手前に入れる ──
  function confirm(out, c, rng) {
    if (!c.win) return;
    var where = out.next.some(isReveal) ? 'next' : out.after.some(isReveal) ? 'after' : null;
    if (!where) return;
    var k = pickW([['timeStop', 4], ['leverFly', 4], ['test100', 3], [null, 89]], rng);
    if (!k) return;
    var list = out[where], i = 0;
    while (i < list.length && !isReveal(list[i])) i++;
    var st = k === 'timeStop' ? { type: 'timeStop', sound: 'timestop', announce: true }
      : k === 'leverFly' ? { type: 'leverFly', sound: 'gako', announce: true }
      : { type: 'testReturn', score: 100, color: 5, sound: null, announce: true };
    list.splice(i, 0, st);
  }
  function isReveal(s) { return REVEAL.indexOf(s.type) >= 0; }

  // 空気の演出を出す割合（熱さごと）。白は今あるレバーの軽い予告と入れ替えることが多い（演出の頻度を増やしすぎない）
  var AMB = [0.12, 0.2, 0.2, 0.12, 0.08, 0.05];
  var HOT = [0, 0, 0.06, 0.3, 0.42, 0.45];
  var LIGHT = ['telop', 'serif', 'flash', 'tint', 'zenchoAura'];

  function decorate(out, c, rng, h) {
    var lottery = ['normal', 'cz', 'hikimodoshi'].indexOf(c.mode) >= 0;
    // 先読みカウントダウン（サーバーの cue.countdown: N..0）: このゲームのほかの演出（カットイン・バトルの画面・フリーズなど）より先に、
    // レバーの最初で真ん中に大きく出す（block なので出し終わるまで停止できない）。前兆バトルのゲームにも出す
    // （バトルのレバーの画面は止めない演出なので、数字の後に出るだけで攻防の順番は変わらない）
    if (lottery && c.cue && typeof c.cue.countdown === 'number') {
      var n = Math.max(0, Math.min(9, c.cue.countdown | 0));
      out.lever.unshift({ type: 'countdown', n: n, color: 0, sound: n === 0 ? 'countdown_zero' : 'countdown' });
    }
    if (!lottery || (c.cue && c.cue.battle)) return;   // バトル中はバトルが主役（ほかの追加演出は出さない）
    var H = c.heat;
    if (rng() < AMB[H]) {
      var a = ambient(c, rng);
      if (a) {
        // 白: 今あるレバーの軽い予告（白）があれば入れ替える。なければ足さない（外れの演出の頻度を変えない）
        var li = -1;
        for (var i = 0; i < out.lever.length; i++) if (LIGHT.indexOf(out.lever[i].type) >= 0 && !out.lever[i].announce && (out.lever[i].color | 0) <= (a.color | 0)) li = i;
        if (li >= 0) out.lever.splice(li, 1, a);
        else if (h.hasAny(out)) h.add(out, 'lever', a);   // 何も出ないゲームには足さない（演出の頻度を変えない）
      }
    }
    if (rng() < HOT[H] && (H >= 3 || h.hasAny(out))) hot(out, c, rng, h);
    confirm(out, c, rng);
  }

  return { decorate: decorate, TYPES: TYPES, CONFIRM: CONFIRM };
});
