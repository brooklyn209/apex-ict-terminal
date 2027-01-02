import {
  DEFAULT_CHECKLIST,
  DEFAULT_COACH_WELCOME,
  DEFAULT_MAP,
  SEED_NOTES,
  SEED_ROADMAP,
  SEED_TRADES,
} from '@/data/seedData';
import {
  DEFAULT_TERMINAL_SETTINGS,
  type ChecklistItem,
  type CoachMessage,
  type DailyRoutineState,
  type PriceAlert,
  type RoadmapMonth,
  type StreakData,
  type StudyNote,
  type SymbolMapping,
  type TerminalSettings,
  type Trade,
} from '@/types/terminal';

export const STORAGE_KEYS = {
  TRADES: 'apex_ict_trades_v2',
  CHECKLIST: 'apex_ict_checklist_v2',
  NOTES: 'apex_ict_notes_v2',
  MASTERY: 'apex_ict_mastery_v2',
  MAP: 'apex_ict_symmap_v2',
  ROADMAP: 'apex_ict_roadmap_v3',
  ROADMAP_OLD: 'apex_ict_roadmap_v2',
  STREAK: 'apex_ict_streak_v2',
  DAILY: 'apex_ict_daily_routine_v1',
  COACH: 'apex_ict_coach_chat_v1',
  SETTINGS: 'apex_ict_settings_v1',
  ALERTS: 'apex_ict_price_alerts_v1',
} as const;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return clone(fallback);
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : clone(fallback);
  } catch {
    return clone(fallback);
  }
}

export function saveJSON<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadTrades(): Trade[] {
  return loadJSON<Trade[]>(STORAGE_KEYS.TRADES, SEED_TRADES);
}

export function loadChecklist(): ChecklistItem[] {
  return loadJSON<ChecklistItem[]>(STORAGE_KEYS.CHECKLIST, DEFAULT_CHECKLIST);
}

export function loadNotes(): StudyNote[] {
  return loadJSON<StudyNote[]>(STORAGE_KEYS.NOTES, SEED_NOTES);
}

export function loadMastery(): string[] {
  return loadJSON<string[]>(STORAGE_KEYS.MASTERY, []);
}

export function loadSymbolMap(): SymbolMapping[] {
  return loadJSON<SymbolMapping[]>(STORAGE_KEYS.MAP, DEFAULT_MAP);
}

export function loadStreak(): StreakData {
  const today = new Date().toISOString().slice(0, 10);
  return loadJSON<StreakData>(STORAGE_KEYS.STREAK, { count: 1, lastDate: today });
}

export function loadDailyRoutine(): DailyRoutineState {
  const today = new Date().toISOString().slice(0, 10);
  const saved = loadJSON<DailyRoutineState>(STORAGE_KEYS.DAILY, { date: today, done: {} });
  if (saved.date !== today) {
    const reset: DailyRoutineState = { date: today, done: {} };
    saveJSON(STORAGE_KEYS.DAILY, reset);
    return reset;
  }
  return saved;
}

export function loadRoadmapWithMigration(): RoadmapMonth[] {
  if (typeof window === 'undefined') return clone(SEED_ROADMAP);
  const savedV3 = window.localStorage.getItem(STORAGE_KEYS.ROADMAP);
  if (savedV3) {
    return loadJSON<RoadmapMonth[]>(STORAGE_KEYS.ROADMAP, SEED_ROADMAP);
  }
  const fresh = clone(SEED_ROADMAP);
  const oldV2 = loadJSON<RoadmapMonth[] | null>(STORAGE_KEYS.ROADMAP_OLD, null);
  if (Array.isArray(oldV2)) {
    const oldMap = new Map<string, { done?: boolean; note?: string }>();
    oldV2.forEach((m) => (m.tasks || []).forEach((t) => oldMap.set(t.id, t)));
    fresh.forEach((m) => {
      m.tasks.forEach((t) => {
        const prev = oldMap.get(t.id);
        if (prev) {
          t.done = Boolean(prev.done);
          if (prev.note) t.note = prev.note;
        }
      });
    });
  }
  saveJSON(STORAGE_KEYS.ROADMAP, fresh);
  return fresh;
}

export function loadCoachMessages(): CoachMessage[] {
  const fallback = [{ ...DEFAULT_COACH_WELCOME, ts: new Date().toISOString().slice(11, 16) }];
  return loadJSON<CoachMessage[]>(STORAGE_KEYS.COACH, fallback);
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val) ? val : fallback;
}

