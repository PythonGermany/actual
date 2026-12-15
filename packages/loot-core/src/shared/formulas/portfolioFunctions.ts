// PORTFOLIO_GAIN / PORTFOLIO_VALUE for report formulas (fork-only, for the
// experimental Portfolio Value widget). They follow the passes of the client's
// useFormulaExecution like BALANCE_OF: the first pass records the widgets asked
// for, the client prefetches them into the state, a later pass reads them.
import {
  CellError,
  ErrorType,
  FunctionArgumentType,
  FunctionPlugin,
} from 'hyperformula';
import type { InterpreterState } from 'hyperformula/typings/interpreter/InterpreterState';
import type { ProcedureAst } from 'hyperformula/typings/parser';

/** Today's numbers of a widget, in currency units. */
export type PortfolioFormulaValues = { value: number; gain: number };

export type PortfolioFormulaState = {
  /** Widget names or ids the formula asks for. */
  keys: Set<string>;
  /** Numbers per key once prefetched; null when no widget matches. */
  values: Map<string, PortfolioFormulaValues | null>;
};

// Per evaluation context (the formulaQuery object), so FormulaQueryContext
// stays untouched.
const states = new WeakMap<object, PortfolioFormulaState>();

/** The portfolio requests and results of one formula evaluation. */
export function portfolioFormulaState(
  formulaQuery: object,
): PortfolioFormulaState {
  let state = states.get(formulaQuery);
  if (!state) {
    state = { keys: new Set(), values: new Map() };
    states.set(formulaQuery, state);
  }
  return state;
}

export class PortfolioFunctionsPlugin extends FunctionPlugin {
  private lookup(
    key: string,
    field: keyof PortfolioFormulaValues,
  ): number | CellError {
    const context: unknown = this.config.context;
    const formulaQuery =
      context !== null &&
      typeof context === 'object' &&
      'formulaQuery' in context
        ? context.formulaQuery
        : undefined;
    if (formulaQuery === null || typeof formulaQuery !== 'object') {
      return 0;
    }
    const state = portfolioFormulaState(formulaQuery);
    state.keys.add(key);
    if (!state.values.has(key)) {
      // The first pass, before the prefetch.
      return 0;
    }
    const values = state.values.get(key);
    return values
      ? values[field]
      : new CellError(ErrorType.NA, `No Portfolio Value widget "${key}"`);
  }

  portfolioGain(ast: ProcedureAst, state: InterpreterState) {
    return this.runFunction(
      ast.args,
      state,
      this.metadata('PORTFOLIO_GAIN'),
      (key: string) => this.lookup(key, 'gain'),
    );
  }

  portfolioValue(ast: ProcedureAst, state: InterpreterState) {
    return this.runFunction(
      ast.args,
      state,
      this.metadata('PORTFOLIO_VALUE'),
      (key: string) => this.lookup(key, 'value'),
    );
  }
}

PortfolioFunctionsPlugin.implementedFunctions = {
  PORTFOLIO_GAIN: {
    method: 'portfolioGain',
    parameters: [{ argumentType: FunctionArgumentType.STRING }],
  },
  PORTFOLIO_VALUE: {
    method: 'portfolioValue',
    parameters: [{ argumentType: FunctionArgumentType.STRING }],
  },
};

export const portfolioFunctionsTranslations = {
  enUS: {
    PORTFOLIO_GAIN: 'PORTFOLIO_GAIN',
    PORTFOLIO_VALUE: 'PORTFOLIO_VALUE',
  },
};
