export type ScanMarket = 'India' | 'USA' | 'Both';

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
  trendBias: 'Bullish Breakout Regime' | 'Cautious Recovery / Selective Longs' | 'Bearish Breakdown Regime' | 'Rangebound / Rotational';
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
  market: ScanMarket;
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
  market: ScanMarket;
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

const TV_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Origin: 'https://www.tradingview.com',
  Referer: 'https://www.tradingview.com/',
};

const STOCK_COLUMNS = [
  'name',
  'description',
  'close',
  'change',
  'volume',
  'average_volume_30d_calc',
  'average_volume_10d_calc',
  'relative_volume_10d_calc',
  'price_52_week_high',
  'high',
  'low',
  'open',
  'VWAP',
  'ATR',
  'RSI',
  'EMA20',
  'market_cap_basic',
  'sector',
  'industry',
  'exchange',
  'Perf.W',
  'Perf.1M',
] as const;

interface RawTvRow {
  ticker: string;
  companyName: string;
  cmp: number;
  changePct: number;
  volume: number;
  avgVol30d: number | null;
  avgVol10d: number | null;
  relVol10d: number | null;
  high52w: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  open: number | null;
  vwap: number | null;
  atr: number | null;
  rsi: number | null;
  ema20: number | null;
  marketCap: number | null;
  sector: string;
  industry: string;
  exchange: string;
  perfW: number | null;
  perf1M: number | null;
}

function toNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmtCurrency(val: number, currency: 'INR' | 'USD'): string {
  const sym = currency === 'INR' ? '₹' : '$';
  return `${sym}${val.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtSignedPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

async function postTvScan(
  endpoint: 'india' | 'america' | 'global',
  payload: Record<string, unknown>
): Promise<{ totalCount: number; data: Array<{ s: string; d: unknown[] }> }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    const resp = await fetch(`https://scanner.tradingview.com/${endpoint}/scan`, {
      method: 'POST',
      signal: controller.signal,
      headers: TV_HEADERS,
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      throw new Error(`Market scanner returned HTTP ${resp.status} for ${endpoint}.`);
    }
    const json = (await resp.json()) as {
      totalCount?: number;
      data?: Array<{ s: string; d: unknown[] }>;
    };
    return {
      totalCount: json.totalCount ?? 0,
      data: Array.isArray(json.data) ? json.data : [],
    };
  } finally {
    clearTimeout(timeout);
  }
}

function parseTvStockRow(d: unknown[]): RawTvRow | null {
  const ticker = String(d[0] || '').trim().toUpperCase();
  const companyName = String(d[1] || ticker).trim();
  const cmp = toNum(d[2]);
  const changePct = toNum(d[3]);
  const volume = toNum(d[4]);
  if (!ticker || cmp == null || cmp <= 0 || changePct == null || volume == null) return null;

  const exchRaw = String(d[19] || '').trim().toUpperCase();
  const exchange = exchRaw === 'AMEX' ? 'NYSE American' : exchRaw || 'NSE';

  return {
    ticker,
    companyName,
    cmp: round2(cmp),
    changePct: round2(changePct),
    volume: Math.round(volume),
    avgVol30d: toNum(d[5]),
    avgVol10d: toNum(d[6]),
    relVol10d: toNum(d[7]),
    high52w: toNum(d[8]) != null ? round2(toNum(d[8])!) : null,
    dayHigh: toNum(d[9]) != null ? round2(toNum(d[9])!) : null,
    dayLow: toNum(d[10]) != null ? round2(toNum(d[10])!) : null,
    open: toNum(d[11]) != null ? round2(toNum(d[11])!) : null,
    vwap: toNum(d[12]) != null ? round2(toNum(d[12])!) : null,
    atr: toNum(d[13]) != null ? round2(toNum(d[13])!) : null,
    rsi: toNum(d[14]) != null ? round2(toNum(d[14])!) : null,
    ema20: toNum(d[15]) != null ? round2(toNum(d[15])!) : null,
    marketCap: toNum(d[16]) != null ? Math.round(toNum(d[16])!) : null,
    sector: String(d[17] || 'Broad Market').trim() || 'Broad Market',
    industry: String(d[18] || '').trim(),
    exchange,
    perfW: toNum(d[20]) != null ? round2(toNum(d[20])!) : null,
    perf1M: toNum(d[21]) != null ? round2(toNum(d[21])!) : null,
  };
}

