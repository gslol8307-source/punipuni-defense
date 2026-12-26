#!/usr/bin/env python3
"""Stage 9/10 fault injection: clan war locked membership / weekly reward
double-claim / arena double-match / cooldown / daily limit / rank reward once /
clan base custom / flag-off / restart persistence / ledger reasons.
Run: ~/workspace/youtube-shorts/venv/bin/python tests/fault-injection-versus.py
Isolated copy under /tmp; production data untouched. File-store mode.
Arena cooldown/daily limit are shortened via server env only (ARENA_*)."""
import hashlib, json, os, shutil, subprocess, sys, time, urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = "/tmp/stage9-versus-app"
PORT = 3210
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)

SALT = "abcd1234abcd1234abcd1234abcd1234"
PW_HASH = hashlib.scrypt(b"pass1234", salt=SALT.encode(), n=16384, r=8, p=1, dklen=64).hex()
JST = timezone(timedelta(hours=9))
NOW = datetime.now(JST)
TODAY_JST = NOW.strftime("%Y-%m-%d")
MONDAY = (NOW - timedelta(days=NOW.weekday())).date()
PREV_MONDAY = MONDAY - timedelta(days=7)
CUR_WEEK = "CW" + MONDAY.isoformat()
PREV_WEEK = "CW" + PREV_MONDAY.isoformat()
NOW_MS = int(time.time() * 1000)
LONG_AGO = NOW_MS - 30 * 86400000

def unit(lv=1, count=1, evo=0):
    return {"lv": lv, "count": count, "evo": evo, "trait": None, "shiny": False, "traitLock": False}

STARTERS = {"vector": unit(), "blast": unit(), "frosty": unit()}

def seed(uid, name, **kw):
    a = {
        "id": uid, "name": uid, "displayName": name, "isGuest": False,
        "salt": SALT, "hash": PW_HASH, "tokenHash": None,
        "schemaVersion": 8, "flagsSeen": {}, "migratedV2": True,
        "coins": 1000, "gems": 50, "shards": 0, "ginger": 0, "xp": 0,
        "units": dict(STARTERS), "loadout": ["vector", "blast", "frosty"],
        "lastLogin": TODAY_JST, "loginStreak": 1,
        "ledgerRecent": [], "processedOps": {}, "pendingTx": None, "mailbox": [],
        "clanName": "", "clanContrib": 0,
    }
    a.update(kw)
    return a

def war_hist(score, clan="Alpha", claimed=False):
    return [{"weekId": PREV_WEEK, "clan": clan, "score": score, "claimed": claimed}]

