import { useMemo, useState } from 'react';
import { motion as Motion } from 'framer-motion';
import TiltCard from './TiltCard';
import {
  IconCheck,
  IconClose,
  IconLink,
  IconLock,
  IconMap,
  IconMutator,
  IconRefresh,
} from './icons';
import { GAME_VERSION } from '../gameData';
import {
  encodeData,
  getInitials,
  getKillerPortraitFallbackUrl,
  getKillerPortraitUrl,
  getRarityClass,
} from '../lib/game';

/* ────────────────────────────────────────────────────────────
   Portrait with local WebP -> wiki fallback -> monogram
   ──────────────────────────────────────────────────────────── */

export const KillerPortrait = ({ killerName, className = '', fallbackClassName = '' }) => {
  const [stageByKiller, setStageByKiller] = useState({ name: null, stage: 0 });
  const stage = stageByKiller.name === killerName ? stageByKiller.stage : 0;

  const primary = getKillerPortraitUrl(killerName);
  const secondary = getKillerPortraitFallbackUrl(killerName);
  const url = stage === 0 ? primary : stage === 1 && secondary !== primary ? secondary : null;

  if (!url) {
    return <span className={fallbackClassName}>{getInitials(killerName)}</span>;
  }

  return (
    <img
      src={url}
      alt={killerName}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setStageByKiller({ name: killerName, stage: stage + 1 })}
    />
  );
};

/* ────────────────────────────────────────────────────────────
   Result / loadout modal
   ──────────────────────────────────────────────────────────── */

