/* Crisp inline SVG icon set used across the HUD and modals. */

export const TallyEmblem = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <g stroke="#ff3b4e" strokeWidth="2.2" strokeLinecap="round">
      <line x1="5" y1="4" x2="5" y2="20" />
      <line x1="9.6" y1="4" x2="9.6" y2="20" />
      <line x1="14.4" y1="4" x2="14.4" y2="20" />
      <line x1="19" y1="4" x2="19" y2="20" />
    </g>
    <line x1="3" y1="17.5" x2="21" y2="7" stroke="#f6d598" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const IconElimination = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <circle cx="10" cy="10" r="7" />
    <path d="M7.2 7.2l5.6 5.6M12.8 7.2l-5.6 5.6" strokeLinecap="round" />
  </svg>
);

export const IconPerks = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="6.2" y="6.2" width="7.6" height="7.6" rx="1.2" transform="rotate(45 10 10)" />
  </svg>
);

export const IconAddons = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1.2" />
    <rect x="11" y="3.5" width="5.5" height="5.5" rx="1.2" />
    <rect x="3.5" y="11" width="5.5" height="5.5" rx="1.2" />
    <rect x="11" y="11" width="5.5" height="5.5" rx="1.2" />
  </svg>
);

export const IconMap = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M10 17s5.5-4.3 5.5-8.5a5.5 5.5 0 1 0-11 0C4.5 12.7 10 17 10 17z" />
    <circle cx="10" cy="8.5" r="1.8" />
  </svg>
);

export const IconMutator = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path
      d="M10 2.8l2 4.4 4.8.6-3.5 3.3.9 4.7-4.2-2.3-4.2 2.3.9-4.7-3.5-3.3 4.8-.6 2-4.4z"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconSliders = () => (
  <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M3 6h14M3 14h14" strokeLinecap="round" />
    <circle cx="7.5" cy="6" r="2.2" fill="#0f1218" />
    <circle cx="13" cy="14" r="2.2" fill="#0f1218" />
  </svg>
);

export const IconClose = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
  </svg>
);

export const IconLock = ({ locked }) => (
  <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="4.5" y="9" width="11" height="8" rx="1.8" />
    {locked ? (
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" strokeLinecap="round" />
    ) : (
      <path d="M7 9V6.5a3 3 0 0 1 5.6-1.4" strokeLinecap="round" />
    )}
  </svg>
);

export const IconRefresh = () => (
  <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
    <path d="M16.5 10a6.5 6.5 0 1 1-1.7-4.4" strokeLinecap="round" />
    <path d="M16.5 3.5v3.2h-3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconLink = () => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path
      d="M8.5 11.5l3-3M7 13a3 3 0 0 1 0-4.2l1.8-1.8a3 3 0 0 1 4.2 0M13 7a3 3 0 0 1 0 4.2L11.2 13a3 3 0 0 1-4.2 0"
      strokeLinecap="round"
    />
  </svg>
);

export const IconCheck = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
    <path d="M4.5 10.5l3.6 3.6 7.4-7.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconHistory = () => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M3.5 10a6.5 6.5 0 1 0 1.9-4.6" strokeLinecap="round" />
    <path d="M3.5 3.8v3h3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M10 6.5V10l2.4 1.6" strokeLinecap="round" />
  </svg>
);

export const IconChevron = ({ open }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
    style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 200ms ease' }}
  >
    <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconEye = ({ open }) => (
  <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M2.2 10s3-5.2 7.8-5.2S17.8 10 17.8 10s-3 5.2-7.8 5.2S2.2 10 2.2 10z" strokeLinejoin="round" />
    <circle cx="10" cy="10" r="2.3" />
    {!open && <path d="M3.5 16.5L16.5 3.5" strokeLinecap="round" />}
  </svg>
);
