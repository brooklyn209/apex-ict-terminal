'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { fmtMoney, fmtR } from '@/lib/analytics';
import {
  OLD_APP_EXPORT_SNIPPET,
  buildWorkspaceBackup,
  deduplicateTrades,
  parseLegacyOrBackupJson,
  parseTradesCsv,
} from '@/lib/migration';
import type {
  CsvParseResult,
  ParsedBackupPreview,
  WorkspaceSnapshot,
} from '@/lib/migration';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import type { Trade } from '@/types/terminal';

interface DataMigrationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail: string | null;
  isSyncingCloud: boolean;
  snapshot: WorkspaceSnapshot;
  onOpenAuth: () => void;
  onPushLocalToCloud: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onApplyJsonImport: (
    parsed: ParsedBackupPreview,
    skipDuplicates: boolean
  ) => Promise<void>;
  onApplyCsvImport: (tradesToAdd: Trade[]) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

export const DataMigrationDrawer: React.FC<DataMigrationDrawerProps> = ({
  isOpen,
  onClose,
  userEmail,
  isSyncingCloud,
  snapshot,
  onOpenAuth,
  onPushLocalToCloud,
  onSignOut,
  onApplyJsonImport,
  onApplyCsvImport,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'json' | 'csv'>('json');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [showLegacyHelper, setShowLegacyHelper] = useState(false);

  // JSON import state
  const [jsonPaste, setJsonPaste] = useState('');
  const [jsonPreview, setJsonPreview] = useState<ParsedBackupPreview | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [skipJsonDupes, setSkipJsonDupes] = useState(true);
  const [importingJson, setImportingJson] = useState(false);

  // CSV import state
  const [csvResult, setCsvResult] = useState<CsvParseResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [skipCsvDupes, setSkipCsvDupes] = useState(true);
  const [importingCsv, setImportingCsv] = useState(false);

  const jsonFileRef = useRef<HTMLInputElement | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  const jsonDedup = useMemo(() => {
    if (!jsonPreview) return null;
    return deduplicateTrades(snapshot.trades, jsonPreview.trades);
  }, [jsonPreview, snapshot.trades]);

  const csvDedup = useMemo(() => {
    if (!csvResult) return null;
    return deduplicateTrades(snapshot.trades, csvResult.trades);
  }, [csvResult, snapshot.trades]);

  if (!isOpen) return null;

  const supabaseConfigured = isSupabaseConfigured();

  const handleDownloadBackupJson = () => {
    const payload = buildWorkspaceBackup(snapshot);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apex-ict-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('Downloaded full APEX ICT workspace backup (JSON).');
  };

  const handleCopyLegacySnippet = async () => {
    try {
      await navigator.clipboard.writeText(OLD_APP_EXPORT_SNIPPET);
      setCopiedSnippet(true);
      onToast('Copied legacy localStorage exporter snippet.');
      window.setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      onToast('Clipboard unavailable in this browser context.', true);
    }
  };

  const parseJsonInput = (text: string) => {
    setJsonError(null);
    if (!text.trim()) {
      setJsonPreview(null);
      return;
    }
    try {
      const parsed = parseLegacyOrBackupJson(text);
      setJsonPreview(parsed);
    } catch (err) {
      setJsonPreview(null);
      setJsonError(err instanceof Error ? err.message : 'Failed to parse JSON.');
    }
  };

  const handleJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setJsonError('JSON backup file must be under 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setJsonPaste(content);
      parseJsonInput(content);
    };
    reader.readAsText(file);
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCsvError(null);
    if (file.size > 5 * 1024 * 1024) {
      setCsvError('CSV file must be under 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      try {
        const res = parseTradesCsv(content);
        setCsvResult(res);
      } catch (err) {
        setCsvResult(null);
        setCsvError(err instanceof Error ? err.message : 'Could not parse CSV.');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmJsonImport = async () => {
    if (!jsonPreview) return;
    setImportingJson(true);
    try {
      await onApplyJsonImport(jsonPreview, skipJsonDupes);
      setJsonPreview(null);
      setJsonPaste('');
      onClose();
    } finally {
      setImportingJson(false);
    }
  };

  const handleConfirmCsvImport = async () => {
    if (!csvResult || !csvDedup) return;
    const toImport = skipCsvDupes ? csvDedup.uniqueIncoming : csvResult.trades;
    if (toImport.length === 0) {
      onToast('All rows in this CSV are already in your journal.');
      return;
    }
    setImportingCsv(true);
    try {
      await onApplyCsvImport(toImport);
      setCsvResult(null);
      onClose();
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cloud Sync & Data Migration"
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[2px]"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#334155] bg-[#111827] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1f2937] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/40 bg-blue-500/15 text-blue-400">
              <Database className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Cloud Sync &amp; Data Import</h2>
              <p className="text-[11px] text-slate-400">
                Supabase persistence, legacy localStorage JSON exporter/importer &amp; CSV upload
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync and import drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#162032] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Cloud Status Card */}
          <section className="rounded-xl border border-[#1f2937] bg-[#0a0e17] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud
                  className={`h-4 w-4 ${
                    userEmail ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-white">
                  {userEmail
                    ? `Signed in · ${userEmail}`
                    : supabaseConfigured
                    ? 'Supabase Ready · Sign In to Sync'
                    : 'Local Mode · Browser Storage Active'}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-lg border border-[#334155] bg-[#162032] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:text-white whitespace-nowrap shrink-0"
              >
                {userEmail
                  ? 'Account'
                  : supabaseConfigured
                  ? 'Sign In / Sign Up'
                  : 'Setup Guide'}
              </button>
            </div>

            {userEmail ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1f2937] pt-3">
                <p className="text-[11px] text-slate-400">
                  Changes sync automatically to Postgres &amp; private screenshot Storage.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSyncingCloud}
                    onClick={() => void onPushLocalToCloud()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-blue-300 transition hover:bg-blue-500/25 disabled:opacity-50"
                  >
                    <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSyncingCloud ? 'Syncing...' : 'Push Local to Cloud'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="rounded-lg border border-[#1f2937] px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-rose-300"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-400">
                Export or import your full journal and 11-month study progress at any time.
                Once signed into Supabase, imported trades and screenshots sync automatically
                across devices.
              </p>
            )}
          </section>

          {/* 2. One-Click Full Workspace Backup */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1f2937] bg-[#0a0e17] p-4">
            <div>
              <h3 className="text-xs font-semibold text-white">Export Full Backup (JSON)</h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Includes {snapshot.trades.length} trades, 11-month roadmap progress,
                checklist, notes, flashcards, and MT5 symbol map.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackupJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
          </section>

          {/* 3. Import Switcher (JSON vs CSV) */}
          <section className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#1f2937] bg-[#0a0e17] p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('json')}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 font-semibold transition ${
                  activeTab === 'json'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Old JSON</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('csv')}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 font-semibold transition ${
                  activeTab === 'csv'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Trades CSV</span>
              </button>
            </div>

            {activeTab === 'json' ? (
              <div className="space-y-3.5">
                {/* Legacy HTML App Exporter Helper */}
                <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLegacyHelper((v) => !v)}
                      className="text-left text-xs font-semibold text-blue-300 hover:text-blue-200"
                    >
                      {showLegacyHelper ? 'Hide' : 'How to export'} from your old single-file
                      HTML app
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyLegacySnippet()}
                      className="inline-flex items-center gap-1 rounded border border-[#334155] bg-[#162032] px-2 py-1 text-[11px] font-medium text-slate-200 hover:text-white"
                    >
                      {copiedSnippet ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy Exporter</span>
                        </>
                      )}
                    </button>
                  </div>

                  {showLegacyHelper && (
                    <div className="space-y-2 text-[11px] text-slate-400">
                      <p>
                        Open your old{' '}
                        <code className="font-mono text-slate-300">index.html</code> tab,
                        open DevTools Console, paste this snippet, and press Enter to
                        download <code className="font-mono text-slate-300">apex-ict-legacy-export.json</code>:
                      </p>
                      <pre className="overflow-x-auto rounded border border-[#1f2937] bg-[#111827] p-2.5 font-mono text-[10px] text-slate-300">
                        {OLD_APP_EXPORT_SNIPPET}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Upload or Paste JSON */}
                <input
                  ref={jsonFileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleJsonFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => jsonFileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#334155] bg-[#0a0e17] px-4 py-4 text-xs font-medium text-slate-300 transition hover:border-blue-500/60 hover:text-white"
                >
                  <Upload className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <span>Choose JSON Backup File (.json)</span>
                </button>

                <div>
                  <label
                    htmlFor="json-paste-input"
                    className="mb-1 block text-[11px] font-medium text-slate-400"
                  >
                    Or paste JSON directly
                  </label>
                  <textarea
                    id="json-paste-input"
                    rows={4}
                    value={jsonPaste}
                    onChange={(e) => {
                      setJsonPaste(e.target.value);
                      parseJsonInput(e.target.value);
                    }}
                    placeholder='{"apex_ict_trades_v2": [...], "apex_ict_roadmap_v3": [...]}'
                    className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-blue-500/60 focus:outline-none"
                  />
                </div>

                {jsonError && (
                  <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {jsonError}
                  </p>
                )}

                {jsonPreview && jsonDedup && (
                  <div className="rounded-xl border border-blue-500/40 bg-[#0a0e17] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        Ready to Import (
                        {jsonPreview.sourceFormat === 'legacy_localstorage'
                          ? 'Legacy localStorage Dump'
                          : 'APEX Backup v2'}
                        )
                      </span>
                      <span className="font-mono text-[11px] text-blue-300">
                        {jsonDedup.uniqueIncoming.length} new trades
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded border border-[#1f2937] bg-[#111827] px-2.5 py-2">
                        <span className="text-slate-400">Trades in file: </span>
                        <span className="font-mono font-semibold text-white">
                          {jsonPreview.summary.tradesCount}
                        </span>
                        {jsonDedup.duplicateCount > 0 && (
                          <span className="ml-1 text-amber-300">
                            ({jsonDedup.duplicateCount} dupes)
                          </span>
                        )}
                      </div>
                      <div className="rounded border border-[#1f2937] bg-[#111827] px-2.5 py-2">
                        <span className="text-slate-400">Roadmap: </span>
                        <span className="font-mono font-semibold text-emerald-400">
                          {jsonPreview.summary.roadmapDoneCount}/
                          {jsonPreview.summary.roadmapTotalCount}
                        </span>
                      </div>
                      <div className="rounded border border-[#1f2937] bg-[#111827] px-2.5 py-2">
                        <span className="text-slate-400">Checklist / Notes: </span>
                        <span className="font-mono font-semibold text-white">
                          {jsonPreview.summary.checklistCount} / {jsonPreview.summary.notesCount}
                        </span>
                      </div>
                      <div className="rounded border border-[#1f2937] bg-[#111827] px-2.5 py-2">
                        <span className="text-slate-400">Cards / MT5 Map: </span>
                        <span className="font-mono font-semibold text-white">
                          {jsonPreview.summary.masteredCount} / {jsonPreview.summary.symbolMapCount}
                        </span>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={skipJsonDupes}
                        onChange={(e) => setSkipJsonDupes(e.target.checked)}
                        className="h-4 w-4 rounded border-[#334155] bg-[#111827] text-blue-600"
                      />
                      <span>Skip duplicate trades already present in journal</span>
                    </label>

                    <button
                      type="button"
                      disabled={importingJson}
                      onClick={() => void handleConfirmJsonImport()}
                      className="w-full rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {importingJson ? 'Importing Workspace...' : 'Confirm & Import JSON Backup'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                <p className="text-xs leading-relaxed text-slate-400">
                  Upload an APEX ICT Terminal CSV export or any broker/TradingView journal
                  CSV with <code className="font-mono text-slate-300">Date</code>,{' '}
                  <code className="font-mono text-slate-300">Pair/Symbol</code>,{' '}
                  <code className="font-mono text-slate-300">Side</code>,{' '}
                  <code className="font-mono text-slate-300">Entry</code>,{' '}
                  <code className="font-mono text-slate-300">Exit</code>, and{' '}
                  <code className="font-mono text-slate-300">PnL</code> columns.
                </p>

                <input
                  ref={csvFileRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => csvFileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#334155] bg-[#0a0e17] px-4 py-5 text-xs font-medium text-slate-300 transition hover:border-blue-500/60 hover:text-white"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Select Trades CSV File (.csv)</span>
                </button>

                {csvError && (
                  <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {csvError}
                  </p>
                )}

                {csvResult && csvDedup && (
                  <div className="rounded-xl border border-emerald-500/40 bg-[#0a0e17] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white">
                        Parsed {csvResult.trades.length} trade(s)
                      </span>
                      <span className="font-mono text-[11px] text-emerald-400">
                        {csvDedup.uniqueIncoming.length} new · {csvDedup.duplicateCount}{' '}
                        duplicates
                      </span>
                    </div>

                    {csvResult.skippedRows > 0 && (
                      <p className="text-[11px] text-amber-300">
                        Skipped {csvResult.skippedRows} incomplete row(s):{' '}
                        {csvResult.warnings.join(' ')}
                      </p>
                    )}

                    {/* Preview Table (first 5 rows) */}
                    <div className="overflow-x-auto rounded-lg border border-[#1f2937]">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-[#1f2937] bg-[#111827] text-[10px] uppercase text-slate-500">
                          <tr>
                            <th className="px-2.5 py-1.5">Date</th>
                            <th className="px-2.5 py-1.5">Pair</th>
                            <th className="px-2.5 py-1.5">Side</th>
                            <th className="px-2.5 py-1.5 text-right">R</th>
                            <th className="px-2.5 py-1.5 text-right">P&amp;L</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1f2937] font-mono tabular">
                          {csvResult.trades.slice(0, 5).map((t) => (
                            <tr key={t.id}>
                              <td className="px-2.5 py-1.5 text-slate-400">{t.date}</td>
                              <td className="px-2.5 py-1.5 font-semibold text-white">
                                {t.pair}
                              </td>
                              <td
                                className={`px-2.5 py-1.5 ${
                                  t.side === 'Long' ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {t.side}
                              </td>
                              <td className="px-2.5 py-1.5 text-right text-slate-300">
                                {fmtR(t.r)}
                              </td>
                              <td
                                className={`px-2.5 py-1.5 text-right ${
                                  t.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {fmtMoney(t.pnl)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={skipCsvDupes}
                        onChange={(e) => setSkipCsvDupes(e.target.checked)}
                        className="h-4 w-4 rounded border-[#334155] bg-[#111827] text-blue-600"
                      />
                      <span>Skip duplicate trades ({csvDedup.duplicateCount})</span>
                    </label>

                    <button
                      type="button"
                      disabled={importingCsv}
                      onClick={() => void handleConfirmCsvImport()}
                      className="w-full rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {importingCsv
                        ? 'Importing Trades...'
                        : `Import ${
                            skipCsvDupes
                              ? csvDedup.uniqueIncoming.length
                              : csvResult.trades.length
                          } Trade(s) into Journal`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
