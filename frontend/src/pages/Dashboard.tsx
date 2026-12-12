
import { useState } from "react";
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

const demoPrices = [
  { day: "Day 1", actual: 2700 },
  { day: "Day 2", actual: 2850 },
  { day: "Day 3", actual: 2600 },
  { day: "Day 4", actual: 2500 },
  { day: "Day 5", actual: 2400, forecast: 2400 },
  { day: "Day 6", forecast: 2250 },
  { day: "Day 7", forecast: 2100 },
  { day: "Day 8", forecast: 2040 },
];

const markets = [
  {
    name: "Hubballi",
    status: "Surplus",
    quantity: 300,
    color: "#F87171",
  },
  {
    name: "Bengaluru",
    status: "Shortage",
    quantity: 200,
    color: "#FBBF24",
  },
  {
    name: "Belagavi",
    status: "Shortage",
    quantity: 100,
    color: "#FBBF24",
  },
];

export default function Dashboard() {
  const [crop, setCrop] = useState("Tomato");

  const multiplier = crop === "Tomato" ? 1 : 0.75;

  const prices = demoPrices.map((row) => ({
    day: row.day,
    actual:
      row.actual === undefined
        ? undefined
        : row.actual * multiplier,
    forecast:
      row.forecast === undefined
        ? undefined
        : row.forecast * multiplier,
  }));

  return (
    <main className="space-y-6">

      <section className="flex flex-wrap justify-between items-center gap-4">

        <div>
          <p className="text-[#A3E635] text-sm">
            AGRICULTURAL INTELLIGENCE PLATFORM
          </p>

          <h1 className="text-3xl md:text-4xl font-bold mt-2">
            Market Intelligence
          </h1>

          <p className="text-[#D9F99D] mt-2">
            Predict. Prevent. Optimize.
          </p>

          <p className="text-amber-300 text-sm mt-2">
            Synthetic Demo Mode — illustrative values
          </p>
        </div>

        <select
          aria-label="Select crop"
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
        >
          <option>Tomato</option>
          <option>Onion</option>
        </select>

      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <StatCard
          title="Modal Price"
          value={`₹${2400 * multiplier}/q`}
          subtitle="Synthetic example"
          icon={IndianRupee}
        />

        <StatCard
          title="Price Trend"
          value="-15%"
          subtitle="Illustrative forecast change"
          icon={TrendingDown}
          color="#F87171"
        />

        <StatCard
          title="Unabsorbed Surplus"
          value="300 q"
          subtitle="Scenario assumption"
          icon={Package}
          color="#FBBF24"
        />

        <StatCard
          title="Best Market"
          value="Belagavi"
          subtitle="Example recommendation"
          icon={MapPin}
        />

      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">

        <GlassCard className="xl:col-span-2">

          <h2 className="text-xl font-semibold">
            {crop} Price Forecast
          </h2>

          <p className="text-sm text-[#A7B99B] mb-5">
            Synthetic historical and forecast series
          </p>

          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={prices}>

              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#405436"
              />

              <XAxis
                dataKey="day"
                stroke="#A7B99B"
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
                dataKey="actual"
                name="Historical (demo)"
                stroke="#A3E635"
                strokeWidth={3}
              />

              <Line
                type="linear"
                dataKey="forecast"
                name="Forecast (demo)"
                stroke="#60A5FA"
                strokeDasharray="6 4"
                strokeWidth={3}
              />

            </LineChart>
          </ResponsiveContainer>

          <Link
            to="/forecast"
            className="secondary-button inline-flex items-center gap-2 mt-4"
          >
            View Forecast <ArrowRight size={16} />
          </Link>

        </GlassCard>

        <GlassCard>

          <h2 className="text-xl font-semibold mb-4">
            Market Alerts
          </h2>

          <div className="space-y-4">

            {markets.map((market) => (
              <div
                key={market.name}
                className="bg-black/20 rounded-xl p-4"
              >
                <h3 className="font-semibold">
                  {market.name}
                </h3>

                <p
                  className="text-xl font-bold mt-1"
                  style={{ color: market.color }}
                >
                  {market.quantity} q
                </p>

                <p className="text-sm">
                  {market.status}
                </p>
              </div>
            ))}

          </div>

          <Link
            to="/markets"
            className="secondary-button inline-block mt-4"
          >
            Analyze Markets
          </Link>

        </GlassCard>

      </section>

      <GlassCard>

        <h2 className="text-xl font-semibold mb-4">
          Quick Actions
        </h2>

        <div className="flex flex-wrap gap-3">

          <Link to="/simulation" className="primary-button">
            Simulate Market Shock
          </Link>

          <Link to="/advisor" className="secondary-button">
            Find Best Market
          </Link>

          <Link to="/redistribution" className="secondary-button">
            Optimize Redistribution
          </Link>

          <Link to="/data" className="secondary-button">
            Upload Dataset
          </Link>

        </div>

      </GlassCard>

    </main>
  );
}
