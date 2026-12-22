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
import { BOX_PAPER, FONTS } from '../theme';

const INTEGRATIONS = [
  {
    badge: 'MCP',
    badgeBg: PALETTE.approved,
    title: 'MCP Tool Server',
    cmd: 'stampbox mcp',
    desc: 'Claude Desktop, Cursor, Codex & OpenClaw. Clean stdio request_approval tool.',
    delay: 6,
  },
  {
    badge: 'HOOK',
    badgeBg: PALETTE.amber,
    title: 'Claude Code Hook',
    cmd: 'stampbox hook --print',
    desc: 'Never silently edits ~/.claude/settings.json. Fail-closed hook bridge.',
    delay: 18,
  },
  {
    badge: 'REST',
    badgeBg: PALETTE.brass,
    title: 'Webhook / Python',
    cmd: 'POST /api/v1/requests',
    desc: 'Works with LangGraph, CrewAI, n8n, or any HTTP agent using /wait.',
    delay: 30,
  },
];

const SECURITY_BADGES = [
  '127.0.0.1 LOOPBACK ONLY',
  'ORIGIN + HOST CHECKS',
  'FAIL-CLOSED TIMEOUTS',
  'HASH-CHAINED SQLITE',
];

export const Scene5Integrations: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.slate,
        padding: '72px 88px',
        justifyContent: 'center',
        gap: 44,
      }}
    >
      <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={{
            fontFamily: FONTS.pixel,
            fontSize: 54,
            color: PALETTE.paperLight,
            letterSpacing: '0.04em',
          }}
        >
          PLUG INTO ANY AGENT
        </div>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 34,
            color: PALETTE.honey,
            fontWeight: 500,
          }}
        >
          One local desk. Zero cloud SaaS. Zero API keys.
        </div>
      </div>

      {/* 3 Stepped Pixel Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 32 }}>
        {INTEGRATIONS.map((item) => {
          const y = interpolate(frame, [item.delay, item.delay + 18], ['50px', '0px'], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.spring({ damping: 14, stiffness: 200 }),
          });
          const opacity = interpolate(frame, [item.delay, item.delay + 10], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return (
            <div
              key={item.badge}
              style={{
                ...BOX_PAPER,
                padding: 36,
                display: 'flex',
                flexDirection: 'column',
                gap: 20,
                opacity,
                translate: `0px ${y}`,
              }}
            >
              <span
                style={{
                  alignSelf: 'flex-start',
                  fontFamily: FONTS.pixel,
                  fontSize: 20,
                  backgroundColor: item.badgeBg,
                  color: item.badge === 'MCP' ? PALETTE.paperLight : PALETTE.ink,
                  border: `4px solid ${PALETTE.ink}`,
                  padding: '8px 16px',
                }}
              >
                {item.badge}
              </span>
              <div style={{ fontFamily: FONTS.sans, fontSize: 34, fontWeight: 700 }}>
                {item.title}
              </div>
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 24,
                  backgroundColor: PALETTE.slate,
                  color: PALETTE.brassGlint,
                  border: `3px solid ${PALETTE.ink}`,
                  padding: '12px 16px',
                }}
              >
                {item.cmd}
              </div>
              <div
                style={{
                  fontFamily: FONTS.sans,
                  fontSize: 26,
                  lineHeight: 1.45,
                  color: PALETTE.walnut,
                }}
              >
                {item.desc}
              </div>
            </div>
          );
        })}
      </div>

      {/* Security Trust Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 20,
        }}
      >
        {SECURITY_BADGES.map((label, i) => {
          const delay = 44 + i * 6;
          const opacity = interpolate(frame, [delay, delay + 10], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return (
            <div
              key={label}
              style={{
                backgroundColor: PALETTE.sageShadow,
                color: PALETTE.mint,
                border: `4px solid ${PALETTE.ink}`,
                boxShadow: `4px 4px 0 0 ${PALETTE.ink}`,
                padding: '16px 14px',
                textAlign: 'center',
                fontFamily: FONTS.pixel,
                fontSize: 16,
                letterSpacing: '0.03em',
                opacity,
              }}
            >
              {label}
            </div>
          );
        })}
      </div>

      {INTEGRATIONS.map((item) => (
        <Sequence key={item.badge} from={item.delay} durationInFrames={Math.ceil(0.22 * fps)}>
          <Audio src={staticFile('sfx/scene-pop.wav')} volume={0.35} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
