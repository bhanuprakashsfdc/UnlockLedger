import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bitcoin,
  Coins,
  ExternalLink,
  Gem,
  HelpCircle,
  Landmark,
  Minus,
  TrendingUp,
} from 'lucide-react';
import { AssetMoodData, AssetMoodId, SentimentLabel } from '../lib/liveApi';

interface SentimentGaugeProps {
  asset: AssetMoodData;
  isSelected: boolean;
  onSelect: (id: AssetMoodId) => void;
}

export function getSentimentColorHex(score: number): string {
  if (score <= 20) return '#DC2626'; // Extreme Fear
  if (score <= 40) return '#EA580C'; // Fear
  if (score <= 59) return '#64748B'; // Neutral
  if (score <= 79) return '#65A30D'; // Greed
  return '#16A34A'; // Extreme Greed
}

export function getSentimentTextClass(label: SentimentLabel): string {
  switch (label) {
    case 'Extreme Fear':
      return 'text-red-700 dark:text-red-400';
    case 'Fear':
      return 'text-orange-700 dark:text-orange-400';
    case 'Neutral':
      return 'text-slate-600 dark:text-slate-300';
    case 'Greed':
      return 'text-lime-700 dark:text-lime-400';
    case 'Extreme Greed':
      return 'text-emerald-700 dark:text-emerald-400';
  }
}

