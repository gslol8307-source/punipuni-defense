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

const ADMIN_ID = String(process.env.ADMIN_ID || 'nubi2079').toLowerCase();
const XMAS_ACTIVE = process.env.XMAS_EVENT !== '0';

// ===== アカウント保存（DATABASE_URLがあればPostgres/Neon、無ければファイル）=====
const DATA_DIR = path.join(__dirname, 'data');
const ACC_FILE = path.join(DATA_DIR, 'accounts.json');
let accounts = {}; // idLower -> account data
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
  try {
    const entries = Object.entries(accounts);
    if (entries.length) {
      const values = [], params = [];
      entries.forEach(([key, data], i) => {
        values.push(`($${i * 2 + 1}, $${i * 2 + 2}::jsonb, now())`);
        params.push(key, JSON.stringify(data));
      });
      await pgPool.query(
        `INSERT INTO accounts (username, data, updated_at) VALUES ${values.join(',')}
         ON CONFLICT (username) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, params);
    }
    dbRetryNeeded = false;
  } catch (e) {
    console.error('account db save failed', e.message);
    dbRetryNeeded = true;
  } finally {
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
function persist(data) { if (data && !data.isGuest) markDirty(); }

// ===== データ定義（サーバーが正）=====
const RARITIES = {
  common:    { id: 'common',    label: 'Common',    name: 'コモン',       color: '#9e9e9e' },
  uncommon:  { id: 'uncommon',  label: 'Uncommon',  name: 'アンコモン',   color: '#66bb6a' },
  rare:      { id: 'rare',      label: 'Rare',      name: 'レア',         color: '#42a5f5' },
  epic:      { id: 'epic',      label: 'Epic',      name: 'エピック',     color: '#ab47bc' },
  legend:    { id: 'legend',    label: 'Legend',    name: 'レジェンド',   color: '#ffb300' },
  mythic:    { id: 'mythic',    label: 'Mythic',    name: 'ミシック',     color: '#ef5350' },
  godly:     { id: 'godly',     label: 'Godly',     name: 'ゴッドリー',   color: '#1565ff' },
  exclusive: { id: 'exclusive', label: 'Exclusive', name: 'エクスクルーシブ', color: '#ce93d8' },
  christmas: { id: 'christmas', label: 'Christmas', name: 'クリスマス',   color: '#e53935', color2: '#43a047' },
};
const RARITY_HP = { common: 150, uncommon: 260, rare: 420, epic: 680, legend: 1050, mythic: 1650, godly: 2700, exclusive: 950, christmas: 950 };
const DUP_SHARDS = { common: 2, uncommon: 5, rare: 10, epic: 20, legend: 40, mythic: 80, godly: 150, exclusive: 60, christmas: 60 };
// [id,name,rarity,role,atk,cost,range,rate,color,scale,desc,extra]
const UNIT_ROWS = [
  ['vector','ヴェクター','common','single',10,100,12,0.8,'#42a5f5',1,'バランス型の単体攻撃',{}],
  ['bolt','ボルト','common','single',12,120,11,0.7,'#ffee58',1,'速射の電撃ボルト',{}],
  ['pico','ピコ','common','farm',0,150,10,1,'#aed581',0.9,'Wave開始時にコイン+5',{farm:5}],
  ['snipe_jr','スナイプJr','common','single',18,180,20,1.4,'#90a4ae',1,'射程の長い狙撃',{}],
  ['guard','ガード','common','single',8,100,10,1,'#78909c',1.2,'HPの高い守護者',{hp:450}],
  ['stinger','スティンガー','uncommon','single',25,250,12,0.8,'#ffb300',1,'鋭い一撃を叩き込む',{}],
  ['blast','ブラスト','uncommon','aoe',18,200,12,1.1,'#ab47bc',1,'範囲爆撃で群れを薙ぐ',{aoe:4.5}],
  ['frosty','フロスティ','uncommon','slow',10,180,13,1,'#4dd0e1',1,'敵を冷やして減速させる',{slow:0.65,slowDur:1.2}],
  ['coinbot','コインボット','uncommon','farm',0,300,10,1,'#ffd54f',1,'Wave開始時にコイン+12',{farm:12}],
  ['ranger','レンジャー','uncommon','single',30,300,16,1,'#66bb6a',1,'中距離の安定火力',{}],
  ['phantom','ファントム','rare','single',55,500,13,0.7,'#00e5ff',1,'影から放つ高速連射',{}],
  ['nova','ノヴァ','rare','aoe',40,450,13,1.1,'#ff40a0',1,'超新星ブラスト',{aoe:5.5}],
  ['cryo','クライオ','rare','slow',35,400,15,1.1,'#26c6da',1,'凍結減速の高火力砲',{slow:0.55,slowDur:1.4}],
  ['quake','クエイク','epic','aoe',90,800,13,1.3,'#ef5350',1.1,'大地を揺らす広範囲砲撃',{aoe:6}],
  ['blizzard','ブリザード','epic','slow',70,700,16,1.1,'#80deea',1,'吹雪で敵群を鈍らせる',{aoe:4,slow:0.5,slowDur:1.6}],
  ['vault','ヴォールト','epic','farm',0,600,10,1,'#ffca28',1.1,'Wave開始時にコイン+30',{farm:30}],
  ['railgun_ace','レールガン・エース','legend','single',180,1200,18,1.2,'#ffd600',1,'超高速レールガンの一撃',{}],
  ['galaxia','ギャラクシア','legend','aoe',140,1100,15,1.2,'#aa00ff',1.1,'銀河級の衝撃波',{aoe:7}],
  ['arctica','アークティカ','legend','slow',120,1000,17,1.1,'#7c4dff',1,'絶対零度の範囲凍結',{aoe:4.5,slow:0.4,slowDur:1.8}],
  ['zero_kaiser','ゼロ・カイザー','mythic','single',350,2200,16,0.9,'#ff1744',1.1,'皇帝の連射で戦場を制圧',{}],
  ['void_reaper','ヴォイドリーパー','mythic','single',380,2400,14,1,'#651fff',1.1,'虚空の大鎌で刈り取る',{}],
  ['tempest','テンペスト','mythic','aoe',280,2100,15,1.2,'#00bfa5',1.1,'嵐の渦で敵群を粉砕',{aoe:6.5}],
  ['glacier','グレイシャー','mythic','slow',260,2000,17,1.2,'#40c4ff',1.2,'氷河の冷気で凍てつかせる',{aoe:5,slow:0.35,slowDur:2}],
  ['midas','ミダス','mythic','farm',0,1200,10,1,'#ffc400',1.1,'Wave開始時にコイン+80',{farm:80}],
  ['seraph','セラフ','mythic','single',400,2500,17,1.1,'#fff59d',1,'聖なる光の裁き',{}],
  ['nebula','ネビュラ','mythic','aoe',320,2300,16,1.3,'#7e57c2',1.1,'星雲爆発の範囲攻撃',{aoe:7}],
  ['aegis_prime','イージス・プライム','godly','single',800,4000,18,1.2,'#1565ff',1.3,'神の盾と矛を併せ持つ',{hp:3000}],
  ['chronos','クロノス','godly','aoe',650,3800,18,1.4,'#283593',1.2,'時を歪め敵を鈍らせる',{aoe:7,slow:0.45,slowDur:2}],
  ['voltina','ヴォルティーナ','exclusive','single',500,2500,16,1,'#ce93d8',1,'雷を纏う少女。電撃が3体へ連鎖',{chain:3,featured:true,girl:true}],
  ['juggerbolt','ジャガーボルト','exclusive','aoe',300,2000,13,1.4,'#ba68c8',1.8,'巨大な雷撃要塞',{aoe:6,hp:3000}],
  ['spark','スパーク','exclusive','single',40,300,12,0.6,'#ea80fc',0.9,'小柄な電撃ユニット',{}],
  ['amp','アンプ','exclusive','farm',0,350,10,1,'#f48fb1',1,'Wave開始時にコイン+20',{farm:20}],
  ['frostqueen','フロストクイーン','christmas','aoe',700,3500,18,1.3,'#e53935',1.1,'氷雪の女王。範囲凍結の最強格',{aoe:7,slow:0.35,slowDur:2.2,featured:true,girl:true}],
  ['noelle','ノエル','christmas','single',420,2000,16,1,'#43a047',1,'聖夜の少女の祝福射撃',{girl:true}],
  ['santa_titan','サンタ・タイタン','christmas','aoe',260,1800,14,1.4,'#c62828',1.8,'巨大サンタのプレゼント爆撃',{aoe:6.5,hp:2400}],
  ['ginger','ジンジャー','christmas','farm',0,400,10,1,'#a1887f',0.9,'Wave開始時にコイン+25',{farm:25}],
  ['snowball','スノーボール','christmas','slow',30,250,13,0.9,'#eceff1',0.9,'雪玉で敵を減速させる',{slow:0.6,slowDur:1.3}],
  ['santa_farm','Santa Farm','christmas','farm',0,300,10,1,'#d32f2f',1.4,'限定ファーム。Waveごとにコイン+150、強化5回で+2000。最大3個まで',{farm:150,hp:1800,featured:true,placeLimit:3}],
];
const PLACE_LIMITS={vector:6,bolt:6,pico:5,snipe_jr:4,guard:5,stinger:5,blast:4,frosty:4,coinbot:4,ranger:5,phantom:4,nova:4,cryo:4,quake:3,blizzard:3,vault:3,railgun_ace:3,galaxia:3,arctica:3,zero_kaiser:2,void_reaper:2,tempest:2,glacier:2,midas:2,seraph:2,nebula:2,aegis_prime:1,chronos:1,voltina:1,juggerbolt:2,spark:5,amp:3,frostqueen:1,noelle:2,santa_titan:2,ginger:3,snowball:5,santa_farm:3};
const UNITS = {};
for (const [id, name, rarity, role, atk, cost, range, rate, color, scale, desc, ex] of UNIT_ROWS) {
  UNITS[id] = {
    id, name, rarity, role, atk, baseAtk: atk,
    hp: ex.hp || Math.max(100, Math.min(3000, Math.round(RARITY_HP[rarity] * scale))),
    range, rate, cost, color, scale, desc,
    aoe: ex.aoe || 0, slow: ex.slow || 0, slowDur: ex.slowDur || 0,
    farm: ex.farm || 0, chain: ex.chain || 0,
    featured: !!ex.featured, girl: !!ex.girl,
    placeLimit: PLACE_LIMITS[id] || 4,
  };
  UNITS[id].baseHp = UNITS[id].hp;
}
const STARTERS = ['vector', 'blast', 'frosty'];
const GACHA_RATES = { godly: 0.1, mythic: 1, legend: 10, epic: 18, rare: 25, uncommon: 25.9, common: 20 };
const GACHA = { cost: 100, tenCost: 900, rates: GACHA_RATES, pityAt: 50 };
const BOXES = {
  lightning: { id: 'lightning', name: 'Lightning Box', priceGems: 50,
    contents: [{ unitId: 'voltina', rate: 1 }, { unitId: 'juggerbolt', rate: 5 }, { unitId: 'spark', rate: 47 }, { unitId: 'amp', rate: 47 }] },
  xmas: { id: 'xmas', name: 'Xmas Box', priceGinger: 10,
    contents: [{ unitId: 'frostqueen', rate: 0.5 }, { unitId: 'noelle', rate: 3 }, { unitId: 'santa_titan', rate: 5 }, { unitId: 'ginger', rate: 45.75 }, { unitId: 'snowball', rate: 45.75 }] },
};
const STAGES = [
  { id: 'meadow', name: 'ネオンシティ外郭', desc: '要塞の最前線。まずはここを守れ', color: '#00e5ff', unlock: null },
  { id: 'desert', name: '紅蓮の荒野', desc: '灼熱の戦場', color: '#ff5722', unlock: 'meadow' },
  { id: 'snow', name: '氷結セクター', desc: '最難関セクター', color: '#40c4ff', unlock: 'desert' },
  { id: 'xmas', name: 'クリスマス要塞', desc: 'イベント限定。WaveクリアでジンジャーブレッドToken', color: '#e53935', unlock: null, xmasOnly: true },
];
const STAGE_MAP = Object.fromEntries(STAGES.map(s => [s.id, s]));
const DIFFICULTIES = [
  { id: 'easy', name: 'Easy', hpMul: 0.6, rewardMul: 1, waves: 15 },
  { id: 'medium', name: 'Medium', hpMul: 1.4, rewardMul: 1.8, waves: 25 },
  { id: 'hard', name: 'Hard', hpMul: 3.2, rewardMul: 3.5, waves: 35 },
  { id: 'nightmare', name: 'Nightmare', hpMul: 7, rewardMul: 6, waves: 50 },
];
const DIFF_MAP = Object.fromEntries(DIFFICULTIES.map(d => [d.id, d]));
const LOGIN_BONUS_TABLE = [
  { day: 1, coins: 50, gems: 0 }, { day: 2, coins: 100, gems: 0 }, { day: 3, coins: 200, gems: 0 },
  { day: 4, coins: 300, gems: 0 }, { day: 5, coins: 500, gems: 0 }, { day: 6, coins: 1000, gems: 0 },
  { day: 7, coins: 0, gems: 25 },
];
const SKINS = [
  { id: 'skin_default', name: 'ミッドナイト', icon: '🌑', color: '#37474f', price: 0 },
  { id: 'skin_sakura', name: 'クリムゾン', icon: '🩸', color: '#d32f2f', price: 300 },
  { id: 'skin_sky', name: 'サイバーブルー', icon: '🔷', color: '#00b0ff', price: 300 },
  { id: 'skin_mint', name: 'ヴェノム', icon: '☣️', color: '#00c853', price: 400 },
  { id: 'skin_grape', name: 'ヴァイオレット', icon: '🔮', color: '#7c4dff', price: 500 },
  { id: 'skin_gold', name: 'ゴールドアーマー', icon: '🏆', color: '#ffb300', price: 1000 },
  { id: 'skin_rainbow', name: 'プリズム', icon: '💠', color: '#ff4081', price: 1500 },
];
const QUESTS = [
  { id: 'd_wave3', kind: 'daily', name: 'デイリー: Waveを3回クリア', stat: 'd_waves', target: 3, coins: 80, gems: 0, xp: 40 },
  { id: 'd_kill50', kind: 'daily', name: 'デイリー: 敵を50体倒す', stat: 'd_kills', target: 50, coins: 80, gems: 0, xp: 40 },
  { id: 'd_play1', kind: 'daily', name: 'デイリー: 1回プレイする', stat: 'd_games', target: 1, coins: 50, gems: 0, xp: 30 },
  { id: 'd_gacha1', kind: 'daily', name: 'デイリー: ガチャを1回回す', stat: 'd_gacha', target: 1, coins: 30, gems: 0, xp: 20 },
  { id: 'w_wave15', kind: 'weekly', name: 'ウィークリー: Waveを15回クリア', stat: 'w_waves', target: 15, coins: 400, gems: 20, xp: 200 },
  { id: 'w_kill300', kind: 'weekly', name: 'ウィークリー: 敵を300体倒す', stat: 'w_kills', target: 300, coins: 400, gems: 25, xp: 200 },
  { id: 'w_gacha10', kind: 'weekly', name: 'ウィークリー: ガチャを10回回す', stat: 'w_gacha', target: 10, coins: 300, gems: 15, xp: 150 },
  { id: 'm_wave10', kind: 'main', name: 'Wave10に到達する', stat: 'bestWave', target: 10, coins: 300, gems: 10, xp: 150 },
  { id: 'm_wave20', kind: 'main', name: 'Wave20に到達する', stat: 'bestWave', target: 20, coins: 800, gems: 30, xp: 400 },
  { id: 'm_kill500', kind: 'main', name: '敵を累計500体倒す', stat: 'kills', target: 500, coins: 400, gems: 15, xp: 200 },
  { id: 'm_coop5', kind: 'main', name: '協力プレイを5回する', stat: 'coop', target: 5, coins: 300, gems: 15, xp: 150 },
  { id: 'm_gacha30', kind: 'main', name: 'ガチャを累計30回回す', stat: 'gacha', target: 30, coins: 500, gems: 20, xp: 200 },
  { id: 'm_units6', kind: 'main', name: 'ユニットを6種類集める', stat: 'units', target: 6, coins: 400, gems: 20, xp: 200 },
];
const ACHS = [
  { id: 'a_first', name: '🎖️ 初陣（初プレイ）', stat: 'games', target: 1, coins: 50, gems: 0 },
  { id: 'a_boss', name: '💀 タイタン討伐者（Wave10到達）', stat: 'bestWave', target: 10, coins: 200, gems: 5 },
  { id: 'a_kill1k', name: '🌌 ヴォイド・ハンター（1000体撃破）', stat: 'kills', target: 1000, coins: 600, gems: 15 },
  { id: 'a_collect', name: '🃏 コレクター（ユニット20種）', stat: 'units', target: 20, coins: 1000, gems: 30 },
  { id: 'a_lv10', name: '⭐ コマンダー（Lv10到達）', stat: 'level', target: 10, coins: 500, gems: 10 },
];
const BP_TIERS = Array.from({ length: 10 }, (_, i) => {
  const tier = i + 1;
  return tier % 2 === 1
    ? { tier, needXp: tier * 100, coins: 200 * tier, gems: 0 }
    : { tier, needXp: tier * 100, coins: 0, gems: tier === 10 ? 50 : 5 + tier * 2 };
});
const MODES=[
 {id:'normal',name:'通常',desc:'Wave10制圧を目指す基本モード'},
 {id:'story',name:'ストーリー',desc:'章クリアで次ステージ解放・報酬増'},
 {id:'endless',name:'エンドレス',desc:'終わりなき生存・記録更新'},
 {id:'bossrush',name:'ボスRush',desc:'タイタン連戦'},
 {id:'challenge',name:'デイリーチャレンジ',desc:'日替わり特殊ルール'},
 {id:'raid',name:'レイド',desc:'巨大ボスを全員で討伐'},
 {id:'pvp',name:'ランク対戦',desc:'同じ部屋で撃破/Waveを競うスコア対戦'},
 {id:'legacy',name:'レガシー',desc:'旧仕様風・報酬控えめ/敵弱め'},
];
const MODE_MAP=Object.fromEntries(MODES.map(m=>[m.id,m]));
const TRAITS=[
 {id:'power',name:'パワー',desc:'攻撃+15%',atk:1.15,rate:1,range:1,weight:30},
 {id:'rapid',name:'ラピッド',desc:'攻撃速度+15%',atk:1,rate:0.87,range:1,weight:25},
 {id:'sniper',name:'スナイパー',desc:'射程+20%',atk:1,rate:1,range:1.2,weight:20},
 {id:'greedy',name:'グリーディ',desc:'撃破報酬+25%',atk:1,rate:1,range:1,reward:1.25,weight:12},
 {id:'berserk',name:'バーサーク',desc:'攻撃+35%・速度+10%',atk:1.35,rate:0.91,range:1,weight:8},
 {id:'unique',name:'ユニーク',desc:'攻撃2倍・射程+10%',atk:2,rate:1,range:1.1,weight:1},
 {id:'none',name:'なし',desc:'特性なし',atk:1,rate:1,range:1,weight:4},
];
const TRAIT_MAP=Object.fromEntries(TRAITS.map(t=>[t.id,t]));
// ===== 装備（TTD系: 武器/防具/アクセサリー、キャラ毎に3スロット）=====
const EQUIP_SLOTS=['weapon','armor','accessory'];
const EQUIP_SLOT_LABEL={weapon:'武器',armor:'防具',accessory:'アクセサリー'};
const EQUIP_DEFS=[
 {id:'neon_blade',name:'ネオンブレード',slot:'weapon',rarity:'common',icon:'🗡️',color:'#9e9e9e',stats:{atk:0.06}},
 {id:'plasma_rifle',name:'プラズマライフル',slot:'weapon',rarity:'uncommon',icon:'🔫',color:'#66bb6a',stats:{atk:0.10,range:0.05}},
 {id:'rail_lance',name:'レールランス',slot:'weapon',rarity:'rare',icon:'🔱',color:'#42a5f5',stats:{atk:0.16}},
 {id:'void_scythe',name:'ヴォイドサイズ',slot:'weapon',rarity:'epic',icon:'🌙',color:'#ab47bc',stats:{atk:0.24,rate:-0.05}},
 {id:'dragon_cannon',name:'ドラゴンキャノン',slot:'weapon',rarity:'legend',icon:'🐲',color:'#ffb300',stats:{atk:0.38}},
 {id:'starfall_guitar',name:'スターフォールギター',slot:'weapon',rarity:'mythic',icon:'🎸',color:'#ef5350',stats:{atk:0.55,range:0.10}},
 {id:'scrap_plate',name:'スクラッププレート',slot:'armor',rarity:'common',icon:'🛡️',color:'#9e9e9e',stats:{hp:0.10}},
 {id:'neon_armor',name:'ネオンアーマー',slot:'armor',rarity:'uncommon',icon:'🦺',color:'#66bb6a',stats:{hp:0.18}},
 {id:'aegis_shield',name:'イージスシールド',slot:'armor',rarity:'rare',icon:'🔰',color:'#42a5f5',stats:{hp:0.30}},
 {id:'titan_mail',name:'タイタンメイル',slot:'armor',rarity:'epic',icon:'🏰',color:'#ab47bc',stats:{hp:0.45}},
 {id:'prism_armor',name:'プリズムアーマー',slot:'armor',rarity:'legend',icon:'💠',color:'#ffb300',stats:{hp:0.70,atk:0.10}},
 {id:'lucky_charm',name:'ラッキーチャーム',slot:'accessory',rarity:'common',icon:'🍀',color:'#9e9e9e',stats:{reward:0.10,farm:0.10}},
 {id:'swift_boots',name:'スイフトブーツ',slot:'accessory',rarity:'uncommon',icon:'👢',color:'#66bb6a',stats:{rate:-0.08}},
 {id:'scope_lens',name:'スコープレンズ',slot:'accessory',rarity:'rare',icon:'🔭',color:'#42a5f5',stats:{range:0.15}},
 {id:'greed_ring',name:'グリードリング',slot:'accessory',rarity:'epic',icon:'💍',color:'#ab47bc',stats:{reward:0.25,farm:0.20}},
 {id:'chrono_core',name:'クロノコア',slot:'accessory',rarity:'legend',icon:'⏳',color:'#ffb300',stats:{rate:-0.15,atk:0.10}},
 {id:'void_crown',name:'ヴォイドクラウン',slot:'accessory',rarity:'mythic',icon:'👑',color:'#ef5350',stats:{atk:0.25,reward:0.20}},
];
const EQUIP_MAP=Object.fromEntries(EQUIP_DEFS.map(d=>[d.id,d]));
const EQUIP_GACHA={cost:300,tenCost:2700,pityAt:30,rates:{common:40,uncommon:30,rare:18,epic:8,legend:3,mythic:1}};
const EQUIP_DISMANTLE={common:2,uncommon:5,rare:12,epic:25,legend:60,mythic:150};
const EQUIP_MAX_LV=10;
function equipScaledStats(def,lv){const m=1+0.25*((lv||1)-1);const o={};for(const[k,v]of Object.entries(def.stats||{}))o[k]=v*m;return o;}
function equipBonus(a,unitId){
  const out={atk:0,hp:0,range:0,rate:0,farm:0,reward:0,list:[]};
  const eq=a&&a.equipment;if(!eq)return out;
  const slots=(eq.equipped||{})[unitId]||{};
  for(const slot of EQUIP_SLOTS){
    const uid=slots[slot];const item=uid&&(eq.items||{})[uid];if(!item)continue;
    const def=EQUIP_MAP[item.defId];if(!def||def.slot!==slot)continue;
    const st=equipScaledStats(def,item.lv);
    for(const k of Object.keys(out))if(k!=='list'&&st[k])out[k]+=st[k];
    out.list.push({slot,uid,defId:def.id,name:def.name,rarity:def.rarity,icon:def.icon,color:def.color,lv:item.lv||1,stats:st});
  }
  return out;
}
function grantEquip(a,defId){
  if(!EQUIP_MAP[defId])return null;
  if(!a.equipment||typeof a.equipment!=='object')a.equipment={items:{},equipped:{}};
  if(!a.equipment.items)a.equipment.items={};
  const uid='eq'+Date.now().toString(36)+crypto.randomBytes(3).toString('hex');
  a.equipment.items[uid]={defId,lv:1,at:Date.now()};
  return uid;
}
const CODES={
 NEONSTART:{coins:500,gems:10,msg:'スタート応援'},
 VOLTINA:{coins:300,gems:5,shards:20,msg:'ヴォルティーナ記念'},
 WEEKEND:{coins:1000,msg:'週末ボーナス'},
 XMAS2026:{ginger:20,gems:10,msg:'クリスマス記念'},
};
const COLLECTION_REWARDS=[{count:5,coins:300,gems:5},{count:10,coins:600,gems:10},{count:15,coins:1000,gems:20},{count:20,coins:1500,gems:30},{count:28,coins:3000,gems:50},{count:37,coins:5000,gems:100}];
const BEGINNER=[{id:'b1',name:'初バトル',stat:'games',target:1,coins:200,gems:5},{id:'b2',name:'Wave5到達',stat:'bestWave',target:5,coins:300,gems:5},{id:'b3',name:'ガチャ5回',stat:'gacha',target:5,coins:300,gems:10},{id:'b4',name:'ユニット5種',stat:'units',target:5,coins:500,gems:10}];
function challengeMod(){const d=Math.floor(Date.now()/86400000)%3;return [{id:'fast',name:'敵速度+30%・報酬+50%',speed:1.3,hp:1,reward:1.5},{id:'tough',name:'敵HP+50%・報酬+80%',speed:1,hp:1.5,reward:1.8},{id:'rich',name:'敵弱め・報酬2倍',speed:0.9,hp:0.8,reward:2}][d];}
const OLD_UNIT_MAP = {
  cam: 'vector', cam_gold: 'stinger', cam_neon: 'phantom', cam_legend: 'zero_kaiser',
  spk: 'blast', spk_rock: 'quake', spk_party: 'nova', spk_legend: 'galaxia',
  tv: 'cryo', tv_4k: 'blizzard', tv_holo: 'arctica', tv_legend: 'glacier',
};
function unitStats(def, lv, evo) {
  const mul = (1 + 0.12 * ((lv || 1) - 1)) * (1 + 0.35 * (evo || 0));
  return { atk: Math.round(def.atk * mul), hp: Math.round(def.hp * mul) };
}
function pickupNow() {
  const pool = Object.values(UNITS).filter(u => ['legend', 'mythic', 'godly'].includes(u.rarity));
  const hour = Math.floor(Date.now() / 3600000);
  return { unitId: pool[hour % pool.length].id, endsAt: (hour + 1) * 3600000 };
}
function catalogPayload() {
  return {
    name: 'NEON DEFENSE ―ネオン要塞―',
    units: UNITS, rarities: RARITIES,
    gacha: { cost: GACHA.cost, tenCost: GACHA.tenCost, rates: GACHA_RATES, pityAt: GACHA.pityAt, pickup: pickupNow() },
    boxes: BOXES, stages: STAGES, difficulties: DIFFICULTIES,
    loginBonusTable: LOGIN_BONUS_TABLE, xmasActive: XMAS_ACTIVE, skins: SKINS, modes: MODES, traits: TRAITS, collectionRewards: COLLECTION_REWARDS, beginner: BEGINNER, challenge: challengeMod(),
    dupShards: DUP_SHARDS, equipment:{defs:EQUIP_DEFS,slots:EQUIP_SLOTS,slotLabels:EQUIP_SLOT_LABEL,gacha:EQUIP_GACHA,dismantle:EQUIP_DISMANTLE,maxLv:EQUIP_MAX_LV}, evolution: { maxEvo: 2, requiredLv: 10, costs: [50, 120] },
    unitStatsFormula: 'atk=round(base*(1+0.12*(lv-1))*(1+0.35*evo)), hp=round(baseHp*(1+0.12*(lv-1))*(1+0.35*evo))',
  };
}

// ===== アカウントデータ補完・移行 =====
function todayJST() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
function weekKeyJST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day + 3);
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
function ensureData(a, key) {
  if (!a || typeof a !== 'object') return a;
  if (key) a.id = key;
  if (!a.id && a.name) a.id = String(a.name).toLowerCase();
  if (!a.displayName) a.displayName = a.name || a.id || 'ゲスト';
  if (!a.name) a.name = a.displayName;
  for (const k of ['bestWave', 'gamesPlayed', 'totalKills', 'totalWavesCleared', 'shards', 'xp', 'pity', 'totalGacha', 'loginStreak'])
    if (typeof a[k] !== 'number') a[k] = 0;
  if (typeof a.coins !== 'number') a.coins = 500;
  if (typeof a.gems !== 'number') a.gems = 0;
  if (typeof a.ginger !== 'number') a.ginger = 0;
  if (!a.migratedV2) { a.gems += 30; a.migratedV2 = true; } // 既存アカウント移行ボーナス（1回だけ）
  if (!a.boxTickets || typeof a.boxTickets !== 'object') a.boxTickets = { lightning: 0, xmas: 0 };
  if (typeof a.boxTickets.lightning !== 'number') a.boxTickets.lightning = 0;
  if (typeof a.boxTickets.xmas !== 'number') a.boxTickets.xmas = 0;
  if (!a.battlePass || typeof a.battlePass !== 'object') a.battlePass = { xp: a.battlePassXp || 0, claimed: [] };
  if (typeof a.battlePass.xp !== 'number') a.battlePass.xp = a.battlePassXp || 0;
  if (!Array.isArray(a.battlePass.claimed)) a.battlePass.claimed = [];
  a.battlePassXp = a.battlePass.xp;
  if (!Array.isArray(a.tradeHistory)) a.tradeHistory = [];
  if (!Array.isArray(a.adminHistory)) a.adminHistory = [];
  // ユニット移行（旧ID→新ID、重複はcount合算・lv/evo最大）
  if (!a.units || typeof a.units !== 'object') a.units = {};
  const converted = {};
  for (const [oldId, u] of Object.entries(a.units)) {
    const id = UNITS[oldId] ? oldId : OLD_UNIT_MAP[oldId];
    if (!id || !UNITS[id]) continue;
    const lv = Math.max(1, Math.min(10, Math.floor(u && u.lv) || 1));
    const count = Math.max(1, Math.floor(u && u.count) || 1);
    const evo = Math.max(0, Math.min(2, Math.floor(u && u.evo) || 0));
    const trait=(u&&TRAIT_MAP[u.trait])?u.trait:null; const shiny=!!(u&&u.shiny);
    if (converted[id]) {
      converted[id].count += count;
      converted[id].lv = Math.max(converted[id].lv, lv);
      converted[id].evo = Math.max(converted[id].evo, evo);
      if(trait&&!converted[id].trait)converted[id].trait=trait;
      converted[id].shiny=converted[id].shiny||shiny;
    } else converted[id] = { lv, count, evo, trait, shiny };
  }
  a.units = converted;
  if (!Object.keys(a.units).length) for (const id of STARTERS) a.units[id] = { lv: 1, count: 1, evo: 0 };
  if (!Array.isArray(a.loadout)) a.loadout = [];
  a.loadout = [...new Set(a.loadout.map(id => UNITS[id] ? id : OLD_UNIT_MAP[id]))]
    .filter(id => id && UNITS[id] && a.units[id]).slice(0, 4);
  if (!a.loadout.length) a.loadout = STARTERS.filter(id => a.units[id]).concat(Object.keys(a.units)).slice(0, 4);
  if (!Array.isArray(a.clearedStages)) a.clearedStages = [];
  a.clearedStages = [...new Set(a.clearedStages.filter(id => STAGE_MAP[id]))];
  if (!Array.isArray(a.skinsOwned)) a.skinsOwned = [];
  a.skinsOwned = [...new Set(a.skinsOwned.filter(id => SKINS.some(s => s.id === id)))];
  if (!a.skinsOwned.includes('skin_default')) a.skinsOwned.unshift('skin_default');
  if (!a.skin || !a.skinsOwned.includes(a.skin)) a.skin = 'skin_default';
  if (!a.questStats || typeof a.questStats !== 'object') a.questStats = { kills: 0, waves: 0, games: 0, coop: 0, gacha: 0 };
  for (const k of ['kills', 'waves', 'games', 'coop', 'gacha']) if (typeof a.questStats[k] !== 'number') a.questStats[k] = 0;
  if (!a.daily || a.daily.date !== todayJST()) a.daily = { date: todayJST(), waves: 0, kills: 0, games: 0, gacha: 0 };
  if (!a.weekly || a.weekly.week !== weekKeyJST()) a.weekly = { week: weekKeyJST(), waves: 0, kills: 0, games: 0, gacha: 0 };
  for (const k of ['waves', 'kills', 'games', 'gacha']) {
    if (typeof a.daily[k] !== 'number') a.daily[k] = 0;
    if (typeof a.weekly[k] !== 'number') a.weekly[k] = 0;
  }
  if (!a.claimedQuests || typeof a.claimedQuests !== 'object') a.claimedQuests = {};
  if (!a.claimedAch || typeof a.claimedAch !== 'object') a.claimedAch = {};
  if(!Array.isArray(a.mailbox))a.mailbox=[];
  if(!a.codesUsed||typeof a.codesUsed!=='object')a.codesUsed={};
  if(typeof a.afkLast!=='number')a.afkLast=Date.now();
  if(!Array.isArray(a.collectionClaimed))a.collectionClaimed=[];
  if(!Array.isArray(a.beginnerClaimed))a.beginnerClaimed=[];
  if(!Array.isArray(a.favorites))a.favorites=[];
  a.favorites=[...new Set(a.favorites.filter(id=>UNITS[id]))];
  if(!Array.isArray(a.presets))a.presets=[[],[],[]];
  a.presets=[0,1,2].map(i=>Array.isArray(a.presets[i])?[...new Set(a.presets[i])].filter(id=>UNITS[id]&&a.units[id]).slice(0,4):[]);
  if(!Array.isArray(a.history))a.history=[];
  if(typeof a.pvpRating!=='number')a.pvpRating=1000;
  if(typeof a.pvpWins!=='number')a.pvpWins=0;
  if(typeof a.clanName!=='string')a.clanName='';
  if(typeof a.clanContrib!=='number')a.clanContrib=0;
  if(!a.marketListing||typeof a.marketListing!=='object')a.marketListing=null;
  if(typeof a.weeklyRankClaimed!=='string')a.weeklyRankClaimed='';
  // 装備データ補完（既存アカウント互換）
  if(!a.equipment||typeof a.equipment!=='object')a.equipment={items:{},equipped:{}};
  if(!a.equipment.items||typeof a.equipment.items!=='object')a.equipment.items={};
  if(!a.equipment.equipped||typeof a.equipment.equipped!=='object')a.equipment.equipped={};
  for(const[uid,item]of Object.entries(a.equipment.items)){
    if(!item||!EQUIP_MAP[item.defId]){delete a.equipment.items[uid];continue;}
    item.lv=Math.max(1,Math.min(EQUIP_MAX_LV,Math.floor(item.lv)||1));
  }
  {const used=new Set();
   for(const[unitId,slots]of Object.entries(a.equipment.equipped)){
     if(!UNITS[unitId]||!a.units[unitId]||!slots||typeof slots!=='object'){delete a.equipment.equipped[unitId];continue;}
     for(const slot of EQUIP_SLOTS){
       const uid=slots[slot];const item=uid&&a.equipment.items[uid];
       if(!item||EQUIP_MAP[item.defId].slot!==slot||used.has(uid))delete slots[slot];
       else used.add(uid);
     }
     if(!Object.keys(slots).length)delete a.equipment.equipped[unitId];
   }}
  if(typeof a.equipPity!=='number')a.equipPity=0;
  if(!a.equipStarter){a.equipStarter=true;
    for(const defId of['neon_blade','scrap_plate','lucky_charm'])grantEquip(a,defId);}
  if(typeof a.inviteFrom!=='string')a.inviteFrom='';
  if (typeof a.lastLogin !== 'string') a.lastLogin = '';
  return a;
}
function freshData(id, displayName, isGuest) {
  const a = {
    id, name: displayName, displayName, isGuest: !!isGuest,
    bestWave: 0, gamesPlayed: 0, totalKills: 0, totalWavesCleared: 0,
    coins: 620, gems: 30, ginger: 0, shards: 0, xp: 0, pity: 0, totalGacha: 0,
    boxTickets: { lightning: 0, xmas: 0 },
    battlePass: { xp: 0, claimed: [] }, battlePassXp: 0,
    units: {}, loadout: [...STARTERS], clearedStages: [],
    skinsOwned: ['skin_default'], skin: 'skin_default',
    questStats: { kills: 0, waves: 0, games: 0, coop: 0, gacha: 0 },
    daily: { date: todayJST(), waves: 0, kills: 0, games: 0, gacha: 0 },
    weekly: { week: weekKeyJST(), waves: 0, kills: 0, games: 0, gacha: 0 },
    claimedQuests: {}, claimedAch: {}, lastLogin: '', loginStreak: 0,
    tradeHistory: [], adminHistory: [], migratedV2: true, createdAt: Date.now(),
  };
  for (const u of STARTERS) a.units[u] = { lv: 1, count: 1, evo: 0 };
  return ensureData(a, id);
}
function statValue(a, stat) {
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
function questClaimed(a, q) {
  return q.kind === 'daily' ? a.claimedQuests[q.id] === todayJST()
    : q.kind === 'weekly' ? a.claimedQuests[q.id] === weekKeyJST()
    : !!a.claimedQuests[q.id];
}
function questList(a) {
  return QUESTS.map(q => ({
    id: q.id, name: q.name, kind: q.kind, target: q.target,
    progress: Math.min(statValue(a, q.stat), q.target),
    coins: q.coins, gems: q.gems, xp: q.xp, claimed: questClaimed(a, q),
  }));
}
function achList(a) {
  return ACHS.map(q => ({
    id: q.id, name: q.name, target: q.target, coins: q.coins, gems: q.gems,
    progress: Math.min(statValue(a, q.stat), q.target), claimed: !!a.claimedAch[q.id],
  }));
}
function isAdminData(a) { return !!(a && !a.isGuest && a.id && String(a.id).toLowerCase() === ADMIN_ID); }
function publicProfile(a) {
  ensureData(a, a.id);
  const lv = levelFromXp(a.xp);
  return {
    id: a.id, displayName: a.displayName, name: a.displayName,
    isGuest: !!a.isGuest, isAdmin: isAdminData(a),
    coins: a.coins, gems: a.gems, shards: a.shards, ginger: a.ginger,
    boxTickets: { lightning: a.boxTickets.lightning, xmas: a.boxTickets.xmas },
    xp: a.xp, level: lv, xpInLevel: a.xp - xpForLevel(lv), xpNeed: xpForLevel(lv + 1) - xpForLevel(lv),
    title: titleFor(a),
    bestWave: a.bestWave, gamesPlayed: a.gamesPlayed, totalKills: a.totalKills,
    totalWavesCleared: a.totalWavesCleared, totalGacha: a.totalGacha, pity: a.pity,
    units: a.units, loadout: [...a.loadout],
    quests: questList(a), achievements: achList(a),
    battlePass: { xp: a.battlePass.xp, claimed: [...a.battlePass.claimed], tiers: BP_TIERS },
    loginStreak: a.loginStreak, clearedStages: [...a.clearedStages],
    skinsOwned: [...a.skinsOwned], skin: a.skin,
    tradeHistory: a.tradeHistory.slice(0, 20),
    mailbox: a.mailbox.slice(0,50), mailCount: a.mailbox.filter(m=>!m.claimed).length,
    codesUsed: Object.keys(a.codesUsed), collectionClaimed:[...a.collectionClaimed],
    beginnerClaimed:[...a.beginnerClaimed], favorites:[...a.favorites], presets:a.presets.map(x=>[...x]),
    history:a.history.slice(0,30), pvpRating:a.pvpRating, pvpWins:a.pvpWins,
    clanName:a.clanName, clanContrib:a.clanContrib, marketListing:a.marketListing,
    weeklyRankClaimed:a.weeklyRankClaimed, afkLast:a.afkLast, equipment:a.equipment, equipPity:a.equipPity,
  };
}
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
      io.to(socketId).emit('notice', { msg: `✅ クエスト達成「${q.name}」報酬を受け取ろう` });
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
function newRoom(code, stage, difficulty, mode) {
  const r = {
    code, stage, difficulty, mode: MODE_MAP[mode]?mode:'normal', spectators:new Map(), autoSkip:false, players: new Map(), towers: new Map(), enemies: new Map(),
    disconnected: new Map(), hits: [],
    wave: 0, lives: 20, phase: 'build', spawnQueue: [], spawnTimer: 0, speed: 1, prepEndsAt: null,
    nextEnemyId: 1, nextTowerId: 1, countedPlay: false, emptySince: null,
  };
  rooms.set(code, r); return r;
}
function resetRoom(r, stage, difficulty, mode) {
  r.stage = stage; r.difficulty = difficulty; if(mode&&MODE_MAP[mode])r.mode=mode;
  r.towers.clear(); r.enemies.clear(); r.disconnected.clear(); r.hits = [];
  r.wave = 0; r.lives = 20; r.phase = 'build'; r.spawnQueue = []; r.speed = 1; r.prepEndsAt = null;
  r.countedPlay = false;
  for (const p of r.players.values()) { p.money = 500; p.kills = 0; p.statsRecorded = false; }
}
function stashPlayer(room, p) {
  const key = p.accountKey ? 'acc:' + p.accountKey : 'guest:' + p.displayName;
  room.disconnected.set(key, { oldSid: p.sid, money: p.money, kills: p.kills || 0, color: p.color, statsRecorded: !!p.statsRecorded, leftAt: Date.now() });
}
function waveComp(wave, mode) {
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
  const hp = Math.round(def.hp * waveMul * diff.hpMul * modeHp);
  const p = posAt(0);
  return {
    id: room.nextEnemyId++, kind, dist: 0, x: p.x, z: p.z, ang: p.ang,
    hp, maxHp: hp, speed: def.speed*modeSpeed, reward: Math.round(def.reward * diff.rewardMul * modeReward),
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
  room.spawnQueue = waveComp(room.wave, room.mode); room.spawnTimer = 0;
  // farm収入（Wave開始時に所有者へ）
  for (const t of room.towers.values()) {
    if (!t.farm) continue;
    const owner = room.players.get(t.ownerSid);
    if (owner) { owner.money += t.farm; io.to(owner.sid).emit('notice', { msg: `💰 ${UNITS[t.unitId].name} 収入 +${t.farm}` }); }
  }
  const isBoss = room.spawnQueue.some(k=>k.includes('titan'));
  io.to(room.code).emit('notice', { msg: isBoss ? `🚨 WARNING ― Wave ${room.wave} タイタン接近` : `⚔️ Wave ${room.wave} 迎撃開始` });
}
function recordWaveCleared(room, clearedWave) {
  const diff = DIFF_MAP[room.difficulty] || DIFFICULTIES[0];
  const coopMul = 1 + 0.25 * Math.max(0, room.players.size - 1);
  for (const p of room.players.values()) {
    const a = p.data; ensureData(a, a.id);
    a.totalWavesCleared++;
    a.questStats.waves++; a.daily.waves++; a.weekly.waves++;
    if (clearedWave > a.bestWave) a.bestWave = clearedWave;
    const coins = Math.round((20 + clearedWave * 2) * diff.rewardMul * coopMul);
    const xp = Math.round((10 + clearedWave * 2) * diff.rewardMul * coopMul);
    const ginger = room.stage === 'xmas' ? 3 + Math.floor(clearedWave / 5) : 0;
    grantReward(p.sid, a, { coins, ginger, xp, bpXp: xp, reason: `Wave ${clearedWave} クリア` });
    if (clearedWave === 10 && !a.clearedStages.includes(room.stage)) {
      a.clearedStages.push(room.stage); persist(a);
      grantReward(p.sid, a, { coins: Math.round(300 * diff.rewardMul), xp: Math.round(150 * diff.rewardMul), reason: `🏆 ${STAGE_MAP[room.stage].name} 制圧完了` });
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
    a.history.unshift({at:Date.now(),mode:room.mode||'normal',stage:room.stage,difficulty:room.difficulty,wave:room.wave,kills:p.kills||0});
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
        io.to(room.code).emit('notice', { msg: `💀 ゲームオーバー（Wave ${room.wave}）` });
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
      for(const p of room.players.values())grantReward(p.sid,p.data,{coins:Math.round(200*diffW.rewardMul),gems:room.mode==='raid'?30:10,reason:'🏆 勝利ボーナス'});
      io.to(room.code).emit('notice',{msg:`🏆 VICTORY! Wave ${room.wave} 制圧完了`});
      return;
    }
    room.phase = 'build';
    room.prepEndsAt = Date.now() + WAVE_PREP_MS;
    recordWaveCleared(room, room.wave);
    const diff = DIFF_MAP[room.difficulty] || DIFFICULTIES[0];
    const bonus = Math.round((30 + room.wave * 5) * diff.rewardMul);
    for (const p of room.players.values()) p.money += bonus;
    io.to(room.code).emit('notice', { msg: `🏆 Wave ${room.wave} 殲滅完了 ― 全員にボーナス ${bonus}` });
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
    roomCode: room.code, stage: room.stage, difficulty: room.difficulty, mode: room.mode||'normal', autoSkip:!!room.autoSkip, spectatorCount:room.spectators?room.spectators.size:0,
    wave: room.wave, phase: room.phase, lives: room.lives, speed: room.speed,
    prepLeft: room.phase === 'build' && room.prepEndsAt ? Math.max(0, Math.ceil((room.prepEndsAt - Date.now()) / 1000)) : null,
    finalWave: room.mode==='endless'?null:(room.mode==='bossrush'?10:room.mode==='raid'?5:((DIFF_MAP[room.difficulty]||{}).waves||15)), won:!!room.won,
    nextWave: room.phase==='build'?waveComp(room.wave+1,room.mode).reduce((m,k)=>(m[k]=(m[k]||0)+1,m),{}):null,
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
  const [sidA, sidB] = trade.sids;
  const sockA = io.sockets.sockets.get(sidA), sockB = io.sockets.sockets.get(sidB);
  if (!sockA || !sockB || !sockA.data.dataObj || !sockB.data.dataObj) { clearTrade(trade); return; }
  const a = sockA.data.dataObj, b = sockB.data.dataObj;
  const offerA = trade.offers[sidA] || [], offerB = trade.offers[sidB] || [];
  if (!validOffer(a, offerA) || !validOffer(b, offerB)) {
    clearTrade(trade);
    for (const s of trade.sids) { io.to(s).emit('notice', { msg: '❌ トレード成立条件を満たさないため中止した' }); io.to(s).emit('tradeCancelled', {}); }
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
        io.emit('announce', { text: `❄️👑 ${a.displayName} がフロストクイーンを排出した！`, from: 'system' });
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
      if(rarity==='mythic')io.emit('announce',{text:`👑 ${a.displayName} が装備「${def.name}」を排出した！`,from:'system'});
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
    if (!a || a.isGuest) return socket.emit('notice', { msg: '❌ ゲストはトレードできない' });
    if (!target || !target.data.dataObj || target.data.dataObj.isGuest)
      return socket.emit('notice', { msg: '❌ 相手が見つからない（ゲストとはトレード不可）' });
    if (trades.has(socket.id) || trades.has(targetSid))
      return socket.emit('notice', { msg: '❌ すでにトレード中だ' });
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
      socket.emit('notice', { msg: '❌ その提示はできない（所持数を超えている）' });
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
      else if (p) io.to(room.code).emit('notice', { msg: `↩️ ${p.displayName} が離脱` });
    }
    socket.data.roomCode = null;
  }
  socket.on('enterBattle', (payload, ack) => {
    const a = requireAuth(ack); if (!a) return;
    const stage = (payload && payload.stage) || 'meadow';
    const difficulty = (payload && payload.difficulty) || 'easy';
    const mode = MODE_MAP[payload&&payload.mode]?payload.mode:'normal';
    const spectate=!!(payload&&payload.spectate);
    if (!STAGE_MAP[stage]) return cb(ack, { ok: false, error: 'そのステージは存在しない' });
    if (!DIFF_MAP[difficulty]) return cb(ack, { ok: false, error: 'その難易度は存在しない' });
    if (stage === 'xmas' && !XMAS_ACTIVE) return cb(ack, { ok: false, error: 'クリスマスイベントは開催されていない' });
    const unlock = STAGE_MAP[stage].unlock;
    if (unlock && !a.clearedStages.includes(unlock))
      return cb(ack, { ok: false, error: `「${STAGE_MAP[stage].name}」は未解放（「${STAGE_MAP[unlock].name}」でWave10クリアで解放）` });
    let code = String((payload && payload.roomCode) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (!code) code = crypto.randomBytes(3).toString('hex').toUpperCase();
    if (socket.data.roomCode && socket.data.roomCode !== code) leaveBattleInternal();
    let room = rooms.get(code);
    if (!room) room = newRoom(code, stage, difficulty, mode);
    else if (room.players.size === 0 && room.phase === 'over') resetRoom(room, stage, difficulty, mode);
    else if (room.players.size === 0 && room.wave === 0 && room.towers.size === 0) { room.stage = stage; room.difficulty = difficulty; room.mode=mode; }
    room.emptySince = null;
    if(spectate){
      room.spectators.set(socket.id,{displayName:a.displayName});
      socket.join(code);socket.data.roomCode=code;leaveLobby(socket);
      cb(ack,{ok:true,roomCode:code,stage:room.stage,difficulty:room.difficulty,mode:room.mode,spectate:true});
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
    io.to(code).emit('notice', { msg: restored ? `🔄 ${a.displayName} が戦線に復帰（${room.players.size}人）` : `⚔️ ${a.displayName} が参戦（${room.players.size}人）` });
    cb(ack, { ok: true, roomCode: code, stage: room.stage, difficulty: room.difficulty, mode: room.mode });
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
