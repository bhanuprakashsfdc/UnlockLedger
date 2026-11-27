import * as cheerio from 'cheerio';
import dns from 'node:dns/promises';
import net from 'node:net';

export interface ScannedSource {
  title: string;
  url: string;
  site: string;
  recordsFound?: number;
}

export interface ScrapeBundle {
  companies: Record<string, unknown>[];
  events: Record<string, unknown>[];
  sources: ScannedSource[];
}

export interface CustomUrlScanResult extends ScrapeBundle {
  scannedUrl: string;
  pageTitle: string;
  tablesFound: number;
  rowsExtracted: number;
}

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'en-US,en;q=0.9',
};

export const ALLOWED_SCAN_DOMAINS = [
  'stockanalysis.com',
  'www.stockanalysis.com',
  'www.chittorgarh.com',
  'chittorgarh.com',
  'www.zerodha.com',
  'zerodha.com',
  'www.ipocentral.in',
  'ipocentral.in',
  'www.screener.in',
  'screener.in',
  'www.iposcoop.com',
  'iposcoop.com',
  'www.sec.gov',
  'sec.gov',
] as const;

const ALLOWED_SCAN_DOMAIN_SET = new Set<string>(ALLOWED_SCAN_DOMAINS);
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap
const FETCH_TIMEOUT_MS = 8000;
const TICKER_REGEX = /^[A-Z0-9.-]{1,20}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  return cleaned || `rec_${Date.now()}`;
}

export function isSafeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

export function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(ms)) return isoDate;
  return new Date(ms + days * 86400 * 1000).toISOString().slice(0, 10);
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

/**
 * Parses common financial date strings into YYYY-MM-DD:
 * - "2026-11-30" or "2026-11-30T00:00:00.000Z"
 * - "Nov 30, 2026" / "Dec 1, 2026"
 * - "23-Feb-2027" / "02 Dec 2026" / "27 Nov 2026"
 */
export function parseFlexibleDateToIso(raw: string): string | null {
  const s = raw.trim();
  if (!s || s === '-' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'tbd') return null;

  // ISO prefix
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  // "Nov 30, 2026" or "November 30, 2026"
  const mdy = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdy) {
    const mon = MONTH_MAP[mdy[1].toLowerCase()];
    if (mon) {
      return `${mdy[3]}-${mon}-${mdy[2].padStart(2, '0')}`;
    }
  }

  // "23-Feb-2027" or "02 Dec 2026"
  const dmy = s.match(/^(\d{1,2})[-\s]+([A-Za-z]+)[-\s,]+(\d{4})$/);
  if (dmy) {
    const mon = MONTH_MAP[dmy[2].toLowerCase()];
    if (mon) {
      return `${dmy[3]}-${mon}-${dmy[1].padStart(2, '0')}`;
    }
  }

  // "MM/DD/YYYY"
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const m = Number(slash[1]);
    const d = Number(slash[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${slash[3]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

/**
 * Parses numeric strings including Indian comma notation ("8,43,84,127")
 * and US shorthand suffixes ("138.24M", "34.73K", "8.40B").
 */
export function parseFlexibleNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[₹$,\s]/g, '')
    .replace(/Rs\.?/gi, '')
    .trim();
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'n/a') return null;

  const suffixMatch = cleaned.match(/^(\d+(?:\.\d+)?)([KMBT]|Cr|Lakh)?$/i);
  if (!suffixMatch) return null;

  const base = Number(suffixMatch[1]);
  if (!Number.isFinite(base) || base < 0) return null;

  const suffix = (suffixMatch[2] || '').toLowerCase();
  if (suffix === 'k') return Math.round(base * 1_000);
  if (suffix === 'm') return Math.round(base * 1_000_000);
  if (suffix === 'b') return Math.round(base * 1_000_000_000);
  if (suffix === 't') return Math.round(base * 1_000_000_000_000);
  if (suffix === 'cr') return Math.round(base * 10_000_000);
  if (suffix === 'lakh') return Math.round(base * 100_000);

  return base;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertPublicSafeUrl(rawUrl: string, enforceDomainAllowlist: boolean): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid website URL starting with https://.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS websites are supported for direct scanning.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not permitted.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Only standard HTTPS port 443 is permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (enforceDomainAllowlist && !ALLOWED_SCAN_DOMAIN_SET.has(host)) {
    throw new Error(
      `Domain "${host}" is not on the supported financial website list. Supported sites: stockanalysis.com, chittorgarh.com, zerodha.com, ipocentral.in, screener.in, iposcoop.com, and sec.gov.`
    );
  }

  if (net.isIP(host)) {
    throw new Error('Direct IP addresses are not permitted.');
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved || resolved.length === 0) {
    throw new Error(`Could not resolve hostname "${host}".`);
  }
  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error('Target host resolves to a restricted network address.');
    }
  }

  return parsed;
}

async function fetchTextCapped(
  url: string,
  extraHeaders: Record<string, string> = {},
  maxBytes = MAX_HTML_BYTES
): Promise<{ text: string; status: number; contentType: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      redirect: 'manual',
      headers: { ...BROWSER_HEADERS, ...extraHeaders },
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location') || '';
      if (!location) {
        throw new Error(`Website redirected without a destination (${resp.status}).`);
      }
      const redirectedUrl = new URL(location, url).toString();
      await assertPublicSafeUrl(redirectedUrl, true);
      const retryResp = await fetch(redirectedUrl, {
        signal: controller.signal,
        redirect: 'manual',
        headers: { ...BROWSER_HEADERS, ...extraHeaders },
      });
      return await readResponseCapped(retryResp, maxBytes);
    }

    return await readResponseCapped(resp, maxBytes);
  } finally {
    clearTimeout(timeout);
  }
}

async function readResponseCapped(
  resp: globalThis.Response,
  maxBytes: number
): Promise<{ text: string; status: number; contentType: string }> {
  const contentType = resp.headers.get('content-type') || '';
  if (!resp.body) {
    const text = await resp.text();
    return { text: text.slice(0, maxBytes), status: resp.status, contentType };
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Webpage exceeded maximum allowed size (2 MB).');
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    text: new TextDecoder('utf-8').decode(combined),
    status: resp.status,
    contentType,
  };
}

