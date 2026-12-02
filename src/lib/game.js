import LZString from 'lz-string';
import { KILLER_PORTRAITS, KILLER_SLUGS } from '../gameData';

/* ────────────────────────────────────────────────────────────
   Jewel-tone enamel palette (bright / mid / deep) for wheel sectors
   ──────────────────────────────────────────────────────────── */

export const SLICE_PALETTE = [
  { colorBright: '#d02a3c', color: '#951828', colorDeep: '#4e0a13' }, // Ruby
  { colorBright: '#3a5f8c', color: '#233c5c', colorDeep: '#101c2e' }, // Midnight steel
  { colorBright: '#c27a2c', color: '#8a4c16', colorDeep: '#43230a' }, // Campfire bronze
  { colorBright: '#2f7d6c', color: '#1b4d44', colorDeep: '#0b2622' }, // Swamp emerald
  { colorBright: '#8a44a0', color: '#57276a', colorDeep: '#2a1034' }, // Entity amethyst
  { colorBright: '#566680', color: '#364052', colorDeep: '#1a1f2a' }, // Forged iron
  { colorBright: '#b33b5d', color: '#77203c', colorDeep: '#3d0c1c' }, // Crimson velvet
  { colorBright: '#4277a6', color: '#284a6e', colorDeep: '#122638' }, // Asylum cobalt
];

export const getPlayerPalette = (index) => SLICE_PALETTE[index % SLICE_PALETTE.length];

/* ────────────────────────────────────────────────────────────
   Web Audio — mechanical clicks & landing chord
   ──────────────────────────────────────────────────────────── */

const AudioContextClass =
  typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
let audioCtx = null;

export const initAudio = () => {
  if (!AudioContextClass) return;
  if (!audioCtx) audioCtx = new AudioContextClass();
  if (audioCtx.state === 'suspended') audioCtx.resume();
};

export const playTick = (intensity = 1) => {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  osc.type = 'square';
  osc.frequency.setValueAtTime(420 + Math.min(320, intensity * 260), now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.03);
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.045);
};

export const playLanding = () => {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  // Low impact thud
  const thud = audioCtx.createOscillator();
  const thudGain = audioCtx.createGain();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(120, now);
  thud.frequency.exponentialRampToValueAtTime(42, now + 0.5);
  thudGain.gain.setValueAtTime(0.22, now);
  thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
  thud.connect(thudGain);
  thudGain.connect(audioCtx.destination);
  thud.start(now);
  thud.stop(now + 0.65);
  // Ominous minor chord swell
  [146.83, 174.61, 220.0, 293.66].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const start = now + 0.05 + idx * 0.05;
    osc.type = idx % 2 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.05, start + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 1.6);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 1.7);
  });
};

export const playSummon = () => {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;

  // Deep Entity sub-bass horn / rumble rising from the mist
  const sub = audioCtx.createOscillator();
  const subGain = audioCtx.createGain();
  sub.type = 'sawtooth';
  sub.frequency.setValueAtTime(55, now);
  sub.frequency.exponentialRampToValueAtTime(41.2, now + 1.8);
  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(160, now);
  lp.frequency.exponentialRampToValueAtTime(340, now + 0.55);
  lp.frequency.exponentialRampToValueAtTime(95, now + 2.1);
  subGain.gain.setValueAtTime(0.0001, now);
  subGain.gain.exponentialRampToValueAtTime(0.16, now + 0.35);
  subGain.gain.exponentialRampToValueAtTime(0.0008, now + 2.2);
  sub.connect(lp);
  lp.connect(subGain);
  subGain.connect(audioCtx.destination);
  sub.start(now);
  sub.stop(now + 2.25);

  // Dark tritone / gothic bell resonance
  [110.0, 155.56, 220.0, 329.63].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const start = now + 0.14 + idx * 0.08;
    osc.type = idx === 1 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.992, start + 1.8);
    const f = audioCtx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.055 : 0.032, start + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + 2.0);
    osc.connect(f);
    f.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 2.1);
  });
};

export const playReroll = () => {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  [523.25, 659.25].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const start = now + idx * 0.06;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.05, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 0.32);
  });
};

/* ────────────────────────────────────────────────────────────
   Utilities
   ──────────────────────────────────────────────────────────── */

export const formatTime = (date = new Date()) => {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

export const shuffleArray = (items) => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const getInitials = (name) => {
  if (!name) return '?';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase();
};

export const getKillerPortraitUrl = (killerName) => {
  const slug = KILLER_SLUGS[killerName];
  if (slug) {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}portraits/${slug}.webp`;
  }
  const file = KILLER_PORTRAITS[killerName];
  return file ? `https://deadbydaylight.wiki.gg/images/${file}` : null;
};

export const getKillerPortraitFallbackUrl = (killerName) => {
  const file = KILLER_PORTRAITS[killerName];
  return file ? `https://deadbydaylight.wiki.gg/images/${file}` : null;
};

export const getRarityClass = (rarityName) => {
  if (!rarityName) return '';
  const r = rarityName.toLowerCase();
  if (r.includes('коричневый')) return 'rarity-brown';
  if (r.includes('зеленый') || r.includes('зелёный')) return 'rarity-green';
  if (r.includes('синий')) return 'rarity-blue';
  if (r.includes('фиолетовый')) return 'rarity-purple';
  if (r.includes('радужный') || r.includes('iri')) return 'rarity-iri';
  return '';
};

export const encodeData = (data) => {
  try {
    const minified = {
      roundNum: data.roundNum,
      p: { name: data.p.name },
      k: data.k,
      perks: data.perks,
      addons: data.addons,
      map: data.map,
      mutator: data.mutator,
      timestamp: data.timestamp,
    };
    return LZString.compressToEncodedURIComponent(JSON.stringify(minified));
  } catch {
    return '';
  }
};

const decodeData = (str) => {
  try {
    const json = LZString.decompressFromEncodedURIComponent(str);
    return JSON.parse(json);
  } catch {
    return null;
  }
};

export const parseSharedData = () => {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const dataStr = params.get('data');
  if (!dataStr) return null;
  return decodeData(dataStr);
};
