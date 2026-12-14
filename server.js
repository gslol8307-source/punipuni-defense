'use strict';
/**
 * NEON DEFENSE ―ネオン要塞― 3D協力プレイ - サーバー本体（権威型）
 * - ゲーム進行（敵・タワー・ダメージ・お金・ライフ）は全部このサーバーが計算する
 * - クライアントは「置きたい」「強化したい」という希望を送るだけ → ズルができない
 * - 同期: 内部20tick/秒で計算、状態スナップショットを15回/秒で全員に配信（WebSocket）
 * - 部屋: ルームコードで分かれる。最初の人が作り、友達は同じコードで入る
 */
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

// ===== アカウント =====
// 保存先: 環境変数 DATABASE_URL があれば Postgres（Neon想定）、無ければ data/accounts.json
// （パスワードは平文でなく scrypt ハッシュ＋ソルトで保存）
// Render無料枠は再デプロイでファイルが消えるため、本番では DATABASE_URL 設定を推奨（README参照）。
const DATA_DIR = path.join(__dirname, 'data');
const ACC_FILE = path.join(DATA_DIR, 'accounts.json');
let accounts = {}; // usernameLower -> {name, salt, hash, tokenHash, bestWave, gamesPlayed, totalKills, totalWavesCleared, createdAt}
function loadAccountsFromFile() {
  try { accounts = JSON.parse(fs.readFileSync(ACC_FILE, 'utf8')); } catch (e) { accounts = {}; }
  if (!accounts || typeof accounts !== 'object') accounts = {};
}
function saveAccountsToFile() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = ACC_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(accounts, null, 1));
    fs.renameSync(tmp, ACC_FILE);
  } catch (e) { console.error('account save failed', e); }
}
// --- Postgres（Neon）保存 ---
// テーブル: accounts(username TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ)
// 既存のアカウントオブジェクトをそのまま JSONB に入れるので形式変更なしで移行できる。
const DATABASE_URL = process.env.DATABASE_URL || '';
let pgPool = null;
if (DATABASE_URL) {
  try {
    const { Pool } = require('pg');
    const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(DATABASE_URL);
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      // NeonはSSL必須。ローカル検証用DBではSSLなし
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
      connectionTimeoutMillis: 10000,
    });
    pgPool.on('error', (e) => console.error('pg pool error', e.message));
  } catch (e) {
    console.error('pg init failed, falling back to file storage', e);
    pgPool = null;
  }
}
let dbSaveInFlight = false;
let dbSaveQueued = false;
let dbRetryNeeded = false;
let dbReady = false; // テーブル作成＋読み込み完了まではDB保存を保留する
async function saveAccountsToDb() {
  if (!pgPool) return;
  if (dbSaveInFlight) { dbSaveQueued = true; return; }
  dbSaveInFlight = true;
  try {
    const entries = Object.entries(accounts);
    if (entries.length) {
      // 全件upsert（アカウント削除機能は無いので削除同期は不要）
      const values = [];
      const params = [];
      entries.forEach(([key, data], i) => {
        values.push(`($${i * 2 + 1}, $${i * 2 + 2}::jsonb, now())`);
        params.push(key, JSON.stringify(data));
      });
      await pgPool.query(
        `INSERT INTO accounts (username, data, updated_at) VALUES ${values.join(',')}
         ON CONFLICT (username) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        params
      );
    }
    dbRetryNeeded = false;
  } catch (e) {
    // 保存失敗でもゲームは落とさない。数秒後に自動リトライする
    console.error('account db save failed', e.message);
    dbRetryNeeded = true;
  } finally {
    dbSaveInFlight = false;
    if (dbSaveQueued) { dbSaveQueued = false; saveAccountsToDb(); }
  }
}
setInterval(() => { if (dbRetryNeeded) saveAccountsToDb(); }, 5000);
function saveAccounts() {
  if (pgPool && dbReady) { saveAccountsToDb(); }
  else if (pgPool) { dbRetryNeeded = true; } // 初期化完了後にリトライ間隔で保存される
  else { saveAccountsToFile(); }
}
// 起動時: まずファイルを読み（移行元/フォールバック）、DBがあればそちらを正とする
loadAccountsFromFile();
async function initAccountStore() {
  if (!pgPool) { console.log('account store: file (data/accounts.json)'); return; }
  try {
    await pgPool.query(`CREATE TABLE IF NOT EXISTS accounts (
      username TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    dbReady = true;
    const res = await pgPool.query('SELECT username, data FROM accounts');
    if (res.rows.length) {
      const fromDb = {};
      for (const row of res.rows) fromDb[row.username] = row.data;
      accounts = fromDb;
      console.log(`account store: postgres (${res.rows.length} accounts loaded)`);
    } else if (Object.keys(accounts).length) {
      // DBが空でファイルに既存データがあれば移行する
      console.log(`account store: postgres (migrating ${Object.keys(accounts).length} accounts from file)`);
      await saveAccountsToDb();
    } else {
      console.log('account store: postgres (empty)');
    }
    for (const k of Object.keys(accounts)) ensureData(accounts[k]);
    saveAccounts();
  } catch (e) {
    // DBに繋がらなくてもファイル保存で起動を続ける（ゲームを止めない）
    console.error('account db init failed, falling back to file storage', e.message);
    pgPool = null;
  }
}
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString('hex'); }
function hashToken(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }
// ===== やりこみ要素（通貨・ガチャ・編成・クエスト）=====
// 全部サーバー側で計算・保存する。クライアントは希望を送るだけなので改ざんできない。
const RARITY_LABEL = { N: 'ノーマル', R: 'レア', E: 'エピック', L: 'レジェンダリー' };
// ユニット一覧（base=見た目の系統: bolt=レールガン系 / boom=キャノン系 / frost=クライオ系）
// IDは既存アカウントの所持・編成を壊さないため従来のまま。初期3体は最初から所持、残りはガチャ
const UNIT_DEFS = {
  cam:         { base: 'bolt',  name: 'ヴェクター',     rarity: 'N', icon: '🎯', cost: 100,  range: 11,   dmg: 11,  rate: 0.45, color: '#42a5f5', desc: 'レールガンの高速連射' },
  cam_gold:    { base: 'bolt',  name: 'スティンガー',   rarity: 'R', icon: '⚡', cost: 150,  range: 12,   dmg: 18,  rate: 0.4,  color: '#ffb300', desc: '電撃ボルトで火力を叩き込む' },
  cam_neon:    { base: 'bolt',  name: 'ファントム',     rarity: 'E', icon: '🥷', cost: 220,  range: 12.5, dmg: 26,  rate: 0.32, splash: 2.5, color: '#00e5ff', desc: '影から放つ高速連射＋小範囲' },
  cam_legend:  { base: 'bolt',  name: 'ゼロ・カイザー', rarity: 'L', icon: '♠️', cost: 350,  range: 15,   dmg: 55,  rate: 0.28, splash: 3,   color: '#ffd600', desc: '皇帝の連射で戦場を制圧する' },
  spk:         { base: 'boom',  name: 'バスター',       rarity: 'N', icon: '💥', cost: 220,  range: 12,   dmg: 9,   rate: 0.7,  splash: 5,   color: '#ab47bc', desc: 'キャノン砲の範囲爆撃' },
  spk_rock:    { base: 'boom',  name: 'クエイク',       rarity: 'R', icon: '🌋', cost: 300,  range: 12.5, dmg: 16,  rate: 0.65, splash: 6,   color: '#ef5350', desc: '大地を揺らす広範囲砲撃' },
  spk_party:   { base: 'boom',  name: 'ノヴァ',         rarity: 'E', icon: '☄️', cost: 420,  range: 13,   dmg: 24,  rate: 0.55, splash: 7.5, slow: 0.7, slowDur: 0.6, color: '#ff40a0', desc: '超新星ブラスト＋減速フィールド' },
  spk_legend:  { base: 'boom',  name: 'ギャラクシア',   rarity: 'L', icon: '🌌', cost: 600,  range: 15,   dmg: 45,  rate: 0.5,  splash: 9,   slow: 0.6, slowDur: 0.8, color: '#aa00ff', desc: '銀河級の衝撃波で敵群を粉砕' },
  tv:          { base: 'frost', name: 'クリオ',         rarity: 'N', icon: '❄️', cost: 380,  range: 17,   dmg: 42,  rate: 1.15, slow: 0.45, slowDur: 1.1, color: '#26c6da', desc: 'クライオ砲の高火力＋凍結減速' },
  tv_4k:       { base: 'frost', name: 'ブリザード',     rarity: 'R', icon: '🧊', cost: 500,  range: 18,   dmg: 70,  rate: 1.05, slow: 0.4,  slowDur: 1.2, color: '#00bfa5', desc: '吹雪の弾丸で敵を貫く' },
  tv_holo:     { base: 'frost', name: 'アークティカ',   rarity: 'E', icon: '🔮', cost: 700,  range: 19,   dmg: 110, rate: 0.95, splash: 4, slow: 0.35, slowDur: 1.3, color: '#7c4dff', desc: '絶対零度の範囲凍結' },
  tv_legend:   { base: 'frost', name: 'フロストクイーン', rarity: 'L', icon: '👑', cost: 1000, range: 22,   dmg: 220, rate: 0.85, splash: 6, slow: 0.25, slowDur: 1.5, color: '#ff6d00', desc: '氷の女王の最強の一撃' },
};
const STARTER_UNITS = ['cam', 'spk', 'tv'];
const GACHA = { cost: 100, tenCost: 900, rates: { R: 70, E: 25, L: 5 }, pityAt: 30, dupShards: { R: 10, E: 30, L: 100 } };
// ユニット進化（Lv10到達＋欠片。進化ごとに配置時dmg+35%、上限2）
const EVOLUTION = { maxEvo: 2, requiredLv: 10, costs: [50, 120], dmgBonusPerEvo: 0.35 };
// ステージ（unlock=解放に必要なクリア済みステージ。クリア条件はそのステージでWave10クリア）
const STAGE_DEFS = {
  meadow: { id: 'meadow', name: 'ネオンシティ外郭', icon: '🌃', hpMul: 1,   rewardMul: 1,   unlock: null,     desc: '要塞の最前線。まずはここを守れ' },
  desert: { id: 'desert', name: '紅蓮の荒野', icon: '🔥', hpMul: 1.6, rewardMul: 1.8, unlock: 'meadow', desc: '灼熱の戦場。報酬も跳ね上がる' },
  snow:   { id: 'snow',   name: '氷結セクター', icon: '🧊', hpMul: 2.4, rewardMul: 3,   unlock: 'desert', desc: '最難関セクター。報酬3倍' },
};
// モード（rewardMulはステージ報酬倍率にさらに掛かる）
const MODE_DEFS = {
  normal:   { id: 'normal',   name: 'ノーマル',     icon: '⚔️', rewardMul: 1,   desc: '標準の要塞防衛作戦' },
  endless:  { id: 'endless',  name: 'エンドレス',   icon: '♾️', rewardMul: 1.5, desc: 'Wave11以降も終わらない。報酬1.5倍' },
  bossrush: { id: 'bossrush', name: 'ボスラッシュ', icon: '💀', rewardMul: 2,   desc: '毎Wave、タイタン級が襲来。報酬2倍' },
};
// アバタースキン（コインで購入。課金なし）
const SKIN_DEFS = [
  { id: 'skin_default', name: 'ミッドナイト',   icon: '🌑', color: '#37474f', price: 0 },
  { id: 'skin_sakura',  name: 'クリムゾン',     icon: '🩸', color: '#d32f2f', price: 300 },
  { id: 'skin_sky',     name: 'サイバーブルー', icon: '🔷', color: '#00b0ff', price: 300 },
  { id: 'skin_mint',    name: 'ヴェノム',       icon: '☣️', color: '#00c853', price: 400 },
  { id: 'skin_grape',   name: 'ヴァイオレット', icon: '🔮', color: '#7c4dff', price: 500 },
  { id: 'skin_gold',    name: 'ゴールドアーマー', icon: '🏆', color: '#ffb300', price: 1000 },
  { id: 'skin_rainbow', name: 'プリズム',       icon: '💠', color: '#ff4081', price: 1500 },
];
function stageDefOf(room) { return STAGE_DEFS[room && room.stage] || STAGE_DEFS.meadow; }
function modeDefOf(room) { return MODE_DEFS[room && room.mode] || MODE_DEFS.normal; }
function rewardMulOf(room) { return stageDefOf(room).rewardMul * modeDefOf(room).rewardMul; }
function coopMulOf(room) { return 1 + 0.25 * Math.max(0, (room ? room.players.size : 1) - 1); }
const QUEST_DEFS = [
  { id: 'd_wave3',  daily: true,  name: 'デイリー: Waveを3回クリア', stat: 'd_waves', target: 3,   coins: 80,  xp: 40 },
  { id: 'd_kill50', daily: true,  name: 'デイリー: 敵を50体倒す',    stat: 'd_kills', target: 50,  coins: 80,  xp: 40 },
  { id: 'd_play1',  daily: true,  name: 'デイリー: 1回プレイする',   stat: 'd_games', target: 1,   coins: 50,  xp: 30 },
  { id: 'd_gacha1', daily: true,  name: 'デイリー: ガチャを1回回す', stat: 'd_gacha', target: 1,   coins: 30,  xp: 20 },
  { id: 'w_wave15', weekly: true, name: 'ウィークリー: Waveを15回クリア', stat: 'w_waves', target: 15,  coins: 400, xp: 200 },
  { id: 'w_kill300',weekly: true, name: 'ウィークリー: 敵を300体倒す',    stat: 'w_kills', target: 300, coins: 400, xp: 200 },
  { id: 'w_gacha10',weekly: true, name: 'ウィークリー: ガチャを10回回す', stat: 'w_gacha', target: 10,  coins: 300, xp: 150 },
  { id: 'q_wave10', daily: false, name: 'Wave10に到達する',          stat: 'bestWave', target: 10, coins: 300, xp: 150 },
  { id: 'q_wave20', daily: false, name: 'Wave20に到達する',          stat: 'bestWave', target: 20, coins: 800, xp: 400 },
  { id: 'q_kill500',daily: false, name: '敵を累計500体倒す',         stat: 'kills',   target: 500, coins: 400, xp: 200 },
  { id: 'q_coop5',  daily: false, name: '協力プレイを5回する',       stat: 'coop',    target: 5,   coins: 300, xp: 150 },
  { id: 'q_gacha30',daily: false, name: 'ガチャを累計30回回す',      stat: 'gacha',   target: 30,  coins: 500, xp: 200 },
  { id: 'q_units6', daily: false, name: 'ユニットを6種類集める',     stat: 'units',   target: 6,   coins: 400, xp: 200 },
];
const ACH_DEFS = [
  { id: 'a_first',  name: '🎖️ 初陣（初プレイ）', stat: 'games',   target: 1,    coins: 50 },
  { id: 'a_boss',   name: '💀 タイタン討伐者（Wave10到達）', stat: 'bestWave', target: 10,  coins: 200 },
  { id: 'a_kill1k', name: '🌌 ヴォイド・ハンター（1000体撃破）', stat: 'kills', target: 1000, coins: 600 },
  { id: 'a_collect',name: '🃏 コレクター（全12種）',     stat: 'units',   target: 12,   coins: 1000 },
  { id: 'a_lv10',   name: '⭐ コマンダー（Lv10到達）',     stat: 'level',   target: 10,   coins: 500 },
];
function todayJST() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
// ウィークリークエスト用: JST基準のISO週キー（例 '2026-W51'）。週が変わると進捗リセット
function weekKeyJST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (date.getUTCDay() + 6) % 7; // 月曜=0
  date.setUTCDate(date.getUTCDate() - day + 3); // その週の木曜へ
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const fday = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fday + 3);
  const week = 1 + Math.round((date - firstThu) / (7 * 86400000));
  return date.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}
