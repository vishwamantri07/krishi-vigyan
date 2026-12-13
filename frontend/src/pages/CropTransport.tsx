import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";

import GlassCard from "../components/common/GlassCard";
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale } from "../i18n/translations";
import { getHistoricalMandi } from "../services/api";
import type { HistoricalMandiRecord } from "../services/api";

interface DailyPrice {
  crop: string;
  market: string;
  date: string;
  price: number;
}

interface ArrivalObservation {
  market: string;
  date: string;
  quantity: number | null;
}

function parseReportDate(value: string): string | null {
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const dayFirstDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value.trim());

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

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year.toString().padStart(4, "0")}-${month
    .toString()
    .padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

function parseNumericValue(
  value: number | string | null | undefined
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = typeof value === "number" ? value : Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function aggregateDailyPrices(
  records: HistoricalMandiRecord[]
): DailyPrice[] {
  const groups = new Map<
    string,
    {
      crop: string;
      market: string;
      date: string;
      prices: number[];
    }
  >();

  records.forEach((record) => {
    const crop = record.crop.trim();
    const market = record.market.trim();
    const date = parseReportDate(record.report_date);
    const price = parseNumericValue(record.modal_price);
    const minimum = parseNumericValue(record.min_price);
    const maximum = parseNumericValue(record.max_price);

    if (
      !crop ||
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
      };
      groups.set(key, group);
    }

    group.prices.push(price);
  });

  return Array.from(groups.values())
    .map((group) => ({
      crop: group.crop,
      market: group.market,
      date: group.date,
      price:
        group.prices.reduce((total, price) => total + price, 0) /
        group.prices.length,
    }))
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        left.market.localeCompare(right.market)
    );
}

