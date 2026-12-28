'use strict';
/* NEON platform Ver.1.0: common account data + RUN validation +
 * server-authoritative ARENA (2D) / STRIKE (FPS) room simulation.
 * Pure logic only (no sockets / no DB) so unit tests can drive it.
 * Tick rate is 20Hz; clients interpolate between snapshots. */
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const GAMES = [
  { id: 'defense', title: 'NEON DEFENSE', sub: 'ネオン要塞', accent: '#22d3ee',
    desc: '友達と協力する3Dタワーディフェンス。島を巡り、タワーを育ててボスを迎え撃て。' },
  { id: 'run', title: 'NEON RUN', sub: 'ネオンラン', accent: '#a78bfa',
    desc: '障害物と敵を避けて走り続けるアクション。コインを集めて記録更新に挑め。' },
  { id: 'arena', title: 'NEON ARENA', sub: 'ネオンアリーナ', accent: '#f472b6',
    desc: '2〜4人のリアルタイム2D対戦。武器を使い分けて撃破数を競え。' },
  { id: 'strike', title: 'NEON STRIKE', sub: 'ネオンストライク', accent: '#facc15',
    desc: 'オンラインFPS。チームで連携し、遮蔽物を使って撃ち合え。' },
];
const GAME_IDS = GAMES.map(g => g.id);
const ICONS = ['bolt', 'shield', 'star', 'wave', 'flame', 'gem', 'crown', 'moon'];
function defaultPlatform() {
  return {
    icon: 'bolt', recent: [], friends: [], friendReqIn: [], friendReqOut: [],
    notifications: [], rewarded: [],
    run: { bestScore: 0, bestTime: 0, plays: 0, totalCoins: 0, lastScore: 0 },
    arena: { rating: 1000, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, plays: 0 },
    strike: { rating: 1000, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, plays: 0, bestPractice: 0 },
    defense: { plays: 0 },
  };
}
function sanitizePlatform(p) {
  const d = defaultPlatform();
  if (!p || typeof p !== 'object') return d;
  const out = { ...d, ...p };
  if (!ICONS.includes(out.icon)) out.icon = 'bolt';
  out.recent = (Array.isArray(out.recent) ? out.recent : [])
    .filter(r => r && GAME_IDS.includes(r.game)).slice(0, 6)
    .map(r => ({ game: r.game, at: Math.floor(r.at) || 0 }));
  for (const k of ['friends', 'friendReqIn', 'friendReqOut'])
    out[k] = [...new Set((Array.isArray(out[k]) ? out[k] : [])
      .filter(x => typeof x === 'string' && /^[a-z0-9_]{3,16}$/.test(x)))].slice(0, 100);
  out.notifications = (Array.isArray(out.notifications) ? out.notifications : [])
    .filter(n => n && typeof n.text === 'string').slice(0, 30)
    .map(n => ({ id: String(n.id || ''), text: n.text.slice(0, 160), at: Math.floor(n.at) || 0, read: !!n.read }));
  out.rewarded = [...new Set((Array.isArray(out.rewarded) ? out.rewarded : [])
    .filter(x => typeof x === 'string'))].slice(-200);
  for (const g of ['run', 'arena', 'strike', 'defense']) {
    const src = (p[g] && typeof p[g] === 'object') ? p[g] : {};
    out[g] = { ...d[g] };
    for (const k of Object.keys(d[g])) {
      const v = Number(src[k]);
      out[g][k] = isFinite(v) && v >= 0 ? Math.floor(v) : d[g][k];
    }
    if (out[g].rating != null) out[g].rating = clamp(out[g].rating, 0, 4000);
  }
  return out;
}
function noteRecent(p, game, now) {
  p.recent = [{ game, at: now || Date.now() },
    ...p.recent.filter(r => r.game !== game)].slice(0, 6);
}
function notify(p, text, now) {
  p.notifications.unshift({ id: 'n' + (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 7),
    text: String(text).slice(0, 160), at: now || Date.now(), read: false });
  p.notifications = p.notifications.slice(0, 30);
}
/* Platform achievements (separate from DEFENSE achievements; claimed via
 * the same claimedAch map with pf_ ids so old saves stay compatible). */
