import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion as Motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import './App.css';
import { KillerPoolModal, KillerPortrait } from './components/Modals';
import RevealStage from './components/RevealStage';
import {
  IconAddons,
  IconChevron,
  IconClose,
  IconElimination,
  IconHistory,
  IconMap,
  IconMutator,
  IconPerks,
  IconRefresh,
  IconSliders,
  TallyEmblem,
} from './components/icons';
import { ADDON_RARITIES, GAME_VERSION, KILLERS_RU, MAPS, MUTATORS, PERKS_ALL } from './gameData';
import {
  formatTime,
  getPlayerPalette,
  initAudio,
  parseSharedData,
  pickRandom,
  playLanding,
  playReroll,
  playSummon,
  playTick,
  shuffleArray,
  SLICE_PALETTE,
} from './lib/game';
import {
  chooseSafeTargetAngle,
  getPegCount,
  getSegmentAtAngle,
  sampleSpinCurve,
  supportsWebGL,
} from './scene/wheelMath';

const CampfireScene = lazy(() => import('./scene/CampfireScene'));
const KillerSanctumScene = lazy(() => import('./scene/KillerSanctumScene'));

const SPIN_DURATION = 5.4;
const REVEAL_DELAY_MS = 1150;

const rollPerks = () => shuffleArray([...new Set(PERKS_ALL)]).slice(0, 4);
const rollAddons = () => [pickRandom(ADDON_RARITIES), pickRandom(ADDON_RARITIES)];

/* ────────────────────────────────────────────────────────────
   Glass panel with a cursor-following specular highlight
   ──────────────────────────────────────────────────────────── */

const GlassPanel = ({ children, className = '', as = 'section', ariaLabel }) => {
  const Tag = as;
  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };
  return (
    <Tag className={`glass ${className}`} onMouseMove={handleMove} aria-label={ariaLabel}>
      {children}
    </Tag>
  );
};

/* ────────────────────────────────────────────────────────────
   Toggle chip
   ──────────────────────────────────────────────────────────── */

const Toggle = ({ active, onClick, icon, label }) => (
  <button
    type="button"
    className={`hud-toggle ${active ? 'active' : ''}`}
    onClick={onClick}
    aria-pressed={active}
  >
    <span className="hud-toggle-diamond" aria-hidden="true">
      {icon}
    </span>
    <span className="hud-toggle-label">{label}</span>
  </button>
);

/* ────────────────────────────────────────────────────────────
   Cinematic Campfire Ritual Loader (matches the 3D moonlit campfire scene)
   ──────────────────────────────────────────────────────────── */

const LOADER_EMBERS = [
  { left: '14%', size: 4, dur: 3.4, delay: 0.1, drift: '28px' },
  { left: '21%', size: 3, dur: 4.1, delay: 0.9, drift: '42px' },
  { left: '26%', size: 5, dur: 3.2, delay: 0.4, drift: '34px' },
  { left: '31%', size: 2.5, dur: 4.6, delay: 1.5, drift: '20px' },
  { left: '38%', size: 4, dur: 3.8, delay: 0.7, drift: '36px' },
  { left: '44%', size: 3, dur: 4.3, delay: 1.9, drift: '18px' },
  { left: '49%', size: 4.5, dur: 3.6, delay: 0.2, drift: '26px' },
  { left: '55%', size: 2.5, dur: 4.8, delay: 1.2, drift: '-14px' },
  { left: '61%', size: 3.5, dur: 3.9, delay: 0.6, drift: '22px' },
  { left: '68%', size: 3, dur: 4.4, delay: 1.7, drift: '-18px' },
  { left: '74%', size: 4, dur: 3.5, delay: 1.0, drift: '14px' },
  { left: '82%', size: 2.5, dur: 4.5, delay: 0.3, drift: '-22px' },
  { left: '18%', size: 3.5, dur: 3.7, delay: 2.1, drift: '48px' },
  { left: '29%', size: 4.5, dur: 3.3, delay: 1.3, drift: '30px' },
  { left: '41%', size: 2.5, dur: 4.2, delay: 2.4, drift: '24px' },
  { left: '53%', size: 3.5, dur: 3.6, delay: 1.6, drift: '16px' },
];

