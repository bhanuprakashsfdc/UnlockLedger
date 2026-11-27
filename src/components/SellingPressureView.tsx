import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  getRiskColorClasses,
} from '../lib/analytics';
import { Country, EnrichedLockinEvent, RiskTier } from '../types/lockin';

interface SellingPressureViewProps {
  events: EnrichedLockinEvent[];
  onSelectCompany: (companyId: string) => void;
}

const TIER_ORDER: RiskTier[] = ['Very High', 'High', 'Moderate', 'Low', 'Very Low'];
const TIER_HEX: Record<RiskTier, string> = {
  'Very High': '#B91C1C',
  High: '#DC2626',
  Moderate: '#D97706',
  Low: '#15803D',
  'Very Low': '#047857',
};

export function SellingPressureView({
  events,
  onSelectCompany,
}: SellingPressureViewProps) {
  const { theme } = useTracker();
  const isDark = theme === 'dark';

  const [country, setCountry] = useState<'Both' | Country>('Both');
  const [horizonDays, setHorizonDays] = useState<number>(180);
  const [selectedId, setSelectedId] = useState<string>('');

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

  const upcomingRanked = useMemo(() => {
    return events
      .filter(
        (e) =>
          !e.isExpired &&
          e.daysRemainingCalendar <= horizonDays &&
          (country === 'Both' || e.country === country)
      )
      .sort((a, b) => b.riskScore - a.riskScore || a.daysRemainingCalendar - b.daysRemainingCalendar);
  }, [events, country, horizonDays]);

  const activeEvent =
    upcomingRanked.find((e) => e.id === selectedId) || upcomingRanked[0] || null;

  const tierDistribution = useMemo(() => {
    return TIER_ORDER.map((tier) => ({
      tier,
      count: upcomingRanked.filter((e) => e.riskTier === tier).length,
      color: TIER_HEX[tier],
    }));
  }, [upcomingRanked]);

  return (
    <div className="space-y-5">
      {/* Analytical Disclaimer & Filter Controls */}
      <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5 max-w-2xl">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Unlock Risk Score &amp; Selling Pressure Analytics (0–100)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Analytical indicator measuring potential supply overhang from % of outstanding shares, % of free float, market-cap ratio, share scale, investor category propensity, and volume absorption. Expiry grants eligibility to sell; it does not predict actual sales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <select
            aria-label="Horizon filter"
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value))}
            className="h-8 px-2.5 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26]"
          >
            <option value={30}>Next 30 Days</option>
            <option value={90}>Next 90 Days</option>
            <option value={180}>Next 180 Days</option>
            <option value={365}>Next 12 Months</option>
          </select>
        </div>
      </div>

      {/* Distribution Chart + Risk Tier Rubric */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5">
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Upcoming Events by Risk Tier
            </h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {upcomingRanked.length} events in horizon
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tierDistribution} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="2 3" stroke={gridStrokeColor} />
                <XAxis dataKey="tier" tick={{ fontSize: 11, fill: axisTickColor }} stroke={gridStrokeColor} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickColor }} stroke={gridStrokeColor} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Bar dataKey="count" name="Unlock Tranches" radius={[2, 2, 0, 0]} barSize={38}>
                  {tierDistribution.map((entry) => (
                    <Cell key={entry.tier} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Scoring Rubric &amp; Weights
          </h3>
          <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B] text-xs">
            {[
              ['81 – 100', 'Very High', 'bg-red-700', 'text-red-700 dark:text-red-400', 'Severe float overhang & high-propensity holders'],
              ['61 – 80', 'High', 'bg-red-600', 'text-red-600 dark:text-red-400', 'Material supply increase relative to tradable float'],
              ['41 – 60', 'Moderate', 'bg-amber-600', 'text-amber-700 dark:text-amber-400', 'Balanced supply release; watch block deal demand'],
              ['21 – 40', 'Low', 'bg-emerald-600', 'text-emerald-700 dark:text-emerald-400', 'Limited equity % or strategic long-term holders'],
              ['0 – 20', 'Very Low', 'bg-emerald-700', 'text-emerald-700 dark:text-emerald-400', 'Minimal incremental free-float dilution'],
            ].map(([range, label, swatch, color, desc]) => (
              <div key={label} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 inline-block ${swatch}`} />
                    <span className={`font-semibold ${color}`}>{label}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{desc}</div>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">{range}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Ranked Leaderboard + Interactive Factor Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        <section className="xl:col-span-2 bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2E8] dark:border-[#1F2937] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Upcoming Unlock Risk Ranking
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Select a row to inspect factor weights
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] text-[10px] uppercase tracking-wider font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-3">Company / Ticker</th>
                  <th className="py-2.5 px-3">Expiry</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Shares</th>
                  <th className="py-2.5 px-3 text-right">% Outst.</th>
                  <th className="py-2.5 px-3 text-right">Score</th>
                  <th className="py-2.5 px-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                {upcomingRanked.map((ev) => {
                  const colors = getRiskColorClasses(ev.riskTier);
                  const selected = activeEvent?.id === ev.id;
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => setSelectedId(ev.id)}
                      className={`cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#0F4C81]/[0.06] dark:bg-[#D99B26]/[0.09]'
                          : 'hover:bg-[#F6F7F9] dark:hover:bg-[#141B24]'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {ev.companyName}
                        </div>
                        <div className="font-mono text-[11px] text-[#0F4C81] dark:text-[#E5AA38]">
                          {ev.ticker}{' '}
                          <span className="text-slate-400 dark:text-slate-500">
                            · {ev.country} · {ev.exchange}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                        {formatDateShort(ev.lockinExpiryDate)}
                        <div className="text-[10px] text-slate-500">
                          {ev.daysRemainingCalendar} cal d
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        {ev.investorCategory}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatPct(ev.pctOutstanding)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${colors.text}`}>
                        {ev.riskScore}/100
                        <div className="text-[10px] font-normal text-slate-500">{ev.riskTier}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onSelectCompany(ev.companyId)}
                          className="text-[#0F4C81] dark:text-[#E5AA38] hover:underline font-medium cursor-pointer"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Factor Inspector */}
        <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-4">
          {activeEvent ? (
            <>
              <div className="pb-3 border-b border-[#EAEFF4] dark:border-[#18202B]">
                <div className="text-xs font-mono font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
                  {activeEvent.ticker} · {activeEvent.exchange}
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeEvent.companyName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeEvent.lockinDurationLabel} · Score {activeEvent.riskScore}/100 ({activeEvent.riskTier})
                </p>
              </div>
              <div className="space-y-3">
                {activeEvent.riskFactors.map((f) => (
                  <div key={f.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {f.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {f.status === 'Available' ? `${f.points}/${f.maxPoints}` : 'Not Disclosed'}
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#EAEFF4] dark:bg-[#18202B] rounded-[1px] overflow-hidden">
                      <div
                        className={getRiskColorClasses(activeEvent.riskTier).bar}
                        style={{
                          width: `${f.status === 'Available' ? Math.round((f.points / f.maxPoints) * 100) : 0}%`,
                          height: '100%',
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{f.explanation}</p>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onSelectCompany(activeEvent.companyId)}
                className="w-full py-2 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] cursor-pointer"
              >
                Open Full Company Analysis
              </button>
            </>
          ) : (
            <p className="text-xs text-slate-500">No upcoming events in selected horizon.</p>
          )}
        </section>
      </div>
    </div>
  );
}
