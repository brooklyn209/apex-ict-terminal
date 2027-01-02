export type TerminalTab =
  | 'dashboard'
  | 'journal'
  | 'checklist'
  | 'study'
  | 'coach'
  | 'chart'
  | 'scanner'
  | 'alerts'
  | 'connectors';

export type StudySubTab = 'roadmap' | 'playbook' | 'flashcards' | 'notes' | 'library';

export type TradeSide = 'Long' | 'Short';
export type StrategyType = 'ICT' | 'SMC' | 'CRT' | 'JeaFx Hybrid';
export type KillzoneName = 'London' | 'NY AM' | 'NY PM' | 'Asian';
export type EmotionType = 'Calm' | 'Confident' | 'Hesitant' | 'FOMO' | 'Revenge' | 'Tilted';
export type GradeType = 'A+' | 'A' | 'B' | 'C';

export interface Trade {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM UTC
  pair: string;
  side: TradeSide;
  strategy: StrategyType;
  killzone: KillzoneName;
  entry: number;
  sl: number;
  tp: number;
  exit: number;
  lots: number;
  risk: number;
  pnl: number;
  r: number;
  conf: number;
  emotion: EmotionType;
  grade: GradeType;
  thesis: string;
  lesson: string;
  notes: string;
  imgBefore: string;
  imgAfter: string;
}

export type ChecklistCategory = 'HTF Bias' | 'Liquidity' | 'Entry Trigger' | 'Risk & Timing';

export interface ChecklistItem {
  id: string;
  cat: ChecklistCategory;
  text: string;
  weight: number;
  checked: boolean;
}

export interface Flashcard {
  id: string;
  tag: 'ICT' | 'SMC' | 'CRT' | 'Psychology';
  q: string;
  a: string;
}

export interface StudyNote {
  id: string;
  title: string;
  tag: 'ICT' | 'SMC' | 'CRT' | 'Psychology';
  date: string;
  body: string;
}

export interface SymbolMapping {
  tv: string;
  mt5: string;
}

export interface DailyRoutineStep {
  id: string;
  label: string;
  desc: string;
}

export interface DailyRoutineState {
  date: string;
  done: Record<string, boolean>;
}

export interface StreakData {
  count: number;
  lastDate: string;
}

export type RoadmapTrack =
  | 'ICT 2016'
  | 'ICT 2022'
  | 'JeaFx'
  | 'SMC Playbook'
  | 'Hybrid CRT'
  | 'Chart Practice';

export interface RoadmapTask {
  id: string;
  title: string;
  track: RoadmapTrack;
  done: boolean;
  note: string;
}

export interface RoadmapMonth {
  month: number;
  phase: string;
  title: string;
  track: RoadmapTrack;
  goal: string;
  tasks: RoadmapTask[];
}

export interface CoachMessage {
  role: 'user' | 'model';
  text: string;
  ts: string;
  imagePreview?: string | null;
}

export interface PendingCoachImage {
  mimeType: string;
  data: string;
  dataUrl: string;
  name: string;
}

export interface TradePrefill {
  date?: string;
  time?: string;
  pair?: string;
  side?: TradeSide;
  strategy?: StrategyType;
  killzone?: KillzoneName;
  entry?: number;
  sl?: number;
  tp?: number;
  exit?: number;
  lots?: number;
  risk?: number;
  conf?: number;
  grade?: GradeType;
  thesis?: string;
}

export interface WebhookLogEntry {
  id: string;
  alertId?: string;
  ts: string;
  symbol: string;
  mt5Symbol: string;
  action: 'buy' | 'sell';
  lotSize?: number;
  price?: number | null;
  strategy?: string;
  status: string;
  verified?: boolean;
  executionMode?: 'demo_log_only';
  orderPlaced?: boolean;
}

export type CoreSymbol = 'XAUUSD' | 'US100' | 'EURUSD' | 'GBPUSD';
export type ChartTimeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D';

export interface ChartOverlayToggles {
  fvg: boolean;
  orderBlocks: boolean;
  structure: boolean; // BOS / CHoCH
  liquiditySweeps: boolean;
  pdhPdl: boolean;
  asianRange: boolean;
  killzones: boolean;
  journalMarkers: boolean;
}

export interface ChartOverlayColors {
  candleUp: string;
  candleDown: string;
  fvgBull: string;
  fvgBear: string;
  obBull: string;
  obBear: string;
  structureBull: string;
  structureBear: string;
  pdhPdl: string;
  asianRange: string;
  liquiditySweep: string;
}

export interface ChartEngineSettings {
  swingLookback: number; // 2..6
  maxFvgZones: number; // 1..10
  maxObZones: number; // 1..8
  unmitigatedOnly: boolean;
  showZoneLabels: boolean;
}

export type TerminalThemePreset = 'terminal' | 'obsidian' | 'midnight' | 'slate';
export type TerminalAccentId = 'blue' | 'emerald' | 'amber' | 'violet' | 'cyan';
export type TerminalDensity = 'compact' | 'standard' | 'comfortable';
export type DisplayTimezone =
  | 'Africa/Harare'
  | 'America/New_York'
  | 'Europe/London'
  | 'UTC';

export interface TerminalSettings {
  brandName: string;
  brandSubtitle: string;
  theme: TerminalThemePreset;
  accent: TerminalAccentId;
  density: TerminalDensity;
  defaultTab: TerminalTab;
  defaultSymbol: CoreSymbol;
  defaultTimeframe: ChartTimeframe;
  displayTimezone: DisplayTimezone;
  defaultAccountBalance: number;
  defaultRiskPct: number;
  visibleWatchlistSymbols: CoreSymbol[];
  overlays: ChartOverlayToggles;
  overlayColors: ChartOverlayColors;
  chartEngine: ChartEngineSettings;
}

export const DEFAULT_TERMINAL_SETTINGS: TerminalSettings = {
  brandName: 'APEX ICT',
  brandSubtitle: 'SMC · CRT · Killzone OS',
  theme: 'terminal',
  accent: 'blue',
  density: 'standard',
  defaultTab: 'journal',
  defaultSymbol: 'XAUUSD',
  defaultTimeframe: '15m',
  displayTimezone: 'Africa/Harare',
  defaultAccountBalance: 10000,
  defaultRiskPct: 1,
  visibleWatchlistSymbols: ['XAUUSD', 'US100', 'EURUSD', 'GBPUSD'],
  overlays: {
    fvg: true,
    orderBlocks: true,
    structure: true,
    liquiditySweeps: true,
    pdhPdl: true,
    asianRange: true,
    killzones: true,
    journalMarkers: true,
  },
  overlayColors: {
    candleUp: '#10b981',
    candleDown: '#ef4444',
    fvgBull: '#22c55e',
    fvgBear: '#f43f5e',
    obBull: '#3b82f6',
    obBear: '#f97316',
    structureBull: '#34d399',
    structureBear: '#fb7185',
    pdhPdl: '#eab308',
    asianRange: '#a855f7',
    liquiditySweep: '#38bdf8',
  },
  chartEngine: {
    swingLookback: 3,
    maxFvgZones: 5,
    maxObZones: 4,
    unmitigatedOnly: true,
    showZoneLabels: true,
  },
};

export type AlertCondition = 'above' | 'below';

export interface PriceAlert {
  id: string;
  symbol: CoreSymbol;
  condition: AlertCondition;
  targetPrice: number;
  note: string;
  active: boolean;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  createdAt: string;
}
