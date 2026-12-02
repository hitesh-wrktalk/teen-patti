import { chipEl } from './cards.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const speed = (ms) => (reduced() ? Math.min(ms, 80) : ms);
const layer = () => document.getElementById('fx-layer');

function center(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Animate a temporary element from one DOM element's centre to another's. */
export function fly(node, fromEl, toEl, { duration = 450, delay = 0, rotate = 0, scaleTo = 1, arc = 0 } = {}) {
  if (!fromEl || !toEl) return Promise.resolve();
  const a = center(fromEl);
  const b = center(toEl);
  layer().appendChild(node);
  const w = node.offsetWidth / 2;
  const h = node.offsetHeight / 2;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - arc };
  const anim = node.animate([
    { transform: `translate(${a.x - w}px, ${a.y - h}px) rotate(0deg) scale(.9)`, opacity: 0 },
    { opacity: 1, offset: 0.1 },
    { transform: `translate(${mid.x - w}px, ${mid.y - h}px) rotate(${rotate / 2}deg) scale(1)`, offset: 0.5 },
    { transform: `translate(${b.x - w}px, ${b.y - h}px) rotate(${rotate}deg) scale(${scaleTo})`, opacity: 1 },
  ], { duration: speed(duration), delay: speed(delay), easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' });
  return anim.finished.then(() => node.remove(), () => node.remove());
}

/** An emoji that rises from a seat's avatar and fades out. */
export function floatEmoji(el, emoji) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const n = document.createElement('div');
  n.className = 'float-emoji';
  n.textContent = emoji;
  layer().appendChild(n);
  const x = r.left + r.width / 2 - n.offsetWidth / 2;
  const y = r.top - n.offsetHeight / 2;
  const at = (dy, s) => `translate(${x}px, ${y + dy}px) scale(${s})`;
  const anim = n.animate([
    { transform: at(10, 0.5), opacity: 0 },
    { transform: at(-18, 1.25), opacity: 1, offset: 0.18 },
    { transform: at(-30, 1), opacity: 1, offset: 0.5 },
    { transform: at(-80, 1), opacity: 0 },
  ], { duration: speed(1800), easing: 'ease-out' });
  anim.finished.then(() => n.remove(), () => n.remove());
}

export function flyCardBack(fromEl, toEl, opts) {
  const n = document.createElement('div');
  n.className = 'fly-card';
  n.innerHTML = '<div class="face back"></div>';
  return fly(n, fromEl, toEl, { rotate: 360 + (Math.random() * 30 - 15), arc: 40, ...opts });
}

export function flyChips(fromEl, toEl, amount, { count = 3, duration = 520, delay = 0 } = {}) {
  const jobs = [];
  for (let i = 0; i < count; i++) {
    jobs.push(fly(chipEl(amount), fromEl, toEl, { duration, delay: delay + i * 70, arc: 30 + i * 8 }));
  }
  return Promise.all(jobs);
}

// ---------- confetti ----------
let raf = 0;
export function confetti(ms = 2600) {
  if (reduced()) return;
  const cv = document.getElementById('confetti');
  const g = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  g.scale(dpr, dpr);
  const colors = ['#e8c26a', '#fff1c4', '#e0453a', '#3ecf7a', '#3b82f6', '#a78bfa'];
  const parts = Array.from({ length: 160 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 120,
    y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 14 - 4,
    s: 5 + Math.random() * 6,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.4,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  cancelAnimationFrame(raf);
  const step = (now) => {
    const t = now - start;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.32;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      g.save();
      g.globalAlpha = Math.max(0, 1 - t / ms);
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.fillStyle = p.c;
      g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      g.restore();
    }
    if (t < ms) raf = requestAnimationFrame(step);
    else g.clearRect(0, 0, innerWidth, innerHeight);
  };
  raf = requestAnimationFrame(step);
}

// ---------- toasts & banner ----------
export function toast(text, kind = '') {
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = text;
  box.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 350); }, 2800);
}

let bannerTimer = 0;
export function banner(hand, who, ms = 3500) {
  const b = document.getElementById('banner');
  b.innerHTML = '';
  if (hand) {
    const h = document.createElement('div');
    h.className = 'b-hand';
    h.textContent = hand;
    b.appendChild(h);
  }
  const w = document.createElement('div');
  w.className = 'b-who';
  w.textContent = who;
  b.appendChild(w);
  b.hidden = false;
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.hidden = true; }, ms);
}
