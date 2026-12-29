'use strict';
/* 放課後魔法アリーナ オンライン対戦（NEON Socket.IO 共用 / namespace /houkago）
 * NEONアカウント・セーブ・ロビーには一切触れない。ルームはメモリのみ。
 * 位置/HP/キル/タイマー/勝敗はサーバーが正。クライアントは希望位置と
 * アクション（射撃/投げ/格闘/必殺）を送り、サーバーが速度・範囲・間隔・
 * ダメージを検証して20Hzで配信する。 */
const crypto = require('crypto');

const ARENA = 30;
const MAX_PLAYERS = 4;
const WIN_KILLS = 7;
const MATCH_SEC = 120;
const SPAWNS = [[0, 24], [0, -24], [-24, 0], [24, 0]];
const COLORS = [0x38bdf8, 0xf472b6, 0xfbbf24, 0x34d399];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

function cleanName(raw) {
  const s = String(raw || '').replace(/[<>&"']/g, '').trim().slice(0, 12);
  return s || 'ななし';
}
function makeCode(rooms) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 200; i++) {
    let c = '';
    for (let j = 0; j < 5; j++) c += chars[crypto.randomInt(chars.length)];
    if (!rooms.has(c)) return c;
  }
  return 'R' + Date.now().toString(36).toUpperCase().slice(-5);
}

