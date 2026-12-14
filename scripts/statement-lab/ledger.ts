/**
 * The "truth" behind the statement lab: a year of made-up but realistic Indian spending.
 * Every transaction knows its real date, amount, merchant, category and the UPI app it was paid from,
 * so whatever the app reads back from a generated statement can be marked right or wrong.
 * All people, account numbers and references are invented. Same seed, same data.
 */
export type App = 'Google Pay' | 'PhonePe' | 'Paytm';
export type Mode = 'UPI' | 'CARD' | 'ATM' | 'NEFT' | 'IMPS' | 'ACH' | 'INTEREST' | 'CHARGE';

export interface Payee {
  /** Name as banks print it (often the legal name) */
  name: string;
  /** Names that count as a correct reading, besides a shortened `name` */
  also?: string[];
  vpa: string;
  bank: string; // ifsc prefix
  category: string;
  range: [number, number];
  weight: number;
}

export interface Tx {
  date: string;
  time: string;
  amount: number;
  type: 'Debit' | 'Credit';
  mode: Mode;
  payee: Payee;
  app: App | null;
  /** The remark the payer's app attached */
  note: string;
  ref: string;
  balance: number;
}

const p = (name: string, vpa: string, bank: string, category: string, lo: number, hi: number, weight = 1, also: string[] = []): Payee =>
  ({ name, vpa, bank, category, range: [lo, hi], weight, also });

