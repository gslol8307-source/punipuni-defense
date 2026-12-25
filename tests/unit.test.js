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
  assert.strictEqual(a.schemaVersion, 2);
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

console.log(`\n${pass} tests PASS`);
