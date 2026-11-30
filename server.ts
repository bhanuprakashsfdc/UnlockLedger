import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  ALLOWED_SCAN_DOMAINS,
  type ScannedSource,
  addDaysIso,
  sanitizeId,
  scanCustomFinancialUrl,
  scrapeChittorgarhIndiaLockins,
  scrapeScreenerIndiaCompany,
  scrapeStockAnalysisUsCompany,
  scrapeStockAnalysisUsLockups,
  scrapeZerodhaIndiaIpos,
} from './server/scrapers.ts';
import {
  type ScanMarket,
  scanIntradayMovers,
  scanNear52wHigh,
} from './server/intradayScanner.ts';
import { fetchGlobalMarketMood } from './server/marketMoodService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_COUNTRIES = new Set(['India', 'USA']);
const VALID_EXCHANGES = new Set(['NSE', 'BSE', 'NASDAQ', 'NYSE', 'NYSE American']);
const TICKER_REGEX = /^[A-Z0-9.-]{1,20}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const SEC_USER_AGENT = 'UnlockLedger/1.0 (equity-research@unlockledger.app)';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

interface QuoteRequestItem {
  id: string;
  ticker: string;
  country: 'India' | 'USA';
  exchange: string;
  expiryDates?: string[];
}

interface HistoricalSnapshot {
  expiryDate: string;
  priceBefore30d: number | null;
  priceOnExpiry: number | null;
  priceAfter7d: number | null;
  priceAfter30d: number | null;
  volumeBeforeAvg: number | null;
  volumeAfterAvg: number | null;
}

