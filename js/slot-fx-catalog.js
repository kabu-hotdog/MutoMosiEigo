// 演出の一覧（確認ページ slot-fx.html の名前・分類・見本）。UMD（ブラウザは window.SlotFxCatalog、テストは require）。
// E(type, 名前, 分類, タイミング, 場面, 熱さの色, 見本のステップ)
//   type     = SlotStage に register された step type（js/slot-stage*.js）
//   タイミング = 'lever' | 'stop1' | 'stop2' | 'stop3' | 'after'（確認ページで見せる時点。シナリオがふつう出す所）
//   場面     = 'normal' | 'zencho' | 'cz' | 'hikimodoshi' | 'decide' | 'at' | 'challenge' | 'battle' | 'promo'（液晶をその場面の見た目にする）
//   熱さの色 = シナリオが出す色（[] = 色なし）。確定演出（announce）は 5 だけ
//   見本     = シナリオが実際に作ったステップ（type 以外のフィールド）。確認ページは color だけ選んだ熱さに差し替える
// 新しい演出を足したら: ここに E(...) を 1 行足す（足し忘れても確認ページの「その他」に type のまま出る。
// test/slot-fx-catalog.test.js が「シナリオが出せる type は全部ここにある」ことを確かめる）。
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
  // ── 予告・発展 ──
  E("telop", "テロップ", "yokoku", "after", "battle", [0,1,2,3,4,5], {"color":5,"text":"勝利！","sound":"fanfare","announce":true});
  E("serif", "セリフ", "yokoku", "stop3", "at", [0,1,2,3,4,5], {"color":5,"text":"激アツ！！"});
  E("cutin", "カットイン", "yokoku", "stop3", "zencho", [1,2,3,4,5], {"n":3,"color":5,"rival":false,"sound":"cutin","swap":true});
  E("stepup", "ステップアップ", "yokoku", "stop3", "normal", [1,2,3,4], {"level":5,"color":4,"sound":"stepup"});
  E("flash", "フラッシュ", "yokoku", "stop3", "at", [0,1,2,3,4,5], {"color":5,"sound":"gako"});
  E("tint", "液晶の色", "yokoku", "stop3", "at", [1,2,3,4,5], {"color":5});
  E("leverSound", "レバー音の変化", "yokoku", "after", "battle", [2,3], {"tone":"silent","color":3,"sound":null,"announce":true});
  E("reelDelay", "リールの遅れ", "yokoku", "lever", "zencho", [3], {"color":3,"ms":400});
  E("reelDark", "リール消灯", "yokoku", "stop1", "zencho", [3], {"color":3,"sound":"blackout"});
  E("reelHold", "リールが止まらない", "yokoku", "stop2", "normal", [4], {"color":4,"ms":1200,"sound":"freeze"});
  E("zenchoAura", "前兆のざわつき", "yokoku", "lever", "zencho", [0], {"color":0});
  E("stageChange", "ステージの移動", "yokoku", "lever", "zencho", [], {"dir":"up","from":"day","to":"evening","sound":"stepup"});
  E("btnTint", "ボタン色変化", "yokoku", "lever", "battle", [2,3,4,5], {"color":5});
  E("symGold", "図柄変化（金）", "yokoku", "stop3", "normal", [3,4], {"color":4});
  E("surpriseNavi", "サプライズナビ", "yokoku", "lever", "normal", [], {"order":[2,1,0],"sound":"push_appear"});
  E("push", "PUSH ボタン", "yokoku", "after", "challenge", [3,4,5], {"kind":"long","color":5,"sound":"push_appear","decisive":true});
  E("rareSign", "レア役の違和感", "yokoku", "stop1", "at", [], {"koyaku":"chance","sound":"reel_stop_special","lamp":"blink"});
  // ── 告知・確定 ──
  E("revive", "復活", "kokuchi", "after", "zencho", [], {"sound":"kyuin","announce":true});
  E("blackout", "暗転", "kokuchi", "after", "zencho", [], {"ms":900,"sound":"blackout","announce":true});
  E("rainbow", "虹の告知", "kokuchi", "after", "battle", [], {"text":"AT確定！！","sound":"fanfare","announce":true});
  E("kyuin", "キュイン／ガコッ", "kokuchi", "after", "battle", [], {"variant":"kyuin","sound":"kyuin","announce":true});
  E("freeze", "フリーズ", "kokuchi", "lever", "battle", [], {"ms":3000,"reverse":true,"sound":"freeze","announce":true});
  E("premium", "プレミア", "kokuchi", "after", "cz", [], {"text":"PREMIUM","sound":"premium","announce":true});
  E("reachMe", "リーチ目", "kokuchi", "stop3", "zencho", [], {"sound":null,"announce":true});
  E("timeStop", "時間停止", "kokuchi", "after", "cz", [], {"sound":"timestop","announce":true});
  E("leverFly", "レバーが吹っ飛ぶ", "kokuchi", "after", "cz", [], {"sound":"gako","announce":true});
  E("kiwamiGrand", "極昇格の大演出", "kokuchi", "after", "challenge", [], {"reason":"continue","text":"極","sound":null,"announce":true});
  E("kiwamiUp", "極 昇格（短い）", "kokuchi", "after", "at", [], {"text":"極 昇格！","sound":"kiwami_up","announce":true});
  // ── AT・決定フェーズ ──
  E("navi", "ナビ", "at", "lever", "decide", [], {"order":[1,2,0],"sound":"navi"});
  E("naviHidden", "ナビ消失", "at", "lever", "decide", [], {"sound":"navi"});
  E("orb", "上乗せの玉", "at", "stop2", "decide", [0,1,2,3,4], {"phase":"up","color":4,"sound":"stepup"});
  E("uwanose", "上乗せ", "at", "after", "at", [0,1,3,4], {"amount":20,"size":"s","color":4,"shake":false,"kiwami":true,"late":false,"phase":"at","cutin":true,"sound":"uwanose_small","announce":true});
  E("counter", "カウンター", "at", "after", "decide", [], {"target":"decide","add":1});
  E("decideTotal", "決定フェーズの合計", "at", "after", "decide", [], {"total":39,"sound":"fanfare","kiwami":false});
  E("smallUp", "毎ゲームの小さな上乗せ", "at", "stop3", "decide", [], {"amount":1,"sound":"payout_tick"});
  E("sevenLineUwanose", "7-7-7 で上乗せ", "at", "stop3", "decide", [0], {"amount":10,"color":0,"sound":"gako","announce":true});
  E("extend", "決定フェーズ延長", "at", "after", "decide", [], {"games":5,"text":"延長！","sound":"uwanose_big","announce":true});
  E("intrude", "乱入", "at", "after", "promo", [], {"text":"極おめでとう！！","sound":"cutin"});
  E("ending", "ENDING", "at", "after", "at", [], {"text":"ENDING","sound":"ending"});
  E("challengeStart", "継続チャレンジ開始", "at", "after", "at", [], {"bg":1,"text":"普通","sound":"telop"});
  // ── 継続チャレンジ（7集め） ──
  E("sevenRoulette", "7予告ルーレット", "challenge", "lever", "challenge", [], {"count":2,"mystery":false,"sound":"stepup"});
  E("sevenTenpai", "7テンパイ", "challenge", "stop1", "challenge", [], {});
  E("sevenHeart", "メーターの鼓動", "challenge", "lever", "challenge", [], {"got":6,"n":1,"sound":"heartbeat"});
  E("sevenRain", "7の雨", "challenge", "lever", "challenge", [0,1,2,3,4], {"color":4,"text":"7が来る…!?"});
  E("sevenFly", "7の飛翔", "challenge", "after", "challenge", [0,1,2,3,4,5], {"count":2,"got":7,"color":5,"sound":"seven_get"});
  E("remain", "あと○個", "challenge", "after", "challenge", [], {"n":2,"gamesLeft":1,"sound":"telop"});
  E("lastGame", "ラスト1G", "challenge", "lever", "challenge", [], {"text":"ラスト1G","reversal":false,"need":2,"sub":"あと 2 個！","sound":"telop"});
  E("reversal777", "逆転 7-7-7", "challenge", "after", "challenge", [], {"sound":"reversal","announce":true});
  E("fail", "失敗", "challenge", "after", "challenge", [], {"kind":"challenge","remain":1,"text":"あと1個…","sound":"at_end"});
  E("retry", "再チャレンジ", "challenge", "after", "challenge", [], {"remain":1,"text":"もう一回！","sound":"kyuin","announce":true});
  E("bonusStart", "ボーナスタイム開始", "challenge", "after", "challenge", [], {"text":"継続確定！","games":0,"sound":"kiwami_up","announce":true});
  E("bonusSeven", "ボーナスの7", "challenge", "after", "challenge", [], {"count":2,"games":16,"sound":"seven_get","announce":true});
  E("bonusEnd", "ボーナスタイム終了", "challenge", "after", "challenge", [], {"extra":14,"games":112,"sound":"fanfare","announce":true});
  E("meterOverflow", "溢れたメーター", "challenge", "lever", "challenge", [], {});
  // ── CZ・引き戻し ──
  E("czBand", "CZ の帯", "cz", "lever", "cz", [0], {"left":9,"color":0});
  E("czPush", "CZ の PUSH", "cz", "after", "cz", [3,4,5], {"kind":"press","color":5,"sound":"push_appear","decisive":true});
  E("hikiBand", "引き戻しゾーンの帯", "cz", "lever", "hikimodoshi", [0], {"left":9,"last":false,"color":0});
  // ── バトル ──
  E("battle", "バトル開始・決着", "battle", "lever", "battle", [0], {"phase":"start","round":1,"enemy":2,"color":0,"sound":"battle_hit","hp":{"me":100,"meMax":100,"enemy":100,"enemyMax":100},"party":[],"joinsStart":[],"gauge":14,"gN":1,"gSp":-1,"field":"early","wave":0,"charged":false,"odd":null});
  E("hp", "HP バトルの攻防", "battle", "stop1", "battle", [0,1,2,3,4,5], {"who":"me","kind":"crit","hits":[4],"dealt":4,"from":{"me":54,"meMax":100,"enemy":33,"enemyMax":100},"to":{"me":54,"meMax":100,"enemy":29,"enemyMax":100},"enemy":2,"color":5,"sound":"gako","lock":true,"combo":1,"gi":0,"qqq":true});
  // ── 違和感・矛盾 ──
  E("telopGlitch", "テロップの書き換え", "iwakan", "after", "zencho", [], {"text":"残念…","flash":"確定","announce":true});
  E("silentStop", "無音停止", "iwakan", "stop1", "battle", [], {"announce":true});
  E("lampDark", "ランプの裏切り（真っ暗）", "iwakan", "stop2", "battle", [], {});
  E("lampOnly", "ランプだけ金", "iwakan", "lever", "zencho", [4], {"color":4});
  // ── 第4弾（§8・§9） ──
  E("avatarAct", "アバターのしぐさ", "fx4", "lever", "zencho", [0], {"act":"blink","color":0});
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
  E("treasure", "宝箱", "fx4", "stop3", "zencho", [2,3,4], {"phase":"open","chest":"gold","color":4,"empty":true,"sound":null});
  E("spectators", "観戦者", "fx4", "lever", "normal", [3,4], {"n":5,"color":4,"hold":true});
  E("phoneNotif", "スマホ通知", "fx4", "lever", "normal", [3,4], {"n":3,"color":4,"sound":null});
  E("testReturn", "テスト返却", "fx4", "after", "zencho", [3,4,5], {"score":100,"color":5,"sound":null,"announce":true});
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
  E("passBoard", "合格発表", "fx5a", "after", "zencho", [4,5], {"found":true,"color":5,"sound":null,"announce":true});
  E("cabinetFlip", "台が逆さま", "fx5a", "after", "zencho", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── 第5弾（§12） ──
  E("reelFlicker", "リールの照明のちらつき", "fx5b", "lever", "normal", [0], {"color":0});
  E("humming", "鼻歌", "fx5b", "lever", "normal", [0,1], {"n":2,"color":1});
  E("eraserBits", "消しゴムのカス", "fx5b", "lever", "normal", [1], {"color":1});
  E("stickyNote", "付箋", "fx5b", "lever", "zencho", [1,2,3], {"notes":[1,3],"color":3});
  E("cameraZoom", "カメラのズーム", "fx5b", "lever", "normal", [2], {"color":2});
  E("omenCard", "予言カード", "fx5b", "lever", "cz", [3,4], {"card":"sun","color":4,"hold":true});
  E("lightning", "落雷", "fx5b", "lever", "normal", [3,4], {"n":2,"color":4,"sound":"thunder","hold":true});
  E("stamp", "「よくできました」スタンプ", "fx5b", "after", "zencho", [4,5], {"hanamaru":true,"color":5,"sound":null,"announce":true});
  E("stopMerge", "停止ボタンの合体", "fx5b", "lever", "zencho", [4], {"color":4,"sound":"push_appear"});
  E("allSeven", "全部7", "fx5b", "after", "hikimodoshi", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── 第5弾（§13 小さな演出） ──
  E("stretch", "伸び", "fx5c", "lever", "zencho", [0], {"color":0});
  E("memo", "メモ", "fx5c", "lever", "normal", [0], {"color":0});
  E("butterfly", "ちょうちょ", "fx5c", "lever", "zencho", [0], {"color":0});
  E("sevenGlint", "7 がキラッ", "fx5c", "lever", "normal", [0], {"color":0});
  E("highStop", "高い停止音", "fx5c", "lever", "normal", [0], {"color":0,"reel":1});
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
  E("leadBreak", "シャーペンの芯", "fx6a", "lever", "hikimodoshi", [0], {"reel":1,"color":0});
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
  E("redPen", "赤ペンの丸付け", "fx6a", "after", "zencho", [4,5], {"marks":["o","o","hana"],"color":5,"announce":true});
  E("perfectPapers", "満点の答案", "fx6a", "after", "zencho", [5], {"color":5,"sound":"kyuin","announce":true});
  E("ovation", "スタンディングオベーション", "fx6a", "after", "zencho", [5], {"color":5,"announce":true});
  E("zawa", "ざわめき", "fx6a", "lever", "normal", [3,4], {"n":14,"color":4,"hold":true});
  // ── 第6弾（§15-B） ──
  E("numberFx", "意外な場所の数字", "fx6b", "after", "hikimodoshi", [1,2,3,4,5], {"kind":"rainbow","target":"points","color":5,"announce":true});
  E("notifFlood", "通知が鳴り止まない", "fx6b", "after", "zencho", [3,4,5], {"n":999,"color":5,"announce":true});
  E("spinButtons", "回転ボタン", "fx6b", "lever", "zencho", [4], {"color":4});
  E("shadowBreak", "影が突き破る", "fx6b", "after", "zencho", [4,5], {"color":5,"announce":true});
  E("fake777", "偽の 7 揃い", "fx6b", "after", "zencho", [5], {"color":5,"sound":"kyuin","announce":true});
  E("avatarLine", "図柄揃い（アバター）", "fx6b", "after", "zencho", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── 第7弾（§16 学校行事・台の外） ──
  E("penSpin", "ペン回し", "fx7", "lever", "zencho", [0,1], {"success":true,"color":1});
  E("headerWink", "ヘッダーのアバター", "fx7", "lever", "normal", [0,1], {"n":2,"color":1});
  E("windowWeather", "窓の外の天気", "fx7", "lever", "normal", [0,2], {"sun":true,"color":2});
  E("announcement", "校内放送", "fx7", "lever", "zencho", [0,2], {"me":true,"color":2});
  E("magnets", "マグネット", "fx7", "lever", "normal", [1,2,3], {"n":3,"color":3});
  E("capsule", "カプセルトイ", "fx7", "lever", "zencho", [2,3], {"color":3});
  E("vending", "当たり付き自販機", "fx7", "lever", "zencho", [1,2,4], {"hit":true,"color":4,"hold":true});
  E("tamaire", "玉入れ", "fx7", "lever", "zencho", [3], {"n":7,"color":3});
  E("tabTitle", "ブラウザのタブ", "fx7", "lever", "zencho", [3,4], {"seven":true,"color":4,"hold":true});
  E("examTimer", "試験の残り時間", "fx7", "lever", "zencho", [3,4], {"to":"10s","color":4,"hold":true});
  E("relay", "リレーのバトン", "fx7", "lever", "normal", [3,4], {"legs":3,"color":4});
  E("festivalSign", "文化祭の看板", "fx7", "lever", "cz", [2,3,4], {"parts":3,"color":4});
  E("cursorBolt", "マウスカーソル", "fx7", "lever", "zencho", [4], {"color":4});
  E("homeVisit", "家庭訪問", "fx7", "lever", "zencho", [4], {"color":4,"hold":true});
  E("diploma", "卒業証書", "fx7", "lever", "hikimodoshi", [4], {"color":4,"hold":true});
  E("schoolWindows", "校舎の窓", "fx7", "after", "zencho", [4,5], {"letters":true,"color":5,"announce":true});
  E("textbookReels", "教科書のリール", "fx7", "after", "cz", [5], {"color":5,"sound":"kyuin","announce":true});
  E("pageRainbow", "ページ全体が虹色", "fx7", "after", "hikimodoshi", [5], {"color":5,"sound":"kyuin","announce":true});
  // ── その他 ──
  E("replayPop", "REPLAY の表示", "other", "after", "normal", [], {"line":0});
  return { CATS: CATS, ENTRIES: ENTRIES };
});
