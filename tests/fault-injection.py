#!/usr/bin/env python3
"""Phase 1 fault injection: opId idempotency, ledger reconcile, backup/restore, pending sweep.
Run: ~/workspace/youtube-shorts/venv/bin/python tests/fault-injection.py
Isolated copy under /tmp; production data untouched. File-store mode (no DATABASE_URL)."""
import json, os, shutil, subprocess, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = "/tmp/phase1-app"
PORT = 3201
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)

def setup_app():
    if os.path.exists(APP):
        shutil.rmtree(APP)
    os.makedirs(APP + "/data")
    for f in ["server.js", "package.json", "release.json"]:
        shutil.copy(os.path.join(ROOT, f), APP)
    shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
    shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
    os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
    json.dump({}, open(APP + "/data/accounts.json", "w"))

def start():
    env = dict(os.environ, PORT=str(PORT)); env.pop("DATABASE_URL", None)
    srv = subprocess.Popen(["node", "server.js"], cwd=APP, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(60):
        try:
            h = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/healthz", timeout=2))
            return srv, h
        except Exception:
            time.sleep(0.3)
    raise RuntimeError("server did not start")

setup_app()
srv, h = start()
check("healthz release + schema>=3", bool(h.get("release")) and h.get("schemaVersion", 0) >= 3, str(h)[:160])
balances = {}
try:
    from playwright.sync_api import sync_playwright
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--no-sandbox", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1040, "height": 585})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://127.0.0.1:{PORT}/")
        page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        page.wait_for_timeout(1500)
        r = page.evaluate("emitCb('register',{id:'faultuser1',password:'pass1234',displayName:'Fault',tabId:tabId()})")
        check("register", r.get("ok"), str(r)[:120])
        coins0 = r["profile"]["coins"]
        # duplicate opId: buySkin 300 coins, sent twice + concurrent pair
        op = "op_fault_buy_0001"
        r1 = page.evaluate(f"emitCb('buySkin',{{skinId:'skin_sakura',opId:'{op}'}})")
        r2 = page.evaluate(f"emitCb('buySkin',{{skinId:'skin_sakura',opId:'{op}'}})")
        c1, c2 = r1["profile"]["coins"], r2["profile"]["coins"]
        check("duplicate opId does not double-charge", r1.get("ok") and r2.get("duplicate") and c1 == coins0 - 300 == c2,
              f"{coins0}->{c1}->{c2}")
        # same opId, different target -> rejected, no charge
        r3 = page.evaluate(f"emitCb('buySkin',{{skinId:'skin_sky',opId:'{op}'}})")
        check("opId mismatch rejected", not r3.get("ok") and r3["profile"]["coins"] == c2, str(r3.get("error")))
        # concurrent identical opId (double-click race)
        res = page.evaluate("""Promise.all([
            emitCb('buySkin',{skinId:'skin_sky',opId:'op_fault_buy_0002'}),
            emitCb('buySkin',{skinId:'skin_sky',opId:'op_fault_buy_0002'})])""")
        oks = [x for x in res if x.get("ok")]
        coins_after = res[-1]["profile"]["coins"]
        check("concurrent same opId charges once", len(oks) == 2 and coins_after == c2 - 300,
              f"{c2}->{coins_after} {[(x.get(chr(39)+chr(39)) or x.get('ok'), x.get('duplicate')) for x in res]}")
        # redeem code duplicate opId (grant side)
        g1 = page.evaluate("emitCb('redeemCode',{code:'NEONSTART',opId:'op_fault_code_01'})")
        g2 = page.evaluate("emitCb('redeemCode',{code:'NEONSTART',opId:'op_fault_code_01'})")
        check("duplicate grant opId pays once",
              g1.get("ok") and g2.get("duplicate") and g1["profile"]["coins"] == g2["profile"]["coins"],
              f"{g1['profile']['coins']}->{g2['profile']['coins']}")
        # insufficient funds must not go negative
        for i in range(6):
            page.evaluate(f"emitCb('pullGacha',{{count:10,opId:'op_fault_gacha_{i}'}})")
        prof = page.evaluate("emitCb('claimAfk',{opId:'op_fault_afk_001'})")
        p = prof.get("profile") or {}
        check("balances never negative", all(p.get(k, 0) >= 0 for k in ("coins", "gems", "shards", "ginger")), str({k: p.get(k) for k in ("coins","gems","shards","ginger")}))
        check("ledgerRecent exposed", len(p.get("ledgerRecent") or []) > 0, f"{len(p.get('ledgerRecent') or [])} entries")
        balances = {k: p.get(k) for k in ("coins", "gems", "shards", "ginger")}
        # disconnect -> reconnect -> resend same opId still duplicate
        page.evaluate("S.socket.disconnect()"); page.wait_for_timeout(600)
        page.evaluate("S.socket.connect()")
        page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        page.wait_for_timeout(7000)
        page.evaluate("emitCb('login',{id:'faultuser1',password:'pass1234',tabId:tabId()})")
        r4 = page.evaluate("emitCb('redeemCode',{code:'NEONSTART',opId:'op_fault_code_01'})")
        check("resend after reconnect still duplicate", r4.get("duplicate") is True, str(r4)[:100])
        browser.close()
    check("JS errors 0", len(errors) == 0, "; ".join(errors[:3]))
