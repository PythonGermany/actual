import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { amountToInteger } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  GermanCapitalTaxWidget,
} from '@actual-app/core/types/models';

import { EditablePageHeaderTitle } from '#components/EditablePageHeaderTitle';
import { MobileBackButton } from '#components/mobile/MobileBackButton';
import { MobilePageHeader, Page, PageHeader } from '#components/Page';
import { LoadingIndicator } from '#components/reports/LoadingIndicator';
import { MonteCarloHelpTooltip } from '#components/reports/reports/monte-carlo/MonteCarloHelpTooltip';
import { useReport } from '#components/reports/useReport';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';
import { useUpdateDashboardWidgetMutation } from '#reports/mutations';

import {
  compileNotePatterns,
  DEFAULT_NOTE_PATTERNS,
  DEFAULT_TAX_RATE,
  hasVap,
  parseNum,
  positionTypeOf,
  yearOf,
} from './capitaltax';
import type { PositionType } from './capitaltax';
import { DEFAULT_CAPITAL_TAX_META } from './capitaltax-defaults';
import { summarizePositions } from './capitaltax-positions';
import type { CapitalTaxData } from './capitaltax-positions';
import type { CapitalTaxSellConfig } from './capitaltax-sell';
import { createCapitalTaxSpreadsheet } from './capitaltax-spreadsheet';
import type { CapitalTaxConfig } from './capitaltax-spreadsheet';
import {
  basiszinsOverridesOf,
  readYearlySettings,
  startPricesByYearOf,
  writeYearlySettings,
} from './capitaltax-yearly';
import { CapitalTaxAccountsSidebar } from './CapitalTaxAccountsSidebar';
import { CapitalTaxBookedVapTable } from './CapitalTaxBookedVapTable';
import { CapitalTaxConfiguration } from './CapitalTaxConfiguration';
import { CapitalTaxExplanation } from './CapitalTaxExplanation';
import { CapitalTaxPositionsTable } from './CapitalTaxPositionsTable';
import { CapitalTaxStats } from './CapitalTaxStats';
import { CapitalTaxWarnings } from './CapitalTaxWarnings';
import { useFundNames } from './useFundNames';
import { useLivePrices, useLiveStartPrices } from './useLivePrices';

const EMPTY_ACCOUNTS: AccountEntity[] = [];

type VapBooked = NonNullable<
  NonNullable<GermanCapitalTaxWidget['meta']>['vapBooked']
>;

/** A results block, matching the panels of the Monte Carlo report. */
const PANEL_STYLE = {
  backgroundColor: theme.tableBackground,
  padding: 20,
  flexShrink: 0,
  gap: 15,
} as const;

type GermanCapitalTaxReportProps = {
  /** The dashboard widget being edited; undefined when opened without one. */
  widget: GermanCapitalTaxWidget | undefined;
};

/**
 * The full-screen report. Mounted once the widget has loaded (keyed by its id),
 * so the editable config starts from the saved meta without an init effect.
 */