def setup_app():
    if os.path.exists(APP):
        shutil.rmtree(APP)
    os.makedirs(APP + "/data")
    for f in ["server.js", "package.json", "release.json"]:
        shutil.copy(os.path.join(ROOT, f), APP)
    shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
    shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
    os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
    accounts = {
        # Alpha: prev week total 400+300+mover100=800 vs Beta 500 -> Alpha wins
        "alpha1": seed("alpha1", "AlphaOne", clanName="Alpha", clanSince=LONG_AGO,
                       clanWar={"weekId": CUR_WEEK, "lockedClan": "Alpha", "score": 120,
                                "countedRuns": ["run_seed1"]},
                       clanWarHistory=war_hist(400)),
        "alpha2": seed("alpha2", "AlphaTwo", clanName="Alpha", clanSince=LONG_AGO,
                       clanWar={"weekId": CUR_WEEK, "lockedClan": "Alpha", "score": 0,
                                "countedRuns": []},
                       clanWarHistory=war_hist(300)),
        "beta1": seed("beta1", "BetaOne", clanName="Beta", clanSince=LONG_AGO,
                      clanWar={"weekId": CUR_WEEK, "lockedClan": "Beta", "score": 90,
                               "countedRuns": []},
                      clanWarHistory=war_hist(500, clan="Beta")),
        # moved Alpha -> Beta mid-week: locked to Alpha this week + prev reward from Alpha
        "mover1": seed("mover1", "MoverOne", clanName="Beta", clanSince=NOW_MS,
                       clanHistory=[{"name": "Alpha", "since": LONG_AGO, "until": NOW_MS}],
                       clanWar={"weekId": CUR_WEEK, "lockedClan": "Alpha", "score": 50,
                                "countedRuns": []},
                       clanWarHistory=war_hist(100)),
        # joined Alpha mid-week: not eligible this week
        "newbie1": seed("newbie1", "NewbieOne", clanName="Alpha", clanSince=NOW_MS),
        # arena: strong team near gold threshold; arena2 is the near-rating weak opponent
        "arena1": seed("arena1", "ArenaOne",
                       units={"zero_kaiser": unit(10, 1, 3), "seraph": unit(10, 1, 3),
                              "tempest": unit(10, 1, 3), "glacier": unit(10, 1, 3)},
                       loadout=["zero_kaiser", "seraph", "tempest", "glacier"],
                       arena={"rating": 1095, "wins": 0, "losses": 0, "draws": 0, "streak": 0,
                              "bestStreak": 0, "bestRating": 1095, "lastMatchAt": 0,
                              "dailyDate": "", "dailyCount": 0, "claimedRanks": [], "history": []}),
        "arena2": seed("arena2", "ArenaTwo",
                       units={"vector": unit(), "bolt": unit()},
                       loadout=["vector", "bolt"],
                       arena={"rating": 1090, "wins": 0, "losses": 0, "draws": 0, "streak": 0,
                              "bestStreak": 0, "bestRating": 1090, "lastMatchAt": 0,
                              "dailyDate": "", "dailyCount": 0, "claimedRanks": [], "history": []}),
    }
    json.dump(accounts, open(APP + "/data/accounts.json", "w"))