interface LiveQuoteResult {
  id: string;
  ticker: string;
  yahooSymbol: string;
  currentSharePrice: number | null;
  avgDailyVolume: number | null;
  marketCap: number | null;
  currency: 'INR' | 'USD';
  priceTimestamp: string | null;
  historicalByExpiry: Record<string, HistoricalSnapshot>;
  source: string;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const quoteCache = new Map<string, CacheEntry<LiveQuoteResult>>();
const discoverCache = new Map<string, CacheEntry<unknown>>();
const intradayCache = new Map<string, CacheEntry<unknown>>();

const QUOTE_TTL_MS = 5 * 60 * 1000;
const DISCOVER_TTL_MS = 10 * 60 * 1000;
const INTRADAY_TTL_MS = 2 * 60 * 1000;

function toYahooSymbol(ticker: string, country: 'India' | 'USA', exchange: string): string {
  const clean = ticker.trim().toUpperCase();
  if (country === 'India') {
    if (clean.endsWith('.NS') || clean.endsWith('.BO')) return clean;
    return exchange === 'BSE' ? `${clean}.BO` : `${clean}.NS`;
  }
  return clean.replace(/\./g, '-');
}

function findNearestTradingPoint(
  timestamps: number[],
  closes: Array<number | null>,
  targetUtcSeconds: number,
  maxDeltaDays = 7
): { index: number; price: number } | null {
  let bestIdx = -1;
  let bestDiff = Infinity;
  const maxDiffSec = maxDeltaDays * 86400;

  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
    const diff = Math.abs(timestamps[i] - targetUtcSeconds);
    if (diff < bestDiff && diff <= maxDiffSec) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return null;
  return { index: bestIdx, price: Number(closes[bestIdx]!.toFixed(2)) };
}

function averageVolumeWindow(
  timestamps: number[],
  volumes: Array<number | null>,
  startSec: number,
  endSec: number
): number | null {
  const vals: number[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i];
    const v = volumes[i];
    if (t >= startSec && t <= endSec && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      vals.push(v);
    }
  }
  if (vals.length === 0) return null;
  return Math.round(vals.reduce((acc, v) => acc + v, 0) / vals.length);
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

async function fetchYahooQuote(item: QuoteRequestItem, force = false): Promise<LiveQuoteResult> {
  const yahooSymbol = toYahooSymbol(item.ticker, item.country, item.exchange);
  const cacheKey = `${yahooSymbol}:${(item.expiryDates || []).join(',')}`;
  const now = Date.now();
  const cached = quoteCache.get(cacheKey);
  if (!force && cached && cached.expiresAt > now) {
    return { ...cached.data, id: item.id };
  }

  const currency: 'INR' | 'USD' = item.country === 'India' ? 'INR' : 'USD';
  const fallback: LiveQuoteResult = {
    id: item.id,
    ticker: item.ticker,
    yahooSymbol,
    currentSharePrice: null,
    avgDailyVolume: null,
    marketCap: null,
    currency,
    priceTimestamp: null,
    historicalByExpiry: {},
    source: 'Exchange Market Feed',
  };

  const range = item.expiryDates && item.expiryDates.length > 0 ? '2y' : '3mo';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSymbol
  )}?range=${range}&interval=1d&includePrePost=false`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);

    if (!resp.ok) {
      // Fallback directly to website HTML quote scraping when Yahoo rate-limits (429)
      if (item.country === 'USA') {
        const sa = await scrapeStockAnalysisUsCompany(item.ticker);
        if (sa && sa.currentPriceUsd != null) {
          const scrapedQuote: LiveQuoteResult = {
            ...fallback,
            currentSharePrice: sa.currentPriceUsd,
            avgDailyVolume: sa.avgDailyVolume,
            marketCap: sa.marketCapUsd,
            priceTimestamp: new Date().toISOString(),
            source: 'StockAnalysis.com HTML Scan',
          };
          quoteCache.set(cacheKey, { expiresAt: now + QUOTE_TTL_MS, data: scrapedQuote });
          return scrapedQuote;
        }
      } else {
        const scr = await scrapeScreenerIndiaCompany(item.ticker);
        if (scr && (scr.currentPriceInr != null || scr.marketCapInr != null)) {
          const scrapedQuote: LiveQuoteResult = {
            ...fallback,
            currentSharePrice: scr.currentPriceInr,
            marketCap: scr.marketCapInr,
            priceTimestamp: new Date().toISOString(),
            source: 'Screener.in HTML Scan',
          };
          quoteCache.set(cacheKey, { expiresAt: now + QUOTE_TTL_MS, data: scrapedQuote });
          return scrapedQuote;
        }
      }
      return fallback;
    }

    const json = (await resp.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            regularMarketTime?: number;
            regularMarketVolume?: number;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      };
    };

    const result = json.chart?.result?.[0];
    if (!result) return fallback;

    const meta = result.meta || {};
    const timestamps = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    const volumes = result.indicators?.quote?.[0]?.volume || [];

    const validRecentVolumes = volumes
      .slice(-30)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const avgDailyVolume =
      validRecentVolumes.length > 0
        ? Math.round(
            validRecentVolumes.reduce((a, b) => a + b, 0) / validRecentVolumes.length
          )
        : typeof meta.regularMarketVolume === 'number' && meta.regularMarketVolume > 0
          ? Math.round(meta.regularMarketVolume)
          : null;

    let currentSharePrice: number | null =
      typeof meta.regularMarketPrice === 'number' &&
      Number.isFinite(meta.regularMarketPrice) &&
      meta.regularMarketPrice > 0
        ? Number(meta.regularMarketPrice.toFixed(2))
        : null;

    if (currentSharePrice == null && closes.length > 0) {
      for (let i = closes.length - 1; i >= 0; i--) {
        const c = closes[i];
        if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
          currentSharePrice = Number(c.toFixed(2));
          break;
        }
      }
    }

    const priceTimestamp =
      typeof meta.regularMarketTime === 'number'
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : new Date().toISOString();

    const historicalByExpiry: Record<string, HistoricalSnapshot> = {};
    const nowSec = Math.floor(Date.now() / 1000);

    if (item.expiryDates && timestamps.length > 0) {
      for (const expiryDate of item.expiryDates) {
        if (!ISO_DATE_REGEX.test(expiryDate)) continue;
        const expiryUtcSec = Math.floor(Date.parse(`${expiryDate}T12:00:00Z`) / 1000);
        if (!Number.isFinite(expiryUtcSec)) continue;

        const before30Point = findNearestTradingPoint(
          timestamps,
          closes,
          expiryUtcSec - 30 * 86400
        );
        const onExpiryPoint =
          expiryUtcSec <= nowSec
            ? findNearestTradingPoint(timestamps, closes, expiryUtcSec)
            : null;
        const after7Point =
          expiryUtcSec + 7 * 86400 <= nowSec
            ? findNearestTradingPoint(timestamps, closes, expiryUtcSec + 7 * 86400)
            : null;
        const after30Point =
          expiryUtcSec + 30 * 86400 <= nowSec
            ? findNearestTradingPoint(timestamps, closes, expiryUtcSec + 30 * 86400)
            : null;

        const volumeBeforeAvg = averageVolumeWindow(
          timestamps,
          volumes,
          expiryUtcSec - 30 * 86400,
          expiryUtcSec - 86400
        );
        const volumeAfterAvg =
          expiryUtcSec + 7 * 86400 <= nowSec
            ? averageVolumeWindow(
                timestamps,
                volumes,
                expiryUtcSec,
                expiryUtcSec + 14 * 86400
              )
            : null;

        if (
          before30Point ||
          onExpiryPoint ||
          after7Point ||
          after30Point ||
          volumeBeforeAvg != null
        ) {
          historicalByExpiry[expiryDate] = {
            expiryDate,
            priceBefore30d: before30Point?.price ?? null,
            priceOnExpiry: onExpiryPoint?.price ?? null,
            priceAfter7d: after7Point?.price ?? null,
            priceAfter30d: after30Point?.price ?? null,
            volumeBeforeAvg,
            volumeAfterAvg,
          };
        }
      }
    }

    const out: LiveQuoteResult = {
      id: item.id,
      ticker: item.ticker,
      yahooSymbol,
      currentSharePrice,
      avgDailyVolume,
      marketCap: null,
      currency,
      priceTimestamp,
      historicalByExpiry,
      source: 'Exchange Market Feed',
    };

    quoteCache.set(cacheKey, { expiresAt: now + QUOTE_TTL_MS, data: out });
    return out;
  } catch {
    return fallback;
  }
}

async function searchYahooEquity(queryText: string): Promise<{
  companyName: string;
  ticker: string;
  country: 'India' | 'USA';
  exchange: string;
  sector: string;
} | null> {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
    queryText
  )}&quotesCount=6&newsCount=0`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': BROWSER_USER_AGENT, Accept: 'application/json' },
    });
    clearTimeout(timeout);
    if (!resp.ok) return null;

    const json = (await resp.json()) as {
      quotes?: Array<{
        symbol?: string;
        quoteType?: string;
        longname?: string;
        shortname?: string;
        exchange?: string;
        exchDisp?: string;
        sectorDisp?: string;
        sector?: string;
      }>;
    };

    const equities = (json.quotes || []).filter(
      (q) => q.quoteType === 'EQUITY' && typeof q.symbol === 'string'
    );
    const match =
      equities.find((q) =>
        ['NSI', 'BSE', 'NMS', 'NGM', 'NCM', 'NYQ', 'ASE'].includes(String(q.exchange || ''))
      ) || equities[0];
    if (!match || !match.symbol) return null;

    const sym = match.symbol.toUpperCase();
    const isIndia =
      sym.endsWith('.NS') ||
      sym.endsWith('.BO') ||
      match.exchange === 'NSI' ||
      match.exchange === 'BSE' ||
      match.exchDisp === 'NSE' ||
      match.exchDisp === 'BSE';

    const cleanTicker = sym.replace(/\.(NS|BO)$/i, '');
    if (!TICKER_REGEX.test(cleanTicker)) return null;

    const exchange = isIndia
      ? sym.endsWith('.BO') || match.exchange === 'BSE'
        ? 'BSE'
        : 'NSE'
      : match.exchange === 'NYQ' || match.exchDisp === 'NYSE'
        ? 'NYSE'
        : match.exchange === 'ASE'
          ? 'NYSE American'
          : 'NASDAQ';

    return {
      companyName: String(match.longname || match.shortname || cleanTicker).slice(0, 160),
      ticker: cleanTicker,
      country: isIndia ? 'India' : 'USA',
      exchange,
      sector: String(match.sectorDisp || match.sector || 'Not Disclosed').slice(0, 80),
    };
  } catch {
    return null;
  }
}