/** VPAs are the shop's own, so a shop paid from any app may well end in @ybl or @paytm. */
export const PAYEES: Payee[] = [
  p('SWIGGY', 'swiggy@ybl', 'YESB', 'Food', 120, 680, 9),
  p('BUNDL TECHNOLOGIES', 'swiggystores@icici', 'ICIC', 'Food', 90, 900, 3, ['Swiggy']),
  p('ZOMATO LIMITED', 'zomato-order@ptybl', 'YESB', 'Food', 150, 750, 8),
  p('ZEPTO MARKETPLACE PRIVATE LIMITED', 'zeptonow@ybl', 'YESB', 'Food', 80, 900, 5),
  p('BLINKIT', 'blinkit.rzp@hdfcbank', 'HDFC', 'Food', 70, 950, 5),
  p('AVENUE SUPERMARTS LTD', 'dmart.store@hdfcbank', 'HDFC', 'Food', 400, 3200, 2, ['DMart']),
  p('BIGBASKET', 'bigbasket@ybl', 'YESB', 'Food', 250, 2200, 2),
  p('SRI MURUGAN TEA STALL', 'paytmqr2810050501011abc@paytm', 'PYTM', 'Food', 10, 60, 10),
  p('HOTEL SARAVANA BHAVAN', 'q123456789@ybl', 'YESB', 'Food', 90, 480, 5),
  p('A2B ADYAR ANANDA BHAVAN', 'a2b.velachery@okaxis', 'UTIB', 'Food', 80, 520, 3),
  p('KAVERI BAKERY', 'bharatpe.90012345678@fbpe', 'FDRL', 'Food', 30, 260, 4),
  p('DOMINOS PIZZA', 'dominos@axisbank', 'UTIB', 'Food', 250, 900, 2, ["Domino's"]),
  p('STARBUCKS COFFEE', 'starbucks.tata@hdfcbank', 'HDFC', 'Food', 280, 620, 1),
  p('AMAZON PAY INDIA', 'amazon@apl', 'UTIB', 'Shopping', 150, 4500, 5, ['Amazon']),
  p('FLIPKART INTERNET PVT LTD', 'flipkart@axisbank', 'UTIB', 'Shopping', 199, 5200, 4),
  p('MYNTRA DESIGNS PVT LTD', 'myntra@axisbank', 'UTIB', 'Shopping', 399, 3200, 2),
  p('MEESHO', 'meesho@ybl', 'YESB', 'Shopping', 150, 1200, 2),
  p('NYKAA E RETAIL', 'nykaa@hdfcbank', 'HDFC', 'Shopping', 299, 1900, 1),
  p('RELIANCE TRENDS', 'trends.pos@icici', 'ICIC', 'Shopping', 399, 2800, 1),
  p('POORVIKA MOBILES', 'poorvika@okicici', 'ICIC', 'Shopping', 199, 3500, 1),
  p('UBER INDIA SYSTEMS PVT LTD', 'uber@axisbank', 'UTIB', 'Transport', 70, 620, 5, ['Uber']),
  p('OLA CABS', 'olacabs@ybl', 'YESB', 'Transport', 60, 540, 4),
  p('RAPIDO', 'rapido@ybl', 'YESB', 'Transport', 35, 220, 6),
  p('INDIAN RAILWAYS IRCTC', 'irctc@sbi', 'SBIN', 'Transport', 120, 2400, 2, ['IRCTC']),
  p('CHENNAI METRO RAIL LTD', 'cmrl@sbi', 'SBIN', 'Transport', 20, 100, 5),
  p('INDIAN OIL CORPORATION', 'indianoil.petrol@sbi', 'SBIN', 'Transport', 200, 2100, 3),
  p('HPCL VELAN FUELS', 'paytm-hpcl7788@paytm', 'PYTM', 'Transport', 200, 2000, 2),
  p('NETC FASTAG RECHARGE', 'netc.fastag@icici', 'ICIC', 'Transport', 200, 1000, 1),
  p('TNEB CHENNAI', 'billdesk.tneb@icici', 'ICIC', 'Bills', 350, 2600, 1),
  p('BHARTI AIRTEL LIMITED', 'airtelin@hdfcbank', 'HDFC', 'Bills', 199, 999, 2),
  p('RELIANCE JIO INFOCOMM', 'jio@citibank', 'CITI', 'Bills', 199, 899, 2, ['Jio']),
  p('ACT FIBERNET', 'actcorp@hdfcbank', 'HDFC', 'Bills', 590, 1180, 1),
  p('INDANE GAS AGENCY', 'indane@sbi', 'SBIN', 'Bills', 820, 950, 1),
  p('VI PREPAID', 'vodafoneidea@icici', 'ICIC', 'Bills', 179, 719, 1, ['Vi']),
  p('UDEMY INDIA LLP', 'udemy@hdfcbank', 'HDFC', 'Education', 399, 3200, 1),
  p('ANNA UNIVERSITY FEES', 'annauniv@sbi', 'SBIN', 'Education', 500, 9000, 1),
  p('HIGGINBOTHAMS BOOKS', 'higginbothams@okhdfcbank', 'HDFC', 'Education', 150, 1400, 1),
  p('BOOKMYSHOW', 'bookmyshow@axisbank', 'UTIB', 'Entertainment', 190, 1200, 2),
  p('PVR INOX LIMITED', 'pvrinox@hdfcbank', 'HDFC', 'Entertainment', 180, 980, 2),
  p('STEAM GAMES', 'steam.billdesk@hdfcbank', 'HDFC', 'Entertainment', 99, 2100, 1),
  p('APOLLO PHARMACY', 'apollopharmacy@ybl', 'YESB', 'Health', 60, 1600, 3),
  p('MEDPLUS MEDICAL STORES', 'medplus@hdfcbank', 'HDFC', 'Health', 40, 900, 2),
  p('TATA 1MG', '1mg@hdfcbank', 'HDFC', 'Health', 150, 1800, 1),
  p('DR MEHTA HOSPITALS', 'drmehta@okicici', 'ICIC', 'Health', 400, 4200, 1),
  p('GROWW INVEST TECH', 'groww@yesbank', 'YESB', 'Investments', 500, 5000, 1),
  p('ZERODHA BROKING LTD', 'zerodhabroking@hdfcbank', 'HDFC', 'Investments', 1000, 8000, 1),
  p('NETFLIX ENTERTAINMENT', 'netflixupi.payu@hdfcbank', 'HDFC', 'Subscriptions', 149, 649, 1),
  p('SPOTIFY INDIA LLP', 'spotify.bdsi@icici', 'ICIC', 'Subscriptions', 119, 179, 1),
  p('GOOGLE PLAY', 'playstore@axisbank', 'UTIB', 'Subscriptions', 59, 399, 2),
  p('YOUTUBE PREMIUM', 'ytpremium@axisbank', 'UTIB', 'Subscriptions', 129, 149, 1),
  // People: no category can be known, so 'Other' is the right answer
  p('RAVI KUMAR S', 'ravikumar.s91@okhdfcbank', 'HDFC', 'Other', 50, 3000, 3),
  p('PRIYA NATARAJAN', '9876500011@ybl', 'KKBK', 'Other', 50, 2500, 3),
  p('MOHAMMED IRFAN', 'irfan.md@paytm', 'PYTM', 'Other', 20, 1500, 3),
  p('LAKSHMI NARAYANAN', 'lakshminar@oksbi', 'SBIN', 'Other', 100, 4000, 2),
  p('VIJAY BUSHAN', 'vijaybushan@ibl', 'ICIC', 'Other', 40, 900, 2),
  p('STEFFI CABRAL', 'steffi.c@okaxis', 'UTIB', 'Other', 40, 900, 1),
];

