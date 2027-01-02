import type { Candle } from '@/types/market';
import type { ChartEngineSettings, CoreSymbol } from '@/types/terminal';

export type BiasDirection = 'bullish' | 'bearish' | 'neutral';

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: 'high' | 'low';
}

export interface StructureBreak {
  id: string;
  kind: 'BOS' | 'CHoCH';
  direction: 'bullish' | 'bearish';
  level: number;
  brokenSwingTime: number;
  breakTime: number;
  breakIndex: number;
}

export interface FairValueGap {
  id: string;
  direction: 'bullish' | 'bearish';
  top: number;
  bottom: number;
  midpoint: number;
  startTime: number;
  endTime: number;
  index: number;
  mitigated: boolean;
  mitigatedAt: number | null;
}

export interface OrderBlock {
  id: string;
  direction: 'bullish' | 'bearish';
  top: number;
  bottom: number;
  midpoint: number;
  time: number;
  index: number;
  mitigated: boolean;
  mitigatedAt: number | null;
  confirmedBy: 'BOS' | 'CHoCH';
}

export interface LiquiditySweep {
  id: string;
  side: 'BSL' | 'SSL'; // Buy-side liquidity (above high) or Sell-side liquidity (below low)
  sweptLevel: number;
  wickExtreme: number;
  closePrice: number;
  time: number;
  index: number;
}

export interface PreviousDayLevels {
  dateLabel: string;
  pdh: number;
  pdl: number;
  startTime: number;
}

export interface AsianRangeLevels {
  sessionDate: string;
  high: number;
  low: number;
  mid: number;
  startTime: number;
  endTime: number;
}

export interface TrendlineLiquidityPool {
  detected: boolean;
  side: 'BSL' | 'SSL' | 'none';
  touchCount: number;
  anchorPrice: number | null;
  description: string;
}

export interface FibOteZone {
  direction: 'bullish' | 'bearish';
  swingHigh: number;
  swingLow: number;
  ote62: number;
  ote705: number;
  ote79: number;
  inOteZone: boolean;
}

export interface CrtTriggerSignal {
  detected: boolean;
  direction: 'bullish' | 'bearish' | 'none';
  triggerType: 'CRT_CLOSE_INSIDE' | 'LTF_CHOCH' | 'NONE';
  timeframe: '15m' | '5m' | '1m' | null;
  rangeHigh: number | null;
  rangeLow: number | null;
  sweepWickStop: number | null;
  entryReference: number | null;
  barTime: number | null;
  reason: string;
}

export interface ChartIndicatorsBundle {
  swings: SwingPoint[];
  structureBreaks: StructureBreak[];
  currentBias: BiasDirection;
  fvgs: FairValueGap[];
  orderBlocks: OrderBlock[];
  liquiditySweeps: LiquiditySweep[];
  previousDay: PreviousDayLevels | null;
  asianRange: AsianRangeLevels | null;
}

export interface FourStepScanStep {
  key: 'a' | 'b' | 'c' | 'd';
  label: string;
  passed: boolean;
  detail: string;
}

export interface FourStepSetupResult {
  symbol: CoreSymbol;
  status: 'ready' | 'developing' | 'no_setup' | 'data_unavailable';
  direction: BiasDirection;
  score: number; // 0..4 core steps passed
  oteTieBreaker: boolean;
  steps: FourStepScanStep[];
  htfPoi: {
    type: 'Order Block' | 'FVG' | null;
    timeframe: '4H' | '1H' | null;
    top: number | null;
    bottom: number | null;
    trendlineLiquidityInFront: boolean;
  };
  fibOte: FibOteZone | null;
  trigger: CrtTriggerSignal;
  suggestedStopBeyondSweepWick: number | null;
  latestPrice: number | null;
  provider: string;
  dataStatus: string;
  scannedAt: string;
  notice?: string;
}

const NY_HOUR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function getNyParts(unixSec: number): { dateKey: string; hour: number; minute: number } {
  const parts = NY_HOUR_FORMATTER.formatToParts(new Date(unixSec * 1000));
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number(map.hour === '24' ? '0' : map.hour || '0');
  const minute = Number(map.minute || '0');
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
  };
}

