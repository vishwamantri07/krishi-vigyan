
export interface HistoricalPrice {
  date: string;
  price: number;
}

export interface ForecastPoint {
  date: string;
  actual?: number;
  predicted?: number;
  baseline?: number;
  lowerBound?: number;
  upperBound?: number;
  range?: [number, number];
}

export interface ForecastResult {
  chartData: ForecastPoint[];
  futureData: ForecastPoint[];
  currentPrice: number;
  predictedPrice: number;
  priceChange: number;
  trend: string;
  dailySlope: number;
  lowerBound: number;
  upperBound: number;
}

export function generateForecast(
  history: HistoricalPrice[],
  horizon: number
): ForecastResult {

  if (history.length < 2) {
    throw new Error(
      "At least two historical observations are required."
    );
  }

  if (![1, 3, 7].includes(horizon)) {
    throw new Error("Invalid forecast horizon.");
  }

  const recent = history.slice(-7);

  const n = recent.length;

  const meanX = (n - 1) / 2;

  const meanY =
    recent.reduce(
      (sum, item) => sum + item.price,
      0
    ) / n;

  let numerator = 0;
  let denominator = 0;

  recent.forEach((item, i) => {

    numerator +=
      (i - meanX) *
      (item.price - meanY);

    denominator +=
      (i - meanX) ** 2;

  });

  const slope =
    denominator === 0
      ? 0
      : numerator / denominator;

  const last = history[history.length - 1];

  const currentPrice = last.price;

  const futureData: ForecastPoint[] = [];

  for (let day = 1; day <= horizon; day++) {

    const date = new Date(
      `${last.date}T00:00:00Z`
    );

    date.setUTCDate(
      date.getUTCDate() + day
    );

    const predicted = Math.max(
      1,
      Math.round(currentPrice + slope * day)
    );

    const margin =
      predicted * 0.04 * Math.sqrt(day);

    const lowerBound = Math.max(
      1,
      Math.round(predicted - margin)
    );

    const upperBound =
      Math.round(predicted + margin);

    futureData.push({
      date: date.toISOString().slice(0, 10),
      predicted,
      baseline: currentPrice,
      lowerBound,
      upperBound,
      range: [lowerBound, upperBound],
    });
  }

  const final = futureData[futureData.length - 1];

  const predictedPrice = final.predicted!;

  const priceChange =
    ((predictedPrice - currentPrice) /
      currentPrice) * 100;

  const trend =
    priceChange > 1
      ? "Increasing"
      : priceChange < -1
      ? "Decreasing"
      : "Stable";

  const historicalChart: ForecastPoint[] =
    history.map((item) => ({
      date: item.date,
      actual: item.price,
    }));

  historicalChart[
    historicalChart.length - 1
  ] = {
    date: last.date,
    actual: currentPrice,
    predicted: currentPrice,
    baseline: currentPrice,
    range: [currentPrice, currentPrice],
  };

  return {
    chartData: [
      ...historicalChart,
      ...futureData,
    ],
    futureData,
    currentPrice,
    predictedPrice,
    priceChange,
    trend,
    dailySlope: slope,
    lowerBound: final.lowerBound!,
    upperBound: final.upperBound!,
  };
}
