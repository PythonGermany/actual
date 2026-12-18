import type { PortfolioValueSettings } from './portfoliovalueTypes';

const JUSTETF_API = 'https://www.justetf.com/api/etfs/{isin}';

/** Settings of a new widget: justETF lookup links, live prices and price history. */
export const DEFAULT_PORTFOLIO_VALUE_META = {
  priceLookupUrl: 'https://www.justetf.com/de/etf-profile.html?isin={isin}',
  stockLookupUrl: 'https://www.justetf.com/de/stock-profiles/{isin}',
  livePrices: {
    enabled: true,
    url: `${JUSTETF_API}/quote?currency=EUR&locale=de`,
    jsonPath: 'latestQuote.raw',
  },
  history: {
    enabled: true,
    url: `${JUSTETF_API}/performance-chart?locale=de&currency=EUR&valuesType=MARKET_VALUE&reduceData=false&includeDividends=false&dateFrom={from}&dateTo={to}`,
    seriesPath: 'series',
    datePath: 'date',
    pricePath: 'value.raw',
  },
} satisfies PortfolioValueSettings;
