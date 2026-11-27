import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellPlus,
  Edit3,
  ExternalLink,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTracker } from '../context/TrackerContext';
import {
  formatCurrencyAmount,
  formatDateShort,
  formatPct,
  formatShareCountIndiaOrUs,
  formatSharePrice,
  getRiskColorClasses,
} from '../lib/analytics';
import { CompanyRecord, EnrichedLockinEvent } from '../types/lockin';

interface CompanyDetailViewProps {
  company: CompanyRecord;
  companyEvents: EnrichedLockinEvent[];
  onBack: () => void;
  onAddTranche: (company: CompanyRecord) => void;
  onEditCompany: (company: CompanyRecord) => void;
  onEditEvent: (event: EnrichedLockinEvent) => void;
  onCreateAlertForCompany: (company: CompanyRecord) => void;
}

export function CompanyDetailView({
  company,
  companyEvents,
  onBack,
  onAddTranche,
  onEditCompany,
  onEditEvent,
  onCreateAlertForCompany,
}: CompanyDetailViewProps) {
  const { theme, liveSyncing, lookupCompanyLive } = useTracker();
  const isDark = theme === 'dark';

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
  const primarySeriesColor = isDark ? '#E5AA38' : '#0F4C81';
  const volumeBarColor = isDark ? '#64748B' : '#94A3B8';

  const sortedEvents = useMemo(
    () => [...companyEvents].sort((a, b) => a.lockinExpiryDate.localeCompare(b.lockinExpiryDate)),
    [companyEvents]
  );

  const upcomingEvents = sortedEvents.filter((e) => !e.isExpired);
  const historicalEvents = sortedEvents.filter((e) => e.isExpired);

  const [selectedEventId, setSelectedEventId] = useState<string>(
    upcomingEvents[0]?.id || sortedEvents[0]?.id || ''
  );

  const activeEvent =
    sortedEvents.find((e) => e.id === selectedEventId) || sortedEvents[0] || null;

  const categoryChartData = useMemo(() => {
    const map = new Map<string, { category: string; shares: number; events: number }>();
    for (const ev of sortedEvents) {
      const current = map.get(ev.investorCategory) || {
        category: ev.investorCategory,
        shares: 0,
        events: 0,
      };
      current.shares += ev.adjustedSharesUnlocking ?? 0;
      current.events += 1;
      map.set(ev.investorCategory, current);
    }
    return Array.from(map.values());
  }, [sortedEvents]);

  const hasCategoryShares = categoryChartData.some((d) => d.shares > 0);

  const historicalPriceSeries = useMemo(() => {
    if (!activeEvent) return null;
    const { priceBefore30d, priceOnExpiry, priceAfter7d, priceAfter30d } = activeEvent;
    if (
      priceBefore30d == null &&
      priceOnExpiry == null &&
      priceAfter7d == null &&
      priceAfter30d == null
    ) {
      return null;
    }
    return [
      {
        point: '30D Before',
        price: priceBefore30d,
        volume: activeEvent.volumeBeforeAvg,
      },
      {
        point: 'Expiry Date',
        price: priceOnExpiry,
        volume: activeEvent.volumeAfterAvg ?? activeEvent.volumeBeforeAvg,
      },
      {
        point: '7D After',
        price: priceAfter7d,
        volume: activeEvent.volumeAfterAvg,
      },
      {
        point: '30D After',
        price: priceAfter30d,
        volume: activeEvent.volumeAfterAvg,
      },
    ];
  }, [activeEvent]);

  const companyMetrics = [
    { label: 'IPO Listing Date', value: formatDateShort(company.ipoListingDate) },
    { label: 'IPO Offer Price', value: formatSharePrice(company.ipoOfferPrice, company.currency) },
    { label: 'Current Share Price', value: formatSharePrice(company.currentSharePrice, company.currency) },
    { label: 'Market Cap', value: formatCurrencyAmount(company.marketCap, company.currency) },
    { label: 'Total Shares', value: formatShareCountIndiaOrUs(company.totalOutstandingShares, company.country) },
    { label: 'Public Float', value: formatShareCountIndiaOrUs(company.publicFloatShares, company.country) },
    { label: 'Split / Bonus Factor', value: `${company.corporateActionFactor.toFixed(2)}x` },
    { label: 'Data Verified', value: formatDateShort(company.dataVerifiedDate) },
  ];

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-3 border-b border-[#DDE2E8] dark:border-[#1F2937]">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Lock-in Tracker
          </button>
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {company.companyName}
            </h2>
            <span className="font-mono text-sm font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
              {company.ticker}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {company.country} · {company.exchange} · {company.ipoType} · {company.sector}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={liveSyncing}
            onClick={() =>
              void lookupCompanyLive(`${company.companyName} (${company.ticker}) ${company.exchange} IPO lock-in expiry`)
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${liveSyncing ? 'animate-spin' : ''}`} />
            {liveSyncing ? 'Refreshing...' : 'Refresh Live'}
          </button>
          <button
            type="button"
            onClick={() => onEditCompany(company)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Update Market Data
          </button>
          <button
            type="button"
            onClick={() => onCreateAlertForCompany(company)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BellPlus className="w-3.5 h-3.5" />
            Set Alert
          </button>
          <button
            type="button"
            onClick={() => onAddTranche(company)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Lock-in Tranche
          </button>
        </div>
      </div>

      {/* Company Information Hairline Matrix */}
      <section className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden bg-white dark:bg-[#0F141B]">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-px bg-[#DDE2E8] dark:bg-[#1F2937]">
          {companyMetrics.map((m) => (
            <div key={m.label} className="bg-white dark:bg-[#0F141B] px-3.5 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {m.label}
              </div>
              <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                {m.value}
              </div>
            </div>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7]/60 dark:bg-[#141B24]/60 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span>
            <strong className="font-semibold text-slate-700 dark:text-slate-300">
              Corporate Actions:
            </strong>{' '}
            {company.corporateActionNotes}
          </span>
          <div className="flex items-center gap-4">
            {company.exchangeFilingUrl && (
              <a
                href={company.exchangeFilingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
              >
                Official Exchange Filings
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {company.officialIrUrl && (
              <a
                href={company.officialIrUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
              >
                Investor Relations
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Lock-in Tranches Table (Upcoming + Historical) */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#DDE2E8] dark:border-[#1F2937] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              All Disclosed Lock-in Tranches ({sortedEvents.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {upcomingEvents.length} upcoming · {historicalEvents.length} historical — select any tranche to inspect its risk breakdown and post-expiry performance.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] text-[10px] uppercase tracking-wider font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3">Expiry Date</th>
                <th className="py-2.5 px-3">Status / Countdown</th>
                <th className="py-2.5 px-3">Tranche &amp; Category</th>
                <th className="py-2.5 px-3">Investor / Shareholder</th>
                <th className="py-2.5 px-3 text-right">Shares Unlocking</th>
                <th className="py-2.5 px-3 text-right">% Outst.</th>
                <th className="py-2.5 px-3 text-right">% Float</th>
                <th className="py-2.5 px-3 text-right">Risk Score</th>
                <th className="py-2.5 px-3">Official Source</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
              {sortedEvents.map((ev) => {
                const isSelected = activeEvent?.id === ev.id;
                const riskColors = getRiskColorClasses(ev.riskTier);
                return (
                  <tr
                    key={ev.id}
                    onClick={() => setSelectedEventId(ev.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0F4C81]/[0.06] dark:bg-[#D99B26]/[0.09]'
                        : 'hover:bg-[#F6F7F9] dark:hover:bg-[#141B24]'
                    }`}
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatDateShort(ev.lockinExpiryDate)}
                      {ev.isAmended && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-400">
                          Amended (was {formatDateShort(ev.originalExpiryDate)})
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums">
                      {ev.isExpired ? (
                        <span className="text-slate-500 dark:text-slate-400">
                          Expired ({Math.abs(ev.daysRemainingCalendar)}d ago)
                        </span>
                      ) : ev.isToday ? (
                        <span className="text-red-700 dark:text-red-400 font-semibold">TODAY</span>
                      ) : (
                        <span className="text-slate-800 dark:text-slate-200">
                          {ev.daysRemainingCalendar} cal d / {ev.daysRemainingTrading} trd d
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {ev.investorCategory}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.lockinDurationLabel}
                      </div>
                    </td>
                    <td
                      className="py-2.5 px-3 max-w-[220px] truncate text-slate-700 dark:text-slate-300"
                      title={ev.investorName}
                    >
                      {ev.investorName}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {formatPct(ev.pctOutstanding)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatPct(ev.pctFreeFloat)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${riskColors.text}`}>
                      {ev.riskScore}/100 · {ev.riskTier}
                    </td>
                    <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                      <a
                        href={ev.sourceUrl || company.exchangeFilingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
                      >
                        {ev.sourceDocument}
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </td>
                    <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onEditEvent(ev)}
                        className="text-xs font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline cursor-pointer"
                      >
                        Edit / Verify
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two-Column Deep Dive: Selected Tranche Risk Breakdown + Historical Price/Volume Analysis */}
      {activeEvent && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Left: Selling Pressure Risk Score Breakdown + Exact Regulatory Disclosure */}
          <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAEFF4] dark:border-[#18202B]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Unlock Risk Score Breakdown
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeEvent.lockinDurationLabel} · Expiry {formatDateShort(activeEvent.lockinExpiryDate)}
                </p>
              </div>
              <div className="text-right">
                <div
                  className={`font-mono tabular-nums text-2xl font-bold ${
                    getRiskColorClasses(activeEvent.riskTier).text
                  }`}
                >
                  {activeEvent.riskScore}
                  <span className="text-xs font-normal text-slate-400">/100</span>
                </div>
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {activeEvent.riskTier} · {activeEvent.riskDataCompleteness}% weight inputs disclosed
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {activeEvent.riskFactors.map((f) => {
                const pct = Math.round((f.points / f.maxPoints) * 100);
                return (
                  <div key={f.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {f.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {f.status === 'Available'
                          ? `${f.points} / ${f.maxPoints} pts`
                          : 'Not Disclosed'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#EAEFF4] dark:bg-[#18202B] rounded-[1px] overflow-hidden">
                      <div
                        className={`h-full ${
                          f.status === 'Not Disclosed'
                            ? 'bg-slate-300 dark:bg-slate-700'
                            : getRiskColorClasses(activeEvent.riskTier).bar
                        }`}
                        style={{ width: `${f.status === 'Available' ? pct : 0}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{f.explanation}</p>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#EAEFF4] dark:border-[#18202B] space-y-2 text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Primary Regulatory Disclosure Excerpt
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeEvent.disclosureExcerpt || 'No disclosure excerpt recorded.'}
              </p>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Overlap &amp; Free-Float Guard: {activeEvent.overlapExclusionNote || 'Not Disclosed'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                Analytical Notice: This score is an analytical indicator of potential supply overhang, not a prediction that investors will sell. Lock-in expiry only makes shares eligible for sale.
              </p>
            </div>
          </section>

          {/* Right: Historical Price & Volume Impact + Investor Category Chart */}
          <div className="space-y-4 flex flex-col">
            <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 flex-1 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EAEFF4] dark:border-[#18202B]">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Historical Price &amp; Volume Around Expiry
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    30D Before · Expiry Date · 7D After · 30D After ({company.currency})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEditEvent(activeEvent)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-[#F6F7F9] dark:bg-[#141B24] text-slate-700 dark:text-slate-200 hover:bg-[#EAEFF4] dark:hover:bg-[#1F2937] cursor-pointer whitespace-nowrap"
                >
                  Log Verified Prices
                </button>
              </div>

              {historicalPriceSeries ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={historicalPriceSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="2 3" stroke={gridStrokeColor} />
                      <XAxis dataKey="point" tick={{ fontSize: 11, fill: axisTickColor }} stroke={gridStrokeColor} />
                      <YAxis
                        yAxisId="price"
                        tick={{ fontSize: 11, fill: axisTickColor }}
                        stroke={gridStrokeColor}
                        domain={['auto', 'auto']}
                      />
                      <YAxis
                        yAxisId="vol"
                        orientation="right"
                        tick={{ fontSize: 11, fill: axisTickColor }}
                        hide
                      />
                      <Tooltip contentStyle={chartTooltipStyle} />
                      <Bar
                        yAxisId="vol"
                        dataKey="volume"
                        name="Avg Volume"
                        fill={volumeBarColor}
                        fillOpacity={0.28}
                        barSize={26}
                      />
                      <Line
                        yAxisId="price"
                        type="monotone"
                        dataKey="price"
                        name={`Share Price (${company.currency})`}
                        stroke={primarySeriesColor}
                        strokeWidth={2}
                        dot={{ r: 3.5, fill: primarySeriesColor }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-48 rounded-sm border border-dashed border-[#CBD5E1] dark:border-[#263244] bg-[#F6F7F9]/60 dark:bg-[#090C10]/60 flex flex-col items-center justify-center text-center p-5 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Historical price &amp; trading volume data unavailable for this tranche.
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm">
                    UnlockLedger does not synthesize or estimate historical OHLCV prices. Enter verified 30D-before, expiry-day, 7D-after, and 30D-after prices from exchange data to populate this chart.
                  </p>
                </div>
              )}
            </section>

            {/* Investor Category Breakdown Chart */}
            <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Investor Category Breakdown
              </h3>
              {hasCategoryShares ? (
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="2 3" stroke={gridStrokeColor} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: axisTickColor }}
                        stroke={gridStrokeColor}
                        tickFormatter={(v) =>
                          v >= 1_000_000 ? `${(v / 1_000_000).toFixed(0)}M` : String(v)
                        }
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={120}
                        tick={{ fontSize: 11, fill: axisTickColor }}
                        stroke={gridStrokeColor}
                      />
                      <Tooltip contentStyle={chartTooltipStyle} />
                      <Bar
                        dataKey="shares"
                        name="Disclosed Shares Unlocking"
                        fill={primarySeriesColor}
                        radius={[0, 2, 2, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="text-xs text-slate-500 dark:text-slate-400 divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                  {categoryChartData.map((row) => (
                    <div
                      key={row.category}
                      className="flex items-center justify-between py-2"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">{row.category}</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {row.events} tranche{row.events === 1 ? '' : 's'} · Share quantity Not Disclosed
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
