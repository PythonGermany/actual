import type { ComponentProps, CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';

import type { ForecastChartLine } from './balanceForecastSeries';
import { ForecastSeriesKey } from './ForecastSeriesKey';
import { differenceColor } from './forecastTargetDifference';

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
  const { isNarrowWidth } = useResponsive();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const showsTargets = lines.some(line => line.nextTarget);
  // On phones the report's number columns leave no room for a name column,
  // so each name gets a row of its own above its numbers.
  const namesAbove = !compact && isNarrowWidth;
  const numberColumnCount = (showsTargets ? 1 : 0) + (compact ? 1 : 2);
  // The card hides amounts until it's hovered.
  const activationFilters = compact ? [!isHovered] : undefined;
  // Space between the two right-aligned number columns, on header and cells.
  const endingBalanceGap = showsTargets ? (compact ? 20 : 24) : 0;
  const cellPadding = compact ? '2px 0' : '4px 0';
  // Cells may wrap so the table fits narrow screens; amounts never break.
  // The card's number columns get only their narrowest width (see the line
  // name header), so its short headers stay on one line.
  const headerStyle: CSSProperties = {
    textAlign: 'right',
    verticalAlign: 'bottom',
    fontWeight: 400,
    paddingBottom: compact ? 4 : 8,
    whiteSpace: compact ? 'nowrap' : undefined,
  };
  const cellStyle: CSSProperties = {
    textAlign: 'right',
    verticalAlign: 'top',
    padding: cellPadding,
  };
  return (
    <View style={{ overflow: 'auto', marginBottom: compact ? 4 : 16 }}>
      <table
        style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}
      >
        <thead>
          <tr style={{ color: theme.pageTextLight }}>
            {!namesAbove && (
              <th
                scope="col"
                style={{
                  ...headerStyle,
                  textAlign: 'left',
                  // On the card, the line names take the spare width so the
                  // number columns sit together on the right.
                  width: compact ? '100%' : undefined,
                }}
              >
                <Trans>Line</Trans>
              </th>
            )}
            {showsTargets && (
              <th scope="col" style={headerStyle}>
                <Trans>Next target</Trans>
              </th>
            )}
            <th
              scope="col"
              style={{ ...headerStyle, paddingLeft: endingBalanceGap }}
            >
              <Trans>Ending Balance</Trans>
            </th>
            {!compact && (
              <th scope="col" style={{ ...headerStyle, paddingLeft: 16 }}>
                <Trans>Lowest visible point</Trans>
              </th>
            )}
          </tr>
        </thead>
        {lines.map((line, index) => (
          <tbody key={line.id}>
            {namesAbove && (
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={numberColumnCount}
                  style={{
                    textAlign: 'left',
                    fontWeight: 400,
                    padding: index === 0 ? '0 0 2px' : '8px 0 2px',
                  }}
                >
                  <ForecastSeriesKey index={index} name={line.name} />
                </th>
              </tr>
            )}
            <tr>
              {!namesAbove && (
                <th
                  scope="row"
                  style={{
                    textAlign: 'left',
                    verticalAlign: 'top',
                    fontWeight: 400,
                    padding: compact ? '2px 12px 2px 0' : '4px 12px 4px 0',
                  }}
                >
                  <ForecastSeriesKey index={index} name={line.name} />
                </th>
              )}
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
                  style={cellStyle}
                >
                  {!line.nextTarget ? (
                    <span style={{ color: theme.pageTextLight }}>
                      <Trans>None</Trans>
                    </span>
                  ) : (
                    <>
                      <Amount
                        amount={line.nextTarget.amount}
                        activationFilters={activationFilters}
                      />
                      {!compact && (
                        <>
                          {' '}
                          <span style={{ color: theme.pageTextLight }}>
                            (
                            {monthUtils.format(
                              line.nextTarget.date,
                              dateFormat,
                            )}
                            )
                          </span>
                        </>
                      )}
                      {line.nextTarget.forecastBalance !== undefined && (
                        <TargetDifference
                          difference={
                            line.nextTarget.forecastBalance -
                            line.nextTarget.amount
                          }
                          compact={compact}
                          activationFilters={activationFilters}
                        />
                      )}
                    </>
                  )}
                </td>
              )}
              <td style={{ ...cellStyle, paddingLeft: endingBalanceGap }}>
                {line.endingPoint ? (
                  <>
                    <Amount
                      amount={line.endingPoint.balance}
                      activationFilters={activationFilters}
                    />
                    {line.endingTarget !== undefined && (
                      <TargetDifference
                        difference={
                          line.endingPoint.balance - line.endingTarget
                        }
                        compact={compact}
                        activationFilters={activationFilters}
                      />
                    )}
                  </>
                ) : (
                  <Trans>No data</Trans>
                )}
              </td>
              {!compact && (
                <td style={{ ...cellStyle, paddingLeft: 16 }}>
                  {line.lowestPoint ? (
                    <>
                      <Amount amount={line.lowestPoint.balance} />{' '}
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
          </tbody>
        ))}
      </table>
    </View>
  );
}

type ActivationFilters = ComponentProps<
  typeof PrivacyFilter
>['activationFilters'];

/** Forecast minus target, on a line of its own under the amount. */
function TargetDifference({
  difference,
  compact,
  activationFilters,
}: {
  difference: number;
  compact: boolean;
  activationFilters: ActivationFilters;
}) {
  const format = useFormat();
  return (
    <div style={{ color: differenceColor(difference) }}>
      {compact ? (
        <FinancialText style={{ whiteSpace: 'nowrap' }}>
          <PrivacyFilter activationFilters={activationFilters}>
            {format(difference, 'financial-with-sign')}
          </PrivacyFilter>
        </FinancialText>
      ) : difference < 0 ? (
        <Trans>
          short by <Amount amount={-difference} />
        </Trans>
      ) : (
        <Trans>
          ahead by <Amount amount={difference} />
        </Trans>
      )}
    </div>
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
    <FinancialText style={{ whiteSpace: 'nowrap' }}>
      <PrivacyFilter activationFilters={activationFilters}>
        {format(amount, 'financial')}
      </PrivacyFilter>
    </FinancialText>
  );
}
