import { describe, expect, it } from 'vitest';

import {
  compileTradePattern,
  computePortfolio,
  dayRange,
  firstTradeDates,
  granularityOf,
  parseTrades,
  priceAt,
  priceOn,
  sampleDates,
} from './portfoliovalue';
import type { PriceInputs, TxnRow } from './portfoliovalue';
import {
  isinUrl,
  lookupSite,
  lookupUrlFor,
  parseNum,
  positionTypeOf,
  readJsonPath,
  readJsonSeries,
  toDay,
} from './portfoliovalue-prices';
import { toTxnRows } from './portfoliovalue-spreadsheet';
import { DEFAULT_PORTFOLIO_VALUE_META } from './portfoliovalueDefaults';

const A = 'IE00EXAMPLE1';
const B = 'DE00EXAMPLE2';

function row(
  date: string,
  notes: string,
  amount: number,
  isSplitChild = false,
): TxnRow {
  return { account: 'depot', date, notes, amount, isSplitChild };
}

function pattern(source?: string): RegExp {
  const compiled = compileTradePattern(source);
  if (!(compiled instanceof RegExp)) {
    throw new Error(compiled.error);
  }
  return compiled;
}

const NO_PRICES: PriceInputs = {
  history: {},
  typed: {},
  live: {},
  today: '2026-12-15',
};

describe('compileTradePattern', () => {
  it('uses the default for an empty pattern', () => {
    expect(pattern('').exec(`10x #${A}`)?.groups?.isin).toBe(A);
  });

  it('reports invalid patterns and missing groups', () => {
    expect(compileTradePattern('(')).toHaveProperty('error');
    expect(compileTradePattern('(?<qty>\\d+)')).toEqual({
      error: 'missing named group(s): (?<isin>…)',
    });
  });

  it('accepts a custom pattern', () => {
    const re = pattern('^Buy (?<qty>[\\d,]+) (?<isin>\\w{12})');
    expect(re.exec(`buy 1,5 ${A}`)?.groups).toEqual({ qty: '1,5', isin: A });
  });
});

describe('parseTrades', () => {
  it('signs quantities by amount and sorts by date', () => {
    const { trades, warnings } = parseTrades(
      [
        row('2026-03-01', `4x #${A}`, -40000),
        row('2026-01-10', `10x #${a(A)}`, 100000),
        row('2026-02-01', `1.234,5x #${B}`, 123450),
      ],
      pattern(),
    );
    expect(warnings).toEqual([]);
    expect(trades).toEqual([
      { date: '2026-01-10', isin: A, qty: 10, amount: 100000 },
      { date: '2026-02-01', isin: B, qty: 1234.5, amount: 123450 },
      { date: '2026-03-01', isin: A, qty: -4, amount: -40000 },
    ]);
  });

  it('warns about rows that are not trades', () => {
    const { trades, warnings } = parseTrades(
      [
        row('2026-01-01', 'Starting balance', 5000),
        row('2026-01-02', `10x #${A}`, 100, true),
        row('2026-01-03', `0x #${A}`, 100),
        row('2026-01-04', `1x #${A}`, 0),
      ],
      pattern(),
    );
    expect(trades).toEqual([]);
    expect(warnings).toHaveLength(4);
    expect(warnings[0]).toContain('does not match');
    expect(warnings[1]).toContain('split');
    expect(warnings[2]).toContain('invalid');
    expect(warnings[3]).toContain('amount is 0');
  });

  it('finds the first trade day per ISIN', () => {
    const { trades } = parseTrades(
      [
        row('2026-02-01', `1x #${B}`, 100),
        row('2026-01-01', `1x #${A}`, 100),
        row('2026-03-01', `1x #${A}`, 100),
      ],
      pattern(),
    );
    expect([...firstTradeDates(trades)]).toEqual([
      [A, '2026-01-01'],
      [B, '2026-02-01'],
    ]);
  });

  it('leaves gain adjustments on the depot out, even when they match', () => {
    const query = (
      notes: string,
      amount: number,
      importedId: string | null,
    ) => ({
      date: '2026-01-02',
      notes,
      amount,
      account: 'depot',
      is_child: false,
      imported_id: importedId,
    });
    const { trades, warnings } = parseTrades(
      toTxnRows([
        query(`10x #${A}`, 100000, null),
        query(
          'Portfolio Value gain adjustment #generated',
          500,
          'portfolio-value-gain:w1',
        ),
        query(`1x #${A}`, 700, 'portfolio-value-gain:w2'),
      ]),
      pattern(),
    );
    expect(warnings).toEqual([]);
    expect(trades).toEqual([
      { date: '2026-01-02', isin: A, qty: 10, amount: 100000 },
    ]);
  });
});

