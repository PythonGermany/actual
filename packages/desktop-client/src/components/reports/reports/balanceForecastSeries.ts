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

export const MAX_FORECAST_SERIES = 4;

export function buildForecastSeriesChart({
  forecasts,
  series,
  start,
  end,
  granularity,
  today,
}: {
  forecasts: Array<{ id: string; forecast: ForecastResult }> | undefined;
  series?: ForecastSeries[];
  start: string;
  end: string;
  granularity: 'Daily' | 'Monthly';
  today?: string;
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
    };
    const targetPath = buildForecastTargetPath(targetOptions);
    return {
      id,
      name: line?.name ?? '',
      dataKey,
      points,
      endingPoint: points.at(-1),
      lowestPoint: getLowestChartDataPoint(points),
      targetDataKey: `${dataKey}Target`,
      targetPoints: targetPath.points,
      targetVertices: targetPath.vertices,
      nextTarget: getNextForecastTarget(targetOptions),
      /** Balance each target asks for, keyed by target ID. */
      resolvedTargets: Object.fromEntries(
        resolveLineTargets(targetOptions).targets.map(target => [
          target.targetId,
          target.amount,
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
