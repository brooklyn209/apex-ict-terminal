import { SEED_ROADMAP } from '@/data/seedData';
import { isSafeImageSrc } from '@/lib/analytics';
import { STORAGE_KEYS, mergeTerminalSettings } from '@/lib/storage';
import type {
  ChecklistCategory,
  ChecklistItem,
  CoachMessage,
  DailyRoutineState,
  EmotionType,
  GradeType,
  KillzoneName,
  PriceAlert,
  RoadmapMonth,
  RoadmapTrack,
  StreakData,
  StrategyType,
  StudyNote,
  SymbolMapping,
  TerminalSettings,
  Trade,
  TradeSide,
} from '@/types/terminal';

export interface WorkspaceSnapshot {
  trades: Trade[];
  checklist: ChecklistItem[];
  notes: StudyNote[];
  masteredIds: string[];
  symbolMap: SymbolMapping[];
  roadmap: RoadmapMonth[];
  streak: StreakData;
  dailyRoutine: DailyRoutineState;
  coachMessages: CoachMessage[];
  settings?: TerminalSettings;
  priceAlerts?: PriceAlert[];
}

export interface WorkspaceBackupPayload extends WorkspaceSnapshot {
  schemaVersion: 2;
  exportedAt: string;
  source: 'apex-ict-terminal';
}

export interface ParsedBackupPreview {
  sourceFormat: 'backup_v2' | 'legacy_localstorage';
  trades: Trade[];
  checklist: ChecklistItem[] | null;
  notes: StudyNote[] | null;
  masteredIds: string[] | null;
  symbolMap: SymbolMapping[] | null;
  roadmap: RoadmapMonth[] | null;
  streak: StreakData | null;
  dailyRoutine: DailyRoutineState | null;
  coachMessages: CoachMessage[] | null;
  settings?: TerminalSettings | null;
  priceAlerts?: PriceAlert[] | null;
  summary: {
    tradesCount: number;
    roadmapDoneCount: number;
    roadmapTotalCount: number;
    checklistCount: number;
    notesCount: number;
    masteredCount: number;
    symbolMapCount: number;
    coachMessagesCount: number;
  };
}

export interface CsvParseResult {
  trades: Trade[];
  skippedRows: number;
  warnings: string[];
}

export interface DeduplicationResult {
  uniqueIncoming: Trade[];
  duplicateCount: number;
}

const VALID_SIDES: TradeSide[] = ['Long', 'Short'];
const VALID_STRATEGIES: StrategyType[] = ['ICT', 'SMC', 'CRT', 'JeaFx Hybrid'];
const VALID_KILLZONES: KillzoneName[] = ['London', 'NY AM', 'NY PM', 'Asian'];
const VALID_EMOTIONS: EmotionType[] = [
  'Calm',
  'Confident',
  'Hesitant',
  'FOMO',
  'Revenge',
  'Tilted',
];
const VALID_GRADES: GradeType[] = ['A+', 'A', 'B', 'C'];
const VALID_CHECKLIST_CATS: ChecklistCategory[] = [
  'HTF Bias',
  'Liquidity',
  'Entry Trigger',
  'Risk & Timing',
];
const VALID_NOTE_TAGS: StudyNote['tag'][] = ['ICT', 'SMC', 'CRT', 'Psychology'];
const VALID_TRACKS: RoadmapTrack[] = [
  'ICT 2016',
  'ICT 2022',
  'JeaFx',
  'SMC Playbook',
  'Hybrid CRT',
  'Chart Practice',
];

/**
 * One-line script users can paste into DevTools Console on their old single-file
 * apex-ict-terminal/index.html tab to download all apex_ict_* keys as a JSON file.
 */
export const OLD_APP_EXPORT_SNIPPET = `(()=>{const d={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('apex_ict_')){try{d[k]=JSON.parse(localStorage.getItem(k)||'null')}catch{d[k]=localStorage.getItem(k)}}}const b=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='apex-ict-legacy-export.json';a.click();})()`;

