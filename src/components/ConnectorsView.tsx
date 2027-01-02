'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { SymbolMapping, WebhookLogEntry } from '@/types/terminal';

interface ConnectorsViewProps {
  symbolMap: SymbolMapping[];
  onAddMapping: (tv: string, mt5: string) => void;
  onDeleteMapping: (index: number) => void;
  onToast: (msg: string, isError?: boolean) => void;
}

const WEBHOOK_SYMBOLS = ['XAUUSD', 'US100', 'EURUSD', 'GBPUSD', 'NAS100'] as const;

const PYTHON_BRIDGE_SNIPPET = `# APEX ICT Terminal — Demo-Only MT5 Signal Logger (FastAPI)
# Receives verified webhook payloads and logs them for demo review.
# Does NOT place live broker orders.

import hmac
import hashlib
import os
from datetime import datetime, timezone
from fastapi import FastAPI, Header, HTTPException, Request

app = FastAPI(title="APEX ICT Demo Webhook Receiver")
WEBHOOK_SECRET = os.environ["MT5_WEBHOOK_SECRET"]

@app.post("/webhook/mt5-demo")
async def receive_signal(
    request: Request,
    x_apex_signature: str = Header(default=""),
):
    raw_body = await request.body()
    expected = hmac.new(
        WEBHOOK_SECRET.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(x_apex_signature, expected):
        raise HTTPException(status_code=401, detail="Invalid signature")

    payload = await request.json()
    return {
        "status": "logged_demo_only",
        "received_at": datetime.now(timezone.utc).isoformat(),
        "symbol": payload.get("mt5_symbol") or payload.get("symbol"),
        "action": payload.get("action"),
        "order_placed": False,
    }`;

