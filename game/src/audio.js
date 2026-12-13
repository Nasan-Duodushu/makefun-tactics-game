// Synthesised WebAudio: harbour bell, bowstring, splash, shove thud.
// No audio files, no network — everything is an oscillator or filtered noise.
let ctx = null;
export function ensureAudio() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'sine', gain = 0.12, slide = 0) {
  const c = ensureAudio(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), c.currentTime + dur);
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + dur);
}
function noise(dur, gain = 0.1, freq = 900) {
  const c = ensureAudio(); if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination); src.start();
}
export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  move: () => noise(0.12, 0.05, 600),
  hit: () => { noise(0.16, 0.16, 1400); tone(150, 0.16, 'square', 0.07, -70); },
  miss: () => noise(0.14, 0.06, 2400),
  splash: () => { noise(0.45, 0.18, 700); tone(220, 0.3, 'sine', 0.06, -140); },
  heal: () => { tone(523, 0.18, 'sine', 0.08); setTimeout(() => tone(784, 0.24, 'sine', 0.08), 90); },
  bell: () => { tone(392, 0.9, 'sine', 0.14); tone(587, 0.7, 'sine', 0.06); },
  tide: () => noise(0.8, 0.07, 400),
  win: () => [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.1), i * 130)),
  lose: () => [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.1), i * 170)),
};