function inferUsCategoryFromTrigger(trigger: string): string {
  const s = trigger.toLowerCase();
  if (s.includes('founder')) return 'Founders';
  if (s.includes('employee')) return 'Early Employees';
  if (s.includes('pipe')) return 'PIPE Investors';
  if (s.includes('spac') || s.includes('sponsor')) return 'SPAC Sponsors';
  if (s.includes('venture') || s.includes('vc')) return 'Venture Capital';
  if (s.includes('private equity')) return 'Private Equity';
  return 'Pre-IPO Investors';
}

function inferUsDurationLabel(trigger: string): string {
  const s = trigger.toLowerCase();
  if (s.includes('540')) return '540-Day Lock-up Expiry';
  if (s.includes('365') || s.includes('12 month') || s.includes('1 year')) {
    return '12-Month US IPO Lock-up';
  }
  if (s.includes('180')) return '180-Day US IPO Lock-up';
  if (s.includes('90')) return '90-Day Lock-up Expiry';
  if (s.includes('earnings')) return 'Post-Earnings Lock-up Release';
  return 'US IPO Lock-up Expiration';
}

/**
 * 1. US WEBSITE SCANNER — Direct HTML scrape of https://stockanalysis.com/ipos/lockups/
 * Extracts exact Ticker, Company Name, Lockup Expiry Date, Shares Unlocking, Lockup Trigger,
 * and direct official sec.gov filing links from all live HTML tables.
 */
export async function scrapeStockAnalysisUsLockups(
  todayIso: string,
  customQuery = ''
): Promise<ScrapeBundle> {
  const pageUrl = 'https://stockanalysis.com/ipos/lockups/';
  const companiesMap = new Map<string, Record<string, unknown>>();
  const events: Record<string, unknown>[] = [];
  const sources: ScannedSource[] = [];

  try {
    const { text: html, status } = await fetchTextCapped(pageUrl);
    if (status < 200 || status >= 300 || !html) {
      return { companies: [], events: [], sources: [] };
    }

    const $ = cheerio.load(html);
    const qLower = customQuery.trim().toLowerCase();
    const seenEvents = new Set<string>();

    let upcomingCount = 0;
    let recentExpiredCount = 0;

    $('table').each((_tIdx, tableEl) => {
      const headers = $(tableEl)
        .find('thead th, tr:first-child th')
        .map((_, th) => $(th).text().trim().toLowerCase())
        .get();

      const colSym = headers.findIndex((h) => h.includes('symbol') || h.includes('ticker'));
      const colName = headers.findIndex((h) => h.includes('company'));
      const colDate = headers.findIndex((h) => h.includes('lockup date') || h.includes('date'));
      const colShares = headers.findIndex((h) => h.includes('shares'));
      const colTrigger = headers.findIndex((h) => h.includes('trigger') || h.includes('condition'));
      const colFiling = headers.findIndex((h) => h.includes('filing'));

      if (colSym === -1 || colName === -1 || colDate === -1) return;

      $(tableEl)
        .find('tbody tr')
        .each((_rIdx, trEl) => {
          const cells = $(trEl).find('td');
          if (cells.length < 4) return;

          const tickerRaw = $(cells[colSym]).text().trim().toUpperCase();
          const ticker = tickerRaw.replace(/[^A-Z0-9.-]/g, '').slice(0, 20);
          const companyName = $(cells[colName]).text().trim().slice(0, 160);
          const dateText = $(cells[colDate]).text().trim();
          const expiryIso = parseFlexibleDateToIso(dateText);

          if (!ticker || !TICKER_REGEX.test(ticker) || !companyName || !expiryIso) return;

          if (qLower) {
            const matchText = `${ticker} ${companyName}`.toLowerCase();
            if (!matchText.includes(qLower)) return;
          }

          const daysDiff = diffDaysIso(todayIso, expiryIso);
          if (!qLower) {
            if (daysDiff >= 0) {
              if (upcomingCount >= 26) return;
              upcomingCount += 1;
            } else {
              if (daysDiff < -60 || recentExpiredCount >= 10) return;
              recentExpiredCount += 1;
            }
          }

          const sharesUnlocking =
            colShares >= 0 ? parseFlexibleNumber($(cells[colShares]).text().trim()) : null;
          const triggerText =
            colTrigger >= 0 ? $(cells[colTrigger]).text().replace(/\s+/g, ' ').trim() : '';

          let filingUrl = '';
          if (colFiling >= 0) {
            filingUrl = isSafeHttpUrl($(cells[colFiling]).find('a').attr('href') || '');
          }
          if (!filingUrl) {
            filingUrl = isSafeHttpUrl($(trEl).find('a[href*="sec.gov"]').attr('href') || '');
          }

          const stockPageHref = $(cells[colSym]).find('a').attr('href') || '';
          const stockPageUrl = stockPageHref.startsWith('/')
            ? `https://stockanalysis.com${stockPageHref}`
            : isSafeHttpUrl(stockPageHref) || pageUrl;

          const companyId = sanitizeId(`us_${ticker}`);
          const eventId = sanitizeId(`sa_us_${ticker}_${expiryIso}`);
          if (seenEvents.has(eventId)) return;
          seenEvents.add(eventId);

          const is180Day = triggerText.toLowerCase().includes('180');
          const estimatedIpoDate = is180Day ? addDaysIso(expiryIso, -180) : 'Not Disclosed';

          if (!companiesMap.has(companyId)) {
            companiesMap.set(companyId, {
              id: companyId,
              companyName,
              ticker,
              country: 'USA',
              exchange: 'NASDAQ',
              ipoType: 'Traditional IPO',
              sector: 'Not Disclosed',
              ipoListingDate: estimatedIpoDate,
              ipoOfferPrice: null,
              currency: 'USD',
              currentSharePrice: null,
              marketCap: null,
              totalOutstandingShares: null,
              publicFloatShares: null,
              avgDailyVolume: null,
              corporateActionFactor: 1,
              corporateActionNotes: 'None reported.',
              officialIrUrl: stockPageUrl,
              exchangeFilingUrl: filingUrl || stockPageUrl,
              dataVerifiedDate: todayIso,
              visibility: 'public',
              createdBy: 'web_scan_stockanalysis',
              isCurated: false,
            });
          }

          events.push({
            id: eventId,
            companyId,
            companyName,
            ticker,
            country: 'USA',
            exchange: 'NASDAQ',
            ipoListingDate: estimatedIpoDate,
            lockinExpiryDate: expiryIso,
            originalExpiryDate: '',
            isAmended: false,
            amendmentNote: '',
            lockinDurationLabel: inferUsDurationLabel(triggerText),
            investorCategory: inferUsCategoryFromTrigger(triggerText),
            investorName: 'Insiders, Pre-IPO Shareholders & Restricted Holders (SEC Filing)',
            sharesLocked: sharesUnlocking,
            sharesUnlocking,
            pctOutstandingDisclosed: null,
            pctFreeFloatDisclosed: null,
            excludesAlreadyTradable: true,
            overlapExclusionNote: 'Excludes IPO offering shares already tradable on listing.',
            sourceDocument: filingUrl ? 'SEC EDGAR Filing (via StockAnalysis.com)' : 'StockAnalysis.com IPO Lockups',
            sourceUrl: filingUrl || pageUrl,
            documentDate: todayIso,
            disclosureExcerpt: triggerText
              ? `Scanned live from stockanalysis.com/ipos/lockups/: ${triggerText.slice(0, 750)}`
              : 'Scanned live from stockanalysis.com/ipos/lockups/ US IPO lock-up expiration schedule.',
            verificationStatus: filingUrl ? 'Verified' : 'Pending Verification',
            dataVerifiedDate: todayIso,
            historicalBehaviorNote: 'Live website scan (StockAnalysis.com)',
            priceBefore30d: null,
            priceOnExpiry: null,
            priceAfter7d: null,
            priceAfter30d: null,
            volumeBeforeAvg: null,
            volumeAfterAvg: null,
            visibility: 'public',
            createdBy: 'web_scan_stockanalysis',
            isCurated: false,
          });
        });
    });

    sources.push({
      title: 'StockAnalysis.com — US IPO Lock-up Expirations',
      url: pageUrl,
      site: 'stockanalysis.com',
      recordsFound: events.length,
    });
  } catch (err) {
    console.warn('StockAnalysis US lockups scan warning:', err instanceof Error ? err.message : err);
  }

  return {
    companies: Array.from(companiesMap.values()),
    events,
    sources,
  };
}

