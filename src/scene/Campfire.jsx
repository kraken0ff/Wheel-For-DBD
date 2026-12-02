import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createBarkTexture,
  createCoalBedTexture,
  createPuffTexture,
  mulberry32,
} from './textures';
import { FIRE_POS } from './sceneConfig';

/* ────────────────────────────────────────────────────────────
   Shared GLSL noise
   ──────────────────────────────────────────────────────────── */

const NOISE = /* glsl */ `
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
      p *= 2.07;
      a *= 0.5;
    }
    return v;
  }
`;

/* ────────────────────────────────────────────────────────────
   Sculpted multi-tongue flame shader (rich orange-red, no white blowout)
   ──────────────────────────────────────────────────────────── */

const flameVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const flameFragment = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uIntensity;
  uniform float uGain;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 uv = vUv;
    float t = uTime;

    // Domain-warped upward turbulence creates jagged dancing flame tongues
    float warp = fbm(vec2(uv.x * 2.8 + uSeed, uv.y * 2.2 - t * 2.3));
    float licks = fbm(vec2(uv.x * 5.6 - uSeed * 1.3 + (warp - 0.5) * 0.9, uv.y * 3.6 - t * 3.8));
    float fine = fbm(vec2(uv.x * 10.5 + uSeed * 2.1, uv.y * 5.5 - t * 5.2));

    float x = (uv.x - 0.5) * 2.0;
    float sway = (warp - 0.5) * 0.65 * pow(uv.y, 0.75);
    // Taper naturally while letting turbulent licks carve multiple peaks
    float width = mix(0.86, 0.08, pow(clamp(uv.y, 0.0, 1.0), 0.78));
    float edgeMask = 1.0 - smoothstep(width * 0.22, width, abs(x + sway));

    // Carve vertical gaps & flickering detached tips near top
    float heightMask = 1.0 - smoothstep(0.18, 0.96, uv.y + (0.5 - licks) * 0.62);
    float baseFade = smoothstep(0.0, 0.11, uv.y);
    float body = edgeMask * heightMask * baseFade;

    // Combine heat with turbulent licks so dark hollows appear inside the flames
    float heat = clamp(body * (0.45 + licks * 0.85 + fine * 0.35), 0.0, 1.0);
    // Hot golden core concentrated in the lower heart of the fire
    float coreHot = heat * (1.0 - uv.y * 0.62);

    vec3 deepRed = vec3(0.45, 0.03, 0.005);
    vec3 fieryOrange = vec3(1.0, 0.24, 0.02);
    vec3 amberGold = vec3(1.0, 0.58, 0.12);
    vec3 brightCore = vec3(1.0, 0.86, 0.48);

    vec3 col = mix(deepRed, fieryOrange, smoothstep(0.05, 0.36, heat));
    col = mix(col, amberGold, smoothstep(0.36, 0.72, heat));
    col = mix(col, brightCore, smoothstep(0.68, 0.95, coreHot));
    col *= uGain * (0.65 + heat * 0.85) * uIntensity;

    float alpha = smoothstep(0.06, 0.34, heat);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const Flame = ({ position, scale, seed, gain = 0.58, additive = true, boostRef }) => {
  const matRef = useRef(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSeed: { value: seed },
      uIntensity: { value: 1 },
      uGain: { value: gain },
    }),
    [seed, gain]
  );

  useFrame((state) => {
    if (!matRef.current) return;
    const boost = boostRef.current;
    matRef.current.uniforms.uTime.value = state.clock.elapsedTime * (1 + boost * 0.55) + seed;
    matRef.current.uniforms.uIntensity.value = 1 + boost * 0.45;
  });

  return (
    <Billboard position={position} lockX lockZ>
      <mesh scale={scale} position={[0, scale[1] / 2, 0]} renderOrder={additive ? 5 : 4}>
        <planeGeometry args={[1, 1, 1, 1]} />
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          vertexShader={flameVertex}
          fragmentShader={flameFragment}
          transparent
          depthWrite={false}
          blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending}
          toneMapped={false}
          fog={false}
        />
      </mesh>
    </Billboard>
  );
};

