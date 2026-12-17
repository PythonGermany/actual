import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { useQuery } from '@tanstack/react-query';

import { checkPortfolioGain, describeGainSkip } from './portfoliovalueGainSync';
import type { PortfolioValueSettings } from './portfoliovalueTypes';

const NOTE_STYLE = { fontSize: 12 } as const;

type PortfolioGainStatusProps = {
  widgetId: string;
  /** The edited settings; prices are left out, they only affect today. */
  settings: Pick<
    PortfolioValueSettings,
    'accounts' | 'tradePattern' | 'history' | 'gainAccount' | 'gainTag'
  >;
  /** Changes after every sync, so the check runs again. */
  refreshKey: number;
  isUpdating: boolean;
  onUpdatePast: () => void;
};

/**
 * Whether the past gain adjustments are complete and current, and the button
 * that writes them. Automatic syncs only write today's adjustment.
 */
export function PortfolioGainStatus({
  widgetId,
  settings,
  refreshKey,
  isUpdating,
  onUpdatePast,
}: PortfolioGainStatusProps) {
  const { t } = useTranslation();
  const { accounts, tradePattern, history, gainAccount, gainTag } = settings;
  const { data: check, isFetching } = useQuery({
    queryKey: [
      'portfolio-gain-check',
      widgetId,
      accounts,
      tradePattern,
      history,
      gainAccount,
      gainTag,
      refreshKey,
    ],
    queryFn: () =>
      checkPortfolioGain(widgetId, {
        accounts,
        tradePattern,
        history,
        gainAccount,
        gainTag,
      }),
    enabled: Boolean(gainAccount),
    staleTime: 0,
    gcTime: 0,
  });

  if (!gainAccount || check?.status === 'off') {
    return null;
  }
  if (!check || isFetching) {
    return (
      <Text style={{ ...NOTE_STYLE, color: theme.pageTextSubdued }}>
        <Trans>Checking the past adjustments…</Trans>
      </Text>
    );
  }
  if (check.status === 'skipped') {
    return (
      <Text style={{ ...NOTE_STYLE, color: theme.warningText }}>
        {describeGainSkip(check, t)}
      </Text>
    );
  }

  const { outdatedDays, otherWidgetRows } = check;
  const needsUpdate = check.missingHistory || outdatedDays > 0;
  return (
    <View style={{ gap: 10, alignItems: 'flex-start' }}>
      {check.missingHistory ? (
        <Text style={{ ...NOTE_STYLE, color: theme.warningText }}>
          <Trans>
            The past gain has no adjustments yet. Today's adjustment is only
            written once they exist.
          </Trans>
        </Text>
      ) : outdatedDays > 0 ? (
        <Text style={{ ...NOTE_STYLE, color: theme.warningText }}>
          <Trans count={outdatedDays}>
            The adjustments of {{ count: outdatedDays }} past days are missing
            or outdated. Today's adjustment makes up the difference, so the
            balance still matches today's gain.
          </Trans>
        </Text>
      ) : (
        <Text style={{ ...NOTE_STYLE, color: theme.noticeTextLight }}>
          <Trans>The past adjustments are up to date.</Trans>
        </Text>
      )}
      {otherWidgetRows > 0 && (
        <Text style={{ ...NOTE_STYLE, color: theme.warningText }}>
          <Trans count={otherWidgetRows}>
            This account also holds {{ count: otherWidgetRows }} adjustments of
            another Portfolio Value widget, e.g. the one this widget was copied
            from. Updating the past adjustments books the gain a second time.
          </Trans>
        </Text>
      )}
      <Button isDisabled={!needsUpdate || isUpdating} onPress={onUpdatePast}>
        {isUpdating ? (
          <Trans>Updating past adjustments…</Trans>
        ) : (
          <Trans>Save and update past adjustments</Trans>
        )}
      </Button>
    </View>
  );
}
