import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Minus,
  Package,
  Play,
  RefreshCw,
  Sprout,
  TrendingDown,
  TrendingUp,
  Warehouse,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale } from "../i18n/translations";
import {
  getMarketPrices,
  type MarketPriceResponse,
} from "../services/api";

const MARKETS = ["Hubballi", "Bengaluru", "Belagavi"];

function formatReportDate(value: string) {
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString(getActiveLocale(), {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

function formatUpdatedAt(value: string | null) {
  if (!value) return "Not recorded";

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString(getActiveLocale(), {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function formatPrice(value: number | null | undefined) {
  return value == null
    ? "Not reported"
    : `₹${value.toLocaleString(getActiveLocale())}/q`;
}

function parseQuantity(value: string) {
  if (!value.trim()) return null;
  const quantity = Number(value);
  return Number.isFinite(quantity) && quantity >= 0
    ? quantity
    : null;
}

export default function MarketIntelligence() {
  const { t } = useLanguage();
  const [market, setMarket] = useState(MARKETS[0]);
  const [crop, setCrop] = useState("");
  const [marketDataState, setMarketDataState] =
    useState<MarketPriceResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [requestError, setRequestError] = useState<{
    key: string;
    message: string;
  } | null>(null);

  const [availableQuantity, setAvailableQuantity] = useState("");
  const [expectedSupply, setExpectedSupply] = useState("");
  const [analyzedInputs, setAnalyzedInputs] = useState<{
    availableQuantity: number;
    expectedSupply: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const requestKey = `${market}|${crop}`;

    getMarketPrices(market, crop || undefined)
      .then((response) => {
        if (!active) return;

        setMarketDataState(response);
        setRequestError(null);
        setLoadedKey(requestKey);

        if (!response.available_crops.length) {
          if (crop) setCrop("");
          return;
        }

        if (!response.available_crops.includes(crop)) {
          setCrop(
            response.crop &&
              response.available_crops.includes(response.crop)
              ? response.crop
              : response.available_crops[0]
          );
        }
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setRequestError({
          key: requestKey,
          message:
            requestError instanceof Error
              ? requestError.message
              : "Unable to load government mandi data.",
        });
        setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [market, crop]);

  const requestKey = `${market}|${crop}`;
  const loading = loadedKey !== requestKey;
  const error =
    requestError?.key === requestKey ? requestError.message : "";
  const marketData =
    marketDataState?.market === market &&
    (!crop || marketDataState.crop === crop)
      ? marketDataState
      : null;
  const latest = marketData?.latest ?? null;
  const hasRecentReport = marketData?.data_status === "current";
  const parsedAvailableQuantity = parseQuantity(availableQuantity);
  const parsedExpectedSupply = parseQuantity(expectedSupply);
  const canAnalyze =
    parsedAvailableQuantity !== null &&
    parsedExpectedSupply !== null;

  const priceTrend = marketData?.price_trend ?? [];
  const lastPrice = priceTrend[priceTrend.length - 1];
  const priorPrice = priceTrend[priceTrend.length - 2];
  const trendDifference =
    lastPrice && priorPrice
      ? Number((lastPrice.modal_price - priorPrice.modal_price).toFixed(2))
      : null;
  const trendIcon =
    trendDifference == null || trendDifference === 0
      ? Minus
      : trendDifference > 0
      ? TrendingUp
      : TrendingDown;
  const trendLabel =
    trendDifference == null
      ? t("Insufficient historical observations")
      : trendDifference === 0
      ? t("Unchanged from the preceding report")
      : t("{direction} {price} from the preceding report", {
          direction: t(trendDifference > 0 ? "Up" : "Down"),
          price: t(formatPrice(Math.abs(trendDifference))),
        });

  const pending =
    analyzedInputs === null
      ? Boolean(availableQuantity || expectedSupply)
      : parsedAvailableQuantity !== analyzedInputs.availableQuantity ||
        parsedExpectedSupply !== analyzedInputs.expectedSupply;

  function resetParameters() {
    setAvailableQuantity("");
    setExpectedSupply("");
    setAnalyzedInputs(null);
  }

  function selectMarket(value: string) {
    setMarket(value);
    setCrop("");
    resetParameters();
  }

  function selectCrop(value: string) {
    setCrop(value);
    resetParameters();
  }

  function analyzeMarket() {
    if (
      parsedAvailableQuantity === null ||
      parsedExpectedSupply === null
    ) {
      return;
    }

    setAnalyzedInputs({
      availableQuantity: parsedAvailableQuantity,
      expectedSupply: parsedExpectedSupply,
    });
  }

  const supplyVariance =
    analyzedInputs === null
      ? null
      : analyzedInputs.availableQuantity - analyzedInputs.expectedSupply;
  const supplyLevel =
    supplyVariance === null
      ? "Enter quantities to analyze"
      : supplyVariance > 0
      ? "Above expected supply"
      : supplyVariance < 0
      ? "Below expected supply"
      : "At expected supply";

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Sprout size={32} color="#A3E635" />
            <h1 className="text-3xl font-bold">{t("Market Prices")}</h1>
          </div>

          <p className="text-[#A7B99B] mt-2">
            {t("Agricultural supply-demand mismatch simulator")}
          </p>

          <p className="text-lime-300 text-sm mt-2">
            {t("Government Mandi Data")}
          </p>
        </div>

        <label className="flex items-center gap-2">
          <span className="sr-only">{t("Select market")}</span>
          <select
            aria-label={t("Select market")}
            value={market}
            onChange={(event) => selectMarket(event.target.value)}
          >
            {MARKETS.map((item) => (
              <option key={item} value={item}>
                {t(item)}
              </option>
            ))}
          </select>
        </label>
      </section>

      <GlassCard>
        <h2 className="text-lg font-semibold">{t("Government Mandi Data")}</h2>
        <div className="mt-3 space-y-1 text-sm text-[#A7B99B]">
          <p>
            {t("Data source")}:{" "}
            {marketData?.source.length
              ? marketData.source.join(", ")
              : "data.gov.in"}
            {" · "}{t("Database market")}:{" "}
            {marketData?.database_markets.join(", ") ?? t("Loading")}
          </p>
          <p>
            {t("Last updated")}: {t(formatUpdatedAt(marketData?.last_updated_at ?? null))}
            {" · "}{t("Market reporting date")}:{" "}
            {latest
              ? formatReportDate(latest.report_date)
              : t("Not available")}
          </p>
          <p>
            {t("Data availability status")}:{" "}
            {loading
              ? t("Loading")
              : marketData?.data_status === "current"
              ? t("Recent report available")
              : marketData?.data_status === "historical"
              ? t("Historical record only")
              : t("Unavailable")}
          </p>
          {!marketData?.refresh_available && !loading && (
            <p className="text-amber-300">
              {t("Government data refresh is unavailable. Stored database records are shown when available.")}
            </p>
          )}
          {marketData?.message && (
            <p className="text-amber-300">
              {t(marketData.message)}
              {latest
                ? ` ${t("Latest stored values are historical and reported on {date}.", {
                    date: formatReportDate(latest.report_date),
                  })}`
                : ""}
            </p>
          )}
          {error && <p className="text-red-300">{t(error)}</p>}
        </div>
      </GlassCard>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard>
          <h2 className="text-xl font-semibold mb-6">
            {t("Simulation Parameters")}
          </h2>

          <div className="space-y-5">
            <div>
              <label htmlFor="market-crop" className="block mb-2">
                {t("Select Crop")}
              </label>
              <select
                id="market-crop"
                aria-label={t("Select crop")}
                value={crop}
                disabled={loading || !marketData?.available_crops.length}
                onChange={(event) => selectCrop(event.target.value)}
                className="w-full"
              >
                {!marketData?.available_crops.length && (
                  <option value="">
                    {loading ? t("Loading crops...") : t("No crops available")}
                  </option>
                )}
                {marketData?.available_crops.map((item) => (
                  <option key={item} value={item}>
                    {t(item)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="available-quantity" className="block mb-2">
                {t("Available Quantity (user-entered, q)")}
              </label>
              <input
                id="available-quantity"
                type="number"
                min="0"
                step="any"
                value={availableQuantity}
                onChange={(event) =>
                  setAvailableQuantity(event.target.value)
                }
                className="w-full"
                placeholder={t("Enter your available quantity")}
              />
            </div>

            <div>
              <label htmlFor="expected-supply" className="block mb-2">
                {t("Expected Supply (user-entered, q)")}
              </label>
              <input
                id="expected-supply"
                type="number"
                min="0"
                step="any"
                value={expectedSupply}
                onChange={(event) => setExpectedSupply(event.target.value)}
                className="w-full"
                placeholder={t("Enter expected supply")}
              />
            </div>

            <p className="text-sm text-[#A7B99B]">
              {t("Market arrivals and prices below are official observations, not editable simulation inputs.")}
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={analyzeMarket}
                disabled={!canAnalyze}
                className="primary-button flex items-center gap-2 disabled:opacity-50"
              >
                <Play size={18} />
                {t("Analyze Market")}
              </button>
              <button
                onClick={resetParameters}
                className="secondary-button flex items-center gap-2"
              >
                <RefreshCw size={18} />
                {t("Reset")}
              </button>
            </div>

            {pending && (
              <p className="text-amber-300 text-sm">
                {t("Parameters changed. Click Analyze Market to update the simulation.")}
              </p>
            )}
          </div>
        </GlassCard>

        <GlassCard>
          <h2 className="text-xl font-semibold mb-2">
            {t("Historical Price Trend")}
          </h2>
          <p className="text-sm text-[#A7B99B] mb-4">
            {t("Reported modal prices (INR per quintal); observations are not presented as today's price unless marked recent above.")}
          </p>

          {priceTrend.length ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={priceTrend}>
                <CartesianGrid stroke="#405436" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  stroke="#A7B99B"
                  tick={{ fontSize: 10 }}
                  tickFormatter={formatReportDate}
                />
                <YAxis stroke="#A7B99B" />
                <Tooltip
                  labelFormatter={(value) =>
                    formatReportDate(String(value))
                  }
                  formatter={(value) => [
                    `₹${Number(value).toLocaleString(getActiveLocale())}/q`,
                    t("Modal price"),
                  ]}
                  contentStyle={{
                    background: "#20331A",
                    border: "1px solid #405436",
                    borderRadius: "12px",
                  }}
                  itemStyle={{ color: "#F5F7EF" }}
                />
                <Bar
                  dataKey="modal_price"
                  name={t("Modal price (INR/q)")}
                  fill="#A3E635"
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-12 text-center text-[#A7B99B]">
              {t("No valid historical price observations are available for this market and crop.")}
            </p>
          )}

          <p className="flex items-center gap-2 text-sm text-[#A7B99B] mt-3">
            {(() => {
              const TrendIcon = trendIcon;
              return <TrendIcon size={18} aria-hidden="true" />;
            })()}
            {t("Price trend")}: {trendLabel}
          </p>
        </GlassCard>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title={t("Current Modal Price")}
          value={
            hasRecentReport
              ? formatPrice(latest?.modal_price)
              : t("No recent report")
          }
          subtitle={
            latest?.modal_price != null && latest.report_date
              ? t("Latest recorded: {price} on {date}", {
                  price: t(formatPrice(latest.modal_price)),
                  date: formatReportDate(latest.report_date),
                })
              : t("No modal price reported.")
          }
          icon={Package}
        />
        <StatCard
          title={t("Latest Minimum Price")}
          value={t(formatPrice(latest?.min_price))}
          subtitle={
            latest
              ? t("Official report: {date}", { date: formatReportDate(latest.report_date) })
              : t("No minimum price reported.")
          }
          icon={TrendingDown}
          color="#60A5FA"
        />
        <StatCard
          title={t("Latest Maximum Price")}
          value={t(formatPrice(latest?.max_price))}
          subtitle={
            latest
              ? t("Official report: {date}", { date: formatReportDate(latest.report_date) })
              : t("No maximum price reported.")
          }
          icon={TrendingUp}
          color="#FBBF24"
        />
        <StatCard
          title={t("Market Arrivals")}
          value={
            latest?.arrival_quantity == null
              ? t("Not reported")
              : `${latest.arrival_quantity.toLocaleString(getActiveLocale())} q`
          }
          subtitle={
            latest?.arrival_quantity == null
              ? t("Arrival quantity is unavailable in the report.")
              : t("Official observation: {date}", {
                  date: formatReportDate(latest.report_date),
                })
          }
          icon={Warehouse}
          color="#F87171"
        />
      </section>

      <GlassCard>
        <h2 className="text-xl font-semibold">{t("Supply-Demand Analysis")}</h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-5">
          <div>
            <p className="text-sm text-[#A7B99B]">{t("User-entered supply level")}</p>
            <p className="text-xl font-semibold mt-2">{t(supplyLevel)}</p>
            {supplyVariance !== null && (
              <p className="text-sm text-[#A7B99B] mt-1">
                {Math.abs(supplyVariance).toLocaleString(getActiveLocale())} q{" "}
                {supplyVariance > 0
                  ? t("above")
                  : supplyVariance < 0
                  ? t("below")
                  : t("matching")}{" "}
                {t("the user-entered expected supply.")}
              </p>
            )}
          </div>

          <div>
            <p className="text-sm text-[#A7B99B]">{t("Demand indicator")}</p>
            <p className="text-xl font-semibold mt-2">{t("Not available")}</p>
            <p className="text-sm text-[#A7B99B] mt-1">
              {t("No genuine demand dataset is available.")}
            </p>
          </div>

          <div>
            <p className="text-sm text-[#A7B99B]">
              {t("Potential supply-demand mismatch")}
            </p>
            <p className="text-xl font-semibold mt-2">{t("Not assessed")}</p>
            <p className="text-sm text-[#A7B99B] mt-1">
              {t("Market arrivals measure reported supply, not demand.")}
            </p>
          </div>
        </div>

        <div className="mt-6 border-t border-[#405436] pt-5">
          <h3 className="font-semibold">{t("Historical Market Arrivals")}</h3>
          {marketData?.arrival_history.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={marketData.arrival_history}>
                <CartesianGrid stroke="#405436" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  stroke="#A7B99B"
                  tick={{ fontSize: 10 }}
                  tickFormatter={formatReportDate}
                />
                <YAxis stroke="#A7B99B" unit=" q" />
                <Tooltip
                  labelFormatter={(value) =>
                    formatReportDate(String(value))
                  }
                  formatter={(value) => [
                    `${Number(value).toLocaleString(getActiveLocale())} q`,
                    t("Reported arrivals"),
                  ]}
                />
                <Bar
                  dataKey="arrival_quantity"
                  name={t("Reported arrivals (q)")}
                  fill="#60A5FA"
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-[#A7B99B] mt-2">
              {t("Historical arrival quantities are not reported in the stored records for this selection.")}
            </p>
          )}
        </div>

        <p className="flex items-start gap-2 text-sm text-[#A7B99B] mt-5">
          <AlertTriangle
            size={18}
            className="mt-0.5 shrink-0"
            color="#FBBF24"
          />
          {t("This simulation compares only your available quantity with your expected supply. It does not estimate buyer demand or claim a supply-demand mismatch.")}
        </p>
      </GlassCard>
    </main>
  );
}
