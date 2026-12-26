'use strict';
/* NEON DEFENSE auction (Stage 8: マーケット拡張/オークション)
 * 純粋ロジックのみ（アカウント操作・台帳・保存は server.js 側）。
 * 確定仕様: 通貨ジェム / 手数料5% / 入札額エスクロー必須 / 期間24時間 /
 * 終了直前（残り2分以内）の入札で終了時刻+2分（延長上限あり）。
 * 期間等の短縮はサーバー環境変数でのみ可能で、クライアントからは指定できない。
 */
const FEE_RATE = 0.05;
const MAX_PRICE = 100000; // 既存マーケットの価格上限と同値

function clampInt(v, def, min, max) {
  const n = Math.floor(Number(v));
  if (!isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}
/* テスト用に期間を短くできるのはサーバー環境変数のみ。
 * 本番クライアントが期間・終了時刻を指定する経路は存在しない。 */
function configFromEnv(env) {
  env = env || {};
  return {
    durationMs: clampInt(env.AUCTION_DURATION_MS, 24 * 3600 * 1000, 1000, 7 * 24 * 3600 * 1000),
    extendWindowMs: clampInt(env.AUCTION_EXTEND_WINDOW_MS, 2 * 60 * 1000, 0, 3600 * 1000),
    extendMs: clampInt(env.AUCTION_EXTEND_MS, 2 * 60 * 1000, 0, 3600 * 1000),
    maxExtensions: clampInt(env.AUCTION_MAX_EXTENSIONS, 30, 0, 100),
    sweepMs: clampInt(env.AUCTION_SWEEP_MS, 5000, 250, 60000),
  };
}
/* 手数料5%（切り捨て。例: 100ジェム→手数料5・受取95 / 101→5・96） */
function feeFor(price) { return Math.floor(Math.max(0, Math.floor(price) || 0) * FEE_RATE); }
function netFor(price) { const p = Math.max(0, Math.floor(price) || 0); return p - feeFor(p); }

/* 次の入札に必要な最低額（初回は開始価格、以降は現在価格+1） */
function minNextBid(auction) {
  if (!auction) return 0;
  return auction.currentBid > 0 ? auction.currentBid + 1 : auction.startPrice;
}
/* 終了直前入札の延長判定。延長するなら新しい endsAt、しないなら null。
 * 上限: 延長回数 maxExtensions 回まで、かつ maxEndsAt を超えない。 */
function extensionFor(auction, now, cfg) {
  if (!auction || auction.state !== 'active') return null;
  const remain = auction.endsAt - now;
  if (remain <= 0 || remain > cfg.extendWindowMs) return null;
  if ((auction.extensions || 0) >= cfg.maxExtensions) return null;
  const next = Math.min(auction.endsAt + cfg.extendMs, auction.maxEndsAt || Infinity);
  return next > auction.endsAt ? next : null;
}
/* 出品価格の検証。buyNow は任意（0=なし）。指定時は開始価格より大きいこと。 */
function validatePrices(startPrice, buyNow) {
  const start = Math.floor(Number(startPrice) || 0);
  const buy = Math.floor(Number(buyNow) || 0);
  if (start < 1 || start > MAX_PRICE) return { ok: false, error: '開始価格は1〜' + MAX_PRICE + 'ジェムだ' };
  if (buy !== 0 && (buy <= start || buy > MAX_PRICE))
    return { ok: false, error: '即決価格は開始価格より大きく' + MAX_PRICE + 'ジェム以下だ（0でなし）' };
  return { ok: true, startPrice: start, buyNow: buy };
}
/* クライアントへ出す公開形（エスクロー内部情報やスナップショットは出さない） */
function publicAuction(sellerKey, sellerName, a) {
  return {
    id: a.id, sellerId: sellerKey, sellerName: sellerName || '',
    unitId: a.unitId, startPrice: a.startPrice, buyNow: a.buyNow || 0,
    currentBid: a.currentBid || 0,
    highBidderId: a.highBidder || null, highBidderName: a.highBidderName || '',
    bidCount: a.bidCount || 0,
    bids: (a.bids || []).slice(-20).map(b => ({ bidderId: b.bidderId, name: b.name, amount: b.amount, at: b.at })),
    state: a.state, createdAt: a.createdAt, endsAt: a.endsAt,
    extensions: a.extensions || 0, maxEndsAt: a.maxEndsAt,
    minNextBid: minNextBid(a),
  };
}
/* 終了後の価格履歴サマリ（出品者プロフィールの auctionHistory に保持し全体から集約） */
function historySummary(sellerKey, sellerName, a, outcome, now) {
  return {
    id: a.id, sellerId: sellerKey, sellerName: sellerName || '',
    unitId: a.unitId, outcome, // sold | unsold | cancelled
    finalPrice: outcome === 'sold' ? (a.finalPrice || a.currentBid || 0) : 0,
    fee: outcome === 'sold' ? (a.fee || 0) : 0,
    winnerId: outcome === 'sold' ? (a.winnerId || a.highBidder || null) : null,
    winnerName: outcome === 'sold' ? (a.winnerName || a.highBidderName || '') : '',
    bidCount: a.bidCount || 0, startPrice: a.startPrice, buyNow: a.buyNow || 0,
    createdAt: a.createdAt, endedAt: now,
  };
}

module.exports = {
  FEE_RATE, MAX_PRICE, configFromEnv, feeFor, netFor,
  minNextBid, extensionFor, validatePrices, publicAuction, historySummary,
};