const Loader = ({ visible, subtitle = 'Разжигаем костёр на поляне…' }) => (
  <AnimatePresence>
    {visible && (
      <Motion.div
        className="scene-loader"
        initial={{ opacity: 1 }}
        exit={{
          opacity: 0,
          scale: 1.03,
          transition: { duration: 1.05, ease: [0.4, 0, 0.2, 1] },
        }}
      >
        {/* Atmospheric backdrop echoing moonlit mist & left campfire glow */}
        <div className="loader-moon-glow" aria-hidden="true" />
        <div className="loader-fire-glow" aria-hidden="true" />
        <div className="loader-mist" aria-hidden="true" />

        {/* Rising glowing ember sparks */}
        <div className="loader-embers" aria-hidden="true">
          {LOADER_EMBERS.map((e, idx) => (
            <span
              key={idx}
              className="loader-ember"
              style={{
                left: e.left,
                width: `${e.size}px`,
                height: `${e.size}px`,
                animationDuration: `${e.dur}s`,
                animationDelay: `${e.delay}s`,
                '--drift': e.drift,
              }}
            />
          ))}
        </div>

        {/* Forged ritual sigil + typography */}
        <div className="loader-stage">
          <div className="loader-crest" aria-hidden="true">
            <svg className="loader-ring-outer" viewBox="0 0 180 180" fill="none">
              <circle cx="90" cy="90" r="82" stroke="rgba(214,160,73,0.34)" strokeWidth="1" />
              <circle
                cx="90"
                cy="90"
                r="74"
                stroke="rgba(246,214,144,0.52)"
                strokeWidth="1.4"
                strokeDasharray="3 10"
              />
              <polygon points="90,2 94,10 90,14 86,10" fill="#f6d690" />
              <polygon points="90,178 94,170 90,166 86,170" fill="#f6d690" />
              <polygon points="2,90 10,86 14,90 10,94" fill="#d6a049" />
              <polygon points="178,90 170,86 166,90 170,94" fill="#d6a049" />
            </svg>
            <svg className="loader-ring-inner" viewBox="0 0 140 140" fill="none">
              <circle
                cx="70"
                cy="70"
                r="58"
                stroke="rgba(255,52,72,0.45)"
                strokeWidth="1.2"
                strokeDasharray="16 12"
              />
              <circle cx="70" cy="70" r="49" stroke="rgba(214,160,73,0.22)" strokeWidth="1" />
            </svg>
            <div className="loader-emblem">
              <TallyEmblem size={38} />
            </div>
          </div>

          <div className="loader-kicker">
            <span>Патч {GAME_VERSION}</span>
            <span className="loader-dot" aria-hidden="true" />
            <span>{KILLERS_RU.length} маньяков</span>
          </div>
          <div className="loader-title">Колесо DBD</div>
          <div className="loader-divider" aria-hidden="true" />
          <div className="loader-sub">{subtitle}</div>
          <div className="loader-bar">
            <span />
          </div>
        </div>
      </Motion.div>
    )}
  </AnimatePresence>
);

/* ────────────────────────────────────────────────────────────
   Dedicated 3D Sanctum view when opening a private killer link (?data=...)
   ──────────────────────────────────────────────────────────── */

