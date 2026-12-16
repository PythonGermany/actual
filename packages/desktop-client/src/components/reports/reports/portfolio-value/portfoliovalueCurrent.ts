// Prices and today's value of a saved Portfolio Value widget, outside React
// (for formulas and the gain sync). Same prices and computation as the widget.
import { computePortfolio, firstTradeDates } from './portfoliovalue';
import type { PriceInputs, Trade } from './portfoliovalue';
import { isinUrl } from './portfoliovalue-prices';
import type { PricePoint } from './portfoliovalue-prices';
import { loadPortfolioTrades } from './portfoliovalue-spreadsheet';
import type { PortfolioValueSettings } from './portfoliovalueTypes';
import {
  fetchCurrentPrice,
  fetchPriceHistory,
  historyVars,
} from './usePortfolioPrices';

const CURRENT_TTL = 15 * 60 * 1000;
const HISTORY_TTL = 12 * 60 * 60 * 1000;

type Fetched<T> = { value: T } | { error: string };

type Cache<T> = Map<string, { at: number; result: Promise<Fetched<T>> }>;

// Fetched prices by URL and paths, kept like the widget's query cache so
// several formula cards don't fetch them again. Failures are kept too.
const currentCache: Cache<number> = new Map();
const historyCache: Cache<PricePoint[]> = new Map();

function cached<T>(
  cache: Cache<T>,
  key: string,
  ttl: number,
  load: () => Promise<T>,
): Promise<Fetched<T>> {
  const now = Date.now();
  const entry = cache.get(key);
  if (entry && now - entry.at < ttl) {
    return entry.result;
  }
  const result = load().then(
    value => ({ value }),
    (error: unknown) => ({
      error: error instanceof Error ? error.message : 'request-failed',
    }),
  );
  cache.set(key, { at: now, result });
  return result;
}

export type LoadedPrices = PriceInputs & {
  /** Why a configured fetch gave no price, per ISIN. */
  errors: Record<string, string>;
};

/**
 * The prices of the traded ISINs from a widget's saved settings. With
 * `fullHistory`, the history is fetched for every ISIN; otherwise only where
 * today has neither a typed nor a live price.
 */
export async function loadPortfolioPrices(
  settings: PortfolioValueSettings,
  trades: readonly Trade[],
  today: string,
  { fullHistory = false }: { fullHistory?: boolean } = {},
): Promise<LoadedPrices> {
  const typed = settings.prices ?? {};
  const firstTrades = firstTradeDates(trades);
  const errors: Record<string, string> = {};

  const live: Record<string, number> = {};
  const livePrices = settings.livePrices;
  const jsonPath = livePrices?.jsonPath?.trim() ?? '';
  if (livePrices?.enabled && livePrices.url?.trim() && jsonPath) {
    await Promise.all(
      [...firstTrades.keys()]
        .filter(isin => !(typed[isin] > 0))
        .map(async isin => {
          const url = isinUrl(isin, livePrices.url) ?? '';
          const result = await cached(
            currentCache,
            `current|${url}|${jsonPath}`,
            CURRENT_TTL,
            () => fetchCurrentPrice(url, jsonPath),
          );
          if ('value' in result) {
            live[isin] = result.value;
          } else {
            errors[isin] = result.error;
          }
        }),
    );
  }

  const history: Record<string, PricePoint[]> = {};
  const historyConfig = settings.history;
  const paths = {
    seriesPath: historyConfig?.seriesPath?.trim() ?? '',
    datePath: historyConfig?.datePath?.trim() ?? '',
    pricePath: historyConfig?.pricePath?.trim() ?? '',
  };
  if (
    historyConfig?.enabled &&
    historyConfig.url?.trim() &&
    paths.datePath &&
    paths.pricePath
  ) {
    await Promise.all(
      [...firstTrades]
        .filter(
          ([isin]) => fullHistory || (!(typed[isin] > 0) && !(live[isin] > 0)),
        )
        .map(async ([isin, firstTrade]) => {
          const url =
            isinUrl(isin, historyConfig.url, historyVars(firstTrade, today)) ??
            '';
          const result = await cached(
            historyCache,
            `history|${url}|${paths.seriesPath}|${paths.datePath}|${paths.pricePath}`,
            HISTORY_TTL,
            () => fetchPriceHistory(url, paths),
          );
          if ('value' in result) {
            history[isin] = result.value;
          } else {
            errors[isin] ??= result.error;
          }
        }),
    );
  }

  return { history, typed, live, today, errors };
}

export type CurrentPortfolio = {
  /** Market value today, in cents; positions without a price count at cost. */
  value: number;
  /** Unrealized gain today, in cents. */
  gain: number;
};

/** Today's value and unrealized gain from a widget's saved settings. */
export async function currentPortfolio(
  settings: PortfolioValueSettings,
  today: string,
): Promise<CurrentPortfolio | null> {
  const { trades, patternError } = await loadPortfolioTrades({
    accounts: settings.accounts ?? [],
    tradePattern: settings.tradePattern,
  });
  if (patternError) {
    return null;
  }
  const prices = await loadPortfolioPrices(settings, trades, today);
  const { summary } = computePortfolio({
    trades,
    start: today,
    end: today,
    granularity: 'daily',
    prices,
  });
  return { value: summary.value, gain: summary.gain };
}
