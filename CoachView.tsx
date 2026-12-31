'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { computeChecklistScore, computeDashboardKPIs, fmtMoney, fmtR } from '@/lib/analytics';
import type { FourStepSetupResult } from '@/lib/indicators/ictEngine';
import type { KillzoneStatusSnapshot } from '@/lib/killzones';
import type { WatchlistResponse } from '@/types/market';
import type {
  ChecklistItem,
  CoachMessage,
  DailyRoutineState,
  PendingCoachImage,
  RoadmapMonth,
  StreakData,
  Trade,
} from '@/types/terminal';

export interface QueuedCoachPrompt {
  id: number;
  text: string;
  image?: PendingCoachImage | null;
}

interface CoachViewProps {
  messages: CoachMessage[];
  trades: Trade[];
  roadmap: RoadmapMonth[];
  checklist: ChecklistItem[];
  dailyRoutine: DailyRoutineState;
  streak: StreakData;
  killzoneStatus: KillzoneStatusSnapshot;
  pendingImage: PendingCoachImage | null;
  onSetPendingImage: (img: PendingCoachImage | null) => void;
  onUpdateMessages: (updater: (prev: CoachMessage[]) => CoachMessage[]) => void;
  onClearChat: () => void;
  onToast: (msg: string, isError?: boolean) => void;
  queuedPrompt: QueuedCoachPrompt | null;
  onConsumeQueuedPrompt: () => void;
}

const QUICK_PROMPTS = [
  {
    label: 'Audit my losses',
    prompt:
      'Audit all my losing trades in the journal. Identify recurring ICT/SMC/CRT mistakes, emotion leaks, killzone mismatches, and give me 3 concrete rules to fix them this week.',
  },
  {
    label: 'Review live scanner',
    prompt:
      'Inspect the real live watchlist and 4-step ICT/SMC/CRT scanner snapshot in my context. Tell me which symbol is closest to an A+ setup, or tell me honestly if live feeds are offline.',
  },
  {
    label: 'What should I study next?',
    prompt:
      'Look at my 11-Month Roadmap progress, daily routine, and recent trade journal lessons. Tell me the exact next episode or drill I should focus on today and why.',
  },
  {
    label: 'Compare ICT vs SMC vs CRT',
    prompt:
      'Compare my actual win rate, net R, and execution discipline across ICT, SMC, CRT, and JeaFx Hybrid from my journal. Which model should I prioritize right now?',
  },
  {
    label: 'Grade my Pre-Trade setup',
    prompt:
      'Review my current Pre-Trade Checklist state and readiness score. Tell me what critical confluences are still missing before I am allowed to take risk.',
  },
  {
    label: 'Psychology audit',
    prompt:
      'Run a trading psychology audit on my logged emotions, grades, and lessons learned. Highlight any FOMO, hesitation, or tilt patterns and prescribe a pre-session routine.',
  },
] as const;

/** Safe inline formatter for **bold** and `code` without dangerouslySetInnerHTML */
function renderInlineTokens(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-[#0a0e17] px-1.5 py-0.5 font-mono text-[11px] text-blue-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

/** Safe block markdown renderer (headings, bullet lists, numbered lists, paragraphs) */
function renderSafeMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;

  const flushList = (key: string) => {
    if (!listItems) return;
    const Tag = listItems.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={key}
        className={`my-1.5 space-y-1 pl-4 text-xs leading-relaxed text-slate-200 ${
          listItems.ordered ? 'list-decimal' : 'list-disc'
        }`}
      >
        {listItems.items.map((item, i) => (
          <li key={`${key}-li-${i}`}>{renderInlineTokens(item, `${key}-li-${i}`)}</li>
        ))}
      </Tag>
    );
    listItems = null;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushList(`list-${index}`);
      return;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);

    if (ulMatch) {
      if (!listItems || listItems.ordered) {
        flushList(`list-${index}`);
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(ulMatch[1]);
      return;
    }

    if (olMatch) {
      if (!listItems || !listItems.ordered) {
        flushList(`list-${index}`);
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(olMatch[1]);
      return;
    }

    flushList(`list-${index}`);

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={`h4-${index}`} className="mt-2.5 mb-1 text-xs font-bold text-blue-300">
          {renderInlineTokens(trimmed.slice(4), `h4-${index}`)}
        </h4>
      );
      return;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={`h3-${index}`} className="mt-3 mb-1 text-[13px] font-bold text-white">
          {renderInlineTokens(trimmed.slice(3), `h3-${index}`)}
        </h3>
      );
      return;
    }

    blocks.push(
      <p key={`p-${index}`} className="my-1 text-xs leading-relaxed text-slate-200">
        {renderInlineTokens(trimmed, `p-${index}`)}
      </p>
    );
  });

  flushList('list-end');
  return blocks;
}

