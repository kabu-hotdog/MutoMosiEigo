// スロット v2 の機械割シミュレーション。npm run sim [-- ゲーム数]
// 機種×設定ごとに回して表を出し、目標範囲外があれば exit 1。js/slot-spec.js を変えたら必ず回す。
// 打ち方: 押し順ベルはナビがあれば正解、なければ 1/6 で正解（それ以外は外れ）。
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

// 目標
const LOW_RATIO = [[0.53, 0.75], [0.6, 0.8], [0.65, 0.88], [0.7, 0.95], [0.75, 1.0], [0.85, 1.05]];
const TARGET = {
  // gainLow = 極にならなかった一連の AT の平均獲得、gainKw = 極になった AT の平均獲得、kiwami = 極になった AT の割合、
  // endingKw = 極になった AT のうちエンディングまで行った割合（null はチェックしない）
  // 下位 AT は「負けを取り戻す役」: 平均獲得 ≈ AT 1回あたりの通常時の負け（lowRatio = 下位の獲得 / 通常時の負け）。
  // 極は「増やす役」: 下位より大きいこと（kwOverLow 倍以上）。kiwami = 極になった AT の割合
  // lowRatio は設定 1..6 ごとの [下限, 上限]（低設定ほど下位で取り戻す割合が小さい）
  A: { rate: [[97, 100], [118, 123]], lowRatio: LOW_RATIO, kwOverLow: 2, kiwami: [0.12, 0.20], atNet: [2.5, 3.1], kiwamiNet: [3.6, 4.4] },
  B: { rate: [[95, 97.5], [105, 110]], lowRatio: LOW_RATIO, kwOverLow: 2, kiwami: [0.08, 0.15], atNet: [2.2, 2.8], kiwamiNet: [3.3, 3.9] },
};
const CZ_SUCCESS = [0.28, 0.45];

// 1機種・1設定を games ゲーム回して集計する
function simulate(model, setting, games, seed) {
  const rng = mulberry32(seed);
  let st = E.initialState();
  let inn = 0, out = 0, baseG = 0, atStarts = 0, czStarts = 0, czWins = 0;
  let gainLow = 0, gainKw = 0, endKw = 0, baseLoss = 0;
  let ends = 0, gainSum = 0, setSum = 0, kiwamiEnds = 0, endings = 0, atG = 0, atNet = 0, kwG = 0, kwNet = 0;
  let hikiStarts = 0, hikiWins = 0, decideEnds = 0, extends_ = 0, retries = 0, challenges = 0, bonusN = 0, bonusG = 0;
  const count = evs => {
    for (const e of evs) {
      if (e.type === 'at_start') atStarts++;
      else if (e.type === 'cz_start') czStarts++;
      else if (e.type === 'hiki_start') hikiStarts++;
      else if (e.type === 'hiki_win') hikiWins++;
      else if (e.type === 'decide_end') decideEnds++;
      else if (e.type === 'decide_extend') extends_++;
      else if (e.type === 'challenge_retry') { retries++; challenges++; }
      else if (e.type === 'challenge_start') challenges++;
      else if (e.type === 'challenge_bonus_end') { bonusN++; bonusG += e.games; }
      else if (e.type === 'at_end') {
        ends++; gainSum += e.gain; setSum += e.sets; if (e.ending) endings++;
        if (e.everKiwami) { kiwamiEnds++; gainKw += e.gain; if (e.ending) endKw++; } else gainLow += e.gain;
      }
    }
  };
  for (let g = 0; g < games; g++) {
    const mode = st.mode;
    if (mode === 'normal' || mode === 'zencho') baseG++;
    const inAT = mode === 'decide' || mode === 'at' || mode === 'challenge';
    const kw = inAT && st.kiwami;
    const out0 = out;
    const { settled, result: r } = E.lever(model, setting, st, rng);
    // 機械割はリプレイを「3枚入れて3枚戻る」として数える（実機と同じ）。リプレイ = 払い出し 0 ＋ 次の1回転が BET 0 なので期待値は同じ
    inn += SPEC.BET;
    if (r.freeNext) out += SPEC.BET;
    out += r.payout;
    if (settled) { out += settled.payout; count(settled.events); }
    count(r.events);
    if (mode === 'cz' && r.cue.reveal === 'cz_win') czWins++;
    st = r.state;
    if (r.pendingStop) {
      // ナビ消失のベル（autoHit）はどの押し順でも 8 枚なので押し順を引かない
      const order = r.navi || (r.cue.naviHidden ? null : (rng() < 1 / 6 ? st.pending.order : null));
      const s = E.settleStop(model, setting, st, order, rng);
      out += s.payout; count(s.events); st = s.state;
    }
    if (mode === 'normal' || mode === 'zencho' || mode === 'cz') baseLoss += SPEC.BET - (out - out0);
    if (kw) { kwG++; kwNet += out - out0 - SPEC.BET; }
    else if (inAT) { atG++; atNet += out - out0 - SPEC.BET; }
  }
  return {
    rate: out / inn * 100,
    hit: baseG / atStarts,                 // AT 初当たり（通常時＋前兆の G 数 / AT 開始回数）
    czRate: baseG / czStarts,              // CZ 当選（1/x）
    czSuccess: czWins / czStarts,
    gain: gainSum / ends,
    sets: setSum / ends,
    kiwami: kiwamiEnds / ends,             // 極になった一連の AT の割合（途中で昇格・引き戻しで解除も含む）
    gainLow: gainLow / (ends - kiwamiEnds),
    lossPerHit: baseLoss / atStarts,       // AT 1回あたりの通常時（前兆・CZ 含む）の負け
    gainKw: kiwamiEnds ? gainKw / kiwamiEnds : 0,
    endingKw: kiwamiEnds ? endKw / kiwamiEnds : 0,
    ending: endings / ends,
    atNet: atNet / atG,                    // AT 純増（極でない decide/at/challenge 中の 1G あたりの差枚。ナビどおり）
    kiwamiNet: kwNet / kwG,                // 極の AT 純増
    hikiZone: hikiStarts / atStarts,       // AT 1回あたりの引き戻しゾーン突入回数
    hiki: hikiWins / hikiStarts,           // 引き戻し成功率
    extend: extends_ / decideEnds,         // 決定フェーズの延長率
    retry: retries / (retries + hikiStarts), // 継続チャレンジ失敗のうち再チャレンジした割合（エンディングを除く）
    bonus: bonusN / challenges,            // ボーナスタイムが起きた継続チャレンジの割合
    bonusG: bonusN ? bonusG / bonusN : 0,  // ボーナスタイム 1 回の平均上乗せ G
  };
}