function a(isin: string) {
  return isin.toLowerCase();
}

describe('dates', () => {
  it('turns month ranges into day ranges capped at today', () => {
    expect(dayRange('2026-01', '2026-12', '2026-12-15')).toEqual({
      start: '2026-01-01',
      end: '2026-12-15',
    });
    expect(dayRange('2024-02', '2024-02', '2026-12-15')).toEqual({
      start: '2024-02-01',
      end: '2024-02-29',
    });
    expect(dayRange('2027-01-05', '2027-02-01', '2026-12-15')).toEqual({
      start: '2026-12-15',
      end: '2026-12-15',
    });
  });

  it('reads the saved interval, monthly by default', () => {
    expect(granularityOf('daily')).toBe('daily');
    expect(granularityOf('weekly')).toBe('weekly');
    expect(granularityOf('monthly')).toBe('monthly');
    expect(granularityOf(undefined)).toBe('monthly');
    expect(granularityOf('hourly')).toBe('monthly');
  });

  it('samples every day', () => {
    expect(sampleDates('2024-02-27', '2024-03-01', 'daily')).toEqual([
      '2024-02-27',
      '2024-02-28',
      '2024-02-29',
      '2024-03-01',
    ]);
  });

  it('samples every 7th day back from the end', () => {
    expect(sampleDates('2026-11-20', '2026-12-15', 'weekly')).toEqual([
      '2026-11-20',
      '2026-11-24',
      '2026-12-01',
      '2026-12-08',
      '2026-12-15',
    ]);
  });

  it('samples month ends, including leap days', () => {
    expect(sampleDates('2024-01-15', '2024-04-10', 'monthly')).toEqual([
      '2024-01-15',
      '2024-01-31',
      '2024-02-29',
      '2024-03-31',
      '2024-04-10',
    ]);
    expect(sampleDates('2024-01-31', '2024-02-29', 'monthly')).toEqual([
      '2024-01-31',
      '2024-02-29',
    ]);
  });

  it('gives one day for an empty range', () => {
    expect(sampleDates('2026-12-15', '2026-12-15', 'daily')).toEqual([
      '2026-12-15',
    ]);
  });
});

describe('prices', () => {
  const history = [
    { date: '2026-01-02', price: 100 },
    { date: '2026-01-05', price: 102 },
    { date: '2026-01-09', price: 101 },
  ];

  it('carries the last price forward', () => {
    expect(priceOn(history, '2026-01-01')).toBeNull();
    expect(priceOn(history, '2026-01-02')).toBe(100);
    expect(priceOn(history, '2026-01-04')).toBe(100);
    expect(priceOn(history, '2026-01-08')).toBe(102);
    expect(priceOn(history, '2026-12-31')).toBe(101);
    expect(priceOn([], '2026-01-04')).toBeNull();
    expect(priceOn(undefined, '2026-01-04')).toBeNull();
  });

  it('prefers typed over live over history today only', () => {
    const prices: PriceInputs = {
      history: { [A]: history },
      typed: { [A]: 110 },
      live: { [A]: 105, [B]: 50 },
      today: '2026-01-09',
    };
    expect(priceAt(A, '2026-01-09', prices)).toEqual({
      price: 110,
      source: 'typed',
    });
    expect(priceAt(B, '2026-01-09', prices)).toEqual({
      price: 50,
      source: 'live',
    });
    expect(priceAt(A, '2026-01-08', prices)).toEqual({
      price: 102,
      source: 'history',
    });
    expect(priceAt(B, '2026-01-08', prices)).toBeNull();
  });
});

