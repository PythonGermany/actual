// Settings of the experimental Portfolio Value widget (fork-only; kept out of
// dashboard.ts so release merges don't conflict).
import type { TimeFrame } from './dashboard';

export type PortfolioValueMeta = {
  name?: string;
  /** Depot account ids. */
  accounts?: string[];
  timeFrame?: TimeFrame;
  /** Spacing of the chart points; monthly when unset. */
  interval?: 'daily' | 'weekly' | 'monthly';
  /** Regex for depot trade notes; the default when unset. */
  tradePattern?: string;
  /** Quote page URL with an {isin} placeholder; no link when unset. */
  priceLookupUrl?: string;
  /** Lookup URL for positions marked as stock; priceLookupUrl when unset. */
  stockLookupUrl?: string;
  /** ETF or stock per ISIN; ETF when unset. */
  positionTypes?: Record<string, 'etf' | 'stock'>;
  /** Off-budget account that gets one gain adjustment per day; none when unset. */
  gainAccount?: string;
  /** Tag on every gain adjustment; only tagged ones are changed. #generated when unset. */
  gainTag?: string;
  /** Typed current price per ISIN; wins over fetched prices. */
  prices?: Record<string, number>;
  /** Current prices fetched from a JSON API through the sync server. */
  livePrices?: {
    enabled?: boolean;
    /** API URL with an {isin} placeholder. */
    url?: string;
    /** Where the price is in the response, e.g. "quote.price". */
    jsonPath?: string;
  };
  /** Price history fetched from a JSON API through the sync server. */
  history?: {
    enabled?: boolean;
    /** API URL with {isin}, {from} and {to} placeholders. */
    url?: string;
    /** Where the list of points is, e.g. "series"; empty for the answer itself. */
    seriesPath?: string;
    /** Where the date is in each point, e.g. "date". */
    datePath?: string;
    /** Where the price is in each point, e.g. "value.raw". */
    pricePath?: string;
  };
} | null;