function levelFromXp(xp) { return Math.floor(Math.sqrt(Math.max(0, xp || 0) / 100)) + 1; }
function xpForLevel(lv) { return 100 * (lv - 1) * (lv - 1); }
function titleFor(a) {
  const lv = levelFromXp(a.xp);
  if ((a.bestWave || 0) >= 20) return '👑 ヴォイドを砕く者';
  if (lv >= 15) return '🌌 レジェンド・コマンダー';
  if (lv >= 10) return '⭐ ベテラン・コマンダー';
  if (lv >= 5) return '🛡️ 要塞の守護者';
  if (lv >= 2) return '🔰 ルーキー・ディフェンダー';
  return '🪖 新兵';
}
// 古いアカウントデータでも壊れないよう、足りない項目を補う（既存ユーザーにはお祝いコイン500）
function ensureData(a) {
  if (!a || typeof a !== 'object') return a;
  if (a.bestWave === undefined) a.bestWave = 0;
  if (a.gamesPlayed === undefined) a.gamesPlayed = 0;
  if (a.totalKills === undefined) a.totalKills = 0;
  if (a.totalWavesCleared === undefined) a.totalWavesCleared = 0;
  if (a.coins === undefined) a.coins = 500;
  if (a.shards === undefined) a.shards = 0;
  if (a.xp === undefined) a.xp = 0;
  if (a.pity === undefined) a.pity = 0;
  if (a.totalGacha === undefined) a.totalGacha = 0;
  if (!a.units || typeof a.units !== 'object') a.units = {};
  for (const id of STARTER_UNITS) if (!a.units[id]) a.units[id] = { lv: 1, count: 1, evo: 0 };
  for (const id of Object.keys(a.units)) { // 旧データ互換: evoが無ければ0
    const u = a.units[id];
    if (!u || typeof u !== 'object') { a.units[id] = { lv: 1, count: 1, evo: 0 }; continue; }
    if (!u.lv) u.lv = 1;
    if (!u.count) u.count = 1;
    u.evo = Math.max(0, Math.min(EVOLUTION.maxEvo, Math.floor(u.evo) || 0));
  }
  if (!Array.isArray(a.clearedStages)) a.clearedStages = [];
  a.clearedStages = [...new Set(a.clearedStages.filter(id => STAGE_DEFS[id]))];
  if (!Array.isArray(a.skinsOwned)) a.skinsOwned = [];
  a.skinsOwned = [...new Set(a.skinsOwned.filter(id => SKIN_DEFS.some(s => s.id === id)))];
  if (!a.skinsOwned.includes('skin_default')) a.skinsOwned.unshift('skin_default');
  if (!a.skin || !a.skinsOwned.includes(a.skin)) a.skin = 'skin_default';
  if (!Array.isArray(a.loadout) || !a.loadout.length) a.loadout = [...STARTER_UNITS];
  a.loadout = a.loadout.filter(id => UNIT_DEFS[id] && a.units[id]).slice(0, 4);
  if (!a.loadout.length) a.loadout = [...STARTER_UNITS];
  if (!a.questStats) a.questStats = { kills: 0, waves: 0, games: 0, coop: 0, gacha: 0 };
  if (!a.daily || a.daily.date !== todayJST()) a.daily = { date: todayJST(), waves: 0, kills: 0, games: 0, gacha: 0 };
  if (!a.weekly || a.weekly.week !== weekKeyJST()) a.weekly = { week: weekKeyJST(), waves: 0, kills: 0, games: 0, gacha: 0 };
  for (const k of ['waves', 'kills', 'games', 'gacha']) if (typeof a.weekly[k] !== 'number') a.weekly[k] = 0;
  if (!a.claimedQuests) a.claimedQuests = {};
  if (!a.claimedAch) a.claimedAch = {};
  if (a.lastLogin === undefined) a.lastLogin = '';
  if (a.loginStreak === undefined) a.loginStreak = 0;
  return a;
}
function newGuestData() {
  return ensureData({ name: 'ゲスト', bestWave: 0, gamesPlayed: 0, totalKills: 0, totalWavesCleared: 0, isGuest: true });
}
function statValue(a, stat) {
  ensureData(a);
  switch (stat) {
    case 'd_waves': return a.daily.waves;
    case 'd_kills': return a.daily.kills;
    case 'd_games': return a.daily.games;
    case 'd_gacha': return a.daily.gacha;
    case 'w_waves': return a.weekly.waves;
    case 'w_kills': return a.weekly.kills;
    case 'w_games': return a.weekly.games;
    case 'w_gacha': return a.weekly.gacha;
    case 'bestWave': return a.bestWave || 0;
    case 'kills': return Math.max(a.questStats.kills || 0, a.totalKills || 0);
    case 'games': return Math.max(a.questStats.games || 0, a.gamesPlayed || 0);
    case 'coop': return a.questStats.coop || 0;
    case 'gacha': return a.totalGacha || 0;
    case 'units': return Object.keys(a.units).length;
    case 'level': return levelFromXp(a.xp);
    default: return 0;
  }
}
function questList(a) {
  ensureData(a);
  return QUEST_DEFS.map(q => ({
    id: q.id, name: q.name, daily: !!q.daily, weekly: !!q.weekly, target: q.target, coins: q.coins, xp: q.xp,
    progress: Math.min(statValue(a, q.stat), q.target),
    claimed: q.daily ? a.claimedQuests[q.id] === todayJST()
      : q.weekly ? a.claimedQuests[q.id] === weekKeyJST()
      : !!a.claimedQuests[q.id],
  }));
}
function achList(a) {
  ensureData(a);
  return ACH_DEFS.map(q => ({
    id: q.id, name: q.name, target: q.target, coins: q.coins,
    progress: Math.min(statValue(a, q.stat), q.target), claimed: !!a.claimedAch[q.id],
  }));
}
let accountsDirty = false;
function markDirty() { accountsDirty = true; }
setInterval(() => { if (accountsDirty) { accountsDirty = false; saveAccounts(); } }, 3000);
function applyLoginBonus(a) {
  ensureData(a);
  const today = todayJST();
  if (a.lastLogin === today) return 0;
  const yesterday = new Date(Date.now() + 9 * 3600 * 1000 - 86400000).toISOString().slice(0, 10);
  a.loginStreak = a.lastLogin === yesterday ? (a.loginStreak || 0) + 1 : 1;
  a.lastLogin = today;
  const bonus = 100 + Math.min(a.loginStreak, 7) * 20;
  a.coins += bonus; markDirty();
  return bonus;
}
function grantReward(socketId, data, coins, xp, reason) {
  if (!data) return;
  ensureData(data);
  if (coins) data.coins += coins;
  if (xp) data.xp += xp;
  markDirty();
  if (socketId) {
    io.to(socketId).emit('reward', { coins: coins || 0, xp: xp || 0, reason: reason || '' });
    io.to(socketId).emit('profileUpdate', { profile: publicProfile(data) });
  }
}
function publicProfile(a) {
  ensureData(a);
  const lv = levelFromXp(a.xp);
  return {
    name: a.name, bestWave: a.bestWave, gamesPlayed: a.gamesPlayed, totalKills: a.totalKills,
    totalWavesCleared: a.totalWavesCleared, isGuest: !!a.isGuest,
    coins: a.coins, shards: a.shards, xp: a.xp, level: lv,
    xpInLevel: a.xp - xpForLevel(lv), xpNeed: xpForLevel(lv + 1) - xpForLevel(lv),
    title: titleFor(a), pity: a.pity, totalGacha: a.totalGacha, loginStreak: a.loginStreak,
    units: a.units, loadout: a.loadout, quests: questList(a), achievements: achList(a),
    clearedStages: [...a.clearedStages], skinsOwned: [...a.skinsOwned], skin: a.skin,
  };
}
function catalogPayload() {
  return {
    name: 'NEON DEFENSE ―ネオン要塞―',
    units: UNIT_DEFS, rarityLabel: RARITY_LABEL, gacha: GACHA, evolution: EVOLUTION,
    stages: Object.values(STAGE_DEFS), modes: Object.values(MODE_DEFS), skins: SKIN_DEFS,
  };
}
// 既存アカウントに新項目（通貨・ユニット等）を補完して保存し直す
for (const k of Object.keys(accounts)) ensureData(accounts[k]);
saveAccounts();
function validUsername(u) { return /^[A-Za-z0-9_]{3,16}$/.test(u); }
function findByToken(token) {
  if (!token) return null;
  const th = hashToken(token);
  for (const k of Object.keys(accounts)) if (accounts[k].tokenHash === th) return accounts[k];
  return null;
}
function issueToken(acc) {
  const token = crypto.randomBytes(24).toString('hex');
  acc.tokenHash = hashToken(token); saveAccounts();
  return token;
}
function recordWaveCleared(room, clearedWave) {
  const mul = rewardMulOf(room);           // ステージ×モード報酬倍率
  const coopMul = coopMulOf(room);         // 協力ボーナス（1人追加ごとに+25%）
  const coopText = room.players.size > 1 ? `（協力ボーナス +${(room.players.size - 1) * 25}%）` : '';
  const stage = stageDefOf(room);
  let stageFirstClear = false;
  for (const p of room.players.values()) {
    const a = p.data;
    if (!a) continue;
    ensureData(a);
    a.totalWavesCleared++;
    a.questStats.waves++; a.daily.waves++; a.weekly.waves++;
    if (clearedWave > a.bestWave) a.bestWave = clearedWave;
    // Waveクリア報酬（コイン＋XP、ステージ/モード倍率と協力ボーナス込み）
    grantReward(p.id, a,
      Math.round((20 + clearedWave * 2) * mul * coopMul),
      Math.round((10 + clearedWave * 2) * mul * coopMul),
      `Wave ${clearedWave} クリア${coopText}`);
    // ステージクリア条件: そのステージでWave10クリア
    if (clearedWave === 10 && !a.clearedStages.includes(stage.id)) {
      a.clearedStages.push(stage.id);
      stageFirstClear = true;
      grantReward(p.id, a, Math.round(300 * mul), Math.round(150 * mul), `🏆 ${stage.name} 制圧完了`);
    }
  }
  if (clearedWave === 10) {
    const next = Object.values(STAGE_DEFS).find(s => s.unlock === stage.id);
    io.to(room.code).emit('notice', `🏆 ステージ「${stage.name}」制圧完了${next && stageFirstClear ? ` ― 「${next.name}」解放` : ''}`);
    io.to(room.code).emit('stageClear', { stage: stage.id, stageName: stage.name, wave: clearedWave });
  }
  saveAccounts();
}
function recordGameOver(room) {
  for (const p of room.players.values()) {
    if (p.statsRecorded) continue;
    const a = p.data;
    if (!a) continue;
    ensureData(a);
    a.gamesPlayed++;
    a.totalKills += p.kills || 0;
    if (room.wave > a.bestWave) a.bestWave = room.wave;
    p.statsRecorded = true;
    // 到達Waveに応じた報酬（ステージ/モード倍率込み）
    const mul = rewardMulOf(room);
    grantReward(p.id, a, Math.round(room.wave * 5 * mul), Math.round(room.wave * 10 * mul), `Wave ${room.wave} 到達`);
  }
  saveAccounts();
}