def start(extra_env=None):
    env = dict(os.environ, PORT=str(PORT),
               ARENA_COOLDOWN_MS="1500", ARENA_DAILY_LIMIT="2")
    env.pop("DATABASE_URL", None)
    for k in ("FLAG_CLAN_WAR", "FLAG_ARENA"):
        env.pop(k, None)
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
      { id, password: 'pass1234', tabId: 'versus-' + id + '-' + Math.random() },
      r => { window.__h.socks[id] = s; window.__h.profiles[id] = r && r.profile; res(r); }));
  }); },
  guest(id) { return new Promise(res => {
    const s = io({ transports: ['websocket', 'polling'] });
    s.on('connect', () => s.emit('guest',
      { displayName: 'GuestOne', tabId: 'versus-guest-' + Math.random() },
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
check("healthz stage14 + schema10 + clanWar/arena flags",
      h.get("release") == "2026.12.26-stage14" and h.get("schemaVersion") == 10
      and h.get("flags", {}).get("clanWar") is True and h.get("flags", {}).get("arena") is True,
      str(h)[:200])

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
    for uid in ["alpha1", "alpha2", "beta1", "mover1", "newbie1", "arena1", "arena2"]:
        r = ev(f"__h.connect({json.dumps(uid)})")
        assert r and r.get("ok"), (uid, r)
    check("seeded logins + schema migrated to 10",
          all(prof(u)["schemaVersion"] == 10 for u in ["alpha1", "arena1"]),
          str(prof("alpha1")["schemaVersion"]))

    # --- clan war info: matchup, locked membership ---
    info = emit("alpha1", "clanInfo")
    war = info["war"]
    check("clan war matchup Alpha vs Beta with scores",
          war["lockedClan"] == "Alpha" and war["matchup"]["opponent"] == "Beta"
          and war["matchup"]["myScore"] == 170 and war["matchup"]["opponentScore"] == 90
          and war["personalScore"] == 120,
          json.dumps(war["matchup"]))
    prev = war["prevEntries"][0]
    check("prev week result win + claimable",
          prev["result"] == "win" and prev["claimable"] and prev["myScore"] == 800
          and prev["opponentScore"] == 500 and prev["reward"]["coins"] == 1900,
          json.dumps(prev))

    minfo = emit("mover1", "clanInfo")
    check("mid-week mover locked to Alpha (no double-dip)",
          minfo["war"]["lockedClan"] == "Alpha" and minfo["war"]["currentClan"] == "Beta"
          and minfo["war"]["matchup"]["myScore"] == 170,
          json.dumps(minfo["war"])[:200])
    ninfo = emit("newbie1", "clanInfo")
    check("mid-week joiner not eligible this week",
          ninfo["war"]["lockedClan"] == "" and ninfo["war"]["personalScore"] == 0,
          json.dumps(ninfo["war"])[:160])

    # --- weekly reward: claim once (same opId replay + new opId rejected) ---
    c0 = prof("alpha1")["coins"]
    r1 = emit("alpha1", "claimClanWarReward", {"weekId": PREV_WEEK, "opId": "op_war_alpha1_1"})
    r2 = emit("alpha1", "claimClanWarReward", {"weekId": PREV_WEEK, "opId": "op_war_alpha1_1"})
    r3 = emit("alpha1", "claimClanWarReward", {"weekId": PREV_WEEK, "opId": "op_war_alpha1_2"})
    check("clan war reward pays once (opId replay + re-claim)",
          r1.get("ok") and r2.get("duplicate") and not r3.get("ok")
          and prof("alpha1")["coins"] == c0 + 1900 and prof("alpha1")["gems"] == 80,
          f"coins {c0}->{prof('alpha1')['coins']} dup={r2.get('duplicate')} recl={r3.get('error')}")
    # mover claims from locked clan Alpha despite now being in Beta
    m1 = emit("mover1", "claimClanWarReward", {"weekId": PREV_WEEK, "opId": "op_war_mover_1"})
    check("mover reward comes from locked clan",
          m1.get("ok") and m1["warReward"]["clan"] == "Alpha"
          and m1["warReward"]["reward"]["coins"] == 1600,
          json.dumps(m1.get("warReward")))
    # beta loses: smaller reward, also once
    b1 = emit("beta1", "claimClanWarReward", {"weekId": PREV_WEEK, "opId": "op_war_beta_1"})
    check("loser reward", b1.get("ok") and b1["warReward"]["result"] == "lose"
          and b1["warReward"]["reward"]["coins"] == 1100, json.dumps(b1.get("warReward")))

    # --- clan base custom ---
    bad = emit("alpha1", "clanBaseSet", {"flag": "flame", "color": "#f43f5e", "showcase": "voltina"})
    okb = emit("alpha1", "clanBaseSet", {"flag": "flame", "color": "#f43f5e", "showcase": "vector"})
    a2info = emit("alpha2", "clanInfo")
    check("clan base custom applies to all members, unowned showcase rejected",
          not bad.get("ok") and okb.get("ok")
          and a2info["war"]["base"] == {"flag": "flame", "color": "#f43f5e", "showcase": "vector"},
          json.dumps(a2info["war"]["base"]))

    # --- arena: match, double-submit, cooldown, rank reward once, daily limit ---
    a0 = prof("arena1")
    m1 = emit("arena1", "arenaMatch", {"opId": "op_arena_1"})
    check("arena match win + gold first-reach reward",
          m1.get("ok") and m1["match"]["result"] == "win"
          and len(m1["match"]["rankRewards"]) == 1
          and m1["match"]["rankRewards"][0]["rankId"] == "gold"
          and m1["match"]["sim"]["log"] and m1["match"]["seed"],
          json.dumps({k: m1["match"][k] for k in ("result", "delta", "reward")}) if m1.get("ok") else str(m1))
    rating1 = prof("arena1")["arena"]["rating"]
    coins1 = prof("arena1")["coins"]
    m1dup = emit("arena1", "arenaMatch", {"opId": "op_arena_1"})
    check("arena double-submit same opId pays/rates once",
          m1dup.get("duplicate") and prof("arena1")["arena"]["rating"] == rating1
          and prof("arena1")["coins"] == coins1,
          f"rating {rating1} coins {coins1} dup={m1dup.get('duplicate')}")
    mcd = emit("arena1", "arenaMatch", {"opId": "op_arena_cd"})
    check("arena cooldown rejects immediate rematch",
          not mcd.get("ok") and "クールダウン" in (mcd.get("error") or ""), str(mcd.get("error")))
    time.sleep(1.8)
    m2 = emit("arena1", "arenaMatch", {"opId": "op_arena_2"})
    check("second match: no second rank reward",
          m2.get("ok") and m2["match"]["rankRewards"] == []
          and prof("arena1")["arena"]["wins"] == 2
          and prof("arena1")["arena"]["claimedRanks"] == ["gold"],
          json.dumps(m2.get("match", {}).get("reward")))
    time.sleep(1.8)
    m3 = emit("arena1", "arenaMatch", {"opId": "op_arena_3"})
    check("arena daily limit rejects third match",
          not m3.get("ok") and "上限" in (m3.get("error") or ""), str(m3.get("error")))

    # guest guards
    ev("__h.guest('guest1')")
    g1 = emit("guest1", "arenaMatch", {"opId": "op_arena_guest"})
    g2 = emit("guest1", "claimClanWarReward", {"opId": "op_war_guest"})
    check("guest arena/clan-war-reward rejected", not g1.get("ok") and not g2.get("ok"),
          f"{g1.get('error')} / {g2.get('error')}")

    # ledger reasons recorded with opIds
    time.sleep(0.5)
    ledger_path = os.path.join(APP, "data", "ledger.jsonl")
    entries = [json.loads(l) for l in open(ledger_path)] if os.path.exists(ledger_path) else []
    reasons = {(e.get("reason"), e.get("opId")) for e in entries}
    check("ledger has clan-war + arena entries with opIds",
          ("claimClanWarReward", "op_war_alpha1_1") in reasons
          and ("arenaMatch", "op_arena_1") in reasons,
          str(sorted(r for r, _ in reasons if r in ("claimClanWarReward", "arenaMatch"))))
    check("no negative balances in ledger",
          all(e.get("balanceAfter", 0) >= 0 for e in entries), f"{len(entries)} entries")
finally:
    stop(srv)

# --- restart: claimed/rating persist; flag-off stops new actions ---
srv, h = start({"FLAG_CLAN_WAR": "0", "FLAG_ARENA": "0"})
try:
    check("flag-off healthz", h["flags"]["clanWar"] is False and h["flags"]["arena"] is False, str(h["flags"]))
    page.goto(f"http://127.0.0.1:{PORT}/healthz")
    page.add_script_tag(url=f"http://127.0.0.1:{PORT}/socket.io/socket.io.js")
    ev(HARNESS)
    for uid in ["alpha1", "alpha2", "arena1"]:
        r = ev(f"__h.connect({json.dumps(uid)})")
        assert r and r.get("ok"), (uid, r)
    check("restart keeps claimed reward + arena rating",
          prof("alpha1")["clanWar"]["history"][0]["claimed"] is True
          and prof("arena1")["arena"]["wins"] == 2
          and prof("arena1")["arena"]["claimedRanks"] == ["gold"],
          json.dumps(prof("arena1")["arena"])[:160])
    f1 = emit("alpha2", "claimClanWarReward", {"weekId": PREV_WEEK, "opId": "op_war_flagoff"})
    f2 = emit("arena1", "arenaMatch", {"opId": "op_arena_flagoff"})
    f3 = emit("alpha1", "clanBaseSet", {"flag": "star", "color": "#60a5fa", "showcase": ""})
    info = emit("alpha1", "clanInfo")
    check("flag-off stops claim/match/base-set, info shows disabled",
          not f1.get("ok") and not f2.get("ok") and not f3.get("ok")
          and info["war"]["enabled"] is False,
          f"{f1.get('error')} / {f2.get('error')} / {f3.get('error')}")
finally:
    stop(srv)
    browser.close()
    pw.stop()

check("JS errors 0", len(errors) == 0, "; ".join(errors[:5]))
failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} PASS")
sys.exit(1 if failed else 0)
