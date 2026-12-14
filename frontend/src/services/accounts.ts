import type { ConnectedAccount } from '../types/index.js';

/** Hidden accounts that only hold transactions: an uploaded statement, hand-typed entries, payment alerts. */
const NOT_A_BANK = new Set(['statement', 'manual', 'alerts']);

export const isConnectedBank = (a: ConnectedAccount): boolean => a.consent_granted === 1 && !NOT_A_BANK.has(a.provider_id ?? '');
