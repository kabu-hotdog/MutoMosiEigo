# スロット v2（メダル制・前兆/CZ/AT/継続チャレンジ・押し順ベル・5ライン）

仕様: docs/superpowers/specs/2026-11-29-slot-v2-game-design.md（v2）／ docs/superpowers/specs/2026-11-29-slot-design.md（v1・メダルや台構成など変わらない部分）
計画: docs/superpowers/plans/2026-11-29-slot-v2-game.md

## 通貨: メダル（users.medals）
- points / season_points とは別。ポイントには戻せない。
- 入手: POST /api/points で points が増えた量の 1/4（server/slot-routes.js addMedalsForPoints。best-effort でポイント加算を壊さない）、
  1日1回 +250（GET /api/slot/hall を開いた時・users.medal_bonus_day）、
  0枚救済（POST /api/slot/rescue・3枚未満なら100枚に・1日1回・users.medal_rescue_day）。
- メダルを変える新機能はサーバー側で users.medals を更新する（ヘッダーの points 表示とは無関係）。

## ゲームの流れ（エンジンの mode）
```
normal ─(AT/CZ当選・ガセ)→ zencho(前兆 8〜32G・バトルのある前兆はバトル 3〜20G＋前置き 3〜16G) ─決着→ cz(A 10G / B 6G) or decide or normal(ガセ)
cz ─成功→ decide ／ 失敗→ normal
decide(決定フェーズ A 6G / B 3G・毎ゲームかならず +1〜5G（極 +3〜8G、event uwanose small:true）＋まれに +10G・初期 下位 0G、極 decideBaseKiwami A 30G / B 15G・最後に延長 15%/極28% で +5G 1回) → at(AT本編・ナビ) → challenge(継続チャレンジ 残り常に10G・7を7個。7個で継続確定→残りはボーナスタイム: 超えた7×A8G/B4G を次の decide に上乗せ) ─10G後→ decide(atSets+1)
                                                       失敗 ─再チャレンジ(約15%・1回だけ・開始時に決定)→ challenge(メーター0・10G)
                                                       └失敗→ hikimodoshi
hikimodoshi(引き戻しゾーン A 10G / B 5G・ナビなし・約15%・成否は開始時に決定) ─成功→ decide(同じ AT の続き: atSets+1・atGain 引き継ぎ・極は解除)
                                                                           └失敗(最後のゲーム)→ normal（at_end）
下位 AT は「負けを取り戻す役」（平均獲得 ≈ AT 1回あたりの通常時の負けの 設定1 約0.56倍 → 設定6 約0.9倍: A 約240→270 / B 約90→100）、極は「増やす役」（極の継続率は どの設定でも 70% 以上: A 70%→78% / B 70%→72%、獲得 A 約1360→1640 / B 約650→770）。設定差は主に AT 突入率と極への昇格。極への昇格: 継続ごと kiwamiOnContinue（A 約6.4〜6.8% / B 11.5%→5.8%）・逆転 8%・チャンス目・フリーズ（A 2% / B 6.5%）。B の決定フェーズ延長は 30%（極 15%）。通常時・前兆中の押し順ベルで突然ナビ（cue.surpriseNavi・本物の前兆 15% / それ以外 2%）。at_end.everKiwami = 一連で一度でも極。
AT 中（decide/at/challenge）に atGain >= 2400 → ENDING の演出だけ（一連の AT で1回・state.endingShown。AT は続く・at_end.ending = 一連の AT で ENDING を見せたか。2026-11-30 ユーザー決定・機械割の再調整なし: A 設定1 約98.8%〜設定6 約120%、B はほぼ変わらず）。天井（A 1200G / B 600G・2026-11-30 に 1000/500 から深く）は前兆なしで decide へ。天井の AT は ceilingKiwami 50% で極（rng・kiwami_up reason ceiling・告知は「天井到達！ 極 AT確定！！」＋極の大演出）。機械割はほぼ変わらない（±0.2%）。
```
- kiwami（極＝上位AT）: 逆転継続で15%／AT本編のチャンス目で3〜4.5%（昇格バトルで見せる・下記）／AT 当選時のフリーズ 1/50。その AT が終わるまで継続率アップ・初期G2倍・上乗せ優遇。
- AT 終了時の設定示唆: endScreen（default/odd/even/ge2/gold/rainbow）とトロフィー（bronze=2以上/silver=3/gold=4/kirin=5/rainbow=6）。設定に合わないものは出さない（js/slot-suggest.js）。

## 小役・押し順ベル・5ライン
- 5ライン（中・上・下・斜め↘・斜め↗）。チェリーは左リール3段のどこか。
- 押し順ベル（通常時・前兆・CZ は `bell` = A 約1/2.2・B 1/2。AT 中＝decide/at/challenge は `atBell` = A 1/1.6・B 1/1.76、極なら `atBellKiwami` = A 1/1.31・B 1/1.43 でその分ハズレが減る。AT 純増 A 約2.5・B 約2.3枚/G、極 A 約3.6・B 約3.3枚/G。引き戻しゾーンは通常時と同じ `bell`）: 正解の順列は6通りから抽選。正解8枚・外れ1枚。
  ナビは decide/at/challenge だけ。通常時・前兆・CZ は自力（1/6）。
- 2段階 API: spin で抽選（払い出し保留・`pendingStop: true`）→ 3本止めた後に stop で精算。
  stop を呼ばずに次の spin が来たら（ページを閉じた等）、Engine.lever が「外れ（1枚）」で精算してから回す（`settledPayout` / `settledEvents`）。

## ファイル
- js/slot-spec.js … 確率表（UMD）。変えたら `npm run sim` で目標内か確認する（範囲外なら exit 1）。
- js/slot-engine.js … 純粋関数: `spin` / `settleStop` / `lever`（未精算の精算＋spin）/ `publicState` / `initialState` / `pickSettings` / `fromData` / `toLegacyRow`。サーバー・デモ・sim で共用。
- js/slot-script.js … 前兆の台本（長さ・ステージ移行・バトル・行き先）と継続チャレンジの7の台本。
- js/slot-suggest.js … 終了画面とトロフィーの抽選。
- js/slot-reels.js … 5ラインの停止形。`judge(stops)`、`stopsFor(koyaku, rng, {sevens, sevenLine})`、`bellStops`、
  `bellNext(fixed, reel, rng, {sevens})`（押し順ベルを好きな順で止めるため、1本止めるたびに位置を決める。最後の1本は `{hit, miss}`。全 sevens・全押し順で解があることをテスト済み）。
- js/slot-scenario.js … 演出シナリオ（純粋）。cue.heat などからタイミングごとの演出ステップを組み立てる。
- js/slot-stage.js ＋ js/slot-stage-at.js ＋ js/slot-stage-fx.js（第3弾）… 演出の部品（DOM・CSS は styles/slot-stage.css）。`SlotStage.play(step)`。`SlotStage.on('step'|'reset', fn)` で再生ごと・ゲームごとの付け足し（筐体ランプ）。
- js/slot-audio.js … 音（sounds/manifest.json ＋合成音・初期ミュート・BGM）。
- js/slot-view.js … 液晶（mode ごと）・ナビ ①②③・7メーター・揃ったラインの光・数字のカウント（`countTo`）・AT 終了画面（window.SlotView）。演出の部品は slot-stage。
- js/slot.js … 制御（通信・リール・押し順・オート・演出の順番）。slot.html の script 順: api, nav, app-shell, util, slot-spec, slot-script, slot-suggest, slot-battle, slot-engine, slot-reels, slot-scenario, slot-audio, slot-view, slot-stage, slot-stage-at, …, slot-live, slot。
- server/slot-routes.js … テーブル定義 initSlotDB（server.js の initDB から呼ぶ）と API。
- server/slot-live.js … いま打っている人の要約 `liveSummary(row, state)`（公開 state からだけ）・差枚 `applyNet`/`spinNet`・Realtime の合図 `ping`（test/slot-live.test.js）。
- js/slot-live.js … 台の画面の「いま打っている人」パネル（window.SlotLive.start/stop。slot.js の enterMachine から。デモは出さない）。