function classifyIndexBias(
  price: number,
  changePct: number,
  ema20: number | null,
  ema50: number | null
): IndexBenchmark['trendBias'] {
  const above20 = ema20 != null ? price >= ema20 : changePct >= 0;
  const above50 = ema50 != null ? price >= ema50 : changePct >= 0;
  if (above20 && above50 && changePct >= 0.25) return 'Bullish Breakout Regime';
  if (!above20 && !above50 && changePct <= -0.25) return 'Bearish Breakdown Regime';
  if (!above20 && changePct >= 0.4) return 'Cautious Recovery / Selective Longs';
  if (above20 && above50 && changePct < -0.5) return 'Rangebound / Rotational';
  return above20 ? 'Bullish Breakout Regime' : 'Rangebound / Rotational';
}

export async function fetchMarketBenchmarks(): Promise<{
  benchmarks: IndexBenchmark[];
  indiaBullet: string;
  usBullet: string;
}> {
  const res = await postTvScan('global', {
    symbols: {
      tickers: ['NSE:NIFTY', 'BSE:SENSEX', 'NSE:BANKNIFTY', 'AMEX:SPY', 'NASDAQ:QQQ'],
    },
    columns: ['name', 'description', 'close', 'change', 'change_abs', 'high', 'low', 'EMA20', 'EMA50', 'RSI'],
  });

  const labelMap: Record<string, { name: string; market: 'India' | 'USA' }> = {
    'NSE:NIFTY': { name: 'Nifty 50', market: 'India' },
    'BSE:SENSEX': { name: 'BSE Sensex', market: 'India' },
    'NSE:BANKNIFTY': { name: 'Nifty Bank', market: 'India' },
    'AMEX:SPY': { name: 'S&P 500 (SPY)', market: 'USA' },
    'NASDAQ:QQQ': { name: 'Nasdaq 100 (QQQ)', market: 'USA' },
  };

  const benchmarks: IndexBenchmark[] = [];
  for (const row of res.data) {
    const meta = labelMap[row.s];
    if (!meta) continue;
    const d = row.d;
    const price = toNum(d[2]);
    const changePct = toNum(d[3]);
    if (price == null || changePct == null) continue;

    const ema20 = toNum(d[7]) != null ? round2(toNum(d[7])!) : null;
    const ema50 = toNum(d[8]) != null ? round2(toNum(d[8])!) : null;

    benchmarks.push({
      symbol: String(d[0] || row.s),
      name: meta.name,
      market: meta.market,
      price: round2(price),
      changePct: round2(changePct),
      changeAbs: round2(toNum(d[4]) ?? 0),
      high: toNum(d[5]) != null ? round2(toNum(d[5])!) : null,
      low: toNum(d[6]) != null ? round2(toNum(d[6])!) : null,
      ema20,
      ema50,
      rsi: toNum(d[9]) != null ? round2(toNum(d[9])!) : null,
      trendBias: classifyIndexBias(price, changePct, ema20, ema50),
    });
  }

  const nifty = benchmarks.find((b) => b.name === 'Nifty 50');
  const bankNifty = benchmarks.find((b) => b.name === 'Nifty Bank');
  const spy = benchmarks.find((b) => b.name === 'S&P 500 (SPY)');
  const qqq = benchmarks.find((b) => b.name === 'Nasdaq 100 (QQQ)');

  const indiaBullet = nifty
    ? `India (Nifty 50 @ ${nifty.price.toLocaleString('en-IN')} / ${fmtSignedPct(nifty.changePct)}${
        bankNifty ? `, Bank Nifty ${fmtSignedPct(bankNifty.changePct)}` : ''
      }): ${nifty.trendBias}${
        nifty.ema20 != null
          ? nifty.price >= nifty.ema20
            ? ` — trading above 20-EMA (${nifty.ema20.toLocaleString('en-IN')}); favor long VWAP pullbacks & 52W-high breakouts over counter-trend shorts.`
            : ` — trading below 20-EMA (${nifty.ema20.toLocaleString('en-IN')}); stay selective on longs and respect VWAP rejections for short setups.`
          : '.'
      }`
    : 'India (NSE/BSE): Index tape unavailable; trade strictly with VWAP alignment and RVOL confirmation.';

  const usBullet = spy
    ? `US Equities (SPY @ $${spy.price.toFixed(2)} / ${fmtSignedPct(spy.changePct)}${
        qqq ? `, QQQ ${fmtSignedPct(qqq.changePct)}` : ''
      }): ${spy.trendBias}${
        spy.ema20 != null
          ? spy.price >= spy.ema20
            ? ` — holding above 20-EMA ($${spy.ema20.toFixed(2)}); favor opening-range breakouts & high-RVOL continuation longs.`
            : ` — still beneath 20-EMA ($${spy.ema20.toFixed(2)}); treat upside spikes as tactical momentum trades and watch overhead EMA supply for mean-reversion fades.`
          : '.'
      }`
    : 'US Equities (NYSE/NASDAQ): Index tape unavailable; trade strictly with VWAP alignment and RVOL confirmation.';

  return { benchmarks, indiaBullet, usBullet };
}

