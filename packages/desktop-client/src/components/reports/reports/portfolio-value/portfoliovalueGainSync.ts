// Keeps the daily gain adjustments of a Portfolio Value widget in its gain
// account up to date, outside React (dashboard card, report save, app start).
// Those write today's adjustment only; past days are written on request.
import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import {
  DEFAULT_PORTFOLIO_GAIN_TAG,
  isValidPortfolioGainTag,
} from '@actual-app/core/shared/portfolio-gain';
import type { GainChange } from '@actual-app/core/shared/portfolio-gain';
import type { TFunction } from 'i18next';

import { computePortfolio } from './portfoliovalue';
import type { Trade } from './portfoliovalue';
import type { PricePoint } from './portfoliovalue-prices';
import { loadPortfolioTrades } from './portfoliovalue-spreadsheet';
import { loadPortfolioPrices } from './portfoliovalueCurrent';
import type { PortfolioValueWidget } from './portfoliovalueTypes';
import { describePriceError } from './usePortfolioPrices';

/** Same as the lifetime of fetched current prices. */
const RESYNC_AFTER = 15 * 60 * 1000;

/** Today's adjustment only (automatic), or every day back to the first trade. */
export type GainScope = 'today' | 'all';

type SkippedOutcome = {
  status: 'skipped';
  reason:
    | 'invalid-pattern'
    | 'invalid-tag'
    | 'invalid-account'
    | 'invalid-changes'
    | 'price-error'
    | 'no-history'
    | 'failed';
  /** For price-error: an ISIN and why its price could not be fetched. */
  isin?: string;
  detail?: string;
};

export type GainSyncOutcome =
  | {
      status: 'synced';
      added: number;
      updated: number;
      deleted: number;
      fixed: number;
      /** Past days whose adjustments are missing or outdated. */
      outdatedDays: number;
    }
  /** No gain account set. */
  | { status: 'off' }
  /** The same settings were synced a moment ago. */
  | { status: 'recent' }
  | SkippedOutcome;

/** The state of the past adjustments, from a sync that writes nothing. */
export type GainCheck =
  | {
      status: 'checked';
      /** Past days whose adjustments are missing or outdated. */
      outdatedDays: number;
      /** The past gain has no adjustments at all yet. */
      missingHistory: boolean;
      /** Adjustments of other widgets in the gain account. */
      otherWidgetRows: number;
    }
  | { status: 'off' }
  | SkippedOutcome;

// Per widget: the last synced settings and day, and the running sync.
const lastSync = new Map<string, { key: string; at: number }>();
const running = new Map<string, Promise<GainSyncOutcome>>();

/**
 * Brings the widget's gain adjustments up to date: today's only, or with
 * `scope: 'all'` every day. Writes nothing without a gain account, with an
 * invalid trade pattern or tag, or when a configured price fetch failed
 * (other than "no price"), so a passing error never rewrites past days to a
 * gain of 0. Today's scope also writes nothing while the past gain has no
 * adjustments yet (a new or copied widget). Skips settings already synced in
 * the last 15 minutes unless forced.
 */
export function syncPortfolioGain(
  widgetId: string,
  meta: PortfolioValueWidget['meta'],
  {
    force = false,
    scope = 'today',
  }: { force?: boolean; scope?: GainScope } = {},
): Promise<GainSyncOutcome> {
  const previous = running.get(widgetId) ?? Promise.resolve(null);
  const next = previous.then(() => runSync(widgetId, meta, force, scope));
  running.set(widgetId, next);
  void next.finally(() => {
    if (running.get(widgetId) === next) {
      running.delete(widgetId);
    }
  });
  return next;
}

/** Checks the widget's past adjustments; writes nothing. */
export async function checkPortfolioGain(
  widgetId: string,
  meta: PortfolioValueWidget['meta'],
): Promise<GainCheck> {
  const today = monthUtils.currentDay();
  const prepared = await prepareSync(meta, today);
  if ('status' in prepared) {
    return prepared;
  }
  try {
    const result = await send('portfolio-gain-sync', {
      widgetId,
      ...prepared,
      from: today,
      dryRun: true,
    });
    if ('error' in result) {
      return { status: 'skipped', reason: result.error };
    }
    return {
      status: 'checked',
      outdatedDays: result.outdatedDays,
      missingHistory: result.missingHistory,
      otherWidgetRows: result.otherWidgetRows,
    };
  } catch {
    return { status: 'skipped', reason: 'failed' };
  }
}

