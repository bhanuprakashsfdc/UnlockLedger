import React, { useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  Bell,
  Calendar,
  Download,
  FileText,
  Gauge,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Table2,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { CompanyDetailView } from './components/CompanyDetailView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpiryCalendar } from './components/ExpiryCalendar';
import { FilingsCoverageView } from './components/FilingsCoverageView';
import { GlobalMarketMoodView } from './components/GlobalMarketMoodView';
import { High52wScannerView } from './components/High52wScannerView';
import { HistoricalDatabaseView } from './components/HistoricalDatabaseView';
import { IntradayMoversView } from './components/IntradayMoversView';
import { KpiStrip } from './components/KpiStrip';
import { LockinTable } from './components/LockinTable';
import { ManualEntryModal, ModalMode } from './components/ManualEntryModal';
import { SellingPressureView } from './components/SellingPressureView';
import { TrackerProvider, useTracker } from './context/TrackerContext';
import { formatDateShort } from './lib/analytics';
import { exportEventsToCsv, exportEventsToExcel } from './lib/exportUtils';
import {
  CompanyRecord,
  EnrichedLockinEvent,
  FilterState,
  NavView,
} from './types/lockin';

const DEFAULT_FILTERS: FilterState = {
  country: 'Both',
  exchange: 'All',
  expiryPeriod: 'upcoming',
  searchQuery: '',
  investorCategory: 'All',
  minUnlockPct: '',
  marketCapTier: 'All',
  verificationFilter: 'All',
};

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Updated';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function WorkspaceShell() {
  const {
    user,
    signingIn,
    signInWithGoogle,
    signOutUser,
    theme,
    toggleTheme,
    todayIso,
    companies,
    events,
    triggeredAlerts,
    toastMessage,
    liveSyncing,
    liveQuotesSyncing,
    lastLiveSyncAt,
    liveError,
    liveEventCount,
    includeBaselineArchive,
    setIncludeBaselineArchive,
    refreshLiveAll,
    lookupCompanyLive,
  } = useTracker();

  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [liveLookupQuery, setLiveLookupQuery] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>('new_event');
  const [modalCompany, setModalCompany] = useState<CompanyRecord | null>(null);
  const [modalEvent, setModalEvent] = useState<EnrichedLockinEvent | null>(null);

  // Alert prefill state
  const [alertPrefillCompany, setAlertPrefillCompany] = useState<CompanyRecord | null>(null);

  const selectedCompany = useMemo(
    () => (selectedCompanyId ? companies.find((c) => c.id === selectedCompanyId) || null : null),
    [companies, selectedCompanyId]
  );

  const selectedCompanyEvents = useMemo(
    () => (selectedCompanyId ? events.filter((e) => e.companyId === selectedCompanyId) : []),
    [events, selectedCompanyId]
  );

  const openCompanyDetail = (companyId: string) => {
    setSelectedCompanyId(companyId);
    setActiveView('company');
    setMobileMenuOpen(false);
  };

  const openModal = (
    mode: ModalMode,
    company: CompanyRecord | null = null,
    event: EnrichedLockinEvent | null = null
  ) => {
    setModalMode(mode);
    setModalCompany(company);
    setModalEvent(event);
    setModalOpen(true);
  };

  const handleLiveLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = liveLookupQuery.trim();
    if (!q || liveSyncing) return;
    const found = await lookupCompanyLive(q);
    if (found) {
      setLiveLookupQuery('');
      openCompanyDetail(found.id);
    }
  };

  const navItems: { id: Exclude<NavView, 'company'>; label: string; icon: React.ReactNode; meta?: string }[] = [
    { id: 'dashboard', label: 'Lock-in Tracker', icon: <Table2 className="w-4 h-4 shrink-0" /> },
    { id: 'mood', label: 'Market Mood', icon: <Gauge className="w-4 h-4 shrink-0" /> },
    { id: 'intraday', label: 'Intraday Movers', icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
    { id: 'high52w', label: '52W High Scanner', icon: <Target className="w-4 h-4 shrink-0" /> },
    { id: 'calendar', label: 'Expiry Calendar', icon: <Calendar className="w-4 h-4 shrink-0" /> },
    { id: 'pressure', label: 'Selling Pressure', icon: <Activity className="w-4 h-4 shrink-0" /> },
    { id: 'historical', label: 'Historical Archive', icon: <Archive className="w-4 h-4 shrink-0" /> },
    {
      id: 'alerts',
      label: 'Alerts & Watchlist',
      icon: <Bell className="w-4 h-4 shrink-0" />,
      meta: triggeredAlerts.length > 0 ? String(triggeredAlerts.length) : undefined,
    },
    { id: 'filings', label: 'Sources & Rules', icon: <FileText className="w-4 h-4 shrink-0" /> },
  ];

  const pageTitle =
    activeView === 'company' && selectedCompany
      ? `Companies / ${selectedCompany.ticker}`
      : navItems.find((n) => n.id === activeView)?.label || 'Lock-in Tracker';

  const isRefreshing = liveSyncing || liveQuotesSyncing;

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-slate-900 dark:bg-[#090C10] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 border-r border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0C1016]">
        <div className="h-14 px-5 flex items-center justify-between border-b border-[#DDE2E8] dark:border-[#1F2937]">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="text-left whitespace-nowrap cursor-pointer"
          >
            <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
              UnlockLedger
            </span>
          </button>
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
            IN · US
          </span>
        </div>

        <nav className="flex-1 p-2.5 space-y-0.5">
          {navItems.map((item) => {
            const isActive =
              activeView === item.id || (activeView === 'company' && item.id === 'dashboard');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-sm text-xs whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#F1F4F7] dark:bg-[#141B24] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                    : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-[#F6F7F9] dark:hover:bg-[#141B24]/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.meta && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-red-700 dark:text-red-400">
                    {item.meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Market Date + Account */}
        <div className="p-4 border-t border-[#DDE2E8] dark:border-[#1F2937] space-y-3 text-xs">
          <div className="space-y-0.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Market Date
            </div>
            <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
              {formatDateShort(todayIso)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              NSE · BSE · NASDAQ · NYSE
            </div>
            {lastLiveSyncAt && (
              <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 pt-0.5">
                Last scan: {formatSyncTime(lastLiveSyncAt)}
              </div>
            )}
          </div>

          {user ? (
            <div className="pt-2.5 border-t border-[#EAEFF4] dark:border-[#18202B] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {user.displayName || 'Analyst'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void signOutUser()}
                title="Sign out"
                className="p-1.5 rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-[#F6F7F9] dark:hover:bg-[#141B24] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="w-full py-1.5 px-3 rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-[#F6F7F9] dark:bg-[#141B24] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-[#EAEFF4] dark:hover:bg-[#1F2937] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-[#0C1016] border-r border-[#DDE2E8] dark:border-[#1F2937] flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#DDE2E8] dark:border-[#1F2937]">
              <span className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                UnlockLedger
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-2.5 space-y-0.5">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-sm text-xs ${
                    activeView === item.id
                      ? 'bg-[#F1F4F7] dark:bg-[#141B24] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                      : 'text-slate-600 dark:text-slate-400 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.meta && (
                    <span className="font-mono text-red-600 dark:text-red-400">{item.meta}</span>
                  )}
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="h-14 px-4 lg:px-6 border-b border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 -ml-1.5 rounded-sm text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Direct Website Scanner Refresh */}
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => void refreshLiveAll(true, filters.country)}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {liveSyncing ? 'Scanning Websites...' : liveQuotesSyncing ? 'Updating Quotes...' : 'Scan Websites'}
              </span>
            </button>

            {/* Export CSV / Excel Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 mt-1 w-44 bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm shadow-md py-1 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      exportEventsToCsv(events, `unlockledger-lockins-${todayIso}.csv`);
                      setExportMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] cursor-pointer"
                  >
                    Download CSV (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportEventsToExcel(
                        events,
                        companies,
                        `unlockledger-lockins-${todayIso}.xlsx`
                      );
                      setExportMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] cursor-pointer"
                  >
                    Download Excel (.xlsx)
                  </button>
                </div>
              )}
            </div>

            {/* Light / Dark Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-8 w-8 inline-flex items-center justify-center rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] bg-white dark:bg-[#0F141B] text-slate-600 dark:text-slate-300 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Primary CTA */}
            <button
              type="button"
              onClick={() => openModal('new_event')}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Filing
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto space-y-5">
          {/* Actionable Live Error Notice (only shown if upstream live fetch errored) */}
          {liveError && (
            <div className="bg-white dark:bg-[#0F141B] border border-red-300 dark:border-red-900/70 rounded-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-red-700 dark:text-red-400">
                Website scan notice: {liveError}
              </span>
              <button
                type="button"
                onClick={() => void refreshLiveAll(true, filters.country)}
                className="font-semibold text-[#0F4C81] dark:text-[#E5AA38] hover:underline cursor-pointer"
              >
                Retry Scan
              </button>
            </div>
          )}

          {activeView === 'dashboard' && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-0.5">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    India &amp; US Investor Lock-in Expiry Monitor
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Scanned directly from public India &amp; US IPO lock-in websites (Chittorgarh, StockAnalysis, Zerodha &amp; Screener) with live NSE, BSE, NASDAQ &amp; NYSE quotes.
                  </p>
                </div>

                {/* Live On-Demand Stock Lookup + Scope Toggle */}
                <div className="flex flex-wrap items-center gap-2">
                  <form onSubmit={(e) => void handleLiveLookup(e)} className="flex items-center">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={liveLookupQuery}
                        onChange={(e) => setLiveLookupQuery(e.target.value)}
                        placeholder="Scan ticker or company live..."
                        maxLength={80}
                        className="h-8 pl-8 pr-2.5 w-56 sm:w-64 text-xs rounded-l-sm bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={liveSyncing || !liveLookupQuery.trim()}
                      className="h-8 px-3 text-xs font-semibold rounded-r-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      Scan Ticker
                    </button>
                  </form>

                  {liveEventCount > 0 && (
                    <div className="flex items-center p-0.5 bg-[#F1F4F7] dark:bg-[#141B24] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-[11px]">
                      <button
                        type="button"
                        onClick={() => setIncludeBaselineArchive(false)}
                        className={`px-2.5 py-1 rounded-[2px] cursor-pointer ${
                          !includeBaselineArchive
                            ? 'bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Scanned Live ({liveEventCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setIncludeBaselineArchive(true)}
                        className={`px-2.5 py-1 rounded-[2px] cursor-pointer ${
                          includeBaselineArchive
                            ? 'bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        + Archive
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <KpiStrip
                companies={companies}
                events={events}
                onSelectPeriod={(period) => setFilters((prev) => ({ ...prev, expiryPeriod: period }))}
                onSelectCompany={openCompanyDetail}
              />

              <LockinTable
                events={events}
                filters={filters}
                onChangeFilters={setFilters}
                onResetFilters={() => setFilters(DEFAULT_FILTERS)}
                onSelectCompany={openCompanyDetail}
                onOpenManualEntry={() => openModal('new_event')}
              />
            </>
          )}

          {activeView === 'mood' && <GlobalMarketMoodView />}

          {activeView === 'intraday' && <IntradayMoversView />}

          {activeView === 'high52w' && <High52wScannerView />}

          {activeView === 'calendar' && (
            <ExpiryCalendar
              events={events}
              todayIso={todayIso}
              onSelectCompany={openCompanyDetail}
            />
          )}

          {activeView === 'pressure' && (
            <SellingPressureView events={events} onSelectCompany={openCompanyDetail} />
          )}

          {activeView === 'historical' && (
            <HistoricalDatabaseView
              events={events}
              onSelectCompany={openCompanyDetail}
              onEditEvent={(ev) => openModal('edit_event', ev.company, ev)}
            />
          )}

          {activeView === 'alerts' && (
            <AlertsView
              onSelectCompany={openCompanyDetail}
              prefillCompany={alertPrefillCompany}
              onClearPrefill={() => setAlertPrefillCompany(null)}
            />
          )}

          {activeView === 'filings' && (
            <FilingsCoverageView onOpenManualEntry={() => openModal('new_company')} />
          )}

          {activeView === 'company' && selectedCompany && (
            <CompanyDetailView
              company={selectedCompany}
              companyEvents={selectedCompanyEvents}
              onBack={() => setActiveView('dashboard')}
              onAddTranche={(c) => openModal('new_event', c, null)}
              onEditCompany={(c) => openModal('edit_company', c, null)}
              onEditEvent={(ev) => openModal('edit_event', selectedCompany, ev)}
              onCreateAlertForCompany={(c) => {
                setAlertPrefillCompany(c);
                setActiveView('alerts');
              }}
            />
          )}
        </main>
      </div>

      {/* Manual Entry / Edit Modal */}
      <ManualEntryModal
        isOpen={modalOpen}
        mode={modalMode}
        targetCompany={modalCompany}
        targetEvent={modalEvent}
        onClose={() => setModalOpen(false)}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm bg-[#0F141B] dark:bg-slate-100 text-slate-100 dark:text-[#090C10] border border-[#1F2937] dark:border-[#DDE2E8] px-4 py-2.5 rounded-sm shadow-md text-xs font-medium"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TrackerProvider>
        <WorkspaceShell />
      </TrackerProvider>
    </ErrorBoundary>
  );
}
