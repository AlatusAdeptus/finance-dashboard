export const DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY'];

const PATTERNS = {
  'YYYY-MM-DD': { re: /^(\d{4})-(\d{1,2})-(\d{1,2})$/, order: ['y', 'm', 'd'] },
  'DD/MM/YYYY': { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: ['d', 'm', 'y'] },
  'MM/DD/YYYY': { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: ['m', 'd', 'y'] },
  'DD.MM.YYYY': { re: /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, order: ['d', 'm', 'y'] },
};

const pad = (n) => String(n).padStart(2, '0');

function isRealDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseDate(raw, format) {
  const pattern = PATTERNS[format];
  if (!pattern || typeof raw !== 'string') return null;
  const match = pattern.re.exec(raw.trim());
  if (!match) return null;
  const parts = {};
  pattern.order.forEach((key, i) => { parts[key] = Number(match[i + 1]); });
  if (!isRealDate(parts.y, parts.m, parts.d)) return null;
  return `${parts.y}-${pad(parts.m)}-${pad(parts.d)}`;
}

export function isValidIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && parseDate(s, 'YYYY-MM-DD') === s;
}

export function isValidMonth(s) {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

export function monthOf(isoDate) {
  return isoDate.slice(0, 7);
}