async function runSync(
  widgetId: string,
  meta: PortfolioValueWidget['meta'],
  force: boolean,
  scope: GainScope,
): Promise<GainSyncOutcome> {
  const settings = meta ?? {};
  const today = monthUtils.currentDay();
  const key = JSON.stringify([
    today,
    scope,
    settings.gainAccount,
    settings.gainTag,
    settings.accounts,
    settings.tradePattern,
    settings.prices,
    settings.livePrices,
    settings.history,
  ]);
  const last = lastSync.get(widgetId);
  if (!force && last?.key === key && Date.now() - last.at < RESYNC_AFTER) {
    return { status: 'recent' };
  }

  const prepared = await prepareSync(meta, today);
  if ('status' in prepared) {
    return prepared;
  }
  try {
    const result = await send('portfolio-gain-sync', {
      widgetId,
      ...prepared,
      from: scope === 'today' ? today : undefined,
    });
    if ('error' in result) {
      return { status: 'skipped', reason: result.error };
    }
    lastSync.set(widgetId, { key, at: Date.now() });
    if (result.missingHistory) {
      return { status: 'skipped', reason: 'no-history' };
    }
    return {
      status: 'synced',
      added: result.added,
      updated: result.updated,
      deleted: result.deleted,
      fixed: result.fixed,
      outdatedDays: result.outdatedDays,
    };
  } catch {
    return { status: 'skipped', reason: 'failed' };
  }
}

/** The account, tag and daily gain changes to sync, or why there are none. */
async function prepareSync(
  meta: PortfolioValueWidget['meta'],
  today: string,
): Promise<
  | { account: string; tag: string; changes: GainChange[] }
  | { status: 'off' }
  | SkippedOutcome
> {
  const settings = meta ?? {};
  const account = settings.gainAccount;
  if (!account) {
    return { status: 'off' };
  }
  const tag = settings.gainTag ?? DEFAULT_PORTFOLIO_GAIN_TAG;
  if (!isValidPortfolioGainTag(tag)) {
    return { status: 'skipped', reason: 'invalid-tag' };
  }
  try {
    const { trades, patternError } = await loadPortfolioTrades({
      accounts: settings.accounts ?? [],
      tradePattern: settings.tradePattern,
    });
    if (patternError) {
      return { status: 'skipped', reason: 'invalid-pattern' };
    }
    const prices = await loadPortfolioPrices(settings, trades, today, {
      fullHistory: true,
    });
    const failed = Object.entries(prices.errors).find(
      ([, reason]) => reason !== 'no-price',
    );
    if (failed) {
      return {
        status: 'skipped',
        reason: 'price-error',
        isin: failed[0],
        detail: failed[1],
      };
    }
    return { account, tag, changes: dailyGainChanges(trades, prices, today) };
  } catch {
    return { status: 'skipped', reason: 'failed' };
  }
}

/** A readable result of a sync; null when there is nothing to say. */
export function describeGainSync(
  outcome: GainSyncOutcome,
  t: TFunction,
): string | null {
  switch (outcome.status) {
    case 'off':
    case 'recent':
      return null;
    case 'synced': {
      const result = t(
        'Gain account: {{added}} adjustments added, {{updated}} changed, {{deleted}} removed.',
        outcome,
      );
      return outcome.outdatedDays > 0
        ? `${result} ${t(
            'The adjustments of {{count}} past days are missing or outdated; update them in the Gain account settings.',
            { count: outcome.outdatedDays },
          )}`
        : result;
    }
    case 'skipped':
      return describeGainSkip(outcome, t);
    default:
      return null;
  }
}

/** Why the gain account was not updated or checked. */
export function describeGainSkip(outcome: SkippedOutcome, t: TFunction) {
  switch (outcome.reason) {
    case 'no-history':
      return t(
        'Gain account not updated: the past adjustments are missing. Create them in the Gain account settings.',
      );
    case 'invalid-pattern':
      return t('Gain account not updated: the trade note pattern is invalid.');
    case 'invalid-tag':
      return t('Gain account not updated: the tag is invalid.');
    case 'invalid-account':
      return t(
        'Gain account not updated: the account must be off-budget and open.',
      );
    case 'price-error':
      return t('Gain account not updated: no price for {{isin}}, {{reason}}', {
        isin: outcome.isin,
        reason: describePriceError(outcome.detail ?? '', t),
      });
    default:
      return t('Gain account not updated: the update failed.');
  }
}

/** The days the gain changed, from the first trade until today. */
export function dailyGainChanges(
  trades: readonly Trade[],
  prices: {
    history: Readonly<Record<string, readonly PricePoint[]>>;
    typed: Readonly<Record<string, number>>;
    live: Readonly<Record<string, number>>;
  },
  today: string,
): GainChange[] {
  const firstTrade = trades[0]?.date;
  if (!firstTrade || firstTrade > today) {
    return [];
  }
  const { points } = computePortfolio({
    trades,
    start: firstTrade,
    end: today,
    granularity: 'daily',
    prices: { ...prices, today },
  });
  const changes: GainChange[] = [];
  let previous = 0;
  for (const point of points) {
    if (point.gain !== previous) {
      changes.push({ date: point.date, gain: point.gain });
      previous = point.gain;
    }
  }
  return changes;
}
