'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarClock,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  EconomicCalendarResponse,
  EconomicImpact,
} from '@/lib/calendar/events';
import { CORE_SYMBOLS, SYMBOL_META, type WatchlistResponse } from '@/types/market';
import type { AlertCondition, CoreSymbol, PriceAlert } from '@/types/terminal';

interface AlertsCalendarViewProps {
  alerts: PriceAlert[];
  onAddAlert: (
    symbol: CoreSymbol,
    condition: AlertCondition,
    targetPrice: number,
    note: string
  ) => void;
  onToggleAlert: (id: string) => void;
  onResetAlert: (id: string) => void;
  onDeleteAlert: (id: string) => void;
  onTriggerAlert: (id: string, livePrice: number) => void;
  onToast: (msg: string, isError?: boolean) => void;
}

export const AlertsCalendarView: React.FC<AlertsCalendarViewProps> = ({
  alerts,
  onAddAlert,
  onToggleAlert,
  onResetAlert,
  onDeleteAlert,
  onTriggerAlert,
  onToast,
}) => {
  const [symbol, setSymbol] = useState<CoreSymbol>('XAUUSD');
  const [condition, setCondition] = useState<AlertCondition>('above');
  const [targetPrice, setTargetPrice] = useState('');
  const [note, setNote] = useState('');
  const [notifPermission, setNotifPermission] = useState<string>('default');

  const [watchlist, setWatchlist] = useState<WatchlistResponse | null>(null);
  const [calendar, setCalendar] = useState<EconomicCalendarResponse | null>(null);
  const [loadingCal, setLoadingCal] = useState(true);
  const [impactFilter, setImpactFilter] = useState<'all' | 'high' | 'medium_plus'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifPermission(window.Notification.permission);
    }
  }, []);

  const fetchCalendar = useCallback(async () => {
    setLoadingCal(true);
    try {
      const res = await fetch('/api/calendar', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as EconomicCalendarResponse;
      setCalendar(json);
    } catch {
      setCalendar(null);
    } finally {
      setLoadingCal(false);
    }
  }, []);

  const checkWatchlistAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/market/watchlist', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as WatchlistResponse;
      setWatchlist(json);

      // Evaluate active untriggered alerts strictly against real non-null quotes
      for (const alert of alerts) {
        if (!alert.active || alert.triggeredAt) continue;
        const quote = json.quotes.find((q) => q.symbol === alert.symbol);
        if (!quote || quote.price === null || !Number.isFinite(quote.price)) continue;

        const crossed =
          (alert.condition === 'above' && quote.price >= alert.targetPrice) ||
          (alert.condition === 'below' && quote.price <= alert.targetPrice);

        if (crossed) {
          onTriggerAlert(alert.id, quote.price);
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            window.Notification.permission === 'granted'
          ) {
            try {
              new window.Notification(`APEX Price Alert: ${alert.symbol}`, {
                body: `${alert.symbol} hit ${quote.price} (${alert.condition} ${alert.targetPrice})${alert.note ? ` — ${alert.note}` : ''}`,
              });
            } catch {
              // Ignore notification restrictions
            }
          }
        }
      }
    } catch {
      // Ignore transient poll errors
    }
  }, [alerts, onTriggerAlert]);

  useEffect(() => {
    void fetchCalendar();
  }, [fetchCalendar]);

  useEffect(() => {
    void checkWatchlistAlerts();
    const timer = window.setInterval(() => {
      void checkWatchlistAlerts();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [checkWatchlistAlerts]);

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onToast('Browser notifications are not supported on this device.', true);
      return;
    }
    const perm = await window.Notification.requestPermission();
    setNotifPermission(perm);
    onToast(
      perm === 'granted'
        ? 'Desktop/mobile price alert notifications enabled.'
        : 'Browser notification permission was not granted.',
      perm !== 'granted'
    );
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(targetPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onToast('Enter a valid target price greater than 0.', true);
      return;
    }
    onAddAlert(symbol, condition, parsed, note.trim());
    setTargetPrice('');
    setNote('');
  };

  const filteredEvents = useMemo(() => {
    const events = calendar?.events ?? [];
    return events.filter((ev) => {
      if (impactFilter === 'high' && ev.impact !== 'High') return false;
      if (impactFilter === 'medium_plus' && ev.impact !== 'High' && ev.impact !== 'Medium') {
        return false;
      }
      if (currencyFilter !== 'ALL' && ev.country !== currencyFilter) return false;
      return true;
    });
  }, [calendar, impactFilter, currencyFilter]);

  const impactColor = (imp: EconomicImpact) => {
    if (imp === 'High') return 'text-rose-400 font-bold';
    if (imp === 'Medium') return 'text-amber-300 font-semibold';
    return 'text-slate-400';
  };

  return (
    <div className="space-y-5">
      {/* Active High-Impact Red Folder Warning Banner */}
      {calendar?.warning.hasImminentHighImpact && (
        <section
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-500/50 bg-rose-500/10 px-4 py-3.5"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-rose-300">
              High-Impact News Window Active (±30 min)
            </h2>
            <p className="text-xs text-rose-100">
              {calendar.warning.imminentEvents
                .map((e) => `${e.country} ${e.title} (${e.harareTimeLabel})`)
                .join(' · ')}
            </p>
            <p className="text-[11px] text-rose-200/80">
              Avoid opening fresh market orders during Red Folder news releases to prevent spread widening and slippage.
            </p>
          </div>
        </section>
      )}

      {/* Main Split: Price Alerts (5 cols) + Economic Calendar (7 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Price Alerts Panel */}
        <section className="xl:col-span-5 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-white">Price Alerts</h2>
                <p className="text-[11px] text-slate-400">
                  Evaluated every 30s against live watchlist quotes
                </p>
              </div>
            </div>

            {notifPermission !== 'granted' && (
              <button
                type="button"
                onClick={() => void handleRequestNotifications()}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--term-border-strong)] bg-[var(--term-bg)] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
              >
                <Bell className="h-3 w-3" aria-hidden="true" />
                <span>Enable Push</span>
              </button>
            )}
          </div>

          <form onSubmit={handleCreateAlert} className="space-y-3 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-3.5">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="alert-sym" className="block text-[10px] text-slate-400 mb-1">
                  Symbol
                </label>
                <select
                  id="alert-sym"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value as CoreSymbol)}
                  className="w-full rounded-md border border-[var(--term-border)] bg-[var(--term-card)] px-2 py-1.5 font-mono text-xs text-white"
                >
                  {CORE_SYMBOLS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="alert-cond" className="block text-[10px] text-slate-400 mb-1">
                  Condition
                </label>
                <select
                  id="alert-cond"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as AlertCondition)}
                  className="w-full rounded-md border border-[var(--term-border)] bg-[var(--term-card)] px-2 py-1.5 text-xs text-white"
                >
                  <option value="above">Price Above ≥</option>
                  <option value="below">Price Below ≤</option>
                </select>
              </div>

              <div>
                <label htmlFor="alert-price" className="block text-[10px] text-slate-400 mb-1">
                  Target Price
                </label>
                <input
                  id="alert-price"
                  type="number"
                  step="any"
                  required
                  placeholder={symbol === 'XAUUSD' ? '2650.00' : '1.0550'}
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="w-full rounded-md border border-[var(--term-border)] bg-[var(--term-card)] px-2.5 py-1.5 font-mono text-xs text-white placeholder:text-slate-600"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Optional note (e.g. 4H OB tap / PDH sweep)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-label="Alert note"
                className="min-w-0 flex-1 rounded-md border border-[var(--term-border)] bg-[var(--term-card)] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Alert</span>
              </button>
            </div>
          </form>

          {/* Active & Triggered Alerts List */}
          <div className="space-y-2">
            {alerts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--term-border)] bg-[var(--term-bg)] px-4 py-8 text-center text-xs text-slate-500">
                No price alerts configured yet. Add key HTF Order Block, FVG, or PDH/PDL levels above.
              </div>
            ) : (
              <div className="divide-y divide-[var(--term-border)] rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)]">
                {alerts.map((al) => {
                  const liveQuote = watchlist?.quotes.find((q) => q.symbol === al.symbol);
                  const livePriceStr =
                    liveQuote && liveQuote.price !== null
                      ? liveQuote.price.toFixed(SYMBOL_META[al.symbol].decimals)
                      : '--';

                  return (
                    <div
                      key={al.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-mono">
                          <span className="font-bold text-white">{al.symbol}</span>
                          <span className="text-slate-400">
                            {al.condition === 'above' ? '≥' : '≤'}{' '}
                            <strong className="text-blue-300">
                              {al.targetPrice.toFixed(SYMBOL_META[al.symbol].decimals)}
                            </strong>
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Live: {livePriceStr}
                          </span>
                        </div>
                        {al.note && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">
                            {al.note}
                          </p>
                        )}
                        <p className="mt-0.5 font-mono text-[10px]">
                          {al.triggeredAt ? (
                            <span className="text-emerald-400">
                              Triggered at {al.triggeredPrice} · {al.triggeredAt.slice(11, 19)} UTC
                            </span>
                          ) : al.active ? (
                            <span className="text-slate-400">Watching live feed</span>
                          ) : (
                            <span className="text-slate-500">Paused</span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {al.triggeredAt ? (
                          <button
                            type="button"
                            onClick={() => onResetAlert(al.id)}
                            aria-label={`Reset alert for ${al.symbol}`}
                            className="rounded border border-[var(--term-border)] px-2 py-1 text-[10px] text-slate-300 hover:text-white"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleAlert(al.id)}
                            className={`rounded border px-2 py-1 text-[10px] font-medium ${
                              al.active
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                : 'border-[var(--term-border)] bg-[var(--term-card)] text-slate-400'
                            }`}
                          >
                            {al.active ? 'On' : 'Paused'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteAlert(al.id)}
                          aria-label={`Delete alert for ${al.symbol}`}
                          className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Economic Calendar Panel */}
        <section className="xl:col-span-7 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-white">
                  Economic Calendar (Africa/Harare CAT)
                </h2>
                <p className="text-[11px] text-slate-400">
                  Source:{' '}
                  {calendar?.source === 'finnhub'
                    ? 'Finnhub'
                    : calendar?.source === 'forexfactory'
                    ? 'ForexFactory Weekly Feed'
                    : 'Unavailable'}
                  {calendar?.warning.nextHighImpact
                    ? ` · Next Red Folder: ${calendar.warning.nextHighImpact.country} ${calendar.warning.nextHighImpact.title} (${calendar.warning.nextHighImpact.harareTimeLabel})`
                    : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void fetchCalendar()}
              disabled={loadingCal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingCal ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All Impact' },
                  { id: 'high', label: 'Red Folder Only' },
                  { id: 'medium_plus', label: 'Medium+' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setImpactFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                    impactFilter === f.id
                      ? 'bg-blue-600/25 text-blue-300 border border-blue-500/45'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1">
              {['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'CAD'].map((ccy) => (
                <button
                  key={ccy}
                  type="button"
                  onClick={() => setCurrencyFilter(ccy)}
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition ${
                    currencyFilter === ccy
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ccy}
                </button>
              ))}
            </div>
          </div>

          {calendar?.notice && (
            <p className="text-[11px] text-slate-400">{calendar.notice}</p>
          )}

          {/* Events Table */}
          <div className="overflow-x-auto rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)]">
            {loadingCal && !calendar ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Loading real economic events...
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No matching economic events found for this filter.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--term-border)] font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Harare (CAT)</th>
                    <th className="px-3 py-2.5">CCY</th>
                    <th className="px-3 py-2.5">Impact</th>
                    <th className="px-3 py-2.5">Event</th>
                    <th className="px-3 py-2.5 text-right">Forecast</th>
                    <th className="px-3 py-2.5 text-right">Previous</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--term-border)]">
                  {filteredEvents.slice(0, 40).map((ev) => (
                    <tr
                      key={ev.id}
                      className={
                        ev.impact === 'High'
                          ? 'bg-rose-500/[0.04] hover:bg-rose-500/[0.08]'
                          : 'hover:bg-[var(--term-elevated)]/50'
                      }
                    >
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300 tabular whitespace-nowrap">
                        {ev.harareTimeLabel}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-white whitespace-nowrap">
                        {ev.country}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        <span className={impactColor(ev.impact)}>{ev.impact}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-200">{ev.title}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-300 tabular whitespace-nowrap">
                        {ev.forecast}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-400 tabular whitespace-nowrap">
                        {ev.previous}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