describe('computePortfolio', () => {
  const { trades } = parseTrades(
    [
      row('2026-01-05', `10x #${A}`, 100000), // 10 × 100.00
      row('2026-01-20', `5x #${B}`, 25000), // 5 × 50.00
      // Sale of 4 A: the FIFO invested value leaves the depot.
      row('2026-02-10', `4x #${A}`, -40000),
    ],
    pattern(),
  );
  const prices: PriceInputs = {
    history: {
      [A]: [
        { date: '2026-01-05', price: 100 },
        { date: '2026-01-31', price: 110 },
        { date: '2026-02-28', price: 120 },
      ],
    },
    typed: {},
    live: { [A]: 125 },
    today: '2026-03-15',
  };

  it('values the holdings at each sample day', () => {
    const data = computePortfolio({
      trades,
      start: '2025-06-01',
      end: '2026-06-30',
      granularity: 'weekly',
      prices: { ...prices, today: '2026-06-30' },
    });
    // The range starts at the first trade.
    expect(data.start).toBe('2026-01-05');
    expect(data.granularity).toBe('weekly');
    const byDate = new Map(data.points.map(p => [p.date, p]));

    expect(byDate.get('2026-01-05')).toEqual({
      date: '2026-01-05',
      value: 100000,
      invested: 100000,
      gain: 0,
      gainPct: 0,
      unpriced: [],
    });
    // Every 7th day back from Jun 30; B has no price: counted at cost.
    const feb = byDate.get('2026-02-03');
    expect(feb).toMatchObject({
      value: 10 * 110 * 100 + 25000,
      invested: 125000,
      gain: 10000,
      unpriced: [B],
    });
    expect(feb?.gainPct).toBeCloseTo(0.08);
  });

  it('uses the live price today and sums up the range', () => {
    const data = computePortfolio({
      trades,
      start: '2026-01-01',
      end: '2026-03-15',
      granularity: 'daily',
      prices,
    });
    expect(data.granularity).toBe('daily');
    const last = data.points[data.points.length - 1];
    expect(last).toMatchObject({
      date: '2026-03-15',
      value: 6 * 125 * 100 + 25000,
      invested: 60000 + 25000,
      gain: 15000,
    });
    expect(data.summary).toMatchObject({
      value: 100000,
      invested: 85000,
      gain: 15000,
      valueChange: 0,
      gainChange: 15000,
    });
    expect(data.positions).toEqual([
      {
        isin: A,
        qty: 6,
        invested: 60000,
        price: 125,
        priceSource: 'live',
        value: 75000,
        gain: 15000,
        gainPct: 0.25,
      },
      {
        isin: B,
        qty: 5,
        invested: 25000,
        price: null,
        priceSource: null,
        value: null,
        gain: null,
        gainPct: null,
      },
    ]);
  });

  it('leaves out sold-out positions', () => {
    const sold = parseTrades(
      [
        row('2026-01-05', `2x #${A}`, 20000),
        row('2026-01-06', `2x #${A}`, -20001),
      ],
      pattern(),
    ).trades;
    const data = computePortfolio({
      trades: sold,
      start: '2026-01-01',
      end: '2026-01-07',
      granularity: 'daily',
      prices: { ...NO_PRICES, today: '2026-01-07' },
    });
    expect(data.positions).toEqual([]);
    expect(data.summary).toMatchObject({
      value: 0,
      invested: 0,
      gainPct: null,
    });
  });

  it('handles a depot without trades', () => {
    const data = computePortfolio({
      trades: [],
      start: '2026-12-01',
      end: '2026-12-15',
      granularity: 'daily',
      prices: NO_PRICES,
    });
    expect(data.points).toHaveLength(15);
    expect(data.summary).toEqual({
      value: 0,
      invested: 0,
      gain: 0,
      gainPct: null,
      valueChange: 0,
      gainChange: 0,
    });
  });
});

