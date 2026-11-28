// スロットの機械割シミュレーション。npm run sim [-- ゲーム数]
// 機種×設定ごとに回して表を出し、目標範囲外があれば exit 1。js/slot-spec.js を変えたら必ず回す。
const SPEC = require('../js/slot-spec');
const E = require('../js/slot-engine');

// 種付き乱数（結果を毎回同じにする）
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// 目標: [設定1の範囲, 設定6の範囲]
const TARGET = {
  A: { rate: [[95, 99], [109, 114]], hit: [[300, 350], [220, 260]] },
  B: { rate: [[95, 99], [105, 110]], hit: [[155, 185], [105, 125]] },
};

const GAMES = Number(process.argv[2]) || 3000000;
let ok = true;
for (const key of Object.keys(SPEC.MODELS)) {
  const m = SPEC.MODELS[key];
  let prevRate = 0;
  for (let setting = 1; setting <= 6; setting++) {
    const rng = mulberry32(key.charCodeAt(0) * 100 + setting);
    let st = E.initialState(), inn = 0, out = 0, hits = 0, normalG = 0, ends = 0, gainSum = 0, setSum = 0;
    for (let g = 0; g < GAMES; g++) {
      if (st.mode === 'normal') normalG++;
      const r = E.spin(m, setting, st, rng);
      inn += SPEC.BET; out += r.payout; st = r.state;
      for (const e of r.events) {
        if (e.type === 'at_win') hits++;
        if (e.type === 'at_end') { ends++; gainSum += e.gain; setSum += e.sets; }
      }
    }
    const rate = out / inn * 100, hit = normalG / hits;
    const msgs = [];
    const t = setting === 1 ? 0 : setting === 6 ? 1 : -1;
    if (t >= 0) {
      const [rl, rh] = TARGET[key].rate[t], [hl, hh] = TARGET[key].hit[t];
      if (rate < rl || rate > rh) msgs.push(`機械割が目標 ${rl}〜${rh}% の外`);
      if (hit < hl || hit > hh) msgs.push(`初当たりが目標 1/${hl}〜1/${hh} の外`);
    }
    if (rate < prevRate - 0.5) msgs.push('機械割が下の設定より低い');
    prevRate = rate;
    if (msgs.length) ok = false;
    console.log(`${key}(${m.name}) 設定${setting}  機械割 ${rate.toFixed(1)}%  初当たり 1/${hit.toFixed(0)}  ` +
      `平均獲得 ${(gainSum / ends).toFixed(0)}枚  平均 ${(setSum / ends).toFixed(2)}セット${msgs.length ? '  ✗ ' + msgs.join(' / ') : ''}`);
  }
}
console.log(ok ? 'OK: 全て目標範囲内' : 'NG: 目標範囲外あり');
process.exit(ok ? 0 : 1);
