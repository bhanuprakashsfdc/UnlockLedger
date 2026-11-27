import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  formatCurrencyAmount,
  formatDateShort,
  formatPct,
  formatShareCountIndiaOrUs,
  formatSharePrice,
  getMarketCapTierUsd,
  getRiskColorClasses,
} from '../lib/analytics';
import {
  EXCHANGES,
  EnrichedLockinEvent,
  FilterState,
  INVESTOR_CATEGORIES,
} from '../types/lockin';

type SortKey =
  | 'lockinExpiryDate'
  | 'daysRemainingCalendar'
  | 'companyName'
  | 'country'
  | 'exchange'
  | 'ipoListingDate'
  | 'investorCategory'
  | 'adjustedSharesLocked'
  | 'adjustedSharesUnlocking'
  | 'pctOutstanding'
  | 'pctFreeFloat'
  | 'marketCap'
  | 'currentSharePrice'
  | 'unlockValueUsd'
  | 'riskScore'
  | 'dataVerifiedDate';

interface LockinTableProps {
  events: EnrichedLockinEvent[];
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onResetFilters: () => void;
  onSelectCompany: (companyId: string) => void;
  onOpenManualEntry: () => void;
}

export function LockinTable({
  events,
  filters,
  onChangeFilters,
  onResetFilters,
  onSelectCompany,
  onOpenManualEntry,
}: LockinTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('lockinExpiryDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      const defaultDesc: SortKey[] = [
        'pctOutstanding',
        'pctFreeFloat',
        'adjustedSharesUnlocking',
        'adjustedSharesLocked',
        'unlockValueUsd',
        'marketCap',
        'riskScore',
      ];
      setSortDir(defaultDesc.includes(key) ? 'desc' : 'asc');
    }
  };

  const applyPresetSort = (key: SortKey, dir: 'asc' | 'desc') => {
    setSortKey(key);
    setSortDir(dir);
  };

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (filters.country !== 'Both' && e.country !== filters.country) return false;
      if (filters.exchange !== 'All' && e.exchange !== filters.exchange) return false;
      if (filters.investorCategory !== 'All' && e.investorCategory !== filters.investorCategory) {
        return false;
      }
      if (
        filters.verificationFilter !== 'All' &&
        e.verificationStatus !== filters.verificationFilter
      ) {
        return false;
      }

      if (filters.expiryPeriod === 'today' && !e.isToday) return false;
      if (filters.expiryPeriod === '7d' && (e.isExpired || e.daysRemainingCalendar > 7))
        return false;
      if (filters.expiryPeriod === '15d' && (e.isExpired || e.daysRemainingCalendar > 15))
        return false;
      if (filters.expiryPeriod === '30d' && (e.isExpired || e.daysRemainingCalendar > 30))
        return false;
      if (filters.expiryPeriod === '90d' && (e.isExpired || e.daysRemainingCalendar > 90))
        return false;
      if (filters.expiryPeriod === '180d' && (e.isExpired || e.daysRemainingCalendar > 180))
        return false;
      if (filters.expiryPeriod === 'upcoming' && e.isExpired) return false;
      if (filters.expiryPeriod === 'expired' && !e.isExpired) return false;

      if (filters.minUnlockPct !== '') {
        const minPct = Number(filters.minUnlockPct);
        if (!Number.isNaN(minPct)) {
          const val = e.pctOutstanding ?? e.pctFreeFloat;
          if (val == null || val < minPct) return false;
        }
      }

      if (filters.marketCapTier !== 'All') {
        const tier = getMarketCapTierUsd(e.company.marketCap, e.company.currency);
        if (tier !== filters.marketCapTier) return false;
      }

      if (filters.searchQuery.trim() !== '') {
        const q = filters.searchQuery.trim().toLowerCase();
        const hay =
          `${e.companyName} ${e.ticker} ${e.investorName} ${e.investorCategory} ${e.exchange} ${e.sourceDocument}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [events, filters]);

  const sortedEvents = useMemo(() => {
    const list = [...filteredEvents];
    list.sort((a, b) => {
      if (sortKey === 'lockinExpiryDate' && filters.expiryPeriod === 'all') {
        if (a.isExpired !== b.isExpired) {
          return a.isExpired ? 1 : -1;
        }
        if (a.isExpired && b.isExpired) {
          return b.lockinExpiryDate.localeCompare(a.lockinExpiryDate);
        }
      }

      const getVal = (item: EnrichedLockinEvent): string | number | null => {
        switch (sortKey) {
          case 'lockinExpiryDate':
            return item.lockinExpiryDate;
          case 'daysRemainingCalendar':
            return item.daysRemainingCalendar;
          case 'companyName':
            return item.companyName.toLowerCase();
          case 'country':
            return item.country;
          case 'exchange':
            return item.exchange;
          case 'ipoListingDate':
            return item.ipoListingDate;
          case 'investorCategory':
            return item.investorCategory;
          case 'adjustedSharesLocked':
            return item.adjustedSharesLocked;
          case 'adjustedSharesUnlocking':
            return item.adjustedSharesUnlocking;
          case 'pctOutstanding':
            return item.pctOutstanding;
          case 'pctFreeFloat':
            return item.pctFreeFloat;
          case 'marketCap':
            return item.company.marketCap;
          case 'currentSharePrice':
            return item.company.currentSharePrice;
          case 'unlockValueUsd':
            return item.unlockValueUsd;
          case 'riskScore':
            return item.riskScore;
          case 'dataVerifiedDate':
            return item.dataVerifiedDate;
        }
      };

      const va = getVal(a);
      const vb = getVal(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;

      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
    return list;
  }, [filteredEvents, sortKey, sortDir, filters.expiryPeriod]);

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) {
      return <ArrowUpDown className="w-3 h-3 text-slate-400/70 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#0F4C81] dark:text-[#E5AA38] shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#0F4C81] dark:text-[#E5AA38] shrink-0" />
    );
  };

  const selectClass =
    'h-9 px-2.5 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#E5AA38]';

  return (
    <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
      {/* Architectural Control Toolbar */}
      <div className="p-4 border-b border-[#DDE2E8] dark:border-[#1F2937] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Market & Horizon Segmented Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center bg-[#F1F4F7] dark:bg-[#090C10] p-0.5 rounded-sm border border-[#DDE2E8] dark:border-[#1F2937]">
              {(['Both', 'India', 'USA'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, country: c })}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[2px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    filters.country === c
                      ? 'bg-white dark:bg-[#1A2330] text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {c === 'Both' ? 'India & USA' : c}
                </button>
              ))}
            </div>

            <div className="inline-flex flex-wrap items-center bg-[#F1F4F7] dark:bg-[#090C10] p-0.5 rounded-sm border border-[#DDE2E8] dark:border-[#1F2937]">
              {(
                [
                  ['upcoming', 'Upcoming'],
                  ['today', 'Today'],
                  ['7d', '7D'],
                  ['15d', '15D'],
                  ['30d', '30D'],
                  ['90d', '90D'],
                  ['expired', 'Expired'],
                  ['all', 'All'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, expiryPeriod: val })}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-[2px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    filters.expiryPeriod === val
                      ? 'bg-white dark:bg-[#1A2330] text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Typographic Sort Presets */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-slate-400 dark:text-slate-500">Order by</span>
            {(
              [
                ['lockinExpiryDate', 'asc', 'Chronological'],
                ['pctOutstanding', 'desc', 'Highest %'],
                ['unlockValueUsd', 'desc', 'Largest Value'],
                ['riskScore', 'desc', 'Risk Score'],
              ] as [SortKey, 'asc' | 'desc', string][]
            ).map(([key, dir, label]) => {
              const active = sortKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPresetSort(key, dir)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0F4C81] dark:border-[#E5AA38] text-slate-900 dark:text-slate-100 font-semibold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Multi-Facet Search & Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <div className="relative xl:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.searchQuery}
              onChange={(e) => onChangeFilters({ ...filters, searchQuery: e.target.value })}
              placeholder="Search company, symbol, investor, or filing..."
              className="w-full h-9 pl-8 pr-3 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#E5AA38]"
            />
          </div>

          <select
            aria-label="Filter by exchange"
            value={filters.exchange}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                exchange: e.target.value as FilterState['exchange'],
              })
            }
            className={selectClass}
          >
            <option value="All">All Exchanges</option>
            {EXCHANGES.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by investor category"
            value={filters.investorCategory}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                investorCategory: e.target.value as FilterState['investorCategory'],
              })
            }
            className={selectClass}
          >
            <option value="All">All Investor Categories</option>
            {INVESTOR_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={filters.minUnlockPct}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  minUnlockPct: e.target.value === '' ? '' : Number(e.target.value),
                })
              }
              placeholder="Min Unlock %"
              className="w-full h-9 px-2.5 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 font-mono placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#E5AA38]"
            />
            <select
              aria-label="Filter by market cap"
              value={filters.marketCapTier}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  marketCapTier: e.target.value as FilterState['marketCapTier'],
                })
              }
              className={`${selectClass} w-full`}
            >
              <option value="All">All Market Caps</option>
              <option value="Mega">Mega (&ge;$50B)</option>
              <option value="Large">Large ($10B–$50B)</option>
              <option value="Mid">Mid ($2B–$10B)</option>
              <option value="Small">Small (&lt;$2B)</option>
              <option value="Undisclosed">Not Disclosed</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {sortedEvents.length} of {events.length}
            </span>
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141B24] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Dense 18-Column Institutional Ledger with Sticky Ticker Column */}
      {sortedEvents.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No lock-in expiry events match the active filters.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Broaden your horizon or market filters, or log a newly disclosed NSE, BSE, or SEC filing manually.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141B24] cursor-pointer"
            >
              Clear Filters
            </button>
            <button
              type="button"
              onClick={onOpenManualEntry}
              className="px-4 py-2 text-xs font-medium rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] cursor-pointer"
            >
              Add Filing Entry
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3 whitespace-nowrap sticky left-0 z-20 bg-[#F1F4F7] dark:bg-[#141B24] border-r border-[#DDE2E8] dark:border-[#1F2937]">
                  <button
                    type="button"
                    onClick={() => handleSort('companyName')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    <span>Ticker / Company</span>
                    <SortIcon col="companyName" />
                  </button>
                </th>
                {(
                  [
                    ['country', 'Country', 'left'],
                    ['exchange', 'Exchange', 'left'],
                    ['ipoListingDate', 'IPO Date', 'left'],
                    ['lockinExpiryDate', 'Expiry Date', 'left'],
                    ['daysRemainingCalendar', 'Countdown', 'right'],
                    ['investorCategory', 'Investor Category', 'left'],
                    ['investorCategory', 'Investor Name', 'left'],
                    ['adjustedSharesLocked', 'Shares Locked', 'right'],
                    ['adjustedSharesUnlocking', 'Shares Unlocking', 'right'],
                    ['pctOutstanding', '% Outst.', 'right'],
                    ['pctFreeFloat', '% Float', 'right'],
                    ['marketCap', 'Market Cap', 'right'],
                    ['currentSharePrice', 'Share Price', 'right'],
                    ['unlockValueUsd', 'Unlock Value', 'right'],
                    ['riskScore', 'Risk Score', 'right'],
                    ['dataVerifiedDate', 'Source Filing', 'left'],
                    ['dataVerifiedDate', 'Verified', 'left'],
                  ] as [SortKey, string, 'left' | 'right'][]
                ).map(([key, label, align], idx) => (
                  <th
                    key={`${label}-${idx}`}
                    className={`py-2.5 px-3 whitespace-nowrap select-none ${
                      align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(key)}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer ${
                        align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{label}</span>
                      <SortIcon col={key} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B] text-xs">
              {sortedEvents.map((ev) => {
                const riskColors = getRiskColorClasses(ev.riskTier);
                const rowSurface = ev.isExpired
                  ? 'bg-[#F8FAFC] dark:bg-[#0C1016] text-slate-500 dark:text-slate-400'
                  : ev.highFloatImpact
                    ? 'bg-amber-50/45 dark:bg-amber-950/15 hover:bg-amber-50/80 dark:hover:bg-amber-950/25'
                    : 'bg-white dark:bg-[#0F141B] even:bg-[#FAFBFD] dark:even:bg-[#111720] hover:bg-[#F1F5F9] dark:hover:bg-[#17202C]';

                const stickyCellBg = ev.isExpired
                  ? 'bg-[#F8FAFC] dark:bg-[#0C1016]'
                  : ev.highFloatImpact
                    ? 'bg-[#FFFBEB] dark:bg-[#1A160E]'
                    : 'bg-white dark:bg-[#0F141B] group-even:bg-[#FAFBFD] dark:group-even:bg-[#111720] group-hover:bg-[#F1F5F9] dark:group-hover:bg-[#17202C]';

                return (
                  <tr
                    key={ev.id}
                    onClick={() => onSelectCompany(ev.companyId)}
                    className={`group ${rowSurface} transition-colors duration-100 cursor-pointer`}
                  >
                    <td
                      className={`py-2.5 px-3 min-w-[215px] max-w-[250px] sticky left-0 z-10 border-r border-[#EAEFF4] dark:border-[#18202B] ${stickyCellBg}`}
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono font-semibold text-[#0F4C81] dark:text-[#E5AA38] shrink-0">
                          {ev.ticker}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {ev.companyName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {ev.lockinDurationLabel}
                        {ev.highFloatImpact ? ' · High Float Overhang' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {ev.country}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {ev.exchange}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatDateShort(ev.ipoListingDate)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatDateShort(ev.lockinExpiryDate)}
                      </div>
                      {ev.isAmended && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-400">
                          Amended · was {formatDateShort(ev.originalExpiryDate)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums">
                      {ev.isExpired ? (
                        <span className="text-slate-500 dark:text-slate-400">
                          Expired ({Math.abs(ev.daysRemainingCalendar)}d)
                        </span>
                      ) : ev.isToday ? (
                        <span className="font-semibold text-red-700 dark:text-red-400">TODAY</span>
                      ) : (
                        <div>
                          <div
                            className={`font-semibold ${
                              ev.daysRemainingCalendar <= 7
                                ? 'text-red-700 dark:text-red-400'
                                : ev.daysRemainingCalendar <= 30
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {ev.daysRemainingCalendar} cal d
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {ev.daysRemainingTrading} trd d
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {ev.investorCategory}
                    </td>
                    <td
                      className="py-2.5 px-3 min-w-[180px] max-w-[230px] text-slate-600 dark:text-slate-300 truncate"
                      title={ev.investorName}
                    >
                      {ev.investorName}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatShareCountIndiaOrUs(ev.adjustedSharesLocked, ev.country)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatShareCountIndiaOrUs(ev.adjustedSharesUnlocking, ev.country)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums font-medium">
                      <span
                        className={
                          ev.pctOutstanding != null && ev.pctOutstanding >= 15
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : 'text-slate-800 dark:text-slate-200'
                        }
                      >
                        {formatPct(ev.pctOutstanding)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums">
                      <span
                        className={
                          ev.pctFreeFloat != null && ev.pctFreeFloat >= 15
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }
                      >
                        {formatPct(ev.pctFreeFloat)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatCurrencyAmount(ev.company.marketCap, ev.company.currency)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatSharePrice(ev.company.currentSharePrice, ev.company.currency)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatCurrencyAmount(ev.unlockValueNative, ev.company.currency)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right">
                      <div className={`font-mono tabular-nums font-semibold ${riskColors.text}`}>
                        {ev.riskScore}/100
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {ev.riskTier}
                      </div>
                    </td>
                    <td
                      className="py-2.5 px-3 min-w-[175px] max-w-[215px]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <a
                        href={ev.sourceUrl || ev.company.exchangeFilingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0F4C81] dark:text-[#E5AA38] hover:underline truncate max-w-full"
                        title={`${ev.sourceDocument} (${ev.documentDate})`}
                      >
                        <span className="truncate">{ev.sourceDocument}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {ev.verificationStatus}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDateShort(ev.dataVerifiedDate)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Ledger Footnote */}
      <div className="px-4 py-2.5 border-t border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          Lock-in expiry indicates statutory eligibility to sell, not confirmed sales. Missing quantities or unverified prices are labeled &ldquo;Not Disclosed&rdquo;.
        </span>
        <span className="font-mono">cal d = calendar days · trd d = exchange trading days</span>
      </div>
    </section>
  );
}
