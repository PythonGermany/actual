import { describe, expect, it } from 'vitest';

import { dailyGainChanges } from './portfoliovalueGainSync';

const A = 'IE00EXAMPLE1';

describe('dailyGainChanges', () => {
  it('lists only the days the gain changed, from the first trade', () => {
    const trades = [{ date: '2026-01-05', isin: A, qty: 10, amount: 100000 }];
    const history = {
      [A]: [
        { date: '2026-01-05', price: 100 },
        { date: '2026-01-06', price: 110 },
        { date: '2026-01-09', price: 105 },
      ],
    };
    expect(
      dailyGainChanges(trades, { history, typed: {}, live: {} }, '2026-01-10'),
    ).toEqual([
      { date: '2026-01-06', gain: 10000 },
      { date: '2026-01-09', gain: 5000 },
    ]);
  });

  it('uses typed prices for today only', () => {
    const trades = [{ date: '2026-01-05', isin: A, qty: 10, amount: 100000 }];
    expect(
      dailyGainChanges(
        trades,
        { history: {}, typed: { [A]: 120 }, live: {} },
        '2026-01-07',
      ),
    ).toEqual([{ date: '2026-01-07', gain: 20000 }]);
  });

  it('is empty without trades', () => {
    expect(
      dailyGainChanges([], { history: {}, typed: {}, live: {} }, '2026-01-07'),
    ).toEqual([]);
  });
});
