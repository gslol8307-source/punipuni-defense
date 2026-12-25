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
  story: false,         // Phase 4: ストーリー（FLAG_STORY=0で停止）      // Phase 3: ワールドマップ（FLAG_WORLD_MAP=0で旧ステージ選択）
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
