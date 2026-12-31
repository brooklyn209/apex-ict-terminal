import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { WebhookLogEntry } from '@/types/terminal';

const MAX_BODY_BYTES = 16_384;
const MAX_IN_MEMORY_LOGS = 50;
const SYMBOL_RE = /^[A-Za-z0-9._-]{2,24}$/;

// In-memory ring buffer & idempotency set for demo signal logs when Supabase service role is absent
const recentSignals: WebhookLogEntry[] = [];
const processedAlertIds = new Set<string>();

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyWebhookAuth(
  rawBody: string,
  parsedSecret: string | undefined,
  headerSecret: string | null,
  headerSignature: string | null,
  configuredSecret: string
): boolean {
  // 1. Check HMAC-SHA256 signature header (x-apex-signature)
  if (headerSignature) {
    const cleanSig = headerSignature.trim().replace(/^sha256=/i, '');
    const expectedHmac = crypto
      .createHmac('sha256', configuredSecret)
      .update(rawBody, 'utf8')
      .digest('hex');
    if (constantTimeMatch(cleanSig, expectedHmac)) {
      return true;
    }
  }

  // 2. Check header secret (x-apex-secret)
  if (headerSecret && constantTimeMatch(headerSecret.trim(), configuredSecret)) {
    return true;
  }

  // 3. Check JSON payload secret (TradingView webhook convention)
  if (parsedSecret && constantTimeMatch(parsedSecret.trim(), configuredSecret)) {
    return true;
  }

  return false;
}

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  const configured = Boolean(process.env.MT5_WEBHOOK_SECRET?.trim());
  const supabase = getServiceSupabase();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('mt5_webhook_signals')
        .select(
          'id, alert_id, symbol, mt5_symbol, action, lot_size, price, strategy, execution_mode, received_at'
        )
        .order('received_at', { ascending: false })
        .limit(30);

      if (!error && Array.isArray(data)) {
        const mapped: WebhookLogEntry[] = data.map((row) => ({
          id: String(row.id),
          alertId: row.alert_id ? String(row.alert_id) : undefined,
          ts: row.received_at
            ? `${String(row.received_at).slice(11, 19)} UTC`
            : '--',
          symbol: String(row.symbol),
          mt5Symbol: String(row.mt5_symbol || row.symbol),
          action: row.action === 'sell' ? 'sell' : 'buy',
          lotSize: typeof row.lot_size === 'number' ? row.lot_size : undefined,
          price: typeof row.price === 'number' ? row.price : null,
          strategy: row.strategy ? String(row.strategy) : undefined,
          status: 'Verified Demo Signal Logged (Postgres)',
          verified: true,
          executionMode: 'demo_log_only',
          orderPlaced: false,
        }));
        return NextResponse.json({
          secretConfigured: configured,
          executionMode: 'demo_log_only',
          persistence: 'supabase',
          signals: mapped,
        });
      }
    } catch {
      // Fall back to in-memory log
    }
  }

  return NextResponse.json({
    secretConfigured: configured,
    executionMode: 'demo_log_only',
    persistence: 'memory',
    signals: recentSignals,
  });
}

interface IncomingWebhookBody {
  secret?: unknown;
  alert_id?: unknown;
  symbol?: unknown;
  mt5_symbol?: unknown;
  action?: unknown;
  lot_size?: unknown;
  price?: unknown;
  strategy?: unknown;
  comment?: unknown;
  demo_preview_test?: unknown;
}

