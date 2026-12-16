import { useEffect } from 'react';

import { listen } from '@actual-app/core/platform/client/connection';
import { q } from '@actual-app/core/shared/query';

import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { aqlQuery } from '#queries/aqlQuery';

import { syncPortfolioGain } from './portfoliovalueGainSync';
import type { PortfolioValueWidget } from './portfoliovalueTypes';

/** Longest wait for the first server sync before syncing the gain anyway. */
const SYNC_WAIT = 30_000;

/**
 * Once the budget is open and its first server sync is done (or failed),
 * updates the gain account of every Portfolio Value widget, so they stay
 * current without opening the dashboard.
 */
export function usePortfolioGainSyncOnStart() {
  const enabled = useFeatureFlag('portfolioValueReport');

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let done = false;
    const start = async () => {
      if (done) {
        return;
      }
      done = true;
      unlisten();
      clearTimeout(timer);
      const { data }: { data: PortfolioValueWidget[] } = await aqlQuery(
        q('dashboard').filter({ type: 'portfolio-value-card' }).select('*'),
      );
      for (const widget of data) {
        if (widget.meta?.gainAccount) {
          await syncPortfolioGain(widget.id, widget.meta);
        }
      }
    };
    // Gain rows made before the first sync could duplicate another device's.
    const unlisten = listen('sync-event', event => {
      if (
        event.type === 'success' ||
        event.type === 'error' ||
        event.type === 'unauthorized'
      ) {
        void start();
      }
    });
    const timer = setTimeout(() => void start(), SYNC_WAIT);
    return () => {
      done = true;
      unlisten();
      clearTimeout(timer);
    };
  }, [enabled]);
}
