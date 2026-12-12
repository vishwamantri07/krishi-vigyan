import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownUp,
  MapPin,
  Package,
  RefreshCw,
  Truck,
} from "lucide-react";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
import {
  getHistoricalMandi,
} from "../services/api";
import type {
  HistoricalMandiRecord,
} from "../services/api";

interface DailyPrice {
  crop: string;
  market: string;
  date: string;
  price: number;
  recordCount: number;
  sources: string[];
}

interface ArrivalObservation {
  market: string;
  date: string;
  quantity: number | null;
  sources: string[];
  recordCount: number;
  ambiguous: boolean;
}

interface PriceOpportunity {
  sourceMarket: string;
  sourcePrice: number;
  destinationMarket: string;
  destinationPrice: number;
  difference: number;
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
      sources: Set<string>;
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
      price:
        group.prices.reduce((total, price) => total + price, 0) /
        group.prices.length,
      recordCount: group.prices.length,
      sources: Array.from(group.sources).sort(),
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
      sources: Set<string>;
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
        sources: new Set<string>(),
      };
      groups.set(key, group);
    }

    group.quantities.push(quantity);
    if (record.source?.trim()) {
      group.sources.add(record.source.trim());
    }
  });

  return Array.from(groups.values())
    .map((group) => {
      const distinctQuantities = Array.from(new Set(group.quantities));
      const hasOneUnambiguousReportedValue = distinctQuantities.length === 1;
      return {
        market: group.market,
        date: group.date,
        quantity: hasOneUnambiguousReportedValue
          ? distinctQuantities[0]
          : null,
        sources: Array.from(group.sources).sort(),
        recordCount: group.quantities.length,
        ambiguous: !hasOneUnambiguousReportedValue,
      };
    })
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        left.market.localeCompare(right.market)
    );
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

