import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Input } from '@actual-app/components/input';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { GROUP_HEADING_STYLE } from '#components/reports/reports/monte-carlo/monteCarloStyles';
import { useFormat } from '#hooks/useFormat';

import type { PortfolioPosition } from './portfoliovalue';
import {
  lookupUrlFor,
  POSITION_TYPES,
  positionTypeOf,
} from './portfoliovalue-prices';
import type { PositionType, PricePoint } from './portfoliovalue-prices';
import { formatPercent, formatShares } from './portfoliovalueFormat';
import { PortfolioValueLookupLink } from './PortfolioValueLookupLink';
import { describePriceError } from './usePortfolioPrices';
import type { RemotePrices } from './usePortfolioPrices';

type PortfolioValuePositionsTableProps = {
  positions: PortfolioPosition[];
  /** Fund name from the ISIN tag's description, if any. */
  fundName: (isin: string) => string | null;
  /** Quote page URL template for the lookup links; no links when unset. */
  priceLookupUrl?: string;
  /** Lookup URL template for stocks; priceLookupUrl when unset. */
  stockLookupUrl?: string;
  /** ETF or stock per ISIN; ETF when unset. */
  positionTypes: Record<string, PositionType>;
  onPositionTypeChange: (isin: string, type: PositionType) => void;
  typedPrices: Record<string, number>;
  live: RemotePrices<number>;
  history: RemotePrices<PricePoint[]>;
  /** Whether the positions are those of today (typed prices apply). */
  isToday: boolean;
  onPriceChange: (isin: string, value: string) => void;
};

type ColumnKey = 'shares' | 'invested' | 'price' | 'value' | 'gain' | 'gainPct';

const COLUMN_WIDTH: Record<ColumnKey, number> = {
  shares: 90,
  invested: 120,
  price: 110,
  value: 120,
  gain: 120,
  gainPct: 80,
};
const columns: ColumnKey[] = [
  'shares',
  'invested',
  'price',
  'value',
  'gain',
  'gainPct',
];

