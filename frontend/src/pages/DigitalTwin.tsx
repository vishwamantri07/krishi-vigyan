import { useEffect, useState } from "react";
import {
  Activity,
  IndianRupee,
  RefreshCw,
  Sprout,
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
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale } from "../i18n/translations";
import { getHistoricalMandi } from "../services/api";
import type { HistoricalMandiRecord } from "../services/api";

const marketRegions = [
  "Hubballi",
  "Bengaluru",
  "Belagavi",
] as const;

type MarketRegion = (typeof marketRegions)[number];

interface DailyPrice {
  date: string;
  price: number;
}

function getMarketRegion(record: HistoricalMandiRecord): MarketRegion | null {
  const location = record.location?.trim().toLowerCase();

  if (location === "hubli" || location === "hubballi") {
    return "Hubballi";
  }
  if (location === "bengaluru") {
    return "Bengaluru";
  }
  if (location === "belagavi" || location === "belgaum") {
    return "Belagavi";
  }

  return null;
}

function normalizeReportDate(value: string) {
  const date = value.trim();
  const isoDate = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(date);
  if (isoDate) {
    return `${isoDate[1]}-${isoDate[2].padStart(2, "0")}-${isoDate[3].padStart(2, "0")}`;
  }

  const dayFirstDate = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(date);
  if (dayFirstDate) {
    return `${dayFirstDate[3]}-${dayFirstDate[2].padStart(2, "0")}-${dayFirstDate[1].padStart(2, "0")}`;
  }

  return null;
}

function summarizePrices(records: HistoricalMandiRecord[]): DailyPrice[] {
  const totalsByDate = new Map<string, { total: number; count: number }>();

  records.forEach((record) => {
    const date = normalizeReportDate(record.report_date);
    const price = Number(record.modal_price);
    if (!date || !Number.isFinite(price) || price <= 0) {
      return;
    }

    const daily = totalsByDate.get(date) ?? { total: 0, count: 0 };
    daily.total += price;
    daily.count += 1;
    totalsByDate.set(date, daily);
  });

  return Array.from(totalsByDate.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, daily]) => ({
      date,
      price: daily.total / daily.count,
    }));
}

function hasUsablePrice(record: HistoricalMandiRecord) {
  const price = Number(record.modal_price);
  return (
    normalizeReportDate(record.report_date) !== null &&
    Number.isFinite(price) &&
    price > 0
  );
}

function calculateDailyVolatility(prices: DailyPrice[]) {
  if (prices.length < 3) {
    return null;
  }

  const returns = prices.slice(1).map((item, index) => {
    const previousPrice = prices[index].price;
    return ((item.price - previousPrice) / previousPrice) * 100;
  });
  const averageReturn =
    returns.reduce((total, value) => total + value, 0) / returns.length;
  const variance =
    returns.reduce(
      (total, value) => total + (value - averageReturn) ** 2,
      0
    ) / returns.length;

  return Math.sqrt(variance);
}

