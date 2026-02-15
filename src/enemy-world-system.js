export function createEnemyWorldSystem(deps) {
  const {
    game,
    player,
    ROOM_W,
    ROOM_H,
    clamp,
    norm,
    rand,
    randi,
    addRandomPiece,
    BOSS_PHASE_DATA,
    DUELIST_MOVES,
    spawnBurst,
    spawnTextBurst,
    cameraShake,
    applyHitStop,
    hurtPlayer,
    enemyLosePieces,
  } = deps;

  function generateLinearRun(roomCount = 9) {
    return { roomCount, bossIndex: roomCount - 1 };
  }

  function computeEnemyScaling(roomProgress, elite = false) {
    const floorScale = Math.max(0, game.floor - 1);
    const sizeMult = (1 + floorScale * 0.14 + roomProgress * 0.28) * (elite ? 1.24 : 1);
    const dmgMult = (1 + floorScale * 0.1 + roomProgress * 0.18) * (elite ? 1.14 : 1);
    const speedMult = 1 + floorScale * 0.03 + roomProgress * 0.045 + (elite ? 0.04 : 0);
    const recoveryMult = clamp(1 - roomProgress * 0.12 - floorScale * 0.03 - (elite ? 0.04 : 0), 0.74, 1);
    return { sizeMult, dmgMult, speedMult, recoveryMult };
  }

  function randomEnemyShape(count) {
    const shape = [];
    for (let i = 0; i < count; i++) addRandomPiece(shape, "normal");
    return shape;
  }

  function enemyRadiusFromShape(shapePieces) {
    let reach = 1;
    for (const p of [{ x: 0, y: 0 }, ...shapePieces]) reach = Math.max(reach, Math.abs(p.x) + Math.abs(p.y));
    return 10 + reach * 5.5;
  }

  function makeEnemy(kind, roomProgress = 0, elite = false) {
    const floorScale = Math.max(0, game.floor - 1);
    const common = {
      id: game.enemyIdSeq++,
      x: rand(200, ROOM_W - 200),
      y: rand(160, ROOM_H - 160),
      vx: 0,
      vy: 0,
      state: "idle",
      t: 0,
      attackDir: { x: 1, y: 0 },
      stun: 0,
      hurt: 0,
      flash: 0,
    };

    let e = null;
    if (kind === "slime") e = { ...common, kind, piecesBase: 4, speed: 124, range: 58, dmg: 9, pieceDmg: 1, telegraph: 0.68, windup: 0.16, active: 0.18, recovery: 0.48, canShoot: false, shootCd: 2.2, shootRate: 2.6, projectileSpeed: 0, projectileLife: 0, projectileRadius: 0, projectilePieces: 0 };
    else if (kind === "guard") e = { ...common, kind, piecesBase: 6, speed: 146, range: 84, dmg: 12, pieceDmg: 1, telegraph: 0.58, windup: 0.2, active: 0.22, recovery: 0.43, canShoot: true, shootCd: 1.9, shootRate: 2.4, projectileSpeed: 300, projectileLife: 2.3, projectileRadius: 9, projectilePieces: 1 };
    else if (kind === "spinner") e = { ...common, kind, piecesBase: 8, speed: 128, range: 108, dmg: 14, pieceDmg: 1, telegraph: 0.68, windup: 0.22, active: 0.45, recovery: 0.42, canShoot: true, shootCd: 1.7, shootRate: 2.2, projectileSpeed: 330, projectileLife: 2.5, projectileRadius: 8, projectilePieces: 1 };
    else if (kind === "tank") e = { ...common, kind, piecesBase: 10, speed: 88, range: 100, dmg: 19, pieceDmg: 2, telegraph: 0.82, windup: 0.3, active: 0.22, recovery: 0.78, canShoot: false, shootCd: 2.6, shootRate: 3.0, projectileSpeed: 0, projectileLife: 0, projectileRadius: 0, projectilePieces: 0 };
    else if (kind === "duelist_boss") {
      e = {
        ...common,
        kind,
        piecesBase: 22,
        speed: 162,
        range: 118,
        dmg: 20,
        pieceDmg: 2,
        telegraph: 0.48,
        windup: 0.2,
        active: 0.26,
        recovery: 0.46,
        canShoot: true,
        shootCd: 1.4,
        shootRate: 2.0,
        projectileSpeed: 390,
        projectileLife: 2.8,
        projectileRadius: 9,
        projectilePieces: 1,
      };
      e.phase = 1;
      e.phaseHpGateIndex = 0;
      e.maxPieces = 1;
      e.moveCooldowns = {};
      e.lastMoveFamily = null;
      e.aiMemory = { passiveT: 0, aggressiveT: 0, dashLock: 0, phaseAnnounced: false };
    } else e = { ...common, kind, piecesBase: 12, speed: 124, range: 116, dmg: 22, pieceDmg: 2, telegraph: 0.62, windup: 0.28, active: 0.38, recovery: 0.5, canShoot: true, shootCd: 1.6, shootRate: 2.0, projectileSpeed: 350, projectileLife: 2.7, projectileRadius: 10, projectilePieces: 1 };

    const s = computeEnemyScaling(roomProgress, elite);
    const piecesCount = Math.max(3, Math.round(e.piecesBase * s.sizeMult));
    e.shapePieces = randomEnemyShape(piecesCount);
    e.radius = enemyRadiusFromShape(e.shapePieces);
    e.dmg = e.dmg * s.dmgMult;
    e.speed = e.speed * s.speedMult;
    const floorPieceBonus = floorScale >= 2 ? 1 : 0;
    e.pieceDmg = Math.max(1, Math.round(e.pieceDmg * (elite ? 1.2 : 1)) + floorPieceBonus);
    e.projectilePieces = Math.max(0, Math.round(e.projectilePieces * (elite ? 1.25 : 1)));
    const tempo = 0.68;
    e.telegraph *= tempo;
    e.windup *= tempo;
    e.active *= tempo;
    e.recovery = e.recovery * s.recoveryMult * tempo;
    if (e.canShoot) {
      e.shootRate *= 0.82;
      e.shootCd *= 0.82;
    }
    e.elite = elite;
    e.status = { fireT: 0, fireTick: 0, fireStacks: 0, iceT: 0, iceSlow: 0 };
    if (kind === "duelist_boss") {
      e.maxPieces = e.shapePieces.length;
      e.moveCooldowns = { thrust: 0, feint: 0, cross: 0, counter: 0, shot: 0, rush: 0 };
      e.aiMemory = { passiveT: 0, aggressiveT: 0, dashLock: 0, phaseAnnounced: false };
      e.phase = 1;
      e.phaseHpGateIndex = 0;
      e.lastMoveFamily = null;
    }
    return e;
  }

  function spawnRoom(index, totalRooms) {
    const room = {
      index,
      visited: false,
      cleared: false,
      choiceDone: false,
      enemies: [],
      breakables: [],
      farmLocked: false,
      boss: index === totalRooms - 1,
    };

    const roomProgress = totalRooms > 1 ? index / (totalRooms - 1) : 0;
    const eliteChance = roomProgress > 0.45 ? 0.22 + roomProgress * 0.2 : 0;
    const enemyCount = room.boss ? 1 : randi(5, 8) + Math.floor((game.floor - 1) * 1.1) + Math.floor(roomProgress * 2);
    const eliteIndex = room.boss || Math.random() > eliteChance ? -1 : randi(0, Math.max(0, enemyCount - 1));
    for (let i = 0; i < enemyCount; i++) {
      const r = Math.random();
      const kind = room.boss ? "duelist_boss" : r < 0.45 ? "slime" : r < 0.75 ? "guard" : r < 0.92 ? "spinner" : "tank";
      room.enemies.push(makeEnemy(kind, roomProgress, i === eliteIndex));
    }

    const breakCount = randi(4, 7);
    for (let i = 0; i < breakCount; i++) {
      room.breakables.push({ x: rand(180, ROOM_W - 240), y: rand(160, ROOM_H - 180), w: rand(28, 48), h: rand(28, 48), hp: 1 });
    }

    return room;
  }

  function beginRun() {
    const line = generateLinearRun(randi(7, 10));
    game.rooms = Array.from({ length: line.roomCount }, (_, i) => spawnRoom(i, line.roomCount));
    game.currentRoom = 0;
    game.inChoice = false;
    game.projectiles = [];
    player.x = ROOM_W * 0.5;
    player.y = ROOM_H * 0.5;
  }

  function getCurrentRoom() {
    return game.rooms[game.currentRoom];
  }

  function getDuelistPhaseEntry(e) {
    const ratio = e.maxPieces > 0 ? e.shapePieces.length / e.maxPieces : 0;
    for (let i = 0; i < BOSS_PHASE_DATA.length; i++) {
      if (ratio >= BOSS_PHASE_DATA[i].minRatio) return { idx: i, ratio, data: BOSS_PHASE_DATA[i] };
    }
    const last = BOSS_PHASE_DATA[BOSS_PHASE_DATA.length - 1];
    return { idx: BOSS_PHASE_DATA.length - 1, ratio, data: last };
  }

  function weightedPick(candidates) {
    let total = 0;
    for (const c of candidates) total += c.weight;
    if (total <= 0) return candidates.length ? candidates[0] : null;
    let r = Math.random() * total;
    for (const c of candidates) {
      r -= c.weight;
      if (r <= 0) return c;
    }
    return candidates[candidates.length - 1];
  }

  function chooseDuelistMove(e, phase, dist) {
    const out = [];
    for (const [name, move] of Object.entries(DUELIST_MOVES)) {
      if (move.phaseMin && phase < move.phaseMin) continue;
      if (dist < move.minDist || dist > move.maxDist) continue;
      if ((e.moveCooldowns[name] || 0) > 0) continue;
      if (e.lastMoveFamily === move.family) continue;
      let w = move.weight;
      if (name === "counter" && e.aiMemory.aggressiveT > 0.22) w *= 1.4;
      if (name === "shot" && e.aiMemory.passiveT > 0.2) w *= 1.45;
      if (name === "rush" && e.aiMemory.passiveT > 0.28) w *= 1.2;
      if ((name === "thrust" || name === "cross") && dist < 120) w *= 1.25;
      out.push({ ...move, name, weight: w });
    }

    if (!out.length) {
      for (const k of Object.keys(e.moveCooldowns)) e.moveCooldowns[k] = Math.max(0, e.moveCooldowns[k] - 0.28);
      return { ...DUELIST_MOVES.thrust, name: "thrust", weight: 1 };
    }
    return weightedPick(out);
  }

  function spawnEnemyProjectile(enemy, dir) {
    const phaseColor = enemy.kind === "duelist_boss" ? (BOSS_PHASE_DATA[(enemy.phase || 1) - 1] || BOSS_PHASE_DATA[0]).color : null;
    game.projectiles.push({
      x: enemy.x + dir.x * (enemy.radius + 8),
      y: enemy.y + dir.y * (enemy.radius + 8),
      vx: dir.x * enemy.projectileSpeed,
      vy: dir.y * enemy.projectileSpeed,
      life: enemy.projectileLife,
      radius: enemy.projectileRadius,
      pieceDamage: Math.max(1, enemy.projectilePieces),
      color: phaseColor || (enemy.elite ? "#ffd978" : "#ff9d7d"),
    });
  }

  function updateDuelistEnemy(e, dt, slowMul, dist, dir) {
    const phaseInfo = getDuelistPhaseEntry(e);
    const phase = phaseInfo.idx + 1;
    const phaseData = phaseInfo.data;
    if (phase !== e.phase) {
      e.phase = phase;
      e.state = "recovery";
      e.t = 0;
      e.vx = -dir.x * 160;
      e.vy = -dir.y * 160;
      e.currentMove = null;
      spawnTextBurst(e.x - 36, e.y - 52, `${phaseData.tag}`);
      cameraShake(10 + phase * 2);
    }
    e.projectilePieces = phase >= 3 ? 2 : 1;

    for (const k of Object.keys(e.moveCooldowns)) e.moveCooldowns[k] = Math.max(0, e.moveCooldowns[k] - dt);
    e.aiMemory.aggressiveT = player.state === "attack" && dist < e.range + 95 ? clamp(e.aiMemory.aggressiveT + dt, 0, 1.1) : Math.max(0, e.aiMemory.aggressiveT - dt * 1.4);
    e.aiMemory.passiveT = dist > e.range + 115 ? clamp(e.aiMemory.passiveT + dt, 0, 1.1) : Math.max(0, e.aiMemory.passiveT - dt * 1.3);

    if (e.state === "idle") {
      const orbitDir = Math.sin(game.time * 1.8 + e.id) > 0 ? 1 : -1;
      const tangent = { x: -dir.y * orbitDir, y: dir.x * orbitDir };
      const targetRange = phase >= 3 ? 128 : 154;
      const approach = clamp((dist - targetRange) / targetRange, -1, 1);
      const speed = e.speed * phaseData.speedMul * slowMul;
      e.vx = (dir.x * approach * 0.78 + tangent.x * 0.52) * speed;
      e.vy = (dir.y * approach * 0.78 + tangent.y * 0.52) * speed;

      if (e.t > 0.22 && Math.random() < dt * 2.2) {
        const move = chooseDuelistMove(e, phase, dist);
        e.currentMove = move;
        e.state = "telegraph";
        e.t = 0;
        e.attackDir = dir;
        e.aiMemory.feinted = false;
        e.aiMemory.shotDone = false;
      }
    } else if (e.state === "telegraph") {
      e.vx *= 0.72;
      e.vy *= 0.72;
      const move = e.currentMove || DUELIST_MOVES.thrust;
      if (e.t >= move.telegraph * phaseData.telegraphMul) {
        e.state = "windup";
        e.t = 0;
      }
    } else if (e.state === "windup") {
      const move = e.currentMove || DUELIST_MOVES.thrust;
      const back = move.family === "rush" ? 60 : 38;
      e.vx = -e.attackDir.x * back;
      e.vy = -e.attackDir.y * back;
      if (move.family === "feint" && !e.aiMemory.feinted && e.t > move.windup * 0.45) {
        const pdir = norm(player.x - e.x, player.y - e.y);
        e.attackDir = norm(e.attackDir.x * 0.35 + pdir.x * 0.65, e.attackDir.y * 0.35 + pdir.y * 0.65);
        e.aiMemory.feinted = true;
      }
      if (e.t >= move.windup * phaseData.telegraphMul) {
        e.state = "active";
        e.t = 0;
      }
    } else if (e.state === "active") {
      const move = e.currentMove || DUELIST_MOVES.thrust;
      const phaseDash = move.dash * phaseData.speedMul * slowMul;
      if (move.family === "shot") {
        e.vx *= 0.66;
        e.vy *= 0.66;
        if (!e.aiMemory.shotDone && game.projectiles.length < 18) {
          const ang = Math.atan2(e.attackDir.y, e.attackDir.x);
          const fan = phase >= 3 ? [-0.24, -0.08, 0.08, 0.24] : [-0.16, 0, 0.16];
          for (const s of fan) {
            const a = ang + s;
            spawnEnemyProjectile(e, { x: Math.cos(a), y: Math.sin(a) });
          }
          e.shootCd = Math.max(e.shootCd, 0.9);
          e.aiMemory.shotDone = true;
        }
      } else if (move.family === "counter") {
        e.vx *= 0.8;
        e.vy *= 0.8;
        if (player.state === "attack" && player.invuln <= 0 && dist < e.range + move.hitAdd + 22) {
          hurtPlayer(Math.max(1, Math.round(move.pieceDmg * phaseData.dmgMul)), e.x, e.y);
          applyHitStop(0.04);
          cameraShake(8);
          e.state = "recovery";
          e.t = 0;
        }
      } else if (move.family === "cross") {
        const side = e.t < move.active * 0.5 ? 0.62 : -0.62;
        const a = Math.atan2(e.attackDir.y, e.attackDir.x) + side;
        e.vx = Math.cos(a) * phaseDash;
        e.vy = Math.sin(a) * phaseDash;
      } else {
        e.vx = e.attackDir.x * phaseDash;
        e.vy = e.attackDir.y * phaseDash;
      }

      const hitR = e.range + move.hitAdd;
      if (move.family !== "shot" && player.invuln <= 0 && Math.hypot(player.x - e.x, player.y - e.y) < hitR) {
        const bonus = move.family === "rush" ? 1 : 0;
        hurtPlayer(Math.max(1, Math.round((move.pieceDmg + bonus) * phaseData.dmgMul)), e.x, e.y);
        e.state = "recovery";
        e.t = 0;
      }

      if (e.t >= move.active) {
        e.state = "recovery";
        e.t = 0;
      }
    } else if (e.state === "recovery") {
      e.vx *= 0.82;
      e.vy *= 0.82;
      const move = e.currentMove || DUELIST_MOVES.thrust;
      const rec = move.recovery / phaseData.speedMul;
      if (e.t >= rec) {
        e.state = "idle";
        e.t = 0;
        if (e.currentMove) {
          const m = e.currentMove;
          e.lastMoveFamily = m.family;
          e.moveCooldowns[m.name] = m.cooldown;
        }
        e.currentMove = null;
      }
    }
  }

  function updateEnemy(e, dt) {
    e.t += dt;
    if (e.status.fireT > 0) {
      e.status.fireT -= dt;
      e.status.fireTick -= dt;
      if (e.status.fireTick <= 0) {
        e.status.fireTick = 0.28;
        enemyLosePieces(e, Math.max(1, Math.round(e.status.fireStacks * 0.5)), player.x, player.y);
        if (e.shapePieces.length <= 0) {
          e.dead = true;
          spawnBurst(e.x, e.y, "#d7e0ef", 20, 220);
        }
      }
    } else {
      e.status.fireStacks = 0;
    }
    if (e.status.iceT > 0) {
      e.status.iceT -= dt;
    } else {
      e.status.iceSlow = 0;
    }

    if (e.canShoot) e.shootCd -= dt;
    if (e.stun > 0) {
      e.stun -= dt;
      return;
    }
    if (e.hurt > 0) e.hurt -= dt;
    if (e.flash > 0) e.flash -= dt;

    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const dist = Math.hypot(dx, dy);
    const dir = norm(dx, dy);

    const slowMul = e.status.iceT > 0 ? 1 - e.status.iceSlow : 1;
    if (e.kind === "duelist_boss") {
      updateDuelistEnemy(e, dt, slowMul, dist, dir);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.x = clamp(e.x, 46, ROOM_W - 46);
      e.y = clamp(e.y, 46, ROOM_H - 46);
      return;
    }

    if (e.state === "idle") {
      const rangedEnabled = game.floor >= 2 || game.currentRoom >= 2;
      const rangedCap = game.floor <= 1 ? 3 : 6;
      if (rangedEnabled && e.canShoot && e.shootCd <= 0 && game.projectiles.length < rangedCap && dist > e.range + 25 && dist < e.range + 300 && Math.random() < dt * 0.9) {
        const spread = rand(-0.12, 0.12);
        const a = Math.atan2(dir.y, dir.x) + spread;
        spawnEnemyProjectile(e, { x: Math.cos(a), y: Math.sin(a) });
        e.shootCd = e.shootRate;
        e.vx -= Math.cos(a) * 48;
        e.vy -= Math.sin(a) * 48;
      }

      if (dist > e.range * 0.9) {
        e.vx = dir.x * e.speed * slowMul;
        e.vy = dir.y * e.speed * slowMul;
      } else {
        e.vx *= 0.8;
        e.vy *= 0.8;
      }
      if (dist < e.range + 34 && e.t > 0.35) {
        e.state = "telegraph";
        e.t = 0;
        e.attackDir = dir;
      }
    } else if (e.state === "telegraph") {
      e.vx *= 0.75;
      e.vy *= 0.75;
      if (e.t >= e.telegraph) {
        e.state = "windup";
        e.t = 0;
      }
    } else if (e.state === "windup") {
      e.vx = -e.attackDir.x * (e.kind === "tank" ? 20 : 60);
      e.vy = -e.attackDir.y * (e.kind === "tank" ? 20 : 60);
      if (e.t >= e.windup) {
        e.state = "active";
        e.t = 0;
      }
    } else if (e.state === "active") {
      const dash = (e.kind === "spinner" ? 220 : e.kind === "tank" ? 345 : 285) * slowMul;
      e.vx = e.attackDir.x * dash;
      e.vy = e.attackDir.y * dash;

      if (player.invuln <= 0 && Math.hypot(player.x - e.x, player.y - e.y) < e.range + 26) {
        hurtPlayer(e.pieceDmg || 1, e.x, e.y);
        e.state = "recovery";
        e.t = 0;
      }

      if (e.t >= e.active) {
        e.state = "recovery";
        e.t = 0;
      }
    } else if (e.state === "recovery") {
      e.vx *= 0.85;
      e.vy *= 0.85;
      if (e.t >= e.recovery) {
        e.state = "idle";
        e.t = 0;
      }
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.x = clamp(e.x, 46, ROOM_W - 46);
    e.y = clamp(e.y, 46, ROOM_H - 46);
  }

  function updateProjectiles(dt) {
    for (const p of game.projectiles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < -40 || p.x > ROOM_W + 40 || p.y < -40 || p.y > ROOM_H + 40) p.life = 0;
      if (p.life <= 0) continue;

      const hitDist = Math.hypot(player.x - p.x, player.y - p.y);
      if (hitDist < p.radius + 16) {
        hurtPlayer(p.pieceDamage, p.x, p.y);
        p.life = 0;
        spawnBurst(p.x, p.y, "#ffcc99", 10, 180);
      }
    }
    game.projectiles = game.projectiles.filter((p) => p.life > 0);
  }

  return {
    beginRun,
    getCurrentRoom,
    enemyRadiusFromShape,
    updateEnemy,
    updateProjectiles,
  };
}
