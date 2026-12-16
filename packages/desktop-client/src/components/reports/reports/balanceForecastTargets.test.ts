import type { FormulaQueryContext } from '@actual-app/core/shared/formulas/customFunctions';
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
import type { ForecastTargetFormulaQuery } from './forecastTargetFormula';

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

function target(amount: number, date?: string): ForecastTarget {
  return { id: `${amount}-${date ?? 'end'}`, amount, date };
}

function formula(text: string, date?: string): ForecastTarget {
  return { id: `${text}-${date ?? 'end'}`, amount: 0, date, formula: text };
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
          formula('=previous_balance + 1', '2026-10-10'),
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

  it('sorts targets by due day, undated ones at the range end', () => {
    expect(
      amounts([target(3000), target(2000, '2026-10-10'), target(500)]),
    ).toEqual([2000, 3000, 500]);
  });

  describe('with a formula', () => {
    function resolve(
      targets: ForecastTarget[],
      formulaQuery?: ForecastTargetFormulaQuery,
    ) {
      return resolveLineTargets({
        forecast: data,
        targets,
        start: '2026-10-01',
        end: '2026-10-31',
        granularity: 'Daily',
        today: '2026-10-03',
        formulaQuery,
      }).targets.map(({ amount, formulaError }) => ({ amount, formulaError }));
    }

    it('reads and returns amounts rather than stored integers', () => {
      expect(
        amounts([formula('=25'), formula('="12.5"', '2026-10-10')]),
      ).toEqual([1250, 2500]);
    });

    it('starts the first target from the balance today', () => {
      expect(
        amounts([
          formula('=today_balance', '2026-10-10'),
          formula('=previous_target + 2', '2026-10-11'),
        ]),
      ).toEqual([1000, 1200]);
      expect(amounts([formula('=previous_target + 2')])).toEqual([1200]);
      expect(amounts([formula('=previous_balance + 2')])).toEqual([1200]);
    });

    it('builds on the previous target, its balance or the forecast', () => {
      expect(
        amounts([
          target(5000, '2026-10-02'),
          formula('=previous_balance + 1', '2026-10-06'),
          formula('=previous_target + 5', '2026-10-10'),
          formula('=forecast_balance + 1', '2026-10-20'),
        ]),
      ).toEqual([5000, 1100, 1600, 1700]);
    });

    it('can keep the previous target as a minimum', () => {
      const minimum = '=MAX(previous_balance, previous_target) + 1';
      expect(
        amounts([target(2000, '2026-10-06'), formula(minimum, '2026-10-20')]),
      ).toEqual([2000, 2100]);
      expect(
        amounts([target(1200, '2026-10-06'), formula(minimum, '2026-10-20')]),
      ).toEqual([1200, 1700]);
    });

    it('replaces the amount', () => {
      expect(
        amounts([{ ...target(100, '2026-10-10'), formula: '=30' }]),
      ).toEqual([3000]);
    });

    it('fails only when it uses a balance outside the range', () => {
      expect(
        resolve([
          target(800, '2026-09-15'),
          formula('=previous_balance + 1', '2026-10-10'),
          formula('=today_balance', '2026-10-12'),
        ]),
      ).toEqual([
        { amount: 800, formulaError: undefined },
        { amount: undefined, formulaError: { type: 'outside-range' } },
        { amount: 1000, formulaError: undefined },
      ]);
    });

    it('reports a result that is not a number and broken formulas', () => {
      expect(
        resolve([
          formula('="abc"', '2026-10-10'),
          formula('=1+', '2026-10-11'),
          formula('10', '2026-10-12'),
        ]).map(({ formulaError }) => formulaError?.type),
      ).toEqual(['not-a-number', 'formula', 'formula']);
    });

    it('reads query functions from the data fetched for them', () => {
      const formulaQuery = {
        balanceOfPrefetch: new Map([['Checking', 12.5]]),
      } satisfies FormulaQueryContext;
      expect(
        resolve(
          [formula('=BALANCE_OF("Checking") + previous_target', '2026-10-10')],
          formulaQuery,
        ),
      ).toEqual([{ amount: 2250, formulaError: undefined }]);
    });

    it('waits for that data before resolving a formula', () => {
      expect(
        resolve(
          [target(800, '2026-10-05'), formula('=1', '2026-10-10')],
          'loading',
        ),
      ).toEqual([
        { amount: 800, formulaError: undefined },
        { amount: undefined, formulaError: { type: 'loading' } },
      ]);
    });

    it('offers only the known values to the editor', () => {
      const [, resolved] = resolveLineTargets({
        forecast: data,
        targets: [target(800, '2026-09-15'), formula('=1', '2026-10-10')],
        start: '2026-10-01',
        end: '2026-10-31',
        granularity: 'Daily',
        today: '2026-10-03',
      }).targets;
      expect(resolved.formulaVariables).toEqual({
        today: '2026-10-03',
        target_date: '2026-10-10',
        today_balance: 10,
        previous_target: 8,
        forecast_balance: 16,
      });
    });

    it('cannot build on a failed target, but on the balance on its day', () => {
      expect(
        amounts([
          target(800, '2026-09-15'),
          formula('=previous_balance + 1', '2026-10-10'),
          formula('=previous_target + 1', '2026-10-12'),
          formula('=previous_balance + 1', '2026-10-20'),
        ]),
      ).toEqual([800, undefined, undefined, 1700]);
    });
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

  it('draws formula targets at their result and skips failed ones', () => {
    const { points, vertices } = dailyPath(
      [
        target(1200, '2026-10-05'),
        formula('=previous_target + 2', '2026-10-07'),
        formula('=previous_balance + 1', '2026-10-06'),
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

    // The forecast starts on 2026-10-01, so the balance on 2026-09-20 is unknown.
    expect(
      dailyPath([
        target(5000, '2026-09-20'),
        formula('=previous_balance + 1', '2026-10-05'),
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
