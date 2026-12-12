
import { useState } from "react";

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
  commodities,
  markets,
  generateHistoricalData,
} from "../mocks/forecastData";

import type {
  Commodity,
  Market,
} from "../mocks/forecastData";

import {
  generateForecast,
} from "../utils/forecastEngine";

import {
  downloadTextCSV,
} from "../utils/dataCleaning";

export default function Forecast() {

  const [commodity, setCommodity] =
    useState<Commodity>("Tomato");

  const [market, setMarket] =
    useState<Market>("Hubballi");

  const [horizon, setHorizon] =
    useState(7);

  const [applied, setApplied] = useState({
    commodity: "Tomato" as Commodity,
    market: "Hubballi" as Market,
    horizon: 7,
  });

  const [result, setResult] = useState(() =>
    generateForecast(
      generateHistoricalData(
        "Tomato",
        "Hubballi"
      ),
      7
    )
  );

  const [showBaseline, setShowBaseline] =
    useState(true);

  const [showRange, setShowRange] =
    useState(true);

  const [message, setMessage] = useState("");

  const pending =
    commodity !== applied.commodity ||
    market !== applied.market ||
    horizon !== applied.horizon;

  const formatPrice = (value: number) =>
    `₹${value.toLocaleString("en-IN")}`;

  function runForecast() {

    const history =
      generateHistoricalData(
        commodity,
        market
      );

    const forecast =
      generateForecast(history, horizon);

    setResult(forecast);

    setApplied({
      commodity,
      market,
      horizon,
    });

    setMessage(
      `${horizon}-day demo forecast generated successfully.`
    );
  }

  function resetForecast() {

    setCommodity("Tomato");
    setMarket("Hubballi");
    setHorizon(7);

    setApplied({
      commodity: "Tomato",
      market: "Hubballi",
      horizon: 7,
    });

    setResult(
      generateForecast(
        generateHistoricalData(
          "Tomato",
          "Hubballi"
        ),
        7
      )
    );

    setShowBaseline(true);
    setShowRange(true);
    setMessage("Forecast parameters reset.");
  }

  function exportForecast() {

    const header =
      "date,commodity,market,predicted_price,baseline,lower_bound,upper_bound,source";

    const rows = result.futureData.map(
      (item) =>
        [
          item.date,
          applied.commodity,
          applied.market,
          item.predicted,
          item.baseline,
          item.lowerBound,
          item.upperBound,
          "synthetic_demo",
        ].join(",")
    );

    downloadTextCSV(
      [header, ...rows].join("\n"),
      `${applied.commodity}_${applied.market}_forecast.csv`
    );

    setMessage("Forecast CSV export requested.");
  }

  const trendColor =
    result.trend === "Increasing"
      ? "#A3E635"
      : result.trend === "Decreasing"
      ? "#F87171"
      : "#FBBF24";

  const TrendIcon =
    result.priceChange >= 0
      ? TrendingUp
      : TrendingDown;

  return (
    <main className="space-y-6">

      {/* PAGE HEADER */}

      <section className="flex flex-wrap
        items-center justify-between gap-4">

        <div>

          <div className="flex items-center gap-3">

            <ChartLine
              size={32}
              color="#A3E635"
            />

            <h1 className="text-3xl font-bold">
              AI Price Forecast
            </h1>

          </div>

          <p className="text-[#A7B99B] mt-2">
            Predictive agricultural market intelligence
          </p>

        </div>

        <div className="rounded-xl border
          border-amber-400/30 bg-amber-400/10
          px-4 py-3 text-amber-300 text-sm">

          Synthetic Demo Mode

        </div>

      </section>

      {/* FORECAST CONTROLS */}

      <GlassCard>

        <h2 className="text-xl font-semibold mb-5">
          Forecast Parameters
        </h2>

        <div className="grid grid-cols-1
          md:grid-cols-3 gap-5">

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
              className="w-full rounded-xl p-3
                bg-[#20331A] border
                border-lime-400/20 text-white"
            >

              {commodities.map((item) => (
                <option key={item} value={item}>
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
              className="w-full rounded-xl p-3
                bg-[#20331A] border
                border-lime-400/20 text-white"
            >

              {markets.map((item) => (
                <option key={item} value={item}>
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
                  className={`flex-1 rounded-xl
                    px-3 py-3 transition ${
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
            className="primary-button flex
              items-center gap-2"
          >
            <Sparkles size={18} />
            Generate Forecast
          </button>

          <button
            onClick={resetForecast}
            className="secondary-button flex
              items-center gap-2"
          >
            <RefreshCw size={18} />
            Reset
          </button>

          <button
            onClick={exportForecast}
            className="secondary-button flex
              items-center gap-2"
          >
            <Download size={18} />
            Download Forecast
          </button>

        </div>

        {pending && (
          <p className="text-amber-300 text-sm mt-4">
            Parameters changed. Generate a new
            forecast to update the results.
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

      </GlassCard>

      {/* KEY PERFORMANCE INDICATORS */}

      <section className="grid grid-cols-1
        sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <StatCard
          title="Last Observed Price"
          value={formatPrice(result.currentPrice)}
          subtitle="Per quintal"
          icon={IndianRupee}
        />

        <StatCard
          title="Forecast Price"
          value={formatPrice(result.predictedPrice)}
          subtitle={`After ${applied.horizon} day(s)`}
          icon={ChartLine}
          color="#60A5FA"
        />

        <StatCard
          title="Expected Price Change"
          value={`${result.priceChange >= 0 ? "+" : ""}${result.priceChange.toFixed(2)}%`}
          subtitle="Relative to last observed price"
          icon={TrendIcon}
          color={trendColor}
        />

        <StatCard
          title="Market Trend"
          value={result.trend}
          subtitle="Based on historical movement"
          icon={TrendIcon}
          color={trendColor}
        />

      </section>

      {/* FORECAST CHART */}

      <GlassCard>

        <div className="flex flex-wrap
          justify-between items-center gap-4 mb-6">

          <div>

            <h2 className="text-xl font-semibold">
              Historical Price & Forecast
            </h2>

            <p className="text-sm text-[#A7B99B] mt-2">
              {applied.commodity} · {applied.market}
              {" · "}
              {applied.horizon}-day forecast
            </p>

          </div>

          <div className="flex flex-wrap gap-4">

            <label className="flex items-center
              gap-2 text-sm">

              <input
                type="checkbox"
                checked={showBaseline}
                onChange={(e) =>
                  setShowBaseline(e.target.checked)
                }
                className="accent-lime-400"
              />

              Show Baseline

            </label>

            <label className="flex items-center
              gap-2 text-sm">

              <input
                type="checkbox"
                checked={showRange}
                onChange={(e) =>
                  setShowRange(e.target.checked)
                }
                className="accent-lime-400"
              />

              Show Demo Range

            </label>

          </div>

        </div>

        <ResponsiveContainer
          width="100%"
          height={380}
        >

          <ComposedChart
            data={result.chartData}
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
                name="Illustrative Range"
                stroke="none"
                fill="#60A5FA"
                fillOpacity={0.15}
                connectNulls={false}
              />

            )}

            <Line
              type="linear"
              dataKey="actual"
              name="Historical Price"
              stroke="#A3E635"
              strokeWidth={3}
              dot={false}
              connectNulls={false}
            />

            <Line
              type="linear"
              dataKey="predicted"
              name="Demo Forecast"
              stroke="#60A5FA"
              strokeWidth={3}
              strokeDasharray="6 4"
              dot={{ r: 4 }}
              connectNulls={false}
            />

            {showBaseline && (

              <Line
                type="linear"
                dataKey="baseline"
                name="Naive Baseline"
                stroke="#FBBF24"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                connectNulls={false}
              />

            )}

            <ReferenceLine
              x={result.chartData[29]?.date}
              stroke="#A7B99B"
              strokeDasharray="4 4"
              label={{
                value: "Forecast Start",
                fill: "#A7B99B",
                fontSize: 11,
                position: "insideTopRight",
              }}
            />

          </ComposedChart>

        </ResponsiveContainer>

        <p className="text-xs text-[#A7B99B] mt-4">
          All prices are in rupees per quintal.
          The shaded region is an illustrative
          range, not a validated confidence interval.
        </p>

      </GlassCard>

      {/* FORECAST RANGE */}

      <section className="grid grid-cols-1
        md:grid-cols-3 gap-4">

        {[
          {
            label: "Lower Estimate",
            value: result.lowerBound,
            color: "#FBBF24",
          },
          {
            label: "Expected Estimate",
            value: result.predictedPrice,
            color: "#A3E635",
          },
          {
            label: "Upper Estimate",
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
            {applied.commodity} prices in{" "}
            {applied.market} show a{" "}
            {result.trend.toLowerCase()} trend
            in this synthetic scenario.
          </p>

          <p>
            Estimated daily trend:{" "}
            <strong>
              ₹{result.dailySlope.toFixed(2)}
            </strong>{" "}
            per quintal per day.
          </p>

          <p>
            Expected price change over{" "}
            {applied.horizon} day(s):{" "}
            <strong style={{ color: trendColor }}>
              {result.priceChange.toFixed(2)}%
            </strong>
          </p>

          <p className="text-sm text-[#A7B99B]">
            The estimate is calculated from a
            linear trend fitted to the last seven
            synthetic historical observations.
            Weather, arrivals, demand and external
            market events are not yet included.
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
                  "Forecast",
                  "Baseline",
                  "Lower Estimate",
                  "Upper Estimate",
                ].map((heading) => (

                  <th
                    key={heading}
                    className="p-3 text-[#D9F99D]
                      whitespace-nowrap"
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
                  className="border-b border-white/10
                    hover:bg-white/5"
                >

                  <td className="p-3">
                    {item.date}
                  </td>

                  <td className="p-3 text-lime-300">
                    {formatPrice(item.predicted!)}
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

        <div className="grid grid-cols-1
          md:grid-cols-2 gap-4 mt-5">

          {[
            ["Current Engine", "Linear Trend Demo"],
            ["Data Source", "Synthetic Dataset"],
            ["Trained ML Model", "Pending Integration"],
            ["Backend Connection", "Not Connected"],
            ["Model Accuracy", "Not Evaluated"],
            ["Baseline", "Last Observed Price"],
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
