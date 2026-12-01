# スロット（メダル制・AT型パチスロ）設計

- 日付: 2026-11-29
- 状態: 承認済み（brainstorming）
- 次: writing-plans で実装計画

## 目的

勉強で貯まる「メダル」で遊べる、パチスロ風のスロットを作る。ただ当たったら増えるだけのスロットではなく、次のような作りにする。

- 当たり（AT）と外れ（通常時）がはっきり分かれる。
- AT 中はメダルが増え続ける。
- 通常時は小役がたまに揃い、演出で期待させる。
- 台ごとの「設定」（1〜6）を毎朝5時（日本時間）に変える。プレイヤーは台のデータから設定を推理する。

## 決定事項

| 項目 | 決定 |
|---|---|
| 通貨 | スロット専用の **メダル**。`points` / `season_points` とは完全に別。メダルからポイントへの両替はできない。 |
| メダルの入手 | ① `POST /api/points` で `points` が増えた量の 1/4（切り捨て。100pt→25枚、20pt→5枚）　② 1日1回のログインボーナス +250　③ 0枚救済（1日1回、所持が3枚未満なら100枚まで補充）（2026-11-29 に 1/10・+50・30枚から変更） |
| ゲーム性 | AT 型。セット制＋継続抽選＋上乗せ＋天井。 |
| 設定 | 台ごと。毎朝5時（JST、`bonusDay()` と同じ日付の区切り）に変わる。 |
| 台の占有 | しない。同じ台を何人でも同時に打てる。 |
| 推理材料 | 台ごとの、全員分合計の今日のデータ（総ゲーム数・AT 回数・小役別の回数）を表示する。**設定は公開しない**（翌日も公開しない）。 |
| 操作 | レバー＋停止ボタン3つ（本格パチスロ型）。オート（自動で回して自動で止める）も付ける。 |
| 見た目 | 王道の絵柄（7・BAR・チェリー・ベル・スイカ・リプレイ）。液晶の演出にはユーザーのアバター（絵文字）が登場する。 |
| 台の構成 | 2機種 × 各4台。機種A「荒い」が台1〜4、機種B「甘い」が台5〜8。 |
| ソーシャル | メダル所持数ランキング＋速報（大きな AT の結果）をスロットのページにだけ載せる。ホーム画面には載せない。 |
| 抽選の場所 | **1ゲームごとにサーバーで抽選**する（画面側は結果を見せるだけ）。 |

### Supabase・環境変数の作業について

不要。テーブルと列は既存の `initDB()`（`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`）に追加するので、デプロイすれば自動で作られる。設定の決定にも秘密の値や cron を使わない（下記）。

## データ

### `users` に追加する列

- `medals INT DEFAULT 0`
- `medal_bonus_day TEXT`：メダルのログインボーナスを受け取った日（`bonusDay()` の値）
- `medal_rescue_day TEXT`：0枚救済を受け取った日

### 新しいテーブル