export function GermanCapitalTaxReport({
  widget,
}: GermanCapitalTaxReportProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const format = useFormat();
  const navigate = useNavigate();
  const { isNarrowWidth } = useResponsive();
  const allAccounts = useAccounts().data ?? EMPTY_ACCOUNTS;
  const fundName = useFundNames();

  // The tax year the page edits; per-year settings are read and saved for it.
  const [taxYear] = useState(() => yearOf(monthUtils.currentDay()));
  const [config, setConfig] = useState<CapitalTaxConfig>(() => {
    // Opened without a widget, the report starts like a new widget.
    const meta: GermanCapitalTaxWidget['meta'] = widget
      ? widget.meta
      : DEFAULT_CAPITAL_TAX_META;
    const yearly = readYearlySettings(meta, taxYear);
    return {
      accounts: meta?.accounts ?? [],
      freibetrag: yearly.freibetrag,
      taxRate: meta?.taxRate ?? DEFAULT_TAX_RATE,
      basiszinsOverride: yearly.basiszinsOverride,
      tradePattern: meta?.tradePattern,
      ignorePattern: meta?.ignorePattern,
      priceLookupUrl: meta?.priceLookupUrl,
      stockPriceLookupUrl: meta?.stockPriceLookupUrl,
      livePrices: meta?.livePrices,
    };
  });
  const [prices, setPrices] = useState<Record<string, number>>(
    () => widget?.meta?.prices ?? {},
  );
  const [startPrices, setStartPrices] = useState<Record<string, number>>(
    () => readYearlySettings(widget?.meta ?? null, taxYear).startPrices,
  );
  const [vapBooked, setVapBooked] = useState<VapBooked>(
    () => widget?.meta?.vapBooked ?? {},
  );
  const [positionTypes, setPositionTypes] = useState<
    Record<string, PositionType>
  >(() => widget?.meta?.positionTypes ?? {});
  const [sell, setSell] = useState<CapitalTaxSellConfig>(
    () => widget?.meta?.sell ?? {},
  );
  // Bumped after a sale is booked so the transactions are queried again.
  const [reloadKey, setReloadKey] = useState(0);

  // The saved overrides of all years, with the one being edited for this year.
  const basiszinsOverrides = useMemo(() => {
    const overrides = basiszinsOverridesOf(widget?.meta ?? null);
    if (config.basiszinsOverride === null) {
      delete overrides[taxYear];
    } else {
      overrides[taxYear] = config.basiszinsOverride;
    }
    return overrides;
  }, [config.basiszinsOverride, widget?.meta, taxYear]);

  // useReport resets to null on every input change. Keep showing the last
  // result meanwhile, so the table doesn't unmount (collapsing expanded lots
  // and jumping the scroll position) each time a price is edited.
  const [data, setData] = useState<CapitalTaxData | null>(null);
  const heldIsins = [...new Set(data?.positions.map(p => p.isin) ?? [])];
  // Start prices only matter for positions with a Vorabpauschale.
  const vapIsins = heldIsins.filter(isin =>
    hasVap(positionTypeOf(isin, positionTypes)),
  );
  const live = useLivePrices(heldIsins, config.livePrices);
  const liveStart = useLiveStartPrices(vapIsins, config.livePrices, taxYear);

  const getData = useMemo(() => {
    const {
      basiszinsOverride: _edited,
      priceLookupUrl: _lookup,
      stockPriceLookupUrl: _stockLookup,
      livePrices: _live,
      ...rest
    } = config;
    return createCapitalTaxSpreadsheet({
      reloadKey,
      ...rest,
      // A typed price overrides the live one.
      prices: { ...live.prices, ...prices },
      startPrices: { ...liveStart.prices, ...startPrices },
      basiszinsOverrides,
      vapBooked,
      startPricesByYear: startPricesByYearOf(widget?.meta ?? null),
      positionTypes,
    });
  }, [
    positionTypes,
    config,
    prices,
    live.prices,
    startPrices,
    liveStart.prices,
    vapBooked,
    widget?.meta,
    basiszinsOverrides,
    reloadKey,
  ]);
  const freshData = useReport<CapitalTaxData>('capital_tax', getData);
  if (freshData !== null && freshData !== data) {
    setData(freshData);
  }

  const { mutate: updateWidget } = useUpdateDashboardWidgetMutation();

  function onSaveWidget() {
    // The save button only renders when a widget exists
    if (!widget) {
      return;
    }
    updateWidget(
      {
        widget: {
          id: widget.id,
          meta: {
            ...(widget.meta ?? {}),
            accounts: config.accounts,
            taxRate: config.taxRate,
            tradePattern: config.tradePattern,
            ignorePattern: config.ignorePattern,
            priceLookupUrl: config.priceLookupUrl,
            stockPriceLookupUrl: config.stockPriceLookupUrl,
            livePrices: config.livePrices,
            vapBooked,
            sell,
            prices,
            positionTypes,
            ...writeYearlySettings(widget.meta, taxYear, {
              freibetrag: config.freibetrag,
              startPrices,
              basiszinsOverride: config.basiszinsOverride,
            }),
          },
        },
      },
      {
        onSuccess: () => {
          dispatch(
            addNotification({
              notification: {
                type: 'message',
                message: t('Dashboard widget successfully saved.'),
              },
            }),
          );
        },
      },
    );
  }

  // A booked sale is permanent, so the Freibetrag it used is saved right away
  // (only that field; other unsaved edits still wait for "Save widget").
  const onSold = (freibetrag: number) => {
    setReloadKey(key => key + 1);
    if (freibetrag === config.freibetrag) {
      return;
    }
    setConfig(prev => ({ ...prev, freibetrag }));
    if (widget) {
      updateWidget({
        widget: {
          id: widget.id,
          meta: {
            ...(widget.meta ?? {}),
            freibetrag,
            freibetragYear: taxYear,
          },
        },
      });
    }
  };

  const title = widget?.meta?.name || t('German Capital Tax');
  const onSaveWidgetName = (newName: string) => {
    // The editable title only renders when a widget exists
    if (!widget) {
      return;
    }
    updateWidget({
      widget: {
        id: widget.id,
        meta: {
          ...(widget.meta ?? {}),
          name: newName || t('German Capital Tax'),
        },
      },
    });
  };

  const money = (value: number) => format(amountToInteger(value), 'financial');
  const accountName = (id: string) =>
    allAccounts.find(a => a.id === id)?.name ?? id;
  const usesDefaultPatterns = !config.tradePattern;
  // The positions only render once the pattern compiled, so the fallback is never used.
  const compiledPatterns = compileNotePatterns({
    trade: config.tradePattern,
    ignore: config.ignorePattern,
  });
  const tradePatterns =
    'patterns' in compiledPatterns
      ? compiledPatterns.patterns
      : DEFAULT_NOTE_PATTERNS;

  // Prices per ISIN; an empty or invalid input removes the entry.
  const updatePrice =
    (setter: typeof setPrices) => (isin: string, input: string) => {
      const value = parseNum(input);
      setter(prev => {
        const next = { ...prev };
        if (value === null || value <= 0) {
          delete next[isin];
        } else {
          next[isin] = value;
        }
        return next;
      });
    };
  const onPriceChange = updatePrice(setPrices);
  const onPositionTypeChange = (isin: string, type: PositionType) =>
    setPositionTypes(prev => ({ ...prev, [isin]: type }));
  const onStartPriceChange = updatePrice(setStartPrices);

  // Booked Vorabpauschale; an empty or invalid input removes the entry, 0 is kept.
  const onBookedChange = (
    depotId: string,
    bookedYear: number,
    isin: string,
    input: string,
  ) => {
    const value = parseNum(input);
    setVapBooked(prev => {
      const year = String(bookedYear);
      const byYear = { ...prev[depotId] };
      const byIsin = { ...byYear[year] };
      if (value === null || value < 0) {
        delete byIsin[isin];
      } else {
        byIsin[isin] = value;
      }
      byYear[year] = byIsin;
      return { ...prev, [depotId]: byYear };
    });
  };

  const sectionHeading = { ...styles.mediumText, fontWeight: 600 } as const;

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
      {/* Sidebar + main area, laid out like the custom report. */}
      <View
        style={{
          flexDirection: 'row',
          flex: 1,
          minHeight: 0,
          paddingLeft: isNarrowWidth ? 0 : 20,
        }}
      >
        {!isNarrowWidth && (
          <CapitalTaxAccountsSidebar
            accounts={allAccounts}
            selectedAccountIds={config.accounts}
            onChange={ids => setConfig(prev => ({ ...prev, accounts: ids }))}
          />
        )}
        <View
          style={{
            flex: 1,
            overflowY: 'auto',
            paddingLeft: 10,
            paddingRight: isNarrowWidth ? 10 : 20,
            paddingBottom: 20,
            gap: 10,
          }}
        >
          {/* Configuration */}
          <View style={{ flexShrink: 0 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 0',
              }}
            >
              <Text style={sectionHeading}>
                <Trans>Configuration</Trans>
              </Text>
              {widget && (
                <Button variant="primary" onPress={onSaveWidget}>
                  <Trans>Save widget</Trans>
                </Button>
              )}
            </View>
            <CapitalTaxConfiguration
              accounts={allAccounts}
              config={config}
              taxYear={taxYear}
              showAccounts={isNarrowWidth}
              onConfigChange={patch =>
                setConfig(prev => ({ ...prev, ...patch }))
              }
              sell={sell}
              onSellChange={patch => setSell(prev => ({ ...prev, ...patch }))}
              sampleIsin={data?.positions[0]?.isin}
            />
          </View>

          {/* Results */}
          <View style={{ padding: '10px 0', flexShrink: 0 }}>
            <Text style={sectionHeading}>
              <Trans>Results</Trans>
            </Text>
          </View>

          {!data ? (
            <LoadingIndicator />
          ) : data.patternError || config.accounts.length === 0 ? (
            <View style={PANEL_STYLE}>
              {data.patternError ? (
                <Text style={{ color: theme.errorText }}>
                  {t('Invalid note pattern: {{error}}', {
                    error: data.patternError,
                  })}
                </Text>
              ) : (
                <Text style={{ color: theme.pageTextSubdued }}>
                  {isNarrowWidth ? (
                    <Trans>
                      Select the depot accounts on the Depots & tax tab to see
                      your positions.
                    </Trans>
                  ) : (
                    <Trans>
                      Select the depot accounts in the sidebar to see your
                      positions.
                    </Trans>
                  )}
                </Text>
              )}
            </View>
          ) : (
            <>
              {data.missing.length + data.warnings.length > 0 && (
                <View style={PANEL_STYLE}>
                  <Text style={sectionHeading}>
                    <Trans>Warnings</Trans>
                  </Text>
                  <CapitalTaxWarnings
                    data={data}
                    depotName={accountName}
                    fundName={fundName}
                  />
                </View>
              )}

              <CapitalTaxStats
                summary={summarizePositions(data.positions)}
                vapYear={data.vapYear}
                freibetrag={config.freibetrag}
                warningCount={data.missing.length + data.warnings.length}
                money={money}
              />

              <View style={PANEL_STYLE}>
                <Text style={sectionHeading}>
                  <Trans>Positions</Trans>
                </Text>
                {data.positions.length === 0 ? (
                  <Text style={{ color: theme.pageTextSubdued }}>
                    {usesDefaultPatterns ? (
                      <Trans>
                        No open positions. Depot notes must look like "10x
                        #ISIN".
                      </Trans>
                    ) : (
                      <Trans>
                        No open positions. Depot notes must match the trade note
                        pattern.
                      </Trans>
                    )}
                  </Text>
                ) : (
                  <CapitalTaxPositionsTable
                    positions={data.positions}
                    fundName={fundName}
                    depotName={id =>
                      config.accounts.length > 1 ? accountName(id) : null
                    }
                    money={money}
                    onPriceChange={onPriceChange}
                    onStartPriceChange={onStartPriceChange}
                    onPositionTypeChange={onPositionTypeChange}
                    lookupUrls={config}
                    typedPrices={prices}
                    live={live}
                    typedStartPrices={startPrices}
                    liveStart={liveStart}
                    taxYear={data.vapYear.taxYear}
                    sell={sell}
                    patterns={tradePatterns}
                    accountName={accountName}
                    onSold={onSold}
                    freibetrag={config.freibetrag}
                    taxRate={config.taxRate}
                  />
                )}
              </View>

              {data.positions.some(p => p.vapYears.length > 0) && (
                <View style={PANEL_STYLE}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Text style={sectionHeading}>
                      <Trans>Booked Vorabpauschale</Trans>
                    </Text>
                    <MonteCarloHelpTooltip>
                      {t(
                        "Enter the Vorabpauschale from your bank's January statement for each fund, or 0 if none was charged. Use the gross amount, before the 30% Teilfreistellung, not the taxable amount below it. It lowers the taxable gain when you sell. The grey value is an upper bound from the start-of-year price saved for that year.",
                      )}
                    </MonteCarloHelpTooltip>
                  </View>
                  <CapitalTaxBookedVapTable
                    positions={data.positions}
                    fundName={fundName}
                    depotName={id =>
                      config.accounts.length > 1 ? accountName(id) : null
                    }
                    money={money}
                    lookupUrls={config}
                    onBookedChange={onBookedChange}
                  />
                </View>
              )}
            </>
          )}

          <CapitalTaxExplanation
            taxYear={taxYear}
            taxRate={config.taxRate}
            basiszinsOverrides={basiszinsOverrides}
            money={money}
          />
        </View>
      </View>
    </Page>
  );
}
