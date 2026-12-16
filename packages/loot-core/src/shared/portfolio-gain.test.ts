import { describe, expect, it } from 'vitest';

import {
  hasTag,
  isPortfolioGainRow,
  isValidPortfolioGainTag,
  planGainAdjustments,
} from './portfolio-gain';
import type { GainChange, GainRow } from './portfolio-gain';

const TAG = '#generated';
const NOTE = 'Portfolio Value gain adjustment #generated';

function row(
  id: string,
  date: string,
  amount: number,
  extra: Partial<GainRow> = {},
): GainRow {
  return { id, date, amount, notes: NOTE, reconciled: false, ...extra };
}

/** The rows after applying a plan, as the balance at each day. */
function apply(existing: GainRow[], changes: GainChange[], tag = TAG) {
  const plan = planGainAdjustments({ changes, existing, tag });
  const deleted = new Set(plan.deleted.map(d => d.id));
  const rows = existing
    .filter(r => !deleted.has(r.id))
    .map(r => {
      const update = plan.updated.find(u => u.id === r.id);
      return update ? { ...r, amount: update.amount } : r;
    });
  plan.added.forEach((a, i) =>
    rows.push({ id: `new${i}`, reconciled: false, ...a }),
  );
  return { plan, rows };
}

function balanceOn(rows: GainRow[], date: string) {
  return rows.filter(r => r.date <= date).reduce((s, r) => s + r.amount, 0);
}

const CHANGES: GainChange[] = [
  { date: '2026-01-05', gain: 1000 },
  { date: '2026-01-06', gain: 1500 },
  { date: '2026-01-08', gain: 700 },
];

describe('planGainAdjustments', () => {
  it('adds one tagged row per change day on a first sync', () => {
    const { plan, rows } = apply([], CHANGES);
    expect(plan.added).toEqual([
      { date: '2026-01-05', amount: 1000, notes: NOTE },
      { date: '2026-01-06', amount: 500, notes: NOTE },
      { date: '2026-01-08', amount: -800, notes: NOTE },
    ]);
    expect(balanceOn(rows, '2026-01-07')).toBe(1500);
    expect(balanceOn(rows, '2026-01-08')).toBe(700);
  });

  it('changes nothing on a resync', () => {
    const { rows } = apply([], CHANGES);
    const { plan } = apply(rows, CHANGES);
    expect(plan).toEqual({ added: [], updated: [], deleted: [], fixed: 0 });
  });

  it('updates the rows after a past price changed', () => {
    const { rows } = apply([], CHANGES);
    const changed = [
      { date: '2026-01-05', gain: 1000 },
      { date: '2026-01-06', gain: 1200 },
      { date: '2026-01-08', gain: 700 },
    ];
    const result = apply(rows, changed);
    expect(result.plan.updated).toHaveLength(2);
    expect(result.plan.added).toEqual([]);
    expect(balanceOn(result.rows, '2026-01-06')).toBe(1200);
    expect(balanceOn(result.rows, '2026-01-08')).toBe(700);
  });

  it('keeps reconciled rows and makes up the difference later', () => {
    const existing = [
      row('a', '2026-01-05', 1000),
      row('b', '2026-01-06', 500, { reconciled: true }),
      row('c', '2026-01-08', -800),
    ];
    const changed = [
      { date: '2026-01-05', gain: 1000 },
      { date: '2026-01-06', gain: 1200 },
      { date: '2026-01-08', gain: 700 },
    ];
    const { plan, rows } = apply(existing, changed);
    expect(plan.fixed).toBe(1);
    expect(plan.updated.some(u => u.id === 'b')).toBe(false);
    expect(plan.deleted.some(d => d.id === 'b')).toBe(false);
    expect(rows.find(r => r.id === 'b')?.amount).toBe(500);
    expect(balanceOn(rows, '2026-01-06')).toBe(1200);
    expect(balanceOn(rows, '2026-01-08')).toBe(700);
  });

  it('never touches rows without the tag but counts them', () => {
    const existing = [
      row('a', '2026-01-05', 1000, { notes: 'edited by hand' }),
      row('b', '2026-01-06', 500),
    ];
    const changes = [{ date: '2026-01-05', gain: 0 }];
    const { plan, rows } = apply(existing, changes);
    expect(plan.fixed).toBe(1);
    expect(plan.updated.some(u => u.id === 'a')).toBe(false);
    expect(plan.deleted.some(d => d.id === 'a')).toBe(false);
    expect(rows.find(r => r.id === 'a')?.amount).toBe(1000);
    expect(balanceOn(rows, '2026-01-05')).toBe(0);
    expect(balanceOn(rows, '2026-01-06')).toBe(0);
  });

  it('does not take a longer tag for the tag', () => {
    const existing = [row('a', '2026-01-05', 1000, { notes: 'x #generated2' })];
    const { plan } = apply(existing, []);
    expect(plan.deleted).toEqual([]);
    expect(plan.fixed).toBe(1);
  });

  it('keeps old rows after the tag was renamed, without booking twice', () => {
    const { rows } = apply([], CHANGES);
    const { plan, rows: after } = apply(rows, CHANGES, '#gain');
    expect(plan).toEqual({ added: [], updated: [], deleted: [], fixed: 3 });
    expect(balanceOn(after, '2026-01-08')).toBe(700);
  });

  it('keeps the lowest id of same-day duplicates', () => {
    const existing = [
      row('b', '2026-01-05', 1000),
      row('a', '2026-01-05', 1000),
    ];
    const { plan, rows } = apply(existing, [
      { date: '2026-01-05', gain: 1000 },
    ]);
    expect(plan.deleted).toEqual([{ id: 'b' }]);
    expect(plan.updated).toEqual([]);
    expect(balanceOn(rows, '2026-01-05')).toBe(1000);
  });

  it('deletes owned rows when the gain drops back to 0', () => {
    const { rows } = apply([], CHANGES);
    const { plan, rows: after } = apply(rows, []);
    expect(plan.deleted).toHaveLength(3);
    expect(after).toEqual([]);
  });
});

describe('portfolio gain helpers', () => {
  it('validates tags', () => {
    expect(isValidPortfolioGainTag('#generated')).toBe(true);
    expect(isValidPortfolioGainTag('')).toBe(false);
    expect(isValidPortfolioGainTag('generated')).toBe(false);
    expect(isValidPortfolioGainTag('#two words')).toBe(false);
    expect(isValidPortfolioGainTag('##x')).toBe(false);
  });

  it('finds the tag as a whole word', () => {
    expect(hasTag('Gain #generated', TAG)).toBe(true);
    expect(hasTag('Gain #generated#other', TAG)).toBe(true);
    expect(hasTag('Gain ##generated', TAG)).toBe(false);
    expect(hasTag(null, TAG)).toBe(false);
  });

  it('recognises gain rows of any widget', () => {
    expect(isPortfolioGainRow('portfolio-value-gain:w1')).toBe(true);
    expect(isPortfolioGainRow('bank-123')).toBe(false);
    expect(isPortfolioGainRow(null)).toBe(false);
  });
});
