import { describe, expect, it } from 'vitest';

import { getCoveredFormulaQuery } from './useForecastTargetFormulaQuery';

describe('getCoveredFormulaQuery', () => {
  const context = {};

  it('is undefined without formulas', () => {
    expect(getCoveredFormulaQuery(undefined, [])).toBeUndefined();
    expect(
      getCoveredFormulaQuery({ formulas: ['=1'], context }, []),
    ).toBeUndefined();
  });

  it('is loading before anything was fetched', () => {
    expect(getCoveredFormulaQuery(undefined, ['=1'])).toBe('loading');
  });

  it('returns the context when it covers every formula', () => {
    expect(
      getCoveredFormulaQuery(
        { formulas: ['=BALANCE_OF("Checking")', '=2'], context },
        ['=2'],
      ),
    ).toBe(context);
  });

  it('is loading while a new formula has no data yet', () => {
    expect(
      getCoveredFormulaQuery({ formulas: ['=1'], context }, [
        '=1',
        '=BALANCE_OF("Savings")',
      ]),
    ).toBe('loading');
  });
});
