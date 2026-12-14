/** Today in India as YYYY-MM-DD. The server runs on UTC, which is still yesterday there until 5:30 am. */
export function todayInIndia(now: number = Date.now()): string {
  return new Date(now + 5.5 * 3600000).toISOString().slice(0, 10);
}
