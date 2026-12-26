'use strict';
/* NEON DEFENSE Stage 11-14 pure logic (server authoritative, unit-testable).
 * Stage 11: shard exchange prices / limited-box weekly window.
 * Stage 12: home furniture grid / pets.
 * Stage 13: minigames (quiz / target / race) with server-side validation.
 * No currency is moved here; server.js applies results through the
 * ledger + opId idempotency middleware. Game currency only, no billing. */

const JST_MS = 9 * 3600000, DAY_MS = 86400000;
function jstTime(y, m, d, h) { return Date.UTC(y, m - 1, d, h || 0) - JST_MS; }

/* ===== Stage 11: shard exchange （交換所） =====
 * Price by rarity. Santa Farm keeps its own ginger exchange and is not
 * shard-exchangeable. Featured units are exchangeable like the rest. */
const EXCHANGE_PRICES = { common: 30, uncommon: 60, rare: 120, epic: 300,
  legend: 800, mythic: 2000, godly: 5000, exclusive: 2500, christmas: 2500 };
const EXCHANGE_EXCLUDED = ['santa_farm'];
function exchangePriceFor(unit) {
  if (!unit || EXCHANGE_EXCLUDED.includes(unit.id)) return null;
  const p = EXCHANGE_PRICES[unit.rarity];
  return typeof p === 'number' ? p : null;
}

/* ===== Stage 11: limited BOX weekly rotation =====
 * Two limited boxes alternate every week (Mon 00:00 JST boundary), so one
 * is always open with a visible remaining time and the other shows its
 * next start. Deterministic from server time; no manual toggle. */
const LIMITED_BOX_IDS = ['aurora', 'void'];
const LIMITED_EPOCH = jstTime(2026, 12, 21); // a Monday 00:00 JST
function limitedBoxWindow(now) {
  now = now || Date.now();
  const week = Math.floor((now - LIMITED_EPOCH) / (7 * DAY_MS));
  const startsAt = LIMITED_EPOCH + week * 7 * DAY_MS;
  const endsAt = startsAt + 7 * DAY_MS;
  const activeId = LIMITED_BOX_IDS[((week % 2) + 2) % 2];
  const nextId = LIMITED_BOX_IDS.find(id => id !== activeId);
  return { week, activeId, nextId, startsAt, endsAt,
    nextStartsAt: endsAt, nextEndsAt: endsAt + 7 * DAY_MS };
}
function limitedBoxState(boxId, now) {
  const w = limitedBoxWindow(now);
  if (boxId === w.activeId)
    return { limited: true, active: true, startsAt: w.startsAt, endsAt: w.endsAt };
  if (boxId === w.nextId)
    return { limited: true, active: false, startsAt: w.nextStartsAt, endsAt: w.nextEndsAt };
  return { limited: true, active: false, startsAt: null, endsAt: null };
}