/* ────────────────────────────────────────────────────────────
   Rising embers (CPU-simulated points, GPU-shaded)
   ──────────────────────────────────────────────────────────── */

const EMBER_COUNT = 260;

const emberVertex = /* glsl */ `
  attribute float aLife;
  attribute float aSize;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (56.0 / -mv.z) * (1.0 - aLife * 0.55);
    gl_Position = projectionMatrix * mv;
  }
`;

const emberFragment = /* glsl */ `
  varying float vLife;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float core = smoothstep(0.5, 0.14, d);
    float alpha = core * (1.0 - vLife) * smoothstep(0.0, 0.07, vLife);
    vec3 hot = vec3(1.0, 0.84, 0.42);
    vec3 cool = vec3(1.0, 0.24, 0.03);
    vec3 col = mix(hot, cool, vLife) * (2.1 - vLife * 1.1);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const createEmberSim = () => {
  const rand = mulberry32(2024);
  const positions = new Float32Array(EMBER_COUNT * 3);
  const life = new Float32Array(EMBER_COUNT);
  const size = new Float32Array(EMBER_COUNT);
  const vel = new Float32Array(EMBER_COUNT * 3);
  const speed = new Float32Array(EMBER_COUNT);
  const reset = (i, initial) => {
    positions[i * 3] = FIRE_POS[0] + (rand() - 0.5) * 0.72;
    positions[i * 3 + 1] = 0.28 + rand() * 0.42;
    positions[i * 3 + 2] = FIRE_POS[2] + (rand() - 0.5) * 0.72;
    // Gentle breeze drifts a subset of embers rightwards toward the wheel clearing
    vel[i * 3] = (rand() - 0.22) * 0.72;
    vel[i * 3 + 1] = 0.85 + rand() * 1.55;
    vel[i * 3 + 2] = (rand() - 0.32) * 0.55;
    life[i] = initial ? rand() : 0;
    speed[i] = 0.16 + rand() * 0.3;
    size[i] = 0.5 + rand() * 1.25;
  };
  for (let i = 0; i < EMBER_COUNT; i += 1) reset(i, true);
  return { positions, life, size, vel, speed, reset };
};

/** Advances the ember simulation in place (module-level so the sim buffers stay mutable). */
const stepEmbers = (sim, dt, boost, t) => {
  const { positions, life, vel, speed, reset } = sim;
  for (let i = 0; i < EMBER_COUNT; i += 1) {
    life[i] += dt * speed[i] * (1 + boost * 1.35);
    if (life[i] >= 1) {
      reset(i, false);
      continue;
    }
    const ix = i * 3;
    const swirl = Math.sin(t * 1.7 + i) * 0.36;
    positions[ix] += (vel[ix] + swirl + 0.18) * dt * (1 + boost);
    positions[ix + 1] += vel[ix + 1] * dt * (1 + boost * 0.75);
    positions[ix + 2] += (vel[ix + 2] + Math.cos(t * 1.3 + i) * 0.28) * dt * (1 + boost);
  }
};

const Embers = ({ boostRef }) => {
  const pointsRef = useRef(null);
  const sim = useMemo(() => createEmberSim(), []);

  useFrame((state, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    stepEmbers(sim, Math.min(delta, 0.05), boostRef.current, state.clock.elapsedTime);
    pts.geometry.attributes.position.needsUpdate = true;
    pts.geometry.attributes.aLife.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} frustumCulled={false} renderOrder={6}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[sim.positions, 3]} />
        <bufferAttribute attach="attributes-aLife" args={[sim.life, 1]} />
        <bufferAttribute attach="attributes-aSize" args={[sim.size, 1]} />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={emberVertex}
        fragmentShader={emberFragment}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
        fog={false}
      />
    </points>
  );
};

/* ────────────────────────────────────────────────────────────
   Smoke column (soft fire-warmed sprites)
   ──────────────────────────────────────────────────────────── */

const SMOKE_COUNT = 14;

const Smoke = () => {
  const map = useMemo(() => createPuffTexture(), []);
  const refs = useRef([]);
  const puffs = useMemo(() => {
    const rand = mulberry32(55);
    return Array.from({ length: SMOKE_COUNT }, (_, i) => ({
      offset: i / SMOKE_COUNT,
      drift: (rand() - 0.5) * 0.65,
      spin: (rand() - 0.5) * 0.35,
    }));
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    puffs.forEach((p, i) => {
      const s = refs.current[i];
      if (!s) return;
      const life = (t * 0.068 + p.offset) % 1;
      s.position.set(
        FIRE_POS[0] + p.drift * life * 2.2 + life * 1.5,
        1.25 + life * 6.2,
        FIRE_POS[2] + Math.sin(t * 0.3 + i) * 0.3 * life
      );
      const scale = 1.15 + life * 4.0;
      s.scale.set(scale, scale, 1);
      s.material.opacity = Math.sin(life * Math.PI) * 0.26;
      s.material.rotation = p.spin * t;
    });
  });

  return (
    <group>
      {puffs.map((p, i) => (
        <sprite
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          renderOrder={4}
        >
          <spriteMaterial map={map} color="#4d484b" transparent depthWrite={false} opacity={0} />
        </sprite>
      ))}
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Fire pit: craggy basalt stones, charred logs, glowing coal mound
   ──────────────────────────────────────────────────────────── */

const FirePit = ({ boostRef }) => {
  const coalMatRef = useRef(null);
  const bark = useMemo(() => createBarkTexture(512, 256), []);
  const coalTex = useMemo(() => createCoalBedTexture(512), []);

  const stoneGeo = useMemo(() => {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 2));
    const pos = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      v.multiplyScalar(
        1 +
          Math.sin(v.x * 3.4) * Math.cos(v.z * 2.9) * 0.22 +
          Math.sin(v.y * 5.7) * 0.08
      );
      if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.25;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const coalGeo = useMemo(() => {
    // Low uneven ash & coal mound instead of a flat disc
    const g = new THREE.CircleGeometry(0.76, 36);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      const r = Math.hypot(v.x, v.z) / 0.76;
      const mound = Math.max(0, 1 - r * r) * 0.16;
      const bump = (Math.sin(v.x * 11) * Math.cos(v.z * 13)) * 0.025 * (1 - r);
      pos.setY(i, 0.025 + mound + bump);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const stones = useMemo(() => {
    const rand = mulberry32(808);
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const s = 0.14 + rand() * 0.09;
      const dist = 0.74 + rand() * 0.14;
      return {
        key: i,
        p: [Math.cos(a) * dist, s * 0.34, Math.sin(a) * dist],
        s: [s * (1.2 + rand() * 0.5), s * (0.65 + rand() * 0.4), s * (0.95 + rand() * 0.35)],
        r: [(rand() - 0.5) * 0.4, rand() * Math.PI * 2, (rand() - 0.5) * 0.4],
      };
    });
  }, []);

  const logs = useMemo(() => {
    const rand = mulberry32(512);
    return [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const a = (i / 7) * Math.PI * 2 + (rand() - 0.5) * 0.3;
      const low = i >= 5;
      return {
        key: i,
        position: [
          Math.cos(a) * (low ? 0.32 : 0.22),
          low ? 0.14 : 0.26 + rand() * 0.08,
          Math.sin(a) * (low ? 0.32 : 0.22),
        ],
        rotation: low
          ? [Math.PI / 2 - 0.18, a + 0.5, 0]
          : [Math.sin(a) * (0.88 + rand() * 0.22), rand() * 0.4, -Math.cos(a) * (0.88 + rand() * 0.22)],
        rTop: 0.055 + rand() * 0.025,
        rBot: 0.075 + rand() * 0.03,
        len: 0.8 + rand() * 0.32,
      };
    });
  }, []);

  useFrame((state) => {
    if (!coalMatRef.current) return;
    const t = state.clock.elapsedTime;
    const flicker = 0.82 + Math.sin(t * 7.3) * 0.12 + Math.sin(t * 13.1) * 0.08;
    coalMatRef.current.emissiveIntensity = (2.1 + boostRef.current * 1.4) * flicker;
  });

  return (
    <group>
      {stones.map((s) => (
        <mesh key={s.key} geometry={stoneGeo} position={s.p} scale={s.s} rotation={s.r} castShadow receiveShadow>
          <meshStandardMaterial color="#1f1e20" roughness={0.95} />
        </mesh>
      ))}
      {logs.map((l) => (
        <mesh key={l.key} position={l.position} rotation={l.rotation} castShadow receiveShadow>
          <cylinderGeometry args={[l.rTop, l.rBot, l.len, 9]} />
          <meshStandardMaterial
            map={bark}
            bumpMap={bark}
            bumpScale={0.05}
            color="#241913"
            roughness={0.98}
            emissive="#ff420c"
            emissiveIntensity={0.22}
          />
        </mesh>
      ))}
      <mesh geometry={coalGeo} receiveShadow>
        <meshStandardMaterial
          ref={coalMatRef}
          map={coalTex.map}
          emissive="#ffffff"
          emissiveMap={coalTex.emissiveMap}
          emissiveIntensity={2.1}
          roughness={0.98}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  );
};

const FireLight = ({ boostRef }) => {
  const lightRef = useRef(null);
  const fillRef = useRef(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const flicker =
      1 +
      Math.sin(t * 9.1) * 0.08 +
      Math.sin(t * 15.7 + 1.3) * 0.06 +
      Math.sin(t * 3.3) * 0.05;
    const boost = boostRef.current;
    if (lightRef.current) {
      lightRef.current.intensity = (66 + boost * 40) * flicker;
      lightRef.current.position.x = FIRE_POS[0] + Math.sin(t * 5.1) * 0.05;
      lightRef.current.position.z = FIRE_POS[2] + Math.cos(t * 4.3) * 0.05;
    }
    if (fillRef.current) fillRef.current.intensity = (16 + boost * 10) * flicker;
  });
  return (
    <>
      <pointLight
        ref={lightRef}
        position={[FIRE_POS[0], 1.25, FIRE_POS[2]]}
        color="#ff8533"
        intensity={66}
        distance={28}
        decay={1.68}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0015}
        shadow-radius={6}
      />
      <pointLight
        ref={fillRef}
        position={[FIRE_POS[0] - 0.5, 0.55, FIRE_POS[2] + 0.85]}
        color="#ff5318"
        intensity={16}
        distance={10}
        decay={2}
      />
    </>
  );
};

/* ────────────────────────────────────────────────────────────
   Composed campfire
   ──────────────────────────────────────────────────────────── */

const Campfire = ({ boostRef }) => (
  <group>
    <group position={FIRE_POS}>
      <FirePit boostRef={boostRef} />
      {/* Base crimson-orange flame core (normal blended so tongues keep depth) */}
      <Flame position={[0, 0.14, -0.02]} scale={[1.38, 1.85, 1]} seed={1.1} gain={1.05} additive={false} boostRef={boostRef} />
      {/* Sculpted additive tongues layered with controlled gain (no white blowout) */}
      <Flame position={[0.16, 0.12, 0.08]} scale={[1.05, 1.55, 1]} seed={4.7} gain={0.54} additive boostRef={boostRef} />
      <Flame position={[-0.18, 0.12, -0.04]} scale={[0.98, 1.42, 1]} seed={8.3} gain={0.48} additive boostRef={boostRef} />
      <Flame position={[0.02, 0.14, 0.12]} scale={[0.78, 1.15, 1]} seed={12.9} gain={0.44} additive boostRef={boostRef} />
    </group>
    <FireLight boostRef={boostRef} />
    <Embers boostRef={boostRef} />
    <Smoke />
  </group>
);

export default Campfire;
