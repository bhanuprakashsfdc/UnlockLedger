import fs from 'node:fs';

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
  date: string; // YYYY-MM-DD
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

const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const TV_HEADERS = {
  'User-Agent': UA,
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Origin: 'https://www.tradingview.com',
  Referer: 'https://www.tradingview.com/',
};

const SNAPSHOT_FILE = '/tmp/unlockledger-global-mood-last.json';
let lastVerifiedSnapshot: GlobalMarketMoodResponse | null = null;

function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function classifySentiment(score: number): {
  label: SentimentLabel;
  interpretation: string;
} {
  const s = clampScore(score);
  if (s <= 20) return { label: 'Extreme Fear', interpretation: 'Very pessimistic' };
  if (s <= 40) return { label: 'Fear', interpretation: 'Negative sentiment' };
  if (s <= 59) return { label: 'Neutral', interpretation: 'Mixed sentiment' };
  if (s <= 79) return { label: 'Greed', interpretation: 'Positive sentiment' };
  return { label: 'Extreme Greed', interpretation: 'Excessive optimism' };
}

function fmtSigned(val: number | null, suffix = '%'): string {
  if (val == null) return 'N/A';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}${suffix}`;
}

function fmtUsd(val: number | null, decimals = 2): string {
  if (val == null) return 'Unavailable';
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function fmtPts(val: number | null, locale: 'en-US' | 'en-IN' = 'en-US'): string {
  if (val == null) return 'Unavailable';
  return val.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function isSafeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString().slice(0, 500) : '';
  } catch {
    return '';
  }
}

interface TvAssetQuote {
  symbol: string;
  close: number | null;
  change1d: number | null;
  change1w: number | null;
  change1m: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  rsi: number | null;
  atr: number | null;
  high52w: number | null;
  low52w: number | null;
  dayHigh: number | null;
  dayLow: number | null;
}

async function fetchTvQuotesMap(): Promise<Map<string, TvAssetQuote>> {
  const map = new Map<string, TvAssetQuote>();
  const tickers = [
    'AMEX:SPY',
    'NASDAQ:NDX',
    'NASDAQ:QQQ',
    'CBOE:VIX',
    'TVC:VIX',
    'NSE:NIFTY',
    'BSE:SENSEX',
    'NSE:INDIAVIX',
    'TVC:GOLD',
    'OANDA:XAUUSD',
    'TVC:SILVER',
    'OANDA:XAGUSD',
    'TVC:DXY',
    'TVC:US10Y',
    'CRYPTO:BTCUSD',
    'CRYPTO:ETHUSD',
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  try {
    const resp = await fetch('https://scanner.tradingview.com/global/scan', {
      method: 'POST',
      signal: controller.signal,
      headers: TV_HEADERS,
      body: JSON.stringify({
        symbols: { tickers },
        columns: [
          'name',
          'close',
          'change',
          'Perf.W',
          'Perf.1M',
          'SMA20',
          'SMA50',
          'SMA200',
          'RSI',
          'ATR',
          'price_52_week_high',
          'price_52_week_low',
          'high',
          'low',
        ],
      }),
    });
    if (!resp.ok) return map;
    const json = (await resp.json()) as { data?: Array<{ s: string; d: unknown[] }> };
    for (const row of json.data || []) {
      const d = row.d || [];
      map.set(row.s, {
        symbol: row.s,
        close: toNum(d[1]),
        change1d: toNum(d[2]),
        change1w: toNum(d[3]),
        change1m: toNum(d[4]),
        sma20: toNum(d[5]),
        sma50: toNum(d[6]),
        sma200: toNum(d[7]),
        rsi: toNum(d[8]),
        atr: toNum(d[9]),
        high52w: toNum(d[10]),
        low52w: toNum(d[11]),
        dayHigh: toNum(d[12]),
        dayLow: toNum(d[13]),
      });
    }
  } catch (err) {
    console.warn('Market mood TV quotes warning:', err instanceof Error ? err.message : err);
  } finally {
    clearTimeout(timeout);
  }
  return map;
}

interface BreadthSnapshot {
  advancing: number;
  declining: number;
  ratio: number;
  pctAdvancing: number;
}

async function fetchMarketBreadth(): Promise<{
  india: BreadthSnapshot | null;
  us: BreadthSnapshot | null;
}> {
  const countScan = async (
    endpoint: 'india' | 'america',
    exchanges: string[],
    op: 'greater' | 'less'
  ): Promise<number | null> => {
    try {
      const resp = await fetch(`https://scanner.tradingview.com/${endpoint}/scan`, {
        method: 'POST',
        headers: TV_HEADERS,
        signal: AbortSignal.timeout(5500),
        body: JSON.stringify({
          filter: [
            { left: 'exchange', operation: 'in_range', right: exchanges },
            { left: 'type', operation: 'equal', right: 'stock' },
            { left: 'change', operation: op, right: 0 },
          ],
          range: [0, 1],
        }),
      });
      if (!resp.ok) return null;
      const j = (await resp.json()) as { totalCount?: number };
      return typeof j.totalCount === 'number' ? j.totalCount : null;
    } catch {
      return null;
    }
  };

  const [inAdv, inDec, usAdv, usDec] = await Promise.all([
    countScan('india', ['NSE'], 'greater'),
    countScan('india', ['NSE'], 'less'),
    countScan('america', ['NYSE', 'NASDAQ'], 'greater'),
    countScan('america', ['NYSE', 'NASDAQ'], 'less'),
  ]);

  const toBreadth = (adv: number | null, dec: number | null): BreadthSnapshot | null => {
    if (adv == null || dec == null || adv + dec === 0) return null;
    return {
      advancing: adv,
      declining: dec,
      ratio: round2(adv / Math.max(1, dec)),
      pctAdvancing: round2((adv / (adv + dec)) * 100),
    };
  };

  return {
    india: toBreadth(inAdv, inDec),
    us: toBreadth(usAdv, usDec),
  };
}

interface CnnFearGreedResult {
  score: number;
  timestamp: string;
  previousClose: number | null;
  previous1Week: number | null;
  previous1Month: number | null;
  previous1Year: number | null;
  putCallScore: number | null;
  putCallRating: string | null;
  vixScore: number | null;
  breadthScore: number | null;
  safeHavenScore: number | null;
  junkBondScore: number | null;
  history: Map<string, number>;
}

async function fetchCnnFearGreed(): Promise<CnnFearGreedResult | null> {
  try {
    const resp = await fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        Referer: 'https://www.cnn.com/markets/fear-and-greed',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      fear_and_greed?: {
        score?: number;
        timestamp?: string;
        previous_close?: number;
        previous_1_week?: number;
        previous_1_month?: number;
        previous_1_year?: number;
      };
      fear_and_greed_historical?: {
        data?: Array<{ x?: number; y?: number }>;
      };
      put_call_options?: { score?: number; rating?: string };
      market_volatility_vix?: { score?: number };
      stock_price_breadth?: { score?: number };
      safe_haven_demand?: { score?: number };
      junk_bond_demand?: { score?: number };
    };

    const fg = json.fear_and_greed;
    if (!fg || typeof fg.score !== 'number' || !Number.isFinite(fg.score)) return null;

    const history = new Map<string, number>();
    for (const pt of json.fear_and_greed_historical?.data || []) {
      if (typeof pt.x === 'number' && typeof pt.y === 'number' && Number.isFinite(pt.y)) {
        const d = new Date(pt.x).toISOString().slice(0, 10);
        history.set(d, clampScore(pt.y));
      }
    }

    return {
      score: clampScore(fg.score),
      timestamp: fg.timestamp || new Date().toISOString(),
      previousClose: toNum(fg.previous_close) != null ? clampScore(fg.previous_close!) : null,
      previous1Week: toNum(fg.previous_1_week) != null ? clampScore(fg.previous_1_week!) : null,
      previous1Month: toNum(fg.previous_1_month) != null ? clampScore(fg.previous_1_month!) : null,
      previous1Year: toNum(fg.previous_1_year) != null ? clampScore(fg.previous_1_year!) : null,
      putCallScore: toNum(json.put_call_options?.score) != null ? clampScore(json.put_call_options!.score!) : null,
      putCallRating: json.put_call_options?.rating || null,
      vixScore: toNum(json.market_volatility_vix?.score) != null ? clampScore(json.market_volatility_vix!.score!) : null,
      breadthScore: toNum(json.stock_price_breadth?.score) != null ? clampScore(json.stock_price_breadth!.score!) : null,
      safeHavenScore: toNum(json.safe_haven_demand?.score) != null ? clampScore(json.safe_haven_demand!.score!) : null,
      junkBondScore: toNum(json.junk_bond_demand?.score) != null ? clampScore(json.junk_bond_demand!.score!) : null,
      history,
    };
  } catch (err) {
    console.warn('CNN Fear & Greed warning:', err instanceof Error ? err.message : err);
    return null;
  }
}