export const CoachView: React.FC<CoachViewProps> = ({
  messages,
  trades,
  roadmap,
  checklist,
  dailyRoutine,
  streak,
  killzoneStatus,
  pendingImage,
  onSetPendingImage,
  onUpdateMessages,
  onClearChat,
  onToast,
  queuedPrompt,
  onConsumeQueuedPrompt,
}) => {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  const [liveWatchlist, setLiveWatchlist] = useState<WatchlistResponse | null>(null);
  const [scannerResults, setScannerResults] = useState<FourStepSetupResult[]>([]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const consumedPromptIdRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const loadLiveContext = async () => {
      try {
        const [wlRes, scRes] = await Promise.all([
          fetch('/api/market/watchlist', { cache: 'no-store' }),
          fetch('/api/scanner', { cache: 'no-store' }),
        ]);
        if (!active) return;
        if (wlRes.ok) {
          const wl = (await wlRes.json()) as WatchlistResponse;
          setLiveWatchlist(wl);
        }
        if (scRes.ok) {
          const sc = (await scRes.json()) as { results?: FourStepSetupResult[] };
          if (Array.isArray(sc.results)) setScannerResults(sc.results);
        }
      } catch {
        // Leave live context null when unreachable
      }
    };
    void loadLiveContext();
    return () => {
      active = false;
    };
  }, []);

  const isLiveMarketConnected = Boolean(
    liveWatchlist?.providersConfigured?.capitalDemo ||
      liveWatchlist?.providersConfigured?.twelveData
  );

  const kpis = useMemo(() => computeDashboardKPIs(trades), [trades]);
  const checklistScore = useMemo(() => computeChecklistScore(checklist), [checklist]);

  const roadmapStats = useMemo(() => {
    let total = 0;
    let done = 0;
    let currentMonthTitle = roadmap[0]?.title ?? 'Month 1';
    let nextTaskTitle = '';

    for (const m of roadmap) {
      let monthIncomplete = false;
      for (const t of m.tasks) {
        total += 1;
        if (t.done) {
          done += 1;
        } else {
          monthIncomplete = true;
          if (!nextTaskTitle) {
            nextTaskTitle = `M${m.month}: ${t.title}`;
            currentMonthTitle = `Month ${m.month} — ${m.title}`;
          }
        }
      }
      if (monthIncomplete && !nextTaskTitle) {
        currentMonthTitle = `Month ${m.month} — ${m.title}`;
      }
    }

    return {
      total,
      done,
      pct: total > 0 ? Math.round((done / total) * 100) : 0,
      currentMonthTitle,
      nextTaskTitle: nextTaskTitle || 'All roadmap episodes complete',
    };
  }, [roadmap]);

  const routineDoneCount = useMemo(
    () => Object.values(dailyRoutine.done).filter(Boolean).length,
    [dailyRoutine]
  );

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!clearArmed) return;
    const t = window.setTimeout(() => setClearArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [clearArmed]);

  const buildContextPayload = useCallback(() => {
    const recentTrades = trades.slice(0, 15).map((t) => ({
      date: t.date,
      time: t.time,
      pair: t.pair,
      side: t.side,
      strategy: t.strategy,
      killzone: t.killzone,
      entry: t.entry,
      sl: t.sl,
      tp: t.tp,
      exit: t.exit,
      pnl: t.pnl,
      r: t.r,
      grade: t.grade,
      emotion: t.emotion,
      conf: t.conf,
      thesis: t.thesis,
      lesson: t.lesson,
    }));

    return {
      journalSummary: {
        totalTrades: kpis.count,
        wins: kpis.winsCount,
        losses: kpis.lossesCount,
        winRatePct: Number(kpis.winRate.toFixed(1)),
        netPnl: Number(kpis.netPnl.toFixed(2)),
        netR: Number(kpis.totalR.toFixed(2)),
        profitFactor:
          kpis.profitFactor === null ? 'Inf' : Number(kpis.profitFactor.toFixed(2)),
      },
      recentTrades,
      checklist: {
        scorePct: checklistScore.scorePct,
        verdict: checklistScore.verdict,
        checkedItems: checklist.filter((c) => c.checked).map((c) => `[${c.cat}] ${c.text}`),
        uncheckedItems: checklist.filter((c) => !c.checked).map((c) => `[${c.cat}] ${c.text}`),
      },
      roadmap: {
        completed: roadmapStats.done,
        total: roadmapStats.total,
        pct: roadmapStats.pct,
        currentFocus: roadmapStats.currentMonthTitle,
        nextEpisode: roadmapStats.nextTaskTitle,
      },
      routine: {
        date: dailyRoutine.date,
        completedBlocks: routineDoneCount,
        totalBlocks: 3,
        streakDays: streak.count,
      },
      killzone: {
        harareClock: killzoneStatus.harareClock,
        nyClock: killzoneStatus.nyClock,
        activeSession: killzoneStatus.activeSession?.label ?? 'None (Off-Killzone)',
        countdown: killzoneStatus.countdownLabel,
      },
      liveMarketFeed: {
        connected: isLiveMarketConnected,
        watchlist: (liveWatchlist?.quotes ?? []).map((q) => ({
          symbol: q.symbol,
          status: q.status,
          price: q.price,
          dailyChangePct: q.dailyChangePct,
          spread: q.spread,
          spreadUnit: q.spreadUnit,
          provider: q.provider,
        })),
        scannerSetups: scannerResults.map((r) => ({
          symbol: r.symbol,
          status: r.status,
          direction: r.direction,
          score: `${r.score}/4`,
          oteTieBreaker: r.oteTieBreaker,
          sweepWickStop: r.suggestedStopBeyondSweepWick,
          steps: r.steps.map((s) => `(${s.key}) ${s.passed ? 'PASS' : 'FAIL'}: ${s.detail}`),
        })),
      },
    };
  }, [
    trades,
    kpis,
    checklistScore,
    checklist,
    roadmapStats,
    dailyRoutine,
    routineDoneCount,
    streak.count,
    killzoneStatus,
    isLiveMarketConnected,
    liveWatchlist,
    scannerResults,
  ]);

  const sendMessage = useCallback(
    async (rawText: string, overrideImage?: PendingCoachImage | null) => {
      const trimmed = rawText.trim();
      const activeImg = overrideImage !== undefined ? overrideImage : pendingImage;

      if ((!trimmed && !activeImg) || isSending) return;

      const finalPrompt =
        trimmed ||
        'Analyze this attached trading chart using ICT, SMC, and CRT concepts. Grade the structure, liquidity, POI, and risk management.';

      const ts = new Date().toISOString().slice(11, 16);
      const userMsg: CoachMessage = {
        role: 'user',
        text: finalPrompt,
        ts,
        imagePreview: activeImg?.dataUrl ?? null,
      };

      const historyToSend = [...messages.slice(-12), userMsg].map((m) => ({
        role: m.role,
        text: m.text,
      }));

      onUpdateMessages((prev) => [...prev, userMsg]);
      setInput('');
      if (overrideImage === undefined) {
        onSetPendingImage(null);
      }
      setIsSending(true);

      const payload = {
        messages: historyToSend,
        context: buildContextPayload(),
        image: activeImg
          ? {
              mimeType: activeImg.mimeType,
              data: activeImg.data,
            }
          : null,
      };

      let replyText = '';
      let lastError = 'Could not reach the AI Coach service.';

      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const res = await fetch('/api/coach', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

          const data = (await res.json().catch(() => ({}))) as {
            text?: string;
            error?: string;
          };

          if (res.ok && data.text) {
            replyText = data.text;
            break;
          }

          lastError = data.error || `Coach API returned HTTP ${res.status}.`;
          if (res.status === 429 || res.status >= 500) {
            if (attempt < 2) {
              await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
              continue;
            }
          }
          break;
        } catch {
          lastError = 'Network error contacting /api/coach.';
          if (attempt < 2) {
            await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
          }
        }
      }

      const replyTs = new Date().toISOString().slice(11, 16);
      if (replyText) {
        onUpdateMessages((prev) => [
          ...prev,
          { role: 'model', text: replyText, ts: replyTs },
        ]);
      } else {
        onUpdateMessages((prev) => [
          ...prev,
          {
            role: 'model',
            text: `**Coach Unavailable:** ${lastError}`,
            ts: replyTs,
          },
        ]);
        onToast(lastError, true);
      }

      setIsSending(false);
    },
    [
      pendingImage,
      isSending,
      messages,
      onUpdateMessages,
      onSetPendingImage,
      buildContextPayload,
      onToast,
    ]
  );

  // Consume queued 1-click Trade Review coaching prompt
  useEffect(() => {
    if (!queuedPrompt) return;
    if (consumedPromptIdRef.current === queuedPrompt.id) return;
    consumedPromptIdRef.current = queuedPrompt.id;
    onConsumeQueuedPrompt();
    void sendMessage(queuedPrompt.text, queuedPrompt.image ?? null);
  }, [queuedPrompt, onConsumeQueuedPrompt, sendMessage]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      onToast('Please upload a PNG, JPEG, WebP, or GIF chart screenshot.', true);
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      onToast('Screenshot must be under 6 MB.', true);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      if (!base64) {
        onToast('Could not read the selected image.', true);
        return;
      }
      onSetPendingImage({
        mimeType: file.type,
        data: base64,
        dataUrl,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleClearClick = () => {
    if (!clearArmed) {
      setClearArmed(true);
      return;
    }
    setClearArmed(false);
    onClearChat();
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Main Chat Column */}
      <section className="xl:col-span-8 flex flex-col rounded-xl border border-[#1f2937] bg-[#111827] overflow-hidden min-h-[540px] max-h-[78vh]">
        {/* Coach Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1f2937] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-400">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">APEX AI Trade Coach</h2>
              <p className="text-[11px] text-slate-400">
                Grounded in your real journal, checklist &amp; 11-month roadmap · Never invents prices
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearClick}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              clearArmed
                ? 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                : 'border-[#1f2937] bg-[#0a0e17] text-slate-400 hover:border-[#334155] hover:text-slate-200'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{clearArmed ? 'Confirm Clear' : 'Clear Chat'}</span>
          </button>
        </div>

        {/* Quick Coaching Prompts */}
        <div className="flex flex-wrap gap-2 border-b border-[#1f2937] bg-[#0a0e17]/60 px-4 py-2.5">
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={isSending}
              onClick={() => void sendMessage(item.prompt)}
              className="rounded-lg border border-[#1f2937] bg-[#111827] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-blue-500/50 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={`${msg.ts}-${idx}`}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-xl border px-3.5 py-2.5 sm:max-w-[82%] ${
                    isUser
                      ? 'border-blue-500/40 bg-blue-600/15 text-slate-100'
                      : 'border-[#1f2937] bg-[#0a0e17] text-slate-200'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-4 text-[10px] text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-slate-400">
                      {isUser ? 'You' : 'APEX Coach'}
                    </span>
                    <span className="font-mono tabular">{msg.ts}</span>
                  </div>

                  {msg.imagePreview && (
                    <div className="mb-2 overflow-hidden rounded-lg border border-[#1f2937]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={msg.imagePreview}
                        alt="Attached chart screenshot"
                        className="max-h-56 w-full object-contain bg-black/40"
                      />
                    </div>
                  )}

                  <div>{renderSafeMarkdown(msg.text)}</div>
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-[#1f2937] bg-[#0a0e17] px-3.5 py-2.5 text-xs text-slate-400">
                Auditing your journal context and drafting institutional feedback...
              </div>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Pending Image Preview */}
        {pendingImage && (
          <div className="flex items-center justify-between gap-3 border-t border-[#1f2937] bg-[#0a0e17] px-4 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingImage.dataUrl}
                alt={pendingImage.name}
                className="h-10 w-14 rounded border border-[#1f2937] object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-200">
                  {pendingImage.name}
                </p>
                <p className="text-[10px] text-slate-500">
                  Chart screenshot attached for multimodal analysis
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSetPendingImage(null)}
              aria-label="Remove attached image"
              className="rounded p-1.5 text-slate-400 hover:bg-[#162032] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="flex items-end gap-2 border-t border-[#1f2937] bg-[#0a0e17]/80 p-3"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach chart screenshot"
            title="Attach chart screenshot"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#1f2937] bg-[#111827] text-slate-300 transition hover:border-[#334155] hover:text-white"
          >
            <ImagePlus className="h-4 w-4" />
          </button>

          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            placeholder="Ask your ICT/SMC/CRT coach or attach a chart screenshot..."
            className="min-h-[40px] max-h-28 flex-1 resize-none rounded-lg border border-[#1f2937] bg-[#111827] px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none"
          />

          <button
            type="submit"
            disabled={isSending || (!input.trim() && !pendingImage)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>

      {/* Right Column: Live Context Feed + Pro Workflows */}
      <aside className="xl:col-span-4 space-y-4">
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4 space-y-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Live Context Synced to Coach
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Every message includes your current workspace snapshot
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Journal</p>
              <p className="mt-1 font-mono text-sm font-bold text-white tabular">
                {kpis.count} trades
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular">
                {kpis.winRate.toFixed(1)}% WR · {fmtR(kpis.totalR)}
              </p>
            </div>

            <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Net P&amp;L</p>
              <p
                className={`mt-1 font-mono text-sm font-bold tabular ${
                  kpis.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {fmtMoney(kpis.netPnl)}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular">
                PF {kpis.profitFactor === null ? '∞' : kpis.profitFactor.toFixed(2)}
              </p>
            </div>

            <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Checklist</p>
              <p className="mt-1 font-mono text-sm font-bold text-blue-300 tabular">
                {checklistScore.scorePct}%
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                {checklistScore.verdict}
              </p>
            </div>

            <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">11M Roadmap</p>
              <p className="mt-1 font-mono text-sm font-bold text-emerald-400 tabular">
                {roadmapStats.done}/{roadmapStats.total}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular">
                {roadmapStats.pct}% complete
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Daily Routine</span>
              <span className="font-mono font-semibold text-slate-200 tabular">
                {routineDoneCount}/3 · {streak.count}d streak
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Killzone (CAT)</span>
              <span className="font-mono font-semibold text-blue-300 tabular">
                {killzoneStatus.activeSession?.shortLabel ?? 'Off-Session'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Live Market Feed</span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  isLiveMarketConnected ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {isLiveMarketConnected ? 'Connected' : 'Offline (Keys Unset)'}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pro Coaching Workflows
          </h3>
          <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
            <li className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-2.5">
              <p className="font-semibold text-white">1-Click Trade Audit</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Open any trade in the Review Drawer and click Ask AI Coach to grade your execution and attached screenshot.
              </p>
            </li>
            <li className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-2.5">
              <p className="font-semibold text-white">Live 4-Step Scanner Grounding</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Every prompt includes your live Watchlist quotes and 4-Step Scanner breakdown (4H/1H bias, POI, Killzone, CRT/CHoCH).
              </p>
            </li>
            <li className="rounded-lg border border-[#1f2937] bg-[#0a0e17] p-2.5">
              <p className="font-semibold text-white">Zero-Hallucination Guardrail</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                The coach only cites real live feeds, your logged journal trades, and uploaded charts—never inventing prices.
              </p>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
};
