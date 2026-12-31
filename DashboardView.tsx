'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  computeDashboardKPIs,
  computeGroupBreakdown,
  fmtMoney,
  fmtR,
  groupTradesByDay,
} from '@/lib/analytics';
import type { DaySummary } from '@/lib/analytics';
import type { Trade, TradePrefill } from '@/types/terminal';

interface DashboardViewProps {
  trades: Trade[];
  onOpenDayReview: (day: DaySummary) => void;
  onOpenLogModal: (prefill?: TradePrefill) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const STRATEGIES = ['All', 'ICT', 'SMC', 'CRT', 'JeaFx Hybrid'] as const;
const KILLZONES = ['All', 'London', 'NY AM', 'NY PM', 'Asian'] as const;

export const DashboardView: React.FC<DashboardViewProps> = ({
  trades,
  onOpenDayReview,
  onOpenLogModal,
}) => {
  const [pairFilter, setPairFilter] = useState('All');
  const [strategyFilter, setStrategyFilter] = useState('All');
  const [killzoneFilter, setKillzoneFilter] = useState('All');
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11); // December 2026 (matches seed trades)
  const [tooltip, setTooltip] = useState<{
    iso: string;
    info: DaySummary;
    x: number;
    y: number;
  } | null>(null);

  const availablePairs = useMemo(
    () => ['All', ...Array.from(new Set(trades.map((t) => t.pair))).sort()],
    [trades]
  );

  const filtered = useMemo(
    () =>
      trades.filter(
        (t) =>
          (pairFilter === 'All' || t.pair === pairFilter) &&
          (strategyFilter === 'All' || t.strategy === strategyFilter) &&
          (killzoneFilter === 'All' || t.killzone === killzoneFilter)
      ),
    [trades, pairFilter, strategyFilter, killzoneFilter]
  );