export function buildWorkspaceBackup(snapshot: WorkspaceSnapshot): WorkspaceBackupPayload {
  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    source: 'apex-ict-terminal',
    ...snapshot,
  };
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v.trim() : fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[$,%+\sR]/gi, '').replace(/,/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeDate(raw: unknown): string {
  const s = asString(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoMatch = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function normalizeSide(raw: unknown): TradeSide {
  const s = asString(raw).toLowerCase();
  if (s === 'short' || s === 'sell' || s === 's') return 'Short';
  return 'Long';
}

function normalizeStrategy(raw: unknown): StrategyType {
  const s = asString(raw).toLowerCase();
  if (s.includes('jeafx') || s.includes('hybrid')) return 'JeaFx Hybrid';
  if (s === 'smc') return 'SMC';
  if (s === 'crt') return 'CRT';
  const exact = VALID_STRATEGIES.find((item) => item.toLowerCase() === s);
  return exact ?? 'ICT';
}

function normalizeKillzone(raw: unknown): KillzoneName {
  const s = asString(raw).toLowerCase();
  if (s.includes('london')) return 'London';
  if (s.includes('pm')) return 'NY PM';
  if (s.includes('asia')) return 'Asian';
  const exact = VALID_KILLZONES.find((item) => item.toLowerCase() === s);
  return exact ?? 'NY AM';
}

function normalizeEmotion(raw: unknown): EmotionType {
  const s = asString(raw).toLowerCase();
  const exact = VALID_EMOTIONS.find((item) => item.toLowerCase() === s);
  return exact ?? 'Calm';
}

function normalizeGrade(raw: unknown): GradeType {
  const s = asString(raw).toUpperCase();
  const exact = VALID_GRADES.find((item) => item === s);
  return exact ?? 'A';
}

function sanitizeImageRef(raw: unknown): string {
  const s = asString(raw);
  if (!s) return '';
  if (s.startsWith('storage://trade-screenshots/')) return s;
  return isSafeImageSrc(s) ? s : '';
}

export function normalizeTrade(raw: unknown, idx = 0): Trade | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const pair = asString(r.pair || r.symbol || r.instrument).toUpperCase();
  if (!pair) return null;

  const risk = Math.max(0, asNumber(r.risk, 100));
  const pnl = asNumber(r.pnl ?? r.profit ?? r.netPnl, 0);
  const rawR = r.r ?? r.rMultiple ?? r.r_multiple;
  const rMult =
    rawR !== undefined && rawR !== ''
      ? asNumber(rawR, 0)
      : risk > 0
      ? Number((pnl / risk).toFixed(2))
      : 0;

  return {
    id: asString(r.id) || `imp_${Date.now()}_${idx}`,
    date: normalizeDate(r.date),
    time: asString(r.time, '13:30').slice(0, 10),
    pair,
    side: VALID_SIDES.includes(r.side as TradeSide)
      ? (r.side as TradeSide)
      : normalizeSide(r.side ?? r.direction ?? r.type),
    strategy: normalizeStrategy(r.strategy ?? r.model),
    killzone: normalizeKillzone(r.killzone ?? r.session),
    entry: asNumber(r.entry ?? r.openPrice, 0),
    sl: asNumber(r.sl ?? r.stopLoss, 0),
    tp: asNumber(r.tp ?? r.takeProfit, 0),
    exit: asNumber(r.exit ?? r.closePrice, 0),
    lots: Math.max(0, asNumber(r.lots ?? r.size ?? r.volume, 0)),
    risk,
    pnl,
    r: rMult,
    conf: Math.min(100, Math.max(0, Math.round(asNumber(r.conf ?? r.confluence, 80)))),
    emotion: normalizeEmotion(r.emotion ?? r.psychology),
    grade: normalizeGrade(r.grade),
    thesis: asString(r.thesis).slice(0, 2000),
    lesson: asString(r.lesson).slice(0, 2000),
    notes: asString(r.notes).slice(0, 4000),
    imgBefore: sanitizeImageRef(r.imgBefore ?? r.img_before),
    imgAfter: sanitizeImageRef(r.imgAfter ?? r.img_after),
  };
}

function normalizeChecklist(raw: unknown): ChecklistItem[] | null {
  if (!Array.isArray(raw)) return null;
  const items: ChecklistItem[] = [];
  raw.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const text = asString(obj.text);
    if (!text) return;
    const cat = VALID_CHECKLIST_CATS.includes(obj.cat as ChecklistCategory)
      ? (obj.cat as ChecklistCategory)
      : 'HTF Bias';
    items.push({
      id: asString(obj.id) || `c_imp_${idx}`,
      cat,
      text: text.slice(0, 300),
      weight: Math.min(100, Math.max(1, Math.round(asNumber(obj.weight, 10)))),
      checked: Boolean(obj.checked),
    });
  });
  return items.length > 0 ? items : null;
}