export function detectSwings(candles: Candle[], lookback = 3): SwingPoint[] {
  const lb = Math.max(1, Math.min(8, Math.floor(lookback)));
  if (candles.length < lb * 2 + 1) return [];

  const swings: SwingPoint[] = [];
  for (let i = lb; i < candles.length - lb; i += 1) {
    const cur = candles[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - lb; j <= i + lb; j += 1) {
      if (j === i) continue;
      if (candles[j].high >= cur.high) isHigh = false;
      if (candles[j].low <= cur.low) isLow = false;
      if (!isHigh && !isLow) break;
    }

    if (isHigh) {
      swings.push({ index: i, time: cur.time, price: cur.high, type: 'high' });
    }
    if (isLow) {
      swings.push({ index: i, time: cur.time, price: cur.low, type: 'low' });
    }
  }
  return swings;
}

export function detectStructureBreaks(
  candles: Candle[],
  swings: SwingPoint[]
): { breaks: StructureBreak[]; bias: BiasDirection } {
  if (candles.length === 0 || swings.length === 0) {
    return { breaks: [], bias: 'neutral' };
  }

  let trend: BiasDirection = 'neutral';
  let lastHigh: SwingPoint | null = null;
  let lastLow: SwingPoint | null = null;
  const brokenHighIndices = new Set<number>();
  const brokenLowIndices = new Set<number>();
  const breaks: StructureBreak[] = [];

  let swingCursor = 0;

  for (let i = 0; i < candles.length; i += 1) {
    while (swingCursor < swings.length && swings[swingCursor].index < i) {
      const s = swings[swingCursor];
      if (s.type === 'high') lastHigh = s;
      else lastLow = s;
      swingCursor += 1;
    }

    const bar = candles[i];

    if (lastHigh && !brokenHighIndices.has(lastHigh.index) && bar.close > lastHigh.price) {
      brokenHighIndices.add(lastHigh.index);
      const kind: 'BOS' | 'CHoCH' = trend === 'bearish' ? 'CHoCH' : 'BOS';
      trend = 'bullish';
      breaks.push({
        id: `sb_${kind.toLowerCase()}_bull_${bar.time}`,
        kind,
        direction: 'bullish',
        level: lastHigh.price,
        brokenSwingTime: lastHigh.time,
        breakTime: bar.time,
        breakIndex: i,
      });
    } else if (lastLow && !brokenLowIndices.has(lastLow.index) && bar.close < lastLow.price) {
      brokenLowIndices.add(lastLow.index);
      const kind: 'BOS' | 'CHoCH' = trend === 'bullish' ? 'CHoCH' : 'BOS';
      trend = 'bearish';
      breaks.push({
        id: `sb_${kind.toLowerCase()}_bear_${bar.time}`,
        kind,
        direction: 'bearish',
        level: lastLow.price,
        brokenSwingTime: lastLow.time,
        breakTime: bar.time,
        breakIndex: i,
      });
    }
  }

  return { breaks, bias: trend };
}

export function detectFVGs(
  candles: Candle[],
  options?: { unmitigatedOnly?: boolean; maxCount?: number }
): FairValueGap[] {
  if (candles.length < 3) return [];
  const unmitigatedOnly = options?.unmitigatedOnly ?? true;
  const maxCount = options?.maxCount ?? 6;
  const gaps: FairValueGap[] = [];

  for (let i = 2; i < candles.length; i += 1) {
    const c1 = candles[i - 2];
    const c2 = candles[i - 1];
    const c3 = candles[i];

    // Bullish FVG: c1.high < c3.low
    if (c3.low > c1.high) {
      const bottom = c1.high;
      const top = c3.low;
      const midpoint = (top + bottom) / 2;
      let mitigated = false;
      let mitigatedAt: number | null = null;

      for (let k = i + 1; k < candles.length; k += 1) {
        if (candles[k].low <= midpoint) {
          mitigated = true;
          mitigatedAt = candles[k].time;
          break;
        }
      }

      gaps.push({
        id: `fvg_bull_${c2.time}`,
        direction: 'bullish',
        top,
        bottom,
        midpoint,
        startTime: c1.time,
        endTime: c3.time,
        index: i - 1,
        mitigated,
        mitigatedAt,
      });
    }

    // Bearish FVG: c1.low > c3.high
    if (c3.high < c1.low) {
      const top = c1.low;
      const bottom = c3.high;
      const midpoint = (top + bottom) / 2;
      let mitigated = false;
      let mitigatedAt: number | null = null;

      for (let k = i + 1; k < candles.length; k += 1) {
        if (candles[k].high >= midpoint) {
          mitigated = true;
          mitigatedAt = candles[k].time;
          break;
        }
      }

      gaps.push({
        id: `fvg_bear_${c2.time}`,
        direction: 'bearish',
        top,
        bottom,
        midpoint,
        startTime: c1.time,
        endTime: c3.time,
        index: i - 1,
        mitigated,
        mitigatedAt,
      });
    }
  }

  const filtered = unmitigatedOnly ? gaps.filter((g) => !g.mitigated) : gaps;
  return filtered.slice(-maxCount);
}

