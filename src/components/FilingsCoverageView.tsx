import React, { useState } from 'react';
import { CloudUpload, ExternalLink, Globe, Plus, RefreshCw } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';

interface FilingsCoverageViewProps {
  onOpenManualEntry: () => void;
}

const PRESET_SCAN_TARGETS = [
  {
    label: 'StockAnalysis — US IPO Lock-ups',
    market: 'USA',
    url: 'https://stockanalysis.com/ipos/lockups/',
  },
  {
    label: 'Chittorgarh — India Anchor Lock-in End Dates',
    market: 'India',
    url: 'https://www.chittorgarh.com/report/anchor-investor-lock-in-end-dates/156/',
  },
  {
    label: 'Zerodha — India Upcoming & Active IPOs',
    market: 'India',
    url: 'https://www.zerodha.com/ipo/',
  },
  {
    label: 'Screener.in — Swiggy Company Fundamentals',
    market: 'India',
    url: 'https://www.screener.in/company/SWIGGY/',
  },
];

const INDIA_OFFICIAL_SOURCES = [
  {
    name: 'Chittorgarh Anchor Lock-in Expiry Report (Mainboard & SME)',
    scope: 'Scanned automatically — NSE/BSE symbols, locked anchor share counts, 30-day & 90-day SEBI ICDR lock-in end dates',
    url: 'https://www.chittorgarh.com/report/anchor-investor-lock-in-end-dates/156/',
  },
  {
    name: 'NSE Corporate Announcements & IPO Filings',
    scope: 'Mainboard & NSE Emerge SME lock-in schedules, anchor allotment circulars, shareholding patterns',
    url: 'https://www.nseindia.com/companies-listing/corporate-filings-announcements',
  },
  {
    name: 'BSE Corporate Filings & Lock-in Notices',
    scope: 'BSE Mainboard & BSE SME listing notices, pre-IPO lock-in expiry intimations, promoter disclosures',
    url: 'https://www.bseindia.com/corporates/ann.html',
  },
  {
    name: 'SEBI Public Issues (DRHP / RHP / Final Prospectus)',
    scope: 'Primary statutory ICDR disclosures: 30D/90D anchor rules, 6M pre-IPO lock-in, 18M minimum promoter contribution',
    url: 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=11',
  },
];

const US_OFFICIAL_SOURCES = [
  {
    name: 'StockAnalysis.com — US IPO Lock-up Expirations',
    scope: 'Scanned automatically — exact NASDAQ/NYSE lock-up dates, shares unlocking, trigger conditions, and linked SEC filings',
    url: 'https://stockanalysis.com/ipos/lockups/',
  },
  {
    name: 'SEC EDGAR Company Search (S-1, F-1, 424B4, 8-K, 10-K/10-Q)',
    scope: 'Primary US federal filings — check "Shares Eligible for Future Sale" and "Underwriting / Lock-Up Agreements"',
    url: 'https://www.sec.gov/edgar/searchedgar/companysearch',
  },
  {
    name: 'SEC EDGAR Full-Text Filing Search (Lock-Up Agreements)',
    scope: 'Search exact lock-up waiver amendments, Form 8-K early-release notices, and PIPE registration statements',
    url: 'https://www.sec.gov/edgar/search/',
  },
  {
    name: 'NASDAQ & NYSE Issuer Disclosures',
    scope: 'Listing dates, share counts, and corporate action / stock split notices',
    url: 'https://www.nasdaq.com/market-activity/ipos',
  },
];

