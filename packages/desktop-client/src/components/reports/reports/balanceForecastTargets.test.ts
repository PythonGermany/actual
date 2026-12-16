import type {
  ForecastResult,
  ForecastTarget,
} from '@actual-app/core/types/models/forecast';
import { describe, expect, it } from 'vitest';

import {
  buildForecastTargetPath,
  getForecastBalanceOn,
  getNextForecastTarget,
  resolveLineTargets,
} from './balanceForecastTargets';

function forecast(points: Array<[string, number, string?]>): ForecastResult {
  return {
    dataPoints: points.map(([date, balance, accountId = 'account']) => ({
      date,
      balance,
      accountId,
      accountName: accountId,
      transactions: [],
    })),
    lowestBalance: {
      date: '2026-10-01',
      balance: 0,
      accountId: '',
      accountName: '',
    },
    forecastStartDate: '2026-10-01',
    forecastEndDate: '2027-03-31',
  };
}

function target(
  amount: number,
  date?: string,
  base?: ForecastTarget['base'],
): ForecastTarget {
  return { id: `${amount}-${date ?? 'end'}`, amount, date, base };
}

function dailyPath(
  targets: ForecastTarget[],
  {
    start = '2026-10-01',
    end = '2026-10-07',
    today = '2026-10-03',
    data = forecast([['2026-10-01', 1000]]),
  } = {},
) {
  const result = buildForecastTargetPath({
    forecast: data,
    targets,
    start,
    end,
    granularity: 'Daily',
    today,
  });
  return { ...result, points: Object.fromEntries(result.points) };
}

describe('getForecastBalanceOn', () => {
  it('sums every account on the latest point up to the date', () => {
    const data = forecast([
      ['2026-10-01', 1000, 'a'],
      ['2026-10-01', -200, 'b'],
      ['2026-10-05', 1500, 'a'],
      ['2026-10-05', -200, 'b'],
    ]);
    expect(getForecastBalanceOn(data, '2026-10-04')).toBe(800);
    expect(getForecastBalanceOn(data, '2026-10-05')).toBe(1300);
    expect(getForecastBalanceOn(data, '2026-09-30')).toBeUndefined();
  });
});

describe('getNextForecastTarget', () => {
  const data = forecast([
    ['2026-10-01', 1000],
    ['2026-12-01', 2500],
  ]);

  const range = {
    start: '2026-10-01',
    granularity: 'Daily' as const,
    today: '2026-10-03',
  };

  it('picks the first target after today with the forecast on its day', () => {
    expect(
      getNextForecastTarget({
        ...range,
        end: '2027-01-31',
        forecast: data,
        targets: [
          target(9000),
          target(5000, '2026-09-01'),
          target(2000, '2026-12-15'),
        ],
      }),
    ).toEqual({
      targetId: '2000-2026-12-15',
      date: '2026-12-15',
      amount: 2000,
      forecastBalance: 2500,
    });
  });

  it('leaves out the forecast past its end and returns nothing once all are due', () => {
    expect(
      getNextForecastTarget({
        ...range,
        end: '2027-06-30',
        forecast: data,
        targets: [target(2000, '2027-06-01')],
      })?.forecastBalance,
    ).toBeUndefined();
    expect(
      getNextForecastTarget({
        ...range,
        end: '2026-10-31',
        forecast: data,
        targets: [target(2000, '2026-10-01')],
      }),
    ).toBeUndefined();
  });

  it('skips targets that cannot be resolved', () => {
    expect(
      getNextForecastTarget({
        ...range,
        end: '2026-10-31',
        forecast: data,
        targets: [
          target(800, '2026-09-15'),
          target(100, '2026-10-10', 'previous-balance'),
          target(3000, '2026-10-20'),
        ],
      })?.amount,
    ).toBe(3000);
  });
});

