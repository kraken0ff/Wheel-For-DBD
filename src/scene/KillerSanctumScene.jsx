import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Billboard, Environment as EnvMap, Lightformer, PerformanceMonitor } from '@react-three/drei';
import {
  Bloom,
  DepthOfField,
  EffectComposer,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import KillerAltar from './KillerAltar';
import {
  createPuffTexture,
  createRuneSlabTexture,
  createRustTexture,
  mulberry32,
} from './textures';

const SANCTUM_FOG = '#191022';
const ECLIPSE_POS = [2.6, 5.2, -24];

/* ────────────────────────────────────────────────────────────
   Sky dome: deep violet-crimson crypt sky + Blood Eclipse halo
   ──────────────────────────────────────────────────────────── */

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uEclipseDir;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    vec3 mistBand = uHorizon * 1.2 + vec3(0.018, 0.005, 0.02);
    vec3 midSky = vec3(0.036, 0.014, 0.048);
    vec3 zenith = vec3(0.008, 0.005, 0.015);

    vec3 col = mix(uHorizon, mistBand, smoothstep(-0.02, 0.14, h));
    col = mix(col, midSky, smoothstep(0.1, 0.38, h));
    col = mix(col, zenith, smoothstep(0.32, 0.85, h));

    float edot = max(dot(dir, uEclipseDir), 0.0);
    float wide = pow(edot, 6.0) * 0.22;
    float tight = pow(edot, 28.0) * 0.48;
    col += vec3(0.88, 0.16, 0.24) * wide;
    col += vec3(1.0, 0.36, 0.18) * tight;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SanctumSky = () => {
  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Color(SANCTUM_FOG) },
      uEclipseDir: { value: new THREE.Vector3(...ECLIPSE_POS).normalize() },
    }),
    []
  );
  return (
    <mesh scale={95}>
      <sphereGeometry args={[1, 32, 20]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={skyVertex}
        fragmentShader={skyFragment}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
};

/* ────────────────────────────────────────────────────────────
   Blood Eclipse looming behind the gothic colonnade
   ──────────────────────────────────────────────────────────── */

const BloodEclipse = () => {
  const glowMap = useMemo(() => createPuffTexture(256), []);
  return (
    <group position={ECLIPSE_POS}>
      {/* Pitch-black inner eclipse body */}
      <mesh renderOrder={1}>
        <sphereGeometry args={[1.9, 32, 32]} />
        <meshBasicMaterial color="#050206" fog={false} />
      </mesh>
      {/* Blazing crimson-gold eclipse corona ring */}
      <Billboard>
        <mesh>
          <torusGeometry args={[2.0, 0.12, 16, 84]} />
          <meshBasicMaterial color={[2.5, 0.42, 0.26]} toneMapped={false} fog={false} />
        </mesh>
      </Billboard>
      {/* Outer glowing eclipse aura */}
      <Billboard>
        <mesh scale={13}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={glowMap}
            color="#d92438"
            transparent
            opacity={0.42}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      </Billboard>
      <Billboard>
        <mesh scale={24}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={glowMap}
            color="#6f2066"
            transparent
            opacity={0.22}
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
   Wet carved obsidian crypt floor + ruined gothic pillars
   ──────────────────────────────────────────────────────────── */

const CryptFloor = () => {
  const tex = useMemo(() => {
    const t = createRuneSlabTexture(512);
    t.map.wrapS = THREE.RepeatWrapping;
    t.map.wrapT = THREE.RepeatWrapping;
    t.map.repeat.set(16, 16);
    t.bumpMap.wrapS = THREE.RepeatWrapping;
    t.bumpMap.wrapT = THREE.RepeatWrapping;
    t.bumpMap.repeat.set(16, 16);
    return t;
  }, []);

  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[62, 72]} />
      <meshStandardMaterial
        map={tex.map}
        bumpMap={tex.bumpMap}
        bumpScale={0.05}
        color="#2a2434"
        roughness={0.54}
        metalness={0.28}
      />
    </mesh>
  );
};

const PILLARS = [
  { p: [-4.4, 0, -2.8], h: 5.4, r: 0.46, tilt: 0.03 },
  { p: [-2.6, 0, -5.2], h: 6.1, r: 0.5, tilt: -0.02 },
  { p: [0.4, 0, -6.2], h: 4.5, r: 0.48, tilt: 0.04 },
  { p: [3.2, 0, -5.0], h: 5.8, r: 0.48, tilt: -0.03 },
  { p: [5.0, 0, -2.5], h: 5.0, r: 0.45, tilt: 0.02 },
  { p: [-6.0, 0, -5.6], h: 6.4, r: 0.54, tilt: -0.04 },
];

const GothicPillars = () => {
  const stoneTex = useMemo(() => createRuneSlabTexture(512), []);
  const rustTex = useMemo(() => createRustTexture(256), []);
  return (
    <group>
      {PILLARS.map((pl, idx) => (
        <group key={idx} position={pl.p} rotation-z={pl.tilt}>
          {/* Stepped stone plinth */}
          <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
            <boxGeometry args={[pl.r * 2.5, 0.5, pl.r * 2.5]} />
            <meshStandardMaterial map={stoneTex.map} color="#262130" roughness={0.88} />
          </mesh>
          {/* Fluted octagonal stone shaft */}
          <mesh position={[0, pl.h / 2 + 0.3, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[pl.r * 0.88, pl.r, pl.h, 8]} />
            <meshStandardMaterial
              map={stoneTex.map}
              bumpMap={stoneTex.bumpMap}
              bumpScale={0.08}
              color="#2c2638"
              roughness={0.86}
            />
          </mesh>
          {/* Forged iron band */}
          <mesh position={[0, 1.9, 0]}>
            <cylinderGeometry args={[pl.r * 0.99, pl.r * 0.99, 0.18, 8]} />
            <meshStandardMaterial map={rustTex} color="#5e463a" metalness={0.78} roughness={0.5} />
          </mesh>
          {/* Broken cap */}
          <mesh position={[0, pl.h + 0.35, 0]} rotation={[0.14, idx * 1.2, 0.08]} castShadow>
            <cylinderGeometry args={[pl.r * 1.12, pl.r * 0.92, 0.32, 8]} />
            <meshStandardMaterial map={stoneTex.map} color="#25202e" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Flaming ritual braziers flanking the sanctuary
   ──────────────────────────────────────────────────────────── */

const brazierFlameVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const brazierFlameFrag = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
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
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.08;
      a *= 0.5;
    }
    return v;
  }
  void main() {
    vec2 uv = vUv;
    float t = uTime;
    float n = fbm(vec2(uv.x * 3.4 + uSeed, uv.y * 2.5 - t * 2.6));
    float n2 = fbm(vec2(uv.x * 6.2 - uSeed, uv.y * 4.0 - t * 4.1));
    float x = (uv.x - 0.5) * 2.0;
    float w = mix(0.85, 0.06, pow(clamp(uv.y, 0.0, 1.0), 0.78));
    float shape = 1.0 - smoothstep(w * 0.25, w, abs(x + (n - 0.5) * 0.55 * uv.y));
    float body = shape * (1.0 - smoothstep(0.22, 0.96, uv.y + (0.5 - n2) * 0.55)) * smoothstep(0.0, 0.12, uv.y);
    float heat = clamp(body * (0.55 + n2 * 0.9), 0.0, 1.0);
    vec3 col = mix(vec3(0.55, 0.03, 0.08), vec3(1.0, 0.26, 0.05), smoothstep(0.06, 0.42, heat));
    col = mix(col, vec3(1.0, 0.68, 0.22), smoothstep(0.45, 0.85, heat));
    col *= (0.75 + heat * 0.85);
    float alpha = smoothstep(0.06, 0.34, heat);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const Brazier = ({ position, seed, lit = false, rust }) => {
  const matRef = useRef(null);
  const lightRef = useRef(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uSeed: { value: seed } }), [seed]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (matRef.current) matRef.current.uniforms.uTime.value = t + seed;
    if (lightRef.current) {
      const fl = 1 + Math.sin(t * 8.7 + seed) * 0.09 + Math.sin(t * 14.9) * 0.05;
      lightRef.current.intensity = 28 * fl;
    }
  });

  return (
    <group position={position}>
      {/* Carved stone pedestal */}
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.34, 0.96, 8]} />
        <meshStandardMaterial color="#241f2d" roughness={0.9} />
      </mesh>
      {/* Forged iron bowl */}
      <mesh position={[0, 1.06, 0]} castShadow>
        <cylinderGeometry args={[0.42, 0.22, 0.26, 12]} />
        <meshStandardMaterial map={rust} color="#3a302d" metalness={0.86} roughness={0.44} />
      </mesh>
      {/* Glowing ember core */}
      <mesh position={[0, 1.15, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.32, 16]} />
        <meshBasicMaterial color={[1.9, 0.45, 0.14]} toneMapped={false} />
      </mesh>
      {/* Sculpted flame billboard */}
      <Billboard position={[0, 1.12, 0]} lockX lockZ>
        <mesh position={[0, 0.52, 0]} scale={[0.85, 1.15, 1]} renderOrder={5}>
          <planeGeometry args={[1, 1]} />
          <shaderMaterial
            ref={matRef}
            uniforms={uniforms}
            vertexShader={brazierFlameVert}
            fragmentShader={brazierFlameFrag}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
            fog={false}
          />
        </mesh>
      </Billboard>
      {lit && (
        <pointLight
          ref={lightRef}
          position={[0, 1.55, 0]}
          color="#ff6b2e"
          intensity={28}
          distance={14}
          decay={1.8}
        />
      )}
    </group>
  );
};

const Braziers = () => {
  const rust = useMemo(() => createRustTexture(256), []);
  return (
    <group>
      <Brazier position={[-2.35, 0, -0.75]} seed={1.3} lit rust={rust} />
      <Brazier position={[2.25, 0, -1.6]} seed={4.9} lit rust={rust} />
      <Brazier position={[-3.4, 0, -3.5]} seed={8.1} rust={rust} />
      <Brazier position={[3.3, 0, -3.4]} seed={11.7} rust={rust} />
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Hanging forged iron chains from cathedral shadows above
   ──────────────────────────────────────────────────────────── */

const HangingChain = ({ position, links = 14, rust }) => (
  <group position={position}>
    {Array.from({ length: links }, (_, i) => (
      <mesh
        key={i}
        position={[0, 5.4 - i * 0.22, 0]}
        rotation={[0, i % 2 ? Math.PI / 2 : 0, 0]}
      >
        <torusGeometry args={[0.075, 0.02, 6, 12]} />
        <meshStandardMaterial map={rust} color="#765c50" metalness={0.82} roughness={0.5} />
      </mesh>
    ))}
  </group>
);

const Chains = () => {
  const rust = useMemo(() => createRustTexture(256), []);
  return (
    <group>
      <HangingChain position={[-2.8, 0, -2.5]} links={14} rust={rust} />
      <HangingChain position={[-1.4, 0, -4.6]} links={12} rust={rust} />
      <HangingChain position={[1.9, 0, -4.0]} links={13} rust={rust} />
    </group>
  );
};

/* ────────────────────────────────────────────────────────────
   Swirling amethyst-crimson crypt floor mist & arcane dust motes
   ──────────────────────────────────────────────────────────── */

const mistVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const mistFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform float uSeed;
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
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }
  void main() {
    vec2 p = vWorld.xz * 0.16 + vec2(uSeed);
    float t = uTime * 0.045;
    float n = fbm(p + vec2(t, t * 0.4));
    n = fbm(p * 1.4 + n * 1.5 - vec2(t * 0.65, -t * 0.3));
    float density = smoothstep(0.32, 0.78, n);
    float dist = length(vWorld.xz);
    float farFade = exp(-dist * 0.055);
    float edge = 1.0 - smoothstep(0.24, 0.48, length(vUv - 0.5));
    // Warm fire glow from the two main braziers
    float b1 = exp(-length(vWorld.xz - vec2(-2.35, -0.75)) * 0.55);
    float b2 = exp(-length(vWorld.xz - vec2(2.25, -1.6)) * 0.55);
    vec3 col = mix(uColor, vec3(0.75, 0.22, 0.14), clamp((b1 + b2) * 0.6, 0.0, 0.7));
    gl_FragColor = vec4(col, density * farFade * edge * uOpacity);
  }
`;

const CryptMistLayer = ({ y, seed, opacity, color }) => {
  const matRef = useRef(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uColor: { value: new THREE.Color(color) },
      uSeed: { value: seed },
    }),
    [opacity, color, seed]
  );
  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
  });
  return (
    <mesh position={[0, y, -2]} rotation-x={-Math.PI / 2} renderOrder={2}>
      <planeGeometry args={[56, 56, 1, 1]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={mistVertex}
        fragmentShader={mistFragment}
        transparent
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
};

const MOTE_COUNT = 140;

const moteVertex = /* glsl */ `
  attribute float aLife;
  attribute float aSize;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (52.0 / -mv.z) * (1.0 - aLife * 0.45);
    gl_Position = projectionMatrix * mv;
  }
`;

const moteFragment = /* glsl */ `
  varying float vLife;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.12, d);
    float alpha = core * (1.0 - vLife) * smoothstep(0.0, 0.1, vLife);
    vec3 col = mix(vec3(1.0, 0.72, 0.36), vec3(0.95, 0.2, 0.36), vLife) * 1.9;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const createMoteSim = () => {
  const rand = mulberry32(7331);
  const positions = new Float32Array(MOTE_COUNT * 3);
  const life = new Float32Array(MOTE_COUNT);
  const size = new Float32Array(MOTE_COUNT);
  const vel = new Float32Array(MOTE_COUNT * 3);
  const speed = new Float32Array(MOTE_COUNT);
  const reset = (i, initial) => {
    positions[i * 3] = (rand() - 0.5) * 9.5;
    positions[i * 3 + 1] = 0.2 + rand() * 0.8;
    positions[i * 3 + 2] = (rand() - 0.5) * 8.0 - 1.5;
    vel[i * 3] = (rand() - 0.5) * 0.22;
    vel[i * 3 + 1] = 0.42 + rand() * 0.65;
    vel[i * 3 + 2] = (rand() - 0.5) * 0.2;
    life[i] = initial ? rand() : 0;
    speed[i] = 0.12 + rand() * 0.2;
    size[i] = 0.5 + rand() * 1.15;
  };
  for (let i = 0; i < MOTE_COUNT; i += 1) reset(i, true);
  return { positions, life, size, vel, speed, reset };
};

