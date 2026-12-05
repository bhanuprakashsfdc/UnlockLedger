import { CompanyRecord, Country, Exchange, LockinEventRecord } from '../types/lockin';

export interface GroundingSource {
  title: string;
  url: string;
  site?: string;
  recordsFound?: number;
}

export interface LiveHistoricalSnapshot {
  expiryDate: string;
  priceBefore30d: number | null;
  priceOnExpiry: number | null;
  priceAfter7d: number | null;
  priceAfter30d: number | null;
  volumeBeforeAvg: number | null;
  volumeAfterAvg: number | null;
}

export interface LiveQuoteResult {
  id: string;
  ticker: string;
  yahooSymbol: string;
  currentSharePrice: number | null;
  avgDailyVolume: number | null;
  marketCap: number | null;
  currency: 'INR' | 'USD';
  priceTimestamp: string | null;
  historicalByExpiry: Record<string, LiveHistoricalSnapshot>;
  source: string;
}

export interface LiveDiscoverResponse {
  fetchedAt: string;
  serverDate: string;
  market: 'Both' | Country;
  query: string;
  companies: CompanyRecord[];
  events: LockinEventRecord[];
  groundingSources: GroundingSource[];
  advisory: string | null;
}

export interface CustomWebsiteScanResponse {
  fetchedAt: string;
  serverDate: string;
  scannedUrl: string;
  pageTitle: string;
  tablesFound: number;
  rowsExtracted: number;
  companies: CompanyRecord[];
  events: LockinEventRecord[];
  groundingSources: GroundingSource[];
}

async function parseJsonResponse<T>(resp: Response, fallbackMessage: string): Promise<T> {
  const rawText = await resp.text();
  let parsed: (T & { error?: string }) | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as T & { error?: string };
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    if (parsed?.error) {
      throw new Error(parsed.error);
    }
    if (resp.status === 404) {
      throw new Error(
        `API endpoint not found (404). Redeploy with vercel.json and api/index.js enabled for /api/* routes.`
      );
    }
    throw new Error(`${fallbackMessage} (HTTP ${resp.status}).`);
  }

  if (!parsed) {
    throw new Error(
      `API returned a non-JSON response (HTTP ${resp.status}). Verify that /api/* routes are served by the backend.`
    );
  }

  return parsed;
}

export async function fetchLiveQuotes(
  symbols: Array<{
    id: string;
    ticker: string;
    country: Country;
    exchange: Exchange;
    expiryDates?: string[];
  }>,
  force = false
): Promise<{ fetchedAt: string; quotes: LiveQuoteResult[] }> {
  const resp = await fetch('/api/live/quotes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols, force }),
  });

  const data = await parseJsonResponse<{
    fetchedAt?: string;
    quotes?: LiveQuoteResult[];
  }>(resp, 'Live quotes request failed');
  return {
    fetchedAt: data.fetchedAt || new Date().toISOString(),
    quotes: data.quotes || [],
  };
}

export async function fetchLiveLockinDiscovery(params: {
  market?: 'Both' | Country;
  query?: string;
  force?: boolean;
}): Promise<LiveDiscoverResponse> {
  const resp = await fetch('/api/live/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      market: params.market || 'Both',
      query: params.query || '',
      force: Boolean(params.force),
    }),
  });

  const data = await parseJsonResponse<Partial<LiveDiscoverResponse>>(resp, 'Website scan failed');
  return {
    fetchedAt: data.fetchedAt || new Date().toISOString(),
    serverDate: data.serverDate || new Date().toISOString().slice(0, 10),
    market: data.market || 'Both',
    query: data.query || '',
    companies: data.companies || [],
    events: data.events || [],
    groundingSources: data.groundingSources || [],
    advisory: data.advisory ?? null,
  };
}

