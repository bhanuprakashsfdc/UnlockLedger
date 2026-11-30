import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  ExternalLink,
  Layers,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AssetMoodData,
  AssetMoodId,
  fetchGlobalMarketMood,
  GlobalMarketMoodResponse,
  HistoricalMoodPoint,
  SentimentLabel,
} from '../lib/liveApi';
import {
  getSentimentColorHex,
  getSentimentTextClass,
  SentimentGauge,
} from './SentimentGauge';

type TimeframeKey = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y';
type SeriesKey = 'global' | AssetMoodId;
type AutoRefreshMs = 0 | 60000 | 300000 | 900000;

const STORAGE_CACHE_KEY = 'unlockledger_global_mood_cache_v1';
const STORAGE_PREFS_KEY = 'unlockledger_global_mood_prefs_v1';

interface StoredMoodPrefs {
  timeframe: TimeframeKey;
  selectedSeries: SeriesKey[];
  autoRefreshMs: AutoRefreshMs;
  selectedAssetId: AssetMoodId;
}

const DEFAULT_PREFS: StoredMoodPrefs = {
  timeframe: '3M',
  selectedSeries: ['global', 'us', 'india', 'crypto'],
  autoRefreshMs: 300000,
  selectedAssetId: 'us',
};

const SERIES_META: Record<SeriesKey, { label: string; color: string }> = {
  global: { label: 'Global Mood', color: '#0F4C81' },
  us: { label: 'US Equities', color: '#2563EB' },
  india: { label: 'India Equities', color: '#EA580C' },
  gold: { label: 'Gold', color: '#CA8A04' },
  silver: { label: 'Silver', color: '#64748B' },
  crypto: { label: 'Crypto', color: '#7C3AED' },
};

const TIMEFRAMES: { key: TimeframeKey; label: string; days: number }[] = [
  { key: '1D', label: '1D', days: 5 },
  { key: '1W', label: '1W', days: 8 },
  { key: '1M', label: '1M', days: 31 },
  { key: '3M', label: '3M', days: 92 },
  { key: '6M', label: '6M', days: 185 },
  { key: '1Y', label: '1Y', days: 366 },
];

const REFRESH_OPTIONS: { value: AutoRefreshMs; label: string }[] = [
  { value: 0, label: 'Auto-refresh: Manual' },
  { value: 60000, label: 'Auto-refresh: 1m' },
  { value: 300000, label: 'Auto-refresh: 5m' },
  { value: 900000, label: 'Auto-refresh: 15m' },
];

