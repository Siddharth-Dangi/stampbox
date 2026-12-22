import React, { useEffect, useRef } from 'react';
import { PALETTE } from '../pixel/palette';
import { STAGE_HEIGHT, STAGE_WIDTH, getSpriteAtlas } from '../pixel/sprites';

export interface PostOfficeStageProps {
  /** Frame number relative to this stage animation timeline. */
  frame: number;
  fps: number;
  pendingCount?: number;
  outboxCount?: number;
  hasCritical?: boolean;
  demoRunning?: boolean;
  /** Frame at which pneumatic tube arrival begins (null = none). */
  arrivalFrame?: number | null;
  arrivalCritical?: boolean;
  /** Frame at which rubber stamp hovers then slams down (null = none). */
  stampFrame?: number | null;
  stampVariant?: 'APPROVED' | 'DENIED';
  /** Integer pixel display scale (e.g. 2 = 960x540, 3 = 1440x810). */
  scale?: number;
  style?: React.CSSProperties;
}

const TUBE_X = 204;
const TUBE_Y = 0;
const CAT_X = 82;
const CAT_Y = 84;
const TRAY_IN_X = 56;
const TRAY_IN_Y = 186;
const TRAY_OUT_X = 350;
const TRAY_OUT_Y = 186;
const BELL_X = 290;
const BELL_Y = 148;
const LAMP_X = 414;
const LAMP_Y = 128;
const BLOTTER_ENV_X = 224;
const BLOTTER_ENV_Y = 184;
const STAMP_APPROVE_REST_X = 166;
const STAMP_DENY_REST_X = 286;
const STAMP_REST_Y = 166;

/**
 * Fully deterministic Remotion frame-driven wrapper around StampBox's
 * handcrafted 480x270 indexed-palette pixel post-office canvas.
 */