export async function scanFinancialWebsiteUrl(
  url: string
): Promise<CustomWebsiteScanResponse> {
  const resp = await fetch('/api/live/scan-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const data = await parseJsonResponse<Partial<CustomWebsiteScanResponse>>(
    resp,
    'Webpage scan failed'
  );
  return {
    fetchedAt: data.fetchedAt || new Date().toISOString(),
    serverDate: data.serverDate || new Date().toISOString().slice(0, 10),
    scannedUrl: data.scannedUrl || url,
    pageTitle: data.pageTitle || url,
    tablesFound: data.tablesFound ?? 0,
    rowsExtracted: data.rowsExtracted ?? 0,
    companies: data.companies || [],
    events: data.events || [],
    groundingSources: data.groundingSources || [],
  };
}

export interface IndexBenchmark {
  symbol: string;
  name: string;
  market: 'India' | 'USA';
  price: number;
  changePct: number;
  changeAbs: number;
  high: number | null;
  low: number | null;
  ema20: number | null;
  ema50: number | null;
  rsi: number | null;
  trendBias:
    | 'Bullish Breakout Regime'
    | 'Cautious Recovery / Selective Longs'
    | 'Bearish Breakdown Regime'
    | 'Rangebound / Rotational';
}

export interface IntradayMoverRow {
  rank: number;
  market: 'India' | 'USA';
  exchange: string;
  ticker: string;
  companyName: string;
  currency: 'INR' | 'USD';
  cmp: number;
  changePct: number;
  volume: number;
  avgVolume20d: number | null;
  rvol: number | null;
  vwap: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  open: number | null;
  high52w: number | null;
  marketCap: number | null;
  sector: string;
  industry: string;
  rsi: number | null;
  primaryCatalyst: string;
  intradayTradeBias: string;
  side: 'winner' | 'loser';
}

export interface MarketMoversSection {
  market: 'India' | 'USA';
  currency: 'INR' | 'USD';
  benchmarkSummary: string;
  winners: IntradayMoverRow[];
  losers: IntradayMoverRow[];
  totalScanned: number;
}

export interface IntradayScanResponse {
  fetchedAt: string;
  serverDate: string;
  market: 'Both' | Country;
  filtersApplied: {
    minVolume: number;
    minPriceIndia: number;
    minPriceUs: number;
    exchange: string;
  };
  benchmarks: IndexBenchmark[];
  indexTrendBullets: string[];
  sections: MarketMoversSection[];
  riskManagementNote: string;
  markdownReport: string;
}

export interface Near52wHighRow {
  rank: number;
  market: 'India' | 'USA';
  exchange: string;
  ticker: string;
  companyName: string;
  currency: 'INR' | 'USD';
  cmp: number;
  changePct: number;
  high52w: number;
  distanceBelow52wHighPct: number;
  volume: number;
  rvol: number | null;
  vwap: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  atr: number | null;
  rsi: number | null;
  marketCap: number | null;
  sector: string;
  relativeStrengthVsIndex: number | null;
  convictionScore: number;
  volumePriceActionNote: string;
  breakoutTriggerLevel: number;
  breakoutTriggerNote: string;
  stopLossLow: number;
  stopLossHigh: number;
  stopLossNote: string;
}

export interface Market52wSection {
  market: 'India' | 'USA';
  currency: 'INR' | 'USD';
  benchmarkSummary: string;
  candidates: Near52wHighRow[];
  totalScanned: number;
}

export interface High52wScanResponse {
  fetchedAt: string;
  serverDate: string;
  market: 'Both' | Country;
  filtersApplied: {
    minVolume: number;
    minPriceIndia: number;
    minPriceUs: number;
    maxDistancePct: number;
    capFilter: 'large_mid' | 'large_only';
  };
  benchmarks: IndexBenchmark[];
  indexTrendBullets: string[];
  sections: Market52wSection[];
  riskManagementNote: string;
  markdownReport: string;
}

