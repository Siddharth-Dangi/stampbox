/**
 * Procedural WebAudio SFX engine for StampBox.
 * - Zero external audio assets.
 * - Calls audioCtx.resume() synchronously on user gesture.
 * - Uses gain.setTargetAtTime() for all attacks/releases to guarantee zero clicks.
 */
class StampBoxAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtor();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private ensureReady(): AudioContext | null {
    if (this.muted) {
      return null;
    }
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Brass pneumatic tube air swoosh when a new dispatch envelope shoots in.
   */
  public playTubeSwoosh(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) {
      return;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1650, now + 0.11);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.34);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.setTargetAtTime(0.16, now, 0.025);
    gain.gain.setTargetAtTime(0.0001, now + 0.16, 0.075);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + 0.42);
  }

  /**
   * Aged brass post-office service bell chime (fundamental + bright metallic overtones).
   */
  public playBrassBell(): void {
    const ctx = this.ensureReady();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const partials: ReadonlyArray<{ freq: number; peak: number; decay: number }> = [
      { freq: 1318.5, peak: 0.13, decay: 0.24 }, // E6
      { freq: 2637.0, peak: 0.06, decay: 0.16 },
      { freq: 3982.0, peak: 0.032, decay: 0.09 },
      { freq: 5274.0, peak: 0.015, decay: 0.06 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.setTargetAtTime(p.peak, now, 0.004);
      gain.gain.setTargetAtTime(0.0001, now + 0.015, p.decay);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.1);
    }
  }

  /**
   * Heavy wooden rubber-stamp ink thud on oak countertop.
   * Approved feels crisp & woody; Denied drops slightly lower & firmer.
   */
  public playStampThud(variant: 'APPROVED' | 'DENIED'): void {
    const ctx = this.ensureReady();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const baseFreq = variant === 'APPROVED' ? 148 : 112;

    // Low wooden desk thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.09);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.setTargetAtTime(0.28, now, 0.003);
    oscGain.gain.setTargetAtTime(0.0001, now + 0.02, 0.045);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    // Crisp rubber-pad slap noise burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(variant === 'APPROVED' ? 920 : 680, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.setTargetAtTime(0.14, now, 0.002);
      nGain.gain.setTargetAtTime(0.0001, now + 0.012, 0.022);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.14);
    }
  }
}

export const soundEngine = new StampBoxAudio();
