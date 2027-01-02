'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { fmtMoney, fmtR } from '@/lib/analytics';
import type { Trade } from '@/types/terminal';

interface TradeJournalViewProps {
  trades: Trade[];
  onEditTrade: (trade: Trade) => void;
  onReviewTrade: (trade: Trade) => void;
  onExportCsv: () => void;
  onOpenLogModal: () => void;
}

export const TradeJournalView: React.FC<TradeJournalViewProps> = ({
  trades,
  onEditTrade,
  onReviewTrade,
  onExportCsv,
  onOpenLogModal,
}) => {
  const [search, setSearch] = useState('');
  const [pairFilter, setPairFilter] = useState('All');
  const [strategyFilter, setStrategyFilter] = useState('All');
  const [sideFilter, setSideFilter] = useState('All');
  const [outcomeFilter, setOutcomeFilter] = useState('All');
  const [sortBy, setSortBy] = useState('date-desc');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  useEffect(() => {
    if (window.innerWidth < 768) {
      setViewMode('cards');
    }
  }, []);

  const uniquePairs = useMemo(
    () => Array.from(new Set(trades.map((t) => t.pair))).sort(),
    [trades]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = trades.filter((t) => {
      if (pairFilter !== 'All' && t.pair !== pairFilter) return false;
      if (strategyFilter !== 'All' && t.strategy !== strategyFilter) return false;
      if (sideFilter !== 'All' && t.side !== sideFilter) return false;
      if (outcomeFilter === 'Win' && t.pnl <= 0) return false;
      if (outcomeFilter === 'Loss' && t.pnl >= 0) return false;
      if (outcomeFilter === 'BE' && t.pnl !== 0) return false;
      if (
        q &&
        !`${t.pair} ${t.strategy} ${t.killzone} ${t.thesis} ${t.lesson} ${t.notes} ${t.emotion}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date-asc')
        return `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`);
      if (sortBy === 'pnl-desc') return b.pnl - a.pnl;
      if (sortBy === 'pnl-asc') return a.pnl - b.pnl;
      if (sortBy === 'r-desc') return (b.r || 0) - (a.r || 0);
      return `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`);
    });
  }, [trades, search, pairFilter, strategyFilter, sideFilter, outcomeFilter, sortBy]);

  const stats = useMemo(() => {
    const totalPnl = filtered.reduce((s, t) => s + t.pnl, 0);
    const wins = filtered.filter((t) => t.pnl > 0).length;
    const avgR = filtered.length
      ? filtered.reduce((s, t) => s + (t.r || 0), 0) / filtered.length
      : 0;
    const winRate = filtered.length ? (wins / filtered.length) * 100 : 0;
    return { totalPnl, winRate, avgR };
  }, [filtered]);

  return (
    <section className="space-y-5" aria-label="Trade Journal">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Logged Trades</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular text-white">
            {filtered.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Filtered P&amp;L</p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular ${
              stats.totalPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {fmtMoney(stats.totalPnl)}
          </p>
        </div>
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Win Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular text-blue-400">
            {stats.winRate.toFixed(1)}%
          </p>
        </div>
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Avg R-Multiple</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular text-amber-400">
            {fmtR(stats.avgR)}
          </p>
        </div>
      </div>

      {/* Filter & Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#1f2937] bg-[#111827] p-3.5">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search trades"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symbol, thesis, notes, lesson..."
            className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by pair"
          value={pairFilter}
          onChange={(e) => setPairFilter(e.target.value)}
          className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Pair: All</option>
          {uniquePairs.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by strategy"
          value={strategyFilter}
          onChange={(e) => setStrategyFilter(e.target.value)}
          className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Strategy: All</option>
          <option value="ICT">ICT</option>
          <option value="SMC">SMC</option>
          <option value="CRT">CRT</option>
          <option value="JeaFx Hybrid">JeaFx Hybrid</option>
        </select>

        <select
          aria-label="Filter by side"
          value={sideFilter}
          onChange={(e) => setSideFilter(e.target.value)}
          className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Side: All</option>
          <option value="Long">Long</option>
          <option value="Short">Short</option>
        </select>

        <select
          aria-label="Filter by outcome"
          value={outcomeFilter}
          onChange={(e) => setOutcomeFilter(e.target.value)}
          className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Outcome: All</option>
          <option value="Win">Win</option>
          <option value="Loss">Loss</option>
          <option value="BE">Break-Even</option>
        </select>

        <select
          aria-label="Sort trades"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="date-desc">Newest First</option>
          <option value="date-asc">Oldest First</option>
          <option value="pnl-desc">Highest P&amp;L</option>
          <option value="pnl-asc">Lowest P&amp;L</option>
          <option value="r-desc">Highest R</option>
        </select>

        <div className="flex items-center rounded-lg border border-[#1f2937] bg-[#0a0e17] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`rounded-md px-2.5 py-1 text-xs transition whitespace-nowrap shrink-0 ${
              viewMode === 'table'
                ? 'bg-blue-500/20 font-semibold text-blue-200'
                : 'font-medium text-slate-400 hover:text-white'
            }`}
          >
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`rounded-md px-2.5 py-1 text-xs transition whitespace-nowrap shrink-0 ${
              viewMode === 'cards'
                ? 'bg-blue-500/20 font-semibold text-blue-200'
                : 'font-medium text-slate-400 hover:text-white'
            }`}
          >
            Cards
          </button>
        </div>

        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1f2937] bg-[#162032] px-3 py-2 text-xs font-medium text-slate-200 transition hover:text-white whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>CSV</span>
        </button>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#1f2937] bg-[#111827]/60 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-200">
            No trades match your current filters.
          </p>
          <p className="text-xs text-slate-400">
            Adjust your search criteria or record a new execution in your journal.
          </p>
          <button
            type="button"
            onClick={onOpenLogModal}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            Log Trade
          </button>
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-hidden rounded-xl border border-[#1f2937] bg-[#111827]">
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs tabular">
              <thead className="border-b border-[#1f2937] bg-[#0a0e17]/80 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date / Killzone</th>
                  <th className="px-4 py-3">Symbol</th>
                  <th className="px-4 py-3">Side</th>
                  <th className="px-4 py-3">Strategy</th>
                  <th className="px-4 py-3 text-right">Entry → Exit</th>
                  <th className="px-4 py-3 text-right">R-Mult</th>
                  <th className="px-4 py-3 text-right">P&amp;L</th>
                  <th className="px-4 py-3">Grade / Psych</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f2937]">
                {filtered.map((t) => (
                  <tr
                    key={t.id}
                    className="transition hover:bg-[#162032]/60"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-200">{t.date}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.time || '--:--'} · {t.killzone}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-bold text-white">{t.pair}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          t.side === 'Long' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {t.side}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-blue-300">{t.strategy}</td>
                    <td className="px-4 py-3 text-right text-slate-300">
                      {t.entry} → {t.exit}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${
                        t.r >= 0 ? 'text-blue-300' : 'text-red-400'
                      }`}
                    >
                      {fmtR(t.r)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold ${
                        t.pnl > 0
                          ? 'text-emerald-400'
                          : t.pnl < 0
                          ? 'text-red-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {fmtMoney(t.pnl)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-amber-300">{t.grade}</span>
                      <span className="text-slate-500"> · </span>
                      <span className="font-sans text-slate-400">{t.emotion}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onEditTrade(t)}
                          aria-label={`Edit ${t.pair} trade on ${t.date}`}
                          className="font-sans text-xs font-medium text-blue-400 hover:text-blue-300"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onReviewTrade(t)}
                          aria-label={`Review ${t.pair} trade on ${t.date}`}
                          className="font-sans text-xs font-medium text-slate-300 hover:text-white"
                        >
                          Review
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((t) => (
            <article
              key={t.id}
              className="space-y-3 rounded-xl border border-[#1f2937] bg-[#111827] p-4 transition hover:border-blue-500/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 font-mono text-sm">
                    <span className="font-bold text-white">{t.pair}</span>
                    <span
                      className={`text-xs font-semibold ${
                        t.side === 'Long' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {t.side}
                    </span>
                    <span className="text-xs text-blue-300">{t.strategy}</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {t.date} · {t.killzone} · {t.emotion}
                  </p>
                </div>
                <div className="text-right font-mono tabular">
                  <p
                    className={`text-sm font-bold ${
                      t.pnl > 0
                        ? 'text-emerald-400'
                        : t.pnl < 0
                        ? 'text-red-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {fmtMoney(t.pnl)}
                  </p>
                  <p className="text-[11px] text-blue-300">
                    {fmtR(t.r)} · {t.grade}
                  </p>
                </div>
              </div>

              <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                {t.thesis || t.notes || 'No thesis logged.'}
              </p>

              <div className="flex items-center justify-between border-t border-[#1f2937] pt-2.5 text-xs">
                <span className="font-mono text-[11px] text-slate-400 tabular">
                  {t.entry} → {t.exit}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onEditTrade(t)}
                    className="font-medium text-blue-400 hover:text-blue-300"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onReviewTrade(t)}
                    className="font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    Review →
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
