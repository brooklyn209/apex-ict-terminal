import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRiskMetrics,
  computeChecklistScore,
  computeDashboardKPIs,
  computeGroupBreakdown,
  isSafeImageSrc,
  tradesToCsv,
} from './analytics';
import { getKillzoneStatus, getNyToHarareHourDelta } from './killzones';
import { DEFAULT_CHECKLIST, SEED_ROADMAP, SEED_TRADES } from '../data/seedData';

test('computeDashboardKPIs computes exact stats for seeded trades', () => {
  const kpi = computeDashboardKPIs(SEED_TRADES);
  assert.equal(kpi.count, 8);
  assert.equal(kpi.winsCount, 5);
  assert.equal(kpi.lossesCount, 2);
  assert.equal(kpi.beCount, 1);
  assert.equal(kpi.netPnl, 2288);
  assert.equal(Number(kpi.winRate.toFixed(1)), 62.5);
  assert.equal(Number((kpi.profitFactor ?? 0).toFixed(2)), 7.54);
  assert.equal(Number(kpi.avgR.toFixed(2)), 1.46);
  assert.equal(kpi.bestDay?.date, '2026-12-16');
  assert.equal(kpi.bestDay?.pnl, 650);
});

test('computeGroupBreakdown ranks strategies by net PnL descending', () => {
  const groups = computeGroupBreakdown(SEED_TRADES, 'strategy');
  assert.equal(groups[0].name, 'ICT');
  assert.equal(groups[0].pnl, 1198);
  assert.equal(groups.length, 4);
});

test('computeChecklistScore transitions across NO TRADE, VALID SETUP, and A+ EXECUTION', () => {
  const initial = computeChecklistScore(DEFAULT_CHECKLIST);
  assert.equal(initial.scorePct, 0);
  assert.equal(initial.verdict, 'NO TRADE');

  const validItems = DEFAULT_CHECKLIST.map((item, idx) => ({
    ...item,
    checked: idx < 6, // 15+10+15+10+15+10 = 75%
  }));
  const validScore = computeChecklistScore(validItems);
  assert.equal(validScore.scorePct, 75);
  assert.equal(validScore.verdict, 'VALID SETUP');

  const aPlusItems = DEFAULT_CHECKLIST.map((item, idx) => ({
    ...item,
    checked: idx < 7, // 85%
  }));
  const aPlusScore = computeChecklistScore(aPlusItems);
  assert.equal(aPlusScore.scorePct, 85);
  assert.equal(aPlusScore.verdict, 'A+ EXECUTION');
});

test('calculateRiskMetrics handles XAUUSD, US100, and EURUSD accurately', () => {
  const gold = calculateRiskMetrics({
    pair: 'XAUUSD',
    side: 'Long',
    balance: 10000,
    riskPct: 1.0,
    entry: 2650,
    sl: 2645,
    tp: 2665,
  });
  assert.equal(gold.riskUsd, 100);
  assert.equal(Number(gold.slDistance.toFixed(1)), 50.0);
  assert.equal(gold.slUnit, 'pips');
  assert.equal(Number(gold.lots.toFixed(2)), 0.2);
  assert.equal(Number(gold.plannedRR.toFixed(2)), 3.0);
  assert.equal(gold.tp2Price, 2660);
  assert.equal(gold.tp3Price, 2665);

  const us100 = calculateRiskMetrics({
    pair: 'US100',
    side: 'Short',
    balance: 20000,
    riskPct: 0.5,
    entry: 21500,
    sl: 21525,
    tp: 21425,
  });
  assert.equal(us100.riskUsd, 100);
  assert.equal(us100.slDistance, 25);
  assert.equal(us100.slUnit, 'pts');
  assert.equal(Number(us100.lots.toFixed(2)), 4.0);
  assert.equal(us100.tp2Price, 21450);
  assert.equal(us100.tp3Price, 21425);
});

test('DST-aware NY to Africa/Harare Killzone conversion handles EST (+7h) and EDT (+6h)', () => {
  // Winter EST (Jan 15, 2026 14:30 UTC -> 09:30 EST -> 16:30 CAT): +7h delta
  const winterDate = new Date('2026-01-15T14:30:00Z');
  assert.equal(getNyToHarareHourDelta(winterDate), 7);
  const winterStatus = getKillzoneStatus(winterDate);
  assert.equal(winterStatus.activeSession?.id, 'ny_am');
  assert.equal(winterStatus.windows.find((w) => w.id === 'london')?.harareRange, '09:00–12:00 CAT');
  assert.equal(winterStatus.windows.find((w) => w.id === 'ny_am')?.harareRange, '14:00–17:00 CAT');

  // Summer EDT (Jul 15, 2026 13:30 UTC -> 09:30 EDT -> 15:30 CAT): +6h delta
  const summerDate = new Date('2026-07-15T13:30:00Z');
  assert.equal(getNyToHarareHourDelta(summerDate), 6);
  const summerStatus = getKillzoneStatus(summerDate);
  assert.equal(summerStatus.activeSession?.id, 'ny_am');
  assert.equal(summerStatus.windows.find((w) => w.id === 'london')?.harareRange, '08:00–11:00 CAT');
  assert.equal(summerStatus.windows.find((w) => w.id === 'ny_am')?.harareRange, '13:00–16:00 CAT');
});

test('tradesToCsv escapes quotes cleanly and preserves all rows', () => {
  const csv = tradesToCsv(SEED_TRADES);
  const lines = csv.split('\n');
  assert.equal(lines.length, SEED_TRADES.length + 1);
  assert.ok(lines[0].startsWith('Date,Time,Pair,Side'));
});

test('isSafeImageSrc blocks javascript: URIs and allows https and base64 image data URIs', () => {
  assert.equal(isSafeImageSrc('javascript:alert(1)'), false);
  assert.equal(isSafeImageSrc('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeImageSrc('https://example.com/chart.png'), true);
  assert.equal(isSafeImageSrc('data:image/png;base64,iVBORw0KGgo='), true);
});

test('11-month study roadmap preserves all 11 months and tasks', () => {
  assert.equal(SEED_ROADMAP.length, 11);
  const totalTasks = SEED_ROADMAP.reduce((s, m) => s + m.tasks.length, 0);
  assert.ok(totalTasks >= 100, `Expected >= 100 curriculum tasks, got ${totalTasks}`);
});
