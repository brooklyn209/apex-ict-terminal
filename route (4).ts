import { NextResponse } from 'next/server';
import { getWatchlistQuotes } from '@/lib/market/providers';

export async function GET() {
  const data = await getWatchlistQuotes();
  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'private, max-age=10',
    },
  });
}
