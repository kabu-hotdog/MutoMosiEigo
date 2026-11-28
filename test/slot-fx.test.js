const test = require('node:test');
const assert = require('node:assert/strict');
const Fx = require('../js/slot-fx');

const always = v => () => v;

test('AT 当選時は必ず演出が出て、win=true', () => {
  for (let i = 0; i < 300; i++) {
    const f = Fx.pick({ mode: 'normal', koyaku: 'miss', events: [{ type: 'at_win' }] }, Math.random);
    assert.equal(f.win, true);
    assert.notEqual(f.level, 'none');
    assert.ok(['flash', 'tint', 'cutin', 'freeze', 'battle', 'rival', 'blackout'].includes(f.kind));
  }
});

test('確定演出(blackout)は当選時にしか出ない', () => {
  for (let i = 0; i < 2000; i++) {
    const f = Fx.pick({ mode: 'normal', koyaku: 'chance', events: [] }, Math.random);
    assert.equal(f.win, false);
    assert.notEqual(f.kind, 'blackout');
  }
});

test('通常時のハズレは rng が大きければ演出なし', () => {
  const f = Fx.pick({ mode: 'normal', koyaku: 'miss', events: [] }, always(0.999));
  assert.deepEqual([f.level, f.kind, f.win], ['none', 'none', false]);
});

test('AT 中: 上乗せ・セット継続・AT 終了を拾う', () => {
  const f1 = Fx.pick({ mode: 'at', koyaku: 'chance', events: [{ type: 'uwanose', games: 50 }] }, Math.random);
  assert.equal(f1.kind, 'at');
  assert.equal(f1.uwanose, 50);
  assert.equal(f1.setEnd, false);

  const f2 = Fx.pick({ mode: 'at', koyaku: 'bell', events: [{ type: 'set_continue', set: 2 }] }, Math.random);
  assert.equal(f2.setEnd, true);
  assert.equal(f2.cont, true);

  const f3 = Fx.pick({ mode: 'at', koyaku: 'miss', events: [{ type: 'at_end', sets: 3, gain: 400 }] }, Math.random);
  assert.equal(f3.setEnd, true);
  assert.equal(f3.cont, false);
  assert.deepEqual(f3.atEnd, { sets: 3, gain: 400 });
});
