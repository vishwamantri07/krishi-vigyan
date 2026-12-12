
import type { MarketData } from "../types";

export const demoMarkets: MarketData[] = [
  {
    market: "Hubballi",
    commodity: "Tomato",
    modalPrice: 2400,
    arrivals: 1500,
    demand: 1000,
    storage: 200,
    transportCost: 120,
  },
  {
    market: "Bengaluru",
    commodity: "Tomato",
    modalPrice: 3100,
    arrivals: 800,
    demand: 1000,
    storage: 100,
    transportCost: 350,
  },
  {
    market: "Belagavi",
    commodity: "Tomato",
    modalPrice: 2850,
    arrivals: 900,
    demand: 1000,
    storage: 150,
    transportCost: 180,
  },
];

export const dataSource = "Synthetic Demo Data";