export default function CropTransport() {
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

  const marketOptions = useMemo(
    () =>
      Array.from(
        new Set(dailyPrices.map((observation) => observation.market))
      ).sort(),
    [dailyPrices]
  );

  const comparableDates = useMemo(() => {
    const marketsByDate = new Map<string, Set<string>>();
    dailyPrices.forEach((observation) => {
      const markets = marketsByDate.get(observation.date) ?? new Set<string>();
      markets.add(observation.market);
      marketsByDate.set(observation.date, markets);
    });

    return Array.from(marketsByDate.entries())
      .filter(([, markets]) => markets.size >= 2)
      .map(([date]) => date)
      .sort((left, right) => right.localeCompare(left));
  }, [dailyPrices]);

  const effectiveDate =
    comparableDates.includes(selectedDate)
      ? selectedDate
      : comparableDates[0] ?? "";

  const comparisonPrices = useMemo(
    () =>
      effectiveDate
        ? dailyPrices
            .filter((observation) => observation.date === effectiveDate)
            .sort(
              (left, right) =>
                left.price - right.price ||
                left.market.localeCompare(right.market)
            )
        : [],
    [dailyPrices, effectiveDate]
  );

  const opportunities = useMemo(() => {
    const potentialPairs: PriceOpportunity[] = [];
    comparisonPrices.forEach((source) => {
      comparisonPrices.forEach((destination) => {
        if (
          source.market !== destination.market &&
          destination.price > source.price
        ) {
          potentialPairs.push({
            sourceMarket: source.market,
            sourcePrice: source.price,
            destinationMarket: destination.market,
            destinationPrice: destination.price,
            difference: destination.price - source.price,
          });
        }
      });
    });

    return potentialPairs.sort(
      (left, right) =>
        right.difference - left.difference ||
        left.sourceMarket.localeCompare(right.sourceMarket) ||
        left.destinationMarket.localeCompare(right.destinationMarket)
    );
  }, [comparisonPrices]);

  const arrivalObservations = useMemo(
    () => collectArrivalObservations(records, selectedCrop),
    [records, selectedCrop]
  );

  const commonArrivalDate = useMemo(() => {
    const marketsByDate = new Map<string, Set<string>>();
    arrivalObservations.forEach((observation) => {
      if (observation.quantity === null) {
        return;
      }
      const markets = marketsByDate.get(observation.date) ?? new Set<string>();
      markets.add(observation.market);
      marketsByDate.set(observation.date, markets);
    });

    return Array.from(marketsByDate.entries())
      .filter(([, markets]) => markets.size >= 2)
      .map(([date]) => date)
      .sort((left, right) => right.localeCompare(left))[0] ?? "";
  }, [arrivalObservations]);

  const comparableArrivals = commonArrivalDate
    ? arrivalObservations
        .filter(
          (observation) =>
            observation.date === commonArrivalDate &&
            observation.quantity !== null
        )
        .sort(
          (left, right) =>
            (right.quantity ?? 0) - (left.quantity ?? 0)
        )
    : [];

  const latestArrivalDate = arrivalObservations[0]?.date ?? "";
  const latestArrivalObservations = latestArrivalDate
    ? arrivalObservations.filter(
        (observation) => observation.date === latestArrivalDate
      )
    : [];

  const sourceNames = Array.from(
    new Set(
      (effectiveDate
        ? comparisonPrices
        : dailyPrices.slice(0, 1)
      ).flatMap((observation) => observation.sources)
    )
  ).sort();

  if (loading) {
    return (
      <main className="p-8 text-center">
        <RefreshCw
          className="animate-spin mx-auto mb-4"
          size={32}
          color="#A3E635"
        />
        <h1 className="text-xl font-semibold">
          Loading recorded crop and market data...
        </h1>
      </main>
    );
  }

  if (error) {
    return (
      <main className="space-y-5">
        <GlassCard>
          <h1 className="text-3xl font-bold">Crop Transport</h1>
          <p role="alert" className="text-red-400 mt-4">
            {error}
          </p>
          <button
            type="button"
            className="primary-button mt-5 flex items-center gap-2"
            onClick={reloadRecords}
          >
            <RefreshCw size={18} />
            Retry
          </button>
        </GlassCard>
      </main>
    );
  }

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Truck size={32} color="#A3E635" />
            <h1 className="text-3xl font-bold">Crop Transport</h1>
          </div>
          <p className="text-[#A7B99B] mt-2">
            Compare recorded market prices before considering crop movement.
          </p>
        </div>

        <button
          type="button"
          className="secondary-button flex items-center gap-2"
          onClick={reloadRecords}
        >
          <RefreshCw size={18} />
          Update data
        </button>
      </section>

      <GlassCard>
        <div className="flex items-start gap-3">
          <AlertTriangle
            size={22}
            className="mt-0.5 shrink-0 text-amber-300"
          />
          <div>
            <h2 className="font-semibold text-amber-200">
              Price differences do not confirm surplus or demand
            </h2>
            <p className="text-sm text-[#A7B99B] mt-2">
              This view uses actual historical mandi records. A higher recorded
              arrival is not treated as available surplus, and a higher price
              is only a potential opportunity—not proof of destination demand
              or a profitable route.
            </p>
          </div>
        </div>
      </GlassCard>

      {cropOptions.length > 0 && (
        <GlassCard>
          <label
            htmlFor="transport-crop"
            className="block text-[#A7B99B] mb-2"
          >
            Select crop with recorded market data
          </label>
          <select
            id="transport-crop"
            value={selectedCrop}
            onChange={(event) => {
              setSelectedCrop(event.target.value);
              setSelectedDate("");
            }}
            className="w-full md:max-w-sm rounded-xl p-3 bg-[#20331A] border border-lime-400/20 text-white"
          >
            {cropOptions.map((crop) => (
              <option key={crop} value={crop}>
                {crop}
              </option>
            ))}
          </select>
        </GlassCard>
      )}

      {cropOptions.length === 0 ? (
        <GlassCard>
          <h2 className="text-xl font-semibold">No market records found</h2>
          <p className="text-[#A7B99B] mt-3">
            The SQLite history API returned no crop and market records. Price
            comparisons and redistribution opportunities cannot be calculated.
          </p>
        </GlassCard>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Markets with price records"
              value={String(marketOptions.length)}
              subtitle={selectedCrop}
              icon={MapPin}
            />
            <StatCard
              title="Comparable report date"
              value={effectiveDate ? formatDate(effectiveDate) : "Unavailable"}
              subtitle="Same crop and report date across markets"
              icon={ArrowDownUp}
              color="#60A5FA"
            />
            <StatCard
              title="Highest price difference"
              value={
                opportunities[0]
                  ? `${formatPrice(opportunities[0].difference)}/q`
                  : "Unavailable"
              }
              subtitle="Historical difference only; before transport costs"
              icon={Package}
              color="#FBBF24"
            />
            <StatCard
              title="Recorded arrival data"
              value={
                arrivalObservations.length > 0
                  ? String(arrivalObservations.length)
                  : "Unavailable"
              }
              subtitle="Does not represent available surplus"
              icon={Truck}
              color="#F87171"
            />
          </section>

          <GlassCard>
            <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-semibold">
                  Same-day market price comparison
                </h2>
                <p className="text-sm text-[#A7B99B] mt-2">
                  Common selling prices are averaged across valid records for
                  the same crop, market, and reporting date.
                </p>
              </div>
              {comparableDates.length > 0 && (
                <label className="block text-sm text-[#A7B99B]">
                  Reporting date
                  <select
                    value={effectiveDate}
                    onChange={(event) => setSelectedDate(event.target.value)}
                    className="block w-full mt-2 rounded-xl p-2.5 bg-[#20331A] border border-lime-400/20 text-white"
                  >
                    {comparableDates.map((date) => (
                      <option key={date} value={date}>
                        {formatDate(date)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {!effectiveDate ? (
              <p className="text-[#A7B99B]">
                No same-day price records are available in at least two
                markets for {selectedCrop}. A cross-market price difference
                cannot be calculated without comparable reporting dates.
              </p>
            ) : comparisonPrices.length < 2 ? (
              <p className="text-[#A7B99B]">
                Fewer than two markets have valid {selectedCrop} prices for
                {` ${formatDate(effectiveDate)}.`}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-black/20">
                    <tr>
                      {[
                        "Market",
                        "Recorded common selling price",
                        "Valid source records",
                        "Data source",
                        "Reporting date",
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
                    {comparisonPrices.map((observation) => (
                      <tr
                        key={`${observation.market}-${observation.date}`}
                        className="border-b border-white/10"
                      >
                        <td className="p-3">{observation.market}</td>
                        <td className="p-3 text-lime-300">
                          {formatPrice(observation.price)}/quintal
                        </td>
                        <td className="p-3">{observation.recordCount}</td>
                        <td className="p-3">
                          {observation.sources.join(", ") ||
                            "Source not recorded"}
                        </td>
                        <td className="p-3">{formatDate(observation.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>

          <GlassCard>
            <h2 className="text-xl font-semibold">
              Potential price opportunities for investigation
            </h2>
            <p className="text-sm text-[#A7B99B] mt-2">
              Source candidates have a lower recorded price; destination
              candidates have a higher price for the same crop and report date.
              Price difference is not net return.
            </p>

            {opportunities.length === 0 ? (
              <p className="text-[#A7B99B] mt-5">
                {effectiveDate
                  ? "No higher-price destination was found among the comparable market records."
                  : "No comparable same-day market prices are available."}
              </p>
            ) : (
              <>
                <p className="text-amber-300 text-sm mt-4">
                  No verified redistribution recommendation can be made because
                  source surplus and destination demand are not recorded.
                  These are price-only pairs for further investigation.
                </p>
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-black/20">
                      <tr>
                        {[
                          "Lower-price source candidate",
                          "Source price",
                          "Higher-price destination candidate",
                          "Destination price",
                          "Price difference",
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
                      {opportunities.slice(0, 20).map((opportunity) => (
                        <tr
                          key={`${opportunity.sourceMarket}-${opportunity.destinationMarket}`}
                          className="border-b border-white/10"
                        >
                          <td className="p-3">{opportunity.sourceMarket}</td>
                          <td className="p-3">
                            {formatPrice(opportunity.sourcePrice)}/q
                          </td>
                          <td className="p-3">
                            {opportunity.destinationMarket}
                          </td>
                          <td className="p-3">
                            {formatPrice(opportunity.destinationPrice)}/q
                          </td>
                          <td className="p-3 text-lime-300">
                            {formatPrice(opportunity.difference)}/q
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-[#A7B99B] mt-3">
                  Comparison date: {formatDate(effectiveDate)}. Prices are
                  historical records in rupees per quintal. No distance,
                  transport cost, handling cost, shipment quantity, or demand
                  is included.
                </p>
              </>
            )}
          </GlassCard>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <GlassCard>
              <h2 className="text-xl font-semibold">
                Recorded arrivals, not surplus
              </h2>
              <p className="text-sm text-[#A7B99B] mt-2">
                Arrival observations are shown as reported. They are not
                assumed to be available inventory or surplus.
              </p>

              {arrivalObservations.length === 0 ? (
                <p className="text-amber-300 mt-5">
                  No crop arrival quantities are recorded for {selectedCrop}
                  {` in the SQLite history. No surplus market can be identified.`}
                </p>
              ) : comparableArrivals.length > 1 ? (
                <div className="overflow-x-auto mt-4">
                  <p className="text-sm text-[#A7B99B] mb-3">
                    Comparable reported values for {formatDate(commonArrivalDate)}.
                    The source data does not record an arrival unit.
                  </p>
                  <table className="w-full text-sm text-left">
                    <thead className="bg-black/20">
                      <tr>
                        {["Market", "Recorded arrival", "Source records"].map(
                          (heading) => (
                            <th
                              key={heading}
                              className="p-3 text-[#D9F99D]"
                            >
                              {heading}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {comparableArrivals.map((observation) => (
                        <tr
                          key={`${observation.market}-${observation.date}`}
                          className="border-b border-white/10"
                        >
                          <td className="p-3">{observation.market}</td>
                          <td className="p-3">
                            {observation.quantity?.toLocaleString("en-IN")}
                          </td>
                          <td className="p-3">{observation.recordCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  <p className="text-amber-300">
                    Arrival values exist, but there are no unambiguous reports
                    for at least two markets on the same date. Market ranking
                    is not supported.
                  </p>
                  {latestArrivalObservations.map((observation) => (
                    <p
                      key={`${observation.market}-${observation.date}`}
                      className="text-sm text-[#A7B99B]"
                    >
                      {observation.market} · {formatDate(observation.date)} ·{" "}
                      {observation.ambiguous
                        ? "Multiple different record values; no total calculated"
                        : `${observation.quantity?.toLocaleString("en-IN")} as recorded`}
                    </p>
                  ))}
                </div>
              )}
            </GlassCard>

            <GlassCard>
              <h2 className="text-xl font-semibold">Transport economics</h2>
              <p className="text-sm text-[#A7B99B] mt-2">
                Net returns are not calculated unless actual shipment quantity
                and transport cost data are available.
              </p>
              <ul className="space-y-3 mt-5 text-sm">
                <li className="flex items-start gap-2">
                  <span className="text-amber-300">Unavailable:</span>
                  <span>
                    Shipment quantity. Recorded market arrivals, even if
                    present, do not establish transferable surplus.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-300">Unavailable:</span>
                  <span>
                    Route distance, transport or handling cost, and vehicle
                    availability.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-300">Unavailable:</span>
                  <span>
                    Verified destination demand or a purchase commitment.
                  </span>
                </li>
              </ul>
              <p className="text-xs text-[#A7B99B] mt-5">
                Therefore no net-return figure or confirmed redistribution
                recommendation is shown.
              </p>
            </GlassCard>
          </section>

          <GlassCard>
            <h2 className="text-xl font-semibold">Data transparency</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-sm">
              <p>
                <span className="text-[#A7B99B]">Data source: </span>
                SQLite <code>mandi_prices</code> records returned by the Flask
                history API
              </p>
              <p>
                <span className="text-[#A7B99B]">Selected crop: </span>
                {selectedCrop}
              </p>
              <p>
                <span className="text-[#A7B99B]">Price reporting date: </span>
                {effectiveDate ? formatDate(effectiveDate) : "No comparable date"}
              </p>
              <p>
                <span className="text-[#A7B99B]">Recorded provider: </span>
                {sourceNames.join(", ") || "Not recorded in source rows"}
              </p>
            </div>
            <p className="text-xs text-[#A7B99B] mt-4">
              Historical prices are actual records, aggregated as average valid
              modal price by crop, market, and date. Price differences are
              arithmetic comparisons only; no demand, surplus, distance, cost,
              or transport outcome is simulated.
            </p>
          </GlassCard>
        </>
      )}
    </main>
  );
}
