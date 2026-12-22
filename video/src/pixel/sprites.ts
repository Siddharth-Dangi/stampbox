import { bayerThreshold, drawSunShaft, fillBayerRect, stampBayerOverlay } from './bayer';
import { PALETTE, SPRITE_COLOR_MAP } from './palette';

export const STAGE_WIDTH = 480;
export const STAGE_HEIGHT = 270;

export type CachedCanvas = OffscreenCanvas | HTMLCanvasElement;

function createOffscreen(width: number, height: number): CachedCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function get2d(canvas: CachedCanvas): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) {
    throw new Error('Could not initialize 2D context for offscreen pixel cache');
  }
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

/**
 * Bake an indexed-palette ASCII matrix strictly ONCE into an offscreen canvas.
 * '.' is transparent. Every character maps to an exact color from the 20-color palette.
 */
function bakeMatrix(rows: readonly string[]): CachedCanvas {
  const height = rows.length;
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const canvas = createOffscreen(width, height);
  const ctx = get2d(canvas);

  for (let y = 0; y < height; y += 1) {
    const row = rows[y]!;
    for (let x = 0; x < width; x += 1) {
      const ch = row[x];
      if (!ch || ch === '.') {
        continue;
      }
      const hex = SPRITE_COLOR_MAP[ch];
      if (hex) {
        ctx.fillStyle = hex;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

/**
 * Helper to draw a crisp pixel matrix at an exact integer origin onto a baking context.
 */
function paintTextBitmap(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string
): void {
  const glyphs: Record<string, readonly string[]> = {
    I: ['111', '.1.', '.1.', '.1.', '111'],
    N: ['1.1', '111', '111', '1.1', '1.1'],
    O: ['111', '1.1', '1.1', '1.1', '111'],
    U: ['1.1', '1.1', '1.1', '1.1', '111'],
    T: ['111', '.1.', '.1.', '.1.', '.1.'],
    S: ['111', '1..', '111', '..1', '111'],
    A: ['.1.', '1.1', '111', '1.1', '1.1'],
    M: ['1.1', '111', '1.1', '1.1', '1.1'],
    P: ['111', '1.1', '111', '1..', '1..'],
    B: ['11.', '1.1', '11.', '1.1', '11.'],
    X: ['1.1', '1.1', '.1.', '1.1', '1.1'],
    ' ': ['...', '...', '...', '...', '...'],
  };
  ctx.fillStyle = color;
  let cx = Math.round(x);
  const cy = Math.round(y);
  for (const ch of text.toUpperCase()) {
    const g = glyphs[ch] ?? glyphs[' ']!;
    for (let ry = 0; ry < g.length; ry += 1) {
      const row = g[ry]!;
      for (let rx = 0; rx < row.length; rx += 1) {
        if (row[rx] === '1') {
          ctx.fillRect(cx + rx, cy + ry, 1, 1);
        }
      }
    }
    cx += 4;
  }
}

/* -------------------------------------------------------------------------- */
/* 1. Brass Pneumatic Tube (40x52) — Top-left sunlit brass + plum interior    */
/* -------------------------------------------------------------------------- */
function bakeTubeMouth(): CachedCanvas {
  const rows: string[] = [];
  // Straight vertical brass pipe curving down toward the inbox tray
  for (let y = 0; y < 52; y += 1) {
    let line = '';
    const isUpperFlange = y >= 14 && y <= 18;
    const isLowerCollar = y >= 37 && y <= 41;
    const isRim = y >= 42 && y <= 45;
    const isOpening = y >= 46 && y <= 50;

    for (let x = 0; x < 40; x += 1) {
      if (isUpperFlange || isLowerCollar) {
        if (x < 4 || x > 35) line += '.';
        else if (x === 4) line += 'b';
        else if (x === 35) line += 'K';
        else if (y === 14 || y === 37) line += x < 24 ? 'G' : 'B';
        else if (y === 18 || y === 41) line += x < 16 ? 'B' : 'b';
        else if ((x === 7 || x === 32) && (y === 16 || y === 39)) line += 'K';
        else if (x === 8 || x === 31) line += 'G';
        else if (x < 11) line += 'G';
        else if (x < 15) line += 'B';
        else if (x < 21) line += 'G';
        else if (x < 28) line += 'B';
        else line += 'b';
        continue;
      }

      if (isRim) {
        if (x < 3 || x > 36) line += '.';
        else if (x === 3) line += 'b';
        else if (x === 36) line += 'K';
        else if (y === 42) line += x < 22 ? 'G' : 'B';
        else if (y === 45) line += 'K';
        else if (x < 12) line += 'G';
        else if (x < 24) line += 'B';
        else line += 'b';
        continue;
      }

      if (isOpening) {
        const dy = y - 48;
        if (x < 5 || x > 34) line += '.';
        else if (x === 5 || x === 34) line += 'b';
        else if (y === 50 && (x < 9 || x > 30)) line += '.';
        else if (y === 50) line += 'K';
        else if (Math.abs(dy) === 1 && x >= 8 && x <= 31) line += 'K';
        else line += 'W';
        continue;
      }

      if (y === 51) {
        line += '.';
        continue;
      }

      // Main cylindrical pipe shaft (x: 8..31) with 4-tone brass lighting
      if (x < 8 || x > 31) line += '.';
      else if (x === 8) line += 'b'; // sel-out lit edge
      else if (x === 9) line += 'B';
      else if (x >= 10 && x <= 12) line += 'G';
      else if (x === 13 && (y % 4 !== 0)) line += 'G';
      else if (x === 14 && (y % 2 === 0)) line += 'S'; // crisp specular glint
      else if (x <= 18) line += 'G';
      else if (x <= 24) line += 'B';
      else if (x <= 29) line += 'b';
      else if (x === 30) line += 'W';
      else line += 'K';
    }
    rows.push(line);
  }
  return bakeMatrix(rows);
}

/* -------------------------------------------------------------------------- */
/* 2. 3-Frame Steam Puff (18x12)                                              */
/* -------------------------------------------------------------------------- */
const STEAM_FRAMES: readonly (readonly string[])[] = [
  [
    '..................',
    '..................',
    '......ppp.........',
    '.....pSSPp........',
    '....pSSSSPp..pp...',
    '....pSSPPpp.pPPp..',
    '.....pPPpp..pSPp..',
    '......ppp....pp...',
    '..................',
    '..................',
    '..................',
    '..................',
  ],
  [
    '....pppp..........',
    '...pSSSSp...ppp...',
    '..pSSPPSSp.pSSPp..',
    '..pSPPPPpp.pPPpp..',
    '.pSSPPpp....ppp...',
    '..pPPpp......pSPp.',
    '...ppp..pp...pPPp.',
    '.......pPPp...pp..',
    '........pp........',
    '..................',
    '..................',
    '..................',
  ],
  [
    '..pp..............',
    '.pSPp....pp...pp..',
    '.pPPp...pSPp.pPPp.',
    '..pp....pPPp..pp..',
    '.........pp.......',
    '...pp.............',
    '..pPPp......pp....',
    '...pp......pPPp...',
    '............pp....',
    '..................',
    '..................',
    '..................',
  ],
];

/* -------------------------------------------------------------------------- */
/* 3. Wax-Sealed Pixel Envelope (32x20) — Normal & CRITICAL amber/red seal    */
/* -------------------------------------------------------------------------- */
function bakeEnvelope(critical: boolean): CachedCanvas {
  const sealHi = critical ? 'G' : 'Y';
  const sealMid = critical ? 'R' : 'R';
  const sealDark = 'r';
  const rows: string[] = [];

  for (let y = 0; y < 20; y += 1) {
    let line = '';
    for (let x = 0; x < 32; x += 1) {
      // Rounded corners
      if ((y === 0 || y === 19) && (x === 0 || x === 31)) {
        line += '.';
        continue;
      }
      // Sel-out border: warm honey/parchment on top-left, plum ink on bottom-right
      if (y === 0) line += x < 20 ? 'o' : 'E';
      else if (x === 0) line += y < 14 ? 'o' : 'E';
      else if (y === 19) line += 'K';
      else if (x === 31) line += 'W';
      // Wax seal centered at (16, 10)
      else if (
        (x - 16) * (x - 16) + (y - 10) * (y - 10) <= 13
      ) {
        const dx = x - 16;
        const dy = y - 10;
        if (dx * dx + dy * dy >= 10) line += sealDark;
        else if (dx <= -1 && dy <= -1) line += sealHi;
        else if (dx >= 2 || dy >= 2) line += sealDark;
        else line += sealMid;
      }
      // Diagonal envelope flaps
      else if (Math.abs(y - Math.min(x, 31 - x) * 0.62) < 0.7 && y <= 10) {
        line += y < 7 ? 'p' : 'E';
      } else if (y === 1) {
        line += 'S';
      } else if (x === 1) {
        line += 'S';
      } else if (y === 18) {
        line += 'p';
      } else if (x === 30) {
        line += 'p';
      } else if (y > 10 && Math.abs((y - 10) - Math.min(x - 1, 30 - x) * -0.58 + 7.5) < 0.65) {
        line += 'p';
      } else if (y < Math.min(x, 31 - x) * 0.62) {
        // Top flap sunlit
        line += (x + y) % 7 === 0 ? 'P' : 'S';
      } else if (critical && y >= 2 && y <= 3 && x >= 2 && x <= 29) {
        // Crimson airmail stripe accent on CRITICAL dispatches
        line += (x >> 1) % 2 === 0 ? 'R' : 'S';
      } else {
        line += y > 13 ? 'p' : 'P';
      }
    }
    rows.push(line);
  }
  return bakeMatrix(rows);
}

/* -------------------------------------------------------------------------- */
/* 4. Stacked Envelope Edge Slice (32x5) for live queue depth                 */
/* -------------------------------------------------------------------------- */
function bakeEnvelopeSlice(critical: boolean): CachedCanvas {
  const accent = critical ? 'R' : 'B';
  return bakeMatrix([
    'oSSSSSSSSSSSSSSSSSSSSSSSSSSSSSoE',
    `SPPPPPPPPPP${accent}${accent}${accent}${accent}PPPPPPPPPPPPPPpW`,
    'pCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCW'.replace(/C/g, 'p'),
    'oPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPK',
  ]);
}

/* -------------------------------------------------------------------------- */
/* 5. Wooden Oak Inbox / Outbox Tray (68x24)                                  */
/* -------------------------------------------------------------------------- */
function bakeTray(label: 'IN' | 'OUT'): CachedCanvas {
  const canvas = createOffscreen(68, 24);
  const ctx = get2d(canvas);

  // Back slatted panel shadow
  fillBayerRect(ctx, 4, 2, 60, 12, PALETTE.walnut, PALETTE.espresso, 0.45);

  // Left angled oak side wall (lit top-left)
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(2, 2, 2, 20);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(4, 3, 3, 18);
  ctx.fillStyle = PALETTE.oak;
  ctx.fillRect(5, 4, 2, 16);

  // Right oak side wall (in shadow)
  ctx.fillStyle = PALETTE.espresso;
  ctx.fillRect(61, 2, 4, 20);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(65, 2, 1, 20);

  // Front oak lip
  fillBayerRect(ctx, 2, 12, 64, 10, PALETTE.espresso, PALETTE.oak, 0.55);
  // Sunlit top bevel of front lip
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(2, 11, 44, 1);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(46, 11, 19, 1);
  // Grain lines
  ctx.fillStyle = PALETTE.walnut;
  ctx.fillRect(6, 15, 16, 1);
  ctx.fillRect(44, 18, 17, 1);
  ctx.fillRect(8, 19, 12, 1);

  // Recessed thumb notch
  ctx.fillStyle = PALETTE.walnut;
  ctx.fillRect(26, 11, 16, 3);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(27, 12, 14, 2);

  // Bottom shadow contact edge
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(3, 22, 63, 1);

  // Brass label plaque centered on front lip
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(22, 14, 24, 9);
  ctx.fillStyle = PALETTE.brassShadow;
  ctx.fillRect(23, 15, 22, 7);
  ctx.fillStyle = PALETTE.brass;
  ctx.fillRect(23, 15, 21, 6);
  ctx.fillStyle = PALETTE.brassGlint;
  ctx.fillRect(23, 15, 21, 1);
  ctx.fillRect(23, 15, 1, 6);
  // Rivets
  ctx.fillStyle = PALETTE.brassShadow;
  ctx.fillRect(25, 17, 1, 1);
  ctx.fillRect(42, 17, 1, 1);

  const labelX = label === 'IN' ? 31 : 29;
  paintTextBitmap(ctx, label, labelX, 16, PALETTE.ink);

  return canvas;
}

/* -------------------------------------------------------------------------- */
/* 6. Brass Desk Bell (30x26) — Idle & Rung-Pressed                           */
/* -------------------------------------------------------------------------- */
function bakeBrassBell(rung: boolean): CachedCanvas {
  const plungerY = rung ? 2 : 0;
  const rows: string[] = [];

  for (let y = 0; y < 26; y += 1) {
    let line = '';
    for (let x = 0; x < 30; x += 1) {
      // Sparkle rays when rung
      if (
        rung &&
        ((x === 3 && y === 5) ||
          (x === 2 && y === 7) ||
          (x === 26 && y === 4) ||
          (x === 27 && y === 7) ||
          (x === 14 && y === 0))
      ) {
        line += 'G';
        continue;
      }

      // Top plunger button
      if (y === plungerY && x >= 12 && x <= 17) {
        line += x <= 15 ? 'G' : 'B';
        continue;
      }
      if (y === plungerY + 1 && x >= 11 && x <= 18) {
        line += x <= 14 ? 'S' : x <= 16 ? 'G' : 'b';
        continue;
      }
      if (y >= plungerY + 2 && y <= plungerY + 4 && x >= 13 && x <= 16) {
        line += x === 13 ? 'G' : x === 16 ? 'b' : 'B';
        continue;
      }

      // Brass dome (ellipse centered at 15, 17, rx=10, ry=11)
      if (y >= 5 && y <= 17) {
        const dx = (x - 14.5) / 10.5;
        const dy = (y - 17) / 11.5;
        const d = dx * dx + dy * dy;
        if (d <= 1.0) {
          if (d >= 0.85) {
            line += x < 16 ? 'b' : 'K'; // sel-out
          } else if (x >= 8 && x <= 12 && y >= 8 && y <= 14 && dx < -0.15) {
            line += y <= 11 ? 'S' : 'G'; // crisp crescent specular highlight
          } else if (dx < -0.05) {
            line += 'G';
          } else if (dx < 0.4) {
            line += 'B';
          } else {
            line += 'b';
          }
          continue;
        }
      }

      // Rim flare & dark walnut base
      if (y === 18 && x >= 3 && x <= 26) {
        line += x < 15 ? 'G' : x < 21 ? 'B' : 'b';
        continue;
      }
      if (y === 19 && x >= 2 && x <= 27) {
        line += x === 2 ? 'b' : x === 27 ? 'K' : x < 14 ? 'o' : 'E';
        continue;
      }
      if (y >= 20 && y <= 23 && x >= 2 && x <= 27) {
        if (x === 2) line += 'E';
        else if (x === 27) line += 'K';
        else if (y === 23) line += 'K';
        else if (y === 20) line += x < 16 ? 'o' : 'O';
        else line += x < 12 ? 'E' : 'W';
        continue;
      }
      // Subtle grounded contact shadow
      if (y === 24 && x >= 4 && x <= 26) {
        line += 'K';
        continue;
      }

      line += '.';
    }
    rows.push(line);
  }
  return bakeMatrix(rows);
}

/* -------------------------------------------------------------------------- */
/* 7. Turned Wooden Rubber Stamps (24x34) — APPROVE (mint/green) & DENY (red) */
/* -------------------------------------------------------------------------- */
function bakeRubberStamp(variant: 'APPROVED' | 'DENIED'): CachedCanvas {
  const padHi = variant === 'APPROVED' ? 'm' : 'Y';
  const padMid = variant === 'APPROVED' ? 'A' : 'R';
  const padDark = variant === 'APPROVED' ? 'a' : 'r';

  const rows: string[] = [];
  for (let y = 0; y < 34; y += 1) {
    let line = '';
    for (let x = 0; x < 24; x += 1) {
      // Mushroom turned wood handle knob (y: 1..12)
      if (y >= 1 && y <= 12) {
        const dx = (x - 11.5) / 6.5;
        const dy = (y - 6.5) / 5.5;
        const d = dx * dx + dy * dy;
        if (d <= 1.0) {
          if (d >= 0.78) line += x < 12 ? 'E' : 'K';
          else if (x <= 9 && y <= 6) line += 'H';
          else if (x <= 12) line += 'o';
          else if (x <= 15) line += 'O';
          else line += 'E';
          continue;
        }
      }
      // Tapered stem (y: 12..19)
      if (y >= 12 && y <= 19) {
        const halfW = y < 16 ? 3 : 4;
        const dx = x - 11.5;
        if (Math.abs(dx) <= halfW) {
          if (dx === -halfW) line += 'o';
          else if (dx === halfW) line += 'K';
          else if (dx < 0) line += 'H';
          else if (dx < 2) line += 'O';
          else line += 'E';
          continue;
        }
      }
      // Brass ferrule collar (y: 20..22)
      if (y >= 20 && y <= 22 && x >= 6 && x <= 17) {
        if (x === 6) line += 'b';
        else if (x === 17) line += 'K';
        else if (y === 20) line += x < 13 ? 'G' : 'B';
        else line += x < 10 ? 'G' : x < 14 ? 'B' : 'b';
        continue;
      }
      // Wooden stamp mount block (y: 23..27)
      if (y >= 23 && y <= 27 && x >= 2 && x <= 21) {
        if (x === 2) line += 'o';
        else if (x === 21) line += 'K';
        else if (y === 23) line += x < 14 ? 'H' : 'o';
        else if (y === 27) line += 'W';
        else if (x < 10) line += 'o';
        else if (x < 16) line += 'O';
        else line += 'E';
        continue;
      }
      // Colored ink indicator strip + rubber pad (y: 28..32)
      if (y >= 28 && y <= 32 && x >= 2 && x <= 21) {
        if (y === 32) line += x === 2 || x === 21 ? '.' : 'K';
        else if (x === 2) line += padDark;
        else if (x === 21) line += 'K';
        else if (y === 28) line += x < 13 ? padHi : padMid;
        else if (y <= 30) line += x < 8 ? padHi : x < 16 ? padMid : padDark;
        else line += padDark;
        continue;
      }
      line += '.';
    }
    rows.push(line);
  }
  return bakeMatrix(rows);
}

/* -------------------------------------------------------------------------- */
/* 8. Sleepy Windowsill Postal Cat (42x28) — 3 asymmetric frames              */
/*    'inhale' (raised belly), 'exhale' (lower belly), 'alert' (ears perked!) */
/* -------------------------------------------------------------------------- */
function bakePostalCat(pose: 'inhale' | 'exhale' | 'alert'): CachedCanvas {
  const rows: string[] = [];
  const earLift = pose === 'alert' ? 2 : 0;
  const backLift = pose === 'inhale' ? 1 : 0;

  for (let y = 0; y < 28; y += 1) {
    let line = '';
    for (let x = 0; x < 42; x += 1) {
      // Curled sleeping tail wrapping around front-right
      if (y >= 17 && y <= 23 && x >= 29 && x <= 39) {
        const dx = (x - 33) / 6;
        const dy = (y - 20) / 3.5;
        const d = dx * dx + dy * dy;
        if (d <= 1.0 && d >= 0.25) {
          if (x === 38 || y === 23) line += 'K';
          else if (x >= 35 && y <= 20) line += 'S'; // cream tail tip
          else if (y <= 19) line += 'H';
          else line += 'Y';
          continue;
        }
      }

      // Ears (pointed ginger triangles, lifted on CRITICAL alert!)
      const leftEarY = 9 - earLift;
      const rightEarY = 9 - earLift;
      const inLeftEar =
        y >= leftEarY && y <= 14 && x >= 9 && x <= 14 && y - leftEarY >= Math.abs(x - 11.5) * 1.4;
      const inRightEar =
        y >= rightEarY && y <= 14 && x >= 17 && x <= 22 && y - rightEarY >= Math.abs(x - 19.5) * 1.4;

      if (inLeftEar || inRightEar) {
        const isInner =
          (inLeftEar && x >= 11 && x <= 12 && y >= leftEarY + 2) ||
          (inRightEar && x >= 19 && x <= 20 && y >= rightEarY + 2);
        if (isInner) line += pose === 'alert' ? 'S' : 'o';
        else if (x === 9 || x === 17) line += 'H';
        else if (x === 14 || x === 22) line += 'K';
        else line += 'Y';
        continue;
      }

      // Head (round cozy ginger-and-cream head on the left)
      const headDx = (x - 15.5) / 7.5;
      const headDy = (y - (pose === 'alert' ? 14 : 15.5)) / 5.5;
      const headD = headDx * headDx + headDy * headDy;
      if (headD <= 1.0) {
        // Eyes
        const eyeY = pose === 'alert' ? 13 : 15;
        if (pose === 'alert' && y >= eyeY && y <= eyeY + 1 && ((x >= 12 && x <= 13) || (x >= 17 && x <= 18))) {
          line += y === eyeY && (x === 12 || x === 17) ? 'm' : 'K'; // wide alert eyes
          continue;
        }
        if (pose !== 'alert' && y === eyeY && ((x >= 12 && x <= 13) || (x >= 17 && x <= 18))) {
          line += 'K'; // calm sleepy closed eyes
          continue;
        }
        // Tiny nose
        if (y === (pose === 'alert' ? 15 : 17) && x === 15) {
          line += 'R';
          continue;
        }
        // Cream muzzle patch
        if (y >= (pose === 'alert' ? 15 : 16) && x >= 13 && x <= 17 && headD < 0.7) {
          line += 'S';
          continue;
        }
        // Tabby forehead stripes
        if (y <= (pose === 'alert' ? 11 : 12) && (x === 14 || x === 16)) {
          line += 'o';
          continue;
        }
        if (headD >= 0.78) line += headDx < 0 ? 'O' : 'K';
        else if (headDx < -0.15 && headDy < 0) line += 'H';
        else if (headDx > 0.35 || headDy > 0.45) line += 'O';
        else line += 'Y';
        continue;
      }

      // Cozy sleeping/sitting body with breathing lift
      const bodyDx = (x - 24.5) / 11.5;
      const bodyDy = (y - (18.5 - backLift * 0.6)) / (5.5 + backLift * 0.6);
      const bodyD = bodyDx * bodyDx + bodyDy * bodyDy;
      if (bodyD <= 1.0 && y <= 23) {
        if (y === 23) line += 'K';
        else if (bodyD >= 0.84) line += bodyDy < 0 ? 'H' : 'K';
        else if (y <= 16 && (x === 23 || x === 27 || x === 31)) line += 'O'; // tabby stripes
        else if (y <= 16 - backLift) line += 'H';
        else if (bodyDy > 0.35) line += 'O';
        else if (bodyDx < -0.35 && y >= 20) line += 'S'; // tucked cream paws
        else line += 'Y';
        continue;
      }

      // Tiny alert exclamation pixel spark above cat ears on CRITICAL!
      if (pose === 'alert' && x === 25 && (y === 2 || y === 3 || y === 4 || y === 6)) {
        line += y === 6 ? 'G' : 'R';
        continue;
      }

      line += '.';
    }
    rows.push(line);
  }
  return bakeMatrix(rows);
}

/* -------------------------------------------------------------------------- */
/* 9. Vintage Green Banker's Lamp (30x40)                                     */
/* -------------------------------------------------------------------------- */
function bakeBankersLamp(): CachedCanvas {
  const rows: string[] = [];
  for (let y = 0; y < 40; y += 1) {
    let line = '';
    for (let x = 0; x < 30; x += 1) {
      // Emerald glass shade (y: 4..14)
      if (y >= 4 && y <= 14) {
        const half = Math.min(12, 6 + (y - 4) * 0.7);
        const dx = x - 14.5;
        if (Math.abs(dx) <= half) {
          if (y === 4) line += dx < 3 ? 'G' : 'B';
          else if (y === 14) line += dx < 4 ? 'm' : 'G'; // warm glowing rim
          else if (Math.abs(dx) === Math.floor(half)) line += dx < 0 ? 'm' : 'K';
          else if (y >= 7 && y <= 9 && dx >= -7 && dx <= -2) line += 'm'; // glass specular band
          else if (dx < 2) line += 'A';
          else line += 'a';
          continue;
        }
      }
      // Pull chain bead
      if (x === 9 && y >= 15 && y <= 21) {
        line += y === 21 ? 'G' : 'b';
        continue;
      }
      // Brass neck stem
      if (y >= 15 && y <= 31 && x >= 13 && x <= 16) {
        line += x === 13 ? 'G' : x === 16 ? 'b' : 'B';
        continue;
      }
      // Weighted brass base
      if (y >= 32 && y <= 36) {
        const half = 6 + (y - 32);
        const dx = x - 14.5;
        if (Math.abs(dx) <= half) {
          if (y === 36) line += 'K';
          else if (y === 32) line += dx < 2 ? 'G' : 'B';
          else if (dx < -1) line += 'G';
          else if (dx < 3) line += 'B';
          else line += 'b';
          continue;
        }
      }
      line += '.';
    }
    rows.push(line);
  }
  return bakeMatrix(rows);
}

/* -------------------------------------------------------------------------- */
/* 10. Pre-baked Static Sunlit Post-Office Stage (480x270)                    */
/* -------------------------------------------------------------------------- */
function bakeStageBackground(): CachedCanvas {
  const canvas = createOffscreen(STAGE_WIDTH, STAGE_HEIGHT);
  const ctx = get2d(canvas);

  // Upper wall — warm twilight-plum transitioning via Bayer dither into honey-cream plaster
  fillBayerRect(ctx, 0, 0, STAGE_WIDTH, 158, PALETTE.espresso, PALETTE.walnut, 0.35);
  stampBayerOverlay(ctx, 0, 0, STAGE_WIDTH, 158, PALETTE.oak, (px, py) => {
    const sunDist = Math.hypot((px - 105) * 0.65, py - 55);
    return Math.max(0, 1 - sunDist / 260) * 0.92;
  });
  stampBayerOverlay(ctx, 0, 0, STAGE_WIDTH, 158, PALETTE.oakLight, (px, py) => {
    const sunDist = Math.hypot((px - 95) * 0.68, py - 48);
    return Math.max(0, 1 - sunDist / 165) * 0.72;
  });

  // Vintage striped post-office wallpaper dado rail (y=114..158)
  fillBayerRect(ctx, 0, 114, STAGE_WIDTH, 44, PALETTE.walnut, PALETTE.espresso, 0.45);
  for (let x = 0; x < STAGE_WIDTH; x += 24) {
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(x, 116, 1, 42);
    ctx.fillStyle = PALETTE.oak;
    ctx.fillRect(x + 2, 120, 18, 1);
    ctx.fillRect(x + 2, 120, 1, 32);
    ctx.fillStyle = PALETTE.walnut;
    ctx.fillRect(x + 2, 151, 18, 1);
  }
  // Honey wainscoting ledge molding
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(0, 112, 260, 2);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(260, 112, STAGE_WIDTH - 260, 2);
  ctx.fillStyle = PALETTE.espresso;
  ctx.fillRect(0, 114, STAGE_WIDTH, 2);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 116, STAGE_WIDTH, 1);

  // Sunlit Post-Office Window (upper-left wall: x=36..172, y=14..110)
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(34, 12, 140, 100);
  // Warm sunlit sky + Bayer afternoon sun bloom inside panes
  fillBayerRect(ctx, 42, 20, 124, 84, PALETTE.honey, PALETTE.cream, 0.55);
  stampBayerOverlay(ctx, 42, 20, 124, 84, PALETTE.paperLight, (px, py) => {
    const d = Math.hypot((px - 70) * 0.85, py - 34);
    return Math.max(0, 1 - d / 110);
  });
  // Distant warm rooftop silhouette in lower panes
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(42, 82, 34, 22);
  ctx.fillRect(88, 76, 40, 28);
  ctx.fillRect(138, 86, 28, 18);
  ctx.fillStyle = PALETTE.oak;
  ctx.fillRect(94, 72, 10, 4);
  ctx.fillRect(108, 84, 6, 8);
  ctx.fillRect(118, 84, 6, 8);

  // Window mullions & oak outer frame (lit top-left)
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(36, 14, 136, 3);
  ctx.fillRect(36, 14, 4, 96);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(168, 14, 4, 96);
  ctx.fillRect(36, 106, 136, 4);
  // Crossbars
  ctx.fillStyle = PALETTE.oak;
  ctx.fillRect(102, 17, 4, 90);
  ctx.fillRect(39, 58, 130, 4);
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(102, 17, 1, 90);
  ctx.fillRect(39, 58, 130, 1);

  // Wide sunlit oak windowsill (where our postal cat naps!)
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(28, 108, 152, 4);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(28, 112, 152, 4);
  ctx.fillStyle = PALETTE.espresso;
  ctx.fillRect(32, 116, 144, 3);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(34, 119, 140, 2);

  // Brass wall sign plaque ("STAMPBOX") mounted cleanly above pigeonhole sorting rack
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(328, 15, 56, 15);
  ctx.fillStyle = PALETTE.brassShadow;
  ctx.fillRect(329, 16, 54, 13);
  ctx.fillStyle = PALETTE.brass;
  ctx.fillRect(330, 17, 52, 11);
  ctx.fillStyle = PALETTE.brassGlint;
  ctx.fillRect(330, 17, 52, 1);
  ctx.fillRect(330, 17, 1, 10);
  // Corner rivets
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(332, 22, 1, 1);
  ctx.fillRect(379, 22, 1, 1);
  paintTextBitmap(ctx, 'STAMPBOX', 340, 20, PALETTE.ink);

  // Pigeonhole Mail Sorting Rack (right back wall: x=266..446, y=33..108)
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(266, 33, 180, 75);
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(268, 35, 176, 2);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(268, 35, 2, 71);
  ctx.fillStyle = PALETTE.oak;
  ctx.fillRect(270, 37, 172, 67);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const cx = 274 + col * 33;
      const cy = 40 + row * 21;
      fillBayerRect(ctx, cx, cy, 29, 16, PALETTE.ink, PALETTE.walnut, 0.45);
      // Tucked cream envelopes in select pigeonholes
      if ((row + col) % 2 === 0 || (row === 1 && col === 3)) {
        ctx.fillStyle = PALETTE.parchmentShadow;
        ctx.fillRect(cx + 3, cy + 9, 21, 6);
        ctx.fillStyle = PALETTE.cream;
        ctx.fillRect(cx + 3, cy + 7, 20, 6);
        ctx.fillStyle = (row + col) % 3 === 0 ? PALETTE.denied : PALETTE.approved;
        ctx.fillRect(cx + 12, cy + 9, 3, 2);
      }
      // Subtle top divider lip
      ctx.fillStyle = PALETTE.honey;
      ctx.fillRect(cx, cy + 16, 29, 1);
    }
  }

  // Overhead dark walnut ceiling beam so the brass pneumatic tube enters cleanly
  ctx.fillStyle = PALETTE.walnut;
  ctx.fillRect(0, 0, STAGE_WIDTH, 10);
  ctx.fillStyle = PALETTE.espresso;
  ctx.fillRect(0, 10, STAGE_WIDTH, 3);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 13, STAGE_WIDTH, 1);

  // Main Sunlit Oak Countertop (y=158..270)
  // Front edge bevel facing the user
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(0, 158, 310, 3);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(310, 158, STAGE_WIDTH - 310, 3);

  // Plank-based counter surface with subtle top-left sunlight Bayer warm pool
  fillBayerRect(ctx, 0, 161, STAGE_WIDTH, 67, PALETTE.oak, PALETTE.oakLight, 0.25);
  stampBayerOverlay(ctx, 0, 161, STAGE_WIDTH, 67, PALETTE.honey, (px, py) => {
    const sunPool = Math.hypot((px - 150) * 0.48, (py - 188) * 1.15);
    return Math.max(0, 1 - sunPool / 128) * 0.55;
  });
  // Warm green/amber pool beneath banker's lamp on right
  stampBayerOverlay(ctx, 355, 162, 115, 62, PALETTE.brassGlint, (px, py) => {
    const lampDist = Math.hypot((px - 418) * 0.72, (py - 190) * 1.2);
    return Math.max(0, 1 - lampDist / 48) * 0.42;
  });
  // Horizontal oak plank seams & subtle knots
  const plankYs = [174, 190, 208];
  for (const py of plankYs) {
    ctx.fillStyle = PALETTE.espresso;
    ctx.fillRect(0, py, STAGE_WIDTH, 1);
    ctx.fillStyle = PALETTE.oakLight;
    for (let x = 0; x < 290; x += 2) {
      if ((x + py) % 4 === 0) ctx.fillRect(x, py + 1, 1, 1);
    }
  }

  // Green blotter mat centered on the oak desk (where active dispatch & stamps rest)
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(156, 172, 168, 48);
  fillBayerRect(ctx, 158, 174, 164, 44, PALETTE.sageShadow, PALETTE.approved, 0.65);
  // Cream stitched leather corner tabs & sunlit brass trim
  ctx.fillStyle = PALETTE.brass;
  ctx.fillRect(158, 174, 164, 1);
  ctx.fillRect(158, 174, 1, 44);
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(158, 174, 10, 10);
  ctx.fillRect(312, 174, 10, 10);
  ctx.fillRect(158, 208, 10, 10);
  ctx.fillRect(312, 208, 10, 10);
  ctx.fillStyle = PALETTE.approved;
  ctx.fillRect(160, 176, 160, 40);
  stampBayerOverlay(ctx, 160, 176, 160, 40, PALETTE.mint, (px, py) => {
    const d = Math.hypot((px - 196) * 0.65, (py - 186) * 1.4);
    return Math.max(0, 1 - d / 56) * 0.25;
  });

  // Lower counter apron front skirt (y=228..270)
  ctx.fillStyle = PALETTE.honey;
  ctx.fillRect(0, 228, 240, 2);
  ctx.fillStyle = PALETTE.oakLight;
  ctx.fillRect(240, 228, STAGE_WIDTH - 240, 2);
  fillBayerRect(ctx, 0, 230, STAGE_WIDTH, 40, PALETTE.walnut, PALETTE.espresso, 0.5);
  for (let x = 24; x < STAGE_WIDTH; x += 108) {
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(x, 236, 86, 26);
    ctx.fillStyle = PALETTE.espresso;
    ctx.fillRect(x + 2, 238, 82, 22);
    ctx.fillStyle = PALETTE.oak;
    ctx.fillRect(x + 2, 238, 82, 2);
    ctx.fillRect(x + 2, 238, 2, 22);
    // Subtle dark brass drawer pull
    ctx.fillStyle = PALETTE.brassShadow;
    ctx.fillRect(x + 36, 247, 14, 4);
    ctx.fillStyle = PALETTE.brass;
    ctx.fillRect(x + 37, 247, 12, 2);
  }

  // Diagonal top-left Bayer-dithered warm afternoon sunlight shafts
  drawSunShaft(ctx, 48, 22, 46, 214, PALETTE.paperLight, 0.22);
  drawSunShaft(ctx, 114, 28, 30, 198, PALETTE.cream, 0.14);

  // Subtle corner shadow vignette via Bayer pixels (never smooth radial-gradient!)
  stampBayerOverlay(ctx, 0, 0, STAGE_WIDTH, STAGE_HEIGHT, PALETTE.ink, (px, py) => {
    const nx = (px / STAGE_WIDTH - 0.5) * 2;
    const ny = (py / STAGE_HEIGHT - 0.5) * 2;
    const edge = Math.max(0, Math.hypot(nx, ny) - 0.92);
    return edge * 0.48 * bayerThreshold(px + 1, py + 2) + edge * 0.2;
  });

  return canvas;
}

