import {
  ATTACK_DATA,
  BOSS_PHASE_DATA,
  DUELIST_MOVES,
  PieceTypes,
  ROOM_H,
  ROOM_W,
  STANCE_COLORS,
  STANCE_NAMES,
  STANCE_SWAP_COOLDOWN,
  TILE,
} from "./config.js";
import { getDomRefs } from "./dom.js";
import { createInput } from "./input.js";
import { createRenderer } from "./render.js";
import { createEnemyWorldSystem } from "./enemy-world-system.js";
import { createShapeSystem } from "./shape-system.js";
import {
  cellKey,
  clamp,
  distPointSegment,
  norm,
  pick,
  pieceKey,
  rand,
  randi,
} from "./utils.js";

export function startGame() {
    const { canvas, ctx, hud, choiceUI } = getDomRefs();
    const { input, consumePressed } = createInput();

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
      stance: "edge",
      stanceSwapCd: 0,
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
        lastMoveKey: null,
        repeatPenaltyStacks: 0,
        stanceAtStart: "edge",
        didHit: false,
      },
      coreType: "normal",
      shapePieces: [],
      growthBias: { attack: 1, defense: 1, speed: 1 },
    };

    const shapeSystem = createShapeSystem({
      player,
      game,
      TILE,
      cellKey,
      pieceKey,
      pick,
      randi,
      clamp,
      spawnTextBurst,
    });
    const {
      clonePieces,
      allCells,
      getShapeName,
      derivedStats,
      rollLootPieceType,
      tryGainPiece,
      grantBreakableLoot,
      isConnectedToCore,
      addRandomPiece,
      randomizeStartingBuild,
      getPieceCap,
      addPieceByBias,
    } = shapeSystem;

    function getAttackProfile(mode, step, stance = player.stance) {
      const stanceData = ATTACK_DATA[stance] || ATTACK_DATA.edge;
      const arr = stanceData[mode];
      if (!arr) return null;
      const idx = clamp(step - 1, 0, arr.length - 1);
      return arr[idx];
    }

    function moveKey(stance, mode, step) {
      return `${stance}:${mode}:${step}`;
    }

    function spawnParticle(x, y, color, vx = 0, vy = 0, life = 0.4, size = 4) {
      game.particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
    }

    function spawnBurst(x, y, color, n = 12, speed = 180) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2);
        const s = rand(speed * 0.4, speed);
        spawnParticle(
          x,
          y,
          color,
          Math.cos(a) * s,
          Math.sin(a) * s,
          rand(0.2, 0.55),
          rand(2, 5),
        );
      }
    }

    function spawnTextBurst(x, y, txt) {
      game.particles.push({
        x,
        y,
        vy: -50,
        vx: 0,
        life: 0.8,
        maxLife: 0.8,
        color: "#ffffff",
        size: 0,
        text: txt,
      });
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
        const score =
          p.x * dir.x + p.y * dir.y + Math.abs(p.x) * 0.2 + Math.abs(p.y) * 0.2;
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
      if (idx < 0)
        idx = player.shapePieces.length
          ? randi(0, player.shapePieces.length - 1)
          : -1;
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
        spawnBurst(
          player.x + p.x * TILE,
          player.y + p.y * TILE,
          PieceTypes.normal.color,
          8,
          260,
        );
      }
    }

    function resetPlayer() {
      player.x = ROOM_W * 0.5;
      player.y = ROOM_H * 0.5;
      player.vx = 0;
      player.vy = 0;
      player.stamina = player.maxStamina;
      player.stance = "edge";
      player.stanceSwapCd = 0;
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
      player.attack.lastMoveKey = null;
      player.attack.repeatPenaltyStacks = 0;
      player.attack.stanceAtStart = player.stance;
      player.attack.didHit = false;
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
        const score =
          p.x * dir.x + p.y * dir.y + (Math.abs(p.x) + Math.abs(p.y)) * 0.35;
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
        e.status.iceSlow = Math.max(
          e.status.iceSlow,
          0.12 + el.iceRatio * 0.16,
        );
        spawnBurst(e.x, e.y, "#8fd5ff", 6, 130);
      }
    }

    function enemyTakeDamage(e, dmg, hitX, hitY) {
      const pieceLoss = clamp(Math.round(dmg / 14), 1, 4);
      const lost = enemyLosePieces(e, pieceLoss, hitX, hitY);
      e.hurt = 0.2;
      e.flash = 0.08;
      const col =
        e.kind === "tank"
          ? "#b6c0d0"
          : e.kind === "spinner"
            ? "#a0d1ff"
            : "#ffad7c";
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
        else if (player.shapePieces.length >= getPieceCap())
          spawnTextBurst(e.x + 8, e.y - 20, "Cap raggiunto");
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
      spawnTextBurst(
        player.x + 8,
        player.y - 20,
        `-${Math.max(1, lost)} pezzi`,
      );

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

    const enemyWorld = createEnemyWorldSystem({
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
    });
    const {
      beginRun,
      getCurrentRoom,
      enemyRadiusFromShape,
      updateEnemy,
      updateProjectiles,
    } = enemyWorld;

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
      const m = norm(
        player.faceX * (1 - w) + t.x * w,
        player.faceY * (1 - w) + t.y * w,
      );
      player.faceX = m.x;
      player.faceY = m.y;
    }

    function stanceLabel(stance) {
      return STANCE_NAMES[stance] || "Edge";
    }

    function getRepeatPenaltyMultiplier(stance, mode, step) {
      const key = moveKey(stance, mode, step);
      if (player.attack.lastMoveKey !== key) return 1;
      return 1 + player.attack.repeatPenaltyStacks * 0.14;
    }

    function registerAttackRepeat(stance, mode, step, hitSuccess) {
      const key = moveKey(stance, mode, step);
      if (player.attack.lastMoveKey === key)
        player.attack.repeatPenaltyStacks = clamp(
          player.attack.repeatPenaltyStacks + 1,
          0,
          6,
        );
      else
        player.attack.repeatPenaltyStacks = Math.max(
          0,
          player.attack.repeatPenaltyStacks - 1,
        );

      if (hitSuccess && player.attack.lastMoveKey !== key) {
        player.attack.repeatPenaltyStacks = Math.max(
          0,
          player.attack.repeatPenaltyStacks - 1,
        );
      }
      player.attack.lastMoveKey = key;
    }

    function trySwapStance() {
      if (player.stanceSwapCd > 0) return false;
      if (player.attack.active || player.state === "attack") return false;
      player.stance = player.stance === "edge" ? "crush" : "edge";
      player.stanceSwapCd = STANCE_SWAP_COOLDOWN;
      player.attack.repeatPenaltyStacks = Math.max(
        0,
        player.attack.repeatPenaltyStacks - 2,
      );
      spawnTextBurst(
        player.x - 28,
        player.y - 32,
        `Stance: ${stanceLabel(player.stance)}`,
      );
      spawnBurst(player.x, player.y, STANCE_COLORS[player.stance], 10, 140);
      return true;
    }

    function currentAttackDamageMul() {
      const stanceMul = player.attack.stanceAtStart === "crush" ? 1.1 : 0.93;
      const repeatDrop = clamp(
        1 - player.attack.repeatPenaltyStacks * 0.08,
        0.62,
        1,
      );
      return stanceMul * repeatDrop;
    }

    function attackCanStart(mode, step, finisherDiscount = false) {
      const p = getAttackProfile(mode, step, player.stance);
      if (!p) return false;
      const staminaCost =
        p.cost * getRepeatPenaltyMultiplier(player.stance, mode, step);
      if (player.stamina < staminaCost) return false;
      if (mode === "l") {
        const pieceCost = finisherDiscount ? p.finisherPieceCost : p.pieceCost;
        if (!canSuperCast(pieceCost)) return false;
      }
      return true;
    }

    function startAttackStep(mode, step = 1, finisherDiscount = false) {
      const stance = player.stance;
      const p = getAttackProfile(mode, step, stance);
      if (!p) return false;
      if (!attackCanStart(mode, step, finisherDiscount)) return false;
      const staminaCost =
        p.cost * getRepeatPenaltyMultiplier(stance, mode, step);

      if (mode === "l") {
        const pieceCost = finisherDiscount ? p.finisherPieceCost : p.pieceCost;
        const ok = removeOuterPieces(pieceCost);
        if (!ok) return false;
        spawnBurst(
          player.x,
          player.y,
          STANCE_COLORS[stance] || "#ffb56e",
          24,
          240,
        );
      }

      applyAimAssist();
      player.state = "attack";
      player.stamina -= staminaCost;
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
      player.attack.stanceAtStart = stance;
      player.attack.didHit = false;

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
      const p = getAttackProfile(a.mode, a.step, a.stanceAtStart);
      if (!p) return false;
      const t = a.t / Math.max(0.0001, a.total);
      if (t < p.cancelStart || t > p.cancelEnd) return false;

      const q = a.queuedMode;
      let next = null;
      if (q === "l") {
        const finisherDiscount =
          a.step === 3 && (a.mode === "j" || a.mode === "k");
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
      const damageMul = currentAttackDamageMul();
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
        if (e.dead || e.stun > 0 || player.attack.hitRegistry.has(e.id))
          continue;
        const nearBody =
          Math.hypot(e.x - player.x, e.y - player.y) < bodyR + e.radius;
        const nearTip =
          Math.hypot(e.x - tipX, e.y - tipY) <
          e.radius + 20 + player.attack.step * 2;
        if (!nearBody && !nearTip) continue;
        enemyTakeDamage(
          e,
          d.damage * profile.dmg * damageMul * (1 + Math.random() * 0.08),
          e.x,
          e.y,
        );
        player.attack.hitRegistry.add(e.id);
        hitAny = true;
        player.attack.didHit = true;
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
      const damageMul = currentAttackDamageMul();
      const dir = norm(player.faceX, player.faceY);
      const sx = player.x + dir.x * 16;
      const sy = player.y + dir.y * 16;
      const ex = sx + dir.x * (d.spinRadius + profile.lenAdd);
      const ey = sy + dir.y * (d.spinRadius + profile.lenAdd);
      const room = getCurrentRoom();

      let hitAny = false;
      for (const e of room.enemies) {
        if (e.dead || e.stun > 0 || player.attack.hitRegistry.has(e.id))
          continue;
        if (player.attack.hitCount >= profile.maxTargets) break;
        const dist = distPointSegment(e.x, e.y, sx, sy, ex, ey);
        if (dist > e.radius + profile.width) continue;
        enemyTakeDamage(
          e,
          d.damage * profile.dmg * damageMul * (1 + Math.random() * 0.1),
          e.x,
          e.y,
        );
        player.attack.hitRegistry.add(e.id);
        player.attack.hitCount++;
        hitAny = true;
        player.attack.didHit = true;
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
      const damageMul = currentAttackDamageMul();
      const room = getCurrentRoom();
      const r = d.spinRadius + profile.radiusAdd;

      for (const e of room.enemies) {
        if (e.dead || e.stun > 0 || player.attack.hitRegistry.has(e.id))
          continue;
        const dist = Math.hypot(e.x - player.x, e.y - player.y);
        if (dist > r + e.radius) continue;
        enemyTakeDamage(
          e,
          d.damage * profile.dmg * damageMul * (1 + Math.random() * 0.1),
          e.x,
          e.y,
        );
        player.attack.hitRegistry.add(e.id);
        player.attack.didHit = true;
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
      spawnBurst(
        player.x,
        player.y,
        STANCE_COLORS[player.attack.stanceAtStart] || "#ffd09b",
        28,
        290,
      );
    }

    function updateAttack(dt) {
      const a = player.attack;
      if (!a.active) return;
      const p = getAttackProfile(a.mode, a.step, a.stanceAtStart);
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
        registerAttackRepeat(a.stanceAtStart, a.mode, a.step, a.didHit);
        a.active = false;
        a.step = 0;
        a.mode = "j";
        a.queuedMode = null;
        a.queueT = 0;
        a.didHit = false;
        player.state = "idle";
        player.stateT = 0;
      }
    }

    function updatePlayer(dt) {
      const d = derivedStats();
      const moveX =
        (input.keys.has("KeyD") ? 1 : 0) - (input.keys.has("KeyA") ? 1 : 0);
      const moveY =
        (input.keys.has("KeyS") ? 1 : 0) - (input.keys.has("KeyW") ? 1 : 0);
      const moving = moveX !== 0 || moveY !== 0;

      if (player.invuln > 0) player.invuln -= dt;
      if (player.stanceSwapCd > 0)
        player.stanceSwapCd = Math.max(0, player.stanceSwapCd - dt);
      if (consumePressed("Space")) trySwapStance();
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
        if (player.stateT <= 0 && player.state !== "idle")
          player.state = "idle";
      }

      if (player.state === "attack") {
        updateAttack(dt);
      }

      const regen = player.state === "attack" ? 0 : 30;
      player.stamina = clamp(player.stamina + regen * dt, 0, player.maxStamina);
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

    const renderer = createRenderer({
      canvas,
      ctx,
      hud,
      choiceUI,
      game,
      player,
      ROOM_W,
      ROOM_H,
      TILE,
      PieceTypes,
      STANCE_COLORS,
      BOSS_PHASE_DATA,
      rand,
      norm,
      clamp,
      getCurrentRoom,
      derivedStats,
      getPieceCap,
      getShapeName,
      stanceLabel,
      getAttackProfile,
      allCells,
    });

    addEventListener("resize", renderer.resize);

    function tick(dt) {
      game.time += dt;

      if (game.hitStop > 0) {
        game.hitStop -= dt;
        updateParticles(dt * 0.22);
        updateCamera(dt * 0.12);
        renderer.render();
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
      renderer.render();

      input.pressed.clear();
    }

    function start() {
      renderer.resize();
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
}
