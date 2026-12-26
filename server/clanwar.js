'use strict';
/* NEON DEFENSE clan war (Stage 9: クラン対抗戦)
 * 純粋ロジックのみ（アカウント走査・台帳・保存は server.js 側）。
 * 仕様:
 * - 週間スコア戦: 月曜0時JST〜翌月曜0時JST。バトル結果確定時に1回だけ
 *   （ランIDで重複防止）個人スコアへ加算し、クランスコアは所属固定
 *   メンバーの個人スコア合計。
 * - 開始時所属固定: 週開始時点で所属していたクランにのみスコア/報酬が付く。
 *   途中移籍してもその週は元のクランで固定（移籍先では二重取りできない）。
 *   週開始時点で未所属だった場合はその週は対象外（翌週から参加）。
 * - 対戦相手は決定的ペアリング（週IDで並びを回転）。相手不在（奇数/単独）
 *   の場合はCPU目標スコアとの勝負で成立させる。
 * - 報酬は試合ID（週ID×クラン）単位で一度だけ。claimed記録＋opId冪等。
 */
const JST_MS = 9 * 3600000, DAY_MS = 86400000, WEEK_MS = 7 * DAY_MS;

/* now を含む週間（月曜0時JST開始）。id は開始月曜日のJST日付で一意。 */
function clanWarWeek(now) {
  now = now || Date.now();
  const d = new Date(now + JST_MS);
  const dow = (d.getUTCDay() + 6) % 7; // 月曜=0
  const mondayJstMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dow * DAY_MS;
  const startsAt = mondayJstMs - JST_MS;
  const md = new Date(mondayJstMs);
  const id = 'CW' + md.getUTCFullYear() + '-' +
    String(md.getUTCMonth() + 1).padStart(2, '0') + '-' + String(md.getUTCDate()).padStart(2, '0');
  return { id, startsAt, endsAt: startsAt + WEEK_MS, serverNow: now };
}
function prevWeekId(weekId) {
  // 'CW2026-12-21' -> 1週間前の月曜日
  const m = /^CW(\d{4})-(\d{2})-(\d{2})$/.exec(String(weekId || ''));
  if (!m) return '';
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]) - WEEK_MS;
  const d = new Date(t);
  return 'CW' + d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') +
    '-' + String(d.getUTCDate()).padStart(2, '0');
}
function weekStartsAt(weekId) {
  const m = /^CW(\d{4})-(\d{2})-(\d{2})$/.exec(String(weekId || ''));
  if (!m) return 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) - JST_MS;
}

/* 週開始時点で所属していたクラン名（未所属なら ''）。
 * clanSince=現在のクランに入った時刻（0=不明=昔から所属とみなす）。
 * clanHistory=[{name,since,until}] 直近の所属履歴。 */
function lockedClanAt(a, weekStartMs) {
  if (!a) return '';
  const since = typeof a.clanSince === 'number' ? a.clanSince : 0;
  if (a.clanName && since <= weekStartMs) return a.clanName;
  const hist = Array.isArray(a.clanHistory) ? a.clanHistory : [];
  for (let i = hist.length - 1; i >= 0; i--) {
    const h = hist[i];
    if (h && h.name && (h.since || 0) <= weekStartMs && (h.until || 0) >= weekStartMs) return h.name;
  }
  return '';
}

/* バトル結果1回分のクランスコア。結果確定時（recordGameOver）にのみ呼ぶ。
 * Wave到達・撃破・勝利・ダンジョンクリアを評価する。 */
function battleScore(input) {
  const wave = Math.max(0, Math.floor(input.wave) || 0);
  const kills = Math.max(0, Math.floor(input.kills) || 0);
  let score = wave * 15 + kills * 2;
  if (input.won) score += 100;
  if (input.mode === 'dungeon' && input.won) score += 100; // ダンジョン制覇ボーナス
  if (input.mode === 'pvp' && input.pvpWon) score += 50;
  return score;
}

