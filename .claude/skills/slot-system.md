# スロット v2（メダル制・前兆/CZ/AT/継続チャレンジ・押し順ベル・5ライン）

仕様: docs/superpowers/specs/2026-11-29-slot-v2-game-design.md（v2）／ docs/superpowers/specs/2026-11-29-slot-design.md（v1・メダルや台構成など変わらない部分）
計画: docs/superpowers/plans/2026-11-29-slot-v2-game.md

## 通貨: メダル（users.medals）
- points / season_points とは別。ポイントには戻せない。
- 入手: POST /api/points で points が増えた量の 1/10（server/slot-routes.js addMedalsForPoints。best-effort でポイント加算を壊さない）、
  1日1回 +50（GET /api/slot/hall を開いた時・users.medal_bonus_day）、
  0枚救済（POST /api/slot/rescue・3枚未満なら30枚に・1日1回・users.medal_rescue_day）。
- メダルを変える新機能はサーバー側で users.medals を更新する（ヘッダーの points 表示とは無関係）。

## ゲームの流れ（エンジンの mode）
```
normal ─(AT/CZ当選・ガセ)→ zencho(前兆 8〜32G・最後の4Gはバトルのことも) ─決着→ cz(A 10G / B 6G) or decide or normal(ガセ)
cz ─成功→ decide ／ 失敗→ normal
decide(決定フェーズ10G・AT のG数を積む) → at(AT本編・ナビ) → challenge(継続チャレンジ最大10G・7を7個) ─継続→ decide(atSets+1)
                                                                                                    └終了→ normal（at_end）
AT 中（decide/at/challenge）に atGain >= 2400 → ENDING → AT 終了。天井（A 1000G / B 500G）は前兆なしで decide へ。
```
- kiwami（極＝上位AT）: 逆転継続で15%／AT本編のチャンス目で3〜4.5%／AT 当選時のフリーズ 1/50。その AT が終わるまで継続率アップ・初期G2倍・上乗せ優遇。
- AT 終了時の設定示唆: endScreen（default/odd/even/ge2/gold/rainbow）とトロフィー（bronze=2以上/silver=3/gold=4/kirin=5/rainbow=6）。設定に合わないものは出さない（js/slot-suggest.js）。

## 小役・押し順ベル・5ライン
- 5ライン（中・上・下・斜め↘・斜め↗）。チェリーは左リール3段のどこか。
- 押し順ベル（通常時・前兆・CZ は `bell` = A 約1/2.2・B 1/2。AT 中＝decide/at/challenge は `atBell` = A 1/1.5・B 1/1.68、極なら `atBellKiwami` = A 1/1.235・B 1/1.39 でその分ハズレが減る。AT 純増 A 約2.85・B 約2.5枚/G、極 A 約4.0・B 約3.5枚/G）: 正解の順列は6通りから抽選。正解8枚・外れ1枚。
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
- js/slot-stage.js ＋ js/slot-stage-at.js … 演出の部品（DOM・CSS は styles/slot-stage.css）。`SlotStage.play(step)`。
- js/slot-audio.js … 音（sounds/manifest.json ＋合成音・初期ミュート・BGM）。
- js/slot-view.js … 液晶（mode ごと）・ナビ ①②③・7メーター・揃ったラインの光・演出の部品・AT 終了画面（window.SlotView）。
- js/slot.js … 制御（通信・リール・押し順・オート・演出の順番）。slot.html の script 順: api, nav, app-shell, util, slot-spec, slot-script, slot-suggest, slot-engine, slot-reels, slot-scenario, slot-audio, slot-view, slot-stage, slot-stage-at, slot。
- server/slot-routes.js … テーブル定義 initSlotDB（server.js の initDB から呼ぶ）と API。

## DB
- slot_settings(day, machine_id) → setting。その日最初の spin で 8 台分を生成（cron なし）。day = bonusDay()（JST 5:00 区切り）。最低1台は設定4以上。
- slot_stats(day, machine_id) … 全員合計の games・at_count・cz_count・kiwami_count・小役回数（推理材料。設定は公開しない）。
- slot_state(user_id, machine_id) … `data JSONB` にエンジンの state 全体（台本・押し順の正解など秘密を含む）。旧列（mode など）は互換用に更新を続ける（AT 系なら 'at'）。data が null の旧行は旧列から作る。
- slot_feed … AT 終了時に gain>=300・sets>=5・ENDING・極のどれかなら1行（kiwami / ending 列付き）。

