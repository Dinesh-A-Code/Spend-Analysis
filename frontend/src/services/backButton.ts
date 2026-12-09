import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

/**
 * Android hardware/gesture back button.
 *
 * Without a listener Capacitor closes the app on every back press. Order here:
 * 1. close the most recently opened sheet or dialog,
 * 2. otherwise go back one screen,
 * 3. on the screens a user starts from (or with no history), exit the app.
 */
const EXIT_SCREENS = new Set(['/', '/login', '/dashboard']);
const openOverlays: Array<() => void> = [];

let initialised = false;

export function initBackButton(): void {
  if (initialised || !Capacitor.isNativePlatform()) return;
  initialised = true;

  void App.addListener('backButton', ({ canGoBack }) => {
    const closeTopOverlay = openOverlays[openOverlays.length - 1];
    if (closeTopOverlay) {
      closeTopOverlay();
    } else if (canGoBack && !EXIT_SCREENS.has(window.location.pathname)) {
      window.history.back();
    } else {
      void App.exitApp();
    }
  });
}

/** While `isOpen`, the back button calls `onClose` instead of leaving the screen. */
export function useCloseOnBack(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const close = () => onCloseRef.current();
    openOverlays.push(close);
    return () => {
      const index = openOverlays.lastIndexOf(close);
      if (index !== -1) openOverlays.splice(index, 1);
    };
  }, [isOpen]);
}