const app = express();
app.use(express.static(__dirname + '/public'));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } }); // Apps Script等の別オリジン画面からも接続可
const PORT = process.env.PORT || 3000;

// ===== 共通マップ定義（クライアントと一致させること）=====
const PATH = [[-32, -14], [18, -14], [18, 2], [-18, 2], [-18, 16], [34, 16]];
const TILE = 4;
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
  return null; // ゴール
}
function onPath(x, z) {
  for (const s of MAP.segs) {
    // 点と線分の距離
    const vx = s.b[0] - s.a[0], vz = s.b[1] - s.a[1];
    const wx = x - s.a[0], wz = z - s.a[1];
    const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz || 1)));
    const dx = x - (s.a[0] + vx * t), dz = z - (s.a[1] + vz * t);
    if (Math.hypot(dx, dz) < 3.2) return true;
  }
  return false;
}

const UNITS = {
  bolt:  { name: 'ヴェクター', cost: 100, range: 11, dmg: 11, rate: 0.45 },
  boom:  { name: 'バスター', cost: 220, range: 12, dmg: 9, rate: 0.7, splash: 5 },
  frost: { name: 'クリオ', cost: 380, range: 17, dmg: 42, rate: 1.15, slow: 0.45, slowDur: 1.1 },
};
const PLAYER_COLORS = ['#ff5252', '#42a5f5', '#66bb6a', '#ffa726', '#ab47bc', '#26c6da', '#ef9a9a', '#a5d6a7'];

