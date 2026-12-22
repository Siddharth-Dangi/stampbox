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
import { BOX_PAPER, BOX_WOOD, FONTS } from '../theme';

export const Scene3LoopDeny: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const stampFrame = 104;
  const cardSlideX = interpolate(frame, [0, 18], ['80px', '0px'], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const stampVisible = frame >= stampFrame;
  const stampScale = interpolate(frame, [stampFrame, stampFrame + 7], [2.2, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.spring({ damping: 12, stiffness: 320, mass: 0.7 }),
  });

  const denyBtnPressed = frame >= stampFrame - 4 && frame < stampFrame + 14;
  const cardShake =
    frame >= stampFrame + 4 && frame < stampFrame + 10
      ? frame % 2 === 0
        ? '6px 5px'
        : '-5px -4px'
      : '0px 0px';

  const countdownSec = Math.max(152, 179 - Math.floor(frame / 10));
  const mm = String(Math.floor(countdownSec / 60)).padStart(2, '0');
  const ss = String(countdownSec % 60).padStart(2, '0');

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.slate,
        padding: '64px 72px',
        justifyContent: 'center',
      }}
    >
      {/* Step headline */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 28,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <span
            style={{
              fontFamily: FONTS.pixel,
              fontSize: 24,
              color: PALETTE.ink,
              backgroundColor: PALETTE.brassGlint,
              border: `4px solid ${PALETTE.ink}`,
              padding: '8px 16px',
            }}
          >
            01
          </span>
          <span
            style={{
              fontFamily: FONTS.pixel,
              fontSize: 36,
              color: PALETTE.paperLight,
              letterSpacing: '0.04em',
            }}
          >
            INSPECT &amp; SLAM DENIED
          </span>
        </div>
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: 24,
            color: PALETTE.mint,
          }}
        >
          127.0.0.1:4242 · FAIL-CLOSED
        </span>
      </div>

      {/* Live Two-Zone Desk Layout */}
      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: 36,
        }}
      >
        {/* Left: Living 480x270 Post-Office Stage at crisp 2x? Fit 864px width */}
        <div style={{ ...BOX_WOOD, padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <PostOfficeStage
            frame={frame}
            fps={fps}
            scale={1.8}
            pendingCount={stampVisible ? 1 : 2}
            outboxCount={stampVisible ? 2 : 1}
            hasCritical={true}
            demoRunning={true}
            arrivalFrame={8}
            arrivalCritical={true}
            stampFrame={stampFrame - 6}
            stampVariant="DENIED"
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              backgroundColor: PALETTE.slate,
              border: `3px solid ${PALETTE.ink}`,
              padding: '12px 18px',
              fontFamily: FONTS.pixel,
              fontSize: 18,
              color: PALETTE.cream,
            }}
          >
            <span
              style={{
                width: 16,
                height: 16,
                backgroundColor: PALETTE.amber,
                border: `2px solid ${PALETTE.ink}`,
                display: 'inline-block',
              }}
            />
            <span>DEMO STREAM</span>
            <span style={{ color: PALETTE.slateBorder }}>|</span>
            <span>IN: {stampVisible ? 1 : 2}</span>
            <span style={{ color: PALETTE.slateBorder }}>|</span>
            <span>OUT: {stampVisible ? 2 : 1}</span>
          </div>
          {/* Keyboard callout */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: '16px 20px',
              backgroundColor: PALETTE.walnut,
              border: `4px solid ${PALETTE.ink}`,
              fontFamily: FONTS.pixel,
              fontSize: 18,
              color: PALETTE.cream,
            }}
          >
            <span>
              <span style={{ color: PALETTE.brassGlint }}>[A]</span> APPROVE
            </span>
            <span>
              <span style={{ color: PALETTE.brassGlint }}>[D]</span> DENY
            </span>
            <span>
              <span style={{ color: PALETTE.brassGlint }}>[SPACE]</span> DIFF
            </span>
          </div>
        </div>

        {/* Right: Cream Parchment Dispatch Card */}
        <div
          style={{
            ...BOX_PAPER,
            flex: 1,
            padding: 36,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
            translate: `${cardSlideX} ${cardShake}`,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: `4px solid ${PALETTE.parchmentShadow}`,
              paddingBottom: 18,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span style={{ fontFamily: FONTS.sans, fontSize: 34, fontWeight: 700 }}>
                Claude Code
              </span>
              <span
                style={{
                  fontFamily: FONTS.pixel,
                  fontSize: 16,
                  backgroundColor: PALETTE.slate,
                  color: PALETTE.paperLight,
                  padding: '8px 12px',
                  border: `3px solid ${PALETTE.ink}`,
                }}
              >
                HOOK
              </span>
              <span
                style={{
                  fontFamily: FONTS.pixel,
                  fontSize: 16,
                  backgroundColor: PALETTE.denied,
                  color: PALETTE.paperLight,
                  padding: '8px 12px',
                  border: `3px solid ${PALETTE.ink}`,
                }}
              >
                CRITICAL
              </span>
            </div>
            <div
              style={{
                fontFamily: FONTS.pixel,
                fontSize: 24,
                backgroundColor: PALETTE.walnut,
                color: PALETTE.brassGlint,
                padding: '10px 16px',
                border: `3px solid ${PALETTE.ink}`,
              }}
            >
              {mm}:{ss}
            </div>
          </div>

          <div
            style={{
              fontFamily: FONTS.sans,
              fontSize: 30,
              fontWeight: 600,
              lineHeight: 1.35,
            }}
          >
            Force-push rebased release commits to protected branch origin/main
          </div>

          {/* Payload Diff Box */}
          <div
            style={{
              border: `4px solid ${PALETTE.ink}`,
              backgroundColor: PALETTE.slate,
              padding: 24,
              fontFamily: FONTS.mono,
              fontSize: 24,
              lineHeight: 1.5,
              color: PALETTE.paperLight,
            }}
          >
            <div style={{ color: PALETTE.brassGlint, marginBottom: 8, fontFamily: FONTS.pixel, fontSize: 16 }}>
              [-] PAYLOAD DIFF
            </div>
            <div>{`{`}</div>
            <div>
              {`  "command": `}
              <span style={{ color: PALETTE.amber }}>&quot;git push --force-with-lease origin main&quot;</span>,
            </div>
            <div>{`  "commits_overwritten": 3,`}</div>
            <div>{`  "diff": "4 files, +182 / -94 lines"`}</div>
            <div>{`}`}</div>
          </div>

          <div style={{ fontFamily: FONTS.mono, fontSize: 20, color: PALETTE.walnut }}>
            SHA-256: 2a81e5177f7f40b748e4896bbd…c4826638
          </div>

          {/* Rubber Stamp Action Buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: 'auto' }}>
            <div
              style={{
                backgroundColor: PALETTE.approved,
                color: PALETTE.paperLight,
                border: `5px solid ${PALETTE.ink}`,
                boxShadow: `inset 4px 4px 0 0 ${PALETTE.mint}, 6px 6px 0 0 ${PALETTE.ink}`,
                padding: '20px 24px',
                textAlign: 'center',
                fontFamily: FONTS.pixel,
                fontSize: 26,
              }}
            >
              APPROVE [A]
            </div>
            <div
              style={{
                backgroundColor: PALETTE.denied,
                color: PALETTE.paperLight,
                border: `5px solid ${PALETTE.ink}`,
                boxShadow: denyBtnPressed
                  ? `inset 4px 4px 0 0 ${PALETTE.oxblood}, 2px 2px 0 0 ${PALETTE.ink}`
                  : `inset 4px 4px 0 0 ${PALETTE.amber}, 6px 6px 0 0 ${PALETTE.ink}`,
                translate: denyBtnPressed ? '0px 4px' : '0px 0px',
                padding: '20px 24px',
                textAlign: 'center',
                fontFamily: FONTS.pixel,
                fontSize: 26,
              }}
            >
              DENY [D]
            </div>
          </div>

          {/* Slammed Vermilion Ink Mark */}
          {stampVisible && (
            <div
              style={{
                position: 'absolute',
                top: '44%',
                left: '50%',
                translate: '-50% -50%',
                rotate: '-8deg',
                scale: stampScale,
                fontFamily: FONTS.pixel,
                fontSize: 72,
                color: PALETTE.denied,
                border: `10px solid ${PALETTE.denied}`,
                backgroundColor: PALETTE.cream,
                padding: '20px 36px',
                boxShadow: `8px 8px 0 0 ${PALETTE.ink}`,
                letterSpacing: '0.08em',
              }}
            >
              DENIED
            </div>
          )}
        </div>
      </div>

      {/* Synced SFX */}
      <Sequence from={8} durationInFrames={Math.ceil(0.5 * fps)}>
        <Audio src={staticFile('sfx/tube-swoosh.wav')} volume={0.6} />
      </Sequence>
      <Sequence from={20} durationInFrames={Math.ceil(1.0 * fps)}>
        <Audio src={staticFile('sfx/brass-bell.wav')} volume={0.55} />
      </Sequence>
      <Sequence from={stampFrame} durationInFrames={Math.ceil(0.4 * fps)}>
        <Audio src={staticFile('sfx/stamp-denied.wav')} volume={0.95} />
      </Sequence>
    </AbsoluteFill>
  );
};
