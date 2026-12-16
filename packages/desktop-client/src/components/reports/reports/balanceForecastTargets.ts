import { getForecastRange } from '@actual-app/core/shared/forecast-contributors';
import * as monthUtils from '@actual-app/core/shared/months';
import type {
  ForecastResult,
  ForecastTarget,
} from '@actual-app/core/types/models/forecast';

import { getCombinedBalanceByDate } from './balanceForecastChartData';
import {
  evaluateForecastTargetFormula,
  getForecastTargetFormulaVariables,
} from './forecastTargetFormula';
import type {
  ForecastTargetFormulaError,
  ForecastTargetFormulaQuery,
} from './forecastTargetFormula';

type Granularity = 'Daily' | 'Monthly';

export type ForecastTargetVertex = {
  targetId: string;
  /** Chart key the target sits on: a day, or a month for monthly charts. */
  key: string;
  date: string;
  amount: number;
};

/** Forecast balance at the end of `date`, or undefined before the first point. */
export function getForecastBalanceOn(forecast: ForecastResult, date: string) {
  const balanceByDate = getCombinedBalanceByDate(forecast);
  const latestDate = Object.keys(balanceByDate)
    .filter(pointDate => pointDate <= date)
    .sort()
    .at(-1);
  return latestDate === undefined ? undefined : balanceByDate[latestDate];
}

/** Forecast balance on `date`, or undefined when the forecast doesn't cover it. */
function getForecastBalanceInRange(
  forecast: ForecastResult | null | undefined,
  date: string,
) {
  if (
    !forecast ||
    date < forecast.forecastStartDate ||
    date > forecast.forecastEndDate
  ) {
    return undefined;
  }
  return getForecastBalanceOn(forecast, date);
}

export type ResolvedForecastTarget = {
  targetId: string;
  date: string;
  /** Balance to reach; undefined when the target's formula fails. */
  amount: number | undefined;
  /** Why the target's formula gave no balance. */
  formulaError?: ForecastTargetFormulaError;
  /** The values a formula on this target can use, for autocomplete. */
  formulaVariables: Record<string, number | string>;
};

/**
 * Targets with their due day and the balance to reach, oldest first.
 * Undated targets are due at `rangeEnd`. A formula can build on the target
 * before it; the first one sees `startBalance` as its previous target.
 */
