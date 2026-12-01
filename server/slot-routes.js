// スロットの API とテーブル定義。server.js から mount(app, deps) と initSlotDB(pool) を呼ぶ。
// 抽選は 1 ゲームごとにサーバーで行い、メダル・状態・台データを 1 トランザクションで更新する。
// 押し順ベルは spin（抽選）と stop（精算）の 2 段階。
const crypto = require('crypto');
const SPEC = require('../js/slot-spec');
const Engine = require('../js/slot-engine');
const Live = require('./slot-live');

const KOYAKU_COLS = ['replay', 'bell', 'cherry', 'watermelon', 'chance'];
const STAT_COLS = ['games', 'at_count', 'cz_count', 'kiwami_count', ...KOYAKU_COLS]; // 列名は固定リストからのみ
const FORCES = ['at', 'cz', 'zencho_at', 'zencho_fake', 'kiwami', 'reversal', 'hiki', 'retry', 'extend', ...KOYAKU_COLS, 'miss'];
const DAILY_BONUS = 250, RESCUE_TO = 100, MIN_INTERVAL_MS = 400;

function cryptoRng() { return crypto.randomInt(0, 2 ** 32) / 2 ** 32; }

async function initSlotDB(pool) {
  const stmts = [
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS medals INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS medal_bonus_day TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS medal_rescue_day TEXT`,
    `CREATE TABLE IF NOT EXISTS slot_settings (
       day TEXT NOT NULL, machine_id INTEGER NOT NULL, setting INTEGER NOT NULL,
       PRIMARY KEY (day, machine_id))`,
    `CREATE TABLE IF NOT EXISTS slot_stats (
       day TEXT NOT NULL, machine_id INTEGER NOT NULL,
       games INTEGER NOT NULL DEFAULT 0, at_count INTEGER NOT NULL DEFAULT 0,
       replay INTEGER NOT NULL DEFAULT 0, bell INTEGER NOT NULL DEFAULT 0, cherry INTEGER NOT NULL DEFAULT 0,
       watermelon INTEGER NOT NULL DEFAULT 0, chance INTEGER NOT NULL DEFAULT 0,
       PRIMARY KEY (day, machine_id))`,
    `CREATE TABLE IF NOT EXISTS slot_state (
       user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, machine_id INTEGER NOT NULL,
       mode TEXT NOT NULL DEFAULT 'normal', at_games_left INTEGER NOT NULL DEFAULT 0,
       at_set INTEGER NOT NULL DEFAULT 0, at_gain INTEGER NOT NULL DEFAULT 0,
       since_hit INTEGER NOT NULL DEFAULT 0, last_spin_at TIMESTAMPTZ,
       PRIMARY KEY (user_id, machine_id))`,
    `CREATE TABLE IF NOT EXISTS slot_feed (
       id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       machine_id INTEGER NOT NULL, sets INTEGER NOT NULL, gain INTEGER NOT NULL,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    // v2
    `ALTER TABLE slot_state ADD COLUMN IF NOT EXISTS data JSONB`,
    `ALTER TABLE slot_stats ADD COLUMN IF NOT EXISTS cz_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE slot_stats ADD COLUMN IF NOT EXISTS kiwami_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE slot_feed ADD COLUMN IF NOT EXISTS kiwami BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE slot_feed ADD COLUMN IF NOT EXISTS ending BOOLEAN NOT NULL DEFAULT false`,
    // 台ごとの差枚（今回打ち始めてから: 払い出し − BET。ボーナス・救済・勉強のメダルは入れない）。3 分空いたら 0 から
    `ALTER TABLE slot_state ADD COLUMN IF NOT EXISTS net INTEGER NOT NULL DEFAULT 0`,
    // いま打っている人（GET /api/slot/live）を last_spin_at で引く
    // 後告知の間に「いま打っている人」へ出す当たる前の見た目（public state）。次の spin で消す
    `ALTER TABLE slot_state ADD COLUMN IF NOT EXISTS live JSONB`,
    `CREATE INDEX IF NOT EXISTS slot_state_last_spin_idx ON slot_state (last_spin_at)`,
  ];
  for (const sql of stmts) await pool.query(sql).catch(e => console.error('[slot] initSlotDB', e.message));
}

// POST /api/points で points が gain 増えた時に呼ぶ（増加量の 1/4 をメダルに。100pt→25枚、20pt→5枚）
async function addMedalsForPoints(pool, userId, gain) {
  const n = Math.floor(gain / 4);
  if (n > 0) await pool.query('UPDATE users SET medals = COALESCE(medals,0) + $1 WHERE id = $2', [n, userId])
    .catch(e => console.error('[slot] medals', e.message)); // ポイント加算を壊さない（best-effort）
}

// その日の設定を返す（なければ 8 台分まとめて生成。同時に来ても ON CONFLICT で 1 組だけ残る）
async function ensureSetting(client, day, machineId) {
  const sel = () => client.query('SELECT setting FROM slot_settings WHERE day=$1 AND machine_id=$2', [day, machineId]);
  let { rows } = await sel();
  if (!rows[0]) {
    const settings = Engine.pickSettings(SPEC.MACHINES.length, cryptoRng);
    const values = settings.map((s, i) => `($1, ${i + 1}, ${s})`).join(', '); // 整数のみ（エンジン由来）
    await client.query(`INSERT INTO slot_settings (day, machine_id, setting) VALUES ${values} ON CONFLICT DO NOTHING`, [day]);
    ({ rows } = await sel());
  }
  return rows[0].setting;
}

// slot_state の行 → エンジンの state（data が null の旧行は v1 の列から作る）
function stateFromRow(row) {
  if (row.data) return Engine.fromData(row.data);
  return Engine.fromData({ mode: row.mode === 'at' ? 'at' : 'normal', atLeft: row.at_games_left,
    sinceHit: row.since_hit, atGain: row.at_gain, atSets: row.at_set });
}

// 行を作って FOR UPDATE で読む。連打判定は DB の時計で（clock_timestamp は txn 開始時刻ではなく現在時刻）
async function loadState(client, uid, machineId) {
  await client.query('INSERT INTO slot_state (user_id, machine_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [uid, machineId]);
  const { rows: [row] } = await client.query(
    `SELECT *, (last_spin_at IS NOT NULL AND last_spin_at > clock_timestamp() - make_interval(secs => $3)) AS too_fast,
            (last_spin_at IS NULL OR last_spin_at <= clock_timestamp() - make_interval(secs => $4)) AS fresh_session
     FROM slot_state WHERE user_id=$1 AND machine_id=$2 FOR UPDATE`, [uid, machineId, MIN_INTERVAL_MS / 1000, Live.SESSION_GAP_SEC]);
  return { state: stateFromRow(row), tooFast: row.too_fast, row };
}

// state を JSONB と旧列に保存。last_spin_at と live（後告知の見た目）は spin のときだけ更新（stop は live をそのまま）。
// net = 差枚（Live.applyNet 済み）
async function saveState(client, uid, machineId, state, touchSpin, net, live) {
  const s = Engine.toLegacyRow(state);
  await client.query(
    `UPDATE slot_state SET data=$1::jsonb, mode=$2, at_games_left=$3, at_set=$4, at_gain=$5, since_hit=$6, net=$9${touchSpin ? ', last_spin_at=clock_timestamp(), live=$10::jsonb' : ''}
     WHERE user_id=$7 AND machine_id=$8`,
    [JSON.stringify(state), s.mode, s.at_games_left, s.at_set, s.at_gain, s.since_hit, uid, machineId, net,
      ...(touchSpin ? [live ? JSON.stringify(live) : null] : [])]);
}

// 統計と速報。countGame: games を +1 するか（spin のときだけ）。koyaku は列のある小役だけ数える
async function applyEvents(client, today, machineId, uid, koyaku, events, countGame) {
  const d = { games: countGame ? 1 : 0, at_count: 0, cz_count: 0, kiwami_count: 0 };
  for (const c of KOYAKU_COLS) d[c] = c === koyaku ? 1 : 0;
  for (const e of events) {
    if (e.type === 'at_start') { d.at_count++; if (e.kiwami) d.kiwami_count++; }
    else if (e.type === 'cz_start') d.cz_count++;
    else if (e.type === 'kiwami_up' && e.reason !== 'freeze') d.kiwami_count++; // freeze は at_start で数え済み
  }
  const cols = STAT_COLS;
  const { rows: [stats] } = await client.query(
    `INSERT INTO slot_stats (day, machine_id, ${cols.join(', ')})
     VALUES ($1, $2, ${cols.map((_, i) => '$' + (i + 3)).join(', ')})
     ON CONFLICT (day, machine_id) DO UPDATE SET ${cols.map(c => `${c} = slot_stats.${c} + EXCLUDED.${c}`).join(', ')}
     RETURNING ${cols.join(', ')}`,
    [today, machineId, ...cols.map(c => d[c])]);
  const end = events.find(e => e.type === 'at_end');
  if (end && (end.gain >= SPEC.FEED_MIN_GAIN || end.sets >= SPEC.FEED_MIN_SETS || end.ending || end.kiwami)) {
    await client.query('INSERT INTO slot_feed (user_id, machine_id, sets, gain, kiwami, ending) VALUES ($1,$2,$3,$4,$5,$6)',
      [uid, machineId, end.sets | 0, end.gain | 0, !!end.kiwami, !!end.ending]);
  }
  return stats;
}

function mount(app, { pool, auth, getFlags, bonusDay, isAdmin, ready }) {
  // 起動直後（初回デプロイ）はテーブル作成が裏で走っているので、スロットの API はそれを待ってから動く
  if (ready) app.use('/api/slot', async (req, res, next) => { await ready(); next(); });
  // ホール:台データ・自分の状態・所持メダル・速報・ランキング。1日1回のメダルボーナスもここで付ける
  app.get('/api/slot/hall', auth, async (req, res) => {
    if ((await getFlags()).siteLocked) return res.status(423).json({ error: 'サイトがロック中です' });
    const uid = req.user.id, today = bonusDay();
    const bonus = await pool.query(
      `UPDATE users SET medals = COALESCE(medals,0) + $1, medal_bonus_day = $2
       WHERE id = $3 AND medal_bonus_day IS DISTINCT FROM $2 RETURNING medals`, [DAILY_BONUS, today, uid]);
    const { rows: [me] } = await pool.query('SELECT COALESCE(medals,0) AS medals, medal_rescue_day FROM users WHERE id=$1', [uid]);
    const [stats, mine, feed, ranking] = await Promise.all([
      pool.query('SELECT * FROM slot_stats WHERE day=$1', [today]),
      pool.query(`SELECT machine_id, mode, at_games_left, at_set, at_gain, since_hit, data, net,
                         EXTRACT(EPOCH FROM (now() - last_spin_at)) AS ago FROM slot_state WHERE user_id=$1`, [uid]),
      pool.query(`SELECT f.machine_id, f.sets, f.gain, f.kiwami, f.ending, f.created_at, u.username, u.avatar
                  FROM slot_feed f JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT 50`),
      pool.query(`SELECT id, username, avatar, frame, medals FROM users
                  WHERE COALESCE(medals,0) > 0 ORDER BY medals DESC, id LIMIT 20`),
    ]);
    const byMachine = Object.fromEntries(stats.rows.map(r => [r.machine_id, r]));
    res.json({
      medals: me.medals,
      dailyBonus: bonus.rows[0] ? DAILY_BONUS : 0,
      rescueAvailable: me.medals < SPEC.BET && me.medal_rescue_day !== today,
      machines: SPEC.MACHINES.map(m => {
        const s = byMachine[m.id] || {};
        return { id: m.id, model: m.model, stats: Object.fromEntries(STAT_COLS.map(k => [k, s[k] || 0])) };
      }),
      // net = この台の「今回」の差枚（3 分空いていたら次の spin で 0 からなので 0）。ago = 前回 spin からの秒（null = まだ）
      myState: mine.rows.map(r => {
        const ago = r.ago == null ? null : Math.max(0, Math.round(Number(r.ago)));
        return { machineId: r.machine_id, state: Engine.publicState(stateFromRow(r)),
          net: ago != null && ago < Live.SESSION_GAP_SEC ? (r.net | 0) : 0, ago };
      }),
      feed: feed.rows,
      ranking: ranking.rows,
    });
  });

  // いま打っている人（3 分以内に回した・自分以外・(人, 台) ごと）。中身は公開 state の要約だけ（server/slot-live.js）
  app.get('/api/slot/live', auth, async (req, res) => {
    if ((await getFlags()).siteLocked) return res.status(423).json({ error: 'サイトがロック中です' });
    const { rows } = await pool.query(
      `SELECT s.*, u.username, u.avatar, EXTRACT(EPOCH FROM (now() - s.last_spin_at)) AS ago
       FROM slot_state s JOIN users u ON u.id = s.user_id
       WHERE s.last_spin_at > now() - make_interval(secs => $2) AND s.user_id <> $1
       ORDER BY s.last_spin_at DESC LIMIT 30`, [req.user.id, Live.SESSION_GAP_SEC]);
    const players = [];
    for (const r of rows) {
      if (!SPEC.MACHINES.some(m => m.id === r.machine_id)) continue;
      try { players.push(Live.liveSummary(r, stateFromRow(r))); }
      catch (e) { /* 壊れた行は出さない */ }
    }
    res.json({ players });
  });

  // 1 ゲーム回す（未精算の押し順ベルがあれば外れで精算してから）
  app.post('/api/slot/spin', auth, async (req, res) => {
    if ((await getFlags()).siteLocked) return res.status(423).json({ error: 'サイトがロック中です' });
    const machineId = Number(req.body && req.body.machineId);
    const mc = SPEC.MACHINES.find(m => m.id === machineId);
    if (!mc) return res.status(400).json({ error: '台が不正です' });
    const reqForce = req.body && req.body.force;
    // 強制（演出確認）はデモ専用。本番の API では管理者でも受け付けない（ALLOW_SLOT_FORCE=1 のときだけ。検証用）
    const force = process.env.ALLOW_SLOT_FORCE === '1' && isAdmin(req.user) && FORCES.includes(reqForce) ? reqForce : undefined;
    const uid = req.user.id, today = bonusDay();

    const client = await pool.connect();
    let failed;
    try {
      await client.query('BEGIN');
      const { rows: [u] } = await client.query('SELECT COALESCE(medals,0) AS medals FROM users WHERE id=$1 FOR UPDATE', [uid]);
      if (!u) { await client.query('ROLLBACK'); return res.status(401).json({ error: 'ユーザーがいません' }); }
      const { state: cur, tooFast, row } = await loadState(client, uid, machineId);
      if (tooFast) {
        await client.query('ROLLBACK');
        return res.status(429).json({ error: '回すのが速すぎます' });
      }
      // このゲームの BET（前のゲームがリプレイなら 0 = 無料の1回転）。精算前のメダルで判定
      const bet = Engine.betOf(cur);
      if (u.medals < bet) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'メダルが足りません', code: 'no_medals' });
      }
      const setting = await ensureSetting(client, today, machineId);
      const { settled, result: r } = Engine.lever(SPEC.MODELS[mc.model], setting, cur, cryptoRng, force, cryptoRng);
      const delta = (settled ? settled.payout : 0) + r.payout - r.bet;
      const medals = u.medals + delta;
      await client.query('UPDATE users SET medals=$1 WHERE id=$2', [medals, uid]);
      const net = Live.spinNet(row.fresh_session, row.net, settled ? settled.payout : 0, r.payout, r.bet); // 3 分空いていたら 0 から
      r.cue.annRoll = cryptoRng();   // 告知のタイミングの乱数（毎ゲーム。画面のシナリオが使う。当たりの有無は分からない）
      const out = { koyaku: r.koyaku, payout: r.payout, bet: r.bet, freeNext: r.freeNext, pendingStop: r.pendingStop, navi: r.navi, cue: r.cue,
        events: r.events, medals, net, state: Engine.publicState(r.state),
        settledPayout: settled ? settled.payout : null, settledEvents: settled ? settled.events : [] };
      // 後告知なら一覧には当たる前の見た目（次の spin まで）
      await saveState(client, uid, machineId, r.state, true, net, Live.heldAfterSpin(out, Engine.publicState(cur), out.state));
      if (settled) await applyEvents(client, today, machineId, uid, null, settled.events, false);
      const stats = await applyEvents(client, today, machineId, uid, r.koyaku, r.events, true);
      await client.query('COMMIT');
      // 精算まで終わったゲームだけ合図（押し順ベルの途中は stop のときに送る）。失敗しても応答は返す
      if (settled || !r.pendingStop) await Live.ping(machineId);
      res.json(Object.assign(out, { stats }));
    } catch (e) {
      failed = e; // 壊れた接続をプールに戻さない
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release(failed);
    }
  });

  // 押し順ベルの精算。order = 押した順 [i,j,k]（[0,1,2] の順列以外は外れ扱い）
  app.post('/api/slot/stop', auth, async (req, res) => {
    if ((await getFlags()).siteLocked) return res.status(423).json({ error: 'サイトがロック中です' });
    const machineId = Number(req.body && req.body.machineId);
    const mc = SPEC.MACHINES.find(m => m.id === machineId);
    if (!mc) return res.status(400).json({ error: '台が不正です' });
    let order = req.body && req.body.order;
    if (Array.isArray(order) && order.length === 3) {
      order = order.map(Number);
      if (![0, 1, 2].every(i => order.includes(i))) order = null;
    } else order = null;
    const uid = req.user.id, today = bonusDay();

    const client = await pool.connect();
    let failed;
    try {
      await client.query('BEGIN');
      const { rows: [u] } = await client.query('SELECT COALESCE(medals,0) AS medals FROM users WHERE id=$1 FOR UPDATE', [uid]);
      if (!u) { await client.query('ROLLBACK'); return res.status(401).json({ error: 'ユーザーがいません' }); }
      const { state: cur, row } = await loadState(client, uid, machineId); // 連打判定は使わない
      if (!cur.pending) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: '精算するベルがありません', code: 'no_pending' });
      }
      const wantOrder = cur.pending.order;
      const setting = await ensureSetting(client, today, machineId);
      const r = Engine.settleStop(SPEC.MODELS[mc.model], setting, cur, order, cryptoRng);
      const medals = u.medals + r.payout;
      await client.query('UPDATE users SET medals=$1 WHERE id=$2', [medals, uid]);
      const net = Live.applyNet(false, row.net, r.payout);
      await saveState(client, uid, machineId, r.state, false, net);
      const stats = await applyEvents(client, today, machineId, uid, null, r.events, false);
      await client.query('COMMIT');
      await Live.ping(machineId);
      res.json({ payout: r.payout, correct: r.correct, order: wantOrder, medals, net, events: r.events,
        state: Engine.publicState(r.state), stats });
    } catch (e) {
      failed = e;
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release(failed);
    }
  });

  // 0 枚救済（1 日 1 回、3 枚未満なら 30 枚に）
  app.post('/api/slot/rescue', auth, async (req, res) => {
    if ((await getFlags()).siteLocked) return res.status(423).json({ error: 'サイトがロック中です' });
    const today = bonusDay();
    const { rows } = await pool.query(
      `UPDATE users SET medals = $1, medal_rescue_day = $2
       WHERE id = $3 AND COALESCE(medals,0) < $4 AND medal_rescue_day IS DISTINCT FROM $2 RETURNING medals`,
      [RESCUE_TO, today, req.user.id, SPEC.BET]);
    if (!rows[0]) return res.status(400).json({ error: '今日は救済を受け取れません' });
    res.json({ medals: rows[0].medals });
  });
}

module.exports = { mount, initSlotDB, addMedalsForPoints };
