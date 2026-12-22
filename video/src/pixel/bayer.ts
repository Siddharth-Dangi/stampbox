/**
 * 4x4 Bayer ordered dithering matrix from Section 6.1.
 * Used exclusively in place of smooth CSS/canvas gradients for sunlight shafts,
 * wall shading, and warm brass lamp glow.
 */
export const BAYER_4X4: readonly (readonly [number, number, number, number])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function bayerThreshold(x: number, y: number): number {
  const row = BAYER_4X4[((y % 4) + 4) % 4]!;
  const value = row[((x % 4) + 4) % 4]!;
  return value / 16;
}

/**
 * Fill a rectangle using 4x4 Bayer ordered dithering between two exact palette colors.
 * intensity in [0, 1] controls how much of `hiColor` appears.
 */
export function fillBayerRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  loColor: string,
  hiColor: string,
  intensity: number
): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  ctx.fillStyle = loColor;
  ctx.fillRect(x0, y0, rw, rh);
  ctx.fillStyle = hiColor;
  for (let py = y0; py < y0 + rh; py += 1) {
    for (let px = x0; px < x0 + rw; px += 1) {
      if (intensity > bayerThreshold(px, py)) {
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }
}

/**
 * Overlay sparse Bayer-dithered highlight pixels (no alpha blur / no gradients).
 */
export function stampBayerOverlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  intensityFn: (px: number, py: number) => number
): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  ctx.fillStyle = color;
  for (let py = y0; py < y0 + rh; py += 1) {
    for (let px = x0; px < x0 + rw; px += 1) {
      const k = intensityFn(px, py);
      if (k > bayerThreshold(px, py)) {
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }
}

/**
 * Render a diagonal top-left (~35 deg) sunlit dust/light shaft using ordered Bayer stippling.
 */
export function drawSunShaft(
  ctx: CanvasRenderingContext2D,
  topX: number,
  topY: number,
  topW: number,
  bottomY: number,
  color: string,
  density: number
): void {
  ctx.fillStyle = color;
  const h = Math.max(1, Math.round(bottomY - topY));
  for (let dy = 0; dy < h; dy += 1) {
    const py = Math.round(topY + dy);
    const drift = Math.round(dy * 0.72); // ~35 deg warm afternoon sun angle
    const spread = Math.round(dy * 0.22);
    const startX = Math.round(topX + drift);
    const endX = Math.round(topX + topW + drift + spread);
    const verticalFade = 1 - (dy / h) * 0.55;
    for (let px = startX; px < endX; px += 1) {
      const u = (px - startX) / Math.max(1, endX - startX);
      const edgeFade = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI);
      const intensity = density * verticalFade * edgeFade;
      if (intensity > bayerThreshold(px, py)) {
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }
}