/* ===== Stage 12: home furniture ===== */
const HOME_GRID = { w: 8, h: 6 };
const FURNITURE = [
  { id: 'rug_neon', name: 'ネオンラグ', price: 200, w: 2, h: 2, color: '#0ea5e9', kind: 'rug', desc: '光るライン入りのラグ' },
  { id: 'sofa', name: 'ソファ', price: 600, w: 2, h: 1, color: '#7c3aed', kind: 'sofa', desc: 'くつろぎソファ' },
  { id: 'table', name: 'テーブル', price: 350, w: 2, h: 1, color: '#b45309', kind: 'table', desc: '木目のテーブル' },
  { id: 'chair', name: 'チェア', price: 180, w: 1, h: 1, color: '#334155', kind: 'chair', desc: 'シンプルな椅子' },
  { id: 'lamp', name: 'ネオンランプ', price: 300, w: 1, h: 1, color: '#facc15', kind: 'lamp', desc: '暖かい光のランプ' },
  { id: 'plant', name: '観葉植物', price: 250, w: 1, h: 1, color: '#22c55e', kind: 'plant', desc: '緑のアクセント' },
  { id: 'shelf', name: '本棚', price: 700, w: 2, h: 1, color: '#92400e', kind: 'shelf', desc: '作戦資料の本棚' },
  { id: 'bed', name: 'ベッド', price: 900, w: 2, h: 2, color: '#2563eb', kind: 'bed', desc: 'ふかふかベッド' },
  { id: 'tv', name: 'モニター', price: 1100, w: 2, h: 1, color: '#475569', kind: 'tv', desc: 'バトル映像モニター' },
  { id: 'crystal', name: 'ネオンクリスタル', price: 1500, w: 1, h: 1, color: '#e879f9', kind: 'crystal', desc: '街の名産クリスタル' },
  { id: 'trophy', name: 'トロフィー台', price: 1300, w: 1, h: 1, color: '#f59e0b', kind: 'trophy', desc: '勝利の証を飾る台' },
  { id: 'arcade', name: 'アーケード筐体', price: 2000, w: 1, h: 1, color: '#f43f5e', kind: 'arcade', desc: 'ミニゲーム筐体' },
];
const FURNITURE_MAP = Object.fromEntries(FURNITURE.map(f => [f.id, f]));

/* Validate a whole layout at once (set semantics: resending the same
 * layout is a no-op). placed: [{id,x,y}], owned: {furnitureId: count}. */
function validatePlacement(placed, owned) {
  if (!Array.isArray(placed)) return { ok: false, error: '配置データがおかしい' };
  if (placed.length > HOME_GRID.w * HOME_GRID.h)
    return { ok: false, error: '配置数が多すぎる' };
  const cells = new Set(), used = {};
  const norm = [];
  for (const p of placed) {
    const def = p && FURNITURE_MAP[p.id];
    if (!def) return { ok: false, error: '存在しない家具だ' };
    const x = Math.floor(Number(p.x)), y = Math.floor(Number(p.y));
    if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 ||
        x + def.w > HOME_GRID.w || y + def.h > HOME_GRID.h)
      return { ok: false, error: def.name + ' が部屋からはみ出している' };
    used[def.id] = (used[def.id] || 0) + 1;
    if (used[def.id] > ((owned && owned[def.id]) || 0))
      return { ok: false, error: def.name + ' を持っていない分まで置けない' };
    for (let dy = 0; dy < def.h; dy++) for (let dx = 0; dx < def.w; dx++) {
      const key = (x + dx) + ',' + (y + dy);
      if (cells.has(key)) return { ok: false, error: '家具同士が重なっている' };
      cells.add(key);
    }
    norm.push({ id: def.id, x, y });
  }
  return { ok: true, placed: norm };
}

function defaultHome() {
  return { furniture: {}, placed: [], showcase: [], code: '' };
}
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function homeCodeFor(id) {
  let h = 2166136261;
  const s = 'home:' + String(id || 'guest');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let code = '';
  for (let i = 0; i < 6; i++) { code += CODE_CHARS[(h >>> (i * 5)) % CODE_CHARS.length]; }
  return code;
}
function sanitizeHome(home, units, accountId) {
  const out = defaultHome();
  if (home && typeof home === 'object') {
    if (home.furniture && typeof home.furniture === 'object')
      for (const [id, n] of Object.entries(home.furniture))
        if (FURNITURE_MAP[id] && typeof n === 'number' && n > 0)
          out.furniture[id] = Math.min(99, Math.floor(n));
    const v = validatePlacement(Array.isArray(home.placed) ? home.placed : [], out.furniture);
    out.placed = v.ok ? v.placed : [];
    if (Array.isArray(home.showcase))
      out.showcase = [...new Set(home.showcase.filter(id => units && units[id]))].slice(0, 3);
    if (typeof home.code === 'string' && /^[A-Z0-9]{4,10}$/.test(home.code)) out.code = home.code;
  }
  if (!out.code) out.code = homeCodeFor(accountId);
  return out;
}

