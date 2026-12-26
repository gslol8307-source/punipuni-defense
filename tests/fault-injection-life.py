#!/usr/bin/env python3
"""Stage 11-13 fault injection: shard exchange double-execution / limited box
window / furniture purchase+placement / home visit+invite / pet adopt-feed-
evolve / minigame session consumption, mashing rejection, daily cap /
ledger reasons / flag-off / restart persistence.
Run: ~/workspace/youtube-shorts/venv/bin/python tests/fault-injection-life.py
Isolated copy under /tmp; production data untouched. File-store mode.
Minigame cooldown/daily plays shortened via server env only."""
import hashlib, json, os, shutil, subprocess, sys, time, urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = "/tmp/stage11-life-app"
PORT = 3211
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)

SALT = "abcd1234abcd1234abcd1234abcd1234"
PW_HASH = hashlib.scrypt(b"pass1234", salt=SALT.encode(), n=16384, r=8, p=1, dklen=64).hex()
JST = timezone(timedelta(hours=9))
TODAY_JST = datetime.now(JST).strftime("%Y-%m-%d")

def unit(lv=1, count=1, evo=0):
    return {"lv": lv, "count": count, "evo": evo, "trait": None, "shiny": False, "traitLock": False}

def seed(uid, name, **kw):
    a = {
        "id": uid, "name": uid, "displayName": name, "isGuest": False,
        "salt": SALT, "hash": PW_HASH, "tokenHash": None,
        "schemaVersion": 9, "flagsSeen": {}, "migratedV2": True,
        "coins": 5000, "gems": 200, "shards": 1000, "ginger": 0, "xp": 0, "pity": 17,
        "units": {"vector": unit(), "blast": unit(), "frosty": unit()},
        "loadout": ["vector", "blast", "frosty"],
        "lastLogin": TODAY_JST, "loginStreak": 1,
        "ledgerRecent": [], "processedOps": {}, "pendingTx": None, "mailbox": [],
        "clanName": "", "clanContrib": 0,
    }
    a.update(kw)
    return a

def setup_app():
    if os.path.exists(APP):
        shutil.rmtree(APP)
    os.makedirs(APP + "/data")
    for f in ["server.js", "package.json", "release.json"]:
        shutil.copy(os.path.join(ROOT, f), APP)
    shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
    shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
    os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
    json.dump({"alice1": seed("alice1", "Alice"), "bob1": seed("bob1", "Bob")},
              open(APP + "/data/accounts.json", "w"))

