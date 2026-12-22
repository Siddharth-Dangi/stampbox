/**
 * StampBox Master Indexed Palette — STRICT 20 Hue-Shifted Colors (Section 6.1).
 *
 * Rules:
 * - ZERO pure #000000 or #FFFFFF anywhere in canvas sprites or UI chrome.
 * - Single light source from top-left (~35 deg).
 * - Shadows hue-shift cooler toward plum/slate; highlights hue-shift warmer toward honey/cream.
 */
export const PALETTE = {
  ink: '#1E1624',            // 01 Deep Plum Ink (darkest outline & text)
  walnut: '#33232D',         // 02 Dark Walnut Shadow
  espresso: '#4E3538',       // 03 Warm Espresso Wood
  oak: '#785246',            // 04 Mid Oak Counter
  oakLight: '#A9785C',       // 05 Sunlit Oak Highlight
  honey: '#D4A67A',          // 06 Pale Honey Trim
  parchmentShadow: '#CFC2A8',// 07 Deep Parchment Shadow
  cream: '#F3EBDC',          // 08 Warm Cream Paper
  paperLight: '#FBF7EE',     // 09 Sunlit Paper Highlight
  brassShadow: '#7B5B2E',    // 10 Brass Shadow
  brass: '#B98C42',          // 11 Antique Brass Midtone
  brassGlint: '#E8C96F',     // 12 Polished Brass Glint
  slate: '#262335',          // 13 Twilight Slate
  slateBorder: '#48445E',    // 14 Muted Slate Border
  sageShadow: '#1D4E3E',     // 15 Soft Sage Shadow (Approved dark)
  approved: '#2F7D57',       // 16 Forest Stamp Green (Approved primary)
  mint: '#68B886',           // 17 Mint Highlight (Approved glint)
  oxblood: '#6B212A',        // 18 Oxblood Shadow (Denied dark)
  denied: '#B9383E',         // 19 Vermilion Stamp Red (Denied primary)
  amber: '#D9822B',          // 20 Amber Warning / High-Risk Accent
} as const;

export type PaletteKey = keyof typeof PALETTE;
export type PaletteHex = (typeof PALETTE)[PaletteKey];

export const PALETTE_HEX_LIST: readonly PaletteHex[] = Object.values(PALETTE);

/**
 * Single-character ASCII map for readable indexed-palette sprite matrices.
 * '.' is transparent.
 */
export const SPRITE_COLOR_MAP: Record<string, PaletteHex> = {
  K: PALETTE.ink,
  W: PALETTE.walnut,
  E: PALETTE.espresso,
  O: PALETTE.oak,
  o: PALETTE.oakLight,
  H: PALETTE.honey,
  p: PALETTE.parchmentShadow,
  P: PALETTE.cream,
  S: PALETTE.paperLight,
  b: PALETTE.brassShadow,
  B: PALETTE.brass,
  G: PALETTE.brassGlint,
  T: PALETTE.slate,
  M: PALETTE.slateBorder,
  a: PALETTE.sageShadow,
  A: PALETTE.approved,
  m: PALETTE.mint,
  r: PALETTE.oxblood,
  R: PALETTE.denied,
  Y: PALETTE.amber,
};
