/** Whole upload journeys (bank file, then app files) against whichever database DATABASE_URL names. Use a throwaway one. */
import { importAll } from './adapter.js';

const ok = await importAll();
console.log('journeys ok:', ok);
process.exit(ok ? 0 : 1);
