import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Brain,
  ChartLine,
  MapPin,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
import {
  getHistoricalMandi,
  getLiveMandi,
  getMLForecast,
} from "../services/api";
import type {
  HistoricalMandiRecord,
  LiveMandiResponse,
  MLForecastResponse,
} from "../services/api";

const SUPPORTED_CROPS = ["Tomato", "Potato", "Onion"] as const;
const SIGNIFICANT_MOVE_PERCENT = 10;

interface DailyPrice {
  crop: string;
  market: string;
  date: string;
  price: number;
  recordCount: number;
  sources: string[];
}

interface PriceSnapshot extends DailyPrice {
  status: "Current" | "Historical";
}

interface ForecastState {
  key: string;
  status: "available" | "unavailable";
  result: MLForecastResponse | null;
  error: string;
}

function parseReportDate(value: string): string | null {
  const trimmed = value.trim();
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const dayFirstDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);

  let year: number;
  let month: number;
  let day: number;

  if (isoDate) {
    year = Number(isoDate[1]);
    month = Number(isoDate[2]);
    day = Number(isoDate[3]);
  } else if (dayFirstDate) {
    day = Number(dayFirstDate[1]);
    month = Number(dayFirstDate[2]);
    year = Number(dayFirstDate[3]);
  } else {
    return null;
  }

  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year.toString().padStart(4, "0")}-${month
    .toString()
    .padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

function parsePrice(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = typeof value === "number" ? value : Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function aggregateDailyPrices(
  records: HistoricalMandiRecord[],
  crop: string
): DailyPrice[] {
  const groups = new Map<
    string,
    {
      crop: string;
      market: string;
      date: string;
      prices: number[];
      sources: Set<string>;
    }
  >();

  records.forEach((record) => {
    if (record.crop.trim() !== crop) {
      return;
    }

    const market = record.market.trim();
    const date = parseReportDate(record.report_date);
    const price = parsePrice(record.modal_price);
    const minimum = parsePrice(record.min_price);
    const maximum = parsePrice(record.max_price);

    if (
      !market ||
      !date ||
      price === null ||
      price <= 0 ||
      (minimum !== null && price < minimum) ||
      (maximum !== null && price > maximum)
    ) {
      return;
    }

    const key = `${crop}\u0000${market}\u0000${date}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        crop,
        market,
        date,
        prices: [],
        sources: new Set<string>(),
      };
      groups.set(key, group);
    }

    group.prices.push(price);
    if (record.source?.trim()) {
      group.sources.add(record.source.trim());
    }
  });

  return Array.from(groups.values())
    .map((group) => ({
      crop: group.crop,
      market: group.market,
      date: group.date,
      price: group.prices.reduce((sum, price) => sum + price, 0) /
        group.prices.length,
      recordCount: group.prices.length,
      sources: Array.from(group.sources).sort(),
    }))
    .sort(
      (left, right) =>
        left.market.localeCompare(right.market) ||
        left.date.localeCompare(right.date)
    );
}

function latestByMarket(
  observations: DailyPrice[],
  status: PriceSnapshot["status"]
): PriceSnapshot[] {
  const latest = new Map<string, DailyPrice>();
  observations.forEach((observation) => {
    const current = latest.get(observation.market);
    if (!current || observation.date > current.date) {
      latest.set(observation.market, observation);
    }
  });

  return Array.from(latest.values())
    .map((observation) => ({ ...observation, status }))
    .sort(
      (left, right) =>
        right.price - left.price ||
        left.market.localeCompare(right.market)
    );
}

function latestCommonReportDate(observations: DailyPrice[]): string {
    const marketsByDate = new Map<string, Set<string>>();
    observations.forEach((observation) => {
      const markets = marketsByDate.get(observation.date) ?? new Set<string>();
      markets.add(observation.market);
      marketsByDate.set(observation.date, markets);
    });

    return Array.from(marketsByDate.entries())
      .filter(([, markets]) => markets.size >= 2)
      .map(([date]) => date)
      .sort((left, right) => right.localeCompare(left))[0] ?? "";
}

function formatPrice(value: number): string {
  return `₹${value.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function liveRowsAsHistory(liveData: LiveMandiResponse | null) {
  return (liveData?.report ?? []).flatMap((combination) =>
    combination.records
      .filter((record) => record.fresh)
      .map((record) => ({
        crop: record.crop,
        market: record.market,
        location: record.location,
        report_date: record.report_date,
        min_price: record.min_price,
        max_price: record.max_price,
        modal_price: record.modal_price,
        arrival_quantity: record.arrival_quantity,
        source: record.source,
      }))
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The requested data is unavailable.";
}

export default function FarmerAdvisor() {
  const [historyRecords, setHistoryRecords] = useState<
    HistoricalMandiRecord[]
  >([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [liveData, setLiveData] = useState<LiveMandiResponse | null>(null);
  const [liveError, setLiveError] = useState("");
  const [selectedCrop, setSelectedCrop] = useState("");
  const [selectedMarket, setSelectedMarket] = useState("");
  const [horizon, setHorizon] = useState(3);
  const [forecastState, setForecastState] = useState<ForecastState>({
    key: "",
    status: "unavailable",
    result: null,
    error: "",
  });

  useEffect(() => {
    let active = true;

    getHistoricalMandi()
      .then((records) => {
        if (active) {
          setHistoryRecords(records);
          const availableCrops = SUPPORTED_CROPS.filter((crop) =>
            records.some((record) => record.crop.trim() === crop)
          );
          setSelectedCrop((currentCrop) =>
            availableCrops.includes(
              currentCrop as (typeof SUPPORTED_CROPS)[number]
            )
              ? currentCrop
              : availableCrops[0] ?? ""
          );
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setHistoryError(errorMessage(error));
        }
      })
      .finally(() => {
        if (active) {
          setHistoryLoading(false);
        }
      });

    getLiveMandi()
      .then((data) => {
        if (active) {
          setLiveData(data);
          setLiveError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLiveError(errorMessage(error));
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const availableCrops = useMemo(
    () =>
      SUPPORTED_CROPS.filter((crop) =>
        historyRecords.some((record) => record.crop.trim() === crop)
      ),
    [historyRecords]
  );

  const historyPrices = useMemo(
    () => aggregateDailyPrices(historyRecords, selectedCrop),
    [historyRecords, selectedCrop]
  );

  const historicalLatest = useMemo(
    () => latestByMarket(historyPrices, "Historical"),
    [historyPrices]
  );

  const currentPrices = useMemo(
    () =>
      aggregateDailyPrices(
        liveRowsAsHistory(liveData),
        selectedCrop
      ),
    [liveData, selectedCrop]
  );

  const currentLatest = useMemo(
    () => latestByMarket(currentPrices, "Current"),
    [currentPrices]
  );

  const latestPrices = useMemo(() => {
    const latestByName = new Map<string, PriceSnapshot>();
    historicalLatest.forEach((snapshot) =>
      latestByName.set(snapshot.market, snapshot)
    );
    currentLatest.forEach((snapshot) =>
      latestByName.set(snapshot.market, snapshot)
    );
    return Array.from(latestByName.values()).sort(
      (left, right) =>
        right.price - left.price ||
        left.market.localeCompare(right.market)
    );
  }, [historicalLatest, currentLatest]);

  const currentComparisonDate = latestCommonReportDate(currentPrices);
  const historicalComparisonDate = latestCommonReportDate(historyPrices);
  const comparisonStatus = currentComparisonDate ? "Current" : "Historical";
  const comparisonDate =
    currentComparisonDate || historicalComparisonDate;
  const comparisonPrices = currentComparisonDate
    ? currentPrices
        .filter((observation) => observation.date === currentComparisonDate)
        .map((observation) => ({
          ...observation,
          status: "Current" as const,
        }))
    : historicalComparisonDate
    ? historyPrices
        .filter((observation) => observation.date === historicalComparisonDate)
        .map((observation) => ({
          ...observation,
          status: "Historical" as const,
        }))
    : [];
  comparisonPrices.sort(
    (left, right) =>
      right.price - left.price ||
      left.market.localeCompare(right.market)
  );

  const comparisonPricesByMarket = new Map(
    comparisonPrices.map((snapshot) => [snapshot.market, snapshot])
  );
  const topPrice = comparisonPrices[0] ?? null;
  const tiedTopMarkets = topPrice
    ? comparisonPrices.filter((snapshot) => snapshot.price === topPrice.price)
    : [];
  const nextMarketPrice = comparisonPrices[1] ?? null;
  const priceDifference =
    topPrice && nextMarketPrice
      ? topPrice.price - nextMarketPrice.price
      : null;

  const marketOptions = latestPrices.map((snapshot) => snapshot.market);
  const effectiveMarket = marketOptions.includes(selectedMarket)
    ? selectedMarket
    : topPrice?.market ?? latestPrices[0]?.market ?? "";

  const selectedHistory = historyPrices
    .filter((observation) => observation.market === effectiveMarket)
    .sort((left, right) => left.date.localeCompare(right.date));
  const lastTwoHistory = selectedHistory.slice(-2);
  const latestSelectedPrice = selectedHistory.at(-1) ?? null;
  const selectedTrend =
    lastTwoHistory.length === 2
      ? {
          previous: lastTwoHistory[0],
          latest: lastTwoHistory[1],
          changePercent:
            ((lastTwoHistory[1].price - lastTwoHistory[0].price) /
              lastTwoHistory[0].price) *
            100,
        }
      : null;

  const marketAlerts = useMemo(() => {
    const markets = Array.from(
      new Set(historyPrices.map((observation) => observation.market))
    );
    return markets
      .flatMap((market) => {
        const observations = historyPrices
          .filter((observation) => observation.market === market)
          .sort((left, right) => left.date.localeCompare(right.date));
        if (observations.length < 2) {
          return [];
        }

        const previous = observations[observations.length - 2];
        const latest = observations[observations.length - 1];
        const changePercent =
          ((latest.price - previous.price) / previous.price) * 100;
        if (Math.abs(changePercent) < SIGNIFICANT_MOVE_PERCENT) {
          return [];
        }

        return [{ market, previous, latest, changePercent }];
      })
      .sort(
        (left, right) =>
          Math.abs(right.changePercent) - Math.abs(left.changePercent)
      );
  }, [historyPrices]);

  const forecastKey = `${selectedCrop}|${effectiveMarket}|${horizon}`;

  useEffect(() => {
    if (!selectedCrop || !effectiveMarket) {
      return;
    }

    let active = true;
    getMLForecast({
      commodity: selectedCrop,
      market: effectiveMarket,
      horizon,
    })
      .then((result) => {
        const valid =
          result.success &&
          result.commodity === selectedCrop &&
          result.market === effectiveMarket &&
          result.horizon === horizon &&
          Boolean(result.model) &&
          Array.isArray(result.predictions) &&
          result.predictions.length === horizon &&
          result.predictions.every(
            (prediction) =>
              /^\d{4}-\d{2}-\d{2}$/.test(prediction.date) &&
              Number.isFinite(prediction.predicted_price) &&
              prediction.predicted_price > 0
          );

        if (!valid) {
          throw new Error(
            "The forecast API did not return valid predictions for this market."
          );
        }

        if (active) {
          setForecastState({
            key: forecastKey,
            status: "available",
            result,
            error: "",
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setForecastState({
            key: forecastKey,
            status: "unavailable",
            result: null,
            error: errorMessage(error),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [effectiveMarket, forecastKey, horizon, selectedCrop]);

  const forecastMatchesSelection =
    forecastState.key === forecastKey &&
    forecastState.status === "available" &&
    forecastState.result !== null;
  const forecastResult = forecastMatchesSelection
    ? forecastState.result
    : null;
  const forecastIsLoading =
    Boolean(selectedCrop && effectiveMarket) &&
    forecastState.key !== forecastKey;
  const forecastError =
    forecastState.key === forecastKey &&
    forecastState.status === "unavailable"
      ? forecastState.error
      : "";

  const chartData = [
    ...selectedHistory.slice(-30).map((observation) => ({
      date: observation.date,
      historical: observation.price,
    })),
    ...(forecastResult?.predictions.map((prediction) => ({
      date: prediction.date,
      predicted: prediction.predicted_price,
    })) ?? []),
  ];

  const liveRefreshDate = liveData?.last_refresh_time
    ? new Date(liveData.last_refresh_time).toLocaleString("en-IN")
    : "";
  const dataSources = Array.from(
    new Set(
      latestPrices.flatMap((snapshot) => snapshot.sources)
    )
  ).sort();

  if (historyLoading) {
    return (
      <main className="p-8 text-center">
        <RefreshCw
          className="animate-spin mx-auto mb-4"
          size={32}
          color="#A3E635"
        />
        <h1 className="text-xl font-semibold">
          Loading recorded crop prices...
        </h1>
      </main>
    );
  }

  if (historyError && historyRecords.length === 0) {
    return (
      <main className="space-y-5">
        <GlassCard>
          <h1 className="text-3xl font-bold">
            Farmer Decision Assistant
          </h1>
          <p role="alert" className="text-red-400 mt-4">
            Unable to retrieve historical price records: {historyError}
          </p>
        </GlassCard>
      </main>
    );
  }

  const finalPrediction =
    forecastResult?.predictions[
      forecastResult.predictions.length - 1
    ];
  const forecastChangePercent =
    finalPrediction && latestSelectedPrice
      ? ((finalPrediction.predicted_price - latestSelectedPrice.price) /
          latestSelectedPrice.price) *
        100
      : null;

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Brain size={32} color="#A3E635" />
            <h1 className="text-3xl font-bold">
              Farmer Decision Assistant
            </h1>
          </div>
          <p className="text-[#A7B99B] mt-2">
            Compare recorded crop prices and review data-backed signals.
          </p>
        </div>

        <label className="block text-[#A7B99B]">
          Select crop
          <select
            value={selectedCrop}
            onChange={(event) => {
              setSelectedCrop(event.target.value);
              setSelectedMarket("");
            }}
            disabled={availableCrops.length === 0}
            className="block w-full mt-2 rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
          >
            {availableCrops.map((crop) => (
              <option key={crop} value={crop}>
                {crop}
              </option>
            ))}
          </select>
        </label>
      </section>

      {liveError && (
        <GlassCard>
          <p className="text-amber-300 text-sm">
            Current market feed unavailable ({liveError}). Historical SQLite
            prices remain available and are labeled as historical.
          </p>
        </GlassCard>
      )}

      {historyError && historyRecords.length > 0 && (
        <GlassCard>
          <p className="text-amber-300 text-sm">
            Historical refresh failed ({historyError}); previously loaded
            data remains visible.
          </p>
        </GlassCard>
      )}

      {availableCrops.length === 0 ? (
        <GlassCard>
          <h2 className="text-xl font-semibold">
            No supported crop price records found
          </h2>
          <p className="text-[#A7B99B] mt-3">
            The history API contains no Tomato, Potato, or Onion price records
            with valid reporting dates and modal prices.
          </p>
        </GlassCard>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Markets with recorded prices"
              value={String(marketOptions.length)}
              subtitle={selectedCrop}
              icon={MapPin}
            />
            <StatCard
              title="Highest comparable price"
              value={topPrice ? `${formatPrice(topPrice.price)}/q` : "Unavailable"}
              subtitle={
                topPrice
                  ? `${comparisonStatus} report · ${formatDate(comparisonDate)}`
                  : "No same-date prices from two markets"
              }
              icon={TrendingUp}
              color="#A3E635"
            />
            <StatCard
              title="Difference to next market"
              value={
                priceDifference === null
                  ? "Unavailable"
                  : `${formatPrice(priceDifference)}/q`
              }
              subtitle="Price difference only; not profit"
              icon={ChartLine}
              color="#60A5FA"
            />
            <StatCard
              title="Significant historical alerts"
              value={String(marketAlerts.length)}
              subtitle={`At least ±${SIGNIFICANT_MOVE_PERCENT}% vs prior report`}
              icon={AlertTriangle}
              color="#FBBF24"
            />
          </section>

          <GlassCard>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">
                  Market price comparison
                </h2>
                <p className="text-sm text-[#A7B99B] mt-2">
                  The suggestion uses the latest reporting date with valid
                  {` ${selectedCrop}`} prices in at least two markets. Latest
                  individual records are also shown for context.
                </p>
              </div>
              <p className="text-xs text-[#A7B99B]">
                Prices are historical records or fresh reports, not guaranteed
                sale prices.
              </p>
            </div>

            {latestPrices.length === 0 ? (
              <p className="text-[#A7B99B] mt-5">
                No valid {selectedCrop} market prices are available.
              </p>
            ) : (
              <div className="overflow-x-auto mt-5">
                <table className="w-full text-sm text-left">
                  <thead className="bg-black/20">
                    <tr>
                      {[
                        "Market",
                        "Latest available price",
                        "Latest reporting date",
                        "Latest record status",
                        "Price on comparable date",
                        "Source",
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
                    {latestPrices.map((snapshot, index) => (
                      <tr
                        key={snapshot.market}
                        className="border-b border-white/10"
                      >
                        <td className="p-3">
                          <span className="flex items-center gap-2">
                            {index === 0 && (
                              <TrendingUp
                                size={16}
                                className="text-lime-300"
                              />
                            )}
                            {snapshot.market}
                          </span>
                        </td>
                        <td className="p-3 text-lime-300">
                          {formatPrice(snapshot.price)}/quintal
                        </td>
                        <td className="p-3">{formatDate(snapshot.date)}</td>
                        <td className="p-3">{snapshot.status}</td>
                        <td className="p-3">
                          {comparisonPricesByMarket.has(snapshot.market)
                            ? `${formatPrice(
                                comparisonPricesByMarket.get(snapshot.market)!
                                  .price
                              )}/quintal`
                            : "No report on comparable date"}
                        </td>
                        <td className="p-3">
                          {snapshot.sources.join(", ") ||
                            "Source not recorded"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!topPrice && latestPrices.length > 0 && (
              <p className="text-amber-300 text-sm mt-4">
                No same-date prices from at least two markets are available.
                Individual latest records are shown, but a best-market price
                comparison is not made.
              </p>
            )}

            {topPrice && (
              <div className="mt-5 rounded-xl border border-lime-400/20 bg-lime-400/5 p-4">
                <h3 className="font-semibold text-lime-200">
                  Highest price on the latest comparable report date
                </h3>
                <p className="text-sm text-[#A7B99B] mt-2">
                  {tiedTopMarkets.map((snapshot) => snapshot.market).join(", ")}{" "}
                  recorded {formatPrice(topPrice.price)}/quintal on{" "}
                  {formatDate(comparisonDate)}.
                  {priceDifference !== null && nextMarketPrice && (
                    <>
                      {" "}The difference to {nextMarketPrice.market} is{" "}
                      {formatPrice(priceDifference)}/quintal.
                    </>
                  )}
                  {" "}This same-date price comparison is not a profit or
                  transport-adjusted recommendation.
                </p>
              </div>
            )}
          </GlassCard>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <GlassCard>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold">
                    Selling advice from recorded data
                  </h2>
                  <p className="text-sm text-[#A7B99B] mt-2">
                    Consider the latest reported price and historical movement;
                    confirm the price with the market before selling.
                  </p>
                </div>
                <label className="text-sm text-[#A7B99B]">
                  Market for trend and forecast
                  <select
                    value={effectiveMarket}
                    onChange={(event) => setSelectedMarket(event.target.value)}
                    className="block w-full mt-2 rounded-xl p-2.5 bg-[#20331A] border border-lime-400/20 text-white"
                  >
                    {marketOptions.map((market) => (
                      <option key={market} value={market}>
                        {market}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {topPrice ? (
                <div className="mt-5 space-y-4 text-sm">
                  <p>
                    <strong className="text-lime-200">
                      Market comparison:
                    </strong>{" "}
                    {tiedTopMarkets.map((snapshot) => snapshot.market).join(", ")}{" "}
                    has the highest comparable recorded price at{" "}
                    {formatPrice(topPrice.price)}/quintal on{" "}
                    {formatDate(comparisonDate)}. The difference to the next
                    market is{" "}
                    {priceDifference === null
                      ? "unavailable because only one market has a report on that date."
                      : `${formatPrice(priceDifference)}/quintal.`}
                  </p>
                  {selectedTrend ? (
                    <p>
                      <strong className="text-lime-200">
                        Historical movement at {effectiveMarket}:
                      </strong>{" "}
                      {formatPrice(selectedTrend.previous.price)} on{" "}
                      {formatDate(selectedTrend.previous.date)} to{" "}
                      {formatPrice(selectedTrend.latest.price)} on{" "}
                      {formatDate(selectedTrend.latest.date)} (
                      {selectedTrend.changePercent >= 0 ? "+" : ""}
                      {selectedTrend.changePercent.toFixed(2)}%). This describes
                      recorded movement, not a future guarantee.
                    </p>
                  ) : (
                    <p className="text-[#A7B99B]">
                      At least two historical price dates are needed to
                      describe a trend for {effectiveMarket || "this market"}.
                    </p>
                  )}
                  <p className="text-xs text-[#A7B99B]">
                    Price differences exclude transport, handling, spoilage,
                    and other selling costs. No market is identified as most
                    profitable.
                  </p>
                </div>
              ) : (
                <p className="text-[#A7B99B] mt-5">
                  No market recommendation is available without a valid
                  recorded price.
                </p>
              )}
            </GlassCard>

            <GlassCard>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold">
                    Price forecast
                  </h2>
                  <p className="text-sm text-[#A7B99B] mt-2">
                    Trained model output is shown only after a valid API
                    response.
                  </p>
                </div>
                <div className="flex gap-2">
                  {[1, 3, 7].map((days) => (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={horizon === days}
                      onClick={() => setHorizon(days)}
                      className={`rounded-lg px-3 py-2 text-sm ${
                        horizon === days
                          ? "bg-lime-400 text-black font-semibold"
                          : "bg-black/20 border border-white/10"
                      }`}
                    >
                      {days}d
                    </button>
                  ))}
                </div>
              </div>

              {forecastIsLoading ? (
                <p className="text-[#A7B99B] mt-5">
                  Checking the trained-model forecast for {effectiveMarket}...
                </p>
              ) : forecastResult && finalPrediction ? (
                <div className="mt-5 space-y-3">
                  <p className="text-xs text-violet-300">
                    Predicted · {forecastResult.model} ·{" "}
                    {forecastResult.source}
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-black/20">
                        <tr>
                          <th className="p-3 text-[#D9F99D]">Forecast date</th>
                          <th className="p-3 text-[#D9F99D]">
                            Estimated price
                          </th>
                          <th className="p-3 text-[#D9F99D]">Type</th>
                        </tr>
                      </thead>
                      <tbody>
                        {forecastResult.predictions.map((prediction) => (
                          <tr
                            key={prediction.date}
                            className="border-b border-white/10"
                          >
                            <td className="p-3">{formatDate(prediction.date)}</td>
                            <td className="p-3 text-violet-300">
                              {formatPrice(prediction.predicted_price)}/quintal
                            </td>
                            <td className="p-3">Model estimate</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {forecastChangePercent !== null && latestSelectedPrice && (
                    <p className="text-sm text-[#A7B99B]">
                      Last actual price: {formatPrice(latestSelectedPrice.price)}
                      on {formatDate(latestSelectedPrice.date)}. The final
                      model estimate is{" "}
                      {forecastChangePercent >= 0 ? "+" : ""}
                      {forecastChangePercent.toFixed(2)}% from that record.
                    </p>
                  )}
                  <p className="text-xs text-[#A7B99B]">
                    These are predicted values, not observed market prices,
                    guaranteed selling prices, or confidence intervals.
                  </p>
                </div>
              ) : (
                <p className="text-amber-300 text-sm mt-5">
                  No forecast shown for {effectiveMarket || "this market"}:{" "}
                  {forecastError ||
                    "the model is still being checked or no valid response is available."}
                </p>
              )}
            </GlassCard>
          </section>

          <GlassCard>
            <div className="flex items-center gap-3">
              <AlertTriangle size={22} className="text-amber-300" />
              <h2 className="text-xl font-semibold">
                Historical market alerts
              </h2>
            </div>
            <p className="text-sm text-[#A7B99B] mt-2">
              Alerts compare each market&apos;s two latest available historical
              daily averages. A move of at least{" "}
              {SIGNIFICANT_MOVE_PERCENT}% is flagged; it is not a live alert.
            </p>

            {marketAlerts.length === 0 ? (
              <p className="text-[#A7B99B] mt-5">
                No market has a recorded move of at least{" "}
                {SIGNIFICANT_MOVE_PERCENT}% between its latest two available
                reports, or there are too few records to compare.
              </p>
            ) : (
              <div className="overflow-x-auto mt-5">
                <table className="w-full text-sm text-left">
                  <thead className="bg-black/20">
                    <tr>
                      {[
                        "Market",
                        "Previous report",
                        "Latest report",
                        "Recorded change",
                        "Source",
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
                    {marketAlerts.map((alert) => {
                      const increased = alert.changePercent > 0;
                      const Icon = increased ? ArrowUp : ArrowDown;
                      return (
                        <tr
                          key={`${alert.market}-${alert.latest.date}`}
                          className="border-b border-white/10"
                        >
                          <td className="p-3">{alert.market}</td>
                          <td className="p-3">
                            {formatPrice(alert.previous.price)} ·{" "}
                            {formatDate(alert.previous.date)}
                          </td>
                          <td className="p-3">
                            {formatPrice(alert.latest.price)} ·{" "}
                            {formatDate(alert.latest.date)}
                          </td>
                          <td
                            className={`p-3 ${
                              increased ? "text-lime-300" : "text-red-300"
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              <Icon size={16} />
                              {increased ? "+" : ""}
                              {alert.changePercent.toFixed(2)}%
                            </span>
                          </td>
                          <td className="p-3">
                            {alert.latest.sources.join(", ") ||
                              "Source not recorded"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>

          <GlassCard>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-semibold">
                  Recorded price trend · {effectiveMarket}
                </h2>
                <p className="text-sm text-[#A7B99B] mt-2">
                  Historical database observations and model estimates are
                  plotted separately.
                </p>
              </div>
              {forecastResult && (
                <span className="text-xs text-violet-300">
                  Predicted values · {forecastResult.model}
                </span>
              )}
            </div>

            {chartData.length === 0 ? (
              <p className="text-[#A7B99B]">
                No price observations are available to chart for this market.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={chartData}>
                  <CartesianGrid stroke="#405436" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    stroke="#A7B99B"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(value: string) => value.slice(5)}
                  />
                  <YAxis
                    stroke="#A7B99B"
                    domain={["auto", "auto"]}
                    tickFormatter={(value: number) => `₹${value}`}
                  />
                  <Tooltip
                    labelFormatter={(value) => formatDate(String(value))}
                    formatter={(value, name) => [
                      typeof value === "number"
                        ? `${formatPrice(value)}/quintal`
                        : "No record",
                      name,
                    ]}
                    contentStyle={{
                      background: "#20331A",
                      border: "1px solid #405436",
                      borderRadius: "12px",
                      color: "#F5F7EF",
                    }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="historical"
                    name="Historical recorded price"
                    stroke="#A3E635"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                  />
                  {forecastResult && (
                    <Line
                      type="monotone"
                      dataKey="predicted"
                      name="Predicted ML estimate"
                      stroke="#C084FC"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      connectNulls={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            )}
          </GlassCard>

          <GlassCard>
            <h2 className="text-xl font-semibold">Data transparency</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-sm">
              <p>
                <span className="text-[#A7B99B]">Historical source: </span>
                SQLite <code>mandi_prices</code> via Flask{" "}
                <code>/api/history</code>
              </p>
              <p>
                <span className="text-[#A7B99B]">Recorded providers: </span>
                {dataSources.join(", ") || "Not recorded in source rows"}
              </p>
              <p>
                <span className="text-[#A7B99B]">Live feed: </span>
                {liveData
                  ? `data.gov.in checked${liveRefreshDate ? ` at ${liveRefreshDate}` : ""}; only backend-marked fresh records are labeled current`
                  : "Unavailable; no historical record is relabeled as current"}
              </p>
              <p>
                <span className="text-[#A7B99B]">Forecast source: </span>
                {forecastResult
                  ? `${forecastResult.model} · predicted`
                  : "No valid prediction returned"}
              </p>
            </div>
            <p className="text-xs text-[#A7B99B] mt-4">
              Prices are averaged across valid variety/grade records for each
              crop, market, and reporting date. Best-market suggestions use
              the latest shared report date with at least two market prices;
              individual latest records are listed separately. Price
              differences do not include transport costs or prove demand. No
              forecast is shown unless the backend returns a valid model
              response.
            </p>
          </GlassCard>
        </>
      )}
    </main>
  );
}
