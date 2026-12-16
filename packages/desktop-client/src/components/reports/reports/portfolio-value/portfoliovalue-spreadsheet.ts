import { isPortfolioGainRow } from '@actual-app/core/shared/portfolio-gain';
import { q } from '@actual-app/core/shared/query';

import type { useSpreadsheet } from '#hooks/useSpreadsheet';
import { aqlQuery } from '#queries/aqlQuery';

import { compileTradePattern, parseTrades } from './portfoliovalue';
import type { Trade, TxnRow } from './portfoliovalue';

export type QueryRow = {
  date: string;
  notes: string | null;
  amount: number;
  account: string;
  is_child: boolean;
  imported_id: string | null;
};

export type PortfolioTrades = {
  trades: Trade[];
  warnings: string[];
  /** Set when the trade note pattern does not compile; no trades then. */
  patternError?: string;
};

type TradeSource = {
  accounts: readonly string[];
  tradePattern?: string;
};

/** The trades of the depot accounts. */
export async function loadPortfolioTrades({
  accounts,
  tradePattern,
}: TradeSource): Promise<PortfolioTrades> {
  const pattern = compileTradePattern(tradePattern);
  if (!(pattern instanceof RegExp)) {
    return { trades: [], warnings: [], patternError: pattern.error };
  }
  if (accounts.length === 0) {
    return { trades: [], warnings: [] };
  }
  const { data }: { data: QueryRow[] } = await aqlQuery(
    q('transactions')
      .filter({ account: { $oneof: [...accounts] } })
      .select([
        'date',
        'notes',
        'amount',
        'account',
        'is_child',
        'imported_id',
      ]),
  );
  return parseTrades(toTxnRows(data), pattern);
}

/** The depot rows as trade candidates; gain adjustments are never trades. */
export function toTxnRows(data: readonly QueryRow[]): TxnRow[] {
  return data
    .filter(r => !isPortfolioGainRow(r.imported_id))
    .map(r => ({
      account: r.account,
      date: r.date,
      notes: r.notes ?? '',
      amount: r.amount,
      isSplitChild: r.is_child,
    }));
}

/** Data function for useReport: the trades of the depot accounts. */
export function createPortfolioTradesSpreadsheet(source: TradeSource) {
  return async (
    _spreadsheet: ReturnType<typeof useSpreadsheet>,
    setData: (data: PortfolioTrades) => void,
  ) => {
    setData(await loadPortfolioTrades(source));
  };
}