export function detectOrderBlocks(
  candles: Candle[],
  breaks: StructureBreak[],
  options?: { unmitigatedOnly?: boolean; maxCount?: number }
): OrderBlock[] {
  if (candles.length < 4 || breaks.length === 0) return [];
  const unmitigatedOnly = options?.unmitigatedOnly ?? true;
  const maxCount = options?.maxCount ?? 4;
  const obs: OrderBlock[] = [];
  const seenTimes = new Set<number>();

  for (const sb of breaks) {
    const startSearch = Math.max(0, sb.breakIndex - 10);
    let obIndex = -1;

    if (sb.direction === 'bullish') {
      // Last bearish (down-close) candle before bullish BOS/CHoCH
      for (let j = sb.breakIndex - 1; j >= startSearch; j -= 1) {
        if (candles[j].close < candles[j].open) {
          obIndex = j;
          break;
        }
      }
    } else {
      // Last bullish (up-close) candle before bearish BOS/CHoCH
      for (let j = sb.breakIndex - 1; j >= startSearch; j -= 1) {
        if (candles[j].close > candles[j].open) {
          obIndex = j;
          break;
        }
      }
    }

    if (obIndex < 0) continue;
    const obBar = candles[obIndex];
    if (seenTimes.has(obBar.time)) continue;
    seenTimes.add(obBar.time);

    const top = obBar.high;
    const bottom = obBar.low;
    const midpoint = (top + bottom) / 2;

    let mitigated = false;
    let mitigatedAt: number | null = null;

    for (let k = sb.breakIndex + 1; k < candles.length; k += 1) {
      if (sb.direction === 'bullish' && candles[k].low <= top) {
        mitigated = true;
        mitigatedAt = candles[k].time;
        break;
      }
      if (sb.direction === 'bearish' && candles[k].high >= bottom) {
        mitigated = true;
        mitigatedAt = candles[k].time;
        break;
      }
    }

    obs.push({
      id: `ob_${sb.direction}_${obBar.time}`,
      direction: sb.direction,
      top,
      bottom,
      midpoint,
      time: obBar.time,
      index: obIndex,
      mitigated,
      mitigatedAt,
      confirmedBy: sb.kind,
    });
  }

  const filtered = unmitigatedOnly ? obs.filter((o) => !o.mitigated) : obs;
  return filtered.slice(-maxCount);
}

export function detectLiquiditySweeps(
  candles: Candle[],
  swings: SwingPoint[],
  maxCount = 8
): LiquiditySweep[] {
  if (candles.length < 5 || swings.length === 0) return [];
  const sweeps: LiquiditySweep[] = [];

  for (let i = 0; i < candles.length; i += 1) {
    const bar = candles[i];

    // Check recent prior swing highs for BSL raid (wick above swing high, close below)
    const priorHighs = swings.filter((s) => s.type === 'high' && s.index < i - 1).slice(-4);
    for (let h = priorHighs.length - 1; h >= 0; h -= 1) {
      const sh = priorHighs[h];
      if (bar.high > sh.price && bar.close < sh.price) {
        sweeps.push({
          id: `sweep_bsl_${bar.time}`,
          side: 'BSL',
          sweptLevel: sh.price,
          wickExtreme: bar.high,
          closePrice: bar.close,
          time: bar.time,
          index: i,
        });
        break;
      }
    }

    // Check recent prior swing lows for SSL raid (wick below swing low, close above)
    const priorLows = swings.filter((s) => s.type === 'low' && s.index < i - 1).slice(-4);
    for (let l = priorLows.length - 1; l >= 0; l -= 1) {
      const sl = priorLows[l];
      if (bar.low < sl.price && bar.close > sl.price) {
        sweeps.push({
          id: `sweep_ssl_${bar.time}`,
          side: 'SSL',
          sweptLevel: sl.price,
          wickExtreme: bar.low,
          closePrice: bar.close,
          time: bar.time,
          index: i,
        });
        break;
      }
    }
  }

  return sweeps.slice(-maxCount);
}