export const ConnectorsView: React.FC<ConnectorsViewProps> = ({
  symbolMap,
  onAddMapping,
  onDeleteMapping,
  onToast,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<string>('XAUUSD');
  const [selectedAction, setSelectedAction] = useState<'buy' | 'sell'>('buy');
  const [lotSize, setLotSize] = useState('0.25');
  const [tvInput, setTvInput] = useState('');
  const [mt5Input, setMt5Input] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const [logs, setLogs] = useState<WebhookLogEntry[]>([]);
  const [secretConfigured, setSecretConfigured] = useState(false);
  const [persistenceMode, setPersistenceMode] = useState<'supabase' | 'memory'>('memory');
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [sendingTest, setSendingTest] = useState(false);

  const fetchServerLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await fetch('/api/webhooks/mt5', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        secretConfigured: boolean;
        persistence: 'supabase' | 'memory';
        signals: WebhookLogEntry[];
      };
      setSecretConfigured(Boolean(json.secretConfigured));
      setPersistenceMode(json.persistence === 'supabase' ? 'supabase' : 'memory');
      setLogs(Array.isArray(json.signals) ? json.signals : []);
    } catch {
      // Ignore transient error
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    void fetchServerLogs();
  }, [fetchServerLogs]);

  const mappedMt5Symbol = useMemo(() => {
    const match = symbolMap.find(
      (m) => m.tv.toUpperCase() === selectedSymbol.toUpperCase()
    );
    return match ? match.mt5 : selectedSymbol;
  }, [symbolMap, selectedSymbol]);

  const payloadPreview = useMemo(
    () =>
      JSON.stringify(
        {
          secret: '{{YOUR_MT5_WEBHOOK_SECRET}}',
          alert_id: `tv_${selectedSymbol.toLowerCase()}_{{timenow}}`,
          symbol: selectedSymbol,
          mt5_symbol: mappedMt5Symbol,
          action: selectedAction,
          lot_size: Number(lotSize) || 0.25,
          strategy: 'ICT 4-Step Setup',
          execution_mode: 'demo_log_only',
        },
        null,
        2
      ),
    [selectedSymbol, mappedMt5Symbol, selectedAction, lotSize]
  );

  const handleSendRealDemoSignal = async () => {
    setSendingTest(true);
    try {
      const res = await fetch('/api/webhooks/mt5', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_id: `demo_${Date.now()}`,
          symbol: selectedSymbol,
          mt5_symbol: mappedMt5Symbol,
          action: selectedAction,
          lot_size: Number(lotSize) || 0.25,
          strategy: 'ICT 4-Step Setup',
          demo_preview_test: true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        signal?: WebhookLogEntry;
      };

      if (!res.ok) {
        onToast(
          json.error ||
            'Endpoint requires valid MT5_WEBHOOK_SECRET header/signature from TradingView.',
          true
        );
        return;
      }

      if (json.signal) {
        setLogs((prev) => [json.signal!, ...prev].slice(0, 30));
      }
      onToast(
        `Logged ${selectedAction.toUpperCase()} demo signal for ${selectedSymbol} (${mappedMt5Symbol}) via POST /api/webhooks/mt5.`
      );
    } catch {
      onToast('Could not reach /api/webhooks/mt5.', true);
    } finally {
      setSendingTest(false);
    }
  };

  const handleAddMapping = (e: React.FormEvent) => {
    e.preventDefault();
    const tv = tvInput.trim().toUpperCase();
    const mt5 = mt5Input.trim();
    if (!tv || !mt5) {
      onToast('Enter both a TradingView symbol and an MT5 broker symbol.', true);
      return;
    }
    onAddMapping(tv, mt5);
    setTvInput('');
    setMt5Input('');
  };

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(payloadPreview);
      setCopiedPayload(true);
      onToast('Copied TradingView webhook JSON template.');
      window.setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      onToast('Clipboard unavailable in this browser context.', true);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(PYTHON_BRIDGE_SNIPPET);
      setCopiedScript(true);
      onToast('Copied Python FastAPI MT5 bridge script.');
      window.setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      onToast('Clipboard unavailable in this browser context.', true);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Endpoint Status & Demo-Only Safety Notice */}
      <div className="flex flex-col gap-2 rounded-xl border border-amber-500/35 bg-[var(--term-card)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          {secretConfigured ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          )}
          <div>
            <p className="text-xs font-semibold text-white">
              Live Demo Signal Endpoint Active — Never Places Broker Orders
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
              Endpoint:{' '}
              <code className="rounded bg-[var(--term-bg)] px-1.5 py-0.5 font-mono text-[10px] text-blue-300">
                POST /api/webhooks/mt5
              </code>{' '}
              · Auth:{' '}
              <strong className={secretConfigured ? 'text-emerald-400' : 'text-amber-300'}>
                {secretConfigured
                  ? 'MT5_WEBHOOK_SECRET Active (HMAC-SHA256 / Secret)'
                  : 'Local Preview Mode (Set MT5_WEBHOOK_SECRET in Vercel for production)'}
              </strong>{' '}
              · Storage: <span className="font-mono text-slate-300">{persistenceMode}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Top Grid: Webhook Config + Symbol Mapping */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                TradingView → MT5 Demo Webhook Config
              </h2>
              <p className="text-xs text-slate-400">
                Verifies HMAC-SHA256 (`x-apex-signature`) or shared secret, deduplicates `alert_id`, and logs demo signals only
              </p>
            </div>
            <span className="font-mono text-[11px] text-amber-300">demo_log_only</span>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label
                  htmlFor="wh-symbol-select"
                  className="mb-1 block text-[11px] font-medium text-slate-400"
                >
                  TV Symbol
                </label>
                <select
                  id="wh-symbol-select"
                  value={selectedSymbol}
                  onChange={(e) => setSelectedSymbol(e.target.value)}
                  className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 text-xs text-slate-200 focus:border-blue-500/60 focus:outline-none"
                >
                  {WEBHOOK_SYMBOLS.map((sym) => (
                    <option key={sym} value={sym}>
                      {sym}
                    </option>
                  ))}
                  {symbolMap
                    .filter((m) => !(WEBHOOK_SYMBOLS as readonly string[]).includes(m.tv))
                    .map((m) => (
                      <option key={m.tv} value={m.tv}>
                        {m.tv}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="wh-action-select"
                  className="mb-1 block text-[11px] font-medium text-slate-400"
                >
                  Action
                </label>
                <select
                  id="wh-action-select"
                  value={selectedAction}
                  onChange={(e) => setSelectedAction(e.target.value as 'buy' | 'sell')}
                  className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 text-xs text-slate-200 focus:border-blue-500/60 focus:outline-none"
                >
                  <option value="buy">Buy (Long)</option>
                  <option value="sell">Sell (Short)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="wh-lot-input"
                  className="mb-1 block text-[11px] font-medium text-slate-400"
                >
                  Demo Lots
                </label>
                <input
                  id="wh-lot-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="100"
                  value={lotSize}
                  onChange={(e) => setLotSize(e.target.value)}
                  className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-slate-200 focus:border-blue-500/60 focus:outline-none"
                />
              </div>

              <div>
                <span className="mb-1 block text-[11px] font-medium text-slate-400">
                  MT5 Broker Symbol
                </span>
                <div className="flex h-[34px] items-center rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 font-mono text-xs font-semibold text-emerald-400">
                  {mappedMt5Symbol}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">
                  TradingView Alert JSON Template (Keep secret in server env <code className="font-mono text-slate-300">MT5_WEBHOOK_SECRET</code>)
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyPayload()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-400 hover:text-blue-300"
                >
                  {copiedPayload ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy JSON</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                {payloadPreview}
              </pre>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-slate-500">
                Sends a real HTTP POST to <code className="font-mono text-slate-400">/api/webhooks/mt5</code> (demo log only).
              </p>
              <button
                type="button"
                disabled={sendingTest}
                onClick={() => void handleSendRealDemoSignal()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{sendingTest ? 'Sending...' : 'Send Demo Signal to Endpoint'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Broker Symbol Mapping CRUD */}
        <section className="xl:col-span-5 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Broker Symbol Mapping</h2>
              <p className="text-xs text-slate-400">
                Translate TradingView tickers to your MT5 broker suffix (e.g. XAUUSD.raw)
              </p>
            </div>

            <div className="divide-y divide-[var(--term-border)] rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)]">
              {symbolMap.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-slate-500">
                  No symbol mappings configured yet.
                </p>
              ) : (
                symbolMap.map((row, idx) => (
                  <div
                    key={`${row.tv}-${row.mt5}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-semibold text-slate-200">{row.tv}</span>
                      <span className="text-slate-600">→</span>
                      <span className="text-emerald-400">{row.mt5}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMapping(idx)}
                      aria-label={`Delete mapping ${row.tv}`}
                      className="rounded p-1 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <form
            onSubmit={handleAddMapping}
            className="space-y-2.5 border-t border-[var(--term-border)] pt-3"
          >
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="TV (e.g. XAUUSD)"
                value={tvInput}
                onChange={(e) => setTvInput(e.target.value)}
                aria-label="TradingView symbol"
                className="rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none"
              />
              <input
                type="text"
                placeholder="MT5 (e.g. GOLD.i)"
                value={mt5Input}
                onChange={(e) => setMt5Input(e.target.value)}
                aria-label="MT5 broker symbol"
                className="rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--term-border-strong)] bg-[var(--term-elevated)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#1f2937]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Symbol Mapping</span>
            </button>
          </form>
        </section>
      </div>

      {/* Bottom Grid: Server Webhook Activity Feed + Python Bridge */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="xl:col-span-6 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Server Webhook Signal Log</h2>
              <p className="text-xs text-slate-400">
                Real signals received by <code className="font-mono text-slate-300">/api/webhooks/mt5</code> (order_placed: false)
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchServerLogs()}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--term-border)] bg-[var(--term-bg)] px-4 py-8 text-center text-xs text-slate-500">
              No webhook signals logged yet. Click <span className="text-slate-300">Send Demo Signal to Endpoint</span> above to test end-to-end delivery.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--term-border)] text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Symbol</th>
                    <th className="px-3 py-2">Side</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--term-border)]">
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-400 tabular whitespace-nowrap">
                        {entry.ts}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                        {entry.symbol} → <span className="text-emerald-400">{entry.mt5Symbol}</span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`font-mono text-[11px] font-semibold uppercase ${
                            entry.action === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-300">{entry.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="xl:col-span-6 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Python FastAPI MT5 Bridge (Demo Logger)
              </h2>
              <p className="text-xs text-slate-400">
                Reference local receiver with HMAC-SHA256 verification
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyScript()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border-strong)] bg-[var(--term-elevated)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:text-white whitespace-nowrap shrink-0"
            >
              {copiedScript ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Script</span>
                </>
              )}
            </button>
          </div>

          <pre className="max-h-72 overflow-auto rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
            {PYTHON_BRIDGE_SNIPPET}
          </pre>
        </section>
      </div>
    </div>
  );
};
