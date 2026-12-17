import type {
  ForecastResult,
  ForecastSeries,
} from '@actual-app/core/types/models/forecast';

import {
  buildBalanceForecastChartData,
  getLowestChartDataPoint,
} from './balanceForecastChartData';
import {
  buildForecastTargetPath,
  getNextForecastTarget,
  resolveLineTargets,
} from './balanceForecastTargets';
import type { ForecastTargetFormulaQuery } from './forecastTargetFormula';

export const MAX_FORECAST_SERIES = 4;

export function buildForecastSeriesChart({
  forecasts,
  series,
  start,
  end,
  granularity,
  today,
  formulaQuery,
}: {
  forecasts: Array<{ id: string; forecast: ForecastResult }> | undefined;
  series?: ForecastSeries[];
  start: string;
  end: string;
  granularity: 'Daily' | 'Monthly';
  today?: string;
  /** Data for query functions in target formulas, fetched beforehand. */
  formulaQuery?: ForecastTargetFormulaQuery;
}) {
  const lines = (forecasts ?? []).map(({ id, forecast }, index) => {
    const options = { forecastData: forecast, start, end, granularity };
    const points = buildBalanceForecastChartData(options);
    const line = series?.find(item => item.id === id);
    const dataKey = index === 0 ? 'balance' : `series${index}`;
    const targetOptions = {
      forecast,
      targets: line?.targets,
      start,
      end,
      granularity,
      today,
      formulaQuery,
    };
    const targetPath = buildForecastTargetPath(targetOptions);
    const endingPoint = points.at(-1);
    return {
      id,
      name: line?.name ?? '',
      dataKey,
      points,
      endingPoint,
      /** The target path's balance on the ending point, if it reaches it. */
      endingTarget: endingPoint
        ? targetPath.points.get(endingPoint.date)
        : undefined,
      lowestPoint: getLowestChartDataPoint(points),
      targetDataKey: `${dataKey}Target`,
      targetPoints: targetPath.points,
      targetVertices: targetPath.vertices,
      nextTarget: getNextForecastTarget(targetOptions),
      /** What each target asks for, keyed by target ID. */
      resolvedTargets: Object.fromEntries(
        resolveLineTargets(targetOptions).targets.map(target => [
          target.targetId,
          target,
        ]),
      ),
    };
  });

  // Align by date, not array position. An empty series stays absent instead
  // of drawing a zero balance or borrowing another series' values.
  const pointsByDate = new Map<
    string,
    { date: string; [key: string]: string | number }
  >();
  for (const line of lines) {
    for (const point of line.points) {
      const row = pointsByDate.get(point.date) ?? { date: point.date };
      row[line.dataKey] = point.balance;
      pointsByDate.set(point.date, row);
    }
    for (const [date, value] of line.targetPoints) {
      const row = pointsByDate.get(date) ?? { date };
      row[line.targetDataKey] = value;
      pointsByDate.set(date, row);
    }
  }

  return {
    lines,
    chartData: [...pointsByDate.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    balances: lines.flatMap(line => line.points.map(point => point.balance)),
    targetBalances: lines.flatMap(line => [...line.targetPoints.values()]),
  };
}

export type ForecastChartLine = ReturnType<
  typeof buildForecastSeriesChart
>['lines'][number];
