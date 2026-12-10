/** Spending categories, their colours, and keyword rules for auto-categorising. */

export const CATEGORIES = [
  'Housing',
  'Bills & Utilities',
  'Groceries',
  'Dining',
  'Gas & Transport',
  'Shopping',
  'Subscriptions',
  'Health',
  'Pets',
  'Entertainment',
  'Travel',
  'Gifts',
  'Work Expenses',
  'Fees & Interest',
  'Income',
  'Transfer',
  'Investing',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number] | string;

/** Categories that are about moving or earning money rather than spending it. */
export const NON_SPEND_CATEGORIES = new Set(['Income', 'Transfer', 'Investing']);

const COLORS: Record<string, string> = {
  Housing: '#7C5CBF',
  'Bills & Utilities': '#3A6EA5',
  Groceries: '#3E8E6A',
  Dining: '#D07A2D',
  'Gas & Transport': '#B8A02A',
  Shopping: '#C24E7A',
  Subscriptions: '#5B7FD6',
  Health: '#2E9AA0',
  Pets: '#B07A4F',
  Entertainment: '#A65CC2',
  Travel: '#2D8FD0',
  Gifts: '#D45A5A',
  'Work Expenses': '#6B7F3A',
  'Fees & Interest': '#8A7F72',
  Income: '#2F7D5B',
  Transfer: '#7A8490',
  Investing: '#4F7CAC',
  Other: '#9A948A',
};

export function categoryColor(category: string): string {
  return COLORS[category] ?? '#9A948A';
}

