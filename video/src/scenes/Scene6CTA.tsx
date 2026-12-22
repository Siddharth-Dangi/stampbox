import React from 'react';
import { Audio } from '@remotion/media';
import {
  AbsoluteFill,
  Easing,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { PALETTE } from '../pixel/palette';
import { FONTS } from '../theme';

export const Scene6CTA: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoScale = interpolate(frame, [0, 16], [0.7, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.spring({ damping: 12, stiffness: 220 }),
  });

  const cmdOpacity = interpolate(frame, [16, 30], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const cmdY = interpolate(frame, [16, 30], ['28px', '0px'], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const cursorOn = Math.floor(frame / 14) % 2 === 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.walnut,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 38,
        padding: 96,
        border: `16px solid ${PALETTE.ink}`,
      }}
    >
      {/* Crisp pixel rubber stamp emblem */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 32,
          scale: logoScale,
        }}
      >
        <svg width={96} height={96} viewBox="0 0 24 24" shapeRendering="crispEdges">
          <rect width="24" height="24" fill={PALETTE.slate} />
          <rect x="8" y="3" width="8" height="3" fill={PALETTE.honey} />
          <rect x="9" y="6" width="6" height="6" fill={PALETTE.oakLight} />
          <rect x="5" y="12" width="14" height="5" fill={PALETTE.oak} />
          <rect x="4" y="17" width="16" height="3" fill={PALETTE.denied} />
          <rect x="5" y="20" width="14" height="2" fill={PALETTE.brassGlint} />
        </svg>
        <span
          style={{
            fontFamily: FONTS.pixel,
            fontSize: 104,
            color: PALETTE.paperLight,
            letterSpacing: '0.06em',
          }}
        >
          STAMPBOX
        </span>
      </div>

      {/* Hero one-liner box */}
      <div
        style={{
          opacity: cmdOpacity,
          translate: `0px ${cmdY}`,
          backgroundColor: PALETTE.ink,
          border: `6px solid ${PALETTE.brassGlint}`,
          boxShadow: `10px 10px 0 0 ${PALETTE.ink}`,
          padding: '28px 56px',
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          fontFamily: FONTS.mono,
          fontSize: 52,
          fontWeight: 600,
          color: PALETTE.brassGlint,
        }}
      >
        <span style={{ color: PALETTE.mint }}>$</span>
        <span>npx stampbox --demo</span>
        <span
          style={{
            display: 'inline-block',
            width: 24,
            height: 52,
            backgroundColor: cursorOn ? PALETTE.brassGlint : 'transparent',
          }}
        />
      </div>

      <div
        style={{
          opacity: cmdOpacity,
          fontFamily: FONTS.sans,
          fontSize: 36,
          fontWeight: 600,
          color: PALETTE.cream,
        }}
      >
        100% Local · Zero API Keys · MIT Open Source
      </div>

      <div
        style={{
          opacity: cmdOpacity,
          fontFamily: FONTS.mono,
          fontSize: 28,
          color: PALETTE.honey,
          backgroundColor: PALETTE.espresso,
          border: `4px solid ${PALETTE.ink}`,
          padding: '12px 28px',
        }}
      >
        github.com/Siddharth-Dangi/stampbox
      </div>

      <Sequence from={6} durationInFrames={Math.ceil(1.0 * fps)}>
        <Audio src={staticFile('sfx/brass-bell.wav')} volume={0.65} />
      </Sequence>
    </AbsoluteFill>
  );
};