const stepMotes = (sim, dt, t) => {
  const { positions, life, vel, speed, reset } = sim;
  for (let i = 0; i < MOTE_COUNT; i += 1) {
    life[i] += dt * speed[i];
    if (life[i] >= 1) {
      reset(i, false);
      continue;
    }
    const ix = i * 3;
    positions[ix] += (vel[ix] + Math.sin(t * 1.1 + i) * 0.14) * dt;
    positions[ix + 1] += vel[ix + 1] * dt;
    positions[ix + 2] += (vel[ix + 2] + Math.cos(t * 0.9 + i) * 0.12) * dt;
  }
};

const CryptMotes = () => {
  const ptsRef = useRef(null);
  const sim = useMemo(() => createMoteSim(), []);
  useFrame((state, delta) => {
    if (!ptsRef.current) return;
    stepMotes(sim, Math.min(delta, 0.05), state.clock.elapsedTime);
    ptsRef.current.geometry.attributes.position.needsUpdate = true;
    ptsRef.current.geometry.attributes.aLife.needsUpdate = true;
  });
  return (
    <points ref={ptsRef} frustumCulled={false} renderOrder={6}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[sim.positions, 3]} />
        <bufferAttribute attach="attributes-aLife" args={[sim.life, 1]} />
        <bufferAttribute attach="attributes-aSize" args={[sim.size, 1]} />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={moteVertex}
        fragmentShader={moteFragment}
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
   Sanctum cinematic camera rig (low mist entrance -> altar showcase)
   ──────────────────────────────────────────────────────────── */

const INTRO_POS = new THREE.Vector3(2.6, 1.4, 7.6);
const INTRO_LOOK = new THREE.Vector3(0.6, 1.65, 0);
const HERO_POS = new THREE.Vector3(1.52, 2.08, 4.88);
const HERO_LOOK = new THREE.Vector3(1.08, 1.82, 0);

const tmpP = new THREE.Vector3();
const tmpL = new THREE.Vector3();

const driveSanctumCamera = (camera, look, target, lookTarget, lambda, dt, fov) => {
  camera.position.x = THREE.MathUtils.damp(camera.position.x, target.x, lambda, dt);
  camera.position.y = THREE.MathUtils.damp(camera.position.y, target.y, lambda, dt);
  camera.position.z = THREE.MathUtils.damp(camera.position.z, target.z, lambda, dt);
  look.x = THREE.MathUtils.damp(look.x, lookTarget.x, lambda, dt);
  look.y = THREE.MathUtils.damp(look.y, lookTarget.y, lambda, dt);
  look.z = THREE.MathUtils.damp(look.z, lookTarget.z, lambda, dt);
  camera.lookAt(look);
  camera.fov = THREE.MathUtils.damp(camera.fov, fov, 2.2, dt);
  camera.updateProjectionMatrix();
};

const placeSanctumCamera = (camera, pos) => camera.position.copy(pos);

const SanctumCameraRig = ({ reducedMotion }) => {
  const camera = useThree((s) => s.camera);
  const lookRef = useRef(INTRO_LOOK.clone());

  useEffect(() => {
    if (reducedMotion) {
      placeSanctumCamera(camera, HERO_POS);
      lookRef.current.copy(HERO_LOOK);
    } else {
      placeSanctumCamera(camera, INTRO_POS);
    }
  }, [camera, reducedMotion]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const narrow = state.size.width / state.size.height < 1.05;
    tmpP.copy(HERO_POS);
    tmpL.copy(HERO_LOOK);
    if (narrow) {
      tmpP.set(0.1, 2.45, 6.45);
      tmpL.set(0, 1.12, 0);
    }
    if (!reducedMotion) {
      const t = state.clock.elapsedTime;
      tmpP.x += state.pointer.x * 0.24 + Math.sin(t * 0.22) * 0.05;
      tmpP.y += state.pointer.y * 0.12 + Math.sin(t * 0.18) * 0.025;
    }
    const fov = narrow ? 48 : 43;
    driveSanctumCamera(state.camera, lookRef.current, tmpP, tmpL, 1.85, dt, fov);
  });
  return null;
};