/* ===== Stage 12: pets =====
 * Battle support is deliberately small: active pet adds +1..+5% coins to
 * battle rewards (server-calculated in grantReward) and gains exp.
 * Evolution stages consume shards (ledger via opId events). */
const PETS = [
  { id: 'pet_mochi', name: 'モチ', price: 800, color: '#f9a8d4', accent: '#ec4899', desc: 'もちもちの相棒' },
  { id: 'pet_pico', name: 'ピコロボ', price: 1200, color: '#7dd3fc', accent: '#0284c7', desc: '小型サポートロボ' },
  { id: 'pet_ember', name: 'エンバー', price: 2000, color: '#fb923c', accent: '#ea580c', desc: '小さな火の精' },
  { id: 'pet_frost', name: 'フロストン', price: 2000, color: '#bae6fd', accent: '#38bdf8', desc: '雪だるまの子' },
  { id: 'pet_void', name: 'ヴォイドキャット', price: 4000, color: '#a78bfa', accent: '#7c3aed', desc: '虚空から来た猫' },
  { id: 'pet_gold', name: 'ゴールドスライム', price: 6000, color: '#fde68a', accent: '#d97706', desc: '金色に光るスライム' },
];
const PET_MAP = Object.fromEntries(PETS.map(p => [p.id, p]));
const PET_STAGES = [
  { stage: 0, name: '幼体', expNeed: 30, shardCost: 20, coinBonusPct: 1 },
  { stage: 1, name: '成長体', expNeed: 90, shardCost: 60, coinBonusPct: 2 },
  { stage: 2, name: '進化体', expNeed: 220, shardCost: 150, coinBonusPct: 3 },
  { stage: 3, name: '究極体', expNeed: null, shardCost: null, coinBonusPct: 5 },
];
const PET_FEED = { coins: 100, exp: 10 };
function defaultPets() { return { owned: {}, active: '' }; }
function sanitizePets(pets) {
  const out = defaultPets();
  if (pets && typeof pets === 'object') {
    if (pets.owned && typeof pets.owned === 'object')
      for (const [id, p] of Object.entries(pets.owned)) {
        if (!PET_MAP[id] || !p || typeof p !== 'object') continue;
        out.owned[id] = {
          stage: Math.max(0, Math.min(3, Math.floor(p.stage) || 0)),
          exp: Math.max(0, Math.min(99999, Math.floor(p.exp) || 0)),
        };
      }
    if (typeof pets.active === 'string' && out.owned[pets.active]) out.active = pets.active;
  }
  return out;
}
function activePetBonusPct(pets) {
  if (!pets || !pets.active || !pets.owned[pets.active]) return 0;
  return PET_STAGES[pets.owned[pets.active].stage].coinBonusPct;
}
function gainPetExp(pets, amount) {
  if (!pets || !pets.active || !pets.owned[pets.active]) return 0;
  pets.owned[pets.active].exp += Math.max(0, Math.floor(amount) || 0);
  return pets.owned[pets.active].exp;
}

/* ===== Stage 13: minigames =====
 * Points are capped per day; rewards are coins/shards via ledger.
 * Quiz answers never leave the server. Target/race results are checked
 * against the server-issued session (counts, intervals, minimum time),
 * plus cooldown + daily play cap, so mashing/disconnect cannot duplicate. */
