import { useId } from 'react';

import type { ForecastResult } from '@actual-app/core/types/models/forecast';

import {
  BalanceForecastContributors,
  BalanceForecastContributorsIntro,
} from '#components/reports/reports/BalanceForecastContributors';
import type { ForecastContributorsRangeProps } from '#components/reports/reports/BalanceForecastContributors';

type BalanceForecastLineContributorsProps = ForecastContributorsRangeProps & {
  lines: Array<{ id: string; name: string; forecast: ForecastResult }>;
};

export function BalanceForecastLineContributors({
  lines,
  ...rangeProps
}: BalanceForecastLineContributorsProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} style={{ marginTop: 24 }}>
      <BalanceForecastContributorsIntro headingId={headingId} isPerLine />
      {lines.map((line, index) => (
        <BalanceForecastContributors
          key={line.id}
          forecast={line.forecast}
          line={{ index, name: line.name }}
          {...rangeProps}
        />
      ))}
    </section>
  );
}