const RiseDriver = ({ summonRef }) => {
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    summonRef.current = THREE.MathUtils.damp(summonRef.current, 1, 2.2, dt);
  });
  return null;
};

/* ────────────────────────────────────────────────────────────
   Root Sanctum Scene
   ──────────────────────────────────────────────────────────── */

const SanctumContents = ({ killerName, reducedMotion, highQuality }) => {
  const summonRef = useRef(reducedMotion ? 1 : 0);

  return (
    <>
      <color attach="background" args={[SANCTUM_FOG]} />
      <fogExp2 attach="fog" args={[SANCTUM_FOG, 0.058]} />
      <SanctumSky />
      <hemisphereLight args={['#6b4588', '#140a10', 0.68]} />
      <directionalLight
        position={[-7, 11, -14]}
        color="#d85b6d"
        intensity={1.5}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0008}
      />
      <directionalLight position={[9, 7, 8]} color="#9d7fd4" intensity={0.55} />

      <EnvMap resolution={256} frames={1} environmentIntensity={0.85}>
        <Lightformer form="rect" intensity={6} color="#ff7236" position={[-6, 2.5, -2]} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={3.4} color="#a466e0" position={[7, 6, -6]} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#ffe0bd" position={[0, 8, 5]} rotation-x={Math.PI / 2} scale={[7, 7, 1]} />
        <Lightformer form="ring" intensity={2.0} color="#ff2a3c" position={[-4, 4, -8]} scale={4} />
      </EnvMap>

      <RiseDriver summonRef={summonRef} />
      <SanctumCameraRig reducedMotion={reducedMotion} />

      <CryptFloor />
      <GothicPillars />
      <Braziers />
      <Chains />
      <BloodEclipse />
      <CryptMistLayer y={0.08} seed={2.1} opacity={0.5} color="#4d2c68" />
      <CryptMistLayer y={0.42} seed={9.4} opacity={0.34} color="#3d1e4c" />
      <CryptMistLayer y={0.95} seed={17.2} opacity={0.18} color="#2e1538" />
      <CryptMotes />

      <KillerAltar
        active
        killerName={killerName}
        summonRef={summonRef}
        position={[0, 0, 0]}
        baseRotY={0.22}
      />

      {highQuality ? (
        <EffectComposer multisampling={4}>
          <DepthOfField target={[0, 1.82, 0]} worldFocusRange={7.5} bokehScale={1.7} />
          <Bloom mipmapBlur intensity={0.78} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.7} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.24} darkness={0.72} eskil={false} />
          <Noise opacity={0.04} premultiply />
        </EffectComposer>
      ) : (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.88} luminanceSmoothing={0.2} radius={0.65} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.24} darkness={0.72} eskil={false} />
        </EffectComposer>
      )}
    </>
  );
};

const KillerSanctumScene = ({ killerName, onReady }) => {
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, 1.6));
  const [highQuality, setHighQuality] = useState(true);

  return (
    <Canvas
      className="scene-canvas"
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 45, near: 0.1, far: 140, position: [2.4, 1.35, 7.1] }}
      eventSource={typeof document !== 'undefined' ? document.getElementById('root') : undefined}
      eventPrefix="client"
      onCreated={() => onReady?.()}
    >
      <PerformanceMonitor
        onDecline={() => {
          setDpr(1);
          setHighQuality(false);
        }}
        flipflops={2}
      />
      <Suspense fallback={null}>
        <SanctumContents
          killerName={killerName}
          reducedMotion={reducedMotion}
          highQuality={highQuality}
        />
      </Suspense>
    </Canvas>
  );
};

export default memo(KillerSanctumScene);
