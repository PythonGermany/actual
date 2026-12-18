import { useEffect, useEffectEvent } from 'react';

import { listen } from '@actual-app/core/platform/client/connection';
import type { FormulaQueryContext } from '@actual-app/core/shared/formulas/customFunctions';
import * as monthUtils from '@actual-app/core/shared/months';
import type { ForecastSeries } from '@actual-app/core/types/models/forecast';
import type { ServerEvents } from '@actual-app/core/types/server-events';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useAccounts } from '#hooks/useAccounts';
import {
  getFormulaLocale,
  prefetchFormulaContext,
} from '#hooks/useFormulaExecution';
import type { SimpleAccount } from '#hooks/useFormulaExecution';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useLocale } from '#hooks/useLocale';

import { getForecastTargetFormulaVariables } from './forecastTargetFormula';
import type { ForecastTargetFormulaQuery } from './forecastTargetFormula';

// Tables whose changes can change what a target formula reads.
const FORMULA_TABLES = [
  'transactions',
  'accounts',
  'categories',
  'category_groups',
  'zero_budgets',
  'reflect_budgets',
  'preferences',
];

/** Fetched formula data and the formulas it was fetched for. */
export type FetchedForecastTargetFormulaQuery = {
  formulas: string[];
  /** Undefined when the fetch failed. */
  context: FormulaQueryContext | undefined;
};

/**
 * Fetches the data query functions such as `BALANCE_OF` read in the lines'
 * target formulas. Cached, so another view of the same targets reuses it.
 * `formulaQuery` is undefined when no target has a formula.
 */
export function useForecastTargetFormulaQuery(
  series: ForecastSeries[] | undefined,
  rangeEnd: string,
) {
  const locale = useLocale();
  const [language] = useGlobalPref('language');
  const accounts = useAccounts().data;
  const today = monthUtils.currentDay();

  // Balances stand in as 0: they only matter for what a formula requests,
  // and the real ones depend on the results.
  const items = (series ?? []).flatMap(line =>
    (line.targets ?? []).flatMap(target =>
      target.formula === undefined
        ? []
        : [
            {
              formula: target.formula,
              namedExpressions: getForecastTargetFormulaVariables({
                today,
                targetDate: target.date ?? rangeEnd,
                todayBalance: 0,
                previousTarget: 0,
                previousBalance: 0,
                forecastBalance: 0,
              }),
            },
          ],
    ),
  );
  const formulas = items.map(item => item.formula);
  const simpleAccounts: SimpleAccount[] = (accounts ?? [])
    .filter(account => !account.tombstone)
    .map(account => ({ id: account.id, name: account.name }));
  const formulaLocale = getFormulaLocale(language, locale);
  const hasFormulas = items.length > 0;

  const query = useQuery({
    queryKey: [
      'forecast-target-formula-query',
      items,
      simpleAccounts,
      language ?? null,
      formulaLocale,
    ],
    queryFn: async (): Promise<FetchedForecastTargetFormulaQuery> => {
      try {
        return {
          formulas,
          context: await prefetchFormulaContext({
            items,
            queries: {},
            accounts: simpleAccounts,
            locale: formulaLocale,
            language: language ?? undefined,
          }),
        };
      } catch (err) {
        // Without the data, formulas still evaluate; query functions read 0.
        console.error('Error loading target formula data:', err);
        return { formulas, context: undefined };
      }
    },
    // Wait for the accounts, which `BALANCE_OF` resolves names against.
    enabled: hasFormulas && accounts !== undefined,
    // Keep showing targets while their dates change.
    placeholderData: keepPreviousData,
    // Remounts reuse the data; data changes refetch through sync events.
    staleTime: 5 * 60_000,
    // Results are cached per context object, so keep its identity.
    structuralSharing: false,
  });

  const onSyncEvent = useEffectEvent((event: ServerEvents['sync-event']) => {
    if (
      hasFormulas &&
      (event.type === 'applied' || event.type === 'success') &&
      event.tables.some(table => FORMULA_TABLES.includes(table))
    ) {
      void query.refetch();
    }
  });
  useEffect(() => listen('sync-event', onSyncEvent), []);

  return {
    formulaQuery: getCoveredFormulaQuery(query.data, formulas),
    isPlaceholderData: hasFormulas && query.isPlaceholderData,
    isFetching: hasFormulas && query.isFetching,
    /** No data yet, not even from before a change. */
    isInitialLoading: hasFormulas && query.data === undefined,
  };
}

/**
 * The fetched data when it covers every formula, else `loading`: data
 * fetched for other formulas would read what it lacks as 0.
 */
export function getCoveredFormulaQuery(
  fetched: FetchedForecastTargetFormulaQuery | undefined,
  formulas: string[],
): ForecastTargetFormulaQuery | undefined {
  if (formulas.length === 0) {
    return undefined;
  }
  if (!fetched) {
    return 'loading';
  }
  const covered = new Set(fetched.formulas);
  return formulas.every(formula => covered.has(formula))
    ? fetched.context
    : 'loading';
}
