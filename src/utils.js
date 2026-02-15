export function rand(min, max) {
  return Math.random() * (max - min) + min;
}

export function randi(min, max) {
  return Math.floor(rand(min, max + 1));
}

export function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function norm(x, y) {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

export function pieceKey(p) {
  return `${p.x},${p.y}`;
}

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function distPointSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const ab2 = abx * abx + aby * aby || 1;
  let t = (apx * abx + apy * aby) / ab2;
  t = clamp(t, 0, 1);
  const x = ax + abx * t;
  const y = ay + aby * t;
  return Math.hypot(px - x, py - y);
}
