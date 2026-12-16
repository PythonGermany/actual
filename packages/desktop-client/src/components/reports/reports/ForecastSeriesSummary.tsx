import type { ComponentProps } from 'react';
import { Trans, useTranslation } from 'react-i18next';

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
  const { t } = useTranslation();
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const showsTargets = lines.some(line => line.nextTarget);
  // The card hides amounts until it's hovered.
  const activationFilters = compact ? [!isHovered] : undefined;
  // Space between the two right-aligned number columns, on header and cells.
  const endingBalanceGap = showsTargets ? (compact ? 20 : 24) : 0;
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
                // On the card, the line names take the spare width so the
                // number columns sit together on the right.
                width: compact ? '100%' : undefined,
              }}
            >
              <Trans>Line</Trans>
            </th>
            {showsTargets && (
              <th
                scope="col"
                style={{
                  textAlign: 'right',
                  fontWeight: 400,
                  paddingBottom: compact ? 4 : 8,
                  whiteSpace: 'nowrap',
                }}
              >
                <Trans>Next target</Trans>
              </th>
            )}
            <th
              scope="col"
              style={{
                textAlign: 'right',
                fontWeight: 400,
                paddingBottom: compact ? 4 : 8,
                paddingLeft: endingBalanceGap,
                whiteSpace: compact ? 'nowrap' : undefined,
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
              {showsTargets && (
                <td
                  title={
                    line.nextTarget
                      ? t('Due {{date}}', {
                          date: monthUtils.format(
                            line.nextTarget.date,
                            dateFormat,
                          ),
                        })
                      : undefined
                  }
                  style={{
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    padding: compact ? '2px 0' : '4px 0',
                  }}
                >
                  {!line.nextTarget ? (
                    <span style={{ color: theme.pageTextLight }}>
                      <Trans>None</Trans>
                    </span>
                  ) : compact ? (
                    <CompactNextTarget
                      target={line.nextTarget}
                      activationFilters={activationFilters}
                    />
                  ) : (
                    <NextTarget
                      target={line.nextTarget}
                      formatDate={date => monthUtils.format(date, dateFormat)}
                    />
                  )}
                </td>
              )}
              <td
                style={{
                  textAlign: 'right',
                  whiteSpace: 'nowrap',
                  padding: compact ? '2px 0' : '4px 0',
                  paddingLeft: endingBalanceGap,
                }}
              >
                {line.endingPoint ? (
                  <FinancialText>
                    <PrivacyFilter activationFilters={activationFilters}>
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
            </tr>
          ))}
        </tbody>
      </table>
    </View>
  );
}

type NextForecastTarget = NonNullable<ForecastChartLine['nextTarget']>;
type ActivationFilters = ComponentProps<
  typeof PrivacyFilter
>['activationFilters'];

/** Forecast minus target on the target's day, when the forecast reaches it. */
function getTargetDifference(target: NextForecastTarget) {
  return target.forecastBalance === undefined
    ? undefined
    : target.forecastBalance - target.amount;
}

function differenceColor(difference: number) {
  return difference < 0
    ? theme.reportsNumberNegative
    : theme.reportsNumberPositive;
}

/** One line for the dashboard card: the amount and the signed difference. */
function CompactNextTarget({
  target,
  activationFilters,
}: {
  target: NextForecastTarget;
  activationFilters: ActivationFilters;
}) {
  const format = useFormat();
  const difference = getTargetDifference(target);
  return (
    <>
      <Amount amount={target.amount} activationFilters={activationFilters} />
      {difference !== undefined && (
        <>
          {' · '}
          <FinancialText style={{ color: differenceColor(difference) }}>
            <PrivacyFilter activationFilters={activationFilters}>
              {format(difference, 'financial-with-sign')}
            </PrivacyFilter>
          </FinancialText>
        </>
      )}
    </>
  );
}

function NextTarget({
  target,
  formatDate,
}: {
  target: NextForecastTarget;
  formatDate: (date: string) => string;
}) {
  const difference = getTargetDifference(target);
  return (
    <>
      <Amount amount={target.amount} />{' '}
      <span style={{ color: theme.pageTextLight }}>
        ({formatDate(target.date)})
      </span>
      {difference !== undefined && (
        <div style={{ color: differenceColor(difference) }}>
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

function Amount({
  amount,
  activationFilters,
}: {
  amount: number;
  activationFilters?: ActivationFilters;
}) {
  const format = useFormat();
  return (
    <FinancialText>
      <PrivacyFilter activationFilters={activationFilters}>
        {format(amount, 'financial')}
      </PrivacyFilter>
    </FinancialText>
  );
}
