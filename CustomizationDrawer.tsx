'use client';

import React, { useEffect, useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { CHART_TIMEFRAMES, CORE_SYMBOLS } from '@/types/market';
import {
  DEFAULT_TERMINAL_SETTINGS,
  type ChartOverlayColors,
  type ChartOverlayToggles,
  type ChartTimeframe,
  type CoreSymbol,
  type DisplayTimezone,
  type TerminalAccentId,
  type TerminalDensity,
  type TerminalSettings,
  type TerminalTab,
  type TerminalThemePreset,
} from '@/types/terminal';

export type CustomizeSection = 'appearance' | 'overlays' | 'desk';

interface CustomizationDrawerProps {
  isOpen: boolean;
  initialSection?: CustomizeSection;
  settings: TerminalSettings;
  onChange: (updater: (prev: TerminalSettings) => TerminalSettings) => void;
  onReset: () => void;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: TerminalThemePreset; label: string; bg: string; card: string }> = [
  { id: 'terminal', label: 'Terminal Dark', bg: '#0a0e17', card: '#111827' },
  { id: 'obsidian', label: 'Obsidian Pitch', bg: '#05070b', card: '#0c1018' },
  { id: 'midnight', label: 'Midnight Navy', bg: '#070d1f', card: '#0e1730' },
  { id: 'slate', label: 'Slate Charcoal', bg: '#11161f', card: '#19212e' },
];

const ACCENT_OPTIONS: Array<{ id: TerminalAccentId; label: string; hex: string }> = [
  { id: 'blue', label: 'Institutional Blue', hex: '#3b82f6' },
  { id: 'emerald', label: 'Desk Emerald', hex: '#10b981' },
  { id: 'amber', label: 'Gold Amber', hex: '#f59e0b' },
  { id: 'violet', label: 'Quant Violet', hex: '#8b5cf6' },
  { id: 'cyan', label: 'Terminal Cyan', hex: '#06b6d4' },
];

const OVERLAY_LIST: Array<{
  key: keyof ChartOverlayToggles;
  label: string;
  desc: string;
}> = [
  { key: 'fvg', label: 'Fair Value Gaps (FVGs)', desc: '3-candle displacement imbalances' },
  { key: 'orderBlocks', label: 'Order Blocks (OBs)', desc: 'Last opposing candle before BOS/CHoCH' },
  { key: 'structure', label: 'BOS / CHoCH', desc: 'Market structure break levels & labels' },
  { key: 'liquiditySweeps', label: 'Liquidity Sweeps', desc: 'BSL & SSL wick raids closing back inside' },
  { key: 'pdhPdl', label: 'Previous Day High / Low', desc: 'Prior completed day PDH & PDL levels' },
  { key: 'asianRange', label: 'Asian Range', desc: '19:00–00:00 NY session high & low' },
  { key: 'killzones', label: 'Killzone Shading', desc: 'London, NY AM & NY PM background shading' },
  { key: 'journalMarkers', label: 'Journal Markers', desc: 'Logged Long/Short trade arrows on chart' },
];

const COLOR_FIELDS: Array<{ key: keyof ChartOverlayColors; label: string }> = [
  { key: 'candleUp', label: 'Bullish Candle' },
  { key: 'candleDown', label: 'Bearish Candle' },
  { key: 'fvgBull', label: 'Bullish FVG' },
  { key: 'fvgBear', label: 'Bearish FVG' },
  { key: 'obBull', label: 'Bullish OB' },
  { key: 'obBear', label: 'Bearish OB' },
  { key: 'structureBull', label: 'Bullish BOS/CHoCH' },
  { key: 'structureBear', label: 'Bearish BOS/CHoCH' },
  { key: 'pdhPdl', label: 'PDH / PDL' },
  { key: 'asianRange', label: 'Asian Range' },
  { key: 'liquiditySweep', label: 'Liquidity Sweep' },
];

const TAB_CHOICES: Array<{ id: TerminalTab; label: string }> = [
  { id: 'journal', label: 'Trade Journal' },
  { id: 'dashboard', label: 'Dashboard & Calendar' },
  { id: 'chart', label: 'Chart & Execution' },
  { id: 'scanner', label: '4-Step Scanner' },
  { id: 'checklist', label: 'Pre-Trade Checklist' },
  { id: 'alerts', label: 'Alerts & News' },
  { id: 'study', label: 'Study Hub' },
  { id: 'coach', label: 'AI Trade Coach' },
];

export const CustomizationDrawer: React.FC<CustomizationDrawerProps> = ({
  isOpen,
  initialSection = 'overlays',
  settings,
  onChange,
  onReset,
  onClose,
}) => {
  const [section, setSection] = useState<CustomizeSection>(initialSection);

  useEffect(() => {
    if (isOpen) setSection(initialSection);
  }, [isOpen, initialSection]);

  if (!isOpen) return null;

  const toggleWatchlistSymbol = (sym: CoreSymbol) => {
    onChange((prev) => {
      const exists = prev.visibleWatchlistSymbols.includes(sym);
      if (exists && prev.visibleWatchlistSymbols.length <= 1) return prev;
      return {
        ...prev,
        visibleWatchlistSymbols: exists
          ? prev.visibleWatchlistSymbols.filter((s) => s !== sym)
          : [...prev.visibleWatchlistSymbols, sym],
      };
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Customize Terminal"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--term-border)] bg-[var(--term-card)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--term-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-white">Customize Terminal</h2>
              <p className="text-[11px] text-slate-400">
                Auto-drawn objects, colors, themes, and desk defaults
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[var(--term-elevated)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-[var(--term-border)] bg-[var(--term-bg)] p-2">
          {(
            [
              { id: 'overlays', label: 'Chart Objects' },
              { id: 'appearance', label: 'Appearance' },
              { id: 'desk', label: 'Desk Defaults' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                section === t.id
                  ? 'bg-blue-600/25 text-blue-300 border border-blue-500/45'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {section === 'overlays' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Auto-Drawn Chart Objects
                  </h3>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          overlays: {
                            fvg: true,
                            orderBlocks: true,
                            structure: true,
                            liquiditySweeps: true,
                            pdhPdl: true,
                            asianRange: true,
                            killzones: true,
                            journalMarkers: true,
                          },
                        }))
                      }
                      className="font-medium text-blue-400 hover:text-blue-300"
                    >
                      All On
                    </button>
                    <span className="text-slate-600">/</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          overlays: {
                            fvg: false,
                            orderBlocks: false,
                            structure: false,
                            liquiditySweeps: false,
                            pdhPdl: false,
                            asianRange: false,
                            killzones: false,
                            journalMarkers: false,
                          },
                        }))
                      }
                      className="font-medium text-slate-400 hover:text-slate-200"
                    >
                      All Off
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--term-border)] rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)]">
                  {OVERLAY_LIST.map((item) => {
                    const checked = settings.overlays[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-200">{item.label}</p>
                          <p className="text-[11px] text-slate-500">{item.desc}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={`Toggle ${item.label}`}
                          onClick={() =>
                            onChange((prev) => ({
                              ...prev,
                              overlays: {
                                ...prev.overlays,
                                [item.key]: !prev.overlays[item.key],
                              },
                            }))
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
                            checked
                              ? 'border-blue-500/60 bg-blue-600'
                              : 'border-[var(--term-border-strong)] bg-[var(--term-card)]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                              checked ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Detection Sensitivity & Rules */}
              <div className="space-y-3 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Indicator Engine Tuning
                </h3>

                <div className="space-y-3 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-3.5">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="swing-lookback" className="text-slate-300">
                        Swing Fractal Lookback
                      </label>
                      <span className="font-mono text-blue-300">
                        {settings.chartEngine.swingLookback} bars
                      </span>
                    </div>
                    <input
                      id="swing-lookback"
                      type="range"
                      min={2}
                      max={6}
                      value={settings.chartEngine.swingLookback}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          chartEngine: {
                            ...prev.chartEngine,
                            swingLookback: Number(e.target.value),
                          },
                        }))
                      }
                      className="mt-1.5 w-full accent-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="max-fvg"
                        className="block text-[11px] text-slate-400 mb-1"
                      >
                        Max Active FVGs
                      </label>
                      <input
                        id="max-fvg"
                        type="number"
                        min={1}
                        max={10}
                        value={settings.chartEngine.maxFvgZones}
                        onChange={(e) =>
                          onChange((prev) => ({
                            ...prev,
                            chartEngine: {
                              ...prev.chartEngine,
                              maxFvgZones: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                            },
                          }))
                        }
                        className="w-full rounded-md border border-[var(--term-border)] bg-[var(--term-card)] px-2.5 py-1.5 font-mono text-xs text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="max-ob"
                        className="block text-[11px] text-slate-400 mb-1"
                      >
                        Max Active OBs
                      </label>
                      <input
                        id="max-ob"
                        type="number"
                        min={1}
                        max={8}
                        value={settings.chartEngine.maxObZones}
                        onChange={(e) =>
                          onChange((prev) => ({
                            ...prev,
                            chartEngine: {
                              ...prev.chartEngine,
                              maxObZones: Math.max(1, Math.min(8, Number(e.target.value) || 1)),
                            },
                          }))
                        }
                        className="w-full rounded-md border border-[var(--term-border)] bg-[var(--term-card)] px-2.5 py-1.5 font-mono text-xs text-white"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer">
                    <span>Show Unmitigated FVGs &amp; OBs Only</span>
                    <input
                      type="checkbox"
                      checked={settings.chartEngine.unmitigatedOnly}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          chartEngine: {
                            ...prev.chartEngine,
                            unmitigatedOnly: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-blue-500"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer">
                    <span>Show Price Line Zone Labels</span>
                    <input
                      type="checkbox"
                      checked={settings.chartEngine.showZoneLabels}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          chartEngine: {
                            ...prev.chartEngine,
                            showZoneLabels: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-blue-500"
                    />
                  </label>
                </div>
              </div>

              {/* Custom Colors */}
              <div className="space-y-2.5 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Candle &amp; Object Colors
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {COLOR_FIELDS.map((field) => (
                    <label
                      key={field.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-2.5 py-2 text-[11px] text-slate-300"
                    >
                      <span className="truncate">{field.label}</span>
                      <input
                        type="color"
                        value={settings.overlayColors[field.key]}
                        onChange={(e) =>
                          onChange((prev) => ({
                            ...prev,
                            overlayColors: {
                              ...prev.overlayColors,
                              [field.key]: e.target.value,
                            },
                          }))
                        }
                        className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {section === 'appearance' && (
            <>
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Terminal Theme Preset
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {THEME_OPTIONS.map((t) => {
                    const active = settings.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({ ...prev, theme: t.id }))
                        }
                        className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-left text-xs font-medium transition ${
                          active
                            ? 'border-blue-500/60 bg-blue-500/10 text-white'
                            : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-300 hover:border-[var(--term-border-strong)]'
                        }`}
                      >
                        <span
                          className="h-5 w-5 shrink-0 rounded border border-slate-600"
                          style={{
                            background: `linear-gradient(135deg, ${t.bg} 50%, ${t.card} 50%)`,
                          }}
                        />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Accent Color
                </h3>
                <div className="grid grid-cols-1 gap-1.5">
                  {ACCENT_OPTIONS.map((acc) => {
                    const active = settings.accent === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({ ...prev, accent: acc.id }))
                        }
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition ${
                          active
                            ? 'border-blue-500/60 bg-blue-500/10 text-white'
                            : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className="h-3.5 w-3.5 rounded-full"
                            style={{ backgroundColor: acc.hex }}
                          />
                          <span>{acc.label}</span>
                        </span>
                        {active && (
                          <span className="font-mono text-[10px] text-blue-300">Active</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Layout Density
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {(['compact', 'standard', 'comfortable'] as TerminalDensity[]).map(
                    (d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({ ...prev, density: d }))
                        }
                        className={`rounded-lg border px-2.5 py-2 text-xs font-medium capitalize transition ${
                          settings.density === d
                            ? 'border-blue-500/60 bg-blue-500/15 text-blue-200'
                            : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {d}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="space-y-3 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Personal Desk Branding
                </h3>
                <div>
                  <label htmlFor="brand-name-input" className="block text-[11px] text-slate-400 mb-1">
                    Terminal Title
                  </label>
                  <input
                    id="brand-name-input"
                    type="text"
                    maxLength={28}
                    value={settings.brandName}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        brandName: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 text-xs text-white focus:border-blue-500/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="brand-sub-input" className="block text-[11px] text-slate-400 mb-1">
                    Desk Subtitle
                  </label>
                  <input
                    id="brand-sub-input"
                    type="text"
                    maxLength={40}
                    value={settings.brandSubtitle}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        brandSubtitle: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 text-xs text-white focus:border-blue-500/60 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {section === 'desk' && (
            <>
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Startup &amp; Chart Defaults
                </h3>

                <div>
                  <label htmlFor="default-tab-select" className="block text-[11px] text-slate-400 mb-1">
                    Default Landing Workspace
                  </label>
                  <select
                    id="default-tab-select"
                    value={settings.defaultTab}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        defaultTab: e.target.value as TerminalTab,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 text-xs text-white"
                  >
                    {TAB_CHOICES.map((tab) => (
                      <option key={tab.id} value={tab.id}>
                        {tab.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="default-sym-select" className="block text-[11px] text-slate-400 mb-1">
                      Default Symbol
                    </label>
                    <select
                      id="default-sym-select"
                      value={settings.defaultSymbol}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          defaultSymbol: e.target.value as CoreSymbol,
                        }))
                      }
                      className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-white"
                    >
                      {CORE_SYMBOLS.map((sym) => (
                        <option key={sym} value={sym}>
                          {sym}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="default-tf-select" className="block text-[11px] text-slate-400 mb-1">
                      Default Timeframe
                    </label>
                    <select
                      id="default-tf-select"
                      value={settings.defaultTimeframe}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          defaultTimeframe: e.target.value as ChartTimeframe,
                        }))
                      }
                      className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-white"
                    >
                      {CHART_TIMEFRAMES.map((frame) => (
                        <option key={frame} value={frame}>
                          {frame}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="display-tz-select" className="block text-[11px] text-slate-400 mb-1">
                    Primary Display Timezone
                  </label>
                  <select
                    id="display-tz-select"
                    value={settings.displayTimezone}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        displayTimezone: e.target.value as DisplayTimezone,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 text-xs text-white"
                  >
                    <option value="Africa/Harare">Africa/Harare (CAT · UTC+2)</option>
                    <option value="America/New_York">America/New_York (EST/EDT)</option>
                    <option value="Europe/London">Europe/London (GMT/BST)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Risk Calculator Defaults
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="default-bal-input" className="block text-[11px] text-slate-400 mb-1">
                      Account Balance ($)
                    </label>
                    <input
                      id="default-bal-input"
                      type="number"
                      min={100}
                      step={500}
                      value={settings.defaultAccountBalance}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          defaultAccountBalance: Math.max(
                            100,
                            Number(e.target.value) || DEFAULT_TERMINAL_SETTINGS.defaultAccountBalance
                          ),
                        }))
                      }
                      className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="default-risk-input" className="block text-[11px] text-slate-400 mb-1">
                      Default Risk (%)
                    </label>
                    <input
                      id="default-risk-input"
                      type="number"
                      min={0.1}
                      max={10}
                      step={0.25}
                      value={settings.defaultRiskPct}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          defaultRiskPct: Math.max(
                            0.1,
                            Math.min(10, Number(e.target.value) || 1)
                          ),
                        }))
                      }
                      className="w-full rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[var(--term-border)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Visible Watchlist Instruments
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {CORE_SYMBOLS.map((sym) => {
                    const active = settings.visibleWatchlistSymbols.includes(sym);
                    return (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => toggleWatchlistSymbol(sym)}
                        className={`rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition ${
                          active
                            ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                            : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-500'
                        }`}
                      >
                        {sym} {active ? '· Shown' : '· Hidden'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--term-border)] bg-[var(--term-bg)] px-5 py-3">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
};
