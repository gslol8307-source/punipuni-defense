'use strict';
/**
 * NEON DEFENSE ―ネオン要塞― サーバー本体（権威型）
 * ゲーム進行・通貨・ガチャ・トレード・管理者配布は全部サーバーが計算する。
 */
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { RELEASE, PROTOCOL_VERSION, FLAGS, flagOn, audit, auditLog, serverInfo } = require('./server/infra');
const catalog = require('./server/catalog');
const ledger = require('./server/ledger');
const { XMAS_ACTIVE, RARITIES, RARITY_HP, DUP_SHARDS, UNIT_ROWS, PLACE_LIMITS, UNITS, STARTERS, GACHA_RATES, GACHA, BOXES, STAGES, STAGE_MAP, ISLANDS, ISLAND_MAP, STORY_CHAPTERS, STORY_MAP, islandUnlocked, islandUnlockText, DIFFICULTIES, DIFF_MAP, LOGIN_BONUS_TABLE, SKINS, QUESTS, ACHS, BP_TIERS, MODES, MODE_MAP, TRAITS, TRAIT_MAP, EQUIP_SLOTS, EQUIP_SLOT_LABEL, EQUIP_DEFS, EQUIP_MAP, EQUIP_GACHA, EQUIP_DISMANTLE, EQUIP_MAX_LV, equipScaledStats, equipBonus, grantEquip, CODES, COLLECTION_REWARDS, BEGINNER, challengeMod, OLD_UNIT_MAP, unitStats, pickupNow, catalogPayload } = catalog;
const { CURRENT_SCHEMA_VERSION, todayJST, weekKeyJST, levelFromXp, xpForLevel, titleFor, ensureData, freshData, statValue, questClaimed, questList, achList, isAdminData, publicProfile } = require('./server/profile');

const ADMIN_ID = String(process.env.ADMIN_ID || 'nubi2079').toLowerCase();