/**
 * Secondary US fallback: SEC EDGAR public filing search (used only on custom ticker lookup
 * if the ticker is not on stockanalysis.com/ipos/lockups/).
 */
async function fetchSecEdgarSingleQuery(
  todayIso: string,
  customQuery: string
): Promise<{
  companies: Record<string, unknown>[];
  events: Record<string, unknown>[];
  sources: ScannedSource[];
}> {
  const startDate = addDaysIso(todayIso, -365);
  const url = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(
    `"lock-up" ${customQuery}`
  )}&forms=424B4&dateRange=custom&startdt=${startDate}&enddt=${todayIso}`;

  const companies: Record<string, unknown>[] = [];
  const events: Record<string, unknown>[] = [];
  const sources: ScannedSource[] = [];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': SEC_USER_AGENT, Accept: 'application/json' },
    });
    clearTimeout(timeout);
    if (!resp.ok) return { companies, events, sources };

    const json = (await resp.json()) as {
      hits?: {
        hits?: Array<{
          _id?: string;
          _source?: {
            ciks?: string[];
            display_names?: string[];
            file_date?: string;
            adsh?: string;
          };
        }>;
      };
    };

    const seenTickers = new Set<string>();
    for (const hit of json.hits?.hits || []) {
      if (companies.length >= 6) break;
      const src = hit._source;
      if (!src || !src.file_date || !ISO_DATE_REGEX.test(src.file_date)) continue;
      const displayName = src.display_names?.[0] || '';
      const cikRaw = src.ciks?.[0] || '';
      const cikInt = cikRaw.replace(/^0+/, '');
      const tickerMatch = displayName.match(/\(([A-Z][A-Z0-9.-]{0,6})(?:,\s*[A-Z0-9.-]+)*\)\s*\(CIK/i);
      if (!tickerMatch) continue;
      const ticker = tickerMatch[1].toUpperCase();
      if (!TICKER_REGEX.test(ticker) || seenTickers.has(ticker)) continue;
      seenTickers.add(ticker);

      const companyName = displayName
        .replace(/\s*\([^)]*\)\s*\(CIK[^)]*\)\s*$/i, '')
        .replace(/\s*\(CIK[^)]*\)\s*$/i, '')
        .trim()
        .slice(0, 160);
      if (!companyName) continue;

      const adsh = (src.adsh || (hit._id || '').split(':')[0] || '').trim();
      const docName = (hit._id || '').split(':')[1] || '';
      const adshClean = adsh.replace(/-/g, '');
      const filingUrl =
        cikInt && adshClean && docName
          ? `https://www.sec.gov/Archives/edgar/data/${cikInt}/${adshClean}/${docName}`
          : 'https://www.sec.gov/edgar/searchedgar/companysearch';

      const expiryDate = addDaysIso(src.file_date, 180);
      const companyId = sanitizeId(`us_${ticker}`);
      const eventId = sanitizeId(`sec_${ticker}_${expiryDate}_180d`);

      companies.push({
        id: companyId,
        companyName,
        ticker,
        country: 'USA',
        exchange: 'NASDAQ',
        ipoType: 'Traditional IPO',
        sector: 'Not Disclosed',
        ipoListingDate: src.file_date,
        ipoOfferPrice: null,
        currency: 'USD',
        currentSharePrice: null,
        marketCap: null,
        totalOutstandingShares: null,
        publicFloatShares: null,
        avgDailyVolume: null,
        corporateActionFactor: 1,
        corporateActionNotes: 'None reported.',
        officialIrUrl: '',
        exchangeFilingUrl: filingUrl,
        dataVerifiedDate: todayIso,
        visibility: 'public',
        createdBy: 'web_scan_sec',
        isCurated: false,
      });

      events.push({
        id: eventId,
        companyId,
        companyName,
        ticker,
        country: 'USA',
        exchange: 'NASDAQ',
        ipoListingDate: src.file_date,
        lockinExpiryDate: expiryDate,
        originalExpiryDate: '',
        isAmended: false,
        amendmentNote: '',
        lockinDurationLabel: '180-Day US IPO Lock-up (Form 424B4)',
        investorCategory: 'Pre-IPO Investors',
        investorName: 'Directors, Executive Officers & Pre-IPO Shareholders (See 424B4)',
        sharesLocked: null,
        sharesUnlocking: null,
        pctOutstandingDisclosed: null,
        pctFreeFloatDisclosed: null,
        excludesAlreadyTradable: true,
        overlapExclusionNote: 'Excludes IPO offering shares already tradable on listing.',
        sourceDocument: `SEC Form 424B4 (${src.file_date})`,
        sourceUrl: filingUrl,
        documentDate: src.file_date,
        disclosureExcerpt: `SEC Form 424B4 prospectus filed ${src.file_date} referencing standard 180-day lock-up agreements.`,
        verificationStatus: 'Pending Verification',
        dataVerifiedDate: todayIso,
        historicalBehaviorNote: 'SEC EDGAR filing page',
        priceBefore30d: null,
        priceOnExpiry: null,
        priceAfter7d: null,
        priceAfter30d: null,
        volumeBeforeAvg: null,
        volumeAfterAvg: null,
        visibility: 'public',
        createdBy: 'web_scan_sec',
        isCurated: false,
      });

      sources.push({
        title: `SEC EDGAR Form 424B4 — ${companyName} (${ticker})`,
        url: filingUrl,
        site: 'sec.gov',
        recordsFound: 1,
      });
    }
  } catch {
    // Non-blocking fallback
  }

  return { companies, events, sources };
}

