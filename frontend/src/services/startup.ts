import { api, LAST_DATE_KEY } from './api.js';
import { loadAnchorDate } from './anchorDate.js';

let startup: Promise<void> | null = null;

/**
 * Fetches everything Home shows, all at once, while the logo opening plays.
 * The answers land in the API cache, so Home draws straight away. Never rejects:
 * if something fails, Home asks again itself and shows its own message.
 *
 * Home needs the opening date before it can ask for spending. The date used last
 * time is almost always still right, so spending is requested with it immediately
 * instead of waiting a full round trip for the server to confirm it.
 */
export function loadStartupData(): Promise<void> {
  startup ??= (async () => {
    if (!api.getToken()) return;
    const lastDate = localStorage.getItem(LAST_DATE_KEY);
    const guess = lastDate ? api.getUPIAnalysis('daily', lastDate) : Promise.resolve();
    const spending = loadAnchorDate().then((date) => {
      if (api.getToken()) localStorage.setItem(LAST_DATE_KEY, date);
      return api.getUPIAnalysis('daily', date);
    });
    await Promise.allSettled([guess, spending, api.getInsights(), api.getStatementSummary()]);
  })();
  return startup;
}
