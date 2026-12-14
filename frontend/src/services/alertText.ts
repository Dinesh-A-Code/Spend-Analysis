/** Reads the wording of a UPI app's payment notification. */

export interface AlertPayment {
  type: 'Debit' | 'Credit';
  amount: number;
  merchant: string;
  ref?: string;
}

const AMOUNT = String.raw`(?:₹|\bRs\b\.?|\bINR\b)\s*(\d[\d,]*(?:\.\d{1,2})?)`;
/** The payment failed, was only asked for, or is still to come. */
const NOT_FINISHED =
  /\b(fail(ed|ure)?|declined|unsuccessful|cancelled|canceled|expired|pending|processing|in progress|request(s|ed|ing)?|remind(er)?|due|overdue|upcoming|scheduled|will be|pay now)\b/i;
/** An advert, unless the same notification also reports money the user paid ("Paid ₹50 to Ravi. You won a scratch card!"). */
const PROMOTION = /\b(cashback|scratch|won|win|reward(s|ed)?|offer|voucher|coupon|discount|loan|eligible|up ?to|get|save)\b/i;
const SUCCESS = String.raw`(?:successfully\s+)?`;

/** The payee's name without what follows it in the sentence. */
function cleanName(raw: string): string {
  return raw
    .split(/\n|\s(?:is|was|has)\s|\s+(?:failed|pending|declined|cancelled|expired)\b|\s(?:via|using|from|on|in|for|at)\s(?=your\b|upi\b|\d|google pay|phonepe|paytm|successful|completed|been\b)|\s+(?:successful(?:ly)?|completed|upi\s+(?:ref|transaction|lite)|transaction\s+id|txn|ref\b|utr\b)|\s[-–|•·]\s|(?<=[a-z0-9)]{3})[.!]\s|[.!,]$/i)[0]
    .replace(/^["'\s]+|["'\s.,!]+$/g, '')
    .trim()
    .slice(0, 80);
}

/**
 * Reads one notification. 'ignore' means it is certainly not a finished payment; null means it mentions money in a way
 * this version does not recognise, so it is shown to the user instead of being guessed at.
 */
export function readAlert(title: string, text: string): AlertPayment | 'ignore' | null {
  const all = `${title}\n${text}`.replace(/[ \t ]+/g, ' ').trim();
  const refs = all.match(/(?<![\d.])\d{12}(?![\d.])/g);
  const ref = refs?.length === 1 && /\b(upi|utr|ref|txn|transaction)\b/i.test(all) ? { ref: refs[0] } : {};
  const build = (type: 'Debit' | 'Credit', amount: string, name: string): AlertPayment | null => {
    const value = Number(amount.replace(/,/g, ''));
    const merchant = cleanName(name);
    return value > 0 && merchant.length > 1 && !/^(your|you|a\/c|bank|account)\b/i.test(merchant) ? { type, amount: value, merchant, ...ref } : null;
  };
  const first = (type: 'Debit' | 'Credit', patterns: Array<[string, number, number]>): AlertPayment | null => {
    for (const [pattern, amount, name] of patterns) {
      const m = all.match(new RegExp(pattern, 'im'));
      const payment = m && build(type, m[amount], m[name]);
      if (payment) return payment;
    }
    return null;
  };

  // A shop may be called "Reward Store" or "Due Coffee", so the name itself is left out of these checks
  const around = (p: AlertPayment | null) => (p ? all.replace(p.merchant, ' ') : all);

  // Money in is checked first: "Ravi sent ₹50 to your bank account" also contains "sent ₹50 to"
  const credit = first('Credit', [
    [String.raw`^(?!you\b)(.{2,80}?)\s+(?:has\s+)?(?:paid|sent)\s+you\s+${AMOUNT}`, 2, 1],
    [String.raw`^(?!you\b)(.{2,80}?)\s+(?:has\s+)?(?:paid|sent)\s+${AMOUNT}\s+to\s+(?:you\b|your\b)`, 2, 1],
    [String.raw`received\s+${AMOUNT}\s+from\s+(.+)`, 1, 2],
    [String.raw`${AMOUNT}\s+(?:has been\s+|was\s+)?(?:received|credited)\s+(?:[^\n]{0,40}?\s)?from\s+(.+)`, 1, 2],
  ]);
  if (credit) return NOT_FINISHED.test(around(credit)) || PROMOTION.test(all) ? 'ignore' : credit;

  const moneyIn = /\b(received|credited|refund(ed)?)\b|\b(to|paid|sent) you(r)?\b/i.test(all);
  const debit = moneyIn ? null : first('Debit', [
    [String.raw`(?:paid|sent|transferred)\s+${AMOUNT}\s+${SUCCESS}to\s+(.+)`, 1, 2],
    [String.raw`${AMOUNT}\s+(?:has been\s+|was\s+)?${SUCCESS}(?:paid|sent|transferred)\s+${SUCCESS}to\s+(.+)`, 1, 2],
    // "Complete your payment of ₹120 to Zomato" is not a payment yet
    ...(/\b(success(ful(ly)?)?|completed|done|made|paid|sent)\b/i.test(all)
      ? ([[String.raw`(?:payment|transfer)\s+of\s+${AMOUNT}\s+(?:made\s+)?to\s+(.+)`, 1, 2]] as Array<[string, number, number]>)
      : []),
    [String.raw`(?:payment|transfer|transaction|paid|sent)[^\n]{0,30}\n\s*${AMOUNT}\s+to\s+(.+)`, 1, 2],
    [String.raw`(?:paid|sent|payment)\s+${SUCCESS}to\s+([^\n₹]+?)\s*(?:\n|[-:–]|\bof\b)\s*${AMOUNT}`, 2, 1],
    [String.raw`${AMOUNT}\s+debited[^\n]{0,60}?\s(?:for|to|towards)\s+(.+)`, 1, 2],
  ]);
  if (debit) return NOT_FINISHED.test(around(debit)) ? 'ignore' : debit;
  return NOT_FINISHED.test(all) || PROMOTION.test(all) ? 'ignore' : null;
}