function formatPrice(value: number) {
  return `₹${value.toLocaleString(getActiveLocale(), {
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string) {
  if (value === "Simulated scenario") return value;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString(getActiveLocale(), {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}

export default function DigitalTwin() {
  const { t } = useLanguage();
  const [records, setRecords] = useState<HistoricalMandiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [commodity, setCommodity] = useState("Tomato");
  const [market, setMarket] = useState<MarketRegion>("Belagavi");
  const [priceShock, setPriceShock] = useState(0);

  useEffect(() => {
    let active = true;

    getHistoricalMandi()
      .then((history) => {
        if (active) {
          setRecords(history);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          console.error("Digital Twin history API error:", loadError);
          setError("Unable to load historical mandi records.");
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

  const usableRecords = records.filter(hasUsablePrice);
  const availableCommodities = Array.from(
    new Set(usableRecords.map((record) => record.crop).filter(Boolean))
  ).sort();
  const selectedCommodity = availableCommodities.includes(commodity)
    ? commodity
    : availableCommodities[0] ?? "";

  const commodityRecords = usableRecords.filter(
    (record) => record.crop === selectedCommodity
  );
  const availableMarkets = marketRegions.filter((region) =>
    commodityRecords.some((record) => getMarketRegion(record) === region)
  );
  const selectedMarket = availableMarkets.includes(market)
    ? market
    : availableMarkets[0] ?? null;

  const selectedRecords = selectedMarket
    ? commodityRecords.filter(
        (record) => getMarketRegion(record) === selectedMarket
      )
    : [];
  const historicalPrices = summarizePrices(selectedRecords);
  const lastObservation = historicalPrices[historicalPrices.length - 1];
  const historicalVolatility =
    calculateDailyVolatility(historicalPrices);
  const simulatedPrice = lastObservation
    ? lastObservation.price * (1 + priceShock / 100)
    : null;
  const chartData = [
    ...historicalPrices.map((item) => ({
      date: item.date,
      historicalPrice: item.price,
    })),
    ...(simulatedPrice === null
      ? []
      : [
          {
            date: "Simulated scenario",
            historicalPrice: undefined,
            scenarioPrice: simulatedPrice,
          },
        ]),
  ];
  const arrivalRecords = selectedRecords.filter(
    (record) =>
      record.arrival_quantity !== null &&
      Number.isFinite(Number(record.arrival_quantity))
  );

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Sprout size={32} color="#A3E635" />
            <h1 className="text-3xl font-bold">{t("Market Simulator")}</h1>
          </div>
          <p className="text-[#A7B99B] mt-2">
            {t("Explore observed prices and clearly labeled what-if scenarios.")}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <label className="text-sm text-[#A7B99B]">
            {t("Commodity")}
            <select
              aria-label={t("Select commodity")}
              value={selectedCommodity}
              onChange={(event) => setCommodity(event.target.value)}
              disabled={availableCommodities.length === 0}
              className="block rounded-lg p-2 mt-1 bg-[#20331A] border border-[#405436] text-white"
            >
              {availableCommodities.map((item) => (
                <option key={item} value={item}>
                  {t(item)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm text-[#A7B99B]">
            {t("Market")}
            <select
              aria-label={t("Select market")}
              value={selectedMarket ?? ""}
              onChange={(event) =>
                setMarket(event.target.value as MarketRegion)
              }
              disabled={availableMarkets.length === 0}
              className="block rounded-lg p-2 mt-1 bg-[#20331A] border border-[#405436] text-white"
            >
              {availableMarkets.map((item) => (
                <option key={item} value={item}>
                  {t(item)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {loading ? (
        <GlassCard>
          <p className="text-[#A7B99B]">{t("Loading SQLite mandi history...")}</p>
        </GlassCard>
      ) : error ? (
        <GlassCard>
          <p role="alert" className="text-red-400">
            {t(error)}
          </p>
          <button
            className="secondary-button mt-4 inline-flex items-center gap-2"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={16} />
            {t("Retry")}
          </button>
        </GlassCard>
      ) : !selectedCommodity || !selectedMarket || !lastObservation ? (
        <GlassCard>
          <h2 className="text-xl font-semibold">{t("No historical data available")}</h2>
          <p className="text-[#A7B99B] mt-2">
            {t("No valid mandi price observations are stored for this selection.")}
          </p>
        </GlassCard>
      ) : (
        <>
          <GlassCard>
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <p className="text-sm text-[#A7B99B]">{t("Historical data source")}</p>
                <p className="font-semibold mt-1">
                  SQLite mandi_prices · {t(selectedCommodity)} · {t(selectedMarket)}
                </p>
              </div>
              <div>
                <p className="text-sm text-[#A7B99B]">
                  {t("Historical observations")}
                </p>
                <p className="font-semibold mt-1">
                  {t("{count} reporting dates", { count: historicalPrices.length })}
                </p>
              </div>
            </div>
          </GlassCard>

          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title={t("Last Observed Price")}
              value={`${formatPrice(lastObservation.price)}/q`}
              subtitle={t("Actual record · {date}", { date: formatDate(lastObservation.date) })}
              icon={IndianRupee}
            />
            <StatCard
              title={t("Historical Price Volatility")}
              value={
                historicalVolatility === null
                  ? t("Insufficient history")
                  : `${historicalVolatility.toFixed(2)}%`
              }
              subtitle={t("Return variability across observations")}
              icon={Activity}
              color="#60A5FA"
            />
            <StatCard
              title={t("Simulated Scenario Price")}
              value={`${formatPrice(simulatedPrice!)}/q`}
              subtitle={t("Assumed price shock: {change}%", { change: `${priceShock >= 0 ? "+" : ""}${priceShock}` })}
              icon={Sprout}
              color="#FBBF24"
            />
            <StatCard
              title={t("Recorded Arrival Data")}
              value={
                arrivalRecords.length > 0
                  ? t("{count} records", { count: arrivalRecords.length })
                  : t("No records found")
              }
              subtitle={t("Stored arrival quantities only")}
              icon={Activity}
            />
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <GlassCard className="xl:col-span-2">
              <h2 className="text-xl font-semibold">
                {t("Historical Prices & Scenario")}
              </h2>
              <p className="text-sm text-[#A7B99B] mt-2 mb-5">
                {t("Historical line uses stored common selling prices. The separate scenario point is simulated, not an observed or forecast price.")}
              </p>

              <ResponsiveContainer width="100%" height={340}>
                <LineChart data={chartData}>
                  <CartesianGrid
                    stroke="#405436"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="date"
                    stroke="#A7B99B"
                    tickFormatter={(value: string) =>
                      value === "Simulated scenario" ? t("Scenario") : value.slice(2)
                    }
                  />
                  <YAxis
                    stroke="#A7B99B"
                    tickFormatter={(value: number) => `₹${value}`}
                  />
                  <Tooltip
                    labelFormatter={(value) => formatDate(String(value))}
                    contentStyle={{
                      background: "#20331A",
                      border: "1px solid #405436",
                      borderRadius: "12px",
                      color: "#F5F7EF",
                    }}
                    formatter={(value) =>
                      value === undefined ? "—" : formatPrice(Number(value))
                    }
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="historicalPrice"
                    name={t("Historical common selling price (actual)")}
                    stroke="#A3E635"
                    strokeWidth={3}
                    dot={false}
                  />
                  <Line
                    type="linear"
                    dataKey="scenarioPrice"
                    name={t("Simulated scenario (assumption)")}
                    stroke="#FBBF24"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    connectNulls={false}
                    dot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </GlassCard>

            <div className="space-y-5">
              <GlassCard>
                <h2 className="text-xl font-semibold">{t("Price Shock Scenario")}</h2>
                <p className="text-sm text-[#A7B99B] mt-2">
                  {t("Adjust the latest actual common selling price by an assumed percentage. This is a what-if value, not a market prediction.")}
                </p>
                <label
                  htmlFor="price-shock"
                  className="flex justify-between mt-6"
                >
                  <span>{t("Assumed price change")}</span>
                  <span className="text-[#A3E635]">
                    {priceShock >= 0 ? "+" : ""}
                    {priceShock}%
                  </span>
                </label>
                <input
                  id="price-shock"
                  type="range"
                  min="-30"
                  max="30"
                  step="1"
                  value={priceShock}
                  onChange={(event) =>
                    setPriceShock(Number(event.target.value))
                  }
                  className="w-full accent-lime-400 mt-3"
                />
                <button
                  onClick={() => setPriceShock(0)}
                  className="secondary-button mt-4 inline-flex items-center gap-2"
                >
                  <RefreshCw size={16} />
                  {t("Reset scenario")}
                </button>
              </GlassCard>

              <GlassCard>
                <h2 className="text-xl font-semibold">
                  {t("Supply-Demand Mismatch")}
                </h2>
                <p className="text-sm text-[#A7B99B] mt-3">
                  {arrivalRecords.length > 0
                    ? t("Arrival quantities are available, but demand observations are not stored. A supply-demand mismatch cannot be calculated.")
                    : t("Arrival quantities are not available for this selection, and demand observations are not stored. No supply-demand mismatch is generated.")}
                </p>
              </GlassCard>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
