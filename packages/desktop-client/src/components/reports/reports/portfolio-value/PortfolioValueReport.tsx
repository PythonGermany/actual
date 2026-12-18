import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Paragraph } from '@actual-app/components/paragraph';
import { Select } from '@actual-app/components/select';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity, TimeFrame } from '@actual-app/core/types/models';

import { EditablePageHeaderTitle } from '#components/EditablePageHeaderTitle';
import { FinancialText } from '#components/FinancialText';
import { MobileBackButton } from '#components/mobile/MobileBackButton';
import { MobilePageHeader, Page, PageHeader } from '#components/Page';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { AccountSelector } from '#components/reports/AccountSelector';
import { Change } from '#components/reports/Change';
import { Header } from '#components/reports/Header';
import { LoadingIndicator } from '#components/reports/LoadingIndicator';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';
import { useUpdateDashboardWidgetMutation } from '#reports/mutations';

import { PortfolioGainStatus } from './PortfolioGainStatus';
import { granularityOf } from './portfoliovalue';
import type { Granularity } from './portfoliovalue';
import { parseNum } from './portfoliovalue-prices';
import type { PositionType } from './portfoliovalue-prices';
import { PortfolioValueConfiguration } from './PortfolioValueConfiguration';
import type { PortfolioValueConfig } from './PortfolioValueConfiguration';
import { DEFAULT_PORTFOLIO_VALUE_META } from './portfoliovalueDefaults';
import { formatPercent } from './portfoliovalueFormat';
import { describeGainSync, syncPortfolioGain } from './portfoliovalueGainSync';
import type { GainScope } from './portfoliovalueGainSync';
import { PortfolioValueGraph } from './PortfolioValueGraph';
import { PortfolioValuePositionsTable } from './PortfolioValuePositionsTable';
import type { PortfolioValueWidget } from './portfoliovalueTypes';
import { useFundNames } from './useFundNames';
import { portfolioTimeRange, usePortfolioData } from './usePortfolioData';

const EMPTY_ACCOUNTS: AccountEntity[] = [];

/** A results block, matching the panels of the German Capital Tax report. */
const PANEL_STYLE = {
  backgroundColor: theme.tableBackground,
  padding: 20,
  flexShrink: 0,
  gap: 15,
} as const;

const SECTION_HEADING = { ...styles.mediumText, fontWeight: 600 } as const;

type PortfolioValueReportProps = {
  /** The dashboard widget being edited; undefined when opened without one. */
  widget: PortfolioValueWidget | undefined;
};

/**
 * The full-screen report. Mounted once the widget has loaded (keyed by its id),
 * so the editable settings start from the saved meta without an init effect.
 */
