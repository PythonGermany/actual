import { beforeEach, describe, expect, it } from 'vitest';

import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { q } from '#shared/query';

import { syncPortfolioGain } from './portfolio-gain';

const CHANGES = [
  { date: '2026-01-05', gain: 1000 },
  { date: '2026-01-06', gain: 1500 },
];

async function rowsOf(account: string) {
  const { data } = await aqlQuery(
    q('transactions')
      .filter({ account })
      .select(['id', 'date', 'amount', 'notes', 'imported_id', 'cleared'])
      .orderBy('date'),
  );
  return data as Array<{
    id: string;
    date: string;
    amount: number;
    notes: string;
    imported_id: string | null;
    cleared: boolean;
  }>;
}

function sync(
  account: string,
  tag = '#generated',
  changes = CHANGES,
  extra: { widgetId?: string; from?: string; dryRun?: boolean } = {},
) {
  return runMutator(() =>
    syncPortfolioGain({ widgetId: 'w1', account, tag, changes, ...extra }),
  );
}

describe('portfolio-gain-sync', () => {
  beforeEach(async () => {
    await global.emptyDatabase()();
    await loadMappings();
    await db.insertAccount({ id: 'off', name: 'Gain', offbudget: 1 });
    await db.insertAccount({ id: 'on', name: 'Checking', offbudget: 0 });
  });

  it('books tagged daily rows and leaves other transactions alone', async () => {
    await db.insertTransaction({
      id: 'manual',
      account: 'off',
      date: '2026-01-01',
      amount: 5000,
      notes: 'opening balance',
    });

    expect(await sync('off')).toEqual({
      added: 2,
      updated: 0,
      deleted: 0,
      fixed: 0,
      outdatedDays: 0,
      hasHistory: false,
      missingHistory: false,
      otherWidgetRows: 0,
    });
    const rows = await rowsOf('off');
    expect(rows.map(r => [r.date, r.amount])).toEqual([
      ['2026-01-01', 5000],
      ['2026-01-05', 1000],
      ['2026-01-06', 500],
    ]);
    const generated = rows.filter(r => r.id !== 'manual');
    for (const row of generated) {
      expect(row.notes).toBe('#generated Portfolio value adjustment');
      expect(row.imported_id).toBe('portfolio-value-gain:w1');
      expect(row.cleared).toBe(true);
    }

    // A resync changes nothing; dropping the gain removes only own rows.
    expect(await sync('off')).toMatchObject({
      added: 0,
      updated: 0,
      deleted: 0,
      fixed: 0,
    });
    await sync('off', '#generated', []);
    expect((await rowsOf('off')).map(r => r.id)).toEqual(['manual']);
  });

  it('refuses an on-budget account and an invalid tag', async () => {
    expect(await sync('on')).toEqual({ error: 'invalid-account' });
    expect(await sync('missing')).toEqual({ error: 'invalid-account' });
    expect(await sync('off', '')).toEqual({ error: 'invalid-tag' });
    expect(await sync('off', 'generated')).toEqual({ error: 'invalid-tag' });
    expect(await rowsOf('off')).toEqual([]);
  });

  it('refuses unsorted changes', async () => {
    expect(await sync('off', '#generated', [...CHANGES].reverse())).toEqual({
      error: 'invalid-changes',
    });
  });

  it('runs concurrent syncs one after the other', async () => {
    await Promise.all([sync('off'), sync('off')]);
    expect(await rowsOf('off')).toHaveLength(2);
  });

  it('writes only today from `from` and reports outdated past days', async () => {
    await sync('off');
    const changed = [
      { date: '2026-01-05', gain: 900 },
      { date: '2026-01-06', gain: 1500 },
      { date: '2026-01-08', gain: 2000 },
    ];
    expect(
      await sync('off', '#generated', changed, { from: '2026-01-08' }),
    ).toEqual({
      added: 1,
      updated: 0,
      deleted: 0,
      fixed: 0,
      outdatedDays: 2,
      hasHistory: true,
      missingHistory: false,
      otherWidgetRows: 0,
    });
    expect((await rowsOf('off')).map(r => [r.date, r.amount])).toEqual([
      ['2026-01-05', 1000],
      ['2026-01-06', 500],
      ['2026-01-08', 500],
    ]);
  });

  it('writes nothing for a copied widget without past rows', async () => {
    await sync('off');
    const today = [...CHANGES, { date: '2026-01-08', gain: 2000 }];
    expect(
      await sync('off', '#generated', today, {
        widgetId: 'w2',
        from: '2026-01-08',
      }),
    ).toMatchObject({
      added: 0,
      outdatedDays: 2,
      hasHistory: false,
      missingHistory: true,
      otherWidgetRows: 2,
    });
    expect(await rowsOf('off')).toHaveLength(2);
  });

  it('books today alone when the gain starts today', async () => {
    const today = [{ date: '2026-01-08', gain: 300 }];
    expect(
      await sync('off', '#generated', today, { from: '2026-01-08' }),
    ).toMatchObject({ added: 1, missingHistory: false });
  });

  it('writes nothing on a dry run', async () => {
    expect(await sync('off', '#generated', CHANGES, { dryRun: true })).toEqual(
      expect.objectContaining({ added: 0, outdatedDays: 0 }),
    );
    expect(
      await sync('off', '#generated', CHANGES, {
        dryRun: true,
        from: '2026-01-08',
      }),
    ).toMatchObject({ added: 0, outdatedDays: 2, missingHistory: true });
    expect(await rowsOf('off')).toEqual([]);
  });
});