function dedupeByTickerPreferNse(rows: RawTvRow[]): RawTvRow[] {
  const byTicker = new Map<string, RawTvRow>();
  for (const r of rows) {
    const existing = byTicker.get(r.ticker);
    if (!existing) {
      byTicker.set(r.ticker, r);
    } else if (existing.exchange !== 'NSE' && r.exchange === 'NSE') {
      byTicker.set(r.ticker, r);
    } else if (existing.exchange === r.exchange && r.volume > existing.volume) {
      byTicker.set(r.ticker, r);
    }
  }
  return Array.from(byTicker.values());
}

function computeAvg20dAndRvol(r: RawTvRow): { avgVolume20d: number | null; rvol: number | null } {
  const avgVolume20d =
    r.avgVol10d != null && r.avgVol30d != null
      ? Math.round((r.avgVol10d + r.avgVol30d) / 2)
      : r.avgVol30d != null
        ? Math.round(r.avgVol30d)
        : r.avgVol10d != null
          ? Math.round(r.avgVol10d)
          : null;

  const rvol =
    r.relVol10d != null && r.relVol10d > 0
      ? round2(r.relVol10d)
      : avgVolume20d != null && avgVolume20d > 0
        ? round2(r.volume / avgVolume20d)
        : null;

  return { avgVolume20d, rvol };
}

function deriveCatalyst(
  r: RawTvRow,
  rvol: number | null,
  sectorPeerCount: number,
  side: 'winner' | 'loser'
): string {
  const prevClose = r.changePct !== -100 ? r.cmp / (1 + r.changePct / 100) : null;
  const gapPct = prevClose && r.open ? ((r.open - prevClose) / prevClose) * 100 : null;
  const near52w =
    r.high52w != null && r.high52w > 0 ? ((r.high52w - r.cmp) / r.high52w) * 100 <= 1.5 : false;

  const parts: string[] = [];

  if (side === 'winner') {
    if (gapPct != null && gapPct >= 3.0) {
      parts.push(`Opening gap-up (${fmtSignedPct(gapPct)})`);
    }
    if (near52w) {
      parts.push('Fresh 52W-high technical breakout');
    } else if (rvol != null && rvol >= 3.0) {
      parts.push(`Institutional volume expansion (${rvol.toFixed(1)}x RVOL)`);
    } else {
      parts.push('Momentum expansion');
    }
    if (sectorPeerCount >= 2 && r.sector !== 'Broad Market') {
      parts.push(`${r.sector} sector rotation (${sectorPeerCount} peers in top 10)`);
    } else if (r.industry) {
      parts.push(r.industry);
    }
  } else {
    if (gapPct != null && gapPct <= -3.0) {
      parts.push(`Opening gap-down (${fmtSignedPct(gapPct)})`);
    }
    if (rvol != null && rvol >= 3.0) {
      parts.push(`Heavy institutional distribution (${rvol.toFixed(1)}x RVOL)`);
    } else {
      parts.push('Technical breakdown / supply pressure');
    }
    if (sectorPeerCount >= 2 && r.sector !== 'Broad Market') {
      parts.push(`${r.sector} sector weakness (${sectorPeerCount} peers selling off)`);
    } else if (r.industry) {
      parts.push(r.industry);
    }
  }

  return parts.join(' · ');
}

