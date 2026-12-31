'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Cloud,
  Crosshair,
  Database,
  Download,
  GraduationCap,
  LineChart,
  Menu,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Webhook,
  X,
} from 'lucide-react';
import {
  DEFAULT_CHECKLIST,
  DEFAULT_COACH_WELCOME,
  DEFAULT_MAP,
  SEED_NOTES,
  SEED_ROADMAP,
  SEED_TRADES,
} from '@/data/seedData';
import { computeChecklistScore, tradesToCsv } from '@/lib/analytics';
import type { DaySummary } from '@/lib/analytics';
import type { FourStepSetupResult } from '@/lib/indicators/ictEngine';
import { getKillzoneStatus } from '@/lib/killzones';
import type { KillzoneStatusSnapshot } from '@/lib/killzones';
import {
  STORAGE_KEYS,
  loadChecklist,
  loadCoachMessages,
  loadDailyRoutine,
  loadMastery,
  loadNotes,
  loadPriceAlerts,
  loadRoadmapWithMigration,
  loadStreak,
  loadSymbolMap,
  loadTerminalSettings,
  loadTrades,
  saveJSON,
} from '@/lib/storage';
import {
  DEFAULT_TERMINAL_SETTINGS,
  type AlertCondition,
  type ChartOverlayToggles,
  type ChecklistCategory,
  type ChecklistItem,
  type CoachMessage,
  type CoreSymbol,
  type DailyRoutineState,
  type PendingCoachImage,
  type PriceAlert,
  type RoadmapMonth,
  type RoadmapTrack,
  type StreakData,
  type StudyNote,
  type SymbolMapping,
  type TerminalSettings,
  type TerminalTab,
  type Trade,
  type TradePrefill,
} from '@/types/terminal';
import { deduplicateTrades } from '@/lib/migration';
import type { ParsedBackupPreview, WorkspaceSnapshot } from '@/lib/migration';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  deleteTradeFromCloud,
  fetchCloudWorkspace,
  pushEntireWorkspaceToCloud,
  syncChecklistToCloud,
  syncNotesToCloud,
  syncSymbolMapToCloud,
  syncWorkspaceStateToCloud,
  uploadTradeScreenshot,
  upsertTradeToCloud,
} from '@/lib/supabase/sync';
import { AlertsCalendarView } from './AlertsCalendarView';
import { AuthModal } from './AuthModal';
import { ChartExecutionView } from './ChartExecutionView';
import { ChecklistView } from './ChecklistView';
import { CoachView } from './CoachView';
import type { QueuedCoachPrompt } from './CoachView';
import { ConnectorsView } from './ConnectorsView';
import {
  CustomizationDrawer,
  type CustomizeSection,
} from './CustomizationDrawer';
import { DashboardView } from './DashboardView';
import { DataMigrationDrawer } from './DataMigrationDrawer';
import { ScannerView } from './ScannerView';
import { StudyHubView } from './StudyHubView';
import { TradeJournalView } from './TradeJournalView';
import { TradeModal } from './TradeModal';
import { TradeReviewDrawer } from './TradeReviewDrawer';
import type { DrawerState } from './TradeReviewDrawer';
import { OfflineIndicator, PWAInstallButton } from './pwa/PWAInstallButton';

interface ToastState {
  id: number;
  message: string;
  isError: boolean;
}

const TAB_META: Record<TerminalTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard & Calendar',
    subtitle: 'KPI telemetry, daily P&L heatmap, and strategy/killzone breakdowns',
  },
  journal: {
    title: 'Trade Journal',
    subtitle: 'Log, filter, inspect, and export ICT · SMC · CRT executions',
  },
  checklist: {
    title: 'Pre-Trade Checklist',
    subtitle: 'Weighted confluence gatekeeper & position size R:R calculator',
  },
  study: {
    title: 'Study Hub',
    subtitle: '11-Month ICT + SMC + CRT roadmap, playbook, flashcards, and study notes',
  },
  coach: {
    title: 'AI Trade Coach',
    subtitle: 'Multimodal ICT/SMC/CRT coaching synced to your journal & live feeds',
  },
  chart: {
    title: 'Chart & Execution',
    subtitle: 'Live candles, toggleable ICT/SMC objects, Killzone shading, and Bar Replay',
  },
  scanner: {
    title: '4-Step Setup Scanner',
    subtitle: 'HTF bias, unmitigated OB/FVG + trendline liquidity, Killzone, and CRT/CHoCH trigger',
  },
  alerts: {
    title: 'Alerts & Economic Calendar',
    subtitle: 'Live price alerts and Red Folder high-impact news warnings in Africa/Harare',
  },
  connectors: {
    title: 'Connectors & MT5',
    subtitle: 'Demo-only MT5 webhook logger, broker symbol mapping, and FastAPI bridge',
  },
};

const INITIAL_KZ_SNAPSHOT: KillzoneStatusSnapshot = getKillzoneStatus(
  new Date('2026-12-30T12:00:00Z')
);

