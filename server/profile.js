'use strict';
/* NEON DEFENSE profile/migration (Phase 0 split from server.js) */
const { RARITIES, RARITY_HP, DUP_SHARDS, UNIT_ROWS, PLACE_LIMITS, UNITS, STARTERS, GACHA_RATES, GACHA, BOXES, STAGES, STAGE_MAP, ISLANDS, ISLAND_MAP, DIFFICULTIES, DIFF_MAP, LOGIN_BONUS_TABLE, SKINS, QUESTS, ACHS, BP_TIERS, MODES, MODE_MAP, TRAITS, TRAIT_MAP, EQUIP_SLOTS, EQUIP_SLOT_LABEL, EQUIP_DEFS, EQUIP_MAP, EQUIP_GACHA, EQUIP_DISMANTLE, EQUIP_MAX_LV, equipScaledStats, equipBonus, grantEquip, CODES, COLLECTION_REWARDS, BEGINNER, challengeMod, OLD_UNIT_MAP, unitStats, pickupNow, catalogPayload } = require('./catalog');
const ADMIN_ID = String(process.env.ADMIN_ID || 'nubi2079').toLowerCase();
const CURRENT_SCHEMA_VERSION = 4;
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
  if ((a.bestWave || 0) >= 20) return 'ヴォイドを砕く者';
  if (lv >= 15) return 'レジェンド・コマンダー';
  if (lv >= 10) return 'ベテラン・コマンダー';
  if (lv >= 5) return '要塞の守護者';
  if (lv >= 2) return 'ルーキー・ディフェンダー';
  return '新兵';
}
function migrateProfile(a) {
  /* schemaVersionマイグレーション（追加のみ・削除/改名禁止）。
   * v1(無印) -> v2: schemaVersionとflagsSeenを追加するだけ。所持データは触らない。 */
  if (!a || typeof a !== 'object') return a;
  if (typeof a.schemaVersion !== 'number') a.schemaVersion = 1;
  if (a.schemaVersion < 2) {
    if (!a.flagsSeen || typeof a.flagsSeen !== 'object') a.flagsSeen = {};
    a.schemaVersion = 2;
  }
  if (a.schemaVersion < 3) {
    /* v2 -> v3 (Phase 1): 台帳・冪等用の器を追加するだけ。所持データは触らない。 */
    if (!Array.isArray(a.ledgerRecent)) a.ledgerRecent = [];
    if (!a.processedOps || typeof a.processedOps !== 'object') a.processedOps = {};
    if (!('pendingTx' in a)) a.pendingTx = null;
    a.schemaVersion = 3;
  }
  if (a.schemaVersion < 4) {
    /* v3 -> v4 (Phase 3): ワールドマップ進行の器を追加。既存クリア記録から初期移行するだけ。 */
    if (!a.islandProgress || typeof a.islandProgress !== 'object') a.islandProgress = { cleared: [], bestWave: {} };
    if (!Array.isArray(a.islandProgress.cleared)) a.islandProgress.cleared = [];
    if (!a.islandProgress.bestWave || typeof a.islandProgress.bestWave !== 'object') a.islandProgress.bestWave = {};
    const stageToIsland = { meadow: 'neon_meadow', desert: 'ember_dune', snow: 'frost_sector' };
    for (const st of (Array.isArray(a.clearedStages) ? a.clearedStages : [])) {
      const isl = stageToIsland[st];
      if (isl && !a.islandProgress.cleared.includes(isl)) a.islandProgress.cleared.push(isl);
    }
    a.schemaVersion = 4;
  }
  return a;
}
function ensureData(a, key) {
  if (!a || typeof a !== 'object') return a;
  migrateProfile(a);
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
  if (!Array.isArray(a.ledgerRecent)) a.ledgerRecent = [];
  if (!a.processedOps || typeof a.processedOps !== 'object') a.processedOps = {};
  if (!('pendingTx' in a)) a.pendingTx = null;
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
  if (!a.islandProgress || typeof a.islandProgress !== 'object') a.islandProgress = { cleared: [], bestWave: {} };
  if (!Array.isArray(a.islandProgress.cleared)) a.islandProgress.cleared = [];
  a.islandProgress.cleared = [...new Set(a.islandProgress.cleared.filter(id => ISLAND_MAP[id]))];
  if (!a.islandProgress.bestWave || typeof a.islandProgress.bestWave !== 'object') a.islandProgress.bestWave = {};
  for (const k of Object.keys(a.islandProgress.bestWave)) {
    if (!ISLAND_MAP[k] || typeof a.islandProgress.bestWave[k] !== 'number') delete a.islandProgress.bestWave[k];
  }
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
    units: {}, loadout: [...STARTERS], clearedStages: [], islandProgress: { cleared: [], bestWave: {} },
    skinsOwned: ['skin_default'], skin: 'skin_default',
    questStats: { kills: 0, waves: 0, games: 0, coop: 0, gacha: 0 },
    daily: { date: todayJST(), waves: 0, kills: 0, games: 0, gacha: 0 },
    weekly: { week: weekKeyJST(), waves: 0, kills: 0, games: 0, gacha: 0 },
    claimedQuests: {}, claimedAch: {}, lastLogin: '', loginStreak: 0,
    tradeHistory: [], adminHistory: [], migratedV2: true, createdAt: Date.now(), schemaVersion: CURRENT_SCHEMA_VERSION, flagsSeen: {},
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
    id: a.id, displayName: a.displayName, name: a.displayName, schemaVersion: a.schemaVersion,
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
    loginStreak: a.loginStreak, clearedStages: [...a.clearedStages], islandProgress: { cleared: [...a.islandProgress.cleared], bestWave: { ...a.islandProgress.bestWave } },
    skinsOwned: [...a.skinsOwned], skin: a.skin,
    tradeHistory: a.tradeHistory.slice(0, 20),
    ledgerRecent: (a.ledgerRecent || []).slice(0, 30),
    mailbox: a.mailbox.slice(0,50), mailCount: a.mailbox.filter(m=>!m.claimed).length,
    codesUsed: Object.keys(a.codesUsed), collectionClaimed:[...a.collectionClaimed],
    beginnerClaimed:[...a.beginnerClaimed], favorites:[...a.favorites], presets:a.presets.map(x=>[...x]),
    history:a.history.slice(0,30), pvpRating:a.pvpRating, pvpWins:a.pvpWins,
    clanName:a.clanName, clanContrib:a.clanContrib, marketListing:a.marketListing,
    weeklyRankClaimed:a.weeklyRankClaimed, afkLast:a.afkLast, equipment:a.equipment, equipPity:a.equipPity,
  };
}
module.exports = { CURRENT_SCHEMA_VERSION, migrateProfile, todayJST, weekKeyJST, levelFromXp, xpForLevel, titleFor, ensureData, freshData, statValue, questClaimed, questList, achList, isAdminData, publicProfile };