function deriveIntradayTradeBias(
  r: RawTvRow,
  rvol: number | null,
  side: 'winner' | 'loser'
): string {
  const rangeSpan =
    r.dayHigh != null && r.dayLow != null && r.dayHigh > r.dayLow ? r.dayHigh - r.dayLow : null;
  const rangePos = rangeSpan != null && r.dayLow != null ? (r.cmp - r.dayLow) / rangeSpan : 0.5;
  const vwapDiffPct = r.vwap != null && r.vwap > 0 ? ((r.cmp - r.vwap) / r.vwap) * 100 : null;

  if (side === 'winner') {
    if (r.changePct >= 15 && vwapDiffPct != null && vwapDiffPct >= 5) {
      return 'Parabolic Extension — Avoid Chasing; Mean-Reversion Fade or Deep VWAP Retest';
    }
    if (rangePos >= 0.8 && (rvol == null || rvol >= 1.5)) {
      return 'Opening Range Breakout / High-of-Day Continuation Above VWAP';
    }
    if (vwapDiffPct != null && vwapDiffPct >= -0.5 && vwapDiffPct <= 2.5) {
      return 'VWAP Pullback Continuation Long (Tight Risk Below VWAP)';
    }
    if (rangePos < 0.45) {
      return 'Upper-Wick Rejection — Watch for VWAP Failure / Mean-Reversion Fade';
    }
    return 'Momentum Pullback Continuation on Higher-Low Formation';
  }

  // Loser side
  if (r.changePct <= -12 && vwapDiffPct != null && vwapDiffPct <= -4.5) {
    return 'Capitulation Extension — Wait for VWAP Reclaim Squeeze or Lower-High Short';
  }
  if (rangePos <= 0.2 && (rvol == null || rvol >= 1.5)) {
    return 'Low-of-Day Breakdown Continuation Short Below VWAP';
  }
  if (vwapDiffPct != null && vwapDiffPct <= 0.5 && vwapDiffPct >= -2.5) {
    return 'VWAP Rejection Short (Stop Above Intraday VWAP)';
  }
  if (rangePos >= 0.6) {
    return 'Intraday Absorption / Mean-Reversion Bounce — Avoid Fresh Shorts at Lows';
  }
  return 'Breakdown Retest Short on Weak Relief Bounce';
}

async function fetchSingleMarketMovers(params: {
  market: 'India' | 'USA';
  minVolume: number;
  minPrice: number;
  exchange: string;
}): Promise<{ winners: IntradayMoverRow[]; losers: IntradayMoverRow[]; totalScanned: number }> {
  const tvEndpoint = params.market === 'India' ? 'india' : 'america';
  const currency: 'INR' | 'USD' = params.market === 'India' ? 'INR' : 'USD';

  const allowedExchanges =
    params.market === 'India'
      ? params.exchange === 'NSE' || params.exchange === 'BSE'
        ? [params.exchange]
        : ['NSE', 'BSE']
      : params.exchange === 'NYSE' || params.exchange === 'NASDAQ'
        ? [params.exchange]
        : ['NYSE', 'NASDAQ', 'AMEX'];

  const baseFilter = [
    { left: 'type', operation: 'equal', right: 'stock' },
    { left: 'exchange', operation: 'in_range', right: allowedExchanges },
    { left: 'volume', operation: 'greater', right: params.minVolume },
    { left: 'close', operation: 'greater', right: params.minPrice },
  ];

  const [winRes, loseRes] = await Promise.all([
    postTvScan(tvEndpoint, {
      columns: [...STOCK_COLUMNS],
      filter: [...baseFilter, { left: 'change', operation: 'greater', right: 0 }],
      sort: { sortBy: 'change', sortOrder: 'desc' },
      range: [0, 45],
    }),
    postTvScan(tvEndpoint, {
      columns: [...STOCK_COLUMNS],
      filter: [...baseFilter, { left: 'change', operation: 'less', right: 0 }],
      sort: { sortBy: 'change', sortOrder: 'asc' },
      range: [0, 45],
    }),
  ]);

  const parsedWinners = dedupeByTickerPreferNse(
    winRes.data.map((row) => parseTvStockRow(row.d)).filter((r): r is RawTvRow => r !== null)
  )
    .sort((a, b) => b.changePct - a.changePct)
    .slice(0, 10);

  const parsedLosers = dedupeByTickerPreferNse(
    loseRes.data.map((row) => parseTvStockRow(row.d)).filter((r): r is RawTvRow => r !== null)
  )
    .sort((a, b) => a.changePct - b.changePct)
    .slice(0, 10);

  const winSectorCounts = new Map<string, number>();
  for (const r of parsedWinners) {
    winSectorCounts.set(r.sector, (winSectorCounts.get(r.sector) || 0) + 1);
  }
  const loseSectorCounts = new Map<string, number>();
  for (const r of parsedLosers) {
    loseSectorCounts.set(r.sector, (loseSectorCounts.get(r.sector) || 0) + 1);
  }

  const mapRows = (
    list: RawTvRow[],
    sectorMap: Map<string, number>,
    side: 'winner' | 'loser'
  ): IntradayMoverRow[] =>
    list.map((r, idx) => {
      const { avgVolume20d, rvol } = computeAvg20dAndRvol(r);
      return {
        rank: idx + 1,
        market: params.market,
        exchange: r.exchange,
        ticker: r.ticker,
        companyName: r.companyName,
        currency,
        cmp: r.cmp,
        changePct: r.changePct,
        volume: r.volume,
        avgVolume20d,
        rvol,
        vwap: r.vwap,
        dayHigh: r.dayHigh,
        dayLow: r.dayLow,
        open: r.open,
        high52w: r.high52w,
        marketCap: r.marketCap,
        sector: r.sector,
        industry: r.industry,
        rsi: r.rsi,
        primaryCatalyst: deriveCatalyst(r, rvol, sectorMap.get(r.sector) || 1, side),
        intradayTradeBias: deriveIntradayTradeBias(r, rvol, side),
        side,
      };
    });

  return {
    winners: mapRows(parsedWinners, winSectorCounts, 'winner'),
    losers: mapRows(parsedLosers, loseSectorCounts, 'loser'),
    totalScanned: winRes.totalCount + loseRes.totalCount,
  };
}

