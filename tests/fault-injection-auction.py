#!/usr/bin/env python3
"""Stage 8 fault injection: auction escrow / idempotency / concurrency / extension /
expiry settle / buy-now / unsold / cancel / restart / flag-off / ledger reconcile.
Run: ~/workspace/youtube-shorts/venv/bin/python tests/fault-injection-auction.py
Isolated copy under /tmp; production data untouched. File-store mode (no DATABASE_URL).
Auction duration is shortened via server env only (AUCTION_*), never by the client."""
import hashlib, json, os, shutil, subprocess, sys, time, urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = "/tmp/stage8-auction-app"
PORT = 3208
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)

SALT = "abcd1234abcd1234abcd1234abcd1234"
PW_HASH = hashlib.scrypt(b"pass1234", salt=SALT.encode(), n=16384, r=8, p=1, dklen=64).hex()
TODAY_JST = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")

def unit(lv=1, count=1, evo=0):
    return {"lv": lv, "count": count, "evo": evo, "trait": None, "shiny": False, "traitLock": False}

def seed_account(uid, name, gems, units, loadout):
    return {
        "id": uid, "name": uid, "displayName": name, "isGuest": False,
        "salt": SALT, "hash": PW_HASH, "tokenHash": None,
        "schemaVersion": 7, "flagsSeen": {}, "migratedV2": True,
        "coins": 1000, "gems": gems, "shards": 0, "ginger": 0, "xp": 0,
        "units": units, "loadout": loadout, "lastLogin": TODAY_JST, "loginStreak": 1,
        "ledgerRecent": [], "processedOps": {}, "pendingTx": None, "mailbox": [],
    }

def setup_app():
    if os.path.exists(APP):
        shutil.rmtree(APP)
    os.makedirs(APP + "/data")
    for f in ["server.js", "package.json", "release.json"]:
        shutil.copy(os.path.join(ROOT, f), APP)
    shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
    shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
    os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
    starters = {"vector": unit(), "blast": unit(), "frosty": unit()}
    accounts = {
        "seller1": seed_account("seller1", "SellerOne", 500,
            {"vector": unit(5, 3), "blast": unit(), "frosty": unit(),
             "phantom": unit(3, 2, 1), "nova": unit(7, 1, 2)},
            ["nova", "vector", "phantom"]),
        "seller2": seed_account("seller2", "SellerTwo", 500,
            {"vector": unit(1, 2), "blast": unit(), "frosty": unit(), "quake": unit(2, 2)},
            ["vector", "blast"]),
        "bidder1": seed_account("bidder1", "BidderOne", 1000, dict(starters), ["vector", "blast", "frosty"]),
        "bidder2": seed_account("bidder2", "BidderTwo", 1000, dict(starters), ["vector", "blast", "frosty"]),
        "bidder3": seed_account("bidder3", "BidderThree", 30, dict(starters), ["vector", "blast", "frosty"]),
    }
    json.dump(accounts, open(APP + "/data/accounts.json", "w"))

