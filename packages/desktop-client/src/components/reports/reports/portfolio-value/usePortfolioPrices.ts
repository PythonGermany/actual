import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { useQueries } from '@tanstack/react-query';
import type { QueryObserverResult } from '@tanstack/react-query';
import type { TFunction } from 'i18next';

import { isinUrl, readJsonPath, readJsonSeries } from './portfoliovalue-prices';
import type { PricePoint } from './portfoliovalue-prices';
import type { PortfolioValueSettings } from './portfoliovalueTypes';

export type LivePriceConfig = PortfolioValueSettings['livePrices'];
export type HistoryConfig = PortfolioValueSettings['history'];

export type RemotePrices<T> = {
  /** Fetched value per ISIN. */
  values: Record<string, T>;
  /** Why nothing was fetched, per ISIN: a server reason or "no-price". */
  errors: Record<string, string>;
};

type RemoteResult<T> =
  | { isin: string; value: T }
  | { isin: string; error: string };

/** A readable explanation of why no price was fetched. */
export function describePriceError(reason: string, t: TFunction): string {
  switch (reason) {
    case 'no-server':
      return t('fetched prices need a sync server.');
    case 'unauthorized':
    case 'token-expired':
      return t('sign in to your sync server again.');
    case 'url-not-allowed':
      return t('the server may not call this address.');
    case 'upstream-status':
    case 'upstream-unreachable':
      return t('the price API did not answer.');
    case 'not-json':
    case 'response-too-large':
      return t('the price API did not return JSON.');
    case 'no-price':
      return t('no price at the JSON path.');
    case 'unknown-method':
      return t(
        'the app backend is outdated; restart the app (or yarn start) so it is rebuilt.',
      );
    case '':
    case 'request-failed':
      return t('the request failed.');
    default:
      return t('the request failed ({{reason}}).', { reason });
  }
}

/** Fetches JSON through the sync server; throws the reason on failure. */
async function fetchJson(url: string): Promise<unknown> {
  let result: Awaited<ReturnType<typeof send<'security-price-fetch'>>>;
  try {
    result = await send('security-price-fetch', { url });
  } catch (error) {
    // The backend rejects with plain objects ({ type, message }), not Errors.
    const message =
      error !== null && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : '';
    throw new Error(
      message.startsWith('Unknown server method')
        ? 'unknown-method'
        : message || 'request-failed',
    );
  }
  if ('error' in result) {
    throw new Error(result.error);
  }
  return result.json;
}

/** The current price from the configured API; throws the reason on failure. */
export async function fetchCurrentPrice(
  url: string,
  jsonPath: string,
): Promise<number> {
  const price = readJsonPath(await fetchJson(url), jsonPath);
  if (price === null || !(price > 0)) {
    throw new Error('no-price');
  }
  return price;
}

/** The price history from the configured API; throws the reason on failure. */
export async function fetchPriceHistory(
  url: string,
  config: NonNullable<HistoryConfig>,
): Promise<PricePoint[]> {
  const points = readJsonSeries(
    await fetchJson(url),
    config.seriesPath ?? '',
    config.datePath ?? '',
    config.pricePath ?? '',
  );
  if (points.length === 0) {
    throw new Error('no-price');
  }
  return points;
}

/** The {from} and {to} of a history URL: a week before the first trade until today. */
export function historyVars(
  firstTrade: string,
  today: string,
): Record<string, string> {
  return { from: monthUtils.subDays(firstTrade, 7), to: today };
}

function errorReason(error: unknown): string {
  return error instanceof Error ? error.message : 'request-failed';
}

function combine<T>(
  results: Array<QueryObserverResult<RemoteResult<T>>>,
): RemotePrices<T> {
  const out: RemotePrices<T> = { values: {}, errors: {} };
  for (const { data } of results) {
    if (data && 'value' in data) {
      out.values[data.isin] = data.value;
    } else if (data && 'error' in data) {
      out.errors[data.isin] = data.error;
    }
  }
  return out;
}

// Module level, so react-query keeps the combined result's identity while
// the prices don't change; the computation depends on it.
const combineCurrent = (
  results: Array<QueryObserverResult<RemoteResult<number>>>,
) => combine(results);
const combineHistory = (
  results: Array<QueryObserverResult<RemoteResult<PricePoint[]>>>,
) => combine(results);

const NO_CURRENT: RemotePrices<number> = { values: {}, errors: {} };
const NO_HISTORY: RemotePrices<PricePoint[]> = { values: {}, errors: {} };

/** Current prices of the ISINs through the sync server when enabled; kept for 15 minutes. */
export function useCurrentPrices(
  isins: readonly string[],
  config: LivePriceConfig,
): RemotePrices<number> {
  const jsonPath = config?.jsonPath?.trim() ?? '';
  const active = Boolean(config?.enabled && config.url?.trim() && jsonPath);
  const live = useQueries({
    queries: isins.map(isin => {
      const url = isinUrl(isin, config?.url) ?? '';
      return {
        queryKey: ['portfoliovalue-current-price', url, jsonPath],
        // Failures are results too, so they show in the positions table.
        queryFn: async (): Promise<RemoteResult<number>> => {
          try {
            return { isin, value: await fetchCurrentPrice(url, jsonPath) };
          } catch (error) {
            return { isin, error: errorReason(error) };
          }
        },
        enabled: active,
        staleTime: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
      };
    }),
    combine: combineCurrent,
  });
  // Cached prices stay in the query cache after switching it off.
  return active ? live : NO_CURRENT;
}

/** Price histories of the ISINs from their first trade until today; kept for 12 hours. */
export function usePriceHistory(
  firstTrades: ReadonlyMap<string, string>,
  config: HistoryConfig,
  today: string,
): RemotePrices<PricePoint[]> {
  const paths = {
    seriesPath: config?.seriesPath?.trim() ?? '',
    datePath: config?.datePath?.trim() ?? '',
    pricePath: config?.pricePath?.trim() ?? '',
  };
  const active = Boolean(
    config?.enabled && config.url?.trim() && paths.datePath && paths.pricePath,
  );
  const history = useQueries({
    queries: [...firstTrades].map(([isin, firstTrade]) => {
      const url =
        isinUrl(isin, config?.url, historyVars(firstTrade, today)) ?? '';
      return {
        queryKey: [
          'portfoliovalue-price-history',
          url,
          paths.seriesPath,
          paths.datePath,
          paths.pricePath,
        ],
        queryFn: async (): Promise<RemoteResult<PricePoint[]>> => {
          try {
            return { isin, value: await fetchPriceHistory(url, paths) };
          } catch (error) {
            return { isin, error: errorReason(error) };
          }
        },
        enabled: active,
        staleTime: 12 * 60 * 60 * 1000,
        refetchOnWindowFocus: false,
      };
    }),
    combine: combineHistory,
  });
  return active ? history : NO_HISTORY;
}
