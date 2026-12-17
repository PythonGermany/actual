import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Input } from '@actual-app/components/input';
import { Menu } from '@actual-app/components/menu';
import { ModeButton } from '@actual-app/components/mode-button';
import { Select } from '@actual-app/components/select';
import type { SelectHeading } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import {
  DEFAULT_PORTFOLIO_GAIN_TAG,
  isValidPortfolioGainTag,
} from '@actual-app/core/shared/portfolio-gain';
import type { AccountEntity } from '@actual-app/core/types/models';

import { LabeledCheckbox } from '#components/forms/LabeledCheckbox';
import { AccountSelector } from '#components/reports/AccountSelector';
import { MonteCarloHelpTooltip } from '#components/reports/reports/monte-carlo/MonteCarloHelpTooltip';
import {
  FIELD_LABEL_ROW_STYLE,
  FIELD_LABEL_STYLE,
  GROUP_HEADING_STYLE,
} from '#components/reports/reports/monte-carlo/monteCarloStyles';

import { compileTradePattern } from './portfoliovalue';
import { DEFAULT_TRADE_PATTERN, isinUrl } from './portfoliovalue-prices';
import type { PortfolioValueSettings } from './portfoliovalueTypes';
import {
  describePriceError,
  fetchCurrentPrice,
  fetchPriceHistory,
  historyVars,
} from './usePortfolioPrices';
import type { HistoryConfig, LivePriceConfig } from './usePortfolioPrices';

export type PortfolioValueConfig = Pick<
  PortfolioValueSettings,
  | 'accounts'
  | 'tradePattern'
  | 'priceLookupUrl'
  | 'stockLookupUrl'
  | 'livePrices'
  | 'history'
  | 'gainAccount'
  | 'gainTag'
>;

type ConfigurationTab = 'accounts' | 'pattern' | 'lookup' | 'gain';

const NO_GAIN_ACCOUNT = '';

type TestResult =
  | { state: 'running' }
  | { state: 'ok'; message: string }
  | { state: 'error'; message: string };

const FIELD_STYLE = { width: 520, maxWidth: '100%' } as const;
const MONO_STYLE = { fontFamily: 'monospace', fontSize: 12 } as const;

type PortfolioValueConfigurationProps = {
  accounts: AccountEntity[];
  config: PortfolioValueConfig;
  /** Show the account checklist here; on wide screens it lives in the sidebar. */
  showAccounts: boolean;
  onChange: (patch: Partial<PortfolioValueConfig>) => void;
  /** A held ISIN and its first trade day, to test the price APIs with. */
  sample?: { isin: string; firstTrade: string };
  /** State of the past gain adjustments, shown in the gain account tab. */
  gainStatus?: ReactNode;
};