```sql
CREATE TABLE IF NOT EXISTS slot_settings (
  day TEXT NOT NULL,              -- bonusDay()
  machine_id INT NOT NULL,        -- 1..8
  setting INT NOT NULL,           -- 1..6
  PRIMARY KEY (day, machine_id)
);

CREATE TABLE IF NOT EXISTS slot_stats (
  day TEXT NOT NULL,
  machine_id INT NOT NULL,
  games INT NOT NULL DEFAULT 0,
  at_count INT NOT NULL DEFAULT 0,
  replay INT NOT NULL DEFAULT 0,
  bell INT NOT NULL DEFAULT 0,
  cherry INT NOT NULL DEFAULT 0,
  watermelon INT NOT NULL DEFAULT 0,
  chance INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, machine_id)
);

CREATE TABLE IF NOT EXISTS slot_state (
  user_id <users.id と同じ型> NOT NULL,
  machine_id INT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'normal',   -- 'normal' | 'at'
  at_games_left INT NOT NULL DEFAULT 0,
  at_set INT NOT NULL DEFAULT 0,          -- 何セット目か
  at_gain INT NOT NULL DEFAULT 0,         -- 今回の AT の純増枚数
  since_hit INT NOT NULL DEFAULT 0,       -- 天井用：通常時のハマりゲーム数
  last_spin_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, machine_id)
);

CREATE TABLE IF NOT EXISTS slot_feed (
  id SERIAL PRIMARY KEY,
  user_id <users.id と同じ型> NOT NULL,
  machine_id INT NOT NULL,
  sets INT NOT NULL,         -- 連チャン数
  gain INT NOT NULL,         -- 獲得枚数
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

（`user_id` の型は実装のときに `users.id` に合わせる。）

### 設定の決め方

- その日（`bonusDay()`）に最初の spin が来たとき、その日の `slot_settings` がなければ8台分をまとめて生成し、`INSERT … ON CONFLICT DO NOTHING` で保存する。複数のリクエストが同時に来ても、勝つのは1つだけ。
- 配分は台ごとに独立：設定1 35% / 2 20% / 3 20% / 4 12% / 5 8% / 6 5%。
- 8台に設定4以上が1台もなければ、ランダムに1台を4〜6（均等）に引き上げる。
- 乱数は `crypto.randomInt` を使う。

### 日付・AT の持ち越し

- AT の状態は (user, machine) ごとに保存する。AT 中に別の台へ移ってもよく、元の台に戻れば続きから打てる。
- 午前5時をまたいでも `slot_state` は消さない。抽選に使う設定は、spin した時点の日付のものを使う。
- `slot_stats` は spin した時点の日付の行に積み上げる。

## ゲームの仕様

### 共通

- 1ゲーム3枚掛け（AT 中も同じ）。
- 小役と払い出し：リプレイ（3枚＝タダでもう1回）、ベル 8、チェリー 2、スイカ 6、チャンス目 1、ハズレ 0。
- 通常時の AT 当選：毎ゲームの直接抽選と、レア小役（チェリー・スイカ・チャンス目）を引いたときの AT 抽選（当選率が高い）の2つ。
- 天井：`since_hit` が天井ゲーム数に達したら、その回で AT が確定する。
- AT 中：ベルがほぼ毎ゲーム揃う（純増は約+1.6枚/G）。レア小役でゲーム数を上乗せする（+10〜+50G）。セットの残りが0になったら継続抽選を行い、当たれば次のセット、外れたら AT を終える。

### 機種ごとの目標値

試作シミュレーション（300万G/設定）で合わせた値。

| | 機種A「荒い」(台1〜4) | 機種B「甘い」(台5〜8) |
|---|---|---|
| AT 初当たり | 1/324（設定1）〜 1/237（設定6） | 1/168 〜 1/114 |
| 1セット | 30G | 20G |
| 継続率 | 78.5% 〜 81% | 55% 〜 65% |
| AT 1回の平均獲得 | 約355〜470枚（平均4.6〜5.3セット） | 約85〜110枚（平均2.2〜2.8セット） |
| 通常時の減り | 約1.25枚/G | 約0.6枚/G（ベルが多い。「甘い」） |
| 天井 | 1000G | 500G |
| 機械割 | 設定1 約97% 〜 設定6 約111% | 設定1 約97% 〜 設定6 約107.5% |

- **設定の推理材料**：設定が上がるほど、AT 初当たり確率に加えて **スイカとチャンス目の出現率** が少し上がる。
- 確率表の細かい数値は `js/slot-spec.js` で決める。`scripts/slot-sim.js` で上の目標値に収まることを確かめてから決定する。

## 構成

| ファイル | 役割 |
|---|---|
| `js/slot-spec.js` | 機種A/B の確率表・設定の配分・天井・セットのゲーム数などの定数（UMD：サーバーの require とブラウザの両方で読む） |
| `js/slot-engine.js` | （UMD）純粋な関数 `spin(machineSpec, setting, state, rng) → { koyaku, payout, newState, events }`。DB に触れない。`events` には `at_win`、`uwanose:+N`、`set_continue`、`at_end` などを入れる。 |
| `server/slot-routes.js` | Express のルート（下記の API）。`server.js` から読み込んでマウントする。`initDB` に追加するテーブル定義もここから export する。 |
| `server.js` | ルートのマウント、`initDB` への追加、`POST /api/points` でのメダル付与、ログインボーナスでのメダル付与 |
| `slot.html` | ページ（app-shell 共通ヘッダー、theme.css） |
| `js/slot.js` | ホール画面と台画面、リールの制御、オート、演出の抽選と再生 |
| `js/nav.js` | 「🎰 スロット」を追加 |
| `scripts/slot-sim.js` | 機械割のシミュレーション（確認用） |
| `.claude/skills/slot-system.md` | 仕組みのドキュメント（CLAUDE.md の一覧にリンクする） |

## API

すべて既存の `auth` ミドルウェアを通す。サイトロック中は既存の動きに合わせて 423 を返す。

### `GET /api/slot/hall`

次をまとめて返す。

- 今日の8台それぞれのデータ（機種・総ゲーム数・AT 回数・小役別の回数）
- 自分の `slot_state` のうち、AT 中のもの（台番号・残りゲーム数・セット数）
- 所持メダル
- 速報の直近50件（アバター・名前・台・連チャン数・獲得枚数）
- メダルランキング上位20人

### `POST /api/slot/spin { machineId }`

1回のトランザクションで、次の順に処理する。

1. `users` の行を `FOR UPDATE` でロックし、`medals >= 3` を確かめる（足りなければ 400）。
2. `slot_state` の (user, machine) を取得またはロックする。`last_spin_at` から 0.4 秒未満なら 429 を返す。
3. 今日の `slot_settings` を確保し（なければ生成）、その台の設定を読む。
4. `slot-engine.spin()` で抽選する。
5. `medals += payout - 3`、`slot_state` を更新し、`slot_stats` を upsert する（AT が当たったら `at_count +1`）。
6. AT が終わり、`gain >= 300` または `sets >= 5` なら `slot_feed` に1行追加する。

返す値：

```json
{ "koyaku", "payout", "medals", "events",
  "state": { "mode", "at_games_left", "at_set", "at_gain", "since_hit" },
  "machineStats": { … } }