## API（すべて auth・サイトロック中は 423）
- GET /api/slot/hall → `{ medals, dailyBonus, rescueAvailable, machines[{id, model, stats}], myState[{machineId, state(public)}], feed, ranking }`
- POST /api/slot/spin `{machineId, force?}` → `{ koyaku, payout, pendingStop, navi, cue, events, medals, state(public), stats, settledPayout, settledEvents }`
  - 1 トランザクション（users FOR UPDATE → slot_state FOR UPDATE → 設定確保 → lever → 保存）。0.4秒未満の連続は 429（DB の時計）。メダル不足は精算前のメダルで判定（400 no_medals）。
- POST /api/slot/stop `{machineId, order:[i,j,k]}` → `{ payout, correct, order(正解), medals, events, state, stats }`。保留がなければ 400 `no_pending`。連打判定なし。
- POST /api/slot/rescue
- **public state**（`Engine.publicState`）: 前兆は mode を 'normal' に見せ zencho を消す（画面は `state.stage === 'zencho'` と `cue.battle` で前兆を出す）。challenge は `{left, got}` だけ。pending.order はナビありの時だけ。
- **cue**: `{ stage, battle(1..4・4が決着), sevens(このゲームの7の数), sevenLine(7-7-7 をラインに), reveal('at'|'cz'|'fake'|'cz_win'|'cz_lose'|'continue'|'end'|'ending') }`
- **events**: cz_start / at_start{kiwami,freeze,ceiling} / uwanose{games,phase} / decide_end / challenge_start / seven{count,got} / continue{reversal,kiwami} / kiwami_up{reason} / ending / at_end{sets,gain,kiwami,ending,endScreen,trophy}
- force（管理者だけ・1回で画面がリセット）: `at` / `cz` / `zencho_at` / `zencho_fake` / `kiwami` / `reversal`（AT 中に受けて次の継続チャレンジを逆転継続に）/ 小役名（replay/bell/cherry/watermelon/chance/miss）。

## 画面の注意
- `appshell:auth` は `appShell.mount()` の中で同期に発火することがあるので、リスナーは mount より前に登録する（`if (appShell.user) start()` も）。
- pullLever は gen（世代番号）を覚え、await の後で変わっていたら結果を捨てる。try/finally で busy を戻す。429 の再試行はオート中だけ。
- 押し順ベル: ナビどおりに押したら最後のリールは hit をすぐ表示して +8 を先に加算（/stop は待ってから次のゲームへ・違えば直す）。それ以外は最後のリールを回したまま /stop を待つ。外れたら液晶に「正解は ②①③ でした」（左・中・右の各リールを何番目に押すか）。
- 液晶の新しい state とメダル表示は演出の後に更新する（告知のネタバレ防止）。AT 終了画面はクリック、または開いて 600ms 後の Space/Enter/Esc で閉じる。
- ヘッダー格納（appShell.dock）時は #bar-stats だけ省略表示（title に全文）。
- デモ（`?demo=1`）: Engine.lever / settleStop でサーバーと同じ形の応答を作る。sessionStorage の key は `slot_demo_v2`（読み書きは try/catch）。

## テスト
- `npm test`（node --test "test/*.test.js"）… エンジン（全 mode 遷移・極・エンディング・天井・押し順精算）・台本・示唆・停止形（5ライン・7の個数・bellNext）・予告。
- `npm run sim` … 機種×設定の機械割・AT 平均獲得・CZ 成功率・極の割合。目標範囲外で exit 1。
- 画面: `?demo=1` / `?m=N&demo=1` を静的サーバー（`node -e "const e=require('express');e().use(e.static('.')).listen(3000)"`）で開き、強制メニューで各場面を確認。ヘッドレス Chrome を CDP で操作できる。
- DB なしでサーバーの SQL を確かめる方法: `@electric-sql/pglite` の上に pg.Pool 風の薄い shim（connect/query/release を mutex で直列化）を作り、本物の server/slot-routes.js を express に mount して HTTP で叩く。
  静的配信と `/api/me` のスタブ（任意トークンを管理者扱い）を足せば、本番モードの slot.html もヘッドレスで通しで確認できる（v2 実装時にこれで画面のメダルと DB の一致を確認した）。
