import { useEffect, useState } from 'react';

import type { FormulaQueryContext } from '@actual-app/core/shared/formulas/customFunctions';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import type { ForecastSeries } from '@actual-app/core/types/models/forecast';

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

// A stable identity before accounts have loaded.
const EMPTY_ACCOUNTS: AccountEntity[] = [];

type PrefetchItem = {
  formula: string;
  namedExpressions: Record<string, number | string>;
};

/**
 * Fetches the data query functions such as `BALANCE_OF` read in the lines'
 * target formulas. Undefined when no target has a formula.
 */
export function useForecastTargetFormulaQuery(
  series: ForecastSeries[] | undefined,
  rangeEnd: string,
): ForecastTargetFormulaQuery | undefined {
  const locale = useLocale();
  const [language] = useGlobalPref('language');
  const accounts = useAccounts().data ?? EMPTY_ACCOUNTS;
  const today = monthUtils.currentDay();

  // Balances stand in as 0: they only matter for what a formula requests,
  // and the real ones depend on the results.
  const items: PrefetchItem[] = (series ?? []).flatMap(line =>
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
  const simpleAccounts: SimpleAccount[] = accounts
    .filter(account => !account.tombstone)
    .map(account => ({ id: account.id, name: account.name }));
  // Fetch again only when what the fetch depends on changes.
  const key = JSON.stringify([
    items,
    simpleAccounts,
    language ?? null,
    getFormulaLocale(language, locale),
  ]);

  const [fetched, setFetched] = useState<{
    key: string;
    context: FormulaQueryContext | undefined;
  } | null>(null);

  useEffect(() => {
    const [keyItems, keyAccounts, keyLanguage, keyLocale]: [
      PrefetchItem[],
      SimpleAccount[],
      string | null,
      string,
    ] = JSON.parse(key);
    if (keyItems.length === 0) {
      return;
    }

    let cancelled = false;
    prefetchFormulaContext({
      items: keyItems,
      queries: {},
      accounts: keyAccounts,
      locale: keyLocale,
      language: keyLanguage ?? undefined,
    }).then(
      context => {
        if (!cancelled) {
          setFetched({ key, context });
        }
      },
      err => {
        console.error('Error loading target formula data:', err);
        if (!cancelled) {
          setFetched({ key, context: undefined });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (items.length === 0) {
    return undefined;
  }
  return fetched?.key === key ? fetched.context : 'loading';
}
