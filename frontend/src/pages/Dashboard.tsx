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
  Legend,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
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
    ? numericValue.toLocaleString("en-IN", {
        maximumFractionDigits: 2,
      })
    : "No records found";
}

export default function Dashboard() {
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
            AGRICULTURAL INTELLIGENCE PLATFORM
          </p>

          <h1 className="text-3xl md:text-4xl font-bold mt-2">
            Home
          </h1>

          <p className="text-[#D9F99D] mt-2">
            Predict. Prevent. Optimize.
          </p>

        </div>

        <select
          aria-label="Select crop"
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
          className="rounded-lg p-2 bg-[#20331A] border border-[#405436]"
        >
          <option value="Tomato">Tomato</option>
          <option value="Onion">Onion</option>
          <option value="Potato">Potato</option>
        </select>

      </section>

      {/* LIVE MANDI PRICES */}
      <GlassCard>

        <div className="flex flex-wrap justify-between items-center gap-3 mb-5">

          <div>
            <h2 className="text-xl font-semibold">
              Live Market Prices
            </h2>

            <p className="text-sm text-[#A7B99B] mt-1">
              Latest available government mandi price reports
            </p>

            {liveData?.last_refresh_time && (
              <p className="text-xs text-[#A7B99B] mt-2">
                Last fetched:{" "}
                {new Date(liveData.last_refresh_time).toLocaleString("en-IN")}
              </p>
            )}
          </div>

          <button
            onClick={fetchLiveData}
            disabled={loading}
            className="primary-button disabled:opacity-50"
          >
            {loading ? "Loading..." : "Update Prices"}
          </button>

        </div>

        {liveError && (
          <p className="text-red-400 mb-4">
            {liveError}
          </p>
        )}

        {loading && !liveData && (
          <p className="text-[#A7B99B]">
            Fetching mandi prices...
          </p>
        )}

        {liveData && selectedCropRecords.length === 0 && (
          <p className="text-[#A7B99B]">
            No records found for {crop}.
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
                  {record.fresh ? "Recent Price" : "Old Price"}
                </span>

              </div>

              <p className="text-sm text-[#A7B99B] mt-1">
                {record.district}
              </p>

              <p className="text-2xl font-bold text-[#A3E635] mt-4">
                ₹{formatMandiValue(record.modal_price)}

                <span className="text-xs text-[#A7B99B]">
                  {" "} / quintal
                </span>
              </p>

              <div className="grid grid-cols-2 gap-2 mt-4 text-sm">

                <p>
                  Lowest Price
                  <br />
                  ₹{formatMandiValue(record.min_price)}
                </p>

                <p>
                  Highest Price
                  <br />
                  ₹{formatMandiValue(record.max_price)}
                </p>

              </div>

              <p className="text-xs text-[#A7B99B] mt-4">
                Market report date: {record.report_date}
              </p>

              <p className="text-xs text-[#A7B99B]">
                Source: {record.source}
              </p>

            </div>
          ))}

        </div>

        {liveData && (
          <p className="text-xs text-[#A7B99B] mt-4">
            {liveData.available_combinations} available combinations
            {" · "}
            {liveData.fresh_combinations} fresh combinations
          </p>
        )}

      </GlassCard>

      {/* EXISTING STAT CARDS */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <StatCard
          title="Common Selling Price"
          value={
            currentModalPrice === null
              ? "No records found"
              : `₹${currentModalPrice.toLocaleString("en-IN", {
                  maximumFractionDigits: 2,
                })}/q`
          }
          subtitle="Average latest reported common selling price"
          icon={IndianRupee}
        />

        <StatCard
          title="Price Trend"
          value={
            priceTrend === null
              ? "No historical data available"
              : `${priceTrend >= 0 ? "+" : ""}${priceTrend.toFixed(2)}%`
          }
          subtitle="Change across available historical dates"
          icon={TrendingDown}
          color="#F87171"
        />

        <StatCard
          title="Recorded Arrivals"
          value={
            recordedArrivals === null
              ? "No records found"
              : `${recordedArrivals.toLocaleString("en-IN")} q`
          }
          subtitle="From latest available market reports"
          icon={Package}
          color="#FBBF24"
        />

        <StatCard
          title="Highest Market Price"
          value={highestPriceRecord?.market ?? "No records found"}
          subtitle={
            highestPriceRecord
              ? `₹${formatMandiValue(highestPriceRecord.modal_price)}/q`
              : "From latest available market reports"
          }
          icon={MapPin}
        />

      </section>

      {/* EXISTING FORECAST AND MARKET ALERTS */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">

        <GlassCard className="xl:col-span-2">

          <h2 className="text-xl font-semibold">
            {crop} Historical Prices
          </h2>

          <p className="text-sm text-[#A7B99B] mb-5">
            Average reported common selling price across available markets
          </p>

          {historyError ? (
            <p className="text-red-400">{historyError}</p>
          ) : historyLoading ? (
            <p className="text-[#A7B99B] py-12 text-center">
              Loading historical data...
            </p>
          ) : prices.length === 0 ? (
            <p className="text-[#A7B99B] py-12 text-center">
              No historical data available.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={prices}>

                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#405436"
                />

                <XAxis
                  dataKey="date"
                  stroke="#A7B99B"
                  tickFormatter={(value: string) => value.slice(5)}
                />

                <YAxis
                  stroke="#A7B99B"
                  unit=" ₹"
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

                <Line
                  type="linear"
                  dataKey="price"
                  name="Historical average common selling price"
                  stroke="#A3E635"
                  strokeWidth={3}
                />

              </LineChart>
            </ResponsiveContainer>
          )}

          <Link
            to="/forecast"
            className="secondary-button inline-flex items-center gap-2 mt-4"
          >
            Future Prices <ArrowRight size={16} />
          </Link>

        </GlassCard>

        <GlassCard>

          <h2 className="text-xl font-semibold mb-4">
            Latest Market Reports
          </h2>

          <div className="space-y-4">

            {selectedCropRecords.length === 0 ? (
              <p className="text-[#A7B99B]">
                No records found.
              </p>
            ) : selectedCropRecords.map((record) => (
              <div
                key={`${record.market}-${record.report_date}`}
                className="bg-black/20 rounded-xl p-4"
              >

                <h3 className="font-semibold">
                  {record.market}
                </h3>

                <p className="text-xl font-bold mt-1 text-lime-300">
                  ₹{formatMandiValue(record.modal_price)}/q
                </p>

                <p className="text-sm text-[#A7B99B]">
                  Report date: {record.report_date}
                </p>

              </div>
            ))}

          </div>

          <Link
            to="/markets"
            className="secondary-button inline-block mt-4"
          >
            Market Prices
          </Link>

        </GlassCard>

      </section>

      {/* QUICK ACTIONS */}
      <GlassCard>

        <h2 className="text-xl font-semibold mb-4">
          Quick Actions
        </h2>

        <div className="flex flex-wrap gap-3">

          <Link to="/simulation" className="primary-button">
            Market Simulator
          </Link>

          <Link to="/advisor" className="secondary-button">
            Find Best Market
          </Link>

          <Link to="/redistribution" className="secondary-button">
            Crop Transport
          </Link>

          <Link to="/data" className="secondary-button">
            Upload Dataset
          </Link>

        </div>

      </GlassCard>

    </main>
  );
}