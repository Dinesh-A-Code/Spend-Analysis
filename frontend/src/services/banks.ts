/**
 * Which bank a statement is from. An open file says so itself (its IFSC code or letterhead). A locked PDF is
 * encrypted, name and all, so until it is unlocked only the file name can tell, or the user.
 */

interface Bank {
  name: string;
  /** First four letters of the bank's IFSC codes */
  ifsc: string[];
  /** How the bank is written in letterheads and file names */
  names: RegExp;
  /** How the PDF password is usually formed. Only where the bank says so or independent guides agree. */
  password?: string[];
}

const BANKS: Bank[] = [
  { name: 'State Bank of India', ifsc: ['SBIN'], names: /state bank of india|\bsbi\b|\byono\b/i, password: [
    'Sent by email: the last 5 digits of your registered mobile number, then your date of birth as DDMMYY. For a mobile ending in 43210 and a birth date of 9 May 2001, that is 43210090501.',
    'Downloaded in YONO: your date of birth as DDMM, then @, then the last 4 digits of your mobile number. For the same person, that is 0905@3210.',
  ] },
  { name: 'HDFC Bank', ifsc: ['HDFC'], names: /\bhdfc\b/i, password: ['Your Customer ID, numbers only. It is printed on your cheque book and passbook.'] },
  { name: 'ICICI Bank', ifsc: ['ICIC'], names: /\bicici\b/i },
  { name: 'Axis Bank', ifsc: ['UTIB'], names: /\baxis ?bank\b|\baxis\b/i },
  { name: 'Kotak Mahindra Bank', ifsc: ['KKBK'], names: /\bkotak\b/i, password: ['Your CRN (Customer Relationship Number). It is on your debit card and in the Kotak app.'] },
  { name: 'Punjab National Bank', ifsc: ['PUNB'], names: /punjab national bank|\bpnb\b/i },
  { name: 'Bank of Baroda', ifsc: ['BARB'], names: /bank of baroda|\bbob\b/i },
  { name: 'Canara Bank', ifsc: ['CNRB'], names: /\bcanara\b/i },
  { name: 'Union Bank of India', ifsc: ['UBIN'], names: /union bank(?: of india)?/i },
  { name: 'Bank of India', ifsc: ['BKID'], names: /bank of india|\bboi\b/i },
  { name: 'Indian Bank', ifsc: ['IDIB'], names: /\bindian bank\b/i },
  { name: 'Indian Overseas Bank', ifsc: ['IOBA'], names: /indian overseas|\biob\b/i },
  { name: 'Central Bank of India', ifsc: ['CBIN'], names: /central bank of india/i },
  { name: 'UCO Bank', ifsc: ['UCBA'], names: /\buco\b/i },
  { name: 'Bank of Maharashtra', ifsc: ['MAHB'], names: /bank of maharashtra/i },
  { name: 'Punjab & Sind Bank', ifsc: ['PSIB'], names: /punjab (&|and) sind/i },
  { name: 'IDFC FIRST Bank', ifsc: ['IDFB'], names: /\bidfc\b/i },
  { name: 'IndusInd Bank', ifsc: ['INDB'], names: /\bindusind\b/i },
  { name: 'YES Bank', ifsc: ['YESB'], names: /\byes ?bank\b/i },
  { name: 'Federal Bank', ifsc: ['FDRL'], names: /\bfederal\b/i },
  { name: 'IDBI Bank', ifsc: ['IBKL'], names: /\bidbi\b/i },
  { name: 'South Indian Bank', ifsc: ['SIBL'], names: /south indian bank/i },
  { name: 'Karur Vysya Bank', ifsc: ['KVBL'], names: /karur vysya|\bkvb\b/i },
  { name: 'City Union Bank', ifsc: ['CIUB'], names: /city union/i },
  { name: 'Karnataka Bank', ifsc: ['KARB'], names: /karnataka bank/i },
  { name: 'Tamilnad Mercantile Bank', ifsc: ['TMBL'], names: /tamilnad mercantile|\btmb\b/i },
  { name: 'RBL Bank', ifsc: ['RATN'], names: /\brbl\b/i },
  { name: 'Bandhan Bank', ifsc: ['BDBL'], names: /\bbandhan\b/i },
  { name: 'DCB Bank', ifsc: ['DCBL'], names: /\bdcb\b/i },
  { name: 'CSB Bank', ifsc: ['CSBK'], names: /\bcsb\b|catholic syrian/i },
  { name: 'Jammu & Kashmir Bank', ifsc: ['JAKA'], names: /jammu (&|and) kashmir bank|\bj ?& ?k bank/i },
  { name: 'Dhanlaxmi Bank', ifsc: ['DLXB'], names: /dhanlaxmi/i },
  { name: 'AU Small Finance Bank', ifsc: ['AUBL'], names: /\bau (small|bank)/i },
  { name: 'Equitas Small Finance Bank', ifsc: ['ESFB'], names: /\bequitas\b/i },
  { name: 'Ujjivan Small Finance Bank', ifsc: ['UJVN'], names: /\bujjivan\b/i },
  { name: 'Standard Chartered', ifsc: ['SCBL'], names: /standard chartered/i },
  { name: 'HSBC', ifsc: ['HSBC'], names: /\bhsbc\b/i },
  { name: 'DBS Bank', ifsc: ['DBSS'], names: /\bdbs\b|\bdigibank\b/i },
  { name: 'Airtel Payments Bank', ifsc: ['AIRP'], names: /airtel payments/i },
  { name: 'India Post Payments Bank', ifsc: ['IPOS'], names: /india post payments|\bippb\b/i },
];

export const BANK_NAMES = BANKS.map((b) => b.name).sort((a, b) => a.localeCompare(b));
export const passwordHints = (bank: string | null): string[] => BANKS.find((b) => b.name === bank)?.password ?? [];

/** The bank named in a text. "State Bank of India" also contains "Bank of India", so the longest match wins. */
function bankNamed(text: string): string | null {
  let best: { name: string; length: number } | null = null;
  for (const b of BANKS) {
    const length = text.match(b.names)?.[0].length ?? 0;
    if (length > (best?.length ?? 0)) best = { name: b.name, length };
  }
  return best?.name ?? null;
}

export const bankFromFileName = (file: string): string | null =>
  bankNamed(file.replace(/\.[a-z]+$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^A-Za-z&]+/g, ' '));

/**
 * The bank named at the top of an open statement. Only the lines above the transactions are passed in: the
 * payments below them are full of other banks' names.
 */
export function bankFromLetterhead(lines: string[]): string | null {
  for (const line of lines) {
    for (const [, code] of line.matchAll(/\b([A-Z]{4})0[A-Z0-9]{6}\b/g)) {
      const bank = BANKS.find((b) => b.ifsc.includes(code));
      if (bank) return bank.name;
    }
  }
  for (const line of lines) {
    const bank = bankNamed(line);
    if (bank) return bank;
  }
  // A smaller or co-operative bank we don't list still prints its name on a line of its own
  const own = lines.map((l) => l.trim()).find((l) => l.length <= 60 && /^[A-Za-z&.,'() -]*\bbank\b(?: of [a-z]+)?,?(?: (?:ltd|limited)\.?)?$/i.test(l) && l.split(' ').length > 1 && !/\b(your|the bank|account|statement|with)\b/i.test(l));
  return own ?? null;
}
