import { useCallback, useEffect, useState } from "react";

import {
  TrendingUp,
  TrendingDown,
  IndianRupee,
  ChartLine,
  Sparkles,
  RefreshCw,
  Download,
  Lightbulb,
  Brain,
} from "lucide-react";

import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";

import {
  generateForecast,
} from "../utils/forecastEngine";

import type {
  HistoricalPrice,
  ForecastResult,
} from "../utils/forecastEngine";

import {
  downloadTextCSV,
} from "../utils/dataCleaning";

import {
  getMLForecast,
} from "../services/api";

import type {
  MLForecastResponse,
} from "../services/api";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  "http://127.0.0.1:5000";

const commodities = [
  "Tomato",
  "Onion",
  "Potato",
] as const;

const markets = [
  "Hubballi",
  "Bengaluru",
  "Bengaluru Binny Mill",
  "Belagavi",
  "Dharwar",
] as const;

type Commodity = (typeof commodities)[number];
type Market = (typeof markets)[number];

interface HistoryResponse {
  success: boolean;
  crop: string;
  market: string;
  observations: number;
  source: string;
  history: HistoricalPrice[];
  error?: string;
}

// Map frontend market names to exact database market names.
const marketApiMapping: Record<Market, string> = {
  Hubballi: "APMC Hubballi",
  Bengaluru: "Bengaluru APMC",
  "Bengaluru Binny Mill": "Binny Mill (FF&V) Bengaluru APMC",
  Belagavi: "Belgaum APMC",
  Dharwar: "Dharwar",
};