// 目標と照らして ✗ の理由を返す
function check(key, setting, r, prevRate) {
  const T = TARGET[key], msgs = [];
  const t = setting === 1 ? 0 : setting === 6 ? 1 : -1;
  if (t >= 0 && (r.rate < T.rate[t][0] || r.rate > T.rate[t][1])) msgs.push(`機械割 ${T.rate[t][0]}〜${T.rate[t][1]}% の外`);
  if (prevRate != null && r.rate < prevRate - 0.5) msgs.push('機械割が下の設定より低い');
  const lr = r.gainLow / r.lossPerHit;
  const LR = T.lowRatio[setting - 1];
  if (lr < LR[0] || lr > LR[1]) msgs.push(`下位AT獲得/通常時の負け ${lr.toFixed(2)} が ${LR[0]}〜${LR[1]} の外`);
  if (r.gainKw < T.kwOverLow * r.gainLow) msgs.push(`極の獲得が下位の ${T.kwOverLow} 倍未満`);
  if (r.czSuccess < CZ_SUCCESS[0] || r.czSuccess > CZ_SUCCESS[1]) msgs.push(`CZ成功率 ${CZ_SUCCESS[0]}〜${CZ_SUCCESS[1]} の外`);
  if (r.kiwami < T.kiwami[0] || r.kiwami > T.kiwami[1]) msgs.push(`極 ${T.kiwami[0]}〜${T.kiwami[1]} の外`);
  if (r.atNet < T.atNet[0] || r.atNet > T.atNet[1]) msgs.push(`AT純増 ${T.atNet[0]}〜${T.atNet[1]} の外`);
  if (r.kiwamiNet < T.kiwamiNet[0] || r.kiwamiNet > T.kiwamiNet[1]) msgs.push(`極の純増 ${T.kiwamiNet[0]}〜${T.kiwamiNet[1]} の外`);
  return msgs;
}

function format(key, name, setting, r, msgs) {
  return `${key}(${name}) 設定${setting}  機械割 ${r.rate.toFixed(1)}%  初当たり 1/${r.hit.toFixed(0)}  ` +
    `CZ 1/${r.czRate.toFixed(0)} 成功${(r.czSuccess * 100).toFixed(0)}%  平均獲得 ${r.gain.toFixed(0)}枚（下位${r.gainLow.toFixed(0)}・極${r.gainKw.toFixed(0)}・通常時の負け${r.lossPerHit.toFixed(0)}/AT）  ` +
    `平均 ${r.sets.toFixed(2)}ループ  純増${r.atNet.toFixed(2)}/G（極${r.kiwamiNet.toFixed(2)}）  ` +
    `引戻${(r.hiki * 100).toFixed(1)}%（ゾーン${r.hikiZone.toFixed(2)}回/AT）  延長${(r.extend * 100).toFixed(1)}%  再挑戦${(r.retry * 100).toFixed(1)}%  ` +
    `ボーナス1/${(1 / r.bonus).toFixed(1)}（平均+${r.bonusG.toFixed(0)}G）  極${(r.kiwami * 100).toFixed(1)}%  ED${(r.ending * 100).toFixed(2)}%（極の${(r.endingKw * 100).toFixed(0)}%）` +
    (msgs.length ? '  ✗ ' + msgs.join(' / ') : '');
}

function main() {
  const GAMES = Number(process.argv[2]) || 3000000;
  let ok = true;
  for (const key of Object.keys(SPEC.MODELS)) {
    const m = SPEC.MODELS[key];
    let prev = null;
    for (let setting = 1; setting <= 6; setting++) {
      const r = simulate(m, setting, GAMES, key.charCodeAt(0) * 100 + setting);
      const msgs = check(key, setting, r, prev);
      prev = r.rate;
      if (msgs.length) ok = false;
      console.log(format(key, m.name, setting, r, msgs));
    }
  }
  console.log(ok ? 'OK: 全て目標範囲内' : 'NG: 目標範囲外あり');
  process.exit(ok ? 0 : 1);
}

if (require.main === module) main();
module.exports = { simulate, check, format, mulberry32, TARGET };
