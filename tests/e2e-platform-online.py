#!/usr/bin/env python3
"""NEON platform online E2E: 2 clients, friends, ARENA/STRIKE room join, ranking.
Isolated copy under /tmp; production data untouched."""
import json, os, shutil, subprocess, sys, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/platform-shots"
os.makedirs(SHOT, exist_ok=True)
APP = "/tmp/platform-app2"
if os.path.exists(APP): shutil.rmtree(APP)
os.makedirs(APP + "/data")
for f in ["server.js", "package.json", "release.json"]:
    shutil.copy(os.path.join(ROOT, f), APP)
shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
json.dump({}, open(APP + "/data/accounts.json", "w"))
PORT = 3205
env = dict(os.environ, PORT=str(PORT)); env.pop("DATABASE_URL", None)
srv = subprocess.Popen(["node", "server.js"], cwd=APP, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond))); print(("PASS" if cond else "FAIL"), name, extra, flush=True)
def register(browser, uid, name):
    ctx = browser.new_context(viewport={"width": 1040, "height": 585})
    ctx.add_init_script("localStorage.setItem('neonSettings',JSON.stringify({quality:'low',effects:0}))")
    page = ctx.new_page(); page.set_default_timeout(12000)
    page.goto(f"http://127.0.0.1:{PORT}/")
    page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=20000)
    page.click("#tabRegister")
    page.fill("#loginId", uid); page.fill("#loginPw", "pass1234"); page.fill("#loginName", name)
    page.click("#loginGo")
    page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=20000)
    page.wait_for_timeout(700)
    if page.query_selector("#modalOk"):
        page.click("#modalOk"); page.wait_for_timeout(400)
    return page
try:
    for _ in range(50):
        try:
            h = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/healthz", timeout=2)); break
        except Exception: time.sleep(0.3)
    check("healthz", h and h["release"].startswith("2026."), h["release"])
    from playwright.sync_api import sync_playwright
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--no-sandbox", "--enable-unsafe-swiftshader"])
        a = register(browser, "pf_alpha", "Alpha")
        a.on("pageerror", lambda e: errors.append("a:" + str(e)))
        b = register(browser, "pf_beta", "Beta")
        b.on("pageerror", lambda e: errors.append("b:" + str(e)))
        res = a.evaluate("emitCb('pfFriendRequest',{id:'pf_beta'})")
        check("friend request", res.get("ok"), str(res)[:100])
        b.evaluate("showHub()"); b.wait_for_timeout(1200)
        check("friend request visible", "Alpha" in b.inner_text("#hubScr"))
        b.click("[data-faccept='pf_alpha']"); b.wait_for_timeout(900)
        friends = b.evaluate("PF.hubData && PF.hubData.friends.map(f=>f.id+':'+f.online)")
        check("friend accepted + online", friends and "pf_alpha:true" in friends, str(friends))
        # online ARENA by code
        a.click("[data-play='arena']"); a.wait_for_selector("#pfCreate", timeout=10000)
        a.evaluate("document.getElementById('pfCreate').click()")
        a.wait_for_function("PF.room && PF.state", timeout=20000)
        code = a.evaluate("PF.room.code")
        b.evaluate("showHub()"); b.wait_for_timeout(700)
        b.click("[data-play='arena']"); b.wait_for_selector("#pfJoin", timeout=10000)
        b.fill("#pfRoomCode", code)
        b.evaluate("document.getElementById('pfJoin').click()")
        b.wait_for_function("PF.state && PF.state.players.length===2", timeout=20000)
        a.wait_for_function("PF.state && PF.state.players.length===2", timeout=20000)
        check("online ARENA room code join (2 clients)", True, code)
        a.screenshot(path=SHOT + "/arena-online.png")
        # disconnect / reconnect: b reloads, rejoins by code
        b.reload(wait_until='domcontentloaded', timeout=60000)
        b.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=25000)
        b.wait_for_timeout(700)
        if b.query_selector("#modalOk"): b.click("#modalOk")
        b.click("[data-play='arena']"); b.wait_for_selector("#pfJoin", timeout=10000)
        b.fill("#pfRoomCode", code)
        b.evaluate("document.getElementById('pfJoin').click()")
        b.wait_for_function("PF.state && PF.state.players.length===2", timeout=20000)
        check("reconnect + rejoin by code", True)
        # online STRIKE by code (team)
        a.evaluate("pfCloseGame()")
        a.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        a.click("[data-play='strike']"); a.wait_for_selector("#pfModeTeam", timeout=10000)
        a.evaluate("document.getElementById('pfModeTeam').click()")
        a.wait_for_function("PF.room && PF.state", timeout=20000)
        code2 = a.evaluate("PF.room.code")
        b.evaluate("pfCloseGame()")
        b.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        b.click("[data-play='strike']"); b.wait_for_selector("#pfJoin", timeout=10000)
        b.fill("#pfRoomCode", code2)
        b.evaluate("document.getElementById('pfJoin').click()")
        b.wait_for_function("PF.state && PF.state.players.length===2", timeout=20000)
        teams = b.evaluate("PF.state.players.map(p=>p.team)")
        check("online STRIKE team room (2 clients)", len(set(teams)) == 2, f"{code2} teams={teams}")
        b.screenshot(path=SHOT + "/strike-online.png")
        # ranking modal
        a.evaluate("pfCloseGame()")
        a.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        a.click("[data-hub='ranking']"); a.wait_for_timeout(800)
        check("ranking modal", "ランキング" in a.inner_text("#modalWrap"))
        a.screenshot(path=SHOT + "/ranking.png")
        check("JS errors 0", not errors, "; ".join(errors[:5]))
        browser.close()
finally:
    srv.terminate()
failed = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(failed)}/{len(results)} PASS")
if failed: print("FAILED:", failed); sys.exit(1)
