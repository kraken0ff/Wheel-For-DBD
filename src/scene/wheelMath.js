/* Pure helpers shared by the HUD (main bundle) and the 3D scene (lazy chunk). */

/** Pegs always align with sector boundaries so ticks feel mechanical. */
export const getPegCount = (count) => {
  const c = Math.max(count, 1);
  return c * Math.max(2, Math.ceil(20 / c));
};

/** Sector index under the pointer (pointer sits at world +Z). Rotation in degrees. */
export const getSegmentAtAngle = (angleDeg, count) => {
  if (count <= 0) return 0;
  const normalized = ((angleDeg % 360) + 360) % 360;
  const effective = (360 - normalized) % 360;
  return Math.floor(effective / (360 / count)) % count;
};

/**
 * Precomputed C2-smooth flywheel curve:
 * quick weighted spin-up (~0.28s) followed by continuous natural friction coast-down
 * to a dead-smooth stop with zero jitter or endless micro-creep.
 */
const SPIN_LUT_N = 512;
const SPIN_PROGRESS = new Float64Array(SPIN_LUT_N + 1);
const SPIN_SPEED = new Float64Array(SPIN_LUT_N + 1);

(() => {
  let sum = 0;
  let peakSpeed = 0;
  for (let i = 1; i <= SPIN_LUT_N; i += 1) {
    const t = (i - 0.5) / SPIN_LUT_N;
    const a = Math.min(1, t / 0.055);
    const launch = a * a * (3 - 2 * a); // smoothstep spin-up
    const coast = Math.pow(1 - t, 2.6); // natural heavy flywheel friction
    const v = launch * coast;
    if (v > peakSpeed) peakSpeed = v;
    sum += v;
    SPIN_PROGRESS[i] = sum;
    SPIN_SPEED[i] = v;
  }
  for (let i = 0; i <= SPIN_LUT_N; i += 1) {
    SPIN_PROGRESS[i] /= sum;
    SPIN_SPEED[i] /= peakSpeed || 1;
  }
  SPIN_PROGRESS[SPIN_LUT_N] = 1;
  SPIN_SPEED[0] = 0;
  SPIN_SPEED[SPIN_LUT_N] = 0;
})();

/** Sample normalized progress [0..1] and normalized speed [0..1] at normalized time t [0..1]. */
export const sampleSpinCurve = (t) => {
  if (t <= 0) return { progress: 0, speed: 0 };
  if (t >= 1) return { progress: 1, speed: 0 };
  const f = t * SPIN_LUT_N;
  const i = Math.floor(f);
  const frac = f - i;
  const iNext = Math.min(SPIN_LUT_N, i + 1);
  return {
    progress: SPIN_PROGRESS[i] + (SPIN_PROGRESS[iNext] - SPIN_PROGRESS[i]) * frac,
    speed: SPIN_SPEED[i] + (SPIN_SPEED[iNext] - SPIN_SPEED[i]) * frac,
  };
};

/**
 * Picks a fair random landing angle that avoids stopping awkwardly right on top of a peg
 * or sector divider (which keeps every final settle visually crisp).
 */
export const chooseSafeTargetAngle = (startDeg, count) => {
  const pegCount = getPegCount(count);
  const pegStep = 360 / pegCount;
  const fullTurns = 6 + Math.floor(Math.random() * 3); // 6–8 full turns
  const pegIndex = Math.floor(Math.random() * pegCount);
  // Uniformly inside the safe 64% center band between two pegs (never straddling a peg/divider)
  const safeOffset = (0.18 + Math.random() * 0.64) * pegStep;
  const desiredMod = pegIndex * pegStep + safeOffset;
  const currentMod = ((startDeg % 360) + 360) % 360;
  const deltaMod = (desiredMod - currentMod + 360) % 360;
  return startDeg + fullTurns * 360 + deltaMod;
};

export const supportsWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
};