/** Ordered: more specific patterns first (UBER EATS before UBER). Matched case-insensitively as substrings. */
const BUILT_IN_RULES: [string, Category][] = [
  ['PROPERTY MANAGEMENT', 'Housing'],
  ['MORTGAGE', 'Housing'],
  [' RENT', 'Housing'],
  ['CONDO FEE', 'Housing'],
  ['UBER EATS', 'Dining'],
  ['UBEREATS', 'Dining'],
  ['DOORDASH', 'Dining'],
  ['SKIPTHEDISHES', 'Dining'],
  ['MCDONALD', 'Dining'],
  ['TIM HORTONS', 'Dining'],
  ['STARBUCKS', 'Dining'],
  ['RESTAURANT', 'Dining'],
  ['PIZZA', 'Dining'],
  ['SUSHI', 'Dining'],
  ['CAFE', 'Dining'],
  ['COFFEE', 'Dining'],
  ['BELL CANADA', 'Bills & Utilities'],
  ['BELL MOBILITY', 'Bills & Utilities'],
  ['ROGERS', 'Bills & Utilities'],
  ['TELUS', 'Bills & Utilities'],
  ['FIDO', 'Bills & Utilities'],
  ['KOODO', 'Bills & Utilities'],
  ['FREEDOM MOBILE', 'Bills & Utilities'],
  ['HYDRO', 'Bills & Utilities'],
  ['ENBRIDGE', 'Bills & Utilities'],
  ['INSURANCE', 'Bills & Utilities'],
  ['LOBLAW', 'Groceries'],
  ['NO FRILLS', 'Groceries'],
  ['NOFRILLS', 'Groceries'],
  ['SOBEYS', 'Groceries'],
  ['FOOD BASICS', 'Groceries'],
  ['FRESHCO', 'Groceries'],
  ['FARM BOY', 'Groceries'],
  ['SUPERSTORE', 'Groceries'],
  ['WHOLE FOODS', 'Groceries'],
  ['SAFEWAY', 'Groceries'],
  ['INSTACART', 'Groceries'],
  ['COSTCO', 'Groceries'],
  ['WALMART', 'Groceries'],
  ['METRO ', 'Groceries'],
  ['SHELL', 'Gas & Transport'],
  ['ESSO', 'Gas & Transport'],
  ['PETRO', 'Gas & Transport'],
  ['CHEVRON', 'Gas & Transport'],
  ['HUSKY', 'Gas & Transport'],
  ['ULTRAMAR', 'Gas & Transport'],
  ['PRESTO', 'Gas & Transport'],
  ['PARKING', 'Gas & Transport'],
  ['IMPARK', 'Gas & Transport'],
  ['UBER', 'Gas & Transport'],
  ['LYFT', 'Gas & Transport'],
  ['NETFLIX', 'Subscriptions'],
  ['SPOTIFY', 'Subscriptions'],
  ['DISNEY', 'Subscriptions'],
  ['CRAVE', 'Subscriptions'],
  ['APPLE.COM', 'Subscriptions'],
  ['GOOGLE', 'Subscriptions'],
  ['YOUTUBE', 'Subscriptions'],
  ['PRIME VIDEO', 'Subscriptions'],
  ['ADOBE', 'Subscriptions'],
  ['AMAZON', 'Shopping'],
  ['ARITZIA', 'Shopping'],
  ['WINNERS', 'Shopping'],
  ['HOMESENSE', 'Shopping'],
  ['IKEA', 'Shopping'],
  ['CANADIAN TIRE', 'Shopping'],
  ['BEST BUY', 'Shopping'],
  ['LULULEMON', 'Shopping'],
  ['SEPHORA', 'Shopping'],
  ['INDIGO', 'Shopping'],
  ['ZARA', 'Shopping'],
  ['PET VALU', 'Pets'],
  ['PETSMART', 'Pets'],
  ['PETLAND', 'Pets'],
  ['GLOBAL PET', 'Pets'],
  ['CHEWY', 'Pets'],
  ['VETERINAR', 'Pets'],
  ['ANIMAL HOSP', 'Pets'],
  ['ANIMAL CLINIC', 'Pets'],
  ['SHOPPERS DRUG', 'Health'],
  ['PHARMA', 'Health'],
  ['REXALL', 'Health'],
  ['DENTAL', 'Health'],
  ['CLINIC', 'Health'],
  ['PHYSIO', 'Health'],
  ['GOODLIFE', 'Health'],
  ['CINEPLEX', 'Entertainment'],
  ['TICKETMASTER', 'Entertainment'],
  ['STEAM', 'Entertainment'],
  ['PLAYSTATION', 'Entertainment'],
  ['NINTENDO', 'Entertainment'],
  ['AIR CANADA', 'Travel'],
  ['WESTJET', 'Travel'],
  ['PORTER AIR', 'Travel'],
  ['AIRBNB', 'Travel'],
  ['EXPEDIA', 'Travel'],
  ['BOOKING.COM', 'Travel'],
  ['HOTEL', 'Travel'],
];

export type CategoryRule = { pattern: string; category: string };

/** Household rules first (they're the user's own corrections), then the built-ins. */
export function categorize(description: string, rules: CategoryRule[] = []): Category | null {
  const d = ` ${description.toUpperCase()}`;
  for (const r of rules) if (d.includes(r.pattern.toUpperCase())) return r.category;
  for (const [pattern, category] of BUILT_IN_RULES) if (d.includes(pattern)) return category;
  return null;
}

const PREFIXES = [
  /^pre-authorized debit to /i,
  /^pre-authorized credit from /i,
  /^online bill payment for /i,
  /^bill payment to /i,
  /^payment to /i,
  /^purchase at /i,
  /^interac e-transfer (to|from) /i,
];

/**
 * A short, stable merchant name for "always categorise like this":
 * "Pre-authorized Debit to BELL CANADA" → "BELL CANADA", "SHELL C02146" → "SHELL".
 */
export function merchantKey(description: string): string {
  let d = description.trim();
  for (const re of PREFIXES) d = d.replace(re, '');
  d = d.replace(/,.*$/, '').replace(/\(.*?\)/g, '');
  const words: string[] = [];
  for (const w of d.split(/\s+/)) {
    if (!w || /\d/.test(w) || w === '#') break;
    words.push(w);
  }
  return (words.join(' ') || d).toUpperCase().slice(0, 40).trim();
}
