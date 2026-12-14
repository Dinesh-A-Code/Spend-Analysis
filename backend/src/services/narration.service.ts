import { CategorizationService } from './categorization.service.js';
import { type PaymentSource, type TransactionType } from '../types/index.js';

/**
 * Makes sense of the one-line remark a bank prints for each payment, for example
 *   UPI-SWIGGY-SWIGGY@YBL-YESB0YBLUPI-412345678901-PAYMENT FROM PHONE
 *   UPI/DR/412345678901/RAVI KUMAR/HDFC/ravi@okhdfcbank/UPI
 */

const NOISE_WORDS = new Set(
  ('UPI UPIAR UPIAB UPIOUT IN OUT DR CR D C P2M P2A P2P MOB PAYMENT PAYMENTS PAY POS ATM ATW NEFT IMPS RTGS ACH ACHDR ACHCR ECS NACH MMT VPS BIL INB PUR ' +
    'PURCHASE TO BY FROM TRANSFER TRF TFR DEBIT CREDIT CARD INTENT COLLECT MANDATE MANDATEREQUEST REQUEST OTHPOS OTHPG CRADJ DRADJ ADJ NA').split(' ')
);

/** Payee bank codes and names that sit next to the payee's name. */
const BANK = /^(yesb|hdfc|icic|utib|sbin|pytm|fdrl|citi|kkbk|punb|barb|cnrb|ubin|idib|idfb|indb|ioba|bkid|cbin|ucba|mahb|rbl[sn]|aubl|tmbl|kvbl|jiop|airp|ippb|dbss|hsbc|scbl|psib|karb|sibl)$|\bbank\b|payments ban/i;
const IFSC = /^[a-z]{4}0[a-z0-9]{6}$/i;
const REF = /^\d{6,}$/;

/** UPI IDs printed on shop QR codes are serial numbers, not names. */
const QR_ID = /^(paytmqr|paytm-?\d|q\d{5}|bharatpe|bharatqr|gpay-?\d|vyapar|eazypay|pos\.|ezetap|mab\.|pinelabs|\d+$)/i;
const GATEWAYS = /^(rzp|razorpay|payu|billdesk\w*|cashfree|cf|bdsi|ccavenue|payments?|pay|upi|bd|store|order|online|pos|qr|\d+)$/i;

/** Remarks the paying app adds by itself. Banks cut them short, so "Payment from Ph" has to count too. */
const APP_REMARKS: Array<[PaymentSource, RegExp]> = [
  ['PhonePe', /^(payment|paid|sent|pay)(from|via|using|through|by|on)ph(o|on|one|onep|onepe)?(app|upi)?$/],
  ['Paytm', /^(payment|paid|sent|pay)(from|via|using|through|by|on)payt(m\w*)?$/],
  ['Google Pay', /^(payment|paid|sent|pay)(from|via|using|through|by|on)(goog(l|le|lep|lepa|lepay)?|gpay|gp)(app|upi)?$/]
];
const APP_REMARK_START = /^(payment|paid|sent|pay)\s*(fr(om?)?|via|us(ing?)?|through|by|on)\b/i;

