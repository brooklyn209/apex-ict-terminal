import { NextResponse } from 'next/server';
import { getKillzoneStatus } from '@/lib/killzones';
import { getMarketCandles } from '@/lib/market/providers';
import {
  evaluateFourStepSetup,
  type FourStepSetupResult,
} from '@/lib/indicators/ictEngine';
import { CORE_SYMBOLS } from '@/types/market';
import type { CoreSymbol } from '@/types/terminal';

const VALID_SYMBOLS = new Set<string>(CORE_SYMBOLS);

async function scanSingleSymbol(symbol: CoreSymbol): Promise<FourStepSetupResult> {
  const kz = getKillzoneStatus(new Date());
  const isKillzoneActive = Boolean(
    kz.activeSession &&
      (kz.activeSession.id === 'london' ||
        kz.activeSession.id === 'ny_am' ||
        kz.activeSession.id === 'ny_pm')
  );
  const activeKillzoneLabel = kz.activeSession?.label ?? 'Off-Killzone';

  // Fetch cached 4H, 1H, 15m, and 5m candles in parallel
  const [res4H, res1H, res15m, res5m] = await Promise.all([
    getMarketCandles(symbol, '4H'),
    getMarketCandles(symbol, '1H'),
    getMarketCandles(symbol, '15m'),
    getMarketCandles(symbol, '5m'),
  ]);

  const provider =
    res4H.provider !== 'none'
      ? res4H.provider
      : res1H.provider !== 'none'
      ? res1H.provider
      : res15m.provider;

  const dataStatus =
    res4H.status !== 'unavailable'
      ? res4H.status
      : res1H.status !== 'unavailable'
      ? res1H.status
      : res15m.status;

  return evaluateFourStepSetup({
    symbol,
    candles4H: res4H.candles,
    candles1H: res1H.candles,
    candles15m: res15m.candles,
    candles5m: res5m.candles,
    isKillzoneActive,
    activeKillzoneLabel,
    provider,
    dataStatus,
    notice: res4H.notice || res1H.notice || res15m.notice || undefined,
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawSymbol = searchParams.get('symbol')?.trim().toUpperCase();

  if (rawSymbol) {
    if (!VALID_SYMBOLS.has(rawSymbol)) {
      return NextResponse.json(
        { error: `Unsupported symbol. Allowed: ${CORE_SYMBOLS.join(', ')}` },
        { status: 400 }
      );
    }
    const result = await scanSingleSymbol(rawSymbol as CoreSymbol);
    return NextResponse.json({
      results: [result],
      scannedAt: new Date().toISOString(),
    });
  }

  const results = await Promise.all(
    CORE_SYMBOLS.map((sym) => scanSingleSymbol(sym))
  );

  return NextResponse.json({
    results,
    scannedAt: new Date().toISOString(),
  });
}