const PF_ACHIEVEMENTS = [
  { id: 'pf_run_1000', game: 'run', name: 'ラン入門', desc: 'NEON RUNでスコア1,000', stat: 'runBest', target: 1000, coins: 100, gems: 0 },
  { id: 'pf_run_5000', game: 'run', name: '疾走者', desc: 'NEON RUNでスコア5,000', stat: 'runBest', target: 5000, coins: 300, gems: 5 },
  { id: 'pf_run_15000', game: 'run', name: 'ネオンの閃光', desc: 'NEON RUNでスコア15,000', stat: 'runBest', target: 15000, coins: 800, gems: 15 },
  { id: 'pf_arena_win1', game: 'arena', name: '初勝利', desc: 'NEON ARENAで1勝', stat: 'arenaWins', target: 1, coins: 150, gems: 0 },
  { id: 'pf_arena_win10', game: 'arena', name: 'アリーナの覇者', desc: 'NEON ARENAで10勝', stat: 'arenaWins', target: 10, coins: 600, gems: 10 },
  { id: 'pf_arena_kill50', game: 'arena', name: '撃破王', desc: 'NEON ARENAで通算50撃破', stat: 'arenaKills', target: 50, coins: 500, gems: 5 },
  { id: 'pf_strike_win1', game: 'strike', name: '初陣', desc: 'NEON STRIKEで1勝', stat: 'strikeWins', target: 1, coins: 150, gems: 0 },
  { id: 'pf_strike_win10', game: 'strike', name: 'ストライカー', desc: 'NEON STRIKEで10勝', stat: 'strikeWins', target: 10, coins: 600, gems: 10 },
  { id: 'pf_strike_kill50', game: 'strike', name: '狙撃手', desc: 'NEON STRIKEで通算50キル', stat: 'strikeKills', target: 50, coins: 500, gems: 5 },
  { id: 'pf_all_games', game: 'hub', name: 'NEON制覇への一歩', desc: '4ゲームすべてをプレイ', stat: 'gamesTouched', target: 4, coins: 400, gems: 10 },
];
function pfStat(a, stat) {
  const p = a.platform || defaultPlatform();
  switch (stat) {
    case 'runBest': return p.run.bestScore || 0;
    case 'arenaWins': return p.arena.wins || 0;
    case 'arenaKills': return p.arena.kills || 0;
    case 'strikeWins': return p.strike.wins || 0;
    case 'strikeKills': return p.strike.kills || 0;
    case 'gamesTouched': return new Set(p.recent.map(r => r.game)).size;
    default: return 0;
  }
}
function pfAchList(a) {
  return PF_ACHIEVEMENTS.map(q => {
    const progress = Math.min(pfStat(a, q.stat), q.target);
    return { ...q, progress, earned: progress >= q.target,
      claimed: !!(a.claimedAch && a.claimedAch[q.id]) };
  });
}
/* ===== NEON RUN result validation =====
 * The server issues a session (seed + start time). The client reports
 * score/time/coins; anything beyond what elapsed time allows is cut. */
