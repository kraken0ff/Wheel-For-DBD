import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ALTAR_POS } from './sceneConfig';
import { createRitualCircleTexture, createRuneSlabTexture, mulberry32 } from './textures';
import { getKillerPortraitUrl } from '../lib/game';

/* Fully transparent 1x1 stand-in so the portrait material's shader program is
   compiled up-front (alphaTest discards it) instead of on the first reveal. */
const PORTRAIT_PLACEHOLDER = (() => {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
})();

/* Frames the hidden altar is rendered (sunk underground, all lights at 0) right
   after mount so shaders, shadow-depth programs and textures are warm before the
   first summon instead of stalling the reveal. */
const WARMUP_FRAMES = 3;

/* ────────────────────────────────────────────────────────────
   Procedural 3D geometries: gothic stele, gold frame, Entity claws
   ──────────────────────────────────────────────────────────── */

const buildSteleGeometry = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.84, 0.0);
  s.lineTo(0.84, 0.0);
  s.lineTo(1.02, 0.72);
  s.lineTo(1.04, 2.52);
  s.lineTo(0.68, 2.94);
  s.lineTo(0.0, 3.16);
  s.lineTo(-0.68, 2.94);
  s.lineTo(-1.04, 2.52);
  s.lineTo(-1.02, 0.72);
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  g.translate(0, 0, -0.12);
  return g;
};