export function PortfolioValueConfiguration({
  accounts,
  config,
  showAccounts,
  onChange,
  sample,
  gainStatus,
}: PortfolioValueConfigurationProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<ConfigurationTab>(
    showAccounts ? 'accounts' : 'pattern',
  );
  const [patternError, setPatternError] = useState<string | null>(null);
  const [tagError, setTagError] = useState(false);
  const [tests, setTests] = useState<
    Partial<Record<'live' | 'history', TestResult>>
  >({});
  const live = config.livePrices ?? {};
  const history = config.history ?? {};

  const setLive = (patch: Partial<NonNullable<LivePriceConfig>>) => {
    setTests({});
    onChange({ livePrices: { ...live, ...patch } });
  };
  const setHistory = (patch: Partial<NonNullable<HistoryConfig>>) => {
    setTests({});
    onChange({ history: { ...history, ...patch } });
  };

  const savePattern = (value: string) => {
    const compiled = compileTradePattern(value);
    if (!(compiled instanceof RegExp)) {
      setPatternError(compiled.error);
      return;
    }
    setPatternError(null);
    onChange({ tradePattern: value.trim() || undefined });
  };

  // An empty or invalid tag is never saved; the last valid one stays.
  const saveTag = (value: string) => {
    const tag = value.trim();
    if (!isValidPortfolioGainTag(tag)) {
      setTagError(true);
      return;
    }
    setTagError(false);
    onChange({ gainTag: tag === DEFAULT_PORTFOLIO_GAIN_TAG ? undefined : tag });
  };

  // Off-budget, open and not bank-linked; the depots first.
  const depotIds = new Set(config.accounts ?? []);
  const gainCandidates = accounts.filter(
    a =>
      !a.tombstone && !a.closed && a.offbudget === 1 && !a.account_sync_source,
  );
  const gainDepots = gainCandidates.filter(a => depotIds.has(a.id));
  const gainOthers = gainCandidates.filter(a => !depotIds.has(a.id));
  const gainOptions: Array<
    readonly [string, string] | SelectHeading | typeof Menu.line
  > = [
    [NO_GAIN_ACCOUNT, t('None')],
    ...(gainDepots.length > 0
      ? [
          [Menu.label, t('Depots')] satisfies SelectHeading,
          ...gainDepots.map(a => [a.id, a.name] as const),
        ]
      : []),
    ...(gainOthers.length > 0
      ? [
          [Menu.label, t('Other off-budget accounts')] satisfies SelectHeading,
          ...gainOthers.map(a => [a.id, a.name] as const),
        ]
      : []),
  ];

  const runTest = async (kind: 'live' | 'history') => {
    if (!sample) {
      return;
    }
    setTests(prev => ({ ...prev, [kind]: { state: 'running' } }));
    let result: TestResult;
    try {
      if (kind === 'live') {
        const url = isinUrl(sample.isin, live.url) ?? '';
        const price = await fetchCurrentPrice(url, live.jsonPath ?? '');
        result = { state: 'ok', message: t('Price: {{price}}', { price }) };
      } else {
        const today = monthUtils.currentDay();
        const url =
          isinUrl(
            sample.isin,
            history.url,
            historyVars(sample.firstTrade, today),
          ) ?? '';
        const points = await fetchPriceHistory(url, history);
        const first = points[0];
        const last = points[points.length - 1];
        result = {
          state: 'ok',
          message: t(
            '{{count}} prices from {{from}} ({{firstPrice}}) to {{to}} ({{lastPrice}})',
            {
              count: points.length,
              from: first.date,
              firstPrice: first.price,
              to: last.date,
              lastPrice: last.price,
            },
          ),
        };
      }
    } catch (error) {
      result = {
        state: 'error',
        message: t('No price: {{reason}}', {
          reason: describePriceError(
            error instanceof Error ? error.message : '',
            t,
          ),
        }),
      };
    }
    setTests(prev => ({ ...prev, [kind]: result }));
  };

  // One labelled monospace input.
  const field = (
    label: string,
    help: ReactNode,
    value: string | undefined,
    placeholder: string,
    onValue: (value: string | undefined) => void,
  ) => (
    <View style={FIELD_STYLE}>
      <View style={FIELD_LABEL_ROW_STYLE}>
        <Text style={FIELD_LABEL_STYLE}>{label}</Text>
        <MonteCarloHelpTooltip>{help}</MonteCarloHelpTooltip>
      </View>
      <Input
        defaultValue={value ?? ''}
        placeholder={placeholder}
        aria-label={label}
        onUpdate={newValue => onValue(newValue.trim() || undefined)}
        onEnter={newValue => onValue(newValue.trim() || undefined)}
        style={MONO_STYLE}
      />
    </View>
  );

  const testRow = (kind: 'live' | 'history', isReady: boolean) => {
    const test = tests[kind];
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Button
          isDisabled={!sample || !isReady || test?.state === 'running'}
          onPress={() => void runTest(kind)}
        >
          {sample ? (
            <Trans>Test with {{ isin: sample.isin }}</Trans>
          ) : (
            <Trans>Test</Trans>
          )}
        </Button>
        {test?.state === 'ok' && (
          <Text style={{ color: theme.noticeTextLight }}>{test.message}</Text>
        )}
        {test?.state === 'error' && (
          <Text style={{ color: theme.errorText }}>{test.message}</Text>
        )}
      </View>
    );
  };

  return (
    <View
      style={{
        backgroundColor: theme.tableBackground,
        padding: 20,
        flexShrink: 0,
        gap: 15,
      }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
        {showAccounts && (
          <ModeButton
            selected={activeTab === 'accounts'}
            onSelect={() => setActiveTab('accounts')}
          >
            <Trans>Depots</Trans>
          </ModeButton>
        )}
        <ModeButton
          selected={activeTab === 'pattern'}
          onSelect={() => setActiveTab('pattern')}
        >
          <Trans>Note pattern</Trans>
        </ModeButton>
        <ModeButton
          selected={activeTab === 'lookup'}
          onSelect={() => setActiveTab('lookup')}
        >
          <Trans>Remote lookup</Trans>
        </ModeButton>
        <ModeButton
          selected={activeTab === 'gain'}
          onSelect={() => setActiveTab('gain')}
        >
          <Trans>Gain account</Trans>
        </ModeButton>
      </View>

      {activeTab === 'gain' && (
        <View style={{ gap: 15 }}>
          <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
            <Trans>
              Optionally book the gain into an off-budget account: one
              adjustment per day, back to the first trade, so the account
              balance follows the gain. On a depot, its balance then shows the
              market value. Today's adjustment is updated when the budget is
              opened, when the dashboard is shown and when the widget is saved.
              Past days are only written with the button below.
            </Trans>
          </Text>
          <View style={FIELD_STYLE}>
            <View style={FIELD_LABEL_ROW_STYLE}>
              <Text style={FIELD_LABEL_STYLE}>
                <Trans>Account</Trans>
              </Text>
              <MonteCarloHelpTooltip>
                <Trans>
                  Off-budget accounts that are open and not linked to a bank.
                  Other transactions in the account are never changed. Choosing
                  another account or none leaves the existing adjustments where
                  they are.
                </Trans>
              </MonteCarloHelpTooltip>
            </View>
            <Select
              options={gainOptions}
              value={config.gainAccount ?? NO_GAIN_ACCOUNT}
              defaultLabel={t('Unavailable account')}
              onChange={id => onChange({ gainAccount: id || undefined })}
            />
          </View>
          <View style={FIELD_STYLE}>
            <View style={FIELD_LABEL_ROW_STYLE}>
              <Text style={FIELD_LABEL_STYLE}>
                <Trans>Tag</Trans>
              </Text>
              <MonteCarloHelpTooltip>
                <Trans>
                  Every adjustment gets this tag in its notes. Only adjustments
                  that still carry it and are not reconciled are ever changed or
                  deleted; the others are kept as they are and counted. After
                  renaming the tag, the existing adjustments are no longer
                  changed.
                </Trans>
              </MonteCarloHelpTooltip>
            </View>
            <Input
              defaultValue={config.gainTag ?? DEFAULT_PORTFOLIO_GAIN_TAG}
              placeholder={DEFAULT_PORTFOLIO_GAIN_TAG}
              aria-label={t('Tag')}
              onUpdate={saveTag}
              onEnter={saveTag}
              style={MONO_STYLE}
            />
          </View>
          {tagError && (
            <Text style={{ color: theme.errorText }}>
              <Trans>
                The tag is required: one word starting with #, e.g. #generated.
              </Trans>
            </Text>
          )}
          {gainStatus}
        </View>
      )}

      {activeTab === 'accounts' && showAccounts && (
        <View style={{ gap: 10 }}>
          <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
            <Trans>Tick the accounts that hold your ETFs and stocks.</Trans>
          </Text>
          <View style={{ minHeight: 200 }}>
            <AccountSelector
              accounts={accounts.filter(a => !a.tombstone)}
              selectedAccountIds={config.accounts ?? []}
              setSelectedAccountIds={ids => onChange({ accounts: ids })}
            />
          </View>
        </View>
      )}

      {activeTab === 'pattern' && (
        <View style={{ gap: 5 }}>
          {field(
            t('Trade note pattern'),
            t(
              'A regular expression matched against the notes of depot transactions. It needs the named groups (?<qty>…) for the number of shares and (?<isin>…) for the fund. The default matches "10x #IE00EXAMPLE1". A positive amount is a buy, a negative one a sale.',
            ),
            config.tradePattern,
            DEFAULT_TRADE_PATTERN,
            value => savePattern(value ?? ''),
          )}
          {patternError && (
            <Text style={{ color: theme.errorText }}>
              {t('Invalid pattern: {{error}}', { error: patternError })}
            </Text>
          )}
        </View>
      )}

      {activeTab === 'lookup' && (
        <View style={{ gap: 20 }}>
          {field(
            t('Link Lookup URL'),
            <Trans>
              The page the link after each fund name opens. Write {'{isin}'}{' '}
              where the ISIN goes. Leave empty to show no link.
            </Trans>,
            config.priceLookupUrl,
            'https://example.com/quote?isin={isin}',
            value => onChange({ priceLookupUrl: value }),
          )}
          {field(
            t('Stock Lookup URL'),
            <Trans>
              The page the link opens for positions marked as stock. Write{' '}
              {'{isin}'} where the ISIN goes. Leave empty to use the Link Lookup
              URL.
            </Trans>,
            config.stockLookupUrl,
            'https://example.com/stock?isin={isin}',
            value => onChange({ stockLookupUrl: value }),
          )}

          <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
            <Trans>
              Prices are fetched through your sync server. A price typed in the
              positions table wins over a fetched current price.
            </Trans>
          </Text>

          <View style={{ gap: 10 }}>
            <Text style={GROUP_HEADING_STYLE}>
              <Trans>Current prices</Trans>
            </Text>
            <LabeledCheckbox
              id="portfoliovalue-live-prices"
              checked={Boolean(live.enabled)}
              onChange={() => setLive({ enabled: !live.enabled || undefined })}
            >
              <Trans>Fetch current prices</Trans>
            </LabeledCheckbox>
            {live.enabled && (
              <>
                {field(
                  t('Current price API URL'),
                  <Trans>
                    An address that answers with JSON. Write {'{isin}'} where
                    the ISIN goes.
                  </Trans>,
                  live.url,
                  'https://example.com/api/quote?isin={isin}',
                  value => setLive({ url: value }),
                )}
                {field(
                  t('JSON path to the current price'),
                  <Trans>
                    Where the price is in the answer. Use dots for fields and
                    [n] for list items, [-1] being the last one. For
                    {' {"quote": {"price": 101.5}} '}
                    the path is quote.price.
                  </Trans>,
                  live.jsonPath,
                  'quote.price',
                  value => setLive({ jsonPath: value }),
                )}
                {testRow('live', Boolean(live.url && live.jsonPath))}
              </>
            )}
          </View>

          <View style={{ gap: 10 }}>
            <Text style={GROUP_HEADING_STYLE}>
              <Trans>Price history</Trans>
            </Text>
            <LabeledCheckbox
              id="portfoliovalue-history"
              checked={Boolean(history.enabled)}
              onChange={() =>
                setHistory({ enabled: !history.enabled || undefined })
              }
            >
              <Trans>Fetch price history</Trans>
            </LabeledCheckbox>
            <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
              <Trans>
                Without a price history, the chart counts each position at its
                invested value.
              </Trans>
            </Text>
            {history.enabled && (
              <>
                {field(
                  t('Price history API URL'),
                  <Trans>
                    An address that answers with the daily prices of a fund.{' '}
                    {'{isin}'}, {'{from}'} and {'{to}'} are replaced; {'{from}'}{' '}
                    is a week before the first trade and {'{to}'} is today, both
                    as YYYY-MM-DD.
                  </Trans>,
                  history.url,
                  'https://example.com/api/history?isin={isin}&from={from}&to={to}',
                  value => setHistory({ url: value }),
                )}
                {field(
                  t('JSON path to the list of prices'),
                  <Trans>
                    Where the list with one item per day is, e.g. series. Leave
                    empty when the answer itself is the list, or when the dates
                    and prices are two separate lists (then point the two paths
                    below at them).
                  </Trans>,
                  history.seriesPath,
                  'series',
                  value => setHistory({ seriesPath: value }),
                )}
                {field(
                  t('JSON path to the date'),
                  <Trans>
                    Where the date is in each item, e.g. date. A date
                    (YYYY-MM-DD…) or a Unix timestamp in seconds or
                    milliseconds.
                  </Trans>,
                  history.datePath,
                  'date',
                  value => setHistory({ datePath: value }),
                )}
                {field(
                  t('JSON path to the price'),
                  <Trans>Where the price is in each item, e.g. close.</Trans>,
                  history.pricePath,
                  'close',
                  value => setHistory({ pricePath: value }),
                )}
                {testRow(
                  'history',
                  Boolean(history.url && history.datePath && history.pricePath),
                )}
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}