const BUSINESS_RULES = [
  'Live lock-in tables are scanned directly from public India & US financial websites on every load with zero external AI API quota required.',
  'Live market share prices, 30-day average daily volumes, and historical expiry OHLCV windows are refreshed directly from exchange market feeds.',
  'Different investor categories maintain independent lock-in tranches (e.g., 30D/90D anchor vs 6M pre-IPO vs 18M minimum promoter vs 180D US lock-up).',
  'Multiple unlock tranches per company are tracked separately without overwriting prior milestones.',
  'Amended, accelerated, or extended lock-up agreements preserve both the original and revised expiry dates.',
  'Eligible-to-sell share counts are strictly distinguished from confirmed secondary market sales.',
  'Already tradable public float and IPO offering shares are excluded from locked-share counts.',
  'Overlapping shareholder categories are documented via explicit exclusion notes to prevent double-counting.',
  'Stock splits and bonus issues are applied via a company-level corporate action adjustment factor.',
  'Countdowns explicitly separate calendar days from exchange-specific trading days (excluding NSE/BSE & NYSE/NASDAQ holidays).',
  'Missing share quantities or undisclosed floats are strictly labeled "Not Disclosed" / "Unavailable" rather than estimated.',
];

export function FilingsCoverageView({ onOpenManualEntry }: FilingsCoverageViewProps) {
  const {
    user,
    signInWithGoogle,
    companies,
    events,
    cloudCompanyCount,
    cloudEventCount,
    liveCompanyCount,
    liveEventCount,
    liveSyncing,
    lastLiveSyncAt,
    groundingSources,
    refreshLiveAll,
    scanWebsiteUrl,
    persistLiveToFirestore,
  } = useTracker();

  const [syncingCloud, setSyncingCloud] = useState(false);
  const [customUrl, setCustomUrl] = useState('https://stockanalysis.com/ipos/lockups/');
  const [scanSummary, setScanSummary] = useState<string | null>(null);

  const verifiedCount = events.filter((e) => e.verificationStatus === 'Verified').length;
  const amendedCount = events.filter((e) => e.isAmended).length;
  const pendingCount = events.filter((e) => e.verificationStatus === 'Pending Verification').length;

  const handleSaveToCloud = async () => {
    setSyncingCloud(true);
    try {
      await persistLiveToFirestore();
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleScanUrl = async (targetUrl: string) => {
    setScanSummary(null);
    const result = await scanWebsiteUrl(targetUrl);
    if (result) {
      setScanSummary(
        `Scanned "${result.pageTitle}" — parsed ${result.tablesFound} HTML table${result.tablesFound === 1 ? '' : 's'} and loaded ${result.companies.length} companies / ${result.events.length} lock-in tranches.`
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Direct Website Scanner & Cloud Persistence */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
        <div className="p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Direct Website Scanner, Verification Policy &amp; Official Filing Portals
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              UnlockLedger scans live public HTML tables from <span className="font-mono">chittorgarh.com</span>, <span className="font-mono">stockanalysis.com</span>, <span className="font-mono">zerodha.com</span>, and <span className="font-mono">screener.in</span> directly on the server — no external API key or quota required — then enriches every ticker with real-time NSE, BSE, NASDAQ &amp; NYSE prices and 2-year expiry OHLCV series.
            </p>
            {lastLiveSyncAt && (
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Latest Website Scan: {new Date(lastLiveSyncAt).toLocaleString()}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={liveSyncing}
              onClick={() => void refreshLiveAll(true, 'Both')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${liveSyncing ? 'animate-spin' : ''}`} />
              {liveSyncing ? 'Scanning Websites...' : 'Scan All Websites'}
            </button>
            <button
              type="button"
              onClick={onOpenManualEntry}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-slate-800 dark:text-slate-100 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Manual Filing
            </button>
            {user ? (
              <button
                type="button"
                disabled={syncingCloud || liveEventCount === 0}
                onClick={() => void handleSaveToCloud()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {syncingCloud ? 'Saving to Cloud...' : 'Save Scanned Data to Cloud DB'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] whitespace-nowrap cursor-pointer"
              >
                Sign in to Enable Cloud Sync
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-[#DDE2E8] dark:bg-[#1F2937] border-t border-[#DDE2E8] dark:border-[#1F2937] text-xs">
          <div className="bg-white dark:bg-[#0F141B] px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Companies
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
              {companies.length}
            </div>
          </div>
          <div className="bg-white dark:bg-[#0F141B] px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Website-Scanned
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
              {liveCompanyCount} co · {liveEventCount} ev
            </div>
          </div>
          <div className="bg-white dark:bg-[#0F141B] px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Verified Disclosures
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-emerald-700 dark:text-emerald-400">
              {verifiedCount}
            </div>
          </div>
          <div className="bg-white dark:bg-[#0F141B] px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Amended / Pending
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-amber-700 dark:text-amber-400">
              {amendedCount} / {pendingCount}
            </div>
          </div>
          <div className="bg-white dark:bg-[#0F141B] px-4 py-3 col-span-2 sm:col-span-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Cloud Stored Records
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
              {cloudCompanyCount} co · {cloudEventCount} ev
            </div>
          </div>
        </div>
      </section>

      {/* On-Demand Financial Webpage URL Scanner */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Scan a Public Financial Webpage Directly
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Supported HTTPS domains: <span className="font-mono">stockanalysis.com</span>, <span className="font-mono">chittorgarh.com</span>, <span className="font-mono">zerodha.com</span>, <span className="font-mono">ipocentral.in</span>, <span className="font-mono">screener.in</span>, <span className="font-mono">iposcoop.com</span>, <span className="font-mono">sec.gov</span>
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (customUrl.trim() && !liveSyncing) {
              void handleScanUrl(customUrl.trim());
            }
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://stockanalysis.com/ipos/lockups/"
              required
              maxLength={500}
              className="w-full h-9 pl-9 pr-3 text-xs font-mono rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26]"
            />
          </div>
          <button
            type="submit"
            disabled={liveSyncing || !customUrl.trim()}
            className="h-9 px-4 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {liveSyncing ? 'Scanning...' : 'Scan Webpage'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Quick targets:
          </span>
          {PRESET_SCAN_TARGETS.map((preset) => (
            <button
              key={preset.url}
              type="button"
              disabled={liveSyncing}
              onClick={() => {
                setCustomUrl(preset.url);
                void handleScanUrl(preset.url);
              }}
              className="px-2.5 py-1 text-[11px] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-[#F6F7F9] dark:bg-[#141B24] text-slate-700 dark:text-slate-200 hover:border-[#0F4C81] dark:hover:border-[#D99B26] disabled:opacity-50 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {scanSummary && (
          <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-sm px-3 py-2">
            {scanSummary}
          </div>
        )}
      </section>

      {/* Scanned Live Websites List */}
      {groundingSources.length > 0 && (
        <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
          <div className="flex items-baseline justify-between pb-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recently Scanned Websites
            </h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {groundingSources.length} sources
            </span>
          </div>
          <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B] text-xs">
            {groundingSources.map((src) => (
              <div key={src.url} className="py-2.5 flex items-center justify-between gap-4">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#0F4C81] dark:text-[#E5AA38] hover:underline truncate"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span className="truncate font-medium">{src.title}</span>
                </a>
                {typeof src.recordsFound === 'number' && (
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {src.recordsFound} rows
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Primary Regulatory Verification Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
            India Sources (Chittorgarh / SEBI / NSE / BSE)
          </h3>
          <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
            {INDIA_OFFICIAL_SOURCES.map((src) => (
              <div key={src.name} className="py-3 first:pt-1 last:pb-0 space-y-1">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
                >
                  {src.name}
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
                <p className="text-xs text-slate-500 dark:text-slate-400">{src.scope}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
            United States Sources (StockAnalysis / SEC EDGAR / NASDAQ / NYSE)
          </h3>
          <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
            {US_OFFICIAL_SOURCES.map((src) => (
              <div key={src.name} className="py-3 first:pt-1 last:pb-0 space-y-1">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
                >
                  {src.name}
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
                <p className="text-xs text-slate-500 dark:text-slate-400">{src.scope}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Business Logic & Research Integrity Rules */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
          Enforced Analytical &amp; Data Integrity Rules
        </h3>
        <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
          {BUSINESS_RULES.map((rule) => (
            <li key={rule} className="leading-relaxed">
              {rule}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
