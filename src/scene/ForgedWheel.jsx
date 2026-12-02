import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createWheelFaceTexture } from './textures';
import { STUMP_TOP_Y } from './sceneConfig';
import { getPegCount, getSegmentAtAngle, sampleSpinCurve } from './wheelMath';

/* ────────────────────────────────────────────────────────────
   Shared geometry constants
   ──────────────────────────────────────────────────────────── */

export const WHEEL_FACE_R = 1.98;
const BEZEL_INNER_R = 2.0;
const PEG_R = 2.17;

const DEG = Math.PI / 180;

/* ────────────────────────────────────────────────────────────
   Materials (memoized once)
   ──────────────────────────────────────────────────────────── */

const useWheelMaterials = () =>
  useMemo(
    () => ({
      gold: new THREE.MeshStandardMaterial({
        color: '#dca84f',
        metalness: 1,
        roughness: 0.24,
      }),
      goldDark: new THREE.MeshStandardMaterial({
        color: '#926828',
        metalness: 1,
        roughness: 0.36,
      }),
      iron: new THREE.MeshStandardMaterial({
        color: '#2a2d34',
        metalness: 0.9,
        roughness: 0.4,
      }),
      ironDark: new THREE.MeshStandardMaterial({
        color: '#15171c',
        metalness: 0.85,
        roughness: 0.48,
      }),
      ruby: new THREE.MeshPhysicalMaterial({
        color: '#c9102c',
        metalness: 0.05,
        roughness: 0.06,
        transmission: 0.28,
        thickness: 0.35,
        clearcoat: 1,
        emissive: '#7a0518',
        emissiveIntensity: 0.85,
      }),
    }),
    []
  );

/* ────────────────────────────────────────────────────────────
   Bezel (lathe profile = bevelled forged iron ring)
   ──────────────────────────────────────────────────────────── */

const bezelGeometry = (() => {
  const pts = [
    [BEZEL_INNER_R, 0.02],
    [BEZEL_INNER_R + 0.04, 0.17],
    [2.2, 0.21],
    [2.36, 0.2],
    [2.44, 0.12],
    [2.44, -0.04],
    [2.3, -0.08],
    [BEZEL_INNER_R, -0.08],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 128);
})();

/* ────────────────────────────────────────────────────────────
   Winner highlight: crisp glowing frame + subtle velvet sheen
   ──────────────────────────────────────────────────────────── */

