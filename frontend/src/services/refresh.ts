import { useEffect, useRef } from 'react';

const EVENT = 'app:refresh';

/** Ask every open screen to reload its data (pull-to-refresh, the offline banner's Retry...). */
export function requestRefresh(): void {
  window.dispatchEvent(new Event(EVENT));
}

/** Run `reload` whenever a refresh is requested. */
export function useOnRefresh(reload: () => void): void {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    const handler = () => latest.current();
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, []);
}