/** One row per position on wide screens; one card per position on narrow ones. */
export function PortfolioValuePositionsTable({
  positions,
  fundName,
  priceLookupUrl,
  stockLookupUrl,
  positionTypes,
  onPositionTypeChange,
  typedPrices,
  live,
  history,
  isToday,
  onPriceChange,
}: PortfolioValuePositionsTableProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const { isNarrowWidth } = useResponsive();

  const positionTypeLabels: Record<PositionType, string> = {
    etf: t('ETF'),
    stock: t('Stock'),
  };

  const labels: Record<ColumnKey, ReactNode> = {
    shares: <Trans>Shares</Trans>,
    invested: <Trans>Invested</Trans>,
    price: <Trans>Price</Trans>,
    value: <Trans>Value</Trans>,
    gain: <Trans>Gain</Trans>,
    gainPct: <Trans>Gain %</Trans>,
  };

  const amount = (value: number | null) =>
    value === null ? (
      <Text style={{ color: theme.pageTextSubdued }}>–</Text>
    ) : (
      <Text>
        <PrivacyFilter>
          <FinancialText as="span">{format(value, 'financial')}</FinancialText>
        </PrivacyFilter>
      </Text>
    );

  // Why a price is missing or where it comes from, for the price input's title.
  const priceNote = (position: PortfolioPosition): string | undefined => {
    switch (position.priceSource) {
      case 'typed':
        return undefined;
      case 'live':
        return t('Fetched current price. Type a price to override it.');
      case 'history':
        return t(
          'Last price of the price history. Type a price to override it.',
        );
      default: {
        const reason =
          live.errors[position.isin] ?? history.errors[position.isin];
        return reason === undefined
          ? t('No price. Type one or set up fetched prices.')
          : t('No price: {{reason}}', {
              reason: describePriceError(reason, t),
            });
      }
    }
  };

  const cellsOf = (
    position: PortfolioPosition,
  ): Record<ColumnKey, ReactNode> => {
    const typed = isToday ? typedPrices[position.isin] : undefined;
    return {
      shares: (
        <Text>
          <PrivacyFilter>
            <FinancialText as="span">
              {formatShares(position.qty)}
            </FinancialText>
          </PrivacyFilter>
        </Text>
      ),
      invested: amount(position.invested),
      price: isToday ? (
        <Input
          key={typed ?? 'none'}
          defaultValue={typed === undefined ? '' : String(typed)}
          placeholder={
            position.price !== null && position.priceSource !== 'typed'
              ? String(position.price)
              : t('Price')
          }
          title={priceNote(position)}
          aria-label={t('Current price of {{isin}}', { isin: position.isin })}
          onUpdate={value => onPriceChange(position.isin, value)}
          onEnter={value => onPriceChange(position.isin, value)}
          style={{
            textAlign: 'right',
            ...(position.price === null && { borderColor: theme.warningText }),
          }}
        />
      ) : (
        <Text title={priceNote(position)}>
          {position.price === null ? '–' : String(position.price)}
        </Text>
      ),
      value: amount(position.value),
      gain: amount(position.gain),
      gainPct: (
        <Text>
          {position.gainPct === null ? '–' : formatPercent(position.gainPct)}
        </Text>
      ),
    };
  };

  const nameOf = (position: PortfolioPosition) => {
    const name = fundName(position.isin);
    const historyError = history.errors[position.isin];
    const type = positionTypeOf(position.isin, positionTypes);
    return (
      <View style={{ minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text
            style={{
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {name ?? position.isin}
          </Text>
          <PortfolioValueLookupLink
            isin={position.isin}
            template={lookupUrlFor(type, priceLookupUrl, stockLookupUrl)}
          />
        </View>
        {name && (
          <Text style={{ color: theme.pageTextSubdued, fontSize: 11 }}>
            {position.isin}
          </Text>
        )}
        <View style={{ flexDirection: 'row' }}>
          <Select<PositionType>
            bare
            value={type}
            onChange={newType => onPositionTypeChange(position.isin, newType)}
            options={POSITION_TYPES.map(
              option => [option, positionTypeLabels[option]] as const,
            )}
            style={{
              color: theme.pageTextSubdued,
              fontSize: 11,
              padding: '2px 4px',
              marginLeft: -4,
            }}
          />
        </View>
        {historyError !== undefined && (
          <Text style={{ color: theme.warningText, fontSize: 11 }}>
            {t('No price history: {{reason}}', {
              reason: describePriceError(historyError, t),
            })}
          </Text>
        )}
      </View>
    );
  };

  if (isNarrowWidth) {
    return (
      <View style={{ gap: 10 }}>
        {positions.map(position => {
          const cells = cellsOf(position);
          return (
            <View
              key={position.isin}
              style={{
                gap: 6,
                padding: 10,
                border: `1px solid ${theme.tableBorder}`,
                borderRadius: 4,
              }}
            >
              {nameOf(position)}
              {columns.map(key => (
                <View
                  key={key}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <Text style={GROUP_HEADING_STYLE}>{labels[key]}</Text>
                  <View style={key === 'price' ? { width: 130 } : undefined}>
                    {cells[key]}
                  </View>
                </View>
              ))}
            </View>
          );
        })}
      </View>
    );
  }

  const row = (
    key: string,
    name: ReactNode,
    cells: Record<ColumnKey, ReactNode>,
    isHeader = false,
  ) => (
    <View
      key={key}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: '6px 0',
        borderBottom: `1px solid ${theme.tableBorder}`,
      }}
    >
      <View style={{ flex: 1, minWidth: 200 }}>{name}</View>
      {columns.map(column => (
        <View
          key={column}
          style={{
            width: COLUMN_WIDTH[column],
            flexShrink: 0,
            alignItems: 'flex-end',
            textAlign: 'right',
          }}
        >
          {isHeader ? (
            <Text style={GROUP_HEADING_STYLE}>{cells[column]}</Text>
          ) : (
            cells[column]
          )}
        </View>
      ))}
    </View>
  );

  return (
    <View style={{ overflowX: 'auto' }}>
      <View style={{ minWidth: 900 }}>
        {row(
          'header',
          <Text style={GROUP_HEADING_STYLE}>
            <Trans>Position</Trans>
          </Text>,
          labels,
          true,
        )}
        {positions.map(position =>
          row(position.isin, nameOf(position), cellsOf(position)),
        )}
      </View>
    </View>
  );
}
