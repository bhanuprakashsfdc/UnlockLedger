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

  const data = (await resp.json()) as {
    fetchedAt?: string;
    quotes?: LiveQuoteResult[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || `Live quotes request failed (${resp.status}).`);
  }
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

  const data = (await resp.json()) as Partial<LiveDiscoverResponse> & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Website scan failed (${resp.status}).`);
  }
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

  const data = (await resp.json()) as Partial<CustomWebsiteScanResponse> & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Webpage scan failed (${resp.status}).`);
  }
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