export interface SpriteAtlas {
  background: CachedCanvas;
  tubeMouth: CachedCanvas;
  steamFrames: readonly CachedCanvas[];
  envelopeNormal: CachedCanvas;
  envelopeCritical: CachedCanvas;
  sliceNormal: CachedCanvas;
  sliceCritical: CachedCanvas;
  trayInbox: CachedCanvas;
  trayOutbox: CachedCanvas;
  bellIdle: CachedCanvas;
  bellRung: CachedCanvas;
  stampApprove: CachedCanvas;
  stampDeny: CachedCanvas;
  catInhale: CachedCanvas;
  catExhale: CachedCanvas;
  catAlert: CachedCanvas;
  bankersLamp: CachedCanvas;
}

let cachedAtlas: SpriteAtlas | null = null;

export function getSpriteAtlas(): SpriteAtlas {
  if (cachedAtlas) {
    return cachedAtlas;
  }
  cachedAtlas = {
    background: bakeStageBackground(),
    tubeMouth: bakeTubeMouth(),
    steamFrames: STEAM_FRAMES.map(bakeMatrix),
    envelopeNormal: bakeEnvelope(false),
    envelopeCritical: bakeEnvelope(true),
    sliceNormal: bakeEnvelopeSlice(false),
    sliceCritical: bakeEnvelopeSlice(true),
    trayInbox: bakeTray('IN'),
    trayOutbox: bakeTray('OUT'),
    bellIdle: bakeBrassBell(false),
    bellRung: bakeBrassBell(true),
    stampApprove: bakeRubberStamp('APPROVED'),
    stampDeny: bakeRubberStamp('DENIED'),
    catInhale: bakePostalCat('inhale'),
    catExhale: bakePostalCat('exhale'),
    catAlert: bakePostalCat('alert'),
    bankersLamp: bakeBankersLamp(),
  };
  return cachedAtlas;
}