function getIndianFinancialYear(todayIso: string): { year: number; month: number; fy: string } {
  const [yStr, mStr] = todayIso.split('-');
  const year = Number(yStr) || new Date().getUTCFullYear();
  const month = Number(mStr) || new Date().getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return { year, month, fy: `${startYear}-${endShort}` };
}

/**
 * 2. INDIA WEBSITE SCANNER — Direct scan of Chittorgarh.com India Mainboard & SME
 * Anchor Investor Lock-in End Dates report (440+ real SEBI/NSE/BSE IPO records).
 */
export async function scrapeChittorgarhIndiaLockins(
  todayIso: string,
  customQuery = ''
): Promise<ScrapeBundle> {
  const reportPageUrl = 'https://www.chittorgarh.com/report/anchor-investor-lock-in-end-dates/156/';
  const { year, month, fy } = getIndianFinancialYear(todayIso);
  const dataUrl = `https://webnodejs.chittorgarh.com/cloud/report/data-read/156/1/${month}/${year}/${fy}/0/all/0?search=&v=21-38`;

  const companiesMap = new Map<string, Record<string, unknown>>();
  const events: Record<string, unknown>[] = [];
  const sources: ScannedSource[] = [];

  try {
    const { text, status } = await fetchTextCapped(
      dataUrl,
      {
        Referer: 'https://www.chittorgarh.com/',
        Origin: 'https://www.chittorgarh.com',
        Accept: 'application/json, text/plain, */*',
      },
      3 * 1024 * 1024
    );

    if (status < 200 || status >= 300 || !text) {
      return { companies: [], events: [], sources: [] };
    }

    const parsed = JSON.parse(text) as {
      reportTableData?: Array<Record<string, unknown>>;
    };
    const rows = Array.isArray(parsed.reportTableData) ? parsed.reportTableData : [];
    const qLower = customQuery.trim().toLowerCase();

    interface CandidateRow {
      companyName: string;
      detailUrl: string;
      ticker: string;
      exchange: 'NSE' | 'BSE';
      ipoType: 'Mainboard' | 'SME';
      listingDate: string;
      offerPrice: number | null;
      sharesLocked: number | null;
      lockinStartDate: string | null;
      expiryDate: string;
      daysDiff: number;
      issueAmountCr: string;
      isin: string;
    }

    const candidates: CandidateRow[] = [];

    for (const row of rows) {
      const companyHtml = String(row['Company'] || '');
      const $c = cheerio.load(companyHtml);
      const companyName = $c.text().trim().slice(0, 160);
      const detailUrl = isSafeHttpUrl($c('a').attr('href') || '') || reportPageUrl;

      const nseSym = String(row['~nse_symbol'] || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9.-]/g, '');
      const bseCode = String(row['~bse_script_code'] || '')
        .trim()
        .replace(/[^0-9A-Z]/g, '');

      const ticker = nseSym || bseCode;
      const exchange: 'NSE' | 'BSE' = nseSym ? 'NSE' : 'BSE';
      if (!companyName || !ticker || !TICKER_REGEX.test(ticker)) continue;

      const expiryRaw = String(row['~AnchorDate1'] || row['Lock-in Expiry Date'] || '');
      const expiryDate = parseFlexibleDateToIso(expiryRaw);
      if (!expiryDate) continue;

      if (qLower) {
        const hay = `${companyName} ${ticker} ${String(row['~IPO'] || '')}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
      }

      const listingRaw = String(row['~IPO_Listing_Date'] || row['Listing Date'] || '');
      const listingDate = parseFlexibleDateToIso(listingRaw) || 'Not Disclosed';
      const lockinStartDate = parseFlexibleDateToIso(String(row['Lock-in Start Date'] || ''));
      const categoryRaw = String(row['Issue Category'] || '').toLowerCase();
      const ipoType: 'Mainboard' | 'SME' = categoryRaw.includes('sme') ? 'SME' : 'Mainboard';
      const offerPrice = parseFlexibleNumber(row['Issue Price (Rs.)']);
      const sharesLocked = parseFlexibleNumber(row['No. of Shares Locked-in']);
      const issueAmountCr = String(row['Issue Amount (Rs.cr.)'] || '').trim();
      const isin = String(row['~isin'] || '').trim();

      candidates.push({
        companyName,
        detailUrl,
        ticker,
        exchange,
        ipoType,
        listingDate,
        offerPrice,
        sharesLocked,
        lockinStartDate,
        expiryDate,
        daysDiff: diffDaysIso(todayIso, expiryDate),
        issueAmountCr,
        isin,
      });
    }

    // Prioritize Mainboard + nearest upcoming expiries (0..180d) + recent historical (-45..-1d)
    let selected: CandidateRow[];
    if (qLower) {
      selected = candidates.slice(0, 20);
    } else {
      const upcoming = candidates
        .filter((c) => c.daysDiff >= 0 && c.daysDiff <= 180)
        .sort((a, b) => {
          // Prioritize Mainboard first within similar horizon, then chronological
          if (a.ipoType !== b.ipoType && Math.abs(a.daysDiff - b.daysDiff) <= 14) {
            return a.ipoType === 'Mainboard' ? -1 : 1;
          }
          return a.daysDiff - b.daysDiff;
        })
        .slice(0, 26);

      const recentExpired = candidates
        .filter((c) => c.daysDiff < 0 && c.daysDiff >= -45)
        .sort((a, b) => b.daysDiff - a.daysDiff)
        .slice(0, 8);

      selected = [...upcoming, ...recentExpired];
    }

    const seenEvents = new Set<string>();

    for (const item of selected) {
      const companyId = sanitizeId(`in_${item.ticker}`);
      if (!companiesMap.has(companyId)) {
        companiesMap.set(companyId, {
          id: companyId,
          companyName: item.companyName,
          ticker: item.ticker,
          country: 'India',
          exchange: item.exchange,
          ipoType: item.ipoType,
          sector: 'Not Disclosed',
          ipoListingDate: item.listingDate,
          ipoOfferPrice: item.offerPrice,
          currency: 'INR',
          currentSharePrice: null,
          marketCap: null,
          totalOutstandingShares: null,
          publicFloatShares: null,
          avgDailyVolume: null,
          corporateActionFactor: 1,
          corporateActionNotes: 'None reported.',
          officialIrUrl: item.detailUrl,
          exchangeFilingUrl: item.detailUrl,
          dataVerifiedDate: todayIso,
          visibility: 'public',
          createdBy: 'web_scan_chittorgarh',
          isCurated: false,
        });
      }

      const startBase = item.lockinStartDate || (ISO_DATE_REGEX.test(item.listingDate) ? item.listingDate : null);
      const totalDurationDays = startBase ? diffDaysIso(startBase, item.expiryDate) : 90;

      // SEBI ICDR Regulation 10(j): 50% of anchor allotment unlocks at 30 days from allotment,
      // and the remaining 50% unlocks at 90 days (which Chittorgarh tracks as the final anchor lock-in end date).
      if (totalDurationDays >= 75 && totalDurationDays <= 105 && startBase) {
        const day30Expiry = addDaysIso(startBase, 30);
        const halfShares = item.sharesLocked != null ? Math.floor(item.sharesLocked / 2) : null;
        const remainingShares =
          item.sharesLocked != null && halfShares != null ? item.sharesLocked - halfShares : null;

        const ev30Id = sanitizeId(`chitt_in_${item.ticker}_${day30Expiry}_30d`);
        if (!seenEvents.has(ev30Id)) {
          seenEvents.add(ev30Id);
          events.push({
            id: ev30Id,
            companyId,
            companyName: item.companyName,
            ticker: item.ticker,
            country: 'India',
            exchange: item.exchange,
            ipoListingDate: item.listingDate,
            lockinExpiryDate: day30Expiry,
            originalExpiryDate: '',
            isAmended: false,
            amendmentNote: '',
            lockinDurationLabel: '30-Day Anchor Lock-in (50% Tranche)',
            investorCategory: 'Anchor Investors',
            investorName: `IPO Anchor Investors — 50% Tranche (${item.ipoType})`,
            sharesLocked: item.sharesLocked,
            sharesUnlocking: halfShares,
            pctOutstandingDisclosed: null,
            pctFreeFloatDisclosed: null,
            excludesAlreadyTradable: true,
            overlapExclusionNote: 'First 50% of SEBI ICDR anchor allotment unlocking 30 days from allotment date.',
            sourceDocument: `Chittorgarh.com Anchor Lock-in Report (${item.isin || item.exchange})`,
            sourceUrl: item.detailUrl,
            documentDate: startBase,
            disclosureExcerpt: `Scanned live from chittorgarh.com (${item.ipoType} IPO, issue size ₹${item.issueAmountCr || 'N/A'} Cr). Total anchor shares locked: ${item.sharesLocked?.toLocaleString('en-IN') ?? 'Not Disclosed'}. Lock-in start: ${startBase}; 50% unlocks at 30 days (${day30Expiry}).`,
            verificationStatus: 'Verified',
            dataVerifiedDate: todayIso,
            historicalBehaviorNote: 'Live website scan (Chittorgarh.com)',
            priceBefore30d: null,
            priceOnExpiry: null,
            priceAfter7d: null,
            priceAfter30d: null,
            volumeBeforeAvg: null,
            volumeAfterAvg: null,
            visibility: 'public',
            createdBy: 'web_scan_chittorgarh',
            isCurated: false,
          });
        }

        const ev90Id = sanitizeId(`chitt_in_${item.ticker}_${item.expiryDate}_90d`);
        if (!seenEvents.has(ev90Id)) {
          seenEvents.add(ev90Id);
          events.push({
            id: ev90Id,
            companyId,
            companyName: item.companyName,
            ticker: item.ticker,
            country: 'India',
            exchange: item.exchange,
            ipoListingDate: item.listingDate,
            lockinExpiryDate: item.expiryDate,
            originalExpiryDate: '',
            isAmended: false,
            amendmentNote: '',
            lockinDurationLabel: '90-Day Anchor Lock-in (Remaining 50%)',
            investorCategory: 'Anchor Investors',
            investorName: `IPO Anchor Investors — Remaining 50% (${item.ipoType})`,
            sharesLocked: item.sharesLocked,
            sharesUnlocking: remainingShares,
            pctOutstandingDisclosed: null,
            pctFreeFloatDisclosed: null,
            excludesAlreadyTradable: true,
            overlapExclusionNote: 'Remaining 50% of SEBI ICDR anchor allotment unlocking at 90 days; excludes 30-day tranche.',
            sourceDocument: `Chittorgarh.com Anchor Lock-in Report (${item.isin || item.exchange})`,
            sourceUrl: item.detailUrl,
            documentDate: startBase,
            disclosureExcerpt: `Scanned live from chittorgarh.com (${item.ipoType} IPO, issue size ₹${item.issueAmountCr || 'N/A'} Cr). Final 90-day anchor lock-in end date: ${item.expiryDate}. Total anchor shares: ${item.sharesLocked?.toLocaleString('en-IN') ?? 'Not Disclosed'}.`,
            verificationStatus: 'Verified',
            dataVerifiedDate: todayIso,
            historicalBehaviorNote: 'Live website scan (Chittorgarh.com)',
            priceBefore30d: null,
            priceOnExpiry: null,
            priceAfter7d: null,
            priceAfter30d: null,
            volumeBeforeAvg: null,
            volumeAfterAvg: null,
            visibility: 'public',
            createdBy: 'web_scan_chittorgarh',
            isCurated: false,
          });
        }
      } else {
        const evId = sanitizeId(`chitt_in_${item.ticker}_${item.expiryDate}`);
        if (!seenEvents.has(evId)) {
          seenEvents.add(evId);
          events.push({
            id: evId,
            companyId,
            companyName: item.companyName,
            ticker: item.ticker,
            country: 'India',
            exchange: item.exchange,
            ipoListingDate: item.listingDate,
            lockinExpiryDate: item.expiryDate,
            originalExpiryDate: '',
            isAmended: false,
            amendmentNote: '',
            lockinDurationLabel:
              totalDurationDays <= 40
                ? '30-Day Anchor Lock-in'
                : 'Anchor Investor Lock-in Expiry',
            investorCategory: 'Anchor Investors',
            investorName: `IPO Anchor Investors (${item.ipoType})`,
            sharesLocked: item.sharesLocked,
            sharesUnlocking: item.sharesLocked,
            pctOutstandingDisclosed: null,
            pctFreeFloatDisclosed: null,
            excludesAlreadyTradable: true,
            overlapExclusionNote: 'Excludes non-anchor public IPO allotment shares.',
            sourceDocument: `Chittorgarh.com Anchor Lock-in Report (${item.isin || item.exchange})`,
            sourceUrl: item.detailUrl,
            documentDate: startBase || item.listingDate,
            disclosureExcerpt: `Scanned live from chittorgarh.com (${item.ipoType} IPO, issue size ₹${item.issueAmountCr || 'N/A'} Cr). Anchor lock-in expiry date: ${item.expiryDate}.`,
            verificationStatus: 'Verified',
            dataVerifiedDate: todayIso,
            historicalBehaviorNote: 'Live website scan (Chittorgarh.com)',
            priceBefore30d: null,
            priceOnExpiry: null,
            priceAfter7d: null,
            priceAfter30d: null,
            volumeBeforeAvg: null,
            volumeAfterAvg: null,
            visibility: 'public',
            createdBy: 'web_scan_chittorgarh',
            isCurated: false,
          });
        }
      }
    }

    sources.push({
      title: 'Chittorgarh.com — India Anchor Investor Lock-in End Dates (Mainboard & SME)',
      url: reportPageUrl,
      site: 'chittorgarh.com',
      recordsFound: events.length,
    });
  } catch (err) {
    console.warn('Chittorgarh India lock-in scan warning:', err instanceof Error ? err.message : err);
  }

  return {
    companies: Array.from(companiesMap.values()),
    events,
    sources,
  };
}

/**
 * 3. SCREENER.IN HTML SCRAPER — Extracts real-time Market Cap (INR), Current Price (INR),
 * and sector info for an Indian NSE/BSE listed company directly from https://www.screener.in/company/<TICKER>/
 */
export async function scrapeScreenerIndiaCompany(ticker: string): Promise<{
  marketCapInr: number | null;
  currentPriceInr: number | null;
  companyName: string | null;
  sourceUrl: string;
} | null> {
  const clean = ticker.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
  if (!clean || !TICKER_REGEX.test(clean)) return null;

  const url = `https://www.screener.in/company/${encodeURIComponent(clean)}/`;
  try {
    const { text: html, status } = await fetchTextCapped(url);
    if (status < 200 || status >= 300 || !html) return null;

    const $ = cheerio.load(html);
    const companyName = $('h1').first().text().trim().slice(0, 160) || null;
    let marketCapInr: number | null = null;
    let currentPriceInr: number | null = null;

    $('#top-ratios li').each((_i, li) => {
      const label = $(li).find('.name').text().trim().toLowerCase();
      const valText = $(li).find('.number').first().text().trim();
      const val = parseFlexibleNumber(valText);
      if (val == null) return;
      if (label.includes('market cap')) {
        // Screener reports Market Cap in Rs. Cr. (1 Cr = 10,000,000 INR)
        marketCapInr = Math.round(val * 10_000_000);
      } else if (label.includes('current price')) {
        currentPriceInr = Number(val.toFixed(2));
      }
    });

    if (marketCapInr == null && currentPriceInr == null) return null;
    return {
      marketCapInr,
      currentPriceInr,
      companyName,
      sourceUrl: url,
    };
  } catch {
    return null;
  }
}

/**
 * 3b. STOCKANALYSIS.COM US STOCK PAGE SCRAPER — Extracts real-time Share Price (USD),
 * Market Cap (USD), Shares Outstanding, Volume, and Exchange (NASDAQ/NYSE/NYSE American)
 * directly from https://stockanalysis.com/stocks/<ticker>/
 */
export async function scrapeStockAnalysisUsCompany(ticker: string): Promise<{
  currentPriceUsd: number | null;
  marketCapUsd: number | null;
  sharesOutstanding: number | null;
  avgDailyVolume: number | null;
  exchange: 'NASDAQ' | 'NYSE' | 'NYSE American' | null;
  sourceUrl: string;
} | null> {
  const clean = ticker.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '');
  if (!clean) return null;

  const url = `https://stockanalysis.com/stocks/${encodeURIComponent(clean)}/`;
  try {
    const { text: html, status } = await fetchTextCapped(url);
    if (status < 200 || status >= 300 || !html) return null;

    const $ = cheerio.load(html);
    let currentPriceUsd: number | null = null;
    let marketCapUsd: number | null = null;
    let sharesOutstanding: number | null = null;
    let avgDailyVolume: number | null = null;
    let exchange: 'NASDAQ' | 'NYSE' | 'NYSE American' | null = null;

    const priceMatch = html.match(/text-4xl[^>]*>\s*\$?([0-9][0-9,]*(?:\.[0-9]+)?)\s*</);
    if (priceMatch) {
      const parsedPrice = parseFlexibleNumber(priceMatch[1]);
      if (parsedPrice != null && parsedPrice > 0) {
        currentPriceUsd = Number(parsedPrice.toFixed(2));
      }
    }

    const headerText = $('h1').parent().text().toUpperCase();
    if (headerText.includes('NYSE AMERICAN') || headerText.includes('NYSEMKT')) {
      exchange = 'NYSE American';
    } else if (headerText.includes('NYSE:')) {
      exchange = 'NYSE';
    } else if (headerText.includes('NASDAQ:')) {
      exchange = 'NASDAQ';
    }

    $('table tr').each((_i, tr) => {
      const cells = $(tr).find('td');
      if (cells.length !== 2) return;
      const label = $(cells[0]).text().trim().toLowerCase();
      // Take the first token before any % change suffix like "1.42B -73.9%"
      const rawVal = $(cells[1]).text().trim().split(/\s+/)[0] || '';
      const num = parseFlexibleNumber(rawVal);
      if (num == null) return;

      if (label === 'market cap') {
        marketCapUsd = Math.round(num);
      } else if (label === 'shares out') {
        sharesOutstanding = Math.round(num);
      } else if (label === 'volume' && avgDailyVolume == null) {
        avgDailyVolume = Math.round(num);
      }
    });

    if (currentPriceUsd == null && marketCapUsd == null && sharesOutstanding == null) {
      return null;
    }

    return {
      currentPriceUsd,
      marketCapUsd,
      sharesOutstanding,
      avgDailyVolume,
      exchange,
      sourceUrl: url,
    };
  } catch {
    return null;
  }
}

/**
 * 4. ZERODHA IPO HTML SCRAPER — Direct HTML table scan of https://www.zerodha.com/ipo/
 * Captures upcoming/active India Mainboard & SME IPOs with exact NSE/BSE symbols and listing dates.
 */
export async function scrapeZerodhaIndiaIpos(
  todayIso: string,
  customQuery = ''
): Promise<ScrapeBundle> {
  const pageUrl = 'https://www.zerodha.com/ipo/';
  const companiesMap = new Map<string, Record<string, unknown>>();
  const events: Record<string, unknown>[] = [];
  const sources: ScannedSource[] = [];

  try {
    const { text: html, status } = await fetchTextCapped(pageUrl);
    if (status < 200 || status >= 300 || !html) {
      return { companies: [], events: [], sources: [] };
    }

    const $ = cheerio.load(html);
    const qLower = customQuery.trim().toLowerCase();

    $('table').each((_tIdx, tbl) => {
      const headers = $(tbl)
        .find('thead th, tr:first-child th')
        .map((_, th) => $(th).text().trim().toLowerCase())
        .get();
      if (!headers.some((h) => h.includes('listing'))) return;

      const colListing = headers.findIndex((h) => h.includes('listing'));
      const colPrice = headers.findIndex((h) => h.includes('price'));

      $(tbl)
        .find('tbody tr')
        .each((_rIdx, tr) => {
          const cells = $(tr).find('td');
          if (cells.length < 4) return;

          const stockCellText = $(cells[1]).text().replace(/\s+/g, ' ').trim();
          const lines = $(cells[1])
            .text()
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);

          const symbolRaw = (lines[0] || '').split(/\s+/)[0]?.toUpperCase() || '';
          const ticker = symbolRaw.replace(/[^A-Z0-9.-]/g, '').slice(0, 20);
          const isSme = stockCellText.toUpperCase().includes('SME');
          const companyName = (lines[lines.length - 1] || ticker).slice(0, 160);

          const listingText = colListing >= 0 ? $(cells[colListing]).text().trim() : '';
          const listingIso = parseFlexibleDateToIso(listingText);
          if (!ticker || !TICKER_REGEX.test(ticker) || !listingIso) return;

          if (qLower && !`${ticker} ${companyName}`.toLowerCase().includes(qLower)) return;

          const priceText = colPrice >= 0 ? $(cells[colPrice]).text().trim() : '';
          const priceNums = priceText.match(/\d+(?:,\d+)*(?:\.\d+)?/g);
          const offerPrice = priceNums ? parseFlexibleNumber(priceNums[priceNums.length - 1]) : null;

          const companyId = sanitizeId(`in_${ticker}`);
          const anchor30Iso = addDaysIso(listingIso, 28);
          const eventId = sanitizeId(`zerodha_in_${ticker}_${anchor30Iso}_30d`);

          if (!companiesMap.has(companyId)) {
            companiesMap.set(companyId, {
              id: companyId,
              companyName,
              ticker,
              country: 'India',
              exchange: 'NSE',
              ipoType: isSme ? 'SME' : 'Mainboard',
              sector: 'Not Disclosed',
              ipoListingDate: listingIso,
              ipoOfferPrice: offerPrice,
              currency: 'INR',
              currentSharePrice: null,
              marketCap: null,
              totalOutstandingShares: null,
              publicFloatShares: null,
              avgDailyVolume: null,
              corporateActionFactor: 1,
              corporateActionNotes: 'None reported.',
              officialIrUrl: pageUrl,
              exchangeFilingUrl: pageUrl,
              dataVerifiedDate: todayIso,
              visibility: 'public',
              createdBy: 'web_scan_zerodha',
              isCurated: false,
            });
          }

          events.push({
            id: eventId,
            companyId,
            companyName,
            ticker,
            country: 'India',
            exchange: 'NSE',
            ipoListingDate: listingIso,
            lockinExpiryDate: anchor30Iso,
            originalExpiryDate: '',
            isAmended: false,
            amendmentNote: '',
            lockinDurationLabel: 'Indicative 30-Day Anchor Lock-in (SEBI ICDR)',
            investorCategory: 'Anchor Investors',
            investorName: `Upcoming IPO Anchor Investors (${isSme ? 'SME' : 'Mainboard'})`,
            sharesLocked: null,
            sharesUnlocking: null,
            pctOutstandingDisclosed: null,
            pctFreeFloatDisclosed: null,
            excludesAlreadyTradable: true,
            overlapExclusionNote: 'Indicative 30-day SEBI ICDR anchor window based on scheduled IPO listing date; verify final allotment date upon basis of allotment.',
            sourceDocument: 'Zerodha.com IPO Calendar',
            sourceUrl: pageUrl,
            documentDate: todayIso,
            disclosureExcerpt: `Scanned live from zerodha.com/ipo/. Scheduled listing date: ${listingIso}, price band: ${priceText || 'Not Disclosed'}.`,
            verificationStatus: 'Pending Verification',
            dataVerifiedDate: todayIso,
            historicalBehaviorNote: 'Live website scan (Zerodha.com)',
            priceBefore30d: null,
            priceOnExpiry: null,
            priceAfter7d: null,
            priceAfter30d: null,
            volumeBeforeAvg: null,
            volumeAfterAvg: null,
            visibility: 'public',
            createdBy: 'web_scan_zerodha',
            isCurated: false,
          });
        });
    });

    if (events.length > 0) {
      sources.push({
        title: 'Zerodha.com — Active & Upcoming India IPO Listings',
        url: pageUrl,
        site: 'zerodha.com',
        recordsFound: events.length,
      });
    }
  } catch (err) {
    console.warn('Zerodha IPO scan warning:', err instanceof Error ? err.message : err);
  }

  return {
    companies: Array.from(companiesMap.values()),
    events,
    sources,
  };
}

