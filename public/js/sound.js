// Synthesized casino sounds — no audio files needed.
let ctx = null;
let muted = false;
try { muted = localStorage.getItem('tp-muted') === '1'; } catch { /* storage unavailable */ }

export const isMuted = () => muted;
export function setMuted(v) {
  muted = v;
  try { localStorage.setItem('tp-muted', v ? '1' : '0'); } catch { /* ignore */ }
}

/** Call from a user gesture so browsers allow audio. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx?.state === 'suspended') ctx.resume();
}

function tone(freq, { dur = 0.12, type = 'sine', vol = 0.2, at = 0, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ dur = 0.08, vol = 0.25, at = 0, freq = 2500, q = 1 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

export const sfx = {
  deal: (at = 0) => noise({ dur: 0.07, vol: 0.35, freq: 3200, q: 0.8, at }),
  chip: (at = 0) => { tone(2400, { dur: 0.05, type: 'triangle', vol: 0.12, at }); tone(3100, { dur: 0.06, type: 'triangle', vol: 0.09, at: at + 0.035 }); noise({ dur: 0.03, vol: 0.12, freq: 5000, at }); },
  chips: () => { for (let i = 0; i < 5; i++) sfx.chip(i * 0.055); },
  flip: () => { noise({ dur: 0.09, vol: 0.3, freq: 1800, q: 1.2 }); tone(500, { dur: 0.08, type: 'sine', vol: 0.05, slide: 300 }); },
  pack: () => noise({ dur: 0.25, vol: 0.2, freq: 900, q: 0.6 }),
  turn: () => { tone(880, { dur: 0.18, vol: 0.14 }); tone(1320, { dur: 0.28, vol: 0.12, at: 0.12 }); },
  tick: () => tone(1500, { dur: 0.03, type: 'square', vol: 0.04 }),
  alert: () => { tone(660, { dur: 0.15, type: 'triangle', vol: 0.15 }); tone(990, { dur: 0.15, type: 'triangle', vol: 0.15, at: 0.16 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { dur: 0.35, type: 'triangle', vol: 0.15, at: i * 0.11 })),
  bigWin: () => {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, { dur: 0.4, type: 'triangle', vol: 0.15, at: i * 0.09 }));
    for (let i = 0; i < 10; i++) sfx.chip(0.5 + i * 0.06);
  },
  lose: () => { tone(392, { dur: 0.25, type: 'sine', vol: 0.12 }); tone(311, { dur: 0.4, type: 'sine', vol: 0.12, at: 0.2 }); },
};
