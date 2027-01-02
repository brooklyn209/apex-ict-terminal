'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Shuffle } from 'lucide-react';
import { StudyLibrary } from './StudyLibrary';
import { DAILY_ROUTINE_STEPS, FLASHCARDS, PLAYBOOK_SECTIONS } from '@/data/seedData';
import type { KillzoneStatusSnapshot } from '@/lib/killzones';
import type {
  DailyRoutineState,
  RoadmapMonth,
  RoadmapTrack,
  StreakData,
  StudyNote,
  StudySubTab,
} from '@/types/terminal';

interface StudyHubViewProps {
  roadmap: RoadmapMonth[];
  dailyRoutine: DailyRoutineState;
  streak: StreakData;
  masteredIds: string[];
  notes: StudyNote[];
  killzoneStatus: KillzoneStatusSnapshot;
  onToggleDailyStep: (stepId: string, checked: boolean) => void;
  onToggleTask: (monthNum: number, taskId: string, done: boolean) => void;
  onUpdateTaskNote: (monthNum: number, taskId: string, note: string) => void;
  onAddCustomTask: (monthNum: number, title: string, track: RoadmapTrack) => void;
  onResetRoadmap: () => void;
  onToggleMastery: (cardId: string) => void;
  onAddNote: (title: string, tag: StudyNote['tag'], body: string) => void;
  onDeleteNote: (noteId: string) => void;
}

const TRACK_COLORS: Record<string, string> = {
  'ICT 2016': 'text-cyan-300',
  'ICT 2022': 'text-blue-300',
  JeaFx: 'text-purple-300',
  'SMC Playbook': 'text-emerald-300',
  'Hybrid CRT': 'text-amber-300',
  'Chart Practice': 'text-rose-300',
};