const buildGoldFrameGeometry = () => {
  const outer = new THREE.Shape();
  const ow = 0.86;
  const oh = 0.86;
  const oc = 0.14;
  outer.moveTo(-ow + oc, -oh);
  outer.lineTo(ow - oc, -oh);
  outer.lineTo(ow, -oh + oc);
  outer.lineTo(ow, oh - oc);
  outer.lineTo(ow - oc, oh);
  outer.lineTo(-ow + oc, oh);
  outer.lineTo(-ow, oh - oc);
  outer.lineTo(-ow, -oh + oc);
  outer.closePath();

  const iw = 0.72;
  const ih = 0.72;
  const ic = 0.1;
  const hole = new THREE.Path();
  hole.moveTo(-iw + ic, -ih);
  hole.lineTo(-iw, -ih + ic);
  hole.lineTo(-iw, ih - ic);
  hole.lineTo(-iw + ic, ih);
  hole.lineTo(iw - ic, ih);
  hole.lineTo(iw, ih - ic);
  hole.lineTo(iw, -ih + ic);
  hole.lineTo(iw - ic, -ih);
  hole.closePath();
  outer.holes.push(hole);

  const g = new THREE.ExtrudeGeometry(outer, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  return g;
};

/** Tapered curved Entity spider-claw mesh along a 3D spline. */
const buildTaperedClaw = (pts, baseRadius = 0.085, radialSegs = 7, tubularSegs = 26) => {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  const v = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i += 1) {
    const t = i / tubularSegs;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Taper sharply to a needle spike at tip, with slight chitin ridge swell near midpoint
    const r = baseRadius * Math.pow(1 - t, 1.35) * (1 + Math.sin(t * Math.PI * 3) * 0.14);

    for (let j = 0; j <= radialSegs; j += 1) {
      const a = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      v.copy(center)
        .addScaledVector(N, cos * r)
        .addScaledVector(B, sin * r);
      positions.push(v.x, v.y, v.z);
      uvs.push(j / radialSegs, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
};

const CLAW_SPECS = [
  // Left curling spider-like Entity claws (thicker, jagged gothic silhouette)
  {
    pts: [[-0.92, 0.0, -0.04], [-1.52, 0.75, 0.16], [-1.42, 1.65, 0.34], [-1.06, 2.48, 0.36], [-0.54, 3.04, 0.18]],
    r: 0.145,
    phase: 0.2,
  },
  {
    pts: [[-1.08, 0.0, 0.22], [-1.72, 0.62, 0.42], [-1.56, 1.38, 0.48], [-1.08, 1.88, 0.38]],
    r: 0.115,
    phase: 1.4,
  },
  {
    pts: [[-0.78, 0.0, -0.28], [-1.58, 1.12, -0.22], [-1.78, 2.28, -0.02], [-1.18, 3.24, 0.1]],
    r: 0.128,
    phase: 2.6,
  },
  {
    pts: [[-0.92, 0.08, 0.36], [-1.28, 0.66, 0.64], [-0.88, 1.24, 0.52]],
    r: 0.088,
    phase: 3.5,
  },
  // Right curling claws (asymmetric gothic menace)
  {
    pts: [[0.92, 0.0, -0.06], [1.56, 0.82, 0.18], [1.46, 1.78, 0.34], [1.08, 2.56, 0.34], [0.5, 3.12, 0.14]],
    r: 0.145,
    phase: 0.9,
  },
  {
    pts: [[1.06, 0.0, 0.24], [1.68, 0.58, 0.44], [1.5, 1.32, 0.5], [1.02, 1.82, 0.4]],
    r: 0.112,
    phase: 2.1,
  },
  {
    pts: [[0.82, 0.0, -0.26], [1.62, 1.18, -0.2], [1.74, 2.38, 0.0], [1.1, 3.3, 0.12]],
    r: 0.128,
    phase: 3.2,
  },
  {
    pts: [[0.88, 0.08, 0.38], [1.24, 0.64, 0.64], [0.84, 1.18, 0.5]],
    r: 0.086,
    phase: 4.4,
  },
];

/* ────────────────────────────────────────────────────────────
   Swirling crimson backing mist inside the portrait recess
   ──────────────────────────────────────────────────────────── */

const backingVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const backingFragment = /* glsl */ `
  uniform float uTime;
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
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }
  void main() {
    vec2 uv = vUv;
    float t = uTime * 0.35;
    float n = fbm(vec2(uv.x * 3.0 + t * 0.4, uv.y * 2.6 - t * 0.9));
    float n2 = fbm(vec2(uv.x * 5.5 - n, uv.y * 4.5 - t * 1.2));
    float r = length((uv - vec2(0.5, 0.46)) * vec2(1.15, 1.0));
    float vignette = smoothstep(0.92, 0.14, r);
    float glow = vignette * (0.35 + n2 * 0.85);
    vec3 dark = vec3(0.03, 0.015, 0.02);
    vec3 blood = vec3(0.55, 0.06, 0.08);
    vec3 ember = vec3(0.95, 0.32, 0.1);
    vec3 col = mix(dark, blood, smoothstep(0.1, 0.65, glow));
    col = mix(col, ember, smoothstep(0.68, 1.05, glow) * 0.6);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ────────────────────────────────────────────────────────────
   Rising crimson ember vortex around the summoning monolith
   ──────────────────────────────────────────────────────────── */

const VORTEX_COUNT = 100;

const vortexVertex = /* glsl */ `
  attribute float aLife;
  attribute float aSize;
  uniform float uStrength;
  varying float vLife;
  varying float vStrength;
  void main() {
    vLife = aLife;
    vStrength = uStrength;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (58.0 / -mv.z) * (1.0 - aLife * 0.55) * uStrength;
    gl_Position = projectionMatrix * mv;
  }
`;

const vortexFragment = /* glsl */ `
  varying float vLife;
  varying float vStrength;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.12, d);
    float alpha = core * (1.0 - vLife) * smoothstep(0.0, 0.1, vLife) * vStrength;
    vec3 hot = vec3(1.0, 0.72, 0.35);
    vec3 blood = vec3(1.0, 0.16, 0.18);
    vec3 col = mix(hot, blood, vLife) * 2.1;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const createVortexSim = () => {
  const rand = mulberry32(9991);
  const positions = new Float32Array(VORTEX_COUNT * 3);
  const life = new Float32Array(VORTEX_COUNT);
  const size = new Float32Array(VORTEX_COUNT);
  const angle = new Float32Array(VORTEX_COUNT);
  const radius = new Float32Array(VORTEX_COUNT);
  const speed = new Float32Array(VORTEX_COUNT);
  const rise = new Float32Array(VORTEX_COUNT);
  const reset = (i, initial) => {
    angle[i] = rand() * Math.PI * 2;
    radius[i] = 0.8 + rand() * 1.15;
    speed[i] = 0.2 + rand() * 0.28;
    rise[i] = 2.6 + rand() * 1.8;
    size[i] = 0.55 + rand() * 1.25;
    life[i] = initial ? rand() : 0;
  };
  for (let i = 0; i < VORTEX_COUNT; i += 1) reset(i, true);
  return { positions, life, size, angle, radius, speed, rise, reset };
};

const stepAltarEmbers = (sim, dt) => {
  const { positions, life, angle, radius, speed, rise, reset } = sim;
  for (let i = 0; i < VORTEX_COUNT; i += 1) {
    life[i] += dt * speed[i];
    if (life[i] >= 1) {
      reset(i, false);
    }
    const l = life[i];
    const a = angle[i] + l * 3.4;
    const r = radius[i] * (1 - l * 0.28);
    const ix = i * 3;
    positions[ix] = Math.cos(a) * r;
    positions[ix + 1] = 0.1 + l * rise[i];
    positions[ix + 2] = Math.sin(a) * r;
  }
};

/* ────────────────────────────────────────────────────────────
   Main 3D Killer Summoning Altar
   ──────────────────────────────────────────────────────────── */

const KillerAltar = ({ active, killerName, summonRef, position = ALTAR_POS, baseRotY = 0.26 }) => {
  const groupRef = useRef(null);
  const steleGroupRef = useRef(null);
  const sigilRef = useRef(null);
  const sigilMatRef = useRef(null);
  const keyLightRef = useRef(null);
  const rimLightRef = useRef(null);
  const backingMatRef = useRef(null);
  const vortexPtsRef = useRef(null);
  const vortexMatRef = useRef(null);
  const clawRefs = useRef([]);
  const warmupRef = useRef(WARMUP_FRAMES);

  const steleGeo = useMemo(() => buildSteleGeometry(), []);
  const frameGeo = useMemo(() => buildGoldFrameGeometry(), []);
  const clawGeos = useMemo(() => CLAW_SPECS.map((c) => buildTaperedClaw(c.pts, c.r)), []);
  const stoneTex = useMemo(() => createRuneSlabTexture(512), []);
  const sigilTex = useMemo(() => createRitualCircleTexture(512), []);
  const vortexSim = useMemo(() => createVortexSim(), []);

  const backingUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  const vortexUniforms = useMemo(() => ({ uStrength: { value: 0 } }), []);

  // Load same-origin local WebP killer portrait directly into WebGL PBR texture
  const [portraitTex, setPortraitTex] = useState(null);
  const portraitUrl = killerName ? getKillerPortraitUrl(killerName) : null;

  useEffect(() => {
    if (!portraitUrl) return undefined;
    let alive = true;
    const loader = new THREE.TextureLoader();
    loader.load(
      portraitUrl,
      (tex) => {
        if (!alive) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        setPortraitTex((prev) => {
          if (prev && prev !== tex) prev.dispose();
          return tex;
        });
      },
      undefined,
      () => {
        if (alive) {
          setPortraitTex((prev) => {
            if (prev) prev.dispose();
            return null;
          });
        }
      }
    );
    return () => {
      alive = false;
    };
  }, [portraitUrl]);

  useEffect(
    () => () => {
      setPortraitTex((prev) => {
        if (prev) prev.dispose();
        return null;
      });
    },
    []
  );

  const mats = useMemo(
    () => ({
      obsidian: new THREE.MeshStandardMaterial({
        map: stoneTex.map,
        bumpMap: stoneTex.bumpMap,
        bumpScale: 0.08,
        color: '#2c303a',
        roughness: 0.72,
        metalness: 0.25,
      }),
      gold: new THREE.MeshStandardMaterial({
        color: '#dfa94f',
        metalness: 0.96,
        roughness: 0.24,
      }),
      goldDark: new THREE.MeshStandardMaterial({
        color: '#8f6424',
        metalness: 0.94,
        roughness: 0.36,
      }),
      iron: new THREE.MeshStandardMaterial({
        color: '#1b1d24',
        metalness: 0.88,
        roughness: 0.42,
      }),
      claw: new THREE.MeshStandardMaterial({
        color: '#181014',
        roughness: 0.34,
        metalness: 0.32,
        emissive: '#a6141a',
        emissiveIntensity: 0.75,
      }),
      ruby: new THREE.MeshPhysicalMaterial({
        color: '#e0142e',
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1,
        emissive: '#ff1f36',
        emissiveIntensity: 1.5,
      }),
    }),
    [stoneTex]
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const p = summonRef.current;

    const warming = warmupRef.current > 0;
    if (warming) warmupRef.current -= 1;
    if (groupRef.current) {
      groupRef.current.visible = warming || p > 0.005 || active;
    }
    if (p <= 0.005 && !active) {
      // Lights stay in the scene permanently (constant light count = no global
      // shader recompile on summon); they are simply dark while idle.
      if (keyLightRef.current) keyLightRef.current.intensity = 0;
      if (rimLightRef.current) rimLightRef.current.intensity = 0;
      return;
    }

    // Smooth heavy stone emergence + gentle hover + subtle cursor-following 3D tilt
    const eased = 1 - Math.pow(1 - Math.min(1, p), 3);
    if (steleGroupRef.current) {
      const floatY = Math.sin(t * 1.15) * 0.045 * eased;
      steleGroupRef.current.position.y = -3.85 * (1 - eased) + floatY;
      const targetRotY = baseRotY + state.pointer.x * 0.14 * eased;
      const targetRotX = -state.pointer.y * 0.055 * eased;
      steleGroupRef.current.rotation.y = THREE.MathUtils.damp(
        steleGroupRef.current.rotation.y,
        targetRotY,
        4.5,
        dt
      );
      steleGroupRef.current.rotation.x = THREE.MathUtils.damp(
        steleGroupRef.current.rotation.x,
        targetRotX,
        4.5,
        dt
      );
    }

    // Organic breathing & unfolding on the Entity claws
    clawRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const spec = CLAW_SPECS[i];
      const sway = Math.sin(t * 1.35 + spec.phase) * 0.045 * eased;
      const side = i < 4 ? -1 : 1;
      mesh.rotation.z = sway + side * (1 - eased) * 0.28;
      mesh.rotation.x = Math.cos(t * 0.95 + spec.phase) * 0.03 * eased;
      mesh.scale.setScalar(0.55 + eased * 0.45);
    });

    // Rotating glowing ritual circle on the forest floor
    if (sigilRef.current) {
      sigilRef.current.rotation.z = t * 0.18;
      sigilRef.current.scale.setScalar(0.5 + eased * 0.5);
    }
    if (sigilMatRef.current) {
      sigilMatRef.current.opacity = eased * (0.78 + Math.sin(t * 3.1) * 0.12);
    }

    if (backingMatRef.current) {
      backingMatRef.current.uniforms.uTime.value = t;
    }

    // Dynamic altar lights synced to rise & campfire flicker
    const flicker = 0.92 + Math.sin(t * 8.4) * 0.06 + Math.sin(t * 14.3) * 0.04;
    if (keyLightRef.current) keyLightRef.current.intensity = 10.5 * eased * flicker;
    if (rimLightRef.current) rimLightRef.current.intensity = 22 * eased * flicker;

    // Spiraling crimson ember vortex
    if (vortexPtsRef.current && vortexMatRef.current) {
      stepAltarEmbers(vortexSim, dt);
      vortexPtsRef.current.geometry.attributes.position.needsUpdate = true;
      vortexPtsRef.current.geometry.attributes.aLife.needsUpdate = true;
      vortexMatRef.current.uniforms.uStrength.value = eased;
    }
  });

  return (
    <>
    {/* Altar lights live outside the toggled group: three.js only counts visible
        lights, so hiding them would change the light count and force every
        material in the scene to recompile on each summon / return. */}
    <group position={position} rotation-y={baseRotY}>
      {/* Local dramatic portrait illumination (off-axis key avoids specular hotspot on pale faces) */}
      <pointLight ref={keyLightRef} position={[-1.35, 2.55, 2.2]} color="#ffdfb8" intensity={0} distance={8.5} decay={2} />
      <pointLight ref={rimLightRef} position={[0, 0.55, 0.85]} color="#ff1e30" intensity={0} distance={8.5} decay={2} />
    </group>
    <group ref={groupRef} position={position} visible={false}>
      {/* Ground glowing occult ritual circle */}
      <mesh ref={sigilRef} position={[0, 0.05, 0]} rotation-x={-Math.PI / 2} renderOrder={3}>
        <planeGeometry args={[3.9, 3.9]} />
        <meshBasicMaterial
          ref={sigilMatRef}
          map={sigilTex}
          color={[1.6, 0.55, 0.3]}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Rising sculpted obsidian monolith + killer relief + Entity claws */}
      <group ref={steleGroupRef} position={[0, -3.85, 0]} rotation-y={baseRotY}>
        {/* Main carved obsidian stele */}
        <mesh geometry={steleGeo} material={mats.obsidian} castShadow receiveShadow />

        {/* Stepped forged-iron plinth base */}
        <mesh position={[0, 0.22, 0]} material={mats.iron} castShadow receiveShadow>
          <boxGeometry args={[2.06, 0.44, 0.54]} />
        </mesh>
        <mesh position={[0, 0.45, 0]} material={mats.goldDark} castShadow>
          <boxGeometry args={[2.12, 0.05, 0.58]} />
        </mesh>

        {/* Portrait chamber centered at y = 1.84 */}
        <group position={[0, 1.84, 0.14]}>
          {/* Swirling dark-crimson Entity mist backing (3D parallax behind bust) */}
          <mesh position={[0, 0, 0.015]}>
            <planeGeometry args={[1.48, 1.48]} />
            <shaderMaterial
              ref={backingMatRef}
              uniforms={backingUniforms}
              vertexShader={backingVertex}
              fragmentShader={backingFragment}
            />
          </mesh>

          {/* Real 3D PBR killer portrait floating cleanly 3.5cm in front of crimson mist */}
          <mesh position={[0, -0.02, 0.052]}>
            <planeGeometry args={[1.42, 1.42]} />
            <meshPhysicalMaterial
              map={portraitTex || PORTRAIT_PLACEHOLDER}
              emissive="#ffefe2"
              emissiveMap={portraitTex || PORTRAIT_PLACEHOLDER}
              emissiveIntensity={0.32}
              roughness={0.46}
              metalness={0.04}
              clearcoat={0.22}
              clearcoatRoughness={0.44}
              transparent
              alphaTest={0.04}
            />
          </mesh>

          {/* Beveled forged-gold frame surrounding the portrait */}
          <mesh position={[0, 0, 0.01]} geometry={frameGeo} material={mats.gold} castShadow />

          {/* Four ornamental iron-and-gold corner rivets */}
          {[
            [-0.78, 0.78],
            [0.78, 0.78],
            [-0.78, -0.78],
            [0.78, -0.78],
          ].map(([x, y], idx) => (
            <mesh key={idx} position={[x, y, 0.125]} rotation-z={Math.PI / 4} material={mats.gold} castShadow>
              <boxGeometry args={[0.12, 0.12, 0.04]} />
            </mesh>
          ))}
        </group>

        {/* Crowning faceted blood-ruby keystone at peak of stele */}
        <group position={[0, 2.94, 0.16]}>
          <mesh rotation-z={Math.PI / 4} material={mats.gold} castShadow>
            <boxGeometry args={[0.24, 0.24, 0.06]} />
          </mesh>
          <mesh position={[0, 0, 0.05]} scale={[0.95, 1.35, 0.65]} material={mats.ruby}>
            <octahedronGeometry args={[0.12, 0]} />
          </mesh>
        </group>

        {/* Engraved brass decorative plate below portrait */}
        <mesh position={[0, 0.72, 0.16]} material={mats.goldDark} castShadow>
          <boxGeometry args={[1.32, 0.1, 0.05]} />
        </mesh>

        {/* 8 animated 3D Entity spider claws bursting around the monolith */}
        {clawGeos.map((geo, i) => (
          <mesh
            key={i}
            ref={(el) => {
              clawRefs.current[i] = el;
            }}
            geometry={geo}
            material={mats.claw}
            castShadow
          />
        ))}
      </group>

      {/* Spiraling crimson-gold ember vortex */}
      <points ref={vortexPtsRef} frustumCulled={false} renderOrder={6}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[vortexSim.positions, 3]} />
          <bufferAttribute attach="attributes-aLife" args={[vortexSim.life, 1]} />
          <bufferAttribute attach="attributes-aSize" args={[vortexSim.size, 1]} />
        </bufferGeometry>
        <shaderMaterial
          ref={vortexMatRef}
          uniforms={vortexUniforms}
          vertexShader={vortexVertex}
          fragmentShader={vortexFragment}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          fog={false}
        />
      </points>
    </group>
    </>
  );
};

export default KillerAltar;
