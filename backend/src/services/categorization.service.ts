import { type Category } from '../types/index.js';

export const VALID_CATEGORIES: Category[] = [
  'Food',
  'Shopping',
  'Transport',
  'Bills',
  'Education',
  'Entertainment',
  'Health',
  'Investments',
  'Subscriptions',
  'Other'
];

/**
 * Well-known payees. Banks print legal names and cut them short ("BUNDL TECHNOLO", "AVENUE SUPERMA"), so each
 * pattern covers the forms that show up in statements. Order matters: "Amazon Prime" comes before "Amazon".
 * Patterns run on lower-case text; \b at the start stops "ola" matching "cola".
 */
const BRANDS: Array<[name: string, category: Category, pattern: RegExp]> = [
  ['Amazon Prime', 'Subscriptions', /\bamazon ?prime|\bprime ?video/],
  ['YouTube', 'Subscriptions', /\byoutube|\bytpremium/],
  ['Google Play', 'Subscriptions', /\bgoogle ?play|\bplaystore/],
  ['Google One', 'Subscriptions', /\bgoogle ?(one|storage|workspace)/],
  ['Netflix', 'Subscriptions', /\bnetflix/],
  ['Spotify', 'Subscriptions', /\bspotify/],
  ['JioHotstar', 'Subscriptions', /\b(disney|jio) ?hotstar|\bhotstar|\bjiocinema/],
  ['SonyLIV', 'Subscriptions', /\bsony ?liv/],
  ['ZEE5', 'Subscriptions', /\bzee5/],
  ['Apple', 'Subscriptions', /\bapple ?(services|media|\.com|com ?bill)|\bitunes|\bicloud/],
  ['ChatGPT', 'Subscriptions', /\bchatgpt|\bopenai/],

  ['Swiggy', 'Food', /\bswiggy|\bbundl ?tech|\binstamart/],
  ['Zomato', 'Food', /\bzomato|\beternal l(td|imited)/],
  ['Zepto', 'Food', /\bzepto|\bkiranakart/],
  ['Blinkit', 'Food', /\bblinkit|\bgrofers|\bblink ?commerce/],
  ['BigBasket', 'Food', /\bbig ?basket|\bbbnow|\bsupermarket grocer/],
  ['DMart', 'Food', /\bd ?mart\b|\bavenue ?super|\bavenue e ?comm/],
  ['JioMart', 'Food', /\bjio ?mart|\breliance ?(fresh|smart)/],
  ['Dunzo', 'Food', /\bdunzo/],
  ["Domino's", 'Food', /\bdomino|\bjubilant ?food/],
  ["McDonald's", 'Food', /\bmc ?donald|\bhardcastle/],
  ['KFC', 'Food', /\bkfc\b|\bdevyani ?inter/],
  ['Starbucks', 'Food', /\bstarbucks/],
  ['Pizza Hut', 'Food', /\bpizza ?hut/],
  ['Burger King', 'Food', /\bburger ?king/],
  ['A2B', 'Food', /\ba2b\b|\badyar ?ananda/],
  ['Saravana Bhavan', 'Food', /\bsaravana ?bha|\bhotel ?sarav?/],
  ['EatClub', 'Food', /\beat ?(club|sure)|\bfaasos|\brebel ?foods/],

  ['Uber', 'Transport', /\buber/],
  ['Ola', 'Transport', /\bola\b|\bola ?(cabs|money|electric)|\bani ?tech/],
  ['Rapido', 'Transport', /\brapido|\broppen/],
  ['Namma Yatri', 'Transport', /\bnamma ?yatri|\bjuspay ?mobil/],
  ['redBus', 'Transport', /\bred ?bus|\bibibo/],
  ['IRCTC', 'Transport', /\birctc|\bindian ?rail|\bsouthern ?rail/],
  ['ixigo', 'Transport', /\bixigo|\ble ?travenues|\bconfirmtkt/],
  ['MakeMyTrip', 'Transport', /\bmake ?my ?trip|\bgoibibo/],
  ['IndiGo', 'Transport', /\binter ?globe ?avi|\bindigo ?(air|6e)/],
  ['Air India', 'Transport', /\bair ?india/],
  ['FASTag', 'Transport', /\bfast ?ag\b|\bfastag|\bnetc\b/],
  ['Indian Oil', 'Transport', /\bindian ?oil|\biocl\b/],
  ['Chennai Metro', 'Transport', /\bchennai ?met|\bcmrl\b/],
  ['HPCL', 'Transport', /\bhpcl|\bhindustan ?petro/],
  ['Bharat Petroleum', 'Transport', /\bbpcl|\bbharat ?petro/],
  ['Shell', 'Transport', /\bshell ?(petrol|india|fuel)/],

  ['Amazon', 'Shopping', /\bamazon|@apl\b/],
  ['Flipkart', 'Shopping', /\bflipkart|\bekart\b/],
  ['Myntra', 'Shopping', /\bmyntra/],
  ['Meesho', 'Shopping', /\bmeesho|\bfashnear/],
  ['AJIO', 'Shopping', /\bajio/],
  ['Nykaa', 'Shopping', /\bnykaa|\bfsn ?e ?comm/],
  ['Tata CLiQ', 'Shopping', /\btata ?cliq/],
  ['Croma', 'Shopping', /\bcroma\b|\binfiniti ?retail/],
  ['Reliance Digital', 'Shopping', /\breliance ?digital/],
  ['Reliance Trends', 'Shopping', /\breliance ?(trends|retail)|\btrends\b/],
  ['Lifestyle', 'Shopping', /\blife ?style\b/],
  ['Westside', 'Shopping', /\bwestside|\btrent ?l/],
  ['Decathlon', 'Shopping', /\bdecathlon/],
  ['Poorvika', 'Shopping', /\bpoorvika/],
  ['Lenskart', 'Shopping', /\blenskart/],
  ['IKEA', 'Shopping', /\bikea/],
  ['H&M', 'Shopping', /\bh ?& ?m\b|\bhennes/],

  ['Airtel', 'Bills', /\bairtel/],
  ['Jio', 'Bills', /\bjio\b|\bjio ?(prepaid|postpaid|fiber|recharge|info)|\breliance ?j/],
  ['Vi', 'Bills', /\bvodafone|\bvi ?(prepaid|postpaid|recharge)|\bidea ?cell/],
  ['BSNL', 'Bills', /\bbsnl/],
  ['ACT Fibernet', 'Bills', /\bact ?(fiber|corp)|\batria ?conv/],
  ['TNEB', 'Bills', /\btneb|\btangedco|\btnpdcl/],
  ['BESCOM', 'Bills', /\bbescom/],
  ['Tata Power', 'Bills', /\btata ?power/],
  ['Adani Electricity', 'Bills', /\badani ?(elec|gas)/],
  ['Indane Gas', 'Bills', /\bindane/],
  ['HP Gas', 'Bills', /\bhp ?gas/],
  ['Bharat Gas', 'Bills', /\bbharat ?gas/],
  ['Tata Play', 'Bills', /\btata ?(play|sky)/],
  ['CRED', 'Bills', /\bcred\b|\bcred ?club|\bdreamplug/],

  ['Udemy', 'Education', /\budemy/],
  ['Coursera', 'Education', /\bcoursera/],
  ['Unacademy', 'Education', /\bunacademy|\bsorting ?hat/],
  ['Higginbothams', 'Education', /\bhigginbot/],
  ['Physics Wallah', 'Education', /\bphysics ?wallah/],
  ["BYJU'S", 'Education', /\bbyju/],

  ['BookMyShow', 'Entertainment', /\bbook ?my ?show|\bbig ?tree ?ent/],
  ['PVR INOX', 'Entertainment', /\bpvr|\binox\b/],
  ['Steam', 'Entertainment', /\bsteam\b|\bsteam ?(games|power)|\bvalve\b/],
  ['PlayStation', 'Entertainment', /\bplaystation/],
  ['Dream11', 'Entertainment', /\bdream ?11/],

  ['Apollo', 'Health', /\bapollo/],
  ['MedPlus', 'Health', /\bmed ?plus|\boptival/],
  ['Tata 1mg', 'Health', /\b(tata ?)?1 ?mg\b/],
  ['PharmEasy', 'Health', /\bpharm ?easy/],
  ['NetMeds', 'Health', /\bnet ?meds/],
  ['Practo', 'Health', /\bpracto/],
  ['Cult.fit', 'Health', /\bcult ?\.?fit|\bcure ?fit/],

  ['Zerodha', 'Investments', /\bzerodha/],
  ['Groww', 'Investments', /\bgroww|\bnextbillion/],
  ['Upstox', 'Investments', /\bupstox|\brksv/],
  ['Angel One', 'Investments', /\bangel ?(one|brok)/],
  ['Kuvera', 'Investments', /\bkuvera/],
  ['smallcase', 'Investments', /\bsmallcase/],
  ['LIC', 'Investments', /\blic\b|\blic ?of ?india|\blife ?insurance ?corp/],
  ['Mutual fund SIP', 'Investments', /\bindian ?clearing ?corp|\bbse ?star|\bnse ?clearing/]
];

