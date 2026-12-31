import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CHECKLIST,
  DEFAULT_MAP,
  SEED_NOTES,
  SEED_ROADMAP,
  SEED_TRADES,
} from '@/data/seedData';
import { tradesToCsv } from '@/lib/analytics';
import {
  buildWorkspaceBackup,
  deduplicateTrades,
  parseLegacyOrBackupJson,
  parseTradesCsv,
} from '@/lib/migration';
import { STORAGE_KEYS } from '@/lib/storage';

test('buildWorkspaceBackup & parseLegacyOrBackupJson round-trip schemaVersion 2 cleanly', () => {
  const backup = buildWorkspaceBackup({
    trades: SEED_TRADES,
    checklist: DEFAULT_CHECKLIST,
    notes: SEED_NOTES,
    masteredIds: ['f1', 'f2'],
    symbolMap: DEFAULT_MAP,
    roadmap: SEED_ROADMAP,
    streak: { count: 7, lastDate: '2026-12-30' },
    dailyRoutine: { date: '2026-12-30', done: { d1: true, d2: true } },
    coachMessages: [{ role: 'user', text: 'Audit my losses', ts: '12:00' }],
  });

  const parsed = parseLegacyOrBackupJson(JSON.stringify(backup));
  assert.equal(parsed.sourceFormat, 'backup_v2');
  assert.equal(parsed.summary.tradesCount, SEED_TRADES.length);
  assert.equal(parsed.summary.checklistCount, DEFAULT_CHECKLIST.length);
  assert.equal(parsed.summary.notesCount, SEED_NOTES.length);
  assert.equal(parsed.summary.masteredCount, 2);
  assert.equal(parsed.summary.symbolMapCount, DEFAULT_MAP.length);
  assert.equal(parsed.streak?.count, 7);
});

test('parseLegacyOrBackupJson imports raw legacy apex_ict_* localStorage dump & sanitizes unsafe screenshot URLs', () => {
  const legacyDump = {
    [STORAGE_KEYS.TRADES]: [
      {
        id: 'legacy_1',
        date: '2026-12-20',
        time: '09:15',
        pair: 'xauusd',
        side: 'buy',
        strategy: 'CRT',
        killzone: 'London',
        entry: '2640',
        sl: '2635',
        tp: '2655',
        exit: '2652',
        lots: '0.4',
        risk: '100',
        pnl: '240',
        imgBefore: 'javascript:alert(1)',
        imgAfter: 'https://example.com/chart.png',
      },
    ],
    [STORAGE_KEYS.ROADMAP_OLD]: [
      {
        month: 1,
        tasks: [{ id: 'm1_16_1', done: true, note: 'Reviewed OTE + DOL' }],
      },
    ],
    [STORAGE_KEYS.MASTERY]: ['f1', 'f4'],
  };

  const parsed = parseLegacyOrBackupJson(JSON.stringify(legacyDump));
  assert.equal(parsed.sourceFormat, 'legacy_localstorage');
  assert.equal(parsed.trades.length, 1);
  assert.equal(parsed.trades[0].pair, 'XAUUSD');
  assert.equal(parsed.trades[0].side, 'Long');
  assert.equal(parsed.trades[0].r, 2.4);
  assert.equal(parsed.trades[0].imgBefore, ''); // blocked javascript: URI
  assert.equal(parsed.trades[0].imgAfter, 'https://example.com/chart.png');
  assert.equal(parsed.roadmap?.[0].tasks[0].done, true);
  assert.equal(parsed.roadmap?.[0].tasks[0].note, 'Reviewed OTE + DOL');
  assert.equal(parsed.summary.masteredCount, 2);
});

test('parseTradesCsv parses APEX exported CSV with quoted commas & computes missing R', () => {
  const csv = tradesToCsv(SEED_TRADES);
  const res = parseTradesCsv(csv);
  assert.equal(res.trades.length, SEED_TRADES.length);
  assert.equal(res.skippedRows, 0);
  assert.equal(res.trades[0].pair, SEED_TRADES[0].pair);

  const genericCsv = [
    'Date,Symbol,Direction,Entry Price,Stop Loss,Take Profit,Close Price,Risk,Profit,Thesis',
    '2026-12-28,us100,sell,21500,21550,21350,21400,100,"+200.00","Sweep of Asian high, then 5m CHoCH"',
    '2026-12-28,,buy,1,1,1,1,100,0,"Missing symbol row"',
  ].join('\r\n');

  const genericRes = parseTradesCsv(genericCsv);
  assert.equal(genericRes.trades.length, 1);
  assert.equal(genericRes.skippedRows, 1);
  assert.equal(genericRes.trades[0].pair, 'US100');
  assert.equal(genericRes.trades[0].side, 'Short');
  assert.equal(genericRes.trades[0].r, 2);
  assert.equal(genericRes.trades[0].thesis, 'Sweep of Asian high, then 5m CHoCH');
});

test('deduplicateTrades filters out exact matches and preserves genuinely new executions', () => {
  const csv = tradesToCsv(SEED_TRADES.slice(0, 3));
  const parsed = parseTradesCsv(csv);
  const extraTrade = {
    ...SEED_TRADES[0],
    id: 'new_unique',
    date: '2026-12-31',
    pnl: 310,
  };

  const result = deduplicateTrades(SEED_TRADES, [...parsed.trades, extraTrade]);
  assert.equal(result.duplicateCount, 3);
  assert.equal(result.uniqueIncoming.length, 1);
  assert.equal(result.uniqueIncoming[0].date, '2026-12-31');
});
