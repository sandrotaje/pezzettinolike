export function createShapeSystem(deps) {
  const { player, game, TILE, cellKey, pieceKey, pick, randi, clamp, spawnTextBurst } = deps;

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

  return {
    clonePieces,
    allCells,
    getShapeName,
    computeShapeMetricsAdvanced,
    derivedStats,
    rollLootPieceType,
    tryGainPiece,
    grantBreakableLoot,
    isConnectedToCore,
    addRandomPiece,
    randomizeStartingBuild,
    getPieceCap,
    addPieceByBias,
  };
}