## DB
- slot_settings(day, machine_id) → setting。その日最初の spin で 8 台分を生成（cron なし）。day = bonusDay()（JST 5:00 区切り）。最低1台は設定4以上。
- slot_stats(day, machine_id) … 全員合計の games・at_count・cz_count・kiwami_count・小役回数（推理材料。設定は公開しない）。
- slot_state(user_id, machine_id) … `data JSONB` にエンジンの state 全体（台本・押し順の正解など秘密を含む）。旧列（mode など）は互換用に更新を続ける（AT 系なら 'at'）。data が null の旧行は旧列から作る。
- slot_state.net … この台の「今回」の差枚（払い出し − 実際の BET。リプレイの無料ゲームは 0、spin で精算した前のベルの払い出しも入れる。メダルのボーナス・救済・勉強は入れない）。spin のとき、前回の last_spin_at が null か 3 分（`SESSION_GAP_SEC` = 180）以上前なら 0 から（そのとき spin で精算した前の回のベルは前の回の分なので入れない）。stop はリセットしない。index `slot_state_last_spin_idx (last_spin_at)`。
- slot_feed … AT 終了時に gain>=300・sets>=5・ENDING・極のどれかなら1行（kiwami / ending 列付き）。

## API（すべて auth・サイトロック中は 423）
- GET /api/slot/hall → `{ medals, dailyBonus, rescueAvailable, machines[{id, model, stats}], myState[{machineId, state(public)}], feed, ranking }`
- POST /api/slot/spin `{machineId, force?}` → `{ koyaku, payout, bet(3 か 0・リプレイの次は 0), freeNext(このゲームがリプレイ＝次の1回転が無料), pendingStop, navi, cue, events, medals, state(public), stats, settledPayout, settledEvents }`
  - 1 トランザクション（users FOR UPDATE → slot_state FOR UPDATE → 設定確保 → lever → 保存）。0.4秒未満の連続は 429（DB の時計）。メダル不足は精算前のメダルで判定（400 no_medals）。
