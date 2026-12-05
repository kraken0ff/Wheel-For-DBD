import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment as EnvMap, Lightformer, PerformanceMonitor } from '@react-three/drei';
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
import Environment from './Environment';
import { ALTAR_POS, FOG_COLOR, MOON_POS, STUMP_TOP_Y, SUMMON_FOG_COLOR } from './sceneConfig';
import ForgedWheel from './ForgedWheel';
import Campfire from './Campfire';
import KillerAltar from './KillerAltar';

/* ────────────────────────────────────────────────────────────
   Sky dome: moonlit mist horizon -> Blood Moon crimson on summon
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
  uniform vec3 uSummonHorizon;
  uniform vec3 uMoonDir;
  uniform float uSummon;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    vec3 horizon = mix(uHorizon, uSummonHorizon, uSummon);
    vec3 mistBand = horizon * 1.15 + mix(vec3(0.005, 0.009, 0.015), vec3(0.032, 0.006, 0.01), uSummon);
    vec3 midSky = mix(vec3(0.02, 0.034, 0.058), vec3(0.055, 0.012, 0.018), uSummon);
    vec3 zenith = mix(vec3(0.006, 0.011, 0.022), vec3(0.014, 0.004, 0.008), uSummon);

    vec3 col = mix(horizon, mistBand, smoothstep(-0.02, 0.14, h));
    col = mix(col, midSky, smoothstep(0.1, 0.36, h));
    col = mix(col, zenith, smoothstep(0.32, 0.85, h));

    // Soft atmospheric moonlight scattering -> crimson Blood Moon glow
    float moonDot = max(dot(dir, uMoonDir), 0.0);
    float wideHalo = pow(moonDot, 5.0) * (0.14 + uSummon * 0.14);
    float tightHalo = pow(moonDot, 26.0) * (0.28 + uSummon * 0.22);
    vec3 haloColor = mix(vec3(0.32, 0.44, 0.64), vec3(0.86, 0.14, 0.14), uSummon);
    col += haloColor * (wideHalo + tightHalo) * smoothstep(-0.04, 0.06, h);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SkyDome = ({ summonRef }) => {
  const matRef = useRef(null);
  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Color(FOG_COLOR) },
      uSummonHorizon: { value: new THREE.Color(SUMMON_FOG_COLOR) },
      uMoonDir: { value: new THREE.Vector3(...MOON_POS).normalize() },
      uSummon: { value: 0 },
    }),
    []
  );

  useFrame(() => {
    if (matRef.current) matRef.current.uniforms.uSummon.value = summonRef.current;
  });

  return (
    <mesh scale={115}>
      <sphereGeometry args={[1, 32, 20]} />
      <shaderMaterial
        ref={matRef}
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
   Cinematic camera rig: wheel closeup + 3D Entity Summon fly-over
   ──────────────────────────────────────────────────────────── */

const SHOTS = {
  intro: { pos: new THREE.Vector3(-4.8, 7.6, 11.4), look: new THREE.Vector3(0.4, 1.0, -0.8), fov: 44 },
  idle: { pos: new THREE.Vector3(0.0, 3.48, 6.08), look: new THREE.Vector3(0.0, 1.24, -0.22), fov: 42 },
  spinning: { pos: new THREE.Vector3(0.0, 3.92, 5.55), look: new THREE.Vector3(0.0, 1.12, 0.24), fov: 40 },
  landed: { pos: new THREE.Vector3(0.0, 3.72, 5.4), look: new THREE.Vector3(0.0, 1.12, 0.38), fov: 38.5 },
  reveal: { pos: new THREE.Vector3(1.52, 2.22, -0.55), look: new THREE.Vector3(0.74, 1.72, -4.65), fov: 44 },
};

const tmpPos = new THREE.Vector3();
const tmpLook = new THREE.Vector3();
const tmpFwd = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/* Portrait framing: the wheel (incl. bezel + pegs) must fit the screen width and
   sit in the upper part of the screen so the pointer stays clear of the HUD. */
const PORTRAIT_WHEEL_CENTER = new THREE.Vector3(0, STUMP_TOP_Y + 0.08, 0.15);
const PORTRAIT_VIEW_DIR = new THREE.Vector3(0, 0.62, 0.78).normalize();
const PORTRAIT_HALF_WIDTH = 3.1; // world units that must stay on screen left/right
const PORTRAIT_SCREEN_Y = 0.4; // wheel center height in NDC (0 = middle, 1 = top)

const framePortraitWheel = (outPos, outLook, fovDeg, aspect) => {
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const dist = Math.max(8.5, PORTRAIT_HALF_WIDTH / (tanHalfV * aspect));
  outPos.copy(PORTRAIT_WHEEL_CENTER).addScaledVector(PORTRAIT_VIEW_DIR, dist);
  // Aim below the wheel so it rises into the upper part of the frame
  tmpFwd.copy(PORTRAIT_WHEEL_CENTER).sub(outPos).normalize();
  tmpRight.crossVectors(tmpFwd, WORLD_UP).normalize();
  tmpUp.crossVectors(tmpRight, tmpFwd);
  outLook.copy(PORTRAIT_WHEEL_CENTER).addScaledVector(tmpUp, -dist * tanHalfV * PORTRAIT_SCREEN_Y);
};

