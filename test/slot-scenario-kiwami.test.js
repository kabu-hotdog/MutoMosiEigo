// 演出シナリオ: 極昇格の大演出（kiwamiGrand）と、バトルの新しい攻防（反撃・魔法・仲間参戦）
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
const Battle = require('../js/slot-battle');

function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ALL = ['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'];
const steps = sc => ALL.flatMap(t => sc[t].map(s => Object.assign({ at: t }, s)));
const grands = sc => steps(sc).filter(s => s.type === 'kiwamiGrand');
const KOYAKU = ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'];

test('極昇格の大演出: 昇格ごとにちょうど 1 回・止める（after / next の block）・昇格の告知の後', () => {
  const rng = seeded(7);
  for (let i = 0; i < 3000; i++) {
    const heat = Math.floor(rng() * 6), koyaku = KOYAKU[Math.floor(rng() * 6)];
    // AT 本編のチャンス目で昇格
    let sc = S.build({ mode: 'at', heat, koyaku: 'chance', cue: { heat }, events: [{ type: 'kiwami_up', reason: 'chance' }] }, rng);
    assert.equal(grands(sc).length, 1);
    assert.equal(grands(sc)[0].at, 'after'); assert.equal(grands(sc)[0].block, true); assert.equal(grands(sc)[0].reason, 'chance');
    // 昇格がない AT 本編のゲームには出ない
    sc = S.build({ mode: 'at', heat, koyaku, cue: { heat }, events: rng() < 0.5 ? [] : [{ type: 'uwanose', games: 30, phase: 'at' }] }, rng);
    assert.equal(grands(sc).length, 0);
    // 継続チャレンジの逆転継続・ふつうの継続で昇格 → 虹（継続の告知）の後
    for (const rev of [true, false]) {
      const reason = rev ? 'reversal' : 'continue';
      const cue = rev ? { heat, sevens: 3, sevenLine: true, reveal: 'continue', push: heat } : { heat, sevens: 1, reveal: 'continue', push: heat };
      const events = [{ type: 'seven', count: rev ? 3 : 1, got: 7 }, { type: 'kiwami_up', reason }, { type: 'continue', reversal: rev, kiwami: true }];
      sc = S.build({ mode: 'challenge', heat, koyaku, cue, events, challenge: rev ? { left: 1, got: 4 } : { left: 3, got: 6 } }, rng);
      assert.equal(grands(sc).length, 1, reason);
      const ai = sc.after.findIndex(s => s.type === 'kiwamiGrand'), ri = sc.after.findIndex(s => s.type === 'rainbow');
      assert.ok(ri >= 0 && ai > ri, reason + ' の大演出は虹の後');
      // 極のまま継続（昇格ではない）には出ない
      const ev2 = events.filter(e => e.type !== 'kiwami_up');
      assert.equal(grands(S.build({ mode: 'challenge', heat, koyaku, cue, events: ev2, kiwami: true, challenge: { left: 3, got: 6 } }, rng)).length, 0);
    }
    // フリーズ（極の AT 当選）: 告知の虹の後に 1 回（kiwami_up freeze と at_start の両方があっても 1 回）
    const battle = rng() < 0.4 ? 4 : null;
    sc = S.build({ mode: 'normal', stage: 'zencho', heat: 5, koyaku, cue: { heat: 5, battle, enemy: 1, reveal: 'at', push: 5 },
      events: [{ type: 'kiwami_up', reason: 'freeze' }, { type: 'at_start', kiwami: true, freeze: true, ceiling: false }] }, rng);
    assert.equal(grands(sc).length, 1);
    const g = grands(sc)[0], list = sc[g.at], gi = list.findIndex(s => s.type === 'kiwamiGrand');
    assert.ok(list.slice(0, gi).some(s => s.type === 'rainbow'), '虹の後');
    assert.equal(g.block, true);
    // 極でない AT 当選には出ない
    sc = S.build({ mode: 'normal', stage: 'zencho', heat, koyaku, cue: { heat, reveal: 'at', push: heat }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] }, rng);
    assert.equal(grands(sc).length, 0);
  }
});

test('極の AT 当選の後告知（次のレバー）でも大演出は next の告知の後に 1 回', () => {
  const rng = seeded(8);
  let nextSeen = 0;
  for (let i = 0; i < 2000; i++) {
    const sc = S.build({ mode: 'normal', heat: 3, koyaku: 'miss', cue: { heat: 3, reveal: 'at' }, events: [{ type: 'at_start', kiwami: true, freeze: false, ceiling: false }] }, rng);
    assert.equal(grands(sc).length, 1);
    if (sc.announce === 'nextLever') {
      nextSeen++;
      assert.equal(grands(sc)[0].at, 'next');
      assert.equal(sc.after.filter(s => s.type === 'kiwamiGrand').length, 0);
    }
  }
  assert.ok(nextSeen > 0);
});