const RISK_MANAGEMENT_NOTE =
  'Risk Protocol: Cap per-trade risk at 0.5%–1.0% of account equity sized strictly to your stop distance (Shares = Risk $ / |Entry − Stop|). Skip illiquid breakouts with RVOL < 1.2x or wide bid-ask spreads, avoid chasing moves >4% extended from VWAP, and never add to losing intraday positions.';

function buildMoversMarkdown(
  todayIso: string,
  indexBullets: string[],
  sections: MarketMoversSection[]
): string {
  const lines: string[] = [
    `# Intraday Top 10 Winners & Losers Brief (${todayIso})`,
    '',
    '## Broader Index Sentiment',
    ...indexBullets.map((b) => `- ${b}`),
    '',
  ];

  for (const sec of sections) {
    lines.push(`## ${sec.market === 'India' ? 'India (NSE / BSE)' : 'US Equities (NYSE / NASDAQ)'}`);
    lines.push('');
    lines.push('### Top 10 Intraday Winners');
    lines.push('| Ticker & Company | CMP & % Chg | RVOL (vs Avg) | Primary Catalyst | Intraday Trade Bias |');
    lines.push('|---|---:|---:|---|---|');
    for (const row of sec.winners) {
      lines.push(
        `| **${row.ticker}** (${row.companyName}) | ${fmtCurrency(row.cmp, row.currency)} (${fmtSignedPct(row.changePct)}) | ${row.rvol != null ? `${row.rvol.toFixed(2)}x` : 'N/A'} | ${row.primaryCatalyst} | ${row.intradayTradeBias} |`
      );
    }
    lines.push('');
    lines.push('### Top 10 Intraday Losers');
    lines.push('| Ticker & Company | CMP & % Chg | RVOL (vs Avg) | Primary Catalyst | Intraday Trade Bias |');
    lines.push('|---|---:|---:|---|---|');
    for (const row of sec.losers) {
      lines.push(
        `| **${row.ticker}** (${row.companyName}) | ${fmtCurrency(row.cmp, row.currency)} (${fmtSignedPct(row.changePct)}) | ${row.rvol != null ? `${row.rvol.toFixed(2)}x` : 'N/A'} | ${row.primaryCatalyst} | ${row.intradayTradeBias} |`
      );
    }
    lines.push('');
  }

  lines.push(`> ${RISK_MANAGEMENT_NOTE}`);
  return lines.join('\n');
}

export async function scanIntradayMovers(params: {
  market: ScanMarket;
  minVolume: number;
  minPriceIndia: number;
  minPriceUs: number;
  exchange: string;
}): Promise<IntradayScanResponse> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const targetMarkets: Array<'India' | 'USA'> =
    params.market === 'Both' ? ['India', 'USA'] : [params.market];

  const [benchData, ...marketResults] = await Promise.all([
    fetchMarketBenchmarks(),
    ...targetMarkets.map((m) =>
      fetchSingleMarketMovers({
        market: m,
        minVolume: params.minVolume,
        minPrice: m === 'India' ? params.minPriceIndia : params.minPriceUs,
        exchange: params.exchange,
      })
    ),
  ]);

  const indexTrendBullets =
    params.market === 'India'
      ? [benchData.indiaBullet]
      : params.market === 'USA'
        ? [benchData.usBullet]
        : [benchData.indiaBullet, benchData.usBullet];

  const sections: MarketMoversSection[] = targetMarkets.map((m, idx) => ({
    market: m,
    currency: m === 'India' ? 'INR' : 'USD',
    benchmarkSummary: m === 'India' ? benchData.indiaBullet : benchData.usBullet,
    winners: marketResults[idx].winners,
    losers: marketResults[idx].losers,
    totalScanned: marketResults[idx].totalScanned,
  }));

  return {
    fetchedAt: new Date().toISOString(),
    serverDate: todayIso,
    market: params.market,
    filtersApplied: {
      minVolume: params.minVolume,
      minPriceIndia: params.minPriceIndia,
      minPriceUs: params.minPriceUs,
      exchange: params.exchange,
    },
    benchmarks: benchData.benchmarks,
    indexTrendBullets,
    sections,
    riskManagementNote: RISK_MANAGEMENT_NOTE,
    markdownReport: buildMoversMarkdown(todayIso, indexTrendBullets, sections),
  };
}