finally:
    srv.terminate()
    try: srv.communicate(timeout=5)
    except Exception: srv.kill()

# ledger file reconcile: opening + entries == saved balances, txIds unique
acc = json.load(open(APP + "/data/accounts.json"))["faultuser1"]
entries = [json.loads(l) for l in open(APP + "/data/ledger.jsonl") if l.strip()]
mine = [e for e in entries if e["account"] == "faultuser1"]
txids = [e["txId"] for e in entries]
check("ledger txIds unique", len(txids) == len(set(txids)), f"{len(entries)} entries")
sums = {}
chain_ok = True
for e in mine:
    sums[e["currency"]] = sums.get(e["currency"], 0) + e["amount"]
    if e["balanceAfter"] != sums[e["currency"]] or e["balanceAfter"] < 0:
        chain_ok = False
saved = {k: acc[k] for k in ("coins", "gems", "shards", "ginger")}
check("ledger reconciles with saved balances", chain_ok and all(sums.get(k, 0) == v for k, v in saved.items()),
      f"ledger={sums} saved={saved}")
check("processedOps persisted", len(acc.get("processedOps") or {}) >= 3, f"{len(acc.get('processedOps') or {})} ops")
check("pendingTx cleared", acc.get("pendingTx") is None)

# backup / restore: copy data, wipe, restore, login and verify balances
backup = "/tmp/phase1-backup"
if os.path.exists(backup): shutil.rmtree(backup)
shutil.copytree(APP + "/data", backup)
# inject a stale pendingTx to prove startup sweep
data = json.load(open(backup + "/accounts.json"))
data["faultuser1"]["pendingTx"] = {"opId": "op_stale_0001", "event": "buySkin", "at": 1}
json.dump(data, open(backup + "/accounts.json", "w"))
shutil.rmtree(APP + "/data")
shutil.copytree(backup, APP + "/data")
srv, h = start()
try:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--no-sandbox", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1040, "height": 585})
        page.goto(f"http://127.0.0.1:{PORT}/")
        page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        page.wait_for_timeout(1500)
        r = page.evaluate("emitCb('login',{id:'faultuser1',password:'pass1234',tabId:tabId()})")
        p = r.get("profile") or {}
        check("restore: login + balances intact", r.get("ok") and all(p.get(k) == v for k, v in saved.items()),
              f"{ {k: p.get(k) for k in saved} } vs {saved}")
        r5 = page.evaluate("emitCb('redeemCode',{code:'NEONSTART',opId:'op_fault_code_01'})")
        check("restore: old opId still duplicate", r5.get("duplicate") is True)
        browser.close()
finally:
    srv.terminate()
    try: srv.communicate(timeout=5)
    except Exception: srv.kill()
acc2 = json.load(open(APP + "/data/accounts.json"))["faultuser1"]
check("startup sweep cleared stale pendingTx", acc2.get("pendingTx") is None)

failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} PASS")
sys.exit(1 if failed else 0)
