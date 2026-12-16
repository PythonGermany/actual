import { Trans } from 'react-i18next';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';

import type { ForecastChartLine } from './balanceForecastSeries';
import { ForecastSeriesKey } from './ForecastSeriesKey';

export function ForecastSeriesSummary({
  lines,
  compact = false,
  isHovered = false,
}: {
  lines: ForecastChartLine[];
  compact?: boolean;
  isHovered?: boolean;
}) {
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const showsTargets = !compact && lines.some(line => line.nextTarget);
  return (
    <View style={{ overflow: 'auto', marginBottom: compact ? 4 : 16 }}>
      <table
        style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}
      >
        <thead>
          <tr style={{ color: theme.pageTextLight }}>
            <th
              scope="col"
              style={{
                textAlign: 'left',
                fontWeight: 400,
                paddingBottom: compact ? 4 : 8,
              }}
            >
              <Trans>Line</Trans>
            </th>
            <th
              scope="col"
              style={{
                textAlign: 'right',
                fontWeight: 400,
                paddingBottom: compact ? 4 : 8,
              }}
            >
              <Trans>Ending Balance</Trans>
            </th>
            {!compact && (
              <th
                scope="col"
                style={{
                  textAlign: 'right',
                  fontWeight: 400,
                  paddingBottom: 8,
                }}
              >
                <Trans>Lowest visible point</Trans>
              </th>
            )}
            {showsTargets && (
              <th
                scope="col"
                style={{
                  textAlign: 'right',
                  fontWeight: 400,
                  paddingBottom: 8,
                }}
              >
                <Trans>Next target</Trans>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={line.id}>
              <th
                scope="row"
                style={{
                  textAlign: 'left',
                  fontWeight: 400,
                  padding: compact ? '2px 12px 2px 0' : '4px 12px 4px 0',
                }}
              >
                <ForecastSeriesKey index={index} name={line.name} />
              </th>
              <td
                style={{
                  textAlign: 'right',
                  whiteSpace: 'nowrap',
                  padding: compact ? '2px 0' : '4px 0',
                }}
              >
                {line.endingPoint ? (
                  <FinancialText>
                    <PrivacyFilter
                      activationFilters={compact ? [!isHovered] : undefined}
                    >
                      {format(line.endingPoint.balance, 'financial')}
                    </PrivacyFilter>
                  </FinancialText>
                ) : (
                  <Trans>No data</Trans>
                )}
              </td>
              {!compact && (
                <td
                  style={{
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    padding: '4px 0 4px 16px',
                  }}
                >
                  {line.lowestPoint ? (
                    <>
                      <FinancialText>
                        <PrivacyFilter>
                          {format(line.lowestPoint.balance, 'financial')}
                        </PrivacyFilter>
                      </FinancialText>{' '}
                      <span style={{ color: theme.pageTextLight }}>
                        ({line.lowestPoint.date})
                      </span>
                    </>
                  ) : (
                    <Trans>No data</Trans>
                  )}
                </td>
              )}
              {showsTargets && (
                <td
                  style={{
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    padding: '4px 0 4px 16px',
                  }}
                >
                  {line.nextTarget ? (
                    <NextTarget
                      target={line.nextTarget}
                      formatDate={date => monthUtils.format(date, dateFormat)}
                    />
                  ) : (
                    <span style={{ color: theme.pageTextLight }}>
                      <Trans>None</Trans>
                    </span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </View>
  );
}

function NextTarget({
  target,
  formatDate,
}: {
  target: NonNullable<ForecastChartLine['nextTarget']>;
  formatDate: (date: string) => string;
}) {
  const difference =
    target.forecastBalance === undefined
      ? undefined
      : target.forecastBalance - target.amount;
  return (
    <>
      <Amount amount={target.amount} />{' '}
      <span style={{ color: theme.pageTextLight }}>
        ({formatDate(target.date)})
      </span>
      {difference !== undefined && (
        <div
          style={{
            color:
              difference < 0
                ? theme.reportsNumberNegative
                : theme.reportsNumberPositive,
          }}
        >
          {difference < 0 ? (
            <Trans>
              short by <Amount amount={-difference} />
            </Trans>
          ) : (
            <Trans>
              ahead by <Amount amount={difference} />
            </Trans>
          )}
        </div>
      )}
    </>
  );
}

function Amount({ amount }: { amount: number }) {
  const format = useFormat();
  return (
    <FinancialText>
      <PrivacyFilter>{format(amount, 'financial')}</PrivacyFilter>
    </FinancialText>
  );
}