export default function Forecast() {
  const [commodity, setCommodity] =
    useState<Commodity>("Tomato");

  const [market, setMarket] =
  useState<Market>("Belagavi");
  const [horizon, setHorizon] =
    useState(7);

  const [applied, setApplied] = useState({
  commodity: "Tomato" as Commodity,
  market: "Belagavi" as Market,
  horizon: 7,
});

  const [result, setResult] =
    useState<ForecastResult | null>(null);

  const [mlResult, setMlResult] =
    useState<MLForecastResponse | null>(null);

  const [modelStatus, setModelStatus] =
    useState<"Loading" | "Integrated" | "Unavailable">("Loading");

  const [modelError, setModelError] = useState("");

  const [showBaseline, setShowBaseline] =
    useState(true);

  const [showRange, setShowRange] =
    useState(true);

  const [message, setMessage] = useState("");

  const [loading, setLoading] =
    useState(false);

  const [dataSource, setDataSource] =
    useState("Waiting for backend connection");

  const [historyCount, setHistoryCount] =
    useState(0);

  const [error, setError] = useState("");

  const pending =
    commodity !== applied.commodity ||
    market !== applied.market ||
    horizon !== applied.horizon;

  const formatPrice = (value: number) =>
    `₹${value.toLocaleString("en-IN", {
      maximumFractionDigits: 2,
    })}`;

  // Fetch historical data and generate forecast.
  const loadForecast = useCallback(
    async (
      selectedCommodity: Commodity,
      selectedMarket: Market,
      selectedHorizon: number
    ) => {
      setLoading(true);
      setResult(null);
      setMlResult(null);
      setModelStatus("Loading");
      setModelError("");
      setHistoryCount(0);
      setError("");
      setMessage("");
      setDataSource("Loading historical data");

      try {
        const databaseMarket =
          marketApiMapping[selectedMarket];

        if (!databaseMarket) {
          throw new Error(
            "Invalid market selection."
          );
        }

        const params = new URLSearchParams({
          crop: selectedCommodity,
          market: databaseMarket,
        });

        const response = await fetch(
          `${API_BASE}/api/forecast/history?${params.toString()}`
        );

        const data: HistoryResponse =
          await response.json();

        if (
          Array.isArray(data.history) &&
          data.history.length < 2
        ) {
          throw new Error(
            `No historical data available for ${selectedCommodity} in ${selectedMarket}.`
          );
        }

        if (!response.ok || !data.success) {
          throw new Error(
            data.error ||
              "Unable to retrieve historical mandi data."
          );
        }

        if (
          !Array.isArray(data.history) ||
          data.history.length < 2
        ) {
          throw new Error(
            `No historical data available for ${selectedCommodity} in ${selectedMarket}.`
          );
        }

        // Validate and clean historical observations.
        const history = data.history
          .map((item) => ({
            date: String(item.date),
            price: Number(item.price),
          }))
          .filter(
            (item) =>
              item.date &&
              Number.isFinite(item.price) &&
              item.price > 0
          )
          .sort((a, b) =>
            a.date.localeCompare(b.date)
          );

        if (history.length < 2) {
          throw new Error(
            `No historical data available for ${selectedCommodity} in ${selectedMarket}.`
          );
        }

        // Generate forecast using the existing engine.
        const forecast = generateForecast(
          history,
          selectedHorizon
        );

        setResult(forecast);

        setCommodity(selectedCommodity);
        setMarket(selectedMarket);
        setHorizon(selectedHorizon);

        setApplied({
          commodity: selectedCommodity,
          market: selectedMarket,
          horizon: selectedHorizon,
        });

        setHistoryCount(history.length);

        setDataSource(data.source);

        try {
          const prediction = await getMLForecast({
            commodity: selectedCommodity,
            market: databaseMarket,
            horizon: selectedHorizon,
          });
          const predictionsAreValid =
            prediction.success &&
            Array.isArray(prediction.predictions) &&
            prediction.predictions.length === selectedHorizon &&
            prediction.predictions.every(
              (item) =>
                /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
                Number.isFinite(item.predicted_price) &&
                item.predicted_price > 0
            );

          if (!predictionsAreValid) {
            throw new Error(
              "The trained model returned an invalid prediction response."
            );
          }

          setMlResult(prediction);
          setModelStatus("Integrated");
        } catch (predictionError) {
          const predictionMessage =
            predictionError instanceof Error
              ? predictionError.message
              : "Unable to retrieve a trained-model prediction.";
          setModelError(predictionMessage);
          setMlResult(null);
          setModelStatus("Unavailable");
        }

        setMessage(
          `${selectedHorizon}-day linear trend baseline generated using ${history.length} historical observations.`
        );
      } catch (err) {
        const errorMessage =
          err instanceof Error
            ? err.message
            : "Something went wrong.";

        setError(errorMessage);
        setMlResult(null);
        setModelStatus("Unavailable");

        setDataSource("Data Loading Failed");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Load initial forecast when the page opens.
  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (active) {
        return loadForecast("Tomato", "Belagavi", 7);
      }
    });

    return () => {
      active = false;
    };
  }, [loadForecast]);

  // Generate forecast using selected parameters.
  function runForecast() {
    loadForecast(
      commodity,
      market,
      horizon
    );
  }

  // Restore default parameters and reload data.
  function resetForecast() {
    setShowBaseline(true);
    setShowRange(true);

    loadForecast("Tomato", "Belagavi", 7);
  }

  // Export forecast as CSV.
  function exportForecast() {
    if (!result) return;

    const header =
      "date,commodity,market,ml_estimated_price,linear_trend_baseline,linear_trend_lower_estimate,linear_trend_upper_estimate,source";

    const mlPricesByDate = new Map(
      (mlResult?.predictions ?? []).map((item) => [
        item.date,
        item.predicted_price,
      ])
    );

    const rows = result.futureData.map(
      (item) =>
        [
          item.date,
          applied.commodity,
          applied.market,
          mlPricesByDate.get(item.date) ?? "",
          item.baseline,
          item.lowerBound,
          item.upperBound,
          mlResult
            ? "SQLite historical data and trained Random Forest estimate"
            : "SQLite historical data; linear trend baseline only",
        ].join(",")
    );

    downloadTextCSV(
      [header, ...rows].join("\n"),
      `${applied.commodity}_${applied.market}_forecast.csv`
    );

    setMessage(
      "Forecast CSV exported successfully."
    );
  }

  // Loading screen.
  if (loading && !result) {
    return (
      <main className="p-8 text-center">
        <RefreshCw
          className="animate-spin mx-auto mb-4"
          size={32}
          color="#A3E635"
        />

        <h2 className="text-xl font-semibold">
          Loading historical mandi prices...
        </h2>

        <p className="text-[#A7B99B] mt-2">
          Connecting to the backend database.
        </p>
      </main>
    );
  }

  // Error screen.
  if (!result) {
    return (
      <main className="space-y-5">
        <GlassCard>
          <h2 className="text-xl font-semibold">
            Forecast Data Unavailable
          </h2>

          <p
            className={`mt-3 ${
              error.startsWith("No historical data available")
                ? "text-[#A7B99B]"
                : "text-red-400"
            }`}
          >
            {error ||
              "No historical data available."}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
            <label className="block text-[#A7B99B]">
              Select Commodity
              <select
                value={commodity}
                onChange={(event) =>
                  setCommodity(event.target.value as Commodity)
                }
                className="w-full rounded-xl p-3 mt-2 bg-[#20331A] border border-lime-400/20 text-white"
              >
                {commodities.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[#A7B99B]">
              Select Market
              <select
                value={market}
                onChange={(event) =>
                  setMarket(event.target.value as Market)
                }
                className="w-full rounded-xl p-3 mt-2 bg-[#20331A] border border-lime-400/20 text-white"
              >
                {markets.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex gap-2 mt-4">
            {[1, 3, 7].map((day) => (
              <button
                key={day}
                aria-pressed={horizon === day}
                onClick={() => setHorizon(day)}
                className={`flex-1 rounded-xl px-3 py-3 transition ${
                  horizon === day
                    ? "bg-lime-400 text-black font-bold"
                    : "bg-black/20 border border-white/10"
                }`}
              >
                {day} {day === 1 ? "Day" : "Days"}
              </button>
            ))}
          </div>

          <button
            onClick={runForecast}
            disabled={loading}
            className="primary-button mt-5 flex items-center gap-2"
          >
            <RefreshCw size={18} />
            Retry
          </button>
        </GlassCard>
      </main>
    );
  }

  const finalMlPrediction = mlResult?.predictions[
    mlResult.predictions.length - 1
  ]?.predicted_price;
  const mlPriceChange =
    finalMlPrediction === undefined
      ? null
      : ((finalMlPrediction - result.currentPrice) /
          result.currentPrice) *
        100;
  const mlTrend =
    mlPriceChange === null
      ? "Unavailable"
      : mlPriceChange > 1
      ? "Increasing"
      : mlPriceChange < -1
      ? "Decreasing"
      : "Stable";
  const forecastChange = mlPriceChange ?? result.priceChange;
  const trendColor =
    forecastChange > 1
      ? "#A3E635"
      : forecastChange < -1
      ? "#F87171"
      : "#FBBF24";

  const TrendIcon =
    forecastChange >= 0
      ? TrendingUp
      : TrendingDown;

  const mlPricesByDate = new Map(
    (mlResult?.predictions ?? []).map((item) => [
      item.date,
      item.predicted_price,
    ])
  );
  const chartData = result.chartData.map((item) => ({
    ...item,
    mlPredicted: mlPricesByDate.get(item.date),
  }));

  const forecastStartIndex =
    result.chartData.length -
    result.futureData.length -
    1;

  return (
    <main className="space-y-6">

      {/* PAGE HEADER */}

      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <ChartLine
              size={32}
              color="#A3E635"
            />

            <h1 className="text-3xl font-bold">
              Future Prices
            </h1>
          </div>

          <p className="text-[#A7B99B] mt-2">
            Predictive agricultural market intelligence
          </p>
        </div>

        <div className="rounded-xl border border-green-400/30 bg-green-400/10 px-4 py-3 text-green-300 text-sm">
          Historical Data Connected
        </div>
      </section>

      {/* FORECAST CONTROLS */}

      <GlassCard>
        <h2 className="text-xl font-semibold mb-5">
          Forecast Parameters
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

          <div>
            <label
              htmlFor="commodity"
              className="block mb-2 text-[#A7B99B]"
            >
              Select Commodity
            </label>

            <select
              id="commodity"
              value={commodity}
              onChange={(e) =>
                setCommodity(
                  e.target.value as Commodity
                )
              }
              className="w-full rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
            >
              {commodities.map((item) => (
                <option
                  key={item}
                  value={item}
                >
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="market"
              className="block mb-2 text-[#A7B99B]"
            >
              Select Market
            </label>

            <select
              id="market"
              value={market}
              onChange={(e) =>
                setMarket(
                  e.target.value as Market
                )
              }
              className="w-full rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
            >
              {markets.map((item) => (
                <option
                  key={item}
                  value={item}
                >
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="mb-2 text-[#A7B99B]">
              Forecast Horizon
            </p>

            <div className="flex gap-2">
              {[1, 3, 7].map((day) => (
                <button
                  key={day}
                  aria-pressed={horizon === day}
                  onClick={() => setHorizon(day)}
                  className={`flex-1 rounded-xl px-3 py-3 transition ${
                    horizon === day
                      ? "bg-lime-400 text-black font-bold"
                      : "bg-black/20 border border-white/10"
                  }`}
                >
                  {day} {day === 1 ? "Day" : "Days"}
                </button>
              ))}
            </div>
          </div>

        </div>

        <div className="flex flex-wrap gap-3 mt-6">

          <button
            onClick={runForecast}
            disabled={loading}
            className="primary-button flex items-center gap-2 disabled:opacity-50"
          >
            <Sparkles size={18} />
            {loading
              ? "Loading..."
              : "Generate Forecast"}
          </button>

          <button
            onClick={resetForecast}
            disabled={loading}
            className="secondary-button flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw size={18} />
            Reset
          </button>

          <button
            onClick={exportForecast}
            className="secondary-button flex items-center gap-2"
          >
            <Download size={18} />
            Download Forecast
          </button>

        </div>

        {pending && (
          <p className="text-amber-300 text-sm mt-4">
            Parameters changed. Generate a new forecast to update the results.
          </p>
        )}

        {message && (
          <p
            role="status"
            className="text-lime-300 text-sm mt-4"
          >
            {message}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="text-red-400 text-sm mt-4"
          >
            {error}
          </p>
        )}

        {modelError && (
          <p
            role="alert"
            className="text-amber-300 text-sm mt-4"
          >
            ML forecast unavailable: {modelError} The linear trend baseline remains available.
          </p>
        )}
      </GlassCard>

      {/* DATA SOURCE STATUS */}

      <GlassCard>
        <div className="flex flex-wrap justify-between gap-3">

          <div>
            <p className="text-sm text-[#A7B99B]">
              Historical Data Source
            </p>

            <h3 className="font-semibold mt-1 text-lime-300">
              {dataSource}
            </h3>
          </div>

          <div>
            <p className="text-sm text-[#A7B99B]">
              Historical Observations
            </p>

            <h3 className="font-semibold mt-1">
              {historyCount}
            </h3>
          </div>

        </div>
      </GlassCard>

      {/* KEY PERFORMANCE INDICATORS */}

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <StatCard
          title="Last Observed Price"
          value={formatPrice(result.currentPrice)}
          subtitle="Per quintal"
          icon={IndianRupee}
        />

        <StatCard
          title="ML Forecast Price"
          value={
            finalMlPrediction === undefined
              ? "Unavailable"
              : formatPrice(finalMlPrediction)
          }
          subtitle={
            finalMlPrediction === undefined
              ? "No trained-model estimate available"
              : `Random Forest estimate after ${applied.horizon} day(s)`
          }
          icon={ChartLine}
          color="#60A5FA"
        />

        <StatCard
          title="ML Expected Price Change"
          value={
            mlPriceChange === null
              ? "Unavailable"
              : `${mlPriceChange >= 0 ? "+" : ""}${mlPriceChange.toFixed(2)}%`
          }
          subtitle={
            mlPriceChange === null
              ? "No trained-model estimate available"
              : "Relative to last observed price"
          }
          icon={TrendIcon}
          color={trendColor}
        />

        <StatCard
          title="ML Market Trend"
          value={mlTrend}
          subtitle={
            mlPriceChange === null
              ? "No trained-model estimate available"
              : "Based on Random Forest estimates"
          }
          icon={TrendIcon}
          color={trendColor}
        />

      </section>

      {/* FORECAST CHART */}

      <GlassCard>
        <div className="flex flex-wrap justify-between items-center gap-4 mb-6">

          <div>
            <h2 className="text-xl font-semibold">
              Historical Price & Forecast
            </h2>

            <p className="text-sm text-[#A7B99B] mt-2">
              {applied.commodity} · {applied.market} · {applied.horizon}-day forecast
            </p>
          </div>

          <div className="flex flex-wrap gap-4">

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showBaseline}
                onChange={(e) =>
                  setShowBaseline(e.target.checked)
                }
                className="accent-lime-400"
              />
              Show Last-Observed Baseline
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showRange}
                onChange={(e) =>
                  setShowRange(e.target.checked)
                }
                className="accent-lime-400"
              />
              Show Estimate Range
            </label>

          </div>
        </div>

        <ResponsiveContainer width="100%" height={380}>
          <ComposedChart
            data={chartData}
            margin={{
              top: 15,
              right: 15,
              bottom: 15,
              left: 15,
            }}
          >
            <CartesianGrid
              stroke="#405436"
              strokeDasharray="3 3"
            />

            <XAxis
              dataKey="date"
              stroke="#A7B99B"
              tick={{ fontSize: 11 }}
              tickFormatter={(value: string) =>
                value.slice(5)
              }
            />

            <YAxis
              stroke="#A7B99B"
              domain={["auto", "auto"]}
              tickFormatter={(value: number) =>
                `₹${value}`
              }
            />

            <Tooltip
              contentStyle={{
                background: "#20331A",
                border: "1px solid #405436",
                borderRadius: "12px",
                color: "#F5F7EF",
              }}
            />

            <Legend />

            {showRange && (
              <Area
                type="linear"
                dataKey="range"
                name="Linear Trend Estimate Range (illustrative)"
                stroke="none"
                fill="#60A5FA"
                fillOpacity={0.15}
                connectNulls={false}
              />
            )}

            <Line
              type="linear"
              dataKey="actual"
              name="Historical Mandi Price"
              stroke="#A3E635"
              strokeWidth={3}
              dot={false}
              connectNulls={false}
            />

            <Line
              type="linear"
              dataKey="predicted"
              name="Linear Trend Baseline"
              stroke="#60A5FA"
              strokeWidth={3}
              strokeDasharray="6 4"
              dot={{ r: 4 }}
              connectNulls={false}
            />

            {mlResult && (
              <Line
                type="linear"
                dataKey="mlPredicted"
                name="Random Forest ML Estimate"
                stroke="#C084FC"
                strokeWidth={3}
                strokeDasharray="3 3"
                dot={{ r: 4 }}
                connectNulls={false}
              />
            )}

            {showBaseline && (
              <Line
                type="linear"
                dataKey="baseline"
                name="Last-Observed Price Baseline"
                stroke="#FBBF24"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                connectNulls={false}
              />
            )}

            {forecastStartIndex >= 0 && (
              <ReferenceLine
                x={
                  result.chartData[
                    forecastStartIndex
                  ]?.date
                }
                stroke="#A7B99B"
                strokeDasharray="4 4"
                label={{
                  value: "Forecast Start",
                  fill: "#A7B99B",
                  fontSize: 11,
                  position: "insideTopRight",
                }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>

        <p className="text-xs text-[#A7B99B] mt-4">
          Historical values are based on stored mandi common selling prices.
          Random Forest values are model estimates; the linear trend is shown
          separately as a baseline.
          Prices are in rupees per quintal.
        </p>
      </GlassCard>

      {/* FORECAST RANGE */}

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {[
          {
            label: "Linear Trend Lower Estimate",
            value: result.lowerBound,
            color: "#FBBF24",
          },
          {
            label: "Linear Trend Expected Estimate",
            value: result.predictedPrice,
            color: "#A3E635",
          },
          {
            label: "Linear Trend Upper Estimate",
            value: result.upperBound,
            color: "#60A5FA",
          },
        ].map((item) => (
          <GlassCard key={item.label}>
            <p className="text-[#A7B99B]">
              {item.label}
            </p>

            <h3
              className="text-3xl font-bold mt-3"
              style={{ color: item.color }}
            >
              {formatPrice(item.value)}
            </h3>

            <p className="text-xs text-[#A7B99B] mt-2">
              End of selected forecast horizon
            </p>
          </GlassCard>
        ))}
      </section>

      {/* EXPLAINABLE FORECAST */}

      <GlassCard>
        <div className="flex items-center gap-3 mb-4">
          <Lightbulb
            size={24}
            color="#A3E635"
          />

          <h2 className="text-xl font-semibold">
            Explainable Forecast Insights
          </h2>
        </div>

        <div className="space-y-3 text-[#D9F99D]">

          <p>
            {applied.commodity} prices in {applied.market}:{" "}
            {finalMlPrediction === undefined
              ? "the trained-model forecast is unavailable."
              : `the Random Forest estimate is ${formatPrice(finalMlPrediction)}.`}
            {" "}The linear trend baseline is{" "}
            {formatPrice(result.predictedPrice)}.
          </p>

          <p>
          Linear trend baseline daily slope:{" "}
            <strong>
              ₹{result.dailySlope.toFixed(2)}
            </strong>{" "}
            per quintal per day.
          </p>

          <p>
            {mlPriceChange === null
              ? "ML expected price change is unavailable. The displayed estimate range belongs to the linear trend baseline."
              : `ML expected price change over ${applied.horizon} day(s): `}
            {mlPriceChange !== null && (
              <strong style={{ color: trendColor }}>
                {mlPriceChange.toFixed(2)}%
              </strong>
            )}
          </p>

          <p className="text-sm text-[#A7B99B]">
            The Random Forest recursively estimates future prices from crop,
            market, calendar, and prior-price features. The linear baseline
            fits the latest seven actual observations. Weather, arrivals,
            demand, and external market events are not included. The linear
            estimate range is illustrative, not a validated confidence interval.
          </p>

        </div>
      </GlassCard>

      {/* DAILY FORECAST TABLE */}

      <GlassCard>
        <h2 className="text-xl font-semibold mb-5">
          Day-wise Forecast
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">

            <thead className="bg-black/20">
              <tr>
                {[
                  "Date",
                  "ML Forecast Estimate",
                  "Linear Trend Baseline",
                  "Linear Trend Lower Estimate",
                  "Linear Trend Upper Estimate",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="p-3 text-[#D9F99D] whitespace-nowrap"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {result.futureData.map((item) => (
                <tr
                  key={item.date}
                  className="border-b border-white/10 hover:bg-white/5"
                >
                  <td className="p-3">
                    {item.date}
                  </td>

                  <td className="p-3 text-lime-300">
                    {mlPricesByDate.has(item.date)
                      ? formatPrice(mlPricesByDate.get(item.date)!)
                      : "Unavailable"}
                  </td>

                  <td className="p-3">
                    {formatPrice(item.baseline!)}
                  </td>

                  <td className="p-3">
                    {formatPrice(item.lowerBound!)}
                  </td>

                  <td className="p-3">
                    {formatPrice(item.upperBound!)}
                  </td>
                </tr>
              ))}
            </tbody>

          </table>
        </div>
      </GlassCard>

      {/* MODEL CONNECTION STATUS */}

      <GlassCard>
        <div className="flex items-center gap-3">
          <Brain
            size={30}
            color="#A3E635"
          />

          <div>
            <h2 className="text-xl font-semibold">
              Forecast Engine Status
            </h2>

            <p className="text-[#A7B99B] text-sm">
              Model integration information
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">

          {[
            [
              "Current Engine",
              mlResult
                ? "Random Forest ML + Linear Trend Baseline"
                : "Linear Trend Baseline",
            ],
            ["Data Source", dataSource],
            ["Historical Observations", String(historyCount)],
            ["Backend Connection", "Connected"],
            [
              "Trained ML Model",
              modelStatus === "Integrated"
                ? `${mlResult?.model}: Integrated`
                : modelStatus,
            ],
            ["Baseline", "Linear Trend Forecast"],
          ].map(([label, value]) => (
            <div
              key={label}
              className="bg-black/20 rounded-xl p-4"
            >
              <p className="text-sm text-[#A7B99B]">
                {label}
              </p>

              <p className="font-semibold mt-2">
                {value}
              </p>
            </div>
          ))}

        </div>
      </GlassCard>

    </main>
  );
}