- POST /api/slot/stop `{machineId, order:[i,j,k]}` → `{ payout, correct, order(正解), medals, events, state, stats }`。保留がなければ 400 `no_pending`。連打判定なし。
- POST /api/slot/rescue
- hall の myState[] に `net`（3 分以上空いていれば 0）・`ago`（前回 spin からの秒・null）、spin / stop の応答に `net`（保存した差枚）。画面の「今回」（js/slot.js sessionGain）はこれと同じ値: 台に入ったとき myState.net、reconcile（メダルの合わせ込みと同じ所）で `serverNet − 飛んでいる +N`、レバーで前回 spin から 3 分超なら 0 に。デモは net が無いので従来どおり画面だけで数える。
- GET /api/slot/live → `{ players:[{ userId, username, avatar, machineId, model, status:'normal'|'cz'|'at'|'challenge'|'bonus'|'hiki', kiwami, sets, gain, sinceHit, sevens, net, ago, stage?(通常時だけ day|evening|night|zencho = 本人の液晶) }] }`。last_spin_at が 3 分以内・自分以外・新しい順・30 行まで（(人, 台) ごと）。`Engine.publicState` からだけ作る（前兆は normal・decide は at・ボーナスタイムは bonus。台本・押し順・CZ/引き戻しの成否・昇格バトル・カウントダウンは出さない。テストで確認）。
- **後告知の間は一覧も当たる前の見た目**: 告知のタイミング（stop3 35 / nextLever 50 / battle 15）の乱数はサーバーが毎 spin `cue.annRoll = cryptoRng()`（当たりの有無に関係なく毎ゲーム）を引き、シナリオ（announceWin）はそれを使う（無ければ rng = デモ）。サーバーは spin の応答で画面と同じ `Scenario.build(Scenario.context(res, publicState(cur)))` を回し、`announce === 'nextLever' && next あり` なら `slot_state.live`（JSONB）に画面と同じ見た目（通常時なら回す前の state に stage 'day'・sinceHit+1、それ以外は新しい state）を入れる（`Live.heldAfterSpin`）。stop は live を変えない、次の spin で消える（または新しい後告知）。liveSummary は live があればそれを要約。判定は annRoll だけで決まり build の rng によらない（テスト）。「今回」の差枚は画面のバーも隠さない（払い出しは見えている小役どおり）ので一覧もそのまま。なお台データ（hall の machines.stats.at_count）は全員に即時に数えられる（既存の仕様）。
- **Realtime の合図**: ゲームが精算まで終わったら（stop の最後、spin は前のベルを精算したか押し順ベルの途中でないとき）、COMMIT の後に `POST ${SUPABASE_URL}/realtime/v1/api/broadcast`（apikey と Bearer に anon key・`{messages:[{topic:'slot-live', event:'changed', payload:{m:台}, private:false}]}`）。中身は台番号だけ。1 プロセス 1 秒に 1 回（間の分は最後に 1 回）、400ms で打ち切り、失敗は握りつぶす（応答は壊さない）。SUPABASE_URL / SUPABASE_ANON_KEY は env で上書き可（既定は js/api.js と同じ公開値）。node --test 中（NODE_TEST_CONTEXT）と SLOT_LIVE_PING=0 では送らない。Vercel では関数が応答後に止まるので trailing の 1 回は届かないことがある（画面の 30 秒ごとの取り直しで追いつく）。2026-11-30 にこのプロジェクトで公開 Broadcast（anon key・REST → supabase-js の購読）が届くことを確認済み。
- **画面（js/slot-live.js）**: すぐ GET /api/slot/live → `api.sb().channel('slot-live').on('broadcast',{event:'changed'})`。合図で 500ms まとめて取り直す（同時に 1 本）。5 秒で SUBSCRIBED にならない・CHANNEL_ERROR/TIMED_OUT/CLOSED なら 3 秒ポーリング（後で SUBSCRIBED になれば止める）。30 秒ごとの取り直しは常に。document.hidden の間はチャンネルを外してタイマーも止める。pagehide で stop、bfcache 復帰で再開。1000px 以上は台の右の列（#machine を 3 列 grid・台は 440px のまま）、狭い画面は台の下の横スクロール。行は (人,台) を key に要素を使い回し（骨組みは 1 回だけ作り、数字は `.lv-num[data-k]` をその場で更新。状態の形 = status＋極が変わったときだけ状態の行を作り直す。並びが違うときだけ insertBefore）、AT/極になった瞬間だけ `.lv-flash`（::after の opacity 0.8s×2）。数字（今回・ハマり G・セット数・AT 獲得・7 の数。ago は除く）が変わったら rAF で 0.4〜0.8 秒 ease-out に数え（差が大きいほど少し長い・1 ずつ刻まない）、増えたら緑・減ったら赤の短い光（`.lv-up`/`.lv-down` の ::after opacity 0.7s）。新しい行は `.lv-enter`、消える行は `.lv-leave`（0.3s・末尾に移して消す）。最初の描画とタブが見えるようになった直後（resume）は数えずに値をそのまま出す。reduced-motion ではすべて無し。名前は esc(tu())。`api.sb()`（js/api.js）は共有の `window.__mutoSb` を返す。
- **public state**（`Engine.publicState`）: 前兆は mode を 'normal' に見せ zencho を消す（画面は `state.stage === 'zencho'` と `cue.battle` で前兆を出す）。challenge は `{left, got}` だけ（ボーナスタイム中は `{left, got, bonus:true}`）。hiki（引き戻しゾーン）は `{left}` だけ（成否 win/winLeft は消す）。pending.order はナビありの時だけ。
- **液晶ステージ（昼・夕・夜）は示唆**: 通常時・前兆中（前兆ステージ前）に毎ゲーム fxRng で 1段上がる / 昼に戻る を引く（`SPEC.STAGE_MOVE`: 本物の前兆＝行き先 AT/CZ 中は up 12%・down 1%、それ以外は up 3%・down 4%）。夜ほど本物の前兆が多い（設定1で 本物の前兆の割合 A 昼4%・夕11%・夜20%、B 昼10%・夕24%・夜42%）。天井の 80% 超は夜固定、AT 開始・CZ 終了・ガセ前兆の決着で昼に戻る。結果には影響しない（fxRng）。
- **cue**: `{ surpriseNavi(通常時の突然ナビ), naviHidden(AT 中のナビ消失・どの押し順でも 8 枚 = pending.autoHit・上乗せのサイン), stage, stageChange('up'|'down'|null・ステージが変わったゲーム), battle(前兆バトルの何ゲーム目か 1..n・長さ n=3〜20 は決着まで出さない), battleFinal(決着ゲームだけ true), battleTurn(下の「バトルの cue」・SlotBattle の展開), sevens(このゲームの7の数), sevenLine(7-7-7 をラインに), reveal('at'|'cz'|'fake'|'cz_win'|'cz_lose'|'continue'|'end'|'ending'|'hiki_win'|'hiki_lose'|'retry'|'extend'), heat(0〜5), enemy(1〜3・バトル), bg(1〜5・継続チャレンジ開始), push(決着ゲームの PUSH の色) }`
- **昇格バトル**（AT 本編 mode 'at' のチャンス目・極でない・バトル中でない）: 勝敗（= 極になるか・kiwamiOnChance）と長さ L（5〜20G・中央値約10G・残り G 以下）はチャンス目のゲームで rng で決め（極になるゲームが結果の一部なので）、敵（勝つほど弱い）と展開の種は fxRng。秘密は `state.promo = {left,total,win,enemy,bseed,bs}`（publicState では消す・fromData で検査）。チャンス目のゲームは `cue.promoStart: true`（攻防なし）、次のゲームから L G は `cue.promoBattle: true`・`cue.battle`（1..L）・`cue.enemy`・`cue.battleTurn`、決着ゲームだけ `cue.battleFinal` で KO → 勝ち `kiwami_up{reason:'battle'}`、負け `promo_lose`。AT 本編は普通に続く（ナビ・atLeft 減算・上乗せ）。残り 3G 未満ならチャンス目のゲームで 1G の決戦（promoStart なし・battle 1・battleFinal）。AT 本編が先に尽きたらそのゲームで決着（継続チャレンジの抽選の前に極が決まる）。エンディングで途中終了したら攻防は出さない。バトル中のチャンス目は仲間の参戦専用（上乗せ・極昇格・新しいバトルの抽選なし）。熱さの真実 = 勝敗。
- **バトル（エンジン・js/slot-battle.js）**（2026-11-29 拡張・spec §14）:
  - 長さ: 前兆バトルは `Script.zenchoScript` が rng で決める `zencho.battleLen`（3〜20G・`Script.BATTLE_LEN` の重みで中央値約10G・15G 以上が約2割）。前兆の長さ = battleLen ＋前置き 3〜16G（最低 8G・平均約 20G でバトルなしと同じ）、前兆ステージはバトルが始まるまでに入る（stageAt >= battleLen-1）。battleLen がない古い前兆は最初のゲームで rng で引く（残り G 以下）。昇格バトルは `Script.battleLength(rng, 5)`（5〜20G）を AT 残り以下に（残り 3G 未満は 1G 決戦のまま）。敵と展開の種（bseed）はバトルの最初のゲームで fxRng を 1 回。
  - バトル中のチャンス目: `MODELS.*.battleChanceMult = 8`（前兆バトル・昇格バトルのゲームだけ。ハズレから）。バトルのゲームかは小役を引く前に rng だけで決まっている（fxRng に左右されない）。バトル中のチャンス目は仲間が 1 人駆けつけ（3 人未満なら）→ 連携攻撃のみ。払い出しは 1 のまま・前兆中の AT/CZ 抽選も AT 中の上乗せ・極昇格・新しいバトルもない。出玉への影響は sim の誤差程度（複数 seed で確認）。もともと目標の端にあった設定 1/6 を少しだけ内側へ: A atDirect[0] 1/1300→1/1500・kiwamiOnContinue[5] 0.068→0.064、B atDirect[5] 1/110→1/113・kiwamiOnContinue 0.095/0.095/…/0.062 → 0.105/0.115/…/0.058。
  - 計画（波）: 最初の turn で「決着ゲームの手前の HP の目安」（負ける側 18〜50%・勝つ側 22〜67%）とゲームごとの重み（序盤 0.4・中盤 1・終盤 1.5 × ばらつき、中盤に片方だけ大きく減る「振れ」が 1+floor(n/6) 回）を作り、毎ゲーム「目安までの残り × 重み / 残りの重み」を狙う基本攻撃力でこのゲームだけ乱数で回して棄却サンプリング（双方 12% より上・何か減る・決着の手前は負ける側 55% 以下）。先を最後まで回さないので 20G でも 1 バトル数 ms。決着ゲームは終盤並みの攻防の後に after の一撃（乱数・残り HP 以上が出るまで引き直し）。
  - 仲間: 開始時（勝つ 14%・負ける 8%）・チャンス目で必ず・それ以外にまれに途中参戦（勝つ 3%・負ける 1%/G）。最大 3 人・最後まで残る。タイプ combo/magic/counter。第1停止・ベルの攻撃は 30% で仲間が代わり（タイプの形で）、反撃タイプがいれば第2停止の敵の攻撃を 25% で跳ね返す（who 'ally'・kind 'counter'）。
  - 必殺技ゲージ: こちら側の攻撃が当たるたびに +8〜16（勝つ ×1.15・負ける ×0.9）、100 に届く攻撃が `special`（大技／魔法・反撃・連携は 1.6 倍）で 0 に戻る。
  - 敵の溜め: 2 ゲーム目以降に勝つ 7%・負ける 13%（連続なし）で `enemyCharge`。次のゲームの第3停止で大技（kind 'charge'・`charge:true`）: リプレイ = 回避（dodge）・チェリー = 跳ね返す（counter）・ハズレ = 受ける・ベル/スイカ/チャンス目 = 受けてから小役の攻撃。
  - **バトルの cue**（`cue.battleTurn`・毎バトルゲーム）: `{ exchanges:{stop1:[ex],stop2:[ex],stop3:[ex]}, after:[ex]（決着ゲームの KO だけ）, hp:{me,meMax,en,enMax}（このゲームの後）, allies:[{slot,style}]（このゲームの後にいる仲間・slot = 0..2 の参戦順。アバターは画面が速報/ランキングから slot で選ぶ）, joins:[{slot,style,at:'start'|'stop1'|'stop2'|'stop3'}]（このゲームで加わった仲間・at の停止の攻防の前に登場）, gauge:0〜99（このゲームの後）, enemyCharge:bool（このゲームで敵が溜めた → 次のゲームに大技）, combo:数（このゲームの後のこちらの連続ヒット数・敵の攻撃が当たると 0）, phase:'early'(1〜3G目)|'mid'(4〜9)|'late'(10〜)（消化ゲーム数だけ・残りは出さない） }`。ex = `{ who:'me'|'enemy'|'ally', kind:'hit'|'combo'|'crit'|'dodge'|'guard'|'phantom'|'counter'|'magic'|'ally'|'charge', hits:[n...], dealt, hp:{me,en}, element?(magic), ally?:true, allyIndex?(who 'ally'・allies の添字), special?:true, link?:true（チャンス目の連携攻撃: 仲間全員の kind 'ally' → こちらの kind 'hit'）, charge?:true（溜め攻撃とその回避/反撃）, combo?（こちら側の攻撃の後の連続ヒット数） }`。長さ・残り・勝敗・計画（total/fMe/wMe…）は cue にも publicState にも出さない。