/** Words that point clearly at one category. Matched at the start of a word; three letters or fewer must be the whole word. */
const WORDS: Array<[Category, string[]]> = [
  ['Health', ['pharmacy', 'pharma', 'medical', 'medicals', 'hospit', 'clinic', 'doctor', 'dental', 'diagnostic', 'medicine', 'scans', 'labs', 'lab', 'optical', 'nursing home', 'ayurved', 'gym', 'fitness']],
  ['Transport', ['petrol', 'diesel', 'fuel', 'filling station', 'cabs', 'taxi', 'metro', 'bus', 'buses', 'mtc', 'tnstc', 'ksrtc', 'railway', 'train', 'parking', 'toll', 'airline', 'airways', 'flight', 'travels', 'auto driver', 'ride', 'season ticket']],
  ['Education', ['tuition', 'course', 'college', 'school', 'univers', 'exam', 'coaching', 'academy', 'classes', 'books', 'book shop', 'stationery', 'xerox', 'library', 'edtech', 'institute']],
  ['Bills', ['electricity', 'water board', 'water bill', 'water tax', 'gas agency', 'gas bill', 'gas', 'broadband', 'wifi', 'postpaid', 'prepaid', 'recharge', 'dth', 'rent', 'maintenance', 'society', 'utility', 'property tax', 'cesc', 'bill', 'emi', 'loan repay', 'credit card']],
  ['Entertainment', ['cinema', 'cinemas', 'movie', 'movies', 'theatre', 'gaming', 'games', 'concert', 'amusement', 'event', 'events']],
  ['Investments', ['mutual fund', 'stocks', 'broking', 'securities', 'insurance', 'sip', 'nps', 'demat', 'hdfc life', 'icici pru', 'sbi life', 'policy']],
  ['Subscriptions', ['subscription', 'patreon']],
  ['Food', [
    'restaurant', 'cafe', 'coffee', 'tea', 'chai', 'bakery', 'bakes', 'baker', 'canteen', 'mess', 'hotel', 'bhavan', 'biryani', 'biriyani', 'tiffin', 'dosa', 'idli', 'pizza',
    'burger', 'juice', 'ice cream', 'sweets', 'snacks', 'dining', 'dhaba', 'kitchen', 'foods', 'food', 'eatery', 'grill', 'chicken', 'mutton', 'meat', 'fish', 'milk', 'dairy',
    'aavin', 'grocer', 'grocery', 'supermarket', 'super market', 'hypermarket', 'provision', 'kirana', 'vegetable', 'fruit', 'star bazaar', 'lunch', 'dinner', 'breakfast'
  ]],
  ['Shopping', ['apparel', 'clothing', 'garments', 'textile', 'silks', 'fashion', 'footwear', 'shoes', 'electronics', 'mobiles', 'furniture', 'jewel', 'jewellers', 'thangamaligai', 'cosmetics', 'sports', 'gift', 'zara']],
  // Broad words last: "Apollo Medical Stores" is Health, not Shopping
  ['Shopping', ['store', 'stores', 'mart', 'mall', 'shop', 'shopping', 'retail', 'bazaar', 'traders', 'emporium']]
];

