'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { fmtMoney, fmtR } from '@/lib/analytics';
import type { DaySummary } from '@/lib/analytics';
import { resolveTradeImageUrl } from '@/lib/supabase/sync';
import type { Trade, TradePrefill } from '@/types/terminal';

export type DrawerState =
  | { type: 'closed' }
  | { type: 'trade'; trade: Trade }
  | { type: 'day'; day: DaySummary };

interface TradeReviewDrawerProps {
  state: DrawerState;
  signedImageUrls?: Record<string, string>;
  onClose: () => void;
  onSelectTrade: (trade: Trade) => void;
  onEditTrade: (trade: Trade) => void;
  onDeleteTrade: (tradeId: string) => void;
  onAskCoach: (trade: Trade) => void;
  onLogForDay: (prefill: TradePrefill) => void;
}

export const TradeReviewDrawer: React.FC<TradeReviewDrawerProps> = ({
  state,
  signedImageUrls = {},
  onClose,
  onSelectTrade,
  onEditTrade,
  onDeleteTrade,
  onAskCoach,
  onLogForDay,
}) => {
  const [deleteArmed, setDeleteArmed] = useState(false);

  useEffect(() => {
    setDeleteArmed(false);
  }, [state]);

  useEffect(() => {
    if (!deleteArmed) return;
    const t = window.setTimeout(() => setDeleteArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [deleteArmed]);

  if (state.type === 'closed') return null;

  const title =
    state.type === 'trade'
      ? `${state.trade.pair} · ${state.trade.side}`
      : `Session Review · ${state.day.date}`;

  const subtitle =
    state.type === 'trade'
      ? `${state.trade.date} ${state.trade.time || ''} UTC · ${state.trade.killzone}`
      : `${state.day.trades.length} trade(s) · Net ${fmtMoney(state.day.pnl)} (${fmtR(
          state.day.r
        )})`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50"
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-lg flex-col border-l border-[#1f2937] bg-[#111827] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1f2937] px-5 py-4">
          <div>
            <h2 className="font-mono text-base font-bold text-white">{title}</h2>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review drawer"
            className="rounded-lg border border-[#1f2937] p-1.5 text-slate-400 transition hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {state.type === 'trade' ? (
            <>
              <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-[#1f2937] bg-[#0a0e17] p-3.5 font-mono text-xs tabular">
                <div>
                  <p className="text-[11px] text-slate-500">Net P&amp;L</p>
                  <p
                    className={`mt-0.5 text-base font-bold ${
                      state.trade.pnl > 0
                        ? 'text-emerald-400'
                        : state.trade.pnl < 0
                        ? 'text-red-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {fmtMoney(state.trade.pnl)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">R-Multiple</p>
                  <p className="mt-0.5 text-base font-bold text-blue-300">
                    {fmtR(state.trade.r)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Grade / Conf</p>
                  <p className="mt-0.5 text-base font-bold text-amber-300">
                    {state.trade.grade} ({state.trade.conf || 0}%)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular">
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17]/70 p-2.5">
                  <span className="text-slate-500">Direction: </span>
                  <span
                    className={`font-semibold ${
                      state.trade.side === 'Long' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {state.trade.side}
                  </span>
                </div>
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17]/70 p-2.5">
                  <span className="text-slate-500">Strategy: </span>
                  <span className="text-blue-300">{state.trade.strategy}</span>
                </div>
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17]/70 p-2.5">
                  <span className="text-slate-500">Killzone: </span>
                  <span className="text-slate-200">{state.trade.killzone}</span>
                </div>
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17]/70 p-2.5">
                  <span className="text-slate-500">Emotion: </span>
                  <span className="text-slate-200">{state.trade.emotion}</span>
                </div>
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17]/70 p-2.5">
                  <span className="text-slate-500">Entry / Exit: </span>
                  <span className="text-white">
                    {state.trade.entry} → {state.trade.exit}
                  </span>
                </div>
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17]/70 p-2.5">
                  <span className="text-slate-500">SL / TP: </span>
                  <span className="text-slate-300">
                    {state.trade.sl || '--'} / {state.trade.tp || '--'}
                  </span>
                </div>
              </div>

              {state.trade.thesis && (
                <div className="rounded-xl border border-[#1f2937] bg-[#0a0e17]/70 p-3.5">
                  <p className="mb-1 text-[11px] font-semibold text-slate-400">
                    Pre-Trade Thesis
                  </p>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {state.trade.thesis}
                  </p>
                </div>
              )}

              {state.trade.lesson && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                  <p className="mb-1 text-[11px] font-semibold text-amber-300">
                    Lesson Learned
                  </p>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {state.trade.lesson}
                  </p>
                </div>
              )}

              {state.trade.notes && (
                <div className="rounded-xl border border-[#1f2937] bg-[#0a0e17]/70 p-3.5">
                  <p className="mb-1 text-[11px] font-semibold text-slate-400">
                    Execution Notes
                  </p>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {state.trade.notes}
                  </p>
                </div>
              )}

              {(() => {
                const beforeSrc = resolveTradeImageUrl(
                  state.trade.imgBefore,
                  signedImageUrls
                );
                const afterSrc = resolveTradeImageUrl(
                  state.trade.imgAfter,
                  signedImageUrls
                );
                if (!beforeSrc && !afterSrc) return null;
                return (
                  <div className="space-y-3">
                    {beforeSrc && (
                      <div>
                        <p className="mb-1 text-[11px] font-semibold text-slate-400">
                          Before Chart
                        </p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={beforeSrc}
                          alt="Before trade chart screenshot"
                          referrerPolicy="no-referrer"
                          className="w-full rounded-xl border border-[#1f2937] object-cover"
                        />
                      </div>
                    )}
                    {afterSrc && (
                      <div>
                        <p className="mb-1 text-[11px] font-semibold text-slate-400">
                          After Chart
                        </p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={afterSrc}
                          alt="After trade chart screenshot"
                          referrerPolicy="no-referrer"
                          className="w-full rounded-xl border border-[#1f2937] object-cover"
                        />
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onAskCoach(state.trade)}
                  className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                >
                  Ask AI Coach
                </button>
                <button
                  type="button"
                  onClick={() => onEditTrade(state.trade)}
                  className="flex-1 rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500"
                >
                  Edit Trade
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!deleteArmed) {
                      setDeleteArmed(true);
                      return;
                    }
                    onDeleteTrade(state.trade.id);
                  }}
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
                >
                  {deleteArmed ? 'Confirm?' : 'Delete'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-3">
                {state.day.trades.map((t) => (
                  <div
                    key={t.id}
                    className="space-y-2 rounded-xl border border-[#1f2937] bg-[#0a0e17] p-3.5"
                  >
                    <div className="flex items-center justify-between font-mono text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">{t.pair}</span>
                        <span
                          className={
                            t.side === 'Long' ? 'text-emerald-400' : 'text-red-400'
                          }
                        >
                          {t.side}
                        </span>
                        <span className="text-blue-300">{t.strategy}</span>
                      </div>
                      <span
                        className={`font-bold tabular ${
                          t.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {fmtMoney(t.pnl)} ({fmtR(t.r)})
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {t.thesis || t.notes || 'No notes recorded.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onSelectTrade(t)}
                      className="text-xs font-semibold text-blue-400 hover:text-blue-300"
                    >
                      Open Full Review →
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onLogForDay({ date: state.day.date })}
                className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                + Log Another Trade on {state.day.date}
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