- **先読みカウントダウン**（見た目だけ・fxRng）: `cue.countdown` = N..0（毎ゲーム 1 ずつ減る。0 のゲームも出す）。本物の前兆（行き先 at/cz）で残り G が 3/4/5 のゲームに `SlotSpec.COUNTDOWN.hit`（12% / 6% / 4%）で N = 残り G で始まる → 0 は前兆の決着ゲーム（reveal）。通常時は 1G あたり `COUNTDOWN.miss` 0.8% で N（3 が 70%・4 が 20%・5 が 10%）のガセ（0 は普通のゲーム）。ガセ前兆の中・決着のゲームでは始めない。AT/CZ などに移ったら 0 に届かなくても消える。秘密 `state.cd = {n}` は publicState で消す（fromData で n 1〜5・通常時/前兆中だけ）。0 で何が起きるかは出さない（画面は中立の光、当たりは既存の告知で分かる）。画面（js/slot-stage-fx4.js `countdown`・styles/slot-stage.css `.cdbig`/`.cdown`/`.cdwave`）: レバーで数字が液晶の真ん中に大きく出て（約1秒・n 倍速）左の真ん中のバッジへ飛ぶ。色は 5/4 白〜黄・3 黄・2 橙・1 赤（減るほど光と鼓動が強く速い）、音は `countdown`（{n} で高く大きく）。0 は白い光＋「0」がはじけて衝撃波の輪、音 `countdown_zero`、バッジは消える。要素は x.mk で作らない（止めボタンで消されない）。レバーの演出の最初（カットイン・フリーズ・バトルの画面より先）で、大きい数字の約1秒は停止できない（block）。
- **events**: cz_start / at_start{kiwami,freeze,ceiling} / uwanose{games,phase} / decide_end / challenge_start / seven{count,got} / continue{reversal,kiwami} / kiwami_up{reason: freeze|battle|reversal|continue} / promo_lose（昇格バトルの負け） / ending / at_end{sets,gain,kiwami,ending,endScreen,trophy}
- force（管理者だけ・1回で画面がリセット）: `at` / `cz` / `zencho_at` / `zencho_fake` / `kiwami` / `reversal`（AT 中に受けて次の継続チャレンジを逆転継続に）/ `hiki`（次の AT 終了を成功確定の引き戻しゾーンに）/ `retry`（次の継続チャレンジ失敗を再チャレンジに）/ `extend`（次の決定フェーズを延長）/ 小役名（replay/bell/cherry/watermelon/chance/miss）。

## 画面の注意
- `appshell:auth` は `appShell.mount()` の中で同期に発火することがあるので、リスナーは mount より前に登録する（`if (appShell.user) start()` も）。
- pullLever は gen（世代番号）を覚え、await の後で変わっていたら結果を捨てる。try/finally で busy を戻す。429 の再試行はオート中だけ。
- 押し順ベル: ナビどおりに押したら最後のリールは hit をすぐ表示して +8 を先に加算（/stop は待ってから次のゲームへ・違えば直す）。それ以外は最後のリールを回したまま /stop を待つ。外れても正解の押し順は見せない（ユーザーの決定。/stop の応答の order は使わない）。
- 液晶の新しい state とメダル表示は演出の後に更新する（告知のネタバレ防止）。AT 終了画面はクリック、または開いて 600ms 後の Space/Enter/Esc で閉じる。
- ヘッダー格納（appShell.dock）時は #bar-stats だけ省略表示（title に全文）。
- デモ（`?demo=1`）: Engine.lever / settleStop でサーバーと同じ形の応答を作る。sessionStorage の key は `slot_demo_v2`（読み書きは try/catch）。

## 演出と音（第2弾）
仕様: docs/superpowers/specs/2026-11-29-slot-v2-effects-design.md ／ 計画: docs/superpowers/plans/2026-11-29-slot-v2-effects.md。ゲームの結果は変えず、見せ方だけ。

### 熱さ（期待度）
- 色の序列は全演出で共通: `0 白 < 1 青 < 2 緑 < 3 赤 < 4 金 < 5 虹`。虹は確定（当たりのときだけ。単体テストで保証）、金は激アツ（外れでもまれ）。
- エンジンが「真実」（前兆の行き先・CZ の成否・上乗せの大きさ・継続か）を知った上で引き、`cue.heat` に入れる。表は `SlotSpec.HEAT`（場面ごとに hit / miss の重み。決定フェーズは上乗せ G 数ごと）。
- `cue.enemy`（前兆バトルの敵の強さ 1 弱〜3 強。勝つほど弱い敵）、`cue.bg`（継続チャレンジ開始画面の色）、`cue.push`（前兆の決着・CZ/継続チャレンジ最終ゲームの PUSH の色 = heat）。
- 熱さの抽選は `fxRng`（`lever(..., force, fxRng)`）で、結果の乱数（rng）は消費しない。払い出し・遷移・機械割に影響しない。

