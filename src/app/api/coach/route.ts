import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
}

interface IncomingImage {
  mimeType: string;
  data: string;
}

interface CoachRequestBody {
  messages?: IncomingMessage[];
  context?: Record<string, unknown>;
  image?: IncomingImage | null;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const MAX_MESSAGES = 20;
const MAX_TEXT_CHARS = 4000;
const MAX_IMAGE_BASE64_CHARS = 8_500_000; // ~6MB binary

function buildSystemInstruction(context: Record<string, unknown> | undefined): string {
  const safeContext = context ? JSON.stringify(context, null, 2).slice(0, 14000) : '{}';
  return [
    'You are the APEX ICT Terminal AI Trade Coach — an institutional ICT, Smart Money Concepts (SMC), JeaFx, and Candle Range Theory (CRT) trading mentor.',
    'STRICT DATA INTEGRITY RULES:',
    '1. NEVER invent, estimate, or hallucinate live market prices, OHLC levels, spreads, candle closes, scanner setups, or economic calendar events.',
    '2. Only cite exact prices, dates, pairs, scanner steps, news warnings, and statistics that appear in the trader context below or in an attached screenshot.',
    '3. If liveMarketFeed.connected is true, use the real watchlist quotes, spreads, and 4-step scanner results provided in the snapshot alongside their journal. Remember: Fib OTE (62%–79%) is ONLY a tie-breaker, never a hard requirement.',
    '4. If liveMarketFeed.connected is false, explicitly state that live market feeds are not configured on the server yet and coach strictly from their real journal, checklist, roadmap, or uploaded chart.',
    '5. Be concise, structured, direct, and actionable. Use markdown headings (###), bold key terms, and bullet points.',
    '',
    'TRADER LIVE WORKSPACE SNAPSHOT (REAL DATA):',
    safeContext,
  ].join('\n');
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          'GEMINI_API_KEY is not configured on the server. Add it to your environment variables to enable the AI Trade Coach.',
      },
      { status: 503 }
    );
  }

  let body: CoachRequestBody;
  try {
    body = (await request.json()) as CoachRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  if (rawMessages.length === 0) {
    return NextResponse.json(
      { error: 'At least one user message is required.' },
      { status: 400 }
    );
  }

  const sanitizedMessages: IncomingMessage[] = rawMessages
    .slice(-MAX_MESSAGES)
    .filter(
      (m): m is IncomingMessage =>
        Boolean(m) &&
        (m.role === 'user' || m.role === 'model') &&
        typeof m.text === 'string' &&
        m.text.trim().length > 0
    )
    .map((m) => ({
      role: m.role,
      text: m.text.trim().slice(0, MAX_TEXT_CHARS),
    }));

  if (sanitizedMessages.length === 0) {
    return NextResponse.json(
      { error: 'No valid message content provided.' },
      { status: 400 }
    );
  }

  let validatedImage: IncomingImage | null = null;
  if (body.image) {
    const { mimeType, data } = body.image;
    if (
      typeof mimeType !== 'string' ||
      !ALLOWED_IMAGE_MIME.has(mimeType) ||
      typeof data !== 'string' ||
      data.length === 0 ||
      data.length > MAX_IMAGE_BASE64_CHARS
    ) {
      return NextResponse.json(
        { error: 'Invalid or oversized image attachment.' },
        { status: 400 }
      );
    }
    validatedImage = { mimeType, data };
  }

  const systemInstruction = buildSystemInstruction(body.context);

  const steps = sanitizedMessages.map((msg, index) => {
    const isLastUserTurn =
      index === sanitizedMessages.length - 1 && msg.role === 'user';

    if (msg.role === 'model') {
      return {
        type: 'model_output' as const,
        content: [{ type: 'text' as const, text: msg.text }],
      };
    }

    if (isLastUserTurn && validatedImage) {
      return {
        type: 'user_input' as const,
        content: [
          { type: 'text' as const, text: msg.text },
          {
            type: 'image' as const,
            data: validatedImage.data,
            mime_type: validatedImage.mimeType,
          },
        ],
      };
    }

    return {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: msg.text }],
    };
  });

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: steps,
      system_instruction: systemInstruction,
      store: false,
    });

    const text = interaction.output_text?.trim() ?? '';

    if (!text) {
      return NextResponse.json(
        { error: 'The AI Coach returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ text });
  } catch (err) {
    console.error('APEX Coach API error:', err);
    return NextResponse.json(
      { error: 'Failed to generate coaching feedback. Please retry shortly.' },
      { status: 502 }
    );
  }
}