def start(extra_env=None):
    env = dict(os.environ, PORT=str(PORT),
               AUCTION_DURATION_MS="8000", AUCTION_EXTEND_WINDOW_MS="2500",
               AUCTION_EXTEND_MS="3000", AUCTION_MAX_EXTENSIONS="5", AUCTION_SWEEP_MS="400")
    env.pop("DATABASE_URL", None)
    env.pop("FLAG_AUCTION", None)
    if extra_env:
        env.update(extra_env)
    srv = subprocess.Popen(["node", "server.js"], cwd=APP, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(60):
        try:
            h = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/healthz", timeout=2))
            return srv, h
        except Exception:
            time.sleep(0.3)
    raise RuntimeError("server did not start")

def stop(srv):
    srv.terminate()
    try:
        srv.communicate(timeout=5)
    except Exception:
        srv.kill()

HARNESS = """
window.__h = { socks: {}, profiles: {},
  connect(id) { return new Promise(res => {
    const s = io({ transports: ['websocket', 'polling'] });
    s.on('profileUpdate', d => { if (d && d.profile) window.__h.profiles[id] = d.profile; });
    s.on('connect', () => s.emit('login',
      { id, password: 'pass1234', tabId: 'fault-' + id + '-' + Math.random() },
      r => { window.__h.socks[id] = s; window.__h.profiles[id] = r && r.profile; res(r); }));
  }); },
  emit(id, ev, payload) { return new Promise(res =>
    window.__h.socks[id].emit(ev, payload || {}, r => {
      if (r && r.profile) window.__h.profiles[id] = r.profile; res(r); })); },
  prof(id) { return window.__h.profiles[id]; },
};
"""

setup_app()
srv, h = start()
check("healthz stage14 + schema10 + auction flag",
      h.get("release") == "2026.12.26-stage14" and h.get("schemaVersion") == 10
      and h.get("flags", {}).get("auction") is True, str(h)[:160])

from playwright.sync_api import sync_playwright
errors = []
pw = sync_playwright().start()
browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--no-sandbox", "--enable-unsafe-swiftshader"])
page = browser.new_page(viewport={"width": 1040, "height": 585})
page.on("pageerror", lambda e: errors.append(str(e)))

def ev(js):
    return page.evaluate(js)

def emit(uid, event, payload=None):
    return ev(f"__h.emit({json.dumps(uid)}, {json.dumps(event)}, {json.dumps(payload or {})})")

def prof(uid):
    return ev(f"__h.prof({json.dumps(uid)})")

def gems(uid):
    return prof(uid)["gems"]

def unit_count(uid, unit_id):
    u = (prof(uid).get("units") or {}).get(unit_id)
    return u["count"] if u else 0

def listings(uid="seller1", payload=None):
    return emit(uid, "auctionListings", payload or {})

def wait_until(fn, timeout=20, interval=0.25):
    t0 = time.time()
    while time.time() - t0 < timeout:
        v = fn()
        if v:
            return v
        time.sleep(interval)
    return None

try:
    page.goto(f"http://127.0.0.1:{PORT}/healthz")
    page.add_script_tag(url=f"http://127.0.0.1:{PORT}/socket.io/socket.io.js")
    ev(HARNESS)
    for uid in ["seller1", "seller2", "bidder1", "bidder2", "bidder3"]:
        r = ev(f"__h.connect({json.dumps(uid)})")
        assert r and r.get("ok"), (uid, r)
    check("seeded logins + schema migrated to 10",
          all(prof(u)["schemaVersion"] == 10 for u in ["seller1", "bidder1"]),
          str(prof("seller1")["schemaVersion"]))
    check("seed balances", gems("seller1") == 500 and gems("bidder1") == 1000 and gems("bidder3") == 30)

    # --- Auction A: phantom, start 100, buyNow 500, client duration ignored ---
    r = emit("seller1", "auctionCreate",
             {"unitId": "phantom", "startPrice": 100, "buyNow": 500,
              "durationMs": 999999, "endsAt": 9999999999999, "opId": "op_auc_create_a1"})
    check("create A ok", r.get("ok"), str(r)[:160])
    auc_a = r["auction"]["id"]
    span = r["auction"]["endsAt"] - r["auction"]["createdAt"]
    check("client cannot set duration (server env 8s)", 7500 <= span <= 8500, f"span={span}")
    check("unit escrowed 2->1", unit_count("seller1", "phantom") == 1)
    r2 = emit("seller1", "auctionCreate",
              {"unitId": "vector", "startPrice": 10, "buyNow": 0, "opId": "op_auc_create_a2"})
    check("second listing rejected (1 slot)", not r2.get("ok") and unit_count("seller1", "vector") == 3,
          str(r2.get("error")))
    r = emit("seller1", "auctionBid", {"auctionId": auc_a, "amount": 100, "opId": "op_auc_self_001"})
    check("self bid rejected, no charge", not r.get("ok") and gems("seller1") == 500, str(r.get("error")))
    r = emit("bidder3", "auctionBid", {"auctionId": auc_a, "amount": 100, "opId": "op_auc_poor_001"})
    check("insufficient balance rejected, no negative", not r.get("ok") and gems("bidder3") == 30,
          str(r.get("error")))
    r = emit("bidder1", "auctionBid", {"auctionId": auc_a, "amount": 90, "opId": "op_auc_low_0001"})
    check("below start rejected", not r.get("ok") and gems("bidder1") == 1000, str(r.get("error")))

    # duplicate opId bid: escrow once
    r1 = emit("bidder1", "auctionBid", {"auctionId": auc_a, "amount": 100, "opId": "op_auc_bid_0001"})
    r2 = emit("bidder1", "auctionBid", {"auctionId": auc_a, "amount": 100, "opId": "op_auc_bid_0001"})
    check("duplicate opId bid escrows once",
          r1.get("ok") and r2.get("duplicate") and gems("bidder1") == 900,
          f"{gems('bidder1')} dup={r2.get('duplicate')}")

    # concurrent bids: bidder2 150 vs bidder1 raise 200 -> final 200 / bidder1, escrow exact
    res = ev(f"""Promise.all([
        __h.emit('bidder2','auctionBid',{{auctionId:{json.dumps(auc_a)},amount:150,opId:'op_auc_conc_b2'}}),
        __h.emit('bidder1','auctionBid',{{auctionId:{json.dumps(auc_a)},amount:200,opId:'op_auc_conc_b1'}})])""")
    lst = listings()["auctions"]
    cur = [x for x in lst if x["id"] == auc_a][0]
    check("concurrent bids: highest wins, escrow exact, loser not charged",
          cur["currentBid"] == 200 and cur["highBidderId"] == "bidder1"
          and gems("bidder1") == 800 and gems("bidder2") == 1000,
          f"cur={cur['currentBid']} b1={gems('bidder1')} b2={gems('bidder2')} oks={[x.get('ok') for x in res]}")

    # outbid refund + self-raise diff only
    r = emit("bidder2", "auctionBid", {"auctionId": auc_a, "amount": 250, "opId": "op_auc_bid_0002"})
    check("outbid refunds previous escrow immediately",
          r.get("ok") and gems("bidder2") == 750 and gems("bidder1") == 1000,
          f"b1={gems('bidder1')} b2={gems('bidder2')}")
    r = emit("bidder2", "auctionBid", {"auctionId": auc_a, "amount": 260, "opId": "op_auc_bid_0003"})
    check("self-raise escrows diff only", r.get("ok") and gems("bidder2") == 740, f"b2={gems('bidder2')}")

    # favorite set-idempotent + server search/filter
    emit("bidder1", "auctionFavorite", {"auctionId": auc_a, "fav": True})
    r = emit("bidder1", "auctionFavorite", {"auctionId": auc_a, "fav": True})
    check("favorite set twice stays single", (r.get("favorites") or []).count(auc_a) == 1, str(r.get("favorites")))
    found = listings("bidder1", {"q": "ファントム"})["auctions"]
    missing = listings("bidder1", {"rarity": "mythic"})["auctions"]
    check("search by name + rarity filter", len(found) == 1 and len(missing) == 0,
          f"found={len(found)} mythic={len(missing)}")

    # extension: bid inside last 2.5s extends endsAt by 3s
    ends_before = [x for x in listings()["auctions"] if x["id"] == auc_a][0]["endsAt"]
    def near_end():
        xs = [x for x in listings()["auctions"] if x["id"] == auc_a]
        return xs and (xs[0]["endsAt"] - int(time.time() * 1000) <= 2400)
    assert wait_until(near_end, timeout=10), "never reached extension window"
    r = emit("bidder1", "auctionBid", {"auctionId": auc_a, "amount": 300, "opId": "op_auc_bid_0004"})
    check("last-minute bid extends end +3s, loser refunded",
          r.get("ok") and r.get("extended") is True
          and r["auction"]["endsAt"] >= ends_before + 2500
          and gems("bidder1") == 700 and gems("bidder2") == 1000,
          f"extended={r.get('extended')} ends {ends_before}->{r.get('auction',{}).get('endsAt')}")

    # expiry settle via sweeper (offline-safe path; all parties just wait)
    gone = wait_until(lambda: not [x for x in listings()["auctions"] if x["id"] == auc_a], timeout=20)
    page.wait_for_timeout(600)
    hist = listings()["history"]
    sold_a = [x for x in hist if x["id"] == auc_a]
    check("expiry settle: seller net 285 (fee 15), winner unit, escrow kept",
          bool(gone) and gems("seller1") == 785 and gems("bidder1") == 700
          and unit_count("bidder1", "phantom") == 1 and unit_count("seller1", "phantom") == 1
          and sold_a and sold_a[0]["finalPrice"] == 300 and sold_a[0]["fee"] == 15,
          f"seller={gems('seller1')} b1={gems('bidder1')} hist={sold_a}")
    mail_titles = [m["title"] for m in prof("seller1").get("mailbox") or []]
    win_mail = [m["title"] for m in prof("bidder1").get("mailbox") or []]
    check("settle mail to seller + winner (visible at login)",
          any("オークション成立" in t for t in mail_titles)
          and any("オークション落札" in t for t in win_mail),
          f"{mail_titles[:2]} / {win_mail[:2]}")
    r = emit("bidder2", "auctionBid", {"auctionId": auc_a, "amount": 400, "opId": "op_auc_late_001"})
    check("bid after end rejected, no charge", not r.get("ok") and gems("bidder2") == 1000,
          str(r.get("error")))

    # --- restart: settle must not run twice ---
    stop(srv)
    srv, h = start()
    page.reload()
    page.add_script_tag(url=f"http://127.0.0.1:{PORT}/socket.io/socket.io.js")
    ev(HARNESS)
    for uid in ["seller1", "seller2", "bidder1", "bidder2", "bidder3"]:
        r = ev(f"__h.connect({json.dumps(uid)})")
        assert r and r.get("ok"), (uid, r)
    page.wait_for_timeout(1200)  # startup + periodic sweeper get their chance to double-settle
    hist = listings()["history"]
    check("restart + sweeper re-run: no double settle",
          gems("seller1") == 785 and gems("bidder1") == 700
          and unit_count("bidder1", "phantom") == 1
          and len([x for x in hist if x["id"] == auc_a]) == 1,
          f"seller={gems('seller1')} b1={gems('bidder1')}")

    # --- Auction B: last-copy listing (loadout removal) + buy-now + duplicate buy-now ---
    r = emit("seller1", "auctionCreate",
             {"unitId": "nova", "startPrice": 50, "buyNow": 120, "opId": "op_auc_create_b1"})
    auc_b = r["auction"]["id"]
    check("last-copy listing escrows unit + removes from loadout",
          r.get("ok") and unit_count("seller1", "nova") == 0
          and "nova" not in (prof("seller1").get("loadout") or []),
          f"loadout={prof('seller1').get('loadout')}")
    r1 = emit("bidder2", "auctionBuyNow", {"auctionId": auc_b, "opId": "op_auc_buynow_b"})
    r2 = emit("bidder2", "auctionBuyNow", {"auctionId": auc_b, "opId": "op_auc_buynow_b"})
    page.wait_for_timeout(800)
    check("buy-now settles immediately, duplicate opId no double charge/unit",
          r1.get("ok") and r1.get("settled") and r2.get("duplicate")
          and gems("bidder2") == 880 and gems("seller1") == 899
          and unit_count("bidder2", "nova") == 1,
          f"b2={gems('bidder2')} seller={gems('seller1')} fee={r1.get('fee')}")

    # --- Auction C: unsold returns unit ---
    r = emit("seller2", "auctionCreate",
             {"unitId": "quake", "startPrice": 80, "buyNow": 0, "opId": "op_auc_create_c1"})
    auc_c = r["auction"]["id"]
    check("create C escrows", r.get("ok") and unit_count("seller2", "quake") == 1)
    gone = wait_until(lambda: not [x for x in listings("seller2")["auctions"] if x["id"] == auc_c], timeout=15)
    page.wait_for_timeout(600)
    own_hist = prof("seller2").get("auctionHistory") or []
    check("unsold: unit returned, gems unchanged, history recorded",
          bool(gone) and unit_count("seller2", "quake") == 2 and gems("seller2") == 500
          and any(x["id"] == auc_c and x["outcome"] == "unsold" for x in own_hist),
          f"quake={unit_count('seller2','quake')} gems={gems('seller2')}")

    # --- Auction D: cancel without bids (duplicate cancel safe) ---
    r = emit("seller2", "auctionCreate",
             {"unitId": "vector", "startPrice": 10, "buyNow": 0, "opId": "op_auc_create_d1"})
    check("create D escrows", r.get("ok") and unit_count("seller2", "vector") == 1)
    r1 = emit("seller2", "auctionCancel", {"opId": "op_auc_cancel_d"})
    r2 = emit("seller2", "auctionCancel", {"opId": "op_auc_cancel_d"})
    check("cancel returns unit once (duplicate opId safe)",
          r1.get("ok") and r2.get("duplicate") and unit_count("seller2", "vector") == 2,
          f"vector={unit_count('seller2','vector')}")

    # --- Auction E: cancel with bid rejected, then expiry settle ---
    r = emit("seller2", "auctionCreate",
             {"unitId": "quake", "startPrice": 10, "buyNow": 0, "opId": "op_auc_create_e1"})
    auc_e = r["auction"]["id"]
    emit("bidder1", "auctionBid", {"auctionId": auc_e, "amount": 20, "opId": "op_auc_bid_e001"})
    r = emit("seller2", "auctionCancel", {"opId": "op_auc_cancel_e"})
    check("cancel with bid rejected, escrow intact",
          not r.get("ok") and gems("bidder1") == 680, str(r.get("error")))
    gone = wait_until(lambda: not [x for x in listings("seller2")["auctions"] if x["id"] == auc_e], timeout=15)
    page.wait_for_timeout(600)
    check("E settles: fee 1, seller +19, winner unit",
          bool(gone) and gems("seller2") == 519 and unit_count("bidder1", "quake") == 1,
          f"seller2={gems('seller2')}")

    # --- Flag off: new create/bid stopped, cancel + settle still safe ---
    r = emit("seller1", "auctionCreate",
             {"unitId": "vector", "startPrice": 10, "buyNow": 0, "opId": "op_auc_create_f1"})
    auc_f = r["auction"]["id"]
    emit("bidder1", "auctionBid", {"auctionId": auc_f, "amount": 20, "opId": "op_auc_bid_f001"})
    r = emit("seller2", "auctionCreate",
             {"unitId": "vector", "startPrice": 10, "buyNow": 0, "opId": "op_auc_create_g1"})
    check("create F/G before flag-off", bool(auc_f) and r.get("ok") and gems("bidder1") == 660)
    stop(srv)
    srv, h = start({"FLAG_AUCTION": "0"})
    check("flag off in healthz", h.get("flags", {}).get("auction") is False, str(h.get("flags")))
    page.reload()
    page.add_script_tag(url=f"http://127.0.0.1:{PORT}/socket.io/socket.io.js")
    ev(HARNESS)
    for uid in ["seller1", "seller2", "bidder1", "bidder2", "bidder3"]:
        r = ev(f"__h.connect({json.dumps(uid)})")
        assert r and r.get("ok"), (uid, r)
    r = emit("seller2", "auctionCreate",
             {"unitId": "blast", "startPrice": 10, "buyNow": 0, "opId": "op_auc_create_h1"})
    check("flag off: create rejected", not r.get("ok"), str(r.get("error")))
    r = emit("bidder2", "auctionBid", {"auctionId": auc_f, "amount": 30, "opId": "op_auc_bid_f002"})
    check("flag off: bid rejected, no charge", not r.get("ok") and gems("bidder2") == 880,
          str(r.get("error")))
    r = emit("seller2", "auctionCancel", {"opId": "op_auc_cancel_g"})
    check("flag off: no-bid cancel still returns unit",
          r.get("ok") and unit_count("seller2", "vector") == 2,
          f"vector={unit_count('seller2','vector')}")
    gone = wait_until(lambda: gems("seller1") == 918, timeout=15)
    page.wait_for_timeout(600)
    check("flag off: expiry settle + payout still happen (escrow not trapped)",
          bool(gone) and unit_count("bidder1", "vector") == 2 and gems("bidder1") == 660,
          f"seller1={gems('seller1')} b1={gems('bidder1')} vector={unit_count('bidder1','vector')}")
    check("final balances exact",
          (gems("seller1"), gems("bidder1"), gems("bidder2"), gems("bidder3"), gems("seller2"))
          == (918, 660, 880, 30, 519),
          str((gems("seller1"), gems("bidder1"), gems("bidder2"), gems("bidder3"), gems("seller2"))))
    check("JS errors 0", len(errors) == 0, "; ".join(errors[:3]))
finally:
    browser.close()
    pw.stop()
    stop(srv)

# --- ledger file: reasons, fee total, reconcile, uniqueness, non-negative ---
accs = json.load(open(APP + "/data/accounts.json"))
entries = [json.loads(l) for l in open(APP + "/data/ledger.jsonl") if l.strip()]
reasons = {}
for e in entries:
    reasons[e["reason"]] = reasons.get(e["reason"], 0) + e["amount"]
check("ledger has escrow/refund/settle/fee entries",
      all(k in reasons for k in ["auction-escrow", "auction-refund", "auction-settle", "auction-fee"]),
      str({k: reasons.get(k) for k in ["auction-escrow", "auction-refund", "auction-settle", "auction-fee"]}))
check("ledger fee total = 23 (15+6+1+1)", reasons.get("auction-fee") == -23, str(reasons.get("auction-fee")))
settle_gems = sum(e["amount"] for e in entries if e["reason"] == "auction-settle" and e["currency"] == "gems")
check("ledger settle gross gems = 460 (300+120+20+20)", settle_gems == 460, str(settle_gems))
check("ledger escrow net = -460 (300+120+20+20)",
      reasons.get("auction-escrow", 0) + reasons.get("auction-refund", 0) == -460,
      str(reasons.get("auction-escrow", 0) + reasons.get("auction-refund", 0)))
txids = [e["txId"] for e in entries]
check("ledger txIds unique", len(txids) == len(set(txids)), f"{len(entries)} entries")
all_ok = True
for uid, acc in accs.items():
    sums, chain_ok = {}, True
    for e in [x for x in entries if x["account"] == uid]:
        sums[e["currency"]] = sums.get(e["currency"], 0) + e["amount"]
        if e["balanceAfter"] != sums[e["currency"]] or e["balanceAfter"] < 0:
            chain_ok = False
    saved = {k: acc[k] for k in ("coins", "gems", "shards", "ginger")}
    if not (chain_ok and all(sums.get(k, 0) == v for k, v in saved.items())):
        all_ok = False
        print("  reconcile mismatch", uid, sums, saved)
check("ledger reconciles for every account, never negative", all_ok)
check("no auctionListing left dangling",
      all(not a.get("auctionListing") for a in accs.values()))

failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} PASS")
sys.exit(1 if failed else 0)
