
import { useState } from "react";
import { Truck, Users, TrendingUp } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  Cell,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale } from "../i18n/translations";
import { optimizePool } from "../utils/poolOptimizer";
import type { PoolInput } from "../utils/poolOptimizer";

const initialInput: PoolInput = {
  crop: "Tomato",
  quantity: 8,
  corridor: "NH48",
  destination: "Bengaluru",
  capacity: 30,
  demandCapacity: 30,
  soloFreight: 8000,
  truckFreight: 10800,
  localFreight: 800,
  localPrice: 2400,
  marketPrice: 3100,
  pickupDay: 0,
};

const money = (value: number) =>
  value.toLocaleString(getActiveLocale(), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });

export default function TruckPool() {
  const { t } = useLanguage();
  const [input, setInput] =
    useState<PoolInput>(initialInput);
  const [source, setSource] = useState("Hubballi");

  const [result, setResult] = useState(
    () => optimizePool(initialInput)
  );

  const [applied, setApplied] =
    useState<PoolInput>(initialInput);
  const [appliedSource, setAppliedSource] =
    useState("Hubballi");

  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const pending =
    JSON.stringify(input) !== JSON.stringify(applied) ||
    source !== appliedSource;

  function update<K extends keyof PoolInput>(
    key: K,
    value: PoolInput[K]
  ) {
    setInput((previous) => ({
      ...previous,
      [key]: value,
    }));

    setConfirmed(false);
    setError("");
  }

  function updateSource(value: string) {
    setSource(value);
    setConfirmed(false);
    setError("");
  }

  function calculate() {
    try {
      if (input.quantity > input.capacity) {
        throw new Error(
          "Your quantity cannot be greater than the total truck capacity."
        );
      }

      if (!source.trim()) {
        throw new Error("Enter a pickup location.");
      }

      const output = optimizePool(input);
      setResult(output);
      setApplied({ ...input });
      setAppliedSource(source.trim());
      setConfirmed(false);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to calculate pool."
      );
    }
  }

  const chartData = [
    { name: t("Sell locally"), revenue: result.localNet },
    { name: t("Hire a truck yourself"), revenue: result.soloNet },
    ...(result.poolAvailable
      ? [{ name: t("Share a truck"), revenue: result.pooledNet }]
      : []),
  ];
  const remainingCapacity = Math.max(
    0,
    applied.capacity - result.totalQuantity
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <Truck size={34} color="#A3E635" />

          <h1 className="text-3xl font-bold">
            {t("Truck Pool")}
          </h1>
        </div>

        <p className="text-[#A7B99B] mt-2">
          {t("Share a truck with other farmers going the same way.")}
        </p>

        <p role="status" className="text-yellow-300 text-sm mt-2">
          {t("Example only — no live truck listings are connected. Pool estimates use sample farmers and assumed costs; they do not confirm pickup locations or actual truck availability.")}
        </p>
      </div>

      <GlassCard>
        <h2 className="text-xl font-bold mb-5">
          {t("Find a Shared Truck")}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          <label className="flex flex-col gap-2 text-lg font-medium">
            {t("Crop")}

            <select
              aria-label={t("Crop")}
              className="w-full rounded-xl border border-[#405436] bg-[#20331A] px-4 py-3 text-lg text-white"
              value={input.crop}
              onChange={(e) =>
                update("crop", e.target.value)
              }
            >
              <option value="Tomato">{t("Tomato")}</option>
              <option value="Onion">{t("Onion")}</option>
              <option value="Potato">{t("Potato")}</option>
            </select>
          </label>

          <label className="flex flex-col gap-2 text-lg font-medium">
            {t("Source")}

            <input
              aria-label={t("Source")}
              className="w-full rounded-xl border border-[#405436] bg-[#20331A] px-4 py-3 text-lg text-white placeholder:text-[#A7B99B]"
              type="text"
              placeholder={t("Pickup village, town, or market")}
              value={source}
              onChange={(e) => updateSource(e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-2 text-lg font-medium">
            {t("Destination")}

            <select
              aria-label={t("Destination")}
              className="w-full rounded-xl border border-[#405436] bg-[#20331A] px-4 py-3 text-lg text-white"
              value={input.destination}
              onChange={(e) =>
                update("destination", e.target.value)
              }
            >
              <option>Bengaluru</option>
              <option>Hubballi</option>
              <option>Belagavi</option>
            </select>
          </label>

          <label className="flex flex-col gap-2 text-lg font-medium">
            {t("Your Quantity (quintals)")}

            <input
              aria-label={t("Your Quantity (quintals)")}
              className="w-full rounded-xl border border-[#405436] bg-[#20331A] px-4 py-3 text-lg text-white"
              type="number"
              min="0"
              max={input.capacity}
              step="0.1"
              value={
                Number.isNaN(input.quantity)
                  ? ""
                  : input.quantity
              }
              onChange={(e) =>
                update("quantity", e.target.valueAsNumber)
              }
            />
          </label>

          <label className="flex flex-col gap-2 text-lg font-medium">
            {t("Total Truck Capacity (quintals)")}

            <input
              aria-label={t("Total Truck Capacity (quintals)")}
              className="w-full rounded-xl border border-[#405436] bg-[#20331A] px-4 py-3 text-lg text-white"
              type="number"
              min="1"
              step="0.1"
              value={
                Number.isNaN(input.capacity)
                  ? ""
                  : input.capacity
              }
              onChange={(e) =>
                update("capacity", e.target.valueAsNumber)
              }
            />
          </label>

          <label className="flex flex-col gap-2 text-lg font-medium">
            {t("Remaining Capacity")}

            <input
              aria-label={t("Remaining Capacity")}
              className="w-full rounded-xl border border-[#405436] bg-black/30 px-4 py-3 text-lg text-lime-300"
              type="text"
              readOnly
              value={
                pending
                  ? t("Search to update")
                  : `${remainingCapacity.toLocaleString(getActiveLocale())} ${
                      t(remainingCapacity === 1 ? "quintal" : "quintals")
                    }`
              }
            />
            <span className="text-sm font-normal text-[#A7B99B]">
              {t("Based on the last pool calculation.")}
            </span>
          </label>
        </div>

        <div className="flex flex-wrap gap-3 mt-6">
          <button
            type="button"
            className="primary-button px-6 py-3 text-lg disabled:opacity-50"
            onClick={calculate}
            disabled={
              !Number.isFinite(input.quantity) ||
              input.quantity <= 0 ||
              !Number.isFinite(input.capacity) ||
              input.capacity <= 0 ||
              input.quantity > input.capacity ||
              !source.trim()
            }
          >
            {t("Find Available Trucks")}
          </button>
        </div>

        {Number.isFinite(input.quantity) &&
          input.quantity > input.capacity && (
            <p role="alert" className="text-red-300 mt-4">
              {t("Your quantity cannot be greater than the total truck capacity.")}
            </p>
          )}

        {error && (
          <p role="alert" className="text-red-300 mt-4">
            {t(error)}
          </p>
        )}

        {pending && (
          <p className="text-yellow-300 mt-4">
            {t("Inputs changed. Search again to update the sample estimate.")}
          </p>
        )}
      </GlassCard>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <GlassCard>
          <Users color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            {t("Farmers in example pool")}
          </p>

          <h2 className="text-3xl font-bold">
            {result.poolAvailable
              ? result.selected.length + 1
              : 0}
          </h2>
        </GlassCard>

        <GlassCard>
          <Truck color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            {t("Total Crop in Truck")}
          </p>

          <h2 className="text-3xl font-bold">
            {result.totalQuantity} q
          </h2>
        </GlassCard>

        <GlassCard>
          <TrendingUp color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            {t("Estimated Transport Savings")}
          </p>

          <h2 className="text-3xl font-bold text-[#A3E635]">
            {result.poolAvailable &&
            result.savingsPercent !== null
              ? `${result.savingsPercent.toFixed(1)}%`
              : t("N/A")}
          </h2>
        </GlassCard>

        <GlassCard>
          <TrendingUp color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            {t("Estimated Extra Money vs Own Truck")}
          </p>

          <h2 className="text-2xl font-bold text-[#A3E635]">
            {result.poolAvailable
              ? money(result.pooledNet - result.soloNet)
              : t("N/A")}
          </h2>
        </GlassCard>
      </div>

      <GlassCard>
        <h2 className="text-xl font-bold mb-4">
          {t("Truck Space Used")}
        </h2>

        <div className="flex justify-between mb-2">
          <span>
            {result.totalQuantity} / {applied.capacity} q
          </span>

          <span>
            {result.utilization.toFixed(1)}%
          </span>
        </div>

        <div className="h-5 bg-white/10 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#A3E635] transition-all duration-700"
            style={{
              width: `${Math.min(
                Math.max(result.utilization, 0),
                100
              )}%`,
            }}
          />
        </div>
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-bold mb-4">
          {t("Example Shared Load")}
        </h2>

        <p className="text-sm text-yellow-300 mb-4">
          {t("These are sample farmers, not live truck listings. This page cannot verify availability or book a real truck.")}
        </p>

        {!result.poolAvailable ? (
          <p className="text-yellow-300">
            {t("No example pool matches these crop and destination settings. Live truck availability cannot be checked.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/20">
                  <th className="p-3">{t("Farmer")}</th>
                  <th className="p-3">{t("Location")}</th>
                  <th className="p-3">{t("Crop")}</th>
                  <th className="p-3">{t("Quantity (quintals)")}</th>
                  <th className="p-3">{t("Share of Transport Cost")}</th>
                </tr>
              </thead>

              <tbody>
                <tr className="border-b border-white/10">
                  <td className="p-3">{t("You")}</td>
                  <td className="p-3">{appliedSource}</td>
                  <td className="p-3">{t(applied.crop)}</td>
                  <td className="p-3">
                    {applied.quantity} q
                  </td>
                  <td className="p-3">
                    {money(result.pooledFreight)}
                  </td>
                </tr>

                {result.allocations.map((farmer) => (
                  <tr
                    key={farmer.id}
                    className="border-b border-white/10"
                  >
                    <td className="p-3">{farmer.name}</td>
                    <td className="p-3">{farmer.village}</td>
                    <td className="p-3">{t(farmer.crop)}</td>
                    <td className="p-3">
                      {farmer.quantity} q
                    </td>
                    <td className="p-3">
                      {money(farmer.freight)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-bold mb-5">
          {t("Estimated Money After Transport")}
        </h2>

        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#ffffff20"
              />

              <XAxis
                dataKey="name"
                stroke="#D9F99D"
              />

              <YAxis stroke="#D9F99D" />

              <Tooltip
                contentStyle={{
                  backgroundColor: "#20331a",
                  borderRadius: "12px",
                  color: "#ffffff",
                }}
              />

              <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
                {chartData.map((item, index) => (
                  <Cell
                    key={item.name}
                    fill={
                      ["#94A3B8", "#FBBF24", "#A3E635"][index]
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="grid md:grid-cols-3 gap-4 mt-5">
          {chartData.map((item) => (
            <div
              key={item.name}
              className="bg-white/5 rounded-xl p-4"
            >
              <p>{item.name}</p>

              <h3 className="text-xl font-bold mt-2">
                {money(item.revenue)}
              </h3>
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard>
        <h2 className="text-xl font-bold text-[#A3E635]">
          {t("Example Suggestion")}
        </h2>

        {result.marketUnlocked ? (
          <p className="mt-4">
            {t("In this example, sharing a truck may make sending your crop to {destination} more worthwhile.", {
              destination: t(applied.destination),
            })}
          </p>
        ) : result.poolRecommended ? (
          <p className="mt-4">
            {t("Sharing a truck may leave you with more money after transport in this example.")}
          </p>
        ) : (
          <p className="mt-4">
            {result.localNet >= result.soloNet
              ? t("Selling nearby may be better in this example.")
              : t("Using your own truck may be better in this example.")}
          </p>
        )}

        {result.poolAvailable && (
          <p className="mt-3 text-[#A7B99B]">
            {t("Shared transport cost per quintal")}:{" "}
            {money(result.freightPerQuintal)}
          </p>
        )}

        <button
          className="primary-button mt-5"
          disabled={
            !result.poolRecommended ||
            pending ||
            Boolean(error) ||
            confirmed
          }
          onClick={() => setConfirmed(true)}
        >
          {confirmed
            ? t("Example Pool Confirmed")
            : t("Confirm Virtual Pool")}
        </button>

        {confirmed && (
          <p role="status" className="text-[#A3E635] mt-4">
            {t("Example pool confirmed. No actual truck has been booked.")}
          </p>
        )}

        <p className="text-xs text-[#A7B99B] mt-5">
          {t("These examples do not include growing costs, spoilage, or other selling costs. All transport figures are assumptions.")}
        </p>
      </GlassCard>
    </div>
  );
}
