
import { useState } from "react";
import {
  Sprout,
  Package,
  Warehouse,
  AlertTriangle,
  RefreshCw,
  Play,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";

import GlassCard from "../components/common/GlassCard";
import StatCard from "../components/common/StatCard";
import { demoMarkets } from "../mocks/demoData";
import { calculateMarketBalance } from "../utils/calculations";

export default function MarketIntelligence() {
  const [market, setMarket] = useState(demoMarkets[0]);

  const [arrivals, setArrivals] = useState(market.arrivals);
  const [demand, setDemand] = useState(market.demand);
  const [storage, setStorage] = useState(market.storage);

  const [result, setResult] = useState(
    calculateMarketBalance(market)
  );

  const [analyzed, setAnalyzed] = useState(market);

  function changeMarket(name: string) {
    const selected = demoMarkets.find(
      (item) => item.market === name
    );

    if (!selected) return;

    setMarket(selected);
    setArrivals(selected.arrivals);
    setDemand(selected.demand);
    setStorage(selected.storage);
    setAnalyzed(selected);
    setResult(calculateMarketBalance(selected));
  }

  function analyzeMarket() {
    const updatedMarket = {
      ...market,
      arrivals,
      demand,
      storage,
    };

    setAnalyzed(updatedMarket);
    setResult(calculateMarketBalance(updatedMarket));
  }

  function resetParameters() {
    setArrivals(market.arrivals);
    setDemand(market.demand);
    setStorage(market.storage);
    setAnalyzed(market);
    setResult(calculateMarketBalance(market));
  }

  const pending =
    arrivals !== analyzed.arrivals ||
    demand !== analyzed.demand ||
    storage !== analyzed.storage;

  const condition =
    result.unabsorbedSurplus > 0
      ? "Surplus Risk"
      : result.shortage > 0
      ? "Shortage"
      : result.surplus > 0
      ? "Surplus Absorbed"
      : "Balanced";

  const chartData = [
    {
      name: "Arrivals",
      value: analyzed.arrivals,
      color: "#A3E635",
    },
    {
      name: "Demand",
      value: analyzed.demand,
      color: "#60A5FA",
    },
    {
      name: "Stored",
      value: result.storedQuantity,
      color: "#FBBF24",
    },
    {
      name: "Unabsorbed",
      value: result.unabsorbedSurplus,
      color: "#F87171",
    },
    {
      name: "Shortage",
      value: result.shortage,
      color: "#FB923C",
    },
  ];

  return (
    <main className="space-y-6">

      <section className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <div className="flex items-center gap-3">
            <Sprout size={32} color="#A3E635" />

            <h1 className="text-3xl font-bold">
              Market Intelligence
            </h1>
          </div>

          <p className="text-[#A7B99B] mt-2">
            Agricultural supply-demand mismatch simulator
          </p>

          <p className="text-amber-300 text-sm mt-2">
            Synthetic Demo Mode — not actual market data
          </p>
        </div>

        <select
          aria-label="Select market"
          value={market.market}
          onChange={(e) => changeMarket(e.target.value)}
        >
          {demoMarkets.map((item) => (
            <option key={item.market} value={item.market}>
              {item.market}
            </option>
          ))}
        </select>

      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        <GlassCard>

          <h2 className="text-xl font-semibold mb-6">
            Simulation Parameters
          </h2>

          <div className="space-y-6">

            <div>
              <label
                htmlFor="arrivals"
                className="flex justify-between"
              >
                Crop Arrivals
                <span className="text-[#A3E635]">
                  {arrivals} q
                </span>
              </label>

              <input
                id="arrivals"
                type="range"
                min="0"
                max="3000"
                step="50"
                value={arrivals}
                onChange={(e) =>
                  setArrivals(Number(e.target.value))
                }
                className="w-full accent-lime-400 mt-3"
              />
            </div>

            <div>
              <label
                htmlFor="demand"
                className="flex justify-between"
              >
                Market Demand
                <span className="text-[#A3E635]">
                  {demand} q
                </span>
              </label>

              <input
                id="demand"
                type="range"
                min="0"
                max="3000"
                step="50"
                value={demand}
                onChange={(e) =>
                  setDemand(Number(e.target.value))
                }
                className="w-full accent-lime-400 mt-3"
              />
            </div>

            <div>
              <label
                htmlFor="storage"
                className="flex justify-between"
              >
                Available Storage
                <span className="text-[#A3E635]">
                  {storage} q
                </span>
              </label>

              <input
                id="storage"
                type="range"
                min="0"
                max="1500"
                step="50"
                value={storage}
                onChange={(e) =>
                  setStorage(Number(e.target.value))
                }
                className="w-full accent-lime-400 mt-3"
              />
            </div>

            <div className="flex flex-wrap gap-3">

              <button
                onClick={analyzeMarket}
                className="primary-button flex items-center gap-2"
              >
                <Play size={18} />
                Analyze Market
              </button>

              <button
                onClick={resetParameters}
                className="secondary-button flex items-center gap-2"
              >
                <RefreshCw size={18} />
                Reset
              </button>

            </div>

            {pending && (
              <p className="text-amber-300 text-sm">
                Parameters changed. Click Analyze Market
                to update the results.
              </p>
            )}

          </div>

        </GlassCard>

        <GlassCard>

          <h2 className="text-xl font-semibold mb-5">
            Supply-Demand Analysis
          </h2>

          <ResponsiveContainer width="100%" height={300}>

            <BarChart data={chartData}>

              <CartesianGrid
                stroke="#405436"
                strokeDasharray="3 3"
              />

              <XAxis
                dataKey="name"
                stroke="#A7B99B"
                tick={{ fontSize: 11 }}
              />

              <YAxis stroke="#A7B99B" unit=" q" />

              <Tooltip
                contentStyle={{
                  background: "#20331A",
                  border: "1px solid #405436",
                  borderRadius: "12px",
                }}
                itemStyle={{ color: "#F5F7EF" }}
              />

              <Bar
                dataKey="value"
                name="Quantity (q)"
                radius={[8, 8, 0, 0]}
              >
                {chartData.map((item) => (
                  <Cell
                    key={item.name}
                    fill={item.color}
                  />
                ))}
              </Bar>

            </BarChart>

          </ResponsiveContainer>

        </GlassCard>

      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <StatCard
          title="Total Surplus"
          value={`${result.surplus} q`}
          subtitle="Supply exceeding demand"
          icon={Package}
        />

        <StatCard
          title="Stored Quantity"
          value={`${result.storedQuantity} q`}
          subtitle="Surplus absorbed by storage"
          icon={Warehouse}
          color="#60A5FA"
        />

        <StatCard
          title="Unabsorbed Surplus"
          value={`${result.unabsorbedSurplus} q`}
          subtitle="Potential wastage risk"
          icon={AlertTriangle}
          color="#F87171"
        />

        <StatCard
          title="Shortage"
          value={`${result.shortage} q`}
          subtitle="Unfulfilled demand"
          icon={Package}
          color="#FBBF24"
        />

      </section>

      <GlassCard>

        <h2 className="text-xl font-semibold">
          Market Condition
        </h2>

        <h3
          className="text-3xl font-bold mt-4"
          style={{
            color:
              result.unabsorbedSurplus > 0
                ? "#F87171"
                : result.shortage > 0
                ? "#FBBF24"
                : "#A3E635",
          }}
        >
          {condition}
        </h3>

        <p className="text-[#A7B99B] mt-3">
          {result.unabsorbedSurplus > 0
            ? `Consider redistributing ${result.unabsorbedSurplus} quintals to deficit markets.`
            : result.shortage > 0
            ? `An additional ${result.shortage} quintals are needed to satisfy estimated demand.`
            : result.surplus > 0
            ? "Available storage can absorb the excess supply."
            : "Current arrivals match estimated demand."}
        </p>

      </GlassCard>

    </main>
  );
}
