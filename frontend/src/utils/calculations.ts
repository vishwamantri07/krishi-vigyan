
import type {
  MarketData,
  MarketBalance,
} from "../types";

export function calculateMarketBalance(
  market: MarketData
): MarketBalance {
  const surplus = Math.max(
    0,
    market.arrivals - market.demand
  );

  const shortage = Math.max(
    0,
    market.demand - market.arrivals
  );

  const storedQuantity = Math.min(
    surplus,
    market.storage
  );

  const unabsorbedSurplus =
    surplus - storedQuantity;

  return {
    surplus,
    shortage,
    storedQuantity,
    unabsorbedSurplus,
  };
}

export function calculateNetRevenue(
  quantity: number,
  price: number,
  transportCost: number,
  handlingCost: number = 0,
  spoilagePercent: number = 0
): number {
  const sellableQuantity =
    quantity * (1 - spoilagePercent / 100);

  const grossRevenue =
    sellableQuantity * price;

  const totalCost =
    quantity * (transportCost + handlingCost);

  return grossRevenue - totalCost;
}