function normalizeNotes(raw: unknown): StudyNote[] | null {
  if (!Array.isArray(raw)) return null;
  const list: StudyNote[] = [];
  raw.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const title = asString(obj.title);
    if (!title) return;
    const tag = VALID_NOTE_TAGS.includes(obj.tag as StudyNote['tag'])
      ? (obj.tag as StudyNote['tag'])
      : 'ICT';
    list.push({
      id: asString(obj.id) || `n_imp_${idx}`,
      title: title.slice(0, 200),
      tag,
      date: normalizeDate(obj.date),
      body: asString(obj.body).slice(0, 8000),
    });
  });
  return list.length > 0 ? list : null;
}

function normalizeSymbolMap(raw: unknown): SymbolMapping[] | null {
  if (!Array.isArray(raw)) return null;
  const list: SymbolMapping[] = [];
  raw.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const tv = asString(obj.tv).toUpperCase();
    const mt5 = asString(obj.mt5);
    if (tv && mt5) list.push({ tv, mt5 });
  });
  return list.length > 0 ? list : null;
}

function mergeImportedRoadmap(raw: unknown): RoadmapMonth[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const fresh = JSON.parse(JSON.stringify(SEED_ROADMAP)) as RoadmapMonth[];
  const importedById = new Map<string, { done: boolean; note: string }>();
  const customByMonth = new Map<number, RoadmapMonth['tasks']>();
  const seedTaskIds = new Set<string>();
  fresh.forEach((m) => m.tasks.forEach((t) => seedTaskIds.add(t.id)));

  raw.forEach((m) => {
    if (!m || typeof m !== 'object') return;
    const mObj = m as Record<string, unknown>;
    const monthNum = Math.round(asNumber(mObj.month, 0));
    const tasks = Array.isArray(mObj.tasks) ? mObj.tasks : [];
    tasks.forEach((t) => {
      if (!t || typeof t !== 'object') return;
      const tObj = t as Record<string, unknown>;
      const id = asString(tObj.id);
      if (!id) return;
      if (seedTaskIds.has(id)) {
        importedById.set(id, {
          done: Boolean(tObj.done),
          note: asString(tObj.note).slice(0, 1000),
        });
      } else if (monthNum >= 1 && monthNum <= 11 && asString(tObj.title)) {
        const track = VALID_TRACKS.includes(tObj.track as RoadmapTrack)
          ? (tObj.track as RoadmapTrack)
          : 'Chart Practice';
        const arr = customByMonth.get(monthNum) ?? [];
        arr.push({
          id,
          title: asString(tObj.title).slice(0, 200),
          track,
          done: Boolean(tObj.done),
          note: asString(tObj.note).slice(0, 1000),
        });
        customByMonth.set(monthNum, arr);
      }
    });
  });

  fresh.forEach((m) => {
    m.tasks.forEach((t) => {
      const prev = importedById.get(t.id);
      if (prev) {
        t.done = prev.done;
        if (prev.note) t.note = prev.note;
      }
    });
    const extras = customByMonth.get(m.month);
    if (extras && extras.length > 0) {
      m.tasks.push(...extras);
    }
  });

  return fresh;
}

function normalizeCoachMessages(raw: unknown): CoachMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const list: CoachMessage[] = [];
  raw.slice(-50).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const role = obj.role === 'user' || obj.role === 'model' ? obj.role : null;
    const text = asString(obj.text);
    if (!role || !text) return;
    list.push({
      role,
      text: text.slice(0, 8000),
      ts: asString(obj.ts, '00:00').slice(0, 10),
      imagePreview: null,
    });
  });
  return list.length > 0 ? list : null;
}