export const TerminalApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TerminalTab>('journal');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Core persisted workspace state (deterministic defaults for SSR, hydrated in useEffect)
  const [trades, setTrades] = useState<Trade[]>(SEED_TRADES);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(DEFAULT_CHECKLIST);
  const [notes, setNotes] = useState<StudyNote[]>(SEED_NOTES);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [symbolMap, setSymbolMap] = useState<SymbolMapping[]>(DEFAULT_MAP);
  const [roadmap, setRoadmap] = useState<RoadmapMonth[]>(SEED_ROADMAP);
  const [streak, setStreak] = useState<StreakData>({ count: 1, lastDate: '2026-12-30' });
  const [dailyRoutine, setDailyRoutine] = useState<DailyRoutineState>({
    date: '2026-12-30',
    done: {},
  });
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([
    { ...DEFAULT_COACH_WELCOME, ts: '00:00' },
  ]);
  const [settings, setSettings] = useState<TerminalSettings>(DEFAULT_TERMINAL_SETTINGS);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);

  // Ephemeral UI state
  const [killzoneStatus, setKillzoneStatus] =
    useState<KillzoneStatusSnapshot>(INITIAL_KZ_SNAPSHOT);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [tradePrefill, setTradePrefill] = useState<TradePrefill | null>(null);
  const [drawerState, setDrawerState] = useState<DrawerState>({ type: 'closed' });
  const [pendingCoachImage, setPendingCoachImage] = useState<PendingCoachImage | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<QueuedCoachPrompt | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [chartJumpSymbol, setChartJumpSymbol] = useState<CoreSymbol | null>(null);

  // Customization drawer state
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeSection, setCustomizeSection] = useState<CustomizeSection>('overlays');

  // Phase 2: Supabase Auth, Cloud Sync & Migration Drawer state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [migrationOpen, setMigrationOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [signedImageUrls, setSignedImageUrls] = useState<Record<string, string>>({});
  const cloudReadyRef = useRef(false);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ id: Date.now(), message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Hydrate persisted state from localStorage on client mount
  useEffect(() => {
    setTrades(loadTrades());
    setChecklist(loadChecklist());
    setNotes(loadNotes());
    setMasteredIds(loadMastery());
    setSymbolMap(loadSymbolMap());
    setRoadmap(loadRoadmapWithMigration());
    setStreak(loadStreak());
    setDailyRoutine(loadDailyRoutine());
    setCoachMessages(loadCoachMessages());
    const loadedSettings = loadTerminalSettings();
    setSettings(loadedSettings);
    setActiveTab(loadedSettings.defaultTab);
    setPriceAlerts(loadPriceAlerts());
    setKillzoneStatus(getKillzoneStatus(new Date()));
    setHydrated(true);
  }, []);

  // Apply customizable theme & accent attributes globally
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.accent = settings.accent;
  }, [settings.theme, settings.accent]);

  // Persist updates after hydration
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.TRADES, trades);
  }, [hydrated, trades]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.CHECKLIST, checklist);
  }, [hydrated, checklist]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.NOTES, notes);
  }, [hydrated, notes]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.MASTERY, masteredIds);
  }, [hydrated, masteredIds]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.MAP, symbolMap);
  }, [hydrated, symbolMap]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.ROADMAP, roadmap);
  }, [hydrated, roadmap]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.STREAK, streak);
  }, [hydrated, streak]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.DAILY, dailyRoutine);
  }, [hydrated, dailyRoutine]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.COACH, coachMessages);
  }, [hydrated, coachMessages]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.SETTINGS, settings);
  }, [hydrated, settings]);
  useEffect(() => {
    if (hydrated) saveJSON(STORAGE_KEYS.ALERTS, priceAlerts);
  }, [hydrated, priceAlerts]);

  // Live 1-second DST-aware Killzone ticker
  useEffect(() => {
    const interval = window.setInterval(() => {
      setKillzoneStatus(getKillzoneStatus(new Date()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const checklistReadiness = useMemo(
    () => computeChecklistScore(checklist).scorePct,
    [checklist]
  );

  const activeAlertsCount = useMemo(
    () => priceAlerts.filter((a) => a.active && !a.triggeredAt).length,
    [priceAlerts]
  );

  const bumpStreak = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    setStreak((prev) => {
      if (prev.lastDate === today) return prev;
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const nextCount = prev.lastDate === yesterday ? prev.count + 1 : 1;
      return { count: nextCount, lastDate: today };
    });
  }, []);

  const currentSnapshot = useMemo<WorkspaceSnapshot>(
    () => ({
      trades,
      checklist,
      notes,
      masteredIds,
      symbolMap,
      roadmap,
      streak,
      dailyRoutine,
      coachMessages,
      settings,
      priceAlerts,
    }),
    [
      trades,
      checklist,
      notes,
      masteredIds,
      symbolMap,
      roadmap,
      streak,
      dailyRoutine,
      coachMessages,
      settings,
      priceAlerts,
    ]
  );

  const snapshotRef = useRef(currentSnapshot);
  snapshotRef.current = currentSnapshot;

  // Supabase Auth session listener & cloud hydration
  useEffect(() => {
    if (!hydrated) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;

    const loadUserWorkspace = async (uid: string, email: string | null) => {
      setUserId(uid);
      setUserEmail(email);
      setIsSyncingCloud(true);
      cloudReadyRef.current = false;
      try {
        const res = await fetchCloudWorkspace(supabase, uid);
        if (!active) return;

        if (res.hasCloudData) {
          if (res.snapshot.trades) setTrades(res.snapshot.trades);
          if (res.snapshot.checklist) setChecklist(res.snapshot.checklist);
          if (res.snapshot.notes) setNotes(res.snapshot.notes);
          if (res.snapshot.symbolMap) setSymbolMap(res.snapshot.symbolMap);
          if (res.snapshot.roadmap) setRoadmap(res.snapshot.roadmap);
          if (res.snapshot.dailyRoutine) setDailyRoutine(res.snapshot.dailyRoutine);
          if (res.snapshot.streak) setStreak(res.snapshot.streak);
          if (res.snapshot.masteredIds) setMasteredIds(res.snapshot.masteredIds);
          if (res.snapshot.coachMessages) setCoachMessages(res.snapshot.coachMessages);
          setSignedImageUrls((prev) => ({ ...prev, ...res.signedUrls }));
          showToast('Synced workspace from Supabase cloud.');
        } else {
          await pushEntireWorkspaceToCloud(supabase, uid, snapshotRef.current);
          if (!active) return;
          showToast('Initialized Supabase cloud workspace with your local data.');
        }
        cloudReadyRef.current = true;
      } catch (err) {
        if (!active) return;
        showToast(
          err instanceof Error
            ? `Cloud sync warning: ${err.message}`
            : 'Could not sync with Supabase right now.',
          true
        );
      } finally {
        if (active) setIsSyncingCloud(false);
      }
    };

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const user = data.session?.user;
      if (user) {
        void loadUserWorkspace(user.id, user.email ?? null);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_IN' && session?.user) {
        void loadUserWorkspace(session.user.id, session.user.email ?? null);
      } else if (event === 'SIGNED_OUT') {
        cloudReadyRef.current = false;
        setUserId(null);
        setUserEmail(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrated, showToast]);

  // Debounced cloud sync
  useEffect(() => {
    if (!userId || !cloudReadyRef.current) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const t = window.setTimeout(() => {
      void syncWorkspaceStateToCloud(supabase, userId, {
        roadmap,
        dailyRoutine,
        streak,
        masteredIds,
        coachMessages,
      }).catch(() => {});
    }, 800);
    return () => window.clearTimeout(t);
  }, [userId, roadmap, dailyRoutine, streak, masteredIds, coachMessages]);

  useEffect(() => {
    if (!userId || !cloudReadyRef.current) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const t = window.setTimeout(() => {
      void syncChecklistToCloud(supabase, userId, checklist).catch(() => {});
    }, 600);
    return () => window.clearTimeout(t);
  }, [userId, checklist]);

  useEffect(() => {
    if (!userId || !cloudReadyRef.current) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const t = window.setTimeout(() => {
      void syncNotesToCloud(supabase, userId, notes).catch(() => {});
    }, 600);
    return () => window.clearTimeout(t);
  }, [userId, notes]);

  useEffect(() => {
    if (!userId || !cloudReadyRef.current) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const t = window.setTimeout(() => {
      void syncSymbolMapToCloud(supabase, userId, symbolMap).catch(() => {});
    }, 600);
    return () => window.clearTimeout(t);
  }, [userId, symbolMap]);

  const handleSignOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    cloudReadyRef.current = false;
    setUserId(null);
    setUserEmail(null);
    showToast('Signed out. Local workspace remains available.');
  }, [showToast]);

  const handlePushLocalToCloud = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !userId) return;
    setIsSyncingCloud(true);
    try {
      await pushEntireWorkspaceToCloud(supabase, userId, snapshotRef.current);
      showToast('Pushed full local workspace to Supabase cloud.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to push local data to cloud.',
        true
      );
    } finally {
      setIsSyncingCloud(false);
    }
  }, [userId, showToast]);

  const handleUploadScreenshot = useCallback(
    async (file: File): Promise<string | null> => {
      const supabase = getSupabaseClient();
      if (!supabase || !userId) return null;
      try {
        const { storageRef, signedUrl } = await uploadTradeScreenshot(
          supabase,
          userId,
          file
        );
        if (signedUrl) {
          setSignedImageUrls((prev) => ({ ...prev, [storageRef]: signedUrl }));
        }
        showToast('Screenshot uploaded to private Supabase Storage.');
        return storageRef;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Cloud upload failed — saved locally instead.',
          true
        );
        return null;
      }
    },
    [userId, showToast]
  );

  const handleApplyJsonImport = useCallback(
    async (parsed: ParsedBackupPreview, skipDuplicates: boolean) => {
      const nextTrades = (() => {
        if (parsed.trades.length === 0) return trades;
        if (!skipDuplicates) return [...parsed.trades, ...trades];
        const dedup = deduplicateTrades(trades, parsed.trades);
        return [...dedup.uniqueIncoming, ...trades];
      })();

      const nextSnapshot: WorkspaceSnapshot = {
        trades: nextTrades,
        checklist: parsed.checklist ?? checklist,
        notes: parsed.notes ?? notes,
        masteredIds: parsed.masteredIds ?? masteredIds,
        symbolMap: parsed.symbolMap ?? symbolMap,
        roadmap: parsed.roadmap ?? roadmap,
        streak: parsed.streak ?? streak,
        dailyRoutine: parsed.dailyRoutine ?? dailyRoutine,
        coachMessages: parsed.coachMessages ?? coachMessages,
        settings: parsed.settings ?? settings,
        priceAlerts: parsed.priceAlerts ?? priceAlerts,
      };

      setTrades(nextSnapshot.trades);
      setChecklist(nextSnapshot.checklist);
      setNotes(nextSnapshot.notes);
      setMasteredIds(nextSnapshot.masteredIds);
      setSymbolMap(nextSnapshot.symbolMap);
      setRoadmap(nextSnapshot.roadmap);
      setStreak(nextSnapshot.streak);
      setDailyRoutine(nextSnapshot.dailyRoutine);
      setCoachMessages(nextSnapshot.coachMessages);
      if (parsed.settings) setSettings(parsed.settings);
      if (parsed.priceAlerts) setPriceAlerts(parsed.priceAlerts);

      const addedTradesCount = nextTrades.length - trades.length;
      const supabase = getSupabaseClient();
      if (supabase && userId) {
        try {
          await pushEntireWorkspaceToCloud(supabase, userId, nextSnapshot);
          showToast(
            `Imported JSON backup (${addedTradesCount} new trades) and synced to Supabase.`
          );
          return;
        } catch {
          // Fall through to local confirmation
        }
      }
      showToast(
        `Imported JSON backup (${addedTradesCount} new trade${addedTradesCount === 1 ? '' : 's'} added).`
      );
    },
    [
      trades,
      checklist,
      notes,
      masteredIds,
      symbolMap,
      roadmap,
      streak,
      dailyRoutine,
      coachMessages,
      settings,
      priceAlerts,
      userId,
      showToast,
    ]
  );

  const handleApplyCsvImport = useCallback(
    async (tradesToAdd: Trade[]) => {
      const merged = [...tradesToAdd, ...trades];
      setTrades(merged);
      const supabase = getSupabaseClient();
      if (supabase && userId) {
        try {
          await Promise.all(
            tradesToAdd.map((t) => upsertTradeToCloud(supabase, userId, t))
          );
          showToast(`Imported ${tradesToAdd.length} trade(s) from CSV and synced to cloud.`);
          return;
        } catch {
          // Fall through to local toast
        }
      }
      showToast(`Imported ${tradesToAdd.length} trade(s) from CSV into journal.`);
    },
    [trades, userId, showToast]
  );

  // Trade handlers
  const handleOpenNewTrade = useCallback((prefill?: TradePrefill) => {
    setEditingTrade(null);
    setTradePrefill(prefill ?? null);
    setModalOpen(true);
  }, []);

  const handleEditTrade = useCallback((trade: Trade) => {
    setDrawerState({ type: 'closed' });
    setTradePrefill(null);
    setEditingTrade(trade);
    setModalOpen(true);
  }, []);

  const handleSaveTrade = useCallback(
    (trade: Trade, isEdit: boolean) => {
      setTrades((prev) =>
        isEdit ? prev.map((t) => (t.id === trade.id ? trade : t)) : [trade, ...prev]
      );
      setModalOpen(false);
      setEditingTrade(null);
      setTradePrefill(null);
      showToast(isEdit ? `Updated ${trade.pair} trade.` : `Logged ${trade.pair} trade.`);

      const supabase = getSupabaseClient();
      if (supabase && userId) {
        void upsertTradeToCloud(supabase, userId, trade).catch((err) => {
          showToast(
            err instanceof Error ? `Cloud save error: ${err.message}` : 'Cloud save failed.',
            true
          );
        });
      }
    },
    [userId, showToast]
  );

  const handleDeleteTrade = useCallback(
    (tradeId: string) => {
      setTrades((prev) => prev.filter((t) => t.id !== tradeId));
      setDrawerState({ type: 'closed' });
      showToast('Trade deleted from journal.');

      const supabase = getSupabaseClient();
      if (supabase && userId) {
        void deleteTradeFromCloud(supabase, userId, tradeId).catch(() => {});
      }
    },
    [userId, showToast]
  );

  const handleExportCsv = useCallback(() => {
    const csv = tradesToCsv(trades);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `apex-ict-journal-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${trades.length} trades to CSV.`);
  }, [trades, showToast]);

  // Checklist handlers
  const handleToggleChecklist = useCallback((id: string, checked: boolean) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked } : item))
    );
  }, []);

  const handleDeleteChecklist = useCallback(
    (id: string) => {
      setChecklist((prev) => prev.filter((item) => item.id !== id));
      showToast('Removed checklist rule.');
    },
    [showToast]
  );

  const handleResetChecklist = useCallback(() => {
    setChecklist((prev) => prev.map((item) => ({ ...item, checked: false })));
    showToast('Pre-Trade Checklist reset.');
  }, [showToast]);

  const handleAddChecklist = useCallback(
    (cat: ChecklistCategory, text: string, weight: number) => {
      const next: ChecklistItem = {
        id: `c_${Date.now()}`,
        cat,
        text,
        weight,
        checked: false,
      };
      setChecklist((prev) => [...prev, next]);
      showToast('Added checklist rule.');
    },
    [showToast]
  );

  // Study Hub handlers
  const handleToggleDailyStep = useCallback(
    (stepId: string, checked: boolean) => {
      const today = new Date().toISOString().slice(0, 10);
      setDailyRoutine((prev) => ({
        date: today,
        done: { ...(prev.date === today ? prev.done : {}), [stepId]: checked },
      }));
      if (checked) bumpStreak();
    },
    [bumpStreak]
  );

  const handleToggleRoadmapTask = useCallback(
    (monthNum: number, taskId: string, done: boolean) => {
      setRoadmap((prev) =>
        prev.map((m) =>
          m.month !== monthNum
            ? m
            : {
                ...m,
                tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, done } : t)),
              }
        )
      );
      if (done) bumpStreak();
    },
    [bumpStreak]
  );

  const handleUpdateRoadmapNote = useCallback(
    (monthNum: number, taskId: string, note: string) => {
      setRoadmap((prev) =>
        prev.map((m) =>
          m.month !== monthNum
            ? m
            : {
                ...m,
                tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, note } : t)),
              }
        )
      );
    },
    []
  );

  const handleAddCustomRoadmapTask = useCallback(
    (monthNum: number, title: string, track: RoadmapTrack) => {
      setRoadmap((prev) =>
        prev.map((m) =>
          m.month !== monthNum
            ? m
            : {
                ...m,
                tasks: [
                  ...m.tasks,
                  {
                    id: `custom_${Date.now()}`,
                    title,
                    track,
                    done: false,
                    note: '',
                  },
                ],
              }
        )
      );
      showToast(`Added episode to Month ${monthNum}.`);
    },
    [showToast]
  );

  const handleResetRoadmap = useCallback(() => {
    const fresh = JSON.parse(JSON.stringify(SEED_ROADMAP)) as RoadmapMonth[];
    setRoadmap(fresh);
    showToast('11-Month Roadmap reset to default.');
  }, [showToast]);

  const handleToggleMastery = useCallback((cardId: string) => {
    setMasteredIds((prev) =>
      prev.includes(cardId) ? prev.filter((id) => id !== cardId) : [...prev, cardId]
    );
  }, []);

  const handleAddNote = useCallback(
    (title: string, tag: StudyNote['tag'], body: string) => {
      const next: StudyNote = {
        id: `n_${Date.now()}`,
        title,
        tag,
        date: new Date().toISOString().slice(0, 10),
        body,
      };
      setNotes((prev) => [next, ...prev]);
      showToast('Study note saved.');
    },
    [showToast]
  );

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast('Study note deleted.');
    },
    [showToast]
  );

  // Symbol map handlers
  const handleAddSymbolMapping = useCallback(
    (tv: string, mt5: string) => {
      setSymbolMap((prev) => [...prev, { tv, mt5 }]);
      showToast(`Mapped ${tv} → ${mt5}.`);
    },
    [showToast]
  );

  const handleDeleteSymbolMapping = useCallback(
    (index: number) => {
      setSymbolMap((prev) => prev.filter((_, idx) => idx !== index));
      showToast('Symbol mapping removed.');
    },
    [showToast]
  );

  // Price Alerts handlers
  const handleAddAlert = useCallback(
    (symbol: CoreSymbol, condition: AlertCondition, targetPrice: number, note: string) => {
      const next: PriceAlert = {
        id: `al_${Date.now()}`,
        symbol,
        condition,
        targetPrice,
        note,
        active: true,
        triggeredAt: null,
        triggeredPrice: null,
        createdAt: new Date().toISOString(),
      };
      setPriceAlerts((prev) => [next, ...prev]);
      showToast(`Added ${symbol} alert (${condition} ${targetPrice}).`);
    },
    [showToast]
  );

  const handleToggleAlert = useCallback((id: string) => {
    setPriceAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, active: !a.active } : a))
    );
  }, []);

  const handleResetAlert = useCallback((id: string) => {
    setPriceAlerts((prev) =>
      prev.map((a) =>
        a.id === id
          ? { ...a, active: true, triggeredAt: null, triggeredPrice: null }
          : a
      )
    );
  }, []);

  const handleDeleteAlert = useCallback(
    (id: string) => {
      setPriceAlerts((prev) => prev.filter((a) => a.id !== id));
      showToast('Price alert removed.');
    },
    [showToast]
  );

  const handleTriggerAlert = useCallback(
    (id: string, livePrice: number) => {
      setPriceAlerts((prev) =>
        prev.map((a) => {
          if (a.id !== id || a.triggeredAt) return a;
          showToast(
            `ALERT TRIGGERED: ${a.symbol} hit ${livePrice} (${a.condition} ${a.targetPrice})`
          );
          return {
            ...a,
            triggeredAt: new Date().toISOString(),
            triggeredPrice: livePrice,
          };
        })
      );
    },
    [showToast]
  );

  // Chart Overlay & Customization handlers
  const handleUpdateOverlays = useCallback(
    (updater: (prev: ChartOverlayToggles) => ChartOverlayToggles) => {
      setSettings((prev) => ({ ...prev, overlays: updater(prev.overlays) }));
    },
    []
  );

  const handleOpenCustomize = useCallback((section: CustomizeSection = 'overlays') => {
    setCustomizeSection(section);
    setCustomizeOpen(true);
    setSidebarOpen(false);
  }, []);

  const handleResetSettings = useCallback(() => {
    setSettings(DEFAULT_TERMINAL_SETTINGS);
    showToast('Terminal customizations reset to defaults.');
  }, [showToast]);

  // Scanner -> Chart / Coach bridge
  const handleInspectSymbolOnChart = useCallback((sym: CoreSymbol) => {
    setChartJumpSymbol(sym);
    setActiveTab('chart');
  }, []);

  const handleAskCoachSetup = useCallback((res: FourStepSetupResult) => {
    setActiveTab('coach');
    const summaryLines = res.steps.map(
      (s) => `- (${s.key}) ${s.passed ? 'PASS' : 'FAIL'} — ${s.label}: ${s.detail}`
    );
    const prompt = [
      `Review this 4-Step Scanner result for ${res.symbol} (Score ${res.score}/4, Status: ${res.status}):`,
      ...summaryLines,
      `Fib OTE 62-79% tie-breaker: ${res.oteTieBreaker ? 'Aligned' : 'Not aligned / N/A'}`,
      `Sweep-wick SL: ${res.suggestedStopBeyondSweepWick ?? 'Unavailable'}`,
      'Tell me if this meets my A+ ICT/SMC/CRT rules or what confirmation I must wait for next.',
    ].join('\n');

    setQueuedPrompt({ id: Date.now(), text: prompt, image: null });
  }, []);

  // Coach handlers
  const handleClearCoachChat = useCallback(() => {
    setCoachMessages([
      { ...DEFAULT_COACH_WELCOME, ts: new Date().toISOString().slice(11, 16) },
    ]);
    showToast('AI Coach conversation cleared.');
  }, [showToast]);

  const handleAskCoachAboutTrade = useCallback((trade: Trade) => {
    setDrawerState({ type: 'closed' });
    setActiveTab('coach');

    let attachedImg: PendingCoachImage | null = null;
    const rawDataImg = [trade.imgBefore, trade.imgAfter].find(
      (s) => typeof s === 'string' && s.startsWith('data:image/')
    );
    if (rawDataImg) {
      const match = rawDataImg.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        attachedImg = {
          mimeType: match[1],
          data: match[2],
          dataUrl: rawDataImg,
          name: `${trade.pair}-${trade.date}.png`,
        };
      }
    }

    const prompt = [
      `Review my ${trade.pair} ${trade.side} trade on ${trade.date} (${trade.time || 'N/A'} UTC, ${trade.killzone} Killzone).`,
      `Model: ${trade.strategy} | Grade: ${trade.grade} | Emotion: ${trade.emotion} | Confidence: ${trade.conf}%`,
      `Entry: ${trade.entry} | SL: ${trade.sl} | TP: ${trade.tp} | Exit: ${trade.exit} | Result: ${trade.pnl >= 0 ? '+' : ''}$${trade.pnl} (${trade.r >= 0 ? '+' : ''}${trade.r}R)`,
      trade.thesis ? `Thesis: ${trade.thesis}` : '',
      trade.lesson ? `Lesson logged: ${trade.lesson}` : '',
      'Grade my ICT/SMC/CRT execution, liquidity targeting, risk discipline, and tell me one thing to keep and one thing to fix.',
    ]
      .filter(Boolean)
      .join('\n');

    setQueuedPrompt({
      id: Date.now(),
      text: prompt,
      image: attachedImg,
    });
  }, []);

  const handleOpenDayReview = useCallback((day: DaySummary) => {
    setDrawerState({ type: 'day', day });
  }, []);

  const handleSelectTab = (tab: TerminalTab) => {
    setActiveTab(tab);
    setSidebarOpen(false);
  };

  const navClass = (tab: TerminalTab) =>
    activeTab === tab
      ? 'nav-item-active flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition'
      : 'flex w-full items-center justify-between gap-2 rounded-lg border border-transparent px-3 py-2 text-left text-xs font-medium text-slate-400 transition hover:bg-[var(--term-elevated)]/60 hover:text-slate-100';

  const densityPadding =
    settings.density === 'compact'
      ? 'px-3 pt-3 pb-24 lg:px-5 lg:py-4'
      : settings.density === 'comfortable'
      ? 'px-4 pt-5 pb-24 lg:px-8 lg:py-8'
      : 'px-3.5 pt-4 pb-24 lg:px-6 lg:py-6';

  const meta = TAB_META[activeTab];

  return (
    <div
      data-theme={settings.theme}
      data-accent={settings.accent}
      className="min-h-screen bg-[var(--term-bg)] text-slate-200"
    >
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] lg:hidden"
        />
      )}

      {/* Left Sidebar (Desktop fixed + Mobile slide-over) */}
      <aside
        aria-label="Primary Navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[var(--term-border)] bg-[var(--term-card)] transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-14 items-center justify-between border-b border-[var(--term-border)] px-4 lg:h-16">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-500/40 bg-blue-500/15 text-blue-400">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold tracking-tight text-white">
                  {settings.brandName || 'APEX ICT'}
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1 py-0.5 font-mono text-[9px] font-semibold text-emerald-400">
                  PRO
                </span>
              </div>
              <p className="truncate text-[10px] text-slate-400">
                {settings.brandSubtitle || 'SMC · CRT · Killzone OS'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[var(--term-elevated)] hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Core Workspace
          </p>

          <button
            type="button"
            onClick={() => handleSelectTab('dashboard')}
            className={navClass('dashboard')}
          >
            <span className="flex items-center gap-3">
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Dashboard &amp; Calendar</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('journal')}
            className={navClass('journal')}
          >
            <span className="flex items-center gap-3">
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Trade Journal</span>
            </span>
            <span className="rounded bg-blue-500/20 px-1.5 py-0.5 font-mono text-[10px] text-blue-300 tabular">
              {trades.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('checklist')}
            className={navClass('checklist')}
          >
            <span className="flex items-center gap-3">
              <CheckSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Pre-Trade Checklist</span>
            </span>
            <span className="rounded bg-[var(--term-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular">
              {checklistReadiness}%
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('study')}
            className={navClass('study')}
          >
            <span className="flex items-center gap-3">
              <GraduationCap className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Study Hub</span>
            </span>
          </button>

          <p className="px-2.5 pt-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Market &amp; Execution
          </p>

          <button
            type="button"
            onClick={() => handleSelectTab('chart')}
            className={navClass('chart')}
          >
            <span className="flex items-center gap-3">
              <LineChart className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Chart &amp; Execution</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('scanner')}
            className={navClass('scanner')}
          >
            <span className="flex items-center gap-3">
              <Crosshair className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>4-Step Scanner</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('alerts')}
            className={navClass('alerts')}
          >
            <span className="flex items-center gap-3">
              <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Alerts &amp; News</span>
            </span>
            {activeAlertsCount > 0 && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 tabular">
                {activeAlertsCount}
              </span>
            )}
          </button>

          <p className="px-2.5 pt-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Intelligence &amp; Desk
          </p>

          <button
            type="button"
            onClick={() => handleSelectTab('coach')}
            className={navClass('coach')}
          >
            <span className="flex items-center gap-3">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>AI Trade Coach</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('connectors')}
            className={navClass('connectors')}
          >
            <span className="flex items-center gap-3">
              <Webhook className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Connectors &amp; MT5</span>
            </span>
          </button>
        </nav>

        {/* Bottom Account, Customize & DST-Aware Killzone Clock */}
        <div className="border-t border-[var(--term-border)] p-3 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setAuthModalOpen(true);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-2.5 py-2 text-left text-[11px] transition hover:border-[var(--term-border-strong)]"
            >
              <Cloud
                className={`h-3.5 w-3.5 shrink-0 ${
                  userEmail
                    ? 'text-emerald-400'
                    : isSupabaseConfigured()
                    ? 'text-blue-400'
                    : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span className="truncate font-medium text-slate-200">
                {userEmail
                  ? userEmail
                  : isSupabaseConfigured()
                  ? 'Sign In (Cloud)'
                  : 'Local Mode'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenCustomize('overlays')}
              aria-label="Open Terminal Customizer"
              title="Customize Terminal"
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setMigrationOpen(true);
              }}
              aria-label="Open Sync and Import Drawer"
              title="Sync, Export & Import"
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-500">
              <span>Harare (CAT)</span>
              <span className="font-mono text-slate-400">{killzoneStatus.nyClock}</span>
            </div>
            <div className="font-mono text-sm font-bold text-white tabular">
              {killzoneStatus.harareClock}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`font-semibold truncate ${
                  killzoneStatus.activeSession ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {killzoneStatus.activeSession
                  ? killzoneStatus.activeSession.shortLabel
                  : 'Off-Killzone'}
              </span>
              <span className="font-mono text-[10px] text-blue-300 tabular shrink-0">
                {killzoneStatus.countdownLabel}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Single-Row Top Header (52px mobile, 64px desktop) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-[var(--term-border)] bg-[var(--term-bg)]/95 px-3.5 backdrop-blur-md lg:h-16 lg:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--term-border)] bg-[var(--term-card)] text-slate-300 hover:border-[var(--term-border-strong)] hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-white lg:text-base">
                {meta.title}
              </h1>
              <p className="hidden truncate text-[11px] text-slate-400 lg:block">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => handleOpenCustomize(activeTab === 'chart' ? 'overlays' : 'appearance')}
              aria-label="Customize Terminal"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-card)] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white whitespace-nowrap shrink-0 sm:px-3"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Customize</span>
            </button>
            <button
              type="button"
              onClick={() => setMigrationOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-card)] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white whitespace-nowrap shrink-0"
              aria-label="Sync and Import Data"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sync &amp; Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-card)] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenNewTrade()}
              className="accent-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log Trade</span>
            </button>
          </div>
        </header>

        {/* Active View Workspace */}
        <main className={`flex-1 ${densityPadding}`}>
          {activeTab === 'dashboard' && (
            <DashboardView
              trades={trades}
              onOpenDayReview={handleOpenDayReview}
              onOpenLogModal={handleOpenNewTrade}
            />
          )}

          {activeTab === 'journal' && (
            <TradeJournalView
              trades={trades}
              onEditTrade={handleEditTrade}
              onReviewTrade={(trade) => setDrawerState({ type: 'trade', trade })}
              onExportCsv={handleExportCsv}
              onOpenLogModal={() => handleOpenNewTrade()}
            />
          )}

          {activeTab === 'checklist' && (
            <ChecklistView
              checklist={checklist}
              defaultAccountBalance={settings.defaultAccountBalance}
              defaultRiskPct={settings.defaultRiskPct}
              onToggleItem={handleToggleChecklist}
              onDeleteItem={handleDeleteChecklist}
              onResetChecklist={handleResetChecklist}
              onAddItem={handleAddChecklist}
              onSendToJournal={(prefill) => handleOpenNewTrade(prefill)}
            />
          )}

          {activeTab === 'study' && (
            <StudyHubView
              roadmap={roadmap}
              dailyRoutine={dailyRoutine}
              streak={streak}
              masteredIds={masteredIds}
              notes={notes}
              killzoneStatus={killzoneStatus}
              onToggleDailyStep={handleToggleDailyStep}
              onToggleTask={handleToggleRoadmapTask}
              onUpdateTaskNote={handleUpdateRoadmapNote}
              onAddCustomTask={handleAddCustomRoadmapTask}
              onResetRoadmap={handleResetRoadmap}
              onToggleMastery={handleToggleMastery}
              onAddNote={handleAddNote}
              onDeleteNote={handleDeleteNote}
            />
          )}

          {activeTab === 'coach' && (
            <CoachView
              messages={coachMessages}
              trades={trades}
              roadmap={roadmap}
              checklist={checklist}
              dailyRoutine={dailyRoutine}
              streak={streak}
              killzoneStatus={killzoneStatus}
              pendingImage={pendingCoachImage}
              onSetPendingImage={setPendingCoachImage}
              onUpdateMessages={setCoachMessages}
              onClearChat={handleClearCoachChat}
              onToast={showToast}
              queuedPrompt={queuedPrompt}
              onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
            />
          )}

          {activeTab === 'chart' && (
            <ChartExecutionView
              trades={trades}
              killzoneStatus={killzoneStatus}
              settings={settings}
              externalSymbol={chartJumpSymbol}
              onConsumeExternalSymbol={() => setChartJumpSymbol(null)}
              onUpdateOverlays={handleUpdateOverlays}
              onOpenCustomize={handleOpenCustomize}
              onReviewTrade={(trade) => setDrawerState({ type: 'trade', trade })}
              onLogReplayTrade={(prefill) => handleOpenNewTrade(prefill)}
            />
          )}

          {activeTab === 'scanner' && (
            <ScannerView
              killzoneStatus={killzoneStatus}
              onInspectSymbolOnChart={handleInspectSymbolOnChart}
              onLogSetup={(prefill) => handleOpenNewTrade(prefill)}
              onAskCoachSetup={handleAskCoachSetup}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsCalendarView
              alerts={priceAlerts}
              onAddAlert={handleAddAlert}
              onToggleAlert={handleToggleAlert}
              onResetAlert={handleResetAlert}
              onDeleteAlert={handleDeleteAlert}
              onTriggerAlert={handleTriggerAlert}
              onToast={showToast}
            />
          )}

          {activeTab === 'connectors' && (
            <ConnectorsView
              symbolMap={symbolMap}
              onAddMapping={handleAddSymbolMapping}
              onDeleteMapping={handleDeleteSymbolMapping}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (5 primary tabs, 60px height) */}
      <nav
        aria-label="Mobile Navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid h-[60px] grid-cols-5 border-t border-[var(--term-border)] bg-[var(--term-card)]/95 backdrop-blur-md lg:hidden"
      >
        {(
          [
            { id: 'journal', label: 'Journal', Icon: BookOpen },
            { id: 'chart', label: 'Chart', Icon: LineChart },
            { id: 'scanner', label: 'Scanner', Icon: Crosshair },
            { id: 'alerts', label: 'Alerts', Icon: BellRing },
            { id: 'coach', label: 'Coach', Icon: Sparkles },
          ] as const
        ).map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectTab(id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition ${
                isActive ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals, Drawers & Notifications */}
      <TradeModal
        isOpen={modalOpen}
        editingTrade={editingTrade}
        prefill={tradePrefill}
        onClose={() => {
          setModalOpen(false);
          setEditingTrade(null);
          setTradePrefill(null);
        }}
        onSave={handleSaveTrade}
        onUploadScreenshot={userId ? handleUploadScreenshot : undefined}
        onToast={showToast}
      />

      <TradeReviewDrawer
        state={drawerState}
        signedImageUrls={signedImageUrls}
        onClose={() => setDrawerState({ type: 'closed' })}
        onSelectTrade={(trade) => setDrawerState({ type: 'trade', trade })}
        onEditTrade={handleEditTrade}
        onDeleteTrade={handleDeleteTrade}
        onAskCoach={handleAskCoachAboutTrade}
        onLogForDay={(prefill) => {
          setDrawerState({ type: 'closed' });
          handleOpenNewTrade(prefill);
        }}
      />

      <AuthModal
        isOpen={authModalOpen}
        userEmail={userEmail}
        onClose={() => setAuthModalOpen(false)}
        onSignOut={handleSignOut}
        onToast={showToast}
      />

      <DataMigrationDrawer
        isOpen={migrationOpen}
        onClose={() => setMigrationOpen(false)}
        userEmail={userEmail}
        isSyncingCloud={isSyncingCloud}
        snapshot={currentSnapshot}
        onOpenAuth={() => {
          setMigrationOpen(false);
          setAuthModalOpen(true);
        }}
        onPushLocalToCloud={handlePushLocalToCloud}
        onSignOut={handleSignOut}
        onApplyJsonImport={handleApplyJsonImport}
        onApplyCsvImport={handleApplyCsvImport}
        onToast={showToast}
      />

      <CustomizationDrawer
        isOpen={customizeOpen}
        initialSection={customizeSection}
        settings={settings}
        onChange={setSettings}
        onReset={handleResetSettings}
        onClose={() => setCustomizeOpen(false)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 bottom-20 z-50 max-w-sm rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-2xl lg:bottom-5 ${
            toast.isError
              ? 'border-rose-500/50 bg-[var(--term-card)] text-rose-300'
              : 'border-emerald-500/40 bg-[var(--term-card)] text-emerald-300'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
