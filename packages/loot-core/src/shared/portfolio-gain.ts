// Daily gain adjustments of the Portfolio Value widget (fork-only). Pure, so
// the plan of which rows to add, change or delete is unit-testable.
//
// Data integrity first: only rows this widget created (its imported_id) that
// still carry the tag and aren't reconciled are ever changed or deleted.
// Other rows of the widget are fixed: kept as they are, but counted.
import { extractTagsFromText } from './tags';

/** Start of the imported_id of every gain adjustment row. */
export const PORTFOLIO_GAIN_ID_PREFIX = 'portfolio-value-gain:';

export const DEFAULT_PORTFOLIO_GAIN_TAG = '#generated';

export const PORTFOLIO_GAIN_NOTE = 'Portfolio value adjustment';

/** The imported_id of a widget's gain adjustment rows. */
export function portfolioGainImportedId(widgetId: string): string {
  return PORTFOLIO_GAIN_ID_PREFIX + widgetId;
}

/** True for a gain adjustment row of any widget. */
export function isPortfolioGainRow(importedId: string | null | undefined) {
  return importedId?.startsWith(PORTFOLIO_GAIN_ID_PREFIX) ?? false;
}

/** A tag is one word starting with a single #, e.g. #generated. */
export function isValidPortfolioGainTag(tag: string | null | undefined) {
  return typeof tag === 'string' && /^#[^\s#]+$/.test(tag);
}

/** The tag as a tag of the notes (whole word, not escaped by a second #). */
export function hasTag(notes: string | null | undefined, tag: string) {
  return extractTagsFromText(notes ?? '').includes(tag.slice(1));
}

export type GainChange = {
  date: string;
  /** Gain from this day on, in integer cents. */
  gain: number;
};

export type GainRow = {
  id: string;
  date: string;
  amount: number;
  notes: string | null;
  reconciled: boolean;
};

export type GainPlan = {
  added: Array<{ date: string; amount: number; notes: string }>;
  updated: Array<{ id: string; date: string; amount: number }>;
  deleted: Array<{ id: string; date: string }>;
  /** Rows kept as they are: reconciled or without the tag. */
  fixed: number;
};

/**
 * The changes that make the widget's rows sum up to the gain of each day.
 *
 * `changes` lists the days the gain changed, ascending; the gain of a day is
 * the last change on or before it, 0 before the first. Fixed rows are counted
 * where they are, so later days make up any difference. With `from`, days
 * before it are left as they are and only counted, like fixed rows.
 */
export function planGainAdjustments({
  changes,
  existing,
  tag,
  from,
}: {
  changes: readonly GainChange[];
  /** The widget's rows in the gain account. */
  existing: readonly GainRow[];
  tag: string;
  /** First day to plan; all days when unset. */
  from?: string;
}): GainPlan {
  const plan: GainPlan = { added: [], updated: [], deleted: [], fixed: 0 };
  const owned = new Map<string, GainRow[]>();
  const fixed = new Map<string, number>();
  for (const row of existing) {
    if (row.reconciled || !hasTag(row.notes, tag)) {
      fixed.set(row.date, (fixed.get(row.date) ?? 0) + row.amount);
      plan.fixed++;
    } else {
      owned.set(row.date, [...(owned.get(row.date) ?? []), row]);
    }
  }

  const dates = [
    ...new Set([...changes.map(c => c.date), ...owned.keys(), ...fixed.keys()]),
  ].sort();

  let running = 0;
  let gain = 0;
  let next = 0;
  for (const date of dates) {
    while (next < changes.length && changes[next].date <= date) {
      gain = changes[next++].gain;
    }
    running += fixed.get(date) ?? 0;
    // The lowest id is kept, so devices that each made a row agree on one.
    const rows = [...(owned.get(date) ?? [])].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    if (from && date < from) {
      running += rows.reduce((sum, row) => sum + row.amount, 0);
      continue;
    }
    const needed = gain - running;
    let extra = rows;
    if (needed !== 0) {
      const [keep, ...rest] = rows;
      extra = rest;
      if (!keep) {
        plan.added.push({
          date,
          amount: needed,
          notes: `${tag} ${PORTFOLIO_GAIN_NOTE}`,
        });
      } else if (keep.amount !== needed) {
        plan.updated.push({ id: keep.id, date, amount: needed });
      }
      running += needed;
    }
    for (const row of extra) {
      plan.deleted.push({ id: row.id, date });
    }
  }
  return plan;
}

/** The number of days before `day` whose rows a plan adds, changes or deletes. */
export function outdatedDaysBefore(plan: GainPlan, day: string): number {
  const days = new Set(
    [...plan.added, ...plan.updated, ...plan.deleted]
      .map(entry => entry.date)
      .filter(date => date < day),
  );
  return days.size;
}
