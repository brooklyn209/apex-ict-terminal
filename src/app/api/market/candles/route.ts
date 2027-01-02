import { NextResponse } from 'next/server';
import { getMarketCandles } from '@/lib/market/providers';
import { CHART_TIMEFRAMES, CORE_SYMBOLS } from '@/types/market';
import type { ChartTimeframe, CoreSymbol } from '@/types/terminal';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawSymbol = (searchParams.get('symbol') || 'XAUUSD').toUpperCase();
  const rawTf = searchParams.get('timeframe') || '15m';

  if (!(CORE_SYMBOLS as readonly string[]).includes(rawSymbol)) {
    return NextResponse.json(
      { error: `Unsupported symbol. Allowed: ${CORE_SYMBOLS.join(', ')}` },
      { status: 400 }
    );
  }

  if (!(CHART_TIMEFRAMES as readonly string[]).includes(rawTf)) {
    return NextResponse.json(
      { error: `Unsupported timeframe. Allowed: ${CHART_TIMEFRAMES.join(', ')}` },
      { status: 400 }
    );
  }

  const data = await getMarketCandles(
    rawSymbol as CoreSymbol,
    rawTf as ChartTimeframe
  );

  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'private, max-age=10',
    },
  });
}