const MINIGAMES = [
  { id: 'quiz', name: 'ネオンクイズ', desc: 'ゲーム知識クイズ5問。正解ごとに10ポイント', maxPoints: 50 },
  { id: 'target', name: '的当て', desc: '現れる的を10個タップ。1個5ポイント', maxPoints: 50 },
  { id: 'race', name: 'チェックポイントレース', desc: '5つのチェックポイントを順にタップ。速いほど高得点', maxPoints: 50 },
];
const MINIGAME_MAP = Object.fromEntries(MINIGAMES.map(g => [g.id, g]));
const MINIGAME_DAILY_POINT_CAP = 300;
const MINIGAME_DAILY_PLAYS = 5; // per game per day
const MINIGAME_COOLDOWN_MS = 20000;
const MINIGAME_SESSION_MS = 180000;
function minigameConfigFromEnv(env) {
  const cd = Number(env && env.MINIGAME_COOLDOWN_MS);
  const plays = Number(env && env.MINIGAME_DAILY_PLAYS);
  return {
    cooldownMs: isFinite(cd) && cd >= 0 ? cd : MINIGAME_COOLDOWN_MS,
    dailyPlays: isFinite(plays) && plays > 0 ? Math.floor(plays) : MINIGAME_DAILY_PLAYS,
    dailyPointCap: MINIGAME_DAILY_POINT_CAP,
  };
}
function defaultMinigame() {
  return { date: '', points: 0, plays: {}, lastFinishAt: 0, totalPoints: 0 };
}
function sanitizeMinigame(mg) {
  const out = defaultMinigame();
  if (mg && typeof mg === 'object') {
    if (typeof mg.date === 'string') out.date = mg.date;
    if (typeof mg.points === 'number' && mg.points > 0) out.points = Math.floor(mg.points);
    if (mg.plays && typeof mg.plays === 'object')
      for (const [id, n] of Object.entries(mg.plays))
        if (MINIGAME_MAP[id] && typeof n === 'number' && n > 0) out.plays[id] = Math.floor(n);
    if (typeof mg.lastFinishAt === 'number') out.lastFinishAt = mg.lastFinishAt;
    if (typeof mg.totalPoints === 'number' && mg.totalPoints > 0) out.totalPoints = Math.floor(mg.totalPoints);
  }
  return out;
}
/* Reset the daily bucket in place when the JST date changes. */
function rollMinigameDay(mg, today) {
  if (mg.date !== today) { mg.date = today; mg.points = 0; mg.plays = {}; }
  return mg;
}
function minigameReward(points) {
  const p = Math.max(0, Math.floor(points) || 0);
  return { coins: p * 2, shards: Math.floor(p / 25) };
}

const QUIZ_BANK = [
  { q: '天井カウンターでLegend以上が確定するのは何回目？', choices: ['30回目', '50回目', '100回目', '10回目'], answer: 1 },
  { q: 'ピックアップが切り替わる間隔は？', choices: ['1時間ごと', '1日ごと', '1週間ごと', '固定'], answer: 0 },
  { q: '被りユニットを交換すると何が手に入る？', choices: ['ジェム', '欠片（シャード）', 'Token', 'コインだけ'], answer: 1 },
  { q: '島を解放する条件として正しいのは？', choices: ['課金する', '前島Wave10クリアか推奨Lv+2', 'クラン加入', 'ランキング1位'], answer: 1 },
  { q: '協力ダンジョンは全部で何Wave？', choices: ['3Wave', '5Wave', '10Wave', '20Wave'], answer: 1 },
  { q: '島ボスの装甲が壊れるのはHPが何%以下？', choices: ['80%', '50%', '20%', '壊れない'], answer: 1 },
  { q: 'シーズンの長さは？', choices: ['2週間', '4週間', '8週間', '1年'], answer: 2 },
  { q: 'オークションの手数料は？', choices: ['0%', '5%', '10%', '50%'], answer: 1 },
  { q: 'アリーナで賭け式にしていない理由として近いのは？', choices: ['経済を壊さないため', '実装が面倒', '報酬が多すぎる', '理由なし'], answer: 0 },
  { q: '進化IIIに必要なユニットLvは？', choices: ['Lv5', 'Lv10', 'Lv20', '不要'], answer: 1 },
  { q: '無料ボックスを開けられる間隔は？', choices: ['30分', '1時間', '4時間', '1日'], answer: 2 },
  { q: 'クラン対抗戦の週間報酬を受け取るのに必要な個人スコアは？', choices: ['10点', '50点', '500点', '不要'], answer: 1 },
];
function pickQuiz(seedNum, count) {
  const idx = QUIZ_BANK.map((_, i) => i);
  let s = (seedNum >>> 0) || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
  }
  return idx.slice(0, count || 5);
}
function gradeQuiz(questionIdx, answers) {
  if (!Array.isArray(questionIdx) || !Array.isArray(answers)) return { ok: false, error: '回答データがおかしい' };
  let correct = 0;
  questionIdx.forEach((qi, i) => {
    if (QUIZ_BANK[qi] && answers[i] === QUIZ_BANK[qi].answer) correct++;
  });
  return { ok: true, correct, points: correct * 10 };
}
/* Target session: server issues 10 positions; client reports hit times
 * (ms since start). Hits must be sequential, humanly spaced, in-window. */