function loadPrefs(): StoredMoodPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredMoodPrefs>;
    const validTimeframe = TIMEFRAMES.some((t) => t.key === parsed.timeframe)
      ? (parsed.timeframe as TimeframeKey)
      : DEFAULT_PREFS.timeframe;
    const validSeries =
      Array.isArray(parsed.selectedSeries) && parsed.selectedSeries.length > 0
        ? (parsed.selectedSeries.filter((s) => s in SERIES_META) as SeriesKey[])
        : DEFAULT_PREFS.selectedSeries;
    const validRefresh = REFRESH_OPTIONS.some((r) => r.value === parsed.autoRefreshMs)
      ? (parsed.autoRefreshMs as AutoRefreshMs)
      : DEFAULT_PREFS.autoRefreshMs;
    const validAsset: AssetMoodId =
      parsed.selectedAssetId &&
      (['us', 'india', 'gold', 'silver', 'crypto'] as AssetMoodId[]).includes(
        parsed.selectedAssetId
      )
        ? parsed.selectedAssetId
        : DEFAULT_PREFS.selectedAssetId;
    return {
      timeframe: validTimeframe,
      selectedSeries: validSeries.length > 0 ? validSeries : DEFAULT_PREFS.selectedSeries,
      autoRefreshMs: validRefresh,
      selectedAssetId: validAsset,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function loadCachedMood(): GlobalMarketMoodResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GlobalMarketMoodResponse;
    if (!parsed || !Array.isArray(parsed.assets) || parsed.assets.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function classifyScore(score: number): SentimentLabel {
  if (score <= 20) return 'Extreme Fear';
  if (score <= 40) return 'Fear';
  if (score <= 59) return 'Neutral';
  if (score <= 79) return 'Greed';
  return 'Extreme Greed';
}

function formatDateAxis(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m < 0 || m > 11 || Number.isNaN(d)) return isoDate;
  return `${months[m]} ${d}`;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatNewsDate(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function indicatorSignalClass(signal: 'positive' | 'negative' | 'neutral'): string {
  if (signal === 'positive') return 'text-emerald-700 dark:text-emerald-400';
  if (signal === 'negative') return 'text-red-700 dark:text-red-400';
  return 'text-slate-700 dark:text-slate-200';
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number | null;
    color?: string;
    name?: string;
  }>;
  label?: string;
}

function HistoricalTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm px-3 py-2 shadow-md text-xs space-y-1.5">
      <div className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 border-b border-[#EAEFF4] dark:border-[#18202B] pb-1">
        {label}
      </div>
      <div className="space-y-1">
        {payload.map((entry) => {
          const val = typeof entry.value === 'number' ? entry.value : null;
          if (val == null) return null;
          const lbl = classifyScore(val);
          return (
            <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-[1px] shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {val} <span className={`font-sans text-[10px] font-medium ${getSentimentTextClass(lbl)}`}>({lbl})</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GlobalMarketMoodView() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [data, setData] = useState<GlobalMarketMoodResponse | null>(() => loadCachedMood());
  const [loading, setLoading] = useState<boolean>(() => !loadCachedMood());
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isFallbackCache, setIsFallbackCache] = useState<boolean>(false);

  const [timeframe, setTimeframe] = useState<TimeframeKey>(initialPrefs.timeframe);
  const [selectedSeries, setSelectedSeries] = useState<SeriesKey[]>(initialPrefs.selectedSeries);
  const [autoRefreshMs, setAutoRefreshMs] = useState<AutoRefreshMs>(initialPrefs.autoRefreshMs);
  const [selectedAssetId, setSelectedAssetId] = useState<AssetMoodId>(initialPrefs.selectedAssetId);
  const [showDeployNotes, setShowDeployNotes] = useState<boolean>(false);

  const intelSectionRef = useRef<HTMLElement | null>(null);

  // Persist user preferences cleanly
  useEffect(() => {
    try {
      const next: StoredMoodPrefs = {
        timeframe,
        selectedSeries,
        autoRefreshMs,
        selectedAssetId,
      };
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, [timeframe, selectedSeries, autoRefreshMs, selectedAssetId]);

  const loadLiveMood = useCallback(async (force = false) => {
    setError(null);
    setRefreshing(true);
    try {
      const fresh = await fetchGlobalMarketMood(force);
      setData(fresh);
      setIsFallbackCache(false);
      try {
        localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(fresh));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach live sentiment feeds.';
      setError(message);
      setData((prev) => {
        if (prev) setIsFallbackCache(true);
        return prev;
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Fetch live data on initial mount
  useEffect(() => {
    void loadLiveMood(false);
  }, [loadLiveMood]);

  // Configurable auto-refresh timer
  useEffect(() => {
    if (!autoRefreshMs) return;
    const id = window.setInterval(() => {
      void loadLiveMood(true);
    }, autoRefreshMs);
    return () => window.clearInterval(id);
  }, [autoRefreshMs, loadLiveMood]);

  const selectedAsset: AssetMoodData | null = useMemo(() => {
    if (!data || data.assets.length === 0) return null;
    return data.assets.find((a) => a.id === selectedAssetId) || data.assets[0];
  }, [data, selectedAssetId]);

  const chartData: HistoricalMoodPoint[] = useMemo(() => {
    if (!data || !data.history.length) return [];
    const tf = TIMEFRAMES.find((t) => t.key === timeframe) || TIMEFRAMES[3];
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - tf.days);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    const sliced = data.history.filter((pt) => pt.date >= cutoffIso);
    if (timeframe === '1D') {
      return data.history.slice(-Math.min(5, data.history.length));
    }
    return sliced.length >= 2 ? sliced : data.history.slice(-Math.min(14, data.history.length));
  }, [data, timeframe]);

  const toggleSeries = (key: SeriesKey) => {
    setSelectedSeries((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev; // keep at least 1 active series
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleSelectAsset = (id: AssetMoodId, scrollToIntel = false) => {
    setSelectedAssetId(id);
    if (scrollToIntel && intelSectionRef.current) {
      intelSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-6">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <RefreshCw className="w-4 h-4 animate-spin text-[#0F4C81] dark:text-[#E5AA38]" />
            <span>Loading live global sentiment gauges across US Equities, India Equities, Gold, Silver &amp; Crypto...</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Fetching official CNN Fear &amp; Greed, Alternative.me Crypto Fear &amp; Greed, live exchange breadth, and 1-year historical trajectories.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="h-72 bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-4 animate-pulse"
            >
              <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-800 rounded-sm" />
              <div className="mt-8 mx-auto h-28 w-44 bg-slate-100 dark:bg-slate-800/60 rounded-t-full" />
              <div className="mt-6 h-4 w-20 mx-auto bg-slate-200 dark:bg-slate-800 rounded-sm" />
              <div className="mt-6 h-8 w-full bg-slate-100 dark:bg-slate-800/60 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white dark:bg-[#0F141B] border border-red-300 dark:border-red-900/70 rounded-sm p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400">
          <AlertTriangle className="w-4 h-4" />
          <span>Unable to load live Global Market Mood data</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {error || 'Upstream market sentiment providers did not respond. No fabricated sample data is shown.'}
        </p>
        <button
          type="button"
          onClick={() => void loadLiveMood(true)}
          className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry Live Fetch
        </button>
      </div>
    );
  }

  const globalHex = getSentimentColorHex(data.global.score);

  return (
    <div className="space-y-5">
      {/* Stale / Upstream Warning Banner (only shown if cached fallback or partial stale) */}
      {(error || isFallbackCache || data.freshness === 'Partial Stale') && (
        <div className="bg-white dark:bg-[#0F141B] border border-amber-400 dark:border-amber-700/80 rounded-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isFallbackCache
                ? `Live refresh failed (${error || 'network issue'}). Showing last verified reading from ${formatTimestamp(data.fetchedAt)} — marked Stale.`
                : 'One or more upstream providers returned a delayed reading; affected assets are clearly marked Stale with their last verified timestamp.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadLiveMood(true)}
            className="font-semibold text-[#0F4C81] dark:text-[#E5AA38] hover:underline cursor-pointer"
          >
            Retry Live Sync
          </button>
        </div>
      )}

      {/* SECTION 1: Overall Global Market Mood Hero Banner */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm">
        <div className="px-4 lg:px-5 py-3.5 border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Global Market Mood — Live 5-Asset Sentiment Gauge
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {data.global.summaryHeadline}
            </p>
          </div>

          {/* Controls: Auto-Refresh Interval + Manual Refresh */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="sr-only" htmlFor="mood-refresh-select">
              Auto-refresh interval
            </label>
            <select
              id="mood-refresh-select"
              value={autoRefreshMs}
              onChange={(e) => setAutoRefreshMs(Number(e.target.value) as AutoRefreshMs)}
              className="h-8 px-2.5 text-xs rounded-sm bg-[#F6F7F9] dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#0F4C81] dark:focus:border-[#D99B26] cursor-pointer"
            >
              {REFRESH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadLiveMood(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-sm bg-[#0F4C81] dark:bg-[#D99B26] text-white dark:text-[#090C10] hover:bg-[#0B3A63] dark:hover:bg-[#E5AA38] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh Mood'}</span>
            </button>
          </div>
        </div>

        {/* Central Global Composite Score & Summary Metrics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#EAEFF4] dark:divide-[#18202B]">
          {/* Composite Global Score */}
          <div className="lg:col-span-4 p-4 lg:p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Overall Global Market Mood
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono tabular-nums text-4xl font-bold text-slate-900 dark:text-slate-100">
                  {data.global.score}
                </span>
                <span className="font-mono text-xs text-slate-400">/ 100</span>
                <span className={`text-sm font-bold ${getSentimentTextClass(data.global.label)}`}>
                  {data.global.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                {data.global.scoreChange7d != null && (
                  <span className="inline-flex items-center gap-0.5 font-mono tabular-nums font-medium">
                    {data.global.scoreChange7d > 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : data.global.scoreChange7d < 0 ? (
                      <ArrowDownRight className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                    ) : null}
                    {data.global.scoreChange7d > 0 ? '+' : ''}
                    {data.global.scoreChange7d} pts vs 7D ago
                  </span>
                )}
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatTimestamp(data.fetchedAt)}
                </span>
              </div>
            </div>

            {/* Compact Linear Meter Visual */}
            <div className="w-24 shrink-0 space-y-1">
              <div className="h-2.5 w-full rounded-[2px] bg-[#EAEFF4] dark:bg-[#18202B] overflow-hidden">
                <div
                  className="h-full transition-all duration-700"
                  style={{ width: `${data.global.score}%`, backgroundColor: globalHex }}
                />
              </div>
              <div className="flex justify-between font-mono text-[9px] text-slate-400">
                <span>0</span>
                <span>50</span>
                <span>100</span>
              </div>
            </div>
          </div>

          {/* Fear / Neutral / Greed Asset Counts */}
          <div className="lg:col-span-4 p-4 lg:p-5 grid grid-cols-3 gap-3 items-center">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                In Fear
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-red-700 dark:text-red-400">
                {data.global.fearCount}
                <span className="text-xs font-normal text-slate-400"> / 5</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Score 0–40</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Neutral
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-700 dark:text-slate-200">
                {data.global.neutralCount}
                <span className="text-xs font-normal text-slate-400"> / 5</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Score 41–59</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                In Greed
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {data.global.greedCount}
                <span className="text-xs font-normal text-slate-400"> / 5</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Score 60–100</div>
            </div>
          </div>

          {/* Best-Performing & Most Fearful Extremes */}
          <div className="lg:col-span-4 p-4 lg:p-5 grid grid-cols-2 gap-4 items-center">
            <button
              type="button"
              onClick={() => handleSelectAsset(data.global.bestAsset.id, true)}
              className="text-left group cursor-pointer"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Strongest Sentiment
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#0F4C81] dark:group-hover:text-[#E5AA38] truncate">
                {data.global.bestAsset.name}
              </div>
              <div className={`font-mono tabular-nums text-xs font-semibold ${getSentimentTextClass(data.global.bestAsset.label)}`}>
                {data.global.bestAsset.score}/100 · {data.global.bestAsset.label}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectAsset(data.global.mostFearfulAsset.id, true)}
              className="text-left group cursor-pointer"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Most Fearful Asset
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#0F4C81] dark:group-hover:text-[#E5AA38] truncate">
                {data.global.mostFearfulAsset.name}
              </div>
              <div className={`font-mono tabular-nums text-xs font-semibold ${getSentimentTextClass(data.global.mostFearfulAsset.label)}`}>
                {data.global.mostFearfulAsset.score}/100 · {data.global.mostFearfulAsset.label}
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 2: 5 Prominent Semicircular Sentiment Gauges */}
      <section aria-label="Asset Class Sentiment Gauges" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Click any gauge to inspect drivers, support/resistance levels, and live news below.</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px]">
            <span className="text-red-700 dark:text-red-400">0–20 Extreme Fear</span>
            <span>·</span>
            <span className="text-orange-700 dark:text-orange-400">21–40 Fear</span>
            <span>·</span>
            <span className="text-slate-600 dark:text-slate-300">41–59 Neutral</span>
            <span>·</span>
            <span className="text-lime-700 dark:text-lime-400">60–79 Greed</span>
            <span>·</span>
            <span className="text-emerald-700 dark:text-emerald-400">80–100 Extreme Greed</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
          {data.assets.map((asset) => (
            <SentimentGauge
              key={asset.id}
              asset={asset}
              isSelected={selectedAsset?.id === asset.id}
              onSelect={(id) => handleSelectAsset(id, false)}
            />
          ))}
        </div>
      </section>

      {/* SECTION 3: Historical Sentiment & Multi-Asset Comparison Chart */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm">
        <div className="px-4 lg:px-5 py-3.5 border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Historical Sentiment &amp; Cross-Asset Comparison
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Toggle two or more asset classes to compare sentiment divergence across 1D to 1Y windows.
            </p>
          </div>

          {/* Timeframe Selector */}
          <div className="flex items-center p-0.5 bg-[#F1F4F7] dark:bg-[#141B24] rounded-sm border border-[#DDE2E8] dark:border-[#1F2937] text-[11px]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.key}
                type="button"
                onClick={() => setTimeframe(tf.key)}
                className={`px-2.5 py-1 rounded-[2px] font-mono cursor-pointer transition-colors ${
                  timeframe === tf.key
                    ? 'bg-white dark:bg-[#0F141B] text-[#0F4C81] dark:text-[#E5AA38] font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Multi-Asset Toggle Controls */}
        <div className="px-4 lg:px-5 py-2.5 bg-[#F6F7F9] dark:bg-[#0C1016] border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(SERIES_META) as SeriesKey[]).map((key) => {
              const active = selectedSeries.includes(key);
              const meta = SERIES_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleSeries(key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-sm border transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#0F141B] border-slate-400 dark:border-slate-500 text-slate-900 dark:text-slate-100 font-semibold'
                      : 'bg-transparent border-[#DDE2E8] dark:border-[#1F2937] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span
                    className="w-2.5 h-0.5 shrink-0"
                    style={{ backgroundColor: meta.color, opacity: active ? 1 : 0.4 }}
                  />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {timeframe === '1D'
              ? `Recent ${chartData.length} daily sessions`
              : `${chartData.length} daily observations`}
          </span>
        </div>

        {/* Recharts LineChart */}
        <div className="p-4 lg:p-5">
          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="2 3" stroke="#94A3B8" strokeOpacity={0.22} />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatDateAxis}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  minTickGap={28}
                  axisLine={{ stroke: '#94A3B8', strokeOpacity: 0.35 }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 20, 40, 60, 80, 100]}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  axisLine={{ stroke: '#94A3B8', strokeOpacity: 0.35 }}
                  tickLine={false}
                />
                <Tooltip content={<HistoricalTooltip />} />
                <ReferenceLine y={20} stroke="#DC2626" strokeDasharray="3 3" strokeOpacity={0.45} />
                <ReferenceLine y={40} stroke="#EA580C" strokeDasharray="3 3" strokeOpacity={0.35} />
                <ReferenceLine y={60} stroke="#65A30D" strokeDasharray="3 3" strokeOpacity={0.35} />
                <ReferenceLine y={80} stroke="#16A34A" strokeDasharray="3 3" strokeOpacity={0.45} />

                {selectedSeries.map((key) => (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    name={SERIES_META[key].label}
                    stroke={SERIES_META[key].color}
                    strokeWidth={key === 'global' ? 2.5 : 1.75}
                    dot={timeframe === '1D' || timeframe === '1W' ? { r: 3 } : false}
                    activeDot={{ r: 4 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* SECTION 4: Market Intelligence — "What Is Driving Market Mood?" */}
      {selectedAsset && (
        <section
          ref={intelSectionRef}
          className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm"
        >
          <div className="px-4 lg:px-5 py-3.5 border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                What Is Driving Market Mood?
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Live quantitative drivers, key technical levels, headlines, and upcoming catalysts per asset class.
              </p>
            </div>

            {/* Asset Tabs */}
            <div className="flex flex-wrap items-center gap-1">
              {data.assets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAssetId(a.id)}
                  className={`px-2.5 py-1.5 text-xs rounded-sm border transition-colors cursor-pointer ${
                    selectedAsset.id === a.id
                      ? 'bg-[#0F4C81] dark:bg-[#D99B26] border-[#0F4C81] dark:border-[#D99B26] text-white dark:text-[#090C10] font-semibold'
                      : 'bg-[#F6F7F9] dark:bg-[#0C1016] border-[#DDE2E8] dark:border-[#1F2937] text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <span>{a.shortName}</span>
                  <span className="ml-1.5 font-mono tabular-nums opacity-90">{a.score}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Asset Quantitative Sub-Indicators Strip */}
          <div className="px-4 lg:px-5 py-3 bg-[#F6F7F9] dark:bg-[#0C1016] border-b border-[#EAEFF4] dark:border-[#18202B]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {selectedAsset.name}
                </span>
                <span className={`font-mono tabular-nums text-xs font-bold ${getSentimentTextClass(selectedAsset.label)}`}>
                  {selectedAsset.score}/100 · {selectedAsset.label}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  · {selectedAsset.scoreType}
                </span>
              </div>
              <a
                href={selectedAsset.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
              >
                <span>Primary Source: {selectedAsset.sourceName}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {selectedAsset.indicators.map((ind) => (
                <div
                  key={ind.label}
                  className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm px-3 py-2"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {ind.label}
                  </div>
                  <div className={`mt-0.5 font-mono tabular-nums text-xs font-semibold truncate ${indicatorSignalClass(ind.signal)}`}>
                    {ind.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Positive vs Negative Drivers */}
          <div className="p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 border-b border-[#EAEFF4] dark:border-[#18202B]">
            <div className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>3 Major Positive Factors</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {selectedAsset.positiveFactors.map((factor, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0">
                      0{i + 1}
                    </span>
                    <span>{factor}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                <TrendingDown className="w-3.5 h-3.5" />
                <span>3 Major Negative Factors</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {selectedAsset.negativeFactors.map((factor, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-[10px] text-red-700 dark:text-red-400 mt-0.5 shrink-0">
                      0{i + 1}
                    </span>
                    <span>{factor}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Support/Resistance + Outlook + Upcoming Events + Live News */}
          <div className="p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Technical Levels, Outlook, Upcoming Events */}
            <div className="lg:col-span-7 space-y-4">
              {/* Support & Resistance */}
              <div className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <Layers className="w-3.5 h-3.5 text-[#0F4C81] dark:text-[#E5AA38]" />
                    <span>Key Support &amp; Resistance Levels ({selectedAsset.benchmarkSymbol})</span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Spot: {selectedAsset.priceFormatted}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 bg-[#F6F7F9] dark:bg-[#0C1016] rounded-sm">
                    <div className="text-[10px] text-slate-500">Support 2</div>
                    <div className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {selectedAsset.supportResistance.support2}
                    </div>
                  </div>
                  <div className="p-2 bg-[#F6F7F9] dark:bg-[#0C1016] rounded-sm">
                    <div className="text-[10px] text-slate-500">Support 1</div>
                    <div className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {selectedAsset.supportResistance.support1}
                    </div>
                  </div>
                  <div className="p-2 bg-[#F6F7F9] dark:bg-[#0C1016] rounded-sm">
                    <div className="text-[10px] text-slate-500">Resistance 1</div>
                    <div className="font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                      {selectedAsset.supportResistance.resistance1}
                    </div>
                  </div>
                  <div className="p-2 bg-[#F6F7F9] dark:bg-[#0C1016] rounded-sm">
                    <div className="text-[10px] text-slate-500">Resistance 2</div>
                    <div className="font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                      {selectedAsset.supportResistance.resistance2}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedAsset.supportResistance.note}
                </p>
              </div>

              {/* Short-Term Sentiment Outlook */}
              <div className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Compass className="w-3.5 h-3.5 text-[#0F4C81] dark:text-[#E5AA38]" />
                  <span>Short-Term Sentiment Outlook</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {selectedAsset.shortTermOutlook}
                </p>
                <div className="pt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  Methodology: {selectedAsset.methodology}
                </div>
              </div>

              {/* Upcoming Events */}
              <div className="border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Calendar className="w-3.5 h-3.5 text-[#0F4C81] dark:text-[#E5AA38]" />
                  <span>Upcoming Events That Could Shift Sentiment</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {selectedAsset.upcomingEvents.map((ev, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-slate-400 font-mono">·</span>
                      <span>{ev}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Right Column: Live Market News */}
            <div className="lg:col-span-5 border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm p-3.5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EAEFF4] dark:border-[#18202B]">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Newspaper className="w-3.5 h-3.5 text-[#0F4C81] dark:text-[#E5AA38]" />
                  <span>Important Market News</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">Live RSS</span>
              </div>

              {selectedAsset.news.length === 0 ? (
                <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                  No recent verified headlines were returned for {selectedAsset.shortName} in this sync window.
                </p>
              ) : (
                <ul className="divide-y divide-[#EAEFF4] dark:divide-[#18202B] flex-1">
                  {selectedAsset.news.map((item, idx) => (
                    <li key={idx} className="py-2.5 first:pt-2.5 last:pb-0">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group block space-y-1"
                      >
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-100 group-hover:text-[#0F4C81] dark:group-hover:text-[#E5AA38] leading-snug">
                          {item.title}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 truncate">
                            <span className="truncate">{item.source}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </span>
                          <span className="font-mono shrink-0">{formatNewsDate(item.publishedAt)}</span>
                        </div>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 5: Investment Opportunity Scanner */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm">
        <div className="px-4 lg:px-5 py-3.5 border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Investment Opportunity Scanner
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Automated sentiment regime transitions, breadth inflection, extreme volatility, and contrarian setups.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {data.opportunities.length} active signal{data.opportunities.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Mandatory Risk Disclaimer */}
        <div className="px-4 lg:px-5 py-2.5 bg-[#F6F7F9] dark:bg-[#0C1016] border-b border-[#EAEFF4] dark:border-[#18202B] flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{data.opportunityDisclaimer}</span>
        </div>

        {data.opportunities.length === 0 ? (
          <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
            No asset classes currently meet threshold triggers for regime transition, extreme volatility, or contrarian setups.
          </div>
        ) : (
          <div className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
            {data.opportunities.map((sig) => (
              <div
                key={sig.id}
                className="px-4 lg:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-[#F6F7F9]/60 dark:hover:bg-[#141B24]/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-[#0F4C81] dark:text-[#E5AA38]">
                      {sig.category}
                    </span>
                    <span className="text-slate-400">·</span>
                    <button
                      type="button"
                      onClick={() => handleSelectAsset(sig.assetId, true)}
                      className="font-bold text-slate-900 dark:text-slate-100 hover:underline cursor-pointer"
                    >
                      {sig.assetName}
                    </button>
                    <span className="text-slate-400">·</span>
                    <span className={`font-mono tabular-nums font-semibold ${getSentimentTextClass(sig.currentLabel)}`}>
                      {sig.currentScore}/100 ({sig.currentLabel})
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                    {sig.headline}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {sig.evidence}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSelectAsset(sig.assetId, true)}
                    className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F4C81] dark:hover:text-[#E5AA38] cursor-pointer whitespace-nowrap"
                  >
                    Inspect Drivers
                  </button>
                  <a
                    href={sig.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline whitespace-nowrap"
                  >
                    <span>Verify Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 6: Data Transparency & Deployment Reference */}
      <section className="bg-white dark:bg-[#0F141B] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm">
        <div className="px-4 lg:px-5 py-3 border-b border-[#EAEFF4] dark:border-[#18202B] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Data Sources, Official vs. Calculated Disclosure &amp; Deployment Notes
          </h3>
          <button
            type="button"
            onClick={() => setShowDeployNotes((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline cursor-pointer"
          >
            <span>{showDeployNotes ? 'Hide Vercel & Local Setup' : 'Show Vercel & Local Setup'}</span>
            {showDeployNotes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6F7F9] dark:bg-[#0C1016] border-b border-[#EAEFF4] dark:border-[#18202B] text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2 px-4 font-semibold">Asset Class</th>
                <th className="py-2 px-4 font-semibold">Classification</th>
                <th className="py-2 px-4 font-semibold">Live Data Provider</th>
                <th className="py-2 px-4 font-semibold">Freshness</th>
                <th className="py-2 px-4 font-semibold text-right">Last Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAEFF4] dark:divide-[#18202B]">
              {data.assets.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {a.name}
                  </td>
                  <td className="py-2 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {a.scoreType}
                  </td>
                  <td className="py-2 px-4">
                    <a
                      href={a.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
                    >
                      <span>{a.sourceName}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </td>
                  <td className="py-2 px-4 font-mono text-[11px] whitespace-nowrap">
                    <span
                      className={
                        a.freshness === 'Live'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {a.freshness}
                    </span>
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
                    {formatTimestamp(a.lastUpdated)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showDeployNotes && (
          <div className="px-4 lg:px-5 py-3.5 bg-[#F6F7F9] dark:bg-[#0C1016] border-t border-[#EAEFF4] dark:border-[#18202B] text-xs text-slate-600 dark:text-slate-300 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Local Setup &amp; Deployment (Zero Paid API Keys Required)
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
              <li>
                All 5 sentiment gauges fetch live server-side from public financial endpoints (<code className="font-mono">GET /api/live/market-mood</code>) with a 2-minute cache and automatic stale-snapshot fallback — no paid API keys are needed.
              </li>
              <li>
                Run locally with <code className="font-mono">npm install &amp;&amp; npm run dev</code> (Express + Vite on port 3000) and verify production builds via <code className="font-mono">npm run build</code>.
              </li>
              <li>
                For production hosting (Vercel / Cloud Run / Node): deploy the Vite frontend (<code className="font-mono">dist/</code>) alongside the Express API server (<code className="font-mono">npm start</code> via <code className="font-mono">server.ts</code>), or expose <code className="font-mono">fetchGlobalMarketMood</code> from <code className="font-mono">server/marketMoodService.ts</code> as a Vercel Serverless Function at <code className="font-mono">/api/live/market-mood</code>.
              </li>
            </ol>
          </div>
        )}
      </section>
    </div>
  );
}
