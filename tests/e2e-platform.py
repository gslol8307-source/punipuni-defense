#!/usr/bin/env python3
"""NEON platform Ver.1.0 E2E: HUB -> RUN/ARENA/STRIKE/DEFENSE, friends, ranking.
Run: ~/workspace/youtube-shorts/venv/bin/python tests/e2e-platform.py [shot_dir]
Isolated copy under /tmp; production data untouched."""
import json, os, shutil, subprocess, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/platform-shots"
os.makedirs(SHOT, exist_ok=True)
APP = "/tmp/platform-app"
if os.path.exists(APP):
    shutil.rmtree(APP)
os.makedirs(APP + "/data")
for f in ["server.js", "package.json", "release.json"]:
    shutil.copy(os.path.join(ROOT, f), APP)
shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
json.dump({}, open(APP + "/data/accounts.json", "w"))
PORT = 3201
env = dict(os.environ, PORT=str(PORT)); env.pop("DATABASE_URL", None)
srv = subprocess.Popen(["node", "server.js"], cwd=APP, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)

try:
    h = None
    for _ in range(50):
        try:
            h = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/healthz", timeout=2)); break
        except Exception:
            time.sleep(0.3)
    check("healthz neon-v1 schema11", h and h["release"].startswith("2026.") and h["schemaVersion"] == 11, str(h))
    from playwright.sync_api import sync_playwright
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--no-sandbox", "--enable-unsafe-swiftshader"])
        ctx = browser.new_context(viewport={"width": 1040, "height": 585})
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.goto(f"http://127.0.0.1:{PORT}/")
        page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        # register A
        page.click("#tabRegister")
        page.fill("#loginId", "pf_alpha"); page.fill("#loginPw", "pass1234"); page.fill("#loginName", "Alpha")
        page.click("#loginGo")
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=15000)
        page.wait_for_timeout(800)
        if page.query_selector("#modalOk"):
            page.click("#modalOk"); page.wait_for_timeout(500)
        hub = page.inner_text("#hubScr")
        check("HUB shows 4 games + profile", all(x in hub for x in
              ["NEON DEFENSE", "NEON RUN", "NEON ARENA", "NEON STRIKE", "Alpha", "pf_alpha"]), hub.replace("\n", " ")[:140])
        page.screenshot(path=SHOT + "/hub.png")
        # RUN: title -> play -> forced finish after min time -> result/reward
        page.click("[data-play='run']")
        page.wait_for_selector("#runStart", timeout=10000)
        check("RUN title/tutorial", "遊び方" in page.inner_text("#pfScr"))
        page.screenshot(path=SHOT + "/run-title.png")
        page.click("#runStart")
        page.wait_for_selector("#pfCanvas", timeout=10000)
        page.wait_for_timeout(1500)
        page.keyboard.press("ArrowLeft"); page.keyboard.press("Space")
        page.wait_for_timeout(2200)
        page.screenshot(path=SHOT + "/run-play.png")
        page.evaluate("PF.run.shield=false; runHit(PF.run)")
        page.wait_for_function("document.getElementById('pfScr').innerText.includes('報酬')", timeout=15000)
        check("RUN result + reward", "スコア" in page.inner_text("#pfScr"))
        page.screenshot(path=SHOT + "/run-result.png")
        page.click("#pfHome")
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        # ARENA practice vs CPU
        page.click("[data-play='arena']")
        page.wait_for_selector("#pfPractice", timeout=10000)
        check("ARENA title/tutorial", "遊び方" in page.inner_text("#pfScr"))
        page.evaluate("document.getElementById('pfPractice').scrollIntoView()"); page.click("#pfPractice")
        page.wait_for_function("PF.state && PF.state.players.length===4", timeout=15000)
        page.mouse.move(700, 260); page.mouse.down()
        page.keyboard.down("KeyW"); page.wait_for_timeout(1600)
        page.keyboard.up("KeyW"); page.mouse.up()
        st = page.evaluate("({phase:PF.state.phase,players:PF.state.players.length,remain:PF.state.remainSec})")
        check("ARENA practice state 20Hz", st["phase"] == "playing" and st["players"] == 4, str(st))
        page.screenshot(path=SHOT + "/arena-play.png")
        page.click("#pfBack")
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        # STRIKE practice range
        page.click("[data-play='strike']")
        page.wait_for_selector("#pfPractice", timeout=10000)
        check("STRIKE title/tutorial", "遊び方" in page.inner_text("#pfScr"))
        page.evaluate("document.getElementById('pfPractice').scrollIntoView()"); page.click("#pfPractice")
        page.wait_for_function("PF.state && PF.state.targets.length===6", timeout=15000)
        page.wait_for_timeout(1200)
        page.evaluate("PF.input.fire=true")
        page.wait_for_timeout(700)
        page.evaluate("PF.input.fire=false")
        ammo = page.evaluate("PF.state.players.find(p=>p.sid===S.mySid).ammo")
        check("STRIKE practice shooting consumes ammo", ammo < 30, f"ammo={ammo}")
        page.screenshot(path=SHOT + "/strike-play.png")
        page.click("#pfBack")
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        # DEFENSE launch + back to HUB
        page.click("[data-play='defense']")
        page.wait_for_function("!document.getElementById('topBar').classList.contains('hidden')", timeout=15000)
        page.wait_for_timeout(1500)
        page.screenshot(path=SHOT + "/defense-lobby.png")
        page.click("#hubBtn")
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        check("DEFENSE launch + return HUB", True)
        # second user + friend flow + online arena room join by code
        page2 = browser.new_context(viewport={"width": 1040, "height": 585}).new_page()
        page2.on("pageerror", lambda e: errors.append("p2:" + str(e)))
        page2.goto(f"http://127.0.0.1:{PORT}/")
        page2.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        page2.click("#tabRegister")
        page2.fill("#loginId", "pf_beta"); page2.fill("#loginPw", "pass1234"); page2.fill("#loginName", "Beta")
        page2.click("#loginGo")
        page2.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=15000)
        page2.wait_for_timeout(800)
        if page2.query_selector("#modalOk"):
            page2.click("#modalOk"); page2.wait_for_timeout(500)
        res = page.evaluate("emitCb('pfFriendRequest',{id:'pf_beta'})")
        check("friend request", res.get("ok"), str(res)[:120])
        page2.evaluate("showHub()"); page2.wait_for_timeout(1200)
        hub2 = page2.inner_text("#hubScr")
        check("friend request visible + online", "Alpha" in hub2, hub2.replace("\n", " ")[:140])
        page2.click("[data-faccept='pf_alpha']")
        page2.wait_for_timeout(900)
        friends = page2.evaluate("PF.hubData && PF.hubData.friends.map(f=>f.id+':'+f.online)")
        check("friend accepted + online state", friends and "pf_alpha:true" in friends, str(friends))
        # online arena: A creates room, B joins by code, both see 2 players
        page.click("[data-play='arena']")
        page.wait_for_selector("#pfCreate", timeout=10000)
        page.click("#pfCreate")
        page.wait_for_function("PF.room && PF.state", timeout=15000)
        code = page.evaluate("PF.room.code")
        page2.evaluate("showHub()"); page2.wait_for_timeout(800)
        page2.click("[data-play='arena']")
        page2.wait_for_selector("#pfJoin", timeout=10000)
        page2.fill("#pfRoomCode", code)
        page2.click("#pfJoin")
        page2.wait_for_function("PF.state && PF.state.players.length===2", timeout=15000)
        page.wait_for_function("PF.state && PF.state.players.length===2", timeout=15000)
        check("online ARENA room code join (2 clients)", True, f"code={code}")
        page.screenshot(path=SHOT + "/arena-online.png")
        # ranking modal from HUB
        page.evaluate("pfCloseGame()")
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=10000)
        page.click("[data-hub='ranking']")
        page.wait_for_timeout(700)
        check("ranking modal", "ランキング" in page.inner_text("#modalWrap"))
        page.screenshot(path=SHOT + "/ranking.png")
        check("JS errors 0", not errors, "; ".join(errors[:5]))
        browser.close()
finally:
    srv.terminate()
    try:
        out, _ = srv.communicate(timeout=5)
    except Exception:
        srv.kill(); out = ""
failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} PASS")
if failed:
    print("FAILED:", failed); sys.exit(1)
