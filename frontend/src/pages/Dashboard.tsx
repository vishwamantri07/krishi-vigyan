import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  IndianRupee,
  TrendingDown,
  Package,
  MapPin,
  ArrowRight,
} from "lucide-react";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale } from "../i18n/translations";
import {
  getHistoricalMandi,
  getLiveMandi,
} from "../services/api";
import type {
  HistoricalMandiRecord,
  LiveMandiResponse,
} from "../services/api";

function formatMandiValue(value: number | string | null) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? numericValue.toLocaleString(getActiveLocale(), {
        maximumFractionDigits: 2,
      })
    : "No records found";
}

function parseReportDate(value: string) {
  const text = value.trim();
  const isoDate = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text);
  const dayFirstDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);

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

function formatReportDate(value: string) {
  const parsed = parseReportDate(value);
  if (!parsed) return value;
  return new Date(`${parsed}T00:00:00Z`).toLocaleDateString(
    getActiveLocale(),
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
  );
}

export default function Dashboard() {
  const { t } = useLanguage();
  const [crop, setCrop] = useState("Tomato");

  // Live mandi API state
  const [liveData, setLiveData] = useState<LiveMandiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveError, setLiveError] = useState("");
  const [historyState, setHistoryState] = useState<{
    crop: string;
    records: HistoricalMandiRecord[];
    error: string;
  }>({ crop: "", records: [], error: "" });

  // Fetch mandi data from Flask backend
  const fetchLiveData = async () => {
    try {
      setLoading(true);
      setLiveError("");

      const result = await getLiveMandi();
      console.log("LIVE MANDI DATA:", result);
      setLiveData(result);
    } catch (error) {
      console.error("Live mandi API error:", error);
      setLiveError("Unable to fetch mandi data. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Load data when dashboard opens
  useEffect(() => {
    let active = true;

    getLiveMandi()
      .then((result) => {
        if (active) {
          setLiveData(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Live mandi API error:", error);
          setLiveError("Unable to fetch mandi data. Please try again.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    getHistoricalMandi(crop)
      .then((records) => {
        if (active) {
          setHistoryState({ crop, records, error: "" });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Historical mandi API error:", error);
          setHistoryState({
            crop,
            records: [],
            error: "Unable to fetch historical mandi data. Please try again.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [crop]);

  const historyRecords =
    historyState.crop === crop ? historyState.records : [];
  const historyError =
    historyState.crop === crop ? historyState.error : "";
  const historyLoading = historyState.crop !== crop;

  // Filter records according to selected crop
  const selectedCropRecords =
    liveData?.report
      .filter(
        (item) =>
          item.crop === crop &&
          item.latest_record &&
          Number.isFinite(Number(item.latest_record.modal_price)) &&
          Number(item.latest_record.modal_price) > 0
      )
      .map((item) => item.latest_record!) ?? [];

  const pricesByDate = new Map<
    string,
    { total: number; count: number }
  >();

  historyRecords.forEach((record) => {
    const price = Number(record.modal_price);

    if (
      !record.report_date ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      return;
    }

    const daily = pricesByDate.get(record.report_date) ?? {
      total: 0,
      count: 0,
    };
    daily.total += price;
    daily.count += 1;
    pricesByDate.set(record.report_date, daily);
  });

  const prices = Array.from(pricesByDate.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, daily]) => ({
      date,
      price: daily.total / daily.count,
    }));

  const monthlyPriceTotals = new Map<
    string,
    { year: number; month: number; total: number; count: number }
  >();

  historyRecords.forEach((record) => {
    const reportDate = parseReportDate(record.report_date);
    const price = Number(record.modal_price);
    const minimum =
      record.min_price === null || record.min_price === ""
        ? null
        : Number(record.min_price);
    const maximum =
      record.max_price === null || record.max_price === ""
        ? null
        : Number(record.max_price);

    if (
      record.crop.trim() !== crop ||
      reportDate === null ||
      !Number.isFinite(price) ||
      price <= 0 ||
      (minimum !== null &&
        Number.isFinite(minimum) &&
        price < minimum) ||
      (maximum !== null &&
        Number.isFinite(maximum) &&
        price > maximum)
    ) {
      return;
    }

    const year = Number(reportDate.slice(0, 4));
    const month = Number(reportDate.slice(5, 7));
    const monthKey = reportDate.slice(0, 7);
    const monthly = monthlyPriceTotals.get(monthKey) ?? {
      year,
      month,
      total: 0,
      count: 0,
    };
    monthly.total += price;
    monthly.count += 1;
    monthlyPriceTotals.set(monthKey, monthly);
  });

  const availableYears = Array.from(
    new Set(
      Array.from(monthlyPriceTotals.values(), (monthly) => monthly.year)
    )
  )
    .sort((left, right) => left - right)
    .slice(-3);
  const selectedYears = new Set(availableYears);
  const monthlyPrices = Array.from(monthlyPriceTotals.values())
    .filter((monthly) => selectedYears.has(monthly.year))
    .sort(
      (left, right) =>
        left.year - right.year || left.month - right.month
    )
    .map((monthly) => {
      const monthDate = new Date(
        Date.UTC(monthly.year, monthly.month - 1, 1)
      );
      return {
        month: `${monthly.year}-${String(monthly.month).padStart(2, "0")}`,
        monthLabel: monthDate.toLocaleDateString(getActiveLocale(), {
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }),
        averagePrice: Number(
          (monthly.total / monthly.count).toFixed(2)
        ),
      };
    });

  const currentModalPrice =
    selectedCropRecords.length > 0
      ? selectedCropRecords.reduce(
          (total, record) => total + Number(record.modal_price),
          0
        ) / selectedCropRecords.length
      : null;

  const priceTrend =
    prices.length > 1 && prices[0].price > 0
      ? ((prices[prices.length - 1].price - prices[0].price) /
          prices[0].price) *
        100
      : null;

  const arrivalRecords = selectedCropRecords.filter(
    (record) =>
      record.arrival_quantity !== null &&
      Number.isFinite(Number(record.arrival_quantity))
  );
  const recordedArrivals =
    arrivalRecords.length > 0
      ? arrivalRecords.reduce(
          (total, record) =>
            total + Number(record.arrival_quantity),
          0
        )
      : null;

  const highestPriceRecord = selectedCropRecords.reduce<
    (typeof selectedCropRecords)[number] | null
  >(
    (highest, record) =>
      !highest ||
      Number(record.modal_price) > Number(highest.modal_price)
        ? record
        : highest,
    null
  );

  return (
    <main className="space-y-6">

      {/* Dashboard Header */}
      <section className="flex flex-wrap justify-between items-center gap-4">

        <div>
          <p className="text-[#A3E635] text-sm">
            {t("AGRICULTURAL INTELLIGENCE PLATFORM")}
          </p>

          <h1 className="text-3xl md:text-4xl font-bold mt-2">
            {t("Home")}
          </h1>

          <p className="text-[#D9F99D] mt-2">
            {t("Predict. Prevent. Optimize.")}
          </p>

        </div>

        <select
          aria-label={t("Select crop")}
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
          className="rounded-lg p-2 bg-[#20331A] border border-[#405436]"
        >
          <option value="Tomato">{t("Tomato")}</option>
          <option value="Onion">{t("Onion")}</option>
          <option value="Potato">{t("Potato")}</option>
        </select>

      </section>

      {/* LIVE MANDI PRICES */}
      <GlassCard>

        <div className="flex flex-wrap justify-between items-center gap-3 mb-5">

          <div>
            <h2 className="text-xl font-semibold">
              {t("Live Market Prices")}
            </h2>

            <p className="text-sm text-[#A7B99B] mt-1">
              {t("Latest available government mandi price reports")}
            </p>

            {liveData?.last_refresh_time && (
              <p className="text-xs text-[#A7B99B] mt-2">
                {t("Last fetched: {date}", {
                  date: new Date(liveData.last_refresh_time).toLocaleString(
                    getActiveLocale()
                  ),
                })}
              </p>
            )}
          </div>

          <button
            onClick={fetchLiveData}
            disabled={loading}
            className="primary-button disabled:opacity-50"
          >
            {loading ? t("Loading...") : t("Update Prices")}
          </button>

        </div>

        {liveError && (
          <p className="text-red-400 mb-4">
            {t(liveError)}
          </p>
        )}

        {loading && !liveData && (
          <p className="text-[#A7B99B]">
            {t("Fetching mandi prices...")}
          </p>
        )}

        {liveData && selectedCropRecords.length === 0 && (
          <p className="text-[#A7B99B]">
            {t("No records found for {crop}.", { crop: t(crop) })}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">

          {selectedCropRecords.map((record, index) => (
            <div
              key={`${record.market}-${record.report_date}-${index}`}
              className="bg-black/20 rounded-xl p-4 border border-[#405436]"
            >

              <div className="flex justify-between items-center gap-2">

                <h3 className="font-semibold">
                  {record.market}
                </h3>

                <span
                  className={`text-xs px-2 py-1 rounded ${
                    record.fresh
                      ? "bg-green-900/50 text-green-300"
                      : "bg-amber-900/50 text-amber-300"
                  }`}
                >
                  {record.fresh ? t("Recent Price") : t("Old Price")}
                </span>

              </div>

              <p className="text-sm text-[#A7B99B] mt-1">
                {record.district}
              </p>

              <p className="text-2xl font-bold text-[#A3E635] mt-4">
                ₹{t(formatMandiValue(record.modal_price))}

                <span className="text-xs text-[#A7B99B]">
                  {" "}{t("/ quintal")}
                </span>
              </p>

              <div className="grid grid-cols-2 gap-2 mt-4 text-sm">

                <p>
                  {t("Lowest Price")}
                  <br />
                  ₹{t(formatMandiValue(record.min_price))}
                </p>

                <p>
                  {t("Highest Price")}
                  <br />
                  ₹{t(formatMandiValue(record.max_price))}
                </p>

              </div>

              <p className="text-xs text-[#A7B99B] mt-4">
                {t("Market report date: {date}", { date: formatReportDate(record.report_date) })}
              </p>

              <p className="text-xs text-[#A7B99B]">
                {t("Source: {source}", { source: record.source })}
              </p>

            </div>
          ))}

        </div>

        {liveData && (
          <p className="text-xs text-[#A7B99B] mt-4">
            {t("{count} available combinations", {
              count: liveData.available_combinations,
            })}
            {" · "}
            {t("{count} fresh combinations", {
              count: liveData.fresh_combinations,
            })}
          </p>
        )}

      </GlassCard>

      {/* EXISTING STAT CARDS */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <StatCard
          title={t("Common Selling Price")}
          value={
            currentModalPrice === null
              ? t("No records found")
              : `₹${currentModalPrice.toLocaleString(getActiveLocale(), {
                  maximumFractionDigits: 2,
                })}/q`
          }
          subtitle={t("Average latest reported common selling price")}
          icon={IndianRupee}
        />

        <StatCard
          title={t("Price Trend")}
          value={
            priceTrend === null
              ? t("No historical data available")
              : `${priceTrend >= 0 ? "+" : ""}${priceTrend.toFixed(2)}%`
          }
          subtitle={t("Change across available historical dates")}
          icon={TrendingDown}
          color="#F87171"
        />

        <StatCard
          title={t("Recorded Arrivals")}
          value={
            recordedArrivals === null
              ? t("No records found")
              : `${recordedArrivals.toLocaleString(getActiveLocale())} q`
          }
          subtitle={t("From latest available market reports")}
          icon={Package}
          color="#FBBF24"
        />

        <StatCard
          title={t("Highest Market Price")}
          value={highestPriceRecord?.market ?? t("No records found")}
          subtitle={
            highestPriceRecord
              ? `₹${t(formatMandiValue(highestPriceRecord.modal_price))}/q`
              : t("From latest available market reports")
          }
          icon={MapPin}
        />

      </section>

      {/* CROP PRICE HISTORY */}
      <GlassCard>

          <h2 className="text-xl font-semibold">
            {t("Crop Price History")}
          </h2>

          <p className="text-sm text-[#A7B99B] mb-5">
            {t("Monthly average reported modal price for {crop}", {
              crop: t(crop),
            })}
            {availableYears.length > 0 &&
              ` · ${t("Years")}: ${availableYears.join(", ")}`}
          </p>

          {historyError ? (
            <p role="alert" className="text-red-400 py-12 text-center">
              {t("Unable to load historical prices. Please try again.")}
            </p>
          ) : historyLoading ? (
            <p role="status" className="text-[#A7B99B] py-12 text-center">
              {t("Loading historical prices...")}
            </p>
          ) : monthlyPrices.length === 0 ? (
            <p className="text-[#A7B99B] py-12 text-center">
              {t("No historical price records found for this crop. Please select another crop.")}
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={340}>
              <LineChart
                data={monthlyPrices}
                margin={{ top: 12, right: 24, bottom: 32, left: 18 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#405436"
                />
                <XAxis
                  dataKey="monthLabel"
                  stroke="#A7B99B"
                  interval="preserveStartEnd"
                  minTickGap={18}
                  angle={-30}
                  textAnchor="end"
                  height={64}
                  label={{
                    value: t("Month and Year"),
                    position: "insideBottom",
                    offset: -28,
                    fill: "#A7B99B",
                  }}
                />
                <YAxis
                  stroke="#A7B99B"
                  width={76}
                  label={{
                    value: t("Price (₹/quintal)"),
                    angle: -90,
                    position: "insideLeft",
                    fill: "#A7B99B",
                  }}
                />
                <Tooltip
                  labelFormatter={(value) => String(value)}
                  formatter={(value) => [
                    `₹${Number(value).toLocaleString(getActiveLocale(), {
                      maximumFractionDigits: 2,
                    })}/q`,
                    t("Monthly average modal price"),
                  ]}
                  contentStyle={{
                    background: "#20331A",
                    border: "1px solid #405436",
                    borderRadius: "12px",
                    color: "#F5F7EF",
                  }}
                />
                <Line
                  type="linear"
                  dataKey="averagePrice"
                  name={t("Monthly average modal price")}
                  stroke="#A3E635"
                  strokeWidth={3}
                  dot={{ fill: "#A3E635", r: 4 }}
                  activeDot={{ r: 7 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}

          <Link
            to="/forecast"
            className="secondary-button inline-flex items-center gap-2 mt-4"
          >
            {t("Future Prices")} <ArrowRight size={16} />
          </Link>

      </GlassCard>

      {/* LATEST MARKET REPORTS */}
      <GlassCard>

        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <h2 className="text-xl font-semibold">
            {t("Latest Market Reports")}
          </h2>
          <Link
            to="/markets"
            className="secondary-button inline-block"
          >
            {t("Market Prices")}
          </Link>
        </div>

        {selectedCropRecords.length === 0 ? (
          <p className="text-[#A7B99B]">
            {t("No records found.")}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {selectedCropRecords.map((record) => (
              <div
                key={`${record.market}-${record.report_date}`}
                className="bg-black/20 rounded-xl p-4 border border-[#405436]"
              >
                <h3 className="font-semibold">
                  {record.market}
                </h3>

                <p className="text-xl font-bold mt-1 text-lime-300">
                  ₹{t(formatMandiValue(record.modal_price))}/q
                </p>

                <p className="text-sm text-[#A7B99B]">
                  {t("Report date: {date}", { date: formatReportDate(record.report_date) })}
                </p>
              </div>
            ))}
          </div>
        )}

      </GlassCard>

    </main>
  );
}