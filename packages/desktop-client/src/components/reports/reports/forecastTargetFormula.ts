import type { FormulaQueryContext } from '@actual-app/core/shared/formulas/customFunctions';
import { amountToInteger, integerToAmount } from '@actual-app/core/shared/util';
import { HyperFormula } from 'hyperformula';

import { bootstrapHyperFormula } from '#util/bootstrapHyperFormula';

bootstrapHyperFormula();

/** Values a target formula can use; balances are integers, undefined when unknown. */
export type ForecastTargetFormulaInputs = {
  today: string;
  targetDate: string;
  todayBalance: number | undefined;
  previousTarget: number | undefined;
  previousBalance: number | undefined;
  forecastBalance: number | undefined;
};

/**
 * Data that query functions such as `BALANCE_OF` read, fetched beforehand;
 * `loading` while that fetch runs.
 */
export type ForecastTargetFormulaQuery = FormulaQueryContext | 'loading';

export type ForecastTargetFormulaError = {
  type: 'outside-range' | 'not-a-number' | 'formula' | 'loading';
  detail?: string;
};

export type ForecastTargetFormulaResult =
  | { amount: number; error?: undefined }
  | { amount?: undefined; error: ForecastTargetFormulaError };

const MAX_CACHED_RESULTS = 100;
const NO_QUERY = {};
// One cache per fetched context, so new data never returns a stale result.
const caches = new WeakMap<object, Map<string, ForecastTargetFormulaResult>>();

/**
 * The named values a target formula reads, as amounts like rule formulas.
 * Unknown balances are left out.
 */
export function getForecastTargetFormulaVariables(
  inputs: ForecastTargetFormulaInputs,
): Record<string, number | string> {
  const variables: Record<string, number | string> = {
    today: inputs.today,
    target_date: inputs.targetDate,
  };
  for (const [name, value] of Object.entries(getBalances(inputs))) {
    if (value !== undefined) {
      variables[name] = integerToAmount(value);
    }
  }
  return variables;
}

/**
 * Evaluates a target formula the way a rule's number field does: the result
 * is an amount, returned as an integer.
 */
export function evaluateForecastTargetFormula(
  formula: string,
  inputs: ForecastTargetFormulaInputs,
  formulaQuery?: ForecastTargetFormulaQuery,
): ForecastTargetFormulaResult {
  if (formulaQuery === 'loading') {
    return { error: { type: 'loading' } };
  }

  const cacheOwner = formulaQuery ?? NO_QUERY;
  let cache = caches.get(cacheOwner);
  if (!cache) {
    cache = new Map();
    caches.set(cacheOwner, cache);
  }
  const key = JSON.stringify([formula, inputs]);
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }

  const result = evaluate(formula, inputs, formulaQuery);
  if (cache.size >= MAX_CACHED_RESULTS) {
    cache.delete(cache.keys().next().value ?? '');
  }
  cache.set(key, result);
  return result;
}

function getBalances(inputs: ForecastTargetFormulaInputs) {
  return {
    today_balance: inputs.todayBalance,
    previous_target: inputs.previousTarget,
    previous_balance: inputs.previousBalance,
    forecast_balance: inputs.forecastBalance,
  };
}

function evaluate(
  formula: string,
  inputs: ForecastTargetFormulaInputs,
  formulaQuery: FormulaQueryContext | undefined,
): ForecastTargetFormulaResult {
  if (!formula.startsWith('=')) {
    return {
      error: { type: 'formula', detail: 'Formula must start with =' },
    };
  }

  let hfInstance: ReturnType<typeof HyperFormula.buildEmpty> | null = null;
  try {
    hfInstance = HyperFormula.buildEmpty({
      licenseKey: 'gpl-v3',
      language: 'enUS',
      dateFormats: ['DD/MM/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD'],
      context: formulaQuery ? { formulaQuery } : undefined,
    });
    const sheetId = hfInstance.getSheetId(hfInstance.addSheet('Sheet1'));
    if (sheetId === undefined) {
      throw new Error('Failed to create sheet');
    }

    hfInstance.addNamedExpression('today', inputs.today);
    hfInstance.addNamedExpression('target_date', inputs.targetDate);
    for (const [name, value] of Object.entries(getBalances(inputs))) {
      // An unknown balance fails only a formula that uses it.
      hfInstance.addNamedExpression(
        name,
        value === undefined ? '=NA()' : integerToAmount(value),
      );
    }

    const address = { sheet: sheetId, col: 0, row: 0 };
    hfInstance.setCellContents(address, [[formula]]);
    const cellValue = hfInstance.getCellValue(address);

    if (cellValue && typeof cellValue === 'object' && 'type' in cellValue) {
      // Our unknown balances are a bare #N/A; functions explain theirs.
      return cellValue.type === 'NA' && !cellValue.message
        ? { error: { type: 'outside-range' } }
        : {
            error: {
              type: 'formula',
              detail: cellValue.message || cellValue.type,
            },
          };
    }

    const amount =
      typeof cellValue === 'number' ? cellValue : parseFloat(String(cellValue));
    if (isNaN(amount)) {
      return { error: { type: 'not-a-number' } };
    }
    return { amount: amountToInteger(amount) };
  } catch (err) {
    return {
      error: {
        type: 'formula',
        detail: err instanceof Error ? err.message : String(err),
      },
    };
  } finally {
    hfInstance?.destroy();
  }
}