test('バトルの攻防: 仲間（ally）はこちらの味方（敵が受ける）・魔法は属性付き・反撃はこちらが受けない', () => {
  const rng = seeded(9);
  const seen = {};
  for (let i = 0; i < 800; i++) {
    const koyaku = ['cherry', 'watermelon', 'chance'][i % 3], enemy = 1 + (i % 3), heat = i % 5;
    const bs = Battle.start(enemy, rng);
    const bt = Battle.turn(bs, { win: i % 2 === 0, gamesLeftIncludingThis: 3, koyaku, heat }, rng);
    const cue = { heat, battle: 1, enemy, battleTurn: { exchanges: bt.exchanges, after: bt.after, hp: { me: bt.next.me, meMax: bt.next.meMax, en: bt.next.en, enMax: bt.next.enMax } } };
    const sc = S.build({ mode: 'normal', stage: 'zencho', heat, koyaku, cue, events: [] }, rng);
    const hp = sc.stop3.filter(s => s.type === 'hp');
    for (const s of hp) {
      seen[s.kind] = (seen[s.kind] || 0) + 1;
      assert.equal(s.lock, true); assert.equal(s.block, false);
      if (s.who === 'me' || s.who === 'ally') { assert.equal(s.to.me, s.from.me); assert.equal(s.from.enemy - s.to.enemy, s.dealt); }
      if (s.kind === 'magic' && s.dealt > 0) assert.ok(['fire', 'ice', 'thunder'].includes(s.element));
      assert.ok((s.color | 0) <= heat);
    }
    if (koyaku === 'chance') {   // 連携攻撃: 仲間全員 → こちら
      const w = hp.map(s => s.who);
      assert.ok(w.length >= 2 && w[w.length - 1] === 'me' && w.slice(0, -1).every(x => x === 'ally'), w.join());
    }
  }
  for (const k of ['counter', 'magic', 'ally']) assert.ok(seen[k] > 0, k);
});

// ── AT 本編の昇格バトル（サーバーの cue.promoBattle）──
function promoGames(rng, { win, games, heat, enemy }) {
  let bs = Battle.start(enemy, rng);
  const out = [];
  for (let b = 1; b <= games; b++) {
    const koyaku = KOYAKU[Math.floor(rng() * 6)];
    const bt = Battle.turn(bs, { win, gamesLeftIncludingThis: games - b + 1, koyaku, heat }, rng);
    bs = bt.next;
    const cue = { heat, promoBattle: true, battle: b, enemy, battleTurn: { exchanges: bt.exchanges, after: bt.after, hp: { me: bs.me, meMax: bs.meMax, en: bs.en, enMax: bs.enMax } } };
    if (b === games) cue.battleFinal = true;
    const events = b === games ? [win ? { type: 'kiwami_up', reason: 'battle' } : { type: 'promo_lose' }] : [];
    const sc = S.build({ mode: 'at', heat, koyaku, cue, events, navi: koyaku === 'bell' ? [0, 1, 2] : null }, rng);
    out.push({ sc, cue, koyaku });
  }
  return out;
}

test('昇格バトル: 最初のゲームだけ帯・攻防は停止ごと（lock）・色は金まで・決着は全停止後。勝ち = 大演出 1 回、負け = 「……」', () => {
  const rng = seeded(21);
  for (let i = 0; i < 400; i++) {
    const win = i % 2 === 0, games = i % 7 === 0 ? 1 : 5 + (i % 6), heat = win ? 1 + (i % 5) : i % 5;
    const g = promoGames(rng, { win, games, heat, enemy: 1 + (i % 3) });
    g.forEach(({ sc, cue, koyaku }, k) => {
      const lv = sc.lever.filter(s => s.type === 'battle');
      assert.equal(lv.length, 1);
      assert.equal(lv[0].phase, k === 0 ? 'promoStart' : 'round');   // 決着ゲームも見た目は同じ
      if (koyaku === 'bell') assert.ok(sc.lever.some(s => s.type === 'navi'), 'AT のナビは続く');
      const hp = ['stop1', 'stop2', 'stop3'].flatMap(t => sc[t].filter(s => s.type === 'hp'));
      assert.ok(hp.length >= 3);
      for (const s of hp) { assert.equal(s.lock, true); assert.equal(s.block, false); assert.ok((s.color | 0) <= 4); }
      const fin = sc.after.filter(s => s.type === 'battle' && s.phase === 'finish');
      const grand = steps(sc).filter(s => s.type === 'kiwamiGrand');
      if (!cue.battleFinal) {
        assert.equal(fin.length, 0); assert.equal(grand.length, 0);
        assert.ok(!steps(sc).some(s => s.color === 5), '決着前に虹');
      } else {
        assert.equal(fin.length, 1); assert.equal(fin[0].result, win ? 'win' : 'lose');
        if (win) { assert.equal(fin[0].to.enemy, 0); } else { assert.equal(fin[0].to.me, 0); }
        assert.equal(grand.length, win ? 1 : 0);
        if (win) assert.ok(sc.after.indexOf(grand[0] && sc.after.find(s => s.type === 'kiwamiGrand')) > sc.after.indexOf(fin[0]));
        else assert.ok(sc.after.some(s => s.type === 'telop' && s.text === '……'));
        // 決着の前の停止に虹はない
        assert.ok(!['lever', 'stop1', 'stop2', 'stop3'].some(t => sc[t].some(s => s.color === 5)));
      }
    });
  }
  // バトルではない AT のゲームには出ない
  for (let i = 0; i < 500; i++) {
    const sc = S.build({ mode: 'at', heat: i % 6, koyaku: KOYAKU[i % 6], cue: { heat: i % 6, promoStart: i % 2 === 0 }, events: [] }, rng);
    assert.ok(!steps(sc).some(s => s.type === 'battle' || s.type === 'hp'));
  }
});
