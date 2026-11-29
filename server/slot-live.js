// 「いま打っている人」（GET /api/slot/live）の要約と、変化の合図（Supabase Realtime Broadcast）。
// 要約は Engine.publicState（本人の画面に見えているのと同じ公開 state）からだけ作る。
// 前兆は 'normal'、台本・押し順・引き戻しや CZ の成否・昇格バトル・カウントダウンは出さない。
// 合図は中身のない ping（{ m: 台番号 }）だけ。受け取った画面が GET /api/slot/live を取り直す。
const Engine = require('../js/slot-engine');
const SPEC = require('../js/slot-spec');
const Scenario = require('../js/slot-scenario');

// フロントと同じ公開値（js/api.js）。環境変数で上書きできる
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://gwknnqceiozbmxrqjcae.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_4MgSWSr8bbuUf5Vp_LSD6Q_SI-ciZ2B';
const TOPIC = 'slot-live', EVENT = 'changed';
const STAGES = ['day', 'evening', 'night', 'zencho'];

function int(v) { return typeof v === 'number' && isFinite(v) ? Math.trunc(v) : 0; }

// この台の差枚（今回打ち始めてから）。fresh = 前回の spin から 3 分を超えた（または初めて）＝ 新しく打ち始めた → 0 から。
// delta = 払い出し − 実際に払った BET（リプレイの無料ゲームは 0）
const SESSION_GAP_SEC = 180;
function applyNet(fresh, net, delta) {
  return (fresh ? 0 : int(net)) + int(delta);
}
// spin の差枚。settledPayout = このレバーで精算した前のゲームの押し順ベル（前のゲームの分なので、打ち始め直しなら前の回に属し数えない）
function spinNet(fresh, net, settledPayout, payout, bet) {
  return applyNet(fresh, net, (fresh ? 0 : int(settledPayout)) + int(payout) - int(bet));
}

// 後告知（このゲームの当たりを次のレバーまで隠す）なら、一覧に出す「当たる前の見た目」の public state を返す（隠さないなら null）。
// res = spin の応答（cue.annRoll 入り）、before = 回す前の public state。判定は画面（js/slot.js）と同じく Scenario.build の
// announce === 'nextLever' && next あり。告知のタイミングは cue.annRoll だけで決まるので、build の rng によらない（テストで確認）。
// 見た目も画面と同じ: 通常時なら回す前の state に stage 'day'・sinceHit+1、それ以外は新しい state のまま
function heldAfterSpin(res, before, after) {
  let hide = false;
  try {
    const sc = Scenario.build(Scenario.context(res, before), Math.random);
    hide = sc.announce === 'nextLever' && sc.next.length > 0;
  } catch (e) { hide = false; }
  if (!hide) return null;
  return before.mode === 'normal' ? Object.assign({}, before, { stage: 'day', sinceHit: int(before.sinceHit) + 1 }) : after;
}

// row = slot_state の行（data / 旧列 / net / live = 後告知の間の見た目）＋ users の username・avatar ＋ ago（秒）。
// state = エンジンの state（stateFromRow 済み）
function liveSummary(row, state) {
  // 後告知の間は本人の画面と同じ「当たる前の見た目」（live）。次の spin で消える
  const held = row.live && typeof row.live === 'object' && !Array.isArray(row.live) ? row.live : null;
  const p = Engine.publicState(held ? Engine.fromData(held) : state);
  let status = 'normal';
  if (p.mode === 'cz') status = 'cz';
  else if (p.mode === 'decide' || p.mode === 'at') status = 'at';
  else if (p.mode === 'challenge') status = p.challenge && p.challenge.bonus ? 'bonus' : 'challenge';
  else if (p.mode === 'hikimodoshi') status = 'hiki';
  const out = {
    userId: int(row.user_id), username: String(row.username || ''), avatar: String(row.avatar || ''),
    machineId: int(row.machine_id),
    model: (SPEC.MACHINES.find(m => m.id === int(row.machine_id)) || {}).model || '', status,
    kiwami: status !== 'normal' && status !== 'cz' && status !== 'hiki' && !!p.kiwami,
    sets: int(p.atSets), gain: int(p.atGain), sinceHit: int(p.sinceHit),
    sevens: (status === 'challenge' || status === 'bonus') && p.challenge ? int(p.challenge.got) : 0,
    net: int(row.net),
    ago: Math.max(0, int(Math.round(Number(row.ago) || 0))),
  };
  // 液晶のステージ（本人の画面に出ているもの = 公開 state の stage）は通常時だけ
  if (status === 'normal') out.stage = STAGES.includes(p.stage) ? p.stage : 'day';
  return out;
}

// 合図を送る関数を作る。1 プロセスで 1 秒に 1 回まで（間に来た分は最後に 1 回まとめて送る = trailing）。
// 送信は timeout ms で打ち切り、失敗はすべて握りつぶす（API の応答を壊さない）
function createPinger(opts) {
  const o = Object.assign({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY, minGap: 1000, timeout: 400,
    fetch: typeof fetch === 'function' ? fetch : null, now: Date.now }, opts || {});
  let last = -Infinity, timer = null, nextM = null;
  async function send(m) {
    last = o.now();
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ac ? setTimeout(() => ac.abort(), o.timeout) : null;
    try {
      await o.fetch(o.url + '/realtime/v1/api/broadcast', {
        method: 'POST', signal: ac ? ac.signal : undefined,
        headers: { apikey: o.key, Authorization: 'Bearer ' + o.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ topic: TOPIC, event: EVENT, payload: { m: int(m) }, private: false }] }),
      });
    } catch (e) { /* 合図が届かなくても画面は 30 秒ごとに取り直す */ }
    finally { if (t) clearTimeout(t); }
  }
  return function ping(m) {
    try {
      if (!o.fetch) return Promise.resolve();
      const wait = last + o.minGap - o.now();
      if (wait <= 0) return send(m);
      nextM = m;
      if (!timer) {
        timer = setTimeout(() => { timer = null; send(nextM); }, wait);
        if (timer.unref) timer.unref();
      }
    } catch (e) { /* 何があっても応答は壊さない */ }
    return Promise.resolve();
  };
}

// テスト中（node --test）と SLOT_LIVE_PING=0 のときは送らない
const disabled = !!process.env.NODE_TEST_CONTEXT || process.env.SLOT_LIVE_PING === '0';
const ping = disabled ? () => Promise.resolve() : createPinger();

module.exports = { liveSummary, heldAfterSpin, applyNet, spinNet, SESSION_GAP_SEC, createPinger, ping, TOPIC, EVENT };
