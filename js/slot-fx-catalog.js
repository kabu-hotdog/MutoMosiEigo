// 演出の一覧（確認ページ slot-fx.html の名前・分類・見本）。UMD（ブラウザは window.SlotFxCatalog、テストは require）。
// E(type, 名前, 分類, タイミング, 場面, 熱さの色, 見本のステップ)
//   type     = SlotStage に register された step type（js/slot-stage*.js）
//   タイミング = 'lever' | 'stop1' | 'stop2' | 'stop3' | 'after' | 'next'（確認ページで見せる時点。シナリオがふつう出す所。next = 次のレバーの後告知）
//   場面     = 'normal' | 'zencho' | 'cz' | 'hikimodoshi' | 'decide' | 'at' | 'challenge' | 'battle' | 'promo'（X の場面がないときの液晶の見た目）
//   熱さの色 = シナリオが出す色（[] = 色なし）。確定演出（announce）は 5 だけ
//   見本     = シナリオが実際に作ったステップ（type 以外のフィールド）。確認ページは color だけ選んだ熱さに差し替える
// X(type, 場面) = その見本が出たゲームの辻褄（確認ページはこのとおりに液晶・リールを作る。結果やメダルには関わらない）:
//   state  = レバーの時点の液晶（public state のうち液晶が使う所: mode・stage・sinceHit・cz/decide/challenge/hiki・atLeft・atGain・atSets・kiwami・endingShown）
//   cue    = バトルの液晶（{ battle: 何ゲーム目, enemy: 1〜3, promoBattle }）。endCue = 全停止後もバトルの液晶のまま
//   reels  = { koyaku, sevens, sevenLine, reach, navi（押し順）, order（ナビなしの押し順）, payout, silent（無音の停止） } → Reels.stopsFor / reachStops
//   seq    = { lever / stop1〜3 / after / next: [ステップ…] } 同じゲームの構造の演出（カウンター・ナビ・帯・バトル・7 の飛翔・上乗せ・同じ type）。
//            '$' がこの演出の位置。block: true は見せ終わるまで待つ（slot.js と同じ）
//   after  = 全停止後（演出の後）の液晶。hidden = 後告知で当たる前の見た目のまま。next: true = 前のゲームの液晶で次のレバーに告知 → after
// 新しい演出を足したら: ここに E(...) を 1 行足す（足し忘れても確認ページの「その他」に type のまま出る。
// test/slot-fx-catalog.test.js が「シナリオが出せる type は全部ここにある」ことを確かめる）。
// 場面 X(...) は node scripts/slot-fx-context.js が本物のゲームから作り直す（E のタイミング・場面・見本も同じゲームのものになる。slot-system.md の「演出の確認ページ」）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotFxCatalog = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var CATS = [
    ['yokoku', '予告・発展'], ['kokuchi', '告知・確定'], ['at', 'AT・決定フェーズ'], ['challenge', '継続チャレンジ（7集め）'], ['cz', 'CZ・引き戻し'], ['battle', 'バトル'],
    ['iwakan', '違和感・矛盾'], ['fx4', '第4弾（§8・§9）'], ['fx5a', '第5弾（§11）'], ['fx5b', '第5弾（§12）'], ['fx5c', '第5弾（§13 小さな演出）'],
    ['fx6a', '第6弾（§15-A 勉強・模試）'], ['fx6b', '第6弾（§15-B）'], ['fx7', '第7弾（§16 学校行事・台の外）'], ['other', 'その他']
  ];
  var ENTRIES = {};
  function E(type, name, cat, at, scene, colors, step) { ENTRIES[type] = { type: type, name: name, cat: cat, at: at, scene: scene, colors: colors, step: step }; }
  function X(type, ctx) { if (ENTRIES[type]) ENTRIES[type].ctx = ctx; }
  // ── 予告・発展 ──
  E("telop", "テロップ", "yokoku", "after", "battle", [0,1,2,3,4,5], {"color":5,"text":"勝利！","sound":"fanfare","announce":true});
  E("serif", "セリフ", "yokoku", "stop3", "at", [0,1,2,3,4,5], {"color":5,"text":"激アツ！！"});
  E("cutin", "カットイン", "yokoku", "stop3", "zencho", [1,2,3,4,5], {"n":3,"color":5,"rival":true,"sound":"cutin"});
  E("stepup", "ステップアップ", "yokoku", "stop3", "normal", [1,2,3,4], {"level":5,"color":4,"sound":"stepup","reverse":true});
  E("flash", "フラッシュ", "yokoku", "stop3", "at", [0,1,2,3,4,5], {"color":5,"sound":"gako"});
  E("tint", "液晶の色", "yokoku", "stop3", "at", [1,2,3,4,5], {"color":5});
  E("leverSound", "レバー音の変化", "yokoku", "next", "battle", [2,3], {"tone":"silent","color":3,"sound":null,"announce":true});
  E("reelDelay", "リールの遅れ", "yokoku", "lever", "zencho", [3], {"color":3,"ms":400});
  E("reelDark", "リール消灯", "yokoku", "stop1", "zencho", [3], {"color":3,"sound":"blackout"});
  E("reelHold", "リールが止まらない", "yokoku", "stop2", "normal", [4], {"color":4,"ms":1200,"sound":"freeze"});
  E("zenchoAura", "前兆のざわつき", "yokoku", "lever", "zencho", [0], {"color":0});
  E("stageChange", "ステージの移動", "yokoku", "lever", "normal", [], {"dir":"up","from":"day","to":"evening","sound":"stepup"});
  E("btnTint", "ボタン色変化", "yokoku", "lever", "battle", [2,3,4,5], {"color":5});
  E("symGold", "図柄変化（金）", "yokoku", "stop3", "normal", [3,4], {"color":4});
  E("surpriseNavi", "サプライズナビ", "yokoku", "lever", "normal", [], {"order":[1,0,2],"sound":"push_appear"});
  E("push", "PUSH ボタン", "yokoku", "after", "challenge", [3,4,5], {"kind":"long","color":5,"sound":"push_appear","decisive":true});
  E("rareSign", "レア役の違和感", "yokoku", "stop1", "at", [], {"koyaku":"watermelon","sound":"reel_stop_special","lamp":"glow"});
  // ── 告知・確定 ──
  E("revive", "復活", "kokuchi", "after", "cz", [], {"sound":"kyuin","announce":true});
  E("blackout", "暗転", "kokuchi", "after", "cz", [], {"ms":900,"sound":"blackout","announce":true});
  E("rainbow", "虹の告知", "kokuchi", "after", "battle", [], {"text":"極 AT確定！！","sound":"fanfare","announce":true});
  E("kyuin", "キュイン／ガコッ", "kokuchi", "after", "battle", [], {"variant":"kyuin","sound":"kyuin","announce":true});
  E("freeze", "フリーズ", "kokuchi", "lever", "battle", [], {"ms":3000,"reverse":true,"sound":"freeze","announce":true});
  E("premium", "プレミア", "kokuchi", "after", "cz", [], {"text":"PREMIUM","sound":"premium","announce":true});
  E("reachMe", "リーチ目", "kokuchi", "stop3", "battle", [], {"sound":null,"announce":true});
  E("timeStop", "時間停止", "kokuchi", "after", "cz", [], {"sound":"timestop","announce":true});
  E("leverFly", "レバーが吹っ飛ぶ", "kokuchi", "after", "cz", [], {"sound":"gako","announce":true});
  E("kiwamiGrand", "極昇格の大演出", "kokuchi", "after", "challenge", [], {"reason":"continue","text":"極","sound":null,"announce":true});
  E("kiwamiUp", "極 昇格（短い）", "kokuchi", "after", "promo", [], {"text":"極 昇格！","sound":"kiwami_up","announce":true});
  // ── AT・決定フェーズ ──
  E("navi", "ナビ", "at", "lever", "decide", [], {"order":[1,0,2],"sound":"navi"});
  E("naviHidden", "ナビ消失", "at", "lever", "decide", [], {"sound":"navi"});
  E("orb", "上乗せの玉", "at", "stop2", "decide", [0,1,2,3,4], {"phase":"up","color":4,"sound":"stepup"});
  E("uwanose", "上乗せ", "at", "after", "at", [0,1,3,4], {"amount":10,"size":"xs","color":4,"shake":false,"kiwami":true,"late":false,"phase":"at","cutin":true,"sound":"uwanose_small","announce":true});
  E("counter", "カウンター", "at", "after", "decide", [], {"target":"decide","add":4});
  E("decideTotal", "決定フェーズの合計", "at", "after", "decide", [], {"total":23,"sound":"fanfare","kiwami":false});
  E("smallUp", "毎ゲームの小さな上乗せ", "at", "stop3", "decide", [], {"amount":4,"sound":"payout_tick"});
  E("sevenLineUwanose", "7-7-7 で上乗せ", "at", "stop3", "decide", [0], {"amount":10,"color":0,"sound":"gako","announce":true});
  E("extend", "決定フェーズ延長", "at", "after", "decide", [], {"games":5,"text":"延長！","sound":"uwanose_big","announce":true});
  E("intrude", "乱入", "at", "after", "promo", [], {"text":"極おめでとう！！","sound":"cutin"});
  E("ending", "ENDING", "at", "after", "at", [], {"text":"ENDING","sound":"ending"});
  E("challengeStart", "継続チャレンジ開始", "at", "after", "at", [], {"bg":1,"text":"普通","sound":"telop"});
  // ── 継続チャレンジ（7集め） ──
  E("sevenRoulette", "7予告ルーレット", "challenge", "lever", "challenge", [], {"count":1,"mystery":false,"sound":"stepup","under":0});
  E("sevenTenpai", "7テンパイ", "challenge", "stop1", "challenge", [], {});
  E("sevenHeart", "メーターの鼓動", "challenge", "lever", "challenge", [], {"got":6,"n":1,"sound":"heartbeat"});
  E("sevenRain", "7の雨", "challenge", "lever", "challenge", [0,1,2,3,4], {"color":4,"text":"7が来る…!?"});
  E("sevenFly", "7の飛翔", "challenge", "after", "challenge", [0,1,2,3,4,5], {"count":2,"got":7,"color":5,"sound":"seven_get"});
  E("remain", "あと○個", "challenge", "after", "challenge", [], {"n":2,"gamesLeft":3,"sound":"telop"});
  E("lastGame", "ラスト1G", "challenge", "lever", "challenge", [], {"text":"ラスト1G","reversal":false,"need":2,"sub":"あと 2 個！","sound":"telop"});
  E("reversal777", "逆転 7-7-7", "challenge", "after", "challenge", [], {"sound":"reversal","announce":true});
  E("fail", "失敗", "challenge", "after", "challenge", [], {"kind":"challenge","remain":1,"text":"あと1個…","sound":"at_end"});
  E("retry", "再チャレンジ", "challenge", "after", "challenge", [], {"remain":1,"text":"もう一回！","sound":"kyuin","announce":true});
  E("bonusStart", "ボーナスタイム開始", "challenge", "after", "challenge", [], {"text":"継続確定！","games":0,"sound":"kiwami_up","announce":true});
  E("bonusSeven", "ボーナスの7", "challenge", "after", "challenge", [], {"count":2,"games":16,"sound":"seven_get","announce":true});
  E("bonusEnd", "ボーナスタイム終了", "challenge", "after", "challenge", [], {"extra":6,"games":48,"sound":"fanfare","announce":true});
  E("meterOverflow", "溢れたメーター", "challenge", "lever", "challenge", [], {});
  // ── CZ・引き戻し ──
  E("czBand", "CZ の帯", "cz", "lever", "cz", [0], {"left":9,"color":0});
  E("czPush", "CZ の PUSH", "cz", "after", "cz", [3,4,5], {"kind":"press","color":5,"sound":"push_appear","decisive":true});
  E("hikiBand", "引き戻しゾーンの帯", "cz", "lever", "hikimodoshi", [0], {"left":1,"last":false,"color":0});
  // ── バトル ──
  E("battle", "バトル開始・決着", "battle", "lever", "battle", [0], {"phase":"start","round":1,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":100,"meMax":100,"enemy":60,"enemyMax":60},"party":[],"joinsStart":[],"gauge":16,"gN":1,"gSp":-1,"field":"early","wave":0,"charged":false,"odd":null});
  E("hp", "HP バトルの攻防", "battle", "stop1", "battle", [0,1,2,3,4,5], {"who":"me","kind":"crit","hits":[14],"dealt":14,"from":{"me":58,"meMax":100,"enemy":22,"enemyMax":60},"to":{"me":58,"meMax":100,"enemy":8,"enemyMax":60},"enemy":1,"color":5,"sound":"gako","lock":true,"combo":2,"gi":0,"cheer":{"slot":0,"text":"ファイト！"}});
  // ── 違和感・矛盾 ──
  E("telopGlitch", "テロップの書き換え", "iwakan", "after", "normal", [], {"text":"残念…","flash":"確定","announce":true});
  E("silentStop", "無音停止", "iwakan", "stop1", "battle", [], {"announce":true});
  E("lampDark", "ランプの裏切り（真っ暗）", "iwakan", "stop2", "battle", [], {});
  E("lampOnly", "ランプだけ金", "iwakan", "lever", "zencho", [4], {"color":4});
  // ── 第4弾（§8・§9） ──
  E("avatarAct", "アバターのしぐさ", "fx4", "lever", "zencho", [0], {"act":"look","color":0});
  E("bgProp", "背景の小物", "fx4", "lever", "zencho", [0,1,2], {"kind":"star","color":2});
  E("coinSound", "コイン音予告", "fx4", "lever", "cz", [1], {"color":1,"sound":"coin"});
  E("avatarJump", "アバターのジャンプ", "fx4", "lever", "zencho", [1,2], {"n":2,"color":2});
  E("countdown", "先読みカウントダウン", "fx4", "lever", "normal", [0], {"n":4,"color":0,"sound":"countdown"});
  E("herd", "群れ予告", "fx4", "lever", "normal", [3,4], {"n":15,"color":4,"sound":"herd","hold":true});
  E("lcdCrack", "液晶のひび割れ", "fx4", "stop3", "zencho", [3,4], {"phase":3,"color":4,"sound":"shatter","hold":true});
  E("gimmickDrop", "役物落下", "fx4", "lever", "zencho", [3,4], {"full":true,"color":4,"sound":"gako","hold":true});
  E("reelRespin", "リール再回転", "fx4", "after", "zencho", [4], {"color":4,"sound":null});
  E("reelShadow", "リールの影", "fx4", "lever", "normal", [0], {"color":0});
  E("weather", "天気の変化", "fx4", "lever", "normal", [0,1,2], {"kind":"thunder","color":2,"sound":"thunder"});
  E("pencil", "鉛筆カチカチ", "fx4", "lever", "zencho", [1], {"color":1,"sound":null});
  E("chalk", "黒板チョーク", "fx4", "lever", "zencho", [1,2,3], {"text":"来るぞ","red":true,"color":3});
  E("treasure", "宝箱", "fx4", "stop3", "zencho", [2,3,4], {"phase":"open","chest":"gold","color":4,"empty":false,"sound":null});
  E("spectators", "観戦者", "fx4", "lever", "normal", [3,4], {"n":5,"color":4,"hold":true});
  E("phoneNotif", "スマホ通知", "fx4", "lever", "normal", [3,4], {"n":3,"color":4,"sound":null});
  E("testReturn", "テスト返却", "fx4", "after", "cz", [3,4,5], {"score":100,"color":5,"sound":null,"announce":true});
  E("specialBgm", "楽曲変化", "fx4", "lever", "zencho", [4], {"color":4,"sound":null});
  // ── 第5弾（§11） ──
  E("lcdNoise", "液晶ノイズ", "fx5a", "lever", "normal", [0], {"color":0});
  E("avatarFace", "アバターの表情", "fx5a", "lever", "normal", [0,1], {"face":"serious","color":1});
  E("vibrate", "スマホの振動", "fx5a", "lever", "zencho", [1,3], {"long":true,"color":3});
  E("petals", "花びら", "fx5a", "lever", "zencho", [2,3,4], {"n":40,"color":4});
  E("timeSignal", "時報", "fx5a", "lever", "normal", [2,3], {"chimes":3,"color":3,"sound":null});
  E("mobTalk", "モブの会話", "fx5a", "lever", "zencho", [3], {"color":3});
  E("expectMeter", "期待度メーター", "fx5a", "after", "cz", [3,4,5], {"pct":100,"color":5,"sound":null,"announce":true});
  E("examStage", "試験会場ステージ", "fx5a", "lever", "zencho", [4], {"color":4,"sound":null,"hold":true});
  E("passBoard", "合格発表", "fx5a", "after", "cz", [4,5], {"found":true,"color":5,"sound":null,"announce":true});
  E("cabinetFlip", "台が逆さま", "fx5a", "after", "cz", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── 第5弾（§12） ──
  E("reelFlicker", "リールの照明のちらつき", "fx5b", "lever", "normal", [0], {"color":0});
  E("humming", "鼻歌", "fx5b", "lever", "normal", [0,1], {"n":2,"color":1});
  E("eraserBits", "消しゴムのカス", "fx5b", "lever", "normal", [1], {"color":1});
  E("stickyNote", "付箋", "fx5b", "lever", "zencho", [1,2,3], {"notes":[2,3],"color":3});
  E("cameraZoom", "カメラのズーム", "fx5b", "lever", "normal", [2], {"color":2});
  E("omenCard", "予言カード", "fx5b", "lever", "cz", [3,4], {"card":"sun","color":4,"hold":true});
  E("lightning", "落雷", "fx5b", "lever", "normal", [3,4], {"n":2,"color":4,"sound":"thunder","hold":true});
  E("stamp", "「よくできました」スタンプ", "fx5b", "after", "cz", [4,5], {"hanamaru":true,"color":5,"sound":null,"announce":true});
  E("stopMerge", "停止ボタンの合体", "fx5b", "lever", "zencho", [4], {"color":4,"sound":"push_appear"});
  E("allSeven", "全部7", "fx5b", "after", "hikimodoshi", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── 第5弾（§13 小さな演出） ──
  E("stretch", "伸び", "fx5c", "lever", "zencho", [0], {"color":0});
  E("memo", "メモ", "fx5c", "lever", "normal", [0], {"color":0});
  E("butterfly", "ちょうちょ", "fx5c", "lever", "zencho", [0], {"color":0});
  E("sevenGlint", "7 がキラッ", "fx5c", "lever", "normal", [0], {"color":0});
  E("highStop", "高い停止音", "fx5c", "lever", "normal", [0], {"color":0,"reel":3});
  E("lcdBright", "液晶の明るさの揺らぎ", "fx5c", "lever", "normal", [0], {"color":0});
  E("fastClouds", "雲が速くなる", "fx5c", "lever", "normal", [0], {"color":0});
  E("sneeze", "くしゃみ", "fx5c", "lever", "normal", [0], {"color":0});
  E("dotsBubble", "「…」吹き出し", "fx5c", "lever", "normal", [0,1], {"color":1});
  E("pageFlip", "本のページめくり", "fx5c", "lever", "zencho", [0,1], {"color":1});
  E("oneLamp", "ランプが 1 つ点滅", "fx5c", "lever", "zencho", [0,1], {"color":1});
  E("lookBack", "振り向く", "fx5c", "lever", "normal", [1], {"color":1});
  E("skyGlint", "空のキラッ", "fx5c", "lever", "zencho", [1], {"color":1});
  E("coffee", "コーヒーの湯気", "fx5c", "lever", "normal", [1], {"color":1});
  E("doodle", "落書き", "fx5c", "lever", "normal", [1], {"color":1});
  E("alarm", "目覚まし", "fx5c", "lever", "zencho", [1,2], {"color":2});
  E("waveHand", "手を振る", "fx5c", "lever", "normal", [1,2], {"color":2,"n":2});
  E("hmm", "「ん？」", "fx5c", "lever", "zencho", [2], {"color":2});
  E("frameTint", "リール枠の色", "fx5c", "lever", "normal", [2], {"color":2});
  E("mobStop", "モブが立ち止まる", "fx5c", "lever", "zencho", [2], {"color":2});
  // ── 第6弾（§15-A 勉強・模試） ──
  E("leadBreak", "シャーペンの芯", "fx6a", "lever", "hikimodoshi", [0], {"reel":3,"color":0});
  E("eraser", "黒板消し", "fx6a", "lever", "cz", [0,1], {"trace":true,"color":1});
  E("pencilRoll", "鉛筆が転がる", "fx6a", "lever", "zencho", [0,2], {"up":true,"color":2});
  E("nightSnack", "夜食", "fx6a", "lever", "normal", [1], {"color":1});
  E("wordCard", "単語カード", "fx6a", "lever", "zencho", [1,2,3], {"level":3,"color":3});
  E("highlighter", "蛍光ペン", "fx6a", "lever", "normal", [1,2,3], {"ink":"pink","color":3});
  E("snack", "差し入れ", "fx6a", "lever", "zencho", [2], {"color":2});
  E("flipbook", "パラパラ漫画", "fx6a", "lever", "cz", [2,3], {"goal":true,"color":3});
  E("pomodoro", "ポモドーロタイマー", "fx6a", "lever", "normal", [3,4], {"ringAt":20,"color":4,"hold":true});
  E("mathBoard", "黒板の数式", "fx6a", "lever", "zencho", [3,4], {"answer":777,"color":4,"hold":true});
  E("mockGrade", "模試の判定", "fx6a", "after", "cz", [2,3,4,5], {"grade":"S","color":5,"announce":true});
  E("examPaper", "問題用紙", "fx6a", "lever", "zencho", [3,4], {"color":4,"hold":true});
  E("sokomade", "「そこまで！」", "fx6a", "stop3", "hikimodoshi", [4], {"color":4,"hold":true});
  E("shootingStars", "流れ星", "fx6a", "lever", "zencho", [3,4], {"n":2,"color":4,"hold":true});
  E("omamori", "お守り", "fx6a", "lever", "zencho", [4], {"color":4,"hold":true});
  E("redPen", "赤ペンの丸付け", "fx6a", "after", "cz", [4,5], {"marks":["o","o","hana"],"color":5,"announce":true});
  E("perfectPapers", "満点の答案", "fx6a", "after", "cz", [5], {"color":5,"sound":"kyuin","announce":true});
  E("ovation", "スタンディングオベーション", "fx6a", "after", "hikimodoshi", [5], {"color":5,"announce":true});
  E("zawa", "ざわめき", "fx6a", "lever", "normal", [3,4], {"n":14,"color":4,"hold":true});
  // ── 第6弾（§15-B） ──
  E("numberFx", "意外な場所の数字", "fx6b", "after", "hikimodoshi", [1,2,3,4,5], {"kind":"rainbow","target":"games","color":5,"announce":true});
  E("notifFlood", "通知が鳴り止まない", "fx6b", "after", "hikimodoshi", [3,4,5], {"n":999,"color":5,"announce":true});
  E("spinButtons", "回転ボタン", "fx6b", "lever", "zencho", [4], {"color":4});
  E("shadowBreak", "影が突き破る", "fx6b", "after", "cz", [4,5], {"color":5,"announce":true});
  E("fake777", "偽の 7 揃い", "fx6b", "after", "normal", [5], {"color":5,"sound":"kyuin","announce":true});
  E("avatarLine", "図柄揃い（アバター）", "fx6b", "after", "cz", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── 第7弾（§16 学校行事・台の外） ──
  E("penSpin", "ペン回し", "fx7", "lever", "zencho", [0,1], {"success":true,"color":1});
  E("headerWink", "ヘッダーのアバター", "fx7", "lever", "normal", [0,1], {"n":2,"color":1});
  E("windowWeather", "窓の外の天気", "fx7", "lever", "normal", [0,2], {"sun":true,"color":2});
  E("announcement", "校内放送", "fx7", "lever", "zencho", [0,2], {"me":true,"color":2});
  E("magnets", "マグネット", "fx7", "lever", "normal", [1,2,3], {"n":3,"color":3});
  E("capsule", "カプセルトイ", "fx7", "lever", "zencho", [2,3], {"color":3});
  E("vending", "当たり付き自販機", "fx7", "lever", "zencho", [1,2,4], {"hit":true,"color":4,"hold":true});
  E("tamaire", "玉入れ", "fx7", "lever", "zencho", [3], {"n":6,"color":3});
  E("tabTitle", "ブラウザのタブ", "fx7", "lever", "zencho", [3,4], {"seven":true,"color":4,"hold":true});
  E("examTimer", "試験の残り時間", "fx7", "lever", "zencho", [3,4], {"to":"10s","color":4,"hold":true});
  E("relay", "リレーのバトン", "fx7", "lever", "normal", [3,4], {"legs":3,"color":4});
  E("festivalSign", "文化祭の看板", "fx7", "lever", "cz", [2,3,4], {"parts":3,"color":4});
  E("cursorBolt", "マウスカーソル", "fx7", "lever", "zencho", [4], {"color":4});
  E("homeVisit", "家庭訪問", "fx7", "lever", "zencho", [4], {"color":4,"hold":true});
  E("diploma", "卒業証書", "fx7", "lever", "hikimodoshi", [4], {"color":4,"hold":true});
  E("schoolWindows", "校舎の窓", "fx7", "after", "cz", [4,5], {"letters":true,"color":5,"announce":true});
  E("textbookReels", "教科書のリール", "fx7", "after", "cz", [5], {"color":5,"sound":"kyuin","announce":true});
  E("pageRainbow", "ページ全体が虹色", "fx7", "after", "hikimodoshi", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── その他 ──
  E("replayPop", "REPLAY の表示", "other", "after", "normal", [], {});
  // ── 場面（同じゲームの液晶・リール・構造の演出）── 自動生成（本物のエンジン・シナリオを回して、その演出が出たゲームを記録）
  X("alarm", {"state":{"mode":"normal","stage":"zencho","sinceHit":168},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":169}});
  X("allSeven", {"state":{"mode":"hikimodoshi","atSets":4,"hiki":{"left":4},"atGain":689},"reels":{"koyaku":"chance","payout":1},"seq":{"lever":[{"type":"hikiBand","left":3,"last":false,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":5,"decide":{"total":0,"left":6},"atGain":687}});
  X("announcement", {"state":{"mode":"normal","stage":"zencho","sinceHit":78},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":79}});
  X("avatarAct", {"state":{"mode":"normal","stage":"zencho","sinceHit":312},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":313}});
  X("avatarFace", {"state":{"mode":"normal","stage":"evening","sinceHit":66},"reels":{"koyaku":"miss","order":[1,0,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":67}});
  X("avatarJump", {"state":{"mode":"normal","stage":"zencho","sinceHit":82},"reels":{"koyaku":"miss","order":[0,1,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":83}});
  X("avatarLine", {"state":{"mode":"cz","cz":{"left":6}},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"czBand","left":5,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("battle", {"state":{"mode":"normal","stage":"zencho","sinceHit":19},"reels":{"koyaku":"miss","order":[0,1,2],"payout":1},"seq":{"lever":["$"],"stop1":[{"type":"hp","who":"me","kind":"guard","hits":[],"dealt":0,"from":{"me":100,"meMax":100,"enemy":60,"enemyMax":60},"to":{"me":100,"meMax":100,"enemy":60,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true,"combo":0}],"stop2":[{"type":"hp","who":"enemy","kind":"hit","hits":[17],"dealt":17,"from":{"me":100,"meMax":100,"enemy":60,"enemyMax":60},"to":{"me":83,"meMax":100,"enemy":60,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"me","kind":"hit","hits":[2],"dealt":2,"from":{"me":83,"meMax":100,"enemy":60,"enemyMax":60},"to":{"me":83,"meMax":100,"enemy":58,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true,"combo":1,"gi":0}]},"after":{"mode":"normal","stage":"zencho","sinceHit":20},"cue":{"battle":1,"enemy":1},"endCue":true});
  X("bgProp", {"state":{"mode":"normal","stage":"zencho","sinceHit":55},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":56}});
  X("blackout", {"state":{"mode":"cz","cz":{"left":7}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":6,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("bonusEnd", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":1,"got":10,"bonus":true}},"reels":{"koyaku":"bell","sevens":3,"navi":[1,0,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[1,0,2],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":0,"got":10}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"bonusSeven","count":3,"games":24,"sound":"seven_get","announce":true,"block":true},"$"]},"after":{"mode":"decide","atSets":2,"decide":{"total":48,"left":6},"atGain":66}});
  X("bonusSeven", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":2,"got":8,"bonus":true}},"reels":{"koyaku":"bell","sevens":2,"navi":[0,2,1],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,2,1],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":1,"got":8}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":["$"]},"after":{"mode":"challenge","atSets":1,"challenge":{"left":1,"got":10,"bonus":true}}});
  X("bonusStart", {"state":{"mode":"challenge","atSets":5,"challenge":{"left":5,"got":4},"kiwami":true},"reels":{"koyaku":"bell","sevens":3,"navi":[0,1,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,1,2],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":4,"got":4}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":3,"got":7,"color":2,"sound":"seven_get","block":true},"$"]},"after":{"mode":"challenge","atSets":5,"challenge":{"left":4,"got":7,"bonus":true},"kiwami":true}});
  X("btnTint", {"state":{"mode":"normal","stage":"zencho","sinceHit":47},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"battle","phase":"final","round":10,"enemy":2,"color":0,"sound":"battle_hit","hp":{"me":41,"meMax":100,"enemy":49,"enemyMax":100},"party":[],"joinsStart":[],"gauge":62,"gN":1,"gSp":-1,"field":"late","wave":2,"charged":false,"odd":"qqq"},"$"],"stop1":[{"type":"hp","who":"me","kind":"hit","hits":[13],"dealt":13,"from":{"me":41,"meMax":100,"enemy":49,"enemyMax":100},"to":{"me":41,"meMax":100,"enemy":36,"enemyMax":100},"enemy":2,"color":5,"sound":"battle_hit","lock":true,"combo":2,"gi":0,"qqq":true}],"stop2":[{"type":"hp","who":"enemy","kind":"combo","hits":[2,2],"dealt":4,"from":{"me":41,"meMax":100,"enemy":36,"enemyMax":100},"to":{"me":37,"meMax":100,"enemy":36,"enemyMax":100},"enemy":2,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"enemy","kind":"hit","hits":[4],"dealt":4,"from":{"me":37,"meMax":100,"enemy":36,"enemyMax":100},"to":{"me":33,"meMax":100,"enemy":36,"enemyMax":100},"enemy":2,"color":0,"sound":"battle_hit","lock":true}],"after":[{"type":"battle","phase":"finish","result":"win","enemy":2,"color":0,"sound":"battle_hit","special":false,"from":{"me":33,"meMax":100,"enemy":36,"enemyMax":100},"to":{"me":33,"meMax":100,"enemy":0,"enemyMax":100},"hits":[57],"kind":"crit","dmg":57,"dealt":36,"block":true}]},"after":{"mode":"normal","stage":"day","sinceHit":48},"cue":{"battle":10,"enemy":2},"hidden":true});
  X("butterfly", {"state":{"mode":"normal","stage":"zencho","sinceHit":17},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":18}});
  X("cabinetFlip", {"state":{"mode":"cz","cz":{"left":4}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":3,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("cameraZoom", {"state":{"mode":"normal","stage":"evening","sinceHit":49},"reels":{"koyaku":"miss","order":[2,1,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":50}});
  X("capsule", {"state":{"mode":"normal","stage":"zencho","sinceHit":42},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":43}});
  X("chalk", {"state":{"mode":"normal","stage":"zencho","sinceHit":89},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":90}});
  X("challengeStart", {"state":{"mode":"at","atSets":1,"atLeft":1,"atGain":48},"reels":{"koyaku":"bell","navi":[0,1,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,1,2],"sound":"navi"}],"after":[{"type":"counter","target":"at","add":-1},"$"]},"after":{"mode":"challenge","atSets":1,"challenge":{"left":10,"got":0}}});
  X("coffee", {"state":{"mode":"normal","stage":"day","sinceHit":0},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":1}});
  X("coinSound", {"state":{"mode":"cz","cz":{"left":2}},"reels":{"koyaku":"miss","order":[2,1,0],"payout":1},"seq":{"lever":[{"type":"czBand","left":1,"color":0},"$"]},"after":{"mode":"cz","cz":{"left":1}}});
  X("countdown", {"state":{"mode":"normal","stage":"day","sinceHit":33},"reels":{"koyaku":"bell","order":[2,0,1],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":34}});
  X("counter", {"state":{"mode":"decide","atSets":1,"decide":{"total":2,"left":5},"atGain":-3},"reels":{"koyaku":"miss"},"seq":{"stop3":[{"type":"smallUp","amount":4,"sound":"payout_tick"}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":6,"left":4},"atGain":-3}});
  X("cursorBolt", {"state":{"mode":"normal","stage":"zencho","sinceHit":119},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":120}});
  X("cutin", {"state":{"mode":"normal","stage":"zencho","sinceHit":45},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"cutin","n":1,"color":3,"rival":false,"sound":"cutin","block":true},{"type":"cutin","n":2,"color":4,"rival":false,"sound":"cutin","block":true}],"stop3":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":46}});
  X("czBand", {"state":{"mode":"cz","cz":{"left":10}},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"cz","cz":{"left":9}}});
  X("czPush", {"state":{"mode":"cz","cz":{"left":1}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":0,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("decideTotal", {"state":{"mode":"decide","atSets":1,"decide":{"total":12,"left":1},"atGain":4},"reels":{"koyaku":"miss","sevens":3,"sevenLine":true},"seq":{"stop3":[{"type":"smallUp","amount":1,"sound":"payout_tick"},{"type":"sevenLineUwanose","amount":10,"color":0,"sound":"gako","announce":true}],"after":[{"type":"counter","target":"decide","add":1},{"type":"counter","target":"decide","add":10},"$"]},"after":{"mode":"at","atSets":1,"atLeft":23,"atGain":1}});
  X("diploma", {"state":{"mode":"hikimodoshi","atSets":2,"hiki":{"left":7},"atGain":164},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"hikiBand","left":6,"last":false,"color":0},"$"]},"after":{"mode":"hikimodoshi","atSets":2,"hiki":{"left":6},"atGain":161}});
  X("doodle", {"state":{"mode":"normal","stage":"night","sinceHit":88},"reels":{"koyaku":"miss","order":[0,1,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":89}});
  X("dotsBubble", {"state":{"mode":"normal","stage":"evening","sinceHit":342},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":343}});
  X("ending", {"state":{"mode":"at","atSets":2,"atLeft":80,"atGain":2394},"reels":{"koyaku":"watermelon","payout":6},"seq":{"after":[{"type":"counter","target":"at","add":-1},"$"]},"after":{"mode":"at","atSets":2,"atLeft":79,"atGain":2400,"endingShown":true}});
  X("eraser", {"state":{"mode":"cz","cz":{"left":6}},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"lever":[{"type":"czBand","left":5,"color":0},"$"]},"after":{"mode":"cz","cz":{"left":5}}});
  X("eraserBits", {"state":{"mode":"normal","stage":"day","sinceHit":52},"reels":{"koyaku":"miss","order":[2,1,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":53}});
  X("examPaper", {"state":{"mode":"normal","stage":"zencho","sinceHit":216},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":217}});
  X("examStage", {"state":{"mode":"normal","stage":"zencho","sinceHit":44},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":45}});
  X("examTimer", {"state":{"mode":"normal","stage":"zencho","sinceHit":24},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":25}});
  X("expectMeter", {"state":{"mode":"cz","cz":{"left":6}},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":[{"type":"czBand","left":5,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("extend", {"state":{"mode":"decide","atSets":1,"decide":{"total":58,"left":1},"atGain":10,"kiwami":true},"reels":{"koyaku":"miss","sevens":3,"sevenLine":true},"seq":{"stop3":[{"type":"smallUp","amount":4,"sound":"payout_tick"},{"type":"sevenLineUwanose","amount":10,"color":4,"sound":"gako","announce":true}],"after":[{"type":"counter","target":"decide","add":4},{"type":"counter","target":"decide","add":10},"$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":72,"left":5},"atGain":10,"kiwami":true}});
  X("fail", {"state":{"mode":"challenge","atSets":4,"challenge":{"left":1,"got":4}},"reels":{"koyaku":"bell","sevens":2,"navi":[1,0,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[1,0,2],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":0,"got":4}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":2,"got":6,"color":1,"sound":"seven_get","block":true},"$"]},"after":{"mode":"hikimodoshi","atSets":4,"hiki":{"left":10},"atGain":494}});
  X("fake777", {"state":{"mode":"normal","stage":"day","sinceHit":28},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"after":["$"]},"after":{"mode":"cz","cz":{"left":10}}});
  X("fastClouds", {"state":{"mode":"normal","stage":"day","sinceHit":78},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":79}});
  X("festivalSign", {"state":{"mode":"cz","cz":{"left":6}},"reels":{"koyaku":"miss","order":[0,1,2],"payout":1},"seq":{"lever":[{"type":"czBand","left":5,"color":0},"$"]},"after":{"mode":"cz","cz":{"left":5}}});
  X("flash", {"state":{"mode":"at","atSets":4,"atLeft":13,"atGain":1582,"kiwami":true},"reels":{"koyaku":"cherry","payout":2},"seq":{"stop2":[{"type":"flash","color":0}],"stop3":["$"],"after":[{"type":"uwanose","amount":10,"size":"xs","color":4,"shake":false,"kiwami":true,"late":false,"phase":"at","cutin":true,"sound":"uwanose_small","announce":true,"block":true},{"type":"counter","target":"at","add":9}]},"after":{"mode":"at","atSets":4,"atLeft":22,"atGain":1581,"kiwami":true}});
  X("flipbook", {"state":{"mode":"cz","cz":{"left":5}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":4,"color":0},"$"]},"after":{"mode":"cz","cz":{"left":4}}});
  X("frameTint", {"state":{"mode":"normal","stage":"day","sinceHit":56},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":57},"hidden":true});
  X("freeze", {"state":{"mode":"normal","stage":"zencho","sinceHit":255},"reels":{"koyaku":"replay"},"seq":{"lever":["$",{"type":"battle","phase":"final","round":4,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":21,"meMax":100,"enemy":30,"enemyMax":60},"party":[],"joinsStart":[],"gauge":72,"gN":1,"gSp":-1,"field":"mid","wave":1,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"hit","hits":[6],"dealt":6,"from":{"me":21,"meMax":100,"enemy":30,"enemyMax":60},"to":{"me":21,"meMax":100,"enemy":24,"enemyMax":60},"enemy":1,"color":2,"sound":"battle_hit","lock":true,"combo":1,"gi":0}],"stop2":[{"type":"hp","who":"enemy","kind":"crit","hits":[12],"dealt":12,"from":{"me":21,"meMax":100,"enemy":24,"enemyMax":60},"to":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"enemy","kind":"dodge","hits":[],"dealt":0,"from":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"to":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"after":[{"type":"battle","phase":"finish","result":"win","enemy":1,"color":0,"sound":"battle_hit","special":false,"from":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"to":{"me":9,"meMax":100,"enemy":0,"enemyMax":60},"hits":[37],"kind":"crit","dmg":37,"dealt":24,"block":true}]},"after":{"mode":"decide","atSets":1,"decide":{"total":30,"left":6},"atGain":0,"kiwami":true},"cue":{"battle":4,"enemy":1}});
  X("gimmickDrop", {"state":{"mode":"normal","stage":"zencho","sinceHit":28},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":29}});
  X("headerWink", {"state":{"mode":"normal","stage":"day","sinceHit":141},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":142}});
  X("herd", {"state":{"mode":"normal","stage":"evening","sinceHit":63},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":64}});
  X("highStop", {"state":{"mode":"normal","stage":"day","sinceHit":4},"reels":{"koyaku":"cherry","payout":2},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":5}});
  X("highlighter", {"state":{"mode":"normal","stage":"day","sinceHit":318},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":319}});
  X("hikiBand", {"state":{"mode":"hikimodoshi","atSets":4,"hiki":{"left":2},"atGain":458},"reels":{"koyaku":"miss","order":[0,1,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"hikimodoshi","atSets":4,"hiki":{"left":1},"atGain":456}});
  X("hmm", {"state":{"mode":"normal","stage":"zencho","sinceHit":224},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":225}});
  X("homeVisit", {"state":{"mode":"normal","stage":"zencho","sinceHit":135},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":136}});
  X("hp", {"state":{"mode":"normal","stage":"zencho","sinceHit":52},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"battle","phase":"round","round":9,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":58,"meMax":100,"enemy":22,"enemyMax":60},"party":[{"slot":0,"style":"combo"}],"joinsStart":[],"gauge":79,"gN":1,"gSp":-1,"field":"mid","wave":2,"charged":false,"odd":"fear"}],"stop1":["$"],"stop2":[{"type":"hp","who":"enemy","kind":"crit","hits":[4],"dealt":4,"from":{"me":58,"meMax":100,"enemy":8,"enemyMax":60},"to":{"me":54,"meMax":100,"enemy":8,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true,"fear":true}],"stop3":[{"type":"hp","who":"enemy","kind":"hit","hits":[2],"dealt":2,"from":{"me":54,"meMax":100,"enemy":8,"enemyMax":60},"to":{"me":52,"meMax":100,"enemy":8,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}]},"after":{"mode":"normal","stage":"zencho","sinceHit":53},"cue":{"battle":9,"enemy":1},"endCue":true});
  X("humming", {"state":{"mode":"normal","stage":"evening","sinceHit":42},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":43}});
  X("intrude", {"state":{"mode":"at","atSets":2,"atLeft":40,"atGain":186},"reels":{"koyaku":"bell","order":[2,0,1],"payout":8},"seq":{"lever":[{"type":"naviHidden","sound":"navi"},{"type":"battle","phase":"round","promo":true,"round":10,"enemy":3,"color":0,"sound":"battle_hit","hp":{"me":34,"meMax":100,"enemy":41,"enemyMax":140},"party":[],"joinsStart":[],"gauge":44,"gN":2,"gSp":-1,"field":"late","wave":2,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"hit","hits":[4],"dealt":4,"from":{"me":34,"meMax":100,"enemy":41,"enemyMax":140},"to":{"me":34,"meMax":100,"enemy":37,"enemyMax":140},"enemy":3,"color":3,"sound":"battle_hit","lock":true,"combo":5,"gi":0,"promo":true}],"stop2":[{"type":"hp","who":"enemy","kind":"hit","hits":[6],"dealt":6,"from":{"me":34,"meMax":100,"enemy":37,"enemyMax":140},"to":{"me":28,"meMax":100,"enemy":37,"enemyMax":140},"enemy":3,"color":0,"sound":"battle_hit","lock":true,"promo":true}],"stop3":[{"type":"hp","who":"me","kind":"hit","hits":[5],"dealt":5,"from":{"me":28,"meMax":100,"enemy":37,"enemyMax":140},"to":{"me":28,"meMax":100,"enemy":32,"enemyMax":140},"enemy":3,"color":3,"sound":"battle_hit","lock":true,"combo":1,"gi":1,"promo":true}],"after":[{"type":"battle","phase":"finish","result":"win","promo":true,"enemy":3,"color":0,"sound":"battle_hit","from":{"me":28,"meMax":100,"enemy":32,"enemyMax":140},"to":{"me":28,"meMax":100,"enemy":0,"enemyMax":140},"hits":[8,10,16,7],"kind":"combo","dmg":41,"dealt":32,"block":true},{"type":"counter","target":"at","add":-1},"$"]},"after":{"mode":"at","atSets":2,"atLeft":39,"atGain":191,"kiwami":true},"cue":{"battle":10,"enemy":3,"promoBattle":true}});
  X("kiwamiGrand", {"state":{"mode":"challenge","atSets":2,"challenge":{"left":4,"got":4}},"reels":{"koyaku":"bell","sevens":3,"navi":[1,0,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[1,0,2],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":3,"got":4}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":3,"got":7,"color":2,"sound":"seven_get","block":true},"$"]},"after":{"mode":"challenge","atSets":2,"challenge":{"left":3,"got":7,"bonus":true},"kiwami":true}});
  X("kiwamiUp", {"state":{"mode":"at","atSets":3,"atLeft":33,"atGain":248},"reels":{"koyaku":"bell","navi":[2,0,1],"payout":8},"seq":{"lever":[{"type":"navi","order":[2,0,1],"sound":"navi"},{"type":"battle","phase":"round","promo":true,"round":5,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":38,"meMax":100,"enemy":21,"enemyMax":60},"party":[{"slot":0,"style":"counter"}],"joinsStart":[],"gauge":17,"gN":2,"gSp":0,"field":"mid","wave":2,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"combo","hits":[1,1,2],"dealt":4,"from":{"me":38,"meMax":100,"enemy":21,"enemyMax":60},"to":{"me":38,"meMax":100,"enemy":17,"enemyMax":60},"enemy":1,"color":4,"sound":"gako","lock":true,"special":true,"combo":8,"gi":0,"cheer":{"slot":0,"text":"そこだ！"},"promo":true}],"stop2":[{"type":"hp","who":"enemy","kind":"hit","hits":[5],"dealt":5,"from":{"me":38,"meMax":100,"enemy":17,"enemyMax":60},"to":{"me":33,"meMax":100,"enemy":17,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true,"promo":true}],"stop3":[{"type":"hp","who":"me","kind":"hit","hits":[2],"dealt":2,"from":{"me":33,"meMax":100,"enemy":17,"enemyMax":60},"to":{"me":33,"meMax":100,"enemy":15,"enemyMax":60},"enemy":1,"color":3,"sound":"battle_hit","lock":true,"combo":1,"gi":1,"promo":true}],"after":[{"type":"battle","phase":"finish","result":"win","promo":true,"enemy":1,"color":0,"sound":"battle_hit","from":{"me":33,"meMax":100,"enemy":15,"enemyMax":60},"to":{"me":33,"meMax":100,"enemy":0,"enemyMax":60},"hits":[38],"kind":"crit","dmg":38,"dealt":15,"block":true},"$",{"type":"counter","target":"at","add":-1}]},"after":{"mode":"at","atSets":3,"atLeft":32,"atGain":253,"kiwami":true},"cue":{"battle":5,"enemy":1,"promoBattle":true}});
  X("kyuin", {"state":{"mode":"normal","stage":"zencho","sinceHit":95},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"battle","phase":"final","round":16,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":65,"meMax":100,"enemy":18,"enemyMax":60},"party":[{"slot":0,"style":"magic"},{"slot":1,"style":"magic"},{"slot":2,"style":"magic"}],"joinsStart":[],"gauge":0,"gN":1,"gSp":0,"field":"late","wave":3,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"crit","hits":[10],"dealt":10,"from":{"me":65,"meMax":100,"enemy":18,"enemyMax":60},"to":{"me":65,"meMax":100,"enemy":8,"enemyMax":60},"enemy":1,"color":4,"sound":"gako","lock":true,"special":true,"combo":7,"gi":0}],"stop2":[{"type":"hp","who":"enemy","kind":"hit","hits":[7],"dealt":7,"from":{"me":65,"meMax":100,"enemy":8,"enemyMax":60},"to":{"me":58,"meMax":100,"enemy":8,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"enemy","kind":"crit","hits":[15],"dealt":15,"from":{"me":58,"meMax":100,"enemy":8,"enemyMax":60},"to":{"me":43,"meMax":100,"enemy":8,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"after":[{"type":"battle","phase":"finish","result":"win","enemy":1,"color":0,"sound":"battle_hit","special":false,"from":{"me":43,"meMax":100,"enemy":8,"enemyMax":60},"to":{"me":43,"meMax":100,"enemy":0,"enemyMax":60},"hits":[6,9,11,8],"kind":"combo","dmg":34,"dealt":8,"block":true},"$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":30,"left":6},"atGain":0,"kiwami":true},"cue":{"battle":16,"enemy":1}});
  X("lampDark", {"state":{"mode":"normal","stage":"zencho","sinceHit":802},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"battle","phase":"round","round":2,"enemy":3,"color":0,"sound":"battle_hit","hp":{"me":93,"meMax":100,"enemy":132,"enemyMax":140},"party":[],"joinsStart":[],"gauge":46,"gN":1,"gSp":-1,"field":"early","wave":0,"charged":false,"odd":"surge"}],"stop1":[{"type":"hp","who":"me","kind":"crit","hits":[9],"dealt":9,"from":{"me":93,"meMax":100,"enemy":132,"enemyMax":140},"to":{"me":93,"meMax":100,"enemy":123,"enemyMax":140},"enemy":3,"color":3,"sound":"gako","lock":true,"combo":6,"gi":0,"surge":true}],"stop2":[{"type":"hp","who":"enemy","kind":"hit","hits":[15],"dealt":15,"from":{"me":93,"meMax":100,"enemy":123,"enemyMax":140},"to":{"me":78,"meMax":100,"enemy":123,"enemyMax":140},"enemy":3,"color":0,"sound":"battle_hit","lock":true},"$"],"stop3":[{"type":"hp","who":"enemy","kind":"dodge","hits":[],"dealt":0,"from":{"me":78,"meMax":100,"enemy":123,"enemyMax":140},"to":{"me":78,"meMax":100,"enemy":123,"enemyMax":140},"enemy":3,"color":0,"sound":"battle_hit","lock":true}]},"after":{"mode":"normal","stage":"zencho","sinceHit":803},"cue":{"battle":2,"enemy":3},"endCue":true});
  X("lampOnly", {"state":{"mode":"normal","stage":"zencho","sinceHit":132},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":133}});
  X("lastGame", {"state":{"mode":"challenge","atSets":4,"challenge":{"left":1,"got":5}},"reels":{"koyaku":"bell","navi":[0,1,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,1,2],"sound":"navi"},"$",{"type":"counter","target":"challenge","gamesLeft":0,"got":5}]},"after":{"mode":"hikimodoshi","atSets":4,"hiki":{"left":10},"atGain":469}});
  X("lcdBright", {"state":{"mode":"normal","stage":"evening","sinceHit":41},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":42}});
  X("lcdCrack", {"state":{"mode":"normal","stage":"zencho","sinceHit":303},"reels":{"koyaku":"replay"},"seq":{"stop1":[{"type":"lcdCrack","phase":1,"color":3,"sound":"crack"}],"stop2":[{"type":"lcdCrack","phase":2,"color":3,"sound":"crack"}],"stop3":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":304}});
  X("lcdNoise", {"state":{"mode":"normal","stage":"evening","sinceHit":90},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":91}});
  X("leadBreak", {"state":{"mode":"hikimodoshi","atSets":2,"hiki":{"left":2},"atGain":225},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"hikiBand","left":1,"last":false,"color":0},"$"]},"after":{"mode":"hikimodoshi","atSets":2,"hiki":{"left":1},"atGain":222}});
  X("leverFly", {"state":{"mode":"cz","cz":{"left":2}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":1,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("leverSound", {"state":{"mode":"normal","stage":"day","sinceHit":103},"next":true,"seq":{"next":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("lightning", {"state":{"mode":"normal","stage":"night","sinceHit":671},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":672}});
  X("lookBack", {"state":{"mode":"normal","stage":"day","sinceHit":486},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":487}});
  X("magnets", {"state":{"mode":"normal","stage":"day","sinceHit":82},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":83}});
  X("mathBoard", {"state":{"mode":"normal","stage":"zencho","sinceHit":513},"reels":{"koyaku":"miss","order":[2,1,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":514}});
  X("memo", {"state":{"mode":"normal","stage":"day","sinceHit":116},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":117}});
  X("meterOverflow", {"state":{"mode":"challenge","atSets":2,"challenge":{"left":3,"got":6}},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"counter","target":"challenge","gamesLeft":2,"got":6},"$"]},"after":{"mode":"challenge","atSets":2,"challenge":{"left":2,"got":6}}});
  X("mobStop", {"state":{"mode":"normal","stage":"zencho","sinceHit":102},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":103}});
  X("mobTalk", {"state":{"mode":"normal","stage":"zencho","sinceHit":31},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":32}});
  X("mockGrade", {"state":{"mode":"cz","cz":{"left":1}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":0,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("navi", {"state":{"mode":"decide","atSets":2,"decide":{"total":9,"left":3},"atGain":81},"reels":{"koyaku":"bell","navi":[1,0,2],"payout":8},"seq":{"lever":["$"],"stop3":[{"type":"smallUp","amount":2,"sound":"payout_tick"}],"after":[{"type":"counter","target":"decide","add":2}]},"after":{"mode":"decide","atSets":2,"decide":{"total":11,"left":2},"atGain":89}});
  X("naviHidden", {"state":{"mode":"decide","atSets":3,"decide":{"total":2,"left":5},"atGain":167},"reels":{"koyaku":"bell","order":[0,2,1],"payout":8},"seq":{"lever":["$"],"stop3":[{"type":"smallUp","amount":1,"sound":"payout_tick"}],"after":[{"type":"counter","target":"decide","add":1}]},"after":{"mode":"decide","atSets":3,"decide":{"total":3,"left":4},"atGain":172}});
  X("nightSnack", {"state":{"mode":"normal","stage":"night","sinceHit":130},"reels":{"koyaku":"bell","order":[1,0,2],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":131}});
  X("notifFlood", {"state":{"mode":"hikimodoshi","atSets":3,"hiki":{"left":1},"atGain":284},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"hikiBand","left":0,"last":true,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":4,"decide":{"total":0,"left":6},"atGain":281}});
  X("numberFx", {"state":{"mode":"hikimodoshi","atSets":3,"hiki":{"left":5},"atGain":299},"reels":{"koyaku":"cherry","payout":2},"seq":{"lever":[{"type":"hikiBand","left":4,"last":false,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":4,"decide":{"total":0,"left":6},"atGain":298}});
  X("omamori", {"state":{"mode":"normal","stage":"zencho","sinceHit":125},"reels":{"koyaku":"miss","order":[2,1,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":126}});
  X("omenCard", {"state":{"mode":"cz","cz":{"left":10}},"reels":{"koyaku":"miss","order":[1,0,2],"payout":1},"seq":{"lever":[{"type":"czBand","left":9,"color":0},"$"]},"after":{"mode":"cz","cz":{"left":9}}});
  X("oneLamp", {"state":{"mode":"normal","stage":"zencho","sinceHit":47},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":48}});
  X("orb", {"state":{"mode":"decide","atSets":2,"decide":{"total":126,"left":6},"atGain":83,"kiwami":true},"reels":{"koyaku":"bell","navi":[1,2,0],"payout":8},"seq":{"lever":[{"type":"navi","order":[1,2,0],"sound":"navi"},{"type":"orb","phase":"appear","color":1,"sound":null}],"stop1":[{"type":"orb","phase":"up","color":2,"sound":"stepup"}],"stop2":["$"],"stop3":[{"type":"smallUp","amount":4,"sound":"payout_tick"},{"type":"orb","phase":"break","empty":true,"quiet":true,"color":4,"sound":null}],"after":[{"type":"counter","target":"decide","add":4}]},"after":{"mode":"decide","atSets":2,"decide":{"total":130,"left":5},"atGain":88,"kiwami":true}});
  X("ovation", {"state":{"mode":"hikimodoshi","atSets":1,"hiki":{"left":2},"atGain":74},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":[{"type":"hikiBand","left":1,"last":false,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":2,"decide":{"total":0,"left":6},"atGain":72}});
  X("pageFlip", {"state":{"mode":"normal","stage":"zencho","sinceHit":159},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":160}});
  X("pageRainbow", {"state":{"mode":"hikimodoshi","atSets":1,"hiki":{"left":10},"atGain":45},"reels":{"koyaku":"chance","payout":1},"seq":{"lever":[{"type":"hikiBand","left":9,"last":false,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":2,"decide":{"total":0,"left":6},"atGain":43}});
  X("passBoard", {"state":{"mode":"cz","cz":{"left":5}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":4,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("penSpin", {"state":{"mode":"normal","stage":"zencho","sinceHit":98},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":99}});
  X("pencil", {"state":{"mode":"normal","stage":"zencho","sinceHit":604},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":605}});
  X("pencilRoll", {"state":{"mode":"normal","stage":"zencho","sinceHit":155},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":156}});
  X("perfectPapers", {"state":{"mode":"cz","cz":{"left":1}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":0,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("petals", {"state":{"mode":"normal","stage":"zencho","sinceHit":138},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":139}});
  X("phoneNotif", {"state":{"mode":"normal","stage":"evening","sinceHit":120},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":121}});
  X("pomodoro", {"state":{"mode":"normal","stage":"day","sinceHit":202},"reels":{"koyaku":"bell","order":[0,1,2],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":203}});
  X("premium", {"state":{"mode":"cz","cz":{"left":9}},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":[{"type":"czBand","left":8,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("push", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":1,"got":6}},"reels":{"koyaku":"bell","navi":[0,2,1],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,2,1],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":0,"got":6}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":1,"got":7,"color":5,"sound":"seven_get","hidden":1,"block":true},"$"]},"after":{"mode":"decide","atSets":2,"decide":{"total":0,"left":6},"atGain":90}});
  X("rainbow", {"state":{"mode":"normal","stage":"zencho","sinceHit":255},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"battle","phase":"final","round":4,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":21,"meMax":100,"enemy":30,"enemyMax":60},"party":[],"joinsStart":[],"gauge":72,"gN":1,"gSp":-1,"field":"mid","wave":1,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"hit","hits":[6],"dealt":6,"from":{"me":21,"meMax":100,"enemy":30,"enemyMax":60},"to":{"me":21,"meMax":100,"enemy":24,"enemyMax":60},"enemy":1,"color":2,"sound":"battle_hit","lock":true,"combo":1,"gi":0}],"stop2":[{"type":"hp","who":"enemy","kind":"crit","hits":[12],"dealt":12,"from":{"me":21,"meMax":100,"enemy":24,"enemyMax":60},"to":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"enemy","kind":"dodge","hits":[],"dealt":0,"from":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"to":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"after":[{"type":"battle","phase":"finish","result":"win","enemy":1,"color":0,"sound":"battle_hit","special":false,"from":{"me":9,"meMax":100,"enemy":24,"enemyMax":60},"to":{"me":9,"meMax":100,"enemy":0,"enemyMax":60},"hits":[37],"kind":"crit","dmg":37,"dealt":24,"block":true},"$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":30,"left":6},"atGain":0,"kiwami":true},"cue":{"battle":4,"enemy":1}});
  X("rareSign", {"state":{"mode":"at","atSets":3,"atLeft":19,"atGain":214},"reels":{"koyaku":"watermelon","payout":6},"seq":{"stop1":["$"],"after":[{"type":"counter","target":"at","add":-1}]},"after":{"mode":"at","atSets":3,"atLeft":18,"atGain":217}});
  X("reachMe", {"state":{"mode":"normal","stage":"zencho","sinceHit":31},"reels":{"koyaku":"replay","reach":true},"seq":{"lever":[{"type":"battle","phase":"final","round":7,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":25,"meMax":100,"enemy":27,"enemyMax":60},"party":[],"joinsStart":[],"gauge":0,"gN":1,"gSp":0,"field":"mid","wave":2,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"crit","hits":[15],"dealt":15,"from":{"me":25,"meMax":100,"enemy":27,"enemyMax":60},"to":{"me":25,"meMax":100,"enemy":12,"enemyMax":60},"enemy":1,"color":1,"sound":"gako","lock":true,"special":true,"combo":2,"gi":0}],"stop2":[{"type":"hp","who":"enemy","kind":"combo","hits":[2,2,2,2,2],"dealt":10,"from":{"me":25,"meMax":100,"enemy":12,"enemyMax":60},"to":{"me":15,"meMax":100,"enemy":12,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"enemy","kind":"dodge","hits":[],"dealt":0,"from":{"me":15,"meMax":100,"enemy":12,"enemyMax":60},"to":{"me":15,"meMax":100,"enemy":12,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true},"$"],"after":[{"type":"battle","phase":"finish","result":"win","enemy":1,"color":0,"sound":"battle_hit","special":false,"from":{"me":15,"meMax":100,"enemy":12,"enemyMax":60},"to":{"me":15,"meMax":100,"enemy":0,"enemyMax":60},"hits":[11,6,10],"kind":"combo","dmg":27,"dealt":12,"block":true}]},"after":{"mode":"normal","stage":"day","sinceHit":32},"cue":{"battle":7,"enemy":1},"hidden":true});
  X("redPen", {"state":{"mode":"cz","cz":{"left":5}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":4,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("reelDark", {"state":{"mode":"normal","stage":"zencho","sinceHit":166},"reels":{"koyaku":"miss"},"seq":{"stop1":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":167}});
  X("reelDelay", {"state":{"mode":"normal","stage":"zencho","sinceHit":49},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":50}});
  X("reelFlicker", {"state":{"mode":"normal","stage":"evening","sinceHit":75},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":76}});
  X("reelHold", {"state":{"mode":"normal","stage":"night","sinceHit":138},"reels":{"koyaku":"cherry","payout":2},"seq":{"stop2":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":139}});
  X("reelRespin", {"state":{"mode":"normal","stage":"zencho","sinceHit":174},"reels":{"koyaku":"bell","order":[1,2,0],"payout":8},"seq":{"after":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":175}});
  X("reelShadow", {"state":{"mode":"normal","stage":"day","sinceHit":66},"reels":{"koyaku":"bell","order":[0,2,1],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":67}});
  X("relay", {"state":{"mode":"normal","stage":"day","sinceHit":112},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":113}});
  X("remain", {"state":{"mode":"challenge","atSets":3,"challenge":{"left":4,"got":3}},"reels":{"koyaku":"bell","sevens":2,"navi":[2,1,0],"payout":8},"seq":{"lever":[{"type":"navi","order":[2,1,0],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":3,"got":3}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":2,"got":5,"color":2,"sound":"seven_get","block":true},"$"]},"after":{"mode":"challenge","atSets":3,"challenge":{"left":3,"got":5}}});
  X("replayPop", {"state":{"mode":"normal","stage":"day","sinceHit":1},"reels":{"koyaku":"replay"},"seq":{"after":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":2}});
  X("retry", {"state":{"mode":"challenge","atSets":2,"challenge":{"left":1,"got":6},"kiwami":true},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"counter","target":"challenge","gamesLeft":0,"got":6}],"after":["$"]},"after":{"mode":"challenge","atSets":2,"challenge":{"left":10,"got":0},"kiwami":true}});
  X("reversal777", {"state":{"mode":"challenge","atSets":2,"challenge":{"left":1,"got":4}},"reels":{"koyaku":"replay","sevens":3,"sevenLine":true},"seq":{"lever":[{"type":"counter","target":"challenge","gamesLeft":0,"got":4}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":["$",{"type":"sevenFly","count":3,"got":7,"color":1,"sound":"seven_get","block":true}]},"after":{"mode":"decide","atSets":3,"decide":{"total":0,"left":6},"atGain":156}});
  X("revive", {"state":{"mode":"cz","cz":{"left":3}},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"czBand","left":2,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("schoolWindows", {"state":{"mode":"cz","cz":{"left":6}},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"lever":[{"type":"czBand","left":5,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("serif", {"state":{"mode":"at","atSets":2,"atLeft":7,"atGain":170},"reels":{"koyaku":"watermelon","payout":6},"seq":{"stop3":["$"],"after":[{"type":"uwanose","amount":20,"size":"s","color":1,"shake":false,"kiwami":false,"late":false,"phase":"at","cutin":true,"sound":"uwanose_small","announce":true,"block":true},{"type":"counter","target":"at","add":19}]},"after":{"mode":"at","atSets":2,"atLeft":26,"atGain":173}});
  X("sevenFly", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":1,"got":5}},"reels":{"koyaku":"replay","sevens":2},"seq":{"lever":[{"type":"counter","target":"challenge","gamesLeft":0,"got":5}],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":["$"]},"after":{"mode":"decide","atSets":2,"decide":{"total":0,"left":6},"atGain":87}});
  X("sevenGlint", {"state":{"mode":"normal","stage":"night","sinceHit":41},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":42}});
  X("sevenHeart", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":5,"got":6}},"reels":{"koyaku":"bell","navi":[0,2,1],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,2,1],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":4,"got":6},"$"]},"after":{"mode":"challenge","atSets":1,"challenge":{"left":4,"got":6}}});
  X("sevenLineUwanose", {"state":{"mode":"decide","atSets":1,"decide":{"total":11,"left":2},"atGain":7},"reels":{"koyaku":"miss","sevens":3,"sevenLine":true},"seq":{"stop3":[{"type":"smallUp","amount":4,"sound":"payout_tick"},"$"],"after":[{"type":"counter","target":"decide","add":4},{"type":"counter","target":"decide","add":10}]},"after":{"mode":"decide","atSets":1,"decide":{"total":25,"left":1},"atGain":4}});
  X("sevenRain", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":9,"got":0}},"reels":{"koyaku":"bell","sevens":3,"navi":[0,2,1],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,2,1],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":8,"got":0},"$"],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":3,"got":3,"color":4,"sound":"seven_get","block":true}]},"after":{"mode":"challenge","atSets":1,"challenge":{"left":8,"got":3}}});
  X("sevenRoulette", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":10,"got":0}},"reels":{"koyaku":"bell","sevens":1,"navi":[1,0,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[1,0,2],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":9,"got":0},"$"],"stop1":[{"type":"sevenTenpai"}],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":1,"got":1,"color":3,"sound":"seven_get","block":true}]},"after":{"mode":"challenge","atSets":1,"challenge":{"left":9,"got":1}}});
  X("sevenTenpai", {"state":{"mode":"challenge","atSets":1,"challenge":{"left":6,"got":1}},"reels":{"koyaku":"bell","sevens":3,"navi":[0,1,2],"payout":8},"seq":{"lever":[{"type":"navi","order":[0,1,2],"sound":"navi"},{"type":"counter","target":"challenge","gamesLeft":5,"got":1}],"stop1":["$"],"stop2":[{"type":"sevenTenpai"}],"stop3":[{"type":"sevenTenpai"}],"after":[{"type":"sevenFly","count":3,"got":4,"color":4,"sound":"seven_get","block":true}]},"after":{"mode":"challenge","atSets":1,"challenge":{"left":5,"got":4}}});
  X("shadowBreak", {"state":{"mode":"cz","cz":{"left":2}},"reels":{"koyaku":"replay","reach":true},"seq":{"lever":[{"type":"czBand","left":1,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("shootingStars", {"state":{"mode":"normal","stage":"zencho","sinceHit":481},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":482}});
  X("silentStop", {"state":{"mode":"normal","stage":"zencho","sinceHit":343},"reels":{"koyaku":"miss","order":[2,1,0],"payout":1,"silent":[1,2,3]},"seq":{"lever":[{"type":"battle","phase":"final","round":11,"enemy":1,"color":0,"sound":"battle_hit","hp":{"me":30,"meMax":100,"enemy":13,"enemyMax":60},"party":[{"slot":0,"style":"combo"}],"joinsStart":[],"gauge":0,"gN":2,"gSp":1,"field":"late","wave":3,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"ally","kind":"combo","hits":[1,1],"dealt":2,"from":{"me":30,"meMax":100,"enemy":13,"enemyMax":60},"to":{"me":30,"meMax":100,"enemy":11,"enemyMax":60},"enemy":1,"color":1,"sound":"gako","lock":true,"ally":{"slot":0,"style":"combo"},"combo":2,"gi":0},"$"],"stop2":[{"type":"hp","who":"enemy","kind":"hit","hits":[4],"dealt":4,"from":{"me":30,"meMax":100,"enemy":11,"enemyMax":60},"to":{"me":26,"meMax":100,"enemy":11,"enemyMax":60},"enemy":1,"color":0,"sound":"battle_hit","lock":true},{"type":"silentStop","announce":true}],"stop3":[{"type":"hp","who":"me","kind":"combo","hits":[1,1,1,1,1],"dealt":5,"from":{"me":26,"meMax":100,"enemy":11,"enemyMax":60},"to":{"me":26,"meMax":100,"enemy":6,"enemyMax":60},"enemy":1,"color":1,"sound":"gako","lock":true,"special":true,"combo":5,"gi":1},{"type":"silentStop","announce":true}],"after":[{"type":"battle","phase":"finish","result":"win","enemy":1,"color":0,"sound":"battle_hit","special":true,"from":{"me":26,"meMax":100,"enemy":6,"enemyMax":60},"to":{"me":26,"meMax":100,"enemy":0,"enemyMax":60},"hits":[7,5,4,5,6],"kind":"combo","dmg":27,"dealt":6,"block":true}]},"after":{"mode":"normal","stage":"day","sinceHit":344},"cue":{"battle":11,"enemy":1},"hidden":true});
  X("skyGlint", {"state":{"mode":"normal","stage":"zencho","sinceHit":89},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":90}});
  X("smallUp", {"state":{"mode":"decide","atSets":1,"decide":{"total":2,"left":5},"atGain":-3},"reels":{"koyaku":"miss"},"seq":{"stop3":["$"],"after":[{"type":"counter","target":"decide","add":4}]},"after":{"mode":"decide","atSets":1,"decide":{"total":6,"left":4},"atGain":-3}});
  X("snack", {"state":{"mode":"normal","stage":"zencho","sinceHit":125},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":126}});
  X("sneeze", {"state":{"mode":"normal","stage":"day","sinceHit":18},"reels":{"koyaku":"miss","order":[1,0,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":19},"hidden":true});
  X("sokomade", {"state":{"mode":"hikimodoshi","atSets":3,"hiki":{"left":3},"atGain":280},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":[{"type":"hikiBand","left":2,"last":false,"color":0}],"stop3":["$"]},"after":{"mode":"hikimodoshi","atSets":3,"hiki":{"left":2},"atGain":278}});
  X("specialBgm", {"state":{"mode":"normal","stage":"zencho","sinceHit":232},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":233}});
  X("spectators", {"state":{"mode":"normal","stage":"night","sinceHit":142},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":143}});
  X("spinButtons", {"state":{"mode":"normal","stage":"zencho","sinceHit":77},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":78}});
  X("stageChange", {"state":{"mode":"normal","stage":"evening","sinceHit":66},"reels":{"koyaku":"bell","order":[2,0,1],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":67}});
  X("stamp", {"state":{"mode":"cz","cz":{"left":8}},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":[{"type":"czBand","left":7,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("stepup", {"state":{"mode":"normal","stage":"evening","sinceHit":22},"reels":{"koyaku":"miss"},"seq":{"lever":[{"type":"stepup","level":1,"color":1,"sound":"stepup"}],"stop3":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":23}});
  X("stickyNote", {"state":{"mode":"normal","stage":"zencho","sinceHit":66},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":67}});
  X("stopMerge", {"state":{"mode":"normal","stage":"zencho","sinceHit":20},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":21}});
  X("stretch", {"state":{"mode":"normal","stage":"zencho","sinceHit":56},"reels":{"koyaku":"bell","order":[1,0,2],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":57}});
  X("surpriseNavi", {"state":{"mode":"normal","stage":"day","sinceHit":25},"reels":{"koyaku":"bell","navi":[1,0,2],"payout":8},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":26}});
  X("symGold", {"state":{"mode":"normal","stage":"night","sinceHit":180},"reels":{"koyaku":"bell","navi":[0,1,2],"payout":8},"seq":{"stop3":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":181}});
  X("tabTitle", {"state":{"mode":"normal","stage":"zencho","sinceHit":188},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":189}});
  X("tamaire", {"state":{"mode":"normal","stage":"zencho","sinceHit":422},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":423}});
  X("telop", {"state":{"mode":"normal","stage":"zencho","sinceHit":102},"reels":{"koyaku":"replay"},"seq":{"lever":[{"type":"battle","phase":"final","round":3,"enemy":2,"color":0,"sound":"battle_hit","hp":{"me":67,"meMax":100,"enemy":33,"enemyMax":100},"party":[],"joinsStart":[],"gauge":57,"gN":1,"gSp":-1,"field":"early","wave":1,"charged":false,"odd":null}],"stop1":[{"type":"hp","who":"me","kind":"hit","hits":[5],"dealt":5,"from":{"me":67,"meMax":100,"enemy":33,"enemyMax":100},"to":{"me":67,"meMax":100,"enemy":28,"enemyMax":100},"enemy":2,"color":2,"sound":"battle_hit","lock":true,"combo":2,"gi":0}],"stop2":[{"type":"hp","who":"enemy","kind":"crit","hits":[32],"dealt":32,"from":{"me":67,"meMax":100,"enemy":28,"enemyMax":100},"to":{"me":35,"meMax":100,"enemy":28,"enemyMax":100},"enemy":2,"color":0,"sound":"battle_hit","lock":true}],"stop3":[{"type":"hp","who":"enemy","kind":"dodge","hits":[],"dealt":0,"from":{"me":35,"meMax":100,"enemy":28,"enemyMax":100},"to":{"me":35,"meMax":100,"enemy":28,"enemyMax":100},"enemy":2,"color":0,"sound":"battle_hit","lock":true}],"after":[{"type":"battle","phase":"finish","result":"win","enemy":2,"color":0,"sound":"battle_hit","special":true,"from":{"me":35,"meMax":100,"enemy":28,"enemyMax":100},"to":{"me":35,"meMax":100,"enemy":0,"enemyMax":100},"hits":[54],"kind":"crit","dmg":54,"dealt":28,"block":true},"$"]},"after":{"mode":"normal","stage":"day","sinceHit":103},"cue":{"battle":3,"enemy":2},"hidden":true});
  X("telopGlitch", {"state":{"mode":"normal","stage":"day","sinceHit":134},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"after":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":135},"hidden":true});
  X("testReturn", {"state":{"mode":"cz","cz":{"left":8}},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":[{"type":"czBand","left":7,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("textbookReels", {"state":{"mode":"cz","cz":{"left":9}},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":[{"type":"czBand","left":8,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("timeSignal", {"state":{"mode":"normal","stage":"day","sinceHit":157},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":158}});
  X("timeStop", {"state":{"mode":"cz","cz":{"left":1}},"reels":{"koyaku":"miss","order":[0,1,2],"payout":1},"seq":{"lever":[{"type":"czBand","left":0,"color":0}],"after":["$"]},"after":{"mode":"decide","atSets":1,"decide":{"total":0,"left":6},"atGain":0}});
  X("tint", {"state":{"mode":"at","atSets":3,"atLeft":20,"atGain":267},"reels":{"koyaku":"watermelon","payout":6},"seq":{"stop1":[{"type":"tint","color":2}],"stop3":["$"],"after":[{"type":"uwanose","amount":20,"size":"s","color":1,"shake":false,"kiwami":false,"late":false,"phase":"at","cutin":true,"sound":"uwanose_small","announce":true,"block":true},{"type":"counter","target":"at","add":19}]},"after":{"mode":"at","atSets":3,"atLeft":39,"atGain":270}});
  X("treasure", {"state":{"mode":"normal","stage":"zencho","sinceHit":26},"reels":{"koyaku":"miss","order":[0,2,1],"payout":1},"seq":{"lever":[{"type":"treasure","phase":"appear","chest":"gold","color":2,"sound":null,"block":true}],"stop3":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":27}});
  X("uwanose", {"state":{"mode":"at","atSets":2,"atLeft":133,"atGain":325,"kiwami":true},"reels":{"koyaku":"cherry","payout":2},"seq":{"after":["$",{"type":"counter","target":"at","add":9}]},"after":{"mode":"at","atSets":2,"atLeft":142,"atGain":324,"kiwami":true}});
  X("vending", {"state":{"mode":"normal","stage":"zencho","sinceHit":44},"reels":{"koyaku":"miss","order":[2,0,1],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":45}});
  X("vibrate", {"state":{"mode":"normal","stage":"zencho","sinceHit":144},"reels":{"koyaku":"miss","order":[1,0,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":145}});
  X("waveHand", {"state":{"mode":"normal","stage":"night","sinceHit":102},"reels":{"koyaku":"miss","order":[1,2,0],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":103}});
  X("weather", {"state":{"mode":"normal","stage":"night","sinceHit":143},"reels":{"koyaku":"replay"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"night","sinceHit":144}});
  X("windowWeather", {"state":{"mode":"normal","stage":"day","sinceHit":208},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"day","sinceHit":209}});
  X("wordCard", {"state":{"mode":"normal","stage":"zencho","sinceHit":35},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":36}});
  X("zawa", {"state":{"mode":"normal","stage":"evening","sinceHit":87},"reels":{"koyaku":"miss"},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"evening","sinceHit":88}});
  X("zenchoAura", {"state":{"mode":"normal","stage":"zencho","sinceHit":52},"reels":{"koyaku":"miss","order":[1,0,2],"payout":1},"seq":{"lever":["$"]},"after":{"mode":"normal","stage":"zencho","sinceHit":53}});
  return { CATS: CATS, ENTRIES: ENTRIES };
});
