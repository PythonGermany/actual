import { useMemo, useState } from 'react';

import * as monthUtils from '@actual-app/core/shared/months';
import type { TimeFrame } from '@actual-app/core/types/models';

import { calculateTimeRange } from '#components/reports/reportRanges';
import { useReport } from '#components/reports/useReport';

import { computePortfolio, dayRange, firstTradeDates } from './portfoliovalue';
import type { Granularity, PortfolioData } from './portfoliovalue';
import type { PricePoint } from './portfoliovalue-prices';
import { createPortfolioTradesSpreadsheet } from './portfoliovalue-spreadsheet';
import type { PortfolioTrades } from './portfoliovalue-spreadsheet';
import type { PortfolioValueSettings } from './portfoliovalueTypes';
import { useCurrentPrices, usePriceHistory } from './usePortfolioPrices';
import type { RemotePrices } from './usePortfolioPrices';

const EMPTY_IDS: string[] = [];
const EMPTY_PRICES: Record<string, number> = {};

/** The last 12 months, sliding. */
export const DEFAULT_TIME_FRAME: TimeFrame = {
  start: monthUtils.subMonths(monthUtils.currentMonth(), 11),
  end: monthUtils.currentMonth(),
  mode: 'sliding-window',
};

/** The [start, end, mode] of a saved time frame, with the default of the widget. */
export function portfolioTimeRange(timeFrame?: TimeFrame) {
  return calculateTimeRange(timeFrame, DEFAULT_TIME_FRAME);
}

export type PortfolioResult = {
  /** Null while the trades load. */
  trades: PortfolioTrades | null;
  /** Null while the trades load or when the pattern is invalid. */
  data: PortfolioData | null;
  live: RemotePrices<number>;
  history: RemotePrices<PricePoint[]>;
};

/** Trades, fetched prices and the computed portfolio for a range. */
export function usePortfolioData(
  settings: Pick<
    PortfolioValueSettings,
    'accounts' | 'tradePattern' | 'prices' | 'livePrices' | 'history'
  >,
  start: string,
  end: string,
  granularity: Granularity,
): PortfolioResult {
  const accounts = settings.accounts ?? EMPTY_IDS;
  const typed = settings.prices ?? EMPTY_PRICES;
  const tradePattern = settings.tradePattern;

  const params = useMemo(
    () => createPortfolioTradesSpreadsheet({ accounts, tradePattern }),
    [accounts, tradePattern],
  );
  // useReport resets to null on every new data function; the last result is
  // kept meanwhile, so the fetched prices of its ISINs don't drop out.
  const [trades, setTrades] = useState<PortfolioTrades | null>(null);
  const fresh = useReport<PortfolioTrades>('portfolio_value', params);
  if (fresh !== null && fresh !== trades) {
    setTrades(fresh);
  }

  const today = monthUtils.currentDay();
  const firstTrades = useMemo(
    () => firstTradeDates(trades?.trades ?? []),
    [trades],
  );
  const isins = useMemo(() => [...firstTrades.keys()], [firstTrades]);
  const live = useCurrentPrices(isins, settings.livePrices);
  const history = usePriceHistory(firstTrades, settings.history, today);

  const data = useMemo(() => {
    if (!trades || trades.patternError) {
      return null;
    }
    const range = dayRange(start, end, today);
    return computePortfolio({
      trades: trades.trades,
      start: range.start,
      end: range.end,
      granularity,
      prices: {
        history: history.values,
        typed,
        live: live.values,
        today,
      },
    });
  }, [
    trades,
    start,
    end,
    granularity,
    today,
    history.values,
    typed,
    live.values,
  ]);

  return { trades, data, live, history };
}
