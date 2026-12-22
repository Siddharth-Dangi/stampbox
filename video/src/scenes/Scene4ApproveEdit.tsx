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
import { BOX_PAPER, BOX_SLATE, FONTS } from '../theme';

export const Scene4ApproveEdit: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const editFrame = 30;
  const stampFrame = 82;
  const isEdited = frame >= editFrame;
  const stampVisible = frame >= stampFrame;

  const stampScale = interpolate(frame, [stampFrame, stampFrame + 7], [2.2, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.spring({ damping: 12, stiffness: 320, mass: 0.7 }),
  });

  const highlightPulse = interpolate(frame, [editFrame, editFrame + 18], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const cardShake =
    frame >= stampFrame + 4 && frame < stampFrame + 10
      ? frame % 2 === 0
        ? '6px 5px'
        : '-5px -4px'
      : '0px 0px';

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.slate,
        padding: '64px 96px',
        justifyContent: 'center',
      }}
    >
      {/* Header */}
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
              backgroundColor: PALETTE.mint,
              border: `4px solid ${PALETTE.ink}`,
              padding: '8px 16px',
            }}
          >
            02
          </span>
          <span
            style={{
              fontFamily: FONTS.pixel,
              fontSize: 36,
              color: PALETTE.paperLight,
              letterSpacing: '0.04em',
            }}
          >
            EDIT ARGS &amp; RE-HASH
          </span>
        </div>
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: 24,
            color: PALETTE.brassGlint,
          }}
        >
          ARGUMENT-BOUND SHA-256
        </span>
      </div>

      {/* Main Split Card */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.25fr 0.75fr',
          gap: 36,
          alignItems: 'stretch',
        }}
      >
        {/* Editable Dispatch Card */}
        <div
          style={{
            ...BOX_PAPER,
            padding: 40,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
            translate: cardShake,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <span style={{ fontFamily: FONTS.sans, fontSize: 36, fontWeight: 700 }}>
                Mail Agent
              </span>
              <span
                style={{
                  fontFamily: FONTS.pixel,
                  fontSize: 16,
                  backgroundColor: PALETTE.amber,
                  color: PALETTE.ink,
                  padding: '8px 12px',
                  border: `3px solid ${PALETTE.ink}`,
                }}
              >
                MEDIUM
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                backgroundColor: PALETTE.slate,
                color: PALETTE.paperLight,
                padding: '10px 16px',
                border: `3px solid ${PALETTE.ink}`,
                fontFamily: FONTS.pixel,
                fontSize: 16,
              }}
            >
              <span
                style={{
                  width: 22,
                  height: 22,
                  backgroundColor: isEdited ? PALETTE.approved : PALETTE.ink,
                  border: `3px solid ${PALETTE.mint}`,
                  display: 'inline-block',
                }}
              />
              <span>EDIT ARGS [E]</span>
            </div>
          </div>

          <div style={{ fontFamily: FONTS.sans, fontSize: 30, fontWeight: 600 }}>
            Send Q4 investor update email to 42 recipients
          </div>

          <div
            style={{
              backgroundColor: PALETTE.slate,
              border: `4px solid ${isEdited ? PALETTE.mint : PALETTE.ink}`,
              padding: 28,
              fontFamily: FONTS.mono,
              fontSize: 26,
              lineHeight: 1.55,
              color: PALETTE.paperLight,
            }}
          >
            <div>{`{`}</div>
            <div>{`  "to_count": 42,`}</div>
            <div>{`  "list": "investors@list.acme.dev",`}</div>
            <div
              style={{
                backgroundColor: isEdited && highlightPulse > 0.05 ? PALETTE.sageShadow : 'transparent',
                padding: '2px 8px',
                margin: '0 -8px',
              }}
            >
              {`  "subject": `}
              <span style={{ color: isEdited ? PALETTE.mint : PALETTE.denied }}>
                {isEdited ? '"StampBox Q4 Update — Approved"' : '"URGENT: Ship Draft Now!!!"'}
              </span>
            </div>
            <div>{`}`}</div>
          </div>

          <div style={{ fontFamily: FONTS.mono, fontSize: 22, color: PALETTE.walnut }}>
            {isEdited ? (
              <span>
                <strong style={{ color: PALETTE.approved }}>NEW HASH:</strong>{' '}
                9c4e18b2d0a35f71…e441029a
              </span>
            ) : (
              <span>ORIG HASH: bf816ec486735dac…5071fb7a</span>
            )}
          </div>

          {stampVisible && (
            <div
              style={{
                position: 'absolute',
                top: '45%',
                left: '50%',
                translate: '-50% -50%',
                rotate: '-6deg',
                scale: stampScale,
                fontFamily: FONTS.pixel,
                fontSize: 68,
                color: PALETTE.approved,
                border: `10px solid ${PALETTE.approved}`,
                backgroundColor: PALETTE.cream,
                padding: '20px 36px',
                boxShadow: `8px 8px 0 0 ${PALETTE.ink}`,
                letterSpacing: '0.06em',
              }}
            >
              APPROVED
            </div>
          )}
        </div>

        {/* Right: Audit Ledger Proof Panel */}
        <div
          style={{
            ...BOX_SLATE,
            padding: 36,
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
          }}
        >
          <div style={{ fontFamily: FONTS.pixel, fontSize: 24, color: PALETTE.brassGlint }}>
            AUDIT LEDGER
          </div>

          <div
            style={{
              backgroundColor: PALETTE.ink,
              border: `4px solid ${PALETTE.slateBorder}`,
              padding: 20,
              fontFamily: FONTS.mono,
              fontSize: 20,
              lineHeight: 1.55,
              color: PALETTE.cream,
            }}
          >
            <div style={{ color: PALETTE.amber }}>#41 PENDING</div>
            <div>hash: bf816ec4…</div>
            <div style={{ height: 14 }} />
            <div style={{ color: stampVisible ? PALETTE.mint : PALETTE.slateBorder }}>
              {stampVisible ? '#42 APPROVED (EDITED)' : '#42 WAITING…'}
            </div>
            <div>{stampVisible ? 'prev: 33180964…' : 'prev: —'}</div>
            <div>{stampVisible ? 'hash: 9c4e18b2…' : 'hash: —'}</div>
          </div>

          <div
            style={{
              marginTop: 'auto',
              backgroundColor: stampVisible ? PALETTE.approved : PALETTE.espresso,
              color: PALETTE.paperLight,
              border: `4px solid ${PALETTE.ink}`,
              padding: '18px 24px',
              textAlign: 'center',
              fontFamily: FONTS.pixel,
              fontSize: 22,
            }}
          >
            {stampVisible ? 'CHAIN INTACT' : 'APPEND-ONLY SQLITE'}
          </div>
        </div>
      </div>

      <Sequence from={editFrame} durationInFrames={Math.ceil(0.1 * fps)}>
        <Audio src={staticFile('sfx/key-tick.wav')} volume={0.5} />
      </Sequence>
      <Sequence from={stampFrame} durationInFrames={Math.ceil(0.45 * fps)}>
        <Audio src={staticFile('sfx/stamp-approved.wav')} volume={0.95} />
      </Sequence>
    </AbsoluteFill>
  );
};