// ===== 部屋 =====
const rooms = new Map();
function newRoom(code, stage, mode) {
  const r = {
    code, players: new Map(), towers: new Map(), enemies: new Map(),
    stage: STAGE_DEFS[stage] ? stage : 'meadow',
    mode: MODE_DEFS[mode] ? mode : 'normal',
    disconnected: new Map(), // 再接続復帰用: key -> {oldId, money, kills, color, skin, statsRecorded, leftAt}
    wave: 0, lives: 20, waveActive: false, spawnQueue: [], spawnTimer: 0, speed: 1, waveTotal: 0,
    nextEnemyId: 1, nextTowerId: 1, gameOver: false, seq: 0,
  };
  rooms.set(code, r); return r;
}
// 切断/退出した人のお金・killsを部屋に残しておく（再joinで引き継ぐ）
function stashPlayer(room, p) {
  if (!room || !p) return;
  const key = p.account ? 'acc:' + p.account : 'guest:' + p.name;
  room.disconnected.set(key, {
    oldId: p.id, money: p.money, kills: p.kills || 0, color: p.color,
    skin: p.skin || 'skin_default', statsRecorded: !!p.statsRecorded, leftAt: Date.now(),
  });
}
function makeEnemy(room, kind) {
  const w = room.wave;
  let base = 26 * Math.pow(1.24, w - 1) + w * 8;
  base *= stageDefOf(room).hpMul; // ステージHP倍率
  if (room.mode === 'endless' && w > 10) base *= Math.pow(1.07, w - 10); // エンドレスはWave11以降さらに硬くなる
  const mul = rewardMulOf(room); // ステージ×モード報酬倍率
  const e = { id: room.nextEnemyId++, kind, dist: 0, slowUntil: 0, slowFactor: 1 };
  if (kind === 'fast') { e.hp = e.maxHp = base * 0.55; e.speed = 7.5; e.r = 0.8; e.reward = Math.round(7 * mul); }
  else if (kind === 'tank') { e.hp = e.maxHp = base * 4.2; e.speed = 2.4; e.r = 1.3; e.reward = Math.round(22 * mul); }
  else if (kind === 'boss') {
    // ボスラッシュは序盤からボスが出るので、序盤だけ少し柔らかくする
    const bossMul = room.mode === 'bossrush' ? Math.min(1, 0.45 + w * 0.05) : 1;
    e.hp = e.maxHp = base * 22 * bossMul; e.speed = 1.9; e.r = 1.8; e.reward = Math.round(250 * mul);
  }
  else { e.hp = e.maxHp = base; e.speed = 4; e.r = 1; e.reward = Math.round(9 * mul); }
  const p = posAt(0); e.x = p.x; e.z = p.z; e.ang = p.ang;
  return e;
}
function waveComp(wave, mode) {
  const q = [];
  if (mode === 'bossrush') {
    // 毎Waveボス＋取り巻き。ボスはWaveが進むと増える
    const escorts = 4 + wave * 2;
    for (let i = 0; i < escorts; i++) {
      if (wave >= 3 && i % 6 === 5) q.push('fast');
      else if (wave >= 5 && i % 8 === 7) q.push('tank');
      else q.push('normal');
    }
    const bosses = 1 + Math.floor((wave - 1) / 5);
    for (let i = 0; i < bosses; i++) q.push('boss');
  } else {
    const n = 6 + wave * 2;
    for (let i = 0; i < n; i++) {
      if (wave >= 3 && i % 6 === 5) q.push('fast');
      else if (wave >= 5 && i % 8 === 7) q.push('tank');
      else q.push('normal');
    }
    if (wave % 10 === 0) q.push('boss');
  }
  const count = k => q.filter(x => x === k).length;
  return { queue: q, normal: count('normal'), fast: count('fast'), tank: count('tank'), boss: count('boss'), total: q.length };
}
function startWave(room) {
  if (room.waveActive || room.gameOver) return;
  if (!room.countedPlay) { // 1ゲームにつき1回だけプレイ/協力クエストに数える
    room.countedPlay = true;
    for (const p of room.players.values()) {
      if (!p.data) continue;
      ensureData(p.data);
      p.data.questStats.games++; p.data.daily.games++; p.data.weekly.games++;
      if (room.players.size > 1) p.data.questStats.coop++;
    }
    markDirty();
  }
  room.wave++; room.waveActive = true;
  const comp = waveComp(room.wave, room.mode), q = comp.queue;
  const isBoss = comp.boss > 0;
  room.spawnQueue = q; room.spawnTimer = 0; room.waveTotal = comp.total;
  io.to(room.code).emit('notice', isBoss ? `🚨 WARNING ― Wave ${room.wave} ヴォイド・タイタン接近` : `⚔️ Wave ${room.wave} 迎撃開始`);
  if (isBoss) io.to(room.code).emit('bossWave', { wave: room.wave });
}

