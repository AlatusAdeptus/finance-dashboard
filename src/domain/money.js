export class AmountParseError extends Error {
  constructor(raw) {
    super(`Unrecognized amount '${raw}'`);
    this.name = 'AmountParseError';
  }
}

// toFixed first so values like 10.005 (stored as 10.00499…) round the way people expect.
export function toCents(amount) {
  return Math.round(Number((amount * 100).toFixed(6)));
}

export function fromCents(cents) {
  return cents / 100;
}

/**
 * Parse a bank amount cell into signed integer cents.
 * Returns null for a blank cell; throws AmountParseError for anything unparseable.
 */
export function parseAmount(raw, { decimalComma = false } = {}) {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim();
  if (s === '') return null;

  let negative = false;
  // Debit/credit markers some banks append: "12.50 DR", "12.50 CR".
  const marker = /(?<=[\d)])\s*(CR|DR)$/i.exec(s);
  if (marker) {
    if (marker[1].toUpperCase() === 'DR') negative = true;
    s = s.slice(0, marker.index);
  }
  if (/^\(.*\)$/.test(s)) {
    negative = !negative;
    s = s.slice(1, -1);
  }
  // Only currency symbols, ISO currency codes and spaces are dropped; any other letter is an error.
  s = s.replace(/\p{Sc}/gu, '').replace(/^[A-Z]{3}(?=[\s\d.,+(-])|(?<=[\d\s])[A-Z]{3}$/, '').replace(/\s+/g, '');
  if (s.endsWith('-') && s.length > 1 && !s.startsWith('-')) {
    negative = !negative;
    s = s.slice(0, -1);
  }

  const signMatch = /^([+-]?)(.*)$/.exec(s);
  if (signMatch[1] === '-') negative = !negative;
  let body = signMatch[2];
  if (!/^[\d.,]+$/.test(body)) throw new AmountParseError(raw);

  if (decimalComma) {
    if ((body.match(/,/g) || []).length > 1) throw new AmountParseError(raw);
    body = body.replace(/\./g, '').replace(',', '.');
  } else {
    body = body.replace(/,/g, '');
  }

  const m = /^(\d*)(?:\.(\d{1,2}))?$/.exec(body);
  if (!m || (m[1] === '' && m[2] === undefined)) throw new AmountParseError(raw);

  const whole = Number(m[1] || '0');
  const frac = Number((m[2] || '').padEnd(2, '0'));
  const cents = whole * 100 + frac;
  return negative ? -cents : cents;
}