const CARD: Payee[] = [
  p('CROMA ELECTRONICS', '', '', 'Shopping', 499, 9000, 1),
  p('WESTSIDE TRENT LTD', '', '', 'Shopping', 499, 4200, 1),
  p('SHELL PETROL PUMP', '', '', 'Transport', 300, 2500, 2),
  p('MCDONALDS FAMILY REST', '', '', 'Food', 150, 800, 2),
  p('FORTIS HOSPITAL', '', '', 'Health', 500, 6000, 1),
  p('DECATHLON SPORTS', '', '', 'Shopping', 299, 3800, 1),
];
const ATM = p('ATM', '', '', 'Other', 500, 5000, 1, ['ATM cash']);
const SALARY = p('ZENWAY SOFTWARE PVT LTD', '', 'HDFC', 'Other', 62000, 62000, 1);
const LANDLORD = p('S RAMANATHAN', '', 'SBIN', 'Bills', 14500, 14500, 1);
const SIP = p('INDIAN CLEARING CORP', '', '', 'Investments', 3000, 3000, 1, ['Mutual fund SIP']);
const INTEREST = p('INTEREST', '', '', 'Other', 120, 480, 1);
const CHARGE = p('SMS CHARGES', '', '', 'Other', 17.7, 17.7, 1);

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const USER_NOTES: Record<string, string[]> = {
  Food: ['lunch', 'tea', 'dinner', 'snacks'],
  Other: ['thanks', 'for trip', 'movie split', 'loan'],
  Transport: ['ride', 'petrol'],
};

export function makeLedger(seed: number, startDate = '2025-12-01', days = 365): Tx[] {
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const weighted = (list: Payee[]) => {
    let n = r() * list.reduce((s, x) => s + x.weight, 0);
    for (const x of list) if ((n -= x.weight) <= 0) return x;
    return list[list.length - 1];
  };
  // Round rupees most of the time, paise now and then
  const money = (x: Payee) => {
    const v = x.range[0] + r() * (x.range[1] - x.range[0]);
    return x.range[0] === x.range[1] ? x.range[0] : r() < 0.8 ? Math.round(v) : Math.round(v * 100) / 100;
  };
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join('');
  const out: Tx[] = [];
  const start = Date.parse(`${startDate}T00:00:00Z`);
  let balance = 48250.4;

  for (let d = 0; d < days; d++) {
    const day = new Date(start + d * 86400000);
    const date = day.toISOString().slice(0, 10);
    const dom = day.getUTCDate();
    const yy = date.slice(3, 4);
    const doy = String(Math.floor((Date.parse(date) - Date.parse(`${date.slice(0, 4)}-01-01`)) / 86400000) + 1).padStart(3, '0');
    const today: Array<Omit<Tx, 'balance' | 'time' | 'date'>> = [];
    const add = (mode: Mode, payee: Payee, type: 'Debit' | 'Credit', app: App | null = null, note = '') =>
      today.push({ amount: money(payee), type, mode, payee, app, note, ref: `${yy}${doy}${digits(8)}` });

    if (dom === 1) add('NEFT', SALARY, 'Credit');
    if (dom === 3) add('IMPS', LANDLORD, 'Debit', null, 'room rent');
    if (dom === 7) add('ACH', SIP, 'Debit');
    if (dom === 30 && day.getUTCMonth() % 3 === 2) add('INTEREST', INTEREST, 'Credit');
    if (dom === 15 && day.getUTCMonth() % 3 === 0) add('CHARGE', CHARGE, 'Debit');
    if (r() < 0.07) add('ATM', { ...ATM, range: [500 * Math.ceil(r() * 6), 0] }, 'Debit');
    if (r() < 0.12) add('CARD', weighted(CARD), 'Debit');
    const n = 1 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const payee = weighted(PAYEES);
      const roll = r();
      const app: App = roll < 0.45 ? 'Google Pay' : roll < 0.8 ? 'PhonePe' : 'Paytm';
      const own = USER_NOTES[payee.category];
      const note =
        own && r() < 0.15 ? pick(own)
          : app === 'PhonePe' ? 'Payment from PhonePe'
            : app === 'Paytm' ? (r() < 0.7 ? 'Sent using Paytm' : 'UPI')
              : 'UPI';
      add('UPI', payee, 'Debit', app, note);
      // The same tea bought twice in a day: two real payments, not a duplicate
      if (payee.name.includes('TEA') && r() < 0.3) today.push({ ...today[today.length - 1], ref: `${yy}${doy}${digits(8)}` });
    }
    if (r() < 0.1) {
      const friend = pick(PAYEES.filter((x) => x.category === 'Other'));
      // Money a friend sends carries the friend's app in the remark, not the user's
      add('UPI', friend, 'Credit', null, pick(['Payment from PhonePe', 'Sent using Paytm', 'UPI']));
    }
    for (const t of today) {
      if (t.mode === 'ATM') t.amount = t.payee.range[0];
      if (t.type === 'Debit' && balance - t.amount < 200) continue; // never overdrawn
      balance = Math.round((balance + (t.type === 'Debit' ? -t.amount : t.amount)) * 100) / 100;
      const mins = 420 + Math.floor(r() * 900);
      out.push({ ...t, date, time: `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`, balance });
    }
  }
  return out;
}
