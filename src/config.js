export const ROOM_W = 1400;
export const ROOM_H = 820;
export const TILE = 20;

export const PieceTypes = {
  normal: { color: "#d2dae7", label: "Normale" },
  fire: { color: "#ff8f5a", label: "Fuoco" },
  ice: { color: "#8fd5ff", label: "Ghiaccio" },
};

export const STANCE_SWAP_COOLDOWN = 0.35;
export const STANCE_NAMES = { edge: "Edge", crush: "Crush" };
export const STANCE_COLORS = { edge: "#8fd5ff", crush: "#ffb07f" };

export const ATTACK_DATA = {
  edge: {
    j: [
      { total: 0.18, cost: 7, activeStart: 0.24, activeEnd: 0.5, cancelStart: 0.43, cancelEnd: 0.62, kind: "arc", radiusMul: 0.96, arc: 0.54, dmg: 0.92, shake: 5, hitStop: 0.026 },
      { total: 0.2, cost: 8, activeStart: 0.24, activeEnd: 0.54, cancelStart: 0.45, cancelEnd: 0.66, kind: "arc", radiusMul: 1.05, arc: 0.58, dmg: 1.01, shake: 6, hitStop: 0.03 },
      { total: 0.23, cost: 10, activeStart: 0.25, activeEnd: 0.57, cancelStart: 0.48, cancelEnd: 0.72, kind: "arc", radiusMul: 1.14, arc: 0.64, dmg: 1.14, shake: 7, hitStop: 0.034 },
    ],
    k: [
      { total: 0.22, cost: 10, activeStart: 0.25, activeEnd: 0.51, cancelStart: 0.43, cancelEnd: 0.62, kind: "line", lenAdd: 98, width: 17, dmg: 1.48, dash: 210, maxTargets: 1, shake: 7, hitStop: 0.04 },
      { total: 0.24, cost: 11, activeStart: 0.25, activeEnd: 0.55, cancelStart: 0.46, cancelEnd: 0.66, kind: "line", lenAdd: 118, width: 18, dmg: 1.7, dash: 190, maxTargets: 2, shake: 8, hitStop: 0.044 },
      { total: 0.27, cost: 13, activeStart: 0.28, activeEnd: 0.58, cancelStart: 0.5, cancelEnd: 0.73, kind: "line", lenAdd: 138, width: 20, dmg: 1.95, dash: 168, maxTargets: 2, shake: 9, hitStop: 0.05 },
    ],
    l: [{ total: 0.34, cost: 20, activeStart: 0.32, activeEnd: 0.56, cancelStart: 9, cancelEnd: 9, kind: "aoe", radiusAdd: 74, dmg: 1.45, pieceCost: 1, finisherPieceCost: 1, shake: 10, hitStop: 0.062 }],
  },
  crush: {
    j: [
      { total: 0.24, cost: 9, activeStart: 0.28, activeEnd: 0.53, cancelStart: 0.46, cancelEnd: 0.62, kind: "arc", radiusMul: 0.98, arc: 0.5, dmg: 1.08, shake: 7, hitStop: 0.035 },
      { total: 0.27, cost: 11, activeStart: 0.27, activeEnd: 0.56, cancelStart: 0.47, cancelEnd: 0.66, kind: "arc", radiusMul: 1.08, arc: 0.54, dmg: 1.22, shake: 8, hitStop: 0.04 },
      { total: 0.31, cost: 13, activeStart: 0.29, activeEnd: 0.59, cancelStart: 0.52, cancelEnd: 0.74, kind: "arc", radiusMul: 1.16, arc: 0.58, dmg: 1.38, shake: 10, hitStop: 0.05 },
    ],
    k: [
      { total: 0.29, cost: 14, activeStart: 0.31, activeEnd: 0.54, cancelStart: 0.47, cancelEnd: 0.63, kind: "line", lenAdd: 110, width: 21, dmg: 1.85, dash: 145, maxTargets: 1, shake: 9, hitStop: 0.05 },
      { total: 0.33, cost: 16, activeStart: 0.3, activeEnd: 0.57, cancelStart: 0.51, cancelEnd: 0.67, kind: "line", lenAdd: 132, width: 23, dmg: 2.1, dash: 132, maxTargets: 2, shake: 11, hitStop: 0.058 },
      { total: 0.37, cost: 18, activeStart: 0.33, activeEnd: 0.61, cancelStart: 0.57, cancelEnd: 0.78, kind: "line", lenAdd: 150, width: 25, dmg: 2.34, dash: 118, maxTargets: 2, shake: 12, hitStop: 0.064 },
    ],
    l: [{ total: 0.46, cost: 29, activeStart: 0.39, activeEnd: 0.64, cancelStart: 9, cancelEnd: 9, kind: "aoe", radiusAdd: 110, dmg: 2.48, pieceCost: 2, finisherPieceCost: 1, shake: 15, hitStop: 0.09 }],
  },
};

export const BOSS_PHASE_DATA = [
  { minRatio: 0.7, speedMul: 1, telegraphMul: 1, dmgMul: 1, projectileBias: 0.05, color: "#ff7ca6", tag: "Fase 1" },
  { minRatio: 0.35, speedMul: 1.08, telegraphMul: 0.92, dmgMul: 1.12, projectileBias: 0.12, color: "#ff6f9b", tag: "Fase 2" },
  { minRatio: 0, speedMul: 1.16, telegraphMul: 0.84, dmgMul: 1.25, projectileBias: 0.22, color: "#ff556f", tag: "Fase 3" },
];

export const DUELIST_MOVES = {
  thrust: { family: "thrust", minDist: 0, maxDist: 220, weight: 1.55, telegraph: 0.33, windup: 0.15, active: 0.2, recovery: 0.42, dash: 420, hitAdd: 26, pieceDmg: 2, cooldown: 0.95 },
  feint: { family: "feint", minDist: 40, maxDist: 230, weight: 1.3, telegraph: 0.42, windup: 0.19, active: 0.28, recovery: 0.5, dash: 360, hitAdd: 24, pieceDmg: 2, cooldown: 1.2 },
  cross: { family: "cross", minDist: 55, maxDist: 250, weight: 1.22, telegraph: 0.45, windup: 0.22, active: 0.3, recovery: 0.54, dash: 340, hitAdd: 30, pieceDmg: 2, cooldown: 1.4 },
  counter: { family: "counter", minDist: 0, maxDist: 190, weight: 1.04, telegraph: 0.34, windup: 0.18, active: 0.32, recovery: 0.56, dash: 0, hitAdd: 18, pieceDmg: 2, cooldown: 1.55 },
  shot: { family: "shot", minDist: 115, maxDist: 330, weight: 0.9, telegraph: 0.4, windup: 0.16, active: 0.24, recovery: 0.44, dash: 0, hitAdd: 14, pieceDmg: 1, cooldown: 1.5, phaseMin: 2 },
  rush: { family: "rush", minDist: 70, maxDist: 360, weight: 0.86, telegraph: 0.48, windup: 0.22, active: 0.36, recovery: 0.76, dash: 500, hitAdd: 34, pieceDmg: 3, cooldown: 2.2, phaseMin: 3 },
};
