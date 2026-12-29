'use strict';
/* NEON DEFENSE infra (Phase 0): release / protocol / feature flags / audit log.
 * フラグは環境変数 FLAG_<NAME>=0|1 で上書きできる（問題時に即停止するため）。
 */
const releaseInfo = require('../release.json');
const RELEASE = releaseInfo.release;
const PROTOCOL_VERSION = releaseInfo.protocolVersion;

const FLAGS = {
  perfOverlay: false,
  lazyModels: true,
  ledger: true,        // Phase 1: 通貨台帳（FLAG_LEDGER=0で停止可）
  opIdempotency: true, // Phase 1: opId冪等（FLAG_OP_IDEMPOTENCY=0で停止可）
  townLobby: true,     // Phase 2: 街ロビー（FLAG_TOWN_LOBBY=0で旧ロビー）
  worldMap: true,
  story: true,         // Phase 4: ストーリー（FLAG_STORY=0で停止）
  dungeon: true,       // Stage 5: 協力ダンジョン（FLAG_DUNGEON=0で停止）
  islandBoss: true,    // Stage 5: 島専用ボス（FLAG_ISLAND_BOSS=0で通常タイタン）
  growth: true,        // Stage 6: 進化III/装備セット/特性ロック/新スキン（FLAG_GROWTH=0で停止）
  season: true,        // Stage 7: 8週間シーズン（FLAG_SEASON=0で停止）
  eventCalendar: true, // Stage 7: サーバー時刻イベント（FLAG_EVENT_CALENDAR=0で停止）
  titles: true,        // Stage 7: 称号選択（FLAG_TITLES=0で停止）
  habits: true,        // Stage 7: 連続ログイン節目/無料箱/ランダムイベント（FLAG_HABITS=0で停止）
  auction: true,       // Stage 8: オークション（FLAG_AUCTION=0で新規出品/入札/即決を即停止。終了確定と返金は安全のため継続）
  clanWar: true,       // Stage 9: クラン対抗戦（FLAG_CLAN_WAR=0でスコア加算/報酬受取/拠点カスタムを即停止）
  arena: true,         // Stage 10: アリーナ（FLAG_ARENA=0で対戦を即停止）
  gachaExchange: true, // Stage 11: シャード交換所（FLAG_GACHA_EXCHANGE=0で交換を即停止）
  limitedBox: true,    // Stage 11: 期間限定BOX（FLAG_LIMITED_BOX=0で開封を即停止）
  home: true,          // Stage 12: マイホーム（FLAG_HOME=0で購入/配置/招待を即停止）
  pet: true,           // Stage 12: ペット（FLAG_PET=0で迎え入れ/進化/支援を即停止）
  minigame: true,      // Stage 13: ミニゲーム広場（FLAG_MINIGAME=0で開始/報酬を即停止）
  shortsLink: true,    // Stage 14: 動画チャンネル入口（FLAG_SHORTS_LINK=0で非表示）
  platform: true,      // NEON Ver.1.0: HUB/RUN/ARENA/STRIKE（FLAG_PLATFORM=0で停止）
  houkago: true,       // 放課後魔法アリーナ オンライン（FLAG_HOUKAGO=0で停止）
};
for (const name of Object.keys(FLAGS)) {
  const env = process.env['FLAG_' + name.replace(/([A-Z])/g, '_$1').toUpperCase()];
  if (env === '0' || env === 'false') FLAGS[name] = false;
  if (env === '1' || env === 'true') FLAGS[name] = true;
}
function flagOn(name) { return !!FLAGS[name]; }

/* 監査ログの土台: 直近500件をメモリ保持し、標準出力にも1行JSONで残す。
 * 通貨移動・取引・管理者操作の本格記録はPhase 1（台帳）で接続する。 */
const auditLog = [];
function audit(kind, detail) {
  const entry = { at: new Date().toISOString(), kind: String(kind || 'event'), detail: detail || {} };
  auditLog.push(entry);
  if (auditLog.length > 500) auditLog.splice(0, auditLog.length - 500);
  try { console.log('[audit]', JSON.stringify(entry)); } catch (e) { /* ignore */ }
  return entry;
}

function serverInfo() {
  return { release: RELEASE, protocolVersion: PROTOCOL_VERSION, flags: { ...FLAGS } };
}

module.exports = { RELEASE, PROTOCOL_VERSION, FLAGS, flagOn, audit, auditLog, serverInfo };