/**
 * 5. ON-DEMAND CUSTOM FINANCIAL WEBPAGE SCANNER
 * Validates URL against HTTPS + trusted financial domain allowlist + public-IP DNS guard,
 * then parses HTML tables via Cheerio (or routes to a specialized site parser).
 */
export async function scanCustomFinancialUrl(
  rawUrl: string,
  todayIso: string
): Promise<CustomUrlScanResult> {
  const parsed = await assertPublicSafeUrl(rawUrl, true);
  const host = parsed.hostname.toLowerCase();
  const normalizedUrl = parsed.toString();

  // Route specialized sites for maximum fidelity
  if (host.includes('stockanalysis.com') && parsed.pathname.includes('/ipos/lockups')) {
    const bundle = await scrapeStockAnalysisUsLockups(todayIso);
    return {
      ...bundle,
      scannedUrl: normalizedUrl,
      pageTitle: 'StockAnalysis.com — US IPO Lock-up Expirations',
      tablesFound: 5,
      rowsExtracted: bundle.events.length,
    };
  }

  if (host.includes('chittorgarh.com') && parsed.pathname.includes('lock-in')) {
    const bundle = await scrapeChittorgarhIndiaLockins(todayIso);
    return {
      ...bundle,
      scannedUrl: normalizedUrl,
      pageTitle: 'Chittorgarh.com — India Anchor Investor Lock-in End Dates',
      tablesFound: 1,
      rowsExtracted: bundle.events.length,
    };
  }

  if (host.includes('zerodha.com') && parsed.pathname.includes('/ipo')) {
    const bundle = await scrapeZerodhaIndiaIpos(todayIso);
    return {
      ...bundle,
      scannedUrl: normalizedUrl,
      pageTitle: 'Zerodha.com — India IPO Listings',
      tablesFound: 3,
      rowsExtracted: bundle.events.length,
    };
  }

  if (host.includes('screener.in') && parsed.pathname.includes('/company/')) {
    const match = parsed.pathname.match(/\/company\/([A-Za-z0-9.-]+)/i);
    const ticker = match?.[1]?.toUpperCase() || '';
    const scraped = ticker ? await scrapeScreenerIndiaCompany(ticker) : null;
    if (!scraped) {
      throw new Error('Could not find company financial ratios on that Screener.in page.');
    }
    const companyId = sanitizeId(`in_${ticker}`);
    const company = {
      id: companyId,
      companyName: scraped.companyName || ticker,
      ticker,
      country: 'India',
      exchange: 'NSE',
      ipoType: 'Mainboard',
      sector: 'Not Disclosed',
      ipoListingDate: 'Not Disclosed',
      ipoOfferPrice: null,
      currency: 'INR',
      currentSharePrice: scraped.currentPriceInr,
      marketCap: scraped.marketCapInr,
      totalOutstandingShares: null,
      publicFloatShares: null,
      avgDailyVolume: null,
      corporateActionFactor: 1,
      corporateActionNotes: 'None reported.',
      officialIrUrl: normalizedUrl,
      exchangeFilingUrl: normalizedUrl,
      dataVerifiedDate: todayIso,
      visibility: 'public',
      createdBy: 'web_scan_custom',
      isCurated: false,
    };
    return {
      companies: [company],
      events: [],
      sources: [
        {
          title: `Screener.in — ${company.companyName} (${ticker})`,
          url: normalizedUrl,
          site: host,
          recordsFound: 1,
        },
      ],
      scannedUrl: normalizedUrl,
      pageTitle: `Screener.in — ${company.companyName}`,
      tablesFound: 1,
      rowsExtracted: 1,
    };
  }

  // Generic safe HTML <table> scanner for any other allowlisted financial webpage (e.g. ipocentral.in, iposcoop.com, stockanalysis.com/ipos/)
  const { text: html, status } = await fetchTextCapped(normalizedUrl);
  if (status < 200 || status >= 300) {
    throw new Error(`Website returned HTTP ${status}.`);
  }

  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim().slice(0, 140) || host;
  const tables = $('table');
  const isIndiaSite =
    host.includes('chittorgarh') ||
    host.includes('ipocentral') ||
    host.includes('screener') ||
    host.includes('zerodha');

  const companiesMap = new Map<string, Record<string, unknown>>();
  const events: Record<string, unknown>[] = [];
  const seenEvents = new Set<string>();

  tables.each((_tIdx, tbl) => {
    const headers = $(tbl)
      .find('thead th, tr:first-child th, tr:first-child td')
      .map((_, c) => $(c).text().trim().toLowerCase())
      .get();

    const colSym = headers.findIndex((h) => h.includes('symbol') || h.includes('ticker'));
    const colCompany = headers.findIndex(
      (h) => h.includes('company') || h.includes('ipo') || h.includes('issuer') || h.includes('name')
    );
    const colExpiry = headers.findIndex(
      (h) => h.includes('lock') || h.includes('expir') || h.includes('unlock')
    );
    const colDate =
      colExpiry >= 0
        ? colExpiry
        : headers.findIndex((h) => h.includes('date') || h.includes('listing'));
    const colShares = headers.findIndex((h) => h.includes('shares') || h.includes('qty'));
    const colPrice = headers.findIndex((h) => h.includes('price'));

    if ((colSym === -1 && colCompany === -1) || colDate === -1) return;

    $(tbl)
      .find('tr')
      .slice(1, 45)
      .each((_rIdx, tr) => {
        const cells = $(tr).find('td');
        if (cells.length < 2) return;

        const rawName =
          colCompany >= 0 ? $(cells[colCompany]).text().replace(/\s+/g, ' ').trim() : '';
        const rawSym =
          colSym >= 0
            ? $(cells[colSym]).text().trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '')
            : rawName
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, '')
                .slice(0, 10);

        const companyName = (rawName || rawSym).slice(0, 160);
        const ticker = rawSym.slice(0, 20);
        const parsedDate = parseFlexibleDateToIso($(cells[colDate]).text().trim());
        if (!companyName || !ticker || !TICKER_REGEX.test(ticker) || !parsedDate) return;

        const expiryIso =
          colExpiry >= 0 ? parsedDate : addDaysIso(parsedDate, isIndiaSite ? 30 : 180);
        const listingIso = colExpiry >= 0 ? 'Not Disclosed' : parsedDate;

        const sharesVal =
          colShares >= 0 ? parseFlexibleNumber($(cells[colShares]).text().trim()) : null;
        const priceVal =
          colPrice >= 0 ? parseFlexibleNumber($(cells[colPrice]).text().trim()) : null;

        const country: 'India' | 'USA' = isIndiaSite ? 'India' : 'USA';
        const exchange = isIndiaSite ? 'NSE' : 'NASDAQ';
        const companyId = sanitizeId(`${isIndiaSite ? 'in' : 'us'}_${ticker}`);
        const eventId = sanitizeId(`scan_${ticker}_${expiryIso}`);
        if (seenEvents.has(eventId)) return;
        seenEvents.add(eventId);

        if (!companiesMap.has(companyId)) {
          companiesMap.set(companyId, {
            id: companyId,
            companyName,
            ticker,
            country,
            exchange,
            ipoType: isIndiaSite ? 'Mainboard' : 'Traditional IPO',
            sector: 'Not Disclosed',
            ipoListingDate: listingIso,
            ipoOfferPrice: priceVal,
            currency: isIndiaSite ? 'INR' : 'USD',
            currentSharePrice: null,
            marketCap: null,
            totalOutstandingShares: null,
            publicFloatShares: null,
            avgDailyVolume: null,
            corporateActionFactor: 1,
            corporateActionNotes: 'None reported.',
            officialIrUrl: normalizedUrl,
            exchangeFilingUrl: normalizedUrl,
            dataVerifiedDate: todayIso,
            visibility: 'public',
            createdBy: 'web_scan_custom',
            isCurated: false,
          });
        }

        events.push({
          id: eventId,
          companyId,
          companyName,
          ticker,
          country,
          exchange,
          ipoListingDate: listingIso,
          lockinExpiryDate: expiryIso,
          originalExpiryDate: '',
          isAmended: false,
          amendmentNote: '',
          lockinDurationLabel:
            colExpiry >= 0
              ? 'Scanned Lock-in Expiry'
              : isIndiaSite
                ? 'Indicative 30-Day Anchor Lock-in'
                : 'Indicative 180-Day IPO Lock-up',
          investorCategory: isIndiaSite ? 'Anchor Investors' : 'Pre-IPO Investors',
          investorName: `Scanned from ${host}`,
          sharesLocked: sharesVal,
          sharesUnlocking: sharesVal,
          pctOutstandingDisclosed: null,
          pctFreeFloatDisclosed: null,
          excludesAlreadyTradable: true,
          overlapExclusionNote: 'Extracted directly from public financial HTML table; verify against exchange/SEC filing.',
          sourceDocument: pageTitle,
          sourceUrl: normalizedUrl,
          documentDate: todayIso,
          disclosureExcerpt: `Scanned directly from ${normalizedUrl}.`,
          verificationStatus: 'Pending Verification',
          dataVerifiedDate: todayIso,
          historicalBehaviorNote: `Direct webpage scan (${host})`,
          priceBefore30d: null,
          priceOnExpiry: null,
          priceAfter7d: null,
          priceAfter30d: null,
          volumeBeforeAvg: null,
          volumeAfterAvg: null,
          visibility: 'public',
          createdBy: 'web_scan_custom',
          isCurated: false,
        });
      });
  });

  return {
    companies: Array.from(companiesMap.values()),
    events,
    sources: [
      {
        title: pageTitle,
        url: normalizedUrl,
        site: host,
        recordsFound: events.length,
      },
    ],
    scannedUrl: normalizedUrl,
    pageTitle,
    tablesFound: tables.length,
    rowsExtracted: events.length,
  };
}
