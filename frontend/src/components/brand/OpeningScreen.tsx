import React, { useEffect, useState } from 'react';
import { loadStartupData } from '../../services/startup.js';
import { Logo } from './Logo.js';

/** The logo finishes drawing at 2s and rests briefly. Keep in step with the .logo-play delays in index.css. */
const INTRO_MS = 2200;
const LEAVE_MS = 350;
/** On a very slow connection, stop holding the logo and let the screen show its own loading state. */
const MAX_HOLD_MS = 8000;

export type OpeningPhase = 'playing' | 'leaving' | 'done';

/**
 * Runs the logo opening once per app start. It leaves when the animation has finished
 * and the first screen has its data, whichever is later.
 */
export function useOpening(session: { isLoading: boolean; needsData: boolean }): { phase: OpeningPhase; animated: boolean; skip: () => void } {
  const [animated] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [introPlayed, setIntroPlayed] = useState(!animated);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [phase, setPhase] = useState<OpeningPhase>('playing');

  useEffect(() => {
    let alive = true;
    const settle = () => { if (alive) setDataLoaded(true); };
    void loadStartupData().then(settle);
    const intro = setTimeout(() => setIntroPlayed(true), INTRO_MS);
    const giveUp = setTimeout(settle, MAX_HOLD_MS);
    return () => {
      alive = false;
      clearTimeout(intro);
      clearTimeout(giveUp);
    };
  }, []);

  const ready = introPlayed && !session.isLoading && (dataLoaded || !session.needsData);
  useEffect(() => {
    if (phase === 'playing' && ready) setPhase('leaving');
  }, [phase, ready]);
  useEffect(() => {
    if (phase !== 'leaving') return;
    const timer = setTimeout(() => setPhase('done'), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  return { phase, animated, skip: () => setIntroPlayed(true) };
}

interface OpeningScreenProps {
  animated: boolean;
  leaving: boolean;
  onSkip: () => void;
}

/** Full-screen logo opening, laid over the app while the first screen gets ready underneath. */
export const OpeningScreen: React.FC<OpeningScreenProps> = ({ animated, leaving, onSkip }) => (
  <div
    className={`fixed inset-0 z-[200] bg-background flex items-center justify-center ${leaving ? 'opening-leave' : ''}`}
    onClick={onSkip}
    role="status"
    aria-label="Opening Traceit Money"
  >
    <Logo animated={animated} className="w-60 h-60" />
  </div>
);
