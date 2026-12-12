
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
  value.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });

const numericFields: {
  key: keyof Omit<
    PoolInput,
    "crop" | "corridor" | "destination"
  >;
  label: string;
}[] = [
  { key: "quantity", label: "Your harvest (quintals)" },
  { key: "capacity", label: "Truck capacity (quintals)" },
  {
    key: "demandCapacity",
    label: "Destination demand capacity (quintals)",
  },
  { key: "localPrice", label: "Local price (₹/q)" },
  { key: "marketPrice", label: "Destination price (₹/q)" },
  { key: "soloFreight", label: "Solo freight (₹)" },
  { key: "truckFreight", label: "Shared truck freight (₹)" },
  { key: "localFreight", label: "Local freight (₹)" },
  { key: "pickupDay", label: "Pickup day (0 = today)" },
];

export default function TruckPool() {
  const [input, setInput] =
    useState<PoolInput>(initialInput);

  const [result, setResult] = useState(
    () => optimizePool(initialInput)
  );

  const [applied, setApplied] =
    useState<PoolInput>(initialInput);

  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const pending =
    JSON.stringify(input) !== JSON.stringify(applied);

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

  function calculate() {
    try {
      const output = optimizePool(input);
      setResult(output);
      setApplied({ ...input });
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

  function reset() {
    setInput(initialInput);
    setApplied(initialInput);
    setResult(optimizePool(initialInput));
    setConfirmed(false);
    setError("");
  }

  const chartData = [
    { name: "Local mandi", revenue: result.localNet },
    { name: "Solo truck", revenue: result.soloNet },
    ...(result.poolAvailable
      ? [{ name: "Shared truck", revenue: result.pooledNet }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <Truck size={34} color="#A3E635" />

          <h1 className="text-3xl font-bold">
            KRISHI-POOL
          </h1>
        </div>

        <p className="text-[#A7B99B] mt-2">
          Cooperative Freight Sharing for Small Farmers
        </p>

        <p className="text-yellow-300 text-sm mt-2">
          Simulation mode — fictional farmers and assumed
          prices, freight and demand.
        </p>
      </div>

      <GlassCard>
        <h2 className="text-xl font-bold mb-5">
          Enter Harvest Details
        </h2>

        <div className="grid md:grid-cols-3 gap-4">
          <label className="flex flex-col gap-2">
            Crop

            <select
              value={input.crop}
              onChange={(e) =>
                update("crop", e.target.value)
              }
            >
              <option>Tomato</option>
              <option>Onion</option>
              <option>Potato</option>
            </select>
          </label>

          <label className="flex flex-col gap-2">
            Destination

            <select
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

          <label className="flex flex-col gap-2">
            Transport corridor

            <select
              value={input.corridor}
              onChange={(e) =>
                update("corridor", e.target.value)
              }
            >
              <option>NH48</option>
              <option>NH52</option>
            </select>
          </label>

          {numericFields.map((field) => (
            <label
              key={field.key}
              className="flex flex-col gap-2"
            >
              {field.label}

              <input
                type="number"
                min="0"
                value={
                  Number.isNaN(input[field.key])
                    ? ""
                    : input[field.key]
                }
                onChange={(e) =>
                  update(
                    field.key,
                    e.target.valueAsNumber
                  )
                }
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 mt-6">
          <button
            className="primary-button"
            onClick={calculate}
          >
            Find Best Truck Pool
          </button>

          <button
            className="secondary-button"
            onClick={reset}
          >
            Reset
          </button>
        </div>

        {error && (
          <p role="alert" className="text-red-300 mt-4">
            {error}
          </p>
        )}

        {pending && (
          <p className="text-yellow-300 mt-4">
            Inputs changed. Calculate again to update results.
          </p>
        )}
      </GlassCard>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <GlassCard>
          <Users color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            Matched Farmers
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
            Combined Load
          </p>

          <h2 className="text-3xl font-bold">
            {result.totalQuantity} q
          </h2>
        </GlassCard>

        <GlassCard>
          <TrendingUp color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            Freight Savings
          </p>

          <h2 className="text-3xl font-bold text-[#A3E635]">
            {result.poolAvailable &&
            result.savingsPercent !== null
              ? `${result.savingsPercent.toFixed(1)}%`
              : "N/A"}
          </h2>
        </GlassCard>

        <GlassCard>
          <TrendingUp color="#A3E635" />

          <p className="text-[#A7B99B] mt-3">
            Revenue Gain vs Solo
          </p>

          <h2 className="text-2xl font-bold text-[#A3E635]">
            {result.poolAvailable
              ? money(result.pooledNet - result.soloNet)
              : "N/A"}
          </h2>
        </GlassCard>
      </div>

      <GlassCard>
        <h2 className="text-xl font-bold mb-4">
          Truck Capacity Utilization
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
          Compatible Farmers
        </h2>

        {!result.poolAvailable ? (
          <p className="text-yellow-300">
            No compatible farmer pool is available.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/20">
                  <th className="p-3">Farmer</th>
                  <th className="p-3">Location</th>
                  <th className="p-3">Crop</th>
                  <th className="p-3">Quantity</th>
                  <th className="p-3">Freight Share</th>
                </tr>
              </thead>

              <tbody>
                <tr className="border-b border-white/10">
                  <td className="p-3">You</td>
                  <td className="p-3">Your pickup</td>
                  <td className="p-3">{applied.crop}</td>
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
                    <td className="p-3">{farmer.crop}</td>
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
          Solo vs Pooled Net Selling Revenue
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
          Smart Farmer Recommendation
        </h2>

        {result.marketUnlocked ? (
          <p className="mt-4">
            Market Unlocked! Cooperative transportation
            makes {applied.destination} more profitable
            than both local selling and solo transportation.
          </p>
        ) : result.poolRecommended ? (
          <p className="mt-4">
            Shared transportation provides the highest
            estimated net selling revenue.
          </p>
        ) : (
          <p className="mt-4">
            {result.localNet >= result.soloNet
              ? "Local selling is currently recommended."
              : "Solo transportation is currently recommended."}
          </p>
        )}

        {result.poolAvailable && (
          <p className="mt-3 text-[#A7B99B]">
            Shared freight per quintal:{" "}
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
            ? "Simulation Confirmed"
            : "Confirm Virtual Pool"}
        </button>

        {confirmed && (
          <p role="status" className="text-[#A3E635] mt-4">
            Virtual pool confirmed successfully.
            No actual truck has been booked.
          </p>
        )}

        <p className="text-xs text-[#A7B99B] mt-5">
          Net selling revenue excludes production costs,
          spoilage and other selling expenses.
          All logistics inputs are simulation assumptions.
        </p>
      </GlassCard>
    </div>
  );
}