export function PortfolioValueReport({ widget }: PortfolioValueReportProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const format = useFormat();
  const locale = useLocale();
  const navigate = useNavigate();
  const { isNarrowWidth } = useResponsive();
  const allAccounts = useAccounts().data ?? EMPTY_ACCOUNTS;
  const fundName = useFundNames();
  const [_firstDayOfWeekIdx] = useSyncedPref('firstDayOfWeekIdx');
  const firstDayOfWeekIdx = _firstDayOfWeekIdx || '0';

  const [config, setConfig] = useState<PortfolioValueConfig>(() => {
    // Opened without a widget, the report starts like a new widget.
    const meta: PortfolioValueWidget['meta'] = widget
      ? widget.meta
      : DEFAULT_PORTFOLIO_VALUE_META;
    return {
      accounts: meta?.accounts ?? [],
      tradePattern: meta?.tradePattern,
      priceLookupUrl: meta?.priceLookupUrl,
      stockLookupUrl: meta?.stockLookupUrl,
      livePrices: meta?.livePrices,
      history: meta?.history,
      gainAccount: meta?.gainAccount,
      gainTag: meta?.gainTag,
    };
  });
  const [prices, setPrices] = useState<Record<string, number>>(
    () => widget?.meta?.prices ?? {},
  );
  const [positionTypes, setPositionTypes] = useState<
    Record<string, PositionType>
  >(() => widget?.meta?.positionTypes ?? {});
  const [range, setRange] = useState(() => {
    const [start, end, mode] = portfolioTimeRange(widget?.meta?.timeFrame);
    return { start, end, mode };
  });
  const [interval, setChartInterval] = useState<Granularity>(() =>
    granularityOf(widget?.meta?.interval),
  );

  const [earliestTransaction, setEarliestTransaction] = useState('');
  const [latestTransaction, setLatestTransaction] = useState('');
  useEffect(() => {
    async function run() {
      const earliest = await send('get-earliest-transaction');
      const latest = await send('get-latest-transaction');
      setEarliestTransaction(
        earliest ? earliest.date : monthUtils.currentDay(),
      );
      setLatestTransaction(latest ? latest.date : monthUtils.currentDay());
    }
    void run();
  }, []);

  const { trades, data, live, history } = usePortfolioData(
    { ...config, prices },
    range.start,
    range.end,
    interval,
  );

  // The month selects offer at least a year back, like the net worth report.
  const currentMonth = monthUtils.currentMonth();
  const earliestMonth = earliestTransaction
    ? monthUtils.monthFromDate(earliestTransaction)
    : currentMonth;
  const firstMonth =
    earliestMonth < monthUtils.subMonths(currentMonth, 12)
      ? earliestMonth
      : monthUtils.subMonths(currentMonth, 12);
  const allMonths = monthUtils
    .rangeInclusive(firstMonth, currentMonth)
    .map(month => ({
      name: month,
      pretty: monthUtils.format(month, 'MMMM yyyy', locale),
    }))
    .reverse();

  const onPriceChange = (isin: string, value: string) => {
    const price = parseNum(value);
    setPrices(prev => {
      const next = { ...prev };
      if (price !== null && price > 0) {
        next[isin] = price;
      } else {
        delete next[isin];
      }
      return next;
    });
  };

  const updateDashboardWidgetMutation = useUpdateDashboardWidgetMutation();
  const [gainRefreshKey, setGainRefreshKey] = useState(0);
  const [isUpdatingPastGain, setIsUpdatingPastGain] = useState(false);

  // Today's gain adjustment on every save; all days only on request.
  const onSaveWidget = (scope: GainScope = 'today') => {
    if (!widget) {
      throw new Error('No widget that could be saved.');
    }
    const timeFrame: TimeFrame = range;
    const meta = {
      ...(widget.meta ?? {}),
      ...config,
      prices,
      positionTypes,
      timeFrame,
      interval,
    };
    if (scope === 'all') {
      setIsUpdatingPastGain(true);
    }
    updateDashboardWidgetMutation.mutate(
      { widget: { id: widget.id, meta } },
      {
        onSuccess: async () => {
          const outcome = await syncPortfolioGain(widget.id, meta, {
            force: true,
            scope,
          });
          setIsUpdatingPastGain(false);
          setGainRefreshKey(key => key + 1);
          const gainMessage = describeGainSync(outcome, t);
          dispatch(
            addNotification({
              notification: {
                type:
                  outcome.status === 'skipped' ||
                  (outcome.status === 'synced' && outcome.outdatedDays > 0)
                    ? 'warning'
                    : 'message',
                message: gainMessage
                  ? `${t('Dashboard widget successfully saved.')} ${gainMessage}`
                  : t('Dashboard widget successfully saved.'),
              },
            }),
          );
        },
        onError: () => setIsUpdatingPastGain(false),
      },
    );
  };

  const title = widget?.meta?.name || t('Portfolio Value');
  const onSaveWidgetName = (newName: string) => {
    if (!widget) {
      throw new Error('No widget that could be saved.');
    }
    updateDashboardWidgetMutation.mutate({
      widget: {
        id: widget.id,
        meta: { ...(widget.meta ?? {}), name: newName || t('Portfolio Value') },
      },
    });
  };

  const accountsSelected = (config.accounts?.length ?? 0) > 0;
  const firstPosition = data?.positions[0];
  const sampleFirstTrade = trades?.trades.find(
    trade => trade.isin === firstPosition?.isin,
  )?.date;
  const isToday = data?.end === monthUtils.currentDay();
  const money = (value: number) => (
    <PrivacyFilter>
      <FinancialText>{format(value, 'financial')}</FinancialText>
    </PrivacyFilter>
  );

  return (
    <Page
      header={
        isNarrowWidth ? (
          <MobilePageHeader
            title={title}
            leftContent={
              <MobileBackButton onPress={() => navigate('/reports')} />
            }
          />
        ) : (
          <PageHeader
            title={
              widget ? (
                <EditablePageHeaderTitle
                  title={title}
                  onSave={onSaveWidgetName}
                />
              ) : (
                title
              )
            }
          />
        )
      }
      padding={0}
    >
      <Header
        allMonths={allMonths}
        start={range.start}
        end={range.end}
        mode={range.mode}
        earliestTransaction={earliestTransaction}
        latestTransaction={latestTransaction}
        firstDayOfWeekIdx={firstDayOfWeekIdx}
        granularities={['month', 'day']}
        onChangeDates={(start, end, mode) => setRange({ start, end, mode })}
        inlineContent={
          <Select
            options={[
              ['daily', t('Daily')],
              ['weekly', t('Weekly')],
              ['monthly', t('Monthly')],
            ]}
            value={interval}
            onChange={setChartInterval}
          />
        }
      >
        {widget && (
          <Button variant="primary" onPress={() => onSaveWidget()}>
            <Trans>Save widget</Trans>
          </Button>
        )}
      </Header>

      <View
        style={{
          flexDirection: 'row',
          flex: 1,
          minHeight: 0,
          paddingLeft: isNarrowWidth ? 0 : 20,
        }}
      >
        {!isNarrowWidth && (
          <View
            style={{
              minWidth: 225,
              maxWidth: 250,
              paddingTop: 10,
              paddingRight: 10,
              flexShrink: 0,
              overflowY: 'auto',
            }}
          >
            <Text>
              <strong>
                <Trans>Depot accounts</Trans>
              </strong>
            </Text>
            <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
              <Trans>Tick the accounts that hold your ETFs and stocks.</Trans>
            </Text>
            <View style={{ marginTop: 10, minHeight: 200, flexGrow: 1 }}>
              <AccountSelector
                accounts={allAccounts.filter(a => !a.tombstone)}
                selectedAccountIds={config.accounts ?? []}
                setSelectedAccountIds={ids =>
                  setConfig(prev => ({ ...prev, accounts: ids }))
                }
              />
            </View>
          </View>
        )}

        <View
          style={{
            flex: 1,
            overflowY: 'auto',
            paddingLeft: 10,
            paddingRight: isNarrowWidth ? 10 : 20,
            paddingTop: 10,
            paddingBottom: 20,
            gap: 10,
          }}
        >
          {!accountsSelected ? (
            <View style={PANEL_STYLE}>
              <Text style={{ color: theme.pageTextSubdued }}>
                {isNarrowWidth ? (
                  <Trans>
                    Select the depot accounts on the Depots tab below to see
                    your portfolio.
                  </Trans>
                ) : (
                  <Trans>
                    Select the depot accounts in the sidebar to see your
                    portfolio.
                  </Trans>
                )}
              </Text>
            </View>
          ) : trades?.patternError ? (
            <View style={PANEL_STYLE}>
              <Text style={{ color: theme.errorText }}>
                {t('Invalid trade note pattern: {{error}}', {
                  error: trades.patternError,
                })}
              </Text>
            </View>
          ) : !data ? (
            <LoadingIndicator />
          ) : (
            <>
              <View style={PANEL_STYLE}>
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 30,
                  }}
                >
                  <Stat label={<Trans>Value</Trans>}>
                    <View style={{ ...styles.largeText, fontWeight: 400 }}>
                      {money(data.summary.value)}
                    </View>
                  </Stat>
                  <Stat label={<Trans>Invested</Trans>}>
                    <View style={styles.mediumText}>
                      {money(data.summary.invested)}
                    </View>
                  </Stat>
                  <Stat label={<Trans>Gain</Trans>}>
                    <View>
                      <PrivacyFilter>
                        <Change
                          amount={data.summary.gain}
                          style={styles.mediumText}
                        />
                      </PrivacyFilter>
                    </View>
                    {data.summary.gainPct !== null && (
                      <Text style={{ color: theme.pageTextSubdued }}>
                        {formatPercent(data.summary.gainPct)}
                      </Text>
                    )}
                  </Stat>
                  <Stat label={<Trans>Value change in range</Trans>}>
                    <View>
                      <PrivacyFilter>
                        <Change
                          amount={data.summary.valueChange}
                          style={styles.mediumText}
                        />
                      </PrivacyFilter>
                    </View>
                  </Stat>
                  <Stat label={<Trans>Gain change in range</Trans>}>
                    <View>
                      <PrivacyFilter>
                        <Change
                          amount={data.summary.gainChange}
                          style={styles.mediumText}
                        />
                      </PrivacyFilter>
                    </View>
                  </Stat>
                </View>
                <PortfolioValueGraph
                  points={data.points}
                  granularity={data.granularity}
                  showTooltip={!isNarrowWidth}
                  style={{ height: 300 }}
                />
              </View>

              <View style={PANEL_STYLE}>
                <Text style={SECTION_HEADING}>
                  <Trans>Positions</Trans>
                </Text>
                {data.positions.length === 0 ? (
                  <Text style={{ color: theme.pageTextSubdued }}>
                    {config.tradePattern ? (
                      <Trans>
                        No open positions. Depot notes must match the trade note
                        pattern.
                      </Trans>
                    ) : (
                      <Trans>
                        No open positions. Depot notes must look like "10x
                        #ISIN".
                      </Trans>
                    )}
                  </Text>
                ) : (
                  <PortfolioValuePositionsTable
                    positions={data.positions}
                    fundName={fundName}
                    priceLookupUrl={config.priceLookupUrl}
                    stockLookupUrl={config.stockLookupUrl}
                    positionTypes={positionTypes}
                    onPositionTypeChange={(isin, type) =>
                      setPositionTypes(prev => ({ ...prev, [isin]: type }))
                    }
                    typedPrices={prices}
                    live={live}
                    history={history}
                    isToday={isToday}
                    onPriceChange={onPriceChange}
                  />
                )}
              </View>

              {trades && trades.warnings.length > 0 && (
                <View style={PANEL_STYLE}>
                  <Text style={SECTION_HEADING}>
                    <Trans>Warnings</Trans>
                  </Text>
                  {trades.warnings.map((warning, i) => (
                    <Text
                      key={i}
                      style={{ color: theme.warningText, fontSize: 13 }}
                    >
                      {warning}
                    </Text>
                  ))}
                </View>
              )}
            </>
          )}

          <View style={{ padding: '10px 0', flexShrink: 0 }}>
            <Text style={SECTION_HEADING}>
              <Trans>Configuration</Trans>
            </Text>
          </View>
          <PortfolioValueConfiguration
            accounts={allAccounts}
            config={config}
            showAccounts={isNarrowWidth}
            onChange={patch => setConfig(prev => ({ ...prev, ...patch }))}
            sample={
              firstPosition && sampleFirstTrade
                ? { isin: firstPosition.isin, firstTrade: sampleFirstTrade }
                : undefined
            }
            gainStatus={
              widget && (
                <PortfolioGainStatus
                  widgetId={widget.id}
                  settings={config}
                  refreshKey={gainRefreshKey}
                  isUpdating={isUpdatingPastGain}
                  onUpdatePast={() => onSaveWidget('all')}
                />
              )
            }
          />

          <View style={{ marginTop: 20, userSelect: 'none', flexShrink: 0 }}>
            <Paragraph>
              <strong>
                <Trans>How is the portfolio value calculated?</Trans>
              </strong>
            </Paragraph>
            <Paragraph>
              <Trans>
                Each depot transaction whose note matches the trade note pattern
                is a trade: a positive amount buys shares, a negative one sells
                them. Invested is the sum of the trade amounts of the shares
                still held, so a sale lowers it by the invested value it books
                out of the depot. Value is the shares held times the price on
                that day: the price typed in or fetched today, the last known
                price of the price history before. A position without a price
                counts at its invested value. Gain is value minus invested; it
                does not include gains from past sales.
              </Trans>
            </Paragraph>
          </View>
        </View>
      </View>
    </Page>
  );
}

function Stat({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
        {label}
      </Text>
      {children}
    </View>
  );
}
