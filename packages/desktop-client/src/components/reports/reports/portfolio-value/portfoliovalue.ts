// Portfolio value over time: holdings from depot trade notes, priced with
// fetched or typed prices. Pure, so it is unit-testable on its own.
//
// A buy is booked on the depot at cost, and a sale moves its invested value
// out with the same trade note, so the running sum of an ISIN's trade amounts
// is its invested value (cost basis). Money is in integer cents.
import * as monthUtils from '@actual-app/core/shared/months';

import { DEFAULT_TRADE_PATTERN, parseNum } from './portfoliovalue-prices';
import type { PricePoint } from './portfoliovalue-prices';

const EPS = 1e-9;

export type TxnRow = {
  account: string;
  date: string;
  notes: string;
  /** Integer cents; positive = money into the depot (a buy). */
  amount: number;
  isSplitChild: boolean;
};

export type Trade = {
  date: string;
  isin: string;
  /** Positive for a buy, negative for a sale. */
  qty: number;
  /** Integer cents booked on the depot; positive for a buy. */
  amount: number;
};

export type Granularity = 'daily' | 'weekly' | 'monthly';

export type PriceSource = 'typed' | 'live' | 'history';

export type PortfolioPoint = {
  date: string;
  value: number;
  invested: number;
  gain: number;
  /** Null while nothing is invested. */
  gainPct: number | null;
  /** ISINs counted at their invested value for lack of a price. */
  unpriced: string[];
};

export type PortfolioPosition = {
  isin: string;
  qty: number;
  invested: number;
  price: number | null;
  priceSource: PriceSource | null;
  /** Null without a price. */
  value: number | null;
  gain: number | null;
  gainPct: number | null;
};

export type PortfolioSummary = {
  value: number;
  invested: number;
  gain: number;
  gainPct: number | null;
  /** Change between the first and the last point. */
  valueChange: number;
  gainChange: number;
};

export type PortfolioData = {
  points: PortfolioPoint[];
  /** Held positions at the end of the range, largest value first. */
  positions: PortfolioPosition[];
  summary: PortfolioSummary;
  granularity: Granularity;
  start: string;
  end: string;
};

