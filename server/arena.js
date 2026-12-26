'use strict';
/* NEON DEFENSE arena (Stage 10: 対人アリーナ)
 * 純粋ロジックのみ（相手選定の走査・台帳・保存は server.js 側）。
 * 仕様:
 * - 編成同士のオート対戦。サーバーで決定的シミュレーション
 *   （同じ編成・同じシードで結果とターンログが完全再現する）。
 * - 賭け式にしない。報酬はランク/称号/限定スキン中心＋小額の勝利報酬。
 *   ランク初回到達報酬は claimedRanks 記録＋opId冪等で二重なし。
 * - 連打防止: クールダウン＋1日回数制限（環境変数でのみ短縮可）。
 */
const { UNITS, unitStats, TRAIT_MAP } = require('./catalog');

const ARENA_RANKS = [
  { id: 'bronze',   name: 'ブロンズ',     min: 0,    color: '#cd7f32', reward: null },
  { id: 'silver',   name: 'シルバー',     min: 900,  color: '#c0c8d4', reward: null },
  { id: 'gold',     name: 'ゴールド',     min: 1100, color: '#fbbf24', reward: { coins: 1000, gems: 15, shards: 20 } },
  { id: 'platinum', name: 'プラチナ',     min: 1300, color: '#5eead4', reward: { coins: 2000, gems: 30, shards: 40 } },
  { id: 'diamond',  name: 'ダイヤモンド', min: 1500, color: '#7dd3fc', reward: { coins: 3500, gems: 50, shards: 70 } },
  { id: 'master',   name: 'マスター',     min: 1750, color: '#f472b6', reward: { coins: 6000, gems: 100, shards: 120, skin: 'skin_arena_master' } },
];
const ARENA_START_RATING = 1000;
function rankFor(rating) {
  let cur = ARENA_RANKS[0];
  for (const r of ARENA_RANKS) if (rating >= r.min) cur = r;
  const idx = ARENA_RANKS.indexOf(cur);
  const next = ARENA_RANKS[idx + 1] || null;
  return { ...cur, next: next ? { id: next.id, name: next.name, min: next.min, color: next.color } : null,
    toNext: next ? Math.max(0, next.min - rating) : 0 };
}