describe('resolveLineTargets', () => {
  const data = forecast([
    ['2026-10-01', 1000],
    ['2026-10-05', 1600],
  ]);

  function amounts(targets: ForecastTarget[]) {
    return resolveLineTargets({
      forecast: data,
      targets,
      start: '2026-10-01',
      end: '2026-10-31',
      granularity: 'Daily',
      today: '2026-10-03',
    }).targets.map(resolved => resolved.amount);
  }

  it('chains changes on the previous target', () => {
    expect(
      amounts([
        target(-300, '2026-10-25', 'previous-target'),
        target(2000, '2026-10-10'),
        target(500, '2026-10-20', 'previous-target'),
      ]),
    ).toEqual([2000, 2500, 2200]);
  });

  it('builds on the balance on the previous target date, past or future', () => {
    expect(
      amounts([
        target(5000, '2026-10-02'),
        target(100, '2026-10-06', 'previous-balance'),
        target(100, '2026-10-20', 'previous-balance'),
      ]),
    ).toEqual([5000, 1100, 1700]);
  });

  it('starts the first relative target from the balance today', () => {
    expect(amounts([target(500, '2026-10-10', 'previous-target')])).toEqual([
      1500,
    ]);
    expect(amounts([target(200, undefined, 'previous-balance')])).toEqual([
      1200,
    ]);
  });

  describe('with a minimum of the previous target', () => {
    function atLeast(amount: number, date?: string): ForecastTarget {
      return {
        ...target(amount, date, 'previous-balance'),
        atLeastPreviousTarget: true,
      };
    }

    function resolve(targets: ForecastTarget[]) {
      return resolveLineTargets({
        forecast: data,
        targets,
        start: '2026-10-01',
        end: '2026-10-31',
        granularity: 'Daily',
        today: '2026-10-03',
      }).targets.map(({ amount, usesMinimum }) => ({ amount, usesMinimum }));
    }

    it('uses the previous target when the balance there falls short', () => {
      expect(
        resolve([target(2000, '2026-10-06'), atLeast(100, '2026-10-20')]),
      ).toEqual([
        { amount: 2000, usesMinimum: false },
        { amount: 2100, usesMinimum: true },
      ]);
    });

    it('uses the balance when it beats the previous target', () => {
      expect(
        resolve([target(1200, '2026-10-06'), atLeast(100, '2026-10-20')]),
      ).toEqual([
        { amount: 1200, usesMinimum: false },
        { amount: 1700, usesMinimum: false },
      ]);
    });

    it('needs the previous target to be known, except for the first target', () => {
      expect(
        resolve([
          target(800, '2026-09-15'),
          target(100, '2026-10-10', 'previous-balance'),
          atLeast(100, '2026-10-20'),
        ]).map(resolved => resolved.amount),
      ).toEqual([800, undefined, undefined]);
      expect(resolve([atLeast(200)])).toEqual([
        { amount: 1200, usesMinimum: false },
      ]);
    });
  });

  it('cannot resolve a base outside the forecast range', () => {
    expect(
      amounts([
        target(800, '2026-09-15'),
        target(100, '2026-10-10', 'previous-balance'),
        target(100, '2026-10-12', 'previous-target'),
        target(100, '2026-10-20', 'previous-balance'),
      ]),
    ).toEqual([800, undefined, undefined, 1700]);
  });
});