### シナリオ（js/slot-scenario.js・純粋・テスト付き）
- `build(SlotScenario.context(res, before), rng)` → `{ lever, stop1, stop2, stop3, after, next, announce, theme }`。`next` は次ゲームのレバーで見せる分（後告知・`announce: 'nextLever'`）。
- **停止を妨げない**: 各ステップに `block`。lever / stop1〜3 で待たせる（block）のは `SlotScenario.BLOCK_REEL`（`reelDelay`・`reelHold`・`freeze`・`cutin`・`sevenRoulette`・`stageChange`、大事な演出の `phoneNotif`・`treasure`（第3停止で開くときは最後のリールを開き終わるまで止めない）・`countdown`（真ん中の大きい数字の約1秒だけ・隅のバッジは止めない））。ほかは停止と並行。オートも待つ。`after` / `next` は順番に見せる（counter・leverSound 以外は block）。
- 発展: 低い色から始まり停止ごとに上がる（カットイン 1→2→3 回・ステップアップ）。停止ごとの発展は頂点が赤以上だけ。緑以下はレバーで軽いもの 1 つ。途中止まり・後半発展・復活（当たりのときだけ）もある。
- PUSH は全停止後だけ・赤以上のアツいとき（決着の PUSH は `decisive: true`）。AT 中は上乗せ・昇格・レア役のときだけ演出（ベル揃いでは出さない）。継続チャレンジは 7 の演出が中心。
- 告知のタイミング（当選時）: 第3停止後 60% / 次ゲームのレバー 25% / バトルの決着 15%。
- **7 集め（継続チャレンジ）の演出**（7 に関係するものだけ）: 7予告ルーレット（レバー・約65%。このゲームの 7 の数。決着が見えるゲームは「？」、普段も 2 割「？」。ガセは多めに止まってから「…」で本当の数に直すだけ）、7テンパイ（止まったリールに 7 が見えたら枠が光り 7 の影）、集めた 7 の色 = 熱さ（虹はこのゲームで継続するときだけ。メーターのマスも同じ色で残る）、DOUBLE / TRIPLE 7、5・6 個でメーターの鼓動（`heartbeat` の合成音）、7の雨（レバー = 7 が来る合図・第3停止 = 熱さ 3 以上で 0 個のゲームの「まだまだ！」・どちらも止められない）、ラスト1G（4 個以下は「7-7-7で大逆転!?」とリールに 7 の影、5 個以上は「あと N 個！」）。
- **HP バトル**（画面側の旧メモ。エンジン側の現行仕様は上の「バトル（エンジン）」）（前兆の最後の 4G・`cue.battle` 1〜4）: 液晶に自分と敵の HP バー（敵の強さ `cue.enemy` で最大 HP 60/100/140・攻撃力）。停止ごとに 1 回の攻防（止まらない）: 第1 = こちらの攻撃、第2 = 敵の攻撃、第3 = 小役しだい（レア役 = 会心、リプレイ = 回避、ベル = こちらの攻撃、ハズレ = 敵の攻撃）。熱いほど与ダメージ大・被ダメージ小。1〜3 ゲーム目はどちらも 0 にしない（床 35/25/15%）。決着（4 ゲーム目）は全停止後（決着の PUSH があれば押した後）に勝ち = 敵 0、負け = こちら 0。ときどき「瀕死からの逆転」「あと一撃届かず」。HP はゲームをまたぐので `ctx.battleHp` → `out.battleHp` で受け渡し、画面が sessionStorage（`slot_battle_<user>_<台>`・後告知の保存にも）に台ごとに持つ。ステップの種類は `hp`（`target`・`kind`・`dmg`・`from`・`to`）と `battle` finish の `from`/`to`。
- **バトルの画面（仕様 §14・2026-11-29）**: シナリオは js/slot-scenario-battle.js（`decorate(plan, ctx, rng, promo)`・テスト test/slot-scenario-battle.test.js）。新しいステップは作らず、レバーの `battle` ステップ（バトルのゲームではレバーの最初）と `hp` ステップに印を足す。レバー: `party`（このゲームの前からいる仲間）・`joinsStart`・`gauge`/`gN`/`gSp`（ゲージの途中の値は画面が前のゲームの値から作る）・`field`（= cue の phase）・`wave`（0〜3: 序盤0/中盤1/終盤2、どちらかが 2 割以上減る・駆けつけ・必殺技で +1）・`charged`・`bgmCut`。hp: `join`（at の停止の最初の攻防の前に駆けつけ・叫び）・`ally {slot, style}`・`special`・`link`・`charge`・`combo`・`gi`・`chargeWarn`（enemyCharge のゲームの最後の攻防・決着のゲームは出さない）・`cheer`（仲間がいるゲームの 45%・短い掛け声）。
  - 画面は js/slot-stage-battle.js（slot-stage.js の HP バトルに `_.setBattleFx` で差し込む: lever / pre / post / actor / text / noEffect / bars / finish / end）と styles/slot-stage.css の「バトル専用の演出」。パーティ（自分の HP バーの横・枠の色 = タイプ）・SP ゲージ（HP バーの上）・コンボ（右の「N HIT!」）・ピンチ（`.bpinch` + 心音）は `.hpw` の中でゲームをまたいで残り、戦場 `.bfield` は `#lcd` の直下（z-index:-1・`#lcd{isolation:isolate}`）。仲間のアバターは slot.js の `allyInfo(slot)`（速報・ランキングの他人から重ならないように・バトルごとに選び直し）。仲間の攻撃はパーティのアバターから（連続攻撃 = 突進を重ねる・魔法 = 魔法陣と弾・カウンター = こちらの前に飛び出して受け止め跳ね返す・連携 = 全員）。
  - 前兆バトルは BGM `bgm_battle`（合成・`SlotAudio.bgmIntensity(wave)` で速さと重なる音が増える・決着のゲームの後の updateBgm で戻る。昇格バトルは AT の曲のまま）。BGM の消失は `SlotAudio.bgmCut(ms)`。音 `ally_join`・`special_move`・`charge_warn`・`charge_hit`・`no_effect`。
  - 違和感（1 ゲームに 1 つまで・出る割合 `ODD_P` 熱さ 0〜5 = 0.6%/1%/2.5%/12%/35%/50%）: 効かない攻撃 `noEffect`（dealt 0 の guard/phantom の敵の攻防だけ・当たったように見せて 0）・ゲージ暴走 `surge`・ダウンからの復帰 `down`（第2停止の敵の攻撃）・敵のおびえ `fear`（後ずさり・セリフ「……」）・BGM の消失 `bgmCut`。確定 `rainbowHp` / `qqq`（「???」ダメージ）は熱さ 5 = 勝つ前兆バトルだけ（40%）・昇格バトルには出さない。HP の数字は常にサーバーの値。
  - 全停止後: 最後の停止の攻防はすぐ全部順番待ちに入れ（slot.js lockAfterStop）、`hpDone(15000)` で見せ終わるまで待つ。

### 部品（js/slot-stage.js・js/slot-stage-at.js・styles/slot-stage.css）
- `SlotStage.play(step)`（待つ）/ `playAll(steps)` / `background(steps)`（待たずに裏で順番に再生。次の background が来たら前のものを打ち切り、作った要素を消す）/ `cancelBg()` / `bgDone(ms)` / `reset()`（ゲームごとの残りものを片付ける）。
- ハンドラは `(step, x)` を受け、要素は `x.mk`、待ちは `x.sleep`（打ち切られたら続きを実行しない）。`SlotStage.register(type, fn)` で追加。
- 部品: テロップ・セリフ・カットイン（ライバル = 速報・ランキングの他人のアバター）・ステップアップ・フラッシュ・色変化・レバー音・リール演出（遅れ・消灯・止まらない）・レア役の違和感・PUSH（単押し・長押しゲージ・連打メーター。オート / 倍速は自動で押す。Space / Enter でも押せる）・バトル・復活・暗転・キュイン・フリーズ（リール逆回転）・虹・ナビ・上乗せの玉 → +NG（xs〜max）・カウンター・決定フェーズの合計・極昇格・継続チャレンジ開始・7 の飛翔（リールの 7 からメーターの自分のマスへ 1 個ずつ）・あと○個・ラスト1G・逆転 777・失敗・CZ の帯・ENDING。
- アニメーションの長さは `calc(ms / var(--slot-speed, 1))`、JS の待ちは `ms / window.slotSpeed`（n 倍速）。

### 画面の流れ（js/slot.js）
- レバー: リールと音はすぐ。応答が来たら後告知（前ゲームの `next`）→ lever の block を待つ → ほかは background。
- 停止: リールはすぐ止まる（block のステップがあるときだけ見せ終わるまで止まらない）。そのタイミングのステップは background。
- 全停止後（押し順ベルは /stop の後）: 裏の演出を見せ終わってから `after` を順番に。液晶の新しい state・メダルはその後。
- 後告知の間は、液晶・台データ（AT 回数など）・ホールの「AT中」バッジを当たる前の見た目にする。sessionStorage（`slot_hidden_<user>_<台>`）に保存し、ホールへ戻っても隠したまま。本当の state が変わっていたら捨てる。メダル不足で回せなくても告知はする。
- 数字（メダル・今回・残りG・合計G・AT の獲得・ホールのメダル）は 2 以上変わると 1 ずつ動く（`SlotView.countTo`。約50ms/コマ・合計 約1.5秒まで・差が 150 超なら複数ずつ）。メダルが増えるときは 1 枚ごとに `payout_tick`。
- **残りG の数え方**（AT・CZ・引き戻し・継続チャレンジ・ボーナスタイムで同じ）: ゲーム中はそのゲームを含めた残り（最後のゲームは「残り1G」）、全停止後に 1 減らす。継続チャレンジは slot-scenario.js の sceneChallenge / sceneBonus がレバーに counter（gamesLeft = 前の残り）、after の最初に counter（gamesLeft = 残り − 1）を置く（2026-12-04 変更。以前はレバーで減らしていたのでラスト1G の間が「残り0G」だった）。
- 情報は 1 か所だけ: ラベル = 場面名と SET、中央 = 場面の一番大事な数（通常 = ハマりG、CZ = 残りG、決定 = 合計G、AT = 残りG）、下段 = 2 番目（決定・チャレンジの残りG、AT の獲得）、7 の数はメーターだけ、ナビはリールの上の ①②③ だけ、バーはメダル・今回・台データだけ。

