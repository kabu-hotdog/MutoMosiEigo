const test = require('node:test');
const assert = require('node:assert/strict');
const Fx = require('../js/slot-fx');

const always = v => () => v;
const KINDS = ['none', 'flash', 'tint', 'cutin', 'freeze', 'rival'];

test('予告の種類は決まったものだけ（バトル・ブラックアウトは出さない）', () => {
  for (const koyaku of ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss']) for (let i = 0; i < 500; i++) {
    const f = Fx.pick({ koyaku }, Math.random);
    assert.ok(KINDS.includes(f.kind), f.kind);
  }
});

test('チャンス目は必ず何か出る', () => {
  for (let i = 0; i < 500; i++) assert.notEqual(Fx.pick({ koyaku: 'chance' }, Math.random).kind, 'none');
});

test('ハズレは rng が大きければ予告なし', () => {
  assert.deepEqual(Fx.pick({ koyaku: 'miss' }, always(0.999)), { level: 'none', kind: 'none' });
});
