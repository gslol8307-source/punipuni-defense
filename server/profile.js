'use strict';
/* NEON DEFENSE profile/migration (Phase 0 split from server.js) */
const { RARITIES, RARITY_HP, DUP_SHARDS, UNIT_ROWS, PLACE_LIMITS, UNITS, STARTERS, GACHA_RATES, GACHA, BOXES, STAGES, STAGE_MAP, ISLANDS, ISLAND_MAP, STORY_MAP, DIFFICULTIES, DIFF_MAP, LOGIN_BONUS_TABLE, SKINS, QUESTS, ACHS, BP_TIERS, MODES, MODE_MAP, TRAITS, TRAIT_MAP, EQUIP_SLOTS, EQUIP_SLOT_LABEL, EQUIP_DEFS, EQUIP_MAP, EQUIP_GACHA, EQUIP_DISMANTLE, EQUIP_MAX_LV, equipScaledStats, equipBonus, grantEquip, CODES, COLLECTION_REWARDS, BEGINNER, challengeMod, OLD_UNIT_MAP, unitStats, pickupNow, catalogPayload, SEASON_REWARDS, seasonInfo, ensureSeasonData, eventCalendar, TITLES, TITLE_MAP, LOGIN_MILESTONES, freeBoxState, randomWorldEvent, collectionInfo, jstTime, STORY_CHAPTERS, EVOLUTION, synergyForLoadout } = require('./catalog');
const { FLAGS } = require('./infra');
const clanWarLib = require('./clanwar');
const arenaLib = require('./arena');
const life = require('./life');
const platform = require('./platform');
const ADMIN_ID = String(process.env.ADMIN_ID || 'nubi2079').toLowerCase();
const CURRENT_SCHEMA_VERSION = 11;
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
function titleEarned(a, t) {
  return !!(t && statValue(a, t.stat) >= t.target);
}
function titleFor(a) {
  /* Stage 7: 選択中の称号（獲得済みの場合のみ）を優先表示 */
  if (FLAGS.titles && a.selectedTitle && TITLE_MAP[a.selectedTitle] && titleEarned(a, TITLE_MAP[a.selectedTitle]))
    return TITLE_MAP[a.selectedTitle].name;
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
  if (a.schemaVersion < 5) {
    if (!a.storyProgress || typeof a.storyProgress !== 'object') a.storyProgress = { cleared: [], claimed: [] };
    a.schemaVersion = 5;
  }
  if (a.schemaVersion < 6) {
    /* v5 -> v6 (Stage 5/6): ダンジョン進行の器を追加するだけ。所持・残高は触らない。 */
    if (!a.dungeonProgress || typeof a.dungeonProgress !== 'object')
      a.dungeonProgress = { cleared: [], bestWave: {}, runs: 0, clears: 0 };
    a.schemaVersion = 6;
  }
  if (a.schemaVersion < 7) {
    /* v6 -> v7 (Stage 7): シーズン/称号/習慣系の器を追加するだけ。所持・残高は触らない。 */
    ensureSeasonData(a);
    if (typeof a.selectedTitle !== 'string') a.selectedTitle = '';
    if (typeof a.loginBest !== 'number') a.loginBest = a.loginStreak || 0;
    if (!Array.isArray(a.loginMilestonesClaimed)) a.loginMilestonesClaimed = [];
    if (typeof a.freeBoxLast !== 'number') a.freeBoxLast = 0;
    if (typeof a.worldEventClaimed !== 'string') a.worldEventClaimed = '';
    a.schemaVersion = 7;
  }
  if (a.schemaVersion < 8) {
    /* v7 -> v8 (Stage 8): オークションの器を追加するだけ。所持・残高は触らない。
     * auctionListing は出品中1件（ユニットと最高入札エスクローを保持）、
     * auctionFavorites はお気に入り出品ID、auctionHistory は自分の終了履歴。 */
    if (!('auctionListing' in a)) a.auctionListing = null;
    if (!Array.isArray(a.auctionFavorites)) a.auctionFavorites = [];
    if (!Array.isArray(a.auctionHistory)) a.auctionHistory = [];
    a.schemaVersion = 8;
  }
  if (a.schemaVersion < 9) {
    /* v8 -> v9 (Stage 9/10): クラン対抗戦/アリーナの器を追加するだけ。所持・残高は触らない。
     * clanWar は今週の所属固定と個人スコア、clanWarHistory は過去週の結果と受取記録、
     * clanBase は拠点カスタム、clanSince/clanHistory は所属固定判定用の所属履歴、
     * arena はレート・勝敗・初回到達報酬の受取記録。 */
    if (!a.clanWar || typeof a.clanWar !== 'object')
      a.clanWar = { weekId: '', lockedClan: '', score: 0, countedRuns: [] };
    if (!Array.isArray(a.clanWarHistory)) a.clanWarHistory = [];
    if (!('clanBase' in a)) a.clanBase = null;
    if (typeof a.clanSince !== 'number') a.clanSince = 0;
    if (!Array.isArray(a.clanHistory)) a.clanHistory = [];
    if (!a.arena || typeof a.arena !== 'object')
      a.arena = { rating: arenaLib.ARENA_START_RATING, wins: 0, losses: 0, draws: 0,
        streak: 0, bestStreak: 0, bestRating: arenaLib.ARENA_START_RATING,
        lastMatchAt: 0, dailyDate: '', dailyCount: 0, claimedRanks: [], history: [] };
    a.schemaVersion = 9;
  }
  if (a.schemaVersion < 10) {
    /* v9 -> v10 (Stage 11-13): 交換回数/ホーム/ペット/ミニゲームの器を追加するだけ。
     * 所持・残高・既存進行は触らない。 */
    if (typeof a.gachaExchangeCount !== 'number') a.gachaExchangeCount = 0;
    if (!a.home || typeof a.home !== 'object') a.home = life.defaultHome();
    if (!a.pets || typeof a.pets !== 'object') a.pets = life.defaultPets();
    if (!a.minigame || typeof a.minigame !== 'object') a.minigame = life.defaultMinigame();
    a.schemaVersion = 10;
  }
  if (a.schemaVersion < 11) {
    /* v10 -> v11 (NEON platform Ver.1.0): 共通アカウント/ゲーム別成績の器を追加するだけ。
     * 既存の所持・残高・進行は一切触らない。 */
    a.platform = platform.sanitizePlatform(a.platform);
    a.schemaVersion = 11;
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
  if (!a.boxTickets || typeof a.boxTickets !== 'object') a.boxTickets = {};
  for (const boxId of Object.keys(BOXES))
    if (typeof a.boxTickets[boxId] !== 'number' || a.boxTickets[boxId] < 0) a.boxTickets[boxId] = 0;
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
    const evo = Math.max(0, Math.min(3, Math.floor(u && u.evo) || 0)); // Stage 6: 進化IIIまで
    const trait=(u&&TRAIT_MAP[u.trait])?u.trait:null; const shiny=!!(u&&u.shiny); const traitLock=!!(u&&u.traitLock);
    if (converted[id]) {
      converted[id].count += count;
      converted[id].lv = Math.max(converted[id].lv, lv);
      converted[id].evo = Math.max(converted[id].evo, evo);
      if(trait&&!converted[id].trait)converted[id].trait=trait;
      converted[id].shiny=converted[id].shiny||shiny;
      converted[id].traitLock=converted[id].traitLock||traitLock;
    } else converted[id] = { lv, count, evo, trait, shiny, traitLock };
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
  if (!a.storyProgress || typeof a.storyProgress !== 'object') a.storyProgress = { cleared: [], claimed: [] };
  if (!Array.isArray(a.storyProgress.cleared)) a.storyProgress.cleared = [];
  if (!Array.isArray(a.storyProgress.claimed)) a.storyProgress.claimed = [];
  a.storyProgress.cleared = [...new Set(a.storyProgress.cleared.filter(id => STORY_MAP[id]))];
  a.storyProgress.claimed = [...new Set(a.storyProgress.claimed.filter(id => STORY_MAP[id]))];
  if (!a.dungeonProgress || typeof a.dungeonProgress !== 'object') a.dungeonProgress = { cleared: [], bestWave: {}, runs: 0, clears: 0 };
  if (!Array.isArray(a.dungeonProgress.cleared)) a.dungeonProgress.cleared = [];
  a.dungeonProgress.cleared = [...new Set(a.dungeonProgress.cleared.filter(id => ISLAND_MAP[id]))];
  if (!a.dungeonProgress.bestWave || typeof a.dungeonProgress.bestWave !== 'object') a.dungeonProgress.bestWave = {};
  for (const k of Object.keys(a.dungeonProgress.bestWave))
    if (!ISLAND_MAP[k] || typeof a.dungeonProgress.bestWave[k] !== 'number') delete a.dungeonProgress.bestWave[k];
  if (typeof a.dungeonProgress.runs !== 'number') a.dungeonProgress.runs = 0;
  if (typeof a.dungeonProgress.clears !== 'number') a.dungeonProgress.clears = 0;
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
  /* Stage 7 defaults (追加のみ) */
  ensureSeasonData(a);
  if(typeof a.selectedTitle!=='string')a.selectedTitle='';
  if(typeof a.loginBest!=='number')a.loginBest=a.loginStreak||0;
  a.loginBest=Math.max(a.loginBest,a.loginStreak||0);
  if(!Array.isArray(a.loginMilestonesClaimed))a.loginMilestonesClaimed=[];
  a.loginMilestonesClaimed=[...new Set(a.loginMilestonesClaimed.filter(d=>LOGIN_MILESTONES.some(m=>m.days===d)))];
  if(typeof a.freeBoxLast!=='number')a.freeBoxLast=0;
  if(typeof a.worldEventClaimed!=='string')a.worldEventClaimed='';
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
  /* Stage 9 defaults (追加のみ)。所属固定・スコア・受取記録は壊さない。 */
  if(!a.clanWar||typeof a.clanWar!=='object')a.clanWar={weekId:'',lockedClan:'',score:0,countedRuns:[]};
  if(typeof a.clanWar.weekId!=='string')a.clanWar.weekId='';
  if(typeof a.clanWar.lockedClan!=='string')a.clanWar.lockedClan='';
  if(typeof a.clanWar.score!=='number'||a.clanWar.score<0)a.clanWar.score=0;
  if(!Array.isArray(a.clanWar.countedRuns))a.clanWar.countedRuns=[];
  a.clanWar.countedRuns=[...new Set(a.clanWar.countedRuns.filter(x=>typeof x==='string'))].slice(-100);
  if(!Array.isArray(a.clanWarHistory))a.clanWarHistory=[];
  a.clanWarHistory=a.clanWarHistory.filter(h=>h&&typeof h.weekId==='string'&&typeof h.clan==='string').slice(-8);
  if(!a.clanBase||typeof a.clanBase!=='object')a.clanBase=null;
  else a.clanBase=clanWarLib.validClanBase(a.clanBase,UNITS); // showcaseは実在チェックのみ（他メンバー選択分を消さない）
  if(typeof a.clanSince!=='number')a.clanSince=0;
  if(!Array.isArray(a.clanHistory))a.clanHistory=[];
  a.clanHistory=a.clanHistory.filter(h=>h&&typeof h.name==='string').slice(-10);
  /* Stage 10 defaults (追加のみ)。レート・勝敗・受取記録は壊さない。 */
  if(!a.arena||typeof a.arena!=='object')a.arena={};
  const ar=a.arena;
  if(typeof ar.rating!=='number')ar.rating=arenaLib.ARENA_START_RATING;
  ar.rating=Math.max(0,Math.min(4000,Math.floor(ar.rating)));
  for(const k of['wins','losses','draws','streak','bestStreak','dailyCount'])
    if(typeof ar[k]!=='number'||ar[k]<0)ar[k]=0;
  if(typeof ar.bestRating!=='number')ar.bestRating=ar.rating;
  ar.bestRating=Math.max(ar.bestRating,ar.rating);
  if(typeof ar.lastMatchAt!=='number')ar.lastMatchAt=0;
  if(typeof ar.dailyDate!=='string')ar.dailyDate='';
  if(!Array.isArray(ar.claimedRanks))ar.claimedRanks=[];
  ar.claimedRanks=[...new Set(ar.claimedRanks.filter(id=>arenaLib.ARENA_RANKS.some(r=>r.id===id)))];
  if(!Array.isArray(ar.history))ar.history=[];
  ar.history=ar.history.filter(h=>h&&typeof h==='object').slice(0,20);
  if(!a.marketListing||typeof a.marketListing!=='object')a.marketListing=null;
  /* Stage 8 defaults (追加のみ)。出品レコード自体は壊さない（預かりユニット/エスクローの保全）。 */
  if(!a.auctionListing||typeof a.auctionListing!=='object')a.auctionListing=null;
  if(!Array.isArray(a.auctionFavorites))a.auctionFavorites=[];
  a.auctionFavorites=[...new Set(a.auctionFavorites.filter(x=>typeof x==='string'))].slice(0,100);
  if(!Array.isArray(a.auctionHistory))a.auctionHistory=[];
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
  if (a.selectedTitle && (!TITLE_MAP[a.selectedTitle] || !titleEarned(a, TITLE_MAP[a.selectedTitle])))
    a.selectedTitle = '';
  /* Stage 11-13 defaults (追加のみ)。配置/所持の不正値だけ落とし、正規データは壊さない。 */
  if (typeof a.gachaExchangeCount !== 'number' || a.gachaExchangeCount < 0) a.gachaExchangeCount = 0;
  a.home = life.sanitizeHome(a.home, a.units, a.id);
  a.pets = life.sanitizePets(a.pets);
  a.minigame = life.sanitizeMinigame(a.minigame);
  a.platform = platform.sanitizePlatform(a.platform);
  if (typeof a.lastLogin !== 'string') a.lastLogin = '';
  return a;
}
function freshData(id, displayName, isGuest) {
  const a = {
    id, name: displayName, displayName, isGuest: !!isGuest,
    bestWave: 0, gamesPlayed: 0, totalKills: 0, totalWavesCleared: 0,
    coins: 620, gems: 30, ginger: 0, shards: 0, xp: 0, pity: 0, totalGacha: 0,
    boxTickets: { lightning: 0, xmas: 0, aurora: 0, void: 0 },
    gachaExchangeCount: 0, home: life.defaultHome(), pets: life.defaultPets(), minigame: life.defaultMinigame(), platform: platform.defaultPlatform(),
    battlePass: { xp: 0, claimed: [] }, battlePassXp: 0,
    units: {}, loadout: [...STARTERS], clearedStages: [], islandProgress: { cleared: [], bestWave: {} },
    skinsOwned: ['skin_default'], skin: 'skin_default', dungeonProgress: { cleared: [], bestWave: {}, runs: 0, clears: 0 },
    questStats: { kills: 0, waves: 0, games: 0, coop: 0, gacha: 0 },
    daily: { date: todayJST(), waves: 0, kills: 0, games: 0, gacha: 0 },
    weekly: { week: weekKeyJST(), waves: 0, kills: 0, games: 0, gacha: 0 },
    claimedQuests: {}, claimedAch: {}, lastLogin: '', loginStreak: 0, loginBest: 0,
    selectedTitle: '', loginMilestonesClaimed: [], freeBoxLast: 0, worldEventClaimed: '',
    tradeHistory: [], adminHistory: [], migratedV2: true, createdAt: Date.now(), schemaVersion: CURRENT_SCHEMA_VERSION, flagsSeen: {},
  };
  for (const u of STARTERS) a.units[u] = { lv: 1, count: 1, evo: 0 };
  return ensureData(a, id);
}
function statValue(a, stat) {
  if (!a) return 0;
  const daily = a.daily || {}, weekly = a.weekly || {}, qs = a.questStats || {};
  switch (stat) {
    case 'd_waves': return daily.waves || 0;
    case 'd_kills': return daily.kills || 0;
    case 'd_games': return daily.games || 0;
    case 'd_gacha': return daily.gacha || 0;
    case 'w_waves': return weekly.waves || 0;
    case 'w_kills': return weekly.kills || 0;
    case 'w_games': return weekly.games || 0;
    case 'w_gacha': return weekly.gacha || 0;
    case 'bestWave': return a.bestWave || 0;
    case 'kills': return Math.max(qs.kills || 0, a.totalKills || 0);
    case 'games': return Math.max(qs.games || 0, a.gamesPlayed || 0);
    case 'coop': return qs.coop || 0;
    case 'gacha': return a.totalGacha || 0;
    case 'units': return Object.keys(a.units || {}).length;
    case 'level': return levelFromXp(a.xp);
    /* Stage 7 stats */
    case 'dungeonClears': return (a.dungeonProgress && a.dungeonProgress.clears) || 0;
    case 'islands': return ((a.islandProgress && a.islandProgress.cleared) || []).filter(id => id !== 'xmas_island').length;
    case 'story': return ((a.storyProgress && a.storyProgress.cleared) || []).length;
    case 'loginStreak': return a.loginStreak || 0;
    case 'loginBest': return Math.max(a.loginBest || 0, a.loginStreak || 0);
    case 'seasonPoints': return ensureSeasonData(a).points;
    case 'seasonLifetime': return ensureSeasonData(a).lifetimePoints;
    case 'collectionPct': return collectionInfo(a).pct;
    /* Stage 10 stats */
    case 'arenaRating': return (a.arena && a.arena.bestRating) || (a.arena && a.arena.rating) || 0;
    case 'arenaWins': return (a.arena && a.arena.wins) || 0;
    default: return 0;
  }
}
function questClaimed(a, q) {
  return q.kind === 'daily' ? a.claimedQuests[q.id] === todayJST()
    : q.kind === 'weekly' ? a.claimedQuests[q.id] === weekKeyJST()
    : !!a.claimedQuests[q.id];
}
function questList(a) {
  return QUESTS.map(q => {
    const progress = Math.min(statValue(a, q.stat), q.target);
    return {
      id: q.id, name: q.name, kind: q.kind, target: q.target, progress,
      remaining: Math.max(0, q.target - progress),
      coins: q.coins, gems: q.gems, xp: q.xp, claimed: questClaimed(a, q),
    };
  });
}
function achList(a) {
  return ACHS.map(q => {
    const progress = Math.min(statValue(a, q.stat), q.target);
    return {
      id: q.id, name: q.name, icon: q.icon || 'star', target: q.target, coins: q.coins, gems: q.gems,
      progress, remaining: Math.max(0, q.target - progress),
      earned: progress >= q.target, claimed: !!a.claimedAch[q.id],
    };
  });
}
function titleList(a) {
  return TITLES.map(t => {
    const progress = Math.min(statValue(a, t.stat), t.target);
    return { id: t.id, name: t.name, desc: t.desc, target: t.target, progress,
      remaining: Math.max(0, t.target - progress),
      earned: progress >= t.target, selected: a.selectedTitle === t.id };
  });
}
function loginInfo(a, now) {
  now = now || Date.now();
  const today = todayJST();
  const [y, m, d] = today.split('-').map(Number);
  const todayStart = jstTime(y, m, d);
  /* 今日ログイン済みなら明日中、まだなら今日中にログインしないと途切れる */
  const streakDeadline = a.lastLogin === today ? todayStart + 2 * 86400000 : todayStart + 86400000;
  const milestones = LOGIN_MILESTONES.map(ms => ({
    ...ms, claimed: a.loginMilestonesClaimed.includes(ms.days),
    reached: (a.loginStreak || 0) >= ms.days,
    remaining: Math.max(0, ms.days - (a.loginStreak || 0)),
  }));
  return { streak: a.loginStreak || 0, best: Math.max(a.loginBest || 0, a.loginStreak || 0),
    lastLogin: a.lastLogin || '', loggedInToday: a.lastLogin === today,
    streakDeadline, streakMsLeft: Math.max(0, streakDeadline - now),
    milestones, nextMilestone: milestones.find(ms => !ms.claimed) || null,
    claimableMilestone: milestones.find(ms => ms.reached && !ms.claimed) || null };
}
/* ===== 品質仕上げ: 次目標（短時間達成感） =====
 * 既存のクエスト/実績/称号/図鑑/シーズン/島/ストーリー/進化/天井から
 * 「あと少し」を最大5件に絞って返す。新規システム・新規セーブ項目は作らない。
 * クライアントは profile.nextGoals[]（label/progress/target/remaining/pct/
 * rewardText/claimable/hint）と profile.loadoutSynergy を表示する。 */
function rewardText(r) {
  const parts = [];
  if (r.coins) parts.push(r.coins + 'コイン');
  if (r.gems) parts.push(r.gems + 'ジェム');
  if (r.shards) parts.push('欠片' + r.shards);
  if (r.xp) parts.push('XP' + r.xp);
  return parts.join('・');
}
function nextGoals(a, now) {
  now = now || Date.now();
  const cand = [];
  const push = (kind, id, label, progress, target, reward, claimable, hint) => {
    if (!(target > 0)) return;
    const prog = Math.max(0, Math.min(progress || 0, target));
    cand.push({ kind, id, label, progress: prog, target,
      remaining: Math.max(0, target - prog),
      pct: Math.round(prog / target * 100),
      rewardText: reward || '', claimable: !!claimable, hint: hint || '' });
  };
  for (const q of questList(a)) if (!q.claimed)
    push('quest', q.id, q.name, q.progress, q.target, rewardText(q), q.progress >= q.target);
  for (const q of achList(a)) if (!q.claimed)
    push('achievement', q.id, q.name, q.progress, q.target, rewardText(q), q.earned);
  for (const t of titleList(a)) if (!t.earned &&
      !(TITLE_MAP[t.id] && TITLE_MAP[t.id].stat === 'arenaRating' && !((a.arena && a.arena.wins) || 0)))
    push('title', t.id, '称号「' + t.name + '」', t.progress, t.target, '', false, t.desc);
  for (const b of BEGINNER) if (!a.beginnerClaimed.includes(b.id)) {
    const prog = statValue(a, b.stat);
    push('beginner', b.id, '初心者ミッション: ' + b.name, prog, b.target, rewardText(b), prog >= b.target);
  }
  const col = collectionInfo(a);
  if (col.nextReward)
    push('collection', 'collection_' + col.nextReward.count,
      '図鑑' + col.nextReward.count + '種コレクション報酬', col.owned, col.nextReward.count,
      rewardText(col.nextReward), col.owned >= col.nextReward.count,
      'あと' + Math.max(0, col.nextReward.count - col.owned) + '種で報酬');
  const sData = ensureSeasonData(a, now);
  const sNext = SEASON_REWARDS.find(r => sData.points < r.points);
  const sClaimable = SEASON_REWARDS.find(r => sData.points >= r.points && !sData.claimed.includes(r.tier));
  if (sClaimable)
    push('season', 'season_' + sClaimable.tier, 'シーズン報酬 Tier' + sClaimable.tier + ' 受取可能',
      sClaimable.points, sClaimable.points, rewardText(sClaimable), true);
  else if (sNext)
    push('season', 'season_' + sNext.tier, 'シーズン報酬 Tier' + sNext.tier,
      sData.points, sNext.points, rewardText(sNext), false, 'あと' + (sNext.points - sData.points) + 'pt');
  const bp = a.battlePass || { xp: 0, claimed: [] };
  const bpClaimable = BP_TIERS.find(t => bp.xp >= t.needXp && !bp.claimed.includes(t.tier));
  const bpNext = BP_TIERS.find(t => bp.xp < t.needXp);
  if (bpClaimable)
    push('battlePass', 'bp_' + bpClaimable.tier, 'バトルパス Tier' + bpClaimable.tier + ' 受取可能',
      bpClaimable.needXp, bpClaimable.needXp, rewardText(bpClaimable), true);
  else if (bpNext)
    push('battlePass', 'bp_' + bpNext.tier, 'バトルパス Tier' + bpNext.tier,
      bp.xp, bpNext.needXp, rewardText(bpNext), false, 'あとXP' + (bpNext.needXp - bp.xp));
  const lv = levelFromXp(a.xp);
  push('level', 'level_' + (lv + 1), 'Lv' + (lv + 1) + '到達',
    a.xp - xpForLevel(lv), xpForLevel(lv + 1) - xpForLevel(lv), '', false,
    'あとXP' + (xpForLevel(lv + 1) - a.xp));
  const clearedIslands = (a.islandProgress && a.islandProgress.cleared) || [];
  const nextIsland = ISLANDS.filter(i => !i.event && !clearedIslands.includes(i.id))
    .sort((x, y) => x.no - y.no)[0];
  if (nextIsland) {
    const best = (a.islandProgress.bestWave || {})[nextIsland.id] || 0;
    push('island', nextIsland.id, nextIsland.name + ' 制圧（Wave10）', best, 10, '', false,
      best > 0 ? '最高Wave' + best + '、あと' + (10 - best) + 'Wave' : nextIsland.desc);
  }
  const clearedStory = (a.storyProgress && a.storyProgress.cleared) || [];
  const nextStory = STORY_CHAPTERS.find(c => !clearedStory.includes(c.id));
  if (nextStory)
    push('story', nextStory.id, nextStory.title + ' クリア', 0, 1, rewardText(nextStory.reward), false);
  /* 進化: Lv10到達済みで欠片待ち、またはLv8以上の育成中ユニットを1件だけ */
  let evoCand = null;
  for (const [unitId, u] of Object.entries(a.units || {})) {
    if (!UNITS[unitId] || (u.evo || 0) >= EVOLUTION.maxEvo) continue;
    if (u.lv >= EVOLUTION.requiredLv) {
      const cost = EVOLUTION.costs[u.evo || 0];
      const c = { unitId, progress: Math.min(a.shards || 0, cost), target: cost,
        claimable: (a.shards || 0) >= cost,
        label: UNITS[unitId].name + ' ' + EVOLUTION.names[(u.evo || 0) + 1] + 'へ進化',
        hint: (a.shards || 0) >= cost ? '今すぐ進化できる' : '欠片あと' + (cost - (a.shards || 0)) };
      if (!evoCand || c.claimable || c.progress / c.target > evoCand.progress / evoCand.target) evoCand = c;
    } else if (u.lv >= 8 && !evoCand) {
      evoCand = { unitId, progress: u.lv, target: EVOLUTION.requiredLv, claimable: false,
        label: UNITS[unitId].name + ' Lv10で進化解放', hint: 'あと' + (EVOLUTION.requiredLv - u.lv) + 'Lv' };
    }
  }
  if (evoCand) push('evolution', 'evo_' + evoCand.unitId, evoCand.label,
    evoCand.progress, evoCand.target, '', evoCand.claimable, evoCand.hint);
  if ((a.pity || 0) > 0)
    push('gacha', 'pity', 'ガチャ天井（Legend以上確定）', a.pity, GACHA.pityAt, '', false,
      'あと' + Math.max(1, GACHA.pityAt - a.pity) + '回で確定');
  const near = cand.filter(c => c.claimable || c.pct >= 40 || c.remaining <= 1);
  near.sort((x, y) => (y.claimable - x.claimable) || (y.pct - x.pct) || (x.remaining - y.remaining));
  const out = [], perKind = {};
  for (const c of near) {
    if (out.length >= 5) break;
    if ((perKind[c.kind] || 0) >= 2) continue;
    perKind[c.kind] = (perKind[c.kind] || 0) + 1;
    out.push(c);
  }
  return out;
}
function isAdminData(a) { return !!(a && !a.isGuest && a.id && String(a.id).toLowerCase() === ADMIN_ID); }
function publicProfile(a, now) {
  ensureData(a, a.id);
  now = now || Date.now();
  const lv = levelFromXp(a.xp);
  const sInfo = seasonInfo(now), sData = ensureSeasonData(a, now);
  const we = randomWorldEvent(now);
  const afkMins = Math.floor((now - (a.afkLast || now)) / 60000);
  return {
    id: a.id, displayName: a.displayName, name: a.displayName, schemaVersion: a.schemaVersion,
    isGuest: !!a.isGuest, isAdmin: isAdminData(a),
    coins: a.coins, gems: a.gems, shards: a.shards, ginger: a.ginger,
    boxTickets: { ...a.boxTickets },
    xp: a.xp, level: lv, xpInLevel: a.xp - xpForLevel(lv), xpNeed: xpForLevel(lv + 1) - xpForLevel(lv),
    title: titleFor(a), selectedTitle: a.selectedTitle || '', titles: titleList(a),
    season: { ...sInfo, points: sData.points, claimed: [...sData.claimed],
      history: sData.history.map(h => ({ ...h, claimed: [...(h.claimed || [])] })),
      lifetimePoints: sData.lifetimePoints, rewards: SEASON_REWARDS,
      nextReward: SEASON_REWARDS.find(r => sData.points < r.points) || null,
      claimable: SEASON_REWARDS.filter(r => sData.points >= r.points && !sData.claimed.includes(r.tier)).map(r => r.tier) },
    eventCalendar: eventCalendar(now),
    worldEvent: { ...we, claimed: !!(we.active && a.worldEventClaimed === we.active.slotId) },
    freeBox: freeBoxState(a, now),
    login: loginInfo(a, now),
    collection: collectionInfo(a),
    afk: { mins: Math.max(0, afkMins), cappedMins: Math.min(Math.max(0, afkMins), 720),
      ready: afkMins >= 10, nextAt: (a.afkLast || now) + 10 * 60000,
      msLeft: Math.max(0, (a.afkLast || now) + 10 * 60000 - now),
      coins: Math.min(Math.max(0, afkMins), 720) * 2,
      gems: Math.floor(Math.min(Math.max(0, afkMins), 720) / 120) },
    nextGoals: nextGoals(a, now), loadoutSynergy: synergyForLoadout(a.loadout),
    bestWave: a.bestWave, gamesPlayed: a.gamesPlayed, totalKills: a.totalKills,
    totalWavesCleared: a.totalWavesCleared, totalGacha: a.totalGacha, pity: a.pity,
    units: a.units, loadout: [...a.loadout],
    quests: questList(a), achievements: achList(a),
    battlePass: { xp: a.battlePass.xp, claimed: [...a.battlePass.claimed], tiers: BP_TIERS },
    loginStreak: a.loginStreak, clearedStages: [...a.clearedStages], islandProgress: { cleared: [...a.islandProgress.cleared], bestWave: { ...a.islandProgress.bestWave } }, storyProgress: { cleared: [...a.storyProgress.cleared], claimed: [...a.storyProgress.claimed] }, dungeonProgress: { cleared: [...a.dungeonProgress.cleared], bestWave: { ...a.dungeonProgress.bestWave }, runs: a.dungeonProgress.runs, clears: a.dungeonProgress.clears },
    skinsOwned: [...a.skinsOwned], skin: a.skin,
    tradeHistory: a.tradeHistory.slice(0, 20),
    ledgerRecent: (a.ledgerRecent || []).slice(0, 30),
    mailbox: a.mailbox.slice(0,50), mailCount: a.mailbox.filter(m=>!m.claimed).length,
    codesUsed: Object.keys(a.codesUsed), collectionClaimed:[...a.collectionClaimed],
    beginnerClaimed:[...a.beginnerClaimed], favorites:[...a.favorites], presets:a.presets.map(x=>[...x]),
    history:a.history.slice(0,30), pvpRating:a.pvpRating, pvpWins:a.pvpWins,
    clanName:a.clanName, clanContrib:a.clanContrib, marketListing:a.marketListing,
    /* Stage 9/10: 対抗戦の所属固定・個人スコアとアリーナのランク/勝敗（詳細は clanInfo/arenaInfo） */
    clanBase:a.clanBase,
    clanWar:{ weekId:a.clanWar.weekId, lockedClan:a.clanWar.lockedClan, score:a.clanWar.score,
      history:a.clanWarHistory.map(h=>({ weekId:h.weekId, clan:h.clan, score:h.score||0, claimed:!!h.claimed })) },
    arena:(()=>{ const ar=a.arena; const cfg=arenaLib.configFromEnv(process.env);
      const dailyCount=ar.dailyDate===todayJST()?ar.dailyCount:0;
      return { rating:ar.rating, bestRating:ar.bestRating, wins:ar.wins, losses:ar.losses, draws:ar.draws,
        streak:ar.streak, bestStreak:ar.bestStreak, claimedRanks:[...ar.claimedRanks],
        rank:arenaLib.rankFor(ar.rating), ranks:arenaLib.ARENA_RANKS,
        dailyLimit:cfg.dailyLimit, dailyCount, dailyLeft:Math.max(0,cfg.dailyLimit-dailyCount),
        cooldownMs:cfg.cooldownMs, cooldownLeftMs:Math.max(0,(ar.lastMatchAt||0)+cfg.cooldownMs-now),
        history:ar.history.slice(0,10) }; })(),
    auctionListing:a.auctionListing, auctionFavorites:[...a.auctionFavorites], auctionHistory:a.auctionHistory.slice(0,30),
    weeklyRankClaimed:a.weeklyRankClaimed, afkLast:a.afkLast, equipment:a.equipment, equipPity:a.equipPity,
    /* Stage 11-13: 交換回数/ホーム/ペット/ミニゲーム（日次は今日分だけ表示） */
    gachaExchangeCount:a.gachaExchangeCount,
    home:{ furniture:{...a.home.furniture}, placed:a.home.placed.map(x=>({...x})),
      showcase:[...a.home.showcase], code:a.home.code },
    pets:{ owned:JSON.parse(JSON.stringify(a.pets.owned)), active:a.pets.active,
      bonusPct:life.activePetBonusPct(a.pets) },
    minigame:(()=>{ const mg=a.minigame; const today=todayJST();
      const cfg=life.minigameConfigFromEnv(process.env);
      return { date:mg.date, points:mg.date===today?mg.points:0,
        plays:mg.date===today?{...mg.plays}:{}, totalPoints:mg.totalPoints,
        dailyPointCap:cfg.dailyPointCap, dailyPlays:cfg.dailyPlays,
        cooldownMs:cfg.cooldownMs,
        cooldownLeftMs:Math.max(0,(mg.lastFinishAt||0)+cfg.cooldownMs-now) }; })(),
    /* NEON platform Ver.1.0: 共通アカウント + ゲーム別成績 */
    platform: (()=>{ const pf=a.platform;
      return { icon:pf.icon, icons:platform.ICONS, games:platform.GAMES,
        recent:pf.recent.map(r=>({...r})),
        friends:[...pf.friends], friendReqIn:[...pf.friendReqIn], friendReqOut:[...pf.friendReqOut],
        notifications:pf.notifications.map(n=>({...n})),
        unread:pf.notifications.filter(n=>!n.read).length,
        run:{...pf.run}, arena2:{...pf.arena}, strike:{...pf.strike},
        achievements:platform.pfAchList(a) }; })(),
  };
}
module.exports = { CURRENT_SCHEMA_VERSION, migrateProfile, todayJST, weekKeyJST, levelFromXp, xpForLevel, titleFor, titleEarned, titleList, loginInfo, ensureData, freshData, statValue, questClaimed, questList, achList, isAdminData, publicProfile, nextGoals };