async function fetchSingleMarket52wHigh(params: {
  market: 'India' | 'USA';
  minVolume: number;
  minPrice: number;
  maxDistancePct: number;
  capFilter: 'large_mid' | 'large_only';
  benchmarkChangePct: number | null;
}): Promise<{ candidates: Near52wHighRow[]; totalScanned: number }> {
  const tvEndpoint = params.market === 'India' ? 'india' : 'america';
  const currency: 'INR' | 'USD' = params.market === 'India' ? 'INR' : 'USD';

  // Large+Mid threshold: India >= ₹5,000 Cr (50B INR), Large >= ₹20,000 Cr (200B INR)
  // US: Large+Mid >= $2B USD, Large >= $10B USD
  const minMarketCap =
    params.market === 'India'
      ? params.capFilter === 'large_only'
        ? 200_000_000_000
        : 50_000_000_000
      : params.capFilter === 'large_only'
        ? 10_000_000_000
        : 2_000_000_000;

  const allowedExchanges =
    params.market === 'India' ? ['NSE', 'BSE'] : ['NYSE', 'NASDAQ', 'AMEX'];

  const baseFilter = [
    { left: 'type', operation: 'equal', right: 'stock' },
    { left: 'exchange', operation: 'in_range', right: allowedExchanges },
    { left: 'volume', operation: 'greater', right: params.minVolume },
    { left: 'close', operation: 'greater', right: params.minPrice },
    { left: 'market_cap_basic', operation: 'greater', right: minMarketCap },
    { left: 'price_52_week_high', operation: 'greater', right: 0 },
  ];

  // Fetch two complementary slices: high-RVOL institutional activity + strong 1M momentum leaders
  const [rvolSlice, momoSlice] = await Promise.all([
    postTvScan(tvEndpoint, {
      columns: [...STOCK_COLUMNS],
      filter: baseFilter,
      sort: { sortBy: 'relative_volume_10d_calc', sortOrder: 'desc' },
      range: [0, 120],
    }),
    postTvScan(tvEndpoint, {
      columns: [...STOCK_COLUMNS],
      filter: baseFilter,
      sort: { sortBy: 'Perf.1M', sortOrder: 'desc' },
      range: [0, 120],
    }),
  ]);

  const combined = dedupeByTickerPreferNse(
    [...rvolSlice.data, ...momoSlice.data]
      .map((row) => parseTvStockRow(row.d))
      .filter((r): r is RawTvRow => r !== null)
  );

  const scored: Near52wHighRow[] = [];

  for (const r of combined) {
    if (r.high52w == null || r.high52w <= 0) continue;
    const rawDist = ((r.high52w - r.cmp) / r.high52w) * 100;
    const dist = Math.max(0, round2(rawDist));
    if (rawDist < -0.5 || dist > params.maxDistancePct) continue;

    const { rvol } = computeAvg20dAndRvol(r);
    const rsVsIndex =
      params.benchmarkChangePct != null ? round2(r.changePct - params.benchmarkChangePct) : null;
    const aboveVwap = r.vwap != null ? r.cmp >= r.vwap : r.changePct >= 0;
    const aboveEma20 = r.ema20 != null ? r.cmp >= r.ema20 : true;
    const dayRangePct =
      r.dayHigh != null && r.dayLow != null && r.cmp > 0
        ? ((r.dayHigh - r.dayLow) / r.cmp) * 100
        : null;
    const atrPct = r.atr != null && r.cmp > 0 ? (r.atr / r.cmp) * 100 : null;
    const tightVcp = dayRangePct != null && atrPct != null && dayRangePct <= atrPct * 1.05;

    // Quantitative institutional accumulation conviction (0-100)
    let score = 0;
    // 1. Proximity to 52W High (closer = stronger resistance pressure, max 30 pts)
    score += Math.max(0, Math.round(30 - dist * 2.5));
    // 2. Relative Volume confirmation (max 25 pts)
    if (rvol != null) {
      if (rvol >= 2.5) score += 25;
      else if (rvol >= 1.5) score += 20;
      else if (rvol >= 1.1) score += 14;
      else score += 6;
    }
    // 3. Relative Strength vs Benchmark Index (max 20 pts)
    if (rsVsIndex != null) {
      if (rsVsIndex >= 2.0) score += 20;
      else if (rsVsIndex >= 0.5) score += 15;
      else if (rsVsIndex >= 0) score += 10;
      else score += 3;
    }
    // 4. Intraday VWAP + EMA20 structural trend (max 15 pts)
    if (aboveVwap) score += 9;
    if (aboveEma20) score += 6;
    // 5. Tight consolidation / VCP or fresh breakout (max 10 pts)
    if (dist <= 1.2 && r.changePct > 0) score += 10;
    else if (tightVcp) score += 8;
    else if (r.perf1M != null && r.perf1M >= 5) score += 6;

    const noteParts: string[] = [];
    if (dist <= 1.0 && r.changePct >= 0.5) {
      noteParts.push(
        `Breakout testing 52W high (${rvol != null ? `${rvol.toFixed(1)}x RVOL` : 'active volume'})`
      );
    } else if (tightVcp) {
      noteParts.push(
        `Tight VCP consolidation (${dayRangePct?.toFixed(1)}% range vs ${atrPct?.toFixed(1)}% ATR) below resistance`
      );
    } else {
      noteParts.push(
        `Accumulation ${dist.toFixed(1)}% off highs (${rvol != null ? `${rvol.toFixed(1)}x RVOL` : 'liquid tape'})`
      );
    }
    if (rsVsIndex != null) {
      const idxName = params.market === 'India' ? 'Nifty 50' : 'S&P 500';
      noteParts.push(
        rsVsIndex >= 0
          ? `Outperforming ${idxName} (${fmtSignedPct(rsVsIndex)} RS)`
          : `${fmtSignedPct(rsVsIndex)} vs ${idxName}`
      );
    }
    if (r.vwap != null) {
      noteParts.push(aboveVwap ? `Holding above VWAP (${fmtCurrency(r.vwap, currency)})` : `Below VWAP (${fmtCurrency(r.vwap, currency)})`);
    }

    // Breakout Trigger Level & Stop-Loss Zone (quantitative from 52W High, Day High, Day Low, VWAP, ATR)
    const triggerLevel =
      dist <= 2.5
        ? round2(r.high52w)
        : r.dayHigh != null && r.dayHigh > r.cmp
          ? round2(r.dayHigh)
          : round2(r.cmp * 1.01);
    const triggerNote =
      dist <= 2.5
        ? `Breakout > ${fmtCurrency(triggerLevel, currency)} (52W High)`
        : `Breakout > ${fmtCurrency(triggerLevel, currency)} (Day High → 52W ${fmtCurrency(r.high52w, currency)})`;

    const atrBuffer = r.atr != null && r.atr > 0 ? r.atr : r.cmp * 0.022;
    const baseStop =
      r.dayLow != null && r.dayLow < r.cmp && r.cmp - r.dayLow <= atrBuffer * 1.6
        ? r.dayLow
        : r.cmp - atrBuffer;
    const stopLow = round2(Math.max(0.01, baseStop - atrBuffer * 0.25));
    const stopHigh = round2(Math.max(stopLow, baseStop + atrBuffer * 0.1));
    const stopNote = `${fmtCurrency(stopLow, currency)}–${fmtCurrency(stopHigh, currency)} (${
      r.dayLow != null && Math.abs(baseStop - r.dayLow) < 0.05 ? 'Day Low' : '1× ATR'
    } zone)`;

    scored.push({
      rank: 0,
      market: params.market,
      exchange: r.exchange,
      ticker: r.ticker,
      companyName: r.companyName,
      currency,
      cmp: r.cmp,
      changePct: r.changePct,
      high52w: r.high52w,
      distanceBelow52wHighPct: dist,
      volume: r.volume,
      rvol,
      vwap: r.vwap,
      dayHigh: r.dayHigh,
      dayLow: r.dayLow,
      atr: r.atr,
      rsi: r.rsi,
      marketCap: r.marketCap,
      sector: r.sector,
      relativeStrengthVsIndex: rsVsIndex,
      convictionScore: Math.min(100, score),
      volumePriceActionNote: noteParts.join(' · '),
      breakoutTriggerLevel: triggerLevel,
      breakoutTriggerNote: triggerNote,
      stopLossLow: stopLow,
      stopLossHigh: stopHigh,
      stopLossNote: stopNote,
    });
  }

  const top10 = scored
    .sort((a, b) => {
      if (b.convictionScore !== a.convictionScore) return b.convictionScore - a.convictionScore;
      return a.distanceBelow52wHighPct - b.distanceBelow52wHighPct;
    })
    .slice(0, 10)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  return {
    candidates: top10,
    totalScanned: rvolSlice.totalCount,
  };
}

