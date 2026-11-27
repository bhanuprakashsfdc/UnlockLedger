import * as XLSX from 'xlsx';
import { CompanyRecord, EnrichedLockinEvent } from '../types/lockin';
import {
  formatCurrencyAmount,
  formatPct,
  formatShareCountIndiaOrUs,
  formatSharePrice,
} from './analytics';

function buildExportRows(events: EnrichedLockinEvent[]) {
  return events.map((e) => ({
    Country: e.country,
    Exchange: e.exchange,
    'Company Name': e.companyName,
    Ticker: e.ticker,
    'IPO Listing Date': e.ipoListingDate,
    'Lock-in Expiry Date': e.lockinExpiryDate,
    'Amended / Original Date': e.isAmended
      ? `Amended (was ${e.originalExpiryDate || 'N/A'})`
      : 'Original',
    'Status': e.isExpired ? 'Expired' : e.isToday ? 'Expires Today' : 'Upcoming',
    'Calendar Days Remaining': e.daysRemainingCalendar,
    'Trading Days Remaining': e.daysRemainingTrading,
    'Tranche Label': e.lockinDurationLabel,
    'Investor Category': e.investorCategory,
    'Investor Name': e.investorName,
    'Shares Locked (Adjusted)': e.adjustedSharesLocked ?? 'Not Disclosed',
    'Shares Unlocking (Adjusted)': e.adjustedSharesUnlocking ?? 'Not Disclosed',
    'Shares Unlocking (Display)': formatShareCountIndiaOrUs(e.adjustedSharesUnlocking, e.country),
    '% of Outstanding Shares': formatPct(e.pctOutstanding),
    '% of Free Float': formatPct(e.pctFreeFloat),
    'Market Cap': formatCurrencyAmount(e.company.marketCap, e.company.currency),
    'Current Share Price': formatSharePrice(e.company.currentSharePrice, e.company.currency),
    'Unlock Value': formatCurrencyAmount(e.unlockValueNative, e.company.currency),
    'Unlock Risk Score (0-100)': e.riskScore,
    'Risk Tier (Analytical Only)': e.riskTier,
    'Source Document': e.sourceDocument,
    'Source URL': e.sourceUrl,
    'Document Date': e.documentDate,
    'Verification Status': e.verificationStatus,
    'Data Verified Date': e.dataVerifiedDate,
  }));
}

export function exportEventsToCsv(events: EnrichedLockinEvent[], filename = 'unlockledger-lockins.csv') {
  const rows = buildExportRows(events);
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => headers.map((h) => escapeCell((r as Record<string, unknown>)[h])).join(',')),
  ];

  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportEventsToExcel(
  events: EnrichedLockinEvent[],
  companies: CompanyRecord[],
  filename = 'unlockledger-lockins.xlsx'
) {
  const workbook = XLSX.utils.book_new();

  const eventRows = buildExportRows(events);
  const eventsSheet = XLSX.utils.json_to_sheet(eventRows);
  XLSX.utils.book_append_sheet(workbook, eventsSheet, 'Lock-in Tracker');

  const companyRows = companies.map((c) => ({
    Country: c.country,
    Exchange: c.exchange,
    'Company Name': c.companyName,
    Ticker: c.ticker,
    'IPO Type': c.ipoType,
    Sector: c.sector,
    'IPO Listing Date': c.ipoListingDate,
    Currency: c.currency,
    'IPO Offer Price': c.ipoOfferPrice ?? 'Not Disclosed',
    'Current Share Price': c.currentSharePrice ?? 'Not Disclosed',
    'Market Cap': c.marketCap ?? 'Not Disclosed',
    'Total Outstanding Shares': c.totalOutstandingShares ?? 'Not Disclosed',
    'Public Float Shares': c.publicFloatShares ?? 'Not Disclosed',
    'Corporate Action Factor': c.corporateActionFactor,
    'Official Filing Portal': c.exchangeFilingUrl,
    'Data Verified Date': c.dataVerifiedDate,
  }));
  const companySheet = XLSX.utils.json_to_sheet(companyRows);
  XLSX.utils.book_append_sheet(workbook, companySheet, 'Tracked Companies');

  const disclaimerRows = [
    {
      Section: 'Analytical Disclaimer',
      Notes:
        'Lock-in expiry makes restricted shares eligible for sale; it does not establish that shares will be or have been sold. Unlock Risk Scores (0-100) are analytical indicators, not investment advice.',
    },
    {
      Section: 'Data Integrity Policy',
      Notes:
        'Missing quantities or unverified market prices are explicitly labeled "Not Disclosed" rather than estimated from assumptions. Verify all dates directly against SEBI/NSE/BSE and SEC EDGAR primary filings.',
    },
  ];
  const notesSheet = XLSX.utils.json_to_sheet(disclaimerRows);
  XLSX.utils.book_append_sheet(workbook, notesSheet, 'Methodology & Disclaimer');

  XLSX.writeFile(workbook, filename);
}