export async function POST(request: Request) {
  const configuredSecret = process.env.MT5_WEBHOOK_SECRET?.trim() ?? '';

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: 'Unable to read request body.' }, { status: 400 });
  }

  if (rawBody.length === 0 || Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: 'Request body must be non-empty and under 16 KB.' },
      { status: 400 }
    );
  }

  let body: IncomingWebhookBody;
  try {
    body = JSON.parse(rawBody) as IncomingWebhookBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Payload must be a JSON object.' }, { status: 400 });
  }

  const isLocalPreviewTest = !configuredSecret && body.demo_preview_test === true;
  let verified = false;

  if (configuredSecret) {
    const ok = verifyWebhookAuth(
      rawBody,
      typeof body.secret === 'string' ? body.secret : undefined,
      request.headers.get('x-apex-secret'),
      request.headers.get('x-apex-signature'),
      configuredSecret
    );
    if (!ok) {
      return NextResponse.json(
        { error: 'Unauthorized: invalid webhook secret or HMAC signature.' },
        { status: 401 }
      );
    }
    verified = true;
  } else if (!isLocalPreviewTest) {
    return NextResponse.json(
      {
        error:
          'MT5_WEBHOOK_SECRET is not configured on the server. Set MT5_WEBHOOK_SECRET in your deployment environment to accept live TradingView alerts.',
      },
      { status: 503 }
    );
  }

  const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
  if (!SYMBOL_RE.test(symbol)) {
    return NextResponse.json(
      { error: 'Invalid symbol format (alphanumeric, dot, dash, underscore, 2–24 chars).' },
      { status: 400 }
    );
  }

  const rawMt5 =
    typeof body.mt5_symbol === 'string' && body.mt5_symbol.trim()
      ? body.mt5_symbol.trim()
      : symbol;
  if (!SYMBOL_RE.test(rawMt5)) {
    return NextResponse.json(
      { error: 'Invalid mt5_symbol format.' },
      { status: 400 }
    );
  }

  const rawAction = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
  if (rawAction !== 'buy' && rawAction !== 'sell') {
    return NextResponse.json(
      { error: 'Invalid action. Must be "buy" or "sell".' },
      { status: 400 }
    );
  }

  const lotSize =
    body.lot_size === undefined || body.lot_size === null
      ? 0.1
      : Number(body.lot_size);
  if (!Number.isFinite(lotSize) || lotSize <= 0 || lotSize > 100) {
    return NextResponse.json(
      { error: 'Invalid lot_size. Must be between 0.01 and 100.' },
      { status: 400 }
    );
  }

  const price =
    body.price === undefined || body.price === null || body.price === ''
      ? null
      : Number(body.price);
  if (price !== null && (!Number.isFinite(price) || price <= 0)) {
    return NextResponse.json({ error: 'Invalid price value.' }, { status: 400 });
  }

  const alertId =
    typeof body.alert_id === 'string' && body.alert_id.trim()
      ? body.alert_id.trim().slice(0, 80)
      : `wh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  if (processedAlertIds.has(alertId)) {
    return NextResponse.json({
      status: 'duplicate_ignored',
      alert_id: alertId,
      execution_mode: 'demo_log_only',
      order_placed: false,
    });
  }

  const strategy =
    typeof body.strategy === 'string' ? body.strategy.trim().slice(0, 80) : 'ICT Setup';
  const nowIso = new Date().toISOString();

  // Optional persistence to Supabase mt5_webhook_signals (with strict demo_log_only mode)
  let persistedToDb = false;
  const supabase = getServiceSupabase();
  if (supabase && verified) {
    try {
      const { error } = await supabase.from('mt5_webhook_signals').insert({
        alert_id: alertId,
        symbol,
        mt5_symbol: rawMt5,
        action: rawAction,
        lot_size: lotSize,
        price,
        strategy,
        execution_mode: 'demo_log_only',
        raw_payload: {
          symbol,
          mt5_symbol: rawMt5,
          action: rawAction,
          lot_size: lotSize,
          price,
          strategy,
          // Never store secret in raw_payload!
        },
        received_at: nowIso,
      });

      if (error) {
        // Unique constraint on alert_id -> idempotent duplicate
        if (error.code === '23505') {
          processedAlertIds.add(alertId);
          return NextResponse.json({
            status: 'duplicate_ignored',
            alert_id: alertId,
            execution_mode: 'demo_log_only',
            order_placed: false,
          });
        }
      } else {
        persistedToDb = true;
      }
    } catch {
      // Fall back to in-memory log gracefully
    }
  }

  processedAlertIds.add(alertId);
  if (processedAlertIds.size > 500) {
    const first = processedAlertIds.values().next().value;
    if (first) processedAlertIds.delete(first);
  }

  const entry: WebhookLogEntry = {
    id: alertId,
    alertId,
    ts: `${nowIso.slice(11, 19)} UTC`,
    symbol,
    mt5Symbol: rawMt5,
    action: rawAction,
    lotSize,
    price,
    strategy,
    status: persistedToDb
      ? 'Verified Demo Signal Logged (Postgres)'
      : verified
      ? 'Verified Demo Signal Logged'
      : 'Local Preview Demo Signal Logged',
    verified,
    executionMode: 'demo_log_only',
    orderPlaced: false,
  };

  recentSignals.unshift(entry);
  if (recentSignals.length > MAX_IN_MEMORY_LOGS) {
    recentSignals.length = MAX_IN_MEMORY_LOGS;
  }

  return NextResponse.json(
    {
      status: 'logged_demo_only',
      execution_mode: 'demo_log_only',
      order_placed: false,
      verified,
      persisted_to_db: persistedToDb,
      signal: entry,
    },
    { status: 201 }
  );
}