function parseMaybeJsonField(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

export function parseLegacyOrBackupJson(rawText: string): ParsedBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Please export a valid JSON backup.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected a JSON object containing APEX ICT Terminal data.');
  }

  const obj = parsed as Record<string, unknown>;
  const isV2 = obj.schemaVersion === 2 || Array.isArray(obj.trades);
  const sourceFormat: ParsedBackupPreview['sourceFormat'] = isV2
    ? 'backup_v2'
    : 'legacy_localstorage';

  const rawTrades = isV2
    ? obj.trades
    : parseMaybeJsonField(obj[STORAGE_KEYS.TRADES]);
  const rawChecklist = isV2
    ? obj.checklist
    : parseMaybeJsonField(obj[STORAGE_KEYS.CHECKLIST]);
  const rawNotes = isV2
    ? obj.notes
    : parseMaybeJsonField(obj[STORAGE_KEYS.NOTES]);
  const rawMastery = isV2
    ? obj.masteredIds
    : parseMaybeJsonField(obj[STORAGE_KEYS.MASTERY]);
  const rawMap = isV2
    ? obj.symbolMap
    : parseMaybeJsonField(obj[STORAGE_KEYS.MAP]);
  const rawRoadmap = isV2
    ? obj.roadmap
    : parseMaybeJsonField(obj[STORAGE_KEYS.ROADMAP] ?? obj[STORAGE_KEYS.ROADMAP_OLD]);
  const rawStreak = isV2
    ? obj.streak
    : parseMaybeJsonField(obj[STORAGE_KEYS.STREAK]);
  const rawDaily = isV2
    ? obj.dailyRoutine
    : parseMaybeJsonField(obj[STORAGE_KEYS.DAILY]);
  const rawCoach = isV2
    ? obj.coachMessages
    : parseMaybeJsonField(obj[STORAGE_KEYS.COACH]);

  const trades = Array.isArray(rawTrades)
    ? rawTrades
        .map((t, idx) => normalizeTrade(t, idx))
        .filter((t): t is Trade => t !== null)
    : [];

  const checklist = normalizeChecklist(rawChecklist);
  const notes = normalizeNotes(rawNotes);
  const masteredIds = Array.isArray(rawMastery)
    ? rawMastery.filter((id): id is string => typeof id === 'string')
    : null;
  const symbolMap = normalizeSymbolMap(rawMap);
  const roadmap = mergeImportedRoadmap(rawRoadmap);
  const coachMessages = normalizeCoachMessages(rawCoach);

  let streak: StreakData | null = null;
  if (rawStreak && typeof rawStreak === 'object') {
    const s = rawStreak as Record<string, unknown>;
    streak = {
      count: Math.max(1, Math.round(asNumber(s.count, 1))),
      lastDate: normalizeDate(s.lastDate),
    };
  }

  let dailyRoutine: DailyRoutineState | null = null;
  if (rawDaily && typeof rawDaily === 'object') {
    const d = rawDaily as Record<string, unknown>;
    const doneObj: Record<string, boolean> = {};
    if (d.done && typeof d.done === 'object') {
      for (const [k, v] of Object.entries(d.done as Record<string, unknown>)) {
        doneObj[k] = Boolean(v);
      }
    }
    dailyRoutine = {
      date: normalizeDate(d.date),
      done: doneObj,
    };
  }

  const roadmapDoneCount = roadmap
    ? roadmap.reduce((acc, m) => acc + m.tasks.filter((t) => t.done).length, 0)
    : 0;
  const roadmapTotalCount = roadmap
    ? roadmap.reduce((acc, m) => acc + m.tasks.length, 0)
    : 0;

  if (
    trades.length === 0 &&
    !checklist &&
    !notes &&
    !roadmap &&
    !symbolMap &&
    !masteredIds
  ) {
    throw new Error(
      'No recognizable APEX ICT Terminal keys were found in this JSON file.'
    );
  }

  const rawSettings = isV2
    ? obj.settings
    : parseMaybeJsonField(obj[STORAGE_KEYS.SETTINGS]);
  const settings =
    rawSettings && typeof rawSettings === 'object'
      ? mergeTerminalSettings(rawSettings as Partial<TerminalSettings>)
      : null;

  const rawAlerts = isV2
    ? obj.priceAlerts
    : parseMaybeJsonField(obj[STORAGE_KEYS.ALERTS]);
  const priceAlerts = Array.isArray(rawAlerts)
    ? (rawAlerts as PriceAlert[]).filter(
        (a) => a && typeof a.id === 'string' && typeof a.targetPrice === 'number'
      )
    : null;

  return {
    sourceFormat,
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
    summary: {
      tradesCount: trades.length,
      roadmapDoneCount,
      roadmapTotalCount,
      checklistCount: checklist?.length ?? 0,
      notesCount: notes?.length ?? 0,
      masteredCount: masteredIds?.length ?? 0,
      symbolMapCount: symbolMap?.length ?? 0,
      coachMessagesCount: coachMessages?.length ?? 0,
    },
  };
}

