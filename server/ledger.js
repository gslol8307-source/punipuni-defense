'use strict';
/* NEON DEFENSE currency ledger (Phase 1: data safety)
 * - 全通貨変動を取引記録として残す。transactionId一意・1取引1回だけ適用。
 * - 残高スナップショットとの差分で変動を捕捉するので、既存ハンドラの
 *   直接加減算も漏れなく台帳化される（理由は操作コンテキストから付与）。
 * - マイナス残高は捕捉時点で巻き戻して監査に残す（永続化させない）。
 * - opId冪等: processedOps に event+対象指紋+結果を保存し、二重送信は
 *   再実行せず前回結果を返す。同じopIdで別操作は拒否。
 */
const crypto = require('crypto');
const CURRENCIES = ['coins', 'gems', 'shards', 'ginger']; // ginger=Token
const CURRENCY_LABEL = { coins: 'コイン', gems: 'ジェム', shards: 'シャード', ginger: 'Token' };

function balancesOf(a) {
  const b = {};
  for (const c of CURRENCIES) b[c] = (a && typeof a[c] === 'number' && isFinite(a[c])) ? Math.floor(a[c]) : 0;
  return b;
}
function newTxId() { return 'tx_' + Date.now().toString(36) + '_' + crypto.randomBytes(6).toString('hex'); }

/* 差分から台帳エントリを作る。マイナスになる通貨は巻き戻し対象として返す。 */
function diffEntries(accountKey, before, after, ctx) {
  const entries = [], rollbacks = [];
  for (const c of CURRENCIES) {
    const b = before[c] || 0;
    let aft = after[c] || 0;
    if (aft < 0) { rollbacks.push({ currency: c, attempted: aft, restored: b }); aft = b; }
    if (aft !== b) {
      entries.push({
        txId: newTxId(), account: accountKey, currency: c,
        amount: aft - b, balanceBefore: b, balanceAfter: aft,
        reason: (ctx && ctx.reason) || 'system',
        opId: (ctx && ctx.opId) || null,
        at: Date.now(),
      });
    }
  }
  return { entries, rollbacks };
}

/* opId検証: 形式・対応（event/対象指紋）を確認する */
function fingerprint(event, payload) {
  const p = { ...(payload || {}) };
  delete p.opId;
  return crypto.createHash('sha256').update(event + ':' + JSON.stringify(p)).digest('hex').slice(0, 24);
}
function validOpId(opId) { return typeof opId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(opId); }

/* processedOps の肥大化防止（直近max件だけ残す） */
function pruneProcessedOps(a, max) {
  const ops = a.processedOps || {};
  const keys = Object.keys(ops);
  if (keys.length <= max) return;
  keys.sort((x, y) => (ops[x].at || 0) - (ops[y].at || 0));
  for (const k of keys.slice(0, keys.length - max)) delete ops[k];
}

/* 未完了取引の掃除（sweeper）: 期限切れpendingTxを破棄して件数を返す。
 * 残高とprocessedOpsは同じプロフィールJSONで原子的に保存されるため、
 * pendingが残っている＝保存前に落ちた＝未適用。破棄して再送可能にする。 */
function sweepPending(accounts, maxAgeMs, now) {
  let swept = 0;
  for (const a of Object.values(accounts || {})) {
    if (a && a.pendingTx && (now - (a.pendingTx.at || 0)) > maxAgeMs) {
      a.pendingTx = null; swept++;
    }
  }
  return swept;
}

/* 台帳と残高の突合: 期首残高+台帳合計 == 現在残高 かを検証 */
function reconcile(opening, entries, current) {
  const sums = { ...opening };
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.txId)) return { ok: false, error: 'duplicate txId ' + e.txId };
    seen.add(e.txId);
    sums[e.currency] = (sums[e.currency] || 0) + e.amount;
    if (e.balanceAfter !== sums[e.currency]) return { ok: false, error: 'balance chain broken at ' + e.txId };
    if (e.balanceAfter < 0) return { ok: false, error: 'negative balance at ' + e.txId };
  }
  for (const c of CURRENCIES) {
    if ((sums[c] || 0) !== (current[c] || 0)) return { ok: false, error: `mismatch ${c}: ledger=${sums[c] || 0} current=${current[c] || 0}` };
  }
  return { ok: true };
}

module.exports = { CURRENCIES, CURRENCY_LABEL, balancesOf, newTxId, diffEntries, fingerprint, validOpId, pruneProcessedOps, sweepPending, reconcile };