/** Slash-style remarks keep hyphens inside names; hyphen-style ones use them between the parts. */
function splitParts(description: string): string[] {
  const slashes = (description.match(/\//g) ?? []).length;
  const separator = slashes >= 2 && !/^upi-/i.test(description) ? /[/*|]|--/ : /[/\-*|:]+/;
  return description.replace(/^(to|by)\s+transfer\s*-\s*|^debit\s*-\s*/i, '').split(separator).map((p) => p.trim()).filter(Boolean);
}

/**
 * The UPI app a payment was made from, and only when the statement really says so.
 *
 * The UPI ID in a remark (swiggy@ybl, shop@paytm) belongs to the person or shop being PAID, so it says nothing
 * about the app the user paid with. On money received, the remark was written by the sender's app, not the user's.
 */
export function detectPaymentSource(description: string, type: TransactionType = 'Debit'): PaymentSource {
  if (type !== 'Debit') return 'Unknown/Other';
  for (const part of description.toLowerCase().split(/[/\-|·,]+/)) {
    const squeezed = part.replace(/[^a-z]/g, '');
    const hit = APP_REMARKS.find(([, pattern]) => pattern.test(squeezed));
    if (hit) return hit[0];
  }
  return 'Unknown/Other';
}

/**
 * The 12-digit UPI reference. It is the same number in the bank's statement and in the app's own statement, which is
 * what lets the two be matched. Account and phone numbers can also have 12 digits, so a number that starts with the
 * payment's own year and day (as these references do) is preferred.
 */
export function findUpiReference(description: string, date: string): string | null {
  if (!/upi/i.test(description)) return null;
  const found = [...description.matchAll(/(?<![\d*X])\d{12}(?![\d@])/gi)].map((m) => m[0]);
  if (found.length === 0) return null;
  const day = Math.round((Date.parse(date) - Date.parse(`${date.slice(0, 4)}-01-01`)) / 86400000) + 1;
  const dated = found.find((n) => n[0] === date[3] && Math.abs(Number(n.slice(1, 4)) - day) <= 3);
  return dated ?? found[0];
}

function tidyName(raw: string): string {
  let name = raw.replace(/[_]+/g, ' ').replace(/\s+/g, ' ')
    .replace(/^(m\/s|mr|mrs|ms|dr|shri|smt)\.?\s+(?=\S+\s+\S|\S{4,})/i, (title) => (/^dr/i.test(title) ? title : ''))
    .replace(/[\s,.]+(pvt|private|ltd|limited|llp|inc|limi|limite|priva|privat|pv)\.?(?=\s|$)/gi, '')
    .replace(/^[\s.,()\-]+|[\s.,(\-]+$/g, '');
  if (name === name.toUpperCase() || name === name.toLowerCase()) {
    name = name.toLowerCase().replace(/[a-z][a-z'&]*/g, (w, at: number) =>
      // Initials and names without vowels (SVS, KKR) stay in capitals
      w.length > 1 && !/[aeiouy]/.test(w) && w.length < 5 ? w.toUpperCase() : /\d/.test(name[at - 1] ?? '') ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));
  }
  return name.split(' ').slice(0, 5).join(' ').slice(0, 60);
}

function nameFromUpiId(id: string): string | null {
  const local = id.split('@')[0];
  if (QR_ID.test(local) || /^\d{10,12}$/.test(local)) return null;
  const words = local.split(/[._-]+/).map((w) => w.replace(/\d+$/, '')).filter((w) => w.length > 1 && !GATEWAYS.test(w));
  return words.length ? tidyName(words.join(' ')) : null;
}

/** Best reading of who was paid (or who paid), from the bank's remark or an app statement's "Paid to ..." line. */
export function deriveMerchant(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim();
  const isUpi = /upi/i.test(text);

  const fromApp = text.match(/^(?:paid to|received from)\s+(.+?)(?:\s+·\s+(\S+@\S+))?$/i);
  if (fromApp) return CategorizationService.findBrand(fromApp[1])?.name ?? tidyName(fromApp[1]);

  if (/^(atm|atw|nwd|eaw|cam)\b|\bcash wdl\b|\batm[ -]*(cash|wdl|withdrawal)/i.test(text) && !isUpi) return 'ATM cash';
  if (!isUpi && /\bint(erest)?\b\.?\s*(pd|paid|credit|on)|credit (of )?interest/i.test(text)) return 'Interest';

  if (!isUpi && /\b[csi]?gst\b|\b(charges?|chrgs?|chgs?|fees?)\b/i.test(text) && !/\//.test(text)) return 'Bank charges';

  // Card purchases: "POS 512967XXXXXX4021 CROMA", "by debit card-OTHPOS533512345678CROMA", "PURCHASE CROMA CHENNAI IN 13:44"
  const card = text.match(/(?:othpos|othpg)\s*\d*\s*(.+?)(?:--|$)/i) ?? text.match(/^purchase\s+(.+?)(?:\s+in)?\s+\d{1,2}:\d{2}/i) ?? text.match(/^pos\s+[\dx*]{6,}\s+(.+)$/i);
  if (card) return CategorizationService.findBrand(card[1])?.name ?? tidyName(card[1]);

  const parts = splitParts(text);
  const upiIds = text.match(/[\w.]+(?:-[\w.]+)?@[a-z]+/gi) ?? [];
  if (upiIds.some((id) => /add-?money@paytm/i.test(id))) return 'Paytm wallet';
  if (upiIds.some((id) => /^goog-?payment@/i.test(id))) return 'Google Pay reward';

  const isName = (part: string) => {
    if (part.includes('@') || IFSC.test(part) || REF.test(part) || BANK.test(part) || APP_REMARK_START.test(part)) return false;
    const words = part.split(/\s+/).filter((w) => !NOISE_WORDS.has(w.toUpperCase()) && /[a-z]{2,}/i.test(w) && !/\d{4,}/.test(w) && !/^x{2,}\d*$/i.test(w));
    return words.length > 0;
  };
  const cleanName = (part: string) => part.split(/\s+/).filter((w) => !NOISE_WORDS.has(w.toUpperCase()) && !/\d{4,}/.test(w) && !/^x{3,}\d*$/i.test(w)).join(' ');

  let name: string | null = null;
  const idAt = parts.findIndex((p) => p.includes('@'));
  if (isUpi && /^upi\/mob\//i.test(text)) name = null; // UPI/MOB/<ref>/<remark>: the payee is not printed at all
  else if (isUpi && idAt > 0 && IFSC.test(parts[idAt + 2] ?? '') && isName(parts[idAt + 1] ?? '') && !parts.slice(0, idAt).some(isName)) name = parts[idAt + 1];
  else if (isUpi && REF.test(parts[1] ?? '') && idAt === 3 && !IFSC.test(parts[4] ?? '')) name = null; // UPI/<ref>/<remark>/<upi id>/<bank>: part 2 is a remark
  else if (/^mmt\/imps/i.test(text) && parts.length >= 5) name = isName(parts[4]) ? parts[4] : parts[3]; // MMT/IMPS/<ref>/<remark>/<name>/<ifsc>
  else {
    const before = isUpi && idAt > 0 ? parts.slice(0, idAt) : parts;
    name = before.find(isName) ?? (isUpi ? null : parts.find((p) => BANK.test(p) && !IFSC.test(p) && p.includes(' ')) ?? null);
  }

  // A known brand in the name or in the payee's UPI ID beats the raw text ("BILLDESKTEZ" + billdesk.tneb@icici is TNEB)
  const ids = upiIds.map((id) => id.split('@')[0].replace(/[._-]+/g, ' ')).join(' ');
  const brand = CategorizationService.findBrand(name ?? '') ?? CategorizationService.findBrand(ids);
  if (brand) return brand.name;
  if (name) {
    const tidy = tidyName(cleanName(name));
    if (tidy.length >= 2) return tidy;
  }
  for (const id of upiIds) {
    const fromId = nameFromUpiId(id);
    if (fromId) return fromId;
  }
  return isUpi ? 'UPI payment' : 'Statement transaction';
}

/** The part of a remark worth searching for category words: no UPI IDs, reference numbers, bank names or app remarks. */
export function categoryText(description: string): string {
  return splitParts(description)
    .filter((p) => !IFSC.test(p) && !REF.test(p) && !BANK.test(p) && !APP_REMARK_START.test(p))
    .map((p) => p.replace(/@[a-z0-9.]+/gi, ' '))
    .join(' ');
}
