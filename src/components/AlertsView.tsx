import React, { useState } from 'react';
import { Bell, Plus, Trash2 } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { formatDateShort, formatPct, formatShareCountIndiaOrUs } from '../lib/analytics';
import { AlertType, CompanyRecord, Country } from '../types/lockin';

interface AlertsViewProps {
  onSelectCompany: (companyId: string) => void;
  prefillCompany?: CompanyRecord | null;
  onClearPrefill?: () => void;
}

const LEAD_DAY_OPTIONS = [30, 15, 7, 1, 0];

export function AlertsView({
  onSelectCompany,
  prefillCompany,
  onClearPrefill,
}: AlertsViewProps) {
  const {
    user,
    signInWithGoogle,
    companies,
    alerts,
    triggeredAlerts,
    saveAlertRule,
    toggleAlertRule,
    deleteAlertRule,
  } = useTracker();

  const [label, setLabel] = useState(
    prefillCompany ? `${prefillCompany.ticker} Lock-in Watch` : ''
  );
  const [alertType, setAlertType] = useState<AlertType>(
    prefillCompany ? 'company' : 'high_risk'
  );
  const [companyId, setCompanyId] = useState(prefillCompany?.id || '');
  const [investorFilter, setInvestorFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState<'Both' | Country>(
    prefillCompany?.country || 'Both'
  );
  const [pctThreshold, setPctThreshold] = useState<string>('5');
  const [valueThresholdUsd, setValueThresholdUsd] = useState<string>('100000000');
  const [leadDays, setLeadDays] = useState<number[]>([30, 15, 7, 1, 0]);
  const [notifyOnAmendment, setNotifyOnAmendment] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const toggleLeadDay = (day: number) => {
    setLeadDays((prev) =>
      prev.includes(day)
        ? prev.length > 1
          ? prev.filter((d) => d !== day)
          : prev
        : [...prev, day].sort((a, b) => b - a)
    );
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedCompany = companies.find((c) => c.id === companyId);
    const derivedLabel =
      label.trim() ||
      (alertType === 'company' && selectedCompany
        ? `${selectedCompany.ticker} Expiry Watch`
        : alertType === 'investor'
          ? `Investor Watch: ${investorFilter || 'All'}`
          : alertType === 'pct_threshold'
            ? `Unlock ≥ ${pctThreshold}% Threshold`
            : alertType === 'value_threshold'
              ? `Unlock ≥ $${(Number(valueThresholdUsd) / 1_000_000).toFixed(0)}M`
              : alertType === 'filing_amendment'
                ? 'Filing Amendment Alerts'
                : 'High-Risk Unlock Alert');

    setSubmitting(true);
    try {
      await saveAlertRule({
        id: `alert_${Date.now().toString(36)}`,
        label: derivedLabel,
        alertType,
        companyId: alertType === 'company' ? companyId : '',
        ticker: alertType === 'company' && selectedCompany ? selectedCompany.ticker : '',
        investorFilter: alertType === 'investor' ? investorFilter : '',
        countryFilter,
        pctThreshold: alertType === 'pct_threshold' ? Number(pctThreshold) || 5 : null,
        valueThresholdUsd:
          alertType === 'value_threshold' ? Number(valueThresholdUsd) || 100_000_000 : null,
        leadDays,
        notifyOnAmendment,
        active: true,
      });
      setLabel('');
      setInvestorFilter('');
      onClearPrefill?.();
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full h-8 px-2.5 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26]';

  return (
    <div className="space-y-5">
      {/* Cloud Sync Notice if Signed Out */}
      {!user && (
        <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Alerts created right now are stored in your browser session. Sign in with Google to save custom alert rules privately to your cloud account.
          </div>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* Left 2 Columns: Triggered Alerts Feed + Active Rules */}
        <div className="xl:col-span-2 space-y-5">
          {/* Live Triggered Alerts */}
          <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DDE2E8] dark:border-[#1F2937] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Triggered Expiry &amp; Amendment Alerts ({triggeredAlerts.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Evaluated in real time against 30D, 15D, 7D, 1D, Expiry Day, and amended filing windows.
                </p>
              </div>
            </div>

            {triggeredAlerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No active alert rules are currently triggered within their configured lead windows.
              </div>
            ) : (
              <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
                {triggeredAlerts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectCompany(item.event.companyId)}
                    className="w-full text-left px-4 py-3 hover:bg-[#F6F7F9] dark:hover:bg-[#141B24] flex flex-wrap items-start justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`w-1.5 h-1.5 inline-block ${
                              item.severity === 'critical'
                                ? 'bg-red-600'
                                : item.severity === 'warning'
                                  ? 'bg-amber-500'
                                  : 'bg-[#0F4C81] dark:bg-[#E5AA38]'
                            }`}
                          />
                          <span
                            className={`font-semibold tracking-wide text-[11px] ${
                              item.severity === 'critical'
                                ? 'text-red-700 dark:text-red-400'
                                : item.severity === 'warning'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#0F4C81] dark:text-[#E5AA38]'
                            }`}
                          >
                            {item.severity === 'critical'
                              ? 'IMMEDIATE'
                              : item.severity === 'warning'
                                ? 'WATCH'
                                : 'UPCOMING'}
                          </span>
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {item.event.ticker} ({item.event.exchange})
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{item.ruleLabel}</span>
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.event.companyName} — {item.event.investorCategory}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {item.triggerReason}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs shrink-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatDateShort(item.event.lockinExpiryDate)}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {formatShareCountIndiaOrUs(
                          item.event.adjustedSharesUnlocking,
                          item.event.country
                        )}{' '}
                        · {formatPct(item.event.pctOutstanding)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Configured Alert Rules */}
          <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DDE2E8] dark:border-[#1F2937]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Active Alert Rules ({alerts.length})
              </h3>
            </div>
            <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
              {alerts.map((rule) => (
                <div
                  key={rule.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {rule.label}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      Type: {rule.alertType.replace('_', ' ')} · Market: {rule.countryFilter} · Lead
                      windows: {rule.leadDays.map((d) => (d === 0 ? 'Expiry Day' : `${d}D`)).join(', ')}
                      {rule.notifyOnAmendment ? ' · Filing Amendments ON' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void toggleAlertRule(rule.id, !rule.active)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border text-xs font-medium cursor-pointer transition-colors ${
                        rule.active
                          ? 'border-[#DDE2E8] dark:border-[#1F2937] bg-[#F6F7F9] dark:bg-[#141B24] text-emerald-700 dark:text-emerald-400'
                          : 'border-[#DDE2E8] dark:border-[#1F2937] text-slate-500'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 inline-block ${
                          rule.active ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-slate-400'
                        }`}
                      />
                      {rule.active ? 'Enabled' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete alert ${rule.label}`}
                      onClick={() => void deleteAlertRule(rule.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Custom Alert Rule Builder */}
        <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-5">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-[#EAEFF4] dark:border-[#18202B]">
            <Bell className="w-4 h-4 text-[#0F4C81] dark:text-[#E5AA38]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create Custom Alert Rule
            </h3>
          </div>

          <form onSubmit={(e) => void handleCreateRule(e)} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Alert Name
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={120}
                placeholder="e.g., SpaceX 180-Day Lock-up Alert"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Trigger Condition
              </label>
              <select
                value={alertType}
                onChange={(e) => setAlertType(e.target.value as AlertType)}
                className={inputClass}
              >
                <option value="company">Specific Company</option>
                <option value="investor">Specific Investor / Category</option>
                <option value="pct_threshold">Unlock % Above Threshold</option>
                <option value="value_threshold">Unlock Value Above Threshold (USD eq.)</option>
                <option value="high_risk">High-Risk Unlock Events (Score ≥ 61)</option>
                <option value="filing_amendment">Filing Amendments &amp; Extensions</option>
              </select>
            </div>

            {alertType === 'company' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Select Tracked Company
                </label>
                <select
                  value={companyId}
                  onChange={(e) => setCompanyId(e.target.value)}
                  required
                  className={inputClass}
                >
                  <option value="">Choose company...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.ticker} — {c.companyName} ({c.country})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {alertType === 'investor' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Investor Name or Category Keyword
                </label>
                <input
                  type="text"
                  required
                  value={investorFilter}
                  onChange={(e) => setInvestorFilter(e.target.value)}
                  maxLength={160}
                  placeholder="e.g., Anchor Investors, Venture Capital, Blackstone"
                  className={inputClass}
                />
              </div>
            )}

            {alertType === 'pct_threshold' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Minimum Unlock % (Outstanding or Float)
                </label>
                <input
                  type="number"
                  min={0.1}
                  max={100}
                  step={0.5}
                  value={pctThreshold}
                  onChange={(e) => setPctThreshold(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            )}

            {alertType === 'value_threshold' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Minimum Unlock Value (USD equivalent)
                </label>
                <input
                  type="number"
                  min={1000000}
                  step={10000000}
                  value={valueThresholdUsd}
                  onChange={(e) => setValueThresholdUsd(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Market Scope
              </label>
              <select
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value as 'Both' | Country)}
                className={inputClass}
              >
                <option value="Both">India &amp; USA</option>
                <option value="India">India Only (NSE / BSE)</option>
                <option value="USA">USA Only (NYSE / NASDAQ)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Notification Lead Windows
              </label>
              <div className="flex flex-wrap gap-1.5">
                {LEAD_DAY_OPTIONS.map((d) => {
                  const active = leadDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleLeadDay(d)}
                      className={`px-2.5 py-1 rounded-sm border text-[11px] font-mono cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] border-[#0F4C81] dark:border-[#D99B26] font-semibold'
                          : 'border-[#DDE2E8] dark:border-[#1F2937] text-slate-600 dark:text-slate-300 hover:bg-[#F6F7F9] dark:hover:bg-[#141B24]'
                      }`}
                    >
                      {d === 0 ? 'Expiry Day' : `${d}D Before`}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={notifyOnAmendment}
                onChange={(e) => setNotifyOnAmendment(e.target.checked)}
                className="rounded-[2px] border-[#CBD5E1] accent-[#0F4C81] dark:accent-[#D99B26]"
              />
              Alert when updated filing amends unlock date or quantity
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2 px-4 rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] font-semibold hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Saving Alert...' : 'Save Alert Rule'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