interface CryptoFngResult {
  score: number;
  timestamp: string;
  history: Map<string, number>;
}

async function fetchAlternativeMeCryptoFng(): Promise<CryptoFngResult | null> {
  try {
    const resp = await fetch('https://api.alternative.me/fng/?limit=366&format=json', {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      data?: Array<{ value?: string; timestamp?: string }>;
    };
    const rows = json.data || [];
    if (rows.length === 0) return null;

    const latestScore = Number(rows[0].value);
    if (!Number.isFinite(latestScore)) return null;

    const latestTsSec = Number(rows[0].timestamp);
    const timestamp = Number.isFinite(latestTsSec)
      ? new Date(latestTsSec * 1000).toISOString()
      : new Date().toISOString();

    const history = new Map<string, number>();
    for (const row of rows) {
      const v = Number(row.value);
      const ts = Number(row.timestamp);
      if (Number.isFinite(v) && Number.isFinite(ts)) {
        const iso = new Date(ts * 1000).toISOString().slice(0, 10);
        history.set(iso, clampScore(v));
      }
    }

    return { score: clampScore(latestScore), timestamp, history };
  } catch (err) {
    console.warn('Alternative.me FNG warning:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function fetchCoinGeckoGlobal(): Promise<{
  btcDominance: number | null;
  totalMarketCapUsd: number | null;
  marketCapChange24hPct: number | null;
} | null> {
  try {
    const resp = await fetch('https://api.coingecko.com/api/v3/global', {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(6500),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      data?: {
        market_cap_percentage?: { btc?: number };
        total_market_cap?: { usd?: number };
        market_cap_change_percentage_24h_usd?: number;
      };
    };
    const d = json.data;
    if (!d) return null;
    return {
      btcDominance: toNum(d.market_cap_percentage?.btc) != null ? round2(d.market_cap_percentage!.btc!) : null,
      totalMarketCapUsd: toNum(d.total_market_cap?.usd) != null ? Math.round(d.total_market_cap!.usd!) : null,
      marketCapChange24hPct:
        toNum(d.market_cap_change_percentage_24h_usd) != null
          ? round2(d.market_cap_change_percentage_24h_usd!)
          : null,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches 1Y+ daily closes from StockAnalysis public ETF chart endpoint (GLD, SLV, INDA)
 * and computes a transparent daily historical sentiment series using SMA20/50/200 deviation,
 * 14-day RSI, and 20-day momentum, anchored to today's live composite score.
 */
async function fetchStockAnalysisHistorySeries(
  etfSymbol: 'gld' | 'slv' | 'inda',
  anchorTodayScore: number,
  todayIso: string
): Promise<Map<string, number>> {
  const history = new Map<string, number>();
  try {
    const resp = await fetch(
      `https://stockanalysis.com/api/symbol/e/${etfSymbol}/history?type=chart`,
      {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!resp.ok) return history;
    const json = (await resp.json()) as { data?: Array<[number, number]> };
    const pts = (json.data || []).filter(
      (p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' && p[1] > 0
    );
    if (pts.length < 60) return history;

    // Keep last ~470 trading days (200-day warmup + ~270 days of 1Y history)
    const slice = pts.slice(-470);
    const closes = slice.map((p) => p[1]);

    const rawScores: Array<{ date: string; score: number }> = [];
    for (let i = 50; i < slice.length; i++) {
      const c = closes[i];
      const sma20 =
        closes.slice(i - 20, i).reduce((a, b) => a + b, 0) / 20;
      const sma50 =
        closes.slice(i - 50, i).reduce((a, b) => a + b, 0) / 50;
      const win200 = closes.slice(Math.max(0, i - 200), i);
      const sma200 = win200.reduce((a, b) => a + b, 0) / win200.length;

      // 14-day RSI
      let gains = 0;
      let losses = 0;
      for (let k = i - 13; k <= i; k++) {
        const diff = closes[k] - closes[k - 1];
        if (diff > 0) gains += diff;
        else losses += Math.abs(diff);
      }
      const rs = losses === 0 ? 100 : gains / losses;
      const rsi = 100 - 100 / (1 + rs);

      const mom20 = ((c - closes[i - 20]) / closes[i - 20]) * 100;
      const dev20 = ((c - sma20) / sma20) * 100;
      const dev50 = ((c - sma50) / sma50) * 100;
      const dev200 = ((c - sma200) / sma200) * 100;

      // Composite technical sentiment 0-100
      const maScore = 50 + dev20 * 2.2 + dev50 * 1.4 + dev200 * 0.7;
      const momScore = 50 + mom20 * 2.2;
      const blended = rsi * 0.4 + clampScore(maScore) * 0.35 + clampScore(momScore) * 0.25;

      const dateIso = new Date(slice[i][0]).toISOString().slice(0, 10);
      rawScores.push({ date: dateIso, score: clampScore(blended) });
    }

    // Smoothly anchor the latest point to today's full multi-indicator composite score
    const recent = rawScores.slice(-265);
    if (recent.length > 0) {
      const lastRaw = recent[recent.length - 1].score;
      const offset = anchorTodayScore - lastRaw;
      for (let i = 0; i < recent.length; i++) {
        // Apply decaying anchor alignment only over the trailing 14 days so long-term curve remains pure
        const distFromEnd = recent.length - 1 - i;
        const weight = distFromEnd < 14 ? (14 - distFromEnd) / 14 : 0;
        history.set(recent[i].date, clampScore(recent[i].score + offset * weight));
      }
    }
    history.set(todayIso, clampScore(anchorTodayScore));
  } catch (err) {
    console.warn(`History fetch warning (${etfSymbol}):`, err instanceof Error ? err.message : err);
  }
  return history;
}

async function fetchAssetNewsRss(queryText: string): Promise<MoodNewsItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    queryText
  )}&hl=en-US&gl=US&ceid=US:en`;
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const out: MoodNewsItem[] = [];

    for (const item of items.slice(0, 4)) {
      const titleRaw =
        item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1] || '';
      const linkRaw = item.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
      const pubRaw = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
      const sourceRaw = item.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || 'Market News';

      const cleanTitle = titleRaw
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+-\s+[^-]+$/, '')
        .trim();
      const safeUrl = isSafeHttpUrl(linkRaw);
      if (!cleanTitle || !safeUrl) continue;

      const pubIso = pubRaw && !Number.isNaN(Date.parse(pubRaw))
        ? new Date(pubRaw).toISOString()
        : new Date().toISOString();

      out.push({
        title: cleanTitle.slice(0, 140),
        source: sourceRaw.replace(/&amp;/g, '&').trim().slice(0, 60),
        url: safeUrl,
        publishedAt: pubIso,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function getScoreDeltaFromHistory(
  history: Map<string, number>,
  currentScore: number,
  daysAgo: number,
  todayIso: string
): number | null {
  const targetMs = Date.parse(`${todayIso}T00:00:00Z`) - daysAgo * 86400000;
  let bestDiff = Infinity;
  let bestVal: number | null = null;

  for (const [d, val] of history.entries()) {
    const ms = Date.parse(`${d}T00:00:00Z`);
    if (!Number.isFinite(ms)) continue;
    const diff = Math.abs(ms - targetMs);
    if (diff < bestDiff && diff <= 5 * 86400000) {
      bestDiff = diff;
      bestVal = val;
    }
  }
  return bestVal != null ? Math.round(currentScore - bestVal) : null;
}

function computeMaScore(q: TvAssetQuote | undefined): number {
  if (!q || q.close == null) return 50;
  let score = 50;
  if (q.sma20) score += ((q.close - q.sma20) / q.sma20) * 220;
  if (q.sma50) score += ((q.close - q.sma50) / q.sma50) * 140;
  if (q.sma200) score += ((q.close - q.sma200) / q.sma200) * 80;
  return clampScore(score);
}

function computeSupportResistance(
  q: TvAssetQuote | undefined,
  formatFn: (v: number | null) => string
): AssetSupportResistance {
  if (!q || q.close == null) {
    return {
      support1: 'Unavailable',
      support2: 'Unavailable',
      resistance1: 'Unavailable',
      resistance2: 'Unavailable',
      note: 'Live moving averages unavailable.',
    };
  }
  const c = q.close;
  const candidates = [q.dayLow, q.sma20, q.sma50, q.sma200, q.low52w, q.dayHigh, q.high52w]
    .filter((v): v is number => v != null && Number.isFinite(v) && v > 0);

  const supports = candidates.filter((v) => v < c * 0.998).sort((a, b) => b - a);
  const resistances = candidates.filter((v) => v > c * 1.002).sort((a, b) => a - b);

  const s1 = supports[0] ?? (q.atr ? c - q.atr * 1.5 : c * 0.97);
  const s2 = supports[1] ?? (q.atr ? c - q.atr * 3.0 : c * 0.94);
  const r1 = resistances[0] ?? (q.atr ? c + q.atr * 1.5 : c * 1.03);
  const r2 = resistances[1] ?? (q.atr ? c + q.atr * 3.0 : c * 1.06);

  return {
    support1: formatFn(s1),
    support2: formatFn(s2),
    resistance1: formatFn(r1),
    resistance2: formatFn(r2),
    note: `Derived from live SMA20 (${formatFn(q.sma20)}), SMA50 (${formatFn(q.sma50)}), SMA200 (${formatFn(q.sma200)}), and 52W range.`,
  };
}

function deriveTrendDirection(delta7d: number | null): 'improving' | 'weakening' | 'flat' {
  if (delta7d == null) return 'flat';
  if (delta7d >= 3) return 'improving';
  if (delta7d <= -3) return 'weakening';
  return 'flat';
}

export async function fetchGlobalMarketMood(): Promise<GlobalMarketMoodResponse> {
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  // Load persisted last verified snapshot on cold start if available
  if (!lastVerifiedSnapshot && fs.existsSync(SNAPSHOT_FILE)) {
    try {
      lastVerifiedSnapshot = JSON.parse(
        fs.readFileSync(SNAPSHOT_FILE, 'utf-8')
      ) as GlobalMarketMoodResponse;
    } catch {
      lastVerifiedSnapshot = null;
    }
  }

  // Parallel live fetches across all permitted public data providers
  const [
    tvQuotes,
    breadth,
    cnnFng,
    cryptoFng,
    cgGlobal,
    usNews,
    indiaNews,
    goldNews,
    silverNews,
    cryptoNews,
  ] = await Promise.all([
    fetchTvQuotesMap(),
    fetchMarketBreadth(),
    fetchCnnFearGreed(),
    fetchAlternativeMeCryptoFng(),
    fetchCoinGeckoGlobal(),
    fetchAssetNewsRss('S&P 500 Nasdaq VIX US stock market sentiment when:3d'),
    fetchAssetNewsRss('Nifty 50 Sensex India VIX FII DII NSE stock market when:3d'),
    fetchAssetNewsRss('Gold price XAU USD Federal Reserve dollar safe haven when:3d'),
    fetchAssetNewsRss('Silver price XAG USD industrial demand precious metals when:3d'),
    fetchAssetNewsRss('Bitcoin Ethereum crypto market sentiment ETF flows when:3d'),
  ]);

  const spy = tvQuotes.get('AMEX:SPY');
  const ndx = tvQuotes.get('NASDAQ:NDX');
  const vix = tvQuotes.get('CBOE:VIX') || tvQuotes.get('TVC:VIX');
  const nifty = tvQuotes.get('NSE:NIFTY');
  const sensex = tvQuotes.get('BSE:SENSEX');
  const indiaVix = tvQuotes.get('NSE:INDIAVIX');
  const gold = tvQuotes.get('TVC:GOLD') || tvQuotes.get('OANDA:XAUUSD');
  const silver = tvQuotes.get('TVC:SILVER') || tvQuotes.get('OANDA:XAGUSD');
  const dxy = tvQuotes.get('TVC:DXY');
  const us10y = tvQuotes.get('TVC:US10Y');
  const btc = tvQuotes.get('CRYPTO:BTCUSD');
  const eth = tvQuotes.get('CRYPTO:ETHUSD');

  const prevById = new Map((lastVerifiedSnapshot?.assets || []).map((a) => [a.id, a]));

  // ---------------- 1. US STOCK MARKET ----------------
  const usCalculatedFallback = (() => {
    const ma = computeMaScore(spy);
    const vixScore = vix?.close != null ? clampScore(100 - (vix.close - 11) * 3.5) : 50;
    const breadthSc = breadth.us ? clampScore(breadth.us.pctAdvancing) : 50;
    const rsiSc = spy?.rsi ?? 50;
    return clampScore(ma * 0.3 + vixScore * 0.3 + breadthSc * 0.2 + rsiSc * 0.2);
  })();

  const usHasLive = Boolean(cnnFng || spy?.close != null);
  const usScore = cnnFng ? cnnFng.score : usHasLive ? usCalculatedFallback : (prevById.get('us')?.score ?? 50);
  const usClass = classifySentiment(usScore);
  const usHistory = cnnFng?.history || new Map<string, number>([[todayIso, usScore]]);
  const usDelta7d =
    cnnFng?.previous1Week != null
      ? Math.round(usScore - cnnFng.previous1Week)
      : getScoreDeltaFromHistory(usHistory, usScore, 7, todayIso);
  const usDelta30d =
    cnnFng?.previous1Month != null
      ? Math.round(usScore - cnnFng.previous1Month)
      : getScoreDeltaFromHistory(usHistory, usScore, 30, todayIso);
  const usDelta1d =
    cnnFng?.previousClose != null ? Math.round(usScore - cnnFng.previousClose) : null;

  const usIndicators: MoodIndicatorItem[] = [
    {
      label: 'S&P 500 (SPY)',
      value: `${fmtUsd(spy?.close ?? null)} (${fmtSigned(spy?.change1d ?? null)})`,
      signal: (spy?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
    },
    {
      label: 'Nasdaq 100 (NDX)',
      value: `${fmtPts(ndx?.close ?? null)} (${fmtSigned(ndx?.change1d ?? null)})`,
      signal: (ndx?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
    },
    {
      label: 'CBOE VIX',
      value: vix?.close != null ? `${vix.close.toFixed(2)} (${fmtSigned(vix.change1w)} 1W)` : 'Unavailable',
      signal: vix?.close != null ? (vix.close < 18 ? 'positive' : vix.close > 22 ? 'negative' : 'neutral') : 'neutral',
    },
    {
      label: 'NYSE+NASDAQ Breadth',
      value: breadth.us
        ? `${breadth.us.advancing.toLocaleString()} Adv / ${breadth.us.declining.toLocaleString()} Dec (${breadth.us.ratio.toFixed(2)}x)`
        : 'Unavailable',
      signal: breadth.us ? (breadth.us.pctAdvancing >= 55 ? 'positive' : breadth.us.pctAdvancing <= 45 ? 'negative' : 'neutral') : 'neutral',
    },
    {
      label: 'Put/Call Sentiment',
      value: cnnFng?.putCallScore != null ? `${cnnFng.putCallScore}/100 (${cnnFng.putCallRating || 'CNN'})` : 'Unavailable',
      signal: cnnFng?.putCallScore != null ? (cnnFng.putCallScore >= 60 ? 'positive' : cnnFng.putCallScore <= 40 ? 'negative' : 'neutral') : 'neutral',
    },
    {
      label: 'US 10Y Yield',
      value: us10y?.close != null ? `${us10y.close.toFixed(2)}%` : 'Unavailable',
      signal: us10y?.close != null ? (us10y.close > 4.6 ? 'negative' : 'neutral') : 'neutral',
    },
  ];

  // ---------------- 2. INDIAN STOCK MARKET ----------------
  const niftyDist52w =
    nifty?.close != null && nifty?.high52w != null && nifty.high52w > 0
      ? round2(((nifty.high52w - nifty.close) / nifty.high52w) * 100)
      : null;

  const indiaScore = (() => {
    if (!nifty?.close) return prevById.get('india')?.score ?? 50;
    const momScore = clampScore(
      computeMaScore(nifty) * 0.55 + (nifty.rsi ?? 50) * 0.45
    );
    const vixScore =
      indiaVix?.close != null ? clampScore(100 - (indiaVix.close - 10.5) * 4.0) : 55;
    const breadthScore = breadth.india ? clampScore(breadth.india.pctAdvancing) : 50;
    const highProxScore =
      niftyDist52w != null ? clampScore(100 - niftyDist52w * 4.5) : 50;
    return clampScore(
      momScore * 0.3 + vixScore * 0.25 + breadthScore * 0.2 + highProxScore * 0.25
    );
  })();
  const indiaClass = classifySentiment(indiaScore);

  // ---------------- 3. GOLD (XAU/USD) ----------------
  const goldScore = (() => {
    if (!gold?.close) return prevById.get('gold')?.score ?? 50;
    const maSc = computeMaScore(gold);
    const rsiSc = gold.rsi ?? 50;
    const dxyInverse =
      dxy?.change1m != null ? clampScore(50 - dxy.change1m * 8) : 50;
    const yieldInverse =
      us10y?.close != null ? clampScore(50 - (us10y.close - 4.2) * 18) : 50;
    return clampScore(maSc * 0.35 + rsiSc * 0.3 + dxyInverse * 0.2 + yieldInverse * 0.15);
  })();
  const goldClass = classifySentiment(goldScore);

  // ---------------- 4. SILVER (XAG/USD) ----------------
  const goldSilverRatio =
    gold?.close != null && silver?.close != null && silver.close > 0
      ? round2(gold.close / silver.close)
      : null;

  const silverScore = (() => {
    if (!silver?.close) return prevById.get('silver')?.score ?? 50;
    const maSc = computeMaScore(silver);
    const rsiSc = silver.rsi ?? 50;
    const ratioScore =
      goldSilverRatio != null ? clampScore(100 - (goldSilverRatio - 62) * 2.1) : 50;
    const rangePos =
      silver.high52w && silver.low52w && silver.high52w > silver.low52w
        ? clampScore(((silver.close - silver.low52w) / (silver.high52w - silver.low52w)) * 100)
        : 50;
    return clampScore(maSc * 0.35 + rsiSc * 0.25 + ratioScore * 0.25 + rangePos * 0.15);
  })();
  const silverClass = classifySentiment(silverScore);

  // ---------------- 5. CRYPTOCURRENCY ----------------
  const cryptoFallback = (() => {
    if (!btc?.close) return prevById.get('crypto')?.score ?? 50;
    return clampScore(computeMaScore(btc) * 0.5 + (btc.rsi ?? 50) * 0.5);
  })();
  const cryptoScore = cryptoFng ? cryptoFng.score : cryptoFallback;
  const cryptoClass = classifySentiment(cryptoScore);
  const cryptoHistory = cryptoFng?.history || new Map<string, number>([[todayIso, cryptoScore]]);

  // Fetch 1-year daily historical series for India (INDA), Gold (GLD), Silver (SLV) in parallel
  const [indiaHistory, goldHistory, silverHistory] = await Promise.all([
    fetchStockAnalysisHistorySeries('inda', indiaScore, todayIso),
    fetchStockAnalysisHistorySeries('gld', goldScore, todayIso),
    fetchStockAnalysisHistorySeries('slv', silverScore, todayIso),
  ]);

  const indiaDelta1d = getScoreDeltaFromHistory(indiaHistory, indiaScore, 1, todayIso);
  const indiaDelta7d = getScoreDeltaFromHistory(indiaHistory, indiaScore, 7, todayIso);
  const indiaDelta30d = getScoreDeltaFromHistory(indiaHistory, indiaScore, 30, todayIso);

  const goldDelta1d = getScoreDeltaFromHistory(goldHistory, goldScore, 1, todayIso);
  const goldDelta7d = getScoreDeltaFromHistory(goldHistory, goldScore, 7, todayIso);
  const goldDelta30d = getScoreDeltaFromHistory(goldHistory, goldScore, 30, todayIso);

  const silverDelta1d = getScoreDeltaFromHistory(silverHistory, silverScore, 1, todayIso);
  const silverDelta7d = getScoreDeltaFromHistory(silverHistory, silverScore, 7, todayIso);
  const silverDelta30d = getScoreDeltaFromHistory(silverHistory, silverScore, 30, todayIso);

  const cryptoDelta1d = getScoreDeltaFromHistory(cryptoHistory, cryptoScore, 1, todayIso);
  const cryptoDelta7d = getScoreDeltaFromHistory(cryptoHistory, cryptoScore, 7, todayIso);
  const cryptoDelta30d = getScoreDeltaFromHistory(cryptoHistory, cryptoScore, 30, todayIso);

  const assets: AssetMoodData[] = [
    {
      id: 'us',
      name: 'US Stock Market',
      shortName: 'US Equities',
      benchmarkSymbol: 'SPY / NDX',
      benchmarkLabel: 'S&P 500 ETF (SPY)',
      score: usScore,
      label: usClass.label,
      interpretation: usClass.interpretation,
      scoreType: cnnFng ? 'Official Index' : 'Calculated Estimate',
      sourceName: cnnFng ? 'CNN Fear & Greed Index + CBOE VIX' : 'Calculated US Equity Composite',
      sourceUrl: 'https://www.cnn.com/markets/fear-and-greed',
      methodology: cnnFng
        ? 'Official 7-factor CNN Fear & Greed Index (S&P 500 momentum, 52W strength, McClellan breadth, Put/Call ratio, VIX, junk bond demand, safe-haven demand) supplemented by live SPY, NDX, CBOE VIX & NYSE/NASDAQ breadth.'
        : 'Custom fallback composite: SPY SMA20/50/200 momentum (30%), CBOE VIX regime (30%), NYSE+NASDAQ breadth (20%), RSI-14 (20%).',
      freshness: usHasLive ? 'Live' : 'Stale',
      lastUpdated: cnnFng?.timestamp || nowIso,
      price: spy?.close ?? prevById.get('us')?.price ?? null,
      priceFormatted: fmtUsd(spy?.close ?? prevById.get('us')?.price ?? null),
      currency: 'USD',
      change1dPct: spy?.change1d != null ? round2(spy.change1d) : null,
      change1wPct: spy?.change1w != null ? round2(spy.change1w) : null,
      change1mPct: spy?.change1m != null ? round2(spy.change1m) : null,
      scoreChange1d: usDelta1d,
      scoreChange7d: usDelta7d,
      scoreChange30d: usDelta30d,
      trendDirection: deriveTrendDirection(usDelta7d),
      indicators: usIndicators,
      positiveFactors: [
        breadth.us
          ? `Broad equity participation with ${breadth.us.advancing.toLocaleString()} advancing vs ${breadth.us.declining.toLocaleString()} declining NYSE/NASDAQ issues (${breadth.us.pctAdvancing.toFixed(1)}% positive).`
          : `SPY intraday session shift of ${fmtSigned(spy?.change1d ?? null)} supporting near-term stabilization.`,
        vix?.change1w != null && vix.change1w < 0
          ? `Implied volatility easing as CBOE VIX dropped ${vix.change1w.toFixed(1)}% over the past week to ${vix.close?.toFixed(2)}.`
          : `Weekly equity recovery with SPY ${fmtSigned(spy?.change1w ?? null)} and Nasdaq 100 ${fmtSigned(ndx?.change1w ?? null)}.`,
        usDelta7d != null && usDelta7d > 0
          ? `CNN Fear & Greed sentiment improved by +${usDelta7d} pts over the last 7 days, moving off extreme pessimism.`
          : `Contrarian washout conditions often build base support when official sentiment stays near ${usScore}/100.`,
      ],
      negativeFactors: [
        spy?.close && spy?.sma200 && spy.close < spy.sma200
          ? `SPY (${fmtUsd(spy.close)}) remains beneath its 200-day moving average (${fmtUsd(spy.sma200)}), keeping overhead institutional supply intact.`
          : `Trailing 1-month performance remains under pressure (SPY ${fmtSigned(spy?.change1m ?? null)}, NDX ${fmtSigned(ndx?.change1m ?? null)}).`,
        vix?.close != null && vix.close >= 20
          ? `CBOE VIX at ${vix.close.toFixed(2)} stays elevated above its 200-day baseline (${vix.sma200?.toFixed(2) ?? '18'}), signaling active hedging demand.`
          : `Options hedging remains defensive${cnnFng?.putCallScore != null ? ` (CNN Put/Call score: ${cnnFng.putCallScore}/100)` : ''}.`,
        us10y?.close != null
          ? `Elevated US 10-Year Treasury yield at ${us10y.close.toFixed(2)}% continues to pressure long-duration equity valuation multiples.`
          : 'Macro rate path uncertainty continues to cap multiple expansion.',
      ],
      supportResistance: computeSupportResistance(spy, (v) => fmtUsd(v)),
      news: usNews,
      upcomingEvents: [
        'US ISM Manufacturing & Services PMI releases',
        'US Non-Farm Payrolls (NFP) & Unemployment Rate report',
        'US CPI Inflation print & Federal Reserve FOMC rate guidance',
      ],
      shortTermOutlook: `US equities register ${usScore}/100 (${usClass.label})${
        usDelta7d != null ? `, shifting ${usDelta7d >= 0 ? '+' : ''}${usDelta7d} pts over 7 days` : ''
      }. Monitor whether SPY reclaims its 200-day SMA (${fmtUsd(spy?.sma200 ?? null)}) while VIX compresses below 20.`,
    },
    {
      id: 'india',
      name: 'Indian Stock Market',
      shortName: 'India Equities',
      benchmarkSymbol: 'NIFTY 50',
      benchmarkLabel: 'NSE Nifty 50',
      score: indiaScore,
      label: indiaClass.label,
      interpretation: indiaClass.interpretation,
      scoreType: 'Calculated Estimate',
      sourceName: 'NSE Nifty 50 / India VIX / NSE Breadth (Calculated)',
      sourceUrl: 'https://www.nseindia.com/market-data/live-market-indices',
      methodology:
        'Transparent custom India sentiment estimate (no official NSE composite index): Nifty 50 SMA20/50/200 & RSI momentum (30%), inverted India VIX regime (25%), Nifty 50 proximity to 52-week high (25%), and live NSE Advance/Decline breadth (20%).',
      freshness: nifty?.close != null ? 'Live' : 'Stale',
      lastUpdated: nowIso,
      price: nifty?.close ?? prevById.get('india')?.price ?? null,
      priceFormatted: fmtPts(nifty?.close ?? prevById.get('india')?.price ?? null, 'en-IN'),
      currency: 'PTS',
      change1dPct: nifty?.change1d != null ? round2(nifty.change1d) : null,
      change1wPct: nifty?.change1w != null ? round2(nifty.change1w) : null,
      change1mPct: nifty?.change1m != null ? round2(nifty.change1m) : null,
      scoreChange1d: indiaDelta1d,
      scoreChange7d: indiaDelta7d,
      scoreChange30d: indiaDelta30d,
      trendDirection: deriveTrendDirection(indiaDelta7d),
      indicators: [
        {
          label: 'Nifty 50',
          value: `${fmtPts(nifty?.close ?? null, 'en-IN')} (${fmtSigned(nifty?.change1d ?? null)})`,
          signal: (nifty?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'BSE Sensex',
          value: `${fmtPts(sensex?.close ?? null, 'en-IN')} (${fmtSigned(sensex?.change1d ?? null)})`,
          signal: (sensex?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'India VIX',
          value: indiaVix?.close != null ? `${indiaVix.close.toFixed(2)} (${fmtSigned(indiaVix.change1d)})` : 'Unavailable',
          signal: indiaVix?.close != null ? (indiaVix.close < 15 ? 'positive' : indiaVix.close > 20 ? 'negative' : 'neutral') : 'neutral',
        },
        {
          label: 'NSE Adv/Dec Breadth',
          value: breadth.india
            ? `${breadth.india.advancing.toLocaleString('en-IN')} Adv / ${breadth.india.declining.toLocaleString('en-IN')} Dec (${breadth.india.ratio.toFixed(2)}x)`
            : 'Unavailable',
          signal: breadth.india ? (breadth.india.pctAdvancing >= 55 ? 'positive' : breadth.india.pctAdvancing <= 45 ? 'negative' : 'neutral') : 'neutral',
        },
        {
          label: 'Dist. from 52W High',
          value: niftyDist52w != null ? `-${niftyDist52w.toFixed(2)}% (52W: ${fmtPts(nifty?.high52w ?? null, 'en-IN')})` : 'Unavailable',
          signal: niftyDist52w != null ? (niftyDist52w <= 3 ? 'positive' : niftyDist52w >= 10 ? 'negative' : 'neutral') : 'neutral',
        },
        {
          label: 'FII / DII Cash Flows',
          value: 'Verify Daily Provisional on NSE',
          signal: 'neutral',
        },
      ],
      positiveFactors: [
        `Strong multi-timeframe benchmark momentum with Nifty 50 ${fmtSigned(nifty?.change1m ?? null)} (1M) and BSE Sensex ${fmtSigned(sensex?.change1m ?? null)} (1M).`,
        nifty?.close && nifty?.sma200 && nifty.close > nifty.sma200
          ? `Nifty 50 (${fmtPts(nifty.close, 'en-IN')}) trades solidly above its 200-day SMA (${fmtPts(nifty.sma200, 'en-IN')}), confirming structural uptrend support.`
          : 'Domestic benchmark holding key moving average demand zones.',
        breadth.india
          ? `Constructive NSE market breadth with ${breadth.india.advancing.toLocaleString('en-IN')} gainers vs ${breadth.india.declining.toLocaleString('en-IN')} decliners (${breadth.india.pctAdvancing.toFixed(1)}% advancing).`
          : `India VIX contained at ${indiaVix?.close?.toFixed(2) ?? 'moderate'} levels.`,
      ],
      negativeFactors: [
        nifty?.rsi != null && nifty.rsi >= 68
          ? `Nifty 50 daily RSI at ${nifty.rsi.toFixed(1)} is approaching short-term overbought territory, increasing intraday profit-booking risk.`
          : 'Selective rotation across mid-cap and banking leaders may create choppy pullbacks.',
        indiaVix?.close != null && indiaVix.close > 15
          ? `India VIX at ${indiaVix.close.toFixed(2)} remains slightly above its 200-day average (${indiaVix.sma200?.toFixed(2) ?? '15.0'}), indicating event hedging.`
          : 'Global risk-off spillovers and US yields can trigger sudden FII outflows.',
        'FII vs DII institutional cash flow divergence remains a key daily catalyst — verify end-of-day provisional NSE cash figures before sizing swings.',
      ],
      supportResistance: computeSupportResistance(nifty, (v) => fmtPts(v, 'en-IN')),
      news: indiaNews,
      upcomingEvents: [
        'Daily NSE FII / DII provisional cash & derivatives flow release (post-close IST)',
        'RBI Monetary Policy Committee (MPC) rate decision & liquidity stance',
        'India CPI Inflation, IIP industrial output & quarterly Nifty 50 earnings',
      ],
      shortTermOutlook: `Indian equities score ${indiaScore}/100 (${indiaClass.label}, calculated estimate). Trend leadership remains intact above Nifty's 20-day SMA (${fmtPts(nifty?.sma20 ?? null, 'en-IN')}), though elevated RSI (${nifty?.rsi?.toFixed(1) ?? 'N/A'}) favors buying dips over chasing extended gaps.`,
    },
    {
      id: 'gold',
      name: 'Gold',
      shortName: 'Gold',
      benchmarkSymbol: 'XAU/USD',
      benchmarkLabel: 'Spot Gold (XAU/USD)',
      score: goldScore,
      label: goldClass.label,
      interpretation: goldClass.interpretation,
      scoreType: 'Calculated Estimate',
      sourceName: 'Spot XAU/USD + DXY + US10Y (Calculated)',
      sourceUrl: 'https://www.tradingview.com/symbols/XAUUSD/',
      methodology:
        'Transparent calculated estimate: Spot Gold (XAU/USD) alignment vs 20/50/200-day SMAs (35%), 14-day RSI momentum (30%), US Dollar Index (DXY) inverse pressure (20%), and US 10Y Treasury Yield regime (15%).',
      freshness: gold?.close != null ? 'Live' : 'Stale',
      lastUpdated: nowIso,
      price: gold?.close ?? prevById.get('gold')?.price ?? null,
      priceFormatted: fmtUsd(gold?.close ?? prevById.get('gold')?.price ?? null),
      currency: 'USD',
      change1dPct: gold?.change1d != null ? round2(gold.change1d) : null,
      change1wPct: gold?.change1w != null ? round2(gold.change1w) : null,
      change1mPct: gold?.change1m != null ? round2(gold.change1m) : null,
      scoreChange1d: goldDelta1d,
      scoreChange7d: goldDelta7d,
      scoreChange30d: goldDelta30d,
      trendDirection: deriveTrendDirection(goldDelta7d),
      indicators: [
        {
          label: 'Spot Gold (XAU/USD)',
          value: `${fmtUsd(gold?.close ?? null)} (${fmtSigned(gold?.change1d ?? null)})`,
          signal: (gold?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'SMA 20 / 50 / 200',
          value: `${fmtUsd(gold?.sma20 ?? null, 0)} / ${fmtUsd(gold?.sma50 ?? null, 0)} / ${fmtUsd(gold?.sma200 ?? null, 0)}`,
          signal: gold?.close && gold?.sma50 ? (gold.close >= gold.sma50 ? 'positive' : 'negative') : 'neutral',
        },
        {
          label: 'US Dollar Index (DXY)',
          value: dxy?.close != null ? `${dxy.close.toFixed(2)} (${fmtSigned(dxy.change1m)} 1M)` : 'Unavailable',
          signal: dxy?.change1m != null ? (dxy.change1m <= 0 ? 'positive' : 'negative') : 'neutral',
        },
        {
          label: 'US 10Y Yield',
          value: us10y?.close != null ? `${us10y.close.toFixed(2)}% (${fmtSigned(us10y.change1w)} 1W)` : 'Unavailable',
          signal: us10y?.change1w != null ? (us10y.change1w <= 0 ? 'positive' : 'negative') : 'neutral',
        },
        {
          label: '14-Day RSI',
          value: gold?.rsi != null ? `${gold.rsi.toFixed(1)}` : 'Unavailable',
          signal: gold?.rsi != null ? (gold.rsi >= 55 ? 'positive' : gold.rsi <= 40 ? 'negative' : 'neutral') : 'neutral',
        },
      ],
      positiveFactors: [
        gold?.change1w != null && gold.change1w > 0
          ? `Short-term stabilization underway with spot Gold rebounding ${fmtSigned(gold.change1w)} over the past week.`
          : 'Persistent central bank reserve diversification supports structural physical bullion floors.',
        us10y?.change1w != null && us10y.change1w < 0
          ? `Slight easing in US 10-Year yields (${fmtSigned(us10y.change1w)} 1W to ${us10y.close?.toFixed(2)}%) reduces immediate carry headwinds.`
          : 'Safe-haven hedging flows remain active amid elevated US equity VIX levels.',
        gold?.rsi != null && gold.rsi < 40
          ? `14-day RSI at ${gold.rsi.toFixed(1)} reflects compressed momentum where mean-reversion bids often emerge.`
          : 'Bullion liquidity remains deep across COMEX futures and spot London vaults.',
      ],
      negativeFactors: [
        gold?.close && gold?.sma200 && gold.close < gold.sma200
          ? `XAU/USD (${fmtUsd(gold.close)}) trades below its 200-day SMA (${fmtUsd(gold.sma200)}), signaling medium-term technical damage.`
          : `1-month performance of ${fmtSigned(gold?.change1m ?? null)} reflects recent de-leveraging.`,
        dxy?.close != null && (dxy.change1m ?? 0) > 0
          ? `US Dollar Index (DXY @ ${dxy.close.toFixed(2)}, ${fmtSigned(dxy.change1m)} 1M) acts as a direct headwind for dollar-priced bullion.`
          : 'Dollar resilience continues to cap upside breakouts.',
        us10y?.close != null && us10y.close >= 4.5
          ? `High nominal US 10-Year yields (${us10y.close.toFixed(2)}%) raise the opportunity cost of holding non-yielding Gold.`
          : 'Profit-taking from extended multi-quarter highs remains an active supply zone.',
      ],
      supportResistance: computeSupportResistance(gold, (v) => fmtUsd(v)),
      news: goldNews,
      upcomingEvents: [
        'US Core PCE & CPI inflation reports driving real-yield expectations',
        'Federal Reserve FOMC policy statement & dot-plot rate projections',
        'Central bank monthly gold reserve purchase updates (World Gold Council)',
      ],
      shortTermOutlook: `Gold sentiment stands at ${goldScore}/100 (${goldClass.label}, calculated estimate). Weekly stabilization (${fmtSigned(gold?.change1w ?? null)}) is constructive, but sustained trend repair requires reclaiming the 50-day SMA (${fmtUsd(gold?.sma50 ?? null)}) against a firm US Dollar.`,
    },
    {
      id: 'silver',
      name: 'Silver',
      shortName: 'Silver',
      benchmarkSymbol: 'XAG/USD',
      benchmarkLabel: 'Spot Silver (XAG/USD)',
      score: silverScore,
      label: silverClass.label,
      interpretation: silverClass.interpretation,
      scoreType: 'Calculated Estimate',
      sourceName: 'Spot XAG/USD + Gold/Silver Ratio (Calculated)',
      sourceUrl: 'https://www.tradingview.com/symbols/XAGUSD/',
      methodology:
        'Transparent calculated estimate: Spot Silver (XAG/USD) alignment vs 20/50/200-day SMAs (35%), 14-day RSI (25%), live Gold/Silver Ratio relative strength (25%), and 52-week range position (15%).',
      freshness: silver?.close != null ? 'Live' : 'Stale',
      lastUpdated: nowIso,
      price: silver?.close ?? prevById.get('silver')?.price ?? null,
      priceFormatted: fmtUsd(silver?.close ?? prevById.get('silver')?.price ?? null),
      currency: 'USD',
      change1dPct: silver?.change1d != null ? round2(silver.change1d) : null,
      change1wPct: silver?.change1w != null ? round2(silver.change1w) : null,
      change1mPct: silver?.change1m != null ? round2(silver.change1m) : null,
      scoreChange1d: silverDelta1d,
      scoreChange7d: silverDelta7d,
      scoreChange30d: silverDelta30d,
      trendDirection: deriveTrendDirection(silverDelta7d),
      indicators: [
        {
          label: 'Spot Silver (XAG/USD)',
          value: `${fmtUsd(silver?.close ?? null)} (${fmtSigned(silver?.change1d ?? null)})`,
          signal: (silver?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'Gold / Silver Ratio',
          value: goldSilverRatio != null ? `${goldSilverRatio.toFixed(2)}x` : 'Unavailable',
          signal: goldSilverRatio != null ? (goldSilverRatio < 75 ? 'positive' : goldSilverRatio > 83 ? 'negative' : 'neutral') : 'neutral',
        },
        {
          label: 'SMA 20 / 50 / 200',
          value: `${fmtUsd(silver?.sma20 ?? null)} / ${fmtUsd(silver?.sma50 ?? null)} / ${fmtUsd(silver?.sma200 ?? null)}`,
          signal: silver?.close && silver?.sma50 ? (silver.close >= silver.sma50 ? 'positive' : 'negative') : 'neutral',
        },
        {
          label: '14-Day RSI',
          value: silver?.rsi != null ? `${silver.rsi.toFixed(1)}` : 'Unavailable',
          signal: silver?.rsi != null ? (silver.rsi >= 55 ? 'positive' : silver.rsi <= 40 ? 'negative' : 'neutral') : 'neutral',
        },
        {
          label: 'Daily Volatility (ATR%)',
          value:
            silver?.atr != null && silver?.close
              ? `${((silver.atr / silver.close) * 100).toFixed(2)}%`
              : 'Unavailable',
          signal:
            silver?.atr != null && silver?.close
              ? (silver.atr / silver.close) * 100 > 3.5
                ? 'negative'
                : 'neutral'
              : 'neutral',
        },
      ],
      positiveFactors: [
        silver?.change1w != null && silver.change1w > 0
          ? `Sharp weekly tactical bounce of ${fmtSigned(silver.change1w)}, outperforming Gold (${fmtSigned(gold?.change1w ?? null)}) on the 1-week window.`
          : 'Structural solar photovoltaic and electronics industrial demand continues to anchor physical consumption.',
        silver?.rsi != null && silver.rsi < 40
          ? `Oversold 14-day RSI (${silver.rsi.toFixed(1)}) signals washed-out speculative positioning prone to sharp relief rallies.`
          : 'Higher beta to precious metals rebounds when the US Dollar softens.',
        goldSilverRatio != null && goldSilverRatio > 80
          ? `Elevated Gold/Silver ratio (${goldSilverRatio.toFixed(1)}x) historically attracts relative-value rotation into Silver once metals stabilize.`
          : `Constructive Gold/Silver ratio (${goldSilverRatio?.toFixed(1) ?? 'N/A'}x) supporting silver relative strength.`,
      ],
      negativeFactors: [
        `Steep 1-month drawdown (${fmtSigned(silver?.change1m ?? null)}) leaves substantial overhead supply from trapped longs.`,
        silver?.close && silver?.sma200 && silver.close < silver.sma200
          ? `Spot Silver (${fmtUsd(silver.close)}) remains well beneath its 200-day SMA (${fmtUsd(silver.sma200)}), confirming a bearish medium-term structure.`
          : 'High intraday volatility amplifies whipsaw risk around resistance.',
        goldSilverRatio != null && goldSilverRatio >= 82
          ? `Gold/Silver ratio at ${goldSilverRatio.toFixed(2)}x reflects defensive preference for Gold over cyclical/industrial Silver.`
          : 'Global manufacturing PMI softness weighs on industrial silver demand expectations.',
      ],
      supportResistance: computeSupportResistance(silver, (v) => fmtUsd(v)),
      news: silverNews,
      upcomingEvents: [
        'China & US Manufacturing PMI prints (key industrial silver demand proxy)',
        'US Dollar Index (DXY) & Treasury real-yield moves following US macro data',
        'COMEX silver futures positioning & physical ETF inventory flows',
      ],
      shortTermOutlook: `Silver registers ${silverScore}/100 (${silverClass.label}, calculated estimate). High volatility and a ${goldSilverRatio?.toFixed(1) ?? 'N/A'}x Gold/Silver ratio warrant strict risk sizing until spot price reclaims its 20-day SMA (${fmtUsd(silver?.sma20 ?? null)}).`,
    },
    {
      id: 'crypto',
      name: 'Cryptocurrency',
      shortName: 'Crypto',
      benchmarkSymbol: 'BTC / ETH',
      benchmarkLabel: 'Bitcoin (BTC/USD)',
      score: cryptoScore,
      label: cryptoClass.label,
      interpretation: cryptoClass.interpretation,
      scoreType: cryptoFng ? 'Official Index' : 'Calculated Estimate',
      sourceName: cryptoFng
        ? 'Alternative.me Crypto Fear & Greed + CoinGecko'
        : 'Calculated BTC Technical Composite',
      sourceUrl: 'https://alternative.me/crypto/fear-and-greed-index/',
      methodology: cryptoFng
        ? 'Official Alternative.me Crypto Fear & Greed Index (volatility 25%, market momentum/volume 25%, social media 15%, surveys/dominance 10%, trends 10%) paired with live BTC, ETH, BTC Dominance & Total Crypto Market Cap.'
        : 'Fallback technical composite from live BTC SMA20/50/200 and RSI-14.',
      freshness: cryptoFng || btc?.close != null ? 'Live' : 'Stale',
      lastUpdated: cryptoFng?.timestamp || nowIso,
      price: btc?.close ?? prevById.get('crypto')?.price ?? null,
      priceFormatted: fmtUsd(btc?.close ?? prevById.get('crypto')?.price ?? null, 0),
      currency: 'USD',
      change1dPct: btc?.change1d != null ? round2(btc.change1d) : null,
      change1wPct: btc?.change1w != null ? round2(btc.change1w) : null,
      change1mPct: btc?.change1m != null ? round2(btc.change1m) : null,
      scoreChange1d: cryptoDelta1d,
      scoreChange7d: cryptoDelta7d,
      scoreChange30d: cryptoDelta30d,
      trendDirection: deriveTrendDirection(cryptoDelta7d),
      indicators: [
        {
          label: 'Bitcoin (BTC)',
          value: `${fmtUsd(btc?.close ?? null, 0)} (${fmtSigned(btc?.change1d ?? null)})`,
          signal: (btc?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'Ethereum (ETH)',
          value: `${fmtUsd(eth?.close ?? null, 0)} (${fmtSigned(eth?.change1d ?? null)})`,
          signal: (eth?.change1d ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'BTC Dominance',
          value: cgGlobal?.btcDominance != null ? `${cgGlobal.btcDominance.toFixed(2)}%` : 'Unavailable',
          signal: cgGlobal?.btcDominance != null ? (cgGlobal.btcDominance > 56 ? 'neutral' : 'positive') : 'neutral',
        },
        {
          label: 'Total Crypto MCap',
          value:
            cgGlobal?.totalMarketCapUsd != null
              ? `$${(cgGlobal.totalMarketCapUsd / 1e12).toFixed(2)}T (${fmtSigned(cgGlobal.marketCapChange24hPct)} 24h)`
              : 'Unavailable',
          signal: (cgGlobal?.marketCapChange24hPct ?? 0) >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'BTC 14-Day RSI',
          value: btc?.rsi != null ? `${btc.rsi.toFixed(1)}` : 'Unavailable',
          signal: btc?.rsi != null ? (btc.rsi >= 55 ? 'positive' : btc.rsi <= 35 ? 'negative' : 'neutral') : 'neutral',
        },
      ],
      positiveFactors: [
        btc?.rsi != null && btc.rsi <= 32
          ? `Deeply oversold BTC 14-day RSI (${btc.rsi.toFixed(1)}) and ETH RSI (${eth?.rsi?.toFixed(1) ?? 'N/A'}) frequently precede sharp short-covering bounces.`
          : 'Deep global spot liquidity across BTC and ETH derivatives.',
        cgGlobal?.btcDominance != null
          ? `High BTC Dominance (${cgGlobal.btcDominance.toFixed(1)}%) shows capital consolidating into benchmark quality rather than exiting crypto entirely.`
          : 'Institutional spot ETF infrastructure maintains continuous primary-market access.',
        cryptoScore <= 25
          ? `Official Crypto Fear & Greed at ${cryptoScore}/100 (${cryptoClass.label}) sits in historical contrarian accumulation territory.`
          : `Crypto sentiment holding constructively at ${cryptoScore}/100.`,
      ],
      negativeFactors: [
        `Heavy 30-day drawdown across major tokens (BTC ${fmtSigned(btc?.change1m ?? null)}, ETH ${fmtSigned(eth?.change1m ?? null)}) driving broad risk aversion.`,
        btc?.close && btc?.sma200 && btc.close < btc.sma200
          ? `Bitcoin (${fmtUsd(btc.close, 0)}) trades significantly below its 200-day SMA (${fmtUsd(btc.sma200, 0)}), keeping trend followers defensive.`
          : 'Elevated realized crypto volatility triggers frequent leveraged liquidations.',
        cgGlobal?.totalMarketCapUsd != null
          ? `Total crypto capitalization compressed to $${(cgGlobal.totalMarketCapUsd / 1e12).toFixed(2)}T amid tight global liquidity and high US 10Y yields.`
          : 'Macro liquidity tightening and US rate pressure weigh on high-beta digital assets.',
      ],
      supportResistance: computeSupportResistance(btc, (v) => fmtUsd(v, 0)),
      news: cryptoNews,
      upcomingEvents: [
        'Daily US Spot Bitcoin & Ethereum ETF net inflow/outflow reports',
        'US CPI / FOMC liquidity & real-rate decisions affecting risk assets',
        'Monthly BTC/ETH options expiry & perpetual funding-rate resets',
      ],
      shortTermOutlook: `Cryptocurrency is the sharpest sentiment barometer at ${cryptoScore}/100 (${cryptoClass.label}, Alternative.me official index). Deep oversold RSI (${btc?.rsi?.toFixed(1) ?? 'N/A'}) signals potential contrarian reflex rallies, though structural trend repair needs BTC reclaiming its 20-day SMA (${fmtUsd(btc?.sma20 ?? null, 0)}).`,
    },
  ];

  // ---------------- GLOBAL COMPOSITE MOOD ----------------
  const globalScore = clampScore(
    assets.reduce((acc, a) => acc + a.score, 0) / assets.length
  );
  const globalClass = classifySentiment(globalScore);
  const fearCount = assets.filter((a) => a.score <= 40).length;
  const neutralCount = assets.filter((a) => a.score >= 41 && a.score <= 59).length;
  const greedCount = assets.filter((a) => a.score >= 60).length;

  const sortedDesc = [...assets].sort((a, b) => b.score - a.score);
  const bestAsset = sortedDesc[0];
  const mostFearfulAsset = sortedDesc[sortedDesc.length - 1];

  // ---------------- ALIGNED 1-YEAR HISTORICAL TIMELINE ----------------
  const allDatesSet = new Set<string>([todayIso]);
  for (const m of [usHistory, indiaHistory, goldHistory, silverHistory, cryptoHistory]) {
    for (const d of m.keys()) allDatesSet.add(d);
  }
  const sortedDates = Array.from(allDatesSet).sort().slice(-366);

  let lastUs: number | null = null;
  let lastIn: number | null = null;
  let lastGold: number | null = null;
  let lastSilver: number | null = null;
  let lastCrypto: number | null = null;

  const history: HistoricalMoodPoint[] = [];
  for (const d of sortedDates) {
    if (usHistory.has(d)) lastUs = usHistory.get(d)!;
    if (indiaHistory.has(d)) lastIn = indiaHistory.get(d)!;
    if (goldHistory.has(d)) lastGold = goldHistory.get(d)!;
    if (silverHistory.has(d)) lastSilver = silverHistory.get(d)!;
    if (cryptoHistory.has(d)) lastCrypto = cryptoHistory.get(d)!;

    const vals = [lastUs, lastIn, lastGold, lastSilver, lastCrypto].filter(
      (v): v is number => v != null
    );
    const glob = vals.length >= 3 ? clampScore(vals.reduce((a, b) => a + b, 0) / vals.length) : null;

    history.push({
      date: d,
      global: d === todayIso ? globalScore : glob,
      us: d === todayIso ? usScore : lastUs,
      india: d === todayIso ? indiaScore : lastIn,
      gold: d === todayIso ? goldScore : lastGold,
      silver: d === todayIso ? silverScore : lastSilver,
      crypto: d === todayIso ? cryptoScore : lastCrypto,
    });
  }

  const globalHistMap = new Map(
    history.filter((h) => h.global != null).map((h) => [h.date, h.global!])
  );
  const globalDelta7d = getScoreDeltaFromHistory(globalHistMap, globalScore, 7, todayIso);

  // ---------------- INVESTMENT OPPORTUNITY SCANNER ----------------
  const opportunities: OpportunitySignal[] = [];

  for (const a of assets) {
    // 1. Moving from Extreme Fear toward Neutral
    if (a.score <= 42 && a.scoreChange7d != null && a.scoreChange7d >= 4) {
      opportunities.push({
        id: `ef_to_neutral_${a.id}`,
        category: 'Extreme Fear → Neutral',
        assetId: a.id,
        assetName: a.name,
        currentScore: a.score,
        currentLabel: a.label,
        headline: `${a.name} recovering off Extreme Fear (+${a.scoreChange7d} pts in 7D)`,
        evidence: `Sentiment rose to ${a.score}/100 (${a.label}) with 1W return ${fmtSigned(a.change1wPct)}, signaling early capitulation stabilization.`,
        sourceUrl: a.sourceUrl,
      });
    }

    // 2. Moving from Fear toward Greed
    if (a.score >= 41 && a.score <= 75 && a.scoreChange30d != null && a.scoreChange30d >= 8) {
      opportunities.push({
        id: `fear_to_greed_${a.id}`,
        category: 'Fear → Greed',
        assetId: a.id,
        assetName: a.name,
        currentScore: a.score,
        currentLabel: a.label,
        headline: `${a.name} momentum expanding toward Greed (+${a.scoreChange30d} pts in 30D)`,
        evidence: `Score climbed to ${a.score}/100 (${a.label}) alongside 1M return of ${fmtSigned(a.change1mPct)}.`,
        sourceUrl: a.sourceUrl,
      });
    }

    // 3. Potential Contrarian Opportunities (Extreme Fear <= 25)
    if (a.score <= 25) {
      opportunities.push({
        id: `contrarian_${a.id}`,
        category: 'Contrarian Watch',
        assetId: a.id,
        assetName: a.name,
        currentScore: a.score,
        currentLabel: a.label,
        headline: `${a.name} in ${a.label} (${a.score}/100) — high pessimism washout`,
        evidence: `Trailing 1M move is ${fmtSigned(a.change1mPct)}; historically extreme pessimism warrants watching for confirmed technical bases rather than chasing blindly.`,
        sourceUrl: a.sourceUrl,
      });
    }
  }

  // 4. Improving Market Breadth
  if (breadth.us && breadth.us.pctAdvancing >= 58) {
    const usAsset = assets.find((a) => a.id === 'us')!;
    opportunities.push({
      id: 'breadth_us',
      category: 'Improving Market Breadth',
      assetId: 'us',
      assetName: 'US Stock Market',
      currentScore: usAsset.score,
      currentLabel: usAsset.label,
      headline: `US NYSE/NASDAQ breadth expanding (${breadth.us.pctAdvancing.toFixed(1)}% advancing)`,
      evidence: `${breadth.us.advancing.toLocaleString()} advancers vs ${breadth.us.declining.toLocaleString()} decliners (${breadth.us.ratio.toFixed(2)}x A/D ratio) despite depressed headline sentiment (${usAsset.score}/100).`,
      sourceUrl: usAsset.sourceUrl,
    });
  }
  if (breadth.india && breadth.india.pctAdvancing >= 53) {
    const inAsset = assets.find((a) => a.id === 'india')!;
    opportunities.push({
      id: 'breadth_india',
      category: 'Improving Market Breadth',
      assetId: 'india',
      assetName: 'Indian Stock Market',
      currentScore: inAsset.score,
      currentLabel: inAsset.label,
      headline: `NSE breadth constructive (${breadth.india.pctAdvancing.toFixed(1)}% advancing)`,
      evidence: `${breadth.india.advancing.toLocaleString('en-IN')} advancing vs ${breadth.india.declining.toLocaleString('en-IN')} declining NSE stocks confirming Nifty 50 strength.`,
      sourceUrl: inAsset.sourceUrl,
    });
  }

  // 5. Extreme Volatility Signals
  if (vix?.close != null && vix.close >= 22) {
    const usAsset = assets.find((a) => a.id === 'us')!;
    opportunities.push({
      id: 'vol_us',
      category: 'Extreme Volatility',
      assetId: 'us',
      assetName: 'US Stock Market',
      currentScore: usAsset.score,
      currentLabel: usAsset.label,
      headline: `Elevated US Equity Volatility (CBOE VIX @ ${vix.close.toFixed(2)})`,
      evidence: `VIX remains above 22 (+${vix.change1m?.toFixed(1) ?? 'N/A'}% 1M); expect wider intraday ranges and elevated option premiums.`,
      sourceUrl: 'https://www.cboe.com/tradable_products/vix/',
    });
  }
  if (silver?.change1m != null && Math.abs(silver.change1m) >= 12) {
    const sAsset = assets.find((a) => a.id === 'silver')!;
    opportunities.push({
      id: 'vol_silver',
      category: 'Extreme Volatility',
      assetId: 'silver',
      assetName: 'Silver',
      currentScore: sAsset.score,
      currentLabel: sAsset.label,
      headline: `Silver elevated 30-day swing (${fmtSigned(silver.change1m)} 1M)`,
      evidence: `Spot XAG/USD at ${fmtUsd(silver.close)} with Gold/Silver ratio at ${goldSilverRatio?.toFixed(1) ?? 'N/A'}x indicates heightened precious-metals dispersion.`,
      sourceUrl: sAsset.sourceUrl,
    });
  }

  const anyStale = assets.some((a) => a.freshness === 'Stale');

  const response: GlobalMarketMoodResponse = {
    fetchedAt: nowIso,
    serverDate: todayIso,
    freshness: anyStale ? 'Partial Stale' : 'Live',
    global: {
      score: globalScore,
      label: globalClass.label,
      interpretation: globalClass.interpretation,
      scoreChange7d: globalDelta7d,
      fearCount,
      neutralCount,
      greedCount,
      bestAsset: {
        id: bestAsset.id,
        name: bestAsset.name,
        score: bestAsset.score,
        label: bestAsset.label,
      },
      mostFearfulAsset: {
        id: mostFearfulAsset.id,
        name: mostFearfulAsset.name,
        score: mostFearfulAsset.score,
        label: mostFearfulAsset.label,
      },
      summaryHeadline: `Global markets are in ${globalClass.label} (${globalScore}/100) today — ${mostFearfulAsset.name} shows the most fear (${mostFearfulAsset.score}/100, ${mostFearfulAsset.label}) while ${bestAsset.name} leads sentiment (${bestAsset.score}/100, ${bestAsset.label}).`,
    },
    assets,
    history,
    opportunities,
    opportunityDisclaimer:
      'Important Notice: Sentiment gauges are NOT standalone buy or sell signals. Extreme fear can persist during structural bear trends, and extreme greed can remain elevated during strong bull runs. Always combine sentiment with valuation, fundamentals, liquidity, and disciplined position sizing.',
  };

  // Persist last verified snapshot for stale-fallback transparency
  lastVerifiedSnapshot = response;
  try {
    fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(response));
  } catch {
    // Non-blocking cache write
  }

  return response;
}
