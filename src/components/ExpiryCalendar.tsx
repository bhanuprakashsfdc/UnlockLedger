import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatDateShort,
  formatPct,
  formatShareCountIndiaOrUs,
  parseIsoDate,
} from '../lib/analytics';
import { Country, EnrichedLockinEvent } from '../types/lockin';

type CalendarMode = 'daily' | 'weekly' | 'monthly' | 'quarterly';

interface ExpiryCalendarProps {
  events: EnrichedLockinEvent[];
  todayIso: string;
  onSelectCompany: (companyId: string) => void;
}

function getPressureMeta(ev: EnrichedLockinEvent): {
  textClass: string;
  swatchClass: string;
  cellEntryClass: string;
  label: string;
} {
  if (ev.isExpired) {
    return {
      textClass: 'text-slate-500 dark:text-slate-400',
      swatchClass: 'bg-slate-400 dark:bg-slate-500',
      cellEntryClass:
        'bg-slate-100/90 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400',
      label: 'Expired',
    };
  }
  if (ev.riskScore >= 61) {
    return {
      textClass: 'text-red-700 dark:text-red-400',
      swatchClass: 'bg-red-600 dark:bg-red-500',
      cellEntryClass:
        'bg-red-600/12 dark:bg-red-500/20 text-red-800 dark:text-red-300',
      label: 'High Pressure',
    };
  }
  if (ev.riskScore >= 41) {
    return {
      textClass: 'text-amber-700 dark:text-amber-400',
      swatchClass: 'bg-amber-500 dark:bg-amber-400',
      cellEntryClass:
        'bg-amber-500/12 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300',
      label: 'Medium Pressure',
    };
  }
  return {
    textClass: 'text-emerald-700 dark:text-emerald-400',
    swatchClass: 'bg-emerald-600 dark:bg-emerald-500',
    cellEntryClass:
      'bg-emerald-600/12 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300',
    label: 'Low Pressure',
  };
}

