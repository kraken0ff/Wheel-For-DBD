import * as THREE from 'three';

/* ────────────────────────────────────────────────────────────
   Procedural canvas textures for the campfire scene.
   Everything is generated at runtime — no external assets.
   ──────────────────────────────────────────────────────────── */

// Deterministic PRNG so the scene looks the same on every load
export const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const makeCanvas = (w, h = w) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const toTexture = (canvas, { srgb = true, repeat } = {}) => {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
};

/* ── Wheel face: enamel sectors + gold engraving + player names ── */

const truncate = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Canvas is drawn as a top-down view: canvas-down = world +Z (towards camera),
 * canvas-right = world +X. Angle θ = atan2(x, z): 0 at +Z (pointer side).
 */
export const createWheelFaceTexture = (segments, size = 2048) => {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const R = size / 2;
  const count = Math.max(segments.length, 1);
  const step = (Math.PI * 2) / count;

  const pt = (theta, r) => [c + Math.sin(theta) * r, c + Math.cos(theta) * r];

  ctx.fillStyle = '#0b0c10';
  ctx.fillRect(0, 0, size, size);

  // Enamel wedges
  segments.forEach((seg, i) => {
    const t0 = i * step;
    const t1 = (i + 1) * step;
    ctx.beginPath();
    ctx.moveTo(c, c);
    const steps = 64;
    for (let s = 0; s <= steps; s += 1) {
      const t = t0 + ((t1 - t0) * s) / steps;
      const [x, y] = pt(t, R);
      ctx.lineTo(x, y);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(c, c, R * 0.12, c, c, R);
    grad.addColorStop(0, seg.colorDeep);
    grad.addColorStop(0.35, seg.color);
    grad.addColorStop(0.78, seg.colorBright);
    grad.addColorStop(1, seg.colorDeep);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle hammered enamel speckle
    ctx.save();
    ctx.clip();
    const rand = mulberry32(1000 + i * 97);
    for (let k = 0; k < 900; k += 1) {
      const rr = Math.sqrt(rand()) * R;
      const tt = t0 + rand() * (t1 - t0);
      const [x, y] = pt(tt, rr);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.beginPath();
      ctx.arc(x, y, 1 + rand() * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // Engraved concentric gold rings & filigree ornament
  const ring = (r, w, alpha) => {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(232, 184, 97, ${alpha})`;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  ring(R * 0.985, 8, 0.7);
  ring(R * 0.955, 3, 0.45);
  ring(R * 0.895, 2.5, 0.4);
  ring(R * 0.34, 4, 0.55);
  ring(R * 0.295, 2, 0.35);

  // Ornamental filigree dots & diamond notches along the outer band
  const dots = Math.max(count * 12, 36);
  for (let d = 0; d < dots; d += 1) {
    const theta = (d / dots) * Math.PI * 2;
    const [x, y] = pt(theta, R * 0.925);
    ctx.fillStyle = d % 3 === 0 ? 'rgba(248, 212, 134, 0.75)' : 'rgba(232, 184, 97, 0.48)';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-theta);
    if (d % 3 === 0) {
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Player names — engraved gold letters reading along the radius
  const fontSize = count > 10 ? 70 : count > 7 ? 86 : count > 4 ? 104 : 124;
  const maxChars = count > 9 ? 9 : count > 5 ? 11 : 13;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fontSize}px Oswald, Impact, 'Arial Narrow', sans-serif`;

  segments.forEach((seg, i) => {
    const mid = i * step + step / 2;
    const r = count === 1 ? 0 : R * 0.62;
    const [x, y] = count === 1 ? [c, c - R * 0.55] : pt(mid, r);
    const label = truncate((seg.player.name || `Игрок ${i + 1}`).toUpperCase(), maxChars);

    // Canvas angle of the radial direction
    let rot = count === 1 ? 0 : Math.PI / 2 - mid;
    if (Math.cos(rot) < 0) rot += Math.PI;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    // Engraved dark outline & drop shadow for high contrast
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, fontSize * 0.08);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.strokeText(label, 0, 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillText(label, 3, 6);
    // Gold fill
    const g = ctx.createLinearGradient(0, -fontSize / 2, 0, fontSize / 2);
    g.addColorStop(0, '#fff4d4');
    g.addColorStop(0.45, '#f2c777');
    g.addColorStop(1, '#aa7220');
    ctx.fillStyle = g;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  });

  return toTexture(canvas);
};

/* ── Tree stump top: annual rings, cracks ─────────────────── */

export const createStumpTopTexture = (size = 1024) => {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const rand = mulberry32(42);

  ctx.fillStyle = '#3a281a';
  ctx.fillRect(0, 0, size, size);

  for (let r = c; r > 4; r -= 6 + rand() * 10) {
    ctx.beginPath();
    const wobble = 4 + rand() * 6;
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
      const rr = r + Math.sin(a * 3 + r * 0.05) * wobble * (r / c);
      const x = c + Math.cos(a) * rr;
      const y = c + Math.sin(a) * rr;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const shade = 40 + rand() * 40;
    ctx.strokeStyle = `rgba(${shade * 0.5}, ${shade * 0.32}, ${shade * 0.2}, 0.65)`;
    ctx.lineWidth = 1.5 + rand() * 3;
    ctx.stroke();
  }

  // Radial cracks
  for (let k = 0; k < 9; k += 1) {
    const a = rand() * Math.PI * 2;
    const len = c * (0.35 + rand() * 0.6);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * c * 0.98, c + Math.sin(a) * c * 0.98);
    let x = c + Math.cos(a) * c * 0.98;
    let y = c + Math.sin(a) * c * 0.98;
    for (let s = 0; s < 14; s += 1) {
      const t = c * 0.98 - (len * s) / 14;
      x = c + Math.cos(a + (rand() - 0.5) * 0.06) * t;
      y = c + Math.sin(a + (rand() - 0.5) * 0.06) * t;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(8, 5, 3, 0.85)';
    ctx.lineWidth = 2 + rand() * 4;
    ctx.stroke();
  }

  // Darkened charred edge
  const edge = ctx.createRadialGradient(c, c, c * 0.6, c, c, c);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, size, size);

  return toTexture(canvas);
};

/* ── Bark: vertical grooves ───────────────────────────────── */

export const createBarkTexture = (w = 1024, h = 512) => {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(7);

  ctx.fillStyle = '#1c140e';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 260; i += 1) {
    const x = rand() * w;
    const width = 3 + rand() * 14;
    const shade = 18 + rand() * 38;
    ctx.fillStyle = `rgb(${shade * 1.2}, ${shade * 0.85}, ${shade * 0.6})`;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    let cx = x;
    for (let y = 0; y <= h; y += 16) {
      cx += (rand() - 0.5) * 6;
      ctx.lineTo(cx, y);
    }
    ctx.lineTo(cx + width, h);
    for (let y = h; y >= 0; y -= 16) {
      cx += (rand() - 0.5) * 6;
      ctx.lineTo(cx + width, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  for (let i = 0; i < 120; i += 1) {
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1 + rand() * 3;
    const x = rand() * w;
    ctx.beginPath();
    ctx.moveTo(x, rand() * h);
    ctx.lineTo(x + (rand() - 0.5) * 10, rand() * h);
    ctx.stroke();
  }

  return toTexture(canvas, { repeat: [3, 1] });
};

/* ── Forest floor: mud, ash, pebbles ──────────────────────── */

export const createGroundTexture = (size = 1024) => {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(99);

  ctx.fillStyle = '#16140f';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rand() * 22;
    const shade = rand();
    ctx.fillStyle =
      shade > 0.7
        ? `rgba(60, 52, 40, ${0.05 + rand() * 0.12})`
        : shade > 0.35
          ? `rgba(30, 34, 26, ${0.06 + rand() * 0.12})`
          : `rgba(0, 0, 0, ${0.08 + rand() * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dead grass strokes
  for (let i = 0; i < 1600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = `rgba(${70 + rand() * 40}, ${62 + rand() * 30}, ${40 + rand() * 20}, ${0.12 + rand() * 0.2})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 14, y - 4 - rand() * 12);
    ctx.stroke();
  }

  return toTexture(canvas, { repeat: [10, 10] });
};

/* ── Rust for hooks / frames ──────────────────────────────── */

export const createRustTexture = (size = 512) => {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(13);
  ctx.fillStyle = '#2b2622';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1800; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 12;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(${110 + rand() * 60}, ${45 + rand() * 25}, ${20 + rand() * 10}, ${0.15 + rand() * 0.35})`
        : `rgba(0, 0, 0, ${0.1 + rand() * 0.3})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, { repeat: [2, 2] });
};

/* ── Soft smoke / fog puff sprite ─────────────────────────── */

export const createPuffTexture = (size = 256) => {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(5);
  const c = size / 2;
  for (let i = 0; i < 28; i += 1) {
    const x = c + (rand() - 0.5) * size * 0.4;
    const y = c + (rand() - 0.5) * size * 0.4;
    const r = size * (0.15 + rand() * 0.22);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, { srgb: false });
};

/* ── Campfire coal bed: dark ash, charcoal chunks & ember cracks ── */

export const createCoalBedTexture = (size = 512) => {
  const diffCanvas = makeCanvas(size);
  const dCtx = diffCanvas.getContext('2d');
  const emisCanvas = makeCanvas(size);
  const eCtx = emisCanvas.getContext('2d');
  const rand = mulberry32(666);
  const c = size / 2;
  const R = size / 2;

  // Base dark ash bed
  dCtx.clearRect(0, 0, size, size);
  const ash = dCtx.createRadialGradient(c, c, R * 0.1, c, c, R * 0.96);
  ash.addColorStop(0, 'rgba(24, 15, 11, 1)');
  ash.addColorStop(0.68, 'rgba(18, 13, 10, 0.98)');
  ash.addColorStop(0.88, 'rgba(16, 13, 11, 0.7)');
  ash.addColorStop(1, 'rgba(12, 10, 8, 0)');
  dCtx.fillStyle = ash;
  dCtx.fillRect(0, 0, size, size);

  // Base deep ember glow under charcoal cracks
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);
  const core = eCtx.createRadialGradient(c, c, R * 0.05, c, c, R * 0.85);
  core.addColorStop(0, '#ff8822');
  core.addColorStop(0.32, '#e64008');
  core.addColorStop(0.62, '#691202');
  core.addColorStop(0.88, '#080100');
  core.addColorStop(1, '#000000');
  eCtx.fillStyle = core;
  eCtx.fillRect(0, 0, size, size);

  // Glowing hot fissures radiating irregularly
  for (let k = 0; k < 28; k += 1) {
    const a = rand() * Math.PI * 2;
    const len = R * (0.25 + rand() * 0.5);
    eCtx.beginPath();
    let x = c + (rand() - 0.5) * R * 0.22;
    let y = c + (rand() - 0.5) * R * 0.22;
    eCtx.moveTo(x, y);
    for (let s = 1; s <= 7; s += 1) {
      x += Math.cos(a + (rand() - 0.5) * 0.8) * (len / 7);
      y += Math.sin(a + (rand() - 0.5) * 0.8) * (len / 7);
      eCtx.lineTo(x, y);
    }
    eCtx.strokeStyle = rand() > 0.35 ? 'rgba(255, 145, 35, 0.85)' : 'rgba(255, 210, 80, 0.75)';
    eCtx.lineWidth = 2 + rand() * 5;
    eCtx.lineCap = 'round';
    eCtx.stroke();
  }

  // Dark chunky charcoal pieces masking the glow so only cracks & rims blaze
  for (let i = 0; i < 210; i += 1) {
    const dist = Math.pow(rand(), 0.75) * R * 0.88;
    const a = rand() * Math.PI * 2;
    const x = c + Math.cos(a) * dist;
    const y = c + Math.sin(a) * dist;
    const rx = 6 + rand() * 19;
    const ry = 4 + rand() * 13;
    const rot = rand() * Math.PI;
    const shade = Math.floor(14 + rand() * 24);

    // Diffuse chunk
    dCtx.save();
    dCtx.translate(x, y);
    dCtx.rotate(rot);
    dCtx.fillStyle = `rgba(${shade}, ${Math.floor(shade * 0.88)}, ${Math.floor(shade * 0.82)}, 0.95)`;
    dCtx.beginPath();
    dCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    dCtx.fill();
    dCtx.restore();

    // Mask out inner part of chunk in emissive map so cracks glow between coals
    eCtx.save();
    eCtx.translate(x, y);
    eCtx.rotate(rot);
    const maskAlpha = dist < R * 0.45 ? 0.72 + rand() * 0.22 : 0.88 + rand() * 0.12;
    eCtx.fillStyle = `rgba(0, 0, 0, ${maskAlpha})`;
    eCtx.beginPath();
    eCtx.ellipse(0, 0, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
    eCtx.fill();
    eCtx.restore();
  }

  // Hot pinpoint sparks on the coal bed
  for (let i = 0; i < 65; i += 1) {
    const dist = Math.pow(rand(), 0.9) * R * 0.65;
    const a = rand() * Math.PI * 2;
    const x = c + Math.cos(a) * dist;
    const y = c + Math.sin(a) * dist;
    eCtx.fillStyle = rand() > 0.4 ? 'rgba(255, 190, 70, 0.9)' : 'rgba(255, 90, 15, 0.85)';
    eCtx.beginPath();
    eCtx.arc(x, y, 1.5 + rand() * 3.5, 0, Math.PI * 2);
    eCtx.fill();
  }

  return {
    map: toTexture(diffCanvas),
    emissiveMap: toTexture(emisCanvas),
  };
};

/* ── Weathered rune-carved stone slabs beside the stump ───── */

export const createRuneSlabTexture = (size = 512) => {
  const diffCanvas = makeCanvas(size);
  const dCtx = diffCanvas.getContext('2d');
  const bumpCanvas = makeCanvas(size);
  const bCtx = bumpCanvas.getContext('2d');
  const rand = mulberry32(909);

  // Dark weathered slate base
  dCtx.fillStyle = '#252930';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Stone grain & moss speckles
  for (let i = 0; i < 1600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * 16;
    const v = rand();
    dCtx.fillStyle =
      v > 0.72
        ? `rgba(62, 70, 78, ${0.06 + rand() * 0.14})`
        : v > 0.48
          ? `rgba(38, 48, 36, ${0.05 + rand() * 0.1})`
          : `rgba(8, 10, 14, ${0.08 + rand() * 0.2})`;
    dCtx.beginPath();
    dCtx.ellipse(x, y, r, r * (0.45 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2);
    dCtx.fill();

    const bv = Math.floor(95 + rand() * 65);
    bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.22)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Carved occult double-ring + runic border + 5-tally motif
  const drawCarving = (ctx, stroke, width) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const cx = size * 0.5;
    const cy = size * 0.5;
    // Outer rectangular runic frame
    ctx.strokeRect(size * 0.12, size * 0.1, size * 0.76, size * 0.8);
    // Concentric carved circles
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.27, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.2, 0, Math.PI * 2);
    ctx.stroke();

    // Inner occult tally marks
    for (let t = -1.5; t <= 1.5; t += 1) {
      ctx.beginPath();
      ctx.moveTo(cx + t * 24, cy - 52);
      ctx.lineTo(cx + t * 24 - 6, cy + 52);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy + 36);
    ctx.lineTo(cx + 64, cy - 38);
    ctx.stroke();

    // Corner glyphs
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + 0.35;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * size * 0.21, cy + Math.sin(a) * size * 0.21);
      ctx.lineTo(cx + Math.cos(a) * size * 0.265, cy + Math.sin(a) * size * 0.265);
      ctx.stroke();
    }
  };

  // Recessed shadow & lit rim on diffuse, dark groove on bumpMap
  drawCarving(dCtx, 'rgba(98, 114, 134, 0.28)', 11);
  drawCarving(dCtx, 'rgba(7, 9, 12, 0.88)', 6);
  drawCarving(bCtx, 'rgba(12, 12, 12, 0.95)', 9);

  // Diagonal hairline weather cracks
  for (let k = 0; k < 6; k += 1) {
    let x = rand() * size;
    let y = rand() * size;
    const a = rand() * Math.PI * 2;
    dCtx.beginPath();
    bCtx.beginPath();
    dCtx.moveTo(x, y);
    bCtx.moveTo(x, y);
    for (let s = 0; s < 8; s += 1) {
      x += Math.cos(a + (rand() - 0.5) * 0.6) * 28;
      y += Math.sin(a + (rand() - 0.5) * 0.6) * 28;
      dCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    dCtx.strokeStyle = 'rgba(6, 7, 10, 0.72)';
    dCtx.lineWidth = 2 + rand() * 2;
    dCtx.stroke();
    bCtx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
    bCtx.lineWidth = 3;
    bCtx.stroke();
  }

  return {
    map: toTexture(diffCanvas),
    bumpMap: toTexture(bumpCanvas, { srgb: false }),
  };
};

/* ── Entity summoning ritual circle (glowing rune ring) ───── */

export const createRitualCircleTexture = (size = 512) => {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const R = size * 0.46;

  ctx.clearRect(0, 0, size, size);

  // Soft fiery blood halo beneath the sigil
  const halo = ctx.createRadialGradient(c, c, R * 0.25, c, c, R);
  halo.addColorStop(0, 'rgba(255, 42, 24, 0.28)');
  halo.addColorStop(0.55, 'rgba(210, 22, 38, 0.14)');
  halo.addColorStop(0.85, 'rgba(255, 85, 32, 0.2)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  const ring = (r, w, col) => {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.stroke();
  };

  ring(R * 0.96, 5, 'rgba(255, 118, 52, 0.92)');
  ring(R * 0.84, 3, 'rgba(255, 58, 64, 0.8)');
  ring(R * 0.56, 3.5, 'rgba(255, 138, 68, 0.78)');

  // Outer runic ticks & occult diamonds
  const ticks = 24;
  ctx.strokeStyle = 'rgba(255, 165, 92, 0.88)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < ticks; i += 1) {
    const a = (i / ticks) * Math.PI * 2;
    const r0 = R * 0.85;
    const r1 = R * (i % 2 === 0 ? 0.95 : 0.91);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Inscribed 8-point ritual star
  ctx.strokeStyle = 'rgba(255, 76, 54, 0.65)';
  ctx.lineWidth = 2.5;
  for (let pass = 0; pass < 2; pass += 1) {
    ctx.beginPath();
    for (let k = 0; k <= 4; k += 1) {
      const a = (k / 4) * Math.PI * 2 + (pass * Math.PI) / 4;
      const x = c + Math.cos(a) * R * 0.83;
      const y = c + Math.sin(a) * R * 0.83;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Center 5-tally DBD mark
  ctx.strokeStyle = 'rgba(255, 198, 122, 0.95)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let t = -1.5; t <= 1.5; t += 1) {
    ctx.beginPath();
    ctx.moveTo(c + t * 24, c - 46);
    ctx.lineTo(c + t * 24 - 6, c + 46);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(c - 64, c + 30);
  ctx.lineTo(c + 64, c - 32);
  ctx.stroke();

  return toTexture(canvas);
};
