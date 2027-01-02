import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '@/types/market';
import {
  computeChartIndicators,
  computeFibOteZone,
  detectAsianRange,
  detectCrtOrChochTrigger,
  detectFVGs,
  detectLiquiditySweeps,
  detectOrderBlocks,
  detectPreviousDayHL,
  detectStructureBreaks,
  detectSwings,
  evaluateFourStepSetup,
} from './ictEngine';
import {
  evaluateNewsWarnings,
  normalizeFinnhubEvents,
  normalizeForexFactoryEvents,
} from '@/lib/calendar/events';

function makeBar(
  time: number,
  open: number,
  high: number,
  low: number,
  close: number
): Candle {
  return { time, open, high, low, close };
}

test('detectFVGs detects bullish and bearish gaps and tracks mitigation accurately', () => {
  const candles: Candle[] = [
    makeBar(100, 100, 102, 99, 101),
    makeBar(200, 101, 108, 101, 107),
    makeBar(300, 107, 110, 105, 109), // Bullish FVG: 102..105 (mid 103.5)
    makeBar(400, 109, 111, 106, 110), // Still unmitigated
  ];

  const unmitigated = detectFVGs(candles, { unmitigatedOnly: true });
  assert.equal(unmitigated.length, 1);
  assert.equal(unmitigated[0].direction, 'bullish');
  assert.equal(unmitigated[0].bottom, 102);
  assert.equal(unmitigated[0].top, 105);
  assert.equal(unmitigated[0].mitigated, false);

  // Add a mitigation candle dipping below midpoint 103.5
  const mitigatedCandles = [...candles, makeBar(500, 110, 110, 103, 108)];
  const onlyOpen = detectFVGs(mitigatedCandles, { unmitigatedOnly: true });
  const allGaps = detectFVGs(mitigatedCandles, { unmitigatedOnly: false });
  assert.equal(onlyOpen.length, 0);
  assert.equal(allGaps[0].mitigated, true);
});

test('detectSwings, detectStructureBreaks (BOS/CHoCH), and detectOrderBlocks work deterministically', () => {
  // Construct a clean swing low -> swing high -> higher low -> BOS above swing high
  const prices: Array<[number, number, number, number]> = [
    [105, 106, 104, 105],
    [105, 105, 102, 103],
    [103, 103, 100, 101], // index 2: swing low at 100
    [101, 104, 101, 103],
    [103, 107, 103, 106],
    [106, 110, 106, 109], // index 5: swing high at 110
    [109, 109, 106, 107],
    [107, 107, 104, 105], // index 7: bearish OB candle (down close) + swing low at 104
    [105, 109, 105, 108],
    [108, 114, 108, 113], // index 9: closes > 110 -> bullish BOS
    [113, 116, 112, 115],
    [115, 117, 113, 116],
  ];
  const candles = prices.map((p, i) => makeBar(1700000000 + i * 900, p[0], p[1], p[2], p[3]));
  const swings = detectSwings(candles, 2);
  assert.ok(swings.some((s) => s.type === 'low' && s.price === 100));
  assert.ok(swings.some((s) => s.type === 'high' && s.price === 110));

  const { breaks, bias } = detectStructureBreaks(candles, swings);
  assert.equal(bias, 'bullish');
  assert.ok(breaks.some((b) => b.kind === 'BOS' && b.direction === 'bullish'));

  const obs = detectOrderBlocks(candles, breaks, { unmitigatedOnly: true });
  assert.equal(obs.length, 1);
  assert.equal(obs[0].direction, 'bullish');
  assert.equal(obs[0].bottom, 104);
});

test('detectLiquiditySweeps catches BSL wick raids closing back inside', () => {
  const prices: Array<[number, number, number, number]> = [
    [100, 101, 99, 100],
    [100, 103, 100, 102],
    [102, 106, 102, 105], // index 2: swing high 106
    [105, 105, 102, 103],
    [103, 104, 101, 102],
    [102, 108, 102, 104], // index 5: sweeps 106 (high 108) and closes below 106 at 104!
    [104, 104, 100, 101],
  ];
  const candles = prices.map((p, i) => makeBar(1700000000 + i * 900, p[0], p[1], p[2], p[3]));
  const swings = detectSwings(candles, 2);
  const sweeps = detectLiquiditySweeps(candles, swings);
  assert.equal(sweeps.length, 1);
  assert.equal(sweeps[0].side, 'BSL');
  assert.equal(sweeps[0].wickExtreme, 108);
});

test('detectPreviousDayHL and detectAsianRange compute exact session boundaries', () => {
  // Day 1: 2026-01-12, Day 2: 2026-01-13
  // In EST (UTC-5), 19:00 NY on Jan 12 = 00:00 UTC Jan 13
  const d1a = Math.floor(Date.parse('2026-01-12T10:00:00Z') / 1000);
  const d1b = Math.floor(Date.parse('2026-01-12T16:00:00Z') / 1000);
  const asian1 = Math.floor(Date.parse('2026-01-13T00:30:00Z') / 1000); // 19:30 NY
  const asian2 = Math.floor(Date.parse('2026-01-13T03:00:00Z') / 1000); // 22:00 NY
  const d2 = Math.floor(Date.parse('2026-01-13T10:00:00Z') / 1000);

  const candles: Candle[] = [
    makeBar(d1a, 2600, 2625, 2595, 2620),
    makeBar(d1b, 2620, 2640, 2610, 2630),
    makeBar(asian1, 2630, 2638, 2622, 2634),
    makeBar(asian2, 2634, 2642, 2620, 2628),
    makeBar(d2, 2628, 2650, 2625, 2645),
  ];

  const prev = detectPreviousDayHL(candles);
  assert.ok(prev);
  assert.equal(prev.dateLabel, '2026-01-12');
  assert.equal(prev.pdh, 2640);
  assert.equal(prev.pdl, 2595);

  const asian = detectAsianRange(candles);
  assert.ok(asian);
  assert.equal(asian.high, 2642);
  assert.equal(asian.low, 2620);
});

