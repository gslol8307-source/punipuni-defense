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
  assert.strictEqual(a.schemaVersion, 4);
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
  assert.strictEqual(a.schemaVersion, 4);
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
  assert.strictEqual(a.schemaVersion, 4);
  assert.deepStrictEqual(a.islandProgress.cleared.sort(), ['frost_sector', 'neon_meadow']);
  assert.strictEqual(a.coins, 999); assert.strictEqual(a.gems, 7);
  const snap = JSON.stringify(a);
  profile.ensureData(a, 'old3');
  assert.strictEqual(JSON.stringify(a), snap);
});
console.log(`\n${pass} tests PASS`);
