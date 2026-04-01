import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import LZString from 'lz-string';
import './App.css';
import { KILLERS_RU, KILLER_SLUGS, MAPS, MUTATORS, PERKS_ALL, ADDON_RARITIES } from './gameData';

const AudioContextClass = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

const initAudio = () => {
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
};

const playTick = () => {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(800, audioCtx.currentTime); 
  osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.04);
  gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.05);
};

const playSuccess = () => {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(523, audioCtx.currentTime);
  osc.frequency.setValueAtTime(659, audioCtx.currentTime + 0.1);
  osc.frequency.setValueAtTime(784, audioCtx.currentTime + 0.2);
  gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.4);
};

const getRarityClass = (rarityName) => {
  if (!rarityName) return '';
  const r = rarityName.toLowerCase();
  if (r.includes('коричневый')) return 'rarity-brown';
  if (r.includes('зеленый')) return 'rarity-green';
  if (r.includes('синий')) return 'rarity-blue';
  if (r.includes('фиолетовый')) return 'rarity-purple';
  if (r.includes('радужный') || r.includes('iri')) return 'rarity-iri';
  return '';
};

const encodeData = (data) => {
  try {
    const minified = {
      roundNum: data.roundNum,
      p: { name: data.p.name },
      k: data.k,
      perks: data.perks,
      addons: data.addons,
      map: data.map,
      mutator: data.mutator,
      timestamp: data.timestamp
    };
    const json = JSON.stringify(minified);
    return LZString.compressToEncodedURIComponent(json);
  } catch (e) {
    return "";
  }
};

