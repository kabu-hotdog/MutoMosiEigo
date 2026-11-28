# スロット v2 第2弾（演出と音）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 期待度（熱さ）の抽選、発展する演出シナリオ、AT・継続チャレンジ・CZ の演出、音（合成音の代わり＋CC0 素材の試聴ページ）を追加する。

**Architecture:**
- 熱さは、エンジンが真実に応じて抽選し、`cue` に入れる。
- 画面側では、純粋関数の `slot-scenario` が熱さからタイミングごとの演出ステップを組み立てる。
- DOM の部品は `slot-stage`、音は `slot-audio`。`slot.js` は各タイミングで、ステップと音を再生する。

**Tech Stack:** 素の JS / CSS / Web Audio、`node --test`、UMD（純粋部分）

**仕様:** `docs/superpowers/specs/2026-11-29-slot-v2-effects-design.md`（必読）。ゲームの結果は変えない。

**ブランチ:** `feat/slot`

## 前提知識

- **第1弾のモジュール:**
  - `js/slot-spec.js`、`js/slot-script.js`、`js/slot-suggest.js`
  - `js/slot-engine.js`（`spin` / `settleStop` / `lever` / `publicState`、`cue = { stage, battle, sevens, sevenLine, reveal }`）
  - `js/slot-reels.js`（`judge` / `stopsFor` / `bellNext`）
  - `js/slot-fx.js`（弱い予告）、`js/slot-view.js`（液晶）、`js/slot.js`（制御）
  - `server/slot-routes.js`（cue をそのまま返す）
  - `.claude/skills/slot-system.md` に全体像がある。
- **n 倍速:** `window.slotSpeed`。`slot.js` と `slot-view.js` の `sleep` が割り算している。新しい部品の待ち時間も `sleep` を使い、CSS アニメーションの長さは `calc(<ms> / var(--slot-speed, 1))` で縮める。
- **確認方法:**
  - デモ（`?demo=1`）。静的サーバーはポート 3000 で動いていることがある。止めるときはポート指定で止める（`taskkill /IM node.exe` は使わない）。
  - ヘッドレス Chrome を CDP で操作する（scratchpad にスクリプトの前例がある: `cdp-v2.js`）。
  - サーバーとのつなぎ込みは、PGlite ハーネス `scratchpad/pgtest/serve-int.js` で確かめられる。
- **コミット:** メッセージの末尾に空行と `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` を付ける。

---

### Task A: 熱さの抽選（エンジン）

**Files:** `js/slot-spec.js`（`HEAT` 表）、`js/slot-engine.js`、`test/slot-engine.test.js`

- **`cue` に追加するもの:**
  - `heat`（0〜5）
  - `enemy`（1〜3。前兆バトルの1ゲーム目に決め、前兆の台本に保存して毎バトルゲームで同じ値を返す）
  - `bg`（1〜5。継続チャレンジの開始ゲーム）
  - `push`（1〜5。前兆の決着ゲーム・CZ と継続チャレンジの最終ゲーム）
- **真実の決め方**（仕様書の表）:
  - 通常時・前兆: 前兆の行き先が at/cz、またはこのゲームで当選
  - CZ: 成功する（CZ の開始時に成否を先に決めて保存する。ゲームごとの抽選から、事前に決める方式に変える。成功率と分布は変えない）
  - 決定フェーズ: このゲームの上乗せ量（量に応じた表）
  - AT 本編: レア上乗せ・極への昇格の有無
  - 継続チャレンジ: `win`
- `enemy` は、勝ち/負けに応じた重みで選ぶ。勝ちなら 弱50 / 中35 / 強15、負けなら 弱15 / 中35 / 強50 程度。
- **熱さの抽選で守ること:**
  - 熱さの抽選は乱数を消費するが、払い出し・遷移を変えてはいけない。
  - 結果を先に決め、熱さは後から抽選する。
  - 熱さの抽選には別の乱数を使うのが望ましい。
- `publicState` に新しい秘密が漏れないこと（CZ の成否、前兆の enemy のもとになる真実など）。
- **テスト:**
  - 虹（5）は真実が当たりのときだけ出る（各場面、多数回）。
  - 当たりの方が `heat` の平均が高い。
  - 決定フェーズで +50 以上のゲームは、+0 のゲームより `heat` の平均が高い。
  - `enemy` は勝ちのとき弱い敵が多い。
  - CZ の成功率が従来と同等（±2%、多数回）。
  - publicState に秘密がない。
- `npm run sim` が目標範囲に入ること。
- コミット: `feat(slot v2 fx): 熱さ（期待度）の抽選をエンジンに追加（heat/enemy/bg/push）`

