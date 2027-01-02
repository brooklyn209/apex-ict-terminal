'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type {
  EmotionType,
  GradeType,
  KillzoneName,
  StrategyType,
  Trade,
  TradePrefill,
  TradeSide,
} from '@/types/terminal';

interface TradeModalProps {
  isOpen: boolean;
  editingTrade: Trade | null;
  prefill: TradePrefill | null;
  onClose: () => void;
  onSave: (trade: Trade, isEdit: boolean) => void;
  onUploadScreenshot?: (file: File) => Promise<string | null>;
  onToast: (msg: string, isError?: boolean) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  isOpen,
  editingTrade,
  prefill,
  onClose,
  onSave,
  onUploadScreenshot,
  onToast,
}) => {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('13:30');
  const [pair, setPair] = useState('XAUUSD');
  const [side, setSide] = useState<TradeSide>('Long');
  const [strategy, setStrategy] = useState<StrategyType>('ICT');
  const [killzone, setKillzone] = useState<KillzoneName>('NY AM');
  const [emotion, setEmotion] = useState<EmotionType>('Calm');
  const [grade, setGrade] = useState<GradeType>('A');
  const [entry, setEntry] = useState('');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [exit, setExit] = useState('');
  const [lots, setLots] = useState('0.50');
  const [risk, setRisk] = useState('100');
  const [pnl, setPnl] = useState('');
  const [conf, setConf] = useState('85');
  const [imgBefore, setImgBefore] = useState('');
  const [imgAfter, setImgAfter] = useState('');
  const [thesis, setThesis] = useState('');
  const [lesson, setLesson] = useState('');
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setValidationError('');
    const src = editingTrade ?? prefill ?? {};
    setDate(src.date || new Date().toISOString().slice(0, 10));
    setTime(src.time || '13:30');
    setPair(src.pair || 'XAUUSD');
    setSide(src.side || 'Long');
    setStrategy(src.strategy || 'ICT');
    setKillzone(src.killzone || 'NY AM');
    setEmotion((editingTrade?.emotion as EmotionType) || 'Calm');
    setGrade(src.grade || 'A');
    setEntry(src.entry !== undefined ? String(src.entry) : '');
    setSl(src.sl !== undefined ? String(src.sl) : '');
    setTp(src.tp !== undefined ? String(src.tp) : '');
    setExit(src.exit !== undefined ? String(src.exit) : '');
    setLots(src.lots !== undefined ? String(src.lots) : '0.50');
    setRisk(src.risk !== undefined ? String(src.risk) : '100');
    setPnl(editingTrade ? String(editingTrade.pnl) : '');
    setConf(src.conf !== undefined ? String(src.conf) : '85');
    setImgBefore(editingTrade?.imgBefore || '');
    setImgAfter(editingTrade?.imgAfter || '');
    setThesis(src.thesis || '');
    setLesson(editingTrade?.lesson || '');
    setNotes(editingTrade?.notes || '');
  }, [isOpen, editingTrade, prefill]);

  if (!isOpen) return null;

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Please upload a valid image file', true);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onToast('Screenshot must be 5 MB or smaller', true);
      return;
    }

    if (onUploadScreenshot) {
      const storageRef = await onUploadScreenshot(file);
      if (storageRef) {
        setter(storageRef);
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setter(reader.result);
        onToast('Screenshot attached locally');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPair = pair.trim().toUpperCase();
    const entryNum = Number(entry);
    const exitNum = Number(exit);
    const pnlNum = Number(pnl);
    const riskNum = Number(risk);

    if (!date || !cleanPair) {
      setValidationError('Date and symbol are required.');
      return;
    }
    if (!Number.isFinite(entryNum) || entry === '' || !Number.isFinite(exitNum) || exit === '') {
      setValidationError('Entry and exit prices are required.');
      return;
    }
    if (!Number.isFinite(pnlNum) || pnl === '') {
      setValidationError('P&L ($) is required.');
      return;
    }
    if (!Number.isFinite(riskNum) || riskNum <= 0) {
      setValidationError('Risk ($) must be greater than zero.');
      return;
    }

    const r = Number((pnlNum / riskNum).toFixed(2));
    const tradeObj: Trade = {
      id: editingTrade ? editingTrade.id : `t_${Date.now()}`,
      date,
      time,
      pair: cleanPair,
      side,
      strategy,
      killzone,
      emotion,
      grade,
      entry: entryNum,
      sl: Number(sl) || 0,
      tp: Number(tp) || 0,
      exit: exitNum,
      lots: Number(lots) || 0.1,
      risk: riskNum,
      pnl: pnlNum,
      r,
      conf: Math.min(100, Math.max(0, parseInt(conf, 10) || 0)),
      imgBefore: imgBefore.trim(),
      imgAfter: imgAfter.trim(),
      thesis: thesis.trim(),
      lesson: lesson.trim(),
      notes: notes.trim(),
    };

    onSave(tradeObj, Boolean(editingTrade));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-modal-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#334155] bg-[#111827] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1f2937] px-5 py-3.5">
          <h2 id="trade-modal-heading" className="text-base font-bold text-white">
            {editingTrade ? `Edit Trade — ${editingTrade.pair}` : 'Log Executed Trade'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-[#162032] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs"
        >
          {validationError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="f-date" className="mb-1 block text-slate-400">
                Date
              </label>
              <input
                id="f-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-time" className="mb-1 block text-slate-400">
                Time (UTC)
              </label>
              <input
                id="f-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-pair" className="mb-1 block text-slate-400">
                Symbol
              </label>
              <input
                id="f-pair"
                list="symbol-list"
                required
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
              <datalist id="symbol-list">
                <option value="XAUUSD" />
                <option value="US100" />
                <option value="EURUSD" />
                <option value="GBPUSD" />
                <option value="NAS100" />
                <option value="US30" />
              </datalist>
            </div>
            <div>
              <label htmlFor="f-side" className="mb-1 block text-slate-400">
                Direction
              </label>
              <select
                id="f-side"
                value={side}
                onChange={(e) => setSide(e.target.value as TradeSide)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="Long">Long</option>
                <option value="Short">Short</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="f-strategy" className="mb-1 block text-slate-400">
                Strategy
              </label>
              <select
                id="f-strategy"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as StrategyType)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="ICT">ICT</option>
                <option value="SMC">SMC</option>
                <option value="CRT">CRT</option>
                <option value="JeaFx Hybrid">JeaFx Hybrid</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-killzone" className="mb-1 block text-slate-400">
                Killzone
              </label>
              <select
                id="f-killzone"
                value={killzone}
                onChange={(e) => setKillzone(e.target.value as KillzoneName)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="London">London</option>
                <option value="NY AM">NY AM</option>
                <option value="NY PM">NY PM</option>
                <option value="Asian">Asian</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-emotion" className="mb-1 block text-slate-400">
                Emotion
              </label>
              <select
                id="f-emotion"
                value={emotion}
                onChange={(e) => setEmotion(e.target.value as EmotionType)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="Calm">Calm</option>
                <option value="Confident">Confident</option>
                <option value="Hesitant">Hesitant</option>
                <option value="FOMO">FOMO</option>
                <option value="Revenge">Revenge</option>
                <option value="Tilted">Tilted</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-grade" className="mb-1 block text-slate-400">
                Grade
              </label>
              <select
                id="f-grade"
                value={grade}
                onChange={(e) => setGrade(e.target.value as GradeType)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="A+">A+</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="f-entry" className="mb-1 block text-slate-400">
                Entry
              </label>
              <input
                id="f-entry"
                type="number"
                step="any"
                required
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-sl" className="mb-1 block text-slate-400">
                Stop Loss
              </label>
              <input
                id="f-sl"
                type="number"
                step="any"
                value={sl}
                onChange={(e) => setSl(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-tp" className="mb-1 block text-slate-400">
                Take Profit
              </label>
              <input
                id="f-tp"
                type="number"
                step="any"
                value={tp}
                onChange={(e) => setTp(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-exit" className="mb-1 block text-slate-400">
                Exit Price
              </label>
              <input
                id="f-exit"
                type="number"
                step="any"
                required
                value={exit}
                onChange={(e) => setExit(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="f-lots" className="mb-1 block text-slate-400">
                Lot Size
              </label>
              <input
                id="f-lots"
                type="number"
                step="0.01"
                value={lots}
                onChange={(e) => setLots(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-risk" className="mb-1 block text-slate-400">
                Risk ($)
              </label>
              <input
                id="f-risk"
                type="number"
                step="0.01"
                min="0.01"
                value={risk}
                onChange={(e) => setRisk(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-pnl" className="mb-1 block text-slate-400">
                P&amp;L ($)
              </label>
              <input
                id="f-pnl"
                type="number"
                step="0.01"
                required
                value={pnl}
                onChange={(e) => setPnl(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-conf" className="mb-1 block text-slate-400">
                Confluence %
              </label>
              <input
                id="f-conf"
                type="number"
                min="0"
                max="100"
                value={conf}
                onChange={(e) => setConf(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="f-img-before" className="mb-1 block text-slate-400">
                Before Chart Screenshot (URL or Upload)
              </label>
              <input
                id="f-img-before"
                type="text"
                value={imgBefore}
                onChange={(e) => setImgBefore(e.target.value)}
                placeholder="Paste URL or upload below..."
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-1.5 text-white focus:border-blue-500 focus:outline-none"
              />
              <input
                type="file"
                accept="image/*"
                aria-label="Upload before chart screenshot"
                onChange={(e) => handleFileUpload(e, setImgBefore)}
                className="mt-1.5 w-full text-[11px] text-slate-400"
              />
            </div>
            <div>
              <label htmlFor="f-img-after" className="mb-1 block text-slate-400">
                After Chart Screenshot (URL or Upload)
              </label>
              <input
                id="f-img-after"
                type="text"
                value={imgAfter}
                onChange={(e) => setImgAfter(e.target.value)}
                placeholder="Paste URL or upload below..."
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-1.5 text-white focus:border-blue-500 focus:outline-none"
              />
              <input
                type="file"
                accept="image/*"
                aria-label="Upload after chart screenshot"
                onChange={(e) => handleFileUpload(e, setImgAfter)}
                className="mt-1.5 w-full text-[11px] text-slate-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="f-thesis" className="mb-1 block text-slate-400">
                Pre-Trade Thesis
              </label>
              <textarea
                id="f-thesis"
                rows={2}
                value={thesis}
                onChange={(e) => setThesis(e.target.value)}
                placeholder="Why did you take this setup?"
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="f-lesson" className="mb-1 block text-slate-400">
                Lesson Learned
              </label>
              <textarea
                id="f-lesson"
                rows={2}
                value={lesson}
                onChange={(e) => setLesson(e.target.value)}
                placeholder="Key takeaway for next session..."
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="f-notes" className="mb-1 block text-slate-400">
              Execution Notes
            </label>
            <textarea
              id="f-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Management, partials, news reaction..."
              className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#1f2937] px-4 py-2 font-medium text-slate-300 transition hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-5 py-2 font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Save Trade
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
