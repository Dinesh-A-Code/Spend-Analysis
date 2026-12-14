import React, { useId } from 'react';

/** The app's own page background, so the icon, launch screen and app read as one surface. */
const LOGO_BG = '#F2F2F4';
const INK = '#111113';
const COIN = '#F2B705';

const STITCH =
  'M176.2 94.4A12.7 12.7 0 0 1 181 104.3V162.3A12.7 12.7 0 0 1 168.3 175H71.6A12.7 12.7 0 0 1 58.9 162.3V104.3A12.7 12.7 0 0 1 71.6 91.6H78';

interface LogoProps {
  className?: string;
  /** Draw the rounded app-icon background behind the mark. */
  tile?: boolean;
  /** Play the opening: wallet appears, coin drops in, stitching runs round to the arrow. */
  animated?: boolean;
}

/**
 * The Traceit Money mark on a 240-unit grid. The coin carries a ring in the background colour,
 * which is what cuts the notch in the wallet, so the mark must sit on LOGO_BG.
 */
export const Logo: React.FC<LogoProps> = ({ className, tile = false, animated = false }) => {
  const maskId = `stitch${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg viewBox="0 0 240 240" className={`${animated ? 'logo-play overflow-visible' : ''} ${className ?? ''}`} aria-hidden="true">
      {tile && <rect width="240" height="240" rx="54" fill={LOGO_BG} />}
      <g className="logo-wallet">
        <g className="logo-dip">
          <rect x="42.6" y="75" width="155" height="116.2" rx="23.6" fill={INK} />
          {animated && (
            // A solid line drawn over the dashes reveals them one after another.
            <mask id={maskId} maskUnits="userSpaceOnUse" x="40" y="70" width="160" height="125">
              <path className="logo-thread" d={STITCH} pathLength={1} fill="none" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" strokeDasharray="1 2" />
            </mask>
          )}
          <g fill="none" stroke="#FFFFFF" strokeWidth="7.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={STITCH} strokeDasharray="9.6 15.9" mask={animated ? `url(#${maskId})` : undefined} />
            <path className="logo-tip" d="M79.6 83L88.2 91.6L79.6 100.2" />
          </g>
        </g>
      </g>
      <g className="logo-coin">
        <g className="logo-settle">
          <circle cx="134" cy="75.2" r="37" fill={LOGO_BG} />
          <circle cx="134" cy="75.2" r="29.4" fill={COIN} />
          <path
            d="M120.6 58.7H146.2M120.6 66.8H146.2M128.8 58.7A8.05 8.05 0 0 1 128.8 74.8H121.6L138.6 91.8"
            fill="none"
            stroke={INK}
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </svg>
  );
};

/** Shown while a saved login is being checked. The logo waits a moment so fast starts stay clean. */
export const LaunchScreen: React.FC = () => (
  <div className="min-h-screen min-h-[100dvh] bg-background flex items-center justify-center" role="status" aria-label="Loading Traceit Money">
    <Logo className="launch-logo w-60 h-60" />
  </div>
);