### Task B: 演出シナリオ（純粋）

**Files:** Create `js/slot-scenario.js`（UMD `SlotScenario`）、`test/slot-scenario.test.js`。`js/slot-fx.js` は役目が移るので削除する（`slot.js` の参照は Task D で差し替える）。

- `build(ctx, rng)` → `{ lever: [steps], stop1: [...], stop2: [...], stop3: [...], after: [...], announce: 'stop3'|'nextLever'|'battle'|null }`
- `ctx` の中身:
  - `mode`（public mode）、`stage`
  - `heat`、`koyaku`、`cue`、`events`
  - `win`: このゲームで告知すべき当選。`cue.reveal` が at/cz/cz_win/continue のとき、または `at_start` があるとき。
- **ステップ**は `{ type, color?, n?, text?, ... }`。
  - `type`: `telop` / `serif` / `cutin`（n 回）/ `stepup`（段数）/ `flash` / `tint` / `leverSound` / `reelDelay` / `reelDark` / `reelHold` / `push`（kind: press/long/mash）/ `battle`（phase, enemy）/ `revive` / `blackout` / `rainbow` / `kyuin` / `freeze` / `rareSign`（違和感）など
  - 種類は増やしてよい。仕様書の「部品」の表を網羅すること。
- **発展の規則:**
  - 低い段階から始め、各タイミングで発展を抽選して、最終的に `heat` の色まで上げる（`heat` は超えない）。
  - 途中止まり・後半発展・復活（当たりのときだけ、低確率）を入れる。
- **頻度:**
  - 通常時で `heat` 0 の外れのゲーム: 約 25〜35% で弱い演出（青以下）
  - 全体: 通常時 約 35%、前兆中 約 70%
- **mode ごとの追加:**
  - バトル（`cue.battle`）は battle ステップを中心にする。
  - CZ・決定フェーズ・継続チャレンジ・AT は、仕様書の第3節の演出ステップを返す。
    - 上乗せの玉（`orb`、color）と、割れた後の `uwanose`（量）
    - `sevenFly`、「あと○個」の `remain`、最終ゲームの `push`
    - `navi`、`kiwamiUp` など
- **告知のタイミング:** 当選時は 第3停止 60 / 次ゲームのレバー 25 / バトル 15 で決める。
  - 次ゲームのレバーで告知する場合、画面はそれを覚えておき、次のゲームの lever で告知する。
- **テスト:**
  - 確定（rainbow/blackout/freeze）は `win` のときだけ。
  - どのステップの色も `heat` を超えない（告知を除く）。
  - 頻度が目安の範囲に入る（多数回）。
  - あらゆる mode・heat・小役の組み合わせで例外が出ない。
  - 決定フェーズで上乗せがあるときは `uwanose` ステップが必ずある。
  - 継続チャレンジの最終ゲームには `push` がある。
- コミット: `feat(slot v2 fx): 演出シナリオ（発展・復活・頻度・告知タイミング）`

### Task C: 音（合成音の代わり＋マニフェスト）

**Files:** Create `js/slot-audio.js`（ブラウザ専用 `window.SlotAudio`）、`sounds/manifest.json`（最初は `{}`）

- `SlotAudio.init()`、`play(name, opts)`、`bgm(name|null)`、`setMuted(bool)`、`setVolume(0..1)`、`isMuted()`
- ミュートが初期値。設定は localStorage に保存する（try/catch）。
- 最初のユーザー操作で AudioContext を resume する。
- マニフェストに名前があればファイルを再生し（デコードしてキャッシュ）、なければ合成音を鳴らす。
  - 合成音は、仕様書の第4節にある全部の名前について、それらしい音を作る（例: `bell` = 明るい2音、`kyuin` = 上昇スイープ、`gako` = 低いノイズの衝撃、`freeze` = 低い持続音 → 上昇）。
- n 倍速のときは、同じ音を 100ms 以内に重ねない。
- BGM は、合成音の短いループ（AT 用と極用の2種類）、またはマニフェストのファイルをループ再生する。
- コミット: `feat(slot v2 fx): 音（SlotAudio・合成音の代わり・ミュート・BGM）`

### Task D: 演出の部品（DOM）と組み込み

**Files:** Create `js/slot-stage.js`（`window.SlotStage`）、Modify `js/slot.js`、`js/slot-view.js`、`slot.html`（CSS・🔇ボタン・音量・script 順）、delete `js/slot-fx.js`（参照を消す）

