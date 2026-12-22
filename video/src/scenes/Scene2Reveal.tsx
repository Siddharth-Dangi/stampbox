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
import { PostOfficeStage } from '../components/PostOfficeStage';
import { PALETTE } from '../pixel/palette';
import { BOX_WOOD, FONTS } from '../theme';

export const Scene2Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const stageScale = interpolate(frame, [0, 22], [0.88, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.spring({ damping: 16, stiffness: 180 }),
  });

  const stageOpacity = interpolate(frame, [0, 10], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const badgeY = interpolate(frame, [16, 36], ['40px', '0px'], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const badgeOpacity = interpolate(frame, [16, 30], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.slate,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 32,
        paddingBottom: 164,
      }}
    >
      {/* Hero sunlit pixel post-office at exact 3x integer scale (1440x810) — zero mixels! */}
      <div
        style={{
          ...BOX_WOOD,
          padding: 14,
          opacity: stageOpacity,
          scale: stageScale,
        }}
      >
        <PostOfficeStage
          frame={frame}
          fps={fps}
          scale={3}
          pendingCount={2}
          outboxCount={1}
          hasCritical={frame >= 26}
          demoRunning={true}
          arrivalFrame={14}
          arrivalCritical={true}
        />
      </div>

      {/* Crisp bottom title banner sitting cleanly below the desk drawers */}
      <div
        style={{
          position: 'absolute',
          bottom: 36,
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          backgroundColor: PALETTE.walnut,
          border: `6px solid ${PALETTE.ink}`,
          boxShadow: `10px 10px 0 0 ${PALETTE.ink}`,
          padding: '16px 40px',
          opacity: badgeOpacity,
          translate: `0px ${badgeY}`,
        }}
      >
        <span
          style={{
            fontFamily: FONTS.pixel,
            fontSize: 56,
            color: PALETTE.brassGlint,
            letterSpacing: '0.06em',
          }}
        >
          STAMPBOX
        </span>
        <span
          style={{
            width: 4,
            height: 44,
            backgroundColor: PALETTE.slateBorder,
          }}
        />
        <span
          style={{
            fontFamily: FONTS.sans,
            fontSize: 36,
            fontWeight: 600,
            color: PALETTE.paperLight,
          }}
        >
          Your pixel post-office approval desk
        </span>
      </div>

      <Sequence from={14} durationInFrames={Math.ceil(0.5 * fps)}>
        <Audio src={staticFile('sfx/tube-swoosh.wav')} volume={0.65} />
      </Sequence>
      <Sequence from={24} durationInFrames={Math.ceil(1.0 * fps)}>
        <Audio src={staticFile('sfx/brass-bell.wav')} volume={0.6} />
      </Sequence>
    </AbsoluteFill>
  );
};
