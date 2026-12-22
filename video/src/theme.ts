import { loadFont as loadSilkscreen } from '@remotion/google-fonts/Silkscreen';
import { loadFont as loadIbmPlexSans } from '@remotion/google-fonts/IBMPlexSans';
import { loadFont as loadIbmPlexMono } from '@remotion/google-fonts/IBMPlexMono';
import { PALETTE } from './pixel/palette';

export const silkscreen = loadSilkscreen('normal', { weights: ['400', '700'], subsets: ['latin'] });
export const ibmPlexSans = loadIbmPlexSans('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin'],
});
export const ibmPlexMono = loadIbmPlexMono('normal', {
  weights: ['400', '500', '600'],
  subsets: ['latin'],
});

export const FONTS = {
  pixel: silkscreen.fontFamily,
  sans: ibmPlexSans.fontFamily,
  mono: ibmPlexMono.fontFamily,
};

export const BOX_PAPER: React.CSSProperties = {
  backgroundColor: PALETTE.cream,
  color: PALETTE.ink,
  border: `5px solid ${PALETTE.ink}`,
  boxShadow: `inset 4px 4px 0 0 ${PALETTE.paperLight}, inset -4px -4px 0 0 ${PALETTE.parchmentShadow}, 8px 8px 0 0 ${PALETTE.ink}`,
};

export const BOX_WOOD: React.CSSProperties = {
  backgroundColor: PALETTE.espresso,
  color: PALETTE.cream,
  border: `5px solid ${PALETTE.ink}`,
  boxShadow: `inset 4px 4px 0 0 ${PALETTE.oakLight}, inset -4px -4px 0 0 ${PALETTE.walnut}, 8px 8px 0 0 ${PALETTE.ink}`,
};

export const BOX_SLATE: React.CSSProperties = {
  backgroundColor: PALETTE.walnut,
  color: PALETTE.cream,
  border: `5px solid ${PALETTE.ink}`,
  boxShadow: `inset 3px 3px 0 0 ${PALETTE.slateBorder}, inset -3px -3px 0 0 ${PALETTE.ink}, 8px 8px 0 0 ${PALETTE.ink}`,
};