```

（`machineStats` は返さず、画面側で積み上げてもよい。）

管理者だけは `force`（`at` / `cherry` など）で結果を強制できる。演出の確認用。

### `POST /api/slot/rescue`

`medal_rescue_day != bonusDay()` かつ `medals < 3` のときだけ、`medals = 30` にして日付を記録する。条件に合わなければ 400。

### メダル付与（既存処理への追加）

- `POST /api/points`：`points` の増加量 `gain > 0` のとき `medals += floor(gain / 10)`。ペアボーナスなど、他人に入る分は対象外。
- メダルのログインボーナスは `GET /api/slot/hall`（スロットのページを開いたとき）で付与する：`medal_bonus_day != bonusDay()` なら `medals += 50`、`medal_bonus_day = bonusDay()`。`/api/login` はセッショントークンのユーザーが毎日呼ぶとは限らないため、ログイン処理には入れない。既存のポイントのログインボーナスとは別の列で判定する。

## 画面（`slot.html`）

- `slot.html` は **ホール画面**、`slot.html?m=N` は **台画面**。直リンクできる。
- **ホール画面**：所持メダル、8台のカード（機種の色分け・今日のゲーム数・AT 回数・自分が AT 中なら「AT 残り」バッジ）、速報、メダルランキング。所持が3枚未満なら救済ボタンを出す。
- **台画面**：
  - 液晶の演出エリア：自分のアバターが主役。
  - リール3つ。
  - レバーと停止ボタン3つ。キーボードはスペースでレバー、J/K/L で停止。
  - オートのチェックボックス：1ゲーム約1.5秒で自動で回して自動で止める。AT 当選時と所持不足のときは止まる。
  - 下のバー：所持枚数・今回の獲得・台のデータ。`appShell.dock` でヘッダーに統合する。
- メダル数の表示は台画面のバーで行う。ヘッダーのポイント表示（`setPoints`）は使わない。

### リールの制御

- サーバーの結果（小役）を受け取るまでリールを回し続ける。停止ボタンは結果を受け取った後に有効にする。
- 止める位置は、小役に合う停止形を画面側で選ぶ（目押しは結果に影響しない「引き込み」の考え方）。
- ハズレのときは、どのラインにも何も揃わない形を選ぶ。

### 演出

- 演出の抽選は画面側で行う。サーバーが返した小役と `events` を入力にして選ぶ、見た目だけの抽選で、結果には影響しない。
- 期待度は 弱・中・強・確定 の4段階。ガセ（熱そうなのに外れる）も入れる。
- **通常時**：
  - 液晶でアバターが歩くステージ。
  - 予告：フラッシュ、リールが止まらない、色の変化。
  - 連続演出：アバターと敵のバトル（1ゲームの中で数段階）。勝てば AT。ゲームをまたぐ前兆は作らない。
  - 速報に出ている他人のアバターが出るカットインは激アツ。
  - 第3停止での暗転 → AT 確定＋レインボー。
- **AT 中**：
  - 背景を変え、獲得枚数カウンターを出す。
  - 上乗せは「+NG」のカットイン。
  - セットの終わりの継続抽選はバトル演出。
  - 終了画面に「合計 ○連 ／ +○○枚」を出す。
- 作り方は CSS・絵文字・インライン SVG のみ。画像素材は使わない。

## エラー時の扱い

| 状況 | 動き |
|---|---|
| メダル不足 | 400 を返す。画面に「メダルが足りません」と、救済ボタン（使えるときのみ）またはクイズへのリンクを出す。オートは止める。 |
| 連打 | 結果が返るまでレバーを押せないようにする。サーバーも行ロックで1回ずつ処理する。 |
| 0.4秒未満の連続 spin | 429。画面側は少し待ってから再送する。 |
| 通信エラー・500 | 「通信エラー」と表示してオートを止め、`/api/slot/hall` で状態を取り直す。結果はトランザクションで確定しているので、メダルはずれない。 |
| 未ログイン | 既存の app-shell と同じくログインを促す。 |
| サイトロック | 423。既存の表示に合わせる。 |

## 確認方法

- `slot.html?demo=1`：サーバーを使わず、ブラウザ内でエンジンを回す確認用モード。メダルは保存されず、台の設定を画面に出す。DB に接続できないローカル環境でも、画面と演出を確認できる。
- `npm test`（`node --test`、追加の依存なし）：エンジン・リール停止形・演出の抽選の単体テスト。
- `node scripts/slot-sim.js`：機種×設定ごとに数百万ゲームを回し、機械割・AT 初当たり確率・平均獲得枚数・平均連チャン数を表で出す。目標値の範囲外があれば終了コード1。
- `npm start` で起動してブラウザで確認する（ホール → 台 → 通常時 → 強制 AT → 上乗せ・継続・終了 → 速報とランキングへの反映、救済、メダル不足）。
- ポイント獲得 → メダル付与、ログインボーナス → メダル付与 も確認する。

## 対象外（既知の問題）

- `POST /api/points` は正解かどうかをサーバーで確認していないので、ポイント連動のメダル付与も同じ穴を引き継ぐ。これは既存の問題で、今回は直さない。
- ホーム画面への掲載、台の占有、機種の追加、設定の公開は作らない。
