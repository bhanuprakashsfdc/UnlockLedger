import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useTracker } from '../context/TrackerContext';
import { sanitizeDocId } from '../lib/firebase';
import {
  CompanyRecord,
  Country,
  Currency,
  EXCHANGES,
  EnrichedLockinEvent,
  Exchange,
  INVESTOR_CATEGORIES,
  InvestorCategory,
  IpoType,
  VerificationStatus,
} from '../types/lockin';

export type ModalMode = 'new_event' | 'edit_event' | 'new_company' | 'edit_company';

interface ManualEntryModalProps {
  isOpen: boolean;
  mode: ModalMode;
  targetCompany?: CompanyRecord | null;
  targetEvent?: EnrichedLockinEvent | null;
  onClose: () => void;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function ManualEntryModal({
  isOpen,
  mode,
  targetCompany,
  targetEvent,
  onClose,
}: ManualEntryModalProps) {
  const { companies, todayIso, saveCompany, saveLockinEvent } = useTracker();

  const [activeTab, setActiveTab] = useState<'event' | 'company'>(
    mode === 'new_company' || mode === 'edit_company' ? 'company' : 'event'
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Company form fields
  const [compName, setCompName] = useState('');
  const [compTicker, setCompTicker] = useState('');
  const [compCountry, setCompCountry] = useState<Country>('India');
  const [compExchange, setCompExchange] = useState<Exchange>('NSE');
  const [compIpoType, setCompIpoType] = useState<IpoType>('Mainboard');
  const [compSector, setCompSector] = useState('');
  const [compIpoDate, setCompIpoDate] = useState('');
  const [compOfferPrice, setCompOfferPrice] = useState('');
  const [compCurrentPrice, setCompCurrentPrice] = useState('');
  const [compMarketCap, setCompMarketCap] = useState('');
  const [compTotalShares, setCompTotalShares] = useState('');
  const [compPublicFloat, setCompPublicFloat] = useState('');
  const [compAvgVol, setCompAvgVol] = useState('');
  const [compActionFactor, setCompActionFactor] = useState('1');
  const [compActionNotes, setCompActionNotes] = useState('');
  const [compIrUrl, setCompIrUrl] = useState('');
  const [compFilingUrl, setCompFilingUrl] = useState('');
  const [compVerifiedDate, setCompVerifiedDate] = useState(todayIso);

  // Lock-in event form fields
  const [evCompanyId, setEvCompanyId] = useState('');
  const [evExpiryDate, setEvExpiryDate] = useState('');
  const [evIsAmended, setEvIsAmended] = useState(false);
  const [evOriginalExpiryDate, setEvOriginalExpiryDate] = useState('');
  const [evAmendmentNote, setEvAmendmentNote] = useState('');
  const [evDurationLabel, setEvDurationLabel] = useState('');
  const [evCategory, setEvCategory] = useState<InvestorCategory>('Anchor Investors');
  const [evInvestorName, setEvInvestorName] = useState('');
  const [evSharesLocked, setEvSharesLocked] = useState('');
  const [evSharesUnlocking, setEvSharesUnlocking] = useState('');
  const [evPctOutst, setEvPctOutst] = useState('');
  const [evPctFloat, setEvPctFloat] = useState('');
  const [evOverlapNote, setEvOverlapNote] = useState('');
  const [evSourceDoc, setEvSourceDoc] = useState('');
  const [evSourceUrl, setEvSourceUrl] = useState('');
  const [evDocDate, setEvDocDate] = useState('');
  const [evExcerpt, setEvExcerpt] = useState('');
  const [evVerificationStatus, setEvVerificationStatus] =
    useState<VerificationStatus>('Verified');
  const [evVerifiedDate, setEvVerifiedDate] = useState(todayIso);
  const [evHistBehavior, setEvHistBehavior] = useState('');
  const [evPriceBefore30d, setEvPriceBefore30d] = useState('');
  const [evPriceOnExpiry, setEvPriceOnExpiry] = useState('');
  const [evPriceAfter7d, setEvPriceAfter7d] = useState('');
  const [evPriceAfter30d, setEvPriceAfter30d] = useState('');
  const [evVolBefore, setEvVolBefore] = useState('');
  const [evVolAfter, setEvVolAfter] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setActiveTab(mode === 'new_company' || mode === 'edit_company' ? 'company' : 'event');

    if (targetCompany && (mode === 'edit_company' || mode === 'new_event')) {
      setCompName(targetCompany.companyName);
      setCompTicker(targetCompany.ticker);
      setCompCountry(targetCompany.country);
      setCompExchange(targetCompany.exchange);
      setCompIpoType(targetCompany.ipoType);
      setCompSector(targetCompany.sector);
      setCompIpoDate(targetCompany.ipoListingDate === 'Not Disclosed' ? '' : targetCompany.ipoListingDate);
      setCompOfferPrice(targetCompany.ipoOfferPrice != null ? String(targetCompany.ipoOfferPrice) : '');
      setCompCurrentPrice(targetCompany.currentSharePrice != null ? String(targetCompany.currentSharePrice) : '');
      setCompMarketCap(targetCompany.marketCap != null ? String(targetCompany.marketCap) : '');
      setCompTotalShares(targetCompany.totalOutstandingShares != null ? String(targetCompany.totalOutstandingShares) : '');
      setCompPublicFloat(targetCompany.publicFloatShares != null ? String(targetCompany.publicFloatShares) : '');
      setCompAvgVol(targetCompany.avgDailyVolume != null ? String(targetCompany.avgDailyVolume) : '');
      setCompActionFactor(String(targetCompany.corporateActionFactor || 1));
      setCompActionNotes(targetCompany.corporateActionNotes);
      setCompIrUrl(targetCompany.officialIrUrl);
      setCompFilingUrl(targetCompany.exchangeFilingUrl);
      setCompVerifiedDate(targetCompany.dataVerifiedDate || todayIso);
      setEvCompanyId(targetCompany.id);
    } else if (mode === 'new_company') {
      setCompName('');
      setCompTicker('');
      setCompCountry('India');
      setCompExchange('NSE');
      setCompIpoType('Mainboard');
      setCompSector('');
      setCompIpoDate('');
      setCompOfferPrice('');
      setCompCurrentPrice('');
      setCompMarketCap('');
      setCompTotalShares('');
      setCompPublicFloat('');
      setCompAvgVol('');
      setCompActionFactor('1');
      setCompActionNotes('None reported.');
      setCompIrUrl('');
      setCompFilingUrl('https://www.nseindia.com/companies-listing/corporate-filings-announcements');
      setCompVerifiedDate(todayIso);
    }

    if (targetEvent && mode === 'edit_event') {
      setEvCompanyId(targetEvent.companyId);
      setEvExpiryDate(targetEvent.lockinExpiryDate);
      setEvIsAmended(targetEvent.isAmended);
      setEvOriginalExpiryDate(targetEvent.originalExpiryDate || targetEvent.lockinExpiryDate);
      setEvAmendmentNote(targetEvent.amendmentNote);
      setEvDurationLabel(targetEvent.lockinDurationLabel);
      setEvCategory(targetEvent.investorCategory);
      setEvInvestorName(targetEvent.investorName);
      setEvSharesLocked(targetEvent.sharesLocked != null ? String(targetEvent.sharesLocked) : '');
      setEvSharesUnlocking(targetEvent.sharesUnlocking != null ? String(targetEvent.sharesUnlocking) : '');
      setEvPctOutst(targetEvent.pctOutstandingDisclosed != null ? String(targetEvent.pctOutstandingDisclosed) : '');
      setEvPctFloat(targetEvent.pctFreeFloatDisclosed != null ? String(targetEvent.pctFreeFloatDisclosed) : '');
      setEvOverlapNote(targetEvent.overlapExclusionNote);
      setEvSourceDoc(targetEvent.sourceDocument);
      setEvSourceUrl(targetEvent.sourceUrl);
      setEvDocDate(targetEvent.documentDate === 'Not Disclosed' ? '' : targetEvent.documentDate);
      setEvExcerpt(targetEvent.disclosureExcerpt);
      setEvVerificationStatus(targetEvent.verificationStatus);
      setEvVerifiedDate(todayIso);
      setEvHistBehavior(targetEvent.historicalBehaviorNote);
      setEvPriceBefore30d(targetEvent.priceBefore30d != null ? String(targetEvent.priceBefore30d) : '');
      setEvPriceOnExpiry(targetEvent.priceOnExpiry != null ? String(targetEvent.priceOnExpiry) : '');
      setEvPriceAfter7d(targetEvent.priceAfter7d != null ? String(targetEvent.priceAfter7d) : '');
      setEvPriceAfter30d(targetEvent.priceAfter30d != null ? String(targetEvent.priceAfter30d) : '');
      setEvVolBefore(targetEvent.volumeBeforeAvg != null ? String(targetEvent.volumeBeforeAvg) : '');
      setEvVolAfter(targetEvent.volumeAfterAvg != null ? String(targetEvent.volumeAfterAvg) : '');
    } else if (mode === 'new_event') {
      setEvCompanyId(targetCompany?.id || companies[0]?.id || '');
      setEvExpiryDate('');
      setEvIsAmended(false);
      setEvOriginalExpiryDate('');
      setEvAmendmentNote('');
      setEvDurationLabel('');
      setEvCategory(targetCompany?.country === 'USA' ? 'Pre-IPO Investors' : 'Anchor Investors');
      setEvInvestorName('');
      setEvSharesLocked('');
      setEvSharesUnlocking('');
      setEvPctOutst('');
      setEvPctFloat('');
      setEvOverlapNote('Excludes already tradable public float shares.');
      setEvSourceDoc(
        targetCompany?.country === 'USA' ? 'SEC Form 424B4' : 'SEBI RHP / NSE Circular'
      );
      setEvSourceUrl(
        targetCompany?.exchangeFilingUrl ||
          'https://www.nseindia.com/companies-listing/corporate-filings-announcements'
      );
      setEvDocDate('');
      setEvExcerpt('');
      setEvVerificationStatus('Verified');
      setEvVerifiedDate(todayIso);
      setEvHistBehavior('Not Disclosed');
      setEvPriceBefore30d('');
      setEvPriceOnExpiry('');
      setEvPriceAfter7d('');
      setEvPriceAfter30d('');
      setEvVolBefore('');
      setEvVolAfter('');
    }
  }, [isOpen, mode, targetCompany, targetEvent, companies, todayIso]);