/** RFC-4180 compliant CSV tokenizer supporting quoted commas, newlines, and "" escapes */
export function parseCsvMatrix(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function normalizeHeaderKey(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const CSV_HEADER_MAP: Record<string, keyof Trade | 'ignore'> = {
  id: 'id',
  date: 'date',
  tradedate: 'date',
  opentime: 'date',
  time: 'time',
  timeutc: 'time',
  pair: 'pair',
  symbol: 'pair',
  instrument: 'pair',
  ticker: 'pair',
  side: 'side',
  direction: 'side',
  type: 'side',
  strategy: 'strategy',
  model: 'strategy',
  setup: 'strategy',
  killzone: 'killzone',
  session: 'killzone',
  entry: 'entry',
  entryprice: 'entry',
  openprice: 'entry',
  sl: 'sl',
  stoploss: 'sl',
  tp: 'tp',
  takeprofit: 'tp',
  exit: 'exit',
  exitprice: 'exit',
  closeprice: 'exit',
  lots: 'lots',
  lotsize: 'lots',
  size: 'lots',
  volume: 'lots',
  risk: 'risk',
  riskusd: 'risk',
  pnl: 'pnl',
  pnlusd: 'pnl',
  profit: 'pnl',
  netpnl: 'pnl',
  r: 'r',
  rmult: 'r',
  rmultiple: 'r',
  conf: 'conf',
  confidence: 'conf',
  confluence: 'conf',
  emotion: 'emotion',
  psychology: 'emotion',
  grade: 'grade',
  thesis: 'thesis',
  lesson: 'lesson',
  notes: 'notes',
  comment: 'notes',
};

export function parseTradesCsv(csvText: string): CsvParseResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new Error('CSV must include a header row and at least one trade row.');
  }

  const rawHeaders = matrix[0];
  const mappedFields = rawHeaders.map((h) => CSV_HEADER_MAP[normalizeHeaderKey(h)] ?? 'ignore');

  if (!mappedFields.includes('pair')) {
    throw new Error(
      'CSV header must include a Pair, Symbol, or Instrument column.'
    );
  }

  const trades: Trade[] = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx += 1) {
    const cells = matrix[rowIdx];
    const draft: Record<string, string> = {};
    mappedFields.forEach((field, colIdx) => {
      if (field === 'ignore') return;
      if (cells[colIdx] !== undefined) {
        draft[field] = cells[colIdx].trim();
      }
    });

    const trade = normalizeTrade(draft, rowIdx);
    if (trade) {
      trades.push(trade);
    } else {
      skippedRows += 1;
      if (warnings.length < 5) {
        warnings.push(`Row ${rowIdx + 1}: missing required Pair/Symbol value.`);
      }
    }
  }

  return { trades, skippedRows, warnings };
}

export function tradeFingerprint(t: Trade): string {
  return [
    t.date.trim(),
    t.time.trim(),
    t.pair.trim().toUpperCase(),
    t.side,
    Number(t.entry).toFixed(4),
    Number(t.exit).toFixed(4),
    Number(t.pnl).toFixed(2),
  ].join('|');
}

export function deduplicateTrades(
  existing: Trade[],
  incoming: Trade[]
): DeduplicationResult {
  const seen = new Set(existing.map(tradeFingerprint));
  const uniqueIncoming: Trade[] = [];
  let duplicateCount = 0;

  for (const t of incoming) {
    const fp = tradeFingerprint(t);
    if (seen.has(fp)) {
      duplicateCount += 1;
    } else {
      seen.add(fp);
      uniqueIncoming.push(t);
    }
  }

  return { uniqueIncoming, duplicateCount };
}
