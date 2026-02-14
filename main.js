(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const hud = {
    pieces: document.getElementById("pieces"),
    stamina: document.getElementById("stamina"),
    floor: document.getElementById("floor"),
    room: document.getElementById("room"),
    shape: document.getElementById("shape"),
    bias: document.getElementById("bias"),
    atk: document.getElementById("atk"),
    def: document.getElementById("def"),
    spd: document.getElementById("spd"),
    combo: document.getElementById("combo"),
  };

  const choiceUI = {
    overlay: document.getElementById("choiceOverlay"),
    choices: [...document.querySelectorAll(".choice")],
  };

  const ROOM_W = 1400;
  const ROOM_H = 820;
  const TILE = 20;

  const PieceTypes = {
    normal: { color: "#d2dae7", label: "Normale" },
    fire: { color: "#ff8f5a", label: "Fuoco" },
    ice: { color: "#8fd5ff", label: "Ghiaccio" },
  };

  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }

  function randi(min, max) {
    return Math.floor(rand(min, max + 1));
  }

  function pick(arr) {
    return arr[(Math.random() * arr.length) | 0];
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function norm(x, y) {
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  }

  function pieceKey(p) {
    return `${p.x},${p.y}`;
  }

  function cellKey(x, y) {
    return `${x},${y}`;
  }

  const input = {
    keys: new Set(),
    pressed: new Set(),
  };

  addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (!input.keys.has(e.code)) input.pressed.add(e.code);
    input.keys.add(e.code);
  });

  addEventListener("keyup", (e) => {
    input.keys.delete(e.code);
  });

  function consumePressed(code) {
    const ok = input.pressed.has(code);
    if (ok) input.pressed.delete(code);
    return ok;
  }

  const game = {
    floor: 1,
    rooms: [],
    currentRoom: 0,
    camera: { x: ROOM_W * 0.5, y: ROOM_H * 0.5, shake: 0, shakePow: 0 },
    hitStop: 0,
    particles: [],
    afterimages: [],
    projectiles: [],
    time: 0,
    enemyIdSeq: 1,
    inChoice: false,
  };

  const player = {
    x: ROOM_W * 0.5,
    y: ROOM_H * 0.5,
    vx: 0,
    vy: 0,
    faceX: 1,
    faceY: 0,
    stamina: 100,
    maxStamina: 100,
    invuln: 0,
    state: "idle",
    stateT: 0,
    attackMode: "j",
    attackHitIds: new Set(),
    attack: {
      active: false,
      mode: "j",
      step: 0,
      t: 0,
      total: 0,
      queuedMode: null,
      queueT: 0,
      hitRegistry: new Set(),
      hitCount: 0,
      finisherDiscount: false,
    },
    coreType: "normal",
    shapePieces: [],
    growthBias: { attack: 1, defense: 1, speed: 1 },
  };

  function clonePieces(arr) {
    return arr.map((p) => ({ x: p.x, y: p.y, type: p.type || "normal" }));
  }

  function allCells(shapePieces) {
    return [{ x: 0, y: 0, type: player.coreType }, ...shapePieces];
  }

  function shapeBounds(shapePieces) {
    const cells = allCells(shapePieces);
    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  }

  function getShapeName(shapePieces) {
    const cells = allCells(shapePieces);
    if (cells.length <= 1) return "base";

    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    if (ys.every((y) => y === ys[0])) return "linea-orizzontale";
    if (xs.every((x) => x === xs[0])) return "linea-verticale";

    const set = new Set(cells.map((c) => cellKey(c.x, c.y)));
    if (set.has("0,0") && (set.has("1,0") || set.has("-1,0")) && (set.has("0,1") || set.has("0,-1"))) return "L";

    const b = shapeBounds(shapePieces);
    for (let x = b.minX; x <= b.maxX; x++) {
      for (let y = b.minY; y <= b.maxY; y++) {
        if (set.has(cellKey(x, y)) && set.has(cellKey(x + 1, y)) && set.has(cellKey(x, y + 1)) && set.has(cellKey(x + 1, y + 1))) {
          return "quadrato";
        }
      }
    }

    if (
      set.has("0,0") &&
      ((set.has("-1,0") && set.has("1,0") && (set.has("0,1") || set.has("0,-1"))) ||
        (set.has("0,-1") && set.has("0,1") && (set.has("1,0") || set.has("-1,0"))))
    ) {
      return "T";
    }

    return "ibrida";
  }

  function shapeMetrics(shapePieces) {
    const cells = allCells(shapePieces);
    const n = cells.length;
    const b = shapeBounds(shapePieces);
    const w = b.maxX - b.minX + 1;
    const h = b.maxY - b.minY + 1;

    let reach = 1;
    for (const c of cells) {
      reach = Math.max(reach, Math.abs(c.x) + Math.abs(c.y));
    }

    const compact = n / (w * h);
    const stretch = Math.max(w, h) / Math.max(1, Math.min(w, h));
    return { n, w, h, reach, compact, stretch };
  }

  function computeShapeMetricsAdvanced(shapePieces) {
    const base = shapeMetrics(shapePieces);
    const cells = allCells(shapePieces);
    const set = new Set(cells.map(pieceKey));
    const degrees = [];
    let endpoints = 0;
    let branches = 0;
    let thinCells = 0;

    let minX = 0;
    let maxX = 0;
    let minY = 0;
    let maxY = 0;
    for (const c of cells) {
      minX = Math.min(minX, c.x);
      maxX = Math.max(maxX, c.x);
      minY = Math.min(minY, c.y);
      maxY = Math.max(maxY, c.y);

      let d = 0;
      if (set.has(cellKey(c.x + 1, c.y))) d++;
      if (set.has(cellKey(c.x - 1, c.y))) d++;
      if (set.has(cellKey(c.x, c.y + 1))) d++;
      if (set.has(cellKey(c.x, c.y - 1))) d++;
      degrees.push(d);
      if (d <= 1) endpoints++;
      if (d >= 3) branches++;
      if (d <= 2) thinCells++;
    }

    const dominant = Math.max(maxX, -minX, maxY, -minY);
    const arms = [maxX, -minX, maxY, -minY].sort((a, b) => b - a);
    const secondArm = arms[1] || 0;
    const axisDominance = (dominant - secondArm) / Math.max(1, dominant + secondArm);

    const degree2 = degrees.filter((d) => d === 2).length / Math.max(1, base.n);
    const linearity = clamp((branches === 0 ? 0.38 : 0) + (endpoints <= 2 ? 0.35 : 0) + degree2 * 0.4 + axisDominance * 0.5, 0, 1.5);
    const fragility = clamp(endpoints / Math.max(1, base.n) + (thinCells / Math.max(1, base.n)) * 0.45 + axisDominance * 0.5, 0, 2.5);

    return {
      ...base,
      endpointCount: endpoints,
      branchCount: branches,
      axisDominance,
      linearity,
      fragility,
      dominantArm: dominant,
    };
  }

  function computeCombatScores(m) {
    const atk = clamp(1 + 0.2 * (m.reach - 1) + 0.12 * (m.stretch - 1) + 0.05 * Math.min(m.branchCount, 4) - 0.18 * m.axisDominance - 0.08 * m.fragility, 0.65, 2.5);
    const def =
      clamp(
        1 +
          0.16 * (m.compact * Math.min(m.n, 16)) +
          0.05 * Math.min(m.branchCount, 5) -
          0.15 * (m.reach - 1) -
          0.2 * m.fragility -
          0.12 * m.axisDominance,
        0.6,
        2.4,
      );
    const spd = clamp(
      1.2 -
        0.03 * Math.max(0, m.n - 1) -
        0.07 * Math.max(0, m.reach - 1) -
        0.15 * m.axisDominance -
        0.09 * m.linearity +
        0.045 * Math.min(m.branchCount, 4) -
        0.075 * m.compact,
      0.52,
      1.35,
    );
    return { atk, def, spd };
  }

  function derivedStats() {
    const m = computeShapeMetricsAdvanced(player.shapePieces);
    const s = computeCombatScores(m);
    const speed = 340 * s.spd;
    const damage = (7.2 + m.n * 1.15) * s.atk;
    const armor = 2 + 4.4 * (s.def - 0.6);
    const bodyRadius = TILE * (0.9 + m.reach * 0.55);
    const spinRadius = bodyRadius + 18 + Math.max(m.w, m.h) * 4;

    return { speed, armor, damage, bodyRadius, spinRadius, reach: m.reach, attackScore: s.atk, defenseScore: s.def, speedScore: s.spd };
  }

  const ATTACK_DATA = {
    j: [
      { total: 0.2, cost: 8, activeStart: 0.24, activeEnd: 0.5, cancelStart: 0.45, cancelEnd: 0.6, kind: "arc", radiusMul: 0.95, arc: 0.52, dmg: 0.95, shake: 6, hitStop: 0.03 },
      { total: 0.22, cost: 9, activeStart: 0.24, activeEnd: 0.54, cancelStart: 0.47, cancelEnd: 0.64, kind: "arc", radiusMul: 1.03, arc: 0.56, dmg: 1.05, shake: 7, hitStop: 0.035 },
      { total: 0.26, cost: 11, activeStart: 0.26, activeEnd: 0.58, cancelStart: 0.52, cancelEnd: 0.72, kind: "arc", radiusMul: 1.14, arc: 0.62, dmg: 1.22, shake: 8, hitStop: 0.04 },
    ],
    k: [
      { total: 0.24, cost: 12, activeStart: 0.28, activeEnd: 0.52, cancelStart: 0.44, cancelEnd: 0.61, kind: "line", lenAdd: 96, width: 18, dmg: 1.65, dash: 180, maxTargets: 1, shake: 8, hitStop: 0.045 },
      { total: 0.27, cost: 14, activeStart: 0.26, activeEnd: 0.56, cancelStart: 0.47, cancelEnd: 0.66, kind: "line", lenAdd: 124, width: 20, dmg: 1.95, dash: 150, maxTargets: 2, shake: 9, hitStop: 0.05 },
      { total: 0.32, cost: 16, activeStart: 0.3, activeEnd: 0.62, cancelStart: 0.56, cancelEnd: 0.78, kind: "line", lenAdd: 142, width: 22, dmg: 2.35, dash: 120, maxTargets: 2, shake: 10, hitStop: 0.06 },
    ],
    l: [{ total: 0.42, cost: 26, activeStart: 0.38, activeEnd: 0.62, cancelStart: 9, cancelEnd: 9, kind: "aoe", radiusAdd: 95, dmg: 2.2, pieceCost: 2, finisherPieceCost: 1, shake: 14, hitStop: 0.085 }],
  };

  function getAttackProfile(mode, step) {
    const arr = ATTACK_DATA[mode];
    if (!arr) return null;
    const idx = clamp(step - 1, 0, arr.length - 1);
    return arr[idx];
  }

  function pieceGainChance() {
    const n = player.shapePieces.length;
    const cap = getPieceCap();
    if (n >= cap) return 0;
    const fill = n / Math.max(1, cap);
    if (fill >= 0.9) return 0.12;
    if (fill >= 0.8) return 0.22;
    if (fill >= 0.7) return 0.34;
    if (fill >= 0.6) return 0.46;
    if (fill >= 0.45) return 0.56;
    return 0.68;
  }

  function rollLootPieceType() {
    const r = Math.random();
    if (r < 0.7) return "normal";
    if (r < 0.85) return "fire";
    return "ice";
  }

  function tryGainPiece(source = "enemy") {
    const srcMul = source === "enemy" ? 1.2 : source === "breakable" ? 1.05 : 0.7;
    if (Math.random() > pieceGainChance() * srcMul) return false;
    const t = rollLootPieceType();
    const ok = addPieceByBias(t);
    return ok;
  }

  function grantBreakableLoot(x, y) {
    let gained = 0;
    if (addPieceByBias(rollLootPieceType())) gained++;
    if (tryGainPiece("breakable")) gained++;
    if (gained > 0) spawnTextBurst(x + 6, y - 18, `+${gained} pezzi`);
    else if (player.shapePieces.length >= getPieceCap()) spawnTextBurst(x + 6, y - 18, "Cap raggiunto");
  }

  function getAdjacentOpenSlots(shapePieces) {
    const occupied = new Set(["0,0", ...shapePieces.map(pieceKey)]);
    const out = [];
    const base = allCells(shapePieces);

    for (const c of base) {
      const cand = [
        { x: c.x + 1, y: c.y },
        { x: c.x - 1, y: c.y },
        { x: c.x, y: c.y + 1 },
        { x: c.x, y: c.y - 1 },
      ];
      for (const n of cand) {
        const k = cellKey(n.x, n.y);
        if (!occupied.has(k)) {
          occupied.add(k);
          out.push(n);
        }
      }
    }
    return out;
  }

  function isConnectedToCore(shapePieces) {
    const set = new Set(shapePieces.map(pieceKey));
    const visited = new Set(["0,0"]);
    const q = [{ x: 0, y: 0 }];

    while (q.length) {
      const c = q.shift();
      const nn = [
        { x: c.x + 1, y: c.y },
        { x: c.x - 1, y: c.y },
        { x: c.x, y: c.y + 1 },
        { x: c.x, y: c.y - 1 },
      ];
      for (const n of nn) {
        const k = pieceKey(n);
        if (visited.has(k)) continue;
        if (!set.has(k)) continue;
        visited.add(k);
        q.push(n);
      }
    }

    for (const p of shapePieces) {
      if (!visited.has(pieceKey(p))) return false;
    }
    return true;
  }

  function addRandomPiece(target, type = "normal") {
    const slots = getAdjacentOpenSlots(target);
    if (!slots.length) return false;
    const s = pick(slots);
    target.push({ x: s.x, y: s.y, type });
    return true;
  }

  function randomizeStartingBuild() {
    player.shapePieces = [];
    player.growthBias = { attack: 1, defense: 1, speed: 1 };
    const n = randi(4, 7);
    for (let i = 0; i < n; i++) addRandomPiece(player.shapePieces);
  }

  function chooseGrowthTypeByWeight() {
    const b = player.growthBias;
    if (Math.random() < 0.05) return pick(["attack", "defense", "speed"]);
    const wa = b.attack;
    const wd = b.defense;
    const ws = b.speed;
    const sum = wa + wd + ws;
    const r = Math.random() * sum;
    if (r < wa) return "attack";
    if (r < wa + wd) return "defense";
    return "speed";
  }

  function getPieceCap() {
    return 16 + (game.floor - 1) * 4;
  }

  function occupiedSet(shapePieces) {
    return new Set(["0,0", ...shapePieces.map(pieceKey)]);
  }

  function neighborsOccupiedCount(set, x, y) {
    let c = 0;
    if (set.has(cellKey(x + 1, y))) c++;
    if (set.has(cellKey(x - 1, y))) c++;
    if (set.has(cellKey(x, y + 1))) c++;
    if (set.has(cellKey(x, y - 1))) c++;
    return c;
  }

  function scoreSlot(slot, type, shapePieces) {
    const dist = Math.abs(slot.x) + Math.abs(slot.y);
    const occ = occupiedSet(shapePieces);
    const neigh = neighborsOccupiedCount(occ, slot.x, slot.y);
    const cur = computeShapeMetricsAdvanced(shapePieces);
    const nextPieces = [...shapePieces, { x: slot.x, y: slot.y, type: "normal" }];
    const nxt = computeShapeMetricsAdvanced(nextPieces);
    const scores = computeCombatScores(nxt);
    const reachGrow = Math.max(0, nxt.reach - cur.reach);
    const extremePenalty = Math.max(0, nxt.reach - 6) * 2.7 + Math.max(0, nxt.reach - 8) * 3.4;

    if (type === "attack") {
      return (
        dist * 1.25 +
        reachGrow * 1.45 +
        (neigh <= 2 ? 0.42 : -0.35) +
        scores.atk * 4.2 -
        nxt.axisDominance * 4.6 -
        nxt.linearity * 2.4 -
        nxt.fragility * 1.8 -
        extremePenalty
      );
    }
    if (type === "defense") {
      return scores.def * 4.8 + neigh * 1.5 - dist * 0.6 - nxt.fragility * 1.9 - nxt.axisDominance * 1.1;
    }
    return (
      scores.spd * 6.2 +
      (dist >= 2 && dist <= 6 ? 1.2 : -0.65) +
      Math.min(nxt.branchCount, 5) * 0.65 -
      nxt.axisDominance * 2.9 -
      nxt.linearity * 1.6 -
      nxt.compact * 1.6 -
      Math.max(0, nxt.reach - 6) * 2.1
    );
  }

  function bestGlobalSlot(shapePieces) {
    const slots = getAdjacentOpenSlots(shapePieces);
    if (!slots.length) return null;
    slots.sort((a, b) => {
      const da = Math.abs(a.x) + Math.abs(a.y);
      const db = Math.abs(b.x) + Math.abs(b.y);
      return db - da;
    });
    return slots[0];
  }

  function addPieceByBias(pieceType = "normal") {
    if (player.shapePieces.length >= getPieceCap()) return false;
    const slots = getAdjacentOpenSlots(player.shapePieces);
    if (!slots.length) return false;

    const t = chooseGrowthTypeByWeight();
    let best = null;
    let bestScore = -Infinity;
    for (const s of slots) {
      const score = scoreSlot(s, t, player.shapePieces);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }

    if (!best) best = bestGlobalSlot(player.shapePieces);
    if (!best) return false;

    player.shapePieces.push({ x: best.x, y: best.y, type: pieceType });
    return true;
  }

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
    else e = { ...common, kind, piecesBase: 12, speed: 124, range: 116, dmg: 22, pieceDmg: 2, telegraph: 0.62, windup: 0.28, active: 0.38, recovery: 0.5, canShoot: true, shootCd: 1.6, shootRate: 2.0, projectileSpeed: 350, projectileLife: 2.7, projectileRadius: 10, projectilePieces: 1 };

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
      const kind = room.boss ? "builder" : r < 0.45 ? "slime" : r < 0.75 ? "guard" : r < 0.92 ? "spinner" : "tank";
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

  function spawnParticle(x, y, color, vx = 0, vy = 0, life = 0.4, size = 4) {
    game.particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
  }

  function spawnBurst(x, y, color, n = 12, speed = 180) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(speed * 0.4, speed);
      spawnParticle(x, y, color, Math.cos(a) * s, Math.sin(a) * s, rand(0.2, 0.55), rand(2, 5));
    }
  }

  function spawnTextBurst(x, y, txt) {
    game.particles.push({ x, y, vy: -50, vx: 0, life: 0.8, maxLife: 0.8, color: "#ffffff", size: 0, text: txt });
  }

  function cameraShake(power) {
    game.camera.shakePow = Math.max(game.camera.shakePow, power);
    game.camera.shake = 0.15;
  }

  function applyHitStop(ms = 0.06) {
    game.hitStop = Math.max(game.hitStop, ms);
  }

  function findImpactPieceIndex(fromX, fromY) {
    if (!player.shapePieces.length) return -1;
    const dir = norm(fromX - player.x, fromY - player.y);
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < player.shapePieces.length; i++) {
      const p = player.shapePieces[i];
      const px = p.x * TILE;
      const py = p.y * TILE;
      const proj = px * dir.x + py * dir.y;
      const dist = Math.abs(p.x) + Math.abs(p.y);
      const score = proj * 1.4 + dist * 0.8;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function findSingleRemovableIndex(fromX, fromY) {
    if (!player.shapePieces.length) return -1;
    const impact = findImpactPieceIndex(fromX, fromY);
    const candidates = [];
    for (let i = 0; i < player.shapePieces.length; i++) {
      const test = clonePieces(player.shapePieces);
      test.splice(i, 1);
      if (isConnectedToCore(test)) candidates.push(i);
    }
    if (!candidates.length) return -1;
    if (impact >= 0 && candidates.includes(impact)) return impact;

    const dir = norm(fromX - player.x, fromY - player.y);
    let bestIdx = candidates[0];
    let bestScore = -Infinity;
    for (const i of candidates) {
      const p = player.shapePieces[i];
      const score = p.x * dir.x + p.y * dir.y + Math.abs(p.x) * 0.2 + Math.abs(p.y) * 0.2;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function loseOnePieceOnHit(fromX, fromY) {
    let idx = findSingleRemovableIndex(fromX, fromY);
    if (idx < 0) idx = findImpactPieceIndex(fromX, fromY);
    if (idx < 0) idx = player.shapePieces.length ? randi(0, player.shapePieces.length - 1) : -1;
    if (idx < 0) return false;
    const piece = player.shapePieces.splice(idx, 1)[0];
    const wx = player.x + piece.x * TILE;
    const wy = player.y + piece.y * TILE;
    spawnBurst(wx, wy, "#ff8e9f", 9, 180);
    spawnTextBurst(wx + 4, wy - 10, "-1");
    return true;
  }

  function explodePlayer() {
    const all = allCells(player.shapePieces);
    for (const p of all) {
      spawnBurst(player.x + p.x * TILE, player.y + p.y * TILE, PieceTypes.normal.color, 8, 260);
    }
  }

  function resetPlayer() {
    player.x = ROOM_W * 0.5;
    player.y = ROOM_H * 0.5;
    player.vx = 0;
    player.vy = 0;
    player.stamina = player.maxStamina;
    player.attackMode = "j";
    player.attack.active = false;
    player.attack.mode = "j";
    player.attack.step = 0;
    player.attack.t = 0;
    player.attack.total = 0;
    player.attack.queuedMode = null;
    player.attack.queueT = 0;
    player.attack.hitRegistry = new Set();
    player.attack.hitCount = 0;
    player.shapePieces = [];
    randomizeStartingBuild();
  }

  function getPlayerElementProfile() {
    const n = Math.max(1, player.shapePieces.length);
    let fire = 0;
    let ice = 0;
    for (const p of player.shapePieces) {
      if (p.type === "fire") fire++;
      if (p.type === "ice") ice++;
    }
    return { fireRatio: fire / n, iceRatio: ice / n };
  }

  function enemyRemovableIndex(e, fromX, fromY) {
    if (!e.shapePieces.length) return -1;
    const dir = norm(fromX - e.x, fromY - e.y);
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < e.shapePieces.length; i++) {
      const p = e.shapePieces[i];
      const score = p.x * dir.x + p.y * dir.y + (Math.abs(p.x) + Math.abs(p.y)) * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  function enemyLosePieces(e, count, fromX, fromY) {
    let lost = 0;
    for (let k = 0; k < count; k++) {
      if (!e.shapePieces.length) break;
      let idx = enemyRemovableIndex(e, fromX, fromY);
      if (idx < 0) idx = randi(0, e.shapePieces.length - 1);
      const piece = e.shapePieces.splice(idx, 1)[0];
      const wx = e.x + piece.x * (TILE * 0.8);
      const wy = e.y + piece.y * (TILE * 0.8);
      spawnBurst(wx, wy, "#ffb49f", 5, 140);
      lost++;
    }
    e.radius = enemyRadiusFromShape(e.shapePieces);
    return lost;
  }

  function applyElementalOnEnemy(e) {
    const el = getPlayerElementProfile();
    if (el.fireRatio > 0.15 && Math.random() < 0.45 * el.fireRatio + 0.08) {
      e.status.fireT = Math.max(e.status.fireT, 1.4 + el.fireRatio * 1.4);
      e.status.fireStacks = Math.min(3, e.status.fireStacks + 1);
      e.status.fireTick = 0.15;
      spawnBurst(e.x, e.y, "#ff7e57", 6, 140);
    }
    if (el.iceRatio > 0.15 && Math.random() < 0.42 * el.iceRatio + 0.08) {
      e.status.iceT = Math.max(e.status.iceT, 1.2 + el.iceRatio * 1.2);
      e.status.iceSlow = Math.max(e.status.iceSlow, 0.12 + el.iceRatio * 0.16);
      spawnBurst(e.x, e.y, "#8fd5ff", 6, 130);
    }
  }

  function enemyTakeDamage(e, dmg, hitX, hitY) {
    const pieceLoss = clamp(Math.round(dmg / 14), 1, 4);
    const lost = enemyLosePieces(e, pieceLoss, hitX, hitY);
    e.hurt = 0.2;
    e.flash = 0.08;
    const col = e.kind === "tank" ? "#b6c0d0" : e.kind === "spinner" ? "#a0d1ff" : "#ffad7c";
    spawnBurst(hitX, hitY, col, 14, 220);
    spawnTextBurst(hitX + 6, hitY - 22, `-${lost} pezzi`);
    applyElementalOnEnemy(e);

    if (e.shapePieces.length <= 0) {
      e.dead = true;
      spawnBurst(e.x, e.y, "#d7e0ef", 30, 280);
      let gained = 0;
      if (addPieceByBias(rollLootPieceType())) gained++;
      if (tryGainPiece("enemy")) gained++;
      if (tryGainPiece("enemy")) gained++;
      if (gained > 0) spawnTextBurst(e.x + 8, e.y - 20, `+${gained} pezzi`);
      else if (player.shapePieces.length >= getPieceCap()) spawnTextBurst(e.x + 8, e.y - 20, "Cap raggiunto");
    }
  }

  function losePiecesOnHit(count, fromX, fromY) {
    let lost = 0;
    for (let i = 0; i < count; i++) {
      if (player.shapePieces.length <= 0) break;
      if (loseOnePieceOnHit(fromX, fromY)) lost++;
    }
    return lost;
  }

  function hurtPlayer(pieceDamage, fromX, fromY) {
    if (player.invuln > 0) return;
    const toLose = Math.max(1, Math.round(pieceDamage || 1));
    const lost = losePiecesOnHit(toLose, fromX, fromY);

    player.invuln = 0.38;
    cameraShake(10);
    spawnBurst(player.x, player.y, "#ff6b81", 20, 220);
    spawnTextBurst(player.x + 8, player.y - 20, `-${Math.max(1, lost)} pezzi`);

    const n = norm(player.x - fromX, player.y - fromY);
    player.vx += n.x * 180;
    player.vy += n.y * 180;

    if (player.shapePieces.length <= 0) {
      explodePlayer();
      setTimeout(() => {
        resetPlayer();
        beginRun();
      }, 200);
    }
  }

  function canSuperCast(cost = 2) {
    return player.shapePieces.length >= cost;
  }

  function removeOuterPieces(count) {
    const withDist = player.shapePieces
      .map((p, i) => ({ i, p, d: Math.abs(p.x) + Math.abs(p.y) }))
      .sort((a, b) => b.d - a.d);

    const removed = [];
    for (const e of withDist) {
      if (removed.length >= count) break;
      const idx = player.shapePieces.findIndex((p) => p === e.p);
      if (idx < 0) continue;
      const piece = player.shapePieces.splice(idx, 1)[0];
      if (!isConnectedToCore(player.shapePieces)) {
        player.shapePieces.splice(idx, 0, piece);
      } else {
        removed.push(piece);
      }
    }
    return removed.length === count;
  }

  function distPointSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const apx = px - ax;
    const apy = py - ay;
    const ab2 = abx * abx + aby * aby || 1;
    const t = clamp((apx * abx + apy * aby) / ab2, 0, 1);
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    return Math.hypot(px - cx, py - cy);
  }

  function findAssistTarget(maxDist = 260, coneDeg = 70) {
    const room = getCurrentRoom();
    if (!room) return null;
    const f = norm(player.faceX, player.faceY);
    const cone = Math.cos((coneDeg * Math.PI) / 180);
    let best = null;
    let bestScore = Infinity;
    for (const e of room.enemies) {
      if (e.dead || e.stun > 0) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > maxDist) continue;
      const nd = norm(dx, dy);
      const dot = nd.x * f.x + nd.y * f.y;
      if (dot < cone) continue;
      const score = d - dot * 40;
      if (score < bestScore) {
        bestScore = score;
        best = { x: nd.x, y: nd.y };
      }
    }
    return best;
  }

  function applyAimAssist() {
    const t = findAssistTarget(280, 70);
    if (!t) return;
    const w = 0.35;
    const m = norm(player.faceX * (1 - w) + t.x * w, player.faceY * (1 - w) + t.y * w);
    player.faceX = m.x;
    player.faceY = m.y;
  }

  function attackCanStart(mode, step, finisherDiscount = false) {
    const p = getAttackProfile(mode, step);
    if (!p) return false;
    if (player.stamina < p.cost) return false;
    if (mode === "l") {
      const pieceCost = finisherDiscount ? p.finisherPieceCost : p.pieceCost;
      if (!canSuperCast(pieceCost)) return false;
    }
    return true;
  }

  function startAttackStep(mode, step = 1, finisherDiscount = false) {
    const p = getAttackProfile(mode, step);
    if (!p) return false;
    if (!attackCanStart(mode, step, finisherDiscount)) return false;

    if (mode === "l") {
      const pieceCost = finisherDiscount ? p.finisherPieceCost : p.pieceCost;
      const ok = removeOuterPieces(pieceCost);
      if (!ok) return false;
      spawnBurst(player.x, player.y, "#ffb56e", 24, 240);
    }

    applyAimAssist();
    player.state = "attack";
    player.stamina -= p.cost;
    player.stateT = p.total;
    player.attackMode = mode;
    player.attackHitIds = new Set();
    player.attack.active = true;
    player.attack.mode = mode;
    player.attack.step = step;
    player.attack.t = 0;
    player.attack.total = p.total;
    player.attack.hitRegistry = new Set();
    player.attack.hitCount = 0;
    player.attack.finisherDiscount = finisherDiscount;

    if (mode === "k" && p.dash) {
      const dir = norm(player.faceX, player.faceY);
      player.vx += dir.x * p.dash;
      player.vy += dir.y * p.dash;
    }
    return true;
  }

  function queueAttackInput(mode) {
    if (!player.attack.active || player.state !== "attack") {
      startAttackStep(mode, 1, false);
      return;
    }
    player.attack.queuedMode = mode;
    player.attack.queueT = 0;
  }

  function consumeQueuedAttack() {
    const a = player.attack;
    if (!a.queuedMode) return false;
    const p = getAttackProfile(a.mode, a.step);
    if (!p) return false;
    const t = a.t / Math.max(0.0001, a.total);
    if (t < p.cancelStart || t > p.cancelEnd) return false;

    const q = a.queuedMode;
    let next = null;
    if (q === "l") {
      const finisherDiscount = a.step === 3 && (a.mode === "j" || a.mode === "k");
      next = { mode: "l", step: 1, finisherDiscount };
    } else if (q === a.mode && q !== "l" && a.step < 3) {
      next = { mode: q, step: a.step + 1, finisherDiscount: false };
    } else if (q === "j" || q === "k") {
      next = { mode: q, step: 1, finisherDiscount: false };
    }

    if (!next) return false;
    const ok = startAttackStep(next.mode, next.step, next.finisherDiscount);
    if (ok) {
      a.queuedMode = null;
      a.queueT = 0;
      return true;
    }
    return false;
  }

  function attackArcHit(profile, t) {
    const d = derivedStats();
    const base = Math.atan2(player.faceY, player.faceX);
    const mid = (profile.activeStart + profile.activeEnd) * 0.5;
    const spin = (t - mid) * (4.6 + player.attack.step * 0.3);
    const a = base + spin;
    const tipR = d.spinRadius * profile.radiusMul;
    const tipX = player.x + Math.cos(a) * tipR;
    const tipY = player.y + Math.sin(a) * tipR;
    const bodyR = d.bodyRadius + 8;

    const room = getCurrentRoom();
    let hitAny = false;
    for (const e of room.enemies) {
      if (e.dead || e.stun > 0 || player.attack.hitRegistry.has(e.id)) continue;
      const nearBody = Math.hypot(e.x - player.x, e.y - player.y) < bodyR + e.radius;
      const nearTip = Math.hypot(e.x - tipX, e.y - tipY) < e.radius + 20 + player.attack.step * 2;
      if (!nearBody && !nearTip) continue;
      enemyTakeDamage(e, d.damage * profile.dmg * (1 + Math.random() * 0.08), e.x, e.y);
      player.attack.hitRegistry.add(e.id);
      hitAny = true;
    }
    if (hitAny) {
      cameraShake(profile.shake);
      applyHitStop(profile.hitStop);
    }

    if (!room.farmLocked) {
      for (let i = room.breakables.length - 1; i >= 0; i--) {
        const b = room.breakables[i];
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        const near = Math.hypot(cx - player.x, cy - player.y) < tipR + 16;
        if (!near) continue;
        b.hp -= 1;
        spawnBurst(cx, cy, "#9fb1c8", 8, 140);
        if (b.hp <= 0) {
          room.breakables.splice(i, 1);
          grantBreakableLoot(cx, cy);
        }
      }
    }
  }

  function attackLineHit(profile) {
    const d = derivedStats();
    const dir = norm(player.faceX, player.faceY);
    const sx = player.x + dir.x * 16;
    const sy = player.y + dir.y * 16;
    const ex = sx + dir.x * (d.spinRadius + profile.lenAdd);
    const ey = sy + dir.y * (d.spinRadius + profile.lenAdd);
    const room = getCurrentRoom();

    let hitAny = false;
    for (const e of room.enemies) {
      if (e.dead || e.stun > 0 || player.attack.hitRegistry.has(e.id)) continue;
      if (player.attack.hitCount >= profile.maxTargets) break;
      const dist = distPointSegment(e.x, e.y, sx, sy, ex, ey);
      if (dist > e.radius + profile.width) continue;
      enemyTakeDamage(e, d.damage * profile.dmg * (1 + Math.random() * 0.1), e.x, e.y);
      player.attack.hitRegistry.add(e.id);
      player.attack.hitCount++;
      hitAny = true;
    }
    if (hitAny) {
      cameraShake(profile.shake);
      applyHitStop(profile.hitStop);
    }

    if (!room.farmLocked) {
      for (let i = room.breakables.length - 1; i >= 0; i--) {
        const b = room.breakables[i];
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        const dist = distPointSegment(cx, cy, sx, sy, ex, ey);
        if (dist > profile.width + 6) continue;
        b.hp -= 1;
        spawnBurst(cx, cy, "#9fb1c8", 8, 140);
        if (b.hp <= 0) {
          room.breakables.splice(i, 1);
          grantBreakableLoot(cx, cy);
        }
      }
    }
  }

  function attackAoeHit(profile) {
    if (player.attack.hitRegistry.has("__aoe_once")) return;
    player.attack.hitRegistry.add("__aoe_once");
    const d = derivedStats();
    const room = getCurrentRoom();
    const r = d.spinRadius + profile.radiusAdd;

    for (const e of room.enemies) {
      if (e.dead || e.stun > 0 || player.attack.hitRegistry.has(e.id)) continue;
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      if (dist > r + e.radius) continue;
      enemyTakeDamage(e, d.damage * profile.dmg * (1 + Math.random() * 0.1), e.x, e.y);
      player.attack.hitRegistry.add(e.id);
    }

    if (!room.farmLocked) {
      for (let i = room.breakables.length - 1; i >= 0; i--) {
        const b = room.breakables[i];
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        const dist = Math.hypot(cx - player.x, cy - player.y);
        if (dist > r) continue;
        room.breakables.splice(i, 1);
        spawnBurst(cx, cy, "#9fb1c8", 12, 180);
        grantBreakableLoot(cx, cy);
      }
    }
    cameraShake(profile.shake);
    applyHitStop(profile.hitStop);
    spawnBurst(player.x, player.y, "#ffd09b", 28, 290);
  }

  function updateAttack(dt) {
    const a = player.attack;
    if (!a.active) return;
    const p = getAttackProfile(a.mode, a.step);
    if (!p) return;

    if (a.queuedMode) {
      a.queueT += dt;
      if (a.queueT > 0.12) a.queuedMode = null;
    }

    a.t += dt;
    player.stateT = Math.max(0, a.total - a.t);
    const t = a.t / Math.max(0.0001, a.total);

    if (t >= p.activeStart && t <= p.activeEnd) {
      if (p.kind === "arc") attackArcHit(p, t);
      if (p.kind === "line") attackLineHit(p);
      if (p.kind === "aoe") attackAoeHit(p);
    }

    if (consumeQueuedAttack()) return;

    if (a.t >= a.total) {
      a.active = false;
      a.step = 0;
      a.mode = "j";
      a.queuedMode = null;
      a.queueT = 0;
      player.state = "idle";
      player.stateT = 0;
    }
  }

  function updatePlayer(dt) {
    const d = derivedStats();
    const moveX = (input.keys.has("KeyD") ? 1 : 0) - (input.keys.has("KeyA") ? 1 : 0);
    const moveY = (input.keys.has("KeyS") ? 1 : 0) - (input.keys.has("KeyW") ? 1 : 0);
    const moving = moveX !== 0 || moveY !== 0;

    if (player.invuln > 0) player.invuln -= dt;
    if (consumePressed("KeyJ")) queueAttackInput("j");
    if (consumePressed("KeyK")) queueAttackInput("k");
    if (consumePressed("KeyL")) queueAttackInput("l");

    const target = moving ? norm(moveX, moveY) : { x: 0, y: 0 };
    const accel = 3000;
    const targetVx = target.x * d.speed;
    const targetVy = target.y * d.speed;
    player.vx += clamp(targetVx - player.vx, -accel * dt, accel * dt);
    player.vy += clamp(targetVy - player.vy, -accel * dt, accel * dt);
    player.vx *= moving ? 0.94 : 0.86;
    player.vy *= moving ? 0.94 : 0.86;

    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = clamp(player.x, 8, ROOM_W - 8);
    player.y = clamp(player.y, 8, ROOM_H - 8);

    if (moving) {
      const n = norm(moveX, moveY);
      player.faceX = n.x;
      player.faceY = n.y;
    }

    if (player.state !== "attack" && player.stateT > 0) {
      player.stateT -= dt;
      if (player.stateT <= 0 && player.state !== "idle") player.state = "idle";
    }

    if (player.state === "attack") {
      updateAttack(dt);
    }

    const regen = player.state === "attack" ? 0 : 30;
    player.stamina = clamp(player.stamina + regen * dt, 0, player.maxStamina);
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

  function spawnEnemyProjectile(enemy, dir) {
    game.projectiles.push({
      x: enemy.x + dir.x * (enemy.radius + 8),
      y: enemy.y + dir.y * (enemy.radius + 8),
      vx: dir.x * enemy.projectileSpeed,
      vy: dir.y * enemy.projectileSpeed,
      life: enemy.projectileLife,
      radius: enemy.projectileRadius,
      pieceDamage: Math.max(1, enemy.projectilePieces),
      color: enemy.elite ? "#ffd978" : "#ff9d7d",
    });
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

  function openChoice() {
    game.inChoice = true;
    choiceUI.overlay.classList.remove("hidden");
    for (const c of choiceUI.choices) c.classList.remove("selected");
  }

  function applyChoice(kind) {
    if (!game.inChoice) return;
    if (kind === "attack") player.growthBias.attack += 1;
    if (kind === "defense") player.growthBias.defense += 1;
    if (kind === "speed") player.growthBias.speed += 1;

    const room = getCurrentRoom();
    room.choiceDone = true;
    game.inChoice = false;
    choiceUI.overlay.classList.add("hidden");
    spawnTextBurst(player.x, player.y - 40, `Bias ${kind}`);
    advanceToNextRoom();
  }

  choiceUI.choices.forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.getAttribute("data-choice");
      applyChoice(kind);
    });
  });

  function updateChoiceInput() {
    if (!game.inChoice) return;
    if (consumePressed("Digit1")) applyChoice("attack");
    if (consumePressed("Digit2")) applyChoice("defense");
    if (consumePressed("Digit3")) applyChoice("speed");
  }

  function updateRoom(dt) {
    const room = getCurrentRoom();
    room.visited = true;

    for (const e of room.enemies) {
      if (!e.dead) updateEnemy(e, dt);
    }
    updateProjectiles(dt);
    room.enemies = room.enemies.filter((e) => !e.dead);

    if (!room.cleared && room.enemies.length === 0) {
      room.cleared = true;
      room.farmLocked = true;
      room.breakables = [];
      game.projectiles = [];
      cameraShake(12);
      spawnTextBurst(player.x, player.y - 80, "Stanza pulita");
      if (!room.choiceDone) openChoice();
    }
  }

  function advanceToNextRoom() {
    const current = getCurrentRoom();
    if (!current) return;
    if (current.boss) {
      game.floor += 1;
      beginRun();
      spawnTextBurst(player.x, player.y - 78, `Floor ${game.floor}`);
      spawnTextBurst(player.x, player.y - 56, `Cap pezzi ${getPieceCap()}`);
      return;
    }

    game.currentRoom = clamp(game.currentRoom + 1, 0, game.rooms.length - 1);
    game.projectiles = [];
    player.x = ROOM_W * 0.5;
    player.y = ROOM_H * 0.5;
    player.vx = 0;
    player.vy = 0;
    player.invuln = 0.2;
    spawnTextBurst(player.x, player.y - 56, "Stanza successiva");
  }

  function updateParticles(dt) {
    for (const p of game.particles) {
      p.life -= dt;
      p.x += (p.vx || 0) * dt;
      p.y += (p.vy || 0) * dt;
      if (!p.text) {
        p.vx *= 0.96;
        p.vy *= 0.96;
      }
    }
    game.particles = game.particles.filter((p) => p.life > 0);

    for (const a of game.afterimages) a.life -= dt;
    game.afterimages = game.afterimages.filter((a) => a.life > 0);
  }

  function updateCamera(dt) {
    game.camera.x += (player.x - game.camera.x) * Math.min(1, dt * 11);
    game.camera.y += (player.y - game.camera.y) * Math.min(1, dt * 11);
    if (game.camera.shake > 0) {
      game.camera.shake -= dt;
      if (game.camera.shake <= 0) game.camera.shakePow = 0;
    }
  }

  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, ROOM_H);
    grad.addColorStop(0, "#111726");
    grad.addColorStop(1, "#1c2333");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ROOM_W, ROOM_H);

    ctx.strokeStyle = "#ffffff10";
    ctx.lineWidth = 1;
    for (let x = 0; x < ROOM_W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, ROOM_H);
      ctx.stroke();
    }
    for (let y = 0; y < ROOM_H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(ROOM_W, y + 0.5);
      ctx.stroke();
    }

    const room = getCurrentRoom();
    ctx.fillStyle = room.cleared ? "#67d5a333" : "#db7f7f22";
    ctx.fillRect(0, 0, ROOM_W, ROOM_H);
  }

  function drawEnemy(e) {
    const t = game.time;
    let scale = 1;
    if (e.state === "telegraph") scale = 1 + Math.sin(t * 35) * 0.06;
    if (e.state === "windup") scale = 1 - (e.t / e.windup) * 0.14;
    if (e.state === "active") scale = 1.18;
    if (e.hurt > 0) scale = 1.08;

    const baseCol =
      e.kind === "slime"
        ? "#7dc6ff"
        : e.kind === "guard"
          ? "#ffc179"
          : e.kind === "spinner"
            ? "#a4ffb4"
            : e.kind === "tank"
              ? "#c8d2e4"
              : "#e992ff";
    const col = e.elite ? "#ffd95e" : baseCol;

    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.kind === "spinner") ctx.rotate(t * 2.8 + (e.state === "active" ? 2.4 : 0));
    ctx.scale(scale, 1 / scale * (e.kind === "tank" ? 0.95 : 1));

    const cells = [{ x: 0, y: 0, type: "normal" }, ...(e.shapePieces || [])];
    for (const c of cells) {
      const ox = c.x * (TILE * 0.8);
      const oy = c.y * (TILE * 0.8);
      ctx.fillStyle = e.flash > 0 ? "#ffffff" : col;
      ctx.fillRect(ox - TILE * 0.34, oy - TILE * 0.34, TILE * 0.68, TILE * 0.68);
      ctx.strokeStyle = "#00000066";
      ctx.strokeRect(ox - TILE * 0.34, oy - TILE * 0.34, TILE * 0.68, TILE * 0.68);
    }
    ctx.restore();

    if (e.elite) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffd95e88";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (e.state === "telegraph" || e.state === "windup") {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.range, -0.22 + Math.atan2(e.attackDir.y, e.attackDir.x), 0.22 + Math.atan2(e.attackDir.y, e.attackDir.x));
      ctx.strokeStyle = "#ff7f7f88";
      ctx.lineWidth = 4;
      ctx.stroke();
    }

  }

  function drawShapePieces(shapePieces, fallbackColor = null) {
    const cells = allCells(shapePieces);
    for (const p of cells) {
      const color = fallbackColor || (PieceTypes[p.type] ? PieceTypes[p.type].color : PieceTypes.normal.color);
      const ox = p.x * TILE;
      const oy = p.y * TILE;
      ctx.fillStyle = color;
      ctx.fillRect(ox - TILE * 0.45, oy - TILE * 0.45, TILE * 0.9, TILE * 0.9);
      ctx.strokeStyle = "#0f132066";
      ctx.strokeRect(ox - TILE * 0.45, oy - TILE * 0.45, TILE * 0.9, TILE * 0.9);
    }
  }

  function drawPlayer() {
    const d = derivedStats();
    const aim = Math.atan2(player.faceY, player.faceX);

    let tilt = 0;
    if (player.state === "attack" && player.attack.active) {
      const k = player.attack.total > 0 ? player.attack.t / player.attack.total : 0;
      tilt = (k - 0.12) * (player.attack.mode === "l" ? 6.2 : player.attack.mode === "k" ? 4.8 : 4.2);
    }

    for (const ghost of game.afterimages) {
      ctx.save();
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(tilt);
      ctx.globalAlpha = (ghost.life / 0.2) * 0.35;
      drawShapePieces(player.shapePieces, "#9ec0ff");
      ctx.restore();
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(tilt);
    drawShapePieces(player.shapePieces);
    ctx.restore();

    if (player.state === "attack" && player.attack.active) {
      const mode = player.attack.mode;
      const step = player.attack.step;
      const p = getAttackProfile(mode, step);
      const k = player.attack.total > 0 ? player.attack.t / player.attack.total : 0;

      if (p && k > p.activeStart && k < p.activeEnd) {
        if (mode === "j") {
          const mid = (p.activeStart + p.activeEnd) * 0.5;
          const spin = (k - mid) * (4.6 + step * 0.3);
          const a = aim + spin;
          const r = d.spinRadius * p.radiusMul;
          ctx.beginPath();
          ctx.arc(player.x, player.y, r, a - p.arc, a + p.arc);
          ctx.strokeStyle = "#9ad0ffaa";
          ctx.lineWidth = 5 + step;
          ctx.stroke();
        }

        if (mode === "k") {
          const dir = norm(player.faceX, player.faceY);
          const sx = player.x + dir.x * 16;
          const sy = player.y + dir.y * 16;
          const ex = sx + dir.x * (d.spinRadius + p.lenAdd);
          const ey = sy + dir.y * (d.spinRadius + p.lenAdd);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = "#7fd2ffdd";
          ctx.lineWidth = p.width * 0.48;
          ctx.stroke();
        }

        if (mode === "l") {
          const r = d.spinRadius + p.radiusAdd;
          ctx.beginPath();
          ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffb56ecc";
          ctx.lineWidth = 9;
          ctx.stroke();
        }
      }
    }

  }

  function drawBreakables() {
    const room = getCurrentRoom();
    for (const b of room.breakables) {
      ctx.fillStyle = b.hp > 1 ? "#8ca0b8" : "#a7bbd4";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = "#0000004d";
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
  }

  function drawProjectiles() {
    for (const p of game.projectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.strokeStyle = "#ffffff66";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawParticles() {
    for (const p of game.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      if (p.text) {
        ctx.fillStyle = p.color;
        ctx.font = "bold 16px Trebuchet MS";
        ctx.fillText(p.text, p.x, p.y);
      } else {
        ctx.fillStyle = p.color;
        const s = p.size;
        ctx.fillRect(p.x - s * 0.5, p.y - s * 0.5, s, s);
      }
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    const shakeX = game.camera.shake > 0 ? rand(-game.camera.shakePow, game.camera.shakePow) : 0;
    const shakeY = game.camera.shake > 0 ? rand(-game.camera.shakePow, game.camera.shakePow) : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width * 0.5 - game.camera.x + shakeX, canvas.height * 0.5 - game.camera.y + shakeY);

    drawBackground();
    drawBreakables();
    drawProjectiles();

    const room = getCurrentRoom();
    for (const e of room.enemies) drawEnemy(e);
    drawPlayer();
    drawParticles();

    ctx.restore();

    const d = derivedStats();
    hud.pieces.textContent = `${player.shapePieces.length}/${getPieceCap()}`;
    hud.stamina.textContent = `${player.stamina.toFixed(0)}/${player.maxStamina}`;
    hud.floor.textContent = String(game.floor);
    hud.room.textContent = `${game.currentRoom + 1}/${game.rooms.length}`;
    hud.shape.textContent = getShapeName(player.shapePieces);
    hud.bias.textContent = `${player.growthBias.attack}/${player.growthBias.defense}/${player.growthBias.speed}`;
    hud.atk.textContent = `${Math.round(d.attackScore * 100)}%`;
    hud.def.textContent = `${Math.round(d.defenseScore * 100)}%`;
    hud.spd.textContent = `${Math.round((d.speed / 320) * 100)}%`;
    hud.combo.textContent = player.attack.active ? `${player.attack.mode.toUpperCase()}${player.attack.step}` : "-";

    for (const btn of choiceUI.choices) {
      const kind = btn.getAttribute("data-choice");
      btn.classList.toggle("selected", false);
      if (kind === "attack") btn.querySelector("small").textContent = `Peso: ${player.growthBias.attack}`;
      if (kind === "defense") btn.querySelector("small").textContent = `Peso: ${player.growthBias.defense}`;
      if (kind === "speed") btn.querySelector("small").textContent = `Peso: ${player.growthBias.speed}`;
    }
  }

  function resize() {
    canvas.width = Math.floor(innerWidth);
    canvas.height = Math.floor(innerHeight);
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
  }

  addEventListener("resize", resize);

  function tick(dt) {
    game.time += dt;

    if (game.hitStop > 0) {
      game.hitStop -= dt;
      updateParticles(dt * 0.22);
      updateCamera(dt * 0.12);
      render();
      input.pressed.clear();
      return;
    }

    if (game.inChoice) {
      updateChoiceInput();
    } else {
      updatePlayer(dt);
      updateRoom(dt);
    }

    updateParticles(dt);
    updateCamera(dt);
    render();

    input.pressed.clear();
  }

  function start() {
    resize();
    resetPlayer();
    beginRun();

    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      tick(dt);
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  start();
})();
