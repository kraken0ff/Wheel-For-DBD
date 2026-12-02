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
import { FOG_COLOR, MOON_POS, STUMP_TOP_Y } from './sceneConfig';
import ForgedWheel from './ForgedWheel';
import Campfire from './Campfire';

/* ────────────────────────────────────────────────────────────
   Sky dome: seamlessly matched to fogExp2 horizon + moonlit mist haze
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
  uniform vec3 uMoonDir;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    // Exact match to fogExp2 at and below horizon so zero horizontal band can appear
    vec3 mistBand = uHorizon * 1.15 + vec3(0.005, 0.009, 0.015);
    vec3 midSky = vec3(0.02, 0.034, 0.058);
    vec3 zenith = vec3(0.006, 0.011, 0.022);

    vec3 col = mix(uHorizon, mistBand, smoothstep(-0.02, 0.14, h));
    col = mix(col, midSky, smoothstep(0.1, 0.36, h));
    col = mix(col, zenith, smoothstep(0.32, 0.85, h));

    // Soft atmospheric moonlight scattering behind the misty canopy
    float moonDot = max(dot(dir, uMoonDir), 0.0);
    float wideHalo = pow(moonDot, 5.0) * 0.14;
    float tightHalo = pow(moonDot, 26.0) * 0.28;
    col += vec3(0.32, 0.44, 0.64) * (wideHalo + tightHalo) * smoothstep(-0.04, 0.06, h);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SkyDome = () => {
  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Color(FOG_COLOR) },
      uMoonDir: { value: new THREE.Vector3(...MOON_POS).normalize() },
    }),
    []
  );

  return (
    <mesh scale={115}>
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
   Cinematic camera rig: intimate wheel-focused framing, rock-steady dolly
   ──────────────────────────────────────────────────────────── */

const SHOTS = {
  intro: { pos: new THREE.Vector3(-4.8, 7.6, 11.4), look: new THREE.Vector3(0.4, 1.0, -0.8), fov: 44 },
  idle: { pos: new THREE.Vector3(0.42, 3.35, 5.65), look: new THREE.Vector3(0.4, 1.24, -0.18), fov: 42 },
  spinning: { pos: new THREE.Vector3(0.18, 3.92, 5.38), look: new THREE.Vector3(0.12, 1.12, 0.28), fov: 40 },
  landed: { pos: new THREE.Vector3(0.1, 3.72, 5.28), look: new THREE.Vector3(0.06, 1.12, 0.4), fov: 38.5 },
};

const tmpPos = new THREE.Vector3();
const tmpLook = new THREE.Vector3();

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

const CameraRig = ({ spinPhase, reducedMotion }) => {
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

    const shot = SHOTS[spinPhase] || SHOTS.idle;
    const narrow = state.size.width / state.size.height < 1.05;

    tmpPos.copy(shot.pos);
    tmpLook.copy(shot.look);
    if (narrow) {
      // Portrait screens: center the wheel and step back just enough for full rim visibility
      tmpLook.set(0, 1.22, 0.08);
      tmpPos.x = 0;
      tmpPos.y += 2.65;
      tmpPos.z += 4.1;
    }

    // Gentle composed parallax when idle; locked rock-steady during spin & settle
    if (!reducedMotion && spinPhase === 'idle') {
      tmpPos.x += state.pointer.x * 0.3;
      tmpPos.y += state.pointer.y * 0.14;
    }

    // Subtle slow ambient breathing in idle only
    const t = state.clock.elapsedTime;
    if (!reducedMotion && spinPhase === 'idle') {
      tmpPos.x += Math.sin(t * 0.21) * 0.06;
      tmpPos.y += Math.sin(t * 0.17) * 0.03;
    }

    const lambda = introT < 1 ? 1.25 : spinPhase === 'spinning' ? 2.1 : 2.6;
    const fov = narrow ? shot.fov + 9 : shot.fov;
    driveCamera(state.camera, lookRef.current, tmpPos, tmpLook, lambda, dt, fov);
  });

  return null;
};

