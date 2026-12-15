import { q } from '@actual-app/core/shared/query';

import { runAll } from '#components/reports/util';
import type { useSpreadsheet } from '#hooks/useSpreadsheet';

import { compileTradePattern, parseTrades } from './portfoliovalue';
import type { Trade, TxnRow } from './portfoliovalue';

type QueryRow = {
  date: string;
  notes: string | null;
  amount: number;
  account: string;
  is_child: boolean;
};

export type PortfolioTrades = {
  trades: Trade[];
  warnings: string[];
  /** Set when the trade note pattern does not compile; no trades then. */
  patternError?: string;
};

/** Data function for useReport: the trades of the depot accounts. */
export function createPortfolioTradesSpreadsheet({
  accounts,
  tradePattern,
}: {
  accounts: readonly string[];
  tradePattern?: string;
}) {
  return async (
    _spreadsheet: ReturnType<typeof useSpreadsheet>,
    setData: (data: PortfolioTrades) => void,
  ) => {
    const pattern = compileTradePattern(tradePattern);
    if (!(pattern instanceof RegExp)) {
      setData({ trades: [], warnings: [], patternError: pattern.error });
      return;
    }
    if (accounts.length === 0) {
      setData({ trades: [], warnings: [] });
      return;
    }
    const query = q('transactions')
      .filter({ account: { $oneof: [...accounts] } })
      .select(['date', 'notes', 'amount', 'account', 'is_child']);

    await runAll([query], ([data]: [QueryRow[]]) => {
      const rows: TxnRow[] = data.map(r => ({
        account: r.account,
        date: r.date,
        notes: r.notes ?? '',
        amount: r.amount,
        isSplitChild: r.is_child,
      }));
      setData(parseTrades(rows, pattern));
    });
  };
}
