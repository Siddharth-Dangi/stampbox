import { useEffect, useRef, type FC, type MouseEvent } from 'react';
import { soundEngine } from '../pixel/audio';
import { PALETTE } from '../pixel/palette';
import { STAGE_HEIGHT, STAGE_WIDTH, getSpriteAtlas } from '../pixel/sprites';

export interface StampAnimationCue {
  id: number;
  variant: 'APPROVED' | 'DENIED';
}

export interface ArrivalAnimationCue {
  id: number;
  critical: boolean;
}

interface PostOfficeCanvasProps {
  pendingCount: number;
  outboxCount: number;
  hasCritical: boolean;
  connectionStatus: 'connecting' | 'live' | 'offline' | 'auth_error';
  demoRunning: boolean;
  stillMotion: boolean;
  soundEnabled: boolean;
  hoverStamp: 'APPROVED' | 'DENIED' | null;
  arrivalCue: ArrivalAnimationCue | null;
  stampCue: StampAnimationCue | null;
  onBellClick: () => void;
}

// Logical desk coordinates on the 480x270 stage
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

export const PostOfficeCanvas: FC<PostOfficeCanvasProps> = ({
  pendingCount,
  outboxCount,
  hasCritical,
  connectionStatus,
  demoRunning,
  stillMotion,
  soundEnabled,
  hoverStamp,
  arrivalCue,
  stampCue,
  onBellClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    pendingCount,
    outboxCount,
    hasCritical,
    connectionStatus,
    demoRunning,
    stillMotion,
    soundEnabled,
    hoverStamp,
  });

  stateRef.current = {
    pendingCount,
    outboxCount,
    hasCritical,
    connectionStatus,
    demoRunning,
    stillMotion,
    soundEnabled,
    hoverStamp,
  };

  // Animation timelines stored in refs to avoid React re-renders per frame
  const animRef = useRef<{
    arrivalStart: number | null;
    arrivalCritical: boolean;
    stampStart: number | null;
    stampVariant: 'APPROVED' | 'DENIED';
    bellRingUntil: number;
    lastArrivalId: number;
    lastStampId: number;
    catPhase: number;
    catNextSwitch: number;
    dirty: boolean;
  }>({
    arrivalStart: null,
    arrivalCritical: false,
    stampStart: null,
    stampVariant: 'APPROVED',
    bellRingUntil: 0,
    lastArrivalId: -1,
    lastStampId: -1,
    catPhase: 0,
    catNextSwitch: 0,
    dirty: true,
  });

  useEffect(() => {
    if (arrivalCue && arrivalCue.id !== animRef.current.lastArrivalId) {
      animRef.current.lastArrivalId = arrivalCue.id;
      const now = performance.now();
      animRef.current.arrivalStart = now;
      animRef.current.arrivalCritical = arrivalCue.critical;
      animRef.current.bellRingUntil = now + 480;
      animRef.current.dirty = true;
      if (soundEnabled && !stillMotion) {
        soundEngine.playTubeSwoosh();
        window.setTimeout(() => soundEngine.playBrassBell(), 240);
      }
    }
  }, [arrivalCue, soundEnabled, stillMotion]);

  useEffect(() => {
    if (stampCue && stampCue.id !== animRef.current.lastStampId) {
      animRef.current.lastStampId = stampCue.id;
      animRef.current.stampStart = performance.now();
      animRef.current.stampVariant = stampCue.variant;
      animRef.current.dirty = true;
    }
  }, [stampCue]);

  useEffect(() => {
    animRef.current.dirty = true;
  }, [pendingCount, outboxCount, hasCritical, connectionStatus, demoRunning, stillMotion, hoverStamp]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = frameRef.current;
    if (!canvas || !container) {
      return;
    }

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      return;
    }

    const atlas = getSpriteAtlas();

    const applyResizeDiscipline = () => {
      // Clamp HiDPI awareness to <= 2 and keep intrinsic resolution locked to 480x270
      const _dpr = Math.min(window.devicePixelRatio || 1, 2);
      void _dpr;
      if (canvas.width !== STAGE_WIDTH || canvas.height !== STAGE_HEIGHT) {
        canvas.width = STAGE_WIDTH;
        canvas.height = STAGE_HEIGHT;
      }
      ctx.imageSmoothingEnabled = false;

      // Clean integer multiple scaling whenever viewport permits
      const availableW = container.clientWidth;
      if (availableW >= STAGE_WIDTH * 2) {
        const mult = Math.floor(availableW / STAGE_WIDTH);
        const targetW = STAGE_WIDTH * Math.min(mult, 2);
        canvas.style.width = `${targetW}px`;
        canvas.style.height = `${STAGE_HEIGHT * Math.min(mult, 2)}px`;
      } else if (availableW >= STAGE_WIDTH) {
        canvas.style.width = `${STAGE_WIDTH}px`;
        canvas.style.height = `${STAGE_HEIGHT}px`;
      } else {
        canvas.style.width = '100%';
        canvas.style.height = 'auto';
      }
      animRef.current.dirty = true;
    };

    applyResizeDiscipline();
    window.addEventListener('resize', applyResizeDiscipline);

    const drawScene = (now: number) => {
      const s = stateRef.current;
      const a = animRef.current;
      const reduced = s.stillMotion;

      ctx.imageSmoothingEnabled = false;

      // 2-frame desk micro-shake during rubber stamp impact
      let shakeX = 0;
      let shakeY = 0;
      if (!reduced && a.stampStart !== null) {
        const dt = now - a.stampStart;
        if (dt >= 140 && dt < 230) {
          shakeX = dt < 185 ? 2 : -1;
          shakeY = dt < 185 ? 2 : 1;
        }
      }

      ctx.save();
      ctx.translate(Math.round(shakeX), Math.round(shakeY));

      // 1. Pre-baked static sunlit post-office desk + Bayer light shafts
      ctx.drawImage(atlas.background as CanvasImageSource, 0, 0);

      // 2. Windowsill postal cat — asymmetric breathing hold (100ms peak inhale, 50ms exhale drop)
      let catSprite = atlas.catExhale;
      if (s.hasCritical) {
        catSprite = atlas.catAlert;
      } else if (!reduced) {
        if (now >= a.catNextSwitch) {
          a.catPhase = (a.catPhase + 1) % 3;
          // 0: calm exhale rest (900ms), 1: peak inhale hold (100ms), 2: exhale drop (50ms)
          const durations = [900, 100, 50];
          a.catNextSwitch = now + durations[a.catPhase]!;
        }
        catSprite = a.catPhase === 1 ? atlas.catInhale : atlas.catExhale;
      }
      ctx.drawImage(catSprite as CanvasImageSource, Math.round(CAT_X), Math.round(CAT_Y));

      // 3. Vintage green banker's lamp on back-right corner
      ctx.drawImage(atlas.bankersLamp as CanvasImageSource, Math.round(LAMP_X), Math.round(LAMP_Y));

      // 4. Brass pneumatic dispatch tube mounted overhead
      ctx.drawImage(atlas.tubeMouth as CanvasImageSource, Math.round(TUBE_X), Math.round(TUBE_Y));

      // 5. Connection status LED bezel mounted on right of brass tube
      const ledX = 250;
      const ledY = 26;
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(ledX, ledY, 7, 7);
      ctx.fillStyle = PALETTE.brassShadow;
      ctx.fillRect(ledX + 1, ledY + 1, 5, 5);
      const ledColor =
        s.connectionStatus === 'offline' || s.connectionStatus === 'auth_error'
          ? PALETTE.denied
          : s.demoRunning
            ? PALETTE.amber
            : PALETTE.mint;
      ctx.fillStyle = ledColor;
      ctx.fillRect(ledX + 2, ledY + 2, 3, 3);
      ctx.fillStyle = PALETTE.paperLight;
      ctx.fillRect(ledX + 2, ledY + 2, 1, 1);

      // 6. Brass desk bell (with 2-frame vibration when rung)
      const isRinging = !reduced && now < a.bellRingUntil;
      const bellVibX = isRinging && Math.floor(now / 45) % 2 === 0 ? 1 : 0;
      ctx.drawImage(
        (isRinging ? atlas.bellRung : atlas.bellIdle) as CanvasImageSource,
        Math.round(BELL_X + bellVibX),
        Math.round(BELL_Y)
      );

      // 7. Wooden Inbox tray + live stacked envelope queue depth
      const visibleIn = Math.min(s.pendingCount, 6);
      for (let i = 0; i < visibleIn; i += 1) {
        const slice =
          i === visibleIn - 1 && s.hasCritical ? atlas.sliceCritical : atlas.sliceNormal;
        ctx.drawImage(slice as CanvasImageSource, Math.round(TRAY_IN_X + 18), Math.round(TRAY_IN_Y + 4 - i * 3));
      }
      ctx.drawImage(atlas.trayInbox as CanvasImageSource, Math.round(TRAY_IN_X), Math.round(TRAY_IN_Y));

      // 8. Wooden Outbox tray + stamped history stack
      const visibleOut = Math.min(s.outboxCount, 6);
      for (let i = 0; i < visibleOut; i += 1) {
        ctx.drawImage(
          atlas.sliceNormal as CanvasImageSource,
          Math.round(TRAY_OUT_X + 18),
          Math.round(TRAY_OUT_Y + 4 - i * 3)
        );
      }
      ctx.drawImage(atlas.trayOutbox as CanvasImageSource, Math.round(TRAY_OUT_X), Math.round(TRAY_OUT_Y));

      // 9. Active wax-sealed envelope on the green blotter (if pending) + stamp slide-out
      let activeEnvX = BLOTTER_ENV_X;
      let activeEnvY = BLOTTER_ENV_Y;
      let showActiveEnv = s.pendingCount > 0;
      let inkOverlay: 'APPROVED' | 'DENIED' | null = null;

      if (!reduced && a.stampStart !== null) {
        const dt = now - a.stampStart;
        if (dt < 620) {
          showActiveEnv = true;
          if (dt >= 150) {
            inkOverlay = a.stampVariant;
          }
          if (dt >= 300) {
            const slideT = Math.min(1, (dt - 300) / 300);
            const eased = slideT * slideT;
            activeEnvX = BLOTTER_ENV_X + (TRAY_OUT_X + 18 - BLOTTER_ENV_X) * eased;
            activeEnvY = BLOTTER_ENV_Y - Math.sin(slideT * Math.PI) * 14;
          }
        } else {
          a.stampStart = null;
        }
      }

      if (showActiveEnv) {
        const envSprite = s.hasCritical ? atlas.envelopeCritical : atlas.envelopeNormal;
        ctx.drawImage(envSprite as CanvasImageSource, Math.round(activeEnvX), Math.round(activeEnvY));
        if (inkOverlay) {
          // Crisp pixel ink mark stamped onto envelope before sliding to Outbox
          ctx.fillStyle = inkOverlay === 'APPROVED' ? PALETTE.approved : PALETTE.denied;
          ctx.fillRect(Math.round(activeEnvX + 6), Math.round(activeEnvY + 5), 20, 9);
          ctx.fillStyle = PALETTE.cream;
          ctx.fillRect(Math.round(activeEnvX + 8), Math.round(activeEnvY + 7), 16, 5);
          ctx.fillStyle = inkOverlay === 'APPROVED' ? PALETTE.sageShadow : PALETTE.oxblood;
          ctx.fillRect(Math.round(activeEnvX + 9), Math.round(activeEnvY + 8), 14, 3);
        }
      }

      // 10. Pneumatic tube steam puffs & arriving envelope drop
      if (!reduced && a.arrivalStart !== null) {
        const dt = now - a.arrivalStart;
        if (dt < 540) {
          const steamIdx = Math.min(2, Math.floor(dt / 120));
          const steam = atlas.steamFrames[steamIdx]!;
          ctx.drawImage(steam as CanvasImageSource, Math.round(TUBE_X + 11), Math.round(48));

          const envT = Math.min(1, dt / 360);
          const eased = 1 - Math.pow(1 - envT, 2);
          const dropX = TUBE_X + 4 - (TUBE_X + 4 - (TRAY_IN_X + 18)) * Math.max(0, (envT - 0.35) / 0.65);
          const dropY = 42 + (TRAY_IN_Y - 10 - 42) * eased;
          const arrivingEnv = a.arrivalCritical ? atlas.envelopeCritical : atlas.envelopeNormal;
          ctx.drawImage(arrivingEnv as CanvasImageSource, Math.round(dropX), Math.round(dropY));
        } else {
          a.arrivalStart = null;
        }
      }

      // 11. Wooden APPROVE & DENY rubber stamps (hover lifts over card; click slams!)
      let appX = STAMP_APPROVE_REST_X;
      let appY = STAMP_REST_Y;
      let denX = STAMP_DENY_REST_X;
      let denY = STAMP_REST_Y;

      if (s.hoverStamp === 'APPROVED' && !reduced) {
        appX = BLOTTER_ENV_X + 4;
        appY = BLOTTER_ENV_Y - 26;
      } else if (s.hoverStamp === 'DENIED' && !reduced) {
        denX = BLOTTER_ENV_X + 4;
        denY = BLOTTER_ENV_Y - 26;
      }

      if (!reduced && a.stampStart !== null) {
        const dt = now - a.stampStart;
        const isApp = a.stampVariant === 'APPROVED';
        const slamProgress =
          dt < 140
            ? dt / 140
            : dt < 260
              ? 1
              : Math.max(0, 1 - (dt - 260) / 220);
        const sx = BLOTTER_ENV_X + 4;
        const sy = BLOTTER_ENV_Y - 34 + slamProgress * 22;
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
    };

    let rafId: number | null = null;
    let lastDraw = 0;

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }

      const s = stateRef.current;
      const a = animRef.current;
      const isAnimating =
        !s.stillMotion &&
        (a.arrivalStart !== null || a.stampStart !== null || now < a.bellRingUntil);

      // Strict FPS throttle: <= 24 FPS active, ~5 FPS idle
      const minInterval = isAnimating ? 42 : 180;
      if (a.dirty || (!s.stillMotion && now - lastDraw >= minInterval)) {
        a.dirty = false;
        lastDraw = now;
        drawScene(now);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId === null && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        animRef.current.dirty = true;
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    drawScene(performance.now());
    startLoop();

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', applyResizeDiscipline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const handleCanvasClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * STAGE_WIDTH;
    const py = ((event.clientY - rect.top) / rect.height) * STAGE_HEIGHT;

    // Clickable brass desk bell hitbox
    if (px >= BELL_X - 4 && px <= BELL_X + 34 && py >= BELL_Y - 4 && py <= BELL_Y + 30) {
      soundEngine.unlock();
      animRef.current.bellRingUntil = performance.now() + 420;
      animRef.current.dirty = true;
      onBellClick();
    }
  };

  return (
    <div ref={frameRef} className="stage-shell">
      <div className="stage-frame pixel-panel-wood">
        <canvas
          ref={canvasRef}
          width={STAGE_WIDTH}
          height={STAGE_HEIGHT}
          className="stage-canvas"
          onClick={handleCanvasClick}
          aria-label="Sunlit pixel post-office dispatch desk stage. Click the brass bell to test chime or toggle sound."
        />
        <div className="stage-status-strip">
          <span
            className={`status-led ${
              connectionStatus === 'offline' || connectionStatus === 'auth_error'
                ? 'led-offline'
                : demoRunning
                  ? 'led-demo'
                  : 'led-live'
            }`}
            aria-hidden="true"
          />
          <span className="pixel-label-sm">
            {connectionStatus === 'offline'
              ? 'OFFLINE'
              : connectionStatus === 'auth_error'
                ? 'TOKEN ERR'
                : demoRunning
                  ? 'DEMO STREAM'
                  : 'LIVE DESK'}
          </span>
          <span className="stage-divider">|</span>
          <span className="pixel-label-sm">IN: {pendingCount}</span>
          <span className="stage-divider">|</span>
          <span className="pixel-label-sm">OUT: {outboxCount}</span>
        </div>
      </div>
    </div>
  );
};
