// Writes the daily gain adjustments of the Portfolio Value widget (fork-only).
// The client computes the gain per day; this plans and applies the row changes.
import { v4 as uuidv4 } from 'uuid';

import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import {
  isValidPortfolioGainTag,
  planGainAdjustments,
  portfolioGainImportedId,
} from '#shared/portfolio-gain';
import type { GainChange, GainRow } from '#shared/portfolio-gain';
import { q } from '#shared/query';

export type PortfolioGainSyncResult =
  | { added: number; updated: number; deleted: number; fixed: number }
  | { error: 'invalid-account' | 'invalid-tag' | 'invalid-changes' };

// One sync at a time, so two triggers can't both add the same day's row.
let queue: Promise<unknown> = Promise.resolve();

export function syncPortfolioGain(args: {
  widgetId: string;
  account: string;
  tag: string;
  changes: GainChange[];
}): Promise<PortfolioGainSyncResult> {
  const run = queue.then(() => runSync(args));
  queue = run.catch(() => undefined);
  return run;
}

async function runSync({
  widgetId,
  account,
  tag,
  changes,
}: {
  widgetId: string;
  account: string;
  tag: string;
  changes: GainChange[];
}): Promise<PortfolioGainSyncResult> {
  if (!isValidPortfolioGainTag(tag)) {
    return { error: 'invalid-tag' };
  }
  const isDay = (d: unknown) =>
    typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (
    !widgetId ||
    !Array.isArray(changes) ||
    changes.some(c => !isDay(c.date) || !Number.isSafeInteger(c.gain)) ||
    changes.some((c, i) => i > 0 && changes[i - 1].date >= c.date)
  ) {
    return { error: 'invalid-changes' };
  }
  const acct = await db.first<db.DbAccount>(
    'SELECT * FROM accounts WHERE id = ? AND tombstone = 0',
    [account],
  );
  if (!acct || acct.offbudget !== 1 || acct.closed === 1) {
    return { error: 'invalid-account' };
  }

  const { data } = (await aqlQuery(
    q('transactions')
      .filter({ account, imported_id: portfolioGainImportedId(widgetId) })
      .select(['id', 'date', 'amount', 'notes', 'reconciled']),
  )) as { data: GainRow[] };
  const plan = planGainAdjustments({ changes, existing: data, tag });

  if (plan.added.length || plan.updated.length || plan.deleted.length) {
    await batchUpdateTransactions({
      added: plan.added.map(row => ({
        id: uuidv4(),
        account,
        date: row.date,
        amount: row.amount,
        notes: row.notes,
        cleared: true,
        imported_id: portfolioGainImportedId(widgetId),
      })),
      updated: plan.updated,
      deleted: plan.deleted,
      learnCategories: false,
      runTransfers: false,
    });
  }
  return {
    added: plan.added.length,
    updated: plan.updated.length,
    deleted: plan.deleted.length,
    fixed: plan.fixed,
  };
}
