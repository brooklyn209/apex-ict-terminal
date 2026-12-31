'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Crosshair,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { FourStepSetupResult } from '@/lib/indicators/ictEngine';
import type { KillzoneStatusSnapshot } from '@/lib/killzones';
import { SYMBOL_META } from '@/types/market';
import type { CoreSymbol, TradePrefill } from '@/types/terminal';

interface ScannerViewProps {
  killzoneStatus: KillzoneStatusSnapshot;
  onInspectSymbolOnChart: (symbol: CoreSymbol) => void;
  onLogSetup: (prefill: TradePrefill) => void;
  onAskCoachSetup: (result: FourStepSetupResult) => void;
}

function fmtPrice(val: number | null, symbol: CoreSymbol): string {
  if (val === null || !Number.isFinite(val)) return '--';
  return val.toFixed(SYMBOL_META[symbol].decimals);
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  killzoneStatus,
  onInspectSymbolOnChart,
  onLogSetup,
  onAskCoachSetup,
}) => {
  const [results, setResults] = useState<FourStepSetupResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/scanner', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        results: FourStepSetupResult[];
        scannedAt: string;
      };
      setResults(json.results ?? []);
      setScannedAt(json.scannedAt ?? null);
    } catch {
      setErrorMsg('Unable to reach /api/scanner right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runScan();
    const timer = window.setInterval(() => {
      void runScan();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [runScan]);

  const readyCount = results.filter((r) => r.status === 'ready').length;
  const developingCount = results.filter((r) => r.status === 'developing').length;
  const allUnavailable =
    results.length > 0 && results.every((r) => r.status === 'data_unavailable');

  return (
    <div className="space-y-5">
      {/* Scanner Header & Rules Summary */}
      <section className="rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-500/35 bg-blue-500/10 text-blue-400">
              <Crosshair className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                4-Step ICT / SMC / CRT Setup Scanner
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Scans real 4H, 1H, 15m, and 5m candles for XAUUSD, US100, EURUSD, and GBPUSD · Fib OTE (62%–79%) is evaluated strictly as a tie-breaker
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex items-center gap-2 font-mono text-[11px] text-slate-400 tabular">
              <Clock className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              <span>{killzoneStatus.harareClock}</span>
              <span>·</span>
              <span
                className={
                  killzoneStatus.activeSession ? 'text-emerald-400 font-semibold' : 'text-slate-400'
                }
              >
                {killzoneStatus.activeSession?.shortLabel ?? 'Off-Killzone'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void runScan()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border-strong)] bg-[var(--term-bg)] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Scan Now</span>
            </button>
          </div>
        </div>

        {/* 4-Step Methodology Reference */}
        <div className="grid grid-cols-1 gap-2 border-t border-[var(--term-border)] pt-3 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
          <div className="text-slate-300">
            <span className="font-mono font-bold text-blue-400">(a)</span> 4H / 1H Structure Bias
          </div>
          <div className="text-slate-300">
            <span className="font-mono font-bold text-blue-400">(b)</span> Unmitigated HTF OB/FVG + Trendline Liq
          </div>
          <div className="text-slate-300">
            <span className="font-mono font-bold text-blue-400">(c)</span> London or New York Killzone
          </div>
          <div className="text-slate-300">
            <span className="font-mono font-bold text-blue-400">(d)</span> 15m/5m CRT Close-Inside or CHoCH (SL beyond wick)
          </div>
        </div>

        {/* Live Scan Counters */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--term-border)] pt-2.5 font-mono text-[11px] text-slate-400 tabular">
          <div className="flex items-center gap-4">
            <span>
              Ready (4/4): <strong className="text-emerald-400">{readyCount}</strong>
            </span>
            <span>
              Developing (2–3/4): <strong className="text-amber-300">{developingCount}</strong>
            </span>
            <span>
              Pairs: <strong className="text-slate-200">{results.length || 4}</strong>
            </span>
          </div>
          <span>
            {scannedAt ? `Last scan ${scannedAt.slice(11, 19)} UTC` : 'Scanning...'}
          </span>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {allUnavailable && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-[var(--term-card)] px-4 py-3.5 text-xs text-slate-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <div>
            <p className="font-semibold text-white">
              Live Market Feed Required for Real Multi-Timeframe Scans
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
              Step (c) Killzone status is evaluated live using DST-aware New York → Africa/Harare time. Steps (a), (b), and (d) honestly report <span className="font-mono text-slate-300">UNAVAILABLE</span> until <code className="font-mono text-amber-300">CAPITAL_API_KEY</code> or <code className="font-mono text-amber-300">TWELVEDATA_API_KEY</code> is added on the server — no fake signals are ever generated.
            </p>
          </div>
        </div>
      )}

      {/* 4 Symbol Scanner Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {loading && results.length === 0
          ? ['XAUUSD', 'US100', 'EURUSD', 'GBPUSD'].map((sym) => (
              <div
                key={sym}
                className="h-64 animate-pulse rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5"
              />
            ))
          : results.map((res) => {
              const statusColor =
                res.status === 'ready'
                  ? 'text-emerald-400'
                  : res.status === 'developing'
                  ? 'text-amber-300'
                  : 'text-slate-400';

              const statusLabel =
                res.status === 'ready'
                  ? 'A+ SETUP READY'
                  : res.status === 'developing'
                  ? 'DEVELOPING'
                  : res.status === 'data_unavailable'
                  ? 'DATA UNAVAILABLE'
                  : 'NO SETUP';

              return (
                <article
                  key={res.symbol}
                  className="flex flex-col justify-between rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 space-y-4"
                >
                  <div className="space-y-4">
                    {/* Card Top Row */}
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--term-border)] pb-3">
                      <div className="flex items-baseline gap-2.5">
                        <h3 className="font-mono text-base font-bold text-white">
                          {res.symbol}
                        </h3>
                        <span className="text-xs text-slate-400">
                          {SYMBOL_META[res.symbol].name}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-200 tabular">
                          {fmtPrice(res.latestPrice, res.symbol)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        {res.status !== 'data_unavailable' && (
                          <>
                            <span className="text-slate-400 tabular">{res.score}/4</span>
                            <span className="text-slate-600">·</span>
                          </>
                        )}
                        <span className={`font-bold ${statusColor}`}>{statusLabel}</span>
                      </div>
                    </div>

                    {/* 4 Steps Checklist */}
                    <div className="space-y-2.5">
                      {res.steps.map((step) => (
                        <div
                          key={step.key}
                          className="flex items-start gap-2.5 text-xs"
                        >
                          {step.passed ? (
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              className="mt-0.5 h-4 w-4 shrink-0 text-slate-600"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-200">
                              ({step.key}) {step.label}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                              {step.detail}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Tie-breaker & Stop-Loss Readout */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--term-border)] pt-3 font-mono text-[11px] tabular">
                      <span className="text-slate-400">
                        Fib OTE (62–79% Tie-Breaker):{' '}
                        <strong
                          className={
                            res.oteTieBreaker ? 'text-emerald-400' : 'text-slate-400'
                          }
                        >
                          {res.fibOte
                            ? res.oteTieBreaker
                              ? 'ALIGNED BONUS'
                              : 'Not in OTE'
                            : '--'}
                        </strong>
                      </span>
                      <span className="text-slate-400">
                        Sweep-Wick SL:{' '}
                        <strong className="text-rose-300">
                          {fmtPrice(res.suggestedStopBeyondSweepWick, res.symbol)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Action Row */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--term-border)] pt-3">
                    <button
                      type="button"
                      onClick={() => onInspectSymbolOnChart(res.symbol)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/15 px-3 py-1.5 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/25 whitespace-nowrap shrink-0"
                    >
                      <span>Open Chart</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onLogSetup({
                          pair: res.symbol,
                          side: res.direction === 'bearish' ? 'Short' : 'Long',
                          strategy: res.trigger.triggerType === 'CRT_CLOSE_INSIDE' ? 'CRT' : 'ICT',
                          entry: res.trigger.entryReference ?? res.latestPrice ?? undefined,
                          sl: res.suggestedStopBeyondSweepWick ?? undefined,
                          thesis: res.steps.map((s) => `(${s.key}) ${s.detail}`).join(' | '),
                        })
                      }
                      className="rounded-lg border border-[var(--term-border-strong)] bg-[var(--term-bg)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:text-white whitespace-nowrap shrink-0"
                    >
                      Prefill Journal
                    </button>

                    <button
                      type="button"
                      onClick={() => onAskCoachSetup(res)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:text-white whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                      <span>Ask Coach</span>
                    </button>
                  </div>
                </article>
              );
            })}
      </div>
    </div>
  );
};
