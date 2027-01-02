'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { isSafeImageSrc } from '@/lib/analytics';
import type { WorkspaceSnapshot } from '@/lib/migration';
import type {
  ChecklistItem,
  CoachMessage,
  DailyRoutineState,
  RoadmapMonth,
  StreakData,
  StudyNote,
  SymbolMapping,
  Trade,
} from '@/types/terminal';

export const SCREENSHOT_BUCKET = 'trade-screenshots';
export const STORAGE_PREFIX = `storage://${SCREENSHOT_BUCKET}/`;

interface DbTradeRow {
  id: string;
  user_id: string;
  date: string;
  time: string;
  pair: string;
  side: Trade['side'];
  strategy: Trade['strategy'];
  killzone: Trade['killzone'];
  entry: number;
  sl: number;
  tp: number;
  exit: number;
  lots: number;
  risk: number;
  pnl: number;
  r: number;
  conf: number;
  emotion: Trade['emotion'];
  grade: Trade['grade'];
  thesis: string;
  lesson: string;
  notes: string;
  img_before: string;
  img_after: string;
}

function tradeToRow(userId: string, t: Trade): DbTradeRow {
  return {
    id: t.id,
    user_id: userId,
    date: t.date,
    time: t.time || '',
    pair: t.pair,
    side: t.side,
    strategy: t.strategy,
    killzone: t.killzone,
    entry: Number(t.entry) || 0,
    sl: Number(t.sl) || 0,
    tp: Number(t.tp) || 0,
    exit: Number(t.exit) || 0,
    lots: Number(t.lots) || 0,
    risk: Number(t.risk) || 0,
    pnl: Number(t.pnl) || 0,
    r: Number(t.r) || 0,
    conf: Math.min(100, Math.max(0, Math.round(Number(t.conf) || 0))),
    emotion: t.emotion,
    grade: t.grade,
    thesis: t.thesis || '',
    lesson: t.lesson || '',
    notes: t.notes || '',
    img_before: t.imgBefore || '',
    img_after: t.imgAfter || '',
  };
}

function rowToTrade(row: DbTradeRow): Trade {
  return {
    id: row.id,
    date: row.date,
    time: row.time || '',
    pair: row.pair,
    side: row.side,
    strategy: row.strategy,
    killzone: row.killzone,
    entry: Number(row.entry) || 0,
    sl: Number(row.sl) || 0,
    tp: Number(row.tp) || 0,
    exit: Number(row.exit) || 0,
    lots: Number(row.lots) || 0,
    risk: Number(row.risk) || 0,
    pnl: Number(row.pnl) || 0,
    r: Number(row.r) || 0,
    conf: Number(row.conf) || 0,
    emotion: row.emotion,
    grade: row.grade,
    thesis: row.thesis || '',
    lesson: row.lesson || '',
    notes: row.notes || '',
    imgBefore: row.img_before || '',
    imgAfter: row.img_after || '',
  };
}

export function isStorageScreenshotRef(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.startsWith(STORAGE_PREFIX);
}

export function extractStoragePath(ref: string): string {
  return ref.slice(STORAGE_PREFIX.length);
}

/**
 * Resolves either a safe http(s)/data image URL or a private storage:// reference
 * backed by a signed URL map.
 */
export function resolveTradeImageUrl(
  raw: string | undefined | null,
  signedUrlMap: Record<string, string>
): string {
  if (!raw) return '';
  if (isStorageScreenshotRef(raw)) {
    const signed = signedUrlMap[raw];
    return signed && isSafeImageSrc(signed) ? signed : '';
  }
  return isSafeImageSrc(raw) ? raw : '';
}

