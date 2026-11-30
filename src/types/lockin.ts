export type Country = 'India' | 'USA';

export type Exchange = 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE' | 'NYSE American';

export type IpoType =
  | 'Mainboard'
  | 'SME'
  | 'Traditional IPO'
  | 'SPAC'
  | 'Direct Listing'
  | 'Not Disclosed';

export type Currency = 'INR' | 'USD';

export type InvestorCategory =
  | 'Promoters'
  | 'Promoter Group'
  | 'Anchor Investors'
  | 'Venture Capital'
  | 'Private Equity'
  | 'Pre-IPO Investors'
  | 'FII'
  | 'DII'
  | 'Mutual Funds'
  | 'Founders'
  | 'Early Employees'
  | 'Institutional Investors'
  | 'Strategic Investors'
  | 'PIPE Investors'
  | 'SPAC Sponsors'
  | 'Other Restricted Shareholders';

export type VerificationStatus =
  | 'Verified'
  | 'Pending Verification'
  | 'Amended'
  | 'Not Disclosed';

export type RiskTier = 'Very Low' | 'Low' | 'Moderate' | 'High' | 'Very High';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface CompanyRecord {
  id: string;
  companyName: string;
  ticker: string;
  country: Country;
  exchange: Exchange;
  ipoType: IpoType;
  sector: string;
  ipoListingDate: string; // YYYY-MM-DD or 'Not Disclosed'
  ipoOfferPrice: number | null;
  currency: Currency;
  currentSharePrice: number | null;
  marketCap: number | null; // Base currency units (INR or USD)
  totalOutstandingShares: number | null;
  publicFloatShares: number | null;
  avgDailyVolume: number | null;
  corporateActionFactor: number; // Default 1.0 (e.g., 2.0 for 2:1 split/bonus)
  corporateActionNotes: string;
  officialIrUrl: string;
  exchangeFilingUrl: string;
  dataVerifiedDate: string; // YYYY-MM-DD
  visibility: 'public' | 'private';
  createdBy: string;
  isCurated?: boolean;
}

export interface LockinEventRecord {
  id: string;
  companyId: string;
  companyName: string;
  ticker: string;
  country: Country;
  exchange: Exchange;
  ipoListingDate: string;
  lockinExpiryDate: string; // YYYY-MM-DD
  originalExpiryDate: string; // Empty string unless amended
  isAmended: boolean;
  amendmentNote: string;
  lockinDurationLabel: string;
  investorCategory: InvestorCategory;
  investorName: string; // Explicit name or 'Not Disclosed'
  sharesLocked: number | null; // Restricted shares only; excludes already tradable shares
  sharesUnlocking: number | null; // Shares becoming eligible on lockinExpiryDate
  pctOutstandingDisclosed: number | null; // Disclosed directly in filing when total shares unavailable
  pctFreeFloatDisclosed: number | null;
  excludesAlreadyTradable: boolean;
  overlapExclusionNote: string;
  sourceDocument: string;
  sourceUrl: string;
  documentDate: string; // YYYY-MM-DD or 'Not Disclosed'
  disclosureExcerpt: string;
  verificationStatus: VerificationStatus;
  dataVerifiedDate: string;
  historicalBehaviorNote: string;
  priceBefore30d: number | null;
  priceOnExpiry: number | null;
  priceAfter7d: number | null;
  priceAfter30d: number | null;
  volumeBeforeAvg: number | null;
  volumeAfterAvg: number | null;
  visibility: 'public' | 'private';
  createdBy: string;
  isCurated?: boolean;
}

export interface RiskFactorDetail {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  status: 'Available' | 'Not Disclosed';
  explanation: string;
}

export interface EnrichedLockinEvent extends LockinEventRecord {
  company: CompanyRecord;
  daysRemainingCalendar: number;
  daysRemainingTrading: number;
  isExpired: boolean;
  isToday: boolean;
  adjustedSharesLocked: number | null;
  adjustedSharesUnlocking: number | null;
  pctOutstanding: number | null;
  pctFreeFloat: number | null;
  unlockValueNative: number | null;
  unlockValueUsd: number | null;
  daysToAbsorbVolume: number | null;
  highFloatImpact: boolean;
  riskScore: number;
  riskTier: RiskTier;
  riskDataCompleteness: number; // % of risk weight inputs available
  riskFactors: RiskFactorDetail[];
  priceChange7dPct: number | null;
  priceChange30dPct: number | null;
  volumeChangePct: number | null;
}

export type AlertType =
  | 'company'
  | 'investor'
  | 'pct_threshold'
  | 'value_threshold'
  | 'high_risk'
  | 'filing_amendment';

export interface UserAlertRule {
  id: string;
  userId: string;
  label: string;
  alertType: AlertType;
  companyId: string;
  ticker: string;
  investorFilter: string;
  countryFilter: 'Both' | Country;
  pctThreshold: number | null;
  valueThresholdUsd: number | null;
  leadDays: number[]; // subset of [30, 15, 7, 1, 0]
  notifyOnAmendment: boolean;
  active: boolean;
  isLocalOnly?: boolean;
}

export interface TriggeredAlertItem {
  id: string;
  ruleId: string;
  ruleLabel: string;
  event: EnrichedLockinEvent;
  triggerReason: string;
  severity: 'critical' | 'warning' | 'info';
}

export interface FilterState {
  country: 'Both' | Country;
  exchange: 'All' | Exchange;
  expiryPeriod: 'all' | 'today' | '7d' | '15d' | '30d' | '90d' | '180d' | 'upcoming' | 'expired';
  searchQuery: string;
  investorCategory: 'All' | InvestorCategory;
  minUnlockPct: number | '';
  marketCapTier: 'All' | 'Mega' | 'Large' | 'Mid' | 'Small' | 'Undisclosed';
  verificationFilter: 'All' | VerificationStatus;
}

export type NavView =
  | 'dashboard'
  | 'mood'
  | 'intraday'
  | 'high52w'
  | 'calendar'
  | 'pressure'
  | 'historical'
  | 'alerts'
  | 'filings'
  | 'company';

export const INVESTOR_CATEGORIES: InvestorCategory[] = [
  'Promoters',
  'Promoter Group',
  'Anchor Investors',
  'Venture Capital',
  'Private Equity',
  'Pre-IPO Investors',
  'FII',
  'DII',
  'Mutual Funds',
  'Founders',
  'Early Employees',
  'Institutional Investors',
  'Strategic Investors',
  'PIPE Investors',
  'SPAC Sponsors',
  'Other Restricted Shareholders',
];

export const EXCHANGES: Exchange[] = ['NSE', 'BSE', 'NASDAQ', 'NYSE', 'NYSE American'];
