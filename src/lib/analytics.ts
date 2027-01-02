import type { ChecklistItem, Trade, TradeSide } from '@/types/terminal';

export interface DashboardKPIs {
  netPnl: number;
  winsCount: number;
  lossesCount: number;
  beCount: number;
  winRate: number;
  profitFactor: number | null; // null represents infinity (wins > 0, losses == 0)
  totalR: number;
  avgR: number;
  count: number;
  bestDay: { date: string; pnl: number } | null;
}

export interface DaySummary {
  date: string;
  pnl: number;
  r: number;
  trades: Trade[];
}

export interface GroupBreakdown {
  name: string;
  pnl: number;
  count: number;
  wins: number;
  winRate: number;
}

export interface RiskCalcInput {
  pair: string;
  side: TradeSide;
  balance: number;
  riskPct: number;
  entry: number;
  sl: number;
  tp: number;
}

export interface RiskCalcResult {
  riskUsd: number;
  lots: number;
  slDistance: number;
  slUnit: 'pips' | 'pts';
  plannedRR: number;
  tp2Price: number;
  tp3Price: number;
  decimals: number;
}

export interface ChecklistScoreResult {
  scorePct: number;
  verdict: 'A+ EXECUTION' | 'VALID SETUP' | 'NO TRADE';
}

export function fmtMoney(value: number): string {
  const n = Number(value) || 0;
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtR(value: number): string {
  const n = Number(value) || 0;
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}R`;
}

export function computeDashboardKPIs(trades: Trade[]): DashboardKPIs {
  const netPnl = trades.reduce((sum, t) => sum + (Number(t.pnl) || 0), 0);
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const bes = trades.filter((t) => t.pnl === 0);
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;

  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor =
    grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? null : 0;

  const totalR = trades.reduce((s, t) => s + (Number(t.r) || 0), 0);
  const avgR = trades.length ? totalR / trades.length : 0;

  const byDay = groupTradesByDay(trades);
  const sortedDays = Object.values(byDay).sort((a, b) => b.pnl - a.pnl);
  const bestDay = sortedDays.length
    ? { date: sortedDays[0].date, pnl: sortedDays[0].pnl }
    : null;

  return {
    netPnl,
    winsCount: wins.length,
    lossesCount: losses.length,
    beCount: bes.length,
    winRate,
    profitFactor,
    totalR,
    avgR,
    count: trades.length,
    bestDay,
  };
}

export function groupTradesByDay(trades: Trade[]): Record<string, DaySummary> {
  const byDay: Record<string, DaySummary> = {};
  for (const t of trades) {
    if (!byDay[t.date]) {
      byDay[t.date] = { date: t.date, pnl: 0, r: 0, trades: [] };
    }
    byDay[t.date].pnl += Number(t.pnl) || 0;
    byDay[t.date].r += Number(t.r) || 0;
    byDay[t.date].trades.push(t);
  }
  return byDay;
}

export function computeGroupBreakdown(
  trades: Trade[],
  key: 'strategy' | 'killzone'
): GroupBreakdown[] {
  const groups: Record<string, { pnl: number; count: number; wins: number }> = {};
  for (const t of trades) {
    const k = t[key] || 'Other';
    if (!groups[k]) groups[k] = { pnl: 0, count: 0, wins: 0 };
    groups[k].pnl += Number(t.pnl) || 0;
    groups[k].count += 1;
    if (t.pnl > 0) groups[k].wins += 1;
  }
  return Object.entries(groups)
    .map(([name, g]) => ({
      name,
      pnl: g.pnl,
      count: g.count,
      wins: g.wins,
      winRate: g.count ? (g.wins / g.count) * 100 : 0,
    }))
    .sort((a, b) => b.pnl - a.pnl);
}

export function computeChecklistScore(items: ChecklistItem[]): ChecklistScoreResult {
  const totalWeight = items.reduce((s, x) => s + Math.max(0, Number(x.weight) || 0), 0);
  if (!totalWeight) {
    return { scorePct: 0, verdict: 'NO TRADE' };
  }
  const checkedWeight = items
    .filter((x) => x.checked)
    .reduce((s, x) => s + Math.max(0, Number(x.weight) || 0), 0);
  const scorePct = Math.round((checkedWeight / totalWeight) * 100);
  const verdict =
    scorePct >= 85 ? 'A+ EXECUTION' : scorePct >= 70 ? 'VALID SETUP' : 'NO TRADE';
  return { scorePct, verdict };
}

export function calculateRiskMetrics(input: RiskCalcInput): RiskCalcResult {
  const balance = Math.max(0, Number(input.balance) || 0);
  const riskPct = Math.max(0, Number(input.riskPct) || 0);
  const entry = Number(input.entry) || 0;
  const sl = Number(input.sl) || 0;
  const tp = Number(input.tp) || 0;

  const riskUsd = balance * (riskPct / 100);
  const dist = Math.abs(entry - sl);
  const rewardDist = Math.abs(tp - entry);
  const plannedRR = dist > 0 ? rewardDist / dist : 0;

  const isIndex = input.pair === 'NAS100' || input.pair === 'US100';
  const isGold = input.pair === 'XAUUSD';
  const pipSize = isGold ? 0.1 : isIndex ? 1.0 : 0.0001;
  const pipValuePerLot = isIndex ? 1.0 : 10.0;
  const slDistance = dist / pipSize;
  const lots = slDistance > 0 ? riskUsd / (slDistance * pipValuePerLot) : 0;
  const dir = input.side === 'Long' ? 1 : -1;
  const decimals = isGold ? 2 : isIndex ? 1 : 5;

  return {
    riskUsd,
    lots,
    slDistance,
    slUnit: isIndex ? 'pts' : 'pips',
    plannedRR,
    tp2Price: entry + dir * dist * 2,
    tp3Price: entry + dir * dist * 3,
    decimals,
  };
}

export function tradesToCsv(trades: Trade[]): string {
  const headers = [
    'Date',
    'Time',
    'Pair',
    'Side',
    'Strategy',
    'Killzone',
    'Entry',
    'SL',
    'TP',
    'Exit',
    'Lots',
    'Risk',
    'PnL',
    'R',
    'Confluence',
    'Emotion',
    'Grade',
    'Thesis',
    'Lesson',
    'Notes',
  ];
  const rows = trades.map((t) =>
    [
      t.date,
      t.time,
      t.pair,
      t.side,
      t.strategy,
      t.killzone,
      t.entry,
      t.sl,
      t.tp,
      t.exit,
      t.lots,
      t.risk,
      t.pnl,
      t.r,
      t.conf,
      t.emotion,
      t.grade,
      t.thesis,
      t.lesson,
      t.notes,
    ]
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

/**
 * Validates user-supplied image URLs to prevent unsafe schemes (`javascript:`, etc.).
 * Allows https://, http://, and data:image/* base64 previews.
 */
export function isSafeImageSrc(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
