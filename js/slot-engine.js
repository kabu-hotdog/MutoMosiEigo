// スロットの抽選ロジック v2（純粋関数・DB も DOM も触らない）。
// サーバー(server/slot-routes.js)・ブラウザのデモモード(js/slot.js)・scripts/slot-sim.js が共用する。
// rng は [0,1) を返す関数。サーバーは crypto、シミュレーションは種付き乱数を渡す。
// 状態: normal → zencho(前兆) → cz / decide(決定フェーズ) → at(本編) → challenge(継続チャレンジ) → decide …
//       継続チャレンジ失敗 → hikimodoshi(引き戻しゾーン) → 成功なら同じ AT の decide へ、失敗なら AT 終了
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./slot-spec'), require('./slot-script'), require('./slot-suggest'), require('./slot-battle'));
  } else {
    root.SlotEngine = factory(root.SlotSpec, root.SlotScript, root.SlotSuggest, root.SlotBattle);
  }
})(typeof self !== 'undefined' ? self : this, function (SPEC, Script, Suggest, Battle) {
  var RARE = ['cherry', 'watermelon', 'chance'];
  var MODES = ['normal', 'zencho', 'cz', 'decide', 'at', 'challenge', 'hikimodoshi'];
  var AT_MODES = ['decide', 'at', 'challenge'];
  var STAGES = ['day', 'evening', 'night'];
  var ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  var KOYAKU = ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'];

  function initialState() {
    return { mode: 'normal', sinceHit: 0, stage: 'day', zencho: null, cz: null, decide: null,
             atLeft: 0, challenge: null, kiwami: false, atGain: 0, atSets: 0, pending: null, forceReversal: false,
             hiki: null, forceHiki: false, forceRetry: false, forceExtend: false, everKiwami: false,
             replay: false, promo: null, cd: null, endingShown: false };
  }

  function inAT(mode) { return AT_MODES.indexOf(mode) >= 0; }
  // このゲームの BET。前のゲームがリプレイなら 0（無料の1回転）
  function betOf(state) { return state && state.replay ? 0 : SPEC.BET; }
  // 継続チャレンジで消化したゲーム数（= 台本の添字）。残りは常に CHALLENGE_GAMES から数える。
  // total がない古い state（DB に残っているもの）は従来どおり台本の長さから数える
  function playedOf(c) { return (c.total || c.script.length) - c.left; }
  // AT の差枚（atGain）に数える mode。引き戻しゾーンは AT ではない（ナビなし）が、同じ AT の続きになりうるので差枚に含める
  function countsGain(mode) { return inAT(mode) || mode === 'hikimodoshi'; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // 小役を1つ引く。force が小役名ならそれを返す（rng は消費しない）
  // atMode = AT 中（decide/at/challenge）。AT 中は押し順ベルが atBell、極なら atBellKiwami に上がる（その分ハズレが減る）
  // battle = バトルのゲーム（前兆バトル・昇格バトル）。チャンス目が battleChanceMult 倍（その分ハズレが減る）
  function drawKoyaku(m, s, rng, force, atMode, kiwami, battle) {
    if (force && KOYAKU.indexOf(force) >= 0) return force;
    var r = rng();
    var bell = m.bell;
    if (atMode && m.atBell) bell = kiwami && m.atBellKiwami ? m.atBellKiwami : m.atBell;
    var table = [['replay', m.replay], ['bell', bell], ['cherry', m.cherry[s]],
                 ['watermelon', m.watermelon[s]], ['chance', m.chance[s] * (battle && m.battleChanceMult ? m.battleChanceMult : 1)]];
    for (var i = 0; i < table.length; i++) {
      if (r < table[i][1]) return table[i][0];
      r -= table[i][1];
    }
    return 'miss';
  }

  // CZ・引き戻しゾーン中の小役の確率表（通常時と同じ）と、小役ごとの「このゲームで成功」の確率
  function czTable(m, s) {
    var t = [['replay', m.replay], ['bell', m.bell], ['cherry', m.cherry[s]],
             ['watermelon', m.watermelon[s]], ['chance', m.chance[s]]];
    var sum = 0;
    for (var i = 0; i < t.length; i++) sum += t[i][1];
    t.push(['miss', 1 - sum]);
    return t;
  }
  function czWinP(m, k) { return RARE.indexOf(k) >= 0 ? m.czWinRare[k] : m.czWin; }
  // 引き戻しゾーン: レア小役は hikiWinRare（チャンス目は確定）、それ以外は設定ごとの hikiWin
  function hikiWinP(m, k, s) { return RARE.indexOf(k) >= 0 ? m.hikiWinRare[k] : m.hikiWin[s]; }

  // CZ の開始時に成否を先に決める（熱さの演出で「成功するか」を真実として使うため）。
  // 従来は毎ゲーム「小役を引く → 小役ごとの確率 p(k) で成功」だった。1ゲームの成功率 q = Σ P(k)·p(k)、
  // 成功ゲームは「i ゲーム目で初めて成功」の確率 (1-q)^(i-1)·q で選ぶ。各ゲームの小役は、成功ゲームなら
  // P(k)·p(k)、それ以外なら P(k)·(1-p(k)) に比例して引く（drawKoyakuCz）。こうすると
  // 「小役の並び＋成功ゲーム」の同時分布が従来とまったく同じになる（成功率・消化ゲーム数・払い出しも同じ）。
  // win = 成功するか、winLeft = 成功するゲームを消化した後の cz.left（失敗なら -1）
  // 引き戻しゾーンも同じ作り（winP = 小役ごとの成功確率、games = ゾーンのゲーム数）
  function startZone(m, s, rng, games, winP) {
    var t = czTable(m, s), q = 0, i;
    for (i = 0; i < t.length; i++) q += t[i][1] * winP(t[i][0]);
    var r = rng(), p = q;
    for (i = 1; i <= games; i++) {
      if (r < p) return { left: games, win: true, winLeft: games - i };
      r -= p; p *= 1 - q;
    }
    return { left: games, win: false, winLeft: -1 };
  }
  function startCz(m, s, rng) { return startZone(m, s, rng, m.czGames, function (k) { return czWinP(m, k); }); }
  function drawKoyakuCz(m, s, rng, win) { return drawKoyakuZone(m, s, rng, win, function (k) { return czWinP(m, k); }); }
  function drawKoyakuZone(m, s, rng, win, winP) {
    var t = czTable(m, s), w = [], tot = 0, i;
    for (i = 0; i < t.length; i++) {
      var p = winP(t[i][0]);
      w.push(t[i][1] * (win ? p : 1 - p)); tot += w[i];
    }
    var r = rng() * tot;
    for (i = 0; i < t.length; i++) { if (r < w[i]) return t[i][0]; r -= w[i]; }
    return 'miss';
  }

  // 重みの表から添字を引く（熱さ用）。fxRng を使い、結果の乱数（rng）は消費しない
  function pickWeighted(weights, fxRng) {
    var tot = 0, i;
    for (i = 0; i < weights.length; i++) tot += weights[i];
    var r = fxRng() * tot;
    for (i = 0; i < weights.length; i++) { if (r < weights[i] && weights[i] > 0) return i; r -= weights[i]; }
    for (i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i;
    return 0;
  }
  function heatOf(table, truth, fxRng) { return pickWeighted(truth ? table.hit : table.miss, fxRng); }
  // 決定フェーズ: 上乗せ G 数 g 以下で一番大きいキーの表
  function decideHeat(g, fxRng) {
    var keys = Object.keys(SPEC.HEAT.decide).map(Number).sort(function (a, b) { return a - b; }), k = 0;
    for (var i = 0; i < keys.length; i++) if (keys[i] <= g) k = keys[i];
    return pickWeighted(SPEC.HEAT.decide[k], fxRng);
  }

  // 前兆バトル専用の乱数（mulberry32）。状態は z.bseed に保存する（DB に保存しても続きから同じ並び）
  function battleRng(z) {
    return function () {
      var a = (z.bseed | 0) + 0x6D2B79F5 | 0;
      z.bseed = a;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // 画面に渡すバトルの 1 ゲーム分（長さ・残り・勝敗は入れない）
  function battleCue(t) {
    return { exchanges: t.exchanges, after: t.after,
             hp: { me: t.next.me, meMax: t.next.meMax, en: t.next.en, enMax: t.next.enMax },
             allies: t.allies || [], joins: t.joins || [], gauge: t.gauge | 0, enemyCharge: !!t.enemyCharge,
             combo: t.combo | 0, phase: t.phase || 'early' };
  }

  // 上乗せの G 数を引く。[G, 重み] の表。0G（なし）は最後に並べる（rng が大きいほど「なし」）
  function drawUwanose(table, rng) {
    var items = table.filter(function (x) { return x[0] !== 0; }).concat(table.filter(function (x) { return x[0] === 0; }));
    var t = 0, i;
    for (i = 0; i < items.length; i++) t += items[i][1];
    var r = rng() * t;
    for (i = 0; i < items.length; i++) { r -= items[i][1]; if (r < 0) return items[i][0]; }
    return items[items.length - 1][0];
  }

  function startDecide(model, st) {
    st.mode = 'decide';
    // 極（上位 AT）は decideBaseKiwami から（ない機種は従来どおり 2 倍）
    var base = st.kiwami ? (typeof model.decideBaseKiwami === 'number' ? model.decideBaseKiwami : model.decideBase * 2) : model.decideBase;
    st.decide = { left: model.decideGames, total: base };
  }

  // AT 開始（前兆の決着・CZ 成功・天井の共通処理）
  function startAT(model, st, events, freeze, ceiling, rng) {
    st.sinceHit = 0; st.atGain = 0; st.atSets = 0; st.endingShown = false;
    st.zencho = null; st.cz = null; st.challenge = null; st.atLeft = 0; st.stage = 'day';
    if (freeze && !st.kiwami) events.push({ type: 'kiwami_up', reason: 'freeze' });
    // 天井の AT は ceilingKiwami（50%）で極（結果なので rng で引く）
    var ceilKw = !!(ceiling && rng && rng() < (model.ceilingKiwami || 0));
    if (ceilKw && !st.kiwami) events.push({ type: 'kiwami_up', reason: 'ceiling' });
    st.kiwami = !!(st.kiwami || freeze || ceilKw);
    startDecide(model, st);
    st.atSets = 1;
    events.push({ type: 'at_start', kiwami: st.kiwami, freeze: !!freeze, ceiling: !!ceiling });
  }

  // AT 終了。state を normal に戻す（pending はそのゲームのベル精算のため残す）
  function endAT(setting, st, events, rng, ending) {
    // kiwami = 終わったときに極か、everKiwami = この一連の AT で一度でも極になったか（引き戻しで解除されても true）
    events.push({ type: 'at_end', sets: st.atSets, gain: st.atGain, kiwami: st.kiwami, everKiwami: !!(st.everKiwami || st.kiwami), ending: !!(ending || st.endingShown),
                  endScreen: Suggest.endScreen(setting, rng), trophy: Suggest.trophy(setting, rng) });
    var pending = st.pending, replay = st.replay;
    var fresh = initialState();
    for (var k in fresh) st[k] = fresh[k];
    st.pending = pending;
    st.replay = replay;                                  // そのゲームのリプレイ（次の1回転が無料）も残す
  }

  // 継続チャレンジの継続（ボーナスタイムの終わり、または最後のゲームで 7 個そろった）→ 決定フェーズ。
  // 7 個を超えた分 × sevenOverflowGames を決定フェーズの初期 G 数に足す
  function finishChallenge(model, st, events) {
    var c = st.challenge;
    var extra = Math.max(0, c.got - 7), games = extra * (model.sevenOverflowGames | 0);
    if (c.bonus || extra > 0) events.push({ type: 'challenge_bonus_end', extra: extra, games: games });
    st.challenge = null;
    st.atSets += 1;
    startDecide(model, st);
    st.decide.total += games;
  }

  // 継続チャレンジを始める（AT 本編の終わり・再チャレンジ）。継続の抽選・7 の台本・再チャレンジの有無をここで決める。
  // 残りゲーム数は台本の長さによらず常に CHALLENGE_GAMES（短い台本＝継続、と画面から分からないように）。
  // retried = 再チャレンジの回（もう再チャレンジしない）
  function startChallenge(model, s, st, rng, fxRng, cue, retried) {
    var fr = !!st.forceReversal;
    st.forceReversal = false;
    var win = fr || rng() < (st.kiwami ? model.contKiwami : model.cont)[s];
    var sc = Script.sevenScript(win, rng, { forceReversal: fr });
    var retry = false;
    if (!win && !retried) {
      retry = st.forceRetry || rng() < model.retryRate[s];
      st.forceRetry = false;
    }
    st.challenge = { left: SPEC.CHALLENGE_GAMES, total: SPEC.CHALLENGE_GAMES, script: sc.script, got: 0, win: win,
                     reversal: sc.reversal, retry: retry, retried: !!retried };
    st.mode = 'challenge';
    cue.bg = 1 + pickWeighted(SPEC.HEAT.bg[win ? 'hit' : 'miss'].slice(1), fxRng); // 開始画面の背景 1〜5
  }

  // 継続チャレンジ失敗 → 引き戻しゾーン（hikiGames がない機種はそのまま AT 終了）
  function startHiki(model, s, st, events, rng) {
    var n = model.hikiGames | 0;
    var forced = !!st.forceHiki;
    st.forceHiki = false;
    if (n <= 0) { endAT(s + 1, st, events, rng, false); return; }
    var z = startZone(model, s, rng, n, function (k) { return hikiWinP(model, k, s); });
    if (forced) { z.win = true; z.winLeft = n - 1 - Math.floor(rng() * n); }   // 成功ゲームはランダム
    st.mode = 'hikimodoshi';
    st.hiki = { left: n, total: n, win: z.win, winLeft: z.winLeft };
    events.push({ type: 'hiki_start', games: n });
  }

  // 前兆に入る
  function startZencho(model, st, dest, rng, force) {
    var z = Script.zenchoScript(dest, rng);
    if (dest === 'at') z.freeze = force === 'kiwami' || rng() < model.freezeOnAt;
    st.mode = 'zencho';
    st.zencho = z;
  }

  // 1ゲーム回す。model = SPEC.MODELS[x]、setting = 1..6。state は書き換えず新しい state を返す。
  // fxRng = 熱さ（cue.heat / enemy / bg / push）の抽選用の乱数（省略時 Math.random）。
  // 結果（小役・払い出し・遷移）を全部決めた後に、真実に応じて fxRng で引く。rng の消費は fxRng に左右されない。
  // force（演出確認用・サーバーは管理者にだけ許す）: 小役名 / 'at' / 'cz' / 'zencho_at' / 'zencho_fake' / 'kiwami' / 'reversal'
  //   / 'hiki'（次に AT が終わるとき、引き戻しゾーンを成功確定にする）
  //   / 'retry'（次に継続チャレンジが失敗するとき再チャレンジ）/ 'extend'（次の決定フェーズを延長）
  function spin(model, setting, state, rng, force, fxRng) {
    fxRng = fxRng || Math.random;
    var s = setting - 1;
    var st = clone(state);
    var events = [];
    var cue = { stage: st.stage, battle: null, sevens: 0, sevenLine: false, reveal: null };
    var mode = st.mode;
    // CZ（開始時に成否を決めた新方式）: 成功ゲームかどうかで小役の引き方を変える
    var czNew = mode === 'cz' && !!st.cz && typeof st.cz.win === 'boolean';
    var czWinGame = czNew && st.cz.win && st.cz.left - 1 === st.cz.winLeft;
    // 引き戻しゾーン（開始時に成否を決める。CZ と同じ作り）
    var hikiP = function (k) { return hikiWinP(model, k, s); };
    var hk = mode === 'hikimodoshi' ? st.hiki : null;
    var hikiWinGame = !!hk && hk.win && hk.left - 1 === hk.winLeft;
    var forcedKoyaku = !!force && KOYAKU.indexOf(force) >= 0;
    // バトルのゲームか（小役を引く前に決まっている = 結果の乱数 rng だけで決まる）。前兆バトルの長さは台本（rng）で決まる。
    // 長さのない古い前兆（DB に残っているもの）はここで rng で引く（残り G 以下）
    var zb = mode === 'zencho' && st.zencho && st.zencho.battle ? st.zencho : null;
    if (zb && typeof zb.battleLen !== 'number') zb.battleLen = Math.max(1, Math.min(Script.battleLength(rng, 3), zb.left | 0));
    var battleGame = !!(zb && zb.left - 1 < zb.battleLen) || (mode === 'at' && !!st.promo && st.promo.total > 0);
    var koyaku = czNew && !forcedKoyaku ? drawKoyakuCz(model, s, rng, czWinGame)
      : hk && !forcedKoyaku ? drawKoyakuZone(model, s, rng, hikiWinGame, hikiP)
      : drawKoyaku(model, s, rng, force, inAT(mode), st.kiwami, battleGame);
    // バトル中のチャンス目は仲間の参戦専用（AT/CZ の抽選・上乗せ・極昇格・新しいバトルはない。払い出しはふつう）
    var battleChance = battleGame && koyaku === 'chance';
    var truth = false, decideG = 0, push = false, battleZ = null;
    // AT 本編の昇格バトル: promoZ = このゲームで攻防を出すバトル、promoFinal = 決着ゲーム、promoOne = 1G の決戦（このゲームで始まって決着）
    var promoZ = null, promoFinal = false, promoOne = false;  // 熱さの材料（真実・決定フェーズの上乗せ・PUSH を出すゲームか）
    // 継続チャレンジ中、このゲームの7が2個未満ならチャンス目(7-7-BAR)は出せない（7が数と合わなくなる）のでハズレにする
    if (mode === 'challenge' && koyaku === 'chance' && st.challenge &&
        (st.challenge.script[playedOf(st.challenge)] | 0) < 2) koyaku = 'miss';
    var rare = RARE.indexOf(koyaku) >= 0;
    var payout = 0, pendingStop = false, navi = null;
    // リプレイ: 払い出しはなく、次の1回転が無料になる（このゲームの BET は前のゲームのリプレイで決まる）
    var bet = betOf(st);
    st.replay = false;

    // 1. 小役（押し順ベルは /stop で精算）
    if (koyaku === 'bell') {
      var order = ORDERS[Math.floor(rng() * ORDERS.length)].slice();
      var nv = inAT(mode);
      // at = このゲームの BET を atGain から引いたか（AT 中・引き戻しゾーン）。settleStop はこれで差枚に足すか決める
      st.pending = { order: order, navi: nv, at: countsGain(mode) };
      pendingStop = true;
      if (nv) navi = order.slice();
    } else if (koyaku === 'replay') {
      payout = 0;
      st.replay = true;
    } else {
      payout = SPEC.PAYOUT[koyaku];
    }

    // 3. AT 中（＋引き戻しゾーン）の差枚（このゲーム開始時の mode で判定。ベルの払い出しは settleStop 側で足す）
    if (countsGain(mode)) st.atGain += payout - bet;

    // 逆転継続の強制は、AT 中ならどこで受けても次の継続チャレンジまで持ち越す
    if (force === 'reversal' && (mode === 'decide' || mode === 'at')) st.forceReversal = true;
    // 引き戻し成功の強制も、次に AT が終わるときまで持ち越す（ゾーン中は成否が決まっているので効かない）
    if (force === 'hiki' && mode !== 'hikimodoshi') st.forceHiki = true;
    // 決定フェーズ延長の強制は、次に決定フェーズが終わるときまで持ち越す（延長済みの決定フェーズでは次の回へ）
    if (force === 'extend') st.forceExtend = true;
    // 再チャレンジの強制: 失敗が決まっている（まだ再チャレンジしていない）継続チャレンジ中ならそれに、なければ次のチャレンジへ
    if (force === 'retry') {
      if (mode === 'challenge' && st.challenge && !st.challenge.win && !st.challenge.retried) st.challenge.retry = true;
      else st.forceRetry = true;
    }

    // 2. mode ごとの処理
    if (mode === 'normal') {
      st.sinceHit += 1;
      var FORCED = { at: 'at', zencho_at: 'at', kiwami: 'at', cz: 'cz', zencho_fake: 'fake' };
      var dest = Object.prototype.hasOwnProperty.call(FORCED, force) ? FORCED[force] : null;
      if (!dest && rng() < model.atDirect[s]) dest = 'at';
      if (!dest && rng() < model.czRate[s]) dest = 'cz';
      if (!dest && rare) {
        if (rng() < model.atOnRare[koyaku]) dest = 'at';
        else if (rng() < model.czOnRare[koyaku]) dest = 'cz';
      }
      if (!dest && rng() < model.fakeZencho) dest = 'fake';
      if (st.sinceHit >= model.ceiling) {
        startAT(model, st, events, false, true, rng);           // 天井は前兆を経ずに AT
      } else {
        // 液晶ステージ: 天井の 80% を超えたら night 固定。それ以外の移り変わりは下（6.）で fxRng で引く
        if (st.sinceHit > model.ceiling * 0.8) st.stage = 'night';
        else if (STAGES.indexOf(st.stage) < 0) st.stage = 'day';
        if (dest) startZencho(model, st, dest, rng, force);
      }
      truth = (!!dest && dest !== 'fake') || inAT(st.mode);
    } else if (mode === 'zencho') {
      var z = st.zencho;
      st.sinceHit += 1;
      z.left -= 1;
      if (z.left <= z.stageAt) st.stage = 'zencho';
      // バトルの長さ（battleLen・3〜20G）は台本（rng）で決まっている。バトルの最初のゲームで fxRng を 1 回だけ引いて
      // 敵の強さ・展開用の乱数の種（z.bseed から作る専用の乱数）を決める（1 前兆あたり 1 回）
      if (z.battle && typeof z.battleLen === 'number' && z.left < z.battleLen) {
        if (typeof z.bseed !== 'number') {
          z.bseed = Math.floor(fxRng() * 4294967296) | 0;
          z.enemy = 1 + pickWeighted(SPEC.HEAT.enemy[(z.dest === 'at' || z.dest === 'cz') ? 'win' : 'lose'], battleRng(z));
        }
        cue.battle = z.battleLen - Math.max(0, z.left);   // バトルの何ゲーム目か（1..）。長さは出さない
        if (z.left <= 0) cue.battleFinal = true;           // 決着ゲームだけ
        battleZ = z;
      }
      truth = z.dest === 'at' || z.dest === 'cz';
      if (cue.battle) cue.enemy = z.enemy;              // 敵の強さはバトルの準備で決めた値（同じ前兆のバトル中は毎ゲーム同じ）
      if (z.left <= 0) {
        push = true;
        if (z.dest === 'at') {
          cue.reveal = 'at';
          startAT(model, st, events, z.freeze, false);
        } else if (st.sinceHit >= model.ceiling) {
          // 前兆中に天井へ届いていたら、決着で天井 AT
          truth = true;
          cue.reveal = 'at';
          startAT(model, st, events, false, true, rng);
        } else if (z.dest === 'cz') {
          cue.reveal = 'cz';
          st.zencho = null; st.stage = 'day';
          st.mode = 'cz'; st.cz = startCz(model, s, rng);
          events.push({ type: 'cz_start' });
        } else {
          cue.reveal = 'fake';
          st.zencho = null; st.mode = 'normal'; st.stage = 'day';
        }
      }
    } else if (mode === 'cz') {
      st.cz.left -= 1;
      var won;
      if (czNew) {
        // 開始時に決めた成功ゲームで成功（演出確認の force は、従来どおり at と成功確定の小役で成功）
        won = czWinGame || force === 'at' || (forcedKoyaku && czWinP(model, koyaku) >= 1);
      } else {
        // DB に残っている従来の CZ（win を持たない）: ゲームごとの抽選
        won = force === 'at' || rng() < (rare ? model.czWinRare[koyaku] : model.czWin);
      }
      truth = won || (czNew && st.cz.win);
      if (won || st.cz.left <= 0) push = true;
      if (won) {
        cue.reveal = 'cz_win';
        startAT(model, st, events, false, false);
      } else if (st.cz.left <= 0) {
        cue.reveal = 'cz_lose';
        st.cz = null; st.mode = 'normal'; st.stage = 'day';
      }
    } else if (mode === 'decide') {
      st.decide.left -= 1;
      // 毎ゲームかならず小さく上乗せ（decideSmall: 下位 +1〜5G・極 +3〜8G）。event は small: true
      var sm = drawUwanose(st.kiwami ? model.decideSmallKiwami : model.decideSmall, rng);
      if (sm) { st.decide.total += sm; events.push({ type: 'uwanose', games: sm, phase: 'decide', small: true }); }
      // 大きい上乗せ（+10G〜）は別の抽選（まれ）。熱さはこちらで決まる
      var g = drawUwanose(st.kiwami ? model.uwanoseTableKiwami : model.uwanoseTable, rng);
      if (g) { st.decide.total += g; events.push({ type: 'uwanose', games: g, phase: 'decide' }); }
      decideG = g;
      if (st.decide.left <= 0 && !st.decide.extended &&
          (st.forceExtend || rng() < (st.kiwami ? model.extendRateKiwami : model.extendRate))) {
        // 延長（1つの決定フェーズで1回だけ）: もう extendGames G 上乗せを抽選してから AT 本編
        st.forceExtend = false;
        st.decide.extended = true;
        st.decide.left = model.extendGames;
        events.push({ type: 'decide_extend', games: model.extendGames });
        cue.reveal = 'extend';
      } else if (st.decide.left <= 0) {
        st.atLeft = st.decide.total;
        events.push({ type: 'decide_end', games: st.decide.total });
        st.decide = null; st.mode = 'at';
      }
    } else if (mode === 'at') {
      st.atLeft -= 1;
      var u = battleChance ? null : model.atUwanose[koyaku];
      if (u && rng() < u[0]) { st.atLeft += u[1]; events.push({ type: 'uwanose', games: u[1], phase: 'at' }); truth = true; }
      // チャンス目からの極昇格は「昇格バトル」で見せる。勝敗（= 極になるか）と長さはチャンス目のゲームで rng で決め（確率は従来の
      // kiwamiOnChance のまま）、次のゲームから L G（5〜20・残り G 以下）のバトル、決着ゲームで極に昇格（kiwami_up reason battle）
      // か promo_lose。残り 3G 未満ならそのゲームで 1G の決戦。バトル中のチャンス目（battleChanceMult 倍）は仲間の参戦専用:
      // 新しいバトル・上乗せ・極昇格の抽選はしない。
      // 熱さの真実は バトル中 = 勝敗
      var pr = st.promo && st.promo.total > 0 ? st.promo : null;
      if (pr) {
        pr.left -= 1;
        promoZ = pr; truth = pr.win;
        if (pr.left <= 0 || st.atLeft <= 0) promoFinal = true;   // AT 本編が先に終わるならこのゲームで決着
      } else if (koyaku === 'chance' && !st.kiwami) {
        var pwin = rng() < model.kiwamiOnChance[s];
        if (st.atLeft < 3) {
          promoZ = { left: 0, total: 1, win: pwin }; promoFinal = true; promoOne = true; truth = pwin;
        } else {
          // 長さは結果の乱数（rng）で引く: 極になるゲーム（= 極のベル確率に変わるゲーム）が決まるので結果の一部。
          // 敵・展開の乱数の種は下で fxRng から決める
          st.promo = { left: 0, total: 0, win: pwin, len: Math.min(st.atLeft, Script.battleLength(rng, 5)) };
          cue.promoStart = true;
          truth = truth || pwin;
        }
      }
      if (promoFinal) {
        st.promo = null;
        if (promoZ.win) { st.kiwami = true; events.push({ type: 'kiwami_up', reason: 'battle' }); }
        else events.push({ type: 'promo_lose' });
      }
      if (st.atLeft <= 0) {
        st.atLeft = 0;
        startChallenge(model, s, st, rng, fxRng, cue, false);
        events.push({ type: 'challenge_start' });
      }
    } else if (mode === 'challenge') {
      var c = st.challenge;
      var n = c.script[playedOf(c)] | 0;                 // 台本より後のゲームは 0 個
      var OG = model.sevenOverflowGames | 0;
      c.got += n; c.left -= 1;
      cue.sevens = n;
      truth = !!c.win;
      events.push({ type: 'seven', count: n, got: c.got });
      if (c.bonus) {
        // ボーナスタイム（継続は確定済み）: 集めた 7 は 1 個につき sevenOverflowGames G を次の決定フェーズに上乗せ
        if (n > 0) events.push({ type: 'seven_bonus', count: n, games: n * OG });
        if (c.left <= 0) finishChallenge(model, st, events);
      } else if (c.got >= 7 || c.left <= 0) {
        push = true;
        // 決着ゲームの熱さは「このゲームの後も AT が続くか」（継続 or 再チャレンジ）が真実
        truth = !!c.win || !!c.retry;
        if (c.win) {
          if (c.reversal) {
            cue.sevenLine = true;
            if (!st.kiwami && rng() < model.kiwamiOnReversal) {
              st.kiwami = true;
              events.push({ type: 'kiwami_up', reason: 'reversal' });
            }
          }
          // 継続のたびに極への昇格抽選（下位 AT の希望）
          if (!st.kiwami && model.kiwamiOnContinue && rng() < model.kiwamiOnContinue[s]) {
            st.kiwami = true;
            events.push({ type: 'kiwami_up', reason: 'continue' });
          }
          events.push({ type: 'continue', reversal: !!c.reversal, kiwami: st.kiwami });
          cue.reveal = 'continue';
          // 7 個目のゲームで超えた分もボーナス
          if (c.got > 7) events.push({ type: 'seven_bonus', count: c.got - 7, games: (c.got - 7) * OG });
          // 10G 残っていればボーナスタイムへ（7 を集め続ける）。逆転継続など最後のゲームならすぐ決定フェーズ
          if (c.left > 0) c.bonus = true;
          else finishChallenge(model, st, events);
        } else if (c.retry && !c.retried) {
          // 再チャレンジ: メーターを 0 に戻して新しい継続チャレンジ（継続の抽選・7 の台本も新しく。極・セット数はそのまま）
          cue.reveal = 'retry';
          events.push({ type: 'challenge_retry' });
          startChallenge(model, s, st, rng, fxRng, cue, true);
        } else {
          cue.reveal = 'end';
          st.challenge = null;
          startHiki(model, s, st, events, rng);
        }
      }
    } else if (mode === 'hikimodoshi') {
      hk.left -= 1;
      var hwon = hikiWinGame || force === 'at' || (forcedKoyaku && hikiP(koyaku) >= 1);
      truth = hwon || hk.win;
      if (hwon || hk.left <= 0) push = true;
      if (hwon) {
        // 同じ AT の続き: セット数 +1・差枚は引き継ぎ・極は解除して決定フェーズへ
        cue.reveal = 'hiki_win';
        events.push({ type: 'hiki_win' });
        st.hiki = null;
        st.kiwami = false;
        st.atSets += 1;
        startDecide(model, st);
      } else if (hk.left <= 0) {
        cue.reveal = 'hiki_lose';
        endAT(setting, st, events, rng, false);
      }
    }

    // 通常時・前兆中のサプライズナビ: 押し順ベルで、本物の前兆（行き先 AT/CZ）やこのゲームの当選ほど出やすい。
    // 払い出しが変わる（ナビどおりなら 8 枚）ので結果の乱数（rng）で引く。AT ではないので差枚（pending.at）には数えない
    if ((mode === 'normal' || mode === 'zencho') && koyaku === 'bell' && st.pending && !st.pending.navi && model.surpriseNavi &&
        rng() < model.surpriseNavi[truth ? 'hit' : 'miss']) {
      st.pending.navi = true;
      navi = st.pending.order.slice();
      cue.surpriseNavi = true;
    }

    // 4. エンディング（演出だけ: 一連の AT で 1 回、差枚が endingGain に届いたら見せる。AT はそのまま続く）
    if (inAT(st.mode) && !st.endingShown && st.atGain >= model.endingGain) {
      st.endingShown = true;
      events.push({ type: 'ending' });
      if (!cue.reveal) cue.reveal = 'ending';
    }

    // 5. 熱さ（見た目だけ。結果はすべて決まった後に fxRng で引く）。場面は このゲーム開始時の mode
    var scene = mode === 'zencho' ? 'normal' : mode;   // 'hikimodoshi' は HEAT.hikimodoshi
    cue.heat = scene === 'decide' ? decideHeat(decideG, fxRng) : heatOf(SPEC.HEAT[scene], truth, fxRng);
    if (push) cue.push = cue.heat;

    // AT 中のナビ消失（上乗せ・極昇格のサイン）: ナビの出る押し順ベルで、このゲームに大きい上乗せ・極への昇格があれば
    // naviHide.hit、なければ naviHide.miss でナビを消す。消したベルはどの押し順でも 8 枚（pending.autoHit）なので
    // 払い出しは変わらず、演出の乱数（fxRng）で引く
    if (inAT(mode) && koyaku === 'bell' && navi && st.pending && st.pending.navi && model.naviHide) {
      var upHere = events.some(function (e) { return (e.type === 'uwanose' && !e.small) || e.type === 'kiwami_up'; });
      if (fxRng() < model.naviHide[upHere ? 'hit' : 'miss']) {
        navi = null;
        st.pending.navi = false;
        st.pending.autoHit = true;
        cue.naviHidden = true;
      }
    }

    // 前兆の HP バトル（SlotBattle が展開を作る。勝敗 = 前兆の真実、決着ゲームでちょうど KO。乱数は fxRng だけ）
    if (battleZ && Battle) {
      var brng = battleRng(battleZ);
      if (!battleZ.bs) battleZ.bs = Battle.start(battleZ.enemy, brng);
      var bt = Battle.turn(battleZ.bs, { win: truth, gamesLeftIncludingThis: Math.max(0, battleZ.left) + 1,
                                         koyaku: koyaku, heat: cue.heat }, brng);
      battleZ.bs = bt.next;
      cue.battleTurn = battleCue(bt);
    }                 // 前兆の決着・CZ と継続チャレンジの最終ゲーム

    // 昇格バトルの準備（fxRng を 1 回だけ）: 展開用の乱数の種・敵の強さ（勝つバトルほど弱い敵）
    var promoSetup = function (p, L) {
      p.total = L; p.left = L;
      delete p.len;
      p.bseed = Math.floor(fxRng() * 4294967296) | 0;
      p.enemy = 1 + pickWeighted(SPEC.HEAT.enemy[p.win ? 'win' : 'lose'], battleRng(p));
      p.bs = null;
    };
    if (st.promo && st.promo.total === 0) {
      if (st.mode === 'at') promoSetup(st.promo, st.promo.len);
      else { st.promo = null; delete cue.promoStart; }    // 同じゲームで AT が終わった（エンディング）
    }
    if (promoOne) { promoSetup(promoZ, 1); promoZ.left = 0; }
    // 昇格バトルの攻防（SlotBattle。勝敗 = promo.win、決着ゲームでちょうど KO。エンディングで途中終了したら出さない）
    if (promoZ && Battle && (promoFinal || st.mode === 'at')) {
      var prng = battleRng(promoZ);
      if (!promoZ.bs) promoZ.bs = Battle.start(promoZ.enemy, prng);
      var pt = Battle.turn(promoZ.bs, { win: promoZ.win, gamesLeftIncludingThis: promoFinal ? 1 : promoZ.left + 1,
                                        koyaku: koyaku, heat: cue.heat }, prng);
      promoZ.bs = pt.next;
      cue.promoBattle = true;
      cue.battle = promoZ.total - promoZ.left;
      if (promoFinal) cue.battleFinal = true;
      cue.enemy = promoZ.enemy;
      cue.battleTurn = battleCue(pt);
    }

    // 6. 液晶ステージの移り変わり（見た目だけの示唆。結果が全部決まった後に fxRng で引く）。
    // 通常時・前兆中（前兆ステージに入る前）に、本物の前兆（行き先 AT/CZ）やこのゲームの当選なら上がりやすく、
    // そうでなければ昼に戻りやすい → 夕・夜ほど本物の前兆が多い。天井の 80% 超（夜固定）・決着のゲームでは動かさない
    cue.stageChange = null;
    if ((mode === 'normal' || mode === 'zencho') && (st.mode === 'normal' || st.mode === 'zencho') && !cue.reveal &&
        STAGES.indexOf(st.stage) >= 0) {
      if (st.sinceHit > model.ceiling * 0.8) {
        // 深いハマり: 夜で固定（前兆中も、前兆ステージに入るまでは夜）
        if (state.stage !== 'night') cue.stageChange = 'up';
        st.stage = 'night';
      } else {
        var real = st.mode === 'zencho' && (st.zencho.dest === 'at' || st.zencho.dest === 'cz');
        var T = SPEC.STAGE_MOVE[real ? 'hit' : 'miss'], si = STAGES.indexOf(st.stage), sr = fxRng();
        if (sr < T.up) { if (si < STAGES.length - 1) { st.stage = STAGES[si + 1]; cue.stageChange = 'up'; } }
        else if (sr < T.up + T.down && si > 0) { st.stage = 'day'; cue.stageChange = 'down'; }
      }
    }

    // 7. 先読みカウントダウン（見た目だけ。結果が全部決まった後に fxRng で引く）。cue.countdown = N..0（毎ゲーム 1 ずつ減る）。
    // 本物の前兆（行き先 at/cz）で残り G が 3〜5 のゲームに COUNTDOWN.hit の割合で N = 残り G で始める → 0 は前兆の決着ゲーム。
    // 通常時は COUNTDOWN.miss の割合で N（len の重み）で始める（ガセ: 0 は普通のゲーム）。ガセ前兆の中では始めない。
    // 秘密（st.cd = { n }）は publicState で消す。AT/CZ などに移ったら（0 に届かなくても）そこで消す
    if (st.cd) {
      st.cd.n -= 1;
      if (st.cd.n <= 0) { cue.countdown = 0; st.cd = null; }
      else if (st.mode !== 'normal' && st.mode !== 'zencho') st.cd = null;
      else cue.countdown = st.cd.n;
    } else if (SPEC.COUNTDOWN && (mode === 'normal' || mode === 'zencho') && !cue.reveal) {
      var CD = SPEC.COUNTDOWN;
      if (st.mode === 'zencho' && (st.zencho.dest === 'at' || st.zencho.dest === 'cz')) {
        var zl = st.zencho.left;
        if (CD.hit[zl] && fxRng() < CD.hit[zl]) { st.cd = { n: zl }; cue.countdown = zl; }
      } else if (st.mode === 'normal' && fxRng() < CD.miss) {
        var cn = CD.len[pickWeighted(CD.len.map(function (x) { return x[1]; }), fxRng)][0];
        st.cd = { n: cn }; cue.countdown = cn;
      }
    }

    if (st.kiwami) st.everKiwami = true;
    cue.stage = st.stage;
    return { koyaku: koyaku, payout: payout, bet: bet, freeNext: koyaku === 'replay',
             pendingStop: pendingStop, navi: navi, cue: cue, events: events, state: st };
  }

  // 押し順ベルの精算。order = 押した順 [i,j,k]（null は外れ扱い）。rng は示唆の抽選にだけ使う
  function settleStop(model, setting, state, order, rng) {
    if (!state || !state.pending) throw new Error('精算するベルがありません');
    rng = rng || Math.random;
    var st = clone(state);
    var want = st.pending.order;
    // autoHit = ナビ消失のベル（どの押し順でも当たり）
    var correct = st.pending.autoHit === true || (Array.isArray(order) && order.length === 3 &&
      Number(order[0]) === want[0] && Number(order[1]) === want[1] && Number(order[2]) === want[2]);
    var payout = correct ? SPEC.PAYOUT.bell : SPEC.PAYOUT.bellMiss;
    var events = [];
    var startedInAT = st.pending.at === true;
    st.pending = null;
    // BET を AT 中に引いたベルだけ差枚に足す。AT 開始ゲームのベルは入れない。
    // そのベルのゲームで AT が終わった場合は at_end 済みなので、払い出しは差枚に入らない（少なめに数えるのは許容）
    if (startedInAT && countsGain(st.mode)) {
      st.atGain += payout;
      if (inAT(st.mode) && !st.endingShown && st.atGain >= model.endingGain) {
        st.endingShown = true;
        events.push({ type: 'ending' });
      }
    }
    return { payout: payout, correct: correct, events: events, state: st };
  }

  // 未精算のベルがあれば外れで精算してから回す（サーバーとデモはこれを使う）
  function lever(model, setting, state, rng, force, fxRng) {
    var settled = null, st = state;
    if (st && st.pending) { settled = settleStop(model, setting, st, null, rng); st = settled.state; }
    return { settled: settled, result: spin(model, setting, st, rng, force, fxRng) };
  }

  // 画面に返す state（前兆の行き先・継続の結果などの秘密を消す）。
  // 前兆は中身（残りG・移行タイミング）で真偽や決着ゲームが分かるので、mode ごと normal に見せる。
  // 画面は cue.stage（'zencho'）と cue.battle で前兆を表現する
  function publicState(state) {
    var p = clone(state);
    if (p.mode === 'zencho') p.mode = 'normal';
    p.zencho = null;
    delete p.cd;                                           // 先読みカウントダウン（画面は cue.countdown だけ）
    delete p.promo;                                        // 昇格バトルの勝敗・長さ（画面は cue だけ）
    delete p.forceReversal;
    delete p.forceHiki;
    delete p.forceRetry;
    delete p.forceExtend;
    if (p.hiki) p.hiki = { left: p.hiki.left };            // 引き戻しの成否（win / winLeft）を消す
    if (p.cz) p.cz = { left: p.cz.left };                  // CZ の成否（win / winLeft）を消す
    if (p.challenge) p.challenge = p.challenge.bonus ? { left: p.challenge.left, got: p.challenge.got, bonus: true }
      : { left: p.challenge.left, got: p.challenge.got };
    if (p.pending) p.pending = p.pending.navi ? { order: p.pending.order, navi: true } : { navi: false };
    return p;
  }

  // その日の n 台分の設定を決める。最低1台は設定4以上にする（なければランダムな1台を 4〜6 に引き上げる）
  function pickSettings(n, rng) {
    var w = SPEC.SETTING_WEIGHTS, total = w.reduce(function (a, b) { return a + b; }, 0);
    var out = [];
    for (var i = 0; i < n; i++) {
      var r = rng() * total, k = 0;
      while (k < w.length - 1 && r >= w[k]) { r -= w[k]; k++; }
      out.push(k + 1);
    }
    if (!out.some(function (v) { return v >= 4; })) {
      out[Math.floor(rng() * n)] = 4 + Math.floor(rng() * 3);
    }
    return out;
  }

  // DB に保存した state を読み戻す。壊れていれば initialState、足りないキーは補う
  function fromData(data) {
    var st = initialState();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return st;
    var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : 0; };
    var obj = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? clone(v) : null; };
    st.mode = MODES.indexOf(data.mode) >= 0 ? data.mode : 'normal';
    st.sinceHit = num(data.sinceHit);
    st.stage = ['day', 'evening', 'night', 'zencho'].indexOf(data.stage) >= 0 ? data.stage : 'day';
    st.zencho = obj(data.zencho); st.cz = obj(data.cz); st.decide = obj(data.decide); st.challenge = obj(data.challenge);
    // CZ の成否が壊れていたら従来の（ゲームごとの抽選の）CZ として続ける
    if (st.cz && (typeof st.cz.win !== 'boolean' || typeof st.cz.winLeft !== 'number')) { delete st.cz.win; delete st.cz.winLeft; }
    st.atLeft = num(data.atLeft); st.kiwami = data.kiwami === true;
    st.atGain = num(data.atGain); st.atSets = num(data.atSets);
    var pd = obj(data.pending);
    st.pending = pd && Array.isArray(pd.order) && pd.order.length === 3
      ? { order: pd.order, navi: pd.navi === true, at: pd.at === true, autoHit: pd.autoHit === true } : null;
    st.forceReversal = data.forceReversal === true;
    st.forceHiki = data.forceHiki === true;
    st.forceRetry = data.forceRetry === true;
    st.forceExtend = data.forceExtend === true;
    st.everKiwami = data.everKiwami === true || st.kiwami;
    st.replay = data.replay === true;
    st.endingShown = data.endingShown === true;
    var h = obj(data.hiki);
    st.hiki = h && typeof h.left === 'number' && typeof h.win === 'boolean' && typeof h.winLeft === 'number' ? h : null;
    // 昇格バトル（AT 本編だけ）
    var pm = obj(data.promo), pbs = pm && obj(pm.bs);
    var isN = function (v) { return typeof v === 'number' && isFinite(v); };
    if (pbs && !['me', 'meMax', 'en', 'enMax'].every(function (k) { return isN(pbs[k]); })) pbs = null;
    st.promo = st.mode === 'at' && pm && typeof pm.win === 'boolean' && isN(pm.total) && pm.total >= 1 &&
      isN(pm.left) && pm.left >= 0 && pm.left <= pm.total && [1, 2, 3].indexOf(pm.enemy) >= 0 && isN(pm.bseed)
      ? { left: pm.left, total: pm.total, win: pm.win, bseed: pm.bseed, enemy: pm.enemy, bs: pbs } : null;
    // 先読みカウントダウン（通常時・前兆中だけ）
    var cd = obj(data.cd);
    st.cd = (st.mode === 'normal' || st.mode === 'zencho') && cd && [1, 2, 3, 4, 5].indexOf(cd.n) >= 0 ? { n: cd.n } : null;
    // mode に必要な中身がなければ normal に戻す
    var need = { zencho: 'zencho', cz: 'cz', decide: 'decide', challenge: 'challenge', hikimodoshi: 'hiki' }[st.mode];
    if (need && !st[need]) { st.mode = 'normal'; st.stage = 'day'; }
    if (st.mode === 'challenge' && !Array.isArray(st.challenge.script)) { st.mode = 'normal'; st.stage = 'day'; st.challenge = null; }
    return st;
  }

  // slot_state の旧列用（引き戻しゾーンも同じ AT の一部として 'at'。ホールの「AT中」表示に使う）
  function toLegacyRow(st) {
    return { mode: countsGain(st.mode) ? 'at' : 'normal', at_games_left: st.atLeft | 0, at_set: st.atSets | 0,
             at_gain: st.atGain | 0, since_hit: st.sinceHit | 0 };
  }

  return { betOf: betOf, spin: spin, settleStop: settleStop, lever: lever, initialState: initialState, publicState: publicState,
           pickSettings: pickSettings, fromData: fromData, toLegacyRow: toLegacyRow, RARE: RARE };
});