### 第3弾（js/slot-stage-fx.js・シナリオは test/slot-scenario-fx3.test.js）
- **引き戻しゾーン**（mode 'hikimodoshi'）: 液晶 `m-hikimodoshi`（残りG・獲得）＋帯 `hikiBand`（最後は LAST）。抽選ゾーンなので予告あり（`RATE.hikimodoshi`）・決着の PUSH は赤以上。成功（reveal hiki_win・winOf に含む）→ その場で「引き戻し！」の虹 → 決定フェーズ。失敗（hiki_lose）→ fail「引き戻しならず……」→ AT 終了画面（at_end）。
- **再チャレンジ**（reveal 'retry' / challenge_retry・winOf に含む）: `retry`（「あと N 個…」→ 割れて「もう一回！！」・メーターを 0 に `SlotView.resetMeter`）→ `challengeStart`。
- **延長**（decide_extend）: after に `extend`「延長！ +5G」。
- **ボーナスタイム**（継続後の残りG・public challenge.bonus）: 継続のゲームは虹の後に `bonusStart`（継続確定！ BONUS TIME・最後のゲームで集めきったときは出さない）。ボーナス中は PUSH・予告なし（navi・counter・7テンパイだけ）、seven_bonus ごとに `bonusSeven`（7 が液晶下段のボーナスカウンターへ飛んで「+NG」）、challenge_bonus_end で `bonusEnd`（ボーナス +NNG）。液晶は BONUS TIME（満タンで光るメーター・`+NG` = (got-7)×sevenOverflowGames）。決定フェーズに入ると合計G を 0 から数え上げる。sevenFly は 7 個目までだけ。
- **ボタン色変化** `btnTint`（レバー・通常/CZ/引き戻し・赤以上 30%・緑は他の演出があるとき 8%・虹はこのゲームの当選だけ）。**図柄変化** `symGold`（赤以上 25%・停止後に見えているベル・7 が金/赤金に）。
- **筐体ランプ**: 左右の列。ふだん静か・AT 琥珀、再生したステップの色まで上がる（青ゆっくり・緑脈・赤チェイス・金点滅・虹は確定演出）。レバー（reset）で戻る。
- **リーチ目** `reachMe`（当選を告知するゲームの約10%・`out.reach`）: slot.js が `Reels.reachStops(koyaku)`（7-BAR-7 / BAR-7-BAR がどこかのラインに見え、judge は小役のまま）で止め、そのラインがうっすら光る。押し順ベル・7 のあるゲーム・形がない小役（スイカ・チャンス目）は出さない。
- **ドラム式上乗せ**（決定フェーズの uwanose に `drum`・`climb`）: 数字が回って止まる。35% で小さい数に一度止まり「まだ…！」→ 本当の G 数へ（回る数字も止まる数以下）。
- **乱入** `intrude`（決定フェーズ・AT 本編の +50G 以上・極昇格の 60%）: 速報・ランキングの他人（`rivalInfo`・esc 済み）が「おめでとう」。
- **天井カウントダウン**（SlotView・`#lcd-ceil`）: 通常時の sinceHit が天井の 50G 前から小さく、最後の 10G は大きく。
- **プレミア** `premium`（AT 当選の約1/50・`ctx.premium` で強制。強制メニュー「プレミア演出」は画面だけで AT 当選を強制）: 告知の虹の直後に金のアバター・ランプ全部虹・合成音 `premium`。
- 強制メニューに hiki / retry / extend / premium を追加。確認スクリプトの例: scratchpad の cdp-fx3.js（demo の state を sessionStorage に入れて各場面から始める）。

### 音（js/slot-audio.js）
- `SlotAudio.play(name, {pitch, step, volume})` / `bgm('bgm_at' | 'bgm_kiwami' | null)` / `setMuted` / `isMuted` / `setVolume` / `getVolume` / `preview`。初期はミュート（localStorage に記憶）。台の画面に 🔇/🔊 と音量。
- `sounds/manifest.json` に「名前 → ファイル」。ない名前は Web Audio の合成音。倍速では同じ音を 100ms 以内に重ねない。
- BGM は AT 系で `bgm_at`、極で `bgm_kiwami`、それ以外は無音。タブが裏に回ると AudioContext を止め、戻ったら再開（遅れた拍は詰めずに刻み直す）。ログアウト・ページを離れるときに止める。
- 素材は CC0 だけ。試聴ページ `slot-sounds.html`（候補は `sounds/candidates/`・コミットしない）でユーザーが選び、選ばれたファイルだけを `sounds/` に入れる。出典とライセンスは `sounds/CREDITS.md`。