const buildWedge = (step, inner = 0.54, outer = WHEEL_FACE_R - 0.02) => {
  const shape = new THREE.Shape();
  const n = 48;
  for (let s = 0; s <= n; s += 1) {
    const t = (step * s) / n;
    const x = Math.sin(t) * outer;
    const y = -Math.cos(t) * outer;
    if (s === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let s = n; s >= 0; s -= 1) {
    const t = (step * s) / n;
    shape.lineTo(Math.sin(t) * inner, -Math.cos(t) * inner);
  }
  shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  return g;
};

const buildWedgeFrame = (step, inner = 0.535, outer = WHEEL_FACE_R - 0.012) => {
  const shape = new THREE.Shape();
  const n = 48;

  if (step >= Math.PI * 1.99) {
    // Single-player ring border
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, outer - 0.075, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  } else {
    for (let s = 0; s <= n; s += 1) {
      const t = (step * s) / n;
      const x = Math.sin(t) * outer;
      const y = -Math.cos(t) * outer;
      if (s === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let s = n; s >= 0; s -= 1) {
      const t = (step * s) / n;
      shape.lineTo(Math.sin(t) * inner, -Math.cos(t) * inner);
    }
    shape.closePath();

    const rOut = outer - 0.068;
    const rIn = inner + 0.052;
    const pad = 0.048;
    const tIn0 = Math.asin(Math.min(0.45, pad / rIn));
    const tOut0 = Math.asin(Math.min(0.45, pad / rOut));

    if (step > tIn0 * 2 + 0.04) {
      const hole = new THREE.Path();
      // Opposite winding (CW in XY)
      for (let s = n; s >= 0; s -= 1) {
        const t = tOut0 + ((step - 2 * tOut0) * s) / n;
        const x = Math.sin(t) * rOut;
        const y = -Math.cos(t) * rOut;
        if (s === n) hole.moveTo(x, y);
        else hole.lineTo(x, y);
      }
      for (let s = 0; s <= n; s += 1) {
        const t = tIn0 + ((step - 2 * tIn0) * s) / n;
        hole.lineTo(Math.sin(t) * rIn, -Math.cos(t) * rIn);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  return g;
};

/* Sculpted diamond dagger blade for the crimson pointer */
const buildPointerBlade = (scale = 1, depth = 0.04) => {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.14 * scale);
  shape.lineTo(0.115 * scale, -0.06 * scale);
  shape.lineTo(0, -0.58 * scale);
  shape.lineTo(-0.115 * scale, -0.06 * scale);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.016 * scale,
    bevelSize: 0.014 * scale,
    bevelSegments: 2,
  });
  g.rotateX(Math.PI / 2);
  return g;
};

const pointerGoldBladeGeo = buildPointerBlade(1, 0.036);
const pointerRubyInlayGeo = buildPointerBlade(0.76, 0.022);

/* ────────────────────────────────────────────────────────────
   Frame-locked wheel & clapper spring physics (imperative helper)
   ──────────────────────────────────────────────────────────── */

const stepWheelPhysics = (spin, dt) => {
  if (!spin) return;

  if (spin.active) {
    spin.elapsed += dt;
    const t = Math.min(1, spin.elapsed / spin.duration);
    const { progress, speed } = sampleSpinCurve(t);
    spin.deg = spin.startDeg + (spin.targetDeg - spin.startDeg) * progress;

    const peg = Math.floor(spin.deg / spin.pegStep);
    if (peg !== spin.lastPeg) {
      spin.lastPeg = peg;
      const kick = -(5.5 + speed * 13);
      spin.clapperVel = Math.max(-280, Math.min(spin.clapperVel, kick * 9.5));
      spin.clapperAngle = Math.max(-28, Math.min(spin.clapperAngle, kick * 0.45));
      spin.onTick?.(speed);
    }

    const sector = getSegmentAtAngle(spin.deg, spin.count);
    if (sector !== spin.lastSector) {
      spin.lastSector = sector;
      spin.onSector?.(sector);
    }

    if (t >= 1) {
      spin.active = false;
      spin.deg = spin.targetDeg;
      spin.onComplete?.();
    }
  }

  // Sub-stepped damped spring for the hinged ruby clapper
  if (spin.clapperAngle !== 0 || spin.clapperVel !== 0) {
    const h = dt * 0.5;
    for (let i = 0; i < 2; i += 1) {
      const acc = -340 * spin.clapperAngle - 28 * spin.clapperVel;
      spin.clapperVel += acc * h;
      spin.clapperAngle = Math.max(-30, Math.min(8, spin.clapperAngle + spin.clapperVel * h));
    }
    if (Math.abs(spin.clapperAngle) < 0.01 && Math.abs(spin.clapperVel) < 0.05) {
      spin.clapperAngle = 0;
      spin.clapperVel = 0;
    }
  }
};

/* ────────────────────────────────────────────────────────────
   Forged wheel
   ──────────────────────────────────────────────────────────── */

const ForgedWheel = ({ segments, spinRef, spinPhase, winnerIndex }) => {
  const mats = useWheelMaterials();
  const wheelRef = useRef(null);
  const pointerRef = useRef(null);
  const highlightRef = useRef(null);
  const frameMatRef = useRef(null);
  const fillMatRef = useRef(null);
  const highlightStateRef = useRef({ shownAt: 0 });
  const count = Math.max(segments.length, 1);
  const step = (Math.PI * 2) / count;
  const pegCount = getPegCount(segments.length);

  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    let alive = true;
    if (document.fonts?.load) {
      document.fonts
        .load('700 100px Oswald')
        .catch(() => null)
        .then(() => alive && setFontsReady(true));
    } else {
      Promise.resolve().then(() => alive && setFontsReady(true));
    }
    return () => {
      alive = false;
    };
  }, []);

  const segmentsKey = segments.map((s) => `${s.player.id}:${s.player.name}:${s.color}`).join('|');

  const faceTexture = useMemo(
    () => createWheelFaceTexture(segments),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [segmentsKey, fontsReady]
  );
  useEffect(() => () => faceTexture.dispose(), [faceTexture]);

  const wedgeGeometry = useMemo(() => buildWedge(step), [step]);
  const wedgeFrameGeometry = useMemo(() => buildWedgeFrame(step), [step]);
  useEffect(() => () => wedgeGeometry.dispose(), [wedgeGeometry]);
  useEffect(() => () => wedgeFrameGeometry.dispose(), [wedgeFrameGeometry]);

  const dividers = useMemo(
    () =>
      segments.length > 1
        ? Array.from({ length: count }, (_, i) => {
            const theta = i * step;
            const inner = 0.5;
            const len = WHEEL_FACE_R - inner;
            const rm = inner + len / 2;
            return {
              key: i,
              position: [Math.sin(theta) * rm, 0.106, Math.cos(theta) * rm],
              rotationY: theta,
              len,
            };
          })
        : [],
    [segments.length, count, step]
  );

  // Instanced pegs + rivets
  const pegsRef = useRef(null);
  const rivetsRef = useRef(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    if (pegsRef.current) {
      for (let k = 0; k < pegCount; k += 1) {
        const t = (k / pegCount) * Math.PI * 2;
        m.makeTranslation(Math.sin(t) * PEG_R, 0.27, Math.cos(t) * PEG_R);
        pegsRef.current.setMatrixAt(k, m);
      }
      pegsRef.current.instanceMatrix.needsUpdate = true;
    }
    if (rivetsRef.current) {
      for (let k = 0; k < 40; k += 1) {
        const t = ((k + 0.5) / 40) * Math.PI * 2;
        m.makeTranslation(Math.sin(t) * 2.39, 0.13, Math.cos(t) * 2.39);
        rivetsRef.current.setMatrixAt(k, m);
      }
      rivetsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [pegCount]);

  // Reset highlight timer when a new winner lands
  useEffect(() => {
    if (spinPhase === 'landed') highlightStateRef.current.shownAt = performance.now();
  }, [spinPhase, winnerIndex]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const spin = spinRef.current;
    stepWheelPhysics(spin, dt);

    const deg = spin ? spin.deg : 0;
    if (wheelRef.current) wheelRef.current.rotation.y = deg * DEG;
    if (pointerRef.current) pointerRef.current.rotation.y = (spin ? spin.clapperAngle : 0) * DEG;

    if (highlightRef.current && frameMatRef.current && fillMatRef.current) {
      const liveIdx = getSegmentAtAngle(deg, segments.length);
      let frameTarget = 0;
      let fillTarget = 0;
      let idx = liveIdx;
      if (spinPhase === 'landed' && winnerIndex != null) {
        idx = winnerIndex;
        const t = (performance.now() - highlightStateRef.current.shownAt) / 1000;
        const burst = Math.exp(-t * 2.2) * 0.22;
        const breathe = Math.sin(t * 3.8) * 0.1;
        frameTarget = Math.min(1, 0.78 + burst + breathe);
        // Keep interior enamel ultra-deep and rich; let the molten-gold frame carry the glow
        fillTarget = Math.min(0.045, 0.018 + burst * 0.1);
      }
      highlightRef.current.rotation.y = idx * step;
      frameMatRef.current.opacity += (frameTarget - frameMatRef.current.opacity) * 0.22;
      fillMatRef.current.opacity += (fillTarget - fillMatRef.current.opacity) * 0.22;
      highlightRef.current.visible = frameMatRef.current.opacity > 0.01;
    }
  });

  return (
    <group position={[0, STUMP_TOP_Y, 0]}>
      {/* Static pointer assembly (does not rotate with the wheel) */}
      <group position={[0, 0, 2.58]}>
        {/* Compact forged base collar */}
        <mesh position={[0, 0.08, 0.05]} material={mats.iron} castShadow>
          <cylinderGeometry args={[0.12, 0.16, 0.34, 24]} />
        </mesh>
        <mesh position={[0, 0.25, 0.05]} material={mats.gold} castShadow>
          <cylinderGeometry args={[0.145, 0.145, 0.036, 24]} />
        </mesh>
        <mesh position={[0, 0.0, 0.05]} rotation-x={Math.PI / 2} material={mats.goldDark} castShadow>
          <torusGeometry args={[0.155, 0.024, 8, 24]} />
        </mesh>
        {/* Hinged beveled gold & crimson-ruby dagger clapper */}
        <group ref={pointerRef} position={[0, 0.34, 0.02]}>
          <mesh material={mats.gold} castShadow>
            <cylinderGeometry args={[0.075, 0.08, 0.11, 20]} />
          </mesh>
          <mesh position={[0, 0.04, 0]} geometry={pointerGoldBladeGeo} material={mats.gold} castShadow />
          <mesh position={[0, 0.065, -0.01]} geometry={pointerRubyInlayGeo} material={mats.ruby} castShadow />
        </group>
      </group>

      {/* Rotating wheel */}
      <group ref={wheelRef}>
        {/* Back plate (thickness) */}
        <mesh position={[0, 0.02, 0]} material={mats.ironDark} castShadow receiveShadow>
          <cylinderGeometry args={[2.3, 2.34, 0.16, 96]} />
        </mesh>

        {/* Enamel face */}
        <mesh position={[0, 0.101, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[WHEEL_FACE_R, 128]} />
          <meshPhysicalMaterial
            map={faceTexture}
            roughness={0.32}
            metalness={0.18}
            clearcoat={1}
            clearcoatRoughness={0.12}
          />
        </mesh>

        {/* Winner highlight: crisp molten-gold border frame + subtle sheen */}
        <group ref={highlightRef} position={[0, 0.11, 0]} visible={false}>
          <mesh geometry={wedgeGeometry} renderOrder={3}>
            <meshBasicMaterial
              ref={fillMatRef}
              color="#ffd68a"
              transparent
              opacity={0}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.004, 0]} geometry={wedgeFrameGeometry} renderOrder={4}>
            <meshBasicMaterial
              ref={frameMatRef}
              color={[1.55, 1.0, 0.36]}
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Raised gold sector dividers */}
        {dividers.map((d) => (
          <mesh
            key={d.key}
            position={d.position}
            rotation-y={d.rotationY}
            material={mats.gold}
            castShadow
          >
            <boxGeometry args={[0.045, 0.032, d.len]} />
          </mesh>
        ))}

        {/* Forged iron bezel + gold trims */}
        <mesh geometry={bezelGeometry} material={mats.iron} castShadow receiveShadow />
        <mesh position={[0, 0.2, 0]} rotation-x={Math.PI / 2} material={mats.gold} castShadow>
          <torusGeometry args={[2.21, 0.04, 16, 160]} />
        </mesh>
        <mesh position={[0, 0.108, 0]} rotation-x={Math.PI / 2} material={mats.gold}>
          <torusGeometry args={[WHEEL_FACE_R + 0.01, 0.022, 10, 160]} />
        </mesh>
        <mesh position={[0, 0.0, 0]} rotation-x={Math.PI / 2} material={mats.goldDark}>
          <torusGeometry args={[2.44, 0.03, 10, 160]} />
        </mesh>

        {/* Pegs that strike the clapper */}
        <instancedMesh ref={pegsRef} args={[null, null, pegCount]} material={mats.gold} castShadow key={`pegs-${pegCount}`}>
          <cylinderGeometry args={[0.028, 0.034, 0.14, 10]} />
        </instancedMesh>

        {/* Bezel rivets */}
        <instancedMesh ref={rivetsRef} args={[null, null, 40]} material={mats.goldDark} castShadow>
          <sphereGeometry args={[0.035, 10, 8]} />
        </instancedMesh>

        {/* Sleek tiered heirloom medallion hub (low-profile, jewel core) */}
        <mesh position={[0, 0.14, 0]} material={mats.iron} castShadow>
          <cylinderGeometry args={[0.52, 0.56, 0.09, 48]} />
        </mesh>
        <mesh position={[0, 0.185, 0]} rotation-x={Math.PI / 2} material={mats.gold} castShadow>
          <torusGeometry args={[0.5, 0.028, 12, 64]} />
        </mesh>
        <mesh position={[0, 0.205, 0]} material={mats.goldDark} castShadow>
          <cylinderGeometry args={[0.42, 0.45, 0.055, 48]} />
        </mesh>
        <mesh position={[0, 0.238, 0]} material={mats.ironDark} castShadow>
          <cylinderGeometry args={[0.32, 0.35, 0.045, 48]} />
        </mesh>
        <mesh position={[0, 0.26, 0]} rotation-x={Math.PI / 2} material={mats.gold} castShadow>
          <torusGeometry args={[0.24, 0.024, 12, 48]} />
        </mesh>
        <mesh position={[0, 0.275, 0]} scale={[1.35, 0.65, 1.35]} material={mats.ruby} castShadow>
          <octahedronGeometry args={[0.13, 1]} />
        </mesh>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const t = (i / 8) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.sin(t) * 0.41, 0.235, Math.cos(t) * 0.41]}
              material={mats.gold}
            >
              <sphereGeometry args={[0.028, 10, 8]} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
};

export default ForgedWheel;