function collectArrivalObservations(
  records: HistoricalMandiRecord[],
  crop: string
): ArrivalObservation[] {
  const groups = new Map<
    string,
    {
      market: string;
      date: string;
      quantities: number[];
    }
  >();

  records.forEach((record) => {
    if (record.crop.trim() !== crop) {
      return;
    }

    const market = record.market.trim();
    const date = parseReportDate(record.report_date);
    const quantity = parseNumericValue(record.arrival_quantity);
    if (!market || !date || quantity === null || quantity < 0) {
      return;
    }

    const key = `${market}\u0000${date}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        market,
        date,
        quantities: [],
      };
      groups.set(key, group);
    }

    group.quantities.push(quantity);
  });

  return Array.from(groups.values())
    .map((group) => {
      const distinctQuantities = Array.from(new Set(group.quantities));
      const hasOneUnambiguousReportedValue = distinctQuantities.length === 1;
      return {
        market: group.market,
        date: group.date,
        quantity: hasOneUnambiguousReportedValue ? distinctQuantities[0] : null,
      };
    })
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        left.market.localeCompare(right.market)
    );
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

export default function CropTransport() {
  const { t } = useLanguage();
  const [records, setRecords] = useState<HistoricalMandiRecord[]>([]);
  const [selectedCrop, setSelectedCrop] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;

    getHistoricalMandi()
      .then((history) => {
        if (!active) {
          return;
        }

        setRecords(history);
        const crops = Array.from(
          new Set(
            history
              .map((record) => record.crop.trim())
              .filter(Boolean)
          )
        ).sort();
        setSelectedCrop((currentCrop) =>
          crops.includes(currentCrop) ? currentCrop : crops[0] ?? ""
        );
        setSelectedDate("");
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
                : "Unable to load historical market records."
          );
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
  }, [reloadCount]);

  function reloadRecords() {
    setLoading(true);
    setError("");
    setReloadCount((current) => current + 1);
  }

  const cropOptions = useMemo(
    () =>
      Array.from(
        new Set(
          records
            .map((record) => record.crop.trim())
            .filter(Boolean)
        )
      ).sort(),
    [records]
  );

  const cropRecords = useMemo(
    () => records.filter((record) => record.crop.trim() === selectedCrop),
    [records, selectedCrop]
  );

  const dailyPrices = useMemo(
    () => aggregateDailyPrices(cropRecords),
    [cropRecords]
  );

  const reportDates = useMemo(
    () =>
      Array.from(new Set(dailyPrices.map((observation) => observation.date)))
        .sort((left, right) => right.localeCompare(left)),
    [dailyPrices]
  );

  const effectiveDate =
    reportDates.includes(selectedDate)
      ? selectedDate
      : reportDates[0] ?? "";

  const comparisonPrices = useMemo(
    () =>
      effectiveDate
        ? dailyPrices
            .filter((observation) => observation.date === effectiveDate)
            .sort(
              (left, right) =>
                right.price - left.price ||
                left.market.localeCompare(right.market)
            )
        : [],
    [dailyPrices, effectiveDate]
  );
  const highestPrice = comparisonPrices[0] ?? null;
  const lowestPrice = comparisonPrices[comparisonPrices.length - 1] ?? null;
  const highestMarkets = highestPrice
    ? comparisonPrices.filter(
        (observation) => observation.price === highestPrice.price
      )
    : [];
  const lowestMarkets = lowestPrice
    ? comparisonPrices.filter(
        (observation) => observation.price === lowestPrice.price
      )
    : [];

  const arrivalObservations = useMemo(
    () => collectArrivalObservations(records, selectedCrop),
    [records, selectedCrop]
  );

  const availableArrivals = arrivalObservations.filter(
    (observation) => observation.quantity !== null
  );
  const latestArrivalDate = availableArrivals[0]?.date ?? "";
  const latestArrivalObservations = latestArrivalDate
    ? availableArrivals.filter(
        (observation) => observation.date === latestArrivalDate
      )
    : [];

  if (loading) {
    return (
      <main className="p-8 text-center">
        <RefreshCw
          className="animate-spin mx-auto mb-4"
          size={32}
          color="#A3E635"
        />
        <h1 className="text-xl font-semibold">
          {t("Loading recorded crop and market data...")}
        </h1>
      </main>
    );
  }

  if (error) {
    return (
      <main className="space-y-5">
        <GlassCard>
          <h1 className="text-3xl font-bold">{t("Find Better Markets")}</h1>
          <p role="alert" className="text-red-400 mt-4">
            {t(error)}
          </p>
          <button
            type="button"
            className="primary-button mt-5 flex items-center gap-2"
            onClick={reloadRecords}
          >
            <RefreshCw size={18} />
            {t("Try again")}
          </button>
        </GlassCard>
      </main>
    );
  }

  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">{t("Find Better Markets")}</h1>
        <p className="text-[#A7B99B] mt-2">
          {t("Where can I get a better price for my crop?")}
        </p>
        <p className="text-sm text-amber-200 mt-3">
          {t(
            "The highest price may not mean the highest profit. Check travel and transport costs before sending your crop."
          )}
        </p>
      </header>

      <GlassCard>
        <h2 className="text-xl font-semibold">{t("Compare Crop Prices")}</h2>
        <p className="text-sm text-[#A7B99B] mt-2">
          {t("Choose a crop and reporting date to compare recorded prices.")}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
          <label htmlFor="transport-crop" className="text-sm text-[#A7B99B]">
            {t("Crop")}
            <select
              id="transport-crop"
              value={selectedCrop}
              onChange={(event) => {
                setSelectedCrop(event.target.value);
                setSelectedDate("");
              }}
              disabled={cropOptions.length === 0}
              className="block w-full mt-2 rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
            >
              {cropOptions.length === 0 ? (
                <option value="">{t("No crops available")}</option>
              ) : (
                cropOptions.map((crop) => (
                  <option key={crop} value={crop}>
                    {t(crop)}
                  </option>
                ))
              )}
            </select>
          </label>
          <label htmlFor="transport-date" className="text-sm text-[#A7B99B]">
            {t("Reporting date")}
            <select
              id="transport-date"
              value={effectiveDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              disabled={reportDates.length === 0}
              className="block w-full mt-2 rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
            >
              {reportDates.length === 0 ? (
                <option value="">{t("No dates available")}</option>
              ) : (
                reportDates.map((date) => (
                  <option key={date} value={date}>
                    {formatDate(date)}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
        {comparisonPrices.length === 0 ? (
          <p className="text-[#A7B99B] mt-5">
            {t("No recorded prices are available for this crop.")}
          </p>
        ) : comparisonPrices.length === 1 ? (
          <p className="text-[#A7B99B] mt-5">
            {t("Only one market reported a price on this date, so prices cannot be compared.")}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
            <div className="rounded-xl border border-lime-400/20 bg-lime-400/5 p-4">
              <h3 className="text-sm text-[#A7B99B]">{t("Highest price")}</h3>
              <p className="font-semibold mt-1">
                {highestMarkets
                  .map((observation) => observation.market)
                  .join(", ")}
              </p>
              <p className="text-lime-300 mt-1">
                {formatPrice(comparisonPrices[0].price)} {t("per quintal")}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <h3 className="text-sm text-[#A7B99B]">{t("Lowest price")}</h3>
              <p className="font-semibold mt-1">
                {lowestMarkets
                  .map((observation) => observation.market)
                  .join(", ")}
              </p>
              <p className="text-[#A7B99B] mt-1">
                {formatPrice(
                  comparisonPrices[comparisonPrices.length - 1].price
                )}{" "}
                {t("per quintal")}
              </p>
            </div>
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-semibold">{t("Markets with Better Prices")}</h2>
        <p className="text-sm text-[#A7B99B] mt-2">
          {t("Prices for {crop} on {date}.", {
            crop: selectedCrop ? t(selectedCrop) : t("the selected crop"),
            date: effectiveDate ? formatDate(effectiveDate) : t("the selected date"),
          })}
        </p>
        {comparisonPrices.length === 0 ? (
          <p className="text-[#A7B99B] mt-5">
            {t("No market prices are available for this date.")}
          </p>
        ) : (
          <div className="overflow-x-auto mt-4">
            <table className="w-full text-sm text-left">
              <thead className="bg-black/20">
                <tr>
                  <th className="p-3 text-[#D9F99D]">{t("Market")}</th>
                  <th className="p-3 text-[#D9F99D]">
                    {t("Crop price per quintal")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparisonPrices.map((observation) => {
                  const isHighest =
                    comparisonPrices.length > 1 &&
                    observation.price === highestPrice?.price;
                  const isLowest =
                    comparisonPrices.length > 1 &&
                    observation.price === lowestPrice?.price;
                  return (
                    <tr
                      key={`${observation.market}-${observation.date}`}
                      className="border-b border-white/10"
                    >
                      <td className="p-3">
                        {observation.market}
                        {isHighest && (
                          <span className="ml-2 rounded-full bg-lime-400/15 px-2 py-1 text-xs text-lime-200">
                            {t("Highest")}
                          </span>
                        )}
                        {isLowest && (
                          <span className="ml-2 rounded-full bg-amber-400/15 px-2 py-1 text-xs text-amber-200">
                            {t("Lowest")}
                          </span>
                        )}
                      </td>
                      <td
                        className={`p-3 ${
                          isHighest ? "text-lime-300" : "text-white"
                        }`}
                      >
                        {formatPrice(observation.price)}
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
        <h2 className="text-xl font-semibold">{t("Check Crop Arrivals")}</h2>
        {latestArrivalObservations.length === 0 ? (
          <p className="text-[#A7B99B] mt-4">
            {t("Arrival information is not available.")}
          </p>
        ) : (
          <>
            <p className="text-sm text-[#A7B99B] mt-2">
              {t("Latest report: {date}. The unit was not provided in the record.", {
                date: formatDate(latestArrivalDate),
              })}
            </p>
            <div className="mt-4 space-y-3">
              {latestArrivalObservations.map((observation) => (
                <div
                  key={`${observation.market}-${observation.date}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-4"
                >
                  <span>{observation.market}</span>
                  <span className="font-semibold text-lime-300">
                    {observation.quantity?.toLocaleString(getActiveLocale())}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-semibold">{t("Transport Cost")}</h2>
        <p className="text-[#A7B99B] mt-4">
          {t("Transport cost information is not available.")}
        </p>
      </GlassCard>
    </main>
  );
}