function getAssetIcon(id: AssetMoodId) {
  switch (id) {
    case 'us':
      return <TrendingUp className="w-4 h-4 shrink-0" />;
    case 'india':
      return <Landmark className="w-4 h-4 shrink-0" />;
    case 'gold':
      return <Coins className="w-4 h-4 shrink-0" />;
    case 'silver':
      return <Gem className="w-4 h-4 shrink-0" />;
    case 'crypto':
      return <Bitcoin className="w-4 h-4 shrink-0" />;
  }
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const largeArcFlag = Math.abs(endAngleDeg - startAngleDeg) > 180 ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function fmtPct(val: number | null): string {
  if (val == null) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function pctClass(val: number | null): string {
  if (val == null) return 'text-slate-400 dark:text-slate-500';
  return val >= 0
    ? 'text-emerald-700 dark:text-emerald-400'
    : 'text-red-700 dark:text-red-400';
}

function formatUpdatedShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// 5 semicircular segments from 180 deg (left, score 0) to 360 deg (right, score 100)
const GAUGE_SEGMENTS = [
  { start: 180, end: 214.5, color: '#DC2626', label: 'Extreme Fear' }, // 0-20
  { start: 217, end: 251, color: '#EA580C', label: 'Fear' }, // 21-40
  { start: 253.5, end: 286.5, color: '#64748B', label: 'Neutral' }, // 41-59
  { start: 289, end: 323, color: '#65A30D', label: 'Greed' }, // 60-79
  { start: 325.5, end: 360, color: '#16A34A', label: 'Extreme Greed' }, // 80-100
];

export function SentimentGauge({ asset, isSelected, onSelect }: SentimentGaugeProps) {
  const [displayScore, setDisplayScore] = useState<number>(asset.score);
  const [showMethodology, setShowMethodology] = useState<boolean>(false);

  // Smoothly animate displayed integer score on updates
  useEffect(() => {
    const startVal = displayScore;
    const endVal = asset.score;
    if (startVal === endVal) return;
    const duration = 550;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(startVal + (endVal - startVal) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [asset.score]);

  // Needle rotates from -90deg (score 0, pointing left) to +90deg (score 100, pointing right)
  const needleRotationDeg = -90 + (Math.max(0, Math.min(100, asset.score)) / 100) * 180;
  const activeHex = getSentimentColorHex(asset.score);

  return (
    <article
      className={`relative bg-white dark:bg-[#0F141B] border rounded-sm flex flex-col justify-between transition-colors ${
        isSelected
          ? 'border-[#0F4C81] dark:border-[#D99B26]'
          : 'border-[#DDE2E8] dark:border-[#1F2937] hover:border-slate-400 dark:hover:border-slate-600'
      }`}
    >
      {/* Card Header */}
      <div className="px-4 pt-3.5 pb-2 flex items-start justify-between gap-2 border-b border-[#EAEFF4] dark:border-[#18202B]">
        <button
          type="button"
          onClick={() => onSelect(asset.id)}
          className="text-left min-w-0 flex-1 cursor-pointer group"
        >
          <div className="flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
            <span className="text-[#0F4C81] dark:text-[#E5AA38]">
              {getAssetIcon(asset.id)}
            </span>
            <h3 className="text-xs font-bold tracking-tight truncate group-hover:text-[#0F4C81] dark:group-hover:text-[#E5AA38]">
              {asset.name}
            </h3>
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {asset.benchmarkLabel} · {asset.scoreType}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowMethodology((prev) => !prev)}
          aria-label={`Explain ${asset.name} sentiment methodology`}
          title="Methodology & Data Source"
          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interactive Methodology Tooltip Overlay */}
      {showMethodology && (
        <div className="mx-3 mt-2 p-2.5 bg-[#F6F7F9] dark:bg-[#0C1016] border border-[#DDE2E8] dark:border-[#1F2937] rounded-sm text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {asset.scoreType}
            </span>
            <button
              type="button"
              onClick={() => setShowMethodology(false)}
              className="text-[10px] font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline cursor-pointer"
            >
              Close
            </button>
          </div>
          <p className="leading-snug">{asset.methodology}</p>
          <a
            href={asset.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-medium text-[#0F4C81] dark:text-[#E5AA38] hover:underline"
          >
            <span>Source: {asset.sourceName}</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
      )}

      {/* Semicircular SVG Gauge with Moving Needle */}
      <button
        type="button"
        onClick={() => onSelect(asset.id)}
        className="px-3 pt-3 pb-1 flex flex-col items-center cursor-pointer focus:outline-none"
      >
        <svg
          viewBox="0 0 240 132"
          className="w-full max-w-[228px] h-auto overflow-visible"
          role="img"
          aria-label={`${asset.name} sentiment score ${asset.score} out of 100, ${asset.label}`}
        >
          {/* 5 Segmented Arcs */}
          {GAUGE_SEGMENTS.map((seg) => (
            <path
              key={seg.label}
              d={describeArc(120, 114, 86, seg.start, seg.end)}
              fill="none"
              stroke={seg.color}
              strokeWidth="15"
              strokeLinecap="butt"
              opacity={seg.label === asset.label ? 1 : 0.34}
            />
          ))}

          {/* Scale Edge Labels (0 / 50 / 100) */}
          <text
            x="24"
            y="128"
            className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
            textAnchor="middle"
          >
            0
          </text>
          <text
            x="120"
            y="18"
            className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
            textAnchor="middle"
          >
            50
          </text>
          <text
            x="216"
            y="128"
            className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
            textAnchor="middle"
          >
            100
          </text>

          {/* Moving Needle Group anchored at (120, 114) */}
          <g
            style={{
              transformOrigin: '120px 114px',
              transform: `rotate(${needleRotationDeg}deg)`,
              transition: 'transform 700ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <polygon
              points="117.5,114 122.5,114 120.7,38 119.3,38"
              fill={activeHex}
            />
          </g>

          {/* Center Pivot Hub */}
          <circle
            cx="120"
            cy="114"
            r="6.5"
            className="fill-slate-900 dark:fill-slate-100"
          />
          <circle cx="120" cy="114" r="3" fill={activeHex} />
        </svg>

        {/* Numeric Score & Label */}
        <div className="-mt-1 text-center space-y-0.5">
          <div className="flex items-baseline justify-center gap-1.5">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {displayScore}
            </span>
            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
              / 100
            </span>
          </div>
          <div className={`text-xs font-bold ${getSentimentTextClass(asset.label)}`}>
            {asset.label}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
            {asset.trendDirection === 'improving' ? (
              <ArrowUpRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            ) : asset.trendDirection === 'weakening' ? (
              <ArrowDownRight className="w-3 h-3 text-red-600 dark:text-red-400" />
            ) : (
              <Minus className="w-3 h-3 text-slate-400" />
            )}
            <span className="font-mono tabular-nums">
              {asset.scoreChange7d != null
                ? `${asset.scoreChange7d > 0 ? '+' : ''}${asset.scoreChange7d} pts (7D)`
                : asset.interpretation}
            </span>
          </div>
        </div>
      </button>

      {/* Price & 1D / 1W / 1M Performance */}
      <div className="px-4 py-2.5 mt-2 border-t border-[#EAEFF4] dark:border-[#18202B] space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {asset.benchmarkSymbol}
          </span>
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
            {asset.priceFormatted}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 text-center pt-1 border-t border-[#EAEFF4] dark:border-[#18202B]">
          <div>
            <div className="text-[9px] text-slate-400 dark:text-slate-500">1D</div>
            <div className={`font-mono tabular-nums text-[11px] font-semibold ${pctClass(asset.change1dPct)}`}>
              {fmtPct(asset.change1dPct)}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-400 dark:text-slate-500">1W</div>
            <div className={`font-mono tabular-nums text-[11px] font-semibold ${pctClass(asset.change1wPct)}`}>
              {fmtPct(asset.change1wPct)}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-slate-400 dark:text-slate-500">1M</div>
            <div className={`font-mono tabular-nums text-[11px] font-semibold ${pctClass(asset.change1mPct)}`}>
              {fmtPct(asset.change1mPct)}
            </div>
          </div>
        </div>
      </div>

      {/* Transparency Footer: Source + Freshness + Timestamp */}
      <div className="px-4 py-2 bg-[#F6F7F9] dark:bg-[#0C1016] border-t border-[#EAEFF4] dark:border-[#18202B] flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
        <a
          href={asset.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-[#0F4C81] dark:hover:text-[#E5AA38] truncate"
        >
          <span className="truncate">{asset.sourceName.split('+')[0].trim()}</span>
          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
        </a>
        <span className="font-mono tabular-nums shrink-0">
          {asset.freshness === 'Stale' ? 'Stale · ' : ''}
          {formatUpdatedShort(asset.lastUpdated)}
        </span>
      </div>
    </article>
  );
}
