import {
  CompanyRecord,
  Country,
  Currency,
  EnrichedLockinEvent,
  InvestorCategory,
  LockinEventRecord,
  RiskFactorDetail,
  RiskTier,
  TriggeredAlertItem,
  UserAlertRule,
} from '../types/lockin';

// Reference FX rate used ONLY for cross-market USD sorting/aggregation; native INR/USD is always preserved.
export const REFERENCE_INR_PER_USD = 84.5;

// Major market holidays (ISO YYYY-MM-DD) for trading-day vs calendar-day countdowns
const US_HOLIDAYS = new Set([
  '2025-01-01', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26',
  '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);

const INDIA_HOLIDAYS = new Set([
  '2025-01-26', '2025-02-26', '2025-03-14', '2025-03-31', '2025-04-10',
  '2025-04-14', '2025-04-18', '2025-05-01', '2025-08-15', '2025-08-27',
  '2025-10-02', '2025-10-21', '2025-11-05', '2025-12-25',
  '2026-01-26', '2026-03-04', '2026-03-20', '2026-04-03', '2026-04-14',
  '2026-05-01', '2026-08-15', '2026-10-02', '2026-11-09', '2026-12-25',
  '2027-01-26', '2027-03-22', '2027-03-26', '2027-04-14', '2027-05-01',
  '2027-08-15', '2027-10-02', '2027-10-29', '2027-12-25',
]);

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso: string): Date | null {
  if (!iso || iso === 'Not Disclosed') return null;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

export function computeCalendarDaysDiff(targetIso: string, refIso: string): number {
  const target = parseIsoDate(targetIso);
  const ref = parseIsoDate(refIso);
  if (!target || !ref) return 0;
  return Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeTradingDaysDiff(
  targetIso: string,
  refIso: string,
  country: Country
): number {
  const target = parseIsoDate(targetIso);
  const ref = parseIsoDate(refIso);
  if (!target || !ref) return 0;

  const holidays = country === 'India' ? INDIA_HOLIDAYS : US_HOLIDAYS;
  const direction = target >= ref ? 1 : -1;
  const start = direction === 1 ? new Date(ref.getTime()) : new Date(target.getTime());
  const end = direction === 1 ? new Date(target.getTime()) : new Date(ref.getTime());

  let count = 0;
  const cursor = new Date(start.getTime());
  while (cursor < end) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day === 0 || day === 6) continue;
    const iso = cursor.toISOString().slice(0, 10);
    if (holidays.has(iso)) continue;
    count += 1;
  }
  return count * direction;
}

// Investor category propensity weighting (analytical heuristic; NOT a prediction of sales)
const CATEGORY_PROPENSITY_POINTS: Record<InvestorCategory, { pts: number; rationale: string }> = {
  'Venture Capital': {
    pts: 14,
    rationale: 'VC funds typically operate on finite fund lifecycles and historically seek post-IPO liquidity tranches.',
  },
  'Private Equity': {
    pts: 13,
    rationale: 'PE sponsors frequently monetize partial stakes after lock-in expiry via block deals or secondary offerings.',
  },
  'PIPE Investors': {
    pts: 14,
    rationale: 'PIPE allocations are generally short-to-medium horizon institutional capital with high monetization propensity.',
  },
  'Anchor Investors': {
    pts: 12,
    rationale: '30-day and 90-day India anchor tranches often see partial institutional profit-booking upon unlock.',
  },
  'Pre-IPO Investors': {
    pts: 12,
    rationale: 'Pre-IPO financial investors often hold lower cost bases relative to listing prices.',
  },
  'Early Employees': {
    pts: 10,
    rationale: 'Employee RSUs/options frequently trigger tax sell-to-cover and diversification sales post-lockup.',
  },
  'SPAC Sponsors': {
    pts: 12,
    rationale: 'Sponsor promote shares carry low cost basis and historically elevated post-unlock turnover.',
  },
  FII: {
    pts: 9,
    rationale: 'Foreign institutional flows react to global mandate rebalancing and post-IPO valuation multiples.',
  },
  'Institutional Investors': {
    pts: 9,
    rationale: 'Broad institutional holders balance benchmark weightings against liquidity opportunities.',
  },
  DII: {
    pts: 8,
    rationale: 'Domestic institutional mandates typically scale exits gradually.',
  },
  'Mutual Funds': {
    pts: 7,
    rationale: 'Mutual funds rebalance selectively depending on scheme inflows and valuation discipline.',
  },
  'Other Restricted Shareholders': {
    pts: 9,
    rationale: 'Mixed non-promoter restricted holders with varied liquidity horizons.',
  },
  'Strategic Investors': {
    pts: 5,
    rationale: 'Strategic corporate investors usually hold stakes for commercial alignment rather than near-term trading.',
  },
  Founders: {
    pts: 5,
    rationale: 'Founders generally retain controlling stakes, though 10b5-1 diversification plans can occur.',
  },
  'Promoter Group': {
    pts: 4,
    rationale: 'Promoter group entities typically maintain long-term strategic control under SEBI/exchange norms.',
  },
  Promoters: {
    pts: 3,
    rationale: 'Core promoters rarely liquidate primary control holdings solely because statutory lock-in expires.',
  },
};

export function getRiskTier(score: number): RiskTier {
  if (score <= 20) return 'Very Low';
  if (score <= 40) return 'Low';
  if (score <= 60) return 'Moderate';
  if (score <= 80) return 'High';
  return 'Very High';
}

export function getMarketCapTierUsd(
  marketCap: number | null,
  currency: Currency
): 'Mega' | 'Large' | 'Mid' | 'Small' | 'Undisclosed' {
  if (marketCap == null || marketCap <= 0) return 'Undisclosed';
  const usd = currency === 'INR' ? marketCap / REFERENCE_INR_PER_USD : marketCap;
  if (usd >= 50_000_000_000) return 'Mega';
  if (usd >= 10_000_000_000) return 'Large';
  if (usd >= 2_000_000_000) return 'Mid';
  return 'Small';
}

export function enrichLockinEvent(
  event: LockinEventRecord,
  company: CompanyRecord,
  todayIso: string
): EnrichedLockinEvent {
  const factor = company.corporateActionFactor > 0 ? company.corporateActionFactor : 1;

  // Rule 12: Never invent missing quantities from assumptions.
  const adjustedSharesLocked =
    event.sharesLocked != null ? Math.round(event.sharesLocked * factor) : null;
  const adjustedSharesUnlocking =
    event.sharesUnlocking != null ? Math.round(event.sharesUnlocking * factor) : null;

  const adjustedTotalShares =
    company.totalOutstandingShares != null
      ? Math.round(company.totalOutstandingShares * factor)
      : null;
  const adjustedPublicFloat =
    company.publicFloatShares != null
      ? Math.round(company.publicFloatShares * factor)
      : null;

  // Compute % of outstanding shares ONLY from exact inputs, or fall back to explicitly disclosed filing %
  let pctOutstanding: number | null = null;
  if (adjustedSharesUnlocking != null && adjustedTotalShares != null && adjustedTotalShares > 0) {
    pctOutstanding = Number(((adjustedSharesUnlocking / adjustedTotalShares) * 100).toFixed(2));
  } else if (event.pctOutstandingDisclosed != null) {
    pctOutstanding = Number(event.pctOutstandingDisclosed.toFixed(2));
  }

  // Compute % of free float ONLY from exact inputs, or fall back to explicitly disclosed filing %
  let pctFreeFloat: number | null = null;
  if (adjustedSharesUnlocking != null && adjustedPublicFloat != null && adjustedPublicFloat > 0) {
    pctFreeFloat = Number(((adjustedSharesUnlocking / adjustedPublicFloat) * 100).toFixed(2));
  } else if (event.pctFreeFloatDisclosed != null) {
    pctFreeFloat = Number(event.pctFreeFloatDisclosed.toFixed(2));
  }

  // Compute unlock value ONLY when both sharesUnlocking and currentSharePrice are verified
  const unlockValueNative =
    adjustedSharesUnlocking != null && company.currentSharePrice != null
      ? adjustedSharesUnlocking * company.currentSharePrice
      : null;

  const unlockValueUsd =
    unlockValueNative != null
      ? company.currency === 'INR'
        ? unlockValueNative / REFERENCE_INR_PER_USD
        : unlockValueNative
      : null;

  const daysToAbsorbVolume =
    adjustedSharesUnlocking != null && company.avgDailyVolume != null && company.avgDailyVolume > 0
      ? Number((adjustedSharesUnlocking / company.avgDailyVolume).toFixed(1))
      : null;

  const daysRemainingCalendar = computeCalendarDaysDiff(event.lockinExpiryDate, todayIso);
  const daysRemainingTrading = computeTradingDaysDiff(
    event.lockinExpiryDate,
    todayIso,
    event.country
  );
  const isExpired = daysRemainingCalendar < 0;
  const isToday = daysRemainingCalendar === 0;

  // --- Proprietary Unlock Risk Score (0-100) ---
  const riskFactors: RiskFactorDetail[] = [];
  let earnedPoints = 0;
  let availableWeight = 0;

  // 1. Unlock % of Total Outstanding Shares (max 25 pts)
  if (pctOutstanding != null) {
    availableWeight += 25;
    let pts = 2;
    if (pctOutstanding >= 50) pts = 25;
    else if (pctOutstanding >= 25) pts = 21;
    else if (pctOutstanding >= 10) pts = 16;
    else if (pctOutstanding >= 5) pts = 11;
    else if (pctOutstanding >= 2) pts = 6;
    earnedPoints += pts;
    riskFactors.push({
      key: 'pctOutstanding',
      label: '% of Total Outstanding Shares',
      points: pts,
      maxPoints: 25,
      status: 'Available',
      explanation: `${pctOutstanding.toFixed(2)}% of total equity becomes eligible for sale.`,
    });
  } else {
    riskFactors.push({
      key: 'pctOutstanding',
      label: '% of Total Outstanding Shares',
      points: 0,
      maxPoints: 25,
      status: 'Not Disclosed',
      explanation: 'Total outstanding share ratio not disclosed in current filing record.',
    });
  }

  // 2. Unlock % of Public Free Float (max 25 pts)
  if (pctFreeFloat != null) {
    availableWeight += 25;
    let pts = 3;
    if (pctFreeFloat >= 100) pts = 25;
    else if (pctFreeFloat >= 50) pts = 22;
    else if (pctFreeFloat >= 25) pts = 17;
    else if (pctFreeFloat >= 10) pts = 12;
    else if (pctFreeFloat >= 5) pts = 7;
    earnedPoints += pts;
    riskFactors.push({
      key: 'pctFreeFloat',
      label: '% of Public Free Float',
      points: pts,
      maxPoints: 25,
      status: 'Available',
      explanation: `Eligible shares equal ${pctFreeFloat.toFixed(1)}% of existing tradable public float.`,
    });
  } else {
    riskFactors.push({
      key: 'pctFreeFloat',
      label: '% of Public Free Float',
      points: 0,
      maxPoints: 25,
      status: 'Not Disclosed',
      explanation: 'Verified public float figure not disclosed; excluded from numerator.',
    });
  }

  // 3. Unlock Value Relative to Market Cap (max 15 pts)
  if (unlockValueNative != null && company.marketCap != null && company.marketCap > 0) {
    availableWeight += 15;
    const ratioPct = (unlockValueNative / company.marketCap) * 100;
    let pts = 2;
    if (ratioPct >= 30) pts = 15;
    else if (ratioPct >= 15) pts = 12;
    else if (ratioPct >= 7) pts = 9;
    else if (ratioPct >= 3) pts = 5;
    earnedPoints += pts;
    riskFactors.push({
      key: 'valueToMcap',
      label: 'Unlock Value / Market Cap',
      points: pts,
      maxPoints: 15,
      status: 'Available',
      explanation: `Unlock value represents ${ratioPct.toFixed(1)}% of latest verified market capitalization.`,
    });
  } else {
    riskFactors.push({
      key: 'valueToMcap',
      label: 'Unlock Value / Market Cap',
      points: 0,
      maxPoints: 15,
      status: 'Not Disclosed',
      explanation: 'Current share price or market capitalization not yet verified.',
    });
  }

  // 4. Absolute Share Scale (max 10 pts)
  if (adjustedSharesUnlocking != null) {
    availableWeight += 10;
    let pts = 2;
    if (adjustedSharesUnlocking >= 500_000_000) pts = 10;
    else if (adjustedSharesUnlocking >= 100_000_000) pts = 8;
    else if (adjustedSharesUnlocking >= 25_000_000) pts = 6;
    else if (adjustedSharesUnlocking >= 5_000_000) pts = 4;
    earnedPoints += pts;
    riskFactors.push({
      key: 'shareScale',
      label: 'Absolute Share Quantity',
      points: pts,
      maxPoints: 10,
      status: 'Available',
      explanation: `${formatShareCount(adjustedSharesUnlocking)} restricted shares releasing in this tranche.`,
    });
  } else {
    riskFactors.push({
      key: 'shareScale',
      label: 'Absolute Share Quantity',
      points: 0,
      maxPoints: 10,
      status: 'Not Disclosed',
      explanation: 'Exact share count for this tranche is not disclosed in the filing summary.',
    });
  }

  // 5. Investor Category Selling Propensity (max 15 pts)
  const catInfo = CATEGORY_PROPENSITY_POINTS[event.investorCategory];
  availableWeight += 15;
  earnedPoints += catInfo.pts;
  riskFactors.push({
    key: 'investorCategory',
    label: `Investor Category (${event.investorCategory})`,
    points: catInfo.pts,
    maxPoints: 15,
    status: 'Available',
    explanation: catInfo.rationale,
  });

  // 6. Trading Liquidity / Days to Absorb Volume (max 10 pts)
  if (daysToAbsorbVolume != null) {
    availableWeight += 10;
    let pts = 2;
    if (daysToAbsorbVolume >= 40) pts = 10;
    else if (daysToAbsorbVolume >= 20) pts = 8;
    else if (daysToAbsorbVolume >= 10) pts = 6;
    else if (daysToAbsorbVolume >= 3) pts = 4;
    earnedPoints += pts;
    riskFactors.push({
      key: 'liquidity',
      label: 'Liquidity Absorption Overhang',
      points: pts,
      maxPoints: 10,
      status: 'Available',
      explanation: `Unlocking block equals ${daysToAbsorbVolume.toFixed(1)}x average daily trading volume.`,
    });
  } else {
    riskFactors.push({
      key: 'liquidity',
      label: 'Liquidity Absorption Overhang',
      points: 0,
      maxPoints: 10,
      status: 'Not Disclosed',
      explanation: 'Average daily volume not yet verified; liquidity factor omitted from normalization.',
    });
  }

  // Normalize score across available disclosed factor weights so missing market data doesn't artificially suppress risk
  const riskScore =
    availableWeight > 0 ? Math.min(100, Math.round((earnedPoints / availableWeight) * 100)) : 0;

  const highFloatImpact =
    (pctFreeFloat != null && pctFreeFloat >= 15) ||
    (pctOutstanding != null && pctOutstanding >= 15);

  const priceChange7dPct =
    event.priceOnExpiry != null && event.priceOnExpiry > 0 && event.priceAfter7d != null
      ? Number((((event.priceAfter7d - event.priceOnExpiry) / event.priceOnExpiry) * 100).toFixed(2))
      : null;

  const priceChange30dPct =
    event.priceOnExpiry != null && event.priceOnExpiry > 0 && event.priceAfter30d != null
      ? Number(
          (((event.priceAfter30d - event.priceOnExpiry) / event.priceOnExpiry) * 100).toFixed(2)
        )
      : null;

  const volumeChangePct =
    event.volumeBeforeAvg != null && event.volumeBeforeAvg > 0 && event.volumeAfterAvg != null
      ? Number(
          (((event.volumeAfterAvg - event.volumeBeforeAvg) / event.volumeBeforeAvg) * 100).toFixed(
            1
          )
        )
      : null;

  return {
    ...event,
    company,
    daysRemainingCalendar,
    daysRemainingTrading,
    isExpired,
    isToday,
    adjustedSharesLocked,
    adjustedSharesUnlocking,
    pctOutstanding,
    pctFreeFloat,
    unlockValueNative,
    unlockValueUsd,
    daysToAbsorbVolume,
    highFloatImpact,
    riskScore,
    riskTier: getRiskTier(riskScore),
    riskDataCompleteness: availableWeight,
    riskFactors,
    priceChange7dPct,
    priceChange30dPct,
    volumeChangePct,
  };
}

export function evaluateAlerts(
  rules: UserAlertRule[],
  events: EnrichedLockinEvent[]
): TriggeredAlertItem[] {
  const triggered: TriggeredAlertItem[] = [];

  for (const rule of rules) {
    if (!rule.active) continue;

    for (const ev of events) {
      if (rule.countryFilter !== 'Both' && ev.country !== rule.countryFilter) continue;

      // Match rule criteria
      let matches = false;
      if (rule.alertType === 'company') {
        matches =
          (rule.companyId !== '' && ev.companyId === rule.companyId) ||
          (rule.ticker !== '' && ev.ticker.toUpperCase() === rule.ticker.toUpperCase());
      } else if (rule.alertType === 'investor') {
        const q = rule.investorFilter.trim().toLowerCase();
        matches =
          q.length > 0 &&
          (ev.investorName.toLowerCase().includes(q) ||
            ev.investorCategory.toLowerCase().includes(q));
      } else if (rule.alertType === 'pct_threshold') {
        const threshold = rule.pctThreshold ?? 10;
        matches =
          (ev.pctOutstanding != null && ev.pctOutstanding >= threshold) ||
          (ev.pctFreeFloat != null && ev.pctFreeFloat >= threshold);
      } else if (rule.alertType === 'value_threshold') {
        const threshold = rule.valueThresholdUsd ?? 100_000_000;
        matches = ev.unlockValueUsd != null && ev.unlockValueUsd >= threshold;
      } else if (rule.alertType === 'high_risk') {
        matches = ev.riskScore >= 61;
      } else if (rule.alertType === 'filing_amendment') {
        matches = ev.isAmended;
      }

      if (!matches) continue;

      // Check amendment notification
      if (rule.notifyOnAmendment && ev.isAmended) {
        triggered.push({
          id: `${rule.id}_${ev.id}_amend`,
          ruleId: rule.id,
          ruleLabel: rule.label,
          event: ev,
          triggerReason: `Amended filing: expiry revised from ${ev.originalExpiryDate || 'prior schedule'} to ${ev.lockinExpiryDate}`,
          severity: 'warning',
        });
      }

      // Check countdown lead windows (30d, 15d, 7d, 1d, 0d) for upcoming/today events
      if (ev.daysRemainingCalendar >= 0) {
        const sortedLeads = [...rule.leadDays].sort((a, b) => a - b);
        const matchedLead = sortedLeads.find((d) => ev.daysRemainingCalendar <= d);
        if (matchedLead !== undefined) {
          const reason =
            ev.daysRemainingCalendar === 0
              ? 'Lock-in expires TODAY'
              : `Within ${matchedLead}-day window (${ev.daysRemainingCalendar} calendar / ${ev.daysRemainingTrading} trading days remaining)`;
          triggered.push({
            id: `${rule.id}_${ev.id}_lead`,
            ruleId: rule.id,
            ruleLabel: rule.label,
            event: ev,
            triggerReason: reason,
            severity:
              ev.daysRemainingCalendar <= 1
                ? 'critical'
                : ev.daysRemainingCalendar <= 7
                  ? 'warning'
                  : 'info',
          });
        }
      }
    }
  }

  return triggered.sort(
    (a, b) => a.event.daysRemainingCalendar - b.event.daysRemainingCalendar
  );
}

// --- Formatting Helpers ---

export function formatShareCount(val: number | null): string {
  if (val == null) return 'Not Disclosed';
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return val.toLocaleString('en-US');
}

export function formatShareCountIndiaOrUs(val: number | null, country: Country): string {
  if (val == null) return 'Not Disclosed';
  if (country === 'India') {
    if (val >= 10_000_000) return `${(val / 10_000_000).toFixed(2)} Cr`;
    if (val >= 100_000) return `${(val / 100_000).toFixed(2)} L`;
    return val.toLocaleString('en-IN');
  }
  return formatShareCount(val);
}

export function formatCurrencyAmount(val: number | null, currency: Currency): string {
  if (val == null) return 'Not Disclosed';
  if (currency === 'INR') {
    const crores = val / 10_000_000;
    if (crores >= 1) {
      return `₹${crores.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
    }
    return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  }
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  return `$${val.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function formatSharePrice(val: number | null, currency: Currency): string {
  if (val == null) return 'Not Disclosed';
  const symbol = currency === 'INR' ? '₹' : '$';
  return `${symbol}${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPct(val: number | null): string {
  if (val == null) return 'Not Disclosed';
  return `${val.toFixed(2)}%`;
}

export function formatDateShort(iso: string): string {
  if (!iso || iso === 'Not Disclosed') return 'Not Disclosed';
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getRiskColorClasses(tier: RiskTier): {
  text: string;
  bar: string;
  calendarBg: string;
} {
  switch (tier) {
    case 'Very High':
    case 'High':
      return {
        text: 'text-red-700 dark:text-red-400',
        bar: 'bg-red-600 dark:bg-red-500',
        calendarBg: 'bg-red-600/12 text-red-700 dark:bg-red-500/20 dark:text-red-300 border-red-600/25 dark:border-red-500/30',
      };
    case 'Moderate':
      return {
        text: 'text-amber-700 dark:text-amber-400',
        bar: 'bg-amber-500 dark:bg-amber-400',
        calendarBg: 'bg-amber-500/12 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border-amber-500/30',
      };
    case 'Low':
    case 'Very Low':
      return {
        text: 'text-emerald-700 dark:text-emerald-400',
        bar: 'bg-emerald-600 dark:bg-emerald-500',
        calendarBg: 'bg-emerald-600/12 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-600/25',
      };
  }
}
