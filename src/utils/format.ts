export function formatCurrency(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(safe);
  const formatted =
    symbol === '₹'
      ? abs.toLocaleString('en-IN')
      : abs.toLocaleString('en-US');
  return `${safe < 0 ? '-' : ''}${symbol}${formatted}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function derivePrefix(name: string, fallback = 'INV'): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ` ${ONES[o]}` : ''}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) return twoDigits(rest);
  return `${ONES[h]} Hundred${rest ? ` ${twoDigits(rest)}` : ''}`;
}

function currencyWord(symbol: string): string {
  if (symbol === '₹') return 'Rupees';
  if (symbol === '$') return 'Dollars';
  if (symbol === '€') return 'Euros';
  if (symbol === '£') return 'Pounds';
  if (symbol === 'AED') return 'Dirhams';
  return 'Units';
}

export function amountInWords(amount: number, symbol = '₹'): string {
  if (!Number.isFinite(amount)) return `Zero ${currencyWord(symbol)} Only`;
  let n = Math.max(0, Math.round(amount));
  if (n === 0) return `Zero ${currencyWord(symbol)} Only`;

  const parts: string[] = [];

  if (symbol === '₹') {
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    if (crore) parts.push(`${threeDigits(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (n) parts.push(threeDigits(n));
  } else {
    const million = Math.floor(n / 1000000);
    n %= 1000000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    if (million) parts.push(`${threeDigits(million)} Million`);
    if (thousand) parts.push(`${threeDigits(thousand)} Thousand`);
    if (n) parts.push(threeDigits(n));
  }

  return `${parts.join(' ')} ${currencyWord(symbol)} Only`;
}
