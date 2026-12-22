import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SAMPLE_RATE = 44100;
const OUT_DIR = join(process.cwd(), 'public', 'sfx');
mkdirSync(OUT_DIR, { recursive: true });

function writeWav(filename, samples) {
  const numSamples = samples.length;
  const buffer = Buffer.alloc(44 + numSamples * 2);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples * 2, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  writeFileSync(join(OUT_DIR, filename), buffer);
}

// Deterministic pseudo-random noise
let seed = 4219;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 0xffffffff) * 2 - 1;
}

// 1. Pneumatic tube air swoosh
{
  const dur = 0.45;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = t / dur;
    const freq = u < 0.35 ? 420 + (1650 - 420) * (u / 0.35) : 1650 * Math.pow(240 / 1650, (u - 0.35) / 0.65);
    const omega = (2 * Math.PI * freq) / SAMPLE_RATE;
    const q = 0.28;
    const noise = rand();
    y1 += omega * (noise - y1 - q * y2);
    y2 += omega * y1;
    const env = Math.sin(Math.min(1, u) * Math.PI) * Math.pow(1 - u, 0.45);
    out[i] = y1 * env * 0.42;
  }
  writeWav('tube-swoosh.wav', out);
}

// 2. Vintage brass service bell chime (E6 + metallic overtones)
{
  const dur = 1.05;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const partials = [
    { f: 1318.5, a: 0.34, d: 3.4 },
    { f: 2637.0, a: 0.16, d: 5.5 },
    { f: 3982.0, a: 0.08, d: 9.0 },
    { f: 5274.0, a: 0.04, d: 13.0 },
  ];
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.004);
    let sample = 0;
    for (const p of partials) {
      sample += Math.sin(2 * Math.PI * p.f * t) * p.a * Math.exp(-t * p.d);
    }
    out[i] = sample * attack * 0.72;
  }
  writeWav('brass-bell.wav', out);
}

// 3. Heavy rubber stamp ink thud helper
function makeStamp(filename, baseFreq, addChime) {
  const dur = 0.32;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const pitch = baseFreq * Math.exp(-t * 14) + 42;
    const thud = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 18) * 0.72;
    lp = lp * 0.84 + rand() * 0.16;
    const slap = lp * Math.exp(-t * 42) * 0.55;
    const chime = addChime ? Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 14) * 0.12 : 0;
    const attack = Math.min(1, t / 0.002);
    out[i] = (thud + slap + chime) * attack * 0.85;
  }
  writeWav(filename, out);
}
makeStamp('stamp-denied.wav', 112, false);
makeStamp('stamp-approved.wav', 148, true);

// 4. Mechanical key tick
{
  const dur = 0.045;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    lp = lp * 0.55 + rand() * 0.45;
    const env = Math.exp(-t * 95);
    out[i] = (lp * 0.55 + Math.sin(2 * Math.PI * 520 * t) * 0.2) * env;
  }
  writeWav('key-tick.wav', out);
}

// 5. Crisp warm transition pop
{
  const dur = 0.18;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 22);
    const freq = 260 + 240 * Math.min(1, t / 0.06);
    out[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.3;
  }
  writeWav('scene-pop.wav', out);
}

console.log('Generated 6 procedural WAV SFX files in video/public/sfx/');
