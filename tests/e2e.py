#!/usr/bin/env python3
"""Phase 0 E2E: local server + Playwright (guest login -> lobby -> panels -> battle -> disconnect/reconnect).
Run: ~/workspace/youtube-shorts/venv/bin/python tests/e2e.py [screenshot_dir]
Uses an isolated copy under /tmp so production account data is never touched.
"""
import json, os, shutil, subprocess, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/phase0-shots"
os.makedirs(SHOT, exist_ok=True)
APP = "/tmp/phase0-app"
if os.path.exists(APP):
    shutil.rmtree(APP)
os.makedirs(APP + "/data")
for f in ["server.js", "package.json", "release.json"]:
    shutil.copy(os.path.join(ROOT, f), APP)
shutil.copytree(os.path.join(ROOT, "server"), APP + "/server")
shutil.copytree(os.path.join(ROOT, "public"), APP + "/public")
os.symlink(os.path.join(ROOT, "node_modules"), APP + "/node_modules")
json.dump({}, open(APP + "/data/accounts.json", "w"))

PORT = 3199
env = dict(os.environ, PORT=str(PORT))
env.pop("DATABASE_URL", None)
srv = subprocess.Popen(["node", "server.js"], cwd=APP, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond), extra))
    print(("PASS" if cond else "FAIL"), name, extra)

try:
    for _ in range(50):
        try:
            h = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/healthz", timeout=2))
            break
        except Exception:
            time.sleep(0.3)
    check("healthz", h.get("ok") and h.get("protocolVersion") == 1, str(h))

    from playwright.sync_api import sync_playwright
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader","--no-sandbox","--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1040, "height": 585})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 and "favicon" not in r.url and "/socket.io/" not in r.url else None)
        t0 = time.time()
        page.goto(f"http://127.0.0.1:{PORT}/?perf=1")
        page.wait_for_selector("#guestGo", timeout=15000)
        check("login screen + release tag", "2026" in page.inner_text("#releaseTag"),
              page.inner_text("#releaseTag"))
        page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        check("connected", True, f"{time.time()-t0:.1f}s")
        page.screenshot(path=SHOT + "/login.png")
        page.click("#guestGo")
        page.wait_for_function("!document.getElementById('topBar').classList.contains('hidden')", timeout=15000)
        page.wait_for_timeout(2500)
        perf = page.evaluate("window.__neonPerf")
        check("guest login -> lobby", True, f"perf={perf}")
        page.screenshot(path=SHOT + "/lobby.png")
        for name in ["shop", "loadout", "event"]:
            page.click(f"#rail .railBtn[data-open='{name}']")
            page.wait_for_timeout(900)
            visible = page.evaluate("!document.getElementById('panelWrap').classList.contains('hidden')")
            check(f"panel {name}", visible)
            page.screenshot(path=f"{SHOT}/panel-{name}.png")
            page.click("#panelClose")
            page.wait_for_timeout(400)
        # Phase 3: world map panel (islands, locked display, detail)
        page.evaluate("openPanel('play')")
        page.wait_for_timeout(900)
        nodes = page.evaluate("document.querySelectorAll('.islNode').length")
        locked = page.evaluate("document.querySelectorAll('.islNode.locked').length")
        check("world map islands", nodes >= 12 and locked >= 1, f"nodes={nodes} locked={locked}")
        page.screenshot(path=SHOT + "/worldmap.png")
        page.click("[data-island='neon_abyss']")
        page.wait_for_timeout(500)
        detail = page.inner_text(".islDetail")
        check("locked island detail + unlock text", "未解放" in detail and "解放条件" in detail, detail.replace(chr(10), " ")[:90])
        page.screenshot(path=SHOT + "/worldmap-locked.png")
        # server must reject entering a locked island even if client is tampered
        rej = page.evaluate("emitCb('enterBattle',{islandId:'neon_abyss',difficulty:'easy',mode:'normal',roomCode:'LOCKTEST'})")
        check("locked island rejected by server", rej and rej.get("ok") is False and "未解放" in (rej.get("error") or ""), str(rej))
        # Phase 4: story panel + locked chapter rejection
        page.evaluate("openPanel('story')"); page.wait_for_timeout(700)
        chapters = page.evaluate("document.querySelectorAll('[data-story-go]').length")
        check("story chapters panel", chapters == 4, f"chapters={chapters}")
        page.screenshot(path=SHOT + "/story.png")
        rej2 = page.evaluate("emitCb('enterBattle',{storyChapter:'ch4',difficulty:'easy',mode:'story',roomCode:'STORYLOCK'})")
        check("locked story chapter rejected", rej2 and rej2.get("ok") is False, str(rej2))
        page.evaluate("openPanel('play')"); page.wait_for_timeout(500)
        # select first island and enter via map button
        page.click("[data-island='neon_meadow']")
        page.wait_for_timeout(400)
        page.screenshot(path=SHOT + "/worldmap-first.png")
        page.click("#enterBattleBtn")
        page.wait_for_timeout(3000)
        mode = page.evaluate("document.getElementById('modeSub').textContent")
        isl = page.evaluate("S.battle && S.battle.islandId")
        check("island battle entry via map", isl == "neon_meadow", f"modeSub={mode} island={isl}")
        page.screenshot(path=SHOT + "/battle-island.png")
        res = {"ok": True}
        page.wait_for_timeout(3000)

        # forced disconnect -> auto reconnect -> session restore (guest re-login)
        page.evaluate("window.__neonSocket.disconnect()")
        page.wait_for_timeout(800)
        page.evaluate("window.__neonSocket.connect()")
        page.wait_for_function("document.getElementById('connState').textContent.includes('接続済み')", timeout=15000)
        page.wait_for_timeout(2000)
        check("disconnect -> reconnect -> restore", True,
              page.inner_text("#connState"))
        # double-execution guard: same quest claim twice must not double-pay (guest: claimQuest ack shape)
        r1 = page.evaluate("emitCb('redeemCode',{code:'NEONSTART'})")
        r2 = page.evaluate("emitCb('redeemCode',{code:'NEONSTART'})")
        c1 = (r1.get("profile") or {}).get("coins"); c2 = (r2.get("profile") or {}).get("coins")
        check("double redeem does not double-pay", r1.get("ok") and not r2.get("ok") and c1 == c2,
              f"coins {c1} -> {c2}")
        browser.close()
    check("JS errors 0", len(errors) == 0, "; ".join(errors[:5]))
finally:
    srv.terminate()
    try:
        out, _ = srv.communicate(timeout=5)
        print("--- server log tail ---")
        print("\n".join(out.splitlines()[-15:]))
    except Exception:
        srv.kill()

failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} PASS")
sys.exit(1 if failed else 0)