function build52wMarkdown(
  todayIso: string,
  indexBullets: string[],
  sections: Market52wSection[]
): string {
  const lines: string[] = [
    `# Stocks Within 10% of 52-Week High — Institutional Accumulation Scan (${todayIso})`,
    '',
    '## Broader Index Sentiment',
    ...indexBullets.map((b) => `- ${b}`),
    '',
  ];

  for (const sec of sections) {
    lines.push(`## ${sec.market === 'India' ? 'India Large & Mid-Cap (NSE / BSE)' : 'US Large & Mid-Cap (NYSE / NASDAQ)'}`);
    lines.push('');
    lines.push('| Ticker & CMP | 52-Week High | % Below 52W High | Volume & Price Action Note | Breakout Trigger & Stop-Loss Zone |');
    lines.push('|---|---:|---:|---|---|');
    for (const row of sec.candidates) {
      lines.push(
        `| **${row.ticker}** — ${fmtCurrency(row.cmp, row.currency)} (${fmtSignedPct(row.changePct)}) | ${fmtCurrency(row.high52w, row.currency)} | ${row.distanceBelow52wHighPct.toFixed(2)}% | ${row.volumePriceActionNote} | ${row.breakoutTriggerNote}; SL: ${row.stopLossNote} |`
      );
    }
    lines.push('');
  }

  lines.push(`> ${RISK_MANAGEMENT_NOTE}`);
  return lines.join('\n');
}