/** Mutates the camera in place with pure exponential damping (zero random shake). */
const driveCamera = (camera, look, target, lookTarget, lambda, dt, fov) => {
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

const placeCamera = (camera, pos) => camera.position.copy(pos);

const CameraRig = ({ spinPhase, isReveal, reducedMotion }) => {
  const camera = useThree((s) => s.camera);
  const lookRef = useRef(SHOTS.intro.look.clone());
  const introStart = useRef(null);

  useEffect(() => {
    if (reducedMotion) {
      placeCamera(camera, SHOTS.idle.pos);
      lookRef.current.copy(SHOTS.idle.look);
    } else {
      placeCamera(camera, SHOTS.intro.pos);
    }
  }, [camera, reducedMotion]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (introStart.current === null) introStart.current = state.clock.elapsedTime;
    const introT = reducedMotion ? 1 : Math.min(1, (state.clock.elapsedTime - introStart.current) / 3.0);

    const shotKey = isReveal ? 'reveal' : spinPhase;
    const shot = SHOTS[shotKey] || SHOTS.idle;
    const aspect = state.size.width / state.size.height;
    const narrow = aspect < 1.05;
    const fov = narrow ? shot.fov + (isReveal ? 7 : 9) : shot.fov;

    tmpPos.copy(shot.pos);
    tmpLook.copy(shot.look);
    if (narrow) {
      if (isReveal) {
        // Portrait reveal: center the 3D killer monolith in the upper half of screen
        tmpPos.set(ALTAR_POS[0] + 0.12, 2.45, 1.35);
        tmpLook.set(ALTAR_POS[0], 1.25, ALTAR_POS[2]);
      } else {
        framePortraitWheel(tmpPos, tmpLook, fov, aspect);
      }
    }

    // Gentle composed parallax in idle and reveal; locked rock-steady during spin & settle
    if (!reducedMotion && (spinPhase === 'idle' || isReveal)) {
      const px = isReveal ? 0.22 : 0.3;
      const py = isReveal ? 0.1 : 0.14;
      tmpPos.x += state.pointer.x * px;
      tmpPos.y += state.pointer.y * py;
    }

    // Subtle slow ambient breathing in idle / reveal
    const t = state.clock.elapsedTime;
    if (!reducedMotion && (spinPhase === 'idle' || isReveal)) {
      tmpPos.x += Math.sin(t * 0.21) * 0.055;
      tmpPos.y += Math.sin(t * 0.17) * 0.028;
    }

    const lambda = introT < 1 ? 1.25 : isReveal ? 2.1 : spinPhase === 'spinning' ? 2.1 : 2.6;
    driveCamera(state.camera, lookRef.current, tmpPos, tmpLook, lambda, dt, fov);
  });

  return null;
};

/* ────────────────────────────────────────────────────────────
   Atmosphere & boost drivers (Blood Moon crimson shift + fire surge)
   ──────────────────────────────────────────────────────────── */

const CALM_FOG = new THREE.Color(FOG_COLOR);
const BLOOD_FOG = new THREE.Color(SUMMON_FOG_COLOR);

const applySummonAtmosphere = (scene, p) => {
  if (scene.fog?.color) scene.fog.color.lerpColors(CALM_FOG, BLOOD_FOG, p);
  if (scene.background?.isColor) scene.background.lerpColors(CALM_FOG, BLOOD_FOG, p);
};

const SummonDriver = ({ isReveal, summonRef }) => {
  const scene = useThree((s) => s.scene);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const target = isReveal ? 1 : 0;
    summonRef.current = THREE.MathUtils.damp(summonRef.current, target, isReveal ? 2.3 : 2.8, dt);
    applySummonAtmosphere(scene, summonRef.current);
  });
  return null;
};

const BoostDriver = ({ spinPhase, isReveal, boostRef }) => {
  const flare = useRef(0);
  useEffect(() => {
    if (spinPhase === 'landed' || isReveal) flare.current = 1.25;
  }, [spinPhase, isReveal]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const target = isReveal ? 1.05 : spinPhase === 'spinning' ? 0.85 : 0;
    const base = THREE.MathUtils.damp(boostRef.current, target, spinPhase === 'spinning' || isReveal ? 2.0 : 1.3, dt);
    flare.current = Math.max(0, flare.current - dt * 0.85);
    boostRef.current = Math.max(base, flare.current);
  });
  return null;
};

/* ────────────────────────────────────────────────────────────
   Lighting: moonlit blue rim -> crimson tint on summon + overhead key
   ──────────────────────────────────────────────────────────── */

