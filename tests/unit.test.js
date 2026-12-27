'use strict';
/* Phase 0 unit tests: node tests/unit.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0;
function ok(name, fn) { fn(); pass++; console.log('PASS', name); }

const profile = require('../server/profile');
const catalog = require('../server/catalog');
const infra = require('../server/infra');
const { build } = require('../tools/build-client');

ok('migration v1->v2 preserves owned data', () => {
  const a = {
    id: 'tester1', displayName: 'Tester', migratedV2: true,
    coins: 12345, gems: 67, shards: 89, ginger: 10, xp: 500,
    units: { vector: { lv: 5, count: 3, evo: 1 }, voltina: { lv: 10, count: 1, evo: 2 } },
    loadout: ['voltina', 'vector'], skinsOwned: ['skin_default'], skin: 'skin_default',
    clearedStages: [], equipment: { items: {}, equipped: {} },
  };
  const before = JSON.stringify({ coins: a.coins, gems: a.gems, shards: a.shards, units: a.units, loadout: a.loadout });
  profile.ensureData(a, 'tester1');
  assert.strictEqual(a.schemaVersion, 11);
  assert.deepStrictEqual(a.flagsSeen, {});
  const after = JSON.stringify({ coins: a.coins, gems: a.gems, shards: a.shards, units: a.units, loadout: a.loadout });
  // units gain trait/shiny defaults only; core fields must match
  assert.strictEqual(a.coins, 12345); assert.strictEqual(a.gems, 67); assert.strictEqual(a.shards, 89);
  assert.strictEqual(a.units.vector.lv, 5); assert.strictEqual(a.units.vector.count, 3);
  assert.strictEqual(a.units.voltina.evo, 2);
  assert.deepStrictEqual(a.loadout, ['voltina', 'vector']);
  assert.ok(before.length > 0 && after.length > 0);
  // idempotent: second run changes nothing material
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'tester1');
  assert.strictEqual(JSON.stringify(a), snap);
});

ok('fresh profile has schemaVersion', () => {
  const a = profile.freshData('newbie1', 'Newbie', false);
  assert.strictEqual(a.schemaVersion, profile.CURRENT_SCHEMA_VERSION);
  assert.ok(a.coins > 0 && Object.keys(a.units).length >= 3);
});

ok('catalog payload carries release/protocol/flags', () => {
  const c = catalog.catalogPayload();
  assert.strictEqual(c.release, infra.RELEASE);
  assert.strictEqual(c.protocolVersion, infra.PROTOCOL_VERSION);
  assert.strictEqual(typeof c.flags, 'object');
  assert.ok(Object.keys(c.units).length >= 38);
});

ok('infra flags + audit', () => {
  assert.strictEqual(infra.flagOn('lazyModels'), true);
  assert.strictEqual(infra.flagOn('nonexistent'), false);
  const before = infra.auditLog.length;
  infra.audit('test', { x: 1 });
  assert.strictEqual(infra.auditLog.length, before + 1);
  assert.strictEqual(infra.serverInfo().protocolVersion, infra.PROTOCOL_VERSION);
});

ok('client build matches generated files', () => {
  const out = build();
  for (const [rel, content] of Object.entries(out)) {
    assert.strictEqual(fs.readFileSync(path.join(ROOT, rel), 'utf8'), content, rel);
    assert.ok(content.includes(infra.RELEASE), rel + ' release tag');
    assert.ok(!content.includes('__RELEASE__') && !content.includes('__PROTOCOL_VERSION__'));
  }
  // Apps Script variant: absolute Railway URLs + polling forced
  assert.ok(out['apps-script/index.html'].includes('GAME_FORCE_POLLING = true'));
  assert.ok(out['apps-script/index.html'].includes('https://web-toilet-td-production.up.railway.app/vendor/three.min.js'));
  assert.ok(out['public/index.html'].includes('src="/vendor/three.min.js"'));
});

ok('no emoji in currency icons / rail (regression guard)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.ok(html.includes('curCoinG'));
  const rail = html.slice(html.indexOf('id="rail"'), html.indexOf('</nav>'));
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(rail), 'rail emoji found');
});


const ledger = require('../server/ledger');
ok('ledger diff + negative rollback + reconcile', () => {
  const before = { coins: 100, gems: 10, shards: 0, ginger: 0 };
  const { entries, rollbacks } = ledger.diffEntries('u1', before, { coins: 40, gems: -5, shards: 3, ginger: 0 }, { reason: 'test', opId: 'op_x' });
  assert.strictEqual(entries.length, 2);
  assert.strictEqual(rollbacks.length, 1);
  assert.strictEqual(rollbacks[0].currency, 'gems');
  const rec = ledger.reconcile(before, entries, { coins: 40, gems: 10, shards: 3, ginger: 0 });
  assert.strictEqual(rec.ok, true, rec.error);
  const dup = ledger.reconcile(before, [...entries, entries[0]], { coins: 40, gems: 10, shards: 3, ginger: 0 });
  assert.strictEqual(dup.ok, false);
});
ok('opId fingerprint + sweep + prune', () => {
  assert.notStrictEqual(ledger.fingerprint('buySkin', { skinId: 'a' }), ledger.fingerprint('buySkin', { skinId: 'b' }));
  assert.strictEqual(ledger.fingerprint('buySkin', { skinId: 'a', opId: 'x' }), ledger.fingerprint('buySkin', { skinId: 'a', opId: 'y' }));
  assert.ok(ledger.validOpId('op_abc12345')); assert.ok(!ledger.validOpId('x'));
  const accs = { a: { pendingTx: { at: 0 } }, b: { pendingTx: { at: 999999 } }, c: {} };
  assert.strictEqual(ledger.sweepPending(accs, 60000, 1000000), 1);
  const prof = { processedOps: {} };
  for (let i = 0; i < 10; i++) prof.processedOps['op' + i] = { at: i };
  ledger.pruneProcessedOps(prof, 3);
  assert.strictEqual(Object.keys(prof.processedOps).length, 3);
  assert.ok(prof.processedOps.op9);
});
ok('migration v2->v3 adds ledger fields, preserves balances', () => {
  const a = { id: 'old1', schemaVersion: 2, flagsSeen: {}, migratedV2: true, coins: 777, gems: 5, shards: 1, ginger: 2,
    units: { vector: { lv: 2, count: 1, evo: 0 } }, loadout: ['vector'] };
  profile.ensureData(a, 'old1');
  assert.strictEqual(a.schemaVersion, 11);
  assert.deepStrictEqual(a.ledgerRecent, []); assert.deepStrictEqual(a.processedOps, {});
  assert.strictEqual(a.coins, 777); assert.strictEqual(a.gems, 5);
});

ok('world map islands + unlock rules (Phase 3)', () => {
  assert.ok(catalog.ISLANDS.filter(i => !i.event).length >= 10);
  const isl = id => catalog.ISLAND_MAP[id];
  assert.strictEqual(catalog.islandUnlocked(isl('neon_meadow'), { level: 1, clearedIslands: [] }), true);
  assert.strictEqual(catalog.islandUnlocked(isl('crystal_bay'), { level: 1, clearedIslands: [] }), false);
  assert.strictEqual(catalog.islandUnlocked(isl('crystal_bay'), { level: 1, clearedIslands: ['neon_meadow'] }), true);
  assert.strictEqual(catalog.islandUnlocked(isl('crystal_bay'), { level: 4, clearedIslands: [] }), true);
  assert.strictEqual(catalog.islandUnlocked(isl('neon_abyss'), { level: 3, clearedIslands: ['neon_meadow'] }), false);
  assert.strictEqual(catalog.islandUnlocked(isl('neon_abyss'), { level: 3, clearedIslands: [], isAdmin: true }), true);
  const c = catalog.catalogPayload();
  assert.strictEqual(c.islands.length, catalog.ISLANDS.length);
  assert.ok(c.islands.every(i => i.unlockText && i.recLv && i.rewardMul));
  assert.strictEqual(infra.flagOn('worldMap'), true);
});
ok('migration v3->v4 island progress from clearedStages, balances intact', () => {
  const a = { id: 'old3', schemaVersion: 3, flagsSeen: {}, ledgerRecent: [], processedOps: {}, pendingTx: null,
    migratedV2: true, coins: 999, gems: 7, clearedStages: ['meadow', 'snow'],
    units: { vector: { lv: 3, count: 2, evo: 0 } }, loadout: ['vector'] };
  profile.ensureData(a, 'old3');
  assert.strictEqual(a.schemaVersion, 11);
  assert.deepStrictEqual(a.islandProgress.cleared.sort(), ['frost_sector', 'neon_meadow']);
  assert.strictEqual(a.coins, 999); assert.strictEqual(a.gems, 7);
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old3');
  assert.strictEqual(JSON.stringify(a), snap);
});
ok('story chapters 1-4 (Phase 4)', () => {
  assert.strictEqual(catalog.STORY_CHAPTERS.length, 4);
  assert.ok(catalog.STORY_CHAPTERS.every(c => catalog.ISLAND_MAP[c.islandId] && c.lines.length >= 3 && c.reward.coins > 0));
  const a = profile.freshData('story1', 'Story', false);
  assert.deepStrictEqual(a.storyProgress, { cleared: [], claimed: [] });
});

ok('stage4: no emoji in catalog/server/client sources (drawn SVG icons)', () => {
  const files = ['server.js', 'server/catalog.js', 'server/profile.js', 'server/auction.js', 'server/infra.js', 'server/ledger.js',
    'src/client/index.template.html',
    ...fs.readdirSync(path.join(ROOT, 'src/client/js')).map(f => 'src/client/js/' + f)];
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/u;
  // text symbols allowed: star/check/cross/heart/diamond/circle markers
  const allowed = /[★☆✓✕♥◆●◎»]/g;
  for (const f of files) {
    const txt = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(allowed, '');
    assert.ok(!emoji.test(txt), f + ' contains emoji: ' + (txt.match(emoji) || [])[0]);
  }
  // every catalog icon key has a drawn SVG path in the client
  const core = fs.readFileSync(path.join(ROOT, 'src/client/js/00-core.js'), 'utf8');
  const keys = new Set();
  const cat = catalog.catalogPayload();
  (cat.skins || []).forEach(sk => keys.add(sk.icon));
  (cat.equipment.defs || []).forEach(d => keys.add(d.icon));
  assert.ok(keys.size >= 20, 'icon keys ' + keys.size);
  for (const k of keys) assert.ok(core.includes(k + ':'), 'missing ICON_PATHS ' + k);
  assert.ok(catalog.ACHS.every(a => a.icon && core.includes(a.icon + ':')), 'achievement icons');
});
ok('stage4: crit expectation preserved + pity display math', () => {
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const m = srv.match(/CRIT_RATE = ([\d.]+), CRIT_MUL = ([\d.]+)/);
  assert.ok(m, 'crit constants');
  const rate = Number(m[1]), mul = Number(m[2]);
  const expected = (1 / (1 + rate * (mul - 1))) * ((1 - rate) + rate * mul);
  assert.ok(Math.abs(expected - 1) < 1e-9, 'expected dmg factor ' + expected);
  const panels = fs.readFileSync(path.join(ROOT, 'src/client/js/100-panels.js'), 'utf8');
  assert.ok(panels.includes('pityAt-pity'), 'pity remaining = pityAt - pity');
  assert.ok(!panels.includes("天井まであと '+esc(pity)"), 'old inverted pity display gone');
});

ok('stage5: island bosses for all 12 islands + dungeon chest', () => {
  const bosses = catalog.ISLAND_BOSSES.filter(b => !catalog.ISLAND_MAP[b.islandId].event);
  assert.strictEqual(bosses.length, 12);
  assert.strictEqual(new Set(bosses.map(b => b.name)).size, 12);
  for (const isl of catalog.ISLANDS.filter(i => !i.event)) {
    const b = catalog.islandBoss(isl.id);
    assert.ok(b && b.name && b.color && b.hpMul > 0 && b.speedMul > 0 && b.rewardMul > 0, isl.id);
    assert.ok(['single', 'aoe', 'slow'].includes(b.weakRole), isl.id + ' weakRole');
  }
  assert.strictEqual(catalog.DUNGEON.waves, 5);
  assert.strictEqual(catalog.dungeonEventForWave(3).id, 'trap');
  assert.strictEqual(catalog.dungeonEventForWave(4).id, 'hidden');
  assert.strictEqual(catalog.dungeonEventForWave(5).id, 'boss');
  // chest tiers deterministic: low roll common, high roll legend; hidden never common
  assert.strictEqual(catalog.rollDungeonChest(() => 0, 1, 1).tier, 'common');
  assert.strictEqual(catalog.rollDungeonChest(() => 0.999, 1, 1).tier, 'legend');
  for (let i = 0; i < 50; i++) {
    const c = catalog.rollDungeonChest(() => i / 50, 4, 1);
    assert.notStrictEqual(c.tier, 'common');
    assert.ok(c.coins > 0 && c.battleMoney > 0);
  }
  assert.ok(infra.flagOn('dungeon') && infra.flagOn('islandBoss') && infra.flagOn('growth'));
  const c = catalog.catalogPayload();
  assert.ok(c.islands.every(i => i.boss && i.boss.name));
  assert.ok(c.modes.some(m => m.id === 'dungeon'));
});

ok('stage6: evolution III upward compatible + set bonus + trait odds + skins/lines', () => {
  assert.strictEqual(catalog.EVOLUTION.maxEvo, 3);
  assert.deepStrictEqual(catalog.EVOLUTION.costs, [50, 120, 260]);
  const def = catalog.UNITS.vector;
  const e2 = catalog.unitStats(def, 10, 2), e3 = catalog.unitStats(def, 10, 3);
  assert.ok(e3.atk > e2.atk && e3.hp > e2.hp, 'evo3 must not weaken existing units');
  // set bonus: 2pc and 3pc stack on top of base equip stats
  const mk = (slots) => ({ equipment: { items: {
      a: { defId: 'neon_blade', lv: 1 }, b: { defId: 'neon_armor', lv: 1 }, c: { defId: 'swift_boots', lv: 1 } },
    equipped: { vector: slots } } });
  const two = catalog.equipBonus(mk({ weapon: 'a', armor: 'b' }), 'vector');
  assert.strictEqual(two.sets[0].count, 2);
  assert.deepStrictEqual(two.sets[0].activeTiers, [2]);
  assert.ok(Math.abs(two.atk - (0.06 + 0.08)) < 1e-9, '2pc atk ' + two.atk);
  const three = catalog.equipBonus(mk({ weapon: 'a', armor: 'b', accessory: 'c' }), 'vector');
  assert.deepStrictEqual(three.sets[0].activeTiers, [2, 3]);
  assert.ok(Math.abs(three.atk - (0.06 + 0.08 + 0.12)) < 1e-9, '3pc atk ' + three.atk);
  assert.ok(three.reward > 0 && three.rate < -0.08);
  // every equip def belongs to a known set
  for (const d of catalog.EQUIP_DEFS) assert.ok(catalog.EQUIP_SETS[d.set], d.id + ' set');
  const probs = catalog.traitProbabilities();
  assert.ok(Math.abs(probs.reduce((s, t) => s + t.pct, 0) - 100) < 0.2);
  assert.ok(catalog.TRAIT_RANK.unique > catalog.TRAIT_RANK.berserk);
  assert.ok(catalog.TRAIT_REROLL.lockCost > catalog.TRAIT_REROLL.cost);
  const newSkins = catalog.SKINS.filter(s => s.stage6);
  assert.ok(newSkins.length >= 4 && newSkins.every(s => s.price > 0 && s.color && s.icon));
  assert.ok(Object.keys(catalog.UNIT_LINES).length >= 10);
  assert.ok(catalog.UNITS.vector.line.includes('防衛線'));
});

ok('migration v5->v6 dungeon progress, evo3/traitLock preserved', () => {
  const a = { id: 'old5', schemaVersion: 5, flagsSeen: {}, ledgerRecent: [], processedOps: {}, pendingTx: null,
    migratedV2: true, coins: 4321, gems: 9, shards: 77,
    islandProgress: { cleared: ['neon_meadow'], bestWave: {} }, storyProgress: { cleared: [], claimed: [] },
    units: { vector: { lv: 10, count: 2, evo: 3, trait: 'berserk', traitLock: true } }, loadout: ['vector'] };
  profile.ensureData(a, 'old5');
  assert.strictEqual(a.schemaVersion, 11);
  assert.deepStrictEqual(a.dungeonProgress, { cleared: [], bestWave: {}, runs: 0, clears: 0 });
  assert.strictEqual(a.coins, 4321); assert.strictEqual(a.shards, 77);
  assert.strictEqual(a.units.vector.evo, 3);
  assert.strictEqual(a.units.vector.traitLock, true);
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old5');
  assert.strictEqual(JSON.stringify(a), snap);
  const pub = profile.publicProfile(a);
  assert.deepStrictEqual(pub.dungeonProgress.cleared, []);
});

ok('stage7: season 8 weeks, rollover keeps possessions, claim once', () => {
  const t0 = catalog.jstTime(2026, 12, 26, 12);
  const info = catalog.seasonInfo(t0);
  assert.strictEqual(info.no, 2);
  assert.strictEqual(info.endsAt - info.startsAt, 56 * 86400000);
  assert.ok(info.daysLeft >= 50 && info.daysLeft <= 52, 'daysLeft ' + info.daysLeft);
  assert.ok(catalog.SEASON_REWARDS.length >= 8);
  // rollover: points/claimed reset, history kept, coins/units untouched
  const a = profile.freshData('season1', 'Season', false);
  a.coins = 9999; a.units.voltina = { lv: 10, count: 1, evo: 2 };
  catalog.addSeasonPoints(a, 500, t0);
  assert.strictEqual(a.season.points, 500);
  const c1 = catalog.claimSeasonRewardData(a, 3, t0);
  assert.strictEqual(c1.ok, true);
  const c2 = catalog.claimSeasonRewardData(a, 3, t0);
  assert.strictEqual(c2.ok, false, 'double season claim must fail');
  const nextSeason = info.endsAt + 3600000;
  catalog.ensureSeasonData(a, nextSeason);
  assert.strictEqual(a.season.no, 3);
  assert.strictEqual(a.season.points, 0);
  assert.deepStrictEqual(a.season.claimed, []);
  assert.strictEqual(a.season.history.length, 1);
  assert.strictEqual(a.season.history[0].points, 500);
  assert.strictEqual(a.season.lifetimePoints, 500);
  assert.strictEqual(a.coins, 9999, 'coins must not reset');
  assert.strictEqual(a.units.voltina.lv, 10, 'units must not reset');
  // finale doubles season points
  const b = profile.freshData('season2', 'Season2', false);
  const gained = catalog.addSeasonPoints(b, 100, info.endsAt - 86400000);
  assert.strictEqual(gained, 200);
  assert.ok(infra.flagOn('season') && infra.flagOn('eventCalendar') && infra.flagOn('titles') && infra.flagOn('habits'));
});

ok('stage7: event calendar auto start/end by server time + xmas migration', () => {
  const sat = catalog.jstTime(2026, 12, 26, 12); // Saturday
  const fxSat = catalog.eventEffects(sat);
  assert.strictEqual(fxSat.coinMul, 2, 'weekend coin x2');
  assert.strictEqual(fxSat.bossRewardMul, 1.5, 'limited boss Fri-Sun');
  assert.strictEqual(fxSat.xmas, true, 'xmas in season');
  const mon = catalog.jstTime(2026, 12, 28, 12); // Monday noon
  const fxMon = catalog.eventEffects(mon);
  assert.strictEqual(fxMon.coinMul, 1);
  assert.strictEqual(fxMon.pickupWeight, 3);
  const monNight = catalog.jstTime(2026, 12, 28, 20);
  assert.strictEqual(catalog.eventEffects(monNight).pickupWeight, 6, 'pickup fever 19-22');
  const july = catalog.jstTime(2026, 7, 1, 12);
  assert.strictEqual(catalog.xmasActive(july), false, 'xmas off outside calendar (env unset)');
  assert.strictEqual(catalog.xmasActive(catalog.jstTime(2026, 12, 1, 0)), true);
  assert.strictEqual(catalog.xmasActive(catalog.jstTime(2027, 1, 5, 23)), true);
  assert.strictEqual(catalog.xmasActive(catalog.jstTime(2027, 1, 6, 0)), false);
  const newyear = catalog.jstTime(2027, 1, 1, 12);
  assert.strictEqual(catalog.eventEffects(newyear).xpMul, 1.5);
  const cal = catalog.eventCalendar(sat);
  assert.ok(cal.active.some(o => o.id === 'weekend_coin' && o.msLeft > 0));
  assert.ok(cal.upcoming.length >= 3 && cal.upcoming.every(o => o.msUntil >= 0));
  const payload = catalog.catalogPayload(sat);
  assert.strictEqual(payload.xmasActive, true);
  assert.strictEqual(payload.season.no, 2);
  assert.ok(payload.eventCalendar.active.length >= 2);
});

ok('stage7: achievements/titles/collection pct', () => {
  assert.ok(catalog.ACHS.length >= 18, 'achs ' + catalog.ACHS.length);
  assert.ok(catalog.TITLES.length >= 10);
  assert.ok(catalog.COLLECTION_REWARDS.some(r => r.count === 38), 'complete reward');
  const a = profile.freshData('title1', 'Title', false);
  let col = catalog.collectionInfo(a);
  assert.strictEqual(col.total, 38); assert.strictEqual(col.owned, 3);
  assert.strictEqual(col.remaining, 35); assert.ok(col.pct > 7 && col.pct < 8);
  // earn a title, select it, ensureData keeps it; unearned selection is cleared
  a.xp = 100 * 14 * 14; // Lv15
  a.selectedTitle = 't_legend_cmd';
  profile.ensureData(a, 'title1');
  assert.strictEqual(profile.titleFor(a), 'レジェンド・コマンダー');
  a.selectedTitle = 't_complete';
  profile.ensureData(a, 'title1');
  assert.strictEqual(a.selectedTitle, '', 'unearned title cleared');
  const pub = profile.publicProfile(a);
  assert.ok(pub.titles.some(t => t.id === 't_legend_cmd' && t.earned));
  assert.ok(pub.achievements.length === catalog.ACHS.length);
  assert.ok(pub.achievements.every(x => typeof x.remaining === 'number'));
  assert.strictEqual(pub.collection.remaining, 35);
});

ok('stage7: habits free box / world event double-claim guards', () => {
  const t0 = catalog.jstTime(2026, 12, 26, 12);
  const a = profile.freshData('habit1', 'Habit', false);
  const f1 = catalog.claimFreeBoxData(a, t0, () => 0.1);
  assert.strictEqual(f1.ok, true); assert.ok(f1.reward.coins > 0);
  const f2 = catalog.claimFreeBoxData(a, t0 + 60000, () => 0.1);
  assert.strictEqual(f2.ok, false, 'free box cooldown');
  assert.strictEqual(catalog.freeBoxState(a, t0 + 4 * 3600000).ready, true);
  // world event: deterministic slot, claim once only
  const slot = catalog.worldEventSlot(123456);
  const during = slot.startsAt + 60000;
  const ev = catalog.randomWorldEvent(during);
  assert.ok(ev.active && ev.active.slotId === slot.slotId);
  assert.deepStrictEqual(catalog.randomWorldEvent(during).active.reward, ev.active.reward);
  const w1 = catalog.claimWorldEventData(a, during);
  assert.strictEqual(w1.ok, true);
  const w2 = catalog.claimWorldEventData(a, during + 60000);
  assert.strictEqual(w2.ok, false, 'world event double claim must fail');
  const outside = catalog.claimWorldEventData(a, slot.endsAt + 3600000);
  assert.strictEqual(outside.ok, false);
  assert.ok(catalog.LOGIN_MILESTONES.some(m => m.days === 30));
  assert.ok(catalog.LOGIN_MILESTONES.some(m => m.days === 365));
});

ok('migration v6->v7 season/title/habits, balances intact', () => {
  const a = { id: 'old6', schemaVersion: 6, flagsSeen: {}, ledgerRecent: [], processedOps: {}, pendingTx: null,
    migratedV2: true, coins: 31337, gems: 42, shards: 7, loginStreak: 9,
    islandProgress: { cleared: ['neon_meadow'], bestWave: {} }, storyProgress: { cleared: [], claimed: [] },
    dungeonProgress: { cleared: [], bestWave: {}, runs: 0, clears: 0 },
    units: { vector: { lv: 5, count: 2, evo: 1 } }, loadout: ['vector'] };
  profile.ensureData(a, 'old6');
  assert.strictEqual(a.schemaVersion, 11);
  assert.strictEqual(a.coins, 31337); assert.strictEqual(a.gems, 42); assert.strictEqual(a.shards, 7);
  assert.ok(a.season && a.season.points === 0 && Array.isArray(a.season.history));
  assert.strictEqual(a.selectedTitle, '');
  assert.strictEqual(a.loginBest, 9);
  assert.deepStrictEqual(a.loginMilestonesClaimed, []);
  assert.strictEqual(a.freeBoxLast, 0);
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old6');
  assert.strictEqual(JSON.stringify(a), snap);
  const pub = profile.publicProfile(a);
  assert.ok(pub.season && pub.eventCalendar && pub.freeBox && pub.login && pub.collection);
});


const auctionLib = require('../server/auction');
ok('stage8 auction: fee 5% + min bid + price validation', () => {
  assert.strictEqual(auctionLib.feeFor(100), 5);
  assert.strictEqual(auctionLib.netFor(100), 95);
  assert.strictEqual(auctionLib.feeFor(101), 5);
  assert.strictEqual(auctionLib.netFor(101), 96);
  assert.strictEqual(auctionLib.feeFor(19), 0);
  assert.strictEqual(auctionLib.minNextBid({ startPrice: 50, currentBid: 0 }), 50);
  assert.strictEqual(auctionLib.minNextBid({ startPrice: 50, currentBid: 80 }), 81);
  assert.strictEqual(auctionLib.validatePrices(50, 0).ok, true);
  assert.strictEqual(auctionLib.validatePrices(50, 100).ok, true);
  assert.strictEqual(auctionLib.validatePrices(0, 0).ok, false);
  assert.strictEqual(auctionLib.validatePrices(50, 50).ok, false);
  assert.strictEqual(auctionLib.validatePrices(50, 100001).ok, false);
  assert.strictEqual(auctionLib.validatePrices(100001, 0).ok, false);
});
ok('stage8 auction: 24h default, extension window/cap, env-only shortening', () => {
  const cfg = auctionLib.configFromEnv({});
  assert.strictEqual(cfg.durationMs, 24 * 3600 * 1000);
  assert.strictEqual(cfg.extendWindowMs, 2 * 60 * 1000);
  assert.strictEqual(cfg.extendMs, 2 * 60 * 1000);
  const short = auctionLib.configFromEnv({ AUCTION_DURATION_MS: '4000', AUCTION_EXTEND_WINDOW_MS: '2000', AUCTION_EXTEND_MS: '3000' });
  assert.strictEqual(short.durationMs, 4000);
  assert.strictEqual(auctionLib.configFromEnv({ AUCTION_DURATION_MS: '1' }).durationMs, 1000);
  const now = 1000000;
  const a = { state: 'active', endsAt: now + 60000, maxEndsAt: now + 60000 + 30 * 120000, extensions: 0 };
  assert.strictEqual(auctionLib.extensionFor(a, now, cfg), a.endsAt + 120000);
  assert.strictEqual(auctionLib.extensionFor({ ...a, endsAt: now + 3600000 }, now, cfg), null);
  assert.strictEqual(auctionLib.extensionFor({ ...a, extensions: 30 }, now, cfg), null);
  assert.strictEqual(auctionLib.extensionFor({ ...a, endsAt: now - 1 }, now, cfg), null);
  const capped = { state: 'active', endsAt: now + 60000, maxEndsAt: now + 90000, extensions: 29 };
  assert.strictEqual(auctionLib.extensionFor(capped, now, cfg), now + 90000);
});
ok('stage8 auction: migration v7->v8 adds containers, balances/units intact', () => {
  const a = { id: 'old7', schemaVersion: 7, flagsSeen: {}, ledgerRecent: [], processedOps: {}, pendingTx: null,
    migratedV2: true, coins: 999, gems: 123, shards: 4,
    units: { vector: { lv: 5, count: 2, evo: 1 }, blast: { lv: 1, count: 1, evo: 0 } }, loadout: ['vector'],
    marketListing: { unitId: 'vector', price: 10, at: 1 } };
  profile.ensureData(a, 'old7');
  assert.strictEqual(a.schemaVersion, 11);
  assert.strictEqual(a.coins, 999); assert.strictEqual(a.gems, 123);
  assert.strictEqual(a.units.vector.count, 2);
  assert.strictEqual(a.auctionListing, null);
  assert.deepStrictEqual(a.auctionFavorites, []);
  assert.deepStrictEqual(a.auctionHistory, []);
  assert.deepStrictEqual(a.marketListing, { unitId: 'vector', price: 10, at: 1 });
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old7');
  assert.strictEqual(JSON.stringify(a), snap);
  const pub = profile.publicProfile(a);
  assert.strictEqual(pub.auctionListing, null);
  assert.deepStrictEqual(pub.auctionFavorites, []);
  assert.strictEqual(infra.flagOn('auction'), true);
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'src/client/js/90-net.js'), 'utf8');
  for (const ev of ['auctionCreate', 'auctionBid', 'auctionBuyNow', 'auctionCancel']) {
    assert.ok(srv.includes("'" + ev + "'"), 'server OP event ' + ev);
    assert.ok(cli.includes("'" + ev + "'"), 'client OP event ' + ev);
  }
  // client must not be able to set auction duration/endsAt
  assert.ok(!srv.includes('payload.durationMs') && !srv.includes('payload.endsAt'));
});

const clanWarLib = require('../server/clanwar');
ok('stage9 clan war: week boundaries (Mon 0:00 JST) + prev week', () => {
  // 2026-12-26 06:00 JST (Sat) -> week of Mon 2026-12-21
  const sat = Date.UTC(2026, 11, 25, 21, 0, 0); // = 12/26 06:00 JST
  const w = clanWarLib.clanWarWeek(sat);
  assert.strictEqual(w.id, 'CW2026-12-21');
  assert.strictEqual(w.endsAt - w.startsAt, 7 * 86400000);
  assert.strictEqual(new Date(w.startsAt + 9 * 3600000).toISOString(), '2026-12-21T00:00:00.000Z');
  // Monday 00:00 JST exactly starts the new week; 1ms before is previous week
  assert.strictEqual(clanWarLib.clanWarWeek(w.endsAt).id, 'CW2026-12-28');
  assert.strictEqual(clanWarLib.clanWarWeek(w.endsAt - 1).id, 'CW2026-12-21');
  assert.strictEqual(clanWarLib.prevWeekId('CW2026-12-21'), 'CW2026-12-14');
  assert.strictEqual(clanWarLib.weekStartsAt('CW2026-12-21'), w.startsAt);
});
ok('stage9 clan war: locked clan is the one held at week start (no double-dip)', () => {
  const start = clanWarLib.weekStartsAt('CW2026-12-21');
  const day = 86400000;
  // member since before week start, still in clan
  assert.strictEqual(clanWarLib.lockedClanAt({ clanName: 'Alpha', clanSince: start - day, clanHistory: [] }, start), 'Alpha');
  // legacy member (clanSince unknown = 0)
  assert.strictEqual(clanWarLib.lockedClanAt({ clanName: 'Alpha', clanSince: 0, clanHistory: [] }, start), 'Alpha');
  // joined mid-week: not eligible this week
  assert.strictEqual(clanWarLib.lockedClanAt({ clanName: 'Alpha', clanSince: start + day, clanHistory: [] }, start), '');
  // was in Alpha at start, moved to Beta mid-week: locked to Alpha only
  const moved = { clanName: 'Beta', clanSince: start + 2 * day,
    clanHistory: [{ name: 'Alpha', since: start - 30 * day, until: start + 2 * day }] };
  assert.strictEqual(clanWarLib.lockedClanAt(moved, start), 'Alpha');
  // left mid-week without joining another: still locked to Alpha
  const left = { clanName: '', clanSince: 0,
    clanHistory: [{ name: 'Alpha', since: start - 30 * day, until: start + day }] };
  assert.strictEqual(clanWarLib.lockedClanAt(left, start), 'Alpha');
  // never in a clan
  assert.strictEqual(clanWarLib.lockedClanAt({ clanName: '', clanSince: 0, clanHistory: [] }, start), '');
});
ok('stage9 clan war: pairing deterministic, odd clan gets CPU target, rewards', () => {
  const pairs = clanWarLib.pairClans(['Beta', 'Alpha', 'Gamma', 'Delta'], 'CW2026-12-21');
  const pairs2 = clanWarLib.pairClans(['Delta', 'Gamma', 'Beta', 'Alpha'], 'CW2026-12-21');
  for (const [k, v] of pairs) { assert.strictEqual(pairs2.get(k), v); assert.strictEqual(pairs.get(v), k); }
  const odd = clanWarLib.pairClans(['Alpha', 'Beta', 'Gamma'], 'CW2026-12-21');
  assert.strictEqual([...odd.values()].filter(v => v === null).length, 1);
  assert.strictEqual(clanWarLib.pairClans(['Solo'], 'CW2026-12-21').get('Solo'), null);
  const cpu1 = clanWarLib.cpuTargetScore(1, 'CW2026-12-21', 'Solo');
  assert.strictEqual(cpu1, clanWarLib.cpuTargetScore(1, 'CW2026-12-21', 'Solo'));
  assert.ok(cpu1 >= 200 && cpu1 <= 500);
  assert.ok(clanWarLib.cpuTargetScore(5, 'CW2026-12-21', 'Big') > cpu1);
  assert.strictEqual(clanWarLib.warResult(10, 5), 'win');
  assert.strictEqual(clanWarLib.warResult(5, 5), 'draw');
  assert.strictEqual(clanWarLib.warResult(5, 10), 'lose');
  // reward: base + personal bonus capped at 1000
  assert.deepStrictEqual(clanWarLib.warReward('win', 300), { coins: 1800, gems: 30, shards: 40 });
  assert.strictEqual(clanWarLib.warReward('win', 99999).coins, 2500);
  assert.strictEqual(clanWarLib.matchId('CW2026-12-21', 'Alpha'), 'CW2026-12-21:Alpha');
  // battle score composition
  assert.strictEqual(clanWarLib.battleScore({ wave: 10, kills: 100, won: true, mode: 'normal' }), 450);
  assert.strictEqual(clanWarLib.battleScore({ wave: 5, kills: 50, won: true, mode: 'dungeon' }), 375);
  assert.strictEqual(clanWarLib.battleScore({ wave: 3, kills: 10, won: false, mode: 'normal' }), 65);
  // clan base validation
  assert.deepStrictEqual(clanWarLib.validClanBase({ flag: 'flame', color: '#f43f5e', showcase: 'vector' }, { vector: {} }),
    { flag: 'flame', color: '#f43f5e', showcase: 'vector' });
  assert.deepStrictEqual(clanWarLib.validClanBase({ flag: 'bad', color: 'red', showcase: 'nope' }, {}),
    { flag: 'bolt', color: '#34d399', showcase: '' });
});

const arenaLib = require('../server/arena');
ok('stage10 arena: deterministic simulation (same teams + seed reproduce)', () => {
  const teamA = [{ unitId: 'vector', lv: 5 }, { unitId: 'blast', lv: 5 }, { unitId: 'frosty', lv: 4 }, { unitId: 'pico', lv: 3 }];
  const teamB = arenaLib.cpuOpponent(1000).team;
  const s1 = arenaLib.simulateArena(teamA, teamB, 'seed-fixed-1');
  const s2 = arenaLib.simulateArena(teamA, teamB, 'seed-fixed-1');
  assert.deepStrictEqual(s1, s2);
  assert.ok(['A', 'B', 'draw'].includes(s1.winner));
  assert.ok(s1.log.length > 0 && s1.rounds >= 1 && s1.rounds <= arenaLib.MAX_ROUNDS);
  // log HP values are consistent: final log HP per fighter matches team result
  for (const f of [...s1.teamA, ...s1.teamB]) {
    const last = [...s1.log].reverse().find(e => e.targetSide === f.side && e.targetIdx === f.idx);
    if (last) assert.strictEqual(last.targetHp, f.hp);
  }
  // different seed may differ but must stay valid; stronger team wins reliably
  const strong = [{ unitId: 'zero_kaiser', lv: 10, evo: 3 }, { unitId: 'seraph', lv: 10, evo: 3 },
    { unitId: 'tempest', lv: 10, evo: 3 }, { unitId: 'glacier', lv: 10, evo: 3 }];
  const weak = [{ unitId: 'vector', lv: 1 }, { unitId: 'bolt', lv: 1 }];
  for (const seed of ['a', 'b', 'c', 'd', 'e'])
    assert.strictEqual(arenaLib.simulateArena(strong, weak, seed).winner, 'A');
  // mirror match with same seed is reproducible and terminates
  const mirror = arenaLib.simulateArena(teamA, teamA, 'mirror');
  assert.deepStrictEqual(mirror, arenaLib.simulateArena(teamA, teamA, 'mirror'));
});
ok('stage10 arena: ranks, elo delta, first-reach reward granted once only', () => {
  assert.strictEqual(arenaLib.rankFor(0).id, 'bronze');
  assert.strictEqual(arenaLib.rankFor(1000).id, 'silver');
  assert.strictEqual(arenaLib.rankFor(1100).id, 'gold');
  assert.strictEqual(arenaLib.rankFor(1750).id, 'master');
  assert.strictEqual(arenaLib.rankFor(1750).next, null);
  assert.ok(arenaLib.ratingDelta(1000, 1000, 'win') >= 8);
  assert.ok(arenaLib.ratingDelta(1000, 1000, 'lose') <= -4);
  assert.ok(arenaLib.ratingDelta(1000, 1400, 'win') > arenaLib.ratingDelta(1000, 600, 'win'));
  const base = { rating: 1095, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0,
    bestRating: 1095, lastMatchAt: 0, dailyDate: '', dailyCount: 0, claimedRanks: [], history: [] };
  const r1 = arenaLib.applyArenaResult(base, 1000, 'win', '2026-12-26', 1000);
  assert.strictEqual(r1.rankRewards.length, 1);
  assert.strictEqual(r1.rankRewards[0].rankId, 'gold');
  assert.strictEqual(r1.reward.coins, arenaLib.MATCH_REWARDS.win.coins + 1000);
  // drop below gold and climb back: no second first-reach reward
  const dropped = { ...r1.next, rating: 1090 };
  const r2 = arenaLib.applyArenaResult(dropped, 1000, 'win', '2026-12-26', 2000);
  assert.ok(r2.next.rating >= 1100);
  assert.strictEqual(r2.rankRewards.length, 0);
  assert.strictEqual(r2.reward.coins, arenaLib.MATCH_REWARDS.win.coins);
  // master grants the limited skin exactly once
  const nearMaster = { ...base, rating: 1745, bestRating: 1745, claimedRanks: ['gold', 'platinum', 'diamond'] };
  const r3 = arenaLib.applyArenaResult(nearMaster, 1700, 'win', '2026-12-26', 3000);
  assert.strictEqual(r3.rankRewards.length, 1);
  assert.strictEqual(r3.rankRewards[0].skin, 'skin_arena_master');
  const r4 = arenaLib.applyArenaResult({ ...r3.next, rating: 1740 }, 1700, 'win', '2026-12-26', 4000);
  assert.strictEqual(r4.rankRewards.length, 0);
  // daily count resets on a new day
  const r5 = arenaLib.applyArenaResult({ ...r1.next, dailyDate: '2026-12-26', dailyCount: 9 }, 1000, 'lose', '2026-12-27', 5000);
  assert.strictEqual(r5.next.dailyCount, 1);
  const cfg = arenaLib.configFromEnv({});
  assert.strictEqual(cfg.cooldownMs, 10000); assert.strictEqual(cfg.dailyLimit, 10);
});
ok('stage9/10 migration v8->v9->v10 adds containers, balances/units/clan intact', () => {
  const a = { id: 'old8', schemaVersion: 8, flagsSeen: {}, ledgerRecent: [], processedOps: {}, pendingTx: null,
    migratedV2: true, coins: 777, gems: 55, shards: 3, clanName: 'Alpha', clanContrib: 42,
    units: { vector: { lv: 5, count: 2, evo: 1 } }, loadout: ['vector'],
    auctionListing: null, auctionFavorites: [], auctionHistory: [] };
  profile.ensureData(a, 'old8');
  assert.strictEqual(a.schemaVersion, 11);
  assert.strictEqual(a.coins, 777); assert.strictEqual(a.gems, 55);
  assert.strictEqual(a.clanName, 'Alpha'); assert.strictEqual(a.clanContrib, 42);
  assert.deepStrictEqual(a.clanWar, { weekId: '', lockedClan: '', score: 0, countedRuns: [] });
  assert.deepStrictEqual(a.clanWarHistory, []);
  assert.strictEqual(a.clanBase, null);
  assert.strictEqual(a.arena.rating, arenaLib.ARENA_START_RATING);
  assert.deepStrictEqual(a.arena.claimedRanks, []);
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old8');
  assert.strictEqual(JSON.stringify(a), snap);
  const pub = profile.publicProfile(a);
  assert.ok(pub.clanWar && pub.arena && pub.arena.rank && pub.arena.dailyLeft === 10);
  assert.strictEqual(infra.flagOn('clanWar'), true);
  assert.strictEqual(infra.flagOn('arena'), true);
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'src/client/js/90-net.js'), 'utf8');
  for (const ev of ['claimClanWarReward', 'arenaMatch']) {
    assert.ok(srv.includes("'" + ev + "'"), 'server OP event ' + ev);
    assert.ok(cli.includes("'" + ev + "'"), 'client OP event ' + ev);
  }
  // arena skin is reward-only: buySkin must reject it
  assert.ok(srv.includes('def.arenaOnly'));
  const skin = catalog.SKINS.find(s => s.id === 'skin_arena_master');
  assert.ok(skin && skin.arenaOnly && skin.price === 0);
});

const life = require('../server/life');
ok('stage11 exchange prices + limited box rotation + pickup chance', () => {
  assert.strictEqual(life.exchangePriceFor(catalog.UNITS.vector), 30);
  assert.strictEqual(life.exchangePriceFor(catalog.UNITS.railgun_ace), 800);
  assert.strictEqual(life.exchangePriceFor(catalog.UNITS.santa_farm), null);
  for (const box of [catalog.BOXES.aurora, catalog.BOXES.void]) {
    assert.ok(box.limited && box.priceGems === 60);
    assert.strictEqual(box.contents.reduce((t, c) => t + c.rate, 0), 100);
    assert.ok(box.contents.some(c => c.unitId === box.pickupUnitId));
  }
  const w0 = life.limitedBoxWindow(Date.UTC(2026, 11, 21) - 9 * 3600000 + 3600000);
  assert.strictEqual(w0.activeId, 'aurora');
  assert.strictEqual(w0.endsAt - w0.startsAt, 7 * 86400000);
  const w1 = life.limitedBoxWindow(w0.endsAt + 1000);
  assert.strictEqual(w1.activeId, 'void');
  assert.strictEqual(life.limitedBoxState('aurora', w0.startsAt + 1000).active, true);
  assert.strictEqual(life.limitedBoxState('void', w0.startsAt + 1000).active, false);
  assert.strictEqual(life.limitedBoxState('void', w0.startsAt + 1000).startsAt, w0.endsAt);
  const pu = catalog.pickupNow();
  assert.ok(pu.unitId && pu.endsAt > Date.now() - 3600000);
  assert.ok(pu.weight === 3 || pu.weight === 6);
  assert.ok(pu.chancePct > 0 && pu.chancePct <= catalog.GACHA_RATES[pu.rarity]);
  const cat = catalog.catalogPayload();
  assert.ok(cat.boxes.aurora.active !== cat.boxes.void.active);
  assert.strictEqual(cat.gacha.exchangePrices.legend, 800);
});
ok('stage12 home placement validation + code + sanitize', () => {
  const owned = { sofa: 1, chair: 2, rug_neon: 1 };
  assert.ok(life.validatePlacement([{ id: 'sofa', x: 0, y: 0 }, { id: 'chair', x: 2, y: 0 }], owned).ok);
  assert.ok(!life.validatePlacement([{ id: 'sofa', x: 0, y: 0 }, { id: 'chair', x: 1, y: 0 }], owned).ok); // overlap
  assert.ok(!life.validatePlacement([{ id: 'sofa', x: 7, y: 0 }], owned).ok); // out of grid
  assert.ok(!life.validatePlacement([{ id: 'sofa', x: 0, y: 0 }, { id: 'sofa', x: 3, y: 0 }], owned).ok); // not owned x2
  assert.ok(!life.validatePlacement([{ id: 'nope', x: 0, y: 0 }], owned).ok);
  assert.strictEqual(life.homeCodeFor('alice'), life.homeCodeFor('alice'));
  assert.notStrictEqual(life.homeCodeFor('alice'), life.homeCodeFor('bob'));
  const home = life.sanitizeHome({ furniture: { sofa: 1, bogus: 5 },
    placed: [{ id: 'sofa', x: 0, y: 0 }], showcase: ['vector', 'nope', 'blast', 'frosty', 'bolt'] },
    { vector: {}, blast: {}, frosty: {}, bolt: {} }, 'alice');
  assert.deepStrictEqual(Object.keys(home.furniture), ['sofa']);
  assert.strictEqual(home.placed.length, 1);
  assert.strictEqual(home.showcase.length, 3);
  assert.ok(/^[A-Z0-9]{6}$/.test(home.code));
  assert.ok(life.FURNITURE.length >= 10 && life.FURNITURE.every(f => f.price > 0));
});
ok('stage12 pets: bonus stages are modest, exp/evolution data', () => {
  assert.ok(life.PETS.length >= 5);
  assert.deepStrictEqual(life.PET_STAGES.map(s => s.coinBonusPct), [1, 2, 3, 5]);
  const pets = life.sanitizePets({ owned: { pet_mochi: { stage: 2, exp: 50 }, bogus: { stage: 9 } },
    active: 'pet_mochi' });
  assert.strictEqual(life.activePetBonusPct(pets), 3);
  assert.strictEqual(life.activePetBonusPct(life.defaultPets()), 0);
  life.gainPetExp(pets, 10);
  assert.strictEqual(pets.owned.pet_mochi.exp, 60);
  assert.strictEqual(life.PET_STAGES[3].expNeed, null);
});
ok('stage13 minigames: server validation, caps, quiz secrecy', () => {
  const idx = life.pickQuiz(42, 5);
  assert.strictEqual(new Set(idx).size, 5);
  const answers = idx.map(qi => life.QUIZ_BANK[qi].answer);
  assert.deepStrictEqual(life.gradeQuiz(idx, answers), { ok: true, correct: 5, points: 50 });
  assert.strictEqual(life.gradeQuiz(idx, [0, 0, 0, 0, 0]).points <= 50, true);
  const targets = life.makeTargets(7);
  assert.strictEqual(targets.length, 10);
  assert.ok(targets.every(t => t.x >= 0 && t.x <= 100 && t.y >= 0 && t.y <= 100));
  assert.strictEqual(life.validateTargetHits([300, 700, 1200], 10).points, 15);
  assert.ok(!life.validateTargetHits([100, 150], 10).ok); // mashing
  assert.ok(!life.validateTargetHits(new Array(11).fill(0).map((_, i) => i * 300), 10).ok); // too many
  assert.strictEqual(life.validateRace([600, 1300, 2100, 3000, 3900]).points, 50);
  assert.ok(!life.validateRace([100, 200, 300, 400, 500]).ok); // scripted instant
  assert.ok(!life.validateRace([600, 1300]).ok);
  assert.deepStrictEqual(life.minigameReward(50), { coins: 100, shards: 2 });
  const mg = life.defaultMinigame();
  mg.date = '2026-12-25'; mg.points = 200; mg.plays = { quiz: 5 };
  life.rollMinigameDay(mg, '2026-12-26');
  assert.strictEqual(mg.points, 0); assert.deepStrictEqual(mg.plays, {});
  const cfg = life.minigameConfigFromEnv({});
  assert.strictEqual(cfg.dailyPointCap, 300); assert.strictEqual(cfg.dailyPlays, 5);
  assert.strictEqual(cfg.cooldownMs, 20000);
  // quiz answers must not be in the catalog payload
  const catJson = JSON.stringify(catalog.catalogPayload());
  assert.ok(!catJson.includes('天井カウンターでLegend以上'));
});
ok('stage11-14 migration v9->v10 + op events + flags + youtube link', () => {
  const a = { id: 'old9', schemaVersion: 9, flagsSeen: {}, ledgerRecent: [], processedOps: {},
    pendingTx: null, migratedV2: true, coins: 4321, gems: 12, shards: 900,
    units: { vector: { lv: 3, count: 1, evo: 0 } }, loadout: ['vector'],
    clanWar: { weekId: '', lockedClan: '', score: 0, countedRuns: [] }, clanWarHistory: [],
    arena: { rating: 1000, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0,
      bestRating: 1000, lastMatchAt: 0, dailyDate: '', dailyCount: 0, claimedRanks: [], history: [] } };
  profile.ensureData(a, 'old9');
  assert.strictEqual(a.schemaVersion, 11);
  assert.strictEqual(a.coins, 4321); assert.strictEqual(a.shards, 900);
  assert.deepStrictEqual(a.home.furniture, {});
  assert.deepStrictEqual(a.pets, { owned: {}, active: '' });
  assert.strictEqual(a.minigame.points, 0);
  assert.strictEqual(a.boxTickets.aurora, 0); assert.strictEqual(a.boxTickets.void, 0);
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old9');
  assert.strictEqual(JSON.stringify(a), snap);
  const pub = profile.publicProfile(a);
  assert.ok(pub.home.code && pub.pets && pub.minigame.dailyPointCap === 300);
  for (const f of ['gachaExchange', 'limitedBox', 'home', 'pet', 'minigame', 'shortsLink'])
    assert.strictEqual(infra.flagOn(f), true, f);
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'src/client/js/90-net.js'), 'utf8');
  for (const ev of ['exchangeUnit', 'buyFurniture', 'adoptPet', 'feedPet', 'evolvePet', 'minigameFinish']) {
    assert.ok(srv.includes("'" + ev + "'"), 'server OP event ' + ev);
    assert.ok(cli.includes("'" + ev + "'"), 'client OP event ' + ev);
  }
  const cat = catalog.catalogPayload();
  assert.strictEqual(cat.youtube.url, 'https://www.youtube.com/channel/UCXPVcW5ryzohXuyJLUmUzOA');
  assert.strictEqual(cat.youtube.channelName, 'じーえす');
  assert.ok(cat.furniture.length >= 10 && cat.pets.length >= 5 && cat.minigames.length === 3);
});


ok('quality: role labels/strength/weakness/combo for every unit', () => {
  for (const u of Object.values(catalog.UNITS)) {
    assert.ok(u.roleLabel && u.roleLabel.includes(catalog.ROLE_META[u.role].label), u.id);
    assert.ok(u.strength && u.weakness && u.comboHint, u.id);
    assert.ok(Array.isArray(u.recommendedWith) && u.recommendedWith.length >= 1, u.id);
    for (const id of u.recommendedWith) assert.ok(catalog.UNITS[id], u.id + '->' + id);
    if (u.atk > 0) assert.ok(u.dps > 0 && u.costEfficiency > 0, u.id);
    if (u.farm > 0) assert.ok(u.farmPaybackWaves > 0, u.id);
  }
  const cat = catalog.catalogPayload();
  assert.ok(cat.roleMeta.single && cat.synergies.length >= 5 && cat.upgradeMilestones.length === 4);
});

ok('quality: synergy rewards role mixing, capped at +12%', () => {
  const mono = catalog.computeSynergy([{ id: 1, role: 'aoe' }, { id: 2, role: 'aoe' }]);
  assert.deepStrictEqual(mono.active, []);
  assert.strictEqual(mono.atkMulByRole.aoe, 1);
  const mix = catalog.computeSynergy([
    { id: 1, role: 'single', chain: 3 }, { id: 2, role: 'aoe' },
    { id: 3, role: 'slow' }, { id: 4, role: 'farm', farmAura: true, x: 0, z: 0 },
    { id: 5, role: 'aoe', x: 5, z: 0 }, { id: 6, role: 'single', x: 30, z: 0 }]);
  for (const id of ['frost_blast', 'pin_snipe', 'chain_storm', 'trinity', 'economy', 'farm_aura'])
    assert.ok(mix.active.includes(id), id);
  assert.strictEqual(mix.atkMulByRole.aoe, 1.12);
  assert.strictEqual(mix.atkMulByRole.single, 1.10);
  assert.strictEqual(mix.farmMul, 1.10);
  assert.strictEqual(mix.chainBonus, 1);
  for (const mul of Object.values(mix.mulByTowerId)) assert.ok(mul <= catalog.SYNERGY_ATK_CAP);
  assert.strictEqual(mix.mulByTowerId[5], 1.12); // aura included but capped
  assert.strictEqual(mix.mulByTowerId[6], 1.10); // out of aura radius
  const load = catalog.synergyForLoadout(['vector', 'blast']);
  assert.deepStrictEqual(load.active, []);
  assert.ok(load.missing.some(m => m.id === 'frost_blast' && m.missing === '減速支援'));
  const starters = catalog.synergyForLoadout(catalog.STARTERS);
  assert.ok(starters.active.some(s => s.id === 'trinity'));
});

ok('quality: qualitative upgrade/evolution changes attack method', () => {
  const U = catalog.UNITS, q = catalog.towerQualitative;
  assert.deepStrictEqual(q(U.vector, 1, 0).labels, []);
  assert.strictEqual(q(U.vector, 3, 0).multiShot, 1);
  assert.strictEqual(q(U.vector, 5, 0).multiShot, 2);
  assert.strictEqual(q(U.vector, 1, 2).multiShot, 1); // evoII grants multi-shot
  assert.strictEqual(q(U.vector, 1, 3).multiShotFactor, 0.65);
  assert.strictEqual(q(U.voltina, 1, 0).chain, 3);
  assert.strictEqual(q(U.voltina, 5, 3).chain, 5); // capped
  assert.ok(q(U.blast, 3, 0).aoe > U.blast.aoe);
  assert.deepStrictEqual(q(U.blast, 5, 0).aoeDecay, [1, 0.75, 0.55]);
  assert.strictEqual(q(U.frosty, 3, 0).aoe, 2.5); // single slow becomes area slow
  assert.ok(q(U.frosty, 5, 0).slow < U.frosty.slow);
  assert.ok(q(U.cryo, 1, 2).slowDur > U.cryo.slowDur);
  assert.strictEqual(q(U.pico, 3, 0).farmAura, true);
  assert.strictEqual(q(U.pico, 1, 3).farmAura, true);
  assert.ok(q(U.pico, 5, 2).farmMul > 1.4);
  for (const u of Object.values(U)) {
    const full = q(u, 5, 3);
    assert.ok(full.chain <= 5 && full.multiShot <= 2, u.id);
    if (full.slow) assert.ok(full.slow >= 0.28, u.id);
  }
});

ok('quality: balance outliers trimmed, weak starters lifted', () => {
  const U = catalog.UNITS;
  // single-target cost efficiency of the former outliers
  assert.ok(U.voltina.costEfficiency <= 0.18, 'voltina ' + U.voltina.costEfficiency);
  assert.ok(U.frostqueen.costEfficiency <= 0.20, 'frostqueen ' + U.frostqueen.costEfficiency);
  assert.ok(U.spark.costEfficiency <= 0.21);
  // weak early units lifted but still below mid-tier efficiency
  assert.ok(U.frosty.atk >= 14 && U.snipe_jr.atk >= 22 && U.cryo.atk >= 42);
  // starters still fit the 500 starting money exactly
  const starterCost = catalog.STARTERS.reduce((s, id) => s + U[id].cost, 0);
  assert.ok(starterCost <= 500, 'starterCost ' + starterCost);
});

ok('quality: nextGoals surfaces near/claimable goals, save untouched', () => {
  const a = profile.freshData('goal_tester', 'Goal', false);
  const before = JSON.stringify({ coins: a.coins, units: a.units, schemaVersion: a.schemaVersion });
  const goals = profile.nextGoals(a);
  assert.ok(goals.length >= 1 && goals.length <= 5);
  for (const g of goals) {
    assert.ok(g.label && g.target > 0 && g.remaining >= 0 && g.pct >= 0 && g.pct <= 100);
    assert.ok(!g.label.includes('アリーナ'), 'fresh arena title must not dominate');
  }
  assert.strictEqual(JSON.stringify({ coins: a.coins, units: a.units, schemaVersion: a.schemaVersion }), before);
  a.units.vector.lv = 10; a.shards = 999; a.pity = 49;
  a.islandProgress.bestWave.neon_meadow = 9; a.bestWave = 9;
  const goals2 = profile.nextGoals(a);
  assert.ok(goals2.some(g => g.claimable), 'claimable first: ' + JSON.stringify(goals2));
  assert.strictEqual(goals2[0].claimable, true);
  const pub = profile.publicProfile(a);
  assert.ok(Array.isArray(pub.nextGoals) && pub.loadoutSynergy.active.length >= 1);
  assert.strictEqual(pub.schemaVersion, 11);
});


/* ===== NEON platform Ver.1.0 ===== */
const platform = require('../server/platform');
ok('platform: migration v10->v11 preserves save, adds platform', () => {
  const a = profile.freshData('pf_tester', 'PF', false);
  a.schemaVersion = 10; delete a.platform;
  const coins = a.coins, units = JSON.stringify(a.units);
  profile.ensureData(a, 'pf_tester');
  assert.strictEqual(a.schemaVersion, 11);
  assert.strictEqual(a.coins, coins);
  assert.strictEqual(JSON.stringify(a.units), units);
  assert.strictEqual(a.platform.run.bestScore, 0);
  const pub = profile.publicProfile(a);
  assert.strictEqual(pub.platform.games.length, 4);
  assert.ok(pub.platform.achievements.length >= 10);
});
ok('platform: run validation caps forged scores', () => {
  const v = platform.validateRun(10, { score: 999999, time: 999, coins: 9999 });
  assert.ok(v.score <= 2700 && v.coinsCollected <= 90 && v.rewardCoins <= 400);
  const v2 = platform.validateRun(60, { score: 6000, time: 60, coins: 80 });
  assert.strictEqual(v2.score, 6000);
  assert.ok(v2.rewardCoins > 0 && v2.rewardXp > 0);
});
ok('platform: arena room authoritative combat + bots + end', () => {
  const room = platform.createRoom('arena', { practice: true, duration: 30 });
  const me = platform.joinRoom(room, 's1', 'pf_tester', 'Me', false);
  const foe = platform.joinRoom(room, 's2', 'foe1', 'Foe', false);
  for (let i = 0; i < 2; i++) platform.joinRoom(room, 'bot' + i, '', 'CPU' + i, true);
  assert.strictEqual(room.players.size, 4);
  me.x = -5; me.z = -6; foe.x = -5; foe.z = -1;
  let now = Date.now();
  platform.setInput(room, 's1', { mx: 0, mz: 0, aim: 0, fire: true, weapon: 2 }, now);
  for (let i = 0; i < 90 && foe.alive; i++) { now += 50; platform.tickRoom(room, 0.05, now); }
  assert.ok(foe.hp < 100, 'railgun hit foe hp=' + foe.hp);
  const snap = platform.snapshot(room, now);
  assert.strictEqual(snap.players.length, 4);
  assert.ok(snap.map.walls.length >= 4);
  // movement speed is server capped
  const x0 = me.x;
  platform.setInput(room, 's1', { mx: 1, mz: 0, aim: 0, fire: false }, now + 100);
  platform.tickRoom(room, 0.05, now + 150);
  assert.ok(Math.abs(me.x - x0) <= 7.2 * 0.05 + 0.01);
  // end + reward
  room.endsAt = now;
  const ev = platform.tickRoom(room, 0.05, now + 1);
  assert.ok(ev.some(e => e.type === 'ended'));
  assert.ok(room.results.players.length === 4);
});
ok('platform: strike hitscan, reload, team friendly-fire off, practice targets', () => {
  const room = platform.createRoom('strike', { mode: 'team', duration: 30 });
  const a = platform.joinRoom(room, 's1', 'a1', 'A', false);
  const b = platform.joinRoom(room, 's2', 'b1', 'B', false);
  assert.notStrictEqual(a.team, b.team);
  a.x = 8; a.z = -10; b.x = 8; b.z = 0; b.invulnUntil = 0; /* スポーン無敵を解除して判定 */
  let now = Date.now();
  platform.setInput(room, 's1', { mx: 0, mz: 0, aim: 0, pitch: 0, fire: true, weapon: 2 }, now);
  platform.tickRoom(room, 0.05, now + 50);
  assert.ok(b.hp < 100, 'sniper hit hp=' + b.hp);
  assert.strictEqual(a.ammo, 4);
  const pr = platform.createRoom('strike', { practice: true, duration: 30 });
  const me = platform.joinRoom(pr, 's9', 'me1', 'Me', false);
  assert.strictEqual(pr.targets.length, 6);
  me.x = 8; me.z = 10;
  const tg = pr.targets[0]; tg.x = 8; tg.z = 0; tg.y = 1.62; tg.hp = 10;
  platform.setInput(pr, 's9', { mx: 0, mz: 0, aim: Math.PI, pitch: 0, fire: true, weapon: 0 }, now);
  platform.tickRoom(pr, 0.05, now + 50);
  assert.strictEqual(me.kills, 1, 'practice target down');
});
ok('platform: strike dash/slide/headshot', () => {
  const room = platform.createRoom('strike', { mode: 'dm', duration: 30 });
  const a = platform.joinRoom(room, 's1', 'a1', 'A', false);
  const b = platform.joinRoom(room, 's2', 'b1', 'B', false);
  a.x = 0; a.z = 10; b.invulnUntil = 0;
  let now = Date.now();
  // dash: faster than walk, cooldown enforced
  platform.setInput(room, 's1', { mx: 0, mz: -1, aim: Math.PI, dash: true }, now);
  const z0 = a.z;
  for (let i = 0; i < 7; i++) { now += 50; platform.tickRoom(room, 0.05, now); }
  assert.ok(z0 - a.z > 6.4 * 0.35 + 0.5, 'dash covers more ground: ' + (z0 - a.z));
  const snap = platform.snapshot(room, now);
  assert.ok('dashing' in snap.players[0] && 'sliding' in snap.players[0]);
  // slide: forward burst
  now += 3000;
  platform.setInput(room, 's1', { mx: 0, mz: -1, aim: Math.PI, slide: true }, now);
  const z1 = a.z;
  for (let i = 0; i < 6; i++) { now += 50; platform.tickRoom(room, 0.05, now); }
  assert.ok(z1 - a.z > 1.2, 'slide moves forward: ' + (z1 - a.z));
  // headshot: pitch up at head height from 10m -> dmg x1.7
  a.x = 8; a.z = 10; b.x = 8; b.z = 0; b.hp = 100; b.invulnUntil = 0;
  now += 100;
  platform.setInput(room, 's1', { mx: 0, mz: 0, aim: Math.PI, pitch: 0.01, fire: true, weapon: 2 }, now);
  const ev = platform.tickRoom(room, 0.05, now + 50);
  assert.ok(ev.some(e => e.type === 'hitmark' && e.head), 'headshot hitmark event');
  assert.ok(b.hp <= 100 - 85, 'headshot dmg amplified hp=' + b.hp);
});
ok('platform: strike strafe-right is screen-right and jump physics', () => {
  const room = platform.createRoom('strike', { mode: 'dm', duration: 30 });
  const a = platform.joinRoom(room, 's1', 'a1', 'A', false);
  // facing -z (aim=PI): screen right is +x, so D (mx=1) must increase x
  a.x = 0; a.z = 10; a.invulnUntil = 0;
  let now = Date.now();
  platform.setInput(room, 's1', { mx: 1, mz: 0, aim: Math.PI }, now);
  platform.tickRoom(room, 0.05, now + 50);
  assert.ok(a.x > 0.2, 'D moves screen-right (+x when facing -z): x=' + a.x);
  // facing +z (aim=0): screen right is -x
  a.x = 0; a.z = -10;
  now += 100;
  platform.setInput(room, 's1', { mx: 1, mz: 0, aim: 0 }, now);
  platform.tickRoom(room, 0.05, now + 50);
  assert.ok(a.x < -0.2, 'D moves screen-right (-x when facing +z): x=' + a.x);
  // jump rises then lands, cannot double-jump mid-air to gain height
  now += 100;
  platform.setInput(room, 's1', { mx: 0, mz: 0, aim: 0, jump: true }, now);
  let maxY = 0;
  for (let i = 0; i < 30; i++) {
    now += 50; platform.tickRoom(room, 0.05, now); maxY = Math.max(maxY, a.y);
    if (i === 0) platform.setInput(room, 's1', { mx: 0, mz: 0, aim: 0, jump: false }, now);
  }
  assert.ok(maxY > 0.8 && maxY < 1.8, 'jump height sane: ' + maxY);
  assert.strictEqual(a.y, 0, 'lands back on ground');
  const snap = platform.snapshot(room, now);
  assert.ok('y' in snap.players[0], 'snapshot carries y');
});
ok('platform: sanitize drops forged platform data', () => {
  const p = platform.sanitizePlatform({ icon: 'hacked', friends: ['ok_id', 'BAD ID!', 42],
    run: { bestScore: -5 }, arena: { rating: 99999 } });
  assert.strictEqual(p.icon, 'bolt');
  assert.deepStrictEqual(p.friends, ['ok_id']);
  assert.strictEqual(p.run.bestScore, 0);
  assert.strictEqual(p.arena.rating, 4000);
});
console.log(`\n${pass} tests PASS`);
