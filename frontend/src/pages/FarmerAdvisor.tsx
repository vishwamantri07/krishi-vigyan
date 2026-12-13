import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Brain,
  RefreshCw,
} from "lucide-react";

import GlassCard from "../components/common/GlassCard";
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale } from "../i18n/translations";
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
  return `₹${value.toLocaleString(getActiveLocale(), {
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString(getActiveLocale(), {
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
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? error.message;
  }

  return error instanceof Error
    ? error.message
    : "The requested data is unavailable.";
}

export default function FarmerAdvisor() {
  const { t } = useLanguage();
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

  const topPrice = comparisonPrices[0] ?? null;
  const tiedTopMarkets = topPrice
    ? comparisonPrices.filter((snapshot) => snapshot.price === topPrice.price)
    : [];
  const lowestPrice = comparisonPrices.at(-1) ?? null;
  const tiedLowestMarkets = lowestPrice
    ? comparisonPrices.filter(
        (snapshot) => snapshot.price === lowestPrice.price
      )
    : [];

  const marketOptions = latestPrices.map((snapshot) => snapshot.market);
  const effectiveMarket = marketOptions.includes(selectedMarket)
    ? selectedMarket
    : topPrice?.market ?? latestPrices[0]?.market ?? "";

  const selectedHistory = historyPrices
    .filter((observation) => observation.market === effectiveMarket)
    .sort((left, right) => left.date.localeCompare(right.date));
  const lastTwoHistory = selectedHistory.slice(-2);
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

  const recentSelectedHistory = selectedHistory.slice(-10).reverse();
  const notEnoughForecastHistory =
    /not enough historical data/i.test(forecastError);

  return (
    <main className="space-y-6">
      <header>
        <div>
          <div className="flex items-center gap-3">
            <Brain size={32} color="#A3E635" />
            <h1 className="text-3xl font-bold">{t("Farmer Advisor")}</h1>
          </div>
          <p className="text-[#A7B99B] mt-2">
            {t("Simple help with crop prices and market choices.")}
          </p>
        </div>
      </header>

      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">{t("Check Old Crop Prices")}</h2>
            <p className="text-sm text-[#A7B99B] mt-2">
              {t("See saved prices and how they changed over time.")}
            </p>
          </div>
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
            <label className="text-sm text-[#A7B99B]">
              {t("Crop")}
              <select
                value={selectedCrop}
                onChange={(event) => {
                  setSelectedCrop(event.target.value);
                  setSelectedMarket("");
                }}
                disabled={availableCrops.length === 0}
                className="block w-full min-w-40 mt-2 rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
              >
                {availableCrops.length === 0 ? (
                  <option value="">{t("No crops available")}</option>
                ) : (
                  availableCrops.map((crop) => (
                    <option key={crop} value={crop}>
                      {t(crop)}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className="text-sm text-[#A7B99B]">
              {t("Market")}
              <select
                value={effectiveMarket}
                onChange={(event) => setSelectedMarket(event.target.value)}
                disabled={marketOptions.length === 0}
                className="block w-full min-w-40 mt-2 rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
              >
                {marketOptions.length === 0 ? (
                  <option value="">{t("No markets available")}</option>
                ) : (
                  marketOptions.map((market) => (
                    <option key={market} value={market}>
                      {market}
                    </option>
                  ))
                )}
              </select>
            </label>
          </div>
        </div>

        {historyError && (
          <p role="alert" className="text-amber-300 text-sm mt-4">
            {t("Saved prices could not be loaded: {error}", {
              error: t(historyError),
            })}
          </p>
        )}
        {selectedTrend && (
          <p className="mt-5 rounded-xl bg-black/20 p-4 text-sm">
            {selectedTrend.changePercent > 0 ? (
              <ArrowUp className="inline text-lime-300 mr-1" size={16} />
            ) : selectedTrend.changePercent < 0 ? (
              <ArrowDown className="inline text-red-300 mr-1" size={16} />
            ) : null}
            {t(
              "The price in {market} {movement} from {previousPrice} on {previousDate} to {latestPrice} on {latestDate}.",
              {
                market: effectiveMarket,
                movement:
                  selectedTrend.changePercent > 0
                    ? t("went up")
                    : selectedTrend.changePercent < 0
                    ? t("went down")
                    : t("stayed the same"),
                previousPrice: formatPrice(selectedTrend.previous.price),
                previousDate: formatDate(selectedTrend.previous.date),
                latestPrice: formatPrice(selectedTrend.latest.price),
                latestDate: formatDate(selectedTrend.latest.date),
              }
            )}
          </p>
        )}
        {recentSelectedHistory.length === 0 ? (
          <p className="text-[#A7B99B] mt-5">
            {t("No saved earlier prices are available for this crop and market.")}
          </p>
        ) : (
          <div className="overflow-x-auto mt-5">
            <table className="w-full text-sm text-left">
              <thead className="bg-black/20">
                <tr>
                  {["Report date", "Average price per quintal", "Source"].map(
                    (heading) => (
                      <th
                        key={heading}
                        className="p-3 text-[#D9F99D] whitespace-nowrap"
                      >
                        {t(heading)}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {recentSelectedHistory.map((observation) => (
                  <tr
                    key={`${observation.market}-${observation.date}`}
                    className="border-b border-white/10"
                  >
                    <td className="p-3">{formatDate(observation.date)}</td>
                    <td className="p-3 text-lime-300">
                      {formatPrice(observation.price)}
                    </td>
                    <td className="p-3">
                      {observation.sources.join(", ") || t("Not recorded")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">{t("See Future Crop Prices")}</h2>
            <p className="text-sm text-[#A7B99B] mt-2">
              {t("Estimated prices for {crop} in {market}.", {
                crop: selectedCrop ? t(selectedCrop) : t("the selected crop"),
                market: effectiveMarket || t("the selected market"),
              })}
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
                {days} {t(days === 1 ? "day" : "days")}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-[#A7B99B] mt-3">
          {t("These are estimates, not guaranteed prices.")}
        </p>

        {forecastIsLoading ? (
          <p role="status" className="text-[#A7B99B] mt-5">
            {t("Checking available price estimates...")}
          </p>
        ) : forecastResult ? (
          <div className="overflow-x-auto mt-5">
            <table className="w-full text-sm text-left">
              <thead className="bg-black/20">
                <tr>
                  <th className="p-3 text-[#D9F99D]">{t("Expected date")}</th>
                  <th className="p-3 text-[#D9F99D]">
                    {t("Estimated price per quintal")}
                  </th>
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
                      {formatPrice(prediction.predicted_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : notEnoughForecastHistory ? (
          <p className="text-[#A7B99B] mt-5">
            {t("Not enough information to estimate a price for this crop and market.")}
          </p>
        ) : forecastError ? (
          <p role="alert" className="text-amber-300 text-sm mt-5">
            {t("Estimated prices are unavailable right now.")}
          </p>
        ) : (
          <p className="text-[#A7B99B] mt-5">
            {t("Select a crop and market with available records to see an estimate.")}
          </p>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-semibold">{t("Find the Best Market")}</h2>
        <p className="text-sm text-[#A7B99B] mt-2">
          {t("Compare actual prices for {crop} from the same report date.", {
            crop: selectedCrop ? t(selectedCrop) : t("the selected crop"),
          })}
        </p>
        {liveError && (
          <p className="text-amber-300 text-sm mt-3">
            {t("The latest price feed could not be loaded. Saved reports are shown when available.")}
          </p>
        )}
        {!topPrice || !lowestPrice ? (
          <p className="text-[#A7B99B] mt-5">
            {t("Not enough information to compare prices from the same report date.")}
          </p>
        ) : (
          <>
            <p className="text-sm text-[#A7B99B] mt-4">
              {t("Report date: {date} · {status}", {
                date: formatDate(comparisonDate),
                status:
                  comparisonStatus === "Current"
                    ? t("recent market report")
                    : t("saved market report"),
              })}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="rounded-xl border border-lime-400/20 bg-lime-400/5 p-4">
                <h3 className="font-semibold text-lime-200">
                  {t("Market with the Highest Price")}
                </h3>
                <p className="mt-2">
                  {tiedTopMarkets.map((snapshot) => snapshot.market).join(", ")}
                </p>
                <p className="text-lime-300 mt-1">
                  {formatPrice(topPrice.price)} {t("per quintal")}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <h3 className="font-semibold">{t("Market with the Lowest Price")}</h3>
                <p className="mt-2">
                  {tiedLowestMarkets
                    .map((snapshot) => snapshot.market)
                    .join(", ")}
                </p>
                <p className="text-[#A7B99B] mt-1">
                  {formatPrice(lowestPrice.price)} {t("per quintal")}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto mt-4">
              <table className="w-full text-sm text-left">
                <thead className="bg-black/20">
                  <tr>
                    {["Market", "Reported price per quintal", "Source"].map(
                      (heading) => (
                        <th
                          key={heading}
                          className="p-3 text-[#D9F99D] whitespace-nowrap"
                        >
                          {t(heading)}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {comparisonPrices.map((snapshot) => (
                    <tr
                      key={snapshot.market}
                      className="border-b border-white/10"
                    >
                      <td className="p-3">{snapshot.market}</td>
                      <td className="p-3">{formatPrice(snapshot.price)}</td>
                      <td className="p-3">
                        {snapshot.sources.join(", ") || t("Not recorded")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-[#A7B99B] mt-4">
              {t("The highest reported price does not mean the highest profit. Transport and other costs may differ.")}
            </p>
          </>
        )}
      </GlassCard>

      <GlassCard>
        <div className="flex items-center gap-3">
          <AlertTriangle size={22} className="text-amber-300" />
          <h2 className="text-xl font-semibold">{t("Market Price Alerts")}</h2>
        </div>
        <p className="text-sm text-[#A7B99B] mt-2">
          {t("These alerts show large changes between the last two saved reports. They are not live alerts.")}
        </p>
        {historyError && historyRecords.length === 0 ? (
          <p role="alert" className="text-amber-300 mt-5">
            {t("Price alerts could not be loaded.")}
          </p>
        ) : marketAlerts.length === 0 ? (
          <p className="text-[#A7B99B] mt-5">
            {t("No large price changes were found in the saved reports.")}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {marketAlerts.map((alert) => {
              const increased = alert.changePercent > 0;
              const Icon = increased ? ArrowUp : ArrowDown;
              return (
                <div
                  key={`${alert.market}-${alert.latest.date}`}
                  className="rounded-xl border border-white/10 bg-black/20 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{alert.market}</h3>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        increased ? "text-lime-300" : "text-red-300"
                      }`}
                    >
                      <Icon size={16} />
                      {t(increased ? "Up" : "Down")}{" "}
                      {Math.abs(alert.changePercent).toFixed(2)}%
                    </span>
                  </div>
                  <p className="text-sm mt-2">
                    {t("{previousPrice} on {previousDate} to {latestPrice} on {latestDate}.", {
                      previousPrice: formatPrice(alert.previous.price),
                      previousDate: formatDate(alert.previous.date),
                      latestPrice: formatPrice(alert.latest.price),
                      latestDate: formatDate(alert.latest.date),
                    })}
                  </p>
                  <p className="text-xs text-[#A7B99B] mt-2">
                    {t("Source: {source}", {
                      source:
                        alert.latest.sources.join(", ") || t("Not recorded"),
                    })}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </main>
  );
}
