import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion as Motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import './App.css';
import { KillerPoolModal, KillerPortrait, ResultModal } from './components/Modals';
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
    {icon}
    <span>{label}</span>
  </button>
);

/* ────────────────────────────────────────────────────────────
   Intro loader
   ──────────────────────────────────────────────────────────── */

const Loader = ({ visible }) => (
  <AnimatePresence>
    {visible && (
      <Motion.div
        className="scene-loader"
        initial={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 1.1, ease: [0.4, 0, 0.2, 1] } }}
      >
        <div className="loader-emblem">
          <TallyEmblem size={42} />
        </div>
        <div className="loader-title">Колесо DBD</div>
        <div className="loader-sub">Разжигаем костёр…</div>
        <div className="loader-bar">
          <span />
        </div>
      </Motion.div>
    )}
  </AnimatePresence>
);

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

  /* ── Loader lifecycle ───────────────────────────────────── */

  useEffect(() => {
    if (!webglOk) {
      const t = setTimeout(() => setLoaderVisible(false), 300);
      return () => clearTimeout(t);
    }
    if (!sceneReady) return undefined;
    const t = setTimeout(() => setLoaderVisible(false), 700);
    return () => clearTimeout(t);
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

  /* ── Shared link view ───────────────────────────────────── */

  if (sharedData) {
    return (
      <div className="shared-page">
        <div className="shared-backdrop" />
        <div className="modal-3d-stage">
          <ResultModal
            data={sharedData}
            onClose={() => {
              window.history.replaceState({}, '', window.location.pathname);
              setSharedData(null);
            }}
          />
        </div>
      </div>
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

    confetti({
      particleCount: 110,
      spread: 100,
      startVelocity: 38,
      origin: { y: 0.55 },
      colors: ['#ff3b4e', '#f0ba64', '#fff2d6', '#9e1322'],
      ticks: 200,
      scalar: 0.9,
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
  const anyOverlay = Boolean(winner || viewHistoryItem || editingPlayer);
  const hasPlayedPlayers = players.some((p) => p.hasPlayed);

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
              onReady={handleSceneReady}
            />
          </Suspense>
        )}
      </div>

      <Loader visible={loaderVisible} />

      {/* ── HUD overlay ────────────────────────────────── */}
      <Motion.div
        className={`hud ${isSpinning ? 'is-spinning' : ''}`}
        initial={false}
        animate={sceneVisible ? 'shown' : 'hidden'}
        variants={{
          hidden: { opacity: 0 },
          shown: { opacity: 1, transition: { duration: 0.8, delay: 1.4, staggerChildren: 0.12, delayChildren: 1.4 } },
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
                          <button type="button" key={item.id} className="history-row" onClick={() => setViewHistoryItem(item)}>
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

      {/* ── Modals ─────────────────────────────────────── */}
      <AnimatePresence>
        {anyOverlay && (
          <Motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={closeOverlay}
          >
            <div className="modal-3d-stage" onClick={(e) => e.stopPropagation()}>
              <Motion.div
                initial={{ opacity: 0, scale: 0.88, rotateX: 18, y: 40 }}
                animate={{ opacity: 1, scale: 1, rotateX: 0, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, rotateX: -10, y: 20 }}
                transition={{ type: 'spring', stiffness: 260, damping: 26, mass: 0.9 }}
                className="modal-motion"
              >
                {winner && (
                  <ResultModal data={winner} rerollEpoch={rerollEpoch} onClose={closeWinner} onReroll={rerollPart} />
                )}
                {viewHistoryItem && <ResultModal data={viewHistoryItem} onClose={() => setViewHistoryItem(null)} />}
                {editingPlayer && (
                  <KillerPoolModal
                    player={editingPlayer}
                    allKillers={KILLERS_RU}
                    onToggle={(killer) => toggleKillerForPlayer(editingPlayer.id, killer)}
                    onToggleAll={(enable) => toggleAllKillers(editingPlayer.id, enable)}
                    onClose={() => setEditingPlayerId(null)}
                  />
                )}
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