// ===== ゲーム進行（20tick/秒）=====
const TICK = 1 / 20;
function tickRoom(room) {
    if (room.players.size === 0) return;
    // スポーン
    if (room.spawnQueue.length) {
      room.spawnTimer -= TICK;
      if (room.spawnTimer <= 0) {
        const e = makeEnemy(room, room.spawnQueue.shift());
        room.enemies.set(e.id, e); room.spawnTimer = 0.8;
      }
    }
    const now = Date.now() / 1000;
    // 敵移動
    for (const e of [...room.enemies.values()]) {
      const sp = e.speed * (now < e.slowUntil ? e.slowFactor : 1);
      e.dist += sp * TICK;
      const p = posAt(e.dist);
      if (!p) {
        room.enemies.delete(e.id);
        const dmg = (e.kind === 'boss' ? 5 : 1);
        room.lives -= dmg;
        io.to(room.code).emit('leak', { dmg, lives: Math.max(0, room.lives), kind: e.kind });
        if (room.lives <= 0 && !room.gameOver) {
          room.lives = 0; room.gameOver = true;
          recordGameOver(room);
          io.to(room.code).emit('gameOver', { wave: room.wave });
        }
      } else { e.x = p.x; e.z = p.z; e.ang = p.ang; }
    }
    // タワー攻撃
    for (const t of room.towers.values()) {
      t.cool -= TICK;
      let best = null, bestDist = -1;
      for (const e of room.enemies.values()) {
        if (Math.hypot(e.x - t.x, e.z - t.z) <= t.range && e.dist > bestDist) { best = e; bestDist = e.dist; }
      }
      t.targetId = best ? best.id : null;
      if (best && t.cool <= 0) {
        t.cool = t.rate;
        const targets = [best];
        if (t.splash) for (const e of room.enemies.values())
          if (e !== best && Math.hypot(e.x - best.x, e.z - best.z) <= t.splash) targets.push(e);
        for (const e of targets) {
          e.hp -= t.dmg;
          if (t.slow) { e.slowUntil = now + t.slowDur; e.slowFactor = t.slow; }
          if (e.hp <= 0 && room.enemies.has(e.id)) {
            room.enemies.delete(e.id);
            // 報酬は置いた人のもの。協力でも自分のタワーが稼ぐ
            const owner = room.players.get(t.owner);
            if (owner) {
              owner.money += e.reward; owner.kills = (owner.kills || 0) + 1;
              if (owner.data) {
                ensureData(owner.data);
                owner.data.questStats.kills++; owner.data.daily.kills++; owner.data.weekly.kills++; markDirty();
                const mul = rewardMulOf(room);
                if (e.kind === 'boss') grantReward(owner.id, owner.data, Math.round(100 * mul), Math.round(50 * mul), 'ヴォイド・タイタン撃破');
                else if (e.kind === 'tank') grantReward(owner.id, owner.data, Math.round(5 * mul), Math.round(2 * mul), 'ジャガーノート撃破');
              }
            }
            io.to(t.owner).emit('killReward', { reward: e.reward, x: e.x, z: e.z, kind: e.kind });
          }
        }
        io.to(room.code).emit('shot', { towerId: t.id, type: t.type, unitId: t.unitId, enemyId: best.id, x: best.x, z: best.z, splash: t.splash || 0, slow: !!t.slow });
      }
    }
    // ウェーブ終了
    if (room.waveActive && room.spawnQueue.length === 0 && room.enemies.size === 0 && !room.gameOver) {
      room.waveActive = false;
      recordWaveCleared(room, room.wave);
      const coopMul = coopMulOf(room);
      const bonus = Math.round((30 + room.wave * 5) * rewardMulOf(room) * coopMul);
      for (const p of room.players.values()) p.money += bonus;
      const coopText = room.players.size > 1 ? `（協力ボーナス +${(room.players.size - 1) * 25}%）` : '';
      io.to(room.code).emit('notice', `🏆 Wave ${room.wave} 殲滅完了 ― 全員にボーナス ${bonus}${coopText}`);
      io.to(room.code).emit('waveClear', { wave: room.wave, bonus, coopMul, players: room.players.size, stage: room.stage, mode: room.mode });
    }
}
setInterval(() => {
  for (const room of rooms.values()) {
    const steps = room.speed === 2 ? 2 : 1;
    for (let i = 0; i < steps; i++) tickRoom(room);
  }
}, 1000 * TICK);

// ===== 3Dロビー（リアルタイム同期）=====
const lobbyPlayers = new Map(); // socket.id -> {id,name,color,skin,x,y,z,ry,lastMoveAt}
function removeFromLobby(socket) {
  if (lobbyPlayers.delete(socket.id)) socket.leave('LOBBY');
  socket.data.inLobby = false;
}
// ロビー状態配信（約12.5回/秒）
setInterval(() => {
  if (lobbyPlayers.size === 0) return;
  io.to('LOBBY').emit('lobby_state', {
    players: [...lobbyPlayers.values()].map(p => ({ id: p.id, name: p.name, color: p.color, skin: p.skin, x: p.x, y: p.y, z: p.z, ry: p.ry })),
  });
}, 80);

// スナップショット配信（15回/秒）
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.players.size === 0) continue;
    io.to(room.code).emit('state', snapshot(room));
  }
}, 1000 / 15);
function snapshot(room) {
  return {
    wave: room.wave, lives: room.lives, waveActive: room.waveActive, gameOver: room.gameOver, speed: room.speed, waveTotal: room.waveTotal,
    stage: room.stage, mode: room.mode, stageName: stageDefOf(room).name, modeName: modeDefOf(room).name,
    nextWave: (()=>{const c=waveComp(room.wave+1, room.mode); return {wave:room.wave+1,normal:c.normal,fast:c.fast,tank:c.tank,boss:c.boss,total:c.total};})(),
    enemiesLeft: room.enemies.size + room.spawnQueue.length,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, skin: p.skin || 'skin_default', money: p.money, kills: p.kills || 0, isAccount: !!p.account, x: p.x, y: p.y, z: p.z, ry: p.ry })),
    towers: [...room.towers.values()].map(t => ({ id: t.id, owner: t.owner, type: t.type, unitId: t.unitId, name: t.name, color: t.color, rarity: t.rarity, cost: t.cost, x: t.x, z: t.z, lv: t.lv, evo: t.evo || 0, range: t.range, dmg: Math.round(t.dmg), spent: t.spent, targetId: t.targetId })),
    enemies: [...room.enemies.values()].map(e => ({ id: e.id, kind: e.kind, x: e.x, z: e.z, ang: e.ang, hp: e.hp, maxHp: e.maxHp, r: e.r })),
  };
}

