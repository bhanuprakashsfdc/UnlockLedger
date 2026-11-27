import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTracker } from '../context/TrackerContext';
import {
  formatDateShort,
  formatPct,
  formatShareCountIndiaOrUs,
  formatSharePrice,
} from '../lib/analytics';
import { Country, EnrichedLockinEvent } from '../types/lockin';

interface HistoricalDatabaseViewProps {
  events: EnrichedLockinEvent[];
  onSelectCompany: (companyId: string) => void;
  onEditEvent: (event: EnrichedLockinEvent) => void;
}

export function HistoricalDatabaseView({
  events,
  onSelectCompany,
  onEditEvent,
}: HistoricalDatabaseViewProps) {
  const { theme } = useTracker();
  const isDark = theme === 'dark';

  const [country, setCountry] = useState<'Both' | Country>('Both');

  const chartTooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? '#0F141B' : '#FFFFFF',
    border: isDark ? '1px solid #1F2937' : '1px solid #DDE2E8',
    borderRadius: '2px',
    fontSize: '11px',
    color: isDark ? '#F1F5F9' : '#0F172A',
    boxShadow: 'none',
  };
  const axisTickColor = isDark ? '#94A3B8' : '#475569';
  const gridStrokeColor = isDark ? '#1F2937' : '#DDE2E8';
  const indiaBarColor = isDark ? '#E5AA38' : '#0F4C81';
  const usaBarColor = isDark ? '#64748B' : '#64748B';

  const expiredEvents = useMemo(() => {
    return events
      .filter((e) => e.isExpired && (country === 'Both' || e.country === country))
      .sort((a, b) => b.lockinExpiryDate.localeCompare(a.lockinExpiryDate));
  }, [events, country]);

  const summary = useMemo(() => {
    const india = expiredEvents.filter((e) => e.country === 'India');
    const usa = expiredEvents.filter((e) => e.country === 'USA');
    const withPriceSeries = expiredEvents.filter(
      (e) => e.priceChange7dPct != null || e.priceChange30dPct != null
    );
    const avg7d =
      withPriceSeries.filter((e) => e.priceChange7dPct != null).length > 0
        ? withPriceSeries.reduce((s, e) => s + (e.priceChange7dPct ?? 0), 0) /
          withPriceSeries.filter((e) => e.priceChange7dPct != null).length
        : null;
    const avg30d =
      withPriceSeries.filter((e) => e.priceChange30dPct != null).length > 0
        ? withPriceSeries.reduce((s, e) => s + (e.priceChange30dPct ?? 0), 0) /
          withPriceSeries.filter((e) => e.priceChange30dPct != null).length
        : null;

    return {
      total: expiredEvents.length,
      indiaCount: india.length,
      usCount: usa.length,
      withPriceCount: withPriceSeries.length,
      avg7d,
      avg30d,
    };
  }, [expiredEvents]);

  const categoryComparison = useMemo(() => {
    const map = new Map<string, { category: string; India: number; USA: number }>();
    for (const ev of expiredEvents) {
      const row = map.get(ev.investorCategory) || {
        category: ev.investorCategory,
        India: 0,
        USA: 0,
      };
      if (ev.country === 'India') row.India += 1;
      else row.USA += 1;
      map.set(ev.investorCategory, row);
    }
    return Array.from(map.values());
  }, [expiredEvents]);

  return (
    <div className="space-y-5">
      {/* Header & Market Comparison Strip */}
      <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Historical Lock-in Expiry Database (2024–2026)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Archive of expired Indian and US IPO lock-ins to analyze post-expiry selling behavior, price changes (+7D / +30D), and volume expansion.
          </p>
        </div>

        <div className="flex items-center p-0.5 bg-[#F1F4F7] dark:bg-[#141B24] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937]">
          {(['Both', 'India', 'USA'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCountry(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-[2px] cursor-pointer transition-colors ${
                country === c
                  ? 'bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {c === 'Both' ? 'India & USA' : c}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Hairline-Ruled 4-Column Ledger KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[#DDE2E8] dark:bg-[#1F2937] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
        <div className="bg-white dark:bg-[#0F141B] p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Expired Lock-in Events
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {summary.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            India {summary.indiaCount} · USA {summary.usCount}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F141B] p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Verified Post-Expiry Series
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {summary.withPriceCount} / {summary.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Use &ldquo;Log Prices&rdquo; on any row to add verified OHLCV data
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F141B] p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Avg 7-Day Post-Expiry Move
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {summary.avg7d != null ? `${summary.avg7d >= 0 ? '+' : ''}${summary.avg7d.toFixed(2)}%` : 'Unavailable'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Computed strictly from verified price entries
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F141B] p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Avg 30-Day Post-Expiry Move
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {summary.avg30d != null ? `${summary.avg30d >= 0 ? '+' : ''}${summary.avg30d.toFixed(2)}%` : 'Unavailable'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Computed strictly from verified price entries
          </div>
        </div>
      </div>

      {/* India vs USA Historical Investor Category Pattern Chart */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Expired Lock-in Events by Investor Category (India vs USA)
          </h3>
          <div className="flex items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 inline-block"
                style={{ backgroundColor: indiaBarColor }}
              />
              India (NSE/BSE)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 inline-block"
                style={{ backgroundColor: usaBarColor }}
              />
              USA (NASDAQ/NYSE)
            </span>
          </div>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryComparison} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="2 3" stroke={gridStrokeColor} />
              <XAxis dataKey="category" tick={{ fontSize: 11, fill: axisTickColor }} stroke={gridStrokeColor} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickColor }} stroke={gridStrokeColor} />
              <Tooltip contentStyle={chartTooltipStyle} />
              <Bar dataKey="India" fill={indiaBarColor} radius={[2, 2, 0, 0]} />
              <Bar dataKey="USA" fill={usaBarColor} radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Historical Archive Table */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] text-[10px] uppercase tracking-wider font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3">Company</th>
                <th className="py-2.5 px-3">Market</th>
                <th className="py-2.5 px-3">Expiry Date</th>
                <th className="py-2.5 px-3">Investor Category</th>
                <th className="py-2.5 px-3 text-right">Shares Unlocked</th>
                <th className="py-2.5 px-3 text-right">% Unlocked</th>
                <th className="py-2.5 px-3 text-right">Price (-30D)</th>
                <th className="py-2.5 px-3 text-right">Price (Expiry)</th>
                <th className="py-2.5 px-3 text-right">7D Change</th>
                <th className="py-2.5 px-3 text-right">30D Change</th>
                <th className="py-2.5 px-3 text-right">Volume Δ</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
              {expiredEvents.map((ev) => (
                <tr
                  key={ev.id}
                  onClick={() => onSelectCompany(ev.companyId)}
                  className="hover:bg-[#F6F7F9] dark:hover:bg-[#141B24] cursor-pointer transition-colors"
                >
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {ev.companyName}
                    </div>
                    <div className="font-mono text-[11px] text-[#0F4C81] dark:text-[#E5AA38]">
                      {ev.ticker}{' '}
                      <span className="text-slate-400 dark:text-slate-500">
                        · {ev.lockinDurationLabel}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                    {ev.country} · {ev.exchange}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatDateShort(ev.lockinExpiryDate)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                    {ev.investorCategory}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatPct(ev.pctOutstanding)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {formatSharePrice(ev.priceBefore30d, ev.company.currency)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {formatSharePrice(ev.priceOnExpiry, ev.company.currency)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {ev.priceChange7dPct != null ? (
                      <span
                        className={
                          ev.priceChange7dPct < 0
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        }
                      >
                        {ev.priceChange7dPct >= 0 ? '+' : ''}
                        {ev.priceChange7dPct.toFixed(2)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">Unavailable</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {ev.priceChange30dPct != null ? (
                      <span
                        className={
                          ev.priceChange30dPct < 0
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        }
                      >
                        {ev.priceChange30dPct >= 0 ? '+' : ''}
                        {ev.priceChange30dPct.toFixed(2)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">Unavailable</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {ev.volumeChangePct != null
                      ? `${ev.volumeChangePct >= 0 ? '+' : ''}${ev.volumeChangePct.toFixed(1)}%`
                      : 'Unavailable'}
                  </td>
                  <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onEditEvent(ev)}
                      className="text-[#0F4C81] dark:text-[#E5AA38] hover:underline font-medium whitespace-nowrap cursor-pointer"
                    >
                      Log Prices
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
