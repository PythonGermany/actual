import { theme } from '@actual-app/components/theme';
import { Line, ReferenceDot } from 'recharts';

import type { ForecastChartLine } from './balanceForecastSeries';
import { getForecastTargetStyle } from './ForecastSeriesKey';

/** Dashed target paths; render before the forecast lines so they stay on top. */
export function renderForecastTargetPaths(lines: ForecastChartLine[]) {
  return lines
    .filter(line => line.targetPoints.size > 0)
    .map(line => (
      <Line
        key={`${line.id}-target`}
        name={line.name}
        dataKey={line.targetDataKey}
        type="linear"
        {...getForecastTargetStyle()}
        dot={false}
        activeDot={false}
        isAnimationActive={false}
      />
    ));
}

/** A hollow dot on each visible target. */
export function renderForecastTargetMarkers(
  lines: ForecastChartLine[],
  radius = 4,
) {
  const { stroke, strokeWidth } = getForecastTargetStyle();
  return lines.flatMap(line =>
    line.targetVertices.map(vertex => (
      <ReferenceDot
        key={`${line.id}-${vertex.targetId}`}
        x={vertex.key}
        y={vertex.amount}
        r={radius}
        fill={theme.tableBackground}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    )),
  );
}
