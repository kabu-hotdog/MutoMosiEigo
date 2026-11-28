// スロットの抽選ロジック（純粋関数・DB も DOM も触らない）。
// サーバー(server/slot-routes.js)・ブラウザのデモモード(js/slot.js)・scripts/slot-sim.js が共用する。
// rng は [0,1) を返す関数。サーバーは crypto、シミュレーションは種付き乱数を渡す。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./slot-spec'));
  else root.SlotEngine = factory(root.SlotSpec);
})(typeof self !== 'undefined' ? self : this, function (SPEC) {
  var RARE = ['cherry', 'watermelon', 'chance'];

  function initialState() {
    return { mode: 'normal', atGamesLeft: 0, atSet: 0, atGain: 0, sinceHit: 0 };
  }

  // 小役を1つ引く。force が小役名ならそれを返す（rng は消費しない）
  function drawKoyaku(m, s, rng, force) {
    if (force && force !== 'at' && Object.prototype.hasOwnProperty.call(SPEC.PAYOUT, force)) return force;
    var r = rng();
    var table = [['replay', m.replay], ['bell', m.bell], ['cherry', m.cherry[s]],
                 ['watermelon', m.watermelon[s]], ['chance', m.chance[s]]];
    for (var i = 0; i < table.length; i++) {
      if (r < table[i][1]) return table[i][0];
      r -= table[i][1];
    }
    return 'miss';
  }

  // 1ゲーム回す。model = SPEC.MODELS[x]、setting = 1..6。state は書き換えず新しい state を返す。
  // force: 'at'（通常時に AT 当選）または小役名。演出確認用で、サーバーは管理者にだけ許す。
  // 戻り値 events: {type:'ceiling'} {type:'at_win'} {type:'uwanose',games} {type:'set_continue',set} {type:'at_end',sets,gain}
  function spin(model, setting, state, rng, force) {
    var s = setting - 1;
    var st = Object.assign({}, state);
    var events = [];
    var koyaku = drawKoyaku(model, s, rng, force);

    if (st.mode !== 'at') {
      var win = force === 'at' || rng() < model.atDirect[s];
      if (!win && RARE.indexOf(koyaku) >= 0) win = rng() < model.atOnRare[koyaku];
      st.sinceHit += 1;
      if (!win && st.sinceHit >= model.ceiling) { win = true; events.push({ type: 'ceiling' }); }
      if (win) {
        events.push({ type: 'at_win' });
        Object.assign(st, { mode: 'at', atGamesLeft: model.setGames, atSet: 1, atGain: 0, sinceHit: 0 });
      }
      return { koyaku: koyaku, payout: SPEC.PAYOUT[koyaku], state: st, events: events };
    }

    // AT 中: ベル・ハズレ枠は atBell の割合でベルにする（押し順ナビ）。小役を強制した時はそのまま
    if ((!force || force === 'at') && (koyaku === 'bell' || koyaku === 'miss')) koyaku = rng() < model.atBell ? 'bell' : 'miss';
    var payout = SPEC.PAYOUT[koyaku];
    st.atGain += payout - SPEC.BET;
    st.atGamesLeft -= 1;
    var u = model.uwanose[koyaku];
    if (u && rng() < u[0]) { st.atGamesLeft += u[1]; events.push({ type: 'uwanose', games: u[1] }); }
    if (st.atGamesLeft <= 0) {
      if (rng() < model.cont[s]) {
        st.atSet += 1;
        st.atGamesLeft = model.setGames;
        events.push({ type: 'set_continue', set: st.atSet });
      } else {
        events.push({ type: 'at_end', sets: st.atSet, gain: st.atGain });
        st = initialState();
      }
    }
    return { koyaku: koyaku, payout: payout, state: st, events: events };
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

  // DB の slot_state 行（snake_case）⇔ エンジンの state（camelCase）
  function fromRow(row) {
    if (!row) return initialState();
    return { mode: row.mode === 'at' ? 'at' : 'normal', atGamesLeft: row.at_games_left | 0, atSet: row.at_set | 0,
             atGain: row.at_gain | 0, sinceHit: row.since_hit | 0 };
  }
  function toRow(st) {
    return { mode: st.mode, at_games_left: st.atGamesLeft, at_set: st.atSet, at_gain: st.atGain, since_hit: st.sinceHit };
  }

  return { spin: spin, initialState: initialState, pickSettings: pickSettings, fromRow: fromRow, toRow: toRow, RARE: RARE };
});
