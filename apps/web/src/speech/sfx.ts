/** Sound effects, synthesised with the Web Audio API (no audio files). */
import { effectiveVolume } from './settings';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

function tone(
  freq: number,
  startIn: number,
  length: number,
  type: OscillatorType,
  peak: number,
): void {
  const ac = audio();
  const volume = effectiveVolume();
  if (!ac || volume === 0) return;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const t0 = ac.currentTime + startIn;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(peak * volume, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.05);
}

export const sfx = {
  correct(): void {
    tone(660, 0, 0.22, 'sine', 0.22);
    tone(880, 0.11, 0.25, 'sine', 0.22);
    tone(1320, 0.22, 0.45, 'sine', 0.18);
  },
  wrong(): void {
    tone(220, 0, 0.3, 'triangle', 0.22);
    tone(174, 0.14, 0.4, 'triangle', 0.2);
  },
  click(): void {
    tone(520, 0, 0.08, 'sine', 0.12);
  },
  /** A soft sweep for scene changes. */
  whoosh(): void {
    const ac = audio();
    const volume = effectiveVolume();
    if (!ac || volume === 0) return;
    const length = 0.7;
    const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * length), ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(300, ac.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2600, ac.currentTime + length);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    gain.gain.linearRampToValueAtTime(0.16 * volume, ac.currentTime + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + length);
    source.connect(filter).connect(gain).connect(ac.destination);
    source.start();
  },
  fanfare(): void {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.5, 'triangle', 0.2));
  },
};