function makeTargets(seedNum) {
  let s = (seedNum >>> 0) || 7;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  return Array.from({ length: 10 }, () => ({
    x: Math.round(8 + rnd() * 84), y: Math.round(12 + rnd() * 72),
  }));
}
function validateTargetHits(hitTimes, targetCount) {
  if (!Array.isArray(hitTimes)) return { ok: false, error: '記録データがおかしい' };
  if (hitTimes.length > targetCount) return { ok: false, error: '的の数を超えている' };
  let prev = 0;
  for (const t of hitTimes) {
    if (typeof t !== 'number' || !isFinite(t) || t < 0 || t > MINIGAME_SESSION_MS)
      return { ok: false, error: '記録の時刻がおかしい' };
    if (t - prev < 120) return { ok: false, error: '連打が速すぎる（記録を認められない）' };
    prev = t;
  }
  return { ok: true, hits: hitTimes.length, points: hitTimes.length * 5 };
}
/* Race: 5 checkpoints tapped in order. Minimum total/interval times make
 * scripted instant finishes invalid; points scale with finish time. */
const RACE_CHECKPOINTS = 5, RACE_MIN_TOTAL_MS = 2500, RACE_MIN_INTERVAL_MS = 250;
function validateRace(checkpointTimes) {
  if (!Array.isArray(checkpointTimes) || checkpointTimes.length !== RACE_CHECKPOINTS)
    return { ok: false, error: 'チェックポイントを全部通過してほしい' };
  let prev = 0;
  for (const t of checkpointTimes) {
    if (typeof t !== 'number' || !isFinite(t) || t > MINIGAME_SESSION_MS)
      return { ok: false, error: '記録の時刻がおかしい' };
    if (t - prev < RACE_MIN_INTERVAL_MS)
      return { ok: false, error: '速すぎる記録は認められない' };
    prev = t;
  }
  const total = checkpointTimes[RACE_CHECKPOINTS - 1];
  if (total < RACE_MIN_TOTAL_MS) return { ok: false, error: '速すぎる記録は認められない' };
  const points = total <= 4000 ? 50 : total <= 6000 ? 40 : total <= 9000 ? 30 : total <= 14000 ? 20 : 10;
  return { ok: true, totalMs: total, points };
}

module.exports = {
  EXCHANGE_PRICES, EXCHANGE_EXCLUDED, exchangePriceFor,
  LIMITED_BOX_IDS, limitedBoxWindow, limitedBoxState,
  HOME_GRID, FURNITURE, FURNITURE_MAP, validatePlacement,
  defaultHome, homeCodeFor, sanitizeHome,
  PETS, PET_MAP, PET_STAGES, PET_FEED, defaultPets, sanitizePets,
  activePetBonusPct, gainPetExp,
  MINIGAMES, MINIGAME_MAP, MINIGAME_DAILY_POINT_CAP, MINIGAME_DAILY_PLAYS,
  MINIGAME_COOLDOWN_MS, MINIGAME_SESSION_MS, minigameConfigFromEnv,
  defaultMinigame, sanitizeMinigame, rollMinigameDay, minigameReward,
  QUIZ_BANK, pickQuiz, gradeQuiz, makeTargets, validateTargetHits,
  RACE_CHECKPOINTS, validateRace,
};