function validateRun(elapsedSec, report) {
  const t = clamp(elapsedSec, 0, 1800);
  const time = clamp(report && report.time, 0, t);
  const maxScore = Math.floor(time * 220 + 500);       // generous ceiling
  const score = Math.floor(clamp(report && report.score, 0, maxScore));
  const maxCoins = Math.floor(time * 6 + 30);
  const coinsCollected = Math.floor(clamp(report && report.coins, 0, maxCoins));
  const rewardCoins = Math.min(400, Math.floor(score / 60) + coinsCollected * 2);
  const rewardXp = Math.min(120, Math.floor(score / 150) + Math.floor(time / 10));
  return { time: Math.floor(time), score, coinsCollected, rewardCoins, rewardXp,
    gems: score >= 8000 ? 3 : score >= 4000 ? 1 : 0 };
}
/* ===== shared room helpers ===== */
let roomSeq = 0;
function roomCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s + (++roomSeq % 10);
}
const ARENA_WEAPONS = [
  { id: 'blaster', name: 'ブラスター', dmg: 12, rate: 220, speed: 26, pellets: 1, spread: 0.03, range: 1.6 },
  { id: 'scatter', name: 'スキャッター', dmg: 7, rate: 650, speed: 22, pellets: 5, spread: 0.22, range: 0.9 },
  { id: 'rail', name: 'レールガン', dmg: 42, rate: 1100, speed: 44, pellets: 1, spread: 0, range: 2.2 },
];
const ARENA_MAPS = [
  { id: 'plaza', name: 'ネオンプラザ', w: 36, h: 24,
    walls: [[-8, -4, 1.2, 8], [8, -4, 1.2, 8], [-3, 6, 6, 1.2], [3, -7.2, 6, 1.2], [0, 0, 3, 3]] },
  { id: 'cross', name: 'クロスゲート', w: 36, h: 24,
    walls: [[-11, 0, 7, 1.2], [4, 0, 7, 1.2], [-0.6, -8, 1.2, 6], [-0.6, 2, 1.2, 6],
      [-14, -8, 3, 3], [11, 5, 3, 3], [-14, 5, 3, 3], [11, -8, 3, 3]] },
];
const STRIKE_WEAPONS = [
  { id: 'rifle', name: 'パルスライフル', dmg: 16, rate: 130, mag: 30, reload: 1600, spread: 0.012, auto: true },
  { id: 'smg', name: 'ネオンSMG', dmg: 10, rate: 75, mag: 40, reload: 1400, spread: 0.03, auto: true },
  { id: 'sniper', name: 'レールスナイパー', dmg: 85, rate: 1300, mag: 5, reload: 2400, spread: 0.001, auto: false },
  { id: 'shotgun', name: 'ショックショットガン', dmg: 9, rate: 800, mag: 6, reload: 2000, spread: 0.06, pellets: 6, auto: false },
];
/* Strike maps: axis-aligned boxes [x,z,w,d,h] on a 44x44 field. */
const STRIKE_MAPS = [
  { id: 'yard', name: 'ネオンヤード',
    boxes: [[-6, -6, 4, 1.2, 2.2], [2, -6, 4, 1.2, 2.2], [-6, 5, 4, 1.2, 2.2], [2, 5, 4, 1.2, 2.2],
      [-1.5, -1.5, 3, 3, 3.2], [-14, -1, 1.2, 8, 2.6], [13, -1, 1.2, 8, 2.6],
      [-10, -13, 5, 1.2, 1.4], [5, 12, 5, 1.2, 1.4], [-10, 12, 5, 1.2, 1.4], [5, -13, 5, 1.2, 1.4]] },
  { id: 'reactor', name: 'リアクター',
    boxes: [[-2, -2, 4, 4, 4.5], [-12, -12, 3, 3, 2.4], [9, -12, 3, 3, 2.4], [-12, 9, 3, 3, 2.4], [9, 9, 3, 3, 2.4],
      [-16, -0.6, 6, 1.2, 1.6], [10, -0.6, 6, 1.2, 1.6], [-0.6, -16, 1.2, 6, 1.6], [-0.6, 10, 1.2, 6, 1.6]] },
];
function inBox(x, z, b, pad) {
  return x > b[0] - pad && x < b[0] + b[2] + pad && z > b[1] - pad && z < b[1] + b[3] + pad;
}
function collideWalls(p, walls, hw, hh, radius) {
  p.x = clamp(p.x, -hw + radius, hw - radius);
  p.z = clamp(p.z, -hh + radius, hh - radius);
  for (const w of walls) {
    if (!inBox(p.x, p.z, w, radius)) continue;
    const left = Math.abs(p.x - (w[0] - radius)), right = Math.abs(p.x - (w[0] + w[2] + radius));
    const top = Math.abs(p.z - (w[1] - radius)), bot = Math.abs(p.z - (w[1] + w[3] + radius));
    const m = Math.min(left, right, top, bot);
    if (m === left) p.x = w[0] - radius;
    else if (m === right) p.x = w[0] + w[2] + radius;
    else if (m === top) p.z = w[1] - radius;
    else p.z = w[1] + w[3] + radius;
  }
}
function makePlayer(sid, id, name, team, bot) {
  return { sid, id: id || '', name: String(name || 'プレイヤー').slice(0, 16), team: team || 0,
    bot: !!bot, x: 0, z: 0, y: 0, vy: 0, yaw: 0, pitch: 0, hp: 100, alive: true, respawnAt: 0,
    kills: 0, deaths: 0, weapon: 0, ammo: 0, reloadEnd: 0, lastShot: 0,
    input: { mx: 0, mz: 0, aim: 0, pitch: 0, fire: false }, lastInputAt: 0, joinedAt: Date.now() };
}
function spawnPoints(game, mapIdx) {
  if (game === 'arena') return [[-15, -9], [15, 9], [-15, 9], [15, -9]];
  return [[-18, -18], [18, 18], [-18, 18], [18, -18], [0, -19], [0, 19]];
}
function placeSpawn(room, p) {
  const pts = spawnPoints(room.game, room.mapIdx);
  const pt = pts[(room.spawnSeq++) % pts.length];
  p.x = pt[0] + (Math.random() - 0.5) * 2;
  p.z = pt[1] + (Math.random() - 0.5) * 2;
  p.y = 0; p.vy = 0;
  p.hp = 100; p.alive = true; p.invulnUntil = Date.now() + 2000; /* スポーン直後2秒無敵 */
  const w = (room.game === 'arena' ? ARENA_WEAPONS : STRIKE_WEAPONS)[p.weapon];
  if (w && w.mag) p.ammo = w.mag;
}
function createRoom(game, opts) {
  opts = opts || {};
  const maps = game === 'arena' ? ARENA_MAPS : STRIKE_MAPS;
  const room = {
    game, code: opts.code || roomCode(), practice: !!opts.practice,
    mode: game === 'strike' ? (opts.mode === 'dm' ? 'dm' : 'team') : 'dm',
    mapIdx: clamp(Math.floor(opts.mapIdx) || 0, 0, maps.length - 1),
    phase: 'playing', createdAt: Date.now(),
    duration: opts.duration || (opts.practice ? 90 : 150),
    endsAt: Date.now() + (opts.duration || (opts.practice ? 90 : 150)) * 1000,
    players: new Map(), bullets: [], tracers: [], targets: [], spawnSeq: 0,
    rewarded: false, events: [],
  };
  if (game === 'strike' && room.practice) {
    for (let i = 0; i < 6; i++) room.targets.push(spawnTarget(room));
  }
  return room;
}
function spawnTarget(room) {
  return { id: 't' + Math.random().toString(36).slice(2, 8),
    x: (Math.random() - 0.5) * 30, z: -6 - Math.random() * 14,
    y: 2.1 + Math.random() * 1.3, hp: 30, bornAt: Date.now() };
}
function joinRoom(room, sid, id, name, bot) {
  if (room.players.has(sid)) return room.players.get(sid);
  const humans = [...room.players.values()].filter(p => !p.bot).length;
  if (!bot && humans >= 4) return null;
  let team = 0;
  if (room.game === 'strike' && room.mode === 'team' && !room.practice) {
    const t0 = [...room.players.values()].filter(p => p.team === 0).length;
    const t1 = [...room.players.values()].filter(p => p.team === 1).length;
    team = t0 <= t1 ? 0 : 1;
  }
  const p = makePlayer(sid, id, name, team, bot);
  room.players.set(sid, p);
  placeSpawn(room, p);
  if (room.game === 'strike' && room.practice) { p.x = 0; p.z = 14; p.yaw = Math.PI; }
  else if (room.game === 'strike' && room.mode === 'team')
    { p.x = p.team === 0 ? -18 : 18; p.z = (room.players.size % 3 - 1) * 6; p.yaw = p.team === 0 ? Math.PI / 2 : -Math.PI / 2; }
  return p;
}
function setInput(room, sid, input, now) {
  const p = room.players.get(sid);
  if (!p || p.bot || !input || typeof input !== 'object') return false;
  if (now - p.lastInputAt < 20) return false; // rate limit 50/s
  p.lastInputAt = now;
  let mx = clamp(input.mx, -1, 1), mz = clamp(input.mz, -1, 1);
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  p.input = { mx, mz, aim: clamp(input.aim, -Math.PI * 4, Math.PI * 4),
    pitch: clamp(input.pitch, -1.2, 1.2), fire: !!input.fire, ads: !!input.ads,
    dash: !!input.dash, slide: !!input.slide, jump: !!input.jump };
  if (input.weapon != null) {
    const list = room.game === 'arena' ? ARENA_WEAPONS : STRIKE_WEAPONS;
    const w = clamp(Math.floor(input.weapon) || 0, 0, list.length - 1);
    if (w !== p.weapon) { p.weapon = w; if (list[w].mag) p.ammo = list[w].mag; p.reloadEnd = 0; }
  }
  if (input.reload && room.game === 'strike') startReload(room, p, now);
  return true;
}
function startReload(room, p, now) {
  const w = STRIKE_WEAPONS[p.weapon];
  if (!w || p.reloadEnd > now || p.ammo >= w.mag) return;
  p.reloadEnd = now + w.reload;
}
function damage(room, victim, attacker, dmg, now) {
  if (!victim.alive || room.phase !== 'playing') return;
  if (victim.invulnUntil && now < victim.invulnUntil) return;
  if (room.game === 'strike' && room.mode === 'team' && attacker && attacker.team === victim.team && attacker !== victim) return;
  victim.hp -= dmg;
  room.events.push({ type: 'hit', sid: victim.sid, by: attacker ? attacker.sid : null, dmg, at: now });
  if (victim.hp <= 0) {
    victim.hp = 0; victim.alive = false; victim.deaths++;
    victim.respawnAt = now + 3000;
    if (attacker && attacker !== victim) attacker.kills++;
    room.events.push({ type: 'kill', sid: victim.sid, by: attacker ? attacker.sid : null, at: now });
  }
}
function botThink(room, p, dt, now) {
  const foes = [...room.players.values()].filter(q => q.alive && q !== p &&
    !(room.game === 'strike' && room.mode === 'team' && q.team === p.team));
  if (!foes.length) { p.input = { mx: 0, mz: 0, aim: p.yaw, pitch: 0, fire: false }; return; }
  foes.sort((a, b) => (Math.hypot(a.x - p.x, a.z - p.z)) - (Math.hypot(b.x - p.x, b.z - p.z)));
  const t = foes[0], dx = t.x - p.x, dz = t.z - p.z, dist = Math.hypot(dx, dz) || 1;
  const want = room.game === 'arena' ? 7 : 12;
  let mx = dist > want ? dx / dist : dist < want - 3 ? -dx / dist : -dz / dist * 0.6;
  let mz = dist > want ? dz / dist : dist < want - 3 ? -dz / dist : dx / dist * 0.6;
  const aim = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.14;
  if (room.game === 'strike') {
    /* strike入力は視点基準（mx=右、mz=後ろ）なのでワールド移動を変換する。
       前方=(sin,cos)、画面右=(-cos,sin)（Three.jsカメラで右がその向き） */
    const fx = Math.sin(aim), fz = Math.cos(aim), rx = -Math.cos(aim), rz = Math.sin(aim);
    const relMx = mx * rx + mz * rz, relMz = -(mx * fx + mz * fz);
    mx = relMx; mz = relMz;
  }
  p.input = { mx, mz, aim,
    pitch: 0, fire: dist < (room.game === 'arena' ? 16 : 30) && Math.random() < 0.75 };
}
function tickArena(room, dt, now) {
  const map = ARENA_MAPS[room.mapIdx];
  for (const p of room.players.values()) {
    if (!p.alive) { if (now >= p.respawnAt) placeSpawn(room, p); continue; }
    if (p.bot) botThink(room, p, dt, now);
    const sp = 7.2;
    p.x += p.input.mx * sp * dt; p.z += p.input.mz * sp * dt;
    p.yaw = p.input.aim;
    collideWalls(p, map.walls, map.w / 2, map.h / 2, 0.55);
    const w = ARENA_WEAPONS[p.weapon];
    if (p.input.fire && now - p.lastShot >= w.rate) {
      p.lastShot = now;
      for (let i = 0; i < w.pellets; i++) {
        const a = p.yaw + (Math.random() - 0.5) * 2 * w.spread;
        room.bullets.push({ x: p.x + Math.sin(a) * 0.8, z: p.z + Math.cos(a) * 0.8,
          vx: Math.sin(a) * w.speed, vz: Math.cos(a) * w.speed,
          dmg: w.dmg, owner: p.sid, until: now + w.range * 1000, kind: w.id });
      }
      room.events.push({ type: 'shot', sid: p.sid, weapon: w.id, at: now });
    }
  }
  room.bullets = room.bullets.filter(b => {
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (now > b.until || Math.abs(b.x) > map.w / 2 || Math.abs(b.z) > map.h / 2) return false;
    for (const wall of map.walls) if (inBox(b.x, b.z, wall, 0)) return false;
    for (const p of room.players.values()) {
      if (!p.alive || p.sid === b.owner) continue;
      if (Math.hypot(p.x - b.x, p.z - b.z) < 0.65) {
        damage(room, p, room.players.get(b.owner), b.dmg, now);
        return false;
      }
    }
    return true;
  });
}
/* Ray vs AABB (xz + height) for strike occlusion. Returns distance or Infinity. */
function rayBox(ox, oy, oz, dx, dy, dz, b) {
  const min = [b[0], 0, b[1]], max = [b[0] + b[2], b[4], b[1] + b[3]];
  const o = [ox, oy, oz], d = [dx, dy, dz];
  let tmin = 0, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) return Infinity; }
    else {
      let t1 = (min[i] - o[i]) / d[i], t2 = (max[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}
function tickStrike(room, dt, now) {
  const map = STRIKE_MAPS[room.mapIdx];
  for (const p of room.players.values()) {
    if (!p.alive) { if (now >= p.respawnAt) placeSpawn(room, p); continue; }
    if (p.bot) botThink(room, p, dt, now);
    p.yaw = p.input.aim; p.pitch = p.input.pitch;
    /* movement relative to facing (W = forward, D = screen right).
       Forward=(sin,cos); with a Three.js camera looking along it, screen
       right is (-cos,sin) — the old (cos,-sin) made D/stick-right move
       left on screen. */
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const fx = sin, fz = cos, rx = -cos, rz = sin;
    /* ジャンプ（サーバー権威の簡易重力） */
    if (p.input.jump && (p.y || 0) <= 0) p.vy = 7.4;
    if ((p.y || 0) > 0 || (p.vy || 0) > 0) {
      p.y = (p.y || 0) + p.vy * dt; p.vy -= 21 * dt;
      if (p.y <= 0) { p.y = 0; p.vy = 0; }
    }
    /* ダッシュ(Shift): 0.35秒加速、クールダウン2.5秒 / スライディング(Ctrl・C): 前方へ0.6秒滑走 */
    const moving = Math.abs(p.input.mx) > 0.1 || Math.abs(p.input.mz) > 0.1;
    if (p.input.dash && moving && now >= (p.dashReadyAt || 0) && !p.input.ads) {
      p.dashUntil = now + 350; p.dashReadyAt = now + 2500;
      room.events.push({ type: 'dash', sid: p.sid, at: now });
    }
    if (p.input.slide && moving && now >= (p.slideReadyAt || 0) && !p.input.ads) {
      p.slideUntil = now + 600; p.slideReadyAt = now + 2200;
      p.slideYaw = p.yaw;
      room.events.push({ type: 'slide', sid: p.sid, at: now });
    }
    const dashing = now < (p.dashUntil || 0), sliding = now < (p.slideUntil || 0);
    let sp = p.input.ads ? 3.6 : 6.4; /* ADS中は移動が遅くなる */
    if (dashing) sp = 12.5;
    if (sliding) {
      const sf = Math.sin(p.slideYaw), cf = Math.cos(p.slideYaw);
      const slideSp = 11 * Math.max(0.25, (p.slideUntil - now) / 600);
      p.x += sf * slideSp * dt; p.z += cf * slideSp * dt;
    } else {
      p.x += (fx * -p.input.mz + rx * p.input.mx) * sp * dt;
      p.z += (fz * -p.input.mz + rz * p.input.mx) * sp * dt;
    }
    collideWalls(p, map.boxes, 22, 22, 0.5);
    if (p.reloadEnd && now >= p.reloadEnd) { p.ammo = STRIKE_WEAPONS[p.weapon].mag; p.reloadEnd = 0; }
    const w = STRIKE_WEAPONS[p.weapon];
    if (p.input.fire && now - p.lastShot >= w.rate && !p.reloadEnd) {
      if (p.ammo <= 0) { startReload(room, p, now); continue; }
      p.lastShot = now; p.ammo--;
      const pellets = w.pellets || 1;
      for (let i = 0; i < pellets; i++) {
        const spread = w.spread * (p.input.ads ? 0.4 : 1); /* ADSで集弾 */
        const yaw = p.yaw + (Math.random() - 0.5) * 2 * spread;
        const pitch = p.pitch + (Math.random() - 0.5) * 2 * spread;
        const dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
        const ox = p.x, oy = 1.62 + (p.y || 0), oz = p.z;
        let bestDist = 80, bestTarget = null, bestPractice = null, bestHead = false;
        for (const b of map.boxes) bestDist = Math.min(bestDist, rayBox(ox, oy, oz, dx, dy, dz, b));
        for (const q of room.players.values()) {
          if (!q.alive || q === p) continue;
          if (room.mode === 'team' && q.team === p.team) continue;
          /* capsule approx: closest approach to vertical segment */
          const cx = q.x - ox, cz = q.z - oz;
          const t = cx * dx + cz * dz;
          if (t < 0 || t > bestDist) continue;
          const px = ox + dx * t, pz = oz + dz * t, py = oy + dy * t;
          if (Math.hypot(px - q.x, pz - q.z) < 0.55 && py > (q.y || 0) && py < (q.y || 0) + 1.9) {
            bestDist = t; bestTarget = q; bestPractice = null;
            bestHead = py > (q.y || 0) + 1.45; /* ヘッドショット判定 */
          }
        }
        for (const tg of room.targets) {
          const cx = tg.x - ox, cy = tg.y - oy, cz = tg.z - oz;
          const t = cx * dx + cy * dy + cz * dz;
          if (t < 0 || t > bestDist) continue;
          const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
          if (Math.hypot(px - tg.x, py - tg.y, pz - tg.z) < 0.7) {
            bestDist = t; bestPractice = tg; bestTarget = null;
          }
        }
        const falloff = bestDist > 35 ? 0.6 : 1;
        if (bestTarget) {
          const dmg = Math.round(w.dmg * falloff * (bestHead ? 1.7 : 1));
          damage(room, bestTarget, p, dmg, now);
          room.events.push({ type: 'hitmark', sid: p.sid, head: bestHead, dmg, at: now });
        }
        if (bestPractice) {
          bestPractice.hp -= w.dmg;
          room.events.push({ type: 'targetHit', sid: p.sid, at: now });
          if (bestPractice.hp <= 0) {
            p.kills++;
            room.events.push({ type: 'targetDown', sid: p.sid, at: now });
            Object.assign(bestPractice, spawnTarget(room));
          }
        }
        room.tracers.push({ x1: ox, y1: oy, z1: oz,
          x2: ox + dx * Math.min(bestDist, 80), y2: oy + dy * Math.min(bestDist, 80),
          z2: oz + dz * Math.min(bestDist, 80), team: p.team, until: now + 90 });
      }
      room.events.push({ type: 'shot', sid: p.sid, weapon: w.id, at: now });
      if (p.ammo <= 0) startReload(room, p, now);
    }
  }
  room.tracers = room.tracers.filter(t => t.until > now).slice(-40);
}
function roomResults(room) {
  const players = [...room.players.values()]
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
    .map(p => ({ sid: p.sid, id: p.id, name: p.name, team: p.team, bot: p.bot,
      kills: p.kills, deaths: p.deaths }));
  let winnerTeam = null;
  if (room.game === 'strike' && room.mode === 'team' && !room.practice) {
    const s0 = players.filter(p => p.team === 0).reduce((s, p) => s + p.kills, 0);
    const s1 = players.filter(p => p.team === 1).reduce((s, p) => s + p.kills, 0);
    winnerTeam = s0 === s1 ? -1 : s0 > s1 ? 0 : 1;
  }
  return { players, winnerTeam, practice: room.practice };
}
function tickRoom(room, dt, now) {
  room.events = [];
  if (room.phase !== 'playing') return room.events;
  if (now >= room.endsAt) {
    room.phase = 'ended';
    room.results = roomResults(room);
    room.events.push({ type: 'ended', at: now });
    return room.events;
  }
  if (room.game === 'arena') tickArena(room, dt, now);
  else tickStrike(room, dt, now);
  return room.events;
}
function snapshot(room, now) {
  const map = (room.game === 'arena' ? ARENA_MAPS : STRIKE_MAPS)[room.mapIdx];
  return {
    game: room.game, code: room.code, practice: room.practice, mode: room.mode,
    phase: room.phase, map: { id: map.id, name: map.name, walls: map.walls || map.boxes },
    remainSec: Math.max(0, Math.ceil((room.endsAt - now) / 1000)),
    serverNow: now,
    players: [...room.players.values()].map(p => ({
      sid: p.sid, name: p.name, team: p.team, bot: p.bot,
      x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100,
      y: Math.round((p.y || 0) * 100) / 100,
      yaw: Math.round(p.yaw * 1000) / 1000, pitch: Math.round(p.pitch * 1000) / 1000,
      hp: Math.max(0, Math.ceil(p.hp)), alive: p.alive, kills: p.kills, deaths: p.deaths,
      weapon: p.weapon, ammo: p.ammo, reloading: p.reloadEnd > now,
      dashing: now < (p.dashUntil || 0), sliding: now < (p.slideUntil || 0),
      protect: now < (p.invulnUntil || 0),
    })),
    bullets: room.bullets.map(b => ({ x: Math.round(b.x * 100) / 100, z: Math.round(b.z * 100) / 100, vx: Math.round(b.vx * 10) / 10, vz: Math.round(b.vz * 10) / 10, kind: b.kind })),
    tracers: room.tracers.map(t => ({ x1: t.x1, y1: t.y1, z1: t.z1, x2: t.x2, y2: t.y2, z2: t.z2, team: t.team })),
    targets: room.targets.map(t => ({ id: t.id, x: t.x, z: t.z, y: t.y, hp: t.hp })),
    events: room.events,
    results: room.phase === 'ended' ? room.results : null,
  };
}
/* Reward for a finished arena/strike match (server computed, capped). */
function matchReward(room, p, results) {
  if (room.practice) {
    return { coins: Math.min(120, 20 + p.kills * 8), xp: Math.min(40, 8 + p.kills * 3), gems: 0, win: false };
  }
  let win = false, draw = false;
  if (results.winnerTeam != null) {
    draw = results.winnerTeam === -1;
    win = results.winnerTeam === p.team;
  } else {
    const top = results.players.filter(q => !q.bot)[0];
    win = !!top && top.sid === p.sid && p.kills > 0;
    draw = !win && results.players.length > 1 &&
      results.players[0].kills === p.kills && p.kills > 0;
  }
  return { win, draw,
    coins: Math.min(500, (win ? 220 : draw ? 140 : 80) + p.kills * 15),
    xp: Math.min(150, (win ? 70 : 35) + p.kills * 6),
    gems: win ? 2 : 0 };
}
module.exports = { GAMES, GAME_IDS, ICONS, defaultPlatform, sanitizePlatform, noteRecent, notify,
  PF_ACHIEVEMENTS, pfStat, pfAchList, validateRun, roomCode,
  ARENA_WEAPONS, ARENA_MAPS, STRIKE_WEAPONS, STRIKE_MAPS,
  createRoom, joinRoom, setInput, tickRoom, snapshot, roomResults, matchReward, clamp };
