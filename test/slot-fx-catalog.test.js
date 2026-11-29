// 演出の確認ページ（slot-fx.html）の一覧（js/slot-fx-catalog.js）と台の部品
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../js/slot-scenario');
const C = require('../js/slot-fx-catalog');
const ROOT = path.join(__dirname, '..');

// js/slot-stage*.js に register されている step type（slot-stage.js は H.xxx = でも足す）
function registered() {
  const out = new Set();
  fs.readdirSync(path.join(ROOT, 'js')).filter(f => /^slot-stage.*\.js$/.test(f)).forEach(f => {
    const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    for (const m of src.matchAll(/register\('([A-Za-z0-9]+)'/g)) out.add(m[1]);
    if (f === 'slot-stage.js') for (const m of src.matchAll(/^ {2}H\.([A-Za-z0-9]+) = /gm)) out.add(m[1]);
  });
  return out;
}

test('一覧: シナリオが出せる演出はすべて名前・分類・見本つきで一覧にある', () => {
  const miss = S.TYPES.filter(t => !C.ENTRIES[t]);
  assert.deepEqual(miss, [], '一覧にない演出（js/slot-fx-catalog.js に E(...) を足す）: ' + miss.join(','));
  const cats = C.CATS.map(c => c[0]);
  for (const t of Object.keys(C.ENTRIES)) {
    const e = C.ENTRIES[t];
    assert.ok(e.name && typeof e.name === 'string', t);
    assert.ok(cats.includes(e.cat), t + ' cat ' + e.cat);
    assert.ok(['lever', 'stop1', 'stop2', 'stop3', 'after'].includes(e.at), t + ' at ' + e.at);
    assert.ok(Array.isArray(e.colors) && e.colors.every(c => Number.isInteger(c) && c >= 0 && c <= 5), t);
    assert.equal(typeof e.step, 'object');
    assert.equal(e.step.type, undefined);
  }
});

test('一覧: 一覧の演出はどれも画面に登録されている（古い名前が残っていない）・登録されている演出もすべて一覧にある', () => {
  const reg = registered();
  assert.deepEqual(Object.keys(C.ENTRIES).filter(t => !reg.has(t)), []);
  assert.deepEqual([...reg].filter(t => !C.ENTRIES[t]), []);
});

test('確認ページの台は slot.html の台と同じ部品（#cab の中身が同じ）・API を使わない', () => {
  const cab = file => {
    const s = fs.readFileSync(path.join(ROOT, file), 'utf8'), i = s.indexOf('<div class="cab" id="cab">');
    assert.ok(i >= 0, file);
    const j = s.indexOf('<p class="keys">', i);
    return s.slice(i, j).replace(/\s+/g, ' ').trim();
  };
  assert.equal(cab('slot-fx.html'), cab('slot.html'));
  const fx = fs.readFileSync(path.join(ROOT, 'js', 'slot-fx.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'slot-fx.html'), 'utf8');
  assert.ok(!/\/api\/|api\.js|supabase|app-shell\.js|fetch\(/.test(fx), 'ネットワークを使わない');
});