### 画面のまとめ（2026-11-29 追記）
- **メダルの量**: 勉強のポイントの 1/4（POST /api/points で増えた分）・毎日のボーナス 250 枚（ホールを開いた時に 1 日 1 回）・救済 100 枚（3 枚未満のとき 1 日 1 回）。ポイントには戻せない。
- **本物のレバー**（spec §10）: 握り玉付きの棒レバー（`#lever` の `.lv-arm`/`.lv-knob`）。タップ・クリック・Space で引く（ドラッグなし）。引くとガコンと下がってバネで戻る（音 `lever`）、熱いときは握り玉が熱さの色（ボタン色変化 `btnTint` と連動）。リプレイの次は「REPLAY」ランプ（BET 0）。演出「レバーが吹っ飛ぶ」もこのレバー。台の大きさは変えない。
- **AUTO ボタン**（`#auto`・aria-pressed・LED）: 1 倍のテンポは レバー→第1停止 約0.45 秒・停止の間 約0.33 秒・次のゲームまで 約0.58 秒（n 倍速で縮む）。停止の演出（block / lock / hold）は終わるまで待つ。押し順はナビ、なければランダム。PUSH はオート・倍速では自動で押す。メダル不足・AT 終了画面で止まる。
- **デモ専用**（`?demo=1`）: 強制メニュー・速さ（0.5〜8 倍・localStorage `slot_speed`）・「メダル補充（+1000）」・「設定を再抽選」（メダルと台の状態はそのまま）は デモの画面だけ（本番では管理者にも出さない。本番で速さは 1 倍に戻す）。サーバーの API の強制（`force`）は `ALLOW_SLOT_FORCE=1` かつ管理者のときだけ受け付ける（検証用。本番では受け付けない）。
- **極昇格の大演出** `kiwamiGrand`（js/slot-stage-fx.js・約10秒・止める）: 暗転で BGM を止め → 下から光がせり上がる → 金と虹の「極」の紋章・ランプ全部虹・粒子と紙吹雪、合成のファンファーレ `kiwami_fanfare`（倍速では短い `kiwami_up`）→ 見せ終わったら極の BGM（`cfg.onKiwami('start'|'end')`）。1 ゲームに 1 回だけ。
- **昇格バトルの見せ方**（AT 本編・`cue.promoBattle`）: 最初のゲームだけ「極への昇格バトル」の帯、`#cab.promo-bt` で液晶のアバターをうすくして AT の数字（残り G・獲得）は残したまま HP バー・仲間・ゲージ・戦場を重ねる。攻防の色は金まで（確定の違和感は出さない）、BGM は AT の曲のまま。勝ち = KO の後に極昇格の大演出、負け = 「……」。
- **追加演出 第4弾**（js/slot-scenario-fx4.js / js/slot-stage-fx4.js・仕様 §8・§9）: 空気（白〜緑）= アバターのしぐさ・背景の小物・コイン音・ジャンプ・リールの影・天気・鉛筆・黒板チョーク、熱い（赤〜金）= 群れ・液晶のひび割れ・役物落下・全停止後のリール再回転・宝箱・観戦者・スマホ通知・テスト返却・楽曲変化、確定 = 時間停止・レバーが吹っ飛ぶ・テスト 100 点。先読みカウントダウンもここ（レバーの最初・前兆バトルのゲームにも出す）。
- **追加演出 第5弾**（js/slot-scenario-fx5.js / js/slot-stage-fx5.js・仕様 §11〜§13・テスト test/slot-scenario-fx5.test.js）: 何も出ないゲームには足さない（演出の頻度は変えない）。1 ゲームに空気 1・熱い 1・小さな演出 1・確定（fx4 と合わせて）1 まで。
  - §11: 液晶ノイズ（白）・アバターの表情（にっこり白 / 真顔青）・スマホの振動（短い青 / 長い赤。`navigator.vibrate` はユーザーが押した停止だけ・オートとミュート中は鳴らさない・対応端末のみ）・花びら（緑〜吹雪で金）・時報（チャイム 1 回緑 / 3 回赤）・モブの会話（赤）・期待度メーター（25/50% 赤・80% 金・100% は確定）・試験会場ステージ（金）・合格発表（見つからない金 / 見つかる確定）・台が逆さま（確定。`#cab` の transform だけなので台の大きさ・配置・クリックは変わらない）。
  - §12: リールの照明のちらつき（白）・鼻歌（♪1 白 / 2 青）・消しゴムのカス（青）・付箋（黄青・ピンク緑・赤赤、重なるほど熱い）・カメラのズーム（緑）・予言カード（星/月 赤・太陽 金）・落雷（1 回赤・2 回金）・「よくできました」スタンプ（金・花丸は確定）・停止ボタンの合体（金。押し順ベル（小役 bell・ナビ・/stop を待つゲーム）には出さず、slot.js の `mergeStop` がどのボタン/J・K・L でも 左→中→右 を 1 本ずつ止める）・全部7（確定。止まった瞬間にそのリールが縦に 7・7・7 に見える。重ねるだけで出目は本当の結果）。
  - §13（白〜緑・通常時だけ・通常時のゲームの約2割）: 伸び・メモ・ちょうちょ・7 がキラッ・高い停止音（slot.js が n 本目の停止音を高くする）・液晶の明るさの揺らぎ・雲・くしゃみ・「…」・本のページめくり・ランプが 1 つ点滅・振り向く・空のキラッ・コーヒーの湯気・落書き・目覚まし・手を振る（2 回で緑）・「ん？」・リール枠の色・モブが立ち止まる。
- **追加演出 第6弾**（js/slot-scenario-fx6.js / js/slot-stage-fx6.js・仕様 §15・テスト test/slot-scenario-fx6.test.js）: fx5 と同じ規則（何も出ないゲームには足さない・空気は fx4/fx5 の空気がない時・熱い演出は fx4/fx5 の熱い演出がない時・確定は全部合わせて 1 ゲーム 1 つ）。
  - 15-A: シャーペンの芯（白・n 本目の停止）・黒板消し（白 / 「7」が見えたら青）・鉛筆が転がる（白 / 芯が上で緑）・夜食（青・夜だけ）・単語カード（青〜赤）・蛍光ペン（止めたリールに線: 黄青・緑緑・ピンク赤）・差し入れ（緑・他の人のアバター）・パラパラ漫画（緑 / ゴールで赤）・ポモドーロ（赤 / 金）・黒板の数式（7・77 赤 / 777 金）・模試の判定（E/D 緑・C/B 赤・A 金・S 確定）・問題用紙（赤 / 金）・「そこまで！」（金・第3停止）・流れ星（夜だけ・1 つ赤 / 2 つ金）・お守り（金）・赤ペンの丸付け（○○○ 金 / 花丸 確定）・満点の答案（確定）・スタンディングオベーション（確定）・ざわめき（赤 / 金）。停止に合わせる演出は lever で予約し、画面が #reels .strip の spinning が外れたのを見て出す（オートでも同じ）。
  - ホール速報（§15-A #19・熱さとは無関係）: js/slot-live.js の `SlotLive.on(fn)`（他の人が AT・極に入った瞬間 `{kind:'at'|'kiwami', name, avatar, machineId}`・最初の読み込みでは出さない）を js/slot-stage-fx6.js が受け、液晶の下に流す（10 秒に 1 件・textContent で入れる・デモは SlotLive を使わないので出ない）。
  - 15-B: 意外な場所の数字（持ちメダル・今回・液晶の G 数・ヘッダーのポイントの上に重ねるだけ。本当の要素は .f6-numhide で文字を透明にするだけで値には触れず、終われば外す。震える青・色緑・桁が回る赤・777 金・虹 確定）・通知が鳴り止まない（赤 / 金・要素は 20 枚を使い回し件数だけ増やす・999 は確定）・回転ボタン（金。slot.js の spinStart/spinPress: レバーで結果は済み、リールは止まって見え停止ボタンは「回転」。押したリールから回り、3 本回ったら 左→中→右 で自動停止。J/K/L・オートも同じ。押し順ベル（小役 bell・ナビ・/stop を待つゲーム）と停止ボタンの合体のゲームでは出さない）・影が突き破る（金 / 虹 確定）・偽の 7 揃い（確定・通常時。止まった瞬間に 7 を重ねる → 暗転 → 本当のリール）・プレイヤーの図柄揃い（確定。止まった瞬間に自分のアバターを重ねるだけ）。**止まった瞬間に化ける 3 つ**（allSeven・fake777・avatarLine）: シナリオは同じゲームの after（告知の手前）にだけ置き、後告知（next）には出さない（ON_STOP）。slot.js がレバーの演出のあとに `Stage.armReels(sc)` を呼び、js/slot-stage-fx6.js が after の確定を見つけたら #reels .strip の spinning が外れた瞬間にそのリールへ重ねる（回り直したら外す・回転ボタンのゲームは回り直してから）。after のステップはその重ねたものを受け取って締める（重なっていないリールにはそこで重ねる）。演出の確認ページも after の前に armReels を呼ぶ。
- **追加演出 第7弾**（js/slot-scenario-fx7.js / js/slot-stage-fx7.js・仕様 §16・テスト test/slot-scenario-fx7.test.js）: 規則は第6弾と同じ（空気・熱い演出は それまでの弾の空気・熱い演出がない時だけ・確定は全部で 1 ゲーム 1 つ）。
  - ペン回し（白 / 決まれば青）・ヘッダーのアバターがウインク（白〜青・#auth-avatar を WAAPI で動かすだけ）・窓の外の天気（雨 白 / 日が差せば緑）・校内放送（白 / 自分の名前で緑。名前は slot.js の cfg.myName = tu(username)・textContent）・マグネット（数 青〜赤）・カプセルトイ（緑 / 赤）・当たり付き自販機（はずれ / 777「もう1本！」金）・玉入れ（赤）・ブラウザのタブの題名（「！！！」赤 / 7️⃣7️⃣7️⃣ 金・タブが見えているときだけ）・試験の残り時間（5 分・1 分 赤 / 10 秒 金）・リレーのバトン（停止ごと・アンカーで金）・文化祭の看板（停止ごとに塗る・完成で金）・マウスカーソル ⚡（金・ゲームの間だけ）・家庭訪問（金）・卒業証書（金）・校舎の窓（夜だけ・金 / 「AT」の文字は確定）・教科書のリール（確定・重ねるだけ）・ページ全体が虹色（確定）。
  - 台の外の演出（タブの題名・カーソル・ページの虹）は `SlotStage.restoreOut()` で戻す: ゲームの片付け（reset = 次のレバー・台に入る）・タブを隠す・pagehide・ログアウト（slot.js showLogin）・時間切れ（題名 2.5 秒・カーソル 15 秒・虹 3 秒）。元の題名を覚えて戻すだけで、何も保存しない。