export async function resolveSignedScreenshotUrls(
  supabase: SupabaseClient,
  trades: Trade[]
): Promise<Record<string, string>> {
  const refs = new Set<string>();
  for (const t of trades) {
    if (isStorageScreenshotRef(t.imgBefore)) refs.add(t.imgBefore);
    if (isStorageScreenshotRef(t.imgAfter)) refs.add(t.imgAfter);
  }
  if (refs.size === 0) return {};

  const refList = Array.from(refs);
  const paths = refList.map(extractStoragePath);
  const { data, error } = await supabase.storage
    .from(SCREENSHOT_BUCKET)
    .createSignedUrls(paths, 3600);

  if (error || !data) return {};

  const out: Record<string, string> = {};
  data.forEach((item, idx) => {
    if (item.signedUrl) {
      out[refList[idx]] = item.signedUrl;
    }
  });
  return out;
}

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export async function uploadTradeScreenshot(
  supabase: SupabaseClient,
  userId: string,
  file: File
): Promise<{ storageRef: string; signedUrl: string }> {
  if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
    throw new Error('Only PNG, JPEG, WebP, or GIF screenshots are supported.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Screenshot must be 5 MB or smaller.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const rand = Math.random().toString(36).slice(2, 8);
  const objectPath = `${userId}/${Date.now()}-${rand}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(SCREENSHOT_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message || 'Failed to upload screenshot to Supabase Storage.');
  }

  const storageRef = `${STORAGE_PREFIX}${objectPath}`;
  const { data: signedData } = await supabase.storage
    .from(SCREENSHOT_BUCKET)
    .createSignedUrl(objectPath, 3600);

  return {
    storageRef,
    signedUrl: signedData?.signedUrl ?? '',
  };
}

export interface CloudWorkspaceLoadResult {
  hasCloudData: boolean;
  snapshot: Partial<WorkspaceSnapshot>;
  signedUrls: Record<string, string>;
}

export async function fetchCloudWorkspace(
  supabase: SupabaseClient,
  userId: string
): Promise<CloudWorkspaceLoadResult> {
  const [tradesRes, checklistRes, notesRes, mapRes, stateRes] = await Promise.all([
    supabase
      .from('trades')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false }),
    supabase
      .from('checklist_items')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('study_notes')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false }),
    supabase
      .from('symbol_mappings')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('workspace_state')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  const firstError =
    tradesRes.error ||
    checklistRes.error ||
    notesRes.error ||
    mapRes.error ||
    stateRes.error;
  if (firstError) {
    throw new Error(firstError.message);
  }

  const trades = (tradesRes.data as DbTradeRow[] | null)?.map(rowToTrade) ?? [];
  const checklist =
    (checklistRes.data as Array<ChecklistItem & { sort_order?: number }> | null)?.map(
      (c) => ({
        id: c.id,
        cat: c.cat,
        text: c.text,
        weight: c.weight,
        checked: c.checked,
      })
    ) ?? [];
  const notes =
    (notesRes.data as StudyNote[] | null)?.map((n) => ({
      id: n.id,
      title: n.title,
      tag: n.tag,
      date: n.date,
      body: n.body,
    })) ?? [];
  const symbolMap =
    (mapRes.data as Array<{ tv: string; mt5: string }> | null)?.map((m) => ({
      tv: m.tv,
      mt5: m.mt5,
    })) ?? [];

  const wsRow = stateRes.data as {
    roadmap?: RoadmapMonth[];
    daily_routine?: DailyRoutineState;
    streak?: StreakData;
    mastered_ids?: string[];
    coach_messages?: CoachMessage[];
  } | null;

  const hasCloudData =
    trades.length > 0 ||
    checklist.length > 0 ||
    notes.length > 0 ||
    symbolMap.length > 0 ||
    Boolean(wsRow);

  const signedUrls =
    trades.length > 0 ? await resolveSignedScreenshotUrls(supabase, trades) : {};

  const snapshot: Partial<WorkspaceSnapshot> = {};
  if (trades.length > 0) snapshot.trades = trades;
  if (checklist.length > 0) snapshot.checklist = checklist;
  if (notes.length > 0) snapshot.notes = notes;
  if (symbolMap.length > 0) snapshot.symbolMap = symbolMap;
  if (wsRow) {
    if (Array.isArray(wsRow.roadmap) && wsRow.roadmap.length > 0) {
      snapshot.roadmap = wsRow.roadmap;
    }
    if (wsRow.daily_routine && wsRow.daily_routine.date) {
      snapshot.dailyRoutine = wsRow.daily_routine;
    }
    if (wsRow.streak && typeof wsRow.streak.count === 'number') {
      snapshot.streak = wsRow.streak;
    }
    if (Array.isArray(wsRow.mastered_ids)) {
      snapshot.masteredIds = wsRow.mastered_ids;
    }
    if (Array.isArray(wsRow.coach_messages) && wsRow.coach_messages.length > 0) {
      snapshot.coachMessages = wsRow.coach_messages;
    }
  }

  return { hasCloudData, snapshot, signedUrls };
}

export async function upsertTradeToCloud(
  supabase: SupabaseClient,
  userId: string,
  trade: Trade
): Promise<void> {
  const { error } = await supabase
    .from('trades')
    .upsert(tradeToRow(userId, trade), { onConflict: 'user_id,id' });
  if (error) throw new Error(error.message);
}

export async function deleteTradeFromCloud(
  supabase: SupabaseClient,
  userId: string,
  tradeId: string
): Promise<void> {
  const { error } = await supabase
    .from('trades')
    .delete()
    .eq('user_id', userId)
    .eq('id', tradeId);
  if (error) throw new Error(error.message);
}

export async function syncChecklistToCloud(
  supabase: SupabaseClient,
  userId: string,
  checklist: ChecklistItem[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('checklist_items')
    .delete()
    .eq('user_id', userId);
  if (delErr) throw new Error(delErr.message);

  if (checklist.length === 0) return;
  const rows = checklist.map((item, idx) => ({
    id: item.id,
    user_id: userId,
    cat: item.cat,
    text: item.text,
    weight: item.weight,
    checked: item.checked,
    sort_order: idx,
  }));
  const { error: insErr } = await supabase.from('checklist_items').insert(rows);
  if (insErr) throw new Error(insErr.message);
}

export async function syncNotesToCloud(
  supabase: SupabaseClient,
  userId: string,
  notes: StudyNote[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('study_notes')
    .delete()
    .eq('user_id', userId);
  if (delErr) throw new Error(delErr.message);

  if (notes.length === 0) return;
  const rows = notes.map((n) => ({
    id: n.id,
    user_id: userId,
    title: n.title,
    tag: n.tag,
    date: n.date,
    body: n.body,
  }));
  const { error: insErr } = await supabase.from('study_notes').insert(rows);
  if (insErr) throw new Error(insErr.message);
}

export async function syncSymbolMapToCloud(
  supabase: SupabaseClient,
  userId: string,
  symbolMap: SymbolMapping[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('symbol_mappings')
    .delete()
    .eq('user_id', userId);
  if (delErr) throw new Error(delErr.message);

  if (symbolMap.length === 0) return;
  const rows = symbolMap.map((m, idx) => ({
    user_id: userId,
    tv: m.tv,
    mt5: m.mt5,
    sort_order: idx,
  }));
  const { error: insErr } = await supabase.from('symbol_mappings').insert(rows);
  if (insErr) throw new Error(insErr.message);
}

export async function syncWorkspaceStateToCloud(
  supabase: SupabaseClient,
  userId: string,
  state: Pick<
    WorkspaceSnapshot,
    'roadmap' | 'dailyRoutine' | 'streak' | 'masteredIds' | 'coachMessages'
  >
): Promise<void> {
  // Strip transient base64 image previews from coach messages before persisting to DB
  const cleanCoach = state.coachMessages.slice(-40).map((m) => ({
    role: m.role,
    text: m.text,
    ts: m.ts,
  }));

  const { error } = await supabase.from('workspace_state').upsert(
    {
      user_id: userId,
      roadmap: state.roadmap,
      daily_routine: state.dailyRoutine,
      streak: state.streak,
      mastered_ids: state.masteredIds,
      coach_messages: cleanCoach,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) throw new Error(error.message);
}

export async function pushEntireWorkspaceToCloud(
  supabase: SupabaseClient,
  userId: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  if (snapshot.trades.length > 0) {
    const rows = snapshot.trades.map((t) => tradeToRow(userId, t));
    const { error } = await supabase
      .from('trades')
      .upsert(rows, { onConflict: 'user_id,id' });
    if (error) throw new Error(error.message);
  }

  await Promise.all([
    syncChecklistToCloud(supabase, userId, snapshot.checklist),
    syncNotesToCloud(supabase, userId, snapshot.notes),
    syncSymbolMapToCloud(supabase, userId, snapshot.symbolMap),
    syncWorkspaceStateToCloud(supabase, userId, {
      roadmap: snapshot.roadmap,
      dailyRoutine: snapshot.dailyRoutine,
      streak: snapshot.streak,
      masteredIds: snapshot.masteredIds,
      coachMessages: snapshot.coachMessages,
    }),
  ]);
}