/* ────────────────────────────────────────────────────────────
   Boost driver: campfire & embers flare smoothly during spin
   ──────────────────────────────────────────────────────────── */

const BoostDriver = ({ spinPhase, boostRef }) => {
  const flare = useRef(0);
  useEffect(() => {
    if (spinPhase === 'landed') flare.current = 1.15;
  }, [spinPhase]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const target = spinPhase === 'spinning' ? 0.85 : 0;
    const base = THREE.MathUtils.damp(boostRef.current, target, spinPhase === 'spinning' ? 2.0 : 1.3, dt);
    flare.current = Math.max(0, flare.current - dt * 0.9);
    boostRef.current = Math.max(base, flare.current);
  });
  return null;
};

/* ────────────────────────────────────────────────────────────
   Lighting: moonlit blue rim + focused overhead wheel key
   ──────────────────────────────────────────────────────────── */

const Lighting = () => {
  const spotRef = useRef(null);
  const targetObj = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, STUMP_TOP_Y, 0);
    return o;
  }, []);

  useEffect(() => {
    if (spotRef.current) spotRef.current.target = targetObj;
  }, [targetObj]);

  return (
    <>
      <hemisphereLight args={['#465e85', '#100d0b', 0.62]} />
      <directionalLight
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
   Post-processing stack (tack-sharp wheel, soft background bokeh)
   ──────────────────────────────────────────────────────────── */

const Effects = ({ highQuality }) =>
  highQuality ? (
    <EffectComposer multisampling={4}>
      <DepthOfField target={[0, STUMP_TOP_Y + 0.14, 0.1]} worldFocusRange={8.5} bokehScale={1.55} />
      <Bloom mipmapBlur intensity={0.72} luminanceThreshold={0.88} luminanceSmoothing={0.2} radius={0.68} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.24} darkness={0.7} eskil={false} />
      <Noise opacity={0.04} premultiply />
    </EffectComposer>
  ) : (
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur intensity={0.68} luminanceThreshold={0.9} luminanceSmoothing={0.2} radius={0.65} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.24} darkness={0.7} eskil={false} />
    </EffectComposer>
  );

/* ────────────────────────────────────────────────────────────
   Root scene
   ──────────────────────────────────────────────────────────── */

const SceneContents = ({ segments, spinRef, spinPhase, winnerIndex, reducedMotion, highQuality }) => {
  const boostRef = useRef(0);
  return (
    <>
      <color attach="background" args={[FOG_COLOR]} />
      <fogExp2 attach="fog" args={[FOG_COLOR, 0.056]} />
      <SkyDome />
      <Lighting />
      <EnvMap resolution={256} frames={1} environmentIntensity={0.88}>
        <Lightformer form="rect" intensity={6.5} color="#ff8a3d" position={[-7, 2, -4]} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={2.8} color="#96b5e8" position={[-8, 8, -10]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#809ed1" position={[10, 6, -6]} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={1.7} color="#ffe3bf" position={[0, 10, 4]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="ring" intensity={1.1} color="#ff4a2a" position={[-4, 1, 6]} scale={3} />
      </EnvMap>

      <BoostDriver spinPhase={spinPhase} boostRef={boostRef} />
      <CameraRig spinPhase={spinPhase} reducedMotion={reducedMotion} />

      <Environment />
      <ForgedWheel
        segments={segments}
        spinRef={spinRef}
        spinPhase={spinPhase}
        winnerIndex={winnerIndex}
      />
      <Campfire boostRef={boostRef} />

      <Effects highQuality={highQuality} />
    </>
  );
};

const CampfireScene = ({ segments, spinRef, spinPhase, winnerIndex, onReady }) => {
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
          reducedMotion={reducedMotion}
          highQuality={highQuality}
        />
      </Suspense>
    </Canvas>
  );
};

export default memo(CampfireScene);
