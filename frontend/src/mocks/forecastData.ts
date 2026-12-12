
export const commodities = [
  "Tomato",
  "Onion",
  "Potato",
  "Maize",
] as const;

export const markets = [
  "Hubballi",
  "Bengaluru",
  "Belagavi",
] as const;

export type Commodity =
  (typeof commodities)[number];

export type Market =
  (typeof markets)[number];

export interface HistoricalPrice {
  date: string;
  price: number;
}

const basePrices: Record<Commodity, number> = {
  Tomato: 2400,
  Onion: 1800,
  Potato: 2200,
  Maize: 2100,
};

const marketFactors: Record<Market, number> = {
  Hubballi: 1,
  Bengaluru: 1.25,
  Belagavi: 1.12,
};

const cropTrends: Record<Commodity, number> = {
  Tomato: 12,
  Onion: -8,
  Potato: 5,
  Maize: 0,
};

export function generateHistoricalData(
  commodity: Commodity,
  market: Market
): HistoricalPrice[] {

  const base =
    basePrices[commodity] *
    marketFactors[market];

  return Array.from({ length: 30 }, (_, i) => {

    const date = new Date(
      Date.UTC(2026, 11, 1)
    );

    date.setUTCDate(
      date.getUTCDate() - (29 - i)
    );

    const variation =
      Math.sin(i * 1.2) * 75 +
      Math.cos(i * 0.7) * 45;

    const price = Math.max(
      1,
      Math.round(
        base +
        (i - 29) * cropTrends[commodity] +
        variation
      )
    );

    return {
      date: date.toISOString().slice(0, 10),
      price,
    };
  });
}