export const PostOfficeStage: React.FC<PostOfficeStageProps> = ({
  frame,
  fps,
  pendingCount = 2,
  outboxCount = 1,
  hasCritical = true,
  demoRunning = true,
  arrivalFrame = null,
  arrivalCritical = true,
  stampFrame = null,
  stampVariant = 'DENIED',
  scale = 2,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const atlas = getSpriteAtlas();
    ctx.imageSmoothingEnabled = false;

    const ms = (frame / fps) * 1000;
    const arrivalDt = arrivalFrame !== null ? ((frame - arrivalFrame) / fps) * 1000 : -1;
    const stampDt = stampFrame !== null ? ((frame - stampFrame) / fps) * 1000 : -1;

    // 2-frame desk micro-shake on stamp impact
    let shakeX = 0;
    let shakeY = 0;
    if (stampDt >= 180 && stampDt < 280) {
      shakeX = stampDt < 230 ? 2 : -1;
      shakeY = stampDt < 230 ? 2 : 1;
    }

    ctx.save();
    ctx.fillStyle = PALETTE.walnut;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.translate(Math.round(shakeX), Math.round(shakeY));

    // 1. Pre-baked static sunlit post-office background + 4x4 Bayer shafts
    ctx.drawImage(atlas.background as CanvasImageSource, 0, 0);

    // 2. Windowsill postal cat — asymmetric breathing hold (or perked ears on CRITICAL)
    const cycleMs = ms % 1050;
    const catSprite = hasCritical
      ? atlas.catAlert
      : cycleMs >= 900 && cycleMs < 1000
        ? atlas.catInhale
        : atlas.catExhale;
    ctx.drawImage(catSprite as CanvasImageSource, CAT_X, CAT_Y);

    // 3. Green banker's lamp
    ctx.drawImage(atlas.bankersLamp as CanvasImageSource, LAMP_X, LAMP_Y);

    // 4. Brass pneumatic tube
    ctx.drawImage(atlas.tubeMouth as CanvasImageSource, TUBE_X, TUBE_Y);

    // 5. Status LED
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(250, 26, 7, 7);
    ctx.fillStyle = PALETTE.brassShadow;
    ctx.fillRect(251, 27, 5, 5);
    ctx.fillStyle = demoRunning ? PALETTE.amber : PALETTE.mint;
    ctx.fillRect(252, 28, 3, 3);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fillRect(252, 28, 1, 1);

    // 6. Brass desk bell (vibrates during tube arrival chime!)
    const isRinging = arrivalDt >= 220 && arrivalDt < 680;
    const bellVibX = isRinging && Math.floor(arrivalDt / 45) % 2 === 0 ? 1 : 0;
    ctx.drawImage(
      (isRinging ? atlas.bellRung : atlas.bellIdle) as CanvasImageSource,
      BELL_X + bellVibX,
      BELL_Y
    );

    // 7. Wooden Inbox tray + live stack
    const visibleIn = Math.min(pendingCount, 6);
    for (let i = 0; i < visibleIn; i += 1) {
      const slice =
        i === visibleIn - 1 && hasCritical ? atlas.sliceCritical : atlas.sliceNormal;
      ctx.drawImage(slice as CanvasImageSource, TRAY_IN_X + 18, TRAY_IN_Y + 4 - i * 3);
    }
    ctx.drawImage(atlas.trayInbox as CanvasImageSource, TRAY_IN_X, TRAY_IN_Y);

    // 8. Wooden Outbox tray + stamped stack
    const visibleOut = Math.min(outboxCount, 6);
    for (let i = 0; i < visibleOut; i += 1) {
      ctx.drawImage(atlas.sliceNormal as CanvasImageSource, TRAY_OUT_X + 18, TRAY_OUT_Y + 4 - i * 3);
    }
    ctx.drawImage(atlas.trayOutbox as CanvasImageSource, TRAY_OUT_X, TRAY_OUT_Y);

    // 9. Active blotter envelope + stamp ink mark + slide to OUT tray
    let envX = BLOTTER_ENV_X;
    let envY = BLOTTER_ENV_Y;
    let showEnv = pendingCount > 0;
    let inkOverlay: 'APPROVED' | 'DENIED' | null = null;

    if (stampDt >= 0 && stampDt < 780) {
      showEnv = true;
      if (stampDt >= 200) {
        inkOverlay = stampVariant;
      }
      if (stampDt >= 380) {
        const slideT = Math.min(1, (stampDt - 380) / 360);
        const eased = slideT * slideT;
        envX = BLOTTER_ENV_X + (TRAY_OUT_X + 18 - BLOTTER_ENV_X) * eased;
        envY = BLOTTER_ENV_Y - Math.sin(slideT * Math.PI) * 14;
      }
    }

    if (showEnv) {
      const envSprite = hasCritical ? atlas.envelopeCritical : atlas.envelopeNormal;
      ctx.drawImage(envSprite as CanvasImageSource, Math.round(envX), Math.round(envY));
      if (inkOverlay) {
        ctx.fillStyle = inkOverlay === 'APPROVED' ? PALETTE.approved : PALETTE.denied;
        ctx.fillRect(Math.round(envX + 6), Math.round(envY + 5), 20, 9);
        ctx.fillStyle = PALETTE.cream;
        ctx.fillRect(Math.round(envX + 8), Math.round(envY + 7), 16, 5);
        ctx.fillStyle = inkOverlay === 'APPROVED' ? PALETTE.sageShadow : PALETTE.oxblood;
        ctx.fillRect(Math.round(envX + 9), Math.round(envY + 8), 14, 3);
      }
    }

    // 10. Pneumatic tube steam puff + arriving envelope drop
    if (arrivalDt >= 0 && arrivalDt < 560) {
      const steamIdx = Math.min(2, Math.floor(arrivalDt / 130));
      ctx.drawImage(atlas.steamFrames[steamIdx] as CanvasImageSource, TUBE_X + 11, 48);

      const envT = Math.min(1, arrivalDt / 380);
      const eased = 1 - Math.pow(1 - envT, 2);
      const dropX =
        TUBE_X + 4 - (TUBE_X + 4 - (TRAY_IN_X + 18)) * Math.max(0, (envT - 0.35) / 0.65);
      const dropY = 42 + (TRAY_IN_Y - 10 - 42) * eased;
      ctx.drawImage(
        (arrivalCritical ? atlas.envelopeCritical : atlas.envelopeNormal) as CanvasImageSource,
        Math.round(dropX),
        Math.round(dropY)
      );
    }

    // 11. Wooden APPROVE & DENY rubber stamps (hover -> slam -> lift back)
    let appX = STAMP_APPROVE_REST_X;
    let appY = STAMP_REST_Y;
    let denX = STAMP_DENY_REST_X;
    let denY = STAMP_REST_Y;

    if (stampDt >= -240 && stampDt < 520) {
      const isApp = stampVariant === 'APPROVED';
      let sx = BLOTTER_ENV_X + 4;
      let sy = BLOTTER_ENV_Y - 30;
      if (stampDt < 0) {
        // Hover glide over envelope
        const t = Math.max(0, Math.min(1, (stampDt + 240) / 240));
        const eased = 1 - Math.pow(1 - t, 3);
        const startX = isApp ? STAMP_APPROVE_REST_X : STAMP_DENY_REST_X;
        sx = startX + (BLOTTER_ENV_X + 4 - startX) * eased;
        sy = STAMP_REST_Y + (BLOTTER_ENV_Y - 34 - STAMP_REST_Y) * eased;
      } else if (stampDt < 190) {
        const t = stampDt / 190;
        sy = BLOTTER_ENV_Y - 34 + t * t * 24;
      } else if (stampDt < 310) {
        sy = BLOTTER_ENV_Y - 10;
      } else {
        const t = Math.min(1, (stampDt - 310) / 210);
        const endX = isApp ? STAMP_APPROVE_REST_X : STAMP_DENY_REST_X;
        sx = BLOTTER_ENV_X + 4 + (endX - (BLOTTER_ENV_X + 4)) * t;
        sy = BLOTTER_ENV_Y - 10 + (STAMP_REST_Y - (BLOTTER_ENV_Y - 10)) * t;
      }
      if (isApp) {
        appX = sx;
        appY = sy;
      } else {
        denX = sx;
        denY = sy;
      }
    }

    ctx.drawImage(atlas.stampApprove as CanvasImageSource, Math.round(appX), Math.round(appY));
    ctx.drawImage(atlas.stampDeny as CanvasImageSource, Math.round(denX), Math.round(denY));

    ctx.restore();
  }, [
    frame,
    fps,
    pendingCount,
    outboxCount,
    hasCritical,
    demoRunning,
    arrivalFrame,
    arrivalCritical,
    stampFrame,
    stampVariant,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={STAGE_WIDTH}
      height={STAGE_HEIGHT}
      style={{
        width: STAGE_WIDTH * scale,
        height: STAGE_HEIGHT * scale,
        imageRendering: 'pixelated',
        display: 'block',
        border: `4px solid ${PALETTE.ink}`,
        ...style,
      }}
    />
  );
};