describe('price helpers', () => {
  it('fills URL templates', () => {
    expect(
      isinUrl(A, 'https://quotes.example/{isin}?from={from}', {
        from: '2026-01-01',
      }),
    ).toBe(`https://quotes.example/${A}?from=2026-01-01`);
    expect(isinUrl(A, '  ')).toBeNull();
  });

  it('fills every placeholder of the default price sources', () => {
    const { priceLookupUrl, stockLookupUrl, livePrices, history } =
      DEFAULT_PORTFOLIO_VALUE_META;
    const vars = { from: '2026-01-01', to: '2026-02-01' };
    for (const template of [
      priceLookupUrl,
      stockLookupUrl,
      livePrices.url,
      history.url,
    ]) {
      const url = isinUrl(A, template, vars);
      expect(url).toContain(A);
      expect(url).not.toMatch(/[{}]/);
    }
    expect(isinUrl(A, history.url, vars)).toContain(
      'dateFrom=2026-01-01&dateTo=2026-02-01',
    );
  });

  it('names the site of a lookup URL', () => {
    expect(lookupSite(`https://www.quotes.example/etf?isin=${A}`)).toBe(
      'quotes.example',
    );
    expect(lookupSite('not a url')).toBeNull();
  });

  it('reads the position type, ETF by default', () => {
    expect(positionTypeOf(A, { [A]: 'stock' })).toBe('stock');
    expect(positionTypeOf(B, { [A]: 'stock' })).toBe('etf');
    expect(positionTypeOf(A, { [A]: 'bond' })).toBe('etf');
  });

  it('uses the stock lookup URL for stocks when set', () => {
    expect(lookupUrlFor('stock', 'etf/{isin}', 'stock/{isin}')).toBe(
      'stock/{isin}',
    );
    expect(lookupUrlFor('stock', 'etf/{isin}', ' ')).toBe('etf/{isin}');
    expect(lookupUrlFor('etf', 'etf/{isin}', 'stock/{isin}')).toBe(
      'etf/{isin}',
    );
  });

  it('parses German and English numbers', () => {
    expect(parseNum('1.234,56')).toBe(1234.56);
    expect(parseNum('1,234.56')).toBe(1234.56);
    expect(parseNum('0,5')).toBe(0.5);
    expect(parseNum('')).toBeNull();
    expect(parseNum('abc')).toBeNull();
  });

  it('reads a price at a path', () => {
    const json = { quote: { price: '101,5' }, list: [{ v: 1 }, { v: 2 }] };
    expect(readJsonPath(json, 'quote.price')).toBe(101.5);
    expect(readJsonPath(json, '$.list[-1].v')).toBe(2);
    expect(readJsonPath(json, 'constructor')).toBeNull();
    expect(readJsonPath(json, '')).toBeNull();
  });

  it('reads days from dates and timestamps', () => {
    expect(toDay('2026-01-05')).toBe('2026-01-05');
    expect(toDay('2026-01-05T16:30:00Z')).toBe('2026-01-05');
    expect(toDay(1767625200)).toBe('2026-01-05');
    expect(toDay(1767625200000)).toBe('2026-01-05');
    expect(toDay('1767625200')).toBe('2026-01-05');
    expect(toDay('05.01.2026')).toBeNull();
    expect(toDay(null)).toBeNull();
  });

  it('reads a series of items', () => {
    const json = {
      series: [
        { date: '2026-01-06', value: { raw: 102 } },
        { date: '2026-01-05', value: { raw: 100 } },
        { date: 'junk', value: { raw: 1 } },
        { date: '2026-01-07', value: { raw: null } },
        { date: '2026-01-06', value: { raw: 103 } },
      ],
    };
    expect(readJsonSeries(json, 'series', 'date', 'value.raw')).toEqual([
      { date: '2026-01-05', price: 100 },
      { date: '2026-01-06', price: 103 },
    ]);
    expect(readJsonSeries(json, 'missing', 'date', 'value.raw')).toEqual([]);
  });

  it('reads a list answer and side-by-side lists', () => {
    expect(readJsonSeries([{ t: 1767625200, c: 100 }], '', 't', 'c')).toEqual([
      { date: '2026-01-05', price: 100 },
    ]);
    const chart = {
      result: [
        {
          timestamp: [1767625200, 1767711600],
          close: [100, 101],
        },
      ],
    };
    expect(
      readJsonSeries(chart, '', 'result[0].timestamp', 'result[0].close'),
    ).toEqual([
      { date: '2026-01-05', price: 100 },
      { date: '2026-01-06', price: 101 },
    ]);
    expect(readJsonSeries({ d: [1], p: [1, 2] }, '', 'd', 'p')).toEqual([]);
  });
});