const SharedSanctumView = ({ data, webglOk, onOpenWheel }) => {
  const [ready, setReady] = useState(false);
  const [loaderVisible, setLoaderVisible] = useState(true);
  const handleReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!webglOk) {
      const t = setTimeout(() => setLoaderVisible(false), 260);
      return () => clearTimeout(t);
    }
    if (!ready) return undefined;
    const t = setTimeout(() => setLoaderVisible(false), 620);
    return () => clearTimeout(t);
  }, [ready, webglOk]);

  return (
    <>
      <div className={`scene-layer ${webglOk ? '' : 'no-webgl'}`}>
        {webglOk && (
          <Suspense fallback={null}>
            <KillerSanctumScene killerName={data.k} onReady={handleReady} />
          </Suspense>
        )}
      </div>

      <Loader visible={loaderVisible} subtitle="Открываем святилище убийцы…" />

      {!loaderVisible && (
        <RevealStage
          data={data}
          isSecretLink
          webglOk={webglOk}
          onClose={onOpenWheel}
        />
      )}
    </>
  );
};

/* ────────────────────────────────────────────────────────────
   App
   ──────────────────────────────────────────────────────────── */

const App = () => {
  const [sharedData, setSharedData] = useState(parseSharedData);
  const [webglOk] = useState(() => supportsWebGL());
  const [sceneReady, setSceneReady] = useState(false);
  const [loaderVisible, setLoaderVisible] = useState(true);

  const [players, setPlayers] = useState(() => {
    try {
      const saved = localStorage.getItem('dbd-randomizer-players');
      if (saved) return JSON.parse(saved);
    } catch {
      /* ignore */
    }
    return Array.from({ length: 4 }, (_, i) => ({
      id: Date.now() + i,
      name: `Игрок ${i + 1}`,
      killers: [...KILLERS_RU],
      hasPlayed: false,
    }));
  });

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('dbd-randomizer-settings');
      if (saved) return JSON.parse(saved);
    } catch {
      /* ignore */
    }
    return { elimination: true, perks: true, maps: true, mutators: false, addons: true };
  });

  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [spinPhase, setSpinPhase] = useState('idle');
  const [winnerIndex, setWinnerIndex] = useState(null);
  const [winner, setWinner] = useState(null);
  const [rerollEpoch, setRerollEpoch] = useState(0);
  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [viewHistoryItem, setViewHistoryItem] = useState(null);
  const [livePointer, setLivePointer] = useState(null);
  const [settledAngle, setSettledAngle] = useState(0);

  const idCounter = useRef(0);
  const spinRef = useRef({
    active: false,
    elapsed: 0,
    duration: SPIN_DURATION,
    startDeg: 0,
    targetDeg: 0,
    deg: 0,
    pegStep: 18,
    lastPeg: 0,
    lastSector: 0,
    count: 1,
    clapperAngle: 0,
    clapperVel: 0,
    onTick: null,
    onSector: null,
    onComplete: null,
  });
  const fallbackRafRef = useRef(0);
  const revealTimerRef = useRef(null);
  const pendingEliminationRef = useRef(null);

  const handleSceneReady = useCallback(() => setSceneReady(true), []);

  const isSpinning = spinPhase === 'spinning';
  const sceneVisible = !webglOk || !loaderVisible;

  /* ── Derived wheel data ─────────────────────────────────── */

  const paletteMap = useMemo(() => {
    const map = new Map();
    players.forEach((p, idx) => map.set(p.id, getPlayerPalette(idx)));
    return map;
  }, [players]);

  const activePlayers = useMemo(
    () => (settings.elimination ? players.filter((p) => !p.hasPlayed) : players),
    [players, settings.elimination]
  );

  const wheelSegments = useMemo(
    () =>
      activePlayers.map((player) => {
        const pal = paletteMap.get(player.id) || SLICE_PALETTE[0];
        return { player, ...pal };
      }),
    [activePlayers, paletteMap]
  );

  /* ── Persistence ────────────────────────────────────────── */

  useEffect(() => {
    try {
      localStorage.setItem('dbd-randomizer-players', JSON.stringify(players));
    } catch {
      /* quota */
    }
  }, [players]);

  useEffect(() => {
    try {
      localStorage.setItem('dbd-randomizer-settings', JSON.stringify(settings));
    } catch {
      /* quota */
    }
  }, [settings]);

  const [introDone, setIntroDone] = useState(false);

  /* ── Loader lifecycle ───────────────────────────────────── */

  useEffect(() => {
    if (!webglOk) {
      const t = setTimeout(() => {
        setLoaderVisible(false);
        setIntroDone(true);
      }, 300);
      return () => clearTimeout(t);
    }
    if (!sceneReady) return undefined;
    const t = setTimeout(() => setLoaderVisible(false), 700);
    const t2 = setTimeout(() => setIntroDone(true), 2600);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, [sceneReady, webglOk]);

  useEffect(
    () => () => {
      spinRef.current.active = false;
      cancelAnimationFrame(fallbackRafRef.current);
      clearTimeout(revealTimerRef.current);
    },
    []
  );

  /* ── Overlay closing (also applies deferred elimination) ── */

  const closeWinner = useCallback(() => {
    setWinner(null);
    setSpinPhase((phase) => (phase === 'landed' ? 'idle' : phase));
    setWinnerIndex(null);
    const eliminatedId = pendingEliminationRef.current;
    if (eliminatedId != null) {
      pendingEliminationRef.current = null;
      setPlayers((prev) => prev.map((p) => (p.id === eliminatedId ? { ...p, hasPlayed: true } : p)));
    }
  }, []);

  const closeOverlay = useCallback(() => {
    closeWinner();
    setViewHistoryItem(null);
    setEditingPlayerId(null);
  }, [closeWinner]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') closeOverlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeOverlay]);

  /* ── Shared link view (3D Crypt & Blood-Eclipse Sanctuary) ── */

  if (sharedData) {
    return (
      <SharedSanctumView
        data={sharedData}
        webglOk={webglOk}
        onOpenWheel={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setSharedData(null);
        }}
      />
    );
  }

  /* ── Player management ──────────────────────────────────── */

  const nextId = () => {
    idCounter.current += 1;
    return Date.now() + idCounter.current;
  };

  const addPlayer = () => {
    setPlayers((prev) => [
      ...prev,
      { id: nextId(), name: `Игрок ${prev.length + 1}`, killers: [...KILLERS_RU], hasPlayed: false },
    ]);
  };

  const removePlayer = (id) => {
    setPlayers((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  };

  const resetElimination = () => {
    setPlayers((prev) => prev.map((p) => ({ ...p, hasPlayed: false })));
  };

  const togglePlayerPlayed = (id) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, hasPlayed: !p.hasPlayed } : p)));
  };

  const handleNameChange = (id, value) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, name: value } : p)));
  };

  const toggleKillerForPlayer = (playerId, killerName) => {
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id !== playerId) return p;
        const has = p.killers.includes(killerName);
        return { ...p, killers: has ? p.killers.filter((k) => k !== killerName) : [...p.killers, killerName] };
      })
    );
  };

  const toggleAllKillers = (playerId, enable) => {
    setPlayers((prev) =>
      prev.map((p) => (p.id === playerId ? { ...p, killers: enable ? [...KILLERS_RU] : [] } : p))
    );
  };

  const toggleSetting = (key) => setSettings((prev) => ({ ...prev, [key]: !prev[key] }));

  /* ── Rerolls ────────────────────────────────────────────── */

  const rerollPart = (part, isLocked) => {
    if (!winner || isLocked) return;
    initAudio();
    playReroll();
    const updated = { ...winner };
    if (part === 'perks' || part === 'all') updated.perks = rollPerks();
    if (part === 'addons' || part === 'all') updated.addons = rollAddons();
    if (part === 'all') {
      if (settings.maps) updated.map = pickRandom(MAPS);
      if (settings.mutators) updated.mutator = pickRandom(MUTATORS);
    }
    setRerollEpoch((n) => n + 1);
    setWinner(updated);
    setHistory((prev) => prev.map((item) => (item.id === winner.id ? updated : item)));
  };

  /* ── Spin ───────────────────────────────────────────────── */

  const revealResult = (winSeg) => {
    const winPlayer = winSeg.player;
    const pool = winPlayer.killers.length ? winPlayer.killers : ['Нет маньяков'];
    const result = {
      id: nextId(),
      roundNum: history.length + 1,
      p: { id: winPlayer.id, name: winPlayer.name },
      k: pickRandom(pool),
      timestamp: formatTime(),
    };
    if (settings.perks) result.perks = rollPerks();
    if (settings.addons) result.addons = rollAddons();
    if (settings.maps) result.map = pickRandom(MAPS);
    if (settings.mutators) result.mutator = pickRandom(MUTATORS);

    if (settings.elimination) pendingEliminationRef.current = winPlayer.id;

    setRerollEpoch(0);
    setWinner(result);
    setHistory((prev) => [...prev, result]);
    playSummon();

    confetti({
      particleCount: 70,
      spread: 85,
      startVelocity: 32,
      origin: { x: 0.34, y: 0.62 },
      colors: ['#ff3144', '#e5b25d', '#fff0d0', '#8c0f1d'],
      ticks: 180,
      scalar: 0.85,
      disableForReducedMotion: true,
    });
  };

  const spin = () => {
    if (isSpinning || spinPhase === 'landed' || wheelSegments.length === 0) return;

    initAudio();
    setSpinPhase('spinning');
    setWinner(null);
    setWinnerIndex(null);

    const snapshot = [...wheelSegments];
    const count = snapshot.length;
    const pegStep = 360 / getPegCount(count);

    const s = spinRef.current;
    const start = s.deg;
    const target = chooseSafeTargetAngle(start, count);
    const startSector = getSegmentAtAngle(start, count);

    const onSector = (sector) => {
      const seg = snapshot[sector];
      if (seg) setLivePointer({ name: seg.player.name, color: seg.colorBright });
    };

    const onComplete = () => {
      const idx = getSegmentAtAngle(target, count);
      const winSeg = snapshot[idx];
      setSettledAngle(target);
      if (winSeg) setLivePointer({ name: winSeg.player.name, color: winSeg.colorBright });
      setWinnerIndex(idx);
      setSpinPhase('landed');
      playLanding();
      revealTimerRef.current = setTimeout(() => revealResult(winSeg), REVEAL_DELAY_MS);
    };

    s.active = true;
    s.elapsed = 0;
    s.duration = SPIN_DURATION;
    s.startDeg = start;
    s.targetDeg = target;
    s.pegStep = pegStep;
    s.lastPeg = Math.floor(start / pegStep);
    s.lastSector = startSector;
    s.count = count;
    s.onTick = playTick;
    s.onSector = onSector;
    s.onComplete = onComplete;

    // Non-WebGL fallback driver (WebGL path steps inside ForgedWheel's R3F useFrame)
    if (!webglOk) {
      const startedAt = performance.now();
      const stepFallback = (now) => {
        if (!s.active) return;
        const t = Math.min(1, (now - startedAt) / (SPIN_DURATION * 1000));
        const { progress, speed } = sampleSpinCurve(t);
        s.deg = start + (target - start) * progress;
        const peg = Math.floor(s.deg / pegStep);
        if (peg !== s.lastPeg) {
          s.lastPeg = peg;
          playTick(speed);
        }
        const sector = getSegmentAtAngle(s.deg, count);
        if (sector !== s.lastSector) {
          s.lastSector = sector;
          onSector(sector);
        }
        if (t >= 1) {
          s.active = false;
          s.deg = target;
          onComplete();
        } else {
          fallbackRafRef.current = requestAnimationFrame(stepFallback);
        }
      };
      fallbackRafRef.current = requestAnimationFrame(stepFallback);
    }
  };

  /* ── Render helpers ─────────────────────────────────────── */

  const editingPlayer = editingPlayerId ? players.find((p) => p.id === editingPlayerId) : null;
  const activeReveal = winner || viewHistoryItem;
  const isRevealing = Boolean(activeReveal);
  const anyOverlay = Boolean(activeReveal || editingPlayer);
  const hasPlayedPlayers = players.some((p) => p.hasPlayed);

  const revealPlayerColor = activeReveal
    ? (paletteMap.get(activeReveal.p?.id)?.colorBright || '#d41c30')
    : '#d41c30';

  const idleSeg =
    wheelSegments.length > 0 ? wheelSegments[getSegmentAtAngle(settledAngle, wheelSegments.length)] : null;
  const readout =
    (isSpinning || spinPhase === 'landed') && livePointer
      ? livePointer
      : idleSeg
        ? { name: idleSeg.player.name, color: idleSeg.colorBright }
        : null;

  const canSpin = wheelSegments.length > 0 && spinPhase === 'idle' && !anyOverlay;

  return (
    <>
      {/* ── 3D scene layer ─────────────────────────────── */}
      <div className={`scene-layer ${webglOk ? '' : 'no-webgl'}`}>
        {webglOk && (
          <Suspense fallback={null}>
            <CampfireScene
              segments={wheelSegments}
              spinRef={spinRef}
              spinPhase={spinPhase}
              winnerIndex={winnerIndex}
              revealKiller={activeReveal ? activeReveal.k : null}
              onReady={handleSceneReady}
            />
          </Suspense>
        )}
      </div>

      <Loader visible={loaderVisible} />

      {/* ── Main wheel HUD (glides away cleanly during 3D Entity Summoning) ── */}
      <Motion.div
        className={`hud ${isSpinning ? 'is-spinning' : ''} ${isRevealing ? 'is-revealing' : ''}`}
        initial={false}
        animate={sceneVisible && !isRevealing ? 'shown' : 'hidden'}
        variants={{
          hidden: {
            opacity: 0,
            transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] },
          },
          shown: {
            opacity: 1,
            transition: introDone
              ? { duration: 0.45, staggerChildren: 0.05 }
              : { duration: 0.8, delay: 1.4, staggerChildren: 0.12, delayChildren: 1.4 },
          },
        }}
      >
        {/* Top bar */}
        <Motion.header
          className="hud-top"
          variants={{ hidden: { opacity: 0, y: -16 }, shown: { opacity: 1, y: 0 } }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        >
          <GlassPanel as="div" className="hud-brand">
            <div className="hud-brand-mark">
              <TallyEmblem size={20} />
            </div>
            <div className="hud-brand-text">
              <span className="hud-brand-title">Колесо DBD</span>
              <span className="hud-brand-sub">
                Патч {GAME_VERSION} · {KILLERS_RU.length} маньяков
              </span>
            </div>
          </GlassPanel>

          <GlassPanel as="nav" className="hud-toggles" ariaLabel="Параметры генерации">
            <Toggle active={settings.elimination} onClick={() => toggleSetting('elimination')} icon={<IconElimination />} label="Выбывание" />
            <Toggle active={settings.perks} onClick={() => toggleSetting('perks')} icon={<IconPerks />} label="Перки" />
            <Toggle active={settings.addons} onClick={() => toggleSetting('addons')} icon={<IconAddons />} label="Аддоны" />
            <Toggle active={settings.maps} onClick={() => toggleSetting('maps')} icon={<IconMap />} label="Карта" />
            <Toggle active={settings.mutators} onClick={() => toggleSetting('mutators')} icon={<IconMutator />} label="Условия" />
          </GlassPanel>
        </Motion.header>

        {/* Right column: players + history */}
        <Motion.aside
          className="hud-side"
          variants={{ hidden: { opacity: 0, x: 28 }, shown: { opacity: 1, x: 0 } }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        >
          <GlassPanel className="hud-panel" ariaLabel="Игроки">
            <div className="hud-panel-head">
              <div className="hud-panel-title">
                Игроки <span className="count-pill">{players.length}</span>
              </div>
              <div className="hud-panel-actions">
                {settings.elimination && hasPlayedPlayers && (
                  <button type="button" className="hud-mini-btn gold" onClick={resetElimination} disabled={isSpinning}>
                    <IconRefresh />
                    Новый круг
                  </button>
                )}
                <button type="button" className="hud-mini-btn" onClick={addPlayer} disabled={isSpinning}>
                  + Игрок
                </button>
              </div>
            </div>

            <div className="players-list">
              <AnimatePresence initial={false}>
                {players.map((p) => {
                  const pal = paletteMap.get(p.id) || SLICE_PALETTE[0];
                  const played = p.hasPlayed && settings.elimination;
                  return (
                    <Motion.div
                      key={p.id}
                      layout
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: played ? 0.5 : 1, x: 0 }}
                      exit={{ opacity: 0, x: 18, height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }}
                      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                      className={`player-row ${played ? 'played' : ''}`}
                    >
                      <span
                        className="player-gem"
                        style={{
                          background: `radial-gradient(circle at 35% 30%, ${pal.colorBright}, ${pal.color} 55%, ${pal.colorDeep})`,
                          boxShadow: `0 0 14px ${pal.colorBright}66`,
                        }}
                        aria-hidden="true"
                      />
                      <input
                        className="player-name-input"
                        value={p.name}
                        onChange={(e) => handleNameChange(p.id, e.target.value)}
                        aria-label="Имя игрока"
                        spellCheck={false}
                      />
                      {played ? (
                        <button
                          type="button"
                          className="player-chip played"
                          onClick={() => togglePlayerPlayed(p.id)}
                          title="Вернуть игрока в текущий круг"
                        >
                          Отыграл
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="player-chip"
                          onClick={() => setEditingPlayerId(p.id)}
                          title="Настроить пул маньяков"
                        >
                          <IconSliders />
                          <span>
                            <strong>{p.killers.length}</strong>/{KILLERS_RU.length}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="player-remove"
                        onClick={() => removePlayer(p.id)}
                        disabled={players.length <= 1 || isSpinning}
                        aria-label={`Удалить ${p.name}`}
                      >
                        <IconClose />
                      </button>
                    </Motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </GlassPanel>

          <GlassPanel className={`hud-panel history ${historyOpen ? 'open' : ''}`} ariaLabel="История матчей">
            <button type="button" className="hud-panel-head as-button" onClick={() => setHistoryOpen((v) => !v)} aria-expanded={historyOpen}>
              <div className="hud-panel-title">
                <IconHistory />
                История <span className="count-pill">{history.length}</span>
              </div>
              <IconChevron open={historyOpen} />
            </button>

            <AnimatePresence initial={false}>
              {historyOpen && (
                <Motion.div
                  className="history-body"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="history-scroll">
                    {history.length === 0 ? (
                      <div className="history-empty">Пока пусто. Крутите колесо — здесь появятся маньяки и билды за сессию.</div>
                    ) : (
                      history
                        .slice()
                        .reverse()
                        .map((item) => (
                          <button
                            type="button"
                            key={item.id}
                            className="history-row"
                            onClick={() => {
                              initAudio();
                              playSummon();
                              setViewHistoryItem(item);
                            }}
                          >
                            <div className="history-avatar">
                              <KillerPortrait killerName={item.k} />
                            </div>
                            <div className="history-main">
                              <div className="history-killer">{item.k}</div>
                              <div className="history-sub">
                                {item.p.name}
                                {item.map ? ` · ${item.map}` : ''}
                              </div>
                            </div>
                            <div className="history-meta">
                              <span className="history-round">#{String(item.roundNum).padStart(2, '0')}</span>
                              <span className="history-time">{item.timestamp}</span>
                            </div>
                          </button>
                        ))
                    )}
                  </div>
                  {history.length > 0 && (
                    <button type="button" className="history-clear" onClick={() => setHistory([])}>
                      Очистить историю
                    </button>
                  )}
                </Motion.div>
              )}
            </AnimatePresence>
          </GlassPanel>
        </Motion.aside>

        {/* Bottom center: readout + spin */}
        <Motion.div
          className="hud-bottom"
          variants={{ hidden: { opacity: 0, y: 30 }, shown: { opacity: 1, y: 0 } }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        >
          {wheelSegments.length > 0 ? (
            <div className={`hud-readout ${isSpinning ? 'live' : ''} ${spinPhase === 'landed' ? 'landed' : ''}`} aria-live="polite">
              <span className="hud-readout-gem" style={{ background: readout?.color || '#dc1f32', color: readout?.color || '#dc1f32' }} />
              <span className="hud-readout-label">
                {spinPhase === 'landed' ? 'Жребий пал на' : isSpinning ? 'На прицеле' : 'Под стрелкой'}
              </span>
              <strong className="hud-readout-name">{readout?.name || '—'}</strong>
            </div>
          ) : (
            <div className="hud-readout landed">
              <span className="hud-readout-label">Круг завершён — все отыграли</span>
              <button type="button" className="hud-mini-btn gold" onClick={resetElimination}>
                <IconRefresh />
                Новый круг
              </button>
            </div>
          )}

          <button
            type="button"
            className={`spin-button ${isSpinning ? 'spinning' : ''}`}
            onClick={spin}
            disabled={!canSpin}
          >
            <span className="spin-button-frame" aria-hidden="true" />
            <span className="spin-button-glow" aria-hidden="true" />
            <span className="spin-button-label">
              {isSpinning ? 'Жребий брошен…' : spinPhase === 'landed' ? 'Судьба решена' : 'Крутить'}
            </span>
          </button>
          <div className="hud-hint">Двигайте мышью — камера следит. Пробел — крутить.</div>
        </Motion.div>
      </Motion.div>

      <SpaceToSpin onSpin={spin} enabled={canSpin} />

      {/* ── 3D Entity Summoning Reveal Stage (diegetic HUD, no popup box) ── */}
      <AnimatePresence>
        {activeReveal && (
          <RevealStage
            key={activeReveal.id}
            data={activeReveal}
            playerColor={revealPlayerColor}
            isHistory={Boolean(viewHistoryItem && !winner)}
            webglOk={webglOk}
            rerollEpoch={rerollEpoch}
            onClose={() => (winner ? closeWinner() : setViewHistoryItem(null))}
            onReroll={winner ? rerollPart : undefined}
          />
        )}
      </AnimatePresence>

      {/* ── Killer Pool Editor Modal ───────────────────── */}
      <AnimatePresence>
        {editingPlayer && (
          <Motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={() => setEditingPlayerId(null)}
          >
            <div className="modal-3d-stage" onClick={(e) => e.stopPropagation()}>
              <Motion.div
                initial={{ opacity: 0, scale: 0.92, y: 26 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 16 }}
                transition={{ type: 'spring', stiffness: 280, damping: 28, mass: 0.85 }}
                className="modal-motion"
              >
                <KillerPoolModal
                  player={editingPlayer}
                  allKillers={KILLERS_RU}
                  onToggle={(killer) => toggleKillerForPlayer(editingPlayer.id, killer)}
                  onToggleAll={(enable) => toggleAllKillers(editingPlayer.id, enable)}
                  onClose={() => setEditingPlayerId(null)}
                />
              </Motion.div>
            </div>
          </Motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

/* Space bar triggers a spin when nothing is focused */
const SpaceToSpin = ({ onSpin, enabled }) => {
  const handlerRef = useRef(onSpin);
  useEffect(() => {
    handlerRef.current = onSpin;
  });
  useEffect(() => {
    const onKey = (e) => {
      if (e.code !== 'Space' || !enabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      handlerRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
  return null;
};

export default App;