/**
 * Enriches a scraped company + event bundle with live exchange quotes, 2Y expiry OHLCV,
 * US exchange/sector resolution, and Screener.in live India Market Cap.
 */
async function enrichBundleWithLiveMarketData(
  companiesList: Record<string, unknown>[],
  eventsList: Record<string, unknown>[],
  force = false
): Promise<void> {
  // 1. Direct HTML Website Scraping for US companies (StockAnalysis.com stock overview pages: Price, Market Cap, Shares Out, Volume, Exchange)
  const usCompanies = companiesList.filter((c) => c.country === 'USA').slice(0, 24);
  await runWithConcurrency(usCompanies, 6, async (comp) => {
    const sa = await scrapeStockAnalysisUsCompany(String(comp.ticker));
    if (!sa) return;
    if (sa.currentPriceUsd != null) comp.currentSharePrice = sa.currentPriceUsd;
    if (sa.marketCapUsd != null) comp.marketCap = sa.marketCapUsd;
    if (sa.sharesOutstanding != null) comp.totalOutstandingShares = sa.sharesOutstanding;
    if (sa.avgDailyVolume != null) comp.avgDailyVolume = sa.avgDailyVolume;
    if (sa.exchange) {
      comp.exchange = sa.exchange;
      for (const ev of eventsList) {
        if (ev.companyId === comp.id) ev.exchange = sa.exchange;
      }
    }
  });

  // 2. Direct HTML Website Scraping for India companies (Screener.in: live CMP & Market Cap in INR)
  const indiaForScreener = companiesList
    .filter((c) => c.country === 'India' && c.exchange === 'NSE')
    .sort((a, b) => (a.ipoType === 'Mainboard' ? -1 : b.ipoType === 'Mainboard' ? 1 : 0))
    .slice(0, 22);

  await runWithConcurrency(indiaForScreener, 5, async (comp) => {
    const screenerData = await scrapeScreenerIndiaCompany(String(comp.ticker));
    if (!screenerData) return;
    if (screenerData.marketCapInr != null) {
      comp.marketCap = screenerData.marketCapInr;
    }
    if (screenerData.currentPriceInr != null) {
      comp.currentSharePrice = screenerData.currentPriceInr;
    }
  });

  // 3. Optional gentle Yahoo Finance Chart enrichment (low concurrency to avoid 429) for 2Y historical OHLCV around expired lock-ins
  const histTargets: QuoteRequestItem[] = companiesList
    .filter((c) => c.currentSharePrice == null || eventsList.some((ev) => ev.companyId === c.id))
    .slice(0, 12)
    .map((c) => {
      const cId = String(c.id);
      const expiryDates = eventsList
        .filter((ev) => String(ev.companyId) === cId)
        .map((ev) => String(ev.lockinExpiryDate))
        .slice(0, 4);
      return {
        id: cId,
        ticker: String(c.ticker),
        country: c.country as 'India' | 'USA',
        exchange: String(c.exchange),
        expiryDates,
      };
    });

  const liveQuotes = await runWithConcurrency(histTargets, 2, (q) => fetchYahooQuote(q, force));
  const quoteById = new Map(liveQuotes.map((q) => [q.id, q]));

  for (const comp of companiesList) {
    const q = quoteById.get(String(comp.id));
    if (!q) continue;
    if (comp.currentSharePrice == null && q.currentSharePrice != null) {
      comp.currentSharePrice = q.currentSharePrice;
    }
    if (comp.avgDailyVolume == null && q.avgDailyVolume != null) {
      comp.avgDailyVolume = q.avgDailyVolume;
    }
  }

  for (const ev of eventsList) {
    const q = quoteById.get(String(ev.companyId));
    const hist = q?.historicalByExpiry[String(ev.lockinExpiryDate)];
    if (hist) {
      ev.priceBefore30d = hist.priceBefore30d;
      ev.priceOnExpiry = hist.priceOnExpiry;
      ev.priceAfter7d = hist.priceAfter7d;
      ev.priceAfter30d = hist.priceAfter30d;
      ev.volumeBeforeAvg = hist.volumeBeforeAvg;
      ev.volumeAfterAvg = hist.volumeAfterAvg;
    }
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      serverDate: new Date().toISOString().slice(0, 10),
      mode: 'direct-website-scanner',
      scannedSites: [
        'stockanalysis.com/ipos/lockups/',
        'chittorgarh.com/report/anchor-investor-lock-in-end-dates/156/',
        'zerodha.com/ipo/',
        'screener.in/company/',
      ],
      allowedCustomScanDomains: ALLOWED_SCAN_DOMAINS,
    });
  });

  // 1. Live Exchange Quotes + 2Y Historical OHLCV Around Expiry Dates
  app.post('/api/live/quotes', async (req: Request, res: Response) => {
    try {
      const body = req.body as { symbols?: unknown; force?: unknown };
      if (!Array.isArray(body?.symbols) || body.symbols.length === 0) {
        res.status(400).json({ error: 'symbols array is required.' });
        return;
      }
      if (body.symbols.length > 60) {
        res.status(400).json({ error: 'Maximum 60 symbols per quote batch.' });
        return;
      }

      const force = Boolean(body.force);
      const validItems: QuoteRequestItem[] = [];

      for (const raw of body.symbols) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        const id = String(r.id || '').trim().slice(0, 128);
        const ticker = String(r.ticker || '').trim().toUpperCase();
        const country = String(r.country || '');
        const exchange = String(r.exchange || '');
        if (!id || !TICKER_REGEX.test(ticker) || !VALID_COUNTRIES.has(country)) continue;

        const expiryDates = Array.isArray(r.expiryDates)
          ? r.expiryDates
              .map((d) => String(d || '').trim())
              .filter((d) => ISO_DATE_REGEX.test(d))
              .slice(0, 6)
          : [];

        validItems.push({
          id,
          ticker,
          country: country as 'India' | 'USA',
          exchange: VALID_EXCHANGES.has(exchange)
            ? exchange
            : country === 'India'
              ? 'NSE'
              : 'NASDAQ',
          expiryDates,
        });
      }

      const quotes = await runWithConcurrency(validItems, 8, (item) =>
        fetchYahooQuote(item, force)
      );

      res.json({
        fetchedAt: new Date().toISOString(),
        quotes,
      });
    } catch (err) {
      console.error('/api/live/quotes error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch live exchange quotes.',
      });
    }
  });

  // 2. Direct Multi-Website Lock-in Scanner (Zero API Key — Real HTML Scraping)
  app.post('/api/live/discover', async (req: Request, res: Response) => {
    try {
      const body = req.body as { market?: unknown; query?: unknown; force?: unknown };
      const marketRaw = String(body?.market || 'Both');
      const market: 'Both' | 'India' | 'USA' =
        marketRaw === 'India' || marketRaw === 'USA' ? marketRaw : 'Both';
      const customQuery =
        typeof body?.query === 'string' ? body.query.trim().slice(0, 120) : '';
      const force = Boolean(body?.force);

      const todayIso = new Date().toISOString().slice(0, 10);
      const cacheKey = `${todayIso}:${market}:${customQuery.toLowerCase()}`;
      const cached = discoverCache.get(cacheKey);
      if (!force && cached && cached.expiresAt > Date.now()) {
        res.json(cached.data);
        return;
      }

      const companyMap = new Map<string, Record<string, unknown>>();
      const eventMap = new Map<string, Record<string, unknown>>();
      const sourcesMap = new Map<string, ScannedSource>();

      // Scan live public India & US lock-in websites concurrently (zero API key required)
      const [usBundle, indiaChittorgarh, indiaZerodha] = await Promise.all([
        market === 'India'
          ? Promise.resolve({ companies: [], events: [], sources: [] })
          : scrapeStockAnalysisUsLockups(todayIso, customQuery),
        market === 'USA'
          ? Promise.resolve({ companies: [], events: [], sources: [] })
          : scrapeChittorgarhIndiaLockins(todayIso, customQuery),
        market === 'USA'
          ? Promise.resolve({ companies: [], events: [], sources: [] })
          : scrapeZerodhaIndiaIpos(todayIso, customQuery),
      ]);

      for (const bundle of [usBundle, indiaChittorgarh, indiaZerodha]) {
        for (const c of bundle.companies) {
          const cid = String(c.id);
          if (!companyMap.has(cid)) companyMap.set(cid, c);
        }
        for (const e of bundle.events) {
          eventMap.set(String(e.id), e);
        }
        for (const s of bundle.sources) {
          sourcesMap.set(s.url, s);
        }
      }

      // If custom ticker lookup had no match on primary scraped pages, check SEC EDGAR + Screener.in + Yahoo Equity Search
      if (customQuery && companyMap.size === 0) {
        const [secFallback, screenerDirect, eq] = await Promise.all([
          fetchSecEdgarSingleQuery(todayIso, customQuery),
          scrapeScreenerIndiaCompany(customQuery),
          searchYahooEquity(customQuery),
        ]);

        for (const c of secFallback.companies) companyMap.set(String(c.id), c);
        for (const e of secFallback.events) eventMap.set(String(e.id), e);
        for (const s of secFallback.sources) sourcesMap.set(s.url, s);

        if (companyMap.size === 0 && screenerDirect) {
          const ticker = customQuery.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '').slice(0, 20);
          if (ticker && TICKER_REGEX.test(ticker)) {
            const id = sanitizeId(`in_${ticker}`);
            companyMap.set(id, {
              id,
              companyName: screenerDirect.companyName || ticker,
              ticker,
              country: 'India',
              exchange: 'NSE',
              ipoType: 'Mainboard',
              sector: 'Not Disclosed',
              ipoListingDate: 'Not Disclosed',
              ipoOfferPrice: null,
              currency: 'INR',
              currentSharePrice: screenerDirect.currentPriceInr,
              marketCap: screenerDirect.marketCapInr,
              totalOutstandingShares: null,
              publicFloatShares: null,
              avgDailyVolume: null,
              corporateActionFactor: 1,
              corporateActionNotes: 'None reported.',
              officialIrUrl: screenerDirect.sourceUrl,
              exchangeFilingUrl: screenerDirect.sourceUrl,
              dataVerifiedDate: todayIso,
              visibility: 'public',
              createdBy: 'web_scan_screener',
              isCurated: false,
            });
            sourcesMap.set(screenerDirect.sourceUrl, {
              title: `Screener.in — ${screenerDirect.companyName || ticker}`,
              url: screenerDirect.sourceUrl,
              site: 'screener.in',
              recordsFound: 1,
            });
          }
        } else if (companyMap.size === 0 && eq) {
          const id = sanitizeId(`${eq.country === 'India' ? 'in' : 'us'}_${eq.ticker}`);
          companyMap.set(id, {
            id,
            companyName: eq.companyName,
            ticker: eq.ticker,
            country: eq.country,
            exchange: eq.exchange,
            ipoType: eq.country === 'India' ? 'Mainboard' : 'Traditional IPO',
            sector: eq.sector,
            ipoListingDate: 'Not Disclosed',
            ipoOfferPrice: null,
            currency: eq.country === 'India' ? 'INR' : 'USD',
            currentSharePrice: null,
            marketCap: null,
            totalOutstandingShares: null,
            publicFloatShares: null,
            avgDailyVolume: null,
            corporateActionFactor: 1,
            corporateActionNotes: 'None reported.',
            officialIrUrl: '',
            exchangeFilingUrl:
              eq.country === 'India'
                ? 'https://www.nseindia.com/companies-listing/corporate-filings-announcements'
                : 'https://www.sec.gov/edgar/searchedgar/companysearch',
            dataVerifiedDate: todayIso,
            visibility: 'public',
            createdBy: 'web_scan_lookup',
            isCurated: false,
          });
        }
      }

      const companiesList = Array.from(companyMap.values());
      const eventsList = Array.from(eventMap.values());

      await enrichBundleWithLiveMarketData(companiesList, eventsList, force);

      const payload = {
        fetchedAt: new Date().toISOString(),
        serverDate: todayIso,
        market,
        query: customQuery,
        companies: companiesList,
        events: eventsList,
        groundingSources: Array.from(sourcesMap.values()).slice(0, 24),
        advisory: null,
      };

      discoverCache.set(cacheKey, {
        expiresAt: Date.now() + DISCOVER_TTL_MS,
        data: payload,
      });

      res.json(payload);
    } catch (err) {
      console.error('/api/live/discover error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Website scanning failed.',
      });
    }
  });

  // 3. On-Demand Custom Public Financial Website Scanner (HTTPS + Allowlisted Financial Domains + Public-IP Guard)
  app.post('/api/live/scan-url', async (req: Request, res: Response) => {
    try {
      const body = req.body as { url?: unknown };
      const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
      if (!rawUrl || rawUrl.length > 500) {
        res.status(400).json({ error: 'A valid public financial webpage URL (https://...) is required.' });
        return;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const scanned = await scanCustomFinancialUrl(rawUrl, todayIso);

      await enrichBundleWithLiveMarketData(scanned.companies, scanned.events, true);

      res.json({
        fetchedAt: new Date().toISOString(),
        serverDate: todayIso,
        scannedUrl: scanned.scannedUrl,
        pageTitle: scanned.pageTitle,
        tablesFound: scanned.tablesFound,
        rowsExtracted: scanned.rowsExtracted,
        companies: scanned.companies,
        events: scanned.events,
        groundingSources: scanned.sources,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to scan webpage.';
      const isClientInputErr =
        msg.includes('not on the supported') ||
        msg.includes('valid website URL') ||
        msg.includes('Only HTTPS') ||
        msg.includes('not permitted') ||
        msg.includes('restricted network');
      res.status(isClientInputErr ? 400 : 502).json({ error: msg });
    }
  });

  // 4. Institutional Intraday Top 10 Winners & Top 10 Losers (India NSE/BSE + US NYSE/NASDAQ)
  app.post('/api/live/intraday-movers', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const marketRaw = String(body.market || 'Both');
      const market: ScanMarket =
        marketRaw === 'India' || marketRaw === 'USA' ? marketRaw : 'Both';
      const minVolumeRaw = Number(body.minVolume);
      const minVolume =
        Number.isFinite(minVolumeRaw) && minVolumeRaw >= 0 && minVolumeRaw <= 500_000_000
          ? Math.round(minVolumeRaw)
          : 500_000;
      const minPriceIndiaRaw = Number(body.minPriceIndia);
      const minPriceIndia =
        Number.isFinite(minPriceIndiaRaw) && minPriceIndiaRaw >= 0 && minPriceIndiaRaw <= 200_000
          ? minPriceIndiaRaw
          : 100;
      const minPriceUsRaw = Number(body.minPriceUs);
      const minPriceUs =
        Number.isFinite(minPriceUsRaw) && minPriceUsRaw >= 0 && minPriceUsRaw <= 50_000
          ? minPriceUsRaw
          : 10;
      const exchRaw = String(body.exchange || 'All');
      const exchange = ['All', 'NSE', 'BSE', 'NYSE', 'NASDAQ'].includes(exchRaw)
        ? exchRaw
        : 'All';
      const force = Boolean(body.force);

      const cacheKey = `movers:${market}:${minVolume}:${minPriceIndia}:${minPriceUs}:${exchange}`;
      const cached = intradayCache.get(cacheKey);
      if (!force && cached && cached.expiresAt > Date.now()) {
        res.json(cached.data);
        return;
      }

      const data = await scanIntradayMovers({
        market,
        minVolume,
        minPriceIndia,
        minPriceUs,
        exchange,
      });

      intradayCache.set(cacheKey, {
        expiresAt: Date.now() + INTRADAY_TTL_MS,
        data,
      });
      res.json(data);
    } catch (err) {
      console.error('/api/live/intraday-movers error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to scan live intraday movers.',
      });
    }
  });

  // 5. Institutional 52-Week High Proximity Scanner (0%–10% Below 52W High — India + US)
  app.post('/api/live/near-52w-high', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const marketRaw = String(body.market || 'Both');
      const market: ScanMarket =
        marketRaw === 'India' || marketRaw === 'USA' ? marketRaw : 'Both';
      const minVolumeRaw = Number(body.minVolume);
      const minVolume =
        Number.isFinite(minVolumeRaw) && minVolumeRaw >= 0 && minVolumeRaw <= 500_000_000
          ? Math.round(minVolumeRaw)
          : 500_000;
      const minPriceIndiaRaw = Number(body.minPriceIndia);
      const minPriceIndia =
        Number.isFinite(minPriceIndiaRaw) && minPriceIndiaRaw >= 0 && minPriceIndiaRaw <= 200_000
          ? minPriceIndiaRaw
          : 100;
      const minPriceUsRaw = Number(body.minPriceUs);
      const minPriceUs =
        Number.isFinite(minPriceUsRaw) && minPriceUsRaw >= 0 && minPriceUsRaw <= 50_000
          ? minPriceUsRaw
          : 10;
      const maxDistRaw = Number(body.maxDistancePct);
      const maxDistancePct =
        Number.isFinite(maxDistRaw) && maxDistRaw >= 1 && maxDistRaw <= 25 ? maxDistRaw : 10;
      const capFilter =
        String(body.capFilter || 'large_mid') === 'large_only' ? 'large_only' : 'large_mid';
      const force = Boolean(body.force);

      const cacheKey = `52w:${market}:${minVolume}:${minPriceIndia}:${minPriceUs}:${maxDistancePct}:${capFilter}`;
      const cached = intradayCache.get(cacheKey);
      if (!force && cached && cached.expiresAt > Date.now()) {
        res.json(cached.data);
        return;
      }

      const data = await scanNear52wHigh({
        market,
        minVolume,
        minPriceIndia,
        minPriceUs,
        maxDistancePct,
        capFilter,
      });

      intradayCache.set(cacheKey, {
        expiresAt: Date.now() + INTRADAY_TTL_MS,
        data,
      });
      res.json(data);
    } catch (err) {
      console.error('/api/live/near-52w-high error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to scan 52-week high candidates.',
      });
    }
  });

  // 6. Global Market Mood Dashboard (US, India, Gold, Silver, Crypto Live Sentiment Gauges + 1Y History)
  app.get('/api/live/market-mood', async (req: Request, res: Response) => {
    try {
      const force = req.query.force === 'true' || req.query.force === '1';
      const cacheKey = 'global_market_mood_v1';
      const cached = intradayCache.get(cacheKey);
      if (!force && cached && cached.expiresAt > Date.now()) {
        res.json(cached.data);
        return;
      }

      const data = await fetchGlobalMarketMood();
      intradayCache.set(cacheKey, {
        expiresAt: Date.now() + INTRADAY_TTL_MS,
        data,
      });
      res.json(data);
    } catch (err) {
      console.error('/api/live/market-mood error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to load live Global Market Mood data.',
      });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UnlockLedger server running on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