export const ResultModal = ({ data, rerollEpoch = 0, onClose, onReroll }) => {
  const [perksLocked, setPerksLocked] = useState(false);
  const [addonsLocked, setAddonsLocked] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const copyLink = () => {
    const param = encodeData(data);
    const url = `${window.location.origin}${window.location.pathname}?data=${param}`;
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  };

  return (
    <div className="modal-shell" role="dialog" aria-modal="true" aria-label="Результат матча">
      <div className="modal-accent-bar" />

      <div className="modal-head">
        <div className="modal-head-title">
          {data.roundNum ? (
            <>
              <span>Секретный билд</span>
              <strong>Матч #{String(data.roundNum).padStart(2, '0')}</strong>
            </>
          ) : (
            <strong>Секретный билд маньяка</strong>
          )}
          {data.timestamp && <span className="modal-time">{data.timestamp}</span>}
          <span className="patch-badge">v{GAME_VERSION}</span>
        </div>
        <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Закрыть">
          <IconClose />
        </button>
      </div>

      <div className="modal-scroll">
        <div className="result-banner">
          <div className="result-banner-glow" aria-hidden="true" />
          <div className="result-banner-info">
            <div className="result-player-tag">
              Играет за маньяка: <strong>{data.p.name}</strong>
            </div>
            <Motion.h2
              className="result-killer-title"
              initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            >
              {data.k}
            </Motion.h2>
          </div>

          <TiltCard className="result-portrait-frame" maxTilt={18} glare scaleOnHover={1.06}>
            <KillerPortrait killerName={data.k} fallbackClassName="result-portrait-fallback" />
          </TiltCard>
        </div>

        {(data.map || data.mutator) && (
          <div className="trial-meta-grid">
            {data.map && (
              <Motion.div
                key={`map-${data.map}-${rerollEpoch}`}
                className="info-card"
                initial={{ opacity: 0, rotateX: -28, y: 8 }}
                animate={{ opacity: 1, rotateX: 0, y: 0 }}
                transition={{ duration: 0.36, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="info-card-label">
                  <IconMap />
                  <span>Локация</span>
                </div>
                <div className="info-card-value">{data.map}</div>
              </Motion.div>
            )}
            {data.mutator && (
              <Motion.div
                key={`mut-${data.mutator}-${rerollEpoch}`}
                className="info-card"
                initial={{ opacity: 0, rotateX: -28, y: 8 }}
                animate={{ opacity: 1, rotateX: 0, y: 0 }}
                transition={{ duration: 0.36, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="info-card-label">
                  <IconMutator />
                  <span>Особое условие</span>
                </div>
                <div className="info-card-value">{data.mutator}</div>
              </Motion.div>
            )}
          </div>
        )}

        {data.addons && (
          <div className={`loadout-section ${addonsLocked ? 'locked' : ''}`}>
            <div className="loadout-section-head">
              <div className="loadout-section-title">Улучшения (редкость)</div>
              {onReroll && (
                <button
                  type="button"
                  className={`lock-toggle ${addonsLocked ? 'locked' : ''}`}
                  onClick={() => setAddonsLocked(!addonsLocked)}
                  aria-pressed={addonsLocked}
                >
                  <IconLock locked={addonsLocked} />
                  <span>{addonsLocked ? 'Закреплено' : 'Закрепить'}</span>
                </button>
              )}
            </div>
            <div className="addons-row flip-perspective">
              {data.addons.map((addon, idx) => (
                <Motion.div
                  key={`addon-${idx}-${addon}-${addonsLocked ? 'locked' : rerollEpoch}`}
                  className={`addon-chip ${getRarityClass(addon)}`}
                  initial={{ opacity: 0, rotateY: -78, scale: 0.94 }}
                  animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                  transition={{ duration: 0.44, delay: 0.08 + idx * 0.08, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span className="addon-gem" aria-hidden="true" />
                  <span>{addon}</span>
                </Motion.div>
              ))}
            </div>
          </div>
        )}

        {data.perks && (
          <div className={`loadout-section ${perksLocked ? 'locked' : ''}`}>
            <div className="loadout-section-head">
              <div className="loadout-section-title">Навыки ({data.perks.length})</div>
              {onReroll && (
                <button
                  type="button"
                  className={`lock-toggle ${perksLocked ? 'locked' : ''}`}
                  onClick={() => setPerksLocked(!perksLocked)}
                  aria-pressed={perksLocked}
                >
                  <IconLock locked={perksLocked} />
                  <span>{perksLocked ? 'Закреплено' : 'Закрепить'}</span>
                </button>
              )}
            </div>
            <div className="perks-grid flip-perspective">
              {data.perks.map((perk, idx) => (
                <Motion.div
                  key={`perk-${idx}-${perk}-${perksLocked ? 'locked' : rerollEpoch}`}
                  className="perk-slot"
                  initial={{ opacity: 0, rotateY: -82, scale: 0.93 }}
                  animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                  transition={{ duration: 0.46, delay: 0.12 + idx * 0.075, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="perk-diamond" aria-hidden="true">
                    <span className="perk-diamond-num">{idx + 1}</span>
                  </div>
                  <span className="perk-name">{perk}</span>
                </Motion.div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="modal-foot">
        {onReroll ? (
          <div className="reroll-group">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onReroll('perks', perksLocked)}
              disabled={perksLocked}
            >
              <IconRefresh />
              <span>Перки</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onReroll('addons', addonsLocked)}
              disabled={addonsLocked}
            >
              <IconRefresh />
              <span>Аддоны</span>
            </button>
            <button type="button" className="btn-secondary" onClick={() => onReroll('all', false)}>
              <IconRefresh />
              <span>Всё</span>
            </button>
          </div>
        ) : (
          <span className="modal-foot-note">Персональная ссылка маньяка — не показывайте выжившим</span>
        )}

        <button type="button" className={`btn-share ${linkCopied ? 'copied' : ''}`} onClick={copyLink}>
          {linkCopied ? <IconCheck size={15} /> : <IconLink />}
          <span>{linkCopied ? 'Ссылка скопирована' : 'Скопировать ссылку'}</span>
        </button>
      </div>
    </div>
  );
};

/* ────────────────────────────────────────────────────────────
   Killer pool modal
   ──────────────────────────────────────────────────────────── */

export const KillerPoolModal = ({ player, allKillers, onToggle, onToggleAll, onClose }) => {
  const [query, setQuery] = useState('');

  const filteredKillers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allKillers;
    return allKillers.filter((k) => k.toLowerCase().includes(q));
  }, [allKillers, query]);

  return (
    <div className="modal-shell wide" role="dialog" aria-modal="true" aria-label="Настройка пула маньяков">
      <div className="modal-accent-bar" />

      <div className="modal-head">
        <div className="modal-head-title">
          <strong>Пул маньяков</strong>
          <span>{player.name}</span>
          <span className="count-pill">
            {player.killers.length} / {allKillers.length}
          </span>
        </div>
        <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Закрыть">
          <IconClose />
        </button>
      </div>

      <div className="modal-scroll">
        <div className="pool-toolbar">
          <input
            type="search"
            className="pool-search"
            placeholder="Поиск маньяка (например: Ужасающий, Слэшер)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <button type="button" className="btn-secondary" onClick={() => onToggleAll(true)}>
            Выбрать всех
          </button>
          <button type="button" className="btn-secondary" onClick={() => onToggleAll(false)}>
            Убрать всех
          </button>
        </div>

        <div className="killers-grid">
          {filteredKillers.map((killer) => {
            const active = player.killers.includes(killer);
            const rosterIndex = allKillers.indexOf(killer) + 1;
            return (
              <label key={killer} className={`killer-tile ${active ? 'active' : ''}`}>
                <input type="checkbox" checked={active} onChange={() => onToggle(killer)} />
                <span className="killer-thumb" aria-hidden="true">
                  <KillerPortrait killerName={killer} fallbackClassName="killer-thumb-fallback" />
                </span>
                <span className="killer-tile-meta">
                  <span className="killer-num">#{String(rosterIndex).padStart(2, '0')}</span>
                  <span className="killer-tile-name" title={killer}>
                    {killer}
                  </span>
                </span>
                <span className="killer-check" aria-hidden="true">
                  <IconCheck size={12} />
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="modal-foot">
        <span className="modal-foot-note">
          Выбрано {player.killers.length} из {allKillers.length} маньяков
        </span>
        <button type="button" className="btn-gold" onClick={onClose}>
          Сохранить
        </button>
      </div>
    </div>
  );
};