export const StudyHubView: React.FC<StudyHubViewProps> = ({
  roadmap,
  dailyRoutine,
  streak,
  masteredIds,
  notes,
  killzoneStatus,
  onToggleDailyStep,
  onToggleTask,
  onUpdateTaskNote,
  onAddCustomTask,
  onResetRoadmap,
  onToggleMastery,
  onAddNote,
  onDeleteNote,
}) => {
  const [subTab, setSubTab] = useState<StudySubTab>('roadmap');
  const [expandedMonths, setExpandedMonths] = useState<number[]>([1]);
  const [rmSearch, setRmSearch] = useState('');
  const [rmStatus, setRmStatus] = useState('All');
  const [rmTrack, setRmTrack] = useState('All');
  const [resetArmed, setResetArmed] = useState(false);

  // Per-month custom task inputs
  const [customTitle, setCustomTitle] = useState<Record<number, string>>({});
  const [customTrack, setCustomTrack] = useState<Record<number, RoadmapTrack>>({});

  // Flashcards
  const [deck, setDeck] = useState(FLASHCARDS);
  const [fcIdx, setFcIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Notes
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTag, setNoteTag] = useState<StudyNote['tag']>('ICT');
  const [noteBody, setNoteBody] = useState('');
  const [noteSearch, setNoteSearch] = useState('');
  const [noteFilterTag, setNoteFilterTag] = useState('All');

  useEffect(() => {
    if (!resetArmed) return;
    const t = window.setTimeout(() => setResetArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [resetArmed]);

  const roadmapStats = useMemo(() => {
    const allTasks = roadmap.flatMap((m) => m.tasks);
    const done = allTasks.filter((t) => t.done).length;
    const total = allTasks.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const activeMonth =
      roadmap.find((m) => m.tasks.some((t) => !t.done)) ||
      roadmap[roadmap.length - 1];
    return { done, total, pct, activeMonth };
  }, [roadmap]);

  const dailyDoneCount = useMemo(
    () => DAILY_ROUTINE_STEPS.filter((s) => dailyRoutine.done[s.id]).length,
    [dailyRoutine]
  );

  const toggleMonth = (month: number) => {
    setExpandedMonths((prev) =>
      prev.includes(month) ? prev.filter((m) => m !== month) : [...prev, month]
    );
  };

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return notes.filter(
      (n) =>
        (noteFilterTag === 'All' || n.tag === noteFilterTag) &&
        (!q || `${n.title} ${n.body}`.toLowerCase().includes(q))
    );
  }, [notes, noteSearch, noteFilterTag]);

  const currentCard = deck[fcIdx] ?? FLASHCARDS[0];
  const isCurrentMastered = masteredIds.includes(currentCard.id);

  let lastRenderedPhase = '';

  return (
    <section className="space-y-5" aria-label="Study Hub and 11-Month Roadmap">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#1f2937] bg-[#111827] p-1">
          {(
            [
              { id: 'roadmap', label: '11-Month Roadmap' },
              { id: 'playbook', label: 'Strategy Playbook' },
              { id: 'flashcards', label: 'Flashcards' },
              { id: 'notes', label: 'Study Notes' },
              { id: 'library', label: 'My Library & AI' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs transition whitespace-nowrap shrink-0 ${
                subTab === t.id
                  ? 'border border-blue-500/35 bg-blue-500/20 font-semibold text-blue-200'
                  : 'border border-transparent font-medium text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="font-mono text-xs text-slate-400 tabular">
          Flashcards Mastered: <span className="font-semibold text-emerald-400">{masteredIds.length} / {FLASHCARDS.length}</span>
        </div>
      </div>

      {/* SUB-TAB 1: 11-MONTH ROADMAP */}
      {subTab === 'roadmap' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
              <p className="text-xs font-medium text-slate-400">Overall Completion</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular text-emerald-400">
                {roadmapStats.pct}%
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0a0e17]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${roadmapStats.pct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
              <p className="text-xs font-medium text-slate-400">Episodes Completed</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular text-white">
                {roadmapStats.done} / {roadmapStats.total}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                ICT 2016/22 · JeaFx · SMC · CRT
              </p>
            </div>

            <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
              <p className="text-xs font-medium text-slate-400">Active Month</p>
              <p className="mt-1 font-mono text-xl font-bold text-blue-400">
                Month {roadmapStats.activeMonth.month}
              </p>
              <p className="mt-1 truncate text-[11px] text-slate-400">
                {roadmapStats.activeMonth.title}
              </p>
            </div>

            <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
              <p className="text-xs font-medium text-slate-400">Study Streak</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular text-amber-400">
                {streak.count} day{streak.count === 1 ? '' : 's'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!resetArmed) {
                    setResetArmed(true);
                    return;
                  }
                  onResetRoadmap();
                  setResetArmed(false);
                }}
                className="mt-1 text-[11px] font-medium text-slate-400 transition hover:text-red-400"
              >
                {resetArmed ? 'Click Again to Confirm Reset' : 'Reset Progress'}
              </button>
            </div>
          </div>

          {/* Intraday Blueprint & Daily Routine */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-3 rounded-xl border border-[#1f2937] bg-[#111827] p-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    XAUUSD &amp; US100 Intraday Blueprint · CAT (Harare) Killzones
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Anchored in America/New_York ({killzoneStatus.nyTzAbbrev}) and auto-adjusted for US DST
                  </p>
                </div>
                <span className="font-mono text-xs font-medium text-blue-300">
                  Gold &amp; Nasdaq Hybrid
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {killzoneStatus.windows
                  .filter((w) => w.id !== 'ny_pm')
                  .map((w) => (
                    <div
                      key={w.id}
                      className={`rounded-lg border p-2.5 ${
                        w.isActive
                          ? 'border-blue-500/50 bg-blue-500/10'
                          : 'border-[#1f2937] bg-[#0a0e17]'
                      }`}
                    >
                      <p className={`font-mono text-[11px] font-semibold ${w.accentClass}`}>
                        {w.shortLabel}
                      </p>
                      <p className="mt-0.5 font-mono text-xs font-bold text-white tabular">
                        {w.harareRange}
                      </p>
                      <p className="text-[10px] text-slate-500 tabular">{w.nyRange}</p>
                    </div>
                  ))}
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-[#1f2937] bg-[#111827] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-white">
                  Daily 90–120 Min Routine
                </h2>
                <span
                  className={`font-mono text-xs font-semibold tabular ${
                    dailyDoneCount === DAILY_ROUTINE_STEPS.length
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {dailyDoneCount} / {DAILY_ROUTINE_STEPS.length} Today
                </span>
              </div>
              <div className="space-y-2">
                {DAILY_ROUTINE_STEPS.map((step) => {
                  const checked = Boolean(dailyRoutine.done[step.id]);
                  return (
                    <label
                      key={step.id}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] transition ${
                        checked
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-200'
                          : 'border-[#1f2937] bg-[#0a0e17] text-slate-400 hover:border-[#334155]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => onToggleDailyStep(step.id, e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-emerald-500"
                      />
                      <span>
                        <strong
                          className={checked ? 'text-emerald-300' : 'text-slate-200'}
                        >
                          {step.label}
                        </strong>{' '}
                        {step.desc}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 11-Month Milestone Strip */}
          <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-300">
                11-Month Milestone Navigator
              </p>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedMonths(roadmap.map((m) => m.month))}
                  className="font-medium text-blue-400 hover:text-blue-300"
                >
                  Expand All
                </button>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => setExpandedMonths([])}
                  className="font-medium text-slate-400 hover:text-white"
                >
                  Collapse All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11">
              {roadmap.map((m) => {
                const mDone = m.tasks.filter((t) => t.done).length;
                const mPct = m.tasks.length
                  ? Math.round((mDone / m.tasks.length) * 100)
                  : 0;
                const isComplete = mPct === 100;
                const isCurrent = m.month === roadmapStats.activeMonth.month;
                return (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => {
                      setExpandedMonths((prev) =>
                        prev.includes(m.month) ? prev : [...prev, m.month]
                      );
                      document
                        .getElementById(`rm-month-card-${m.month}`)
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`rounded-lg border p-2 text-left transition ${
                      isComplete
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : isCurrent
                        ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                        : 'border-[#1f2937] bg-[#0a0e17] text-slate-400 hover:border-[#334155] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] font-bold tabular">
                      <span>M{m.month}</span>
                      <span>{mPct}%</span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-black/40">
                      <div
                        className={`h-full rounded-full ${
                          isComplete ? 'bg-emerald-400' : 'bg-blue-400'
                        }`}
                        style={{ width: `${mPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search & Track Filter */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#1f2937] bg-[#111827] p-3.5">
            <input
              type="text"
              aria-label="Search curriculum episodes"
              value={rmSearch}
              onChange={(e) => setRmSearch(e.target.value)}
              placeholder="Search episode, concept, or personal note (e.g. FVG, CRT, JeaFx, OTE)..."
              className="min-w-[220px] flex-1 rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <select
              aria-label="Filter episodes by status"
              value={rmStatus}
              onChange={(e) => setRmStatus(e.target.value)}
              className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="All">Status: All</option>
              <option value="Pending">Pending Only</option>
              <option value="Completed">Completed Only</option>
            </select>
            <select
              aria-label="Filter episodes by track"
              value={rmTrack}
              onChange={(e) => setRmTrack(e.target.value)}
              className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="All">Track: All</option>
              <option value="ICT 2016">ICT 2016 Core</option>
              <option value="ICT 2022">ICT 2022 Mentorship</option>
              <option value="JeaFx">JeaFx</option>
              <option value="SMC Playbook">SMC Playbook</option>
              <option value="Hybrid CRT">Hybrid CRT</option>
              <option value="Chart Practice">Chart Practice</option>
            </select>
          </div>

          {/* Collapsible 11-Month Accordion */}
          <div className="space-y-3">
            {roadmap.map((m) => {
              const q = rmSearch.trim().toLowerCase();
              const filteredTasks = m.tasks.filter((t) => {
                if (rmStatus === 'Pending' && t.done) return false;
                if (rmStatus === 'Completed' && !t.done) return false;
                if (rmTrack !== 'All' && t.track !== rmTrack) return false;
                if (
                  q &&
                  !`${m.phase} ${m.title} ${t.title} ${t.note || ''}`
                    .toLowerCase()
                    .includes(q)
                ) {
                  return false;
                }
                return true;
              });

              if ((q || rmStatus !== 'All' || rmTrack !== 'All') && !filteredTasks.length) {
                return null;
              }

              const showPhaseBanner = m.phase !== lastRenderedPhase;
              if (showPhaseBanner) lastRenderedPhase = m.phase;

              const mDone = m.tasks.filter((t) => t.done).length;
              const mPct = m.tasks.length
                ? Math.round((mDone / m.tasks.length) * 100)
                : 0;
              const isExpanded = expandedMonths.includes(m.month) || Boolean(q);

              return (
                <React.Fragment key={m.month}>
                  {showPhaseBanner && (
                    <div className="flex items-center gap-3 pt-2">
                      <span className="font-mono text-xs font-semibold text-blue-300">
                        {m.phase}
                      </span>
                      <div className="h-px flex-1 bg-[#1f2937]" />
                    </div>
                  )}

                  <div
                    id={`rm-month-card-${m.month}`}
                    className="overflow-hidden rounded-xl border border-[#1f2937] bg-[#111827]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleMonth(m.month)}
                      aria-expanded={isExpanded}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-[#162032]/50"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold ${
                            mPct === 100
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-blue-500/35 bg-blue-500/10 text-blue-300'
                          }`}
                        >
                          M{m.month}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-white">{m.title}</h3>
                            <span
                              className={`font-mono text-[11px] font-medium ${
                                TRACK_COLORS[m.track] || 'text-slate-400'
                              }`}
                            >
                              · {m.track}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400">{m.goal}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-xs tabular">
                        <span className="text-slate-300">
                          {mDone}/{m.tasks.length}
                        </span>
                        <span
                          className={`w-10 text-right font-bold ${
                            mPct === 100 ? 'text-emerald-400' : 'text-blue-400'
                          }`}
                        >
                          {mPct}%
                        </span>
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="space-y-2.5 border-t border-[#1f2937] bg-[#0a0e17]/50 p-4">
                        {filteredTasks.map((t) => (
                          <div
                            key={t.id}
                            className={`space-y-2 rounded-lg border p-3 transition ${
                              t.done
                                ? 'border-emerald-500/30 bg-emerald-500/5'
                                : 'border-[#1f2937] bg-[#111827]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={t.done}
                                  onChange={(e) =>
                                    onToggleTask(m.month, t.id, e.target.checked)
                                  }
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-emerald-500"
                                />
                                <span
                                  className={`text-xs leading-relaxed ${
                                    t.done
                                      ? 'text-slate-400 line-through'
                                      : 'font-medium text-slate-100'
                                  }`}
                                >
                                  {t.title}
                                </span>
                              </label>
                              <span
                                className={`shrink-0 font-mono text-[11px] font-medium ${
                                  TRACK_COLORS[t.track] || 'text-slate-400'
                                }`}
                              >
                                {t.track}
                              </span>
                            </div>

                            <input
                              type="text"
                              aria-label={`Study note for ${t.title}`}
                              defaultValue={t.note || ''}
                              onBlur={(e) => {
                                if (e.target.value !== (t.note || '')) {
                                  onUpdateTaskNote(m.month, t.id, e.target.value);
                                }
                              }}
                              placeholder="Quick study takeaway or timestamp note..."
                              className="w-full rounded border border-[#1f2937] bg-[#0a0e17] px-2.5 py-1.5 text-[11px] text-slate-300 placeholder-slate-600 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                        ))}

                        {/* Add Custom Task */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const title = (customTitle[m.month] || '').trim();
                            if (!title) return;
                            onAddCustomTask(
                              m.month,
                              title,
                              customTrack[m.month] || 'ICT 2022'
                            );
                            setCustomTitle((prev) => ({ ...prev, [m.month]: '' }));
                          }}
                          className="flex flex-wrap items-center gap-2 pt-1 text-xs"
                        >
                          <input
                            type="text"
                            required
                            value={customTitle[m.month] || ''}
                            onChange={(e) =>
                              setCustomTitle((prev) => ({
                                ...prev,
                                [m.month]: e.target.value,
                              }))
                            }
                            placeholder={`Add custom episode or drill to Month ${m.month}...`}
                            className="min-w-[200px] flex-1 rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                          />
                          <select
                            aria-label={`Track for new Month ${m.month} task`}
                            value={customTrack[m.month] || 'ICT 2022'}
                            onChange={(e) =>
                              setCustomTrack((prev) => ({
                                ...prev,
                                [m.month]: e.target.value as RoadmapTrack,
                              }))
                            }
                            className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                          >
                            <option value="ICT 2016">ICT 2016 Core</option>
                            <option value="ICT 2022">ICT 2022 Mentorship</option>
                            <option value="JeaFx">JeaFx</option>
                            <option value="SMC Playbook">SMC Playbook</option>
                            <option value="Hybrid CRT">Hybrid CRT</option>
                            <option value="Chart Practice">Chart Practice</option>
                          </select>
                          <button
                            type="submit"
                            className="rounded-lg bg-[#162032] px-3 py-1.5 font-semibold text-blue-300 transition hover:bg-blue-500/20 whitespace-nowrap shrink-0"
                          >
                            + Add Task
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: STRATEGY PLAYBOOK */}
      {subTab === 'playbook' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {PLAYBOOK_SECTIONS.map((sec) => (
            <article
              key={sec.tag}
              className="space-y-3 rounded-xl border border-[#1f2937] bg-[#111827] p-5"
            >
              <div className="font-mono text-xs text-slate-400">
                <span className={`font-semibold ${sec.accent}`}>{sec.tag}</span>
                <span> · {sec.subtitle}</span>
              </div>
              <h3 className="text-base font-bold text-white">{sec.title}</h3>
              <div className="space-y-2.5 text-xs leading-relaxed text-slate-300">
                {sec.bullets.map((b) => (
                  <p key={b.lead}>
                    <strong className="text-white">{b.lead}</strong> {b.body}
                  </p>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* SUB-TAB 3: INTERACTIVE FLASHCARDS */}
      {subTab === 'flashcards' && (
        <div className="flex flex-col items-center space-y-5 py-4">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label="Flip flashcard to reveal answer"
            className="flip-perspective w-full max-w-2xl text-left focus:outline-none"
          >
            <div
              className={`flip-inner relative h-64 w-full sm:h-72 ${
                flipped ? 'is-flipped' : ''
              }`}
            >
              {/* Front */}
              <div className="flip-face absolute inset-0 flex flex-col justify-between rounded-2xl border border-[#334155] bg-[#111827] p-6 shadow-2xl">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-semibold text-blue-300">{currentCard.tag}</span>
                  <span className="text-slate-400 tabular">
                    {fcIdx + 1} / {deck.length}
                  </span>
                </div>
                <p className="text-center text-lg font-bold text-white sm:text-xl">
                  {currentCard.q}
                </p>
                <p className="text-center text-xs text-slate-500">
                  Click card to reveal answer
                </p>
              </div>

              {/* Back */}
              <div className="flip-face flip-back absolute inset-0 flex flex-col justify-between rounded-2xl border border-emerald-500/40 bg-[#162032] p-6 shadow-2xl">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-semibold text-emerald-400">Answer</span>
                  {isCurrentMastered && (
                    <span className="font-semibold text-emerald-300">Mastered</span>
                  )}
                </div>
                <p className="text-center text-sm leading-relaxed text-slate-100 sm:text-base">
                  {currentCard.a}
                </p>
                <p className="text-center text-xs text-slate-400">Click to flip back</p>
              </div>
            </div>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setFcIdx((i) => (i - 1 + deck.length) % deck.length);
              }}
              className="rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#162032]"
            >
              ← Previous
            </button>
            <button
              type="button"
              onClick={() => onToggleMastery(currentCard.id)}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
            >
              {isCurrentMastered ? 'Unmark Mastered' : 'Mark Mastered'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setDeck((prev) => [...prev].sort(() => Math.random() - 0.5));
                setFcIdx(0);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-2 text-xs font-medium text-amber-300 transition hover:bg-[#162032]"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Shuffle</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setFcIdx((i) => (i + 1) % deck.length);
              }}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: PERSONAL STUDY NOTES */}
      {subTab === 'library' && <StudyLibrary />}

      {subTab === 'notes' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteTitle.trim() || !noteBody.trim()) return;
              onAddNote(noteTitle.trim(), noteTag, noteBody.trim());
              setNoteTitle('');
              setNoteBody('');
            }}
            className="h-fit space-y-3 rounded-xl border border-[#1f2937] bg-[#111827] p-4"
          >
            <h3 className="text-sm font-bold text-white">New Study Note</h3>
            <input
              type="text"
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title (e.g. XAUUSD London sweep observation)"
              className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
            />
            <select
              aria-label="Study note tag"
              value={noteTag}
              onChange={(e) => setNoteTag(e.target.value as StudyNote['tag'])}
              className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="ICT">ICT</option>
              <option value="SMC">SMC</option>
              <option value="CRT">CRT</option>
              <option value="Psychology">Psychology</option>
            </select>
            <textarea
              rows={6}
              required
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Write backtest rules, session observations, or execution takeaways..."
              className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Save Note
            </button>
          </form>

          <div className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                aria-label="Search study notes"
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder="Search notes..."
                className="min-w-[180px] flex-1 rounded-lg border border-[#1f2937] bg-[#111827] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
              <select
                aria-label="Filter study notes by tag"
                value={noteFilterTag}
                onChange={(e) => setNoteFilterTag(e.target.value)}
                className="rounded-lg border border-[#1f2937] bg-[#111827] px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="All">All Tags</option>
                <option value="ICT">ICT</option>
                <option value="SMC">SMC</option>
                <option value="CRT">CRT</option>
                <option value="Psychology">Psychology</option>
              </select>
            </div>

            {filteredNotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#1f2937] p-6 text-center text-xs text-slate-500">
                No study notes match your filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredNotes.map((n) => (
                  <article
                    key={n.id}
                    className="space-y-2 rounded-xl border border-[#1f2937] bg-[#111827] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-white">{n.title}</h4>
                        <p className="font-mono text-[11px] text-slate-500">
                          {n.date} · <span className="text-blue-300">{n.tag}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(n.id)}
                        className="text-xs font-medium text-red-400 hover:text-red-300"
                      >
                        Delete
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                      {n.body}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
