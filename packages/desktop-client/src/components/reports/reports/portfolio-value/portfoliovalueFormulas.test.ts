import { portfolioFormulaState } from '@actual-app/core/shared/formulas/portfolioFunctions';
import { HyperFormula } from 'hyperformula';
import { describe, expect, it } from 'vitest';

import { bootstrapHyperFormula } from '#util/bootstrapHyperFormula';

import { findPortfolioWidget } from './portfoliovalueFormulas';
import type { PortfolioValueWidget } from './portfoliovalueTypes';

bootstrapHyperFormula();

function widget(id: string, name?: string): PortfolioValueWidget {
  return {
    id,
    type: 'portfolio-value-card',
    x: 0,
    y: 0,
    width: 4,
    height: 2,
    dashboard_page_id: 'page',
    tombstone: false,
    meta: name === undefined ? {} : { name },
  };
}

function evaluate(formula: string, formulaQuery: object) {
  const hf = HyperFormula.buildEmpty({
    licenseKey: 'gpl-v3',
    language: 'enUS',
    context: { formulaQuery },
  });
  try {
    const sheet = hf.getSheetId(hf.addSheet('Sheet1'));
    if (sheet === undefined) {
      throw new Error('no sheet');
    }
    hf.setCellContents({ sheet, col: 0, row: 0 }, [[formula]]);
    return hf.getCellValue({ sheet, col: 0, row: 0 });
  } finally {
    hf.destroy();
  }
}

describe('findPortfolioWidget', () => {
  const widgets = [widget('w1', 'Depot'), widget('w2')];

  it('matches by id, by name and by the default name', () => {
    expect(findPortfolioWidget(widgets, 'w2')?.id).toBe('w2');
    expect(findPortfolioWidget(widgets, 'Depot')?.id).toBe('w1');
    expect(findPortfolioWidget(widgets, 'Portfolio Value')?.id).toBe('w2');
    expect(findPortfolioWidget(widgets, 'Other')).toBeUndefined();
  });
});

describe('PORTFOLIO_GAIN and PORTFOLIO_VALUE', () => {
  it('record the widget in the first pass and read the prefetched numbers', () => {
    const formulaQuery = {};
    expect(
      evaluate(
        '=PORTFOLIO_GAIN("Depot") + PORTFOLIO_VALUE("Depot")',
        formulaQuery,
      ),
    ).toBe(0);
    const state = portfolioFormulaState(formulaQuery);
    expect([...state.keys]).toEqual(['Depot']);

    state.values.set('Depot', { value: 1250.5, gain: 250.25 });
    expect(evaluate('=PORTFOLIO_GAIN("Depot")', formulaQuery)).toBe(250.25);
    expect(evaluate('=PORTFOLIO_VALUE("Depot")', formulaQuery)).toBe(1250.5);
  });

  it('give an error for an unknown widget', () => {
    const formulaQuery = {};
    portfolioFormulaState(formulaQuery).values.set('Nope', null);
    const result = evaluate('=PORTFOLIO_GAIN("Nope")', formulaQuery);
    expect(result).toMatchObject({ type: 'NA' });
  });
});