def start(extra_env=None):
    env = dict(os.environ, PORT=str(PORT),
               MINIGAME_COOLDOWN_MS="0", MINIGAME_DAILY_PLAYS="2")
    env.pop("DATABASE_URL", None)
    for k in list(env):
        if k.startswith("FLAG_"):
            env.pop(k)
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
window.__h = { socks: {}, profiles: {}, catalogs: {}, invites: {}, lobby: {},
  connect(id) { return new Promise(res => {
    const s = io({ transports: ['websocket', 'polling'] });
    s.on('catalog', c => { window.__h.catalogs[id] = c; });
    s.on('profileUpdate', d => { if (d && d.profile) window.__h.profiles[id] = d.profile; });
    s.on('homeInvite', d => { window.__h.invites[id] = d; });
    s.on('lobbyState', d => { window.__h.lobby[id] = d; });
    s.on('connect', () => s.emit('login',
      { id, password: 'pass1234', tabId: 'life-' + id + '-' + Math.random() },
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
check("healthz stage14 + schema10 + life flags",
      h.get("release") == "2026.12.26-stage14" and h.get("schemaVersion") == 10
      and all(h.get("flags", {}).get(f) is True
              for f in ["gachaExchange", "limitedBox", "home", "pet", "minigame", "shortsLink"]),
      str(h)[:220])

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

try:
    page.goto(f"http://127.0.0.1:{PORT}/healthz")
    page.add_script_tag(url=f"http://127.0.0.1:{PORT}/socket.io/socket.io.js")
    ev(HARNESS)
    for uid in ["alice1", "bob1"]:
        r = ev(f"__h.connect({json.dumps(uid)})")
        assert r and r.get("ok"), (uid, r)
    page.wait_for_timeout(600)
    check("seeded logins + schema migrated to 10 + pity preserved",
          prof("alice1")["schemaVersion"] == 10 and prof("alice1")["pity"] == 17
          and prof("alice1")["home"]["code"],
          str(prof("alice1")["home"]))

    # --- Stage 11: shard exchange double-execution ---
    ex1 = emit("alice1", "exchangeUnit", {"unitId": "railgun_ace", "opId": "op_life_ex1"})
    ex2 = emit("alice1", "exchangeUnit", {"unitId": "railgun_ace", "opId": "op_life_ex1"})
    check("exchange same opId twice charges once",
          ex1.get("ok") and ex2.get("duplicate")
          and ex1["profile"]["shards"] == 200 and ex2["profile"]["shards"] == 200
          and ex2["profile"]["units"]["railgun_ace"]["count"] == 1
          and ex2["profile"]["gachaExchangeCount"] == 1,
          f"shards {ex1['profile']['shards']} -> {ex2['profile']['shards']}")
    ex3 = emit("alice1", "exchangeUnit", {"unitId": "galaxia"})
    check("exchange insufficient shards rejected (no negative)",
          not ex3.get("ok") and prof("alice1")["shards"] == 200, str(ex3.get("error")))
    ex4 = emit("alice1", "exchangeUnit", {"unitId": "santa_farm"})
    check("exchange excluded unit rejected", not ex4.get("ok"), str(ex4.get("error")))

    # --- Stage 11: limited box window + double open ---
    cat = ev("__h.catalogs['alice1']")
    active = "aurora" if cat["boxes"]["aurora"]["active"] else "void"
    inactive = "void" if active == "aurora" else "aurora"
    check("exactly one limited box active with endsAt",
          cat["boxes"][active]["active"] and not cat["boxes"][inactive]["active"]
          and cat["boxes"][active]["endsAt"] > cat["serverNow"]
          and cat["boxes"][inactive]["startsAt"] == cat["boxes"][active]["endsAt"],
          f"active={active}")
    bad = emit("alice1", "openBox", {"boxId": inactive, "count": 1})
    check("inactive limited box rejected", not bad.get("ok"), str(bad.get("error")))
    ob1 = emit("alice1", "openBox", {"boxId": active, "count": 1, "opId": "op_life_box1"})
    ob2 = emit("alice1", "openBox", {"boxId": active, "count": 1, "opId": "op_life_box1"})
    check("limited box same opId twice charges gems once",
          ob1.get("ok") and ob2.get("duplicate")
          and ob1["profile"]["gems"] == 140 and ob2["profile"]["gems"] == 140
          and len(ob1.get("results") or []) == 1,
          f"gems {ob1['profile']['gems']} -> {ob2['profile']['gems']} res={ob1.get('results')}")

    # --- Stage 12: furniture purchase double + placement + visit/invite ---
    bf1 = emit("alice1", "buyFurniture", {"furnitureId": "sofa", "opId": "op_life_furn1"})
    bf2 = emit("alice1", "buyFurniture", {"furnitureId": "sofa", "opId": "op_life_furn1"})
    check("buyFurniture same opId twice charges once",
          bf1.get("ok") and bf2.get("duplicate")
          and bf1["profile"]["coins"] == 4400 and bf2["profile"]["coins"] == 4400
          and bf2["profile"]["home"]["furniture"]["sofa"] == 1,
          f"coins {bf1['profile']['coins']} -> {bf2['profile']['coins']}")
    emit("alice1", "buyFurniture", {"furnitureId": "chair"})
    pl = emit("alice1", "placeFurniture",
              {"placed": [{"id": "sofa", "x": 0, "y": 0}, {"id": "chair", "x": 2, "y": 0}]})
    check("placeFurniture valid layout", pl.get("ok")
          and len(pl["profile"]["home"]["placed"]) == 2, str(pl)[:160])
    pl_bad = emit("alice1", "placeFurniture",
                  {"placed": [{"id": "sofa", "x": 0, "y": 0}, {"id": "chair", "x": 1, "y": 0}]})
    check("placeFurniture overlap rejected, layout intact",
          not pl_bad.get("ok") and len(prof("alice1")["home"]["placed"]) == 2,
          str(pl_bad.get("error")))
    pl_oob = emit("alice1", "placeFurniture", {"placed": [{"id": "sofa", "x": 7, "y": 0}]})
    check("placeFurniture out-of-grid rejected", not pl_oob.get("ok"), str(pl_oob.get("error")))
    sc = emit("alice1", "setShowcase", {"ids": ["railgun_ace", "vector"]})
    check("setShowcase owned units", sc.get("ok")
          and sc["profile"]["home"]["showcase"] == ["railgun_ace", "vector"], str(sc)[:160])
    code = prof("alice1")["home"]["code"]
    visit = emit("bob1", "homeInfo", {"code": code})
    check("home visit by code (furniture+showcase visible, code hidden)",
          visit.get("ok") and visit["homeView"]["ownerName"] == "Alice"
          and len(visit["homeView"]["home"]["placed"]) == 2
          and visit["homeView"]["home"]["showcase"] == ["railgun_ace", "vector"]
          and visit["homeView"]["home"]["code"] == "", str(visit)[:200])
    bob_sid = ev("__h.socks['bob1'].id")
    inv = emit("alice1", "inviteHome", {"targetSid": bob_sid})
    page.wait_for_timeout(500)
    got_inv = ev("__h.invites['bob1'] || null")
    check("home invite delivered with code",
          inv.get("ok") and got_inv and got_inv.get("code") == code
          and got_inv.get("fromName") == "Alice", str(got_inv))

    # --- Stage 12: pet adopt double / feed / evolve / lobby sync ---
    ap1 = emit("alice1", "adoptPet", {"petId": "pet_mochi", "opId": "op_life_pet1"})
    ap2 = emit("alice1", "adoptPet", {"petId": "pet_mochi", "opId": "op_life_pet1"})
    coins_after_adopt = ap1["profile"]["coins"]
    check("adoptPet same opId twice charges once + auto-active",
          ap1.get("ok") and ap2.get("duplicate")
          and ap2["profile"]["coins"] == coins_after_adopt
          and ap2["profile"]["pets"]["active"] == "pet_mochi"
          and ap2["profile"]["pets"]["bonusPct"] == 1,
          f"coins {coins_after_adopt}")
    ev_bad = emit("alice1", "evolvePet", {"petId": "pet_mochi"})
    check("evolvePet without exp rejected", not ev_bad.get("ok"), str(ev_bad.get("error")))
    for _ in range(3):
        emit("alice1", "feedPet", {"petId": "pet_mochi"})
    ev_ok = emit("alice1", "evolvePet", {"petId": "pet_mochi", "opId": "op_life_evo1"})
    ev_dup = emit("alice1", "evolvePet", {"petId": "pet_mochi", "opId": "op_life_evo1"})
    check("evolvePet consumes shards once (stage 0->1, bonus 2%)",
          ev_ok.get("ok") and ev_dup.get("duplicate")
          and ev_ok["profile"]["pets"]["owned"]["pet_mochi"]["stage"] == 1
          and ev_dup["profile"]["pets"]["owned"]["pet_mochi"]["stage"] == 1
          and ev_ok["profile"]["shards"] == 180 and ev_dup["profile"]["shards"] == 180
          and ev_ok["profile"]["pets"]["bonusPct"] == 2,
          f"shards {ev_ok['profile']['shards']}")
    page.wait_for_timeout(700)
    lobby = ev("__h.lobby['bob1'] || null")
    alice_lp = [p for p in (lobby or {}).get("players", []) if p.get("displayName") == "Alice"]
    check("lobby sync carries pet for follow rendering",
          bool(alice_lp) and alice_lp[0].get("pet") == {"id": "pet_mochi", "stage": 1},
          str(alice_lp)[:200])

    # --- Stage 13: minigame session consumption / mashing / daily cap ---
    coins_before = prof("alice1")["coins"]
    qs = emit("alice1", "minigameStart", {"gameId": "quiz"})
    check("quiz start issues 5 questions without answers",
          qs.get("ok") and len(qs.get("questions") or []) == 5
          and all("answer" not in q for q in qs["questions"]), str(qs)[:160])
    qf1 = emit("alice1", "minigameFinish",
               {"sessionId": qs["sessionId"], "answers": [0, 0, 0, 0, 0], "opId": "op_life_mg1"})
    qf2 = emit("alice1", "minigameFinish",
               {"sessionId": qs["sessionId"], "answers": [0, 0, 0, 0, 0], "opId": "op_life_mg1"})
    check("minigameFinish same opId twice pays once",
          qf1.get("ok") and qf2.get("duplicate")
          and qf1["profile"]["coins"] == qf2["profile"]["coins"]
          and qf1["profile"]["minigame"]["plays"].get("quiz") == 1,
          f"points={qf1.get('points')} coins {coins_before} -> {qf1['profile']['coins']}")
    qf3 = emit("alice1", "minigameFinish",
               {"sessionId": qs["sessionId"], "answers": [1, 1, 1, 1, 1]})
    check("consumed session cannot be replayed with new opId",
          not qf3.get("ok"), str(qf3.get("error")))
    ts = emit("alice1", "minigameStart", {"gameId": "target"})
    tf_bad = emit("alice1", "minigameFinish",
                  {"sessionId": ts["sessionId"], "hitTimes": [100, 150, 200]})
    check("target mashing rejected by server validation",
          ts.get("ok") and len(ts.get("targets") or []) == 10 and not tf_bad.get("ok"),
          str(tf_bad.get("error")))
    rs = emit("alice1", "minigameStart", {"gameId": "race"})
    rf = emit("alice1", "minigameFinish",
              {"sessionId": rs["sessionId"],
               "checkpointTimes": [600, 1300, 2100, 3000, 3900]})
    check("race valid record pays points",
          rf.get("ok") and rf.get("points") == 50
          and rf["profile"]["minigame"]["points"] >= 50, str(rf)[:200])
    # daily plays cap = 2 (env): second quiz ok, third start rejected
    qs2 = emit("alice1", "minigameStart", {"gameId": "quiz"})
    qf4 = emit("alice1", "minigameFinish",
               {"sessionId": qs2["sessionId"], "answers": [0, 0, 0, 0, 0]})
    qs3 = emit("alice1", "minigameStart", {"gameId": "quiz"})
    check("daily play cap enforced per game",
          qf4.get("ok") and not qs3.get("ok"), str(qs3.get("error")))
    mg_points = prof("alice1")["minigame"]["points"]
    check("daily points within cap", 0 < mg_points <= 300, str(mg_points))

    # --- ledger reasons + balances, no negatives ---
    time.sleep(0.5)
    accounts = json.load(open(APP + "/data/accounts.json"))
    ledger = [json.loads(l) for l in open(APP + "/data/ledger.jsonl") if l.strip()]
    reasons = {e["reason"] for e in ledger if e["account"] == "alice1"}
    check("ledger has exchange/furniture/pet/minigame reasons with opIds",
          {"exchangeUnit", "buyFurniture", "adoptPet", "evolvePet", "minigameFinish"} <= reasons
          and all(e.get("opId") for e in ledger
                  if e["account"] == "alice1" and e["reason"] in
                  ("exchangeUnit", "buyFurniture", "minigameFinish")),
          str(sorted(reasons)))
    neg = [e for e in ledger if e["balanceAfter"] < 0]
    check("no negative balances in ledger", not neg, str(neg[:2]))
    last = {}
    for e in ledger:
        last[(e["account"], e["currency"])] = e["balanceAfter"]
    alice = accounts["alice1"]
    check("ledger tail matches stored balances",
          last.get(("alice1", "coins")) == alice["coins"]
          and last.get(("alice1", "shards")) == alice["shards"]
          and last.get(("alice1", "gems")) == alice["gems"],
          f"ledger={ {k: v for k, v in last.items() if k[0] == 'alice1'} } stored coins={alice['coins']} shards={alice['shards']} gems={alice['gems']}")

    browser.close()
finally:
    stop(srv)

# --- restart persistence + flag-off stops ---
srv, h = start({"FLAG_MINIGAME": "0", "FLAG_HOME": "0",
                "FLAG_GACHA_EXCHANGE": "0", "FLAG_LIMITED_BOX": "0", "FLAG_PET": "0"})
try:
    browser2 = pw.chromium.launch(args=["--use-gl=swiftshader", "--no-sandbox", "--enable-unsafe-swiftshader"])
    page = browser2.new_page(viewport={"width": 1040, "height": 585})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{PORT}/healthz")
    page.add_script_tag(url=f"http://127.0.0.1:{PORT}/socket.io/socket.io.js")
    ev(HARNESS)
    r = ev("__h.connect('alice1')")
    assert r and r.get("ok"), r
    p = prof("alice1")
    check("restart persistence: home/pet/minigame/exchange kept",
          p["home"]["furniture"].get("sofa") == 1 and len(p["home"]["placed"]) == 2
          and p["pets"]["owned"]["pet_mochi"]["stage"] == 1
          and p["minigame"]["totalPoints"] > 0 and p["gachaExchangeCount"] == 1,
          json.dumps(p["home"])[:160])
    for name, event, payload in [
            ("flag-off minigame start rejected", "minigameStart", {"gameId": "quiz"}),
            ("flag-off buyFurniture rejected", "buyFurniture", {"furnitureId": "chair"}),
            ("flag-off exchange rejected", "exchangeUnit", {"unitId": "vector"}),
            ("flag-off adoptPet rejected", "adoptPet", {"petId": "pet_pico"})]:
        rr = emit("alice1", event, payload)
        check(name, not rr.get("ok"), str(rr.get("error")))
    cat = ev("__h.catalogs['alice1']")
    active = "aurora" if cat["boxes"]["aurora"]["active"] else "void"
    rr = emit("alice1", "openBox", {"boxId": active, "count": 1})
    check("flag-off limited box rejected", not rr.get("ok"), str(rr.get("error")))
    browser2.close()
finally:
    stop(srv)
    pw.stop()

check("JS errors 0", len(errors) == 0, "; ".join(errors[:5]))
failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} PASS")
sys.exit(1 if failed else 0)