describe('buildForecastTargetPath', () => {
  it('draws a straight daily path from the balance today to the target', () => {
    expect(dailyPath([target(1400, '2026-10-07')])).toEqual({
      points: {
        '2026-10-03': 1000,
        '2026-10-04': 1100,
        '2026-10-05': 1200,
        '2026-10-06': 1300,
        '2026-10-07': 1400,
      },
      vertices: [
        {
          targetId: '1400-2026-10-07',
          key: '2026-10-07',
          date: '2026-10-07',
          amount: 1400,
        },
      ],
    });
  });

  it('chains targets and stops after the last one', () => {
    expect(
      dailyPath([target(1000, '2026-10-07'), target(2000, '2026-10-05')], {
        end: '2026-10-10',
      }).points,
    ).toEqual({
      '2026-10-03': 1000,
      '2026-10-04': 1500,
      '2026-10-05': 2000,
      '2026-10-06': 1500,
      '2026-10-07': 1000,
    });
  });

  it('draws relative targets at their resolved amount and skips unresolved ones', () => {
    const { points, vertices } = dailyPath(
      [
        target(1200, '2026-10-05'),
        target(200, '2026-10-07', 'previous-target'),
        target(100, '2026-10-06', 'previous-balance'),
      ],
      { end: '2026-10-07' },
    );
    expect(points).toEqual({
      '2026-10-03': 1000,
      '2026-10-04': 1100,
      '2026-10-05': 1200,
      '2026-10-06': 1100,
      '2026-10-07': 1300,
    });
    expect(vertices.map(vertex => vertex.amount)).toEqual([1200, 1100, 1300]);

    // The forecast starts on 2026-10-01, so the first relative base is unknown.
    expect(
      dailyPath([
        target(5000, '2026-09-20'),
        target(100, '2026-10-05', 'previous-balance'),
        target(1500, '2026-10-07'),
      ]).points,
    ).toEqual({
      '2026-10-03': 1000,
      '2026-10-04': 1125,
      '2026-10-05': 1250,
      '2026-10-06': 1375,
      '2026-10-07': 1500,
    });
  });

  it('ignores targets due today or earlier', () => {
    expect(
      dailyPath([
        target(5000, '2026-10-02'),
        target(9000, '2026-10-03'),
        target(1200, '2026-10-05'),
      ]).points,
    ).toEqual({ '2026-10-03': 1000, '2026-10-04': 1100, '2026-10-05': 1200 });
  });

  it('clips a target past the range end and hides its marker', () => {
    expect(
      dailyPath([target(1400, '2026-10-07')], { end: '2026-10-05' }),
    ).toEqual({
      points: { '2026-10-03': 1000, '2026-10-04': 1100, '2026-10-05': 1200 },
      vertices: [],
    });
  });

  it('puts an undated target at the end of the range', () => {
    expect(dailyPath([target(1400)], { end: '2026-10-05' }).points).toEqual({
      '2026-10-03': 1000,
      '2026-10-04': 1200,
      '2026-10-05': 1400,
    });
  });

  it('draws nothing for a range that ended before today', () => {
    expect(dailyPath([target(1400)], { end: '2026-10-02' }).points).toEqual({});
  });

  it('starts at the range start when the range begins after today', () => {
    expect(
      dailyPath([target(4000, '2026-11-03')], {
        start: '2026-11-01',
        end: '2026-11-03',
        data: forecast([
          ['2026-10-01', 1000],
          ['2026-11-01', 2000],
        ]),
      }).points,
    ).toEqual({ '2026-11-01': 2000, '2026-11-02': 3000, '2026-11-03': 4000 });
  });

  it('puts targets on their month on monthly charts', () => {
    const { points, vertices } = buildForecastTargetPath({
      forecast: forecast([['2026-10-10', 0]]),
      targets: [target(3000, '2027-01-20')],
      start: '2026-10',
      end: '2027-03',
      granularity: 'Monthly',
      today: '2026-10-15',
    });
    expect(Object.fromEntries(points)).toEqual({
      '2026-10': 0,
      '2026-11': 1000,
      '2026-12': 2000,
      '2027-01': 3000,
    });
    expect(vertices.map(vertex => vertex.key)).toEqual(['2027-01']);
  });

  it('starts a monthly path at a target due this month', () => {
    const { points } = buildForecastTargetPath({
      forecast: forecast([['2026-10-10', 0]]),
      targets: [target(1000, '2026-10-31'), target(3000)],
      start: '2026-10',
      end: '2026-12',
      granularity: 'Monthly',
      today: '2026-10-15',
    });
    expect(Object.fromEntries(points)).toEqual({
      '2026-10': 1000,
      '2026-11': 2000,
      '2026-12': 3000,
    });
  });

  it('keeps the later of two targets on the same month', () => {
    const { vertices } = buildForecastTargetPath({
      forecast: forecast([['2026-10-10', 0]]),
      targets: [target(2000, '2026-12-20'), target(1000, '2026-12-05')],
      start: '2026-10',
      end: '2026-12',
      granularity: 'Monthly',
      today: '2026-10-15',
    });
    expect(vertices.map(vertex => vertex.amount)).toEqual([2000]);
  });
});