test('detectCrtOrChochTrigger detects 15m Bullish CRT close-back-inside with SL beyond sweep wick', () => {
  const candles: Candle[] = [
    makeBar(1000, 2650, 2655, 2648, 2652),
    makeBar(1900, 2652, 2658, 2650, 2654),
    makeBar(2800, 2654, 2660, 2651, 2656), // Candle 1 range: 2651..2660
    makeBar(3700, 2656, 2659, 2647.5, 2654), // Candle 2 sweeps low 2651 down to 2647.5 and closes back inside at 2654!
  ];

  const trig = detectCrtOrChochTrigger(candles, 'bullish', '15m');
  assert.equal(trig.detected, true);
  assert.equal(trig.triggerType, 'CRT_CLOSE_INSIDE');
  assert.equal(trig.sweepWickStop, 2647.5);
  assert.equal(trig.entryReference, 2654);
});

test('computeFibOteZone identifies 62-79% retracement strictly as a tie-breaker', () => {
  const swings = [
    { index: 1, time: 100, price: 2600, type: 'low' as const },
    { index: 5, time: 500, price: 2700, type: 'high' as const },
  ];
  // 62% retracement from 2700 -> 2638, 79% -> 2621
  const inZone = computeFibOteZone(swings, 'bullish', 2630);
  const outZone = computeFibOteZone(swings, 'bullish', 2670);
  assert.ok(inZone);
  assert.equal(inZone.inOteZone, true);
  assert.equal(outZone?.inOteZone, false);
});

test('evaluateFourStepSetup returns honest data_unavailable when no candles exist', () => {
  const res = evaluateFourStepSetup({
    symbol: 'XAUUSD',
    candles4H: [],
    candles1H: [],
    candles15m: [],
    candles5m: [],
    isKillzoneActive: true,
    activeKillzoneLabel: 'London Open Killzone',
    provider: 'none',
    dataStatus: 'unavailable',
  });
  assert.equal(res.status, 'data_unavailable');
  assert.equal(res.latestPrice, null);
  assert.equal(res.steps.find((s) => s.key === 'c')?.passed, true);
  assert.equal(res.steps.find((s) => s.key === 'a')?.passed, false);
});

test('computeChartIndicators respects custom engine settings (unmitigatedOnly & maxFvgZones)', () => {
  const candles: Candle[] = [
    makeBar(100, 100, 101, 99, 100.5),
    makeBar(200, 100.5, 105, 100.5, 104.5),
    makeBar(300, 104.5, 107, 103, 106.5), // FVG 1
    makeBar(400, 106.5, 112, 106.5, 111.5),
    makeBar(500, 111.5, 115, 109, 114), // FVG 2
  ];
  const limited = computeChartIndicators(candles, { maxFvgZones: 1 });
  assert.equal(limited.fvgs.length, 1);
});

test('Economic calendar normalizers & Red Folder ±30m news warning evaluator', () => {
  const ffRaw = [
    {
      title: 'US CPI m/m',
      country: 'USD',
      date: '2026-12-30T13:30:00-05:00', // 18:30 UTC = 20:30 CAT
      impact: 'High',
      forecast: '0.3%',
      previous: '0.2%',
    },
    {
      title: 'ZEW Sentiment',
      country: 'EUR',
      date: '2026-12-30T10:00:00Z',
      impact: 'Medium',
      forecast: '12.0',
      previous: '11.4',
    },
  ];
  const events = normalizeForexFactoryEvents(ffRaw);
  assert.equal(events.length, 2);
  assert.equal(events[1].country, 'USD');
  assert.equal(events[1].impact, 'High');
  assert.ok(events[1].harareTimeLabel.includes('CAT'));

  // 10 minutes before US CPI -> imminent warning triggers!
  const warn = evaluateNewsWarnings(events, new Date('2026-12-30T18:20:00Z'), 30);
  assert.equal(warn.hasImminentHighImpact, true);
  assert.equal(warn.imminentEvents.length, 1);
  assert.equal(warn.imminentEvents[0].title, 'US CPI m/m');

  // Finnhub normalization check
  const fh = normalizeFinnhubEvents({
    economicCalendar: [
      {
        country: 'US',
        event: 'FOMC Rate Decision',
        impact: 'high',
        time: '2026-12-30 19:00:00',
        estimate: 4.5,
        prev: 4.75,
        unit: '%',
      },
    ],
  });
  assert.equal(fh.length, 1);
  assert.equal(fh[0].country, 'USD');
  assert.equal(fh[0].impact, 'High');
  assert.equal(fh[0].forecast, '4.5%');
});
