import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Select } from '@actual-app/components/select';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { integerToAmount } from '@actual-app/core/shared/util';
import type { ForecastTarget } from '@actual-app/core/types/models/forecast';
import * as d from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

import { FinancialText } from '#components/FinancialText';
import type { FormulaFunctionScope } from '#components/formula/formulaCatalog';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { FormulaActionEditor } from '#components/rules/FormulaActionEditor';
import { DateSelect } from '#components/select/DateSelect';
import { AmountInput } from '#components/util/AmountInput';
import { REDACTED_INPUT_CLASS } from '#components/util/FinancialInput';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useFormat } from '#hooks/useFormat';
import { usePrivacyMode } from '#hooks/usePrivacyMode';

import type { ResolvedForecastTarget } from './balanceForecastTargets';

type DueMode = 'end' | 'date';

// Every function that works without a formula card's named queries.
const TARGET_FUNCTION_SCOPE: FormulaFunctionScope = {
  functionModes: ['transaction', 'query'],
  excludedFunctions: [
    'QUERY',
    'QUERY_COUNT',
    'QUERY_EXTRACT_CATEGORIES',
    'QUERY_EXTRACT_TIMEFRAME_START',
    'QUERY_EXTRACT_TIMEFRAME_END',
  ],
};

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
  const formulaMode = useFeatureFlag('formulaMode');
  const privacyMode = usePrivacyMode();
  // Like PrivacyFilter, redaction is desktop-only for now
  const { isNarrowWidth } = useResponsive();

  function updateTarget(id: string, changes: Partial<ForecastTarget>) {
    onChange(
      targets.map(target =>
        target.id === id ? { ...target, ...changes } : target,
      ),
    );
  }

  function onFormulaToggle(target: ForecastTarget) {
    if (target.formula === undefined) {
      updateTarget(target.id, {
        formula: `=${integerToAmount(target.amount)}`,
      });
    } else {
      // Keep the balance the formula asks for.
      updateTarget(target.id, {
        formula: undefined,
        amount: resolvedTargets?.[target.id]?.amount ?? target.amount,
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
        const hasFormula = target.formula !== undefined;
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
            {hasFormula ? (
              <>
                <span>
                  <Trans>Reach</Trans>
                </span>
                <View style={{ flex: '1 1 220px', minWidth: 180 }}>
                  <FormulaActionEditor
                    value={target.formula ?? ''}
                    onChange={formula => updateTarget(target.id, { formula })}
                    variables={resolvedTargets?.[target.id]?.formulaVariables}
                    functionScope={TARGET_FUNCTION_SCOPE}
                  />
                </View>
              </>
            ) : (
              <>
                <label htmlFor={amountId}>
                  <Trans>Reach</Trans>
                </label>
                <AmountInput
                  id={amountId}
                  value={target.amount}
                  onUpdate={amount => updateTarget(target.id, { amount })}
                  style={{ width: 140 }}
                  inputClassName={
                    privacyMode && !isNarrowWidth
                      ? REDACTED_INPUT_CLASS
                      : undefined
                  }
                />
              </>
            )}
            {(formulaMode || hasFormula) && (
              <Button
                variant="bare"
                style={{
                  padding: 5,
                  backgroundColor: hasFormula
                    ? theme.buttonPrimaryBackground
                    : undefined,
                  height: 24,
                  width: 24,
                }}
                aria-label={
                  hasFormula ? t('Disable formula') : t('Enable formula')
                }
                onPress={() => onFormulaToggle(target)}
              >
                <span
                  style={{
                    fontSize: 14,
                    fontFamily: 'serif',
                    textAlign: 'center',
                  }}
                >
                  ƒ
                </span>
              </Button>
            )}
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
            {hasFormula && (
              <FormulaHint resolved={resolvedTargets?.[target.id]} />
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

function FormulaHint({
  resolved,
}: {
  resolved: ResolvedForecastTarget | undefined;
}) {
  const amount = resolved?.amount;
  const error = resolved?.formulaError;
  if (amount !== undefined) {
    return (
      <span style={{ color: theme.pageTextLight }}>
        <Trans>
          = <ResolvedAmount amount={amount} />
        </Trans>
      </span>
    );
  }
  if (!error || error.type === 'loading') {
    return null;
  }
  return (
    <span style={{ color: theme.warningText }}>
      {error.type === 'outside-range' ? (
        <Trans>The formula uses a balance outside the date range</Trans>
      ) : error.type === 'not-a-number' ? (
        <Trans>The formula must give a number</Trans>
      ) : (
        <Trans>Formula error: {{ detail: error.detail ?? '' }}</Trans>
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
