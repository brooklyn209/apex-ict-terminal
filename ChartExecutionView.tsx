'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  AlertCircle,
  Clock,
  Layers,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Rewind,
  SlidersHorizontal,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { fmtMoney, fmtR } from '@/lib/analytics';
import { computeChartIndicators } from '@/lib/indicators/ictEngine';
import {
  buildKillzoneShadingData,
  formatHarareTimestamp,
  type KillzoneStatusSnapshot,
} from '@/lib/killzones';
import {
  CHART_TIMEFRAMES,
  CORE_SYMBOLS,
  SYMBOL_META,
  type Candle,
  type CandlesResponse,
  type DataFreshnessStatus,
  type WatchlistQuote,
  type WatchlistResponse,
} from '@/types/market';
import type {
  ChartOverlayToggles,
  ChartTimeframe,
  CoreSymbol,
  TerminalSettings,
  Trade,
  TradePrefill,
} from '@/types/terminal';

interface ChartExecutionViewProps {
  trades: Trade[];
  killzoneStatus: KillzoneStatusSnapshot;
  settings: TerminalSettings;
  externalSymbol?: CoreSymbol | null;
  onConsumeExternalSymbol?: () => void;
  onUpdateOverlays: (updater: (prev: ChartOverlayToggles) => ChartOverlayToggles) => void;
  onOpenCustomize: (section?: 'appearance' | 'overlays' | 'desk') => void;
  onReviewTrade: (trade: Trade) => void;
  onLogReplayTrade?: (prefill: TradePrefill) => void;
}

const STATUS_META: Record<
  DataFreshnessStatus,
  { label: string; textClass: string; borderClass: string }
> = {
  live: {
    label: 'LIVE',
    textClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/40 bg-emerald-500/10',
  },
  proxy: {
    label: 'QQQ PROXY',
    textClass: 'text-blue-300',
    borderClass: 'border-blue-500/40 bg-blue-500/10',
  },
  delayed: {
    label: 'DELAYED',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40 bg-amber-500/10',
  },
  rate_limited: {
    label: 'RATE LIMIT',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40 bg-amber-500/10',
  },
  unavailable: {
    label: 'UNAVAILABLE',
    textClass: 'text-slate-400',
    borderClass: 'border-[#334155] bg-[#0a0e17]',
  },
};

const OVERLAY_TOGGLE_ITEMS: Array<{
  key: keyof ChartOverlayToggles;
  label: string;
  desc: string;
}> = [
  { key: 'fvg', label: 'FVGs', desc: 'Fair Value Gaps' },
  { key: 'orderBlocks', label: 'Order Blocks', desc: 'Institutional OBs' },
  { key: 'structure', label: 'BOS / CHoCH', desc: 'Market Structure Breaks' },
  { key: 'liquiditySweeps', label: 'Sweeps', desc: 'BSL & SSL Wick Raids' },
  { key: 'pdhPdl', label: 'PDH / PDL', desc: 'Previous Day High & Low' },
  { key: 'asianRange', label: 'Asian Range', desc: '19:00–00:00 NY Range' },
  { key: 'killzones', label: 'Killzones', desc: 'London & NY Shading' },
  { key: 'journalMarkers', label: 'Journal', desc: 'Logged Trade Markers' },
];

function formatPrice(val: number | null | undefined, symbol: CoreSymbol): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '--';
  return val.toFixed(SYMBOL_META[symbol].decimals);
}

function providerLabel(provider: CandlesResponse['provider']): string {
  if (provider === 'capital_demo') return 'Capital.com Demo';
  if (provider === 'twelvedata') return 'Twelve Data';
  return 'No Feed Connected';
}

function themeBgHex(theme: TerminalSettings['theme']): string {
  if (theme === 'obsidian') return '#05070b';
  if (theme === 'midnight') return '#070d1f';
  if (theme === 'slate') return '#11161f';
  return '#0a0e17';
}

