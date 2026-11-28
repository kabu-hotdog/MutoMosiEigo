# スロット（メダル制・AT型）

仕様: docs/superpowers/specs/2026-11-29-slot-design.md ／ 計画: docs/superpowers/plans/2026-11-29-slot.md

## 通貨: メダル（users.medals）
- points / season_points とは別。ポイントには戻せない。
- 入手: POST /api/points で points が増えた量の 1/10（server/slot-routes.js addMedalsForPoints。best-effort でポイント加算を壊さない）、
  1日1回 +50（GET /api/slot/hall を開いた時・users.medal_bonus_day）、
  0枚救済（POST /api/slot/rescue・3枚未満なら30枚に・1日1回・users.medal_rescue_day）。
- メダルを変える新機能はサーバー側で users.medals を更新する（ヘッダーの points 表示とは無関係）。

## ファイル
- js/slot-spec.js … 確率表（UMD）。変えたら `npm run sim` で機械割が目標内か確認する（範囲外なら exit 1）。
- js/slot-engine.js … 抽選の純粋関数 spin / pickSettings / fromRow / toRow（UMD・サーバーとデモで共用）。
- js/slot-reels.js … リール配列と小役ごとの停止形。中段以外（上下段・斜め）にも揃って見える形を出さない。
- js/slot-fx.js … 演出の抽選（見た目だけ。flash/tint/cutin/freeze/battle/rival/blackout）。
- server/slot-routes.js … テーブル定義 initSlotDB（server.js の initDB から呼ぶ）と API。
- slot.html + js/slot.js … 画面。?m=N で台、?demo=1 でサーバーなしの確認モード（設定が見える・sessionStorage に保存）。

## DB
- slot_settings(day, machine_id) → setting。その日最初の spin で 8 台分を生成（cron なし）。day = bonusDay()（JST 5:00 区切り）。最低1台は設定4以上。
- slot_stats(day, machine_id) … 全員合計のゲーム数・AT回数・小役回数（推理材料。設定は公開しない）。
- slot_state(user_id, machine_id) … 通常/AT・残りG・セット・純増・ハマり。AT は台ごとに持ち越し。
- slot_feed … AT 終了時に gain>=300 または sets>=5 なら1行（速報）。

## API（すべて auth・サイトロック中は 423）
- GET /api/slot/hall / POST /api/slot/spin {machineId, force?} / POST /api/slot/rescue
- spin は 1 トランザクション（users FOR UPDATE → slot_state FOR UPDATE → 設定確保 → 抽選 → 更新）。0.4秒未満の連続は 429（DB の時計で判定）。
- force（'at' / 小役名）は管理者だけ有効（演出確認用）。

## 画面の注意
- `appshell:auth` は `appShell.mount()` の中で同期に発火することがあるので、リスナーは mount より前に登録する。

## テスト
- `npm test`（node --test "test/*.test.js"）… エンジン・停止形・演出の単体テスト。
- `npm run sim` … 機械割シミュレーション。
