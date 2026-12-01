import { useEffect, useRef } from "react";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  AreaSeries,
  createSeriesMarkers,
  ColorType,
  type CandlestickData,
  type LineData,
  type SeriesMarker,
  type Time,
  type IChartApi,
} from "lightweight-charts";

export type TitanChartCandle = CandlestickData<Time>;
export type TitanChartLinePoint = LineData<Time>;
export type TitanChartSignal = {
  time: Time;
  text?: string;
};

type TitanMarketChartProps = {
  candles?: TitanChartCandle[];
  lineData?: TitanChartLinePoint[];
  volume?: TitanChartLinePoint[];
  buySignals?: TitanChartSignal[];
  sellSignals?: TitanChartSignal[];
  symbol?: string;
  height?: number;
  fullscreen?: boolean;
};

function markerTimeKey(time: Time): number {
  if (typeof time === "number") return time;
  if (typeof time === "string") return Date.parse(time) / 1000;
  return Date.UTC(time.year, time.month - 1, time.day) / 1000;
}

export function TitanMarketChart({
  candles = [],
  lineData = [],
  volume = [],
  buySignals = [],
  sellSignals = [],
  symbol = "SOL/USD",
  height = 430,
  fullscreen = false,
}: TitanMarketChartProps) {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;

    const chart: IChartApi = createChart(container, {
      width: container.clientWidth,
      height,
      layout: {
        background: {
          type: ColorType.Solid,
          color: "#000000",
        },
        textColor: "#C0C0C0",
        fontFamily:
          "Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      },
      grid: {
        vertLines: { color: "rgba(139, 0, 255, 0.16)" },
        horzLines: { color: "rgba(139, 0, 255, 0.16)" },
      },
      crosshair: {
        mode: 0,
        vertLine: {
          color: "#8B00FF",
          width: 1,
          style: 2,
          labelBackgroundColor: "#000000",
        },
        horzLine: {
          color: "#8B00FF",
          width: 1,
          style: 2,
          labelBackgroundColor: "#000000",
        },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
      rightPriceScale: {
        borderColor: "rgba(74, 98, 160, 0.45)",
        scaleMargins: {
          top: 0.1,
          bottom: 0.15,
        },
      },
      timeScale: {
        borderColor: "rgba(74, 98, 160, 0.45)",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ff405c",
      borderUpColor: "#22c55e",
      borderDownColor: "#ff405c",
      wickUpColor: "#22c55e",
      wickDownColor: "#ff405c",
      priceLineVisible: true,
      lastValueVisible: true,
    });

    if (candles.length) {
      candleSeries.setData(candles);
    }

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: "#8B00FF",
      topColor: "rgba(139, 0, 255, 0.28)",
      bottomColor: "rgba(139, 0, 255, 0.02)",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const areaData =
      lineData.length > 0
        ? lineData
        : candles.map((candle) => ({
            time: candle.time,
            value: candle.close,
          }));

    if (areaData.length) {
      areaSeries.setData(areaData);
    }

    if (volume.length) {
      const volumeSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "volume",
        color: "#8B00FF",
      });
      chart.priceScale("volume").applyOptions({
        scaleMargins: { top: 0.78, bottom: 0 },
      });
      volumeSeries.setData(volume);
    }

    const trendSeries = chart.addSeries(LineSeries, {
      color: "#8B00FF",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    if (lineData.length) {
      trendSeries.setData(lineData);
    }

    const markers: SeriesMarker<Time>[] = [
      ...buySignals.map((signal) => ({
        time: signal.time,
        position: "aboveBar" as const,
        color: "#22c55e",
        shape: "arrowUp" as const,
        text: signal.text || "BUY",
      })),
      ...sellSignals.map((signal) => ({
        time: signal.time,
        position: "belowBar" as const,
        color: "#ff405c",
        shape: "arrowDown" as const,
        text: signal.text || "SELL",
      })),
    ].sort((a, b) => markerTimeKey(a.time) - markerTimeKey(b.time));

    if (markers.length) {
      createSeriesMarkers(candleSeries, markers);
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries.length) return;
      const { width } = entries[0].contentRect;
      chart.applyOptions({ width, height });
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [candles, lineData, volume, buySignals, sellSignals, height, fullscreen]);

  return (
    <div className={`titan-chart-shell${fullscreen ? " titan-chart-shell--full" : ""}`}>
      <div className="titan-chart-header">
        <div>
          <div className="titan-chart-symbol">{symbol}</div>
          <div className="titan-chart-subtitle">TITAN LIVE MARKET INTELLIGENCE</div>
        </div>
        <div className="titan-live-status">
          <span className="titan-live-dot" />
          LIVE
        </div>
      </div>
      <div ref={chartContainerRef} className="titan-chart-container" />
    </div>
  );
}

export default TitanMarketChart;
