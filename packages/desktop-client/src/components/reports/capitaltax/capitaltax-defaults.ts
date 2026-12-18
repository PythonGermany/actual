import type { GermanCapitalTaxWidget } from '@actual-app/core/types/models';

const JUSTETF_API = 'https://www.justetf.com/api/etfs/{isin}';

/** Settings of a new widget: justETF lookup links and live (start) prices. */
export const DEFAULT_CAPITAL_TAX_META = {
  priceLookupUrl: 'https://www.justetf.com/de/etf-profile.html?isin={isin}',
  stockPriceLookupUrl: 'https://www.justetf.com/de/stock-profiles/{isin}',
  livePrices: {
    enabled: true,
    url: `${JUSTETF_API}/quote?locale=de&currency=EUR`,
    jsonPath: 'latestQuote.raw',
    startUrl: `${JUSTETF_API}/performance-chart?locale=de&currency=EUR&valuesType=MARKET_VALUE&reduceData=false&includeDividends=false&dateFrom={from}&dateTo={to}`,
    startJsonPath: 'series[0].value.raw',
  },
} satisfies NonNullable<GermanCapitalTaxWidget['meta']>;
