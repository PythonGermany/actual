// Writes the daily gain adjustments of the Portfolio Value widget (fork-only).
// The client computes the gain per day; this plans and applies the row changes.
import { v4 as uuidv4 } from 'uuid';

import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import {
  isPortfolioGainRow,
  isValidPortfolioGainTag,
  outdatedDaysBefore,
  planGainAdjustments,
  PORTFOLIO_GAIN_ID_PREFIX,
  portfolioGainImportedId,
} from '#shared/portfolio-gain';
import type { GainChange, GainPlan, GainRow } from '#shared/portfolio-gain';
import { q } from '#shared/query';

export type PortfolioGainSyncResult =
  | {
      added: number;
      updated: number;
      deleted: number;
      fixed: number;
      /** Days before `from` whose rows are missing or outdated. */
      outdatedDays: number;
      /** Whether the widget has rows before `from`. */
      hasHistory: boolean;
      /** Nothing written: the past gain has no rows yet (`from` only). */
      missingHistory: boolean;
      /** Gain rows of other widgets in the account. */
      otherWidgetRows: number;
    }
  | { error: 'invalid-account' | 'invalid-tag' | 'invalid-changes' };

type SyncArgs = {
  widgetId: string;
  account: string;
  tag: string;
  changes: GainChange[];
  /** Only write days from this one on; all days when unset. */
  from?: string;
  /** Plan and count only, write nothing. */
  dryRun?: boolean;
};

// One sync at a time, so two triggers can't both add the same day's row.
let queue: Promise<unknown> = Promise.resolve();

export function syncPortfolioGain(
  args: SyncArgs,
): Promise<PortfolioGainSyncResult> {
  const run = queue.then(() => runSync(args));
  queue = run.catch(() => undefined);
  return run;
}

async function runSync({
  widgetId,
  account,
  tag,
  changes,
  from,
  dryRun = false,
}: SyncArgs): Promise<PortfolioGainSyncResult> {
  if (!isValidPortfolioGainTag(tag)) {
    return { error: 'invalid-tag' };
  }
  const isDay = (d: unknown) =>
    typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (
    !widgetId ||
    (from !== undefined && !isDay(from)) ||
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

  const importedId = portfolioGainImportedId(widgetId);
  const { data: rows } = (await aqlQuery(
    q('transactions')
      .filter({
        account,
        imported_id: { $like: `${PORTFOLIO_GAIN_ID_PREFIX}%` },
      })
      .select(['id', 'date', 'amount', 'notes', 'reconciled', 'imported_id']),
  )) as { data: Array<GainRow & { imported_id: string | null }> };
  const own = rows.filter(row => row.imported_id === importedId);
  const otherWidgetRows = rows.filter(
    row =>
      row.imported_id !== importedId && isPortfolioGainRow(row.imported_id),
  ).length;

  const fullPlan = planGainAdjustments({ changes, existing: own, tag });
  const outdatedDays = from ? outdatedDaysBefore(fullPlan, from) : 0;
  const hasHistory = from ? own.some(row => row.date < from) : own.length > 0;
  // A past gain without any past rows (a new or copied widget) would all be
  // booked today; wait until the past days are written on request instead.
  const missingHistory =
    from !== undefined && !hasHistory && changes.some(c => c.date < from);
  const plan: GainPlan =
    dryRun || missingHistory
      ? { added: [], updated: [], deleted: [], fixed: fullPlan.fixed }
      : from
        ? planGainAdjustments({ changes, existing: own, tag, from })
        : fullPlan;
  const counts = {
    outdatedDays,
    hasHistory,
    missingHistory,
    otherWidgetRows,
  };

  if (plan.added.length || plan.updated.length || plan.deleted.length) {
    await batchUpdateTransactions({
      added: plan.added.map(row => ({
        id: uuidv4(),
        account,
        date: row.date,
        amount: row.amount,
        notes: row.notes,
        cleared: true,
        imported_id: importedId,
      })),
      updated: plan.updated.map(({ id, amount }) => ({ id, amount })),
      deleted: plan.deleted.map(({ id }) => ({ id })),
      learnCategories: false,
      runTransfers: false,
    });
  }
  return {
    added: plan.added.length,
    updated: plan.updated.length,
    deleted: plan.deleted.length,
    fixed: plan.fixed,
    ...counts,
  };
}