function attach(io) {
  const nsp = io.of('/houkago');
  const rooms = new Map(); // code -> room

  function pubPlayer(p) {
    return { id: p.id, name: p.name, color: p.color, host: p.host, connected: p.connected,
      spectator: p.spectator, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
      yaw: +p.yaw.toFixed(3), pitch: +p.pitch.toFixed(3), hp: Math.max(0, Math.ceil(p.hp)),
      alive: p.alive, kills: p.kills, deaths: p.deaths, gauge: Math.floor(p.gauge),
      respawn: p.alive ? 0 : +Math.max(0, p.respawn).toFixed(1) };
  }
  function snapshot(room) {
    return { code: room.code, phase: room.phase, timeLeft: Math.max(0, Math.ceil(room.timeLeft)),
      players: [...room.players.values()].map(pubPlayer),
      winnerId: room.winnerId || null, serverNow: Date.now() };
  }
  function emitRoom(room) { nsp.to('hk:' + room.code).emit('hkRoom', snapshot(room)); }
  function notice(room, msg) { nsp.to('hk:' + room.code).emit('hkNotice', { msg }); }

  function newPlayer(socket, name, room) {
    const idx = [...room.players.values()].filter(p => !p.spectator).length;
    const spawn = SPAWNS[idx % SPAWNS.length];
    return { id: crypto.randomBytes(6).toString('hex'), sid: socket.id, name,
      color: COLORS[idx % COLORS.length], host: room.players.size === 0,
      connected: true, spectator: false, slot: idx,
      x: spawn[0], y: 0, z: spawn[1], yaw: idx === 1 ? Math.PI : idx === 2 ? -Math.PI / 2 : idx === 3 ? Math.PI / 2 : 0,
      pitch: 0, hp: 100, alive: true, kills: 0, deaths: 0, gauge: 0, respawn: 0,
      lastMoveAt: Date.now(), lastShotAt: 0, lastThrowAt: 0, lastMeleeAt: 0, combo: 0, comboUntil: 0,
      disconnectedAt: 0 };
  }
  function activePlayers(room) { return [...room.players.values()].filter(p => !p.spectator); }
  function ensureHost(room) {
    const ps = [...room.players.values()];
    if (ps.some(p => p.host && p.connected)) return;
    ps.forEach(p => { p.host = false; });
    const next = ps.find(p => p.connected) || ps[0];
    if (next) next.host = true;
  }
  function startMatch(room) {
    room.phase = 'playing'; room.timeLeft = MATCH_SEC; room.winnerId = null;
    room.projectiles = []; room.ults = [];
    activePlayers(room).forEach((p, i) => {
      const s = SPAWNS[i % SPAWNS.length];
      p.slot = i; p.x = s[0]; p.y = 0; p.z = s[1];
      p.yaw = i === 1 ? Math.PI : i === 2 ? -Math.PI / 2 : i === 3 ? Math.PI / 2 : 0;
      p.pitch = 0; p.hp = 100; p.alive = true; p.kills = 0; p.deaths = 0; p.gauge = 0; p.respawn = 0;
      p.lastMoveAt = Date.now();
    });
    nsp.to('hk:' + room.code).emit('hkStarted', snapshot(room));
    emitRoom(room);
  }
  function endMatch(room, reason) {
    if (room.phase === 'ended') return;
    room.phase = 'ended'; room.endedAt = Date.now();
    const ps = activePlayers(room).slice().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    room.winnerId = ps.length && (ps.length === 1 || ps[0].kills !== ps[1].kills) ? ps[0].id : null;
    nsp.to('hk:' + room.code).emit('hkEnded', { ...snapshot(room), reason: reason || 'time' });
    emitRoom(room);
  }
  function addGauge(p, n) { p.gauge = clamp(p.gauge + n, 0, 100); }
  function damage(room, target, attacker, dmg, kind) {
    if (!target || !target.alive || room.phase !== 'playing') return;
    dmg = clamp(Math.round(dmg), 1, 90);
    target.hp -= dmg;
    addGauge(target, 3);
    if (attacker && attacker !== target) addGauge(attacker, kind === 'melee' ? 7 : 4.5);
    nsp.to('hk:' + room.code).emit('hkHit', { targetId: target.id,
      attackerId: attacker ? attacker.id : null, dmg, kind: kind || 'shot',
      x: target.x, y: target.y + 1.3, z: target.z, hp: Math.max(0, Math.ceil(target.hp)) });
    if (target.hp <= 0) {
      target.hp = 0; target.alive = false; target.respawn = 2.6; target.deaths++;
      if (attacker && attacker !== target) { attacker.kills++; addGauge(attacker, 16); }
      nsp.to('hk:' + room.code).emit('hkKill', { targetId: target.id, targetName: target.name,
        attackerId: attacker ? attacker.id : null, attackerName: attacker ? attacker.name : '惑星魔法',
        kills: attacker ? attacker.kills : 0 });
      if (attacker && attacker.kills >= WIN_KILLS) endMatch(room, 'kills');
    }
    emitRoom(room);
  }
  function explode(room, proj) {
    nsp.to('hk:' + room.code).emit('hkExplode', { x: proj.x, y: proj.y, z: proj.z, kind: proj.kind });
    for (const p of activePlayers(room)) {
      if (!p.alive || p.id === proj.ownerId) continue;
      const d = Math.hypot(p.x - proj.x, p.z - proj.z);
      if (d < 2.5) damage(room, p, room.players.get(proj.ownerId), Math.round(26 * (d < 1 ? 1 : 0.6)), 'throw');
    }
  }

  // 20Hz tick: 弾・必殺・タイマー・リスポーン・配信・掃除
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of [...rooms]) {
      const connected = [...room.players.values()].filter(p => p.connected);
      if (!connected.length && now - room.updatedAt > 5 * 60 * 1000) { rooms.delete(code); continue; }
      if (room.phase === 'ended' && now - room.endedAt > 10 * 60 * 1000) { rooms.delete(code); continue; }
      if (room.phase !== 'playing') continue;
      room.timeLeft -= 0.05;
      for (const p of activePlayers(room)) {
        if (!p.alive) {
          p.respawn -= 0.05;
          if (p.respawn <= 0) {
            const s = SPAWNS[p.slot % SPAWNS.length];
            p.x = s[0]; p.y = 0; p.z = s[1]; p.hp = 100; p.alive = true; p.lastMoveAt = now;
            notice(room, p.name + ' がリスポーンした');
          }
        }
      }
      // 弾（細かく分けて判定）
      for (let i = room.projectiles.length - 1; i >= 0; i--) {
        const pr = room.projectiles[i];
        pr.life -= 0.05;
        let dead = pr.life <= 0;
        const steps = 6, sdt = 0.05 / steps;
        for (let st = 0; st < steps && !dead; st++) {
          pr.vy -= pr.grav * sdt;
          pr.x += pr.vx * sdt; pr.y += pr.vy * sdt; pr.z += pr.vz * sdt;
          if (pr.y <= 0.05 || Math.abs(pr.x) > ARENA + 2 || Math.abs(pr.z) > ARENA + 2) {
            if (pr.aoe) explode(room, pr);
            dead = true; break;
          }
          for (const p of activePlayers(room)) {
            if (!p.alive || p.id === pr.ownerId) continue;
            const dx = pr.x - p.x, dz = pr.z - p.z;
            if (dx * dx + dz * dz < 0.45 && pr.y > p.y && pr.y < p.y + 2.05) {
              if (pr.aoe) explode(room, pr);
              else damage(room, p, room.players.get(pr.ownerId), pr.dmg, pr.kind);
              dead = true; break;
            }
          }
        }
        if (dead) room.projectiles.splice(i, 1);
      }
      // 必殺（発動から2.12秒後に爆発）
      for (let i = room.ults.length - 1; i >= 0; i--) {
        const u = room.ults[i];
        if (now >= u.boomAt) {
          room.ults.splice(i, 1);
          const caster = room.players.get(u.ownerId);
          for (const p of activePlayers(room)) {
            if (!p.alive) continue;
            const d = Math.hypot(p.x - u.x, p.z - u.z);
            if (p.id === u.ownerId) { if (d < 5) damage(room, p, null, 10, 'ult'); }
            else if (d < 8.2) damage(room, p, caster, d < 4 ? 85 : 52, 'ult');
          }
        }
      }
      if (room.timeLeft <= 0) endMatch(room, 'time');
      else if (activePlayers(room).filter(p => p.connected).length === 0) { /* 全員切断中はタイマーだけ進む */ }
      emitRoom(room);
    }
  }, 50);

  nsp.on('connection', (socket) => {
    socket.on('error', () => {});
    const ack = (cb, data) => { if (typeof cb === 'function') cb(data); };
    function myRoom() { return socket.data.hkCode ? rooms.get(socket.data.hkCode) : null; }
    function me() { const r = myRoom(); return r ? r.players.get(socket.data.hkPlayerId) : null; }
    function joinRoom(room, player) {
      socket.data.hkCode = room.code; socket.data.hkPlayerId = player.id;
      player.sid = socket.id; player.connected = true; player.disconnectedAt = 0;
      room.updatedAt = Date.now();
      socket.join('hk:' + room.code);
      ensureHost(room); emitRoom(room);
      return { ok: true, code: room.code, playerId: player.id, host: player.host,
        spectator: player.spectator, state: snapshot(room) };
    }

    socket.on('hkCreate', (payload, cb) => {
      const room = { code: makeCode(rooms), phase: 'lobby', players: new Map(),
        projectiles: [], ults: [], timeLeft: MATCH_SEC, winnerId: null,
        createdAt: Date.now(), updatedAt: Date.now(), endedAt: 0 };
      rooms.set(room.code, room);
      const p = newPlayer(socket, cleanName(payload && payload.name), room);
      room.players.set(p.id, p);
      ack(cb, joinRoom(room, p));
    });

    socket.on('hkJoin', (payload, cb) => {
      const code = String((payload && payload.code) || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return ack(cb, { ok: false, error: 'ルームが見つからない。コードを確認してね' });
      const name = cleanName(payload && payload.name);
      // 再接続: 同じ名前で切断中のプレイヤーがいれば復帰
      for (const p of room.players.values()) {
        if (!p.connected && p.name === name) {
          notice(room, name + ' が戻ってきた');
          return ack(cb, { ...joinRoom(room, p), rejoined: true });
        }
      }
      if (activePlayers(room).length >= MAX_PLAYERS)
        return ack(cb, { ok: false, error: 'ルームが満員だ（最大4人）' });
      const p = newPlayer(socket, name, room);
      if (room.phase === 'playing') p.spectator = true; // 途中参加は観戦、次の試合から参加
      room.players.set(p.id, p);
      notice(room, name + (p.spectator ? ' が観戦で入った（次の試合から参加）' : ' が入った'));
      ack(cb, joinRoom(room, p));
    });

    socket.on('hkStart', (payload, cb) => {
      const room = myRoom(), p = me();
      if (!room || !p) return ack(cb, { ok: false, error: 'ルームに入っていない' });
      if (!p.host) return ack(cb, { ok: false, error: '開始できるのはホストだけだ' });
      if (room.phase === 'playing') return ack(cb, { ok: false, error: 'もう対戦中だ' });
      if (activePlayers(room).filter(x => x.connected).length < 2)
        return ack(cb, { ok: false, error: '2人以上そろってから開始してね' });
      // 観戦者を次の試合へ繰り上げ（4人まで）
      for (const x of room.players.values())
        if (x.spectator && activePlayers(room).length < MAX_PLAYERS) x.spectator = false;
      startMatch(room);
      ack(cb, { ok: true });
    });

    socket.on('hkLeave', (payload, cb) => {
      const room = myRoom(), p = me();
      if (room && p) {
        room.players.delete(p.id);
        socket.leave('hk:' + room.code);
        notice(room, p.name + ' が退出した');
        ensureHost(room);
        if (!room.players.size) rooms.delete(room.code);
        else {
          if (room.phase === 'playing' && activePlayers(room).filter(x => x.connected).length < 2)
            endMatch(room, 'leave');
          emitRoom(room);
        }
      }
      socket.data.hkCode = null; socket.data.hkPlayerId = null;
      ack(cb, { ok: true });
    });

    // P2P移行の合図（ホストのみ）。状態はクライアント側ホスト権威へ引き継ぐ
    socket.on('hkMigrate', (payload, cb) => {
      const room = myRoom(), p = me();
      if (!room || !p || !p.host) return ack(cb, { ok: false, error: 'ホストだけが移行できる' });
      nsp.to('hk:' + room.code).emit('hkMigrate', { code: room.code, reason: String((payload && payload.reason) || '') });
      ack(cb, { ok: true });
    });

    socket.on('hkMove', (payload) => {
      const room = myRoom(), p = me();
      if (!room || !p || p.spectator || room.phase !== 'playing' || !p.alive) return;
      const now = Date.now();
      const dt = clamp((now - p.lastMoveAt) / 1000, 0, 0.5);
      p.lastMoveAt = now;
      const nx = clamp(num(payload && payload.x, p.x), -ARENA + 0.45, ARENA - 0.45);
      const nz = clamp(num(payload && payload.z, p.z), -ARENA + 0.45, ARENA - 0.45);
      const ny = clamp(num(payload && payload.y, p.y), 0, 4.5);
      // 速度検証: ダッシュ11.2 + 吹き飛ばし余裕。瞬間移動は切り詰める
      const maxDist = 16 * dt + 0.35;
      const dx = nx - p.x, dz = nz - p.z, d = Math.hypot(dx, dz);
      if (d > maxDist && d > 0) { p.x += dx / d * maxDist; p.z += dz / d * maxDist; }
      else { p.x = nx; p.z = nz; }
      p.y = ny;
      p.yaw = num(payload && payload.yaw, p.yaw);
      p.pitch = clamp(num(payload && payload.pitch, p.pitch), -1.35, 1.35);
      room.updatedAt = now;
    });

    socket.on('hkAction', (payload) => {
      const room = myRoom(), p = me();
      if (!room || !p || p.spectator || room.phase !== 'playing' || !p.alive) return;
      const kind = String((payload && payload.kind) || '');
      const now = Date.now();
      const yaw = num(payload && payload.yaw, p.yaw);
      const pitch = clamp(num(payload && payload.pitch, p.pitch), -1.35, 1.35);
      let dir = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
      // 三人称の肩越し照準補正: クライアント申告の照準方向を、向きと大きく違わない範囲で採用
      if (payload && isFinite(payload.dx) && isFinite(payload.dy) && isFinite(payload.dz)) {
        const l = Math.hypot(payload.dx, payload.dy, payload.dz);
        if (l > 0.5 && l < 1.5) {
          const cand = { x: payload.dx / l, y: payload.dy / l, z: payload.dz / l };
          if (cand.x * dir.x + cand.y * dir.y + cand.z * dir.z > 0.9) dir = cand;
        }
      }
      if (kind === 'shoot') {
        if (now - p.lastShotAt < 140) return;
        p.lastShotAt = now;
        const from = { x: p.x + dir.x * 0.6, y: p.y + 1.5, z: p.z + dir.z * 0.6 };
        room.projectiles.push({ ownerId: p.id, kind: 'shot', dmg: 12, grav: 0, life: 1.6, aoe: false,
          x: from.x, y: from.y, z: from.z, vx: dir.x * 46, vy: dir.y * 46, vz: dir.z * 46 });
        nsp.to('hk:' + room.code).emit('hkAction', { playerId: p.id, kind, ...from, dx: dir.x, dy: dir.y, dz: dir.z });
      } else if (kind === 'throw') {
        if (now - p.lastThrowAt < 1000) return;
        p.lastThrowAt = now;
        const throwKind = ['eraser', 'chalk', 'magicOrb'].includes(payload.throwKind) ? payload.throwKind : 'eraser';
        let dy = dir.y + 0.24;
        const len = Math.hypot(dir.x, dy, dir.z) || 1;
        const v = { x: dir.x / len * 19, y: dy / len * 19, z: dir.z / len * 19 };
        const from = { x: p.x + dir.x * 0.5, y: p.y + 1.62, z: p.z + dir.z * 0.5 };
        room.projectiles.push({ ownerId: p.id, kind: throwKind, dmg: 26, grav: 17, life: 3, aoe: true,
          x: from.x, y: from.y, z: from.z, vx: v.x, vy: v.y, vz: v.z });
        nsp.to('hk:' + room.code).emit('hkAction', { playerId: p.id, kind, throwKind, ...from, vx: v.x, vy: v.y, vz: v.z });
      } else if (kind === 'melee') {
        if (now - p.lastMeleeAt < 300) return;
        p.lastMeleeAt = now;
        p.combo = now < p.comboUntil ? p.combo + 1 : 1;
        p.comboUntil = now + 1400;
        const finisher = p.combo % 3 === 0;
        const fwd = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
        let hit = false;
        for (const t of activePlayers(room)) {
          if (!t.alive || t.id === p.id) continue;
          const tx = t.x - p.x, tz = t.z - p.z, d = Math.hypot(tx, tz);
          if (d < 2.7 && d > 0 && (tx / d) * fwd.x + (tz / d) * fwd.z > 0.45 && Math.abs(t.y - p.y) < 2) {
            damage(room, t, p, finisher ? 24 : 14, 'melee');
            hit = true;
          }
        }
        nsp.to('hk:' + room.code).emit('hkAction', { playerId: p.id, kind, combo: p.combo, hit, x: p.x, y: p.y, z: p.z, yaw });
      } else if (kind === 'ult') {
        if (p.gauge < 100) return;
        p.gauge = 0;
        let cx = p.x + dir.x * 20, cz = p.z + dir.z * 20;
        if (dir.y < -0.02) {
          const t = (p.y + 1.62 - 0.2) / (-dir.y);
          if (t < 26) { cx = p.x + dir.x * t; cz = p.z + dir.z * t; }
        }
        cx = clamp(cx, -ARENA + 3, ARENA - 3); cz = clamp(cz, -ARENA + 3, ARENA - 3);
        room.ults.push({ ownerId: p.id, x: cx, z: cz, boomAt: now + 2120 });
        nsp.to('hk:' + room.code).emit('hkAction', { playerId: p.id, kind, x: cx, z: cz });
        emitRoom(room);
      }
    });

    socket.on('disconnect', () => {
      const room = myRoom(), p = me();
      if (!room || !p) return;
      p.connected = false; p.disconnectedAt = Date.now();
      room.updatedAt = Date.now();
      notice(room, p.name + ' の接続が切れた（同じ名前とコードで戻れる）');
      ensureHost(room);
      emitRoom(room);
    });
  });

  return { rooms, stats: () => ({ rooms: rooms.size,
    players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0) }) };
}

module.exports = { attach };