export async function fetchIntradayMovers(params: {
  market: 'Both' | Country;
  minVolume: number;
  minPriceIndia: number;
  minPriceUs: number;
  exchange?: string;
  force?: boolean;
}): Promise<IntradayScanResponse> {
  const resp = await fetch('/api/live/intraday-movers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<IntradayScanResponse>(resp, 'Intraday movers scan failed');
}

export async function fetchNear52wHigh(params: {
  market: 'Both' | Country;
  minVolume: number;
  minPriceIndia: number;
  minPriceUs: number;
  maxDistancePct: number;
  capFilter: 'large_mid' | 'large_only';
  force?: boolean;
}): Promise<High52wScanResponse> {
  const resp = await fetch('/api/live/near-52w-high', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<High52wScanResponse>(resp, '52-week high scan failed');
}

export type AssetMoodId = 'us' | 'india' | 'gold' | 'silver' | 'crypto';

export type SentimentLabel =
  | 'Extreme Fear'
  | 'Fear'
  | 'Neutral'
  | 'Greed'
  | 'Extreme Greed';

export interface MoodIndicatorItem {
  label: string;
  value: string;
  signal: 'positive' | 'negative' | 'neutral';
}

export interface MoodNewsItem {
  title: string;
  source: string;
  url: string;
  publishedAt: string;
}

export interface AssetSupportResistance {
  support1: string;
  support2: string;
  resistance1: string;
  resistance2: string;
  note: string;
}

export interface AssetMoodData {
  id: AssetMoodId;
  name: string;
  shortName: string;
  benchmarkSymbol: string;
  benchmarkLabel: string;
  score: number;
  label: SentimentLabel;
  interpretation: string;
  scoreType: 'Official Index' | 'Calculated Estimate';
  sourceName: string;
  sourceUrl: string;
  methodology: string;
  freshness: 'Live' | 'Stale';
  lastUpdated: string;
  price: number | null;
  priceFormatted: string;
  currency: 'USD' | 'INR' | 'PTS';
  change1dPct: number | null;
  change1wPct: number | null;
  change1mPct: number | null;
  scoreChange1d: number | null;
  scoreChange7d: number | null;
  scoreChange30d: number | null;
  trendDirection: 'improving' | 'weakening' | 'flat';
  indicators: MoodIndicatorItem[];
  positiveFactors: string[];
  negativeFactors: string[];
  supportResistance: AssetSupportResistance;
  news: MoodNewsItem[];
  upcomingEvents: string[];
  shortTermOutlook: string;
}

export interface HistoricalMoodPoint {
  date: string;
  global: number | null;
  us: number | null;
  india: number | null;
  gold: number | null;
  silver: number | null;
  crypto: number | null;
}

export interface OpportunitySignal {
  id: string;
  category:
    | 'Extreme Fear → Neutral'
    | 'Fear → Greed'
    | 'Improving Market Breadth'
    | 'Extreme Volatility'
    | 'Contrarian Watch';
  assetId: AssetMoodId;
  assetName: string;
  currentScore: number;
  currentLabel: SentimentLabel;
  headline: string;
  evidence: string;
  sourceUrl: string;
}

export interface GlobalMarketMoodResponse {
  fetchedAt: string;
  serverDate: string;
  freshness: 'Live' | 'Partial Stale';
  global: {
    score: number;
    label: SentimentLabel;
    interpretation: string;
    scoreChange7d: number | null;
    fearCount: number;
    neutralCount: number;
    greedCount: number;
    bestAsset: { id: AssetMoodId; name: string; score: number; label: SentimentLabel };
    mostFearfulAsset: { id: AssetMoodId; name: string; score: number; label: SentimentLabel };
    summaryHeadline: string;
  };
  assets: AssetMoodData[];
  history: HistoricalMoodPoint[];
  opportunities: OpportunitySignal[];
  opportunityDisclaimer: string;
}

export async function fetchGlobalMarketMood(force = false): Promise<GlobalMarketMoodResponse> {
  const url = force ? '/api/live/market-mood?force=true' : '/api/live/market-mood';
  const resp = await fetch(url);
  return parseJsonResponse<GlobalMarketMoodResponse>(resp, 'Global Market Mood request failed');
}