export async function scanNear52wHigh(params: {
  market: ScanMarket;
  minVolume: number;
  minPriceIndia: number;
  minPriceUs: number;
  maxDistancePct: number;
  capFilter: 'large_mid' | 'large_only';
}): Promise<High52wScanResponse> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const targetMarkets: Array<'India' | 'USA'> =
    params.market === 'Both' ? ['India', 'USA'] : [params.market];

  const benchData = await fetchMarketBenchmarks();
  const niftyChg = benchData.benchmarks.find((b) => b.name === 'Nifty 50')?.changePct ?? null;
  const spyChg = benchData.benchmarks.find((b) => b.name === 'S&P 500 (SPY)')?.changePct ?? null;

  const marketResults = await Promise.all(
    targetMarkets.map((m) =>
      fetchSingleMarket52wHigh({
        market: m,
        minVolume: params.minVolume,
        minPrice: m === 'India' ? params.minPriceIndia : params.minPriceUs,
        maxDistancePct: params.maxDistancePct,
        capFilter: params.capFilter,
        benchmarkChangePct: m === 'India' ? niftyChg : spyChg,
      })
    )
  );

  const indexTrendBullets =
    params.market === 'India'
      ? [benchData.indiaBullet]
      : params.market === 'USA'
        ? [benchData.usBullet]
        : [benchData.indiaBullet, benchData.usBullet];

  const sections: Market52wSection[] = targetMarkets.map((m, idx) => ({
    market: m,
    currency: m === 'India' ? 'INR' : 'USD',
    benchmarkSummary: m === 'India' ? benchData.indiaBullet : benchData.usBullet,
    candidates: marketResults[idx].candidates,
    totalScanned: marketResults[idx].totalScanned,
  }));

  return {
    fetchedAt: new Date().toISOString(),
    serverDate: todayIso,
    market: params.market,
    filtersApplied: {
      minVolume: params.minVolume,
      minPriceIndia: params.minPriceIndia,
      minPriceUs: params.minPriceUs,
      maxDistancePct: params.maxDistancePct,
      capFilter: params.capFilter,
    },
    benchmarks: benchData.benchmarks,
    indexTrendBullets,
    sections,
    riskManagementNote: RISK_MANAGEMENT_NOTE,
    markdownReport: build52wMarkdown(todayIso, indexTrendBullets, sections),
  };
}
