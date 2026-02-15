export function createRenderer(deps) {
  const {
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
  } = deps;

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

    const bossPhaseCol = e.kind === "duelist_boss" ? (BOSS_PHASE_DATA[(e.phase || 1) - 1] || BOSS_PHASE_DATA[0]).color : null;
    const baseCol =
      e.kind === "slime"
        ? "#7dc6ff"
        : e.kind === "guard"
          ? "#ffc179"
          : e.kind === "spinner"
            ? "#a4ffb4"
            : e.kind === "tank"
              ? "#c8d2e4"
              : bossPhaseCol || "#e992ff";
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
      const move = e.currentMove;
      const spread = move && move.family === "shot" ? 0.62 : move && move.family === "counter" ? Math.PI : 0.22;
      const arcCol = move && move.family === "counter" ? "#ffd796aa" : "#ff7f7f88";
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.range, -spread + Math.atan2(e.attackDir.y, e.attackDir.x), spread + Math.atan2(e.attackDir.y, e.attackDir.x));
      ctx.strokeStyle = arcCol;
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
      drawShapePieces(player.shapePieces, STANCE_COLORS[player.stance] || "#9ec0ff");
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
      const p = getAttackProfile(mode, step, player.attack.stanceAtStart);
      const k = player.attack.total > 0 ? player.attack.t / player.attack.total : 0;
      const stanceCol = STANCE_COLORS[player.attack.stanceAtStart] || "#9ad0ff";

      if (p && k > p.activeStart && k < p.activeEnd) {
        if (mode === "j") {
          const mid = (p.activeStart + p.activeEnd) * 0.5;
          const spin = (k - mid) * (4.6 + step * 0.3);
          const a = aim + spin;
          const r = d.spinRadius * p.radiusMul;
          ctx.beginPath();
          ctx.arc(player.x, player.y, r, a - p.arc, a + p.arc);
          ctx.strokeStyle = `${stanceCol}cc`;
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
          ctx.strokeStyle = `${stanceCol}ee`;
          ctx.lineWidth = p.width * 0.48;
          ctx.stroke();
        }

        if (mode === "l") {
          const r = d.spinRadius + p.radiusAdd;
          ctx.beginPath();
          ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = `${stanceCol}dd`;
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
    const swapT = player.stanceSwapCd > 0 ? ` (${player.stanceSwapCd.toFixed(1)}s)` : "";
    hud.stance.textContent = `${stanceLabel(player.stance)}${swapT}`;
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

  return { render, resize };
}