export function ExpiryCalendar({
  events,
  todayIso,
  onSelectCompany,
}: ExpiryCalendarProps) {
  const [mode, setMode] = useState<CalendarMode>('monthly');
  const [countryFilter, setCountryFilter] = useState<'Both' | Country>('Both');
  const [cursorDate, setCursorDate] = useState<Date>(() => {
    const parsed = parseIsoDate(todayIso);
    return parsed || new Date();
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);

  const filtered = useMemo(() => {
    return events
      .filter((e) => countryFilter === 'Both' || e.country === countryFilter)
      .sort((a, b) => a.lockinExpiryDate.localeCompare(b.lockinExpiryDate));
  }, [events, countryFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EnrichedLockinEvent[]>();
    for (const ev of filtered) {
      const arr = map.get(ev.lockinExpiryDate) || [];
      arr.push(ev);
      map.set(ev.lockinExpiryDate, arr);
    }
    return map;
  }, [filtered]);

  const year = cursorDate.getUTCFullYear();
  const month = cursorDate.getUTCMonth();

  const shiftMonth = (delta: number) => {
    setCursorDate(new Date(Date.UTC(year, month + delta, 1)));
  };

  const monthGrid = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(year, month, 1));
    const startWeekday = firstOfMonth.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: { iso: string | null; dayNum: number | null }[] = [];

    for (let i = 0; i < startWeekday; i++) cells.push({ iso: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    while (cells.length % 7 !== 0) cells.push({ iso: null, dayNum: null });
    return cells;
  }, [year, month]);

  const weeklyBuckets = useMemo(() => {
    const ref = parseIsoDate(todayIso) || new Date();
    const buckets: {
      label: string;
      startIso: string;
      endIso: string;
      items: EnrichedLockinEvent[];
    }[] = [];

    for (let w = 0; w < 12; w++) {
      const start = new Date(ref.getTime() + w * 7 * 86400000);
      const end = new Date(start.getTime() + 6 * 86400000);
      const startIso = start.toISOString().slice(0, 10);
      const endIso = end.toISOString().slice(0, 10);
      const items = filtered.filter(
        (e) => e.lockinExpiryDate >= startIso && e.lockinExpiryDate <= endIso
      );
      buckets.push({
        label: `Week ${w + 1} · ${formatDateShort(startIso)} – ${formatDateShort(endIso)}`,
        startIso,
        endIso,
        items,
      });
    }
    return buckets;
  }, [filtered, todayIso]);

  const quarterlyBuckets = useMemo(() => {
    const map = new Map<string, EnrichedLockinEvent[]>();
    for (const ev of filtered) {
      const d = parseIsoDate(ev.lockinExpiryDate);
      if (!d) continue;
      const q = Math.floor(d.getUTCMonth() / 3) + 1;
      const key = `${d.getUTCFullYear()} Q${q}`;
      const arr = map.get(key) || [];
      arr.push(ev);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const dailyGroups = useMemo(() => {
    return Array.from(eventsByDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [eventsByDate]);

  const monthTitle = cursorDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const selectedDayEvents = eventsByDate.get(selectedDayIso) || [];

  return (
    <div className="space-y-4">
      {/* Control Strip */}
      <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-0.5 bg-[#F1F4F7] dark:bg-[#090C10] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937]">
            {(
              [
                ['daily', 'Daily'],
                ['weekly', 'Weekly'],
                ['monthly', 'Monthly'],
                ['quarterly', 'Quarterly'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === m
                    ? 'bg-white dark:bg-[#1A2330] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-0.5 bg-[#F1F4F7] dark:bg-[#090C10] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937]">
            {(['Both', 'India', 'USA'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountryFilter(c)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                  countryFilter === c
                    ? 'bg-white dark:bg-[#1A2330] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {c === 'Both' ? 'India & USA' : c}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Unboxed Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 bg-red-600" aria-hidden="true" />
            High Selling Pressure
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 bg-amber-500" aria-hidden="true" />
            Medium Pressure
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 bg-emerald-600" aria-hidden="true" />
            Low Pressure
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 bg-slate-400" aria-hidden="true" />
            Expired
          </span>
        </div>
      </div>

      {/* MONTHLY VIEW */}
      {mode === 'monthly' && (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
          <div className="xl:col-span-3 bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DDE2E8] dark:border-[#1F2937] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {monthTitle}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="p-1.5 rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141B24] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parseIsoDate(todayIso);
                    if (parsed) setCursorDate(parsed);
                    setSelectedDayIso(todayIso);
                  }}
                  className="px-2.5 py-1 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141B24] cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="p-1.5 rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141B24] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-2 px-2.5 text-center">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
              {monthGrid.map((cell, idx) => {
                const dayEvents = cell.iso ? eventsByDate.get(cell.iso) || [] : [];
                const isTodayCell = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDayIso;

                return (
                  <div
                    key={idx}
                    onClick={() => cell.iso && setSelectedDayIso(cell.iso)}
                    className={`min-h-[104px] p-1.5 transition-colors ${
                      cell.iso
                        ? isSelected
                          ? 'bg-[#0F4C81]/6 dark:bg-[#E5AA38]/10 cursor-pointer'
                          : 'hover:bg-slate-50 dark:hover:bg-[#141B24] cursor-pointer'
                        : 'bg-[#F8FAFC] dark:bg-[#0B0F14]'
                    }`}
                  >
                    {cell.dayNum != null && (
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`font-mono tabular-nums text-xs px-1.5 py-0.5 rounded-[2px] ${
                            isTodayCell
                              ? 'bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] font-semibold'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="text-[10px] font-mono text-slate-400">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="space-y-1">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const meta = getPressureMeta(ev);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectCompany(ev.companyId);
                            }}
                            className={`w-full text-left px-1.5 py-1 rounded-[2px] text-[10px] leading-tight truncate cursor-pointer ${meta.cellEntryClass}`}
                            title={`${ev.companyName} (${ev.ticker}) · ${ev.investorCategory} · ${meta.label}`}
                          >
                            <span className="font-mono font-semibold">{ev.ticker}</span>{' '}
                            <span className="opacity-75">{ev.country === 'India' ? 'IN' : 'US'}</span>
                          </button>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <div className="text-[10px] text-slate-500 pl-1">
                          +{dayEvents.length - 3} more
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Date Inspector */}
          <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 space-y-3">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Selected Date</div>
              <div className="text-base font-semibold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                {formatDateShort(selectedDayIso)}
              </div>
            </div>
            {selectedDayEvents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
                No lock-in expiry events recorded for this date. Select a date with entries or switch to Weekly / Quarterly view.
              </p>
            ) : (
              <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                {selectedDayEvents.map((ev) => {
                  const meta = getPressureMeta(ev);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onSelectCompany(ev.companyId)}
                      className="w-full text-left py-3 space-y-1 hover:opacity-90 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
                          {ev.ticker} · {ev.exchange}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${meta.textClass}`}>
                          <span className={`w-1.5 h-1.5 ${meta.swatchClass}`} aria-hidden="true" />
                          {meta.label}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {ev.companyName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {ev.investorCategory} ·{' '}
                        {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)} ·{' '}
                        {formatPct(ev.pctOutstanding)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* WEEKLY VIEW */}
      {mode === 'weekly' && (
        <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm divide-y divide-[#DDE2E8] dark:divide-[#1F2937]">
          {weeklyBuckets.map((bucket) => (
            <div key={bucket.startIso} className="p-4">
              <div className="flex items-center justify-between gap-2 pb-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {bucket.label}
                </h3>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {bucket.items.length} event{bucket.items.length === 1 ? '' : 's'}
                </span>
              </div>
              {bucket.items.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  No disclosed expiries scheduled in this 7-day window.
                </p>
              ) : (
                <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                  {bucket.items.map((ev) => {
                    const meta = getPressureMeta(ev);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onSelectCompany(ev.companyId)}
                        className="w-full py-2.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#141B24] px-2 -mx-2 rounded-sm cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {formatDateShort(ev.lockinExpiryDate)} · {ev.country} / {ev.exchange} ·{' '}
                            <span className="font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
                              {ev.ticker}
                            </span>
                          </div>
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {ev.companyName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {ev.investorCategory} · {ev.lockinDurationLabel}
                          </div>
                        </div>
                        <div className="flex items-center gap-5 text-right">
                          <div className="font-mono text-xs">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatPct(ev.pctOutstanding)} equity
                            </div>
                          </div>
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
                            <span className={`w-1.5 h-1.5 ${meta.swatchClass}`} aria-hidden="true" />
                            {meta.label} ({ev.riskScore})
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* DAILY VIEW */}
      {mode === 'daily' && (
        <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm divide-y divide-[#DDE2E8] dark:divide-[#1F2937]">
          {dailyGroups.map(([dateIso, items]) => (
            <div key={dateIso} className="p-4 flex flex-col md:flex-row gap-4">
              <div className="md:w-44 shrink-0">
                <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatDateShort(dateIso)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {items[0].isExpired
                    ? `${Math.abs(items[0].daysRemainingCalendar)}d ago`
                    : items[0].isToday
                      ? 'Today'
                      : `In ${items[0].daysRemainingCalendar} cal d`}
                </div>
              </div>
              <div className="flex-1 divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                {items.map((ev) => {
                  const meta = getPressureMeta(ev);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onSelectCompany(ev.companyId)}
                      className="w-full text-left py-2.5 first:pt-0 last:pb-0 hover:bg-slate-50 dark:hover:bg-[#141B24] px-2 -mx-2 rounded-sm flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-xs font-semibold text-[#0F4C81] dark:text-[#E5AA38] mr-2">
                            {ev.ticker}
                          </span>
                          {ev.companyName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {ev.exchange} · {ev.investorCategory} · {ev.investorName}
                        </div>
                      </div>
                      <div className="flex items-center gap-5">
                        <div className="text-right font-mono text-xs">
                          <div className="text-slate-900 dark:text-slate-100 font-semibold">
                            {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {formatPct(ev.pctOutstanding)}
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
                          <span className={`w-1.5 h-1.5 ${meta.swatchClass}`} aria-hidden="true" />
                          {meta.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* QUARTERLY VIEW */}
      {mode === 'quarterly' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quarterlyBuckets.map(([quarter, items]) => {
            const indiaCount = items.filter((i) => i.country === 'India').length;
            const usCount = items.filter((i) => i.country === 'USA').length;
            const highRiskCount = items.filter((i) => !i.isExpired && i.riskScore >= 61).length;
            return (
              <div
                key={quarter}
                className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
                  <h3 className="text-base font-semibold font-mono text-slate-900 dark:text-slate-100">
                    {quarter}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {items.length} events · India {indiaCount} · USA {usCount}
                    {highRiskCount > 0 ? ` · ${highRiskCount} High Risk` : ''}
                  </span>
                </div>
                <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                  {items.map((ev) => {
                    const meta = getPressureMeta(ev);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onSelectCompany(ev.companyId)}
                        className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#141B24] px-1.5 -mx-1.5 rounded-sm cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            <span className="font-mono font-semibold text-[#0F4C81] dark:text-[#E5AA38] mr-1.5">
                              {ev.ticker}
                            </span>
                            {ev.companyName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatDateShort(ev.lockinExpiryDate)} · {ev.investorCategory}
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0 ${meta.textClass}`}>
                          <span className={`w-1.5 h-1.5 ${meta.swatchClass}`} aria-hidden="true" />
                          {meta.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
