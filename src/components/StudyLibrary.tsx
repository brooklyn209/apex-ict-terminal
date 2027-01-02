'use client';
import React, { useEffect, useState } from 'react';

type Item =
  | { id: string; kind: 'shot'; title: string; note: string; image: string }
  | { id: string; kind: 'pdf'; title: string; pages: string[] };
type Video = { channel: string; title: string; url: string };

// Stored in this browser only (IndexedDB)
function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('apex-library', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('items', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('items', mode);
      const req = run(tx.objectStore('items'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => reject(tx.error);
    };
  });
}

async function shrink(file: File) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = bmp.width * k;
  c.height = bmp.height * k;
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

function pickExcerpts(items: Item[], query: string) {
  const words = [...new Set(query.toLowerCase().match(/[a-z]{3,}/g) ?? [])];
  const pages = items.flatMap((i) => i.kind === 'pdf' ? i.pages.map((text, n) => {
    const low = text.toLowerCase();
    return { text: `[${i.title}, page ${n + 1}] ${text}`, score: words.filter((w) => low.includes(w)).length };
  }) : []);
  return pages.sort((a, b) => b.score - a.score).slice(0, 20).map((p) => p.text).join('\n').slice(0, 60000);
}

const box = 'rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3';
const field = 'w-full rounded-lg border border-slate-800 bg-slate-950 p-2 text-sm';
const btn = 'rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50';

export function StudyLibrary() {
  const [items, setItems] = useState<Item[]>([]);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [videos, setVideos] = useState<Video[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => db<Item[]>('readonly', (s) => s.getAll()).then(setItems).catch(() => setStatus('Could not open browser storage.'));
  useEffect(() => { load(); }, []);

  async function add(file: File | undefined) {
    if (!file) return;
    setStatus('Saving…');
    try {
      const base = { id: crypto.randomUUID(), title: title.trim() || file.name };
      let item: Item;
      if (file.type === 'application/pdf') {
        const { extractText, getDocumentProxy } = await import('unpdf');
        const { text } = await extractText(await getDocumentProxy(new Uint8Array(await file.arrayBuffer())), { mergePages: false });
        if (!text.join('').trim()) throw new Error('This PDF has no readable text (it looks scanned).');
        item = { ...base, kind: 'pdf', pages: text };
      } else {
        item = { ...base, kind: 'shot', note, image: await shrink(file) };
      }
      await db('readwrite', (s) => s.put(item));
      setTitle(''); setNote(''); setStatus('Saved.');
      load();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not save that file.');
    }
  }

  async function ask() {
    setBusy(true); setAnswer(''); setVideos([]);
    const shots = items.flatMap((i) => (i.kind === 'shot' ? [i] : []));
    const chosen = shots.filter((s) => picked.includes(s.id));
    const notes = [...chosen, ...shots.filter((s) => !picked.includes(s.id))]
      .map((s) => `${picked.includes(s.id) ? '(attached) ' : ''}${s.title}: ${s.note}`).join('\n');
    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, notes, excerpts: pickExcerpts(items, `${question} ${chosen.map((s) => `${s.title} ${s.note}`).join(' ')}`), images: chosen.map((s) => s.image.split(',')[1]) }),
      });
      const data = await res.json();
      setAnswer(data.answer ?? data.error);
      setVideos(data.videos ?? []);
    } catch {
      setAnswer('Could not reach the server.');
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className={box}>
        <h3 className="font-bold">Add a screenshot or PDF</h3>
        <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />
        <textarea className={field} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Short note for a screenshot" />
        <input type="file" accept="image/*,application/pdf" onChange={(e) => { add(e.target.files?.[0]); e.target.value = ''; }} />
        <p className="text-xs text-slate-400">{status || 'Write the note first, then choose the file. Saved on this device only.'}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((i) => (
          <div key={i.id} className={box}>
            {i.kind === 'shot' && <img src={i.image} alt={i.title} className="w-full rounded" />}
            <p className="font-semibold text-sm">{i.kind === 'pdf' ? `PDF: ${i.title} (${i.pages.length} pages)` : i.title}</p>
            {i.kind === 'shot' && <p className="text-xs text-slate-400">{i.note}</p>}
            <div className="flex justify-between text-xs">
              {i.kind === 'shot' ? (
                <label><input type="checkbox" checked={picked.includes(i.id)} disabled={!picked.includes(i.id) && picked.length >= 3}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((p) => p !== i.id))} /> Ask about this</label>
              ) : <span />}
              <button className="text-red-400" onClick={async () => { await db('readwrite', (s) => s.delete(i.id)); setPicked(picked.filter((p) => p !== i.id)); load(); }}>Delete</button>
            </div>
          </div>
        ))}
      </div>

      <div className={box}>
        <h3 className="font-bold">Ask your library</h3>
        <textarea className={field} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. What in my PDFs relates to the ticked screenshot?" />
        <button className={btn} disabled={busy || !question.trim()} onClick={ask}>{busy ? 'Thinking…' : 'Ask'}</button>
        <p className="whitespace-pre-wrap text-sm">{answer}</p>
        {videos.map((v) => (
          <a key={v.url} href={v.url} target="_blank" rel="noreferrer" className="block text-sm text-blue-400">{v.channel}: {v.title}</a>
        ))}
      </div>
    </div>
  );
}
