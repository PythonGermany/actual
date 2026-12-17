import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Block } from '@actual-app/components/block';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { Change } from '#components/reports/Change';
import { DateRange } from '#components/reports/DateRange';
import { LoadingIndicator } from '#components/reports/LoadingIndicator';
import { ReportCard } from '#components/reports/ReportCard';
import { ReportCardName } from '#components/reports/ReportCardName';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useFormat } from '#hooks/useFormat';

import { granularityOf } from './portfoliovalue';
import { formatPercent } from './portfoliovalueFormat';
import { syncPortfolioGain } from './portfoliovalueGainSync';
import { PortfolioValueGraph } from './PortfolioValueGraph';
import type { PortfolioValueWidget } from './portfoliovalueTypes';
import { portfolioTimeRange, usePortfolioData } from './usePortfolioData';

type PortfolioValueCardProps = {
  widgetId: string;
  isEditing?: boolean;
  meta: PortfolioValueWidget['meta'];
  onMetaChange: (newMeta: PortfolioValueWidget['meta']) => void;
};

/** Dashboard card; renders nothing while the experimental flag is off. */
export function PortfolioValueCard(props: PortfolioValueCardProps) {
  const enabled = useFeatureFlag('portfolioValueReport');
  return enabled ? <PortfolioValueCardInner {...props} /> : null;
}

function PortfolioValueCardInner({
  widgetId,
  isEditing,
  meta,
  onMetaChange,
}: PortfolioValueCardProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const { isNarrowWidth } = useResponsive();
  const [nameMenuOpen, setNameMenuOpen] = useState(false);
  const [isCardHovered, setIsCardHovered] = useState(false);

  const [start, end] = portfolioTimeRange(meta?.timeFrame);
  const { trades, data } = usePortfolioData(
    meta ?? {},
    start,
    end,
    granularityOf(meta?.interval),
  );
  const hasAccounts = (meta?.accounts?.length ?? 0) > 0;
  const summary = data?.summary;

  // Keeps the gain account current; skips settings synced a moment ago.
  useEffect(() => {
    void syncPortfolioGain(widgetId, meta);
  }, [widgetId, meta]);

  return (
    <ReportCard
      widgetId={widgetId}
      isEditing={isEditing}
      disableClick={nameMenuOpen}
      to={`/reports/portfolio-value/${widgetId}`}
      onRename={() => setNameMenuOpen(true)}
    >
      <View
        style={{ flex: 1 }}
        onPointerEnter={() => setIsCardHovered(true)}
        onPointerLeave={() => setIsCardHovered(false)}
      >
        <View style={{ flexDirection: 'row', padding: 20 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <ReportCardName
              name={meta?.name || t('Portfolio Value')}
              isEditing={nameMenuOpen}
              onChange={newName => {
                onMetaChange({ ...meta, name: newName });
                setNameMenuOpen(false);
              }}
              onClose={() => setNameMenuOpen(false)}
            />
            <DateRange start={start} end={end} />
          </View>
          {hasAccounts && summary && (
            <View style={{ textAlign: 'right' }}>
              <Block
                style={{
                  ...styles.mediumText,
                  fontWeight: 500,
                  marginBottom: 5,
                }}
              >
                <PrivacyFilter activationFilters={[!isCardHovered]}>
                  <FinancialText>
                    {format(summary.value, 'financial')}
                  </FinancialText>
                </PrivacyFilter>
              </Block>
              <Block>
                <PrivacyFilter activationFilters={[!isCardHovered]}>
                  <Change amount={summary.gain} />
                </PrivacyFilter>
              </Block>
              {summary.gainPct !== null && (
                <Block>
                  <PrivacyFilter activationFilters={[!isCardHovered]}>
                    <FinancialText
                      as={Block}
                      style={{
                        ...styles.smallText,
                        color: theme.pageTextSubdued,
                      }}
                    >
                      {formatPercent(summary.gainPct)}
                    </FinancialText>
                  </PrivacyFilter>
                </Block>
              )}
            </View>
          )}
        </View>

        {!hasAccounts ? (
          <Text
            style={{ color: theme.pageTextSubdued, padding: '0 20px 20px' }}
          >
            <Trans>Open to choose depot accounts.</Trans>
          </Text>
        ) : trades?.patternError ? (
          <Text style={{ color: theme.errorText, padding: '0 20px 20px' }}>
            <Trans>Invalid trade note pattern. Open to fix it.</Trans>
          </Text>
        ) : data ? (
          <PortfolioValueGraph
            points={data.points}
            granularity={data.granularity}
            compact
            showTooltip={!isEditing && !isNarrowWidth}
            style={{ height: 'auto', flex: 1 }}
          />
        ) : (
          <LoadingIndicator />
        )}
      </View>
    </ReportCard>
  );
}
