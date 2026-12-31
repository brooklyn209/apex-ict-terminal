'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { calculateRiskMetrics, computeChecklistScore } from '@/lib/analytics';
import type {
  ChecklistCategory,
  ChecklistItem,
  TradePrefill,
  TradeSide,
} from '@/types/terminal';

interface ChecklistViewProps {
  checklist: ChecklistItem[];
  defaultAccountBalance?: number;
  defaultRiskPct?: number;
  onToggleItem: (id: string, checked: boolean) => void;
  onDeleteItem: (id: string) => void;
  onResetChecklist: () => void;
  onAddItem: (cat: ChecklistCategory, text: string, weight: number) => void;
  onSendToJournal: (prefill: TradePrefill) => void;
}

export const ChecklistView: React.FC<ChecklistViewProps> = ({
  checklist,
  defaultAccountBalance = 10000,
  defaultRiskPct = 1,
  onToggleItem,
  onDeleteItem,
  onResetChecklist,
  onAddItem,
  onSendToJournal,
}) => {
  const [newCat, setNewCat] = useState<ChecklistCategory>('HTF Bias');
  const [newText, setNewText] = useState('');
  const [newWeight, setNewWeight] = useState('10');

  // Position Size & R:R Calculator state
  const [pair, setPair] = useState('XAUUSD');
  const [side, setSide] = useState<TradeSide>('Long');
  const [balance, setBalance] = useState(String(defaultAccountBalance));
  const [riskPct, setRiskPct] = useState(String(defaultRiskPct));
  const [entry, setEntry] = useState('2650.00');
  const [sl, setSl] = useState('2645.00');
  const [tp, setTp] = useState('2665.00');

  useEffect(() => {
    setBalance(String(defaultAccountBalance));
  }, [defaultAccountBalance]);

  useEffect(() => {
    setRiskPct(String(defaultRiskPct));
  }, [defaultRiskPct]);

  const { scorePct, verdict } = useMemo(
    () => computeChecklistScore(checklist),
    [checklist]
  );

  const calc = useMemo(
    () =>
      calculateRiskMetrics({
        pair,
        side,
        balance: parseFloat(balance) || 0,
        riskPct: parseFloat(riskPct) || 0,
        entry: parseFloat(entry) || 0,
        sl: parseFloat(sl) || 0,
        tp: parseFloat(tp) || 0,
      }),
    [pair, side, balance, riskPct, entry, sl, tp]
  );

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) return;
    onAddItem(newCat, trimmed, Math.max(1, parseInt(newWeight, 10) || 10));
    setNewText('');
    setNewWeight('10');
  };

  const handleSendToJournal = () => {
    const entryNum = parseFloat(entry) || 0;
    const slNum = parseFloat(sl) || 0;
    const tpNum = parseFloat(tp) || 0;
    onSendToJournal({
      pair,
      side,
      entry: entryNum,
      sl: slNum,
      tp: tpNum,
      exit: tpNum,
      lots: Number(calc.lots.toFixed(2)) || 0.1,
      risk: Number(calc.riskUsd.toFixed(2)) || 100,
      conf: scorePct,
      grade: scorePct >= 85 ? 'A+' : scorePct >= 70 ? 'A' : 'B',
      thesis: `Checklist confluence score: ${scorePct}%. Planned entry at ${entryNum}, SL ${slNum}, TP ${tpNum}.`,
    });
  };

  const barColor =
    scorePct >= 85
      ? 'bg-emerald-500'
      : scorePct >= 70
      ? 'bg-amber-400'
      : 'bg-red-500';
  const verdictTone =
    scorePct >= 85
      ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15'
      : scorePct >= 70
      ? 'text-amber-300 border-amber-500/40 bg-amber-500/15'
      : 'text-red-300 border-red-500/35 bg-red-500/10';

  return (
    <section
      className="grid grid-cols-1 gap-5 xl:grid-cols-12"
      aria-label="Pre-Trade Checklist and Risk Engine"
    >
      {/* Left: Dynamic Weighted ICT/SMC/CRT Checklist */}
      <div className="space-y-4 xl:col-span-7">
        <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                ICT / SMC / CRT Execution Gatekeeper
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Requires ≥70% confluence for execution, ≥85% for A+ sizing
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-2xl font-bold tabular text-white">
                {scorePct}%
              </span>
              <span
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold ${verdictTone}`}
              >
                {verdict}
              </span>
            </div>
          </div>

          <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#0a0e17]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
              style={{ width: `${scorePct}%` }}
            />
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">
              Weighted rules persist automatically for your next session
            </span>
            <button
              type="button"
              onClick={onResetChecklist}
              className="font-medium text-blue-400 transition hover:text-blue-300"
            >
              Uncheck All
            </button>
          </div>
        </div>

        {/* Checklist Items */}
        <div className="space-y-2.5">
          {checklist.map((item) => (
            <div
              key={item.id}
              className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                item.checked
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-[#1f2937] bg-[#111827]'
              }`}
            >
              <label className="flex flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => onToggleItem(item.id, e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-[#1f2937] bg-[#0a0e17] accent-emerald-500"
                />
                <div className="text-xs leading-relaxed">
                  <span className="font-mono text-[11px] font-medium text-blue-300">
                    {item.cat}
                  </span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  <span
                    className={
                      item.checked ? 'font-medium text-slate-100' : 'text-slate-300'
                    }
                  >
                    {item.text}
                  </span>
                </div>
              </label>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="font-mono text-[11px] text-slate-500 tabular">
                  {item.weight}pt
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  aria-label={`Remove rule: ${item.text}`}
                  className="rounded p-1 text-slate-500 transition hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Custom Confluence Rule */}
        <form
          onSubmit={handleAddRule}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[#1f2937] bg-[#111827] p-3.5"
        >
          <select
            aria-label="Rule category"
            value={newCat}
            onChange={(e) => setNewCat(e.target.value as ChecklistCategory)}
            className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="HTF Bias">HTF Bias</option>
            <option value="Liquidity">Liquidity</option>
            <option value="Entry Trigger">Entry Trigger</option>
            <option value="Risk & Timing">Risk &amp; Timing</option>
          </select>
          <input
            type="text"
            required
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Add custom confluence rule (e.g. SMT Divergence confirmed)..."
            className="min-w-[200px] flex-1 rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <input
            type="number"
            aria-label="Rule weight points"
            min={5}
            max={30}
            value={newWeight}
            onChange={(e) => setNewWeight(e.target.value)}
            className="w-16 rounded-lg border border-[#1f2937] bg-[#0a0e17] px-2 py-2 text-center font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            Add Rule
          </button>
        </form>
      </div>

      {/* Right: Position Size & Risk Calculator */}
      <div className="space-y-4 xl:col-span-5">
        <div className="space-y-4 rounded-xl border border-[#1f2937] bg-[#111827] p-5">
          <div>
            <h2 className="text-sm font-bold text-white">
              Position Size &amp; R:R Calculator
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Instant risk calculation for XAUUSD, US100, EURUSD, and GBPUSD
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="rc-pair" className="mb-1 block text-slate-400">
                Instrument
              </label>
              <select
                id="rc-pair"
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="XAUUSD">XAUUSD (Gold)</option>
                <option value="US100">US100 (Nasdaq)</option>
                <option value="EURUSD">EURUSD</option>
                <option value="GBPUSD">GBPUSD</option>
                <option value="NAS100">NAS100</option>
              </select>
            </div>
            <div>
              <label htmlFor="rc-side" className="mb-1 block text-slate-400">
                Direction
              </label>
              <select
                id="rc-side"
                value={side}
                onChange={(e) => setSide(e.target.value as TradeSide)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="Long">Long (Buy)</option>
                <option value="Short">Short (Sell)</option>
              </select>
            </div>
            <div>
              <label htmlFor="rc-balance" className="mb-1 block text-slate-400">
                Account Balance ($)
              </label>
              <input
                id="rc-balance"
                type="number"
                step="100"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="rc-risk-pct" className="mb-1 block text-slate-400">
                Risk Per Trade (%)
              </label>
              <input
                id="rc-risk-pct"
                type="number"
                step="0.1"
                value={riskPct}
                onChange={(e) => setRiskPct(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="rc-entry" className="mb-1 block text-slate-400">
                Entry Price
              </label>
              <input
                id="rc-entry"
                type="number"
                step="any"
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="rc-sl" className="mb-1 block text-slate-400">
                Stop Loss
              </label>
              <input
                id="rc-sl"
                type="number"
                step="any"
                value={sl}
                onChange={(e) => setSl(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="rc-tp" className="mb-1 block text-slate-400">
                Target Take Profit
              </label>
              <input
                id="rc-tp"
                type="number"
                step="any"
                value={tp}
                onChange={(e) => setTp(e.target.value)}
                className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3 py-2 font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#1f2937] bg-[#0a0e17] p-4 font-mono tabular">
            <div>
              <p className="text-[11px] text-slate-500">Dollar Risk</p>
              <p className="mt-0.5 text-lg font-bold text-red-400">
                ${calc.riskUsd.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Recommended Lots</p>
              <p className="mt-0.5 text-lg font-bold text-emerald-400">
                {calc.lots.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Stop Distance</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-200">
                {calc.slDistance.toFixed(1)} {calc.slUnit}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Planned R:R</p>
              <p className="mt-0.5 text-sm font-semibold text-blue-400">
                1 : {calc.plannedRR.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">1:2 Target Price</p>
              <p className="mt-0.5 text-xs font-semibold text-emerald-300">
                {calc.tp2Price.toFixed(calc.decimals)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">1:3 Target Price</p>
              <p className="mt-0.5 text-xs font-semibold text-emerald-300">
                {calc.tp3Price.toFixed(calc.decimals)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSendToJournal}
            className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Send Setup to Trade Journal
          </button>
        </div>
      </div>
    </section>
  );
};
