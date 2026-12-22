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
import { BOX_SLATE, FONTS } from '../theme';

const TERMINAL_LINES = [
  { text: '$ claude: git push --force origin main', risk: 'CRITICAL', start: 8 },
  { text: '  Allow risky tool call? [Y/n] Y', risk: 'BLIND', start: 22 },
  { text: '$ deploy: ALTER TABLE invoices DROP COLUMN legacy_tax;', risk: 'CRITICAL', start: 34 },
  { text: '  Allow risky tool call? [Y/n] Y', risk: 'BLIND', start: 46 },
  { text: '$ stripe: POST /v1/refunds amount=24000', risk: 'CRITICAL', start: 56 },
  { text: '  --dangerously-skip-permissions', risk: 'BLIND', start: 66 },
];

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slamStart = 68;
  const slamScale = interpolate(frame, [slamStart, slamStart + 9], [1.9, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.spring({ damping: 14, stiffness: 260, mass: 0.8 }),
  });
  const slamOpacity = interpolate(frame, [slamStart, slamStart + 4], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const termDim = interpolate(frame, [slamStart, slamStart + 10], [1, 0.25], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const shakeOffset =
    frame >= slamStart + 6 && frame < slamStart + 12
      ? frame % 2 === 0
        ? '8px -6px'
        : '-6px 5px'
      : '0px 0px';

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.slate,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 96,
        translate: shakeOffset,
      }}
    >
      {/* Subtle stepped border frame */}
      <div
        style={{
          ...BOX_SLATE,
          width: 1520,
          padding: 48,
          backgroundColor: PALETTE.ink,
          opacity: termDim,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: `4px solid ${PALETTE.slateBorder}`,
            paddingBottom: 18,
          }}
        >
          <span
            style={{
              fontFamily: FONTS.pixel,
              fontSize: 24,
              color: PALETTE.amber,
              letterSpacing: '0.06em',
            }}
          >
            AUTONOMOUS AGENT TERMINAL
          </span>
          <span
            style={{
              fontFamily: FONTS.pixel,
              fontSize: 20,
              color: PALETTE.paperLight,
              backgroundColor: PALETTE.denied,
              padding: '8px 16px',
              border: `3px solid ${PALETTE.ink}`,
            }}
          >
            APPROVAL FATIGUE
          </span>
        </div>

        {TERMINAL_LINES.map((line, i) => {
          const visible = frame >= line.start;
          const lineOpacity = interpolate(frame, [line.start, line.start + 4], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return (
            <div
              key={i}
              style={{
                opacity: visible ? lineOpacity : 0,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontFamily: FONTS.mono,
                fontSize: 34,
                fontWeight: 500,
                color: line.risk === 'CRITICAL' ? PALETTE.cream : PALETTE.denied,
                padding: '6px 0',
              }}
            >
              <span>{line.text}</span>
              {line.risk === 'BLIND' && (
                <span
                  style={{
                    fontFamily: FONTS.pixel,
                    fontSize: 18,
                    color: PALETTE.brassGlint,
                    marginLeft: 24,
                  }}
                >
                  !
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Giant kinetic punchline */}
      <div
        style={{
          position: 'absolute',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 28,
          opacity: slamOpacity,
          scale: slamScale,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.pixel,
            fontSize: 96,
            lineHeight: 1.08,
            color: PALETTE.paperLight,
            backgroundColor: PALETTE.denied,
            border: `8px solid ${PALETTE.ink}`,
            boxShadow: `12px 12px 0 0 ${PALETTE.ink}`,
            padding: '32px 56px',
            textAlign: 'center',
            letterSpacing: '0.04em',
            rotate: '-2deg',
          }}
        >
          STOP MASHING Y.
        </div>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 40,
            fontWeight: 600,
            color: PALETTE.cream,
            backgroundColor: PALETTE.walnut,
            border: `4px solid ${PALETTE.ink}`,
            padding: '12px 32px',
          }}
        >
          Autonomous agents shouldn&apos;t bypass human review.
        </div>
      </div>

      {/* Subtle key ticks + heavy impact thud */}
      {TERMINAL_LINES.map((line, i) => (
        <Sequence key={i} from={line.start} durationInFrames={Math.ceil(0.1 * fps)}>
          <Audio src={staticFile('sfx/key-tick.wav')} volume={0.35} />
        </Sequence>
      ))}
      <Sequence from={slamStart + 4} durationInFrames={Math.ceil(0.4 * fps)}>
        <Audio src={staticFile('sfx/stamp-denied.wav')} volume={0.75} />
      </Sequence>
    </AbsoluteFill>
  );
};
