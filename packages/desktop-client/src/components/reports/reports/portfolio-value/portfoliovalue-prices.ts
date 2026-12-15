// Price API helpers: URL templates and reading prices out of JSON answers.
// Copied from the German Capital Tax widget so the widgets don't depend on each other.

/** Depot trade note, e.g. "10x #IE00EXAMPLE1". Needs the named groups qty and isin. */
export const DEFAULT_TRADE_PATTERN = '^(?<qty>[\\d.,]+)x #(?<isin>\\w{12})\\b';

export type PricePoint = { date: string; price: number };

/**
 * A URL template with {isin} and the given variables replaced. Null without
 * a template, so nothing is fetched.
 */
export function isinUrl(
  isin: string,
  template?: string,
  vars: Readonly<Record<string, string>> = {},
): string | null {
  const source = template?.trim();
  if (!source) {
    return null;
  }
  return Object.entries({ ...vars, isin }).reduce(
    (url, [name, value]) =>
      url.replaceAll(`{${name}}`, encodeURIComponent(value)),
    source,
  );
}

export type PositionType = 'etf' | 'stock';

export const POSITION_TYPES: readonly PositionType[] = ['etf', 'stock'];

/** The marked type of a position; ETF when unmarked or unknown. */
export function positionTypeOf(
  isin: string,
  positionTypes: Readonly<Record<string, string>> = {},
): PositionType {
  const type = positionTypes[isin];
  return POSITION_TYPES.find(t => t === type) ?? 'etf';
}

/** The lookup URL template of a position type: stocks use their own when set. */
export function lookupUrlFor(
  type: PositionType,
  defaultUrl?: string,
  stockUrl?: string,
): string | undefined {
  return type === 'stock' && stockUrl?.trim() ? stockUrl : defaultUrl;
}

/** The site a lookup URL points to, e.g. "example.com"; null for an invalid URL. */
export function lookupSite(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/**
 * Parses German ("1.234,56") and English ("1,234.56") numbers. When both
 * separators occur the last one is the decimal separator; a lone "," is a decimal comma.
 */
export function parseNum(input: string): number | null {
  let s = input.replaceAll(' ', '').trim();
  if (s === '') {
    return null;
  }
  const lc = s.lastIndexOf(',');
  const ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0 && lc > ld) {
    s = s.replaceAll('.', '').replace(',', '.');
  } else if (lc >= 0 && ld >= 0) {
    s = s.replaceAll(',', '');
  } else {
    s = s.replaceAll(',', '.');
  }
  const value = Number(s);
  return Number.isFinite(value) ? value : null;
}

/**
 * The value at a path: dots for fields, [n] for list items, [-1] being the
 * last one, e.g. "series[-1].value.raw"; a leading "$." is allowed. An empty
 * path is the value itself; a missing field gives undefined.
 */
export function readJsonValue(json: unknown, path: string): unknown {
  const source = path.trim().replace(/^\$\.?/, '');
  let value: unknown = json;
  for (const [, key, index] of source.matchAll(/([^.[\]]+)|\[(-?\d+)\]/g)) {
    if (index !== undefined) {
      if (!Array.isArray(value)) {
        return undefined;
      }
      const i = Number(index);
      value = value[i < 0 ? value.length + i : i];
    } else if (value !== null && typeof value === 'object') {
      // Own fields only, so "constructor" and the like read nothing.
      value = Object.hasOwn(value, key) ? Reflect.get(value, key) : undefined;
    } else {
      return undefined;
    }
  }
  return value;
}

/** A number or numeric string (also with a decimal comma); null for anything else. */
function toNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(value)) {
    return Number(value.trim().replace(',', '.'));
  }
  return null;
}

/** Reads a price at a path; null when the path is empty or holds no number. */
export function readJsonPath(json: unknown, path: string): number | null {
  if (path.trim().replace(/^\$\.?/, '') === '') {
    return null;
  }
  return toNumber(readJsonValue(json, path));
}

/**
 * A YYYY-MM-DD day from an ISO date or date-time string, or from a Unix
 * timestamp in seconds or milliseconds (UTC); null for anything else.
 */
export function toDay(value: unknown): string | null {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const day = value.slice(0, 10);
    return Number.isNaN(Date.parse(day)) ? null : day;
  }
  const n = toNumber(value);
  if (n === null || n <= 0) {
    return null;
  }
  // Seconds until the year 5138; larger numbers are milliseconds.
  const date = new Date(n < 1e11 ? n * 1000 : n);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * Reads a price history out of an API answer, sorted by date with one price
 * per day (the last one wins). The list at seriesPath holds one item per
 * day, with the date at datePath and the price at pricePath inside each item.
 * With an empty seriesPath, an answer that is a list is taken as the items;
 * otherwise datePath and pricePath point to two lists of equal length
 * (dates and prices side by side). Items without a valid date or a positive
 * price are skipped.
 */
export function readJsonSeries(
  json: unknown,
  seriesPath: string,
  datePath: string,
  pricePath: string,
): PricePoint[] {
  const pairs: Array<[unknown, unknown]> = [];
  const list = readJsonValue(json, seriesPath);
  if (Array.isArray(list)) {
    for (const item of list) {
      pairs.push([
        readJsonValue(item, datePath),
        readJsonValue(item, pricePath),
      ]);
    }
  } else if (seriesPath.trim() === '') {
    const dates = readJsonValue(json, datePath);
    const prices = readJsonValue(json, pricePath);
    if (
      Array.isArray(dates) &&
      Array.isArray(prices) &&
      dates.length === prices.length
    ) {
      dates.forEach((date, i) => pairs.push([date, prices[i]]));
    }
  }

  const byDay = new Map<string, number>();
  for (const [rawDate, rawPrice] of pairs) {
    const date = toDay(rawDate);
    const price = toNumber(rawPrice);
    if (date !== null && price !== null && price > 0) {
      byDay.set(date, price);
    }
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, price]) => ({ date, price }));
}