const decodeData = (str) => {
  try {
    const json = LZString.decompressFromEncodedURIComponent(str);
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
};

const WheelSegment = ({ index, total, player }) => {
  const angle = 360 / total;
  const rotate = angle * index;
  const isEven = index % 2 === 0;
  const fillColor = isEven ? '#1a1a24' : '#111118';
  
  return (
    <g transform={`rotate(${rotate}, 200, 200)`}>
      <path 
        d={`M200,200 L200,0 A200,200 0 0,1 ${200 + 200 * Math.sin(angle * Math.PI / 180)},${200 - 200 * Math.cos(angle * Math.PI / 180)} Z`} 
        fill={fillColor}
        stroke="rgba(168, 85, 247, 0.3)"
        strokeWidth="2"
      />
      <text
        x="200"
        y="40"
        fill="#ffffff"
        fontSize={total > 8 ? "10" : "14"}
        fontFamily="Orbitron, sans-serif"
        fontWeight="600"
        textAnchor="middle"
        transform={`rotate(${angle / 2}, 200, 200)`}
        style={{ letterSpacing: '1px' }}
      >
        {player.name.length > 10 ? player.name.slice(0, 8) + '..' : player.name}
      </text>
    </g>
  );
};

const ResultModal = ({ data, onClose, onReroll }) => {
  const [perksLocked, setPerksLocked] = useState(false);
  const [addonsLocked, setAddonsLocked] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const killerSlug = KILLER_SLUGS[data.k];
  const killerImgUrl = killerSlug ? `https://cdn.nightlight.gg/img/portraits/${killerSlug}.png` : null;

  const copyLink = () => {
    const safeUrlParam = encodeData(data);
    const url = `${window.location.origin}${window.location.pathname}?data=${safeUrlParam}`;
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  };

  return (
    <div className="modal">
      <div className="modal-header">
        {data.roundNum && (
          <div className="winner-label">МАТЧ #{data.roundNum} • {data.timestamp}</div>
        )}
        <h2 className="modal-title">{data.p.name}</h2>
      </div>

      <div className="modal-content">
        <div className="result-container">
          <div className="result-winner">
            {killerImgUrl && (
              <div className="killer-portrait-wrapper">
                <motion.img 
                  src={killerImgUrl} 
                  alt={data.k} 
                  className="killer-portrait"
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  onError={(e) => {e.target.style.display='none'}}
                />
              </div>
            )}
            <div className="killer-name">{data.k}</div>
          </div>

          <div className="result-details">
            {data.map && (
              <div className="detail-card">
                <div className="detail-label">КАРТА</div>
                <div className="detail-content">{data.map}</div>
              </div>
            )}

            {data.mutator && (
              <div className="detail-card">
                <div className="detail-label">УСЛОВИЕ</div>
                <div className="detail-content">{data.mutator}</div>
              </div>
            )}

            {data.addons && (
              <div className="detail-card full-width">
                <div className="detail-label">
                  АДДОНЫ
                  {onReroll && (
                    <button 
                      className={`lock-btn ${addonsLocked ? 'locked' : ''}`}
                      onClick={() => setAddonsLocked(!addonsLocked)}
                      title={addonsLocked ? "Разблокировать" : "Заблокировать"}
                    >
                      {addonsLocked ? '🔒' : '🔓'}
                    </button>
                  )}
                </div>
                <div className="addons-grid">
                  <div className={`addon-item ${getRarityClass(data.addons[0])}`}>
                    {data.addons[0]}
                  </div>
                  <div className="addon-plus">+</div>
                  <div className={`addon-item ${getRarityClass(data.addons[1])}`}>
                    {data.addons[1]}
                  </div>
                </div>
              </div>
            )}

            {data.perks && (
              <div className="detail-card full-width">
                <div className="detail-label">
                  ПЕРКИ
                  {onReroll && (
                    <button 
                      className={`lock-btn ${perksLocked ? 'locked' : ''}`}
                      onClick={() => setPerksLocked(!perksLocked)}
                      title={perksLocked ? "Разблокировать" : "Заблокировать"}
                    >
                      {perksLocked ? '🔒' : '🔓'}
                    </button>
                  )}
                </div>
                <div className="perks-grid">
                  {data.perks.map((perk, i) => (
                    <div key={i} className="perk-item">
                      <div className="perk-text">{perk}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {onReroll && (
            <div className="reroll-actions">
              <button 
                className="btn-reroll" 
                onClick={() => onReroll('perks', perksLocked)}
                disabled={perksLocked}
              >
                🎲 ПЕРКИ
              </button>
              <button 
                className="btn-reroll" 
                onClick={() => onReroll('addons', addonsLocked)}
                disabled={addonsLocked}
              >
                🎲 АДДОНЫ
              </button>
              <button 
                className="btn-reroll" 
                onClick={() => onReroll('all', false)}
              >
                🔄 ВСЁ
              </button>
            </div>
          )}

          <button 
            className="btn-reroll"
            onClick={copyLink}
            style={{width: '100%'}}
          >
            {linkCopied ? '✅ СКОПИРОВАНО' : '🔗 ССЫЛКА'}
          </button>
        </div>
      </div>

      <div className="modal-footer">
        <button className="btn btn-primary" onClick={onClose}>
          ЗАКРЫТЬ
        </button>
      </div>
    </div>
  );
};

const KillerSelectionModal = ({ player, allKillers, onToggle, onToggleAll, onClose }) => {
  return (
    <div className="modal">
      <div className="modal-header">
        <h2 className="modal-title">Настройка пула</h2>
        <div className="modal-subtitle">{player.name}</div>
      </div>

      <div className="modal-content">
        <div className="killers-actions">
          <button className="btn-reroll" onClick={() => onToggleAll(true)}>
            ВЫБРАТЬ ВСЕХ
          </button>
          <button className="btn-reroll" onClick={() => onToggleAll(false)}>
            УБРАТЬ ВСЕХ
          </button>
        </div>

        <div className="killers-grid">
          {allKillers.map(killer => (
            <label 
              key={killer} 
              className={`killer-option ${player.killers.includes(killer) ? 'active' : ''}`}
            >
              <input 
                type="checkbox" 
                className="killer-checkbox"
                checked={player.killers.includes(killer)}
                onChange={() => onToggle(killer)}
              />
              <span className="killer-label">{killer}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="modal-footer">
        <button className="btn btn-primary" onClick={onClose}>
          СОХРАНИТЬ
        </button>
      </div>
    </div>
  );
};

const App = () => {
  const [playerData, setPlayerData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const dataStr = params.get('data');
    if (dataStr) {
      const decoded = decodeData(dataStr);
      if (decoded) {
        setPlayerData(decoded);
      }
    }
    setLoading(false);
  }, []);

  if (playerData) {
    return (
      <>
        <div className="bg-animated"></div>
        <div className="bg-grid"></div>
        <div style={{minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px'}}>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
          >
            <ResultModal 
              data={playerData} 
              onClose={() => window.location.href = '/'} 
            />
          </motion.div>
        </div>
      </>
    );
  }

  if (loading && window.location.search.includes('data=')) {
    return (
      <>
        <div className="bg-animated"></div>
        <div className="bg-grid"></div>
      </>
    );
  }

  const [players, setPlayers] = useState(() => {
    const saved = localStorage.getItem('dbd-randomizer-players');
    return saved ? JSON.parse(saved) : Array.from({ length: 4 }, (_, i) => ({
      id: Date.now() + i,
      name: `Игрок ${i + 1}`,
      killers: [...KILLERS_RU],
      hasPlayed: false
    }));
  });

  const [settings, setSettings] = useState({
    elimination: true,
    perks: true,
    maps: true,
    mutators: false,
    addons: true
  });

  const [history, setHistory] = useState([]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [winner, setWinner] = useState(null);
  const [rotation, setRotation] = useState(0);
  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [viewHistoryItem, setViewHistoryItem] = useState(null);

  const activePlayers = useMemo(() => {
    if (settings.elimination) {
      return players.filter(p => !p.hasPlayed);
    }
    return players;
  }, [players, settings.elimination]);

  useEffect(() => {
    localStorage.setItem('dbd-randomizer-players', JSON.stringify(players));
  }, [players]);

  const addPlayer = () => {
    setPlayers(prev => [...prev, {
      id: Date.now(),
      name: `Игрок ${prev.length + 1}`,
      killers: [...KILLERS_RU],
      hasPlayed: false
    }]);
  };

  const removePlayer = (id) => {
    setPlayers(prev => prev.filter(p => p.id !== id));
  };

  const resetElimination = () => {
    setPlayers(prev => prev.map(p => ({ ...p, hasPlayed: false })));
    setHistory([]);
  };

  const toggleSetting = (key) => {
    setSettings(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const rerollPart = (part, isLocked) => {
    if (!winner || isLocked) return;
    
    initAudio();
    playTick();

    const newWinner = { ...winner };

    if (part === 'perks' || part === 'all') {
      const source = PERKS_ALL;
      const shuffled = [...new Set(source)].sort(() => 0.5 - Math.random());
      newWinner.perks = shuffled.slice(0, 4);
    }

    if (part === 'addons' || part === 'all') {
      const r1 = ADDON_RARITIES[Math.floor(Math.random() * ADDON_RARITIES.length)];
      const r2 = ADDON_RARITIES[Math.floor(Math.random() * ADDON_RARITIES.length)];
      newWinner.addons = [r1, r2];
    }

    if (part === 'all') {
      if (settings.maps) {
        newWinner.map = MAPS[Math.floor(Math.random() * MAPS.length)];
      }
      if (settings.mutators) {
        newWinner.mutator = MUTATORS[Math.floor(Math.random() * MUTATORS.length)];
      }
    }

    setWinner(newWinner);
    
    setHistory(prev => {
      const updated = [...prev];
      const idx = updated.findIndex(h => h.id === winner.id);
      if (idx !== -1) {
        updated[idx] = newWinner;
      }
      return updated;
    });

    playSuccess();
  };

  const spin = () => {
    if (isSpinning || activePlayers.length === 0) return;
    
    initAudio();
    setIsSpinning(true);
    setWinner(null);

    let ticks = 0;
    const totalTime = 5000;
    
    const interval = setInterval(() => {
      ticks++;
      if (ticks % 2 === 0 || Math.random() > 0.6) {
        playTick();
      }
    }, 100);

    const spins = 5 + Math.random() * 5;
    const randomOffset = Math.random() * 360;
    const newRotation = rotation + (spins * 360) + randomOffset;
    
    setRotation(newRotation);

    setTimeout(() => {
      clearInterval(interval);
      calculateWinner(newRotation);
      setIsSpinning(false);
    }, totalTime);
  };

  const calculateWinner = (finalRotation) => {
    const count = activePlayers.length;
    const normalizedRotation = finalRotation % 360;
    const effectiveAngle = (360 - normalizedRotation) % 360;
    const segmentSize = 360 / count;
    
    const index = Math.floor(effectiveAngle / segmentSize);
    const winPlayer = activePlayers[index];

    const pool = winPlayer.killers.length ? winPlayer.killers : ["Нет маньяков"];
    const winKiller = pool[Math.floor(Math.random() * pool.length)];

    let result = {
      id: Date.now(),
      roundNum: history.length + 1,
      p: winPlayer,
      k: winKiller,
      timestamp: new Date().toLocaleTimeString().slice(0, 5)
    };
    
    if (settings.perks) {
      const source = PERKS_ALL;
      const shuffled = [...new Set(source)].sort(() => 0.5 - Math.random());
      result.perks = shuffled.slice(0, 4);
    }
    
    if (settings.addons) {
      const r1 = ADDON_RARITIES[Math.floor(Math.random() * ADDON_RARITIES.length)];
      const r2 = ADDON_RARITIES[Math.floor(Math.random() * ADDON_RARITIES.length)];
      result.addons = [r1, r2];
    }
    
    if (settings.maps) {
      result.map = MAPS[Math.floor(Math.random() * MAPS.length)];
    }

    if (settings.mutators) {
      result.mutator = MUTATORS[Math.floor(Math.random() * MUTATORS.length)];
    }

    if (settings.elimination) {
      setPlayers(prev => prev.map(p => p.id === winPlayer.id ? { ...p, hasPlayed: true } : p));
    }

    setWinner(result);
    setHistory(prev => [...prev, result]);
    
    playSuccess();
    
    confetti({
      particleCount: 150,
      spread: 120,
      origin: { y: 0.6 },
      colors: ['#a855f7', '#3b82f6', '#c084fc'],
      ticks: 200
    });
  };

  const handleNameChange = (id, val) => {
    setPlayers(prev => prev.map(p => p.id === id ? { ...p, name: val } : p));
  };

  const toggleKillerForPlayer = (playerId, killerName) => {
    setPlayers(prev => prev.map(p => {
      if (p.id !== playerId) return p;
      const hasKiller = p.killers.includes(killerName);
      let newKillers;
      if (hasKiller) {
        newKillers = p.killers.filter(k => k !== killerName);
      } else {
        newKillers = [...p.killers, killerName];
      }
      return { ...p, killers: newKillers };
    }));
  };

  const toggleAllKillers = (playerId, enable) => {
    setPlayers(prev => prev.map(p => {
      if (p.id !== playerId) return p;
      return { ...p, killers: enable ? [...KILLERS_RU] : [] };
    }));
  };

  return (
    <>
      <div className="bg-animated"></div>
      <div className="bg-grid"></div>

      <div className="app-header">
        <motion.h1 
          className="main-title"
          initial={{ opacity: 0, y: -30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
        >
          DBD RANDOMIZER
        </motion.h1>
        <div className="subtitle">Dead by Daylight • Killer Randomizer</div>
      </div>

      <div className="app-container">
        <motion.div 
          className="settings-bar"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <div className="settings-group">
            <label className="setting-item">
              <input 
                type="checkbox" 
                checked={settings.elimination} 
                onChange={() => toggleSetting('elimination')}
                style={{display: 'none'}}
              />
              <div className="toggle-switch"></div>
              <span className="setting-label">Выбывание</span>
            </label>

            {settings.elimination && activePlayers.length < players.length && (
              <button className="reset-btn" onClick={resetElimination}>
                Сбросить
              </button>
            )}
          </div>

          <div className="settings-group">
            <label className="setting-item">
              <input 
                type="checkbox" 
                checked={settings.perks} 
                onChange={() => toggleSetting('perks')}
                style={{display: 'none'}}
              />
              <div className="toggle-switch"></div>
              <span className="setting-label">Перки</span>
            </label>

            <label className="setting-item">
              <input 
                type="checkbox" 
                checked={settings.addons} 
                onChange={() => toggleSetting('addons')}
                style={{display: 'none'}}
              />
              <div className="toggle-switch"></div>
              <span className="setting-label">Аддоны</span>
            </label>
          </div>

          <div className="settings-group">
            <label className="setting-item">
              <input 
                type="checkbox" 
                checked={settings.maps} 
                onChange={() => toggleSetting('maps')}
                style={{display: 'none'}}
              />
              <div className="toggle-switch"></div>
              <span className="setting-label">Карта</span>
            </label>

            <label className="setting-item">
              <input 
                type="checkbox" 
                checked={settings.mutators} 
                onChange={() => toggleSetting('mutators')}
                style={{display: 'none'}}
              />
              <div className="toggle-switch"></div>
              <span className="setting-label">Условия</span>
            </label>
          </div>
        </motion.div>

        <div className="main-content">
          <motion.div 
            className="sidebar"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.3 }}
          >
            <div className="sidebar-title">История матчей</div>
            <div className="history-list">
              {history.length === 0 ? (
                <div className="empty-history">
                  История пуста
                </div>
              ) : (
                history.slice().reverse().map((h) => {
                  const hKillerSlug = KILLER_SLUGS[h.k];
                  const hImg = hKillerSlug ? `https://cdn.nightlight.gg/img/portraits/${hKillerSlug}.png` : null;
                  return (
                    <div 
                      key={h.id} 
                      className="history-item" 
                      onClick={() => setViewHistoryItem(h)}
                    >
                      <img 
                        src={hImg || 'https://via.placeholder.com/40'} 
                        alt="" 
                        className="history-avatar"
                        onError={(e) => {e.target.style.display='none'}}
                      />
                      <div className="history-info">
                        <div className="history-name">{h.p.name}</div>
                        <div className="history-killer">{h.k}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>

          <div className="wheel-section">
            <div className="wheel-container">
              <div className="wheel-glow"></div>
              
              <svg className="wheel-pointer" width="40" height="50" viewBox="0 0 40 50" style={{ position: 'absolute', top: -30, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
                <path d="M20 50 L5 10 L35 10 Z" fill="#a855f7" stroke="#fff" strokeWidth="2" />
              </svg>

              {activePlayers.length > 0 ? (
                <motion.div
                  className="wheel"
                  animate={{ rotate: rotation }}
                  transition={{ duration: 5, ease: [0.15, 0, 0.10, 1] }}
                >
                  <svg viewBox="0 0 400 400" width="100%" height="100%">
                    {activePlayers.map((p, i) => (
                      <WheelSegment key={p.id} index={i} total={activePlayers.length} player={p} />
                    ))}
                  </svg>
                </motion.div>
              ) : (
                <div className="empty-wheel">
                  <h3>Все готовы!</h3>
                  <p>Все игроки завершили свои матчи</p>
                  <button className="btn btn-primary" onClick={resetElimination}>
                    Начать заново
                  </button>
                </div>
              )}
            </div>

            <div className="controls">
              <button 
                className="btn-icon" 
                onClick={() => setPlayers(p => p.slice(0, -1))} 
                disabled={players.length <= 1}
              >
                −
              </button>
              <button 
                className="btn btn-primary" 
                onClick={spin} 
                disabled={isSpinning || activePlayers.length === 0}
              >
                {isSpinning ? (
                  <>
                    Генерация... <span className="spinner"></span>
                  </>
                ) : 'ЗАПУСТИТЬ'}
              </button>
              <button className="btn-icon" onClick={addPlayer}>+</button>
            </div>

            <motion.div 
              className="players-grid"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
            >
              <AnimatePresence>
                {players.map((p) => (
                  <motion.div
                    key={p.id}
                    className={`player-card ${p.hasPlayed ? 'played' : ''}`}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                  >
                    <div className="player-header">
                      <input 
                        className="player-input" 
                        value={p.name} 
                        onChange={(e) => handleNameChange(p.id, e.target.value)}
                      />
                      <button className="delete-btn" onClick={() => removePlayer(p.id)}>
                        ×
                      </button>
                    </div>

                    {p.hasPlayed && (
                      <div className="played-badge">
                        ✓ Завершено
                      </div>
                    )}

                    <div className="killer-pool">
                      <div className="pool-info">
                        Пул: <span className="pool-count">{p.killers.length}</span> / {KILLERS_RU.length}
                      </div>
                      <button 
                        className="edit-pool-btn" 
                        onClick={() => setEditingPlayerId(p.id)}
                      >
                        Настроить
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </motion.div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {(winner || viewHistoryItem || editingPlayerId) && (
          <motion.div 
            className="modal-overlay"
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            onClick={() => {
              setWinner(null);
              setViewHistoryItem(null);
              setEditingPlayerId(null);
            }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              {winner && (
                <ResultModal 
                  data={winner} 
                  onClose={() => setWinner(null)}
                  onReroll={rerollPart}
                />
              )}

              {viewHistoryItem && (
                <ResultModal 
                  data={viewHistoryItem} 
                  onClose={() => setViewHistoryItem(null)}
                />
              )}

              {editingPlayerId && (() => {
                const p = players.find(pl => pl.id === editingPlayerId);
                if (!p) return null;
                return (
                  <KillerSelectionModal 
                    player={p}
                    allKillers={KILLERS_RU}
                    onToggle={(killer) => toggleKillerForPlayer(p.id, killer)}
                    onToggleAll={(enable) => toggleAllKillers(p.id, enable)}
                    onClose={() => setEditingPlayerId(null)}
                  />
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default App;