export function resolveForecastTargets(
  targets: ForecastTarget[] | undefined,
  {
    rangeEnd,
    startBalance,
    balanceOn,
    today = monthUtils.currentDay(),
    formulaQuery,
  }: {
    rangeEnd: string;
    startBalance: number | undefined;
    balanceOn: (date: string) => number | undefined;
    today?: string;
    formulaQuery?: ForecastTargetFormulaQuery;
  },
) {
  const sorted = (targets ?? [])
    .map(target => ({ target, date: target.date ?? rangeEnd }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const resolved: ResolvedForecastTarget[] = [];
  for (const { target, date } of sorted) {
    const previous = resolved.at(-1);
    const formulaInputs = {
      today,
      targetDate: date,
      todayBalance: startBalance,
      previousTarget: previous ? previous.amount : startBalance,
      previousBalance: previous ? balanceOn(previous.date) : startBalance,
      forecastBalance: balanceOn(date),
    };
    const result =
      target.formula === undefined
        ? { amount: target.amount, error: undefined }
        : evaluateForecastTargetFormula(
            target.formula,
            formulaInputs,
            formulaQuery,
          );
    resolved.push({
      targetId: target.id,
      date,
      amount: result.amount,
      formulaError: result.error,
      formulaVariables: getForecastTargetFormulaVariables(formulaInputs),
    });
  }
  return resolved;
}

type LineTargetsOptions = {
  forecast: ForecastResult | null | undefined;
  targets: ForecastTarget[] | undefined;
  start: string;
  end: string;
  granularity: Granularity;
  today?: string;
  /** Data for query functions in target formulas, fetched beforehand. */
  formulaQuery?: ForecastTargetFormulaQuery;
};

/**
 * A line's targets resolved against its forecast. The path and the formulas'
 * `today_balance` start at the balance today, or at the range start if later.
 */
export function resolveLineTargets({
  forecast,
  targets,
  start,
  end,
  granularity,
  today = monthUtils.currentDay(),
  formulaQuery,
}: LineTargetsOptions) {
  const { startDate, endDate } = getForecastRange(start, end, granularity);
  const anchorDate = today > startDate ? today : startDate;
  const anchorBalance = getForecastBalanceInRange(forecast, anchorDate);
  return {
    startDate,
    endDate,
    anchorDate,
    anchorBalance,
    targets: resolveForecastTargets(targets, {
      rangeEnd: endDate,
      startBalance: anchorBalance,
      balanceOn: date => getForecastBalanceInRange(forecast, date),
      today,
      formulaQuery,
    }),
  };
}

/**
 * The first resolved target due after today, with the forecast on its day
 * when the forecast reaches that far.
 */
export function getNextForecastTarget(
  options: LineTargetsOptions & { forecast: ForecastResult },
) {
  const today = options.today ?? monthUtils.currentDay();
  const next = resolveLineTargets({ ...options, today }).targets.find(
    target => target.date > today && target.amount !== undefined,
  );
  if (next?.amount === undefined) {
    return undefined;
  }
  return {
    targetId: next.targetId,
    date: next.date,
    amount: next.amount,
    forecastBalance: getForecastBalanceInRange(options.forecast, next.date),
  };
}

/**
 * The straight path from the balance today (or the range start, if later)
 * through each upcoming target. Monthly charts put a target on its month's
 * point so the path stays straight on screen.
 */
export function buildForecastTargetPath(options: LineTargetsOptions): {
  points: Map<string, number>;
  vertices: ForecastTargetVertex[];
} {
  const empty = { points: new Map<string, number>(), vertices: [] };
  const today = options.today ?? monthUtils.currentDay();
  const { granularity } = options;
  if (!options.forecast || !options.targets?.length) {
    return empty;
  }

  const { startDate, endDate, anchorDate, anchorBalance, targets } =
    resolveLineTargets({ ...options, today });
  if (endDate < today || anchorBalance === undefined) {
    return empty;
  }

  const toKey = (date: string) =>
    granularity === 'Daily' ? date : monthUtils.getMonth(date);
  const anchorKey = toKey(anchorDate);
  const toPosition = (key: string) =>
    granularity === 'Daily'
      ? monthUtils.differenceInCalendarDays(key, anchorKey)
      : monthUtils.differenceInCalendarMonths(key, anchorKey);

  const vertices: ForecastTargetVertex[] = [];
  for (const target of targets) {
    if (target.date <= anchorDate || target.amount === undefined) {
      continue;
    }
    const vertex = {
      targetId: target.targetId,
      date: target.date,
      amount: target.amount,
      key: toKey(target.date),
    };
    // Two targets on one chart point: the later one wins.
    if (vertices.at(-1)?.key === vertex.key) {
      vertices[vertices.length - 1] = vertex;
    } else {
      vertices.push(vertex);
    }
  }
  if (vertices.length === 0) {
    return empty;
  }

  const nodes = [
    { position: 0, value: anchorBalance },
    ...vertices.map(vertex => ({
      position: toPosition(vertex.key),
      value: vertex.amount,
    })),
  ];
  // A target in the current month replaces today's balance on monthly charts.
  if (nodes[1].position === 0) {
    nodes.shift();
  }

  const keys =
    granularity === 'Daily'
      ? monthUtils.dayRangeInclusive(startDate, endDate)
      : monthUtils.rangeInclusive(
          monthUtils.getMonth(startDate),
          monthUtils.getMonth(endDate),
        );
  const points = new Map<string, number>();
  for (const key of keys) {
    const position = toPosition(key);
    const segmentEnd = nodes.findIndex(node => node.position >= position);
    if (segmentEnd === -1 || position < nodes[0].position) {
      continue;
    }
    const to = nodes[segmentEnd];
    const from = nodes[Math.max(segmentEnd - 1, 0)];
    const share =
      to.position === from.position
        ? 1
        : (position - from.position) / (to.position - from.position);
    points.set(key, Math.round(from.value + (to.value - from.value) * share));
  }

  return {
    points,
    vertices: vertices.filter(vertex => points.has(vertex.key)),
  };
}
