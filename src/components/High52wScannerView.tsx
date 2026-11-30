import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import {
  High52wScanResponse,
  Near52wHighRow,
  fetchNear52wHigh,
} from '../lib/liveApi';
import { Country } from '../types/lockin';
import { IndexRegimeStrip } from './IndexRegimeStrip';

function formatPrice(val: number, currency: 'INR' | 'USD'): string {
  const sym = currency === 'INR' ? '₹' : '$';
  return `${sym}${val.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatMarketCap(val: number | null, currency: 'INR' | 'USD'): string {
  if (val == null) return 'N/A';
  if (currency === 'INR') {
    const cr = val / 10_000_000;
    if (cr >= 100_000) return `₹${(cr / 100_000).toFixed(2)}L Cr`;
    return `₹${Math.round(cr).toLocaleString('en-IN')} Cr`;
  }
  if (val >= 1_000_000_000_000) return `$${(val / 1_000_000_000_000).toFixed(2)}T`;
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(1)}B`;
  return `$${(val / 1_000_000).toFixed(0)}M`;
}

function High52wTable({
  rows,
  market,
}: {
  rows: Near52wHighRow[];
  market: 'India' | 'USA';
}) {
  if (rows.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
        No liquid large/mid-cap candidates matched within the selected distance below 52-week high. Adjust filters and scan again.
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F6F7F9] dark:bg-[#0C1016] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              <th className="py-2.5 pl-4 pr-2 w-8">#</th>
              <th className="py-2.5 px-3 min-w-[200px]">Ticker, Cap &amp; CMP</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">52-Week High</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">% Below 52W High</th>
              <th className="py-2.5 px-3 min-w-[260px]">Volume &amp; Price Action Note</th>
              <th className="py-2.5 pl-3 pr-4 min-w-[260px]">Breakout Trigger &amp; Stop-Loss Zone</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
            {rows.map((row) => {
              const isUp = row.changePct >= 0;
              const proximityFill = Math.max(8, Math.min(100, 100 - row.distanceBelow52wHighPct * 10));

              return (
                <tr
                  key={`${market}-${row.exchange}-${row.ticker}`}
                  className="hover:bg-[#F6F7F9] dark:hover:bg-[#141B24]/70 transition-colors"
                >
                  <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400 dark:text-slate-500 align-top">
                    {row.rank}
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {row.ticker}
                        <span className="ml-1.5 text-[10px] font-normal text-slate-400 dark:text-slate-500">
                          {row.exchange}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatPrice(row.cmp, row.currency)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 mt-0.5 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                        {row.companyName}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          isUp
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {isUp ? '+' : ''}
                        {row.changePct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                      MCap {formatMarketCap(row.marketCap, row.currency)} · {row.sector}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatPrice(row.high52w, row.currency)}
                    </div>
                    <div className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                      {row.rvol != null ? `RVOL ${row.rvol.toFixed(2)}x` : 'Liquid'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                    <div
                      className={`font-mono tabular-nums font-semibold ${
                        row.distanceBelow52wHighPct <= 2.5
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#0F4C81] dark:text-[#E5AA38]'
                      }`}
                    >
                      -{row.distanceBelow52wHighPct.toFixed(2)}%
                    </div>
                    <div className="mt-1.5 ml-auto w-20 h-1 bg-[#EAEFF4] dark:bg-[#1F2937] rounded-xs overflow-hidden">
                      <div
                        className="h-full bg-[#0F4C81] dark:bg-[#D99B26]"
                        style={{ width: `${proximityFill}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-3 align-top text-slate-700 dark:text-slate-300 leading-snug">
                    {row.volumePriceActionNote}
                  </td>
                  <td className="py-2.5 pl-3 pr-4 align-top space-y-1 leading-snug">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {row.breakoutTriggerNote}
                    </div>
                    <div className="font-mono text-[11px] text-red-700 dark:text-red-400">
                      Stop-Loss: {row.stopLossNote}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function High52wScannerView() {
  const [market, setMarket] = useState<'Both' | Country>('Both');
  const [capFilter, setCapFilter] = useState<'large_mid' | 'large_only'>('large_mid');
  const [maxDistancePct, setMaxDistancePct] = useState<number>(10);
  const [minVolume, setMinVolume] = useState<number>(500000);
  const [minPriceIndia, setMinPriceIndia] = useState<number>(100);
  const [minPriceUs, setMinPriceUs] = useState<number>(10);

  const [data, setData] = useState<High52wScanResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const runScan = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchNear52wHigh({
          market,
          minVolume,
          minPriceIndia,
          minPriceUs,
          maxDistancePct,
          capFilter,
          force,
        });
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to scan 52-week high candidates.');
      } finally {
        setLoading(false);
      }
    },
    [market, minVolume, minPriceIndia, minPriceUs, maxDistancePct, capFilter]
  );

  useEffect(() => {
    void runScan(false);
  }, [runScan]);

  const handleCopyMarkdown = async () => {
    if (!data?.markdownReport) return;
    try {
      await navigator.clipboard.writeText(data.markdownReport);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            52-Week High Institutional Accumulation Scanner (0%–{maxDistancePct}% Below High)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Top 10 liquid large-cap &amp; mid-cap candidates per market trading near 52-week highs, ranked by institutional RVOL, relative strength, VWAP alignment, and breakout triggers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!data || loading}
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied Markdown' : 'Copy Markdown Brief'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runScan(true)}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Scanning Live...' : 'Run 52W Scan'}
          </button>
        </div>
      </div>

      {/* Institutional Filter Bar */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Market Scope
            </label>
            <div className="flex items-center p-0.5 bg-[#F1F4F7] dark:bg-[#141B24] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-xs">
              {(['Both', 'India', 'USA'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMarket(m)}
                  className={`px-3 py-1 rounded-[2px] whitespace-nowrap cursor-pointer ${
                    market === m
                      ? 'bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m === 'Both' ? 'India + USA' : m === 'India' ? 'India (NSE/BSE)' : 'US Equities'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="high52w-cap"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Market Cap Universe
            </label>
            <select
              id="high52w-cap"
              value={capFilter}
              onChange={(e) =>
                setCapFilter(e.target.value === 'large_only' ? 'large_only' : 'large_mid')
              }
              className="h-8 px-2.5 text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
            >
              <option value="large_mid">Large &amp; Mid-Cap (≥ ₹5K Cr / $2B)</option>
              <option value="large_only">Large-Cap Only (≥ ₹20K Cr / $10B)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="high52w-dist"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Max % Below 52W High
            </label>
            <input
              id="high52w-dist"
              type="number"
              min={1}
              max={25}
              step={1}
              value={maxDistancePct}
              onChange={(e) =>
                setMaxDistancePct(Math.max(1, Math.min(25, Number(e.target.value) || 10)))
              }
              className="h-8 w-24 px-2.5 font-mono tabular-nums text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="high52w-vol"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Min Daily Volume (sh)
            </label>
            <input
              id="high52w-vol"
              type="number"
              min={0}
              step={100000}
              value={minVolume}
              onChange={(e) => setMinVolume(Math.max(0, Number(e.target.value) || 0))}
              className="h-8 w-36 px-2.5 font-mono tabular-nums text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
            />
          </div>

          {(market === 'Both' || market === 'India') && (
            <div className="space-y-1">
              <label
                htmlFor="high52w-inr"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                India Min ₹
              </label>
              <input
                id="high52w-inr"
                type="number"
                min={0}
                step={50}
                value={minPriceIndia}
                onChange={(e) => setMinPriceIndia(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 w-24 px-2.5 font-mono tabular-nums text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {(market === 'Both' || market === 'USA') && (
            <div className="space-y-1">
              <label
                htmlFor="high52w-usd"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                US Min $
              </label>
              <input
                id="high52w-usd"
                type="number"
                min={0}
                step={5}
                value={minPriceUs}
                onChange={(e) => setMinPriceUs(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 w-20 px-2.5 font-mono tabular-nums text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
              />
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="bg-white dark:bg-[#0F141B] border border-red-300 dark:border-red-900/70 rounded-sm px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <span className="text-red-700 dark:text-red-400">{error}</span>
          <button
            type="button"
            onClick={() => void runScan(true)}
            className="font-semibold text-[#0F4C81] dark:text-[#E5AA38] hover:underline cursor-pointer"
          >
            Retry Scan
          </button>
        </div>
      )}

      {/* Broader Index Sentiment Banner */}
      <IndexRegimeStrip
        benchmarks={data?.benchmarks || []}
        bullets={data?.indexTrendBullets || []}
        market={market}
        loading={loading}
      />

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 space-y-2">
          <div className="h-4 w-64 bg-[#EAEFF4] dark:bg-[#18202B] rounded-sm" />
          {Array.from({ length: 8 }).map((_, r) => (
            <div key={r} className="h-12 bg-[#F6F7F9] dark:bg-[#141B24] rounded-sm" />
          ))}
        </div>
      )}

      {/* Market Sections */}
      {data?.sections.map((section) => (
        <section key={section.market} className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1 border-b border-[#DDE2E8] dark:border-[#1F2937] pb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {section.market === 'India'
                ? 'India Top 10 Near 52-Week High (NSE / BSE)'
                : 'US Top 10 Near 52-Week High (NYSE / NASDAQ)'}
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Formula: ((52W High − CMP) / 52W High) × 100 · Liquid pool: {section.totalScanned.toLocaleString()}
            </span>
          </div>

          <High52wTable rows={section.candidates} market={section.market} />
        </section>
      ))}

      {/* Risk Management Protocol */}
      {data?.riskManagementNote && (
        <footer className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm px-4 py-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Execution &amp; Risk Protocol:{' '}
          </span>
          {data.riskManagementNote.replace(/^Risk Protocol:\s*/i, '')}
        </footer>
      )}
    </div>
  );
}