/* 決定的ペアリング: クラン名をソートし、週IDハッシュで回転して隣同士を組む。
 * 戻り値 Map clan -> opponentClan | null（奇数の余りはCPU戦）。 */
function hashStr(s) {
  let h = 2166136261;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function pairClans(clanNames, weekId) {
  const names = [...new Set((clanNames || []).filter(Boolean))].sort();
  const map = new Map();
  if (!names.length) return map;
  const rot = names.length > 1 ? hashStr(weekId) % names.length : 0;
  const ring = names.slice(rot).concat(names.slice(0, rot));
  for (let i = 0; i + 1 < ring.length; i += 2) {
    map.set(ring[i], ring[i + 1]);
    map.set(ring[i + 1], ring[i]);
  }
  if (ring.length % 2 === 1) map.set(ring[ring.length - 1], null);
  return map;
}

/* CPU目標スコア（相手不在時）。メンバー数に応じて決定的に決まる。
 * 1人で週に数回バトルすれば届く水準（Wave10クリア+撃破100≒350点/回）。 */
function cpuTargetScore(memberCount, weekId, clanName) {
  const n = Math.max(1, Math.floor(memberCount) || 1);
  const jitter = hashStr(weekId + ':' + clanName) % 201 - 100; // -100..+100
  return Math.max(200, 400 * n + jitter);
}

/* 勝敗判定。myScore/opponentScore（CPU戦は目標スコア）。 */
function warResult(myScore, opponentScore) {
  if (myScore > opponentScore) return 'win';
  if (myScore < opponentScore) return 'lose';
  return 'draw';
}

const WAR_REWARDS = {
  win:  { coins: 1500, gems: 30, shards: 40 },
  draw: { coins: 1000, gems: 20, shards: 25 },
  lose: { coins: 600,  gems: 10, shards: 15 },
};
const WAR_MIN_PERSONAL = 50; // 報酬受取に必要な個人スコア（放置・便乗防止）
/* 週間報酬。個人スコアボーナス（上限1000コイン）を上乗せする。 */
function warReward(result, personalScore) {
  const base = WAR_REWARDS[result] || WAR_REWARDS.lose;
  return {
    coins: base.coins + Math.min(1000, Math.max(0, Math.floor(personalScore) || 0)),
    gems: base.gems, shards: base.shards,
  };
}
function matchId(weekId, clanName) { return weekId + ':' + clanName; }

/* クラン拠点カスタムの選択肢（旗・色）。展示ユニットは所持ユニットから選ぶ。 */
const CLAN_FLAGS = [
  { id: 'bolt', name: '稲妻' }, { id: 'shield', name: '盾' }, { id: 'star', name: '星' },
  { id: 'crown', name: '王冠' }, { id: 'wave', name: '波' }, { id: 'flame', name: '炎' },
];
const CLAN_COLORS = ['#34d399', '#22d3ee', '#f43f5e', '#f59e0b', '#a78bfa', '#60a5fa', '#f472b6', '#e2e8f0'];
function validClanBase(base, ownedUnits) {
  if (!base || typeof base !== 'object') return null;
  const flag = CLAN_FLAGS.some(f => f.id === base.flag) ? base.flag : 'bolt';
  const color = CLAN_COLORS.includes(base.color) ? base.color : CLAN_COLORS[0];
  const showcase = (base.showcase && ownedUnits && ownedUnits[base.showcase]) ? base.showcase : '';
  return { flag, color, showcase };
}
function defaultClanBase() { return { flag: 'bolt', color: CLAN_COLORS[0], showcase: '' }; }

module.exports = {
  clanWarWeek, prevWeekId, weekStartsAt, lockedClanAt, battleScore,
  pairClans, cpuTargetScore, warResult, WAR_REWARDS, WAR_MIN_PERSONAL,
  warReward, matchId, CLAN_FLAGS, CLAN_COLORS, validClanBase, defaultClanBase, hashStr,
};
