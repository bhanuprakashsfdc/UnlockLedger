import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import {
  IntradayMoverRow,
  IntradayScanResponse,
  fetchIntradayMovers,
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

function formatCompactVolume(val: number): string {
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return String(val);
}

function MoversTable({
  title,
  rows,
  side,
}: {
  title: string;
  rows: IntradayMoverRow[];
  side: 'winner' | 'loser';
}) {
  return (
    <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-[#EAEFF4] dark:border-[#18202B] flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h4>
        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
          {rows.length} stocks
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No liquid equities matched the current minimum volume and price thresholds. Lower Min Volume or Min Price and run the scan again.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F6F7F9] dark:bg-[#0C1016] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2.5 pl-4 pr-2 w-8">#</th>
                <th className="py-2.5 px-3 min-w-[200px]">Ticker &amp; Company</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">CMP &amp; % Chg</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">RVOL / Vol</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Intraday VWAP</th>
                <th className="py-2.5 px-3 min-w-[230px]">Primary Catalyst</th>
                <th className="py-2.5 pl-3 pr-4 min-w-[240px]">Intraday Trade Bias</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
              {rows.map((row) => {
                const isPositive = row.changePct >= 0;
                const vwapDiff =
                  row.vwap != null && row.vwap > 0
                    ? ((row.cmp - row.vwap) / row.vwap) * 100
                    : null;

                return (
                  <tr
                    key={`${row.market}-${row.exchange}-${row.ticker}-${side}`}
                    className="hover:bg-[#F6F7F9] dark:hover:bg-[#141B24]/70 transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400 dark:text-slate-500 align-top">
                      {row.rank}
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {row.ticker}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                          {row.exchange}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[230px]">
                        {row.companyName}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatPrice(row.cmp, row.currency)}
                      </div>
                      <div
                        className={`font-mono tabular-nums text-[11px] font-semibold ${
                          isPositive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {row.changePct.toFixed(2)}%
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                      <div
                        className={`font-mono tabular-nums font-semibold ${
                          row.rvol != null && row.rvol >= 3
                            ? 'text-[#0F4C81] dark:text-[#E5AA38]'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {row.rvol != null ? `${row.rvol.toFixed(2)}x` : 'N/A'}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        {formatCompactVolume(row.volume)} sh
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                      <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {row.vwap != null ? formatPrice(row.vwap, row.currency) : '—'}
                      </div>
                      {vwapDiff != null && (
                        <div className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                          {vwapDiff >= 0 ? '+' : ''}
                          {vwapDiff.toFixed(1)}% vs VWAP
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top text-slate-700 dark:text-slate-300 leading-snug">
                      {row.primaryCatalyst}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 align-top font-medium text-slate-900 dark:text-slate-100 leading-snug">
                      {row.intradayTradeBias}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function IntradayMoversView() {
  const [market, setMarket] = useState<'Both' | Country>('Both');
  const [exchange, setExchange] = useState<string>('All');
  const [minVolume, setMinVolume] = useState<number>(500000);
  const [minPriceIndia, setMinPriceIndia] = useState<number>(100);
  const [minPriceUs, setMinPriceUs] = useState<number>(10);

  const [data, setData] = useState<IntradayScanResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const runScan = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchIntradayMovers({
          market,
          minVolume,
          minPriceIndia,
          minPriceUs,
          exchange,
          force,
        });
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to scan live intraday movers.');
      } finally {
        setLoading(false);
      }
    },
    [market, minVolume, minPriceIndia, minPriceUs, exchange]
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
      {/* Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Top 10 Intraday Winners &amp; Top 10 Intraday Losers
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live liquidity-filtered India (NSE/BSE) &amp; US (NYSE/NASDAQ) session movers ranked by % change with RVOL, VWAP, catalyst, and execution bias.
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
            {loading ? 'Scanning Live...' : 'Run Live Scan'}
          </button>
        </div>
      </div>

      {/* Institutional Liquidity Filter Bar */}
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
                  onClick={() => {
                    setMarket(m);
                    setExchange('All');
                  }}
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
              htmlFor="movers-exchange"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Exchange
            </label>
            <select
              id="movers-exchange"
              value={exchange}
              onChange={(e) => setExchange(e.target.value)}
              className="h-8 px-2.5 text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Exchanges</option>
              {(market === 'Both' || market === 'India') && (
                <>
                  <option value="NSE">NSE</option>
                  <option value="BSE">BSE</option>
                </>
              )}
              {(market === 'Both' || market === 'USA') && (
                <>
                  <option value="NASDAQ">NASDAQ</option>
                  <option value="NYSE">NYSE</option>
                </>
              )}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="movers-min-vol"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Min Daily Volume (sh)
            </label>
            <input
              id="movers-min-vol"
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
                htmlFor="movers-min-inr"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                India Min Price (₹)
              </label>
              <input
                id="movers-min-inr"
                type="number"
                min={0}
                step={50}
                value={minPriceIndia}
                onChange={(e) => setMinPriceIndia(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 w-28 px-2.5 font-mono tabular-nums text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {(market === 'Both' || market === 'USA') && (
            <div className="space-y-1">
              <label
                htmlFor="movers-min-usd"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                US Min Price ($)
              </label>
              <input
                id="movers-min-usd"
                type="number"
                min={0}
                step={5}
                value={minPriceUs}
                onChange={(e) => setMinPriceUs(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 w-24 px-2.5 font-mono tabular-nums text-xs rounded-sm bg-white dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {data?.fetchedAt && (
            <div className="ml-auto text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Updated {new Date(data.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
        <div className="space-y-4">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 space-y-2"
            >
              <div className="h-4 w-56 bg-[#EAEFF4] dark:bg-[#18202B] rounded-sm" />
              {Array.from({ length: 6 }).map((__, r) => (
                <div key={r} className="h-10 bg-[#F6F7F9] dark:bg-[#141B24] rounded-sm" />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Market Sections (India + USA) */}
      {data?.sections.map((section) => (
        <section key={section.market} className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1 border-b border-[#DDE2E8] dark:border-[#1F2937] pb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {section.market === 'India'
                ? 'India Equities (NSE / BSE)'
                : 'US Equities (NYSE / NASDAQ / NYSE American)'}
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Liquid universe matched: {section.totalScanned.toLocaleString()} · Min vol ≥{' '}
              {formatCompactVolume(data.filtersApplied.minVolume)} · Min price ≥{' '}
              {section.currency === 'INR'
                ? `₹${data.filtersApplied.minPriceIndia}`
                : `$${data.filtersApplied.minPriceUs}`}
            </span>
          </div>

          <MoversTable
            title={`Top 10 Intraday Winners — ${section.market === 'India' ? 'NSE / BSE' : 'US Equities'}`}
            rows={section.winners}
            side="winner"
          />

          <MoversTable
            title={`Top 10 Intraday Losers — ${section.market === 'India' ? 'NSE / BSE' : 'US Equities'}`}
            rows={section.losers}
            side="loser"
          />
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
