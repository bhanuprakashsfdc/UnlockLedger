import React, { useMemo } from 'react';
import {
  formatDateShort,
  formatPct,
  formatShareCount,
  formatShareCountIndiaOrUs,
} from '../lib/analytics';
import { CompanyRecord, EnrichedLockinEvent, FilterState } from '../types/lockin';

interface KpiStripProps {
  companies: CompanyRecord[];
  events: EnrichedLockinEvent[];
  onSelectPeriod: (period: FilterState['expiryPeriod']) => void;
  onSelectCompany: (companyId: string) => void;
}

export function KpiStrip({
  companies,
  events,
  onSelectPeriod,
  onSelectCompany,
}: KpiStripProps) {
  const metrics = useMemo(() => {
    const upcoming = events
      .filter((e) => !e.isExpired)
      .sort((a, b) => a.daysRemainingCalendar - b.daysRemainingCalendar);

    const todayEvents = upcoming.filter((e) => e.isToday);
    const next7 = upcoming.filter((e) => e.daysRemainingCalendar <= 7);
    const next15 = upcoming.filter((e) => e.daysRemainingCalendar <= 15);
    const next30 = upcoming.filter((e) => e.daysRemainingCalendar <= 30);
    const next90 = upcoming.filter((e) => e.daysRemainingCalendar <= 90);

    const totalUpcomingShares = upcoming.reduce(
      (sum, e) => sum + (e.adjustedSharesUnlocking ?? 0),
      0
    );
    const disclosedShareEvents = upcoming.filter((e) => e.adjustedSharesUnlocking != null).length;

    const highestByPct = upcoming
      .filter((e) => e.pctOutstanding != null)
      .sort((a, b) => (b.pctOutstanding ?? 0) - (a.pctOutstanding ?? 0))[0];

    const highestByShares = upcoming
      .filter((e) => e.adjustedSharesUnlocking != null)
      .sort((a, b) => (b.adjustedSharesUnlocking ?? 0) - (a.adjustedSharesUnlocking ?? 0))[0];

    const eventCountByCompany = new Map<string, number>();
    for (const ev of events) {
      eventCountByCompany.set(ev.companyId, (eventCountByCompany.get(ev.companyId) ?? 0) + 1);
    }
    const multiEventCompanies = Array.from(eventCountByCompany.values()).filter(
      (c) => c >= 2
    ).length;

    const indiaCompanies = companies.filter((c) => c.country === 'India').length;
    const usCompanies = companies.filter((c) => c.country === 'USA').length;

    const immediateWatch = upcoming.filter((e) => e.daysRemainingCalendar <= 15).slice(0, 4);

    return {
      totalCompanies: companies.length,
      indiaCompanies,
      usCompanies,
      todayCount: todayEvents.length,
      next7Count: next7.length,
      next15Count: next15.length,
      next30Count: next30.length,
      next90Count: next90.length,
      totalUpcomingShares,
      disclosedShareEvents,
      totalUpcomingEvents: upcoming.length,
      highestByPct,
      highestByShares,
      multiEventCompanies,
      immediateWatch,
    };
  }, [companies, events]);

  const cellClass =
    'bg-white dark:bg-[#0F141B] p-4 flex flex-col justify-between text-left transition-colors duration-150';

  return (
    <section aria-label="Morning Lock-in Briefing and KPIs" className="space-y-4">
      {/* Immediate Morning Dispatch Band (Next 15 Days across India & US) */}
      <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Immediate Expiries (0–15D)
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            |
          </span>
          {metrics.immediateWatch.length === 0 ? (
            <span className="text-slate-500 dark:text-slate-400">
              No disclosed expiries scheduled in the next 15 days.
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {metrics.immediateWatch.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSelectCompany(ev.companyId)}
                  className="inline-flex items-center gap-1.5 text-xs hover:underline cursor-pointer whitespace-nowrap"
                >
                  <span className="font-mono font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
                    {ev.ticker}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {ev.exchange}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      ev.daysRemainingCalendar <= 1
                        ? 'text-red-700 dark:text-red-400'
                        : ev.daysRemainingCalendar <= 7
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {ev.isToday ? 'Today' : `${ev.daysRemainingCalendar}d`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => onSelectPeriod('15d')}
          className="text-xs font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          View all {metrics.next15Count} events in 15D
        </button>
      </div>

      {/* Unified Architectural 8-Metric Ledger Grid (1px Hairline Matrix — Zero Floating Card Clones) */}
      <div className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden bg-[#DDE2E8] dark:bg-[#1F2937] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px">
        {/* 1. Total Tracked Companies */}
        <button
          type="button"
          onClick={() => onSelectPeriod('all')}
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Tracked Companies
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {metrics.totalCompanies}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            India {metrics.indiaCompanies} · USA {metrics.usCompanies}
          </span>
        </button>

        {/* 2. Expiries — Next 7 Days */}
        <button
          type="button"
          onClick={() => onSelectPeriod('7d')}
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Expiries — Next 7 Days
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-red-700 dark:text-red-400">
            {metrics.next7Count}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            {metrics.todayCount > 0
              ? `${metrics.todayCount} expiring today · Filter 7D`
              : 'Immediate watch window · Filter 7D'}
          </span>
        </button>

        {/* 3. Expiries — Next 30 Days */}
        <button
          type="button"
          onClick={() => onSelectPeriod('30d')}
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Expiries — Next 30 Days
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-amber-700 dark:text-amber-400">
            {metrics.next30Count}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Near-term supply horizon · Filter 30D
          </span>
        </button>

        {/* 4. Expiries — Next 90 Days */}
        <button
          type="button"
          onClick={() => onSelectPeriod('90d')}
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Expiries — Next 90 Days
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {metrics.next90Count}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Quarterly unlock pipeline · Filter 90D
          </span>
        </button>

        {/* 5. Total Upcoming Shares Unlocking */}
        <div className={cellClass}>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Shares Unlocking
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {formatShareCount(metrics.totalUpcomingShares)}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Disclosed in {metrics.disclosedShareEvents} of {metrics.totalUpcomingEvents} upcoming tranches
          </span>
        </div>

        {/* 6. Highest Upcoming Unlock (% Outstanding) */}
        <button
          type="button"
          disabled={!metrics.highestByPct}
          onClick={() => metrics.highestByPct && onSelectCompany(metrics.highestByPct.companyId)}
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer disabled:cursor-default`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Highest Upcoming (% Outst.)
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {metrics.highestByPct ? formatPct(metrics.highestByPct.pctOutstanding) : 'Not Disclosed'}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.highestByPct
              ? `${metrics.highestByPct.ticker} · ${metrics.highestByPct.investorCategory} · ${formatDateShort(metrics.highestByPct.lockinExpiryDate)}`
              : 'No disclosed % upcoming'}
          </span>
        </button>

        {/* 7. Highest Upcoming Unlock (Absolute Shares) */}
        <button
          type="button"
          disabled={!metrics.highestByShares}
          onClick={() =>
            metrics.highestByShares && onSelectCompany(metrics.highestByShares.companyId)
          }
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer disabled:cursor-default`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Highest Upcoming (Share Count)
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {metrics.highestByShares
              ? formatShareCountIndiaOrUs(
                  metrics.highestByShares.adjustedSharesUnlocking,
                  metrics.highestByShares.country
                )
              : 'Not Disclosed'}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.highestByShares
              ? `${metrics.highestByShares.ticker} (${metrics.highestByShares.exchange}) · ${formatDateShort(metrics.highestByShares.lockinExpiryDate)}`
              : 'No disclosed quantities upcoming'}
          </span>
        </button>

        {/* 8. Multi-Tranche Companies */}
        <button
          type="button"
          onClick={() => onSelectPeriod('all')}
          className={`${cellClass} hover:bg-[#F8FAFC] dark:hover:bg-[#141B24] cursor-pointer`}
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Multi-Event Companies
          </span>
          <span className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {metrics.multiEventCompanies}
          </span>
          <span className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Issuers with 2+ staged unlock tranches
          </span>
        </button>
      </div>
    </section>
  );
}