export function detectPreviousDayHL(candles: Candle[]): PreviousDayLevels | null {
  if (candles.length < 2) return null;

  const byDay = new Map<string, { high: number; low: number; startTime: number }>();
  for (const c of candles) {
    const dayKey = new Date(c.time * 1000).toISOString().slice(0, 10);
    const existing = byDay.get(dayKey);
    if (!existing) {
      byDay.set(dayKey, { high: c.high, low: c.low, startTime: c.time });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
    }
  }

  const days = Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (days.length < 2) return null;

  const [prevDate, stats] = days[days.length - 2];
  return {
    dateLabel: prevDate,
    pdh: stats.high,
    pdl: stats.low,
    startTime: stats.startTime,
  };
}

/**
 * Asian Session Range: 19:00–00:00 America/New_York (handles US EST/EDT DST automatically).
 */
export function detectAsianRange(candles: Candle[]): AsianRangeLevels | null {
  if (candles.length < 2) return null;

  const bySession = new Map<
    string,
    { high: number; low: number; startTime: number; endTime: number }
  >();

  for (const c of candles) {
    const ny = getNyParts(c.time);
    // 19:00 to 23:59 NY time belongs to that calendar date's Asian open block
    if (ny.hour >= 19 && ny.hour <= 23) {
      const existing = bySession.get(ny.dateKey);
      if (!existing) {
        bySession.set(ny.dateKey, {
          high: c.high,
          low: c.low,
          startTime: c.time,
          endTime: c.time,
        });
      } else {
        existing.high = Math.max(existing.high, c.high);
        existing.low = Math.min(existing.low, c.low);
        existing.endTime = Math.max(existing.endTime, c.time);
      }
    }
  }

  const sessions = Array.from(bySession.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (sessions.length === 0) return null;

  const [sessionDate, range] = sessions[sessions.length - 1];
  return {
    sessionDate,
    high: range.high,
    low: range.low,
    mid: (range.high + range.low) / 2,
    startTime: range.startTime,
    endTime: range.endTime,
  };
}

export function detectTrendlineLiquidity(
  swings: SwingPoint[],
  poiTop: number,
  poiBottom: number,
  direction: 'bullish' | 'bearish'
): TrendlineLiquidityPool {
  if (direction === 'bullish') {
    // Resting sell-side liquidity (2+ swing lows sitting ABOVE the bullish POI)
    const lowsInFront = swings
      .filter((s) => s.type === 'low' && s.price > poiTop)
      .slice(-4);
    if (lowsInFront.length >= 2) {
      const first = lowsInFront[lowsInFront.length - 2];
      const second = lowsInFront[lowsInFront.length - 1];
      const ascendingOrEqual = second.price >= first.price * 0.9985;
      if (ascendingOrEqual) {
        return {
          detected: true,
          side: 'SSL',
          touchCount: lowsInFront.length,
          anchorPrice: first.price,
          description: `${lowsInFront.length} resting swing lows (inducement/trendline SSL) sitting directly above bullish POI`,
        };
      }
    }
    return {
      detected: false,
      side: 'none',
      touchCount: lowsInFront.length,
      anchorPrice: null,
      description: 'No clear ascending trendline SSL pool resting directly in front of bullish POI',
    };
  }

  // Bearish: resting buy-side liquidity (2+ swing highs sitting BELOW the bearish POI)
  const highsInFront = swings
    .filter((s) => s.type === 'high' && s.price < poiBottom)
    .slice(-4);
  if (highsInFront.length >= 2) {
    const first = highsInFront[highsInFront.length - 2];
    const second = highsInFront[highsInFront.length - 1];
    const descendingOrEqual = second.price <= first.price * 1.0015;
    if (descendingOrEqual) {
      return {
        detected: true,
        side: 'BSL',
        touchCount: highsInFront.length,
        anchorPrice: first.price,
        description: `${highsInFront.length} resting swing highs (inducement/trendline BSL) sitting directly below bearish POI`,
      };
    }
  }
  return {
    detected: false,
    side: 'none',
    touchCount: highsInFront.length,
    anchorPrice: null,
    description: 'No clear descending trendline BSL pool resting directly in front of bearish POI',
  };
}

export function computeFibOteZone(
  swings: SwingPoint[],
  direction: 'bullish' | 'bearish',
  currentPrice: number
): FibOteZone | null {
  const highs = swings.filter((s) => s.type === 'high');
  const lows = swings.filter((s) => s.type === 'low');
  if (highs.length === 0 || lows.length === 0) return null;

  const swingHigh = highs[highs.length - 1].price;
  const swingLow = lows[lows.length - 1].price;
  const range = swingHigh - swingLow;
  if (range <= 0) return null;

  if (direction === 'bullish') {
    const ote62 = swingHigh - range * 0.62;
    const ote705 = swingHigh - range * 0.705;
    const ote79 = swingHigh - range * 0.79;
    return {
      direction: 'bullish',
      swingHigh,
      swingLow,
      ote62,
      ote705,
      ote79,
      inOteZone: currentPrice <= ote62 && currentPrice >= ote79,
    };
  }

  const ote62 = swingLow + range * 0.62;
  const ote705 = swingLow + range * 0.705;
  const ote79 = swingLow + range * 0.79;
  return {
    direction: 'bearish',
    swingHigh,
    swingLow,
    ote62,
    ote705,
    ote79,
    inOteZone: currentPrice >= ote62 && currentPrice <= ote79,
  };
}

/**
 * Step (d) Trigger:
 * - 15m/5m CRT (Candle Range Theory): Candle 2 sweeps Candle 1's low (bullish) or high (bearish)
 *   and closes back inside Candle 1's range, placing Stop-Loss strictly beyond the sweep wick.
 * - Fallback: 5m/1m CHoCH aligned with HTF bias with SL beyond the swing extreme.
 */
export function detectCrtOrChochTrigger(
  candles: Candle[],
  direction: 'bullish' | 'bearish',
  timeframe: '15m' | '5m' | '1m'
): CrtTriggerSignal {
  if (candles.length < 4) {
    return {
      detected: false,
      direction: 'none',
      triggerType: 'NONE',
      timeframe: null,
      rangeHigh: null,
      rangeLow: null,
      sweepWickStop: null,
      entryReference: null,
      barTime: null,
      reason: `Insufficient ${timeframe} bars to evaluate CRT or CHoCH trigger.`,
    };
  }

  // Inspect the latest 6 closed/forming candles for a valid CRT purge & close-back-inside
  const scanStart = Math.max(1, candles.length - 6);
  for (let i = candles.length - 1; i >= scanStart; i -= 1) {
    const c1 = candles[i - 1];
    const c2 = candles[i];

    if (direction === 'bullish') {
      const sweptLow = c2.low < c1.low;
      const closedBackInside = c2.close > c1.low && c2.close <= c1.high;
      if (sweptLow && closedBackInside) {
        return {
          detected: true,
          direction: 'bullish',
          triggerType: 'CRT_CLOSE_INSIDE',
          timeframe,
          rangeHigh: c1.high,
          rangeLow: c1.low,
          sweepWickStop: c2.low,
          entryReference: c2.close,
          barTime: c2.time,
          reason: `${timeframe} Bullish CRT: swept range low (${c1.low}) and closed back inside at ${c2.close}. SL beyond sweep wick (${c2.low}).`,
        };
      }
    } else {
      const sweptHigh = c2.high > c1.high;
      const closedBackInside = c2.close < c1.high && c2.close >= c1.low;
      if (sweptHigh && closedBackInside) {
        return {
          detected: true,
          direction: 'bearish',
          triggerType: 'CRT_CLOSE_INSIDE',
          timeframe,
          rangeHigh: c1.high,
          rangeLow: c1.low,
          sweepWickStop: c2.high,
          entryReference: c2.close,
          barTime: c2.time,
          reason: `${timeframe} Bearish CRT: swept range high (${c1.high}) and closed back inside at ${c2.close}. SL beyond sweep wick (${c2.high}).`,
        };
      }
    }
  }

  // Fallback: LTF CHoCH aligned with HTF bias
  const swings = detectSwings(candles, 2);
  const { breaks } = detectStructureBreaks(candles, swings);
  const recentChoch = [...breaks]
    .reverse()
    .find(
      (b) =>
        b.kind === 'CHoCH' &&
        b.direction === direction &&
        candles.length - 1 - b.breakIndex <= 8
    );

  if (recentChoch) {
    const windowSlice = candles.slice(
      Math.max(0, recentChoch.breakIndex - 6),
      recentChoch.breakIndex + 1
    );
    const sweepWickStop =
      direction === 'bullish'
        ? Math.min(...windowSlice.map((c) => c.low))
        : Math.max(...windowSlice.map((c) => c.high));
    const latest = candles[candles.length - 1];

    return {
      detected: true,
      direction,
      triggerType: 'LTF_CHOCH',
      timeframe,
      rangeHigh: null,
      rangeLow: null,
      sweepWickStop,
      entryReference: latest.close,
      barTime: recentChoch.breakTime,
      reason: `${timeframe} ${direction.toUpperCase()} CHoCH confirmed at ${recentChoch.level}. SL beyond sweep extreme (${sweepWickStop}).`,
    };
  }

  return {
    detected: false,
    direction: 'none',
    triggerType: 'NONE',
    timeframe,
    rangeHigh: null,
    rangeLow: null,
    sweepWickStop: null,
    entryReference: null,
    barTime: null,
    reason: `No ${timeframe} CRT close-back-inside or aligned CHoCH confirmation yet.`,
  };
}

export function computeChartIndicators(
  candles: Candle[],
  settings?: Partial<ChartEngineSettings>
): ChartIndicatorsBundle {
  const swingLookback = settings?.swingLookback ?? 3;
  const maxFvgZones = settings?.maxFvgZones ?? 5;
  const maxObZones = settings?.maxObZones ?? 4;
  const unmitigatedOnly = settings?.unmitigatedOnly ?? true;

  if (candles.length === 0) {
    return {
      swings: [],
      structureBreaks: [],
      currentBias: 'neutral',
      fvgs: [],
      orderBlocks: [],
      liquiditySweeps: [],
      previousDay: null,
      asianRange: null,
    };
  }

  const swings = detectSwings(candles, swingLookback);
  const { breaks, bias } = detectStructureBreaks(candles, swings);
  const fvgs = detectFVGs(candles, { unmitigatedOnly, maxCount: maxFvgZones });
  const orderBlocks = detectOrderBlocks(candles, breaks, {
    unmitigatedOnly,
    maxCount: maxObZones,
  });
  const liquiditySweeps = detectLiquiditySweeps(candles, swings, 8);
  const previousDay = detectPreviousDayHL(candles);
  const asianRange = detectAsianRange(candles);

  return {
    swings,
    structureBreaks: breaks.slice(-12),
    currentBias: bias,
    fvgs,
    orderBlocks,
    liquiditySweeps,
    previousDay,
    asianRange,
  };
}

export interface FourStepEvaluationInput {
  symbol: CoreSymbol;
  candles4H: Candle[];
  candles1H: Candle[];
  candles15m: Candle[];
  candles5m: Candle[];
  isKillzoneActive: boolean;
  activeKillzoneLabel: string;
  provider: string;
  dataStatus: string;
  notice?: string;
}

export function evaluateFourStepSetup(
  input: FourStepEvaluationInput
): FourStepSetupResult {
  const nowIso = new Date().toISOString();
  const hasAnyHtfData = input.candles4H.length >= 7 || input.candles1H.length >= 7;

  if (!hasAnyHtfData) {
    return {
      symbol: input.symbol,
      status: 'data_unavailable',
      direction: 'neutral',
      score: 0,
      oteTieBreaker: false,
      steps: [
        {
          key: 'a',
          label: '4H / 1H Structure Bias',
          passed: false,
          detail: 'Waiting for real 4H/1H candles from market data feed.',
        },
        {
          key: 'b',
          label: 'Unmitigated HTF OB/FVG + Trendline Liq',
          passed: false,
          detail: 'Unavailable without live HTF candles.',
        },
        {
          key: 'c',
          label: 'London / NY Killzone Active',
          passed: input.isKillzoneActive,
          detail: input.isKillzoneActive
            ? `Active session: ${input.activeKillzoneLabel}`
            : 'Off-Killzone — wait for London or New York window.',
        },
        {
          key: 'd',
          label: '15m/5m CRT Close-Inside or LTF CHoCH',
          passed: false,
          detail: 'Unavailable without live 15m/5m candles.',
        },
      ],
      htfPoi: {
        type: null,
        timeframe: null,
        top: null,
        bottom: null,
        trendlineLiquidityInFront: false,
      },
      fibOte: null,
      trigger: {
        detected: false,
        direction: 'none',
        triggerType: 'NONE',
        timeframe: null,
        rangeHigh: null,
        rangeLow: null,
        sweepWickStop: null,
        entryReference: null,
        barTime: null,
        reason: 'Live candles unavailable.',
      },
      suggestedStopBeyondSweepWick: null,
      latestPrice: null,
      provider: input.provider,
      dataStatus: input.dataStatus,
      scannedAt: nowIso,
      notice:
        input.notice ||
        'Configure Capital.com Demo or Twelve Data server env vars to run live 4-step scans.',
    };
  }

  const ind4H = computeChartIndicators(input.candles4H, {
    swingLookback: 2,
    unmitigatedOnly: true,
    maxFvgZones: 6,
    maxObZones: 5,
  });
  const ind1H = computeChartIndicators(input.candles1H, {
    swingLookback: 2,
    unmitigatedOnly: true,
    maxFvgZones: 6,
    maxObZones: 5,
  });

  // Step (a): 4H/1H Structure Bias alignment
  let bias: BiasDirection = 'neutral';
  let stepAPassed = false;
  let stepADetail = '4H and 1H structure neutral or conflicting.';

  if (ind4H.currentBias !== 'neutral' && ind4H.currentBias === ind1H.currentBias) {
    bias = ind4H.currentBias;
    stepAPassed = true;
    stepADetail = `4H & 1H aligned ${bias.toUpperCase()} structure.`;
  } else if (ind4H.currentBias !== 'neutral' && ind1H.currentBias === 'neutral') {
    bias = ind4H.currentBias;
    stepAPassed = true;
    stepADetail = `4H ${bias.toUpperCase()} bias confirmed (1H consolidating).`;
  } else if (ind1H.currentBias !== 'neutral' && ind4H.currentBias === 'neutral') {
    bias = ind1H.currentBias;
    stepAPassed = true;
    stepADetail = `1H ${bias.toUpperCase()} structure bias confirmed.`;
  } else if (ind4H.currentBias !== 'neutral' && ind1H.currentBias !== 'neutral') {
    stepADetail = `HTF conflict: 4H ${ind4H.currentBias.toUpperCase()} vs 1H ${ind1H.currentBias.toUpperCase()}.`;
  }

  const latestPrice =
    input.candles5m[input.candles5m.length - 1]?.close ??
    input.candles15m[input.candles15m.length - 1]?.close ??
    input.candles1H[input.candles1H.length - 1]?.close ??
    input.candles4H[input.candles4H.length - 1]?.close ??
    null;

  // Step (b): Unmitigated HTF OB or FVG + Trendline Liquidity in front (+ Fib OTE tie-breaker only)
  let poiType: 'Order Block' | 'FVG' | null = null;
  let poiTf: '4H' | '1H' | null = null;
  let poiTop: number | null = null;
  let poiBottom: number | null = null;
  let trendlineLiq: TrendlineLiquidityPool = {
    detected: false,
    side: 'none',
    touchCount: 0,
    anchorPrice: null,
    description: 'No aligned HTF POI found yet.',
  };
  let fibOte: FibOteZone | null = null;

  if (bias !== 'neutral') {
    const ob4H = [...ind4H.orderBlocks].reverse().find((o) => o.direction === bias && !o.mitigated);
    const fvg4H = [...ind4H.fvgs].reverse().find((f) => f.direction === bias && !f.mitigated);
    const ob1H = [...ind1H.orderBlocks].reverse().find((o) => o.direction === bias && !o.mitigated);
    const fvg1H = [...ind1H.fvgs].reverse().find((f) => f.direction === bias && !f.mitigated);

    if (ob4H) {
      poiType = 'Order Block';
      poiTf = '4H';
      poiTop = ob4H.top;
      poiBottom = ob4H.bottom;
      trendlineLiq = detectTrendlineLiquidity(ind1H.swings.length >= 2 ? ind1H.swings : ind4H.swings, ob4H.top, ob4H.bottom, bias);
    } else if (fvg4H) {
      poiType = 'FVG';
      poiTf = '4H';
      poiTop = fvg4H.top;
      poiBottom = fvg4H.bottom;
      trendlineLiq = detectTrendlineLiquidity(ind1H.swings.length >= 2 ? ind1H.swings : ind4H.swings, fvg4H.top, fvg4H.bottom, bias);
    } else if (ob1H) {
      poiType = 'Order Block';
      poiTf = '1H';
      poiTop = ob1H.top;
      poiBottom = ob1H.bottom;
      trendlineLiq = detectTrendlineLiquidity(ind1H.swings, ob1H.top, ob1H.bottom, bias);
    } else if (fvg1H) {
      poiType = 'FVG';
      poiTf = '1H';
      poiTop = fvg1H.top;
      poiBottom = fvg1H.bottom;
      trendlineLiq = detectTrendlineLiquidity(ind1H.swings, fvg1H.top, fvg1H.bottom, bias);
    }

    if (latestPrice !== null) {
      const refSwings = ind1H.swings.length >= 2 ? ind1H.swings : ind4H.swings;
      fibOte = computeFibOteZone(refSwings, bias, latestPrice);
    }
  }

  const hasPoi = poiType !== null && poiTop !== null && poiBottom !== null;
  const stepBPassed = hasPoi && trendlineLiq.detected;
  const stepBDetail = !hasPoi
    ? 'No unmitigated 4H/1H Order Block or FVG aligned with bias.'
    : trendlineLiq.detected
    ? `Unmitigated ${poiTf} ${poiType} (${poiBottom?.toFixed(2)}–${poiTop?.toFixed(2)}) with ${trendlineLiq.side} trendline liquidity in front.`
    : `Unmitigated ${poiTf} ${poiType} found (${poiBottom?.toFixed(2)}–${poiTop?.toFixed(2)}), awaiting trendline liquidity buildup in front.`;

  // Step (c): London or New York Killzone active
  const stepCPassed = input.isKillzoneActive;
  const stepCDetail = stepCPassed
    ? `Inside ${input.activeKillzoneLabel}.`
    : 'Outside London/NY Killzones — stand by.';

  // Step (d): 15m/5m CRT close back inside range OR 5m/1m CHoCH trigger, stop beyond sweep wick
  let trigger: CrtTriggerSignal = {
    detected: false,
    direction: 'none',
    triggerType: 'NONE',
    timeframe: null,
    rangeHigh: null,
    rangeLow: null,
    sweepWickStop: null,
    entryReference: null,
    barTime: null,
    reason: 'HTF bias required before evaluating LTF trigger.',
  };

  if (bias !== 'neutral') {
    const trig15 = detectCrtOrChochTrigger(input.candles15m, bias, '15m');
    if (trig15.detected) {
      trigger = trig15;
    } else {
      trigger = detectCrtOrChochTrigger(input.candles5m, bias, '5m');
    }
  }

  const stepDPassed = trigger.detected;
  const stepDDetail = trigger.reason;

  const steps: FourStepScanStep[] = [
    { key: 'a', label: '4H / 1H Structure Bias', passed: stepAPassed, detail: stepADetail },
    {
      key: 'b',
      label: 'Unmitigated HTF OB/FVG + Trendline Liq',
      passed: stepBPassed,
      detail: stepBDetail,
    },
    { key: 'c', label: 'London / NY Killzone Active', passed: stepCPassed, detail: stepCDetail },
    {
      key: 'd',
      label: '15m/5m CRT Close-Inside or LTF CHoCH',
      passed: stepDPassed,
      detail: stepDDetail,
    },
  ];

  const score = steps.filter((s) => s.passed).length;
  const status: FourStepSetupResult['status'] =
    score === 4 ? 'ready' : score >= 2 ? 'developing' : 'no_setup';

  return {
    symbol: input.symbol,
    status,
    direction: bias,
    score,
    oteTieBreaker: Boolean(fibOte?.inOteZone),
    steps,
    htfPoi: {
      type: poiType,
      timeframe: poiTf,
      top: poiTop,
      bottom: poiBottom,
      trendlineLiquidityInFront: trendlineLiq.detected,
    },
    fibOte,
    trigger,
    suggestedStopBeyondSweepWick: trigger.sweepWickStop,
    latestPrice,
    provider: input.provider,
    dataStatus: input.dataStatus,
    scannedAt: nowIso,
    notice: input.notice,
  };
}