export const ChartExecutionView: React.FC<ChartExecutionViewProps> = ({
  trades,
  killzoneStatus,
  settings,
  externalSymbol,
  onConsumeExternalSymbol,
  onUpdateOverlays,
  onOpenCustomize,
  onReviewTrade,
  onLogReplayTrade,
}) => {
  const [symbol, setSymbol] = useState<CoreSymbol>(settings.defaultSymbol);
  const [tf, setTf] = useState<ChartTimeframe>(settings.defaultTimeframe);
  const [objectsBarOpen, setObjectsBarOpen] = useState(true);

  const [candleData, setCandleData] = useState<CandlesResponse | null>(null);
  const [loadingCandles, setLoadingCandles] = useState(true);
  const [watchlist, setWatchlist] = useState<WatchlistResponse | null>(null);
  const [loadingWatchlist, setLoadingWatchlist] = useState(true);
  const [hoveredBar, setHoveredBar] = useState<Candle | null>(null);

  // Phase 5: Bar Replay backtester state (strictly on real historical candles)
  const [replayMode, setReplayMode] = useState(false);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 4>(1);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const kzSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const candlesByTimeRef = useRef<Map<number, Candle>>(new Map());

  // Sync external symbol jump (e.g. clicking "Inspect on Chart" from 4-Step Scanner)
  useEffect(() => {
    if (externalSymbol) {
      setSymbol(externalSymbol);
      onConsumeExternalSymbol?.();
    }
  }, [externalSymbol, onConsumeExternalSymbol]);

  const fetchCandles = useCallback(
    async (targetSymbol: CoreSymbol, targetTf: ChartTimeframe) => {
      setLoadingCandles(true);
      try {
        const res = await fetch(
          `/api/market/candles?symbol=${encodeURIComponent(
            targetSymbol
          )}&timeframe=${encodeURIComponent(targetTf)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as CandlesResponse;
        setCandleData(json);
      } catch {
        setCandleData({
          symbol: targetSymbol,
          timeframe: targetTf,
          provider: 'none',
          providerSymbol: null,
          status: 'unavailable',
          cached: false,
          fetchedAt: new Date().toISOString(),
          cacheExpiresAt: null,
          candles: [],
          notice: 'Could not reach /api/market/candles right now.',
        });
      } finally {
        setLoadingCandles(false);
      }
    },
    []
  );

  const fetchWatchlist = useCallback(async () => {
    setLoadingWatchlist(true);
    try {
      const res = await fetch('/api/market/watchlist', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as WatchlistResponse;
      setWatchlist(json);
    } catch {
      // Keep last known watchlist
    } finally {
      setLoadingWatchlist(false);
    }
  }, []);

  useEffect(() => {
    setReplayPlaying(false);
    setReplayMode(false);
    void fetchCandles(symbol, tf);
  }, [symbol, tf, fetchCandles]);

  useEffect(() => {
    void fetchWatchlist();
    const timer = window.setInterval(() => {
      void fetchWatchlist();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [fetchWatchlist]);

  // All real candles & replay-sliced candles (zero look-ahead bias during Bar Replay)
  const allCandles = useMemo(() => candleData?.candles ?? [], [candleData]);
  const visibleCandles = useMemo(() => {
    if (!replayMode || allCandles.length === 0) return allCandles;
    const clamped = Math.max(5, Math.min(allCandles.length, replayIndex));
    return allCandles.slice(0, clamped);
  }, [allCandles, replayMode, replayIndex]);

  // Replay playback timer
  useEffect(() => {
    if (!replayMode || !replayPlaying || allCandles.length === 0) return;
    const delayMs = replaySpeed === 4 ? 250 : replaySpeed === 2 ? 550 : 1100;
    const id = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= allCandles.length) {
          setReplayPlaying(false);
          return allCandles.length;
        }
        return prev + 1;
      });
    }, delayMs);
    return () => window.clearInterval(id);
  }, [replayMode, replayPlaying, replaySpeed, allCandles.length]);

  const handleToggleReplayMode = () => {
    if (replayMode) {
      setReplayPlaying(false);
      setReplayMode(false);
      return;
    }
    setReplayMode(true);
    setReplayPlaying(false);
    if (allCandles.length > 0) {
      setReplayIndex(Math.max(5, Math.floor(allCandles.length * 0.65)));
    } else {
      setReplayIndex(0);
    }
  };

  // Compute deterministic ICT/SMC/CRT auto-drawn objects strictly from visibleCandles
  const indicators = useMemo(
    () => computeChartIndicators(visibleCandles, settings.chartEngine),
    [visibleCandles, settings.chartEngine]
  );

  // Mount Lightweight Charts instance once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: themeBgHex(settings.theme) },
        textColor: '#94a3b8',
        fontFamily: 'var(--font-jetbrains-mono), monospace',
      },
      grid: {
        vertLines: { color: '#131b2b' },
        horzLines: { color: '#131b2b' },
      },
      localization: {
        timeFormatter: (t: Time) =>
          typeof t === 'number' ? formatHarareTimestamp(t) : String(t),
      },
      rightPriceScale: { borderColor: '#1f2937' },
      timeScale: {
        borderColor: '#1f2937',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const kzSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: 'killzone',
      priceLineVisible: false,
      lastValueVisible: false,
      base: 0,
    });
    chart.priceScale('killzone').applyOptions({
      visible: false,
      scaleMargins: { top: 0, bottom: 0 },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: settings.overlayColors.candleUp,
      downColor: settings.overlayColors.candleDown,
      borderVisible: false,
      wickUpColor: settings.overlayColors.candleUp,
      wickDownColor: settings.overlayColors.candleDown,
    });

    const markersPlugin = createSeriesMarkers(candleSeries, []);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoveredBar(null);
        return;
      }
      const match = candlesByTimeRef.current.get(param.time);
      setHoveredBar(match ?? null);
    });

    chartRef.current = chart;
    kzSeriesRef.current = kzSeries;
    candleSeriesRef.current = candleSeries;
    markersPluginRef.current = markersPlugin;

    const observer = new ResizeObserver(() => {
      if (container && chartRef.current) {
        chartRef.current.applyOptions({
          width: container.clientWidth,
          height: container.clientHeight,
        });
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      kzSeriesRef.current = null;
      candleSeriesRef.current = null;
      markersPluginRef.current = null;
      priceLinesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update chart background & candle colors reactively when user customizes theme/colors
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: themeBgHex(settings.theme) },
        },
      });
    }
    if (candleSeriesRef.current) {
      candleSeriesRef.current.applyOptions({
        upColor: settings.overlayColors.candleUp,
        downColor: settings.overlayColors.candleDown,
        wickUpColor: settings.overlayColors.candleUp,
        wickDownColor: settings.overlayColors.candleDown,
      });
    }
  }, [settings.theme, settings.overlayColors.candleUp, settings.overlayColors.candleDown]);

  const symbolTrades = useMemo(() => {
    const matchSet =
      symbol === 'US100' ? new Set(['US100', 'NAS100']) : new Set([symbol]);
    return trades.filter((t) => matchSet.has(t.pair.toUpperCase()));
  }, [trades, symbol]);

  // Render candles + ALL toggleable auto-drawn objects onto Lightweight Charts
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const kzSeries = kzSeriesRef.current;
    const markersPlugin = markersPluginRef.current;
    const chart = chartRef.current;
    if (!candleSeries || !kzSeries || !markersPlugin || !chart) return;

    // Clear previous auto-drawn price lines cleanly
    for (const line of priceLinesRef.current) {
      try {
        candleSeries.removePriceLine(line);
      } catch {
        // Ignore already removed
      }
    }
    priceLinesRef.current = [];

    const lookup = new Map<number, Candle>();
    for (const c of visibleCandles) lookup.set(c.time, c);
    candlesByTimeRef.current = lookup;

    candleSeries.applyOptions({
      priceFormat: {
        type: 'price',
        precision: SYMBOL_META[symbol].decimals,
        minMove: Number((1 / Math.pow(10, SYMBOL_META[symbol].decimals)).toFixed(6)),
      },
    });

    candleSeries.setData(
      visibleCandles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    const { overlays, overlayColors, chartEngine } = settings;

    // 1. Killzone Shading (intraday timeframes)
    const isIntraday = tf === '1m' || tf === '5m' || tf === '15m' || tf === '1H';
    if (overlays.killzones && isIntraday && visibleCandles.length > 0) {
      const shade = buildKillzoneShadingData(visibleCandles);
      kzSeries.setData(
        shade.map((pt) => ({
          time: pt.time as UTCTimestamp,
          value: pt.value,
          color: pt.color,
        }))
      );
    } else {
      kzSeries.setData([]);
    }

    const addLine = (
      price: number,
      color: string,
      title: string,
      lineStyle: LineStyle,
      lineWidth: 1 | 2 = 1
    ) => {
      const pl = candleSeries.createPriceLine({
        price,
        color,
        lineWidth,
        lineStyle,
        axisLabelVisible: chartEngine.showZoneLabels,
        title: chartEngine.showZoneLabels ? title : '',
      });
      priceLinesRef.current.push(pl);
    };

    const allMarkers: SeriesMarker<Time>[] = [];

    if (visibleCandles.length > 0) {
      // 2. Auto-drawn Fair Value Gaps (FVGs)
      if (overlays.fvg) {
        indicators.fvgs.forEach((fvg, idx) => {
          const color =
            fvg.direction === 'bullish' ? overlayColors.fvgBull : overlayColors.fvgBear;
          const tag = fvg.direction === 'bullish' ? '+FVG' : '-FVG';
          addLine(fvg.top, color, `${tag} ${idx + 1} Hi`, LineStyle.Dotted, 1);
          addLine(fvg.bottom, color, `${tag} ${idx + 1} Lo`, LineStyle.Dotted, 1);
        });
      }

      // 3. Auto-drawn Order Blocks (OBs)
      if (overlays.orderBlocks) {
        indicators.orderBlocks.forEach((ob, idx) => {
          const color =
            ob.direction === 'bullish' ? overlayColors.obBull : overlayColors.obBear;
          const tag = ob.direction === 'bullish' ? '+OB' : '-OB';
          addLine(ob.top, color, `${tag} ${idx + 1} Top`, LineStyle.Dashed, 1);
          addLine(ob.bottom, color, `${tag} ${idx + 1} Bot`, LineStyle.Dashed, 1);
        });
      }

      // 4. Auto-drawn BOS / CHoCH markers + latest structure break line
      if (overlays.structure) {
        indicators.structureBreaks.forEach((sb) => {
          const color =
            sb.direction === 'bullish'
              ? overlayColors.structureBull
              : overlayColors.structureBear;
          allMarkers.push({
            time: sb.breakTime as UTCTimestamp,
            position: sb.direction === 'bullish' ? 'aboveBar' : 'belowBar',
            color,
            shape: 'circle',
            text: `${sb.kind}`,
          });
        });
        const latestBreak = indicators.structureBreaks[indicators.structureBreaks.length - 1];
        if (latestBreak) {
          addLine(
            latestBreak.level,
            latestBreak.direction === 'bullish'
              ? overlayColors.structureBull
              : overlayColors.structureBear,
            `${latestBreak.kind} (${latestBreak.direction === 'bullish' ? 'Bull' : 'Bear'})`,
            LineStyle.Solid,
            1
          );
        }
      }

      // 5. Auto-drawn Liquidity Sweeps (BSL / SSL raids)
      if (overlays.liquiditySweeps) {
        indicators.liquiditySweeps.forEach((sw) => {
          allMarkers.push({
            time: sw.time as UTCTimestamp,
            position: sw.side === 'BSL' ? 'aboveBar' : 'belowBar',
            color: overlayColors.liquiditySweep,
            shape: sw.side === 'BSL' ? 'arrowDown' : 'arrowUp',
            text: `${sw.side} Sweep`,
          });
        });
      }

      // 6. Auto-drawn Previous Day High / Low (PDH / PDL)
      if (overlays.pdhPdl && indicators.previousDay) {
        addLine(indicators.previousDay.pdh, overlayColors.pdhPdl, 'PDH', LineStyle.Solid, 2);
        addLine(indicators.previousDay.pdl, overlayColors.pdhPdl, 'PDL', LineStyle.Solid, 2);
      }

      // 7. Auto-drawn Asian Range High / Low
      if (overlays.asianRange && indicators.asianRange) {
        addLine(
          indicators.asianRange.high,
          overlayColors.asianRange,
          'Asian Hi',
          LineStyle.LargeDashed,
          1
        );
        addLine(
          indicators.asianRange.low,
          overlayColors.asianRange,
          'Asian Lo',
          LineStyle.LargeDashed,
          1
        );
      }

      // 8. Journal Trade Markers
      if (overlays.journalMarkers && symbolTrades.length > 0) {
        const minTime = visibleCandles[0].time;
        const maxTime = visibleCandles[visibleCandles.length - 1].time;
        for (const t of symbolTrades) {
          const ms = Date.parse(`${t.date}T${t.time || '12:00'}:00Z`);
          if (!Number.isFinite(ms)) continue;
          const sec = Math.floor(ms / 1000);
          if (sec < minTime || sec > maxTime) continue;

          let nearest = visibleCandles[0];
          let bestDiff = Math.abs(visibleCandles[0].time - sec);
          for (const c of visibleCandles) {
            const d = Math.abs(c.time - sec);
            if (d < bestDiff) {
              bestDiff = d;
              nearest = c;
            }
          }
          allMarkers.push({
            time: nearest.time as UTCTimestamp,
            position: t.side === 'Long' ? 'belowBar' : 'aboveBar',
            color: t.side === 'Long' ? '#10b981' : '#ef4444',
            shape: t.side === 'Long' ? 'arrowUp' : 'arrowDown',
            text: `${t.side} ${fmtR(t.r)}`,
          });
        }
      }
    }

    allMarkers.sort((a, b) => Number(a.time) - Number(b.time));
    markersPlugin.setMarkers(allMarkers);

    if (visibleCandles.length > 0 && !replayMode) {
      chart.timeScale().fitContent();
    }
  }, [visibleCandles, indicators, symbol, tf, settings, symbolTrades, replayMode]);

  const activeBar = hoveredBar ?? visibleCandles[visibleCandles.length - 1] ?? null;
  const currentStatus: DataFreshnessStatus = candleData?.status ?? 'unavailable';
  const statusStyle = STATUS_META[currentStatus];

  const watchlistQuotes: WatchlistQuote[] = useMemo(() => {
    const visibleSet = new Set(settings.visibleWatchlistSymbols);
    const source: WatchlistQuote[] =
      watchlist?.quotes && watchlist.quotes.length > 0
        ? watchlist.quotes
        : CORE_SYMBOLS.map((sym) => ({
            symbol: sym,
            name: SYMBOL_META[sym].name,
            provider: 'none',
            providerSymbol: null,
            status: 'unavailable',
            price: null,
            bid: null,
            ask: null,
            spread: null,
            spreadUnit: null,
            dailyChange: null,
            dailyChangePct: null,
            dayHigh: null,
            dayLow: null,
            updatedAt: null,
            notice: null,
          }));
    const filtered = source.filter((q) => visibleSet.has(q.symbol));
    return filtered.length > 0 ? filtered : source;
  }, [watchlist, settings.visibleWatchlistSymbols]);

  const activeOverlayCount = useMemo(
    () => Object.values(settings.overlays).filter(Boolean).length,
    [settings.overlays]
  );

  const handleToggleSingleOverlay = (key: keyof ChartOverlayToggles) => {
    onUpdateOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSetAllOverlays = (value: boolean) => {
    onUpdateOverlays(() => ({
      fvg: value,
      orderBlocks: value,
      structure: value,
      liquiditySweeps: value,
      pdhPdl: value,
      asianRange: value,
      killzones: value,
      journalMarkers: value,
    }));
  };

  const handleRefreshAll = () => {
    void fetchCandles(symbol, tf);
    void fetchWatchlist();
  };

  const handleLogFromReplay = () => {
    if (!onLogReplayTrade || visibleCandles.length === 0) return;
    const bar = visibleCandles[visibleCandles.length - 1];
    const dt = new Date(bar.time * 1000).toISOString();
    onLogReplayTrade({
      date: dt.slice(0, 10),
      time: dt.slice(11, 16),
      pair: symbol,
      entry: bar.close,
      thesis: `Bar Replay (${tf}) entry at ${formatPrice(bar.close, symbol)}`,
    });
  };

  const londonWindow = killzoneStatus.windows.find((w) => w.id === 'london');
  const nyAmWindow = killzoneStatus.windows.find((w) => w.id === 'ny_am');
  const nyPmWindow = killzoneStatus.windows.find((w) => w.id === 'ny_pm');

  return (
    <div className="space-y-4">
      {/* DST-Aware Killzone Session & Countdown Bar */}
      <section
        aria-label="Killzone Session Schedule"
        className="flex flex-col gap-3 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs font-bold text-white tabular">
              {killzoneStatus.harareClock}
            </span>
            <span className="text-[11px] text-slate-500">·</span>
            <span className="font-mono text-[11px] text-slate-400 tabular">
              {killzoneStatus.nyClock}
            </span>
          </div>
          <span
            className={`font-mono text-[11px] font-semibold ${
              killzoneStatus.activeSession ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            {killzoneStatus.activeSession
              ? `Active: ${killzoneStatus.activeSession.shortLabel}`
              : 'Off-Killzone'}
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-600">·</span>
          <span className="font-mono text-xs font-semibold text-blue-300 tabular">
            {killzoneStatus.countdownLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular">
          {londonWindow && (
            <span className="text-slate-300">
              <span className="text-emerald-400 font-semibold">London:</span>{' '}
              {londonWindow.harareRange}
            </span>
          )}
          {nyAmWindow && (
            <span className="text-slate-300">
              <span className="text-blue-400 font-semibold">NY AM:</span>{' '}
              {nyAmWindow.harareRange}
            </span>
          )}
          {nyPmWindow && (
            <span className="text-slate-300">
              <span className="text-amber-300 font-semibold">NY PM:</span>{' '}
              {nyPmWindow.harareRange}
            </span>
          )}
        </div>
      </section>

      {/* Main Split: Chart Workspace (9 cols) + Live Watchlist (3 cols) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Chart Column */}
        <section className="xl:col-span-9 space-y-3">
          {/* Primary Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {/* Symbol Tabs */}
              <div className="flex rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-0.5">
                {CORE_SYMBOLS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setSymbol(sym)}
                    className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      symbol === sym
                        ? 'bg-blue-600/25 text-blue-300 border border-blue-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>

              {/* Timeframe Tabs */}
              <div className="flex rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] p-0.5">
                {CHART_TIMEFRAMES.map((frame) => (
                  <button
                    key={frame}
                    type="button"
                    onClick={() => setTf(frame)}
                    className={`rounded-md px-2 py-1 font-mono text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      tf === frame
                        ? 'bg-blue-600/25 text-blue-300 border border-blue-500/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {frame}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setObjectsBarOpen((v) => !v)}
                aria-expanded={objectsBarOpen}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  objectsBarOpen
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                    : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Objects ({activeOverlayCount}/8)</span>
              </button>

              <button
                type="button"
                onClick={handleToggleReplayMode}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  replayMode
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-300 hover:text-white'
                }`}
              >
                <Rewind className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{replayMode ? 'Exit Replay' : 'Bar Replay'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenCustomize('overlays')}
                aria-label="Customize chart objects and colors"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Customize</span>
              </button>

              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={loadingCandles}
                aria-label="Refresh live candles and watchlist"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-bg)] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-[var(--term-border-strong)] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingCandles ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          {/* Individual Auto-Drawn Objects Toggle Strip */}
          {objectsBarOpen && (
            <section
              aria-label="Auto-Drawn Chart Objects"
              className="flex flex-col gap-2 rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-3.5 sm:py-2.5"
            >
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {OVERLAY_TOGGLE_ITEMS.map((item) => {
                  const enabled = settings.overlays[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      title={`${item.desc} (${enabled ? 'On' : 'Off'})`}
                      onClick={() => handleToggleSingleOverlay(item.key)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                        enabled
                          ? 'border-blue-500/45 bg-blue-500/15 text-blue-200'
                          : 'border-[var(--term-border)] bg-[var(--term-bg)] text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <span>{item.label}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          enabled ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      >
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleSetAllOverlays(true)}
                  className="font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
                >
                  All On
                </button>
                <span className="text-slate-600">/</span>
                <button
                  type="button"
                  onClick={() => handleSetAllOverlays(false)}
                  className="font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                >
                  Clean Chart
                </button>
              </div>
            </section>
          )}

          {/* Phase 5: Bar Replay Control Strip */}
          {replayMode && (
            <section
              aria-label="Bar Replay Controls"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-[var(--term-card)] px-4 py-2.5"
            >
              {allCandles.length === 0 ? (
                <p className="text-xs text-amber-200">
                  Bar Replay backtests strictly on real historical candles. Connect Capital.com Demo or Twelve Data to load historical bars — synthetic candles are never generated.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-300">
                      REPLAY
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReplayPlaying(false);
                        setReplayIndex((i) => Math.max(5, i - 1));
                      }}
                      aria-label="Step back one bar"
                      className="rounded-md border border-[var(--term-border)] bg-[var(--term-bg)] p-1.5 text-slate-300 hover:text-white"
                    >
                      <SkipBack className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplayPlaying((p) => !p)}
                      aria-label={replayPlaying ? 'Pause replay' : 'Play replay'}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 border border-amber-500/45 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
                    >
                      {replayPlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Play</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplayPlaying(false);
                        setReplayIndex((i) => Math.min(allCandles.length, i + 1));
                      }}
                      aria-label="Step forward one bar"
                      className="rounded-md border border-[var(--term-border)] bg-[var(--term-bg)] p-1.5 text-slate-300 hover:text-white"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setReplaySpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))
                      }
                      className="rounded-md border border-[var(--term-border)] bg-[var(--term-bg)] px-2 py-1 font-mono text-[11px] text-slate-300 hover:text-white"
                    >
                      {replaySpeed}x
                    </button>
                    <span className="font-mono text-[11px] text-slate-400 tabular">
                      Bar {visibleCandles.length}/{allCandles.length}
                    </span>
                  </div>

                  <div className="flex flex-1 items-center gap-3 min-w-[180px]">
                    <input
                      type="range"
                      min={Math.min(5, allCandles.length)}
                      max={allCandles.length}
                      value={visibleCandles.length}
                      onChange={(e) => {
                        setReplayPlaying(false);
                        setReplayIndex(Number(e.target.value));
                      }}
                      aria-label="Bar Replay timeline cursor"
                      className="w-full accent-amber-400"
                    />
                    {onLogReplayTrade && (
                      <button
                        type="button"
                        onClick={handleLogFromReplay}
                        className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                      >
                        Log Trade
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleReplayMode}
                      aria-label="Stop replay"
                      className="rounded-md border border-[var(--term-border)] bg-[var(--term-bg)] p-1.5 text-slate-400 hover:text-white"
                    >
                      <Square className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {/* Lightweight Charts Container */}
          <div className="overflow-hidden rounded-xl border border-[var(--term-border)] bg-[var(--term-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--term-border)] px-4 py-2.5 font-mono text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold text-white">
                  {symbol} · {tf}
                </span>
                {candleData?.providerSymbol && candleData.providerSymbol !== symbol && (
                  <span className="text-[11px] text-slate-400">
                    ({candleData.providerSymbol})
                  </span>
                )}
                <span className="text-[11px] text-slate-400 tabular">
                  O: {formatPrice(activeBar?.open, symbol)} · H:{' '}
                  {formatPrice(activeBar?.high, symbol)} · L:{' '}
                  {formatPrice(activeBar?.low, symbol)} · C:{' '}
                  {formatPrice(activeBar?.close, symbol)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">
                  {providerLabel(candleData?.provider ?? 'none')}
                  {candleData?.cached ? ' · Cached' : ''}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusStyle.borderClass} ${statusStyle.textClass}`}
                >
                  {statusStyle.label}
                </span>
              </div>
            </div>

            {candleData?.notice && visibleCandles.length > 0 && (
              <div className="border-b border-[var(--term-border)] bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200">
                {candleData.notice}
              </div>
            )}

            <div className="relative h-[340px] w-full sm:h-[460px]">
              <div ref={containerRef} className="h-full w-full" />

              {!loadingCandles && visibleCandles.length === 0 && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4 sm:p-6">
                  <div className="w-full max-w-md space-y-2 rounded-xl border border-[var(--term-border-strong)] bg-[var(--term-card)]/95 p-4 text-center shadow-2xl sm:p-5">
                    <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-300">
                      <AlertCircle className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      {symbol} ({tf}) — Live Data Unavailable
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {candleData?.notice ||
                        'Configure Capital.com Demo or Twelve Data server env vars to stream real candles. Synthetic prices are never rendered.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Active Auto-Drawn Indicator Telemetry Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--term-border)] bg-[var(--term-bg)]/70 px-4 py-2 text-[11px] text-slate-400 font-mono tabular">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Bias:{' '}
                  <strong
                    className={
                      indicators.currentBias === 'bullish'
                        ? 'text-emerald-400'
                        : indicators.currentBias === 'bearish'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                    }
                  >
                    {indicators.currentBias.toUpperCase()}
                  </strong>
                </span>
                <span>FVGs: {settings.overlays.fvg ? indicators.fvgs.length : 'Off'}</span>
                <span>OBs: {settings.overlays.orderBlocks ? indicators.orderBlocks.length : 'Off'}</span>
                <span>
                  BOS/CHoCH: {settings.overlays.structure ? indicators.structureBreaks.length : 'Off'}
                </span>
                <span>
                  Sweeps: {settings.overlays.liquiditySweeps ? indicators.liquiditySweeps.length : 'Off'}
                </span>
                {settings.overlays.pdhPdl && indicators.previousDay && (
                  <span className="text-amber-300">
                    PDH {formatPrice(indicators.previousDay.pdh, symbol)} / PDL{' '}
                    {formatPrice(indicators.previousDay.pdl, symbol)}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-500">
                {visibleCandles.length} real bars · CAT
              </span>
            </div>
          </div>
        </section>

        {/* Live Watchlist Panel (3 cols) */}
        <aside
          aria-label="Live Watchlist"
          className="xl:col-span-3 flex flex-col rounded-xl border border-[var(--term-border)] bg-[var(--term-card)] overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-[var(--term-border)] px-4 py-3">
            <div className="flex items-center gap-2">
              <Radio className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                Core Watchlist
              </h2>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              {loadingWatchlist
                ? 'Updating...'
                : watchlist?.cached
                ? 'Cached 15s'
                : 'Synced'}
            </span>
          </div>

          <div className="divide-y divide-[var(--term-border)]">
            {watchlistQuotes.map((q) => {
              const isSelected = q.symbol === symbol;
              const qStyle = STATUS_META[q.status];
              const pctColor =
                q.dailyChangePct === null
                  ? 'text-slate-500'
                  : q.dailyChangePct >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400';

              return (
                <button
                  key={q.symbol}
                  type="button"
                  onClick={() => setSymbol(q.symbol)}
                  className={`w-full px-4 py-3.5 text-left transition ${
                    isSelected
                      ? 'bg-blue-500/10 text-white'
                      : 'hover:bg-[var(--term-elevated)]/60'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-white">
                        {q.symbol}
                      </span>
                      <span className="ml-1.5 text-[11px] text-slate-400">{q.name}</span>
                    </div>
                    <span className="font-mono text-sm font-bold text-white tabular">
                      {formatPrice(q.price, q.symbol)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[11px] tabular">
                    <span className={pctColor}>
                      {q.dailyChangePct !== null
                        ? `${q.dailyChangePct >= 0 ? '+' : ''}${q.dailyChangePct.toFixed(2)}%`
                        : 'Chg --'}
                    </span>
                    <span className="text-slate-400">
                      {q.spread !== null && q.spreadUnit
                        ? `Spread ${q.spread.toFixed(1)} ${q.spreadUnit}`
                        : 'Spread N/A'}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-500 truncate">
                      {providerLabel(q.provider)}
                    </span>
                    <span className={`font-mono font-semibold ${qStyle.textClass}`}>
                      {qStyle.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-auto border-t border-[var(--term-border)] bg-[var(--term-bg)]/70 p-3.5 text-[11px] leading-relaxed text-slate-400">
            <p className="font-semibold text-slate-300">Zero-Fake-Price Guarantee</p>
            <p className="mt-0.5 text-[10px]">
              Quotes, spreads, indicators, and Bar Replay run strictly on real feeds from Capital.com Demo or Twelve Data.
            </p>
          </div>
        </aside>
      </div>

      {/* Real Symbol Execution Log from Trade Journal */}
      <div className="overflow-hidden rounded-xl border border-[var(--term-border)] bg-[var(--term-card)]">
        <div className="flex items-center justify-between border-b border-[var(--term-border)] px-4 py-3 text-xs font-semibold text-white">
          <span>
            {symbol} Execution Log ({symbolTrades.length})
          </span>
          <span className="font-mono text-[11px] font-normal text-slate-400">
            Synced with Trade Journal
          </span>
        </div>

        {symbolTrades.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No journaled trades yet for {symbol}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--term-border)] bg-[var(--term-bg)]/60 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Side</th>
                  <th className="px-4 py-2.5">Strategy</th>
                  <th className="px-4 py-2.5 text-right">Entry</th>
                  <th className="px-4 py-2.5 text-right">Exit</th>
                  <th className="px-4 py-2.5 text-right">R</th>
                  <th className="px-4 py-2.5 text-right">P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--term-border)]">
                {symbolTrades.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onReviewTrade(t)}
                    className="cursor-pointer transition hover:bg-[var(--term-elevated)]/70"
                  >
                    <td className="px-4 py-2.5 font-mono text-slate-300 tabular whitespace-nowrap">
                      {t.date}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`font-mono font-semibold ${
                          t.side === 'Long' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {t.side}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-blue-300 whitespace-nowrap">
                      {t.strategy}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular">
                      {t.entry}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular">
                      {t.exit}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold tabular ${
                        t.r >= 0 ? 'text-blue-400' : 'text-rose-400'
                      }`}
                    >
                      {fmtR(t.r)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold tabular ${
                        t.pnl > 0
                          ? 'text-emerald-400'
                          : t.pnl < 0
                          ? 'text-rose-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {fmtMoney(t.pnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
