import assert from 'node:assert/strict';
import test from 'node:test';
import { buildKillzoneShadingData, getCandleKillzoneBand } from '@/lib/killzones';
import { TTLCache, getTimeframeTtlMs } from '@/lib/market/cache';
import {
  clearMarketCaches,
  computeSpread,
  getMarketCandles,
  normalizeCapitalCandles,
  normalizeCapitalQuote,
  normalizeTwelveDataCandles,
} from '@/lib/market/providers';

test('TTLCache honors TTL expiration and provides stale fallback', () => {
  const cache = new TTLCache<string>(2);
  cache.set('a', 'first', 1000, 10_000);
  assert.equal(cache.get('a', 10_500)?.value, 'first');
  assert.equal(cache.get('a', 11_001), null);
  assert.equal(cache.getStale('a')?.value, 'first');

  assert.equal(getTimeframeTtlMs('1m'), 15_000);
  assert.equal(getTimeframeTtlMs('1D'), 1_800_000);
});

test('normalizeTwelveDataCandles sorts ascending, deduplicates timestamps, and drops invalid bars', () => {
  const raw = [
    { datetime: '2026-12-30 14:30:00', open: '2650.5', high: '2655', low: '2649', close: '2654' },
    { datetime: '2026-12-30 14:15:00', open: '2648', high: '2651', low: '2647', close: '2650.5' },
    { datetime: '2026-12-30 14:15:00', open: '2648', high: '2651', low: '2647', close: '2650.5' },
    { datetime: '2026-12-30 14:00:00', open: 'NaN', high: '1', low: '1', close: '1' },
  ];
  const candles = normalizeTwelveDataCandles(raw);
  assert.equal(candles.length, 2);
  assert.ok(candles[0].time < candles[1].time);
  assert.equal(candles[1].close, 2654);
});

test('normalizeCapitalCandles computes mid-price OHLC and normalizeCapitalQuote computes real spreads', () => {
  const bars = normalizeCapitalCandles([
    {
      snapshotTimeUTC: '2026-12-30T14:00:00',
      openPrice: { bid: 1.0500, ask: 1.0502 },
      highPrice: { bid: 1.0520, ask: 1.0522 },
      lowPrice: { bid: 1.0490, ask: 1.0492 },
      closePrice: { bid: 1.0510, ask: 1.0512 },
    },
  ]);
  assert.equal(bars.length, 1);
  assert.ok(Math.abs(bars[0].open - 1.0501) < 1e-6);

  assert.equal(computeSpread('EURUSD', 1.0500, 1.05012), 1.2);
  assert.equal(computeSpread('XAUUSD', 2650.0, 2650.35), 3.5);
  assert.equal(computeSpread('US100', 21400.0, 21401.5), 1.5);

  const quote = normalizeCapitalQuote('US100', {
    instrument: { epic: 'US100' },
    snapshot: {
      bid: 21400.0,
      offer: 21401.5,
      netChange: 120.5,
      percentageChange: 0.57,
      high: 21450,
      low: 21280,
      marketStatus: 'TRADEABLE',
    },
  });
  assert.equal(quote.status, 'live');
  assert.equal(quote.spread, 1.5);
  assert.equal(quote.spreadUnit, 'pts');
  assert.equal(quote.price, 21400.75);
});

test('getCandleKillzoneBand shifts London/NY Killzones cleanly across US EST winter and EDT summer', () => {
  // Winter EST (UTC-5): 07:30 UTC = 02:30 EST -> London Open KZ (02:00-05:00 NY)
  const winterLondon = Math.floor(Date.parse('2026-01-15T07:30:00Z') / 1000);
  assert.equal(getCandleKillzoneBand(winterLondon), 'london');

  // Summer EDT (UTC-4): 06:30 UTC = 02:30 EDT -> London Open KZ (02:00-05:00 NY)
  const summerLondon = Math.floor(Date.parse('2026-07-15T06:30:00Z') / 1000);
  assert.equal(getCandleKillzoneBand(summerLondon), 'london');

  // Summer EDT (UTC-4): 11:30 UTC = 07:30 EDT -> NY AM KZ (07:00-10:00 NY)
  const summerNyAm = Math.floor(Date.parse('2026-07-15T11:30:00Z') / 1000);
  assert.equal(getCandleKillzoneBand(summerNyAm), 'ny_am');

  // Off-killzone: 15:30 UTC in summer = 11:30 EDT -> null
  const summerOff = Math.floor(Date.parse('2026-07-15T15:30:00Z') / 1000);
  assert.equal(getCandleKillzoneBand(summerOff), null);

  const shading = buildKillzoneShadingData([
    { time: summerLondon },
    { time: summerNyAm },
    { time: summerOff },
  ]);
  assert.equal(shading[0].value, 1);
  assert.equal(shading[1].value, 1);
  assert.equal(shading[2].value, 0);
});

test('getMarketCandles returns honest unavailable response with zero fake candles when keys are absent', async () => {
  const prevTd = process.env.TWELVEDATA_API_KEY;
  const prevCap = process.env.CAPITAL_API_KEY;
  delete process.env.TWELVEDATA_API_KEY;
  delete process.env.CAPITAL_API_KEY;
  clearMarketCaches();

  try {
    const res = await getMarketCandles('XAUUSD', '15m');
    assert.equal(res.status, 'unavailable');
    assert.equal(res.candles.length, 0);
    assert.equal(res.provider, 'none');
    assert.ok(res.notice && res.notice.includes('TWELVEDATA_API_KEY'));
  } finally {
    if (prevTd !== undefined) process.env.TWELVEDATA_API_KEY = prevTd;
    if (prevCap !== undefined) process.env.CAPITAL_API_KEY = prevCap;
    clearMarketCaches();
  }
});
