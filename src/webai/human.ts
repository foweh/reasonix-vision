export interface Point {
  x: number;
  y: number;
}
export interface ClickPlan {
  points: Point[];
  pressDelayMs: number;
  releaseDelayMs: number;
}

export function jitterPoint(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rng = Math.random,
): Point {
  const maxDx = Math.max(1, Math.min(6, Math.floor(w / 4)));
  const maxDy = Math.max(1, Math.min(6, Math.floor(h / 4)));
  const dx = Math.round((rng() * 2 - 1) * maxDx);
  const dy = Math.round((rng() * 2 - 1) * maxDy);
  return { x: Math.round(cx + dx), y: Math.round(cy + dy) };
}

export function planHumanClick(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rng = Math.random,
): ClickPlan {
  const target = jitterPoint(cx, cy, w, h, rng);
  const start = {
    x: target.x - 12 - Math.round(rng() * 10),
    y: target.y - 8 - Math.round(rng() * 6),
  };
  const mid = { x: (start.x + target.x) / 2, y: (start.y + target.y) / 2 - 2 };
  return {
    points: [
      { x: Math.round(start.x), y: Math.round(start.y) },
      { x: Math.round(mid.x), y: Math.round(mid.y) },
      target,
    ],
    pressDelayMs: 50 + Math.round(rng() * 100),
    releaseDelayMs: 30 + Math.round(rng() * 90),
  };
}

export function typingDelayMs(rng = Math.random): number {
  return 30 + Math.round(rng() * 60);
}
export function beforeEnterDelayMs(rng = Math.random): number {
  return 200 + Math.round(rng() * 600);
}