// ===== アカウント保存（DATABASE_URLがあればPostgres/Neon、無ければファイル）=====
const DATA_DIR = path.join(__dirname, 'data');
const ACC_FILE = path.join(DATA_DIR, 'accounts.json');
let accounts = {}; // idLower -> account data
function loadAccountsFromFile() {
  try { accounts = JSON.parse(fs.readFileSync(ACC_FILE, 'utf8')); } catch (e) { accounts = {}; }
  if (!accounts || typeof accounts !== 'object') accounts = {};
}
/* ===== Phase 1: 通貨台帳 =====
 * 残高スナップショットとの差分で全通貨変動を捕捉し、台帳へ記録する。
 * DB時は残高保存と台帳INSERTを同一トランザクション、ファイル時は
 * 台帳追記→アカウント原子置換の順で書く（txId一意で再適用しない）。 */
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.jsonl');
const ledgerSnapshots = new Map(); // accountKey -> balances
let pendingLedgerEntries = [];     // DB未書込み分（失敗時は保持して再試行）
let ledgerCtx = null;              // 現在の操作コンテキスト {reason, opId}
const inflightOps = new WeakMap(); // accountObj -> Map(opId -> [ack,...]) 同時二重送信の待ち合わせ
function captureLedger(ctx) {
  if (!flagOn('ledger')) return [];
  const made = [];
  for (const [key, a] of Object.entries(accounts)) {
    if (!a || a.isGuest) continue;
    ensureData(a, key);
    const now = ledger.balancesOf(a);
    let before = ledgerSnapshots.get(key);
    if (!before) before = { coins: 0, gems: 0, shards: 0, ginger: 0 }; // 期首残高として記録
    const { entries, rollbacks } = ledger.diffEntries(key, before, now,
      ctx || ledgerCtx || { reason: before.coins || before.gems ? 'system' : 'opening-balance' });
    for (const r of rollbacks) {
      a[r.currency] = r.restored;
      audit('ledger-negative-rollback', { account: key, ...r });
    }
    for (const e of entries) {
      made.push(e);
      a.ledgerRecent.unshift(e);
      audit('currency', { account: key, currency: e.currency, amount: e.amount, balanceAfter: e.balanceAfter, reason: e.reason, opId: e.opId, txId: e.txId });
    }
    if (entries.length) a.ledgerRecent = a.ledgerRecent.slice(0, 100);
    ledgerSnapshots.set(key, ledger.balancesOf(a));
  }
  if (made.length) pendingLedgerEntries.push(...made);
  return made;
}
function flushLedgerToFile() {
  if (!pendingLedgerEntries.length) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(LEDGER_FILE, pendingLedgerEntries.map(e => JSON.stringify(e)).join('\n') + '\n');
    pendingLedgerEntries = [];
  } catch (e) { console.error('ledger file append failed', e); }
}
function saveAccountsToFile() {
  captureLedger();
  flushLedgerToFile();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = ACC_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(accounts, null, 1));
    fs.renameSync(tmp, ACC_FILE);
  } catch (e) { console.error('account save failed', e); }
}
const DATABASE_URL = process.env.DATABASE_URL || '';
let pgPool = null;
if (DATABASE_URL) {
  try {
    const { Pool } = require('pg');
    const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(DATABASE_URL);
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5, connectionTimeoutMillis: 10000,
    });
    pgPool.on('error', (e) => console.error('pg pool error', e.message));
  } catch (e) {
    console.error('pg init failed, falling back to file storage', e);
    pgPool = null;
  }
}
let dbSaveInFlight = false, dbSaveQueued = false, dbRetryNeeded = false, dbReady = false;
async function saveAccountsToDb() {
  if (!pgPool) return;
  if (dbSaveInFlight) { dbSaveQueued = true; return; }
  dbSaveInFlight = true;
  captureLedger();
  const ledgerBatch = pendingLedgerEntries;
  pendingLedgerEntries = [];
  const client = await pgPool.connect().catch(() => null);
  try {
    if (!client) throw new Error('pg connect failed');
    await client.query('BEGIN');
    const entries = Object.entries(accounts);
    if (entries.length) {
      const values = [], params = [];
      entries.forEach(([key, data], i) => {
        values.push(`($${i * 2 + 1}, $${i * 2 + 2}::jsonb, now())`);
        params.push(key, JSON.stringify(data));
      });
      await client.query(
        `INSERT INTO accounts (username, data, updated_at) VALUES ${values.join(',')}
         ON CONFLICT (username) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, params);
    }
    for (const e of ledgerBatch) {
      await client.query(
        `INSERT INTO currency_ledger (tx_id, account, currency, amount, balance_before, balance_after, reason, op_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,to_timestamp($9/1000.0)) ON CONFLICT (tx_id) DO NOTHING`,
        [e.txId, e.account, e.currency, e.amount, e.balanceBefore, e.balanceAfter, e.reason, e.opId, e.at]);
    }
    await client.query('COMMIT');
    dbRetryNeeded = false;
  } catch (e) {
    if (client) { try { await client.query('ROLLBACK'); } catch (_) {} }
    pendingLedgerEntries = ledgerBatch.concat(pendingLedgerEntries); // 台帳は失わない。再試行で書く
    audit('ledger-db-rollback', { error: String(e && e.message || e), entries: ledgerBatch.length });
    console.error('account db save failed', e.message);
    dbRetryNeeded = true;
  } finally {
    if (client) client.release();
    dbSaveInFlight = false;
    if (dbSaveQueued) { dbSaveQueued = false; saveAccountsToDb(); }
  }
}
setInterval(() => { if (dbRetryNeeded) saveAccountsToDb(); }, 5000);
function saveAccounts() {
  if (pgPool && dbReady) saveAccountsToDb();
  else if (pgPool) dbRetryNeeded = true;
  else saveAccountsToFile();
}
loadAccountsFromFile();
async function initAccountStore() {
  if (!pgPool) { console.log('account store: file (data/accounts.json)'); return; }
  try {
    await pgPool.query(`CREATE TABLE IF NOT EXISTS accounts (
      username TEXT PRIMARY KEY, data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await pgPool.query(`CREATE TABLE IF NOT EXISTS currency_ledger (
      tx_id TEXT PRIMARY KEY, account TEXT NOT NULL, currency TEXT NOT NULL,
      amount BIGINT NOT NULL, balance_before BIGINT NOT NULL, balance_after BIGINT NOT NULL,
      reason TEXT, op_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await pgPool.query('CREATE INDEX IF NOT EXISTS currency_ledger_account_idx ON currency_ledger (account, created_at)');
    dbReady = true;
    const res = await pgPool.query('SELECT username, data FROM accounts');
    if (res.rows.length) {
      const fromDb = {};
      for (const row of res.rows) fromDb[row.username] = row.data;
      accounts = fromDb;
      console.log(`account store: postgres (${res.rows.length} accounts loaded)`);
    } else if (Object.keys(accounts).length) {
      console.log(`account store: postgres (migrating ${Object.keys(accounts).length} accounts from file)`);
      await saveAccountsToDb();
    } else {
      console.log('account store: postgres (empty)');
    }
    for (const k of Object.keys(accounts)) ensureData(accounts[k], k);
    const swept = ledger.sweepPending(accounts, 0, Date.now()); // 起動時: 未完了取引は未適用として掃除
    if (swept) audit('pending-tx-swept', { count: swept, phase: 'startup' });
    saveAccounts();
  } catch (e) {
    console.error('account db init failed, falling back to file storage', e.message);
    pgPool = null;
    console.log('account store: file (data/accounts.json)');
  }
}
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString('hex'); }
function hashToken(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }
let accountsDirty = false;
function markDirty() { accountsDirty = true; }
setInterval(() => { if (accountsDirty) { accountsDirty = false; saveAccounts(); } }, 3000);
setInterval(() => { const n = ledger.sweepPending(accounts, 60000, Date.now()); if (n) { audit('pending-tx-swept', { count: n }); markDirty(); } }, 30000);
function persist(data) { if (data && !data.isGuest) markDirty(); }

function applyLoginBonus(a) {
  ensureData(a, a.id);
  const today = todayJST();
  if (a.lastLogin === today) return null;
  const yesterday = new Date(Date.now() + 9 * 3600 * 1000 - 86400000).toISOString().slice(0, 10);
  a.loginStreak = a.lastLogin === yesterday ? (a.loginStreak || 0) + 1 : 1;
  a.lastLogin = today;
  const day = ((a.loginStreak - 1) % 7) + 1;
  const t = LOGIN_BONUS_TABLE[day - 1];
  const ginger = XMAS_ACTIVE ? 5 : 0;
  a.coins += t.coins; a.gems += t.gems; a.ginger += ginger;
  persist(a);
  return { day, coins: t.coins, gems: t.gems, ginger };
}
// クエスト達成通知（達成した瞬間に1回だけ）
const questNotified = new WeakMap();
function seedQuestNotice(a) {
  const s = new Set();
  for (const q of QUESTS) if (!questClaimed(a, q) && statValue(a, q.stat) >= q.target) s.add(q.id + ':' + (q.kind === 'daily' ? todayJST() : q.kind === 'weekly' ? weekKeyJST() : ''));
  questNotified.set(a, s);
}
function checkQuestNotice(socketId, a) {
  if (!socketId || !a) return;
  ensureData(a, a.id);
  let s = questNotified.get(a);
  if (!s) { s = new Set(); questNotified.set(a, s); }
  for (const q of QUESTS) {
    const key = q.id + ':' + (q.kind === 'daily' ? todayJST() : q.kind === 'weekly' ? weekKeyJST() : '');
    if (!questClaimed(a, q) && statValue(a, q.stat) >= q.target && !s.has(key)) {
      s.add(key);
      io.to(socketId).emit('notice', { msg: `クエスト達成「${q.name}」報酬を受け取ろう` });
    }
  }
}
function addBpXp(a, xp) { a.battlePass.xp += xp; a.battlePassXp = a.battlePass.xp; }
function grantReward(socketId, a, r) {
  if (!a) return;
  ensureData(a, a.id);
  if (r.coins) a.coins += r.coins;
  if (r.gems) a.gems += r.gems;
  if (r.ginger) a.ginger += r.ginger;
  if (r.xp) a.xp += r.xp;
  if (r.bpXp) addBpXp(a, r.bpXp);
  persist(a);
  if (socketId) {
    io.to(socketId).emit('reward', { coins: r.coins || 0, gems: r.gems || 0, ginger: r.ginger || 0, xp: r.xp || 0, reason: r.reason || '' });
    io.to(socketId).emit('profileUpdate', { profile: publicProfile(a) });
    checkQuestNotice(socketId, a);
  }
}
function emitProfile(socket) {
  if (socket && socket.data.dataObj) socket.emit('profileUpdate', { profile: publicProfile(socket.data.dataObj) });
}
function emitProfileToAccount(key) {
  for (const s of io.sockets.sockets.values()) if (s.data.accountKey === key) emitProfile(s);
}
function validId(u) { return /^[A-Za-z0-9_]{3,16}$/.test(u); }
function findByToken(token) {
  if (!token) return null;
  const th = hashToken(token);
  for (const k of Object.keys(accounts)) if (accounts[k].tokenHash === th) return { key: k, acc: accounts[k] };
  return null;
}
function issueToken(acc) {
  const token = crypto.randomBytes(24).toString('hex');
  acc.tokenHash = hashToken(token); saveAccounts();
  return token;
}
function grantUnit(a, unitId, qty) {
  // 戻り値: {isNew, shards}（重複分は欠片化。qty>1の管理者配布ではcountも増やす）
  const def = UNITS[unitId];
  const isNew = !a.units[unitId];
  let shards = 0;
  const shinyRoll=Math.random()<0.01;
  if (isNew) {
    a.units[unitId] = { lv: 1, count: qty, evo: 0, trait:null, shiny:shinyRoll };
    if (qty > 1) { shards = DUP_SHARDS[def.rarity] * (qty - 1); a.shards += shards; }
  } else {
    a.units[unitId].count += qty; if(shinyRoll)a.units[unitId].shiny=true;
    shards = DUP_SHARDS[def.rarity] * qty; a.shards += shards;
  }
  return { isNew, shards, shiny:shinyRoll };
}
for (const k of Object.keys(accounts)) ensureData(accounts[k], k);
if (!pgPool) { const swept = ledger.sweepPending(accounts, 0, Date.now()); if (swept) audit('pending-tx-swept', { count: swept, phase: 'startup-file' }); }
saveAccounts();

const app = express();
// 外部CDNを使わず、Three.jsはサーバー自体から配信（学校等でCDNが止められても動く）
app.get('/vendor/three.min.js', (req, res) => {
  res.sendFile(__dirname + '/node_modules/three/build/three.min.js');
});
app.get('/vendor/GLTFLoader.js', (req, res) => {
  res.sendFile(__dirname + '/node_modules/three/examples/js/loaders/GLTFLoader.js');
});
app.get('/vendor/SkeletonUtils.js', (req, res) => {
  res.sendFile(__dirname + '/node_modules/three/examples/js/utils/SkeletonUtils.js');
});
/* Apps Script画面（別オリジン）からもモデルを読めるようCORS許可。
   モデルはGitHubに置けるようbase64テキストで同梱し、ここで復元して配信 */
const modelCache = {};
app.get('/models/:name.glb', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  const name = String(req.params.name || '').replace(/[^a-z0-9_-]/gi, '');
  if (!modelCache[name]) {
    try {
      const b64 = require('fs').readFileSync(__dirname + '/public/models/' + name + '.glb.b64.txt', 'utf8');
      modelCache[name] = Buffer.from(b64.replace(/\s/g, ''), 'base64');
    } catch (e) { return res.status(404).send('not found'); }
  }
  res.set('Content-Type', 'model/gltf-binary');
  res.set('Cache-Control', 'public, max-age=86400');
  res.send(modelCache[name]);
});
app.get('/healthz', (req, res) => {
  res.json({ ok: true, release: RELEASE, protocolVersion: PROTOCOL_VERSION, flags: FLAGS,
    uptimeSec: Math.round(process.uptime()), connections: io ? io.sockets.sockets.size : 0,
    ledgerPending: pendingLedgerEntries.length, schemaVersion: CURRENT_SCHEMA_VERSION });
});
app.use(express.static(__dirname + '/public'));
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  /* 一時的な回線遅延で切断扱いにならないよう余裕を持たせる */
  pingInterval: 15000,
  pingTimeout: 45000,
  /* 短時間の切断ならセッション/ルームを復元する */
  connectionStateRecovery: { maxDisconnectionDuration: 5 * 60 * 1000, skipMiddlewares: true },
});
/* 想定外の例外で全員切断にならないよう、落とさず記録する */
process.on('uncaughtException', (e) => console.error('uncaughtException', e));
process.on('unhandledRejection', (e) => console.error('unhandledRejection', e));
const PORT = process.env.PORT || 3000;

// ===== マップ / バトル =====
const PATH = [[-32, -14], [18, -14], [18, 2], [-18, 2], [-18, 16], [34, 16]];
function pathSegs() {
  const segs = []; let total = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i], b = PATH[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len, start: total }); total += len;
  }
  return { segs, total };
}
const MAP = pathSegs();
function posAt(dist) {
  for (const s of MAP.segs) {
    if (dist <= s.start + s.len) {
      const t = s.len ? (dist - s.start) / s.len : 0;
      return { x: s.a[0] + (s.b[0] - s.a[0]) * t, z: s.a[1] + (s.b[1] - s.a[1]) * t, ang: Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]) };
    }
  }
  return null;
}
function onPath(x, z) {
  for (const s of MAP.segs) {
    const vx = s.b[0] - s.a[0], vz = s.b[1] - s.a[1];
    const wx = x - s.a[0], wz = z - s.a[1];
    const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz || 1)));
    if (Math.hypot(x - (s.a[0] + vx * t), z - (s.a[1] + vz * t)) < 3.2) return true;
  }
  return false;
}
const PLAYER_COLORS = ['#ff5252', '#42a5f5', '#66bb6a', '#ffa726', '#ab47bc', '#26c6da', '#ef9a9a', '#a5d6a7'];
const ENEMY_DEFS = {
  drone: { hp: 30, speed: 3.2, reward: 8, name: 'ドローン', lives:1 },
  raptor: { hp: 80, speed: 5.5, reward: 12, name: 'ラプター', lives:1 },
  speeder: { hp: 55, speed: 7.2, reward: 16, name: 'スピーダー', lives:1 },
  brute: { hp: 300, speed: 2.1, reward: 30, name: 'ブルート', lives:2 },
  armored: { hp: 520, speed: 2.4, reward: 45, name: 'アーマード', lives:2, resist:0.45 },
  healer: { hp: 220, speed: 3.4, reward: 55, name: 'リペアラー', lives:1, heal:0.02 },
  swarm: { hp: 18, speed: 4.6, reward: 5, name: 'スウォーム', lives:1 },
  titan: { hp: 5000, speed: 1.6, reward: 300, name: 'タイタン', lives:5 },
  megatitan: { hp: 26000, speed: 1.25, reward: 1200, name: 'メガタイタン', lives:10 },
};
const rooms = new Map();
function newRoom(code, stage, difficulty, mode, islandId, storyChapter) {
  const r = {
    code, stage, difficulty, islandId: ISLAND_MAP[islandId] ? islandId : null, storyChapter: STORY_MAP[storyChapter] ? storyChapter : null, mode: MODE_MAP[mode]?mode:'normal', spectators:new Map(), autoSkip:false, players: new Map(), towers: new Map(), enemies: new Map(),
    disconnected: new Map(), hits: [],
    wave: 0, lives: 20, phase: 'build', spawnQueue: [], spawnTimer: 0, speed: 1, prepEndsAt: null,
    nextEnemyId: 1, nextTowerId: 1, countedPlay: false, emptySince: null,
  };
  rooms.set(code, r); return r;
}
function resetRoom(r, stage, difficulty, mode, islandId, storyChapter) {
  r.stage = stage; r.difficulty = difficulty; r.islandId = ISLAND_MAP[islandId] ? islandId : null; r.storyChapter = STORY_MAP[storyChapter] ? storyChapter : null; if(mode&&MODE_MAP[mode])r.mode=mode;
  r.towers.clear(); r.enemies.clear(); r.disconnected.clear(); r.hits = [];
  r.wave = 0; r.lives = 20; r.phase = 'build'; r.spawnQueue = []; r.speed = 1; r.prepEndsAt = null;
  r.countedPlay = false;
  for (const p of r.players.values()) { p.money = 500; p.kills = 0; p.statsRecorded = false; }
}
function stashPlayer(room, p) {
  const key = p.accountKey ? 'acc:' + p.accountKey : 'guest:' + p.displayName;
  room.disconnected.set(key, { oldSid: p.sid, money: p.money, kills: p.kills || 0, color: p.color, statsRecorded: !!p.statsRecorded, leftAt: Date.now() });
}
function waveComp(wave, mode, islandId) {
  const q = [];
  if(mode==='bossrush'){for(let i=0;i<Math.min(8,1+Math.floor(wave/2));i++)q.push('titan');for(let i=0;i<wave*2;i++)q.push(i%3?'raptor':'brute');return q;}
  if(mode==='raid'){q.push(wave>=5?'megatitan':'titan');for(let i=0;i<4+wave;i++)q.push(i%4?'drone':'brute');return q;}
  const n = 6 + wave * 2;
  for (let i = 0; i < n; i++) {
    if (wave>=12 && i%11===10) q.push('healer');
    else if (wave>=9 && i%9===8) q.push('armored');
    else if (wave>=7 && i%6===5) q.push('speeder');
    else if (wave>=4 && i%8<3 && wave%3===0) q.push('swarm');
    else if (wave >= 5 && i % 7 === 6) q.push('brute');
    else if (wave >= 3 && i % 5 === 4) q.push('raptor');
    else q.push('drone');
  }
  if (wave % 10 === 0) for (let i = 0; i < 1 + Math.floor(wave / 30); i++) q.push(wave>=30?'megatitan':'titan');
  if (wave % 5 === 0 && wave % 10 !== 0) q.push('brute','brute');
  /* Phase 3: 島ごとの敵傾向（既存敵の組み合わせで個性を出す） */
  const isl = ISLAND_MAP[islandId];
  if (isl && isl.bias && wave >= 2) {
    let replaced = 0;
    for (let i = 0; i < q.length && replaced < Math.ceil(wave / 2); i++) {
      if (q[i] === 'drone' && i % 3 === 1) { q[i] = isl.bias.kind; replaced++; }
    }
  }
  return q;
}
function makeEnemy(room, kind) {
  const def = ENEMY_DEFS[kind];
  const diff = DIFF_MAP[room.difficulty] || DIFFICULTIES[0];
  const waveMul = (1 + 0.18 * (room.wave - 1)) * Math.pow(1.1, room.wave - 1);
  let modeHp=1,modeSpeed=1,modeReward=1;
  if(room.mode==='endless'){modeHp=Math.pow(1.06,Math.max(0,room.wave-10));modeReward=1.2;}
  if(room.mode==='bossrush'){modeHp=0.55;modeReward=1.6;}
  if(room.mode==='raid'){modeHp=kind==='titan'?18:2;modeSpeed=0.75;modeReward=2;}
  if(room.mode==='challenge'){const c=challengeMod();modeHp=c.hp;modeSpeed=c.speed;modeReward=c.reward;}
  if(room.mode==='story'){modeReward=1.3;}
  if(room.mode==='legacy'){modeHp=0.7;modeReward=0.8;}
  if(room.mode==='pvp'){modeReward=1.2;}
  const isl = ISLAND_MAP[room.islandId];
  const hp = Math.round(def.hp * waveMul * diff.hpMul * modeHp * (isl ? isl.hpMul : 1));
  const p = posAt(0);
  return {
    id: room.nextEnemyId++, kind, dist: 0, x: p.x, z: p.z, ang: p.ang,
    hp, maxHp: hp, speed: def.speed*modeSpeed*(isl ? isl.speedMul : 1), reward: Math.round(def.reward * diff.rewardMul * modeReward * (isl ? isl.rewardMul : 1)),
    slowUntil: 0, slowFactor: 1,
  };
}
const WAVE_PREP_MS = 10000;
function startWave(room) {
  if (room.phase !== 'build') return;
  room.prepEndsAt = null;
  if (!room.countedPlay) {
    room.countedPlay = true;
    for (const p of room.players.values()) {
      ensureData(p.data, p.data.id);
      p.data.questStats.games++; p.data.daily.games++; p.data.weekly.games++;
      if (room.players.size > 1) p.data.questStats.coop++;
      persist(p.data); checkQuestNotice(p.sid, p.data);
    }
  }
  room.wave++; room.phase = 'wave';
  room.spawnQueue = waveComp(room.wave, room.mode, room.islandId); room.spawnTimer = 0;
  // farm収入（Wave開始時に所有者へ）
  for (const t of room.towers.values()) {
    if (!t.farm) continue;
    const owner = room.players.get(t.ownerSid);
    if (owner) { owner.money += t.farm; io.to(owner.sid).emit('notice', { msg: `${UNITS[t.unitId].name} 収入 +${t.farm}` }); }
  }
  const isBoss = room.spawnQueue.some(k=>k.includes('titan'));
  io.to(room.code).emit('notice', { msg: isBoss ? `WARNING ― Wave ${room.wave} タイタン接近` : `Wave ${room.wave} 迎撃開始` });
}
function recordWaveCleared(room, clearedWave) {
  const diff = DIFF_MAP[room.difficulty] || DIFFICULTIES[0];
  const isl = ISLAND_MAP[room.islandId];
  const islMul = isl ? isl.rewardMul : 1;
  const coopMul = 1 + 0.25 * Math.max(0, room.players.size - 1);
  for (const p of room.players.values()) {
    const a = p.data; ensureData(a, a.id);
    a.totalWavesCleared++;
    a.questStats.waves++; a.daily.waves++; a.weekly.waves++;
    if (clearedWave > a.bestWave) a.bestWave = clearedWave;
    const coins = Math.round((20 + clearedWave * 2) * diff.rewardMul * coopMul * islMul);
    const xp = Math.round((10 + clearedWave * 2) * diff.rewardMul * coopMul * islMul);
    const ginger = room.stage === 'xmas' ? 3 + Math.floor(clearedWave / 5) : 0;
    grantReward(p.sid, a, { coins, ginger, xp, bpXp: xp, reason: `Wave ${clearedWave} クリア` });
    if (isl) {
      if (clearedWave > (a.islandProgress.bestWave[isl.id] || 0)) a.islandProgress.bestWave[isl.id] = clearedWave;
      if (clearedWave >= 10 && !a.islandProgress.cleared.includes(isl.id)) {
        a.islandProgress.cleared.push(isl.id); persist(a);
        grantReward(p.sid, a, { coins: Math.round(300 * isl.rewardMul), gems: Math.min(30, 5 + isl.no * 2), xp: Math.round(150 * isl.rewardMul), reason: isl.name + ' 制圧完了' });
        io.to(p.sid).emit('notice', { msg: isl.name + ' 制圧！ 次の島が解放された' });
      }
    }
    if (room.storyChapter && clearedWave >= 10 && !a.storyProgress.cleared.includes(room.storyChapter)) {
      a.storyProgress.cleared.push(room.storyChapter); persist(a);
      io.to(p.sid).emit('notice', { msg: (STORY_MAP[room.storyChapter]||{}).title + ' クリア！ ストーリー画面で報酬を受け取ろう' });
    }
    if (clearedWave === 10 && !a.clearedStages.includes(room.stage)) {
      a.clearedStages.push(room.stage); persist(a);
      grantReward(p.sid, a, { coins: Math.round(300 * diff.rewardMul), xp: Math.round(150 * diff.rewardMul), reason: `${STAGE_MAP[room.stage].name} 制圧完了` });
    }
  }
}
function recordGameOver(room) {
  const diff = DIFF_MAP[room.difficulty] || DIFFICULTIES[0];
  for (const p of room.players.values()) {
    if (p.statsRecorded) continue;
    p.statsRecorded = true;
    const a = p.data; ensureData(a, a.id);
    a.gamesPlayed++;
    if (room.wave > a.bestWave) a.bestWave = room.wave;
    grantReward(p.sid, a, { coins: Math.round(room.wave * 5 * diff.rewardMul), xp: Math.round(room.wave * 10 * diff.rewardMul), reason: `Wave ${room.wave} 到達` });
    if (room.islandId && room.wave > (a.islandProgress.bestWave[room.islandId] || 0)) a.islandProgress.bestWave[room.islandId] = room.wave;
    a.history.unshift({at:Date.now(),mode:room.mode||'normal',stage:room.stage,islandId:room.islandId||null,difficulty:room.difficulty,wave:room.wave,kills:p.kills||0});
    a.history=a.history.slice(0,50);
    if(room.mode==='pvp'&&room.players.size>1){
      const scores=[...room.players.values()].map(x=>(x.kills||0)).sort((x,y)=>y-x);
      if((p.kills||0)>=scores[0]&&scores[0]>0){a.pvpWins++;a.pvpRating+=25;grantReward(p.sid,a,{gems:10,reason:'ランク対戦 勝利'});}
      else a.pvpRating=Math.max(0,a.pvpRating-10);
    }
    if(a.clanName)a.clanContrib+=room.wave;
    persist(a);
  }
}
const TICK = 1 / 20;
function damageEnemy(room, tower, e, dmg, kind, now) {
  if (!room.enemies.has(e.id)) return;
  const def=ENEMY_DEFS[e.kind]||{}; if(def.resist)dmg*= (1-def.resist);
  e.hp -= dmg;
  room.hits.push({ x: Math.round(e.x * 10) / 10, z: Math.round(e.z * 10) / 10, dmg: Math.round(dmg), kind, unitId: tower.unitId });
  if (tower.slow) { e.slowUntil = now + tower.slowDur; e.slowFactor = tower.slow; }
  if (e.hp <= 0) {
    room.enemies.delete(e.id);
    const owner = room.players.get(tower.ownerSid);
    if (owner) {
      owner.money += Math.round(e.reward*(tower.rewardMul||((TRAIT_MAP[(owner.data.units[tower.unitId]||{}).trait]||{}).reward||1))); owner.kills = (owner.kills || 0) + 1;
      const a = owner.data; ensureData(a, a.id);
      a.totalKills++; a.questStats.kills++; a.daily.kills++; a.weekly.kills++; persist(a);
      checkQuestNotice(owner.sid, a);
      if (e.kind.includes('titan')) grantReward(owner.sid, a, { coins: e.kind==='megatitan'?500:100, gems: e.kind==='megatitan'?25:5, xp: 50, reason: 'タイタン撃破' });
    }
  }
}
function tickRoom(room) {
  if (room.players.size === 0 || room.phase === 'over') return;
  if (room.spawnQueue.length) {
    room.spawnTimer -= TICK;
    if (room.spawnTimer <= 0) {
      const e = makeEnemy(room, room.spawnQueue.shift());
      room.enemies.set(e.id, e); room.spawnTimer = 0.8;
    }
  }
  const now = Date.now() / 1000;
  for (const e of [...room.enemies.values()]) {
    e.dist += e.speed * (now < e.slowUntil ? e.slowFactor : 1) * TICK;
    const p = posAt(e.dist);
    if (!p) {
      room.enemies.delete(e.id);
      room.lives -= (ENEMY_DEFS[e.kind]&&ENEMY_DEFS[e.kind].lives)||1;
      if (room.lives <= 0) {
        room.lives = 0; room.phase = 'over'; room.prepEndsAt = null;
        recordGameOver(room);
        io.to(room.code).emit('notice', { msg: `ゲームオーバー（Wave ${room.wave}）` });
      }
    } else { e.x = p.x; e.z = p.z; e.ang = p.ang; }
  }
  for (const e of room.enemies.values()) {
    const def=ENEMY_DEFS[e.kind];
    if(def&&def.heal) for(const o of room.enemies.values())
      if(o!==e&&Math.hypot(o.x-e.x,o.z-e.z)<=6&&o.hp>0)o.hp=Math.min(o.maxHp,o.hp+o.maxHp*def.heal*TICK);
  }
  for (const t of room.towers.values()) {
    t.cool = Math.max(0, t.cool - TICK);
    if (t.farm || t.atk <= 0) continue;
    let best = null, bestDist = -1;
    for (const e of room.enemies.values())
      if (Math.hypot(e.x - t.x, e.z - t.z) <= t.range && e.dist > bestDist) { best = e; bestDist = e.dist; }
    if (!best || t.cool > 0) continue;
    t.cool = t.rate;
    if (t.aoe) {
      const targets = [...room.enemies.values()].filter(e => Math.hypot(e.x - best.x, e.z - best.z) <= t.aoe);
      for (const e of targets) damageEnemy(room, t, e, t.atk, t.slow ? 'slow' : 'aoe', now);
    } else {
      damageEnemy(room, t, best, t.atk, t.slow ? 'slow' : 'single', now);
      if (t.chain) {
        const near = [...room.enemies.values()]
          .filter(e => e !== best && Math.hypot(e.x - best.x, e.z - best.z) <= 7)
          .sort((a2, b2) => Math.hypot(a2.x - best.x, a2.z - best.z) - Math.hypot(b2.x - best.x, b2.z - best.z))
          .slice(0, t.chain);
        near.forEach((e, i) => damageEnemy(room, t, e, t.atk * Math.pow(0.6, i + 1), 'chain', now));
      }
    }
  }
  if (room.phase === 'wave' && room.spawnQueue.length === 0 && room.enemies.size === 0) {
    const diffW=DIFF_MAP[room.difficulty]||DIFFICULTIES[0];
    const finalWave=room.mode==='endless'?Infinity:(room.mode==='bossrush'?10:room.mode==='raid'?5:diffW.waves||15);
    if(room.wave>=finalWave){
      room.phase='over';room.prepEndsAt=null;room.won=true;
      recordWaveCleared(room,room.wave);recordGameOver(room);
      for(const p of room.players.values())grantReward(p.sid,p.data,{coins:Math.round(200*diffW.rewardMul*((ISLAND_MAP[room.islandId]||{}).rewardMul||1)),gems:room.mode==='raid'?30:10,reason:'勝利ボーナス'});
      io.to(room.code).emit('notice',{msg:`VICTORY! Wave ${room.wave} 制圧完了`});
      return;
    }
    room.phase = 'build';
    room.prepEndsAt = Date.now() + WAVE_PREP_MS;
    recordWaveCleared(room, room.wave);
    const diff = DIFF_MAP[room.difficulty] || DIFFICULTIES[0];
    const bonus = Math.round((30 + room.wave * 5) * diff.rewardMul);
    for (const p of room.players.values()) p.money += bonus;
    io.to(room.code).emit('notice', { msg: `Wave ${room.wave} 殲滅完了 ― 全員にボーナス ${bonus}` });
  }
}
setInterval(() => {
  try {
    for (const room of rooms.values()) {
      // ウェーブ準備時間: 10秒で自動開始（サーバー権威・二重開始はstartWaveのphaseガードで防止）
      if (room.phase === 'build' && room.players.size > 0) {
        if (!room.prepEndsAt) room.prepEndsAt = Date.now() + (room.autoSkip?1000:WAVE_PREP_MS);
        else if (Date.now() >= room.prepEndsAt) startWave(room);
      } else if (room.players.size === 0) room.prepEndsAt = null;
      const steps = [1,2,3].includes(room.speed)?room.speed:1;
      for (let i = 0; i < steps; i++) tickRoom(room);
    }
  } catch (e) { console.error('battle tick error', e); }
}, 1000 * TICK);
function battleSnapshot(room, forSid) {
  const now = Date.now() / 1000;
  const bossE = [...room.enemies.values()].find(e => e.kind.includes('titan'));
  const me = room.players.get(forSid);
  return {
    roomCode: room.code, stage: room.stage, islandId: room.islandId || null, islandName: (ISLAND_MAP[room.islandId]||{}).name || null, difficulty: room.difficulty, mode: room.mode||'normal', autoSkip:!!room.autoSkip, spectatorCount:room.spectators?room.spectators.size:0,
    wave: room.wave, phase: room.phase, lives: room.lives, speed: room.speed,
    prepLeft: room.phase === 'build' && room.prepEndsAt ? Math.max(0, Math.ceil((room.prepEndsAt - Date.now()) / 1000)) : null,
    finalWave: room.mode==='endless'?null:(room.mode==='bossrush'?10:room.mode==='raid'?5:((DIFF_MAP[room.difficulty]||{}).waves||15)), won:!!room.won,
    nextWave: room.phase==='build'?waveComp(room.wave+1,room.mode,room.islandId).reduce((m,k)=>(m[k]=(m[k]||0)+1,m),{}):null,
    myMoney: me ? me.money : 0,
    enemies: [...room.enemies.values()].map(e => ({
      id: e.id, kind: e.kind, x: e.x, z: e.z, ang: e.ang,
      hp: Math.max(0, Math.round(e.hp)), maxHp: e.maxHp,
      slow: now < e.slowUntil, slowFactor: now < e.slowUntil ? e.slowFactor : 1,
    })),
    towers: [...room.towers.values()].map(t => ({
      id: t.id, unitId: t.unitId, ownerSid: t.ownerSid, ownerName: t.ownerName,
      x: t.x, z: t.z, lv: t.lv, atk: Math.round(t.atk), hp: t.hp, maxHp: t.maxHp,
      range: Math.round(t.range*10)/10, aoe: t.aoe, branch:t.branch||null, shiny:!!t.shiny, trait:t.trait||null, cool: Math.round(t.cool * 100) / 100,
      rate: t.rate, cost: t.cost, spent: t.spent, farm:t.farm||0, maxLv:t.unitId==='santa_farm'?6:5, equip:t.equip||[],
    })),
    players: [...room.players.values()].map(p => ({
      sid: p.sid, displayName: p.displayName, x: p.x, z: p.z, ry: p.ry,
      anim: p.anim, color: p.color, skin: p.skin,
    })),
    hits: room.hits,
    boss: bossE ? { hp: Math.max(0, Math.round(bossE.hp)), maxHp: bossE.maxHp, name: (ENEMY_DEFS[bossE.kind]||{}).name||'タイタン' } : null,
    path: PATH,
  };
}
setInterval(() => {
  try {
  for (const room of [...rooms.values()]) {
    if (room.players.size === 0) {
      if (room.emptySince && Date.now() - room.emptySince > 10 * 60 * 1000) rooms.delete(room.code);
      continue;
    }
    for (const p of room.players.values()) io.to(p.sid).emit('battleState', battleSnapshot(room, p.sid));
    for (const sid of room.spectators.keys()) io.to(sid).emit('battleState', battleSnapshot(room, sid));
    room.hits = [];
  }
  } catch (e) { console.error('battle broadcast error', e); }
}, 1000 / 10);

// ===== ロビー =====
const lobbyPlayers = new Map(); // sid -> player
const ANIMS = ['idle', 'walk', 'run', 'jump', 'emote1', 'emote2', 'emote3'];
function joinLobby(socket) {
  const a = socket.data.dataObj;
  if (!a) return;
  let p = lobbyPlayers.get(socket.id);
  if (!p) {
    const ang = (lobbyPlayers.size % 8) * (Math.PI / 4);
    p = {
      sid: socket.id, color: PLAYER_COLORS[lobbyPlayers.size % PLAYER_COLORS.length],
      x: Math.round(Math.cos(ang) * 6 * 10) / 10, z: Math.round(Math.sin(ang) * 6 * 10) / 10,
      ry: 0, anim: 'idle', lastMoveAt: Date.now(),
    };
    lobbyPlayers.set(socket.id, p);
  }
  p.id = a.id; p.accountKey = socket.data.accountKey || null;
  p.displayName = a.displayName; p.skin = a.skin; p.isAdmin = isAdminData(a);
  socket.join('LOBBY');
}
function leaveLobby(socket) { lobbyPlayers.delete(socket.id); socket.leave('LOBBY'); }
setInterval(() => {
  try {
  if (!lobbyPlayers.size) return;
  io.to('LOBBY').emit('lobbyState', {
    players: [...lobbyPlayers.values()].map(p => ({
      sid: p.sid, id: p.id, displayName: p.displayName, x: p.x, z: p.z, ry: p.ry,
      anim: p.anim, skin: p.skin, color: p.color, isAdmin: p.isAdmin,
    })),
  });
  } catch (e) { console.error('lobby broadcast error', e); }
}, 200);
function applyMove(p, payload, boundX, boundZ) {
  const nx = Number(payload && payload.x), nz = Number(payload && payload.z);
  if (!isFinite(nx) || !isFinite(nz)) return;
  const now = Date.now();
  const dt = Math.min(0.25, Math.max(0.01, (now - p.lastMoveAt) / 1000));
  p.lastMoveAt = now;
  const maxDist = 16 * dt + 1.5;
  const d = Math.hypot(nx - p.x, nz - p.z);
  if (d > maxDist) { const t = maxDist / d; p.x += (nx - p.x) * t; p.z += (nz - p.z) * t; }
  else { p.x = nx; p.z = nz; }
  p.x = Math.max(-boundX, Math.min(boundX, p.x));
  p.z = Math.max(-boundZ, Math.min(boundZ, p.z));
  p.ry = Number(payload.ry) || 0;
  if (ANIMS.includes(payload.anim)) p.anim = payload.anim;
}

// ===== 管理者アイテム（データ駆動）=====
function adminItems() {
  const items = [
    { id: 'coin', name: 'コイン', type: 'currency' },
    { id: 'gem', name: 'ジェム', type: 'currency' },
    { id: 'shard', name: '欠片', type: 'currency' },
    { id: 'ginger', name: 'ジンジャーブレッドToken', type: 'currency' },
    { id: 'boxTicket:lightning', name: 'Lightning Boxチケット', type: 'boxTicket' },
    { id: 'boxTicket:xmas', name: 'Xmas Boxチケット', type: 'boxTicket' },
  ];
  for (const u of Object.values(UNITS)) items.push({ id: 'unit:' + u.id, name: u.name, type: 'unit' });
  for (const d of EQUIP_DEFS) items.push({ id: 'equip:' + d.id, name: '装備: ' + d.name, type: 'equipment' });
  return items;
}
function applyAdminItem(a, itemId, qty) {
  ensureData(a, a.id);
  if (itemId === 'coin') a.coins += qty;
  else if (itemId === 'gem') a.gems += qty;
  else if (itemId === 'shard') a.shards += qty;
  else if (itemId === 'ginger') a.ginger += qty;
  else if (itemId === 'boxTicket:lightning') a.boxTickets.lightning += qty;
  else if (itemId === 'boxTicket:xmas') a.boxTickets.xmas += qty;
  else if (itemId.startsWith('unit:') && UNITS[itemId.slice(5)]) grantUnit(a, itemId.slice(5), qty);
  else if (itemId.startsWith('equip:') && EQUIP_MAP[itemId.slice(6)]) { for (let i = 0; i < qty; i++) grantEquip(a, itemId.slice(6)); }
  else return false;
  persist(a);
  return true;
}
function itemName(itemId) {
  const it = adminItems().find(i => i.id === itemId);
  return it ? it.name : itemId;
}
function notifyGrant(socket, itemId, qty) {
  const r = { coins: 0, gems: 0, ginger: 0, xp: 0, reason: `管理者から ${itemName(itemId)} ×${qty}` };
  if (itemId === 'coin') r.coins = qty;
  if (itemId === 'gem') r.gems = qty;
  if (itemId === 'ginger') r.ginger = qty;
  socket.emit('reward', r);
  emitProfile(socket);
  socket.emit('notice', { msg: `🎁 ${itemName(itemId)} ×${qty} を受け取った` });
}
function recordAdminHistory(adminData, entry) {
  audit('admin', { admin: adminData && adminData.id, ...entry });
  ensureData(adminData, adminData.id);
  adminData.adminHistory.unshift({ at: Date.now(), ...entry });
  adminData.adminHistory = adminData.adminHistory.slice(0, 50);
  persist(adminData);
}

// ===== トレード =====
const tradePending = new Map(); // targetSid -> fromSid
const trades = new Map(); // sid -> trade {sids:[a,b], offers:{sid:[]}, confirms:{sid:0}}
function tradeStateFor(trade, sid) {
  const other = trade.sids.find(s => s !== sid);
  const otherSock = io.sockets.sockets.get(other);
  return {
    partnerSid: other,
    partnerName: otherSock && otherSock.data.dataObj ? otherSock.data.dataObj.displayName : '',
    myOffer: [...(trade.offers[sid] || [])],
    theirOffer: [...(trade.offers[other] || [])],
    myConfirm: trade.confirms[sid] || 0,
    theirConfirm: trade.confirms[other] || 0,
  };
}
function emitTradeState(trade) {
  for (const sid of trade.sids) io.to(sid).emit('tradeState', tradeStateFor(trade, sid));
}
function clearTrade(trade) { for (const sid of trade.sids) trades.delete(sid); }
function cancelTradeFor(sid, notifyPartner) {
  const trade = trades.get(sid);
  if (trade) {
    clearTrade(trade);
    if (notifyPartner) for (const s of trade.sids) if (s !== sid) io.to(s).emit('tradeCancelled', {});
  }
  for (const [target, from] of [...tradePending.entries()])
    if (target === sid || from === sid) {
      tradePending.delete(target);
      if (notifyPartner) io.to(target === sid ? from : target).emit('tradeCancelled', {});
    }
}
function validOffer(a, offer) {
  if (!Array.isArray(offer) || offer.length > 4) return false;
  const counts = {};
  for (const id of offer) {
    if (!UNITS[id] || !a.units[id]) return false;
    counts[id] = (counts[id] || 0) + 1;
    if (counts[id] > a.units[id].count) return false;
  }
  return true;
}
function executeTrade(trade) {
  ledgerCtx = { reason: 'trade', opId: null };
  const [sidA, sidB] = trade.sids;
  const sockA = io.sockets.sockets.get(sidA), sockB = io.sockets.sockets.get(sidB);
  if (!sockA || !sockB || !sockA.data.dataObj || !sockB.data.dataObj) { clearTrade(trade); return; }
  const a = sockA.data.dataObj, b = sockB.data.dataObj;
  const offerA = trade.offers[sidA] || [], offerB = trade.offers[sidB] || [];
  if (!validOffer(a, offerA) || !validOffer(b, offerB)) {
    clearTrade(trade);
    for (const s of trade.sids) { io.to(s).emit('notice', { msg: 'トレード成立条件を満たさないため中止した' }); io.to(s).emit('tradeCancelled', {}); }
    return;
  }
  const remove = (data, offer) => {
    const counts = {};
    for (const id of offer) counts[id] = (counts[id] || 0) + 1;
    for (const [id, n] of Object.entries(counts)) {
      data.units[id].count -= n;
      if (data.units[id].count <= 0) { delete data.units[id]; data.loadout = data.loadout.filter(x => x !== id); }
    }
  };
  const add = (data, offer) => {
    for (const id of offer) {
      if (data.units[id]) data.units[id].count++;
      else data.units[id] = { lv: 1, count: 1, evo: 0 };
    }
  };
  remove(a, offerA); remove(b, offerB);
  add(a, offerB); add(b, offerA);
  for (const data of [a, b]) {
    if (!Object.keys(data.units).length) data.units.vector = { lv: 1, count: 1, evo: 0 };
    data.loadout = data.loadout.filter(id => data.units[id]);
    if (!data.loadout.length) data.loadout = STARTERS.filter(id => data.units[id]).concat(Object.keys(data.units)).slice(0, 4);
    persist(data);
  }
  a.tradeHistory.unshift({ partnerName: b.displayName, gave: [...offerA], received: [...offerB], at: Date.now() });
  b.tradeHistory.unshift({ partnerName: a.displayName, gave: [...offerB], received: [...offerA], at: Date.now() });
  a.tradeHistory = a.tradeHistory.slice(0, 20); b.tradeHistory = b.tradeHistory.slice(0, 20);
  global.__tradeFeed=global.__tradeFeed||[];
  global.__tradeFeed.unshift({at:Date.now(),from:a.displayName,to:b.displayName,gave:[...offerA],received:[...offerB],type:'trade'});
  global.__tradeFeed=global.__tradeFeed.slice(0,50);
  clearTrade(trade);
  audit('trade', { a: a.id, b: b.id, gave: [...offerA], received: [...offerB] });
  captureLedger({ reason: 'trade', opId: null }); ledgerCtx = null;
  sockA.emit('tradeDone', { received: [...offerB] }); emitProfile(sockA);
  sockB.emit('tradeDone', { received: [...offerA] }); emitProfile(sockB);
}

// ===== 同一アカウントの重複セッション掃除 =====
// 新しいログイン/再接続を正とし、古い接続・アバター・バトル所属を即座に消す。
// バトル中だった場合は既存の復帰仕様どおり stash し、新セッションが同じルームへ
// 入り直したときに所持金・キル数・所有タワーを引き継げるようにする。
function detachSocketFromGame(oldSocket) {
  cancelTradeFor(oldSocket.id, true);
  lobbyPlayers.delete(oldSocket.id);
  oldSocket.leave('LOBBY');
  const roomCode = oldSocket.data.roomCode;
  if (roomCode) {
    const room = rooms.get(roomCode);
    if (room) {
      const p = room.players.get(oldSocket.id);
      if (p) { stashPlayer(room, p); room.players.delete(oldSocket.id); }
      if (room.players.size === 0) room.emptySince = Date.now();
    }
    oldSocket.leave(roomCode);
  }
  oldSocket.data.roomCode = null;
  oldSocket.data.dataObj = null;
  oldSocket.data.accountKey = null;
}
function kickDuplicateAccountSessions(accountKey, keepSocket, force, tabId) {
  if (!accountKey) return true;
  const oldSockets = [...io.sockets.sockets.values()]
    .filter(s => s.id !== keepSocket.id && s.data.accountKey === accountKey);
  // トークン自動再接続（forceでない場合）は、今まさに操作中の画面を蹴り返さない。
  // 古いタブが裏で再接続して現在の画面を切断し合うループ防止。
  // 止まっているアバター（数秒操作なし）は従来どおり即座に消す。
  // パスワードでの手動ログイン（force）は常に新しい画面を正とする。
  if (!force && oldSockets.some(s => s.connected && Date.now() - (s.data.lastActiveAt || 0) < 4000
      && !(tabId && s.data.tabId === tabId)))
    return false;
  for (const oldSocket of oldSockets) {
    oldSocket.emit('sessionReplaced', { msg: '別の画面でログインしたため、この画面は切断しました' });
    detachSocketFromGame(oldSocket);
    oldSocket.disconnect(true);
  }
  // ソケット自体は消えていてもアバターだけ残っているケースも掃除する
  for (const [sid, p] of [...lobbyPlayers.entries()]) {
    if (sid === keepSocket.id) continue;
    if (p.accountKey === accountKey) {
      lobbyPlayers.delete(sid);
      const ghost = io.sockets.sockets.get(sid);
      if (ghost) { detachSocketFromGame(ghost); ghost.disconnect(true); }
    }
  }
  for (const room of rooms.values()) {
    for (const p of [...room.players.values()]) {
      if (p.sid === keepSocket.id || p.accountKey !== accountKey) continue;
      stashPlayer(room, p);
      room.players.delete(p.sid);
      if (room.players.size === 0) room.emptySince = Date.now();
      const ghost = io.sockets.sockets.get(p.sid);
      if (ghost) {
        ghost.emit('sessionReplaced', { msg: '別の画面でログインしたため、この画面は切断しました' });
        detachSocketFromGame(ghost);
        ghost.disconnect(true);
      }
    }
  }
  return true;
}

// ===== 接続 =====
io.on('connection', (socket) => {
  socket.on('error', (e) => console.error('socket error', e && e.message));
  socket.on('clientPing', (ack) => { if (typeof ack === 'function') ack({ ok: true, t: Date.now() }); });
  socket.data.lastActiveAt = Date.now();
  socket.use((packet, next) => { socket.data.lastActiveAt = Date.now(); next(); });
  /* Phase 1: opId冪等ミドルウェア。通貨が動く操作は二重送信・再送で再実行しない。
   * 同じopId+同じ対象 → 前回結果を返す。同じopId+別操作/別対象 → 拒否。 */
  const CURRENCY_EVENTS = new Set(['upgradeUnit','evolveUnit','pullGacha','openBox','exchangeGinger',
    'exchangeSantaFarm','claimQuest','claimBattlePass','buySkin','redeemCode','claimMail','sendGift',
    'claimAfk','claimCollection','claimBeginner','rollTrait','exchangeDupes','clanCreate','clanDonate',
    'marketBuy','claimRankingReward','redeemInvite','pullEquipGacha','enhanceEquip','dismantleEquip',
    'adminGrant','adminGrantChance','adminGrantRandom','adminMail','claimStoryReward']);
  socket.use((packet, next) => {
    const event = packet[0];
    if (!flagOn('opIdempotency') || !CURRENCY_EVENTS.has(event)) return next();
    const payload = (packet[1] && typeof packet[1] === 'object') ? packet[1] : {};
    const ack = packet[2];
    const a = socket.data.dataObj;
    if (!a || typeof ack !== 'function') return next();
    ensureData(a, a.id);
    let opId = payload.opId;
    if (!ledger.validOpId(opId)) opId = 'srv_' + ledger.newTxId(); // 旧クライアント互換: サーバー採番
    const fp = ledger.fingerprint(event, payload);
    const prev = a.processedOps[opId];
    if (prev) {
      if (prev.event !== event || prev.fp !== fp) {
        audit('opid-mismatch', { account: a.id, event, opId });
        ack({ ok: false, error: '操作IDが競合している。画面を開き直してほしい', profile: publicProfile(a) });
        return; // ハンドラへ進めない
      }
      audit('opid-replay', { account: a.id, event, opId });
      ack({ ...prev.result, profile: publicProfile(a), duplicate: true });
      return;
    }
    let inflight = inflightOps.get(a);
    if (!inflight) { inflight = new Map(); inflightOps.set(a, inflight); }
    if (inflight.has(opId)) { inflight.get(opId).push(ack); return; } // 実行中: 完了後に同じ結果を返す
    inflight.set(opId, []);
    a.pendingTx = { opId, event, fp, state: 'started', at: Date.now() };
    ledgerCtx = { reason: event, opId };
    packet[2] = (result) => {
      try {
        const r = (result && typeof result === 'object') ? result : { ok: true };
        if (r.ok) {
          const stored = { ...r }; delete stored.profile; delete stored.catalog;
          a.processedOps[opId] = { event, fp, at: Date.now(), result: stored };
          ledger.pruneProcessedOps(a, 300);
        }
        a.pendingTx = null;
        captureLedger({ reason: event, opId });
        if (!a.isGuest) saveAccounts(); // ack前に残高+台帳+processedOpsを確定させる
        audit('op', { account: a.id, event, opId, ok: !!r.ok });
      } catch (e) { console.error('op commit failed', e); }
      ledgerCtx = null;
      const waiters = inflight.get(opId) || [];
      inflight.delete(opId);
      ack(result);
      for (const w of waiters) w({ ...(result || {}), profile: publicProfile(a), duplicate: true });
    };
    next();
  });
  socket.emit('serverInfo', serverInfo());
  socket.emit('catalog', catalogPayload());
  if (socket.recovered && socket.data.dataObj) {
    /* セッション復元時はロビー/バトルの所属を戻す */
    if (socket.data.roomCode && rooms.has(socket.data.roomCode)) {
      const room = rooms.get(socket.data.roomCode);
      socket.join(room.code);
      socket.emit('battleState', battleSnapshot(room, socket.id));
    } else {
      joinLobby(socket);
    }
  }
  const cb = (ack, payload) => { if (typeof ack === 'function') ack(payload); };
  const myData = () => socket.data.dataObj || null;
  const requireAuth = (ack) => {
    const a = myData();
    if (!a) { cb(ack, { ok: false, error: 'ログインが必要だ' }); return null; }
    ensureData(a, a.id);
    return a;
  };
  function afterAuth(a, accountKey, force, tabId) {
    // 別アカウントで入り直したら旧セッションの状態を掃除
    if (socket.data.dataObj && socket.data.dataObj !== a) {
      cancelTradeFor(socket.id, true);
      leaveBattleInternal();
    }
    socket.data.dataObj = a;
    socket.data.accountKey = accountKey || null;
    if (tabId) socket.data.tabId = String(tabId).slice(0, 64);
    // 同じアカウントの古いセッション（止まったアバター含む）を即座に消す。
    // ただしトークン自動再接続で操作中の画面を蹴り返す場合はこちらを弾く。
    if (!kickDuplicateAccountSessions(socket.data.accountKey, socket, force !== false, socket.data.tabId)) {
      socket.data.dataObj = null;
      socket.data.accountKey = null;
      return false;
    }
    socket.data.lastActiveAt = Date.now();
    ensureData(a, a.id);
    seedQuestNotice(a);
    joinLobby(socket);
    return true;
  }
  function authReply(ack, a, token, loginBonus) {
    cb(ack, { ok: true, profile: publicProfile(a), token: token || undefined, loginBonus: loginBonus || null, catalog: catalogPayload() });
  }

  socket.on('register', (payload, ack) => {
    const { id, password, displayName } = payload || {};
    const uid = String(id || '').trim();
    if (!validId(uid)) return cb(ack, { ok: false, error: 'IDは英数字と_で3〜16文字だ' });
    if (String(password || '').length < 4) return cb(ack, { ok: false, error: 'パスワードは4文字以上だ' });
    const key = uid.toLowerCase();
    if (accounts[key]) return cb(ack, { ok: false, error: 'そのIDはもう使われてる' });
    const dn = String(displayName || uid).trim().slice(0, 16) || uid;
    const salt = crypto.randomBytes(16).toString('hex');
    const a = freshData(key, dn, false);
    a.name = uid; a.salt = salt; a.hash = hashPw(password, salt); a.tokenHash = null;
    accounts[key] = a;
    const token = issueToken(a);
    afterAuth(a, key, true, payload && payload.tabId);
    const loginBonus = applyLoginBonus(a); saveAccounts();
    authReply(ack, a, token, loginBonus);
  });
  socket.on('login', (payload, ack) => {
    const { id, password } = payload || {};
    const key = String(id || '').trim().toLowerCase();
    const acc = accounts[key];
    if (!acc) return cb(ack, { ok: false, error: 'アカウントが見つからない' });
    ensureData(acc, key);
    const h = hashPw(password || '', acc.salt || '');
    let match = false;
    try { match = crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(acc.hash || '', 'hex')); } catch (e) { match = false; }
    if (!match) return cb(ack, { ok: false, error: 'パスワードが違う' });
    const token = issueToken(acc);
    afterAuth(acc, key, true, payload && payload.tabId);
    const loginBonus = applyLoginBonus(acc); saveAccounts();
    authReply(ack, acc, token, loginBonus);
  });
  socket.on('tokenLogin', (payload, ack) => {
    const found = findByToken(payload && payload.token);
    if (!found) return cb(ack, { ok: false, error: '再ログインが必要だ' });
    ensureData(found.acc, found.key);
    if (!afterAuth(found.acc, found.key, false, payload && payload.tabId))
      return cb(ack, { ok: false, code: 'SESSION_ACTIVE', error: '別の画面でログイン中だ' });
    const loginBonus = applyLoginBonus(found.acc); saveAccounts();
    authReply(ack, found.acc, null, loginBonus);
  });
  socket.on('guest', (payload, ack) => {
    const dn = String((payload && payload.displayName) || 'ゲスト').trim().slice(0, 16) || 'ゲスト';
    const a = (socket.data.dataObj && socket.data.dataObj.isGuest) ? socket.data.dataObj : freshData('guest', dn, true);
    a.displayName = dn; a.name = dn;
    afterAuth(a, null, true, payload && payload.tabId);
    authReply(ack, a, null, null);
  });
  socket.on('setDisplayName', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const name = String((payload && payload.name) || '').trim();
    if (!name || name.length > 16) return cb(ack, { ok: false, error: '表示名は1〜16文字だ' });
    a.displayName = name; persist(a);
    const lp = lobbyPlayers.get(socket.id); if (lp) lp.displayName = name;
    const room = rooms.get(socket.data.roomCode);
    const rp = room && room.players.get(socket.id); if (rp) rp.displayName = name;
    emitProfile(socket);
    cb(ack, { ok: true, profile: publicProfile(a) });
  });
  socket.on('setLoadout', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const ids = (payload && (payload.ids || payload.loadout)) || [];
    if (!Array.isArray(ids)) return cb(ack, { ok: false, error: '編成がおかしい' });
    const clean = [...new Set(ids)].filter(id => UNITS[id] && a.units[id]).slice(0, 4);
    if (!clean.length) return cb(ack, { ok: false, error: '最低1体の編成が必要だ' });
    a.loadout = clean; persist(a);
    cb(ack, { ok: true, profile: publicProfile(a) });
  });
  socket.on('upgradeUnit', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const unitId = payload && payload.unitId;
    const u = a.units[unitId];
    if (!u || !UNITS[unitId]) return cb(ack, { ok: false, error: 'そのユニットは未所持だ', profile: publicProfile(a) });
    if (u.lv >= 10) return cb(ack, { ok: false, error: '最大レベルに到達している', profile: publicProfile(a) });
    const cost = 50 * u.lv;
    if (a.coins < cost) return cb(ack, { ok: false, error: `コインが足りない（必要 ${cost}）`, profile: publicProfile(a) });
    a.coins -= cost; u.lv++; persist(a);
    cb(ack, { ok: true, profile: publicProfile(a) });
  });
  socket.on('evolveUnit', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const unitId = payload && payload.unitId;
    const u = a.units[unitId];
    if (!u || !UNITS[unitId]) return cb(ack, { ok: false, error: 'そのユニットは未所持だ', profile: publicProfile(a) });
    if (u.evo >= 2) return cb(ack, { ok: false, error: '最大進化に到達している', profile: publicProfile(a) });
    if (u.lv < 10) return cb(ack, { ok: false, error: `進化にはLv10が必要だ（現在Lv${u.lv}）`, profile: publicProfile(a) });
    const cost = [50, 120][u.evo];
    if (a.shards < cost) return cb(ack, { ok: false, error: `欠片が足りない（必要 ${cost}）`, profile: publicProfile(a) });
    a.shards -= cost; u.evo++; persist(a);
    cb(ack, { ok: true, unitId, evo: u.evo, profile: publicProfile(a) });
  });
  function rollResults(a, unitIds, featuredId) {
    return unitIds.map(unitId => {
      const def = UNITS[unitId];
      const { isNew, shards, shiny } = grantUnit(a, unitId, 1);
      const featured = unitId === featuredId || unitId === 'frostqueen';
      if (unitId === 'frostqueen') {
        io.emit('announce', { text: `❄️${a.displayName} がフロストクイーンを排出した！`, from: 'system' });
      }
      return { unitId, rarity: def.rarity, isNew, shards, featured, shiny:!!shiny };
    });
  }
  socket.on('pullGacha', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const n = (payload && payload.count) === 10 ? 10 : 1;
    const cost = n === 10 ? GACHA.tenCost : GACHA.cost;
    if (a.coins < cost) return cb(ack, { ok: false, error: 'コイン不足だ', profile: publicProfile(a) });
    a.coins -= cost;
    const pickup = pickupNow();
    const ids = [];
    for (let i = 0; i < n; i++) {
      a.totalGacha++; a.questStats.gacha++; a.daily.gacha++; a.weekly.gacha++;
      let rarity;
      if (a.pity >= GACHA.pityAt - 1) {
        // 50連目でLegend以上確定（Legend:Mythic:Godly = 10:1:0.1 の比率）
        const r = Math.random() * 11.1;
        rarity = r < 0.1 ? 'godly' : r < 1.1 ? 'mythic' : 'legend';
      } else {
        let r = Math.random() * 100; rarity = 'common';
        for (const [rar, rate] of Object.entries(GACHA_RATES)) { if (r < rate) { rarity = rar; break; } r -= rate; }
      }
      if (['legend', 'mythic', 'godly'].includes(rarity)) a.pity = 0; else a.pity++;
      const cands = Object.values(UNITS).filter(u => u.rarity === rarity);
      const weights = cands.map(u => u.id === pickup.unitId ? 3 : 1);
      let r = Math.random() * weights.reduce((s, w) => s + w, 0), chosen = cands[0];
      for (let j = 0; j < cands.length; j++) { if (r < weights[j]) { chosen = cands[j]; break; } r -= weights[j]; }
      ids.push(chosen.id);
    }
    const results = rollResults(a, ids, pickup.unitId);
    a.xp += 5 * n; persist(a); checkQuestNotice(socket.id, a);
    cb(ack, { ok: true, results, profile: publicProfile(a) });
  });
  socket.on('openBox', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const boxId = payload && payload.boxId;
    const box = BOXES[boxId];
    if (!box) return cb(ack, { ok: false, error: 'そのボックスは存在しない', profile: publicProfile(a) });
    const n = (payload && payload.count) === 10 ? 10 : 1;
    const tickets = Math.min(a.boxTickets[boxId] || 0, n);
    const rest = n - tickets;
    if (boxId === 'lightning' && a.gems < box.priceGems * rest)
      return cb(ack, { ok: false, error: `ジェムが足りない（必要 ${box.priceGems * rest}）`, profile: publicProfile(a) });
    if (boxId === 'xmas' && a.ginger < box.priceGinger * rest)
      return cb(ack, { ok: false, error: `ジンジャーブレッドTokenが足りない（必要 ${box.priceGinger * rest}）`, profile: publicProfile(a) });
    a.boxTickets[boxId] -= tickets;
    if (boxId === 'lightning') a.gems -= box.priceGems * rest;
    else a.ginger -= box.priceGinger * rest;
    const ids = [];
    for (let i = 0; i < n; i++) {
      let r = Math.random() * 100, chosen = box.contents[0].unitId;
      for (const c of box.contents) { if (r < c.rate) { chosen = c.unitId; break; } r -= c.rate; }
      ids.push(chosen);
    }
    const results = rollResults(a, ids, null);
    persist(a); checkQuestNotice(socket.id, a);
    cb(ack, { ok: true, results, profile: publicProfile(a) });
  });
  socket.on('exchangeGinger', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const count = Math.max(0, Math.floor(Number(payload && payload.count) || 0));
    if (!count) return cb(ack, { ok: false, error: '個数がおかしい', profile: publicProfile(a) });
    if (a.gems < count * 5) return cb(ack, { ok: false, error: `ジェムが足りない（必要 ${count * 5}）`, profile: publicProfile(a) });
    a.gems -= count * 5; a.ginger += count; persist(a);
    cb(ack, { ok: true, profile: publicProfile(a) });
  });
  socket.on('exchangeSantaFarm',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    if(a.units.santa_farm)return cb(ack,{ok:false,error:'すでに所持している',profile:publicProfile(a)});
    if(a.ginger<15000)return cb(ack,{ok:false,error:'ジンジャーブレッドTokenが足りない（必要15000）',profile:publicProfile(a)});
    a.ginger-=15000;grantUnit(a,'santa_farm',1);persist(a);
    io.emit('announce',{text:`🎅 ${a.displayName} が限定 Santa Farm を交換した！`,from:'system'});
    cb(ack,{ok:true,profile:publicProfile(a)});});
  socket.on('claimQuest', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const id = payload && payload.id;
    const q = QUESTS.find(x => x.id === id);
    const ach = ACHS.find(x => x.id === id);
    if (q) {
      if (questClaimed(a, q)) return cb(ack, { ok: false, error: '受取済みだ', profile: publicProfile(a) });
      if (statValue(a, q.stat) < q.target) return cb(ack, { ok: false, error: '未達成だ', profile: publicProfile(a) });
      a.claimedQuests[id] = q.kind === 'daily' ? todayJST() : q.kind === 'weekly' ? weekKeyJST() : true;
      a.coins += q.coins; a.gems += q.gems; a.xp += q.xp; addBpXp(a, q.xp); persist(a);
      socket.emit('reward', { coins: q.coins, gems: q.gems, ginger: 0, xp: q.xp, reason: `クエスト「${q.name}」` });
      return cb(ack, { ok: true, coins: q.coins, gems: q.gems, xp: q.xp, profile: publicProfile(a) });
    }
    if (ach) {
      if (a.claimedAch[id]) return cb(ack, { ok: false, error: '受取済みだ', profile: publicProfile(a) });
      if (statValue(a, ach.stat) < ach.target) return cb(ack, { ok: false, error: '未達成だ', profile: publicProfile(a) });
      a.claimedAch[id] = true; a.coins += ach.coins; a.gems += ach.gems; persist(a);
      socket.emit('reward', { coins: ach.coins, gems: ach.gems, ginger: 0, xp: 0, reason: `実績「${ach.name}」` });
      return cb(ack, { ok: true, coins: ach.coins, gems: ach.gems, xp: 0, profile: publicProfile(a) });
    }
    cb(ack, { ok: false, error: 'クエストが見つからない', profile: publicProfile(a) });
  });
  socket.on('claimBattlePass', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const tier = Math.floor(Number(payload && payload.tier) || 0);
    const t = BP_TIERS.find(x => x.tier === tier);
    if (!t) return cb(ack, { ok: false, error: 'そのティアは存在しない', profile: publicProfile(a) });
    if (a.battlePass.claimed.includes(tier)) return cb(ack, { ok: false, error: '受取済みだ', profile: publicProfile(a) });
    if (a.battlePass.xp < t.needXp) return cb(ack, { ok: false, error: `バトルパスXPが足りない（必要 ${t.needXp}）`, profile: publicProfile(a) });
    a.battlePass.claimed.push(tier); a.coins += t.coins; a.gems += t.gems; persist(a);
    socket.emit('reward', { coins: t.coins, gems: t.gems, ginger: 0, xp: 0, reason: `バトルパス Tier ${tier}` });
    cb(ack, { ok: true, coins: t.coins, gems: t.gems, profile: publicProfile(a) });
  });
  socket.on('buySkin', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const skinId = payload && (payload.skinId || payload.id);
    const def = SKINS.find(s => s.id === skinId);
    if (!def) return cb(ack, { ok: false, error: 'そのスキンは存在しない', profile: publicProfile(a) });
    if (a.skinsOwned.includes(skinId)) return cb(ack, { ok: false, error: 'すでに所持している', profile: publicProfile(a) });
    if (a.coins < def.price) return cb(ack, { ok: false, error: `コインが足りない（必要 ${def.price}）`, profile: publicProfile(a) });
    a.coins -= def.price; a.skinsOwned.push(skinId); a.skin = skinId; persist(a);
    const lp = lobbyPlayers.get(socket.id); if (lp) lp.skin = skinId;
    cb(ack, { ok: true, skin: skinId, profile: publicProfile(a) });
  });
  socket.on('equipSkin', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const skinId = payload && (payload.skinId || payload.id);
    if (!SKINS.some(s => s.id === skinId)) return cb(ack, { ok: false, error: 'そのスキンは存在しない', profile: publicProfile(a) });
    if (!a.skinsOwned.includes(skinId)) return cb(ack, { ok: false, error: '未所持のスキンだ', profile: publicProfile(a) });
    a.skin = skinId; persist(a);
    const lp = lobbyPlayers.get(socket.id); if (lp) lp.skin = skinId;
    const room = rooms.get(socket.data.roomCode);
    const rp = room && room.players.get(socket.id); if (rp) rp.skin = skinId;
    cb(ack, { ok: true, skin: skinId, profile: publicProfile(a) });
  });


  // ===== TTD系追加システム =====
  const fail=(ack,msg,a)=>cb(ack,{ok:false,error:msg,profile:a?publicProfile(a):undefined});
  const done=(ack,a,extra)=>cb(ack,Object.assign({ok:true,profile:publicProfile(a)},extra||{}));
  socket.on('claimStoryReward', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    if (!flagOn('story')) return cb(ack, { ok: false, error: 'ストーリーは停止中だ', profile: publicProfile(a) });
    const ch = STORY_MAP[payload && payload.chapterId];
    if (!ch) return cb(ack, { ok: false, error: 'その章は存在しない', profile: publicProfile(a) });
    if (!a.storyProgress.cleared.includes(ch.id)) return cb(ack, { ok: false, error: '未クリアだ（Wave10クリアで達成）', profile: publicProfile(a) });
    if (a.storyProgress.claimed.includes(ch.id)) return cb(ack, { ok: false, error: '受取済みだ', profile: publicProfile(a) });
    a.storyProgress.claimed.push(ch.id);
    a.coins += ch.reward.coins; a.gems += ch.reward.gems; a.xp += ch.reward.xp; addBpXp(a, ch.reward.xp); persist(a);
    socket.emit('reward', { coins: ch.reward.coins, gems: ch.reward.gems, ginger: 0, xp: ch.reward.xp, reason: ch.title });
    cb(ack, { ok: true, profile: publicProfile(a) });
  });
  socket.on('redeemCode',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const code=String((payload&&payload.code)||'').trim().toUpperCase();const r=CODES[code];
    if(!r)return fail(ack,'コードが見つからない',a);
    if(a.codesUsed[code])return fail(ack,'使用済みコードだ',a);
    a.codesUsed[code]=Date.now();a.coins+=r.coins||0;a.gems+=r.gems||0;a.shards+=r.shards||0;a.ginger+=r.ginger||0;persist(a);
    socket.emit('reward',{coins:r.coins||0,gems:r.gems||0,ginger:r.ginger||0,xp:0,reason:'コード: '+r.msg});
    done(ack,a,{msg:r.msg});});
  socket.on('claimMail',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const id=payload&&payload.id;let got={coins:0,gems:0,shards:0,ginger:0};
    for(const m of a.mailbox){if(m.claimed)continue;if(id&&m.id!==id)continue;m.claimed=true;
      got.coins+=m.coins||0;got.gems+=m.gems||0;got.shards+=m.shards||0;got.ginger+=m.ginger||0;
      if(m.unitId&&UNITS[m.unitId])grantUnit(a,m.unitId,1);}
    a.coins+=got.coins;a.gems+=got.gems;a.shards+=got.shards;a.ginger+=got.ginger;persist(a);
    done(ack,a,{got});});
  socket.on('sendGift',(payload,ack)=>{const a=requireAuth(ack);if(!a||a.isGuest)return fail(ack,'ゲストは送れない',a);
    const key=String((payload&&payload.targetId)||'').trim().toLowerCase();const t=accounts[key];
    if(!t)return fail(ack,'相手が見つからない',a);ensureData(t,key);
    const coins=Math.max(0,Math.min(100000,Math.floor(Number(payload.coins)||0)));
    const gems=Math.max(0,Math.min(10000,Math.floor(Number(payload.gems)||0)));
    if(!coins&&!gems)return fail(ack,'金額がおかしい',a);
    if(a.coins<coins||a.gems<gems)return fail(ack,'残高不足だ',a);
    a.coins-=coins;a.gems-=gems;
    t.mailbox.unshift({id:'m'+Date.now()+Math.random().toString(36).slice(2,6),from:a.displayName,title:'ギフト',coins,gems,at:Date.now(),claimed:false});
    persist(a);persist(t);emitProfileToAccount(key);done(ack,a,{});});
  socket.on('claimAfk',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const mins=Math.floor((Date.now()-(a.afkLast||Date.now()))/60000);
    if(mins<10)return fail(ack,'AFK報酬は10分ごとに貯まる（あと'+(10-mins)+'分）',a);
    const capped=Math.min(mins,720);const coins=capped*2;const gems=Math.floor(capped/120);
    a.afkLast=Date.now();a.coins+=coins;a.gems+=gems;persist(a);done(ack,a,{coins,gems,mins:capped});});
  socket.on('claimCollection',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const count=Object.keys(a.units).length;let got={coins:0,gems:0};
    for(const r of COLLECTION_REWARDS)if(count>=r.count&&!a.collectionClaimed.includes(r.count)){
      a.collectionClaimed.push(r.count);got.coins+=r.coins;got.gems+=r.gems;}
    if(!got.coins)return fail(ack,'受け取れるコレクション報酬がない',a);
    a.coins+=got.coins;a.gems+=got.gems;persist(a);done(ack,a,{got});});
  socket.on('claimBeginner',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    let got={coins:0,gems:0};
    for(const b of BEGINNER)if(statValue(a,b.stat)>=b.target&&!a.beginnerClaimed.includes(b.id)){
      a.beginnerClaimed.push(b.id);got.coins+=b.coins;got.gems+=b.gems;}
    if(!got.coins)return fail(ack,'受け取れる初心者ミッションがない',a);
    a.coins+=got.coins;a.gems+=got.gems;persist(a);done(ack,a,{got});});
  socket.on('rollTrait',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const u=a.units[payload&&payload.unitId];if(!u)return fail(ack,'未所持だ',a);
    if(a.shards<10)return fail(ack,'シャードが足りない（必要10）',a);
    a.shards-=10;let r=Math.random()*TRAITS.reduce((x,t)=>x+t.weight,0),chosen=TRAITS[0];
    for(const t of TRAITS){if(r<t.weight){chosen=t;break;}r-=t.weight;}
    u.trait=chosen.id==='none'?null:chosen.id;persist(a);done(ack,a,{trait:chosen});});
  socket.on('toggleFavorite',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const id=payload&&payload.unitId;if(!UNITS[id])return fail(ack,'存在しない',a);
    a.favorites=a.favorites.includes(id)?a.favorites.filter(x=>x!==id):a.favorites.concat([id]);
    persist(a);done(ack,a,{});});
  socket.on('savePreset',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const i=Math.max(0,Math.min(2,Math.floor(Number(payload&&payload.index)||0)));
    a.presets[i]=[...a.loadout];persist(a);done(ack,a,{});});
  socket.on('loadPreset',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const i=Math.max(0,Math.min(2,Math.floor(Number(payload&&payload.index)||0)));
    const ids=(a.presets[i]||[]).filter(id=>a.units[id]);
    if(!ids.length)return fail(ack,'プリセットが空だ',a);
    a.loadout=ids.slice(0,4);persist(a);done(ack,a,{});});
  socket.on('exchangeDupes',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    let shards=0;
    for(const [id,u] of Object.entries(a.units))if(u.count>1&&!a.favorites.includes(id)){
      shards+=DUP_SHARDS[UNITS[id].rarity]*(u.count-1);u.count=1;}
    if(!shards)return fail(ack,'交換できる被りがない（お気に入りは除外）',a);
    a.shards+=shards;persist(a);done(ack,a,{shards});});
  socket.on('clanInfo',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const members=a.clanName?Object.values(accounts).filter(x=>x.clanName===a.clanName)
      .map(x=>({displayName:x.displayName,level:levelFromXp(x.xp||0),contrib:x.clanContrib||0}))
      .sort((x,y)=>y.contrib-x.contrib):[];
    const clans={};for(const x of Object.values(accounts))if(x.clanName)clans[x.clanName]=(clans[x.clanName]||0)+1;
    cb(ack,{ok:true,clanName:a.clanName,members,clans:Object.entries(clans).map(([name,count])=>({name,count})),profile:publicProfile(a)});});
  socket.on('clanCreate',(payload,ack)=>{const a=requireAuth(ack);if(!a||a.isGuest)return fail(ack,'ゲストは作れない',a);
    const name=String((payload&&payload.name)||'').trim().slice(0,16);
    if(name.length<2)return fail(ack,'クラン名は2文字以上',a);
    if(Object.values(accounts).some(x=>x.clanName===name))return fail(ack,'そのクラン名は使用中',a);
    if(a.coins<500)return fail(ack,'作成に500コイン必要',a);
    a.coins-=500;a.clanName=name;a.clanContrib=0;persist(a);done(ack,a,{});});
  socket.on('clanJoin',(payload,ack)=>{const a=requireAuth(ack);if(!a||a.isGuest)return fail(ack,'ゲストは入れない',a);
    const name=String((payload&&payload.name)||'').trim();
    if(!Object.values(accounts).some(x=>x.clanName===name))return fail(ack,'クランが見つからない',a);
    a.clanName=name;persist(a);done(ack,a,{});});
  socket.on('clanLeave',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;a.clanName='';persist(a);done(ack,a,{});});
  socket.on('clanDonate',(payload,ack)=>{const a=requireAuth(ack);if(!a||!a.clanName)return fail(ack,'クラン未加入',a);
    if(a.coins<100)return fail(ack,'100コイン必要',a);
    a.coins-=100;a.clanContrib+=10;persist(a);done(ack,a,{});});
  socket.on('marketListings',(payload,ack)=>{
    const list=Object.entries(accounts).filter(([,x])=>x.marketListing).map(([key,x])=>({
      sellerId:key,sellerName:x.displayName,unitId:x.marketListing.unitId,price:x.marketListing.price,at:x.marketListing.at}));
    cb(ack,{ok:true,listings:list,feed:(global.__tradeFeed||[]).slice(0,20)});});
  socket.on('marketList',(payload,ack)=>{const a=requireAuth(ack);if(!a||a.isGuest)return fail(ack,'ゲストは出品できない',a);
    const unitId=payload&&payload.unitId;const price=Math.floor(Number(payload&&payload.price)||0);
    if(!UNITS[unitId]||!a.units[unitId]||a.units[unitId].count<2)return fail(ack,'出品には被り（2体以上）が必要',a);
    if(price<1||price>100000)return fail(ack,'価格は1〜100000ジェム',a);
    a.marketListing={unitId,price,at:Date.now()};persist(a);done(ack,a,{});});
  socket.on('marketCancel',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;a.marketListing=null;persist(a);done(ack,a,{});});
  socket.on('marketBuy',(payload,ack)=>{const a=requireAuth(ack);if(!a||a.isGuest)return fail(ack,'ゲストは買えない',a);
    const key=String((payload&&payload.sellerId)||'').toLowerCase();const seller=accounts[key];
    if(!seller||!seller.marketListing)return fail(ack,'出品が見つからない',a);
    if(key===String(a.id).toLowerCase())return fail(ack,'自分の出品は買えない',a);
    ensureData(seller,key);const {unitId,price}=seller.marketListing;
    if(!seller.units[unitId]||seller.units[unitId].count<2){seller.marketListing=null;return fail(ack,'在庫切れだ',a);}
    if(a.gems<price)return fail(ack,'ジェム不足だ',a);
    a.gems-=price;seller.gems+=price;seller.units[unitId].count--;seller.marketListing=null;
    grantUnit(a,unitId,1);
    global.__tradeFeed=global.__tradeFeed||[];
    global.__tradeFeed.unshift({at:Date.now(),from:seller.displayName,to:a.displayName,unitId,price,type:'market'});
    seller.mailbox.unshift({id:'m'+Date.now(),from:'マーケット',title:UNITS[unitId].name+' が売れた',coins:0,gems:0,at:Date.now(),claimed:true});
    persist(a);persist(seller);emitProfileToAccount(key);done(ack,a,{});});
  socket.on('claimRankingReward',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const wk=weekKeyJST();if(a.weeklyRankClaimed===wk)return fail(ack,'今週は受取済みだ',a);
    const sorted=Object.values(accounts).sort((x,y)=>(y.bestWave||0)-(x.bestWave||0));
    const rank=sorted.indexOf(a)+1;const gems=rank===1?100:rank<=3?50:rank<=10?20:5;
    a.weeklyRankClaimed=wk;a.gems+=gems;persist(a);done(ack,a,{rank,gems});});
  socket.on('redeemInvite',(payload,ack)=>{const a=requireAuth(ack);if(!a||a.isGuest)return fail(ack,'ゲストは使えない',a);
    const key=String((payload&&payload.inviterId)||'').trim().toLowerCase();const inv=accounts[key];
    if(!inv||key===String(a.id).toLowerCase())return fail(ack,'招待者が見つからない',a);
    if(a.inviteFrom)return fail(ack,'招待報酬は受取済みだ',a);
    ensureData(inv,key);a.inviteFrom=key;a.coins+=300;a.gems+=10;
    inv.mailbox.unshift({id:'m'+Date.now(),from:'招待報酬',title:a.displayName+' が参加',coins:300,gems:10,at:Date.now(),claimed:false});
    persist(a);persist(inv);emitProfileToAccount(key);done(ack,a,{});});
  socket.on('adminMail',(payload,ack)=>{const admin=requireAdmin(ack);if(!admin)return;
    const title=String((payload&&payload.title)||'運営からのお知らせ').slice(0,60);
    const coins=Math.max(0,Math.floor(Number(payload&&payload.coins)||0));
    const gems=Math.max(0,Math.floor(Number(payload&&payload.gems)||0));
    for(const x of Object.values(accounts)){ensureData(x,x.id);
      x.mailbox.unshift({id:'m'+Date.now()+Math.random().toString(36).slice(2,5),from:'運営',title,coins,gems,at:Date.now(),claimed:false});}
    saveAccounts();io.emit('notice',{msg:'📬 運営メールが届いた'});cb(ack,{ok:true});});

  // ===== 装備 =====
  socket.on('pullEquipGacha',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const n=(payload&&payload.count)===10?10:1;
    const cost=n===10?EQUIP_GACHA.tenCost:EQUIP_GACHA.cost;
    if(a.coins<cost)return fail(ack,'コイン不足だ（必要'+cost+'）',a);
    a.coins-=cost;const results=[];
    for(let i=0;i<n;i++){
      let rarity;
      if(a.equipPity>=EQUIP_GACHA.pityAt-1){rarity=Math.random()<0.25?'mythic':'legend';}
      else{let r=Math.random()*100;rarity='common';
        for(const[rar,rate]of Object.entries(EQUIP_GACHA.rates)){if(r<rate){rarity=rar;break;}r-=rate;}}
      if(['legend','mythic'].includes(rarity))a.equipPity=0;else a.equipPity++;
      const cands=EQUIP_DEFS.filter(d=>d.rarity===rarity);
      const def=cands[Math.floor(Math.random()*cands.length)];
      const uid=grantEquip(a,def.id);
      results.push({uid,defId:def.id,name:def.name,slot:def.slot,rarity:def.rarity,icon:def.icon});
      if(rarity==='mythic')io.emit('announce',{text:`${a.displayName} が装備「${def.name}」を排出した！`,from:'system'});
    }
    persist(a);done(ack,a,{results});});
  socket.on('equipItem',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const unitId=payload&&payload.unitId,uid=payload&&payload.uid;
    const item=uid&&a.equipment.items[uid];
    if(!UNITS[unitId]||!a.units[unitId])return fail(ack,'そのユニットは未所持だ',a);
    if(!item||!EQUIP_MAP[item.defId])return fail(ack,'その装備は未所持だ',a);
    const slot=EQUIP_MAP[item.defId].slot;
    // 同じ装備が他キャラに付いていたら外して移動
    for(const[otherId,slots]of Object.entries(a.equipment.equipped))
      if(slots&&slots[slot]===uid)delete slots[slot];
    if(!a.equipment.equipped[unitId])a.equipment.equipped[unitId]={};
    a.equipment.equipped[unitId][slot]=uid;persist(a);done(ack,a,{unitId,slot});});
  socket.on('unequipItem',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const unitId=payload&&payload.unitId,slot=payload&&payload.slot;
    if(!EQUIP_SLOTS.includes(slot))return fail(ack,'スロットがおかしい',a);
    if(a.equipment.equipped[unitId])delete a.equipment.equipped[unitId][slot];
    persist(a);done(ack,a,{});});
  socket.on('enhanceEquip',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const uid=payload&&payload.uid;const item=uid&&a.equipment.items[uid];
    if(!item||!EQUIP_MAP[item.defId])return fail(ack,'その装備は未所持だ',a);
    if(item.lv>=EQUIP_MAX_LV)return fail(ack,'最大レベルだ',a);
    const rarMul={common:1,uncommon:1.5,rare:2.5,epic:4,legend:7,mythic:12}[EQUIP_MAP[item.defId].rarity]||1;
    const coinCost=Math.round(100*item.lv*rarMul),shardCost=Math.ceil(2*item.lv*rarMul);
    if(a.coins<coinCost)return fail(ack,'コイン不足だ（必要'+coinCost+'）',a);
    if(a.shards<shardCost)return fail(ack,'シャード不足だ（必要'+shardCost+'）',a);
    a.coins-=coinCost;a.shards-=shardCost;item.lv++;persist(a);
    done(ack,a,{uid,lv:item.lv,coinCost,shardCost});});
  socket.on('dismantleEquip',(payload,ack)=>{const a=requireAuth(ack);if(!a)return;
    const uid=payload&&payload.uid;const item=uid&&a.equipment.items[uid];
    if(!item||!EQUIP_MAP[item.defId])return fail(ack,'その装備は未所持だ',a);
    for(const slots of Object.values(a.equipment.equipped))
      if(slots&&Object.values(slots).includes(uid))return fail(ack,'装備中は分解できない（先に外してね）',a);
    const shards=(EQUIP_DISMANTLE[EQUIP_MAP[item.defId].rarity]||2)+(item.lv-1)*2;
    delete a.equipment.items[uid];a.shards+=shards;persist(a);done(ack,a,{shards});});

  // ===== ロビー =====
  socket.on('lobbyMove', (payload) => {
    const p = lobbyPlayers.get(socket.id); if (!p) return;
    applyMove(p, payload || {}, 30, 30);
  });
  socket.on('chat', (payload) => {
    const a = myData(); if (!a) return;
    const msg = String((payload && (payload.msg || payload.text)) || '').trim().slice(0, 200);
    if (!msg) return;
    io.emit('chatMsg', { sid: socket.id, name: a.displayName, displayName: a.displayName, msg });
  });
  socket.on('emote', (payload) => {
    const kind = payload && payload.kind;
    const anim = typeof kind === 'number' ? 'emote' + kind : String(kind || '');
    const p = lobbyPlayers.get(socket.id);
    if (p && ANIMS.includes(anim)) p.anim = anim;
    io.to('LOBBY').emit('emoteMsg', { sid: socket.id, kind });
  });
  socket.on('inviteFriend', (payload) => {
    const a = myData(); if (!a || !payload) return;
    const target = io.sockets.sockets.get(payload.targetSid);
    if (!target) return;
    target.emit('inviteReceived', { fromSid: socket.id, fromName: a.displayName, roomCode: String(payload.roomCode || '') });
  });
  socket.on('leaderboard', (payload, ack) => {
    if (typeof payload === 'function') ack = payload;
    const list = Object.values(accounts)
      .map(acc => { ensureData(acc, acc.id); return { displayName: acc.displayName, bestWave: acc.bestWave, level: levelFromXp(acc.xp) }; })
      .sort((x, y) => y.bestWave - x.bestWave || y.level - x.level).slice(0, 10);
    cb(ack, list);
  });

  // ===== 管理者 =====
  const requireAdmin = (ack) => {
    const a = myData();
    if (!a || !isAdminData(a)) { cb(ack, { ok: false, error: '管理者権限がない' }); return null; }
    ensureData(a, a.id);
    return a;
  };
  socket.on('adminList', (payload, ack) => {
    if (typeof payload === 'function') ack = payload;
    const admin = requireAdmin(ack); if (!admin) return;
    const online = [];
    for (const s of io.sockets.sockets.values())
      if (s.data.dataObj) online.push({ sid: s.id, id: s.data.dataObj.id, displayName: s.data.dataObj.displayName });
    cb(ack, { ok: true, items: adminItems(), online, history: admin.adminHistory.slice(0, 50) });
  });
  socket.on('adminAudit', (payload, ack) => {
    if (typeof payload === 'function') ack = payload;
    const admin = requireAdmin(ack); if (!admin) return;
    const target = String((payload && payload.targetId) || '').trim().toLowerCase();
    const acc = target ? accounts[target] : null;
    cb(ack, { ok: true, audit: auditLog.slice(-100),
      ledger: acc ? (acc.ledgerRecent || []).slice(0, 50) : [],
      balances: acc ? ledger.balancesOf(acc) : null,
      pendingLedger: pendingLedgerEntries.length });
  });
  const validGrant = (payload, ack) => {
    const itemId = String((payload && payload.itemId) || '');
    const qty = Math.floor(Number(payload && payload.qty) || 0);
    if (!adminItems().some(i => i.id === itemId) || qty <= 0 || qty > 100000) {
      cb(ack, { ok: false, error: 'アイテムまたは個数がおかしい' }); return null;
    }
    return { itemId, qty };
  };
  socket.on('adminGrant', (payload, ack) => {
    const admin = requireAdmin(ack); if (!admin) return;
    const g = validGrant(payload, ack); if (!g) return;
    const targetId = String((payload && payload.targetId) || '').trim();
    const key = targetId.toLowerCase();
    let targetData = accounts[key] || null;
    let targetSockets = [];
    if (targetData) {
      ensureData(targetData, key);
      targetSockets = [...io.sockets.sockets.values()].filter(s => s.data.accountKey === key);
    } else {
      const s = io.sockets.sockets.get(targetId); // sid指定（ゲスト等）も許容
      if (s && s.data.dataObj) { targetData = s.data.dataObj; targetSockets = [s]; }
    }
    if (!targetData) return cb(ack, { ok: false, error: '対象が見つからない' });
    applyAdminItem(targetData, g.itemId, g.qty);
    for (const s of targetSockets) notifyGrant(s, g.itemId, g.qty);
    recordAdminHistory(admin, { type: 'grant', itemId: g.itemId, qty: g.qty, target: targetData.displayName, targetId: targetData.id });
    saveAccounts();
    cb(ack, { ok: true, granted: [targetData.displayName] });
  });
  socket.on('adminGrantChance', (payload, ack) => {
    const admin = requireAdmin(ack); if (!admin) return;
    const g = validGrant(payload, ack); if (!g) return;
    const chance = Math.max(0, Math.min(100, Number(payload && payload.chance) || 0));
    const granted = [];
    for (const s of io.sockets.sockets.values()) {
      if (!s.data.dataObj) continue;
      if (Math.random() * 100 < chance) {
        applyAdminItem(s.data.dataObj, g.itemId, g.qty);
        notifyGrant(s, g.itemId, g.qty);
        granted.push(s.data.dataObj.displayName);
      }
    }
    recordAdminHistory(admin, { type: 'chance', itemId: g.itemId, qty: g.qty, chance, target: granted.join(', ') });
    saveAccounts();
    cb(ack, { ok: true, granted });
  });
  socket.on('adminGrantRandom', (payload, ack) => {
    const admin = requireAdmin(ack); if (!admin) return;
    const g = validGrant(payload, ack); if (!g) return;
    const count = Math.max(0, Math.floor(Number(payload && payload.count) || 0));
    const online = [...io.sockets.sockets.values()].filter(s => s.data.dataObj);
    for (let i = online.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [online[i], online[j]] = [online[j], online[i]]; }
    const granted = [];
    for (const s of online.slice(0, count)) {
      applyAdminItem(s.data.dataObj, g.itemId, g.qty);
      notifyGrant(s, g.itemId, g.qty);
      granted.push(s.data.dataObj.displayName);
    }
    recordAdminHistory(admin, { type: 'random', itemId: g.itemId, qty: g.qty, count, target: granted.join(', ') });
    saveAccounts();
    cb(ack, { ok: true, granted });
  });
  socket.on('adminAnnounce', (payload, ack) => {
    const admin = requireAdmin(ack); if (!admin) return;
    const text = String((payload && payload.text) || '').trim().slice(0, 200);
    if (!text) return cb(ack, { ok: false, error: '本文が空だ' });
    io.emit('announce', { text, from: admin.displayName });
    recordAdminHistory(admin, { type: 'announce', itemId: null, qty: 0, target: text });
    cb(ack, { ok: true });
  });

  // ===== トレード =====
  socket.on('tradeRequest', (payload) => {
    const a = myData();
    const targetSid = payload && payload.targetSid;
    const target = io.sockets.sockets.get(targetSid);
    if (!a || a.isGuest) return socket.emit('notice', { msg: 'ゲストはトレードできない' });
    if (!target || !target.data.dataObj || target.data.dataObj.isGuest)
      return socket.emit('notice', { msg: '相手が見つからない（ゲストとはトレード不可）' });
    if (trades.has(socket.id) || trades.has(targetSid))
      return socket.emit('notice', { msg: 'すでにトレード中だ' });
    tradePending.set(targetSid, socket.id);
    target.emit('tradeIncoming', { fromSid: socket.id, fromName: a.displayName });
  });
  socket.on('tradeRespond', (payload) => {
    const fromSid = tradePending.get(socket.id);
    if (!fromSid) return;
    tradePending.delete(socket.id);
    const from = io.sockets.sockets.get(fromSid);
    if (!from) return;
    if (!(payload && payload.accept)) return from.emit('tradeCancelled', {});
    if (trades.has(socket.id) || trades.has(fromSid)) return from.emit('tradeCancelled', {});
    const trade = { sids: [fromSid, socket.id], offers: { [fromSid]: [], [socket.id]: [] }, confirms: { [fromSid]: 0, [socket.id]: 0 } };
    trades.set(fromSid, trade); trades.set(socket.id, trade);
    emitTradeState(trade);
  });
  socket.on('tradeUpdate', (payload) => {
    const trade = trades.get(socket.id); if (!trade) return;
    const a = myData(); if (!a) return;
    const offer = (payload && payload.offer) || [];
    if (!validOffer(a, offer)) {
      socket.emit('notice', { msg: 'その提示はできない（所持数を超えている）' });
      socket.emit('tradeState', tradeStateFor(trade, socket.id));
      return;
    }
    trade.offers[socket.id] = [...offer];
    for (const sid of trade.sids) trade.confirms[sid] = 0;
    emitTradeState(trade);
  });
  socket.on('tradeConfirm', () => {
    const trade = trades.get(socket.id); if (!trade) return;
    trade.confirms[socket.id] = Math.min(2, (trade.confirms[socket.id] || 0) + 1);
    if (trade.sids.every(sid => trade.confirms[sid] >= 2)) executeTrade(trade);
    else emitTradeState(trade);
  });
  socket.on('tradeCancel', () => cancelTradeFor(socket.id, true));

  // ===== バトル =====
  function leaveBattleInternal() {
    const room = rooms.get(socket.data.roomCode);
    if (room) {
      if(room.spectators)room.spectators.delete(socket.id);
      const p = room.players.get(socket.id);
      if (p) { stashPlayer(room, p); room.players.delete(socket.id); }
      socket.leave(room.code);
      if (room.players.size === 0) room.emptySince = Date.now();
      else if (p) io.to(room.code).emit('notice', { msg: `${p.displayName} が離脱` });
    }
    socket.data.roomCode = null;
  }
  socket.on('enterBattle', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const difficulty = (payload && payload.difficulty) || 'easy';
    const mode = MODE_MAP[payload&&payload.mode]?payload.mode:'normal';
    const spectate=!!(payload&&payload.spectate);
    /* Phase 3: ワールドマップ。島指定時はステージを島から決め、解放をサーバーで判定する */
    const storyCh = (flagOn('story') && payload && payload.storyChapter) ? STORY_MAP[payload.storyChapter] : null;
    if (payload && payload.storyChapter && !flagOn('story'))
      return cb(ack, { ok: false, error: 'ストーリーは停止中だ' });
    if (flagOn('story') && payload && payload.storyChapter && !storyCh)
      return cb(ack, { ok: false, error: 'その章は存在しない' });
    const island = storyCh ? ISLAND_MAP[storyCh.islandId]
      : (flagOn('worldMap') && payload && payload.islandId) ? ISLAND_MAP[payload.islandId] : null;
    if (flagOn('worldMap') && payload && payload.islandId && !island)
      return cb(ack, { ok: false, error: 'その島は存在しない' });
    const stage = island ? island.stage : ((payload && payload.stage) || 'meadow');
    if (!STAGE_MAP[stage]) return cb(ack, { ok: false, error: 'そのステージは存在しない' });
    if (!DIFF_MAP[difficulty]) return cb(ack, { ok: false, error: 'その難易度は存在しない' });
    if (stage === 'xmas' && !XMAS_ACTIVE) return cb(ack, { ok: false, error: 'クリスマスイベントは開催されていない' });
    ensureData(a, a.id);
    const unlockCtx = { level: levelFromXp(a.xp), clearedIslands: a.islandProgress.cleared, isAdmin: isAdminData(a) };
    if (storyCh && storyCh.no > 1 && !a.storyProgress.cleared.includes('ch' + (storyCh.no - 1)) && !isAdminData(a))
      return cb(ack, { ok: false, error: `「${storyCh.title}」は未解放（前の章をクリアで解放）` });
    if (island && !islandUnlocked(island, unlockCtx))
      return cb(ack, { ok: false, error: `「${island.name}」は未解放（${islandUnlockText(island)}）` });
    if (!island) {
      const unlock = STAGE_MAP[stage].unlock;
      if (unlock && !a.clearedStages.includes(unlock))
        return cb(ack, { ok: false, error: `「${STAGE_MAP[stage].name}」は未解放（「${STAGE_MAP[unlock].name}」でWave10クリアで解放）` });
    }
    let code = String((payload && payload.roomCode) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (!code) code = crypto.randomBytes(3).toString('hex').toUpperCase();
    if (socket.data.roomCode && socket.data.roomCode !== code) leaveBattleInternal();
    let room = rooms.get(code);
    /* 既存ルームへの合流でも、未解放の島にはプレイヤーとして入れない（復帰者を除く） */
    if (room && room.islandId && !spectate && flagOn('worldMap')) {
      const roomIsland = ISLAND_MAP[room.islandId];
      const stashKey0 = socket.data.accountKey ? 'acc:' + socket.data.accountKey : 'guest:' + a.displayName;
      const returning = room.disconnected.has(stashKey0) ||
        (socket.data.accountKey && [...room.players.values()].some(p => p.accountKey === socket.data.accountKey));
      if (roomIsland && !returning && !islandUnlocked(roomIsland, unlockCtx))
        return cb(ack, { ok: false, error: `「${roomIsland.name}」は未解放（${islandUnlockText(roomIsland)}）` });
    }
    if (!room) room = newRoom(code, stage, difficulty, mode, island ? island.id : null, storyCh ? storyCh.id : null);
    else if (room.players.size === 0 && room.phase === 'over') resetRoom(room, stage, difficulty, mode, island ? island.id : null, storyCh ? storyCh.id : null);
    else if (room.players.size === 0 && room.wave === 0 && room.towers.size === 0) { room.stage = stage; room.difficulty = difficulty; room.mode=mode; room.islandId = island ? island.id : null; room.storyChapter = storyCh ? storyCh.id : null; }
    room.emptySince = null;
    if(spectate){
      room.spectators.set(socket.id,{displayName:a.displayName});
      socket.join(code);socket.data.roomCode=code;leaveLobby(socket);
      cb(ack,{ok:true,roomCode:code,stage:room.stage,islandId:room.islandId||null,difficulty:room.difficulty,mode:room.mode,spectate:true});
      socket.emit('battleState',battleSnapshot(room,socket.id));return;
    }
    // 再接続復帰
    const stashKey = socket.data.accountKey ? 'acc:' + socket.data.accountKey : 'guest:' + a.displayName;
    let restored = null;
    const stillHere = socket.data.accountKey
      ? [...room.players.values()].find(p => p.accountKey === socket.data.accountKey && p.sid !== socket.id) : null;
    if (stillHere) {
      restored = { oldSid: stillHere.sid, money: stillHere.money, kills: stillHere.kills, color: stillHere.color, statsRecorded: stillHere.statsRecorded };
      room.players.delete(stillHere.sid);
    } else if (room.disconnected.has(stashKey)) {
      const s = room.disconnected.get(stashKey);
      if (Date.now() - s.leftAt < 30 * 60 * 1000) restored = s;
      room.disconnected.delete(stashKey);
    }
    if (restored) for (const t of room.towers.values())
      if (t.ownerSid === restored.oldSid) { t.ownerSid = socket.id; t.ownerName = a.displayName; }
    const player = {
      sid: socket.id, id: a.id, displayName: a.displayName, data: a,
      accountKey: socket.data.accountKey,
      money: restored ? restored.money : 500,
      kills: restored ? restored.kills : 0,
      statsRecorded: restored ? !!restored.statsRecorded : false,
      x: 0, z: 20, ry: 0, anim: 'idle', lastMoveAt: Date.now(),
      skin: a.skin,
      color: restored && restored.color ? restored.color : PLAYER_COLORS[room.players.size % PLAYER_COLORS.length],
    };
    room.players.set(socket.id, player);
    socket.join(code); socket.data.roomCode = code;
    leaveLobby(socket);
    io.to(code).emit('notice', { msg: restored ? `${a.displayName} が戦線に復帰（${room.players.size}人）` : `${a.displayName} が参戦（${room.players.size}人）` });
    cb(ack, { ok: true, roomCode: code, stage: room.stage, islandId: room.islandId || null, difficulty: room.difficulty, mode: room.mode });
    socket.emit('battleState', battleSnapshot(room, socket.id));
  });
  socket.on('leaveBattle', (payload, ack) => {
    if (typeof payload === 'function') ack = payload;
    leaveBattleInternal();
    if (myData()) joinLobby(socket);
    cb(ack, { ok: true, profile: myData() ? publicProfile(myData()) : undefined });
  });
  socket.on('battleMove', (payload) => {
    const room = rooms.get(socket.data.roomCode); if (!room) return;
    const p = room.players.get(socket.id); if (!p) return;
    applyMove(p, payload || {}, 36, 24);
  });
  socket.on('placeUnit', (payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    const a = myData();
    if (!room || !a) return cb(ack, { ok: false, error: 'バトルに入っていない' });
    const p = room.players.get(socket.id);
    const unitId = payload && payload.unitId;
    const def = UNITS[unitId];
    if (!p || !def) return cb(ack, { ok: false, error: 'そのユニットは存在しない' });
    if (room.phase === 'over') return cb(ack, { ok: false, error: 'ゲームオーバーだ' });
    ensureData(a, a.id);
    if (!a.loadout.includes(unitId) || !a.units[unitId]) return cb(ack, { ok: false, error: '未編成のユニットだ' });
    const x = Math.round(Number(payload.x) * 10) / 10, z = Math.round(Number(payload.z) * 10) / 10;
    if (!isFinite(x) || !isFinite(z) || Math.abs(x) > 34 || Math.abs(z) > 20) return cb(ack, { ok: false, error: 'マップの外だ' });
    if (onPath(x, z)) return cb(ack, { ok: false, error: '道には置けない' });
    for (const t of room.towers.values())
      if (Math.hypot(t.x - x, t.z - z) < 3) return cb(ack, { ok: false, error: 'そこにはもういる' });
    const mine=[...room.towers.values()].filter(t=>t.ownerSid===socket.id);
    const same=mine.filter(t=>t.unitId===unitId).length;
    if(mine.length>=20)return cb(ack,{ok:false,error:'設置上限（20体）に達している'});
    if(same>=(def.placeLimit||4))return cb(ack,{ok:false,error:def.name+' は最大'+(def.placeLimit||4)+'個まで設置できる'});
    const placeCost=Math.round(def.cost*(1+0.15*same));
    if (p.money < placeCost) return cb(ack, { ok: false, error: 'お金が足りない（必要 '+placeCost+'）' });
    p.money -= placeCost;
    const u = a.units[unitId];
    const stats = unitStats(def, u.lv, u.evo); const trait=TRAIT_MAP[u.trait]||{atk:1,rate:1,range:1}; const shinyMul=u.shiny?1.2:1;
    const eq=equipBonus(a,unitId);
    const eqAtk=stats.atk*trait.atk*shinyMul*(1+eq.atk);
    const eqHp=Math.round(stats.hp*(1+eq.hp));
    const tower = {
      id: room.nextTowerId++, unitId, ownerSid: socket.id, ownerName: a.displayName,
      x, z, lv: 1, baseAtk: eqAtk, atk: eqAtk, hp: eqHp, maxHp: eqHp,
      range: def.range*trait.range*(1+eq.range), aoe: def.aoe, slow: def.slow, slowDur: def.slowDur,
      chain: def.chain, farm: Math.round(def.farm*shinyMul*(1+eq.farm)), rate: Math.max(0.15,def.rate*trait.rate*(1+eq.rate)), cool: 0,
      trait:u.trait||null, shiny:!!u.shiny, branch:null,
      rewardMul:(trait.reward||1)*(1+eq.reward), equip:eq.list, farmMul:(1+eq.farm),
      cost: placeCost, spent: placeCost,
    };
    room.towers.set(tower.id, tower);
    cb(ack, { ok: true, towerId: tower.id, myMoney: p.money });
  });
  socket.on('upgradeTower', (payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return cb(ack, { ok: false, error: 'バトルに入っていない' });
    const p = room.players.get(socket.id);
    const t = room.towers.get(payload && payload.towerId);
    if (!p || !t) return cb(ack, { ok: false, error: 'タワーが見つからない' });
    if (t.ownerSid !== socket.id) return cb(ack, { ok: false, error: '自分のタワーだけ強化できる' });
    const maxLv=t.unitId==='santa_farm'?6:5;
    if (t.lv >= maxLv) return cb(ack, { ok: false, error: '最大レベルだ' });
    const cost = t.unitId==='santa_farm' ? [600,1200,2500,5000,10000][t.lv-1]
      : Math.round(t.cost * 0.8 * t.lv);
    if (p.money < cost) return cb(ack, { ok: false, error: 'お金が足りない' });
    const branch=['power','range','speed'].includes(payload&&payload.branch)?payload.branch:'power';
    p.money -= cost; t.spent += cost; t.lv++; t.branch=branch;
    if(branch==='power')t.baseAtk*=1.25;
    if(branch==='range')t.range*=1.15;
    if(branch==='speed')t.rate*=0.85;
    if(t.unitId==='santa_farm')t.farm=Math.round([150,300,550,950,1500,2000][t.lv-1]*(t.farmMul||1));
    else if(t.farm)t.farm=Math.round(t.farm*1.5);
    t.atk = t.baseAtk * (1 + 0.4 * (t.lv - 1));
    cb(ack, { ok: true, towerId: t.id, lv: t.lv, myMoney: p.money });
  });
  socket.on('sellTower', (payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return cb(ack, { ok: false, error: 'バトルに入っていない' });
    const p = room.players.get(socket.id);
    const t = room.towers.get(payload && payload.towerId);
    if (!p || !t) return cb(ack, { ok: false, error: 'タワーが見つからない' });
    if (t.ownerSid !== socket.id) return cb(ack, { ok: false, error: '自分のタワーだけ売却できる' });
    const refund = Math.floor(t.spent * 0.7);
    p.money += refund; room.towers.delete(t.id);
    cb(ack, { ok: true, towerId: t.id, refund, myMoney: p.money });
  });
  socket.on('startWave', () => {
    const room = rooms.get(socket.data.roomCode);
    if (room) startWave(room);
  });
  socket.on('setSpeed', (payload) => {
    const room = rooms.get(socket.data.roomCode); if (!room) return;
    room.speed = [1,2,3].includes(payload&&payload.speed)?payload.speed:1;
  });

  socket.on('setAutoSkip',(payload)=>{const room=rooms.get(socket.data.roomCode);if(room){room.autoSkip=!!(payload&&payload.on);if(room.phase==='build')room.prepEndsAt=Date.now()+(room.autoSkip?1000:WAVE_PREP_MS);}});
  socket.on('disconnect', () => {
    cancelTradeFor(socket.id, true);
    leaveLobby(socket);
    leaveBattleInternal();
  });
});

Promise.race([
  initAccountStore(),
  new Promise((resolve) => setTimeout(resolve, 15000)),
]).catch((e) => console.error('account init error', e))
  .finally(() => server.listen(PORT, () => console.log('NeonDefense server on port ' + PORT)));
