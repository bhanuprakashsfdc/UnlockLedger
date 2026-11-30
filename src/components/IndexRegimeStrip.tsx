import React from 'react';
import { IndexBenchmark } from '../lib/liveApi';

interface IndexRegimeStripProps {
  benchmarks: IndexBenchmark[];
  bullets: string[];
  market: 'Both' | 'India' | 'USA';
  loading?: boolean;
}

function formatIndexPrice(val: number, market: 'India' | 'USA'): string {
  if (market === 'India') {
    return val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function IndexRegimeStrip({
  benchmarks,
  bullets,
  market,
  loading = false,
}: IndexRegimeStripProps) {
  const visibleBenchmarks =
    market === 'Both'
      ? benchmarks
      : benchmarks.filter((b) => b.market === market);

  if (loading && visibleBenchmarks.length === 0) {
    return (
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 space-y-3">
        <div className="h-3.5 w-48 bg-[#EAEFF4] dark:bg-[#18202B] rounded-sm" />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 bg-[#F6F7F9] dark:bg-[#141B24] rounded-sm" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Broader Index Regime &amp; Session Bias
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Benchmark EMA-20 / EMA-50 trend alignment for long breakout vs. short breakdown selection
        </span>
      </div>

      {/* Live Benchmark Tape */}
      {visibleBenchmarks.length > 0 && (
        <div
          className={`grid grid-cols-2 ${
            visibleBenchmarks.length >= 5
              ? 'lg:grid-cols-5'
              : visibleBenchmarks.length === 3
                ? 'sm:grid-cols-3'
                : 'sm:grid-cols-2'
          } gap-px bg-[#DDE2E8] dark:bg-[#1F2937] border-b border-[#DDE2E8] dark:border-[#1F2937]`}
        >
          {visibleBenchmarks.map((b) => {
            const isUp = b.changePct >= 0;
            return (
              <div key={b.name} className="bg-white dark:bg-[#0F141B] px-4 py-2.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                    {b.name}
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                    {b.market === 'India' ? 'IN' : 'US'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {formatIndexPrice(b.price, b.market)}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-xs font-semibold ${
                      isUp
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {isUp ? '+' : ''}
                    {b.changePct.toFixed(2)}%
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {b.trendBias}
                  {b.rsi != null ? ` · RSI ${b.rsi.toFixed(0)}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2 Actionable Index Sentiment Bullets */}
      {bullets.length > 0 && (
        <ul className="px-4 py-3 space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc list-inside">
          {bullets.map((line, idx) => (
            <li key={idx} className="leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