/** Compiles the trade note pattern (case-insensitive); empty uses the default. */
export function compileTradePattern(
  source?: string,
): RegExp | { error: string } {
  const pattern = source?.trim() || DEFAULT_TRADE_PATTERN;
  let re: RegExp;
  try {
    re = new RegExp(pattern, 'i');
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  // An empty alternative matches "", which lists all named groups.
  const present = Object.keys(
    new RegExp(`${pattern}|`, 'i').exec('')?.groups ?? {},
  );
  const missing = ['qty', 'isin'].filter(g => !present.includes(g));
  if (missing.length > 0) {
    return {
      error: `missing named group(s): ${missing.map(g => `(?<${g}>…)`).join(', ')}`,
    };
  }
  return re;
}

/** The depot rows matching the trade pattern as trades, sorted by date; others give a warning. */
export function parseTrades(
  rows: readonly TxnRow[],
  pattern: RegExp,
): { trades: Trade[]; warnings: string[] } {
  const trades: Trade[] = [];
  const warnings: string[] = [];
  for (const row of rows) {
    const where = `${row.date} ("${row.notes}")`;
    if (row.isSplitChild) {
      warnings.push(`${where}: split transaction on the depot; skipped`);
      continue;
    }
    const groups = pattern.exec(row.notes)?.groups;
    if (!groups?.qty || !groups.isin) {
      warnings.push(`${where}: note does not match the trade pattern; skipped`);
      continue;
    }
    const qty = parseNum(groups.qty);
    if (qty === null || qty <= 0) {
      warnings.push(`${where}: quantity "${groups.qty}" invalid; skipped`);
      continue;
    }
    if (row.amount === 0) {
      warnings.push(`${where}: amount is 0; skipped`);
      continue;
    }
    trades.push({
      date: row.date,
      isin: groups.isin.toUpperCase(),
      qty: row.amount > 0 ? qty : -qty,
      amount: row.amount,
    });
  }
  // Stable, so trades of one day keep their order.
  trades.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { trades, warnings };
}

/** The first trade day per ISIN. */
export function firstTradeDates(trades: readonly Trade[]): Map<string, string> {
  const first = new Map<string, string>();
  for (const t of trades) {
    if (!first.has(t.isin)) {
      first.set(t.isin, t.date);
    }
  }
  return first;
}

/**
 * The day range a report range covers: a month start becomes its first day,
 * a month end its last day, and the end is capped at today.
 */
export function dayRange(
  start: string,
  end: string,
  today: string,
): { start: string; end: string } {
  const from = start.length === 7 ? `${start}-01` : start;
  let to = end.length === 7 ? monthUtils.lastDayOfMonth(`${end}-01`) : end;
  if (to > today) {
    to = today;
  }
  return { start: from > to ? to : from, end: to };
}

/** Daily up to 3 months, weekly up to 2 years, monthly beyond. */
export function granularityFor(start: string, end: string): Granularity {
  const days = monthUtils.differenceInCalendarDays(end, start);
  if (days <= 92) {
    return 'daily';
  }
  if (days <= 731) {
    return 'weekly';
  }
  return 'monthly';
}

/**
 * The days a chart samples, ascending, from start to end (both included):
 * every day; every 7th day counted back from the end; or every month end.
 */
export function sampleDates(
  start: string,
  end: string,
  granularity: Granularity,
): string[] {
  if (start > end) {
    return [end];
  }
  if (granularity === 'daily') {
    return monthUtils.dayRangeInclusive(start, end);
  }
  const inner: string[] = [];
  if (granularity === 'weekly') {
    for (
      let d = monthUtils.subDays(end, 7);
      d > start;
      d = monthUtils.subDays(d, 7)
    ) {
      inner.unshift(d);
    }
  } else {
    let monthEnd = monthUtils.lastDayOfMonth(start);
    while (monthEnd < end) {
      if (monthEnd > start) {
        inner.push(monthEnd);
      }
      monthEnd = monthUtils.lastDayOfMonth(monthUtils.addDays(monthEnd, 1));
    }
  }
  return [start, ...inner, end];
}

/** The last price on or before date; null when the history starts later. */
export function priceOn(
  points: readonly PricePoint[] | undefined,
  date: string,
): number | null {
  if (!points || points.length === 0 || points[0].date > date) {
    return null;
  }
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (points[mid].date <= date) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return points[lo].price;
}

export type PriceInputs = {
  /** Price history per ISIN, sorted by date. */
  history: Readonly<Record<string, readonly PricePoint[]>>;
  /** Typed current prices; used for today only. */
  typed: Readonly<Record<string, number>>;
  /** Fetched current prices; used for today only. */
  live: Readonly<Record<string, number>>;
  today: string;
};

/** The price of an ISIN on a day: typed > live > history today, history before. */
export function priceAt(
  isin: string,
  date: string,
  prices: PriceInputs,
): { price: number; source: PriceSource } | null {
  if (date >= prices.today) {
    const typed = prices.typed[isin];
    if (typed > 0) {
      return { price: typed, source: 'typed' };
    }
    const live = prices.live[isin];
    if (live > 0) {
      return { price: live, source: 'live' };
    }
  }
  const historical = priceOn(prices.history[isin], date);
  return historical === null ? null : { price: historical, source: 'history' };
}

type Holding = { qty: number; invested: number };

function pct(gain: number, invested: number): number | null {
  return invested > 0 ? gain / invested : null;
}

/** Values the holdings on a day; an unpriced ISIN counts at its invested value. */
function valueHoldings(
  holdings: ReadonlyMap<string, Holding>,
  date: string,
  prices: PriceInputs,
): { point: PortfolioPoint; positions: PortfolioPosition[] } {
  let value = 0;
  let invested = 0;
  const unpriced: string[] = [];
  const positions: PortfolioPosition[] = [];
  for (const [isin, h] of holdings) {
    // A sold-out position has no value; rounding leftovers of its cost are dropped.
    if (Math.abs(h.qty) <= EPS) {
      continue;
    }
    const priced = priceAt(isin, date, prices);
    const positionValue = priced
      ? Math.round(h.qty * priced.price * 100)
      : null;
    invested += h.invested;
    if (positionValue === null) {
      value += h.invested;
      unpriced.push(isin);
    } else {
      value += positionValue;
    }
    const gain = positionValue === null ? null : positionValue - h.invested;
    positions.push({
      isin,
      qty: h.qty,
      invested: h.invested,
      price: priced?.price ?? null,
      priceSource: priced?.source ?? null,
      value: positionValue,
      gain,
      gainPct: gain === null ? null : pct(gain, h.invested),
    });
  }
  const gain = value - invested;
  return {
    point: {
      date,
      value,
      invested,
      gain,
      gainPct: pct(gain, invested),
      unpriced,
    },
    positions,
  };
}

/**
 * The value, invested capital and gain at each sample day of the range, and
 * the positions at its end. The range starts no earlier than the first trade.
 */
export function computePortfolio({
  trades,
  start,
  end,
  prices,
}: {
  trades: readonly Trade[];
  /** Day range, e.g. from dayRange(). */
  start: string;
  end: string;
  prices: PriceInputs;
}): PortfolioData {
  const firstTrade = trades[0]?.date;
  const from =
    firstTrade && firstTrade > start && firstTrade <= end ? firstTrade : start;
  const granularity = granularityFor(from, end);
  const dates = sampleDates(from, end, granularity);

  const holdings = new Map<string, Holding>();
  const points: PortfolioPoint[] = [];
  let positions: PortfolioPosition[] = [];
  let next = 0;
  for (const date of dates) {
    while (next < trades.length && trades[next].date <= date) {
      const t = trades[next++];
      const h = holdings.get(t.isin) ?? { qty: 0, invested: 0 };
      holdings.set(t.isin, {
        qty: h.qty + t.qty,
        invested: h.invested + t.amount,
      });
    }
    const valued = valueHoldings(holdings, date, prices);
    points.push(valued.point);
    positions = valued.positions;
  }

  const first = points[0];
  const last = points[points.length - 1];
  return {
    points,
    positions: positions.sort(
      (a, b) => (b.value ?? b.invested) - (a.value ?? a.invested),
    ),
    summary: {
      value: last.value,
      invested: last.invested,
      gain: last.gain,
      gainPct: last.gainPct,
      valueChange: last.value - first.value,
      gainChange: last.gain - first.gain,
    },
    granularity,
    start: from,
    end,
  };
}
