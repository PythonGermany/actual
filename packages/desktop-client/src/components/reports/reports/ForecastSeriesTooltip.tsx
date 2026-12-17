import { Trans } from 'react-i18next';

import { theme } from '@actual-app/components/theme';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';

import type { ForecastChartLine } from './balanceForecastSeries';
import { ForecastSeriesKey } from './ForecastSeriesKey';
import { differenceColor } from './forecastTargetDifference';

export function ForecastSeriesTooltip({
  date,
  lines,
}: {
  date: string;
  lines: ForecastChartLine[];
}) {
  const format = useFormat();
  return (
    <div
      style={{
        borderRadius: 2,
        // oxlint-disable-next-line actual/no-color-literals
        boxShadow: '0 1px 6px rgba(0, 0, 0, .20)',
        backgroundColor: theme.menuBackground,
        color: theme.menuItemText,
        padding: 10,
      }}
    >
      <strong>{date}</strong>
      {lines.map((line, index) => {
        const point = line.points.find(point => point.date === date);
        const targetValue = line.targetPoints.get(date);
        return (
          point && (
            <div key={line.id} style={{ marginTop: 8 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 16,
                }}
              >
                <ForecastSeriesKey index={index} name={line.name} />
                <FinancialText>
                  <PrivacyFilter>
                    {format(point.balance, 'financial')}
                  </PrivacyFilter>
                </FinancialText>
              </div>
              {targetValue !== undefined && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 16,
                    paddingLeft: 32,
                    fontSize: 12,
                    color: theme.pageTextSubdued,
                  }}
                >
                  <Trans>vs. target</Trans>
                  <FinancialText
                    style={{
                      color: differenceColor(point.balance - targetValue),
                    }}
                  >
                    <PrivacyFilter>
                      {format(
                        point.balance - targetValue,
                        'financial-with-sign',
                      )}
                    </PrivacyFilter>
                  </FinancialText>
                </div>
              )}
            </div>
          )
        );
      })}
    </div>
  );
}
