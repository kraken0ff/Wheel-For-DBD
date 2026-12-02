import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createBarkTexture,
  createGroundTexture,
  createPuffTexture,
  createRuneSlabTexture,
  createRustTexture,
  createStumpTopTexture,
  mulberry32,
} from './textures';
import { ALTAR_POS, FIRE_POS, MOON_POS, STUMP_TOP_Y } from './sceneConfig';

/* ────────────────────────────────────────────────────────────
   Ground (wide enough to dissolve seamlessly into fogExp2)
   ──────────────────────────────────────────────────────────── */

const Ground = () => {
  const map = useMemo(() => createGroundTexture(), []);
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[105, 72]} />
      <meshStandardMaterial map={map} color="#6b7078" roughness={0.96} metalness={0.02} />
    </mesh>
  );
};

/* ────────────────────────────────────────────────────────────
   Massive ancient tree stump with buttress roots
   ──────────────────────────────────────────────────────────── */

const Stump = () => {
  const bark = useMemo(() => createBarkTexture(), []);
  const top = useMemo(() => createStumpTopTexture(), []);

  const geometry = useMemo(() => {
    const g = new THREE.CylinderGeometry(2.58, 3.25, STUMP_TOP_Y, 84, 12);
    g.translate(0, STUMP_TOP_Y / 2, 0);
    const pos = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      const r = Math.hypot(v.x, v.z);
      if (r < 1e-4) continue;
      const a = Math.atan2(v.z, v.x);
      const heightRatio = Math.max(0, Math.min(1, v.y / STUMP_TOP_Y));
      const flare = (1 - heightRatio) * (1 - heightRatio);
      // Deep vertical bark fluting & flared root buttresses at base
      const buttress = Math.pow(Math.abs(Math.sin(a * 4.5 + 0.4)), 2.2) * 0.14 * flare;
      const ridges =
        Math.sin(a * 9 + v.y * 1.1) * 0.055 +
        Math.sin(a * 21 + 1.7) * 0.026 +
        Math.sin(a * 4 - v.y * 1.9) * 0.045;
      const k = 1 + ridges + buttress;
      v.x *= k;
      v.z *= k;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const roots = useMemo(() => {
    const rand = mulberry32(321);
    return Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + (rand() - 0.5) * 0.32;
      const len = 1.65 + rand() * 1.35;
      return {
        key: i,
        position: [Math.cos(a) * 2.85, 0.22, Math.sin(a) * 2.85],
        rotation: [0, -a, Math.PI / 2 - 0.25 - rand() * 0.14],
        len,
        r: 0.28 + rand() * 0.18,
      };
    });
  }, []);

  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial
          attach="material-0"
          map={bark}
          bumpMap={bark}
          bumpScale={0.11}
          color="#b8a18a"
          roughness={0.92}
        />
        <meshStandardMaterial
          attach="material-1"
          map={top}
          bumpMap={top}
          bumpScale={0.04}
          color="#bca286"
          roughness={0.86}
        />
        <meshStandardMaterial attach="material-2" map={bark} color="#5c5046" roughness={1} />
      </mesh>
      {roots.map((root) => (
        <mesh key={root.key} position={root.position} rotation={root.rotation} castShadow receiveShadow>
          <cylinderGeometry args={[root.r * 0.22, root.r, root.len, 12, 1]} />
          <meshStandardMaterial map={bark} bumpMap={bark} bumpScale={0.06} color="#7c6d5d" roughness={0.98} />
        </mesh>
      ))}
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Weathered rune-carved stone slabs flanking the stump
   ──────────────────────────────────────────────────────────── */

const buildSlabGeometry = (w, h, d, seed) => {
  const rand = mulberry32(seed);
  const g = mergeVertices(new THREE.BoxGeometry(w, h, d, 10, 4, 12));
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x / (w * 0.5);
    const nz = v.z / (d * 0.5);
    // Round off sharp rectangular corners into weathered broken stone
    const corner = Math.max(0, Math.hypot(nx, nz) - 0.96);
    if (corner > 0) {
      const pull = 1 - corner * 0.42;
      v.x *= pull;
      v.z *= pull;
      v.y *= 1 - corner * 0.35;
    }
    const chip =
      Math.sin(v.x * 4.2 + seed) * Math.cos(v.z * 3.4) * 0.055 +
      Math.sin((v.x - v.z) * 7.5 + seed) * 0.022 +
      (rand() - 0.5) * 0.015;
    v.x += chip * 0.6;
    v.y += chip * 0.45;
    v.z += chip * 0.6;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
};

const RuneSlabs = () => {
  const { map, bumpMap } = useMemo(() => createRuneSlabTexture(), []);
  const leftGeo = useMemo(() => buildSlabGeometry(1.24, 0.32, 1.65, 71), []);
  const rightGeo = useMemo(() => buildSlabGeometry(1.12, 0.3, 1.55, 89), []);

  return (
    <group>
      {/* Left mossy carved stone resting by the front-left stump roots (clear of campfire) */}
      <mesh
        geometry={leftGeo}
        position={[-2.62, 0.32, 1.52]}
        rotation={[-0.24, 0.62, 0.28]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={map}
          bumpMap={bumpMap}
          bumpScale={0.09}
          color="#8692a2"
          roughness={0.9}
          metalness={0.06}
        />
      </mesh>

      {/* Right weathered stone monolith leaning against the right roots */}
      <mesh
        geometry={rightGeo}
        position={[3.04, 0.4, 0.88]}
        rotation={[-0.22, -0.58, -0.38]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={map}
          bumpMap={bumpMap}
          bumpScale={0.09}
          color="#7d8a9c"
          roughness={0.91}
          metalness={0.06}
        />
      </mesh>
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Procedural gnarled dead trees (low branching visible in frame)
   ──────────────────────────────────────────────────────────── */

const buildTreeGeometry = (seed) => {
  const rand = mulberry32(seed);
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);

  const addSegment = (start, dir, length, rBottom, rTop) => {
    const g = new THREE.CylinderGeometry(rTop, rBottom, length, 6, 1);
    g.translate(0, length / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    g.applyQuaternion(q);
    g.translate(start.x, start.y, start.z);
    parts.push(g);
    return start.clone().addScaledVector(dir, length);
  };

  const branch = (start, dir, length, radius, depth) => {
    const end = addSegment(start, dir, length, radius, radius * 0.62);
    if (depth <= 0 || radius < 0.011) return;

    const kids = depth >= 3 ? 2 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2);
    for (let k = 0; k < kids; k += 1) {
      const spread = depth >= 3 ? 1.55 : 1.95;
      const nd = dir
        .clone()
        .add(new THREE.Vector3((rand() - 0.5) * spread, 0.22 + rand() * 0.55, (rand() - 0.5) * spread))
        .normalize();
      const at = start.clone().lerp(end, 0.52 + rand() * 0.48);
      branch(at, nd, length * (0.58 + rand() * 0.24), radius * 0.58, depth - 1);
    }
  };

  // Crooked 3-segment lower trunk so gnarly limbs emerge right in frame (y ≈ 1.4–2.6)
  let cur = new THREE.Vector3(0, 0, 0);
  let dir = new THREE.Vector3((rand() - 0.5) * 0.26, 1, (rand() - 0.5) * 0.26).normalize();
  let r = 0.2 + rand() * 0.1;

  for (let seg = 0; seg < 3; seg += 1) {
    const segH = 0.65 + rand() * 0.45;
    const nextR = r * 0.82;
    const next = addSegment(cur, dir, segH, r, nextR);

    // Emit low gnarled side limbs from upper trunk segments
    if (seg >= 1) {
      const sideBranches = 1 + Math.floor(rand() * 2);
      for (let b = 0; b < sideBranches; b += 1) {
        const angle = rand() * Math.PI * 2;
        const bDir = new THREE.Vector3(Math.cos(angle) * 0.85, 0.45 + rand() * 0.45, Math.sin(angle) * 0.85).normalize();
        const at = cur.clone().lerp(next, 0.5 + rand() * 0.5);
        branch(at, bDir, 1.05 + rand() * 0.75, nextR * 0.62, 3);
      }
    }

    cur = next;
    r = nextR;
    dir = dir
      .clone()
      .add(new THREE.Vector3((rand() - 0.5) * 0.32, 0.15, (rand() - 0.5) * 0.32))
      .normalize();
  }

  // Crown fork (2-3 main twisted boughs reaching into the upper misty sky)
  const crown = 2 + Math.floor(rand() * 2);
  for (let c = 0; c < crown; c += 1) {
    const a = (c / crown) * Math.PI * 2 + rand() * 0.9;
    const bDir = new THREE.Vector3(Math.cos(a) * (0.45 + rand() * 0.45), 0.75 + rand() * 0.4, Math.sin(a) * (0.45 + rand() * 0.45)).normalize();
    branch(cur, bDir, 1.35 + rand() * 0.95, r * 0.78, 3);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
};

const TREE_LAYOUT = (() => {
  const rand = mulberry32(4242);
  const list = [
    // Intimate close-up treeline wrapping around the campfire clearing
    { p: [-6.4, 0, -4.4], s: 0.92, seed: 901 },
    { p: [-8.2, 0, -7.8], s: 1.08, seed: 902 },
    { p: [-4.4, 0, -9.2], s: 1.0, seed: 903 },
    { p: [-0.9, 0, -10.8], s: 1.06, seed: 904 },
    { p: [4.2, 0, -8.6], s: 1.05, seed: 905 },
    { p: [6.8, 0, -5.4], s: 0.96, seed: 906 },
    { p: [-10.8, 0, -12.6], s: 1.24, seed: 907 },
    { p: [8.4, 0, -11.5], s: 1.2, seed: 908 },
  ];

  let seed = 100;
  let attempts = 0;
  while (list.length < 36 && attempts < 400) {
    attempts += 1;
    const a = Math.PI * (0.94 + rand() * 1.12); // arc behind the clearing
    const d = 7.4 + rand() * 17;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d * 0.9 - 1.8;
    if (z > -2.0) continue;
    // Keep a narrow corridor so the moon isn't blocked by a thick trunk
    const moonRayX = ((z - 5.45) / (-44 - 5.45)) * (-9.2 - 0.35) + 0.35;
    if (Math.abs(x - moonRayX) < 1.5 && z < -7.5) continue;
    list.push({ p: [x, 0, z], s: 0.8 + rand() * 0.58, seed: (seed += 1) });
  }
  return list;
})();

const DeadTrees = () => {
  const trees = useMemo(
    () => TREE_LAYOUT.map((t) => ({ ...t, geometry: buildTreeGeometry(t.seed) })),
    []
  );
  return (
    <group>
      {trees.map((t) => (
        <mesh
          key={t.seed}
          geometry={t.geometry}
          position={t.p}
          scale={t.s}
          rotation-y={t.seed * 1.7}
          castShadow={Math.hypot(t.p[0], t.p[2]) < 14}
        >
          <meshStandardMaterial color="#1d1b1a" roughness={0.98} />
        </mesh>
      ))}
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Sacrificial hook posts with timber braces & rusted chains
   ──────────────────────────────────────────────────────────── */

const HookPost = ({ position, rotationY = 0, scale = 1, rust }) => {
  const links = Array.from({ length: 7 }, (_, i) => i);
  return (
    <group position={position} rotation-y={rotationY} scale={scale}>
      {/* Main upright post */}
      <mesh position={[0, 1.85, 0]} rotation={[0.02, 0, -0.025]} castShadow>
        <boxGeometry args={[0.24, 3.7, 0.24]} />
        <meshStandardMaterial color="#2a231e" roughness={0.95} />
      </mesh>
      {/* Iron strap band near top */}
      <mesh position={[0.04, 3.32, 0]}>
        <boxGeometry args={[0.28, 0.14, 0.28]} />
        <meshStandardMaterial map={rust} color="#5e4b40" metalness={0.7} roughness={0.65} />
      </mesh>
      {/* Top crossbar */}
      <mesh position={[0.58, 3.55, 0]} rotation={[0, 0, 0.05]} castShadow>
        <boxGeometry args={[1.55, 0.19, 0.19]} />
        <meshStandardMaterial color="#2a231e" roughness={0.95} />
      </mesh>
      {/* Angled timber knee brace */}
      <mesh position={[0.42, 3.05, 0]} rotation={[0, 0, -Math.PI / 4]} castShadow>
        <boxGeometry args={[0.14, 1.05, 0.14]} />
        <meshStandardMaterial color="#26201b" roughness={0.96} />
      </mesh>
      {/* Hanging iron chain */}
      {links.map((i) => (
        <mesh
          key={i}
          position={[1.15, 3.4 - i * 0.125, 0]}
          rotation={[0, i % 2 ? Math.PI / 2 : 0, 0]}
          castShadow
        >
          <torusGeometry args={[0.058, 0.017, 6, 12]} />
          <meshStandardMaterial map={rust} color="#8f6e5a" metalness={0.78} roughness={0.55} />
        </mesh>
      ))}
      {/* Curved sacrificial meat hook */}
      <group position={[1.15, 2.42, 0]}>
        <mesh rotation={[0, 0, Math.PI * 0.14]} castShadow>
          <torusGeometry args={[0.21, 0.036, 8, 24, Math.PI * 1.48]} />
          <meshStandardMaterial map={rust} color="#a07a64" metalness={0.82} roughness={0.48} />
        </mesh>
        <mesh position={[0, 0.22, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.038, 0.36, 8]} />
          <meshStandardMaterial map={rust} color="#a07a64" metalness={0.82} roughness={0.48} />
        </mesh>
      </group>
    </group>
  );
};

const HookPosts = () => {
  const rust = useMemo(() => createRustTexture(), []);
  return (
    <group>
      {/* Left midground hero hook (closer to the stump clearing) */}
      <HookPost position={[-2.45, 0, -5.4]} rotationY={0.28} scale={0.92} rust={rust} />
      {/* Right midground hero hook */}
      <HookPost position={[2.5, 0, -6.1]} rotationY={-2.62} scale={0.9} rust={rust} />
      {/* Far right flanking hook */}
      <HookPost position={[5.6, 0, -4.0]} rotationY={-2.1} scale={0.98} rust={rust} />
      {/* Far left deep mist hook */}
      <HookPost position={[-6.8, 0, -2.4]} rotationY={1.25} scale={0.88} rust={rust} />
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Scattered rocks & camp logs
   ──────────────────────────────────────────────────────────── */

/** Smooth, irregular boulder geometry (displaced icosphere). */
const buildRockGeometry = (seed) => {
  const rand = mulberry32(seed);
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3));
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const a = rand() * 10;
  const b = rand() * 10;
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 2.1 + a) * Math.cos(v.z * 1.7 + b) * 0.16 +
      Math.sin(v.y * 4.3 + a * 2) * 0.06 +
      Math.sin((v.x + v.z) * 6.1 + b) * 0.025;
    v.multiplyScalar(1 + n);
    if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.3;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
};

const Rocks = () => {
  const geos = useMemo(() => [11, 22, 33, 44].map(buildRockGeometry), []);
  const rocks = useMemo(() => {
    const rand = mulberry32(77);
    const list = [];
    while (list.length < 30) {
      const a = rand() * Math.PI * 2;
      const d = 4.6 + rand() * 11;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d - 2;
      if (z > 2.2) continue;
      if (Math.hypot(x - FIRE_POS[0], z - FIRE_POS[2]) < 1.6) continue;
      if (Math.hypot(x - ALTAR_POS[0], z - ALTAR_POS[2]) < 2.2) continue;
      const s = 0.12 + rand() * 0.36;
      list.push({
        key: list.length,
        geo: list.length % 4,
        p: [x, s * 0.24, z],
        s: [s * (1 + rand() * 0.6), s * (0.55 + rand() * 0.35), s],
        r: [0, rand() * Math.PI * 2, 0],
      });
    }
    return list;
  }, []);
  return (
    <group>
      {rocks.map((r) => (
        <mesh key={r.key} geometry={geos[r.geo]} position={r.p} scale={r.s} rotation={r.r} castShadow receiveShadow>
          <meshStandardMaterial color="#272a30" roughness={0.94} />
        </mesh>
      ))}
    </group>
  );
};

const CampLogs = () => {
  const bark = useMemo(() => createBarkTexture(512, 256), []);
  return (
    <group>
      <mesh position={[-5.35, 0.24, -2.55]} rotation={[0, -0.58, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.29, 2.4, 20]} />
        <meshStandardMaterial attach="material-0" map={bark} bumpMap={bark} bumpScale={0.06} color="#6b5c4c" roughness={1} />
        <meshStandardMaterial attach="material-1" color="#241a13" roughness={1} />
        <meshStandardMaterial attach="material-2" color="#241a13" roughness={1} />
      </mesh>
      <mesh position={[-3.25, 0.21, -3.55]} rotation={[0, 0.28, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[0.21, 0.26, 2.1, 20]} />
        <meshStandardMaterial attach="material-0" map={bark} bumpMap={bark} bumpScale={0.06} color="#6b5c4c" roughness={1} />
        <meshStandardMaterial attach="material-1" color="#241a13" roughness={1} />
        <meshStandardMaterial attach="material-2" color="#241a13" roughness={1} />
      </mesh>
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Moon (shifts into Blood Moon crimson during killer summoning)
   ──────────────────────────────────────────────────────────── */

const MOON_CALM = new THREE.Color(1.45, 1.65, 2.05);
const MOON_BLOOD = new THREE.Color(2.25, 0.36, 0.26);
const HALO_INNER_CALM = new THREE.Color('#a7c4ee');
const HALO_INNER_BLOOD = new THREE.Color('#ee3a42');
const HALO_OUTER_CALM = new THREE.Color('#6584b3');
const HALO_OUTER_BLOOD = new THREE.Color('#9c1b28');

const Moon = ({ summonRef }) => {
  const glowMap = useMemo(() => createPuffTexture(256), []);
  const discMatRef = useRef(null);
  const innerMatRef = useRef(null);
  const outerMatRef = useRef(null);

  useFrame(() => {
    const p = summonRef ? summonRef.current : 0;
    if (discMatRef.current) discMatRef.current.color.lerpColors(MOON_CALM, MOON_BLOOD, p);
    if (innerMatRef.current) {
      innerMatRef.current.color.lerpColors(HALO_INNER_CALM, HALO_INNER_BLOOD, p);
      innerMatRef.current.opacity = 0.34 + p * 0.24;
    }
    if (outerMatRef.current) {
      outerMatRef.current.color.lerpColors(HALO_OUTER_CALM, HALO_OUTER_BLOOD, p);
      outerMatRef.current.opacity = 0.18 + p * 0.18;
    }
  });

  return (
    <group position={MOON_POS}>
      {/* Pale luminous full moon -> Blood Moon disc */}
      <mesh>
        <sphereGeometry args={[1.95, 32, 32]} />
        <meshBasicMaterial ref={discMatRef} color={[1.45, 1.65, 2.05]} toneMapped={false} fog={false} />
      </mesh>
      {/* Inner misty corona */}
      <Billboard>
        <mesh scale={10.5}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={innerMatRef}
            map={glowMap}
            color="#a7c4ee"
            transparent
            opacity={0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      </Billboard>
      {/* Wide atmospheric moonlight scattering */}
      <Billboard>
        <mesh scale={22}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={outerMatRef}
            map={glowMap}
            color="#6584b3"
            transparent
            opacity={0.18}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      </Billboard>
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Animated volumetric ground mist (moonlit blue + firelight scatter)
   ──────────────────────────────────────────────────────────── */

const fogVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fogFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform float uSeed;
  uniform float uBoost;
  uniform float uSummon;
  uniform vec2 uFirePos;
  varying vec2 vUv;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vWorld.xz * 0.13 + vec2(uSeed);
    float t = uTime * (0.042 + uBoost * 0.05 + uSummon * 0.04);
    float n = fbm(p + vec2(t, t * 0.45));
    n = fbm(p * 1.45 + n * 1.65 - vec2(t * 0.72, -t * 0.35));
    float density = smoothstep(0.32, 0.78, n);

    // Curl right up to the stump roots while leaving the wheel completely crisp
    float distCenter = length(vWorld.xz);
    float clearing = smoothstep(2.2, 4.5, distCenter);

    // Smooth radial fade + distance attenuation so mist dissolves invisibly into fogExp2
    float edge = 1.0 - smoothstep(0.24, 0.48, length(vUv - 0.5));
    float farFade = exp(-distCenter * 0.042);

    // Warm campfire scattering inside the mist + crimson Entity tint during summoning
    float distFire = length(vWorld.xz - uFirePos);
    float fireScatter = exp(-distFire * 0.34);
    vec3 baseMist = mix(uColor, vec3(0.42, 0.13, 0.18), uSummon * 0.72);
    vec3 col = mix(baseMist, vec3(0.76, 0.3, 0.09), fireScatter * (0.62 + uSummon * 0.2));

    float alpha = density * clearing * edge * farFade * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`;

const FogLayer = ({ y, seed, opacity, color, summonRef }) => {
  const matRef = useRef(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uColor: { value: new THREE.Color(color) },
      uSeed: { value: seed },
      uBoost: { value: 0 },
      uSummon: { value: 0 },
      uFirePos: { value: new THREE.Vector2(FIRE_POS[0], FIRE_POS[2]) },
    }),
    [opacity, color, seed]
  );

  useFrame((state) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    matRef.current.uniforms.uSummon.value = summonRef ? summonRef.current : 0;
  });

  return (
    <mesh position={[0, y, -3]} rotation-x={-Math.PI / 2} renderOrder={2}>
      <planeGeometry args={[76, 76, 1, 1]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={fogVertex}
        fragmentShader={fogFragment}
        transparent
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
};

/* Drifting vertical mist banks pooling tightly around the hooks and tree line */
const MIST_BANKS = [
  { p: [-4.6, 1.25, -6.0], s: [8.0, 3.2, 1], speed: 0.14, phase: 0.2, op: 0.24 },
  { p: [0.5, 1.35, -6.8], s: [9.5, 3.5, 1], speed: 0.11, phase: 1.7, op: 0.28 },
  { p: [4.5, 1.3, -5.8], s: [8.5, 3.3, 1], speed: 0.13, phase: 3.1, op: 0.24 },
  { p: [-2.4, 1.7, -10.8], s: [13.5, 4.6, 1], speed: 0.09, phase: 4.5, op: 0.28 },
  { p: [3.2, 1.75, -11.6], s: [14.0, 4.8, 1], speed: 0.08, phase: 5.9, op: 0.26 },
  { p: [-5.8, 0.9, -1.8], s: [6.5, 2.5, 1], speed: 0.16, phase: 2.3, op: 0.2 },
  { p: [5.4, 0.9, -1.5], s: [6.5, 2.5, 1], speed: 0.15, phase: 0.9, op: 0.18 },
];

const MIST_CALM = new THREE.Color('#6f8cb5');
const MIST_BLOOD = new THREE.Color('#7a2632');

const MistBanks = ({ summonRef }) => {
  const map = useMemo(() => createPuffTexture(256), []);
  const refs = useRef([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const p = summonRef ? summonRef.current : 0;
    MIST_BANKS.forEach((b, i) => {
      const m = refs.current[i];
      if (!m) return;
      m.position.x = b.p[0] + Math.sin(t * b.speed + b.phase) * 1.4;
      m.position.y = b.p[1] + Math.cos(t * b.speed * 0.7 + b.phase) * 0.18;
      m.material.color.lerpColors(MIST_CALM, MIST_BLOOD, p * 0.78);
    });
  });

  return (
    <group>
      {MIST_BANKS.map((b, i) => (
        <sprite
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          position={b.p}
          scale={b.s}
          renderOrder={2}
        >
          <spriteMaterial
            map={map}
            color="#6f8cb5"
            transparent
            opacity={b.op}
            depthWrite={false}
            fog={false}
          />
        </sprite>
      ))}
    </group>
  );
};

const GroundFog = ({ summonRef }) => (
  <group>
    <FogLayer y={0.08} seed={1.3} opacity={0.56} color="#6b88b0" summonRef={summonRef} />
    <FogLayer y={0.34} seed={7.1} opacity={0.44} color="#5d7ba3" summonRef={summonRef} />
    <FogLayer y={0.72} seed={13.7} opacity={0.3} color="#506c94" summonRef={summonRef} />
    <FogLayer y={1.25} seed={21.9} opacity={0.18} color="#466085" summonRef={summonRef} />
    <FogLayer y={1.9} seed={31.4} opacity={0.1} color="#3d5478" summonRef={summonRef} />
    <MistBanks summonRef={summonRef} />
  </group>
);

/* ────────────────────────────────────────────────────────────
   Composed environment
   ──────────────────────────────────────────────────────────── */

const Environment = ({ summonRef }) => (
  <group>
    <Ground />
    <Stump />
    <RuneSlabs />
    <DeadTrees />
    <HookPosts />
    <Rocks />
    <CampLogs />
    <Moon summonRef={summonRef} />
    <GroundFog summonRef={summonRef} />
  </group>
);

export default Environment;
