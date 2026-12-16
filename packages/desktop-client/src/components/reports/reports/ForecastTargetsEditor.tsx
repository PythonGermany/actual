import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { ForecastTarget } from '@actual-app/core/types/models/forecast';
import * as d from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

import { FinancialText } from '#components/FinancialText';
import { LabeledCheckbox } from '#components/forms/LabeledCheckbox';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { DateSelect } from '#components/select/DateSelect';
import { AmountInput } from '#components/util/AmountInput';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';

import type { ResolvedForecastTarget } from './balanceForecastTargets';

type DueMode = 'end' | 'date';
type BaseMode = 'absolute' | NonNullable<ForecastTarget['base']>;

export function ForecastTargetsEditor({
  lineId,
  targets = [],
  resolvedTargets,
  endingBalance,
  rangeEnd,
  onChange,
}: {
  lineId: string;
  targets: ForecastTarget[] | undefined;
  /** What each target asks for, keyed by target ID. */
  resolvedTargets?: Record<string, ResolvedForecastTarget | undefined>;
  /** The line's forecast at the end of the range, as a starting amount. */
  endingBalance: number | undefined;
  /** Last day of the forecast range, used when switching to a fixed date. */
  rangeEnd: string;
  onChange: (targets: ForecastTarget[] | undefined) => void;
}) {
  const { t } = useTranslation();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  // Relative targets build on the one due before them, not the row above.
  const firstTargetId = [...targets].sort((a, b) =>
    (a.date ?? rangeEnd).localeCompare(b.date ?? rangeEnd),
  )[0]?.id;

  function updateTarget(id: string, changes: Partial<ForecastTarget>) {
    onChange(
      targets.map(target =>
        target.id === id ? { ...target, ...changes } : target,
      ),
    );
  }

  function onBaseChange(target: ForecastTarget, mode: BaseMode) {
    if (mode === (target.base ?? 'absolute')) {
      return;
    }
    if (mode === 'absolute') {
      // Keep the balance the target currently asks for.
      updateTarget(target.id, {
        base: undefined,
        amount: resolvedTargets?.[target.id]?.amount ?? target.amount,
        atLeastPreviousTarget: undefined,
      });
    } else {
      updateTarget(target.id, {
        base: mode,
        amount: target.base === undefined ? 0 : target.amount,
        atLeastPreviousTarget:
          mode === 'previous-balance'
            ? target.atLeastPreviousTarget
            : undefined,
      });
    }
  }

  function onAdd() {
    const hasEndTarget = targets.some(target => target.date === undefined);
    onChange([
      ...targets,
      {
        id: uuidv4(),
        amount: endingBalance ?? 0,
        date: hasEndTarget
          ? d.format(
              d.addMonths(monthUtils.parseDate(monthUtils.currentDay()), 1),
              'yyyy-MM-dd',
            )
          : undefined,
      },
    ]);
  }

  return (
    <View style={{ gap: 6 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span>
          <Trans>Targets</Trans>:
        </span>
        {targets.length === 0 && (
          <span style={{ color: theme.pageTextLight }}>
            <Trans>None</Trans>
          </span>
        )}
        <Button variant="bare" onPress={onAdd}>
          <Trans>Add target</Trans>
        </Button>
      </View>
      {targets.map((target, index) => {
        const amountId = `forecast-target-amount-${lineId}-${target.id}`;
        const dueId = `forecast-target-due-${lineId}-${target.id}`;
        const dueMode: DueMode = target.date === undefined ? 'end' : 'date';
        return (
          <View
            key={target.id}
            role="group"
            aria-label={t('Target {{number}}', { number: index + 1 })}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              paddingLeft: 16,
            }}
          >
            <label htmlFor={amountId}>
              <Trans>Reach</Trans>
            </label>
            <Select<BaseMode>
              value={target.base ?? 'absolute'}
              onChange={mode => onBaseChange(target, mode)}
              options={[
                ['absolute', t('exactly')],
                ['previous-target', t('previous target +')],
                ['previous-balance', t('balance at previous target +')],
              ]}
            />
            <AmountInput
              id={amountId}
              value={target.amount}
              zeroSign="+"
              onUpdate={amount => updateTarget(target.id, { amount })}
              style={{ width: 140 }}
            />
            <label htmlFor={dueId}>
              <Trans>by</Trans>
            </label>
            <Select<DueMode>
              id={dueId}
              value={dueMode}
              onChange={mode =>
                updateTarget(target.id, {
                  date: mode === 'end' ? undefined : rangeEnd,
                })
              }
              options={[
                ['end', t('End of range')],
                ['date', t('Date')],
              ]}
            />
            {target.date !== undefined && (
              <DateSelect
                value={target.date}
                dateFormat={dateFormat}
                inputProps={{
                  'aria-label': t('Target {{number}} date', {
                    number: index + 1,
                  }),
                }}
                containerProps={{ style: { width: 110 } }}
                onSelect={date => updateTarget(target.id, { date })}
              />
            )}
            {target.base === 'previous-balance' &&
              target.id !== firstTargetId && (
                <LabeledCheckbox
                  id={`forecast-target-minimum-${lineId}-${target.id}`}
                  checked={target.atLeastPreviousTarget ?? false}
                  onChange={event =>
                    updateTarget(target.id, {
                      atLeastPreviousTarget: event.target.checked || undefined,
                    })
                  }
                  style={{ flex: 'none' }}
                >
                  <span style={{ marginLeft: 6 }}>
                    <Trans>at least previous target +</Trans>
                  </span>
                </LabeledCheckbox>
              )}
            {target.base !== undefined && (
              <ResolvedHint
                resolved={resolvedTargets?.[target.id]}
                isFirst={target.id === firstTargetId}
              />
            )}
            <Button
              variant="bare"
              aria-label={t('Remove target {{number}}', { number: index + 1 })}
              onPress={() => {
                const remaining = targets.filter(item => item.id !== target.id);
                onChange(remaining.length ? remaining : undefined);
              }}
            >
              <Trans>Remove</Trans>
            </Button>
          </View>
        );
      })}
    </View>
  );
}

function ResolvedHint({
  resolved,
  isFirst,
}: {
  resolved: ResolvedForecastTarget | undefined;
  isFirst: boolean;
}) {
  const amount = resolved?.amount;
  if (amount === undefined) {
    return (
      <span style={{ color: theme.warningText }}>
        {isFirst ? (
          <Trans>Today's balance is outside the date range</Trans>
        ) : (
          <Trans>The previous target is outside the date range</Trans>
        )}
      </span>
    );
  }
  return (
    <span style={{ color: theme.pageTextLight }}>
      {isFirst ? (
        <Trans>
          = <ResolvedAmount amount={amount} /> from today's balance
        </Trans>
      ) : resolved?.usesMinimum ? (
        <Trans>
          = <ResolvedAmount amount={amount} /> (minimum, the balance there is
          lower)
        </Trans>
      ) : (
        <Trans>
          = <ResolvedAmount amount={amount} />
        </Trans>
      )}
    </span>
  );
}

function ResolvedAmount({ amount }: { amount: number }) {
  const format = useFormat();
  return (
    <FinancialText>
      <PrivacyFilter>{format(amount, 'financial')}</PrivacyFilter>
    </FinancialText>
  );
}