  const kpis = useMemo(() => computeDashboardKPIs(filtered), [filtered]);
  const byDay = useMemo(() => groupTradesByDay(filtered), [filtered]);
  const strategyBreakdown = useMemo(
    () => computeGroupBreakdown(filtered, 'strategy'),
    [filtered]
  );
  const killzoneBreakdown = useMemo(
    () => computeGroupBreakdown(filtered, 'killzone'),
    [filtered]
  );

  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const maxAbsDay = Math.max(
    100,
    ...Object.values(byDay).map((d) => Math.abs(d.pnl))
  );

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  return (
    <section className="space-y-5" aria-label="Dashboard and Calendar">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Net P&amp;L</p>
          <p
            className={`mt-1.5 font-mono text-xl font-bold tabular sm:text-2xl ${
              kpis.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {fmtMoney(kpis.netPnl)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 tabular">
            {kpis.bestDay
              ? `Best day: ${kpis.bestDay.date.slice(5)} (${fmtMoney(kpis.bestDay.pnl)})`
              : 'Best day: --'}
          </p>
        </div>

        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Win Rate</p>
          <p className="mt-1.5 font-mono text-xl font-bold tabular text-white sm:text-2xl">
            {kpis.winRate.toFixed(1)}%
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 tabular">
            {kpis.winsCount}W / {kpis.lossesCount}L / {kpis.beCount}BE
          </p>
        </div>

        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Profit Factor</p>
          <p className="mt-1.5 font-mono text-xl font-bold tabular text-blue-400 sm:text-2xl">
            {kpis.profitFactor === null ? '∞' : kpis.profitFactor.toFixed(2)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Gross win / loss</p>
        </div>

        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Avg R-Multiple</p>
          <p className="mt-1.5 font-mono text-xl font-bold tabular text-emerald-400 sm:text-2xl">
            {fmtR(kpis.avgR)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 tabular">
            Total: {fmtR(kpis.totalR)}
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-[#1f2937] bg-[#111827] p-4 sm:col-span-1">
          <p className="text-xs font-medium text-slate-400">Filtered Trades</p>
          <p className="mt-1.5 font-mono text-xl font-bold tabular text-white sm:text-2xl">
            {kpis.count}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Active filter sample</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1f2937] bg-[#111827] p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">Pair</span>
            <div className="flex flex-wrap gap-1">
              {availablePairs.map((pair) => (
                <button
                  key={pair}
                  type="button"
                  onClick={() => setPairFilter(pair)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs transition whitespace-nowrap shrink-0 ${
                    pairFilter === pair
                      ? 'border-blue-500/60 bg-blue-500/20 font-semibold text-blue-200'
                      : 'border-[#1f2937] bg-[#0a0e17] text-slate-400 hover:text-white'
                  }`}
                >
                  {pair}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">Strategy</span>
            <div className="flex flex-wrap gap-1">
              {STRATEGIES.map((strategy) => (
                <button
                  key={strategy}
                  type="button"
                  onClick={() => setStrategyFilter(strategy)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs transition whitespace-nowrap shrink-0 ${
                    strategyFilter === strategy
                      ? 'border-blue-500/60 bg-blue-500/20 font-semibold text-blue-200'
                      : 'border-[#1f2937] bg-[#0a0e17] text-slate-400 hover:text-white'
                  }`}
                >
                  {strategy}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">Killzone</span>
            <div className="flex flex-wrap gap-1">
              {KILLZONES.map((kz) => (
                <button
                  key={kz}
                  type="button"
                  onClick={() => setKillzoneFilter(kz)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs transition whitespace-nowrap shrink-0 ${
                    killzoneFilter === kz
                      ? 'border-blue-500/60 bg-blue-500/20 font-semibold text-blue-200'
                      : 'border-[#1f2937] bg-[#0a0e17] text-slate-400 hover:text-white'
                  }`}
                >
                  {kz}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setPairFilter('All');
            setStrategyFilter('All');
            setKillzoneFilter('All');
          }}
          className="rounded-lg border border-[#1f2937] bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:text-white whitespace-nowrap shrink-0"
        >
          Reset Filters
        </button>
      </div>

      {/* Calendar Heatmap + Side Breakdowns */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-4">
        <div className="space-y-4 rounded-xl border border-[#1f2937] bg-[#111827] p-4 sm:p-5 xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1f2937] bg-[#0a0e17] text-slate-300 transition hover:border-[#334155] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="min-w-[150px] text-center font-mono text-sm font-bold text-white">
                {MONTH_NAMES[calMonth]} {calYear}
              </h2>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1f2937] bg-[#0a0e17] text-slate-300 transition hover:border-[#334155] hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Select any day to review sessions or log a new trade
            </p>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[11px] font-medium text-slate-500">
            <div>Sun</div>
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstDay }).map((_, idx) => (
              <div
                key={`pad-${idx}`}
                className="h-16 rounded-lg border border-transparent bg-[#0a0e17]/40 sm:h-20"
              />
            ))}

            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(
                day
              ).padStart(2, '0')}`;
              const info = byDay[iso];

              let style: React.CSSProperties = {
                backgroundColor: 'rgba(10, 14, 23, 0.72)',
                borderColor: '#1f2937',
              };
              if (info) {
                const intensity = Math.min(
                  0.42,
                  0.12 + (Math.abs(info.pnl) / maxAbsDay) * 0.3
                );
                if (info.pnl > 0) {
                  style = {
                    backgroundColor: `rgba(16, 185, 129, ${intensity})`,
                    borderColor: 'rgba(16, 185, 129, 0.45)',
                  };
                } else if (info.pnl < 0) {
                  style = {
                    backgroundColor: `rgba(239, 68, 68, ${intensity})`,
                    borderColor: 'rgba(239, 68, 68, 0.45)',
                  };
                } else {
                  style = {
                    backgroundColor: 'rgba(100, 116, 139, 0.22)',
                    borderColor: 'rgba(148, 163, 184, 0.4)',
                  };
                }
              }

              return (
                <button
                  key={iso}
                  type="button"
                  style={style}
                  aria-label={
                    info
                      ? `${iso}: ${fmtMoney(info.pnl)}, ${info.trades.length} trade(s)`
                      : `${iso}: Log trade`
                  }
                  onMouseEnter={(e) => {
                    if (!info) return;
                    setTooltip({
                      iso,
                      info,
                      x: Math.min(window.innerWidth - 200, e.clientX + 14),
                      y: Math.max(12, e.clientY - 64),
                    });
                  }}
                  onMouseMove={(e) => {
                    if (!info) return;
                    setTooltip({
                      iso,
                      info,
                      x: Math.min(window.innerWidth - 200, e.clientX + 14),
                      y: Math.max(12, e.clientY - 64),
                    });
                  }}
                  onMouseLeave={() => setTooltip(null)}
                  onClick={() => {
                    setTooltip(null);
                    if (info) {
                      onOpenDayReview(info);
                    } else {
                      onOpenLogModal({ date: iso });
                    }
                  }}
                  className="flex h-16 flex-col justify-between rounded-lg border p-1.5 text-left transition hover:border-blue-400/60 sm:h-20 sm:p-2"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-slate-400 tabular">
                      {day}
                    </span>
                    {info && (
                      <span className="font-mono text-[10px] text-slate-300 tabular">
                        {info.trades.length}t
                      </span>
                    )}
                  </div>
                  {info ? (
                    <div className="w-full overflow-hidden">
                      <p
                        className={`truncate font-mono text-[11px] font-bold tabular sm:text-xs ${
                          info.pnl > 0
                            ? 'text-emerald-300'
                            : info.pnl < 0
                            ? 'text-red-300'
                            : 'text-slate-200'
                        }`}
                      >
                        {fmtMoney(info.pnl)}
                      </p>
                      <p className="hidden font-mono text-[10px] text-slate-400 tabular sm:block">
                        {fmtR(info.r)}
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-600">—</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Breakdown Column */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
            <h3 className="mb-3 text-xs font-semibold text-slate-300">By Strategy</h3>
            <div className="divide-y divide-[#1f2937]">
              {strategyBreakdown.length === 0 ? (
                <p className="py-2 text-xs text-slate-500">No data for current filter.</p>
              ) : (
                strategyBreakdown.map((g) => (
                  <div
                    key={g.name}
                    className="flex items-center justify-between py-2.5 text-xs first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-semibold text-slate-100">{g.name}</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular">
                        {g.count} trades · {g.winRate.toFixed(0)}% WR
                      </p>
                    </div>
                    <span
                      className={`font-mono font-bold tabular ${
                        g.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {fmtMoney(g.pnl)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
            <h3 className="mb-3 text-xs font-semibold text-slate-300">By Killzone</h3>
            <div className="divide-y divide-[#1f2937]">
              {killzoneBreakdown.length === 0 ? (
                <p className="py-2 text-xs text-slate-500">No data for current filter.</p>
              ) : (
                killzoneBreakdown.map((g) => (
                  <div
                    key={g.name}
                    className="flex items-center justify-between py-2.5 text-xs first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-semibold text-slate-100">{g.name}</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular">
                        {g.count} trades · {g.winRate.toFixed(0)}% WR
                      </p>
                    </div>
                    <span
                      className={`font-mono font-bold tabular ${
                        g.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {fmtMoney(g.pnl)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Hover Tooltip */}
      {tooltip && (
        <div
          className="pointer-events-none fixed z-50 rounded-lg border border-[#334155] bg-[#111827]/95 px-3 py-2 shadow-2xl"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <div className="font-mono text-[10px] text-slate-400">{tooltip.iso}</div>
          <div
            className={`font-mono text-sm font-bold tabular ${
              tooltip.info.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {fmtMoney(tooltip.info.pnl)}
          </div>
          <div className="font-mono text-[11px] text-slate-300 tabular">
            {tooltip.info.trades.length} trade(s) · {fmtR(tooltip.info.r)}
          </div>
        </div>
      )}
    </section>
  );
};
