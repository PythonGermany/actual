// Prefetch of PORTFOLIO_GAIN / PORTFOLIO_VALUE for formulas (fork-only); the
// functions themselves are in loot-core's shared/formulas/portfolioFunctions.
import { portfolioFormulaState } from '@actual-app/core/shared/formulas/portfolioFunctions';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { integerToAmount } from '@actual-app/core/shared/util';
import { t } from 'i18next';

import { aqlQuery } from '#queries/aqlQuery';

import { currentPortfolio } from './portfoliovalueCurrent';
import type { CurrentPortfolio } from './portfoliovalueCurrent';
import type { PortfolioValueWidget } from './portfoliovalueTypes';

/** The widget a formula means: by id, else by the name shown on its card. */
export function findPortfolioWidget(
  widgets: readonly PortfolioValueWidget[],
  key: string,
): PortfolioValueWidget | undefined {
  return (
    widgets.find(widget => widget.id === key) ??
    widgets.find(
      widget => (widget.meta?.name || t('Portfolio Value')) === key.trim(),
    )
  );
}

/** Computes today's numbers of the widgets the formula asked for. */
export async function prefetchPortfolioValues(
  formulaQuery: object,
): Promise<void> {
  const state = portfolioFormulaState(formulaQuery);
  if (state.keys.size === 0) {
    return;
  }
  const { data: widgets }: { data: PortfolioValueWidget[] } = await aqlQuery(
    q('dashboard').filter({ type: 'portfolio-value-card' }).select('*'),
  );
  const today = monthUtils.currentDay();
  const byWidget = new Map<string, Promise<CurrentPortfolio | null>>();
  for (const key of state.keys) {
    const widget = findPortfolioWidget(widgets, key);
    if (!widget) {
      state.values.set(key, null);
      continue;
    }
    let pending = byWidget.get(widget.id);
    if (!pending) {
      pending = currentPortfolio(widget.meta ?? {}, today).catch(() => null);
      byWidget.set(widget.id, pending);
    }
    const current = await pending;
    state.values.set(
      key,
      current && {
        value: integerToAmount(current.value, 2),
        gain: integerToAmount(current.gain, 2),
      },
    );
  }
}