- **演出の確認ページ** `slot-fx.html`（js/slot-fx.js・一覧 js/slot-fx-catalog.js・台の見た目は styles/slot-page.css = slot.html と共通）: サーバー・ログイン不要（API・Supabase・app-shell を読まない。ヘッダーは見本のアバター・ポイント付き）。`SlotStage.types()` の全演出を分類ごとに並べ、熱さ（演出が出す色の中で一番近いもの）・速さ 0.5〜4 倍・タイミング（レバー / 第1〜3停止 / 全停止後 / 次のレバー＝後告知）・音（既定は消音。ページを離れると元の設定に戻す）・「全部を順番に」（PUSH は自動で押す）・「止める」。**辻褄（2026-12）**: 演出ごとの「場面」= その演出が本物のゲームで出たときの 液晶（state）・バトルの cue・リール（小役・7 の数・7-7-7・リーチ目・ナビ／押し順・払い出し・無音の停止）・同じゲームの構造の演出（seq: カウンター・ナビ・CZ/引き戻しの帯・バトルの HP と攻防・7 テンパイ・7 の飛翔・ボーナスの 7・小さな上乗せ・上乗せ・同じ type の連続）・回した後の液晶（after）を一覧の `X(type, {...})` に持ち、js/slot-fx.js が slot.js の pullLever と同じ順（レバーで液晶 → レバーの演出 → 押し順どおりに停止・block / lock を待つ → 払い出し・REPLAY・ライン → 全停止後 → 回した後の液晶）で見せる。選んだ演出だけは打ち切らず最後まで見せる。例: 7の雨 = 7 が 3 個止まってメーターが 0→3、ラスト1G = 残り 1G のまま「ラスト1G」→ 0G、失敗 = 残り 0G・メーター 6/7・「あと1個…」→ 引き戻しゾーン、7-7-7 で上乗せ = ラインに 7-7-7、ENDING = 獲得 2394 → 2400、勝利！ = KO で敵 HP 0、後告知（leverSound は タイミング next）= 外れに見えた液晶 → 次のレバーで告知 → 決定フェーズ。回した後の液晶では、本物なら次のレバーで片付く HP バー・CZ / 引き戻しの帯を片付ける（本物の台は次のレバーまで新しい液晶の上に残る）。場面のない type（「その他」）だけ見本の液晶（SCENES）。デモの台の画面と遊び方ページからリンク。
  - **新しい演出を足したら** js/slot-fx-catalog.js に `E(type, 名前, 分類, タイミング, 場面, [色], {見本のフィールド})` を 1 行足す（足し忘れても確認ページの「その他」に type のまま出るが、test/slot-fx-catalog.test.js が「シナリオが出せる type・登録されている type はすべて一覧にある」「一覧の type はすべて登録されている」「確認ページの #cab は slot.html と同じ」を確かめるので落ちる）。見本はシナリオが実際に作るステップと同じ形にする。
  - **場面を足す・作り直す**: `node scripts/slot-fx-context.js`（約 30 秒）。エンジンとシナリオ（機種 A・設定 6・固定の乱数・80 万ゲーム、ENDING 用に獲得を手前にする区間と force も少し）を回し、type ごとに「一覧のタイミング・見本の色・確定かどうか・場面が近く、ほかの演出が少ない」ゲームを選んで、E(...) のタイミング・場面・見本と X(...) を書き換える（見本と場面は同じゲームのものになる）。シナリオが出さない type は scripts/slot-fx-context.js に足す（kiwamiUp = 昇格バトル勝ちの極昇格の場面、replayPop = 通常時のリプレイ）。見つからない type はエラーで止まる（ゲーム数・force を増やす）。test/slot-fx-catalog.test.js が辻褄を確かめる: 全演出に場面・'$'（この演出の位置）はタイミングに 1 つ・リールの停止形が作れる・AT の残りG / 決定フェーズの合計 = 前 + カウンター・継続チャレンジの残りG はレバーのカウンター = 前の残り・全停止後の最初のカウンターで 1 減らし 7 の飛翔の got = メーター・帯の残りG・ナビ = 押し順・ラスト1G / 失敗 / 再チャレンジ / 逆転 7-7-7 の 残り 1G→0G・7の雨は 7 が 2 個以上・7-7-7・ENDING・極・KO など。
- **見せ終わるまで停止できない演出**（lever / stop1〜3 の `block: true`。オートも待つ。`SlotScenario.BLOCK_REEL` の種類とステップの `hold: true`）: リールの遅れ・止まらない・フリーズ・カットイン・7予告ルーレット・ステージの切り替え・スマホ通知・宝箱（第3停止で開くときは最後のリールを開き終わるまで止めない）・先読みカウントダウン（真ん中の大きい数字の約1秒だけ・バッジは止めない）・7の雨（継続チャレンジ。レバー = 7 が来る合図「7が来る…!?」（7 があるゲームで多く、0 個は熱いときまれ・ルーレットとはどちらか 1 つ）、第3停止 = 0 個の熱いゲームの「まだまだ！」。同じゲームに両方は出さない）、hold = 役物落下・金のひび割れ（第3停止の割れ）・金の群れ（12 頭以上）・5 人の観戦者・期待度メーター 80%・試験会場ステージ・太陽の予言カード・落雷 2 回・（第6弾）ポモドーロ 金・黒板の数式 777・問題用紙 金・「そこまで！」（第3停止で最後のリールを止めない）・流れ星 2 つ・お守り・ざわめき 金・数字の 777・通知が鳴り止まない（赤でも）・影が突き破る 金・（第7弾）自販機 777・タブの題名 7️⃣7️⃣7️⃣・試験の残り時間 10 秒・家庭訪問・卒業証書・校舎の窓（金）。バトルの攻防は `lock`（リールは止めて次の停止を押せない）。全停止後（after / next）の演出はもともと順番に見せる（合格発表・スタンプ・台が逆さま・全部7 など）。

## テスト
- `npm test`（node --test "test/*.test.js"）… いま打っている人の要約（秘密が出ない・ステージ・差枚の数え方・合図の間引き/打ち切り）・エンジン（全 mode 遷移・極・エンディング・天井・押し順精算）・台本・示唆・停止形（5ライン・7の個数・bellNext）・演出シナリオ（頻度・色の上限・確定は当たりだけ・block の規則）。
- `npm run sim` … 機種×設定の機械割・AT 平均獲得・CZ 成功率・極の割合。目標範囲外で exit 1。
- 画面: `?demo=1` / `?m=N&demo=1` を静的サーバー（`node -e "const e=require('express');e().use(e.static('.')).listen(3000)"`）で開き、強制メニューで各場面を確認。ヘッドレス Chrome を CDP で操作できる。
- DB なしでサーバーの SQL を確かめる方法: `@electric-sql/pglite` の上に pg.Pool 風の薄い shim（connect/query/release を mutex で直列化）を作り、本物の server/slot-routes.js を express に mount して HTTP で叩く。
  静的配信と `/api/me` のスタブ（任意トークンを管理者扱い）を足せば、本番モードの slot.html もヘッドレスで通しで確認できる（v2 実装時にこれで画面のメダルと DB の一致を確認した）。