function clampInt(v, def, min, max) {
  const n = Math.floor(Number(v));
  if (!isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}
/* クールダウン/回数制限の短縮はサーバー環境変数のみ（クライアント指定不可）。 */
function configFromEnv(env) {
  env = env || {};
  return {
    cooldownMs: clampInt(env.ARENA_COOLDOWN_MS, 10000, 0, 3600000),
    dailyLimit: clampInt(env.ARENA_DAILY_LIMIT, 10, 1, 1000),
  };
}

/* 決定的RNG（mulberry32）。シード文字列から初期化する。 */
function hashSeed(s) {
  let h = 2166136261;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rngFromSeed(seed) {
  let t = hashSeed(seed) || 1;
  return function () {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/* 編成スナップショット [{unitId,lv,evo,trait,shiny}] -> 戦闘員。
 * farm系（攻撃0）は支援役: 回復と弱い攻撃で参加する。 */
function fighterOf(snap, side, idx) {
  const def = UNITS[snap.unitId];
  if (!def) return null;
  const st = unitStats(def, snap.lv || 1, snap.evo || 0);
  const trait = TRAIT_MAP[snap.trait] || null;
  const atkMul = trait ? trait.atk : 1;
  const rateMul = trait ? trait.rate : 1;
  const isFarm = def.role === 'farm' || st.atk <= 0;
  const atk = isFarm ? Math.max(5, Math.round((def.farm || 10) * 0.6)) : Math.round(st.atk * atkMul);
  return {
    side, idx, unitId: def.id, name: def.name, role: def.role, rarity: def.rarity,
    color: def.color, lv: snap.lv || 1, evo: snap.evo || 0, shiny: !!snap.shiny,
    atk, maxHp: st.hp, hp: st.hp,
    initiative: (2 - Math.min(1.9, def.rate * rateMul)) * 10 + def.range * 0.2,
    aoe: def.aoe > 0, chain: def.chain || 0, slow: def.slow > 0, farm: isFarm,
    slowed: false,
  };
}
function teamSnapshot(account) {
  const loadout = (account.loadout || []).filter(id => UNITS[id] && account.units && account.units[id]);
  return loadout.slice(0, 4).map(id => {
    const u = account.units[id];
    return { unitId: id, lv: u.lv || 1, evo: u.evo || 0, trait: u.trait || null, shiny: !!u.shiny };
  });
}

/* CPU編成（相手不在時）。自分のランク帯に合わせた固定編成。 */
const CPU_TEAMS = [
  { name: 'アリーナ・ルーキー', rating: 950,
    team: [{ unitId: 'vector', lv: 3 }, { unitId: 'bolt', lv: 3 }, { unitId: 'frosty', lv: 2 }] },
  { name: 'アリーナ・ファイター', rating: 1150,
    team: [{ unitId: 'stinger', lv: 5 }, { unitId: 'blast', lv: 5 }, { unitId: 'ranger', lv: 5 }, { unitId: 'frosty', lv: 4 }] },
  { name: 'アリーナ・エリート', rating: 1400,
    team: [{ unitId: 'phantom', lv: 7, evo: 1 }, { unitId: 'nova', lv: 7, evo: 1 }, { unitId: 'cryo', lv: 6 }, { unitId: 'guard', lv: 7 }] },
  { name: 'アリーナ・チャンピオン', rating: 1650,
    team: [{ unitId: 'railgun_ace', lv: 9, evo: 2 }, { unitId: 'galaxia', lv: 8, evo: 1 }, { unitId: 'arctica', lv: 8, evo: 1 }, { unitId: 'quake', lv: 8 }] },
  { name: 'アリーナ・レジェンド', rating: 1900,
    team: [{ unitId: 'zero_kaiser', lv: 10, evo: 2 }, { unitId: 'tempest', lv: 10, evo: 2 }, { unitId: 'glacier', lv: 10, evo: 1 }, { unitId: 'seraph', lv: 10, evo: 1 }] },
];
function cpuOpponent(myRating) {
  let best = CPU_TEAMS[0];
  for (const c of CPU_TEAMS)
    if (Math.abs(c.rating - myRating) < Math.abs(best.rating - myRating)) best = c;
  return { name: best.name, rating: best.rating, isCpu: true,
    team: best.team.map(t => ({ unitId: t.unitId, lv: t.lv || 1, evo: t.evo || 0, trait: null, shiny: false })) };
}

/* 決定的シミュレーション。同じ編成・同じシードで結果/ログが完全一致する。
 * ログは観戦リプレイ用（ターンごとに攻撃者/対象/ダメージ/残HP）。 */
const MAX_ROUNDS = 30;
function simulateArena(teamA, teamB, seed) {
  const rng = rngFromSeed(seed);
  const fighters = [
    ...teamA.map((s, i) => fighterOf(s, 'A', i)).filter(Boolean),
    ...teamB.map((s, i) => fighterOf(s, 'B', i)).filter(Boolean),
  ];
  const log = [];
  const alive = side => fighters.filter(f => f.side === side && f.hp > 0);
  let winner = null, rounds = 0;
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    rounds = round;
    const order = fighters.filter(f => f.hp > 0)
      .sort((x, y) => (y.initiative - (y.slowed ? 4 : 0)) - (x.initiative - (x.slowed ? 4 : 0))
        || (x.side < y.side ? -1 : 1) || x.idx - y.idx);
    for (const f of order) {
      if (f.hp <= 0) continue;
      const foes = alive(f.side === 'A' ? 'B' : 'A');
      if (!foes.length) break;
      if (f.farm) {
        // 支援役: 最も傷ついた味方を回復（満タンなら弱攻撃）
        const allies = alive(f.side).filter(x => x.hp < x.maxHp)
          .sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp || x.idx - y.idx);
        if (allies.length) {
          const t = allies[0];
          const heal = Math.min(t.maxHp - t.hp, Math.round(f.atk * 3 * (0.9 + rng() * 0.2)));
          t.hp += heal;
          log.push({ round, side: f.side, idx: f.idx, unitId: f.unitId, kind: 'heal',
            targetSide: t.side, targetIdx: t.idx, targetUnitId: t.unitId, dmg: -heal,
            targetHp: t.hp, targetMaxHp: t.maxHp });
          continue;
        }
      }
      // 対象: 最もHPの低い敵（同値は編成順で決定的）
      const targets = [...foes].sort((x, y) => x.hp - y.hp || x.idx - y.idx);
      const hits = f.aoe ? targets : targets.slice(0, 1 + (f.chain ? Math.min(f.chain, targets.length - 1) : 0));
      hits.forEach((t, hi) => {
        if (t.hp <= 0) return;
        const crit = rng() < 0.10;
        let dmg = f.atk * (0.85 + rng() * 0.3) * (crit ? 1.6 : 1);
        if (f.aoe) dmg *= 0.6;
        if (hi > 0) dmg *= Math.pow(0.6, hi); // 連鎖は減衰
        dmg = Math.max(1, Math.round(dmg));
        t.hp = Math.max(0, t.hp - dmg);
        if (f.slow && t.hp > 0) t.slowed = true;
        log.push({ round, side: f.side, idx: f.idx, unitId: f.unitId,
          kind: f.aoe ? 'aoe' : (hi > 0 ? 'chain' : (f.slow ? 'slow' : 'hit')),
          targetSide: t.side, targetIdx: t.idx, targetUnitId: t.unitId, dmg,
          crit: crit || undefined, ko: t.hp <= 0 || undefined,
          targetHp: t.hp, targetMaxHp: t.maxHp });
      });
    }
    for (const f of fighters) f.slowed = false;
    if (!alive('A').length || !alive('B').length) {
      winner = alive('A').length ? 'A' : (alive('B').length ? 'B' : 'draw');
      break;
    }
  }
  if (!winner) {
    const frac = side => {
      const fs = fighters.filter(f => f.side === side);
      const max = fs.reduce((s, f) => s + f.maxHp, 0) || 1;
      return fs.reduce((s, f) => s + Math.max(0, f.hp), 0) / max;
    };
    const fa = frac('A'), fb = frac('B');
    winner = Math.abs(fa - fb) < 0.001 ? 'draw' : (fa > fb ? 'A' : 'B');
  }
  const pub = f => ({ side: f.side, idx: f.idx, unitId: f.unitId, name: f.name, role: f.role,
    rarity: f.rarity, color: f.color, lv: f.lv, evo: f.evo, shiny: f.shiny,
    atk: f.atk, maxHp: f.maxHp, hp: Math.max(0, f.hp) });
  return { winner, rounds, seed: String(seed), log,
    teamA: fighters.filter(f => f.side === 'A').map(pub),
    teamB: fighters.filter(f => f.side === 'B').map(pub) };
}

/* Elo式レート変動。勝ちは最低+8、負けは最低-4（格下負けでも下がりすぎない）。 */
function ratingDelta(myRating, oppRating, result) {
  const expected = 1 / (1 + Math.pow(10, (oppRating - myRating) / 400));
  const score = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  let delta = Math.round(32 * (score - expected));
  if (result === 'win') delta = Math.max(8, delta);
  if (result === 'lose') delta = Math.min(-4, delta);
  return delta;
}
const MATCH_REWARDS = {
  win:  { coins: 150, gems: 3, shards: 5 },
  draw: { coins: 80,  gems: 1, shards: 2 },
  lose: { coins: 40,  gems: 0, shards: 1 },
};
/* 試合結果の適用（純粋）: arena状態と結果から、新状態・報酬・
 * 初回到達ランク報酬を返す。claimedRanks済みランクは二度と付かない。 */
function applyArenaResult(arena, oppRating, result, todayKey, now) {
  const before = arena.rating;
  const delta = ratingDelta(before, oppRating, result);
  const after = Math.max(0, before + delta);
  const claimed = [...(arena.claimedRanks || [])];
  const rankRewards = [];
  for (const r of ARENA_RANKS) {
    if (r.reward && after >= r.min && !claimed.includes(r.id)) {
      claimed.push(r.id);
      rankRewards.push({ rankId: r.id, rankName: r.name, ...r.reward });
    }
  }
  const dailyCount = arena.dailyDate === todayKey ? (arena.dailyCount || 0) + 1 : 1;
  const next = {
    rating: after,
    wins: (arena.wins || 0) + (result === 'win' ? 1 : 0),
    losses: (arena.losses || 0) + (result === 'lose' ? 1 : 0),
    draws: (arena.draws || 0) + (result === 'draw' ? 1 : 0),
    streak: result === 'win' ? (arena.streak || 0) + 1 : 0,
    bestStreak: Math.max(arena.bestStreak || 0, result === 'win' ? (arena.streak || 0) + 1 : 0),
    bestRating: Math.max(arena.bestRating || before, after),
    lastMatchAt: now, dailyDate: todayKey, dailyCount,
    claimedRanks: claimed,
    history: arena.history || [],
  };
  const reward = { ...MATCH_REWARDS[result] };
  for (const rr of rankRewards) {
    reward.coins += rr.coins || 0; reward.gems += rr.gems || 0; reward.shards += rr.shards || 0;
  }
  return { next, delta, reward, rankRewards,
    rankBefore: rankFor(before), rankAfter: rankFor(after) };
}

module.exports = {
  ARENA_RANKS, ARENA_START_RATING, rankFor, configFromEnv,
  hashSeed, rngFromSeed, fighterOf, teamSnapshot, CPU_TEAMS, cpuOpponent,
  MAX_ROUNDS, simulateArena, ratingDelta, MATCH_REWARDS, applyArenaResult,
};