  if (!isOpen) return null;

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanedTicker = compTicker.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
    if (!compName.trim() || !cleanedTicker) {
      setErrorMsg('Company name and valid stock ticker are required.');
      return;
    }

    const currency: Currency = compCountry === 'India' ? 'INR' : 'USD';
    const id =
      mode === 'edit_company' && targetCompany
        ? targetCompany.id
        : sanitizeDocId(`${compCountry === 'India' ? 'in' : 'us'}_${cleanedTicker}`);

    setSaving(true);
    try {
      const savedId = await saveCompany(
        {
          id,
          companyName: compName.trim(),
          ticker: cleanedTicker,
          country: compCountry,
          exchange: compExchange,
          ipoType: compIpoType,
          sector: compSector.trim() || 'Not Disclosed',
          ipoListingDate: compIpoDate.trim() || 'Not Disclosed',
          ipoOfferPrice: parseOptionalNumber(compOfferPrice),
          currency,
          currentSharePrice: parseOptionalNumber(compCurrentPrice),
          marketCap: parseOptionalNumber(compMarketCap),
          totalOutstandingShares: parseOptionalNumber(compTotalShares),
          publicFloatShares: parseOptionalNumber(compPublicFloat),
          avgDailyVolume: parseOptionalNumber(compAvgVol),
          corporateActionFactor: Math.max(0.01, Number(compActionFactor) || 1),
          corporateActionNotes: compActionNotes.trim() || 'None reported.',
          officialIrUrl: compIrUrl.trim(),
          exchangeFilingUrl: compFilingUrl.trim(),
          dataVerifiedDate: compVerifiedDate || todayIso,
        },
        mode === 'new_company'
      );
      if (mode === 'new_company') {
        setEvCompanyId(savedId);
        setActiveTab('event');
      } else {
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save company.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const comp = companies.find((c) => c.id === evCompanyId);
    if (!comp) {
      setErrorMsg('Please select a tracked company first (or add a new company in the Company tab).');
      return;
    }
    if (!evExpiryDate) {
      setErrorMsg('An exact official lock-in expiry date (YYYY-MM-DD) is required.');
      return;
    }
    if (!evSourceDoc.trim()) {
      setErrorMsg('An official regulatory source document citation is required.');
      return;
    }

    setSaving(true);
    try {
      await saveLockinEvent(
        {
          id:
            mode === 'edit_event' && targetEvent
              ? targetEvent.id
              : sanitizeDocId(`ev_${comp.ticker}_${evExpiryDate}_${Date.now().toString(36)}`),
          companyId: comp.id,
          companyName: comp.companyName,
          ticker: comp.ticker,
          country: comp.country,
          exchange: comp.exchange,
          ipoListingDate: comp.ipoListingDate,
          lockinExpiryDate: evExpiryDate,
          originalExpiryDate: evIsAmended ? evOriginalExpiryDate : '',
          isAmended: evIsAmended,
          amendmentNote: evIsAmended ? evAmendmentNote.trim() : '',
          lockinDurationLabel: evDurationLabel.trim() || 'Disclosed Lock-in Tranche',
          investorCategory: evCategory,
          investorName: evInvestorName.trim() || 'Not Disclosed',
          sharesLocked: parseOptionalNumber(evSharesLocked),
          sharesUnlocking: parseOptionalNumber(evSharesUnlocking),
          pctOutstandingDisclosed: parseOptionalNumber(evPctOutst),
          pctFreeFloatDisclosed: parseOptionalNumber(evPctFloat),
          excludesAlreadyTradable: true,
          overlapExclusionNote: evOverlapNote.trim(),
          sourceDocument: evSourceDoc.trim(),
          sourceUrl: evSourceUrl.trim() || comp.exchangeFilingUrl,
          documentDate: evDocDate.trim() || 'Not Disclosed',
          disclosureExcerpt: evExcerpt.trim(),
          verificationStatus: evIsAmended ? 'Amended' : evVerificationStatus,
          dataVerifiedDate: evVerifiedDate || todayIso,
          historicalBehaviorNote: evHistBehavior.trim() || 'Not Disclosed',
          priceBefore30d: parseOptionalNumber(evPriceBefore30d),
          priceOnExpiry: parseOptionalNumber(evPriceOnExpiry),
          priceAfter7d: parseOptionalNumber(evPriceAfter7d),
          priceAfter30d: parseOptionalNumber(evPriceAfter30d),
          volumeBeforeAvg: parseOptionalNumber(evVolBefore),
          volumeAfterAvg: parseOptionalNumber(evVolAfter),
        },
        comp
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save lock-in filing.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full h-8 px-2.5 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26]';
  const labelClass = 'block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#DDE2E8] dark:border-[#1F2937] bg-[#F1F4F7] dark:bg-[#141B24] flex items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {mode === 'edit_event'
                ? `Verify / Amend Tranche — ${targetEvent?.ticker}`
                : mode === 'edit_company'
                  ? `Update Market Data — ${targetCompany?.ticker}`
                  : 'Manual Filing & Market Data Entry'}
            </h2>
            {(mode === 'new_event' || mode === 'new_company') && (
              <div className="flex items-center p-0.5 bg-white dark:bg-[#090C10] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937]">
                <button
                  type="button"
                  onClick={() => setActiveTab('event')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-[2px] cursor-pointer transition-colors ${
                    activeTab === 'event'
                      ? 'bg-[#F1F4F7] dark:bg-[#141B24] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Lock-in Tranche
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('company')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-[2px] cursor-pointer transition-colors ${
                    activeTab === 'company'
                      ? 'bg-[#F1F4F7] dark:bg-[#141B24] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Company Master
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {activeTab === 'company' ? (
            <form onSubmit={(e) => void handleSaveCompany(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelClass}>Company Legal Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={compName}
                    onChange={(e) => setCompName(e.target.value)}
                    placeholder="e.g., National Stock Exchange of India Ltd"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Stock Ticker *</label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={compTicker}
                    onChange={(e) => setCompTicker(e.target.value.toUpperCase())}
                    placeholder="e.g., NSE / CRWV"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Country *</label>
                  <select
                    value={compCountry}
                    onChange={(e) => {
                      const c = e.target.value as Country;
                      setCompCountry(c);
                      setCompExchange(c === 'India' ? 'NSE' : 'NASDAQ');
                      setCompIpoType(c === 'India' ? 'Mainboard' : 'Traditional IPO');
                    }}
                    className={inputClass}
                  >
                    <option value="India">India (INR)</option>
                    <option value="USA">USA (USD)</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Exchange *</label>
                  <select
                    value={compExchange}
                    onChange={(e) => setCompExchange(e.target.value as Exchange)}
                    className={inputClass}
                  >
                    {EXCHANGES.map((ex) => (
                      <option key={ex} value={ex}>
                        {ex}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>IPO Classification</label>
                  <select
                    value={compIpoType}
                    onChange={(e) => setCompIpoType(e.target.value as IpoType)}
                    className={inputClass}
                  >
                    <option value="Mainboard">Mainboard (India)</option>
                    <option value="SME">SME IPO (India)</option>
                    <option value="Traditional IPO">Traditional IPO (US)</option>
                    <option value="SPAC">SPAC</option>
                    <option value="Direct Listing">Direct Listing</option>
                    <option value="Not Disclosed">Not Disclosed</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Sector</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={compSector}
                    onChange={(e) => setCompSector(e.target.value)}
                    placeholder="e.g., Financial Services"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>IPO Listing Date (YYYY-MM-DD)</label>
                  <input
                    type="date"
                    value={compIpoDate}
                    onChange={(e) => setCompIpoDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    IPO Offer Price ({compCountry === 'India' ? 'INR' : 'USD'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={compOfferPrice}
                    onChange={(e) => setCompOfferPrice(e.target.value)}
                    placeholder="Leave blank if Not Disclosed"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#EAEFF4] dark:border-[#18202B]">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2.5">
                  Verified Market &amp; Share Capital Figures (Leave blank if undisclosed)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>
                      Current Share Price ({compCountry === 'India' ? 'INR' : 'USD'})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={compCurrentPrice}
                      onChange={(e) => setCompCurrentPrice(e.target.value)}
                      placeholder="Optional"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      Market Cap (base {compCountry === 'India' ? 'INR' : 'USD'})
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={compMarketCap}
                      onChange={(e) => setCompMarketCap(e.target.value)}
                      placeholder="e.g., 5000000000"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Total Outstanding Shares</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={compTotalShares}
                      onChange={(e) => setCompTotalShares(e.target.value)}
                      placeholder="Exact share count"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Public Free Float Shares</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={compPublicFloat}
                      onChange={(e) => setCompPublicFloat(e.target.value)}
                      placeholder="Exact float shares"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Avg Daily Trading Volume</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={compAvgVol}
                      onChange={(e) => setCompAvgVol(e.target.value)}
                      placeholder="Shares / day"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Split / Bonus Adjustment Factor</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="1000"
                      value={compActionFactor}
                      onChange={(e) => setCompActionFactor(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Official Exchange Filing URL</label>
                  <input
                    type="url"
                    maxLength={500}
                    value={compFilingUrl}
                    onChange={(e) => setCompFilingUrl(e.target.value)}
                    placeholder="https://www.sec.gov/... or nseindia.com/..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Company Investor Relations URL</label>
                  <input
                    type="url"
                    maxLength={500}
                    value={compIrUrl}
                    onChange={(e) => setCompIrUrl(e.target.value)}
                    placeholder="https://..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Corporate Actions Notes</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={compActionNotes}
                    onChange={(e) => setCompActionNotes(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Data Verified Date</label>
                  <input
                    type="date"
                    value={compVerifiedDate}
                    onChange={(e) => setCompVerifiedDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#DDE2E8] dark:border-[#1F2937]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : mode === 'new_company' ? 'Save Company & Continue' : 'Save Market Data'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSaveEvent(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelClass}>Company *</label>
                  <select
                    value={evCompanyId}
                    onChange={(e) => setEvCompanyId(e.target.value)}
                    disabled={mode === 'edit_event'}
                    required
                    className={inputClass}
                  >
                    <option value="">Select company...</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.ticker} — {c.companyName} ({c.country} / {c.exchange})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Lock-in Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={evExpiryDate}
                    onChange={(e) => setEvExpiryDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelClass}>Investor Category *</label>
                  <select
                    value={evCategory}
                    onChange={(e) => setEvCategory(e.target.value as InvestorCategory)}
                    className={inputClass}
                  >
                    {INVESTOR_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Tranche Label</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={evDurationLabel}
                    onChange={(e) => setEvDurationLabel(e.target.value)}
                    placeholder="e.g., 90-Day Anchor / 180-Day Lock-up"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Investor / Fund Name</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={evInvestorName}
                    onChange={(e) => setEvInvestorName(e.target.value)}
                    placeholder="Specific fund or Not Disclosed"
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Amendment / Extension Support */}
              <div className="p-3 rounded-sm bg-[#F6F7F9] dark:bg-[#141B24] border border-[#DDE2E8] dark:border-[#1F2937] space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={evIsAmended}
                    onChange={(e) => setEvIsAmended(e.target.checked)}
                    className="rounded-[2px] border-[#CBD5E1] accent-[#0F4C81] dark:accent-[#D99B26]"
                  />
                  Amended, Accelerated, or Extended Lock-in Agreement
                </label>
                {evIsAmended && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={labelClass}>Original Expiry Date</label>
                      <input
                        type="date"
                        value={evOriginalExpiryDate}
                        onChange={(e) => setEvOriginalExpiryDate(e.target.value)}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Amendment / Waiver Disclosure Note</label>
                      <input
                        type="text"
                        maxLength={400}
                        value={evAmendmentNote}
                        onChange={(e) => setEvAmendmentNote(e.target.value)}
                        placeholder="e.g., Form 8-K accelerated post-earnings release trigger"
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Share Quantities (Leave Blank = Not Disclosed) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelClass}>Shares Locked</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={evSharesLocked}
                    onChange={(e) => setEvSharesLocked(e.target.value)}
                    placeholder="Not Disclosed"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Shares Unlocking</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={evSharesUnlocking}
                    onChange={(e) => setEvSharesUnlocking(e.target.value)}
                    placeholder="Not Disclosed"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Disclosed % Outst.</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={evPctOutst}
                    onChange={(e) => setEvPctOutst(e.target.value)}
                    placeholder="Optional %"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Disclosed % Float</label>
                  <input
                    type="number"
                    min="0"
                    max="1000"
                    step="0.01"
                    value={evPctFloat}
                    onChange={(e) => setEvPctFloat(e.target.value)}
                    placeholder="Optional %"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              {/* Official Regulatory Source & Verification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Official Source Document *</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={evSourceDoc}
                    onChange={(e) => setEvSourceDoc(e.target.value)}
                    placeholder="SEC Form 424B4 / SEBI RHP"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Official Source URL</label>
                  <input
                    type="url"
                    maxLength={500}
                    value={evSourceUrl}
                    onChange={(e) => setEvSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Document Date</label>
                  <input
                    type="date"
                    value={evDocDate}
                    onChange={(e) => setEvDocDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Verification Status</label>
                  <select
                    value={evVerificationStatus}
                    onChange={(e) => setEvVerificationStatus(e.target.value as VerificationStatus)}
                    className={inputClass}
                  >
                    <option value="Verified">Verified</option>
                    <option value="Pending Verification">Pending Verification</option>
                    <option value="Amended">Amended</option>
                    <option value="Not Disclosed">Not Disclosed</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Data Verified Date</label>
                  <input
                    type="date"
                    value={evVerifiedDate}
                    onChange={(e) => setEvVerifiedDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Overlap / Tradable Exclusion Note</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={evOverlapNote}
                    onChange={(e) => setEvOverlapNote(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Exact Regulatory Disclosure Excerpt</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={evExcerpt}
                  onChange={(e) => setEvExcerpt(e.target.value)}
                  placeholder="Quote or summarize the exact filing clause..."
                  className="w-full p-2.5 text-xs rounded-sm bg-white dark:bg-[#090C10] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26]"
                />
              </div>

              {/* Optional Verified Historical Post-Expiry Prices & Volumes */}
              <div className="pt-3 border-t border-[#EAEFF4] dark:border-[#18202B] space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Verified Historical Price &amp; Volume Around Expiry (Optional — leave blank if unavailable)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Price 30D Before</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={evPriceBefore30d}
                      onChange={(e) => setEvPriceBefore30d(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Price on Expiry Date</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={evPriceOnExpiry}
                      onChange={(e) => setEvPriceOnExpiry(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Price 7D After</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={evPriceAfter7d}
                      onChange={(e) => setEvPriceAfter7d(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Price 30D After</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={evPriceAfter30d}
                      onChange={(e) => setEvPriceAfter30d(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Avg Volume Before</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={evVolBefore}
                      onChange={(e) => setEvVolBefore(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Avg Volume After</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={evVolAfter}
                      onChange={(e) => setEvVolAfter(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#DDE2E8] dark:border-[#1F2937]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 text-xs font-medium rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-slate-700 dark:text-slate-200 hover:bg-[#F1F4F7] dark:hover:bg-[#141B24] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving Filing...' : 'Save Lock-in Tranche'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