- **`SlotStage.play(step)`**: ステップごとの描画・アニメーションを行い、終わりを待つ Promise を返す。音も鳴らす（`SlotAudio.play`）。
- **部品**（仕様書の第2・3節、全部）:
  - テロップ・セリフ・カットイン（1〜3回。他人のアバターを含む）
  - ステップアップ（1〜5段）、フラッシュ・色変化
  - リール演出（遅れ・消灯・止まらない）
  - PUSH ボタン（単押し・長押しのゲージ・連打メーター。オートや n 倍速のときは自動で押す）
  - バトル（敵の強さ・チャンス演出・決着）、復活
  - ブラックアウト・レインボー・キュイン・フリーズ（リール逆回転）
  - レア小役の違和感（停止音・枠の光）
  - 上乗せの玉 → +NG（大きさで見せ方を変える・画面揺れ）、カウンターのカウントアップ、決定フェーズの合計
  - 7 の飛翔 → メーター、「あと○個」、最終ゲームの PUSH、逆転（7-7-7 → 虹）、失敗
  - CZ の帯、極のテーマ
- **`slot.js`:**
  - spin の応答を受けたら `SlotScenario.build` を呼ぶ。
  - lever / 各停止 / 全停止後のタイミングで、ステップを順に再生する（停止ボタンを押したタイミングで、そのタイミングの演出を再生してから止める）。
  - 次ゲームのレバーで告知する分は、覚えておいて次のゲームで再生する。
  - 音: レバー・停止・リプレイ・ベル・払い出し（枚数分 `payout_tick`）・ナビ・AT の BGM（極は別曲）。
  - 🔇/🔊 ボタンと音量スライダーを付ける（台の画面）。
- **n 倍速:** CSS のアニメーションの長さを `--slot-speed` で割る。
- **v1・第1弾の修正を壊さないこと:**
  - auth のリスナーを mount より前に登録
  - gen による古い結果の破棄
  - try/finally
  - 押し順の楽観表示
  - 終了画面の 600ms の保護
  - ヘッダーの重なり対策
- **確認:**
  - `npm test`。
  - デモ＋8倍速＋強制メニューで、通常時（演出の頻度を目視で確認）・前兆（本物・ガセ）・バトル・CZ・決定フェーズ（上乗せ各サイズ）・AT・継続チャレンジ（途中継続・逆転・失敗）・極・エンディングを通す。
  - 例外がないこと。
  - スクリーンショットを `scratchpad/shots-fx/` に保存する（部品ごと）。
  - 音: ミュート解除後、各音が鳴る（ヘッドレスでは AudioContext の呼び出しで例外が出ないことまで）。
- コミット: `feat(slot v2 fx): 演出の部品と組み込み（期待度・発展・AT/チャレンジ/CZ演出・音）`（分けてもよい）

### Task E: 音素材の候補と試聴ページ

**Files:** Create `slot-sounds.html`（試聴ページ）。候補ファイルは `sounds/candidates/` に置いて `.gitignore` する（コミットしない）。

- **素材集め:** CC0 の素材を、scratchpad の新しい空フォルダにダウンロードして展開する。
  - Kenney の音素材パック（Interface Sounds、Casino Audio、Impact Sounds、Digital Audio、Music Jingles など。kenney.nl。ライセンスが CC0 であることを確認する）
  - 必要なら freesound の CC0 素材（API キーなしで取れる範囲で）
- 用途の名前ごとに、それらしい候補を2〜3個選び、ogg か mp3 で `sounds/candidates/<name>/` に置く。
- **`slot-sounds.html`:**
  - 名前ごとに候補を並べ、▶ ボタンで試聴できるようにする。合成音（今の音）も候補に入れる。
  - ラジオボタンで選び、選んだ結果の JSON（`{ name: 'candidates/xxx.ogg' | 'synth' }`）をコピーできるように表示する。
  - 「この JSON を Claude に送ってください」と表示する。
- 候補の一覧と出典 URL・ライセンスを、ページ内と `sounds/candidates/SOURCES.md`（コミットしない）に書く。
- コミット: `feat(slot v2 fx): 音素材の試聴ページ（候補はコミットしない）`
- ユーザーの選定を受けたら（別のタスク）: 選ばれたファイルを `sounds/` に入れ、`manifest.json`・`sounds/CREDITS.md` を作ってコミットする。

### Task F: ドキュメント

- `.claude/skills/slot-system.md` に、熱さ・シナリオ・部品・音・試聴ページの節を追加する。
- コミット: `docs(slot v2 fx): slot-system.md に演出と音を追記`

## 実行メモ

- Task A・B・D は判断が要るので、性能の高いモデルで行う。C・E・F は標準のモデルでよい。
- Task E は、A〜D と独立なので並行してよい（触るファイルが重ならない）。
- 各 Task の後にレビューを行う。main への push はユーザーの承認を得てから。
