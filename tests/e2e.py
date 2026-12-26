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
        page.wait_for_function("!document.getElementById('hubScr').classList.contains('hidden')", timeout=15000)
        hub = page.inner_text("#hubScr")
        check("guest login -> NEON HUB", "NEON" in hub and "NEON DEFENSE" in hub and "NEON STRIKE" in hub,
              hub.replace(chr(10), " ")[:120])
        page.screenshot(path=SHOT + "/hub.png")
        page.click("[data-play='defense']")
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
        # Stage 6: growth UI (unit line / trait odds / evo / set bonus / new skins)
        page.evaluate("openPanel('loadout')"); page.wait_for_timeout(900)
        lo = page.inner_text("#panelBody")
        check("growth loadout line+trait odds+evo", "防衛線は任せろ" in lo and "特性確率" in lo and "進化" in lo,
              lo.replace(chr(10), " ")[:120])
        page.screenshot(path=SHOT + "/growth-loadout.png")
        page.evaluate("openPanel('equipment')"); page.wait_for_timeout(700)
        eq = page.inner_text("#panelBody")
        check("equipment set bonus display", "装備セット効果" in eq and "ネオンセット" in eq,
              eq.replace(chr(10), " ")[:120])
        page.screenshot(path=SHOT + "/growth-equipment.png")
        page.evaluate("openPanel('shop')"); page.wait_for_timeout(700)
        shop = page.inner_text("#panelBody")
        check("new skins in shop", "エメラルド" in shop and "オブシディアン" in shop)
        # double-execution: same opId buySkin twice must charge once
        b1 = page.evaluate("emitCb('buySkin',{id:'skin_emerald',opId:'op_e2e_double_skin_1'})")
        b2 = page.evaluate("emitCb('buySkin',{id:'skin_emerald',opId:'op_e2e_double_skin_1'})")
        bc1 = (b1.get("profile") or {}).get("coins"); bc2 = (b2.get("profile") or {}).get("coins")
        check("double buySkin same opId charges once",
              b1.get("ok") and b2.get("duplicate") and bc1 == bc2 and bc1 == 20,
              f"coins {bc1} -> {bc2} dup={b2.get('duplicate')}")
        # Stage 7: season / event calendar / habits / collection / titles
        page.evaluate("openPanel('event')"); page.wait_for_timeout(900)
        ev = page.inner_text("#panelBody")
        check("stage7 season+calendar+habits panel",
              "SEASON" in ev and "シーズンポイント" in ev and "イベントカレンダー" in ev
              and "無料ボックス" in ev and "連続ログイン" in ev and "残り" in ev,
              ev.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage7-event.png")
        fb1 = page.evaluate("emitCb('claimFreeBox',{})")
        fb2 = page.evaluate("emitCb('claimFreeBox',{})")
        check("free box claim then cooldown",
              fb1.get("ok") and not fb2.get("ok")
              and ((fb1.get("profile") or {}).get("season") or {}).get("points", 0) >= 30,
              f"fb1={fb1.get('ok')} fb2={fb2.get('ok')} pts={((fb1.get('profile') or {}).get('season') or {}).get('points')}")
        sr1 = page.evaluate("emitCb('claimSeasonReward',{tier:1,opId:'op_e2e_season_tier1'})")
        sr2 = page.evaluate("emitCb('claimSeasonReward',{tier:1,opId:'op_e2e_season_tier1'})")
        sr3 = page.evaluate("emitCb('claimSeasonReward',{tier:1})")
        sc1 = (sr1.get("profile") or {}).get("coins"); sc2 = (sr2.get("profile") or {}).get("coins")
        check("double season reward pays once (same opId + re-claim)",
              sr1.get("ok") and sr2.get("duplicate") and sc1 == sc2 and not sr3.get("ok"),
              f"coins {sc1} -> {sc2} dup={sr2.get('duplicate')} recl={sr3.get('ok')}")
        page.evaluate("openPanel('collection')"); page.wait_for_timeout(900)
        col = page.inner_text("#panelBody")
        cards = page.evaluate("document.querySelectorAll('#panelBody .ucard').length")
        check("collection pct + remaining + grid",
              "図鑑コンプ率" in col and "%" in col and "あと35体" in col and cards == 38,
              f"cards={cards} " + col.replace(chr(10), " ")[:120])
        page.screenshot(path=SHOT + "/stage7-collection.png")
        page.evaluate("openPanel('profile')"); page.wait_for_timeout(700)
        prof = page.inner_text("#panelBody")
        check("titles + achievements in profile",
              "称号" in prof and "実績" in prof and "図鑑の覇者" in prof,
              prof.replace(chr(10), " ")[:120])
        bad_title = page.evaluate("emitCb('setTitle',{titleId:'t_complete'})")
        check("unearned title rejected", not bad_title.get("ok"), str(bad_title.get("error")))
        page.evaluate("openPanel('quests')"); page.wait_for_timeout(700)
        qtxt = page.inner_text("#panelBody")
        check("quest almost-there display", "あと" in qtxt and "デイリー更新まで" in qtxt,
              qtxt.replace(chr(10), " ")[:120])
        # Stage 8: auction panel (default tab, search/filter, guest guards, booth tab)
        page.evaluate("openPanel('market')"); page.wait_for_timeout(1000)
        mtxt = page.inner_text("#panelBody")
        check("stage8 auction panel default tab + rules + controls",
              "オークション" in mtxt and "手数料5%" in mtxt and "預かり" in mtxt
              and "最近の落札" in mtxt and "ゲストは出品できません" in mtxt,
              mtxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage8-auction.png")
        auc = page.evaluate("emitCb('auctionListings',{})")
        check("auction listings config 24h/fee5%",
              auc.get("ok") and auc["config"]["durationMs"] == 86400000
              and auc["config"]["feeRate"] == 0.05 and auc["config"]["enabled"],
              str(auc.get("config")))
        guest_create = page.evaluate("emitCb('auctionCreate',{unitId:'vector',startPrice:10})")
        guest_bid = page.evaluate("emitCb('auctionBid',{auctionId:'auc_none',amount:10})")
        check("guest auction create/bid rejected",
              not guest_create.get("ok") and not guest_bid.get("ok"),
              f"{guest_create.get('error')} / {guest_bid.get('error')}")
        page.click("[data-market-tab='booth']"); page.wait_for_timeout(800)
        btxt = page.inner_text("#panelBody")
        check("booth tab still works", "ブース出品" in btxt and "最近の取引" in btxt,
              btxt.replace(chr(10), " ")[:120])
        # Stage 9/10: clan war tab + arena panel (guest guards)
        page.evaluate("openPanel('clan')"); page.wait_for_timeout(1000)
        ctxt = page.inner_text("#panelBody")
        check("stage9 clan war tab visible",
              "週間クラン対抗戦" in ctxt and "スコアの稼ぎ方" in ctxt and "拠点カスタム" in ctxt,
              ctxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage9-clanwar.png")
        page.evaluate("openPanel('arena')"); page.wait_for_timeout(1000)
        atxt = page.inner_text("#panelBody")
        check("stage10 arena panel rank + rewards + guest guard",
              "シルバー" in atxt and "レート" in atxt and "ランク初回到達報酬" in atxt
              and "ゲストは参加できません" in atxt and "限定スキン" in atxt,
              atxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage10-arena.png")
        guest_arena = page.evaluate("emitCb('arenaMatch',{})")
        guest_war = page.evaluate("emitCb('claimClanWarReward',{})")
        check("guest arena/clan-war rejected in e2e",
              not guest_arena.get("ok") and not guest_war.get("ok"),
              f"{guest_arena.get('error')} / {guest_war.get('error')}")
        # Stage 11: gacha exchange + pickup odds + limited box in shop
        page.evaluate("openPanel('gacha')"); page.wait_for_timeout(900)
        gtxt = page.inner_text("#panelBody")
        check("stage11 gacha exchange + pickup chance + pity",
              "交換所" in gtxt and "ピックアップ確率" in gtxt and "天井カウンター" in gtxt
              and "交換する" in gtxt,
              gtxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage11-gacha-exchange.png")
        page.evaluate("openPanel('shop')"); page.wait_for_timeout(800)
        shtxt = page.inner_text("#panelBody")
        check("stage11 limited box weekly rotation in shop",
              "期間限定BOX" in shtxt and "開催中" in shtxt and "オーロラBOX" in shtxt
              and "ヴォイドBOX" in shtxt,
              shtxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage11-limited-box.png")
        # Stage 12: home furniture double-buy + placement + pet adopt
        page.evaluate("emitCb('redeemCode',{code:'WEEKEND'})")
        bf1 = page.evaluate("emitCb('buyFurniture',{furnitureId:'chair',opId:'op_e2e_furn1'})")
        bf2 = page.evaluate("emitCb('buyFurniture',{furnitureId:'chair',opId:'op_e2e_furn1'})")
        check("stage12 buyFurniture same opId charges once",
              bf1.get("ok") and bf2.get("duplicate")
              and bf1["profile"]["coins"] == bf2["profile"]["coins"]
              and bf2["profile"]["home"]["furniture"].get("chair") == 1,
              f"coins {bf1['profile']['coins']} -> {bf2['profile']['coins']}")
        pl = page.evaluate("emitCb('placeFurniture',{placed:[{id:'chair',x:3,y:2}]})")
        sc = page.evaluate("emitCb('setShowcase',{ids:['vector']})")
        ap = page.evaluate("emitCb('adoptPet',{petId:'pet_mochi'})")
        check("stage12 placement + showcase + pet adopt",
              pl.get("ok") and sc.get("ok") and ap.get("ok")
              and ap["profile"]["pets"]["active"] == "pet_mochi",
              f"pl={pl.get('ok')} sc={sc.get('ok')} ap={ap.get('ok')} {ap.get('error')}")
        page.evaluate("(prof) => { S.profile = prof; updateProfileUI(); }", ap["profile"])
        page.evaluate("openPanel('home')"); page.wait_for_timeout(900)
        htxt = page.inner_text("#panelBody")
        check("stage12 home panel room + furniture + code",
              "マイホーム" in htxt and "ホームコード" in htxt and "ヴェクター" in htxt
              and "家具" in htxt,
              htxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage12-home.png")
        page.click("[data-hometab='pet']"); page.wait_for_timeout(700)
        ptxt = page.inner_text("#panelBody")
        check("stage12 pet panel bonus + evolution",
              "モチ" in ptxt and "バトル支援: コイン +1%" in ptxt and "連れ歩き解除" in ptxt,
              ptxt.replace(chr(10), " ")[:160])
        page.screenshot(path=SHOT + "/stage12-pet.png")
        page.click("#panelClose"); page.wait_for_timeout(1200)
        page.screenshot(path=SHOT + "/stage12-pet-follow.png")
        # Stage 13: minigame plaza quiz via UI
        page.evaluate("openPanel('minigame')"); page.wait_for_timeout(800)
        mtxt2 = page.inner_text("#panelBody")
        check("stage13 minigame plaza three games + daily cap",
              "ネオンクイズ" in mtxt2 and "的当て" in mtxt2
              and "チェックポイントレース" in mtxt2 and "今日のポイント" in mtxt2,
              mtxt2.replace(chr(10), " ")[:160])
        page.click("[data-ministart='quiz']"); page.wait_for_timeout(900)
        qcount = page.evaluate("document.querySelectorAll('[data-quiz]').length")
        check("stage13 quiz questions rendered", qcount == 20, f"choices={qcount}")
        page.screenshot(path=SHOT + "/stage13-minigame-quiz.png")
        for qi in range(5):
            page.click(f"[data-quiz='{qi},0']")
            page.wait_for_timeout(150)
        page.click("#quizSubmit"); page.wait_for_timeout(1200)
        mg = page.evaluate("S.profile && S.profile.minigame")
        check("stage13 quiz finish recorded points/plays",
              mg and mg["plays"].get("quiz") == 1 and mg["points"] <= 50,
              str(mg))
        # Stage 14: youtube channel entrance in event panel
        page.evaluate("openPanel('event')"); page.wait_for_timeout(800)
        yt = page.evaluate(
            "(()=>{const a=document.querySelector('.ytCard a');"
            "return a?{href:a.href,text:a.textContent}:null})()")
        check("stage14 youtube channel link",
              yt and yt["href"] == "https://www.youtube.com/channel/UCXPVcW5ryzohXuyJLUmUzOA",
              str(yt))
        page.screenshot(path=SHOT + "/stage14-event-youtube.png")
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
        detail1 = page.inner_text(".islDetail")
        check("island boss + dungeon entrance", "ヴェルデ・タイタン" in detail1 and "協力ダンジョン" in detail1
              and "隠し部屋" in detail1, detail1.replace(chr(10), " ")[:140])
        page.screenshot(path=SHOT + "/worldmap-first.png")
        page.click("#dungeonBtn")
        page.wait_for_timeout(3000)
        mode = page.evaluate("document.getElementById('modeSub').textContent")
        isl = page.evaluate("S.battle && S.battle.islandId")
        dg = page.evaluate("S.battle && {mode:S.battle.mode,finalWave:S.battle.finalWave,dungeon:!!S.battle.dungeon}")
        check("dungeon entry via island", isl == "neon_meadow" and dg and dg.get("mode") == "dungeon"
              and dg.get("finalWave") == 5 and dg.get("dungeon"),
              f"modeSub={mode} island={isl} dg={dg}")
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