const WORD_RULES = WORDS.map(([category, words]) => {
  const forms = words.map((w) => (w.length <= 4 ? `${w}s?\\b` : w).replace(/ /g, ' ?'));
  return { category, pattern: new RegExp(`\\b(?:${forms.join('|')})`) };
});

export class CategorizationService {
  /** The well-known payee named in `text`, if any. */
  public static findBrand(text: string): { name: string; category: Category } | null {
    const t = text.toLowerCase().replace(/[_]+/g, ' ');
    const hit = BRANDS.find(([, , pattern]) => pattern.test(t));
    return hit ? { name: hit[0], category: hit[1] } : null;
  }

  /**
   * Deterministically assigns an approved category. The merchant name decides first; the rest of the
   * description (such as the remark "room rent") is used only when the name says nothing.
   */
  public static categorize(merchant: string, description: string = ''): Category {
    for (const raw of [merchant, description]) {
      const text = raw.toLowerCase().replace(/[_.*]+/g, ' ');
      const brand = this.findBrand(text);
      if (brand) return brand.category;
      const rule = WORD_RULES.find((r) => r.pattern.test(text));
      if (rule) return rule.category;
    }
    return 'Other';
  }

  /**
   * Validates if a given string is an approved Category.
   */
  public static isValidCategory(cat: string): cat is Category {
    return VALID_CATEGORIES.includes(cat as Category);
  }
}