export function mergeTerminalSettings(
  partial: Partial<TerminalSettings> | null | undefined
): TerminalSettings {
  const d = DEFAULT_TERMINAL_SETTINGS;
  if (!partial || typeof partial !== 'object') return clone(d);

  return {
    brandName:
      typeof partial.brandName === 'string' && partial.brandName.trim()
        ? partial.brandName.trim().slice(0, 28)
        : d.brandName,
    brandSubtitle:
      typeof partial.brandSubtitle === 'string' && partial.brandSubtitle.trim()
        ? partial.brandSubtitle.trim().slice(0, 40)
        : d.brandSubtitle,
    theme:
      partial.theme === 'terminal' ||
      partial.theme === 'obsidian' ||
      partial.theme === 'midnight' ||
      partial.theme === 'slate'
        ? partial.theme
        : d.theme,
    accent:
      partial.accent === 'blue' ||
      partial.accent === 'emerald' ||
      partial.accent === 'amber' ||
      partial.accent === 'violet' ||
      partial.accent === 'cyan'
        ? partial.accent
        : d.accent,
    density:
      partial.density === 'compact' ||
      partial.density === 'standard' ||
      partial.density === 'comfortable'
        ? partial.density
        : d.density,
    defaultTab: partial.defaultTab ?? d.defaultTab,
    defaultSymbol: partial.defaultSymbol ?? d.defaultSymbol,
    defaultTimeframe: partial.defaultTimeframe ?? d.defaultTimeframe,
    displayTimezone: partial.displayTimezone ?? d.displayTimezone,
    defaultAccountBalance:
      typeof partial.defaultAccountBalance === 'number' &&
      Number.isFinite(partial.defaultAccountBalance) &&
      partial.defaultAccountBalance > 0
        ? partial.defaultAccountBalance
        : d.defaultAccountBalance,
    defaultRiskPct:
      typeof partial.defaultRiskPct === 'number' &&
      Number.isFinite(partial.defaultRiskPct) &&
      partial.defaultRiskPct > 0 &&
      partial.defaultRiskPct <= 25
        ? partial.defaultRiskPct
        : d.defaultRiskPct,
    visibleWatchlistSymbols:
      Array.isArray(partial.visibleWatchlistSymbols) &&
      partial.visibleWatchlistSymbols.length > 0
        ? partial.visibleWatchlistSymbols
        : [...d.visibleWatchlistSymbols],
    overlays: {
      fvg: partial.overlays?.fvg ?? d.overlays.fvg,
      orderBlocks: partial.overlays?.orderBlocks ?? d.overlays.orderBlocks,
      structure: partial.overlays?.structure ?? d.overlays.structure,
      liquiditySweeps: partial.overlays?.liquiditySweeps ?? d.overlays.liquiditySweeps,
      pdhPdl: partial.overlays?.pdhPdl ?? d.overlays.pdhPdl,
      asianRange: partial.overlays?.asianRange ?? d.overlays.asianRange,
      killzones: partial.overlays?.killzones ?? d.overlays.killzones,
      journalMarkers: partial.overlays?.journalMarkers ?? d.overlays.journalMarkers,
    },
    overlayColors: {
      candleUp: safeHex(partial.overlayColors?.candleUp, d.overlayColors.candleUp),
      candleDown: safeHex(partial.overlayColors?.candleDown, d.overlayColors.candleDown),
      fvgBull: safeHex(partial.overlayColors?.fvgBull, d.overlayColors.fvgBull),
      fvgBear: safeHex(partial.overlayColors?.fvgBear, d.overlayColors.fvgBear),
      obBull: safeHex(partial.overlayColors?.obBull, d.overlayColors.obBull),
      obBear: safeHex(partial.overlayColors?.obBear, d.overlayColors.obBear),
      structureBull: safeHex(
        partial.overlayColors?.structureBull,
        d.overlayColors.structureBull
      ),
      structureBear: safeHex(
        partial.overlayColors?.structureBear,
        d.overlayColors.structureBear
      ),
      pdhPdl: safeHex(partial.overlayColors?.pdhPdl, d.overlayColors.pdhPdl),
      asianRange: safeHex(partial.overlayColors?.asianRange, d.overlayColors.asianRange),
      liquiditySweep: safeHex(
        partial.overlayColors?.liquiditySweep,
        d.overlayColors.liquiditySweep
      ),
    },
    chartEngine: {
      swingLookback: Math.max(
        2,
        Math.min(6, Math.round(partial.chartEngine?.swingLookback ?? d.chartEngine.swingLookback))
      ),
      maxFvgZones: Math.max(
        1,
        Math.min(10, Math.round(partial.chartEngine?.maxFvgZones ?? d.chartEngine.maxFvgZones))
      ),
      maxObZones: Math.max(
        1,
        Math.min(8, Math.round(partial.chartEngine?.maxObZones ?? d.chartEngine.maxObZones))
      ),
      unmitigatedOnly:
        partial.chartEngine?.unmitigatedOnly ?? d.chartEngine.unmitigatedOnly,
      showZoneLabels:
        partial.chartEngine?.showZoneLabels ?? d.chartEngine.showZoneLabels,
    },
  };
}

export function loadTerminalSettings(): TerminalSettings {
  const saved = loadJSON<Partial<TerminalSettings> | null>(STORAGE_KEYS.SETTINGS, null);
  return mergeTerminalSettings(saved);
}

export function loadPriceAlerts(): PriceAlert[] {
  return loadJSON<PriceAlert[]>(STORAGE_KEYS.ALERTS, []);
}