const MOON_LIGHT_CALM = new THREE.Color('#9dbce8');
const MOON_LIGHT_BLOOD = new THREE.Color('#d95860');

const Lighting = ({ summonRef }) => {
  const spotRef = useRef(null);
  const moonDirRef = useRef(null);
  const targetObj = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, STUMP_TOP_Y, 0);
    return o;
  }, []);

  useEffect(() => {
    if (spotRef.current) spotRef.current.target = targetObj;
  }, [targetObj]);

  useFrame(() => {
    const p = summonRef.current;
    if (moonDirRef.current) {
      moonDirRef.current.color.lerpColors(MOON_LIGHT_CALM, MOON_LIGHT_BLOOD, p * 0.78);
      moonDirRef.current.intensity = 1.45 + p * 0.35;
    }
  });

  return (
    <>
      <hemisphereLight args={['#465e85', '#100d0b', 0.62]} />
      <directionalLight
        ref={moonDirRef}
        position={[-9, 13, -18]}
        color="#9dbce8"
        intensity={1.45}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={1}
        shadow-camera-far={55}
        shadow-bias={-0.0008}
      />
      <directionalLight position={[12, 8, 6]} color="#6f8fc2" intensity={0.45} />
      <primitive object={targetObj} />
      <spotLight
        ref={spotRef}
        position={[-0.9, 9.2, 4.1]}
        color="#ffe5c4"
        intensity={138}
        angle={0.36}
        penumbra={0.86}
        decay={2}
        distance={0}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0006}
      />
    </>
  );
};

/* ────────────────────────────────────────────────────────────
   Post-processing stack (focus racks smoothly from wheel to altar)
   ──────────────────────────────────────────────────────────── */

const Effects = ({ highQuality, isReveal }) => {
  const dofTarget = useMemo(
    () => (isReveal ? [ALTAR_POS[0], 1.88, ALTAR_POS[2]] : [0, STUMP_TOP_Y + 0.14, 0.1]),
    [isReveal]
  );

  return highQuality ? (
    <EffectComposer multisampling={4}>
      <DepthOfField target={dofTarget} worldFocusRange={isReveal ? 7.5 : 8.5} bokehScale={isReveal ? 1.75 : 1.55} />
      <Bloom mipmapBlur intensity={0.76} luminanceThreshold={0.86} luminanceSmoothing={0.2} radius={0.7} />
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
  );
};

/* ────────────────────────────────────────────────────────────
   Root scene
   ──────────────────────────────────────────────────────────── */

const SceneContents = ({
  segments,
  spinRef,
  spinPhase,
  winnerIndex,
  revealKiller,
  reducedMotion,
  highQuality,
}) => {
  const boostRef = useRef(0);
  const summonRef = useRef(0);
  const isReveal = Boolean(revealKiller);

  return (
    <>
      <color attach="background" args={[FOG_COLOR]} />
      <fogExp2 attach="fog" args={[FOG_COLOR, 0.056]} />
      <SkyDome summonRef={summonRef} />
      <Lighting summonRef={summonRef} />
      <EnvMap resolution={256} frames={1} environmentIntensity={0.88}>
        <Lightformer form="rect" intensity={6.5} color="#ff8a3d" position={[-7, 2, -4]} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={2.8} color="#96b5e8" position={[-8, 8, -10]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#809ed1" position={[10, 6, -6]} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={1.7} color="#ffe3bf" position={[0, 10, 4]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="ring" intensity={1.4} color="#ff3a28" position={[-4, 1, 6]} scale={3} />
      </EnvMap>

      <SummonDriver isReveal={isReveal} summonRef={summonRef} />
      <BoostDriver spinPhase={spinPhase} isReveal={isReveal} boostRef={boostRef} />
      <CameraRig spinPhase={spinPhase} isReveal={isReveal} reducedMotion={reducedMotion} />

      <Environment summonRef={summonRef} />
      <ForgedWheel
        segments={segments}
        spinRef={spinRef}
        spinPhase={spinPhase}
        winnerIndex={winnerIndex}
      />
      <KillerAltar active={isReveal} killerName={revealKiller} summonRef={summonRef} />
      <Campfire boostRef={boostRef} />

      <Effects highQuality={highQuality} isReveal={isReveal} />
    </>
  );
};

const CampfireScene = ({ segments, spinRef, spinPhase, winnerIndex, revealKiller, onReady }) => {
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
      camera={{ fov: 44, near: 0.1, far: 160, position: [-4.8, 7.6, 11.4] }}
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
        <SceneContents
          segments={segments}
          spinRef={spinRef}
          spinPhase={spinPhase}
          winnerIndex={winnerIndex}
          revealKiller={revealKiller}
          reducedMotion={reducedMotion}
          highQuality={highQuality}
        />
      </Suspense>
    </Canvas>
  );
};

export default memo(CampfireScene);