// ===== 接続 =====
io.on('connection', (socket) => {
  socket.emit('catalog', catalogPayload());
  function myData() {
    if (socket.data.accountKey && accounts[socket.data.accountKey]) return accounts[socket.data.accountKey];
    if (!socket.data.guestData) socket.data.guestData = newGuestData();
    return socket.data.guestData;
  }
  // ゲスト開始（セッション内だけ通貨・ユニットを持つ）
  socket.on('guest_init', (data, ack) => {
    if (typeof data === 'function') ack = data;
    socket.data.accountKey = null;
    if (!socket.data.guestData) socket.data.guestData = newGuestData();
    const bonus = applyLoginBonus(socket.data.guestData);
    if (typeof ack === 'function') ack({ ok: true, profile: publicProfile(socket.data.guestData), loginBonus: bonus, catalog: catalogPayload() });
  });
  socket.on('profile_get', (data, ack) => {
    if (typeof data === 'function') ack = data;
    if (typeof ack === 'function') ack({ ok: true, profile: publicProfile(myData()), catalog: catalogPayload() });
  });
  // ガチャ（課金なし・ゲーム内コインのみ。天井30回でレジェンダリー確定）
  socket.on('gacha_pull', ({ count }, ack) => {
    if (typeof ack !== 'function') return;
    const a = myData(); ensureData(a);
    const n = count === 10 ? 10 : 1;
    const cost = n === 10 ? GACHA.tenCost : GACHA.cost;
    if (a.coins < cost) return ack({ ok: false, error: 'コイン不足（Waveクリアやクエストで補給せよ）', profile: publicProfile(a) });
    a.coins -= cost;
    const pool = Object.keys(UNIT_DEFS).filter(id => UNIT_DEFS[id].rarity !== 'N');
    const results = [];
    for (let i = 0; i < n; i++) {
      a.pity++; a.totalGacha++; a.questStats.gacha++; a.daily.gacha++; a.weekly.gacha++;
      let rarity;
      if (a.pity >= GACHA.pityAt) rarity = 'L';
      else { const r = Math.random() * 100; rarity = r < GACHA.rates.L ? 'L' : (r < GACHA.rates.L + GACHA.rates.E ? 'E' : 'R'); }
      if (rarity === 'L') a.pity = 0;
      const cands = pool.filter(id => UNIT_DEFS[id].rarity === rarity);
      const unitId = cands[Math.floor(Math.random() * cands.length)];
      const isNew = !a.units[unitId];
      let shards = 0;
      if (isNew) a.units[unitId] = { lv: 1, count: 1, evo: 0 };
      else { a.units[unitId].count++; shards = GACHA.dupShards[rarity]; a.shards += shards; }
      results.push({ unitId, rarity, isNew, shards });
    }
    a.xp += 5 * n;
    saveAccounts();
    ack({ ok: true, results, profile: publicProfile(a) });
  });
  // ユニット強化（欠片＋コイン消費、最大Lv10。攻撃力が上がる）
  socket.on('unit_upgrade', ({ unitId }, ack) => {
    if (typeof ack !== 'function') return;
    const a = myData(); ensureData(a);
    const u = a.units[unitId];
    if (!u || !UNIT_DEFS[unitId]) return ack({ ok: false, error: 'そのユニットは未所持だ' });
    if (u.lv >= 10) return ack({ ok: false, error: '最大レベルに到達している' });
    const shardCost = 5 * u.lv, coinCost = 30 * u.lv;
    if (a.shards < shardCost) return ack({ ok: false, error: `欠片が足りない（必要 ${shardCost}）ガチャの被りで入手できる`, profile: publicProfile(a) });
    if (a.coins < coinCost) return ack({ ok: false, error: `コインが足りない（必要 ${coinCost}）`, profile: publicProfile(a) });
    a.shards -= shardCost; a.coins -= coinCost; u.lv++;
    saveAccounts();
    ack({ ok: true, profile: publicProfile(a) });
  });
  // ユニット進化（Lv10到達＋欠片。evoごとに配置時dmg+35%、上限2）
  socket.on('unit_evolve', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const unitId = payload && payload.unitId;
    const a = myData(); ensureData(a);
    const u = a.units[unitId];
    if (!u || !UNIT_DEFS[unitId]) return ack({ ok: false, error: 'そのユニットは未所持だ', profile: publicProfile(a) });
    const evo = u.evo || 0;
    if (evo >= EVOLUTION.maxEvo) return ack({ ok: false, error: '最大進化に到達している', profile: publicProfile(a) });
    if (u.lv < EVOLUTION.requiredLv) return ack({ ok: false, error: `進化にはLv${EVOLUTION.requiredLv}が必要だ（現在Lv${u.lv}）`, profile: publicProfile(a) });
    const shardCost = EVOLUTION.costs[evo];
    if (a.shards < shardCost) return ack({ ok: false, error: `欠片が足りない（必要 ${shardCost}）ガチャの被りで入手できる`, profile: publicProfile(a) });
    a.shards -= shardCost; u.evo = evo + 1;
    saveAccounts();
    ack({ ok: true, unitId, evo: u.evo, profile: publicProfile(a) });
  });
  // スキン購入（コインのみ・課金なし。買ったらそのまま装備）
  socket.on('skin_buy', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const skinId = payload && payload.skinId;
    const a = myData(); ensureData(a);
    const def = SKIN_DEFS.find(s => s.id === skinId);
    if (!def) return ack({ ok: false, error: 'そのスキンは存在しない', profile: publicProfile(a) });
    if (a.skinsOwned.includes(skinId)) return ack({ ok: false, error: 'すでに所持している', profile: publicProfile(a) });
    if (a.coins < def.price) return ack({ ok: false, error: `コインが足りない（必要 ${def.price}）`, profile: publicProfile(a) });
    a.coins -= def.price; a.skinsOwned.push(skinId); a.skin = skinId;
    const lp = lobbyPlayers.get(socket.id); if (lp) lp.skin = skinId;
    const room = rooms.get(socket.data.roomCode);
    const rp = room && room.players.get(socket.id); if (rp) rp.skin = skinId;
    saveAccounts();
    ack({ ok: true, skin: skinId, profile: publicProfile(a) });
  });
  // スキン装備（所持しているものだけ）
  socket.on('skin_set', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const skinId = payload && payload.skinId;
    const a = myData(); ensureData(a);
    if (!SKIN_DEFS.some(s => s.id === skinId)) return ack({ ok: false, error: 'そのスキンは存在しない', profile: publicProfile(a) });
    if (!a.skinsOwned.includes(skinId)) return ack({ ok: false, error: '未所持のスキンだ', profile: publicProfile(a) });
    a.skin = skinId;
    const lp = lobbyPlayers.get(socket.id); if (lp) lp.skin = skinId;
    const room = rooms.get(socket.data.roomCode);
    const rp = room && room.players.get(socket.id); if (rp) rp.skin = skinId;
    saveAccounts();
    ack({ ok: true, skin: skinId, profile: publicProfile(a) });
  });
  // 編成（所持ユニットから1〜4体）
  socket.on('loadout_set', ({ loadout }, ack) => {
    if (typeof ack !== 'function') return;
    const a = myData(); ensureData(a);
    if (!Array.isArray(loadout)) return ack({ ok: false, error: '編成がおかしい' });
    const clean = [...new Set(loadout)].filter(id => UNIT_DEFS[id] && a.units[id]).slice(0, 4);
    if (!clean.length) return ack({ ok: false, error: '最低1体の編成が必要だ' });
    a.loadout = clean; saveAccounts();
    ack({ ok: true, profile: publicProfile(a) });
  });
  // クエスト / 実績の報酬受取
  socket.on('quest_claim', ({ id }, ack) => {
    if (typeof ack !== 'function') return;
    const a = myData(); ensureData(a);
    const q = QUEST_DEFS.find(x => x.id === id);
    const ach = ACH_DEFS.find(x => x.id === id);
    if (q) {
      const claimed = q.daily ? a.claimedQuests[id] === todayJST()
        : q.weekly ? a.claimedQuests[id] === weekKeyJST()
        : !!a.claimedQuests[id];
      if (claimed) return ack({ ok: false, error: '受取済みだ' });
      if (statValue(a, q.stat) < q.target) return ack({ ok: false, error: '未達成だ' });
      a.claimedQuests[id] = q.daily ? todayJST() : q.weekly ? weekKeyJST() : true;
      a.coins += q.coins; a.xp += q.xp; saveAccounts();
      return ack({ ok: true, coins: q.coins, xp: q.xp, profile: publicProfile(a) });
    }
    if (ach) {
      if (a.claimedAch[id]) return ack({ ok: false, error: '受取済みだ' });
      if (statValue(a, ach.stat) < ach.target) return ack({ ok: false, error: '未達成だ' });
      a.claimedAch[id] = true; a.coins += ach.coins; saveAccounts();
      return ack({ ok: true, coins: ach.coins, xp: 0, profile: publicProfile(a) });
    }
    ack({ ok: false, error: 'クエストが見つからない' });
  });
  // ロビーに戻る（部屋から退出。タワーは残る）
  socket.on('leave', (data, ack) => {
    if (typeof data === 'function') ack = data;
    const room = rooms.get(socket.data.roomCode);
    if (room) {
      const p = room.players.get(socket.id);
      if (p) stashPlayer(room, p); // 同じ部屋に戻ったらお金・kills・タワーを引き継ぐ
      room.players.delete(socket.id);
      socket.leave(room.code);
      if (p) io.to(room.code).emit('notice', `↩️ ${p.name} がロビーへ帰還`);
      if (room.players.size === 0) rooms.delete(room.code);
    }
    socket.data.roomCode = null;
    if (typeof ack === 'function') ack({ ok: true, profile: publicProfile(myData()) });
  });

  // 新規登録: ack で {ok, token, profile} か {ok:false, error} を返す
  socket.on('auth_register', ({ username, password }, ack) => {
    if (typeof ack !== 'function') return;
    username = String(username || '').trim();
    if (!validUsername(username)) return ack({ ok: false, error: 'ユーザー名は英数字と_で3〜16文字だ' });
    if (String(password || '').length < 4) return ack({ ok: false, error: 'パスワードは4文字以上だ' });
    const key = username.toLowerCase();
    if (accounts[key]) return ack({ ok: false, error: 'そのユーザー名はもう使われてる' });
    const salt = crypto.randomBytes(16).toString('hex');
    accounts[key] = ensureData({
      name: username, salt, hash: hashPw(password, salt), tokenHash: null,
      bestWave: 0, gamesPlayed: 0, totalKills: 0, totalWavesCleared: 0, createdAt: Date.now(),
    });
    const token = issueToken(accounts[key]);
    socket.data.accountKey = key;
    const loginBonus = applyLoginBonus(accounts[key]); saveAccounts();
    ack({ ok: true, token, profile: publicProfile(accounts[key]), loginBonus, catalog: catalogPayload() });
  });

  // ログイン
  socket.on('auth_login', ({ username, password }, ack) => {
    if (typeof ack !== 'function') return;
    const acc = accounts[String(username || '').trim().toLowerCase()];
    if (!acc) return ack({ ok: false, error: 'アカウントが見つからない' });
    const h = hashPw(password || '', acc.salt);
    if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(acc.hash, 'hex')))
      return ack({ ok: false, error: 'パスワードが違う' });
    const token = issueToken(acc);
    socket.data.accountKey = acc.name.toLowerCase();
    const loginBonus = applyLoginBonus(acc); saveAccounts();
    ack({ ok: true, token, profile: publicProfile(acc), loginBonus, catalog: catalogPayload() });
  });

  // トークンで自動ログイン（端末に保存されたトークン）
  socket.on('auth_token', ({ token }, ack) => {
    if (typeof ack !== 'function') return;
    const acc = findByToken(token);
    if (!acc) return ack({ ok: false, error: '再ログインが必要だ' });
    socket.data.accountKey = acc.name.toLowerCase();
    const loginBonus = applyLoginBonus(acc); saveAccounts();
    ack({ ok: true, profile: publicProfile(acc), loginBonus, catalog: catalogPayload() });
  });

  // ランキング（最高Wave順トップ10）
  socket.on('leaderboard', (data, ack) => {
    if (typeof data === 'function') ack = data;
    if (typeof ack !== 'function') return;
    const list = Object.values(accounts).map(publicProfile)
      .sort((a, b) => b.bestWave - a.bestWave || b.totalKills - a.totalKills).slice(0, 10);
    ack({ ok: true, list });
  });

  // ===== 3Dロビー =====
  socket.on('lobby_join', (payload, ack) => {
    const { name, token } = payload || {};
    const acc = findByToken(token);
    if (acc) socket.data.accountKey = acc.name.toLowerCase();
    const data = acc || (socket.data.guestData || (socket.data.guestData = newGuestData()));
    ensureData(data);
    const existing = lobbyPlayers.get(socket.id);
    const ang = (lobbyPlayers.size % 8) * (Math.PI / 4);
    const p = existing || {
      id: socket.id,
      color: PLAYER_COLORS[lobbyPlayers.size % PLAYER_COLORS.length],
      x: Math.round(Math.cos(ang) * 6 * 10) / 10, y: 0, z: Math.round(Math.sin(ang) * 6 * 10) / 10, ry: 0,
      lastMoveAt: Date.now(),
    };
    p.name = acc ? acc.name : String(name || 'ゲスト').slice(0, 12);
    p.skin = data.skin || 'skin_default';
    lobbyPlayers.set(socket.id, p);
    socket.join('LOBBY'); socket.data.inLobby = true;
    if (typeof ack === 'function') ack({
      ok: true, you: socket.id,
      player: { id: p.id, name: p.name, color: p.color, skin: p.skin, x: p.x, y: p.y, z: p.z, ry: p.ry },
      profile: publicProfile(data), catalog: catalogPayload(),
    });
  });
  // ロビー移動（速度チェック＋範囲クランプ付き）
  socket.on('lobby_move', (payload) => {
    const p = lobbyPlayers.get(socket.id); if (!p) return;
    const { x, y, z, ry } = payload || {};
    const now = Date.now();
    const dt = Math.min(0.25, Math.max(0.01, (now - p.lastMoveAt) / 1000));
    p.lastMoveAt = now;
    const nx = Number(x), nz = Number(z);
    if (!isFinite(nx) || !isFinite(nz)) return;
    const maxDist = 16 * dt + 1.5;
    const d = Math.hypot(nx - p.x, nz - p.z);
    if (d > maxDist) {
      const t = maxDist / d;
      p.x = p.x + (nx - p.x) * t; p.z = p.z + (nz - p.z) * t;
    } else { p.x = nx; p.z = nz; }
    p.x = Math.max(-30, Math.min(30, p.x));
    p.z = Math.max(-30, Math.min(30, p.z));
    p.y = Math.max(0, Math.min(12, Number(y) || 0));
    p.ry = Number(ry) || 0;
  });
  socket.on('lobby_chat', (payload) => {
    const p = lobbyPlayers.get(socket.id); if (!p) return;
    const msg = String((payload && payload.text) || '').trim().slice(0, 120);
    if (!msg) return;
    io.to('LOBBY').emit('lobby_chat', { id: p.id, name: p.name, color: p.color, text: msg });
  });
  socket.on('lobby_leave', (data, ack) => {
    if (typeof data === 'function') ack = data;
    removeFromLobby(socket);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('join', (payload) => {
    const { name, room: codeArg, token, stage: stageArg, mode: modeArg } = payload || {};
    let code = codeArg;
    code = String(code || 'main').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'MAIN';
    removeFromLobby(socket); // ゲームに入ったらロビーからは外れる
    const acc = findByToken(token);
    if (acc) socket.data.accountKey = acc.name.toLowerCase();
    const data = acc || (socket.data.guestData || (socket.data.guestData = newGuestData()));
    ensureData(data);
    const playerName = acc ? acc.name : String(name || 'ゲスト').slice(0, 12);
    // ステージ/モードの検証（未解放・不正はネオンシティ外郭/ノーマルへフォールバック）
    let stage = 'meadow', mode = 'normal', fallbackNotice = '';
    if (stageArg !== undefined && stageArg !== null && stageArg !== '') {
      if (!STAGE_DEFS[stageArg]) fallbackNotice = '⚠️ そのステージは存在しない。「ネオンシティ外郭」で開始する';
      else if (STAGE_DEFS[stageArg].unlock && !data.clearedStages.includes(STAGE_DEFS[stageArg].unlock))
        fallbackNotice = `⚠️ 「${STAGE_DEFS[stageArg].name}」は未解放。「ネオンシティ外郭」で開始する（「${STAGE_DEFS[STAGE_DEFS[stageArg].unlock].name}」でWave10クリアで解放）`;
      else stage = stageArg;
    }
    if (modeArg !== undefined && modeArg !== null && modeArg !== '') {
      if (!MODE_DEFS[modeArg]) fallbackNotice = fallbackNotice || '⚠️ そのモードは存在しない。「ノーマル」で開始する';
      else mode = modeArg;
    }
    let room = rooms.get(code);
    const isNewRoom = !room || room.players.size === 0;
    if (!room) room = newRoom(code, stage, mode);
    else if (room.players.size === 0) { room.stage = stage; room.mode = mode; }
    // 既存の部屋は部屋のステージ/モードが優先（友達の部屋に合流する形）
    // 再接続復帰: 同じアカウント（またはゲスト名）の残りデータがあれば引き継ぐ
    const stashKey = acc ? 'acc:' + acc.name.toLowerCase() : 'guest:' + playerName;
    let restored = null;
    const stillHere = acc ? [...room.players.values()].find(p => p.account === acc.name.toLowerCase() && p.id !== socket.id) : null;
    if (stillHere) { // 切断処理前に再接続してきた場合
      restored = { oldId: stillHere.id, money: stillHere.money, kills: stillHere.kills || 0, color: stillHere.color, skin: stillHere.skin, statsRecorded: !!stillHere.statsRecorded };
      room.players.delete(stillHere.id);
    } else if (room.disconnected.has(stashKey)) {
      const s = room.disconnected.get(stashKey);
      if (Date.now() - s.leftAt < 30 * 60 * 1000) restored = s;
      room.disconnected.delete(stashKey);
    }
    if (restored) for (const t of room.towers.values()) if (t.owner === restored.oldId) t.owner = socket.id;
    const player = {
      id: socket.id,
      name: playerName,
      account: acc ? acc.name.toLowerCase() : null,
      data, loadout: [...data.loadout],
      profile: publicProfile(data),
      kills: restored ? restored.kills : 0,
      statsRecorded: restored ? restored.statsRecorded : false,
      x: 0, y: 0, z: 20, ry: 0, lastMoveAt: Date.now(),
      skin: data.skin || 'skin_default',
      color: restored && restored.color ? restored.color : PLAYER_COLORS[room.players.size % PLAYER_COLORS.length],
      money: restored ? restored.money : 250,
    };
    room.players.set(socket.id, player);
    socket.join(code); socket.data.roomCode = code;
    const shopUnits = {};
    for (const id of player.loadout) shopUnits[id] = { ...UNIT_DEFS[id], unitLv: (data.units[id] || {}).lv || 1, evo: (data.units[id] || {}).evo || 0 };
    socket.emit('joined', {
      you: player.id, code, units: shopUnits, loadout: player.loadout, path: PATH, profile: player.profile,
      stage: room.stage, mode: room.mode, stageName: stageDefOf(room).name, modeName: modeDefOf(room).name,
      reconnected: !!restored,
    });
    if (fallbackNotice && isNewRoom) socket.emit('notice', fallbackNotice);
    else if (!isNewRoom && ((stageArg && stageArg !== room.stage) || (modeArg && modeArg !== room.mode)))
      socket.emit('notice', `ℹ️ この部屋は「${stageDefOf(room).name} / ${modeDefOf(room).name}」だ`);
    io.to(code).emit('notice', restored
      ? `🔄 ${player.name} が戦線に復帰（${room.players.size}人）`
      : `⚔️ ${player.name} が参戦（${room.players.size}人）`);
  });

  function myRoom() { return rooms.get(socket.data.roomCode); }

  // アバター移動（速度チェック付き：テレポート的なズルを弾く）
  socket.on('move', ({ x, y, z, ry }) => {
    const room = myRoom(); if (!room) return;
    const p = room.players.get(socket.id); if (!p) return;
    const now = Date.now();
    const dt = Math.min(0.25, Math.max(0.01, (now - p.lastMoveAt) / 1000)); // 送信間隔は50ms想定。間が空いてもワープ量は増やさない
    p.lastMoveAt = now;
    const nx = Number(x), nz = Number(z);
    if (!isFinite(nx) || !isFinite(nz)) return;
    const maxDist = 16 * dt + 1.5; // 移動速度16/秒 + 誤差
    const d = Math.hypot(nx - p.x, nz - p.z);
    if (d > maxDist) {
      const t = maxDist / d;
      p.x = p.x + (nx - p.x) * t; p.z = p.z + (nz - p.z) * t;
    } else { p.x = nx; p.z = nz; }
    p.x = Math.max(-36, Math.min(36, p.x));
    p.z = Math.max(-21, Math.min(21, p.z));
    p.y = Math.max(0, Math.min(12, Number(y) || 0));
    p.ry = Number(ry) || 0;
  });

  // チャット（部屋内のみ）
  socket.on('chat', ({ text }) => {
    const room = myRoom(); if (!room) return;
    const p = room.players.get(socket.id); if (!p) return;
    const msg = String(text || '').trim().slice(0, 120);
    if (!msg) return;
    io.to(room.code).emit('chat', { name: p.name, color: p.color, text: msg });
  });

  socket.on('place', ({ type, x, z }) => {
    const room = myRoom(); if (!room || room.gameOver) return;
    const p = room.players.get(socket.id); const u = UNIT_DEFS[type]; if (!p || !u) return;
    if (!p.loadout.includes(type)) return socket.emit('notice', '❌ 未編成のユニットだ（ロビーで編成せよ）');
    const gx = Math.round(x / TILE) * TILE, gz = Math.round(z / TILE) * TILE;
    if (Math.abs(gx) > 34 || Math.abs(gz) > 20) return socket.emit('notice', '❌ マップの外');
    if (onPath(gx, gz)) return socket.emit('notice', '❌ 道には置けない');
    for (const t of room.towers.values()) if (t.x === gx && t.z === gz) return socket.emit('notice', '❌ そこにはもういる');
    if (p.money < u.cost) return socket.emit('notice', '❌ お金が足りない');
    p.money -= u.cost;
    const unitLv = (p.data && p.data.units[type] && p.data.units[type].lv) || 1;
    const evo = (p.data && p.data.units[type] && p.data.units[type].evo) || 0;
    const t = { id: room.nextTowerId++, owner: socket.id, type: u.base, unitId: type, name: u.name, color: u.color, rarity: u.rarity, cost: u.cost,
      x: gx, z: gz, lv: 1, evo, dmg: u.dmg * (1 + 0.12 * (unitLv - 1)) * (1 + EVOLUTION.dmgBonusPerEvo * evo), range: u.range + 0.15 * (unitLv - 1),
      rate: u.rate, splash: u.splash || 0, slow: u.slow || 0, slowDur: u.slowDur || 0, cool: 0, spent: u.cost, targetId: null };
    room.towers.set(t.id, t);
    io.to(room.code).emit('placed', { towerId: t.id, type: t.type, unitId: t.unitId, x: gx, z: gz, owner: socket.id, evo });
  });

  socket.on('upgrade', ({ towerId }) => {
    const room = myRoom(); if (!room) return;
    const p = room.players.get(socket.id); const t = room.towers.get(towerId);
    if (!p || !t || t.owner !== socket.id || t.lv >= 5) return;
    const cost = Math.floor((t.cost || 100) * 0.8 * t.lv);
    if (p.money < cost) return socket.emit('notice', '❌ お金が足りない');
    p.money -= cost; t.spent += cost; t.lv++; t.dmg *= 1.55; t.range += 0.7;
    io.to(room.code).emit('upgraded', { towerId: t.id, lv: t.lv, x: t.x, z: t.z, owner: socket.id });
  });

  socket.on('sell', ({ towerId }) => {
    const room = myRoom(); if (!room) return;
    const p = room.players.get(socket.id); const t = room.towers.get(towerId);
    if (!p || !t || t.owner !== socket.id) return;
    const refund = Math.floor(t.spent * 0.7);
    p.money += refund; room.towers.delete(towerId);
    socket.emit('sold', { towerId, refund, x: t.x, z: t.z });
  });

  socket.on('startWave', () => { const r = myRoom(); if (r) startWave(r); });

  socket.on('setSpeed', ({ speed }) => {
    const room = myRoom(); if (!room) return;
    room.speed = speed === 2 ? 2 : 1;
    io.to(room.code).emit('notice', room.speed === 2 ? '⏩ 2倍速モード' : '▶ 等速モード');
  });

  socket.on('restart', () => {
    const room = myRoom(); if (!room) return;
    room.towers.clear(); room.enemies.clear(); room.spawnQueue = []; room.disconnected.clear();
    room.wave = 0; room.lives = 20; room.waveActive = false; room.gameOver = false; room.speed = 1; room.waveTotal = 0; room.countedPlay = false;
    for (const p of room.players.values()) { p.money = 250; p.kills = 0; p.statsRecorded = false; }
    io.to(room.code).emit('notice', '🔄 作戦リスタート');
  });

  socket.on('disconnect', () => {
    removeFromLobby(socket);
    const room = myRoom(); if (!room) return;
    const p = room.players.get(socket.id);
    if (p) stashPlayer(room, p); // 再接続したらお金・kills・タワーの所有を引き継ぐ
    room.players.delete(socket.id);
    // 抜けた人のタワーは残す（協力の成果を消さない）
    if (p) io.to(room.code).emit('notice', `↩️ ${p.name} が離脱`);
    if (room.players.size === 0) rooms.delete(room.code);
  });
});

// アカウント読み込み（DB）が終わってから受け付け開始。DBが無応答でも15秒で起動する
Promise.race([
  initAccountStore(),
  new Promise((resolve) => setTimeout(resolve, 15000)),
]).catch((e) => console.error('account init error', e))
  .finally(() => server.listen(PORT, () => console.log('NeonDefense server on port ' + PORT)));
