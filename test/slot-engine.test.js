const test = require('node:test');
const assert = require('node:assert/strict');
const SPEC = require('../js/slot-spec');
const E = require('../js/slot-engine');

const A = SPEC.MODELS.A;
const always = v => () => v;
// 決まった順に値を返し、尽きたら 0.999 を返す
const seq = vals => { let i = 0; return () => (i < vals.length ? vals[i++] : 0.999); };

test('initialState は通常時・ハマり0', () => {
  assert.deepEqual(E.initialState(), { mode: 'normal', atGamesLeft: 0, atSet: 0, atGain: 0, sinceHit: 0 });
});

test('通常時のハズレ: 払い出し0、ハマり+1、イベントなし', () => {
  const r = E.spin(A, 1, E.initialState(), always(0.999));
  assert.equal(r.koyaku, 'miss');
  assert.equal(r.payout, 0);
  assert.equal(r.state.sinceHit, 1);
  assert.deepEqual(r.events, []);
});

test('force=at で AT 当選し、1セット目が始まる', () => {
  const r = E.spin(A, 1, E.initialState(), always(0.999), 'at');
  assert.deepEqual(r.events.map(e => e.type), ['at_win']);
  assert.equal(r.state.mode, 'at');
  assert.equal(r.state.atGamesLeft, A.setGames);
  assert.equal(r.state.atSet, 1);
  assert.equal(r.state.sinceHit, 0);
});

test('天井で AT 確定', () => {
  const st = { ...E.initialState(), sinceHit: A.ceiling - 1 };
  const r = E.spin(A, 1, st, always(0.999));
  assert.deepEqual(r.events.map(e => e.type), ['ceiling', 'at_win']);
  assert.equal(r.state.mode, 'at');
});

test('AT 中: 残りゲームが減り、純増が積み上がる', () => {
  const st = { mode: 'at', atGamesLeft: 10, atSet: 1, atGain: 0, sinceHit: 0 };
  const r = E.spin(A, 1, st, seq([0.5, 0.0])); // 小役=ハズレ枠 → ナビでベル
  assert.equal(r.koyaku, 'bell');
  assert.equal(r.state.atGamesLeft, 9);
  assert.equal(r.state.atGain, SPEC.PAYOUT.bell - SPEC.BET);
});

test('AT のセット終わり: 継続抽選に当たると次のセット', () => {
  const st = { mode: 'at', atGamesLeft: 1, atSet: 1, atGain: 40, sinceHit: 0 };
  const r = E.spin(A, 1, st, always(0)); // 小役=リプレイ、継続抽選=当たり
  assert.equal(r.koyaku, 'replay');
  assert.deepEqual(r.events, [{ type: 'set_continue', set: 2 }]);
  assert.equal(r.state.atSet, 2);
  assert.equal(r.state.atGamesLeft, A.setGames);
  assert.equal(r.state.atGain, 40);
});

test('AT のセット終わり: 継続抽選に外れると AT 終了', () => {
  const st = { mode: 'at', atGamesLeft: 1, atSet: 3, atGain: 100, sinceHit: 0 };
  const r = E.spin(A, 1, st, always(0.999)); // ハズレ → ナビ外れ → 継続外れ
  assert.equal(r.koyaku, 'miss');
  assert.deepEqual(r.events, [{ type: 'at_end', sets: 3, gain: 97 }]);
  assert.deepEqual(r.state, E.initialState());
});

test('AT 中のチャンス目は必ず上乗せ', () => {
  const st = { mode: 'at', atGamesLeft: 10, atSet: 1, atGain: 0, sinceHit: 0 };
  const r = E.spin(A, 1, st, always(0.999), 'chance');
  assert.deepEqual(r.events, [{ type: 'uwanose', games: 50 }]);
  assert.equal(r.state.atGamesLeft, 10 - 1 + 50);
});

test('spin は渡した state を書き換えない', () => {
  const st = E.initialState();
  E.spin(A, 1, st, always(0.999), 'at');
  assert.deepEqual(st, E.initialState());
});

test('pickSettings: 8台とも 1..6、最低1台は設定4以上', () => {
  const s = E.pickSettings(8, always(0)); // 重み抽選は全部設定1 → 保証で1台引き上げ
  assert.equal(s.length, 8);
  assert.ok(s.every(v => v >= 1 && v <= 6));
  assert.ok(s.some(v => v >= 4));
  for (let i = 0; i < 200; i++) {
    const t = E.pickSettings(8, Math.random);
    assert.ok(t.every(v => Number.isInteger(v) && v >= 1 && v <= 6));
    assert.ok(t.some(v => v >= 4));
  }
});

test('fromRow / toRow は DB の行とエンジンの state を相互変換する', () => {
  const st = { mode: 'at', atGamesLeft: 5, atSet: 2, atGain: 30, sinceHit: 0 };
  const row = E.toRow(st);
  assert.deepEqual(row, { mode: 'at', at_games_left: 5, at_set: 2, at_gain: 30, since_hit: 0 });
  assert.deepEqual(E.fromRow(row), st);
  assert.deepEqual(E.fromRow(null), E.initialState());
});
