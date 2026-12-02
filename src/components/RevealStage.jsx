import { useState } from 'react';
import { motion as Motion } from 'framer-motion';
import TiltCard from './TiltCard';
import { KillerPortrait } from './Modals';
import {
  IconCheck,
  IconEye,
  IconLink,
  IconLock,
  IconMap,
  IconMutator,
  IconRefresh,
  TallyEmblem,
} from './icons';
import { GAME_VERSION } from '../gameData';
import { encodeData, getRarityClass } from '../lib/game';

/**
 * Diegetic DBD lobby-style reveal stage floating cleanly alongside the live 3D Killer Altar.
 * Perks and addons stay SEALED by default so survivors on stream cannot see the killer's secret build;
 * the host copies the private killer link (?data=...) where the full build is revealed.
 */
const RevealStage = ({
  data,
  playerColor = '#d41c30',
  isHistory = false,
  isSecretLink = false,
  webglOk = true,
  rerollEpoch = 0,
  onClose,
  onReroll,
}) => {
  const [buildRevealed, setBuildRevealed] = useState(isSecretLink);
  const [perksLocked, setPerksLocked] = useState(false);
  const [addonsLocked, setAddonsLocked] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const hasSecretBuild = Boolean(data.perks?.length || data.addons?.length);

  const copyLink = () => {
    const param = encodeData(data);
    const url = `${window.location.origin}${window.location.pathname}?data=${param}`;
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2400);
    });
  };

  return (
    <Motion.div
      className={`reveal-stage ${webglOk ? 'with-3d' : 'no-3d'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Выпал маньяк ${data.k}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Atmospheric right-side shadow gradient only — left 3D altar stays completely crisp */}
      <div className="reveal-scrim" aria-hidden="true" />

      {/* Top-left ritual header tag */}
      <Motion.div
        className="reveal-top-left"
        initial={{ opacity: 0, x: -24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -20 }}
        transition={{ duration: 0.45, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="forged-tag">
          <span className="forged-tag-emblem">
            <TallyEmblem size={15} />
          </span>
          <span className="forged-tag-text">
            {isSecretLink ? 'Секретный билд' : isHistory ? 'Архив матча' : 'Призыв Сущности'}
            {data.roundNum ? ` · #${String(data.roundNum).padStart(2, '0')}` : ''}
          </span>
          {data.timestamp && <span className="forged-tag-dim">{data.timestamp}</span>}
          <span className="forged-tag-ver">v{GAME_VERSION}</span>
        </div>

        <div className="reveal-player-plate">
          <span
            className="reveal-player-gem"
            style={{ background: playerColor, color: playerColor }}
            aria-hidden="true"
          />
          <span className="reveal-player-caption">В роли убийцы</span>
          <strong className="reveal-player-name">{data.p.name}</strong>
        </div>
      </Motion.div>

      {/* Right-side open forged loadout column */}
      <Motion.aside
        className="reveal-loadout"
        initial={{ opacity: 0, x: 42 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 32 }}
        transition={{ duration: 0.5, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Dramatic Killer Title */}
        <div className="reveal-hero-head">
          {!webglOk && (
            <TiltCard className="reveal-fallback-portrait" maxTilt={16} glare>
              <KillerPortrait killerName={data.k} fallbackClassName="result-portrait-fallback" />
            </TiltCard>
          )}
          <div className="reveal-title-wrap">
            <div className="reveal-kicker">
              <span className="reveal-kicker-diamond" aria-hidden="true" />
              <span>{isSecretLink ? 'Персональное досье маньяка' : 'Приговор вынесен'}</span>
            </div>
            <Motion.h1
              className="reveal-killer-name"
              initial={{ opacity: 0, y: 18, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.48, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {data.k}
            </Motion.h1>
            <Motion.div
              className="reveal-slash-rule"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.52, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>

        <div className="reveal-scroll">
          {/* Map & Mutator forged plaques (visible to the whole lobby) */}
          {(data.map || data.mutator) && (
            <div className="reveal-meta-grid">
              {data.map && (
                <Motion.div
                  key={`map-${data.map}-${rerollEpoch}`}
                  className="forged-plate reveal-meta-card"
                  initial={{ opacity: 0, rotateX: -24, y: 10 }}
                  animate={{ opacity: 1, rotateX: 0, y: 0 }}
                  transition={{ duration: 0.36, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="reveal-meta-label">
                    <IconMap />
                    <span>Локация испытания</span>
                  </div>
                  <div className="reveal-meta-val">{data.map}</div>
                </Motion.div>
              )}
              {data.mutator && (
                <Motion.div
                  key={`mut-${data.mutator}-${rerollEpoch}`}
                  className="forged-plate reveal-meta-card accent"
                  initial={{ opacity: 0, rotateX: -24, y: 10 }}
                  animate={{ opacity: 1, rotateX: 0, y: 0 }}
                  transition={{ duration: 0.36, delay: 0.27, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="reveal-meta-label">
                    <IconMutator />
                    <span>Особое условие</span>
                  </div>
                  <div className="reveal-meta-val">{data.mutator}</div>
                </Motion.div>
              )}
            </div>
          )}

          {/* Secret build notice bar + manual peek toggle */}
          {hasSecretBuild && (
            <div className={`secret-bar ${buildRevealed ? 'is-open' : ''}`}>
              <div className="secret-bar-info">
                <span className="secret-bar-seal" aria-hidden="true">
                  <IconLock locked={!buildRevealed} />
                </span>
                <span>
                  {isSecretLink
                    ? buildRevealed
                      ? 'Личная ссылка маньяка — все навыки и улучшения открыты'
                      : 'Билд временно скрыт'
                    : buildRevealed
                      ? 'Билд открыт на экране — осторожно на стриме'
                      : 'Тайный билд маньяка скрыт — отправьте ссылку в ЛС'}
                </span>
              </div>
              <button
                type="button"
                className="secret-peek-btn"
                onClick={() => setBuildRevealed((v) => !v)}
                aria-pressed={buildRevealed}
              >
                <IconEye open={buildRevealed} />
                <span>{buildRevealed ? 'Скрыть' : 'Показать'}</span>
              </button>
            </div>
          )}

          {/* Addons (sealed by default; full rarity shown when revealed) */}
          {data.addons && (
            <div className={`reveal-block ${addonsLocked ? 'is-locked' : ''}`}>
              <div className="reveal-block-head">
                <div className="reveal-block-title">
                  <span className="block-rivet" aria-hidden="true" />
                  <span>Улучшения ({data.addons.length})</span>
                </div>
                {onReroll && (
                  <button
                    type="button"
                    className={`forged-lock ${addonsLocked ? 'locked' : ''}`}
                    onClick={() => setAddonsLocked((v) => !v)}
                    aria-pressed={addonsLocked}
                  >
                    <IconLock locked={addonsLocked} />
                    <span>{addonsLocked ? 'Закреплено' : 'Закрепить'}</span>
                  </button>
                )}
              </div>
              <div className="reveal-addons-row flip-perspective">
                {data.addons.map((addon, idx) => (
                  <Motion.div
                    key={`addon-${idx}-${buildRevealed ? addon : 'sealed'}-${addonsLocked ? 'locked' : rerollEpoch}`}
                    className={`forged-addon ${buildRevealed ? getRarityClass(addon) : 'is-sealed'}`}
                    initial={{ opacity: 0, rotateY: -75, scale: 0.94 }}
                    animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                    transition={{ duration: 0.38, delay: 0.24 + idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <span className="forged-addon-diamond" aria-hidden="true">
                      {buildRevealed ? <span /> : <em className="sealed-q">?</em>}
                    </span>
                    <span className="forged-addon-name">
                      {buildRevealed ? addon : `Скрыто печатью #${idx + 1}`}
                    </span>
                  </Motion.div>
                ))}
              </div>
            </div>
          )}

          {/* Perks (4 sealed Entity diamonds by default; revealed on toggle or private link) */}
          {data.perks && (
            <div className={`reveal-block ${perksLocked ? 'is-locked' : ''}`}>
              <div className="reveal-block-head">
                <div className="reveal-block-title">
                  <span className="block-rivet" aria-hidden="true" />
                  <span>Навыки ({data.perks.length})</span>
                </div>
                {onReroll && (
                  <button
                    type="button"
                    className={`forged-lock ${perksLocked ? 'locked' : ''}`}
                    onClick={() => setPerksLocked((v) => !v)}
                    aria-pressed={perksLocked}
                  >
                    <IconLock locked={perksLocked} />
                    <span>{perksLocked ? 'Закреплено' : 'Закрепить'}</span>
                  </button>
                )}
              </div>
              <div className="reveal-perks-grid flip-perspective">
                {data.perks.map((perk, idx) => (
                  <Motion.div
                    key={`perk-${idx}-${buildRevealed ? perk : 'sealed'}-${perksLocked ? 'locked' : rerollEpoch}`}
                    className={`forged-perk ${buildRevealed ? '' : 'is-sealed'}`}
                    initial={{ opacity: 0, rotateY: -80, scale: 0.92 }}
                    animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.28 + idx * 0.055, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="forged-perk-diamond" aria-hidden="true">
                      <span>{buildRevealed ? idx + 1 : '?'}</span>
                    </div>
                    <span className="forged-perk-name">
                      {buildRevealed ? perk : `Тайный навык #${idx + 1}`}
                    </span>
                  </Motion.div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom forged action dock */}
        <div className="reveal-actions">
          {/* Primary private share button for the killer */}
          <button
            type="button"
            className={`forged-secret-link-btn ${linkCopied ? 'is-success' : ''}`}
            onClick={copyLink}
          >
            {linkCopied ? <IconCheck size={15} /> : <IconLink />}
            <span>
              {linkCopied
                ? 'Ссылка скопирована — отправьте маньяку в ЛС'
                : isSecretLink
                  ? 'Скопировать ссылку на билд'
                  : 'Скопировать ссылку с билдом для маньяка'}
            </span>
          </button>

          {onReroll && (
            <div className="reveal-actions-secondary">
              <button
                type="button"
                className="forged-btn"
                onClick={() => onReroll('perks', perksLocked)}
                disabled={perksLocked}
              >
                <IconRefresh />
                <span>Перки</span>
              </button>
              <button
                type="button"
                className="forged-btn"
                onClick={() => onReroll('addons', addonsLocked)}
                disabled={addonsLocked}
              >
                <IconRefresh />
                <span>Аддоны</span>
              </button>
              <button
                type="button"
                className="forged-btn"
                onClick={() => onReroll('all', false)}
              >
                <IconRefresh />
                <span>Всё</span>
              </button>
            </div>
          )}

          <button type="button" className="forged-return-btn" onClick={onClose}>
            <span className="forged-return-bg" aria-hidden="true" />
            <span className="forged-return-label">
              {isSecretLink ? 'Открыть колесо DBD' : 'Вернуться к колесу'}
            </span>
          </button>
        </div>
      </Motion.aside>
    </Motion.div>
  );
};

export default RevealStage;
